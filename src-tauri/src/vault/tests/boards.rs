// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Boards: made from a note and back, put away and put back, dropped for good, taken to the other
//! space, renamed; pinned and opened.

use super::*;
use crate::things::{ARCHIVE, GONE, TRASH, TRASH_DAYS};

pub(super) const DAY: i64 = crate::things::DAY;

pub(super) fn find(c: &Connection, id: i64) -> Option<Place> {
    crate::places::find(c, id).unwrap()
}

/// The board a note is.
pub(super) fn board(c: &Connection, id: i64) -> i64 {
    row_of(c, id).place_id.expect("it is a board")
}

/// A note archived by the person, at a time of its own.
pub(super) fn filed(c: &Connection, title: &str, board: Option<i64>) -> i64 {
    let id = note(c, title, "work", board);
    db::update_note(c, &Note { archived: true, archived_at: Some(777), ..get(c, id) }).unwrap();
    id
}

/// A board's Wall (a note and words on it), look and columns, as the file keeps them.
fn dress(c: &Connection, place: i64, on_it: i64) {
    let words = crate::wall::ulid();
    for (id, kind, n) in [(crate::wall::ulid(), "note", Some(on_it)), (words, "text", None)] {
        let s = crate::wall::stamp();
        c.execute(
            "INSERT INTO wall_items (id, board, kind, note_id, text, x, y, w, h, created_at, spot_at, z_at, body_at, gone_at)
             VALUES (?1, ?2, ?3, ?4, 'Words', 10, 20, 200, 100, 5, ?5, ?5, ?5, ?5)",
            params![id, place.to_string(), kind, n, s],
        )
        .unwrap();
    }
    db::set_setting(c, "look_boards", &serde_json::json!({ place.to_string(): { "theme": "dark" } })).unwrap();
    db::set_setting(c, "board_steps", &serde_json::json!({ format!("work@{place}:3"): [1, 2], format!("all@{place}:3"): [3], "work:3": [4] })).unwrap();
}

fn wall_rows(c: &Connection, place: i64) -> i64 {
    c.query_row("SELECT COUNT(*) FROM wall_items WHERE board = ?1 AND deleted_at IS NULL", [place.to_string()], |r| r.get(0)).unwrap()
}

/// A start of Dobo: the file made right, then what has been 30 days in the Trash gone.
pub(super) fn start(c: &Connection, ms: i64) -> Vec<i64> {
    db::migrate(c).unwrap();
    crate::things::at_start(c, at(ms), true).unwrap()
}

pub(super) fn there(c: &Connection, id: i64) -> bool {
    c.query_row("SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)", [id], |r| r.get(0)).unwrap()
}

// ---- A note made a board, and back ----

#[test]
fn a_note_made_a_board_moves_nothing_and_its_undo_takes_what_came_since_to_its_cards_board() {
    let c = fresh();
    let studio = place(&c, "work", "folder", None, "Studio");
    let site = place(&c, "work", "board", Some(studio), "Website");
    let after = place(&c, "work", "board", Some(studio), "Zeta");
    // A title longer than a board's name may be: whole on the note, its first characters on the board.
    let title = format!("Photos {}", "é".repeat(300));
    let photos = note(&c, &title, "work", Some(site));
    let before = state(&c);
    let made = stopped_everywhere(&c, || make_board(&c, photos, None, at(0)).map(|a| done(Ok(a))));
    let b = find(&c, board(&c, photos)).unwrap();
    assert_eq!((b.kind.as_str(), b.space.as_str(), b.parent_id), ("board", "work", Some(studio)), "in the tree beside its card's board");
    assert!(find(&c, site).unwrap().sort < b.sort && b.sort < find(&c, after).unwrap().sort, "right after it");
    assert_eq!((b.name.chars().count(), get(&c, photos).title == title), (200, true));
    assert_eq!(where_of(&c, photos).unwrap(), format!("board:{site}"), "its card stays");
    assert!(made.places.is_some() && made.things.iter().any(|t| t.place_id == Some(b.id)));
    // Again: it is one already.
    assert!(done(make_board(&c, photos, None, at(0))).undo.is_none());
    // A note dumped there meanwhile goes with the Undo to its card's board, and back with the Redo.
    let line = note(&c, "Dumped", "work", Some(b.id));
    let undone = stopped_everywhere(&c, || undo(&c, &made.undo.as_ref().unwrap().what, at(0)).map(|a| done(Ok(a))));
    assert_eq!((find(&c, b.id), where_of(&c, line).unwrap(), where_of(&c, photos).unwrap()), (None, format!("board:{site}"), format!("board:{site}")));
    assert!(!stands_for_board(&c, photos).unwrap());
    let redone = back(&c, &undone);
    assert_eq!((board(&c, photos), where_of(&c, line).unwrap()), (b.id, format!("board:{}", b.id)), "the same board, its notes on it");
    db::delete_note(&c, line).unwrap();
    back(&c, &redone);
    assert_eq!(state(&c), before);
}

#[test]
fn where_a_note_made_a_board_goes_and_what_it_is_called() {
    let c = fresh();
    let studio = place(&c, "work", "folder", None, "Studio");
    let first = place(&c, "work", "board", None, "First");
    let home = place(&c, "personal", "folder", None, "Home");
    let make = |id: i64, folder: Option<i64>| {
        done(make_board(&c, id, folder, at(0)));
        find(&c, board(&c, id)).unwrap()
    };
    // From the main board: at the end of the top level. Its card stays there.
    let a = note(&c, "Plans", "work", None);
    let b = make(a, None);
    assert_eq!((b.parent_id, b.sort > find(&c, first).unwrap().sort, where_of(&c, a).unwrap().as_str()), (None, true, "main"));
    // Dropped in a folder; a note that waits leaves the Inbox for home.
    let dune = waiting(&c, "Dune", "work");
    let b = make(dune, Some(studio));
    assert_eq!((b.parent_id, where_of(&c, dune).unwrap(), waiting_count(&c)), (Some(studio), format!("home:{}", b.id), 0));
    // A name that is there already, a folder's or a board's: boards may repeat.
    let twin = note(&c, "first", "work", None);
    assert_eq!(make(twin, None).name, "first");
    let clients = note(&c, "Studio", "work", None);
    assert_eq!(make(clients, None).name, "Studio");
    // Never the main board's name at the top level, and the note never becomes the Inbox.
    let (w, t) = (note(&c, "work", "work", None), note(&c, "Travail", "work", None));
    assert_eq!((make(w, None).name, make(t, Some(studio)).name), ("work (2)".into(), "Travail".into()));
    assert_eq!(get(&c, w).title, "work");
    let i = note(&c, "Inbox", "work", None);
    let b = make(i, None);
    assert_eq!((b.name.as_str(), get(&c, i).title.as_str()), ("Inbox (2)", "Inbox (2)"));
    assert_ne!(db::inbox_of(&c, "work").unwrap(), Some(i));
    let untitled = note(&c, "  ", "work", None);
    assert!(!make(untitled, None).name.trim().is_empty());
    // Refused, and nothing written.
    let n = note(&c, "N", "work", None);
    let gone_by = filed(&c, "Old", None);
    let inbox = db::inbox_of(&c, "work").unwrap().unwrap();
    let before = whole(&c);
    let no = |id: i64, folder: Option<i64>| why(make_board(&c, id, folder, at(0)).unwrap());
    assert_eq!((no(999, None), no(inbox, None), no(gone_by, None)), ("gone", "inbox", "away"));
    assert_eq!((no(n, Some(home)), no(n, Some(first)), no(n, Some(999))), ("folder", "folder", "folder"));
    assert_eq!(whole(&c), before);
}

