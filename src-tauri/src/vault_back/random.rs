// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Back and forth, at random: some changes here, then an older Dobo for a while doing anything it can
//! do, then here again, several times over. Each time nothing written or filled is lost, every note
//! shows somewhere, and a second start changes nothing.
//!
//! Longer, by hand: `DOBO_SEEDS=400 cargo test vault_back::random -- --nocapture`.

use super::world::*;
use super::*;
use crate::calc::studio::{self, Dice};
use crate::db::Note;
use crate::pages;
use crate::things::{self, ARCHIVE, TRASH};
use crate::vault::{self, Answer, Changed, Home, Step};
use serde_json::json;
use std::collections::BTreeMap;

const SPACES: [&str; 2] = ["work", "personal"];

fn one(d: &mut Dice, of: &[i64]) -> Option<i64> {
    (!of.is_empty()).then(|| *d.one(of))
}

/// A note's own Inbox aside: no Dobo archives, moves or deletes it.
fn notes(c: &Connection, which: &str) -> Vec<i64> {
    ids(c, &format!("SELECT id FROM notes WHERE ({which}) AND id NOT IN (SELECT id FROM ({})) ORDER BY id", db::FIRST_INBOXES))
}

fn places(c: &Connection, kind: &str) -> Vec<i64> {
    ids(c, &format!("SELECT id FROM places WHERE kind = '{kind}' ORDER BY id"))
}

/// One change here. What it was, and the step that takes it back.
fn here(c: &Connection, d: &mut Dice, last: &Option<Step>, n: usize) -> Option<(String, Option<Step>)> {
    let l = at(T0);
    let (live, boards, away) = (notes(c, "archived = 0"), places(c, "board"), places(c, vault::AWAY));
    let note_ = one(d, &live)?;
    let space = *d.one(&SPACES);
    let said = |what: String, a: Result<Answer<Changed>, String>| {
        let a = a.unwrap_or_else(|e| panic!("{what}: {e}"));
        Some((format!("{what}{}", if a.done().is_some() { "" } else { " (no)" }), a.done().and_then(|c| c.undo.clone())))
    };
    match d.roll(15) {
        0 | 1 => {
            let home = match d.roll(4) {
                0 => Home::Main { space: space.into() },
                1 => Home::Inbox { space: space.into() },
                _ => Home::Board { board: one(d, &boards)? },
            };
            said(format!("{note_} to {home:?}"), vault::set_home(c, &[note_], &home, l))
        }
        2 => said(format!("{note_} made a board"), vault::make_board(c, note_, None, l)),
        3 => {
            let p = one(d, &boards)?;
            said(format!("board {p} a note again"), vault::unmake_board(c, p, l))
        }
        4 | 5 => {
            let (p, how) = (one(d, &boards)?, *d.one(&[ARCHIVE, TRASH]));
            let with = d.chance(80);
            said(format!("board {p} in the {how}, its notes with it: {with}"), vault::put_away_place(c, p, how, with, l))
        }
        6 => {
            let p = one(d, &away)?;
            said(format!("board {p} put back"), vault::put_back_away(c, p, l))
        }
        7 => {
            let p = one(d, &boards)?;
            said(format!("board {p} to {space}"), vault::place_space(c, p, space, l))
        }
        8 => {
            let step = last.as_ref()?;
            said("the last one undone".into(), vault::undo(c, &step.what, l))
        }
        9 => {
            let made = note(c, &format!("New {n}"), space, None);
            if d.chance(60) {
                vault::wait(c, made).unwrap();
            }
            if d.chance(70) {
                write(c, made, &format!("Words {n}"), None);
            }
            Some((format!("{made} made"), None))
        }
        10 => {
            let p = one(d, &boards)?;
            let rev = pages::read_place(c, p).unwrap().map_or(0, |r| r.rev);
            pages::save_place(c, p, rev, &page(&format!("Board words {n}"), None), T0).unwrap();
            Some((format!("board {p} written"), None))
        }
        11 => {
            let kind = d.chance(70).then(|| studio::id("Book"));
            let done = studio::write(c, json!([{ "do": "give", "of": { "note": note_ }, "kind": kind }])).done().is_some();
            Some((format!("{note_} a {kind:?}: {done}"), None))
        }
        12 => {
            let some = notes(c, "1");
            let x = one(d, &some)?;
            things::trash(c, &[x], None, l).unwrap();
            Some((format!("{x} in the Trash"), None))
        }
        13 => {
            let ground = *d.one(&["", "vivid:Lemon", "soft:Rose", "custom:0"]);
            crate::save_note(c, &Note { ground: ground.into(), ..db::get_note(c, note_).unwrap() }).unwrap();
            Some((format!("{note_}'s card: {ground:?}"), None))
        }
        _ => {
            let n_ = db::get_note(c, note_).unwrap();
            crate::save_note(c, &Note { title: format!("Title {n}"), ..n_ }).unwrap();
            Some((format!("{note_} renamed"), None))
        }
    }
}

