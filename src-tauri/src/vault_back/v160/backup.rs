// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.6.0's own backup.rs, what checks a backup and puts it back: taken from git by take.mjs, never edited by hand.

use super::db;
use std::path::Path;

pub const PLACES_MAX: i64 = 10_000;

pub fn open_checked_within(file: &Path, limits: (i64, i64)) -> Result<rusqlite::Connection, String> {
    let bad = |e: &dyn std::fmt::Display| tr!("That backup can’t be read ({}). Nothing was changed.", "Cette sauvegarde ne peut pas être lue ({}). Rien n’a été changé.", e);
    let src = rusqlite::Connection::open(file).map_err(|e| bad(&e))?;
    db::harden(&src).map_err(|e| bad(&e))?;
    let check: String = src.query_row("PRAGMA quick_check", [], |r| r.get(0)).map_err(|e| bad(&e))?;
    if check != "ok" {
        return Err(bad(&tr!("it is damaged", "elle est endommagée")));
    }
    for table in ["notes", "items", "pictures", "settings"] {
        let found: bool = src
            .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)", [table], |r| r.get(0))
            .map_err(|e| bad(&e))?;
        if !found {
            return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
        }
    }
    let cols: Vec<String> = src
        .prepare("SELECT name FROM pragma_table_info('done_log')")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(|e| bad(&e))?;
    if !cols.is_empty() && !["id", "item_id", "due_at", "done_at"].iter().all(|c| cols.iter().any(|x| x == c)) {
        return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
    }
    let cols: Vec<String> = src
        .prepare("SELECT name FROM pragma_table_info('places')")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(|e| bad(&e))?;
    if !cols.is_empty() && !["id", "space", "kind", "parent_id", "name", "sort", "created_at"].iter().all(|c| cols.iter().any(|x| x == c)) {
        return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
    }
    use rusqlite::OptionalExtension;
    let sql: Option<String> = src
        .query_row("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'places'", [], |r| r.get(0))
        .optional()
        .map_err(|e| bad(&e))?
        .flatten();
    if sql.is_some_and(|s| !db::autoincrements(&s)) {
        return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
    }
    if !cols.is_empty() {
        let odd: bool = src
            .query_row(
                "SELECT (SELECT COUNT(*) FROM places) > ?1 OR EXISTS(SELECT 1 FROM places WHERE typeof(id) <> 'integer' OR typeof(space) <> 'text'
                    OR typeof(kind) <> 'text' OR typeof(name) <> 'text' OR typeof(sort) NOT IN ('real', 'integer')
                    OR typeof(created_at) <> 'integer' OR (parent_id IS NOT NULL AND typeof(parent_id) <> 'integer'))",
                [PLACES_MAX],
                |r| r.get(0),
            )
            .map_err(|e| bad(&e))?;
        if odd {
            return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
        }
    }
    if !things_ok(&src).map_err(|e| bad(&e))? {
        return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
    }
    let mut rows = WALL_TABLES.iter().map(|(table, check, odd, twice)| wall_table_ok(&src, table, check, odd, twice, limits)).collect::<rusqlite::Result<Vec<_>>>().map_err(|e| bad(&e))?;
    rows.push(pinned_ok(&src, limits.1).map_err(|e| bad(&e))?);
    if rows.contains(&Rows::Odd) {
        return Err(tr!("That folder isn’t a Dobo backup. Nothing was changed.", "Ce dossier n’est pas une sauvegarde Dobo. Rien n’a été changé."));
    }
    if rows.contains(&Rows::TooMany) {
        return Err(tr!("That backup’s walls are too big for Dobo to put back. Nothing was changed.", "Les murs de cette sauvegarde sont trop grands pour que Dobo les restaure. Rien n’a été changé."));
    }
    Ok(src)
}

