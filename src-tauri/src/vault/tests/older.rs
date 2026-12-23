// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What an older Dobo (1.5.3 to 1.6.1) does to the file between two starts, written as it writes
//! it, then this Dobo's start: no note hidden, lost or purged early, and a second start that
//! changes nothing. (vault_back.rs does the same with those versions' own code.)

use super::boards::{DAY, board, filed, find, start, there};
use super::*;
use crate::things::{ARCHIVE, TRASH, TRASH_DAYS};

// ---- What an older Dobo does ----

pub(super) fn sql(c: &Connection, sql: &str, p: impl rusqlite::Params) {
    c.execute(sql, p).unwrap();
}

/// Restores a note from its Archive.
pub(super) fn restores(c: &Connection, id: i64) {
    sql(c, "UPDATE notes SET archived = 0, archived_at = NULL WHERE id = ?1", [id]);
}

/// Archives a note.
pub(super) fn archives(c: &Connection, id: i64, when: i64) {
    sql(c, "UPDATE notes SET archived = 1, archived_at = CASE WHEN archived = 0 THEN ?2 ELSE archived_at END WHERE id = ?1", [id, when]);
}

/// Deletes a board: its notes to the main board.
pub(super) fn deletes_board(c: &Connection, id: i64) {
    sql(c, "UPDATE notes SET board_id = NULL WHERE board_id = ?1", [id]);
    sql(c, "DELETE FROM places WHERE id = ?1", [id]);
}

/// 1.5.4 to 1.6.1: what has been 30 days in the Trash, but for a board's row (their `due`).
pub(super) fn purges(c: &Connection, at: i64) {
    let kept = "(CASE WHEN json_valid(t.away_with) AND json_type(t.away_with, '$.archived_at') IS NOT NULL THEN json_extract(t.away_with, '$.archived_at') ELSE t.away_at END)";
    let due: Vec<i64> = c
        .prepare(&format!(
            "SELECT n.id FROM things t JOIN notes n ON n.id = t.note_id WHERE t.place_id IS NULL AND t.away = 'trash' AND t.away_at + ?1 <= ?2 AND n.archived <> 0 AND n.archived_at IS {kept}"
        ))
        .unwrap()
        .query_map([TRASH_DAYS * DAY, at], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    for id in due {
        sql(c, "DELETE FROM notes WHERE id = ?1", [id]);
        sql(c, "DELETE FROM things WHERE note_id = ?1", [id]);
    }
}

/// 1.5.4 to 1.6.1: a note into their Trash, then (`back`) out of it, their `Was` knowing nothing of
/// the board it left with; never a board's own note.
pub(super) fn trashes(c: &Connection, id: i64, at: i64, back: bool) {
    let of_board: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM things WHERE note_id = ?1 AND (place_id IS NOT NULL OR away = 'trash'))", [id], |r| r.get(0)).unwrap();
    if of_board && !back {
        return;
    }
    if !back {
        sql(c, "INSERT INTO things (address, note_id) VALUES (lower(hex(randomblob(16))), ?1) ON CONFLICT(note_id) DO NOTHING", [id]);
        sql(
            c,
            "UPDATE things SET away_with = json_patch(json_object('archived', json((SELECT CASE WHEN archived <> 0 THEN 'true' ELSE 'false' END FROM notes WHERE id = ?1)),
                'archived_at', COALESCE((SELECT archived_at FROM notes WHERE id = ?1 AND archived <> 0), ?2)), CASE WHEN away IS NULL THEN '{}' ELSE json_object('away', away, 'away_at', away_at) END)
             WHERE note_id = ?1",
            params![id, at],
        );
        sql(c, "UPDATE things SET away = 'trash', away_at = ?2 WHERE note_id = ?1", [id, at]);
        sql(c, "UPDATE notes SET archived_at = CASE WHEN archived <> 0 THEN archived_at ELSE ?2 END, archived = 1 WHERE id = ?1", [id, at]);
        return;
    }
    let t = crate::things::row(c, "note_id = ?1 AND place_id IS NULL AND away = 'trash'", [id]).unwrap();
    let Some(t) = t else { return };
    let was = Was::read(t.away_with.as_deref());
    let prior = was.away.filter(|a| was.archived || a != ARCHIVE);
    sql(c, "UPDATE notes SET archived = ?2, archived_at = ?3 WHERE id = ?1", params![id, was.archived, was.archived.then_some(was.archived_at).flatten()]);
    sql(c, "UPDATE things SET away = ?2, away_at = ?3, away_with = NULL WHERE note_id = ?1", params![id, prior, prior.as_ref().and(was.away_at)]);
}

