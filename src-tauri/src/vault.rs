// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The vault: notes that wait in the Inbox, a board's own note, a note made a board and back,
//! boards put away and put back, a board taken to the other space, what is pinned and opened
//! lately; and the tables all of the vault hangs on (links, kinds, details, results: links.rs,
//! kinds.rs, calc.rs). Everything hangs on a thing's address (things.rs), never on a note's id.
//!
//! - **Where a note is**, four answers: a board (`board_id`), its space's main board (none), the
//!   Inbox (`things.waiting`, no board), or *at home*: a board's own note whose card is on no
//!   board, its `board_id` being its own place. Never written as an empty `board_id`, which is the
//!   main board, where a card may stand for a board too.
//! - **Every change is one transaction** (its own, or inside the caller's), and answers what it
//!   changed as it is now with the step that takes it back (`Changed`, `undo`).
//! - **A refusal is an answer** (`Answer::No`, a code the page words), never an error.
//!
//! The tables have no link (ON DELETE) to the notes or places: an older Dobo deletes those
//! without knowing of these. `repair_boards` and `repair_rows` see to what it left.

use crate::db::{self, Note, Place, Result, err};
use crate::kinds::{Field, Kind, ListRow, ResultRow};
use crate::pages::PageInfo;
use crate::things::{ARCHIVE, GONE, Look, TRASH, Thing, Was};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
pub use step::mark_of;
use step::{Edit, Kept, Mark, Rec, Spot};

pub mod run;
mod step;

/// The kind of a board put away (`places.kind`), in the Archive or the Trash (`things.away` says
/// which): one an older Dobo leaves alone and doesn't show.
pub const AWAY: &str = "board-away";

// ---- What goes to the page and comes from it ----

/// Something the vault can name: a note, a board, or an address given before.
#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Ref {
    Note(i64),
    Place(i64),
    Address(String),
}

/// Where notes go (`set_home`).
#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "at", rename_all = "snake_case")]
pub enum Home {
    Board { board: i64 },
    /// The main board of a space.
    Main { space: String },
    /// Waiting in the Inbox of a space.
    Inbox { space: String },
    /// A board's own note, its card on no board.
    #[serde(rename = "home")]
    Own,
}

/// What a command of the vault answers: done, or why not (a code the page words; `names`: what
/// the words name).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum Answer<T> {
    Yes {
        ok: bool,
        #[serde(flatten)]
        it: T,
    },
    No {
        ok: bool,
        why: &'static str,
        names: Vec<String>,
    },
}

impl<T> Answer<T> {
    pub fn yes(it: T) -> Answer<T> {
        Answer::Yes { ok: true, it }
    }
    pub fn no(why: &'static str) -> Answer<T> {
        Answer::No { ok: false, why, names: vec![] }
    }
    /// What it answers, when it is done.
    pub fn done(&self) -> Option<&T> {
        match self {
            Answer::Yes { it, .. } => Some(it),
            Answer::No { .. } => None,
        }
    }
}

/// What a change changed: the rows touched, as they are now (what isn't there didn't change), and
/// the step that takes it back.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Changed {
    pub notes: Vec<Note>,
    pub gone_notes: Vec<i64>,
    /// Every board and folder, when any changed.
    pub places: Option<Vec<Place>>,
    pub things: Vec<Thing>,
    /// Addresses.
    pub gone_things: Vec<String>,
    pub pages: Vec<PageInfo>,
    /// Addresses.
    pub gone_pages: Vec<String>,
    pub kinds: Vec<Kind>,
    pub fields: Vec<Field>,
    /// Things whose details or links changed: all their typed details.
    pub rows: Vec<ListRow>,
    /// Worked out by this change, in its transaction.
    pub results: Vec<ResultRow>,
    /// Settings rewritten, each whole.
    pub settings: serde_json::Map<String, serde_json::Value>,
    /// Lines whose notifications go (lib.rs clears them).
    pub quiet: Vec<i64>,
    /// What takes it back (None: nothing changed).
    pub undo: Option<Step>,
}

/// A step that takes a change back (its answer holds the one that does it again): sealed, the
/// page only sends it back. `by`: whose it is ("vault": this module; "kinds": kinds.rs).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Step {
    pub by: String,
    pub what: serde_json::Value,
    /// How many backups had been put back when it was made (lib.rs `change`): one put back since has
    /// other things under the same ids, and the step is refused.
    #[serde(default)]
    pub restores: u64,
}

impl Step {
    pub fn new(by: &str, what: serde_json::Value) -> Step {
        Step { by: by.into(), what, restores: 0 }
    }
}

/// `address_for`'s answer.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ThingIs {
    pub thing: Thing,
}

/// A thing pinned (its order among the pinned), and when it was last opened (the PC's time).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ThingMark {
    pub address: String,
    pub pin: Option<f64>,
    pub opened_at: Option<i64>,
}

/// `set_pin`'s answer.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Pinned {
    pub mark: ThingMark,
    pub thing: Thing,
}

/// A board's own note, made by the very change that answers it.
#[derive(Serialize, Clone, Debug)]
pub struct PlaceMade {
    pub note: Note,
    pub thing: Thing,
}

// ---- The tables ----

/// The vault's tables but `things` (things.rs) and `pages` (pages.rs), made in files from older
/// versions (or restored backups).
pub fn add_tables(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        // Links in the writing (worked out at the saving door: pages.rs), and on lines.
        "CREATE TABLE IF NOT EXISTS page_links (
            address TEXT NOT NULL,
            block TEXT NOT NULL,
            dst TEXT NOT NULL,
            words TEXT NOT NULL DEFAULT '',
            PRIMARY KEY (address, block, dst)
         ) WITHOUT ROWID;
         CREATE INDEX IF NOT EXISTS page_links_dst ON page_links(dst);
         CREATE TABLE IF NOT EXISTS line_links (
            item_id INTEGER PRIMARY KEY NOT NULL,
            dst TEXT NOT NULL,
            name TEXT NOT NULL DEFAULT ''
         );
         CREATE INDEX IF NOT EXISTS line_links_dst ON line_links(dst);
         CREATE TABLE IF NOT EXISTS kinds (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            symbol TEXT NOT NULL DEFAULT '',
            place_id INTEGER,
            sort REAL NOT NULL DEFAULT 0,
            made_at INTEGER NOT NULL DEFAULT 0,
            gone_at INTEGER
         );
         CREATE TABLE IF NOT EXISTS fields (
            id TEXT PRIMARY KEY NOT NULL,
            kind TEXT NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL,
            options TEXT NOT NULL DEFAULT '{}',
            sort REAL NOT NULL DEFAULT 0,
            quiet INTEGER NOT NULL DEFAULT 0,
            gone_at INTEGER
         );
         CREATE TABLE IF NOT EXISTS details (
            address TEXT NOT NULL,
            field TEXT NOT NULL,
            num REAL,
            text TEXT,
            PRIMARY KEY (address, field)
         ) WITHOUT ROWID;
         CREATE TABLE IF NOT EXISTS detail_links (
            field TEXT NOT NULL,
            src TEXT NOT NULL,
            dst TEXT NOT NULL,
            sort REAL NOT NULL DEFAULT 0,
            PRIMARY KEY (field, src, dst)
         ) WITHOUT ROWID;
         CREATE INDEX IF NOT EXISTS detail_links_dst ON detail_links(dst, field);
         CREATE TABLE IF NOT EXISTS results (
            address TEXT NOT NULL,
            field TEXT NOT NULL,
            num REAL,
            text TEXT,
            err TEXT,
            PRIMARY KEY (address, field)
         ) WITHOUT ROWID;
         CREATE TABLE IF NOT EXISTS thing_marks (
            address TEXT PRIMARY KEY NOT NULL,
            pin REAL,
            opened_at INTEGER
         );",
    )
    .map_err(err)
}

/// Every thing pinned or opened lately.
pub fn marks(conn: &Connection) -> Result<Vec<ThingMark>> {
    let mut st = conn.prepare("SELECT address, pin, opened_at FROM thing_marks ORDER BY address").map_err(err)?;
    st.query_map([], |r| Ok(ThingMark { address: r.get(0)?, pin: r.get(1)?, opened_at: r.get(2)? }))
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)
}

