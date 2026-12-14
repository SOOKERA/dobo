// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The Wall, the second side of every board (and of each space's main board): where its notes,
//! visitors from other boards, words, zones and pictures sit, with the pencil's strokes on its
//! pictures (`wall_items`), and the threads between them (`wall_links`).
//!
//! Shaped to be shared one day, though nothing here reaches the network:
//! - **Ids** are ULIDs, unique on every computer (`ulid`). Notes and places keep their integer ids
//!   for now; a note's row points at its local id.
//! - **Every change is stamped** per field group with a hybrid logical clock (`Hlc`): spot (x, y,
//!   w, h, rotation), z, body (words and style; a thread's kind, label, remind and bend) and gone
//!   (the tombstone). A row's group stamp only ever rises (`stamp_above`). Two copies of a row
//!   merge group by group, the higher stamp winning, one far ahead of this clock held
//!   (`merge_item`, `merge_link`: written and tested, not used yet).
//! - **Deletes are tombstones**, never a row taken out; Undo is a new change with new stamps, never
//!   a rewind.
//!
//! The page sends only the groups it changes (`WallPatch`, `LinkPatch`); the stamps are made here
//! and never sent to it.

use crate::db::{self, Picture, Result, err};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// The Wall's tables (made by `db::add_tables`, in new files and older ones).
///
/// `wall_pinned` (W9 extra round, audit H1): for each note's picture put in from a wall, the wall
/// row it came from (its last put-in), so a picture's pencil strokes, which wait on that row while
/// it is in the note, go with it exactly whichever way it comes out (a take-out's new row, an
/// Undo's or a Redo's old one), onto whichever wall (W9 tie round, audit M1/M2), never guessed by
/// its file. No link to `pictures` (ON DELETE): a picture deleted and brought back with Undo finds
/// its tie again (ids are never given twice), and a tie whose picture is gone goes at the next
/// start (`prune`). This computer's own, as the notes' pictures are: never shared, never stamped.
/// (Its `picture_id INTEGER NOT NULL PRIMARY KEY` is a rowid alias all the same; the NOT NULL is
/// there because db.rs's unique-ids test compares the schema's text and would take a plain
/// `picture_id INTEGER PRIMARY KEY,` for an `id INTEGER PRIMARY KEY,` it rebuilds: keep it. Audit L4.)
const TABLES: &str = "CREATE TABLE IF NOT EXISTS wall_items (
    id TEXT PRIMARY KEY,
    board TEXT NOT NULL,
    kind TEXT NOT NULL,
    note_id INTEGER,
    path TEXT,
    sha256 TEXT,
    px_w INTEGER, px_h INTEGER,
    text TEXT,
    x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
    rotation REAL NOT NULL DEFAULT 0,
    z REAL NOT NULL DEFAULT 0,
    style TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    spot_at TEXT NOT NULL,
    z_at TEXT NOT NULL,
    body_at TEXT NOT NULL,
    deleted_at INTEGER,
    gone_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS wall_items_board ON wall_items(board);
 CREATE UNIQUE INDEX IF NOT EXISTS wall_items_note ON wall_items(board, note_id) WHERE kind = 'note' AND deleted_at IS NULL;
 CREATE INDEX IF NOT EXISTS wall_items_note_id ON wall_items(note_id);
 CREATE TABLE IF NOT EXISTS wall_links (
    id TEXT PRIMARY KEY, board TEXT NOT NULL,
    from_item TEXT NOT NULL, to_item TEXT NOT NULL,
    kind TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '', remind INTEGER NOT NULL DEFAULT 0,
    bend TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL, body_at TEXT NOT NULL,
    deleted_at INTEGER, gone_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS wall_links_board ON wall_links(board);
 CREATE TABLE IF NOT EXISTS wall_pinned (
    picture_id INTEGER NOT NULL PRIMARY KEY,
    wall_id TEXT NOT NULL
 );";

pub fn add_tables(conn: &Connection) -> Result<()> {
    conn.execute_batch(TABLES).map_err(err)
}

// ---- The rows, as the page reads and writes them ----

/// Where a thing sits on its wall, in world px; x, y = its top-left corner. h = 0: its content
/// decides (notes, words).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Spot {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub rotation: f64,
}

/// A row of `wall_items` as the page gets it: every column but the four stamps.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct WallItem {
    pub id: String,
    /// `main:work`, `main:personal` or a board's id as text (as `look_boards`).
    pub board: String,
    /// "note", "picture", "words", "zone" or "ink" (a pencil stroke on a picture: `check_ink`).
    pub kind: String,
    pub note_id: Option<i64>,
    pub path: Option<String>,
    pub sha256: Option<String>,
    pub px_w: Option<i64>,
    pub px_h: Option<i64>,
    pub text: Option<String>,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub rotation: f64,
    pub z: f64,
    /// Parsed from the column; `{}` when it can't be read.
    pub style: Value,
    pub created_at: i64,
    pub deleted_at: Option<i64>,
    /// Pictures only: the ladder sizes already made (thumbs.rs), found when the notes are read,
    /// never stored.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ladder: Option<Vec<u32>>,
}

/// A row of `wall_links` as the page gets it: every column but the two stamps.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct WallLink {
    pub id: String,
    pub board: String,
    pub from_item: String,
    pub to_item: String,
    /// "then" (an arrow between two notes: it wakes the next) or "line".
    pub kind: String,
    pub label: String,
    pub remind: bool,
    pub bend: Value,
    pub created_at: i64,
    pub deleted_at: Option<i64>,
}

#[derive(Deserialize, Default)]
pub struct ItemBody {
    pub text: Option<String>,
    pub style: Value,
}

#[derive(Deserialize)]
pub struct LinkBody {
    pub kind: String,
    pub label: String,
    pub remind: bool,
    pub bend: Value,
}

/// One change to a wall row. A group that is absent is not touched and not stamped. No `id`: a new
/// row (`board`, `kind` and `spot` given, and `note_id` for a note), or a copy of a picture
/// (`copy_of`, `board` and `spot` given).
#[derive(Deserialize, Default)]
pub struct WallPatch {
    pub id: Option<String>,
    pub board: Option<String>,
    pub kind: Option<String>,
    /// On a create: a copy of that live picture row (Alt + drag, phase 2: `copy_item`).
    pub copy_of: Option<String>,
    pub note_id: Option<i64>,
    pub spot: Option<Spot>,
    pub z: Option<f64>,
    pub body: Option<ItemBody>,
    /// true: tombstoned; false: brought back.
    pub gone: Option<bool>,
}

/// One change to a thread. No `id`: a new one (`board`, `from_item`, `to_item` and `body` given).
#[derive(Deserialize, Default)]
pub struct LinkPatch {
    pub id: Option<String>,
    pub board: Option<String>,
    pub from_item: Option<String>,
    pub to_item: Option<String>,
    pub body: Option<LinkBody>,
    pub gone: Option<bool>,
}

/// What `write` answers: the rows it touched, whole and after the change (tombstoned ones too, so
/// Undo has their ids), in the order sent; then the rows a copy of a picture made besides (its
/// strokes: `copy_item`), after all of those.
#[derive(Serialize, Debug)]
pub struct WallSaved {
    pub items: Vec<WallItem>,
    pub links: Vec<WallLink>,
}

/// A wall row's stamps, one per field group (Rust's own: never sent to the page).
#[derive(Clone, Debug, PartialEq)]
pub struct Stamps {
    pub spot: String,
    pub z: String,
    pub body: String,
    pub gone: String,
}

/// A thread's stamps.
#[derive(Clone, Debug, PartialEq)]
pub struct LinkStamps {
    pub body: String,
    pub gone: String,
}

/// A wall row with its stamps (`merge_item`).
#[derive(Clone, Debug, PartialEq)]
pub struct ItemRow {
    pub item: WallItem,
    pub at: Stamps,
}

/// A thread with its stamps (`merge_link`).
#[derive(Clone, Debug, PartialEq)]
pub struct LinkRow {
    pub link: WallLink,
    pub at: LinkStamps,
}

// ---- Ids ----

/// Random bytes from Windows' own generator (the one its cryptography uses). Elsewhere, and should
/// it ever fail, from the standard library's randomly keyed hasher, the time and a counter: still
/// different on each call and each start.
fn random_bytes<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    #[cfg(windows)]
    {
        use windows_sys::Win32::Security::Cryptography::{BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom};
        // SAFETY: `b` is N writable bytes that live through the call; no algorithm handle with
        // BCRYPT_USE_SYSTEM_PREFERRED_RNG.
        let status = unsafe { BCryptGenRandom(std::ptr::null_mut(), b.as_mut_ptr(), N as u32, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
        if status == 0 {
            return b;
        }
    }
    use std::hash::{BuildHasher, Hasher};
    static N_: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    for (i, chunk) in b.chunks_mut(8).enumerate() {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u64(N_.fetch_add(1, std::sync::atomic::Ordering::Relaxed));
        h.write_usize(i);
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        let v = h.finish().to_le_bytes();
        chunk.copy_from_slice(&v[..chunk.len()]);
    }
    b
}

const CROCKFORD: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// A new id: a ULID, 26 letters of Crockford's base 32 (the time in ms on 48 bits, then 80 random
/// bits), so ids made later sort after (by the ms) and two computers never make the same.
pub fn ulid() -> String {
    ulid_at(db::now_ms(), random_bytes::<10>())
}

fn ulid_at(ms: i64, random: [u8; 10]) -> String {
    let mut bytes = [0u8; 16];
    bytes[..6].copy_from_slice(&(ms.max(0) as u64).to_be_bytes()[2..]);
    bytes[6..].copy_from_slice(&random);
    let v = u128::from_be_bytes(bytes);
    (0..26).map(|i| CROCKFORD[((v >> (125 - 5 * i)) & 31) as usize] as char).collect()
}

// ---- Stamps ----

/// A hybrid logical clock: stamps `"{ms:013}.{counter:04x}.{writer:08x}"`, which sort as text, each
/// higher than the one before even when the computer's clock goes back, and than any stamp it was
/// seeded with. The writer is random for each start, so a restored backup or a portable copy never
/// makes a stamp another copy made.
#[derive(Debug)]
pub struct Hlc {
    ms: i64,
    counter: u32,
    writer: u32,
}

/// The highest ms a stamp can hold in its 13 digits: past it, the clock stays there (a 14-digit
/// stamp would sort below every other as text).
const MS_MAX: i64 = 9_999_999_999_999;

/// How far ahead of this computer's clock a stamp may be and still seed it: a day (clocks drift,
/// time zones are set wrong). A stamp further ahead (a backup from a computer whose clock was
/// years out, or a crafted one) is left alone, so it never pins every later stamp to its ms.
pub const DRIFT_MAX: i64 = 24 * 3600 * 1000;

impl Hlc {
    pub fn new(writer: u32) -> Hlc {
        Hlc { ms: 0, counter: 0, writer }
    }

    /// The next stamp at the time `now` (ms). After ffff stamps in one ms, the clock moves on to
    /// the next ms. At `MS_MAX` it stays (never 14 digits).
    pub fn next(&mut self, now: i64) -> String {
        let now = now.min(MS_MAX);
        if now > self.ms {
            self.ms = now;
            self.counter = 0;
        } else if self.counter >= 0xffff {
            if self.ms < MS_MAX {
                self.ms += 1;
                self.counter = 0;
            }
        } else {
            self.counter += 1;
        }
        format!("{:013}.{:04x}.{:08x}", self.ms, self.counter, self.writer)
    }

    /// The stamp for a change of a group that holds `prev`: the clock's `next`, or just above
    /// `prev` (its ms and counter + 1, with this writer) when `prev` is higher, so a row's group
    /// stamp never goes back, even when it is far ahead of this computer's clock (one `seed` left
    /// alone, written while the clock was wrong). The clock itself moves only as `next`; past ffff
    /// it rolls over and at `MS_MAX` it stays, as `next`.
    pub fn above(&mut self, now: i64, prev: &str) -> String {
        let s = self.next(now);
        match parse_stamp(prev) {
            Some((ms, counter)) if (ms, counter) >= (self.ms, self.counter) => {
                let (ms, counter) = if counter < 0xffff {
                    (ms, counter + 1)
                } else if ms < MS_MAX {
                    (ms + 1, 0)
                } else {
                    (ms, counter)
                };
                format!("{:013}.{:04x}.{:08x}", ms, counter, self.writer)
            }
            _ => s,
        }
    }

    /// Never a stamp at or below `stamp` from now on (`now`: this computer's clock). One that
    /// isn't a stamp is left alone, and so is one more than `DRIFT_MAX` ahead of `now`.
    pub fn seed(&mut self, stamp: &str, now: i64) {
        let Some((ms, counter)) = parse_stamp(stamp) else { return };
        if ms > now.saturating_add(DRIFT_MAX) {
            eprintln!("A wall stamp far ahead of this computer's clock was left alone: {stamp}");
            return;
        }
        if (ms, counter) > (self.ms, self.counter) {
            self.ms = ms;
            self.counter = counter;
        }
    }
}

/// A stamp's ms and counter.
fn parse_stamp(s: &str) -> Option<(i64, u32)> {
    let mut parts = s.split('.');
    let (ms, counter, writer) = (parts.next()?, parts.next()?, parts.next()?);
    let hex = |p: &str, n: usize| p.len() == n && p.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    (parts.next().is_none() && ms.len() == 13 && ms.bytes().all(|b| b.is_ascii_digit()) && hex(counter, 4) && hex(writer, 8))
        .then(|| Some((ms.parse().ok()?, u32::from_str_radix(counter, 16).ok()?)))
        .flatten()
}

/// The clock of this start.
static CLOCK: std::sync::Mutex<Option<Hlc>> = std::sync::Mutex::new(None);

fn with_clock<T>(f: impl FnOnce(&mut Hlc) -> T) -> T {
    let mut c = CLOCK.lock().unwrap_or_else(|e| e.into_inner());
    f(c.get_or_insert_with(|| Hlc::new(u32::from_le_bytes(random_bytes::<4>()))))
}

/// A fresh stamp, higher than any made or seen so far.
pub fn stamp() -> String {
    with_clock(|h| h.next(db::now_ms()))
}

/// A fresh stamp for a group that holds `prev` (`Hlc::above`): above it too, always.
pub fn stamp_above(prev: &str) -> String {
    with_clock(|h| h.above(db::now_ms(), prev))
}

/// Whether a stamp is more than `DRIFT_MAX` ahead of `now` (one that isn't a stamp: no).
#[cfg_attr(not(test), allow(dead_code))]
fn far_ahead(stamp: &str, now: i64) -> bool {
    parse_stamp(stamp).is_some_and(|(ms, _)| ms > now.saturating_add(DRIFT_MAX))
}

/// A stamp as stored, read as SQLite's GLOB sees it (`seed_from`): one written otherwise (a
/// crafted backup) never seeds the clock.
fn stamp_glob() -> String {
    format!("{}.{}.{}", "[0-9]".repeat(13), "[0-9a-f]".repeat(4), "[0-9a-f]".repeat(8))
}

/// The highest stamp in the Wall's tables at most `DRIFT_MAX` ahead of `now` (None: none, or no
/// tables). One further ahead is said and left out (`Hlc::seed`).
fn highest_stamp(conn: &Connection, now: i64) -> Result<Option<String>> {
    let has: bool = conn
        .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'wall_items')", [], |r| r.get(0))
        .map_err(err)?;
    if !has {
        return Ok(None);
    }
    let cols = [("wall_items", "spot_at"), ("wall_items", "z_at"), ("wall_items", "body_at"), ("wall_items", "gone_at"), ("wall_links", "body_at"), ("wall_links", "gone_at")];
    // (Every stamp of an ms at most `now + DRIFT_MAX` sorts below the next ms's digits. Within a
    // day of `MS_MAX`, every stamp counts: ":" sorts above every digit, never a 14-digit bound.)
    let limit = now.saturating_add(DRIFT_MAX).saturating_add(1);
    let below = if limit > MS_MAX { ":".to_string() } else { format!("{limit:013}") };
    let sql = cols.iter().map(|(t, c)| format!("SELECT MAX({c}) AS s FROM {t} WHERE {c} GLOB ?1 AND {c} < ?2")).collect::<Vec<_>>().join(" UNION ALL ");
    let ahead = cols.iter().map(|(t, c)| format!("SELECT 1 FROM {t} WHERE {c} GLOB ?1 AND {c} >= ?2")).collect::<Vec<_>>().join(" UNION ALL ");
    let far: bool = conn.query_row(&format!("SELECT EXISTS({ahead})"), params![stamp_glob(), below], |r| r.get(0)).map_err(err)?;
    if far {
        eprintln!("The walls hold stamps far ahead of this computer's clock: left out of its seed.");
    }
    conn.query_row(&format!("SELECT MAX(s) FROM ({sql})"), params![stamp_glob(), below], |r| r.get(0)).map_err(err)
}

/// `clock` seeded from the tables' highest stamp (never one far ahead of this computer's clock).
fn seed_from(conn: &Connection, clock: &mut Hlc) -> Result<()> {
    let now = db::now_ms();
    if let Some(s) = highest_stamp(conn, now)? {
        clock.seed(&s, now);
    }
    Ok(())
}

/// The clock seeded from `conn`'s tables: at each start (db.rs `migrate`), and after a restore
/// (backup.rs: a backup from another computer may hold higher stamps).
pub fn seed(conn: &Connection) -> Result<()> {
    with_clock(|h| seed_from(conn, h))
}

// ---- Reading ----

const ITEM_COLS: &str = "id, board, kind, note_id, path, sha256, px_w, px_h, text, x, y, w, h, rotation, z, style, created_at, deleted_at, spot_at, z_at, body_at, gone_at";
const LINK_COLS: &str = "id, board, from_item, to_item, kind, label, remind, bend, created_at, deleted_at, body_at, gone_at";

/// A JSON object column (`{}` when it isn't one).
fn object_of(s: &str) -> Value {
    serde_json::from_str::<Value>(s).ok().filter(Value::is_object).unwrap_or_else(|| json!({}))
}

fn item_from_row(r: &rusqlite::Row) -> rusqlite::Result<ItemRow> {
    Ok(ItemRow {
        item: WallItem {
            id: r.get(0)?,
            board: r.get(1)?,
            kind: r.get(2)?,
            note_id: r.get(3)?,
            path: r.get(4)?,
            sha256: r.get(5)?,
            px_w: r.get(6)?,
            px_h: r.get(7)?,
            text: r.get(8)?,
            x: r.get(9)?,
            y: r.get(10)?,
            w: r.get(11)?,
            h: r.get(12)?,
            rotation: r.get(13)?,
            z: r.get(14)?,
            style: object_of(&r.get::<_, String>(15)?),
            created_at: r.get(16)?,
            deleted_at: r.get(17)?,
            ladder: None,
        },
        at: Stamps { spot: r.get(18)?, z: r.get(19)?, body: r.get(20)?, gone: r.get(21)? },
    })
}

fn link_from_row(r: &rusqlite::Row) -> rusqlite::Result<LinkRow> {
    Ok(LinkRow {
        link: WallLink {
            id: r.get(0)?,
            board: r.get(1)?,
            from_item: r.get(2)?,
            to_item: r.get(3)?,
            kind: r.get(4)?,
            label: r.get(5)?,
            remind: r.get::<_, i64>(6)? != 0,
            bend: object_of(&r.get::<_, String>(7)?),
            created_at: r.get(8)?,
            deleted_at: r.get(9)?,
        },
        at: LinkStamps { body: r.get(10)?, gone: r.get(11)? },
    })
}

pub fn get_row(conn: &Connection, id: &str) -> Result<Option<ItemRow>> {
    conn.query_row(&format!("SELECT {ITEM_COLS} FROM wall_items WHERE id = ?1"), [id], item_from_row).optional().map_err(err)
}

pub fn get_link_row(conn: &Connection, id: &str) -> Result<Option<LinkRow>> {
    conn.query_row(&format!("SELECT {LINK_COLS} FROM wall_links WHERE id = ?1"), [id], link_from_row).optional().map_err(err)
}

fn item(conn: &Connection, id: &str) -> Result<WallItem> {
    get_row(conn, id)?.map(|r| r.item).ok_or_else(gone_row)
}

fn link(conn: &Connection, id: &str) -> Result<WallLink> {
    get_link_row(conn, id)?.map(|r| r.link).ok_or_else(gone_row)
}

