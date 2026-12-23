// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Anything, in any order: the vault's commands, their Undo and Redo (the last, or an older one),
//! what the page does by itself (a board's first words, a note taken out of a board put away, links
//! on lines) with its own Undos, what an older Dobo does to the file, and starts. After each, every
//! note shows somewhere, and none is gone but those put in the Trash 30 days ago or dropped for good.

use super::boards::{DAY, find, start};
use super::older::{archives, deletes_board, purges, restores, sql, starts, trashes, written};
use super::*;
use crate::things::{ARCHIVE, Back, TRASH, TRASH_DAYS};
use std::collections::BTreeSet;

/// The same numbers for the same seed, on every PC.
struct Rng(u64);

impl Rng {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as usize % n.max(1)
    }
    fn of<T: Clone>(&mut self, all: &[T]) -> Option<T> {
        if all.is_empty() { None } else { Some(all[self.below(all.len())].clone()) }
    }
    fn chance(&mut self, one_in: usize) -> bool {
        self.below(one_in) == 0
    }
}

/// `rows` (`state`), the time of what is about to go from the Trash as an Undo would give it back now
/// (things.rs `not_tonight`: a day there at least).
fn aged(rows: &[String], clock: i64) -> Vec<String> {
    let trash = format!("Text({:?})", TRASH.as_bytes());
    let one = |row: &String| {
        let mut parts: Vec<String> = row.split(" | ").map(String::from).collect();
        if parts.len() == 6
            && parts[3] == trash
            && let Some(at) = parts[4].strip_prefix("Integer(").and_then(|t| t.trim_end_matches(')').parse().ok())
        {
            parts[4] = format!("Integer({})", crate::things::not_tonight(at, clock));
        }
        parts.join(" | ")
    };
    // (Nor the name a link keeps beside its address: the last one seen.)
    let links = format!("Text({:?})", "line_links".as_bytes());
    let said = |row: String| if row.starts_with(&links) { row.rsplit_once(" | ").unwrap().0.to_string() } else { row };
    rows.iter().map(one).map(said).collect()
}

/// Everything as it was `then`.
fn same_as(c: &Connection, then: &[String], said: impl FnOnce() -> String) {
    let clock = crate::things::read_clock(c).unwrap().at;
    same(aged(&state(c), clock), &aged(then, clock), said);
}

/// The same state, or what differs.
fn same(now: Vec<String>, then: &[String], said: impl FnOnce() -> String) {
    let gone: Vec<&String> = then.iter().filter(|r| !now.contains(r)).collect();
    let new: Vec<&String> = now.iter().filter(|r| !then.contains(r)).collect();
    assert!(gone.is_empty() && new.is_empty(), "{}\nwas {gone:#?}\nis {new:#?}", said());
}

const SPACES: [&str; 2] = ["work", "personal"];

fn ids(c: &Connection, sql: &str) -> Vec<i64> {
    c.prepare(sql).unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
}

fn notes(c: &Connection) -> BTreeSet<i64> {
    ids(c, "SELECT id FROM notes").into_iter().collect()
}

/// Every note shows somewhere, in its board's space; a board and its note have one name; no two
/// Inboxes, and no row that says two things.
fn sound(c: &Connection, said: &str) {
    for id in notes(c) {
        where_of(c, id).unwrap_or_else(|e| panic!("{said}: {e}"));
        let n = get(c, id);
        // (A space's Inbox shows off any board: one it had stays written until the next start.)
        if let Some(b) = n.board_id.and_then(|b| find(c, b)).filter(|_| db::inbox_of(c, &n.space).unwrap() != Some(id)) {
            assert_eq!(b.space, n.space, "{said}: note {id} and its board in two spaces");
        }
    }
    for t in crate::things::list(c).unwrap() {
        let Some(p) = t.place_id.and_then(|p| find(c, p)) else { continue };
        if let Some(n) = t.note_id {
            let n = get(c, n);
            assert!(agree(&n.title, &p.name), "{said}: {:?} and {:?}", n.title, p.name);
            assert!(!t.waiting, "{said}: a board waits");
        }
        assert_eq!(p.kind == AWAY, t.away.is_some(), "{said}: board {} hidden or marked, not both", p.id);
        assert!(!crate::places::is_main(&p), "{said}: the main board's name");
    }
    crate::said::tests::right(c, said);
    let nowhere = ids(c, "SELECT place_id FROM kinds WHERE place_id IS NOT NULL AND place_id NOT IN (SELECT id FROM places)");
    assert!(nowhere.is_empty(), "{said}: a kind names a board that isn't there");
    for p in ids(c, "SELECT id FROM places WHERE kind = 'board-away'") {
        assert!(crate::things::row(c, "place_id = ?1", [p]).unwrap().is_some_and(|t| t.away.is_some()), "{said}: board {p} hidden with no mark");
    }
}