/// `f`, all or nothing, on its own or inside a transaction of the caller's (as things.rs).
pub fn all_or_nothing<T>(conn: &Connection, f: impl FnOnce() -> Result<T>) -> Result<T> {
    let alone = conn.is_autocommit();
    conn.execute_batch("SAVEPOINT vault").map_err(err)?;
    let done = f().and_then(|v| conn.execute_batch("RELEASE vault").map(|_| v).map_err(err));
    if done.is_err() {
        let _ = conn.execute_batch(if alone { "ROLLBACK" } else { "ROLLBACK TO vault; RELEASE vault" });
    }
    done
}

// ---- Addresses, and a board's own note ----

/// The row of a thing, by its address.
pub fn thing_at(conn: &Connection, address: &str) -> Result<Option<Thing>> {
    crate::things::row(conn, "address = ?1", [address])
}

/// The address of a note or a board, made the first time it is needed (a link to it, a kind, a
/// pin). A board only linked to gets an address and no note. Refused: the Inbox, a folder (they
/// have no page), what isn't there.
pub fn address_for(conn: &Connection, of: &Ref) -> Result<Answer<ThingIs>> {
    let found = match of {
        Ref::Address(a) => thing_at(conn, a)?,
        Ref::Note(id) => {
            type Found = (String, String, bool);
            let note: Option<Found> = conn
                .query_row(
                    &format!("SELECT title, space, id IN (SELECT id FROM ({})) FROM notes WHERE id = ?1", db::FIRST_INBOXES),
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(err)?;
            let Some((name, space, inbox)) = note else { return Ok(Answer::no("gone")) };
            if inbox {
                return Ok(Answer::no("inbox"));
            }
            conn.execute(
                "INSERT INTO things (address, note_id, last_name, last_space) VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3)
                 ON CONFLICT(note_id) DO NOTHING",
                params![id, name, space],
            )
            .map_err(err)?;
            crate::things::row(conn, "note_id = ?1", [id])?
        }
        Ref::Place(id) => {
            let place: Option<(String, String, String)> =
                conn.query_row("SELECT kind, name, space FROM places WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional().map_err(err)?;
            let Some((kind, name, space)) = place else { return Ok(Answer::no("gone")) };
            match crate::things::row(conn, "place_id = ?1", [id])? {
                Some(t) => Some(t),
                None if kind != "board" => return Ok(Answer::no(if kind == "folder" { "folder" } else { "newer" })),
                None => {
                    conn.execute(
                        "INSERT INTO things (address, place_id, last_name, last_space) VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3)",
                        params![id, name, space],
                    )
                    .map_err(err)?;
                    crate::things::row(conn, "place_id = ?1", [id])?
                }
            }
        }
    };
    Ok(found.map_or_else(|| Answer::no("gone"), |thing| Answer::yes(ThingIs { thing })))
}

/// A board's own note, made at its first writing, task or kind (inside that change's own
/// transaction), at home: on its own board, so never taken for a card of the main board. Its
/// board may have been only linked to (an address and no note): the note joins that row. (The
/// note, its row, whether it was made now); None: no such board, or it is put away.
pub fn own_note(conn: &Connection, place: i64) -> Result<Option<(Note, Thing, bool)>> {
    let board: Option<(String, String)> =
        conn.query_row("SELECT name, space FROM places WHERE id = ?1 AND kind = 'board'", [place], |r| Ok((r.get(0)?, r.get(1)?))).optional().map_err(err)?;
    let Some((name, space)) = board else { return Ok(None) };
    all_or_nothing(conn, || {
        let Answer::Yes { it: ThingIs { thing }, .. } = address_for(conn, &Ref::Place(place))? else { return Ok(None) };
        if let Some(note) = thing.note_id {
            return Ok(Some((db::get_note(conn, note)?, thing, false)));
        }
        let name = titled(&name);
        let note = db::create_note_on(conn, &name, &space, "soft", "Butter", Some(place))?;
        conn.execute("UPDATE things SET note_id = ?2, last_name = ?3, last_space = ?4 WHERE address = ?1", params![thing.address, note.id, name, space]).map_err(err)?;
        conn.execute("UPDATE places SET name = ?2 WHERE id = ?1 AND name IS NOT ?2", params![place, name]).map_err(err)?;
        let thing = thing_at(conn, &thing.address)?.ok_or("the board's row went")?;
        Ok(Some((note, thing, true)))
    })
}

/// A note that stands for a board (its card, or the board's own note).
pub fn stands_for_board(conn: &Connection, note: i64) -> Result<bool> {
    conn.query_row("SELECT EXISTS(SELECT 1 FROM things WHERE note_id = ?1 AND place_id IS NOT NULL)", [note], |r| r.get(0)).map_err(err)
}

/// Whether a note holds what removing it must never lose: writing, filled details (hidden ones
/// too) or a kind. Such a note goes to the Trash (lib.rs `remove_note`).
pub fn kept(conn: &Connection, note: i64) -> Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM pages p JOIN things t ON t.address = p.address
            WHERE t.note_id = ?1 AND (p.holds > 0 OR p.details > 0 OR p.kind IS NOT NULL))",
        [note],
        |r| r.get(0),
    )
    .map_err(err)
}

/// `changed` given these notes as they are now, their things and pages (and every board and
/// folder: `places`).
pub fn rows_now(conn: &Connection, changed: &mut Changed, notes: &[i64], places: bool) -> Result<()> {
    for &id in notes {
        if changed.notes.iter().any(|n| n.id == id) {
            continue;
        }
        changed.notes.push(db::get_note(conn, id)?);
        changed.things.extend(crate::things::row(conn, "note_id = ?1", [id])?);
        changed.pages.extend(crate::pages::info_of(conn, id)?);
    }
    if places {
        changed.places = Some(crate::places::list(conn)?);
    }
    Ok(())
}

// ---- Waiting notes ----

/// A note just made waits in the Inbox (inside the transaction that made it: lib.rs `new_note`).
pub fn wait(conn: &Connection, note: i64) -> Result<()> {
    let Answer::Yes { it, .. } = address_for(conn, &Ref::Note(note))? else { return Err("that note can't wait in the Inbox".into()) };
    conn.execute("UPDATE things SET waiting = 1 WHERE address = ?1", [it.thing.address]).map_err(err)?;
    conn.execute("UPDATE notes SET board_id = NULL WHERE id = ?1", [note]).map_err(err)?;
    Ok(())
}

/// A note deleted for good is back, by an Undo (lib.rs `put_back`), its row as it was: where it was
/// put away then, with a day in the Trash at least; on its own when the board it was inside of went
/// meanwhile. (Its archive time is the row's: the page may have kept the note from an earlier time it
/// was deleted, and a start would take another one for an older Dobo's archive.)
pub fn restored(conn: &Connection, note: i64, look: Look) -> Result<()> {
    conn.execute(
        &format!(
            "UPDATE notes SET archived_at = (SELECT {kept} FROM things t WHERE t.note_id = notes.id)
             WHERE id = ?1 AND archived <> 0 AND EXISTS(SELECT 1 FROM things t WHERE t.note_id = notes.id AND t.place_id IS NULL AND t.away = ?2 AND {kept} IS NOT notes.archived_at)",
            kept = crate::things::kept_at("t")
        ),
        params![note, TRASH],
    )
    .map_err(err)?;
    step::loosen(conn, note)?;
    let Some(t) = crate::things::row(conn, "note_id = ?1 AND place_id IS NULL AND away = ?2", params![note, TRASH])? else { return Ok(()) };
    if let (None, Some(at)) = (Was::read(t.away_with.as_deref()).with, t.away_at) {
        let mark = Mark { at: Some(crate::things::not_tonight(at, crate::things::clock_now(conn, look)?)), ..mark_of(&t) };
        put_mark(conn, &t.address, &mark)?;
    }
    Ok(())
}

