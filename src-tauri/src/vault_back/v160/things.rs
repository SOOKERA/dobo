// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.6.0's own things.rs: taken from git by take.mjs, never edited by hand.

use super::db::{self, Result, err};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

pub const DAY: i64 = 86_400_000;
pub const TRASH_DAYS: i64 = 30;
pub const TRASH: &str = "trash";
pub const ARCHIVE: &str = "archive";
pub const CLOCK: &str = "trash_clock";
const NO_EARLIER: i64 = 1_796_083_200_000;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Thing {
    pub address: String,
    pub note_id: Option<i64>,
    pub place_id: Option<i64>,
    pub waiting: bool,
    pub away: Option<String>,
    pub away_at: Option<i64>,
    pub away_with: Option<String>,
    pub last_name: String,
    pub last_space: String,
}

const THING_COLS: &str = "address, note_id, place_id, waiting, away, away_at, away_with, last_name, last_space";

fn thing_from_row(r: &rusqlite::Row) -> rusqlite::Result<Thing> {
    Ok(Thing {
        address: r.get(0)?,
        note_id: r.get(1)?,
        place_id: r.get(2)?,
        waiting: r.get::<_, i64>(3)? != 0,
        away: r.get(4)?,
        away_at: r.get(5)?,
        away_with: r.get(6)?,
        last_name: r.get(7)?,
        last_space: r.get(8)?,
    })
}

pub fn add_table(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS things (
            address TEXT PRIMARY KEY NOT NULL,
            note_id INTEGER UNIQUE,
            place_id INTEGER UNIQUE,
            waiting INTEGER NOT NULL DEFAULT 0,
            away TEXT,
            away_at INTEGER,
            away_with TEXT,
            last_name TEXT NOT NULL DEFAULT '',
            last_space TEXT NOT NULL DEFAULT ''
         );",
    )
    .map_err(err)
}

