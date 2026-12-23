// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The door of kinds and details: what it takes and refuses, stopped anywhere, taken back and
//! done again.

use super::door::{undo, write};
use super::*;
use crate::calc::studio::{undo as take_back, *};
use crate::db::{self, create_note};
use crate::pages;
use crate::vault::address_for;
use rusqlite::params;
use serde_json::{Value as Json, json};

fn say(v: ValueRef) -> String {
    match v {
        ValueRef::Null => "-".into(),
        ValueRef::Integer(n) => n.to_string(),
        ValueRef::Real(n) => format!("{n:?}"),
        ValueRef::Text(t) | ValueRef::Blob(t) => format!("'{}'", String::from_utf8_lossy(t)),
    }
}

/// `is` as it should be, or what differs.
fn the_same(c: &Connection, want: &[String], when: &str) {
    let is = shown(c);
    let (more, less): (Vec<_>, Vec<_>) = (is.iter().filter(|x| !want.contains(x)).collect(), want.iter().filter(|x| !is.contains(x)).collect());
    assert!(is == want, "{when}\ntoo much: {more:#?}\nmissing: {less:#?}");
}

/// What the person sees of the vault, as text: kinds, details and values that are there, boards,
/// notes, writing, results. (Not the revisions, nor what was taken out and waits its 30 days.)
fn shown(c: &Connection) -> Vec<String> {
    let mut out = vec![];
    for sql in [
        "SELECT 'kind', id, name, symbol, place_id, sort FROM kinds WHERE gone_at IS NULL ORDER BY id",
        "SELECT 'field', id, kind, name, type, options, sort, quiet FROM fields WHERE gone_at IS NULL ORDER BY id",
        "SELECT 'detail', address, field, num, text FROM details ORDER BY address, field",
        "SELECT 'link', field, src, dst FROM detail_links ORDER BY field, src, sort, dst",
        "SELECT 'page', address, kind, details, holds, doc FROM pages WHERE kind IS NOT NULL OR details > 0 OR holds > 0 ORDER BY address",
        "SELECT 'place', id, name, space, parent_id FROM places ORDER BY id",
        "SELECT 'note', id, title, space, board_id, archived FROM notes ORDER BY id",
        "SELECT 'result', address, field, num, text, err FROM results ORDER BY address, field",
    ] {
        let mut st = c.prepare(sql).unwrap();
        let n = st.column_count();
        let mut rows = st.query([]).unwrap();
        while let Some(r) = rows.next().unwrap() {
            out.push((0..n).map(|i| say(r.get_ref(i).unwrap())).collect::<Vec<_>>().join(" "));
        }
    }
    out
}

/// Everything in the vault's tables, to the last column.
fn whole(c: &Connection) -> Vec<String> {
    let mut out = shown(c);
    for table in ["kinds", "fields", "pages", "things", "detail_links", "settings", "temp.calc_marks"] {
        let mut st = c.prepare(&format!("SELECT * FROM {table}")).unwrap();
        let n = st.column_count();
        let mut rows = st.query([]).unwrap();
        while let Some(r) = rows.next().unwrap() {
            out.push((0..n).map(|i| say(r.get_ref(i).unwrap())).collect::<Vec<_>>().join(" "));
        }
    }
    out
}

/// `change` stopped at each of its writes in turn (a full disk, a crash): each time nothing at all
/// is changed and no transaction is left open. Then done whole.
fn stopped_everywhere(c: &Connection, change: impl Fn() -> Result<Answer<Changed>>) -> Changed {
    let before = whole(c);
    let tx = c.unchecked_transaction().unwrap();
    ok(change().unwrap());
    tx.rollback().unwrap();
    assert_eq!(whole(c), before, "stopped just before its commit");
    c.execute_batch("CREATE TEMP TABLE IF NOT EXISTS stop (n INTEGER); DELETE FROM stop; INSERT INTO stop VALUES (0)").unwrap();
    // (Not `results`: the calculations failing never stops a change.)
    let tables = ["notes", "places", "things", "settings", "pages", "kinds", "fields", "details", "detail_links"];
    let each = |f: &dyn Fn(&str, &str) -> String| tables.iter().flat_map(|t| ["INSERT", "UPDATE", "DELETE"].map(|on| f(t, on))).collect::<String>();
    c.execute_batch(&each(&|t, on| {
        format!("CREATE TEMP TRIGGER stop_{t}_{on} BEFORE {on} ON main.{t} BEGIN UPDATE stop SET n = n - 1; SELECT RAISE(ABORT, 'stopped') WHERE (SELECT n FROM stop) = 0; END;")
    }))
    .unwrap();
    let mut n = 1;
    let done = loop {
        c.execute("UPDATE stop SET n = ?1", [n]).unwrap();
        match change() {
            Ok(a) => break ok(a),
            Err(e) => {
                assert!(e.contains("stopped") && c.is_autocommit(), "write {n}: {e}");
                assert_eq!(whole(c), before, "stopped at write {n}");
                n += 1;
            }
        }
    };
    assert!(n > 1, "it wrote nothing");
    c.execute_batch(&each(&|t, on| format!("DROP TRIGGER temp.stop_{t}_{on};"))).unwrap();
    done
}

const BOOKS: &str = r#"{"format":1,"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"All of them"}]}]}"#;

fn first_book(note: i64) -> Json {
    json!([
        { "do": "kind_make", "id": id("Book"), "name": " Book ", "symbol": "book", "sort": 0, "home": { "make": { "space": "work", "name": "Books" }, "page": { "base_rev": 0, "doc": BOOKS } } },
        make("Book.Author", "text", json!({})),
        make("Book.Rating", "number", json!({ "decimals": 1 })),
        make("Book.Stars", "calc", json!({ "calc": { "do": "*", "of": [{ "own": id("Book.Rating") }, { "n": 2 }] } })),
        { "do": "give", "of": { "note": note }, "kind": id("Book") },
        { "do": "cell", "of": { "note": note }, "field": id("Book.Author"), "cell": "Frank Herbert" },
        { "do": "cell", "of": { "note": note }, "field": id("Book.Rating"), "cell": 4.5 }
    ])
}

fn patches(of: Json) -> Vec<Patch> {
    serde_json::from_value(of).unwrap()
}

/// The first Book and its board, one step: whole or nothing, undone whole, done again the same.
#[test]
fn the_first_book_and_its_board_are_one_step() {
    let c = open();
    let dune = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    let before = shown(&c);
    let patches = patches(first_book(dune.id));
    let made = stopped_everywhere(&c, || write(&c, &patches, lk()));
    let a = made.rows[0].address.clone();
    assert_eq!((made.kinds[0].name.as_str(), made.kinds[0].symbol.as_str(), made.fields.len(), made.rows.len()), ("Book", "book", 3, 1));
    assert_eq!(made.rows[0].cells[&id("Book.Stars")], Cell::Num(9.0), "with its calculation");
    assert_eq!(made.results.len(), 1);
    let board = made.places.as_ref().unwrap().iter().find(|p| p.name == "Books").unwrap().id;
    assert_eq!(made.kinds[0].place_id, Some(board));
    let own = made.notes.iter().find(|n| n.title == "Books").unwrap();
    assert_eq!((own.board_id, pages::read(&c, own.id).unwrap().unwrap().doc.as_str()), (Some(board), BOOKS));
    let page = made.pages.iter().find(|p| p.address == a).unwrap();
    assert_eq!((page.kind.as_deref(), page.krev, page.details), (Some(id("Book").as_str()), 1, 2));
    assert!(made.pages.iter().any(|p| p.note == own.id));
    let after = shown(&c);
    let step = made.undo.unwrap();
    assert_eq!(step.by, "kinds");
    // Taken back: the board and its note go, the kind and its details are out.
    let undone = stopped_everywhere(&c, || undo(&c, &step.what, lk()));
    assert_eq!(shown(&c), before);
    assert_eq!(undone.gone_notes, [own.id]);
    assert!(undone.places.is_some() && undone.kinds[0].gone_at.is_some());
    assert!(undone.rows[0].cells.is_empty());
    // And again, the same to the last word, then back once more.
    let again = stopped_everywhere(&c, || undo(&c, &undone.undo.as_ref().unwrap().what, lk()));
    assert_eq!(shown(&c), after);
    take_back(&c, &again);
    assert_eq!(shown(&c), before);
}