/// SQL: the notes that wait (`t`: their row, `n`: the note): in the Inbox, not put away, on no
/// board (an older Dobo gives one a board without knowing of the mark), and not a space's Inbox
/// itself, which one becomes when the Inbox before it went.
fn waits() -> String {
    format!("t.waiting <> 0 AND t.place_id IS NULL AND n.archived = 0 AND n.board_id IS NULL AND n.id NOT IN (SELECT id FROM ({}))", db::FIRST_INBOXES)
}

/// How many notes wait in the Inbox (one each, whatever they hold), added to its lines for the
/// tray and the tidy reminder (db.rs `inbox_count`): as on the board (waiting.cases.json).
pub fn waiting_count(conn: &Connection) -> i64 {
    conn.query_row(&format!("SELECT COUNT(*) FROM things t JOIN notes n ON n.id = t.note_id WHERE {}", waits()), [], |r| r.get(0)).unwrap_or(0)
}

/// A thing's mark written as it is given.
pub fn put_mark(conn: &Connection, address: &str, mark: &Mark) -> Result<()> {
    conn.execute("UPDATE things SET away = ?2, away_at = ?3, away_with = ?4 WHERE address = ?1", params![address, mark.away, mark.at, mark.with]).map_err(err)?;
    Ok(())
}

/// A note was saved by `update_note` (lib.rs `save_note`, in its transaction): `was` it, `now` it
/// is. An error (in words: the page asks first) takes the save back.
/// - A waiting note given a board waits no more.
/// - A note live again by itself, or moved, isn't inside the board it left with any more; archived
///   again by the Undo of that, it is (`run::inside_again`).
/// - A card that is a board gives it its name, and is never put away, put back or moved to the
///   other space without it (`put_away_place`, `put_back_away`, `place_space`, `set_home`), nor
///   called "Inbox", which would make it its space's Inbox.
pub fn note_saved(conn: &Connection, was: &Note, now: &Note) -> Result<()> {
    let Some(t) = crate::things::row(conn, "note_id = ?1", [now.id])? else { return Ok(()) };
    let Some(p) = t.place_id.map(|p| crate::places::find(conn, p)).transpose()?.flatten() else {
        if t.waiting && now.board_id.is_some() {
            conn.execute("UPDATE things SET waiting = 0 WHERE address = ?1", [&t.address]).map_err(err)?;
        }
        // (Restored by itself out of an archived board, and that undone: inside it again.)
        if now.archived
            && !was.archived
            && let Some(at) = now.archived_at
            && let Some((mark, _)) = run::inside_again(conn, now.id, &t, ARCHIVE, at)?
        {
            return put_mark(conn, &t.address, &mark);
        }
        if let Some(Edit::Mark { of, was, .. }) = step::loosen(conn, now.id)? {
            run::taken_out(conn, &of, &was)?;
        }
        return Ok(());
    };
    if now.archived != was.archived {
        return Err(if now.archived {
            tr!("This note is also a board: archive the board instead.", "Cette note est aussi un tableau : archivez plutôt le tableau.")
        } else {
            tr!("This note is also a board: put the board back first.", "Cette note est aussi un tableau : restaurez d’abord le tableau.")
        });
    }
    if now.space != p.space {
        return Err(tr!("This note is also a board: move the board instead.", "Cette note est aussi un tableau : déplacez plutôt le tableau."));
    }
    if now.title != was.title {
        if now.title == "Inbox" {
            return Err(tr!("Dobo already has an Inbox: choose another name.", "« Inbox » est un nom que Dobo garde pour « À trier » : choisissez-en un autre."));
        }
        let name = shown_name(&now.title, &p.space, p.parent_id);
        conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![p.id, name]).map_err(err)?;
        conn.execute("UPDATE things SET last_name = ?2 WHERE address = ?1", params![t.address, now.title]).map_err(err)?;
    }
    Ok(())
}

// ---- A board and its note ----

/// The board a note is (None: a plain note).
fn board_of(conn: &Connection, note: i64) -> Result<Option<Place>> {
    match crate::things::row(conn, "note_id = ?1", [note])?.and_then(|t| t.place_id) {
        Some(p) => crate::places::find(conn, p),
        None => Ok(None),
    }
}

/// The longest name a board shows of its note's title, which stays whole.
const SHOWN_MAX: usize = 200;

/// The name a board shows for its note's title: its first characters, and never the main board's
/// at the top level ("Work (2)"; `parent`: its folder).
fn shown_name(title: &str, space: &str, parent: Option<i64>) -> String {
    let cut = cut_name(title);
    if parent.is_none() && crate::places::main_name(space, &cut) { format!("{cut} (2)") } else { cut }
}

fn cut_name(title: &str) -> String {
    let cut: String = title.trim().chars().take(SHOWN_MAX).collect();
    let cut = cut.trim();
    if cut.is_empty() { "…".into() } else { cut.into() }
}

/// The title a board's name gives its note: never "Inbox", which would make it its space's Inbox.
fn titled(name: &str) -> String {
    if name == "Inbox" { "Inbox (2)".into() } else { name.into() }
}

/// Whether a note's title and its board's name are the same name, each shown its own way (a board
/// taken out of the top level keeps its "(2)").
fn agree(title: &str, name: &str) -> bool {
    let cut = cut_name(title);
    name == cut || titled(name) == title || (name == format!("{cut} (2)") && ["work", "personal"].iter().any(|s| crate::places::main_name(s, &cut)))
}

/// A board renamed (places.rs `rename`, in its transaction): its own note, if it has one, takes
/// the name. (Called "Inbox", the two are "Inbox (2)", as a start would have them.)
pub fn place_renamed(conn: &Connection, p: &Place, name: &str) -> Result<()> {
    if own_of(conn, p.id)?.is_none() {
        return Ok(());
    }
    conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![p.id, titled(name)]).map_err(err)?;
    title_own(conn, p.id, &titled(name))
}

/// A board's name and its own note's title back as they were, by the Undo of a rename (places.rs
/// `rename`): the board may have shown the title its own way ("Work (2)", the beginning of a long
/// one). False: the two aren't one name, or the board can't have it where it is now.
pub fn named_back(conn: &Connection, p: &Place, name: &str, title: &str) -> Result<bool> {
    let shown = Place { name: name.into(), ..p.clone() };
    if p.kind != "board" || own_of(conn, p.id)?.is_none() || !agree(title, name) || title == "Inbox" || crate::places::is_main(&shown) {
        return Ok(false);
    }
    conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![p.id, name]).map_err(err)?;
    title_own(conn, p.id, title)?;
    Ok(true)
}

fn title_own(conn: &Connection, place: i64, title: &str) -> Result<()> {
    let Some(note) = own_of(conn, place)? else { return Ok(()) };
    conn.execute("UPDATE notes SET title = ?2 WHERE id = ?1", params![note, title]).map_err(err)?;
    conn.execute("UPDATE things SET last_name = ?2 WHERE note_id = ?1", params![note, title]).map_err(err)?;
    crate::pages::refresh(conn, note)
}

/// A board's own note, when it has one.
fn own_of(conn: &Connection, place: i64) -> Result<Option<i64>> {
    Ok(crate::things::row(conn, "place_id = ?1 AND note_id IN (SELECT id FROM notes)", [place])?.and_then(|t| t.note_id))
}

/// A board deleted by the old door (places.rs `delete`, before its row goes): its own note is a
/// plain one, its address kept. The address of the two (for `rejoined`), and the board where its
/// notes go (None: the main one).
pub fn parted(conn: &Connection, place: i64) -> Result<(Option<String>, Option<i64>)> {
    let to = beside(conn, place)?.and_then(|s| s.board);
    let Some(note) = own_of(conn, place)? else { return Ok((None, to)) };
    conn.execute("UPDATE things SET place_id = NULL WHERE note_id = ?1", [note]).map_err(err)?;
    Ok((crate::things::row(conn, "note_id = ?1", [note])?.map(|t| t.address), to))
}

