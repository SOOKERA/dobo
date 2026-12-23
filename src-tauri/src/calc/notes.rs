// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Reading what calculations need from the notes file: row by row with the keys, or everything in
//! one go. The same answers either way.

use super::plan::{Field, Plan, Source, What};
use super::tree::{Across, Col, Expr, Ids, Side};
use super::value::{Value, day_at, stored, typed};
use super::work::Res;
use crate::clock::Local;
use crate::kinds::{num_at, words_at};
use rusqlite::{Connection, OptionalExtension, Row as Found, params};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

/// A thing as the calculations see it: a note, or a board with no note of its own yet.
pub struct Row {
    /// None: a plain note (or board), which only a link to anything counts.
    pub kind: Option<u32>,
    pub note: Option<i64>,
    pub name: Rc<str>,
    pub away: Away,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Away {
    No,
    Archive,
    /// In the Trash, or told to go for good.
    Trash,
}

/// A note's own tasks, steps aside (as its "2 to do" counts them).
#[derive(Clone, Copy, Default)]
pub struct Lines {
    pub open: i64,
    pub done: i64,
    /// The day of the next open one, on this computer's clock.
    pub next: Option<i32>,
}

const ROW: &str = "SELECT t.address, n.id, COALESCE(n.title, b.name, ''), t.away, COALESCE(n.archived, 0), p.kind
    FROM things t LEFT JOIN notes n ON n.id = t.note_id LEFT JOIN places b ON b.id = t.place_id LEFT JOIN pages p ON p.address = t.address
    WHERE (n.id IS NOT NULL OR b.id IS NOT NULL) AND t.address = ?1";
// (All of them: the kinds apart, from their own index, never a walk through `pages`, whose rows
// carry the writing.)
const ROWS: &str = "SELECT t.address, n.id, COALESCE(n.title, b.name, ''), t.away, COALESCE(n.archived, 0), NULL
    FROM things t LEFT JOIN notes n ON n.id = t.note_id LEFT JOIN places b ON b.id = t.place_id WHERE n.id IS NOT NULL OR b.id IS NOT NULL";
const KINDS: &str = "SELECT address, kind FROM pages WHERE kind IS NOT NULL";
const OF_KIND: &str = "SELECT address FROM pages WHERE kind = ?1";
const LINES: &str = "SELECT note_id, SUM(done_at IS NULL), SUM(done_at IS NOT NULL), MIN(CASE WHEN done_at IS NULL THEN due_at END)
    FROM items WHERE kind = 'task' AND parent_id IS NULL";
const RESULT: &str = "SELECT num, text, err FROM results WHERE address = ?1 AND field = ?2";
const DETAIL: &str = "SELECT num, text, NULL FROM details WHERE address = ?1 AND field = ?2";
// Links are always read in one order: the sum of the same prices must come out the same to the
// last digit whichever way they were read, and joined names stay in place. What names a thing: in the
// order it was made, as its cell shows it.
const FROM: &str = "SELECT dst FROM detail_links WHERE field = ?1 AND src = ?2 ORDER BY sort, dst";
const LINKS: &str = "SELECT field, src, dst FROM detail_links ORDER BY field, src, sort, dst";

fn to() -> String {
    format!("SELECT src FROM detail_links WHERE field = ?1 AND dst = ?2 ORDER BY {}", crate::kinds::MADE)
}

/// (The end of the link asked for, and this one.)
fn ends(side: Side) -> (&'static str, &'static str) {
    if side == Side::From { ("l.dst", "l.src") } else { ("l.src", "l.dst") }
}

// (CROSS JOIN keeps the order written.)
fn linked_rows(side: Side) -> String {
    let (end, here) = ends(side);
    format!(
        "SELECT p.address, n.id, n.title, t.away, n.archived, p.kind FROM detail_links l CROSS JOIN pages p ON p.address = {end}
         CROSS JOIN things t ON t.address = p.address CROSS JOIN notes n ON n.id = t.note_id WHERE l.field = ?1 AND {here} = ?2 AND p.kind = ?3"
    )
}

fn linked_values(side: Side, results: bool) -> String {
    let (end, here) = ends(side);
    let (table, err) = if results { ("results", "v.err") } else { ("details", "NULL") };
    format!(
        "SELECT v.address, v.num, v.text, {err} FROM detail_links l CROSS JOIN {table} v ON v.address = {end} AND v.field = ?3
         WHERE l.field = ?1 AND {here} = ?2"
    )
}

/// Every reading there is (the tests look at how SQLite finds each).
#[cfg(test)]
pub fn queries() -> Vec<String> {
    let mut all: Vec<String> = [ROW, ROWS, KINDS, OF_KIND, LINES, RESULT, DETAIL, FROM, LINKS].map(String::from).into();
    all.push(format!("{LINES} AND note_id = ?1 GROUP BY note_id"));
    all.push(to());
    for side in [Side::From, Side::To] {
        all.extend([linked_rows(side), linked_values(side, true), linked_values(side, false)]);
    }
    all
}

/// What is known so far of the notes, read when needed. A result worked out in this run stands in
/// `values` in place of the stored one.
pub struct Notes<'c> {
    conn: &'c Connection,
    pub plan: Plan,
    pub today: i32,
    pub at: Ids,
    /// Everything has been read: what isn't here isn't in the file.
    whole: bool,
    rows: HashMap<u32, Option<Rc<Row>>>,
    pub values: HashMap<(u32, u32), Value>,
    links: HashMap<(u32, Side, u32), Rc<[u32]>>,
    lines: HashMap<i64, Lines>,
    /// Stored results with no calculation or no row of its kind any more (found when all is read).
    pub strays: Vec<(Rc<str>, Rc<str>)>,
    /// When to give up, for whoever waits (`in_time`; None: never).
    pub until: Option<std::time::Instant>,
}

