// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! A list of a page as a CSV: the lines and columns it shows, in its order. Which lines, and in what
//! order, is the page's own rule (src/lib/lists.svelte.ts, listFilter.ts), held to the same cases:
//! src/lib/list.cases.json. UTF-8 with its mark (Excel reads accents then), commas, numbers with a
//! point: what every app reads alike, whatever the language; a text that a spreadsheet would take for
//! a formula has a ' before it (`plain`). A filter that names what is gone, or that this Dobo doesn't
//! know (a newer one's), holds no line back.

use super::words::{folded, in_order as order_of};
use super::world::{Away, World};
use crate::calc::day_of;
use crate::kinds::{self, Cell, Field};
use serde_json::Value;

#[cfg(test)]
pub use super::words::in_order;

/// A column: one of a list's own, or a detail.
#[derive(Clone, Copy)]
enum Col<'a> {
    Name,
    Where,
    Progress,
    Next,
    Status,
    Detail(&'a Field),
}

/// What a line says in a column, to order it by and compare it (as the page's `ListData.key`).
enum Key {
    Nothing,
    Num(f64),
    Words(String),
}

/// What a list is called when it has no name of its own: its kind's board ("Books"), its kind, or
/// its board. None: what it lists is gone.
pub fn name(w: &World, attrs: &Value) -> Option<String> {
    let own = attrs.get("name").and_then(|n| n.as_str()).unwrap_or("").trim();
    let of = attrs.get("of")?;
    let lists = if let Some(id) = of.get("kind").and_then(|k| k.as_str()) {
        let kind = w.kinds.get(id).filter(|k| k.gone_at.is_none())?;
        kind.place_id.and_then(|p| w.places.get(&p)).map_or(&kind.name, |p| &p.name).clone()
    } else {
        w.places.get(&board(w, attrs)?)?.name.clone()
    };
    Some(if own.is_empty() { lists } else { own.to_string() })
}

/// The board a list of notes names (None: none, or gone).
fn board(w: &World, attrs: &Value) -> Option<i64> {
    let address = attrs.get("of")?.get("board")?.as_str()?;
    w.by_address.get(address)?.place_id.filter(|p| w.place_away(*p) != Away::Gone)
}

/// The list as a CSV (None: what it lists is gone). `now`: the PC's time.
pub fn csv(w: &World, attrs: &Value, now: i64) -> Option<String> {
    name(w, attrs)?;
    let flag = |k: &str| attrs.get(k).and_then(|v| v.as_bool()).unwrap_or(false);
    let kind = attrs.get("of").and_then(|o| o.get("kind")).and_then(|k| k.as_str());
    let mut rows: Vec<i64> = match kind {
        Some(k) => w.notes.iter().map(|n| n.id).filter(|n| w.address_of(*n).and_then(|a| w.kind_at.get(a)).is_some_and(|x| x == k)).collect(),
        None => {
            let place = board(w, attrs)?;
            // (In the board's own order, then those put away, the last one first.)
            let on: Vec<_> = w.notes.iter().filter(|n| n.board_id == Some(place) && w.board_of_note(n.id) != Some(place)).collect();
            let (mut away, on): (Vec<_>, Vec<_>) = on.into_iter().partition(|n| n.archived);
            away.sort_by(|a, b| b.archived_at.unwrap_or(0).cmp(&a.archived_at.unwrap_or(0)).then(b.sort.total_cmp(&a.sort)).then(b.id.cmp(&a.id)));
            on.into_iter().chain(away).map(|n| n.id).collect()
        }
    };
    // (A kind's: in the order they were made.)
    if kind.is_some() {
        rows.sort_by_key(|n| (w.note(*n).map_or(0, |n| n.created_at), *n));
    }
    rows.retain(|n| match w.note_away(*n) {
        Away::No => true,
        Away::Archive => flag("archived"),
        Away::Gone => false,
    });
    let filters = attrs.get("where").and_then(|f| f.as_array()).map_or(&[][..], |a| a.as_slice());
    let filters: Vec<Filter> = filters.iter().filter_map(|f| live(w, f, now)).collect();
    rows.retain(|n| filters.iter().all(|f| holds(w, *n, f, now)));
    let sorts: Vec<(Col, bool)> = attrs.get("sort").and_then(|f| f.as_array()).into_iter().flatten().filter_map(|s| Some((column(w, s.get("by")?.as_str()?)?, s.get("down").and_then(|d| d.as_bool()).unwrap_or(false)))).collect();
    if !sorts.is_empty() {
        rows.sort_by_cached_key(|n| Ordered(sorts.iter().map(|(col, down)| (key(w, *n, *col, now), *down)).collect()));
    }
    let shown: Vec<Col> = match attrs.get("columns").and_then(|c| c.as_array()) {
        Some(c) => c.iter().filter_map(|c| column(w, c.get("col")?.as_str()?)).filter(|c| !matches!(c, Col::Name)).collect(),
        None => match kind {
            Some(k) => w.fields_of(k).filter(|f| !f.quiet).map(Col::Detail).collect(),
            None => vec![Col::Progress, Col::Next, Col::Status],
        },
    };
    let cols: Vec<Col> = std::iter::once(Col::Name).chain(shown).collect();
    let mut out = String::from("\u{feff}");
    let mut line = |cells: Vec<String>| {
        out.push_str(&cells.iter().map(|c| quoted(&plain(c))).collect::<Vec<_>>().join(","));
        out.push_str("\r\n");
    };
    line(cols.iter().map(|c| head(*c, kind.is_some())).collect());
    for n in rows {
        line(cols.iter().map(|c| said(w, n, *c, now)).collect());
    }
    Some(out)
}