/// The Undo of that (places.rs `put_back`, the board's row there again): its note is its own
/// again, unless it was put away, sent to the Inbox or made a board since.
pub fn rejoined(conn: &Connection, place: i64, address: &str) -> Result<()> {
    let joined = conn
        .execute(
            &format!(
                "UPDATE things SET place_id = ?1 WHERE address = ?2 AND place_id IS NULL AND away IS NULL AND waiting = 0
                   AND note_id IN (SELECT n.id FROM notes n JOIN places p ON p.id = ?1 WHERE n.archived = 0 AND n.space = p.space AND n.id NOT IN (SELECT id FROM ({})))",
                db::FIRST_INBOXES
            ),
            params![place, address],
        )
        .map_err(err)?;
    if joined > 0
        && let (Some(note), Some(p)) = (own_of(conn, place)?, crate::places::find(conn, place)?)
    {
        // (Renamed since: the board takes its name.)
        let title = db::get_note(conn, note)?.title;
        if !agree(&title, &p.name) {
            conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![place, shown_name(&title, &p.space, p.parent_id)]).map_err(err)?;
        }
    }
    Ok(())
}

/// Where a board's notes go when it is one no more: the board its own card is on, else its space's
/// main board (no card, or a card at home or on a board put away).
fn beside(conn: &Connection, place: i64) -> Result<Option<Spot>> {
    let Some(p) = crate::places::find(conn, place)? else { return Ok(None) };
    let card: Option<i64> = conn
        .query_row(
            "SELECT n.board_id FROM things t JOIN notes n ON n.id = t.note_id JOIN places b ON b.id = n.board_id
             WHERE t.place_id = ?1 AND b.id <> ?1 AND b.kind = 'board' AND b.space = ?2",
            params![place, p.space],
            |r| r.get(0),
        )
        .optional()
        .map_err(err)?;
    Ok(Some(Spot { space: p.space, board: card, waiting: false }))
}

/// A board and everything in it to the other space: every note on it, put away ones too (one left
/// behind would lose its board at the next start), its own note (`own`: where its card lands; None:
/// at home), its saved columns. A card on it that is another board stays in its space, at home.
/// The space's Inbox never goes, and a note called "Inbox" that would take the place of the other
/// space's is "Inbox (2)" there.
fn take_to_space(conn: &Connection, rec: &mut Rec, p: &Place, space: &str, own: Option<Spot>) -> Result<()> {
    let (head, keys) = step::to_space(conn, p, space)?;
    let card = crate::things::row(conn, "place_id = ?1", [p.id])?.and_then(|t| t.note_id);
    let theirs = db::inbox_of(conn, space)?;
    let notes = notes_but_inbox(conn, p)?;
    rec.head(head)?;
    let home = Spot { space: space.into(), board: Some(p.id), waiting: false };
    let mut moves: Vec<(i64, Spot)> = card.map(|n| (n, own.unwrap_or_else(|| home.clone()))).into_iter().collect();
    for n in notes {
        if Some(n) == card {
            continue;
        }
        moves.push((
            n,
            match board_of(conn, n)? {
                Some(other) => Spot { space: p.space.clone(), board: Some(other.id), waiting: false },
                None => home.clone(),
            },
        ));
    }
    for (note, now) in moves {
        let Some(was) = step::spot_of(conn, note)? else { continue };
        let mut edits = vec![Edit::Spot { note, was, now }];
        let n = db::get_note(conn, note)?;
        if n.title == "Inbox" && theirs.is_none_or(|i| i > note) {
            edits.insert(0, Edit::Title { note, was: n.title.clone(), now: titled(&n.title) });
        }
        rec.rest(edits)?;
    }
    for pair in keys {
        rec.rest(pair)?;
    }
    Ok(())
}

/// The notes inside the board at `address` (they left with it: things.rs `inside`), with their rows.
fn inside_of(conn: &Connection, address: &str) -> Result<Vec<(i64, Thing)>> {
    let ids: Vec<i64> = conn
        .prepare(&format!(
            "SELECT n.id FROM things b JOIN notes n ON n.board_id = b.place_id JOIN things t ON t.note_id = n.id
             WHERE b.address = ?1 AND t.place_id IS NULL AND {} ORDER BY n.id",
            crate::things::inside("t", "n")
        ))
        .and_then(|mut st| st.query_map([address], |r| r.get(0))?.collect())
        .map_err(err)?;
    ids.into_iter().map(|n| Ok((n, crate::things::row(conn, "note_id = ?1", [n])?.ok_or("a note's row went")?))).collect()
}

/// The mark a thing gets as it is live again: none, or a newer Dobo's from before.
fn live_mark(was: &Was) -> Mark {
    Mark { away: was.newer().cloned(), at: was.newer().and(was.away_at), with: None }
}

/// What brings back a board put away (`t`: its row), with its note and the notes inside it: live,
/// or in the Archive again when it was deleted from there (`archive`). The head, then each note's.
fn back_edits(conn: &Connection, t: &Thing, p: &Place, archive: bool) -> Result<(Vec<Edit>, Vec<Vec<Edit>>)> {
    let mut rest = vec![];
    let mut head = vec![];
    let live = Kept { archived: false, at: None };
    if !archive {
        head.push(Edit::Kind { place: p.id, was: p.kind.clone(), now: "board".into() });
    }
    let mark = |t: &Thing, with: Option<String>| -> Result<Edit> {
        let was = Was::read(t.away_with.as_deref());
        let now = if archive {
            Mark { away: Some(ARCHIVE.into()), at: was.away_at, with: Some(Was { archived_at: was.archived_at, with, ..Default::default() }.written()?) }
        } else {
            live_mark(&was)
        };
        Ok(Edit::Mark { of: t.address.clone(), was: step::mark_of(t), now })
    };
    head.push(mark(t, None)?);
    if let Some(note) = t.note_id
        && !archive
        && let Some(was) = step::kept_of(conn, note)?
    {
        head.push(Edit::Kept { note, was, now: live.clone() });
    }
    for (note, nt) in inside_of(conn, &t.address)? {
        let mut edits = vec![mark(&nt, Some(t.address.clone()))?];
        if let (false, Some(was)) = (archive, step::kept_of(conn, note)?) {
            edits.push(Edit::Kept { note, was, now: live.clone() });
        }
        rest.push(edits);
    }
    Ok((head, rest))
}

/// A new address, random, never given again.
fn new_address(conn: &Connection) -> Result<String> {
    conn.query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0)).map_err(err)
}

// ---- The commands (K1) ----

fn known_space(space: &str) -> Result<()> {
    if space == "work" || space == "personal" { Ok(()) } else { Err(format!("no space called {space}")) }
}

/// Why notes can't be put on this place, when they can't.
fn no_board(p: &Option<Place>) -> Option<&'static str> {
    match p.as_ref().map(|p| p.kind.as_str()) {
        Some("board") => None,
        None => Some("gone"),
        Some("folder") => Some("folder"),
        Some(AWAY) => Some("away"),
        Some(_) => Some("newer"),
    }
}

/// Notes to a board, a main board, the Inbox, or home. A card that is a board too never waits in
/// the Inbox (it goes home), and takes the board along to the other space. All of them, or none
/// when one can't go; one that is gone doesn't hold the others.
pub fn set_home(conn: &Connection, notes: &[i64], home: &Home, _look: Look) -> Result<Answer<Changed>> {
    let to = match home {
        Home::Board { board } => {
            let p = crate::places::find(conn, *board)?;
            if let Some(why) = no_board(&p) {
                return Ok(Answer::no(why));
            }
            Spot { space: p.map(|p| p.space).unwrap_or_default(), board: Some(*board), waiting: false }
        }
        Home::Main { space } => Spot { space: space.clone(), board: None, waiting: false },
        Home::Inbox { space } => Spot { space: space.clone(), board: None, waiting: true },
        Home::Own => Spot { space: "work".into(), board: None, waiting: false },
    };
    known_space(&to.space)?;
    let mut there = vec![];
    for &note in notes {
        let Some(was) = step::spot_of(conn, note)? else { continue };
        if db::inbox_of(conn, &was.space)? == Some(note) {
            return Ok(Answer::no("inbox"));
        }
        match board_of(conn, note)? {
            None if *home == Home::Own => return Ok(Answer::no("folder")),
            Some(p) if p.kind != "board" => return Ok(Answer::no("away")),
            own => there.push((note, own.map(|p| p.id))),
        }
    }
    if there.is_empty() && !notes.is_empty() {
        return Ok(Answer::no("gone"));
    }
    all_or_nothing(conn, || {
        let mut rec = Rec::new(conn);
        for (note, own) in there {
            // (Read now: the one before may have taken this one along.)
            let Some(was) = step::spot_of(conn, note)? else { continue };
            let own = own.and_then(|p| crate::places::find(conn, p).transpose()).transpose()?;
            let now = match &own {
                Some(p) if *home == Home::Own || to.waiting || to.board == Some(p.id) => Spot { space: p.space.clone(), board: Some(p.id), waiting: false },
                _ => to.clone(),
            };
            match own {
                Some(p) if p.space != now.space => take_to_space(conn, &mut rec, &p, &now.space, Some(now.clone()))?,
                _ => {
                    let mut edits = vec![Edit::Spot { note, was: was.clone(), now: now.clone() }];
                    // (A note called "Inbox" never takes the place of the other space's.)
                    let title = db::get_note(conn, note)?.title;
                    if title == "Inbox" && was.space != now.space && db::inbox_of(conn, &now.space)?.is_some_and(|i| i > note) {
                        edits.insert(0, Edit::Title { note, now: titled(&title), was: title });
                    }
                    rec.head(edits)?;
                }
            }
        }
        rec.done().map(Answer::yes)
    })
}

