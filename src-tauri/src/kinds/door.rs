// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The door of kinds and details: changes written, and taken back.
//!
//! Every patch of a call is written through a `Door`, which keeps each edit with what was there
//! before and what it wrote. The step that takes the call back is that list, gone through
//! backwards: an edit is taken back only where what it wrote is still there, so what changed since
//! is left alone. What taking it back wrote is a list of the same shape: Redo is the Undo of the
//! Undo.
//!
//! - **A kind or a detail just made is taken out, not deleted** (as "Remove" does: gone for good 30
//!   days later), and stays if something else is of that kind by now. A board made with it goes,
//!   when nothing was put on it.
//! - A refusal, or a failure, leaves nothing of the call.
//! - The calculations settle in the same transaction, so the answer holds their results. Should
//!   they fail or take too long, the change is kept all the same and keeper.rs sees to them.

use super::*;
use crate::calc::{self, Refused};
use crate::pages::{self, SaveAnswer};
use crate::vault::{ThingIs, address_for, all_or_nothing, own_note, rows_now, thing_at};
use crate::{places, things, vault};
use rusqlite::{OptionalExtension, params};
use serde_json::{Map, Value as Json, json};
use std::collections::BTreeSet;

/// The most kinds, and details, there may be (a backup's limits too).
const KINDS: i64 = 1000;
const FIELDS: i64 = 10_000;
/// The longest name (as a board's), unit and text of a detail, in characters.
const NAME: usize = places::NAME_MAX;
const UNIT: usize = 20;
const TEXT: usize = 10_000;
const CHOICES: usize = 1000;
/// A page with nothing in it.
const NO_PAGE: &str = r#"{"format":1,"type":"doc","content":[{"type":"paragraph"}]}"#;

pub enum Stop {
    /// The answer is no.
    No(Refused),
    /// The notes file failed.
    Failed(String),
}

impl From<String> for Stop {
    fn from(e: String) -> Stop {
        Stop::Failed(e)
    }
}

impl From<rusqlite::Error> for Stop {
    fn from(e: rusqlite::Error) -> Stop {
        Stop::Failed(err(e))
    }
}

type Do<T = ()> = std::result::Result<T, Stop>;

fn no<T>(why: &'static str, names: &[&str]) -> Do<T> {
    Err(Stop::No(Refused { why, names: names.iter().map(|n| n.to_string()).collect() }))
}

/// A detail's value as its row holds it.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
struct Held {
    num: Option<f64>,
    text: Option<String>,
}

/// Whether a page holds what `made` did, as far as anybody made anything on it: the way a list is looked at
/// (its order, its columns, its filters) isn't something made, nor an empty line, nor a block's id. (The
/// preview's: src/lib/backendMockVault.ts `samePage`.)
fn same_page(now: &str, made: &str) -> bool {
    now == made || matches!((serde_json::from_str::<Json>(now), serde_json::from_str::<Json>(made)), (Ok(a), Ok(b)) if made_on(&a) == made_on(&b))
}

/// What is made on a page, or on a block of it.
fn made_on(n: &Json) -> Json {
    let empty = |v: &Json| v.is_null() || v == &json!("") || v == &json!(false) || v.as_array().is_some_and(Vec::is_empty) || v.as_object().is_some_and(Map::is_empty);
    let list = n["type"] == "list";
    let attrs = n["attrs"].as_object().into_iter().flatten().filter(|(k, v)| if list { *k == "of" || *k == "name" } else { *k != "id" } && !empty(v));
    let content = n["content"].as_array().into_iter().flatten().filter(|b| !(b["type"] == "paragraph" && empty(&b["content"])));
    json!([n["type"], n["text"], n["marks"], attrs.map(|(k, v)| (k.clone(), v.clone())).collect::<Map<_, _>>(), content.map(made_on).collect::<Vec<_>>()])
}

/// One edit: what was there, what is there now.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag = "e", rename_all = "snake_case")]
enum Edit {
    /// A row of `kinds` or `fields` (`was` None: made).
    Row { table: Table, id: String, was: Option<Map<String, Json>>, now: Map<String, Json> },
    /// What a thing is.
    Is { of: String, was: Option<String>, now: Option<String> },
    Cell { of: String, field: String, was: Held, now: Held },
    /// All that a link names, in order.
    Links { field: String, src: String, was: Vec<String>, now: Vec<String> },
    /// A kind's board made, with its own note and its page (`there` false: taken off again).
    Board { there: bool, place: Map<String, Json>, note: Map<String, Json>, thing: Map<String, Json>, doc: String },
    /// The page of a board that was there already (None: nothing written), now at `rev`.
    Page { note: i64, was: Option<String>, now: Option<String>, rev: i64 },
    /// Notes moved (a step of vault.rs's).
    Home { step: Json },
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
enum Table {
    Kinds,
    Fields,
}

impl Table {
    fn name(self) -> &'static str {
        if self == Table::Kinds { "kinds" } else { "fields" }
    }
    /// The columns that change.
    fn columns(self) -> &'static str {
        if self == Table::Kinds { "name, symbol, place_id, sort, gone_at" } else { "name, type, options, sort, quiet, gone_at" }
    }
}

/// The door of kinds and details: every patch, in order, or none.
pub fn write(conn: &Connection, patches: &[Patch], look: Look) -> Result<Answer<Changed>> {
    through(conn, look, |d| {
        patches.iter().try_for_each(|p| d.patch(p))?;
        d.pairs()
    })
}

/// A step of this module's (vault.rs `Step::what`) taken back, or done again.
pub fn undo(conn: &Connection, what: &Json, look: Look) -> Result<Answer<Changed>> {
    let edits: Vec<Edit> = serde_json::from_value(what.clone()).map_err(err)?;
    through(conn, look, |d| {
        d.undoing = true;
        // (Kept when something else is of a kind this step made: with it, the details made then.)
        for e in &edits {
            if let Edit::Row { table: Table::Kinds, id, was: None, .. } = e {
                d.news.insert(id.clone());
            }
        }
        edits.into_iter().rev().try_for_each(|e| d.back(e))
    })
}

fn through(conn: &Connection, look: Look, f: impl FnOnce(&mut Door) -> Do) -> Result<Answer<Changed>> {
    let mut refused = None;
    let done = all_or_nothing(conn, || {
        let mut d = Door { conn, look, at: None, edits: vec![], seen: Seen::default(), calcs: vec![], made: vec![], named: vec![], news: HashSet::new(), undoing: false, other: Changed::default() };
        f(&mut d).and_then(|_| d.finish()).map_err(|stop| match stop {
            Stop::Failed(e) => e,
            Stop::No(no) => {
                refused = Some(no);
                "refused".into()
            }
        })
    });
    match refused {
        Some(no) => Ok(no.answer()),
        None => done.map(Answer::yes),
    }
}

