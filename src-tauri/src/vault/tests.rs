// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The tests of vault.rs and what is in vault/.

use super::*;
use crate::db::create_note;

mod boards;
mod older;
mod random;
mod history;
mod undone;

fn in_memory() -> Connection {
    db::open(std::path::Path::new(":memory:")).unwrap()
}

fn thing(a: Answer<ThingIs>) -> Thing {
    match a {
        Answer::Yes { it, .. } => it.thing,
        Answer::No { why, .. } => panic!("refused: {why}"),
    }
}

fn why<T: std::fmt::Debug>(a: Answer<T>) -> &'static str {
    match a {
        Answer::No { why, .. } => why,
        yes => panic!("done: {yes:?}"),
    }
}

#[test]
fn the_tables_are_made_empty_and_the_writing_stays_last() {
    let c = in_memory();
    let cols = |t: &str| -> Vec<String> {
        c.prepare(&format!("SELECT name FROM pragma_table_info('{t}')")).unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
    };
    for (table, want) in [
        ("page_links", "address block dst words"),
        ("line_links", "item_id dst name"),
        ("kinds", "id name symbol place_id sort made_at gone_at"),
        ("fields", "id kind name type options sort quiet gone_at"),
        ("details", "address field num text"),
        ("detail_links", "field src dst sort"),
        ("results", "address field num text err"),
        ("thing_marks", "address pin opened_at"),
    ] {
        assert_eq!(cols(table).join(" "), want, "{table}");
        assert_eq!(c.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get::<_, i64>(0)).unwrap(), 0, "{table}");
    }
    // (Reading a page's other columns never reads its writing.)
    let pages = cols("pages");
    assert!(["kind", "krev", "details", "cover"].iter().all(|k| pages.iter().any(|p| p == k)));
    assert_eq!(pages.last().map(String::as_str), Some("doc"));
    // A second start finds them made.
    db::migrate(&c).unwrap();
}

#[test]
fn an_address_is_made_once_and_lasts() {
    let c = in_memory();
    crate::ensure_inbox(&c, "work").unwrap();
    let n = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    let t = thing(address_for(&c, &Ref::Note(n.id)).unwrap());
    assert_eq!((t.address.len(), t.note_id, t.place_id, t.last_name.as_str()), (32, Some(n.id), None, "Dune"));
    assert_eq!(thing(address_for(&c, &Ref::Note(n.id)).unwrap()).address, t.address);
    assert_eq!(thing(address_for(&c, &Ref::Address(t.address.clone())).unwrap()), t);
    let board = crate::places::create(&c, "work", "board", None, "Website", None).unwrap();
    let b = thing(address_for(&c, &Ref::Place(board.id)).unwrap());
    assert_eq!((b.note_id, b.place_id), (None, Some(board.id)), "a board only linked to has no note");
    // The Inbox and folders have no page; what isn't there has no address.
    let inbox = db::inbox_of(&c, "work").unwrap().unwrap();
    assert_eq!(why(address_for(&c, &Ref::Note(inbox)).unwrap()), "inbox");
    let folder = crate::places::create(&c, "work", "folder", None, "Studio", None).unwrap();
    assert_eq!(why(address_for(&c, &Ref::Place(folder.id)).unwrap()), "folder");
    for gone in [Ref::Note(999), Ref::Place(999), Ref::Address("0".repeat(32))] {
        assert_eq!(why(address_for(&c, &gone).unwrap()), "gone");
    }
}

