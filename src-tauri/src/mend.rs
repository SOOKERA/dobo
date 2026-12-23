// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Values of a wrong type in the notes made right (audit before 1.7.0, D6): a word where a time
//! goes, nothing where a title does. SQLite keeps any value in any column, so such a file is sound
//! to it, and one cell is enough for the whole board not to be read, at that start and every
//! other. A damaged or foreign file, hardly ever Dobo's own; but nothing is worse than a board that
//! won't open. So each value is what Dobo would read there (a number said in words, the number), or
//! what a new row has, or none: the row, and every other value in it, stays.
//!
//! - **A backup** before it is put back (backup.rs `prepared`), where words that are no letters are
//!   made right too (`words_made_right`).
//! - **The notes themselves** at each start (`at_start`, from db.rs `migrate`: the tables the
//!   board can't do without, a quick look at types only), and whole, words too, should they not
//!   be readable all the same (`whole`, lib.rs `load_all`). It is one step, all of it or nothing
//!   (`repaired`), and never without a whole copy of them as they were beside them (`ASIDE`): one
//!   that can't be made (a full disk), and nothing in them is changed; the board then opens with
//!   what a copy of them made right in memory says (`in_memory`).
//! - **A page of a newer format** (`NEWER_PAGE`) is a newer Dobo's: whatever its row holds is left
//!   as it is.

use crate::db::{self, Result, err};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// The tables looked at when Dobo starts: small, and read before anything else.
const AT_START: [&str; 10] = ["notes", "items", "pictures", "settings", "done_log", "places", "things", "pages", "kinds", "fields"];
/// The others (the start reads them gently: `whole` when one can't be).
const LATER: [&str; 9] = ["page_files", "page_files_let_go", "wall_items", "wall_links", "wall_pinned", "page_links", "line_links", "details", "detail_links"];
/// A copy of the notes as they were, beside them ("<this>-<date>.sqlite", then "<this>-<date>-2").
const ASIDE: &str = "ztodo-before-mending";
/// The highest revision a page may be at (as ids: exactly what the page can count).
pub const REV_MAX: i64 = 1 << 52;

/// SQL: a page kept as a newer Dobo keeps them: nothing in it is known here, so nothing in it is odd.
pub const NEWER_PAGE: &str = "(typeof(format) = 'integer' AND format > 1)";
const _: () = assert!(crate::pages::FORMAT == 1, "NEWER_PAGE says the format this Dobo knows");

/// A column as Dobo makes it.
struct Column {
    name: String,
    /// "TEXT", "INTEGER" or "REAL".
    holds: String,
    /// It may hold nothing.
    none: bool,
    default: Option<String>,
}

