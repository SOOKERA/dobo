// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
#[macro_use]
mod i18n;
mod backup;
mod browser;
mod calc;
mod clock;
mod consent;
mod db;
mod export;
mod failure;
mod files;
mod filesplace;
mod float;
mod fullscreen;
pub mod install;
mod keeper;
mod kinds;
mod links;
mod look;
mod mend;
mod navkeys;
mod notify;
mod pages;
mod paths;
mod places;
mod preview;
#[cfg(test)]
mod quick;
pub mod release;
mod recovery;
mod report;
mod reminders;
mod rename;
mod repeat;
mod said;
mod search;
mod sticky;
mod terms;
mod things;
mod thumbs;
mod tray;
pub mod updates;
mod vault;
#[cfg(test)]
mod vault_back;
mod wall;
mod whatsnew;
mod window;

use db::{Everything, Item, Note, Picture, Place};
use rusqlite::Connection;
use std::str::FromStr;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
#[cfg(not(windows))]
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;

/// The app's name in one place. (It was called ZToDo while it was being made: the bundle
/// identifier, com.sookera.ztodo, keeps that name on purpose, as it names the folder where the
/// notes are; see paths.rs.)
pub const APP_NAME: &str = match option_env!("DOBO_TEST_NAME") {
    // A renamed test copy (DOBO_TEST_NAME and DOBO_TEST_IDENTIFIER set at build time) for trying
    // Setup without touching the real Dobo's start-with-Windows entry or notes. Never in a release
    // (scripts/release.ps1 refuses to build with them).
    Some(n) => n,
    None => "Dobo",
};

pub const DEFAULT_TOGGLE: &str = "Ctrl+Shift+Space";
pub const DEFAULT_DUMP: &str = "Ctrl+Shift+D";
pub const DEFAULT_SEARCH: &str = "Ctrl+F";

pub struct Keys {
    pub toggle: String,
    pub dump: String,
}

/// Milliseconds on a clock that only goes forward (since Dobo started): never set back by a time
/// sync or a change of the PC's clock, unlike `db::now_ms`.
pub(crate) fn steady_ms() -> u64 {
    static START: std::sync::LazyLock<std::time::Instant> = std::sync::LazyLock::new(std::time::Instant::now);
    START.elapsed().as_millis() as u64
}

/// The floating window has stayed still long enough to save where it is: `ms` since its last
/// move (`last`, on `steady_ms`) at `now`. A last move "after" now (it can't be) is seen as just
/// now: never a wait of hours, never a save in the middle of a drag.
pub(crate) fn still_for(last: u64, now: u64, ms: u64) -> bool {
    now.saturating_sub(last) >= ms
}

pub struct AppState {
    pub db: Mutex<Connection>,
    /// When the floating window last moved or resized (`steady_ms`); saved once it stays still.
    moves: AtomicU64,
    /// A saver is already waiting for the window to stay still (one at a time, not one per move).
    saving: AtomicBool,
    /// "Also open when the mouse reaches the screen edge".
    pub edge_open: AtomicBool,
    /// "Peek the note titles first" (with edge_open).
    pub edge_peek: AtomicBool,
    /// "Wait before opening" (with edge_open): how long the mouse stays against the edge first,
    /// in ms (0: a moment, the first way it worked).
    pub edge_wait: AtomicU32,
    /// The narrow strip of titles is showing (not the whole panel).
    pub peeking: AtomicBool,
    /// "Keep the panel open" (the pin in the header).
    pub pinned: AtomicBool,
    /// The pinned panel stepped aside for a full-screen app (it comes back when that ends).
    pub fs_hidden: AtomicBool,
    /// The full-screen watcher is running.
    pub fs_watching: AtomicBool,
    pub keys: Mutex<Keys>,
    /// The window settings read all the time (window.rs `Prefs`).
    pub prefs: Mutex<window::Prefs>,
    /// The global shortcuts ("toggle", "dump") another app holds: they do nothing until changed
    /// (Settings › Keyboard says so).
    pub taken: Mutex<Vec<String>>,
}

type R<T> = Result<T, String>;

/// The Inbox note of a space (made when missing). It comes first on the board.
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

/// After a change to the notes: a space whose Inbox just went (an undo archived, renamed or moved
/// it, a redo deleted it) has one again at once, the next note called "Inbox" or a new one. A
/// dump, the strip and the tray's count never find a space without its Inbox. (One that takes
/// the place of another keeps its board: the Inbox is shown off any board when the notes are
/// read, places.rs, so it has its board again when it is a plain note again.)
pub fn keep_inboxes(conn: &Connection, had: &[String]) -> R<()> {
    let now = db::inbox_spaces(conn)?;
    for space in had.iter().filter(|s| !now.contains(s)) {
        ensure_inbox(conn, space)?;
    }
    Ok(())
}

/// Saves a note (the space keeps its Inbox); also returns the lines to quiet when it was just
/// archived. All or nothing: never an Inbox gone without the one that takes its place.
fn save_note(conn: &Connection, note: &Note) -> R<(Note, Vec<i64>)> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    let was = db::get_note(conn, note.id).ok();
    let was_archived = was.as_ref().is_some_and(|n| n.archived);
    let saved = db::update_note(conn, note)?;
    // (A note that is a board too, or that waits in the Inbox: both sides kept in step.)
    if let Some(was) = &was {
        vault::note_saved(conn, was, &saved)?;
    }
    // (Its page keeps its name, space and board: what it comes back as after an older Dobo's delete.)
    pages::refresh(conn, note.id)?;
    let put_away = if saved.archived && !was_archived { db::item_ids_of_note(conn, note.id) } else { vec![] };
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok((saved, put_away))
}

/// Deletes a note with its lines and pictures (the space keeps its Inbox, all or nothing); returns
/// its lines, to clear their notifications, and whether it went to the Trash instead. Removing a
/// note never removes its writing (pages.rs): a note whose page holds something (or that has a kind
/// or details: vault.rs `kept`) goes to the Trash, unless deleted `for_good` (or from the Trash
/// already), when its page is only marked gone, so an Undo (`restore`) brings it back. A page that
/// holds nothing goes with its note. Never a note that is a board too: its board is deleted, with
/// it (`put_away_place`).
fn remove_note(conn: &Connection, id: i64, for_good: bool, look: things::Look) -> R<(Vec<i64>, bool)> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    if vault::stands_for_board(conn, id)? {
        return Err(tr!("This note is also a board: delete the board instead.", "Cette note est aussi un tableau : supprimez plutôt le tableau."));
    }
    let kept = vault::kept(conn, id)?;
    let in_trash = things::list(conn)?.iter().any(|t| t.note_id == Some(id) && t.away.as_deref() == Some(things::TRASH));
    let trashed = kept && !for_good && !in_trash;
    let ids = if trashed {
        things::trash(conn, &[id], None, look)?.0
    } else {
        let ids = db::item_ids_of_note(conn, id);
        if let Some(t) = things::row(conn, "note_id = ?1", [id])? {
            links::last_seen(conn, &t.address)?;
        }
        if kept {
            pages::mark_gone(conn, id, look.now)?;
        } else {
            pages::drop_of_note(conn, id)?;
        }
        db::delete_note(conn, id)?;
        ids
    };
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok((ids, trashed))
}

/// Short-lived files (Sticky Notes being read): see `paths::temp_dir`.
pub(crate) fn temp_dir(app: &AppHandle) -> R<std::path::PathBuf> {
    paths::temp_dir(app.path().app_cache_dir().map_err(|e| e.to_string()))
}

/// The whole board (`db::load_all`). One value of a wrong type, a letter that is none, is enough for
/// it not to be read, or for its boards or its pages not to be: made right (mend.rs), then read
/// again; when they can't be (no room for a copy of them first), read from a copy in memory.
fn read_all(conn: &Connection) -> R<Everything> {
    // (Tried once: something that stays unread all the same isn't gone through at every reading.)
    static IN_VAIN: AtomicBool = AtomicBool::new(false);
    let read = db::load_all(conn);
    match &read {
        Ok(all) if !all.unread || IN_VAIN.load(Ordering::Relaxed) => return read,
        Err(e) => eprintln!("The board can't be read as it is: {e}"),
        _ => {}
    }
    match mend::whole(conn) {
        Ok(()) => {
            let again = db::load_all(conn);
            IN_VAIN.store(again.as_ref().is_ok_and(|a| a.unread), Ordering::Relaxed);
            again
        }
        Err(e) => {
            eprintln!("The notes couldn't be made right: {e}");
            mend::in_memory(conn).and_then(|c| db::load_all(&c)).or(read)
        }
    }
}

#[tauri::command]
fn load_all(window: tauri::WebviewWindow, state: State<AppState>) -> R<Everything> {
    // The main window has loaded and reached the notes: a new version on trial is up, and the
    // calculations can be worked out, once it has drawn itself.
    if window.label() == "main" {
        updates::app_ready();
        keeper::loaded();
    }
    let mut all = {
        let conn = state.db.lock().unwrap();
        // Ticked repeating tasks whose next day has come (at a start, after a restore) are
        // to-dos again before the board reads them.
        let reopened = db::reopen_due(&conn, db::now_ms()).unwrap_or_default();
        // (Read by another window: the board hears of them, and of the times their steps were
        // done, while the notes are held: a change saved after this never reaches the board
        // before it.)
        if window.label() != "main" {
            for (id, rows) in db::steps_logs(&conn, &reopened).unwrap_or_default() {
                emit_done_log(window.app_handle(), id, rows);
            }
            for it in reopened {
                let _ = window.app_handle().emit_to("main", "item-updated", it);
            }
        }
        read_all(&conn)?
    };
    // (Their thumbs, and the walls' pictures their ladders, found after the notes are let go: a
    // slow drive never holds them.)
    if let Ok(pictures) = paths::sub("pictures") {
        thumbs::attach_all(&mut all.pictures, &mut all.wall_items, &pictures);
    }
    all.files_place = Some(filesplace::view());
    Ok(all)
}

/// A new note, on a board of its space (`board_id`; None: its main board), or waiting in the
/// Inbox (`waiting`: its board is then none).
#[tauri::command]
fn create_note(state: State<AppState>, title: String, space: String, palette: String, color: String, board_id: Option<i64>, waiting: Option<bool>) -> R<Note> {
    new_note(&state.db.lock().unwrap(), &title, &space, &palette, &color, if waiting == Some(true) { Where::Inbox } else { Where::Board(board_id) })
}

/// Where a new note goes.
enum Where {
    /// A board (None: the main one).
    Board(Option<i64>),
    Inbox,
}

/// `create_note`. (Called "Inbox" in a space without one, it is that space's Inbox, shown off any
/// board: places.rs.) A waiting one: the note and its mark in one transaction.
fn new_note(conn: &Connection, title: &str, space: &str, palette: &str, color: &str, to: Where) -> R<Note> {
    match to {
        Where::Board(board) => db::create_note_on(conn, title, space, palette, color, board),
        Where::Inbox => vault::all_or_nothing(conn, || {
            let n = db::create_note_on(conn, title, space, palette, color, None)?;
            vault::wait(conn, n.id)?;
            Ok(n)
        }),
    }
}

/// Every board and folder (places.rs; `load_all` brings them too).
#[tauri::command]
fn list_places(state: State<AppState>) -> R<Vec<Place>> {
    places::list(&state.db.lock().unwrap())
}

/// A new board or folder (`kind`) in a folder of `space` (`parent_id`; None: the top level), at
/// `sort` (None: after the last of its kind there).
#[tauri::command]
fn create_place(state: State<AppState>, space: String, kind: String, parent_id: Option<i64>, name: String, sort: Option<f64>) -> R<Place> {
    places::create(&state.db.lock().unwrap(), &space, &kind, parent_id, &name, sort)
}

/// `title`: the Undo of a rename gives the board's own note its title back too (places.rs `rename`).
#[tauri::command]
fn rename_place(state: State<AppState>, id: i64, name: String, title: Option<String>) -> R<Place> {
    places::rename(&state.db.lock().unwrap(), id, &name, title.as_deref())
}

/// Into another folder (`parent_id`; None: the top level) and/or to another `sort`.
#[tauri::command]
fn move_place(state: State<AppState>, id: i64, parent_id: Option<i64>, sort: Option<f64>) -> R<Place> {
    places::move_to(&state.db.lock().unwrap(), id, parent_id, sort)
}

/// Deletes a board (its notes go to the main board) or a folder (its contents move up a level);
/// returns what it changed, for Undo (`put_back_place`).
#[tauri::command]
fn delete_place(state: State<AppState>, id: i64) -> R<places::Deleted> {
    places::delete(&state.db.lock().unwrap(), id)
}

/// Undo of `delete_place`: everything back as it was, with the same ids.
#[tauri::command]
fn put_back_place(state: State<AppState>, deleted: places::Deleted) -> R<()> {
    places::put_back(&state.db.lock().unwrap(), &deleted)
}

/// Puts a note on a board (None: its main board); a board of the other space takes it there too.
#[tauri::command]
fn set_note_board(state: State<AppState>, note_id: i64, board_id: Option<i64>) -> R<Note> {
    let conn = state.db.lock().unwrap();
    let note = places::set_note_board(&conn, note_id, board_id)?;
    pages::refresh(&conn, note_id)?;
    Ok(note)
}

/// Clears the notifications of these lines (their buttons would do nothing any more).
pub(crate) fn clear_items(app: &AppHandle, ids: &[i64]) {
    for id in ids {
        reminders::clear_ring(app, *id);
    }
}

#[tauri::command]
fn update_note(app: AppHandle, state: State<AppState>, note: Note) -> R<Note> {
    let (saved, put_away) = save_note(&state.db.lock().unwrap(), &note)?;
    // Archived: its reminders go quiet, notifications included.
    clear_items(&app, &put_away);
    Ok(saved)
}

/// Deleting keeps the picture files for a day, so Undo can bring everything back; files no
/// note uses any more are cleaned up at the next start. A note whose page holds something goes to
/// the Trash instead, unless `for_good` (Empty the Trash): the answer says so, and the board reads
/// the notes again (`remove_note`).
#[tauri::command]
fn delete_note(app: AppHandle, state: State<AppState>, id: i64, for_good: Option<bool>) -> R<Deleted> {
    let (ids, trashed) = remove_note(&state.db.lock().unwrap(), id, for_good.unwrap_or(false), things::Look::at(db::now_ms()))?;
    clear_items(&app, &ids);
    search::reconcile_soon();
    Ok(Deleted { trashed })
}

/// What `delete_note` answers.
#[derive(serde::Serialize)]
struct Deleted {
    /// It went to the Trash (its page holds something), not deleted.
    trashed: bool,
}

/// Notes into the Trash (things.rs `trash`: archived and marked, for 30 days; `at`: the time they
/// went in first, for a Redo or the Undo of a Put back; None: now). Their reminders go quiet,
/// notifications included. What is in the Trash now, and the Trash's time.
#[tauri::command]
fn trash_notes(app: AppHandle, state: State<AppState>, ids: Vec<i64>, at: Option<i64>) -> R<Trashed> {
    let (quiet, trashed) = trash_in(&state.db.lock().unwrap(), &ids, at, things::Look::at(db::now_ms()))?;
    clear_items(&app, &quiet);
    Ok(trashed)
}

/// `trash_notes` itself, but for the notifications (its tests go through it). Notes put in again at
/// the time they had (`at`) have a day there at least (things.rs `not_tonight`).
fn trash_in(conn: &Connection, ids: &[i64], at: Option<i64>, look: things::Look) -> R<(Vec<i64>, Trashed)> {
    let at = match at {
        Some(at) => Some((at, things::not_tonight(at, things::clock_now(conn, look)?))),
        None => None,
    };
    let (quiet, at) = things::trash_again(conn, ids, at, look)?;
    Ok((quiet, Trashed { notes: ids.iter().filter_map(|id| db::get_note(conn, *id).ok()).collect(), things: things::list(conn)?, at }))
}

/// What `trash_notes` answers.
#[derive(serde::Serialize)]
struct Trashed {
    /// The notes as saved now.
    notes: Vec<Note>,
    things: Vec<things::Thing>,
    /// The Trash's time (its clock: things.rs `Clock`).
    at: i64,
}

/// Notes out of the Trash, each as it says (things.rs `untrash`): Put back (on its board, or in
/// the Archive it was deleted from), or an Undo (as it was before it went). The notes as saved now.
#[tauri::command]
fn untrash_notes(state: State<AppState>, backs: Vec<things::Back>) -> R<Vec<Note>> {
    let back = untrash_in(&state.db.lock().unwrap(), &backs);
    search::reconcile_soon();
    back
}

/// `untrash_notes` itself (its tests go through it): out of the Trash and the space's Inbox kept,
/// in one transaction (`things::untrash` runs inside it: audit D H1).
fn untrash_in(conn: &Connection, backs: &[things::Back]) -> R<Vec<Note>> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    things::untrash(conn, backs)?;
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(backs.iter().filter_map(|b| db::get_note(conn, b.id).ok()).collect())
}

/// The Trash's time now (its clock moved on: things.rs `Clock`), for "Gone in 12 days".
#[tauri::command]
fn trash_clock(state: State<AppState>) -> R<i64> {
    trash_clock_in(&state.db.lock().unwrap(), things::Look::at(db::now_ms()))
}

/// `trash_clock` itself (its tests go through it).
fn trash_clock_in(conn: &Connection, look: things::Look) -> R<i64> {
    things::clock_now(conn, look)
}

/// Undo after a delete: notes, lines and pictures back as they were. (Off the main thread: a
/// big note's lines are written back in one go, which the windows don't wait for.)
#[tauri::command(async)]
fn restore(state: State<AppState>, notes: Vec<Note>, items: Vec<Item>, pictures: Vec<Picture>) -> R<()> {
    put_back(&state.db.lock().unwrap(), &notes, &items, &pictures)
}

/// Undo after a delete, all or nothing (the space keeps its Inbox).
fn put_back(conn: &Connection, notes: &[Note], items: &[Item], pictures: &[Picture]) -> R<()> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let had = db::inbox_spaces(conn)?;
    db::restore_rows(conn, notes, items, pictures)?;
    // Their pages are theirs again (deleted for good, then undone: pages.rs `ungone`).
    pages::ungone(conn, &notes.iter().map(|n| n.id).collect::<Vec<_>>())?;
    for n in notes {
        vault::restored(conn, n.id, things::Look::at(db::now_ms()))?;
    }
    keep_inboxes(conn, &had)?;
    tx.commit().map_err(|e| e.to_string())?;
    search::reconcile_soon();
    Ok(())
}