/// Every live row and thread (`db::load_all`), each wall's in its order.
pub fn live(conn: &Connection) -> Result<(Vec<WallItem>, Vec<WallLink>)> {
    let items = conn
        .prepare(&format!("SELECT {ITEM_COLS} FROM wall_items WHERE deleted_at IS NULL ORDER BY board, z, id"))
        .and_then(|mut st| st.query_map([], |r| item_from_row(r).map(|x| x.item))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?;
    let links = conn
        .prepare(&format!("SELECT {LINK_COLS} FROM wall_links WHERE deleted_at IS NULL ORDER BY board, created_at, id"))
        .and_then(|mut st| st.query_map([], |r| link_from_row(r).map(|x| x.link))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?;
    Ok((items, links))
}

/// The picture files the live wall rows use (lib.rs `used_files`). A file without the Wall's
/// tables (notes put aside by Dobo 1.4) uses none; any other read that fails is an error, never
/// "none" (the clean-up would take it for "no picture is used"), and so is an empty answer while
/// there are such rows.
pub fn live_picture_paths(conn: &Connection) -> Result<Vec<String>> {
    let has: bool = conn
        .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'wall_items')", [], |r| r.get(0))
        .map_err(err)?;
    if !has {
        return Ok(vec![]);
    }
    const LIVE: &str = "FROM wall_items WHERE kind = 'picture' AND deleted_at IS NULL AND path IS NOT NULL";
    let paths = conn
        .prepare(&format!("SELECT path {LIVE}"))
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?;
    let count: i64 = conn.query_row(&format!("SELECT COUNT(*) {LIVE}"), [], |r| r.get(0)).map_err(err)?;
    if paths.is_empty() && count > 0 {
        return Err("the wall pictures couldn’t be listed".into());
    }
    Ok(paths)
}

// ---- Refusals (said by the page as they are) ----

fn refused() -> String {
    tr!("That change to the wall couldn’t be made.", "Ce changement du mur n’a pas pu être fait.")
}

fn gone_row() -> String {
    tr!("That isn’t on the wall any more.", "Ce n’est plus sur le mur.")
}

fn gone_board() -> String {
    tr!("That board isn’t there any more.", "Ce tableau n’existe plus.")
}

fn gone_note() -> String {
    tr!("That note isn’t there any more.", "Cette note n’existe plus.")
}

fn odd_thread() -> String {
    tr!("That thread can’t join those two.", "Ce fil ne peut pas relier ces deux-là.")
}

fn gone_picture() -> String {
    tr!("That picture isn’t there any more.", "Cette image n’existe plus.")
}

// ---- Writing ----

/// The board a key names: a space's main board, or a board (`places`) that is there.
fn board_ok(conn: &Connection, board: &str) -> Result<bool> {
    if board == "main:work" || board == "main:personal" {
        return Ok(true);
    }
    let Some(id) = place_id(board) else { return Ok(false) };
    conn.query_row("SELECT EXISTS(SELECT 1 FROM places WHERE id = ?1 AND kind = 'board')", [id], |r| r.get(0)).map_err(err)
}

/// A board's id from its key (None: a main board, or a key that isn't one).
fn place_id(board: &str) -> Option<i64> {
    (!board.is_empty() && board.len() <= 18 && board.bytes().all(|b| b.is_ascii_digit())).then(|| board.parse().ok()).flatten()
}

/// The farthest a thing may sit from a wall's origin, and the biggest it may be, in world px (a
/// wall a hundred thousand screens wide): beyond it, a slip of the drag maths or a crafted
/// backup, never a thing anyone placed. Keeps the page's culling grid small (wallGeo.ts).
pub const WORLD_MAX: f64 = 1e7;

/// A position or a size the Wall takes: finite, within `WORLD_MAX`.
fn in_world(v: f64) -> bool {
    v.is_finite() && v.abs() <= WORLD_MAX
}

fn check_spot(s: &Spot) -> Result<()> {
    let ok = [s.x, s.y, s.w, s.h].into_iter().all(in_world) && s.rotation.is_finite() && s.w >= 0.0 && s.h >= 0.0;
    if ok { Ok(()) } else { Err(refused()) }
}

fn check_object(v: &Value) -> Result<String> {
    if v.is_object() { Ok(v.to_string()) } else { Err(refused()) }
}

/// The z above every row of the wall `board`.
fn top_z(conn: &Connection, board: &str) -> Result<f64> {
    conn.query_row("SELECT COALESCE(MAX(z) + 1, 0) FROM wall_items WHERE board = ?1", [board], |r| r.get(0)).map_err(err)
}

/// The live row of the note `note_id` on the wall `board`, when it has one.
fn live_note_row(conn: &Connection, board: &str, note_id: i64) -> Result<Option<String>> {
    conn.query_row("SELECT id FROM wall_items WHERE board = ?1 AND note_id = ?2 AND kind = 'note' AND deleted_at IS NULL", params![board, note_id], |r| r.get(0))
        .optional()
        .map_err(err)
}

fn note_exists(conn: &Connection, note_id: i64) -> Result<bool> {
    conn.query_row("SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)", [note_id], |r| r.get(0)).map_err(err)
}

/// A new row, every group stamped.
struct NewRow<'a> {
    board: &'a str,
    kind: &'a str,
    note_id: Option<i64>,
    path: Option<&'a str>,
    sha256: Option<&'a str>,
    px: Option<(u32, u32)>,
    text: Option<&'a str>,
    style: String,
    spot: Spot,
    z: f64,
}

/// Every way a row is made comes here (a create, a picture brought in or taken out of its note):
/// never one whose box or z the checks would refuse, its box as stored (a picture centred on the
/// spot asked can reach past the world's edge).
fn insert(conn: &Connection, r: NewRow) -> Result<String> {
    check_spot(&r.spot)?;
    if !r.z.is_finite() {
        return Err(refused());
    }
    let id = ulid();
    let (spot_at, z_at, body_at, gone_at) = (stamp(), stamp(), stamp(), stamp());
    conn.execute(
        "INSERT INTO wall_items (id, board, kind, note_id, path, sha256, px_w, px_h, text, x, y, w, h, rotation, z, style, created_at,
            spot_at, z_at, body_at, deleted_at, gone_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, NULL, ?21)",
        params![
            id,
            r.board,
            r.kind,
            r.note_id,
            r.path,
            r.sha256,
            r.px.map(|p| p.0),
            r.px.map(|p| p.1),
            r.text,
            r.spot.x,
            r.spot.y,
            r.spot.w,
            r.spot.h,
            r.spot.rotation,
            r.z,
            r.style,
            db::now_ms(),
            spot_at,
            z_at,
            body_at,
            gone_at
        ],
    )
    .map_err(err)?;
    Ok(id)
}

/// A row tombstoned (`gone`: true) or brought back, its gone group stamped.
fn set_gone(conn: &Connection, id: &str, gone: bool) -> Result<()> {
    gone_in(conn, "wall_items", id, gone)
}

/// `set_gone` in `table` (rows or threads).
fn gone_in(conn: &Connection, table: &str, id: &str, gone: bool) -> Result<()> {
    let deleted = gone.then(db::now_ms);
    let prev: Option<String> = conn.query_row(&format!("SELECT gone_at FROM {table} WHERE id = ?1"), [id], |r| r.get(0)).optional().map_err(err)?;
    let at = prev.as_deref().map_or_else(stamp, stamp_above);
    // (Tombstoned again: it keeps the time it first went.)
    conn.execute(&format!("UPDATE {table} SET deleted_at = CASE WHEN ?2 IS NULL THEN NULL ELSE COALESCE(deleted_at, ?2) END, gone_at = ?3 WHERE id = ?1"), params![id, deleted, at])
        .map_err(err)?;
    Ok(())
}

/// The page's changes to the walls, all or nothing: rows first, then threads, each in the order
/// sent. Answers the rows touched, whole and after the change, in that order.
pub fn write(conn: &Connection, items: &[WallPatch], links: &[LinkPatch]) -> Result<WallSaved> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let mut saved = WallSaved { items: Vec::with_capacity(items.len()), links: Vec::with_capacity(links.len()) };
    // (A picture's copy brings its strokes: answered after the rows sent, so each of those keeps
    // its place in the answer.)
    let mut besides = Vec::new();
    for p in items {
        saved.items.push(match (&p.id, &p.copy_of) {
            (None, Some(from)) => {
                let (row, strokes) = copy_item(conn, p, from)?;
                besides.extend(strokes);
                row
            }
            (None, None) => create_item(conn, p)?,
            (Some(id), _) => change_item(conn, id, p)?,
        });
    }
    saved.items.extend(besides);
    for p in links {
        saved.links.push(match &p.id {
            None => create_link(conn, p)?,
            Some(id) => change_link(conn, id, p)?,
        });
    }
    tx.commit().map_err(err)?;
    Ok(saved)
}