/// "=2+2", "-5 chairs", "@home": words here, a formula to Excel (someone else's, in a note that
/// came from elsewhere). A ' before them keeps them words. With a + or a -, only where a letter
/// follows somewhere: a formula that does anything names something, while a phone number, "-5%",
/// "-12 €" and "-32,5" are left as they are, for whoever dials or imports them.
fn plain(cell: &str) -> std::borrow::Cow<'_, str> {
    let number = || cell.parse::<f64>().is_ok_and(f64::is_finite);
    let start = cell.trim_start();
    let formula = cell.starts_with(['\t', '\r', '\n']) || start.starts_with(['=', '@']) || (start.starts_with(['+', '-']) && start.contains(char::is_alphabetic) && !number());
    if formula { format!("'{cell}").into() } else { cell.into() }
}

fn quoted(cell: &str) -> String {
    let needs = cell.contains([',', '"', '\n', '\r', ';', '\t']) || cell.trim() != cell;
    if needs { format!("\"{}\"", cell.replace('"', "\"\"")) } else { cell.to_string() }
}

fn column<'a>(w: &'a World, id: &str) -> Option<Col<'a>> {
    Some(match id {
        "name" => Col::Name,
        "where" => Col::Where,
        "progress" => Col::Progress,
        "next" => Col::Next,
        "status" => Col::Status,
        id => Col::Detail(w.fields.get(id).filter(|f| f.gone_at.is_none())?),
    })
}

/// A column's head, as the list shows it (sortWords.ts `columnName`).
fn head(c: Col, of_a_kind: bool) -> String {
    match c {
        Col::Name if of_a_kind => tr!("Name", "Nom"),
        Col::Name => tr!("Note", "Note"),
        Col::Where => tr!("Where", "Où"),
        Col::Progress => tr!("Progress", "Avancement"),
        Col::Next => tr!("Next time", "Prochaine date"),
        Col::Status => tr!("Status", "État"),
        Col::Detail(f) => f.name.clone(),
    }
}

fn said(w: &World, note: i64, col: Col, now: i64) -> String {
    let tasks = || w.tasks(note);
    match col {
        Col::Name => w.title(note),
        Col::Where => w.path_of_note(note),
        Col::Progress => {
            let (done, all) = (tasks().filter(|t| t.done_at.is_some()).count(), tasks().count());
            if all == 0 { String::new() } else { tr!("{} of {}", "{} sur {}", done, all) }
        }
        Col::Next => next(w, note).map(super::when).unwrap_or_default(),
        Col::Status => match standing(w, note, now) {
            Some("late") => tr!("Late", "En retard"),
            Some("under") => tr!("Under way", "En cours"),
            Some("none") => tr!("Not started", "Pas commencé"),
            Some(_) => tr!("Done", "Terminé"),
            None => String::new(),
        },
        Col::Detail(f) => w.cell(note, f).map(|c| w.cell_words(f, c, None)).unwrap_or_default(),
    }
}