/// One of the vault's commands, at random. (None: nothing to do it to.)
fn command(c: &Connection, r: &mut Rng, l: Look) -> Option<(String, Answer<Changed>)> {
    let all: Vec<i64> = notes(c).into_iter().collect();
    let live = ids(c, "SELECT id FROM places WHERE kind = 'board'");
    let places = ids(c, "SELECT id FROM places WHERE kind <> 'folder'");
    let space = SPACES[r.below(2)];
    Some(match r.below(9) {
        0..=2 => {
            let some: Vec<i64> = (0..1 + r.below(3)).filter_map(|_| r.of(&all)).filter(|n| !get(c, *n).archived).collect();
            let home = match r.below(6) {
                0 => Home::Main { space: space.into() },
                1 => Home::Inbox { space: space.into() },
                2 => Home::Own,
                _ => Home::Board { board: r.of(&live)? },
            };
            if some.is_empty() {
                return None;
            }
            (format!("set_home {some:?} {home:?}"), set_home(c, &some, &home, l).unwrap())
        }
        3 => {
            let (n, f) = (r.of(&all)?, if r.chance(3) { r.of(&ids(c, "SELECT id FROM places WHERE kind = 'folder'")) } else { None });
            (format!("make_board {n} {f:?}"), make_board(c, n, f, l).unwrap())
        }
        4 => {
            let p = r.of(&places)?;
            (format!("unmake_board {p}"), unmake_board(c, p, l).unwrap())
        }
        5 => {
            let (p, how, with) = (r.of(&places)?, [ARCHIVE, TRASH][r.below(2)], !r.chance(3));
            (format!("put_away_place {p} {how} {with}"), put_away_place(c, p, how, with, l).unwrap())
        }
        6 => {
            let p = r.of(&ids(c, "SELECT id FROM places WHERE kind = 'board-away'"))?;
            (format!("put_back_away {p}"), put_back_away(c, p, l).unwrap())
        }
        7 if r.chance(3) => {
            let p = r.of(&places)?;
            (format!("drop_away {p}"), drop_away(c, p, l).unwrap())
        }
        _ => {
            let p = r.of(&places)?;
            (format!("place_space {p} {space}"), place_space(c, p, space, l).unwrap())
        }
    })
}

/// Words that link to a few things, for their names to be said (said.rs).
fn linking(c: &Connection, r: &mut Rng, note: i64) {
    let things: Vec<String> = crate::things::list(c).unwrap().into_iter().map(|t| t.address).collect();
    let to: Vec<String> = (0..1 + r.below(3)).filter_map(|_| r.of(&things)).collect();
    let rev = crate::pages::read(c, note).unwrap().map_or(0, |p| p.rev);
    crate::pages::save(c, note, rev, &crate::said::tests::linking(&to.iter().map(String::as_str).collect::<Vec<_>>()), 5).unwrap();
}

