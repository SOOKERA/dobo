// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Kinds ("This is a… Book") and their details: a kind is given to a note or a board afterwards
//! and brings its fields; changing it loses nothing (the other kind's details wait, hidden).
//! Kinds and details have a door of their own (`write`), apart from the writing's (pages.rs), so
//! rating a book never clashes with its open page. Each change is all or nothing, with the
//! calculations that depend on it worked out in the same transaction (calc.rs).

use crate::db::{self, Result, err};
use crate::things::Look;
use crate::vault::{Answer, Changed, Home, Ref};
use rusqlite::{Connection, types::ValueRef};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

/// A kind ("Book"), for both spaces.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Kind {
    /// 32 hex digits, made by the page.
    pub id: String,
    pub name: String,
    /// One of the page's symbols, by its name.
    pub symbol: String,
    /// Its board ("Books"); None: it has none.
    pub place_id: Option<i64>,
    pub sort: f64,
    pub made_at: i64,
    /// Taken out of Dobo (on the Trash's clock): gone 30 days later (`purge`).
    pub gone_at: Option<i64>,
}

/// One of a kind's details ("Author").
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Field {
    pub id: String,
    /// Its kind's id (never changes).
    pub kind: String,
    pub name: String,
    /// "text", "number", "date", "choice", "tick", "web", "link", "back" or "calc".
    #[serde(rename = "type")]
    pub typ: String,
    /// What its type needs (a number's unit, a choice's options, a link's kind, a calculation).
    pub options: serde_json::Value,
    pub sort: f64,
    /// Behind "2 more".
    pub quiet: bool,
    pub gone_at: Option<i64>,
}

/// A detail's value as it goes to the page and back: a number (a tick: 0 or 1), words (a date
/// "2026-12-21", a choice's id, a web address), the addresses a link names, or why a calculation
/// has none. Words under a type they aren't of say what is kept from before it changed.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum Cell {
    Num(f64),
    Text(String),
    Links(Vec<String>),
    Err { err: String },
}

/// A thing's details: typed, linked and worked out, by field.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ListRow {
    pub note: i64,
    pub address: String,
    pub cells: BTreeMap<String, Cell>,
}

/// A calculation's result on a thing, as it is now (None: nothing any more).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ResultRow {
    pub address: String,
    pub field: String,
    pub cell: Option<Cell>,
}

/// What a list gathers: every thing of a kind, or the notes of a board (by its address). `Field`:
/// what holds something in a detail, wherever it is, what it is by now and the Trash included (a
/// type about to change reads them all).
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum ListOf {
    Kind(String),
    Board(String),
    Field(String),
}

/// The writing a kind's board gets with the kind: the page's JSON with its list, saved at
/// `base_rev`.
#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct FirstPage {
    pub base_rev: i64,
    pub doc: String,
}

/// The board of a new kind.
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum KindHome {
    /// One made now.
    Make { make: NewBoard, page: FirstPage },
    /// One that is there already under that name.
    Place { place: i64, page: Option<FirstPage> },
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct NewBoard {
    pub space: String,
    pub name: String,
}

/// One change of `write`. What a `…Set` leaves out stays as it is.
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "do", rename_all = "snake_case")]
pub enum Patch {
    KindMake {
        id: String,
        name: String,
        symbol: String,
        sort: f64,
        home: Option<KindHome>,
    },
    KindSet {
        id: String,
        name: Option<String>,
        symbol: Option<String>,
        sort: Option<f64>,
        /// Left out: as it is. `null`: no board.
        #[serde(default, deserialize_with = "given")]
        place: Option<Option<i64>>,
        /// A board for one that has none any more, as `KindMake` gives the first of them (`place`
        /// gives way to it).
        home: Option<KindHome>,
        gone: Option<bool>,
    },
    FieldMake {
        id: String,
        kind: String,
        name: String,
        #[serde(rename = "type")]
        typ: String,
        options: serde_json::Value,
        sort: f64,
        quiet: bool,
    },
    FieldSet {
        id: String,
        name: Option<String>,
        #[serde(rename = "type")]
        typ: Option<String>,
        options: Option<serde_json::Value>,
        sort: Option<f64>,
        quiet: Option<bool>,
        gone: Option<bool>,
    },
    /// "This is a…" (None: none any more).
    Give { of: Ref, kind: Option<String> },
    /// A detail's whole value (None: emptied).
    Cell { of: Ref, field: String, cell: Option<Cell> },
    /// What things hold in a detail whose type has just changed, by their addresses, as the page reads
    /// it now ("412" is 412). What holds nothing there is left so.
    Reread { field: String, cells: Vec<(String, Option<Cell>)> },
    /// Notes moved in the same step (Book → Recipe).
    Home { notes: Vec<i64>, home: Home },
}

