// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What a change of the vault did, edit by edit, and the way back.
//!
//! A change is written through a `Rec`, which keeps each edit with what was there before and what
//! it wrote. Its step (`Step::what`) is that list. Undo writes each edit the other way round, but
//! only where what it wrote is still there: what changed since is left alone. What it wrote back is
//! a list of the same shape, so Redo is the Undo of the Undo.
//!
//! - Edits that mean something only together are one group, taken back whole or not at all (a note
//!   out of the Archive and its mark).
//! - Groups hang on a head (`Cluster`): where a board's own edits can't be taken back, nothing of
//!   that change is (the notes that left with a board never come back without it).
//! - Last, what the edits can't promise is made right (`Rec::settle`): never a note on a board that
//!   isn't there, a board and its note in two spaces, nor under two names.

use super::{AWAY, Changed, Step, agree, shown_name, thing_at};
use crate::db::{self, Place, Result, err};
use crate::things::{Look, TRASH, Thing, Was};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// The setting that keeps the columns each board was given (look.rs `prune_board_steps`).
const BOARD_STEPS: &str = "board_steps";

/// Where a note is: its space and board, and whether it waits in the Inbox.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Spot {
    pub space: String,
    pub board: Option<i64>,
    pub waiting: bool,
}

/// Whether a note is put away, and since when (`notes.archived`, `archived_at`).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Kept {
    pub archived: bool,
    pub at: Option<i64>,
}

/// A thing's mark (`things.away`, `away_at`, `away_with`).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Mark {
    pub away: Option<String>,
    pub at: Option<i64>,
    pub with: Option<String>,
}

/// One edit: what was there, what is there now.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "e", rename_all = "snake_case")]
pub enum Edit {
    Spot { note: i64, was: Spot, now: Spot },
    Kept { note: i64, was: Kept, now: Kept },
    Title { note: i64, was: String, now: String },
    /// A thing's mark, by its address.
    Mark { of: String, was: Mark, now: Mark },
    /// The board a thing is.
    Join { of: String, was: Option<i64>, now: Option<i64> },
    /// A row of `things` made or taken off (a board's side, apart from its note's).
    Side { of: String, was: Option<Thing>, now: Option<Thing> },
    Name { place: i64, was: String, now: String },
    Kind { place: i64, was: String, now: String },
    /// A board's space, folder and order.
    At { place: i64, was: (String, Option<i64>, f64), now: (String, Option<i64>, f64) },
    /// A board made or taken off, whole.
    Place { place: i64, was: Option<Place>, now: Option<Place> },
    /// The board a kind names (`kinds.place_id`).
    Names { kind: String, was: Option<i64>, now: Option<i64> },
    /// One key of a setting that is an object.
    Key { setting: String, key: String, was: Option<serde_json::Value>, now: Option<serde_json::Value> },
}

/// The edits of a change that hang on its `head`: where that can't be taken back, none is.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Cluster {
    pub head: Vec<Edit>,
    pub rest: Vec<Vec<Edit>>,
}

pub fn spot_of(conn: &Connection, note: i64) -> Result<Option<Spot>> {
    conn.query_row(
        "SELECT n.space, n.board_id, COALESCE((SELECT t.waiting <> 0 FROM things t WHERE t.note_id = n.id), 0) FROM notes n WHERE n.id = ?1",
        [note],
        |r| Ok(Spot { space: r.get(0)?, board: r.get(1)?, waiting: r.get(2)? }),
    )
    .optional()
    .map_err(err)
}

pub fn kept_of(conn: &Connection, note: i64) -> Result<Option<Kept>> {
    conn.query_row("SELECT archived <> 0, archived_at FROM notes WHERE id = ?1", [note], |r| Ok(Kept { archived: r.get(0)?, at: r.get(1)? })).optional().map_err(err)
}

