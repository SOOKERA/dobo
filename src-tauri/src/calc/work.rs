// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Working calculations out: one run over the fields in their order, each on the rows marked for
//! it, going further only from a result that changed.

use super::marks::{self, Mark};
use super::notes::{Away, Notes, Row};
use super::plan::{Gives, Plan, Source, Via, What};
use super::tree::{Across, Col, Expr, How, Op, Side};
use super::value::{Total, Value, Why, before, combine, cut, day_text, rounded, tidy, truthy, word_of};
use rusqlite::{Connection, params};
use std::collections::HashSet;
use std::rc::Rc;
use std::time::{Duration, Instant};

/// **The one switch for the owner's question** "do finished things you archived still count?":
/// whether what is archived counts across a link. The Trash never does. (Turned, everything is
/// worked out again at the next start by itself.)
pub const ARCHIVED_COUNTS: bool = true;
/// From this many rows for one field (or three times as many in one run), everything is read in
/// one go instead of row by row (measured: past it, one go is quicker).
const WHOLE_FROM: usize = 150;
/// What a person's change, or the notes held for one, may wait for calculations: past it, they
/// are worked out beside (`everything`).
const LONGEST_HOLD: Duration = Duration::from_millis(60);

// The tests turn them, each in its own thread.
#[cfg(test)]
thread_local! {
    pub static ARCHIVED: std::cell::Cell<Option<bool>> = const { std::cell::Cell::new(None) };
    pub static WHOLE: std::cell::Cell<Option<usize>> = const { std::cell::Cell::new(None) };
    pub static LONGEST: std::cell::Cell<Option<Duration>> = const { std::cell::Cell::new(None) };
}

#[cfg(not(test))]
fn archived_counts() -> bool {
    ARCHIVED_COUNTS
}
#[cfg(test)]
fn archived_counts() -> bool {
    ARCHIVED.get().unwrap_or(ARCHIVED_COUNTS)
}

#[cfg(not(test))]
fn whole_from() -> usize {
    WHOLE_FROM
}
#[cfg(test)]
fn whole_from() -> usize {
    WHOLE.get().unwrap_or(WHOLE_FROM)
}

/// When a settling that others wait for gives up. (None in the tests, whose builds are slow,
/// unless one says.)
pub fn soon() -> Option<Instant> {
    #[cfg(not(test))]
    let longest = Some(LONGEST_HOLD);
    #[cfg(test)]
    let longest = LONGEST.get().inspect(|l| assert!(*l < LONGEST_HOLD));
    longest.map(|l| Instant::now() + l)
}

/// Why a run stopped.
#[derive(Debug)]
pub enum Stop {
    Sql(rusqlite::Error),
    /// It takes too long for someone to wait for.
    Late,
}

impl From<rusqlite::Error> for Stop {
    fn from(e: rusqlite::Error) -> Stop {
        Stop::Sql(e)
    }
}

impl From<rusqlite::types::FromSqlError> for Stop {
    fn from(e: rusqlite::types::FromSqlError) -> Stop {
        Stop::Sql(e.into())
    }
}

pub type Res<T> = Result<T, Stop>;

/// Whether a row counts for the rows linked to it. `kind`: the one the link needs at that end.
fn counts(r: &Row, kind: Option<u32>) -> bool {
    let there = match r.away {
        Away::No => true,
        Away::Archive => archived_counts(),
        Away::Trash => false,
    };
    there && (kind.is_none() || kind == r.kind)
}

/// A result that changed: what the page is told, and what is written (Empty: no row).
#[derive(Debug, Clone, PartialEq)]
pub struct Change {
    pub address: Rc<str>,
    pub field: Rc<str>,
    pub value: Value,
}

/// For each calculation, by its place in the plan's order: the rows to work out.
pub type Todo = Vec<HashSet<u32>>;