/// A note made a board: a row in the tree (`folder`; None: beside the board its card is on) joined
/// to the note's. Nothing moves, but a note that waits: a board never does, its card is at home.
pub fn make_board(conn: &Connection, note: i64, folder: Option<i64>, look: Look) -> Result<Answer<Changed>> {
    let Some(was) = step::spot_of(conn, note)? else { return Ok(Answer::no("gone")) };
    if db::inbox_of(conn, &was.space)? == Some(note) {
        return Ok(Answer::no("inbox"));
    }
    let n = db::get_note(conn, note)?;
    if let Some(p) = board_of(conn, note)? {
        return Ok(if p.kind == "board" { Answer::yes(Changed::default()) } else { Answer::no("away") });
    }
    if n.archived {
        return Ok(Answer::no("away"));
    }
    let card = was.board.map(|b| crate::places::find(conn, b)).transpose()?.flatten().filter(|b| b.kind == "board" && b.space == was.space);
    let (parent, sort) = match (folder, card) {
        (Some(f), _) => {
            if crate::places::folder_there(conn, &was.space, Some(f))?.is_none() {
                return Ok(Answer::no("folder"));
            }
            (Some(f), crate::places::sort_at_end(conn, &was.space, Some(f), "board")?)
        }
        // (Right after it: half way to the next one.)
        (None, Some(b)) => {
            let next: Option<f64> = conn
                .query_row("SELECT MIN(sort) FROM places WHERE space = ?1 AND parent_id IS ?2 AND kind = 'board' AND sort > ?3", params![b.space, b.parent_id, b.sort], |r| r.get(0))
                .map_err(err)?;
            (b.parent_id, next.map_or(b.sort + 1.0, |n| (b.sort + n) / 2.0))
        }
        (None, None) => (None, crate::places::sort_at_end(conn, &was.space, None, "board")?),
    };
    all_or_nothing(conn, || {
        let Answer::Yes { it: ThingIs { thing }, .. } = address_for(conn, &Ref::Note(note))? else { return Ok(Answer::no("gone")) };
        let title = titled(&n.title);
        let id = crate::places::next_id(conn)?;
        let place = Place { id, space: was.space.clone(), kind: "board".into(), parent_id: parent, name: shown_name(&title, &was.space, parent), sort, created_at: look.now };
        let mut rec = Rec::new(conn);
        rec.head(vec![Edit::Place { place: id, was: None, now: Some(place) }, Edit::Join { of: thing.address, was: None, now: Some(id) }])?;
        rec.rest(vec![Edit::Title { note, was: n.title, now: title }])?;
        if was.waiting {
            let now = Spot { space: was.space.clone(), board: Some(id), waiting: false };
            rec.rest(vec![Edit::Spot { note, was, now }])?;
        }
        rec.done().map(Answer::yes)
    })
}

/// "Make it a note again": the note keeps its row and address, everything that was on the board
/// goes to the board its card is on (`beside`), and the board side waits in the Trash on a row of
/// its own (`Was::note` names the note), with its Wall, look and columns.
pub fn unmake_board(conn: &Connection, place: i64, look: Look) -> Result<Answer<Changed>> {
    let p = crate::places::find(conn, place)?;
    if let Some(why) = no_board(&p) {
        return Ok(Answer::no(why));
    }
    all_or_nothing(conn, || {
        let (Some(p), Some((_, thing, _))) = (p, own_note(conn, place)?) else { return Ok(Answer::no("gone")) };
        let Some(to) = beside(conn, place)? else { return Ok(Answer::no("gone")) };
        let side = new_address(conn)?;
        let row = Thing {
            address: side.clone(),
            note_id: None,
            place_id: Some(place),
            waiting: false,
            away: Some(TRASH.into()),
            away_at: Some(crate::things::clock_now(conn, look)?),
            away_with: Some(Was { note: Some(thing.address.clone()), ..Default::default() }.written()?),
            last_name: p.name.clone(),
            last_space: p.space.clone(),
        };
        let mut rec = Rec::new(conn);
        rec.head(vec![
            Edit::Join { of: thing.address, was: Some(place), now: None },
            Edit::Side { of: side, was: None, now: Some(row) },
            Edit::Kind { place, was: p.kind.clone(), now: AWAY.into() },
        ])?;
        for note in notes_but_inbox(conn, &p)? {
            send(conn, &mut rec, note, &to)?;
        }
        rec.done().map(Answer::yes)
    })
}

/// Every note on a board, put away ones too: in its space, and not that space's Inbox, which is
/// never on one. (An Inbox keeps the board it had before it became it, also when that board went
/// to the other space.)
fn notes_but_inbox(conn: &Connection, p: &Place) -> Result<Vec<i64>> {
    let inbox = db::inbox_of(conn, &p.space)?;
    let mut st = conn.prepare("SELECT id FROM notes WHERE board_id = ?1 AND space = ?2 ORDER BY id").map_err(err)?;
    let all = st.query_map(params![p.id, p.space], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<i64>>>().map_err(err)?;
    Ok(all.into_iter().filter(|n| Some(*n) != inbox).collect())
}

fn send(conn: &Connection, rec: &mut Rec, note: i64, to: &Spot) -> Result<()> {
    match step::spot_of(conn, note)? {
        Some(was) => rec.rest(vec![Edit::Spot { note, was, now: to.clone() }]),
        None => Ok(()),
    }
}

/// A board into the Archive or the Trash (`how`: things.rs `ARCHIVE`, `TRASH`), its notes with it
/// (`with_notes`: those live on it) or to the board its own card is on. Its own note goes with
/// it. Notes put away before stay as they are, on their own; a card on it that is another board
/// too isn't touched: it is at home while this one is away. From the Archive to the Trash, what is
/// inside goes along, or (not `with_notes`) stays in the Archive on its own. A live kind's board
/// ("Books" for Book) never takes its notes along, whatever is asked: they wait in the Inbox, or
/// stay in the Archive (and wait in the Inbox once restored).
pub fn put_away_place(conn: &Connection, place: i64, how: &str, with_notes: bool, look: Look) -> Result<Answer<Changed>> {
    if how != ARCHIVE && how != TRASH {
        return Err(format!("nowhere called {how} to put a board"));
    }
    let p = crate::places::find(conn, place)?;
    let why = no_board(&p);
    let (Some(p), None | Some("away")) = (p, why) else { return Ok(Answer::no(why.unwrap_or("gone"))) };
    let of_a_kind: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM kinds WHERE place_id = ?1 AND gone_at IS NULL)", [place], |r| r.get(0)).map_err(err)?;
    let with_notes = with_notes && !of_a_kind;
    let to = if of_a_kind { Some(Spot { space: p.space.clone(), board: None, waiting: true }) } else { beside(conn, place)? };
    if p.kind == AWAY {
        let Some(t) = crate::things::row(conn, "place_id = ?1", [place])? else { return Ok(Answer::no("away")) };
        return match t.away.as_deref() {
            Some(a) if a == how => Ok(Answer::yes(Changed::default())),
            Some(GONE) => Ok(Answer::no("gone")),
            Some(ARCHIVE) => from_archive_to_trash(conn, &t, to.as_ref().filter(|_| !with_notes), look),
            Some(TRASH) | None => Ok(Answer::no("away")),
            Some(_) => Ok(Answer::no("newer")),
        };
    }
    all_or_nothing(conn, || {
        let Answer::Yes { it: ThingIs { thing: t }, .. } = address_for(conn, &Ref::Place(place))? else { return Ok(Answer::no("gone")) };
        let at = crate::things::clock_now(conn, look)?;
        // (The notes' own archive time is the PC's: an older Dobo shows and sorts by it.)
        let kept = Kept { archived: true, at: Some(look.now) };
        let mark = |t: &Thing, with: Option<String>| -> Result<Edit> {
            let newer = t.away.clone().filter(|a| !crate::things::ours(a));
            let was = Was { archived_at: Some(look.now), away_at: newer.as_ref().and(t.away_at), away: newer, with, ..Default::default() };
            Ok(Edit::Mark { of: t.address.clone(), was: step::mark_of(t), now: Mark { away: Some(how.into()), at: Some(at), with: Some(was.written()?) } })
        };
        let mut rec = Rec::new(conn);
        let mut head = vec![Edit::Kind { place, was: p.kind.clone(), now: AWAY.into() }, mark(&t, None)?];
        if let Some(note) = t.note_id
            && let Some(was) = step::kept_of(conn, note)?
        {
            head.push(Edit::Kept { note, was, now: kept.clone() });
        }
        rec.head(head)?;
        for note in notes_but_inbox(conn, &p)? {
            if crate::things::row(conn, "note_id = ?1", [note])?.is_some_and(|t| t.place_id.is_some()) {
                continue;
            }
            match (with_notes, &to) {
                (false, Some(to)) => send(conn, &mut rec, note, to)?,
                _ => {
                    let Some(was) = step::kept_of(conn, note)?.filter(|k| !k.archived) else { continue };
                    let Answer::Yes { it: ThingIs { thing: nt }, .. } = address_for(conn, &Ref::Note(note))? else { continue };
                    rec.rest(vec![mark(&nt, Some(t.address.clone()))?, Edit::Kept { note, was, now: kept.clone() }])?;
                }
            }
        }
        rec.done().map(Answer::yes)
    })
}

