// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Search in the writing (the vault's step B): an index of the pages' words in a file of its own,
//! `search.sqlite` beside the notes. Never in a backup (backup.rs copies the notes file and the
//! folders of files only), and made again whenever it is missing or damaged: it holds nothing the
//! notes don't. Only the keeper writes it (a search reads it, `reader`); a turn of the keeper that
//! fails is tried again, whole, and from the third time the index is made again from nothing, so
//! it is never left with only some pages (`Failing`).
//!
//! - **One row per block** (its page's address, the block's id, its words folded, and its words
//!   as written for the snippet): a hit opens the page at that block.
//! - **Beginnings of words**, accents left out (SQLite's FTS5, `unicode61` with diacritics
//!   removed), and œ and æ read as oe and ae, in the index and in what is asked (`fold`): "coeur"
//!   finds "cœur", "eleve" finds "élève".
//! - **Kept on a thread of its own**, at a lower priority than the windows, with connections of
//!   its own: after each save the door's address is sent here (`touch`), and the page read again
//!   from the notes file by this thread. It never holds the notes' lock. After the start (and a
//!   restore), each page's (address, revision) is compared with the index's (`reconcile`): pages
//!   that differ are read again, rows whose page is gone go.
//! - **Details too** (kinds.rs `words_of`: words, choices by their names, web addresses), one row
//!   each, its block being "detail:<the field's id>". They follow the page's own count of changes
//!   (`krev`) and how its kind is made (`Shapes`): a choice renamed or a detail taken out changes
//!   what is found on every thing of that kind.
//! - **Deleted words don't linger:** `secure_delete` on, in SQLite and in FTS5 itself.

use crate::db::{Result, err};
use rusqlite::{Connection, OpenFlags, params};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Mutex, OnceLock};

/// The index's file, beside the notes.
pub const FILE: &str = "search.sqlite";

/// How the index is laid out (its `user_version`). One laid out another way (step B's: 0; a newer
/// Dobo's) is made again.
const LAYOUT: i64 = 3;

/// What a detail's row has for its block, before the field's id.
pub const DETAIL: &str = "detail:";

/// The rows of details are numbered from here, those of the writing below: each is searched on its
/// own (`find`).
const DETAILS_FROM: i64 = 1 << 40;

/// Words as the index keeps them, and as they are asked for: lower case, œ and æ as oe and ae
/// (FTS5 takes the accents off itself).
pub fn fold(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars().flat_map(char::to_lowercase) {
        match c {
            'œ' => out.push_str("oe"),
            'æ' => out.push_str("ae"),
            c => out.push(c),
        }
    }
    out
}

/// A letter without its accent (for marking the words found in a snippet; the index's own
/// matching is FTS5's): the Latin letters French, Spanish, German and the like use.
fn plain(c: char) -> char {
    match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
        'ç' | 'ć' | 'č' => 'c',
        'ď' => 'd',
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ė' | 'ę' | 'ě' => 'e',
        'ì' | 'í' | 'î' | 'ï' | 'ī' | 'į' => 'i',
        'ñ' | 'ń' | 'ň' => 'n',
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ő' => 'o',
        'ř' => 'r',
        'ś' | 'š' | 'ş' => 's',
        'ť' => 't',
        'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' | 'ų' => 'u',
        'ý' | 'ÿ' => 'y',
        'ź' | 'ż' | 'ž' => 'z',
        c => c,
    }
}

fn plain_word(w: &str) -> String {
    fold(w).chars().map(plain).collect()
}

/// The words asked for, each a beginning of a word (letters and digits only: nothing FTS5 reads
/// as its own syntax).
fn asked(query: &str) -> Vec<String> {
    fold(query).split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).take(16).collect()
}

// ---- The index's file ----

/// The index (made when missing; made again when it is damaged). Only the keeper (`keep`) makes
/// and writes it; a search reads it (`reader`).
#[cfg(test)]
pub fn open(file: &Path) -> Result<Connection> {
    open_made(file).map(|(c, _)| c)
}

/// `open`, and whether the index was made new now (missing, or damaged and made again): it then
/// holds nothing yet, and the keeper compares it with the notes whole.
fn open_made(file: &Path) -> Result<(Connection, bool)> {
    let new = !file.is_file();
    match open_once(file) {
        Ok(Some(c)) => Ok((c, new)),
        // (Of another layout: nothing in it that the notes don't have.)
        Ok(None) => {
            remove_files(file);
            open_once(file).map_err(err)?.map(|c| (c, true)).ok_or_else(|| "the search index of another layout is still in use".into())
        }
        // (Only a file that isn't a sound index is made again: a busy or a full disk is not
        // damage, and the index stays as it is: audit D5.)
        Err(e) if damaged(&e) => {
            eprintln!("The search index is made again ({e})");
            remove_files(file);
            open_once(file).map_err(err)?.map(|c| (c, true)).ok_or_else(|| "the damaged search index is still in use".into())
        }
        Err(e) => Err(err(e)),
    }
}

/// An error that says the index's file isn't a sound database.
fn damaged(e: &rusqlite::Error) -> bool {
    matches!(e.sqlite_error_code(), Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase))
}

/// The index's files gone (the file, its WAL, its shared memory and its journal).
fn remove_files(file: &Path) {
    for f in [file.to_path_buf(), with_suffix(file, "-wal"), with_suffix(file, "-shm"), with_suffix(file, "-journal")] {
        let _ = std::fs::remove_file(f);
    }
}

fn with_suffix(file: &Path, s: &str) -> PathBuf {
    PathBuf::from(format!("{}{s}", file.to_string_lossy()))
}