/// Tells `null` (Some(None)) from a key left out (None).
fn given<'de, D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Option<Option<i64>>, D::Error> {
    Option::<i64>::deserialize(d).map(Some)
}

/// Words of a kind's or a detail's row. (A damaged file's, with bytes that are no letter: those
/// shown as "�", never a failure that would take all the kinds away.)
pub(crate) fn text_at(r: &rusqlite::Row, col: usize) -> rusqlite::Result<String> {
    Ok(match r.get_ref(col)? {
        ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned(),
        _ => String::new(),
    })
}

/// Every kind, removed ones too.
pub fn kinds(conn: &Connection) -> Result<Vec<Kind>> {
    let mut st = conn.prepare("SELECT id, name, symbol, place_id, sort, made_at, gone_at FROM kinds ORDER BY sort, id").map_err(err)?;
    st.query_map([], |r| {
        Ok(Kind { id: text_at(r, 0)?, name: text_at(r, 1)?, symbol: text_at(r, 2)?, place_id: r.get(3)?, sort: r.get(4)?, made_at: r.get(5)?, gone_at: r.get(6)? })
    })
    .map_err(err)?
    .collect::<rusqlite::Result<Vec<_>>>()
    .map_err(err)
}

/// Every detail of every kind, removed ones too. (Options that aren't JSON read as none.)
pub fn fields(conn: &Connection) -> Result<Vec<Field>> {
    let mut st = conn.prepare("SELECT id, kind, name, type, options, sort, quiet, gone_at FROM fields ORDER BY kind, sort, id").map_err(err)?;
    st.query_map([], |r| {
        Ok(Field {
            id: text_at(r, 0)?,
            kind: text_at(r, 1)?,
            name: text_at(r, 2)?,
            typ: text_at(r, 3)?,
            options: serde_json::from_str(&text_at(r, 4)?).ok().filter(serde_json::Value::is_object).unwrap_or_else(|| serde_json::json!({})),
            sort: r.get(5)?,
            quiet: r.get::<_, i64>(6)? != 0,
            gone_at: r.get(7)?,
        })
    })
    .map_err(err)?
    .collect::<rusqlite::Result<Vec<_>>>()
    .map_err(err)
}

// ---- Reading ----

/// SQL: thing `t` is neither in the Trash nor told to go for good (vault.rs `drop_away`: shown
/// nowhere any more, deleted at the next start).
const THERE: &str = "(t.away IS NULL OR t.away NOT IN ('trash', 'gone'))";

/// A number as a cell may hold one. (A crafted file's words in a number's column, or an infinity:
/// nothing, never a failure that would hide the whole list.)
pub(crate) fn num_at(r: &rusqlite::Row, col: usize) -> rusqlite::Result<Option<f64>> {
    Ok(match r.get_ref(col)? {
        ValueRef::Real(n) if n.is_finite() => Some(n),
        ValueRef::Integer(n) => Some(n as f64),
        _ => None,
    })
}

/// Words as a cell may hold them (none: nothing, or not words).
pub(crate) fn words_at<'a>(r: &'a rusqlite::Row, col: usize) -> rusqlite::Result<Option<&'a str>> {
    Ok(r.get_ref(col)?.as_str_or_null().ok().flatten().filter(|t| !t.is_empty()))
}