/// What a call touched, to be read again at its end.
#[derive(Default)]
struct Seen {
    kinds: BTreeSet<String>,
    fields: BTreeSet<String>,
    /// Things whose kind, details or links changed (their own side).
    touched: BTreeSet<String>,
    /// Things at the other end of a link that changed.
    ends: BTreeSet<String>,
    /// Things whose words for Search changed with a choice's name, a type, a detail out or back.
    respoken: BTreeSet<String>,
    /// Things that hold a detail whose type changed: its value reads otherwise.
    reread: BTreeSet<String>,
    notes: BTreeSet<i64>,
    places: bool,
}

struct Door<'c> {
    conn: &'c Connection,
    look: Look,
    /// The Trash's time, once asked.
    at: Option<i64>,
    edits: Vec<Edit>,
    seen: Seen,
    /// Calculations made, changed or put back: none may go round.
    calcs: Vec<String>,
    /// Those made or changed: each of one sort with what it reads.
    made: Vec<String>,
    /// Rows named, or back: no two there of one name.
    named: Vec<(Table, String)>,
    /// (An Undo's.) The kinds its step made.
    news: HashSet<String>,
    /// (An Undo: the calculations that followed a choice's name have edits of their own.)
    undoing: bool,
    /// What vault.rs changed in this call.
    other: Changed,
}

/// A row as JSON, by its columns.
fn row_json(conn: &Connection, sql: &str, args: impl rusqlite::Params) -> Do<Option<Map<String, Json>>> {
    let mut st = conn.prepare_cached(sql)?;
    let names: Vec<String> = st.column_names().map(String::from).collect();
    let found = st
        .query_row(args, |r| {
            names
                .iter()
                .enumerate()
                .map(|(i, name)| {
                    let v = match r.get_ref(i)? {
                        ValueRef::Integer(n) => json!(n),
                        ValueRef::Real(n) => json!(n),
                        ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                        _ => Json::Null,
                    };
                    Ok((name.clone(), v))
                })
                .collect::<rusqlite::Result<Map<_, _>>>()
        })
        .optional()?;
    Ok(found)
}

fn sql_value(v: &Json) -> rusqlite::types::Value {
    use rusqlite::types::Value;
    match v {
        Json::Null => Value::Null,
        Json::Bool(b) => Value::Integer(*b as i64),
        Json::Number(n) => n.as_i64().map(Value::Integer).or(n.as_f64().map(Value::Real)).unwrap_or(Value::Null),
        Json::String(s) => Value::Text(s.clone()),
        other => Value::Text(other.to_string()),
    }
}

fn insert(conn: &Connection, table: &str, row: &Map<String, Json>) -> Do {
    let names: Vec<&str> = row.keys().map(String::as_str).collect();
    let marks: Vec<String> = (1..=names.len()).map(|i| format!("?{i}")).collect();
    conn.execute(&format!("INSERT INTO {table} ({}) VALUES ({})", names.join(", "), marks.join(", ")), rusqlite::params_from_iter(row.values().map(sql_value)))?;
    Ok(())
}

/// The same cell of a row. (A number that went to the page and back may be a hair off; what a
/// calculation `gives` is Rust's, and follows by itself.)
fn same(column: &str, a: &Json, b: &Json) -> bool {
    let plain = |v: &Json| {
        let mut o: Json = serde_json::from_str(v.as_str().unwrap_or("")).unwrap_or_default();
        o.as_object_mut().map(|o| o.remove("gives"));
        o
    };
    match (a.as_f64(), b.as_f64()) {
        (Some(a), Some(b)) => same_num(a, b),
        _ => a == b || (column == "options" && plain(a) == plain(b)),
    }
}

fn same_num(a: f64, b: f64) -> bool {
    a == b || (a - b).abs() <= 1e-14 * a.abs()
}

fn same_held(a: &Held, b: &Held) -> bool {
    a.text == b.text && (a.num == b.num || matches!((a.num, b.num), (Some(a), Some(b)) if same_num(a, b)))
}

/// A name as it is kept: trimmed, there, not too long.
fn name(name: &str) -> Do<&str> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > NAME { no("name", &[n]) } else { Ok(n) }
}