pub fn things_ok(src: &rusqlite::Connection) -> rusqlite::Result<bool> {
    let cols: Vec<String> = src.prepare("SELECT name FROM pragma_table_info('things')")?.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    if cols.is_empty() {
        return Ok(true);
    }
    if !["address", "note_id", "place_id", "waiting", "away", "away_at", "away_with", "last_name", "last_space"].iter().all(|c| cols.iter().any(|x| x == c)) {
        return Ok(false);
    }
    let unique = |col: &str| -> rusqlite::Result<bool> {
        src.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_index_list('things') l
                WHERE l.\"unique\" AND (SELECT COUNT(*) FROM pragma_index_info(l.name)) = 1 AND (SELECT name FROM pragma_index_info(l.name)) = ?1)",
            [col],
            |r| r.get(0),
        )
    };
    if !unique("note_id")? || !unique("place_id")? {
        return Ok(false);
    }
    let odd: bool = src.query_row(
        "SELECT EXISTS(SELECT 1 FROM things WHERE typeof(address) <> 'text' OR typeof(note_id) NOT IN ('integer', 'null')
            OR typeof(place_id) NOT IN ('integer', 'null') OR typeof(waiting) <> 'integer' OR typeof(away) NOT IN ('text', 'null')
            OR typeof(away_at) NOT IN ('integer', 'null') OR typeof(away_with) NOT IN ('text', 'null')
            OR typeof(last_name) <> 'text' OR typeof(last_space) <> 'text')",
        [],
        |r| r.get(0),
    )?;
    Ok(!odd)
}

#[derive(Debug, PartialEq)]
pub enum Rows {
    Fine,
    Odd,
    TooMany,
}