impl<'c> Notes<'c> {
    /// `now`: the PC's time in ms.
    pub fn new(conn: &'c Connection, plan: Plan, now: i64) -> Self {
        Notes {
            conn,
            plan,
            today: day_at(&Local, now).unwrap_or(0),
            at: Ids::default(),
            whole: false,
            rows: HashMap::new(),
            values: HashMap::new(),
            links: HashMap::new(),
            lines: HashMap::new(),
            strays: vec![],
            until: None,
        }
    }

    // ---- One at a time ----

    pub fn row(&mut self, row: u32) -> Res<Option<Rc<Row>>> {
        if let Some(r) = self.rows.get(&row) {
            return Ok(r.clone());
        }
        if self.whole {
            return Ok(None);
        }
        let ids = &mut self.plan.ids;
        let found = self.conn.prepare_cached(ROW)?.query_row([&*self.at.name(row)], |r| row_from(r, ids)).optional()?;
        self.rows.insert(row, found.clone());
        Ok(found)
    }

    /// A field's value on a row, typed or worked out.
    pub fn value(&mut self, field: u32, row: u32) -> Res<Value> {
        if let Some(v) = self.values.get(&(field, row)) {
            return Ok(v.clone());
        }
        let Some(f) = self.plan.fields.get(&field) else { return Ok(Value::Empty) };
        if self.whole {
            return Ok(nothing(f));
        }
        let v = self
            .conn
            .prepare_cached(if f.is_calc() { RESULT } else { DETAIL })?
            .query_row([&*self.at.name(row), &*self.plan.ids.name(field)], |r| value_from(r, 0, f))
            .optional()?
            .unwrap_or_else(|| nothing(f));
        self.values.insert((field, row), v.clone());
        Ok(v)
    }

    /// The rows at the other end of a link, always in the same order.
    pub fn linked(&mut self, link: u32, side: Side, row: u32) -> Res<Rc<[u32]>> {
        if let Some(l) = self.links.get(&(link, side, row)) {
            return Ok(l.clone());
        }
        let mut found: Vec<u32> = vec![];
        if !self.whole {
            let mut st = if side == Side::From { self.conn.prepare_cached(FROM)? } else { self.conn.prepare_cached(&to())? };
            let mut rows = st.query([&*self.plan.ids.name(link), &*self.at.name(row)])?;
            while let Some(r) = rows.next()? {
                found.push(self.at.of(words_at(r, 0)?.unwrap_or("")));
            }
        }
        let found: Rc<[u32]> = found.into();
        self.links.insert((link, side, row), found.clone());
        Ok(found)
    }

    pub fn lines(&mut self, note: Option<i64>) -> Res<Lines> {
        let Some(note) = note else { return Ok(Lines::default()) };
        if let Some(l) = self.lines.get(&note) {
            return Ok(*l);
        }
        let mut l = Lines::default();
        if !self.whole {
            // (GROUP BY: no row, rather than one of NULLs, when there is no task.)
            l = self.conn.prepare_cached(&format!("{LINES} AND note_id = ?1 GROUP BY note_id"))?.query_row([note], lines_from).optional()?.unwrap_or_default();
        }
        self.lines.insert(note, l);
        Ok(l)
    }