/// The index opened and its tables made (None: it is there, laid out another way).
fn open_once(file: &Path) -> rusqlite::Result<Option<Connection>> {
    let c = Connection::open(file)?;
    c.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)?;
    c.busy_timeout(std::time::Duration::from_secs(3))?;
    if layout(&c)? != LAYOUT && c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master)", [], |r| r.get(0))? {
        return Ok(None);
    }
    // (The notes' journal beside them: WAL, or the classic one on another computer's disk, where
    // WAL isn't safe: audit D10.)
    c.execute_batch(&format!(
        "PRAGMA trusted_schema = OFF;
         PRAGMA busy_timeout = 3000;
         PRAGMA secure_delete = ON;
         PRAGMA synchronous = NORMAL;
         PRAGMA journal_mode = {};
         BEGIN;
         CREATE VIRTUAL TABLE IF NOT EXISTS blocks USING fts5(
            text, address UNINDEXED, block UNINDEXED, words UNINDEXED,
            tokenize = 'unicode61 remove_diacritics 2', prefix = '1 2 3 4 5');
         CREATE TABLE IF NOT EXISTS revs (address TEXT PRIMARY KEY NOT NULL, rev INTEGER NOT NULL, krev INTEGER NOT NULL, shape INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS ids (id INTEGER PRIMARY KEY, address TEXT NOT NULL);
         CREATE INDEX IF NOT EXISTS ids_address ON ids(address);
         CREATE TABLE IF NOT EXISTS made_from (mark TEXT NOT NULL);
         PRAGMA user_version = {LAYOUT};
         COMMIT;",
        crate::db::journal_mode(file)
    ))?;
    c.execute("INSERT INTO blocks(blocks, rank) VALUES ('secure-delete', 1)", [])?;
    // (Read through once: a damaged file is found now, not halfway through a search.)
    c.query_row("SELECT COUNT(*) FROM revs", [], |r| r.get::<_, i64>(0))?;
    c.query_row("SELECT COUNT(*) FROM blocks", [], |r| r.get::<_, i64>(0))?;
    Ok(Some(c))
}

fn layout(c: &Connection) -> rusqlite::Result<i64> {
    c.query_row("PRAGMA user_version", [], |r| r.get(0))
}

/// The index opened to search it: read only, nothing set or made (the keeper does that). Err: it
/// isn't there yet, is laid out another way or can't be read now (the keeper is then asked to make
/// it right).
pub fn reader(file: &Path) -> Result<Connection> {
    let opened = (|| -> Result<Connection> {
        let c = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).map_err(err)?;
        c.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true).map_err(err)?;
        c.execute_batch("PRAGMA trusted_schema = OFF; PRAGMA busy_timeout = 3000;").map_err(err)?;
        if layout(&c).map_err(err)? != LAYOUT {
            return Err("the search index is laid out another way".into());
        }
        c.query_row("SELECT COUNT(*) FROM revs", [], |r| r.get::<_, i64>(0)).map_err(err)?;
        Ok(c)
    })();
    opened.inspect_err(|_| reconcile_soon())
}

/// `f`, all or nothing, on its own or inside a transaction of the caller's (`reconcile` writes a
/// hundred pages at a time).
fn in_one<T>(c: &Connection, f: impl FnOnce() -> Result<T>) -> Result<T> {
    c.execute_batch("SAVEPOINT search").map_err(err)?;
    let done = f().and_then(|v| c.execute_batch("RELEASE search").map(|_| v).map_err(err));
    if done.is_err() {
        let _ = c.execute_batch("ROLLBACK TO search; RELEASE search");
    }
    done
}

/// A page's rows out of the index (found by their ids: FTS5 never looks an UNINDEXED column up).
fn clear_rows(c: &Connection, address: &str) -> Result<()> {
    c.execute("DELETE FROM blocks WHERE rowid IN (SELECT id FROM ids WHERE address = ?1)", [address]).map_err(err)?;
    c.execute("DELETE FROM ids WHERE address = ?1", [address]).map_err(err)?;
    Ok(())
}

/// What a page's rows were made from: its writing's revision, its details', and how its kind was
/// made then (`Shapes`) with the names its links showed (`names_said`).
type From = (i64, i64, i64);

/// How each kind is made, as far as Search reads it (a number for each kind: which details it
/// has, in order, their types, the names of their choices; another number, another reading of its
/// things). Never their names alone: no row holds them.
struct Shapes {
    of_kind: std::collections::HashMap<String, i64>,
}

impl Shapes {
    fn read(notes: &Connection) -> Result<Shapes> {
        use std::hash::{DefaultHasher, Hash, Hasher};
        let mut fields: std::collections::HashMap<String, Vec<crate::kinds::Field>> = Default::default();
        for f in crate::kinds::fields(notes)?.into_iter().filter(|f| f.gone_at.is_none()) {
            fields.entry(f.kind.clone()).or_default().push(f);
        }
        let of_kind = crate::kinds::kinds(notes)?.into_iter().filter(|k| k.gone_at.is_none()).map(|k| {
            let mut h = DefaultHasher::new();
            k.id.hash(&mut h);
            // (A number made words is written in the language shown.)
            crate::i18n::is_fr().hash(&mut h);
            for f in fields.get(&k.id).into_iter().flatten() {
                (&f.id, &f.typ, crate::kinds::choices_before(&f.options)).hash(&mut h);
            }
            (k.id, h.finish() as i64)
        });
        Ok(Shapes { of_kind: of_kind.collect() })
    }
    /// The number of a page's kind (0: none, or one taken out).
    fn of(&self, kind: Option<&str>) -> i64 {
        kind.and_then(|k| self.of_kind.get(k)).copied().unwrap_or(0)
    }
}

/// The names a page's links show, as a number that goes with its kind's (0: no links): one renamed, and the
/// page reads otherwise though nobody wrote in it (said.rs).
fn names_said(names: &std::collections::HashMap<String, String>, mut links: Vec<String>) -> i64 {
    use std::hash::{DefaultHasher, Hash, Hasher};
    if links.is_empty() {
        return 0;
    }
    links.sort_unstable();
    let mut h = DefaultHasher::new();
    links.iter().for_each(|dst| (dst, names.get(dst)).hash(&mut h));
    h.finish() as i64
}

/// Each page's links (`address` None: every page's).
fn links_in(notes: &Connection, address: Option<&str>) -> Result<std::collections::HashMap<String, Vec<String>>> {
    let mut all: std::collections::HashMap<String, Vec<String>> = Default::default();
    let mut st = notes.prepare_cached("SELECT DISTINCT address, dst FROM page_links WHERE ?1 IS NULL OR address = ?1").map_err(err)?;
    let mut rows = st.query([address]).map_err(err)?;
    while let Some(r) = rows.next().map_err(err)? {
        all.entry(r.get(0).map_err(err)?).or_default().push(r.get(1).map_err(err)?);
    }
    Ok(all)
}

/// A page's blocks in the index, as it is at `from` (in place of what it had).
fn index_page(c: &Connection, address: &str, from: From, blocks: &[(String, String)]) -> Result<()> {
    in_one(c, || {
        clear_rows(c, address)?;
        // (After the last of its sort.)
        let mut id = c.prepare_cached("INSERT INTO ids (id, address) SELECT COALESCE(MAX(id), ?2) + 1, ?1 FROM ids WHERE id > ?2 AND id < ?3").map_err(err)?;
        let mut st = c.prepare_cached("INSERT INTO blocks (rowid, text, address, block, words) VALUES (?1, ?2, ?3, ?4, ?5)").map_err(err)?;
        for (block, words) in blocks {
            let (from, to) = if block.starts_with(DETAIL) { (DETAILS_FROM, i64::MAX) } else { (0, DETAILS_FROM) };
            id.execute(params![address, from, to]).map_err(err)?;
            st.execute(params![c.last_insert_rowid(), fold(words), address, block, words]).map_err(err)?;
        }
        c.execute("INSERT OR REPLACE INTO revs (address, rev, krev, shape) VALUES (?1, ?2, ?3, ?4)", params![address, from.0, from.1, from.2]).map_err(err)?;
        Ok(())
    })
}