pub fn pinned_ok(src: &rusqlite::Connection, most: i64) -> rusqlite::Result<Rows> {
    let cols: Vec<(String, String, i64)> = src
        .prepare("SELECT name, type, pk FROM pragma_table_info('wall_pinned')")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?;
    if cols.is_empty() {
        return Ok(Rows::Fine);
    }
    let key: Vec<&(String, String, i64)> = cols.iter().filter(|c| c.2 > 0).collect();
    if key.len() != 1 || key[0].0 != "picture_id" || !key[0].1.eq_ignore_ascii_case("INTEGER") || !cols.iter().any(|c| c.0 == "wall_id") {
        return Ok(Rows::Odd);
    }
    let (odd, all): (bool, i64) = src.query_row("SELECT EXISTS(SELECT 1 FROM wall_pinned WHERE typeof(wall_id) <> 'text'), (SELECT COUNT(*) FROM wall_pinned)", [], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(if odd { Rows::Odd } else if all > most { Rows::TooMany } else { Rows::Fine })
}

pub const WALL_ROWS_MAX: i64 = 2_000_000;

pub const WALL_ROWS_ALL_MAX: i64 = 20_000_000;

pub type WallTable = (&'static str, &'static [(&'static str, &'static str)], &'static str, &'static str);

pub const WALL_TABLES: [WallTable; 2] = [
    (
        "wall_items",
        &[
            ("id", "'text'"),
            ("board", "'text'"),
            ("kind", "'text'"),
            ("note_id", "'null', 'integer'"),
            ("path", "'null', 'text'"),
            ("sha256", "'null', 'text'"),
            ("px_w", "'null', 'integer'"),
            ("px_h", "'null', 'integer'"),
            ("text", "'null', 'text'"),
            ("x", "'real', 'integer'"),
            ("y", "'real', 'integer'"),
            ("w", "'real', 'integer'"),
            ("h", "'real', 'integer'"),
            ("rotation", "'real', 'integer'"),
            ("z", "'real', 'integer'"),
            ("style", "'text'"),
            ("created_at", "'integer'"),
            ("spot_at", "'text'"),
            ("z_at", "'text'"),
            ("body_at", "'text'"),
            ("deleted_at", "'null', 'integer'"),
            ("gone_at", "'text'"),
        ],
        "x IN (9e999, -9e999) OR y IN (9e999, -9e999) OR w IN (9e999, -9e999) OR h IN (9e999, -9e999) OR rotation IN (9e999, -9e999) OR z IN (9e999, -9e999)",
        "WHERE kind = 'note' AND deleted_at IS NULL GROUP BY board, note_id",
    ),
    (
        "wall_links",
        &[
            ("id", "'text'"),
            ("board", "'text'"),
            ("from_item", "'text'"),
            ("to_item", "'text'"),
            ("kind", "'text'"),
            ("label", "'text'"),
            ("remind", "'integer'"),
            ("bend", "'text'"),
            ("created_at", "'integer'"),
            ("body_at", "'text'"),
            ("deleted_at", "'null', 'integer'"),
            ("gone_at", "'text'"),
        ],
        "0",
        "WHERE 0 GROUP BY id",
    ),
];

pub fn wall_table_ok(src: &rusqlite::Connection, table: &str, columns: &[(&str, &str)], odd: &str, twice: &str, limits: (i64, i64)) -> rusqlite::Result<Rows> {
    let cols: Vec<(String, String, i64)> = src
        .prepare(&format!("SELECT name, type, pk FROM pragma_table_info('{table}')"))?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?;
    if cols.is_empty() {
        return Ok(Rows::Fine);
    }
    let key: Vec<&(String, String, i64)> = cols.iter().filter(|c| c.2 > 0).collect();
    if key.len() != 1 || key[0].0 != "id" || !key[0].1.eq_ignore_ascii_case("TEXT") {
        return Ok(Rows::Odd);
    }
    if !columns.iter().all(|(c, _)| cols.iter().any(|x| x.0 == *c)) {
        return Ok(Rows::Odd);
    }
    let odd = columns.iter().map(|(c, types)| format!("typeof({c}) NOT IN ({types})")).chain([format!("({odd})")]).collect::<Vec<_>>().join(" OR ");
    let (odd, live, all): (bool, i64, i64) = src.query_row(
        &format!(
            "SELECT EXISTS(SELECT 1 FROM {table} WHERE {odd}) OR EXISTS(SELECT 1 FROM {table} {twice} HAVING COUNT(*) > 1),
                (SELECT COUNT(*) FROM {table} WHERE deleted_at IS NULL), (SELECT COUNT(*) FROM {table})"
        ),
        [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    Ok(if odd { Rows::Odd } else if live > limits.0 || all > limits.1 { Rows::TooMany } else { Rows::Fine })
}

pub fn copy_here(path: &str, dir: &Path) -> Option<std::path::PathBuf> {
    if crate::thumbs::directly_in(path, dir) {
        return None;
    }
    let here = dir.join(crate::thumbs::own_name(path)?);
    here.is_file().then_some(here)
}

pub fn repoint_previews(conn: &rusqlite::Connection, previews: &Path) -> Result<(), String> {
    for (id, path) in db::preview_images(conn)? {
        if let Some(here) = copy_here(&path, previews) {
            db::set_preview_image(conn, id, &here.to_string_lossy())?;
        }
    }
    Ok(())
}

pub fn repoint_pictures(conn: &rusqlite::Connection, pictures: &Path) -> Result<(), String> {
    let rows: Vec<(i64, String)> = conn
        .prepare("SELECT id, path FROM pictures")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .map_err(|e| e.to_string())?;
    for (id, path) in rows {
        if let Some(here) = copy_here(&path, pictures) {
            conn.execute("UPDATE pictures SET path = ?2 WHERE id = ?1", rusqlite::params![id, here.to_string_lossy().to_string()])
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn repoint_wall_pictures(conn: &rusqlite::Connection, pictures: &Path) -> Result<(), String> {
    let has: bool = conn
        .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'wall_items')", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if !has {
        return Ok(());
    }
    let rows: Vec<(String, String)> = conn
        .prepare("SELECT id, path FROM wall_items WHERE path IS NOT NULL")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .map_err(|e| e.to_string())?;
    for (id, path) in rows {
        if let Some(here) = copy_here(&path, pictures) {
            conn.execute("UPDATE wall_items SET path = ?2 WHERE id = ?1", rusqlite::params![id, here.to_string_lossy().to_string()]).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn repoint_backgrounds(conn: &rusqlite::Connection, backgrounds: &Path) -> Result<(), String> {
    fn walk(v: &mut serde_json::Value, dir: &Path) -> bool {
        match v {
            serde_json::Value::Object(m) => {
                let mut changed = false;
                for (k, x) in m.iter_mut() {
                    if k == "picture"
                        && let Some(s) = x.as_str()
                    {
                        if s.is_empty() || super::look::in_backgrounds(s, dir) {
                            continue;
                        }
                        let Some(name) = crate::thumbs::own_name(s).filter(|_| s.encode_utf16().count() < super::look::PICTURE_PATH_MAX) else { continue };
                        let here = dir.join(name);
                        if here.is_file() {
                            *x = serde_json::json!(here.to_string_lossy());
                            changed = true;
                        }
                    } else {
                        changed |= walk(x, dir);
                    }
                }
                changed
            }
            serde_json::Value::Array(a) => a.iter_mut().fold(false, |c, x| walk(x, dir) | c),
            _ => false,
        }
    }
    for key in super::look::PICTURE_KEYS {
        if let Some(mut v) = db::get_setting(conn, key)
            && walk(&mut v, backgrounds)
        {
            db::set_setting(conn, key, &v)?;
        }
    }
    Ok(())
}

pub fn repoint_moved(conn: &rusqlite::Connection, data: &Path) -> Result<(), String> {
    type Kind = fn(&rusqlite::Connection, &Path) -> Result<(), String>;
    let kinds: [(&str, Kind, &str); 4] = [
        ("pictures", repoint_pictures, "pictures"),
        ("wall pictures", repoint_wall_pictures, "pictures"),
        ("link previews' pictures", repoint_previews, "previews"),
        ("backgrounds", repoint_backgrounds, "backgrounds"),
    ];
    let mut tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let mut failed = vec![];
    fn with_failed(failed: &mut Vec<String>, e: rusqlite::Error) -> String {
        failed.push(e.to_string());
        failed.join("; ")
    }
    for (what, run, folder) in kinds {
        let sp = tx.savepoint().map_err(|e| with_failed(&mut failed, e))?;
        match run(&sp, &data.join(folder)) {
            Ok(()) => sp.commit().map_err(|e| with_failed(&mut failed, e))?,
            Err(e) => {
                drop(sp);
                eprintln!("The {what} weren't pointed at this data folder: {e}");
                failed.push(e);
                if conn.is_autocommit() {
                    return Err(failed.join("; "));
                }
            }
        }
    }
    tx.commit().map_err(|e| with_failed(&mut failed, e))?;
    if failed.is_empty() { Ok(()) } else { Err(failed.join("; ")) }
}

#[cfg(test)]
pub fn put_back_notes(conn: &mut rusqlite::Connection, src: &rusqlite::Connection, data: &Path) -> Result<(), String> {
    let ready = prepared(src, &sequences(conn), data)?;
    put_ready(conn, &ready)
}

pub fn put_ready(conn: &mut rusqlite::Connection, ready: &rusqlite::Connection) -> Result<(), String> {
    keep_given(ready, &sequences(conn))?;
    keep_local(ready, |k| db::get_setting(conn, k))?;
    keep_shown(ready, |k| db::get_setting(conn, k))?;
    keep_today(ready, Some(conn), db::now_ms())?;
    let b = rusqlite::backup::Backup::new(ready, conn).map_err(|e| e.to_string())?;
    match b.step(-1).map_err(|e| e.to_string())? {
        rusqlite::backup::StepResult::Done => Ok(()),
        other => Err(format!("the notes are in use ({other:?})")),
    }
}

pub const LOCAL_SETTINGS: [&str; 11] = ["file_hosts", "backup_dir", FAILED_ERROR, "backup_failed_at", "backup_last", NOTICE, NOTICE_AT, NOTICE_FILE, crate::whatsnew::SEEN, "float_geom", crate::float::SETTING];

pub fn keep_local(ready: &rusqlite::Connection, live: impl Fn(&str) -> Option<serde_json::Value>) -> Result<(), String> {
    for key in LOCAL_SETTINGS {
        match live(key) {
            Some(v) => db::set_setting(ready, key, &v)?,
            None => {
                ready.execute("DELETE FROM settings WHERE key = ?1", [key]).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

pub const SHOWN_ONCE: [&str; 5] = ["wall_tour_seen", "wall_tour_offered", "tour_seen", "tour_offered", "settings_tour_seen"];

pub fn keep_shown(ready: &rusqlite::Connection, live: impl Fn(&str) -> Option<serde_json::Value>) -> Result<(), String> {
    let set = |v: &serde_json::Value| !(v.is_null() || *v == serde_json::json!(false) || *v == serde_json::json!(0));
    for key in SHOWN_ONCE {
        let Some(here) = live(key).filter(|v| set(v)) else { continue };
        if !db::get_setting(ready, key).is_some_and(|v| set(&v)) {
            db::set_setting(ready, key, &here)?;
        }
    }
    Ok(())
}

pub fn keep_today(ready: &rusqlite::Connection, live: Option<&rusqlite::Connection>, now: i64) -> Result<(), String> {
    let int = |c: &rusqlite::Connection, k: &str| db::get_setting(c, k).and_then(|v| v.as_i64());
    let text = |c: &rusqlite::Connection, k: &str| db::get_setting(c, k).and_then(|v| v.as_str().map(String::from));
    for key in ["lookback_last", "tidy_last"] {
        let today = match live {
            Some(c) => int(c, key),
            None => Some(now),
        };
        if let Some(t) = today.filter(|t| int(ready, key).is_none_or(|b| *t > b)) {
            db::set_setting(ready, key, &serde_json::json!(t))?;
        }
    }
    if let Some(c) = live {
        match int(c, "tidy_snooze") {
            Some(s) => db::set_setting(ready, "tidy_snooze", &serde_json::json!(s))?,
            None => {
                ready.execute("DELETE FROM settings WHERE key = 'tidy_snooze'", []).map_err(|e| e.to_string())?;
            }
        }
        if let Some(d) = text(c, "lookback_dismissed").filter(|d| text(ready, "lookback_dismissed").is_none_or(|b| d.as_str() > b.as_str())) {
            db::set_setting(ready, "lookback_dismissed", &serde_json::json!(d))?;
        }
    }
    Ok(())
}

pub fn keep_given(conn: &rusqlite::Connection, given: &[(String, i64)]) -> Result<(), String> {
    for (table, seq) in given {
        let raised = conn.execute("UPDATE sqlite_sequence SET seq = MAX(seq, ?2) WHERE name = ?1", rusqlite::params![table, seq]).map_err(|e| e.to_string())?;
        if raised == 0 {
            conn.execute("INSERT INTO sqlite_sequence (name, seq) VALUES (?1, ?2)", rusqlite::params![table, seq]).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn prepared(src: &rusqlite::Connection, given: &[(String, i64)], data: &Path) -> Result<rusqlite::Connection, String> {
    let mut ready = rusqlite::Connection::open_in_memory().map_err(|e| e.to_string())?;
    db::harden(&ready).map_err(|e| e.to_string())?;
    {
        let b = rusqlite::backup::Backup::new(src, &mut ready).map_err(|e| e.to_string())?;
        b.run_to_completion(256, std::time::Duration::ZERO, None).map_err(|e| e.to_string())?;
    }
    strip_foreign_schema(&ready)?;
    db::migrate(&ready)?;
    db::set_setting(&ready, OPENED_BY, &serde_json::json!("1.6.0"))?;
    keep_given(&ready, given)?;
    repoint_moved(&ready, data)?;
    Ok(ready)
}

pub fn strip_foreign_schema(conn: &rusqlite::Connection) -> Result<(), String> {
    let found: Vec<(String, String)> = conn
        .prepare("SELECT type, name FROM sqlite_master WHERE type IN ('trigger', 'view')")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .map_err(|e| e.to_string())?;
    for (kind, name) in found {
        let what = if kind == "trigger" { "TRIGGER" } else { "VIEW" };
        conn.execute_batch(&format!("DROP {what} IF EXISTS \"{}\"", name.replace('"', "\"\""))).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn sequences(conn: &rusqlite::Connection) -> Vec<(String, i64)> {
    conn.prepare("SELECT name, seq FROM sqlite_sequence").and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect()).unwrap_or_default()
}

pub const OPENED_BY: &str = "app_version";

pub const FAILED_ERROR: &str = "backup_error";

pub const NOTICE: &str = "backup_notice";

pub const NOTICE_AT: &str = "backup_notice_at";

pub const NOTICE_FILE: &str = "backup_notice_file";