/// Something of that kind made since, or a note on its board: the Undo leaves them all.
#[test]
fn undoing_the_first_book_leaves_what_came_since() {
    let c = open();
    let [dune, other] = ["Dune", "Other"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
    let made = ok(write(&c, &patches(first_book(dune.id)), lk()).unwrap());
    let kind_row = json!([{ "do": "give", "of": { "note": other.id }, "kind": id("Book") }, { "do": "cell", "of": { "note": other.id }, "field": id("Book.Author"), "cell": "Someone" }]);
    ok(write(&c, &patches(kind_row), lk()).unwrap());
    take_back(&c, &made);
    assert_eq!(kinds(&c).unwrap().iter().filter(|k| k.gone_at.is_none()).count(), 1, "still the other's");
    assert!(fields(&c).unwrap().iter().all(|f| f.gone_at.is_none()));
    assert!(crate::places::list(&c).unwrap().iter().any(|p| p.name == "Books"));
    assert_eq!(rows(&c, &ListOf::Kind(id("Book"))).unwrap().len(), 1, "but Dune is a plain note again");
    // A board with a note put on it stays; its kind, nobody's, goes.
    let c = open();
    let dune = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    let made = ok(write(&c, &patches(first_book(dune.id)), lk()).unwrap());
    let board = made.kinds[0].place_id.unwrap();
    ok(crate::vault::set_home(&c, &[dune.id], &Home::Board { board }, lk()).unwrap());
    take_back(&c, &made);
    assert!(kinds(&c).unwrap()[0].gone_at.is_some());
    assert_eq!(db::get_note(&c, dune.id).unwrap().board_id, Some(board));
    assert_eq!(crate::places::list(&c).unwrap().len(), 1);
}

/// "Books" is there already: used, its writing kept and its list put back out by an Undo. A name
/// that can't be had ("Work"; a folder called so) never stops the first of a kind.
#[test]
fn a_board_there_already_is_used() {
    let c = open();
    let board = crate::places::create(&c, "work", "board", None, "Books", None).unwrap().id;
    let home = |page: Json| json!([{ "do": "kind_make", "id": id("Book"), "name": "Book", "symbol": "book", "sort": 0, "home": { "place": board, "page": page } }]);
    let made = ok(write(&c, &patches(home(json!({ "base_rev": 0, "doc": BOOKS }))), lk()).unwrap());
    let own = made.notes[0].id;
    assert_eq!(pages::read(&c, own).unwrap().unwrap().doc, BOOKS);
    let back = take_back(&c, &made);
    assert!(!pages::read(&c, own).unwrap().unwrap().doc.contains("All of them"));
    take_back(&c, &back);
    assert_eq!(pages::read(&c, own).unwrap().unwrap().doc, BOOKS);
    assert_eq!(crate::places::list(&c).unwrap().len(), 1, "never doubled");
    // Its page saved by someone else meanwhile: refused as the writing's door refuses.
    let recipe = json!([{ "do": "kind_make", "id": id("Recipe"), "name": "Recipe", "symbol": "", "sort": 0, "home": { "place": board, "page": { "base_rev": 0, "doc": BOOKS } } }]);
    let before = whole(&c);
    assert_eq!(no(write(&c, &patches(recipe), lk()).unwrap()).0, "stale");
    assert_eq!(whole(&c), before);
    for (wanted, got) in [("Work", "Work (2)"), ("Shelf", "Shelf (2)")] {
        crate::places::create(&c, "work", "folder", None, "Shelf", None).ok();
        let make = json!([{ "do": "kind_make", "id": id(wanted), "name": wanted, "symbol": "", "sort": 0, "home": { "make": { "space": "work", "name": wanted }, "page": { "base_rev": 0, "doc": BOOKS } } }]);
        let made = ok(write(&c, &patches(make), lk()).unwrap());
        assert!(made.places.unwrap().iter().any(|p| p.name == got && p.kind == "board"), "{got}");
    }
}

/// "Books" gone for good, then wanted again: another board is made for the same kind, its list on its
/// page, whole or nothing; taken back, the kind has none again. One in the Trash keeps no name from it.
#[test]
fn a_kind_without_its_board_is_given_another() {
    let c = open();
    let dune = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    let made = ok(write(&c, &patches(first_book(dune.id)), lk()).unwrap());
    let old = made.kinds[0].place_id.unwrap();
    ok(crate::vault::put_away_place(&c, old, "trash", false, lk()).unwrap());
    let before = shown(&c);
    let again = patches(json!([{ "do": "kind_set", "id": id("Book"), "home": { "make": { "space": "work", "name": "Books" }, "page": { "base_rev": 0, "doc": BOOKS } } }]));
    let change = stopped_everywhere(&c, || write(&c, &again, lk()));
    let new = change.kinds[0].place_id.unwrap();
    assert_ne!(new, old);
    assert!(change.places.as_ref().unwrap().iter().any(|p| p.id == new && p.name == "Books" && p.kind == "board"));
    let own = change.notes.iter().find(|n| n.board_id == Some(new)).unwrap();
    assert_eq!(pages::read(&c, own.id).unwrap().unwrap().doc, BOOKS);
    let after = shown(&c);
    let back = stopped_everywhere(&c, || undo(&c, &change.undo.as_ref().unwrap().what, lk()));
    assert_eq!(shown(&c), before);
    assert_eq!(back.kinds[0].place_id, Some(old), "and its own, put back, is its own again");
    take_back(&c, &back);
    assert_eq!(shown(&c), after);
}

/// "Add" in a list: the note made, then told what it is. Taken back, the note goes for good; done
/// again, it is back under its old id, a Book as before.
#[test]
fn a_book_added_taken_back_and_done_again_is_a_book() {
    let c = open();
    kind(&c, "Book");
    let n = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    let given = ok(write(&c, &patches(json!([{ "do": "give", "of": { "note": n.id }, "kind": id("Book") }])), lk()).unwrap());
    let back = take_back(&c, &given);
    let (_, trashed) = crate::remove_note(&c, n.id, false, lk()).unwrap();
    assert!(!trashed && rows(&c, &ListOf::Kind(id("Book"))).unwrap().is_empty());
    crate::put_back(&c, std::slice::from_ref(&n), &[], &[]).unwrap();
    take_back(&c, &back);
    assert_eq!(rows(&c, &ListOf::Kind(id("Book"))).unwrap().len(), 1);
}

/// Book → Recipe: the note moves with it, one step; changed back, the Book's details show again.
#[test]
fn another_kind_and_another_home_are_one_step() {
    let c = open();
    let [books, recipes] = ["Books", "Recipes"].map(|n| crate::places::create(&c, "work", "board", None, n, None).unwrap().id);
    kind(&c, "Book");
    kind(&c, "Recipe");
    field(&c, "Book.Author", "text", json!({}));
    let (a, note) = thing(&c, "Book", "Dune");
    set(&c, &a, "Book.Author", json!("Frank"));
    ok(crate::vault::set_home(&c, &[note], &Home::Board { board: books }, lk()).unwrap());
    let before = shown(&c);
    let change = patches(json!([{ "do": "give", "of": { "address": a }, "kind": id("Recipe") }, { "do": "home", "notes": [note], "home": { "at": "board", "board": recipes } }]));
    let moved = stopped_everywhere(&c, || write(&c, &change, lk()));
    assert_eq!((moved.notes[0].board_id, get(&c, &a, "Book.Author")), (Some(recipes), words("Frank")), "nothing is lost");
    assert_eq!(no(set_as(&c, &a, "Book.Author", json!("Other"))).0, "gone", "hidden: not its detail now");
    let after = shown(&c);
    let back = stopped_everywhere(&c, || undo(&c, &moved.undo.as_ref().unwrap().what, lk()));
    assert_eq!(shown(&c), before);
    take_back(&c, &back);
    assert_eq!(shown(&c), after);
    // A place that can't take it refuses all of it.
    let change = json!([{ "do": "give", "of": { "address": a }, "kind": id("Book") }, { "do": "home", "notes": [note], "home": { "at": "board", "board": 999 } }]);
    assert_eq!(no(write(&c, &patches(change), lk()).unwrap()).0, "gone");
    assert_eq!(shown(&c), after);
}

#[test]
fn each_type_takes_its_values_and_no_others() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    let before = whole(&c);
    for (of, cell, why) in [
        ("Project.Price", json!("5"), "type"),
        ("Project.Price", json!(["a"]), "type"),
        ("Project.Paid", json!("yes"), "type"),
        ("Project.Deadline", json!("2026-02-30"), "type"),
        ("Project.Deadline", json!("tomorrow"), "type"),
        ("Project.Deadline", json!(5), "type"),
        ("Project.Status", json!("0000000c"), "type"),
        ("Project.Note", json!(5), "type"),
        ("Project.Note", json!("x".repeat(10_001)), "limit"),
        ("Project.Client", json!("a"), "type"),
        ("Project.Client", json!([brochure]), "type"),
        ("Project.Client", json!(["0".repeat(32)]), "gone"),
        ("Client.City", json!("Lyon"), "gone"),
        ("Project.Nothing", json!(1), "gone"),
    ] {
        assert_eq!(no(set_as(&c, &website, of, cell.clone())).0, why, "{of}: {cell}");
        assert_eq!(whole(&c), before, "{of}: {cell}: a refusal leaves nothing");
    }
    let (other, _) = thing(&c, "Client", "Lyon Cycles");
    assert_eq!(no(set_as(&c, &website, "Project.Client", json!([atelier, other]))).0, "type", "a link to one thing only");
    for (of, cell, now) in [
        ("Project.Price", json!(12.5), Some(Cell::Num(12.5))),
        ("Project.Price", json!(0), Some(Cell::Num(0.0))),
        ("Project.Price", json!(null), None),
        ("Project.Paid", json!(1), Some(Cell::Num(1.0))),
        ("Project.Paid", json!(0), None),
        ("Project.Status", json!("0000000b 0000000a"), words("0000000b 0000000a")),
        ("Project.Note", json!(" a\nb "), words(" a\nb ")),
        ("Project.Note", json!("  "), None),
        ("Project.Client", json!([other, other]), Some(Cell::Links(vec![other.clone()]))),
        ("Project.Client", json!([]), None),
        ("Project.Client", json!(null), None),
    ] {
        set(&c, &website, of, cell.clone());
        assert_eq!(get(&c, &website, of), now, "{of}: {cell}");
        assert!(set(&c, &website, of, cell).undo.is_none(), "{of}: what is so already makes no step");
    }
    let filled: i64 = c.query_row("SELECT details FROM pages WHERE address = ?1", [&website], |r| r.get(0)).unwrap();
    assert_eq!(filled, 4, "hours, rate, deadline, status");
}