#[test]
fn a_boards_own_note_is_made_once_at_home_on_its_own_row() {
    let c = in_memory();
    let board = crate::places::create(&c, "personal", "board", None, "Website", None).unwrap();
    // Linked to first: an address and no note. The note joins that row, so its links hold.
    let linked = thing(address_for(&c, &Ref::Place(board.id)).unwrap());
    let (note, t, made) = own_note(&c, board.id).unwrap().unwrap();
    assert!(made);
    assert_eq!((t.address.as_str(), t.note_id, t.place_id), (linked.address.as_str(), Some(note.id), Some(board.id)));
    assert_eq!((note.title.as_str(), note.space.as_str(), note.board_id), ("Website", "personal", Some(board.id)), "at home: on its own board");
    let (again, _, made) = own_note(&c, board.id).unwrap().unwrap();
    assert_eq!((again.id, made), (note.id, false));
    assert!(stands_for_board(&c, note.id).unwrap());
    // Not a board: no note.
    let folder = crate::places::create(&c, "personal", "folder", None, "Studio", None).unwrap();
    assert!(own_note(&c, folder.id).unwrap().is_none());
    assert!(own_note(&c, 999).unwrap().is_none());
    // Stopped before the commit: neither the note nor its row.
    let other = crate::places::create(&c, "personal", "board", None, "Photos", None).unwrap();
    let tx = c.unchecked_transaction().unwrap();
    own_note(&c, other.id).unwrap().unwrap();
    tx.rollback().unwrap();
    assert_eq!(c.query_row("SELECT COUNT(*) FROM notes WHERE title = 'Photos'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    assert!(crate::things::row(&c, "place_id = ?1", [other.id]).unwrap().is_none());
}

#[test]
fn a_kind_or_a_filled_detail_keeps_a_note_as_writing_does() {
    let c = in_memory();
    let n = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    assert!(!kept(&c, n.id).unwrap());
    let t = thing(address_for(&c, &Ref::Note(n.id)).unwrap());
    crate::pages::ensure(&c, &t.address).unwrap();
    assert!(!kept(&c, n.id).unwrap(), "a page at revision 0 holds nothing yet");
    c.execute("UPDATE pages SET details = 1", []).unwrap();
    assert!(kept(&c, n.id).unwrap());
    c.execute("UPDATE pages SET details = 0, kind = ?1", ["a".repeat(32)]).unwrap();
    assert!(kept(&c, n.id).unwrap());
}

/// What the page gets: `{ ok: true, … }` with the answer beside it, or the refusal's code.
#[test]
fn answers_are_shaped_as_the_page_reads_them() {
    let yes = serde_json::to_value(Answer::yes(Changed { gone_notes: vec![3], ..Default::default() })).unwrap();
    assert_eq!((yes["ok"].as_bool(), yes["gone_notes"][0].as_i64(), yes["undo"].is_null()), (Some(true), Some(3), true));
    let no = serde_json::to_value(Answer::<Changed>::no("gone")).unwrap();
    assert_eq!(no, serde_json::json!({ "ok": false, "why": "gone", "names": [] }));
    let home = |v: serde_json::Value| serde_json::from_value::<Home>(v).unwrap();
    assert_eq!(home(serde_json::json!({ "at": "inbox", "space": "work" })), Home::Inbox { space: "work".into() });
    assert_eq!(home(serde_json::json!({ "at": "home" })), Home::Own);
    assert_eq!(serde_json::from_value::<Ref>(serde_json::json!({ "place": 4 })).unwrap(), Ref::Place(4));
}

// ---- What the tests below share ----

/// Notes with both Inboxes, as Dobo starts.
fn fresh() -> Connection {
    let c = in_memory();
    crate::ensure_inbox(&c, "work").unwrap();
    crate::ensure_inbox(&c, "personal").unwrap();
    c
}

/// A look `ms` after the first, in one run of Dobo, dates that can be right.
fn at(ms: i64) -> Look {
    Look { now: 1_800_000_000_000 + ms, run: 1, mono: ms }
}

fn place(c: &Connection, space: &str, kind: &str, parent: Option<i64>, name: &str) -> i64 {
    crate::places::create(c, space, kind, parent, name, None).unwrap().id
}

fn note(c: &Connection, title: &str, space: &str, board: Option<i64>) -> i64 {
    db::create_note_on(c, title, space, "soft", "Butter", board).unwrap().id
}

/// A note waiting in the Inbox, as lib.rs `new_note` makes one.
fn waiting(c: &Connection, title: &str, space: &str) -> i64 {
    let id = note(c, title, space, None);
    wait(c, id).unwrap();
    id
}

fn get(c: &Connection, id: i64) -> Note {
    db::get_note(c, id).unwrap()
}

fn row_of(c: &Connection, id: i64) -> Thing {
    crate::things::row(c, "note_id = ?1", [id]).unwrap().unwrap()
}

fn done(a: Result<Answer<Changed>>) -> Changed {
    match a.unwrap() {
        Answer::Yes { it, .. } => it,
        Answer::No { why, names, .. } => panic!("refused: {why} {names:?}"),
    }
}

/// The step of a change taken back (or done again).
fn back(c: &Connection, changed: &Changed) -> Changed {
    let step = changed.undo.as_ref().expect("a step");
    assert_eq!(step.by, "vault");
    // (As the page sends it back: through JSON.)
    let sent: Step = serde_json::from_str(&serde_json::to_string(step).unwrap()).unwrap();
    done(undo(c, &sent.what, at(9_000)))
}

fn rows_as_text(c: &Connection, sql: &str) -> Vec<String> {
    let mut st = c.prepare(sql).unwrap();
    let n = st.column_count();
    st.query_map([], |r| Ok((0..n).map(|i| format!("{:?}", r.get_ref(i).unwrap())).collect::<Vec<_>>().join(" | "))).unwrap().map(|r| r.unwrap()).collect()
}

/// Every row of every table (but the Trash's clock).
fn whole(c: &Connection) -> Vec<String> {
    let tables: Vec<String> =
        c.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
    tables
        .iter()
        .flat_map(|t| {
            let only = if t == "settings" { " WHERE key <> 'trash_clock'" } else { "" };
            rows_as_text(c, &format!("SELECT '{t}', * FROM {t}{only} ORDER BY 2, 3"))
        })
        .collect()
}

/// The same, but for an address that says nothing yet (made by a change, kept by its Undo), and
/// the name a row last saw.
fn state(c: &Connection) -> Vec<String> {
    whole(c)
        .into_iter()
        .filter(|r| !r.starts_with("Text([116, 104, 105, 110, 103, 115])")) // "things"
        .chain(rows_as_text(
            c,
            "SELECT note_id, place_id, waiting, away, away_at, away_with FROM things
             WHERE (place_id IS NOT NULL AND note_id IS NOT NULL) OR waiting <> 0 OR away IS NOT NULL OR away_with IS NOT NULL ORDER BY note_id, place_id",
        ))
        .collect()
}

/// A change stopped at each of its writes in turn (a full disk, a crash: the commit never comes):
/// each time nothing at all is changed and no transaction is left open; then it is done whole.
fn stopped_everywhere<T: std::fmt::Debug>(c: &Connection, change: impl Fn() -> Result<T>) -> T {
    let before = whole(c);
    // Stopped just before its commit, all its writes done.
    let tx = c.unchecked_transaction().unwrap();
    change().unwrap();
    tx.rollback().unwrap();
    assert_eq!(whole(c), before, "stopped before its commit");
    c.execute_batch("CREATE TEMP TABLE IF NOT EXISTS stop (n INTEGER); DELETE FROM stop; INSERT INTO stop VALUES (0);").unwrap();
    let tables = ["notes", "places", "things", "settings", "pages", "thing_marks", "items"];
    for t in tables {
        for on in ["INSERT", "UPDATE", "DELETE"] {
            c.execute_batch(&format!(
                "CREATE TEMP TRIGGER stop_{t}_{on} BEFORE {on} ON main.{t} BEGIN
                   UPDATE stop SET n = n - 1; SELECT RAISE(ABORT, 'stopped') WHERE (SELECT n FROM stop) = 0; END;"
            ))
            .unwrap();
        }
    }
    let mut n = 1;
    let out = loop {
        c.execute("UPDATE stop SET n = ?1", [n]).unwrap();
        match change() {
            Ok(v) => break v,
            Err(e) => {
                assert!(e.contains("stopped"), "{e}");
                assert!(c.is_autocommit(), "a transaction left open at write {n}");
                assert_eq!(whole(c), before, "stopped at write {n}");
                n += 1;
            }
        }
        assert!(n < 500);
    };
    assert!(n > 1, "it wrote nothing");
    for t in tables {
        for on in ["INSERT", "UPDATE", "DELETE"] {
            c.execute_batch(&format!("DROP TRIGGER stop_{t}_{on}")).unwrap();
        }
    }
    out
}

/// Where a note shows, as the board reads it (waiting.cases.json): "inbox", "main", "board:3",
/// "home:3" (a board's own note on no board); put away: "archive", "trash", "gone", or
/// "with:…" (inside the board it left with). An error when nothing would show it.
fn where_of(c: &Connection, id: i64) -> std::result::Result<String, String> {
    let n = get(c, id);
    let t = crate::things::row(c, "note_id = ?1", [id]).unwrap();
    let kind = |p: i64| c.query_row("SELECT kind FROM places WHERE id = ?1 AND space = ?2", params![p, n.space], |r| r.get::<_, String>(0)).optional().unwrap();
    let away = t.as_ref().and_then(|t| t.away.clone());
    let own = t.as_ref().and_then(|t| t.place_id);
    if n.archived {
        let with = t.as_ref().and_then(|t| t.away_with.as_deref()).and_then(|w| serde_json::from_str::<serde_json::Value>(w).ok()).and_then(|w| w["with"].as_str().map(String::from));
        if let Some(board) = with {
            let b = thing_at(c, &board).unwrap().ok_or(format!("{id}: left with a board that isn't there"))?;
            if b.away != away || b.away.is_none() {
                return Err(format!("{id}: left with a board that is elsewhere ({:?}, {away:?})", b.away));
            }
            return Ok(format!("with:{}", b.place_id.unwrap()));
        }
        if let Some(p) = own
            && (kind(p).as_deref() != Some("board-away") || away.is_none())
        {
            return Err(format!("{id}: put away, its board isn't"));
        }
        return Ok(away.unwrap_or("archive".into()));
    }
    if away.is_some() {
        return Err(format!("{id}: live, and marked {away:?}"));
    }
    if db::inbox_of(c, &n.space).unwrap() == Some(id) {
        return if own.is_some() { Err(format!("{id}: a board is the Inbox")) } else { Ok("inbox".into()) };
    }
    if let Some(p) = own
        && kind(p).as_deref() != Some("board")
    {
        return Err(format!("{id}: live, its board isn't"));
    }
    match n.board_id {
        None if t.is_some_and(|t| t.waiting) => Ok("inbox".into()),
        None => Ok("main".into()),
        b if b == own => Ok(format!("home:{}", own.unwrap())),
        Some(b) if kind(b).as_deref() == Some("board") => Ok(format!("board:{b}")),
        _ if own.is_some() => Ok(format!("home:{}", own.unwrap())),
        _ => Ok("main".into()),
    }
}

// ---- Waiting notes ----

#[test]
fn what_waits_is_counted_as_on_the_board() {
    let cases: serde_json::Value = serde_json::from_str(include_str!("../../../src/lib/waiting.cases.json")).unwrap();
    for case in cases["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let c = in_memory();
        for p in case["places"].as_array().unwrap() {
            c.execute(
                "INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)",
                params![p[0].as_i64(), p[1].as_str(), p[2].as_str(), p[3].as_i64(), p[4].as_str()],
            )
            .unwrap();
        }
        for n in case["notes"].as_array().unwrap() {
            c.execute(
                "INSERT INTO notes (id, title, space, palette, color, sort, archived, created_at, board_id) VALUES (?1, ?2, ?3, 'soft', 'Sky', 0, ?4, 0, ?5)",
                params![n[0].as_i64(), n[1].as_str(), n[2].as_str(), n[3].as_bool(), n[4].as_i64()],
            )
            .unwrap();
        }
        for t in case["things"].as_array().unwrap() {
            c.execute(
                "INSERT INTO things (address, note_id, place_id, waiting, away) VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3, ?4)",
                params![t["note"].as_i64(), t["place"].as_i64(), t["waiting"].as_bool().unwrap_or(false), t["away"].as_str()],
            )
            .unwrap();
        }
        for i in case["items"].as_array().unwrap() {
            c.execute(
                "INSERT INTO items (id, note_id, kind, text, parent_id, done_at, sort, created_at) VALUES (?1, ?2, 'task', 'x', ?3, ?4, 0, 0)",
                params![i[0].as_i64(), i[1].as_i64(), i[2].as_i64(), i[3].as_bool().unwrap().then_some(5)],
            )
            .unwrap();
        }
        let count = case["count"]["work"].as_i64().unwrap() + case["count"]["personal"].as_i64().unwrap();
        assert_eq!(db::inbox_count(&c), count, "{name}");
        for (id, at) in case["where"].as_object().unwrap() {
            assert_eq!(where_of(&c, id.parse().unwrap()).unwrap(), at.as_str().unwrap(), "{name}: {id}");
        }
    }
}

#[test]
fn a_waiting_note_is_put_somewhere_and_back_in_the_inbox() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let dune = waiting(&c, "Dune", "work");
    assert_eq!((where_of(&c, dune).unwrap().as_str(), waiting_count(&c)), ("inbox", 1));
    let before = state(&c);
    // On a board: it waits no more.
    let put = stopped_everywhere(&c, || set_home(&c, &[dune], &Home::Board { board: site }, at(0)).map(|a| done(Ok(a))));
    assert_eq!((where_of(&c, dune).unwrap(), waiting_count(&c)), (format!("board:{site}"), 0));
    assert_eq!((put.notes.len(), put.notes[0].board_id, put.things[0].waiting), (1, Some(site), false));
    assert!(put.places.is_none(), "no board changed");
    let after = state(&c);
    // Undo, Redo, Undo.
    let undone = stopped_everywhere(&c, || undo(&c, &put.undo.as_ref().unwrap().what, at(0)).map(|a| done(Ok(a))));
    assert_eq!((state(&c), undone.things[0].waiting), (before.clone(), true));
    let redone = back(&c, &undone);
    assert_eq!(state(&c), after);
    back(&c, &redone);
    assert_eq!(state(&c), before);
    // On the main board, where its board is as empty as in the Inbox: a move all the same.
    let main = done(set_home(&c, &[dune], &Home::Main { space: "work".into() }, at(0)));
    assert_eq!((where_of(&c, dune).unwrap().as_str(), waiting_count(&c)), ("main", 0));
    back(&c, &main);
    assert_eq!(where_of(&c, dune).unwrap(), "inbox");
    // And from a board to the Inbox, of the other space too.
    done(set_home(&c, &[dune], &Home::Board { board: site }, at(0)));
    let sent = done(set_home(&c, &[dune], &Home::Inbox { space: "personal".into() }, at(0)));
    assert_eq!((where_of(&c, dune).unwrap().as_str(), get(&c, dune).space.as_str(), get(&c, dune).board_id), ("inbox", "personal", None));
    back(&c, &sent);
    assert_eq!(where_of(&c, dune).unwrap(), format!("board:{site}"));
    // Where it is already: nothing, and no step.
    let same = done(set_home(&c, &[dune], &Home::Board { board: site }, at(0)));
    assert!(same.undo.is_none() && same.notes.is_empty());
}

#[test]
fn notes_that_never_had_an_address_move_too_several_at_once() {
    let c = fresh();
    let (a, b) = (note(&c, "A", "work", None), note(&c, "B", "personal", None));
    let trip = place(&c, "personal", "board", None, "Trip");
    let before = state(&c);
    let moved = done(set_home(&c, &[a, b, a], &Home::Board { board: trip }, at(0)));
    assert_eq!(moved.notes.len(), 2);
    for id in [a, b] {
        assert_eq!((where_of(&c, id).unwrap(), get(&c, id).space), (format!("board:{trip}"), "personal".into()));
    }
    back(&c, &moved);
    assert_eq!(state(&c), before);
    let sent = done(set_home(&c, &[a, b], &Home::Inbox { space: "work".into() }, at(0)));
    assert_eq!((waiting_count(&c), sent.things.iter().filter(|t| t.waiting).count()), (2, 2));
}

#[test]
fn an_undo_of_a_move_leaves_alone_what_moved_since() {
    let c = fresh();
    let (site, photos) = (place(&c, "work", "board", None, "Website"), place(&c, "work", "board", None, "Photos"));
    let (a, b) = (waiting(&c, "A", "work"), waiting(&c, "B", "work"));
    let put = done(set_home(&c, &[a, b], &Home::Board { board: site }, at(0)));
    done(set_home(&c, &[a], &Home::Board { board: photos }, at(0)));
    let undone = back(&c, &put);
    assert_eq!((where_of(&c, a).unwrap(), where_of(&c, b).unwrap()), (format!("board:{photos}"), "inbox".into()));
    // Its Redo too: A, never taken back, isn't touched.
    back(&c, &undone);
    assert_eq!((where_of(&c, a).unwrap(), where_of(&c, b).unwrap()), (format!("board:{photos}"), format!("board:{site}")));
    // The board it came from is gone: its main board, never a board that isn't there.
    let away = done(set_home(&c, &[b], &Home::Main { space: "work".into() }, at(0)));
    crate::places::delete(&c, site).unwrap();
    back(&c, &away);
    assert_eq!((where_of(&c, b).unwrap().as_str(), get(&c, b).board_id), ("main", None));
    // A note gone for good since: nothing to take back, and no error.
    let last = done(set_home(&c, &[b], &Home::Board { board: photos }, at(0)));
    db::delete_note(&c, b).unwrap();
    assert!(back(&c, &last).undo.is_none());
}

#[test]
fn a_move_that_cant_be_is_refused_whole() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let studio = place(&c, "work", "folder", None, "Studio");
    let a = note(&c, "A", "work", None);
    let inbox = db::inbox_of(&c, "work").unwrap().unwrap();
    let before = whole(&c);
    let go = |ids: &[i64], home: Home| why(set_home(&c, ids, &home, at(0)).unwrap());
    assert_eq!(go(&[a, inbox], Home::Board { board: site }), "inbox");
    assert_eq!(go(&[a], Home::Board { board: 999 }), "gone");
    assert_eq!(go(&[a], Home::Board { board: studio }), "folder");
    assert_eq!(go(&[a], Home::Own), "folder", "not a board's own note");
    assert_eq!(go(&[999], Home::Board { board: site }), "gone");
    assert!(set_home(&c, &[a], &Home::Main { space: "elsewhere".into() }, at(0)).is_err());
    assert_eq!(whole(&c), before);
    // (One of several that is gone doesn't hold the others.)
    done(set_home(&c, &[999, a], &Home::Board { board: site }, at(0)));
    assert_eq!(where_of(&c, a).unwrap(), format!("board:{site}"));
}