#[tauri::command]
fn reorder_notes(state: State<AppState>, ids: Vec<i64>) -> R<()> {
    db::reorder_notes(&mut state.db.lock().unwrap(), &ids)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn create_item(
    state: State<AppState>,
    note_id: i64,
    kind: String,
    text: String,
    due_at: Option<i64>,
    parent_id: Option<i64>,
    alarm: Option<String>,
    link: Option<serde_json::Value>,
    file: Option<String>,
) -> R<Item> {
    db::create_item(
        &state.db.lock().unwrap(),
        db::NewItem {
            note_id,
            kind: &kind,
            text: &text,
            due_at,
            parent_id,
            alarm: alarm.as_deref().unwrap_or("reminder"),
            link: link.as_ref(),
            file: file.as_deref(),
        },
    )
}

/// Saves a line. `keep_time`: a repeat keeps its own time of day though its time changes (one
/// occurrence moved on its own: the Calendar's late lines moved to another day). `ring_back`: an
/// Undo of a new time gives the reminder's state back as it was (db.rs `RingBack`).
#[tauri::command]
fn update_item(app: AppHandle, window: tauri::Window, state: State<AppState>, item: Item, keep_time: Option<bool>, ring_back: Option<db::RingBack>) -> R<Item> {
    let conn = state.db.lock().unwrap();
    let (it, log, steps) = db::update_item_keeping(&conn, &item, keep_time.unwrap_or(false), ring_back.as_ref())?;
    // (While the notes are held: a ring the clock makes right after, at the new time, is never
    // cleared by this.)
    if it.ring_state.is_empty() || it.done_at.is_some() {
        reminders::clear_ring(&app, it.id);
    }
    // A task ticked: its steps' reminders are paused, their notifications go.
    if it.done_at.is_some() {
        for s in &steps {
            reminders::clear_ring(&app, s.id);
        }
    }
    // (Open again at once: the times its steps were done stay in the look back.)
    let steps_logs = db::steps_logs(&conn, &steps).unwrap_or_default();
    // Steps paused or brought back with their task show it on the board. (All told while the
    // notes are held: a change saved after this never reaches the board before it.)
    for s in steps {
        let _ = app.emit_to("main", "item-updated", s);
    }
    // A change made from the quick dump bar (a link's preview arriving) shows on the board.
    if window.label() != "main" {
        let _ = app.emit_to("main", "item-updated", it.clone());
    }
    // A repeating task ticked or unticked: its history, for the board (History, the look back).
    if let Some(rows) = log {
        emit_done_log(&app, it.id, rows);
    }
    for (id, rows) in steps_logs {
        emit_done_log(&app, id, rows);
    }
    Ok(it)
}

/// Undo of a repeating task's "Done" once it is open again (its next day came meanwhile): that
/// time leaves its history. Returns the line's history.
#[tauri::command]
fn forget_done(state: State<AppState>, item_id: i64, done_at: i64) -> R<Vec<db::Done>> {
    let conn = state.db.lock().unwrap();
    db::forget_done(&conn, item_id, done_at)?;
    db::done_log_of(&conn, item_id)
}

/// What an Undo of an opening gives back (`undo_tick`).
#[derive(serde::Serialize)]
struct UndoneTick {
    item: Item,
    steps: Vec<Item>,
    log: Vec<db::Done>,
}

/// The Undo of what opened a repeating task again (its "Done" once its next day came, or a change
/// that opened it at once), in one go (`db::undo_tick`): the line as it was, its steps as they
/// were, and (`forget`) that tick's time out of its history.
#[tauri::command]
fn undo_tick(app: AppHandle, state: State<AppState>, item: Item, forget: Option<i64>, steps: Vec<Item>) -> R<UndoneTick> {
    let conn = state.db.lock().unwrap();
    let (item, log, steps) = db::undo_tick(&conn, &item, forget, &steps, db::now_ms())?;
    // (While the notes are held: a fresh step's notification goes; its own ring comes again from
    // its reminder as it was.)
    reminders::clear_ring(&app, item.id);
    for s in &steps {
        reminders::clear_ring(&app, s.id);
    }
    Ok(UndoneTick { item, steps, log: log.unwrap_or_default() })
}

/// A line's history changed: all of it, to the board.
pub(crate) fn emit_done_log(app: &AppHandle, item_id: i64, rows: Vec<db::Done>) {
    let _ = app.emit_to("main", "done-log", serde_json::json!({ "item_id": item_id, "rows": rows }));
}

#[tauri::command]
fn delete_item(app: AppHandle, state: State<AppState>, id: i64) -> R<()> {
    let ids = {
        let conn = state.db.lock().unwrap();
        let ids = db::subtree_ids(&conn, id);
        db::delete_item(&conn, id)?;
        ids
    };
    // The line and its steps: their notifications go too.
    clear_items(&app, &ids);
    Ok(())
}

/// A file's name as the clean-up compares it: the name alone, in lower case. The notes may name
/// the same file another way (another letter case, as when a portable Dobo is started through a
/// path typed differently, or slashes the other way): it is still in use.
fn file_key(path: &str) -> Option<String> {
    let name = path.rsplit(['\\', '/']).next()?.trim();
    (!name.is_empty()).then(|| name.to_lowercase())
}

/// Files in `folder` older than `before` that nothing uses (`used`: from `file_key`). Nothing when
/// the folder can't be listed whole (not there, a linked folder on a drive that's gone, a listing
/// that fails midway): nothing is cleaned up there this time.
fn unused_files(folder: &std::path::Path, used: &std::collections::HashSet<String>, before: std::time::SystemTime) -> Vec<std::path::PathBuf> {
    let Ok(entries) = std::fs::read_dir(folder) else { return vec![] };
    let Ok(entries) = entries.collect::<Result<Vec<_>, _>>() else { return vec![] };
    entries
        .into_iter()
        .filter(|e| e.metadata().is_ok_and(|m| m.is_file() && m.modified().is_ok_and(|t| t < before)))
        .map(|e| e.path())
        .filter(|p| file_key(&p.to_string_lossy()).is_some_and(|k| !used.contains(&k)))
        .collect()
}

/// Every picture file the notes and looks use (`file_key`s): note pictures, the walls' pictures
/// (their live rows: wall.rs), link previews' pictures and the board's background pictures. Any read that fails is an error, and so is an
/// empty answer while the notes do have pictures: never "nothing is used", which would delete
/// every picture. With whether the background pictures are known (`false`: a look setting that
/// can't be read, `look::background_pictures`: the backgrounds folder is then left alone).
fn used_files(conn: &Connection) -> R<(std::collections::HashSet<String>, bool)> {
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

/// Picture files in Dobo's folder that no note (nor look) uses any more and are older than a day
/// (kept that long so Undo can bring a deleted note back with its pictures, or a look its
/// background picture; at start, nothing can be undone any more). When the notes can't be read
/// (locked, damaged), nothing is cleaned up this time; nor right after a choice on the recovery
/// screen (`after_recovery`: the notes just put back may be an older backup's).
fn purge_unused_pictures(app: &AppHandle, after_recovery: bool) {
    let Ok(dir) = paths::data_dir() else { return };
    let state = app.state::<AppState>();
    let conn = state.db.lock().unwrap();
    if let Err(e) = purge_at_start(&dir, &conn, after_recovery) {
        eprintln!("Pictures not cleaned up this time: {e}");
    }
}

/// `purge_unused_pictures` in the data folder `dir`, whose notes are `conn`: none right after a
/// choice on the recovery screen (`after_recovery`).
fn purge_at_start(dir: &std::path::Path, conn: &Connection, after_recovery: bool) -> R<()> {
    if after_recovery {
        return Ok(());
    }
    purge_in(dir, conn)
}

/// The files the notes hold, by their names: what no clean-up removes, and what a move out of a
/// folder that isn't this Dobo's alone takes along.
pub(crate) struct KeptFiles {
    /// Notes' and walls' pictures, link previews' and backgrounds (`file_key`s).
    used: std::collections::HashSet<String>,
    /// False: a look setting can't be read, so which backgrounds are used isn't known.
    looks_known: bool,
    /// The pages' pictures and files.
    on_pages: std::collections::HashSet<String>,
}

impl KeptFiles {
    /// Those of the notes `conn` in the data folder `dir`. The notes put aside there
    /// (`broken-….sqlite`, recovery.rs) still name their pictures: those are kept while the file
    /// is there, so it can still be recovered whole. One that can't be read at all is an error.
    pub(crate) fn of(dir: &std::path::Path, conn: &Connection) -> R<KeptFiles> {
        let (used, looks_known) = used_files(conn)?;
        let mut all = KeptFiles { used, looks_known, on_pages: pages::file_names(conn)? };
        for aside in recovery::put_aside_files(dir) {
            let read = Connection::open_with_flags(&aside, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX)
                .map_err(|e| e.to_string())
                .and_then(|c| db::harden(&c).map(|_| c))
                .and_then(|c| Ok((used_files(&c)?, pages::file_names(&c)?)));
            match read {
                Ok(((used, looks_known), on_pages)) => all.and(KeptFiles { used, looks_known, on_pages }),
                Err(e) => return Err(format!("{} can’t be read ({e})", aside.display())),
            }
        }
        // (A file a page let go less than a day ago is kept a day from then, not from when it was
        // first stored: a block cut, Dobo restarted, then pasted, still has its picture: audit D4.)
        all.on_pages.extend(pages::let_go_lately(conn, db::now_ms(), 24 * 3600 * 1000)?);
        all.on_pages = all.on_pages.into_iter().map(|n| n.to_lowercase()).collect();
        Ok(all)
    }

    /// Those of `o` too.
    fn and(&mut self, o: KeptFiles) {
        self.used.extend(o.used);
        self.looks_known &= o.looks_known;
        self.on_pages.extend(o.on_pages);
    }

    /// Every name they hold a file by, in lower case.
    pub(crate) fn names(&self) -> impl Iterator<Item = &String> {
        self.used.iter().chain(&self.on_pages)
    }

    /// Whether the notes hold `file` ("pictures/1-0.png", in lower case).
    pub(crate) fn holds(&self, file: &str) -> bool {
        match file.split_once('/') {
            Some((pages::PICTURES, name)) => self.on_pages.contains(name),
            Some(("backgrounds", _)) if !self.looks_known => true,
            Some((_, name)) => self.used.contains(name),
            None => false,
        }
    }
}

/// `purge_unused_pictures` in the data folder `dir`, whose notes are `conn`. Notes put aside that
/// can't be read: nothing is cleaned up while they are there (`KeptFiles::of`).
fn purge_in(dir: &std::path::Path, conn: &Connection) -> R<()> {
    // (Pictures and files in a folder chosen elsewhere that can't be reached now, a drive
    // unplugged: nothing is cleaned up, there nor in the folder where new ones wait.)
    if !filesplace::reachable_for(dir) {
        return Ok(());
    }
    clean_files(dir, &KeptFiles::of(dir, conn)?);
    Ok(())
}

/// The files older than a day that `kept` doesn't name removed from the folders of files of the
/// data folder `dir`: in a folder chosen for them, only those this Dobo put there
/// (filesplace.rs `Clean`: another file there is somebody's). A look setting that can't be read:
/// the background pictures stay, the rest is cleaned up.
fn clean_files(dir: &std::path::Path, kept: &KeptFiles) {
    let may = filesplace::Clean::of(dir);
    if matches!(may, filesplace::Clean::Nothing) {
        return;
    }
    let files = filesplace::files_root(dir);
    let day_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600);
    let mut gone = vec![];
    let mut remove = |found: Vec<std::path::PathBuf>| {
        for p in found {
            // (Its day is looked at again: stored once more just now, it stays, `store_from`.)
            if let Ok(rel) = p.strip_prefix(&files)
                && may.may(rel)
                && std::fs::metadata(&p).and_then(|m| m.modified()).is_ok_and(|t| t < day_ago)
                && std::fs::remove_file(&p).is_ok()
            {
                gone.push(rel.to_path_buf());
            }
        }
    };
    // The pages' pictures and files no page names any more too (pages in the Trash, gone ones that
    // Undo may still bring back, and those of notes put aside included). The thumbs of the pictures
    // gone first (never one whose picture is still used): they are this Dobo's as their pictures are.
    for (folder, used) in [("pictures", &kept.used), (pages::PICTURES, &kept.on_pages)] {
        remove(thumbs::unused(&files.join(folder).join(thumbs::DIR), used, day_ago));
    }
    for (folder, used) in [("pictures", &kept.used), ("previews", &kept.used), ("backgrounds", &kept.used), (pages::PICTURES, &kept.on_pages)] {
        // (The backgrounds only while the looks are known and the folder is one that's there:
        // your last picture is kept, not forgotten, while it can't be reached, look::known_gone.)
        if folder == "backgrounds" && (!kept.looks_known || !std::fs::metadata(files.join(folder)).is_ok_and(|m| m.is_dir())) {
            continue;
        }
        remove(unused_files(&files.join(folder), used, day_ago));
    }
    may.went(dir, &gone);
}

#[tauri::command]
fn set_setting(app: AppHandle, state: State<AppState>, key: String, value: serde_json::Value) -> R<()> {
    if key == "edge_open" {
        state.edge_open.store(value.as_bool().unwrap_or(false), Ordering::Relaxed);
        window::wake_edge_watch();
    }
    if key == "edge_peek" {
        state.edge_peek.store(value.as_bool().unwrap_or(false), Ordering::Relaxed);
    }
    if key == "edge_wait" {
        state.edge_wait.store(window::edge_wait(Some(&value)), Ordering::Relaxed);
    }
    let conn = state.db.lock().unwrap();
    db::set_setting(&conn, &key, &value)?;
    if window::PREF_KEYS.contains(&key.as_str()) {
        window::reload_prefs(&app, &conn);
    }
    if key == "dark_mode" {
        look::changed(&app, &conn);
    }
    if key == "language" {
        // Notifications, the tray menu and dialogs follow at once; so does the quick dump bar.
        let choice = value.as_str().unwrap_or("system");
        i18n::set(choice);
        // The installed copy: Dobo Setup and the uninstaller speak it too (the language in use,
        // also when following Windows).
        install::tell_setup(i18n::resolve(choice));
        drop(conn);
        refresh_tray(&app);
        let _ = app.emit("language", ());
    }
    if key == "clock" && clock::set_hour12(clock::is_12_hour(Some(&value))) {
        // Notifications follow at once; so does every window (the quick dump bar too).
        let _ = app.emit("clock-format", clock::hour12());
    }
    Ok(())
}

/// The language setting ("system", "en", "fr") and the language Windows speaks ("en" / "fr").
#[derive(serde::Serialize)]
struct LanguageNow {
    choice: String,
    system: &'static str,
    /// Times show on a 12-hour clock ("3:00 PM"): Settings › Appearance › Clock.
    hour12: bool,
}

#[tauri::command]
fn language_now(app: AppHandle) -> LanguageNow {
    // (The recovery screen shows before the notes, and their setting, can be read: as Windows.)
    let choice = app.try_state::<AppState>().map(|s| i18n::choice(&s.db.lock().unwrap())).unwrap_or_else(|| "system".into());
    LanguageNow { choice, system: i18n::system(), hour12: clock::hour12() }
}

/// The tray's menu and tooltip, in the language and with the shortcuts as they are now. While a
/// picture or a zone floats on top, "Floating pictures" too (tray.rs `float_menu`): click-through
/// off, close them all.
fn tray_menu(app: &AppHandle, keys: &Keys) -> tauri::Result<Menu<tauri::Wry>> {
    let open = MenuItem::with_id(app, "open", tr!("Open {}", "Ouvrir {}", APP_NAME), true, None::<&str>)?;
    let dump = MenuItem::with_id(app, "dump", tr!("+ Dump  ({})", "+ Déposer  ({})", i18n::keys(&keys.dump)), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", tr!("Quit {}", "Quitter {}", APP_NAME), true, None::<&str>)?;
    match tray::float_menu(app)? {
        Some(floats) => Menu::with_items(app, &[&open, &dump, &floats, &quit]),
        None => Menu::with_items(app, &[&open, &dump, &quit]),
    }
}

pub(crate) fn refresh_tray(app: &AppHandle) {
    let Some(tray) = app.tray_by_id("main") else { return };
    let keys = {
        let st = app.state::<AppState>();
        let k = st.keys.lock().unwrap();
        Keys { toggle: k.toggle.clone(), dump: k.dump.clone() }
    };
    if let Ok(menu) = tray_menu(app, &keys) {
        let _ = tray.set_menu(Some(menu));
    }
    let _ = tray.set_tooltip(Some(format!("{APP_NAME}  ({})", i18n::keys(&keys.toggle))));
}

/// The dark-mode switch and whether it says dark right now (None: follow Windows).
#[tauri::command]
fn dark_mode_now(state: State<AppState>) -> look::DarkNow {
    look::dark_now(&state.db.lock().unwrap(), db::now_ms())
}

#[tauri::command]
fn inbox_for(state: State<AppState>, space: String) -> R<i64> {
    ensure_inbox(&state.db.lock().unwrap(), &space)
}

/// An Inbox made only to stand in for an old one sent back to the archive by an undo, in a space
/// that had none before that one came out: while it is still empty it goes, and the space is as
/// it was (the next line makes one again). Returns whether it went; with anything in it (a line
/// dumped meanwhile), it stays.
fn drop_stand_in(conn: &Connection, id: i64) -> R<bool> {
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

#[tauri::command]
fn drop_empty_inbox(state: State<AppState>, id: i64) -> R<bool> {
    drop_stand_in(&state.db.lock().unwrap(), id)
}

/// How many Windows Sticky Notes an import would bring in (0: none, or all already here). Only
/// reads a copy; the first start asks with it, and imports only when told to.
#[tauri::command(async)]
fn count_sticky_notes(app: AppHandle, state: State<AppState>) -> R<usize> {
    let found = sticky::read(&temp_dir(&app)?.join("sticky-import"))?;
    Ok(sticky::count_new(&state.db.lock().unwrap(), &found))
}

/// Brings in the Windows Sticky Notes not already here. Returns how many came in.
#[tauri::command(async)]
fn import_sticky_notes(app: AppHandle, state: State<AppState>) -> R<usize> {
    let tmp = temp_dir(&app)?.join("sticky-import");
    // Read first, then added with the notes held (only for that).
    let found = sticky::read(&tmp)?;
    sticky::import_found(&state.db.lock().unwrap(), found)
}

#[tauri::command]
fn window_info(app: AppHandle) -> window::WindowInfo {
    window::info_with_width(&app)
}

#[tauri::command]
fn hide_panel(app: AppHandle) {
    window::hide(&app);
}

/// The docked panel's width, dragged by its inner edge or picked in Settings (live; `save`
/// remembers it for this screen). Returns the width used (clamped, maybe snapped).
#[tauri::command]
fn resize_docked(app: AppHandle, width: f64, snap: bool, save: bool) -> Option<f64> {
    window::resize_docked(&app, width, snap, save)
}

/// "Keep the panel open": while on, a docked panel also steps aside for full-screen apps.
#[tauri::command]
fn set_pinned(app: AppHandle, state: State<AppState>, on: bool) {
    state.pinned.store(on, Ordering::SeqCst);
    if !on {
        state.fs_hidden.store(false, Ordering::SeqCst);
    } else {
        fullscreen::watch(&app);
    }
}

/// After a window setting changed (mode, side, width, screen): place the window again.
#[tauri::command]
fn apply_window(app: AppHandle) {
    if app.get_webview_window("main").and_then(|w| w.is_visible().ok()).unwrap_or(false) {
        window::show(&app);
    }
}

#[tauri::command]
fn set_float_on_top(app: AppHandle, state: State<AppState>, on: bool) -> R<()> {
    {
        let conn = state.db.lock().unwrap();
        db::set_setting(&conn, "float_on_top", &serde_json::json!(on))?;
        window::reload_prefs(&app, &conn);
    }
    if let Some(w) = app.get_webview_window("main")
        && window::info(&app).mode == "floating" {
            let _ = w.set_always_on_top(on);
        }
    Ok(())
}

#[tauri::command]
fn list_monitors(app: AppHandle) -> Vec<window::MonitorInfo> {
    window::list_monitors(&app)
}

// ---- Reminders ----

#[tauri::command]
fn answer_ring(app: AppHandle, item_id: i64, action: String) -> R<Item> {
    reminders::answer(&app, item_id, &action, None)
}

#[tauri::command]
fn tidy_answer(app: AppHandle, action: String) {
    reminders::tidy_answer(&app, &action);
}

/// The default rhythms, for Settings and the item menu.
#[tauri::command]
fn rhythm_presets() -> serde_json::Value {
    serde_json::json!({
        "gentle": reminders::Rhythm::preset("gentle"),
        "normal": reminders::Rhythm::preset("normal"),
        "insistent": reminders::Rhythm::preset("insistent"),
    })
}

// ---- Quick dump, links, files, pictures ----
//
// (`#[tauri::command(async)]`: a command that copies or writes files, or asks Windows to open
// one, runs off the main thread, so a slow drive or a big picture never freezes the windows,
// the tray and the shortcuts. Plain commands run on the main thread.)

#[tauri::command]
fn show_dump(app: AppHandle) {
    window::show_dump(&app);
}

#[tauri::command]
fn hide_dump(app: AppHandle) {
    window::hide_dump(&app);
}

/// A line dumped from the quick bar: into the Inbox of the space showing (Work when All).
/// The board is given just the new line, not everything read again: only when the space had
/// no Inbox (one was just made for it) does it read all again, to get that note too.
/// (Off the main thread, like every command that writes a little more: the windows, the tray
/// and the shortcuts never wait for the notes file.)
#[tauri::command(async)]
fn dump_item(app: AppHandle, state: State<AppState>, text: String, link: Option<serde_json::Value>, file: Option<String>) -> R<(Item, i64)> {
    let (item, waiting, made) = {
        let conn = state.db.lock().unwrap();
        let view = db::get_setting(&conn, "view").and_then(|v| v.as_str().map(String::from)).unwrap_or_default();
        let space = if view == "personal" { "personal" } else { "work" };
        let made = db::inbox_of(&conn, space)?.is_none();
        let inbox = ensure_inbox(&conn, space)?;
        let item = db::create_item(
            &conn,
            db::NewItem { note_id: inbox, kind: "task", text: &text, due_at: None, parent_id: None, alarm: "reminder", link: link.as_ref(), file: file.as_deref() },
        )?;
        (item, db::inbox_count(&conn), made)
    };
    if made {
        let _ = app.emit_to("main", "reload", ());
    } else {
        let _ = app.emit_to("main", "item-updated", item.clone());
    }
    Ok((item, waiting))
}

/// Help › Report a problem: what a report would carry (reads Dobo's problem notes, off the
/// window's thread).
#[tauri::command]
async fn report_info() -> R<report::ReportInfo> {
    tauri::async_runtime::spawn_blocking(report::report_info).await.map_err(|e| e.to_string())
}

/// Sends the report as the window shows it (online: not before the terms are accepted). The
/// report's reference, or why it didn't go.
#[tauri::command]
async fn report_send(description: String, look: String, language: String, problems: Vec<report::Problem>) -> Result<String, report::SendFail> {
    consent::check().map_err(|m| report::SendFail::Refused { message: m })?;
    tauri::async_runtime::spawn_blocking(move || report::send(&description, &look, &language, &problems)).await.map_err(|_| report::SendFail::Server)?
}

/// Send by email: a new message to support@sookera.com, and only that.
#[tauri::command]
fn report_mail(app: AppHandle, url: String) -> R<()> {
    if !report::mail_link_ok(&url) {
        return Err(tr!("Only an email to support@sookera.com opens from here.", "Seul un e-mail à support@sookera.com s’ouvre d’ici."));
    }
    app.opener().open_url(url, None::<&str>).map_err(|_| {
        tr!(
            "Couldn’t open your email app. Use Copy details and paste them into an email to support@sookera.com.",
            "Impossible d’ouvrir votre messagerie. Utilisez Copier les détails et collez-les dans un e-mail à support@sookera.com."
        )
    })
}

#[tauri::command]
async fn fetch_preview(url: String) -> R<preview::Preview> {
    // Online: not before the terms of use are accepted (consent.rs).
    consent::check()?;
    let dir = paths::sub("previews")?;
    tauri::async_runtime::spawn_blocking(move || preview::fetch(&url, &dir)).await.map_err(|e| e.to_string())?
}

/// Only the link of a line (the dump bar's preview, which arrives seconds later): the rest of
/// the line is left as it is now, so a move or a tick made meanwhile is not undone.
#[tauri::command]
fn set_item_link(app: AppHandle, state: State<AppState>, id: i64, link: Option<serde_json::Value>) -> R<Item> {
    let it = db::set_link(&state.db.lock().unwrap(), id, link.as_ref())?;
    let _ = app.emit_to("main", "item-updated", it.clone());
    Ok(it)
}

/// A file card was clicked: documents open with their app; a program or script is never
/// started from here, it is shown in its folder instead. Only files on this computer, or on a
/// computer allowed (files.rs: the card asks once per computer).
#[tauri::command(async)]
fn open_path(app: AppHandle, path: String) -> R<()> {
    let data = paths::data_dir().ok();
    let hosts = files::hosts_allowed(&app.state::<AppState>().db.lock().unwrap());
    let couldnt = |e: tauri_plugin_opener::Error| tr!("Windows couldn’t open it: {}", "Windows n’a pas pu l’ouvrir : {}", e);
    match files::decide(&path, data.as_deref(), &hosts)? {
        files::Open::Reveal(p) => app.opener().reveal_item_in_dir(p).map_err(couldnt),
        files::Open::Document(p) => app.opener().open_path(p.to_string_lossy(), None::<&str>).map_err(couldnt),
    }
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> R<()> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(tr!("Only web links open from here.", "Seuls les liens web s’ouvrent d’ici."));
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| tr!("Windows said: {}", "Windows a répondu : {}", e))
}

fn picture_ext(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().trim_start_matches('.') {
        "png" => "png",
        "gif" => "gif",
        "webp" => "webp",
        "bmp" => "bmp",
        _ => "jpg",
    }
}

fn new_picture_path(ext: &str) -> R<std::path::PathBuf> {
    let dir = paths::sub("pictures")?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(picture_path_in(&dir, ext))
}

/// A new picture's file right in `dir` (the data folder's pictures).
fn picture_path_in(dir: &std::path::Path, ext: &str) -> std::path::PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    // (Never the name of one already there: another Dobo may share a folder chosen for them.)
    loop {
        let path = dir.join(format!("{}-{}.{}", db::now_ms(), N.fetch_add(1, Ordering::Relaxed), picture_ext(ext)));
        if !path.exists() {
            return path;
        }
    }
}

/// A pasted picture (the bytes come as the request body).
#[tauri::command(async)]
fn save_picture(app: AppHandle, window: tauri::Window, state: State<AppState>, request: tauri::ipc::Request) -> R<Picture> {
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(String::from);
    let note_id: i64 = header("note-id").and_then(|v| v.parse().ok()).ok_or("note-id missing")?;
    let item_id: Option<i64> = header("item-id").and_then(|v| v.parse().ok());
    let ext = header("ext").unwrap_or_else(|| "png".into());
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("no picture".into()) };
    if bytes.len() as u64 > PICTURE_MAX {
        return Err(too_big());
    }
    let path = new_picture_path(&ext)?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    let p = add_kept_picture(&state, note_id, item_id, path)?;
    // (From the quick dump bar: the board is given just the new picture.)
    if window.label() != "main" {
        let _ = app.emit_to("main", "picture-added", p.clone());
    }
    Ok(p)
}

/// The biggest picture kept with a note, pasted or dropped.
const PICTURE_MAX: u64 = 40_000_000;
/// Said in a toast (a dropped file): short enough to show whole at 380 px, the same words as the page's `tooBig`.
fn too_big() -> String {
    tr!(
        "That picture is too big to keep (40 MB at most).",
        "Cette image est trop lourde pour être gardée (40 Mo au plus)."
    )
}

/// A picture file dropped on a note: copied next to the notes.
#[tauri::command(async)]
fn add_picture_file(state: State<AppState>, note_id: i64, item_id: Option<i64>, path: String) -> R<Picture> {
    let src = std::path::Path::new(&path);
    let meta = std::fs::metadata(src).map_err(|_| tr!("That picture can’t be read.", "Cette image ne peut pas être lue."))?;
    if !meta.is_file() {
        return Err(tr!("That isn’t a picture file.", "Ce n’est pas un fichier image."));
    }
    if meta.len() > PICTURE_MAX {
        return Err(too_big());
    }
    let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("png");
    let dest = new_picture_path(ext)?;
    std::fs::copy(src, &dest).map_err(|e| e.to_string())?;
    add_kept_picture(&state, note_id, item_id, dest)
}

/// The picture just written at `path` given to its note, where it is once the notes are held: a
/// move of the pictures that ended meanwhile took their folder elsewhere (filesplace.rs `landed`).
fn add_kept_picture(state: &State<AppState>, note_id: i64, item_id: Option<i64>, path: std::path::PathBuf) -> R<Picture> {
    let conn = state.db.lock().unwrap();
    db::add_picture(&conn, note_id, item_id, &filesplace::landed(path, true).to_string_lossy())
}

/// The thread running this at a lower priority than the windows' own, until it is dropped (a
/// thread of the pool, given back as it was).
struct BelowNormal;
impl BelowNormal {
    fn now() -> Self {
        #[cfg(windows)]
        // SAFETY: the calling thread's own pseudo handle, always valid.
        unsafe {
            use windows_sys::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_BELOW_NORMAL};
            SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);
        }
        BelowNormal
    }
}
impl Drop for BelowNormal {
    fn drop(&mut self) {
        #[cfg(windows)]
        // SAFETY: as above.
        unsafe {
            use windows_sys::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_NORMAL};
            SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_NORMAL);
        }
    }
}

/// The board-size copy of a picture of the pictures folder (thumbs.rs), made now unless it was
/// already; None when the picture is small enough as it is. One at a time, at a lower priority
/// than the windows: the board asks for them in calm moments, a few at a time, and when a picture
/// is added.
#[tauri::command]
async fn make_thumb(path: String) -> R<Option<thumbs::Thumb>> {
    let pictures = paths::sub("pictures")?;
    // (The pages' pictures too: their board-size copies are made the same way.)
    if !thumbs::is_own_picture(&path, &pictures) && !thumbs::is_own_picture(&path, &paths::sub(pages::PICTURES)?) {
        return Err(tr!("That isn’t one of Dobo’s pictures.", "Ce n’est pas une image de Dobo."));
    }
    tauri::async_runtime::spawn_blocking(move || on_thumbs_thread(|| thumbs::make(std::path::Path::new(&path)))).await.map_err(|e| e.to_string())?
}

/// `make` run as the thumbs are made: one at a time (the board's thumbs and the walls' rungs
/// alike), at a lower priority than the windows. On a thread that may wait (`spawn_blocking`).
fn on_thumbs_thread<T>(make: impl FnOnce() -> T) -> T {
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let _calm = BelowNormal::now();
    make()
}

#[tauri::command]
fn delete_picture(state: State<AppState>, id: i64) -> R<()> {
    db::delete_picture(&state.db.lock().unwrap(), id)?;
    Ok(())
}

// ---- The walls (wall.rs) ----

/// The page's changes to the walls (rows, then threads, in the order sent), all or nothing:
/// answers the rows touched, whole.
#[tauri::command(async)]
fn wall_write(state: State<AppState>, items: Vec<wall::WallPatch>, links: Vec<wall::LinkPatch>) -> R<wall::WallSaved> {
    wall::write(&state.db.lock().unwrap(), &items, &links)
}

/// A pasted picture put on a wall (the bytes come as the request body; the wall `board`, the
/// world point `x`, `y` it is centred on and its kind `ext` as headers). Never a web address:
/// only what the page was given.
#[tauri::command(async)]
fn wall_save_picture(state: State<AppState>, request: tauri::ipc::Request) -> R<wall::WallItem> {
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(String::from);
    let board = header("board").ok_or("board missing")?;
    let at = |k: &str| header(k).and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite()).ok_or(format!("{k} missing"));
    let (x, y) = (at("x")?, at("y")?);
    let ext = header("ext").unwrap_or_else(|| "png".into());
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("no picture".into()) };
    if bytes.len() as u64 > PICTURE_MAX {
        return Err(too_big());
    }
    let path = new_picture_path(&ext)?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    // (Its hash and size before the notes are held.)
    let file = wall::Imported::of_bytes(&path.to_string_lossy(), bytes);
    put_on_wall(&state, &board, x, y, file, wall::Came::Pasted)
}

/// A picture file dropped on a wall (a path on this computer, never a web address): copied next to
/// the notes, as a note's are, and centred on `x`, `y`.
#[tauri::command(async)]
fn wall_add_picture_file(state: State<AppState>, path: String, board: String, x: f64, y: f64) -> R<wall::WallItem> {
    let src = std::path::Path::new(&path);
    let cant = || tr!("That picture can’t be read.", "Cette image ne peut pas être lue.");
    let meta = std::fs::metadata(src).map_err(|_| cant())?;
    if !meta.is_file() {
        return Err(tr!("That isn’t a picture file.", "Ce n’est pas un fichier image."));
    }
    if meta.len() > PICTURE_MAX {
        return Err(too_big());
    }
    // (Read once: copied from these bytes, hashed and measured before the notes are held.)
    let bytes = std::fs::read(src).map_err(|_| cant())?;
    if bytes.len() as u64 > PICTURE_MAX {
        return Err(too_big());
    }
    let dest = new_picture_path(src.extension().and_then(|e| e.to_str()).unwrap_or("png"))?;
    std::fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    let file = wall::Imported::of_bytes(&dest.to_string_lossy(), &bytes);
    // (Its own name kept: its plain tile says it if it can't be shown, never Dobo's copy's.)
    let name = src.file_name().and_then(|n| n.to_str()).unwrap_or_default();
    put_on_wall(&state, &board, x, y, file, wall::Came::File(name))
}

/// A picture just copied into the pictures folder put on a wall (its file taken away again when it
/// can't be), then its first rungs queued.
fn put_on_wall(state: &State<AppState>, board: &str, x: f64, y: f64, mut file: wall::Imported, came: wall::Came) -> R<wall::WallItem> {
    let put = {
        let conn = state.db.lock().unwrap();
        file.path = filesplace::landed(std::path::PathBuf::from(&file.path), true).to_string_lossy().into_owned();
        wall::add_picture_as(&conn, board, x, y, &file, came)
    };
    let mut item = match put {
        Ok(item) => item,
        Err(e) => {
            let _ = std::fs::remove_file(&file.path);
            return Err(e);
        }
    };
    // (A new file: no rung made yet.)
    item.ladder = Some(vec![]);
    queue_rungs(&file);
    Ok(item)
}

/// The rungs a picture just put on a wall is first shown with (256 and 1024, each only below its
/// own long side), made in the background with the thumbs (`on_thumbs_thread`).
fn queue_rungs(file: &wall::Imported) {
    let Ok(pictures) = paths::sub("pictures") else { return };
    let wanted = rungs_wanted(file, &pictures);
    if wanted.is_empty() {
        return;
    }
    let path = file.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) = on_thumbs_thread(|| thumbs::make_rungs(std::path::Path::new(&path), &wanted)) {
            eprintln!("A wall picture's smaller copies weren't made: {e}");
        }
    });
}

/// `queue_rungs`' sizes for `file`: 256 and 1024, each below its own long side; none for a file
/// that isn't one of Dobo's own pictures (`pictures`): never a file elsewhere, nor a folder of
/// thumbs made beside it.
fn rungs_wanted(file: &wall::Imported, pictures: &std::path::Path) -> Vec<u32> {
    let Some((w, h)) = file.px else { return vec![] };
    if !thumbs::is_own_picture(&file.path, pictures) {
        return vec![];
    }
    [256, 1024].into_iter().filter(|n| *n < w.max(h)).collect()
}

/// The file of a note's picture (`path`) taken out onto a wall, read before the notes are held:
/// only a file of Dobo's own pictures folder (`pictures`) is hashed and measured. A path from a
/// backup may name another computer, which Dobo never reaches on its own: that one comes as a
/// plain tile, never read.
fn unpin_file(path: String, pictures: Option<&std::path::Path>) -> wall::Imported {
    if pictures.is_some_and(|p| thumbs::directly_in(&path, p)) {
        wall::Imported::of_file(&path)
    } else {
        wall::Imported { path, sha256: None, px: None }
    }
}

/// Put in the note: the wall's picture `wall_id` becomes one of the note's (`picture`: that exact
/// row back, for Undo and Redo), the same file. Answers the note's picture, with its thumb when it
/// has one.
#[tauri::command(async)]
fn wall_pin(state: State<AppState>, wall_id: String, note_id: i64, picture: Option<Picture>) -> R<Picture> {
    let mut p = wall::pin(&state.db.lock().unwrap(), &wall_id, note_id, picture.as_ref())?;
    if let Ok(pictures) = paths::sub("pictures") {
        thumbs::attach(std::slice::from_mut(&mut p), &pictures);
    }
    Ok(p)
}

/// Taken out of the note: the note's picture `picture_id` onto the wall `board`, centred on `x`,
/// `y`, `w` wide (`wall_id`: that row back at its own spot, for Undo and Redo), the same file.
#[tauri::command(async)]
fn wall_unpin(state: State<AppState>, picture_id: i64, board: String, x: f64, y: f64, w: f64, wall_id: Option<String>) -> R<wall::WallSaved> {
    // A new row: the picture's file hashed and measured before the notes are held for the change.
    // (Only a file of Dobo's own pictures folder is read: a path from a backup may name another
    // computer, which Dobo never reaches on its own. Another one comes as a plain tile.)
    let file = match wall_id {
        Some(_) => None,
        None => {
            let path = db::get_picture(&state.db.lock().unwrap(), picture_id).map_err(|_| tr!("That picture isn’t there any more.", "Cette image n’existe plus."))?.path;
            Some(unpin_file(path, paths::sub("pictures").ok().as_deref()))
        }
    };
    // (The wall's row, then the strokes it had on the wall before it went into its note: W9.)
    let mut saved = wall::unpin(&state.db.lock().unwrap(), picture_id, &board, x, y, w, wall_id.as_deref(), file.as_ref())?;
    if let (Ok(pictures), Some(item)) = (paths::sub("pictures"), saved.items.first_mut())
        && let Some(path) = item.path.as_deref()
    {
        item.ladder = Some(thumbs::ladder_of(path, &pictures));
    }
    if let Some(file) = &file {
        queue_rungs(file);
    }
    Ok(saved)
}

/// Where a wall picture's rung stands (`wall_thumb`).
#[derive(Debug, PartialEq)]
enum Rung {
    /// Made already: its file.
    Made(String),
    /// To make (or to find it can't be), on the thumbs thread.
    ToMake,
    /// Never: not one of Dobo's own pictures (gone from the pictures folder, or a backup's row
    /// naming another computer's folder). Never read; the Wall shows its tile (audit W2b-fixes M1).
    Cannot,
}

/// `wall_thumb`'s checks: a ladder size, else an error (the front never asks one); a picture not
/// of Dobo's own (`pictures`) can't have one, for good; a rung made already is answered at once,
/// without waiting behind the thumbs being made.
fn rung_in(path: &str, long: u32, pictures: &std::path::Path) -> R<Rung> {
    if !thumbs::LADDER.contains(&long) {
        return Err("not a ladder size".into());
    }
    if !thumbs::is_own_picture(path, pictures) {
        return Ok(Rung::Cannot);
    }
    if thumbs::ladder_of(path, pictures).contains(&long) {
        let name = thumbs::own_name(path).ok_or("no file name")?;
        return Ok(Rung::Made(pictures.join(thumbs::DIR).join(thumbs::rung_name(name, long)).to_string_lossy().into_owned()));
    }
    Ok(Rung::ToMake)
}

/// A wall picture's rung of `long` px (thumbs.rs `LADDER`): its file, made now unless it was
/// already (waiting its turn with the thumbs). None when it can't be: at or above the picture's
/// own long side (the picture itself is that rung; but a moving one gets its smallest rung, a
/// still, at its own size: thumbs.rs `still_size`), too big to read, or unreadable, and for any
/// file not of Dobo's own (never read). So None is "can't be, for good" (the Wall's tile) and an
/// error "not just now" (asked again).
#[tauri::command(async)]
async fn wall_thumb(path: String, long: u32) -> R<Option<String>> {
    let pictures = paths::sub("pictures")?;
    match rung_in(&path, long, &pictures)? {
        Rung::Made(file) => return Ok(Some(file)),
        // (Its folder is away, or hasn't answered since the start: not just now.)
        Rung::Cannot if !paths::data_dir().is_ok_and(|d| filesplace::reachable_for(&d)) => return Err("not just now".into()),
        Rung::Cannot => return Ok(None),
        Rung::ToMake => {}
    }
    tauri::async_runtime::spawn_blocking(move || on_thumbs_thread(|| thumbs::make_rungs(std::path::Path::new(&path), &[long])))
        .await
        .map_err(|e| e.to_string())?
        .map(|mut v| v.pop().flatten())
}

/// `wall_moving`'s answer for a picture of Dobo's own (`pictures`): its file's size when it moves
/// (the Wall plays it, hovered or selected, only up to 8 MB), None when it is still or can't be
/// read, and for any other file or one gone (never read: held still, as the Wall shows its tile;
/// audit W2b-fixes M1).
fn moving_in(path: &str, pictures: &std::path::Path) -> R<Option<u64>> {
    if !thumbs::is_own_picture(path, pictures) {
        return Ok(None);
    }
    let p = std::path::Path::new(path);
    Ok(if thumbs::moves(p) { std::fs::metadata(p).ok().map(|m| m.len()) } else { None })
}