/// An older Dobo deletes the note of a page it doesn't know: it comes back under its name of now.
#[test]
fn a_change_keeps_the_name_its_note_would_come_back_under() {
    let Studio { c, website, note, .. } = studio();
    // (Written too: pages.rs `repair` brings those back.)
    c.execute("UPDATE pages SET holds = 1, last_name = 'Old', last_space = '', last_board = 5 WHERE address = ?1", [&website]).unwrap();
    set(&c, &website, "Project.Price", json!(7));
    let last = |col: &str| c.query_row(&format!("SELECT CAST(COALESCE({col}, '-') AS TEXT) FROM pages WHERE address = ?1"), [&website], |r| r.get::<_, String>(0)).unwrap();
    assert_eq!((last("last_name"), last("last_space"), last("last_board")), ("Website".into(), "work".into(), "-".into()));
    c.execute("DELETE FROM notes WHERE id = ?1", [note]).unwrap();
    db::migrate(&c).unwrap();
    let back = crate::vault::thing_at(&c, &website).unwrap().unwrap();
    assert_eq!((back.away.as_deref(), db::get_note(&c, back.note_id.unwrap()).unwrap().title), (Some("trash"), "Website".to_string()));
    right(&c, noon(), "back in the Trash");
    assert_eq!(num(&c, &website, "Project.Price"), 7.0);
}

#[test]
fn what_has_no_page_or_is_away_is_refused() {
    let Studio { c, website, note, .. } = studio();
    crate::ensure_inbox(&c, "work").unwrap();
    let inbox = db::inbox_of(&c, "work").unwrap().unwrap();
    let folder = crate::places::create(&c, "work", "folder", None, "Studio", None).unwrap().id;
    let give = |of: Json| write(&c, &patches(json!([{ "do": "give", "of": of, "kind": id("Project") }])), lk()).unwrap();
    for (of, why) in [(json!({ "note": inbox }), "inbox"), (json!({ "place": folder }), "folder"), (json!({ "note": 999 }), "gone"), (json!({ "place": 999 }), "gone"), (json!({ "address": "x" }), "gone")] {
        assert_eq!(no(give(of.clone())).0, why, "{of}");
    }
    crate::things::trash(&c, &[note], None, lk()).unwrap();
    assert_eq!(no(set_as(&c, &website, "Project.Price", json!(1))).0, "away");
    assert_eq!(no(write(&c, &patches(json!([{ "do": "give", "of": { "note": note }, "kind": null }])), lk()).unwrap()).0, "away");
    let (other, _) = thing(&c, "Project", "Other");
    let see = make("Project.See", "link", json!({ "to": null, "back": null, "many": true }));
    ok(write(&c, &patches(json!([see])), lk()).unwrap());
    assert_eq!(no(set_as(&c, &other, "Project.See", json!([website]))).0, "away");
    // A board can be one: its own note is made by it.
    let board = crate::places::create(&c, "work", "board", None, "Site", None).unwrap().id;
    let made = ok(give(json!({ "place": board })));
    assert_eq!((made.notes.len(), made.notes[0].board_id, made.rows.len()), (1, Some(board), 1));
    assert!(address_for(&c, &Ref::Place(board)).unwrap().done().unwrap().thing.note_id.is_some());
}

/// The other side of a link says which things name this one.
#[test]
fn a_link_is_written_from_both_sides() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    calc(&c, "Client.Billed", "sum(Projects.Price)");
    let (cycles, _) = thing(&c, "Client", "Lyon Cycles");
    let before = shown(&c);
    // Website leaves Atelier for Cycles: a project has one client.
    let changed = set(&c, &cycles, "Client.Projects", json!([website]));
    assert_eq!(get(&c, &website, "Project.Client"), Some(Cell::Links(vec![cycles.clone()])));
    assert_eq!(get(&c, &atelier, "Client.Projects"), Some(Cell::Links(vec![brochure.clone()])));
    assert_eq!((num(&c, &atelier, "Client.Billed"), num(&c, &cycles, "Client.Billed")), (990.0, 1920.0));
    let mut told: Vec<&String> = changed.rows.iter().map(|r| &r.address).collect();
    let mut want = vec![&atelier, &website, &cycles];
    told.sort();
    want.sort();
    assert_eq!(told, want, "all three are told");
    take_back(&c, &changed);
    assert_eq!(shown(&c), before);
    // Emptied from this side: nobody's.
    set(&c, &atelier, "Client.Projects", json!(null));
    assert_eq!((get(&c, &website, "Project.Client"), get(&c, &brochure, "Project.Client")), (None, None));
    assert_eq!(no(set_as(&c, &atelier, "Client.Projects", json!([cycles]))).0, "type");
}

