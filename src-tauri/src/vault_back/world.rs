// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The made-up file of the tests of going back, made through this Dobo's own doors; its start after
//! an older one (`back`), and what must hold then.

use super::*;
use crate::calc::{self, studio};
use crate::db::{NewItem, Note};
use crate::pages::{self, SaveAnswer};
use crate::things::{self, TRASH};
use crate::vault::{self, AWAY, Answer, Changed, Home, Ref};
use rusqlite::{OptionalExtension, params};
use serde_json::json;
use std::collections::BTreeMap;

pub struct World {
    pub dir: PathBuf,
    /// Boards. Hub; Website, its card on Hub, with A, B, Old (archived before) and the card of
    /// Photos on it; Plans, its own note at home; Linked, only linked to; Books, a kind's.
    pub hub: i64,
    pub site: i64,
    pub photos: i64,
    pub plans: i64,
    pub linked: i64,
    pub books: i64,
    /// Notes: Website's own, Photos' own, Plans' own.
    pub site_note: i64,
    pub photos_note: i64,
    pub plans_note: i64,
    /// A holds writing, B a kind and no writing, Old writing.
    pub a: i64,
    pub b: i64,
    pub old: i64,
    /// Dune, a Book with details and no writing; Emma, whose kind was taken off, its details
    /// left; Bare, whose kind was taken off with nothing filled.
    pub dune: i64,
    pub emma: i64,
    pub bare: i64,
    /// Waiting in the Inbox: one written, one not.
    pub waits: i64,
    pub waits_bare: i64,
    /// A note on Personal's main board, written.
    pub diary: i64,
    /// A line of A, linked to Dune.
    pub line: i64,
}

pub fn made(a: Answer<Changed>) -> Changed {
    studio::ok(a)
}

pub fn open(dir: &Path, now: i64) -> Connection {
    let c = db::open(&file(dir)).unwrap();
    things::at_start(&c, at(now), true).unwrap();
    calc::watch(&c).unwrap();
    crate::said::watch(&c).unwrap();
    c
}

pub fn note(c: &Connection, title: &str, space: &str, board: Option<i64>) -> i64 {
    db::create_note_on(c, title, space, "soft", "Butter", board).unwrap().id
}

pub fn page(words: &str, to: Option<&str>) -> String {
    let mut line = vec![json!({ "type": "text", "text": words })];
    if let Some(to) = to {
        line.push(json!({ "type": "thing", "attrs": { "to": to, "name": "Dune" } }));
    }
    json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "b1" }, "content": line }] }).to_string()
}

pub fn write(c: &Connection, note: i64, words: &str, to: Option<&str>) {
    let rev = pages::read(c, note).unwrap().map_or(0, |p| p.rev);
    assert!(matches!(pages::save(c, note, rev, &page(words, to), T0).unwrap(), SaveAnswer::Saved { .. }));
}

pub fn address(c: &Connection, of: Ref) -> String {
    studio::ok(vault::address_for(c, &of).unwrap()).thing.address
}

/// A board's own note, by its first writing.
pub fn own(c: &Connection, place: i64, words: &str) -> i64 {
    pages::save_place(c, place, 0, &page(words, None), T0).unwrap().made.expect("made by its first words").note.id
}

/// A board's Wall (a note and words on it), look and saved columns.
fn dress(c: &Connection, place: i64, on_it: i64) {
    for (kind, n) in [("note", Some(on_it)), ("text", None)] {
        let s = crate::wall::stamp();
        c.execute(
            "INSERT INTO wall_items (id, board, kind, note_id, text, x, y, w, h, created_at, spot_at, z_at, body_at, gone_at)
             VALUES (?1, ?2, ?3, ?4, 'Words', 10, 20, 200, 100, 5, ?5, ?5, ?5, ?5)",
            params![crate::wall::ulid(), place.to_string(), kind, n, s],
        )
        .unwrap();
    }
    let add = |key: &str, k: String, v: serde_json::Value| {
        let mut all = db::get_setting(c, key).unwrap_or(json!({}));
        all[k] = v;
        db::set_setting(c, key, &all).unwrap();
    };
    add("look_boards", place.to_string(), json!({ "theme": "dark" }));
    add("board_steps", format!("work@{place}:3"), json!([1, 2]));
}

/// The card colours of Website, A, Paul, Old and Dune.
pub const COLOURED: [&str; 5] = ["vivid:Coral", "soft:Sky", "custom:3", "soft:Sage", "vivid:Lemon"];