#[test]
fn a_waiting_note_put_away_waits_again_when_it_is_back() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let (dune, kept_note) = (waiting(&c, "Dune", "work"), waiting(&c, "Kept", "work"));
    crate::things::trash(&c, &[dune], None, at(0)).unwrap();
    db::update_note(&c, &Note { archived: true, ..get(&c, kept_note) }).unwrap();
    assert_eq!((waiting_count(&c), row_of(&c, dune).waiting), (0, true));
    crate::things::untrash(&c, &[crate::things::Back { id: dune, archived: false, archived_at: None }]).unwrap();
    db::update_note(&c, &Note { archived: false, ..get(&c, kept_note) }).unwrap();
    assert_eq!((waiting_count(&c), where_of(&c, dune).unwrap().as_str()), (2, "inbox"));
    // Deleted with its lines and brought back by Undo (its row stays until the next start).
    let was = get(&c, dune);
    db::delete_note(&c, dune).unwrap();
    db::restore_rows(&c, &[was], &[], &[]).unwrap();
    assert_eq!(where_of(&c, dune).unwrap(), "inbox");
    // Given a board by a save (an older step of the board's): it waits no more.
    let was = get(&c, dune);
    let saved = db::update_note(&c, &Note { board_id: Some(site), ..was.clone() }).unwrap();
    note_saved(&c, &was, &saved).unwrap();
    assert!(!row_of(&c, dune).waiting);
    // So with `set_note_board`, also to the main board, where nothing else tells them apart.
    let n = crate::places::set_note_board(&c, kept_note, None).unwrap();
    assert_eq!((n.board_id, where_of(&c, kept_note).unwrap().as_str(), waiting_count(&c)), (None, "main", 0));
}