/// 1.5.4 to 1.6.1, at each of their starts: their own repair of the marks (things.rs there).
pub(super) fn starts(c: &Connection) {
    sql(c, "UPDATE notes SET board_id = NULL WHERE board_id IS NOT NULL AND board_id NOT IN (SELECT p.id FROM places p WHERE p.space = notes.space)", []);
    sql(c, "DELETE FROM things WHERE note_id IS NOT NULL AND place_id IS NULL AND note_id NOT IN (SELECT id FROM notes)", []);
    sql(
        c,
        "UPDATE things SET away = NULL, away_at = NULL, away_with = CASE WHEN away = 'trash' THEN NULL ELSE away_with END
         WHERE place_id IS NULL AND away IN ('trash', 'archive') AND note_id IN (SELECT id FROM notes WHERE archived = 0)",
        [],
    );
    sql(
        c,
        "UPDATE things SET away = NULLIF(json_extract(away_with, '$.away'), 'trash'), away_at = json_extract(away_with, '$.away_at'), away_with = NULL
         WHERE place_id IS NULL AND away = 'trash' AND EXISTS(SELECT 1 FROM notes n WHERE n.id = things.note_id AND n.archived <> 0 AND n.archived_at IS NOT json_extract(away_with, '$.archived_at'))",
        [],
    );
}

/// This Dobo starts again after it: every note shows somewhere, and a second start changes nothing.
fn again(c: &Connection) {
    start(c, 1_000);
    let once = whole(c);
    start(c, 1_000);
    assert_eq!(whole(c), once, "a second start changes nothing");
    let all: Vec<i64> = c.prepare("SELECT id FROM notes").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
    for id in all {
        where_of(c, id).unwrap();
    }
}

struct World {
    c: Connection,
    hub: i64,
    site: i64,
    own: i64,
    a: i64,
    b: i64,
    old: i64,
}

/// A board with its own note (its card on another board), two notes and one archived before.
fn world() -> World {
    let c = fresh();
    crate::things::tick(&c, at(0));
    let (hub, site) = (place(&c, "work", "board", None, "Hub"), place(&c, "work", "board", None, "Website"));
    let own = own_note(&c, site).unwrap().unwrap().0.id;
    done(set_home(&c, &[own], &Home::Board { board: hub }, at(0)));
    let (a, b, old) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)), filed(&c, "Old", Some(site)));
    World { c, hub, site, own, a, b, old }
}

/// Something written on a thing's page.
pub(super) fn written(c: &Connection, id: i64) {
    let a = thing(address_for(c, &Ref::Note(id)).unwrap()).address;
    crate::pages::ensure(c, &a).unwrap();
    sql(c, "UPDATE pages SET rev = 1, holds = 1, summary = '', doc = '{\"type\":\"doc\",\"content\":[]}' WHERE address = ?1", [&a]);
    sql(c, "DELETE FROM page_links WHERE address = ?1", [&a]);
}

// ---- The table of the plan ----

#[test]
fn a_waiting_note_put_on_a_board_there_waits_no_more() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (waiting(&c, "A", "work"), waiting(&c, "B", "work"));
    sql(&c, "UPDATE notes SET board_id = ?2 WHERE id = ?1", [a, site]);
    again(&c);
    assert_eq!((where_of(&c, a).unwrap(), row_of(&c, a).waiting, where_of(&c, b).unwrap().as_str(), waiting_count(&c)), (format!("board:{site}"), false, "inbox", 1));
    // Off it again, on the main board: never back in the Inbox.
    done(set_home(&c, &[a], &Home::Main { space: "work".into() }, at(0)));
    assert_eq!(where_of(&c, a).unwrap(), "main");
}