/// Whether a wall picture moves (a GIF, an animated WebP or PNG): its file's size when it does,
/// None when it is still. The Wall shows a moving one still until it is hovered or selected.
/// Read from the file's header (and a GIF's first two frames), off the thumbs' turn, but at their
/// lower priority (a big GIF's two frames are decoded: never ahead of the windows; audit L13).
#[tauri::command(async)]
async fn wall_moving(path: String) -> R<Option<u64>> {
    let pictures = paths::sub("pictures")?;
    tauri::async_runtime::spawn_blocking(move || {
        let _calm = BelowNormal::now();
        moving_in(&path, &pictures)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The dock's Picture tool: pictures of this computer picked for a wall (several at once). Only
/// their paths: each is then copied as a dropped one is (`wall_add_picture_file`). None picked:
/// none. The picker opens here rather than from the page, so no folder joins the asset scope.
#[tauri::command(async)]
fn wall_pick_pictures(app: AppHandle, window: tauri::Window) -> R<Vec<String>> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().set_parent(&window).add_filter(tr!("Pictures", "Images"), &look::PICTURE_EXT).blocking_pick_files();
    Ok(picked.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned()).collect())
}

// ---- Peeking titles, a note saved as a picture, backups ----

/// A title clicked in the peeking strip: the whole panel opens on that note.
#[tauri::command]
fn open_note(app: AppHandle, note_id: i64) {
    window::show(&app);
    let _ = app.emit_to("main", "focus-note", note_id);
}

#[tauri::command]
fn end_peek(app: AppHandle) {
    window::end_peek(&app);
}

/// A note's title as a file name Windows takes: letters, digits, spaces and dashes only, at most
/// 80 characters, no trailing dots or spaces, never a device name (CON, NUL, COM1…, which
/// Windows treats as devices whatever the extension), never empty.
fn file_stem_for(title: &str) -> String {
    let safe: String = title.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' { c } else { ' ' }).take(80).collect();
    let safe = safe.trim().trim_end_matches(['.', ' ']).to_string();
    if safe.is_empty() {
        return "note".into();
    }
    let upper = safe.to_ascii_uppercase();
    // (By letters, not bytes: Windows reserves COM¹ COM² COM³ and LPT¹ LPT² LPT³ too.)
    let letters: Vec<char> = upper.chars().collect();
    let device = ["CON", "PRN", "AUX", "NUL"].contains(&upper.as_str())
        || (letters.len() == 4 && (upper.starts_with("COM") || upper.starts_with("LPT")) && (letters[3].is_ascii_digit() || "¹²³".contains(letters[3])));
    if device { format!("{safe}_") } else { safe }
}

/// "Save as a picture": into Pictures › Dobo. Returns the file.
#[tauri::command(async)]
fn save_note_image(app: AppHandle, request: tauri::ipc::Request) -> R<String> {
    let raw = request.headers().get("name").and_then(|v| v.to_str().ok()).unwrap_or("note").to_string();
    // The page sends the name URL-encoded (headers are ASCII only).
    let mut bytes_name = Vec::with_capacity(raw.len());
    let rb = raw.as_bytes();
    let mut i = 0;
    while i < rb.len() {
        if rb[i] == b'%'
            && i + 2 < rb.len()
            && let Ok(b) = u8::from_str_radix(&raw[i + 1..i + 3], 16)
        {
            bytes_name.push(b);
            i += 3;
            continue;
        }
        bytes_name.push(rb[i]);
        i += 1;
    }
    let name = String::from_utf8_lossy(&bytes_name).to_string();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("no picture".into()) };
    // (Drawn by the page: far below this; a limit all the same.)
    if bytes.len() > 200_000_000 {
        return Err(tr!("That picture is too big to save.", "Cette image est trop lourde pour être enregistrée."));
    }
    let dir = app.path().picture_dir().or_else(|_| app.path().download_dir()).map_err(|e| e.to_string())?.join(APP_NAME);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = write_new_png(&dir, &file_stem_for(&name), bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into())
}

/// Writes a picture under the first free name: "Garden.png", "Garden 2.png"… The name is taken as
/// the file is made, so two saved at the same moment never go into one file.
fn write_new_png(dir: &std::path::Path, stem: &str, bytes: &[u8]) -> std::io::Result<std::path::PathBuf> {
    use std::io::Write;
    let mut k = 1;
    loop {
        let path = dir.join(if k == 1 { format!("{stem}.png") } else { format!("{stem} {k}.png") });
        k += 1;
        if path.exists() {
            continue;
        }
        match std::fs::File::create_new(&path) {
            Ok(mut f) => {
                f.write_all(bytes)?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
    }
}

/// Shows a file in its folder (Explorer / Finder / the file manager): a file card's, or a note
/// saved as a picture in Pictures › Dobo (also when Pictures is on a server).
#[tauri::command(async)]
fn reveal(app: AppHandle, path: String) -> R<()> {
    let pictures = app.path().picture_dir().ok().map(|d| d.join(APP_NAME));
    let hosts = files::hosts_allowed(&app.state::<AppState>().db.lock().unwrap());
    files::allowed(&path, paths::data_dir().ok().as_deref(), pictures.as_deref(), &hosts).map_err(files::Refused::said)?;
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn backup_now(app: AppHandle) -> R<backup::BackupInfo> {
    // (The words being written are in it: `flush_writing`, off the main thread.)
    flush_writing(&app, true);
    backup::make(&app, "manual")
}

#[tauri::command(async)]
fn backup_list(app: AppHandle) -> R<backup::Listed> {
    backup::list(&app)
}

#[tauri::command(async)]
fn backup_restore(app: AppHandle, path: String) -> R<()> {
    // The open page saved first, so the backup made before the restore holds it (off the main
    // thread); the page then closes without saving into the notes put back (the door refuses).
    flush_writing(&app, true);
    let done = backup::restore(&app, &path);
    search::reconcile_soon();
    done
}

/// Settings › Backups: whether the last automatic backup worked.
#[tauri::command]
fn backup_status(state: State<AppState>) -> backup::Status {
    backup::status(&state.db.lock().unwrap())
}

#[tauri::command(async)]
fn backup_folder(app: AppHandle) -> R<String> {
    backup::folder(&app).map(|p| p.to_string_lossy().into())
}

/// Settings › Backups › Choose…: the system's folder picker, opened here rather than from the page
/// (the dialog plugin's `open` adds a folder picked there to the asset scope, recursively, until
/// Dobo quits; this leaves every scope alone, like the look's pickers). Opens in the folder in use.
#[tauri::command(async)]
fn pick_backup_folder(app: AppHandle, window: tauri::Window) -> R<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let mut pick = app.dialog().file().set_parent(&window).set_title(tr!("Folder for the backups", "Dossier des sauvegardes"));
    if let Some(now) = backup::folder(&app).ok().filter(|p| p.is_dir()) {
        pick = pick.set_directory(now);
    }
    match pick.blocking_pick_folder() {
        Some(p) => Ok(Some(p.into_path().map_err(|e| e.to_string())?.to_string_lossy().into())),
        None => Ok(None),
    }
}

/// Settings › About: installed or portable, and where the notes are.
#[derive(serde::Serialize)]
struct DataInfo {
    kind: paths::Kind,
    dir: String,
    kept_existing: bool,
    fallback: bool,
    version: String,
}

#[tauri::command]
fn data_info(app: AppHandle) -> R<DataInfo> {
    let p = paths::place().ok_or("The data folder isn’t known yet.")?;
    Ok(DataInfo { kind: p.kind, dir: p.dir.to_string_lossy().into(), kept_existing: p.kept_existing, fallback: p.fallback, version: app.package_info().version.to_string() })
}

/// The data folder's own folders whose files the board shows (pictures and their thumbs, link
/// previews' pictures, backgrounds): the board asks for a picture only when its path is right inside one of
/// them (src/lib/ownFiles.ts), so a path from elsewhere (a crafted backup naming a network share)
/// is never asked for — Tauri's asset handler would look at it on the disk before refusing it.
/// With a folder chosen for the pictures and files (filesplace.rs): its folders too, and those of
/// the folder where new ones wait while it is away.
#[tauri::command]
fn own_folders() -> R<Vec<String>> {
    let mut roots = filesplace::own_roots();
    if roots.is_empty() {
        roots.push(paths::data_dir()?);
    }
    Ok(roots.iter().flat_map(|r| own_folders_in(r)).map(|f| f.to_string_lossy().into_owned()).collect())
}

/// `own_folders` of the files' root `data` (the pages' pictures and files, and their thumbs, too).
fn own_folders_in(data: &std::path::Path) -> Vec<std::path::PathBuf> {
    let pictures = data.join("pictures");
    let on_pages = data.join(pages::PICTURES);
    vec![pictures.join(thumbs::DIR), pictures, data.join("previews"), data.join("backgrounds"), on_pages.join(thumbs::DIR), on_pages]
}

/// Opens the data folder itself (Explorer / Finder / the file manager).
#[tauri::command(async)]
fn open_data_folder(app: AppHandle) -> R<()> {
    let dir = paths::data_dir()?;
    app.opener().open_path(dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn release_picture(state: State<AppState>, id: i64, note_id: i64) -> R<()> {
    db::release_picture(&state.db.lock().unwrap(), id, note_id)
}

// ---- Writing on notes (pages.rs; its search, search.rs; where its files are, filesplace.rs) ----

/// A note's page with its writing (None: none yet). Off the main thread: a page may be long.
#[tauri::command(async)]
fn page_read(state: State<AppState>, note: i64) -> R<Option<pages::PageRead>> {
    pages::read(&state.db.lock().unwrap(), note)
}

/// The saving door (pages.rs `save`): a refusal is an answer. A page saved is read into the search
/// index afterwards, on its own thread (never while the notes are held).
#[tauri::command(async)]
fn page_save(state: State<AppState>, note: i64, base_rev: i64, doc: String) -> R<pages::SaveAnswer> {
    let answer = save_page_in(&state.db, backup::restores(), note, base_rev, &doc)?;
    if let Some(a) = answer.saved_address() {
        search::touch(a);
    }
    Ok(answer)
}

/// The door, for a save that began when `restores` restores were done: one done since (the notes
/// put back while this waited for them) refuses it rather than write it into the notes put back
/// (audit-b recheck R3).
fn save_page_in(db: &std::sync::Mutex<Connection>, restores: u64, note: i64, base_rev: i64, doc: &str) -> R<pages::SaveAnswer> {
    let conn = db.lock().unwrap();
    if backup::restores() != restores {
        return pages::refused_after_restore(&conn, note);
    }
    pages::save(&conn, note, base_rev, doc, db::now_ms())
}

// ---- The vault (vault.rs, links.rs, kinds.rs, calc.rs, export.rs) ----

/// A change of the vault, unless a backup was put back since it was asked for (as `save_page_in`):
/// its ids may be other things' in the notes put back.
fn guarded<T>(state: &State<AppState>, change: impl FnOnce(&Connection) -> R<vault::Answer<T>>) -> R<vault::Answer<T>> {
    let restores = backup::restores();
    let conn = state.db.lock().unwrap();
    if backup::restores() != restores {
        return Ok(vault::Answer::no("restored"));
    }
    change(&conn)
}

/// A change of the vault whose answer holds a step: marked with the notes it was made in, so that the
/// step is refused once a backup was put back (its ids may be other things' there).
fn change(state: &State<AppState>, change: impl FnOnce(&Connection) -> R<vault::Answer<vault::Changed>>) -> R<vault::Answer<vault::Changed>> {
    guarded(state, |c| change(c).map(|a| stamped(a, backup::restores())))
}

fn stamped(mut answer: vault::Answer<vault::Changed>, restores: u64) -> vault::Answer<vault::Changed> {
    if let vault::Answer::Yes { it: vault::Changed { undo: Some(step), .. }, .. } = &mut answer {
        step.restores = restores;
    }
    answer
}

/// What follows a change of the vault, once the notes are let go: the notifications of what was
/// put away go, and the search reads again the pages it touched.
fn changed(app: &AppHandle, answer: R<vault::Answer<vault::Changed>>) -> R<vault::Answer<vault::Changed>> {
    if let Ok(a) = &answer
        && let Some(c) = a.done()
    {
        clear_items(app, &c.quiet);
        c.pages.iter().for_each(|p| search::touch(&p.address));
        if search_compares(c) {
            search::reconcile_soon();
        }
    }
    answer
}

/// Whether the search has more to read again than the pages a change names: pages gone, or a kind
/// or a detail changed, which is what is read on every thing of that kind.
fn search_compares(c: &vault::Changed) -> bool {
    !(c.gone_pages.is_empty() && c.kinds.is_empty() && c.fields.is_empty())
}

fn look_now() -> things::Look {
    things::Look::at(db::now_ms())
}

/// The lasting address of a note or a board, made when it has none.
#[tauri::command]
fn address_for(state: State<AppState>, of: vault::Ref) -> R<vault::Answer<vault::ThingIs>> {
    guarded(&state, |c| vault::address_for(c, &of))
}

/// Everything that links to a thing.
#[tauri::command(async)]
fn linked_from(state: State<AppState>, address: String) -> R<Vec<links::LinkedFrom>> {
    links::linked_from(&state.db.lock().unwrap(), &address)
}

/// A line's link to a thing, set or taken off.
#[tauri::command]
fn line_link_set(state: State<AppState>, item: i64, dst: Option<String>) -> R<vault::Answer<links::LineLinkSaved>> {
    guarded(&state, |c| links::line_link_set(c, item, dst.as_deref()))
}

/// Notes to a board, a main board, the Inbox, or (a board's own note) home.
#[tauri::command]
fn set_home(app: AppHandle, state: State<AppState>, notes: Vec<i64>, home: vault::Home) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::set_home(c, &notes, &home, look_now())))
}

/// The first line written on a board's page (`place_item`), as the page gives it.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlaceLine {
    kind: String,
    text: String,
    due_at: Option<i64>,
    parent_id: Option<i64>,
    alarm: Option<String>,
    link: Option<serde_json::Value>,
    file: Option<String>,
}

/// `place_item`'s answer.
#[derive(serde::Serialize, Debug)]
struct PlaceItem {
    item: Item,
    /// The board's own note, when this very line made it.
    made: Option<vault::PlaceMade>,
}

/// A line on a board's own note, made with it when it has none yet: one transaction.
#[tauri::command]
fn place_item(state: State<AppState>, place: i64, item: PlaceLine) -> R<vault::Answer<PlaceItem>> {
    guarded(&state, |c| place_item_in(c, place, &item))
}

/// `place_item` itself (its test goes through it).
fn place_item_in(conn: &Connection, place: i64, line: &PlaceLine) -> R<vault::Answer<PlaceItem>> {
    vault::all_or_nothing(conn, || {
        let Some((note, thing, new)) = vault::own_note(conn, place)? else { return Ok(vault::Answer::no("gone")) };
        let item = db::create_item(
            conn,
            db::NewItem {
                note_id: note.id,
                kind: &line.kind,
                text: &line.text,
                due_at: line.due_at,
                parent_id: line.parent_id,
                alarm: line.alarm.as_deref().unwrap_or("reminder"),
                link: line.link.as_ref(),
                file: line.file.as_deref(),
            },
        )?;
        Ok(vault::Answer::yes(PlaceItem { item, made: new.then_some(vault::PlaceMade { note, thing }) }))
    })
}

/// A board's page (None: nothing written, no note of its own yet).
#[tauri::command(async)]
fn page_read_place(state: State<AppState>, place: i64) -> R<Option<pages::PageRead>> {
    pages::read_place(&state.db.lock().unwrap(), place)
}

/// The saving door for a board's page (pages.rs `save_place`).
#[tauri::command(async)]
fn page_save_place(state: State<AppState>, place: i64, base_rev: i64, doc: String) -> R<pages::PlaceSaved> {
    let restores = backup::restores();
    let saved = {
        let conn = state.db.lock().unwrap();
        if backup::restores() != restores {
            pages::place_after_restore(&conn, place)?
        } else {
            pages::save_place(&conn, place, base_rev, &doc, db::now_ms())?
        }
    };
    if let Some(a) = saved.answer.saved_address() {
        search::touch(a);
    }
    Ok(saved)
}

/// "Make it a board" (`folder`: in it; None: beside the board its card is on).
#[tauri::command]
fn make_board(app: AppHandle, state: State<AppState>, note: i64, folder: Option<i64>) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::make_board(c, note, folder, look_now())))
}

/// "Make it a note again".
#[tauri::command]
fn unmake_board(app: AppHandle, state: State<AppState>, place: i64) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::unmake_board(c, place, look_now())))
}

/// A board archived or deleted (`how`: "archive" or "trash"), its notes with it or not.
#[tauri::command]
fn put_away_place(app: AppHandle, state: State<AppState>, place: i64, how: String, with_notes: bool) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::put_away_place(c, place, &how, with_notes, look_now())))
}

/// A board put back, with the notes that left with it.
#[tauri::command]
fn put_back_away(app: AppHandle, state: State<AppState>, place: i64) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::put_back_away(c, place, look_now())))
}

/// A board in the Trash deleted for good (at the next start).
#[tauri::command]
fn drop_away(app: AppHandle, state: State<AppState>, place: i64) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::drop_away(c, place, look_now())))
}

/// A board to the other space, with everything in it.
#[tauri::command]
fn place_space(app: AppHandle, state: State<AppState>, place: i64, space: String) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| vault::place_space(c, place, &space, look_now())))
}

/// Kinds and details changed, all of it or none (kinds.rs `write`).
#[tauri::command]
fn vault_write(app: AppHandle, state: State<AppState>, patches: Vec<kinds::Patch>) -> R<vault::Answer<vault::Changed>> {
    changed(&app, change(&state, |c| kinds::write(c, &patches, look_now())))
}

/// An Undo (or a Redo) of any change above that answered a step.
#[tauri::command]
fn vault_undo(app: AppHandle, state: State<AppState>, step: vault::Step) -> R<vault::Answer<vault::Changed>> {
    changed(
        &app,
        change(&state, |c| take_back(c, &step, backup::restores(), look_now())),
    )
}

fn take_back(c: &Connection, step: &vault::Step, restores: u64, look: things::Look) -> R<vault::Answer<vault::Changed>> {
    if step.restores != restores {
        return Ok(vault::Answer::no("restored"));
    }
    match step.by.as_str() {
        "vault" => vault::undo(c, &step.what, look),
        "kinds" => kinds::undo(c, &step.what, look),
        other => Err(format!("a step of nobody's: {other}")),
    }
}

/// A thing's details.
#[tauri::command(async)]
fn details_of(state: State<AppState>, of: vault::Ref) -> R<Option<kinds::ListRow>> {
    kinds::details_of(&state.db.lock().unwrap(), &of)
}

/// A list's rows (the page sorts, filters and totals them).
#[tauri::command(async)]
fn list_rows(state: State<AppState>, of: kinds::ListOf) -> R<Vec<kinds::ListRow>> {
    kinds::rows(&state.db.lock().unwrap(), &of)
}

/// A calculation tried while it is made.
#[tauri::command(async)]
fn calc_try(state: State<AppState>, kind: String, field: Option<String>, say: calc::Say, row: Option<String>) -> R<vault::Answer<calc::Tried>> {
    calc::try_it(&state.db.lock().unwrap(), &kind, field.as_deref(), &say, row.as_deref(), db::now_ms())
}

/// A note or a board was opened (Recent).
#[tauri::command]
fn mark_opened(state: State<AppState>, of: vault::Ref) -> R<Option<vault::ThingMark>> {
    vault::mark_opened(&state.db.lock().unwrap(), &of, look_now())
}

/// A note or a board pinned (`pin`: its order there) or not any more.
#[tauri::command]
fn set_pin(state: State<AppState>, of: vault::Ref, pin: Option<f64>) -> R<vault::Answer<vault::Pinned>> {
    guarded(&state, |c| vault::set_pin(c, &of, pin, look_now()))
}

/// "Save as Markdown…" on a page: the system's save dialog (opened here, never from the page),
/// then the file (None: cancelled). The page saves its writing first.
#[tauri::command(async)]
fn export_page(app: AppHandle, window: tauri::Window, state: State<AppState>, of: vault::Ref) -> R<Option<vault::Answer<export::Exported>>> {
    use tauri_plugin_dialog::DialogExt;
    let name = export::file_name(&state.db.lock().unwrap(), &of);
    let pick = app.dialog().file().set_parent(&window).set_file_name(name).add_filter("Markdown", &["md"]).set_title(tr!("Save as Markdown", "Enregistrer en Markdown"));
    let Some(to) = pick.blocking_save_file() else { return Ok(None) };
    let data = paths::data_dir()?;
    export::page(&data.join(paths::DB_FILE), &filesplace::files_root(&data), &of, &to.into_path().map_err(|e| e.to_string())?).map(Some)
}

/// "Save everything as Markdown…": the system's folder dialog, then a new folder in the one
/// chosen (None: cancelled).
#[tauri::command(async)]
fn export_all(app: AppHandle, window: tauri::Window) -> R<Option<vault::Answer<export::Exported>>> {
    use tauri_plugin_dialog::DialogExt;
    let pick = app.dialog().file().set_parent(&window).set_title(tr!("Where to save your notes as Markdown", "Où enregistrer vos notes en Markdown"));
    let Some(to) = pick.blocking_pick_folder() else { return Ok(None) };
    let data = paths::data_dir()?;
    export::all(&data.join(paths::DB_FILE), &filesplace::files_root(&data), &to.into_path().map_err(|e| e.to_string())?).map(Some)
}

/// A picture or a file kept for the pages (`page-pictures`), by the SHA-256 of its bytes.
#[derive(serde::Serialize, Debug, PartialEq)]
struct StoredFile {
    /// `<sha256 hex>.<ext>`: what the page keeps.
    name: String,
    size: u64,
    w: Option<u32>,
    h: Option<u32>,
    /// Its kind, from its extension ("png", "pdf"…; "" without one).
    kind: String,
    /// The file's own name (a file copied in; empty for a pasted picture).
    filename: String,
}

/// An extension as a stored name may end with: lower case letters and digits, 1 to 8 (none
/// otherwise).
fn stored_ext(ext: &str) -> String {
    let e = ext.trim_start_matches('.').to_ascii_lowercase();
    if (1..=8).contains(&e.len()) && e.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()) { e } else { String::new() }
}

/// A file's bytes, hashed as they are copied.
struct Hashing<W> {
    to: W,
    hash: sha2::Sha256,
}
impl<W: std::io::Write> std::io::Write for Hashing<W> {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let n = self.to.write(buf)?;
        sha2::Digest::update(&mut self.hash, &buf[..n]);
        Ok(n)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.to.flush()
    }
}

/// `from` (bytes read from it) kept in `dir` under the SHA-256 of its bytes and `ext`: written
/// beside, then given its name; the same bytes kept already are one file. The stored file and
/// its size.
fn store_from(dir: &std::path::Path, from: &mut dyn std::io::Read, ext: &str) -> R<(std::path::PathBuf, String, u64)> {
    use sha2::Digest;
    static N: AtomicU64 = AtomicU64::new(0);
    std::fs::create_dir_all(dir).map_err(|e| i18n::io_error(&e))?;
    let part = dir.join(format!(".{}-{}-{}.part", std::process::id(), db::now_ms(), N.fetch_add(1, Ordering::Relaxed)));
    let done = (|| -> std::io::Result<(String, u64)> {
        let mut out = Hashing { to: std::io::BufWriter::new(std::fs::File::create(&part)?), hash: sha2::Sha256::new() };
        let size = std::io::copy(from, &mut out)?;
        let file = out.to.into_inner().map_err(|e| e.into_error())?;
        file.sync_all()?;
        let hex: String = out.hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        Ok((hex, size))
    })();
    let (hex, size) = match done {
        Ok(v) => v,
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            return Err(i18n::io_error(&e));
        }
    };
    let ext = stored_ext(ext);
    let name = if ext.is_empty() { hex.clone() } else { format!("{hex}.{ext}") };
    let to = dir.join(&name);
    // (The one there is trusted for its bytes, never for its name: cut short by a PC turned off as
    // it was written, it is replaced by this whole one.)
    let there = to.is_file();
    if there && files::is_whole(&to, size, &hex) {
        let _ = std::fs::remove_file(&part);
        // (Stored again: its day of grace counts from now, so a file a page let go long ago and
        // brought back now isn't cleaned up at the next start before a page names it: audit D4.)
        let _ = std::fs::File::options().write(true).open(&to).and_then(|f| f.set_modified(std::time::SystemTime::now()));
    } else {
        if let Err(e) = std::fs::rename(&part, &to) {
            let _ = std::fs::remove_file(&part);
            return Err(i18n::io_error(&e));
        }
        thumbs::forget(&dir.join(thumbs::DIR), &name);
    }
    // (One there already is somebody's, and stays so, mended or not.)
    Ok((filesplace::landed(to, !there), name, size))
}

/// A picture's bytes kept for the pages, its board-size copy made (thumbs.rs).
fn store_picture(dir: &std::path::Path, bytes: &[u8], ext: &str) -> R<StoredFile> {
    if bytes.len() as u64 > PICTURE_MAX {
        return Err(too_big());
    }
    let ext = picture_ext(ext);
    let (path, name, size) = store_from(dir, &mut &bytes[..], ext)?;
    let wh = thumbs::upright_size(std::io::Cursor::new(bytes));
    // (Not one that can't be read: the page shows the picture itself.)
    let _ = on_thumbs_thread(|| thumbs::make(&path));
    Ok(StoredFile { name, size, w: wh.map(|s| s.0), h: wh.map(|s| s.1), kind: ext.into(), filename: String::new() })
}

/// A pasted picture for a page: its bytes as the request's body, its kind in the `ext` header (as
/// `save_picture`).
#[tauri::command(async)]
fn page_picture_bytes(request: tauri::ipc::Request) -> R<StoredFile> {
    let ext = request.headers().get("ext").and_then(|v| v.to_str().ok()).unwrap_or("png").to_string();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err(tr!("No picture came with it.", "Aucune image n’est arrivée avec.")) };
    store_picture(&paths::sub(pages::PICTURES)?, bytes, &ext)
}

/// A picture file dropped on a page, or chosen: copied in.
#[tauri::command(async)]
fn page_picture_file(path: String) -> R<StoredFile> {
    let src = std::path::Path::new(&path);
    let meta = std::fs::metadata(src).map_err(|_| tr!("That picture can’t be read.", "Cette image ne peut pas être lue."))?;
    if !meta.is_file() {
        return Err(tr!("That isn’t a picture file.", "Ce n’est pas un fichier image."));
    }
    if meta.len() > PICTURE_MAX {
        return Err(too_big());
    }
    let bytes = std::fs::read(src).map_err(|_| tr!("That picture can’t be read.", "Cette image ne peut pas être lue."))?;
    let mut f = store_picture(&paths::sub(pages::PICTURES)?, &bytes, src.extension().and_then(|e| e.to_str()).unwrap_or("png"))?;
    f.filename = src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(f)
}

/// Any file copied in, for a page (D8: a copy, so it opens wherever the original goes and is in
/// the backups).
#[tauri::command(async)]
fn page_file_copy(path: String) -> R<StoredFile> {
    let src = std::path::Path::new(&path);
    let meta = std::fs::metadata(src).map_err(|_| tr!("That file can’t be read.", "Ce fichier ne peut pas être lu."))?;
    if !meta.is_file() {
        return Err(tr!("Only a file can be kept, not a folder.", "Seul un fichier peut être gardé, pas un dossier."));
    }
    let mut from = std::fs::File::open(src).map_err(|_| tr!("That file can’t be read.", "Ce fichier ne peut pas être lu."))?;
    let ext = stored_ext(src.extension().and_then(|e| e.to_str()).unwrap_or(""));
    let (_, name, size) = store_from(&paths::sub(pages::PICTURES)?, &mut from, &ext)?;
    Ok(StoredFile { name, size, w: None, h: None, kind: ext, filename: src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default() })
}

/// A file's size, before it is copied (over 100 MB the page asks first).
#[tauri::command(async)]
fn page_file_size(path: String) -> R<u64> {
    std::fs::metadata(&path).map(|m| m.len()).map_err(|_| tr!("That file can’t be read.", "Ce fichier ne peut pas être lu."))
}

/// The block menu's "File": the system's file picker, opened here (the page has no dialog
/// permission; as `files_place_pick` for folders). The file picked (None: none); then the page asks
/// its size and copies it in (`page_file_copy`).
#[tauri::command(async)]
fn page_pick_file(app: AppHandle, window: tauri::Window) -> R<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let pick = app.dialog().file().set_parent(&window).set_title(tr!("Choose a file", "Choisir un fichier"));
    match pick.blocking_pick_file() {
        Some(p) => Ok(Some(p.into_path().map_err(|e| e.to_string())?.to_string_lossy().into())),
        None => Ok(None),
    }
}

/// A page's stored file (`name`, one of its SHA-256 names), there now.
fn page_file(name: &str) -> R<std::path::PathBuf> {
    if !pages::stored_name(name) {
        return Err(tr!("That isn’t one of Dobo’s files.", "Ce n’est pas un fichier de Dobo."));
    }
    filesplace::find(pages::PICTURES, name).ok_or_else(|| tr!("Couldn’t find that file: is its drive connected?", "Fichier introuvable : son disque est-il branché ?"))
}

/// A name for a copy of a file, from the name it had (no folders, nothing Windows refuses).
fn safe_file_name(filename: &str, name: &str) -> String {
    let clean: String = filename.chars().map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '_' } else { c }).collect();
    let clean = clean.trim().trim_end_matches(['.', ' ']).to_string();
    if clean.is_empty() || clean.chars().all(|c| c == '.' || c == '_') {
        return name.to_string();
    }
    // (Too long: cut before its ending, which says what opens it.)
    let long = clean.chars().count();
    if long <= NAME_MAX {
        return clean;
    }
    let ending = clean.rfind('.').map(|i| &clean[i..]).filter(|e| (2..=20).contains(&e.chars().count())).unwrap_or("");
    let stem: String = clean.chars().take(NAME_MAX - ending.chars().count()).collect();
    format!("{}{ending}", stem.trim_end_matches(['.', ' ']))
}

/// The longest name a copy of a file is given.
const NAME_MAX: usize = 150;

/// In the temp folder: the read-only copies of pages' files opened (`page_file_open`).
const OPENED_COPIES: &str = "page-files";

/// The copies of pages' files opened before `before` go (each opening's folder, its read-only
/// copy made writable first). At each opening, and at start, so none outlives its file for long,
/// also when nothing is opened again (audit D13).
fn sweep_opened_copies(base: &std::path::Path, before: std::time::SystemTime) {
    let Ok(old) = std::fs::read_dir(base) else { return };
    for e in old.flatten().filter(|e| e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t < before)) {
        let p = e.path();
        if let Ok(rd) = std::fs::read_dir(&p) {
            for f in rd.flatten() {
                if let Ok(m) = f.metadata() {
                    let mut perm = m.permissions();
                    #[allow(clippy::permissions_set_readonly_false)]
                    perm.set_readonly(false);
                    let _ = std::fs::set_permissions(f.path(), perm);
                }
            }
        }
        let _ = std::fs::remove_dir_all(p);
    }
}

