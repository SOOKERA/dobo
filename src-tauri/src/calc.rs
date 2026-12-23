// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Calculations in details: "Billed is the sum of Price in Projects, only where Paid is ticked."
//! Our own small calculator: a tree kept as JSON (tree.rs), typed in English or French (say.rs),
//! checked when it is made (check.rs: its types; plan.rs: whether details go round), worked out
//! when something it reads changes (work.rs). Results live in a table of their own (`results`),
//! worked out again at will: never in an Undo, never in a page's row.
//!
//! What to work out again is noted by temporary triggers (marks.rs): they live in the one
//! connection that writes, never in the file, so an older Dobo never meets them. keeper.rs wakes
//! `settle_soon` after any commit; kinds.rs `write` settles inside its own transaction.
//!
//! **A person's own change never fails nor waits because of a calculation**: what can't be settled
//! within a moment is left to `everything`, which reads beside and holds the notes only to write.
//!
//! No Tauri here. `now` is the PC's time in ms; the day is the PC's own (clock.rs).

mod check;
mod marks;
mod notes;
mod plan;
mod say;
mod tree;
mod value;
mod work;

use crate::db::{Result, err};
use crate::kinds::{Cell, Field, ResultRow};
use crate::vault::Answer;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use work::{Change, Stop};

pub use tree::{is_id, rename_choices};
pub use value::day_of;


/// A calculation being made: as typed (in either language), or as picked.
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Say {
    Text(String),
    Tree(serde_json::Value),
}

/// `try_it`'s answer: the calculation and what it gives on one row.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Tried {
    pub tree: serde_json::Value,
    /// As it would be typed, in the language shown.
    pub text: String,
    /// "number", "tick" (a number too: yes or no, 1 or 0), "date" or "text".
    pub gives: &'static str,
    /// The row it was tried on.
    pub row: Option<String>,
    pub cell: Option<Cell>,
}

/// Why a calculation can't be kept: a code the page words, and what its words name. "type" names
/// the sort asked for ("number", "date", "text"), then the part that isn't.
#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    pub why: &'static str,
    pub names: Vec<String>,
}

impl Refused {
    fn unread(part: &str) -> Refused {
        Refused { why: "unread", names: vec![part.into()] }
    }
    fn gone(name: &str) -> Refused {
        Refused { why: "gone", names: vec![name.into()] }
    }
    fn limit() -> Refused {
        Refused { why: "limit", names: vec![] }
    }
    pub fn answer<T>(self) -> Answer<T> {
        Answer::No { ok: false, why: self.why, names: self.names }
    }
}

/// A number written out among words, in the language shown: "32.5", "32,5".
pub fn number_words(n: f64) -> String {
    value::shown(&value::tidy(n))
}

/// A number to so many decimals, as the page shows it: half away from zero.
pub fn to_decimals(n: f64, places: usize) -> f64 {
    if let value::Value::Num(n) = value::rounded(n, places as f64) { n } else { n }
}

fn said(e: Stop) -> String {
    match e {
        Stop::Sql(e) => err(e),
        Stop::Late => "the calculations take too long to wait for".into(),
    }
}

fn rows(changes: Vec<Change>) -> Vec<ResultRow> {
    changes.into_iter().map(|c| ResultRow { address: c.address.to_string(), field: c.field.to_string(), cell: c.value.cell() }).collect()
}

/// The temporary triggers that note what to work out again, made on the connection that writes
/// (once the notes are open and their tables as they stay; calling it twice is safe).
pub fn watch(conn: &Connection) -> Result<()> {
    // (The calculations' own few dozen statements, kept ready; 16 by default.)
    conn.set_prepared_statement_cache_capacity(64);
    marks::watch(conn).map_err(err)
}

/// What the notes of `watch` name worked out again and written, all or nothing (on its own or
/// inside the caller's transaction): the results that changed. Nothing noted: nothing written
/// (a write would wake keeper.rs again).
#[cfg(test)]
pub fn settle(conn: &Connection, now: i64) -> Result<Vec<ResultRow>> {
    work::settle(conn, now, None).map(rows).map_err(said)
}

/// `settle` where someone waits for it: None when it would take more than a moment. Nothing has
/// changed then, what was noted still is, and `everything` is to be asked.
pub fn settle_soon(conn: &Connection, now: i64) -> Result<Option<Vec<ResultRow>>> {
    match work::settle(conn, now, work::soon()) {
        Err(Stop::Late) => Ok(None),
        done => done.map(|c| Some(rows(c))).map_err(said),
    }
}

/// The day turned: what reads today is noted to be worked out again.
pub fn day_turned(conn: &Connection) -> Result<()> {
    marks::day(conn).map_err(err)
}

/// What working everything out from nothing would change (the tests ask, after each change).
#[cfg(test)]
pub fn differences(conn: &Connection, now: i64) -> Result<Vec<ResultRow>> {
    work::work_out_all(conn, now).map(rows).map_err(said)
}

// ---- Everything again ----

