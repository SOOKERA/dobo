// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Tests only: a made-up studio's notes (clients, their projects, their tasks), made through
//! Dobo's own doors.

use crate::calc::{self, Say};
use crate::db::{self, NewItem, create_note};
use crate::kinds::{self, Cell, Patch};
use crate::things::Look;
use crate::vault::{Answer, Changed, Ref, address_for};
use rusqlite::Connection;
use serde_json::{Value, json};

/// Noon on Saturday 19 December 2026, on this computer's clock.
pub fn noon() -> i64 {
    crate::clock::from_stamp("2026-12-19_120000").unwrap()
}

thread_local! {
    /// How many days after `noon` the doors are asked.
    pub static DAYS: std::cell::Cell<i64> = const { std::cell::Cell::new(0) };
}

/// The moment the doors are asked.
pub fn now() -> i64 {
    noon() + DAYS.get() * crate::things::DAY
}

pub fn lk() -> Look {
    Look { now: now(), run: 1, mono: now() }
}

/// Random enough, the same each time.
pub struct Dice(pub u64);
impl Dice {
    pub fn roll(&mut self, under: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as usize % under.max(1)
    }
    pub fn one<'a, T>(&mut self, of: &'a [T]) -> &'a T {
        &of[self.roll(of.len())]
    }
    pub fn chance(&mut self, percent: usize) -> bool {
        self.roll(100) < percent
    }
}

/// A 32-letter id for a name ("Project.Price"), as the page makes them.
pub fn id(name: &str) -> String {
    let mut h = [0xcbf2_9ce4_8422_2325u64, 0x9e37_79b9_7f4a_7c15];
    for b in name.bytes() {
        for x in &mut h {
            *x = (*x ^ b as u64).wrapping_mul(0x0000_0100_0000_01b3).rotate_left(29);
        }
    }
    format!("{:016x}{:016x}", h[0], h[1])
}

pub fn open() -> Connection {
    let c = db::open(std::path::Path::new(":memory:")).unwrap();
    calc::watch(&c).unwrap();
    crate::said::watch(&c).unwrap();
    c
}

pub fn write(c: &Connection, of: Value) -> Answer<Changed> {
    let patches: Vec<Patch> = serde_json::from_value(of).unwrap();
    kinds::write(c, &patches, lk()).unwrap()
}

pub fn ok<T>(a: Answer<T>) -> T {
    match a {
        Answer::Yes { it, .. } => it,
        Answer::No { why, names, .. } => panic!("refused: {why} {names:?}"),
    }
}

/// Why it was refused, with its names.
pub fn no<T: std::fmt::Debug>(a: Answer<T>) -> (&'static str, Vec<String>) {
    match a {
        Answer::No { why, names, .. } => (why, names),
        yes => panic!("done: {yes:?}"),
    }
}

pub fn undo(c: &Connection, changed: &Changed) -> Changed {
    ok(kinds::undo(c, &changed.undo.as_ref().expect("a step").what, lk()).unwrap())
}

pub fn kind(c: &Connection, name: &str) {
    ok(write(c, json!([{ "do": "kind_make", "id": id(name), "name": name, "symbol": "idea", "sort": 0, "home": null }])));
}

pub fn make(of: &str, typ: &str, options: Value) -> Value {
    let (kind, name) = of.split_once('.').unwrap();
    json!({ "do": "field_make", "id": id(of), "kind": id(kind), "name": name, "type": typ, "options": options, "sort": 0, "quiet": false })
}

/// `field(&c, "Project.Price", "number", …)`.
pub fn field(c: &Connection, of: &str, typ: &str, options: Value) {
    ok(write(c, json!([make(of, typ, options)])));
}

/// A link and its other side: `link(&c, "Project.Client", "Client.Projects", false)`.
pub fn link(c: &Connection, of: &str, back: &str, many: bool) {
    let to = back.split_once('.').unwrap().0;
    ok(write(c, json!([make(of, "link", json!({ "to": id(to), "back": id(back), "many": many })), make(back, "back", json!({ "of": id(of) }))])));
}

pub fn is_there(c: &Connection, table: &str, of: &str) -> bool {
    c.query_row(&format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ?1)"), [id(of)], |r| r.get(0)).unwrap()
}

/// What is typed for a detail of `kind`, as its tree.
pub fn tree(c: &Connection, kind: &str, text: &str) -> Value {
    ok(calc::try_it(c, &id(kind), None, &Say::Text(text.into()), None, noon()).unwrap()).tree
}

/// A calculation made, or its text changed when it is there.
pub fn calc_as(c: &Connection, of: &str, text: &str) -> Answer<Changed> {
    let options = json!({ "calc": tree(c, of.split_once('.').unwrap().0, text) });
    let set = json!({ "do": "field_set", "id": id(of), "type": "calc", "options": options });
    write(c, json!([if is_there(c, "fields", of) { set } else { make(of, "calc", options) }]))
}

pub fn calc(c: &Connection, of: &str, text: &str) {
    ok(calc_as(c, of, text));
}

