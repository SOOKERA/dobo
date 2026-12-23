// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Things: a lasting address for what Dobo keeps (the vault's foundation), and what is put away
//! with it. One table, `things`, beside today's: an address (its key, never given twice), the
//! note it stands for (`note_id`, at most one row per note, may be empty), the board it is
//! (`place_id`, empty unless a board), whether it waits in the Inbox (`waiting`), where it was put
//! away (`away`: "archive" or "trash", when, and with what: `away_at`, `away_with`), and the last
//! name and space seen. Nothing of the vault's in new columns on `notes`, `items` or `places`: an
//! older Dobo's Undo puts back a row that was deleted with its own columns only (db.rs
//! `restore_rows`), and would blank them. (Over a row still there, its upsert names its columns
//! and leaves the others. So a note's card colour, `notes.ground` (1.6.0), is a column: only an
//! older Dobo's Undo of a real delete loses it, the card back to its paper, nothing else.)
//!
//! The 30-day Trash (step A, the only part used yet): a deleted note goes to the Trash with its
//! lines and pictures. It is marked, never copied: `archived = 1` (an older Dobo shows it in its
//! Archive, at its real archive time, and its reminders are quiet: db.rs `timed_items`) plus
//! `away = 'trash'` here, `away_at` on the Trash's own clock (`Clock`), and how it was before in
//! `away_with` (`Was`). At each start the marks are made right again with what an older Dobo did
//! meanwhile (`repair`), then what has been in the Trash 30 days goes for good (`at_start`; and
//! when the day turns while Dobo runs: `tick`), counted on the Trash's clock: a PC date set wrong
//! never empties it early.

use crate::db::{self, Result, err};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// A day, in ms.
pub const DAY: i64 = 86_400_000;
/// How long a note waits in the Trash.
pub const TRASH_DAYS: i64 = 30;
/// `away`: in the Trash.
pub const TRASH: &str = "trash";
/// `away`: in the Archive, as a board is, with the notes that left with it (vault.rs). A note
/// archived by itself has no mark: `archived = 1` alone, as in an older Dobo.
pub const ARCHIVE: &str = "archive";
/// `away`: a board taken out of the Trash for good, and the notes that left with it (vault.rs
/// `drop_away`): shown nowhere, deleted at the next start, so an Undo finds them until then.
pub const GONE: &str = "gone";
/// The setting holding the Trash's clock (`Clock`).
pub const CLOCK: &str = "trash_clock";
/// A date no right clock shows any more (1 December 2026, UTC: before this code was written):
/// a reading before it is a date set wrong (a flat clock battery's 2001, say).
const NO_EARLIER: i64 = 1_796_083_200_000;

/// One row of `things`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Thing {
    /// Its lasting address: 32 hex digits, random, made once and never given again (the same on
    /// every computer it is synced to, later).
    pub address: String,
    /// The note it stands for (None: a board that is only linked to).
    pub note_id: Option<i64>,
    /// The board it is (None: not a board).
    pub place_id: Option<i64>,
    /// It waits in the Inbox.
    pub waiting: bool,
    /// "trash", "archive" or "gone" (None: not put away). A value this version doesn't know is a newer
    /// Dobo's, left as it is.
    pub away: Option<String>,
    /// When it was put away, on the Trash's clock (`Clock::at`).
    pub away_at: Option<i64>,
    /// JSON. How it was before it went, and with what (`Was`).
    pub away_with: Option<String>,
    /// Its name and space as last seen (so what it was can still be said once its note is gone).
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
        last_name: crate::kinds::text_at(r, 7)?,
        last_space: crate::kinds::text_at(r, 8)?,
    })
}

/// The table, made in files from older versions (or restored backups). No links (ON DELETE) to
/// the notes or places: an older Dobo deletes a note without knowing of this table (with a link
/// its delete would fail, or take the row with it), and `repair` sees to a row left behind.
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

/// Every row (the page reads which notes are in the Trash from them).
pub fn list(conn: &Connection) -> Result<Vec<Thing>> {
    let mut st = conn.prepare(&format!("SELECT {THING_COLS} FROM things ORDER BY rowid")).map_err(err)?;
    st.query_map([], thing_from_row).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

/// The row `which` (SQL, with `args`) names, if there is one.
pub fn row(conn: &Connection, which: &str, args: impl rusqlite::Params) -> Result<Option<Thing>> {
    conn.query_row(&format!("SELECT {THING_COLS} FROM things WHERE {which}"), args, thing_from_row).optional().map_err(err)
}

/// A note's row, if it has one.
#[cfg(test)]
pub fn of_note(conn: &Connection, note_id: i64) -> Result<Option<Thing>> {
    row(conn, "note_id = ?1", [note_id])
}

// ---- The Trash's clock ----

/// One look at the clocks: the PC's (`now`, its date, which may be wrong), and this run of Dobo's
/// own (`run`, and `mono`: the ms really gone by since it started, never moved by a date set
/// wrong or put right).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Look {
    pub now: i64,
    pub run: i64,
    pub mono: i64,
}

impl Look {
    /// A look now, `now` being the PC's time.
    pub fn at(now: i64) -> Look {
        static START: std::sync::OnceLock<(i64, std::time::Instant)> = std::sync::OnceLock::new();
        let (run, t0) = *START.get_or_init(|| {
            // (Any number this run alone has: its start time and the process's id. Kept under 2^53,
            // as the page reads the clock's setting too; never 0, which marks a clock kept by an
            // earlier build.)
            let id = (db::now_ms() ^ ((std::process::id() as i64) << 40)) & ((1 << 53) - 1);
            (id.max(1), std::time::Instant::now())
        });
        Look { now, run, mono: i64::try_from(t0.elapsed().as_millis()).unwrap_or(i64::MAX) }
    }
}

/// The Trash's clock: the days a note has been in the Trash are counted on it, never on the PC's
/// date alone. It never goes back, and it is only ever behind the real time, never ahead: a note
/// may stay longer than 30 days, never less.
/// - While Dobo runs, it moves with the time really gone by (`mono`: Rust's `Instant`), whatever
///   the PC's date does meanwhile: Windows setting the date right after a start in 2001 (a flat
///   clock battery), or three hours back or forward (a PC that also starts another system, whose
///   BIOS clock keeps local time), adds nothing (audit D M1).
/// - The stretch Dobo was closed is read on the PC's date, at most a day of it: from the last look
///   of the run before (`from`) to when this run began, as the PC's date now places it (its time
///   now, less the time this run has really lasted), so a date put right during the run puts that
///   right too. It counts only once the run is over (at the next start), its last reading the
///   one kept: a start in 2001 put right a minute later counts the real night, a start three hours
///   ahead put right counts none of the three.
/// - Only dates that can be right are read so: none before `NO_EARLIER`, none behind the Trash's
///   own time (only ever behind the real time). A run that ended on a wrong date (offline, so
///   Windows never put it right) is skipped: the stretch is read from the last date that could
///   be right (`from`, with the Trash's time then: `from_at`), less what the clock counted since
///   (audit G M1: before, its 2001 made the next start read 25 years, a day each such run).
/// - The Trash's time lags the real time (each stretch beyond a day is lost: 13 days after a
///   two-week holiday), so a date set back less than that lag still passes as one that could be
///   right. Read from it, the stretch would hold the hours it was set back too, every day it
///   happens (a PC that also starts Linux, its BIOS clock on UTC, behind each afternoon: audit I
///   M1). So the stretch is read from the last two such dates (`from`, and the one before it:
///   `earlier`), the shorter of the two: one date set back can't lengthen it any more.
/// - A clock kept by an earlier build (`run` 0) carries on from its time.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Clock {
    /// The Trash's time.
    pub at: i64,
    /// The PC's time at the last look.
    pub seen: i64,
    /// The run of Dobo that last looked (0: an earlier build's clock).
    #[serde(default)]
    pub run: i64,
    /// Its time really gone by, at its last look and when it began.
    #[serde(default)]
    pub mono: i64,
    #[serde(default)]
    pub began: i64,
    /// The PC's time at the last look of a run before it that could be right (`NO_EARLIER`), and
    /// the Trash's time then (0: kept by an earlier build, the run's start).
    #[serde(default)]
    pub from: i64,
    #[serde(default)]
    pub from_at: i64,
    /// The one before `from`, and the Trash's time then (0: none yet, or an earlier build's).
    #[serde(default)]
    pub earlier: i64,
    #[serde(default)]
    pub earlier_at: i64,
    /// The PC's time when the day's turn was last checked (`tick`).
    #[serde(default)]
    pub checked: i64,
}

impl Clock {
    /// The clock after a look (None: the first look ever).
    pub fn advanced(c: Option<Clock>, l: Look) -> Clock {
        match c {
            None => Clock { at: l.now, seen: l.now, run: l.run, mono: l.mono, began: l.mono, from: l.now, from_at: l.now, earlier: 0, earlier_at: 0, checked: l.now },
            // (The same run: the time really gone by since its last look.)
            Some(c) if c.run == l.run => Clock { at: c.at + (l.mono - c.mono).max(0), seen: l.now, mono: l.mono, ..c },
            // (A new run: the stretch before the run that has ended, now that it has ended. Its
            // last look is where the next stretch starts from, if it can be right; the one it
            // replaces is kept as the one before.)
            Some(c) => {
                let at = c.at + c.closed();
                let (from, from_at, earlier, earlier_at) =
                    if right(c.seen, at) { (c.seen, at, c.from, c.from_at) } else { (c.from, c.from_at, c.earlier, c.earlier_at) };
                Clock { at, seen: l.now, run: l.run, mono: l.mono, began: l.mono, from, from_at, earlier, earlier_at, checked: l.now }
            }
        }
    }

    /// The stretch Dobo was closed before this clock's run, as its last look places it, 0 to a day:
    /// from `from` to the run's start, less the runs between (skipped, their dates wrong: counted
    /// on their own time); from `earlier` so too, when shorter. Nothing when either end can't be
    /// right.
    fn closed(&self) -> i64 {
        let ran = self.mono - self.began;
        let (start, at_start) = (self.seen - ran, self.at - ran);
        if self.run == 0 || self.from < NO_EARLIER || !right(start, at_start) {
            return 0;
        }
        // (A clock from an earlier build: `from` was the run just before.)
        let from_at = if self.from_at == 0 { at_start } else { self.from_at };
        let mut stretch = start - self.from - (at_start - from_at);
        if self.earlier >= NO_EARLIER && self.earlier_at != 0 {
            stretch = stretch.min(start - self.earlier - (at_start - self.earlier_at));
        }
        stretch.clamp(0, DAY)
    }
}