/// How many results are written at a time: the notes are let go in between.
const AT_A_TIME: usize = 400;
/// How many times it starts again for someone who changes details all along.
const TRIES: usize = 5;

/// Where `everything` lets go of the notes (the tests do something there).
#[derive(Clone, Copy, Debug, PartialEq)]
enum Pause {
    Read,
    Wrote,
}

/// Everything worked out again (a start, a restore, a change too big to wait for), read on a
/// connection of its own (`file`) so the notes are held only to write what differs; what changed
/// meanwhile stays noted, for `settle_soon`. Whether anything differed.
#[cfg(test)]
pub fn everything(notes: &Mutex<Connection>, file: &Path, now: i64) -> Result<bool> {
    let mut wrote = false;
    everything_again(notes, file, now, &mut wrote).map(|_| wrote)
}

/// `everything`, whether it gets to its end or not: `wrote` is set as soon as some results are
/// written, for the board to be told of them even when the rest fails.
pub fn everything_again(notes: &Mutex<Connection>, file: &Path, now: i64, wrote: &mut bool) -> Result<()> {
    everything_with(notes, file, now, wrote, &mut |_| {})
}

fn held(notes: &Mutex<Connection>) -> MutexGuard<'_, Connection> {
    notes.lock().unwrap_or_else(|e| e.into_inner())
}

/// No result may be settled between the reading and the writing: the newer would be written over
/// by the older, what was noted for it used up. `calc_runs` says whether one was (a
/// `vault_write`'s), the restores whether these are still the same notes: then it starts again.
fn everything_with(notes: &Mutex<Connection>, file: &Path, now: i64, wrote: &mut bool, pause: &mut dyn FnMut(Pause)) -> Result<()> {
    'again: for _ in 0..TRIES {
        let restores = crate::backup::restores();
        let (changes, last, runs) = {
            let conn = held(notes);
            watch(&conn)?;
            let (last, runs) = (marks::last(&conn).map_err(err)?, marks::runs(&conn).map_err(err)?);
            if work::nothing_to_do(&conn).map_err(said)? {
                marks::forget(&conn, last).map_err(err)?;
                return Ok(());
            }
            // (Its view of the notes begins here, with no change under way: what is noted up to
            // now, it sees.)
            match beside(&conn, file) {
                Some(own) => {
                    drop(conn);
                    (work::work_out_all(&own, now), last, runs)
                }
                None => (work::work_out_all(&conn, now), last, runs),
            }
        };
        let changes = changes.map_err(said)?;
        pause(Pause::Read);
        let same = |conn: &Connection| Ok::<_, String>(crate::backup::restores() == restores && marks::runs(conn).map_err(err)? == runs);
        for some in changes.chunks(AT_A_TIME) {
            {
                let conn = held(notes);
                if !same(&conn)? {
                    continue 'again;
                }
                crate::vault::all_or_nothing(&conn, || work::write(&conn, some).map_err(said))?;
                *wrote = true;
            }
            pause(Pause::Wrote);
        }
        let conn = held(notes);
        if same(&conn)? {
            marks::forget(&conn, last).map_err(err)?;
            return Ok(());
        }
    }
    Err("details changed all along".into())
}

/// A connection of its own that only reads, looking at the notes as they are now. None where
/// reading beside would hold a person's write up (the classic journal, on another computer's
/// disk) or isn't possible (the tests' notes in memory).
fn beside(conn: &Connection, file: &Path) -> Option<Connection> {
    let wal = conn.query_row("PRAGMA main.journal_mode", [], |r| r.get::<_, String>(0)).is_ok_and(|m| m == "wal");
    if !wal {
        return None;
    }
    let own = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()?;
    crate::db::harden(&own).ok()?;
    own.execute_batch("PRAGMA busy_timeout = 3000; BEGIN").ok()?;
    own.query_row("SELECT COUNT(*) FROM fields", [], |r| r.get::<_, i64>(0)).ok()?;
    Some(own)
}

// ---- While one is made ----

/// A calculation tried while it is made, for a detail of `kind` (`field`: the one being changed),
/// on `row` (None: the kind's first by name that it gives something on). Reads only.
pub fn try_it(conn: &Connection, kind: &str, field: Option<&str>, say: &Say, row: Option<&str>, now: i64) -> Result<Answer<Tried>> {
    let done = tried(conn, kind, field, say, row, now).map_err(said)?;
    Ok(done.map_or_else(Refused::answer, Answer::yes))
}

/// How many things a calculation is tried on, at most, to find one it gives something on.
const TRIED_ON: i64 = 300;