    /// The fields whose result is stored on a row, whatever its kind is now.
    pub fn results_of(&mut self, row: u32) -> Res<HashSet<u32>> {
        let mut st = self.conn.prepare_cached("SELECT field FROM results WHERE address = ?1")?;
        let mut rows = st.query([&*self.at.name(row)])?;
        let mut found = HashSet::new();
        while let Some(r) = rows.next()? {
            found.insert(self.plan.ids.of(words_at(r, 0)?.unwrap_or("")));
        }
        Ok(found)
    }

    pub fn rows_of(&mut self, kind: u32) -> Res<Vec<u32>> {
        if self.whole {
            return Ok(self.rows.iter().filter(|(_, r)| r.as_ref().is_some_and(|r| r.kind == Some(kind))).map(|(a, _)| *a).collect());
        }
        let mut st = self.conn.prepare_cached(OF_KIND)?;
        let mut rows = st.query([&*self.plan.ids.name(kind)])?;
        let mut found = vec![];
        while let Some(r) = rows.next()? {
            found.push(self.at.of(words_at(r, 0)?.unwrap_or("")));
        }
        Ok(found)
    }

    // ---- Many at a time ----

    /// Before a client with many projects is worked out: its projects, then each of their fields
    /// it reads, by one join each instead of one look-up for each project and field. (`kind`: the
    /// one that counts at that end; a row of another is looked up by `row`.)
    pub fn gather(&mut self, a: &Across, kind: Option<u32>, row: u32, others: &[u32]) -> Res<()> {
        if self.whole || others.len() < 4 {
            return Ok(());
        }
        let (link, at) = (self.plan.ids.name(a.link), self.at.name(row));
        if let Some(kind) = kind
            && others.iter().any(|o| !self.rows.contains_key(o))
        {
            let mut st = self.conn.prepare_cached(&linked_rows(a.side))?;
            let mut rows = st.query(params![&*link, &*at, &*self.plan.ids.name(kind)])?;
            while let Some(r) = rows.next()? {
                let found = row_from(r, &mut self.plan.ids)?;
                self.rows.insert(self.at.of(words_at(r, 0)?.unwrap_or("")), Some(found));
            }
        }
        for f in [&a.what, &a.only].into_iter().flatten().flat_map(fields_in) {
            let Some(field) = self.plan.live(f) else { continue };
            if others.iter().all(|o| self.values.contains_key(&(f, *o))) {
                continue;
            }
            let mut st = self.conn.prepare_cached(&linked_values(a.side, field.is_calc()))?;
            let mut rows = st.query([&*link, &*at, &*self.plan.ids.name(f)])?;
            while let Some(r) = rows.next()? {
                // (Never over one just worked out.)
                self.values.entry((f, self.at.of(words_at(r, 0)?.unwrap_or("")))).or_insert(value_from(r, 1, field)?);
            }
            for o in others {
                self.values.entry((f, *o)).or_insert_with(|| nothing(field));
            }
        }
        Ok(())
    }