/// What the board does without the vault's commands.
fn todays(c: &Connection, r: &mut Rng, l: Look) -> String {
    let all: Vec<i64> = notes(c).into_iter().collect();
    let Some(id) = r.of(&all) else { return "nothing".into() };
    let n = get(c, id);
    let inbox = db::inbox_of(c, &n.space).unwrap() == Some(id);
    let names = ["Dune", "Work", "Shop", "Perso", "Inbox (2)", "Website"];
    match r.below(12) {
        7 | 8 => {
            // A board's first words, or its first task: a note of its own, by no step.
            let Some(p) = r.of(&ids(c, "SELECT id FROM places WHERE kind = 'board'")) else { return "nothing".into() };
            let own = own_note(c, p).unwrap().unwrap().0.id;
            if r.chance(2) {
                written(c, own);
            } else {
                linking(c, r, own);
            }
            format!("words on board {p}: note {own}")
        }
        9 => {
            // One note taken out of a board put away, then that undone, as the page does both.
            let inside = ids(c, "SELECT t.note_id FROM things t JOIN notes n ON n.id = t.note_id WHERE t.place_id IS NULL AND t.away IN ('trash', 'archive') AND json_extract(t.away_with, '$.with') IS NOT NULL");
            let Some(id) = r.of(&inside) else { return "nothing".into() };
            let (n, t, before) = (get(c, id), row_of(c, id), state(c));
            let filed = t.away.as_deref() == Some(ARCHIVE);
            if filed {
                crate::save_note(c, &Note { archived: false, archived_at: None, ..n.clone() }).unwrap();
            } else {
                crate::untrash_in(c, &[Back { id, archived: false, archived_at: None }]).unwrap();
            }
            where_of(c, id).unwrap();
            if r.chance(3) {
                return format!("{id} taken out of its board");
            }
            if filed {
                crate::save_note(c, &n).unwrap();
            } else {
                crate::trash_in(c, &[id], t.away_at, l).unwrap();
            }
            same_as(c, &before, || format!("{id} taken out of its board, undone"));
            format!("{id} taken out of its board and back")
        }
        10 => {
            let Some(p) = r.of(&ids(c, "SELECT id FROM places WHERE kind = 'board'")) else { return "nothing".into() };
            let (before, was, title) = (state(c), find(c, p).unwrap().name, own_of(c, p).unwrap().map(|n| get(c, n).title));
            if crate::places::rename(c, p, r.of(&names).unwrap(), None).is_ok() {
                crate::places::rename(c, p, &was, title.as_deref()).unwrap();
                same_as(c, &before, || format!("board {p} renamed, undone"));
            }
            format!("board {p} renamed and back")
        }
        11 => {
            let Some(item) = r.of(&ids(c, "SELECT id FROM items")) else { return "nothing".into() };
            let to = r.of(&crate::things::list(c).unwrap()).map(|t| t.address);
            let set = |dst: Option<&str>| crate::links::line_link_set(c, item, dst).unwrap().done().cloned();
            let Some(made) = set(to.as_deref().filter(|_| item % 4 > 0)) else { return "nothing".into() };
            if r.chance(2) {
                let (was, now) = (made.was.map(|l| l.dst), made.link.map(|l| l.dst));
                assert_eq!(set(was.as_deref()).expect("its Undo").link.map(|l| l.dst), was, "a link's Undo");
                assert_eq!(set(now.as_deref()).expect("its Redo").link.map(|l| l.dst), now, "a link's Redo");
            }
            format!("a link on line {item}")
        }
        0 => {
            let board = r.of(&ids(c, "SELECT id FROM places WHERE kind = 'board'"));
            let space = board.and_then(|b| find(c, b)).map_or(SPACES[r.below(2)].to_string(), |b| b.space);
            let made = note(c, "New", &space, board);
            if r.chance(3) {
                wait(c, made).unwrap();
            }
            match r.below(3) {
                0 => written(c, made),
                1 => linking(c, r, made),
                _ => {}
            }
            format!("a new note {made}")
        }
        1 => {
            crate::things::trash(c, &[id], None, l).unwrap();
            format!("trash {id}")
        }
        2 => {
            let was = crate::things::row(c, "note_id = ?1", [id]).unwrap().map(|t| Was::read(t.away_with.as_deref())).unwrap_or_default();
            let b = Back { id, archived: was.archived, archived_at: was.archived_at };
            crate::things::untrash(c, &[b]).unwrap();
            format!("untrash {id}")
        }
        3 | 4 if !inbox => {
            let mut to = n.clone();
            let what = if r.chance(2) {
                to.archived = !n.archived;
                "archived"
            } else {
                to.title = r.of(&names).unwrap().into();
                "title"
            };
            // (A note in the Trash isn't saved by the board: it is put back.)
            if crate::things::row(c, "note_id = ?1", [id]).unwrap().is_some_and(|t| [Some(TRASH), Some(crate::things::GONE)].contains(&t.away.as_deref())) {
                return "nothing".into();
            }
            let tx = c.unchecked_transaction().unwrap();
            let saved = db::update_note(c, &to).unwrap();
            let done = note_saved(c, &n, &saved).and_then(|_| crate::pages::refresh(c, id)).is_ok();
            if done { tx.commit().unwrap() } else { tx.rollback().unwrap() }
            format!("save {id}: {what} {done}")
        }
        5 => {
            let Some(p) = r.of(&ids(c, "SELECT id FROM places WHERE kind IN ('board', 'folder')")) else { return "nothing".into() };
            let name = r.of(&names).unwrap();
            let done = crate::places::rename(c, p, name, None).is_ok();
            format!("rename place {p} {name} {done}")
        }
        _ => {
            let Some(p) = r.of(&ids(c, "SELECT id FROM places WHERE kind IN ('board', 'folder')")) else { return "nothing".into() };
            let before = state(c);
            let gone = crate::places::delete(c, p).unwrap();
            if r.chance(2) {
                crate::places::put_back(c, &gone).unwrap();
                same_as(c, &before, || format!("the old door's Undo of {p}"));
                return format!("delete place {p} and back");
            }
            format!("delete place {p}")
        }
    }
}