/// A thing's details (None: it has no kind and none filled).
pub fn details_of(conn: &Connection, of: &Ref) -> Result<Option<ListRow>> {
    let thing = match of {
        Ref::Note(id) => crate::things::row(conn, "note_id = ?1", [id])?,
        Ref::Place(id) => crate::things::row(conn, "place_id = ?1", [id])?,
        Ref::Address(a) => crate::vault::thing_at(conn, a)?,
    };
    let Some((note, address)) = thing.and_then(|t| Some((t.note_id?, t.address))) else { return Ok(None) };
    let has_kind: bool =
        conn.query_row("SELECT EXISTS(SELECT 1 FROM pages WHERE address = ?1 AND kind IS NOT NULL AND gone_at IS NULL)", [&address], |r| r.get(0)).map_err(err)?;
    Ok(rows_at(conn, vec![(note, address)])?.pop().filter(|r| has_kind || !r.cells.is_empty()))
}

/// A list's rows, in no order: the Trash left out (but for `Field`), archived ones in (the page
/// hides them). A board's: its notes that have an address, never its own.
pub fn rows(conn: &Connection, of: &ListOf) -> Result<Vec<ListRow>> {
    // (CROSS JOIN keeps the order written: from the kinds' own index, never a walk through
    // `pages`, whose rows carry the writing.)
    let (sql, arg) = match of {
        ListOf::Kind(id) => (
            format!(
                "SELECT n.id, p.address FROM pages p CROSS JOIN things t ON t.address = p.address CROSS JOIN notes n ON n.id = t.note_id
                 WHERE p.kind = ?1 AND p.gone_at IS NULL AND {THERE}"
            ),
            id,
        ),
        ListOf::Board(address) => (
            format!(
                "SELECT n.id, t.address FROM things b CROSS JOIN notes n ON n.board_id = b.place_id CROSS JOIN things t ON t.note_id = n.id
                 WHERE b.address = ?1 AND t.address <> b.address AND {THERE}"
            ),
            address,
        ),
        ListOf::Field(id) => (
            "SELECT n.id, d.address FROM details d CROSS JOIN things t ON t.address = d.address CROSS JOIN notes n ON n.id = t.note_id
             WHERE d.field = ?1 AND (d.num IS NOT NULL OR d.text <> '')"
                .to_string(),
            id,
        ),
    };
    let found = conn
        .prepare_cached(&sql)
        .and_then(|mut st| st.query_map([arg], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?;
    rows_at(conn, found)
}

/// SQL: what names a thing (`detail_links.src`) in the order it was made (its note's), wherever that shows:
/// a cell, `join`, "Linked from". An address is random: by it, a client's projects came in no order at all.
pub(crate) const MADE: &str = "(SELECT note_id FROM things WHERE address = src) NULLS LAST, src";

/// These things' details (each its note and its address): everything filled on them, of whatever
/// kind, removed details too, so a kind changed or a detail put back shows at once; the page draws
/// the columns it shows. A link gives every address it names, those in the Trash too (the page
/// knows what is where). A value kept from before its detail's type changed is given as it reads
/// now (`read_as`).
pub(crate) fn rows_at(conn: &Connection, things: Vec<(i64, String)>) -> Result<Vec<ListRow>> {
    let fields: HashMap<String, Field> = fields(conn)?.into_iter().map(|f| (f.id.clone(), f)).collect();
    let typ = |id: &str| fields.get(id).map(|f| f.typ.as_str());
    let before: HashMap<&str, Choices> = fields.values().map(|f| (f.id.as_str(), choices_before(&f.options))).filter(|(_, c)| !c.is_empty()).collect();
    let links: Vec<&String> = fields.values().filter(|f| f.typ == "link").map(|f| &f.id).collect();
    let backs: HashMap<&str, &String> = fields.values().filter(|f| f.typ == "back").filter_map(|f| Some((f.options.get("of")?.as_str()?, &f.id))).collect();
    let read = || -> rusqlite::Result<Vec<ListRow>> {
        let mut typed = conn.prepare_cached("SELECT field, num, text FROM details WHERE address = ?1")?;
        let mut worked = conn.prepare_cached("SELECT field, num, text, err FROM results WHERE address = ?1")?;
        let mut named = conn.prepare_cached("SELECT dst FROM detail_links WHERE field = ?1 AND src = ?2 ORDER BY sort, dst")?;
        let mut naming = conn.prepare_cached(&format!("SELECT field, src FROM detail_links WHERE dst = ?1 ORDER BY field, {MADE}"))?;
        let mut out = Vec::with_capacity(things.len());
        for (note, address) in things {
            let mut cells = BTreeMap::new();
            let mut st = typed.query([&address])?;
            while let Some(r) = st.next()? {
                let Some((id, t)) = words_at(r, 0)?.and_then(|id| Some((id, typ(id)?))).filter(|(_, t)| !matches!(*t, "calc" | "back")) else { continue };
                if let Some(cell) = read_as(t, before.get(id).map_or(&[], Vec::as_slice), num_at(r, 1)?, words_at(r, 2)?) {
                    cells.insert(id.to_string(), cell);
                }
            }
            let mut st = worked.query([&address])?;
            while let Some(r) = st.next()? {
                let Some(id) = words_at(r, 0)?.filter(|id| typ(id) == Some("calc")) else { continue };
                let why = words_at(r, 3)?.map(|e| Cell::Err { err: e.to_string() });
                if let Some(cell) = why.or(cell_of(num_at(r, 1)?, words_at(r, 2)?)) {
                    cells.insert(id.to_string(), cell);
                }
            }
            for id in &links {
                let to = named.query_map([id.as_str(), &address], |r| text_at(r, 0))?.collect::<rusqlite::Result<Vec<String>>>()?;
                // (Over the words typed before the detail was made a link, if any.)
                if !to.is_empty() {
                    cells.insert(id.to_string(), Cell::Links(to));
                }
            }
            let mut st = naming.query([&address])?;
            while let Some(r) = st.next()? {
                let (Some(link), Some(src)) = (words_at(r, 0)?, words_at(r, 1)?) else { continue };
                let Some(back) = backs.get(link).filter(|_| typ(link) == Some("link")) else { continue };
                match cells.entry(back.to_string()).or_insert_with(|| Cell::Links(vec![])) {
                    Cell::Links(from) => from.push(src.to_string()),
                    other => *other = Cell::Links(vec![src.to_string()]),
                }
            }
            out.push(ListRow { note, address, cells });
        }
        Ok(out)
    };
    read().map_err(err)
}

fn cell_of(num: Option<f64>, text: Option<&str>) -> Option<Cell> {
    num.map(Cell::Num).or(text.map(|t| Cell::Text(t.to_string())))
}

/// (id, name), in order.
type Choices<'a> = Vec<(&'a str, &'a str)>;

/// The choices of a detail, in order: (id, name).
pub(crate) fn choices(options: &serde_json::Value) -> Choices<'_> {
    let all = options.get("choices").and_then(|c| c.as_array()).into_iter().flatten();
    all.filter_map(|c| Some((c.get("id")?.as_str()?, c.get("name")?.as_str()?))).collect()
}

/// The names of the choices a cell holds (`ids`: one, or several with spaces between), in the
/// detail's order; none for a choice that is no longer there.
pub(crate) fn names_of(choices: &[(&str, &str)], ids: &str) -> String {
    each_name(choices, ids).join(", ")
}

/// The same, one by one.
pub(crate) fn each_name<'a>(choices: &[(&str, &'a str)], ids: &str) -> Vec<&'a str> {
    let held: Vec<&str> = ids.split_whitespace().collect();
    choices.iter().filter(|(id, _)| held.contains(id)).map(|(_, name)| *name).collect()
}