/// A reading of the PC's date that can be right, the Trash's time being `at` then.
fn right(date: i64, at: i64) -> bool {
    date >= NO_EARLIER && date >= at
}

/// The clock as kept (None: never kept, or a value this version can't read: `moved_on`).
pub fn read_clock(conn: &Connection) -> Option<Clock> {
    db::get_setting(conn, CLOCK).and_then(|v| serde_json::from_value(v).ok())
}

/// The clock `c` as kept (`read_clock`) moved on to this look. Never kept: it starts at the PC's
/// date. Kept but not readable (a newer Dobo's shape, then this version again; a damaged
/// setting): it starts again at the latest time a note in the Trash went in, or a kind or a
/// detail was taken out (they count their 30 days on it too), or the PC's date if earlier. From the PC's date alone, the notes there, put in on a clock that lags the real time,
/// would get that lag back at once (audit I L2: gone after 18 days).
fn moved_on(conn: &Connection, c: Option<Clock>, l: Look) -> Result<Clock> {
    if c.is_some() || db::get_setting(conn, CLOCK).is_none() {
        return Ok(Clock::advanced(c, l));
    }
    let last: Option<i64> = conn
        .query_row(
            "SELECT MAX(t) FROM (SELECT MAX(away_at) AS t FROM things WHERE away = ?1 UNION ALL SELECT MAX(gone_at) FROM kinds UNION ALL SELECT MAX(gone_at) FROM fields)",
            [TRASH],
            |r| r.get(0),
        )
        .map_err(err)?;
    let at = last.map_or(l.now, |t| t.min(l.now));
    Ok(Clock { at, from_at: at, ..Clock::advanced(None, l) })
}

fn keep_clock(conn: &Connection, c: Clock) -> Result<()> {
    db::set_setting(conn, CLOCK, &serde_json::to_value(c).map_err(err)?)
}

/// The clock moved on to this look and kept: its time (`Clock::at`).
pub fn clock_now(conn: &Connection, l: Look) -> Result<i64> {
    let c = moved_on(conn, read_clock(conn), l)?;
    keep_clock(conn, c)?;
    Ok(c.at)
}

/// While Dobo runs (the reminders' clock, every 5 s): the Trash's clock moves on, written at most
/// once a minute (and at once when the PC's date jumps, so the stretch before this run is read
/// again from it). When the day turns meanwhile, what has been in the Trash 30 days goes for good
/// (as at a start: a Dobo left open for weeks empties it too), read from the date it last checked
/// (`Clock::checked`), whoever wrote the clock since (audit G L3: the Archive opened just after
/// midnight skipped that night). The notes deleted (the board takes them off: `trash-gone`).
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
    // (Within one run only: a start purges by itself, `at_start`.)
    let turned = c.is_some_and(|c| c.run == l.run && crate::clock::local_date(c.checked) != crate::clock::local_date(l.now));
    if !turned {
        return vec![];
    }
    purge(conn, next.at, false).unwrap_or_else(|e| {
        eprintln!("The Trash couldn't be emptied of what is 30 days old: {e}");
        vec![]
    })
}

// ---- All or nothing ----

/// `f`, all or nothing, on its own or inside a transaction of the caller's (a savepoint nests
/// where a second BEGIN fails: "cannot start a transaction within a transaction", audit D H1).
fn all_or_nothing<T>(conn: &Connection, f: impl FnOnce() -> Result<T>) -> Result<T> {
    let alone = conn.is_autocommit();
    conn.execute_batch("SAVEPOINT things").map_err(err)?;
    let done = f().and_then(|v| conn.execute_batch("RELEASE things").map(|_| v).map_err(err));
    if done.is_err() {
        // On its own, RELEASE is the COMMIT: refused (another program holding the file, in the
        // classic journal of notes on a share), a second RELEASE is refused too and the notes
        // stayed inside the transaction, every later save lost (audit G M2). ROLLBACK always ends
        // it, as a dropped rusqlite Transaction does. (Already taken back whole by SQLite, a full
        // disk say: nothing left to take back.)
        let _ = conn.execute_batch(if alone { "ROLLBACK" } else { "ROLLBACK TO things; RELEASE things" });
    }
    done
}

// ---- Into the Trash, and out ----

/// The time `at` something first went in the Trash, as it goes back in by an Undo or a Redo, the
/// clock being at `now`: it goes on counting ("Gone in 12 days"), but for the days it was live
/// since, which may be its last ones. Two days are left at least, so a whole one whenever the day
/// turns next: never gone for good the very night after.
pub fn not_tonight(at: i64, now: i64) -> i64 {
    at.max(now - (TRASH_DAYS - 2) * DAY)
}

/// How a note was before it went into the Trash (or a board, and the notes that left with it, into
/// the Archive or the Trash: vault.rs), kept in its row's `away_with` while it is there: whether it was in the Archive (Put back takes it back there), the archive time it was
/// given (`repair` tells an older Dobo's own archive from it), and a newer Dobo's mark it had,
/// given back as it was when it comes out (never wiped: audit D L1).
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
    /// The address of the board it left with: it is inside that board's card, comes back with it
    /// and goes for good with it. It counts only while `inside` says so (an older Dobo restores a
    /// note without knowing of this): anything else is a note on its own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub with: Option<String>,
    /// That board's address, for a note put in the Trash by itself out of an archived board: Put
    /// back returns it inside.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left: Option<String>,
    /// A board made a note again: the address of that note ("Put back" joins the two).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

impl Was {
    /// As a row keeps it (nothing readable: nothing known).
    pub fn read(with: Option<&str>) -> Was {
        with.and_then(|w| serde_json::from_str(w).ok()).unwrap_or_default()
    }
    pub fn written(&self) -> Result<String> {
        serde_json::to_string(self).map_err(err)
    }
    /// A newer Dobo's mark it had before it went, given back when it is live again.
    pub fn newer(&self) -> Option<&String> {
        self.away.as_ref().filter(|a| !ours(a))
    }
}

/// A mark this version makes.
pub fn ours(away: &str) -> bool {
    [TRASH, ARCHIVE, GONE].contains(&away)
}

/// SQL: the address of the board a note left with (`Was::with`), from `things` row `t`.
fn with_of(t: &str) -> String {
    format!("(CASE WHEN json_valid({t}.away_with) THEN json_extract({t}.away_with, '$.with') END)")
}

/// SQL: a note (`n`; its row `t`) is inside the board it left with: still archived at the time it
/// was given, still on that board, and both put away in the same place at the same time.
pub fn inside(t: &str, n: &str) -> String {
    format!(
        "({n}.archived != 0 AND {t}.away IS NOT NULL AND {n}.archived_at IS {} AND EXISTS(SELECT 1 FROM things inb JOIN places inp ON inp.id = inb.place_id
            WHERE inb.address = {} AND inb.place_id = {n}.board_id AND inp.kind = '{}' AND inb.away = {t}.away AND inb.away_at IS {t}.away_at))",
        kept_at(t),
        with_of(t),
        crate::vault::AWAY
    )
}

/// SQL: the archive time a note in the Trash was given (`Was::archived_at`), from `things` row
/// `t`; a row from an earlier build, without it: its `away_at`, as then.
pub fn kept_at(t: &str) -> String {
    format!(
        "(CASE WHEN json_valid({t}.away_with) AND json_type({t}.away_with, '$.archived_at') IS NOT NULL
               THEN json_extract({t}.away_with, '$.archived_at') ELSE {t}.away_at END)"
    )
}

/// SQL: a newer Dobo's mark the note had before it went (`Was::away`, `away_at`), from `things`.
const PRIOR_AWAY: &str = "(CASE WHEN json_valid(away_with) THEN json_extract(away_with, '$.away') END)";
const PRIOR_AWAY_AT: &str = "(CASE WHEN json_valid(away_with) THEN json_extract(away_with, '$.away_at') END)";

/// Notes into the Trash (`at`: when, on the Trash's clock; None: now): archived (off their
/// boards, their reminders quiet, an older Dobo shows them in its Archive) and marked. The note's
/// own archive time is the PC's real time (or, from the Archive, the time it had there): an older
/// Dobo shows and sorts its Archive by it (audit D L2); the 30 days are counted from `away_at`,
/// on the Trash's clock. Never a space's Inbox, a note that isn't there, or one in the Trash
/// already. One taken out of a board in the Trash, put in again at the time it had (`at`: the Undo
/// of that), is inside that board again (vault/run.rs). All or nothing, inside the caller's
/// transaction or on its own. Returns the notes' lines (their notifications go) and the Trash's time.
pub fn trash(conn: &Connection, ids: &[i64], at: Option<i64>, l: Look) -> Result<(Vec<i64>, i64)> {
    trash_again(conn, ids, at.map(|at| (at, at)), l)
}