/// A board in the Archive deleted: marks only, `Was` saying where it was. `left`: where its notes,
/// which stay in the Archive, go once restored (None: they go with it).
fn from_archive_to_trash(conn: &Connection, t: &Thing, left: Option<&Spot>, look: Look) -> Result<Answer<Changed>> {
    all_or_nothing(conn, || {
        let at = crate::things::clock_now(conn, look)?;
        let mark = |t: &Thing, with: Option<String>| -> Result<Edit> {
            let was = Was::read(t.away_with.as_deref());
            let was = Was { archived: true, archived_at: was.archived_at, away: Some(ARCHIVE.into()), away_at: t.away_at, with, ..Default::default() };
            Ok(Edit::Mark { of: t.address.clone(), was: step::mark_of(t), now: Mark { away: Some(TRASH.into()), at: Some(at), with: Some(was.written()?) } })
        };
        let inside = inside_of(conn, &t.address)?;
        let mut rec = Rec::new(conn);
        rec.head(vec![mark(t, None)?])?;
        for (note, nt) in inside {
            let Some(to) = left else {
                rec.rest(vec![mark(&nt, Some(t.address.clone()))?])?;
                continue;
            };
            let now = live_mark(&Was::read(nt.away_with.as_deref()));
            let mut edits = vec![Edit::Mark { of: nt.address.clone(), was: step::mark_of(&nt), now }];
            if let Some(was) = step::spot_of(conn, note)? {
                edits.push(Edit::Spot { note, was, now: to.clone() });
            }
            rec.rest(edits)?;
        }
        rec.done().map(Answer::yes)
    })
}

/// A board put away back where it was, with the notes that left with it (those still inside it):
/// in the Archive when it was deleted from there. One made a note again is a board again, joined to
/// that note wherever it is now (in its space, its name the board's), unless the note was put away,
/// made a board or deleted since: the board then comes back alone.
pub fn put_back_away(conn: &Connection, place: i64, _look: Look) -> Result<Answer<Changed>> {
    let p = crate::places::find(conn, place)?;
    let p = match (no_board(&p), p) {
        (None, _) => return Ok(Answer::yes(Changed::default())),
        (Some("away"), Some(p)) => p,
        (Some(why), _) => return Ok(Answer::no(why)),
    };
    let Some(t) = crate::things::row(conn, "place_id = ?1", [place])? else { return Ok(Answer::no("gone")) };
    match t.away.as_deref() {
        Some(GONE) => return Ok(Answer::no("gone")),
        Some(a) if !crate::things::ours(a) => return Ok(Answer::no("newer")),
        _ => {}
    }
    let was = Was::read(t.away_with.as_deref());
    all_or_nothing(conn, || {
        let mut rec = Rec::new(conn);
        let joins = match (&was.note, t.note_id) {
            (Some(a), None) => plain_note(conn, a)?,
            _ => None,
        };
        if let Some((note, of)) = joins {
            let Some(spot) = step::spot_of(conn, note)? else { return Ok(Answer::no("gone")) };
            let (mut head, keys) = if spot.space == p.space { (vec![], vec![]) } else { step::to_space(conn, &p, &spot.space)? };
            head.extend([
                Edit::Kind { place, was: p.kind.clone(), now: "board".into() },
                Edit::Side { of: t.address.clone(), was: Some(t.clone()), now: None },
                Edit::Join { of, was: None, now: Some(place) },
            ]);
            rec.head(head)?;
            for pair in keys {
                rec.rest(pair)?;
            }
            if spot.waiting {
                let now = Spot { space: spot.space.clone(), board: Some(place), waiting: false };
                rec.rest(vec![Edit::Spot { note, was: spot, now }])?;
            }
        } else {
            let archive = t.away.as_deref() == Some(TRASH) && was.away.as_deref() == Some(ARCHIVE);
            let (head, rest) = back_edits(conn, &t, &p, archive)?;
            rec.head(head)?;
            for edits in rest {
                rec.rest(edits)?;
            }
        }
        rec.done().map(Answer::yes)
    })
}

/// The note at an address, when it is a plain one, live, and not its space's Inbox.
fn plain_note(conn: &Connection, address: &str) -> Result<Option<(i64, String)>> {
    let Some(t) = thing_at(conn, address)?.filter(|t| t.place_id.is_none() && t.away.as_deref().is_none_or(|a| !crate::things::ours(a))) else { return Ok(None) };
    let Some(note) = t.note_id else { return Ok(None) };
    let (Some(kept), Some(spot)) = (step::kept_of(conn, note)?, step::spot_of(conn, note)?) else { return Ok(None) };
    Ok((!kept.archived && db::inbox_of(conn, &spot.space)? != Some(note)).then_some((note, t.address)))
}

/// A board in the Trash told to go for good: marked (`GONE`), it and the notes inside it, shown
/// nowhere, deleted at the next start (`purge`), so an Undo finds it whole.
pub fn drop_away(conn: &Connection, place: i64, _look: Look) -> Result<Answer<Changed>> {
    let p = crate::places::find(conn, place)?;
    match no_board(&p) {
        None => return Ok(Answer::no("gone")),
        Some("away") => {}
        Some(why) => return Ok(Answer::no(why)),
    }
    let Some(t) = crate::things::row(conn, "place_id = ?1", [place])? else { return Ok(Answer::no("gone")) };
    match t.away.as_deref() {
        Some(GONE) => return Ok(Answer::yes(Changed::default())),
        Some(TRASH) => {}
        Some(a) if !crate::things::ours(a) => return Ok(Answer::no("newer")),
        _ => return Ok(Answer::no("gone")),
    }
    all_or_nothing(conn, || {
        let gone = |t: &Thing| Edit::Mark { of: t.address.clone(), was: step::mark_of(t), now: Mark { away: Some(GONE.into()), ..step::mark_of(t) } };
        let inside = inside_of(conn, &t.address)?;
        let mut rec = Rec::new(conn);
        rec.head(vec![gone(&t)])?;
        for (_, nt) in inside {
            rec.rest(vec![gone(&nt)])?;
        }
        rec.done().map(Answer::yes)
    })
}