/// A new row. A note's is made once per wall: asked again (a second click, `open()` twice), the
/// live one is answered as it is; a note put back on a wall it was on comes back where it was (its
/// newest tombstoned row, same id, old spot); else a new row at the spot asked.
fn create_item(conn: &Connection, p: &WallPatch) -> Result<WallItem> {
    let board = p.board.as_deref().ok_or_else(refused)?;
    let kind = p.kind.as_deref().ok_or_else(refused)?;
    if !["note", "words", "zone", "ink"].contains(&kind) {
        return Err(refused());
    }
    let spot = p.spot.ok_or_else(refused)?;
    check_spot(&spot)?;
    if !board_ok(conn, board)? {
        return Err(gone_board());
    }
    let note_id = if kind == "note" {
        let note_id = p.note_id.ok_or_else(refused)?;
        if !note_exists(conn, note_id)? {
            return Err(gone_note());
        }
        if let Some(id) = live_note_row(conn, board, note_id)? {
            return item(conn, &id);
        }
        let old: Option<String> = conn
            .query_row(
                "SELECT id FROM wall_items WHERE board = ?1 AND note_id = ?2 AND kind = 'note' AND deleted_at IS NOT NULL ORDER BY gone_at DESC, id LIMIT 1",
                params![board, note_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(err)?;
        if let Some(id) = old {
            set_gone(conn, &id, false)?;
            return item(conn, &id);
        }
        Some(note_id)
    } else {
        None
    };
    let (text, style) = match &p.body {
        Some(b) => (b.text.as_deref(), check_object(&b.style)?),
        None => (None, "{}".to_string()),
    };
    // (A stroke: its points and colour, on a live picture of its own wall.)
    if kind == "ink" {
        check_ink(conn, board, &p.body.as_ref().ok_or_else(refused)?.style)?;
    }
    let z = match p.z {
        Some(z) if z.is_finite() => z,
        Some(_) => return Err(refused()),
        None => top_z(conn, board)?,
    };
    let id = insert(conn, NewRow { board, kind, note_id, path: None, sha256: None, px: None, text, style, spot, z })?;
    item(conn, &id)
}

/// The most points a pencil stroke keeps (the page simplifies it to this as it is drawn:
/// wallStyle.ts `INK_POINTS_MAX`).
pub const INK_POINTS_MAX: usize = 2000;

/// A pencil stroke's style (W9), as the page writes it: `on`, the picture it is drawn on (a live
/// picture row of the same wall); `points`, x, y pairs in that picture's own 0–1 frame (before its
/// crop, flips and turn), one point at least, `INK_POINTS_MAX` at most, every one finite; `colour`,
/// a short name (a note colour's, or "ink"); `size`, when there, its width as a part of the
/// picture's width (above 0, at most 1). Other keys (a newer Dobo's) are kept as they are.
fn check_ink(conn: &Connection, board: &str, style: &Value) -> Result<()> {
    let on = style.get("on").and_then(Value::as_str).ok_or_else(refused)?;
    let points = style.get("points").and_then(Value::as_array).ok_or_else(refused)?;
    let colour = style.get("colour").and_then(Value::as_str).ok_or_else(refused)?;
    let finite = |v: &Value| v.as_f64().is_some_and(f64::is_finite);
    if points.len() < 2 || points.len() % 2 != 0 || points.len() > INK_POINTS_MAX * 2 || !points.iter().all(finite) {
        return Err(refused());
    }
    if colour.is_empty() || colour.len() > 32 {
        return Err(refused());
    }
    if let Some(size) = style.get("size")
        && !size.as_f64().is_some_and(|s| s.is_finite() && s > 0.0 && s <= 1.0)
    {
        return Err(refused());
    }
    let pic = get_row(conn, on)?.map(|r| r.item);
    match pic {
        Some(r) if r.kind == "picture" && r.deleted_at.is_none() && r.board == board => Ok(()),
        _ => Err(gone_picture()),
    }
}

/// A stroke's `on` as SQLite reads it from its style (NULL: a style that can't be read, or no
/// picture named), so a stroke's points are never deserialized in Rust just to find its picture
/// (W9 fix round, audit L9). SQLite still parses the whole style text each time it reads it: read
/// it once per stroke in a query, never once per other row (extra round, audit M1). (CASE, never AND: SQLite may test an AND's sides in either order, and `json_type` on
/// a style that isn't JSON is an error.)
const INK_ON: &str = "CASE WHEN json_valid(style) THEN CASE WHEN json_type(style, '$.on') = 'text' THEN json_extract(style, '$.on') END END";

/// The live strokes drawn on the picture `id` (its own wall's), lowest first.
fn strokes_on(conn: &Connection, id: &str, board: &str) -> Result<Vec<WallItem>> {
    conn.prepare(&format!("SELECT {ITEM_COLS} FROM wall_items WHERE kind = 'ink' AND deleted_at IS NULL AND board = ?1 AND {INK_ON} = ?2 ORDER BY z, id"))
        .and_then(|mut st| st.query_map([board, id], |r| item_from_row(r).map(|x| x.item))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)
}

/// A picture's live strokes put on another row of that picture (`to`), on whichever wall that row
/// is, each a body change, stamped: a picture taken out of its note gets back the strokes it had
/// (`unpin`). Each keeps its id (every older "Stroke drawn" or "Strokes erased" step still names
/// it), its spot and its z; its `on` becomes `to` and its `board` `to`'s board. A stroke's board is
/// the one field "never changed after creation" that does change: only here, only with its `on`,
/// so it is part of its body group (BUILD-BRIEF, data model; `merge_item`). W9 tie round, audit
/// M1/M2. The strokes moved, lowest first.
fn move_strokes(conn: &Connection, from: &str, to: &str) -> Result<Vec<WallItem>> {
    let (Some(src), Some(dst)) = (get_row(conn, from)?, get_row(conn, to)?) else {
        return Ok(vec![]);
    };
    let mut moved = Vec::new();
    for s in strokes_on(conn, from, &src.item.board)? {
        let ItemRow { at, .. } = get_row(conn, &s.id)?.ok_or_else(gone_row)?;
        let mut style = s.style.clone();
        style["on"] = Value::String(to.to_string());
        conn.execute(
            "UPDATE wall_items SET style = ?2, board = ?3, body_at = ?4 WHERE id = ?1",
            params![s.id, style.to_string(), dst.item.board, stamp_above(&at.body)],
        )
        .map_err(err)?;
        moved.push(item(conn, &s.id)?);
    }
    Ok(moved)
}

/// A copy of a picture (Alt + drag, phase 2): a new row of the same file, never a copy of the
/// file (the clean-up keeps a file any live row uses), with its name, its size and, without a body
/// sent, its look; at the spot asked on `board`, above every row there unless a z is sent. Only a
/// live picture is copied this way (words and zones are made again from their body). Its live
/// strokes (W9) are copied onto it, in their order, above the rest: a copy of what is seen. The
/// copy, then the strokes made.
fn copy_item(conn: &Connection, p: &WallPatch, from: &str) -> Result<(WallItem, Vec<WallItem>)> {
    let board = p.board.as_deref().ok_or_else(refused)?;
    let spot = p.spot.ok_or_else(refused)?;
    check_spot(&spot)?;
    let src = get_row(conn, from)?.map(|r| r.item).filter(|r| r.kind == "picture" && r.deleted_at.is_none()).ok_or_else(gone_row)?;
    if !board_ok(conn, board)? {
        return Err(gone_board());
    }
    let (text, style) = match &p.body {
        Some(b) => (b.text.clone(), check_object(&b.style)?),
        None => (src.text.clone(), check_object(&src.style)?),
    };
    let z = match p.z {
        Some(z) if z.is_finite() => z,
        Some(_) => return Err(refused()),
        None => top_z(conn, board)?,
    };
    let px = match (src.px_w.and_then(|w| u32::try_from(w).ok()), src.px_h.and_then(|h| u32::try_from(h).ok())) {
        (Some(w), Some(h)) => Some((w, h)),
        _ => None,
    };
    let id = insert(
        conn,
        NewRow { board, kind: "picture", note_id: None, path: src.path.as_deref(), sha256: src.sha256.as_deref(), px, text: text.as_deref(), style, spot, z },
    )?;
    let mut strokes = Vec::new();
    for s in strokes_on(conn, from, &src.board)? {
        let mut style = s.style.clone();
        style["on"] = Value::String(id.clone());
        let spot = Spot { x: s.x, y: s.y, w: s.w, h: s.h, rotation: s.rotation };
        let z = top_z(conn, board)?;
        let made = insert(conn, NewRow { board, kind: "ink", note_id: None, path: None, sha256: None, px: None, text: s.text.as_deref(), style: style.to_string(), spot, z })?;
        strokes.push(item(conn, &made)?);
    }
    Ok((item(conn, &id)?, strokes))
}

/// Only the groups sent are written and stamped (`board`, `kind` and `note_id` never change). A
/// note's row brought back while another live row holds that note on that wall: the live one is
/// kept and answered in its place, nothing else written.
fn change_item(conn: &Connection, id: &str, p: &WallPatch) -> Result<WallItem> {
    let ItemRow { item: row, at } = get_row(conn, id)?.ok_or_else(gone_row)?;
    if p.gone == Some(false)
        && row.deleted_at.is_some()
        && row.kind == "note"
        && let Some(note_id) = row.note_id
        && let Some(live) = live_note_row(conn, &row.board, note_id)?
    {
        return item(conn, &live);
    }
    if let Some(s) = p.spot {
        check_spot(&s)?;
        conn.execute(
            "UPDATE wall_items SET x = ?2, y = ?3, w = ?4, h = ?5, rotation = ?6, spot_at = ?7 WHERE id = ?1",
            params![id, s.x, s.y, s.w, s.h, s.rotation, stamp_above(&at.spot)],
        )
        .map_err(err)?;
    }
    if let Some(z) = p.z {
        if !z.is_finite() {
            return Err(refused());
        }
        conn.execute("UPDATE wall_items SET z = ?2, z_at = ?3 WHERE id = ?1", params![id, z, stamp_above(&at.z)]).map_err(err)?;
    }
    if let Some(b) = &p.body {
        let style = check_object(&b.style)?;
        if row.kind == "ink" {
            check_ink(conn, &row.board, &b.style)?;
        }
        conn.execute("UPDATE wall_items SET text = ?2, style = ?3, body_at = ?4 WHERE id = ?1", params![id, b.text, style, stamp_above(&at.body)]).map_err(err)?;
    }
    if let Some(gone) = p.gone {
        set_gone(conn, id, gone)?;
    }
    item(conn, id)
}

/// A thread's body checked: its kind, a "then" between two notes only, its bend an object.
fn check_link_body(b: &LinkBody, from: &WallItem, to: &WallItem) -> Result<String> {
    if !["then", "line"].contains(&b.kind.as_str()) {
        return Err(refused());
    }
    if b.kind == "then" && !(from.kind == "note" && to.kind == "note") {
        return Err(odd_thread());
    }
    // (A stroke is part of its picture: a thread goes to the picture.)
    if from.kind == "ink" || to.kind == "ink" {
        return Err(odd_thread());
    }
    check_object(&b.bend)
}

/// A new thread, between two rows of its own wall.
fn create_link(conn: &Connection, p: &LinkPatch) -> Result<WallLink> {
    let (Some(board), Some(from), Some(to), Some(body)) = (&p.board, &p.from_item, &p.to_item, &p.body) else { return Err(refused()) };
    if from == to {
        return Err(odd_thread());
    }
    let from = get_row(conn, from)?.ok_or_else(gone_row)?.item;
    let to = get_row(conn, to)?.ok_or_else(gone_row)?.item;
    if &from.board != board || &to.board != board {
        return Err(odd_thread());
    }
    let bend = check_link_body(body, &from, &to)?;
    let id = ulid();
    conn.execute(
        "INSERT INTO wall_links (id, board, from_item, to_item, kind, label, remind, bend, created_at, body_at, deleted_at, gone_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NULL, ?11)",
        params![id, board, from.id, to.id, body.kind, body.label, body.remind as i64, bend, db::now_ms(), stamp(), stamp()],
    )
    .map_err(err)?;
    link(conn, &id)
}

/// Only the groups sent (`board` and its ends never change). A thread stays when an end goes: the
/// page hides it, so Undo brings it back with that end.
fn change_link(conn: &Connection, id: &str, p: &LinkPatch) -> Result<WallLink> {
    let LinkRow { link: row, at } = get_link_row(conn, id)?.ok_or_else(gone_row)?;
    if let Some(b) = &p.body {
        let end = |id: &str| -> Result<WallItem> { get_row(conn, id)?.map(|r| r.item).ok_or_else(gone_row) };
        let bend = check_link_body(b, &end(&row.from_item)?, &end(&row.to_item)?)?;
        conn.execute(
            "UPDATE wall_links SET kind = ?2, label = ?3, remind = ?4, bend = ?5, body_at = ?6 WHERE id = ?1",
            params![id, b.kind, b.label, b.remind as i64, bend, stamp_above(&at.body)],
        )
        .map_err(err)?;
    }
    if let Some(gone) = p.gone {
        gone_in(conn, "wall_links", id, gone)?;
    }
    link(conn, id)
}

// ---- Pictures ----

/// The biggest a picture comes onto a wall, its long side in world px (its natural size when
/// smaller).
pub const PICTURE_LONG: f64 = 480.0;

/// A picture file read before the notes are held (the hash and size of a 40 MB file take a
/// moment): where it is, the SHA-256 of its bytes (to share pictures by their content one day),
/// its size upright (None: not a picture this can read; it shows as a plain tile).
pub struct Imported {
    pub path: String,
    pub sha256: Option<String>,
    pub px: Option<(u32, u32)>,
}

impl Imported {
    pub fn of_bytes(path: &str, bytes: &[u8]) -> Imported {
        use sha2::Digest;
        let sha = sha2::Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect();
        Imported { path: path.to_string(), sha256: Some(sha), px: crate::thumbs::upright_size(std::io::Cursor::new(bytes)) }
    }

    /// The file at `path` (one that can't be read now: no hash, no size).
    pub fn of_file(path: &str) -> Imported {
        match std::fs::read(path) {
            Ok(bytes) => Imported::of_bytes(path, &bytes),
            Err(_) => Imported { path: path.to_string(), sha256: None, px: None },
        }
    }
}

/// A picture's size on the wall when it comes in: its natural size, its long side at most
/// `PICTURE_LONG`. One that can't be read: a plain tile of 320 × 240.
pub fn import_size(px: Option<(u32, u32)>) -> (f64, f64) {
    match px {
        Some((w, h)) if w > 0 && h > 0 => {
            let scale = (PICTURE_LONG / f64::from(w.max(h))).min(1.0);
            (f64::from(w) * scale, f64::from(h) * scale)
        }
        _ => (320.0, 240.0),
    }
}

/// Whether two paths name the same file (another letter case, slashes the other way).
fn same_file(a: &str, b: &str) -> bool {
    file_key(a) == file_key(b)
}

/// A path as `same_file` compares it.
fn file_key(s: &str) -> String {
    s.replace('/', "\\").to_lowercase()
}

/// Where a picture put on a wall came from, as its plain tile names it when it can't be shown
/// (W2b fix round, audit L9: never Dobo's own copy's name).
pub enum Came<'a> {
    /// A file of this computer (dropped, picked): its own name, kept in the row's `text`.
    File(&'a str),
    /// Pasted: no name; `{"pasted": true}` in its style.
    Pasted,
}

/// A picture just copied into the pictures folder (`file`), put on the wall `board` centred on
/// `x`, `y`, above everything there (no name: the tests').
#[cfg(test)]
pub fn add_picture(conn: &Connection, board: &str, x: f64, y: f64, file: &Imported) -> Result<WallItem> {
    add_picture_as(conn, board, x, y, file, Came::File(""))
}

/// `add_picture`, saying where it `came` from: a file's own name kept in its `text`, a pasted one
/// marked in its style.
pub fn add_picture_as(conn: &Connection, board: &str, x: f64, y: f64, file: &Imported, came: Came) -> Result<WallItem> {
    if !in_world(x) || !in_world(y) {
        return Err(refused());
    }
    if !board_ok(conn, board)? {
        return Err(gone_board());
    }
    let (w, h) = import_size(file.px);
    let spot = Spot { x: x - w / 2.0, y: y - h / 2.0, w, h, rotation: 0.0 };
    let z = top_z(conn, board)?;
    let (text, style) = match came {
        Came::File(name) => (Some(name).filter(|n| !n.trim().is_empty()), "{}"),
        Came::Pasted => (None, r#"{"pasted":true}"#),
    };
    let id = insert(
        conn,
        NewRow { board, kind: "picture", note_id: None, path: Some(&file.path), sha256: file.sha256.as_deref(), px: file.px, text, style: style.into(), spot, z },
    )?;
    item(conn, &id)
}

/// Put in the note: the wall's picture `wall_id` becomes one of the note's pictures, the same
/// file, never a copy. Without `picture`, a new one (last of the note's); with it (Undo of a take
/// out, Redo of a put in), that exact row back (id, order, line). The wall row is tombstoned. One
/// transaction.
pub fn pin(conn: &Connection, wall_id: &str, note_id: i64, picture: Option<&Picture>) -> Result<Picture> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let row = get_row(conn, wall_id)?.map(|r| r.item).filter(|r| r.kind == "picture" && r.deleted_at.is_none()).ok_or_else(gone_row)?;
    let path = row.path.ok_or_else(gone_row)?;
    if !note_exists(conn, note_id)? {
        return Err(gone_note());
    }
    let p = match picture {
        None => db::add_picture(conn, note_id, None, &path)?,
        Some(p) => {
            if !same_file(&p.path, &path) || p.note_id != note_id {
                return Err(refused());
            }
            // Its line deleted since (and that kept): the note's own picture, as a line put
            // away leaves its pictures (`db::release_picture`).
            let mut p = p.clone();
            if let Some(line) = p.item_id {
                let there: bool = conn
                    .query_row("SELECT EXISTS(SELECT 1 FROM items WHERE id = ?1 AND note_id = ?2)", params![line, note_id], |r| r.get(0))
                    .map_err(err)?;
                if !there {
                    p.item_id = None;
                }
            }
            db::restore_rows(conn, &[], &[], std::slice::from_ref(&p))?;
            db::get_picture(conn, p.id)?
        }
    };
    set_gone(conn, wall_id, true)?;
    // (The row its strokes wait on while it is in the note: audit H1.)
    conn.execute("INSERT OR REPLACE INTO wall_pinned (picture_id, wall_id) VALUES (?1, ?2)", params![p.id, wall_id]).map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(p)
}

/// Taken out of the note: the note's picture `picture_id` leaves it for the wall `board`, the same
/// file. Without `wall_id`, a new row centred on `x`, `y`, `w` wide (`file`: the picture read
/// before the notes were held); with it (Undo of a put in, Redo of a take out), that row back at
/// its own spot. One transaction.
///
/// A picture put in a note keeps its strokes (W9) for when it comes back: they stay live on the
/// row it was put in from, tombstoned (`pin` leaves them and ties the note's picture to that row:
/// `wall_pinned`; `prune` keeps them while the tie or a note holds them). Whichever row it comes
/// out as, a take-out's new one or an Undo's or a Redo's old one, on whichever wall, the strokes
/// waiting on that tied row move onto it, their board with them (W9 fix round, audit M4; extra
/// round, audit H1: an Undo of the take-out, then of the put-in, used to leave them on the
/// take-out's row; tie round, audit M1/M2: taken out onto another wall, they stayed behind and
/// were pruned at the next start). A picture put in before ties were kept takes, as a new row,
/// those of the likeliest row of that wall (`went_with_strokes`). With `wall_id`, that row must be
/// a picture of `board` (audit L1). Answers the wall's row, then the strokes moved onto it.
#[allow(clippy::too_many_arguments)]
pub fn unpin(conn: &Connection, picture_id: i64, board: &str, x: f64, y: f64, w: f64, wall_id: Option<&str>, file: Option<&Imported>) -> Result<WallSaved> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let pic = db::get_picture(conn, picture_id).map_err(|_| gone_picture())?;
    let id = match wall_id {
        Some(id) => {
            let row = get_row(conn, id)?.map(|r| r.item).filter(|r| r.kind == "picture").ok_or_else(gone_row)?;
            if row.board != board || !row.path.as_deref().is_some_and(|p| same_file(p, &pic.path)) {
                return Err(refused());
            }
            set_gone(conn, id, false)?;
            id.to_string()
        }
        None => {
            // (Read before the notes were held: still that picture's file.)
            let file = file.filter(|f| same_file(&f.path, &pic.path)).ok_or_else(refused)?;
            if ![x, y, w].into_iter().all(in_world) || w <= 0.0 {
                return Err(refused());
            }
            if !board_ok(conn, board)? {
                return Err(gone_board());
            }
            let (iw, ih) = import_size(file.px);
            let h = w * ih / iw;
            let spot = Spot { x: x - w / 2.0, y: y - h / 2.0, w, h, rotation: 0.0 };
            let z = top_z(conn, board)?;
            insert(
                conn,
                NewRow { board, kind: "picture", note_id: None, path: Some(&pic.path), sha256: file.sha256.as_deref(), px: file.px, text: None, style: "{}".into(), spot, z },
            )?
        }
    };
    let from = match pinned_from(conn, picture_id)? {
        Some(tied) => Some(tied),
        None if wall_id.is_none() => went_with_strokes(conn, board, &pic.path, pic.created_at)?,
        None => None,
    };
    let mut items = vec![];
    if let Some(from) = from.filter(|f| *f != id)
        && waits_here(conn, &from, &pic.path)?
    {
        items = move_strokes(conn, &from, &id)?;
    }
    db::delete_picture(conn, picture_id)?;
    items.insert(0, item(conn, &id)?);
    tx.commit().map_err(err)?;
    Ok(WallSaved { items, links: vec![] })
}

/// The wall row a note's picture was last put in from (`pin`); None: never put in from a wall, or
/// put in before ties were kept. (A tie a backup holds as something else than text: none.)
fn pinned_from(conn: &Connection, picture_id: i64) -> Result<Option<String>> {
    conn.query_row("SELECT wall_id FROM wall_pinned WHERE picture_id = ?1 AND typeof(wall_id) = 'text'", [picture_id], |r| r.get(0)).optional().map_err(err)
}

/// Whether the row `id` is where a picture of the file `path` taken out of its note may find its
/// strokes: a picture row of that file, gone (never a picture showing: its strokes are its own),
/// on any wall (tie round, audit M1/M2: they go with it from wall to wall).
fn waits_here(conn: &Connection, id: &str, path: &str) -> Result<bool> {
    Ok(get_row(conn, id)?
        .map(|r| r.item)
        .is_some_and(|r| r.kind == "picture" && r.deleted_at.is_some() && r.path.as_deref().is_some_and(|p| same_file(p, path))))
}

/// For a picture put in its note before ties were kept (`wall_pinned`): the picture row of the
/// file `path` on the wall `board` that went (tombstoned) with live strokes still on it, that no
/// note's picture is tied to (a picture removed takes its strokes with it, so only a put-in leaves
/// them), the one that went nearest the moment the note's picture was `made` (`pin` makes the
/// one as the other goes: the same file put in two notes gets back its own; extra round, audit
/// L2), then the newest. Rows of that file first, read without their strokes; the wall's strokes
/// then read once, only when one is found (`INK_ON`: SQLite parses each style once): never once
/// for each row gone of the wall's history (extra round, audit M1).
fn went_with_strokes(conn: &Connection, board: &str, path: &str, made: i64) -> Result<Option<String>> {
    let rows: Vec<(String, i64)> = conn
        .prepare(
            "SELECT p.id, p.path, p.deleted_at FROM wall_items p
              WHERE p.kind = 'picture' AND p.deleted_at IS NOT NULL AND p.board = ?1 AND p.path IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM wall_pinned t JOIN pictures n ON n.id = t.picture_id WHERE t.wall_id = p.id)",
        )
        .and_then(|mut st| st.query_map([board], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?
        .into_iter()
        .filter(|(_, p, _)| same_file(p, path))
        .map(|(id, _, at)| (id, at))
        .collect();
    if rows.is_empty() {
        return Ok(None);
    }
    let inked: std::collections::HashSet<String> = conn
        .prepare(&format!("SELECT DISTINCT {INK_ON} FROM wall_items WHERE kind = 'ink' AND deleted_at IS NULL AND board = ?1"))
        .and_then(|mut st| st.query_map([board], |r| r.get::<_, Option<String>>(0))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?
        .into_iter()
        .flatten()
        .collect();
    Ok(rows
        .into_iter()
        .filter(|(id, _)| inked.contains(id))
        .min_by(|(a, at_a), (b, at_b)| at_a.abs_diff(made).cmp(&at_b.abs_diff(made)).then(at_b.cmp(at_a)).then(b.cmp(a)))
        .map(|(id, _)| id))
}

// ---- At start ----

/// At each start and on a restored backup (`db::migrate`, before `prune`): rows the Wall can't
/// place made right, rather than a whole backup refused over one row (a crafted one, a slip of an
/// older build's maths; `backup.rs` refuses only what isn't finite or isn't Dobo's). A spot beyond
/// `WORLD_MAX` comes back to its edge, an infinite z to the farthest finite one (its order kept),
/// an infinite rotation to 0; a size below 0 or beyond `WORLD_MAX` (nonsense: nobody made it) is
/// brought within too, and a live row with one is tombstoned. Each group changed is stamped above
/// its own stamp, as a change. Tombstoned rows too, so nothing brought back is out of bounds.
pub fn mend(conn: &Connection) -> Result<()> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    type Odd = (String, f64, f64, f64, f64, f64, f64, bool, String, String);
    let rows: Vec<Odd> = conn
        .prepare(
            "SELECT id, x, y, w, h, rotation, z, deleted_at IS NULL, spot_at, z_at FROM wall_items
              WHERE NOT (x BETWEEN -?1 AND ?1 AND y BETWEEN -?1 AND ?1 AND w BETWEEN 0 AND ?1 AND h BETWEEN 0 AND ?1
                AND rotation BETWEEN -?2 AND ?2 AND z BETWEEN -?2 AND ?2)",
        )
        .and_then(|mut st| st.query_map(params![WORLD_MAX, f64::MAX], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?)))?.collect())
        .map_err(err)?;
    let world = |v: f64| v.clamp(-WORLD_MAX, WORLD_MAX);
    let size = |v: f64| v.clamp(0.0, WORLD_MAX);
    for (id, x, y, w, h, rotation, z, live, spot_at, z_at) in rows {
        let spot = Spot { x: world(x), y: world(y), w: size(w), h: size(h), rotation: if rotation.is_finite() { rotation } else { 0.0 } };
        if (spot.x, spot.y, spot.w, spot.h, spot.rotation) != (x, y, w, h, rotation) {
            conn.execute(
                "UPDATE wall_items SET x = ?2, y = ?3, w = ?4, h = ?5, rotation = ?6, spot_at = ?7 WHERE id = ?1",
                params![id, spot.x, spot.y, spot.w, spot.h, spot.rotation, stamp_above(&spot_at)],
            )
            .map_err(err)?;
        }
        let fixed = z.clamp(-f64::MAX, f64::MAX);
        if fixed != z {
            conn.execute("UPDATE wall_items SET z = ?2, z_at = ?3 WHERE id = ?1", params![id, fixed, stamp_above(&z_at)]).map_err(err)?;
        }
        if live && (spot.w, spot.h) != (w, h) {
            eprintln!("A wall row of no sensible size was taken off its wall: {id}");
            set_gone(conn, &id, true)?;
        }
    }
    tx.commit().map_err(err)
}

/// At each start (and on a restored backup), after the boards are tidied: rows whose note is gone
/// are tombstoned, and so are the rows and threads of boards that are gone. A key that isn't a
/// board's (a main board's, a newer Dobo's) is left as it is; an archived note keeps its rows.
/// Never during a session: Undo of a delete brings the rows back with it.
pub fn prune(conn: &Connection) -> Result<()> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let ids: std::collections::HashSet<i64> = conn
        .prepare("SELECT id FROM places")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(err)?;
    let boards: Vec<String> = conn
        .prepare("SELECT board FROM wall_items WHERE deleted_at IS NULL UNION SELECT board FROM wall_links WHERE deleted_at IS NULL")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(err)?;
    for b in boards.iter().filter(|b| place_id(b).is_some_and(|id| !ids.contains(&id))) {
        for table in ["wall_items", "wall_links"] {
            // (A wall's strokes that can be read are left to `orphan_strokes`, below, once its
            // pictures are gone: those waiting for a picture in a note go with it to whichever
            // wall it is taken out onto, even when the wall it was put in from is gone. Tie round.)
            let strokes = if table == "wall_items" { format!(" AND NOT (kind = 'ink' AND ({INK_ON}) IS NOT NULL)") } else { String::new() };
            let rows: Vec<String> = conn
                .prepare(&format!("SELECT id FROM {table} WHERE board = ?1 AND deleted_at IS NULL{strokes}"))
                .and_then(|mut st| st.query_map([b], |r| r.get(0))?.collect())
                .map_err(err)?;
            for id in rows {
                gone_in(conn, table, &id, true)?;
            }
        }
    }
    let orphans: Vec<String> = conn
        .prepare("SELECT id FROM wall_items WHERE kind = 'note' AND deleted_at IS NULL AND (note_id IS NULL OR note_id NOT IN (SELECT id FROM notes))")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(err)?;
    for id in orphans {
        set_gone(conn, &id, true)?;
    }
    // (Strokes whose picture is gone: deleted, its board gone, or never there; never those that
    // wait for a picture in a note. Never during a session: an Undo brings the picture back with
    // its strokes.)
    for id in orphan_strokes(conn)? {
        set_gone(conn, &id, true)?;
    }
    // (The ties of notes' pictures gone for good: no Undo can bring them back now. Audit H1.)
    conn.execute("DELETE FROM wall_pinned WHERE picture_id NOT IN (SELECT id FROM pictures)", []).map_err(err)?;
    tx.commit().map_err(err)
}

/// The live strokes whose picture isn't a live picture of their own wall (`prune`). One whose
/// style can't be read is left as it is: the page doesn't draw it, and a newer Dobo may. So are
/// those of a picture put in a note: on the row a note's picture is tied to (`wall_pinned`), or,
/// for one put in before ties were kept (no tie), on a gone row whose file is that picture's:
/// they come back with it when it is taken out, onto any wall (`unpin`; W9 fix round, audit M4;
/// tie round, audit M1/M2). A tie's own rule comes first, so a tie always keeps what it names.
/// Read by SQLite (`INK_ON`): no stroke is deserialized in Rust (audit L9), though SQLite still
/// parses each live stroke's style text once, its points with it: that is the cost (extra round).
///
/// Decided by this computer's own notes and ties: once walls are shared, a tombstone written here
/// for that reason must not travel as a user's delete (BUILD-BRIEF, "Shaped for sharing"; audit L2).
fn orphan_strokes(conn: &Connection) -> Result<Vec<String>> {
    let strokes: Vec<(String, String, Option<String>)> = conn
        .prepare(&format!(
            "SELECT s.id, s.on_id, p.path FROM (SELECT id, board, {INK_ON} AS on_id FROM wall_items WHERE kind = 'ink' AND deleted_at IS NULL) s
               LEFT JOIN wall_items p ON p.id = s.on_id AND p.kind = 'picture' AND p.board = s.board
              WHERE s.on_id IS NOT NULL AND (p.id IS NULL OR p.deleted_at IS NOT NULL)"
        ))
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect())
        .map_err(err)?;
    if strokes.is_empty() {
        return Ok(vec![]);
    }
    let tied: std::collections::HashSet<String> = conn
        .prepare("SELECT t.wall_id FROM wall_pinned t JOIN pictures n ON n.id = t.picture_id WHERE typeof(t.wall_id) = 'text'")
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect())
        .map_err(err)?;
    let strokes: Vec<(String, Option<String>)> = strokes.into_iter().filter(|(_, on, _)| !tied.contains(on)).map(|(id, _, path)| (id, path)).collect();
    // (Only notes' pictures with no tie: a tied one keeps the strokes of the row it names, above,
    // and nothing else. A gone row of the same file it isn't tied to waits for nothing: audit A1.)
    let in_notes: std::collections::HashSet<String> = conn
        .prepare("SELECT path FROM pictures WHERE id NOT IN (SELECT picture_id FROM wall_pinned)")
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?
        .iter()
        .map(|p| file_key(p))
        .collect();
    Ok(strokes.into_iter().filter(|(_, path)| !path.as_deref().is_some_and(|p| in_notes.contains(&file_key(p)))).map(|(id, _)| id).collect())
}

// ---- Merging two copies (sharing, later) ----
//
// Written and tested now, so the rows are shaped for it; used once walls are shared.

/// Whether `b`'s value of a group wins over `a`'s: the higher stamp; the same stamp (it can't be,
/// but a copy could say so), the higher value, so either way round gives the same. A stamp of
/// `b` (the other computer's) more than `DRIFT_MAX` ahead of `now` never wins: held, as `Hlc::seed`
/// holds it, until this computer's clock comes near it (a copy whose clock was years ahead would
/// otherwise beat every later real change of that group).
#[cfg_attr(not(test), allow(dead_code))]
fn b_wins<T: Serialize>(a: (&str, T), b: (&str, T), now: i64) -> bool {
    if far_ahead(b.0, now) {
        return false;
    }
    let text = |v: T| serde_json::to_string(&v).unwrap_or_default();
    match b.0.cmp(a.0) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => text(b.1) > text(a.1),
    }
}

