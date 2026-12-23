// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What an older Dobo does with the vault's file, one thing at a time, and what this one finds.

use super::world::*;
use super::*;
use crate::db::Note;
use crate::pages;
use crate::things::{self, ARCHIVE, TRASH};
use crate::vault::{self, Home, Ref};

fn away(c: &Connection, place: i64, how: &str) {
    made(vault::put_away_place(c, place, how, true, at(T0)).unwrap());
}

fn kind(c: &Connection, place: i64) -> Option<String> {
    crate::places::find(c, place).unwrap().map(|p| p.kind)
}

fn exists(c: &Connection, id: i64) -> bool {
    db::get_note(c, id).is_ok()
}

#[test]
fn opened_and_used_for_days_everything_is_as_before() {
    for v in EVERY {
        let (w, c) = world();
        away(&c, w.plans, ARCHIVE);
        let before = whole(&c);
        assert_eq!(seen(&c, w.waits).unwrap(), "inbox");
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        // What it shows: waiting notes on the main board, a board's own note on its board, as
        // ordinary notes; a board put away nowhere, its notes in its Archive.
        assert_eq!((old.shows(w.waits), old.shows(w.photos_note), old.shows(w.a)), (Some(None), Some(Some(w.site)), Some(Some(w.site))), "{v:?}");
        assert_eq!(old.shows(w.plans_note), None);
        old.days(3).close();
        let c = open(&w.dir, T0 + 5 * DAY);
        same(&whole(&c), &before, &format!("{v:?}"));
        drop(c);
        back(&w.dir, T0 + 5 * DAY, "opened there");
    }
}

#[test]
fn a_waiting_note_put_on_a_board_there_waits_no_more() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        assert_eq!(vault::waiting_count(&c), 2);
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.put_on(w.waits, Some(w.hub));
        old.close();
        let c = back_with_all(&w.dir, T0 + 2 * DAY, &before, "put on a board there");
        assert_eq!((seen(&c, w.waits).unwrap(), seen(&c, w.waits_bare).unwrap().as_str(), vault::waiting_count(&c)), (format!("on {}", w.hub), "inbox", 1));
        home(&c, w.waits, Home::Main { space: "work".into() });
        assert_eq!(seen(&c, w.waits).unwrap(), "main", "never back in the Inbox");
    }
}

#[test]
fn one_note_of_a_board_put_away_restored_there_lives() {
    for v in EVERY {
        for how in [ARCHIVE, TRASH] {
            let when = format!("{v:?} {how}");
            let (w, c) = world();
            let before = holds(&c);
            away(&c, w.site, how);
            assert_eq!(seen(&c, w.a).unwrap(), format!("in {}", w.site));
            drop(c);
            let old = Old::start(v, &w.dir, T0 + DAY);
            old.restore(w.a);
            assert_eq!(old.shows(w.a), Some(None), "{when}: on its main board");
            old.days(1).close();
            let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &when);
            assert_eq!((seen(&c, w.a).unwrap().as_str(), seen(&c, w.b).unwrap()), ("main", format!("in {}", w.site)), "{when}");
            assert_eq!(things::of_note(&c, w.a).unwrap().unwrap().away_with, None, "{when}: what it left with is gone");
            assert_eq!(seen(&c, w.photos_note).unwrap(), "home", "{when}: another board's card never went with it");
            // Put back: it is on its board again, as its place says, with the others.
            made(vault::put_back_away(&c, w.site, at(T0)).unwrap());
            for n in [w.a, w.b, w.photos_note] {
                assert_eq!(seen(&c, n).unwrap(), format!("on {}", w.site), "{when}");
            }
        }
    }
}