/// A page's file opened in its usual app: a read-only copy in a temp folder (editing it never
/// changes Dobo's silently). A program or script is never started: it is shown in its folder.
#[tauri::command(async)]
fn page_file_open(app: AppHandle, name: String, filename: String) -> R<()> {
    let src = page_file(&name)?;
    let base = temp_dir(&app)?.join(OPENED_COPIES);
    sweep_opened_copies(&base, std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600));
    let dir = base.join(format!("{}-{}", db::now_ms(), std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| i18n::io_error(&e))?;
    let copy = dir.join(safe_file_name(&filename, &name));
    std::fs::copy(&src, &copy).map_err(|e| i18n::io_error(&e))?;
    if let Ok(m) = std::fs::metadata(&copy) {
        let mut perm = m.permissions();
        perm.set_readonly(true);
        let _ = std::fs::set_permissions(&copy, perm);
    }
    let couldnt = |e: tauri_plugin_opener::Error| tr!("Windows couldn’t open it: {}", "Windows n’a pas pu l’ouvrir : {}", e);
    if files::runs_something(&copy) {
        app.opener().reveal_item_in_dir(&copy).map_err(couldnt)
    } else {
        app.opener().open_path(copy.to_string_lossy(), None::<&str>).map_err(couldnt)
    }
}

/// A page's file shown in its folder (Explorer, the file selected).
#[tauri::command(async)]
fn page_file_show(app: AppHandle, name: String) -> R<()> {
    let p = page_file(&name)?;
    app.opener().reveal_item_in_dir(p).map_err(|e| tr!("Windows couldn’t show it: {}", "Windows n’a pas pu l’afficher : {}", e))
}

/// "Save a copy as…": the system's save dialog (opened here, never from the page), then a copy.
/// Whether it was saved.
#[tauri::command(async)]
fn page_file_save_as(app: AppHandle, window: tauri::Window, name: String, filename: String) -> R<bool> {
    use tauri_plugin_dialog::DialogExt;
    let src = page_file(&name)?;
    let pick = app.dialog().file().set_parent(&window).set_file_name(safe_file_name(&filename, &name)).set_title(tr!("Save a copy", "Enregistrer une copie"));
    let Some(to) = pick.blocking_save_file() else { return Ok(false) };
    let to = to.into_path().map_err(|e| e.to_string())?;
    std::fs::copy(&src, &to).map_err(|e| i18n::io_error(&e))?;
    Ok(true)
}

/// What "Show as a card" gives a link (D9): its page's title, and its picture kept for the pages
/// by its SHA-256 name (never in `previews`: that clean-up, an older Dobo's too, would remove it).
#[derive(serde::Serialize)]
struct Bookmark {
    title: String,
    pic: Option<String>,
}

/// A link shown as a card: fetched only on that click (online: once the terms are accepted).
#[tauri::command]
async fn page_bookmark(app: AppHandle, url: String) -> R<Bookmark> {
    consent::check()?;
    let tmp = temp_dir(&app)?.join(format!("bookmark-{}-{}", db::now_ms(), std::process::id()));
    let dir = paths::sub(pages::PICTURES)?;
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
        let got = preview::fetch(&url, &tmp);
        let out = got.map(|p| {
            let pic = p.image.as_deref().and_then(|img| {
                let path = std::path::Path::new(img);
                let bytes = std::fs::read(path).ok()?;
                store_picture(&dir, &bytes, path.extension().and_then(|e| e.to_str()).unwrap_or("jpg")).ok().map(|f| f.name)
            });
            Bookmark { title: if p.title.is_empty() { p.site } else { p.title }, pic }
        });
        let _ = std::fs::remove_dir_all(&tmp);
        out
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Where a page's picture is (`board`: its board-size copy when it has one), for the page to show
/// (convertFileSrc).
#[tauri::command(async)]
fn page_picture_path(name: String, board: bool) -> R<String> {
    if !pages::stored_name(&name) {
        return Err(tr!("That isn’t one of Dobo’s pictures.", "Ce n’est pas une image de Dobo."));
    }
    let dir = paths::sub(pages::PICTURES)?;
    if board && let Some(t) = thumbs::existing(&dir.join(thumbs::DIR)).remove(&name.to_lowercase()) {
        return Ok(t.path);
    }
    Ok(filesplace::find(pages::PICTURES, &name).unwrap_or_else(|| dir.join(&name)).to_string_lossy().into_owned())
}

/// A block found in the writing, with its note and where that is.
#[derive(serde::Serialize, Debug, PartialEq)]
struct WritingHit {
    note: i64,
    address: String,
    block: String,
    snippet: String,
    marks: Vec<[usize; 2]>,
    /// "" (on a board), "archive" or "trash".
    away: &'static str,
}

/// Search in the writing: the live notes' first, then the Archive's, then the Trash's. The index
/// is read without holding the notes; they are held only to name each hit's note.
#[tauri::command(async)]
fn search_writing(state: State<AppState>, query: String, limit: usize) -> R<Vec<WritingHit>> {
    let Some(file) = search::file() else { return Ok(vec![]) };
    // (Read only: the keeper alone makes and writes the index. Not there yet or not readable now:
    // the keeper is asked to make it right, and nothing is found this time: audit D5.)
    let Ok(index) = search::reader(file) else { return Ok(vec![]) };
    let found = search::find(&index, &query, limit.saturating_mul(3).max(limit))?;
    let mut hits = writing_hits(&state.db.lock().unwrap(), found)?;
    hits.truncate(limit);
    Ok(hits)
}

/// Each block found given its note (none: its page is gone, or not a note's, or it was dropped for
/// good with its board and only waits for the next start), sorted live, then archived, then in the
/// Trash (each in the index's order).
fn writing_hits(conn: &Connection, found: Vec<search::Found>) -> R<Vec<WritingHit>> {
    use rusqlite::OptionalExtension;
    let mut st = conn
        .prepare_cached(
            "SELECT t.note_id, t.away, n.archived FROM things t JOIN notes n ON n.id = t.note_id JOIN pages p ON p.address = t.address
             WHERE t.address = ?1 AND p.gone_at IS NULL",
        )
        .map_err(|e| e.to_string())?;
    let mut hits = vec![];
    for f in found {
        let row: Option<(i64, Option<String>, bool)> = st.query_row([&f.address], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional().map_err(|e| e.to_string())?;
        let Some((note, away, archived)) = row.filter(|(_, away, _)| away.as_deref() != Some(things::GONE)) else { continue };
        let away = if away.as_deref() == Some(things::TRASH) { "trash" } else if archived { "archive" } else { "" };
        hits.push(WritingHit { note, address: f.address, block: f.block, snippet: f.snippet, marks: f.marks, away });
    }
    let order = |a: &str| match a {
        "" => 0,
        "archive" => 1,
        _ => 2,
    };
    hits.sort_by_key(|h| order(h.away));
    Ok(hits)
}

/// Settings › Rebuild the search index.
#[tauri::command]
fn search_rebuild() {
    search::rebuild_soon();
}

/// The writing saved before Dobo goes on (`flush_writing`): its id, and those answered.
static FLUSH: Mutex<(u32, Vec<u32>)> = Mutex::new((0, Vec::new()));
static FLUSHED: std::sync::Condvar = std::sync::Condvar::new();
/// How long Dobo waits for the page to save before it goes on.
const FLUSH_WAIT: std::time::Duration = std::time::Duration::from_millis(600);

/// The page saves its writing now ("flush-writing"). `wait`: and Dobo waits for its answer
/// (`writing_flushed`), up to 600 ms, before it quits, restarts, restores or backs up. **Never
/// waited for on the main thread**: the answer comes through it.
pub(crate) fn flush_writing(app: &AppHandle, wait: bool) {
    if app.get_webview_window("main").is_none() {
        return;
    }
    let id = {
        let mut f = FLUSH.lock().unwrap_or_else(|e| e.into_inner());
        f.0 = f.0.wrapping_add(1);
        f.0
    };
    let _ = app.emit_to("main", "flush-writing", serde_json::json!({ "id": id, "wait": wait }));
    if wait {
        wait_flushed(id, FLUSH_WAIT);
    }
}

/// Waits until `id` is answered, at most `limit`. Whether it was.
fn wait_flushed(id: u32, limit: std::time::Duration) -> bool {
    let until = std::time::Instant::now() + limit;
    let mut f = FLUSH.lock().unwrap_or_else(|e| e.into_inner());
    loop {
        if let Some(i) = f.1.iter().position(|x| *x == id) {
            f.1.swap_remove(i);
            return true;
        }
        let left = until.saturating_duration_since(std::time::Instant::now());
        if left.is_zero() {
            return false;
        }
        f = FLUSHED.wait_timeout(f, left).unwrap_or_else(|e| e.into_inner()).0;
    }
}

/// The page's answer to "flush-writing": saved.
#[tauri::command]
fn writing_flushed(id: u32) {
    let mut f = FLUSH.lock().unwrap_or_else(|e| e.into_inner());
    f.1.push(id);
    // (Only the last few: an answer nobody waits for any more never piles up.)
    if f.1.len() > 16 {
        f.1.remove(0);
    }
    FLUSHED.notify_all();
}

/// `flush_writing` and wait, then `then`, on a thread of its own (from the main thread: a tray
/// menu, a window's command).
fn after_flush(app: &AppHandle, then: impl FnOnce(&AppHandle) + Send + 'static) {
    let app = app.clone();
    std::thread::spawn(move || {
        flush_writing(&app, true);
        then(&app);
    });
}

/// Settings › Pictures and files: where they are, as known now. The folder chosen is looked at
/// again meanwhile (a share that is off takes its time to say so): what changed is said
/// ("files-place").
#[tauri::command]
fn files_place_get(app: AppHandle) -> filesplace::FilesPlace {
    std::thread::spawn(move || {
        if filesplace::recheck() {
            files_place_changed(&app);
        }
    });
    filesplace::view()
}

/// The folder chosen is there now, or isn't any more: its pictures may be asked for or not
/// (`own_folders`), so the board reads itself again after it.
fn files_place_changed(app: &AppHandle) {
    allow_files_scope(app);
    let _ = app.emit_to("main", "files-place", filesplace::view());
    let _ = app.emit_to("main", "reload", ());
}

/// Settings › Pictures and files › Choose…: the system's folder picker, opened here (as the
/// backups' one). The folder picked (None: none).
#[tauri::command(async)]
fn files_place_pick(app: AppHandle, window: tauri::Window) -> R<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let pick = app.dialog().file().set_parent(&window).set_title(tr!("Folder for pictures and files", "Dossier des images et fichiers"));
    match pick.blocking_pick_folder() {
        Some(p) => Ok(Some(p.into_path().map_err(|e| e.to_string())?.to_string_lossy().into())),
        None => Ok(None),
    }
}

/// Settings › Pictures and files: what a move to `path` (None: back to the data folder) would
/// carry and the room there, for its question before it starts. Reads only.
#[tauri::command(async)]
fn files_place_size(path: Option<String>) -> R<filesplace::MoveSize> {
    let data = paths::data_dir()?;
    filesplace::recheck();
    Ok(filesplace::move_size(&data, path.as_deref().map(|p| std::path::Path::new(p.trim())), filesplace::free_space))
}

/// The pictures and files moved to `path` (filesplace.rs: into a "Dobo" folder of its own inside
/// it), while Dobo is used: refused before anything moves ("full", "not-writable", "inside-data",
/// "not-empty", "moving"); else under way.
#[tauri::command(async)]
fn files_place_choose(app: AppHandle, path: String) -> R<filesplace::FilesPlace> {
    let data = paths::data_dir()?;
    filesplace::plan(&data, Some(std::path::Path::new(path.trim())), filesplace::free_space)?;
    move_files(&app);
    Ok(filesplace::view())
}

/// The pictures and files moved back to the data folder.
#[tauri::command(async)]
fn files_place_default(app: AppHandle) -> R<filesplace::FilesPlace> {
    let data = paths::data_dir()?;
    filesplace::plan(&data, None, filesplace::free_space)?;
    move_files(&app);
    Ok(filesplace::view())
}

/// Settings › Pictures and files › Try again: a move that stopped (`FilesPlace::stuck`) carries on
/// now (audit D6).
#[tauri::command(async)]
fn files_place_retry(app: AppHandle) -> R<filesplace::FilesPlace> {
    let data = paths::data_dir()?;
    if filesplace::waits(&data) {
        move_files(&app);
    }
    Ok(filesplace::view())
}

/// Settings › Pictures and files › Cancel: a move that stopped before its switch given up (the
/// copies it made go; the files stay where they were). Refused once switched ("switched") or
/// while it runs ("moving") (audit D6).
#[tauri::command(async)]
fn files_place_cancel(app: AppHandle) -> R<filesplace::FilesPlace> {
    let data = paths::data_dir()?;
    filesplace::cancel(&data)?;
    let _ = app.emit_to("main", "files-place", filesplace::view());
    Ok(filesplace::view())
}

/// Settings › Pictures and files › Forget that folder: the folder chosen, away (a stick lost for
/// good, its "Dobo" folder deleted by hand, another drive under its letter), given up on: back to
/// the data folder with nothing moved from it; the files waiting on this PC move into the data
/// folder. Refused while it is there ("not-away") or another move waits or runs ("moving").
#[tauri::command(async)]
fn files_place_forget(app: AppHandle) -> R<filesplace::FilesPlace> {
    let data = paths::data_dir()?;
    if filesplace::forget_place(&data)?.is_some() {
        move_files(&app);
    }
    Ok(filesplace::view())
}

/// Dobo quitting: a move stops between two files (it carries on at the next start).
static STOP_MOVING: AtomicBool = AtomicBool::new(false);

/// The move planned (filesplace.rs `plan`, or one left by a start before) done on a thread of its
/// own, its progress told ("files-place"); then the board reads the notes again (the pictures'
/// paths changed).
fn move_files(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let Ok(data) = paths::data_dir() else { return };
        let state = app.state::<AppState>();
        let mut last = std::time::Instant::now() - std::time::Duration::from_secs(1);
        let done = filesplace::run(&data, &state.db, &STOP_MOVING, &mut |m: &filesplace::Moving| {
            if last.elapsed() >= std::time::Duration::from_millis(150) || m.done == m.total {
                last = std::time::Instant::now();
                let _ = app.emit_to("main", "files-place", filesplace::view());
            }
        });
        // (Stopped short: its journal says why, and Settings with it: `FilesPlace::stuck`.)
        if let Err(e) = done {
            eprintln!("The pictures and files couldn't be moved: {e}");
        }
        allow_files_scope(&app);
        let _ = app.emit_to("main", "files-place", filesplace::view());
        let _ = app.emit_to("main", "reload", ());
        watch_files_place(&app);
    });
}

/// The folders of files the board may show (the asset scope): the root's, wherever it is.
fn allow_files_scope(app: &AppHandle) {
    for root in filesplace::own_roots() {
        for folder in filesplace::FOLDERS {
            let _ = app.asset_protocol_scope().allow_directory(root.join(folder), true);
        }
    }
}

/// While a folder chosen for the files can't be reached, or a move waits for a folder away: looked
/// at again every 20 s; once back, said, and the files waiting here move over, or the move
/// carries on (audit D1).
fn watch_files_place(app: &AppHandle) {
    static WATCHING: AtomicBool = AtomicBool::new(false);
    let waits = paths::data_dir().is_ok_and(|d| filesplace::waits(&d));
    if (filesplace::view().default && !waits) || WATCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(std::time::Duration::from_secs(20));
            // (Nothing left to wait for: back to the data folder, no move waiting.)
            if filesplace::view().default && !paths::data_dir().is_ok_and(|d| filesplace::waits(&d)) {
                WATCHING.store(false, Ordering::SeqCst);
                return;
            }
            if let Ok(data) = paths::data_dir()
                && filesplace::resumable(&data)
            {
                filesplace::recheck();
                WATCHING.store(false, Ordering::SeqCst);
                move_files(&app);
                return;
            }
            // (Files waiting here move over whenever the folder is there, not only when this look
            // saw it come back: Settings looking first (its own recheck) must not leave them
            // waiting where a page's pictures aren't looked for: audit-b recheck R1.)
            if filesplace::recheck() {
                files_place_changed(&app);
            }
            if filesplace::view().reachable
                && let Ok(data) = paths::data_dir()
                && filesplace::plan_waiting(&data).is_some()
            {
                WATCHING.store(false, Ordering::SeqCst);
                move_files(&app);
                return;
            }
        }
    });
}

/// The folder chosen hadn't answered when the board started (filesplace.rs `quick_look`): waited for
/// here, off the start's way. Once it is there, what the start does with it (`open_board`) is done:
/// its pictures found again, those nothing names cleaned up (`kept`: what the notes held at the
/// start, which an Undo may bring back; None: no clean-up this time), then the board reads itself
/// again.
fn files_first_look(app: &AppHandle, kept: Option<KeptFiles>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let Ok(dir) = paths::data_dir() else { return };
        filesplace::recheck();
        if filesplace::reachable_for(&dir) {
            let state = app.state::<AppState>();
            let files = filesplace::files_root(&dir);
            let now = {
                let conn = state.db.lock().unwrap();
                find_files_again(&conn, &dir, &files);
                KeptFiles::of(&dir, &conn)
            };
            match (kept, now) {
                (Some(mut kept), Ok(now)) => {
                    kept.and(now);
                    clean_files(&dir, &kept);
                }
                (_, Err(e)) => eprintln!("Pictures not cleaned up this time: {e}"),
                _ => {}
            }
        }
        files_place_changed(&app);
        carry_on_moving(&app, &dir);
    });
}

/// The notes' pictures found again in `files`, the files' root of the data folder `dir`.
fn find_files_again(conn: &Connection, dir: &std::path::Path, files: &std::path::Path) {
    // A portable data folder may have moved since the last start (a USB stick under
    // another drive letter), and the usual one may be named another way than when its
    // pictures were saved (a profile moved with a junction left, a short 8.3 name): its
    // pictures are found where they are now, by their names, so the board (which shows only
    // its own folders' files: ownFiles.ts) shows them. Read from the paths' text: nothing
    // elsewhere is looked at.
    if let Err(e) = backup::repoint_moved(conn, files) {
        eprintln!("Pictures couldn't be found again after the data folder moved: {e}");
    }
    // (Once they are found again: your last picture whose file is gone is forgotten; never while
    // the folder chosen for them is away.)
    if filesplace::reachable_for(dir)
        && let Err(e) = look::forget_missing_picture(conn, &files.join("backgrounds"))
    {
        eprintln!("Your last picture couldn't be checked: {e}");
    }
}

/// A move of the pictures and files cut short carries on; files waiting for a folder that is
/// back move over; one away is looked at again now and then.
fn carry_on_moving(app: &AppHandle, dir: &std::path::Path) {
    if filesplace::journal(dir).is_some() || filesplace::plan_waiting(dir).is_some() {
        move_files(app);
    } else {
        watch_files_place(app);
    }
}

// ---- Shortcuts and start with the computer ----

fn parse_keys(accel: &str) -> R<Shortcut> {
    Shortcut::from_str(accel).map_err(|_| tr!("“{}” isn’t a shortcut Dobo understands.", "« {} » n’est pas un raccourci que Dobo comprend.", i18n::keys(accel)))
}

/// Changes one of the shortcuts ("toggle", "dump" or "search"); refuses ones already used by
/// Dobo or by another app.
#[tauri::command]
fn set_shortcut(app: AppHandle, state: State<AppState>, which: String, accel: String) -> R<()> {
    let new = parse_keys(&accel)?;
    if menu_key(&new) {
        return Err(tr!(
            "{} is Windows’ menu key: it opens the menu in every app. Try another one.",
            "{} est la touche de menu de Windows : elle ouvre le menu dans toutes les applis. Essayez-en un autre.",
            i18n::keys(&accel)
        ));
    }
    if fires_while_typing(&new) {
        return Err(tr!(
            "Add Ctrl, Alt or Win so it doesn’t fire while you type (Shift alone isn’t enough).",
            "Ajoutez Ctrl, Alt ou Win pour qu’il ne se déclenche pas quand vous écrivez (Maj seule ne suffit pas)."
        ));
    }
    let (toggle, dump, search) = {
        let k = state.keys.lock().unwrap();
        let conn = state.db.lock().unwrap();
        let search = db::get_setting(&conn, "shortcut_search").and_then(|v| v.as_str().map(String::from)).unwrap_or_else(|| DEFAULT_SEARCH.into());
        (k.toggle.clone(), k.dump.clone(), search)
    };
    let names = [
        ("toggle", toggle.as_str(), tr!("open or hide Dobo", "ouvrir ou masquer Dobo")),
        ("dump", dump.as_str(), tr!("the quick dump bar", "la barre de dépôt rapide")),
        ("search", search.as_str(), tr!("search", "la recherche")),
    ];
    // (The fixed keys inside the app, then the other shortcuts.)
    let fixed = IN_APP_KEYS.iter().map(|(keys, what)| ("", keys.as_str(), in_app_what(*what)));
    for (name, keys, what) in fixed.chain(names) {
        if name != which && parse_keys(keys).map(|s| s == new).unwrap_or(false) {
            return Err(tr!("Dobo already uses {} for {}.", "Dobo utilise déjà {} pour {}.", i18n::keys(&accel), what));
        }
    }
    if which == "search" {
        return db::set_setting(&state.db.lock().unwrap(), "shortcut_search", &serde_json::json!(accel));
    }
    let old = if which == "toggle" { toggle } else if which == "dump" { dump } else { return Err(tr!("Unknown shortcut.", "Raccourci inconnu.")) };
    let gs = app.global_shortcut();
    if let Ok(o) = parse_keys(&old) {
        let _ = gs.unregister(o);
    }
    if gs.register(new).is_err() {
        if let Ok(o) = parse_keys(&old) {
            let _ = gs.register(o);
        }
        // (A float holds these keys while it lets clicks through: Dobo's own, for now.)
        if float::holds(&app, &new) {
            return Err(tr!(
                "{} turns click-through off while a floating window lets clicks through. Turn click-through off, or try another one.",
                "{} désactive les clics traversants tant qu’une fenêtre flottante laisse passer les clics. Désactivez-les, ou essayez-en un autre.",
                i18n::keys(&accel)
            ));
        }
        return Err(tr!("Another app already uses {}. Try another one.", "Une autre appli utilise déjà {}. Essayez-en un autre.", i18n::keys(&accel)));
    }
    {
        let mut k = state.keys.lock().unwrap();
        if which == "toggle" { k.toggle = accel.clone() } else { k.dump = accel.clone() }
    }
    state.taken.lock().unwrap().retain(|w| *w != which);
    db::set_setting(&state.db.lock().unwrap(), &format!("shortcut_{which}"), &serde_json::json!(accel))?;
    refresh_tray(&app);
    // (Off Ctrl+Alt+T: a float that found them in use takes them now.)
    float::shortcut_moved(&app, &old);
    Ok(())
}

/// Settings › Keyboard: the global shortcuts another app holds ("toggle", "dump").
#[tauri::command]
fn shortcuts_taken(state: State<AppState>) -> Vec<String> {
    state.taken.lock().unwrap().clone()
}

/// The global shortcuts that aren't Dobo's right now (another app holds them), and the board told
/// (once the page listens: at start it doesn't yet).
fn note_taken_shortcuts(app: &AppHandle) {
    let gs = app.global_shortcut();
    let state = app.state::<AppState>();
    let (toggle, dump) = {
        let k = state.keys.lock().unwrap();
        (k.toggle.clone(), k.dump.clone())
    };
    let taken: Vec<(String, String)> = [("toggle", toggle), ("dump", dump)]
        .into_iter()
        .filter(|(_, keys)| parse_keys(keys).is_ok_and(|s| !gs.is_registered(s)))
        .map(|(w, k)| (w.to_string(), k))
        .collect();
    let before = std::mem::replace(&mut *state.taken.lock().unwrap(), taken.iter().map(|(w, _)| w.clone()).collect());
    let new = newly_taken(&before, &taken);
    if !new.is_empty() {
        to_page(app, "shortcut-taken", serde_json::Value::Array(new));
    }
}

/// "Start with Windows" (Windows: install.rs writes the entry itself, its program in quotes;
/// tauri-plugin-autostart wrote it unquoted).
/// The shortcuts held by another app now that weren't before (each said once, not at every look).
fn newly_taken(before: &[String], now: &[(String, String)]) -> Vec<serde_json::Value> {
    now.iter().filter(|(w, _)| !before.contains(w)).map(|(w, k)| serde_json::json!({ "which": w, "keys": k })).collect()
}

#[tauri::command]
fn get_autostart(_app: AppHandle) -> bool {
    #[cfg(windows)]
    return install::autostart_enabled();
    #[cfg(not(windows))]
    _app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(_app: AppHandle, on: bool) -> R<()> {
    #[cfg(windows)]
    return if on { install::enable_autostart() } else { install::disable_autostart() };
    #[cfg(not(windows))]
    {
        let a = _app.autolaunch();
        if on { a.enable() } else { a.disable() }.map_err(|e| e.to_string())
    }
}

// ---- Terms of use and Dobo's own updates ----

/// "Agree and continue" on the terms (TERMS.md): saved at once, and Dobo may go online from now
/// on (update checks, link previews), no restart.
/// Gives the date saved (the terms' "Last updated" date, as Dobo Setup saves it).
#[tauri::command]
fn accept_terms(state: State<AppState>) -> R<String> {
    let date = terms::version().ok_or("Dobo’s terms of use have no date.")?;
    db::set_setting(&state.db.lock().unwrap(), "terms_accepted", &serde_json::json!(date))?;
    consent::open();
    Ok(date)
}

/// "Quit Dobo" on the terms.
#[tauri::command]
fn quit_app(app: AppHandle) {
    // (From the recovery screen, the board never started: nothing to hide or save.)
    if app.try_state::<AppState>().is_some() {
        window::hide(&app);
        // (The page's writing saved first, waited for off the main thread.)
        after_flush(&app, |app| app.exit(0));
        return;
    }
    app.exit(0);
}

// ---- The recovery screen (recovery.rs): the notes didn't open at start ----

/// What the recovery screen shows; None: the notes are open (the board shows).
#[tauri::command]
fn recovery_state(app: AppHandle) -> Option<recovery::Problem> {
    let r = app.try_state::<recovery::Recovery>()?;
    // (The window has loaded and works: a new version on trial isn't what went wrong.)
    updates::app_ready();
    match &*r.0.lock().unwrap_or_else(|e| e.into_inner()) {
        recovery::Stage::Waiting(p) => Some(p.clone()),
        _ => None,
    }
}

/// A choice on the recovery screen, done (off the main thread: a backup may be on a slow drive).
/// None: the notes are open now (`recovery_continue` starts the board); else what still stands in
/// the way. Err: it couldn't be done, nothing was changed.
#[tauri::command(async)]
fn recovery_choose(app: AppHandle, choice: recovery::Choice) -> R<Option<recovery::Problem>> {
    let r = app.try_state::<recovery::Recovery>().ok_or_else(|| tr!("The notes are open already.", "Les notes sont déjà ouvertes."))?;
    let mut stage = r.0.lock().unwrap_or_else(|e| e.into_inner());
    let recovery::Stage::Waiting(p) = &mut *stage else { return Ok(None) };
    let data = paths::data_dir()?;
    match recovery::choose(&data, p, choice, db::now_ms())? {
        recovery::Look::Open(conn) => {
            let kept = p.kept_as.clone();
            *stage = recovery::Stage::Ready(conn, kept);
            Ok(None)
        }
        recovery::Look::Trouble(next) => {
            *stage = recovery::Stage::Waiting(next.clone());
            Ok(Some(next))
        }
    }
}

/// The notes are open (`recovery_choose`): the board starts, as at any start (on the main thread,
/// where windows and the tray are made). An error then is said in a box, as at any start.
/// Returns the name the damaged file was put aside as, if it was (the board says so).
#[tauri::command(async)]
fn recovery_continue(app: AppHandle) -> R<Option<String>> {
    let r = app.try_state::<recovery::Recovery>().ok_or_else(|| tr!("The notes are open already.", "Les notes sont déjà ouvertes."))?;
    let (conn, kept) = {
        let mut stage = r.0.lock().unwrap_or_else(|e| e.into_inner());
        match std::mem::replace(&mut *stage, recovery::Stage::Started) {
            recovery::Stage::Ready(conn, kept) => (conn, kept),
            other => {
                *stage = other;
                return Err(tr!("The notes aren’t open yet.", "Les notes ne sont pas encore ouvertes."));
            }
        }
    };
    let (done, wait) = std::sync::mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if let Err(e) = open_board(&handle, conn, true) {
            tauri_plugin_single_instance::destroy(&handle);
            failure::startup_failed(&e.to_string());
            failure::exiting();
            std::process::exit(1);
        }
        let _ = done.send(());
    })
    .map_err(|e| e.to_string())?;
    wait.recv().map_err(|e| e.to_string())?;
    Ok(kept)
}

/// Dobo's own update: where it stands (Settings › Updates).
#[tauri::command]
fn update_status() -> updates::View {
    updates::view()
}

/// "Check for updates": a newer Dobo is downloaded and checked, ready for the next start.
#[tauri::command]
async fn update_check(app: AppHandle) -> updates::View {
    // Not before the terms of use are accepted: what is known already, nothing asked.
    if !consent::ok() {
        return updates::view();
    }
    let _ = app.emit_to("main", "update-status", updates::View { busy: true, ..updates::view() });
    let view = tauri::async_runtime::spawn_blocking(updates::check).await.unwrap_or_else(|_| updates::view());
    let _ = app.emit_to("main", "update-status", view.clone());
    view
}

/// "Restart now": quits and starts the new version (in the tray when the window was hidden). The
/// page's writing saved first (off the main thread: `flush_writing`).
#[tauri::command(async)]
fn update_restart(app: AppHandle) -> R<()> {
    let hidden = app.get_webview_window("main").map(|w| !w.is_visible().unwrap_or(true)).unwrap_or(true);
    flush_writing(&app, true);
    updates::restart(hidden)?;
    window::hide(&app);
    app.exit(0);
    Ok(())
}