#[test]
fn one_note_of_a_board_put_away_restored_there_lives_and_the_purge_leaves_it() {
    for how in [ARCHIVE, TRASH] {
        let w = world();
        done(put_away_place(&w.c, w.site, how, true, at(0)));
        restores(&w.c, w.a);
        // (1.5.4's next start takes the Archive's mark off, and leaves what it left with.)
        starts(&w.c);
        assert_eq!(row_of(&w.c, w.a).away_with.is_some(), how == ARCHIVE);
        again(&w.c);
        let t = row_of(&w.c, w.a);
        assert_eq!((where_of(&w.c, w.a).unwrap().as_str(), t.away, t.away_with), ("main", None, None), "{how}");
        assert_eq!(where_of(&w.c, w.b).unwrap(), format!("with:{}", w.site));
        // Taken out and archived again there: in the Archive, on its own.
        restores(&w.c, w.b);
        archives(&w.c, w.b, 55);
        again(&w.c);
        assert_eq!((where_of(&w.c, w.b).unwrap().as_str(), row_of(&w.c, w.b).away), ("archive", None));
        // 30 days later the board goes, and neither of them.
        start(&w.c, (TRASH_DAYS + 1) * DAY);
        assert!(there(&w.c, w.a) && there(&w.c, w.b) && there(&w.c, w.old));
        assert_eq!(find(&w.c, w.site).is_none(), how == TRASH);
        again(&w.c);
        // Put back: the one restored is on it again, as its place says; the archived one stays archived.
        if how == ARCHIVE {
            done(put_back_away(&w.c, w.site, at(0)));
            assert_eq!((where_of(&w.c, w.a).unwrap(), where_of(&w.c, w.b).unwrap().as_str()), (format!("board:{}", w.site), "archive"));
        }
    }
}

/// 1.5.4's Trash, with notes of a board put away: deleted from its Archive, put back from its Trash.
#[test]
fn notes_of_a_board_put_away_through_the_older_trash_are_on_their_own() {
    let w = world();
    done(put_away_place(&w.c, w.site, ARCHIVE, true, at(0)));
    trashes(&w.c, w.a, at(9).now, false);
    trashes(&w.c, w.own, at(9).now, false);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.a).unwrap().as_str(), where_of(&w.c, w.own).unwrap().as_str()), ("trash", "archive"));
    trashes(&w.c, w.a, 0, true);
    again(&w.c);
    assert_eq!(where_of(&w.c, w.a).unwrap(), "archive");
    // With the board in the Trash: put back there, live here.
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    trashes(&w.c, w.b, 0, true);
    again(&w.c);
    assert_eq!(where_of(&w.c, w.b).unwrap(), "archive", "it was archived with the board, before");
    let w = world();
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    trashes(&w.c, w.b, 0, true);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.b).unwrap().as_str(), where_of(&w.c, w.a).unwrap()), ("main", format!("with:{}", w.site)));
}

#[test]
fn a_put_away_boards_own_note_restored_there_brings_back_the_board_and_its_notes() {
    for (how, twice) in [(ARCHIVE, false), (TRASH, false), (TRASH, true)] {
        let w = world();
        if twice {
            done(put_away_place(&w.c, w.site, ARCHIVE, true, at(0)));
        }
        done(put_away_place(&w.c, w.site, how, true, at(0)));
        restores(&w.c, w.own);
        again(&w.c);
        assert_eq!((find(&w.c, w.site).unwrap().kind.as_str(), where_of(&w.c, w.own).unwrap()), ("board", format!("board:{}", w.hub)), "{how} {twice}");
        for id in [w.a, w.b] {
            assert_eq!(where_of(&w.c, id).unwrap(), format!("board:{}", w.site));
        }
        assert_eq!((where_of(&w.c, w.old).unwrap().as_str(), board(&w.c, w.own)), ("archive", w.site));
    }
    // Dropped for good, then restored there before this Dobo started again: wanted, so it's back.
    let w = world();
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    done(drop_away(&w.c, w.site, at(0)));
    restores(&w.c, w.own);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.own).unwrap(), where_of(&w.c, w.a).unwrap()), (format!("board:{}", w.hub), format!("board:{}", w.site)));
    // Or one of its notes only: that one lives.
    let w = world();
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    done(drop_away(&w.c, w.site, at(0)));
    restores(&w.c, w.a);
    again(&w.c);
    assert!(there(&w.c, w.a) && !there(&w.c, w.b) && find(&w.c, w.site).is_none());
}

