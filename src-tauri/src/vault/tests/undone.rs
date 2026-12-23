// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! An Undo gives back exactly what was there, also where part of the story is no step of the
//! vault's: a board's first words, one note taken out of a board put away, a board's rename, a link
//! on a line, days gone by. Never a note hidden, or gone for good, that the person didn't put away.

use super::boards::{DAY, board, find, start, there};
use super::older::written;
use super::*;
use crate::things::{ARCHIVE, Back, GONE, TRASH, tick};

fn line(c: &Connection, n: i64, text: &str) -> i64 {
    db::create_item(c, db::NewItem { note_id: n, kind: "task", text, due_at: Some(at(5).now), parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id
}

fn address(c: &Connection, of: Ref) -> String {
    thing(address_for(c, &of).unwrap()).address
}

/// A kind whose board is `place`.
fn kind(c: &Connection, place: i64) -> String {
    let id = "a".repeat(32);
    c.execute("INSERT INTO kinds (id, name, place_id) VALUES (?1, 'Book', ?2)", params![id, place]).unwrap();
    id
}

fn named(c: &Connection) -> Option<i64> {
    c.query_row("SELECT place_id FROM kinds", [], |r| r.get(0)).unwrap()
}

fn live(id: i64) -> Back {
    Back { id, archived: false, archived_at: None }
}

/// The step of a change taken back at `ms`.
fn back_at(c: &Connection, changed: &Changed, ms: i64) -> Changed {
    done(undo(c, &changed.undo.as_ref().unwrap().what, at(ms)))
}

// ---- A board's own note, made by its first words ----

#[test]
fn a_boards_first_words_never_stay_behind_when_it_is_put_away_again() {
    for how in [ARCHIVE, TRASH] {
        let c = fresh();
        let p = place(&c, "work", "board", None, "Plans");
        let a = note(&c, "A", "work", Some(p));
        let before = state(&c);
        let away = done(put_away_place(&c, p, how, true, at(0)));
        let put = done(put_back_away(&c, p, at(1)));
        // Its first words and a task: a note of its own, by no step.
        let own = own_note(&c, p).unwrap().unwrap().0.id;
        written(&c, own);
        let task = line(&c, own, "Call");
        let wrote = state(&c);
        // The Put back undone: the note goes with its board, its task quiet.
        let undone = back(&c, &put);
        assert_eq!((where_of(&c, own).unwrap().as_str(), where_of(&c, a).unwrap()), (how, format!("with:{p}")));
        assert!(undone.quiet.contains(&task));
        assert!(db::timed_items(&c).unwrap().is_empty(), "nothing rings from a board put away");
        let hidden = state(&c);
        start(&c, 2);
        assert_eq!((find(&c, p).unwrap().kind.as_str(), where_of(&c, own).unwrap().as_str()), (AWAY, how), "a start leaves it there");
        // Done again: as it was with its words.
        let redone = back(&c, &undone);
        assert_eq!(state(&c), wrote);
        back(&c, &redone);
        assert_eq!(state(&c), hidden);
        // The step before it, which knew of no such note, brings it back as well.
        let all = back(&c, &away);
        assert_eq!((where_of(&c, own).unwrap(), where_of(&c, a).unwrap()), (format!("home:{p}"), format!("board:{p}")));
        assert_eq!(state(&c), wrote);
        assert!(before.iter().all(|r| wrote.contains(r)));
        // And its Redo takes both away again.
        back(&c, &all);
        assert_eq!(state(&c), hidden);
    }
    // Deleted, undone, written on, then Redo; dropped for good since.
    let c = fresh();
    let p = place(&c, "work", "board", None, "Plans");
    let away = done(put_away_place(&c, p, TRASH, true, at(0)));
    let undone = back(&c, &away);
    let own = own_note(&c, p).unwrap().unwrap().0.id;
    back(&c, &undone);
    assert_eq!(where_of(&c, own).unwrap(), TRASH);
    let gone = done(drop_away(&c, p, at(1)));
    assert_eq!(where_of(&c, own).unwrap(), GONE);
    back(&c, &gone);
    done(put_back_away(&c, p, at(2)));
    assert_eq!(where_of(&c, own).unwrap(), format!("home:{p}"));
}

// ---- One note taken out of a board put away ----

#[test]
fn a_note_restored_out_of_an_archived_board_is_inside_it_again_when_undone() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let a = note(&c, "A", "work", Some(site));
    let before = state(&c);
    let away = done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let filed = state(&c);
    let was = get(&c, a);
    let (now, _) = crate::save_note(&c, &Note { archived: false, archived_at: None, ..was.clone() }).unwrap();
    assert_eq!(where_of(&c, a).unwrap(), "main", "live, its board away");
    // Its Undo, as the page sends it: archived again, at the time it had.
    let (now, _) = crate::save_note(&c, &Note { archived: true, archived_at: was.archived_at, ..now }).unwrap();
    assert_eq!(state(&c), filed);
    // Once more, its title changed meanwhile: inside all the same.
    let (now, _) = crate::save_note(&c, &Note { archived: false, archived_at: None, title: "B".into(), ..now }).unwrap();
    crate::save_note(&c, &Note { archived: true, archived_at: was.archived_at, title: "A".into(), ..now }).unwrap();
    assert_eq!(state(&c), filed);
    back(&c, &away);
    assert_eq!(state(&c), before);
    // Archived by the person later, at another time: on its own.
    done(put_away_place(&c, site, ARCHIVE, true, at(10)));
    let n = get(&c, a);
    let (n, _) = crate::save_note(&c, &Note { archived: false, archived_at: None, ..n }).unwrap();
    crate::save_note(&c, &Note { archived: true, archived_at: Some(at(99).now), ..n }).unwrap();
    assert_eq!(where_of(&c, a).unwrap(), "archive");
}

#[test]
fn a_note_put_back_out_of_a_deleted_board_is_inside_it_again_when_undone() {
    let c = fresh();
    tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    line(&c, a, "Call");
    let before = state(&c);
    let away = done(put_away_place(&c, site, TRASH, true, at(0)));
    let gone = state(&c);
    let had = row_of(&c, a).away_at;
    crate::untrash_in(&c, &[live(a)]).unwrap();
    assert_eq!((where_of(&c, a).unwrap().as_str(), where_of(&c, b).unwrap()), ("main", format!("with:{site}")));
    let (quiet, told) = crate::trash_in(&c, &[a], had, at(5_000)).unwrap();
    assert_eq!((state(&c), quiet.len()), (gone, 1));
    assert!(told.things.iter().any(|t| t.note_id == Some(a) && Was::read(t.away_with.as_deref()).with.is_some()), "the page is told");
    // Both undone: all live, and nothing goes 30 days later.
    back(&c, &away);
    assert_eq!(state(&c), before);
    for d in 1..=31 {
        tick(&c, at(6_000 + d * DAY));
    }
    assert!(there(&c, a));
    // After the first Undo alone, Put back brings it too.
    done(put_away_place(&c, site, TRASH, true, at(40 * DAY)));
    let had = row_of(&c, a).away_at;
    crate::untrash_in(&c, &[live(a)]).unwrap();
    crate::trash_in(&c, &[a], had, at(40 * DAY + 1)).unwrap();
    done(put_back_away(&c, site, at(40 * DAY + 2)));
    assert_eq!(where_of(&c, a).unwrap(), format!("board:{site}"));
}

#[test]
fn a_note_taken_out_of_a_board_is_on_its_own_when_it_cant_be_inside_again() {
    // Deleted by the person, at a time of its own; its board put back since; on another board since.
    for what in ["later", "board back", "moved"] {
        let c = fresh();
        let (site, other) = (place(&c, "work", "board", None, "Website"), place(&c, "work", "board", None, "Other"));
        let a = note(&c, "A", "work", Some(site));
        done(put_away_place(&c, site, TRASH, true, at(0)));
        let had = row_of(&c, a).away_at;
        crate::untrash_in(&c, &[live(a)]).unwrap();
        let mut given = had;
        match what {
            "later" => given = None,
            "board back" => drop(done(put_back_away(&c, site, at(1)))),
            _ => drop(done(set_home(&c, &[a], &Home::Board { board: other }, at(1)))),
        }
        crate::trash_in(&c, &[a], given, at(2)).unwrap();
        assert_eq!(where_of(&c, a).unwrap(), TRASH, "{what}");
        crate::untrash_in(&c, &[live(a)]).unwrap();
        assert!(there(&c, a));
    }
}

/// Each time a note is taken out is remembered, not the last one alone: out of two boards, or twice
/// out of one, also when the PC's clock stood still between (its date put back).
#[test]
fn a_note_taken_out_of_boards_again_and_again_is_back_in_each_by_undo() {
    for how in [TRASH, ARCHIVE] {
        for (what, later) in [("two boards", 2_000), ("one board twice", 2_000), ("two boards, one time", 0)] {
            let c = fresh();
            tick(&c, at(0));
            let (a, b) = (place(&c, "work", "board", None, "First"), place(&c, "work", "board", None, "Second"));
            let n = note(&c, "N", "work", Some(a));
            let first = state(&c);
            let out = || {
                let (was, t) = (get(&c, n), row_of(&c, n).away_at);
                if how == TRASH {
                    crate::untrash_in(&c, &[live(n)]).unwrap();
                } else {
                    crate::save_note(&c, &Note { archived: false, archived_at: None, ..was.clone() }).unwrap();
                }
                (was.archived_at, t)
            };
            let again = |(filed, t): (Option<i64>, Option<i64>), ms: i64| {
                if how == TRASH {
                    crate::trash_in(&c, &[n], t, at(ms)).unwrap();
                } else {
                    let now = get(&c, n);
                    crate::save_note(&c, &Note { archived: true, archived_at: filed, ..now }).unwrap();
                }
            };
            let away_one = done(put_away_place(&c, a, how, true, at(0)));
            let one = out();
            let twice = what == "one board twice";
            let between = if twice { done(put_back_away(&c, a, at(later / 2))) } else { done(set_home(&c, &[n], &Home::Board { board: b }, at(later / 2))) };
            let away_two = done(put_away_place(&c, if twice { a } else { b }, how, true, at(later)));
            let two = out();
            assert_eq!(one == two, later == 0);
            // Ctrl+Z, all the way back.
            again(two, 3_000);
            back(&c, &away_two);
            back(&c, &between);
            again(one, 4_000);
            assert_eq!(where_of(&c, n).unwrap(), format!("with:{a}"), "{how}, {what}");
            back(&c, &away_one);
            assert_eq!(state(&c), first, "{how}, {what}");
            for d in 1..=31 {
                tick(&c, at(5_000 + d * DAY));
            }
            assert!(there(&c, n), "{how}, {what}: gone for good");
        }
    }
}

/// Deleted out of an archived board, put back once that board was live again, then all of it undone.
#[test]
fn a_note_deleted_out_of_an_archived_board_finds_it_again_when_all_is_undone() {
    let c = fresh();
    tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let a = note(&c, "A", "work", Some(site));
    let before = state(&c);
    let away = done(put_away_place(&c, site, ARCHIVE, true, at(0)));
    let filed = (state(&c), get(&c, a).archived_at);
    crate::trash_in(&c, &[a], None, at(1)).unwrap();
    let (deleted, had) = (state(&c), row_of(&c, a).away_at);
    let put = done(put_back_away(&c, site, at(2)));
    let out = Back { id: a, archived: true, archived_at: filed.1 };
    crate::untrash_in(&c, std::slice::from_ref(&out)).unwrap();
    assert_eq!(where_of(&c, a).unwrap(), "archive", "its board is live: in the Archive on its own");
    crate::trash_in(&c, &[a], had, at(3)).unwrap();
    back(&c, &put);
    assert_eq!(state(&c), deleted);
    crate::untrash_in(&c, &[out]).unwrap();
    assert_eq!(state(&c), filed.0);
    back(&c, &away);
    assert_eq!(state(&c), before);
}

// ---- A board renamed ----

#[test]
fn a_boards_rename_undone_gives_its_note_the_title_it_had() {
    for title in ["Work".to_string(), format!("Photos {}", "é".repeat(300)), String::new(), "Plain".into()] {
        let c = fresh();
        let folder = place(&c, "work", "folder", None, "Studio");
        let n = note(&c, &title, "work", None);
        done(make_board(&c, n, None, at(0)));
        let p = board(&c, n);
        let shown = find(&c, p).unwrap().name;
        let before = state(&c);
        crate::places::rename(&c, p, "Jobs", None).unwrap();
        crate::places::rename(&c, p, &shown, Some(&title)).unwrap();
        assert_eq!((get(&c, n).title.as_str(), state(&c)), (title.as_str(), before));
        // In a folder since, it still shows what it did there.
        crate::places::move_to(&c, p, Some(folder), None).unwrap();
        crate::places::rename(&c, p, "Jobs", None).unwrap();
        crate::places::rename(&c, p, &shown, Some(&title)).unwrap();
        assert_eq!((find(&c, p).unwrap().name, &get(&c, n).title), (shown.clone(), &title));
        crate::places::move_to(&c, p, None, None).unwrap();
    }
    // A title that isn't the name's: the name alone counts, as without one.
    let c = fresh();
    let p = place(&c, "work", "board", None, "Website");
    let own = own_note(&c, p).unwrap().unwrap().0.id;
    crate::places::rename(&c, p, "Shop", Some("Other")).unwrap();
    assert_eq!((find(&c, p).unwrap().name.as_str(), get(&c, own).title.as_str()), ("Shop", "Shop"));
    assert!(crate::places::rename(&c, p, "Work", Some("Work")).is_err(), "never the main board's");
}

// ---- Links on lines ----

#[test]
fn a_dead_link_taken_off_or_replaced_comes_back_by_undo_with_its_name() {
    use crate::links::{line_link_set, line_links};
    let c = fresh();
    let (n, dune, emma) = (note(&c, "List", "work", None), note(&c, "Dune", "work", None), note(&c, "Emma", "work", None));
    let l = line(&c, n, "Read it");
    let (to, other) = (address(&c, Ref::Note(dune)), address(&c, Ref::Note(emma)));
    line_link_set(&c, l, Some(&to)).unwrap();
    crate::remove_note(&c, dune, true, at(0)).unwrap();
    start(&c, 1_000);
    let before = line_links(&c).unwrap();
    assert_eq!(before[0].name, "Dune");
    for instead in [None, Some(other.as_str())] {
        let was = line_link_set(&c, l, instead).unwrap().done().unwrap().was.clone().unwrap();
        let again = line_link_set(&c, l, Some(&was.dst)).unwrap();
        assert_eq!(again.done().expect("its Undo").link, Some(was));
        assert_eq!(line_links(&c).unwrap(), before);
    }
    // On a line that never had it: refused, as ever.
    let l2 = line(&c, n, "And this");
    assert_eq!(why(line_link_set(&c, l2, Some(&to)).unwrap()), "gone");
    // A board dropped for good: the same until the next start.
    let p = place(&c, "work", "board", None, "Plans");
    let plans = address(&c, Ref::Place(p));
    line_link_set(&c, l2, Some(&plans)).unwrap();
    done(put_away_place(&c, p, TRASH, true, at(2_000)));
    done(drop_away(&c, p, at(2_001)));
    line_link_set(&c, l2, None).unwrap();
    assert_eq!(line_link_set(&c, l2, Some(&plans)).unwrap().done().unwrap().link.as_ref().unwrap().name, "Plans");
}

#[test]
fn a_dead_link_says_the_last_name_its_thing_had() {
    use crate::links::{line_link_set, line_links};
    let c = fresh();
    tick(&c, at(0));
    let n = note(&c, "List", "work", None);
    let [deleted, trashed, inside, there_, own] = ["One", "Two", "Three", "Four", "Five"].map(|t| note(&c, t, "work", None));
    let (p, bare, old_door) = (place(&c, "work", "board", None, "Six"), place(&c, "work", "board", None, "Seven"), place(&c, "work", "board", None, "Eight"));
    done(set_home(&c, &[inside], &Home::Board { board: p }, at(0)));
    done(make_board(&c, own, None, at(0)));
    let of = [Ref::Note(deleted), Ref::Note(trashed), Ref::Note(inside), Ref::Note(there_), Ref::Note(own), Ref::Place(p), Ref::Place(bare), Ref::Place(old_door)];
    let lines: Vec<i64> = of
        .iter()
        .map(|r| {
            let l = line(&c, n, "See");
            line_link_set(&c, l, Some(&address(&c, r.clone()))).unwrap();
            l
        })
        .collect();
    for (id, title) in [(deleted, "1"), (trashed, "2"), (inside, "3"), (there_, "4"), (own, "5")] {
        crate::save_note(&c, &Note { title: title.into(), ..get(&c, id) }).unwrap();
    }
    for (id, name) in [(p, "6"), (bare, "7"), (old_door, "8")] {
        crate::places::rename(&c, id, name, None).unwrap();
    }
    let own = board(&c, own);
    crate::remove_note(&c, deleted, true, at(1)).unwrap();
    crate::trash_in(&c, &[trashed], None, at(1)).unwrap();
    for b in [p, bare, own] {
        done(put_away_place(&c, b, TRASH, true, at(1)));
    }
    crate::places::delete(&c, old_door).unwrap();
    tick(&c, at(31 * DAY));
    // (One an older Dobo deleted, after a start here that saw its name.)
    start(&c, 31 * DAY);
    c.execute("DELETE FROM notes WHERE id = ?1", [there_]).unwrap();
    start(&c, 31 * DAY);
    let links = line_links(&c).unwrap();
    let said: Vec<&str> = lines.iter().map(|l| links.iter().find(|x| x.item_id == *l).unwrap().name.as_str()).collect();
    assert_eq!(said, ["1", "2", "3", "4", "5", "6", "7", "8"]);
    assert!([deleted, trashed, inside, there_].iter().all(|n| !there(&c, *n)));
}

/// A thing whose title was emptied before it went: its last words stay on the lines linked to it.
#[test]
fn a_dead_link_never_loses_its_last_words() {
    for title in ["", "  "] {
        let c = fresh();
        let (n, dune) = (note(&c, "List", "work", None), note(&c, "Dune", "work", None));
        let l = line(&c, n, "Read it");
        crate::links::line_link_set(&c, l, Some(&address(&c, Ref::Note(dune)))).unwrap();
        crate::save_note(&c, &Note { title: title.into(), ..get(&c, dune) }).unwrap();
        crate::remove_note(&c, dune, true, at(0)).unwrap();
        assert_eq!(crate::links::line_links(&c).unwrap()[0].name, "Dune");
    }
}

// ---- Days gone by ----

#[test]
fn what_an_undo_puts_in_the_trash_again_has_a_day_there_at_least() {
    let c = fresh();
    tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let (a, plain) = (note(&c, "A", "work", Some(site)), note(&c, "Plain", "work", None));
    let before = state(&c);
    let away = done(put_away_place(&c, site, TRASH, true, at(0)));
    let had = crate::trash_in(&c, &[plain], None, at(0)).unwrap().1.at;
    // Put back on the 29th day; that undone two days later, Dobo left open.
    let put = done(put_back_away(&c, site, at(29 * DAY)));
    crate::untrash_in(&c, &[live(plain)]).unwrap();
    tick(&c, at(31 * DAY));
    let undone = back_at(&c, &put, 31 * DAY);
    crate::trash_in(&c, &[plain], Some(had), at(31 * DAY)).unwrap();
    tick(&c, at(32 * DAY));
    assert!(there(&c, a) && there(&c, plain) && find(&c, site).is_some(), "two days live, one night in the Trash");
    assert_eq!(where_of(&c, a).unwrap(), format!("with:{site}"), "inside it still");
    // Its Redo, and the steps before it, still know it.
    let redone = back_at(&c, &undone, 32 * DAY);
    assert_eq!(where_of(&c, a).unwrap(), format!("board:{site}"));
    back_at(&c, &redone, 32 * DAY);
    back_at(&c, &away, 32 * DAY);
    crate::untrash_in(&c, &[live(plain)]).unwrap();
    assert_eq!(state(&c), before);
    // Left there: gone when its days are over.
    done(put_away_place(&c, site, TRASH, true, at(33 * DAY)));
    tick(&c, at(64 * DAY));
    assert!(!there(&c, a) && find(&c, site).is_none());
    // With days left, the time it first went in.
    let had = crate::trash_in(&c, &[plain], None, at(65 * DAY)).unwrap().1.at;
    crate::untrash_in(&c, &[live(plain)]).unwrap();
    assert_eq!(crate::trash_in(&c, &[plain], Some(had), at(75 * DAY)).unwrap().1.at, had);
}

/// The time moved on with the board: a note taken out of it before is inside it again all the same.
#[test]
fn a_note_is_inside_again_though_its_boards_days_moved_on() {
    let c = fresh();
    tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", Some(site)));
    done(put_away_place(&c, site, TRASH, true, at(0)));
    let had = row_of(&c, a).away_at;
    crate::untrash_in(&c, &[live(a)]).unwrap();
    let put = done(put_back_away(&c, site, at(29 * DAY)));
    back_at(&c, &put, 31 * DAY);
    crate::trash_in(&c, &[a], had, at(31 * DAY)).unwrap();
    assert_eq!((where_of(&c, a).unwrap(), where_of(&c, b).unwrap()), (format!("with:{site}"), format!("with:{site}")));
    assert_eq!(row_of(&c, a).away_at, row_of(&c, b).away_at);
    done(put_back_away(&c, site, at(31 * DAY)));
    assert_eq!(where_of(&c, a).unwrap(), format!("board:{site}"));
}

/// Deleted for good, then back by an Undo: in the Trash for a day at least, where a start finds it, on
/// its own when its board went meanwhile.
#[test]
fn a_note_deleted_for_good_and_back_is_in_the_trash_as_it_was() {
    let c = fresh();
    tick(&c, at(0));
    let site = place(&c, "work", "board", None, "Website");
    let (a, b) = (note(&c, "A", "work", Some(site)), note(&c, "B", "work", None));
    done(put_away_place(&c, site, TRASH, true, at(0)));
    let had = crate::trash_in(&c, &[b], None, at(0)).unwrap().1.at;
    let kept = [get(&c, a), get(&c, b)];
    // (Out and in again meanwhile, so at another archive time than the page's copy has.)
    crate::untrash_in(&c, &[live(b)]).unwrap();
    crate::trash_in(&c, &[b], Some(had), at(50)).unwrap();
    for id in [a, b] {
        crate::remove_note(&c, id, true, at(60)).unwrap();
    }
    tick(&c, at(31 * DAY));
    assert!(find(&c, site).is_none());
    crate::put_back(&c, &kept, &[], &[]).unwrap();
    for id in [a, b] {
        assert_eq!(where_of(&c, id).unwrap(), TRASH, "a note the Archive and the Trash both show, alone");
    }
    db::migrate(&c).unwrap();
    tick(&c, at(32 * DAY));
    for id in [a, b] {
        assert_eq!(where_of(&c, id).unwrap(), TRASH);
    }
}

/// A note moved onto a board that was deleted later, the move undone out of turn weeks after, then done
/// again: inside that board still, which kept its time.
#[test]
fn a_move_done_again_leaves_a_note_inside_the_board_deleted_since() {
    let c = fresh();
    tick(&c, at(0));
    let (from, site) = (place(&c, "work", "board", None, "From"), place(&c, "work", "board", None, "Website"));
    let a = note(&c, "A", "work", Some(from));
    let moved = done(set_home(&c, &[a], &Home::Board { board: site }, at(0)));
    done(put_away_place(&c, site, TRASH, true, at(0)));
    let before = state(&c);
    let undone = back_at(&c, &moved, 29 * DAY);
    back_at(&c, &undone, 29 * DAY);
    assert_eq!((where_of(&c, a).unwrap(), state(&c)), (format!("with:{site}"), before));
}

// ---- A folder put back ----

#[test]
fn a_folder_put_back_leaves_alone_what_was_renamed_or_moved_since() {
    let c = fresh();
    let f = place(&c, "work", "folder", None, "Studio");
    let [b, moved, kept] = ["Website", "Moved", "Kept"].map(|n| place(&c, "work", "board", Some(f), n));
    let sub = place(&c, "work", "folder", Some(f), "Old");
    let other = place(&c, "work", "folder", None, "Other");
    let own = own_note(&c, b).unwrap().unwrap().0.id;
    let gone = crate::places::delete(&c, f).unwrap();
    crate::save_note(&c, &Note { title: "Site".into(), ..get(&c, own) }).unwrap();
    crate::places::rename(&c, sub, "New", None).unwrap();
    crate::places::move_to(&c, moved, Some(other), None).unwrap();
    crate::places::put_back(&c, &gone).unwrap();
    let is = |id| find(&c, id).map(|p| (p.name, p.parent_id)).unwrap();
    assert_eq!((is(b), get(&c, own).title.as_str()), (("Site".into(), Some(f)), "Site"));
    assert_eq!((is(sub), is(moved), is(kept)), (("New".into(), Some(f)), ("Moved".into(), Some(other)), ("Kept".into(), Some(f))));
    // A name the delete gave is taken back.
    let a = place(&c, "work", "folder", None, "Same");
    let inner = place(&c, "work", "folder", Some(a), "Other");
    let before = state(&c);
    let gone = crate::places::delete(&c, a).unwrap();
    assert_eq!(find(&c, inner).unwrap().name, "Other (2)");
    crate::places::put_back(&c, &gone).unwrap();
    assert_eq!(state(&c), before);
}

// ---- A kind's board ----

#[test]
fn a_kind_never_names_a_board_that_isnt_there() {
    // "Make it a board" undone, a kind having taken that board since; its Redo gives it back.
    let c = fresh();
    let n = note(&c, "Books", "work", None);
    let made = done(make_board(&c, n, None, at(0)));
    let p = board(&c, n);
    let k = kind(&c, p);
    let undone = back(&c, &made);
    assert_eq!((named(&c), undone.kinds.iter().map(|x| (x.id.as_str(), x.place_id)).collect::<Vec<_>>()), (None, vec![(k.as_str(), None)]));
    let redone = back(&c, &undone);
    assert_eq!((named(&c), redone.kinds.len()), (Some(p), 1));
    // Another board given to the kind meanwhile: that one stays.
    let undone = back(&c, &redone);
    let other = place(&c, "work", "board", None, "Library");
    c.execute("UPDATE kinds SET place_id = ?1", [other]).unwrap();
    back(&c, &undone);
    assert_eq!(named(&c), Some(other));
    // The board 30 days in the Trash, Dobo left open.
    let c = fresh();
    tick(&c, at(0));
    let p = place(&c, "work", "board", None, "Books");
    kind(&c, p);
    done(put_away_place(&c, p, TRASH, false, at(0)));
    assert_eq!(named(&c), Some(p), "in the Trash, it may come back");
    tick(&c, at(31 * DAY));
    assert_eq!((find(&c, p), named(&c)), (None, None));
    // By the old door, and its Undo.
    let p = place(&c, "work", "board", None, "Books");
    c.execute("UPDATE kinds SET place_id = ?1", [p]).unwrap();
    let gone = crate::places::delete(&c, p).unwrap();
    assert_eq!(named(&c), None);
    crate::places::put_back(&c, &gone).unwrap();
    assert_eq!(named(&c), Some(p));
}

#[test]
fn a_kinds_board_never_takes_its_notes_along_they_wait_in_the_inbox() {
    for how in [ARCHIVE, TRASH] {
        for with_notes in [true, false] {
            let c = fresh();
            let shelf = place(&c, "work", "board", None, "Shelf");
            let p = place(&c, "work", "board", None, "Books");
            let own = own_note(&c, p).unwrap().unwrap().0.id;
            done(set_home(&c, &[own], &Home::Board { board: shelf }, at(0)));
            let (dune, emma) = (note(&c, "Dune", "work", Some(p)), super::boards::filed(&c, "Emma", Some(p)));
            let card = note(&c, "Series", "work", Some(p));
            done(make_board(&c, card, None, at(0)));
            kind(&c, p);
            let before = state(&c);
            let away = stopped_everywhere(&c, || put_away_place(&c, p, how, with_notes, at(1)).map(|a| done(Ok(a))));
            assert_eq!((where_of(&c, own).unwrap().as_str(), where_of(&c, dune).unwrap().as_str()), (how, "inbox"));
            assert_eq!((where_of(&c, emma).unwrap().as_str(), where_of(&c, card).unwrap()), ("archive", format!("home:{}", board(&c, card))));
            assert_eq!(waiting_count(&c), 1);
            let undone = back(&c, &away);
            assert_eq!(state(&c), before, "one step");
            back(&c, &undone);
            assert_eq!(where_of(&c, dune).unwrap(), "inbox");
        }
    }
    // A kind taken out: its board is as any other.
    let c = fresh();
    let p = place(&c, "work", "board", None, "Books");
    let dune = note(&c, "Dune", "work", Some(p));
    kind(&c, p);
    c.execute("UPDATE kinds SET gone_at = 5", []).unwrap();
    done(put_away_place(&c, p, TRASH, true, at(0)));
    assert_eq!(where_of(&c, dune).unwrap(), format!("with:{p}"));
}

/// A kind taken out, its board archived with its notes, the kind back: deleted from the Archive, the
/// board goes alone. Its notes stay there, and wait in the Inbox once restored.
#[test]
fn a_kinds_board_deleted_from_the_archive_leaves_its_notes_there() {
    for with_notes in [true, false] {
        let c = fresh();
        tick(&c, at(0));
        let (shelf, books) = (place(&c, "work", "board", None, "Shelf"), place(&c, "work", "board", None, "Books"));
        let own = own_note(&c, books).unwrap().unwrap().0.id;
        done(set_home(&c, &[own], &Home::Board { board: shelf }, at(0)));
        let dune = note(&c, "Dune", "work", Some(books));
        kind(&c, books);
        c.execute("UPDATE kinds SET gone_at = 5", []).unwrap();
        done(put_away_place(&c, books, ARCHIVE, true, at(1)));
        assert_eq!(where_of(&c, dune).unwrap(), format!("with:{books}"));
        c.execute("UPDATE kinds SET gone_at = NULL", []).unwrap();
        let before = state(&c);
        let away = stopped_everywhere(&c, || put_away_place(&c, books, TRASH, with_notes, at(2)).map(|a| done(Ok(a))));
        assert_eq!((where_of(&c, own).unwrap().as_str(), where_of(&c, dune).unwrap().as_str()), (TRASH, ARCHIVE));
        let undone = back(&c, &away);
        assert_eq!(state(&c), before, "one step");
        back(&c, &undone);
        let was = get(&c, dune);
        crate::save_note(&c, &Note { archived: false, archived_at: None, ..was }).unwrap();
        assert_eq!(where_of(&c, dune).unwrap(), "inbox");
        tick(&c, at(31 * DAY));
        start(&c, 31 * DAY);
        assert!(there(&c, dune) && !there(&c, own));
    }
}

// ---- What a run remembers is in no file ----

#[test]
fn what_the_run_remembers_is_never_in_the_notes_file() {
    let c = fresh();
    let site = place(&c, "work", "board", None, "Website");
    let a = note(&c, "A", "work", Some(site));
    done(put_away_place(&c, site, TRASH, true, at(0)));
    let had = row_of(&c, a).away_at;
    // Stopped before its commit: not remembered either.
    let tx = c.unchecked_transaction().unwrap();
    crate::things::untrash(&c, &[live(a)]).unwrap();
    tx.rollback().unwrap();
    assert_eq!(c.query_row("SELECT COUNT(*) FROM sqlite_temp_master WHERE name LIKE 'run_%'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    crate::untrash_in(&c, &[live(a)]).unwrap();
    assert_eq!(c.query_row("SELECT COUNT(*) FROM sqlite_master WHERE name LIKE 'run_%'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    assert_eq!(row_of(&c, a).away_with, None);
    crate::trash_in(&c, &[a], had, at(1)).unwrap();
    assert_eq!(where_of(&c, a).unwrap(), format!("with:{site}"));
}