/// Its purge, 30 days later: the board goes, never the note an older Dobo took out of it, nor the
/// one it took out and archived again, in the Archive on its own since.
#[test]
fn the_note_restored_there_outlives_the_board() {
    for v in EVERY {
        let (w, c) = world();
        away(&c, w.site, TRASH);
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.restore(w.a);
        old.restore(w.b);
        old.archive(w.b);
        old.close();
        let c = back(&w.dir, T0 + 2 * DAY, "restored there");
        assert_eq!(seen(&c, w.b).unwrap(), "archive", "{v:?}");
        let a = address(&c, Ref::Note(w.a));
        drop(c);
        let mut now = T0 + 2 * DAY;
        for _ in 0..35 {
            now += DAY;
            let c = open(&w.dir, now);
            things::tick(&c, Look { now: now + DAY / 2, run: now, mono: DAY / 2 });
        }
        let c = back(&w.dir, now + DAY, "30 days later");
        assert_eq!((kind(&c, w.site), exists(&c, w.site_note)), (None, false), "{v:?}: gone with the board");
        assert_eq!((seen(&c, w.a).unwrap().as_str(), pages::read(&c, w.a).unwrap().unwrap().address), ("main", a), "{v:?}");
        assert_eq!(seen(&c, w.b).unwrap(), "archive", "{v:?}");
        assert_eq!((seen(&c, w.old).unwrap().as_str(), seen(&c, w.photos_note).unwrap().as_str()), ("archive", "home"), "{v:?}: archived before, and another board's card");
    }
}

#[test]
fn a_put_away_boards_own_note_restored_there_brings_it_all_back() {
    for v in EVERY {
        for how in [ARCHIVE, TRASH] {
            let when = format!("{v:?} {how}");
            let (w, c) = world();
            let (before, all) = (holds(&c), whole(&c));
            away(&c, w.site, how);
            drop(c);
            let old = Old::start(v, &w.dir, T0 + DAY);
            // (In 1.5.4's Trash, "Put back" leaves a board's row alone: its Undo, or a note saved, doesn't.)
            old.save(w.site_note, None, None, Some(false));
            assert!(old.shows(w.site_note).is_some());
            old.days(1).close();
            let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &when);
            assert_eq!(kind(&c, w.site).as_deref(), Some("board"), "{when}");
            assert_eq!((seen(&c, w.site_note).unwrap(), seen(&c, w.a).unwrap(), seen(&c, w.b).unwrap()), (format!("on {}", w.hub), format!("on {}", w.site), format!("on {}", w.site)), "{when}");
            assert_eq!(seen(&c, w.old).unwrap(), "archive", "{when}: archived before, it stays there");
            // (As before it was put away: to the last row, its Wall, look and columns with it, but
            // for addresses.)
            let rest = |rows: &[String]| rows.iter().filter(|r| !r.starts_with("things:")).cloned().collect::<Vec<_>>();
            same(&rest(&whole(&c)), &rest(&all), &when);
        }
    }
}

#[test]
fn a_card_that_is_a_board_archived_or_deleted_there() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        let task = db::create_item(&c, db::NewItem { note_id: w.site_note, kind: "task", text: "Call", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id;
        drop(c);
        // Archived: the card goes there, the board stays. Live again here, at home.
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.archive(w.site_note);
        assert_eq!((old.shows(w.site_note), old.shows(w.a)), (None, Some(Some(w.site))));
        old.close();
        let c = back_with_all(&w.dir, T0 + 2 * DAY, &before, "archived there");
        assert_eq!((seen(&c, w.site_note).unwrap().as_str(), seen(&c, w.a).unwrap()), ("home", format!("on {}", w.site)), "{v:?}");
        drop(c);
        // Deleted: nothing in 1.5.4; for good in 1.5.3, its page then gets a new note of its own.
        let old = Old::start(v, &w.dir, T0 + 3 * DAY);
        old.delete(w.site_note);
        assert_eq!(ids(&old.c, "SELECT id FROM notes").contains(&w.site_note), v.trash());
        old.days(1).close();
        let c = back_with_all(&w.dir, T0 + 5 * DAY, &before, "deleted there");
        let t = things::row(&c, "place_id = ?1", [w.site]).unwrap().unwrap();
        let own = t.note_id.expect("its own note");
        assert_eq!((seen(&c, own).unwrap().as_str(), db::get_note(&c, own).unwrap().title.as_str(), kind(&c, w.site).as_deref()), ("home", "Website", Some("board")), "{v:?}");
        assert_eq!((own == w.site_note, db::get_item(&c, task).is_ok()), (v.trash(), v.trash()), "{v:?}: its tasks go with the note");
        assert!(pages::read_place(&c, w.site).unwrap().unwrap().doc.contains("The brief"));
    }
}