/// When its next open task is due.
fn next(w: &World, note: i64) -> Option<i64> {
    w.tasks(note).filter(|t| t.done_at.is_none()).filter_map(|t| t.due_at).min()
}

/// How a note stands, from the one that asks for you most to the one that asks nothing
/// (taskFacts.ts `STANDINGS`).
const STANDINGS: [&str; 4] = ["late", "under", "none", "done"];

fn standing(w: &World, note: i64, now: i64) -> Option<&'static str> {
    let (all, done) = (w.tasks(note).count(), w.tasks(note).filter(|t| t.done_at.is_some()).count());
    Some(match () {
        _ if all == 0 => return None,
        _ if done == all => "done",
        _ if next(w, note).is_some_and(|t| t < now) => "late",
        _ if done > 0 => "under",
        _ => "none",
    })
}

/// What a detail's values are, for ordering and comparing: a calculation is what it gives.
fn sort_of(f: &Field) -> &str {
    match f.typ.as_str() {
        "calc" => f.options.get("gives").and_then(|g| g.as_str()).unwrap_or("number"),
        "link" | "back" => "things",
        t => t,
    }
}

/// An address as the list shows it: "example.com/prices" (cells.ts `showWeb`).
fn show_web(text: &str) -> &str {
    let start = |s: &str, p: &str| s.get(..p.len()).is_some_and(|x| x.eq_ignore_ascii_case(p));
    let mut t = text.trim();
    t = if start(t, "https://") { &t[8..] } else if start(t, "http://") { &t[7..] } else { t };
    t = if start(t, "www.") { &t[4..] } else { t };
    // (A name alone, its / left out.)
    t.strip_suffix('/').filter(|s| !s.is_empty() && !s.contains(['/', '?', '#'])).unwrap_or(t)
}

fn key(w: &World, note: i64, col: Col, now: i64) -> Key {
    let num = |n: Option<f64>| n.map_or(Key::Nothing, Key::Num);
    match col {
        Col::Name => Key::Words(w.title(note)),
        Col::Where => Key::Words(w.path_of_note(note)),
        Col::Next => num(next(w, note).map(|t| t as f64)),
        Col::Progress => {
            let all = w.tasks(note).count();
            num((all > 0).then(|| w.tasks(note).filter(|t| t.done_at.is_some()).count() as f64 / all as f64))
        }
        Col::Status => num(standing(w, note, now).and_then(|s| STANDINGS.iter().position(|x| *x == s)).map(|i| i as f64)),
        Col::Detail(f) => match (w.cell(note, f), sort_of(f)) {
            // (An unticked tick is never kept: it is a box all the same. A calculation that can't be worked
            // out says nothing.)
            (None, "tick") => Key::Num(0.0),
            (None | Some(Cell::Err { .. }), _) => Key::Nothing,
            (Some(Cell::Num(n)), "tick") => Key::Num((*n != 0.0) as i64 as f64),
            (Some(Cell::Num(n)), _) => Key::Num(*n),
            (Some(Cell::Links(l)), _) => l.iter().find_map(|a| w.thing(a)).map_or(Key::Nothing, |(name, _)| Key::Words(name)),
            (Some(Cell::Text(t)), _) if t.is_empty() => Key::Nothing,
            // (A choice by its place among the choices.)
            (Some(Cell::Text(t)), "choice") => num(kinds::choices(&f.options).iter().position(|(id, _)| t.split_whitespace().any(|x| x == *id)).map(|p| p as f64)),
            (Some(Cell::Text(t)), "web") => Key::Words(show_web(t).to_string()),
            (Some(Cell::Text(t)), "date") if day_of(t).is_none() => Key::Nothing,
            (Some(Cell::Text(t)), _) => Key::Words(t.clone()),
        },
    }
}

/// A line's place by each of the sorts: where one can't tell, the next one; what has nothing there is
/// last, whichever way the others go.
struct Ordered(Vec<(Key, bool)>);