/// Two boards with a note of their own: one whose card is on the main board, one at home.
#[test]
fn a_card_on_the_main_board_and_one_at_home_are_never_the_same() {
    let c = fresh();
    let on_main = note(&c, "Photos", "work", None);
    done(make_board(&c, on_main, None, at(0)));
    let site = place(&c, "work", "board", None, "Website");
    let (at_home, _, _) = own_note(&c, site).unwrap().unwrap();
    let photos = board(&c, on_main);
    assert_eq!((where_of(&c, on_main).unwrap().as_str(), where_of(&c, at_home.id).unwrap()), ("main", format!("home:{site}")));
    for how in [ARCHIVE, TRASH] {
        for id in [photos, site] {
            done(put_away_place(&c, id, how, true, at(0)));
            start(&c, 0);
            done(put_back_away(&c, id, at(0)));
            start(&c, 0);
        }
        assert_eq!((where_of(&c, on_main).unwrap().as_str(), where_of(&c, at_home.id).unwrap()), ("main", format!("home:{site}")), "{how}");
    }
}

#[test]
fn a_board_made_a_note_again_waits_in_the_trash_and_is_a_board_again_when_put_back() {
    let c = fresh();
    let hub = place(&c, "work", "board", None, "Hub");
    let photos = note(&c, "Photos", "work", Some(hub));
    done(make_board(&c, photos, None, at(0)));
    let p = board(&c, photos);
    let address = row_of(&c, photos).address;
    let a = note(&c, "A", "work", Some(p));
    let old = filed(&c, "Old", Some(p));
    let trip = note(&c, "Trip", "work", Some(p));
    done(make_board(&c, trip, None, at(0)));
    dress(&c, p, a);
    let before = state(&c);
    let un = stopped_everywhere(&c, || unmake_board(&c, p, at(0)).map(|a| done(Ok(a))));
    // A plain note, its address the same; everything that was on it on its card's board.
    let t = row_of(&c, photos);
    assert_eq!((t.address.as_str(), t.place_id, t.away.as_deref(), get(&c, photos).archived), (address.as_str(), None, None, false));
    for id in [photos, a, trip] {
        assert_eq!(where_of(&c, id).unwrap(), format!("board:{hub}"));
    }
    assert_eq!((get(&c, old).board_id, where_of(&c, old).unwrap().as_str()), (Some(hub), "archive"));
    let side = crate::things::row(&c, "place_id = ?1", [p]).unwrap().unwrap();
    assert_eq!((side.away.as_deref(), side.note_id, find(&c, p).unwrap().kind.as_str()), (Some(TRASH), None, AWAY));
    assert!(un.things.iter().any(|t| t.address == side.address) && un.places.is_some());
    // Undo, Redo.
    let undone = back(&c, &un);
    assert_eq!(state(&c), before);
    back(&c, &undone);
    // A restart: the board's Wall, look and columns wait with it.
    start(&c, 0);
    assert_eq!((wall_rows(&c, p), db::get_setting(&c, "look_boards").unwrap()[p.to_string()].is_object()), (2, true));
    // Renamed meanwhile, then put back: a board again, under its name; its notes stay where they went.
    db::update_note(&c, &Note { title: "Portraits".into(), ..get(&c, photos) }).unwrap();
    let back_again = stopped_everywhere(&c, || put_back_away(&c, p, at(0)).map(|a| done(Ok(a))));
    let t = row_of(&c, photos);
    let b = find(&c, p).unwrap();
    assert_eq!((t.address.as_str(), t.place_id, b.kind.as_str(), b.name.as_str()), (address.as_str(), Some(p), "board", "Portraits"));
    assert_eq!((where_of(&c, photos).unwrap(), where_of(&c, a).unwrap(), wall_rows(&c, p)), (format!("board:{hub}"), format!("board:{hub}"), 2));
    assert!(crate::things::row(&c, "address = ?1", [&side.address]).unwrap().is_none(), "one row for both again");
    back(&c, &back_again);
    assert_eq!((row_of(&c, photos).place_id, find(&c, p).unwrap().kind.as_str()), (None, AWAY));
}