/// What an older Dobo does; the notes restored (they must live), and those it deleted.
fn older(c: &Connection, r: &mut Rng, l: Look, restored: &mut BTreeSet<i64>, deleted: &mut BTreeSet<i64>) -> String {
    let all: Vec<i64> = notes(c).into_iter().collect();
    let Some(id) = r.of(&all) else { return "nothing".into() };
    let n = get(c, id);
    let boards = ids(c, "SELECT id FROM places WHERE kind = 'board'");
    match r.below(14) {
        12 => {
            // A folder deleted there: what it held goes up, with a free name (a board put away too).
            let Some(f) = r.of(&ids(c, "SELECT id FROM places WHERE kind = 'folder'")) else { return "nothing".into() };
            sql(
                c,
                "UPDATE places SET parent_id = NULL, name = name || CASE WHEN EXISTS(SELECT 1 FROM places o WHERE o.space = places.space AND o.parent_id IS NULL AND o.name = places.name)
                        OR lower(name) IN ('work', 'travail', 'personal', 'perso')
                    THEN ' (2)' ELSE '' END WHERE parent_id = ?1",
                [f],
            );
            sql(c, "DELETE FROM places WHERE id = ?1", [f]);
            format!("older: deletes folder {f}")
        }
        9 => {
            starts(c);
            "older: starts".into()
        }
        10 | 11 => {
            let back = r.chance(2);
            if db::inbox_of(c, &n.space).unwrap() != Some(id) {
                trashes(c, id, l.now + 7, back);
                if !back {
                    restored.remove(&id);
                }
            }
            format!("older: trashes {id}, back: {back}")
        }
        0 | 1 if n.archived => {
            restores(c, id);
            restored.insert(id);
            format!("older: restores {id}")
        }
        2 => {
            if db::inbox_of(c, &n.space).unwrap() != Some(id) {
                archives(c, id, l.now + 7);
                restored.remove(&id);
            }
            format!("older: archives {id}")
        }
        3 | 4 if !n.archived => {
            let space = SPACES[r.below(2)];
            sql(c, "UPDATE notes SET space = ?2, board_id = (SELECT id FROM places WHERE id = ?3 AND space = ?2) WHERE id = ?1", params![id, space, r.of(&boards)]);
            format!("older: moves {id}")
        }
        5 => {
            let Some(b) = r.of(&boards) else { return "nothing".into() };
            deletes_board(c, b);
            format!("older: deletes board {b}")
        }
        6 => {
            sql(c, "DELETE FROM notes WHERE id = ?1", [id]);
            deleted.insert(id);
            restored.remove(&id);
            format!("older: deletes {id}")
        }
        7 => {
            let Some(b) = r.of(&boards) else { return "nothing".into() };
            sql(c, "UPDATE places SET name = 'Renamed there' WHERE id = ?1", [b]);
            format!("older: renames board {b}")
        }
        _ => {
            let title = if r.chance(3) { "Inbox" } else { "Titled there" };
            if db::inbox_of(c, &n.space).unwrap() != Some(id) {
                sql(c, "UPDATE notes SET title = ?2 WHERE id = ?1", params![id, title]);
            }
            format!("older: titles {id} {title}")
        }
    }
}