/// A board's own note deleted there (1.5.3's delete; 1.5.4's "Empty the Trash", which shows it) while
/// its board is put away.
#[test]
fn a_put_away_boards_own_note_deleted_there_is_made_again_put_away() {
    for v in EVERY {
        for how in [ARCHIVE, TRASH] {
            let when = format!("{v:?} {how}");
            let (w, c) = world();
            let before = holds(&c);
            away(&c, w.site, how);
            away(&c, w.linked, how);
            drop(c);
            let old = Old::start(v, &w.dir, T0 + DAY);
            old.delete_for_good(w.site_note);
            old.days(1).close();
            let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &when);
            let own = things::row(&c, "place_id = ?1", [w.site]).unwrap().unwrap().note_id.expect("made again");
            assert_eq!((seen(&c, own).unwrap().as_str(), seen(&c, w.a).unwrap(), kind(&c, w.site).as_deref()), (how, format!("in {}", w.site), Some(vault::AWAY)), "{when}");
            made(vault::put_back_away(&c, w.site, at(T0)).unwrap());
            made(vault::put_back_away(&c, w.linked, at(T0)).unwrap());
            assert_eq!((seen(&c, own).unwrap().as_str(), seen(&c, w.a).unwrap()), ("home", format!("on {}", w.site)), "{when}");
            sound(&c, &when);
        }
    }
}

#[test]
fn a_card_that_is_a_board_moved_to_the_other_space_there_comes_home() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        let there = crate::places::create(&c, "personal", "board", None, "There", None).unwrap().id;
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.to_space(w.site_note, "personal");
        old.put_on(w.photos_note, Some(there));
        old.days(1).close();
        let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, "moved there");
        for n in [w.site_note, w.photos_note] {
            assert_eq!((seen(&c, n).unwrap().as_str(), db::get_note(&c, n).unwrap().space.as_str()), ("home", "work"), "{v:?}");
        }
        // Another board of its space: where it was put.
        drop(c);
        let old = Old::start(v, &w.dir, T0 + 4 * DAY);
        old.put_on(w.photos_note, Some(w.hub));
        old.put_on(w.plans_note, None);
        old.close();
        let c = back_with_all(&w.dir, T0 + 5 * DAY, &before, "put on another board there");
        assert_eq!((seen(&c, w.photos_note).unwrap(), seen(&c, w.plans_note).unwrap().as_str()), (format!("on {}", w.hub), "main"), "{v:?}");
    }
}

/// 1.5.4 to 1.6.1 empty their Trash of what is 30 days old, a put-away board's notes with it.
#[test]
fn thirty_days_there_with_a_board_in_the_trash_lose_nothing_written() {
    let (w, c) = world();
    let before = holds(&c);
    away(&c, w.site, TRASH);
    let (a, b) = (address(&c, Ref::Note(w.a)), address(&c, Ref::Note(w.b)));
    things::trash(&c, &[w.waits], None, at(T0)).unwrap();
    let waits = address(&c, Ref::Note(w.waits));
    let plain = note(&c, "Nothing on it", "work", None);
    things::trash(&c, &[plain], None, at(T0)).unwrap();
    drop(c);
    let old = Old::start(V::V154, &w.dir, T0 + DAY).days(36);
    for n in [w.a, w.b, w.waits, plain] {
        assert!(!ids(&old.c, "SELECT id FROM notes").contains(&n), "it deletes it for good");
    }
    old.close();
    // (The board's own 30 days are over here too: it goes, with its note; its Wall, look and columns
    // at the start after.)
    open(&w.dir, T0 + 38 * DAY);
    let c = back(&w.dir, T0 + 39 * DAY, "30 days there");
    assert_eq!((kind(&c, w.site), exists(&c, plain)), (None, false));
    for (at, title) in [(&a, "A"), (&b, "B"), (&waits, "Paul")] {
        let n = note_at(&c, at);
        assert_eq!((db::get_note(&c, n).unwrap().title.as_str(), seen(&c, n).unwrap().as_str(), holds(&c).get(at)), (title, "trash", before.get(at)));
    }
    // Put back from there: both on the main board (B's board is gone; that Paul waited went with its row there).
    let (b, waits) = (note_at(&c, &b), note_at(&c, &waits));
    things::untrash(&c, &[b, waits].map(|id| things::Back { id, archived: false, archived_at: None })).unwrap();
    assert_eq!((seen(&c, b).unwrap().as_str(), seen(&c, waits).unwrap().as_str()), ("main", "main"));
    sound(&c, "put back");
}