/// Its own note taken out of the Archive, then archived again there: kept, in the Archive, and
/// never purged with a Trash it isn't in any more.
#[test]
fn a_put_away_boards_own_note_archived_again_there_keeps_the_board_in_the_archive() {
    let w = world();
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    restores(&w.c, w.own);
    archives(&w.c, w.own, 55);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.own).unwrap().as_str(), where_of(&w.c, w.a).unwrap()), ("archive", format!("with:{}", w.site)));
    start(&w.c, (TRASH_DAYS + 1) * DAY);
    assert!(there(&w.c, w.own) && there(&w.c, w.a) && find(&w.c, w.site).is_some());
    done(put_back_away(&w.c, w.site, at(0)));
    assert_eq!((where_of(&w.c, w.own).unwrap(), where_of(&w.c, w.a).unwrap()), (format!("board:{}", w.hub), format!("board:{}", w.site)));
}

#[test]
fn a_card_that_is_a_board_archived_there_is_live_again_at_home() {
    let w = world();
    archives(&w.c, w.own, 55);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.own).unwrap(), get(&w.c, w.own).archived_at, where_of(&w.c, w.a).unwrap()), (format!("home:{}", w.site), None, format!("board:{}", w.site)));
}

#[test]
fn a_card_that_is_a_board_moved_to_the_other_space_there_comes_back_home() {
    let w = world();
    let trip = place(&w.c, "personal", "board", None, "Trip");
    sql(&w.c, "UPDATE notes SET space = 'personal', board_id = ?2 WHERE id = ?1", [w.own, trip]);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.own).unwrap(), get(&w.c, w.own).space.as_str()), (format!("home:{}", w.site), "work"));
    // So while it is put away.
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    sql(&w.c, "UPDATE notes SET space = 'personal', board_id = NULL WHERE id = ?1", [w.own]);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.own).unwrap().as_str(), get(&w.c, w.own).space.as_str()), ("trash", "work"));
    done(put_back_away(&w.c, w.site, at(0)));
    assert_eq!(where_of(&w.c, w.own).unwrap(), format!("home:{}", w.site));
}

#[test]
fn thirty_days_there_with_a_board_in_the_trash_lose_no_writing() {
    let w = world();
    written(&w.c, w.a);
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    purges(&w.c, at((TRASH_DAYS + 1) * DAY).now);
    assert!(!there(&w.c, w.a) && !there(&w.c, w.b) && there(&w.c, w.own), "as 1.5.4 does");
    again(&w.c);
    let back: Vec<i64> = w.c.prepare("SELECT t.note_id FROM pages p JOIN things t ON t.address = p.address WHERE p.holds > 0").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
    assert_eq!(back.len(), 1);
    assert_eq!((where_of(&w.c, back[0]).unwrap().as_str(), get(&w.c, back[0]).title.as_str()), ("trash", "A"));
    assert_eq!(where_of(&w.c, w.own).unwrap(), "trash");
}