/// What is kept of a value: of the sort the plan says, as it is shown.
fn kept(v: Value, gives: Gives, decimals: Option<f64>) -> Value {
    match (v, gives) {
        (Value::Num(n), Gives::Number | Gives::Yes) => decimals.map_or_else(|| tidy(n), |d| rounded(n, d)),
        (Value::Text(t), Gives::Text) if t.is_empty() => Value::Empty,
        (Value::Text(t), Gives::Text) => Value::Text(cut(t)),
        (v @ Value::Day(_), Gives::Day) | (v @ (Value::Empty | Value::Err(_)), _) => v,
        // `if(…, "late", 5)`: refused when it's made (check.rs); from a crafted file, said so.
        _ => Value::Err(Why::Type),
    }
}

impl Notes<'_> {
    // ---- One calculation on one row ----

    /// A calculation that isn't kept yet, on a row (nothing on one that isn't of its `kind`).
    pub fn try_one(&mut self, e: &Expr, kind: u32, row: u32) -> Res<Value> {
        if self.row(row)?.is_none_or(|r| r.kind != Some(kind)) {
            return Ok(Value::Empty);
        }
        let gives = self.plan.gives(e).unwrap_or(Gives::Text);
        Ok(kept(self.eval(e, row)?, gives, None))
    }

    /// Nothing when the row isn't of the calculation's kind (any more).
    fn work(&mut self, calc: u32, row: u32) -> Res<Value> {
        let Some((kind, gives)) = self.plan.live(calc).map(|f| (f.kind, f.gives)) else { return Ok(Value::Empty) };
        if self.row(row)?.is_none_or(|r| r.kind != Some(kind)) {
            return Ok(Value::Empty);
        }
        if self.plan.round.contains(&calc) {
            return Ok(Value::Err(Why::Round));
        }
        // (Borrowed out of the plan while it runs: no copy of the tree for each row.)
        let Some((tree, decimals)) = self.tree_of(calc).and_then(|(t, d)| Some((t.take()?, d))) else { return Ok(Value::Err(Why::Unread)) };
        let v = self.eval(&tree, row);
        if let Some((t, _)) = self.tree_of(calc) {
            *t = Some(tree);
        }
        Ok(kept(v?, gives, decimals))
    }

    fn tree_of(&mut self, calc: u32) -> Option<(&mut Option<Expr>, Option<f64>)> {
        match &mut self.plan.fields.get_mut(&calc)?.what {
            What::Calc { tree, decimals } => Some((tree, *decimals)),
            _ => None,
        }
    }

    fn col(&mut self, col: Col, row: u32) -> Res<Value> {
        let Some(r) = self.row(row)? else { return Ok(Value::Empty) };
        Ok(match col {
            Col::Field(f) => match self.plan.live(f) {
                None => Value::Err(Why::Gone),
                // A detail of another kind waits hidden on the row (Book made a Recipe).
                Some(f) if Some(f.kind) != r.kind => Value::Empty,
                Some(_) => self.value(f, row)?,
            },
            Col::Name if r.name.is_empty() => Value::Empty,
            Col::Name => Value::Text(r.name.clone()),
            Col::Open => Value::Num(self.lines(r.note)?.open as f64),
            Col::Done => Value::Num(self.lines(r.note)?.done as f64),
            Col::Next => self.lines(r.note)?.next.map_or(Value::Empty, Value::Day),
        })
    }

    fn eval(&mut self, e: &Expr, row: u32) -> Res<Value> {
        Ok(self.raw(e, row)?.in_words())
    }

    /// `eval`, a choice that holds several still each of them.
    fn raw(&mut self, e: &Expr, row: u32) -> Res<Value> {
        match e {
            Expr::Num(n) => Ok(Value::Num(*n)),
            Expr::Text(t) if t.is_empty() => Ok(Value::Empty),
            Expr::Text(t) => Ok(Value::Text(t.clone())),
            Expr::Day(d) => Ok(Value::Day(*d)),
            Expr::Today => Ok(Value::Day(self.today)),
            Expr::Own(c) => self.col(*c, row),
            Expr::Across(a) => self.across(a, row),
            Expr::Do(Op::If, of) => match self.eval(&of[0], row)? {
                e @ Value::Err(_) => Ok(e),
                v => self.raw(&of[if truthy(&v) { 1 } else { 2 }], row),
            },
            Expr::Do(Op::Eq, of) => Ok(combine(Op::Eq, &[self.raw(&of[0], row)?, self.raw(&of[1], row)?])),
            Expr::Do(op, of) => {
                let mut v = Vec::with_capacity(of.len());
                for e in of {
                    v.push(self.eval(e, row)?);
                }
                Ok(combine(*op, &v))
            }
        }
    }

    fn across(&mut self, a: &Across, row: u32) -> Res<Value> {
        // The kind each end must still have: a Project made a plain note leaves its client's sums.
        // (This row is of the calculation's: a link sent to another kind since has nothing for it.)
        let Some((mine, theirs)) = self.plan.ends(a.link, a.side) else { return Ok(Value::Err(Why::Gone)) };
        if mine.is_some() && mine != self.row(row)?.and_then(|r| r.kind) {
            return Ok(Value::Err(Why::Gone));
        }
        let others = self.linked(a.link, a.side, row)?;
        self.gather(a, theirs, row, &others)?;
        // (Yes or no: counted, only the yeses.)
        let yeses = a.what.as_ref().is_some_and(|w| self.plan.gives(w) == Some(Gives::Yes));
        let (mut rows, mut given, mut sum, mut yes) = (0.0, 0.0, Total::default(), 0.0);
        let mut best: Option<Value> = None;
        let mut words: Vec<Rc<str>> = vec![];
        for o in others.iter() {
            if !self.row(*o)?.is_some_and(|r| counts(&r, theirs)) {
                continue;
            }
            if let Some(only) = &a.only {
                match self.eval(only, *o)? {
                    e @ Value::Err(why) if why != Why::Zero => return Ok(e),
                    v if !truthy(&v) => continue,
                    _ => {}
                }
            }
            rows += 1.0;
            let Some(what) = &a.what else { continue };
            let v = self.eval(what, *o)?;
            if truthy(&v) {
                yes += 1.0;
            }
            match (&v, a.how) {
                (Value::Empty | Value::Err(Why::Zero), _) => {}
                (Value::Err(_), _) => return Ok(v),
                (_, How::Count | How::Share) => given += 1.0,
                (Value::Num(n), How::Sum | How::Average) => {
                    sum.add(*n);
                    given += 1.0;
                }
                (Value::Text(t), How::Join) => words.push(t.clone()),
                (Value::Num(_), How::Smallest | How::Largest) | (Value::Day(_), How::Smallest | How::Largest | How::Earliest | How::Latest) => {
                    let least = matches!(a.how, How::Smallest | How::Earliest);
                    if best.as_ref().is_none_or(|b| before(&v, b) == Some(least) && v != *b) {
                        best = Some(v);
                    }
                }
                _ => return Ok(Value::Err(Why::Type)),
            }
        }
        Ok(match a.how {
            How::Sum => sum.value(),
            How::Average if given > 0.0 => combine(Op::Div, &[sum.value(), Value::Num(given)]),
            How::Count if a.what.is_none() => Value::Num(rows),
            How::Count => Value::Num(if yeses { yes } else { given }),
            How::Share if rows > 0.0 => Value::Num(100.0 * yes / rows),
            How::Join if !words.is_empty() => Value::Text(words.join(", ").into()),
            _ => best.unwrap_or(Value::Empty),
        })
    }

    // ---- The run ----

    /// Marks the calculations that read `source` on `row`.
    fn spread(&mut self, source: Source, row: u32, todo: &mut Todo) -> Res<()> {
        for (calc, via) in self.plan.readers.get(&source).cloned().unwrap_or_default() {
            match via {
                Via::Own => {
                    todo[calc].insert(row);
                }
                // (Seen from the other end.)
                Via::Link(link, from) => todo[calc].extend(self.linked(link, if from { Side::To } else { Side::From }, row)?.iter()),
            }
        }
        Ok(())
    }

    /// Field by field, each after all it reads: a row is worked out once for a field, however
    /// many ways lead to it. A result that comes out the same marks nothing further: there it
    /// stops. (Those that go round come last and are an error whatever they read.)
    fn run(&mut self, todo: &mut Todo) -> Res<Vec<Change>> {
        let (mut changes, mut worked) = (vec![], 0);
        for i in 0..todo.len() {
            let rows = std::mem::take(&mut todo[i]);
            worked += rows.len();
            if rows.len() >= whole_from() || worked >= whole_from().saturating_mul(3) {
                self.read_all()?;
            }
            let calc = self.plan.order[i];
            for row in rows {
                self.in_time()?;
                let (was, now) = (self.value(calc, row)?, self.work(calc, row)?);
                if was != now {
                    self.values.insert((calc, row), now.clone());
                    changes.push(Change { address: self.at.name(row), field: self.plan.ids.name(calc), value: now });
                    self.spread(Source::Field(calc), row, todo)?;
                }
            }
        }
        Ok(changes)
    }

    /// Whoever waits for this is still willing to (`until`).
    pub fn in_time(&self) -> Res<()> {
        if self.until.is_some_and(|t| Instant::now() >= t) { Err(Stop::Late) } else { Ok(()) }
    }

    pub fn every_row(&mut self, calcs: impl IntoIterator<Item = usize>, todo: &mut Todo) -> Res<()> {
        for i in calcs {
            self.in_time()?;
            let kind = self.plan.fields[&self.plan.order[i]].kind;
            todo[i].extend(self.rows_of(kind)?);
        }
        Ok(())
    }

    /// What one mark asks for.
    fn mark(&mut self, m: &Mark, todo: &mut Todo) -> Res<()> {
        let field = m.field.as_deref().map(|f| self.plan.ids.of(f));
        let row = m.address.as_deref().map(|a| self.at.of(a));
        match (m.what.as_str(), field, row) {
            ("value", Some(f), Some(row)) => self.spread(Source::Field(f), row, todo)?,
            ("from", Some(f), Some(row)) => self.spread(Source::Links(f, true), row, todo)?,
            ("to", Some(f), Some(row)) => self.spread(Source::Links(f, false), row, todo)?,
            ("lines", _, Some(row)) => self.spread(Source::Lines, row, todo)?,
            ("name", _, Some(row)) => self.spread(Source::Name, row, todo)?,
            // Made, gone, in or out of the Archive or the Trash, another kind: what others read of
            // it, its own calculations, and the results it had as another kind.
            ("row", _, Some(row)) => {
                for s in [Source::Row, Source::Name, Source::Lines] {
                    self.spread(s, row, todo)?;
                }
                let kind = self.row(row)?.and_then(|r| r.kind);
                let had = self.results_of(row)?;
                for (i, calc) in self.plan.order.iter().enumerate() {
                    if kind == Some(self.plan.fields[calc].kind) || had.contains(calc) {
                        todo[i].insert(row);
                    }
                }
            }
            // The day turned. (The days of tasks too: this computer may be in another zone now.)
            ("day", ..) => {
                let of = |s: Source| self.plan.readers.get(&s).into_iter().flatten().map(|(i, _)| *i);
                let readers: HashSet<usize> = of(Source::Today).chain(of(Source::Lines)).collect();
                self.every_row(readers, todo)?;
            }
            _ => {}
        }
        Ok(())
    }
}