#[test]
fn a_board_deleted_there_leaves_plain_notes_and_undone_is_whole() {
    for v in EVERY {
        for undo in [false, true] {
            let when = format!("{v:?}, undone: {undo}");
            let (w, c) = world();
            let (before, all) = (holds(&c), whole(&c));
            drop(c);
            let old = Old::start(v, &w.dir, T0 + DAY);
            for p in [w.site, w.plans, w.linked, w.books] {
                old.delete_place(p, undo);
            }
            if undo {
                old.close();
                let c = back_with_all(&w.dir, T0 + 2 * DAY, &before, &when);
                same(&whole(&c), &all, &when);
                continue;
            }
            assert_eq!((old.shows(w.a), old.shows(w.site_note)), (Some(None), Some(Some(w.hub))));
            old.days(1).close();
            let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &when);
            assert_eq!((kind(&c, w.site), seen(&c, w.site_note).unwrap(), seen(&c, w.a).unwrap().as_str()), (None, format!("on {}", w.hub), "main"), "{when}");
            assert_eq!((seen(&c, w.plans_note).unwrap().as_str(), seen(&c, w.old).unwrap().as_str()), ("main", "archive"), "{when}");
            for n in [w.site_note, w.plans_note] {
                assert_eq!(things::of_note(&c, n).unwrap().unwrap().place_id, None, "{when}: a plain note again");
            }
            let book = crate::kinds::kinds(&c).unwrap().into_iter().find(|k| k.name == "Book").unwrap();
            assert_eq!((book.place_id, book.gone_at), (None, None), "{when}: the kind stays, with no board");
            assert_eq!(seen(&c, w.dune).unwrap(), "main");
        }
    }
}

#[test]
fn what_is_written_or_filled_deleted_there_for_good_is_in_the_trash_here() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        let held = [w.a, w.b, w.old, w.dune, w.emma, w.waits, w.diary].map(|n| (address(&c, Ref::Note(n)), db::get_note(&c, n).unwrap()));
        let bare = address(&c, Ref::Note(w.bare));
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        for (_, n) in &held {
            old.delete(n.id);
        }
        old.delete(w.bare);
        old.delete(w.waits_bare);
        if v.trash() {
            old.empty_trash();
        }
        assert!(held.iter().all(|(_, n)| !ids(&old.c, "SELECT id FROM notes").contains(&n.id)));
        old.days(2).close();
        let c = back_with_all(&w.dir, T0 + 4 * DAY, &before, &format!("{v:?}"));
        for (a, was) in &held {
            let n = db::get_note(&c, note_at(&c, a)).unwrap();
            assert_eq!((seen(&c, n.id).unwrap().as_str(), &n.title, &n.space, n.board_id), ("trash", &was.title, &was.space, was.board_id), "{v:?}");
        }
        // With nothing on it, or its kind taken off and nothing filled: gone, as there.
        assert!(!exists(&c, w.bare) && !exists(&c, w.waits_bare) && vault::thing_at(&c, &bare).unwrap().is_none());
        // Put back: each where it was; Dune is in the Books' list, and linked from A's writing again (the line went with A's note).
        let backs: Vec<_> = held.iter().map(|(a, _)| things::Back { id: note_at(&c, a), archived: false, archived_at: None }).collect();
        things::untrash(&c, &backs).unwrap();
        let shown: Vec<_> = held.iter().map(|(a, _)| seen(&c, note_at(&c, a)).unwrap()).collect();
        // (1.5.4's start drops the mark of a note that waited, with its row: on the main board.)
        let (site, books, waited) = (format!("on {}", w.site), format!("on {}", w.books), if v == V::V153 { "inbox" } else { "main" });
        assert_eq!(shown, [&site, &site, &site, &books, &books, waited, "main"], "{v:?}");
        let linked = crate::links::linked_from(&c, &held[3].0).unwrap();
        assert_eq!(linked.iter().map(|l| (l.from, l.note, l.words.as_str())).collect::<Vec<_>>(), [("page", note_at(&c, &held[0].0), "As in Dune")], "{v:?}");
        assert_eq!(crate::kinds::details_of(&c, &Ref::Address(held[3].0.clone())).unwrap().unwrap().cells.len(), 3, "{v:?}: its pages, author, and what is worked out");
        sound(&c, "put back");
    }
}