/// An Undo takes back what it did, and leaves what was changed since.
#[test]
fn an_undo_leaves_what_changed_since() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    let (cycles, _) = thing(&c, "Client", "Lyon Cycles");
    let both = ok(write(
        &c,
        &patches(json!([
            { "do": "cell", "of": { "address": website }, "field": id("Project.Price"), "cell": 1 },
            { "do": "cell", "of": { "address": website }, "field": id("Project.Hours"), "cell": 2 },
            { "do": "cell", "of": { "address": website }, "field": id("Project.Client"), "cell": [cycles] },
            { "do": "field_set", "id": id("Project.Rate"), "name": "Tarif", "quiet": true }
        ])),
        lk(),
    )
    .unwrap());
    set(&c, &website, "Project.Price", json!(3));
    set(&c, &website, "Project.Client", json!([]));
    ok(write(&c, &patches(json!([{ "do": "field_set", "id": id("Project.Rate"), "name": "Day rate" }])), lk()).unwrap());
    let back = take_back(&c, &both);
    assert_eq!((num(&c, &website, "Project.Price"), num(&c, &website, "Project.Hours")), (3.0, 32.0));
    assert_eq!(get(&c, &website, "Project.Client"), None, "let go since: not given back to anyone");
    let rate = fields(&c).unwrap().into_iter().find(|f| f.id == id("Project.Rate")).unwrap();
    assert_eq!((rate.name.as_str(), rate.quiet), ("Day rate", false));
    // Nothing of it left to take back: no step, nothing written.
    take_back(&c, &back);
    set(&c, &website, "Project.Hours", json!(9));
    let was = whole(&c);
    assert!(take_back(&c, &take_back(&c, &set(&c, &brochure, "Project.Hours", json!(1)))).undo.is_some());
    set(&c, &brochure, "Project.Hours", json!(18));
    assert_eq!(whole(&c).len(), was.len());
    // A thing gone for good meanwhile is left gone.
    let named = set(&c, &website, "Project.Client", json!([cycles]));
    let emptied = set(&c, &website, "Project.Client", json!([]));
    c.execute("DELETE FROM notes WHERE title = 'Lyon Cycles'", []).unwrap();
    c.execute("DELETE FROM things WHERE address = ?1", [&cycles]).unwrap();
    take_back(&c, &emptied);
    assert_eq!(get(&c, &website, "Project.Client"), None);
    assert!(named.undo.is_some() && num(&c, &atelier, "Client.Discount") == 10.0);
}

/// A calculation changed, another made to read it, the first taken back: that would go round.
#[test]
fn an_undo_never_makes_a_loop_nor_two_of_one_name() {
    let Studio { c, website, .. } = studio();
    calc(&c, "Project.Cost", "Price");
    calc(&c, "Project.Net", "Cost + 1");
    let first = ok(calc_as(&c, "Project.Net", "Hours"));
    calc(&c, "Project.Cost", "Net");
    let before = whole(&c);
    assert_eq!(no(undo(&c, &first.undo.unwrap().what, lk()).unwrap()), ("round", vec!["Project › Net".into(), "Project › Cost".into(), "Project › Net".into()]));
    assert_eq!((whole(&c), num(&c, &website, "Project.Cost")), (before, 32.0));
    let out = ok(write(&c, &patches(json!([{ "do": "field_set", "id": id("Project.Spare"), "gone": true }])), lk()).unwrap());
    field(&c, "Project.spare", "text", json!({}));
    assert_eq!(no(undo(&c, &out.undo.unwrap().what, lk()).unwrap()), ("name", vec!["Spare".into()]));
}

#[test]
fn kinds_and_details_have_names_of_their_own_and_ids_the_page_made() {
    let Studio { c, .. } = studio();
    let before = whole(&c);
    let mut bad_id = make("Project.New", "text", json!({}));
    bad_id["id"] = json!("short");
    let mut taken = make("Project.New", "text", json!({}));
    taken["id"] = json!(id("Client"));
    let many: Vec<Json> = (0..1001).map(|i| json!({ "id": format!("{i:08x}"), "name": format!("c{i}") })).collect();
    let twice = json!([{ "id": "00000001", "name": "Late" }, { "id": "00000002", "name": "late" }]);
    for (patch, why) in [
        (json!({ "do": "kind_make", "id": id("k"), "name": "project", "symbol": "", "sort": 0, "home": null }), "name"),
        (json!({ "do": "kind_make", "id": id("k"), "name": "  ", "symbol": "", "sort": 0, "home": null }), "name"),
        (json!({ "do": "kind_make", "id": id("k"), "name": "x".repeat(81), "symbol": "", "sort": 0, "home": null }), "name"),
        (json!({ "do": "kind_set", "id": id("Client"), "name": "Project" }), "name"),
        (json!({ "do": "kind_set", "id": id("None"), "name": "X" }), "gone"),
        (json!({ "do": "kind_set", "id": id("Client"), "place": 999 }), "gone"),
        (bad_id, "id"),
        (taken, "id"),
        (make("Project.price", "text", json!({})), "name"),
        (make("Nothing.Price", "text", json!({})), "gone"),
        (make("Project.New", "picture", json!({})), "newer"),
        (make("Project.New", "number", json!({ "decimals": 11 })), "type"),
        (make("Project.New", "choice", json!({ "choices": many })), "limit"),
        (make("Project.New", "choice", json!({ "choices": twice })), "name"),
        (make("Project.New", "choice", json!({ "choices": [{ "id": "1", "name": "A" }] })), "id"),
        (make("Project.New", "link", json!({ "to": id("None"), "back": null })), "gone"),
        (make("Project.New", "link", json!({ "to": id("Client"), "back": id("Client.New") })), "id"),
        (make("Client.New", "back", json!({ "of": id("Project.Client") })), "id"),
        (make("Project.New", "calc", json!({})), "unread"),
        (make("Project.New", "calc", json!({ "calc": { "own": id("Client.City") } })), "gone"),
        (make("Project.New", "calc", json!({ "calc": { "do": "+", "of": [{ "own": id("Project.Note") }, { "n": 1 }] } })), "type"),
        (json!({ "do": "field_set", "id": id("Client.Projects"), "type": "text" }), "type"),
        (json!({ "do": "field_set", "id": id("Project.Price"), "type": "calc" }), "unread"),
    ] {
        assert_eq!(no(write(&c, &patches(json!([patch])), lk()).unwrap()).0, why, "{patch}");
        assert_eq!(whole(&c), before, "{patch}");
    }
    // The same name in another kind, or as one taken out, is free. A newer Dobo's keys are kept.
    ok(write(&c, &patches(json!([make("Client.Price", "number", json!({ "unit": " €", "later": 5 })), { "do": "field_set", "id": id("Client.Price"), "options": { "unit": null } }])), lk()).unwrap());
    assert_eq!(fields(&c).unwrap().into_iter().find(|f| f.id == id("Client.Price")).unwrap().options, json!({ "later": 5 }));
    // Two names exchanged in one call.
    let change = json!([{ "do": "kind_set", "id": id("Client"), "name": "Project" }, { "do": "kind_set", "id": id("Project"), "name": "Client" }]);
    ok(write(&c, &patches(change), lk()).unwrap());
}

/// No more kinds and details than a backup takes back (backup.rs), those taken out among them.
#[test]
fn there_are_never_more_than_a_backup_takes() {
    let c = open();
    kind(&c, "Book");
    let many = |n: i64| format!("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < {n})");
    c.execute_batch(&format!("{} INSERT INTO kinds (id, name, gone_at) SELECT printf('%032x', i), 'K' || i, 5 FROM n", many(998))).unwrap();
    c.execute_batch(&format!("{} INSERT INTO fields (id, kind, name, type) SELECT printf('%032x', i + 5000), '{}', 'F' || i, 'text' FROM n", many(9_999), id("Book"))).unwrap();
    let a_kind = |name: &str| json!([{ "do": "kind_make", "id": id(name), "name": name, "symbol": "", "sort": 0, "home": null }]);
    let one = |patch: Json| write(&c, &patches(patch), lk()).unwrap();
    ok(one(a_kind("Last")));
    ok(one(json!([make("Book.Last", "text", json!({}))])));
    let before = whole(&c);
    assert_eq!(no(one(a_kind("More"))).0, "limit");
    assert_eq!(no(one(json!([make("Book.More", "text", json!({}))]))).0, "limit");
    assert_eq!(whole(&c), before);
}