/// A note that is a `kind`: its address and its id.
pub fn thing(c: &Connection, kind: &str, title: &str) -> (String, i64) {
    let n = create_note(c, title, "work", "soft", "Butter").unwrap();
    let a = ok(address_for(c, &Ref::Note(n.id)).unwrap()).thing.address;
    ok(write(c, json!([{ "do": "give", "of": { "note": n.id }, "kind": id(kind) }])));
    (a, n.id)
}

pub fn set_as(c: &Connection, a: &str, of: &str, cell: Value) -> Answer<Changed> {
    write(c, json!([{ "do": "cell", "of": { "address": a }, "field": id(of), "cell": cell }]))
}

pub fn set(c: &Connection, a: &str, of: &str, cell: Value) -> Changed {
    ok(set_as(c, a, of, cell))
}

pub fn get(c: &Connection, a: &str, of: &str) -> Option<Cell> {
    kinds::details_of(c, &Ref::Address(a.into())).unwrap()?.cells.remove(&id(of))
}

pub fn num(c: &Connection, a: &str, of: &str) -> f64 {
    match get(c, a, of) {
        Some(Cell::Num(n)) => n,
        other => panic!("{of}: {other:?}"),
    }
}

pub fn why_not(c: &Connection, a: &str, of: &str) -> String {
    match get(c, a, of) {
        Some(Cell::Err { err }) => err,
        other => panic!("{of}: {other:?}"),
    }
}

pub fn words(s: &str) -> Option<Cell> {
    Some(Cell::Text(s.into()))
}

pub fn task(c: &Connection, note: i64, text: &str, due: Option<i64>, done: bool) -> i64 {
    let mut it = db::create_item(c, NewItem { note_id: note, kind: "task", text, due_at: due, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
    if done {
        it.done_at = Some(noon());
        db::update_item(c, &it).unwrap();
    }
    it.id
}

/// Settled, and nothing left to say by working everything out from nothing. How many results.
pub fn right(c: &Connection, now: i64, when: &str) -> usize {
    let n = calc::settle(c, now).unwrap_or_else(|e| panic!("{when}: {e}")).len();
    let differ = calc::differences(c, now).unwrap();
    assert!(differ.is_empty(), "{when}: {} differ, first {:?}", differ.len(), differ[0]);
    n
}

/// The studio: a client, its two projects, the lines of one.
pub struct Studio {
    pub c: Connection,
    pub atelier: String,
    pub website: String,
    pub brochure: String,
    /// The website's note.
    pub note: i64,
}

pub fn studio() -> Studio {
    let c = open();
    kind(&c, "Client");
    kind(&c, "Project");
    for (f, typ, options) in [
        ("Client.Discount", "number", json!({ "unit": " %" })),
        ("Client.Since", "date", json!({})),
        ("Client.City", "text", json!({})),
        ("Project.Price", "number", json!({ "unit": " €", "decimals": 2 })),
        ("Project.Hours", "number", json!({ "unit": " h" })),
        ("Project.Rate", "number", json!({})),
        ("Project.Spare", "number", json!({})),
        ("Project.Paid", "tick", json!({})),
        ("Project.Deadline", "date", json!({})),
        ("Project.Note", "text", json!({})),
        ("Project.Status", "choice", json!({ "choices": [{ "id": "0000000a", "name": "Late", "colour": "Coral" }, { "id": "0000000b", "name": "On time" }] })),
    ] {
        field(&c, f, typ, options);
    }
    link(&c, "Project.Client", "Client.Projects", false);
    let (atelier, _) = thing(&c, "Client", "Atelier Bois");
    set(&c, &atelier, "Client.Discount", json!(10));
    set(&c, &atelier, "Client.Since", json!("2020-02-29"));
    set(&c, &atelier, "Client.City", json!("Lyon"));
    let (website, note) = thing(&c, "Project", "Website");
    let (brochure, _) = thing(&c, "Project", "Brochure");
    for (a, price, hours, rate, deadline) in [(&website, 1920, 32, 60, "2027-01-08"), (&brochure, 990, 18, 55, "2026-12-01")] {
        set(&c, a, "Project.Price", json!(price));
        set(&c, a, "Project.Hours", json!(hours));
        set(&c, a, "Project.Rate", json!(rate));
        set(&c, a, "Project.Deadline", json!(deadline));
        set(&c, a, "Project.Client", json!([atelier]));
    }
    set(&c, &website, "Project.Paid", json!(1));
    set(&c, &website, "Project.Note", json!("Frank"));
    set(&c, &website, "Project.Status", json!("0000000a"));
    // (Three done; tomorrow at 23:30 the soonest: that day here, whatever it is in UTC.)
    for (due, done) in [(None, true), (None, true), (None, true), (Some("2026-12-20_233000"), false), (Some("2026-12-21_233000"), false)] {
        task(&c, note, "Draw", due.map(|d| crate::clock::from_stamp(d).unwrap()), done);
    }
    calc::settle(&c, noon()).unwrap();
    Studio { c, atelier, website, brochure, note }
}
