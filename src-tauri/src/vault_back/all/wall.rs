// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.5.3 to 1.6.1's own wall.rs: taken from git by take.mjs, never edited by hand.

use super::db::{self, Picture, Result, err};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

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


#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Spot {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub rotation: f64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct WallItem {
    pub id: String,
    pub board: String,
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
    pub style: Value,
    pub created_at: i64,
    pub deleted_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ladder: Option<Vec<u32>>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct WallLink {
    pub id: String,
    pub board: String,
    pub from_item: String,
    pub to_item: String,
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

#[derive(Deserialize, Default)]
pub struct WallPatch {
    pub id: Option<String>,
    pub board: Option<String>,
    pub kind: Option<String>,
    pub copy_of: Option<String>,
    pub note_id: Option<i64>,
    pub spot: Option<Spot>,
    pub z: Option<f64>,
    pub body: Option<ItemBody>,
    pub gone: Option<bool>,
}

#[derive(Deserialize, Default)]
pub struct LinkPatch {
    pub id: Option<String>,
    pub board: Option<String>,
    pub from_item: Option<String>,
    pub to_item: Option<String>,
    pub body: Option<LinkBody>,
    pub gone: Option<bool>,
}

#[derive(Serialize, Debug)]
pub struct WallSaved {
    pub items: Vec<WallItem>,
    pub links: Vec<WallLink>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Stamps {
    pub spot: String,
    pub z: String,
    pub body: String,
    pub gone: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct LinkStamps {
    pub body: String,
    pub gone: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ItemRow {
    pub item: WallItem,
    pub at: Stamps,
}

#[derive(Clone, Debug, PartialEq)]
pub struct LinkRow {
    pub link: WallLink,
    pub at: LinkStamps,
}


fn random_bytes<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    #[cfg(windows)]
    {
        use windows_sys::Win32::Security::Cryptography::{BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom};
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


#[derive(Debug)]
pub struct Hlc {
    ms: i64,
    counter: u32,
    writer: u32,
}

const MS_MAX: i64 = 9_999_999_999_999;

pub const DRIFT_MAX: i64 = 24 * 3600 * 1000;

impl Hlc {
    pub fn new(writer: u32) -> Hlc {
        Hlc { ms: 0, counter: 0, writer }
    }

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

fn parse_stamp(s: &str) -> Option<(i64, u32)> {
    let mut parts = s.split('.');
    let (ms, counter, writer) = (parts.next()?, parts.next()?, parts.next()?);
    let hex = |p: &str, n: usize| p.len() == n && p.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    (parts.next().is_none() && ms.len() == 13 && ms.bytes().all(|b| b.is_ascii_digit()) && hex(counter, 4) && hex(writer, 8))
        .then(|| Some((ms.parse().ok()?, u32::from_str_radix(counter, 16).ok()?)))
        .flatten()
}

static CLOCK: std::sync::Mutex<Option<Hlc>> = std::sync::Mutex::new(None);

fn with_clock<T>(f: impl FnOnce(&mut Hlc) -> T) -> T {
    let mut c = CLOCK.lock().unwrap_or_else(|e| e.into_inner());
    f(c.get_or_insert_with(|| Hlc::new(u32::from_le_bytes(random_bytes::<4>()))))
}

pub fn stamp() -> String {
    with_clock(|h| h.next(db::now_ms()))
}

pub fn stamp_above(prev: &str) -> String {
    with_clock(|h| h.above(db::now_ms(), prev))
}

#[cfg_attr(not(test), allow(dead_code))]
fn far_ahead(stamp: &str, now: i64) -> bool {
    parse_stamp(stamp).is_some_and(|(ms, _)| ms > now.saturating_add(DRIFT_MAX))
}

fn stamp_glob() -> String {
    format!("{}.{}.{}", "[0-9]".repeat(13), "[0-9a-f]".repeat(4), "[0-9a-f]".repeat(8))
}

fn highest_stamp(conn: &Connection, now: i64) -> Result<Option<String>> {
    let has: bool = conn
        .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'wall_items')", [], |r| r.get(0))
        .map_err(err)?;
    if !has {
        return Ok(None);
    }
    let cols = [("wall_items", "spot_at"), ("wall_items", "z_at"), ("wall_items", "body_at"), ("wall_items", "gone_at"), ("wall_links", "body_at"), ("wall_links", "gone_at")];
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

fn seed_from(conn: &Connection, clock: &mut Hlc) -> Result<()> {
    let now = db::now_ms();
    if let Some(s) = highest_stamp(conn, now)? {
        clock.seed(&s, now);
    }
    Ok(())
}

pub fn seed(conn: &Connection) -> Result<()> {
    with_clock(|h| seed_from(conn, h))
}


const ITEM_COLS: &str = "id, board, kind, note_id, path, sha256, px_w, px_h, text, x, y, w, h, rotation, z, style, created_at, deleted_at, spot_at, z_at, body_at, gone_at";
const LINK_COLS: &str = "id, board, from_item, to_item, kind, label, remind, bend, created_at, deleted_at, body_at, gone_at";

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


fn board_ok(conn: &Connection, board: &str) -> Result<bool> {
    if board == "main:work" || board == "main:personal" {
        return Ok(true);
    }
    let Some(id) = place_id(board) else { return Ok(false) };
    conn.query_row("SELECT EXISTS(SELECT 1 FROM places WHERE id = ?1 AND kind = 'board')", [id], |r| r.get(0)).map_err(err)
}

fn place_id(board: &str) -> Option<i64> {
    (!board.is_empty() && board.len() <= 18 && board.bytes().all(|b| b.is_ascii_digit())).then(|| board.parse().ok()).flatten()
}

pub const WORLD_MAX: f64 = 1e7;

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

fn top_z(conn: &Connection, board: &str) -> Result<f64> {
    conn.query_row("SELECT COALESCE(MAX(z) + 1, 0) FROM wall_items WHERE board = ?1", [board], |r| r.get(0)).map_err(err)
}

fn live_note_row(conn: &Connection, board: &str, note_id: i64) -> Result<Option<String>> {
    conn.query_row("SELECT id FROM wall_items WHERE board = ?1 AND note_id = ?2 AND kind = 'note' AND deleted_at IS NULL", params![board, note_id], |r| r.get(0))
        .optional()
        .map_err(err)
}

fn note_exists(conn: &Connection, note_id: i64) -> Result<bool> {
    conn.query_row("SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)", [note_id], |r| r.get(0)).map_err(err)
}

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

fn set_gone(conn: &Connection, id: &str, gone: bool) -> Result<()> {
    gone_in(conn, "wall_items", id, gone)
}

fn gone_in(conn: &Connection, table: &str, id: &str, gone: bool) -> Result<()> {
    let deleted = gone.then(db::now_ms);
    let prev: Option<String> = conn.query_row(&format!("SELECT gone_at FROM {table} WHERE id = ?1"), [id], |r| r.get(0)).optional().map_err(err)?;
    let at = prev.as_deref().map_or_else(stamp, stamp_above);
    conn.execute(&format!("UPDATE {table} SET deleted_at = CASE WHEN ?2 IS NULL THEN NULL ELSE COALESCE(deleted_at, ?2) END, gone_at = ?3 WHERE id = ?1"), params![id, deleted, at])
        .map_err(err)?;
    Ok(())
}

pub fn write(conn: &Connection, items: &[WallPatch], links: &[LinkPatch]) -> Result<WallSaved> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let mut saved = WallSaved { items: Vec::with_capacity(items.len()), links: Vec::with_capacity(links.len()) };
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

pub const INK_POINTS_MAX: usize = 2000;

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

const INK_ON: &str = "CASE WHEN json_valid(style) THEN CASE WHEN json_type(style, '$.on') = 'text' THEN json_extract(style, '$.on') END END";

fn strokes_on(conn: &Connection, id: &str, board: &str) -> Result<Vec<WallItem>> {
    conn.prepare(&format!("SELECT {ITEM_COLS} FROM wall_items WHERE kind = 'ink' AND deleted_at IS NULL AND board = ?1 AND {INK_ON} = ?2 ORDER BY z, id"))
        .and_then(|mut st| st.query_map([board, id], |r| item_from_row(r).map(|x| x.item))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)
}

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

fn check_link_body(b: &LinkBody, from: &WallItem, to: &WallItem) -> Result<String> {
    if !["then", "line"].contains(&b.kind.as_str()) {
        return Err(refused());
    }
    if b.kind == "then" && !(from.kind == "note" && to.kind == "note") {
        return Err(odd_thread());
    }
    if from.kind == "ink" || to.kind == "ink" {
        return Err(odd_thread());
    }
    check_object(&b.bend)
}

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


pub const PICTURE_LONG: f64 = 480.0;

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

    pub fn of_file(path: &str) -> Imported {
        match std::fs::read(path) {
            Ok(bytes) => Imported::of_bytes(path, &bytes),
            Err(_) => Imported { path: path.to_string(), sha256: None, px: None },
        }
    }
}

pub fn import_size(px: Option<(u32, u32)>) -> (f64, f64) {
    match px {
        Some((w, h)) if w > 0 && h > 0 => {
            let scale = (PICTURE_LONG / f64::from(w.max(h))).min(1.0);
            (f64::from(w) * scale, f64::from(h) * scale)
        }
        _ => (320.0, 240.0),
    }
}

fn same_file(a: &str, b: &str) -> bool {
    file_key(a) == file_key(b)
}

fn file_key(s: &str) -> String {
    s.replace('/', "\\").to_lowercase()
}

pub enum Came<'a> {
    File(&'a str),
    Pasted,
}

#[cfg(test)]
pub fn add_picture(conn: &Connection, board: &str, x: f64, y: f64, file: &Imported) -> Result<WallItem> {
    add_picture_as(conn, board, x, y, file, Came::File(""))
}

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
    conn.execute("INSERT OR REPLACE INTO wall_pinned (picture_id, wall_id) VALUES (?1, ?2)", params![p.id, wall_id]).map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(p)
}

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

fn pinned_from(conn: &Connection, picture_id: i64) -> Result<Option<String>> {
    conn.query_row("SELECT wall_id FROM wall_pinned WHERE picture_id = ?1 AND typeof(wall_id) = 'text'", [picture_id], |r| r.get(0)).optional().map_err(err)
}

fn waits_here(conn: &Connection, id: &str, path: &str) -> Result<bool> {
    Ok(get_row(conn, id)?
        .map(|r| r.item)
        .is_some_and(|r| r.kind == "picture" && r.deleted_at.is_some() && r.path.as_deref().is_some_and(|p| same_file(p, path))))
}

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
    for id in orphan_strokes(conn)? {
        set_gone(conn, &id, true)?;
    }
    conn.execute("DELETE FROM wall_pinned WHERE picture_id NOT IN (SELECT id FROM pictures)", []).map_err(err)?;
    tx.commit().map_err(err)
}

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
    let in_notes: std::collections::HashSet<String> = conn
        .prepare("SELECT path FROM pictures WHERE id NOT IN (SELECT picture_id FROM wall_pinned)")
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?
        .iter()
        .map(|p| file_key(p))
        .collect();
    Ok(strokes.into_iter().filter(|(_, path)| !path.as_deref().is_some_and(|p| in_notes.contains(&file_key(p)))).map(|(id, _)| id).collect())
}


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
