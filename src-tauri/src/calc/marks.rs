// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What changed, noted by temporary triggers: they live in this connection only, never in the
//! file, so an older Dobo never meets them. They note which rows; work.rs does the rest.

use rusqlite::{Connection, Result, params};

/// Made when the notes open, and again after a restore (both safe to repeat).
///
/// - No key on `calc_marks`, and no `OR IGNORE`: a statement's own conflict rule
///   (`UPDATE OR ABORT …`) replaces the one written in a trigger, and a second mark would then
///   make the person's own write fail. Doubles go when the marks are read.
/// - `INSERT OR REPLACE` (Undo, db.rs `restore_rows`) takes the old row out without running the
///   delete triggers (`recursive_triggers` is off): a BEFORE INSERT notes what the old row said,
///   where the new one may say something else (the note a line was on; a thing's note; a page's
///   kind). `details` and `detail_links` need none: what a replaced row named is its key, which is
///   the new row's too. Should a link's key ever become (field, src), they would.
/// - `WHEN` compares: `update_item` writes every column, a ring or a drag up the list changes none
///   of those read here.
/// - A field never changes kind (`fields.kind` is written once), so that isn't watched. A kind
///   taken out, or back, is each of its fields'.
/// - A detail whose options alone changed says what they were (`was`): where the calculations read
///   them alike (another unit), nothing is worked out again.
/// - `calc_runs` counts the times results were settled (`everything` looks at it).
pub const TRIGGERS: &str = "
CREATE TEMP TABLE IF NOT EXISTS calc_marks (what TEXT NOT NULL, field TEXT, note INTEGER, address TEXT, was TEXT);
CREATE TEMP TABLE IF NOT EXISTS calc_runs (n INTEGER NOT NULL);
INSERT INTO temp.calc_runs SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM temp.calc_runs);