/// One thing an older Dobo does.
fn there(o: &Old, d: &mut Dice, n: usize) -> Option<String> {
    let c = &o.c;
    let (live, filed, boards) = (notes(c, "archived = 0"), notes(c, "archived <> 0"), places(c, "board"));
    let some = |d: &mut Dice| one(d, &live);
    Some(match d.roll(18) {
        0 | 1 => {
            let x = one(d, &filed)?;
            o.restore(x);
            format!("{x} restored")
        }
        2 => {
            // (An older step's Undo, or a note saved as it was: live whatever its mark.)
            let x = one(d, &filed)?;
            o.save(x, None, None, Some(false));
            format!("{x} live")
        }
        3 => {
            let x = some(d)?;
            o.archive(x);
            format!("{x} archived")
        }
        4 => {
            let x = some(d)?;
            o.rename(x, &format!("There {n}"));
            format!("{x} renamed")
        }
        5 => {
            let (x, space) = (some(d)?, *d.one(&SPACES));
            o.to_space(x, space);
            format!("{x} to {space}")
        }
        6 | 7 => {
            let (x, b) = (some(d)?, if d.chance(70) { Some(one(d, &boards)?) } else { None });
            o.put_on(x, b);
            format!("{x} on {b:?}")
        }
        8 => {
            let x = some(d)?;
            o.delete(x);
            format!("{x} deleted")
        }
        9 => {
            let x = one(d, &filed)?;
            o.delete_for_good(x);
            format!("{x} deleted for good")
        }
        10 if d.chance(30) => {
            o.empty_archive();
            "its Archive emptied".into()
        }
        11 if d.chance(50) => {
            o.empty_trash();
            "its Trash emptied".into()
        }
        12 => {
            let x = some(d)?;
            o.delete_and_undo(x);
            format!("{x} deleted and put back")
        }
        13 => {
            let b = one(d, &boards)?;
            o.rename_board(b, &format!("Board there {n}"));
            format!("board {b} renamed")
        }
        14 => {
            let (b, undo) = (one(d, &boards)?, d.chance(50));
            o.delete_place(b, undo);
            format!("board {b} deleted, undone: {undo}")
        }
        15 => format!("board {} made", o.create_board(d.one(&SPACES), &format!("Made there {n}"))),
        16 => {
            let x = some(d)?;
            let t = o.new_task(x, "There");
            if d.chance(50) {
                o.tick(t);
            }
            format!("a task on {x}")
        }
        17 if o.v == V::V160 => {
            let (x, ground) = (some(d)?, *d.one(&["", "vivid:Coral", "soft:Sky", "custom:2"]));
            o.colour(x, ground);
            format!("{x}'s card: {ground:?}")
        }
        _ => return None,
    })
}

/// What its 30 days may take: what is in the Trash, boards with what left with them.
fn in_the_trash(c: &Connection, address: &str) -> bool {
    let n = note_at(c, address);
    let of = |board: i64| things::row(c, "place_id = ?1", [board]).unwrap().is_some_and(|t| t.away.as_deref() == Some(TRASH));
    trashed(c, n) || seen(c, n).unwrap().strip_prefix("in ").is_some_and(|b| of(b.parse().unwrap()))
}

fn run(seed: u64) {
    let d = &mut Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let (w, mut c) = world();
    let (mut now, mut said, mut n) = (T0, vec![], 0);
    let mut last = None;
    for round in 0..8 {
        for _ in 0..d.roll(6) {
            n += 1;
            if let Some((what, undo)) = here(&c, d, &last, n) {
                // (What is no step of the history, a board's first words say, leaves the last one to undo.)
                if undo.is_some() {
                    last = undo;
                }
                said.push(format!("here: {what}"));
                sound(&c, &format!("seed {seed}\n{}", said.join("\n")));
            }
        }
        // (At their addresses: the notes may be others.)
        let before: BTreeMap<String, String> = holds(&c);
        let may_go: Vec<String> = before.keys().filter(|a| in_the_trash(&c, a)).cloned().collect();
        drop(c);
        let v = *d.one(&EVERY);
        now += DAY;
        said.push(format!("there: {v:?}"));
        let mut o = Old::start(v, &w.dir, now);
        for _ in 0..1 + d.roll(5) {
            n += 1;
            if let Some(what) = there(&o, d, n) {
                said.push(format!("there: {what}"));
            }
            if d.chance(20) {
                o = o.days(1);
                now += DAY;
            }
        }
        let month = round == 5 && d.chance(50);
        if month {
            said.push("there: 35 days".into());
            o = o.days(35);
            now += 35 * DAY;
        }
        let left = colours(&o.c);
        o.close();
        now += DAY;
        let when = format!("seed {seed}\n{}", said.join("\n"));
        if month {
            // (What goes for good at this start leaves its Wall until the next.)
            open(&w.dir, now);
        }
        c = back(&w.dir, now, &when);
        // (Each card in the colour it was left in, there or here.)
        for (id, ground) in colours(&c) {
            assert_eq!(left.get(&id).unwrap_or(&String::new()), &ground, "{when}\nnote {id}'s card");
        }
        let is = holds(&c);
        for (a, was) in &before {
            if month && may_go.contains(a) {
                continue;
            }
            // (Not how many details are filled: one fewer when what it linked to, holding nothing, was
            // deleted there, or went after its 30 days. `sound` counts them.)
            let of = |r: &String| r.split(" | ").enumerate().filter(|(i, _)| *i != 3).map(|(_, p)| p.to_string()).collect::<Vec<_>>();
            assert_eq!(is.get(a).map(of), Some(of(was)), "{when}\nlost or changed");
        }
        last = None;
    }
    drop(c);
    let _ = std::fs::remove_dir_all(&w.dir);
}

#[test]
fn back_and_forth_in_whatever_order() {
    let seeds: u64 = std::env::var("DOBO_SEEDS").ok().and_then(|s| s.parse().ok()).unwrap_or(16);
    let from: u64 = std::env::var("DOBO_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or(1);
    let next = std::sync::atomic::AtomicU64::new(from);
    std::thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| {
                loop {
                    let seed = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                    if seed >= from + seeds {
                        break;
                    }
                    run(seed);
                }
            });
        }
    });
}