/// A start: what it deletes was 30 days in the Trash, or dropped for good; what an older Dobo
/// restored is live; what it deleted with writing on it is in the Trash again; a second start
/// changes nothing.
fn a_start(c: &Connection, ms: i64, restored: &mut BTreeSet<i64>, said: &str) {
    db::migrate(c).unwrap();
    for id in restored.iter() {
        assert!(there_live(c, *id), "{said}: {id} was restored there");
    }
    let wrote = c.query_row("SELECT COUNT(*) FROM pages WHERE holds > 0 AND address NOT IN (SELECT address FROM things WHERE note_id IN (SELECT id FROM notes))", [], |r| r.get::<_, i64>(0)).unwrap();
    assert_eq!(wrote, 0, "{said}: writing with no note");
    let marks: std::collections::BTreeMap<i64, (Option<String>, Option<i64>)> = crate::things::list(c).unwrap().into_iter().filter_map(|t| Some((t.note_id?, (t.away, t.away_at)))).collect();
    let before = notes(c);
    let gone: BTreeSet<i64> = crate::things::at_start(c, at(ms), true).unwrap().into_iter().collect();
    let clock = crate::things::read_clock(c).unwrap().at;
    for id in &gone {
        let (away, when) = marks[id].clone();
        let due = away.as_deref() == Some(TRASH) && when.is_some_and(|w| w + TRASH_DAYS * DAY <= clock);
        assert!(due || away.as_deref() == Some(crate::things::GONE), "{said}: {id} purged early ({away:?})");
    }
    assert_eq!(before.difference(&notes(c)).copied().collect::<BTreeSet<_>>(), gone, "{said}: notes lost");
    sound(c, said);
    start(c, ms);
    let once = whole(c);
    start(c, ms);
    same(whole(c), &once, || format!("{said}: a second start changed something"));
    restored.clear();
}

fn there_live(c: &Connection, id: i64) -> bool {
    c.query_row("SELECT archived = 0 FROM notes WHERE id = ?1", [id], |r| r.get(0)).optional().unwrap().unwrap_or(false)
}