#[test]
fn a_board_put_back_finds_its_note_wherever_it_is_now() {
    let c = fresh();
    let made = |title: &str| {
        let n = note(&c, title, "work", None);
        done(make_board(&c, n, None, at(0)));
        let p = board(&c, n);
        done(unmake_board(&c, p, at(0)));
        (n, p)
    };
    // In the other space: the board goes to it, never the note to the board.
    let (n, p) = made("Moved");
    done(set_home(&c, &[n], &Home::Main { space: "personal".into() }, at(0)));
    done(put_back_away(&c, p, at(0)));
    assert_eq!((where_of(&c, n).unwrap().as_str(), get(&c, n).space.as_str(), find(&c, p).unwrap().space.as_str(), board(&c, n)), ("main", "personal", "personal", p));
    // Waiting in the Inbox: a board never waits, its card goes home.
    let (n, p) = made("Waits");
    done(set_home(&c, &[n], &Home::Inbox { space: "work".into() }, at(0)));
    done(put_back_away(&c, p, at(0)));
    assert_eq!((where_of(&c, n).unwrap(), waiting_count(&c)), (format!("home:{p}"), 0));
    // Put away, gone for good, or a board again since: the board comes back without it, and the
    // note is left as it is.
    let (n, p) = made("Deleted");
    crate::things::trash(&c, &[n], None, at(0)).unwrap();
    done(put_back_away(&c, p, at(0)));
    assert_eq!((where_of(&c, n).unwrap().as_str(), row_of(&c, n).place_id, find(&c, p).unwrap().kind.as_str()), ("trash", None, "board"));
    let (n, p) = made("Gone");
    db::delete_note(&c, n).unwrap();
    done(put_back_away(&c, p, at(0)));
    assert_eq!(find(&c, p).unwrap().kind, "board");
    let (n, p) = made("Again");
    done(make_board(&c, n, None, at(0)));
    let second = board(&c, n);
    done(put_back_away(&c, p, at(0)));
    assert_eq!((board(&c, n), find(&c, p).unwrap().kind.as_str()), (second, "board"));
    // A board that never had a note gets one, on the board beside.
    let bare = place(&c, "work", "board", None, "Bare");
    let a = note(&c, "A", "work", Some(bare));
    let un = done(unmake_board(&c, bare, at(0)));
    let own = un.notes.iter().find(|n| n.title == "Bare").expect("its note").id;
    assert_eq!((where_of(&c, own).unwrap().as_str(), where_of(&c, a).unwrap().as_str()), ("main", "main"));
    start(&c, 0);
    assert_eq!(where_of(&c, own).unwrap(), "main");
}

// ---- Put away, and back ----