impl Ord for Ordered {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        use std::cmp::Ordering::*;
        for ((a, down), (b, _)) in self.0.iter().zip(&other.0) {
            let one = match (a, b) {
                (Key::Nothing, Key::Nothing) => continue,
                (Key::Nothing, _) => return Greater,
                (_, Key::Nothing) => return Less,
                (Key::Num(a), Key::Num(b)) => a.total_cmp(b),
                (Key::Words(a), Key::Words(b)) => order_of(a, b),
                (Key::Num(a), Key::Words(b)) => order_of(&a.to_string(), b),
                (Key::Words(a), Key::Num(b)) => order_of(a, &b.to_string()),
            };
            if one != Equal {
                return if *down { one.reverse() } else { one };
            }
        }
        Equal
    }
}
impl PartialOrd for Ordered {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}
impl PartialEq for Ordered {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other).is_eq()
    }
}
impl Eq for Ordered {}

// ---- Filters (listFilter.ts) ----

/// What a filter compares with.
enum To {
    Nothing,
    Words(String),
    Num(f64),
}
struct Filter<'a> {
    col: Col<'a>,
    is: &'a str,
    to: To,
}

/// A filter that counts: its column is there and can be asked so, and what it names still exists. (None: it
/// holds no line back.)
fn live<'a>(w: &'a World, filter: &'a Value, now: i64) -> Option<Filter<'a>> {
    let col = column(w, filter.get("col")?.as_str()?)?;
    let is = filter.get("is")?.as_str()?;
    let sort = match col {
        Col::Name => "name",
        Col::Where => "place",
        Col::Progress => "share",
        Col::Next => "date",
        Col::Status => "standing",
        Col::Detail(f) => sort_of(f),
    };
    if matches!(is, "empty" | "filled" | "ticked" | "unticked") {
        let asked = if matches!(is, "empty" | "filled") { !matches!(sort, "tick" | "name" | "place" | "standing") } else { sort == "tick" };
        return asked.then_some(Filter { col, is, to: To::Nothing });
    }
    let same = matches!(is, "is" | "not");
    let to = filter.get("to")?;
    let text = to.as_str().filter(|t| !t.is_empty());
    let to = match sort {
        "number" | "share" if same || matches!(is, "before" | "after") => To::Num(to.as_f64()?),
        "date" if same || matches!(is, "before" | "after") => {
            let day = text?;
            let day = if day == "today" { crate::clock::local_date(now) } else { day.to_string() };
            day_of(&day)?;
            To::Words(day)
        }
        "name" | "text" | "web" | "choice" | "things" if is == "has" => To::Words(text.map(String::from).or_else(|| Some(to.as_f64()?.to_string()))?),
        "name" | "text" | "web" if same => To::Words(text.map(String::from).or_else(|| Some(to.as_f64()?.to_string()))?),
        "choice" if same => {
            let Col::Detail(f) = col else { return None };
            let all = kinds::choices(&f.options);
            let name = text?;
            // (By its id, or its name, as a page written elsewhere may say it.)
            let of = all.iter().find(|c| c.0 == name).or_else(|| all.iter().find(|c| c.1 == name.trim())).or_else(|| all.iter().find(|c| folded(c.1) == folded(name)))?;
            To::Words(of.0.to_string())
        }
        "things" if same => To::Words(text.filter(|a| w.thing(a).is_some())?.to_string()),
        "place" if same => {
            let at = text?;
            let there = |a: &str| w.by_address.get(a).and_then(|t| w.places.get(&t.place_id?)).is_some_and(|p| p.kind == "board");
            (matches!(at, "work" | "personal" | "work-inbox" | "personal-inbox") || there(at)).then(|| To::Words(at.into()))?
        }
        "standing" if same => To::Words(text.filter(|s| STANDINGS.contains(s))?.to_string()),
        _ => return None,
    };
    Some(Filter { col, is, to })
}