/// Dobo's own tables, as this version makes them, each with its columns (a row's own number aside:
/// SQLite keeps those numbers itself).
fn tables() -> Result<&'static Vec<(&'static str, Vec<Column>)>> {
    static MADE: OnceLock<Vec<(&'static str, Vec<Column>)>> = OnceLock::new();
    if let Some(t) = MADE.get() {
        return Ok(t);
    }
    let conn = Connection::open_in_memory().map_err(err)?;
    db::tables(&conn)?;
    let mut all = vec![];
    for t in AT_START.into_iter().chain(LATER) {
        let columns = conn
            .prepare("SELECT name, upper(type), \"notnull\" = 0 AND pk = 0, dflt_value FROM pragma_table_info(?1) WHERE NOT (pk = 1 AND upper(type) = 'INTEGER')")
            .and_then(|mut st| st.query_map([t], |r| Ok(Column { name: r.get(0)?, holds: r.get(1)?, none: r.get(2)?, default: r.get(3)? }))?.collect::<rusqlite::Result<Vec<_>>>())
            .map_err(err)?;
        all.push((t, columns));
    }
    Ok(MADE.get_or_init(|| all))
}

/// Dobo's own words among the values, which any other makes meaningless: given back from what the
/// rest of the file says (backup.rs `codes_made_right`, which looks for this letter).
const CODES: [(&str, &str); 13] = [
    ("places", "space"),
    ("places", "kind"),
    ("notes", "space"),
    ("notes", "palette"),
    ("notes", "color"),
    ("notes", "paper"),
    ("items", "kind"),
    ("items", "alarm"),
    ("items", "ring_state"),
    ("things", "away"),
    ("pages", "kind"),
    ("things", "last_space"),
    ("pages", "last_space"),
];

/// SQL: the rows of `table` whose value in the column `c` is none Dobo keeps there.
fn odd(table: &str, c: &Column) -> String {
    let types = match c.holds.as_str() {
        "INTEGER" => "'integer'",
        "REAL" => "'real', 'integer'",
        _ => "'text'",
    };
    let none = if c.none { ", 'null'" } else { "" };
    let n = &c.name;
    let mut odd = format!("typeof({n}) NOT IN ({types}{none})");
    // (An order without end reaches the page as none, which it couldn't send back.)
    if n == "sort" && ["notes", "items", "pictures", "places"].contains(&table) {
        odd = format!("({odd} OR {n} IN (9e999, -9e999))");
    }
    if table == "pages" && (n == "rev" || n == "krev") {
        odd = format!("({odd} OR {n} NOT BETWEEN 0 AND {REV_MAX})");
    }
    if table == "pages" {
        odd = format!("({odd} AND NOT {NEWER_PAGE})");
    }
    odd
}

/// SQL: what such a value is made.
fn right(table: &str, c: &Column) -> String {
    let n = &c.name;
    if CODES.contains(&(table, n)) {
        return "char(65533)".into();
    }
    // (A line, a picture whose note can't be told: that of the ones made with it.)
    let of_note = |own: &str| {
        let near = |cmp: &str, order: &str| {
            format!("(SELECT o.note_id FROM {table} o WHERE o.id {cmp} {table}.id AND typeof(o.note_id) = 'integer' AND o.note_id IN (SELECT id FROM notes) ORDER BY o.id {order} LIMIT 1)")
        };
        format!("COALESCE({own}, {}, {}, (SELECT MIN(id) FROM notes))", near("<", "DESC"), near(">", "ASC"))
    };
    match (table, n.as_str()) {
        // (When something was put in the Trash, or let go: its days begin today, never long past.)
        ("things", "away_at") | ("page_files_let_go", "at") => return db::now_ms().to_string(),
        // (When a kind, a detail was taken out: there again, rather than gone with what it holds.)
        ("kinds" | "fields", "gone_at") => return "NULL".into(),
        _ => {}
    }
    let instead = match (table, n.as_str()) {
        ("items", "note_id") => of_note("(SELECT p.note_id FROM items p WHERE p.id = items.parent_id AND typeof(p.note_id) = 'integer' AND p.note_id IN (SELECT id FROM notes))"),
        ("pictures", "note_id") => of_note("(SELECT i.note_id FROM items i WHERE i.id = pictures.item_id AND typeof(i.note_id) = 'integer' AND i.note_id IN (SELECT id FROM notes))"),
        ("notes" | "items" | "pictures" | "places", "sort") => "id".into(),
        ("notes" | "items" | "pictures" | "places", "created_at") => {
            format!("COALESCE((SELECT o.created_at FROM {table} o WHERE o.id < {table}.id AND typeof(o.created_at) = 'integer' ORDER BY o.id DESC LIMIT 1), 0)")
        }
        ("wall_items" | "wall_links" | "kinds" | "fields", "id") | ("things" | "pages", "address") => "lower(hex(randomblob(16)))".into(),
        // (Written once at the least, whatever it was.)
        ("pages", "rev" | "krev") => "1".into(),
        _ if c.none => "NULL".into(),
        _ => c.default.clone().unwrap_or_else(|| if c.holds == "TEXT" { "''".into() } else { "0".into() }),
    };
    match c.holds.as_str() {
        "TEXT" => format!("CASE WHEN typeof({n}) = 'null' THEN {instead} ELSE CAST({n} AS TEXT) END"),
        "INTEGER" if n != "rev" && n != "krev" => {
            format!("CASE WHEN typeof({n}) = 'real' AND abs({n}) < {REV_MAX}.0 THEN CAST({n} AS INTEGER) ELSE {instead} END")
        }
        _ => instead,
    }
}

/// The tables of `which` that hold a value of a wrong type, each with its columns.
fn wrong_in(conn: &Connection, which: &[&str]) -> Result<Vec<(&'static str, Vec<&'static Column>)>> {
    let mut wrong = vec![];
    for (table, columns) in tables()?.iter().filter(|(t, _)| which.contains(t)) {
        let there: Vec<String> = conn.prepare("SELECT name FROM pragma_table_info(?1)").and_then(|mut st| st.query_map([table], |r| r.get(0))?.collect()).map_err(err)?;
        let columns: Vec<&Column> = columns.iter().filter(|c| there.iter().any(|t| t.eq_ignore_ascii_case(&c.name))).collect();
        if columns.is_empty() {
            continue;
        }
        let any = columns.iter().map(|c| odd(table, c)).collect::<Vec<_>>().join(" OR ");
        if conn.query_row(&format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE {any})"), [], |r| r.get(0)).map_err(err)? {
            wrong.push((*table, columns));
        }
    }
    Ok(wrong)
}