#[test]
fn a_board_put_away_takes_its_notes_and_brings_back_those_only() {
    let c = fresh();
    let hub = place(&c, "work", "board", None, "Hub");
    let site = place(&c, "work", "board", None, "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    done(set_home(&c, &[own.id], &Home::Board { board: hub }, at(0)));
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    let (old, binned) = (filed(&c, "Old", Some(site)), note(&c, "Binned", "work", Some(site)));
    crate::things::trash(&c, &[binned], None, at(0)).unwrap();
    let task = db::create_item(&c, db::NewItem { note_id: a, kind: "task", text: "Call", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
    // The card of another board on it: that board stays, its card at home meanwhile.
    let trip = note(&c, "Trip", "work", Some(site));
    done(make_board(&c, trip, None, at(0)));
    let t = board(&c, trip);
    dress(&c, site, a);
    let before = state(&c);
    for how in [ARCHIVE, TRASH] {
        let away = stopped_everywhere(&c, || put_away_place(&c, site, how, true, at(0)).map(|a| done(Ok(a))));
        assert_eq!(away.quiet, [task.id], "its tasks are quiet");
        for id in [a, b] {
            assert_eq!(where_of(&c, id).unwrap(), format!("with:{site}"));
        }
        assert_eq!((where_of(&c, own.id).unwrap().as_str(), find(&c, site).unwrap().kind.as_str()), (how, AWAY));
        assert_eq!((where_of(&c, old).unwrap().as_str(), where_of(&c, binned).unwrap().as_str()), ("archive", "trash"), "put away before: on their own");
        assert_eq!((where_of(&c, trip).unwrap(), find(&c, t).unwrap().kind.as_str()), (format!("home:{t}"), "board"));
        assert!(done(put_away_place(&c, site, how, true, at(0))).undo.is_none(), "already there");
        // What an older Dobo sees: ordinary archived notes, at their real time.
        assert_eq!(get(&c, a).archived_at, Some(at(0).now));
        // A restart changes nothing; its Wall, look and columns are still there.
        let there = whole(&c);
        start(&c, 0);
        assert_eq!(whole(&c), there);
        let undone = back(&c, &away);
        assert_eq!(state(&c), before, "{how}: Undo");
        back(&c, &undone);
        let put = stopped_everywhere(&c, || put_back_away(&c, site, at(0)).map(|a| done(Ok(a))));
        assert_eq!(state(&c), before, "{how}: Put back");
        assert_eq!(wall_rows(&c, site), 2);
        back(&c, &put);
        assert_eq!(where_of(&c, a).unwrap(), format!("with:{site}"));
        done(put_back_away(&c, site, at(0)));
        assert!(done(put_back_away(&c, site, at(0))).undo.is_none(), "there already");
    }
}

#[test]
fn a_board_deleted_keeping_its_notes_sends_them_to_its_cards_board() {
    let c = fresh();
    let hub = place(&c, "work", "board", None, "Hub");
    let site = place(&c, "work", "board", None, "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    done(set_home(&c, &[own.id], &Home::Board { board: hub }, at(0)));
    let (a, old) = (note(&c, "A", "work", Some(site)), filed(&c, "Old", Some(site)));
    let trip = note(&c, "Trip", "work", Some(site));
    done(make_board(&c, trip, None, at(0)));
    let t = board(&c, trip);
    let before = state(&c);
    let away = stopped_everywhere(&c, || put_away_place(&c, site, TRASH, false, at(0)).map(|a| done(Ok(a))));
    assert_eq!((where_of(&c, a).unwrap(), get(&c, old).board_id, where_of(&c, own.id).unwrap().as_str()), (format!("board:{hub}"), Some(hub), "trash"));
    assert_eq!(where_of(&c, trip).unwrap(), format!("home:{t}"));
    let undone = back(&c, &away);
    assert_eq!(state(&c), before);
    back(&c, &undone);
    // Put back: its notes stay where they went; only Undo moves them.
    done(put_back_away(&c, site, at(0)));
    assert_eq!((where_of(&c, a).unwrap(), where_of(&c, own.id).unwrap(), where_of(&c, trip).unwrap()), (format!("board:{hub}"), format!("board:{hub}"), format!("board:{site}")));
    // No card elsewhere: the main board, as today.
    let bare = place(&c, "work", "board", None, "Bare");
    let b = note(&c, "B", "work", Some(bare));
    done(put_away_place(&c, bare, TRASH, false, at(0)));
    assert_eq!(where_of(&c, b).unwrap(), "main");
}

#[test]
fn archived_then_deleted_then_put_back_a_board_is_in_the_archive_again_with_its_notes() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    let a = note(&c, "A", "work", Some(site));
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let filed_away = state(&c);
    let binned = stopped_everywhere(&c, || put_away_place(&c, site, TRASH, true, at(5_000)).map(|a| done(Ok(a))));
    assert_eq!((where_of(&c, own.id).unwrap().as_str(), where_of(&c, a).unwrap()), ("trash", format!("with:{site}")));
    assert!(binned.quiet.is_empty(), "quiet already");
    let undone = back(&c, &binned);
    assert_eq!(state(&c), filed_away);
    back(&c, &undone);
    start(&c, 6_000);
    let put = done(put_back_away(&c, site, at(7_000)));
    assert_eq!(state(&c), filed_away, "in the Archive, as it was, its notes with it");
    back(&c, &put);
    assert_eq!(where_of(&c, own.id).unwrap(), "trash");
    done(put_back_away(&c, site, at(7_000)));
    // Restored from there: live, all of it.
    done(put_back_away(&c, site, at(8_000)));
    assert_eq!((where_of(&c, own.id).unwrap(), where_of(&c, a).unwrap()), (format!("home:{site}"), format!("board:{site}")));
    // Archived from the Trash: put it back first.
    done(put_away_place(&c, site, TRASH, true, at(9_000)));
    assert_eq!(why(put_away_place(&c, site, ARCHIVE, true, at(9_000)).unwrap()), "away");
}

/// Deleted from the Archive, its notes kept: they stay there, on their own.
#[test]
fn an_archived_board_deleted_keeping_its_notes_leaves_them_in_the_archive() {
    let c = fresh();
    let (hub, site) = (place(&c, "work", "board", None, "Hub"), place(&c, "work", "board", None, "Website"));
    let own = own_note(&c, site).unwrap().unwrap().0.id;
    done(set_home(&c, &[own], &Home::Board { board: hub }, at(0)));
    let a = note(&c, "A", "work", Some(site));
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let before = state(&c);
    let gone = stopped_everywhere(&c, || put_away_place(&c, site, TRASH, false, at(0)).map(|a| done(Ok(a))));
    assert_eq!((where_of(&c, a).unwrap().as_str(), get(&c, a).board_id, where_of(&c, own).unwrap().as_str()), ("archive", Some(hub), "trash"));
    back(&c, &gone);
    assert_eq!(state(&c), before);
}

/// Taken to the other space, a note called "Inbox" never takes the place of that space's Inbox.
#[test]
fn a_note_called_inbox_never_takes_the_other_spaces_place_with_its_board() {
    let c = in_memory();
    crate::ensure_inbox(&c, "work").unwrap();
    let site = place(&c, "work", "board", None, "Website");
    let n = note(&c, "Inbox", "work", Some(site));
    let inbox = crate::ensure_inbox(&c, "personal").unwrap();
    assert!(n < inbox);
    let before = state(&c);
    let moved = done(place_space(&c, site, "personal", at(0)));
    assert_eq!((db::inbox_of(&c, "personal").unwrap(), get(&c, n).title.as_str(), where_of(&c, n).unwrap()), (Some(inbox), "Inbox (2)", format!("board:{site}")));
    back(&c, &moved);
    assert_eq!(state(&c), before);
}

#[test]
fn an_undo_of_a_board_put_away_leaves_alone_what_changed_since() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    let away = done(put_away_place(&c, site, TRASH, true, at(0)));
    // One note taken out alone, and put on the main board since: it stays there.
    crate::things::untrash(&c, &[crate::things::Back { id: a, archived: false, archived_at: None }]).unwrap();
    assert_eq!(where_of(&c, a).unwrap(), "main", "its board is away");
    done(set_home(&c, &[a], &Home::Main { space: "work".into() }, at(0)));
    let undone = back(&c, &away);
    assert_eq!((where_of(&c, a).unwrap().as_str(), where_of(&c, b).unwrap()), ("main", format!("board:{site}")));
    back(&c, &undone);
    assert_eq!((where_of(&c, a).unwrap().as_str(), where_of(&c, b).unwrap()), ("main", format!("with:{site}")));
    // Put back by itself, then the old Undo: the board is here, nothing to take back.
    done(put_back_away(&c, site, at(0)));
    let same = whole(&c);
    assert!(back(&c, &away).undo.is_none());
    assert_eq!(whole(&c), same);
    // Deleted again later: the first step never takes back the second delete.
    done(put_away_place(&c, site, TRASH, true, at(60_000)));
    assert!(back(&c, &away).undo.is_none());
    assert_eq!(where_of(&c, b).unwrap(), format!("with:{site}"));
}

#[test]
fn thirty_days_in_the_trash_take_the_board_and_the_notes_that_left_with_it_only() {
    let c = fresh();
    crate::things::tick(&c, at(0));
    let (hub, site) = (place(&c, "work", "board", None, "Hub"), place(&c, "work", "board", None, "Website"));
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    let (old, elsewhere) = (filed(&c, "Old", Some(site)), note(&c, "Elsewhere", "work", Some(hub)));
    let trip = note(&c, "Trip", "work", Some(site));
    done(make_board(&c, trip, None, at(0)));
    let t = board(&c, trip);
    dress(&c, site, a);
    let later = TRASH_DAYS * DAY;
    done(put_away_place(&c, site, TRASH, true, at(1_000)));
    // One restored by an older Dobo meanwhile: it lives.
    c.execute("UPDATE notes SET archived = 0, archived_at = NULL WHERE id = ?1", [b]).unwrap();
    start(&c, 2_000);
    assert_eq!(where_of(&c, b).unwrap(), "main");
    // A second less than 30 days: all there.
    assert!(crate::things::at_start(&c, at(later), true).unwrap().is_empty());
    assert!(find(&c, site).is_some() && there(&c, a));
    // Stopped before its commit: nothing lost.
    let now = whole(&c);
    let tx = c.unchecked_transaction().unwrap();
    crate::things::at_start(&c, at(later + 1_000), true).unwrap();
    tx.rollback().unwrap();
    assert_eq!(whole(&c), now);
    // None after a choice on the recovery screen.
    crate::things::at_start(&c, at(later + 1_000), false).unwrap();
    assert!(find(&c, site).is_some());
    let gone = crate::things::at_start(&c, at(later + 1_000), true).unwrap();
    assert_eq!(gone.iter().copied().collect::<std::collections::BTreeSet<_>>(), [own.id, a].into());
    assert!(find(&c, site).is_none() && !there(&c, a) && !there(&c, own.id));
    assert!(crate::things::row(&c, "place_id = ?1", [site]).unwrap().is_none());
    // Archived earlier, restored, elsewhere, another board: all there.
    assert_eq!((where_of(&c, b).unwrap().as_str(), where_of(&c, old).unwrap().as_str(), where_of(&c, elsewhere).unwrap()), ("main", "archive", format!("board:{hub}")));
    assert_eq!((where_of(&c, trip).unwrap(), get(&c, trip).board_id), (format!("home:{t}"), Some(t)), "at home, never on the main board");
    assert_eq!((get(&c, old).board_id, get(&c, b).board_id), (None, None));
    // The next start clears its Wall, look and columns; the one after changes nothing.
    start(&c, later + 2_000);
    assert_eq!((wall_rows(&c, site), db::get_setting(&c, "look_boards").unwrap().as_object().unwrap().len()), (0, 0));
    assert_eq!(db::get_setting(&c, "board_steps").unwrap(), serde_json::json!({ "work:3": [4] }));
    let same = whole(&c);
    start(&c, later + 2_000);
    assert_eq!(whole(&c), same);
}

#[test]
fn a_board_side_30_days_in_the_trash_goes_and_its_note_never() {
    let c = fresh();
    crate::things::tick(&c, at(0));
    let photos = note(&c, "Photos", "work", None);
    done(make_board(&c, photos, None, at(0)));
    let p = board(&c, photos);
    done(unmake_board(&c, p, at(0)));
    let gone = start(&c, TRASH_DAYS * DAY + 1);
    assert!(gone.is_empty() && find(&c, p).is_none());
    assert_eq!((where_of(&c, photos).unwrap().as_str(), row_of(&c, photos).place_id), ("main", None));
    assert_eq!(why(put_back_away(&c, p, at(0)).unwrap()), "gone");
}

/// Dobo left open for weeks: the day turning empties the Trash of boards too.
#[test]
fn the_day_turning_takes_a_board_30_days_in_the_trash() {
    let c = fresh();
    crate::things::tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let a = note(&c, "A", "work", Some(site));
    done(put_away_place(&c, site, TRASH, true, at(0)));
    assert!(crate::things::tick(&c, at(29 * DAY)).is_empty());
    assert_eq!(crate::things::tick(&c, at(31 * DAY)), [a]);
    assert!(find(&c, site).is_none());
}

#[test]
fn a_board_dropped_for_good_shows_nowhere_comes_back_by_undo_and_goes_at_the_next_start() {
    let c = fresh();
    crate::things::tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    let (a, old) = (note(&c, "A", "work", Some(site)), filed(&c, "Old", Some(site)));
    assert_eq!(why(drop_away(&c, site, at(0)).unwrap()), "gone", "only from the Trash");
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    assert_eq!(why(drop_away(&c, site, at(0)).unwrap()), "gone");
    done(put_away_place(&c, site, TRASH, true, at(0)));
    let binned = state(&c);
    let gone = stopped_everywhere(&c, || drop_away(&c, site, at(0)).map(|a| done(Ok(a))));
    assert_eq!((where_of(&c, own.id).unwrap().as_str(), where_of(&c, a).unwrap()), ("gone", format!("with:{site}")));
    assert!(gone.things.iter().all(|t| t.away.as_deref() == Some(GONE)));
    assert_eq!(why(put_back_away(&c, site, at(0)).unwrap()), "gone");
    assert!(done(drop_away(&c, site, at(0))).undo.is_none());
    // The day turning never takes it (an Undo is still there), nor a start right after a choice on
    // the recovery screen.
    crate::things::tick(&c, at(2 * DAY));
    db::migrate(&c).unwrap();
    crate::things::at_start(&c, at(2 * DAY), false).unwrap();
    let undone = back(&c, &gone);
    assert_eq!(state(&c), binned);
    back(&c, &undone);
    let ids = start(&c, 2 * DAY + 1);
    assert_eq!(ids.len(), 2);
    assert!(find(&c, site).is_none() && !there(&c, a) && !there(&c, own.id));
    assert_eq!(where_of(&c, old).unwrap(), "archive");
}

#[test]
fn a_note_put_in_the_trash_out_of_an_archived_board_is_in_it_again_when_put_back() {
    let c = fresh();
    crate::things::tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let before = state(&c);
    let time = get(&c, a).archived_at;
    let put = |id: i64| crate::things::untrash(&c, &[crate::things::Back { id, archived: true, archived_at: time }]).unwrap();
    crate::things::trash(&c, &[a, b], None, at(1_000)).unwrap();
    assert_eq!(where_of(&c, a).unwrap(), "trash", "on its own there");
    start(&c, 1_000);
    put(a);
    put(b);
    assert_eq!(state(&c), before);
    // The board restored meanwhile: in the Archive on its own, never inside a board that is live.
    crate::things::trash(&c, &[b], None, at(1_000)).unwrap();
    done(put_back_away(&c, site, at(2_000)));
    put(b);
    assert_eq!((where_of(&c, a).unwrap(), where_of(&c, b).unwrap().as_str()), (format!("board:{site}"), "archive"));
}

// ---- The other space ----

#[test]
fn a_board_taken_to_the_other_space_takes_everything_both_ways() {
    let c = fresh();
    let studio = place(&c, "work", "folder", None, "Studio");
    let hub = place(&c, "work", "board", None, "Hub");
    let site = place(&c, "work", "board", Some(studio), "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    done(set_home(&c, &[own.id], &Home::Board { board: hub }, at(0)));
    let (a, old, binned) = (note(&c, "A", "work", Some(site)), filed(&c, "Old", Some(site)), note(&c, "Binned", "work", Some(site)));
    crate::things::trash(&c, &[binned], None, at(0)).unwrap();
    let trip = note(&c, "Trip", "work", Some(site));
    done(make_board(&c, trip, None, at(0)));
    let t = board(&c, trip);
    dress(&c, site, a);
    let before = state(&c);
    let rows = rows_as_text(&c, "SELECT * FROM wall_items ORDER BY id");
    let moved = stopped_everywhere(&c, || place_space(&c, site, "personal", at(0)).map(|a| done(Ok(a))));
    let p = find(&c, site).unwrap();
    assert_eq!((p.space.as_str(), p.parent_id), ("personal", None));
    for id in [own.id, a, old, binned] {
        assert_eq!((get(&c, id).space.as_str(), get(&c, id).board_id), ("personal", Some(site)), "{}", get(&c, id).title);
    }
    assert_eq!(where_of(&c, own.id).unwrap(), format!("home:{site}"));
    assert_eq!((get(&c, trip).space.as_str(), where_of(&c, trip).unwrap()), ("work", format!("home:{t}")), "another board stays");
    assert_eq!(db::get_setting(&c, "board_steps").unwrap(), serde_json::json!({ format!("personal@{site}:3"): [1, 2], format!("all@{site}:3"): [3], "work:3": [4] }));
    assert_eq!(moved.settings["board_steps"], db::get_setting(&c, "board_steps").unwrap());
    let there = whole(&c);
    start(&c, 0);
    assert_eq!(whole(&c), there, "a start finds nothing to make right");
    assert_eq!(rows_as_text(&c, "SELECT * FROM wall_items ORDER BY id"), rows);
    let undone = back(&c, &moved);
    assert_eq!(state(&c), before);
    back(&c, &undone);
    // Back, with a note put there since: it comes along. One taken off it since stays.
    let new = note(&c, "New", "personal", Some(site));
    done(set_home(&c, &[a], &Home::Main { space: "personal".into() }, at(0)));
    let undone = back(&c, &moved);
    assert_eq!((where_of(&c, new).unwrap(), get(&c, new).space.as_str()), (format!("board:{site}"), "work"));
    assert_eq!((where_of(&c, a).unwrap().as_str(), get(&c, a).space.as_str()), ("main", "personal"));
    back(&c, &undone);
    assert_eq!((get(&c, new).space.as_str(), where_of(&c, new).unwrap()), ("personal", format!("board:{site}")));
    assert!(done(place_space(&c, site, "personal", at(0))).undo.is_none(), "there already");
}

/// A card that is a board and a note on that board, moved at once to the other space: the note goes
/// twice (with the board, then where it was sent), and comes back through both.
#[test]
fn a_board_and_a_note_on_it_moved_at_once_come_back_where_they_were() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let own = own_note(&c, site).unwrap().unwrap().0.id;
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    for some in [[own, a], [a, own]] {
        let before = state(&c);
        let moved = done(set_home(&c, &some, &Home::Main { space: "personal".into() }, at(0)));
        assert_eq!((where_of(&c, a).unwrap().as_str(), where_of(&c, own).unwrap().as_str(), where_of(&c, b).unwrap()), ("main", "main", format!("board:{site}")));
        let after = state(&c);
        let undone = back(&c, &moved);
        assert_eq!(state(&c), before);
        let redone = back(&c, &undone);
        assert_eq!(state(&c), after);
        back(&c, &redone);
        assert_eq!(state(&c), before);
    }
}

/// A board's card put on a board of the other space since it was taken there: the Undo takes the
/// card home with its board, and the Redo puts it back on that board.
#[test]
fn a_card_brought_home_by_an_undo_goes_back_where_it_was_with_the_redo() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let own = own_note(&c, site).unwrap().unwrap().0.id;
    let trip = place(&c, "personal", "board", None, "Trip");
    let moved = done(place_space(&c, site, "personal", at(0)));
    done(set_home(&c, &[own], &Home::Board { board: trip }, at(0)));
    let before = state(&c);
    let undone = back(&c, &moved);
    assert_eq!((where_of(&c, own).unwrap(), get(&c, own).space.as_str()), (format!("home:{site}"), "work"));
    let redone = back(&c, &undone);
    assert_eq!(where_of(&c, own).unwrap(), format!("board:{trip}"));
    assert_eq!(state(&c), before);
    back(&c, &redone);
    assert_eq!(where_of(&c, own).unwrap(), format!("home:{site}"));
}

/// A board made a note again, the note archived or deleted since: the Undo leaves both as they are
/// (the board is still in the Trash), never a live board with a note put away.
#[test]
fn an_undo_never_joins_a_board_to_a_note_put_away_or_gone_since() {
    for gone in [false, true] {
        let c = fresh();
        let n = note(&c, "Photos", "work", None);
        done(make_board(&c, n, None, at(0)));
        let p = board(&c, n);
        let un = done(unmake_board(&c, p, at(0)));
        if gone {
            db::delete_note(&c, n).unwrap();
        } else {
            db::update_note(&c, &Note { archived: true, ..get(&c, n) }).unwrap();
        }
        let before = state(&c);
        assert!(back(&c, &un).undo.is_none());
        assert_eq!(state(&c), before);
    }
}

/// The order a board was given since is there again after an Undo and its Redo.
#[test]
fn a_boards_order_changed_since_comes_back_with_the_redo() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let moved = done(place_space(&c, site, "personal", at(0)));
    crate::places::move_to(&c, site, None, Some(7.5)).unwrap();
    let undone = back(&c, &moved);
    back(&c, &undone);
    assert_eq!(find(&c, site).unwrap().sort, 7.5);
}