fn title_of(conn: &Connection, note: i64) -> Result<Option<String>> {
    conn.query_row("SELECT title FROM notes WHERE id = ?1", [note], |r| r.get(0)).optional().map_err(err)
}

pub fn mark_of(t: &Thing) -> Mark {
    Mark { away: t.away.clone(), at: t.away_at, with: t.away_with.clone() }
}

/// The same mark: in the Trash, whatever its time there, which a way back may have moved on
/// (`Rec::in_trash`); `with` says when it was put away.
fn same_mark(a: &Mark, b: &Mark) -> bool {
    a.away == b.away && a.with == b.with && (a.at == b.at || a.away.as_deref() == Some(TRASH))
}

/// The board a kind names (None: no such kind).
fn named_by(conn: &Connection, kind: &str) -> Result<Option<Option<i64>>> {
    conn.query_row("SELECT place_id FROM kinds WHERE id = ?1", [kind], |r| r.get(0)).optional().map_err(err)
}

fn key_of(conn: &Connection, setting: &str, key: &str) -> Option<serde_json::Value> {
    db::get_setting(conn, setting).and_then(|v| v.get(key).cloned())
}

fn at_of(p: &Place) -> (String, Option<i64>, f64) {
    (p.space.clone(), p.parent_id, p.sort)
}

impl Edit {
    /// The same edit the other way round.
    fn turned(self) -> Edit {
        match self {
            Edit::Spot { note, was, now } => Edit::Spot { note, was: now, now: was },
            Edit::Kept { note, was, now } => Edit::Kept { note, was: now, now: was },
            Edit::Title { note, was, now } => Edit::Title { note, was: now, now: was },
            Edit::Mark { of, was, now } => Edit::Mark { of, was: now, now: was },
            Edit::Join { of, was, now } => Edit::Join { of, was: now, now: was },
            Edit::Side { of, was, now } => Edit::Side { of, was: now, now: was },
            Edit::Name { place, was, now } => Edit::Name { place, was: now, now: was },
            Edit::Kind { place, was, now } => Edit::Kind { place, was: now, now: was },
            Edit::At { place, was, now } => Edit::At { place, was: now, now: was },
            Edit::Place { place, was, now } => Edit::Place { place, was: now, now: was },
            Edit::Names { kind, was, now } => Edit::Names { kind, was: now, now: was },
            Edit::Key { setting, key, was, now } => Edit::Key { setting, key, was: now, now: was },
        }
    }

    /// Whether what it wrote is still there.
    fn holds(&self, conn: &Connection) -> Result<bool> {
        let place = |id: &i64| crate::places::find(conn, *id);
        Ok(match self {
            Edit::Spot { note, now, .. } => spot_of(conn, *note)?.as_ref() == Some(now),
            Edit::Kept { note, now, .. } => kept_of(conn, *note)?.as_ref() == Some(now),
            Edit::Title { note, now, .. } => title_of(conn, *note)?.as_ref() == Some(now),
            // (A note that left with a board, made one itself since: its row is that board's now.)
            Edit::Mark { of, was, now } => {
                let inside = [was, now].iter().any(|m| Was::read(m.with.as_deref()).with.is_some());
                thing_at(conn, of)?.is_some_and(|t| same_mark(&mark_of(&t), now) && !(inside && t.place_id.is_some()))
            }
            // (A note put away since, or gone, is no board's again: a board is live with its note.)
            Edit::Join { of, now, .. } => match thing_at(conn, of)? {
                Some(t) if t.place_id == *now && t.away.is_none() => match t.note_id {
                    Some(n) => kept_of(conn, n)?.is_some_and(|k| !k.archived),
                    None => true,
                },
                _ => false,
            },
            Edit::Side { of, now, .. } => match (thing_at(conn, of)?, now) {
                (None, None) => true,
                (Some(t), Some(n)) => t.note_id == n.note_id && t.place_id == n.place_id && same_mark(&mark_of(&t), &mark_of(n)),
                _ => false,
            },
            Edit::Name { place: p, now, .. } => place(p)?.is_some_and(|p| p.name == *now),
            Edit::Kind { place: p, now, .. } => place(p)?.is_some_and(|p| p.kind == *now),
            // (Another order among the same: no reason to leave it where it is.)
            Edit::At { place: p, now, .. } => place(p)?.is_some_and(|p| p.space == now.0 && p.parent_id == now.1),
            // (Renamed or moved since, it is still the one that was made; put away, it isn't here.)
            Edit::Place { place: p, now, .. } => place(p)?.map(|p| p.kind) == now.as_ref().map(|p| p.kind.clone()),
            Edit::Names { kind, now, .. } => named_by(conn, kind)? == Some(*now),
            Edit::Key { setting, key, now, .. } => key_of(conn, setting, key) == *now,
        })
    }
}

