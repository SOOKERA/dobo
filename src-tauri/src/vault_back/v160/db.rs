// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.6.0's own db.rs: taken from git by take.mjs, never edited by hand.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub type Result<T> = std::result::Result<T, String>;

pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Note {
    pub id: i64,
    pub title: String,
    pub space: String,
    pub palette: String,
    pub color: String,
    pub sort: f64,
    pub archived: bool,
    pub created_at: i64,
    #[serde(default)]
    pub wide: bool,
    #[serde(default)]
    pub folded: bool,
    #[serde(default = "paper_default")]
    pub paper: String,
    #[serde(default)]
    pub archived_at: Option<i64>,
    #[serde(default)]
    pub done_last: bool,
    #[serde(default)]
    pub board_id: Option<i64>,
    #[serde(default)]
    pub ground: String,
}

fn paper_default() -> String {
    "plain".into()
}

fn alarm_default() -> String {
    "reminder".into()
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Item {
    pub id: i64,
    pub note_id: i64,
    pub kind: String,
    pub text: String,
    pub due_at: Option<i64>,
    pub done_at: Option<i64>,
    pub sort: f64,
    pub created_at: i64,
    #[serde(default)]
    pub parent_id: Option<i64>,
    #[serde(default = "alarm_default")]
    pub alarm: String,
    #[serde(default)]
    pub rhythm: Option<serde_json::Value>,
    #[serde(default)]
    pub link: Option<serde_json::Value>,
    #[serde(default)]
    pub file: Option<String>,
    #[serde(default)]
    pub repeat: Option<serde_json::Value>,

    #[serde(default)]
    pub ring_state: String,
    #[serde(default)]
    pub rings: i64,
    #[serde(default)]
    pub last_ring_at: Option<i64>,
    #[serde(default)]
    pub snooze_until: Option<i64>,
    #[serde(default)]
    pub on_it_at: Option<i64>,
    #[serde(default)]
    pub check_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Picture {
    pub id: i64,
    pub note_id: i64,
    pub item_id: Option<i64>,
    pub path: String,
    pub sort: f64,
    pub created_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumb: Option<crate::thumbs::Thumb>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Done {
    pub id: i64,
    pub item_id: i64,
    pub due_at: Option<i64>,
    pub done_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Place {
    pub id: i64,
    pub space: String,
    pub kind: String,
    pub parent_id: Option<i64>,
    pub name: String,
    pub sort: f64,
    pub created_at: i64,
}

#[derive(Serialize)]
pub struct Everything {
    pub notes: Vec<Note>,
    pub items: Vec<Item>,
    pub pictures: Vec<Picture>,
    pub settings: serde_json::Map<String, serde_json::Value>,
    pub done_log: Vec<Done>,
    pub places: Vec<Place>,
    pub wall_items: Vec<super::wall::WallItem>,
    pub wall_links: Vec<super::wall::WallLink>,
    pub walls_read: bool,
    pub places_read: bool,
    pub things: Vec<super::things::Thing>,
}

#[cfg(test)]
pub fn test_tag() -> String {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    format!("{}-{}-{}", std::process::id(), now_ms(), N.fetch_add(1, std::sync::atomic::Ordering::Relaxed))
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn add_column(conn: &Connection, table: &str, col: &str, decl: &str) -> Result<()> {
    let exists: bool = conn
        .prepare(&format!("SELECT 1 FROM pragma_table_info('{table}') WHERE name = ?1"))
        .and_then(|mut s| s.exists([col]))
        .map_err(err)?;
    if !exists {
        conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {col} {decl}")).map_err(err)?;
    }
    Ok(())
}

pub fn harden(conn: &Connection) -> Result<()> {
    conn.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true).map_err(err)?;
    conn.execute_batch("PRAGMA trusted_schema = OFF").map_err(err)
}

fn on_network(path: &Path) -> bool {
    let s = path.to_string_lossy();
    if s.starts_with(r"\\?\UNC\") || (s.starts_with(r"\\") && !s.starts_with(r"\\?\") && !s.starts_with(r"\\.\")) {
        return true;
    }
    #[cfg(windows)]
    {
        let wide: Vec<u16> = s.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe { windows::Win32::UI::Shell::PathIsNetworkPathW(windows::core::PCWSTR(wide.as_ptr())).as_bool() }
    }
    #[cfg(not(windows))]
    false
}

fn journal_mode(path: &Path) -> &'static str {
    if path != Path::new(":memory:") && on_network(path) { "DELETE" } else { "WAL" }
}

pub fn open(path: &Path) -> Result<Connection> {
    let conn = Connection::open(path).map_err(err)?;
    harden(&conn)?;
    conn.execute_batch(&format!("PRAGMA journal_mode = {};", journal_mode(path))).map_err(err)?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 3000;
         CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            space TEXT NOT NULL DEFAULT 'work',
            palette TEXT NOT NULL DEFAULT 'soft',
            color TEXT NOT NULL DEFAULT 'Paper',
            sort REAL NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
            kind TEXT NOT NULL DEFAULT 'task',
            text TEXT NOT NULL,
            due_at INTEGER,
            done_at INTEGER,
            sort REAL NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS items_note ON items(note_id);
         CREATE TABLE IF NOT EXISTS pictures (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
            path TEXT NOT NULL,
            sort REAL NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
         );",
    )
    .map_err(err)?;
    if path != Path::new(":memory:")
        && !tables_reusing_ids(&conn)?.is_empty()
        && let Some(dir) = path.parent()
    {
        let copy = dir.join("ztodo-before-unique-ids.sqlite");
        if !copy.exists()
            && let Err(e) = conn.execute("VACUUM INTO ?1", [copy.to_string_lossy().to_string()])
        {
            eprintln!("No copy of the notes before giving them unique ids: {e}");
        }
    }
    migrate(&conn)?;
    Ok(conn)
}

const ID_TABLES: [&str; 4] = ["notes", "items", "pictures", "places"];

fn table_sql(conn: &Connection, table: &str) -> Result<Option<String>> {
    conn.query_row("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1", [table], |r| r.get(0)).optional().map_err(err)
}

fn tables_reusing_ids(conn: &Connection) -> Result<Vec<&'static str>> {
    let mut out = vec![];
    for t in ID_TABLES {
        if table_sql(conn, t)?.is_some_and(|sql| !autoincrements(&sql)) {
            out.push(t);
        }
    }
    Ok(out)
}

pub fn autoincrements(sql: &str) -> bool {
    let Ok(c) = Connection::open_in_memory() else { return false };
    let t = sql.trim_start();
    if !t.get(..12).is_some_and(|w| w.eq_ignore_ascii_case("CREATE TABLE")) || c.execute(sql, []).is_err() {
        return false;
    }
    c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence')", [], |r| r.get(0)).unwrap_or(false)
}

fn broken_links(conn: &Connection) -> Result<usize> {
    let mut st = conn.prepare("PRAGMA foreign_key_check").map_err(err)?;
    let n = st.query_map([], |_| Ok(())).map_err(err)?.count();
    Ok(n)
}

pub fn ids_never_reused(conn: &Connection) -> Result<()> {
    let todo = tables_reusing_ids(conn)?;
    if todo.is_empty() {
        return Ok(());
    }
    if !conn.is_autocommit() {
        return Err("not inside a transaction".into());
    }
    conn.execute_batch("PRAGMA foreign_keys = OFF").map_err(err)?;
    let off = conn.query_row("PRAGMA foreign_keys", [], |r| r.get::<_, i64>(0)).map_err(err)? == 0;
    let done = if off { rebuild_with_unique_ids(conn, &todo) } else { Err("the links between tables couldn’t be paused".into()) };
    let on = conn.execute_batch("PRAGMA foreign_keys = ON").map_err(err);
    done.and(on)
}

fn rebuild_with_unique_ids(conn: &Connection, todo: &[&str]) -> Result<()> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let broken = broken_links(conn)?;
    let shape = |t: &str| -> Result<(i64, i64, i64)> {
        conn.query_row(&format!("SELECT COUNT(*), COALESCE(SUM(id), 0), COALESCE(MAX(id), 0) FROM {t}"), [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(err)
    };
    for &t in todo {
        let sql = table_sql(conn, t)?.ok_or_else(|| format!("no {t} table"))?;
        let head = format!("CREATE TABLE {t} (");
        let key = "id INTEGER PRIMARY KEY,";
        if !sql.starts_with(&head) || sql.matches(key).count() != 1 {
            return Err(format!("the {t} table isn’t as expected: {sql}"));
        }
        let new = format!("{t}_unique_ids");
        let ddl = sql.replacen(&head, &format!("CREATE TABLE {new} ("), 1).replacen(key, "id INTEGER PRIMARY KEY AUTOINCREMENT,", 1);
        let extras: Vec<String> = conn
            .prepare("SELECT sql FROM sqlite_master WHERE tbl_name = ?1 AND type IN ('index', 'trigger') AND sql IS NOT NULL")
            .and_then(|mut st| st.query_map([t], |r| r.get(0))?.collect())
            .map_err(err)?;
        let before = shape(t)?;
        conn.execute_batch(&format!("DROP TABLE IF EXISTS {new}; {ddl};")).map_err(err)?;
        conn.execute(&format!("INSERT INTO {new} SELECT * FROM {t}"), []).map_err(err)?;
        conn.execute_batch(&format!("DROP TABLE {t}; ALTER TABLE {new} RENAME TO {t};")).map_err(err)?;
        for s in extras {
            conn.execute_batch(&s).map_err(err)?;
        }
        if shape(t)? != before {
            return Err(format!("the {t} table didn’t come through whole"));
        }
    }
    if table_sql(conn, "notes")?.is_none() || broken_links(conn)? > broken {
        return Err("lines or pictures lost their note".into());
    }
    tx.commit().map_err(err)
}

pub fn migrate(conn: &Connection) -> Result<()> {
    add_columns(conn)?;
    add_tables(conn)?;
    if let Err(e) = tidy_places(conn) {
        eprintln!("Boards and folders couldn't be tidied: {e}");
    }
    if let Err(e) = super::things::repair(conn) {
        eprintln!("The Trash couldn't be made right: {e}");
    }
    if let Err(e) = super::wall::seed(conn) {
        eprintln!("The walls' clock couldn't be set: {e}");
    }
    if let Err(e) = super::wall::mend(conn) {
        eprintln!("The walls couldn't be mended: {e}");
    }
    if let Err(e) = super::wall::prune(conn) {
        eprintln!("The walls couldn't be tidied: {e}");
    }
    if let Err(e) = super::look::prune_board_looks(conn) {
        eprintln!("The looks of boards that are gone couldn't be tidied: {e}");
    }
    if let Err(e) = super::look::prune_board_steps(conn) {
        eprintln!("The columns of boards that are gone couldn't be tidied: {e}");
    }
    if let Err(e) = conn.execute(
        "UPDATE items SET repeat = json_remove(repeat, '$.ticked') WHERE done_at IS NULL AND repeat LIKE '%\"ticked\"%' AND json_valid(repeat)",
        [],
    ) {
        eprintln!("Repeating tasks open again couldn't be tidied: {e}");
    }
    if let Err(e) = ids_never_reused(conn) {
        eprintln!("The notes couldn't be given unique ids yet: {e}");
    }
    Ok(())
}

fn add_columns(conn: &Connection) -> Result<()> {
    add_column(conn, "items", "parent_id", "INTEGER")?;
    add_column(conn, "items", "alarm", "TEXT NOT NULL DEFAULT 'reminder'")?;
    add_column(conn, "items", "rhythm", "TEXT")?;
    add_column(conn, "items", "link", "TEXT")?;
    add_column(conn, "items", "file", "TEXT")?;
    add_column(conn, "items", "ring_state", "TEXT NOT NULL DEFAULT ''")?;
    add_column(conn, "items", "rings", "INTEGER NOT NULL DEFAULT 0")?;
    add_column(conn, "items", "last_ring_at", "INTEGER")?;
    add_column(conn, "items", "snooze_until", "INTEGER")?;
    add_column(conn, "items", "on_it_at", "INTEGER")?;
    add_column(conn, "items", "check_at", "INTEGER")?;
    add_column(conn, "pictures", "item_id", "INTEGER")?;
    add_column(conn, "notes", "wide", "INTEGER NOT NULL DEFAULT 0")?;
    add_column(conn, "notes", "folded", "INTEGER NOT NULL DEFAULT 0")?;
    add_column(conn, "notes", "paper", "TEXT NOT NULL DEFAULT 'plain'")?;
    add_column(conn, "items", "repeat", "TEXT")?;
    add_column(conn, "notes", "archived_at", "INTEGER")?;
    add_column(conn, "notes", "done_last", "INTEGER NOT NULL DEFAULT 0")?;
    add_column(conn, "notes", "board_id", "INTEGER")?;
    add_column(conn, "notes", "ground", "TEXT NOT NULL DEFAULT ''")?;
    Ok(())
}

fn add_tables(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS done_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL,
            due_at INTEGER,
            done_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS done_log_item ON done_log(item_id);
         DELETE FROM done_log WHERE item_id NOT IN (SELECT id FROM items);",
    )
    .map_err(err)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS places (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            space TEXT NOT NULL,
            kind TEXT NOT NULL,
            parent_id INTEGER,
            name TEXT NOT NULL,
            sort REAL NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS places_parent ON places(space, parent_id);",
    )
    .map_err(err)?;
    super::wall::add_tables(conn)?;
    super::things::add_table(conn)
}

fn tidy_places(conn: &Connection) -> Result<()> {
    super::places::tidy(conn)
}

fn note_from_row(r: &rusqlite::Row) -> rusqlite::Result<Note> {
    Ok(Note {
        id: r.get(0)?,
        title: r.get(1)?,
        space: r.get(2)?,
        palette: r.get(3)?,
        color: r.get(4)?,
        sort: r.get(5)?,
        archived: r.get::<_, i64>(6)? != 0,
        created_at: r.get(7)?,
        wide: r.get::<_, i64>(8)? != 0,
        folded: r.get::<_, i64>(9)? != 0,
        paper: r.get(10)?,
        archived_at: r.get(11)?,
        done_last: r.get::<_, i64>(12)? != 0,
        board_id: r.get(13)?,
        ground: r.get::<_, Option<String>>(14).ok().flatten().unwrap_or_default(),
    })
}

fn json_col(v: Option<String>) -> Option<serde_json::Value> {
    v.and_then(|s| serde_json::from_str(&s).ok())
}

fn item_from_row(r: &rusqlite::Row) -> rusqlite::Result<Item> {
    Ok(Item {
        id: r.get(0)?,
        note_id: r.get(1)?,
        kind: r.get(2)?,
        text: r.get(3)?,
        due_at: r.get(4)?,
        done_at: r.get(5)?,
        sort: r.get(6)?,
        created_at: r.get(7)?,
        parent_id: r.get(8)?,
        alarm: r.get(9)?,
        rhythm: json_col(r.get(10)?),
        link: json_col(r.get(11)?),
        file: r.get(12)?,
        ring_state: r.get(13)?,
        rings: r.get(14)?,
        last_ring_at: r.get(15)?,
        snooze_until: r.get(16)?,
        on_it_at: r.get(17)?,
        check_at: r.get(18)?,
        repeat: json_col(r.get(19)?),
    })
}

fn done_from_row(r: &rusqlite::Row) -> rusqlite::Result<Done> {
    Ok(Done { id: r.get(0)?, item_id: r.get(1)?, due_at: r.get(2)?, done_at: r.get(3)? })
}

fn picture_from_row(r: &rusqlite::Row) -> rusqlite::Result<Picture> {
    Ok(Picture { id: r.get(0)?, note_id: r.get(1)?, item_id: r.get(2)?, path: r.get(3)?, sort: r.get(4)?, created_at: r.get(5)?, thumb: None })
}

const NOTE_COLS: &str = "id, title, space, palette, color, sort, archived, created_at, wide, folded, paper, archived_at, done_last, board_id, ground";
pub const ITEM_COLS: &str = "id, note_id, kind, text, due_at, done_at, sort, created_at, parent_id, alarm, rhythm, link, file, \
     ring_state, rings, last_ring_at, snooze_until, on_it_at, check_at, repeat";
const PICTURE_COLS: &str = "id, note_id, item_id, path, sort, created_at";

pub fn load_all(conn: &Connection) -> Result<Everything> {
    let mut st = conn.prepare(&format!("SELECT {NOTE_COLS} FROM notes ORDER BY sort, id")).map_err(err)?;
    let notes = st.query_map([], note_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    let mut st = conn.prepare(&format!("SELECT {ITEM_COLS} FROM items ORDER BY sort, id")).map_err(err)?;
    let items = st.query_map([], item_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    let mut st = conn.prepare(&format!("SELECT {PICTURE_COLS} FROM pictures ORDER BY sort, id")).map_err(err)?;
    let pictures = st.query_map([], picture_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    let mut settings = serde_json::Map::new();
    let mut st = conn.prepare("SELECT key, value FROM settings").map_err(err)?;
    let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).map_err(err)?;
    for row in rows {
        let (k, v) = row.map_err(err)?;
        settings.insert(k, serde_json::from_str(&v).unwrap_or(serde_json::Value::Null));
    }
    let mut st = conn.prepare("SELECT id, item_id, due_at, done_at FROM done_log ORDER BY done_at, id").map_err(err)?;
    let done_log = st.query_map([], done_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    let (places, places_read) = match super::places::list(conn) {
        Ok(p) => (p, true),
        Err(e) => {
            eprintln!("The boards and folders can’t be read: {e}");
            (vec![], false)
        }
    };
    let (wall_items, wall_links, walls_read) = match super::wall::live(conn) {
        Ok((i, l)) => (i, l, true),
        Err(e) => {
            eprintln!("The walls can’t be read: {e}");
            (vec![], vec![], false)
        }
    };
    let things = super::things::list(conn).unwrap_or_else(|e| {
        eprintln!("The Trash can’t be read: {e}");
        vec![]
    });
    Ok(Everything { notes, items, pictures, settings, done_log, places, wall_items, wall_links, walls_read, places_read, things })
}

pub fn forget_done(conn: &Connection, item_id: i64, done_at: i64) -> Result<()> {
    conn.execute("DELETE FROM done_log WHERE item_id = ?1 AND done_at = ?2", params![item_id, done_at]).map_err(err)?;
    Ok(())
}

pub fn done_log_of(conn: &Connection, item_id: i64) -> Result<Vec<Done>> {
    let mut st = conn.prepare("SELECT id, item_id, due_at, done_at FROM done_log WHERE item_id = ?1 ORDER BY done_at, id").map_err(err)?;
    st.query_map([item_id], done_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

pub fn get_note(conn: &Connection, id: i64) -> Result<Note> {
    conn.query_row(&format!("SELECT {NOTE_COLS} FROM notes WHERE id = ?1"), [id], note_from_row).map_err(err)
}

pub fn get_item(conn: &Connection, id: i64) -> Result<Item> {
    conn.query_row(&format!("SELECT {ITEM_COLS} FROM items WHERE id = ?1"), [id], item_from_row).map_err(err)
}

pub fn timed_items(conn: &Connection) -> Result<Vec<Item>> {
    let mut st = conn
        .prepare(&format!(
            "{ANCESTORS} SELECT {ITEM_COLS} FROM items WHERE kind = 'task' AND due_at IS NOT NULL AND done_at IS NULL AND alarm != 'off'
               AND note_id NOT IN (SELECT id FROM notes WHERE archived != 0)
               AND id NOT IN (SELECT up.id FROM up JOIN items a ON a.id = up.anc WHERE a.done_at IS NOT NULL)"
        ))
        .map_err(err)?;
    st.query_map([], item_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

pub fn item_ids_of_note(conn: &Connection, note_id: i64) -> Vec<i64> {
    let Ok(mut st) = conn.prepare("SELECT id FROM items WHERE note_id = ?1") else { return vec![] };
    st.query_map([note_id], |r| r.get(0)).map(|rows| rows.filter_map(|r| r.ok()).collect()).unwrap_or_default()
}

pub fn subtree_ids(conn: &Connection, id: i64) -> Vec<i64> {
    let Ok(mut st) = conn.prepare(&format!("{SUBTREE} SELECT id FROM sub")) else { return vec![] };
    st.query_map([id], |r| r.get(0)).map(|rows| rows.filter_map(|r| r.ok()).collect()).unwrap_or_default()
}

fn next_sort(conn: &Connection, sql: &str, p: impl rusqlite::Params) -> Result<f64> {
    let max: Option<f64> = conn.query_row(sql, p, |r| r.get(0)).optional().map_err(err)?.flatten();
    Ok(max.map(|m| m + 1.0).unwrap_or(0.0))
}

pub fn create_note(conn: &Connection, title: &str, space: &str, palette: &str, color: &str) -> Result<Note> {
    create_note_on(conn, title, space, palette, color, None)
}

pub fn create_note_on(conn: &Connection, title: &str, space: &str, palette: &str, color: &str, board: Option<i64>) -> Result<Note> {
    let sort = next_sort(conn, "SELECT MAX(sort) FROM notes", [])?;
    conn.execute(
        "INSERT INTO notes (title, space, palette, color, sort, archived, created_at, board_id)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, (SELECT p.id FROM places p WHERE p.id = ?7 AND p.kind = 'board' AND p.space = ?2))",
        params![title, space, palette, color, sort, now_ms(), board],
    )
    .map_err(err)?;
    get_note(conn, conn.last_insert_rowid())
}

pub fn update_note(conn: &Connection, n: &Note) -> Result<Note> {
    conn.execute(
        "UPDATE notes SET title = ?2, space = ?3, palette = ?4, color = ?5, sort = ?6, archived = ?7, wide = ?8, folded = ?9, paper = ?10, done_last = ?13, ground = ?15,
            archived_at = CASE WHEN ?7 = 0 THEN NULL
                               WHEN archived = 0 THEN COALESCE(?12, ?11)
                               ELSE COALESCE(archived_at, ?12, ?11) END,
            board_id = (SELECT p.id FROM places p WHERE p.id = ?14 AND p.space = ?3 AND (p.kind <> 'folder' OR p.id IS notes.board_id))
         WHERE id = ?1",
        params![n.id, n.title, n.space, n.palette, n.color, n.sort, n.archived as i64, n.wide as i64, n.folded as i64, n.paper, now_ms(), n.archived_at, n.done_last as i64, n.board_id, n.ground],
    )
    .map_err(err)?;
    get_note(conn, n.id)
}

pub fn delete_note(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM notes WHERE id = ?1", [id]).map_err(err)?;
    Ok(())
}

pub fn reorder_notes(conn: &mut Connection, ids: &[i64]) -> Result<()> {
    let tx = conn.transaction().map_err(err)?;
    for (i, id) in ids.iter().enumerate() {
        tx.execute("UPDATE notes SET sort = ?2 WHERE id = ?1", params![id, i as f64]).map_err(err)?;
    }
    tx.commit().map_err(err)
}

pub struct NewItem<'a> {
    pub note_id: i64,
    pub kind: &'a str,
    pub text: &'a str,
    pub due_at: Option<i64>,
    pub parent_id: Option<i64>,
    pub alarm: &'a str,
    pub link: Option<&'a serde_json::Value>,
    pub file: Option<&'a str>,
}

pub fn create_item(conn: &Connection, n: NewItem) -> Result<Item> {
    let sort = next_sort(conn, "SELECT MAX(sort) FROM items WHERE note_id = ?1", [n.note_id])?;
    conn.execute(
        "INSERT INTO items (note_id, kind, text, due_at, done_at, sort, created_at, parent_id, alarm, link, file)
         VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            n.note_id,
            n.kind,
            n.text,
            n.due_at,
            sort,
            now_ms(),
            n.parent_id,
            n.alarm,
            n.link.map(|v| v.to_string()),
            n.file
        ],
    )
    .map_err(err)?;
    let id = conn.last_insert_rowid();
    conn.execute("DELETE FROM done_log WHERE item_id = ?1", [id]).map_err(err)?;
    get_item(conn, id)
}

#[cfg(test)]
pub fn update_item(conn: &Connection, it: &Item) -> Result<Item> {
    update_item_full(conn, it).map(|(i, _, _)| i)
}

const ANCESTORS: &str = "WITH RECURSIVE up(id, anc) AS (SELECT id, parent_id FROM items WHERE parent_id IS NOT NULL
    UNION SELECT up.id, i.parent_id FROM up JOIN items i ON i.id = up.anc WHERE i.parent_id IS NOT NULL)";

pub type Saved = (Item, Option<Vec<Done>>, Vec<Item>);

#[cfg(test)]
pub fn update_item_full(conn: &Connection, it: &Item) -> Result<Saved> {
    update_item_at(conn, it, now_ms())
}

pub fn update_item_keeping(conn: &Connection, it: &Item, keep_time: bool, back: Option<&RingBack>) -> Result<Saved> {
    update_item_back(conn, it, now_ms(), keep_time, back)
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
pub struct RingFields {
    pub ring_state: String,
    pub rings: i64,
    pub last_ring_at: Option<i64>,
    pub snooze_until: Option<i64>,
    pub on_it_at: Option<i64>,
    pub check_at: Option<i64>,
}

impl RingFields {
    pub fn of(it: &Item) -> Self {
        RingFields {
            ring_state: it.ring_state.clone(),
            rings: it.rings,
            last_ring_at: it.last_ring_at,
            snooze_until: it.snooze_until,
            on_it_at: it.on_it_at,
            check_at: it.check_at,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct RingBack {
    pub from: RingFields,
    pub to: RingFields,
}

const RING_STATES: [&str; 7] = ["", "early", "ringing", "check", "on_it", "snoozed", "passed"];

fn ring_back_applies(back: &RingBack, old: &Item, it: &Item) -> bool {
    old.done_at.is_none() && it.done_at.is_none() && back.from == RingFields::of(old) && RING_STATES.contains(&back.to.ring_state.as_str()) && back.to.rings >= 0
}

fn put_ring(conn: &Connection, id: i64, r: &RingFields) -> Result<()> {
    conn.execute(
        "UPDATE items SET ring_state = ?2, rings = ?3, last_ring_at = ?4, snooze_until = ?5, on_it_at = ?6, check_at = ?7 WHERE id = ?1",
        params![id, r.ring_state, r.rings, r.last_ring_at, r.snooze_until, r.on_it_at, r.check_at],
    )
    .map_err(err)?;
    Ok(())
}

pub const UNDONE_WAIT: i64 = 60_000;

fn after_undone(conn: &Connection, task: &Item, done_at: i64, now: i64) -> Result<Vec<i64>> {
    wait_a_minute(conn, task, now)?;
    let mut changed = Vec::new();
    for id in subtree_ids(conn, task.id).into_iter().filter(|i| *i != task.id) {
        if unpause_step(conn, &get_item(conn, id)?, done_at, now)? {
            changed.push(id);
        }
    }
    Ok(changed)
}

fn unpause_step(conn: &Connection, s: &Item, done_at: i64, now: i64) -> Result<bool> {
    let Some(due) = s.due_at else { return Ok(false) };
    if s.done_at.is_some() || s.kind != "task" || s.alarm == "off" {
        return Ok(false);
    }
    if due > done_at && due <= now {
        conn.execute("UPDATE items SET ring_state = 'passed' WHERE id = ?1", [s.id]).map_err(err)?;
    } else {
        conn.execute("UPDATE items SET last_ring_at = MAX(COALESCE(last_ring_at, ?2), ?2) WHERE id = ?1", params![s.id, now]).map_err(err)?;
    }
    Ok(true)
}

fn wait_a_minute(conn: &Connection, task: &Item, now: i64) -> Result<()> {
    let r = super::reminders::rhythm_of(conn, task);
    if super::reminders::slots(task, &r).first().is_some_and(|(t, _)| *t <= now) {
        conn.execute("UPDATE items SET snooze_until = ?2 WHERE id = ?1", params![task.id, now + UNDONE_WAIT]).map_err(err)?;
    }
    Ok(())
}

pub fn after_done(conn: &Connection, task: &Item) -> Result<Vec<i64>> {
    let mut changed = Vec::new();
    for id in subtree_ids(conn, task.id).into_iter().filter(|i| *i != task.id) {
        let n = conn
            .execute("UPDATE items SET ring_state = '' WHERE id = ?1 AND done_at IS NULL AND ring_state IN ('early', 'ringing', 'check')", [id])
            .map_err(err)?;
        if n > 0 {
            changed.push(id);
        }
    }
    Ok(changed)
}

fn repeat_with_time(it: &Item, old: &Item, keep: bool) -> Option<serde_json::Value> {
    let mut rule = it.repeat.clone()?;
    let (Some(obj), Some(due)) = (rule.as_object_mut(), it.due_at) else { return Some(rule) };
    let kept = if keep || old.due_at == it.due_at {
        [obj.get("at"), old.repeat.as_ref().and_then(|r| r.get("at"))].into_iter().flatten().filter_map(|v| v.as_str()).find(|s| crate::repeat::parse_hhmm(s).is_some()).map(String::from)
    } else {
        None
    };
    let own = || if keep { old.due_at.map_or_else(|| crate::clock::local_hhmm(due), crate::clock::local_hhmm) } else { crate::clock::local_hhmm(due) };
    obj.insert("at".into(), serde_json::json!(kept.unwrap_or_else(own)));
    Some(rule)
}

#[cfg(test)]
pub fn update_item_at(conn: &Connection, it: &Item, now: i64) -> Result<Saved> {
    update_item_with(conn, it, now, false)
}

#[cfg(test)]
pub fn update_item_with(conn: &Connection, it: &Item, now: i64, keep_time: bool) -> Result<Saved> {
    update_item_back(conn, it, now, keep_time, None)
}

pub fn update_item_back(conn: &Connection, it: &Item, now: i64, keep_time: bool, back: Option<&RingBack>) -> Result<Saved> {
    let old = get_item(conn, it.id)?;
    let (it, stale) = not_stale(it, &old);
    let it = &it;
    let it = &Item { repeat: repeat_with_time(it, &old, keep_time), ..it.clone() };
    let it = &still_ticked(it, &old, now);
    let restart = old.due_at != it.due_at || old.done_at != it.done_at || old.alarm != it.alarm || old.rhythm != it.rhythm || old.kind != it.kind;
    let tx = conn.unchecked_transaction().map_err(err)?;
    conn.execute(
        "UPDATE items SET note_id = ?2, kind = ?3, text = ?4, due_at = ?5, done_at = ?6, sort = ?7, parent_id = ?8,
            alarm = ?9, rhythm = ?10, link = ?11, file = ?12, repeat = ?13 WHERE id = ?1",
        params![
            it.id,
            it.note_id,
            it.kind,
            it.text,
            it.due_at,
            it.done_at,
            it.sort,
            it.parent_id,
            it.alarm,
            it.rhythm.as_ref().map(|v| v.to_string()),
            it.link.as_ref().map(|v| v.to_string()),
            it.file,
            it.repeat.as_ref().map(|v| v.to_string())
        ],
    )
    .map_err(err)?;
    if restart {
        match back.filter(|b| ring_back_applies(b, &old, it)) {
            Some(b) => put_ring(conn, it.id, &b.to)?,
            None => reset_ring(conn, it.id)?,
        }
    }
    if old.note_id != it.note_id {
        conn.execute(&format!("{SUBTREE} UPDATE items SET note_id = ?2 WHERE id IN (SELECT id FROM sub) AND id != ?1"), params![it.id, it.note_id])
            .map_err(err)?;
        conn.execute(&format!("{SUBTREE} UPDATE pictures SET note_id = ?2 WHERE item_id IN (SELECT id FROM sub)"), params![it.id, it.note_id])
            .map_err(err)?;
    }
    let (log, fresh) = match (old.done_at, it.done_at) {
        (None, Some(_)) => finish_tick(conn, it.id, now)?,
        (Some(_), None) => (after_unticked(conn, &old, it.id)?, None),
        _ => (if stale { Some(done_log_of(conn, it.id)?) } else { None }, None),
    };
    let saved = get_item(conn, it.id)?;
    let steps = match (old.done_at, saved.done_at, fresh) {
        (_, _, Some(fresh)) => fresh,
        (None, Some(_), _) => after_done(conn, &saved)?,
        (Some(was), None, _) => after_undone(conn, &saved, was, now)?,
        _ => vec![],
    };
    let saved = get_item(conn, it.id)?;
    let steps = steps.into_iter().map(|id| get_item(conn, id)).collect::<Result<Vec<_>>>()?;
    tx.commit().map_err(err)?;
    Ok((saved, log, steps))
}

const SUBTREE: &str = "WITH RECURSIVE sub(id) AS (SELECT ?1 UNION SELECT i.id FROM items i JOIN sub ON i.parent_id = sub.id)";

fn rule_of(it: &Item) -> Option<crate::repeat::Repeat> {
    if it.kind != "task" {
        return None;
    }
    serde_json::from_value(it.repeat.clone()?).ok()
}

fn rule_json(r: &crate::repeat::Repeat) -> Result<String> {
    serde_json::to_string(r).map_err(err)
}

pub fn my_day(conn: &Connection) -> (String, String) {
    let day = get_setting(conn, "day");
    let time = |k: &str, or: &str| {
        day.as_ref().and_then(|d| d.get(k)).and_then(|v| v.as_str()).filter(|s| crate::repeat::parse_hhmm(s).is_some()).map_or_else(|| or.to_string(), String::from)
    };
    (time("start", "08:00"), time("end", "22:00"))
}

fn reopen_time(it: &Item, day: &(String, String)) -> Option<i64> {
    rule_of(it)?.ticked?;
    it.done_at?;
    Some(crate::repeat::reopens_at(it.due_at?, &day.0, &day.1))
}

fn has_ticked(it: &Item) -> bool {
    it.repeat.as_ref().and_then(|r| r.get("ticked")).is_some()
}

fn not_stale(it: &Item, old: &Item) -> (Item, bool) {
    let kept = || Item { done_at: old.done_at, due_at: old.due_at, repeat: old.repeat.clone(), ..it.clone() };
    if old.done_at.is_none() {
        if !has_ticked(it) {
            return (it.clone(), false);
        }
        if !has_ticked(old) {
            return (kept(), true);
        }
        let mut repeat = it.repeat.clone();
        if let Some(obj) = repeat.as_mut().and_then(|r| r.as_object_mut()) {
            obj.remove("ticked");
        }
        return (Item { repeat, ..it.clone() }, false);
    }
    let Some(back) = rule_of(old).and_then(|r| r.ticked) else { return (it.clone(), false) };
    let before_tick = rule_of(it).is_some() && !has_ticked(it) && it.due_at == Some(back.due) && old.due_at != Some(back.due);
    if before_tick { (kept(), true) } else { (it.clone(), false) }
}

pub type Ticked = (Option<Vec<Done>>, Option<Vec<i64>>);

pub fn finish_tick(conn: &Connection, id: i64, now: i64) -> Result<Ticked> {
    let it = get_item(conn, id)?;
    let (Some(done_at), Some(mut rule)) = (it.done_at, rule_of(&it)) else { return Ok((None, None)) };
    conn.execute("INSERT INTO done_log (item_id, due_at, done_at) VALUES (?1, ?2, ?3)", params![id, it.due_at, done_at]).map_err(err)?;
    let log = Some(done_log_of(conn, id)?);
    let Some(due) = it.due_at else { return Ok((log, None)) };
    if rule.at.as_deref().and_then(crate::repeat::parse_hhmm).is_none() {
        rule.at = Some(crate::clock::local_hhmm(due));
    }
    rule.ticked = None;
    let Some((next, rule)) = rule.tick(due, now) else { return Ok((log, None)) };
    conn.execute("UPDATE items SET due_at = ?2, repeat = ?3 WHERE id = ?1", params![id, next, rule_json(&rule)?]).map_err(err)?;
    let moved = get_item(conn, id)?;
    match reopen_time(&moved, &my_day(conn)) {
        Some(at) if now >= at => Ok((log, Some(open_row(conn, &moved, at, now)?))),
        _ => Ok((log, None)),
    }
}

const ON_TIME: i64 = 60_000;

fn open_row(conn: &Connection, it: &Item, at: i64, now: i64) -> Result<Vec<i64>> {
    let rule = rule_of(it);
    let days = match (rule.as_ref().and_then(|r| r.ticked.as_ref()), it.due_at) {
        (Some(t), Some(due)) => crate::repeat::days_apart(t.due, due).unwrap_or(0),
        _ => 0,
    };
    let json = rule.map(|r| crate::repeat::Repeat { ticked: None, ..r }).as_ref().map(rule_json).transpose()?;
    conn.execute("UPDATE items SET done_at = NULL, repeat = COALESCE(?2, repeat) WHERE id = ?1", params![it.id, json]).map_err(err)?;
    reset_ring(conn, it.id)?;
    let late = now > at.saturating_add(ON_TIME);
    if late {
        wait_a_minute(conn, &get_item(conn, it.id)?, now)?;
    }
    fresh_steps(conn, it, days, late, now)
}

fn fresh_steps(conn: &Connection, task: &Item, days: i64, late: bool, now: i64) -> Result<Vec<i64>> {
    let mut changed = Vec::new();
    for id in subtree_ids(conn, task.id).into_iter().filter(|i| *i != task.id) {
        let s = get_item(conn, id)?;
        if s.kind != "task" {
            continue;
        }
        if rule_of(&s).is_some() {
            if let Some(since) = task.done_at
                && unpause_step(conn, &s, since, now)?
            {
                changed.push(id);
            }
            continue;
        }
        if s.done_at.is_none() && s.due_at.is_none() && s.ring_state.is_empty() && s.snooze_until.is_none() && s.check_at.is_none() && s.on_it_at.is_none() {
            continue;
        }
        if let Some(done) = s.done_at {
            conn.execute(
                "INSERT INTO done_log (item_id, due_at, done_at) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM done_log WHERE item_id = ?1 AND done_at = ?3)",
                params![id, s.due_at, done],
            )
            .map_err(err)?;
        }
        let due = s.due_at.map(|d| crate::repeat::shift_days(d, days).unwrap_or(d));
        conn.execute("UPDATE items SET done_at = NULL, due_at = ?2 WHERE id = ?1", params![id, due]).map_err(err)?;
        reset_ring(conn, id)?;
        if late {
            wait_a_minute(conn, &get_item(conn, id)?, now)?;
        }
        changed.push(id);
    }
    Ok(changed)
}

#[cfg(test)]
pub fn steps_back(conn: &Connection, steps: &[Item], now: i64) -> Result<Vec<Item>> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let saved = steps_back_in(conn, steps, now)?;
    tx.commit().map_err(err)?;
    Ok(saved)
}

fn steps_back_in(conn: &Connection, steps: &[Item], now: i64) -> Result<Vec<Item>> {
    let mut saved = Vec::new();
    for s in steps {
        let n = conn
            .execute(
                "UPDATE items SET done_at = ?2, due_at = ?3, ring_state = ?4, rings = ?5, last_ring_at = ?6, snooze_until = ?7, on_it_at = ?8, check_at = ?9
                 WHERE id = ?1 AND kind = 'task' AND repeat IS NULL AND done_at IS NULL AND parent_id IS ?10",
                params![s.id, s.done_at, s.due_at, s.ring_state, s.rings, s.last_ring_at, s.snooze_until, s.on_it_at, s.check_at, s.parent_id],
            )
            .map_err(err)?;
        if n == 0 {
            continue;
        }
        if let Some(done) = s.done_at {
            conn.execute("DELETE FROM done_log WHERE item_id = ?1 AND done_at = ?2", params![s.id, done]).map_err(err)?;
        }
        wait_a_minute(conn, &get_item(conn, s.id)?, now)?;
        saved.push(get_item(conn, s.id)?);
    }
    Ok(saved)
}

pub fn undo_tick(conn: &Connection, it: &Item, forget: Option<i64>, steps: &[Item], now: i64) -> Result<Saved> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let old = get_item(conn, it.id)?;
    if old.done_at.is_some() {
        return Ok((old, Some(done_log_of(conn, it.id)?), vec![]));
    }
    conn.execute(
        "UPDATE items SET kind = ?2, text = ?3, due_at = ?4, done_at = ?5, alarm = ?6, rhythm = ?7, link = ?8, file = ?9, repeat = ?10 WHERE id = ?1",
        params![
            it.id,
            it.kind,
            it.text,
            it.due_at,
            it.done_at,
            it.alarm,
            it.rhythm.as_ref().map(|v| v.to_string()),
            it.link.as_ref().map(|v| v.to_string()),
            it.file,
            it.repeat.as_ref().map(|v| v.to_string())
        ],
    )
    .map_err(err)?;
    reset_ring(conn, it.id)?;
    if let Some(done) = forget {
        forget_done(conn, it.id, done)?;
    }
    let mut ids: Vec<i64> = steps_back_in(conn, steps, now)?.iter().map(|s| s.id).collect();
    let saved = get_item(conn, it.id)?;
    if saved.done_at.is_none() {
        wait_a_minute(conn, &saved, now)?;
    } else {
        for id in after_done(conn, &saved)? {
            if !ids.contains(&id) {
                ids.push(id);
            }
        }
    }
    let saved = get_item(conn, it.id)?;
    let steps = ids.into_iter().map(|id| get_item(conn, id)).collect::<Result<Vec<_>>>()?;
    let log = done_log_of(conn, it.id)?;
    tx.commit().map_err(err)?;
    Ok((saved, Some(log), steps))
}

pub fn steps_logs(conn: &Connection, items: &[Item]) -> Result<Vec<(i64, Vec<Done>)>> {
    let mut out = Vec::new();
    for it in items.iter().filter(|i| i.parent_id.is_some()) {
        let rows = done_log_of(conn, it.id)?;
        if !rows.is_empty() {
            out.push((it.id, rows));
        }
    }
    Ok(out)
}

fn after_unticked(conn: &Connection, old: &Item, id: i64) -> Result<Option<Vec<Done>>> {
    let Some(was) = old.done_at else { return Ok(None) };
    let gone = conn.execute("DELETE FROM done_log WHERE item_id = ?1 AND done_at = ?2", params![id, was]).map_err(err)?;
    let old_rule = rule_of(old);
    if let Some(back) = old_rule.as_ref().and_then(|r| r.ticked.clone()) {
        let now = get_item(conn, id)?;
        let rule = rule_of(&now).map(|r| crate::repeat::Repeat { done: back.done, ticked: None, ..r });
        let json = rule.as_ref().map(rule_json).transpose()?;
        conn.execute("UPDATE items SET due_at = ?2, repeat = COALESCE(?3, repeat) WHERE id = ?1", params![id, back.due, json]).map_err(err)?;
    }
    Ok(if gone > 0 || old_rule.is_some() { Some(done_log_of(conn, id)?) } else { None })
}

fn still_ticked(it: &Item, old: &Item, now: i64) -> Item {
    if old.done_at.is_none() || it.done_at != old.done_at {
        return it.clone();
    }
    let Some(was) = rule_of(old) else { return it.clone() };
    let Some(back) = was.ticked.clone() else { return it.clone() };
    let same_time = it.due_at == old.due_at;
    let Some(rule) = rule_of(it) else {
        return if same_time && it.kind == "task" { Item { due_at: Some(back.due), ..it.clone() } } else { it.clone() };
    };
    let same_rule = (&rule.freq, rule.interval, &rule.days, rule.monthday, &rule.ends) == (&was.freq, was.interval, &was.days, was.monthday, &was.ends);
    let with = |r: &crate::repeat::Repeat, due: Option<i64>| Item { due_at: due, repeat: serde_json::to_value(r).ok(), ..it.clone() };
    if same_rule || !same_time {
        return with(&crate::repeat::Repeat { ticked: Some(back), ..rule }, it.due_at);
    }
    let base = crate::repeat::Repeat { done: back.done, ticked: None, ..rule };
    match base.tick(back.due, now) {
        Some((next, r)) => with(&r, Some(next)),
        None => with(&base, Some(back.due)),
    }
}

pub fn reopen_due(conn: &Connection, now: i64) -> Result<Vec<Item>> {
    let day = my_day(conn);
    let waiting = {
        let mut st = conn
            .prepare(&format!("SELECT {ITEM_COLS} FROM items WHERE kind = 'task' AND done_at IS NOT NULL AND due_at IS NOT NULL AND repeat LIKE '%\"ticked\"%'"))
            .map_err(err)?;
        st.query_map([], item_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?
    };
    let mut changed = Vec::new();
    for it in waiting {
        let Some(at) = reopen_time(&it, &day) else { continue };
        if now < at {
            continue;
        }
        let opened = (|| {
            let tx = conn.unchecked_transaction().map_err(err)?;
            let steps = open_row(conn, &it, at, now)?;
            let saved = get_item(conn, it.id)?;
            let steps = steps.into_iter().map(|id| get_item(conn, id)).collect::<Result<Vec<_>>>()?;
            tx.commit().map_err(err)?;
            Ok::<_, String>((saved, steps))
        })();
        match opened {
            Ok((saved, steps)) => {
                changed.push(saved);
                changed.extend(steps);
            }
            Err(e) => eprintln!("A repeating task couldn't open again ({}): {e}", it.id),
        }
    }
    Ok(changed)
}

#[cfg(test)]
pub fn restore(conn: &mut Connection, notes: &[Note], items: &[Item], pictures: &[Picture]) -> Result<()> {
    let tx = conn.transaction().map_err(err)?;
    restore_rows(&tx, notes, items, pictures)?;
    tx.commit().map_err(err)
}

pub fn restore_rows(tx: &Connection, notes: &[Note], items: &[Item], pictures: &[Picture]) -> Result<()> {
    for n in notes {
        tx.execute(
            "INSERT INTO notes (id, title, space, palette, color, sort, archived, created_at, wide, folded, paper, archived_at, done_last, board_id, ground)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, (SELECT p.id FROM places p WHERE p.id = ?14 AND p.space = ?3), ?15)
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, space = excluded.space, palette = excluded.palette,
                color = excluded.color, sort = excluded.sort, archived = excluded.archived, created_at = excluded.created_at,
                wide = excluded.wide, folded = excluded.folded, paper = excluded.paper, archived_at = excluded.archived_at,
                done_last = excluded.done_last, board_id = excluded.board_id, ground = excluded.ground",
            params![n.id, n.title, n.space, n.palette, n.color, n.sort, n.archived as i64, n.created_at, n.wide as i64, n.folded as i64, n.paper, n.archived_at, n.done_last as i64, n.board_id, n.ground],
        )
        .map_err(err)?;
    }
    let mut sorted: Vec<&Item> = items.iter().collect();
    sorted.sort_by_key(|i| i.parent_id.is_some());
    for i in sorted {
        tx.execute(
            "INSERT OR REPLACE INTO items (id, note_id, kind, text, due_at, done_at, sort, created_at, parent_id, alarm, rhythm, link, file, repeat,
                ring_state, rings, last_ring_at, snooze_until, on_it_at, check_at)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                COALESCE(o.ring_state, ?15), COALESCE(o.rings, ?16), CASE WHEN o.id IS NULL THEN ?17 ELSE o.last_ring_at END,
                CASE WHEN o.id IS NULL THEN ?18 ELSE o.snooze_until END, CASE WHEN o.id IS NULL THEN ?19 ELSE o.on_it_at END,
                CASE WHEN o.id IS NULL THEN ?20 ELSE o.check_at END
             FROM (SELECT 1) LEFT JOIN items o ON o.id = ?1",
            params![
                i.id,
                i.note_id,
                i.kind,
                i.text,
                i.due_at,
                i.done_at,
                i.sort,
                i.created_at,
                i.parent_id,
                i.alarm,
                i.rhythm.as_ref().map(|v| v.to_string()),
                i.link.as_ref().map(|v| v.to_string()),
                i.file,
                i.repeat.as_ref().map(|v| v.to_string()),
                i.ring_state,
                i.rings,
                i.last_ring_at,
                i.snooze_until,
                i.on_it_at,
                i.check_at
            ],
        )
        .map_err(err)?;
    }
    for p in pictures {
        tx.execute(
            "INSERT OR REPLACE INTO pictures (id, note_id, item_id, path, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![p.id, p.note_id, p.item_id, p.path, p.sort, p.created_at],
        )
        .map_err(err)?;
    }
    Ok(())
}

pub fn picture_paths(conn: &Connection) -> Result<Vec<String>> {
    conn.prepare("SELECT path FROM pictures")
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)
}

pub fn picture_count(conn: &Connection) -> Result<i64> {
    conn.query_row("SELECT COUNT(*) FROM pictures", [], |r| r.get(0)).map_err(err)
}

pub fn preview_images(conn: &Connection) -> Result<Vec<(i64, String)>> {
    Ok(conn
        .prepare("SELECT id, link FROM items WHERE link IS NOT NULL")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?
        .into_iter()
        .filter_map(|(id, link)| {
            let v: serde_json::Value = serde_json::from_str(&link).ok()?;
            v.get("image")?.as_str().filter(|s| !s.is_empty()).map(|s| (id, s.to_string()))
        })
        .collect())
}

pub fn set_preview_image(conn: &Connection, id: i64, path: &str) -> Result<()> {
    let link: Option<String> = conn.query_row("SELECT link FROM items WHERE id = ?1", [id], |r| r.get(0)).map_err(err)?;
    let Some(mut v) = link.and_then(|l| serde_json::from_str::<serde_json::Value>(&l).ok()) else { return Ok(()) };
    v["image"] = serde_json::json!(path);
    conn.execute("UPDATE items SET link = ?2 WHERE id = ?1", params![id, v.to_string()]).map_err(err)?;
    Ok(())
}

pub fn reset_ring(conn: &Connection, id: i64) -> Result<()> {
    conn.execute(
        "UPDATE items SET ring_state = '', rings = 0, last_ring_at = NULL, snooze_until = NULL, on_it_at = NULL, check_at = NULL WHERE id = ?1",
        [id],
    )
    .map_err(err)?;
    Ok(())
}

pub fn save_ring(conn: &Connection, it: &Item) -> Result<()> {
    conn.execute(
        "UPDATE items SET ring_state = ?2, rings = ?3, last_ring_at = ?4, snooze_until = ?5, on_it_at = ?6, check_at = ?7, done_at = ?8 WHERE id = ?1",
        params![it.id, it.ring_state, it.rings, it.last_ring_at, it.snooze_until, it.on_it_at, it.check_at, it.done_at],
    )
    .map_err(err)?;
    Ok(())
}

pub fn delete_item(conn: &Connection, id: i64) -> Result<Vec<String>> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let mut paths = Vec::new();
    {
        let mut st = conn.prepare(&format!("{SUBTREE} SELECT path FROM pictures WHERE item_id IN (SELECT id FROM sub)")).map_err(err)?;
        for p in st.query_map([id], |r| r.get::<_, String>(0)).map_err(err)? {
            paths.push(p.map_err(err)?);
        }
    }
    conn.execute(&format!("{SUBTREE} DELETE FROM pictures WHERE item_id IN (SELECT id FROM sub)"), [id]).map_err(err)?;
    conn.execute(&format!("{SUBTREE} DELETE FROM items WHERE id IN (SELECT id FROM sub)"), [id]).map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(paths)
}

pub fn set_link(conn: &Connection, id: i64, link: Option<&serde_json::Value>) -> Result<Item> {
    conn.execute("UPDATE items SET link = ?2 WHERE id = ?1", params![id, link.map(|v| v.to_string())]).map_err(err)?;
    get_item(conn, id)
}

pub fn add_picture(conn: &Connection, note_id: i64, item_id: Option<i64>, path: &str) -> Result<Picture> {
    let sort = next_sort(conn, "SELECT MAX(sort) FROM pictures WHERE note_id = ?1", [note_id])?;
    conn.execute(
        "INSERT INTO pictures (note_id, item_id, path, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![note_id, item_id, path, sort, now_ms()],
    )
    .map_err(err)?;
    let id = conn.last_insert_rowid();
    conn.query_row(&format!("SELECT {PICTURE_COLS} FROM pictures WHERE id = ?1"), [id], picture_from_row).map_err(err)
}

pub fn get_picture(conn: &Connection, id: i64) -> Result<Picture> {
    conn.query_row(&format!("SELECT {PICTURE_COLS} FROM pictures WHERE id = ?1"), [id], picture_from_row).map_err(err)
}

pub fn release_picture(conn: &Connection, id: i64, note_id: i64) -> Result<()> {
    conn.execute("UPDATE pictures SET item_id = NULL, note_id = ?2 WHERE id = ?1", params![id, note_id]).map_err(err)?;
    Ok(())
}

pub fn delete_picture(conn: &Connection, id: i64) -> Result<Option<String>> {
    let path: Option<String> = conn.query_row("SELECT path FROM pictures WHERE id = ?1", [id], |r| r.get(0)).optional().map_err(err)?;
    conn.execute("DELETE FROM pictures WHERE id = ?1", [id]).map_err(err)?;
    Ok(path)
}

pub fn get_setting(conn: &Connection, key: &str) -> Option<serde_json::Value> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get::<_, String>(0))
        .optional()
        .ok()
        .flatten()
        .and_then(|v| serde_json::from_str(&v).ok())
}

pub fn get_setting_text(conn: &Connection, key: &str) -> Result<Option<String>> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get::<_, String>(0)).optional().map_err(err)
}

pub fn set_setting(conn: &Connection, key: &str, value: &serde_json::Value) -> Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value.to_string()],
    )
    .map_err(err)?;
    Ok(())
}