/// A note live again by a save has no mark left, whoever gave it.
#[test]
fn a_note_saved_live_has_no_mark_of_the_archive_or_the_trash() {
    let c = fresh();
    let n = filed(&c, "Old", None);
    for away in [ARCHIVE, TRASH] {
        address_for(&c, &Ref::Note(n)).unwrap();
        c.execute("UPDATE things SET away = ?2, away_at = 5, away_with = NULL WHERE note_id = ?1", params![n, away]).unwrap();
        let was = get(&c, n);
        let saved = db::update_note(&c, &Note { archived: false, ..was.clone() }).unwrap();
        note_saved(&c, &was, &saved).unwrap();
        assert_eq!((where_of(&c, n).unwrap().as_str(), row_of(&c, n).away), ("main", None));
        db::update_note(&c, &Note { archived: true, ..saved }).unwrap();
    }
}

/// An Inbox that had a board (it took the place of another) stays in its space when the board goes
/// to the other one, and no change of that board ever takes it along after.
#[test]
fn an_inbox_left_behind_by_its_board_is_never_taken_along() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let first = db::inbox_of(&c, "work").unwrap().unwrap();
    let inbox = note(&c, "Inbox", "work", Some(site));
    db::delete_note(&c, first).unwrap();
    done(place_space(&c, site, "personal", at(0)));
    let stays = || assert_eq!((db::inbox_of(&c, "work").unwrap(), get(&c, inbox).space.as_str(), get(&c, inbox).archived), (Some(inbox), "work", false));
    stays();
    for with in [true, false] {
        let away = done(put_away_place(&c, site, TRASH, with, at(0)));
        stays();
        back(&c, &away);
    }
    let un = done(unmake_board(&c, site, at(0)));
    stays();
    back(&c, &un);
    let n = note(&c, "N", "personal", None);
    let made = done(make_board(&c, n, None, at(0)));
    c.execute("UPDATE notes SET board_id = ?2 WHERE id = ?1", [inbox, board(&c, n)]).unwrap();
    back(&c, &made);
    stays();
    crate::places::delete(&c, site).unwrap();
    stays();
}

