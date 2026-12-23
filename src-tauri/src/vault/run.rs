// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What this run of Dobo remembers for the Undos that are no step of the vault's own (the page's
//! history lasts as long as the run): tables of the connection alone, never in the notes file, so no
//! older Dobo and no backup ever sees them.
//! - A note taken by itself out of a board put away (Put back, Restore): the mark it had there, each
//!   time it was. Its Undo puts the note away again as any other (things.rs `trash`, `note_saved`), and it is inside
//!   the board again, not put away on its own.
//! - A link taken off a line: the name it showed, all that is left when its thing is gone for good.

use super::step::Mark;
use super::{AWAY, thing_at};
use crate::db::{Result, err};
use crate::things::{TRASH, Thing, Was};
use rusqlite::{Connection, OptionalExtension, params};

fn tables(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TEMP TABLE IF NOT EXISTS run_taken_out (address TEXT NOT NULL, away TEXT, away_at INTEGER, away_with TEXT);
         CREATE TEMP TABLE IF NOT EXISTS run_links_off (item_id INTEGER NOT NULL, dst TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (item_id, dst));",
    )
    .map_err(err)
}

/// A note comes out, by itself, of the board it left with, or of the Trash, where it was put out of
/// one: `mark`, what it was there.
pub fn taken_out(conn: &Connection, address: &str, mark: &Mark) -> Result<()> {
    tables(conn)?;
    conn.execute("INSERT INTO temp.run_taken_out (address, away, away_at, away_with) VALUES (?1, ?2, ?3, ?4)", params![address, mark.away, mark.at, mark.with])
        .map_err(err)?;
    Ok(())
}

/// A note (`t`: its row) about to be put away again as it was when it was taken out: in the Trash at
/// the time `at` it went in, or in the Archive at its archive time `at`. The mark that puts it back
/// inside its board, when that is still there, put away in the same place since the same moment,
/// and the note still on it; and the note's own archive time.
pub fn inside_again(conn: &Connection, note: i64, t: &Thing, away: &str, at: i64) -> Result<Option<(Mark, Option<i64>)>> {
    tables(conn)?;
    // (Out of one board, then of another, or of one twice: the last time first. Two at one time, the
    // clock having stood still: the one whose board is there as it was then.)
    let all = conn
        .prepare_cached("SELECT away, away_at, away_with FROM temp.run_taken_out WHERE address = ?1 AND away = ?2 ORDER BY rowid DESC")
        .and_then(|mut st| st.query_map([&t.address, away], |r| Ok(Mark { away: r.get(0)?, at: r.get(1)?, with: r.get(2)? }))?.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(err)?;
    for had in all {
        if let Some(back) = inside_as(conn, note, away, at, had)? {
            return Ok(Some(back));
        }
    }
    Ok(None)
}

/// `inside_again`, by one of the marks the note had.
fn inside_as(conn: &Connection, note: i64, away: &str, at: i64, had: Mark) -> Result<Option<(Mark, Option<i64>)>> {
    let was = Was::read(had.with.as_deref());
    if Some(at) != if away == TRASH { had.at } else { was.archived_at } {
        return Ok(None);
    }
    // (Put in the Trash out of an archived board, and that board put back since: the mark that names it
    // again, so the Undo of that delete finds it inside there.)
    if let (None, Some(left)) = (&was.with, &was.left) {
        let as_then: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM notes n JOIN things b ON b.place_id = n.board_id WHERE n.id = ?1 AND b.address = ?2 AND n.archived <> 0 AND n.archived_at IS ?3)",
                params![note, left, was.archived_at],
                |r| r.get(0),
            )
            .map_err(err)?;
        return Ok(as_then.then_some((had, was.archived_at)));
    }
    let Some(board) = was.with.as_deref().map(|b| thing_at(conn, b)).transpose()?.flatten() else { return Ok(None) };
    // (Put away at the same moment: its time in the Trash may have moved on since, `Rec::put`.)
    let one = board.away_at == had.at || Was::read(board.away_with.as_deref()).archived_at == was.archived_at;
    let on_it: bool = conn
        .query_row("SELECT EXISTS(SELECT 1 FROM notes n JOIN places p ON p.id = n.board_id WHERE n.id = ?1 AND p.id = ?2 AND p.kind = ?3)", params![note, board.place_id, AWAY], |r| r.get(0))
        .map_err(err)?;
    Ok((one && on_it && board.away.as_deref() == Some(away)).then_some((Mark { at: board.away_at, ..had }, was.archived_at)))
}

/// A line's link taken off, or another put in its place: the name it showed.
pub fn link_off(conn: &Connection, item: i64, dst: &str, name: &str) -> Result<()> {
    tables(conn)?;
    conn.execute("INSERT OR REPLACE INTO temp.run_links_off (item_id, dst, name) VALUES (?1, ?2, ?3)", params![item, dst, name]).map_err(err)?;
    Ok(())
}

/// The name a link of this line showed when it was taken off in this run.
pub fn link_was(conn: &Connection, item: i64, dst: &str) -> Result<Option<String>> {
    tables(conn)?;
    conn.query_row("SELECT name FROM temp.run_links_off WHERE item_id = ?1 AND dst = ?2", params![item, dst], |r| r.get(0)).optional().map_err(err)
}