/// A card that is a board too goes to the other space with the board, and everything in it.
#[test]
fn a_card_that_is_a_board_takes_it_to_the_other_space() {
    let c = fresh();
    let studio = place(&c, "work", "folder", None, "Studio");
    let site = place(&c, "work", "board", Some(studio), "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    let a = note(&c, "A", "work", Some(site));
    let trip = place(&c, "personal", "board", None, "Trip");
    // From home to a board of its space, then home again, by its own board or the Inbox too
    // (a board never waits in the Inbox).
    let hub = place(&c, "work", "board", None, "Hub");
    done(set_home(&c, &[own.id], &Home::Board { board: hub }, at(0)));
    assert_eq!(where_of(&c, own.id).unwrap(), format!("board:{hub}"));
    for home in [Home::Own, Home::Board { board: site }, Home::Inbox { space: "work".into() }] {
        done(set_home(&c, &[own.id], &Home::Board { board: hub }, at(0)));
        done(set_home(&c, &[own.id], &home, at(0)));
        assert_eq!(where_of(&c, own.id).unwrap(), format!("home:{site}"), "{home:?}");
    }
    let before = state(&c);
    let moved = stopped_everywhere(&c, || set_home(&c, &[own.id], &Home::Board { board: trip }, at(0)).map(|a| done(Ok(a))));
    let p = crate::places::get(&c, site).unwrap();
    assert_eq!((p.space.as_str(), p.parent_id), ("personal", None));
    assert_eq!((get(&c, own.id).space.as_str(), where_of(&c, own.id).unwrap()), ("personal", format!("board:{trip}")), "where it was dropped");
    assert_eq!((get(&c, a).space.as_str(), where_of(&c, a).unwrap()), ("personal", format!("board:{site}")));
    assert!(moved.places.as_ref().is_some_and(|p| p.iter().any(|p| p.id == site && p.space == "personal")));
    let undone = back(&c, &moved);
    assert_eq!(state(&c), before);
    back(&c, &undone);
    assert_eq!(get(&c, a).space, "personal");
    // The same by `set_note_board`.
    let n = crate::places::set_note_board(&c, own.id, Some(hub)).unwrap();
    assert_eq!((n.space.as_str(), n.board_id, get(&c, a).space.as_str()), ("work", Some(hub), "work"));
}