/// Its "Empty the archive" with a board put away in it, then 1.5.4's "Empty the Trash".
#[test]
fn its_archive_emptied_with_a_board_in_it_loses_nothing_written() {
    for v in EVERY {
        for twice in [false, true] {
            let when = format!("{v:?}, its Trash too: {twice}");
            let (w, c) = world();
            let before = holds(&c);
            away(&c, w.site, ARCHIVE);
            let (a, old_one) = (address(&c, Ref::Note(w.a)), address(&c, Ref::Note(w.old)));
            drop(c);
            let old = Old::start(v, &w.dir, T0 + DAY);
            old.empty_archive();
            if twice && v.trash() {
                old.empty_trash();
            }
            old.days(1).close();
            let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &when);
            let own = things::row(&c, "place_id = ?1", [w.site]).unwrap().unwrap().note_id.unwrap();
            assert_eq!((kind(&c, w.site).as_deref(), seen(&c, own).unwrap().as_str()), (Some(vault::AWAY), "archive"), "{when}");
            for x in [&a, &old_one] {
                assert_eq!(seen(&c, note_at(&c, x)).unwrap(), "trash", "{when}");
            }
            // The board back, then the note put back: on it.
            made(vault::put_back_away(&c, w.site, at(T0)).unwrap());
            things::untrash(&c, &[things::Back { id: note_at(&c, &a), archived: false, archived_at: None }]).unwrap();
            assert_eq!((seen(&c, own).unwrap() == format!("on {}", w.hub) || v == V::V153, seen(&c, note_at(&c, &a)).unwrap()), (true, format!("on {}", w.site)), "{when}");
            sound(&c, &when);
        }
    }
}

#[test]
fn the_side_renamed_there_gives_its_name_to_the_other() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.rename(w.site_note, "New site");
        old.rename_board(w.plans, "Ideas");
        old.rename(w.photos_note, "Pictures");
        old.rename_board(w.photos, "Snaps");
        old.rename_board(w.linked, "Only linked");
        old.days(1).close();
        let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &format!("{v:?}"));
        let names = |p: i64, n: i64| (crate::places::find(&c, p).unwrap().unwrap().name, db::get_note(&c, n).unwrap().title);
        let two = |s: &str| (s.to_string(), s.to_string());
        assert_eq!((names(w.site, w.site_note), names(w.plans, w.plans_note)), (two("New site"), two("Ideas")), "{v:?}");
        assert_eq!(names(w.photos, w.photos_note), two("Pictures"), "{v:?}: both, the note's");
        assert_eq!(vault::thing_at(&c, &address(&c, Ref::Place(w.linked))).unwrap().unwrap().last_name, "Only linked");
    }
}