/// This computer's copy of a wall row (`a`) merged with another's (`b`), group by group: the higher
/// stamp's values win, the same whichever copy is `a`, any number of times. A tombstone against an
/// edit of another group: the row stays deleted and keeps the newer spot. Always called as
/// `merge_item(local, remote)`: what is this computer's own and never a change, `path` (where
/// this computer keeps the file: a local repoint) and `ladder`, comes from `a`; `created_at`, the
/// same on every copy, is the lower one should two copies differ. `now`: this computer's clock
/// (`b_wins`: a group of `b` stamped far ahead of it is held).
#[cfg_attr(not(test), allow(dead_code))]
pub fn merge_item(a: &ItemRow, b: &ItemRow, now: i64) -> ItemRow {
    let mut out = a.clone();
    out.item.created_at = a.item.created_at.min(b.item.created_at);
    let (ai, bi) = (&a.item, &b.item);
    if b_wins((&a.at.spot, (ai.x, ai.y, ai.w, ai.h, ai.rotation)), (&b.at.spot, (bi.x, bi.y, bi.w, bi.h, bi.rotation)), now) {
        (out.item.x, out.item.y, out.item.w, out.item.h, out.item.rotation) = (bi.x, bi.y, bi.w, bi.h, bi.rotation);
        out.at.spot = b.at.spot.clone();
    }
    if b_wins((&a.at.z, ai.z), (&b.at.z, bi.z), now) {
        out.item.z = bi.z;
        out.at.z = b.at.z.clone();
    }
    // (A stroke's board goes with its `on`, in its body group: `move_strokes`. Tie round.)
    let ink = ai.kind == "ink" && bi.kind == "ink";
    let body = |r: &WallItem| (r.text.clone(), r.style.clone(), if ink { Some(r.board.clone()) } else { None });
    if b_wins((&a.at.body, body(ai)), (&b.at.body, body(bi)), now) {
        out.item.text = bi.text.clone();
        out.item.style = bi.style.clone();
        if ink {
            out.item.board = bi.board.clone();
        }
        out.at.body = b.at.body.clone();
    }
    if b_wins((&a.at.gone, ai.deleted_at), (&b.at.gone, bi.deleted_at), now) {
        out.item.deleted_at = bi.deleted_at;
        out.at.gone = b.at.gone.clone();
    }
    out
}

/// Two copies of one thread merged, as `merge_item` (`a` this computer's; a thread has nothing of
/// its own but `created_at`, the lower one).
#[cfg_attr(not(test), allow(dead_code))]
pub fn merge_link(a: &LinkRow, b: &LinkRow, now: i64) -> LinkRow {
    let mut out = a.clone();
    out.link.created_at = a.link.created_at.min(b.link.created_at);
    let (al, bl) = (&a.link, &b.link);
    if b_wins((&a.at.body, (&al.kind, &al.label, al.remind, &al.bend)), (&b.at.body, (&bl.kind, &bl.label, bl.remind, &bl.bend)), now) {
        out.link.kind = bl.kind.clone();
        out.link.label = bl.label.clone();
        out.link.remind = bl.remind;
        out.link.bend = bl.bend.clone();
        out.at.body = b.at.body.clone();
    }
    if b_wins((&a.at.gone, al.deleted_at), (&b.at.gone, bl.deleted_at), now) {
        out.link.deleted_at = bl.deleted_at;
        out.at.gone = b.at.gone.clone();
    }
    out
}