/// A board to the other space's top level, with everything in it, its own card at home.
pub fn place_space(conn: &Connection, place: i64, space: &str, _look: Look) -> Result<Answer<Changed>> {
    known_space(space)?;
    let p = crate::places::find(conn, place)?;
    if let Some(why) = no_board(&p) {
        return Ok(Answer::no(why));
    }
    let Some(p) = p.filter(|p| p.space != space) else { return Ok(Answer::yes(Changed::default())) };
    all_or_nothing(conn, || {
        let mut rec = Rec::new(conn);
        take_to_space(conn, &mut rec, &p, space, None)?;
        rec.done().map(Answer::yes)
    })
}

fn mark_at(conn: &Connection, address: &str) -> Result<Option<ThingMark>> {
    conn.query_row("SELECT address, pin, opened_at FROM thing_marks WHERE address = ?1", [address], |r| {
        Ok(ThingMark { address: r.get(0)?, pin: r.get(1)?, opened_at: r.get(2)? })
    })
    .optional()
    .map_err(err)
}

/// A thing was opened now (Recent). None: it has no page, or isn't there.
pub fn mark_opened(conn: &Connection, of: &Ref, look: Look) -> Result<Option<ThingMark>> {
    all_or_nothing(conn, || {
        let Answer::Yes { it: ThingIs { thing }, .. } = address_for(conn, of)? else { return Ok(None) };
        conn.execute(
            "INSERT INTO thing_marks (address, opened_at) VALUES (?1, ?2) ON CONFLICT(address) DO UPDATE SET opened_at = excluded.opened_at",
            params![thing.address, look.now],
        )
        .map_err(err)?;
        mark_at(conn, &thing.address)
    })
}

/// A thing pinned at `pin` among the pinned (None: not pinned any more).
pub fn set_pin(conn: &Connection, of: &Ref, pin: Option<f64>, _look: Look) -> Result<Answer<Pinned>> {
    if pin.is_some_and(|p| !p.is_finite()) {
        return Err("a pin with no order".into());
    }
    all_or_nothing(conn, || {
        let thing = match address_for(conn, of)? {
            Answer::Yes { it, .. } => it.thing,
            Answer::No { why, .. } => return Ok(Answer::no(why)),
        };
        conn.execute("INSERT INTO thing_marks (address, pin) VALUES (?1, ?2) ON CONFLICT(address) DO UPDATE SET pin = excluded.pin", params![thing.address, pin]).map_err(err)?;
        let mark = mark_at(conn, &thing.address)?.ok_or("a pin wasn't kept")?;
        // (Nothing left to say.)
        conn.execute("DELETE FROM thing_marks WHERE address = ?1 AND pin IS NULL AND opened_at IS NULL", [&thing.address]).map_err(err)?;
        Ok(Answer::yes(Pinned { mark, thing }))
    })
}

/// A step of this module's (`Step::what`) taken back, or done again, but for what changed since
/// (vault/step.rs). Nothing left of it: nothing changes, and no step.
pub fn undo(conn: &Connection, what: &serde_json::Value, look: Look) -> Result<Answer<Changed>> {
    let step: Vec<step::Cluster> = serde_json::from_value(what.clone()).map_err(err)?;
    all_or_nothing(conn, || {
        let mut rec = Rec::again(conn, look);
        rec.take_back(step)?;
        rec.done().map(Answer::yes)
    })
}

// ---- At each start (K1) ----