/// 1.5.3 deletes a note without knowing of the table: the board is there, its page finds a new
/// note of its own, put away if the board is.
#[test]
fn a_boards_own_note_deleted_there_gives_its_page_a_new_one() {
    for away in [None, Some(ARCHIVE), Some(TRASH)] {
        let w = world();
        written(&w.c, w.own);
        let address = row_of(&w.c, w.own).address;
        if let Some(how) = away {
            done(put_away_place(&w.c, w.site, how, true, at(0)));
        }
        sql(&w.c, "DELETE FROM notes WHERE id = ?1", [w.own]);
        again(&w.c);
        let t = crate::things::row(&w.c, "place_id = ?1", [w.site]).unwrap().unwrap();
        let own = t.note_id.expect("a new one");
        assert_eq!((t.address, own != w.own, get(&w.c, own).title.as_str()), (address, true, "Website"), "{away:?}");
        assert_eq!(where_of(&w.c, own).unwrap(), away.map_or(format!("home:{}", w.site), String::from));
        assert_eq!(where_of(&w.c, w.a).unwrap(), if away.is_some() { format!("with:{}", w.site) } else { format!("board:{}", w.site) });
        if away.is_some() {
            done(put_back_away(&w.c, w.site, at(0)));
            assert_eq!((where_of(&w.c, own).unwrap(), where_of(&w.c, w.a).unwrap()), (format!("home:{}", w.site), format!("board:{}", w.site)));
        }
    }
    // Nothing on its page: the board alone, with its address.
    let w = world();
    let address = row_of(&w.c, w.own).address;
    sql(&w.c, "DELETE FROM notes WHERE id = ?1", [w.own]);
    again(&w.c);
    let t = crate::things::row(&w.c, "place_id = ?1", [w.site]).unwrap().unwrap();
    assert_eq!((t.address, t.note_id, find(&w.c, w.site).unwrap().kind.as_str()), (address, None, "board"));
}

#[test]
fn a_board_deleted_there_leaves_its_own_note_a_plain_one() {
    let w = world();
    written(&w.c, w.own);
    let home = place(&w.c, "work", "board", None, "Plain");
    let at_home = own_note(&w.c, home).unwrap().unwrap().0.id;
    let linked = place(&w.c, "work", "board", None, "Linked");
    address_for(&w.c, &Ref::Place(linked)).unwrap();
    for b in [w.site, home, linked] {
        deletes_board(&w.c, b);
    }
    again(&w.c);
    let t = row_of(&w.c, w.own);
    assert_eq!((t.place_id, t.away, where_of(&w.c, w.own).unwrap()), (None, None, format!("board:{}", w.hub)));
    assert!(crate::vault::kept(&w.c, w.own).unwrap(), "its writing is kept");
    assert_eq!((where_of(&w.c, w.a).unwrap().as_str(), where_of(&w.c, at_home).unwrap().as_str()), ("main", "main"));
    assert!(crate::things::list(&w.c).unwrap().iter().all(|t| t.place_id.is_none() && t.note_id.is_some()));
}

/// 1.5.3: the board and its own note both deleted. Its writing is in the Trash.
#[test]
fn a_board_and_its_own_note_both_deleted_there_lose_no_writing() {
    let w = world();
    written(&w.c, w.own);
    deletes_board(&w.c, w.site);
    sql(&w.c, "DELETE FROM notes WHERE id = ?1", [w.own]);
    again(&w.c);
    let t = crate::things::row(&w.c, "address IN (SELECT address FROM pages)", []).unwrap().unwrap();
    assert_eq!((where_of(&w.c, t.note_id.unwrap()).unwrap().as_str(), t.place_id), ("trash", None));
}