// A type changed rewrites nothing: what was there waits under the new one ("about 300" under a
// number, a choice's id under words) and is back with the one it had. What it says meanwhile is
// worked out here, once for all: the page, the calculations, Search and the exports agree.

/// The choices a detail has or had ("Late" made words: it is read by them), those taken out of its
/// list (`lost`, door.rs) with no name.
pub(crate) fn choices_before(options: &serde_json::Value) -> Choices<'_> {
    let mut all = choices(options);
    if !all.is_empty() || options.get("lost").is_some() {
        all.extend(options.get("lost").and_then(|l| l.as_array()).into_iter().flatten().filter_map(|id| Some((id.as_str()?, ""))));
    }
    all
}

/// What a detail holds, as words: choices by their names, a number written out (in the language
/// shown), anything else as it was typed. None: nothing.
pub(crate) fn words_held(before: &[(&str, &str)], num: Option<f64>, text: Option<&str>) -> Option<String> {
    let Some(t) = text.filter(|t| !t.is_empty()) else { return num.map(crate::calc::number_words) };
    let mut ids = t.split_whitespace().peekable();
    if before.is_empty() || ids.peek().is_none() || !ids.all(|id| before.iter().any(|c| c.0 == id)) {
        return Some(t.to_string());
    }
    let named: Vec<(&str, &str)> = before.iter().filter(|c| !c.1.is_empty()).copied().collect();
    Some(names_of(&named, t)).filter(|n| !n.is_empty())
}