/// Boards and their notes made right again with what an older Dobo did meanwhile, after the
/// places are tidied and before the pages (db.rs `migrate`), all or nothing; also on a backup made
/// ready to restore, so nothing is ever deleted here. How many.
/// - A board it deleted: its own note is a plain one.
/// - A board put away that no mark says so: a board again, so nothing stays hidden for ever.
/// - A board's own note it deleted (1.5.3): what its page holds gets a new one, put away if the
///   board is.
/// - Two names: the one it changed (`last_name` is the last they agreed on); both, the note's.
/// - A card that is a board, archived there: live again, at home. A put-away board's own note
///   restored there: the board is back, with its notes; archived again since: in the Archive.
/// - In two spaces: the note is in its board's, at home.
/// - A waiting note it gave a board waits no more.
///
/// A board with a newer Dobo's mark is left as it is.
pub fn repair_boards(conn: &Connection, look: Look) -> Result<usize> {
    all_or_nothing(conn, || {
        let run = |sql: &str| conn.execute(sql, []).map_err(err);
        let mut n = run("UPDATE things SET place_id = NULL WHERE place_id IS NOT NULL AND place_id NOT IN (SELECT id FROM places WHERE kind <> 'folder')")?;
        n += run(&format!("UPDATE places SET kind = 'board' WHERE kind = '{AWAY}' AND id NOT IN (SELECT place_id FROM things WHERE place_id IS NOT NULL AND away IS NOT NULL)"))?;
        let joined: Vec<String> = conn
            .prepare("SELECT address FROM things WHERE place_id IS NOT NULL AND note_id IS NOT NULL ORDER BY rowid")
            .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
            .map_err(err)?;
        for address in joined {
            n += usize::from(repair_one(conn, &address, look)?);
        }
        n += run("UPDATE things SET waiting = 0 WHERE waiting <> 0 AND place_id IS NULL AND note_id IN (SELECT id FROM notes WHERE board_id IS NOT NULL)")?;
        run("UPDATE things SET last_name = p.name, last_space = p.space FROM places p
             WHERE p.id = things.place_id AND things.note_id IS NULL AND (last_name IS NOT p.name OR last_space IS NOT p.space)")?;
        run("UPDATE things SET last_name = n.title, last_space = n.space FROM notes n
             WHERE n.id = things.note_id AND things.place_id IS NOT NULL AND (last_name IS NOT n.title OR last_space IS NOT n.space)")?;
        Ok(n)
    })
}

/// One board and its own note (`repair_boards`). Whether anything was made right.
fn repair_one(conn: &Connection, address: &str, look: Look) -> Result<bool> {
    let Some(t) = thing_at(conn, address)? else { return Ok(false) };
    let Some(p) = t.place_id.map(|p| crate::places::find(conn, p)).transpose()?.flatten() else { return Ok(false) };
    let hidden = p.kind == AWAY;
    let mine = t.away.as_deref().is_some_and(crate::things::ours);
    if (!hidden && p.kind != "board") || (hidden && !mine) {
        return Ok(false);
    }
    let Some(note) = t.note_id else { return Ok(false) };
    let was = Was::read(t.away_with.as_deref());
    let mut changed = false;
    if step::kept_of(conn, note)?.is_none() {
        let holds: bool = conn
            .query_row("SELECT EXISTS(SELECT 1 FROM pages WHERE address = ?1 AND gone_at IS NULL AND (holds > 0 OR details > 0 OR kind IS NOT NULL))", [address], |r| r.get(0))
            .map_err(err)?;
        if !holds {
            conn.execute("UPDATE things SET note_id = NULL WHERE address = ?1", [address]).map_err(err)?;
            return Ok(true);
        }
        let name = titled(if t.last_name.trim().is_empty() { &p.name } else { &t.last_name });
        let made = db::create_note_on(conn, &name, &p.space, "soft", "Butter", None)?.id;
        conn.execute(
            "UPDATE notes SET board_id = ?2, archived = ?3, archived_at = ?4 WHERE id = ?1",
            params![made, p.id, hidden, hidden.then_some(was.archived_at.unwrap_or(look.now))],
        )
        .map_err(err)?;
        conn.execute("UPDATE things SET note_id = ?2, last_name = ?3 WHERE address = ?1", params![address, made, name]).map_err(err)?;
        changed = true;
    }
    let Some(t) = thing_at(conn, address)? else { return Ok(changed) };
    let Some(note) = t.note_id else { return Ok(changed) };
    changed |= repair_names(conn, &t, &p, note)?;
    // (Its space first: what comes back below is made to agree with it.)
    let Some(spot) = step::spot_of(conn, note)? else { return Ok(changed) };
    if spot.space != p.space {
        conn.execute("UPDATE notes SET space = ?2, board_id = ?3 WHERE id = ?1", params![note, p.space, p.id]).map_err(err)?;
        changed = true;
    }
    if spot.waiting {
        conn.execute("UPDATE notes SET board_id = COALESCE(board_id, ?2) WHERE id = ?1", params![note, p.id]).map_err(err)?;
        conn.execute("UPDATE things SET waiting = 0 WHERE address = ?1", [address]).map_err(err)?;
        changed = true;
    }
    let Some(kept) = step::kept_of(conn, note)? else { return Ok(changed) };
    if !hidden {
        if kept.archived {
            conn.execute("UPDATE notes SET archived = 0, archived_at = NULL, board_id = ?2 WHERE id = ?1", params![note, p.id]).map_err(err)?;
        }
        if mine {
            let now = live_mark(&was);
            conn.execute("UPDATE things SET away = ?2, away_at = ?3, away_with = ?4 WHERE address = ?1", params![address, now.away, now.at, now.with]).map_err(err)?;
        }
        return Ok(changed || kept.archived || mine);
    }
    if !kept.archived {
        let (head, rest) = back_edits(conn, &t, &p, false)?;
        let mut rec = Rec::new(conn);
        rec.head(head)?;
        for edits in rest {
            rec.rest(edits)?;
        }
        rec.done()?;
        return Ok(true);
    }
    if kept.at != was.archived_at {
        // (Archived again there: not in a Trash it was taken out of.)
        let inside = inside_of(conn, address)?;
        let filed = |t: &Thing, at: Option<i64>, with: Option<String>| -> Result<()> {
            let was = Was { archived_at: at, with, ..Default::default() }.written()?;
            conn.execute("UPDATE things SET away = ?2, away_with = ?3 WHERE address = ?1", params![t.address, ARCHIVE, was]).map_err(err)?;
            Ok(())
        };
        filed(&t, kept.at, None)?;
        for (n, nt) in inside {
            filed(&nt, step::kept_of(conn, n)?.and_then(|k| k.at), Some(address.to_string()))?;
        }
        return Ok(true);
    }
    Ok(changed)
}

/// A board's name and its note's title agreed again: the one changed since `last_name`.
fn repair_names(conn: &Connection, t: &Thing, p: &Place, note: i64) -> Result<bool> {
    let title = db::get_note(conn, note)?.title;
    let (mut now, mut name) = (title.clone(), p.name.clone());
    if !agree(&title, &name) {
        // (A long title's board given a free name by an older Dobo, "… (2)": nobody renamed it.)
        let free = |title: &str| title.trim().chars().count() > SHOWN_MAX && name.strip_prefix(cut_name(title).as_str()).is_some_and(|r| r.starts_with(" (") && r.ends_with(')'));
        if title == t.last_name && !free(&title) {
            now = name.clone();
        } else {
            name = shown_name(&title, &p.space, p.parent_id);
        }
    }
    now = titled(&now);
    if crate::places::is_main(&Place { name: name.clone(), ..p.clone() }) {
        name = shown_name(&now, &p.space, p.parent_id);
    }
    if name == "Inbox" && now != "Inbox" {
        name = now.clone();
    }
    if now != title {
        conn.execute("UPDATE notes SET title = ?2 WHERE id = ?1", params![note, now]).map_err(err)?;
    }
    if name != p.name {
        conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![p.id, name]).map_err(err)?;
    }
    Ok(now != title || name != p.name)
}

/// Boards that have been in the Trash 30 days on its clock (`at`), and (at a `start`) those
/// dropped for good: deleted with their own note and the notes inside them, in the transaction of
/// things.rs `purge`. Anything else on one is left: a card that is another board is at home, the
/// others on the main board (archived, or restored by themselves). Never one whose own note was
/// taken out or archived again since (an older Dobo: `repair_boards` sees to it at a start). Their
/// Walls, looks and columns go at the next start. How many boards, and the notes deleted.
pub fn purge(conn: &Connection, at: i64, start: bool) -> Result<(usize, Vec<i64>)> {
    let due: Vec<(String, i64, Option<i64>)> = conn
        .prepare(&format!(
            "SELECT t.address, t.place_id, t.note_id FROM things t JOIN places p ON p.id = t.place_id LEFT JOIN notes n ON n.id = t.note_id
             WHERE p.kind = ?1 AND ((t.away = ?2 AND t.away_at IS NOT NULL AND t.away_at + ?3 <= ?4) OR (?5 AND t.away = ?6))
               AND (t.note_id IS NULL OR (n.archived <> 0 AND n.archived_at IS {}))
             ORDER BY t.place_id",
            crate::things::kept_at("t")
        ))
        .and_then(|mut st| {
            st.query_map(params![AWAY, TRASH, crate::things::TRASH_DAYS * crate::things::DAY, at, start, GONE], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect()
        })
        .map_err(err)?;
    let mut notes = vec![];
    for (address, place, own) in &due {
        let mut going: Vec<i64> = inside_of(conn, address)?.into_iter().map(|(n, _)| n).collect();
        going.extend(own);
        crate::links::last_seen(conn, address)?;
        for id in going {
            if let Some(t) = crate::things::row(conn, "note_id = ?1", [id])? {
                crate::links::last_seen(conn, &t.address)?;
            }
            crate::pages::drop_of_note(conn, id)?;
            db::delete_note(conn, id)?;
            conn.execute("DELETE FROM things WHERE note_id = ?1", [id]).map_err(err)?;
            notes.push(id);
        }
        conn.execute("DELETE FROM things WHERE place_id = ?1", [place]).map_err(err)?;
        let left = step::notes_on(conn, *place)?;
        conn.execute("UPDATE notes SET board_id = (SELECT t.place_id FROM things t WHERE t.note_id = notes.id) WHERE board_id = ?1", [place]).map_err(err)?;
        conn.execute("DELETE FROM places WHERE id = ?1", [place]).map_err(err)?;
        conn.execute("UPDATE kinds SET place_id = NULL WHERE place_id = ?1", [place]).map_err(err)?;
        for n in left {
            crate::pages::refresh(conn, n)?;
        }
    }
    Ok((due.len(), notes))
}

/// Rows whose thing (or line) is gone dropped, after the things' own repair: never before (an Undo
/// or the Trash may bring it back). A link on a line to what is gone stays: its name shows as plain
/// words. How many.
pub fn repair_rows(conn: &Connection) -> Result<usize> {
    all_or_nothing(conn, || {
        let run = |sql: &str| conn.execute(sql, []).map_err(err);
        // (An address that stands for nothing: its board was deleted there.)
        let nothing = "note_id IS NULL AND place_id IS NULL AND address NOT IN (SELECT address FROM pages)";
        crate::links::last_seen_of(conn, nothing)?;
        let mut n = run(&format!("DELETE FROM things WHERE {nothing}"))?;
        let gone = "NOT IN (SELECT address FROM things)";
        for table in ["details", "results", "thing_marks", "page_links"] {
            n += run(&format!("DELETE FROM {table} WHERE address {gone}"))?;
        }
        // (A detail that names what is gone names nothing: one filled less on its page.)
        let touched: Vec<String> = conn
            .prepare(&format!("SELECT DISTINCT src FROM detail_links WHERE dst {gone} AND src IN (SELECT address FROM things)"))
            .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
            .map_err(err)?;
        n += run(&format!("DELETE FROM detail_links WHERE src {gone} OR dst {gone}"))?;
        for a in touched {
            crate::kinds::count_filled(conn, &a)?;
            conn.execute("UPDATE pages SET krev = krev + 1 WHERE address = ?1", [&a]).map_err(err)?;
        }
        n += run("DELETE FROM line_links WHERE item_id NOT IN (SELECT id FROM items)")?;
        n += run("UPDATE kinds SET place_id = NULL WHERE place_id IS NOT NULL AND place_id NOT IN (SELECT id FROM places)")?;
        Ok(n)
    })
}

#[cfg(test)]
mod tests;