/// The automatic check: once a day (on unless turned off in Settings › Updates), first a little
/// after start, then, for a Dobo left running for days, whenever a day has passed, looked at
/// every hour. Only a check that worked counts for the day: with no network yet after the PC
/// woke up, it's tried again the next hour. Only once the terms are accepted.
fn start_update_checks(app: AppHandle) {
    // A development run or a test copy never looks (updates::enabled: "Check for updates" says
    // it never updates itself).
    if !updates::enabled() {
        return;
    }
    consent::after(move || {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(20));
            let mut first = true;
            loop {
                let auto = {
                    let st = app.state::<AppState>();
                    let conn = st.db.lock().unwrap();
                    db::get_setting(&conn, updates::AUTO_SETTING).and_then(|v| v.as_bool()).unwrap_or(true)
                };
                if auto && updates::due() {
                    let (view, _worked) = updates::auto_check();
                    let _ = app.emit_to("main", "update-status", view);
                } else if first {
                    // Already checked today: still tell the window about an update waiting.
                    let _ = app.emit_to("main", "update-status", updates::view());
                }
                first = false;
                std::thread::sleep(std::time::Duration::from_secs(3600));
            }
        });
    });
}

// ---- `ztodo:` links (notification buttons, a second start) ----

fn query(q: &str, key: &str) -> Option<String> {
    q.split('&').find_map(|kv| kv.strip_prefix(&format!("{key}=")).map(String::from))
}

/// What a notification asks of the board, kept while the page isn't listening yet (Dobo started
/// by a click on one of its notifications: the click comes before the page has loaded). The
/// page takes them once it listens (`page_ready`).
static PAGE: Mutex<(bool, Vec<(String, serde_json::Value)>)> = Mutex::new((false, Vec::new()));

/// Tells the board, now or as soon as it listens.
pub(crate) fn to_page(app: &AppHandle, event: &str, payload: serde_json::Value) {
    let mut page = PAGE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(payload) = keep_for_page(&mut page, event, payload) {
        let _ = app.emit_to("main", event, payload);
    }
}

/// Kept while the page doesn't listen yet; once it does, handed back to be sent now.
fn keep_for_page(page: &mut (bool, Vec<(String, serde_json::Value)>), event: &str, payload: serde_json::Value) -> Option<serde_json::Value> {
    if page.0 {
        return Some(payload);
    }
    page.1.push((event.to_string(), payload));
    None
}

/// The board listens now: what was asked of it before, in order.
#[tauri::command]
fn page_ready() -> Vec<(String, serde_json::Value)> {
    take_for_page(&mut PAGE.lock().unwrap_or_else(|e| e.into_inner()))
}

fn take_for_page(page: &mut (bool, Vec<(String, serde_json::Value)>)) -> Vec<(String, serde_json::Value)> {
    page.0 = true;
    std::mem::take(&mut page.1)
}

pub fn handle_url(app: &AppHandle, url: &str) {
    let rest = url.trim().trim_start_matches(&format!("{}:", notify::SCHEME)).trim_start_matches('/');
    let (path, q) = rest.split_once('?').unwrap_or((rest, ""));
    let path = path.trim_end_matches('/');
    // Only links from Dobo's own notifications (they carry this install's secret) may change
    // anything; any other `ztodo:` link (a web page, a typed one) just opens Dobo.
    if !notify::token_ok(query(q, "t").as_deref()) {
        window::show(app);
        return;
    }
    match path {
        "ring" => {
            if let (Some(id), Some(a)) = (query(q, "item").and_then(|v| v.parse::<i64>().ok()), query(q, "a")) {
                let _ = reminders::answer(app, id, &a, query(q, "due").and_then(|v| v.parse::<i64>().ok()));
            }
        }
        "open" => {
            window::show(app);
            if let Some(id) = query(q, "item").and_then(|v| v.parse::<i64>().ok()) {
                to_page(app, "focus-item", serde_json::json!(id));
                // "Later…" from a notification: the Now card opens its choices.
                if query(q, "later").is_some() {
                    to_page(app, "later-item", serde_json::json!(id));
                }
            }
        }
        "lookback" => {
            window::show(app);
            // The day it looks back on (a notification clicked the next day opens that day's).
            let day = query(q, "day").and_then(|v| v.parse::<i64>().ok());
            to_page(app, "open-lookback", serde_json::json!(day));
        }
        "tidy" => reminders::tidy_answer(app, &query(q, "a").unwrap_or_else(|| "now".into())),
        _ => window::show(app),
    }
}

fn first_run(app: &AppHandle) -> R<()> {
    let state = app.state::<AppState>();
    let conn = state.db.lock().unwrap();
    first_setup(&conn)
}

/// The board's first start: its Inbox. Nothing is brought in from Windows Sticky Notes here: the
/// welcome (FirstRun) asks first, and imports only if told to.
fn first_setup(conn: &Connection) -> R<()> {
    if db::get_setting(conn, "first_run_done").is_none() {
        ensure_inbox(conn, "work")?;
        db::set_setting(conn, "first_run_done", &serde_json::json!(db::now_ms()))?;
    }
    Ok(())
}

/// A shortcut with no Ctrl, Alt or Win would be taken from every app as people use it: a key alone
/// (A, Space, F5, an arrow), or Shift with a key that types or edits (Shift+A is a capital A,
/// Shift+Left selects, Shift+Enter starts a new line). Shift with a key that never types (F1…F24,
/// Pause, Scroll Lock) is fine.
fn fires_while_typing(s: &Shortcut) -> bool {
    use tauri_plugin_global_shortcut::{Code, Modifiers};
    if s.mods.intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER | Modifiers::META) {
        return false;
    }
    let never_types = matches!(
        s.key,
        Code::F1 | Code::F2 | Code::F3 | Code::F4 | Code::F5 | Code::F6 | Code::F7 | Code::F8 | Code::F9 | Code::F10 | Code::F11 | Code::F12
            | Code::F13 | Code::F14 | Code::F15 | Code::F16 | Code::F17 | Code::F18 | Code::F19 | Code::F20 | Code::F21 | Code::F22 | Code::F23
            | Code::F24 | Code::Pause | Code::ScrollLock
    );
    !(s.mods.contains(Modifiers::SHIFT) && never_types)
}

/// Windows' menu key: Shift+F10, or the Menu key itself (no shortcut can be read with it
/// today, `parse_keys`). Taken by a shortcut, it would stop opening the right-click menu, in
/// every app and in Dobo.
fn menu_key(s: &Shortcut) -> bool {
    use tauri_plugin_global_shortcut::{Code, Modifiers};
    s.key == Code::ContextMenu || (s.key == Code::F10 && s.mods == Modifiers::SHIFT)
}

/// Why a shortcut saved earlier can't be kept at start, if it can't: Windows' menu key
/// ("menu"), one that fires while typing ("typing"), or one of the in-app keys ("in_app").
fn refused(accel: &str) -> Option<&'static str> {
    let parsed = parse_keys(accel).ok();
    if parsed.as_ref().is_some_and(menu_key) {
        Some("menu")
    } else if parsed.as_ref().is_some_and(fires_while_typing) {
        Some("typing")
    } else if in_app_key(accel) {
        Some("in_app")
    } else {
        None
    }
}

/// The keys search goes to when it can't keep its own, in order: the first that neither global
/// shortcut uses (one always is, there being only two).
const SEARCH_KEYS: [&str; 3] = [DEFAULT_SEARCH, "Ctrl+Shift+F", "Ctrl+Alt+F"];

/// What one of Dobo's fixed keys does inside its window (said when a shortcut would take it).
#[derive(Clone, Copy)]
enum InApp {
    Style,
    Settings,
    Undo,
    Size,
    Move,
    BackForward,
    Boards,
    Calendar,
    Wall,
    Writing,
    Beside,
}

fn in_app_what(w: InApp) -> String {
    match w {
        InApp::Style => tr!("the Style panel", "le panneau Style"),
        InApp::Settings => tr!("Settings", "les Paramètres"),
        InApp::Undo => tr!("Undo and Redo", "Annuler et Rétablir"),
        InApp::Size => tr!("the note size", "la taille des notes"),
        InApp::Move => tr!("moving a line up or down", "monter ou descendre une ligne"),
        InApp::BackForward => tr!("Back and Forward", "Retour et Suivant"),
        InApp::Boards => tr!("the boards and folders", "les tableaux et dossiers"),
        InApp::Calendar => tr!("the calendar", "le calendrier"),
        InApp::Wall => tr!("the wall", "le mur"),
        InApp::Writing => tr!("writing in a page", "écrire dans une page"),
        InApp::Beside => tr!("the page beside the board", "la page à côté du tableau"),
    }
}

/// Keys Dobo uses inside its own window. A global shortcut on one of them would win over it
/// everywhere (the panel would hide instead of opening Style, Ctrl+Z would stop undoing in every
/// app), and the search shortcut on one would take it from the app (undo in a field, the size,
/// moving a line). One list with the page's key handlers: src/lib/in-app-keys.json (its own test,
/// keyboard.test.ts, checks each is a key the page uses).
static IN_APP_KEYS: std::sync::LazyLock<Vec<(String, InApp)>> = std::sync::LazyLock::new(|| {
    let list: serde_json::Value = serde_json::from_str(include_str!("../../src/lib/in-app-keys.json")).expect("in-app-keys.json");
    list["keys"]
        .as_array()
        .expect("in-app-keys.json: keys")
        .iter()
        .map(|k| {
            let what = match k["what"].as_str() {
                Some("style") => InApp::Style,
                Some("settings") => InApp::Settings,
                Some("undo") => InApp::Undo,
                Some("size") => InApp::Size,
                Some("move") => InApp::Move,
                Some("back") => InApp::BackForward,
                Some("boards") => InApp::Boards,
                Some("calendar") => InApp::Calendar,
                Some("wall") => InApp::Wall,
                Some("writing") => InApp::Writing,
                Some("beside") => InApp::Beside,
                other => panic!("in-app-keys.json: unknown what {other:?}"),
            };
            (k["accel"].as_str().expect("in-app-keys.json: accel").to_string(), what)
        })
        .collect()
});

/// Is this one of the in-app keys (however it is written)?
fn in_app_key(accel: &str) -> bool {
    let Ok(s) = parse_keys(accel) else { return false };
    IN_APP_KEYS.iter().any(|(k, _)| parse_keys(k).ok() == Some(s))
}

/// The global shortcuts as saved. One set before the in-app keys were fixed (Ctrl+Shift+S / P,
/// Ctrl+,), or one that would fire while typing (Shift+A, saved before that was refused), goes
/// back to its default, and the app is told once (`shortcut_moved`, with why) so it can say so.
fn stored_keys(conn: &Connection) -> Keys {
    let get = |k: &str, d: &str| db::get_setting(conn, k).and_then(|v| v.as_str().map(String::from)).unwrap_or_else(|| d.into());
    let mut keys = Keys { toggle: get("shortcut_toggle", DEFAULT_TOGGLE), dump: get("shortcut_dump", DEFAULT_DUMP) };
    let mut moved = Vec::new();
    for (which, cur, default) in [("toggle", &mut keys.toggle, DEFAULT_TOGGLE), ("dump", &mut keys.dump, DEFAULT_DUMP)] {
        if let Some(why) = refused(cur) {
            moved.push(serde_json::json!({ "which": which, "from": cur.clone(), "to": default, "why": why }));
            *cur = default.to_string();
            let _ = db::set_setting(conn, &format!("shortcut_{which}"), &serde_json::json!(default));
        }
    }
    // A default it went back to may be the key the other shortcut uses: that one goes back to
    // its own default too (the two defaults differ), so they never share a key. Its why is
    // "taken", with `by` the shortcut now on its old key (it was never refused itself).
    let same = |a: &str, b: &str| matches!((parse_keys(a), parse_keys(b)), (Ok(x), Ok(y)) if x == y);
    if !moved.is_empty() && same(&keys.toggle, &keys.dump) {
        let first = moved[0]["which"].as_str().unwrap_or("toggle").to_string();
        let other = if first == "toggle" { ("dump", &mut keys.dump, DEFAULT_DUMP) } else { ("toggle", &mut keys.toggle, DEFAULT_TOGGLE) };
        let (which, cur, default) = other;
        moved.push(serde_json::json!({ "which": which, "from": cur.clone(), "to": default, "why": "taken", "by": first }));
        *cur = default.to_string();
        let _ = db::set_setting(conn, &format!("shortcut_{which}"), &serde_json::json!(default));
    }
    // The search shortcut (inside the app only) the same way: saved before more keys were Dobo's
    // own (undo, the size keys, Back / Forward, moving a line), it would take them from the app.
    // It goes to Ctrl+F, or, when a global shortcut is on Ctrl+F (which would win: search would
    // never open with its key), to the next of `SEARCH_KEYS` that neither uses. A global shortcut
    // that moved may also have landed on the search shortcut's key (Open or hide off
    // Ctrl+Shift+W onto Ctrl+Shift+Space, pushing Quick dump onto Ctrl+Shift+D, search's key):
    // the global would win and search never open, so search moves the same way, said once.
    // (Pushed by a global, its why is "taken", `by` that global: its key was never refused.)
    if let Some(search) = db::get_setting(conn, "shortcut_search").and_then(|v| v.as_str().map(String::from)) {
        let by = (!moved.is_empty()).then(|| if same(&search, &keys.toggle) { Some("toggle") } else if same(&search, &keys.dump) { Some("dump") } else { None }).flatten();
        let why = refused(&search).or(by.map(|_| "taken"));
        if let Some(why) = why {
            let to = SEARCH_KEYS.into_iter().find(|k| !same(k, &keys.toggle) && !same(k, &keys.dump)).unwrap_or(DEFAULT_SEARCH);
            let mut m = serde_json::json!({ "which": "search", "from": search, "to": to, "why": why });
            if why == "taken" {
                m["by"] = serde_json::json!(by);
            }
            moved.push(m);
            let _ = db::set_setting(conn, "shortcut_search", &serde_json::json!(to));
        }
    }
    if !moved.is_empty() {
        let _ = db::set_setting(conn, "shortcut_moved", &serde_json::Value::Array(moved));
    }
    keys
}

/// After a restore: the restored settings take effect now (edge opening, peeking, shortcuts),
/// no restart needed. A shortcut another app took meanwhile keeps the current one.
pub fn reload_settings(app: &AppHandle) {
    let state = app.state::<AppState>();
    let (edge, peek, wait, new, language) = {
        let conn = state.db.lock().unwrap();
        // An older backup may come from before the styles: it gets their defaults too. Your last
        // picture, when the backup's file of it is gone, is forgotten (the tile imports again).
        let _ = look::migrate(&conn);
        if let Ok(backgrounds) = paths::sub("backgrounds")
            && let Err(e) = look::forget_missing_picture(&conn, &backgrounds)
        {
            eprintln!("Your last picture couldn't be checked: {e}");
        }
        look::changed(app, &conn);
        window::reload_prefs(app, &conn);
        if clock::load(&conn) {
            let _ = app.emit("clock-format", clock::hour12());
        }
        (
            db::get_setting(&conn, "edge_open").and_then(|v| v.as_bool()).unwrap_or(false),
            db::get_setting(&conn, "edge_peek").and_then(|v| v.as_bool()).unwrap_or(false),
            window::edge_wait(db::get_setting(&conn, "edge_wait").as_ref()),
            stored_keys(&conn),
            i18n::choice(&conn),
        )
    };
    state.edge_open.store(edge, Ordering::Relaxed);
    state.edge_peek.store(peek, Ordering::Relaxed);
    state.edge_wait.store(wait, Ordering::Relaxed);
    window::wake_edge_watch();
    let gs = app.global_shortcut();
    // (The keys aren't held while registering: that is done on the main thread, whose shortcut
    // handler reads them. A restore runs off the main thread.)
    let (toggle, dump) = {
        let k = state.keys.lock().unwrap();
        (k.toggle.clone(), k.dump.clone())
    };
    let swap = |cur: &str, want: String| -> String {
        if cur == want {
            return want;
        }
        let (Ok(old), Ok(next)) = (parse_keys(cur), parse_keys(&want)) else { return cur.to_string() };
        let _ = gs.unregister(old);
        if gs.register(next).is_ok() {
            want
        } else {
            let _ = gs.register(old);
            cur.to_string()
        }
    };
    let (toggle_now, dump_now) = (swap(&toggle, new.toggle), swap(&dump, new.dump));
    let moved: Vec<String> = [(toggle, &toggle_now), (dump, &dump_now)].into_iter().filter(|(was, now)| was != *now).map(|(was, _)| was).collect();
    {
        let mut k = state.keys.lock().unwrap();
        k.toggle = toggle_now;
        k.dump = dump_now;
    }
    note_taken_shortcuts(app);
    // (Off Ctrl+Alt+T: a float that found them in use takes them now.)
    for was in moved {
        float::shortcut_moved(app, &was);
    }
    // The restored language, as when it is set (`set_setting`): notifications, the tray menu (its
    // shortcuts as kept just above) and dialogs follow at once, and Dobo Setup and the uninstaller speak it too.
    i18n::set(&language);
    install::tell_setup(i18n::resolve(&language));
    refresh_tray(app);
    let _ = app.emit("language", ());
}

/// Everything Dobo does at start, once Tauri runs (any error: `failure::startup_failed`).
fn start(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    // The single-instance lock is up: another start may look at updates now (updates.rs).
    updates::release_start_lock();
    // Where the notes are (installed, portable, or the notes this computer already had):
    // decided once, here, before any window (WebView2's folder depends on it).
    let place = paths::init(&app.path().app_data_dir()?);
    let dir = place.dir.clone();
    std::fs::create_dir_all(&dir)?;
    // Pictures in a portable data folder show too (the config allows $APPDATA's).
    for folder in filesplace::FOLDERS {
        let _ = app.asset_protocol_scope().allow_directory(dir.join(folder), true);
    }
    // The main window (hidden until shown below), as early as before it was made here:
    // WebView2 starts loading the page while the notes open. (Its calls wait for the end
    // of setup, when everything they use is ready.)
    window::create_main(app.handle())?;
    // The notes open, or the recovery screen says what stands in the way (damaged, held by
    // another program, read-only): never an exit with no word. The board starts once they open.
    // (A portable copy that can't write next to itself asks before using the usual folder.)
    let look = match &place.blocked {
        Some(blocked) => recovery::Look::Trouble(recovery::portable_problem(&dir, blocked)),
        None => recovery::first_look(&dir, db::now_ms()),
    };
    match look {
        recovery::Look::Open(conn) => open_board(app.handle(), conn, false),
        recovery::Look::Trouble(p) => {
            eprintln!("The notes didn't open ({:?}): {}", p.kind, p.error);
            app.manage(recovery::Recovery(Mutex::new(recovery::Stage::Waiting(p))));
            // (Started with Windows: it shows, without taking the keyboard from what is in front.)
            let hidden = std::env::args_os().any(|a| a == "--hidden");
            window::show_recovery(app.handle(), !hidden);
            Ok(())
        }
    }
}

/// The board starts, its notes open (`conn`): everything else Dobo does at start. Right away, or
/// once the recovery screen has opened them (`after_recovery`: the window then shows whatever
/// the start said).
fn open_board(app: &AppHandle, mut conn: Connection, after_recovery: bool) -> Result<(), Box<dyn std::error::Error>> {
    let place = paths::place().ok_or("The data folder isn’t known yet.")?;
    let dir = place.dir.clone();
    look::migrate(&conn).map_err(std::io::Error::other)?;
    // Where the pictures and files are (filesplace.rs: the data folder, or a folder chosen for
    // them; the board may show those).
    // (A folder that doesn't answer at once, a share, a drive asleep, is never waited for:
    // `files_first_look`.)
    let looking = filesplace::init(&dir, &conn);
    allow_files_scope(app);
    find_files_again(&conn, &dir, &filesplace::files_root(&dir));
    i18n::load(&conn);
    // The installed copy tells Dobo Setup its language once at start, when it differs (Windows'
    // language changed while Dobo follows it, or an install from before 1.1).
    install::tell_setup(i18n::resolve(&i18n::choice(&conn)));
    // 12 or 24 hours, as Settings says (24 until chosen; the recovery screen, before the notes
    // open, shows 24 too).
    clock::load(&conn);
    // A portable copy using the usual folder says so there: uninstalling the installed copy
    // then keeps these notes. (Release builds only: a development run has notes of its own.)
    #[cfg(not(debug_assertions))]
    if let Ok(exe) = std::env::current_exe() {
        paths::note_portable_copy(place, &exe);
    }
    // Online only once the terms of use are accepted (an installed copy: by Setup).
    consent::start_with(&conn);
    let edge = db::get_setting(&conn, "edge_open").and_then(|v| v.as_bool()).unwrap_or(false);
    let peek = db::get_setting(&conn, "edge_peek").and_then(|v| v.as_bool()).unwrap_or(false);
    let wait = window::edge_wait(db::get_setting(&conn, "edge_wait").as_ref());
    let keys = stored_keys(&conn);
    let prefs = window::Prefs::read(&conn);
    // Floats don't open again at start; the places kept for items gone from their walls go.
    float::prune_at_start(&conn);
    // From here on each change is seen by the calculations' keeper (its thread starts below).
    if let Err(e) = keeper::watch(&mut conn) {
        eprintln!("The calculations won't follow what changes until the next start: {e}");
    }
    app.manage(float::Floats::default());
    app.manage(AppState {
        db: Mutex::new(conn),
        moves: AtomicU64::new(0),
        saving: AtomicBool::new(false),
        edge_open: AtomicBool::new(edge),
        edge_peek: AtomicBool::new(peek),
        edge_wait: AtomicU32::new(wait),
        peeking: AtomicBool::new(false),
        pinned: AtomicBool::new(false),
        fs_hidden: AtomicBool::new(false),
        fs_watching: AtomicBool::new(false),
        keys: Mutex::new(Keys { toggle: keys.toggle.clone(), dump: keys.dump.clone() }),
        prefs: Mutex::new(prefs),
        taken: Mutex::new(Vec::new()),
    });
    first_run(app).map_err(std::io::Error::other)?;
    // Notes 30 days in the Trash go for good (things.rs, its own clock; never right after a
    // recovery choice), before the pictures no note uses are cleaned up: theirs go at this start.
    {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap();
        if let Err(e) = things::at_start(&conn, things::Look::at(db::now_ms()), !after_recovery) {
            eprintln!("The Trash couldn't be emptied of what is 30 days old: {e}");
        }
        // (Before the board has read anything: nothing for it to read again.)
        things::more_gone();
    }
    purge_unused_pictures(app, after_recovery);
    // (What the notes hold before anything can be undone, for a folder that answers later.)
    let kept = (looking && !after_recovery).then(|| KeptFiles::of(&dir, &app.state::<AppState>().db.lock().unwrap()).ok()).flatten();
    // The copies of pages' files opened more than a day ago go, off the start's way (audit D13).
    if let Ok(temp) = temp_dir(app) {
        std::thread::spawn(move || sweep_opened_copies(&temp.join(OPENED_COPIES), std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600)));
    }
    // The search in the writing kept on its own thread, compared with the pages now (search.rs).
    {
        let handle = app.clone();
        search::start(dir.join(paths::DB_FILE), dir.join(search::FILE), move || {
            let _ = handle.emit_to("main", "search-ready", ());
        });
    }
    // The calculations' results, kept on a thread of their own too.
    keeper::start(app.clone(), dir.join(paths::DB_FILE));
    // The pictures and files: a move cut short, a folder away or not answering yet.
    if looking {
        files_first_look(app, kept);
    } else {
        carry_on_moving(app, &dir);
    }
    // The pictures of a backup made before this version opened the notes, when they couldn't be
    // linked at once (another drive, a drive with no links): copied now, in the background.
    backup::finish_later(app);
    // "Start with Windows" set under the working name (ZToDo) becomes Dobo's: the old
    // entry would start a ZToDo.exe that is gone. (Release builds only: a development
    // run never changes the real one.)
    #[cfg(all(windows, not(debug_assertions)))]
    {
        rename::take_old_start(|| install::enable_autostart().map_err(|e| eprintln!("Start with Windows couldn't be carried over to Dobo: {e}")).is_ok());
        // Dobo 1.0's entry named its program unquoted: quoted now.
        install::quote_old_autostart();
    }

    // Notifications' name and icon, and the `ztodo:` link their buttons use. The icon is
    // written again whenever the app's own one changes; its file name changed with the
    // logo, so Windows (which keeps the picture it read for a file) shows the new one.
    let icon = dir.join("notification-icon-dobo.png");
    let png: &[u8] = include_bytes!("../icons/128x128.png");
    if std::fs::read(&icon).ok().as_deref() != Some(png) {
        let _ = std::fs::write(&icon, png);
    }
    let _ = std::fs::remove_file(dir.join("notification-icon.png"));
    notify::register(&icon);
    // The secret every notification link carries (made once, kept in the data folder).
    notify::init_token(&dir);

    for accel in [&keys.toggle, &keys.dump] {
        match parse_keys(accel) {
            Ok(s) => {
                if let Err(e) = app.global_shortcut().register(s) {
                    eprintln!("{accel} is taken by another app: {e}");
                }
            }
            Err(e) => eprintln!("{e}"),
        }
    }
    // One another app holds does nothing: the board says so, and Settings › Keyboard too.
    note_taken_shortcuts(app);

    window::create_dump(app)?;
    // The mouse's Back / Forward buttons when mouse software sends them as app commands.
    if let Some(w) = app.get_webview_window("main") {
        navkeys::hook(&w);
    }

    let menu = tray_menu(app, &keys)?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip(format!("{APP_NAME}  ({})", i18n::keys(&keys.toggle)))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => window::show(app),
            "dump" => window::show_dump(app),
            tray::FLOATS_OFF => float::release(app),
            tray::FLOATS_CLOSE => float::close_all(app),
            "quit" => {
                window::hide(app);
                // (The page's writing saved first, waited for off the main thread.)
                after_flush(app, |app| app.exit(0));
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, e| match e {
            TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } => window::toggle(tray.app_handle()),
            TrayIconEvent::Enter { .. } => tray::refresh(tray.app_handle()),
            _ => {}
        });
    // The note drawn for the taskbar's theme and scale (tray.rs), following it live.
    if let Some(icon) = tray::icon_now().or_else(|| app.default_window_icon().cloned()) {
        tray = tray.icon(icon);
    }
    tray.build(app)?;
    tray::watch(app.clone());
    // (A change between the icon above and the watch: caught here.)
    tray::refresh(app);

    reminders::start(app.clone());
    window::start_edge_watch(app.clone());
    // Installed copy: Windows Apps shows the version really installed (Dobo's own
    // updates replace Dobo.exe without the installer).
    install::sync_apps_entry();
    start_update_checks(app.clone());

    // (args_os, as main.rs: an argument that isn't valid Unicode must not stop Dobo.)
    let args: Vec<String> = std::env::args_os().map(|a| a.to_string_lossy().into_owned()).collect();
    if let Some(url) = args.iter().find(|a| a.starts_with(&format!("{}:", notify::SCHEME))) {
        handle_url(app, url);
    } else if after_recovery || !args.iter().any(|a| a == "--hidden") {
        window::show(app);
    }
    started(app);
    Ok(())
}

/// Second starts that came while this one was still starting (WebView2 starting runs Windows'
/// messages, the single-instance one included): none of what they ask is ready yet (the notes,
/// the notifications' secret, the window). `None` while starting.
static EARLY: Mutex<Option<Vec<Vec<String>>>> = Mutex::new(Some(Vec::new()));

/// A second start's arguments, to do now; or None: kept for when this one has started.
fn early_second_start(args: Vec<String>) -> Option<Vec<String>> {
    let mut early = EARLY.lock().unwrap_or_else(|e| e.into_inner());
    match early.as_mut() {
        Some(waiting) => {
            waiting.push(args);
            None
        }
        None => Some(args),
    }
}

/// Started: the second starts kept meanwhile are done now, in order.
fn started(app: &AppHandle) {
    let waiting = EARLY.lock().unwrap_or_else(|e| e.into_inner()).take().unwrap_or_default();
    for args in waiting {
        second_start(app, &args);
    }
}

/// Another start of Dobo (a `ztodo:` link from a notification, or opened again): this one does it.
fn second_start(app: &AppHandle, args: &[String]) {
    if let Some(url) = args.iter().find(|a| a.starts_with(&format!("{}:", notify::SCHEME))) {
        handle_url(app, url);
    } else {
        window::show(app);
    }
}