/// A link taken out takes its other side along, and both come back; made words, then a link again,
/// what it named is there still.
#[test]
fn a_link_and_its_other_side_go_and_come_together() {
    let Studio { c, atelier, website, .. } = studio();
    let there = || fields(&c).unwrap().iter().filter(|f| f.gone_at.is_none() && (f.id == id("Client.Projects") || f.id == id("Project.Client"))).count();
    let set_it = |patch: Json| ok(write(&c, &patches(json!([patch])), lk()).unwrap());
    let named = || (get(&c, &website, "Project.Client"), get(&c, &atelier, "Client.Projects").is_some());
    let before = (there(), named());
    let out = set_it(json!({ "do": "field_set", "id": id("Project.Client"), "gone": true }));
    assert_eq!((there(), out.fields.len()), (0, 2));
    set_it(json!({ "do": "field_set", "id": id("Project.Client"), "gone": false }));
    assert_eq!((there(), named()), before);
    let out = set_it(json!({ "do": "field_set", "id": id("Project.Client"), "type": "text" }));
    assert_eq!((there(), named()), (1, (None, false)));
    take_back(&c, &out);
    assert_eq!((there(), named()), before);
    set_it(json!({ "do": "field_set", "id": id("Project.Client"), "type": "text" }));
    set_it(json!({ "do": "field_set", "id": id("Project.Client"), "type": "link" }));
    assert_eq!((there(), named()), before, "a type changed and back");
}

/// A choice renamed: what Search keeps of the things that hold it is read again, theirs alone.
#[test]
fn a_choice_renamed_is_read_again_by_search() {
    let Studio { c, website, brochure, .. } = studio();
    let krev = |a: &str| c.query_row("SELECT krev FROM pages WHERE address = ?1", [a], |r| r.get::<_, i64>(0)).unwrap();
    let (w, b) = (krev(&website), krev(&brochure));
    let choices = json!({ "choices": [{ "id": "0000000a", "name": "Overdue" }, { "id": "0000000b", "name": "On time" }] });
    let changed = ok(write(&c, &patches(json!([{ "do": "field_set", "id": id("Project.Status"), "options": choices }])), lk()).unwrap());
    assert_eq!((krev(&website), krev(&brochure)), (w + 1, b));
    assert_eq!(changed.pages.iter().map(|p| &p.address).collect::<Vec<_>>(), [&website], "search.rs touches those");
    take_back(&c, &changed);
    ok(write(&c, &patches(json!([{ "do": "kind_set", "id": id("Project"), "gone": true }])), lk()).unwrap());
    assert_eq!((krev(&website), krev(&brochure)), (w + 3, b), "a kind out: its words go too");
}

/// Hundreds of random calls, each taken back, done again, and left: what is seen is each time
/// exactly what it was.
#[test]
fn anything_done_is_undone_and_done_again() {
    let Studio { c, atelier, website, brochure, note } = studio();
    calc(&c, "Project.Cost", "Hours × Rate");
    calc(&c, "Client.Billed", "sum(Projects.Cost where Paid)");
    calc(&c, "Client.Late", "count(Projects where Status = \"Late\")");
    let (cycles, _) = thing(&c, "Client", "Lyon Cycles");
    let board = crate::places::create(&c, "work", "board", None, "Site", None).unwrap().id;
    let mut d = Dice(0xfeed_beef);
    let (mut done, mut refusals, mut n) = (0, 0, 0);
    while done < 400 {
        let call: Vec<Json> = (0..1 + d.roll(4))
            .map(|_| {
                n += 1;
                let project = d.one(&[&website, &brochure]).to_string();
                let cell = |of: &str, cell: Json| json!({ "do": "cell", "of": { "address": project }, "field": id(of), "cell": cell });
                match d.roll(16) {
                    0 => cell("Project.Price", json!(d.0 as f64 / 1e16)),
                    1 => cell("Project.Paid", json!(d.roll(2))),
                    2 => cell("Project.Deadline", json!(format!("2026-12-{:02}", 1 + d.roll(31)))),
                    3 => cell("Project.Status", json!(d.one(&[json!("0000000a"), json!("0000000b"), json!(null)]))),
                    4 => cell("Project.Client", json!(d.one(&[vec![], vec![&atelier], vec![&cycles]]))),
                    5 => json!({ "do": "cell", "of": { "address": d.one(&[&atelier, &cycles]) }, "field": id("Client.Projects"), "cell": d.one(&[vec![], vec![&website], vec![&website, &brochure]]) }),
                    6 => json!({ "do": "give", "of": { "address": project }, "kind": d.one(&[Some(id("Project")), Some(id("Project")), Some(id("Client")), None]) }),
                    7 => json!({ "do": "field_set", "id": id(d.one(&["Project.Price", "Project.Client", "Project.Status", "Client.Billed"])), "gone": d.chance(50) }),
                    8 => json!({ "do": "kind_set", "id": id("Project"), "gone": d.chance(30), "symbol": d.one(&["book", "star"]) }),
                    9 => json!({ "do": "field_set", "id": id("Project.Hours"), "type": d.one(&["number", "text"]), "sort": d.roll(9) }),
                    10 => json!({ "do": "field_set", "id": id("Project.Status"), "options": { "choices": d.one(&[json!([]), json!([{ "id": "0000000a", "name": "Overdue" }]), json!([{ "id": "0000000a", "name": "Late" }, { "id": "0000000b", "name": "On time" }])]) } }),
                    11 => make(&format!("Project.New {n}"), d.one(&["text", "number", "date"]), json!({})),
                    12 => json!({ "do": "kind_make", "id": id(&format!("Kind {n}")), "name": format!("Kind {n}"), "symbol": "", "sort": n,
                        "home": { "make": { "space": "work", "name": format!("Board {n}") }, "page": { "base_rev": 0, "doc": BOOKS } } }),
                    13 => json!({ "do": "home", "notes": [note], "home": d.one(&[json!({ "at": "board", "board": board }), json!({ "at": "main", "space": "personal" }), json!({ "at": "inbox", "space": "work" })]) }),
                    14 => json!({ "do": "field_set", "id": id("Project.Rate"), "name": d.one(&["Rate", "Tarif", "Price"]) }),
                    _ => json!({ "do": "field_set", "id": id("Project.Cost"), "options": { "calc": d.one(&[json!({ "own": id("Project.Price") }), json!({ "do": "*", "of": [{ "own": id("Project.Hours") }, { "n": 2 }] })]) } }),
                }
            })
            .collect();
        let before = shown(&c);
        let Answer::Yes { it: changed, .. } = write(&c, &patches(json!(call)), lk()).unwrap() else {
            refusals += 1;
            assert_eq!(shown(&c), before, "{call:#?}");
            continue;
        };
        done += 1;
        let after = shown(&c);
        right(&c, noon(), "done");
        if changed.undo.is_none() {
            assert_eq!(after, before, "{call:#?}");
            continue;
        }
        let back = take_back(&c, &changed);
        the_same(&c, &before, &format!("taken back: {call:#?}"));
        right(&c, noon(), "taken back");
        if back.undo.is_some() {
            let again = take_back(&c, &back);
            the_same(&c, &after, &format!("done again: {call:#?}"));
            if d.chance(40) {
                take_back(&c, &again);
                the_same(&c, &before, &format!("taken back again: {call:#?}"));
            }
        }
    }
    println!("{done} calls, {refusals} refused");
}

