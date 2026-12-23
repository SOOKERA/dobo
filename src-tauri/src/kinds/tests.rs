// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Kinds and details: read, changed, taken back, gone for good.

use super::*;
use crate::db::{self, create_note};
use crate::things::{DAY, TRASH_DAYS};
use crate::vault::{address_for, own_note};
use serde_json::json;

fn in_memory() -> Connection {
    db::open(std::path::Path::new(":memory:")).unwrap()
}

fn lk(now: i64) -> Look {
    Look { now, run: 1, mono: now }
}

/// What the page sends is read as it is meant: each patch, and `null` told from "left out".
#[test]
fn the_patches_are_read_as_the_page_sends_them() {
    let all: Vec<Patch> = serde_json::from_value(serde_json::json!([
        { "do": "kind_make", "id": "k", "name": "Book", "symbol": "book", "sort": 0, "home": { "make": { "space": "work", "name": "Books" }, "page": { "base_rev": 0, "doc": "{}" } } },
        { "do": "kind_make", "id": "k", "name": "Book", "symbol": "book", "sort": 0, "home": { "place": 3, "page": null } },
        { "do": "kind_set", "id": "k", "place": null },
        { "do": "kind_set", "id": "k", "gone": true },
        { "do": "field_make", "id": "f", "kind": "k", "name": "Author", "type": "text", "options": {}, "sort": 0, "quiet": false },
        { "do": "field_set", "id": "f", "type": "number" },
        { "do": "give", "of": { "note": 4 }, "kind": "k" },
        { "do": "cell", "of": { "place": 4 }, "field": "f", "cell": 5 },
        { "do": "cell", "of": { "address": "a" }, "field": "f", "cell": ["b", "c"] },
        { "do": "cell", "of": { "note": 4 }, "field": "f", "cell": null },
        { "do": "home", "notes": [4], "home": { "at": "board", "board": 3 } },
        { "do": "kind_set", "id": "k", "home": { "make": { "space": "work", "name": "Books" }, "page": { "base_rev": 0, "doc": "{}" } } }
    ]))
    .unwrap();
    assert!(matches!(&all[0], Patch::KindMake { home: Some(KindHome::Make { make, .. }), .. } if make.name == "Books"));
    assert!(matches!(&all[1], Patch::KindMake { home: Some(KindHome::Place { place: 3, page: None }), .. }));
    assert!(matches!(&all[2], Patch::KindSet { place: Some(None), gone: None, .. }));
    assert!(matches!(&all[3], Patch::KindSet { place: None, gone: Some(true), .. }));
    assert!(matches!(&all[5], Patch::FieldSet { typ: Some(t), name: None, .. } if t == "number"));
    assert!(matches!(&all[7], Patch::Cell { of: Ref::Place(4), cell: Some(Cell::Num(n)), .. } if *n == 5.0));
    assert!(matches!(&all[8], Patch::Cell { cell: Some(Cell::Links(l)), .. } if l.len() == 2));
    assert!(matches!(&all[9], Patch::Cell { cell: None, .. }));
    assert!(matches!(&all[11], Patch::KindSet { place: None, home: Some(KindHome::Make { .. }), .. }));
    assert!(matches!(&all[10], Patch::Home { home: Home::Board { board: 3 }, .. }));
    assert_eq!(serde_json::to_value(Cell::Err { err: "zero".into() }).unwrap(), serde_json::json!({ "err": "zero" }));
    assert!(matches!(serde_json::from_value::<ListOf>(serde_json::json!({ "kind": "k" })).unwrap(), ListOf::Kind(_)));
}