pub fn run() {
    // An error Dobo can't go on from is said and noted, never a silent exit (failure.rs). The
    // messages follow Windows' language until the notes' own setting is read.
    failure::catch_panics();
    // (Before anything uses SQLite: damage it finds is noted, recovery.rs.)
    recovery::listen_for_damage();
    i18n::set("system");
    // Where the notes are, decided before anything else (an update put in place right below
    // keeps its notes there). Setup finds it decided.
    paths::init_early();
    // A downloaded update goes in place before anything else starts (then it starts instead).
    if updates::apply_at_start() {
        failure::exiting();
        return;
    }
    // A second start hands over to the Dobo already running and ends at once, inside the
    // single-instance plugin (its own exit, before any of Dobo's code runs): an error from here
    // is only noted (`failure::exiting`). Should that Dobo end meanwhile, this one goes on: said
    // again once built.
    if updates::another_instance_running() {
        failure::exiting();
    }
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // Started again while the recovery screen asks: it comes to the front (what was asked
            // is done once the board has started).
            if app.try_state::<AppState>().is_none() && app.try_state::<recovery::Recovery>().is_some() {
                window::show_recovery(app, true);
            }
            // A second start while this one is still starting (a notification's button clicked
            // then): kept, and done once it has started (`started`).
            if let Some(args) = early_second_start(args) {
                second_start(app, &args);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let (toggle, dump) = {
                        let st = app.state::<AppState>();
                        let k = st.keys.lock().unwrap();
                        (parse_keys(&k.toggle).ok(), parse_keys(&k.dump).ok())
                    };
                    if toggle.as_ref() == Some(shortcut) {
                        window::toggle(app);
                    } else if dump.as_ref() == Some(shortcut) {
                        window::show_dump(app);
                    } else if float::is_release(shortcut) {
                        // Ctrl+Alt+T, held while a float is open: click-through off.
                        float::release(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init());
    // "Start with Windows": an entry named after the app ("Dobo"), set here rather than taken from
    // the product name, so it can't change by itself. (Windows: install.rs. The old "ZToDo" one:
    // below.)
    #[cfg(not(windows))]
    let builder = builder.plugin(tauri_plugin_autostart::Builder::new().app_name(APP_NAME).arg(install::START_ARG).build());
    let app = builder
        .setup(|app| {
            // Any error here: said in a box (no silent exit), noted in the data folder. This
            // start lets go of being the one Dobo first: a second start meanwhile (a sign-in
            // entry, a notification clicked) then starts for itself, instead of handing over to
            // this one, which can't open, and showing nothing until the box is closed.
            if let Err(e) = start(app) {
                tauri_plugin_single_instance::destroy(app);
                failure::startup_failed(&e.to_string());
                failure::exiting();
                std::process::exit(1);
            }
            Ok(())
        })
        .on_window_event(|win, event| {
            // (Events while Dobo is still starting, before its state exists: nothing to do yet.)
            if win.app_handle().try_state::<AppState>().is_none() {
                return;
            }
            // A picture or a zone floating on top (float.rs): its own.
            if let Some(id) = float::id_of(win.label()) {
                float::window_event(win.app_handle(), id, event);
                return;
            }
            if win.label() == "dump" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    window::hide_dump(win.app_handle());
                }
                return;
            }
            match event {
                // Closing only hides: Dobo keeps running in the tray (reminders need it).
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    window::hide(win.app_handle());
                }
                // The tray icon's size follows the display scale (and its theme, the taskbar's).
                WindowEvent::ThemeChanged(_) => tray::refresh(win.app_handle()),
                WindowEvent::ScaleFactorChanged { .. } => {
                    tray::refresh(win.app_handle());
                    // A docked or peeking panel showing gets its width right for the new scale
                    // (Windows rescaled it by the ratio). Done after this event, never inside it:
                    // asked from another thread, as `run_on_main_thread` called on the main one
                    // runs at once, and Windows' own size, set as the event ends, came over it.
                    let app = win.app_handle().clone();
                    std::thread::spawn(move || {
                        let later = app.clone();
                        let _ = app.run_on_main_thread(move || window::refit(&later));
                    });
                }
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    let app = win.app_handle().clone();
                    let st = app.state::<AppState>();
                    st.moves.store(steady_ms(), Ordering::SeqCst);
                    // One saver for a whole drag: it waits until the window stays still 600 ms.
                    if st.saving.swap(true, Ordering::SeqCst) {
                        return;
                    }
                    std::thread::spawn(move || {
                        let st = app.state::<AppState>();
                        loop {
                            std::thread::sleep(std::time::Duration::from_millis(200));
                            let last = st.moves.load(Ordering::SeqCst);
                            if still_for(last, steady_ms(), 600) {
                                break;
                            }
                        }
                        st.saving.store(false, Ordering::SeqCst);
                        if let Some(w) = app.get_webview_window("main") {
                            window::save_float_geometry(&app, &w);
                        }
                    });
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_all,
            create_note,
            update_note,
            delete_note,
            trash_notes,
            untrash_notes,
            trash_clock,
            reorder_notes,
            list_places,
            create_place,
            rename_place,
            move_place,
            delete_place,
            put_back_place,
            set_note_board,
            create_item,
            update_item,
            forget_done,
            undo_tick,
            delete_item,
            set_setting,
            language_now,
            inbox_for,
            drop_empty_inbox,
            count_sticky_notes,
            import_sticky_notes,
            window_info,
            hide_panel,
            apply_window,
            set_float_on_top,
            list_monitors,
            answer_ring,
            page_ready,
            tidy_answer,
            rhythm_presets,
            show_dump,
            hide_dump,
            dump_item,
            fetch_preview,
            report_info,
            report_send,
            report_mail,
            set_item_link,
            open_path,
            open_url,
            save_picture,
            add_picture_file,
            delete_picture,
            make_thumb,
            release_picture,
            wall_write,
            wall_save_picture,
            wall_add_picture_file,
            wall_pin,
            wall_unpin,
            wall_thumb,
            wall_moving,
            wall_pick_pictures,
            set_shortcut,
            shortcuts_taken,
            get_autostart,
            set_autostart,
            restore,
            open_note,
            end_peek,
            save_note_image,
            reveal,
            backup_now,
            backup_list,
            backup_restore,
            backup_status,
            backup_folder,
            pick_backup_folder,
            data_info,
            open_data_folder,
            own_folders,
            dark_mode_now,
            look::export_look,
            look::import_look,
            look::pick_background_picture,
            resize_docked,
            set_pinned,
            accept_terms,
            quit_app,
            update_status,
            update_check,
            update_restart,
            recovery_state,
            recovery_choose,
            recovery_continue,
            float::wall_float_open,
            float::wall_float_feed,
            float::wall_float_close,
            float::wall_float_hello,
            float::wall_float_set,
            float::wall_floats_open,
            float::wall_float_drag,
            float::wall_float_fit,
            page_read,
            page_save,
            page_picture_bytes,
            page_picture_file,
            page_file_copy,
            page_file_size,
            page_pick_file,
            page_file_open,
            page_file_show,
            page_file_save_as,
            page_bookmark,
            page_picture_path,
            search_writing,
            search_rebuild,
            writing_flushed,
            files_place_get,
            files_place_pick,
            files_place_size,
            files_place_choose,
            files_place_default,
            files_place_retry,
            files_place_cancel,
            files_place_forget,
            address_for,
            linked_from,
            line_link_set,
            set_home,
            place_item,
            page_read_place,
            page_save_place,
            make_board,
            unmake_board,
            put_away_place,
            put_back_away,
            drop_away,
            place_space,
            vault_write,
            vault_undo,
            details_of,
            list_rows,
            calc_try,
            mark_opened,
            set_pin,
            export_page,
            export_all
        ])
        .build(tauri::generate_context!());
    let app = match app {
        Ok(app) => app,
        Err(e) => {
            failure::startup_failed(&e.to_string());
            failure::exiting();
            std::process::exit(1);
        }
    };
    // This start is the one Dobo (it didn't hand over): errors are said again.
    failure::not_exiting();
    app.run(|app, event| {
        // Quitting normally: a new version on trial whose window loaded worked; and the notes,
        // when they were open, needn't be read through at the next start (recovery.rs).
        if let tauri::RunEvent::Exit = event {
            STOP_MOVING.store(true, Ordering::SeqCst);
            failure::exiting();
            updates::quit_normally();
            if let Some(state) = app.try_state::<AppState>()
                && let Ok(dir) = paths::data_dir()
            {
                recovery::ended_normally(&dir, &state.db.lock().unwrap_or_else(|e| e.into_inner()));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    /// Notes of one name saved as pictures at the same moment: a file each, whole.
    #[test]
    fn pictures_of_one_name_never_share_a_file() {
        let dir = std::env::temp_dir().join(format!("dobo-pictures-{}", db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let made: Vec<(std::path::PathBuf, u8)> = std::thread::scope(|s| {
            let all: Vec<_> = (0..8u8).map(|n| (n, s.spawn({ let dir = &dir; move || write_new_png(dir, "Garden", &[n; 64]).unwrap() }))).collect();
            all.into_iter().map(|(n, t)| (t.join().unwrap(), n)).collect()
        });
        for (path, n) in &made {
            assert_eq!(std::fs::read(path).unwrap(), [*n; 64]);
        }
        let mut names: Vec<_> = made.iter().map(|(p, _)| p.file_name().unwrap().to_string_lossy().to_string()).collect();
        names.sort();
        assert_eq!(names, ["Garden 2.png", "Garden 3.png", "Garden 4.png", "Garden 5.png", "Garden 6.png", "Garden 7.png", "Garden 8.png", "Garden.png"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// The Trash's three commands, through their own bodies as the app runs them (the board's
    /// tests use the mock, which can't tell: audit D H1, `untrash_notes` failed every time).
    #[test]
    fn the_trash_commands_work_as_the_app_runs_them() {
        let conn = db::open(Path::new(":memory:")).unwrap();
        let look = |now| things::Look { now, run: 1, mono: now };
        let t0 = trash_clock_in(&conn, look(1_000)).unwrap();
        assert_eq!(t0, 1_000);
        let inbox = db::create_note(&conn, "Inbox", "work", "soft", "Butter").unwrap();
        let live = db::create_note(&conn, "Live", "work", "soft", "Butter").unwrap();
        let filed = db::create_note(&conn, "Filed", "work", "soft", "Butter").unwrap();
        db::update_note(&conn, &Note { archived: true, archived_at: Some(500), ..filed.clone() }).unwrap();
        // Delete, then Undo: on its board again.
        let (_, t) = trash_in(&conn, &[live.id, inbox.id], None, look(2_000)).unwrap();
        assert_eq!(t.notes.iter().map(|n| (n.id, n.archived)).collect::<Vec<_>>(), [(live.id, true), (inbox.id, false)]);
        assert!(t.things.iter().any(|x| x.note_id == Some(live.id) && x.away.as_deref() == Some(things::TRASH)));
        assert_eq!(t.at, 2_000);
        let back = untrash_in(&conn, &[things::Back { id: live.id, archived: false, archived_at: None }]).unwrap();
        assert!(!back[0].archived);
        // Deleted from the Archive, then Put back (decision 1): in the Archive, at its time.
        trash_in(&conn, &[filed.id], None, look(3_000)).unwrap();
        let back = untrash_in(&conn, &[things::Back { id: filed.id, archived: true, archived_at: Some(500) }]).unwrap();
        assert!(back[0].archived && back[0].archived_at == Some(500));
        assert!(things::list(&conn).unwrap().iter().all(|x| x.away.is_none()));
        // Redo at the time it first went in; the clock moved on, never back.
        let (_, t) = trash_in(&conn, &[live.id], Some(2_000), look(4_000)).unwrap();
        assert_eq!(t.at, 2_000);
        assert_eq!(trash_clock_in(&conn, look(5_000)).unwrap(), 5_000);
        assert!(!db::get_note(&conn, inbox.id).unwrap().archived, "never the Inbox");
    }

    /// Every file Dobo makes for the board to show is right inside one of the folders the board
    /// asks for (`own_folders`): a pasted or dropped picture, its thumb, a link preview's picture
    /// and a background picture, also in a portable folder on a network share.
    #[test]
    fn every_picture_dobo_makes_is_in_the_folders_the_board_asks_for() {
        for data in [Path::new(r"C:\Users\Ana\AppData\Roaming\com.sookera.ztodo"), Path::new(r"\\nas\usb\Dobo\data"), Path::new(r"\\?\E:\Dobo\data")] {
            let folders = own_folders_in(data);
            let ours = |p: &Path| folders.iter().any(|f| thumbs::directly_in(&p.to_string_lossy(), f));
            for ext in ["png", "jpeg", "webp", "bmp", "x"] {
                assert!(ours(&picture_path_in(&data.join("pictures"), ext)), "{ext}");
                assert!(ours(&look::background_dest(&data.join("backgrounds"), ext)), "{ext}");
            }
            assert!(ours(&preview::image_path(&data.join("previews"), "https://example.com/a.jpg?x=1", "jpg")));
            let thumb = data.join("pictures").join(thumbs::DIR).join("1-0.jpg.1200x900.webp");
            assert!(ours(&thumb));
            assert!(!ours(&data.join("backups").join("x.png")), "nor any other folder");
        }
    }

    /// The clean-up at start keeps the pictures the notes put aside (recovery.rs) still name, so
    /// they can be recovered whole; one that can't be read at all: nothing is cleaned up.
    #[test]
    fn the_clean_up_keeps_the_pictures_of_notes_put_aside() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-{}", crate::db::test_tag()));
        let pictures = dir.join("pictures");
        std::fs::create_dir_all(&pictures).unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 24 * 3600);
        for name in ["mine.png", "aside.png", "nobodys.png"] {
            let f = std::fs::File::create(pictures.join(name)).unwrap();
            f.set_modified(old).unwrap();
        }
        let with_picture = |file: &Path, name: &str| {
            let conn = db::open(file).unwrap();
            let note = db::create_note(&conn, "N", "work", "soft", "Butter").unwrap();
            db::add_picture(&conn, note.id, None, &pictures.join(name).to_string_lossy()).unwrap();
            conn
        };
        let conn = with_picture(&dir.join(paths::DB_FILE), "mine.png");
        // A file put aside (the recovery screen's Restore or Empty) names its own.
        drop(with_picture(&dir.join("broken-2026-11-20.sqlite"), "aside.png"));
        // Right after a choice on the recovery screen (the notes may be an older backup's):
        // nothing goes this time.
        purge_at_start(&dir, &conn, true).unwrap();
        assert!(pictures.join("nobodys.png").is_file(), "not after the recovery screen");
        purge_at_start(&dir, &conn, false).unwrap();
        let left = |n: &str| pictures.join(n).is_file();
        assert!(left("mine.png") && left("aside.png"), "both kept");
        assert!(!left("nobodys.png"), "the unused one goes");
        // One put aside that can't be read at all: nothing goes while it is there.
        let f = std::fs::File::create(pictures.join("other.png")).unwrap();
        f.set_modified(old).unwrap();
        std::fs::write(dir.join("broken-2026-11-21.sqlite"), b"not a database, not at all, not even a little").unwrap();
        assert!(purge_in(&dir, &conn).is_err());
        assert!(left("other.png") && left("aside.png"));
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Your last picture (the picture tile's) is kept by the clean-up at start, even when no
    /// look uses it any more (you switched to another background, or Undo); others go.
    #[test]
    fn the_clean_up_keeps_your_last_picture() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-bg-{}", crate::db::test_tag()));
        let backgrounds = dir.join("backgrounds");
        std::fs::create_dir_all(&backgrounds).unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 24 * 3600);
        for name in ["1.jpg", "2.jpg"] {
            std::fs::File::create(backgrounds.join(name)).unwrap().set_modified(old).unwrap();
        }
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        db::set_setting(&conn, "look_board", &serde_json::json!({ "light": { "bg": "cork" } })).unwrap();
        db::set_setting(&conn, "look_last_picture", &serde_json::json!({ "picture": backgrounds.join("1.jpg").to_string_lossy() })).unwrap();
        purge_at_start(&dir, &conn, false).unwrap();
        assert!(backgrounds.join("1.jpg").is_file(), "your last picture stays");
        assert!(!backgrounds.join("2.jpg").is_file(), "one nothing names goes");
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A picture only a board's own look uses (`look_boards`) is in use: the clean-up at start
    /// never takes it, whatever the main look is.
    #[test]
    fn the_clean_up_keeps_a_picture_only_a_board_uses() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-board-{}", crate::db::test_tag()));
        let backgrounds = dir.join("backgrounds");
        std::fs::create_dir_all(&backgrounds).unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 24 * 3600);
        for name in ["1.jpg", "2.jpg", "3.jpg"] {
            std::fs::File::create(backgrounds.join(name)).unwrap().set_modified(old).unwrap();
        }
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        let board = places::create(&conn, "work", "board", None, "Website", None).unwrap();
        let pic = |n: &str| serde_json::json!({ "light": { "bg": "cork" }, "dark": { "bg": "picture", "picture": backgrounds.join(n).to_string_lossy() } });
        db::set_setting(&conn, "look_board", &serde_json::json!({ "light": { "bg": "cork" } })).unwrap();
        let mut looks = serde_json::Map::new();
        looks.insert(board.id.to_string(), pic("1.jpg"));
        looks.insert("main:personal".into(), pic("2.jpg"));
        db::set_setting(&conn, "look_boards", &serde_json::Value::Object(looks)).unwrap();
        purge_at_start(&dir, &conn, false).unwrap();
        assert!(backgrounds.join("1.jpg").is_file(), "a board's own picture stays");
        assert!(backgrounds.join("2.jpg").is_file(), "a main board's own picture stays");
        assert!(!backgrounds.join("3.jpg").is_file(), "one nothing names goes");
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The pictures kept from boards' own looks let go of (`look_kept_pictures`: Use the main look,
    /// a board deleted) are in use: the clean-up keeps them, Light and Dark alike (audit 1.3.0,
    /// backup D1).
    #[test]
    fn the_clean_up_keeps_the_pictures_kept_from_boards_looks() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-kept-{}", crate::db::test_tag()));
        let backgrounds = dir.join("backgrounds");
        std::fs::create_dir_all(&backgrounds).unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 24 * 3600);
        for name in ["1.jpg", "2.jpg", "3.jpg"] {
            std::fs::File::create(backgrounds.join(name)).unwrap().set_modified(old).unwrap();
        }
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        let at = |n: &str| backgrounds.join(n).to_string_lossy().to_string();
        db::set_setting(&conn, "look_kept_pictures", &serde_json::json!([{ "picture": at("1.jpg") }, { "picture": at("2.jpg") }])).unwrap();
        purge_at_start(&dir, &conn, false).unwrap();
        assert!(backgrounds.join("1.jpg").is_file() && backgrounds.join("2.jpg").is_file(), "the kept ones stay");
        assert!(!backgrounds.join("3.jpg").is_file(), "one nothing names goes");
        // Damaged (not a list): put back to nothing at the start, as the other looks' settings.
        db::set_setting(&conn, "look_kept_pictures", &serde_json::json!({ "picture": at("1.jpg") })).unwrap();
        look::migrate(&conn).unwrap();
        assert_eq!(db::get_setting(&conn, "look_kept_pictures"), None);
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A linked `backgrounds` on a drive unplugged at start (here a junction whose folder moved
    /// away for a while): your last picture is kept, and once the drive is back the clean-up
    /// still leaves it.
    #[test]
    fn your_last_picture_on_an_unplugged_drive_survives_the_clean_up() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-unplugged-{}", crate::db::test_tag()));
        let (away, gone) = (dir.join("drive"), dir.join("drive-unplugged"));
        std::fs::create_dir_all(&away).unwrap();
        let backgrounds = dir.join("data").join("backgrounds");
        std::fs::create_dir_all(backgrounds.parent().unwrap()).unwrap();
        #[cfg(windows)]
        let made = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&backgrounds).arg(&away).output().is_ok_and(|o| o.status.success());
        #[cfg(not(windows))]
        let made = std::os::unix::fs::symlink(&away, &backgrounds).is_ok();
        if !made {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 24 * 3600);
        std::fs::File::create(away.join("1.jpg")).unwrap().set_modified(old).unwrap();
        let data = dir.join("data");
        let conn = db::open(&data.join(paths::DB_FILE)).unwrap();
        db::set_setting(&conn, "look_board", &serde_json::json!({ "light": { "bg": "cork" } })).unwrap();
        let last = serde_json::json!({ "picture": backgrounds.join("1.jpg").to_string_lossy() });
        db::set_setting(&conn, "look_last_picture", &last).unwrap();
        std::fs::rename(&away, &gone).unwrap();
        look::forget_missing_picture(&conn, &backgrounds).unwrap();
        purge_at_start(&data, &conn, false).unwrap();
        assert_eq!(db::get_setting(&conn, "look_last_picture"), Some(last.clone()), "kept while unreachable");
        std::fs::rename(&gone, &away).unwrap();
        look::forget_missing_picture(&conn, &backgrounds).unwrap();
        purge_at_start(&data, &conn, false).unwrap();
        assert_eq!(db::get_setting(&conn, "look_last_picture"), Some(last));
        assert!(away.join("1.jpg").is_file(), "never deleted");
        drop(conn);
        let _ = std::fs::remove_dir(&backgrounds);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A look setting that can't be read (not JSON): the background pictures all stay (which ones
    /// it names isn't known), the notes' unused pictures still go, and so it is at every start.
    /// A damaged last picture is forgotten at start, so it never stops the clean-up for good.
    #[test]
    fn a_damaged_look_setting_keeps_every_background() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-bad-{}", crate::db::test_tag()));
        let (backgrounds, pictures) = (dir.join("backgrounds"), dir.join("pictures"));
        std::fs::create_dir_all(&backgrounds).unwrap();
        std::fs::create_dir_all(&pictures).unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 24 * 3600);
        let make = |p: std::path::PathBuf| std::fs::File::create(p).unwrap().set_modified(old).unwrap();
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        for key in ["look_styles", "look_last_picture"] {
            make(backgrounds.join("2.jpg"));
            make(pictures.join("nobodys.png"));
            conn.execute("INSERT INTO settings (key, value) VALUES (?1, '[{oops') ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key]).unwrap();
            purge_at_start(&dir, &conn, false).unwrap();
            assert!(backgrounds.join("2.jpg").is_file(), "{key}: the backgrounds stay");
            assert!(!pictures.join("nobodys.png").is_file(), "{key}: the rest is cleaned up");
            conn.execute("DELETE FROM settings WHERE key = ?1", [key]).unwrap();
        }
        // At start: your damaged last picture goes first, then the clean-up runs whole.
        conn.execute("INSERT INTO settings (key, value) VALUES ('look_last_picture', 'oops')", []).unwrap();
        look::forget_missing_picture(&conn, &backgrounds).unwrap();
        purge_at_start(&dir, &conn, false).unwrap();
        assert!(!backgrounds.join("2.jpg").is_file());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_note_saved_as_a_picture_gets_a_name_windows_takes() {
        assert_eq!(file_stem_for("Trip to Lyon: plan"), "Trip to Lyon  plan");
        for (title, file) in [("Con", "Con_"), ("nul", "nul_"), ("AUX", "AUX_"), ("Com1", "Com1_"), ("lpt9", "lpt9_"), ("Prn", "Prn_")] {
            assert_eq!(file_stem_for(title), file);
        }
        assert_eq!(file_stem_for("Console"), "Console");
        assert_eq!(file_stem_for("COM10"), "COM10");
        assert_eq!(file_stem_for("COM¹"), "COM¹_");
        assert_eq!(file_stem_for("lpt³"), "lpt³_");
        assert_eq!(file_stem_for("COM⁴"), "COM⁴");
        assert_eq!(file_stem_for("???"), "note");
        assert_eq!(file_stem_for(""), "note");
        assert_eq!(file_stem_for(&"é".repeat(500)).chars().count(), 80);
        assert!(!file_stem_for(&format!("{} x", "a".repeat(79))).ends_with(' '));
    }

    /// What is asked of the board before it listens is kept, in order, and handed over once;
    /// after that, sent at once.
    #[test]
    fn the_board_gets_what_was_asked_before_it_listened_in_order() {
        let mut page = (false, Vec::new());
        assert_eq!(keep_for_page(&mut page, "focus-item", serde_json::json!(3)), None);
        assert_eq!(keep_for_page(&mut page, "later-item", serde_json::json!(3)), None);
        let kept = take_for_page(&mut page);
        assert_eq!(kept, vec![("focus-item".to_string(), serde_json::json!(3)), ("later-item".to_string(), serde_json::json!(3))]);
        assert!(take_for_page(&mut page).is_empty(), "handed over once");
        assert_eq!(keep_for_page(&mut page, "open-lookback", serde_json::json!(null)), Some(serde_json::json!(null)), "sent now");
        assert!(page.1.is_empty());
    }

    /// A shortcut another app holds is said once, not at every look; one taken again later is
    /// said again.
    #[test]
    fn a_taken_shortcut_is_said_once() {
        let now = vec![("toggle".to_string(), "Ctrl+Alt+D".to_string())];
        assert_eq!(newly_taken(&[], &now), vec![serde_json::json!({ "which": "toggle", "keys": "Ctrl+Alt+D" })]);
        assert!(newly_taken(&["toggle".into()], &now).is_empty(), "already said");
        let both = vec![("toggle".to_string(), "Ctrl+Alt+D".to_string()), ("dump".to_string(), "Alt+Q".to_string())];
        assert_eq!(newly_taken(&["toggle".into()], &both), vec![serde_json::json!({ "which": "dump", "keys": "Alt+Q" })]);
        assert!(newly_taken(&["toggle".into()], &[]).is_empty());
    }

    #[test]
    fn a_second_start_while_starting_waits_until_started() {
        // (EARLY: this test alone touches it.)
        assert_eq!(early_second_start(vec!["Dobo.exe".into(), "ztodo://ring?item=1&a=done".into()]), None, "kept");
        assert_eq!(early_second_start(vec!["Dobo.exe".into()]), None);
        let waiting = EARLY.lock().unwrap().take().unwrap();
        assert_eq!(waiting.len(), 2);
        assert_eq!(waiting[0][1], "ztodo://ring?item=1&a=done", "in order");
        // Started: done at once from then on.
        assert_eq!(early_second_start(vec!["Dobo.exe".into()]), Some(vec!["Dobo.exe".to_string()]));
    }

    /// Every command is in build.rs's list (its permission exists), the board may call each one,
    /// and the quick dump bar only its own few.
    #[test]
    fn each_window_may_call_only_its_commands() {
        let names = |src: &str, start: &str, end: char| -> Vec<String> {
            let a = src.find(start).unwrap() + start.len();
            let b = a + src[a..].find(end).unwrap();
            src[a..b].split(',').map(|x| x.trim().trim_matches('"').rsplit("::").next().unwrap().to_string()).filter(|x| !x.is_empty()).collect()
        };
        let lib = include_str!("lib.rs");
        let mut handled = names(lib, &["tauri::generate_handler", "!["].concat(), ']');
        let mut listed = names(include_str!("../build.rs"), "const COMMANDS: &[&str] = &[", ']');
        handled.sort();
        listed.sort();
        assert_eq!(handled, listed, "build.rs COMMANDS = generate_handler!");
        let allowed = |file: &str| -> Vec<String> {
            let v: serde_json::Value = serde_json::from_str(file).unwrap();
            v["permissions"].as_array().unwrap().iter().filter_map(|p| p.as_str()?.strip_prefix("allow-").map(|c| c.replace('-', "_"))).collect()
        };
        let main = allowed(include_str!("../capabilities/main.json"));
        // (A float's page's own: never the board's.)
        let float_only = ["wall_float_hello", "wall_float_set", "wall_float_drag", "wall_float_fit"];
        for c in &handled {
            assert_eq!(main.contains(c), !float_only.contains(&c.as_str()), "the board may call {c}, and only if it is the board's");
        }
        let dump = allowed(include_str!("../capabilities/dump.json"));
        assert_eq!(dump, ["language_now", "dark_mode_now", "dump_item", "save_picture", "fetch_preview", "set_item_link", "hide_dump"]);
        // A float on top (float.rs): what its page shows and its own window, nothing that writes
        // the notes; its windows only.
        let float_cap = include_str!("../capabilities/float.json");
        let floats = allowed(float_cap);
        assert_eq!(floats, ["language_now", "dark_mode_now", "own_folders", "wall_thumb", "wall_float_hello", "wall_float_set", "wall_float_close", "wall_float_drag", "wall_float_fit"]);
        // (It moves and sizes itself through float.rs, never the system's loops.)
        assert!(!float_cap.contains("core:window:"), "no window permission for a float's page");
        let v: serde_json::Value = serde_json::from_str(float_cap).unwrap();
        assert_eq!(v["windows"], serde_json::json!([format!("{}*", float::PREFIX)]));
        // Nothing broad: no core:default (trays, menus, images from any path, devtools).
        for file in [include_str!("../capabilities/main.json"), include_str!("../capabilities/dump.json"), float_cap] {
            assert!(!file.contains("core:default") && !file.contains(":default\""));
            // No system dialog from the page: the plugin's `open` would add what is picked to the
            // asset scope. The pickers are Dobo's own commands (pick_backup_folder, look.rs).
            assert!(!file.contains("\"dialog:"), "no dialog permission for the page");
        }
    }

    #[test]
    fn the_steady_clock_only_goes_forward() {
        let a = steady_ms();
        std::thread::sleep(std::time::Duration::from_millis(20));
        let b = steady_ms();
        assert!(b >= a + 15, "{a} then {b}");
    }

    #[test]
    fn the_window_is_saved_once_still_for_600_ms() {
        assert!(!still_for(1_000, 1_599, 600), "still moving");
        assert!(still_for(1_000, 1_600, 600));
        assert!(still_for(1_000, 90_000, 600));
        // A last move "in the future" (it can't be): seen as just now, never a wait of hours.
        assert!(!still_for(10_000, 1_000, 600));
        assert!(still_for(10_000, 10_600, 600));
    }

    #[test]
    fn the_fixed_in_app_keys_are_understood() {
        for (k, _) in IN_APP_KEYS.iter() {
            assert!(parse_keys(k).is_ok(), "{k}");
        }
        // Moving a line, and AZERTY's minus and underscore keys (Ctrl+6, Ctrl+8) for the size.
        for k in ["Ctrl+Up", "Ctrl+Down", "Ctrl+Shift+Down", "Ctrl+6", "Ctrl+8"] {
            assert!(in_app_key(k), "{k}");
        }
        // However the recorder writes them, undo, the size keys and Back / Forward are reserved.
        for k in ["Ctrl+Z", "Shift+Ctrl+Z", "Ctrl+Y", "Ctrl+=", "Ctrl+-", "Ctrl+0", "Ctrl+Num0", "Alt+Left", "Alt+Right"] {
            assert!(in_app_key(k), "{k}");
        }
        assert!(!in_app_key("Ctrl+Alt+Z"));
        assert!(!in_app_key("Alt+Up"));
        assert_eq!(parse_keys("Ctrl+Shift+S").unwrap(), parse_keys("Shift+Ctrl+S").unwrap());
        // What the Settings recorder sends for Ctrl+, must match the reserved one.
        assert_eq!(parse_keys("Ctrl+,").ok(), parse_keys("Ctrl+Comma").ok());
    }

    #[test]
    fn a_global_shortcut_on_an_in_app_key_goes_back_to_its_default() {
        assert!(in_app_key("Shift+Ctrl+S"));
        assert!(in_app_key("Ctrl+,"));
        assert!(!in_app_key(DEFAULT_TOGGLE));
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+Shift+S")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Alt+Q")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!(k.toggle, DEFAULT_TOGGLE);
        assert_eq!(k.dump, "Alt+Q");
        assert_eq!(db::get_setting(&conn, "shortcut_toggle"), Some(serde_json::json!(DEFAULT_TOGGLE)));
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!(moved[0]["which"], "toggle");
        assert_eq!(moved[0]["from"], "Ctrl+Shift+S");
    }

    /// Ctrl+Shift+A opens the Calendar inside the app (Calendar K2b): a global shortcut or the
    /// search shortcut saved on it earlier goes back to its default at the next start, said once.
    #[test]
    fn a_shortcut_on_the_calendars_key_moves_at_the_next_start() {
        assert!(in_app_key("Ctrl+Shift+A"));
        assert!(in_app_key("Shift+Ctrl+A"));
        assert!(!in_app_key("Ctrl+Alt+A"));
        assert_eq!(refused("Ctrl+Shift+A"), Some("in_app"));
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Ctrl+Shift+A")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Shift+Ctrl+A")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!((k.toggle.as_str(), k.dump.as_str()), (DEFAULT_TOGGLE, DEFAULT_DUMP));
        assert_eq!(db::get_setting(&conn, "shortcut_dump"), Some(serde_json::json!(DEFAULT_DUMP)));
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!(DEFAULT_SEARCH)));
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!((moved[0]["which"].as_str(), moved[0]["from"].as_str(), moved[0]["why"].as_str()), (Some("dump"), Some("Ctrl+Shift+A"), Some("in_app")));
        assert_eq!((moved[1]["which"].as_str(), moved[1]["why"].as_str()), (Some("search"), Some("in_app")));
        // Said in the words of what it does inside.
        assert!(matches!(IN_APP_KEYS.iter().find(|(k, _)| k == "Ctrl+Shift+A"), Some((_, InApp::Calendar))));
        // Another key with A stays as it is.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+Alt+A")).unwrap();
        assert_eq!(stored_keys(&conn).toggle, "Ctrl+Alt+A");
        assert!(db::get_setting(&conn, "shortcut_moved").is_none());
    }

    /// Ctrl+Shift+W turns a board over to its Wall inside the app (W5): a global shortcut or the
    /// search shortcut saved on it earlier goes back to its default at the next start, said once,
    /// in the words of what it does inside ("the wall").
    #[test]
    fn a_shortcut_on_the_walls_key_moves_at_the_next_start() {
        assert!(in_app_key("Ctrl+Shift+W"));
        assert!(in_app_key("Shift+Ctrl+W"));
        assert!(!in_app_key("Ctrl+W"));
        assert!(!in_app_key("Ctrl+Alt+W"));
        assert_eq!(refused("Ctrl+Shift+W"), Some("in_app"));
        assert!(matches!(IN_APP_KEYS.iter().find(|(k, _)| k == "Ctrl+Shift+W"), Some((_, InApp::Wall))));
        // Open or hide on it: back to its default; the search shortcut too (to a key no global
        // shortcut uses).
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Shift+Ctrl+W")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Alt+Q")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+Shift+W")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!((k.toggle.as_str(), k.dump.as_str()), (DEFAULT_TOGGLE, "Alt+Q"));
        assert_eq!(db::get_setting(&conn, "shortcut_toggle"), Some(serde_json::json!(DEFAULT_TOGGLE)));
        assert_eq!(db::get_setting(&conn, "shortcut_dump"), Some(serde_json::json!("Alt+Q")));
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!(DEFAULT_SEARCH)));
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!((moved[0]["which"].as_str(), moved[0]["from"].as_str(), moved[0]["to"].as_str(), moved[0]["why"].as_str()), (Some("toggle"), Some("Shift+Ctrl+W"), Some(DEFAULT_TOGGLE), Some("in_app")));
        assert_eq!((moved[1]["which"].as_str(), moved[1]["from"].as_str(), moved[1]["why"].as_str()), (Some("search"), Some("Ctrl+Shift+W"), Some("in_app")));
        assert_eq!(moved.as_array().map(Vec::len), Some(2));
        // Said once: the next start moves nothing more and says nothing new.
        db::set_setting(&conn, "shortcut_moved", &serde_json::Value::Null).unwrap();
        let again = stored_keys(&conn);
        assert_eq!(again.toggle, DEFAULT_TOGGLE);
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!(DEFAULT_SEARCH)));
        assert!(!db::get_setting(&conn, "shortcut_moved").is_some_and(|v| v.as_array().is_some_and(|a| !a.is_empty())));
        // Quick dump on it, with Open or hide on Quick dump's own default: Quick dump goes back to
        // its default, and the two never share a key.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Ctrl+Shift+W")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!(DEFAULT_DUMP)).unwrap();
        let k = stored_keys(&conn);
        assert_eq!((k.toggle.as_str(), k.dump.as_str()), (DEFAULT_TOGGLE, DEFAULT_DUMP));
        // Another key with W stays as it is, and nothing is said.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+Alt+W")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+Shift+F")).unwrap();
        assert_eq!(stored_keys(&conn).toggle, "Ctrl+Alt+W");
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!("Ctrl+Shift+F")));
        assert!(db::get_setting(&conn, "shortcut_moved").is_none());
        // Open or hide moved off the Wall's key onto its default, which pushes Quick dump onto its
        // own default, the search shortcut's key: search moves too (to a key neither uses), said
        // once, so the three never share a key (W5 fix round, audit L1).
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+Shift+W")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!(DEFAULT_TOGGLE)).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!(DEFAULT_DUMP)).unwrap();
        let k = stored_keys(&conn);
        assert_eq!((k.toggle.as_str(), k.dump.as_str()), (DEFAULT_TOGGLE, DEFAULT_DUMP));
        let search = db::get_setting(&conn, "shortcut_search").and_then(|v| v.as_str().map(String::from)).unwrap();
        assert_eq!(search, DEFAULT_SEARCH);
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        let whiches: Vec<_> = moved.as_array().unwrap().iter().map(|m| m["which"].as_str().unwrap().to_string()).collect();
        assert_eq!(whiches, ["toggle", "dump", "search"]);
        // (Each pushed one says by whom: Quick dump by Open or hide's default, search by Quick
        // dump's. Extra audit L3.)
        assert_eq!((moved[0]["why"].as_str(), moved[0].get("by")), (Some("in_app"), None));
        assert_eq!((moved[1]["from"].as_str(), moved[1]["why"].as_str(), moved[1]["by"].as_str()), (Some(DEFAULT_TOGGLE), Some("taken"), Some("toggle")));
        assert_eq!((moved[2]["from"].as_str(), moved[2]["to"].as_str(), moved[2]["why"].as_str(), moved[2]["by"].as_str()), (Some(DEFAULT_DUMP), Some(DEFAULT_SEARCH), Some("taken"), Some("dump")));
        // (Said once: the next start moves nothing more.)
        db::set_setting(&conn, "shortcut_moved", &serde_json::Value::Null).unwrap();
        let again = stored_keys(&conn);
        assert_eq!((again.toggle.as_str(), again.dump.as_str()), (DEFAULT_TOGGLE, DEFAULT_DUMP));
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!(DEFAULT_SEARCH)));
        assert!(!db::get_setting(&conn, "shortcut_moved").is_some_and(|v| v.as_array().is_some_and(|a| !a.is_empty())));
        // Search with nothing moved is left as it is, even on an unusual key.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+Shift+F")).unwrap();
        stored_keys(&conn);
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!("Ctrl+Shift+F")));
        // Ctrl+D copies on the Wall (W5 fix round, audit L7): kept for the app the same way, a
        // global shortcut saved on it moves at the next start, said once.
        assert!(in_app_key("Ctrl+D"));
        assert!(!in_app_key("Ctrl+Shift+D"));
        assert_eq!(refused("Ctrl+D"), Some("in_app"));
        assert!(matches!(IN_APP_KEYS.iter().find(|(k, _)| k == "Ctrl+D"), Some((_, InApp::Wall))));
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Ctrl+D")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!(k.dump, DEFAULT_DUMP);
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!((moved[0]["which"].as_str(), moved[0]["from"].as_str(), moved[0]["why"].as_str()), (Some("dump"), Some("Ctrl+D"), Some("in_app")));
    }

    #[test]
    fn a_shortcut_that_would_fire_while_typing_is_refused() {
        for k in ["Shift+A", "Shift+1", "A", "Shift+Space", "F5", "Shift+Left", "Shift+Enter", "Shift+Tab", "Pause"] {
            assert!(fires_while_typing(&parse_keys(k).unwrap()), "{k}");
        }
        // Shift with a key that never types is fine.
        for k in ["Ctrl+A", "Alt+Shift+A", "Super+D", "Ctrl+Shift+Space", DEFAULT_DUMP, "Shift+F5", "Shift+F12", "Shift+F24", "Shift+Pause", "Shift+ScrollLock"] {
            assert!(!fires_while_typing(&parse_keys(k).unwrap()), "{k}");
        }
        // One saved before that was refused goes back to its default, said once with why.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Shift+A")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!(k.toggle, DEFAULT_TOGGLE);
        assert_eq!(k.dump, DEFAULT_DUMP);
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!(moved[0]["why"], "typing");
        assert_eq!(moved[0]["from"], "Shift+A");
    }

    /// Windows' menu key (Shift+F10, the Menu key) is never a shortcut: one saved earlier goes back
    /// to its default, said once with why.
    #[test]
    fn windows_menu_key_is_never_a_shortcut() {
        assert!(menu_key(&parse_keys("Shift+F10").unwrap()));
        assert_eq!(refused("Shift+F10"), Some("menu"));
        // The Menu key itself isn't a key a shortcut can have (nor one the recorder writes).
        assert!(parse_keys("ContextMenu").is_err() && parse_keys("Ctrl+ContextMenu").is_err());
        for k in ["F10", "Ctrl+Shift+F10", "Alt+F10", "Shift+F11"] {
            assert!(!menu_key(&parse_keys(k).unwrap()), "{k}");
        }
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Shift+F10")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Shift+F10")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!(k.dump, DEFAULT_DUMP);
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!((moved[0]["which"].as_str(), moved[0]["why"].as_str()), (Some("dump"), Some("menu")));
        assert_eq!((moved[1]["which"].as_str(), moved[1]["why"].as_str()), (Some("search"), Some("menu")));
    }

    /// Search sent back to Ctrl+F at start while a global shortcut is on Ctrl+F: it goes to a
    /// key neither global shortcut uses, and says so.
    #[test]
    fn search_sent_back_never_lands_on_a_global_shortcut() {
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+F")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+0")).unwrap();
        stored_keys(&conn);
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!("Ctrl+Shift+F")));
        assert_eq!(db::get_setting(&conn, "shortcut_moved").unwrap()[0]["to"], "Ctrl+Shift+F");
        // Both taken: the next one.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+Shift+F")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!("Ctrl+F")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+Z")).unwrap();
        stored_keys(&conn);
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!("Ctrl+Alt+F")));
    }

    /// A 1.0 Shift+F-key shortcut stays as it is at the next start.
    #[test]
    fn a_shift_f_key_shortcut_is_kept() {
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Shift+F12")).unwrap();
        assert_eq!(stored_keys(&conn).toggle, "Shift+F12");
        assert!(db::get_setting(&conn, "shortcut_moved").is_none());
    }

    /// A search shortcut saved on a key Dobo now uses inside (Ctrl+0: the note size) goes back to
    /// Ctrl+F, said once like the others.
    #[test]
    fn a_search_shortcut_on_an_in_app_key_goes_back_to_its_default() {
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+0")).unwrap();
        let k = stored_keys(&conn);
        assert_eq!((k.toggle.as_str(), k.dump.as_str()), (DEFAULT_TOGGLE, DEFAULT_DUMP));
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!(DEFAULT_SEARCH)));
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!(moved[0]["which"], "search");
        assert_eq!(moved[0]["from"], "Ctrl+0");
        assert_eq!(moved[0]["to"], DEFAULT_SEARCH);
        // One that is fine stays.
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_search", &serde_json::json!("Ctrl+Shift+F")).unwrap();
        stored_keys(&conn);
        assert_eq!(db::get_setting(&conn, "shortcut_search"), Some(serde_json::json!("Ctrl+Shift+F")));
        assert!(db::get_setting(&conn, "shortcut_moved").is_none());
    }

    #[test]
    fn a_shortcut_sent_back_to_its_default_never_lands_on_the_other_one() {
        let conn = db::open(Path::new(":memory:")).unwrap();
        db::set_setting(&conn, "shortcut_toggle", &serde_json::json!("Ctrl+Shift+S")).unwrap();
        db::set_setting(&conn, "shortcut_dump", &serde_json::json!(DEFAULT_TOGGLE)).unwrap();
        let k = stored_keys(&conn);
        assert_eq!(k.toggle, DEFAULT_TOGGLE);
        assert_eq!(k.dump, DEFAULT_DUMP);
        let moved = db::get_setting(&conn, "shortcut_moved").unwrap();
        assert_eq!(moved[1]["which"], "dump");
    }

    #[test]
    fn the_first_start_makes_the_inbox_and_brings_in_nothing_by_itself() {
        let conn = db::open(Path::new(":memory:")).unwrap();
        first_setup(&conn).unwrap();
        assert!(db::get_setting(&conn, "first_run_done").is_some());
        assert_eq!(db::note_count(&conn), 1, "the Inbox only");
        assert_eq!(db::inbox_count(&conn), 0, "with nothing in it");
        // No import was made, nor recorded: the welcome asks first.
        assert!(db::get_setting(&conn, "sticky_imported").is_none());
        assert!(db::get_setting(&conn, "sticky_ids").is_none());
        // A second start changes nothing.
        first_setup(&conn).unwrap();
        assert_eq!(db::note_count(&conn), 1);
    }

    /// A file in `dir`, written `days` ago.
    fn old_file(dir: &Path, name: &str, days: u64) -> std::path::PathBuf {
        let p = dir.join(name);
        std::fs::write(&p, b"png").unwrap();
        let t = std::time::SystemTime::now() - std::time::Duration::from_secs(days * 24 * 3600);
        std::fs::File::options().write(true).open(&p).unwrap().set_modified(t).unwrap();
        p
    }

    /// A folder chosen for the pictures and files that already has your own (your user folder,
    /// with Windows' "Pictures": names ignore case): Dobo keeps its files in a "Dobo" folder of its
    /// own there, so the start's clean-up, a move there and back, and uninstalling with "Also
    /// delete my notes" never touch yours, old ones nothing names included, even named as Dobo
    /// names its own.
    #[test]
    fn your_own_files_in_the_folder_chosen_are_never_cleaned_up_moved_or_deleted() {
        let _one = filesplace::tests::ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("dobo-yours-{}", crate::db::test_tag()));
        let (data, home) = (dir.join("data"), dir.join("home"));
        std::fs::create_dir_all(data.join("pictures")).unwrap();
        let sha = "c".repeat(64);
        let yours: Vec<std::path::PathBuf> = [
            ("Pictures", "IMG_0001.jpg".to_string()),
            ("Pictures", "1700000000000-1.png".into()),
            ("Backgrounds", "1700000000000.jpg".into()),
            ("previews", "preview-0123456789abcdef.png".into()),
            ("page-pictures", format!("{sha}.png")),
        ]
        .into_iter()
        .map(|(folder, name)| {
            std::fs::create_dir_all(home.join(folder)).unwrap();
            old_file(&home.join(folder), &name, 30)
        })
        .collect();
        let untouched = || {
            for p in &yours {
                assert_eq!(std::fs::read(p).unwrap(), b"png", "{} untouched", p.display());
            }
        };
        let conn = std::sync::Mutex::new(db::open(&data.join(paths::DB_FILE)).unwrap());
        let ours = data.join("pictures").join("1700000000000-0.png");
        std::fs::write(&ours, b"ours").unwrap();
        let left = old_file(&data.join("pictures"), "1700000000000-9.png", 3);
        {
            let c = conn.lock().unwrap();
            let n = db::create_note(&c, "Hub", "work", "soft", "Sage").unwrap();
            db::add_picture(&c, n.id, None, &ours.to_string_lossy()).unwrap();
        }
        filesplace::init(&data, &conn.lock().unwrap());
        let no_stop = AtomicBool::new(false);
        let move_to = |to: Option<&Path>| {
            filesplace::plan(&data, to, |_| None).unwrap();
            filesplace::run(&data, &conn, &no_stop, &mut |_: &filesplace::Moving| {}).unwrap();
        };
        // There: in Dobo's own folder; yours untouched.
        move_to(Some(&home));
        let root = filesplace::root_in(&home);
        assert_eq!(filesplace::files_root(&data), root);
        assert_eq!(std::fs::read(root.join("pictures").join("1700000000000-0.png")).unwrap(), b"ours");
        untouched();
        // The start's clean-up: Dobo's unused old picture goes, none of yours.
        assert!(root.join("pictures").join("1700000000000-9.png").is_file() && !left.exists());
        purge_in(&data, &conn.lock().unwrap()).unwrap();
        assert!(!root.join("pictures").join("1700000000000-9.png").exists(), "Dobo's own unused picture cleaned up");
        assert!(root.join("pictures").join("1700000000000-0.png").is_file());
        untouched();
        // Back to the data folder: Dobo's folder there goes once emptied; yours stay.
        move_to(None);
        assert!(data.join("pictures").join("1700000000000-0.png").is_file());
        assert!(!root.exists() && home.is_dir());
        untouched();
        // There again, then uninstalling with "Also delete my notes" (install.rs: the roots read
        // from the notes, then Dobo's own removed in each).
        move_to(Some(&home));
        let roots = filesplace::chosen_roots(&data);
        assert_eq!(roots.roots.iter().map(|(r, _)| r).collect::<Vec<_>>(), vec![&root]);
        assert!(!roots.remove(), "nothing left there");
        assert!(!root.exists() && home.is_dir());
        untouched();
        filesplace::forget();
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_picture_still_in_use_is_never_cleaned_up_however_its_path_is_written() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-{}", crate::db::test_tag()));
        let pics = dir.join("pictures");
        std::fs::create_dir_all(&pics).unwrap();
        let kept = old_file(&pics, "1700000000000-0.png", 3);
        let upper = old_file(&pics, "1700000000000-1.png", 3);
        let gone = old_file(&pics, "1700000000000-2.png", 3);
        let recent = old_file(&pics, "1700000000000-3.png", 0);
        // The notes name them as another start of a portable copy wrote them (another letter
        // case, other slashes): the same files.
        let c = db::open(Path::new(":memory:")).unwrap();
        let n = db::create_note(&c, "Hub", "work", "soft", "Sage").unwrap();
        db::add_picture(&c, n.id, None, &kept.to_string_lossy().to_uppercase()).unwrap();
        db::add_picture(&c, n.id, None, &upper.to_string_lossy().replace('\\', "/")).unwrap();
        let (used, _) = used_files(&c).unwrap();
        let day_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600);
        let mut out = unused_files(&pics, &used, day_ago);
        out.sort();
        assert_eq!(out, vec![gone.clone()], "only the old one nothing uses goes");
        assert!(!out.contains(&recent));
        // Their thumbs (a folder of their own, never taken for a picture): the used ones kept,
        // however the notes write their picture's path.
        let made = pics.join(thumbs::DIR);
        std::fs::create_dir_all(&made).unwrap();
        let kept_thumb = old_file(&made, &thumbs::name_for("1700000000000-0.png", 1200, 900), 3);
        let upper_thumb = old_file(&made, &thumbs::name_for("1700000000000-1.png", 1200, 900), 3);
        let gone_thumb = old_file(&made, &thumbs::name_for("1700000000000-2.png", 1200, 900), 3);
        assert_eq!(unused_files(&pics, &used, day_ago), vec![gone.clone()]);
        let out = thumbs::unused(&made, &used, day_ago);
        assert_eq!(out, vec![gone_thumb]);
        assert!(!out.contains(&kept_thumb) && !out.contains(&upper_thumb));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A picture on a wall is in use while its row is live; one file both on a wall and in a
    /// note stays while either still has it (Put in a note, Taken out: the same file).
    #[test]
    fn the_clean_up_keeps_the_pictures_on_the_walls() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-wall-{}", crate::db::test_tag()));
        let pics = dir.join("pictures");
        std::fs::create_dir_all(&pics).unwrap();
        let shared = old_file(&pics, "1700000000000-0.png", 3);
        let only_wall = old_file(&pics, "1700000000000-1.png", 3);
        let off_wall = old_file(&pics, "1700000000000-2.png", 3);
        let c = db::open(&dir.join(paths::DB_FILE)).unwrap();
        let n = db::create_note(&c, "Hub", "work", "soft", "Sage").unwrap();
        let file = |p: &Path| wall::Imported { path: p.to_string_lossy().into_owned(), sha256: None, px: Some((10, 10)) };
        let in_note = db::add_picture(&c, n.id, None, &shared.to_string_lossy()).unwrap();
        let on_wall = wall::add_picture(&c, "main:work", 0.0, 0.0, &file(&shared)).unwrap();
        wall::add_picture(&c, "main:work", 0.0, 0.0, &file(&only_wall)).unwrap();
        let gone = wall::add_picture(&c, "main:work", 0.0, 0.0, &file(&off_wall)).unwrap();
        wall::write(&c, &[wall::WallPatch { id: Some(gone.id), gone: Some(true), ..Default::default() }], &[]).unwrap();
        let unused = |c: &Connection| {
            let (used, _) = used_files(c).unwrap();
            unused_files(&pics, &used, std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600))
        };
        assert_eq!(unused(&c), vec![off_wall.clone()], "a tombstoned row's file only");
        // The note's picture goes: still on the wall.
        db::delete_picture(&c, in_note.id).unwrap();
        assert!(!unused(&c).contains(&shared));
        // Back in the note, the wall's row gone: still in the note.
        db::add_picture(&c, n.id, None, &shared.to_string_lossy()).unwrap();
        wall::write(&c, &[wall::WallPatch { id: Some(on_wall.id), gone: Some(true), ..Default::default() }], &[]).unwrap();
        assert!(!unused(&c).contains(&shared));
        purge_in(&dir, &c).unwrap();
        assert!(shared.is_file() && only_wall.is_file() && !off_wall.is_file());
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The walls' commands read only Dobo's own pictures: a picture taken out of a note from
    /// elsewhere (a backup naming another computer) comes as a plain tile, never read; rungs are
    /// queued only for Dobo's own, below their own size; `wall_thumb` has none for another file or
    /// one gone (never an error: that would be "not just now"), refuses a size off the ladder, and
    /// answers a rung made already at once; `wall_moving` holds another file still.
    #[test]
    fn the_walls_commands_read_only_dobos_own_pictures() {
        let dir = std::env::temp_dir().join(format!("dobo-wall-cmds-{}", crate::db::test_tag()));
        let pictures = dir.join("pictures");
        std::fs::create_dir_all(pictures.join(thumbs::DIR)).unwrap();
        let png = |p: &Path, w: u32, h: u32| {
            image::RgbImage::from_pixel(w, h, image::Rgb([200, 10, 10])).save(p).unwrap();
            p.to_string_lossy().into_owned()
        };
        let big = png(&pictures.join("1-0.png"), 2000, 1000);
        let small = png(&pictures.join("2-0.png"), 300, 200);
        let outside = png(&dir.join("3-0.png"), 2000, 1000);
        // Taken out of a note.
        let own = unpin_file(big.clone(), Some(&pictures));
        assert_eq!((own.px, own.sha256.as_ref().map(String::len)), (Some((2000, 1000)), Some(64)));
        for path in [r"\\host\share\pictures\1-0.png".to_string(), outside.clone()] {
            let tile = unpin_file(path.clone(), Some(&pictures));
            assert_eq!((tile.path, tile.px, tile.sha256), (path, None, None), "never read");
        }
        assert_eq!(unpin_file(big.clone(), None).px, None, "no pictures folder: none read");
        // The first rungs.
        assert_eq!(rungs_wanted(&own, &pictures), vec![256, 1024]);
        assert_eq!(rungs_wanted(&wall::Imported::of_file(&small), &pictures), vec![256]);
        assert_eq!(rungs_wanted(&wall::Imported::of_file(&outside), &pictures), Vec::<u32>::new(), "not Dobo's own");
        assert_eq!(rungs_wanted(&wall::Imported { path: big.clone(), sha256: None, px: None }, &pictures), Vec::<u32>::new(), "no size");
        // A rung asked for.
        // Not Dobo's own, or gone: none for good (the tile), never an error ("not just now").
        assert_eq!(rung_in(&outside, 256, &pictures), Ok(Rung::Cannot));
        assert_eq!(rung_in(r"\\host\share\1-0.png", 256, &pictures), Ok(Rung::Cannot));
        assert_eq!(rung_in(&pictures.join("9-0.png").to_string_lossy(), 256, &pictures), Ok(Rung::Cannot), "gone");
        assert!(rung_in(&big, 300, &pictures).is_err(), "off the ladder");
        assert!(rung_in(&outside, 300, &pictures).is_err(), "off the ladder, whatever the file");
        assert_eq!(rung_in(&big, 512, &pictures), Ok(Rung::ToMake));
        let made = pictures.join(thumbs::DIR).join(thumbs::rung_name("1-0.png", 512));
        std::fs::write(&made, b"webp").unwrap();
        assert_eq!(rung_in(&big, 512, &pictures), Ok(Rung::Made(made.to_string_lossy().into_owned())), "made already: at once");
        // Whether one moves (W2b): a still one None, a moving one its size, never another file.
        assert_eq!(moving_in(&big, &pictures), Ok(None));
        let gif = pictures.join("4-0.gif");
        {
            let mut out = Vec::new();
            {
                let mut enc = image::codecs::gif::GifEncoder::new(&mut out);
                for c in [[200, 10, 10, 255], [10, 200, 10, 255]] {
                    enc.encode_frame(image::Frame::new(image::RgbaImage::from_pixel(8, 8, image::Rgba(c)))).unwrap();
                }
            }
            std::fs::write(&gif, out).unwrap();
        }
        let gif = gif.to_string_lossy().into_owned();
        assert_eq!(moving_in(&gif, &pictures), Ok(Some(std::fs::metadata(&gif).unwrap().len())));
        // Not Dobo's own or gone: still (None), never read, never an error.
        let gone = pictures.join("5-0.gif").to_string_lossy().into_owned();
        assert_eq!(moving_in(&outside, &pictures), Ok(None), "not Dobo's own: never read");
        assert_eq!(moving_in(r"\\host\share\pictures\4-0.gif", &pictures), Ok(None));
        assert_eq!(moving_in(&gone, &pictures), Ok(None), "not there");
        // A moving one removed from the folder: still from then on.
        let copy = pictures.join("6-0.gif");
        std::fs::copy(&gif, &copy).unwrap();
        let copy = copy.to_string_lossy().into_owned();
        assert!(matches!(moving_in(&copy, &pictures), Ok(Some(_))));
        std::fs::remove_file(&copy).unwrap();
        assert_eq!(moving_in(&copy, &pictures), Ok(None), "removed: still");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Notes put aside by Dobo 1.4 have no walls: no wall pictures, never "can't be read" (which
    /// would stop every clean-up while that file is there). Put aside by this one: their walls'
    /// pictures are kept. A wall list that can't be read: an error, nothing cleaned up.
    #[test]
    fn notes_put_aside_with_or_without_walls() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-aside-{}", crate::db::test_tag()));
        let pics = dir.join("pictures");
        std::fs::create_dir_all(&pics).unwrap();
        let aside_wall = old_file(&pics, "aside-wall.png", 3);
        let nobodys = old_file(&pics, "nobodys.png", 3);
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        {
            let old = db::open(&dir.join("broken-2026-11-20.sqlite")).unwrap();
            old.execute_batch("DROP TABLE wall_items; DROP TABLE wall_links;").unwrap();
        }
        {
            let new = db::open(&dir.join("broken-2026-11-21.sqlite")).unwrap();
            let file = wall::Imported { path: aside_wall.to_string_lossy().into_owned(), sha256: None, px: None };
            wall::add_picture(&new, "main:personal", 0.0, 0.0, &file).unwrap();
        }
        purge_in(&dir, &conn).unwrap();
        assert!(aside_wall.is_file(), "kept for the notes put aside");
        assert!(!nobodys.is_file(), "the rest is cleaned up");
        // One whose wall can't be read as Dobo makes it: nothing goes while it is there.
        let other = old_file(&pics, "other.png", 3);
        {
            let odd = db::open(&dir.join("broken-2026-11-22.sqlite")).unwrap();
            odd.execute_batch("DROP TABLE wall_items; CREATE TABLE wall_items (id TEXT PRIMARY KEY);").unwrap();
        }
        assert!(purge_in(&dir, &conn).is_err());
        assert!(other.is_file());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The clean-up never runs on a read that failed: it would take it for "nothing is used".
    #[test]
    fn nothing_counts_as_unused_when_the_notes_cant_be_read() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let n = db::create_note(&c, "Hub", "work", "soft", "Sage").unwrap();
        db::add_picture(&c, n.id, None, "C:/d/pictures/1-0.png").unwrap();
        assert!(used_files(&c).unwrap().0.contains("1-0.png"));
        // A look that isn't JSON any more (a damaged row): its background is unknown (the
        // backgrounds are then left alone), the notes' pictures still known.
        c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('look_board', '{not json')", []).unwrap();
        let (used, known) = used_files(&c).unwrap();
        assert!(!known && used.contains("1-0.png"));
        c.execute("DELETE FROM settings WHERE key = 'look_board'", []).unwrap();
        // A table that can't be read (here: gone).
        c.execute_batch("PRAGMA foreign_keys = OFF; DROP TABLE pictures;").unwrap();
        assert!(used_files(&c).is_err());
    }

    fn line(note_id: i64, text: &str) -> db::NewItem<'_> {
        db::NewItem { note_id, kind: "task", text, due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }
    }

    fn archived(n: &Note, on: bool) -> Note {
        Note { archived: on, ..n.clone() }
    }

    #[test]
    fn a_space_never_stays_without_its_inbox() {
        let c = db::open(Path::new(":memory:")).unwrap();
        // An Inbox archived before 1.0 (the lower id: then, any note called "Inbox" was one) and
        // today's.
        let old = db::create_note(&c, "Inbox", "work", "soft", "Butter").unwrap();
        db::update_note(&c, &archived(&old, true)).unwrap();
        let today = db::create_note(&c, "Inbox", "work", "soft", "Butter").unwrap();
        db::create_item(&c, line(today.id, "Waiting")).unwrap();
        assert_eq!(ensure_inbox(&c, "work").unwrap(), today.id);
        // Put back: the old one is the Inbox again, today's a plain card that can be archived.
        let back = save_note(&c, &archived(&old, false)).unwrap().0;
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(old.id));
        db::create_item(&c, line(old.id, "Dumped meanwhile")).unwrap();
        save_note(&c, &archived(&today, true)).unwrap();
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(old.id));
        // The restore taken back: the space gets a new Inbox at once, and only one.
        save_note(&c, &archived(&back, true)).unwrap();
        let made = db::inbox_of(&c, "work").unwrap().expect("the space keeps an Inbox");
        assert!(made != old.id && made != today.id);
        assert_eq!(ensure_inbox(&c, "work").unwrap(), made);
        let live: i64 = c.query_row("SELECT COUNT(*) FROM notes WHERE title = 'Inbox' AND space = 'work' AND archived = 0", [], |r| r.get(0)).unwrap();
        assert_eq!(live, 1);
        // Nothing lost: both archived notes keep their lines; a dump lands in the new Inbox.
        assert_eq!(db::item_ids_of_note(&c, old.id).len(), 1);
        assert_eq!(db::item_ids_of_note(&c, today.id).len(), 1);
        assert_eq!(db::inbox_count(&c), 0);
        db::create_item(&c, line(ensure_inbox(&c, "work").unwrap(), "New")).unwrap();
        assert_eq!(db::inbox_count(&c), 1);
    }

    #[test]
    fn the_next_note_called_inbox_takes_the_place_of_one_that_goes() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let first = db::create_note(&c, "Inbox", "personal", "soft", "Butter").unwrap();
        let second = db::create_note(&c, "Inbox", "personal", "soft", "Butter").unwrap();
        db::create_item(&c, line(second.id, "Here")).unwrap();
        // Renamed by an undo: the second one is promoted, nothing new is made.
        save_note(&c, &Note { title: "Trip".into(), ..first.clone() }).unwrap();
        assert_eq!(db::inbox_of(&c, "personal").unwrap(), Some(second.id));
        assert_eq!(db::note_count(&c), 2);
        assert_eq!(db::inbox_count(&c), 1);
        // Moved to the other space: Personal gets a new one, Work had none and still has none.
        let moved = save_note(&c, &Note { space: "work".into(), ..second.clone() }).unwrap().0;
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(moved.id));
        let made = db::inbox_of(&c, "personal").unwrap().expect("Personal keeps an Inbox");
        assert!(made != first.id && made != second.id);
        // A space that never had one isn't given one by a change elsewhere.
        let c = db::open(Path::new(":memory:")).unwrap();
        let w = db::create_note(&c, "Hub", "work", "soft", "Sage").unwrap();
        save_note(&c, &archived(&w, true)).unwrap();
        assert!(db::inbox_spaces(&c).unwrap().is_empty());
    }

    /// The Inbox is shown off any board when the notes are read (the board's `noteBoard`), never by
    /// changing its board: a note that stands in for a missing Inbox keeps its board, and is on
    /// it again once the Inbox is back (audit 1.3.0, data #4).
    #[test]
    fn a_note_standing_in_for_the_inbox_keeps_its_board() {
        let mut c = db::open(Path::new(":memory:")).unwrap();
        let site = places::create(&c, "work", "board", None, "Website", None).unwrap();
        let plain = new_note(&c, "Hub", "work", "soft", "Sage", Where::Board(Some(site.id))).unwrap();
        assert_eq!(plain.board_id, Some(site.id));
        let inbox = new_note(&c, "Inbox", "work", "soft", "Butter", Where::Board(Some(site.id))).unwrap();
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(inbox.id));
        assert_eq!(inbox.board_id, Some(site.id), "its board kept: shown off it by the board");
        let second = new_note(&c, "Inbox", "work", "soft", "Butter", Where::Board(Some(site.id))).unwrap();
        assert_eq!(second.board_id, Some(site.id));
        // The Inbox goes (a Redo of its delete): the second one stands in, on its board still.
        let kept = vec![db::get_note(&c, inbox.id).unwrap()];
        remove_note(&c, inbox.id, false, things::Look::at(db::now_ms())).unwrap();
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(second.id));
        assert_eq!(db::get_note(&c, second.id).unwrap().board_id, Some(site.id));
        // Undo brings the Inbox back: the second one is a plain note again, on Website.
        db::restore(&mut c, &kept, &[], &[]).unwrap();
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(inbox.id));
        assert_eq!(db::get_note(&c, second.id).unwrap().board_id, Some(site.id));
        // The Inbox itself still never goes on a board by a move.
        assert!(places::set_note_board(&c, inbox.id, Some(site.id)).is_err());
    }

    #[test]
    fn a_stand_in_inbox_goes_only_while_empty() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let hub = db::create_note(&c, "Hub", "personal", "soft", "Sage").unwrap();
        let stand = ensure_inbox(&c, "personal").unwrap();
        assert!(!drop_stand_in(&c, hub.id).unwrap(), "not an Inbox");
        db::create_item(&c, line(stand, "Dumped meanwhile")).unwrap();
        assert!(!drop_stand_in(&c, stand).unwrap(), "holds a line");
        let c = db::open(Path::new(":memory:")).unwrap();
        let stand = ensure_inbox(&c, "personal").unwrap();
        assert!(drop_stand_in(&c, stand).unwrap());
        assert!(db::inbox_spaces(&c).unwrap().is_empty());
        assert!(!drop_stand_in(&c, stand).unwrap(), "already gone");
    }

    #[test]
    fn deleting_or_restoring_keeps_each_space_its_inbox() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let inbox = db::create_note(&c, "Inbox", "work", "soft", "Butter").unwrap();
        db::create_item(&c, line(inbox.id, "Waiting")).unwrap();
        let waiting = db::load_all(&c).unwrap().items;
        db::create_note(&c, "Hub", "work", "soft", "Sage").unwrap();
        assert_eq!(remove_note(&c, inbox.id, false, things::Look::at(db::now_ms())).unwrap().0.len(), 1);
        let made = db::inbox_of(&c, "work").unwrap().unwrap();
        assert_ne!(made, inbox.id);
        // Restored over the one made meanwhile: the lower id is the Inbox again, one live Inbox
        // each for the strip (the other is a plain card); its line back with it.
        put_back(&c, std::slice::from_ref(&inbox), &waiting, &[]).unwrap();
        assert_eq!(db::item_ids_of_note(&c, inbox.id).len(), 1);
        assert_eq!(db::note_count(&c), 3);
        assert_eq!(db::inbox_of(&c, "work").unwrap(), Some(inbox.id));
        assert_eq!(db::inbox_spaces(&c).unwrap(), vec!["work".to_string()]);
    }

    // ---- Writing on notes (step B) ----

    fn written(c: &Connection, title: &str, words: &str) -> Note {
        let n = db::create_note(c, title, "work", "soft", "Butter").unwrap();
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "p" }, "content": [{ "type": "text", "text": words }] }] });
        assert!(matches!(pages::save(c, n.id, 0, &doc.to_string(), 1).unwrap(), pages::SaveAnswer::Saved { .. }));
        n
    }

    /// Removing a note never removes its writing: deleted, a written note goes to the Trash; for
    /// good, its page is marked gone and Undo brings it back; a note without writing (or whose
    /// page holds nothing) goes as before, its page with it.
    #[test]
    fn deleting_a_written_note_sends_it_to_the_trash_and_for_good_keeps_it_for_undo() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let look = things::Look::at(db::now_ms());
        let w = written(&c, "Trip", "Dune notes");
        let (_, trashed) = remove_note(&c, w.id, false, look).unwrap();
        assert!(trashed);
        assert!(db::get_note(&c, w.id).unwrap().archived);
        assert!(pages::read(&c, w.id).unwrap().is_some());
        // From the Trash (Empty the Trash): for good, the page only marked.
        let before = db::get_note(&c, w.id).unwrap();
        let (_, trashed) = remove_note(&c, w.id, true, look).unwrap();
        assert!(!trashed);
        assert!(db::get_note(&c, w.id).is_err());
        assert!(pages::read(&c, w.id).unwrap().is_none());
        // Undo: back with its writing, in one transaction.
        put_back(&c, &[before], &[], &[]).unwrap();
        assert!(pages::read(&c, w.id).unwrap().unwrap().doc.contains("Dune notes"));
        // A plain note goes as before.
        let plain = db::create_note(&c, "Plain", "work", "soft", "Butter").unwrap();
        assert!(!remove_note(&c, plain.id, false, look).unwrap().1);
        assert!(db::get_note(&c, plain.id).is_err());
        // A page emptied: dropped with its note, never back as an empty note.
        let e = written(&c, "Emptied", "x");
        let empty = serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "p" } }] });
        pages::save(&c, e.id, 1, &empty.to_string(), 2).unwrap();
        assert!(!remove_note(&c, e.id, false, look).unwrap().1);
        assert_eq!(c.query_row("SELECT COUNT(*) FROM pages p JOIN things t ON t.address = p.address WHERE t.note_id = ?1", [e.id], |r| r.get::<_, i64>(0)).unwrap(), 0);
        // A rename reaches the page's copies.
        let r = written(&c, "Old name", "y");
        save_note(&c, &Note { title: "New name".into(), ..db::get_note(&c, r.id).unwrap() }).unwrap();
        assert_eq!(c.query_row("SELECT p.last_name FROM pages p JOIN things t ON t.address = p.address WHERE t.note_id = ?1", [r.id], |r| r.get::<_, String>(0)).unwrap(), "New name");
    }

    /// The pages' pictures, files and bookmark pictures no page names go (a day old); those of
    /// pages in the Trash, gone ones (Undo may bring them back) and notes put aside stay, a file
    /// put aside before pages counts as naming none, and nothing goes when a page can't be read.
    #[test]
    fn the_clean_up_keeps_the_pages_pictures_still_named_somewhere() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-pages-{}", crate::db::test_tag()));
        let folder = dir.join(pages::PICTURES);
        std::fs::create_dir_all(folder.join(thumbs::DIR)).unwrap();
        let name = |c: char, ext: &str| format!("{}.{ext}", c.to_string().repeat(64));
        let (trashed, gone, aside, bookmark, nobodys) = (name('a', "png"), name('b', "pdf"), name('c', "jpg"), name('d', "jpg"), name('e', "png"));
        for n in [&trashed, &gone, &aside, &bookmark, &nobodys] {
            old_file(&folder, n, 3);
        }
        old_file(&folder.join(thumbs::DIR), &thumbs::name_for(&nobodys, 10, 10), 3);
        old_file(&folder.join(thumbs::DIR), &thumbs::name_for(&trashed, 10, 10), 3);
        let fresh = name('f', "png");
        std::fs::write(folder.join(&fresh), b"new").unwrap();
        let page_with = |c: &Connection, title: &str, block: serde_json::Value| {
            let n = db::create_note(c, title, "work", "soft", "Butter").unwrap();
            let doc = serde_json::json!({ "format": 1, "type": "doc", "content": [block] });
            pages::save(c, n.id, 0, &doc.to_string(), 1).unwrap();
            n
        };
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        let look = things::Look::at(db::now_ms());
        let t = page_with(&conn, "T", serde_json::json!({ "type": "picture", "attrs": { "id": "p", "pic": trashed } }));
        remove_note(&conn, t.id, false, look).unwrap();
        let g = page_with(&conn, "G", serde_json::json!({ "type": "file", "attrs": { "id": "f", "file": gone, "name": "Plan.pdf" } }));
        remove_note(&conn, g.id, true, look).unwrap();
        page_with(&conn, "B", serde_json::json!({ "type": "bookmark", "attrs": { "id": "b", "href": "https://x.org", "pic": bookmark } }));
        // A file put aside names its own; one from before pages names none, never an error.
        {
            let a = db::open(&dir.join("broken-2026-12-01.sqlite")).unwrap();
            page_with(&a, "A", serde_json::json!({ "type": "picture", "attrs": { "id": "p", "pic": aside } }));
        }
        {
            let pre = Connection::open(dir.join("broken-2026-11-01.sqlite")).unwrap();
            pre.execute_batch("CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT); CREATE TABLE pictures (id INTEGER PRIMARY KEY, note_id INTEGER, path TEXT); CREATE TABLE items (id INTEGER PRIMARY KEY, link TEXT); CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);").unwrap();
        }
        purge_at_start(&dir, &conn, false).unwrap();
        let left = |n: &str| folder.join(n).is_file();
        assert!(left(&trashed) && left(&gone) && left(&aside) && left(&bookmark), "all still named");
        assert!(!left(&nobodys), "the unused one goes");
        assert!(left(&fresh), "not a day old");
        assert!(!folder.join(thumbs::DIR).join(thumbs::name_for(&nobodys, 10, 10)).is_file());
        assert!(folder.join(thumbs::DIR).join(thumbs::name_for(&trashed, 10, 10)).is_file());
        // The pages can't be read: nothing goes.
        old_file(&folder, &nobodys, 3);
        conn.execute_batch("DROP TABLE page_files; CREATE TABLE page_files (address)").unwrap();
        assert!(purge_in(&dir, &conn).is_err());
        assert!(left(&nobodys) && left(&trashed));
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A step made before a backup was put back names ids that may be other things' there: refused,
    /// nothing changed; its Redo too.
    #[test]
    fn a_step_from_before_a_restore_changes_nothing() {
        let c = db::open(std::path::Path::new(":memory:")).unwrap();
        for s in ["work", "personal"] {
            ensure_inbox(&c, s).unwrap();
        }
        let look = things::Look { now: 1_800_000_000_000, run: 1, mono: 0 };
        let site = places::create(&c, "work", "board", None, "Website", None).unwrap().id;
        let n = db::create_note(&c, "Mine", "work", "soft", "Butter").unwrap().id;
        let on = |c: &Connection| db::get_note(c, n).unwrap().board_id;
        let moved = stamped(vault::set_home(&c, &[n], &vault::Home::Board { board: site }, look).unwrap(), 3);
        // (Through the page, as it sends it back.)
        let step: vault::Step = serde_json::from_value(serde_json::to_value(moved.done().unwrap().undo.as_ref().unwrap()).unwrap()).unwrap();
        assert_eq!(take_back(&c, &step, 4, look).unwrap().done().map(|_| ()), None);
        assert_eq!(on(&c), Some(site));
        let undone = stamped(take_back(&c, &step, 3, look).unwrap(), 3);
        assert_eq!(on(&c), None);
        assert!(take_back(&c, undone.done().unwrap().undo.as_ref().unwrap(), 5, look).unwrap().done().is_none());
        assert_eq!(on(&c), None);
        // A kind's change, the same.
        let made = kinds::write(&c, &[serde_json::from_value(serde_json::json!({ "do": "kind_make", "id": "a".repeat(32), "name": "Book", "symbol": "book", "sort": 0.0, "home": null })).unwrap()], look).unwrap();
        let step = stamped(made, 3).done().unwrap().undo.clone().unwrap();
        assert!(take_back(&c, &step, 4, look).unwrap().done().is_none());
        assert_eq!(kinds::kinds(&c).unwrap().len(), 1);
    }

    /// Audit D4: a page's picture stored long ago and let go now (its block cut) is kept a day from
    /// when it was let go, across a restart, so a paste brings it back; once that day is past it
    /// goes. Storing the same bytes again gives it a day from then too.
    /// Audit-b recheck R3: a page's save that began before a restore and reaches the notes after
    /// it (it waited for them while they were put back) is refused with what they hold now, never
    /// written into the notes put back; one that begins after it is saved.
    #[test]
    fn a_save_from_before_a_restore_is_never_written_into_the_notes_put_back() {
        let dir = std::env::temp_dir().join(format!("dobo-restore-door-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = std::sync::Mutex::new(db::open(&dir.join(paths::DB_FILE)).unwrap());
        let doc = |w: &str| serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "p" }, "content": [{ "type": "text", "text": w }] }] }).to_string();
        let n = db::create_note(&db.lock().unwrap(), "N", "work", "soft", "Butter").unwrap();
        // The notes as put back: the page at rev 1.
        assert!(save_page_in(&db, backup::restores(), n.id, 0, &doc("put back")).unwrap().saved_address().is_some());
        let began = backup::restores();
        backup::restored_now();
        let late = save_page_in(&db, began, n.id, 1, &doc("typed before the restore")).unwrap();
        match late {
            pages::SaveAnswer::Refused { why, saved, .. } => {
                assert_eq!(why, "stale");
                assert!(saved.is_some_and(|p| p.rev == 1 && p.doc.contains("put back")));
            }
            other => panic!("written into the notes put back: {other:?}"),
        }
        assert!(pages::read(&db.lock().unwrap(), n.id).unwrap().is_some_and(|p| p.doc.contains("put back")));
        // Begun after it: saved.
        assert!(save_page_in(&db, backup::restores(), n.id, 1, &doc("new")).unwrap().saved_address().is_some());
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_page_file_let_go_gets_its_day_from_then_not_from_when_it_was_stored() {
        let dir = std::env::temp_dir().join(format!("dobo-purge-letgo-{}", crate::db::test_tag()));
        let folder = dir.join(pages::PICTURES);
        std::fs::create_dir_all(&folder).unwrap();
        let name = |c: char| format!("{}.png", c.to_string().repeat(64));
        let (cut, dropped, again) = (name('a'), name('b'), name('c'));
        for n in [&cut, &dropped, &again] {
            old_file(&folder, n, 7);
        }
        let conn = db::open(&dir.join(paths::DB_FILE)).unwrap();
        let doc = |blocks: Vec<serde_json::Value>| serde_json::json!({ "format": 1, "type": "doc", "content": blocks }).to_string();
        let pic = |n: &str| serde_json::json!({ "type": "picture", "attrs": { "id": n[..4].to_string(), "pic": n } });
        let words = serde_json::json!({ "type": "paragraph", "attrs": { "id": "w" }, "content": [{ "type": "text", "text": "kept" }] });
        let n = db::create_note(&conn, "N", "work", "soft", "Butter").unwrap();
        pages::save(&conn, n.id, 0, &doc(vec![words.clone(), pic(&cut)]), db::now_ms()).unwrap();
        // Cut: the page saves without it. Restart (the clean-up at start): still there.
        pages::save(&conn, n.id, 1, &doc(vec![words.clone()]), db::now_ms()).unwrap();
        // A note holding nothing but a picture deleted (its page dropped): its picture too.
        let m = db::create_note(&conn, "M", "work", "soft", "Butter").unwrap();
        pages::save(&conn, m.id, 0, &doc(vec![pic(&dropped)]), db::now_ms()).unwrap();
        pages::drop_of_note(&conn, m.id).unwrap();
        purge_in(&dir, &conn).unwrap();
        assert!(folder.join(&cut).is_file(), "let go a moment ago: kept, though stored a week ago");
        assert!(folder.join(&dropped).is_file());
        assert!(!folder.join(&again).is_file(), "never named, a week old: goes");
        // Stored again (the same bytes as one a week old): its day counts from now.
        let mut bytes: &[u8] = b"png";
        let (_, stored, _) = store_from(&folder, &mut bytes, "png").unwrap();
        old_file(&folder, &stored, 7);
        let mut bytes: &[u8] = b"png";
        assert_eq!(store_from(&folder, &mut bytes, "png").unwrap().1, stored, "one file");
        purge_in(&dir, &conn).unwrap();
        assert!(folder.join(&stored).is_file(), "stored again a moment ago: kept");
        // A day after it was let go: it goes.
        conn.execute("UPDATE page_files_let_go SET at = at - 25 * 3600 * 1000", []).unwrap();
        purge_in(&dir, &conn).unwrap();
        assert!(!folder.join(&cut).is_file() && !folder.join(&dropped).is_file(), "past its day");
        assert_eq!(conn.query_row("SELECT COUNT(*) FROM page_files_let_go", [], |r| r.get::<_, i64>(0)).unwrap(), 0, "times past their day forgotten");
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Audit D13: the copies of pages' files opened go once old enough (their read-only copy too),
    /// at start as at an opening; younger ones stay.
    #[test]
    fn opened_copies_of_page_files_are_swept() {
        let base = std::env::temp_dir().join(format!("dobo-opened-{}", crate::db::test_tag())).join(OPENED_COPIES);
        let one = base.join("1-1");
        std::fs::create_dir_all(&one).unwrap();
        let copy = one.join("Plan.pdf");
        std::fs::write(&copy, b"%PDF").unwrap();
        let mut perm = std::fs::metadata(&copy).unwrap().permissions();
        perm.set_readonly(true);
        std::fs::set_permissions(&copy, perm).unwrap();
        sweep_opened_copies(&base, std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600));
        assert!(copy.is_file(), "opened a moment ago: stays");
        sweep_opened_copies(&base, std::time::SystemTime::now() + std::time::Duration::from_secs(60));
        assert!(!one.exists(), "old enough: gone, read-only copy and all");
        sweep_opened_copies(&base.join("none"), std::time::SystemTime::now());
        let _ = std::fs::remove_dir_all(base.parent().unwrap());
    }

    #[test]
    fn a_page_picture_is_kept_once_by_its_sha256_with_its_board_size_copy() {
        let dir = std::env::temp_dir().join(format!("dobo-pagepic-{}", crate::db::test_tag()));
        let mut png = vec![];
        image::RgbImage::from_pixel(2400, 1800, image::Rgb([200, 120, 40])).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        let a = store_picture(&dir, &png, "PNG").unwrap();
        let b = store_picture(&dir, &png, "png").unwrap();
        assert_eq!(a, b, "the same picture twice is one file");
        assert!(pages::stored_name(&a.name) && a.name.ends_with(".png"));
        assert_eq!((a.w, a.h, a.size, a.kind.as_str()), (Some(2400), Some(1800), png.len() as u64, "png"));
        use sha2::Digest;
        let hex: String = sha2::Sha256::digest(&png).iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(a.name, format!("{hex}.png"));
        assert_eq!(std::fs::read_dir(&dir).unwrap().filter(|e| e.as_ref().unwrap().path().is_file()).count(), 1, "no part left");
        assert_eq!(thumbs::existing(&dir.join(thumbs::DIR)).len(), 1, "its board-size copy");
        // Any file: copied by its bytes, its name kept apart.
        let src = dir.join("Plan final.PDF");
        std::fs::write(&src, b"%PDF-1.4 a plan").unwrap();
        let mut from = std::fs::File::open(&src).unwrap();
        let (_, name, size) = store_from(&dir, &mut from, "PDF").unwrap();
        assert!(name.ends_with(".pdf") && size == 15);
        assert_eq!(stored_ext("tar.gz"), "", "never a dot inside");
        assert_eq!(stored_ext(".Docx"), "docx");
        assert_eq!(safe_file_name("..\\..\\x:y.pdf", "n"), ".._.._x_y.pdf");
        assert_eq!(safe_file_name(" . ", "fallback"), "fallback");
        // (Audit before 1.7.0, D8: a long name keeps its ending, which says what opens it.)
        let long = "Annual report of the whole company, ".repeat(5);
        let cut = safe_file_name(&format!("{long}.pdf"), "n");
        assert!(cut.chars().count() <= NAME_MAX && cut.ends_with(".pdf") && cut.starts_with("Annual report"), "{cut}");
        assert_eq!(safe_file_name(&"é".repeat(200), "n"), "é".repeat(150));
        assert!(safe_file_name(&format!("{long}.exe"), "n").ends_with(".exe"), "what would run is still seen");
        assert_eq!(safe_file_name(&format!("a.{}", "b".repeat(300)), "n").chars().count(), NAME_MAX);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// What a page is told when a file or picture can't be had is in the language now, never
    /// Rust's English after the page's French (audit W12).
    #[test]
    fn a_pages_file_refusals_are_in_french_too() {
        i18n::set("fr");
        assert_eq!(page_file("../notes.sqlite").unwrap_err(), "Ce n’est pas un fichier de Dobo.");
        assert_eq!(page_picture_path("C:\\x.png".into(), false).unwrap_err(), "Ce n’est pas une image de Dobo.");
        // A folder where a file goes: Windows' own refusal, said in French around it.
        let dir = std::env::temp_dir().join(format!("dobo-w12-{}-{}", std::process::id(), db::now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("taken"), b"x").unwrap();
        let said = store_from(&dir.join("taken"), &mut &b"bytes"[..], "txt").unwrap_err();
        assert!(said.starts_with("Windows") || said.starts_with("Introuvable"), "{said}");
        i18n::set("en");
        assert_eq!(page_file("../notes.sqlite").unwrap_err(), "That isn’t one of Dobo’s files.");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Search's hits: live notes first, then the Archive's, then the Trash's; a gone page's never.
    #[test]
    fn writing_hits_come_live_first_then_archived_then_in_the_trash() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let look = things::Look::at(db::now_ms());
        let t = written(&c, "In the Trash", "w");
        remove_note(&c, t.id, false, look).unwrap();
        let a = written(&c, "Archived", "w");
        save_note(&c, &archived(&db::get_note(&c, a.id).unwrap(), true)).unwrap();
        let l = written(&c, "Live", "w");
        let g = written(&c, "Gone", "w");
        let addr = |id| things::of_note(&c, id).unwrap().unwrap().address;
        let found: Vec<search::Found> =
            [t.id, a.id, l.id, g.id].iter().map(|&id| search::Found { address: addr(id), block: "p".into(), snippet: "w".into(), marks: vec![[0, 1]] }).collect();
        remove_note(&c, g.id, true, look).unwrap();
        let hits = writing_hits(&c, found).unwrap();
        assert_eq!(hits.iter().map(|h| (h.note, h.away)).collect::<Vec<_>>(), [(l.id, ""), (a.id, "archive"), (t.id, "trash")]);
        // With its board in the Trash, then dropped for good (until the next start): shown nowhere.
        let board = places::create(&c, "work", "board", None, "Website", None).unwrap().id;
        places::set_note_board(&c, l.id, Some(board)).unwrap();
        let hits = |c: &Connection| {
            let f = search::Found { address: addr(l.id), block: "p".into(), snippet: "w".into(), marks: vec![] };
            writing_hits(c, vec![f]).unwrap().iter().map(|h| h.away).collect::<Vec<_>>()
        };
        vault::put_away_place(&c, board, things::TRASH, true, look).unwrap();
        assert_eq!(hits(&c), ["trash"]);
        vault::drop_away(&c, board, look).unwrap();
        assert!(hits(&c).is_empty());
    }

    /// The search follows a kind or a detail changed at once, not only at the next start: what is
    /// read on every thing of that kind, whether or not the change names its page. A value alone
    /// is its own page's.
    #[test]
    fn the_search_looks_again_when_a_kind_or_a_detail_changes() {
        use crate::calc::studio::{Studio, id, set, studio, undo, write};
        use serde_json::json;
        let Studio { c, website, .. } = studio();
        let done = |of: serde_json::Value| write(&c, json!([of])).done().cloned().unwrap();
        assert!(!search_compares(&set(&c, &website, "Project.Note", json!("Frank"))));
        let out = done(json!({ "do": "field_set", "id": id("Project.Note"), "gone": true }));
        assert!(search_compares(&out) && search_compares(&undo(&c, &out)));
        assert!(search_compares(&done(json!({ "do": "kind_set", "id": id("Project"), "gone": true }))));
        // (Nothing changed: nothing to read.)
        assert!(!search_compares(&done(json!({ "do": "kind_set", "id": id("Project"), "gone": true }))));
        assert!(search_compares(&vault::Changed { gone_pages: vec!["a".into()], ..Default::default() }));
    }

    /// Quitting waits for the page's answer, at most 600 ms, never forever.
    /// The first line on a board's page makes the board's own note with it, at home, in one
    /// transaction; the next ones go to that note.
    #[test]
    fn the_first_line_on_a_boards_page_makes_its_own_note() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let board = places::create(&c, "work", "board", None, "Website", None).unwrap();
        let line = |v: serde_json::Value| serde_json::from_value::<PlaceLine>(v).unwrap();
        let first = place_item_in(&c, board.id, &line(serde_json::json!({ "noteId": 0, "kind": "task", "text": "Call the printer", "dueAt": 5 }))).unwrap();
        let first = first.done().unwrap();
        let note = &first.made.as_ref().expect("made by this line").note;
        assert_eq!((first.item.note_id, first.item.due_at, note.board_id), (note.id, Some(5), Some(board.id)));
        let next = place_item_in(&c, board.id, &line(serde_json::json!({ "kind": "idea", "text": "One long screen" }))).unwrap();
        assert!(next.done().is_some_and(|n| n.made.is_none() && n.item.note_id == note.id));
        // A line that can't be made makes no note either.
        let other = places::create(&c, "work", "board", None, "Photos", None).unwrap();
        c.execute_batch("CREATE TEMP TRIGGER no_lines BEFORE INSERT ON main.items BEGIN SELECT RAISE(ABORT, 'full'); END").unwrap();
        assert!(place_item_in(&c, other.id, &line(serde_json::json!({ "kind": "task", "text": "x" }))).is_err());
        assert_eq!(c.query_row("SELECT COUNT(*) FROM notes WHERE title = 'Photos'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
        assert_eq!(place_item_in(&c, 999, &line(serde_json::json!({ "kind": "task", "text": "x" }))).unwrap().done().map(|_| ()), None);
    }

    /// A note made to wait in the Inbox is on no board and marked so, in one go.
    #[test]
    fn a_waiting_note_is_made_with_its_mark() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let n = new_note(&c, "Gift ideas", "work", "soft", "Butter", Where::Inbox).unwrap();
        assert_eq!(n.board_id, None);
        assert!(things::list(&c).unwrap().iter().any(|t| t.note_id == Some(n.id) && t.waiting));
        c.execute_batch("CREATE TEMP TRIGGER no_marks BEFORE INSERT ON main.things BEGIN SELECT RAISE(ABORT, 'full'); END").unwrap();
        assert!(new_note(&c, "Half made", "work", "soft", "Butter", Where::Inbox).is_err());
        assert_eq!(c.query_row("SELECT COUNT(*) FROM notes WHERE title = 'Half made'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    }

    /// A note that is a board too is never deleted alone (its board would be left without it).
    #[test]
    fn a_note_that_is_a_board_is_never_deleted_alone() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let board = places::create(&c, "work", "board", None, "Website", None).unwrap();
        let (note, _, _) = vault::own_note(&c, board.id).unwrap().unwrap();
        for for_good in [false, true] {
            assert!(remove_note(&c, note.id, for_good, things::Look::at(db::now_ms())).is_err());
        }
        assert!(!db::get_note(&c, note.id).unwrap().archived);
    }

    #[test]
    fn a_flush_waits_for_its_answer_and_no_longer_than_the_limit() {
        let id = 4_000_000_000;
        let answer = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(50));
            writing_flushed(id);
        });
        let t = std::time::Instant::now();
        assert!(wait_flushed(id, std::time::Duration::from_secs(120)));
        assert!(t.elapsed() < std::time::Duration::from_secs(60), "as it comes, never at the limit");
        answer.join().unwrap();
        let t = std::time::Instant::now();
        assert!(!wait_flushed(id + 1, std::time::Duration::from_millis(120)), "no answer");
        assert!(t.elapsed() >= std::time::Duration::from_millis(100));
        // The page's answers to "flush-writing" are listened for.
        assert!(include_str!("window.rs").contains("crate::flush_writing(app, false)"), "on hide, never waited for");
    }
}
