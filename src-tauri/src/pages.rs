// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Pages: the writing on notes (the vault's step B). One table, `pages`, keyed by the `things`
//! address (things.rs), never by the note's id: an older Dobo deletes a note without knowing of
//! this table, and the writing must outlive that. No link (ON DELETE) to the notes: a note's lines
//! and pictures go with it by cascade, its writing never does.
//!
//! - **The saving door** (`save`): the only way writing goes in. It takes a save only on the
//!   revision it was made from (`rev == base_rev`): an open page never writes over a restored
//!   backup, nor into a note that is gone. A page made by a newer Dobo (its format above ours) is
//!   never saved over, nor one over 4 MB. One transaction; the plain text, the first words, how
//!   much it holds and the files it names are worked out from the JSON on the way in
//!   (`walk`), so nothing else ever reads a page's JSON but the page itself.
//! - **Start reads no writing:** `infos` gives the board each page's address, note, revision,
//!   first words and how much it holds, never its doc (kept last in the row, so reading the
//!   others never reads it); the page asks for it when it opens (`read`).
//! - **Removing a note never removes its writing.** Deleted for good (Empty the Trash), a written
//!   page is only marked gone (`gone_at`), and Undo takes the mark off (`ungone`); the next start
//!   drops it (`repair`). A page whose note an older Dobo deleted comes back at the next start,
//!   in a new note in the Trash, under the name it last had (`repair`).
//! - **What holds a note** is its writing, and its kind or filled details (kinds.rs, kept on the
//!   page's row, `HOLDS`): each of them alone keeps the note as writing does.
//! - **Links** in the writing (`page_links`, read by links.rs "Linked from") and the page's first
//!   picture (`cover`) are worked out at the door too.
//! - **Files:** the pictures, files and bookmark pictures a page names (their SHA-256 names, in
//!   `page-pictures`), kept in `page_files` at each save, so the clean-up at start never reads a
//!   page (lib.rs `purge_in`).

use crate::db::{self, Result, err};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// The page format this Dobo writes (src/lib/writing/types.ts `FORMAT`).
pub const FORMAT: i64 = 1;
/// The biggest page the door takes (its JSON, in bytes).
pub const MAX_BYTES: usize = 4 * 1024 * 1024;
/// The folder of the pages' pictures and files (under the files' root: filesplace.rs).
pub const PICTURES: &str = "page-pictures";
/// How many characters of a page's first words are kept (`PageInfo::summary`).
const SUMMARY_CHARS: usize = 140;

/// What the board knows of a page from the start (never its doc).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PageInfo {
    pub address: String,
    pub note: i64,
    pub format: i64,
    pub rev: i64,
    /// Its first words.
    pub summary: String,
    /// How much it holds: its words, and one for each picture, file, bookmark, divider or piece a
    /// newer Dobo made (0: nothing written).
    pub holds: i64,
    /// What it is ("This is a… Book": kinds.rs), the kind's id.
    pub kind: Option<String>,
    /// Goes up at each change of its kind or details (which never touch `rev`, the writing's).
    pub krev: i64,
    /// How many details are filled, those of another or a removed kind too.
    pub details: i64,
    /// Its first picture's stored name (a list's cards).
    pub cover: Option<String>,
}

/// The columns `PageInfo` is read from (`p`: pages, `t`: things).
const INFO_COLS: &str = "p.address, t.note_id, p.format, p.rev, p.summary, p.holds, p.kind, p.krev, p.details, p.cover";

fn info_from_row(r: &rusqlite::Row) -> rusqlite::Result<PageInfo> {
    let format = r.get(2)?;
    Ok(PageInfo {
        address: r.get(0)?,
        note: r.get(1)?,
        format,
        rev: read_as(r, 3, format)?,
        summary: read_as(r, 4, format)?,
        holds: read_as(r, 5, format)?,
        kind: read_as(r, 6, format)?,
        krev: read_as(r, 7, format)?,
        details: read_as(r, 8, format)?,
        cover: read_as(r, 9, format)?,
    })
}

/// The value `i` of a page kept as `format`: in one of a newer format, which may keep it another
/// way (never made right, mend.rs), nothing when it isn't what it is here, so that one such page
/// never hides the others.
fn read_as<T: rusqlite::types::FromSql + Default>(r: &rusqlite::Row, i: usize, format: i64) -> rusqlite::Result<T> {
    r.get(i).or_else(|e| if format > FORMAT { Ok(T::default()) } else { Err(e) })
}

/// A page with its doc, from the columns `p.address, t.note_id, p.format, p.rev, p.doc`.
fn page_from_row(r: &rusqlite::Row) -> rusqlite::Result<PageRead> {
    let format = r.get(2)?;
    Ok(PageRead { address: r.get(0)?, note: r.get(1)?, format, rev: read_as(r, 3, format)?, doc: doc_of(read_as(r, 4, format)?) })
}

/// A page with nothing written, as the page side makes one (src/lib/writing/types.ts `emptyPage`).
const EMPTY: &str = r#"{"format":1,"type":"doc","content":[{"type":"paragraph"}]}"#;

/// A page's JSON as it is given out: one at revision 0 (a kind or details, nothing written) is an
/// empty page, never "" (which is no JSON).
fn doc_of(doc: String) -> String {
    if doc.is_empty() { EMPTY.to_string() } else { doc }
}

/// A page as the page view opens it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PageRead {
    pub address: String,
    pub note: i64,
    pub format: i64,
    pub rev: i64,
    /// The page's JSON, as saved.
    pub doc: String,
}

/// What the door answers: saved (the page as it is now), or why not, with the page as saved (a
/// refusal is an answer, never an error: the page then shows the saved one and keeps what was
/// typed under "Not saved").
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum SaveAnswer {
    Saved { ok: bool, info: PageInfo },
    Refused { ok: bool, why: &'static str, saved: Option<PageRead> },
}

impl SaveAnswer {
    fn refused(why: &'static str, saved: Option<PageRead>) -> SaveAnswer {
        SaveAnswer::Refused { ok: false, why, saved }
    }
    /// Saved: the page's address (for the search index).
    pub fn saved_address(&self) -> Option<&str> {
        match self {
            SaveAnswer::Saved { info, .. } if !info.address.is_empty() => Some(&info.address),
            _ => None,
        }
    }
}

/// A save that began before a restore and reaches the notes after it (lib.rs `page_save`): refused
/// as "stale", with what the notes put back hold, so what was typed waits under "Not saved" and is
/// never written into them (audit-b recheck R3).
pub fn refused_after_restore(conn: &Connection, note: i64) -> Result<SaveAnswer> {
    Ok(SaveAnswer::refused("stale", read_any(conn, note)?.map(|(p, _)| p)))
}

/// The same for a board's page (lib.rs `page_save_place`).
pub fn place_after_restore(conn: &Connection, place: i64) -> Result<PlaceSaved> {
    Ok(PlaceSaved { answer: SaveAnswer::refused("stale", read_place(conn, place)?), made: None })
}

/// The tables, made in files from older versions (or restored backups). `doc` comes last in the
/// row: reading the columns before it never reads a long page (SQLite keeps what doesn't fit in
/// the row's own page in pages of its own, read only when that column is).
pub fn add_tables(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS pages (
            address TEXT PRIMARY KEY NOT NULL,
            format INTEGER NOT NULL DEFAULT 1,
            rev INTEGER NOT NULL DEFAULT 0,
            summary TEXT NOT NULL DEFAULT '',
            holds INTEGER NOT NULL DEFAULT 0,
            saved_at INTEGER,
            gone_at INTEGER,
            last_name TEXT NOT NULL DEFAULT '',
            last_space TEXT NOT NULL DEFAULT '',
            last_board INTEGER,
            kind TEXT,
            krev INTEGER NOT NULL DEFAULT 0,
            details INTEGER NOT NULL DEFAULT 0,
            cover TEXT,
            doc TEXT NOT NULL DEFAULT ''
         );
         CREATE INDEX IF NOT EXISTS pages_kind ON pages(kind, address) WHERE kind IS NOT NULL;
         CREATE TABLE IF NOT EXISTS page_files (
            address TEXT NOT NULL,
            name TEXT NOT NULL,
            kind TEXT NOT NULL,
            PRIMARY KEY (address, name, kind)
         );
         CREATE INDEX IF NOT EXISTS page_files_name ON page_files(name);
         CREATE TABLE IF NOT EXISTS page_files_let_go (
            name TEXT PRIMARY KEY NOT NULL,
            at INTEGER NOT NULL
         );",
    )
    .map_err(err)
}

// ---- What a page holds (its JSON, walked once, at the door) ----

/// A page's JSON, walked: what the door keeps beside it.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Walked {
    /// The words of each block that holds some: (its id, its words), in order (the search index's
    /// rows: a hit opens the page at that block).
    pub blocks: Vec<(String, String)>,
    /// Its first words.
    pub summary: String,
    /// `PageInfo::holds`.
    pub holds: i64,
    /// The files it names: (SHA-256 name, "picture" | "file" | "preview").
    pub files: Vec<(String, &'static str)>,
    /// The things its lines link to, in order, each once a block.
    pub links: Vec<PageLink>,
    /// Its first picture's stored name.
    pub cover: Option<String>,
}

/// A link in the writing: the block it is in, the thing's address, the sentence round it.
#[derive(Debug, Clone, PartialEq)]
pub struct PageLink {
    pub block: String,
    pub dst: String,
    pub words: String,
}