#[test]
fn one_side_renamed_there_gives_its_name_to_the_other() {
    let w = world();
    sql(&w.c, "UPDATE places SET name = 'Shop' WHERE id = ?1", [w.site]);
    again(&w.c);
    assert_eq!(get(&w.c, w.own).title, "Shop");
    sql(&w.c, "UPDATE notes SET title = 'Store' WHERE id = ?1", [w.own]);
    again(&w.c);
    assert_eq!(find(&w.c, w.site).unwrap().name, "Store");
    // Both: the note's.
    sql(&w.c, "UPDATE places SET name = 'One' WHERE id = ?1", [w.site]);
    sql(&w.c, "UPDATE notes SET title = 'Two' WHERE id = ?1", [w.own]);
    again(&w.c);
    assert_eq!((get(&w.c, w.own).title.as_str(), find(&w.c, w.site).unwrap().name.as_str()), ("Two", "Two"));
    // A long title isn't cut because the board shows its beginning, nor because that Dobo gave the
    // board a free name ("… (2)") as its folder went.
    let long = "y".repeat(300);
    sql(&w.c, "UPDATE notes SET title = ?2 WHERE id = ?1", params![w.own, long]);
    again(&w.c);
    let shown = find(&w.c, w.site).unwrap().name;
    assert_eq!(shown.len(), 200);
    sql(&w.c, "UPDATE places SET name = ?2 WHERE id = ?1", params![w.site, format!("{} (2)", &shown[..200])]);
    again(&w.c);
    assert_eq!((get(&w.c, w.own).title == long, find(&w.c, w.site).unwrap().name == shown), (true, true));
    // Called "Inbox" there, whichever side: never its space's Inbox.
    for side in ["UPDATE notes SET title = 'Inbox' WHERE id = ?1", "UPDATE places SET name = 'Inbox' WHERE id = (SELECT place_id FROM things WHERE note_id = ?1)"] {
        sql(&w.c, side, [w.own]);
        again(&w.c);
        assert_eq!((get(&w.c, w.own).title.as_str(), where_of(&w.c, w.own).unwrap()), ("Inbox (2)", format!("board:{}", w.hub)));
    }
    // Put away, renamed there in its Archive: the board comes back under that name.
    done(put_away_place(&w.c, w.site, ARCHIVE, true, at(0)));
    sql(&w.c, "UPDATE notes SET title = 'Filed' WHERE id = ?1", [w.own]);
    again(&w.c);
    done(put_back_away(&w.c, w.site, at(0)));
    assert_eq!(find(&w.c, w.site).unwrap().name, "Filed");
}

/// A whole space's Inbox gone there, and the board's own note, called "Inbox", taking its place.
#[test]
fn a_boards_note_that_became_the_inbox_there_gives_the_place_back() {
    let w = world();
    let inbox = db::inbox_of(&w.c, "work").unwrap().unwrap();
    sql(&w.c, "UPDATE notes SET title = 'Inbox' WHERE id = ?1", [w.own]);
    sql(&w.c, "DELETE FROM notes WHERE id = ?1", [inbox]);
    start(&w.c, 1_000);
    assert_eq!((get(&w.c, w.own).title.as_str(), db::inbox_of(&w.c, "work").unwrap()), ("Inbox (2)", None));
    crate::ensure_inbox(&w.c, "work").unwrap();
    again(&w.c);
}

// ---- A file not as Dobo leaves it ----

#[test]
fn a_board_hidden_with_no_mark_is_a_board_again() {
    // Its row gone, or its mark; a note put away with it and one live on it.
    for lost in ["DELETE FROM things WHERE place_id = ?1", "UPDATE things SET away = NULL WHERE place_id = ?1"] {
        let w = world();
        done(put_away_place(&w.c, w.site, ARCHIVE, true, at(0)));
        sql(&w.c, lost, [w.site]);
        again(&w.c);
        assert_eq!((find(&w.c, w.site).unwrap().kind.as_str(), where_of(&w.c, w.a).unwrap().as_str()), ("board", "archive"), "shown, and its notes in the Archive");
        assert!(!get(&w.c, w.own).archived || crate::things::row(&w.c, "note_id = ?1", [w.own]).unwrap().is_none_or(|t| t.place_id.is_none()));
    }
    // Marked, and not hidden: it is live, its note too; those that left with it are found on their own.
    let w = world();
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    sql(&w.c, "UPDATE places SET kind = 'board' WHERE id = ?1", [w.site]);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.own).unwrap(), row_of(&w.c, w.own).away, where_of(&w.c, w.a).unwrap().as_str()), (format!("home:{}", w.site), None, "trash"));
    // A mark that names a board that isn't there, and one no Dobo can read.
    let w = world();
    done(put_away_place(&w.c, w.site, TRASH, true, at(0)));
    done(drop_away(&w.c, w.site, at(0)));
    sql(&w.c, "UPDATE things SET away_with = json_set(away_with, '$.with', 'nowhere') WHERE note_id = ?1", [w.a]);
    sql(&w.c, "UPDATE things SET away_with = 'not json' WHERE note_id = ?1", [w.b]);
    again(&w.c);
    assert_eq!((where_of(&w.c, w.a).unwrap().as_str(), where_of(&w.c, w.b).unwrap().as_str()), ("archive", "archive"), "never deleted with it");
    // A newer Dobo's mark on a board, and its own kinds of places: left as they are.
    let w = world();
    sql(&w.c, "UPDATE things SET away = 'later', away_with = '{}' WHERE place_id = ?1", [w.site]);
    sql(&w.c, "UPDATE places SET kind = 'board-away' WHERE id = ?1", [w.site]);
    sql(&w.c, "UPDATE notes SET archived = 1, archived_at = 5 WHERE id = ?1", [w.own]);
    let before = whole(&w.c);
    start(&w.c, 0);
    assert_eq!(whole(&w.c), before);
}