/// Whether a line stays.
fn holds(w: &World, note: i64, f: &Filter, now: i64) -> bool {
    let cell = match f.col {
        Col::Detail(d) => w.cell(note, d).filter(|c| !matches!(c, Cell::Err { .. })),
        _ => None,
    };
    let sort = if let Col::Detail(d) = f.col { sort_of(d) } else { "" };
    let key = key(w, note, f.col, now);
    let nothing = match &key {
        Key::Nothing => true,
        Key::Words(t) => t.is_empty(),
        Key::Num(_) => false,
    };
    match (f.is, &f.to) {
        ("empty", _) => nothing,
        ("filled", _) => !nothing,
        ("ticked", _) => matches!(key, Key::Num(n) if n == 1.0),
        ("unticked", _) => !matches!(key, Key::Num(n) if n == 1.0),
        ("has", To::Words(to)) => {
            let to = folded(to);
            let says = match (f.col, cell) {
                (Col::Detail(_), Some(Cell::Text(t))) if sort == "web" => return folded(t).contains(&to) || folded(show_web(t)).contains(&to),
                (Col::Detail(d), Some(c)) => w.cell_words(d, c, None),
                (Col::Detail(_), None) => String::new(),
                _ => said(w, note, f.col, now),
            };
            folded(&says).contains(&to)
        }
        (is, To::Words(to)) => {
            let way = match (f.col, cell) {
                (Col::Where, _) => return (spot(w, note).as_deref() == Some(to)) == (is == "is"),
                (Col::Status, _) => return (standing(w, note, now) == Some(to.as_str())) == (is == "is"),
                (Col::Detail(_), Some(Cell::Links(l))) => return l.contains(to) == (is == "is"),
                (Col::Detail(_), Some(Cell::Text(t))) if sort == "choice" => return t.split_whitespace().any(|id| id == to) == (is == "is"),
                (Col::Next, _) => next(w, note).map(|t| crate::clock::local_date(t).cmp(to)),
                _ => match &key {
                    _ if nothing => None,
                    Key::Words(t) if sort == "date" => Some(t.cmp(to)),
                    Key::Words(t) => Some(folded(t).cmp(&folded(if sort == "web" { show_web(to) } else { to }))),
                    Key::Num(n) => Some(folded(&n.to_string()).cmp(&folded(to))),
                    Key::Nothing => None,
                },
            };
            by_way(is, way)
        }
        (is, To::Num(to)) => {
            // (Compared as it is shown: 4.6 without decimals is 5. 0.1 + 0.2 is 0.3 here too.)
            let places = if let Col::Detail(d) = f.col { d.options.get("decimals").and_then(|d| d.as_u64()) } else { None };
            let shown = |n: f64| places.map_or(n, |p| crate::calc::to_decimals(n, p.min(10) as usize));
            let way = if let Key::Num(n) = key {
                let (n, to) = (shown(n), shown(*to));
                Some(if (n - to).abs() <= 1e-9 * to.abs().max(1.0) { std::cmp::Ordering::Equal } else { n.total_cmp(&to) })
            } else {
                None
            };
            by_way(is, way)
        }
        _ => true,
    }
}

/// `way`: how the line's own stands to what is asked (None: it has none).
fn by_way(is: &str, way: Option<std::cmp::Ordering>) -> bool {
    match is {
        "not" => !way.is_some_and(|w| w.is_eq()),
        "is" => way.is_some_and(|w| w.is_eq()),
        "before" => way.is_some_and(|w| w.is_lt()),
        _ => way.is_some_and(|w| w.is_gt()),
    }
}

/// Where a note is, as a filter names it: its board's address (at home: the board it is), its space's main
/// board, or its Inbox (where.ts `whereIs`).
fn spot(w: &World, note: i64) -> Option<String> {
    let n = w.note(note)?;
    let there = |p: i64| w.places.get(&p).is_some_and(|p| p.kind == "board" && p.space == n.space);
    let own = w.board_of_note(note);
    let on = n.board_id.filter(|b| there(*b));
    let home = own.filter(|o| there(*o) && n.board_id.is_some() && (on.is_none() || on == own));
    match home.or(on) {
        Some(board) => w.address_of_place(board).map(String::from),
        None if w.inboxes.contains(&note) || (n.board_id.is_none() && w.waits(note)) => Some(format!("{}-inbox", n.space)),
        None => Some(n.space.clone()),
    }
}