// ---- The doors ----

/// There is no calculation, nor any result left of one: nothing to do at all.
pub fn nothing_to_do(conn: &Connection) -> Res<bool> {
    Ok(conn
        .prepare_cached("SELECT NOT EXISTS(SELECT 1 FROM fields WHERE type = 'calc') AND NOT EXISTS(SELECT 1 FROM results)")?
        .query_row([], |r| r.get(0))?)
}

/// All of it from the notes alone, against what is stored: what differs. Only reads, so it can run
/// on a connection of its own while the notes stay free.
pub fn work_out_all(conn: &Connection, now: i64) -> Res<Vec<Change>> {
    let mut notes = Notes::new(conn, Plan::read(conn)?, now);
    notes.read_all()?;
    let mut todo = vec![HashSet::new(); notes.plan.order.len()];
    notes.every_row(0..todo.len(), &mut todo)?;
    let mut changes = notes.run(&mut todo)?;
    changes.extend(notes.strays.into_iter().map(|(address, field)| Change { address, field, value: Value::Empty }));
    Ok(changes)
}

/// Works out again what the marks name, and writes it: all or nothing, inside a transaction of
/// the caller's or on its own. The marks are in the same transaction (a temporary table follows
/// it), so a rollback takes back the change, its marks and its results together. Stopped (`until`)
/// or failed: nothing changed, the marks still there.
pub fn settle(conn: &Connection, now: i64, until: Option<Instant>) -> Res<Vec<Change>> {
    if marks::none(conn)? {
        return Ok(vec![]);
    }
    conn.execute_batch("SAVEPOINT calc")?;
    let done = settle_in(conn, now, until);
    let end = conn.execute_batch(if done.is_ok() { "RELEASE calc" } else { "ROLLBACK TO calc; RELEASE calc" });
    let done = done?;
    end?;
    Ok(done)
}