#[test]
fn rows_whose_thing_or_line_is_gone_are_dropped_and_no_other() {
    let c = fresh();
    let (a, b) = (note(&c, "A", "work", None), note(&c, "B", "work", None));
    let site = place(&c, "work", "board", None, "Website");
    let addr = |r: Ref| thing(address_for(&c, &r).unwrap()).address;
    let (ta, tb, ts) = (addr(Ref::Note(a)), addr(Ref::Note(b)), addr(Ref::Place(site)));
    let line = db::create_item(&c, db::NewItem { note_id: a, kind: "task", text: "x", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id;
    let kind = "k".repeat(32);
    sql(&c, "INSERT INTO kinds (id, name, place_id) VALUES (?1, 'Book', ?2)", params![kind, site]);
    sql(&c, "INSERT INTO fields (id, kind, name, type) VALUES ('f', ?1, 'Client', 'link')", [&kind]);
    for t in [&ta, &tb, &ts] {
        crate::pages::ensure(&c, t).unwrap();
        sql(&c, "INSERT INTO details (address, field, num) VALUES (?1, 'n', 1)", [t]);
        sql(&c, "INSERT INTO results (address, field, num) VALUES (?1, 'r', 1)", [t]);
        sql(&c, "INSERT INTO thing_marks (address, pin) VALUES (?1, 1)", [t]);
        sql(&c, "INSERT INTO page_links (address, block, dst) VALUES (?1, 'x', ?2)", [t, &tb]);
    }
    // (Each names the two others; a page with a detail is kept, so it says so.)
    for (s, d) in [(&ta, &tb), (&tb, &ta), (&ta, &ts)] {
        sql(&c, "INSERT INTO detail_links (field, src, dst) VALUES ('f', ?1, ?2)", [s, d]);
    }
    sql(&c, "INSERT INTO line_links (item_id, dst, name) VALUES (?1, ?2, 'B'), (999, ?2, 'B')", params![line, tb]);
    let n = |t: &str| c.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)).unwrap();
    // In the Trash, nothing goes but the line that isn't there.
    crate::things::trash(&c, &[b], None, at(0)).unwrap();
    start(&c, 0);
    assert_eq!((n("details"), n("results"), n("thing_marks"), n("page_links"), n("detail_links"), n("line_links")), (3, 3, 3, 3, 3, 1));
    // Gone for good: what hangs on it goes. A line's link stays (its name shows as plain words).
    db::delete_note(&c, b).unwrap();
    sql(&c, "DELETE FROM pages WHERE address = ?1", [&tb]);
    sql(&c, "DELETE FROM places WHERE id = ?1", [site]);
    sql(&c, "DELETE FROM pages WHERE address = ?1", [&ts]);
    start(&c, 0);
    assert_eq!((n("details"), n("results"), n("thing_marks"), n("page_links"), n("detail_links"), n("line_links")), (1, 1, 1, 1, 0, 1));
    assert_eq!(c.query_row("SELECT place_id FROM kinds", [], |r| r.get::<_, Option<i64>>(0)).unwrap(), None);
    let once = whole(&c);
    start(&c, 0);
    assert_eq!(whole(&c), once);
}