/// The same; `at`: the time they had there, and the one they get now.
pub fn trash_again(conn: &Connection, ids: &[i64], at: Option<(i64, i64)>, l: Look) -> Result<(Vec<i64>, i64)> {
    all_or_nothing(conn, || {
        let had = at.map(|a| a.0);
        let at = match at {
            Some((_, at)) => at,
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
            type Prior = (Option<String>, Option<i64>, bool, Option<String>);
            let prior: Option<Prior> = conn
                .query_row(
                    &format!(
                        "SELECT t.away, t.away_at, t.place_id IS NOT NULL, CASE WHEN {} THEN {} END FROM things t JOIN notes n ON n.id = t.note_id WHERE t.note_id = ?1",
                        inside("t", "n"),
                        with_of("t")
                    ),
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()
                .map_err(err)?;
            let (away, away_at, board, left) = prior.unwrap_or_default();
            // (A board's own note: its row is the board's, which goes with it: vault.rs
            // `put_away_place`.)
            if board || away.as_deref() == Some(TRASH) || away.as_deref() == Some(GONE) {
                continue;
            }
            if let (Some(had), Some(t)) = (had, row(conn, "note_id = ?1", [id])?)
                && let Some((mark, filed)) = crate::vault::run::inside_again(conn, id, &t, TRASH, had)?
            {
                conn.execute("UPDATE notes SET archived = 1, archived_at = ?2 WHERE id = ?1", params![id, filed]).map_err(err)?;
                crate::vault::put_mark(conn, &t.address, &mark)?;
                quiet.extend(db::item_ids_of_note(conn, id));
                continue;
            }
            // (From the Archive without a time, archived before the time was kept: given one now,
            // as its first save would anyway; else that save looked like an older Dobo's new
            // archive to `repair`, which took it out of the Trash: audit G L2.)
            let was = Was { archived, archived_at: Some(if archived { archived_at.unwrap_or(l.now) } else { l.now }), away_at: away.as_ref().and(away_at), away, left, ..Default::default() };
            conn.execute("UPDATE notes SET archived = 1, archived_at = ?2 WHERE id = ?1", params![id, was.archived_at]).map_err(err)?;
            mark(conn, id, at, &was, &title, &space)?;
            quiet.extend(db::item_ids_of_note(conn, id));
        }
        Ok((quiet, at))
    })
}

/// A note marked as in the Trash (its row made the first time, with a new address).
fn mark(conn: &Connection, note_id: i64, at: i64, was: &Was, name: &str, space: &str) -> Result<()> {
    let with = was.written()?;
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

/// What a note comes back as, out of the Trash: on its board (Put back of a note deleted from the
/// board: `archived` false), in the Archive (Put back of one deleted from there: `archived` with
/// the time it had), or as it was before it went (an Undo). (`Was::archived` says which Put back.)
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Back {
    pub id: i64,
    pub archived: bool,
    pub archived_at: Option<i64>,
}

/// Notes out of the Trash, each as `Back` says, their mark taken off (their row and address
/// stay; a newer Dobo's mark it had before is given back, the Archive's only to a note back in
/// the Archive). Only those still in the Trash. All or nothing, inside the caller's transaction
/// or on its own.
pub fn untrash(conn: &Connection, backs: &[Back]) -> Result<()> {
    all_or_nothing(conn, || {
        for b in backs {
            let Some(t) = row(conn, "note_id = ?1 AND place_id IS NULL AND away = ?2", params![b.id, TRASH])? else { continue };
            let was = Was::read(t.away_with.as_deref());
            if was.with.is_some() || was.left.is_some() {
                crate::vault::run::taken_out(conn, &t.address, &crate::vault::mark_of(&t))?;
            }
            let at = if b.archived { b.archived_at } else { None };
            // (Out of an archived board: inside it again while it is still there, else in the
            // Archive on its own.)
            let inside = match &was.left {
                Some(board) if b.archived => conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM things b JOIN places p ON p.id = b.place_id JOIN notes n ON n.board_id = p.id
                            WHERE b.address = ?1 AND p.kind = ?2 AND b.away = ?3 AND b.away_at IS ?4 AND n.id = ?5)",
                        params![board, crate::vault::AWAY, ARCHIVE, was.away_at, b.id],
                        |r| r.get::<_, bool>(0),
                    )
                    .map_err(err)?,
                _ => false,
            };
            let prior = was.away.clone().filter(|a| a != TRASH && (b.archived || a != ARCHIVE) && (inside || was.left.is_none()));
            let with = if inside { Some(Was { archived_at: at, with: was.left.clone(), ..Default::default() }.written()?) } else { None };
            conn.execute("UPDATE notes SET archived = ?2, archived_at = ?3 WHERE id = ?1", params![b.id, b.archived as i64, at]).map_err(err)?;
            conn.execute(
                "UPDATE things SET away = ?2, away_at = ?3, away_with = ?4 WHERE note_id = ?1 AND place_id IS NULL",
                params![b.id, prior, prior.as_ref().and(was.away_at), with],
            )
            .map_err(err)?;
        }
        Ok(())
    })
}

// ---- At each start ----

/// The marks made right again with what an older Dobo (1.5.x, which doesn't know this table) did
/// meanwhile (audit/draft4-data.md §5), at each start after the boards are tidied, and on a
/// backup made ready to restore:
/// - a note it deleted (or whose archive it emptied): its row goes (nothing hangs on it yet;
///   once notes have writing, the writing comes back in the Trash instead);
/// - a note it took out of its Archive: live again, its mark goes;
/// - a note it took out, then archived again (an archive time other than the one the Trash gave
///   it: `Was::archived_at`): in the Archive, its mark goes;
/// - a note that isn't inside the board it left with any more (`inside`): on its own, in the Trash
///   or the Archive;
/// - each note's name and space, as seen now.
///
/// A mark this version doesn't know (a newer Dobo's) is left as it is (audit D M2); a board's row
/// is vault.rs `repair_boards`'. A newer Dobo's mark a note had before it
/// went is given back. All or nothing. How many marks were made right.
pub fn repair(conn: &Connection) -> Result<usize> {
    all_or_nothing(conn, || {
        // ("Removing a note never removes its writing": pages.rs `repair` runs first, and gives a
        // page whose note is gone a new note in the Trash; what is left here holds nothing.)
        let nobodys = "note_id IS NOT NULL AND place_id IS NULL AND note_id NOT IN (SELECT id FROM notes)";
        crate::links::last_seen_of(conn, nobodys)?;
        let gone = conn.execute(&format!("DELETE FROM things WHERE {nobodys}"), []).map_err(err)?;
        // (The marks this version makes on notes: a newer Dobo's mark from before is given back.)
        let mine = format!("(away IN ('{TRASH}', '{GONE}') OR (away = '{ARCHIVE}' AND {} IS NOT NULL))", with_of("things"));
        let off = format!(
            "UPDATE things SET
                away = CASE WHEN {PRIOR_AWAY} NOT IN ('{TRASH}', '{ARCHIVE}', '{GONE}') THEN {PRIOR_AWAY} END,
                away_at = CASE WHEN {PRIOR_AWAY} NOT IN ('{TRASH}', '{ARCHIVE}', '{GONE}') THEN {PRIOR_AWAY_AT} END,
                away_with = NULL
             WHERE place_id IS NULL"
        );
        let live = conn.execute(&format!("{off} AND {mine} AND note_id IN (SELECT id FROM notes WHERE archived = 0)"), []).map_err(err)?
            + conn
                .execute("UPDATE things SET away = NULL, away_at = NULL WHERE place_id IS NULL AND away = ?1 AND note_id IN (SELECT id FROM notes WHERE archived = 0)", [ARCHIVE])
                .map_err(err)?;
        let archived = conn
            .execute(
                &format!(
                    "{off} AND {mine} AND EXISTS(SELECT 1 FROM notes n WHERE n.id = things.note_id AND n.archived != 0 AND n.archived_at IS NOT {})",
                    kept_at("things")
                ),
                [],
            )
            .map_err(err)?;
        // (Not inside the board it left with any more: in the Trash, or the Archive, on its own.
        // One dropped for good with a board that isn't any more is kept, in the Archive.)
        let alone = format!("NOT EXISTS(SELECT 1 FROM notes n WHERE n.id = things.note_id AND {})", inside("things", "n"));
        let out = conn
            .execute(
                &format!("UPDATE things SET away_with = json_remove(away_with, '$.with') WHERE place_id IS NULL AND away = '{TRASH}' AND {} IS NOT NULL AND {alone}", with_of("things")),
                [],
            )
            .map_err(err)?
            + conn.execute(&format!("{off} AND away IN ('{ARCHIVE}', '{GONE}') AND {mine} AND {alone}"), []).map_err(err)?;
        conn.execute(
            "UPDATE things SET last_name = (SELECT title FROM notes WHERE id = things.note_id), last_space = (SELECT space FROM notes WHERE id = things.note_id)
             WHERE place_id IS NULL AND note_id IN (SELECT id FROM notes)
               AND (last_name IS NOT (SELECT title FROM notes WHERE id = things.note_id) OR last_space IS NOT (SELECT space FROM notes WHERE id = things.note_id))",
            [],
        )
        .map_err(err)?;
        // (What an older Dobo left of a mark it took off: it counts only while `away` is set.)
        let left = conn.execute("UPDATE things SET away_with = NULL WHERE place_id IS NULL AND away IS NULL AND away_with IS NOT NULL", []).map_err(err)?;
        Ok(gone + live + archived + out + left)
    })
}