/// Audit 1, N4: a value kept from before its detail's type changed reads the same on the page, in
/// a calculation and in Search, and nothing of it is rewritten: the type it had brings it back.
#[test]
fn a_value_of_the_type_before_reads_the_same_everywhere() {
    let Studio { c, atelier, website, .. } = studio();
    calc(&c, "Client.States", "join(Projects.Status)");
    calc(&c, "Project.Seen", "words(Status, \"|\", Hours)");
    let file = || c.prepare("SELECT num, text FROM details WHERE field IN (?1, ?2) ORDER BY field, address").unwrap().query_map([id("Project.Status"), id("Project.Hours")], |r| Ok((r.get::<_, Option<f64>>(0)?, r.get::<_, Option<String>>(1)?))).unwrap().map(|r| r.unwrap()).collect::<Vec<_>>();
    let kept = file();
    let put = |of: Json| write(&c, &patches(of), lk()).unwrap();
    let typ = |f: &str, t: &str| ok(put(json!([{ "do": "field_set", "id": id(f), "type": t, "options": {} }])));
    let found = |of: &str| words_of(&c, &website).unwrap().into_iter().find(|w| w.0 == id(of)).map(|w| w.1);
    let krev = || c.query_row("SELECT krev FROM pages WHERE address = ?1", [&website], |r| r.get::<_, i64>(0)).unwrap();
    for t in ["text", "web"] {
        typ("Project.Status", t);
        let was = krev();
        typ("Project.Hours", t);
        assert_eq!(krev(), was + 1, "Search reads it again");
        assert_eq!((get(&c, &website, "Project.Status"), get(&c, &website, "Project.Hours")), (words("Late"), words("32")));
        assert_eq!((get(&c, &atelier, "Client.States"), get(&c, &website, "Project.Seen")), (words("Late"), words("Late|32")));
        assert_eq!((found("Project.Status"), found("Project.Hours")), (Some("Late".into()), Some("32".into())));
        typ("Project.Status", "choice");
        typ("Project.Hours", "number");
    }
    // Where it can't be read, its words are told, never its code, and it counts for nothing.
    typ("Project.Status", "number");
    assert_eq!((get(&c, &website, "Project.Status"), found("Project.Status")), (words("Late"), None));
    typ("Project.Status", "choice");
    typ("Project.Hours", "date");
    assert_eq!((get(&c, &website, "Project.Hours"), get(&c, &website, "Project.Seen")), (words("32"), words("Late|")));
    typ("Project.Hours", "number");
    assert_eq!(get(&c, &website, "Project.Status"), words("0000000a"));
    assert_eq!(file(), kept, "nothing rewritten");
    // A choice no longer there when the type changes has no words; what is typed since is as typed.
    ok(put(json!([{ "do": "field_set", "id": id("Project.Status"), "options": { "choices": [{ "id": "0000000b", "name": "On time" }] } }])));
    let out = typ("Project.Status", "text");
    assert_eq!((get(&c, &website, "Project.Status"), found("Project.Status")), (None, None));
    set(&c, &website, "Project.Status", json!("0000000d"));
    assert_eq!((get(&c, &website, "Project.Status"), found("Project.Status")), (words("0000000d"), Some("0000000d".into())));
    take_back(&c, &out);
    let of = |t: &str| fields(&c).unwrap().into_iter().find(|f| f.id == id("Project.Status")).unwrap().typ == t;
    assert!(of("choice"));
    right(&c, noon(), "types");
}

/// Words typed while a detail was a text that look like a choice's id (a phone number, a date, an
/// order's number) are words, whatever its type was meanwhile.
#[test]
fn words_that_look_like_a_choices_id_stay_words() {
    let Studio { c, website, brochure, .. } = studio();
    field(&c, "Project.Order", "text", json!({}));
    set(&c, &website, "Project.Order", json!("12345678"));
    set(&c, &brochure, "Project.Order", json!("20261221"));
    let typ = |t: &str, o: Json| ok(write(&c, &patches(json!([{ "do": "field_set", "id": id("Project.Order"), "type": t, "options": o }])), lk()).unwrap());
    typ("choice", json!({ "choices": [{ "id": "0000000a", "name": "Yes" }] }));
    typ("text", json!({}));
    assert_eq!((get(&c, &website, "Project.Order"), get(&c, &brochure, "Project.Order")), (words("12345678"), words("20261221")));
    assert!(words_of(&c, &website).unwrap().contains(&(id("Project.Order"), "12345678".into())));
    set(&c, &brochure, "Project.Order", json!("12345678"));
    assert_eq!(get(&c, &brochure, "Project.Order"), words("12345678"), "typed again");
}

/// A choice taken out of its list has no words any more, wherever it was taken out: while others
/// stay, with the list given anew as the detail is made a choice again, or before another is. Put
/// back in the list, it has its name again.
#[test]
fn a_choice_taken_out_is_never_read_as_its_code() {
    let Studio { c, website, brochure, .. } = studio();
    field(&c, "Project.Mood", "choice", json!({ "choices": [{ "id": "0000000a", "name": "Good" }, { "id": "0000000b", "name": "Bad" }] }));
    set(&c, &website, "Project.Mood", json!("0000000a"));
    set(&c, &brochure, "Project.Mood", json!("0000000b"));
    let put = |of: Json| ok(write(&c, &patches(json!([of])), lk()).unwrap());
    let typ = |t: &str, o: Json| put(json!({ "do": "field_set", "id": id("Project.Mood"), "type": t, "options": o }));
    let both = || (get(&c, &website, "Project.Mood"), get(&c, &brochure, "Project.Mood"));
    // One of the two, then words, then again a choice with a list of its own.
    typ("choice", json!({ "choices": [{ "id": "0000000b", "name": "Bad" }] }));
    typ("text", json!({}));
    assert_eq!(both(), (None, words("Bad")));
    typ("choice", json!({ "choices": [{ "id": "0000000c", "name": "Fine" }] }));
    typ("text", json!({}));
    assert_eq!(both(), (None, None));
    typ("number", json!({}));
    typ("text", json!({}));
    assert_eq!(both(), (None, None));
    // The first one in the list again.
    typ("choice", json!({ "choices": [{ "id": "0000000a", "name": "Good" }] }));
    typ("text", json!({}));
    assert_eq!(both(), (words("Good"), None));
    // Held by nothing when it went, then held again (an Undo of another window).
    set(&c, &website, "Project.Mood", Json::Null);
    typ("choice", json!({ "choices": [] }));
    c.execute("INSERT INTO details (address, field, text) VALUES (?1, ?2, '0000000a')", [&website, &id("Project.Mood")]).unwrap();
    typ("text", json!({}));
    assert_eq!(both(), (None, None));
}

/// A damaged link in the file never takes its kind's list away.
#[test]
fn one_damaged_link_never_takes_a_whole_list_away() {
    let Studio { c, brochure, .. } = studio();
    assert_eq!(c.execute("UPDATE detail_links SET dst = CAST(x'42ff' AS TEXT) WHERE field = ?1 AND src = ?2", [&id("Project.Client"), &brochure]).unwrap(), 1);
    assert_eq!(rows(&c, &ListOf::Kind(id("Project"))).map(|r| r.len()), Ok(2));
}

/// Audit 1, N7: one row of a damaged file (options that aren't JSON, a name that isn't words)
/// never stops another kind or detail from being made, read or changed.
#[test]
fn one_damaged_row_never_stops_the_others() {
    let Studio { c, atelier, website, .. } = studio();
    let odd = |name: &str, kind: &str, options: &str| c.execute("INSERT INTO fields (id, kind, name, type, options) VALUES (?1, ?2, CAST(?3 AS TEXT), 'calc', ?4)", rusqlite::params![id(name), id(kind), &b"B\xff"[..], options]).unwrap();
    odd("odd", "Client", "not json");
    odd("odder", "Client", "[1]");
    c.execute("UPDATE kinds SET name = CAST(?2 AS TEXT) WHERE id = ?1", rusqlite::params![id("Client"), &b"Cl\xffient"[..]]).unwrap();
    kind(&c, "Book");
    set(&c, &atelier, "Client.City", json!("Paris"));
    calc(&c, "Project.Cost", "Hours × Rate");
    assert_eq!(num(&c, &website, "Project.Cost"), 1920.0);
    assert!(kinds(&c).unwrap().iter().any(|k| k.name == "Cl\u{fffd}ient"));
    assert_eq!(why_not(&c, &atelier, "odd"), "unread");
    let kept: String = c.query_row("SELECT options FROM fields WHERE id = ?1", [id("odd")], |r| r.get(0)).unwrap();
    assert_eq!(kept, "not json", "left as it is");
}

