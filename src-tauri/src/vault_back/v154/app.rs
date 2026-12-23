// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.5.4's own app.rs (lib.rs: what its commands and its start do): taken from git by take.mjs, never edited by hand.

use super::{db, look, things, wall};
use super::db::{Item, Note, Picture};
use crate::{recovery, thumbs};
use rusqlite::Connection;

type R<T> = Result<T, String>;

pub fn ensure_inbox(conn: &Connection, space: &str) -> R<i64> {
    if let Some(id) = db::inbox_of(conn, space)? {
        return Ok(id);
    }
    let mut note = db::create_note(conn, "Inbox", space, "soft", "Butter")?;
    let min: f64 = conn.query_row("SELECT COALESCE(MIN(sort), 0) FROM notes", [], |r| r.get(0)).unwrap_or(0.0);
    note.sort = min - 1.0;
    db::update_note(conn, &note)?;
    Ok(note.id)
}

pub fn keep_inboxes(conn: &Connection, had: &[String]) -> R<()> {
    let now = db::inbox_spaces(conn)?;
    for space in had.iter().filter(|s| !now.contains(s)) {
        ensure_inbox(conn, space)?;
    }
    Ok(())
}

pub fn save_note(conn: &Connection, note: &Note) -> R<(Note, Vec<i64>)> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    let was_archived = db::get_note(conn, note.id).map(|n| n.archived).unwrap_or(false);
    let saved = db::update_note(conn, note)?;
    let put_away = if saved.archived && !was_archived { db::item_ids_of_note(conn, note.id) } else { vec![] };
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok((saved, put_away))
}

pub fn remove_note(conn: &Connection, id: i64) -> R<Vec<i64>> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    let ids = db::item_ids_of_note(conn, id);
    db::delete_note(conn, id)?;
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(ids)
}

pub fn new_note(conn: &Connection, title: &str, space: &str, palette: &str, color: &str, board: Option<i64>) -> R<Note> {
    db::create_note_on(conn, title, space, palette, color, board)
}

pub fn trash_in(conn: &Connection, ids: &[i64], at: Option<i64>, look: things::Look) -> R<(Vec<i64>, Trashed)> {
    let (quiet, at) = things::trash(conn, ids, at, look)?;
    Ok((quiet, Trashed { notes: ids.iter().filter_map(|id| db::get_note(conn, *id).ok()).collect(), things: things::list(conn)?, at }))
}

#[derive(serde::Serialize)]
pub struct Trashed {
    notes: Vec<Note>,
    things: Vec<things::Thing>,
    at: i64,
}

pub fn untrash_in(conn: &Connection, backs: &[things::Back]) -> R<Vec<Note>> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    things::untrash(conn, backs)?;
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(backs.iter().filter_map(|b| db::get_note(conn, b.id).ok()).collect())
}

pub fn put_back(conn: &Connection, notes: &[Note], items: &[Item], pictures: &[Picture]) -> R<()> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    db::restore_rows(conn, notes, items, pictures)?;
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())
}

pub fn file_key(path: &str) -> Option<String> {
    let name = path.rsplit(['\\', '/']).next()?.trim();
    (!name.is_empty()).then(|| name.to_lowercase())
}

pub fn unused_files(folder: &std::path::Path, used: &std::collections::HashSet<String>, before: std::time::SystemTime) -> Vec<std::path::PathBuf> {
    let Ok(entries) = std::fs::read_dir(folder) else { return vec![] };
    let Ok(entries) = entries.collect::<Result<Vec<_>, _>>() else { return vec![] };
    entries
        .into_iter()
        .filter(|e| e.metadata().is_ok_and(|m| m.is_file() && m.modified().is_ok_and(|t| t < before)))
        .map(|e| e.path())
        .filter(|p| file_key(&p.to_string_lossy()).is_some_and(|k| !used.contains(&k)))
        .collect()
}

pub fn used_files(conn: &Connection) -> R<(std::collections::HashSet<String>, bool)> {
    let pictures = db::picture_paths(conn)?;
    if pictures.is_empty() && db::picture_count(conn)? > 0 {
        return Err("the pictures couldn’t be listed".into());
    }
    let on_walls = wall::live_picture_paths(conn)?;
    let previews = db::preview_images(conn)?;
    let backgrounds = look::background_pictures(conn)?;
    let known = backgrounds.is_some();
    let used = pictures
        .into_iter()
        .chain(on_walls)
        .chain(previews.into_iter().map(|(_, p)| p))
        .chain(backgrounds.unwrap_or_default())
        .filter_map(|p| file_key(&p))
        .collect();
    Ok((used, known))
}

pub fn purge_at_start(dir: &std::path::Path, conn: &Connection, after_recovery: bool) -> R<()> {
    if after_recovery {
        return Ok(());
    }
    purge_in(dir, conn)
}

pub fn purge_in(dir: &std::path::Path, conn: &Connection) -> R<()> {
    let (mut used, mut looks_known) = used_files(conn)?;
    for aside in recovery::put_aside_files(dir) {
        let read = Connection::open_with_flags(&aside, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX)
            .map_err(|e| e.to_string())
            .and_then(|c| db::harden(&c).map(|_| c))
            .and_then(|c| used_files(&c));
        match read {
            Ok((names, known)) => {
                used.extend(names);
                looks_known &= known;
            }
            Err(e) => return Err(format!("{} can’t be read ({e})", aside.display())),
        }
    }
    let day_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600);
    for folder in ["pictures", "previews", "backgrounds"] {
        if folder == "backgrounds" && (!looks_known || !std::fs::metadata(dir.join(folder)).is_ok_and(|m| m.is_dir())) {
            continue;
        }
        for p in unused_files(&dir.join(folder), &used, day_ago) {
            let _ = std::fs::remove_file(&p);
        }
    }
    for p in thumbs::unused(&dir.join("pictures").join(thumbs::DIR), &used, day_ago) {
        let _ = std::fs::remove_file(&p);
    }
    Ok(())
}

pub fn drop_stand_in(conn: &Connection, id: i64) -> R<bool> {
    use rusqlite::OptionalExtension;
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let empty: bool = conn
        .query_row(
            "SELECT title = 'Inbox' AND archived = 0 AND NOT EXISTS (SELECT 1 FROM items WHERE note_id = ?1)
                AND NOT EXISTS (SELECT 1 FROM pictures WHERE note_id = ?1)
             FROM notes WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or(false);
    if empty {
        db::delete_note(conn, id)?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(empty)
}

pub fn first_setup(conn: &Connection) -> R<()> {
    if db::get_setting(conn, "first_run_done").is_none() {
        ensure_inbox(conn, "work")?;
        db::set_setting(conn, "first_run_done", &serde_json::json!(db::now_ms()))?;
    }
    Ok(())
}