/// What a detail holds, as its type reads it now: a cell of that type, or the words of what isn't
/// one (shown empty with that reason, counted and exported as nothing: `fits`).
pub(crate) fn read_as(typ: &str, before: &[(&str, &str)], num: Option<f64>, text: Option<&str>) -> Option<Cell> {
    match typ {
        "number" if num.is_some() => num.map(Cell::Num),
        // (Unticked is as if it had never been.)
        "tick" if num.is_some() => num.filter(|n| *n != 0.0).map(|_| Cell::Num(1.0)),
        "choice" if num.is_none() => text.map(|t| Cell::Text(t.to_string())),
        "text" | "web" | "number" | "tick" | "date" | "choice" | "link" => words_held(before, num, text).map(Cell::Text),
        // (A newer Dobo's.)
        _ => cell_of(num, text),
    }
}

/// Whether a cell is a value of its detail's type, not what was typed under another.
pub(crate) fn fits(f: &Field, cell: &Cell) -> bool {
    match (f.typ.as_str(), cell) {
        ("number" | "tick", c) => matches!(c, Cell::Num(_)),
        ("date", c) => matches!(c, Cell::Text(t) if crate::calc::day_of(t).is_some()),
        ("choice", c) => matches!(c, Cell::Text(t) if !names_of(&choices(&f.options), t).is_empty()),
        ("link" | "back", c) => matches!(c, Cell::Links(_)),
        _ => true,
    }
}