/// Names no older Dobo would give: a title longer than a board's name, two boards of one name.
#[test]
fn long_names_and_doubles_are_left_alone_there() {
    for v in EVERY {
        let (w, c) = world();
        let title = format!("Photos {}", "é".repeat(300));
        let n = note(&c, &title, "work", Some(w.hub));
        made(vault::make_board(&c, n, None, at(T0)).unwrap());
        let twin = note(&c, "Website", "work", Some(w.hub));
        made(vault::make_board(&c, twin, None, at(T0)).unwrap());
        let all = whole(&c);
        drop(c);
        Old::start(v, &w.dir, T0 + DAY).days(2).close();
        let c = back(&w.dir, T0 + 4 * DAY, &format!("{v:?}"));
        same(&whole(&c), &all, &format!("{v:?}"));
    }
}

/// A folder deleted there takes what it holds up a level, put-away boards too.
#[test]
fn a_folder_deleted_there_with_a_board_put_away_in_it() {
    for v in EVERY {
        for undo in [false, true] {
            let (w, c) = world();
            let before = holds(&c);
            let f = crate::places::create(&c, "work", "folder", None, "Studio", None).unwrap().id;
            for p in [w.site, w.plans] {
                crate::places::move_to(&c, p, Some(f), None).unwrap();
            }
            away(&c, w.site, ARCHIVE);
            drop(c);
            let old = Old::start(v, &w.dir, T0 + DAY);
            old.delete_place(f, undo);
            old.days(1).close();
            let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &format!("{v:?}"));
            made(vault::put_back_away(&c, w.site, at(T0)).unwrap());
            let at = |p: i64| crate::places::find(&c, p).unwrap().unwrap().parent_id;
            assert_eq!((at(w.site), at(w.plans)), if undo { (Some(f), Some(f)) } else { (None, None) }, "{v:?}");
            assert_eq!(seen(&c, w.a).unwrap(), format!("on {}", w.site));
        }
    }
}

/// Tasks ticked, added and deleted there, a note deleted and put back by its Undo: what is worked out
/// follows (`back` checks every result), the links of lines too.
#[test]
fn tasks_and_undo_there() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        let to = address(&c, Ref::Note(w.dune));
        let t = db::create_item(&c, db::NewItem { note_id: w.dune, kind: "task", text: "Read", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id;
        crate::calc::settle(&c, T0).unwrap();
        assert_eq!(crate::calc::studio::num(&c, &to, "Book.Left"), 413.0);
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.tick(t);
        old.new_task(w.dune, "Lend it");
        old.new_task(w.dune, "Ask for it back");
        old.delete_and_undo(w.a);
        old.delete_and_undo(w.site_note);
        old.delete_and_undo(w.waits);
        old.close();
        let c = back_with_all(&w.dir, T0 + 2 * DAY, &before, &format!("{v:?}"));
        assert_eq!(crate::calc::studio::num(&c, &to, "Book.Left"), 414.0, "{v:?}");
        assert_eq!((crate::links::line_links(&c).unwrap().len(), seen(&c, w.waits).unwrap().as_str()), (1, "inbox"), "{v:?}");
        assert_eq!(seen(&c, w.site_note).unwrap(), format!("on {}", w.hub));
        drop(c);
        let old = Old::start(v, &w.dir, T0 + 3 * DAY);
        old.delete_line(w.line);
        old.close();
        let c = back_with_all(&w.dir, T0 + 4 * DAY, &before, &format!("{v:?}"));
        assert!(crate::links::line_links(&c).unwrap().is_empty());
    }
}