#[test]
fn kinds_and_details_are_read_with_those_removed() {
    let c = in_memory();
    c.execute_batch(
        "INSERT INTO kinds (id, name, symbol, sort, gone_at) VALUES ('b', 'Book', 'book', 1, NULL), ('a', 'Recipe', 'recipe', 0, 9);
         INSERT INTO fields (id, kind, name, type, options, quiet) VALUES ('f', 'b', 'Price', 'number', '{\"unit\":\" €\"}', 1), ('g', 'b', 'Odd', 'text', 'not json', 0);",
    )
    .unwrap();
    let k = kinds(&c).unwrap();
    assert_eq!(k.iter().map(|k| (k.name.as_str(), k.gone_at)).collect::<Vec<_>>(), [("Recipe", Some(9)), ("Book", None)]);
    let f = fields(&c).unwrap();
    assert_eq!((f[0].options["unit"].as_str(), f[0].quiet), (Some(" €"), true));
    assert_eq!(f[1].options, serde_json::json!({}));
}

/// An id as the page makes one, readable here: the hex of `name`, filled up.
fn id(name: &str) -> String {
    let mut hex: String = name.bytes().map(|b| format!("{b:02x}")).collect();
    while hex.len() < 32 {
        hex.push('0');
    }
    hex[..32].into()
}

/// The world of the sketches, put in by hand: kinds, details, one client with two projects.
struct World {
    c: Connection,
    client: String,
    website: String,
    logo: String,
}

fn field(c: &Connection, kind: &str, name: &str, typ: &str, options: serde_json::Value, sort: f64) {
    c.execute("INSERT INTO fields (id, kind, name, type, options, sort) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", rusqlite::params![id(name), id(kind), name, typ, options.to_string(), sort]).unwrap();
}

fn thing(c: &Connection, name: &str, kind: Option<&str>) -> String {
    let n = create_note(c, name, "work", "soft", "Butter").unwrap();
    let a = address_for(c, &Ref::Note(n.id)).unwrap().done().unwrap().thing.address.clone();
    crate::pages::ensure(c, &a).unwrap();
    c.execute("UPDATE pages SET kind = ?2 WHERE address = ?1", [Some(a.clone()), kind.map(id)]).unwrap();
    a
}