/// A name the page may give a picture or a file it holds: 64 hex digits, then maybe a short
/// extension (src/lib/writing/types.ts `STORED_NAME`). Never a path.
pub fn stored_name(s: &str) -> bool {
    let (hash, ext) = match s.split_once('.') {
        Some((h, e)) => (h, Some(e)),
        None => (s, None),
    };
    hash.len() == 64
        && hash.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        && ext.is_none_or(|e| (1..=8).contains(&e.len()) && e.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// A thing's address as a link in the writing names it: 32 hex digits (src/lib/writing/types.ts
/// `ADDRESS`).
pub fn address(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Blocks and line parts this version knows (src/lib/writing/types.ts `BLOCKS`, `INLINES`).
const KNOWN: [&str; 18] = [
    "doc", "paragraph", "heading", "bulletList", "orderedList", "listItem", "tickList", "tickItem", "blockquote", "toggle", "divider", "picture", "file", "bookmark", "list", "text", "hardBreak",
    "thing",
];
/// The marks this version knows (src/lib/writing/types.ts `MARKS`).
const KNOWN_MARKS: [&str; 5] = ["link", "bold", "italic", "underline", "colour"];
/// Of those, the ones that count as something written on their own.
const ATOMS: [&str; 5] = ["divider", "picture", "file", "bookmark", "list"];

/// Walks a page's JSON (`doc`: already parsed), its links by the names kept with them. (The preview's follows the same rules:
/// src/lib/backendMockPages.ts `walk`.)
#[cfg(test)]
pub fn walk(doc: &serde_json::Value) -> Walked {
    walk_named(doc, &|_| None)
}

/// The name a link shows now, by the address it names (None: the one kept with it. said.rs).
pub type Names<'a> = dyn Fn(&str) -> Option<String> + 'a;

/// `walk`, each link by the name its thing has now.
pub fn walk_named(doc: &serde_json::Value, names: &Names) -> Walked {
    let mut w = Walked::default();
    let mut words = String::new();
    let mut seen = std::collections::HashSet::new();
    walk_node(doc, "", names, &mut w, &mut words, &mut seen);
    w.holds += words.split_whitespace().count() as i64;
    w.summary = first_words(&words);
    w.files.sort();
    w.files.dedup();
    w
}

/// (`seen`: the links found, block and address, so one said twice in a block is one.)
fn walk_node(n: &serde_json::Value, block: &str, names: &Names, w: &mut Walked, all: &mut String, seen: &mut std::collections::HashSet<(String, String)>) {
    let Some(o) = n.as_object() else { return };
    let kind = o.get("type").and_then(|t| t.as_str()).unwrap_or("");
    let attrs = o.get("attrs").and_then(|a| a.as_object());
    let id = attrs.and_then(|a| a.get("id")).and_then(|v| v.as_str()).filter(|s| !s.is_empty()).unwrap_or(block).to_string();
    if !KNOWN.contains(&kind) || ATOMS.contains(&kind) {
        w.holds += 1;
    }
    // The files it names, whatever block names them (a newer Dobo's too: its pictures are kept).
    if let Some(a) = attrs {
        for key in ["pic", "file"] {
            if let Some(name) = a.get(key).and_then(|v| v.as_str()).filter(|s| stored_name(s)) {
                let what = match (kind, key) {
                    ("bookmark", _) => "preview",
                    (_, "file") => "file",
                    _ => "picture",
                };
                if w.cover.is_none() && kind == "picture" && key == "pic" {
                    w.cover = Some(name.to_string());
                }
                w.files.push((name.to_string(), what));
            }
        }
        // (A newer Dobo's piece may name its files under keys of its own, in lists or deeper:
        // every stored name anywhere in its attributes is kept, so saving here never lets them go
        // to the clean-up: audit D9.)
        if !KNOWN.contains(&kind) {
            names_in(&serde_json::Value::Object(a.clone()), &mut w.files);
        }
    }
    // A line's words (a paragraph's, a heading's; a newer Dobo's block holding words directly),
    // a file's name, a bookmark's title, a list's name: one row for the search index.
    let mut own = String::new();
    let mut links: Vec<(&str, usize, usize)> = vec![];
    match kind {
        "file" | "list" => own.push_str(attrs.and_then(|a| a.get("name")).and_then(|v| v.as_str()).unwrap_or("")),
        "bookmark" => own.push_str(attrs.and_then(|a| a.get("title")).and_then(|v| v.as_str()).unwrap_or("")),
        "picture" => own.push_str(attrs.and_then(|a| a.get("alt")).and_then(|v| v.as_str()).unwrap_or("")),
        _ => {}
    }
    if let Some(kids) = o.get("content").and_then(|c| c.as_array()) {
        for k in kids {
            match k.get("type").and_then(|t| t.as_str()) {
                Some("text") => {
                    marks_names(k, &mut w.files);
                    if let Some(t) = k.get("text").and_then(|t| t.as_str()) {
                        own.push_str(t);
                    }
                }
                Some("hardBreak") => own.push('\n'),
                // (A link: its name is part of the line's words; without one it counts all the same.)
                Some("thing") if thing_to(k).is_some() => {
                    marks_names(k, &mut w.files);
                    let now = thing_to(k).and_then(names);
                    let kept = || k.get("attrs").and_then(|a| a.get("name")).and_then(|v| v.as_str()).unwrap_or("");
                    let name = now.as_deref().unwrap_or_else(kept);
                    if name.trim().is_empty() {
                        w.holds += 1;
                    }
                    links.push((thing_to(k).unwrap_or(""), own.len(), name.len()));
                    own.push_str(name);
                }
                // (A line part a newer Dobo made, inside a line, or a link to what isn't an address:
                // its words are the line's.)
                Some(t) if (!KNOWN.contains(&t) || t == "thing") && k.get("content").is_none() => {
                    w.holds += 1;
                    if let Some(a) = k.get("attrs") {
                        names_in(a, &mut w.files);
                    }
                    marks_names(k, &mut w.files);
                    if let Some(t) = k.get("text").and_then(|t| t.as_str()) {
                        own.push_str(t);
                    }
                }
                _ => walk_node(k, &id, names, w, all, seen),
            }
        }
    }
    if !links.is_empty() {
        let said = Sentences::of(&own);
        for (dst, at, len) in links {
            if seen.insert((id.clone(), dst.to_string())) {
                w.links.push(PageLink { block: id.clone(), dst: dst.to_string(), words: said.round(at, len) });
            }
        }
    }
    if !own.trim().is_empty() {
        if !all.is_empty() {
            all.push('\n');
        }
        all.push_str(&own);
        // (Two blocks of one id can't be: the editor renews doubled ones. A block without one,
        // a newer Dobo's: its words go with the block around it.)
        match id.is_empty().then(|| w.blocks.iter_mut().rev().find(|(b, _)| b.is_empty())).flatten() {
            Some((_, t)) => {
                t.push('\n');
                t.push_str(&own);
            }
            None => w.blocks.push((id, own)),
        }
    }
}

/// What a link in a line names (None: not an address, a piece this version can't read).
fn thing_to(part: &serde_json::Value) -> Option<&str> {
    part.get("attrs").and_then(|a| a.get("to")).and_then(|v| v.as_str()).filter(|s| address(s))
}

/// The most characters kept of the sentence round a link ("Linked from").
const LINK_WORDS: usize = 160;

/// A block's words cut into sentences, once for all its links (a sentence ends at a new line, or
/// at ". ! ? …" with the quotes or brackets closing after it, then a space).
struct Sentences {
    /// The words, each run of spaces made one.
    flat: Vec<char>,
    /// For each byte of the words (and their end), how many characters of `flat` come before it.
    flat_at: Vec<usize>,
    /// Each end: where it begins, where the next sentence begins, where its own signs stop (bytes).
    ends: Vec<(usize, usize, usize)>,
}

impl Sentences {
    fn of(text: &str) -> Sentences {
        let mut s = Sentences { flat: vec![], flat_at: vec![0; text.len() + 1], ends: vec![] };
        for (i, c) in text.char_indices() {
            s.flat_at[i..i + c.len_utf8()].fill(s.flat.len());
            if !c.is_whitespace() {
                s.flat.push(c);
            } else if s.flat.last().is_some_and(|l| *l != ' ') {
                s.flat.push(' ');
            }
        }
        s.flat_at[text.len()] = s.flat.len();
        let mut chars = text.char_indices().peekable();
        while let Some((from, c)) = chars.next() {
            if c == '\n' {
                s.ends.push((from, from + 1, from));
                continue;
            }
            if !matches!(c, '.' | '!' | '?' | '…') {
                continue;
            }
            let mut signs = from + c.len_utf8();
            while let Some((i, c)) = chars.next_if(|(_, c)| matches!(c, '.' | '!' | '?' | '…')) {
                signs = i + c.len_utf8();
            }
            let mut next = None;
            while let Some((i, c)) = chars.next_if(|(_, c)| matches!(c, '”' | '"' | '»' | '’' | ')') || c.is_whitespace()) {
                if c.is_whitespace() {
                    next = Some((i + c.len_utf8(), signs));
                } else if next.is_none() || chars.peek().is_some_and(|(_, c)| c.is_whitespace()) {
                    signs = i + c.len_utf8();
                }
            }
            if let Some((next, signs)) = next {
                s.ends.push((from, next, signs));
            }
        }
        s
    }

    /// The sentence round the link at byte `at` (`len`: its name's), at most `LINK_WORDS`
    /// characters of it, cut between two words.
    fn round(&self, at: usize, len: usize) -> String {
        let from = match self.ends.partition_point(|e| e.1 <= at) {
            0 => 0,
            n => self.ends[n - 1].1,
        };
        let to = self.ends.get(self.ends.partition_point(|e| e.0 < at + len)).map_or(self.flat_at.len() - 1, |e| e.2);
        let (mut a, mut b) = (self.flat_at[from], self.flat_at[to.max(from)]);
        while a < b && self.flat[a] == ' ' {
            a += 1;
        }
        while b > a && self.flat[b - 1] == ' ' {
            b -= 1;
        }
        let said = &self.flat[a..b];
        if said.len() <= LINK_WORDS {
            return said.iter().collect();
        }
        let mut here = self.flat_at[at];
        while here > a && self.flat[here - 1] == ' ' {
            here -= 1;
        }
        let here = here - a.min(here);
        let start = here.saturating_sub(60).min(said.len() - (LINK_WORDS - 2));
        let mut cut = &said[start..start + LINK_WORDS - 2];
        let mut out = String::new();
        if start > 0 {
            out.push('…');
            if let Some(i) = cut.iter().position(|c| *c == ' ') {
                cut = &cut[i + 1..];
            }
        }
        let more = start + LINK_WORDS - 2 < said.len();
        if more && let Some(i) = cut.iter().rposition(|c| *c == ' ') {
            cut = &cut[..i];
        }
        out.extend(cut);
        if more {
            out.push('…');
        }
        out
    }
}

/// Every stored name anywhere in `v` (strings in lists and objects too), as files a page names.
fn names_in(v: &serde_json::Value, out: &mut Vec<(String, &'static str)>) {
    match v {
        serde_json::Value::String(s) if stored_name(s) => out.push((s.clone(), "file")),
        serde_json::Value::Array(a) => a.iter().for_each(|v| names_in(v, out)),
        serde_json::Value::Object(o) => o.values().for_each(|v| names_in(v, out)),
        _ => {}
    }
}

/// The stored names in the attributes of a line part's marks this version doesn't know.
fn marks_names(part: &serde_json::Value, out: &mut Vec<(String, &'static str)>) {
    for m in part.get("marks").and_then(|m| m.as_array()).into_iter().flatten() {
        if !m.get("type").and_then(|t| t.as_str()).is_some_and(|t| KNOWN_MARKS.contains(&t))
            && let Some(a) = m.get("attrs")
        {
            names_in(a, out);
        }
    }
}

/// The first words of `text`: its spaces made one, at most `SUMMARY_CHARS` characters, cut
/// between two words (with "…" when cut).
fn first_words(text: &str) -> String {
    let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= SUMMARY_CHARS {
        return flat;
    }
    let cut: String = flat.chars().take(SUMMARY_CHARS).collect();
    let cut = match cut.rfind(' ') {
        Some(i) if i > SUMMARY_CHARS / 2 => cut[..i].to_string(),
        _ => cut,
    };
    format!("{}…", cut.trim_end_matches([' ', ',', ';', ':', '.']))
}

// ---- All or nothing ----

/// `f`, all or nothing, on its own or inside a transaction of the caller's (as things.rs).
fn all_or_nothing<T>(conn: &Connection, f: impl FnOnce() -> Result<T>) -> Result<T> {
    let alone = conn.is_autocommit();
    conn.execute_batch("SAVEPOINT pages").map_err(err)?;
    let done = f().and_then(|v| conn.execute_batch("RELEASE pages").map(|_| v).map_err(err));
    if done.is_err() {
        let _ = conn.execute_batch(if alone { "ROLLBACK" } else { "ROLLBACK TO pages; RELEASE pages" });
    }
    done
}

// ---- Reading ----

/// Every page the board shows (never a gone one), with its note: names only, never the doc.
pub fn infos(conn: &Connection) -> Result<Vec<PageInfo>> {
    let mut st = conn
        .prepare(&format!("SELECT {INFO_COLS} FROM pages p JOIN things t ON t.address = p.address WHERE p.gone_at IS NULL AND t.note_id IS NOT NULL ORDER BY t.note_id"))
        .map_err(err)?;
    st.query_map([], info_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

/// One note's page as `infos` gives it (None: none, or gone).
pub fn info_of(conn: &Connection, note: i64) -> Result<Option<PageInfo>> {
    conn.query_row(&format!("SELECT {INFO_COLS} FROM pages p JOIN things t ON t.address = p.address WHERE p.gone_at IS NULL AND t.note_id = ?1"), [note], info_from_row)
        .optional()
        .map_err(err)
}

/// A thing's page made at revision 0 when it has none: a kind or details hang on it, nothing is
/// written yet. Its last name, space and board as its note has them, so a note an older Dobo
/// deletes comes back under its name (`repair`). Inside the caller's transaction.
pub fn ensure(conn: &Connection, address: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO pages (address, saved_at, last_name, last_space, last_board)
         SELECT t.address, ?2, COALESCE(n.title, t.last_name), COALESCE(n.space, t.last_space), n.board_id
         FROM things t LEFT JOIN notes n ON n.id = t.note_id WHERE t.address = ?1
         ON CONFLICT(address) DO NOTHING",
        params![address, db::now_ms()],
    )
    .map_err(err)?;
    Ok(())
}

/// The page of a board: its own note's, with its doc (None: no note of its own yet).
pub fn read_place(conn: &Connection, place: i64) -> Result<Option<PageRead>> {
    match crate::things::row(conn, "place_id = ?1", [place])?.and_then(|t| t.note_id) {
        Some(note) => read(conn, note),
        None => Ok(None),
    }
}

/// What saving a board's page answers: as for a note's, and the board's own note when this very
/// save made it.
#[derive(Serialize, Clone, Debug)]
pub struct PlaceSaved {
    #[serde(flatten)]
    pub answer: SaveAnswer,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub made: Option<crate::vault::PlaceMade>,
}

/// Saves the page of a board (`save`'s rules): the first save that holds something makes its own
/// note (vault.rs `own_note`), its row and the page in one transaction. One that holds nothing, or
/// is refused, makes no note (answered with no note yet: 0). Refused as "gone" when there is no
/// such board, or it is put away.
pub fn save_place(conn: &Connection, place: i64, base_rev: i64, doc: &str, now: i64) -> Result<PlaceSaved> {
    let mut nothing = None;
    let done = all_or_nothing(conn, || {
        let Some((note, thing, new)) = crate::vault::own_note(conn, place)? else {
            return Ok(PlaceSaved { answer: SaveAnswer::refused("gone", read_place(conn, place)?), made: None });
        };
        let answer = save(conn, note.id, base_rev, doc, now)?;
        if new && !matches!(&answer, SaveAnswer::Saved { info, .. } if info.rev > 0) {
            // (An error, so the note just made is taken back, its row with it.)
            nothing = Some(answer);
            return Err("nothing to make a note for".into());
        }
        Ok(PlaceSaved { answer, made: new.then_some(crate::vault::PlaceMade { note, thing }) })
    });
    match nothing {
        None => done,
        Some(SaveAnswer::Saved { ok, info }) => {
            let address = crate::things::row(conn, "place_id = ?1", [place])?.map(|t| t.address).unwrap_or_default();
            Ok(PlaceSaved { answer: SaveAnswer::Saved { ok, info: PageInfo { address, note: 0, ..info } }, made: None })
        }
        Some(refused) => Ok(PlaceSaved { answer: refused, made: None }),
    }
}

/// A note's page with its doc (None: none yet, or it's gone).
pub fn read(conn: &Connection, note: i64) -> Result<Option<PageRead>> {
    conn.query_row(
        "SELECT p.address, t.note_id, p.format, p.rev, p.doc FROM pages p JOIN things t ON t.address = p.address
         WHERE t.note_id = ?1 AND p.gone_at IS NULL",
        [note],
        page_from_row,
    )
    .optional()
    .map_err(err)
}

// ---- The saving door ----

/// Saves `doc` (a page's JSON) as note `note`'s page, made from revision `base_rev` (0: no page
/// yet). Taken only when the page saved is still at `base_rev`; a page not there yet only at 0,
/// for a note that is there and not put away. Refused: one made by a newer Dobo (`newer`), over
/// 4 MB or too deep to be read again (`too-big`), on another revision (`stale`), or whose note is gone (`gone`). A first save
/// that holds nothing writes nothing (answered with revision 0): a note gets its `things` row and
/// its page with its first words. One transaction (inside the caller's, if any). `now`: the time.
pub fn save(conn: &Connection, note: i64, base_rev: i64, doc: &str, now: i64) -> Result<SaveAnswer> {
    let current = read_any(conn, note)?;
    if doc.len() > MAX_BYTES {
        return Ok(SaveAnswer::refused("too-big", current.map(|(p, _)| p)));
    }
    let json: serde_json::Value = match serde_json::from_str(doc) {
        Ok(j) => j,
        // (Blocks inside blocks past 128 levels of JSON, which couldn't be read again either: said as
        // a page too big is. The editor stops well before, writing/depth.ts.)
        Err(e) if e.to_string().contains("recursion limit") => return Ok(SaveAnswer::refused("too-big", current.map(|(p, _)| p))),
        Err(e) => return Err(format!("not a page: {e}")),
    };
    if json.get("type").and_then(|t| t.as_str()) != Some("doc") {
        return Err("not a page: no doc".into());
    }
    // (No format at all: the first, as a page written before the number was.)
    let format = match json.get("format") {
        None => FORMAT,
        Some(f) => f.as_i64().filter(|f| *f >= 1).unwrap_or(i64::MAX),
    };
    if format > FORMAT || current.as_ref().is_some_and(|(p, _)| p.format > FORMAT) {
        return Ok(SaveAnswer::refused("newer", current.map(|(p, _)| p)));
    }
    type Live = (String, String, Option<i64>, bool);
    let live: Option<Live> = conn
        .query_row("SELECT title, space, board_id, archived != 0 FROM notes WHERE id = ?1", [note], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .optional()
        .map_err(err)?;
    let Some((name, space, board, archived)) = live else { return Ok(SaveAnswer::refused("gone", current.map(|(p, _)| p))) };
    match &current {
        Some((p, gone)) if *gone => return Ok(SaveAnswer::refused("gone", Some(p.clone()))),
        Some((p, _)) if p.rev != base_rev => return Ok(SaveAnswer::refused("stale", Some(p.clone()))),
        None if base_rev != 0 => return Ok(SaveAnswer::refused("stale", None)),
        None if archived => return Ok(SaveAnswer::refused("gone", None)),
        _ => {}
    }
    let walked = walk_named(&json, &|a| crate::said::name_now(conn, a).ok().flatten());
    if current.is_none() && walked.holds == 0 {
        let address = conn.query_row("SELECT address FROM things WHERE note_id = ?1", [note], |r| r.get(0)).optional().map_err(err)?.unwrap_or_default();
        return Ok(SaveAnswer::Saved { ok: true, info: PageInfo { address, note, format, rev: 0, summary: String::new(), holds: 0, kind: None, krev: 0, details: 0, cover: None } });
    }
    all_or_nothing(conn, || {
        conn.execute(
            "INSERT INTO things (address, note_id, last_name, last_space) VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3)
             ON CONFLICT(note_id) DO NOTHING",
            params![note, name, space],
        )
        .map_err(err)?;
        let address: String = conn.query_row("SELECT address FROM things WHERE note_id = ?1", [note], |r| r.get(0)).map_err(err)?;
        // (Never past what the page can count: a file's own number may be anything.)
        let rev = if base_rev >= crate::mend::REV_MAX { 1 } else { base_rev + 1 };
        conn.execute(
            "INSERT INTO pages (address, format, rev, summary, holds, saved_at, gone_at, last_name, last_space, last_board, cover, doc)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(address) DO UPDATE SET format = excluded.format, rev = excluded.rev, summary = excluded.summary,
                holds = excluded.holds, saved_at = excluded.saved_at, gone_at = NULL, last_name = excluded.last_name,
                last_space = excluded.last_space, last_board = excluded.last_board, cover = excluded.cover, doc = excluded.doc",
            params![address, format, rev, walked.summary, walked.holds, now, name, space, board, walked.cover, doc],
        )
        .map_err(err)?;
        keep_files(conn, &address, &walked.files, now)?;
        keep_links(conn, &address, &walked.links)?;
        Ok(SaveAnswer::Saved { ok: true, info: info_of(conn, note)?.ok_or("the page just saved isn't there")? })
    })
}

/// A note's page, gone or not (with whether it is).
fn read_any(conn: &Connection, note: i64) -> Result<Option<(PageRead, bool)>> {
    conn.query_row(
        "SELECT p.address, t.note_id, p.format, p.rev, p.doc, p.gone_at IS NOT NULL FROM pages p JOIN things t ON t.address = p.address WHERE t.note_id = ?1",
        [note],
        |r| Ok((page_from_row(r)?, r.get(5)?)),
    )
    .optional()
    .map_err(err)
}

fn keep_files(conn: &Connection, address: &str, files: &[(String, &'static str)], now: i64) -> Result<()> {
    let_go(conn, "address = ?1", [address], now)?;
    conn.execute("DELETE FROM page_files WHERE address = ?1", [address]).map_err(err)?;
    let mut st = conn.prepare("INSERT OR IGNORE INTO page_files (address, name, kind) VALUES (?1, ?2, ?3)").map_err(err)?;
    for (name, kind) in files {
        st.execute(params![address, name, kind]).map_err(err)?;
    }
    Ok(())
}

/// The links a page holds, as just saved. (Never a thing's rows dropped for its note's sake: only
/// with its page, or at the next start once the thing itself is gone: vault.rs `repair_rows`.)
fn keep_links(conn: &Connection, address: &str, links: &[PageLink]) -> Result<()> {
    conn.execute("DELETE FROM page_links WHERE address = ?1", [address]).map_err(err)?;
    let mut st = conn.prepare("INSERT INTO page_links (address, block, dst, words) VALUES (?1, ?2, ?3, ?4)").map_err(err)?;
    for l in links {
        st.execute(params![address, l.block, l.dst, l.words]).map_err(err)?;
    }
    Ok(())
}

/// The files named by the rows of `page_files` matching `which` (SQL, with `args`), about to be
/// deleted: when each was let go is kept (`page_files_let_go`), so the clean-up at start gives
/// each a day from then, not from when it was first stored (a block cut, Dobo restarted, then
/// pasted: its picture is still there; audit D4). A name still named elsewhere just has its time
/// renewed; it is kept anyway while named.
fn let_go(conn: &Connection, which: &str, args: impl rusqlite::Params, now: i64) -> Result<()> {
    conn.execute(
        &format!(
            "INSERT INTO page_files_let_go (name, at) SELECT DISTINCT lower(name), {now} FROM page_files WHERE {which}
             ON CONFLICT(name) DO UPDATE SET at = max(at, excluded.at)"
        ),
        args,
    )
    .map_err(err)?;
    Ok(())
}

/// The files let go less than `grace` ms before `now` (lower case): the clean-up keeps them.
/// The times older than that are forgotten. A file without the table: none.
pub fn let_go_lately(conn: &Connection, now: i64, grace: i64) -> Result<std::collections::HashSet<String>> {
    let has: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'page_files_let_go')", [], |r| r.get(0)).map_err(err)?;
    if !has {
        return Ok(Default::default());
    }
    let since = now - grace;
    let kept = conn
        .prepare("SELECT name FROM page_files_let_go WHERE at >= ?1")
        .and_then(|mut st| st.query_map([since], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<std::collections::HashSet<_>>>())
        .map_err(err)?;
    // (Past their day: those named again keep their rows in page_files, the others go now.)
    let _ = conn.execute("DELETE FROM page_files_let_go WHERE at < ?1", [since]);
    Ok(kept)
}

// ---- Notes going, and coming back ----

/// A note deleted for good (Empty the Trash) whose page holds something: the page is only
/// marked gone (its `things` row stays, so Undo finds it: `ungone`); the next start drops it.
pub fn mark_gone(conn: &Connection, note: i64, now: i64) -> Result<()> {
    conn.execute("UPDATE pages SET gone_at = ?2 WHERE address IN (SELECT address FROM things WHERE note_id = ?1) AND gone_at IS NULL", params![note, now]).map_err(err)?;
    Ok(())
}

/// Notes put back (an Undo after a delete: lib.rs `restore`): their pages are theirs again, and
/// their last name, space and board as they are now.
pub fn ungone(conn: &Connection, notes: &[i64]) -> Result<()> {
    for &n in notes {
        conn.execute("UPDATE pages SET gone_at = NULL WHERE address IN (SELECT address FROM things WHERE note_id = ?1)", [n]).map_err(err)?;
        refresh(conn, n)?;
    }
    Ok(())
}

/// A note's page, its files' rows and its links dropped (its note deleted with nothing written, or after 30
/// days in the Trash: things.rs `purge`). Inside the caller's transaction.
pub fn drop_of_note(conn: &Connection, note: i64) -> Result<()> {
    let_go(conn, "address IN (SELECT address FROM things WHERE note_id = ?1)", [note], db::now_ms())?;
    conn.execute("DELETE FROM page_files WHERE address IN (SELECT address FROM things WHERE note_id = ?1)", [note]).map_err(err)?;
    conn.execute("DELETE FROM page_links WHERE address IN (SELECT address FROM things WHERE note_id = ?1)", [note]).map_err(err)?;
    conn.execute("DELETE FROM pages WHERE address IN (SELECT address FROM things WHERE note_id = ?1)", [note]).map_err(err)?;
    Ok(())
}

/// A note's page keeps its note's name, space and board as they are now (a rename, a move): what
/// it comes back as if an older Dobo deletes the note (`repair`).
pub fn refresh(conn: &Connection, note: i64) -> Result<()> {
    conn.execute(
        "UPDATE pages SET last_name = n.title, last_space = n.space, last_board = n.board_id
         FROM things t JOIN notes n ON n.id = t.note_id
         WHERE t.address = pages.address AND t.note_id = ?1
           AND (pages.last_name IS NOT n.title OR pages.last_space IS NOT n.space OR pages.last_board IS NOT n.board_id)",
        [note],
    )
    .map_err(err)?;
    Ok(())
}

/// SQL: page `p`'s note is there. (A board only linked to has an address and no note: that alone
/// is none, a page needs one to show on.)
const LIVE: &str = "EXISTS (SELECT 1 FROM things t WHERE t.address = p.address AND t.note_id IN (SELECT id FROM notes))";

/// SQL: page `p` holds something: writing, filled details (hidden ones too) or a kind (vault.rs
/// `kept`).
const HOLDS: &str = "(p.holds > 0 OR p.details > 0 OR p.kind IS NOT NULL)";

/// At each start (db.rs `migrate`, after vault.rs `repair_boards`, before things.rs `repair`, so on
/// a backup made ready to restore too), all or nothing, in this order:
/// 1. pages gone (deleted for good) whose note is still gone are dropped, with their files' rows
///    and links; where it came back, the mark goes;
/// 2. each page's last name, space and board, as its note has them now;
/// 3. a page with no mark whose note or `things` row is gone (an older Dobo deleted the note, or
///    emptied its Archive or the Trash; step A's repair dropped its row): holding something
///    (`HOLDS`), it comes back in a new note in the Trash, under its last name, on its board if
///    that's still there, with its kind and details, which hang on the same address; a board's, in
///    a new note of its own, put away if the board is. Holding nothing, it's dropped.
///
/// How many pages were made right.
pub fn repair(conn: &Connection, look: crate::things::Look) -> Result<usize> {
    all_or_nothing(conn, || {
        let drop = |which: &str| -> Result<usize> {
            let_go(conn, &format!("address IN ({which})"), [], look.now)?;
            for table in ["page_files", "page_links"] {
                conn.execute(&format!("DELETE FROM {table} WHERE address IN ({which})"), []).map_err(err)?;
            }
            conn.execute(&format!("DELETE FROM pages WHERE address IN ({which})"), []).map_err(err)
        };
        let mut n = drop(&format!("SELECT p.address FROM pages p WHERE p.gone_at IS NOT NULL AND NOT {LIVE}"))?;
        n += conn.execute(&format!("UPDATE pages SET gone_at = NULL WHERE gone_at IS NOT NULL AND address IN (SELECT p.address FROM pages p WHERE {LIVE})"), []).map_err(err)?;
        conn.execute(
            "UPDATE pages SET last_name = n.title, last_space = n.space, last_board = n.board_id
             FROM things t JOIN notes n ON n.id = t.note_id
             WHERE t.address = pages.address
               AND (pages.last_name IS NOT n.title OR pages.last_space IS NOT n.space OR pages.last_board IS NOT n.board_id)",
            [],
        )
        .map_err(err)?;
        // (A board's, its note gone: emptied, it goes too, so its next first writing starts a page
        // again; never written, it stays, as long as the board has its address.)
        n += drop(&format!(
            "SELECT p.address FROM pages p WHERE p.gone_at IS NULL AND NOT {HOLDS} AND NOT {LIVE}
               AND (p.rev > 0 OR NOT EXISTS (SELECT 1 FROM things t WHERE t.address = p.address AND t.place_id IS NOT NULL))"
        ))?;
        type Orphan = (String, String, String, Option<i64>);
        let orphans: Vec<Orphan> = conn
            .prepare(&format!("SELECT p.address, p.last_name, p.last_space, p.last_board FROM pages p WHERE p.gone_at IS NULL AND {HOLDS} AND NOT {LIVE} ORDER BY p.saved_at, p.address"))
            .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect())
            .map_err(err)?;
        // (In the Trash at its clock's time, never moving the clock itself: this also runs on a
        // backup made ready to restore. Never the PC's date, when there is a clock: one set wrong,
        // years back, and the same start would empty it.)
        let at = crate::things::read_clock(conn).map_or(look.now, |c| c.at);
        for (address, name, space, board) in orphans {
            // (Its row may still name the note that is gone.)
            conn.execute("UPDATE things SET note_id = NULL WHERE address = ?1 AND note_id NOT IN (SELECT id FROM notes)", [&address]).map_err(err)?;
            if !own_again(conn, &address, look)? {
                in_the_trash(conn, &address, &name, &space, board, at, look)?;
            }
            n += 1;
        }
        Ok(n)
    })
}

/// A page whose note is gone, its thing a board: a new note of the board's own, at home. False:
/// not a board that is there. (vault.rs `repair_boards` has done it, but when it couldn't run.)
fn own_again(conn: &Connection, address: &str, look: crate::things::Look) -> Result<bool> {
    type Board = (i64, String, String, String, Option<String>);
    let board: Option<Board> = conn
        .query_row(
            "SELECT p.id, p.kind, p.name, p.space, t.away_with FROM things t JOIN places p ON p.id = t.place_id WHERE t.address = ?1 AND p.kind <> 'folder'",
            [address],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
        .map_err(err)?;
    let Some((place, kind, name, space, with)) = board else { return Ok(false) };
    if kind == "board" {
        return Ok(crate::vault::own_note(conn, place)?.is_some());
    }
    // (Put away: the note goes with it, archived at the time the board's mark gives.)
    let name = if name == "Inbox" { "Inbox (2)".to_string() } else { name };
    let note = db::create_note_on(conn, &name, &space, "soft", "Butter", None)?.id;
    let was: Option<i64> = with.and_then(|w| serde_json::from_str::<serde_json::Value>(&w).ok()).and_then(|w| w["archived_at"].as_i64());
    conn.execute("UPDATE notes SET board_id = ?2, archived = 1, archived_at = ?3 WHERE id = ?1", params![note, place, was.unwrap_or(look.now)]).map_err(err)?;
    conn.execute("UPDATE things SET note_id = ?2, last_name = ?3, last_space = ?4 WHERE address = ?1", params![address, note, name, space]).map_err(err)?;
    refresh(conn, note)?;
    Ok(true)
}

/// A page whose note is gone: a new note in the Trash, under its last name and at the same address.
fn in_the_trash(conn: &Connection, address: &str, name: &str, space: &str, board: Option<i64>, at: i64, look: crate::things::Look) -> Result<()> {
    let space = if space.is_empty() { "work" } else { space };
    let made = db::create_note_on(conn, name, space, "soft", "Butter", board)?;
    // (Its board put away: it is on it all the same, for when that comes back.)
    conn.execute(
        "UPDATE notes SET board_id = (SELECT id FROM places WHERE id = ?2 AND space = ?3 AND kind = ?4) WHERE id = ?1 AND board_id IS NULL",
        params![made.id, board, space, crate::vault::AWAY],
    )
    .map_err(err)?;
    // (Called "Inbox" in a space whose Inbox is gone, the new note would be that Inbox, which
    // never goes to the Trash: it is put away first.)
    if name == "Inbox" {
        conn.execute("UPDATE notes SET archived = 1, archived_at = ?2 WHERE id = ?1", params![made.id, look.now]).map_err(err)?;
    }
    conn.execute(
        "INSERT INTO things (address, note_id, last_name, last_space) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(address) DO UPDATE SET note_id = excluded.note_id, place_id = NULL, last_name = excluded.last_name, last_space = excluded.last_space",
        params![address, made.id, name, space],
    )
    .map_err(err)?;
    crate::things::trash(conn, &[made.id], Some(at), look)?;
    refresh(conn, made.id)
}

/// A backup's `pages` as Dobo makes it (`add_tables`), or none: every column, one row per
/// address (the door's `ON CONFLICT(address)` needs it), Dobo's types. A crafted one is refused
/// before anything is put back (backup.rs).
pub fn backup_ok(src: &Connection) -> rusqlite::Result<bool> {
    let cols: Vec<(String, i64)> = src.prepare("SELECT name, pk FROM pragma_table_info('pages')")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    if cols.is_empty() {
        return Ok(true);
    }
    let has = |c: &str| cols.iter().any(|(n, _)| n == c);
    if !["address", "format", "rev", "summary", "holds", "saved_at", "gone_at", "last_name", "last_space", "last_board", "kind", "krev", "details", "cover", "doc"]
        .iter()
        .all(|c| has(c))
        || !cols.iter().any(|(n, pk)| n == "address" && *pk == 1)
        || cols.iter().filter(|(_, pk)| *pk > 0).count() != 1
    {
        return Ok(false);
    }
    let odd: bool = src.query_row(
        "SELECT EXISTS(SELECT 1 FROM pages WHERE typeof(address) <> 'text' OR typeof(format) <> 'integer' OR typeof(rev) <> 'integer'
            OR typeof(summary) <> 'text' OR typeof(holds) <> 'integer' OR typeof(doc) <> 'text' OR typeof(last_name) <> 'text'
            OR typeof(last_space) <> 'text' OR (gone_at IS NOT NULL AND typeof(gone_at) <> 'integer')
            OR (saved_at IS NOT NULL AND typeof(saved_at) <> 'integer') OR (last_board IS NOT NULL AND typeof(last_board) <> 'integer')
            OR typeof(kind) NOT IN ('text', 'null') OR typeof(krev) <> 'integer' OR typeof(details) <> 'integer' OR typeof(cover) NOT IN ('text', 'null'))",
        [],
        |r| r.get(0),
    )?;
    if odd {
        return Ok(false);
    }
    let files: Vec<String> = src.prepare("SELECT name FROM pragma_table_info('page_files')")?.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    if !(files.is_empty() || ["address", "name", "kind"].iter().all(|c| files.iter().any(|f| f == c))) {
        return Ok(false);
    }
    // (The names let go, `let_go`: keyed by name alone, or every save would fail at its ON
    // CONFLICT. Audit-b recheck R4.)
    let go: Vec<(String, i64)> = src.prepare("SELECT name, pk FROM pragma_table_info('page_files_let_go')")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    Ok(go.is_empty() || (go.iter().any(|(n, _)| n == "at") && go.iter().filter(|(_, pk)| *pk > 0).map(|(n, _)| n.as_str()).eq(["name"])))
}

/// Every file name the pages name (their pictures, files and bookmark pictures), gone pages and
/// those in the Trash included. A file without the table (made before pages were): none. A read
/// that fails is an error, never "none" (the clean-up would empty the folder).
pub fn file_names(conn: &Connection) -> Result<std::collections::HashSet<String>> {
    let has: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'page_files')", [], |r| r.get(0)).map_err(err)?;
    if !has {
        return Ok(Default::default());
    }
    conn.prepare("SELECT name FROM page_files")
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<std::collections::HashSet<_>>>())
        .map_err(err)
}

/// How many pages hold something, writing, a kind or details (the recovery screen's counts), 0
/// without the table.
pub fn count(conn: &Connection) -> Option<i64> {
    let has: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pages')", [], |r| r.get(0)).ok()?;
    if !has {
        return Some(0);
    }
    conn.query_row("SELECT COUNT(*) FROM pages WHERE (holds > 0 OR details > 0 OR kind IS NOT NULL) AND gone_at IS NULL", [], |r| r.get(0)).ok()
}

/// Each page's (address, the writing's revision, its kind's and details'), gone ones left out:
/// what the search index compares itself with (search.rs).
pub fn revisions(conn: &Connection) -> Result<Vec<(String, i64, i64)>> {
    conn.prepare("SELECT address, rev, krev FROM pages WHERE gone_at IS NULL")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)
}

/// One page's links, in the order of its writing (links.rs "Linked from").
pub fn links_of(conn: &Connection, address: &str) -> Result<Vec<PageLink>> {
    let doc: Option<String> = conn.query_row("SELECT doc FROM pages WHERE address = ?1", [address], |r| r.get(0)).optional().map_err(err)?;
    Ok(doc.and_then(|d| serde_json::from_str(&d).ok()).map(|j| walk_named(&j, &|_| None).links).unwrap_or_default())
}

/// A page's blocks: (its id, its words).
pub type Blocks = Vec<(String, String)>;

/// One page's revisions (as `revisions`) and blocks, walked with these names (None: not there, or gone): for
/// the search index.
pub fn blocks_of(conn: &Connection, address: &str, names: &Names) -> Result<Option<(i64, i64, Blocks)>> {
    let row: Option<(i64, i64, String)> = conn
        .query_row("SELECT rev, krev, doc FROM pages WHERE address = ?1 AND gone_at IS NULL", [address], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()
        .map_err(err)?;
    Ok(row.map(|(rev, krev, doc)| (rev, krev, serde_json::from_str(&doc).map(|j| walk_named(&j, names).blocks).unwrap_or_default())))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::db::create_note;
    use crate::things::{self, Look, TRASH};

    pub(crate) fn temp_db() -> (Connection, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("dobo-pages-{}", db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("t.sqlite");
        (db::open(&file).unwrap(), file)
    }

    fn lk(now: i64) -> Look {
        Look { now, run: 1, mono: now }
    }

    pub(crate) fn page(words: &str) -> String {
        serde_json::json!({ "format": 1, "type": "doc", "content": [
            { "type": "paragraph", "attrs": { "id": "b1" }, "content": [{ "type": "text", "text": words }] }
        ]})
        .to_string()
    }

    fn empty() -> String {
        serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "e" } }] }).to_string()
    }

    fn saved(a: SaveAnswer) -> PageInfo {
        match a {
            SaveAnswer::Saved { info, .. } => info,
            other => panic!("refused: {other:?}"),
        }
    }

    fn why(a: SaveAnswer) -> &'static str {
        match a {
            SaveAnswer::Refused { why, .. } => why,
            other => panic!("saved: {other:?}"),
        }
    }

    #[test]
    fn the_door_takes_only_the_revision_it_was_made_from() {
        let (c, _) = temp_db();
        let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
        // A page not there yet: only at 0.
        assert_eq!(why(save(&c, n.id, 3, &page("hello"), 1).unwrap()), "stale");
        let first = saved(save(&c, n.id, 0, &page("hello there"), 1).unwrap());
        assert_eq!((first.rev, first.holds, first.summary.as_str(), first.note), (1, 2, "hello there", n.id));
        assert_eq!(first.address.len(), 32, "the things row's address");
        assert_eq!(things::of_note(&c, n.id).unwrap().unwrap().address, first.address);
        // Another revision: refused, the saved page given back.
        let SaveAnswer::Refused { why: said, saved: Some(back), .. } = save(&c, n.id, 0, &page("over it"), 2).unwrap() else { panic!() };
        assert_eq!((said, back.rev), ("stale", 1));
        assert!(back.doc.contains("hello there"));
        let next = saved(save(&c, n.id, 1, &page("again"), 3).unwrap());
        assert_eq!(next.rev, 2);
        assert_eq!(read(&c, n.id).unwrap().unwrap().doc, page("again"));
        // A note that's gone: refused.
        assert_eq!(why(save(&c, 9_999, 0, &page("x"), 4).unwrap()), "gone");
        // A note put away has no new page.
        let a = create_note(&c, "Old", "work", "soft", "Butter").unwrap();
        db::update_note(&c, &db::Note { archived: true, ..a.clone() }).unwrap();
        assert_eq!(why(save(&c, a.id, 0, &page("x"), 5).unwrap()), "gone");
        // Not a page at all: an error, nothing written.
        assert!(save(&c, n.id, 2, "{\"type\":\"nope\"}", 6).is_err());
        assert!(save(&c, n.id, 2, "not json", 6).is_err());
        assert_eq!(read(&c, n.id).unwrap().unwrap().rev, 2);
    }

    #[test]
    fn a_newer_page_and_a_big_one_are_never_saved() {
        let (c, _) = temp_db();
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        let newer = serde_json::json!({ "format": 2, "type": "doc", "content": [] }).to_string();
        assert_eq!(why(save(&c, n.id, 0, &newer, 1).unwrap()), "newer");
        saved(save(&c, n.id, 0, &page("mine"), 1).unwrap());
        // A newer Dobo saved over it: ours never writes over that.
        c.execute("UPDATE pages SET format = 2", []).unwrap();
        assert_eq!(why(save(&c, n.id, 1, &page("again"), 2).unwrap()), "newer");
        c.execute("UPDATE pages SET format = 1", []).unwrap();
        let big = page(&"word ".repeat(MAX_BYTES / 5 + 10));
        assert_eq!(why(save(&c, n.id, 1, &big, 3).unwrap()), "too-big");
        assert_eq!(read(&c, n.id).unwrap().unwrap().doc, page("mine"));
    }

    #[test]
    fn a_first_save_holding_nothing_writes_nothing() {
        let (c, _) = temp_db();
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        let info = saved(save(&c, n.id, 0, &empty(), 1).unwrap());
        assert_eq!((info.rev, info.holds), (0, 0));
        assert!(read(&c, n.id).unwrap().is_none());
        assert!(things::of_note(&c, n.id).unwrap().is_none(), "no things row yet");
        // Emptied later: kept, holding nothing.
        saved(save(&c, n.id, 0, &page("x"), 2).unwrap());
        let info = saved(save(&c, n.id, 1, &empty(), 3).unwrap());
        assert_eq!((info.rev, info.holds), (2, 0));
    }

    /// Audit before 1.7.0, D3: a page too deep to be read again is refused in words, as one too
    /// big; the deepest the editor lets (writing/depth.ts, 20 levels of a list) is taken.
    #[test]
    fn a_page_too_deep_is_refused_in_words() {
        let (c, _) = temp_db();
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        let lists = |deep: usize| {
            let line = |i: usize| serde_json::json!({ "type": "paragraph", "attrs": { "id": format!("p{i}") }, "content": [{ "type": "text", "text": "line", "marks": [{ "type": "link", "attrs": { "href": "https://x.y" } }] }] });
            let mut b = line(0);
            for i in 1..=deep {
                b = serde_json::json!({ "type": "bulletList", "attrs": { "id": format!("l{i}") }, "content": [{ "type": "listItem", "content": [line(i), b] }] });
            }
            serde_json::json!({ "format": 1, "type": "doc", "content": [b] }).to_string()
        };
        assert_eq!(saved(save(&c, n.id, 0, &lists(20), 1).unwrap()).rev, 1);
        assert_eq!(why(save(&c, n.id, 1, &lists(60), 1).unwrap()), "too-big");
        assert_eq!(read(&c, n.id).unwrap().unwrap().doc, lists(20), "what was there stays");
    }

    /// A kind or details with nothing written: a page at revision 0, read as an empty page (never
    /// "", which the page side can't read), and saved over at 0.
    #[test]
    fn a_page_at_revision_0_opens_empty_and_takes_its_first_writing() {
        let (c, _) = temp_db();
        let board = crate::places::create(&c, "work", "board", None, "Books", None).unwrap();
        let n = db::create_note_on(&c, "Dune", "work", "soft", "Butter", Some(board.id)).unwrap();
        c.execute("INSERT INTO things (address, note_id) VALUES ('d', ?1)", [n.id]).unwrap();
        ensure(&c, "d").unwrap();
        ensure(&c, "d").unwrap();
        c.execute("UPDATE pages SET kind = 'k', krev = 1, details = 2", []).unwrap();
        let last: (String, String, Option<i64>) = c.query_row("SELECT last_name, last_space, last_board FROM pages", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!(last, ("Dune".into(), "work".into(), Some(board.id)), "what it comes back as, deleted by an older Dobo");
        let open = read(&c, n.id).unwrap().unwrap();
        assert_eq!((open.rev, open.doc.as_str()), (0, EMPTY));
        assert_eq!(walk(&serde_json::from_str(EMPTY).unwrap()).holds, 0);
        let info = saved(save(&c, n.id, 0, &page("Slow at first"), 1).unwrap());
        assert_eq!((info.rev, info.holds, info.kind.as_deref(), info.krev, info.details), (1, 3, Some("k"), 1, 2), "its kind and details kept");
        assert_eq!(infos(&c).unwrap(), [info]);
        assert_eq!(count(&c), Some(1));
    }

    #[test]
    fn ids_and_unknown_pieces_are_kept_byte_for_byte() {
        let (c, _) = temp_db();
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        let doc = r#"{"format":1,"type":"doc","content":[{"type":"heading","attrs":{"id":"h-1","level":2},"content":[{"type":"text","text":"Title"}]},{"type":"callout","attrs":{"id":"x9","tone":"warm"},"content":[{"type":"text","text":"Newer"}]}],"zoom":3}"#;
        saved(save(&c, n.id, 0, doc, 1).unwrap());
        assert_eq!(read(&c, n.id).unwrap().unwrap().doc, doc);
        let w = walk(&serde_json::from_str(doc).unwrap());
        assert_eq!(w.blocks, [("h-1".to_string(), "Title".to_string()), ("x9".to_string(), "Newer".to_string())]);
        assert_eq!(w.holds, 3, "two words and a newer block");
    }

    #[test]
    fn the_walk_finds_words_first_words_and_files() {
        let pic = format!("{}.png", "a".repeat(64));
        let file = format!("{}.pdf", "b".repeat(64));
        let bm = format!("{}.jpg", "c".repeat(64));
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [
            { "type": "tickList", "attrs": { "id": "l" }, "content": [
                { "type": "tickItem", "attrs": { "id": "t", "checked": false }, "content": [
                    { "type": "paragraph", "attrs": { "id": "p1" }, "content": [{ "type": "text", "text": "Buy " }, { "type": "text", "text": "bread", "marks": [{ "type": "bold" }] }] }
                ]}
            ]},
            { "type": "picture", "attrs": { "id": "pp", "pic": pic, "alt": "" } },
            { "type": "picture", "attrs": { "id": "bad", "pic": "../../evil.png" } },
            { "type": "file", "attrs": { "id": "f", "file": file, "name": "Plan.pdf", "size": 3 } },
            { "type": "file", "attrs": { "id": "f2", "path": "C:\\x.pdf", "name": "Linked.pdf" } },
            { "type": "bookmark", "attrs": { "id": "bm", "href": "https://x.org", "title": "Site", "pic": bm } },
            { "type": "divider", "attrs": { "id": "d" } },
            { "type": "paragraph", "attrs": { "id": "p2" }, "content": [{ "type": "text", "text": "one" }, { "type": "hardBreak" }, { "type": "text", "text": "two" }] }
        ]});
        let w = walk(&doc);
        assert_eq!(w.files, [(pic, "picture"), (file, "file"), (bm, "preview")]);
        assert_eq!(w.blocks.iter().map(|(b, _)| b.as_str()).collect::<Vec<_>>(), ["p1", "f", "f2", "bm", "p2"]);
        assert_eq!(w.summary, "Buy bread Plan.pdf Linked.pdf Site one two");
        // 7 words, 2 pictures, 2 files, a bookmark, a divider.
        assert_eq!(w.holds, 7 + 2 + 2 + 1 + 1);
        assert!(stored_name(&"0".repeat(64)) && !stored_name(&"0".repeat(63)) && !stored_name(&format!("{}.EXE", "0".repeat(64))));
        // First words, cut between two words.
        let long = first_words(&"word ".repeat(100));
        assert!(long.ends_with('…') && long.chars().count() <= SUMMARY_CHARS + 1 && !long.contains("wor…"));
    }

    /// The two new pieces: a link (its name is words of its line, and a row of `page_links`) and a
    /// list (one piece, its name words, no link); the page's first picture.
    #[test]
    fn the_walk_finds_links_lists_and_the_cover() {
        let (dune, site) = ("d".repeat(32), "5".repeat(32));
        let text = |t: &str| serde_json::json!({ "type": "text", "text": t });
        let thing = |to: &str, name: &str| serde_json::json!({ "type": "thing", "attrs": { "to": to, "name": name }, "marks": [{ "type": "bold" }] });
        let pic = |c: char| format!("{}.png", c.to_string().repeat(64));
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [
            { "type": "paragraph", "attrs": { "id": "p" }, "content": [text("Read it. Like "), thing(&dune, "Dune"), text(", as "), thing(&dune, "Dune"), text(" is!  And "), thing(&site, ""), text(".")] },
            { "type": "list", "attrs": { "id": "l", "of": { "kind": dune }, "name": "Where it stands" } },
            { "type": "tickList", "attrs": { "id": "t" }, "content": [{ "type": "tickItem", "attrs": { "id": "i", "checked": false }, "content": [
                { "type": "paragraph", "attrs": { "id": "q" }, "content": [thing(&dune, "Dune")] }
            ]}]},
            { "type": "paragraph", "attrs": { "id": "odd" }, "content": [thing("not an address", "Lost")] },
            { "type": "bookmark", "attrs": { "id": "b", "href": "https://x.org", "title": "", "pic": pic('c') } },
            { "type": "picture", "attrs": { "id": "o", "pic": "../evil.png" } },
            { "type": "picture", "attrs": { "id": "o1", "pic": pic('a') } },
            { "type": "picture", "attrs": { "id": "o2", "pic": pic('b') } }
        ]});
        let w = walk(&doc);
        let links: Vec<_> = w.links.iter().map(|l| (l.block.as_str(), l.dst.as_str(), l.words.as_str())).collect();
        assert_eq!(links, [("p", dune.as_str(), "Like Dune, as Dune is!"), ("p", site.as_str(), "And ."), ("q", dune.as_str(), "Dune")]);
        assert_eq!(w.summary, "Read it. Like Dune, as Dune is! And . Where it stands Dune");
        // 13 words; the link without a name, the list, the piece that can't be read; a bookmark, 3 pictures.
        assert_eq!(w.holds, 13 + 1 + 1 + 1 + 4);
        assert_eq!(w.blocks.iter().map(|(b, _)| b.as_str()).collect::<Vec<_>>(), ["p", "l", "q"]);
        assert_eq!(w.cover, Some(pic('a')), "its first picture, never a bookmark's");
    }

    /// The sentence round a link, as the preview says it (backendMockPages.ts `sentenceAt`).
    #[test]
    fn the_sentence_round_a_link() {
        let said = |text: &str, link: &str| Sentences::of(text).round(text.find(link).unwrap(), link.len());
        assert_eq!(said("One. Two [x] three? Four.", "[x]"), "Two [x] three?");
        assert_eq!(said("[x]", "[x]"), "[x]");
        assert_eq!(said("Line\nthen [x]\nafter", "[x]"), "then [x]");
        assert_eq!(said("Il a dit : « Lisez [x]\u{202f}! » Puis il est parti.", "[x]"), "Il a dit : « Lisez [x] ! »");
        assert_eq!(said("It cost 3.50 for [x], v1.2 too.", "[x]"), "It cost 3.50 for [x], v1.2 too.");
        assert_eq!(said("Wait… (really?) See [x] now", "[x]"), "See [x] now");
        assert_eq!(said("By [Dr. No] again. End.", "[Dr. No]"), "By [Dr. No] again.", "a sign in the name ends nothing");
        // Too long: round the link, cut between two words.
        let long = format!("{}[x] {}", "before ".repeat(50), "after ".repeat(50));
        let s = said(&long, "[x]");
        assert!(s.starts_with("…before ") && s.contains("[x]") && s.ends_with(" after…"), "{s}");
        assert!(s.chars().count() <= LINK_WORDS);
        assert!(said(&"é".repeat(5_000), "é").chars().count() <= LINK_WORDS);
    }

    /// A line of 20,000 links: its sentences are found once, not once a link.
    #[test]
    fn a_line_of_links_is_walked_in_no_time() {
        let parts: Vec<_> = (0..20_000).map(|i| serde_json::json!({ "type": "thing", "attrs": { "to": format!("{i:032x}"), "name": "A long enough name" } })).collect();
        let doc = serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "p" }, "content": parts }] });
        let (links, took) = crate::quick::work(|| walk(&doc).links.len());
        assert_eq!(links, 20_000);
        assert!(took.as_secs() < 10, "{took:?}");
    }

    /// Audit D9: a newer Dobo's piece (still format 1) naming its files under keys of its own, in
    /// lists or deeper, a line part or a mark of its own too: every stored name is kept, so saving
    /// the page here never lets them go to the clean-up. A known block's other keys are not read.
    #[test]
    fn a_newer_dobos_pieces_keep_the_files_they_name_under_keys_of_their_own() {
        let n = |c: char| format!("{}.png", c.to_string().repeat(64));
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [
            { "type": "gallery", "attrs": { "id": "g", "pics": [n('a'), { "poster": n('b') }], "caption": "not a name" } },
            { "type": "paragraph", "attrs": { "id": "p", "pics": [n('f')] }, "content": [
                { "type": "sticker", "attrs": { "img": n('c') } },
                { "type": "text", "text": "hi", "marks": [{ "type": "glow", "attrs": { "pic": n('d') } }, { "type": "link", "attrs": { "href": n('e') } }] }
            ]}
        ]});
        let mut names: Vec<String> = walk(&doc).files.into_iter().map(|(f, _)| f).collect();
        names.dedup();
        assert_eq!(names, [n('a'), n('b'), n('c'), n('d')]);
    }

    #[test]
    fn start_reads_no_writing() {
        use rusqlite::trace::{TraceEvent, TraceEventCodes};
        use std::sync::{Arc, Mutex};
        let seen = Arc::new(Mutex::new(Vec::<String>::new()));
        let (mut c, _) = temp_db();
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("secret words"), 1).unwrap());
        let log = seen.clone();
        c.trace_v2(
            TraceEventCodes::SQLITE_TRACE_STMT,
            Some(move |e: TraceEvent<'_>| {
                if let TraceEvent::Stmt(_, sql) = e {
                    log.lock().unwrap().push(sql.to_string());
                }
            }),
        )
        .unwrap();
        let all = db::load_all(&c).unwrap();
        c.trace_v2(TraceEventCodes::empty(), None::<fn(TraceEvent<'_>)>).unwrap();
        assert_eq!(all.pages.len(), 1);
        assert_eq!(all.pages[0].summary, "secret words");
        let seen = seen.lock().unwrap();
        assert!(seen.iter().any(|s| s.contains("FROM pages")), "{seen:?}");
        for s in seen.iter() {
            assert!(!s.split(|ch: char| !ch.is_alphanumeric() && ch != '_').any(|w| w == "doc"), "reads the writing: {s}");
        }
    }

    #[test]
    fn deleted_for_good_then_undone_the_writing_is_still_there_after_a_restart() {
        let (c, file) = temp_db();
        let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("Dune notes"), 1).unwrap());
        things::trash(&c, &[n.id], None, lk(1_000)).unwrap();
        let before = db::get_note(&c, n.id).unwrap();
        // Empty the Trash: deleted for good, the page only marked.
        mark_gone(&c, n.id, 2_000).unwrap();
        db::delete_note(&c, n.id).unwrap();
        assert!(read(&c, n.id).unwrap().is_none());
        assert!(db::load_all(&c).unwrap().pages.is_empty());
        // Undo: the note back, its page with it (same transaction in lib.rs `put_back`).
        db::restore_rows(&c, &[before], &[], &[]).unwrap();
        ungone(&c, &[n.id]).unwrap();
        drop(c);
        let c = db::open(&file).unwrap();
        assert_eq!(read(&c, n.id).unwrap().unwrap().doc, page("Dune notes"));
        assert_eq!(things::of_note(&c, n.id).unwrap().unwrap().away.as_deref(), Some(TRASH), "still in the Trash");
    }

    #[test]
    fn deleted_for_good_and_not_undone_it_goes_at_the_next_start() {
        let (c, file) = temp_db();
        let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
        let info = saved(save(&c, n.id, 0, &page(&format!("pic {}", "x")), 1).unwrap());
        c.execute("INSERT INTO page_files VALUES (?1, 'n', 'picture')", [&info.address]).unwrap();
        mark_gone(&c, n.id, 2_000).unwrap();
        db::delete_note(&c, n.id).unwrap();
        drop(c);
        let c = db::open(&file).unwrap();
        assert_eq!(c.query_row("SELECT COUNT(*) FROM pages", [], |r| r.get::<_, i64>(0)).unwrap(), 0, "no resurrection");
        assert_eq!(c.query_row("SELECT COUNT(*) FROM page_files", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
        assert_eq!(db::note_count(&c), 0);
        assert!(things::list(&c).unwrap().is_empty());
    }

    #[test]
    fn a_note_an_older_dobo_deleted_comes_back_in_the_trash_under_its_new_name() {
        let (c, file) = temp_db();
        let board = crate::places::create(&c, "personal", "board", None, "Books", None).unwrap();
        let n = db::create_note_on(&c, "Reading", "personal", "soft", "Butter", Some(board.id)).unwrap();
        saved(save(&c, n.id, 0, &page("Dune, chapter one"), 1).unwrap());
        // Renamed, never written again.
        crate::db::update_note(&c, &db::Note { title: "Reading list".into(), ..db::get_note(&c, n.id).unwrap() }).unwrap();
        refresh(&c, n.id).unwrap();
        // An emptied page's note too.
        let e = create_note(&c, "Empty", "work", "soft", "Butter").unwrap();
        saved(save(&c, e.id, 0, &page("x"), 1).unwrap());
        saved(save(&c, e.id, 1, &empty(), 2).unwrap());
        // An older Dobo deletes both (it knows nothing of pages; its own delete).
        c.execute("DELETE FROM notes WHERE id IN (?1, ?2)", [n.id, e.id]).unwrap();
        drop(c);
        let c = db::open(&file).unwrap();
        let notes = db::load_all(&c).unwrap();
        assert_eq!(notes.notes.len(), 1, "the emptied page's note doesn't come back");
        let back = &notes.notes[0];
        assert_eq!((back.title.as_str(), back.space.as_str(), back.board_id), ("Reading list", "personal", Some(board.id)));
        assert!(back.archived);
        assert_eq!(things::of_note(&c, back.id).unwrap().unwrap().away.as_deref(), Some(TRASH));
        assert_eq!(read(&c, back.id).unwrap().unwrap().doc, page("Dune, chapter one"));
        assert_eq!(notes.pages.len(), 1);
        // Put back: on its board.
        things::untrash(&c, &[things::Back { id: back.id, archived: false, archived_at: None }]).unwrap();
        assert!(!db::get_note(&c, back.id).unwrap().archived);
        // The repair is done: a second start changes nothing.
        assert_eq!(repair(&c, lk(db::now_ms())).unwrap(), 0);
    }

    #[test]
    fn a_things_row_dropped_by_step_as_repair_still_finds_the_writing() {
        let (c, file) = temp_db();
        let n = create_note(&c, "Plan", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("words"), 1).unwrap());
        c.execute("DELETE FROM notes WHERE id = ?1", [n.id]).unwrap();
        c.execute("DELETE FROM things", []).unwrap();
        drop(c);
        let c = db::open(&file).unwrap();
        let all = db::load_all(&c).unwrap();
        assert_eq!(all.notes.len(), 1);
        assert_eq!(all.notes[0].title, "Plan");
        assert_eq!(read(&c, all.notes[0].id).unwrap().unwrap().doc, page("words"));
    }

    #[test]
    fn the_purge_after_30_days_takes_the_writing_and_a_stop_before_its_commit_loses_nothing() {
        let (c, file) = temp_db();
        let n = create_note(&c, "Old", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("old words"), 1).unwrap());
        let now = 1_800_000_000_000;
        things::trash(&c, &[n.id], Some(now - 31 * things::DAY), lk(now)).unwrap();
        // A stop before the commit (the purge's own steps, never committed): everything as it was.
        c.execute_batch("BEGIN").unwrap();
        drop_of_note(&c, n.id).unwrap();
        db::delete_note(&c, n.id).unwrap();
        drop(c);
        let c = db::open(&file).unwrap();
        assert!(read(&c, n.id).unwrap().is_some(), "nothing lost");
        assert_eq!(things::of_note(&c, n.id).unwrap().unwrap().away.as_deref(), Some(TRASH));
        // The purge itself: note, row and page, all at once; no resurrection after.
        let gone = things::at_start(&c, lk(now), true).unwrap();
        assert_eq!(gone, [n.id]);
        assert_eq!(c.query_row("SELECT COUNT(*) FROM pages", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
        drop(c);
        let c = db::open(&file).unwrap();
        assert_eq!(db::note_count(&c), 0, "no resurrection");
    }

    #[test]
    fn a_restored_older_backup_has_no_pages_and_an_open_page_writes_nothing_into_it() {
        let (c, _) = temp_db();
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("v1"), 1).unwrap());
        saved(save(&c, n.id, 1, &page("v2"), 2).unwrap());
        // The backup put back has none of it.
        c.execute_batch("DELETE FROM pages; DELETE FROM page_files;").unwrap();
        assert_eq!(why(save(&c, n.id, 2, &page("typed meanwhile"), 3).unwrap()), "stale");
        assert!(read(&c, n.id).unwrap().is_none());
    }

    /// A note held by its kind alone, or its details alone, comes back as a written one does, with
    /// both: its row dropped or not. One whose kind was taken off, nothing filled, doesn't.
    #[test]
    fn a_note_held_by_its_kind_or_details_alone_comes_back_too() {
        for row_dropped in [false, true] {
            let (c, file) = temp_db();
            let mut made = vec![];
            for (title, set) in [("Kind", "kind = 'k', krev = 1"), ("Details", "details = 1, krev = 2"), ("Neither", "krev = 2")] {
                let n = create_note(&c, title, "personal", "soft", "Butter").unwrap();
                let address = match crate::vault::address_for(&c, &crate::vault::Ref::Note(n.id)).unwrap() {
                    crate::vault::Answer::Yes { it, .. } => it.thing.address,
                    no => panic!("{no:?}"),
                };
                ensure(&c, &address).unwrap();
                c.execute(&format!("UPDATE pages SET {set} WHERE address = ?1"), [&address]).unwrap();
                c.execute("DELETE FROM notes WHERE id = ?1", [n.id]).unwrap();
                made.push(address);
            }
            if row_dropped {
                c.execute("DELETE FROM things", []).unwrap();
            }
            drop(c);
            let c = db::open(&file).unwrap();
            let all = db::load_all(&c).unwrap();
            let mut back: Vec<_> = all.notes.iter().map(|n| (n.title.as_str(), n.space.as_str(), things::of_note(&c, n.id).unwrap().unwrap())).collect();
            back.sort_by_key(|b| b.0);
            assert_eq!(back.iter().map(|b| (b.0, b.1, b.2.away.as_deref())).collect::<Vec<_>>(), [("Details", "personal", Some(TRASH)), ("Kind", "personal", Some(TRASH))]);
            assert_eq!((&back[0].2.address, &back[1].2.address), (&made[1], &made[0]), "what hangs on its address is found");
            assert_eq!(all.pages.iter().map(|p| (p.kind.is_some(), p.details)).collect::<std::collections::BTreeSet<_>>(), [(true, 0), (false, 1)].into());
            assert_eq!(repair(&c, lk(db::now_ms())).unwrap(), 0);
        }
    }

    /// The PC's date wrong at that start (a flat battery's 2001): what comes back in the Trash waits
    /// its 30 days from the Trash's own time. (From the PC's date, the same start emptied it.)
    #[test]
    fn what_comes_back_with_the_date_wrong_is_not_gone_at_once() {
        let (c, _) = temp_db();
        let now = 1_800_000_000_000;
        things::clock_now(&c, lk(now)).unwrap();
        let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("Dune notes"), 1).unwrap());
        c.execute("DELETE FROM notes WHERE id = ?1", [n.id]).unwrap();
        let wrong = Look { now: 1_000_000_000_000, run: 2, mono: 0 };
        assert_eq!(repair(&c, wrong).unwrap(), 1);
        assert!(things::at_start(&c, wrong, true).unwrap().is_empty(), "gone at once");
        assert_eq!(things::list(&c).unwrap()[0].away_at, Some(now));
    }

    /// Deleted for good with nothing but a kind, undone, then a restart; not undone, it goes.
    #[test]
    fn a_kind_alone_survives_a_delete_undone() {
        for undone in [true, false] {
            let (c, file) = temp_db();
            let n = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
            c.execute("INSERT INTO things (address, note_id) VALUES ('d', ?1)", [n.id]).unwrap();
            ensure(&c, "d").unwrap();
            c.execute("UPDATE pages SET kind = 'k', krev = 1, details = 2", []).unwrap();
            mark_gone(&c, n.id, 2_000).unwrap();
            db::delete_note(&c, n.id).unwrap();
            if undone {
                db::restore_rows(&c, std::slice::from_ref(&n), &[], &[]).unwrap();
                ungone(&c, &[n.id]).unwrap();
            }
            drop(c);
            let c = db::open(&file).unwrap();
            let left = infos(&c).unwrap();
            assert_eq!(left.iter().map(|p| (p.note, p.kind.as_deref(), p.details)).collect::<Vec<_>>(), if undone { vec![(n.id, Some("k"), 2)] } else { vec![] });
            assert_eq!(db::note_count(&c), undone as i64);
            assert_eq!(count(&c), Some(undone as i64));
        }
    }

    /// A board's page whose own note 1.5.3 deleted: a new one of its own, at home, put away as the
    /// board is. (On its own, without vault.rs `repair_boards`, which sees to it first.)
    #[test]
    fn a_boards_page_gets_a_new_note_of_its_own() {
        for away in [false, true] {
            let (c, _) = temp_db();
            let board = crate::places::create(&c, "work", "board", None, "Website", None).unwrap();
            let made = save_place(&c, board.id, 0, &page("Brief"), 1).unwrap().made.unwrap();
            if away {
                c.execute("UPDATE places SET kind = ?1", [crate::vault::AWAY]).unwrap();
                c.execute("UPDATE notes SET archived = 1, archived_at = 77", []).unwrap();
                c.execute(r#"UPDATE things SET away = 'archive', away_at = 70, away_with = '{"archived_at":77}'"#, []).unwrap();
            }
            c.execute("DELETE FROM notes WHERE id = ?1", [made.note.id]).unwrap();
            assert_eq!(repair(&c, lk(5_000)).unwrap(), 1);
            let t = things::list(&c).unwrap();
            assert_eq!((t.len(), &t[0].address, t[0].place_id), (1, &made.thing.address, Some(board.id)));
            let n = db::get_note(&c, t[0].note_id.unwrap()).unwrap();
            assert_eq!((n.title.as_str(), n.board_id, n.archived, n.archived_at), ("Website", Some(board.id), away, away.then_some(77)));
            assert!(read_place(&c, board.id).unwrap().unwrap().doc.contains("Brief"));
            assert_eq!(repair(&c, lk(6_000)).unwrap(), 0);
            if away {
                continue;
            }
            // Emptied, then its note deleted there: no page, and the next words are taken as first.
            saved(save_place(&c, board.id, 1, &empty(), 7_000).unwrap().answer);
            c.execute("DELETE FROM notes", []).unwrap();
            repair(&c, lk(8_000)).unwrap();
            c.execute("UPDATE things SET note_id = NULL", []).unwrap();
            assert!(read_place(&c, board.id).unwrap().is_none());
            assert_eq!(saved(save_place(&c, board.id, 0, &page("Again"), 9_000).unwrap().answer).rev, 1);
        }
    }

    // ---- A board's page ----

    /// Every row of what a first save on a board's page may touch.
    fn rows(c: &Connection) -> Vec<String> {
        let of = |t: &str| {
            let mut st = c.prepare(&format!("SELECT * FROM {t} ORDER BY 1, 2")).unwrap();
            let n = st.column_count();
            st.query_map([], |r| Ok((0..n).map(|i| format!("{:?}", r.get_ref(i).unwrap())).collect::<Vec<_>>().join("|"))).unwrap().map(|r| format!("{t}: {}", r.unwrap())).collect::<Vec<_>>()
        };
        ["notes", "things", "pages", "page_files", "page_links", "places", "items", "details", "detail_links"].into_iter().flat_map(of).collect()
    }

    #[test]
    fn a_boards_page_makes_its_note_at_its_first_writing() {
        let (c, _) = temp_db();
        let board = crate::places::create(&c, "work", "board", None, "Website", None).unwrap();
        assert!(read_place(&c, board.id).unwrap().is_none());
        // Nothing written, or refused: no note, no row, nothing.
        let before = rows(&c);
        let a = save_place(&c, board.id, 0, &empty(), 1).unwrap();
        assert!(a.made.is_none());
        let info = saved(a.answer);
        assert_eq!((info.rev, info.note, info.address.as_str()), (0, 0, ""));
        let big = page(&"word ".repeat(MAX_BYTES / 5 + 10));
        for (rev, doc, says) in [(3, page("x").as_str(), "stale"), (0, &big, "too-big"), (0, r#"{"format":2,"type":"doc"}"#, "newer")] {
            let a = save_place(&c, board.id, rev, doc, 1).unwrap();
            assert!(a.made.is_none());
            assert_eq!(why(a.answer), says);
        }
        assert!(save_place(&c, board.id, 0, "not json", 1).is_err());
        assert_eq!(rows(&c), before);
        assert!(c.is_autocommit());
        // The first words: the note, at home, its row and the page.
        let a = save_place(&c, board.id, 0, &page("The new site"), 2).unwrap();
        let made = a.made.expect("made by this save");
        let info = saved(a.answer);
        assert_eq!((made.note.title.as_str(), made.note.board_id, made.thing.place_id), ("Website", Some(board.id), Some(board.id)));
        assert_eq!((info.rev, info.note, &info.address), (1, made.note.id, &made.thing.address));
        // Then as any page.
        let a = save_place(&c, board.id, 1, &page("The new site, again"), 3).unwrap();
        assert!(a.made.is_none());
        assert_eq!(saved(a.answer).rev, 2);
        let SaveAnswer::Refused { why: said, saved: Some(back), .. } = save_place(&c, board.id, 1, &page("late"), 4).unwrap().answer else { panic!() };
        assert_eq!((said, back.rev), ("stale", 2));
        assert_eq!(read_place(&c, board.id).unwrap().unwrap().doc, page("The new site, again"));
        // A folder, a board that isn't there, one put away: refused, with what is saved.
        let folder = crate::places::create(&c, "work", "folder", None, "Clients", None).unwrap();
        for p in [folder.id, 999] {
            assert_eq!(why(save_place(&c, p, 0, &page("x"), 5).unwrap().answer), "gone");
        }
        c.execute("UPDATE places SET kind = ?2 WHERE id = ?1", params![board.id, crate::vault::AWAY]).unwrap();
        let SaveAnswer::Refused { why: said, saved: Some(back), .. } = save_place(&c, board.id, 2, &page("x"), 6).unwrap().answer else { panic!() };
        assert_eq!((said, back.rev), ("gone", 2));
    }

    /// A board only linked to keeps its address; one whose page has a kind and no writing
    /// (revision 0) takes its first.
    #[test]
    fn a_boards_page_keeps_the_address_it_was_linked_by() {
        let (c, _) = temp_db();
        let board = crate::places::create(&c, "work", "board", None, "Website", None).unwrap();
        let crate::vault::Answer::Yes { it, .. } = crate::vault::address_for(&c, &crate::vault::Ref::Place(board.id)).unwrap() else { panic!() };
        let info = saved(save_place(&c, board.id, 0, &empty(), 1).unwrap().answer);
        assert_eq!((info.note, &info.address), (0, &it.thing.address));
        let (note, _, new) = crate::vault::own_note(&c, board.id).unwrap().unwrap();
        assert!(new);
        ensure(&c, &it.thing.address).unwrap();
        c.execute("UPDATE pages SET kind = 'k', krev = 1", []).unwrap();
        assert_eq!(read_place(&c, board.id).unwrap().unwrap().rev, 0);
        let a = save_place(&c, board.id, 0, &page("Brief"), 2).unwrap();
        assert!(a.made.is_none(), "the kind made it");
        let info = saved(a.answer);
        assert_eq!((info.rev, info.note, info.address, info.kind.as_deref()), (1, note.id, it.thing.address, Some("k")));
    }

    /// The first writing on a board's page, its first task and its first kind, each making the
    /// board's own note: stopped at each of their writes, and before their commit. Nothing half made.
    #[test]
    fn what_makes_a_boards_note_is_all_or_nothing() {
        let (c, file) = temp_db();
        let board = |c: &Connection, name: &str| crate::places::create(c, "work", "board", None, name, None).unwrap().id;
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [
            { "type": "picture", "attrs": { "id": "p", "pic": format!("{}.png", "a".repeat(64)) } },
            { "type": "paragraph", "attrs": { "id": "q" }, "content": [{ "type": "thing", "attrs": { "to": "d".repeat(32), "name": "Dune" } }] }
        ]})
        .to_string();
        let kind = "b".repeat(32);
        c.execute("INSERT INTO kinds (id, name) VALUES (?1, 'Project')", [&kind]).unwrap();
        type First<'a> = (&'a str, &'a dyn Fn(&Connection, i64) -> std::result::Result<bool, String>, i64);
        let firsts: [First; 3] = [
            // (The note, its row made and joined, the page, its picture, its link.)
            ("words", &|c, p| save_place(c, p, 0, &doc, 1).map(|a| a.made.is_some()), 6),
            ("a task", &|c, p| {
                let line = serde_json::from_value(serde_json::json!({ "kind": "task", "text": "Call" })).unwrap();
                crate::place_item_in(c, p, &line).map(|a| a.done().is_some_and(|d| d.made.is_some()))
            }, 4),
            ("a kind", &|c, p| {
                let give = serde_json::from_value(serde_json::json!({ "do": "give", "of": { "place": p }, "kind": kind })).unwrap();
                crate::kinds::write(c, &[give], lk(1)).map(|a| a.done().is_some_and(|d| d.undo.is_some()))
            }, 5),
        ];
        let watched = ["notes", "things", "pages", "page_files", "page_links", "items"];
        for (what, first, writes) in firsts {
            let p = board(&c, what);
            let before = rows(&c);
            c.execute_batch("DROP TABLE IF EXISTS stop; CREATE TEMP TABLE stop (n INTEGER); INSERT INTO stop VALUES (0);").unwrap();
            for t in watched {
                for on in ["INSERT", "UPDATE"] {
                    c.execute_batch(&format!(
                        "CREATE TEMP TRIGGER stop_{t}_{on} BEFORE {on} ON main.{t} BEGIN
                           UPDATE stop SET n = n - 1; SELECT RAISE(ABORT, 'stopped') WHERE (SELECT n FROM stop) = 0; END;"
                    ))
                    .unwrap();
                }
            }
            let mut stops = 0;
            loop {
                c.execute("UPDATE stop SET n = ?1", [stops + 1]).unwrap();
                match first(&c, p) {
                    Ok(made) => break assert!(made, "{what}"),
                    Err(e) => {
                        assert!(e.contains("stopped"), "{what}: {e}");
                        assert!(c.is_autocommit(), "{what}: a transaction left open");
                        assert_eq!(rows(&c), before, "{what}: stopped at write {stops}");
                        stops += 1;
                    }
                }
            }
            assert!(stops >= writes, "{what}: {stops}");
            for t in watched {
                c.execute_batch(&format!("DROP TRIGGER stop_{t}_INSERT; DROP TRIGGER stop_{t}_UPDATE;")).unwrap();
            }
        }
        // Dobo gone before the commit: the next start has none of it.
        for (what, first, _) in firsts {
            let c = db::open(&file).unwrap();
            let p = board(&c, &format!("{what} again"));
            let before = rows(&c);
            c.execute_batch("BEGIN").unwrap();
            assert!(first(&c, p).unwrap(), "{what}");
            assert_ne!(rows(&c), before);
            drop(c);
            assert_eq!(rows(&db::open(&file).unwrap()), before, "{what}");
        }
    }

    /// Going back to an older Dobo and forward again, on its own terms: 1.5.3 (a1a95d3: no
    /// `things`, no `pages`; its delete is a plain `DELETE FROM notes`, emptying its Archive the
    /// same for every archived note, its backup a copy of the file, its restore that copy put
    /// back) and step A's release (1.5.4: its delete the same, its start dropping every `things`
    /// row whose note is gone). Each table an older Dobo knows is left as it reads it; B's next
    /// start finds every page's writing, in the Trash.
    #[test]
    fn going_back_to_older_dobos_and_forward_again_the_writing_is_found_in_the_trash() {
        let (c, file) = temp_db();
        let a = create_note(&c, "Deleted by 1.5.3", "work", "soft", "Butter").unwrap();
        let b = create_note(&c, "Archived then emptied", "work", "soft", "Butter").unwrap();
        let d = create_note(&c, "Deleted by step A", "personal", "soft", "Butter").unwrap();
        for (n, w) in [(&a, "alpha words"), (&b, "beta words"), (&d, "delta words")] {
            saved(save(&c, n.id, 0, &page(w), 1).unwrap());
        }
        drop(c);
        // 1.5.3: opens the file with its own statements (nothing of B's touched), deletes a note,
        // archives one and empties its Archive, makes a backup, restores it.
        {
            let old = Connection::open(&file).unwrap();
            old.execute_batch("PRAGMA foreign_keys = ON").unwrap();
            old.execute("DELETE FROM notes WHERE id = ?1", [a.id]).unwrap();
            old.execute("UPDATE notes SET archived = 1, archived_at = 5 WHERE id = ?1", [b.id]).unwrap();
            old.execute("DELETE FROM notes WHERE archived = 1", []).unwrap();
            let copy = file.with_file_name("backup.sqlite");
            old.execute("VACUUM INTO ?1", [copy.to_string_lossy().to_string()]).unwrap();
            drop(old);
            std::fs::copy(&copy, &file).unwrap();
            for f in ["t.sqlite-wal", "t.sqlite-shm"] {
                let _ = std::fs::remove_file(file.with_file_name(f));
            }
        }
        // Step A's release: its start's repair (rows of notes that are gone dropped), its delete.
        {
            let a_rel = Connection::open(&file).unwrap();
            a_rel.execute_batch("PRAGMA foreign_keys = ON").unwrap();
            a_rel.execute("DELETE FROM things WHERE note_id IS NOT NULL AND place_id IS NULL AND note_id NOT IN (SELECT id FROM notes)", []).unwrap();
            a_rel.execute("DELETE FROM notes WHERE id = ?1", [d.id]).unwrap();
        }
        // B again.
        let c = db::open(&file).unwrap();
        let all = db::load_all(&c).unwrap();
        let mut back: Vec<(String, String)> = all.notes.iter().map(|n| (n.title.clone(), read(&c, n.id).unwrap().unwrap().doc)).collect();
        back.sort();
        assert_eq!(back, [("Archived then emptied".to_string(), page("beta words")), ("Deleted by 1.5.3".to_string(), page("alpha words")), ("Deleted by step A".to_string(), page("delta words"))]);
        assert!(all.notes.iter().all(|n| things::of_note(&c, n.id).unwrap().unwrap().away.as_deref() == Some(TRASH)), "in the Trash");
        assert_eq!(all.notes.iter().find(|n| n.title == "Deleted by step A").unwrap().space, "personal");
        assert_eq!(all.pages.len(), 3);
    }

    #[test]
    fn a_backup_with_odd_pages_is_refused() {
        let (c, _) = temp_db();
        assert!(backup_ok(&c).unwrap());
        let n = create_note(&c, "N", "work", "soft", "Butter").unwrap();
        saved(save(&c, n.id, 0, &page("x"), 1).unwrap());
        assert!(backup_ok(&c).unwrap());
        c.execute("UPDATE pages SET rev = 'two'", []).unwrap();
        assert!(!backup_ok(&c).unwrap());
        let crafted = Connection::open_in_memory().unwrap();
        crafted.execute_batch("CREATE TABLE pages (address, format, rev, summary, holds, saved_at, gone_at, last_name, last_space, last_board, doc)").unwrap();
        assert!(!backup_ok(&crafted).unwrap(), "no key: Dobo's saves would fail");
        assert!(backup_ok(&Connection::open_in_memory().unwrap()).unwrap(), "an older backup has none");
        // (Audit-b recheck R4: the times files were let go, with no key on their names: every save
        // after the restore would fail at `let_go`'s ON CONFLICT.)
        let (odd, _) = temp_db();
        odd.execute_batch("DROP TABLE page_files_let_go; CREATE TABLE page_files_let_go (name TEXT, at INTEGER)").unwrap();
        assert!(!backup_ok(&odd).unwrap(), "no key on the names let go: Dobo's saves would fail");
        let n = create_note(&odd, "N", "work", "soft", "Butter").unwrap();
        assert!(save(&odd, n.id, 0, &page("x"), 1).is_err(), "as they would");
    }

    #[test]
    fn the_pages_files_are_named_for_the_clean_up_gone_and_trashed_ones_too() {
        let (c, _) = temp_db();
        let pic = format!("{}.png", "d".repeat(64));
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "picture", "attrs": { "id": "p", "pic": pic } }] }).to_string();
        let a = create_note(&c, "A", "work", "soft", "Butter").unwrap();
        saved(save(&c, a.id, 0, &doc, 1).unwrap());
        things::trash(&c, &[a.id], None, lk(5)).unwrap();
        let b = create_note(&c, "B", "work", "soft", "Butter").unwrap();
        saved(save(&c, b.id, 0, &doc, 1).unwrap());
        mark_gone(&c, b.id, 6).unwrap();
        assert!(file_names(&c).unwrap().contains(&pic));
        assert_eq!(c.query_row("SELECT COUNT(*) FROM page_files WHERE name = ?1", [&pic], |r| r.get::<_, i64>(0)).unwrap(), 2, "both count it");
        // A file from before pages: none, never an error.
        let old = Connection::open_in_memory().unwrap();
        assert!(file_names(&old).unwrap().is_empty());
        assert_eq!(count(&old), Some(0));
    }
}