fn settle_in(conn: &Connection, now: i64, until: Option<Instant>) -> Res<Vec<Change>> {
    if nothing_to_do(conn)? {
        marks::forget(conn, i64::MAX)?;
        return Ok(vec![]);
    }
    let marks = marks::take(conn)?;
    let mut notes = Notes::new(conn, Plan::read(conn)?, now);
    notes.until = until;
    let mut todo = vec![HashSet::new(); notes.plan.order.len()];
    let mut dropped = vec![];
    let mut fields = HashSet::new();
    for m in &marks {
        let ("field", Some(f)) = (m.what.as_str(), &m.field) else {
            notes.in_time()?;
            notes.mark(m, &mut todo)?;
            continue;
        };
        let field = notes.plan.ids.of(f);
        // (A unit, a choice's colour: no result hangs on them.)
        if m.was.as_deref().is_some_and(|was| notes.plan.reads_alike(field, was)) {
            continue;
        }
        // A calculation taken away takes its results along.
        if fields.insert(field) && !notes.plan.live(field).is_some_and(|f| f.is_calc()) {
            let mut st = conn.prepare_cached("DELETE FROM results WHERE field = ?1 RETURNING address")?;
            for address in st.query_map([f], |r| r.get::<_, String>(0))? {
                dropped.push(Change { address: address?.into(), field: f.as_str().into(), value: Value::Empty });
            }
        }
    }
    // A calculation changed, or a detail, a link or a choice it reads: it and all that read it,
    // however far, on every row. (Not only as far as the results change: what a field *is*, a
    // date or words, travels without changing what is stored.)
    let all = notes.plan.and_readers(&fields);
    notes.every_row(all, &mut todo)?;
    let mut changes = notes.run(&mut todo)?;
    for some in changes.chunks(100) {
        notes.in_time()?;
        write(conn, some)?;
    }
    changes.extend(dropped);
    marks::ran(conn)?;
    Ok(changes)
}

pub fn write(conn: &Connection, changes: &[Change]) -> Res<()> {
    let mut put = conn.prepare_cached(
        "INSERT INTO results (address, field, num, text, err) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (address, field) DO UPDATE SET num = excluded.num, text = excluded.text, err = excluded.err",
    )?;
    let mut out = conn.prepare_cached("DELETE FROM results WHERE address = ?1 AND field = ?2")?;
    for Change { address, field, value } in changes {
        let (num, text, err) = match value {
            Value::Empty => {
                out.execute([&**address, &**field])?;
                continue;
            }
            Value::Num(n) => (Some(*n), None, None),
            Value::Day(d) => (None, Some(Rc::from(day_text(*d))), None),
            Value::Text(t) => (None, Some(t.clone()), None),
            // (Never a result: `eval` gives their words.)
            Value::Names(n) => (None, Some(n.join(", ").into()), None),
            Value::Err(w) => (None, None, Some(word_of(*w))),
        };
        put.execute(params![&**address, &**field, num, text.as_deref(), err])?;
    }
    Ok(())
}