fn run(seed: u64, steps: usize) {
    let c = fresh();
    crate::said::watch(&c).unwrap();
    crate::things::tick(&c, at(0));
    let mut r = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
    for s in SPACES {
        let f = place(&c, s, "folder", None, "Studio");
        for (i, name) in ["Website", "Photos", "Hub"].iter().enumerate() {
            let b = place(&c, s, "board", (i == 1).then_some(f), name);
            for k in 0..3 {
                let n = note(&c, &format!("{name} {k}"), s, Some(b));
                db::create_item(&c, db::NewItem { note_id: n, kind: "task", text: "Call", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
                if k == 0 && i == 0 {
                    written(&c, n);
                }
            }
            if i < 2 {
                own_note(&c, b).unwrap();
            }
            if i == 1 {
                c.execute("INSERT INTO kinds (id, name, place_id) VALUES (?1, 'Book', ?2)", params![s, b]).unwrap();
            }
        }
        waiting(&c, "Waits", s);
    }
    let mut ms = 1_000;
    let mut steps_kept: Vec<Changed> = vec![];
    let mut story: Vec<String> = vec![];
    for i in 0..steps {
        ms += 1 + r.below(50_000) as i64;
        let count = notes(&c);
        let said = match r.below(12) {
            0..=5 => {
                let before = state(&c);
                match command(&c, &mut r, at(ms)) {
                    None => "nothing".into(),
                    Some((what, Answer::No { why, .. })) => {
                        assert_eq!(state(&c), before, "seed {seed}: {what} refused ({why}) and changed something");
                        format!("{what}: {why}")
                    }
                    Some((what, Answer::Yes { it, .. })) => {
                        let after = state(&c);
                        if it.undo.is_none() {
                            assert_eq!(after, before, "seed {seed}: {what}: no step, and something changed");
                        } else {
                            // (A board that had no note got one to be made one again: it stays, at home.)
                            let made = notes(&c) != count;
                            let undone = back(&c, &it);
                            if !made {
                                same_as(&c, &before, || format!("seed {seed}, step {i}:\n{}\n{what}, Undo", story.join("\n")));
                            }
                            let redone = back(&c, &undone);
                            same_as(&c, &after, || format!("seed {seed}, step {i}:\n{}\n{what}, Redo", story.join("\n")));
                            steps_kept.push(redone);
                        }
                        what
                    }
                }
            }
            6 if !steps_kept.is_empty() => {
                // An older step, whatever happened since.
                let k = r.below(steps_kept.len());
                let step = steps_kept.remove(k);
                if step.undo.is_some() {
                    // (Done again at once, it is as if nothing had been undone; then undone for good.)
                    let before = state(&c);
                    let undone = back(&c, &step);
                    let told = || format!("seed {seed}, step {i}:\n{}\n{:#?}\nan older Undo, then its Redo", story.join("\n"), step.undo);
                    if undone.undo.is_none() {
                        same_as(&c, &before, told);
                    } else {
                        let after = state(&c);
                        let redone = back(&c, &undone);
                        same_as(&c, &before, told);
                        assert!(redone.undo.is_some(), "{}", told());
                        let undone = back(&c, &redone);
                        same_as(&c, &after, || format!("seed {seed}, step {i}: an older Undo, its Redo, its Undo"));
                        steps_kept.push(undone);
                    }
                }
                format!("Undo of an older step {k}")
            }
            7 | 8 => todays(&c, &mut r, at(ms)),
            9 => {
                let (mut restored, mut deleted) = (BTreeSet::new(), BTreeSet::new());
                let mut what = vec![];
                for _ in 0..1 + r.below(4) {
                    what.push(older(&c, &mut r, at(ms), &mut restored, &mut deleted));
                }
                if r.chance(6) {
                    ms += 31 * DAY;
                    purges(&c, crate::things::read_clock(&c).unwrap().at + 31 * DAY);
                    what.push("older: 30 days".into());
                }
                let what = what.join(", ");
                story.push(what.clone());
                a_start(&c, ms, &mut restored, &format!("seed {seed}, step {i}:\n{}\n", story.join("\n")));
                // (After a start there is no Undo: its history is in memory only.)
                steps_kept.clear();
                "a start".into()
            }
            _ => {
                if r.chance(8) {
                    ms += 31 * DAY;
                }
                steps_kept.clear();
                a_start(&c, ms, &mut BTreeSet::new(), &format!("seed {seed}, step {i}:\n{}\n", story.join("\n")));
                "a start".into()
            }
        };
        story.push(said);
        for s in SPACES {
            crate::ensure_inbox(&c, s).unwrap();
        }
        sound(&c, &format!("seed {seed}, step {i}:\n{}\n", story.join("\n")));
    }
}

#[test]
fn whatever_is_done_in_whatever_order_no_note_is_hidden_or_lost() {
    for seed in 1..=40 {
        run(seed, 60);
    }
}

/// The same for longer, by hand: `cargo test -- --ignored --nocapture in_whatever_order_for_long`
/// (another set of seeds: the variable `SEEDS`, the first of them).
#[test]
#[ignore]
fn in_whatever_order_for_long() {
    let first: u64 = std::env::var("SEEDS").ok().and_then(|s| s.parse().ok()).unwrap_or(1000);
    std::thread::scope(|s| {
        for t in 0..8 {
            s.spawn(move || (first..first + 800).filter(|seed| seed % 8 == t).for_each(|seed| run(seed, 150)));
        }
    });
}