/// A board put back, one of its notes made a board since, the Put back undone: the first is put
/// away again without it, and the new board stays, its card at home.
#[test]
fn a_note_made_a_board_since_isnt_put_away_again_with_its_old_board() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    for how in [ARCHIVE, TRASH] {
        done(put_away_place(&c, site, how, true, at(0)));
        let put = done(put_back_away(&c, site, at(0)));
        let made = done(make_board(&c, a, None, at(0)));
        let p = board(&c, a);
        let undone = back(&c, &put);
        assert_eq!((where_of(&c, a).unwrap(), row_of(&c, a).away, find(&c, p).unwrap().kind.as_str()), (format!("home:{p}"), None, "board"), "{how}");
        assert_eq!(where_of(&c, b).unwrap(), format!("with:{site}"));
        back(&c, &undone);
        back(&c, &made);
    }
}

/// So a plain note called "Inbox" moved there by itself. (In a space with none, it is its Inbox.)
#[test]
fn a_note_called_inbox_moved_alone_never_takes_the_other_spaces_place() {
    let c = in_memory();
    crate::ensure_inbox(&c, "work").unwrap();
    let n = note(&c, "Inbox", "work", None);
    let inbox = crate::ensure_inbox(&c, "personal").unwrap();
    let before = state(&c);
    for home in [Home::Main { space: "personal".into() }, Home::Inbox { space: "personal".into() }] {
        let moved = done(set_home(&c, &[n], &home, at(0)));
        assert_eq!((db::inbox_of(&c, "personal").unwrap(), get(&c, n).title.as_str()), (Some(inbox), "Inbox (2)"));
        back(&c, &moved);
        assert_eq!(state(&c), before);
    }
}