/// Writes a change, edit by edit, keeping what it touched for its answer (`Changed`) and its step.
pub struct Rec<'a> {
    conn: &'a Connection,
    pub clusters: Vec<Cluster>,
    notes: BTreeSet<i64>,
    /// Addresses.
    things: BTreeSet<String>,
    /// Boards and folders it changed.
    places: BTreeSet<i64>,
    kinds: BTreeSet<String>,
    settings: BTreeSet<String>,
    quiet: Vec<i64>,
    /// When a change is taken back, or done again (None: one made now), and the Trash's time then.
    look: Option<Look>,
    clock: std::cell::OnceCell<Result<i64>>,
}

impl<'a> Rec<'a> {
    pub fn new(conn: &'a Connection) -> Rec<'a> {
        Rec { conn, clusters: vec![], notes: BTreeSet::new(), things: BTreeSet::new(), places: BTreeSet::new(), kinds: BTreeSet::new(), settings: BTreeSet::new(), quiet: vec![], look: None, clock: Default::default() }
    }

    /// The same, to take a change back or do it again at `look`.
    pub fn again(conn: &'a Connection, look: Look) -> Rec<'a> {
        Rec { look: Some(look), ..Rec::new(conn) }
    }

    /// The time of a mark being written (`was`: the one there): what is put in the Trash again keeps
    /// the time it first went in, but never so old that it would go for good before a day is over (it
    /// was live since). A note inside a board that is there already has that board's.
    fn in_trash(&self, was: Option<&str>, now: &Mark) -> Result<Option<i64>> {
        let (Some(l), Some(at)) = (self.look, now.at) else { return Ok(now.at) };
        if now.away.as_deref() != Some(TRASH) || was == Some(TRASH) {
            return Ok(now.at);
        }
        if let Some(board) = Was::read(now.with.as_deref()).with.map(|b| thing_at(self.conn, &b)).transpose()?.flatten().filter(|b| b.away.as_deref() == Some(TRASH)) {
            return Ok(board.away_at);
        }
        let clock = self.clock.get_or_init(|| crate::things::clock_now(self.conn, l)).clone()?;
        Ok(Some(crate::things::not_tonight(at, clock)))
    }

    /// Several edits that mean something only together, at the head of a new cluster.
    pub fn head(&mut self, edits: Vec<Edit>) -> Result<()> {
        let head = self.written(edits)?;
        self.clusters.push(Cluster { head, rest: vec![] });
        Ok(())
    }

    /// The same, hanging on the last head.
    pub fn rest(&mut self, edits: Vec<Edit>) -> Result<()> {
        let group = self.written(edits)?;
        if !group.is_empty() {
            match self.clusters.last_mut() {
                Some(c) => c.rest.push(group),
                None => self.clusters.push(Cluster { head: vec![], rest: vec![group] }),
            }
        }
        Ok(())
    }

    fn written(&mut self, edits: Vec<Edit>) -> Result<Vec<Edit>> {
        let mut out = vec![];
        for e in edits {
            if !e.is_nothing() {
                out.push(self.put(e)?);
            }
        }
        Ok(out)
    }

    /// Writes `e.now`. (The edit as written: a board made again goes to the top when its folder is
    /// gone; one taken off keeps the row it had now, for the way back.)
    fn put(&mut self, e: Edit) -> Result<Edit> {
        let conn = self.conn;
        let run = |sql: &str, p: &[&dyn rusqlite::ToSql]| conn.execute(sql, p).map_err(err);
        let e = match e {
            Edit::Spot { note, ref now, .. } => {
                if now.waiting {
                    // (A note that waits has a row to say so.)
                    super::address_for(conn, &super::Ref::Note(note))?;
                }
                run("UPDATE notes SET space = ?2, board_id = ?3 WHERE id = ?1", &[&note, &now.space, &now.board])?;
                run("UPDATE things SET waiting = ?2 WHERE note_id = ?1 AND (waiting <> 0) <> ?2", &[&note, &now.waiting])?;
                self.notes.insert(note);
                e
            }
            Edit::Kept { note, ref was, ref now } => {
                run("UPDATE notes SET archived = ?2, archived_at = ?3 WHERE id = ?1", &[&note, &now.archived, &now.at])?;
                if now.archived && !was.archived {
                    self.quiet.extend(db::item_ids_of_note(conn, note));
                }
                self.notes.insert(note);
                e
            }
            Edit::Title { note, ref now, .. } => {
                run("UPDATE notes SET title = ?2 WHERE id = ?1", &[&note, now])?;
                self.notes.insert(note);
                e
            }
            Edit::Mark { of, was, now } => {
                let now = Mark { at: self.in_trash(was.away.as_deref(), &now)?, ..now };
                run("UPDATE things SET away = ?2, away_at = ?3, away_with = ?4 WHERE address = ?1", &[&of, &now.away, &now.at, &now.with])?;
                self.things.insert(of.clone());
                Edit::Mark { of, was, now }
            }
            Edit::Join { ref of, was, now } => {
                run("UPDATE things SET place_id = ?2 WHERE address = ?1", &[of, &now])?;
                self.things.insert(of.clone());
                self.places.extend(was.into_iter().chain(now));
                e
            }
            Edit::Side { of, was, now } => {
                let now = now.map(|t| Ok::<_, String>(Thing { away_at: self.in_trash(None, &mark_of(&t))?, ..t })).transpose()?;
                match &now {
                    None => run("DELETE FROM things WHERE address = ?1", &[&of])?,
                    Some(t) => run(
                        "INSERT INTO things (address, note_id, place_id, waiting, away, away_at, away_with, last_name, last_space) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                        &[&of, &t.note_id, &t.place_id, &t.waiting, &t.away, &t.away_at, &t.away_with, &t.last_name, &t.last_space],
                    )?,
                };
                self.things.insert(of.clone());
                Edit::Side { of, was, now }
            }
            Edit::Name { place, ref now, .. } => {
                run("UPDATE places SET name = ?2 WHERE id = ?1", &[&place, now])?;
                self.places.insert(place);
                e
            }
            Edit::Kind { place, ref now, .. } => {
                run("UPDATE places SET kind = ?2 WHERE id = ?1", &[&place, now])?;
                self.places.insert(place);
                e
            }
            Edit::At { place, was, now } => {
                // (The order it has now, which may not be the one the step knew.)
                let was = crate::places::find(conn, place)?.map_or(was, |p| at_of(&p));
                let parent = crate::places::folder_there(conn, &now.0, now.1)?;
                run("UPDATE places SET space = ?2, parent_id = ?3, sort = ?4 WHERE id = ?1", &[&place, &now.0, &parent, &now.2])?;
                self.places.insert(place);
                Edit::At { place, was, now: (now.0, parent, now.2) }
            }
            Edit::Place { place, was, now } => {
                self.places.insert(place);
                match now {
                    Some(p) => {
                        let p = Place { parent_id: crate::places::folder_there(conn, &p.space, p.parent_id)?, ..p };
                        run(
                            "INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                            &[&p.id, &p.space, &p.kind, &p.parent_id, &p.name, &p.sort, &p.created_at],
                        )?;
                        Edit::Place { place, was, now: Some(p) }
                    }
                    None => {
                        let was = crate::places::find(conn, place)?;
                        run("DELETE FROM places WHERE id = ?1", &[&place])?;
                        Edit::Place { place, was, now: None }
                    }
                }
            }
            Edit::Names { ref kind, now, .. } => {
                run("UPDATE kinds SET place_id = ?2 WHERE id = ?1", &[kind, &now])?;
                self.kinds.insert(kind.clone());
                e
            }
            Edit::Key { ref setting, ref key, ref now, .. } => {
                let mut all = match db::get_setting(conn, setting) {
                    Some(serde_json::Value::Object(o)) => o,
                    _ => serde_json::Map::new(),
                };
                match now {
                    Some(v) => all.insert(key.clone(), v.clone()),
                    None => all.remove(key),
                };
                db::set_setting(conn, setting, &serde_json::Value::Object(all))?;
                self.settings.insert(setting.clone());
                e
            }
        };
        Ok(e)
    }

    /// A change taken back (or done again): each cluster whose head still holds, its groups that
    /// still do, the last first.
    pub fn take_back(&mut self, step: Vec<Cluster>) -> Result<()> {
        for cluster in step.into_iter().rev() {
            if !all_hold(self.conn, &cluster.head)? {
                continue;
            }
            // (A board about to go: where the notes put on it since go, read while it is there.)
            let going: Vec<(i64, Option<Spot>)> = cluster
                .head
                .iter()
                .filter_map(|e| if let Edit::Place { place, was: None, .. } = e { Some(*place) } else { None })
                .map(|p| Ok((p, super::beside(self.conn, p)?)))
                .collect::<Result<_>>()?;
            let mut made = Cluster::default();
            for group in cluster.rest.into_iter().rev() {
                if all_hold(self.conn, &group)? {
                    let turned = self.written(group.into_iter().rev().map(Edit::turned).collect())?;
                    made.rest.push(turned);
                }
            }
            for (place, to) in going {
                // (A kind never names a board that isn't there.)
                let kinds: Vec<String> =
                    self.conn.prepare("SELECT id FROM kinds WHERE place_id = ?1 ORDER BY id").and_then(|mut st| st.query_map([place], |r| r.get(0))?.collect()).map_err(err)?;
                for kind in kinds {
                    let off = self.written(vec![Edit::Names { kind, was: Some(place), now: None }])?;
                    made.rest.push(off);
                }
                let Some(place) = crate::places::find(self.conn, place)? else { continue };
                let left = super::notes_but_inbox(self.conn, &place)?;
                for note in left {
                    if let (Some(was), Some(to)) = (spot_of(self.conn, note)?, &to) {
                        let swept = self.written(vec![Edit::Spot { note, was, now: to.clone() }])?;
                        made.rest.push(swept);
                    }
                }
            }
            made.head = self.written(cluster.head.into_iter().rev().map(Edit::turned).collect())?;
            made.rest.retain(|g| !g.is_empty());
            if !made.head.is_empty() || !made.rest.is_empty() {
                self.clusters.push(made);
            }
        }
        Ok(())
    }

    /// One more edit, already written, at the end of the step.
    fn last(&mut self, e: Edit) {
        if let Some(c) = self.clusters.last_mut() {
            c.rest.push(vec![e]);
        }
    }

    /// What the edits can't promise, for the notes and boards touched: a note on a board that went
    /// meanwhile is on its main board; a board's note is in its board's space, else at home; the two
    /// have one name (the note's), never the main board's; and their pages and rows know it.
    fn settle(&mut self) -> Result<()> {
        let conn = self.conn;
        // (The boards' notes with them.)
        for &p in &self.places.clone() {
            if let Some(note) = crate::things::row(conn, "place_id = ?1", [p])?.and_then(|t| t.note_id) {
                self.notes.insert(note);
            }
        }
        // (A board and its own note are put away, and live, together, also a note the board was given
        // since the change taken back: its first words are no step of the history.)
        for &p in &self.places.clone() {
            let Some(hidden) = crate::places::find(conn, p)?.and_then(|p| [("board", false), (AWAY, true)].iter().find(|k| k.0 == p.kind).map(|k| k.1)) else { continue };
            let Some((note, at)) = conn
                .query_row(&format!("SELECT t.note_id, {} FROM things t JOIN notes n ON n.id = t.note_id WHERE t.place_id = ?1", crate::things::kept_at("t")), [p], |r| {
                    Ok((r.get::<_, i64>(0)?, r.get::<_, Option<i64>>(1)?))
                })
                .optional()
                .map_err(err)?
            else {
                continue;
            };
            if let Some(was) = kept_of(conn, note)?.filter(|k| k.archived != hidden) {
                self.rest(vec![Edit::Kept { note, was, now: Kept { archived: hidden, at: if hidden { at } else { None } } }])?;
            }
        }
        // (A board taken to the other space, or back: what was put on it since goes along.)
        for &p in &self.places.clone() {
            let Some(p) = crate::places::find(conn, p)?.filter(|p| p.kind == "board" || p.kind == AWAY) else { continue };
            for note in notes_on(conn, p.id)? {
                let Some(was) = spot_of(conn, note)?.filter(|s| s.space != p.space) else { continue };
                if self.notes.contains(&note) || db::inbox_of(conn, &was.space)? == Some(note) {
                    continue;
                }
                let now = match super::board_of(conn, note)? {
                    Some(other) => Spot { board: Some(other.id), ..was.clone() },
                    None => Spot { space: p.space.clone(), ..was.clone() },
                };
                self.rest(vec![Edit::Spot { note, was, now }])?;
            }
        }
        for note in self.notes.clone() {
            let Some(spot) = spot_of(conn, note)? else { continue };
            let own = super::board_of(conn, note)?;
            let right = match &own {
                Some(p) if p.space != spot.space => Spot { space: p.space.clone(), board: Some(p.id), waiting: false },
                Some(p) if spot.waiting => Spot { board: spot.board.or(Some(p.id)), waiting: false, ..spot.clone() },
                _ => match spot.board {
                    Some(b) if crate::places::find(conn, b)?.is_none_or(|b| b.space != spot.space) => Spot { board: own.as_ref().map(|p| p.id), ..spot.clone() },
                    _ => spot.clone(),
                },
            };
            if right != spot {
                let e = self.put(Edit::Spot { note, was: spot, now: right })?;
                // (A move of its own in this step ends there now: below. Without one, this is a move
                // of the step's too, or its way back would leave the note here.)
                let moved = self.clusters.iter().flat_map(|c| c.head.iter().chain(c.rest.iter().flatten())).any(|e| matches!(e, Edit::Spot { note: n, .. } if *n == note));
                if !moved {
                    self.last(e);
                }
            }
        }
        for &p in &self.places.clone() {
            let Some(place) = crate::places::find(conn, p)? else { continue };
            let title = match crate::things::row(conn, "place_id = ?1", [p])?.and_then(|t| t.note_id) {
                Some(note) => title_of(conn, note)?,
                None => None,
            };
            let name = match title {
                Some(t) if agree(&t, &place.name) && !crate::places::is_main(&place) => continue,
                Some(t) => shown_name(&t, &place.space, place.parent_id),
                None if crate::places::is_main(&place) => shown_name(&place.name, &place.space, None),
                None => continue,
            };
            if name != place.name {
                let e = self.put(Edit::Name { place: p, was: place.name, now: name })?;
                self.last(e);
            }
        }
        // (The step says what is there now: a place made right is the one its way back starts from.
        // A note's last move only: one moved twice goes back through the first.)
        let mut last = BTreeSet::new();
        for c in self.clusters.iter_mut().rev() {
            for e in c.head.iter_mut().chain(c.rest.iter_mut().flatten()).rev() {
                if let Edit::Spot { note, now, .. } = e
                    && last.insert(*note)
                    && let Some(is) = spot_of(conn, *note)?
                {
                    *now = is;
                }
            }
        }
        for note in self.notes.clone() {
            if let Some(e) = loosen(conn, note)? {
                // (A mark of its own in this step says what it is now, as a move does.)
                let marks = self.clusters.iter_mut().rev().flat_map(|c| c.head.iter_mut().chain(c.rest.iter_mut().flatten()).rev());
                let (Edit::Mark { of, now, .. }, mut marks) = (&e, marks) else { continue };
                match marks.find_map(|m| if let Edit::Mark { of: o, now: n, .. } = m { (o == of).then_some(n) } else { None }) {
                    Some(n) => *n = now.clone(),
                    None => self.last(e),
                }
            }
            crate::pages::refresh(conn, note)?;
            conn.execute(
                "UPDATE things SET last_name = n.title, last_space = n.space FROM notes n
                 WHERE things.note_id = ?1 AND n.id = ?1 AND (last_name IS NOT n.title OR last_space IS NOT n.space)",
                [note],
            )
            .map_err(err)?;
        }
        // (A board without a note of its own, too.)
        for &p in &self.places {
            conn.execute(
                "UPDATE things SET last_name = p.name, last_space = p.space FROM places p
                 WHERE things.place_id = ?1 AND things.note_id IS NULL AND p.id = ?1 AND (last_name IS NOT p.name OR last_space IS NOT p.space)",
                [p],
            )
            .map_err(err)?;
        }
        Ok(())
    }

    /// Everything written, as it is now, and the step that takes it back (none when nothing
    /// changed). Inside the change's own transaction.
    pub fn done(mut self) -> Result<Changed> {
        if self.clusters.iter().all(|c| c.head.is_empty() && c.rest.is_empty()) {
            return Ok(Changed::default());
        }
        self.settle()?;
        let conn = self.conn;
        let mut out = Changed::default();
        let notes: Vec<i64> = self.notes.iter().copied().filter(|id| matches!(spot_of(conn, *id), Ok(Some(_)))).collect();
        super::rows_now(conn, &mut out, &notes, !self.places.is_empty())?;
        for &p in &self.places {
            self.things.extend(crate::things::row(conn, "place_id = ?1", [p])?.map(|t| t.address));
        }
        for a in &self.things {
            if !out.things.iter().any(|t| t.address == *a) {
                match thing_at(conn, a)? {
                    Some(t) => out.things.push(t),
                    None => out.gone_things.push(a.clone()),
                }
            }
        }
        for s in &self.settings {
            out.settings.insert(s.clone(), db::get_setting(conn, s).unwrap_or(serde_json::Value::Null));
        }
        if !self.kinds.is_empty() {
            out.kinds = crate::kinds::kinds(conn)?.into_iter().filter(|k| self.kinds.contains(&k.id)).collect();
        }
        out.quiet = self.quiet;
        // (All of it made right to what was there: nothing to take back.)
        if self.clusters.iter().all(|c| c.head.iter().chain(c.rest.iter().flatten()).all(Edit::is_nothing)) {
            return Ok(out);
        }
        out.undo = Some(Step::new("vault", serde_json::to_value(&self.clusters).map_err(err)?));
        Ok(out)
    }
}

impl Edit {
    /// Nothing would change.
    fn is_nothing(&self) -> bool {
        match self {
            Edit::Spot { was, now, .. } => was == now,
            Edit::Kept { was, now, .. } => was == now,
            Edit::Title { was, now, .. } | Edit::Name { was, now, .. } | Edit::Kind { was, now, .. } => was == now,
            Edit::Mark { was, now, .. } => was == now,
            Edit::Join { was, now, .. } => was == now,
            Edit::At { was, now, .. } => was == now,
            Edit::Names { was, now, .. } => was == now,
            Edit::Key { was, now, .. } => was == now,
            Edit::Side { .. } | Edit::Place { .. } => false,
        }
    }
}

fn all_hold(conn: &Connection, edits: &[Edit]) -> Result<bool> {
    for e in edits {
        if !e.holds(conn)? {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Every note whose board is `place`, put away ones too.
pub fn notes_on(conn: &Connection, place: i64) -> Result<Vec<i64>> {
    let mut st = conn.prepare("SELECT id FROM notes WHERE board_id = ?1 ORDER BY id").map_err(err)?;
    st.query_map([place], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<_>>().map_err(err)
}

/// A note that isn't inside the board it left with any more (restored alone, moved): on its own, as
/// things.rs `repair` has it. What was written, if anything.
pub fn loosen(conn: &Connection, note: i64) -> Result<Option<Edit>> {
    let Some(t) = crate::things::row(conn, "note_id = ?1 AND place_id IS NULL", [note])? else { return Ok(None) };
    let was = Was::read(t.away_with.as_deref());
    let live = kept_of(conn, note)?.is_some_and(|k| !k.archived);
    // (Live: no mark this version makes, whoever made it.)
    if was.with.is_none() && !(live && t.away.as_deref().is_some_and(crate::things::ours)) {
        return Ok(None);
    }
    let inside: bool = conn
        .query_row(&format!("SELECT EXISTS(SELECT 1 FROM things t JOIN notes n ON n.id = t.note_id WHERE n.id = ?1 AND {})", crate::things::inside("t", "n")), [note], |r| r.get(0))
        .map_err(err)?;
    if inside {
        return Ok(None);
    }
    let was_inside = was.with.is_some();
    let now = if t.away.as_deref() == Some(TRASH) && !live {
        Mark { with: Some(Was { with: None, ..was }.written()?), ..mark_of(&t) }
    } else {
        super::live_mark(&was)
    };
    conn.execute("UPDATE things SET away = ?2, away_at = ?3, away_with = ?4 WHERE address = ?1", params![t.address, now.away, now.at, now.with]).map_err(err)?;
    // (A mark a live note shouldn't have had isn't worth giving back.)
    Ok(was_inside.then(|| Edit::Mark { was: mark_of(&t), of: t.address, now }))
}

/// A board to another space's top level, its saved columns with it (`board_steps`: "work@12:3").
/// Its notes are the caller's.
pub fn to_space(conn: &Connection, p: &Place, space: &str) -> Result<(Vec<Edit>, Vec<Vec<Edit>>)> {
    let sort = crate::places::sort_at_end(conn, space, None, "board")?;
    let head = vec![Edit::At { place: p.id, was: at_of(p), now: (space.to_string(), None, sort) }];
    let mut keys = vec![];
    if let Some(serde_json::Value::Object(steps)) = db::get_setting(conn, BOARD_STEPS) {
        let old = format!("{}@{}:", p.space, p.id);
        for (k, v) in &steps {
            if let Some(cols) = k.strip_prefix(&old) {
                let to = format!("{space}@{}:{cols}", p.id);
                keys.push(vec![
                    Edit::Key { setting: BOARD_STEPS.into(), key: k.clone(), was: Some(v.clone()), now: None },
                    Edit::Key { setting: BOARD_STEPS.into(), key: to.clone(), was: steps.get(&to).cloned(), now: Some(v.clone()) },
                ]);
            }
        }
    }
    Ok((head, keys))
}