/// Audit 3, K5: the kind a link names taken out, the rest of the link can still be changed; another
/// link can't be given that kind, and what it names can be taken off.
#[test]
fn a_link_to_a_kind_that_is_gone_can_still_be_changed() {
    let Studio { c, website, .. } = studio();
    let f = fields(&c).unwrap().into_iter().find(|f| f.id == id("Project.Client")).unwrap();
    ok(write(&c, &patches(json!([{ "do": "kind_set", "id": id("Client"), "gone": true }])), lk()).unwrap());
    let options = |of: &str, options: Json| write(&c, &patches(json!([{ "do": "field_set", "id": of, "options": options }])), lk()).unwrap();
    let mut many = f.options.clone();
    many["many"] = json!(true);
    ok(options(&f.id, many));
    assert_eq!(no(write(&c, &patches(json!([make("Project.Other", "link", json!({ "to": id("Client"), "back": null, "many": false }))])), lk()).unwrap()).0, "gone");
    set(&c, &website, "Project.Client", Json::Null);
    assert_eq!(get(&c, &website, "Project.Client"), None);
}

/// Full audit, T1: a detail's type changed tells every thing that holds it how it reads now, and so do
/// the Undo and the Redo: a list open meanwhile never goes on with what it said under the other type.
#[test]
fn a_type_changed_tells_all_that_hold_it() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    let typ = |f: &str, t: &str| ok(write(&c, &patches(json!([{ "do": "field_set", "id": id(f), "type": t }])), lk()).unwrap());
    let told = |ch: &Changed, when: &str| {
        for r in rows(&c, &ListOf::Kind(id("Project"))).unwrap() {
            assert_eq!(ch.rows.iter().find(|x| x.address == r.address).map(|x| &x.cells), Some(&r.cells), "{when}");
        }
    };
    set(&c, &brochure, "Project.Hours", json!(7));
    for t in ["tick", "number", "text", "number", "date", "choice", "number"] {
        let ch = typ("Project.Hours", t);
        told(&ch, t);
        let back = take_back(&c, &ch);
        told(&back, &format!("{t}, taken back"));
        told(&take_back(&c, &back), &format!("{t}, done again"));
    }
    assert_eq!(get(&c, &website, "Project.Hours"), Some(Cell::Num(32.0)));
    // (A link too: both its ends.)
    let ch = typ("Project.Client", "text");
    told(&ch, "a link made words");
    assert!(ch.rows.iter().any(|r| r.address == atelier && !r.cells.contains_key(&id("Client.Projects"))), "the other side");
    let back = take_back(&c, &ch);
    told(&back, "a link again");
    assert!(back.rows.iter().any(|r| r.address == atelier && r.cells.contains_key(&id("Client.Projects"))));
    right(&c, noon(), "types");
}

/// Full audit, T2: with a detail's type, what its things hold is written as the page read it: one step,
/// and its Undo gives every value back as it was typed, also on what is in the Trash or is something
/// else by now. What isn't given stays as it is; a value of another type is refused, and all with it.
#[test]
fn what_is_there_is_read_again_with_its_type() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    field(&c, "Project.Pages", "text", json!({}));
    for (a, t) in [(&website, "412"), (&brochure, "about 300")] {
        set(&c, a, "Project.Pages", json!(t));
    }
    let (note, _) = put_in_trash(&c, "Project.Pages", "12,5");
    let held = |f: &str| rows(&c, &ListOf::Field(id(f))).unwrap().into_iter().map(|r| (r.address, r.cells[&id(f)].clone())).collect::<BTreeMap<_, _>>();
    let before = held("Project.Pages");
    assert_eq!(before.len(), 3, "the Trash too");
    assert_eq!(before[&note], Cell::Text("12,5".into()));
    let was = shown(&c);
    let read = |cells: Json| patches(json!([{ "do": "field_set", "id": id("Project.Pages"), "type": "number" }, { "do": "reread", "field": id("Project.Pages"), "cells": cells }]));
    assert_eq!(no(write(&c, &read(json!([[website, "412"]])), lk()).unwrap()).0, "type");
    assert_eq!(shown(&c), was, "all or nothing");
    let all = read(json!([[website, 412], [note, 12.5], [atelier, 9], ["nobody", 3]]));
    let ch = stopped_everywhere(&c, || write(&c, &all, lk()));
    assert_eq!((get(&c, &website, "Project.Pages"), get(&c, &brochure, "Project.Pages")), (Some(Cell::Num(412.0)), words("about 300")));
    assert_eq!(held("Project.Pages").keys().collect::<Vec<_>>(), before.keys().collect::<Vec<_>>(), "nothing given to what held nothing");
    assert_eq!(held("Project.Pages")[&note], Cell::Num(12.5));
    right(&c, noon(), "read again");
    let back = take_back(&c, &ch);
    the_same(&c, &was, "taken back");
    assert_eq!(held("Project.Pages"), before);
    take_back(&c, &back);
    assert_eq!(held("Project.Pages")[&note], Cell::Num(12.5));
}

/// A Project in the Trash that holds these words there: its address, its note.
fn put_in_trash(c: &Connection, field: &str, words: &str) -> (String, i64) {
    let n = create_note(c, "Thrown away", "work", "soft", "Butter").unwrap();
    let address = ok(address_for(c, &Ref::Note(n.id)).unwrap()).thing.address;
    ok(write(c, &patches(json!([{ "do": "give", "of": { "note": n.id }, "kind": id("Project") }, { "do": "cell", "of": { "note": n.id }, "field": id(field), "cell": words }])), lk()).unwrap());
    crate::things::trash(c, &[n.id], None, lk()).unwrap();
    (address, n.id)
}

/// Full audit, T3: the unit of a calculation that can't be worked out any more (what it reads is words
/// now) can still be changed: only another calculation is looked at again.
#[test]
fn a_unit_is_never_refused_for_what_the_calculation_reads() {
    let Studio { c, .. } = studio();
    calc(&c, "Project.Cost", "Hours × Rate");
    let put = |of: Json| write(&c, &patches(json!([of])), lk()).unwrap();
    ok(put(json!({ "do": "field_set", "id": id("Project.Rate"), "type": "text" })));
    let options = |c: &Connection| fields(c).unwrap().into_iter().find(|f| f.id == id("Project.Cost")).unwrap().options;
    let mut to = options(&c);
    to["unit"] = json!(" $");
    to["by_hand"] = json!(["unit"]);
    ok(put(json!({ "do": "field_set", "id": id("Project.Cost"), "options": to })));
    assert_eq!((&options(&c)["unit"], &options(&c)["by_hand"]), (&json!(" $"), &json!(["unit"])));
    // (Chosen by hand no more: left out, it goes.)
    to.as_object_mut().unwrap().remove("by_hand");
    ok(put(json!({ "do": "field_set", "id": id("Project.Cost"), "options": to })));
    assert_eq!(options(&c).get("by_hand"), None);
    to["calc"] = json!({ "do": "*", "of": [{ "own": id("Project.Rate") }, { "n": 3 }] });
    assert_eq!(no(put(json!({ "do": "field_set", "id": id("Project.Cost"), "options": to }))).0, "type");
}