/// Dune deleted there for good, then gone from the Trash here after 30 days: what linked to it says its name, and names nothing.
#[test]
fn a_linked_note_deleted_there_then_gone_here() {
    for v in EVERY {
        let (w, c) = world();
        let to = address(&c, Ref::Note(w.dune));
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.delete_for_good(w.dune);
        old.close();
        let c = back(&w.dir, T0 + 2 * DAY, "deleted there");
        let n = note_at(&c, &to);
        assert!(trashed(&c, n));
        assert_eq!(crate::links::linked_from(&c, &to).unwrap().len(), 2, "A's writing and its line still name it");
        c.execute("UPDATE things SET away_at = away_at - ?1 WHERE note_id = ?2", [31 * DAY, n]).unwrap();
        drop(c);
        open(&w.dir, T0 + 3 * DAY);
        let c = back(&w.dir, T0 + 4 * DAY, "gone here");
        assert!(vault::thing_at(&c, &to).unwrap().is_none());
        assert_eq!(crate::links::line_links(&c).unwrap()[0].name, "Dune");
        assert!(pages::read(&c, w.a).unwrap().unwrap().doc.contains(&to), "{v:?}");
        let left = |t: &str| c.query_row(&format!("SELECT COUNT(*) FROM {t} WHERE {} = ?1", if t == "detail_links" { "src" } else { "address" }), [&to], |r| r.get::<_, i64>(0)).unwrap();
        assert_eq!((left("details"), left("detail_links"), left("thing_marks"), left("pages")), (0, 0, 0, 0));
    }
}

/// A new board made there, its notes, a kind's board deleted: ordinary things beside the vault's.
#[test]
fn what_is_made_there_is_found_here() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        away(&c, w.site, TRASH);
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        let b = old.create_board("work", "Made there");
        old.put_on(w.waits_bare, Some(b));
        old.put_on(w.plans_note, Some(b));
        old.close();
        let c = back_with_all(&w.dir, T0 + 2 * DAY, &before, &format!("{v:?}"));
        for n in [w.waits_bare, w.plans_note] {
            assert_eq!(seen(&c, n).unwrap(), format!("on {b}"), "{v:?}");
        }
        assert_eq!(kind(&c, b).as_deref(), Some("board"));
        assert_ne!(b, w.site, "a board's id is never given twice");
    }
}

/// Its backup holds all of it but the pages' pictures; a backup made here is put back there, and
/// the one before it too.
#[test]
fn its_backups_and_its_restore_keep_the_vault() {
    for v in EVERY {
        let (w, c) = world();
        let before = holds(&c);
        away(&c, w.site, ARCHIVE);
        let all = whole(&c);
        // (The pages' own pictures: never cleaned up by a Dobo that doesn't know them.)
        let pics = w.dir.join(pages::PICTURES);
        std::fs::create_dir_all(&pics).unwrap();
        let pic = pics.join(format!("{}.png", "a".repeat(64)));
        std::fs::write(&pic, b"png").unwrap();
        std::fs::OpenOptions::new().write(true).open(&pic).unwrap().set_modified(std::time::SystemTime::now() - std::time::Duration::from_secs(90 * 86_400)).unwrap();
        // This Dobo's copy of the notes.
        let mine = w.dir.join("mine");
        std::fs::create_dir_all(&mine).unwrap();
        c.execute("VACUUM INTO ?1", [file(&mine).to_string_lossy().to_string()]).unwrap();
        drop(c);
        let mut old = Old::start(v, &w.dir, T0 + DAY);
        let theirs = old.back_up();
        for from in [&mine, &theirs] {
            for n in [w.a, w.dune, w.diary] {
                if old.shows(n).is_some() {
                    old.delete_for_good(n);
                }
            }
            old.delete_place(w.hub, false);
            old.restore_backup(from).unwrap_or_else(|e| panic!("{v:?}: {e}"));
        }
        old.days(1).close();
        assert!(pic.is_file(), "{v:?}");
        let c = back_with_all(&w.dir, T0 + 3 * DAY, &before, &format!("{v:?}"));
        same(&whole(&c), &all, &format!("{v:?}"));
    }
}