#[cfg(test)]
pub fn note_count(conn: &Connection) -> i64 {
    conn.query_row("SELECT COUNT(*) FROM notes", [], |r| r.get(0)).unwrap_or(0)
}

pub(crate) const FIRST_INBOXES: &str = "SELECT MIN(id) AS id, space FROM notes WHERE title = 'Inbox' AND archived = 0 GROUP BY space";

pub fn inbox_of(conn: &Connection, space: &str) -> Result<Option<i64>> {
    conn.query_row(&format!("SELECT id FROM ({FIRST_INBOXES}) WHERE space = ?1"), [space], |r| r.get(0)).optional().map_err(err)
}

pub fn inbox_spaces(conn: &Connection) -> Result<Vec<String>> {
    let mut st = conn.prepare(&format!("SELECT space FROM ({FIRST_INBOXES}) ORDER BY space")).map_err(err)?;
    st.query_map([], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

pub fn inbox_count(conn: &Connection) -> i64 {
    conn.query_row(
        &format!(
            "SELECT COUNT(*) FROM items i
             WHERE i.note_id IN (SELECT id FROM ({FIRST_INBOXES})) AND i.done_at IS NULL AND i.parent_id IS NULL"
        ),
        [],
        |r| r.get(0),
    )
    .unwrap_or(0)
}