fn tried(conn: &Connection, kind: &str, field: Option<&str>, say: &Say, row: Option<&str>, now: i64) -> work::Res<std::result::Result<Tried, Refused>> {
    let mut plan = plan::Plan::read(conn)?;
    let Some(of) = plan.ids.known(kind).filter(|k| plan.kinds.get(k).is_some_and(|k| k.1)) else { return Ok(Err(Refused::gone(""))) };
    let fr = crate::i18n::is_fr();
    let read = match say {
        Say::Text(t) => say::read(&plan, of, t, fr),
        Say::Tree(t) => tree::read(t, &mut plan.ids),
    };
    let e = match read {
        Ok(e) => e,
        Err(no) => return Ok(Err(no)),
    };
    // (As it would be with it.)
    if let Some(id) = field.and_then(|f| plan.ids.known(f))
        && let Some(f) = plan.fields.get_mut(&id)
    {
        f.what = plan::What::Calc { tree: Some(e.clone()), decimals: None };
        if let Some(no) = round(&plan, id) {
            return Ok(Err(no));
        }
    }
    let gives = match check::check(&plan, Some(of), &e) {
        Ok(g) => g.unwrap_or(plan::Gives::Text).word(),
        Err(no) => return Ok(Err(no)),
    };
    let (tree, text) = (tree::to_json(&e, &plan.ids), say::print(&plan, Some(of), &e, fr));
    let mut notes = notes::Notes::new(conn, plan, now);
    let mut on = |a: &str| {
        let at = notes.at.of(a);
        notes.try_one(&e, of, at).map(|v| v.cell())
    };
    if let Some(row) = row {
        let cell = on(row)?;
        return Ok(Ok(Tried { tree, text, gives, row: Some(row.into()), cell }));
    }
    // (The first by name that it gives something on, else a reason why not, else the first of them.)
    let mut st = conn.prepare_cached(
        "SELECT p.address FROM pages p CROSS JOIN things t ON t.address = p.address CROSS JOIN notes n ON n.id = t.note_id
         WHERE p.kind = ?1 AND (t.away IS NULL OR t.away NOT IN ('trash', 'gone')) ORDER BY n.title COLLATE NOCASE, p.address LIMIT ?2",
    )?;
    let all = st.query_map(rusqlite::params![kind, TRIED_ON], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
    let (mut row, mut cell) = (None, None);
    for a in all {
        let is = on(&a)?;
        let done = matches!(&is, Some(c) if !matches!(c, Cell::Err { .. }));
        if row.is_none() || done || (cell.is_none() && is.is_some()) {
            (row, cell) = (Some(a), is);
        }
        if done {
            break;
        }
    }
    Ok(Ok(Tried { tree, text, gives, row, cell }))
}

/// The way round from a calculation back to itself, each with its kind ("Project › Cost").
fn round(plan: &plan::Plan, field: u32) -> Option<Refused> {
    let way = plan.way_round(field)?;
    Some(Refused { why: "round", names: way.into_iter().map(|f| plan.title(f)).collect() })
}

// ---- What kinds.rs asks before it keeps a change ----

/// A calculation's JSON as it is kept (`{ n: 5 }`, not `5.0`; nothing else in it); refused when
/// this Dobo can't work it out.
pub fn shaped(json: &serde_json::Value) -> std::result::Result<serde_json::Value, Refused> {
    let mut ids = tree::Ids::default();
    tree::read(json, &mut ids).map(|e| tree::to_json(&e, &ids))
}

/// The details as they now are in the file: none of `touched` goes round (a calculation made or
/// changed, a detail put back), and each of `made` is of one sort with what it reads.
pub fn refused(conn: &Connection, touched: &[String], made: &[String]) -> Result<Option<Refused>> {
    let plan = plan::Plan::read(conn).map_err(said)?;
    let known = |ids: &[String]| ids.iter().filter_map(|id| plan.ids.known(id)).filter(|id| plan.fields.get(id).is_some_and(plan::Field::is_calc)).collect::<Vec<_>>();
    if let Some(no) = known(touched).into_iter().find_map(|f| round(&plan, f)) {
        return Ok(Some(no));
    }
    for id in known(made) {
        let f = &plan.fields[&id];
        let plan::What::Calc { tree, .. } = &f.what else { continue };
        let no = match tree {
            Some(e) => check::check(&plan, Some(f.kind), e).err(),
            None => Some(Refused::unread("")),
        };
        if no.is_some() {
            return Ok(no);
        }
    }
    Ok(None)
}

/// What each calculation gives by now, where its field says otherwise: (its id, the word).
pub fn gives_now(conn: &Connection, fields: &[Field]) -> Result<Vec<(String, &'static str)>> {
    let plan = plan::Plan::read(conn).map_err(said)?;
    let now = |f: &Field| plan.ids.known(&f.id).and_then(|id| plan.live(id)).map(|f| f.gives.word());
    let calcs = fields.iter().filter(|f| f.typ == "calc");
    Ok(calcs.filter_map(|f| now(f).filter(|g| f.options.get("gives").and_then(|g| g.as_str()) != Some(g)).map(|g| (f.id.clone(), g))).collect())
}

#[cfg(test)]
mod cases;
#[cfg(test)]
mod random;
#[cfg(test)]
mod speed;
#[cfg(test)]
pub(crate) mod studio;
#[cfg(test)]
mod tests;