/// After a merge, two live rows may hold one note on one wall (each copy made its own): the one
/// with the lower id stays, the others are tombstoned (a new change: `stamp`, at `now`).
#[cfg_attr(not(test), allow(dead_code))]
pub fn keep_lower(rows: &mut [ItemRow], now: i64, mut stamp: impl FnMut() -> String) {
    let mut lowest: std::collections::HashMap<(String, i64), String> = Default::default();
    for r in rows.iter().filter(|r| r.item.kind == "note" && r.item.deleted_at.is_none()) {
        if let Some(n) = r.item.note_id {
            let e = lowest.entry((r.item.board.clone(), n)).or_insert_with(|| r.item.id.clone());
            if r.item.id < *e {
                *e = r.item.id.clone();
            }
        }
    }
    for r in rows.iter_mut().filter(|r| r.item.kind == "note" && r.item.deleted_at.is_none()) {
        if let Some(n) = r.item.note_id
            && lowest.get(&(r.item.board.clone(), n)).is_some_and(|l| *l != r.item.id)
        {
            r.item.deleted_at = Some(now);
            r.at.gone = stamp();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn conn() -> Connection {
        db::open(Path::new(":memory:")).unwrap()
    }

    fn spot(x: f64, y: f64) -> Spot {
        Spot { x, y, w: 300.0, h: 0.0, rotation: 0.0 }
    }

    fn new_note_row(board: &str, note_id: i64, s: Spot) -> WallPatch {
        WallPatch { board: Some(board.into()), kind: Some("note".into()), note_id: Some(note_id), spot: Some(s), ..Default::default() }
    }

    fn words(board: &str, text: &str) -> WallPatch {
        WallPatch {
            board: Some(board.into()),
            kind: Some("words".into()),
            spot: Some(spot(10.0, 20.0)),
            body: Some(ItemBody { text: Some(text.into()), style: json!({ "size": "big" }) }),
            ..Default::default()
        }
    }

    fn change(id: &str) -> WallPatch {
        WallPatch { id: Some(id.into()), ..Default::default() }
    }

    fn one(c: &Connection, p: WallPatch) -> Result<WallItem> {
        write(c, &[p], &[]).map(|s| s.items.into_iter().next().unwrap())
    }

    fn stamps(c: &Connection, id: &str) -> Stamps {
        get_row(c, id).unwrap().unwrap().at
    }

    fn note(c: &Connection, title: &str) -> i64 {
        db::create_note(c, title, "work", "soft", "Butter").unwrap().id
    }

    fn count(c: &Connection, sql: &str) -> i64 {
        c.query_row(sql, [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn the_tables_are_made_in_new_and_older_files_and_migrate_twice_is_harmless() {
        let c = conn();
        for t in ["wall_items", "wall_links"] {
            assert_eq!(count(&c, &format!("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '{t}'")), 1);
        }
        let n = note(&c, "Hub");
        let row = one(&c, new_note_row("main:work", n, spot(1.0, 2.0))).unwrap();
        // An older file: without them (as 1.4 made it).
        c.execute_batch("DROP TABLE wall_items; DROP TABLE wall_links;").unwrap();
        db::migrate(&c).unwrap();
        db::migrate(&c).unwrap();
        assert_eq!(count(&c, "SELECT COUNT(*) FROM wall_items"), 0);
        // Twice on a file that has them: the rows stay.
        let again = one(&c, new_note_row("main:work", n, spot(1.0, 2.0))).unwrap();
        db::migrate(&c).unwrap();
        assert_eq!(item(&c, &again.id).unwrap(), again);
        assert_ne!(row.id, again.id);
        for idx in ["wall_items_board", "wall_items_note", "wall_items_note_id", "wall_links_board"] {
            assert_eq!(count(&c, &format!("SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = '{idx}'")), 1);
        }
        // The index keeps one live row per note on a wall, whatever writes it.
        assert!(c.execute(&format!("INSERT INTO wall_items SELECT 'other', {}  FROM wall_items WHERE id = ?1", "board, kind, note_id, path, sha256, px_w, px_h, text, x, y, w, h, rotation, z, style, created_at, spot_at, z_at, body_at, deleted_at, gone_at"), [&again.id]).is_err());
    }

    #[test]
    fn ulids_are_unique_26_letters_and_sort_by_time() {
        let mut seen = std::collections::HashSet::new();
        for _ in 0..100_000 {
            let id = ulid();
            assert_eq!(id.len(), 26);
            assert!(id.bytes().all(|b| CROCKFORD.contains(&b)), "{id}");
            assert!(seen.insert(id), "never twice");
        }
        // Later ms: later in the sort, whatever the random part.
        let a = ulid_at(1_700_000_000_000, [0xff; 10]);
        let b = ulid_at(1_700_000_000_001, [0; 10]);
        assert!(a < b, "{a} < {b}");
        assert_eq!(ulid_at(0, [0; 10]), "0".repeat(26));
        assert_eq!(&ulid_at(0, [0xff; 10])[..10], "0000000000", "the time comes first");
        // The time part read back.
        let t = ulid_at(1_469_918_176_385, [0; 10]);
        assert_eq!(&t[..10], "01ARYZ6S41");
        // Two in the same ms differ (random).
        let now = db::now_ms();
        assert_ne!(ulid_at(now, random_bytes()), ulid_at(now, random_bytes()));
    }

    #[test]
    fn stamps_keep_rising_seed_and_roll_over_to_the_next_ms() {
        let mut h = Hlc::new(0xabc);
        let a = h.next(1_000);
        assert_eq!(a, "0000000001000.0000.00000abc");
        // The computer's clock goes back: still higher.
        let b = h.next(500);
        assert!(b > a, "{b} > {a}");
        assert_eq!(b, "0000000001000.0001.00000abc");
        let c = h.next(1_000);
        assert!(c > b);
        // Seeded from a higher stamp: above it.
        h.seed("0000000005000.0007.12345678", 2_000);
        let d = h.next(2_000);
        assert_eq!(d, "0000000005000.0008.00000abc");
        // A lower one, or one that isn't a stamp, changes nothing.
        h.seed("0000000004000.0000.00000000", 2_000);
        h.seed("9999999999999.zzzz.00000000", 2_000);
        h.seed("not a stamp", 2_000);
        assert_eq!(h.next(2_000), "0000000005000.0009.00000abc");
        // Past ffff in one ms: the next ms.
        h.seed("0000000006000.fffe.00000000", 2_000);
        assert_eq!(h.next(0), "0000000006000.ffff.00000abc");
        assert_eq!(h.next(0), "0000000006001.0000.00000abc");
        assert_eq!(h.next(6_001), "0000000006001.0001.00000abc");
        // They sort as text in the order made.
        let mut made: Vec<String> = (0..70_000).map(|_| h.next(7_000)).collect();
        let order = made.clone();
        made.sort();
        assert_eq!(made, order);
        assert!(parse_stamp(&stamp()).is_some());
    }

    /// A stamp more than a day ahead of this computer's clock never seeds it (a backup from a
    /// computer whose clock was years out, a crafted one); at the very last ms a stamp can hold,
    /// the clock stays there, never 14 digits.
    #[test]
    fn far_future_stamps_are_left_alone_and_the_clock_never_passes_13_digits() {
        let now = 1_800_000_000_000;
        let mut h = Hlc::new(7);
        h.seed(&format!("{:013}.0005.00000001", now + DRIFT_MAX), now);
        assert_eq!(h.next(now), format!("{:013}.0006.00000007", now + DRIFT_MAX), "a day ahead: taken");
        let mut h = Hlc::new(7);
        h.seed(&format!("{:013}.0005.00000001", now + DRIFT_MAX + 1), now);
        h.seed("9999999999999.ffff.ffffffff", now);
        assert_eq!(h.next(now), format!("{now:013}.0000.00000007"), "further: left alone");
        // At the last ms (its clock that far ahead): it stays, still sorting above what came before.
        let mut h = Hlc::new(7);
        h.seed("9999999999999.fffe.00000001", MS_MAX);
        let a = h.next(MS_MAX);
        let b = h.next(MS_MAX);
        assert_eq!(a, "9999999999999.ffff.00000007");
        assert_eq!(b, a);
        assert_eq!(h.next(i64::MAX), a);
        assert!(parse_stamp(&b).is_some());
        // From the tables: the highest within a day, the far one said and left out.
        let c = conn();
        let n = note(&c, "Hub");
        let r = one(&c, new_note_row("main:work", n, spot(0.0, 0.0))).unwrap();
        let near = format!("{:013}.0003.0000beef", db::now_ms() + 3_600_000);
        let far = format!("{:013}.0003.0000beef", db::now_ms() + 3 * DRIFT_MAX);
        c.execute("UPDATE wall_items SET body_at = ?2, z_at = ?3 WHERE id = ?1", params![r.id, near, far]).unwrap();
        assert_eq!(highest_stamp(&c, db::now_ms()).unwrap(), Some(near.clone()));
        let mut h = Hlc::new(1);
        seed_from(&c, &mut h).unwrap();
        let next = h.next(0);
        assert!(next > near && next < far, "{next}");
    }

    #[test]
    fn the_clock_is_seeded_from_the_tables_and_again_after_a_restore() {
        let c = conn();
        let n = note(&c, "Hub");
        one(&c, new_note_row("main:work", n, spot(0.0, 0.0))).unwrap();
        let top = highest_stamp(&c, db::now_ms()).unwrap().unwrap();
        let mut h = Hlc::new(1);
        seed_from(&c, &mut h).unwrap();
        assert!(h.next(0) > top);
        // A backup from another computer whose clock was ahead: seeded again, above its stamps.
        let other = conn();
        let n2 = note(&other, "There");
        let r = one(&other, new_note_row("main:work", n2, spot(0.0, 0.0))).unwrap();
        let hour = format!("{:013}.0003.0000beef", db::now_ms() + 3_600_000);
        other.execute("UPDATE wall_items SET body_at = ?2 WHERE id = ?1", params![r.id, hour]).unwrap();
        // (A row written otherwise never seeds it.)
        other.execute("UPDATE wall_items SET z_at = '9999999999999.zzzz.0000beef' WHERE id = ?1", [&r.id]).unwrap();
        seed_from(&other, &mut h).unwrap();
        assert_eq!(h.next(0), hour.replace(".0003.0000beef", ".0004.00000001"));
        // The clock of this start, too (a minute ahead: other tests share it).
        let ahead = format!("{:013}.0003.0000beef", db::now_ms() + 60_000);
        other.execute("UPDATE wall_items SET body_at = ?2 WHERE id = ?1", params![r.id, ahead]).unwrap();
        seed(&other).unwrap();
        assert!(stamp() > ahead);
        // A file without the tables seeds nothing.
        other.execute_batch("DROP TABLE wall_items; DROP TABLE wall_links;").unwrap();
        assert_eq!(highest_stamp(&other, db::now_ms()).unwrap(), None);
    }

    #[test]
    fn only_the_groups_sent_are_written_and_stamped() {
        let c = conn();
        let w = one(&c, words("main:work", "Hello")).unwrap();
        assert_eq!((w.kind.as_str(), w.text.as_deref(), w.style.clone()), ("words", Some("Hello"), json!({ "size": "big" })));
        assert_eq!(w.z, 0.0, "the first on its wall");
        let before = stamps(&c, &w.id);
        assert!([&before.spot, &before.z, &before.body, &before.gone].iter().all(|s| parse_stamp(s).is_some()));
        // The spot alone.
        let moved = one(&c, WallPatch { spot: Some(spot(50.0, 60.0)), board: Some("12".into()), kind: Some("zone".into()), ..change(&w.id) }).unwrap();
        assert_eq!((moved.x, moved.y, moved.board.as_str(), moved.kind.as_str()), (50.0, 60.0, "main:work", "words"), "board and kind never change");
        let after = stamps(&c, &w.id);
        assert!(after.spot > before.spot);
        assert_eq!((&after.z, &after.body, &after.gone), (&before.z, &before.body, &before.gone));
        // The body alone.
        one(&c, WallPatch { body: Some(ItemBody { text: Some("Hi".into()), style: json!({}) }), ..change(&w.id) }).unwrap();
        let third = stamps(&c, &w.id);
        assert!(third.body > after.body);
        assert_eq!((&third.spot, &third.z, &third.gone), (&after.spot, &after.z, &after.gone));
        // z alone.
        let up = one(&c, WallPatch { z: Some(9.0), ..change(&w.id) }).unwrap();
        assert_eq!(up.z, 9.0);
        assert!(stamps(&c, &w.id).z > third.z);
        // The next one comes above.
        assert_eq!(one(&c, words("main:work", "Next")).unwrap().z, 10.0);
        // A style that isn't an object, a spot that isn't one: refused.
        assert!(one(&c, WallPatch { body: Some(ItemBody { text: None, style: json!([1]) }), ..change(&w.id) }).is_err());
        assert!(one(&c, WallPatch { spot: Some(Spot { w: -1.0, ..spot(0.0, 0.0) }), ..change(&w.id) }).is_err());
    }

    #[test]
    fn a_row_is_tombstoned_and_brought_back_never_deleted() {
        let c = conn();
        let w = one(&c, words("main:personal", "Hello")).unwrap();
        let s = stamps(&c, &w.id);
        let gone = one(&c, WallPatch { gone: Some(true), ..change(&w.id) }).unwrap();
        assert!(gone.deleted_at.is_some(), "answered too, tombstoned");
        let s2 = stamps(&c, &w.id);
        assert!(s2.gone > s.gone);
        assert_eq!((&s2.spot, &s2.body), (&s.spot, &s.body));
        assert!(live(&c).unwrap().0.is_empty(), "not read as live");
        assert_eq!(count(&c, "SELECT COUNT(*) FROM wall_items"), 1, "still there");
        let back = one(&c, WallPatch { gone: Some(false), ..change(&w.id) }).unwrap();
        assert_eq!(back.deleted_at, None);
        assert_eq!(WallItem { deleted_at: None, ..gone }, back);
        assert!(stamps(&c, &w.id).gone > s2.gone);
        assert_eq!(live(&c).unwrap().0, vec![back]);
    }

    #[test]
    fn a_notes_row_is_made_once_and_comes_back_where_it_was() {
        let c = conn();
        let n = note(&c, "Hub");
        let first = one(&c, new_note_row("main:work", n, spot(10.0, 10.0))).unwrap();
        assert_eq!((first.kind.as_str(), first.note_id, first.x), ("note", Some(n), 10.0));
        // Asked twice (two quick clicks): one row, no error, the first answered as it is.
        let twice = write(&c, &[new_note_row("main:work", n, spot(99.0, 99.0)), new_note_row("main:work", n, spot(5.0, 5.0))], &[]).unwrap();
        assert_eq!(twice.items, vec![first.clone(), first.clone()]);
        assert_eq!(count(&c, "SELECT COUNT(*) FROM wall_items"), 1);
        // Moved, then taken off the wall: put back, it comes back at its old spot, same id.
        one(&c, WallPatch { spot: Some(spot(40.0, 40.0)), ..change(&first.id) }).unwrap();
        one(&c, WallPatch { gone: Some(true), ..change(&first.id) }).unwrap();
        let back = one(&c, new_note_row("main:work", n, spot(0.0, 0.0))).unwrap();
        assert_eq!((back.id.as_str(), back.x, back.y, back.deleted_at), (first.id.as_str(), 40.0, 40.0, None));
        // On another wall: a row of its own.
        let other = one(&c, new_note_row("main:personal", n, spot(0.0, 0.0))).unwrap();
        assert_ne!(other.id, first.id);
        // A bring-back (Undo) while another live row holds the note on that wall (two rows for
        // one note, one tombstoned, as a merge or a manual edit leaves them): the live one answered.
        let extra = ulid();
        c.execute(
            "INSERT INTO wall_items (id, board, kind, note_id, x, y, w, h, created_at, spot_at, z_at, body_at, deleted_at, gone_at)
             SELECT ?1, board, kind, note_id, 7, 7, w, h, created_at, spot_at, z_at, body_at, 1, gone_at FROM wall_items WHERE id = ?2",
            params![extra, first.id],
        )
        .unwrap();
        let s = stamps(&c, &first.id);
        let kept = one(&c, WallPatch { gone: Some(false), spot: Some(spot(8.0, 8.0)), ..change(&extra) }).unwrap();
        assert_eq!(kept, item(&c, &first.id).unwrap(), "the live row answered in its place");
        assert_eq!(stamps(&c, &first.id), s, "nothing written");
        let other_row = get_row(&c, &extra).unwrap().unwrap().item;
        assert_eq!((other_row.x, other_row.deleted_at), (7.0, Some(1)), "nor to the other");
        // A note that isn't there, a board that isn't there: refused.
        assert_eq!(one(&c, new_note_row("main:work", 999_999, spot(0.0, 0.0))).unwrap_err(), gone_note());
        assert_eq!(one(&c, new_note_row("4242", n, spot(0.0, 0.0))).unwrap_err(), gone_board());
        assert_eq!(one(&c, new_note_row("main:all", n, spot(0.0, 0.0))).unwrap_err(), gone_board());
        let board = crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        assert!(one(&c, new_note_row(&board.id.to_string(), n, spot(0.0, 0.0))).is_ok());
        let folder = crate::places::create(&c, "work", "folder", None, "Clients", None).unwrap();
        assert_eq!(one(&c, words(&folder.id.to_string(), "x")).unwrap_err(), gone_board(), "a folder has no wall");
        // A picture is made only by the picture commands; a note's row needs its note.
        assert!(one(&c, WallPatch { kind: Some("picture".into()), ..words("main:work", "x") }).is_err());
        assert!(one(&c, WallPatch { note_id: None, ..new_note_row("main:work", n, spot(0.0, 0.0)) }).is_err());
    }

    #[test]
    fn a_write_answers_in_order_and_a_refusal_rolls_it_all_back() {
        let c = conn();
        let (a, b) = (note(&c, "A"), note(&c, "B"));
        let w = one(&c, words("main:work", "Kept")).unwrap();
        let saved = write(
            &c,
            &[new_note_row("main:work", b, spot(1.0, 0.0)), WallPatch { z: Some(-3.0), ..change(&w.id) }, new_note_row("main:work", a, spot(2.0, 0.0))],
            &[],
        )
        .unwrap();
        assert_eq!(saved.items.iter().map(|i| (i.note_id, i.x)).collect::<Vec<_>>(), [(Some(b), 1.0), (None, 10.0), (Some(a), 2.0)]);
        assert_eq!(saved.items[1].z, -3.0);
        let thread = write(&c, &[], &[LinkPatch {
            board: Some("main:work".into()),
            from_item: Some(saved.items[0].id.clone()),
            to_item: Some(saved.items[2].id.clone()),
            body: Some(LinkBody { kind: "then".into(), label: "".into(), remind: true, bend: json!({}) }),
            ..Default::default()
        }])
        .unwrap()
        .links;
        let before = (live(&c).unwrap(), count(&c, "SELECT COUNT(*) FROM wall_items"));
        // A refusal in the middle (an id that isn't there): nothing of it stays, rows nor threads.
        let r = write(
            &c,
            &[WallPatch { spot: Some(spot(100.0, 100.0)), ..change(&w.id) }, words("main:work", "New"), change("01NOTTHERE0000000000000000")],
            &[LinkPatch { id: Some(thread[0].id.clone()), gone: Some(true), ..Default::default() }],
        );
        assert_eq!(r.unwrap_err(), gone_row());
        assert_eq!((live(&c).unwrap(), count(&c, "SELECT COUNT(*) FROM wall_items")), before);
        // A thread refused after the rows: the rows roll back too.
        let r = write(&c, &[words("main:work", "Also new")], &[LinkPatch { id: Some("nope".into()), gone: Some(true), ..Default::default() }]);
        assert!(r.is_err());
        assert_eq!((live(&c).unwrap(), count(&c, "SELECT COUNT(*) FROM wall_items")), before);
    }

    #[test]
    fn threads_join_two_rows_of_one_wall_and_stay_when_an_end_goes() {
        let c = conn();
        let (a, b) = (note(&c, "A"), note(&c, "B"));
        let na = one(&c, new_note_row("main:work", a, spot(0.0, 0.0))).unwrap();
        let nb = one(&c, new_note_row("main:work", b, spot(400.0, 0.0))).unwrap();
        let w = one(&c, words("main:work", "Why")).unwrap();
        let elsewhere = one(&c, words("main:personal", "There")).unwrap();
        let new = |from: &str, to: &str, kind: &str| LinkPatch {
            board: Some("main:work".into()),
            from_item: Some(from.into()),
            to_item: Some(to.into()),
            body: Some(LinkBody { kind: kind.into(), label: "next".into(), remind: false, bend: json!({ "c": 12 }) }),
            ..Default::default()
        };
        let then = write(&c, &[], &[new(&na.id, &nb.id, "then")]).unwrap().links.remove(0);
        assert_eq!((then.kind.as_str(), then.label.as_str(), then.remind, then.bend.clone(), then.deleted_at), ("then", "next", false, json!({ "c": 12 }), None));
        assert!(write(&c, &[], &[new(&na.id, &w.id, "line")]).is_ok());
        // "then" between notes only; ends of the same wall; never one to itself.
        assert_eq!(write(&c, &[], &[new(&na.id, &w.id, "then")]).unwrap_err(), odd_thread());
        assert_eq!(write(&c, &[], &[new(&na.id, &elsewhere.id, "line")]).unwrap_err(), odd_thread());
        assert_eq!(write(&c, &[], &[new(&na.id, &na.id, "line")]).unwrap_err(), odd_thread());
        assert!(write(&c, &[], &[new(&na.id, &nb.id, "arrow")]).is_err());
        // Changed: its body alone, stamped.
        let s = get_link_row(&c, &then.id).unwrap().unwrap().at;
        let lit = write(&c, &[], &[LinkPatch { id: Some(then.id.clone()), body: Some(LinkBody { kind: "then".into(), label: "".into(), remind: true, bend: json!({}) }), ..Default::default() }])
            .unwrap()
            .links
            .remove(0);
        assert!(lit.remind);
        let s2 = get_link_row(&c, &then.id).unwrap().unwrap().at;
        assert!(s2.body > s.body && s2.gone == s.gone);
        // An end goes: the thread stays (the page hides it; Undo brings the end back).
        one(&c, WallPatch { gone: Some(true), ..change(&nb.id) }).unwrap();
        assert!(live(&c).unwrap().1.iter().any(|l| l.id == then.id));
        // Tombstoned and back.
        let gone = write(&c, &[], &[LinkPatch { id: Some(then.id.clone()), gone: Some(true), ..Default::default() }]).unwrap().links.remove(0);
        assert!(gone.deleted_at.is_some());
        let back = write(&c, &[], &[LinkPatch { id: Some(then.id.clone()), gone: Some(false), ..Default::default() }]).unwrap().links.remove(0);
        assert_eq!(back, WallLink { deleted_at: None, ..gone });
    }

    fn picture_file(dir: &Path, name: &str, w: u32, h: u32) -> String {
        let p = dir.join(name);
        image::RgbImage::from_pixel(w, h, image::Rgb([200, 30, 30])).save(&p).unwrap();
        p.to_string_lossy().into_owned()
    }

    fn temp(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("dobo-wall-{tag}-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn a_picture_comes_in_centred_its_long_side_at_most_480() {
        let dir = temp("import");
        let c = conn();
        let big = Imported::of_file(&picture_file(&dir, "1-0.png", 1200, 600));
        assert_eq!(big.px, Some((1200, 600)));
        let sha = big.sha256.clone().unwrap();
        assert_eq!(sha.len(), 64);
        use sha2::Digest;
        assert_eq!(sha, sha2::Sha256::digest(std::fs::read(&big.path).unwrap()).iter().map(|b| format!("{b:02x}")).collect::<String>());
        let it = add_picture(&c, "main:work", 1000.0, 500.0, &big).unwrap();
        assert_eq!((it.kind.as_str(), it.w, it.h, it.x, it.y), ("picture", 480.0, 240.0, 760.0, 380.0));
        assert_eq!((it.px_w, it.px_h, it.sha256.as_deref(), it.path.as_deref()), (Some(1200), Some(600), Some(sha.as_str()), Some(big.path.as_str())));
        // A small one keeps its size; above the rest.
        let small = Imported::of_file(&picture_file(&dir, "2-0.png", 100, 300));
        let s = add_picture(&c, "main:work", 0.0, 0.0, &small).unwrap();
        assert_eq!((s.w, s.h, s.x, s.y, s.z), (100.0, 300.0, -50.0, -150.0, it.z + 1.0));
        // Not a picture: a plain tile.
        std::fs::write(dir.join("3-0.png"), b"not a picture").unwrap();
        let odd = Imported::of_file(&dir.join("3-0.png").to_string_lossy());
        assert_eq!(odd.px, None);
        let t = add_picture(&c, "main:work", 0.0, 0.0, &odd).unwrap();
        assert_eq!((t.w, t.h, t.px_w), (320.0, 240.0, None));
        assert_eq!(add_picture(&c, "77", 0.0, 0.0, &small).unwrap_err(), gone_board());
        // Where it came from (audit L9): a file's own name kept in its text, a pasted one marked.
        let named = add_picture_as(&c, "main:work", 0.0, 0.0, &small, Came::File("Hangar, wide.jpg")).unwrap();
        assert_eq!((named.text.as_deref(), named.style.clone()), (Some("Hangar, wide.jpg"), serde_json::json!({})));
        let pasted = add_picture_as(&c, "main:work", 0.0, 0.0, &small, Came::Pasted).unwrap();
        assert_eq!((pasted.text.as_deref(), pasted.style.clone()), (None, serde_json::json!({ "pasted": true })));
        assert_eq!((s.text.as_deref(), s.style.clone()), (None, serde_json::json!({})));
        assert_eq!(import_size(Some((4000, 3000))), (480.0, 360.0));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Alt + drag (phase 2): a copy of a picture is a new row of the same file, never a copy of the
    /// file; it keeps the file used after the first goes, and comes and goes as any row does.
    #[test]
    fn a_pictures_copy_is_a_new_row_of_the_same_file() {
        let dir = temp("copy");
        let c = conn();
        let file = Imported::of_file(&picture_file(&dir, "4-0.png", 600, 300));
        let pic = add_picture_as(&c, "main:work", 300.0, 150.0, &file, Came::File("Hangar.png")).unwrap();
        let styled = one(&c, WallPatch { body: Some(ItemBody { text: pic.text.clone(), style: json!({ "flip_x": true, "grey": true }) }), ..change(&pic.id) }).unwrap();
        let copy = |p: WallPatch| one(&c, WallPatch { copy_of: Some(pic.id.clone()), board: Some("main:work".into()), spot: Some(spot(700.0, 0.0)), ..p });
        // Its file, name, size and look; at the spot asked, above the rest.
        let a = copy(WallPatch::default()).unwrap();
        assert_ne!(a.id, pic.id);
        assert_eq!((a.kind.as_str(), a.path.as_deref(), a.sha256.as_deref(), a.px_w, a.px_h), ("picture", pic.path.as_deref(), pic.sha256.as_deref(), Some(600), Some(300)));
        assert_eq!((a.text.as_deref(), a.style.clone(), a.x, a.y, a.w, a.h), (Some("Hangar.png"), styled.style.clone(), 700.0, 0.0, 300.0, 0.0));
        assert_eq!(a.z, pic.z + 1.0);
        // A body sent is its own; a z sent is kept.
        let b = copy(WallPatch { body: Some(ItemBody { text: None, style: json!({ "opacity": 0.5 }) }), z: Some(-4.0), ..Default::default() }).unwrap();
        assert_eq!((b.text.as_deref(), b.style.clone(), b.z), (None, json!({ "opacity": 0.5 }), -4.0));
        // The file stays used while any copy is live.
        one(&c, WallPatch { gone: Some(true), ..change(&pic.id) }).unwrap();
        assert_eq!(live_picture_paths(&c).unwrap(), vec![pic.path.clone().unwrap(), pic.path.clone().unwrap()]);
        // Only a live picture; on a board that is there; a spot in bounds.
        assert_eq!(copy(WallPatch::default()).unwrap_err(), gone_row());
        let words = one(&c, words("main:work", "Hi")).unwrap();
        assert_eq!(one(&c, WallPatch { copy_of: Some(words.id), board: Some("main:work".into()), spot: Some(spot(0.0, 0.0)), ..Default::default() }).unwrap_err(), gone_row());
        let from_a = |p: WallPatch| one(&c, WallPatch { copy_of: Some(a.id.clone()), ..p });
        assert_eq!(from_a(WallPatch { board: Some("77".into()), spot: Some(spot(0.0, 0.0)), ..Default::default() }).unwrap_err(), gone_board());
        assert_eq!(from_a(WallPatch { board: Some("main:work".into()), spot: Some(Spot { x: 2e7, ..spot(0.0, 0.0) }), ..Default::default() }).unwrap_err(), refused());
        assert_eq!(from_a(WallPatch { board: Some("main:work".into()), ..Default::default() }).unwrap_err(), refused());
        // Undone and done again: the same row, tombstoned and back.
        let gone = one(&c, WallPatch { gone: Some(true), ..change(&a.id) }).unwrap();
        assert!(gone.deleted_at.is_some());
        assert_eq!(one(&c, WallPatch { gone: Some(false), ..change(&a.id) }).unwrap(), a);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A JPEG lying on its side (Exif 6): its size as shown, standing up.
    #[test]
    fn a_turned_photo_comes_in_upright() {
        let mut out = Vec::new();
        let img = image::RgbImage::from_pixel(80, 40, image::Rgb([10, 10, 10]));
        image::codecs::jpeg::JpegEncoder::new(&mut out).encode_image(&img).unwrap();
        let mut tiff = b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0".to_vec();
        tiff.extend_from_slice(&[6, 0, 0, 0, 0, 0, 0, 0]);
        let mut app1 = b"Exif\0\0".to_vec();
        app1.extend_from_slice(&tiff);
        let mut with = out[..2].to_vec();
        with.extend_from_slice(&[0xFF, 0xE1]);
        with.extend_from_slice(&((app1.len() + 2) as u16).to_be_bytes());
        with.extend_from_slice(&app1);
        with.extend_from_slice(&out[2..]);
        assert_eq!(Imported::of_bytes("x.jpg", &with).px, Some((40, 80)));
        let header = image::ImageReader::new(std::io::Cursor::new(&with)).with_guessed_format().unwrap().into_dimensions().unwrap();
        assert_eq!(header, (80, 40), "(the size alone says otherwise)");
    }

    fn picture_row(c: &Connection, p: &Picture) -> Option<(i64, i64, Option<i64>, String, f64)> {
        c.query_row("SELECT id, note_id, item_id, path, sort FROM pictures WHERE id = ?1", [p.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))).optional().unwrap()
    }

    #[test]
    fn put_in_a_note_and_taken_out_again_the_same_rows_come_back() {
        let dir = temp("pin");
        let c = conn();
        let n = note(&c, "Trip");
        let line = db::create_item(&c, db::NewItem { note_id: n, kind: "task", text: "Pack", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
        db::add_picture(&c, n, None, "C:/d/pictures/first.png").unwrap();
        let file = Imported::of_file(&picture_file(&dir, "1-0.png", 800, 400));
        let row = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        // Put in the note: a new picture of it, last, the same file; the wall row tombstoned.
        let p = pin(&c, &row.id, n, None).unwrap();
        assert_eq!((p.note_id, p.item_id, p.path.as_str(), p.sort), (n, None, file.path.as_str(), 1.0));
        assert!(get_row(&c, &row.id).unwrap().unwrap().item.deleted_at.is_some());
        // Its Undo: taken out again into that very row, at its own spot.
        let back = unpin(&c, p.id, "main:work", 9.0, 9.0, 9.0, Some(&row.id), None).unwrap().items.remove(0);
        assert_eq!(back, row);
        assert_eq!(picture_row(&c, &p), None);
        // Its Redo: the same picture row back (id, order).
        let again = pin(&c, &row.id, n, Some(&p)).unwrap();
        assert_eq!((again.id, again.sort, again.path.as_str()), (p.id, p.sort, p.path.as_str()));
        // Taken out (a picture of a line): a new wall row centred, its height from its shape.
        let mut of_line = db::add_picture(&c, n, Some(line.id), &file.path).unwrap();
        of_line.sort = 7.5;
        c.execute("UPDATE pictures SET sort = 7.5 WHERE id = ?1", [of_line.id]).unwrap();
        let out = unpin(&c, of_line.id, "main:work", 100.0, 100.0, 200.0, None, Some(&file)).unwrap().items.remove(0);
        assert_eq!((out.w, out.h, out.x, out.y, out.path.as_deref()), (200.0, 100.0, 0.0, 50.0, Some(file.path.as_str())));
        assert_eq!(picture_row(&c, &of_line), None);
        // Its Undo: the exact row back (id, order, line).
        let put = pin(&c, &out.id, n, Some(&of_line)).unwrap();
        assert_eq!(picture_row(&c, &put), Some((of_line.id, n, Some(line.id), file.path.clone(), 7.5)));
        // Its Redo: the same wall row back.
        let redo = unpin(&c, of_line.id, "main:work", 0.0, 0.0, 1.0, Some(&out.id), None).unwrap().items.remove(0);
        assert_eq!((redo.id.as_str(), redo.x, redo.deleted_at), (out.id.as_str(), 0.0, None));
        // Refused: another file, a row already put in, a picture taken out twice.
        let other = add_picture(&c, "main:work", 0.0, 0.0, &Imported::of_file(&picture_file(&dir, "2-0.png", 10, 10))).unwrap();
        assert!(pin(&c, &other.id, n, Some(&of_line)).is_err(), "another file");
        assert!(unpin(&c, p.id, "main:work", 0.0, 0.0, 9.0, Some(&other.id), None).is_err(), "another file");
        pin(&c, &other.id, n, None).unwrap();
        assert_eq!(pin(&c, &other.id, n, None).unwrap_err(), gone_row(), "put in already");
        assert_eq!(unpin(&c, of_line.id, "main:work", 0.0, 0.0, 9.0, None, Some(&file)).unwrap_err(), gone_picture());
        assert_eq!(pin(&c, &out.id, 999_999, None).unwrap_err(), gone_note());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Each one transaction: a failure on the way leaves both tables as they were.
    #[test]
    fn pin_and_unpin_are_all_or_nothing() {
        let dir = temp("pin-tx");
        let c = conn();
        let n = note(&c, "Trip");
        let file = Imported::of_file(&picture_file(&dir, "1-0.png", 80, 40));
        let row = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        let snapshot = |c: &Connection| (count(c, "SELECT COUNT(*) FROM pictures"), live(c).unwrap(), stamps(c, &row.id));
        // The wall row can't be tombstoned (a trigger refuses it): no picture added either.
        c.execute_batch("CREATE TRIGGER no_gone BEFORE UPDATE OF deleted_at ON wall_items BEGIN SELECT RAISE(ABORT, 'refused'); END;").unwrap();
        let before = snapshot(&c);
        assert!(pin(&c, &row.id, n, None).is_err());
        assert_eq!(snapshot(&c), before);
        c.execute_batch("DROP TRIGGER no_gone;").unwrap();
        let p = pin(&c, &row.id, n, None).unwrap();
        // The picture row can't be deleted: no wall row comes back, nor a new one.
        c.execute_batch("CREATE TRIGGER no_delete BEFORE DELETE ON pictures BEGIN SELECT RAISE(ABORT, 'refused'); END;").unwrap();
        let before = (count(&c, "SELECT COUNT(*) FROM pictures"), count(&c, "SELECT COUNT(*) FROM wall_items"), live(&c).unwrap());
        assert!(unpin(&c, p.id, "main:work", 0.0, 0.0, 9.0, Some(&row.id), None).is_err());
        assert!(unpin(&c, p.id, "main:work", 0.0, 0.0, 9.0, None, Some(&file)).is_err());
        assert_eq!((count(&c, "SELECT COUNT(*) FROM pictures"), count(&c, "SELECT COUNT(*) FROM wall_items"), live(&c).unwrap()), before);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A spot or size beyond `WORLD_MAX` is refused (a slip of the drag maths, a crafted value),
    /// in every way a thing comes onto a wall.
    #[test]
    fn nothing_sits_beyond_the_world() {
        let dir = temp("world");
        let c = conn();
        let far = |x: f64, w: f64| WallPatch { spot: Some(Spot { x, y: 0.0, w, h: 0.0, rotation: 0.0 }), ..words("main:work", "far") };
        assert!(one(&c, far(WORLD_MAX, WORLD_MAX)).is_ok(), "at the edge: fine");
        for (x, w) in [(WORLD_MAX * 2.0, 10.0), (-WORLD_MAX * 2.0, 10.0), (0.0, WORLD_MAX * 2.0), (f64::INFINITY, 10.0), (0.0, -1.0)] {
            assert_eq!(one(&c, far(x, w)).unwrap_err(), refused(), "{x} {w}");
        }
        let ok = one(&c, words("main:work", "near")).unwrap();
        assert_eq!(one(&c, WallPatch { spot: Some(Spot { x: 0.0, y: 0.0, w: 1e9, h: 0.0, rotation: 0.0 }), ..change(&ok.id) }).unwrap_err(), refused());
        let file = Imported::of_file(&picture_file(&dir, "1-0.png", 80, 40));
        assert_eq!(add_picture(&c, "main:work", 2e7, 0.0, &file).unwrap_err(), refused());
        let n = note(&c, "Trip");
        let p = db::add_picture(&c, n, None, &file.path).unwrap();
        assert_eq!(unpin(&c, p.id, "main:work", 0.0, 0.0, 2e7, None, Some(&file)).unwrap_err(), refused());
        // The box as stored, not only the spot asked (extra round, audit M1): a picture centred on
        // the world's edge reaches past it; a tall one taken out nearly as wide as the world is
        // far taller than it.
        assert_eq!(add_picture(&c, "main:work", -WORLD_MAX, 0.0, &file).unwrap_err(), refused());
        let tall = Imported::of_file(&picture_file(&dir, "2-0.png", 4, 80));
        let q = db::add_picture(&c, n, None, &tall.path).unwrap();
        assert_eq!(unpin(&c, q.id, "main:work", 0.0, 0.0, WORLD_MAX * 0.9, None, Some(&tall)).unwrap_err(), refused());
        assert!(db::get_picture(&c, q.id).is_ok(), "still the note's");
        // Nothing stored that a backup's check would refuse.
        assert_eq!(count(&c, "SELECT COUNT(*) FROM wall_items WHERE NOT (x BETWEEN -1e7 AND 1e7 AND y BETWEEN -1e7 AND 1e7 AND w BETWEEN 0 AND 1e7 AND h BETWEEN 0 AND 1e7)"), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A row's group stamp never goes back (extra round, audit L1): one far ahead of this
    /// computer's clock (a restored backup's, written while the clock was wrong), changed, gets a
    /// stamp above it, in every group and for threads too; the clock itself stays where it was.
    #[test]
    fn a_rows_stamps_only_ever_rise_even_from_far_ahead() {
        let mut h = Hlc::new(7);
        let now = 1_800_000_000_000;
        let far = format!("{:013}.0003.0000beef", now + 3 * DRIFT_MAX);
        assert_eq!(h.above(now, &far), format!("{:013}.0004.00000007", now + 3 * DRIFT_MAX));
        assert_eq!(h.next(now), format!("{now:013}.0001.00000007"), "the clock never took it");
        assert_eq!(h.above(now, &format!("{:013}.ffff.0000beef", now + 5)), format!("{:013}.0000.00000007", now + 6), "rolled over");
        assert_eq!(h.above(now, "0000000000001.0000.00000001"), format!("{now:013}.0003.00000007"), "below: the clock's");
        assert_eq!(h.above(now, "not a stamp"), format!("{now:013}.0004.00000007"));
        let c = conn();
        let w = one(&c, words("main:work", "Far")).unwrap();
        let x = one(&c, words("main:work", "Other")).unwrap();
        let ahead = format!("{:013}.0003.0000beef", db::now_ms() + 3 * DRIFT_MAX);
        c.execute("UPDATE wall_items SET spot_at = ?2, z_at = ?2, body_at = ?2, gone_at = ?2 WHERE id = ?1", params![w.id, ahead]).unwrap();
        one(&c, WallPatch { spot: Some(spot(5.0, 5.0)), z: Some(3.0), body: Some(ItemBody { text: Some("Moved".into()), style: json!({}) }), ..change(&w.id) }).unwrap();
        let s = stamps(&c, &w.id);
        for g in [&s.spot, &s.z, &s.body] {
            assert!(*g > ahead, "{g}");
        }
        one(&c, WallPatch { gone: Some(true), ..change(&w.id) }).unwrap();
        assert!(stamps(&c, &w.id).gone > ahead);
        assert!(stamp() < ahead, "the clock stays near this computer's");
        let thread = write(&c, &[], &[LinkPatch { board: Some("main:work".into()), from_item: Some(w.id.clone()), to_item: Some(x.id.clone()), body: Some(LinkBody { kind: "line".into(), label: "".into(), remind: false, bend: json!({}) }), ..Default::default() }]).unwrap().links.remove(0);
        c.execute("UPDATE wall_links SET body_at = ?2, gone_at = ?2 WHERE id = ?1", params![thread.id, ahead]).unwrap();
        write(&c, &[], &[LinkPatch { body: Some(LinkBody { kind: "line".into(), label: "x".into(), remind: false, bend: json!({}) }), gone: Some(true), id: Some(thread.id.clone()), ..Default::default() }]).unwrap();
        let t = get_link_row(&c, &thread.id).unwrap().unwrap().at;
        assert!(t.body > ahead && t.gone > ahead);
        // The clock seeded within a day of the last ms a stamp can hold: still every stamp seen.
        assert_eq!(highest_stamp(&c, MS_MAX - 10).unwrap().map(|s| s > ahead), Some(true));
    }

    /// A merge holds a group the other computer stamped far ahead of this one's clock (extra
    /// round, audit L1), until this clock comes near it; within the day it wins as any other.
    #[test]
    fn a_merge_holds_a_stamp_far_ahead_until_the_clock_nears_it() {
        let far = format!("{:013}.0000.00000002", NOW + 3 * DRIFT_MAX);
        let here = row("A", 10.0, [T2, T1, T1, T1]);
        let there = row("A", 99.0, [far.as_str(), T1, T1, T1]);
        assert_eq!(merge_item(&here, &there, NOW).item.x, 10.0, "held");
        assert_eq!(merge_item(&here, &there, NOW + 2 * DRIFT_MAX + 1).item.x, 99.0, "near now: it wins");
        // A real change made here later still wins over the far one held: it was never taken in.
        let later = row("A", 20.0, [T3, T1, T1, T1]);
        assert_eq!(merge_item(&merge_item(&later, &there, NOW), &here, NOW).item.x, 20.0);
        let l = |label: &str, at: &str| LinkRow {
            link: WallLink { id: "L".into(), board: "main:work".into(), from_item: "A".into(), to_item: "B".into(), kind: "line".into(), label: label.into(), remind: false, bend: json!({}), created_at: 1, deleted_at: None },
            at: LinkStamps { body: at.into(), gone: T1.into() },
        };
        assert_eq!(merge_link(&l("here", T2), &l("far", &far), NOW).link.label, "here");
    }

    /// Rows out of bounds but finite (a crafted backup, an older build's slip) are made right
    /// when the file is opened (extra round, audit M1), never the whole backup refused: a spot
    /// back to the world's edge, z and rotation finite, a nonsense size within bounds and, on a
    /// live row, taken off its wall. Each change stamped above the row's own; twice: nothing more.
    #[test]
    fn rows_out_of_bounds_are_made_right_when_opened() {
        let c = conn();
        let ids: Vec<String> = (0..5).map(|i| one(&c, words("main:work", &format!("w{i}"))).unwrap().id).collect();
        let fine = stamps(&c, &ids[4]);
        let set = |id: &str, sql: &str| c.execute(&format!("UPDATE wall_items SET {sql} WHERE id = ?1"), [id]).unwrap();
        set(&ids[0], "x = 2e7, y = -3e7");
        set(&ids[1], "z = 9e999, rotation = -9e999");
        set(&ids[2], "w = -5");
        set(&ids[3], "h = 2e7, deleted_at = 1");
        let before: Vec<Stamps> = ids.iter().map(|id| stamps(&c, id)).collect();
        mend(&c).unwrap();
        let r = |i: usize| get_row(&c, &ids[i]).unwrap().unwrap();
        assert_eq!((r(0).item.x, r(0).item.y, r(0).item.deleted_at), (WORLD_MAX, -WORLD_MAX, None));
        assert!(r(0).at.spot > before[0].spot && r(0).at.z == before[0].z);
        assert_eq!((r(1).item.z, r(1).item.rotation), (f64::MAX, 0.0));
        assert!(r(1).at.z > before[1].z && r(1).at.spot > before[1].spot);
        assert_eq!((r(2).item.w, r(2).item.deleted_at.is_some()), (0.0, true), "nonsense size: off its wall");
        assert!(r(2).at.gone > before[2].gone);
        assert_eq!((r(3).item.h, r(3).item.deleted_at), (WORLD_MAX, Some(1)), "tombstoned: in bounds, still gone");
        assert_eq!(r(3).at.gone, before[3].gone);
        assert_eq!(stamps(&c, &ids[4]), fine, "the rest untouched");
        let all = |c: &Connection| c.prepare("SELECT spot_at || z_at || gone_at FROM wall_items ORDER BY id").unwrap().query_map([], |r| r.get::<_, String>(0)).unwrap().map(|r| r.unwrap()).collect::<Vec<_>>();
        let once = all(&c);
        mend(&c).unwrap();
        assert_eq!(all(&c), once);
        // At each start (`db::migrate`) too.
        set(&ids[0], "x = -4e7");
        db::migrate(&c).unwrap();
        assert_eq!(r(0).item.x, -WORLD_MAX);
    }

    /// The Undo of "Taken out of the note" for a picture of a line deleted since: back as the
    /// note's own picture (as a line put away leaves its pictures), never SQLite's words.
    #[test]
    fn a_picture_back_in_its_note_whose_line_is_gone_is_the_notes_own() {
        let dir = temp("pin-line-gone");
        let c = conn();
        let n = note(&c, "Trip");
        let line = db::create_item(&c, db::NewItem { note_id: n, kind: "task", text: "Pack", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
        let file = Imported::of_file(&picture_file(&dir, "1-0.png", 80, 40));
        let snap = db::add_picture(&c, n, Some(line.id), &file.path).unwrap();
        let out = unpin(&c, snap.id, "main:work", 0.0, 0.0, 80.0, None, Some(&file)).unwrap().items.remove(0);
        db::delete_item(&c, line.id).unwrap();
        let back = pin(&c, &out.id, n, Some(&snap)).unwrap();
        assert_eq!((back.id, back.note_id, back.item_id, back.sort), (snap.id, n, None, snap.sort));
        assert!(get_row(&c, &out.id).unwrap().unwrap().item.deleted_at.is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The notes still load when the walls can't be read, and say so (`walls_read`): the page
    /// then keeps its rows and prunes nothing the threads decide.
    #[test]
    fn the_notes_say_whether_the_walls_were_read() {
        let c = conn();
        let n = note(&c, "Hub");
        one(&c, new_note_row("main:work", n, spot(0.0, 0.0))).unwrap();
        let all = db::load_all(&c).unwrap();
        assert!(all.walls_read && all.wall_items.len() == 1);
        c.execute_batch("DROP TABLE wall_items; CREATE TABLE wall_items (id TEXT PRIMARY KEY);").unwrap();
        let all = db::load_all(&c).unwrap();
        assert!(!all.walls_read && all.wall_items.is_empty() && all.notes.len() == 1);
    }

    /// And whether the boards were (extra round, audit L2): without them, the page prunes no
    /// board's side, camera or Calendar filter.
    #[test]
    fn the_notes_say_whether_the_boards_were_read() {
        let c = conn();
        note(&c, "Hub");
        crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        let all = db::load_all(&c).unwrap();
        assert!(all.places_read && all.places.len() == 1);
        c.execute_batch("PRAGMA foreign_keys = OFF; DROP TABLE places;").unwrap();
        let all = db::load_all(&c).unwrap();
        assert!(!all.places_read && all.places.is_empty() && all.notes.len() == 1 && all.walls_read);
    }

    #[test]
    fn prune_tombstones_what_is_gone_and_keeps_the_rest() {
        let c = conn();
        let (kept, archived, deleted) = (note(&c, "Kept"), note(&c, "Old"), note(&c, "Gone"));
        c.execute("UPDATE notes SET archived = 1 WHERE id = ?1", [archived]).unwrap();
        let board = crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        let gone_board = crate::places::create(&c, "work", "board", None, "Old site", None).unwrap();
        let (b, g) = (board.id.to_string(), gone_board.id.to_string());
        let rows = write(
            &c,
            &[
                new_note_row(&b, kept, spot(0.0, 0.0)),
                new_note_row(&b, archived, spot(0.0, 0.0)),
                new_note_row(&b, deleted, spot(0.0, 0.0)),
                new_note_row(&g, kept, spot(0.0, 0.0)),
                new_note_row(&g, archived, spot(0.0, 0.0)),
                words("main:work", "Main"),
            ],
            &[],
        )
        .unwrap()
        .items;
        let thread = |from: &WallItem, to: &WallItem| LinkPatch {
            board: Some(from.board.clone()),
            from_item: Some(from.id.clone()),
            to_item: Some(to.id.clone()),
            body: Some(LinkBody { kind: "then".into(), label: "".into(), remind: false, bend: json!({}) }),
            ..Default::default()
        };
        let links = write(&c, &[], &[thread(&rows[0], &rows[2]), thread(&rows[3], &rows[4])]).unwrap().links;
        // A key Dobo doesn't know (a newer one's): left as it is.
        c.execute("UPDATE wall_items SET board = 'later:kind' WHERE id = ?1", [&rows[5].id]).unwrap();
        db::delete_note(&c, deleted).unwrap();
        c.execute("DELETE FROM places WHERE id = ?1", [gone_board.id]).unwrap();
        let before = stamps(&c, &rows[0].id);
        prune(&c).unwrap();
        let alive: Vec<String> = live(&c).unwrap().0.into_iter().map(|i| i.id).collect();
        assert_eq!(alive.iter().collect::<std::collections::HashSet<_>>(), [&rows[0].id, &rows[1].id, &rows[5].id].into_iter().collect());
        for gone in [&rows[2], &rows[3], &rows[4]] {
            let r = get_row(&c, &gone.id).unwrap().unwrap();
            assert!(r.item.deleted_at.is_some() && r.at.gone > before.gone, "tombstoned and stamped");
        }
        assert_eq!(stamps(&c, &rows[0].id), before, "the rest untouched");
        // The gone board's threads go; the one whose end's note went stays (the page hides it).
        let live_links: Vec<String> = live(&c).unwrap().1.into_iter().map(|l| l.id).collect();
        assert_eq!(live_links, [links[0].id.clone()]);
        // Again: nothing more.
        let all = |c: &Connection| c.prepare("SELECT id, gone_at FROM wall_items ORDER BY id").unwrap().query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).unwrap().map(|r| r.unwrap()).collect::<Vec<_>>();
        let once = all(&c);
        prune(&c).unwrap();
        assert_eq!(all(&c), once);
    }

    #[test]
    fn the_live_wall_pictures_are_known_or_it_is_an_error() {
        let dir = temp("used");
        let c = conn();
        let file = Imported::of_file(&picture_file(&dir, "1-0.png", 10, 10));
        let row = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        let gone = add_picture(&c, "main:work", 0.0, 0.0, &Imported::of_file(&picture_file(&dir, "2-0.png", 10, 10))).unwrap();
        one(&c, WallPatch { gone: Some(true), ..change(&gone.id) }).unwrap();
        assert_eq!(live_picture_paths(&c).unwrap(), vec![row.path.clone().unwrap()], "live rows only");
        // A file without the tables (put aside by 1.4): none, never an error.
        c.execute_batch("DROP TABLE wall_items; DROP TABLE wall_links;").unwrap();
        assert!(live_picture_paths(&c).unwrap().is_empty());
        // A table that can't be read as Dobo makes it: an error.
        c.execute_batch("CREATE TABLE wall_items (id TEXT PRIMARY KEY);").unwrap();
        assert!(live_picture_paths(&c).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn row(id: &str, x: f64, at: [&str; 4]) -> ItemRow {
        ItemRow {
            item: WallItem {
                id: id.into(),
                board: "main:work".into(),
                kind: "note".into(),
                note_id: Some(1),
                path: None,
                sha256: None,
                px_w: None,
                px_h: None,
                text: None,
                x,
                y: 0.0,
                w: 300.0,
                h: 0.0,
                rotation: 0.0,
                z: 0.0,
                style: json!({}),
                created_at: 1,
                deleted_at: None,
                ladder: None,
            },
            at: Stamps { spot: at[0].into(), z: at[1].into(), body: at[2].into(), gone: at[3].into() },
        }
    }

    const T1: &str = "0000000001000.0000.00000001";
    const T2: &str = "0000000002000.0000.00000002";
    const T3: &str = "0000000003000.0000.00000001";
    /// This computer's clock in the merge tests: every stamp above within the day.
    const NOW: i64 = 10_000;

    #[test]
    fn merging_is_per_group_in_any_order_any_number_of_times() {
        // Here: moved (T2) and its words changed; there: brought up (z, T3) and its style changed
        // later (T3).
        let mut here = row("A", 50.0, [T2, T1, T2, T1]);
        here.item.text = Some("here".into());
        let mut there = row("A", 10.0, [T1, T3, T3, T1]);
        there.item.z = 4.0;
        there.item.text = Some("there".into());
        let m = merge_item(&here, &there, NOW);
        assert_eq!(m, merge_item(&there, &here, NOW), "either way round");
        assert_eq!(merge_item(&m, &there, NOW), m, "again: the same");
        assert_eq!(merge_item(&m, &m, NOW), m);
        assert_eq!(merge_item(&merge_item(&here, &there, NOW), &m, NOW), m);
        assert_eq!((m.item.x, m.item.z, m.item.text.as_deref()), (50.0, 4.0, Some("there")));
        assert_eq!(m.at, Stamps { spot: T2.into(), z: T3.into(), body: T3.into(), gone: T1.into() });
        // A tombstone against an edit (other groups): deleted, at the newer spot.
        let mut deleted = row("A", 0.0, [T1, T1, T1, T3]);
        deleted.item.deleted_at = Some(3000);
        let moved = row("A", 77.0, [T2, T1, T1, T1]);
        for m in [merge_item(&deleted, &moved, NOW), merge_item(&moved, &deleted, NOW)] {
            assert_eq!((m.item.deleted_at, m.item.x), (Some(3000), 77.0));
        }
        // The same stamp twice (a forged copy): still the same either way.
        let odd = row("A", 99.0, [T2, T1, T2, T1]);
        assert_eq!(merge_item(&here, &odd, NOW), merge_item(&odd, &here, NOW));
    }

    /// What is this computer's own (where it keeps the file, the rungs it made) comes from the
    /// local copy, always the first; the groups are the same either way round, and `created_at`
    /// the lower one.
    #[test]
    fn a_merge_keeps_this_computers_own_path_and_ladder() {
        let mut local = row("P", 10.0, [T1, T3, T1, T1]);
        (local.item.kind, local.item.path, local.item.ladder, local.item.created_at) = ("picture".into(), Some(r"D:\Dobo\data\pictures\1-0.jpg".into()), Some(vec![256]), 5);
        let mut remote = row("P", 80.0, [T2, T1, T1, T1]);
        (remote.item.kind, remote.item.path, remote.item.ladder, remote.item.created_at) = ("picture".into(), Some(r"C:\Users\Ana\AppData\Roaming\com.sookera.ztodo\pictures\1-0.jpg".into()), None, 3);
        let here = merge_item(&local, &remote, NOW);
        let there = merge_item(&remote, &local, NOW);
        assert_eq!((here.item.path.as_deref(), here.item.ladder.as_deref()), (local.item.path.as_deref(), Some(&[256][..])));
        assert_eq!(there.item.path, remote.item.path, "(each computer merges as local, remote)");
        assert_eq!((here.item.x, here.item.z, here.item.created_at, &here.at), (there.item.x, there.item.z, there.item.created_at, &there.at));
        assert_eq!((here.item.x, here.item.created_at), (80.0, 3));
    }

    #[test]
    fn threads_merge_per_group_too() {
        let l = |label: &str, at: [&str; 2], deleted: Option<i64>| LinkRow {
            link: WallLink {
                id: "L".into(),
                board: "main:work".into(),
                from_item: "A".into(),
                to_item: "B".into(),
                kind: "then".into(),
                label: label.into(),
                remind: false,
                bend: json!({}),
                created_at: 1,
                deleted_at: deleted,
            },
            at: LinkStamps { body: at[0].into(), gone: at[1].into() },
        };
        let renamed = l("Ship", [T3, T1], None);
        let deleted = l("", [T1, T2], Some(2000));
        let m = merge_link(&renamed, &deleted, NOW);
        assert_eq!(m, merge_link(&deleted, &renamed, NOW));
        assert_eq!(merge_link(&m, &renamed, NOW), m);
        assert_eq!((m.link.label.as_str(), m.link.deleted_at), ("Ship", Some(2000)));
    }

    #[test]
    fn two_live_rows_for_one_note_keep_the_lower_id() {
        let mut rows = vec![row("01B", 0.0, [T1; 4]), row("01A", 0.0, [T1; 4]), row("01C", 0.0, [T1; 4])];
        rows[2].item.note_id = Some(2);
        let mut n = 0;
        keep_lower(&mut rows, 5, || {
            n += 1;
            T3.into()
        });
        assert_eq!(n, 1);
        assert_eq!((rows[0].item.deleted_at, rows[0].at.gone.as_str()), (Some(5), T3));
        assert_eq!((rows[1].item.deleted_at, rows[2].item.deleted_at), (None, None));
    }

    // ---- The pencil (W9) ----

    fn stroke(board: &str, on: &str, points: Value, colour: &str) -> WallPatch {
        WallPatch {
            board: Some(board.into()),
            kind: Some("ink".into()),
            spot: Some(Spot { x: 0.0, y: 0.0, w: 0.0, h: 0.0, rotation: 0.0 }),
            body: Some(ItemBody { text: None, style: json!({ "on": on, "points": points, "colour": colour, "size": 0.01 }) }),
            ..Default::default()
        }
    }

    /// A stroke is its own row, kind "ink", on a live picture of its own wall; its style checked.
    #[test]
    fn a_stroke_is_drawn_on_a_live_picture_of_its_wall() {
        let dir = temp("ink");
        let c = conn();
        let file = Imported::of_file(&picture_file(&dir, "9-0.png", 400, 200));
        let pic = add_picture_as(&c, "main:work", 200.0, 100.0, &file, Came::File("Site.png")).unwrap();
        let s = one(&c, stroke("main:work", &pic.id, json!([0.1, 0.2, 0.3, 0.4]), "Sky")).unwrap();
        assert_eq!((s.kind.as_str(), s.style["on"].as_str(), s.style["colour"].as_str(), s.z), ("ink", Some(pic.id.as_str()), Some("Sky"), pic.z + 1.0));
        // A dot: one point. The most points kept, and one past them.
        one(&c, stroke("main:work", &pic.id, json!([0.5, 0.5]), "ink")).unwrap();
        let many: Vec<f64> = (0..INK_POINTS_MAX * 2).map(|i| (i % 100) as f64 / 100.0).collect();
        one(&c, stroke("main:work", &pic.id, json!(many), "ink")).unwrap();
        let more: Vec<f64> = (0..INK_POINTS_MAX * 2 + 2).map(|_| 0.5).collect();
        let bad = |p: WallPatch| one(&c, p).unwrap_err();
        assert_eq!(bad(stroke("main:work", &pic.id, json!(more), "ink")), refused());
        // Points: pairs of finite numbers, at least one pair; a colour; a size above 0, at most 1.
        for points in [json!([]), json!([0.1]), json!([0.1, 0.2, 0.3]), json!([0.1, "x"]), json!([0.1, null]), json!("0.1, 0.2"), json!([f64::INFINITY, 0.0])] {
            assert_eq!(bad(stroke("main:work", &pic.id, points, "ink")), refused());
        }
        assert_eq!(bad(stroke("main:work", &pic.id, json!([0.1, 0.2]), "")), refused());
        assert_eq!(bad(stroke("main:work", &pic.id, json!([0.1, 0.2]), &"x".repeat(33))), refused());
        for size in [json!(0), json!(-1), json!(1.5), json!("big")] {
            let mut p = stroke("main:work", &pic.id, json!([0.1, 0.2]), "ink");
            p.body.as_mut().unwrap().style["size"] = size;
            assert_eq!(bad(p), refused());
        }
        let mut none = stroke("main:work", &pic.id, json!([0.1, 0.2]), "ink");
        none.body = None;
        assert_eq!(bad(none), refused());
        let mut no_on = stroke("main:work", &pic.id, json!([0.1, 0.2]), "ink");
        no_on.body.as_mut().unwrap().style.as_object_mut().unwrap().remove("on");
        assert_eq!(bad(no_on), refused());
        // On a picture: live, of the same wall; never words, never one gone, never another wall's.
        let w = one(&c, words("main:work", "Hi")).unwrap();
        assert_eq!(bad(stroke("main:work", &w.id, json!([0.1, 0.2]), "ink")), gone_picture());
        assert_eq!(bad(stroke("main:personal", &pic.id, json!([0.1, 0.2]), "ink")), gone_picture());
        assert_eq!(bad(stroke("main:work", "nope", json!([0.1, 0.2]), "ink")), gone_picture());
        let other = add_picture_as(&c, "main:work", 0.0, 0.0, &file, Came::Pasted).unwrap();
        one(&c, WallPatch { gone: Some(true), ..change(&other.id) }).unwrap();
        assert_eq!(bad(stroke("main:work", &other.id, json!([0.1, 0.2]), "ink")), gone_picture());
        // Its body changed (a merge, later): checked the same.
        let mut body = ItemBody { text: None, style: json!({ "on": pic.id, "points": [0.2, 0.2, 0.9, 0.9], "colour": "Rose" }) };
        assert_eq!(one(&c, WallPatch { body: Some(ItemBody { text: None, style: json!({ "on": pic.id, "points": [0.2], "colour": "Rose" }) }), ..change(&s.id) }).unwrap_err(), refused());
        let changed = one(&c, WallPatch { body: Some(std::mem::take(&mut body)), ..change(&s.id) }).unwrap();
        assert_eq!(changed.style["colour"], "Rose");
        // Erased and back (Undo): a tombstone, as any row.
        assert!(one(&c, WallPatch { gone: Some(true), ..change(&s.id) }).unwrap().deleted_at.is_some());
        assert!(one(&c, WallPatch { gone: Some(false), ..change(&s.id) }).unwrap().deleted_at.is_none());
        // Never a thread's end: a thread goes to its picture.
        let t = LinkPatch {
            board: Some("main:work".into()),
            from_item: Some(w.id.clone()),
            to_item: Some(s.id.clone()),
            body: Some(LinkBody { kind: "line".into(), label: "".into(), remind: false, bend: json!({}) }),
            ..Default::default()
        };
        assert_eq!(write(&c, &[], &[t]).unwrap_err(), odd_thread());
        // Read with the rest (the page draws them; the clean-up's picture files never count them).
        assert_eq!(live(&c).unwrap().0.iter().filter(|r| r.kind == "ink").count(), 3);
        assert_eq!(live_picture_paths(&c).unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Alt + drag: a picture's copy brings its live strokes, onto the copy, answered after the rows
    /// sent; Undo takes them with it (their ids are in the answer).
    #[test]
    fn a_pictures_copy_brings_its_strokes() {
        let dir = temp("ink-copy");
        let c = conn();
        let file = Imported::of_file(&picture_file(&dir, "9-1.png", 400, 200));
        let pic = add_picture_as(&c, "main:work", 200.0, 100.0, &file, Came::Pasted).unwrap();
        let elsewhere = add_picture_as(&c, "main:work", 900.0, 100.0, &file, Came::Pasted).unwrap();
        let a = one(&c, stroke("main:work", &pic.id, json!([0.1, 0.1, 0.2, 0.2]), "Sky")).unwrap();
        let b = one(&c, stroke("main:work", &pic.id, json!([0.3, 0.3]), "ink")).unwrap();
        let gone = one(&c, stroke("main:work", &pic.id, json!([0.6, 0.6]), "Rose")).unwrap();
        one(&c, WallPatch { gone: Some(true), ..change(&gone.id) }).unwrap();
        one(&c, stroke("main:work", &elsewhere.id, json!([0.4, 0.4]), "Sage")).unwrap();
        let copy = WallPatch { copy_of: Some(pic.id.clone()), board: Some("main:work".into()), spot: Some(spot(700.0, 0.0)), ..Default::default() };
        let saved = write(&c, &[copy, words("main:work", "After")], &[]).unwrap().items;
        assert_eq!(saved.len(), 4);
        assert_eq!((saved[0].kind.as_str(), saved[1].kind.as_str()), ("picture", "words"));
        let made = &saved[2..];
        assert!(made.iter().all(|r| r.kind == "ink" && r.style["on"] == saved[0].id && r.deleted_at.is_none()));
        assert_eq!(made.iter().map(|r| r.style["points"].clone()).collect::<Vec<_>>(), vec![a.style["points"].clone(), b.style["points"].clone()], "in their order");
        assert!(made[0].z < made[1].z && made[0].z > saved[0].z);
        assert_eq!((made[0].style["colour"].as_str(), made[0].style["size"].as_f64()), (Some("Sky"), Some(0.01)));
        // The first picture's own strokes stay its own.
        assert_eq!(strokes_on(&c, &pic.id, "main:work").unwrap().len(), 2);
        assert_eq!(strokes_on(&c, &saved[0].id, "main:work").unwrap().len(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// At the start: strokes whose picture is gone (deleted, put in a note, never there, or its
    /// board gone) are tombstoned; one whose style can't be read is left; strokes of a live
    /// picture stay.
    #[test]
    fn prune_tombstones_strokes_whose_picture_is_gone() {
        let dir = temp("ink-prune");
        let c = conn();
        let file = Imported::of_file(&picture_file(&dir, "9-2.png", 400, 200));
        let board = crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        let b = board.id.to_string();
        let kept = add_picture_as(&c, "main:work", 0.0, 0.0, &file, Came::Pasted).unwrap();
        let deleted = add_picture_as(&c, "main:work", 0.0, 0.0, &file, Came::Pasted).unwrap();
        let on_board = add_picture_as(&c, &b, 0.0, 0.0, &file, Came::Pasted).unwrap();
        let s1 = one(&c, stroke("main:work", &kept.id, json!([0.1, 0.1]), "ink")).unwrap();
        let s2 = one(&c, stroke("main:work", &deleted.id, json!([0.1, 0.1]), "ink")).unwrap();
        let s3 = one(&c, stroke(&b, &on_board.id, json!([0.1, 0.1]), "ink")).unwrap();
        let s4 = one(&c, stroke("main:work", &kept.id, json!([0.2, 0.2]), "ink")).unwrap();
        let s5 = one(&c, stroke("main:work", &kept.id, json!([0.3, 0.3]), "ink")).unwrap();
        one(&c, WallPatch { gone: Some(true), ..change(&deleted.id) }).unwrap();
        // (One whose picture was never there; one whose style a newer Dobo wrote otherwise.)
        c.execute("UPDATE wall_items SET style = ?2 WHERE id = ?1", params![s4.id, json!({ "on": "nowhere", "points": [0.2, 0.2], "colour": "ink" }).to_string()]).unwrap();
        c.execute("UPDATE wall_items SET style = 'not json' WHERE id = ?1", [&s5.id]).unwrap();
        c.execute("DELETE FROM places WHERE id = ?1", [board.id]).unwrap();
        let before = stamps(&c, &s2.id);
        prune(&c).unwrap();
        let alive: std::collections::HashSet<String> = live(&c).unwrap().0.into_iter().map(|i| i.id).collect();
        assert!(alive.contains(&s1.id) && alive.contains(&s5.id) && alive.contains(&kept.id));
        for gone in [&s2.id, &s3.id, &s4.id] {
            let r = get_row(&c, gone).unwrap().unwrap();
            assert!(r.item.deleted_at.is_some() && r.at.gone > before.gone, "tombstoned and stamped");
        }
        // Twice: nothing more.
        prune(&c).unwrap();
        assert_eq!(live(&c).unwrap().0.len(), alive.len());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A picture put in a note keeps its strokes for when it comes back (W9 fix round, audit M4):
    /// live on its tombstoned row, kept by `prune` while a note uses its file (a restart between),
    /// and moved onto the new row it comes back as, in the same transaction, each a stamped body
    /// change, answered after the row. Its Undo and Redo keep them on that row. Only the newest
    /// row of that file on that wall that went with strokes still on it gives them.
    #[test]
    fn a_picture_put_in_a_note_keeps_its_strokes_for_when_it_comes_back() {
        let dir = temp("ink-pin");
        let c = conn();
        let n = note(&c, "Site");
        let file = Imported::of_file(&picture_file(&dir, "9-3.png", 400, 200));
        let pic = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        let a = one(&c, stroke("main:work", &pic.id, json!([0.1, 0.1, 0.4, 0.4]), "Sky")).unwrap();
        let b = one(&c, stroke("main:work", &pic.id, json!([0.5, 0.5]), "ink")).unwrap();
        // (An older row of that file, removed with its strokes, and another wall's: never theirs.)
        let older = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        let o = one(&c, stroke("main:work", &older.id, json!([0.9, 0.9]), "Rose")).unwrap();
        write(&c, &[WallPatch { gone: Some(true), ..change(&older.id) }, WallPatch { gone: Some(true), ..change(&o.id) }], &[]).unwrap();
        let away = add_picture(&c, "main:personal", 0.0, 0.0, &file).unwrap();
        let x = one(&c, stroke("main:personal", &away.id, json!([0.2, 0.2]), "ink")).unwrap();
        // Put in the note: its strokes stay live on its row, hidden; a restart keeps them.
        let p = pin(&c, &pic.id, n, None).unwrap();
        prune(&c).unwrap();
        let live_ids = |c: &Connection| live(c).unwrap().0.into_iter().map(|i| i.id).collect::<std::collections::HashSet<_>>();
        assert!(live_ids(&c).contains(&a.id) && live_ids(&c).contains(&b.id), "kept while a note uses its file");
        let before = stamps(&c, &a.id);
        // Taken out again, as a new row: the strokes come onto it, answered after it.
        let saved = unpin(&c, p.id, "main:work", 100.0, 100.0, 200.0, None, Some(&file)).unwrap();
        let row = &saved.items[0];
        assert_ne!(row.id, pic.id);
        assert_eq!(saved.items[1..].iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![a.id.as_str(), b.id.as_str()], "in their order");
        assert!(saved.items[1..].iter().all(|r| r.style["on"] == row.id.as_str() && r.deleted_at.is_none()));
        assert_eq!(saved.items[1].style["points"], a.style["points"], "the rest of the style kept");
        let after = stamps(&c, &a.id);
        assert!(after.body > before.body && after.spot == before.spot && after.gone == before.gone, "a body change, stamped");
        assert_eq!(strokes_on(&c, &pic.id, "main:work").unwrap().len(), 0);
        assert_eq!(strokes_on(&c, &older.id, "main:work").unwrap().len(), 0, "the removed row's stay gone");
        assert_eq!(strokes_on(&c, &away.id, "main:personal").unwrap()[0].id, x.id, "another wall's stay its own");
        // Its Undo (put back in) and Redo (that row out again): the strokes stay on that row.
        let put = pin(&c, &row.id, n, Some(&p)).unwrap();
        let redo = unpin(&c, put.id, "main:work", 0.0, 0.0, 1.0, Some(&row.id), None).unwrap();
        assert_eq!((redo.items.len(), redo.items[0].id.as_str()), (1, row.id.as_str()));
        assert_eq!(strokes_on(&c, &row.id, "main:work").unwrap().len(), 2);
        // Taken out onto another wall: its strokes go with it, onto that wall (tie round, audit M2:
        // they used to stay behind, then went at the next start); that wall's own stay its own.
        let again = pin(&c, &row.id, n, None).unwrap();
        let there = unpin(&c, again.id, "main:personal", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        assert_eq!(there.items[1..].iter().map(|r| (r.id.as_str(), r.board.as_str())).collect::<Vec<_>>(), vec![(a.id.as_str(), "main:personal"), (b.id.as_str(), "main:personal")]);
        assert_eq!(strokes_on(&c, &row.id, "main:work").unwrap().len(), 0);
        prune(&c).unwrap();
        assert_eq!(strokes_on(&c, &there.items[0].id, "main:personal").unwrap().len(), 2, "kept at the next start");
        assert_eq!(strokes_on(&c, &away.id, "main:personal").unwrap()[0].id, x.id);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// At a restart, the strokes of a picture put in a note stay while a note has its file, and go
    /// once no note does (its note deleted); a picture removed from the wall loses its strokes
    /// even when a note has the same file, as the page takes them with it, and one left behind is
    /// tombstoned only when no note uses the file.
    #[test]
    fn prune_keeps_the_strokes_of_a_picture_in_a_note_until_no_note_has_it() {
        let dir = temp("ink-pin-prune");
        let c = conn();
        let n = note(&c, "Site");
        let file = Imported::of_file(&picture_file(&dir, "9-4.png", 400, 200));
        let other = Imported::of_file(&picture_file(&dir, "9-5.png", 400, 200));
        let pic = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        let lone = add_picture(&c, "main:work", 0.0, 0.0, &other).unwrap();
        let s = one(&c, stroke("main:work", &pic.id, json!([0.1, 0.1]), "ink")).unwrap();
        let t = one(&c, stroke("main:work", &lone.id, json!([0.1, 0.1]), "ink")).unwrap();
        pin(&c, &pic.id, n, None).unwrap();
        // (Its file named the other way round, as Windows takes it: the same file.)
        c.execute("UPDATE pictures SET path = upper(replace(path, '\\', '/'))", []).unwrap();
        one(&c, WallPatch { gone: Some(true), ..change(&lone.id) }).unwrap();
        prune(&c).unwrap();
        prune(&c).unwrap();
        assert!(get_row(&c, &s.id).unwrap().unwrap().item.deleted_at.is_none(), "its file is in a note");
        assert!(get_row(&c, &t.id).unwrap().unwrap().item.deleted_at.is_some(), "no note has its file");
        // Its note deleted: at the next start, no note has its file any more.
        db::delete_note(&c, n).unwrap();
        prune(&c).unwrap();
        assert!(get_row(&c, &s.id).unwrap().unwrap().item.deleted_at.is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A stroke is refused on a picture tombstoned earlier in the same write (all of it rolled
    /// back); a stroke brought back while its picture is gone is let be (an Undo's order), and
    /// `prune` takes it at the next start.
    #[test]
    fn a_stroke_needs_its_picture_live_in_the_same_write() {
        let dir = temp("ink-order");
        let c = conn();
        let file = Imported::of_file(&picture_file(&dir, "9-6.png", 400, 200));
        let pic = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap();
        let s = one(&c, stroke("main:work", &pic.id, json!([0.1, 0.1]), "ink")).unwrap();
        let err = write(&c, &[WallPatch { gone: Some(true), ..change(&pic.id) }, stroke("main:work", &pic.id, json!([0.2, 0.2]), "ink")], &[]).unwrap_err();
        assert_eq!(err, gone_picture());
        assert!(get_row(&c, &pic.id).unwrap().unwrap().item.deleted_at.is_none(), "rolled back");
        assert_eq!(strokes_on(&c, &pic.id, "main:work").unwrap().len(), 1);
        write(&c, &[WallPatch { gone: Some(true), ..change(&pic.id) }, WallPatch { gone: Some(true), ..change(&s.id) }], &[]).unwrap();
        assert!(one(&c, WallPatch { gone: Some(false), ..change(&s.id) }).unwrap().deleted_at.is_none(), "meant: only a body is checked");
        prune(&c).unwrap();
        assert!(get_row(&c, &s.id).unwrap().unwrap().item.deleted_at.is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }
    // ---- W9 extra round: a picture's strokes through every Undo and Redo of put in / take out ----

    /// Where the strokes `ids` are: each live, all on one row (its id).
    fn strokes_row(c: &Connection, ids: &[&str]) -> String {
        let ons: Vec<String> = ids
            .iter()
            .map(|id| {
                let r = get_row(c, id).unwrap().unwrap().item;
                assert!(r.deleted_at.is_none(), "stroke {id} live");
                r.style["on"].as_str().unwrap().to_string()
            })
            .collect();
        assert!(ons.windows(2).all(|w| w[0] == w[1]), "together: {ons:?}");
        ons[0].clone()
    }

    fn is_live(c: &Connection, id: &str) -> bool {
        get_row(c, id).unwrap().unwrap().item.deleted_at.is_none()
    }

    /// Audit H1 (extra round): put in a note, taken out (a new row), then every order of Undo and
    /// Redo of both, a restart (`prune`) between each step: the strokes are always on the row that
    /// shows, or, while the picture is in its note, on the row its note's picture is tied to
    /// (`wall_pinned`), never pruned, and each move answered after the row.
    #[test]
    fn every_undo_and_redo_order_keeps_a_pictures_strokes_with_its_live_row() {
        let dir = temp("ink-h1");
        let c = conn();
        let n = note(&c, "Site");
        let file = Imported::of_file(&picture_file(&dir, "9-7.png", 400, 200));
        let p1 = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap().id;
        let a = one(&c, stroke("main:work", &p1, json!([0.1, 0.1, 0.4, 0.4]), "Sky")).unwrap().id;
        let b = one(&c, stroke("main:work", &p1, json!([0.5, 0.5]), "ink")).unwrap().id;
        let ids = [a.as_str(), b.as_str()];
        let tied = |c: &Connection, pid: i64| pinned_from(c, pid).unwrap();
        // Each step, then a restart: the strokes where they belong, and still there after it.
        let check = |c: &Connection, showing: Option<&str>, note_pic: Option<i64>| {
            for restart in [false, true] {
                if restart {
                    prune(c).unwrap();
                }
                let on = strokes_row(c, &ids);
                match (showing, note_pic) {
                    (Some(row), None) => {
                        assert_eq!(on, row, "on the row that shows");
                        assert!(is_live(c, row));
                    }
                    (None, Some(pid)) => {
                        assert_eq!(Some(on.clone()), tied(c, pid), "on the row its note's picture is tied to");
                        assert!(!is_live(c, &on));
                    }
                    _ => unreachable!(),
                }
            }
        };
        // Put in (P1 → N1).
        let n1 = pin(&c, &p1, n, None).unwrap();
        check(&c, None, Some(n1.id));
        // Taken out: a new row, P2, the strokes onto it (answered after it).
        let out = unpin(&c, n1.id, "main:work", 100.0, 100.0, 200.0, None, Some(&file)).unwrap();
        let p2 = out.items[0].id.clone();
        assert_eq!(out.items.len(), 3);
        check(&c, Some(&p2), None);
        // Undo the take-out: N1 back, P2 gone, the strokes wait on P2.
        let n1 = pin(&c, &p2, n, Some(&n1)).unwrap();
        check(&c, None, Some(n1.id));
        // Undo the put-in: P1 back, WITH its strokes (the regression), answered after it.
        let back = unpin(&c, n1.id, "main:work", 0.0, 0.0, 1.0, Some(&p1), None).unwrap();
        assert_eq!(back.items.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![p1.as_str(), a.as_str(), b.as_str()]);
        check(&c, Some(&p1), None);
        // Redo the put-in, then the take-out: on P2 again.
        let n1 = pin(&c, &p1, n, Some(&n1)).unwrap();
        check(&c, None, Some(n1.id));
        let again = unpin(&c, n1.id, "main:work", 0.0, 0.0, 1.0, Some(&p2), None).unwrap();
        assert_eq!(again.items.len(), 3);
        check(&c, Some(&p2), None);
        // Undo the take-out, Redo it (no step between): on P2.
        let n1 = pin(&c, &p2, n, Some(&n1)).unwrap();
        check(&c, None, Some(n1.id));
        assert_eq!(unpin(&c, n1.id, "main:work", 0.0, 0.0, 1.0, Some(&p2), None).unwrap().items.len(), 1, "already on it: nothing moved");
        check(&c, Some(&p2), None);
        // Undo both again, then Undo the put-in's Redo and Redo it: on P1, then waiting on P1.
        let n1 = pin(&c, &p2, n, Some(&n1)).unwrap();
        unpin(&c, n1.id, "main:work", 0.0, 0.0, 1.0, Some(&p1), None).unwrap();
        check(&c, Some(&p1), None);
        let n1 = pin(&c, &p1, n, Some(&n1)).unwrap();
        check(&c, None, Some(n1.id));
        unpin(&c, n1.id, "main:work", 0.0, 0.0, 1.0, Some(&p1), None).unwrap();
        check(&c, Some(&p1), None);
        // The strokes were only ever moved: none made, none lost.
        assert_eq!(count(&c, "SELECT COUNT(*) FROM wall_items WHERE kind = 'ink'"), 2);
        // Put in again and taken out again (a new row, P3), a restart between: the strokes come.
        let n2 = pin(&c, &p1, n, None).unwrap();
        prune(&c).unwrap();
        let p3 = unpin(&c, n2.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap().items[0].id.clone();
        check(&c, Some(&p3), None);
        // A tie whose picture is gone goes at the next start; the others stay.
        prune(&c).unwrap();
        assert_eq!(count(&c, "SELECT COUNT(*) FROM wall_pinned"), 0, "N1 and N2 both out of their note");
        let n3 = pin(&c, &p3, n, None).unwrap();
        prune(&c).unwrap();
        assert_eq!(tied(&c, n3.id), Some(p3.clone()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Audit L2 (extra round): the same file put in two notes (a picture and its copy, each marked
    /// up its own way): each comes back with its own strokes, by its tie. Put in before ties were
    /// kept (none), the row that went nearest the moment its note's picture was made gives them,
    /// and a row another note's picture is tied to is never taken.
    #[test]
    fn the_same_file_in_two_notes_comes_back_with_its_own_strokes() {
        let dir = temp("ink-l2");
        let c = conn();
        let (na, nb) = (note(&c, "A"), note(&c, "B"));
        let file = Imported::of_file(&picture_file(&dir, "9-8.png", 400, 200));
        let p1 = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap().id;
        let arrows = one(&c, stroke("main:work", &p1, json!([0.1, 0.1]), "ink")).unwrap().id;
        let copy = WallPatch { copy_of: Some(p1.clone()), board: Some("main:work".into()), spot: Some(spot(700.0, 0.0)), ..Default::default() };
        let p3 = write(&c, &[copy], &[]).unwrap().items[0].id.clone();
        // (The copy's strokes: erased, then circled its own way.)
        for s in strokes_on(&c, &p3, "main:work").unwrap() {
            one(&c, WallPatch { gone: Some(true), ..change(&s.id) }).unwrap();
        }
        let circles = one(&c, stroke("main:work", &p3, json!([0.8, 0.8]), "Rose")).unwrap().id;
        let a = pin(&c, &p1, na, None).unwrap();
        let b = pin(&c, &p3, nb, None).unwrap();
        prune(&c).unwrap();
        // By their ties: each its own.
        let out_a = unpin(&c, a.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        assert_eq!(out_a.items[1..].iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![arrows.as_str()]);
        let out_b = unpin(&c, b.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        assert_eq!(out_b.items[1..].iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![circles.as_str()]);
        // Put in before ties were kept: the row that went nearest its note's picture's making.
        let (ra, rb) = (out_a.items[0].id.clone(), out_b.items[0].id.clone());
        let a = pin(&c, &ra, na, None).unwrap();
        let b = pin(&c, &rb, nb, None).unwrap();
        c.execute("DELETE FROM wall_pinned", []).unwrap();
        c.execute("UPDATE pictures SET created_at = ?2 WHERE id = ?1", params![a.id, 1_000]).unwrap();
        c.execute("UPDATE pictures SET created_at = ?2 WHERE id = ?1", params![b.id, 9_000]).unwrap();
        c.execute("UPDATE wall_items SET deleted_at = 1_001 WHERE id = ?1", [&ra]).unwrap();
        c.execute("UPDATE wall_items SET deleted_at = 9_002 WHERE id = ?1", [&rb]).unwrap();
        // (A taken out first: the newest row of that file gone, B's, was the one it got before.)
        let out_a = unpin(&c, a.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        assert_eq!(out_a.items[1..].iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![arrows.as_str()]);
        let out_b = unpin(&c, b.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        assert_eq!(out_b.items[1..].iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![circles.as_str()]);
        // A tied row is never another's: B's row tied to B, A untied takes nothing of B's.
        let b = pin(&c, &out_b.items[0].id, nb, None).unwrap();
        let a = pin(&c, &out_a.items[0].id, na, None).unwrap();
        c.execute("DELETE FROM wall_pinned WHERE picture_id = ?1", [a.id]).unwrap();
        for s in strokes_on(&c, &out_a.items[0].id, "main:work").unwrap() {
            one(&c, WallPatch { gone: Some(true), ..change(&s.id) }).unwrap();
        }
        assert_eq!(unpin(&c, a.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap().items.len(), 1);
        assert_eq!(unpin(&c, b.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap().items[1].id, circles);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Audit M1 (extra round): a picture put in before ties were kept, taken out of its note on a
    /// wall with a long history (hundreds of pictures gone, of other files) and heavy strokes: the
    /// rows of its file are found first, the wall's strokes read once. (Before: every stroke parsed
    /// once per picture gone, ~1.4 s here in a release build.) Timed against one read of every
    /// stroke of the wall on the same machine at the same moment, never a fixed limit, so a loaded
    /// machine or a debug build can't make it fail (tie round, audit L3): the old way was ~400 reads.
    #[test]
    fn a_take_out_on_a_wall_with_a_long_history_reads_its_strokes_once() {
        let dir = temp("ink-m1");
        let c = conn();
        let n = note(&c, "Site");
        let file = Imported::of_file(&picture_file(&dir, "9-9.png", 400, 200));
        let p1 = add_picture(&c, "main:work", 0.0, 0.0, &file).unwrap().id;
        let mine = one(&c, stroke("main:work", &p1, json!([0.1, 0.1]), "ink")).unwrap().id;
        let pic = pin(&c, &p1, n, None).unwrap();
        c.execute("DELETE FROM wall_pinned", []).unwrap();
        // 400 pictures gone, of other files; 200 heavy strokes on 50 live pictures.
        let tx = c.unchecked_transaction().unwrap();
        let heavy: Vec<f64> = (0..INK_POINTS_MAX * 2).map(|i| (i % 997) as f64 / 997.0).collect();
        let style = |on: &str| json!({ "on": on, "points": heavy, "colour": "ink", "size": 0.01 }).to_string();
        for i in 0..450 {
            let gone = i < 400;
            c.execute(
                "INSERT INTO wall_items (id, board, kind, path, x, y, w, h, rotation, z, style, created_at, deleted_at, spot_at, z_at, body_at, gone_at)
                 VALUES (?1, 'main:work', 'picture', ?2, 0, 0, 10, 10, 0, 0, '{}', 1, ?3, 's', 's', 's', 's')",
                params![format!("OLD{i:05}"), format!("C:/x/other-{i}.png"), gone.then_some(5)],
            )
            .unwrap();
        }
        for i in 0..200 {
            c.execute(
                "INSERT INTO wall_items (id, board, kind, x, y, w, h, rotation, z, style, created_at, spot_at, z_at, body_at, gone_at)
                 VALUES (?1, 'main:work', 'ink', 0, 0, 0, 0, 0, 0, ?2, 1, 's', 's', 's', 's')",
                params![format!("INK{i:05}"), style(&format!("OLD{:05}", 400 + i % 50))],
            )
            .unwrap();
        }
        tx.commit().unwrap();
        // One read of every stroke of the wall (the cost of reading them once), the best of three.
        let read_once = (0..3)
            .map(|_| {
                let t = std::time::Instant::now();
                let n: i64 = c
                    .query_row(&format!("SELECT COUNT(DISTINCT {INK_ON}) FROM wall_items WHERE kind = 'ink' AND deleted_at IS NULL AND board = 'main:work'"), [], |r| r.get(0))
                    .unwrap();
                assert_eq!(n, 51);
                t.elapsed()
            })
            .min()
            .unwrap();
        let t = std::time::Instant::now();
        let out = unpin(&c, pic.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        let took = t.elapsed();
        assert_eq!(out.items[1..].iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![mine.as_str()]);
        assert!(took < read_once * 20 + std::time::Duration::from_millis(250), "took {took:?}, one read {read_once:?}");
        // None of its file gone: the strokes never read at all.
        let other = Imported::of_file(&picture_file(&dir, "9-10.png", 400, 200));
        let q = add_picture(&c, "main:work", 0.0, 0.0, &other).unwrap().id;
        let pic = pin(&c, &q, n, None).unwrap();
        c.execute("DELETE FROM wall_pinned", []).unwrap();
        c.execute("UPDATE wall_items SET path = 'C:/x/elsewhere.png' WHERE id = ?1", [&q]).unwrap();
        assert_eq!(went_with_strokes(&c, "main:work", &pic.path, pic.created_at).unwrap(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    // ---- W9 tie round: strokes go with their picture from wall to wall (audit M1, M2, L1, L3) ----

    /// Where the strokes `ids` are: each live, all on one row, all of that row's wall (its id).
    fn strokes_with(c: &Connection, ids: &[&str]) -> (String, String) {
        let on = strokes_row(c, ids);
        let pic = get_row(c, &on).unwrap().unwrap().item;
        for id in ids {
            assert_eq!(get_row(c, id).unwrap().unwrap().item.board, pic.board, "stroke {id} on its picture's wall");
        }
        (on, pic.board)
    }

    /// Audit M1/M2: a marked-up picture put in a note, taken out onto another wall (a board of the
    /// same space), put in again and taken out onto a wall of the other space: its strokes go with
    /// it each time, their board with them; then the four Undos and the four Redos move them back
    /// and forth exactly, a restart (`prune`) after every step, and a wrong wall refused (L1).
    #[test]
    fn a_pictures_strokes_go_with_it_to_another_wall_and_another_space_and_back() {
        let dir = temp("ink-tie-walls");
        let c = conn();
        let n = note(&c, "Site");
        let site = crate::places::create(&c, "work", "board", None, "Site", None).unwrap().id.to_string();
        let (a_wall, b_wall, c_wall) = ("main:work", site.as_str(), "main:personal");
        let file = Imported::of_file(&picture_file(&dir, "9-11.png", 400, 200));
        let p1 = add_picture(&c, a_wall, 0.0, 0.0, &file).unwrap().id;
        let s1 = one(&c, stroke(a_wall, &p1, json!([0.1, 0.1, 0.4, 0.4]), "Sky")).unwrap().id;
        let s2 = one(&c, stroke(a_wall, &p1, json!([0.5, 0.5]), "ink")).unwrap().id;
        let ids = [s1.as_str(), s2.as_str()];
        // Each step, then a restart: on the row that shows (live, of that wall), or waiting on the
        // row its note's picture is tied to; never pruned, never copied.
        let check = |c: &Connection, showing: Option<(&str, &str)>, note_pic: Option<i64>| {
            for restart in [false, true] {
                if restart {
                    prune(c).unwrap();
                }
                let (on, board) = strokes_with(c, &ids);
                match (showing, note_pic) {
                    (Some((row, wall)), None) => {
                        assert_eq!((on.as_str(), board.as_str()), (row, wall), "on the row that shows, of its wall");
                        assert!(is_live(c, row));
                    }
                    (None, Some(pid)) => {
                        assert_eq!(Some(on.clone()), pinned_from(c, pid).unwrap(), "waiting on the tied row");
                        assert!(!is_live(c, &on));
                    }
                    _ => unreachable!(),
                }
                assert_eq!(count(c, "SELECT COUNT(*) FROM wall_items WHERE kind = 'ink'"), 2, "only ever moved");
            }
        };
        let body_at = |c: &Connection| stamps(c, &s1).body;
        // A → note (N1) → B: a new row Q on B, the strokes onto it, answered after it.
        let n1 = pin(&c, &p1, n, None).unwrap();
        check(&c, None, Some(n1.id));
        let before = body_at(&c);
        let out = unpin(&c, n1.id, b_wall, 100.0, 100.0, 200.0, None, Some(&file)).unwrap();
        let q = out.items[0].id.clone();
        assert_eq!(out.items.iter().map(|r| (r.id.as_str(), r.board.as_str())).collect::<Vec<_>>(), vec![(q.as_str(), b_wall), (s1.as_str(), b_wall), (s2.as_str(), b_wall)]);
        assert!(body_at(&c) > before, "the move is a stamped body change");
        check(&c, Some((&q, b_wall)), None);
        // B → note (N2) → C, the other space: a new row R there.
        let n2 = pin(&c, &q, n, None).unwrap();
        check(&c, None, Some(n2.id));
        let r = unpin(&c, n2.id, c_wall, 0.0, 0.0, 120.0, None, Some(&file)).unwrap().items[0].id.clone();
        check(&c, Some((&r, c_wall)), None);
        // Undo the take-out onto C: waiting on R.
        let n2 = pin(&c, &r, n, Some(&n2)).unwrap();
        check(&c, None, Some(n2.id));
        // L1: Q is B's: brought back as a row of A, refused, nothing changed.
        assert!(unpin(&c, n2.id, a_wall, 0.0, 0.0, 1.0, Some(&q), None).is_err());
        assert!(!is_live(&c, &q));
        check(&c, None, Some(n2.id));
        // Undo the put-in from B: Q back WITH the strokes, on B.
        let back = unpin(&c, n2.id, b_wall, 0.0, 0.0, 1.0, Some(&q), None).unwrap();
        assert_eq!(back.items.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![q.as_str(), s1.as_str(), s2.as_str()]);
        check(&c, Some((&q, b_wall)), None);
        // Undo the take-out onto B, then the put-in from A: P1 back on A with them.
        let n1 = pin(&c, &q, n, Some(&n1)).unwrap();
        check(&c, None, Some(n1.id));
        unpin(&c, n1.id, a_wall, 0.0, 0.0, 1.0, Some(&p1), None).unwrap();
        check(&c, Some((&p1, a_wall)), None);
        // The four Redos: B, then C again.
        let n1 = pin(&c, &p1, n, Some(&n1)).unwrap();
        check(&c, None, Some(n1.id));
        unpin(&c, n1.id, b_wall, 0.0, 0.0, 1.0, Some(&q), None).unwrap();
        check(&c, Some((&q, b_wall)), None);
        let n2 = pin(&c, &q, n, Some(&n2)).unwrap();
        check(&c, None, Some(n2.id));
        unpin(&c, n2.id, c_wall, 0.0, 0.0, 1.0, Some(&r), None).unwrap();
        check(&c, Some((&r, c_wall)), None);
        // The stroke steps still name the same rows: erased and brought back by id, on C.
        one(&c, WallPatch { gone: Some(true), ..change(&s2) }).unwrap();
        one(&c, WallPatch { gone: Some(false), ..change(&s2) }).unwrap();
        check(&c, Some((&r, c_wall)), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Audit M2, L3: the strokes of a picture in a note are kept at every start while it is there,
    /// even when the wall it was put in from is gone, and through its note deleted and brought
    /// back by Undo (the tie found again); taken out onto another wall, they come. A note deleted
    /// for good (a restart since, no Undo left): the tie and the strokes go.
    #[test]
    fn a_tie_holds_through_a_gone_wall_and_a_notes_delete_and_its_undo() {
        let dir = temp("ink-tie-gone");
        let c = conn();
        let n = note(&c, "Site");
        let site = crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        let b_wall = site.id.to_string();
        let file = Imported::of_file(&picture_file(&dir, "9-12.png", 400, 200));
        let p1 = add_picture(&c, &b_wall, 0.0, 0.0, &file).unwrap().id;
        let s1 = one(&c, stroke(&b_wall, &p1, json!([0.3, 0.3]), "Rose")).unwrap().id;
        let pic = pin(&c, &p1, n, None).unwrap();
        // The note deleted, then its Undo (`put_back`'s rows, the same ids): its tie is still there.
        let the_note = db::get_note(&c, n).unwrap();
        db::delete_note(&c, n).unwrap();
        assert!(db::get_picture(&c, pic.id).is_err());
        db::restore_rows(&c, std::slice::from_ref(&the_note), &[], std::slice::from_ref(&pic)).unwrap();
        assert_eq!(pinned_from(&c, pic.id).unwrap(), Some(p1.clone()));
        // The board it came from deleted, Dobo restarted twice: the picture's rows there go, its
        // strokes wait for it.
        c.execute("DELETE FROM places WHERE id = ?1", [site.id]).unwrap();
        prune(&c).unwrap();
        prune(&c).unwrap();
        assert!(is_live(&c, &s1), "waits for its picture in the note");
        // Taken out onto the main wall: the stroke comes, on that wall now; kept at the next start.
        let out = unpin(&c, pic.id, "main:work", 0.0, 0.0, 100.0, None, Some(&file)).unwrap();
        assert_eq!(out.items.iter().map(|r| (r.id.as_str(), r.board.as_str())).collect::<Vec<_>>(), vec![(out.items[0].id.as_str(), "main:work"), (s1.as_str(), "main:work")]);
        prune(&c).unwrap();
        assert_eq!(strokes_with(&c, &[&s1]), (out.items[0].id.clone(), "main:work".to_string()));
        // Put in again; its note deleted; a restart (no Undo after it): tie and stroke go.
        let pic = pin(&c, &out.items[0].id, n, None).unwrap();
        db::delete_note(&c, n).unwrap();
        prune(&c).unwrap();
        assert!(!is_live(&c, &s1));
        assert_eq!(pinned_from(&c, pic.id).unwrap(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 1.5.0 audit A1: a note's picture tied to a row keeps that row's strokes and nothing else.
    /// A copy of W (with its own copy of W's stroke) put in a note, W's board deleted: W's stroke
    /// waits for nothing and goes at the next start; the copy's waits. A picture put in before
    /// ties (no tie) still keeps its file's strokes, as before.
    #[test]
    fn a_tied_picture_keeps_only_its_own_rows_strokes() {
        let dir = temp("ink-tie-only");
        let c = conn();
        let n = note(&c, "Site");
        let site = crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        let b_wall = site.id.to_string();
        let file = Imported::of_file(&picture_file(&dir, "9-13.png", 400, 200));
        let w = add_picture(&c, &b_wall, 0.0, 0.0, &file).unwrap().id;
        let s = one(&c, stroke(&b_wall, &w, json!([0.3, 0.3]), "Rose")).unwrap().id;
        // Alt + drag: the copy W' brings its own copy of S.
        let saved = write(&c, &[WallPatch { copy_of: Some(w.clone()), board: Some(b_wall.clone()), spot: Some(spot(700.0, 0.0)), ..Default::default() }], &[]).unwrap();
        let (w2, s2) = (saved.items[0].id.clone(), saved.items[1].id.clone());
        assert_eq!(strokes_with(&c, &[&s2]), (w2.clone(), b_wall.clone()));
        let pic = pin(&c, &w2, n, None).unwrap();
        c.execute("DELETE FROM places WHERE id = ?1", [site.id]).unwrap();
        prune(&c).unwrap();
        assert!(is_live(&c, &s2), "the copy's stroke waits for its picture in the note");
        assert!(!is_live(&c, &s), "W's stroke waits for nothing: the note's picture is tied to W'");
        // The same picture without its tie (put in before ties were kept): its file's strokes wait.
        c.execute("DELETE FROM wall_pinned WHERE picture_id = ?1", [pic.id]).unwrap();
        prune(&c).unwrap();
        assert!(is_live(&c, &s2), "untied: kept while a note has its file");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Tie round: a stroke's board is part of its body group, so a merge takes it with its `on`;
    /// any other row's board is never merged (it never changes).
    #[test]
    fn a_merge_takes_a_strokes_board_with_its_body() {
        let mut here = row("S", 0.0, [T1, T1, T1, T1]);
        here.item.kind = "ink".into();
        here.item.style = json!({ "on": "P1" });
        let mut there = here.clone();
        there.item.board = "7".into();
        there.item.style = json!({ "on": "Q" });
        there.at.body = T2.into();
        for out in [merge_item(&here, &there, NOW), merge_item(&there, &here, NOW)] {
            assert_eq!((out.item.board.as_str(), &out.item.style, out.at.body.as_str()), ("7", &json!({ "on": "Q" }), T2));
        }
        let (mut a, mut b) = (row("N", 0.0, [T1, T1, T1, T1]), row("N", 0.0, [T1, T1, T2, T1]));
        b.item.board = "7".into();
        assert_eq!(merge_item(&a, &b, NOW).item.board, "main:work");
        std::mem::swap(&mut a, &mut b);
        assert_eq!(merge_item(&a, &b, NOW).item.board, "7", "a note's row: this computer's own board, never merged");
    }
}