/// What a link brings back comes in the order it was made, wherever it is read, however it was linked and
/// whatever the calculations read it by.
#[test]
fn what_names_a_thing_comes_in_the_order_it_was_made() {
    let Studio { c, .. } = studio();
    calc(&c, "Client.All", "join(Projects)");
    let (client, _) = thing(&c, "Client", "Lune");
    let names = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
    let made: Vec<(String, i64)> = names.iter().map(|n| thing(&c, "Project", n)).collect();
    for (a, _) in made.iter().rev() {
        set(&c, a, "Project.Client", json!([client]));
    }
    let made_in: Vec<String> = made.iter().map(|(a, _)| a.clone()).collect();
    let all = |when: &str| {
        assert_eq!(get(&c, &client, "Client.Projects"), Some(Cell::Links(made_in.clone())), "{when}");
        assert_eq!(get(&c, &client, "Client.All"), words(&names.join(", ")), "{when}");
        right(&c, noon(), when);
        let from = crate::links::linked_from(&c, &client).unwrap();
        assert_eq!(from.iter().map(|l| l.src.clone().unwrap()).collect::<Vec<_>>(), made_in, "{when}");
    };
    all("linked one by one");
    // From the other side, in one go and in another order; then a note moved on the board.
    set(&c, &client, "Client.Projects", json!(null));
    set(&c, &client, "Client.Projects", json!([made_in[5], made_in[2], made_in[7], made_in[0], made_in[1], made_in[6], made_in[3], made_in[4]]));
    all("from the other side");
    c.execute("UPDATE notes SET sort = -5 WHERE id = ?1", [made[6].1]).unwrap();
    all("one moved on the board");
}

fn save_doc(c: &Connection, note: i64, doc: &str) {
    let rev = pages::read(c, note).unwrap().unwrap().rev;
    assert!(matches!(pages::save(c, note, rev, doc, noon()).unwrap(), pages::SaveAnswer::Saved { .. }));
}

/// A kind's board goes with its Undo, and a board used gets its page back, whatever way its list was looked at
/// since (sorted, a column's width, that undone or not); one written on, or with words on its Wall, stays.
#[test]
fn a_kinds_board_goes_unless_something_was_made_on_it() {
    let list = |more: &str| format!(r#"{{"format":1,"type":"doc","content":[{{"type":"list","attrs":{{"id":"b1","of":{{"kind":"{}"}}{more}}}}}]}}"#, id("Book"));
    let sorted = list(r#","sort":[{"by":"name","down":true}],"where":[],"columns":[{"col":"name","w":300}]"#);
    let made_doc = list("");
    let with_words = format!(r#"{}, {{"type":"paragraph","attrs":{{"id":"b2"}},"content":[{{"type":"text","text":"To lend"}}]}}]}}"#, made_doc.strip_suffix("]}").unwrap());
    let an_empty_line = format!(r#"{}, {{"type":"paragraph","attrs":{{"id":"b2"}}}}]}}"#, made_doc.strip_suffix("]}").unwrap());
    let named = list(r#","name":"To read""#);
    for used in [false, true] {
        for (saves, goes) in [
            (vec![&sorted, &made_doc], true),
            (vec![&sorted], true),
            (vec![&an_empty_line], true),
            (vec![&with_words], false),
            (vec![&with_words, &made_doc], true),
            (vec![&named], false),
        ] {
            let c = open();
            let there = used.then(|| crate::places::create(&c, "work", "board", None, "Books", None).unwrap().id);
            let page = json!({ "base_rev": 0, "doc": made_doc });
            let home = there.map_or_else(|| json!({ "make": { "space": "work", "name": "Books" }, "page": page }), |p| json!({ "place": p, "page": page }));
            let made = ok(write(&c, &patches(json!([{ "do": "kind_make", "id": id("Book"), "name": "Book", "symbol": "book", "sort": 0, "home": home }])), lk()).unwrap());
            let own = made.notes[0].id;
            for doc in &saves {
                save_doc(&c, own, doc);
            }
            let last = pages::read(&c, own).unwrap().unwrap().doc;
            let back = take_back(&c, &made);
            let page = pages::read(&c, own).unwrap();
            let when = format!("used {used}, {saves:?}");
            assert!(kinds(&c).unwrap()[0].gone_at.is_some(), "{when}");
            if used {
                assert_eq!(page.unwrap().doc.contains("list"), !goes, "{when}");
            } else {
                assert_eq!((page.is_none(), crate::places::list(&c).unwrap().is_empty()), (goes, goes), "{when}");
            }
            // Done again: as it was last seen.
            take_back(&c, &back);
            assert_eq!(pages::read(&c, own).unwrap().unwrap().doc, last, "{when}");
        }
    }
    // Made with nothing on its page: gone, and back.
    for nothing in ["", r#","content":[{"type":"hardBreak"}]"#] {
        let c = open();
        let doc = format!(r#"{{"format":1,"type":"doc","content":[{{"type":"paragraph"{nothing}}}]}}"#);
        let home = json!({ "make": { "space": "work", "name": "Books" }, "page": { "base_rev": 0, "doc": doc } });
        let made = ok(write(&c, &patches(json!([{ "do": "kind_make", "id": id("Book"), "name": "Book", "symbol": "book", "sort": 0, "home": home }])), lk()).unwrap());
        let back = take_back(&c, &made);
        assert!(crate::places::list(&c).unwrap().is_empty(), "{doc}");
        take_back(&c, &back);
        assert_eq!(crate::places::list(&c).unwrap().len(), 1, "{doc}");
    }
    // Words on its Wall are something made.
    let c = open();
    let dune = create_note(&c, "Dune", "work", "soft", "Butter").unwrap();
    let made = ok(write(&c, &patches(first_book(dune.id)), lk()).unwrap());
    let board = made.kinds[0].place_id.unwrap();
    let at = crate::wall::stamp();
    c.execute(
        "INSERT INTO wall_items (id, board, kind, text, x, y, w, h, created_at, spot_at, z_at, body_at, gone_at) VALUES (?1, ?2, 'text', 'Mine', 0, 0, 9, 9, 0, ?3, ?3, ?3, ?3)",
        params![crate::wall::ulid(), board.to_string(), at],
    )
    .unwrap();
    take_back(&c, &made);
    assert_eq!(crate::places::list(&c).unwrap().len(), 1);
}

/// A board called "Inbox" is "Inbox (2)" once it has a note of its own (vault.rs `own_note`): what gave it one
/// tells the board, or the tree went on saying "Inbox" till the next start.
#[test]
fn a_board_given_its_note_tells_its_new_name() {
    let kind = json!({ "do": "kind_make", "id": id("Book"), "name": "Book", "symbol": "book", "sort": 0, "home": null });
    let hours = json!({ "do": "field_make", "id": id("Hours"), "kind": id("Book"), "name": "Hours", "type": "number", "options": {}, "sort": 0, "quiet": false });
    let page = json!({ "base_rev": 0, "doc": r#"{"format":1,"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Mine"}]}]}"# });
    for name in ["Inbox", "Site"] {
        for way in ["a kind", "a kind's home"] {
            let c = open();
            ok(write(&c, &patches(json!([kind, hours])), lk()).unwrap());
            let board = crate::places::create(&c, "work", "board", None, name, None).unwrap().id;
            let patch = match way {
                "a kind" => json!({ "do": "give", "of": { "place": board }, "kind": id("Book") }),
                _ => json!({ "do": "kind_make", "id": id("Film"), "name": "Film", "symbol": "book", "sort": 1, "home": { "place": board, "page": page } }),
            };
            let made = ok(write(&c, &patches(json!([patch])), lk()).unwrap());
            let now = crate::places::list(&c).unwrap();
            let told = made.places.as_ref().map(|p| p[0].name.clone());
            assert_eq!((now[0].name.as_str(), told), if name == "Inbox" { ("Inbox (2)", Some("Inbox (2)".into())) } else { ("Site", None) }, "{way}");
            // (Its note there: nothing more to tell.)
            if way == "a kind" {
                let again = ok(write(&c, &patches(json!([{ "do": "cell", "of": { "place": board }, "field": id("Hours"), "cell": 3 }])), lk()).unwrap());
                assert!(again.places.is_none());
            }
        }
    }
}