/// The old door too leaves an Inbox of the other space as it is, and its Undo finds it so.
#[test]
fn the_old_door_leaves_an_inbox_of_the_other_space_alone() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let first = db::inbox_of(&c, "work").unwrap().unwrap();
    let inbox = note(&c, "Inbox", "work", Some(site));
    db::delete_note(&c, first).unwrap();
    done(place_space(&c, site, "personal", at(0)));
    let before = state(&c);
    let gone = crate::places::delete(&c, site).unwrap();
    assert!(gone.notes.is_empty());
    crate::places::put_back(&c, &gone).unwrap();
    assert_eq!((state(&c), where_of(&c, inbox).unwrap().as_str()), (before, "inbox"));
}

#[test]
fn what_a_boards_command_refuses_is_refused_whole() {
    let c = fresh();
    let studio = place(&c, "work", "folder", None, "Studio");
    let site = place(&c, "work", "board", None, "Website");
    c.execute("INSERT INTO places (id, space, kind, name, created_at) VALUES (90, 'work', 'smart', 'Due', 0)", []).unwrap();
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let before = whole(&c);
    let l = at(0);
    for (id, code) in [(999, "gone"), (studio, "folder"), (90, "newer")] {
        assert_eq!(why(unmake_board(&c, id, l).unwrap()), code);
        assert_eq!(why(put_away_place(&c, id, TRASH, true, l).unwrap()), code);
        assert_eq!(why(put_back_away(&c, id, l).unwrap()), code);
        assert_eq!(why(drop_away(&c, id, l).unwrap()), code);
        assert_eq!(why(place_space(&c, id, "personal", l).unwrap()), code);
    }
    assert_eq!((why(unmake_board(&c, site, l).unwrap()), why(place_space(&c, site, "personal", l).unwrap())), ("away", "away"));
    assert!(put_away_place(&c, site, "elsewhere", true, l).is_err() && place_space(&c, site, "elsewhere", l).is_err());
    assert_eq!(whole(&c), before);
}

// ---- Names ----

#[test]
fn a_board_and_its_note_have_one_name_whichever_is_renamed() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    stopped_everywhere(&c, || crate::places::rename(&c, site, "Shop", None));
    assert_eq!((get(&c, own.id).title.as_str(), row_of(&c, own.id).last_name.as_str()), ("Shop", "Shop"));
    let save = |n: &Note| {
        let was = get(&c, own.id);
        let saved = db::update_note(&c, n).unwrap();
        note_saved(&c, &was, &saved)
    };
    let long = format!("Shop {}", "x".repeat(400));
    save(&Note { title: long.clone(), ..get(&c, own.id) }).unwrap();
    let name = find(&c, site).unwrap().name;
    assert_eq!((name.chars().count(), row_of(&c, own.id).last_name == long), (200, true));
    // Its name sent back as shown: the whole title stays.
    crate::places::rename(&c, site, &name, None).unwrap();
    assert_eq!(get(&c, own.id).title, long);
    save(&Note { title: "Work".into(), ..get(&c, own.id) }).unwrap();
    assert_eq!(find(&c, site).unwrap().name, "Work (2)");
    db::migrate(&c).unwrap();
    let before = whole(&c);
    start(&c, 0);
    assert_eq!(whole(&c), before, "nothing to make right");
    // "Inbox" would make it its space's Inbox: the note is refused it, the board's gives "Inbox (2)".
    let tx = c.unchecked_transaction().unwrap();
    assert!(save(&Note { title: "Inbox".into(), ..get(&c, own.id) }).is_err());
    tx.rollback().unwrap();
    crate::places::rename(&c, site, "Inbox", None).unwrap();
    assert_eq!(get(&c, own.id).title, "Inbox (2)");
    // A board called "Inbox" before it had a note.
    let trays = place(&c, "personal", "board", None, "Inbox");
    let (n, _, _) = own_note(&c, trays).unwrap().unwrap();
    assert_eq!((n.title.as_str(), where_of(&c, n.id).unwrap()), ("Inbox (2)", format!("home:{trays}")));
}