/// A card's colour (1.6.0's column on the notes) with the vault in the file, whichever came first.
#[test]
fn a_card_colour_stays_whichever_dobo_the_file_has_been_in() {
    let on = |c: &Connection, w: &World| [w.site_note, w.a, w.waits, w.old, w.dune].map(|n| colours(c)[&n].clone());
    for v in EVERY {
        // Changed there: renamed, moved, archived, restored, deleted and put back from its Trash.
        let (w, c) = world();
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        old.rename(w.site_note, "New site");
        old.put_on(w.waits, Some(w.hub));
        old.archive(w.a);
        old.restore(w.old);
        if v.trash() {
            old.delete(w.dune);
            old.restore(w.dune);
        }
        old.days(1).close();
        let c = back(&w.dir, T0 + 3 * DAY, &format!("{v:?}"));
        assert_eq!(on(&c, &w), COLOURED, "{v:?}");
        // Taken off here, or given here: the same there and back.
        db::update_note(&c, &Note { ground: String::new(), ..db::get_note(&c, w.a).unwrap() }).unwrap();
        db::update_note(&c, &Note { ground: "soft:Rose".into(), ..db::get_note(&c, w.diary).unwrap() }).unwrap();
        let left = colours(&c);
        drop(c);
        Old::start(v, &w.dir, T0 + 4 * DAY).days(1).close();
        assert_eq!(colours(&back(&w.dir, T0 + 6 * DAY, &format!("{v:?}"))), left, "{v:?}");
    }
    // 1.6.0's own, given there on this file, a note made there too.
    let (w, c) = world();
    drop(c);
    let old = Old::start(V::V160, &w.dir, T0 + DAY);
    old.colour(w.diary, "vivid:Coral");
    old.colour(w.a, "");
    old.delete_and_undo(w.dune);
    old.close();
    let c = back(&w.dir, T0 + 2 * DAY, "coloured in 1.6.0");
    assert_eq!((colours(&c)[&w.diary].as_str(), colours(&c)[&w.a].as_str(), colours(&c)[&w.dune].as_str()), ("vivid:Coral", "", COLOURED[4]));
}

/// The file in 1.6.0 first, then here; and one that had the vault before any card had a colour, then in
/// 1.6.0, then here: both open, hold the same, and take a colour.
#[test]
fn a_file_opens_with_the_vault_and_the_card_colours_added_in_either_order() {
    // 1.6.0's own file, never opened by a vault.
    let dir = std::env::temp_dir().join(format!("dobo-back-{}", db::test_tag()));
    std::fs::create_dir_all(&dir).unwrap();
    let old = Old::start(V::V160, &dir, T0);
    let n = v160::db::create_note(&old.c, "Urgent", "work", "soft", "Butter").unwrap().id;
    old.colour(n, "vivid:Coral");
    let board = old.create_board("work", "Website");
    old.put_on(n, Some(board));
    old.close();
    let c = back(&dir, T0 + DAY, "1.6.0's file");
    assert_eq!((colours(&c)[&n].as_str(), seen(&c, n).unwrap()), ("vivid:Coral", format!("on {board}")));
    write(&c, n, "Now with words", None);
    made(vault::make_board(&c, n, None, at(T0)).unwrap());
    assert_eq!(colours(&c)[&n], "vivid:Coral", "a card that is a board keeps its colour");
    let holds_ = holds(&c);
    drop(c);
    let old = Old::start(V::V160, &dir, T0 + 2 * DAY);
    old.colour(n, "soft:Sky");
    old.days(1).close();
    assert_eq!(colours(&back_with_all(&dir, T0 + 4 * DAY, &holds_, "there and back"))[&n], "soft:Sky");
    // The vault's file from before the column (its last on `notes`, as the older ones add theirs).
    for v in [V::V154, V::V160] {
        let (w, c) = world();
        c.execute_batch("ALTER TABLE notes DROP COLUMN ground").unwrap();
        let before = holds(&c);
        drop(c);
        let old = Old::start(v, &w.dir, T0 + DAY);
        if v == V::V160 {
            old.colour(w.a, "vivid:Coral");
        }
        old.close();
        let c = back_with_all(&w.dir, T0 + 2 * DAY, &before, &format!("{v:?}"));
        assert_eq!(colours(&c).iter().filter(|(_, g)| !g.is_empty()).map(|(n, g)| (*n, g.as_str())).collect::<Vec<_>>(), if v == V::V160 { vec![(w.a, "vivid:Coral")] } else { vec![] });
        let n = db::get_note(&c, w.b).unwrap();
        assert_eq!(db::update_note(&c, &Note { ground: "soft:Sage".into(), ..n }).unwrap().ground, "soft:Sage");
    }
}