/// A page out of the index.
pub fn drop_page(c: &Connection, address: &str) -> Result<()> {
    in_one(c, || {
        clear_rows(c, address)?;
        c.execute("DELETE FROM revs WHERE address = ?1", [address]).map_err(err)?;
        Ok(())
    })
}

/// One page made right in the index, as the notes have it now (gone: out).
pub fn sync_page(c: &Connection, notes: &Connection, address: &str) -> Result<()> {
    sync_shaped(c, notes, &Shapes::read(notes)?, address)
}

/// `sync_page`, the kinds' shapes read already. (What says how old it is, shapes and revisions, is
/// always read before the words: a change in between leaves newer words under an older number,
/// read again at the next comparison, never older words under the newer one.)
fn sync_shaped(c: &Connection, notes: &Connection, shapes: &Shapes, address: &str) -> Result<()> {
    use rusqlite::OptionalExtension;
    let kind: Option<Option<String>> = notes.query_row("SELECT kind FROM pages WHERE address = ?1", [address], |r| r.get(0)).optional().map_err(err)?;
    let names = crate::said::names_now(notes, Some(address))?;
    let said = names_said(&names, links_in(notes, Some(address))?.remove(address).unwrap_or_default());
    let Some((rev, krev, mut blocks)) = crate::pages::blocks_of(notes, address, &|a| names.get(a).cloned())? else { return drop_page(c, address) };
    let details = crate::kinds::words_of(notes, address)?;
    blocks.extend(details.into_iter().map(|(field, words)| (format!("{DETAIL}{field}"), words)));
    index_page(c, address, (rev, krev, shapes.of(kind.flatten().as_deref()) ^ said), &blocks)
}

/// The index compared with the notes, page by page (its revision, its details' and its kind's
/// shape): what differs is read again, what is gone goes. After a backup was put back, every page
/// is (two copies of the notes may hold one revision with other words): each restore leaves a mark
/// of its own in the notes (backup.rs `PUT_BACK`), kept here with what was read from them. Whether
/// anything changed.
pub fn reconcile(c: &Connection, notes: &Connection) -> Result<bool> {
    let mark = crate::db::get_setting(notes, crate::backup::PUT_BACK).map_or_else(String::new, |m| m.to_string());
    let made_from: String = c.query_row("SELECT COALESCE(MAX(mark), '') FROM made_from", [], |r| r.get(0)).map_err(err)?;
    let other = made_from != mark;
    if other {
        in_one(c, || c.execute_batch("DELETE FROM blocks; DELETE FROM revs; DELETE FROM ids;").map_err(err))?;
    }
    let changed = follow(c, notes)?;
    // (Last: stopped halfway, it starts again.)
    if other {
        in_one(c, || {
            c.execute("DELETE FROM made_from", []).map_err(err)?;
            c.execute("INSERT INTO made_from (mark) VALUES (?1)", [&mark]).map_err(err)
        })?;
    }
    Ok(changed || other)
}

fn follow(c: &Connection, notes: &Connection) -> Result<bool> {
    let shapes = Shapes::read(notes)?;
    let kinds: std::collections::HashMap<String, String> = notes
        .prepare("SELECT address, kind FROM pages WHERE kind IS NOT NULL")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .map_err(err)?;
    let (names, mut links) = (crate::said::names_now(notes, None)?, links_in(notes, None)?);
    let mut shape = |a: &str| shapes.of(kinds.get(a).map(String::as_str)) ^ names_said(&names, links.remove(a).unwrap_or_default());
    let want: std::collections::HashMap<String, From> = crate::pages::revisions(notes)?.into_iter().map(|(a, rev, krev)| (a.clone(), (rev, krev, shape(&a)))).collect();
    let have: std::collections::HashMap<String, From> = c
        .prepare("SELECT address, rev, krev, shape FROM revs")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?, r.get(3)?))))?.collect())
        .map_err(err)?;
    let todo: Vec<&String> = want.iter().filter(|(a, from)| have.get(*a) != Some(from)).map(|(a, _)| a).collect();
    let gone: Vec<&String> = have.keys().filter(|a| !want.contains_key(*a)).collect();
    // (A hundred pages a commit: a whole index made again in a reasonable time.)
    for chunk in todo.chunks(100) {
        in_one(c, || chunk.iter().try_for_each(|a| sync_shaped(c, notes, &shapes, a)))?;
    }
    in_one(c, || gone.iter().try_for_each(|a| drop_page(c, a)))?;
    Ok(!todo.is_empty() || !gone.is_empty())
}

/// The whole index made again from the notes.
pub fn rebuild(c: &Connection, notes: &Connection) -> Result<()> {
    c.execute_batch("DELETE FROM blocks; DELETE FROM revs; DELETE FROM ids;").map_err(err)?;
    reconcile(c, notes)?;
    Ok(())
}

// ---- Asking ----

/// A block found: its page's address, its id, a snippet of its words and where the words asked
/// for are in it (UTF-16 units, as the page's strings count).
#[derive(Debug, Clone, PartialEq)]
pub struct Found {
    pub address: String,
    pub block: String,
    pub snippet: String,
    pub marks: Vec<[usize; 2]>,
}

/// At most this many blocks found are weighed against each other (`find`).
const RANKED: i64 = 2_000;

/// How long a snippet is, about (characters).
const SNIPPET: usize = 120;

/// The blocks whose words begin with every word asked for, at most `limit`: the writing's and the
/// details' in turn, the best of each first, so that neither a choice a thousand things hold nor a
/// word every page says hides the other.
pub fn find(c: &Connection, query: &str, limit: usize) -> Result<Vec<Found>> {
    let words = asked(query);
    if words.is_empty() || limit == 0 {
        return Ok(vec![]);
    }
    let fts = words.iter().map(|w| format!("\"{w}\"*")).collect::<Vec<_>>().join(" ");
    let mut written = find_among(c, &fts, limit, (0, DETAILS_FROM))?.into_iter();
    let mut held = find_among(c, &fts, limit, (DETAILS_FROM, i64::MAX))?.into_iter();
    let mut rows = vec![];
    loop {
        let two = [written.next(), held.next()];
        if two.iter().all(Option::is_none) {
            break;
        }
        rows.extend(two.into_iter().flatten());
    }
    rows.truncate(limit);
    let plain_words: Vec<String> = words.iter().map(|w| plain_word(w)).collect();
    Ok(rows
        .into_iter()
        .map(|(address, block, text)| {
            let (snippet, marks) = snippet(&text, &plain_words);
            Found { address, block, snippet, marks }
        })
        .collect())
}