/// A choice's id: 8 hex digits, as the page makes them.
fn choice_id(id: &str) -> bool {
    id.len() == 8 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

/// The choices taken out of a detail's list, the last ones last: kept as they go (from `old` options
/// to `now`), so that their ids, which things may still hold, are never taken for words once it is
/// no choice any more (kinds.rs `choices_before`). Never told by how a word looks: an order's number
/// or a date may look like an id. None: nothing to change.
fn lost(old: &Json, now: &Json) -> Option<Vec<String>> {
    let of = |o: &Json| -> Vec<String> { o.get("lost").and_then(Json::as_array).into_iter().flatten().filter_map(Json::as_str).map(String::from).collect() };
    let (there, had) = (choices(now), of(now));
    let mut all: Vec<String> = vec![];
    for id in of(old).into_iter().chain(had.iter().cloned()).chain(choices(old).into_iter().map(|c| c.0.to_string())) {
        if there.iter().all(|c| c.0 != id) && !all.contains(&id) {
            all.push(id);
        }
    }
    let all = &all[all.len().saturating_sub(CHOICES)..];
    (all != had).then(|| all.to_vec())
}

fn number(n: f64) -> Do<f64> {
    if n.is_finite() { Ok(n) } else { no("type", &["number"]) }
}

/// Any word of a newer Dobo's is kept.
fn symbol(s: &str) -> &str {
    if s.len() <= 32 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { s } else { "" }
}

/// What Search reads of a detail: its words, or its choices' names by their ids (None: nothing).
fn spoken(row: &Map<String, Json>) -> Option<HashMap<String, String>> {
    let typ = row["type"].as_str().filter(|t| row["gone_at"].is_null() && matches!(*t, "text" | "web" | "choice"))?;
    if typ != "choice" {
        return Some(HashMap::new());
    }
    Some(names(row))
}

/// The calculation a detail is (None: it isn't one).
fn tree_of(row: &Map<String, Json>) -> Option<Json> {
    let mut options: Json = serde_json::from_str(row["options"].as_str().filter(|_| row["type"] == "calc")?).ok()?;
    options.get_mut("calc").map(Json::take)
}

fn names(row: &Map<String, Json>) -> HashMap<String, String> {
    let options: Json = serde_json::from_str(row["options"].as_str().unwrap_or("")).unwrap_or_default();
    choices(&options).into_iter().map(|(id, n)| (id.to_string(), n.to_string())).collect()
}

fn obj(of: Json) -> Map<String, Json> {
    match of {
        Json::Object(o) => o,
        _ => Map::new(),
    }
}

/// A value of a detail of this type, as its row holds it (None: emptied; a link has rows of its own).
fn held_as(f: &Field, cell: Option<&Cell>) -> Do<Held> {
    let typ = f.typ.as_str();
    let wrong = || no("type", &[typ]);
    let text = |t: &str| Held { num: None, text: Some(t.to_string()) };
    Ok(match (typ, cell) {
        ("link" | "back" | "calc", _) => return wrong(),
        (_, None) => Held::default(),
        ("number", Some(Cell::Num(n))) => Held { num: Some(number(*n)?), text: None },
        // (Unticked is no, as if it had never been: nothing that would keep the note.)
        ("tick", Some(Cell::Num(n))) => Held { num: (*n != 0.0).then_some(1.0), text: None },
        ("text" | "web" | "date" | "choice", Some(Cell::Text(t))) if t.trim().is_empty() => Held::default(),
        ("text" | "web", Some(Cell::Text(t))) if t.chars().count() > TEXT => return no("limit", &[]),
        ("text", Some(Cell::Text(t))) => text(t),
        ("web", Some(Cell::Text(t))) => text(t.trim()),
        ("date", Some(Cell::Text(t))) if calc::day_of(t).is_some() => text(t),
        ("choice", Some(Cell::Text(t))) => {
            let of = choices(&f.options);
            let held: Vec<&str> = t.split_whitespace().collect();
            if !held.iter().all(|id| of.iter().any(|c| c.0 == *id)) {
                return wrong();
            }
            text(&held.join(" "))
        }
        _ => return wrong(),
    })
}

impl Door<'_> {
    // ---- The rows ----

    fn row(&self, table: Table, id: &str) -> Do<Option<Map<String, Json>>> {
        row_json(self.conn, &format!("SELECT {} FROM {} WHERE id = ?1", table.columns(), table.name()), [id])
    }

    /// The Trash's time now.
    fn clock(&mut self) -> Do<i64> {
        let at = match self.at {
            Some(at) => at,
            None => things::clock_now(self.conn, self.look)?,
        };
        self.at = Some(at);
        Ok(at)
    }

    /// Some columns of a kind's or a detail's row written, and what follows from them.
    fn set_row(&mut self, table: Table, id: &str, to: Map<String, Json>) -> Do {
        let Some(was) = self.row(table, id)? else { return no("gone", &[]) };
        let to: Map<String, Json> = to.into_iter().filter(|(c, v)| !same(c, &was[c], v)).collect();
        if to.is_empty() {
            return Ok(());
        }
        let sets: Vec<String> = to.keys().enumerate().map(|(i, c)| format!("{c} = ?{}", i + 2)).collect();
        let args = std::iter::once(rusqlite::types::Value::Text(id.into())).chain(to.values().map(sql_value));
        self.conn.execute(&format!("UPDATE {} SET {} WHERE id = ?1", table.name(), sets.join(", ")), rusqlite::params_from_iter(args))?;
        let mut now = was.clone();
        now.extend(to.clone());
        let back = to.get("gone_at").is_some_and(Json::is_null);
        if to.contains_key("name") || back {
            self.named.push((table, id.into()));
        }
        match table {
            Table::Kinds => {
                self.seen.kinds.insert(id.into());
                if to.contains_key("gone_at") {
                    for f in self.fields_of(id)? {
                        let row = self.row(Table::Fields, &f)?.unwrap_or_default();
                        if spoken(&row).is_some() {
                            self.respeak(&f, |_| true)?;
                        }
                        if back {
                            self.calcs.push(f);
                        }
                    }
                }
            }
            Table::Fields => {
                self.seen.fields.insert(id.into());
                // (Not when it is taken out: one that goes round already, in a backup, can be. Nor for a
                // unit: it reads what it read.)
                if back || to.contains_key("type") || tree_of(&was) != tree_of(&now) {
                    self.calcs.push(id.into());
                }
                if to.contains_key("type") {
                    self.reread(id)?;
                }
                match (spoken(&was), spoken(&now)) {
                    (Some(a), Some(b)) if was["type"] == now["type"] => self.respeak(id, |choice| a.get(choice) != b.get(choice))?,
                    (None, None) => {}
                    _ => self.respeak(id, |_| true)?,
                }
                if !self.undoing && was["type"] == "choice" && now["type"] == "choice" {
                    self.follow_names(id, &names(&was), &names(&now))?;
                }
            }
        }
        self.edits.push(Edit::Row { table, id: id.into(), was: Some(was), now });
        Ok(())
    }

    fn fields_of(&self, kind: &str) -> Do<Vec<String>> {
        let mut st = self.conn.prepare_cached("SELECT id FROM fields WHERE kind = ?1 ORDER BY id")?;
        Ok(st.query_map([kind], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?)
    }

    /// Everything that holds this detail, or is at either end of this link.
    fn reread(&mut self, field: &str) -> Do {
        let mut st = self.conn.prepare_cached("SELECT address FROM details WHERE field = ?1 UNION SELECT src FROM detail_links WHERE field = ?1 UNION SELECT dst FROM detail_links WHERE field = ?1")?;
        let found = st.query_map([field], |r| text_at(r, 0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        self.seen.reread.extend(found);
        Ok(())
    }

    /// The things whose words in this detail changed for Search (`which`: the words held there, or
    /// each choice's id; "" for a number).
    fn respeak(&mut self, field: &str, which: impl Fn(&str) -> bool) -> Do {
        let mut st = self.conn.prepare_cached("SELECT address, text FROM details WHERE field = ?1 AND (text <> '' OR num IS NOT NULL)")?;
        let mut rows = st.query([field])?;
        while let Some(r) = rows.next()? {
            if words_at(r, 1)?.map_or_else(|| which(""), |t| t.split_whitespace().any(&which)) {
                self.seen.respoken.insert(r.get(0)?);
            }
        }
        Ok(())
    }

    /// A choice's new name, followed in the calculations that compare with it.
    fn follow_names(&mut self, field: &str, was: &HashMap<String, String>, now: &HashMap<String, String>) -> Do {
        let renamed: Vec<(String, String)> = was.iter().filter_map(|(id, a)| now.get(id).filter(|b| *b != a).map(|b| (a.clone(), b.clone()))).collect();
        if renamed.is_empty() {
            return Ok(());
        }
        for f in fields(self.conn)? {
            let mut options = f.options;
            if f.typ == "calc" && options.get_mut("calc").is_some_and(|c| calc::rename_choices(c, field, &renamed)) {
                // (It reads what it read: never refused for going round already.)
                let looked_at = self.calcs.len();
                self.set_row(Table::Fields, &f.id, obj(json!({ "options": options.to_string() })))?;
                self.calcs.truncate(looked_at);
            }
        }
        Ok(())
    }

    fn new_row(&mut self, table: Table, id: &str, mut row: Map<String, Json>) -> Do {
        insert(self.conn, table.name(), &row)?;
        row.retain(|c, _| table.columns().split(", ").any(|x| x == c));
        row.insert("gone_at".into(), Json::Null);
        self.named.push((table, id.into()));
        if table == Table::Kinds { &mut self.seen.kinds } else { &mut self.seen.fields }.insert(id.into());
        self.edits.push(Edit::Row { table, id: id.into(), was: None, now: row });
        Ok(())
    }

    // ---- The patches ----

    fn patch(&mut self, p: &Patch) -> Do {
        match p {
            Patch::KindMake { id, name: n, symbol: s, sort, home } => {
                self.new_id(Table::Kinds, id, KINDS)?;
                let n = name(n)?;
                let place = home.as_ref().map(|h| self.kind_home(h)).transpose()?;
                let row = json!({ "id": id, "name": n, "symbol": symbol(s), "place_id": place, "sort": number(*sort)?, "made_at": self.look.now });
                self.new_row(Table::Kinds, id, obj(row))
            }
            Patch::KindSet { id, name: n, symbol: s, sort, place, home, gone } => {
                let Some(was) = self.row(Table::Kinds, id)? else { return no("gone", &[]) };
                let mut to = Map::new();
                if let Some(n) = n {
                    to.insert("name".into(), json!(name(n)?));
                }
                if let Some(s) = s {
                    to.insert("symbol".into(), json!(symbol(s)));
                }
                if let Some(sort) = sort {
                    to.insert("sort".into(), json!(number(*sort)?));
                }
                if let Some(home) = home {
                    to.insert("place_id".into(), json!(self.kind_home(home)?));
                } else if let Some(place) = place {
                    place.map_or(Ok(()), |p| self.board(p))?;
                    to.insert("place_id".into(), json!(place));
                }
                self.gone(&was, *gone, &mut to)?;
                self.set_row(Table::Kinds, id, to)
            }
            Patch::FieldMake { id, kind, name: n, typ, options, sort, quiet } => {
                self.new_id(Table::Fields, id, FIELDS)?;
                self.live_kind(kind)?;
                let options = self.options(typ, Some(options), None)?;
                let row = json!({ "id": id, "kind": kind, "name": name(n)?, "type": typ, "options": options.to_string(), "sort": number(*sort)?, "quiet": *quiet as i64 });
                if typ == "calc" {
                    self.calcs.push(id.clone());
                    self.made.push(id.clone());
                }
                self.new_row(Table::Fields, id, obj(row))
            }
            Patch::FieldSet { id, name: n, typ, options, sort, quiet, gone } => self.field_set(id, n.as_deref(), typ.as_deref(), options.as_ref(), *sort, *quiet, *gone),
            Patch::Give { of, kind } => {
                if let Some(k) = kind {
                    self.live_kind(k)?;
                }
                let a = self.thing(of)?;
                self.give(&a, kind.as_deref())
            }
            Patch::Cell { of, field, cell } => {
                let a = self.thing(of)?;
                self.cell(&a, field, cell.as_ref())
            }
            Patch::Reread { field, cells } => {
                let Some(f) = fields(self.conn)?.into_iter().find(|f| f.id == *field && !matches!(f.typ.as_str(), "calc" | "link" | "back")) else { return no("gone", &[]) };
                for (a, cell) in cells {
                    let now = held_as(&f, cell.as_ref())?;
                    if self.held(a, field)? != Held::default() {
                        self.hold(a, field, now)?;
                    }
                }
                Ok(())
            }
            Patch::Home { notes, home } => match vault::set_home(self.conn, notes, home, self.look)? {
                Answer::No { why, names, .. } => Err(Stop::No(Refused { why, names })),
                Answer::Yes { it, .. } => {
                    self.moved(it);
                    Ok(())
                }
            },
        }
    }

    /// An id the page made: 32 hex digits, nobody's yet, and room for one more.
    fn new_id(&self, table: Table, id: &str, most: i64) -> Do {
        let taken: bool = self.conn.query_row("SELECT EXISTS(SELECT 1 FROM kinds WHERE id = ?1) OR EXISTS(SELECT 1 FROM fields WHERE id = ?1)", [id], |r| r.get(0))?;
        if !calc::is_id(id) || taken {
            return no("id", &[]);
        }
        let there: i64 = self.conn.query_row(&format!("SELECT COUNT(*) FROM {}", table.name()), [], |r| r.get(0))?;
        if there >= most { no("limit", &[]) } else { Ok(()) }
    }

    fn live_kind(&self, id: &str) -> Do {
        let there: bool = self.conn.query_row("SELECT EXISTS(SELECT 1 FROM kinds WHERE id = ?1 AND gone_at IS NULL)", [id], |r| r.get(0))?;
        if there { Ok(()) } else { no("gone", &[]) }
    }

    /// `gone`: taken out now, or put back.
    fn gone(&mut self, was: &Map<String, Json>, gone: Option<bool>, to: &mut Map<String, Json>) -> Do {
        match (gone, was["gone_at"].is_null()) {
            (Some(true), true) => to.insert("gone_at".into(), json!(self.clock()?)),
            (Some(false), false) => to.insert("gone_at".into(), Json::Null),
            _ => None,
        };
        Ok(())
    }

    #[allow(clippy::too_many_arguments)] // (A patch's own keys.)
    fn field_set(&mut self, id: &str, n: Option<&str>, typ: Option<&str>, options: Option<&Json>, sort: Option<f64>, quiet: Option<bool>, gone: Option<bool>) -> Do {
        let Some(was) = self.row(Table::Fields, id)? else { return no("gone", &[]) };
        let before = was["type"].as_str().unwrap_or("").to_string();
        let typ = typ.unwrap_or(&before);
        let mut to = Map::new();
        if let Some(n) = n {
            to.insert("name".into(), json!(name(n)?));
        }
        if let Some(sort) = sort {
            to.insert("sort".into(), json!(number(sort)?));
        }
        if let Some(quiet) = quiet {
            to.insert("quiet".into(), json!(quiet as i64));
        }
        self.gone(&was, gone, &mut to)?;
        let old: Json = serde_json::from_str(was["options"].as_str().unwrap_or("")).unwrap_or_default();
        if options.is_some() || typ != before {
            // (The other side of a link is only that.)
            if before == "back" || typ == "back" {
                return no("type", &[typ]);
            }
            let mut now = self.options(typ, options, Some((&before, &old)))?;
            if let Some(lost) = lost(&old, &now) {
                now["lost"] = json!(lost);
            }
            to.insert("type".into(), json!(typ));
            to.insert("options".into(), json!(now.to_string()));
            // (What it reads may be words by now: its unit can be changed all the same.)
            if typ == "calc" && (typ != before || old.get("calc") != now.get("calc")) {
                self.made.push(id.into());
            }
            // A link that gets another other side lets the one it had go.
            let side = |o: &Json| o.get("back").and_then(Json::as_str).map(String::from);
            if before == "link"
                && let Some(b) = side(&old).filter(|b| Some(b) != side(&now).as_ref())
            {
                self.side(&b, true)?;
            }
        }
        self.set_row(Table::Fields, id, to)?;
        // Its other side goes, and comes back, with it.
        let now = self.row(Table::Fields, id)?.unwrap_or_default();
        let link = |r: &Map<String, Json>| r["type"] == "link" && r["gone_at"].is_null();
        if link(&was) != link(&now) && (before == "link" || typ == "link") {
            let options: Json = serde_json::from_str(now["options"].as_str().unwrap_or("")).unwrap_or_default();
            if let Some(b) = options.get("back").and_then(Json::as_str) {
                self.side(b, !link(&now))?;
            }
        }
        Ok(())
    }

    /// A link's other side taken out with it, or back.
    fn side(&mut self, back: &str, gone: bool) -> Do {
        let Some(row) = self.row(Table::Fields, back)? else { return Ok(()) };
        let mut to = Map::new();
        self.gone(&row, Some(gone), &mut to)?;
        self.set_row(Table::Fields, back, to)
    }

    /// A detail's options as they are kept: what this Dobo knows looked at, what it doesn't left
    /// as it is. With another type, what the one before needed stays too, so it can come back.
    fn options(&self, typ: &str, given: Option<&Json>, old: Option<(&str, &Json)>) -> Do<Json> {
        let known: &[&str] = match typ {
            "text" | "web" | "tick" | "date" => &[],
            "number" => &["unit", "decimals"],
            "choice" => &["choices"],
            "link" => &["to", "back", "many"],
            "back" => &["of"],
            "calc" => &["calc", "gives", "unit", "decimals", "by_hand"],
            _ => return no("newer", &[]),
        };
        let mut o = Map::new();
        if let Some((before, Json::Object(was))) = old {
            o.extend(was.iter().filter(|(k, _)| before != typ || !known.contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())));
        }
        match given {
            Some(Json::Object(g)) => o.extend(g.clone()),
            Some(_) => return no("type", &[typ]),
            None => {}
        }
        let words = |v: Option<&Json>| v.and_then(Json::as_str).map(String::from);
        match typ {
            "number" | "calc" => {
                o.retain(|k, v| !(matches!(k.as_str(), "unit" | "decimals") && v.is_null()));
                if let Some(u) = o.get("unit")
                    && u.as_str().is_none_or(|u| u.chars().count() > UNIT)
                {
                    return no("limit", &[]);
                }
                if let Some(d) = o.get("decimals") {
                    let d = d.as_f64().filter(|d| d.fract() == 0.0 && (0.0..=10.0).contains(d));
                    let Some(d) = d else { return no("type", &["number"]) };
                    o.insert("decimals".into(), json!(d as i64));
                }
                if typ == "calc" {
                    o.remove("gives");
                    let tree = calc::shaped(o.get("calc").unwrap_or(&Json::Null)).map_err(Stop::No)?;
                    o.insert("calc".into(), tree);
                }
            }
            "choice" => {
                let Some(of) = o.entry("choices").or_insert_with(|| json!([])).as_array_mut() else { return no("type", &["choice"]) };
                if of.len() > CHOICES {
                    return no("limit", &[]);
                }
                let mut seen: Vec<(String, String)> = vec![];
                for c in of {
                    let id = words(c.get("id")).filter(|id| choice_id(id));
                    let Some(id) = id.filter(|id| seen.iter().all(|s| s.0 != *id)) else { return no("id", &[]) };
                    let n = words(c.get("name")).unwrap_or_default();
                    let n = name(&n)?;
                    if seen.iter().any(|s| places::same_name(&s.1, n)) {
                        return no("name", &[n]);
                    }
                    c["name"] = json!(n);
                    seen.push((id, n.into()));
                }
            }
            "link" => {
                let to = words(o.get("to"));
                // (The kind it names may be taken out meanwhile: the rest of the link can still be changed.)
                let had = old.filter(|(before, _)| *before == "link").and_then(|(_, o)| words(o.get("to")));
                if let Some(to) = to.as_ref().filter(|to| had.as_ref() != Some(to)) {
                    self.live_kind(to)?;
                }
                let back = words(o.get("back")).filter(|_| to.is_some());
                let many = o.get("many") == Some(&json!(true));
                o.extend([("to".to_string(), json!(to)), ("back".to_string(), json!(back)), ("many".to_string(), json!(many))]);
            }
            "back" if words(o.get("of")).is_none() => return no("id", &[]),
            _ => {}
        }
        Ok(Json::Object(o))
    }

    /// Each link touched and its other side name each other (both come in one call).
    fn pairs(&mut self) -> Do {
        if self.seen.fields.is_empty() {
            return Ok(());
        }
        let all: HashMap<String, Field> = fields(self.conn)?.into_iter().map(|f| (f.id.clone(), f)).collect();
        for f in self.seen.fields.iter().filter_map(|id| all.get(id)).filter(|f| f.gone_at.is_none()) {
            let pair = match f.typ.as_str() {
                "link" => named(f, "back").map(|b| (Some(f), all.get(b))),
                "back" => Some((named(f, "of").and_then(|l| all.get(l)), Some(f))),
                _ => None,
            };
            let fits = |l: &Field, b: &Field| {
                l.typ == "link" && b.typ == "back" && named(l, "back") == Some(&b.id) && named(b, "of") == Some(&l.id) && named(l, "to") == Some(&b.kind)
            };
            if pair.is_some_and(|p| !matches!(p, (Some(l), Some(b)) if fits(l, b))) {
                return no("id", &[]);
            }
        }
        Ok(())
    }

    // ---- Things ----

    /// The address of something that can be given a kind or details, with its note and its page (a
    /// board's own note is made now, if it had none).
    fn thing(&mut self, of: &Ref) -> Do<String> {
        let found = match of {
            Ref::Place(p) => Some(*p),
            _ => match address_for(self.conn, of)? {
                Answer::No { why, names, .. } => return Err(Stop::No(Refused { why, names })),
                Answer::Yes { it: ThingIs { thing }, .. } if thing.note_id.is_none() => thing.place_id,
                Answer::Yes { it: ThingIs { thing }, .. } => {
                    self.there(&thing)?;
                    pages::ensure(self.conn, &thing.address)?;
                    return Ok(thing.address);
                }
            },
        };
        let Some(place) = found else { return no("gone", &[]) };
        self.board(place)?;
        let Some((_, thing)) = self.note_of(place)? else { return no("gone", &[]) };
        self.there(&thing)?;
        pages::ensure(self.conn, &thing.address)?;
        Ok(thing.address)
    }

    /// A board's own note. Made now, it is told, and the board with it when that gave it another name
    /// ("Inbox" is "Inbox (2)": vault.rs `own_note`).
    fn note_of(&mut self, place: i64) -> Do<Option<(crate::db::Note, things::Thing)>> {
        let was = places::find(self.conn, place)?.map(|p| p.name);
        let Some((note, thing, made)) = own_note(self.conn, place)? else { return Ok(None) };
        if made {
            self.seen.notes.insert(note.id);
            self.seen.places |= was.as_ref() != Some(&note.title);
        }
        Ok(Some((note, thing)))
    }

    /// (What is archived may be filled in; what is in the Trash is put back first.)
    fn there(&self, t: &things::Thing) -> Do {
        if matches!(t.away.as_deref(), Some("trash" | "gone")) { no("away", &[]) } else { Ok(()) }
    }

    /// A board that is there.
    fn board(&self, place: i64) -> Do {
        match places::find(self.conn, place)?.as_ref().map(|p| p.kind.as_str()) {
            Some("board") => Ok(()),
            Some("folder") => no("folder", &[]),
            Some("board-away") => no("away", &[]),
            Some(_) => no("newer", &[]),
            None => no("gone", &[]),
        }
    }

    fn kind_of(&self, address: &str) -> Do<Option<String>> {
        let found = self.conn.prepare_cached("SELECT kind FROM pages WHERE address = ?1")?.query_row([address], |r| r.get(0)).optional()?;
        Ok(found.flatten())
    }

    fn give(&mut self, address: &str, kind: Option<&str>) -> Do {
        let was = self.kind_of(address)?;
        if was.as_deref() == kind {
            return Ok(());
        }
        self.conn.execute("UPDATE pages SET kind = ?2 WHERE address = ?1", params![address, kind])?;
        self.seen.touched.insert(address.into());
        self.edits.push(Edit::Is { of: address.into(), was, now: kind.map(String::from) });
        Ok(())
    }

    fn held(&self, address: &str, field: &str) -> Do<Held> {
        let mut st = self.conn.prepare_cached("SELECT num, text FROM details WHERE address = ?1 AND field = ?2")?;
        Ok(st.query_row([address, field], |r| Ok(Held { num: num_at(r, 0)?, text: words_at(r, 1)?.map(String::from) })).optional()?.unwrap_or_default())
    }

    fn hold(&mut self, address: &str, field: &str, now: Held) -> Do {
        let was = self.held(address, field)?;
        if same_held(&was, &now) {
            return Ok(());
        }
        if now == Held::default() {
            self.conn.prepare_cached("DELETE FROM details WHERE address = ?1 AND field = ?2")?.execute([address, field])?;
        } else {
            self.conn
                .prepare_cached("INSERT INTO details (address, field, num, text) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (address, field) DO UPDATE SET num = excluded.num, text = excluded.text")?
                .execute(params![address, field, now.num, now.text])?;
        }
        self.seen.touched.insert(address.into());
        self.edits.push(Edit::Cell { of: address.into(), field: field.into(), was, now });
        Ok(())
    }

    /// What a link of this thing names, in order (`back`: what names it).
    fn linked(&self, field: &str, address: &str, back: bool) -> Do<Vec<String>> {
        let sql = if back { format!("SELECT src FROM detail_links WHERE field = ?1 AND dst = ?2 ORDER BY {MADE}") } else { "SELECT dst FROM detail_links WHERE field = ?1 AND src = ?2 ORDER BY sort, dst".into() };
        Ok(self.conn.prepare_cached(&sql)?.query_map([field, address], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?)
    }

    fn link(&mut self, field: &str, src: &str, now: Vec<String>) -> Do {
        let was = self.linked(field, src, false)?;
        if was == now {
            return Ok(());
        }
        let mut out = self.conn.prepare_cached("DELETE FROM detail_links WHERE field = ?1 AND src = ?2 AND dst = ?3")?;
        for dst in was.iter().filter(|d| !now.contains(d)) {
            out.execute([field, src, dst])?;
        }
        let mut put = self.conn.prepare_cached("INSERT INTO detail_links (field, src, dst, sort) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (field, src, dst) DO UPDATE SET sort = excluded.sort")?;
        for (i, dst) in now.iter().enumerate() {
            put.execute(params![field, src, dst, i as f64])?;
        }
        self.seen.touched.insert(src.into());
        self.seen.ends.extend(was.iter().chain(&now).cloned());
        self.edits.push(Edit::Links { field: field.into(), src: src.into(), was, now });
        Ok(())
    }

    /// A detail's whole value.
    fn cell(&mut self, address: &str, field: &str, cell: Option<&Cell>) -> Do {
        let Some(f) = fields(self.conn)?.into_iter().find(|f| f.id == field && f.gone_at.is_none()) else { return no("gone", &[]) };
        self.live_kind(&f.kind)?;
        if self.kind_of(address)?.as_ref() != Some(&f.kind) {
            return no("gone", &[&f.name]);
        }
        match (f.typ.as_str(), cell) {
            ("link" | "back", None) => self.cell_links(address, &f, &[]),
            ("link" | "back", Some(Cell::Links(to))) => self.cell_links(address, &f, to),
            _ => self.hold(address, field, held_as(&f, cell)?),
        }
    }

    fn cell_links(&mut self, address: &str, f: &Field, to: &[String]) -> Do {
        let mut now: Vec<String> = vec![];
        for a in to {
            if !now.contains(a) {
                now.push(a.clone());
            }
        }
        let wrong = || no("type", &["link"]);
        if f.typ == "link" {
            let was = self.linked(&f.id, address, false)?;
            let new = |a: &&String| !was.contains(a);
            if now.len() > 1 && f.options.get("many") != Some(&json!(true)) && now.iter().any(|a| new(&a)) {
                return wrong();
            }
            let kind = named(f, "to").map(String::from);
            now.iter().filter(new).try_for_each(|a| self.end(a, kind.as_deref()))?;
            return self.link(&f.id, address, now);
        }
        // The other side: each of these names this one, and only these.
        let Some(link) = named(f, "of").and_then(|id| fields(self.conn).ok()?.into_iter().find(|l| l.id == id && l.gone_at.is_none() && l.typ == "link")) else {
            return no("gone", &[&f.name]);
        };
        let many = link.options.get("many") == Some(&json!(true));
        let was = self.linked(&link.id, address, true)?;
        for src in was.iter().filter(|s| !now.contains(s)) {
            let mut of = self.linked(&link.id, src, false)?;
            of.retain(|a| a != address);
            self.link(&link.id, src, of)?;
        }
        for src in now.iter().filter(|s| !was.contains(s)) {
            self.end(src, Some(&link.kind))?;
            // (A link to one thing: it leaves the one it named for this one.)
            let mut of = if many { self.linked(&link.id, src, false)? } else { vec![] };
            of.push(address.into());
            self.link(&link.id, src, of)?;
        }
        Ok(())
    }

    /// Something a link may newly name: there, not in the Trash, of the kind it takes.
    fn end(&self, address: &str, kind: Option<&str>) -> Do {
        let Some(t) = thing_at(self.conn, address)? else { return no("gone", &[]) };
        self.there(&t)?;
        if kind.is_some() && self.kind_of(address)?.as_deref() != kind { no("type", &["link"]) } else { Ok(()) }
    }

    // ---- A kind's board ----

    fn kind_home(&mut self, home: &KindHome) -> Do<i64> {
        let (note, place, page) = match home {
            KindHome::Place { place, page } => {
                self.board(*place)?;
                let Some(page) = page else { return Ok(*place) };
                let Some((note, _)) = self.note_of(*place)? else { return no("gone", &[]) };
                (note.id, *place, page)
            }
            KindHome::Make { make, page } => {
                // (Named as the main board, or as a folder there: "Work (2)", never refused. One put
                // away keeps no name from it.)
                let wanted = name(&make.name)?;
                let there = places::list(self.conn)?.into_iter().filter(|p| p.kind != vault::AWAY && p.parent_id.is_none() && p.space == make.space).map(|p| p.name);
                let mut taken: Vec<String> = there.collect();
                if places::main_name(&make.space, wanted) {
                    taken.push(wanted.into());
                }
                let p = places::create(self.conn, &make.space, "board", None, &places::free_name(&taken, wanted), None)?;
                self.seen.places = true;
                let Some((note, thing, _)) = own_note(self.conn, p.id)? else { return no("gone", &[]) };
                self.save(note.id, page.base_rev, &page.doc)?;
                let whole = |table: &str, key: &str, id: Json| Ok::<_, Stop>(row_json(self.conn, &format!("SELECT * FROM {table} WHERE {key} = ?1"), [sql_value(&id)])?.unwrap_or_default());
                let edit = Edit::Board {
                    there: true,
                    place: whole("places", "id", json!(p.id))?,
                    note: whole("notes", "id", json!(note.id))?,
                    thing: whole("things", "address", json!(thing.address))?,
                    doc: page.doc.clone(),
                };
                self.seen.notes.insert(note.id);
                self.edits.push(edit);
                return Ok(p.id);
            }
        };
        let was = pages::read(self.conn, note)?.filter(|p| p.rev > 0).map(|p| p.doc);
        let rev = self.save(note, page.base_rev, &page.doc)?;
        self.seen.notes.insert(note);
        self.edits.push(Edit::Page { note, was, now: Some(page.doc.clone()), rev });
        Ok(place)
    }

    /// The writing's own door; its refusal is this one's.
    fn save(&self, note: i64, base_rev: i64, doc: &str) -> Do<i64> {
        match pages::save(self.conn, note, base_rev, doc, self.look.now)? {
            SaveAnswer::Saved { info, .. } => Ok(info.rev),
            SaveAnswer::Refused { why, .. } => no(why, &[]),
        }
    }

    /// What vault.rs did in this call.
    fn moved(&mut self, c: Changed) {
        self.seen.notes.extend(c.notes.iter().map(|n| n.id));
        self.seen.places |= c.places.is_some();
        self.edits.extend(c.undo.map(|u| Edit::Home { step: u.what }));
        self.other.gone_notes.extend(c.gone_notes);
        self.other.gone_things.extend(c.gone_things);
        self.other.gone_pages.extend(c.gone_pages);
        self.other.things.extend(c.things);
        self.other.settings.extend(c.settings);
        self.other.quiet.extend(c.quiet);
    }

    // ---- Taking back ----

    /// One edit the other way round, where what it wrote is still there.
    fn back(&mut self, e: Edit) -> Do {
        match e {
            Edit::Row { table, id, was, now } => {
                let Some(cur) = self.row(table, &id)? else { return Ok(()) };
                let Some(was) = was else {
                    if self.in_use(table, &id)? {
                        return Ok(());
                    }
                    let mut to = Map::new();
                    self.gone(&cur, Some(true), &mut to)?;
                    return self.set_row(table, &id, to);
                };
                let still = |c: &str| same(c, &cur[c], &now[c]);
                let mut to = Map::new();
                for (c, v) in was.iter().filter(|(c, v)| !same(c, v, &now[c.as_str()]) && still(c)) {
                    // (A type and its options mean something only together.)
                    if matches!(c.as_str(), "type" | "options") && !(still("type") && still("options")) {
                        continue;
                    }
                    let at = if c == "gone_at" && !v.is_null() { json!(self.clock()?) } else { v.clone() };
                    to.insert(c.clone(), at);
                }
                self.set_row(table, &id, to)
            }
            Edit::Is { of, was, now } => {
                let there = thing_at(self.conn, &of)?.is_some();
                let kind = was.as_ref().map(|k| self.row(Table::Kinds, k)).transpose()?.is_none_or(|k| k.is_some());
                if there && kind && self.kind_of(&of)? == now {
                    pages::ensure(self.conn, &of)?;
                    self.give(&of, was.as_deref())?;
                }
                Ok(())
            }
            Edit::Cell { of, field, was, now } => {
                if thing_at(self.conn, &of)?.is_some() && self.row(Table::Fields, &field)?.is_some() && same_held(&self.held(&of, &field)?, &now) {
                    self.hold(&of, &field, was)?;
                }
                Ok(())
            }
            Edit::Links { field, src, was, now } => {
                if thing_at(self.conn, &src)?.is_some() && self.row(Table::Fields, &field)?.is_some() && self.linked(&field, &src, false)? == now {
                    let mut there = vec![];
                    for a in was {
                        if thing_at(self.conn, &a)?.is_some() {
                            there.push(a);
                        }
                    }
                    self.link(&field, &src, there)?;
                }
                Ok(())
            }
            Edit::Board { there: true, place, note, thing, doc } => self.take_board_off(place, note, thing, doc),
            Edit::Board { there: false, place, note, thing, doc } => {
                let taken = |table: &str, id: &Json| self.conn.query_row(&format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ?1)"), [sql_value(id)], |r| r.get::<_, bool>(0));
                if taken("places", &place["id"])? || taken("notes", &note["id"])? {
                    return Ok(());
                }
                insert(self.conn, "places", &place)?;
                insert(self.conn, "notes", &note)?;
                insert(self.conn, "things", &thing)?;
                let id = note["id"].as_i64().unwrap_or_default();
                self.save(id, 0, &doc)?;
                self.seen.notes.insert(id);
                self.seen.places = true;
                self.edits.push(Edit::Board { there: true, place, note, thing, doc });
                Ok(())
            }
            Edit::Page { note, was, now, rev } => {
                // (As it was written, or its list only looked at another way since.)
                let there = pages::read(self.conn, note)?.filter(|p| p.rev == rev || same_page(&p.doc, now.as_deref().unwrap_or(NO_PAGE)));
                if let Some(p) = there {
                    let rev = self.save(note, p.rev, was.as_deref().unwrap_or(NO_PAGE))?;
                    self.seen.notes.insert(note);
                    self.edits.push(Edit::Page { note, was: now.map(|_| p.doc), now: was, rev });
                }
                Ok(())
            }
            Edit::Home { step } => {
                if let Answer::Yes { it, .. } = vault::undo(self.conn, &step, self.look)? {
                    self.moved(it);
                }
                Ok(())
            }
        }
    }

    /// Whether a kind this step made is something else's by now (it stays, with the details made
    /// with it).
    fn in_use(&self, table: Table, id: &str) -> Do<bool> {
        let kind: String = if table == Table::Kinds { id.into() } else { self.conn.query_row("SELECT kind FROM fields WHERE id = ?1", [id], |r| r.get(0))? };
        if !self.news.contains(&kind) {
            return Ok(false);
        }
        Ok(self.conn.query_row("SELECT EXISTS(SELECT 1 FROM pages WHERE kind = ?1)", [kind], |r| r.get(0))?)
    }

    /// The board a kind was made with, deleted with its own note and page, when nothing a person made is
    /// on it nor names it (`same_page`, for its writing).
    fn take_board_off(&mut self, place: Map<String, Json>, note: Map<String, Json>, thing: Map<String, Json>, doc: String) -> Do {
        let (p, n, a) = (place["id"].as_i64().unwrap_or_default(), note["id"].as_i64().unwrap_or_default(), thing["address"].as_str().unwrap_or("").to_string());
        let as_made: bool = self.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM places WHERE id = ?1 AND kind = 'board' AND name = ?4 AND space = ?5 AND parent_id IS NULL)
                AND EXISTS(SELECT 1 FROM things WHERE address = ?3 AND note_id = ?2 AND place_id = ?1 AND away IS NULL)
                AND NOT EXISTS(SELECT 1 FROM pages WHERE address = ?3 AND (kind IS NOT NULL OR details <> 0))
                AND NOT EXISTS(SELECT 1 FROM wall_items WHERE board = CAST(?1 AS TEXT) AND kind <> 'note' AND deleted_at IS NULL)
                AND NOT EXISTS(SELECT 1 FROM notes WHERE board_id = ?1 AND id <> ?2)
                AND NOT EXISTS(SELECT 1 FROM items WHERE note_id = ?2) AND NOT EXISTS(SELECT 1 FROM pictures WHERE note_id = ?2)
                AND NOT EXISTS(SELECT 1 FROM kinds WHERE place_id = ?1 AND gone_at IS NULL)
                AND NOT EXISTS(SELECT 1 FROM detail_links WHERE dst = ?3) AND NOT EXISTS(SELECT 1 FROM page_links WHERE dst = ?3)
                AND NOT EXISTS(SELECT 1 FROM line_links WHERE dst = ?3)",
            params![p, n, a, place["name"].as_str(), place["space"].as_str()],
            |r| r.get(0),
        )?;
        // (Done again, it comes back as it is now.)
        // (Made with nothing on its page, it has none yet: as it was made.)
        let now = pages::read(self.conn, n)?.filter(|p| p.rev > 0).map(|p| p.doc);
        if !as_made || now.as_ref().is_some_and(|now| !same_page(now, &doc)) {
            return Ok(());
        }
        let doc = now.unwrap_or(doc);
        pages::drop_of_note(self.conn, n)?;
        db::delete_note(self.conn, n)?;
        self.conn.execute("DELETE FROM things WHERE address = ?1", [&a])?;
        self.conn.execute("DELETE FROM places WHERE id = ?1", [p])?;
        self.seen.places = true;
        self.other.gone_notes.push(n);
        self.other.gone_things.push(a.clone());
        self.other.gone_pages.push(a);
        self.edits.push(Edit::Board { there: false, place, note, thing, doc });
        Ok(())
    }

    // ---- The end ----

    /// No two kinds there of one name, nor two details of one kind.
    fn names(&self) -> Do {
        for (table, id) in &self.named {
            let mine = if *table == Table::Kinds { "''" } else { "kind" };
            let sql = format!(
                "SELECT a.name, b.name FROM {0} a JOIN {0} b ON b.id <> a.id WHERE a.id = ?1 AND a.gone_at IS NULL AND b.gone_at IS NULL AND {1} = {2}",
                table.name(),
                mine.replace("kind", "a.kind"),
                mine.replace("kind", "b.kind")
            );
            let mut st = self.conn.prepare(&sql)?;
            let mut rows = st.query([id])?;
            while let Some(r) = rows.next()? {
                let (a, b) = (text_at(r, 0)?, text_at(r, 1)?);
                if places::same_name(&a, &b) {
                    return no("name", &[&a]);
                }
            }
        }
        Ok(())
    }

    fn finish(mut self) -> Do<Changed> {
        self.names()?;
        for a in &self.seen.touched {
            count_filled(self.conn, a)?;
            // (What it comes back as, should an older Dobo delete its note.)
            if let Some(note) = thing_at(self.conn, a)?.and_then(|t| t.note_id) {
                pages::refresh(self.conn, note)?;
            }
        }
        for a in self.seen.touched.union(&self.seen.respoken) {
            self.conn.prepare_cached("UPDATE pages SET krev = krev + 1 WHERE address = ?1")?.execute([a])?;
        }
        if let Some(no) = calc::refused(self.conn, &self.calcs, &self.made)? {
            return Err(Stop::No(no));
        }
        if !(self.seen.fields.is_empty() && self.seen.kinds.is_empty()) {
            let all = fields(self.conn)?;
            for (id, gives) in calc::gives_now(self.conn, &all)? {
                // (Options a damaged file has that can't be read are left as they are.)
                let Some(row) = self.row(Table::Fields, &id)? else { continue };
                let Ok(Json::Object(mut options)) = serde_json::from_str(row["options"].as_str().unwrap_or("")) else { continue };
                options.insert("gives".into(), json!(gives));
                self.conn.execute("UPDATE fields SET options = ?2 WHERE id = ?1", [&id, &Json::Object(options).to_string()])?;
                self.seen.fields.insert(id);
            }
        }
        // (Never in the way of the change itself: what was noted stays for keeper.rs.)
        let results = calc::settle_soon(self.conn, self.look.now).unwrap_or_else(|e| {
            eprintln!("The calculations couldn't follow a change yet: {e}");
            None
        });
        self.changed(results.unwrap_or_default())
    }

    /// All that was touched, as it is now.
    fn changed(self, results: Vec<ResultRow>) -> Do<Changed> {
        let Door { conn, seen, mut other, edits, .. } = self;
        let mut out = Changed { gone_notes: other.gone_notes, gone_things: other.gone_things, gone_pages: other.gone_pages, settings: other.settings, quiet: other.quiet, results, ..Default::default() };
        let notes: Vec<i64> = seen.notes.into_iter().filter(|n| !out.gone_notes.contains(n)).collect();
        rows_now(conn, &mut out, &notes, seen.places)?;
        let mut rows = vec![];
        let more: Vec<String> = other.things.drain(..).map(|t| t.address).collect();
        // (A type changed can bring thousands: never looked for one by one among the others.)
        let paged: HashSet<String> = out.pages.iter().map(|p| p.address.clone()).collect();
        let there: HashSet<String> = out.things.iter().map(|t| t.address.clone()).collect();
        for a in seen.touched.iter().chain(&seen.ends).chain(&seen.respoken).chain(&seen.reread).chain(&more).collect::<BTreeSet<_>>() {
            let Some(t) = thing_at(conn, a)? else { continue };
            if let Some(n) = t.note_id {
                if (seen.touched.contains(a) || seen.respoken.contains(a)) && !paged.contains(a) {
                    out.pages.extend(pages::info_of(conn, n)?);
                }
                if [&seen.touched, &seen.ends, &seen.reread].iter().any(|s| s.contains(a)) {
                    rows.push((n, a.clone()));
                }
            }
            if !there.contains(a) {
                out.things.push(t);
            }
        }
        out.rows = rows_at(conn, rows)?;
        out.kinds = kinds(conn)?.into_iter().filter(|k| seen.kinds.contains(&k.id)).collect();
        out.fields = fields(conn)?.into_iter().filter(|f| seen.fields.contains(&f.id)).collect();
        if !edits.is_empty() {
            out.undo = Some(vault::Step::new("kinds", serde_json::to_value(edits).map_err(err)?));
        }
        Ok(out)
    }
}