/// A thing's details as Search reads them: (the field's id, its words), of its kind now, in the
/// order of its details: words, choices by their names, web addresses; never numbers (but one made
/// words) nor the names of linked things.
pub fn words_of(conn: &Connection, address: &str) -> Result<Vec<(String, String)>> {
    let mut st = conn
        .prepare_cached(
            "SELECT f.id, f.type, f.options, d.text, d.num FROM pages p CROSS JOIN kinds k ON k.id = p.kind CROSS JOIN fields f ON f.kind = k.id
             CROSS JOIN details d ON d.address = p.address AND d.field = f.id
             WHERE p.address = ?1 AND p.gone_at IS NULL AND k.gone_at IS NULL AND f.gone_at IS NULL AND f.type IN ('text', 'web', 'choice')
             ORDER BY f.sort, f.id",
        )
        .map_err(err)?;
    let found = st
        .query_map([address], |r| {
            let text = words_at(r, 3)?;
            let options = serde_json::from_str(&text_at(r, 2)?).unwrap_or_default();
            let words = if text_at(r, 1)? == "choice" {
                names_of(&choices(&options), text.unwrap_or(""))
            } else {
                words_held(&choices_before(&options), num_at(r, 4)?, text).unwrap_or_default()
            };
            Ok((r.get::<_, String>(0)?, words))
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    Ok(found.into_iter().filter(|(_, w)| !w.trim().is_empty()).collect())
}

/// How many details a thing has filled, of any kind, removed ones too, and links (its own side):
/// `pages.details`, what keeps its note from being lost (vault.rs `kept`).
pub(crate) fn count_filled(conn: &Connection, address: &str) -> Result<()> {
    conn.prepare_cached(
        "UPDATE pages SET details = (SELECT COUNT(*) FROM details d WHERE d.address = ?1 AND (d.num IS NOT NULL OR d.text <> ''))
            + (SELECT COUNT(*) FROM fields f WHERE EXISTS (SELECT 1 FROM detail_links l WHERE l.field = f.id AND l.src = ?1))
         WHERE address = ?1",
    )
    .and_then(|mut st| st.execute([address]))
    .map_err(err)?;
    Ok(())
}

// ---- Gone for good ----

/// Kinds and details taken out 30 days ago (`at`: the Trash's time) dropped, with their values
/// (things.rs `purge`, in its transaction). How many. What was of such a kind is a plain note (or
/// board) again; a link to it names anything from now on, its things still linked.
pub fn purge(conn: &Connection, at: i64) -> Result<usize> {
    let before = at - crate::things::TRASH_DAYS * crate::things::DAY;
    let due = |t: Option<i64>| t.is_some_and(|t| t <= before);
    let old: HashSet<String> = kinds(conn)?.into_iter().filter(|k| due(k.gone_at)).map(|k| k.id).collect();
    let all = fields(conn)?;
    let mut out: HashSet<String> = all.iter().filter(|f| due(f.gone_at) || old.contains(&f.kind)).map(|f| f.id.clone()).collect();
    // (The other side of a link that goes.)
    let orphans: Vec<String> = all.iter().filter(|f| f.typ == "back" && named(f, "of").is_some_and(|l| out.contains(l))).map(|f| f.id.clone()).collect();
    out.extend(orphans);
    if old.is_empty() && out.is_empty() {
        return Ok(0);
    }
    let list = |of: &HashSet<String>| serde_json::json!(of).to_string();
    let (kinds_gone, fields_gone) = (list(&old), list(&out));
    crate::vault::all_or_nothing(conn, || {
        let of_gone = "field IN (SELECT value FROM json_each(?1))";
        let mut touched: HashSet<String> = conn
            .prepare(&format!("SELECT address FROM details WHERE {of_gone} UNION SELECT src FROM detail_links WHERE {of_gone}"))
            .and_then(|mut st| st.query_map([&fields_gone], |r| r.get(0))?.collect())
            .map_err(err)?;
        let were = "SELECT address FROM pages WHERE kind IN (SELECT value FROM json_each(?1))";
        touched.extend(conn.prepare(were).and_then(|mut st| st.query_map([&kinds_gone], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()).map_err(err)?);
        for table in ["details", "detail_links", "results"] {
            conn.execute(&format!("DELETE FROM {table} WHERE {of_gone}"), [&fields_gone]).map_err(err)?;
        }
        for f in all.iter().filter(|f| f.typ == "link" && !out.contains(&f.id)) {
            let anything = named(f, "to").is_some_and(|k| old.contains(k));
            if anything || named(f, "back").is_some_and(|b| out.contains(b)) {
                let mut options = f.options.clone();
                options["back"] = serde_json::Value::Null;
                if anything {
                    options["to"] = serde_json::Value::Null;
                }
                conn.execute("UPDATE fields SET options = ?2 WHERE id = ?1", [&f.id, &options.to_string()]).map_err(err)?;
            }
        }
        conn.execute("DELETE FROM fields WHERE id IN (SELECT value FROM json_each(?1))", [&fields_gone]).map_err(err)?;
        conn.execute("DELETE FROM kinds WHERE id IN (SELECT value FROM json_each(?1))", [&kinds_gone]).map_err(err)?;
        conn.execute("UPDATE pages SET kind = NULL WHERE kind IN (SELECT value FROM json_each(?1))", [&kinds_gone]).map_err(err)?;
        for a in &touched {
            count_filled(conn, a)?;
            conn.execute("UPDATE pages SET krev = krev + 1 WHERE address = ?1", [a]).map_err(err)?;
        }
        Ok(old.len() + out.len())
    })
}

/// An id a field's options name ("to", "back", "of").
pub(crate) fn named<'a>(f: &'a Field, key: &str) -> Option<&'a str> {
    f.options.get(key).and_then(|v| v.as_str())
}

// ---- The door ----

mod door;
pub use door::{undo, write};

#[cfg(test)]
mod door_tests;
#[cfg(test)]
mod tests;