type Hit = (String, String, String);

/// The rows numbered from `from` to `to` that hold all that `fts` asks (address, block, words).
/// The best first while there are few enough to weigh (`RANKED`); words that begin a great many
/// blocks ("ma"): the newest first, never every block weighed (the 30 ms budget).
fn find_among(c: &Connection, fts: &str, limit: usize, (from, to): (i64, i64)) -> Result<Vec<Hit>> {
    let many: i64 = c
        .prepare_cached("SELECT COUNT(*) FROM (SELECT 1 FROM blocks WHERE blocks MATCH ?1 AND rowid >= ?2 AND rowid < ?3 LIMIT ?4)")
        .and_then(|mut st| st.query_row(params![fts, from, to, RANKED], |r| r.get(0)))
        .map_err(err)?;
    let order = if many < RANKED { "rank" } else { "rowid DESC" };
    c.prepare_cached(&format!("SELECT address, block, words FROM blocks WHERE blocks MATCH ?1 AND rowid >= ?2 AND rowid < ?3 ORDER BY {order} LIMIT ?4"))
        .and_then(|mut st| st.query_map(params![fts, from, to, limit as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect())
        .map_err(err)
}

/// A snippet of `text` around the first word found (`asked`, plain), and the words found in it.
fn snippet(text: &str, asked: &[String]) -> (String, Vec<[usize; 2]>) {
    // The words of the text (char ranges), and which were asked for.
    let chars: Vec<char> = text.chars().collect();
    let mut found: Vec<(usize, usize)> = vec![];
    let mut i = 0;
    while i < chars.len() {
        if !chars[i].is_alphanumeric() {
            i += 1;
            continue;
        }
        let start = i;
        while i < chars.len() && chars[i].is_alphanumeric() {
            i += 1;
        }
        let w = plain_word(&chars[start..i].iter().collect::<String>());
        if asked.iter().any(|a| w.starts_with(a.as_str())) {
            found.push((start, i));
        }
    }
    let first = found.first().map_or(0, |f| f.0);
    // From a little before the first word found, at a word's start; to about SNIPPET further.
    let mut from = first.saturating_sub(SNIPPET / 4);
    while from > 0 && from < first && !chars[from - 1].is_whitespace() {
        from += 1;
    }
    let mut to = (from + SNIPPET).min(chars.len());
    while to < chars.len() && to > from && !chars[to].is_whitespace() {
        to -= 1;
    }
    if to <= first {
        to = (from + SNIPPET).min(chars.len());
    }
    let mut out = String::new();
    let lead = from > 0;
    if lead {
        out.push('…');
    }
    let body: String = chars[from..to].iter().map(|c| if *c == '\n' { ' ' } else { *c }).collect();
    let units = |s: &[char]| s.iter().map(|c| c.len_utf16()).sum::<usize>();
    let base = if lead { 1 } else { 0 };
    let marks = found
        .iter()
        .filter(|(s, e)| *s >= from && *e <= to)
        .map(|(s, e)| [base + units(&chars[from..*s]), base + units(&chars[from..*e])])
        .collect();
    out.push_str(body.trim_end());
    if to < chars.len() {
        out.push('…');
    }
    (out, marks)
}

// ---- The thread that keeps it ----

enum Job {
    Touch(String),
    Reconcile,
    Rebuild,
}

static JOBS: OnceLock<Mutex<Sender<Job>>> = OnceLock::new();
static FILE_AT: OnceLock<PathBuf> = OnceLock::new();

/// The index kept from now on, on a thread of its own: `notes`, the notes file; `file`, the
/// index's; `ready`, said when the index changed after a comparison or was made again (the
/// `search-ready` event). Compared with the notes at once.
pub fn start(notes: PathBuf, file: PathBuf, ready: impl Fn() + Send + 'static) {
    let (tx, rx) = channel();
    if JOBS.set(Mutex::new(tx)).is_err() {
        return;
    }
    let _ = FILE_AT.set(file.clone());
    let _ = std::thread::Builder::new().name("search".into()).spawn(move || keep(notes, file, rx, ready));
    reconcile_soon();
}

fn send(j: Job) {
    if let Some(tx) = JOBS.get() {
        let _ = tx.lock().unwrap_or_else(|e| e.into_inner()).send(j);
    }
}

/// A page saved (or put back, or gone): read again into the index.
pub fn touch(address: &str) {
    send(Job::Touch(address.to_string()));
}

/// The index compared with the notes (after a restore, a delete for good, an Undo).
pub fn reconcile_soon() {
    send(Job::Reconcile);
}

/// The index made again from nothing (Settings › Rebuild the search index).
pub fn rebuild_soon() {
    send(Job::Rebuild);
}

/// The index's file, once kept (None: not yet).
pub fn file() -> Option<&'static Path> {
    FILE_AT.get().map(PathBuf::as_path)
}

fn notes_reader(notes: &Path) -> Result<Connection> {
    let c = Connection::open_with_flags(notes, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).map_err(err)?;
    crate::db::harden(&c)?;
    c.execute_batch("PRAGMA busy_timeout = 3000;").map_err(err)?;
    Ok(c)
}

fn keep(notes: PathBuf, file: PathBuf, rx: Receiver<Job>, ready: impl Fn()) {
    below_normal();
    let mut failing = Failing::default();
    loop {
        // (After a failure: the next job, or the retry once its time comes.)
        let first = match failing.wait() {
            None => match rx.recv() {
                Ok(j) => Some(j),
                Err(_) => return,
            },
            Some(wait) => match rx.recv_timeout(wait) {
                Ok(j) => Some(j),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => None,
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return,
            },
        };
        // What came meanwhile, done once each.
        let mut todo = failing.retry();
        for j in first.into_iter().chain(rx.try_iter()) {
            todo.add(j);
        }
        match keep_once(&notes, &file, &todo) {
            Ok(changed) => {
                failing = Failing::default();
                if changed {
                    ready();
                }
            }
            Err(e) => {
                eprintln!("The search index couldn't be kept: {e}");
                failing.failed(&file, &todo);
            }
        }
    }
}

/// The jobs gathered for one turn of the keeper.
#[derive(Default, Debug, Clone, PartialEq)]
struct Todo {
    touched: std::collections::BTreeSet<String>,
    whole: bool,
    again: bool,
}

impl Todo {
    fn add(&mut self, j: Job) {
        match j {
            Job::Touch(a) => {
                self.touched.insert(a);
            }
            Job::Reconcile => self.whole = true,
            Job::Rebuild => self.again = true,
        }
    }
}

/// One turn of the keeper: the index made right for `todo`. Whether it changed. An index made
/// new now (missing, damaged) is compared with the notes whole, never left with only the pages
/// touched (audit D5).
fn keep_once(notes: &Path, file: &Path, todo: &Todo) -> Result<bool> {
    let n = notes_reader(notes)?;
    let (c, new) = open_made(file)?;
    if todo.again {
        rebuild(&c, &n)?;
        return Ok(true);
    }
    for a in &todo.touched {
        sync_page(&c, &n, a)?;
    }
    if todo.whole || new {
        let changed = reconcile(&c, &n)?;
        return Ok(changed || new);
    }
    Ok(false)
}

/// The keeper's failures in a row (audit D5): every one is tried again, whole, after a wait that
/// grows (2 s, then up to a minute): a busy notes file (a restore), a full disk, a moment's
/// trouble. From the third, the index is made again from nothing: never left partial.
#[derive(Default)]
struct Failing {
    count: u32,
    again: bool,
}

impl Failing {
    /// How long to wait before trying again (None: nothing failed).
    fn wait(&self) -> Option<std::time::Duration> {
        (self.count > 0).then(|| std::time::Duration::from_secs((2u64 << (self.count - 1).min(5)).min(60)))
    }
    /// What the retry does (nothing when nothing failed): the index compared whole, or made again.
    fn retry(&self) -> Todo {
        Todo { touched: Default::default(), whole: self.count > 0, again: self.again }
    }
    fn failed(&mut self, file: &Path, todo: &Todo) {
        self.count = self.count.saturating_add(1);
        self.again |= todo.again;
        if self.count >= 3 && !self.again {
            remove_files(file);
            self.again = true;
        }
    }
}

/// This thread at a lower priority than the windows'.
fn below_normal() {
    #[cfg(windows)]
    // SAFETY: the calling thread's own pseudo handle, always valid.
    unsafe {
        use windows_sys::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_BELOW_NORMAL};
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::pages::{self, SaveAnswer};

    fn temp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dobo-search-{tag}-{}", db::test_tag()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn doc(blocks: &[(&str, &str)]) -> String {
        let content: Vec<_> = blocks.iter().map(|(id, t)| serde_json::json!({ "type": "paragraph", "attrs": { "id": id }, "content": [{ "type": "text", "text": t }] })).collect();
        serde_json::json!({ "format": 1, "type": "doc", "content": content }).to_string()
    }

    fn save(c: &Connection, note: i64, rev: i64, d: &str) -> String {
        match pages::save(c, note, rev, d, 1).unwrap() {
            SaveAnswer::Saved { info, .. } => info.address,
            r => panic!("{r:?}"),
        }
    }

    #[test]
    fn words_are_found_by_their_beginnings_accents_and_oe_alike() {
        let dir = temp("find");
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let s = open(&dir.join(FILE)).unwrap();
        let n = db::create_note(&notes, "N", "work", "soft", "Butter").unwrap();
        let a = save(&notes, n.id, 0, &doc(&[("b1", "Le cœur de l’élève"), ("b2", "Une ÆTHER trip"), ("b3", "nothing here")]));
        reconcile(&s, &notes).unwrap();
        let ids = |q: &str| find(&s, q, 10).unwrap().into_iter().map(|f| f.block).collect::<Vec<_>>();
        assert_eq!(ids("coeur"), ["b1"]);
        assert_eq!(ids("cœur"), ["b1"]);
        assert_eq!(ids("eleve"), ["b1"]);
        assert_eq!(ids("élè"), ["b1"]);
        assert_eq!(ids("aeth"), ["b2"]);
        assert_eq!(ids("æther"), ["b2"]);
        assert!(ids("oeur").is_empty(), "beginnings of words, not middles");
        assert_eq!(ids("cœur élè"), ["b1"], "every word asked for");
        assert!(ids("cœur trip").is_empty());
        assert!(ids("\"*) OR (").is_empty(), "never FTS5's own syntax");
        let hit = &find(&s, "eleve", 10).unwrap()[0];
        assert_eq!(hit.address, a);
        assert_eq!(hit.snippet, "Le cœur de l’élève");
        let marked: Vec<String> = hit.marks.iter().map(|[a, b]| hit.snippet.encode_utf16().collect::<Vec<_>>()[*a..*b].iter().map(|u| char::from_u32(*u as u32).unwrap()).collect()).collect();
        assert_eq!(marked, ["élève"]);
    }

    #[test]
    fn the_index_follows_the_notes_and_is_made_again_when_damaged() {
        let dir = temp("keep");
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let file = dir.join(FILE);
        let s = open(&file).unwrap();
        let n = db::create_note(&notes, "N", "work", "soft", "Butter").unwrap();
        let a = save(&notes, n.id, 0, &doc(&[("b1", "first draft")]));
        assert!(reconcile(&s, &notes).unwrap());
        assert!(!reconcile(&s, &notes).unwrap(), "nothing to do");
        save(&notes, n.id, 1, &doc(&[("b1", "second version")]));
        sync_page(&s, &notes, &a).unwrap();
        assert!(find(&s, "draft", 5).unwrap().is_empty(), "old words gone");
        assert_eq!(find(&s, "vers", 5).unwrap().len(), 1);
        // Deleted for good: out of the index.
        pages::mark_gone(&notes, n.id, 5).unwrap();
        assert!(reconcile(&s, &notes).unwrap());
        assert!(find(&s, "vers", 5).unwrap().is_empty());
        // Put back: in again.
        pages::ungone(&notes, &[n.id]).unwrap();
        reconcile(&s, &notes).unwrap();
        assert_eq!(find(&s, "second", 5).unwrap().len(), 1);
        // A restored older backup without pages: the index empties.
        notes.execute_batch("DELETE FROM pages").unwrap();
        reconcile(&s, &notes).unwrap();
        assert_eq!(s.query_row("SELECT COUNT(*) FROM blocks", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
        // Damaged: made again.
        drop(s);
        std::fs::write(&file, b"this is not a database at all, not at all").unwrap();
        let _ = std::fs::remove_file(with_suffix(&file, "-wal"));
        let _ = std::fs::remove_file(with_suffix(&file, "-shm"));
        let s = open(&file).unwrap();
        pages::save(&notes, n.id, 0, &doc(&[("b9", "fresh start")]), 9).unwrap();
        rebuild(&s, &notes).unwrap();
        assert_eq!(find(&s, "fresh", 5).unwrap().len(), 1);
        // Missing: made again too.
        drop(s);
        for f in [file.clone(), with_suffix(&file, "-wal"), with_suffix(&file, "-shm")] {
            let _ = std::fs::remove_file(f);
        }
        let s = open(&file).unwrap();
        assert!(find(&s, "fresh", 5).unwrap().is_empty());
        reconcile(&s, &notes).unwrap();
        assert_eq!(find(&s, "fresh", 5).unwrap().len(), 1);
    }

    /// Audit D5: an error that isn't damage never empties the index; one made new is filled whole,
    /// never with only the page touched; failures are tried again, and from the third the index is
    /// made again from nothing; a search only reads it.
    #[test]
    fn an_index_error_leads_to_a_whole_index_never_a_partial_one() {
        let dir = temp("errors");
        let notes_file = dir.join("n.sqlite");
        let notes = db::open(&notes_file).unwrap();
        let file = dir.join(FILE);
        let n1 = db::create_note(&notes, "A", "work", "soft", "Butter").unwrap();
        let n2 = db::create_note(&notes, "B", "work", "soft", "Butter").unwrap();
        save(&notes, n1.id, 0, &doc(&[("b1", "apple pie")]));
        let a2 = save(&notes, n2.id, 0, &doc(&[("b2", "banana bread")]));
        // A search before the index is there: nothing found, nothing made (the keeper makes it).
        assert!(reader(&file).is_err());
        assert!(!file.exists(), "a search never makes the index");
        // Missing, and only one page touched: the keeper fills it whole.
        let todo = Todo { touched: [a2.clone()].into_iter().collect(), whole: false, again: false };
        assert!(keep_once(&notes_file, &file, &todo).unwrap(), "made new: said");
        let r = reader(&file).unwrap();
        assert_eq!(find(&r, "apple", 5).unwrap().len(), 1, "the page not touched is there too");
        assert_eq!(find(&r, "banana", 5).unwrap().len(), 1);
        drop(r);
        // An index that can't be written now (not damaged): an error, and the index stays whole.
        let mut perm = std::fs::metadata(&file).unwrap().permissions();
        perm.set_readonly(true);
        std::fs::set_permissions(&file, perm.clone()).unwrap();
        let _ = std::fs::remove_file(with_suffix(&file, "-wal"));
        let _ = std::fs::remove_file(with_suffix(&file, "-shm"));
        let refused = open(&file);
        #[allow(clippy::permissions_set_readonly_false)]
        perm.set_readonly(false);
        std::fs::set_permissions(&file, perm).unwrap();
        assert!(refused.is_err(), "a read-only index can't be kept");
        assert_eq!(find(&open(&file).unwrap(), "apple", 5).unwrap().len(), 1, "never removed for an error that isn't damage");
        // Failures: tried again whole after a growing wait; the third makes it again from nothing.
        let mut f = Failing::default();
        assert_eq!(f.wait(), None);
        assert_eq!(f.retry(), Todo::default());
        let touch = Todo { touched: ["x".to_string()].into_iter().collect(), whole: false, again: false };
        f.failed(&file, &touch);
        assert_eq!(f.wait(), Some(std::time::Duration::from_secs(2)));
        assert!(f.retry().whole && !f.retry().again, "the retry compares the whole index");
        f.failed(&file, &touch);
        assert!(file.exists(), "not yet removed");
        f.failed(&file, &touch);
        assert!(!file.exists() && f.retry().again, "the third: made again from nothing");
        for _ in 0..10 {
            f.failed(&file, &touch);
        }
        assert_eq!(f.wait(), Some(std::time::Duration::from_secs(60)), "at most a minute apart");
        assert!(keep_once(&notes_file, &file, &f.retry()).unwrap());
        assert_eq!(find(&reader(&file).unwrap(), "apple banana", 5).unwrap().len(), 0);
        assert_eq!(find(&reader(&file).unwrap(), "bread", 5).unwrap().len(), 1);
    }

    /// The kinds of the sketches: a Book with its details, on Dune.
    fn book(c: &Connection) -> (i64, String) {
        let n = db::create_note(c, "Dune", "work", "soft", "Butter").unwrap();
        let a = crate::vault::address_for(c, &crate::vault::Ref::Note(n.id)).unwrap().done().unwrap().thing.address.clone();
        pages::ensure(c, &a).unwrap();
        c.execute_batch(&format!(
            "INSERT INTO kinds (id, name, symbol) VALUES ('k', 'Book', 'book');
             INSERT INTO fields (id, kind, name, type, options, sort) VALUES
                ('author', 'k', 'Author', 'text', '{{}}', 0), ('state', 'k', 'State', 'choice', '{{\"choices\":[{{\"id\":\"c1\",\"name\":\"En cours\"}}]}}', 1),
                ('site', 'k', 'Site', 'web', '{{}}', 2), ('price', 'k', 'Price', 'number', '{{}}', 3);
             INSERT INTO details (address, field, num, text) VALUES ('{a}', 'author', NULL, 'Frank Herbert'), ('{a}', 'state', NULL, 'c1'),
                ('{a}', 'site', NULL, 'https://dunes.example'), ('{a}', 'price', 777, NULL);
             UPDATE pages SET kind = 'k', krev = 1, details = 4;"
        ))
        .unwrap();
        (n.id, a)
    }

    /// K3: Search finds a thing by its details: words, choices by their names, web addresses,
    /// never numbers. A thing with details and nothing written too.
    #[test]
    fn details_are_found_by_their_words() {
        let dir = temp("details");
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let s = open(&dir.join(FILE)).unwrap();
        let (note, a) = book(&notes);
        reconcile(&s, &notes).unwrap();
        let found = |q: &str| find(&s, q, 10).unwrap().into_iter().map(|f| (f.address, f.block, f.snippet)).collect::<Vec<_>>();
        assert_eq!(found("frank herb"), [(a.clone(), "detail:author".to_string(), "Frank Herbert".to_string())]);
        assert_eq!(found("cours"), [(a.clone(), "detail:state".to_string(), "En cours".to_string())], "a choice by its name");
        assert_eq!(found("dunes")[0].1, "detail:site");
        assert!(found("777").is_empty(), "never a number");
        // With writing too: both, each where it is.
        save(&notes, note, 0, &doc(&[("b1", "Herbert wrote it")]));
        sync_page(&s, &notes, &a).unwrap();
        let mut blocks: Vec<String> = found("herbert").into_iter().map(|f| f.1).collect();
        blocks.sort();
        assert_eq!(blocks, ["b1", "detail:author"]);
    }

    /// K3: the index follows a change of details (`krev`) as it does the writing (`rev`), and a
    /// change to the kind itself (a choice renamed, a detail or the kind taken out or put back),
    /// whatever the pages' own numbers say.
    #[test]
    fn the_index_follows_details_and_their_kinds() {
        let dir = temp("krev");
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let s = open(&dir.join(FILE)).unwrap();
        let (_, a) = book(&notes);
        assert!(reconcile(&s, &notes).unwrap());
        assert!(!reconcile(&s, &notes).unwrap(), "nothing to do");
        let count = |q: &str| find(&s, q, 10).unwrap().len();
        notes.execute("UPDATE details SET text = 'Brian Herbert' WHERE field = 'author'", []).unwrap();
        notes.execute("UPDATE pages SET krev = 2", []).unwrap();
        assert!(reconcile(&s, &notes).unwrap());
        assert_eq!((count("frank"), count("brian")), (0, 1));
        // A choice renamed, found by its new name.
        notes.execute("UPDATE fields SET options = replace(options, 'En cours', 'Terminé') WHERE id = 'state'", []).unwrap();
        assert!(reconcile(&s, &notes).unwrap());
        assert_eq!((count("cours"), count("termine")), (0, 1));
        // A detail taken out, then the kind; then both back.
        notes.execute("UPDATE fields SET gone_at = 5 WHERE id = 'author'", []).unwrap();
        assert!(reconcile(&s, &notes).unwrap());
        assert_eq!((count("brian"), count("termine")), (0, 1));
        notes.execute("UPDATE kinds SET gone_at = 5", []).unwrap();
        assert!(reconcile(&s, &notes).unwrap());
        assert_eq!(count("termine"), 0);
        notes.execute_batch("UPDATE kinds SET gone_at = NULL; UPDATE fields SET gone_at = NULL").unwrap();
        assert!(reconcile(&s, &notes).unwrap());
        assert_eq!((count("brian"), count("termine")), (1, 1));
        // The name alone of a kind or of a detail is in no row: nothing is read again.
        notes.execute_batch("UPDATE kinds SET name = 'Novel'; UPDATE fields SET name = 'Writer' WHERE id = 'author'").unwrap();
        assert!(!reconcile(&s, &notes).unwrap());
        // One page alone, then compared: the same.
        notes.execute_batch("UPDATE details SET text = 'Anne' WHERE field = 'author'; UPDATE pages SET krev = 3").unwrap();
        sync_page(&s, &notes, &a).unwrap();
        assert_eq!(count("anne"), 1);
        assert!(!reconcile(&s, &notes).unwrap());
    }

    /// K3: an index laid out another way (step B's, a newer Dobo's) is made again, once, whole; a
    /// search never reads one.
    #[test]
    fn an_index_of_another_layout_is_made_again_once() {
        let dir = temp("layout");
        let notes_file = dir.join("n.sqlite");
        let notes = db::open(&notes_file).unwrap();
        let file = dir.join(FILE);
        book(&notes);
        {
            let old = Connection::open(&file).unwrap();
            old.execute_batch(
                "PRAGMA journal_mode = WAL;
                 CREATE VIRTUAL TABLE blocks USING fts5(text, address UNINDEXED, block UNINDEXED, words UNINDEXED, tokenize = 'unicode61 remove_diacritics 2', prefix = '1 2 3 4 5');
                 CREATE TABLE revs (address TEXT PRIMARY KEY NOT NULL, rev INTEGER NOT NULL);
                 CREATE TABLE ids (id INTEGER PRIMARY KEY, address TEXT NOT NULL);
                 INSERT INTO revs VALUES ('x', 1);",
            )
            .unwrap();
        }
        assert!(reader(&file).is_err(), "not read by a search");
        let todo = Todo::default();
        assert!(keep_once(&notes_file, &file, &todo).unwrap(), "made again: said");
        assert_eq!(find(&reader(&file).unwrap(), "herbert", 5).unwrap().len(), 1, "whole");
        assert!(!keep_once(&notes_file, &file, &todo).unwrap(), "once");
    }

    /// Audit D10: the index uses the notes' journal (WAL here; the classic one on another
    /// computer's disk, db.rs `journal_mode`).
    #[test]
    fn the_index_journal_follows_the_notes() {
        let dir = temp("journal");
        let file = dir.join(FILE);
        let s = open(&file).unwrap();
        let mode: String = s.query_row("PRAGMA journal_mode", [], |r| r.get(0)).unwrap();
        assert_eq!(mode.to_uppercase(), crate::db::journal_mode(&file));
    }

    #[test]
    fn secure_delete_is_on() {
        let dir = temp("secure");
        let s = open(&dir.join(FILE)).unwrap();
        assert_eq!(s.query_row("PRAGMA secure_delete", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
        index_page(&s, "a", (1, 0, 0), &[("b".into(), "secretword".into())]).unwrap();
        drop_page(&s, "a").unwrap();
        s.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)").unwrap();
        drop(s);
        let bytes = std::fs::read(dir.join(FILE)).unwrap();
        assert!(!bytes.windows(10).any(|w| w == b"secretword"), "the deleted words don't linger");
    }

    /// The budgets (BUILD-PLAN-B): 5,000 pages of 1,200 words; their names (what the board reads
    /// at start) in 20 ms at most, a search in 30 ms, a 72 KB page saved in 10 ms. Release build:
    /// `cargo test --release -- --ignored budgets --nocapture` (the numbers are in
    /// design/vault/build/B2-LOG.md).
    #[test]
    #[ignore]
    fn budgets_5000_pages_of_1200_words() {
        // (DOBO_BUDGET_DIR: the pages and index kept there and used again, to time changes.)
        let kept = std::env::var("DOBO_BUDGET_DIR").ok().map(PathBuf::from);
        let dir = kept.clone().unwrap_or_else(|| temp("budget"));
        std::fs::create_dir_all(&dir).unwrap();
        let made = dir.join("n.sqlite").is_file();
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let mut seed: u64 = 42;
        let mut next = move || {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (seed >> 33) as usize
        };
        let syll = ["ma", "ri", "to", "lé", "ve", "su", "no", "ka", "pe", "dra", "cœ", "ur", "gi", "on", "ba", "lu", "the", "ser", "mo", "qui"];
        let vocab: Vec<String> = (0..20_000).map(|i| (0..2 + i % 3).map(|k| syll[(i * 7 + k * 13 + i / 20) % syll.len()]).collect::<String>() + &(i % 97).to_string()).collect();
        let mut words = |n: usize| (0..n).map(|_| vocab[next() % vocab.len()].as_str()).collect::<Vec<_>>().join(" ");
        let doc_of = |paras: Vec<String>| {
            let content: Vec<_> = paras.iter().enumerate().map(|(i, t)| serde_json::json!({ "type": "paragraph", "attrs": { "id": format!("b{i}") }, "content": [{ "type": "text", "text": t }] })).collect();
            serde_json::json!({ "format": 1, "type": "doc", "content": content }).to_string()
        };
        eprintln!("some words: {} {} {}", vocab[5], vocab[777], vocab[12_345]);
        notes.execute_batch("BEGIN").unwrap();
        for i in 0..if made { 0 } else { 5_000 } {
            let n = db::create_note(&notes, &format!("Note {i}"), "work", "soft", "Butter").unwrap();
            let d = doc_of((0..30).map(|_| words(40)).collect());
            pages::save(&notes, n.id, 0, &d, 1).unwrap();
        }
        notes.execute_batch("COMMIT").unwrap();
        let s = open(&dir.join(FILE)).unwrap();
        let t = std::time::Instant::now();
        reconcile(&s, &notes).unwrap();
        eprintln!("index built: {:?}; notes file {} MB, index {} MB", t.elapsed(), std::fs::metadata(dir.join("n.sqlite")).map_or(0, |m| m.len() >> 20), std::fs::metadata(dir.join(FILE)).map_or(0, |m| m.len() >> 20));
        // Names (as at start: a fresh connection, nothing cached).
        drop(notes);
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let t = std::time::Instant::now();
        let infos = pages::infos(&notes).unwrap();
        let names = t.elapsed();
        assert!(infos.len() >= 5_000);
        let t = std::time::Instant::now();
        let all = db::load_all(&notes).unwrap();
        eprintln!("names: {names:?} (pages::infos), load_all whole: {:?}", t.elapsed());
        assert!(all.pages.len() >= 5_000);
        // Searches: common and rare beginnings, two words, accents.
        let mut worst = std::time::Duration::ZERO;
        let w4 = |i: usize| vocab[i].chars().take(4).collect::<String>();
        let qs = ["ma".to_string(), "ve".into(), w4(5), w4(777), vocab[12_345].clone(), format!("{} {}", w4(5), w4(777)), "cœur".into(), "coeur".into(), "zzz".into(), "l".into()];
        for q in &qs {
            let s = open(&dir.join(FILE)).unwrap();
            let t = std::time::Instant::now();
            let found = find(&s, q, 60).unwrap();
            let took = t.elapsed();
            eprintln!("search {q:?}: {} hits in {took:?}", found.len());
            worst = worst.max(took);
        }
        // A 72 KB page saved.
        let n = db::create_note(&notes, "Big", "work", "soft", "Butter").unwrap();
        let mut paras = vec![];
        let mut d = doc_of(vec![]);
        while d.len() < 72_000 {
            paras.push(words(40));
            d = doc_of(paras.clone());
        }
        pages::save(&notes, n.id, 0, &d, 1).unwrap();
        let mut save_worst = std::time::Duration::ZERO;
        for rev in 1..=10 {
            let t = std::time::Instant::now();
            pages::save(&notes, n.id, rev, &d, 1).unwrap();
            save_worst = save_worst.max(t.elapsed());
        }
        eprintln!("72 KB save ({} bytes): worst of 10 {save_worst:?}; search worst {worst:?}; names {names:?}", d.len());
        assert!(names.as_millis() <= 20, "names {names:?}");
        assert!(worst.as_millis() <= 30, "search {worst:?}");
        assert!(save_worst.as_millis() <= 10, "save {save_worst:?}");
        drop((s, notes));
        if kept.is_none() {
            let _ = std::fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn snippets_mark_the_words_around_the_first_found() {
        let long = format!("{} needle {}", "hay ".repeat(60), "straw ".repeat(60));
        let (s, m) = snippet(&long, &["need".into()]);
        assert!(s.starts_with('…') && s.ends_with('…'), "{s}");
        assert_eq!(m.len(), 1);
        let units: Vec<u16> = s.encode_utf16().collect();
        assert_eq!(String::from_utf16(&units[m[0][0]..m[0][1]]).unwrap(), "needle");
        let (s, m) = snippet("😀 Ça va", &["ca".into()]);
        let units: Vec<u16> = s.encode_utf16().collect();
        assert_eq!(String::from_utf16(&units[m[0][0]..m[0][1]]).unwrap(), "Ça", "UTF-16 units, as the page counts");
    }

    /// Audit 1, N6: a word that a great many things hold as a choice never hides the pages that
    /// say it, nor the pages' the things.
    #[test]
    fn a_common_choice_never_hides_the_writing() {
        let dir = temp("drown");
        let notes = db::open(&dir.join("n.sqlite")).unwrap();
        let s = open(&dir.join(FILE)).unwrap();
        book(&notes);
        notes.execute("UPDATE fields SET options = replace(options, 'En cours', 'Reading') WHERE id = 'state'", []).unwrap();
        let tx = notes.unchecked_transaction().unwrap();
        for i in 0..400 {
            let n = db::create_note(&notes, &format!("Book {i}"), "work", "soft", "Butter").unwrap();
            let a = crate::vault::address_for(&notes, &crate::vault::Ref::Note(n.id)).unwrap().done().unwrap().thing.address.clone();
            pages::ensure(&notes, &a).unwrap();
            notes.execute("UPDATE pages SET kind = 'k' WHERE address = ?1", [&a]).unwrap();
            notes.execute("INSERT INTO details (address, field, text) VALUES (?1, 'state', 'c1')", [&a]).unwrap();
        }
        tx.commit().unwrap();
        let n = db::create_note(&notes, "Whales", "work", "soft", "Butter").unwrap();
        save(&notes, n.id, 0, &doc(&[("b1", "I was reading about whales, and how they sleep upright a few minutes at a time")]));
        reconcile(&s, &notes).unwrap();
        for limit in [1, 2, 120, 600] {
            let found = find(&s, "reading", limit).unwrap();
            assert!(found.iter().take(2).any(|f| f.block == "b1"), "{limit}");
            assert_eq!(found.len(), limit.min(402), "{limit}: and the things in the places left");
        }
        // A page read again keeps both apart.
        save(&notes, n.id, 1, &doc(&[("b1", "Still reading about whales")]));
        reconcile(&s, &notes).unwrap();
        assert!(find(&s, "reading", 4).unwrap().iter().any(|f| f.block == "b1"));
    }
}