pub fn list(conn: &Connection) -> Result<Vec<Thing>> {
    let mut st = conn.prepare(&format!("SELECT {THING_COLS} FROM things ORDER BY rowid")).map_err(err)?;
    st.query_map([], thing_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

#[cfg(test)]
pub fn of_note(conn: &Connection, note_id: i64) -> Result<Option<Thing>> {
    conn.query_row(&format!("SELECT {THING_COLS} FROM things WHERE note_id = ?1"), [note_id], thing_from_row).optional().map_err(err)
}


#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Look {
    pub now: i64,
    pub run: i64,
    pub mono: i64,
}

impl Look {
    pub fn at(now: i64) -> Look {
        static START: std::sync::OnceLock<(i64, std::time::Instant)> = std::sync::OnceLock::new();
        let (run, t0) = *START.get_or_init(|| {
            let id = (db::now_ms() ^ ((std::process::id() as i64) << 40)) & ((1 << 53) - 1);
            (id.max(1), std::time::Instant::now())
        });
        Look { now, run, mono: i64::try_from(t0.elapsed().as_millis()).unwrap_or(i64::MAX) }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Clock {
    pub at: i64,
    pub seen: i64,
    #[serde(default)]
    pub run: i64,
    #[serde(default)]
    pub mono: i64,
    #[serde(default)]
    pub began: i64,
    #[serde(default)]
    pub from: i64,
    #[serde(default)]
    pub from_at: i64,
    #[serde(default)]
    pub earlier: i64,
    #[serde(default)]
    pub earlier_at: i64,
    #[serde(default)]
    pub checked: i64,
}

impl Clock {
    pub fn advanced(c: Option<Clock>, l: Look) -> Clock {
        match c {
            None => Clock { at: l.now, seen: l.now, run: l.run, mono: l.mono, began: l.mono, from: l.now, from_at: l.now, earlier: 0, earlier_at: 0, checked: l.now },
            Some(c) if c.run == l.run => Clock { at: c.at + (l.mono - c.mono).max(0), seen: l.now, mono: l.mono, ..c },
            Some(c) => {
                let at = c.at + c.closed();
                let (from, from_at, earlier, earlier_at) =
                    if right(c.seen, at) { (c.seen, at, c.from, c.from_at) } else { (c.from, c.from_at, c.earlier, c.earlier_at) };
                Clock { at, seen: l.now, run: l.run, mono: l.mono, began: l.mono, from, from_at, earlier, earlier_at, checked: l.now }
            }
        }
    }

    fn closed(&self) -> i64 {
        let ran = self.mono - self.began;
        let (start, at_start) = (self.seen - ran, self.at - ran);
        if self.run == 0 || self.from < NO_EARLIER || !right(start, at_start) {
            return 0;
        }
        let from_at = if self.from_at == 0 { at_start } else { self.from_at };
        let mut stretch = start - self.from - (at_start - from_at);
        if self.earlier >= NO_EARLIER && self.earlier_at != 0 {
            stretch = stretch.min(start - self.earlier - (at_start - self.earlier_at));
        }
        stretch.clamp(0, DAY)
    }
}

fn right(date: i64, at: i64) -> bool {
    date >= NO_EARLIER && date >= at
}

pub fn read_clock(conn: &Connection) -> Option<Clock> {
    db::get_setting(conn, CLOCK).and_then(|v| serde_json::from_value(v).ok())
}

fn moved_on(conn: &Connection, c: Option<Clock>, l: Look) -> Result<Clock> {
    if c.is_some() || db::get_setting(conn, CLOCK).is_none() {
        return Ok(Clock::advanced(c, l));
    }
    let last: Option<i64> = conn.query_row("SELECT MAX(away_at) FROM things WHERE away = ?1", [TRASH], |r| r.get(0)).map_err(err)?;
    let at = last.map_or(l.now, |t| t.min(l.now));
    Ok(Clock { at, from_at: at, ..Clock::advanced(None, l) })
}

fn keep_clock(conn: &Connection, c: Clock) -> Result<()> {
    db::set_setting(conn, CLOCK, &serde_json::to_value(c).map_err(err)?)
}

pub fn clock_now(conn: &Connection, l: Look) -> Result<i64> {
    let c = moved_on(conn, read_clock(conn), l)?;
    keep_clock(conn, c)?;
    Ok(c.at)
}

pub fn tick(conn: &Connection, l: Look) -> Vec<i64> {
    let c = read_clock(conn);
    if let Some(c) = c
        && c.run == l.run
        && l.mono - c.mono < 60_000
        && (l.now - c.seen - (l.mono - c.mono)).abs() < 2_000
    {
        return vec![];
    }
    let next = match moved_on(conn, c, l) {
        Ok(next) => Clock { checked: l.now, ..next },
        Err(e) => {
            eprintln!("The Trash's clock couldn't be read: {e}");
            return vec![];
        }
    };
    if let Err(e) = keep_clock(conn, next) {
        eprintln!("The Trash's clock couldn't be kept: {e}");
        return vec![];
    }
    let turned = c.is_some_and(|c| c.run == l.run && crate::clock::local_date(c.checked) != crate::clock::local_date(l.now));
    if !turned {
        return vec![];
    }
    purge(conn, next.at).unwrap_or_else(|e| {
        eprintln!("The Trash couldn't be emptied of what is 30 days old: {e}");
        vec![]
    })
}


fn all_or_nothing<T>(conn: &Connection, f: impl FnOnce() -> Result<T>) -> Result<T> {
    let alone = conn.is_autocommit();
    conn.execute_batch("SAVEPOINT things").map_err(err)?;
    let done = f().and_then(|v| conn.execute_batch("RELEASE things").map(|_| v).map_err(err));
    if done.is_err() {
        let _ = conn.execute_batch(if alone { "ROLLBACK" } else { "ROLLBACK TO things; RELEASE things" });
    }
    done
}


#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Was {
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub archived_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub away: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub away_at: Option<i64>,
}

fn kept_at(t: &str) -> String {
    format!(
        "(CASE WHEN json_valid({t}.away_with) AND json_type({t}.away_with, '$.archived_at') IS NOT NULL
               THEN json_extract({t}.away_with, '$.archived_at') ELSE {t}.away_at END)"
    )
}

const PRIOR_AWAY: &str = "(CASE WHEN json_valid(away_with) THEN json_extract(away_with, '$.away') END)";
const PRIOR_AWAY_AT: &str = "(CASE WHEN json_valid(away_with) THEN json_extract(away_with, '$.away_at') END)";

pub fn trash(conn: &Connection, ids: &[i64], at: Option<i64>, l: Look) -> Result<(Vec<i64>, i64)> {
    all_or_nothing(conn, || {
        let at = match at {
            Some(at) => at,
            None => clock_now(conn, l)?,
        };
        let mut quiet = vec![];
        for &id in ids {
            type Found = (String, String, bool, Option<i64>);
            let found: Option<Found> = conn
                .query_row(
                    &format!("SELECT title, space, archived != 0, archived_at FROM notes WHERE id = ?1 AND id NOT IN (SELECT id FROM ({}))", db::FIRST_INBOXES),
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()
                .map_err(err)?;
            let Some((title, space, archived, archived_at)) = found else { continue };
            let prior: Option<(Option<String>, Option<i64>, bool)> = conn
                .query_row("SELECT away, away_at, place_id IS NOT NULL FROM things WHERE note_id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
                .optional()
                .map_err(err)?;
            let (away, away_at, board) = prior.unwrap_or_default();
            if board || away.as_deref() == Some(TRASH) {
                continue;
            }
            let was = Was { archived, archived_at: Some(if archived { archived_at.unwrap_or(l.now) } else { l.now }), away_at: away.as_ref().and(away_at), away };
            conn.execute("UPDATE notes SET archived = 1, archived_at = ?2 WHERE id = ?1", params![id, was.archived_at]).map_err(err)?;
            mark(conn, id, at, &was, &title, &space)?;
            quiet.extend(db::item_ids_of_note(conn, id));
        }
        Ok((quiet, at))
    })
}

fn mark(conn: &Connection, note_id: i64, at: i64, was: &Was, name: &str, space: &str) -> Result<()> {
    let with = serde_json::to_string(was).map_err(err)?;
    conn.execute(
        "INSERT INTO things (address, note_id, away, away_at, away_with, last_name, last_space)
         VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(note_id) DO UPDATE SET away = excluded.away, away_at = excluded.away_at, away_with = excluded.away_with,
            last_name = excluded.last_name, last_space = excluded.last_space",
        params![note_id, TRASH, at, with, name, space],
    )
    .map_err(err)?;
    Ok(())
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Back {
    pub id: i64,
    pub archived: bool,
    pub archived_at: Option<i64>,
}

pub fn untrash(conn: &Connection, backs: &[Back]) -> Result<()> {
    all_or_nothing(conn, || {
        for b in backs {
            let with: Option<Option<String>> =
                conn.query_row("SELECT away_with FROM things WHERE note_id = ?1 AND place_id IS NULL AND away = ?2", params![b.id, TRASH], |r| r.get(0)).optional().map_err(err)?;
            let Some(with) = with else { continue };
            let was: Was = with.and_then(|w| serde_json::from_str(&w).ok()).unwrap_or_default();
            let prior = was.away.filter(|a| a != TRASH && (b.archived || a != ARCHIVE));
            let at = if b.archived { b.archived_at } else { None };
            conn.execute("UPDATE notes SET archived = ?2, archived_at = ?3 WHERE id = ?1", params![b.id, b.archived as i64, at]).map_err(err)?;
            conn.execute(
                "UPDATE things SET away = ?2, away_at = ?3, away_with = NULL WHERE note_id = ?1 AND place_id IS NULL",
                params![b.id, prior, prior.as_ref().and(was.away_at)],
            )
            .map_err(err)?;
        }
        Ok(())
    })
}


pub fn repair(conn: &Connection) -> Result<usize> {
    all_or_nothing(conn, || {
        let gone = conn.execute("DELETE FROM things WHERE note_id IS NOT NULL AND place_id IS NULL AND note_id NOT IN (SELECT id FROM notes)", []).map_err(err)?;
        let live = conn
            .execute(
                &format!(
                    "UPDATE things SET
                        away = CASE WHEN away = ?1 AND {PRIOR_AWAY} NOT IN (?1, ?2) THEN {PRIOR_AWAY} END,
                        away_at = CASE WHEN away = ?1 AND {PRIOR_AWAY} NOT IN (?1, ?2) THEN {PRIOR_AWAY_AT} END,
                        away_with = CASE WHEN away = ?1 THEN NULL ELSE away_with END
                     WHERE place_id IS NULL AND away IN (?1, ?2) AND note_id IN (SELECT id FROM notes WHERE archived = 0)"
                ),
                params![TRASH, ARCHIVE],
            )
            .map_err(err)?;
        let archived = conn
            .execute(
                &format!(
                    "UPDATE things SET
                        away = CASE WHEN {PRIOR_AWAY} <> ?1 THEN {PRIOR_AWAY} END,
                        away_at = CASE WHEN {PRIOR_AWAY} <> ?1 THEN {PRIOR_AWAY_AT} END,
                        away_with = NULL
                     WHERE place_id IS NULL AND away = ?1
                       AND EXISTS(SELECT 1 FROM notes n WHERE n.id = things.note_id AND n.archived != 0 AND n.archived_at IS NOT {})",
                    kept_at("things")
                ),
                [TRASH],
            )
            .map_err(err)?;
        conn.execute(
            "UPDATE things SET last_name = (SELECT title FROM notes WHERE id = things.note_id), last_space = (SELECT space FROM notes WHERE id = things.note_id)
             WHERE place_id IS NULL AND note_id IN (SELECT id FROM notes)
               AND (last_name IS NOT (SELECT title FROM notes WHERE id = things.note_id) OR last_space IS NOT (SELECT space FROM notes WHERE id = things.note_id))",
            [],
        )
        .map_err(err)?;
        Ok(gone + live + archived)
    })
}

fn due(conn: &Connection, at: i64) -> Result<Vec<i64>> {
    let mut st = conn
        .prepare(&format!(
            "SELECT n.id FROM things t JOIN notes n ON n.id = t.note_id
             WHERE t.place_id IS NULL AND t.away = ?1 AND t.away_at IS NOT NULL AND t.away_at + ?2 <= ?3
               AND n.archived != 0 AND n.archived_at IS {}
             ORDER BY n.id",
            kept_at("t")
        ))
        .map_err(err)?;
    st.query_map(params![TRASH, TRASH_DAYS * DAY, at], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<i64>>>().map_err(err)
}

fn purge(conn: &Connection, at: i64) -> Result<Vec<i64>> {
    all_or_nothing(conn, || {
        let ids = due(conn, at)?;
        for &id in &ids {
            db::delete_note(conn, id)?;
            conn.execute("DELETE FROM things WHERE note_id = ?1", [id]).map_err(err)?;
        }
        Ok(ids)
    })
}

pub fn at_start(conn: &Connection, l: Look, purge_due: bool) -> Result<Vec<i64>> {
    let at = clock_now(conn, l)?;
    if !purge_due {
        return Ok(vec![]);
    }
    purge(conn, at)
}