/// The values of the tables `which` made right, all of them or none. Whether any was wrong.
fn values_in(conn: &Connection, which: &[&str]) -> Result<bool> {
    let wrong = wrong_in(conn, which)?;
    if wrong.is_empty() {
        return Ok(false);
    }
    crate::vault::all_or_nothing(conn, || {
        for (table, columns) in &wrong {
            // (A setting with no name, or nothing in it: none.)
            if *table == "settings" {
                conn.execute("DELETE FROM settings WHERE key IS NULL OR value IS NULL", []).map_err(err)?;
            }
            for c in columns {
                let (odd, right) = (odd(table, c), right(table, c));
                let n = conn.execute(&format!("UPDATE OR IGNORE {table} SET {} = {right} WHERE {odd}", c.name), []).map_err(err)?;
                if n > 0 {
                    eprintln!("The notes had {n} value(s) of a wrong type in {table}.{}: made right.", c.name);
                }
            }
            // (What no value could be found for: a line when there is no note at all, two rows that
            // would be one.)
            let any = columns.iter().map(|c| odd(table, c)).collect::<Vec<_>>().join(" OR ");
            conn.execute(&format!("DELETE FROM {table} WHERE {any}"), []).map_err(err)?;
        }
        Ok(())
    })?;
    Ok(true)
}

/// Every table's values made right. Whether any was wrong. (A backup's: `backup::prepared`.)
pub fn values(conn: &Connection) -> Result<bool> {
    values_in(conn, &AT_START.into_iter().chain(LATER).collect::<Vec<_>>())
}

/// A start's look (db.rs `migrate`, before anything else reads the notes). Err: something is wrong
/// in them, and nothing was changed.
pub fn at_start(conn: &Connection) -> Result<()> {
    if wrong_in(conn, &AT_START)?.is_empty() {
        return Ok(());
    }
    repaired(conn, || values_in(conn, &AT_START).and_then(|_| words(conn)))
}

/// The notes couldn't be read: everything in them made right. Err: nothing was changed.
pub fn whole(conn: &Connection) -> Result<()> {
    repaired(conn, || values(conn).and_then(|_| words(conn)))
}

/// A copy of the notes `conn` in memory, everything in it made right: what the board can show of
/// notes that couldn't be made right themselves.
pub fn in_memory(conn: &Connection) -> Result<Connection> {
    let mut copy = Connection::open_in_memory().map_err(err)?;
    rusqlite::backup::Backup::new(conn, &mut copy).and_then(|b| b.run_to_completion(4096, std::time::Duration::ZERO, None)).map_err(err)?;
    values(&copy)?;
    words(&copy)?;
    Ok(copy)
}

fn words(conn: &Connection) -> Result<()> {
    crate::backup::words_made_right(conn)?;
    db::as_today(conn)?;
    crate::backup::codes_made_right(conn)
}

/// The repair `f` of the notes `conn`: a copy of them as they are first, then all of `f` or nothing
/// of it. (Nothing changed in the end: no copy left either.)
fn repaired(conn: &Connection, f: impl FnOnce() -> Result<()>) -> Result<()> {
    let copy = aside(conn).map_err(|e| format!("no copy of the notes could be made before they were made right: {e}"))?;
    let before = conn.total_changes();
    let done = crate::vault::all_or_nothing(conn, f);
    if (done.is_err() || conn.total_changes() == before)
        && let Some(copy) = copy
    {
        let _ = std::fs::remove_file(copy);
    }
    done
}