/// The notes that have been in the Trash 30 days on its clock (`at`): still archived, still
/// marked as this version marks them (the archive time it gave them). Not those inside a board:
/// they go with it (vault.rs `purge`).
fn due(conn: &Connection, at: i64) -> Result<Vec<i64>> {
    let mut st = conn
        .prepare(&format!(
            "SELECT n.id FROM things t JOIN notes n ON n.id = t.note_id
             WHERE t.place_id IS NULL AND t.away = ?1 AND t.away_at IS NOT NULL AND t.away_at + ?2 <= ?3
               AND n.archived != 0 AND n.archived_at IS {} AND NOT {}
             ORDER BY n.id",
            kept_at("t"),
            inside("t", "n")
        ))
        .map_err(err)?;
    st.query_map(params![TRASH, TRASH_DAYS * DAY, at], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<i64>>>().map_err(err)
}

/// What has been in the Trash 30 days on its clock (`at`), deleted for good with their lines,
/// pictures and pages (their rows on the walls go at the next start: wall.rs `prune`; their picture files
/// with the unused ones, at a start). All or nothing. The notes deleted.
///
/// With them, kinds and details taken out 30 days ago (kinds.rs `purge`): on this clock too, never
/// in a repair, which also runs on a backup being restored. (Those, and boards, aren't in the
/// answer: `more_gone`.) And boards, with the notes that left with them (vault.rs `purge`; those
/// dropped for good at a `start` only: while Dobo runs, an Undo may still want them).
fn purge(conn: &Connection, at: i64, start: bool) -> Result<Vec<i64>> {
    all_or_nothing(conn, || {
        let mut ids = due(conn, at)?;
        for &id in &ids {
            if let Some(t) = row(conn, "note_id = ?1", [id])? {
                crate::links::last_seen(conn, &t.address)?;
            }
            // (Its page goes with it, in this same transaction: never back as a new note.)
            crate::pages::drop_of_note(conn, id)?;
            db::delete_note(conn, id)?;
            conn.execute("DELETE FROM things WHERE note_id = ?1", [id]).map_err(err)?;
        }
        let (boards, notes) = crate::vault::purge(conn, at, start)?;
        ids.extend(notes);
        if crate::kinds::purge(conn, at)? > 0 || boards > 0 {
            MORE_GONE.store(true, std::sync::atomic::Ordering::SeqCst);
        }
        Ok(ids)
    })
}

static MORE_GONE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether a `purge` since the last time this was asked took more than notes (a board, a kind, a
/// detail): the board then reads everything again (reminders.rs).
pub fn more_gone() -> bool {
    MORE_GONE.swap(false, std::sync::atomic::Ordering::SeqCst)
}

/// At each start (after `repair`, before unused pictures are cleaned up, so their files go at the
/// same start): the Trash's clock moved on, then the notes 30 days in the Trash on it deleted
/// for good (`purge`). None right after a choice on the recovery screen (`purge` false): nothing
/// vanishes at that start. The notes deleted.
pub fn at_start(conn: &Connection, l: Look, purge_due: bool) -> Result<Vec<i64>> {
    let at = clock_now(conn, l)?;
    if !purge_due {
        return Ok(vec![]);
    }
    purge(conn, at, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{Note, create_note, get_note, timed_items, update_note};

    fn temp_db() -> Connection {
        let dir = std::env::temp_dir().join(format!("dobo-things-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        db::open(&dir.join("t.sqlite")).unwrap()
    }

    fn cols(c: &Connection, table: &str) -> Vec<String> {
        c.prepare(&format!("SELECT name FROM pragma_table_info('{table}')")).unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
    }

    fn away(c: &Connection, id: i64) -> Option<String> {
        of_note(c, id).unwrap().and_then(|t| t.away)
    }

    #[test]
    fn the_table_is_as_the_vault_needs_it_and_adds_nothing_to_todays() {
        let c = temp_db();
        assert_eq!(cols(&c, "things"), ["address", "note_id", "place_id", "waiting", "away", "away_at", "away_with", "last_name", "last_space"]);
        // (Today's tables keep their own columns only, but for a note's card colour (`ground`, see
        // the module's head): nothing of the vault's there.)
        assert_eq!(
            cols(&c, "notes"),
            ["id", "title", "space", "palette", "color", "sort", "archived", "created_at", "wide", "folded", "paper", "archived_at", "done_last", "board_id", "ground"]
        );
        assert!(!cols(&c, "items").iter().any(|k| k.contains("away") || k == "address"));
        assert!(!cols(&c, "places").iter().any(|k| k.contains("away") || k == "address"));
        // At most one row per note; several with none.
        let n = create_note(&c, "A", "work", "soft", "Butter").unwrap();
        trash(&c, &[n.id], None, lk(1_000)).unwrap();
        let first = of_note(&c, n.id).unwrap().unwrap();
        assert_eq!(first.address.len(), 32);
        assert!(first.address.chars().all(|ch| ch.is_ascii_hexdigit()));
        assert!(c.execute("INSERT INTO things (address, note_id) VALUES ('x', ?1)", [n.id]).is_err());
        c.execute("INSERT INTO things (address) VALUES ('y'), ('z')", []).unwrap();
        // The address lasts: out and back in, the same.
        untrash(&c, &[Back { id: n.id, archived: false, archived_at: None }]).unwrap();
        trash(&c, &[n.id], None, lk(2_000)).unwrap();
        assert_eq!(of_note(&c, n.id).unwrap().unwrap().address, first.address);
    }

    #[test]
    fn a_deleted_note_waits_in_the_trash_quiet_and_comes_back_as_it_was() {
        let c = temp_db();
        let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
        let task = db::create_item(&c, db::NewItem { note_id: n.id, kind: "task", text: "Book", due_at: Some(db::now_ms() + 3_600_000), parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
        assert!(timed_items(&c).unwrap().iter().any(|i| i.id == task.id));
        let (quiet, at) = trash(&c, &[n.id], None, lk(5_000)).unwrap();
        assert_eq!(quiet, [task.id]);
        let t = get_note(&c, n.id).unwrap();
        assert!(t.archived);
        assert_eq!(t.archived_at, Some(at));
        assert_eq!(away(&c, n.id).as_deref(), Some(TRASH));
        assert_eq!(of_note(&c, n.id).unwrap().unwrap().away_at, Some(at));
        assert_eq!(of_note(&c, n.id).unwrap().unwrap().last_name, "Trip");
        assert!(!timed_items(&c).unwrap().iter().any(|i| i.id == task.id), "quiet in the Trash");
        // Put back: on its board, live, its reminder on again.
        untrash(&c, &[Back { id: n.id, archived: false, archived_at: Some(42) }]).unwrap();
        let b = get_note(&c, n.id).unwrap();
        assert!(!b.archived);
        assert_eq!(b.archived_at, None);
        assert_eq!(away(&c, n.id), None);
        assert!(timed_items(&c).unwrap().iter().any(|i| i.id == task.id));
        // Deleted from the Archive, then Undo: in the Archive again, with its own time.
        let a = update_note(&c, &Note { archived: true, archived_at: Some(777), ..get_note(&c, n.id).unwrap() }).unwrap();
        assert_eq!(a.archived_at, Some(777));
        trash(&c, &[n.id], None, lk(9_000)).unwrap();
        untrash(&c, &[Back { id: n.id, archived: true, archived_at: Some(777) }]).unwrap();
        let back = get_note(&c, n.id).unwrap();
        assert!(back.archived);
        assert_eq!(back.archived_at, Some(777));
        assert_eq!(away(&c, n.id), None);
        // Not in the Trash: nothing changes.
        untrash(&c, &[Back { id: n.id, archived: false, archived_at: None }]).unwrap();
        assert!(get_note(&c, n.id).unwrap().archived);
    }

    #[test]
    fn a_note_keeps_its_real_archive_time_and_where_it_came_from() {
        let c = temp_db();
        // (The Trash's clock days behind the PC's date: Dobo was closed a week.)
        tick(&c, lk(1_000));
        let t = 1_000 + 30 * DAY;
        let (live, filed) = (create_note(&c, "Live", "work", "soft", "Butter").unwrap(), create_note(&c, "Filed", "work", "soft", "Butter").unwrap());
        update_note(&c, &Note { archived: true, archived_at: Some(500), ..filed.clone() }).unwrap();
        let (_, at) = trash(&c, &[live.id, filed.id], None, Look { now: t, run: 2, mono: 0 }).unwrap();
        assert!(at < t);
        // What an older Dobo shows: the PC's real time, or the time it had in the Archive (audit D L2).
        assert_eq!(get_note(&c, live.id).unwrap().archived_at, Some(t));
        assert_eq!(get_note(&c, filed.id).unwrap().archived_at, Some(500));
        let was = |id| serde_json::from_str::<Was>(&of_note(&c, id).unwrap().unwrap().away_with.unwrap()).unwrap();
        assert_eq!(was(live.id), Was { archived: false, archived_at: Some(t), away: None, away_at: None, ..Default::default() });
        assert_eq!(was(filed.id), Was { archived: true, archived_at: Some(500), away: None, away_at: None, ..Default::default() });
        // In the Trash already: left as it is (where it came from is never lost).
        trash(&c, &[filed.id], Some(at + 9), lk(t + 9)).unwrap();
        assert_eq!(of_note(&c, filed.id).unwrap().unwrap().away_at, Some(at));
        // Nothing to make right at a start; 30 days on its clock and it goes.
        assert_eq!(repair(&c).unwrap(), 0);
        assert_eq!(due(&c, at + 30 * DAY).unwrap(), [live.id, filed.id]);
        // Put back of the one from the Archive: in the Archive again, with its time.
        untrash(&c, &[Back { id: filed.id, archived: true, archived_at: Some(500) }]).unwrap();
        let f = get_note(&c, filed.id).unwrap();
        assert!(f.archived && f.archived_at == Some(500));
        assert_eq!(of_note(&c, filed.id).unwrap().unwrap().away_with, None);
    }

    #[test]
    fn a_newer_dobos_mark_is_never_wiped() {
        // Audit D L1: deleted, then Undo; deleted, then an older Dobo took it out (repair).
        let c = temp_db();
        let n = create_note(&c, "Old", "work", "soft", "Butter").unwrap();
        update_note(&c, &Note { archived: true, archived_at: Some(70), ..n.clone() }).unwrap();
        c.execute("INSERT INTO things (address, note_id, away, away_at) VALUES ('nw', ?1, 'archive', 1)", [n.id]).unwrap();
        let p = create_note(&c, "Pinned", "work", "soft", "Butter").unwrap();
        c.execute("INSERT INTO things (address, note_id, away, away_at) VALUES ('pn', ?1, 'pinned', 2)", [p.id]).unwrap();
        trash(&c, &[n.id, p.id], None, lk(9_000)).unwrap();
        untrash(&c, &[Back { id: n.id, archived: true, archived_at: Some(70) }, Back { id: p.id, archived: false, archived_at: None }]).unwrap();
        let m = |id| of_note(&c, id).unwrap().map(|t| (t.away, t.away_at)).unwrap();
        assert_eq!(m(n.id), (Some(ARCHIVE.into()), Some(1)));
        assert_eq!(m(p.id), (Some("pinned".into()), Some(2)));
        // (Put back on its board: the Archive's mark means nothing on a live note.)
        trash(&c, &[n.id], None, lk(9_500)).unwrap();
        untrash(&c, &[Back { id: n.id, archived: false, archived_at: None }]).unwrap();
        assert_eq!(m(n.id), (None, None));
        // An older Dobo took it out of its Archive, or took it out and archived it again.
        trash(&c, &[p.id], None, lk(10_000)).unwrap();
        c.execute("UPDATE notes SET archived = 0, archived_at = NULL WHERE id = ?1", [p.id]).unwrap();
        assert_eq!(repair(&c).unwrap(), 1);
        assert_eq!(m(p.id), (Some("pinned".into()), Some(2)));
        trash(&c, &[p.id], None, lk(11_000)).unwrap();
        c.execute("UPDATE notes SET archived_at = 12_000 WHERE id = ?1", [p.id]).unwrap();
        assert_eq!(repair(&c).unwrap(), 1);
        assert_eq!(m(p.id), (Some("pinned".into()), Some(2)));
        // A value that isn't JSON in `away_with` never stops the repair.
        c.execute("UPDATE things SET away = 'trash', away_with = 'not json' WHERE note_id = ?1", [p.id]).unwrap();
        assert!(repair(&c).is_ok());
    }

    /// A kind or a detail taken out, the clock then not readable: it keeps its 30 days, as a note
    /// in the Trash does, also when nothing else is there.
    #[test]
    fn an_unreadable_clock_gives_a_kind_taken_out_no_days_for_nothing() {
        let t = 1_800_000_000_000;
        // (The clock lags the PC's date by 12 days: holidays.)
        let taken = t - 12 * DAY;
        for table in ["kinds", "fields"] {
            let c = temp_db();
            if table == "kinds" {
                c.execute("INSERT INTO kinds (id, name, gone_at) VALUES ('k', 'Book', ?1)", [taken]).unwrap();
            } else {
                c.execute("INSERT INTO kinds (id, name) VALUES ('k', 'Book')", []).unwrap();
                c.execute("INSERT INTO fields (id, kind, name, type, gone_at) VALUES ('f', 'k', 'Author', 'text', ?1)", [taken]).unwrap();
            }
            db::set_setting(&c, CLOCK, &serde_json::json!("not a clock")).unwrap();
            let there = |c: &Connection| c.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get::<_, i64>(0)).unwrap();
            assert_eq!(clock_now(&c, Look { now: t, run: 1, mono: 0 }).unwrap(), taken, "{table}");
            at_start(&c, Look { now: t + 29 * DAY, run: 1, mono: 29 * DAY }, true).unwrap();
            assert_eq!(there(&c), 1, "{table}: 29 days");
            at_start(&c, Look { now: t + 30 * DAY, run: 1, mono: 30 * DAY }, true).unwrap();
            assert_eq!(there(&c), 0, "{table}: 30 days");
            // With a note put in the Trash later: the latest of them.
            let c = temp_db();
            let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
            c.execute("INSERT INTO kinds (id, name, gone_at) VALUES ('k', 'Book', ?1)", [taken]).unwrap();
            trash(&c, &[n.id], Some(taken + DAY), lk(1_000)).unwrap();
            db::set_setting(&c, CLOCK, &serde_json::json!("not a clock")).unwrap();
            assert_eq!(clock_now(&c, Look { now: t, run: 1, mono: 0 }).unwrap(), taken + DAY);
        }
    }

    #[test]
    fn inside_a_transaction_of_the_callers_too() {
        // Audit D H1: a second BEGIN failed; a savepoint nests.
        let c = temp_db();
        let n = create_note(&c, "Trip", "work", "soft", "Butter").unwrap();
        let tx = c.unchecked_transaction().unwrap();
        trash(&c, &[n.id], None, lk(1_000)).unwrap();
        untrash(&c, &[Back { id: n.id, archived: false, archived_at: None }]).unwrap();
        repair(&c).unwrap();
        at_start(&c, lk(2_000), true).unwrap();
        tx.commit().unwrap();
        assert!(!get_note(&c, n.id).unwrap().archived);
        // And taken back whole when the caller's transaction is.
        let tx = c.unchecked_transaction().unwrap();
        trash(&c, &[n.id], None, lk(3_000)).unwrap();
        drop(tx);
        assert!(!get_note(&c, n.id).unwrap().archived);
        assert_eq!(away(&c, n.id), None);
    }

    #[test]
    fn the_inbox_and_notes_that_arent_there_never_go_to_the_trash() {
        let c = temp_db();
        let inbox = create_note(&c, "Inbox", "work", "soft", "Butter").unwrap();
        let (quiet, _) = trash(&c, &[inbox.id, 9_999], None, lk(1_000)).unwrap();
        assert!(quiet.is_empty());
        assert!(!get_note(&c, inbox.id).unwrap().archived);
        assert!(list(&c).unwrap().is_empty());
    }

    #[test]
    fn while_dobo_runs_the_clock_counts_only_the_time_really_gone_by() {
        let l = |now, mono| Look { now, run: 7, mono };
        let c = Clock::advanced(None, l(1_000, 0));
        assert_eq!(c.at, 1_000);
        // A minute, then a night asleep (Rust's Instant counts it on Windows): as they went.
        let c = Clock::advanced(Some(c), l(61_000, 60_000));
        assert_eq!(c.at, 61_000);
        let c = Clock::advanced(Some(c), l(61_000 + 9 * 3_600_000, 60_000 + 9 * 3_600_000));
        assert_eq!(c.at, 61_000 + 9 * 3_600_000);
        // The date a year ahead, then put right, then three hours back: only the minutes gone by.
        let c2 = Clock::advanced(Some(c), l(c.seen + 365 * DAY, c.mono + 60_000));
        assert_eq!(c2.at, c.at + 60_000);
        let c3 = Clock::advanced(Some(c2), l(c.seen + 120_000, c.mono + 120_000));
        let c4 = Clock::advanced(Some(c3), l(c3.seen - 3 * 3_600_000, c.mono + 180_000));
        assert_eq!(c4.at, c.at + 180_000);
        // (Never back, whatever the readings.)
        assert_eq!(Clock::advanced(Some(c4), l(0, 0)).at, c4.at);
    }

    #[test]
    fn the_stretch_dobo_was_closed_counts_at_the_next_start_a_day_at_most() {
        // (Dates after `NO_EARLIER`: earlier ones are a date set wrong.)
        let t = 1_800_000_000_000;
        let c = Clock::advanced(None, Look { now: t, run: 1, mono: 0 });
        let c = Clock::advanced(Some(c), Look { now: t + 3_600_000, run: 1, mono: 3_600_000 });
        // Closed ten hours: nothing yet at the start (it is only sure once this run is over)...
        let s = t + 3_600_000 + 10 * 3_600_000;
        let c = Clock::advanced(Some(c), Look { now: s, run: 2, mono: 0 });
        assert_eq!(c.at, t + 3_600_000);
        // ...then at the start after it: the ten hours, and the run's own hour.
        let c = Clock::advanced(Some(c), Look { now: s + 3_600_000, run: 2, mono: 3_600_000 });
        let c = Clock::advanced(Some(c), Look { now: s + 5 * 3_600_000, run: 3, mono: 0 });
        assert_eq!(c.at, t + 3_600_000 + 11 * 3_600_000);
        // Closed a week: a day.
        let c = Clock::advanced(Some(c), Look { now: c.seen + 7 * DAY, run: 4, mono: 0 });
        let c = Clock::advanced(Some(c), Look { now: c.seen, run: 5, mono: 0 });
        assert_eq!(c.at, t + 3_600_000 + 11 * 3_600_000 + 4 * 3_600_000 + DAY);
        // Started in 2001, put right a minute in: the real stretch, read from the date put right.
        let before = c;
        let c = Clock::advanced(Some(c), Look { now: 978_307_200_000, run: 6, mono: 0 });
        let c = Clock::advanced(Some(c), Look { now: before.seen + 8 * 3_600_000 + 60_000, run: 6, mono: 60_000 });
        let c = Clock::advanced(Some(c), Look { now: c.seen, run: 7, mono: 0 });
        assert_eq!(c.at, before.at + 8 * 3_600_000 + 60_000);
        // A clock kept by an earlier build carries on from its time.
        let old: Clock = serde_json::from_value(serde_json::json!({ "at": 5, "seen": 9 })).unwrap();
        assert_eq!(Clock::advanced(Some(old), Look { now: 9 + DAY, run: 3, mono: 0 }).at, 5);
    }

    #[test]
    fn the_clock_kept_once_a_minute_while_dobo_runs() {
        let c = temp_db();
        let l = |now, mono| Look { now, run: 1, mono };
        tick(&c, l(1_000, 0));
        assert_eq!(read_clock(&c).map(|k| (k.at, k.seen)), Some((1_000, 1_000)));
        tick(&c, l(30_000, 29_000));
        assert_eq!(read_clock(&c).unwrap().seen, 1_000, "not written every 5 seconds");
        tick(&c, l(61_000, 60_000));
        assert_eq!(read_clock(&c).map(|k| (k.at, k.seen)), Some((61_000, 61_000)));
        // (The PC's date jumping: seen at once, the Trash's time moved by the seconds gone by.)
        tick(&c, l(50_000, 61_000));
        assert_eq!(read_clock(&c).map(|k| (k.at, k.seen)), Some((62_000, 50_000)));
        // (A setting that can't be read starts again from now.)
        db::set_setting(&c, CLOCK, &serde_json::json!("nonsense")).unwrap();
        tick(&c, l(70_000, 62_000));
        assert_eq!(read_clock(&c).map(|k| (k.at, k.seen)), Some((70_000, 70_000)));
    }

    /// One look the tests make: one run, the PC's date and the time gone by agreeing.
    fn lk(now: i64) -> Look {
        Look { now, run: 1, mono: now }
    }

    /// Days of Dobo open: the clock looked at every hour, as the reminders' clock does.
    fn days_open(c: &Connection, from: i64, days: i64) -> i64 {
        let mut now = from;
        for _ in 0..days * 24 {
            now += 3_600_000;
            tick(c, lk(now));
        }
        now
    }

    #[test]
    fn after_30_days_in_the_trash_a_note_goes_for_good_and_not_before() {
        let c = temp_db();
        let t0 = 1_700_000_000_000;
        tick(&c, lk(t0));
        let gone = create_note(&c, "Gone", "work", "soft", "Butter").unwrap();
        let item = db::create_item(&c, db::NewItem { note_id: gone.id, kind: "task", text: "x", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
        db::add_picture(&c, gone.id, None, "C:/p.png").unwrap();
        let kept = create_note(&c, "Kept", "work", "soft", "Butter").unwrap();
        let archived = create_note(&c, "Archived", "work", "soft", "Butter").unwrap();
        update_note(&c, &Note { archived: true, ..archived.clone() }).unwrap();
        trash(&c, &[gone.id], None, lk(t0)).unwrap();
        let now = days_open(&c, t0, 29);
        assert!(at_start(&c, lk(now), true).unwrap().is_empty(), "29 days: still there");
        let now = now + DAY;
        trash(&c, &[kept.id], None, lk(now)).unwrap();
        // After a recovery choice: nothing goes at that start.
        assert!(at_start(&c, lk(now), false).unwrap().is_empty());
        assert_eq!(at_start(&c, lk(now), true).unwrap(), [gone.id]);
        assert!(get_note(&c, gone.id).is_err());
        assert!(db::get_item(&c, item.id).is_err(), "its lines with it");
        assert_eq!(db::picture_count(&c).unwrap(), 0, "its pictures with it");
        assert!(of_note(&c, gone.id).unwrap().is_none());
        // The one put in today, and the archived one, stay.
        assert!(get_note(&c, kept.id).is_ok());
        assert!(get_note(&c, archived.id).unwrap().archived);
    }

    #[test]
    fn when_the_day_turns_while_dobo_runs_what_is_30_days_old_goes() {
        let c = temp_db();
        // (Noon, local: the hour's looks cross one midnight a day.)
        let t0 = crate::clock::today_at(1_700_000_000_000, "12:00").unwrap();
        tick(&c, lk(t0));
        let n = create_note(&c, "Old", "work", "soft", "Butter").unwrap();
        trash(&c, &[n.id], None, lk(t0)).unwrap();
        let mut now = t0;
        let mut gone = vec![];
        while gone.is_empty() && now < t0 + 40 * DAY {
            now += 3_600_000;
            gone = tick(&c, lk(now));
        }
        assert_eq!(gone, [n.id]);
        assert!(get_note(&c, n.id).is_err());
        // At the first midnight after its 30 days, never before them.
        assert!(now >= t0 + 30 * DAY && now <= t0 + 31 * DAY, "{}", (now - t0) as f64 / DAY as f64);
        assert_ne!(crate::clock::local_date(now - 3_600_000), crate::clock::local_date(now));
    }

    /// One run of Dobo on a PC: started at `real` (the real time), its date `off` from it until
    /// Windows puts it right a minute in, open `hours` (its looks every 15 minutes). When it
    /// closes, in real time, and what went from the Trash.
    fn run(c: &Connection, id: i64, real: i64, off: i64, hours: i64, sleep_counted: bool) -> (i64, Vec<i64>) {
        let mut gone = at_start(c, Look { now: real + off, run: id, mono: 0 }, true).unwrap();
        let mut gone_by = 0;
        while gone_by < hours * 3_600_000 {
            gone_by += 900_000;
            // (Asleep an hour mid-run: the time gone by counts it, or stands still meanwhile.)
            let mono = if sleep_counted { gone_by } else { gone_by - (gone_by - hours * 1_800_000).clamp(0, 3_600_000) };
            let wall = real + gone_by + if gone_by < 60_000 { off } else { 0 };
            gone.extend(tick(c, Look { now: wall, run: id, mono }));
        }
        (real + gone_by, gone)
    }

    /// 40 days of a PC started each morning (8 a.m. real time), open nine hours, its date at the
    /// start as `off` says. When the note put in the Trash on day 0 went, in days.
    fn gone_after(off: impl Fn(i64) -> i64, sleep_counted: bool) -> f64 {
        let c = temp_db();
        let t0 = 1_800_000_000_000;
        at_start(&c, Look { now: t0, run: 1_000, mono: 0 }, true).unwrap();
        let n = create_note(&c, "Kept", "work", "soft", "Butter").unwrap();
        trash(&c, &[n.id], None, Look { now: t0, run: 1_000, mono: 0 }).unwrap();
        for d in 0..40 {
            let real = t0 + d * DAY + 8 * 3_600_000;
            let (_, gone) = run(&c, d + 1, real, off(d), 9, sleep_counted);
            if gone.contains(&n.id) {
                return (real - t0) as f64 / DAY as f64;
            }
        }
        f64::INFINITY
    }

    #[test]
    fn a_flat_battery_a_bios_on_local_time_or_sleep_never_empty_the_trash_early() {
        // Audit D M1: started each day in 2001 (a flat clock battery), Windows putting the date
        // right a minute in: the real days, never a day per start.
        let flat = gone_after(|d| 978_307_200_000 - (1_800_000_000_000 + d * DAY), true);
        // A PC that also starts another system, its BIOS clock on local time: three hours ahead,
        // or behind, at each start.
        let ahead = gone_after(|_| 3 * 3_600_000, true);
        let behind = gone_after(|_| -3 * 3_600_000, true);
        let right = gone_after(|_| 0, true);
        // Asleep an hour each day, uncounted by the time gone by (should Windows' Instant not
        // count it): the run's start read later, so the hour counts with the stretch before it.
        let asleep = gone_after(|_| 0, false);
        for (what, days) in [("flat battery", flat), ("ahead", ahead), ("behind", behind), ("right", right), ("asleep", asleep)] {
            assert!((30.0..=32.0).contains(&days), "{what}: gone after {days} days");
        }
        // Audit D's own case: 40 short starts in 2001, each set right 20 minutes in. Before the
        // fix a day was counted at each: gone after 30 starts, 10 real hours.
        let c = temp_db();
        let real0 = 1_800_000_000_000i64;
        tick(&c, Look { now: real0, run: 1, mono: 0 });
        let n = create_note(&c, "Kept", "work", "soft", "Butter").unwrap();
        trash(&c, &[n.id], None, Look { now: real0, run: 1, mono: 0 }).unwrap();
        let mut real = real0;
        for boot in 0..40 {
            real += 20 * 60_000;
            let run = boot + 2;
            assert!(at_start(&c, Look { now: 978_307_200_000 + boot * 60_000, run, mono: 0 }, true).unwrap().is_empty(), "gone after {boot} starts");
            tick(&c, Look { now: real, run, mono: 20 * 60_000 });
        }
        assert!(get_note(&c, n.id).is_ok());
    }

    #[test]
    fn a_pc_date_set_wrong_never_empties_the_trash_at_once() {
        let c = temp_db();
        let t0 = 1_800_000_000_000; // (after `NO_EARLIER`)
        tick(&c, lk(t0));
        let notes: Vec<i64> = (0..5).map(|k| create_note(&c, &format!("N{k}"), "work", "soft", "Butter").unwrap().id).collect();
        // Put in on five days in a row, then 25 days open: the first one is due in an hour.
        let mut now = t0;
        for &id in &notes {
            trash(&c, &[id], None, lk(now)).unwrap();
            now = days_open(&c, now, 1);
        }
        now = days_open(&c, now, 24);
        for _ in 0..23 {
            now += 3_600_000;
            tick(&c, lk(now));
        }
        assert!(at_start(&c, lk(now), true).unwrap().is_empty());
        // Started with the date five years ahead: nothing more than was due at once...
        let wrong = now + 5 * 365 * DAY;
        assert!(at_start(&c, Look { now: wrong, run: 2, mono: 0 }, true).unwrap().is_empty());
        // ...and a day's worth at most at the start after it (the one due within the day).
        assert_eq!(at_start(&c, Look { now: wrong + 60_000, run: 3, mono: 0 }, true).unwrap(), [notes[0]]);
        // Back to 2001 (a flat battery), and starts there: nothing.
        let flat = 978_307_200_000;
        assert!(at_start(&c, Look { now: flat, run: 4, mono: 0 }, true).unwrap().is_empty());
        assert!(at_start(&c, Look { now: flat + 60_000, run: 5, mono: 0 }, true).unwrap().is_empty());
        // A note put in then is counted on the Trash's clock, never on the wrong date; its own
        // archive time is the PC's, as an older Dobo shows it.
        let late = create_note(&c, "Late", "work", "soft", "Butter").unwrap();
        trash(&c, &[late.id], None, Look { now: flat + 90_000, run: 5, mono: 30_000 }).unwrap();
        let t = of_note(&c, late.id).unwrap().unwrap().away_at.unwrap();
        assert!(t > now, "on the Trash's clock, not in 2001");
        assert_eq!(get_note(&c, late.id).unwrap().archived_at, Some(flat + 90_000));
        assert!(notes[1..].iter().all(|id| get_note(&c, *id).is_ok()));
    }

    #[test]
    fn what_an_older_dobo_did_meanwhile_is_made_right_at_the_start() {
        let c = temp_db();
        let mk = |t: &str| create_note(&c, t, "work", "soft", "Butter").unwrap();
        let (restored, deleted, again, still, renamed) = (mk("Restored"), mk("Deleted"), mk("Again"), mk("Still"), mk("Renamed"));
        trash(&c, &[restored.id, deleted.id, again.id, still.id, renamed.id], None, lk(10_000)).unwrap();
        // 1.5.1, which shows them in its Archive: Restore (its own update, its own columns).
        let older = |c: &Connection, n: Note| {
            c.execute("UPDATE notes SET title = ?2, archived = ?3, archived_at = ?4 WHERE id = ?1", params![n.id, n.title, n.archived as i64, n.archived_at]).unwrap();
        };
        older(&c, Note { archived: false, archived_at: None, ..get_note(&c, restored.id).unwrap() });
        // Delete (or its "Empty archive").
        c.execute("DELETE FROM notes WHERE id = ?1", [deleted.id]).unwrap();
        // Restore, then archive again: a new archive time.
        older(&c, Note { archived: true, archived_at: Some(99_000), ..get_note(&c, again.id).unwrap() });
        // Its Undo of a Restore: as it was (the same time).
        older(&c, Note { archived: false, archived_at: None, ..get_note(&c, still.id).unwrap() });
        older(&c, Note { archived: true, archived_at: Some(10_000), ..get_note(&c, still.id).unwrap() });
        // Renamed while out, put back in the Trash by its Undo.
        older(&c, Note { title: "New name".into(), ..get_note(&c, renamed.id).unwrap() });
        // A newer Dobo's mark and a board's rows, one naming its own note (a board with writing,
        // draft4 §1), live or archived here: left alone (audit D M2).
        c.execute("INSERT INTO things (address, place_id, away, away_at) VALUES ('b0ard', 5, 'trash', 1)", []).unwrap();
        let (home, home2) = (mk("Board's own"), mk("Board's own 2"));
        c.execute("INSERT INTO things (address, note_id, place_id, away, away_at) VALUES ('b0ard2', ?1, 6, 'trash', 1)", [home.id]).unwrap();
        update_note(&c, &Note { archived: true, archived_at: Some(5), ..get_note(&c, home2.id).unwrap() }).unwrap();
        c.execute("INSERT INTO things (address, note_id, place_id, away, away_at, last_name) VALUES ('b0ard3', ?1, 7, 'trash', 1, 'As it was')", [home2.id]).unwrap();
        let other = mk("Other");
        c.execute("INSERT INTO things (address, note_id, away) VALUES ('n3wer', ?1, 'pinned')", [other.id]).unwrap();
        assert_eq!(repair(&c).unwrap(), 3);
        for (a, name) in [("b0ard2", "Board's own"), ("b0ard3", "As it was")] {
            let t = list(&c).unwrap().into_iter().find(|t| t.address == a).unwrap();
            assert_eq!((t.away.as_deref(), t.away_at, t.last_name.as_str()), (Some(TRASH), Some(1), if a == "b0ard2" { "" } else { name }), "{a}");
        }
        assert_eq!(away(&c, restored.id), None, "live again");
        assert!(!get_note(&c, restored.id).unwrap().archived);
        assert!(of_note(&c, deleted.id).unwrap().is_none(), "its row goes with it");
        assert_eq!(away(&c, again.id), None, "in the Archive");
        assert!(get_note(&c, again.id).unwrap().archived);
        assert_eq!(away(&c, still.id).as_deref(), Some(TRASH));
        assert_eq!(away(&c, renamed.id).as_deref(), Some(TRASH));
        assert_eq!(of_note(&c, renamed.id).unwrap().unwrap().last_name, "New name");
        assert_eq!(away(&c, other.id).as_deref(), Some("pinned"));
        assert!(list(&c).unwrap().iter().any(|t| t.address == "b0ard" && t.away.as_deref() == Some(TRASH)));
        // Once right, nothing more to do; an archived note that was re-archived is never purged.
        assert_eq!(repair(&c).unwrap(), 0);
        assert!(due(&c, i64::MAX / 2).unwrap().iter().all(|id| [still.id, renamed.id].contains(id)));
    }

    // ---- Trial: going back to 1.5.1 damages nothing (audit/final-plan.md, trial 3) ----
    // Run by hand, in three steps, on a made-up notes file in a temp folder (DOBO_TRIAL_DIR):
    // `trial_back_make` here, then 1.5.1's own code (98bacc0) opens and changes it
    // (design/trash/T/trial151.rs, its steps in design/trash/T-log.md), then `trial_back_check`
    // here again. cargo test trial_back_make -- --ignored, and so on.

    fn trial_dir() -> std::path::PathBuf {
        std::path::PathBuf::from(std::env::var("DOBO_TRIAL_DIR").expect("DOBO_TRIAL_DIR"))
    }

    #[test]
    #[ignore]
    fn trial_back_make() {
        let dir = trial_dir();
        std::fs::create_dir_all(&dir).unwrap();
        let c = db::open(&dir.join(crate::paths::DB_FILE)).unwrap();
        let site = crate::places::create(&c, "work", "board", None, "Site", None).unwrap();
        let mk = |t: &str, board: Option<i64>| {
            let n = db::create_note_on(&c, t, "work", "soft", "Butter", board).unwrap();
            for k in 0..2 {
                db::create_item(&c, db::NewItem { note_id: n.id, kind: "task", text: &format!("{t} {k}"), due_at: Some(db::now_ms() + 3_600_000), parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
            }
            db::add_picture(&c, n.id, None, "C:/nowhere/p.png").unwrap();
            n
        };
        mk("Inbox", None);
        mk("Live", Some(site.id));
        let archived = mk("Archived", None);
        update_note(&c, &Note { archived: true, ..archived }).unwrap();
        let t: Vec<i64> = ["T restore", "T delete", "T rearchive", "T keep", "T rename", "T undo"].iter().map(|t| mk(t, Some(site.id)).id).collect();
        trash(&c, &t, None, Look::at(db::now_ms() - 5_000)).unwrap();
        // Its board's wall, with the notes' rows.
        let rows: Vec<crate::wall::WallPatch> = t.iter().map(|id| serde_json::from_value(serde_json::json!({ "board": site.id.to_string(), "kind": "note", "note_id": id, "spot": { "x": 10, "y": 10, "w": 260, "h": 0, "rotation": 0 } })).unwrap()).collect();
        crate::wall::write(&c, &rows, &[]).unwrap();
        db::set_setting(&c, crate::backup::OPENED_BY, &serde_json::json!(env!("CARGO_PKG_VERSION"))).unwrap();
        assert_eq!(list(&c).unwrap().len(), 6);
    }

    #[test]
    #[ignore]
    fn trial_back_check() {
        let dir = trial_dir();
        // The real start: a backup first (1.5.1 opened them last), then the notes opened and
        // made right, then the Trash's 30 days.
        let crate::recovery::Look::Open(c) = crate::recovery::first_look(&dir, db::now_ms()) else { panic!("the notes open") };
        at_start(&c, Look::at(db::now_ms()), true).unwrap();
        let ok: String = c.query_row("PRAGMA integrity_check", [], |r| r.get(0)).unwrap();
        assert_eq!(ok, "ok");
        let all = db::load_all(&c).unwrap();
        let by = |t: &str| all.notes.iter().find(|n| n.title == t).cloned();
        let mark = |t: &str| by(t).and_then(|n| of_note(&c, n.id).unwrap()).and_then(|x| x.away);
        // Taken out there: live, on its board, with its lines.
        let r = by("T restore").unwrap();
        assert!(!r.archived && r.board_id.is_some());
        assert_eq!(mark("T restore"), None);
        assert_eq!(all.items.iter().filter(|i| i.note_id == r.id).count(), 2);
        // Deleted there: gone, and its row.
        assert!(by("T delete").is_none());
        assert!(list(&c).unwrap().iter().all(|t| t.last_name != "T delete"));
        // Taken out and archived again there: in the Archive.
        assert!(by("T rearchive").unwrap().archived);
        assert_eq!(mark("T rearchive"), None);
        // Left alone, renamed in between, or deleted there and its Undo: still in the Trash.
        for t in ["T keep", "Renamed there", "T undo"] {
            assert_eq!(mark(t).as_deref(), Some(TRASH), "{t}");
            assert_eq!(all.items.iter().filter(|i| i.note_id == by(t).unwrap().id).count(), 2, "{t}");
        }
        assert_eq!(list(&c).unwrap().iter().find(|t| t.last_name == "Renamed there").map(|t| t.away.clone()), Some(Some(TRASH.into())));
        // Archived there: in the Archive; the one archived before, too.
        assert!(by("Live").unwrap().archived);
        assert!(by("Archived").unwrap().archived);
        // The walls and boards as they were.
        assert_eq!(all.places.len(), 1);
        assert!(all.wall_items.iter().filter(|w| w.kind == "note").count() >= 4);
        // A backup, as 1.5.1 opened the notes last.
        let backups: Vec<String> = std::fs::read_dir(dir.join("backups")).unwrap().flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
        assert!(backups.iter().any(|b| b.contains("before-update")), "{backups:?}");
        assert_eq!(db::get_setting(&c, crate::backup::OPENED_BY), Some(serde_json::json!(env!("CARGO_PKG_VERSION"))));
    }

    #[test]
    fn an_older_dobos_undo_of_a_delete_rewrites_only_its_own_columns() {
        let c = temp_db();
        let n = create_note(&c, "Kept", "work", "soft", "Butter").unwrap();
        trash(&c, &[n.id], None, lk(10_000)).unwrap();
        let all = db::load_all(&c).unwrap();
        // 1.5.1: delete, then Undo (`restore_rows`, its own columns).
        c.execute("DELETE FROM notes WHERE id = ?1", [n.id]).unwrap();
        db::restore_rows(&c, &all.notes, &all.items, &all.pictures).unwrap();
        assert_eq!(repair(&c).unwrap(), 0);
        assert_eq!(away(&c, n.id).as_deref(), Some(TRASH), "still in the Trash");
    }

    // ---- Audit G (the second data check) ----

    /// A flat-battery PC used `offline` hours each morning before its day online: no network, so
    /// Windows never puts the date right during those runs, which start and end in `wrong(real)`;
    /// online from 9 to 6, started in 2001 and put right a minute in. When the note put in the
    /// Trash on day 0 goes, in real days.
    fn offline_then_online(offline: i64, wrong: impl Fn(i64) -> i64) -> f64 {
        let c = temp_db();
        let t0 = 1_800_000_000_000i64;
        let mut run = 1_000;
        at_start(&c, Look { now: t0, run, mono: 0 }, true).unwrap();
        let n = create_note(&c, "Kept", "work", "soft", "Butter").unwrap();
        trash(&c, &[n.id], None, Look { now: t0, run, mono: 0 }).unwrap();
        for d in 0..40i64 {
            let day = t0 + d * DAY;
            let mut gone = vec![];
            for k in 0..offline {
                run += 1;
                let real = day + (6 + k) * 3_600_000;
                gone.extend(at_start(&c, Look { now: wrong(real), run, mono: 0 }, true).unwrap());
                for q in 1..=4 {
                    gone.extend(tick(&c, Look { now: wrong(real) + q * 900_000, run, mono: q * 900_000 }));
                }
            }
            run += 1;
            let real = day + 9 * 3_600_000;
            gone.extend(at_start(&c, Look { now: 978_307_200_000, run, mono: 0 }, true).unwrap());
            let mut by = 0;
            while by < 9 * 3_600_000 {
                by += 900_000;
                gone.extend(tick(&c, Look { now: real + by, run, mono: by }));
            }
            if gone.contains(&n.id) {
                return (day - t0) as f64 / DAY as f64;
            }
        }
        f64::INFINITY
    }

    #[test]
    fn runs_that_end_on_a_wrong_date_never_empty_the_trash_early() {
        // Audit G M1: a run that ended before Windows put its date right (offline in 2001) made
        // the next start read a 25-year stretch, a day: gone after 22 real days with one such run
        // a day. Now the stretch is read from the last date that could be right: the real days.
        let flat = |_| 978_307_200_000;
        let days_back = |real| real - 5 * DAY;
        for (what, days) in [
            ("none", offline_then_online(0, flat)),
            ("one in 2001", offline_then_online(1, flat)),
            ("two in 2001", offline_then_online(2, flat)),
            ("one five days back", offline_then_online(1, days_back)),
        ] {
            assert!((30.0..=32.0).contains(&days), "{what}: gone after {days} days");
        }
    }

    #[test]
    fn a_refused_commit_leaves_no_transaction_open() {
        // Audit G M2: on its own, RELEASE is the COMMIT. Refused (another program holding the
        // file), the connection stayed inside the transaction, and every later save was lost.
        for wal in [false, true] {
            let dir = std::env::temp_dir().join(format!("dobo-things-busy-{}", crate::db::test_tag()));
            std::fs::create_dir_all(&dir).unwrap();
            let f = dir.join("t.sqlite");
            let c = db::open(&f).unwrap();
            if !wal {
                // (The classic journal: the notes on a network share, db.rs `journal_mode`.)
                c.execute_batch("PRAGMA journal_mode = DELETE;").unwrap();
            }
            c.execute_batch("PRAGMA busy_timeout = 0;").unwrap();
            let n = create_note(&c, "A", "work", "soft", "Butter").unwrap();
            let other = Connection::open(&f).unwrap();
            other.execute_batch(if wal { "BEGIN IMMEDIATE;" } else { "BEGIN;" }).unwrap();
            let _: i64 = other.query_row("SELECT COUNT(*) FROM notes", [], |r| r.get(0)).unwrap();
            assert!(trash(&c, &[n.id], None, lk(1_000)).is_err(), "wal {wal}: refused");
            assert!(c.is_autocommit(), "wal {wal}: no transaction left open");
            other.execute_batch("COMMIT").unwrap();
            drop(other);
            // Taken back whole, and the next saves reach the file.
            assert!(!get_note(&c, n.id).unwrap().archived);
            update_note(&c, &Note { title: "Renamed".into(), ..get_note(&c, n.id).unwrap() }).unwrap();
            trash(&c, &[n.id], None, lk(2_000)).unwrap();
            let fresh = Connection::open(&f).unwrap();
            let (title, archived): (String, bool) = fresh.query_row("SELECT title, archived != 0 FROM notes WHERE id = ?1", [n.id], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
            assert_eq!((title.as_str(), archived), ("Renamed", true), "wal {wal}");
        }
    }

    #[test]
    fn a_boards_own_note_is_never_put_in_the_trash_here() {
        // Audit G L1: a newer Dobo's board row naming its note (draft4 §1). Delete rewrote the
        // board's row (its list of notes lost at the Undo); the note then showed in the Archive,
        // was never purged, and the board's row said "trash" for good.
        let c = temp_db();
        let n = create_note(&c, "Board's own", "work", "soft", "Butter").unwrap();
        c.execute("INSERT INTO things (address, note_id, place_id, away, away_at, away_with) VALUES ('b0ard', ?1, 6, 'trash', 4, '[7,8]')", [n.id]).unwrap();
        let row = || list(&c).unwrap().into_iter().find(|t| t.address == "b0ard").unwrap();
        let before = row();
        let (quiet, _) = trash(&c, &[n.id], None, lk(1_000)).unwrap();
        assert!(quiet.is_empty());
        assert!(!get_note(&c, n.id).unwrap().archived);
        untrash(&c, &[Back { id: n.id, archived: false, archived_at: None }]).unwrap();
        assert_eq!(row(), before);
        assert!(!get_note(&c, n.id).unwrap().archived);
    }

    #[test]
    fn a_note_archived_without_a_time_stays_in_the_trash_when_saved() {
        // Audit G L2: archived before the time was kept (`archived_at` NULL), deleted from the
        // Archive. Its first save (1.5.1 renaming it in its Archive, say) gives it a time, and
        // `repair` took that for a new archive: out of the Trash.
        let c = temp_db();
        let mk = |t: &str| create_note(&c, t, "work", "soft", "Butter").unwrap();
        let (old, dated) = (mk("Old"), mk("Dated"));
        c.execute("UPDATE notes SET archived = 1, archived_at = NULL WHERE id = ?1", [old.id]).unwrap();
        c.execute("UPDATE notes SET archived = 1, archived_at = 500 WHERE id = ?1", [dated.id]).unwrap();
        trash(&c, &[old.id, dated.id], None, lk(1_000)).unwrap();
        assert_eq!(get_note(&c, old.id).unwrap().archived_at, Some(1_000), "given a time, as its first save would");
        assert_eq!(get_note(&c, dated.id).unwrap().archived_at, Some(500));
        for id in [old.id, dated.id] {
            let n = get_note(&c, id).unwrap();
            update_note(&c, &Note { title: format!("{} renamed", n.title), ..n }).unwrap();
        }
        assert_eq!(repair(&c).unwrap(), 0);
        assert_eq!(away(&c, old.id).as_deref(), Some(TRASH));
        assert_eq!(away(&c, dated.id).as_deref(), Some(TRASH));
        // Put back in the Archive (its Undo): as it was, without a time.
        untrash(&c, &[Back { id: old.id, archived: true, archived_at: None }]).unwrap();
        assert_eq!(get_note(&c, old.id).unwrap().archived_at, None);
    }

    #[test]
    fn the_midnight_purge_runs_whoever_wrote_the_clock_after_midnight() {
        // Audit G L3: the day's turn was read from the clock's last write, so the Archive opened
        // just after midnight (`trash_clock`) or a Delete then skipped that night's purge.
        for after_midnight in [None, Some("archive"), Some("delete")] {
            let c = temp_db();
            let t0 = crate::clock::today_at(1_700_000_000_000, "12:00").unwrap();
            let l = |now: i64| Look { now, run: 1, mono: now - t0 };
            tick(&c, l(t0));
            let (n, other) = (create_note(&c, "N", "work", "soft", "Butter").unwrap(), create_note(&c, "Other", "work", "soft", "Butter").unwrap());
            trash(&c, &[n.id], None, l(t0)).unwrap();
            let midnight = crate::clock::today_at(t0 + 31 * DAY, "00:00").unwrap();
            let mut now = t0;
            while now + 3_600_000 < midnight - 30_000 {
                now += 3_600_000;
                assert!(tick(&c, l(now)).is_empty());
            }
            assert!(tick(&c, l(midnight - 30_000)).is_empty());
            match after_midnight {
                Some("archive") => {
                    clock_now(&c, l(midnight + 10_000)).unwrap();
                }
                Some(_) => {
                    trash(&c, &[other.id], None, l(midnight + 10_000)).unwrap();
                }
                None => {}
            }
            let mut gone = vec![];
            now = midnight + 10_000;
            while gone.is_empty() && now < midnight + 23 * 3_600_000 {
                now += 5_000;
                gone = tick(&c, l(now));
            }
            assert_eq!(gone, [n.id], "{after_midnight:?}");
            assert!(now - midnight <= 2 * 60_000, "{after_midnight:?}: {} s after midnight", (now - midnight) / 1_000);
        }
    }

    // ---- Audit I (the clock's third check) ----

    const H: i64 = 3_600_000;

    /// One run through the app's own entry points, `hours` long from `real`, its date `off` from
    /// the real one the whole run (looks every 15 minutes). The notes that went.
    fn open(c: &Connection, run: i64, real: i64, hours: i64, off: i64) -> Vec<i64> {
        let mut gone = at_start(c, Look { now: real + off, run, mono: 0 }, true).unwrap();
        for by in (1..=hours * 4).map(|q| q * 900_000) {
            gone.extend(tick(c, Look { now: real + by + off, run, mono: by }));
        }
        gone
    }

    /// A 14-day holiday (the clock counts a day of it: it lags 13), a day's run, then a note put
    /// in the Trash at `t0` (run 3). The note.
    fn after_a_holiday(c: &Connection, t0: i64) -> i64 {
        open(c, 1, t0 - 14 * DAY - 10 * H, 9, 0);
        open(c, 2, t0 - 16 * H, 9, 0);
        at_start(c, Look { now: t0, run: 3, mono: 0 }, true).unwrap();
        let n = create_note(c, "Kept", "work", "soft", "Butter").unwrap();
        trash(c, &[n.id], None, Look { now: t0, run: 3, mono: 0 }).unwrap();
        n.id
    }

    #[test]
    fn a_date_set_back_less_than_the_clocks_lag_never_empties_the_trash_early() {
        // Audit I M1: a PC that also starts Linux, its BIOS clock on UTC, which Windows reads as
        // local time (east of UTC): Windows 8 to 12 on the right date, an hour in Linux, then
        // Windows 1 to 6 p.m. hours behind, the whole run. After a holiday the clock lags 13
        // days, so that date passed as one that could be right, and the next morning read the
        // night as the night plus those hours: gone after 23 to 28 real days, every day of it.
        for off in [-3 * H, -9 * H, 3 * H] {
            let c = temp_db();
            let t0 = 1_802_592_000_000;
            let n = after_a_holiday(&c, t0);
            let mut run = 3;
            let days = (1..60).find(|d| {
                run += 2;
                let day = t0 + d * DAY;
                let mut gone = open(&c, run, day, 4, 0);
                gone.extend(open(&c, run + 1, day + 5 * H, 5, off));
                gone.contains(&n)
            });
            assert!(matches!(days, Some(30..=32)), "{} h: gone after {days:?} days", off / H);
        }
    }

    #[test]
    fn a_clock_that_cant_be_read_never_gives_the_trash_its_lag_back() {
        // Audit I L2: the clock read again from the PC's date alone gave the notes in the Trash,
        // put in on a clock 13 days behind, those 13 days at once: gone after 18 real days.
        let c = temp_db();
        let t0 = 1_800_000_000_000;
        let n = after_a_holiday(&c, t0);
        open(&c, 3, t0, 9, 0);
        // (A value this version can't read: a newer Dobo's shape, say.)
        db::set_setting(&c, CLOCK, &serde_json::json!({ "at": "later" })).unwrap();
        let days = (1..60).find(|d| open(&c, 3 + d, t0 + d * DAY, 9, 0).contains(&n));
        assert!(matches!(days, Some(30..=32)), "gone after {days:?} days");
        // Never kept at all: it starts at the PC's date.
        let c = temp_db();
        assert_eq!(clock_now(&c, Look { now: t0, run: 1, mono: 0 }).unwrap(), t0);
    }
}