/// The same on the board (places.ts `shownName`, places.test.ts).
#[test]
fn a_board_shows_its_notes_title_as_the_page_has_it() {
    let cases: serde_json::Value = serde_json::from_str(include_str!("../../../../src/lib/places.cases.json")).unwrap();
    for s in cases["shown"].as_array().unwrap() {
        let (title, name) = (s["title"].as_str().unwrap(), s["name"].as_str().unwrap());
        assert_eq!(shown_name(title, s["space"].as_str().unwrap(), (!s["top"].as_bool().unwrap()).then_some(3)), name);
        assert!(agree(title, name), "{title:?} and {name:?}");
    }
}

#[test]
fn a_card_that_is_a_board_is_never_put_away_or_moved_to_the_other_space_alone() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let hub = place(&c, "work", "board", None, "Hub");
    let (own, _, _) = own_note(&c, site).unwrap().unwrap();
    let before = whole(&c);
    let save = |change: &dyn Fn(&mut Note)| -> Result<()> {
        let tx = c.unchecked_transaction().unwrap();
        let was = get(&c, own.id);
        let mut n = was.clone();
        change(&mut n);
        let saved = db::update_note(&c, &n)?;
        note_saved(&c, &was, &saved)?;
        tx.commit().map_err(err)
    };
    assert!(save(&|n| n.archived = true).is_err());
    assert!(save(&|n| n.space = "personal".into()).is_err());
    assert_eq!(whole(&c), before);
    save(&|n| n.board_id = Some(hub)).unwrap();
    assert_eq!(where_of(&c, own.id).unwrap(), format!("board:{hub}"));
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    assert!(save(&|n| n.archived = false).is_err(), "its board is put away");
    // A note that left with its board, restored alone by a save: live, on its own.
    done(put_back_away(&c, site, at(0)));
    let a = note(&c, "A", "work", Some(site));
    done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let was = get(&c, a);
    let saved = db::update_note(&c, &Note { archived: false, ..was.clone() }).unwrap();
    note_saved(&c, &was, &saved).unwrap();
    assert_eq!((where_of(&c, a).unwrap().as_str(), row_of(&c, a).away_with), ("main", None));
}

// ---- The old door ----

#[test]
fn a_board_with_its_own_note_deleted_by_the_old_door_is_whole_again_by_its_undo() {
    let c = fresh();
    let hub = place(&c, "work", "board", None, "Hub");
    let site = place(&c, "work", "board", None, "Website");
    let (own, t, _) = own_note(&c, site).unwrap().unwrap();
    let a = note(&c, "A", "work", Some(site));
    let before = state(&c);
    let gone = crate::places::delete(&c, site).unwrap();
    assert_eq!((where_of(&c, own.id).unwrap().as_str(), where_of(&c, a).unwrap().as_str(), row_of(&c, own.id).place_id), ("main", "main", None));
    assert_eq!(row_of(&c, own.id).address, t.address);
    // (As the page sends it back: through JSON.)
    let gone: crate::places::Deleted = serde_json::from_str(&serde_json::to_string(&gone).unwrap()).unwrap();
    crate::places::put_back(&c, &gone).unwrap();
    assert_eq!(state(&c), before);
    // Its card on a board: its notes go there, and come back from there.
    done(set_home(&c, &[own.id], &Home::Board { board: hub }, at(0)));
    let before = state(&c);
    let gone = crate::places::delete(&c, site).unwrap();
    assert_eq!((where_of(&c, a).unwrap(), where_of(&c, own.id).unwrap()), (format!("board:{hub}"), format!("board:{hub}")));
    let moved = note(&c, "Moved", "work", Some(hub));
    crate::places::put_back(&c, &gone).unwrap();
    assert_eq!(where_of(&c, moved).unwrap(), format!("board:{hub}"));
    db::delete_note(&c, moved).unwrap();
    assert_eq!(state(&c), before);
    // Sent to the Inbox since: left there, the board back without them.
    done(set_home(&c, &[own.id], &Home::Own, at(0)));
    let gone = crate::places::delete(&c, site).unwrap();
    done(set_home(&c, &[own.id, a], &Home::Inbox { space: "work".into() }, at(0)));
    crate::places::put_back(&c, &gone).unwrap();
    assert_eq!((where_of(&c, own.id).unwrap().as_str(), where_of(&c, a).unwrap().as_str(), waiting_count(&c)), ("inbox", "inbox", 2));
    assert!(find(&c, site).is_some());
}

// ---- Pinned, opened ----

#[test]
fn things_are_pinned_and_remember_when_they_were_opened() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let n = note(&c, "Dune", "work", None);
    let pin = |of: Ref, to: Option<f64>| match set_pin(&c, &of, to, at(0)).unwrap() {
        Answer::Yes { it, .. } => it,
        Answer::No { why, .. } => panic!("{why}"),
    };
    let p = pin(Ref::Place(site), Some(2.0));
    assert_eq!((p.mark.pin, p.mark.address == p.thing.address, p.thing.place_id), (Some(2.0), true, Some(site)));
    let m = mark_opened(&c, &Ref::Note(n), at(50)).unwrap().unwrap();
    assert_eq!((m.pin, m.opened_at), (None, Some(at(50).now)));
    assert_eq!(pin(Ref::Note(n), Some(1.5)).mark.opened_at, m.opened_at);
    assert_eq!(mark_opened(&c, &Ref::Note(n), at(90)).unwrap().unwrap().pin, Some(1.5));
    pin(Ref::Place(site), None);
    assert_eq!(marks(&c).unwrap().len(), 1, "nothing left to say");
    let inbox = db::inbox_of(&c, "work").unwrap().unwrap();
    assert_eq!(why(set_pin(&c, &Ref::Note(inbox), Some(1.0), at(0)).unwrap()), "inbox");
    assert_eq!(mark_opened(&c, &Ref::Note(999), at(0)).unwrap(), None);
    assert!(set_pin(&c, &Ref::Note(n), Some(f64::NAN), at(0)).is_err());
    // Put away and back, still pinned; gone for good, the next start drops it.
    crate::things::trash(&c, &[n], None, at(0)).unwrap();
    start(&c, 0);
    assert_eq!(marks(&c).unwrap().len(), 1);
    db::delete_note(&c, n).unwrap();
    start(&c, 0);
    assert!(marks(&c).unwrap().is_empty());
}