/// A copy of the notes as they are, beside them, under a name of its own once it is whole and on
/// the disk. (None: notes that are in no file.)
fn aside(conn: &Connection) -> Result<Option<PathBuf>> {
    let Some(dir) = conn.path().filter(|p| !p.is_empty()).and_then(|p| Path::new(p).parent()) else { return Ok(None) };
    let part = dir.join(format!("{ASIDE}.part"));
    let day = crate::clock::local_date(db::now_ms());
    let made = (|| {
        // (One cut short, the PC off as it was made.)
        if part.exists() {
            std::fs::remove_file(&part).map_err(err)?;
        }
        conn.execute("VACUUM INTO ?1", [part.to_string_lossy().to_string()]).map_err(err)?;
        std::fs::OpenOptions::new().write(true).open(&part).and_then(|f| f.sync_all()).map_err(err)?;
        let named = |n: u32| dir.join(if n == 1 { format!("{ASIDE}-{day}.sqlite") } else { format!("{ASIDE}-{day}-{n}.sqlite") });
        let to = (1..).map(named).find(|p| !p.exists()).ok_or("no name left")?;
        std::fs::rename(&part, &to).map_err(err)?;
        Ok(Some(to))
    })();
    if made.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    made
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault_back::world;

    const VALUES: [&str; 5] = ["NULL", "'x'", "x'00ff'", "7.5", "9e999"];

    /// A made-up file of everything Dobo keeps, and each of its columns.
    fn file() -> (PathBuf, PathBuf, Vec<(&'static str, String)>) {
        let (w, c) = world::world();
        c.execute("INSERT INTO pictures (note_id, item_id, path, created_at) VALUES (?1, ?2, 'C:\\x\\1-0.png', 1)", [w.a, w.line]).unwrap();
        let base = w.dir.join("base.sqlite");
        c.execute("VACUUM INTO ?1", [base.to_string_lossy().to_string()]).unwrap();
        let mut all = vec![];
        for t in AT_START.into_iter().chain(LATER) {
            let cols: Vec<String> = c.prepare("SELECT name FROM pragma_table_info(?1)").unwrap().query_map([t], |r| r.get(0)).unwrap().map(|n| n.unwrap()).collect();
            all.extend(cols.into_iter().map(|c| (t, c)));
        }
        (w.dir.clone(), base, all)
    }

    /// The base with one value of `table`'s last row changed (None: SQLite itself refuses it).
    fn damaged(base: &Path, to: &Path, table: &str, column: &str, value: &str) -> Option<()> {
        for s in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{s}", to.display()));
        }
        std::fs::copy(base, to).unwrap();
        let c = Connection::open(to).unwrap();
        // (Its last row, by its key where it has no number of its own.)
        let last = if ["page_links", "details", "detail_links"].contains(&table) { "1".to_string() } else { format!("rowid = (SELECT MAX(rowid) FROM {table})") };
        let n = c.execute(&format!("UPDATE OR IGNORE {table} SET {column} = {value} WHERE {last}"), []);
        matches!(n, Ok(1..)).then_some(())
    }

    /// What the board reads: every note and line, nothing unread, no order without end.
    fn reads(c: &Connection, what: &str, mut had: (usize, usize, usize)) {
        let all = db::load_all(c).unwrap_or_else(|e| panic!("{what}: {e}"));
        assert!(!all.unread, "{what}: something isn't read");
        // (A page whose address, or whose note, is lost comes back beside it, as a note.)
        if what.contains("address") || what.contains("things.") {
            assert!(all.notes.len() >= had.0, "{what}");
            had = (all.notes.len(), had.1.max(all.items.len()), had.2);
        }
        assert_eq!((all.notes.len(), all.items.len(), all.pictures.len()), had, "{what}");
        assert!(all.notes.iter().all(|n| n.sort.is_finite()) && all.items.iter().all(|i| i.sort.is_finite()), "{what}");
        assert!(all.items.iter().all(|i| all.notes.iter().any(|n| n.id == i.note_id)), "{what}: a line of no note");
        // (Letters where they go are no wrong value: a newer Dobo's word may be there.)
        let words = what.contains("space = ") && !what.contains("x'00ff'");
        assert!(words || all.notes.iter().all(|n| ["work", "personal"].contains(&n.space.as_str())), "{what}: a note that shows nowhere");
    }

    /// Every column of every table, five values each, a quarter of them (`part`).
    fn each(part: usize, mut f: impl FnMut(&Path, &Path, &str, (usize, usize, usize))) {
        let (dir, base, all) = file();
        let whole = db::load_all(&Connection::open(&base).unwrap()).unwrap();
        let had = (whole.notes.len(), whole.items.len(), whole.pictures.len());
        let one = dir.join("one.sqlite");
        let mut tried = 0;
        for (i, (t, col)) in all.iter().enumerate().filter(|(i, _)| i % 4 == part) {
            for v in VALUES {
                if damaged(&base, &one, t, col, v).is_some() {
                    f(&one, &dir, &format!("{i} {t}.{col} = {v}"), had);
                    tried += 1;
                }
            }
        }
        assert!(tried > 60, "{tried}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// D6: a backup with any one value of another type is refused, or the board opens with all of
    /// its notes, lines and pictures.
    fn a_backup_let_in_is_one_the_board_can_open(part: usize) {
        let mut let_in = 0;
        each(part, |one, dir, what, had| {
            let mut live = db::open(Path::new(":memory:")).unwrap();
            let Ok(()) = crate::backup::put_back_for_tests(&mut live, one, dir) else { return };
            let_in += 1;
            reads(&live, what, had);
        });
        assert!(let_in > 20, "{let_in}");
    }

    /// The same value in the notes themselves: the start makes it right, and the board opens.
    fn the_notes_themselves_open(part: usize) {
        each(part, |one, _dir, what, had| {
            let c = db::open(one).unwrap_or_else(|e| panic!("{what}: {e}"));
            let read = crate::read_all(&c).unwrap_or_else(|e| panic!("{what}: {e}"));
            assert!(!read.unread, "{what}");
            reads(&c, what, had);
        });
    }

    macro_rules! parts {
        ($($name:ident $f:ident $n:literal)*) => { $(#[test] fn $name() { $f($n) })* };
    }
    parts! {
        a_backup_let_in_is_one_the_board_can_open_0 a_backup_let_in_is_one_the_board_can_open 0
        a_backup_let_in_is_one_the_board_can_open_1 a_backup_let_in_is_one_the_board_can_open 1
        a_backup_let_in_is_one_the_board_can_open_2 a_backup_let_in_is_one_the_board_can_open 2
        a_backup_let_in_is_one_the_board_can_open_3 a_backup_let_in_is_one_the_board_can_open 3
        the_notes_themselves_open_0 the_notes_themselves_open 0
        the_notes_themselves_open_1 the_notes_themselves_open 1
        the_notes_themselves_open_2 the_notes_themselves_open 2
        the_notes_themselves_open_3 the_notes_themselves_open 3
    }

    /// A value is what Dobo would read there, else what a new row has; the rest of the row stays,
    /// a copy of the notes as they were is beside them, and a file with nothing wrong isn't touched.
    #[test]
    fn a_value_of_another_type_is_made_what_it_says_or_a_new_ones() {
        let dir = std::env::temp_dir().join(format!("dobo-mend-{}", db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join(crate::paths::DB_FILE);
        let c = db::open(&file).unwrap();
        let a = db::create_note(&c, "A", "personal", "vivid", "Coral").unwrap().id;
        let b = db::create_note(&c, "B", "work", "soft", "Butter").unwrap().id;
        for (note, text) in [(a, "one"), (a, "two"), (b, "three")] {
            c.execute("INSERT INTO items (note_id, text, due_at, created_at, sort) VALUES (?1, ?2, 5000, 70, 3)", rusqlite::params![note, text]).unwrap();
        }
        let left = |dir: &Path| std::fs::read_dir(dir).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().starts_with(ASIDE)).count();
        assert!(!values(&c).unwrap());
        at_start(&c).unwrap();
        assert_eq!(left(&dir), 0, "nothing wrong: no copy");
        c.execute_batch("PRAGMA foreign_keys = OFF").unwrap();
        for sql in [
            "UPDATE notes SET archived = 7.5, title = x'486921', palette = x'00', created_at = 'then' WHERE id = 1",
            "UPDATE items SET note_id = 'x', due_at = 'tomorrow', done_at = 12.9 WHERE text = 'two'",
            "UPDATE items SET sort = 'last' WHERE text = 'three'",
            "INSERT INTO settings (key, value) VALUES (NULL, '1')",
            "INSERT INTO settings (key, value) VALUES ('here', x'74727565')",
        ] {
            assert_eq!(c.execute(sql, []).unwrap(), 1, "{sql}");
        }
        assert!(db::load_all(&c).is_err());
        drop(c);
        let c = db::open(&file).unwrap();
        let all = db::load_all(&c).unwrap();
        let n = all.notes.iter().find(|n| n.id == a).unwrap();
        assert_eq!((n.title.as_str(), n.space.as_str(), n.palette.as_str(), n.color.as_str(), n.archived, n.created_at), ("Hi!", "personal", "soft", "Coral", true, 0));
        let it = |t: &str| all.items.iter().find(|i| i.text == t).unwrap().clone();
        assert_eq!((it("two").note_id, it("two").due_at, it("two").done_at, it("two").sort, it("two").created_at), (a, None, Some(12), 3.0, 70));
        assert_eq!((it("three").note_id, it("three").sort), (b, it("three").id as f64));
        assert_eq!(all.settings.get("here"), Some(&serde_json::json!(true)));
        assert_eq!(left(&dir), 1, "a copy as it was");
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Letters that are none in the notes themselves: read again once made right.
    #[test]
    fn a_letter_that_is_none_never_keeps_the_board_from_opening() {
        let c = db::open(Path::new(":memory:")).unwrap();
        let n = db::create_note(&c, "Title", "work", "soft", "Butter").unwrap().id;
        crate::places::create(&c, "work", "board", None, "Board", None).unwrap();
        for sql in ["UPDATE notes SET title = CAST(x'41ff' AS TEXT), space = CAST(x'ff' AS TEXT)", "UPDATE places SET name = CAST(x'42ff' AS TEXT)"] {
            c.execute(sql, []).unwrap();
            let all = crate::read_all(&c).unwrap();
            assert!(!all.unread && all.places.len() == 1);
            assert_eq!((all.notes[0].id, all.notes[0].title.as_str(), all.notes[0].space.as_str()), (n, "A\u{fffd}", "work"), "{sql}");
        }
    }

    /// Beside D6: a page's revision at the end of its numbers is one it can go on from.
    #[test]
    fn a_page_can_be_saved_whatever_revision_a_file_gives_it() {
        for rev in [i64::MAX, i64::MIN, -1, REV_MAX + 1, REV_MAX, REV_MAX - 1] {
            let c = db::open(Path::new(":memory:")).unwrap();
            let n = db::create_note(&c, "N", "work", "soft", "Butter").unwrap().id;
            let doc = |t: &str| serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "a" }, "content": [{ "type": "text", "text": t }] }] }).to_string();
            crate::pages::save(&c, n, 0, &doc("one"), 1).unwrap();
            c.execute("UPDATE pages SET rev = ?1, krev = ?1", [rev]).unwrap();
            at_start(&c).unwrap();
            for t in ["two", "three", "four"] {
                let at = crate::pages::read(&c, n).unwrap().unwrap().rev;
                assert!((0..=REV_MAX).contains(&at), "{rev}: {at}");
                let crate::pages::SaveAnswer::Saved { info, .. } = crate::pages::save(&c, n, at, &doc(t), 1).unwrap() else { panic!("{rev}: refused at {at}") };
                assert!(info.rev > 0 && info.rev != at && info.rev <= REV_MAX, "{rev}: {at} then {}", info.rev);
            }
        }
    }

    fn copies(dir: &Path) -> Vec<PathBuf> {
        let mut all: Vec<PathBuf> = std::fs::read_dir(dir).unwrap().flatten().map(|e| e.path()).filter(|p| p.file_name().unwrap().to_string_lossy().starts_with(ASIDE)).collect();
        all.sort();
        all
    }

    /// Every value of every row, as it is kept.
    fn rows_of(c: &Connection) -> Vec<String> {
        let tables: Vec<String> = c.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").unwrap().query_map([], |r| r.get(0)).unwrap().map(|t| t.unwrap()).collect();
        let mut out = vec![];
        for t in tables {
            let mut st = c.prepare(&format!("SELECT * FROM {t} ORDER BY 1, 2")).unwrap();
            let n = st.column_count();
            out.extend(st.query_map([], |r| Ok(format!("{t}: {:?}", (0..n).map(|i| r.get_ref(i).map(|v| format!("{v:?}"))).collect::<Vec<_>>()))).unwrap().map(|r| r.unwrap()));
        }
        out
    }

    fn typed(c: &Connection, what: &str, id: i64) -> String {
        c.query_row(&format!("SELECT typeof({what}) FROM notes WHERE id = ?1"), [id], |r| r.get(0)).unwrap()
    }

    /// Two notes in a file of their own, the first of the personal board.
    fn two(tag: &str) -> (PathBuf, Connection, i64, i64) {
        let dir = std::env::temp_dir().join(format!("dobo-mend-{tag}-{}", db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let c = db::open(&dir.join(crate::paths::DB_FILE)).unwrap();
        let a = db::create_note(&c, "A", "personal", "vivid", "Coral").unwrap().id;
        let b = db::create_note(&c, "B", "work", "soft", "Butter").unwrap().id;
        (dir, c, a, b)
    }

    /// E5: a repair stopped anywhere (the PC off, the disk full) is as if it had not begun; the next
    /// start does all of it. Never a note left in a space that is none.
    #[test]
    fn a_repair_is_one_step() {
        let (dir, mut c, a, _) = two("one-step");
        let harm = "UPDATE notes SET space = x'00ff', palette = x'00ff', created_at = 'then' WHERE id = ?1";
        c.execute(harm, [a]).unwrap();
        // Stopped at each of its changes in turn, until one that is never reached.
        let mut stopped = 0;
        loop {
            let n = std::sync::atomic::AtomicI64::new(stopped);
            c.authorizer(Some(move |x: rusqlite::hooks::AuthContext<'_>| match x.action {
                rusqlite::hooks::AuthAction::Update { .. } if n.fetch_sub(1, std::sync::atomic::Ordering::SeqCst) <= 0 => rusqlite::hooks::Authorization::Deny,
                _ => rusqlite::hooks::Authorization::Allow,
            }))
            .unwrap();
            let done = at_start(&c);
            c.authorizer(None::<fn(rusqlite::hooks::AuthContext<'_>) -> rusqlite::hooks::Authorization>).unwrap();
            if done.is_ok() {
                break;
            }
            assert_eq!((typed(&c, "space", a), typed(&c, "created_at", a)), ("blob".into(), "text".into()), "stopped at {stopped}");
            assert!(copies(&dir).is_empty(), "nothing changed: no copy left");
            stopped += 1;
        }
        assert!(stopped > 5, "{stopped}");
        drop(c);
        let c = db::open(&dir.join(crate::paths::DB_FILE)).unwrap();
        let all = crate::read_all(&c).unwrap();
        let n = all.notes.iter().find(|n| n.id == a).unwrap();
        assert!(["work", "personal"].contains(&n.space.as_str()) && n.palette == "soft", "{} {}", n.space, n.palette);
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// E6: each repair keeps the notes as they were, whole: a copy cut short before doesn't count
    /// for one, nor does the one of an earlier damage the same day.
    #[test]
    fn each_repair_keeps_a_whole_copy_first() {
        let (dir, c, a, b) = two("copies");
        for (left, id) in [(1, a), (2, b)] {
            c.execute("UPDATE notes SET created_at = 'then' WHERE id = ?1", [id]).unwrap();
            std::fs::write(dir.join(format!("{ASIDE}.part")), b"SQLite format 3\0 cut").unwrap();
            at_start(&c).unwrap();
            assert_eq!(typed(&c, "created_at", id), "integer");
            assert_eq!(copies(&dir).len(), left, "{:?}", copies(&dir));
            assert!(copies(&dir).iter().any(|p| typed(&Connection::open(p).unwrap(), "created_at", id) == "text"), "as it was before the repair {left}");
        }
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// E6: no copy can be made (the disk full, here a folder in the way): nothing in the notes is
    /// changed, by the repair nor by the others of a start, and the board opens all the same.
    #[test]
    fn without_a_copy_nothing_is_rewritten_and_the_board_opens() {
        let (dir, c, a, b) = two("no-copy");
        let file = dir.join(crate::paths::DB_FILE);
        c.execute("INSERT INTO items (note_id, text, created_at, sort) VALUES (?1, 'a line', 70, 'last')", [a]).unwrap();
        c.execute("UPDATE notes SET space = x'00ff', created_at = 'then', title = CAST(x'41ff' AS TEXT) WHERE id = ?1", [a]).unwrap();
        std::fs::create_dir_all(dir.join(format!("{ASIDE}.part")).join("in the way")).unwrap();
        let was = rows_of(&c);
        drop(c);
        for _ in 0..2 {
            let c = db::open(&file).unwrap();
            let all = crate::read_all(&c).unwrap();
            let n = all.notes.iter().find(|n| n.id == a).unwrap();
            assert!(!all.unread && all.notes.len() == 2 && all.items.len() == 1);
            assert_eq!((n.title.as_str(), n.space.as_str()), ("A\u{fffd}", "work"));
            assert_eq!(rows_of(&c), was, "not a byte rewritten");
            // (What is right in them can be changed meanwhile.)
            assert!(db::get_setting(&c, "x").is_none() && all.notes.iter().any(|n| n.id == b));
        }
        // Room again: made right, its copy beside.
        std::fs::remove_dir_all(dir.join(format!("{ASIDE}.part"))).unwrap();
        let c = db::open(&file).unwrap();
        assert_eq!((typed(&c, "created_at", a).as_str(), copies(&dir).len()), ("integer", 1));
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// E7: a page kept another way by a newer Dobo is left as it is, byte for byte, in the notes (at
    /// a start, when something else is made right, when the board can't be read) and in a backup put
    /// back; the board opens.
    #[test]
    fn a_page_of_a_newer_format_is_never_made_right() {
        let page = |c: &Connection| {
            let of = ["doc", "summary", "rev", "kind", "cover"].map(|v| format!("typeof({v}) || ' ' || hex(CAST({v} AS BLOB))")).join(" || ', ' || ");
            c.query_row(&format!("SELECT format || ', ' || {of} FROM pages WHERE format > 1"), [], |r| r.get::<_, String>(0)).unwrap()
        };
        for sql in [
            "doc = x'28b52ffd00ff80fe'",
            "doc = CAST(x'28b52ffd00ff80fe' AS TEXT), cover = CAST(x'41ff' AS TEXT)",
            "doc = x'00ff', summary = x'28b52ffd00ff80fe', rev = 7.5, kind = 'a' || char(65533)",
        ] {
            let (w, c) = world::world();
            let notes = db::load_all(&c).unwrap().notes.len();
            c.execute(&format!("UPDATE pages SET format = 2, {sql} WHERE rowid = (SELECT MAX(rowid) FROM pages)"), []).unwrap();
            let was = page(&c);
            let backup = w.dir.join("backup.sqlite");
            c.execute("VACUUM INTO ?1", [backup.to_string_lossy().to_string()]).unwrap();
            at_start(&c).unwrap();
            whole(&c).unwrap();
            assert!(copies(&w.dir).is_empty(), "nothing to make right: {sql}");
            for harm in ["", "UPDATE notes SET created_at = 'then', title = CAST(x'41ff' AS TEXT) WHERE id = 3"] {
                c.execute_batch(harm).unwrap();
                at_start(&c).unwrap();
                whole(&c).unwrap();
                assert_eq!(page(&c), was, "{sql}");
                let all = crate::read_all(&c).unwrap();
                assert!(!all.unread && all.notes.len() >= notes && all.pages.iter().any(|p| p.format == 1), "{sql}");
                let newer = all.pages.iter().find(|p| p.format == 2).unwrap();
                assert_eq!(crate::pages::read(&c, newer.note).unwrap().unwrap().format, 2);
                assert!(matches!(crate::pages::save(&c, newer.note, newer.rev, r#"{"format":1,"type":"doc","content":[]}"#, 1).unwrap(), crate::pages::SaveAnswer::Refused { .. }));
            }
            drop(c);
            let c = db::open(&w.dir.join(crate::paths::DB_FILE)).unwrap();
            assert_eq!(page(&c), was, "after a start: {sql}");
            let mut live = db::open(Path::new(":memory:")).unwrap();
            if crate::backup::put_back_for_tests(&mut live, &backup, &w.dir).is_ok() {
                assert_eq!(page(&live), was, "put back: {sql}");
            }
            drop(c);
            let _ = std::fs::remove_dir_all(&w.dir);
        }
    }

    /// G5: a wrong time something was put in the Trash never makes it go for good in the same start:
    /// its 30 days begin today. A kind, a detail with a wrong time it was taken out is there again.
    #[test]
    fn a_wrong_time_put_away_never_empties_the_trash() {
        for wrong in ["7.5", "'x'", "x'00ff'"] {
            let c = db::open(Path::new(":memory:")).unwrap();
            let n = db::create_note(&c, "N", "work", "soft", "Butter").unwrap().id;
            let look = |now| crate::things::Look { now, run: 1, mono: 1 };
            let now = db::now_ms();
            crate::things::trash(&c, &[n], None, look(now)).unwrap();
            c.execute(&format!("UPDATE things SET away_at = {wrong} WHERE note_id = ?1"), [n]).unwrap();
            c.execute_batch(&format!("INSERT INTO kinds (id, name, gone_at) VALUES ('k', 'Book', {wrong}); INSERT INTO fields (id, kind, name, type, gone_at) VALUES ('f', 'k', 'Author', 'text', {wrong})")).unwrap();
            at_start(&c).unwrap();
            crate::things::at_start(&c, look(now), true).unwrap();
            assert!(db::get_note(&c, n).is_ok(), "{wrong}");
            let at = crate::things::list(&c).unwrap().iter().find(|t| t.note_id == Some(n)).unwrap().away_at.unwrap();
            assert!((now..now + 60_000).contains(&at), "{wrong}: {at}");
            assert!(crate::kinds::kinds(&c).unwrap()[0].gone_at.is_none() && crate::kinds::fields(&c).unwrap()[0].gone_at.is_none(), "{wrong}");
        }
    }

    /// G6: a start without room for the copy leaves wrong values where they are: one order that is
    /// none, and new notes, lines, pictures and boards are made all the same; one time that is none,
    /// and the other reminders ring.
    #[test]
    fn one_wrong_value_never_stops_what_is_beside_it() {
        for wrong in ["'last'", "9e999", "x'00ff'"] {
            let c = db::open(Path::new(":memory:")).unwrap();
            let n = db::create_note(&c, "N", "work", "soft", "Butter").unwrap().id;
            crate::places::create(&c, "work", "board", None, "One", None).unwrap();
            c.execute_batch(&format!("INSERT INTO items (note_id, text, due_at, created_at) VALUES ({n}, 'a', 5000, 1), ({n}, 'b', 5000, 1); INSERT INTO pictures (note_id, path, created_at) VALUES ({n}, 'p', 1)")).unwrap();
            for t in ["notes", "places", "pictures"] {
                c.execute(&format!("UPDATE {t} SET sort = {wrong}"), []).unwrap();
            }
            c.execute(&format!("UPDATE items SET sort = {wrong} WHERE text = 'a'"), []).unwrap();
            assert!(db::create_note(&c, "New", "work", "soft", "Butter").unwrap().sort.is_finite(), "{wrong}");
            let line = db::NewItem { note_id: n, kind: "task", text: "c", due_at: Some(5000), parent_id: None, alarm: "reminder", link: None, file: None };
            assert!(db::create_item(&c, line).unwrap().sort.is_finite(), "{wrong}");
            assert!(db::add_picture(&c, n, None, "q").unwrap().sort.is_finite(), "{wrong}");
            crate::places::create(&c, "work", "board", None, "Two", None).unwrap();
            c.execute("UPDATE items SET due_at = 'soon' WHERE text = 'a'", []).unwrap();
            assert_eq!(db::timed_items(&c).unwrap().len(), 2, "{wrong}");
            let ticked = r#"UPDATE items SET done_at = 1, repeat = '{"freq":"day","interval":1,"ticked":{}}'"#;
            c.execute(ticked, []).unwrap();
            assert!(db::reopen_due(&c, db::now_ms()).is_ok(), "{wrong}");
        }
    }
}