fn put(c: &Connection, a: &str, f: &str, num: Option<f64>, text: Option<&str>) {
    c.execute("INSERT OR REPLACE INTO details (address, field, num, text) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![a, id(f), num, text]).unwrap();
    count_filled(c, a).unwrap();
}

fn world() -> World {
    let c = in_memory();
    c.execute("INSERT INTO kinds (id, name) VALUES (?1, 'Client'), (?2, 'Project')", [id("Client!"), id("Project!")]).unwrap();
    field(&c, "Project!", "Price", "number", json!({ "unit": " €" }), 0.0);
    field(&c, "Project!", "Status", "choice", json!({ "choices": [{ "id": "00000001", "name": "Late" }, { "id": "00000002", "name": "On time" }] }), 1.0);
    field(&c, "Project!", "Site", "web", json!({}), 2.0);
    field(&c, "Project!", "Notes", "text", json!({}), 3.0);
    field(&c, "Project!", "Total", "calc", json!({ "calc": { "own": id("Price") } }), 4.0);
    field(&c, "Project!", "Client", "link", json!({ "to": id("Client!"), "back": id("Projects"), "many": false }), 5.0);
    field(&c, "Client!", "Projects", "back", json!({ "of": id("Client") }), 0.0);
    let (client, website, logo) = (thing(&c, "Atelier Bois", Some("Client!")), thing(&c, "Website", Some("Project!")), thing(&c, "Logo", Some("Project!")));
    put(&c, &website, "Price", Some(1920.0), None);
    put(&c, &website, "Status", None, Some("00000002"));
    put(&c, &website, "Site", None, Some("https://example.org"));
    put(&c, &website, "Notes", None, Some("Frank Herbert"));
    for p in [&website, &logo] {
        c.execute("INSERT INTO detail_links (field, src, dst) VALUES (?1, ?2, ?3)", [&id("Client"), p, &client]).unwrap();
        count_filled(&c, p).unwrap();
    }
    c.execute("INSERT INTO results (address, field, num) VALUES (?1, ?2, 1920)", [&website, &id("Total")]).unwrap();
    World { c, client, website, logo }
}

fn cells(c: &Connection, a: &str) -> BTreeMap<String, Cell> {
    details_of(c, &Ref::Address(a.into())).unwrap().map(|r| r.cells).unwrap_or_default()
}

fn filled(c: &Connection, a: &str) -> i64 {
    c.query_row("SELECT details FROM pages WHERE address = ?1", [a], |r| r.get(0)).unwrap()
}

fn krev(c: &Connection, a: &str) -> i64 {
    c.query_row("SELECT krev FROM pages WHERE address = ?1", [a], |r| r.get(0)).unwrap()
}

#[test]
fn a_kinds_rows_hold_everything_filled_and_both_sides_of_a_link() {
    let World { c, client, website, logo } = world();
    let projects = rows(&c, &ListOf::Kind(id("Project!"))).unwrap();
    assert_eq!(projects.len(), 2);
    let w = projects.iter().find(|r| r.address == website).unwrap();
    assert_eq!(w.cells[&id("Price")], Cell::Num(1920.0));
    assert_eq!(w.cells[&id("Status")], Cell::Text("00000002".into()));
    assert_eq!(w.cells[&id("Client")], Cell::Links(vec![client.clone()]));
    assert_eq!(w.cells[&id("Total")], Cell::Num(1920.0), "a calculation's result");
    assert_eq!(cells(&c, &client)[&id("Projects")], Cell::Links(vec![website.clone(), logo.clone()]), "the other side, the first made first");
    assert_eq!((filled(&c, &website), filled(&c, &client)), (5, 0), "a link is its own side's");
    // Archived: in. In the Trash, or told to go for good: out.
    let note = |a: &str| crate::vault::thing_at(&c, a).unwrap().unwrap().note_id.unwrap();
    c.execute("UPDATE notes SET archived = 1 WHERE id = ?1", [note(&logo)]).unwrap();
    assert_eq!(rows(&c, &ListOf::Kind(id("Project!"))).unwrap().len(), 2);
    for away in ["trash", "gone"] {
        c.execute("UPDATE things SET away = ?2 WHERE address = ?1", [&logo, away]).unwrap();
        assert_eq!(rows(&c, &ListOf::Kind(id("Project!"))).unwrap().len(), 1, "{away}");
    }
    // What was typed before a type changed is given as it is; a plain note has no row at all.
    c.execute("UPDATE fields SET type = 'date' WHERE id = ?1", [id("Notes")]).unwrap();
    assert_eq!(cells(&c, &website)[&id("Notes")], Cell::Text("Frank Herbert".into()));
    let plain = create_note(&c, "Milk", "work", "soft", "Butter").unwrap();
    assert!(details_of(&c, &Ref::Note(plain.id)).unwrap().is_none());
    // A number the file holds as words, or an infinity (a crafted backup): nothing, no failure.
    c.execute("UPDATE details SET num = 9e999 WHERE field = ?1", [id("Price")]).unwrap();
    assert!(!cells(&c, &website).contains_key(&id("Price")));
}

#[test]
fn a_boards_rows_are_its_notes_never_its_own() {
    let World { c, website, .. } = world();
    let board = crate::places::create(&c, "work", "board", None, "Studio", None).unwrap();
    let (_, own, _) = own_note(&c, board.id).unwrap().unwrap();
    c.execute("UPDATE notes SET board_id = ?1 WHERE id = (SELECT note_id FROM things WHERE address = ?2)", rusqlite::params![board.id, website]).unwrap();
    let found = rows(&c, &ListOf::Board(own.address)).unwrap();
    assert_eq!(found.iter().map(|r| r.address.as_str()).collect::<Vec<_>>(), [website.as_str()]);
}

#[test]
fn search_reads_words_and_choices_by_name_of_the_kind_it_is_now() {
    let World { c, website, .. } = world();
    let words = || words_of(&c, &website).unwrap().into_iter().map(|(_, w)| w).collect::<Vec<_>>();
    assert_eq!(words(), ["On time", "https://example.org", "Frank Herbert"], "no numbers, no names of linked things");
    c.execute("UPDATE fields SET gone_at = 5 WHERE id = ?1", [id("Site")]).unwrap();
    assert_eq!(words(), ["On time", "Frank Herbert"]);
    // Its choice taken off the detail: the cell waits, with no words.
    c.execute("UPDATE fields SET options = '{\"choices\":[]}' WHERE id = ?1", [id("Status")]).unwrap();
    assert_eq!(words(), ["Frank Herbert"]);
    c.execute("UPDATE kinds SET gone_at = 5 WHERE id = ?1", [id("Project!")]).unwrap();
    assert!(words().is_empty());
}

#[test]
fn what_was_taken_out_goes_for_good_after_30_days_and_takes_nothing_else() {
    let World { c, client, website, logo } = world();
    let month = TRASH_DAYS * DAY;
    c.execute("UPDATE fields SET gone_at = 1000 WHERE id = ?1", [id("Price")]).unwrap();
    assert_eq!(purge(&c, 1000 + month - 1).unwrap(), 0, "a moment before: still there");
    let before = krev(&c, &website);
    assert_eq!(purge(&c, 1000 + month).unwrap(), 1);
    assert!(!cells(&c, &website).contains_key(&id("Price")));
    assert_eq!((filled(&c, &website), krev(&c, &website)), (4, before + 1));
    assert_eq!(krev(&c, &logo), 0, "one without it isn't touched");
    // A link goes with its other side.
    c.execute("UPDATE fields SET gone_at = 1000 WHERE id = ?1", [id("Client")]).unwrap();
    assert_eq!(purge(&c, 1000 + month).unwrap(), 2);
    assert_eq!(c.query_row("SELECT COUNT(*) FROM detail_links", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    // A kind: its things are plain notes again, with what else they hold; nothing of it is left.
    c.execute("UPDATE kinds SET gone_at = 1000 WHERE id = ?1", [id("Project!")]).unwrap();
    assert!(purge(&c, 1000 + month).unwrap() > 0);
    let kind: Option<String> = c.query_row("SELECT kind FROM pages WHERE address = ?1", [&website], |r| r.get(0)).unwrap();
    assert_eq!((kind, filled(&c, &website)), (None, 0));
    for table in ["fields", "details", "results"] {
        assert_eq!(c.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get::<_, i64>(0)).unwrap(), 0, "{table}");
    }
    assert_eq!(kinds(&c).unwrap().len(), 1);
    assert!(crate::vault::thing_at(&c, &client).unwrap().is_some());
}

/// A kind gone for good that a link of another names: the link names anything, its things stay.
#[test]
fn a_link_to_a_kind_gone_for_good_keeps_what_it_names() {
    let World { c, client, website, .. } = world();
    c.execute("UPDATE kinds SET gone_at = 1000 WHERE id = ?1", [id("Client!")]).unwrap();
    assert!(purge(&c, 1000 + TRASH_DAYS * DAY).unwrap() > 0);
    assert_eq!(cells(&c, &website)[&id("Client")], Cell::Links(vec![client]));
    let link = fields(&c).unwrap().into_iter().find(|f| f.id == id("Client")).unwrap();
    assert_eq!(link.options, json!({ "to": null, "back": null, "many": false }));
}

/// The Trash's own purge asks for it (things.rs): the board then reads everything again.
#[test]
fn the_trash_takes_them_out_on_its_own_clock() {
    let World { c, .. } = world();
    let t0 = 1_800_000_000_000;
    let gone = crate::things::clock_now(&c, lk(t0)).unwrap();
    c.execute("UPDATE kinds SET gone_at = ?2 WHERE id = ?1", rusqlite::params![id("Project!"), gone]).unwrap();
    crate::things::at_start(&c, lk(t0 + 29 * DAY), true).unwrap();
    assert_eq!(kinds(&c).unwrap().len(), 2);
    crate::things::at_start(&c, lk(t0 + 31 * DAY), false).unwrap();
    assert_eq!(kinds(&c).unwrap().len(), 2, "never right after a recovery choice");
    crate::things::at_start(&c, lk(t0 + 31 * DAY), true).unwrap();
    assert_eq!(kinds(&c).unwrap().len(), 1);
}