pub fn world() -> (World, Connection) {
    let dir = std::env::temp_dir().join(format!("dobo-back-{}", db::test_tag()));
    std::fs::create_dir_all(&dir).unwrap();
    let c = open(&dir, T0);
    for space in ["work", "personal"] {
        crate::ensure_inbox(&c, space).unwrap();
    }
    let place = |space: &str, name: &str| crate::places::create(&c, space, "board", None, name, None).unwrap().id;
    let (hub, plans, linked) = (place("work", "Hub"), place("work", "Plans"), place("work", "Linked"));
    // Two notes made boards; the card of Photos is on Website.
    let site_note = note(&c, "Website", "work", Some(hub));
    write(&c, site_note, "The brief of the new site", None);
    made(vault::make_board(&c, site_note, None, at(T0)).unwrap());
    let place_of = |n: i64| things::of_note(&c, n).unwrap().unwrap().place_id.unwrap();
    let site = place_of(site_note);
    let photos_note = note(&c, "Photos", "work", Some(site));
    write(&c, photos_note, "Where to shoot", None);
    made(vault::make_board(&c, photos_note, None, at(T0)).unwrap());
    let photos = place_of(photos_note);
    let plans_note = own(&c, plans, "What comes first");
    // Books: a kind, a link and a number, a calculation.
    studio::kind(&c, "Book");
    studio::kind(&c, "Person");
    studio::field(&c, "Book.Pages", "number", json!({}));
    studio::link(&c, "Book.Author", "Person.Books", false);
    studio::calc(&c, "Book.Left", "open tasks + Pages");
    let books = place("work", "Books");
    studio::ok(studio::write(&c, json!([{ "do": "kind_set", "id": studio::id("Book"), "place": books }])));
    let book = |title: &str, board: Option<i64>, pages: Option<i64>| {
        let n = note(&c, title, "work", board);
        let a = address(&c, Ref::Note(n));
        studio::ok(studio::write(&c, json!([{ "do": "give", "of": { "note": n }, "kind": studio::id("Book") }])));
        if let Some(p) = pages {
            studio::set(&c, &a, "Book.Pages", json!(p));
        }
        n
    };
    let dune = book("Dune", Some(books), Some(412));
    let to = address(&c, Ref::Note(dune));
    let frank = note(&c, "Frank Herbert", "work", None);
    studio::ok(studio::write(&c, json!([{ "do": "give", "of": { "note": frank }, "kind": studio::id("Person") }])));
    studio::set(&c, &to, "Book.Author", json!([address(&c, Ref::Note(frank))]));
    let (emma, bare) = (book("Emma", Some(books), Some(474)), book("Bare", Some(books), None));
    for n in [emma, bare] {
        studio::ok(studio::write(&c, json!([{ "do": "give", "of": { "note": n }, "kind": null }])));
    }
    // On Website: writing with a link to Dune, a kind and no writing, one archived before.
    let a = note(&c, "A", "work", Some(site));
    write(&c, a, "As in ", Some(&to));
    let b = book("B", Some(site), None);
    let old = note(&c, "Old", "work", Some(site));
    write(&c, old, "Long ago", None);
    db::update_note(&c, &Note { archived: true, archived_at: Some(777), ..db::get_note(&c, old).unwrap() }).unwrap();
    let line = db::create_item(&c, NewItem { note_id: a, kind: "task", text: "Read it", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id;
    assert!(matches!(crate::links::line_link_set(&c, line, Some(&to)).unwrap(), Answer::Yes { .. }));
    address(&c, Ref::Place(linked));
    vault::set_pin(&c, &Ref::Note(dune), Some(1.0), at(T0)).unwrap();
    // In the Inbox.
    let (waits, waits_bare) = (note(&c, "Paul", "work", None), note(&c, "Gift ideas", "work", None));
    for n in [waits, waits_bare] {
        vault::wait(&c, n).unwrap();
    }
    write(&c, waits, "Met at the fair", None);
    let diary = note(&c, "Diary", "personal", None);
    write(&c, diary, "Dear diary", None);
    dress(&c, site, a);
    dress(&c, plans, plans_note);
    // Cards in a colour (1.6.0's `notes.ground`): a card that is a board, one on it, one waiting, one archived.
    for (n, ground) in COLOURED.iter().zip([site_note, a, waits, old, dune]).map(|(g, n)| (n, g)) {
        db::update_note(&c, &Note { ground: (*ground).into(), ..db::get_note(&c, n).unwrap() }).unwrap();
    }
    calc::settle(&c, T0).unwrap();
    (World { dir, hub, site, photos, plans, linked, books, site_note, photos_note, plans_note, a, b, old, dune, emma, bare, waits, waits_bare, diary, line }, c)
}

/// Where this Dobo shows a note: "inbox", "main", "on 3", "home"; put away: "archive", "trash",
/// "gone", "in 3" (inside that board). Nothing shows it: an error.
pub fn seen(c: &Connection, id: i64) -> Result<String, String> {
    let n = db::get_note(c, id)?;
    let t = things::of_note(c, id)?;
    let kind = |p: i64| c.query_row("SELECT kind FROM places WHERE id = ?1 AND space = ?2", params![p, n.space], |r| r.get::<_, String>(0)).optional().unwrap();
    let (away, own, waiting) = t.as_ref().map_or((None, None, false), |t| (t.away.clone(), t.place_id, t.waiting));
    if n.archived {
        let inside: Option<i64> = c
            .query_row(&format!("SELECT n.board_id FROM notes n JOIN things t ON t.note_id = n.id WHERE n.id = ?1 AND t.place_id IS NULL AND {}", things::inside("t", "n")), [id], |r| r.get(0))
            .optional()
            .unwrap();
        if inside.is_none() && own.is_none() && t.is_some_and(|t| t.away_with.is_some_and(|w| w.contains("\"with\""))) {
            return Err(format!("{:?} says it left with a board it isn't in", n.title));
        }
        if let Some(p) = own
            && (kind(p).as_deref() != Some(AWAY) || away.is_none())
        {
            return Err(format!("{:?} is put away and its board isn't", n.title));
        }
        return Ok(inside.map_or(away.unwrap_or("archive".into()), |b| format!("in {b}")));
    }
    if away.is_some() {
        return Err(format!("{:?} is live and marked {away:?}", n.title));
    }
    if db::inbox_of(c, &n.space)? == Some(id) {
        return if own.is_some() { Err(format!("{:?}: a board is the Inbox", n.title)) } else { Ok("the Inbox".into()) };
    }
    if own.is_some_and(|p| kind(p).as_deref() != Some("board")) {
        return Err(format!("{:?} is live and its board isn't", n.title));
    }
    Ok(match n.board_id {
        None if waiting => "inbox".into(),
        None => "main".into(),
        b if b == own => "home".into(),
        Some(b) if kind(b).as_deref() == Some("board") => format!("on {b}"),
        _ if own.is_some() => "home".into(),
        _ => "main".into(),
    })
}

fn rows(c: &Connection, sql: &str) -> Vec<String> {
    let mut st = c.prepare(sql).unwrap();
    let n = st.column_count();
    let say = |r: &rusqlite::Row, i: usize| match r.get_ref(i).unwrap() {
        rusqlite::types::ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned(),
        v => format!("{v:?}"),
    };
    st.query_map([], |r| Ok((0..n).map(|i| say(r, i)).collect::<Vec<_>>().join(" | "))).unwrap().map(|r| r.unwrap()).collect()
}

/// Each note's card colour.
pub fn colours(c: &Connection) -> BTreeMap<i64, String> {
    c.prepare("SELECT id, ground FROM notes").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
}

/// Every row of every table, but the Trash's clock (and what only this computer's windows need).
pub fn whole(c: &Connection) -> Vec<String> {
    rows(c, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .iter()
        .flat_map(|t| {
            let only = if t == "settings" { "WHERE key IN ('look_boards', 'board_steps')" } else { "" };
            rows(c, &format!("SELECT '{t}:', * FROM {t} {only} ORDER BY 2, 3"))
        })
        .collect()
}

/// The same rows, or those that differ.
pub fn same(is: &[String], was: &[String], when: &str) {
    let gone: Vec<_> = was.iter().filter(|r| !is.contains(r)).collect();
    let new: Vec<_> = is.iter().filter(|r| !was.contains(r)).collect();
    assert!(gone.is_empty() && new.is_empty(), "{when}\nwas {gone:#?}\nis {new:#?}");
}

/// What is written and filled on each thing that holds something, by its address. (Not the words round a
/// link: they say the thing's name of today, whichever Dobo renamed it. `sound` looks at them.)
pub fn holds(c: &Connection) -> BTreeMap<String, String> {
    rows(
        c,
        "SELECT p.address, p.doc, COALESCE(p.kind, '-'), p.details,
            (SELECT group_concat(d.field || '=' || COALESCE(d.num, '') || COALESCE(d.text, ''), ',') FROM details d WHERE d.address = p.address),
            (SELECT group_concat(l.block || '>' || l.dst, ',') FROM page_links l WHERE l.address = p.address)
         FROM pages p WHERE p.gone_at IS NULL AND (p.holds > 0 OR p.details > 0 OR p.kind IS NOT NULL)",
    )
    .into_iter()
    .map(|r| (r.split(" | ").next().unwrap().to_string(), r))
    .collect()
}

/// What must hold after any start: every note shows somewhere, in its board's space; a board and its
/// note have one name, and go away together; every page that holds something has its note.
pub fn sound(c: &Connection, when: &str) {
    for id in ids(c, "SELECT id FROM notes") {
        seen(c, id).unwrap_or_else(|e| panic!("{when}: {e}"));
    }
    crate::said::tests::right(c, when);
    let odd = rows(
        c,
        &format!(
            "SELECT 'in another space', n.title FROM notes n JOIN places p ON p.id = n.board_id WHERE p.space <> n.space
             UNION ALL SELECT 'hidden with no mark', p.name FROM places p WHERE p.kind = '{AWAY}' AND p.id NOT IN (SELECT place_id FROM things WHERE place_id IS NOT NULL AND away IS NOT NULL)
             UNION ALL SELECT 'marked and shown', p.name FROM places p JOIN things t ON t.place_id = p.id WHERE p.kind = 'board' AND t.away IS NOT NULL
             UNION ALL SELECT 'a board that is gone', t.last_name FROM things t WHERE t.place_id IS NOT NULL AND t.place_id NOT IN (SELECT id FROM places)
             UNION ALL SELECT 'a note that is gone', t.last_name FROM things t WHERE t.note_id IS NOT NULL AND t.note_id NOT IN (SELECT id FROM notes)
             UNION ALL SELECT 'two names', n.title || ' / ' || p.name FROM things t JOIN notes n ON n.id = t.note_id JOIN places p ON p.id = t.place_id
                WHERE substr(p.name, 1, 190) <> substr(n.title, 1, 190) AND p.name <> n.title || ' (2)'
             UNION ALL SELECT 'a page with no note', p.last_name FROM pages p
                WHERE (p.holds > 0 OR p.details > 0 OR p.kind IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM things t JOIN notes n ON n.id = t.note_id WHERE t.address = p.address)
             UNION ALL SELECT 'details miscounted', p.last_name FROM pages p
                WHERE p.details <> (SELECT COUNT(*) FROM details d WHERE d.address = p.address AND (d.num IS NOT NULL OR d.text <> ''))
                    + (SELECT COUNT(DISTINCT l.field) FROM detail_links l WHERE l.src = p.address)
             UNION ALL SELECT 'a link of a line that is gone', name FROM line_links WHERE item_id NOT IN (SELECT id FROM items)"
        ),
    );
    assert!(odd.is_empty(), "{when}: {odd:#?}");
}

/// This Dobo starts again after the older one: all holds, the calculations are right, and a second
/// start changes nothing.
pub fn back(dir: &Path, now: i64, when: &str) -> Connection {
    let c = open(dir, now);
    sound(&c, when);
    let once = whole(&c);
    drop(c);
    let c = open(dir, now + 1);
    same(&whole(&c), &once, &format!("{when}: a second start changes something"));
    let all = std::sync::Mutex::new(c);
    calc::everything(&all, &file(dir), now).unwrap();
    let c = all.into_inner().unwrap();
    let differ = calc::differences(&c, now).unwrap();
    assert!(differ.is_empty(), "{when}: {differ:?}");
    c
}

/// `back`, with everything written and filled before still there, to the letter.
pub fn back_with_all(dir: &Path, now: i64, before: &BTreeMap<String, String>, when: &str) -> Connection {
    let c = back(dir, now, when);
    let is = holds(&c);
    for (a, was) in before {
        assert_eq!(is.get(a), Some(was), "{when}: lost or changed");
    }
    c
}

pub fn trashed(c: &Connection, id: i64) -> bool {
    things::of_note(c, id).unwrap().is_some_and(|t| t.away.as_deref() == Some(TRASH))
}

/// The note that holds the page at `address`.
pub fn note_at(c: &Connection, address: &str) -> i64 {
    vault::thing_at(c, address).unwrap().and_then(|t| t.note_id).expect("its note")
}

/// A note sent somewhere (vault.rs `set_home`).
pub fn home(c: &Connection, id: i64, home: Home) {
    made(vault::set_home(c, &[id], &home, at(T0)).unwrap());
}