    /// Everything the calculations read, one pass over each table. (Never over what this run has
    /// already worked out: it may be called in the middle of one.)
    pub fn read_all(&mut self) -> Res<()> {
        if self.whole {
            return Ok(());
        }
        self.in_time()?;
        let mut kinds: HashMap<u32, u32> = HashMap::new();
        let mut st = self.conn.prepare_cached(KINDS)?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            kinds.insert(self.at.of(words_at(r, 0)?.unwrap_or("")), self.plan.ids.of(words_at(r, 1)?.unwrap_or("")));
        }
        let mut st = self.conn.prepare_cached(ROWS)?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            self.now_and_then(self.rows.len())?;
            let at = self.at.of(words_at(r, 0)?.unwrap_or(""));
            let mut found = thing_from(r)?;
            found.kind = kinds.get(&at).copied();
            self.rows.insert(at, Some(Rc::new(found)));
        }
        self.read_values("SELECT address, field, num, text, NULL FROM details", false)?;
        self.read_values("SELECT address, field, num, text, err FROM results", true)?;

        let mut links: HashMap<(u32, Side, u32), Vec<u32>> = HashMap::new();
        let mut st = self.conn.prepare_cached(LINKS)?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            self.now_and_then(links.len())?;
            let Some(field) = words_at(r, 0)?.and_then(|f| self.plan.ids.known(f)) else { continue };
            let (src, dst) = (self.at.of(words_at(r, 1)?.unwrap_or("")), self.at.of(words_at(r, 2)?.unwrap_or("")));
            links.entry((field, Side::From, src)).or_default().push(dst);
            links.entry((field, Side::To, dst)).or_default().push(src);
        }
        // (Already by their address: those made first, first.)
        let made = |row: &u32| self.rows.get(row).and_then(|r| r.as_ref()?.note).unwrap_or(i64::MAX);
        for (_, v) in links.iter_mut().filter(|((_, side, _), _)| *side == Side::To) {
            v.sort_by_cached_key(made);
        }
        self.links.extend(links.into_iter().map(|(k, v)| (k, v.into())));

        let mut st = self.conn.prepare_cached(&format!("{LINES} GROUP BY note_id"))?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            self.lines.insert(r.get(0)?, lines_from(r)?);
        }
        self.whole = true;
        Ok(())
    }

    /// `in_time`, looked at once in a while among many rows.
    fn now_and_then(&self, n: usize) -> Res<()> {
        if n.is_multiple_of(256) { self.in_time() } else { Ok(()) }
    }

    fn read_values(&mut self, sql: &str, results: bool) -> Res<()> {
        let read: HashSet<u32> = self.plan.readers.keys().filter_map(|s| if let Source::Field(f) = s { Some(*f) } else { None }).collect();
        let mut st = self.conn.prepare_cached(sql)?;
        let mut rows = st.query([])?;
        // (Rows come address by address: each looked up once.)
        let (mut last, mut at) = (String::new(), 0);
        let mut n = 0;
        while let Some(r) = rows.next()? {
            n += 1;
            self.now_and_then(n)?;
            let (address, name) = (words_at(r, 0)?.unwrap_or(""), words_at(r, 1)?.unwrap_or(""));
            // (`is_calc` tells the two tables apart: a crafted file may hold a typed value under a
            // calculation, or a result under a price.)
            let known = self.plan.ids.known(name).and_then(|id| Some((id, self.plan.live(id)?))).filter(|(_, f)| f.is_calc() == results);
            let Some((id, f)) = known.filter(|(id, _)| results || read.contains(id)) else {
                if results {
                    self.strays.push((address.into(), name.into()));
                }
                continue;
            };
            if address != last || last.is_empty() {
                last = address.to_string();
                at = self.at.of(address);
            }
            if results && self.rows.get(&at).is_none_or(|r| r.as_ref().is_none_or(|r| r.kind != Some(f.kind))) {
                self.strays.push((address.into(), name.into()));
            }
            let v = value_from(r, 2, f)?;
            self.values.entry((id, at)).or_insert(v);
        }
        Ok(())
    }
}

/// What a detail with no row says: nothing, but an unticked tick.
fn nothing(f: &Field) -> Value {
    typed(f, None, None)
}

/// address, note, name, away, archived (and the kind, for `row_from`).
fn thing_from(r: &Found) -> rusqlite::Result<Row> {
    // (A note in the Trash is `archived` too, for older Dobos: the Trash is asked first.)
    let away = match words_at(r, 3)? {
        Some("trash" | "gone") => Away::Trash,
        Some("archive") => Away::Archive,
        _ if r.get(4)? => Away::Archive,
        _ => Away::No,
    };
    Ok(Row { kind: None, note: r.get(1)?, name: words_at(r, 2)?.unwrap_or("").into(), away })
}

fn row_from(r: &Found, ids: &mut Ids) -> rusqlite::Result<Rc<Row>> {
    Ok(Rc::new(Row { kind: words_at(r, 5)?.map(|k| ids.of(k)), ..thing_from(r)? }))
}

/// num, text, err, from column `at` on.
fn value_from(r: &Found, at: usize, f: &Field) -> rusqlite::Result<Value> {
    let (num, text) = (num_at(r, at)?, words_at(r, at + 1)?);
    Ok(if matches!(f.what, What::Calc { .. }) { stored(f.gives, num, text, words_at(r, at + 2)?) } else { typed(f, num, text) })
}

fn lines_from(r: &Found) -> rusqlite::Result<Lines> {
    Ok(Lines { open: r.get(1)?, done: r.get(2)?, next: r.get::<_, Option<i64>>(3)?.and_then(|ms| day_at(&Local, ms)) })
}

fn fields_in(e: &Expr) -> Vec<u32> {
    match e {
        Expr::Own(Col::Field(f)) => vec![*f],
        Expr::Do(_, of) => of.iter().flat_map(fields_in).collect(),
        _ => vec![],
    }
}