CREATE TEMP TRIGGER IF NOT EXISTS calc_items_over BEFORE INSERT ON main.items BEGIN
  INSERT INTO calc_marks (what, note) SELECT 'lines', note_id FROM main.items WHERE id = NEW.id; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_items_in AFTER INSERT ON main.items BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('lines', NEW.note_id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_items_out AFTER DELETE ON main.items BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('lines', OLD.note_id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_items_up AFTER UPDATE OF note_id, kind, due_at, done_at, parent_id ON main.items
  WHEN (OLD.note_id, OLD.kind, OLD.due_at, OLD.done_at, OLD.parent_id) IS NOT (NEW.note_id, NEW.kind, NEW.due_at, NEW.done_at, NEW.parent_id) BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('lines', OLD.note_id), ('lines', NEW.note_id); END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_notes_in AFTER INSERT ON main.notes BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('row', NEW.id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_notes_out AFTER DELETE ON main.notes BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('row', OLD.id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_notes_up AFTER UPDATE OF title ON main.notes WHEN OLD.title IS NOT NEW.title BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('name', NEW.id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_notes_away AFTER UPDATE OF archived ON main.notes WHEN OLD.archived IS NOT NEW.archived BEGIN
  INSERT INTO calc_marks (what, note) VALUES ('row', NEW.id); END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_places_in AFTER INSERT ON main.places BEGIN
  INSERT INTO calc_marks (what, address) SELECT 'row', address FROM main.things WHERE place_id = NEW.id; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_places_out AFTER DELETE ON main.places BEGIN
  INSERT INTO calc_marks (what, address) SELECT 'row', address FROM main.things WHERE place_id = OLD.id; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_places_up AFTER UPDATE OF name ON main.places WHEN OLD.name IS NOT NEW.name BEGIN
  INSERT INTO calc_marks (what, address) SELECT 'name', address FROM main.things WHERE place_id = NEW.id; END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_things_over BEFORE INSERT ON main.things BEGIN
  INSERT INTO calc_marks (what, address) SELECT 'row', address FROM main.things WHERE address = NEW.address OR note_id = NEW.note_id OR place_id = NEW.place_id; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_things_in AFTER INSERT ON main.things BEGIN
  INSERT INTO calc_marks (what, address) VALUES ('row', NEW.address); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_things_out AFTER DELETE ON main.things BEGIN
  INSERT INTO calc_marks (what, address) VALUES ('row', OLD.address); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_things_up AFTER UPDATE OF address, note_id, place_id, away ON main.things
  WHEN (OLD.address, OLD.note_id, OLD.place_id, OLD.away) IS NOT (NEW.address, NEW.note_id, NEW.place_id, NEW.away) BEGIN
  INSERT INTO calc_marks (what, address) VALUES ('row', OLD.address), ('row', NEW.address); END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_pages_over BEFORE INSERT ON main.pages BEGIN
  INSERT INTO calc_marks (what, address) SELECT 'row', address FROM main.pages WHERE address = NEW.address AND kind IS NOT NULL; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_pages_in AFTER INSERT ON main.pages WHEN NEW.kind IS NOT NULL BEGIN
  INSERT INTO calc_marks (what, address) VALUES ('row', NEW.address); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_pages_out AFTER DELETE ON main.pages WHEN OLD.kind IS NOT NULL BEGIN
  INSERT INTO calc_marks (what, address) VALUES ('row', OLD.address); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_pages_up AFTER UPDATE OF kind ON main.pages WHEN OLD.kind IS NOT NEW.kind BEGIN
  INSERT INTO calc_marks (what, address) VALUES ('row', NEW.address); END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_details_in AFTER INSERT ON main.details BEGIN
  INSERT INTO calc_marks (what, field, address) VALUES ('value', NEW.field, NEW.address); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_details_out AFTER DELETE ON main.details BEGIN
  INSERT INTO calc_marks (what, field, address) VALUES ('value', OLD.field, OLD.address); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_details_up AFTER UPDATE ON main.details BEGIN
  INSERT INTO calc_marks (what, field, address) VALUES ('value', OLD.field, OLD.address), ('value', NEW.field, NEW.address); END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_links_in AFTER INSERT ON main.detail_links BEGIN
  INSERT INTO calc_marks (what, field, address) VALUES ('from', NEW.field, NEW.src), ('to', NEW.field, NEW.dst); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_links_out AFTER DELETE ON main.detail_links BEGIN
  INSERT INTO calc_marks (what, field, address) VALUES ('from', OLD.field, OLD.src), ('to', OLD.field, OLD.dst); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_links_up AFTER UPDATE ON main.detail_links BEGIN
  INSERT INTO calc_marks (what, field, address) VALUES ('from', OLD.field, OLD.src), ('to', OLD.field, OLD.dst), ('from', NEW.field, NEW.src), ('to', NEW.field, NEW.dst); END;

CREATE TEMP TRIGGER IF NOT EXISTS calc_fields_in AFTER INSERT ON main.fields BEGIN
  INSERT INTO calc_marks (what, field) VALUES ('field', NEW.id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_fields_out AFTER DELETE ON main.fields BEGIN
  INSERT INTO calc_marks (what, field) VALUES ('field', OLD.id); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_fields_up AFTER UPDATE OF type, options, gone_at ON main.fields
  WHEN (OLD.type, OLD.options, OLD.gone_at) IS NOT (NEW.type, NEW.options, NEW.gone_at) BEGIN
  INSERT INTO calc_marks (what, field, was) VALUES ('field', NEW.id, IIF((OLD.type, OLD.gone_at) IS (NEW.type, NEW.gone_at), OLD.options, NULL)); END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_kinds_in AFTER INSERT ON main.kinds BEGIN
  INSERT INTO calc_marks (what, field) SELECT 'field', id FROM main.fields WHERE kind = NEW.id; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_kinds_out AFTER DELETE ON main.kinds BEGIN
  INSERT INTO calc_marks (what, field) SELECT 'field', id FROM main.fields WHERE kind = OLD.id; END;
CREATE TEMP TRIGGER IF NOT EXISTS calc_kinds_up AFTER UPDATE OF gone_at ON main.kinds WHEN OLD.gone_at IS NOT NEW.gone_at BEGIN
  INSERT INTO calc_marks (what, field) SELECT 'field', id FROM main.fields WHERE kind = NEW.id; END;
";

pub struct Mark {
    pub what: String,
    pub field: Option<String>,
    pub address: Option<String>,
    /// The options a detail had, when nothing else of it changed.
    pub was: Option<String>,
}

pub fn watch(conn: &Connection) -> Result<()> {
    // (The marks in memory: a person's write never waits for the temporary folder's disk, nor
    // fails because it is full. Refused inside a transaction; then they go where they go.)
    if conn.query_row("SELECT NOT EXISTS(SELECT 1 FROM sqlite_temp_master)", [], |r| r.get(0))? {
        let _ = conn.execute_batch("PRAGMA temp_store = MEMORY");
    }
    conn.execute_batch(TRIGGERS)
}

/// Nothing is marked (asked first, so that settling nothing writes nothing: a write would wake
/// keeper.rs again, for ever).
pub fn none(conn: &Connection) -> Result<bool> {
    conn.prepare_cached("SELECT NOT EXISTS(SELECT 1 FROM temp.calc_marks)")?.query_row([], |r| r.get(0))
}

/// The marks, each once, taken out. A task's mark names its note: the note's address is looked up
/// now, when everything is in its place again. A note that has none (an ordinary to-do note: most
/// of them) is no row of any kind, and its marks end here.
pub fn take(conn: &Connection) -> Result<Vec<Mark>> {
    let marks = conn
        .prepare_cached(
            "SELECT DISTINCT m.what, m.field, COALESCE(m.address, t.address), m.was
             FROM temp.calc_marks m LEFT JOIN main.things t ON t.note_id = m.note
             WHERE m.note IS NULL OR t.address IS NOT NULL",
        )?
        .query_map([], |r| Ok(Mark { what: r.get(0)?, field: r.get(1)?, address: r.get(2)?, was: crate::kinds::words_at(r, 3)?.map(String::from) }))?
        .collect::<Result<Vec<_>>>()?;
    forget(conn, i64::MAX)?;
    Ok(marks)
}

/// The marks made up to `last` (`last`) are done with.
pub fn forget(conn: &Connection, last: i64) -> Result<()> {
    conn.prepare_cached("DELETE FROM temp.calc_marks WHERE rowid <= ?1")?.execute([last])?;
    Ok(())
}

pub fn last(conn: &Connection) -> Result<i64> {
    conn.query_row("SELECT COALESCE(MAX(rowid), 0) FROM temp.calc_marks", [], |r| r.get(0))
}

/// The day turned.
pub fn day(conn: &Connection) -> Result<()> {
    conn.execute("INSERT INTO temp.calc_marks (what) VALUES ('day')", []).map(|_| ())
}

/// How many times results were settled on this connection.
pub fn runs(conn: &Connection) -> Result<i64> {
    conn.query_row("SELECT n FROM temp.calc_runs", [], |r| r.get(0))
}

pub fn ran(conn: &Connection) -> Result<()> {
    conn.prepare_cached("UPDATE temp.calc_runs SET n = n + ?1")?.execute(params![1]).map(|_| ())
}
