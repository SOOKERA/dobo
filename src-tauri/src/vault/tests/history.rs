// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The page's whole history at random, taken back from the last step to the first and done again,
//! with the steps the page makes itself (a note saved, put in the Trash and back, deleted for good,
//! a board renamed or moved, a folder deleted, a line's link) among the vault's own:
//! - each Undo gives back exactly what was there before that change, each Redo what was there after
//!   it, and then a start changes nothing;
//! - with what is in no history in between (a board's first words, new notes, ten days at a time):
//!   no note is ever hidden, nor gone for good less than a day after it was live.
//!
//! Longer, by hand: `STORIES=3000 TURNS=45 cargo test vault::tests::history -- --nocapture`.

use super::boards::find;
use super::older::{sql, written};
use super::*;
use crate::things::{ARCHIVE, Back, DAY, TRASH};
use std::collections::BTreeMap;

struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Rng {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as usize % n.max(1)
    }
    fn of<T: Clone>(&mut self, all: &[T]) -> Option<T> {
        if all.is_empty() { None } else { Some(all[self.below(all.len())].clone()) }
    }
}

const SPACES: [&str; 2] = ["work", "personal"];

fn ids(c: &Connection, sql: &str) -> Vec<i64> {
    c.prepare(sql).unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
}

/// "Text([65, 66])" as "AB", a row at a time.
fn readable(row: &str) -> String {
    let part = |p: &str| match p.strip_prefix("Text([").and_then(|p| p.strip_suffix("])")) {
        Some(b) => String::from_utf8_lossy(&b.split(", ").filter_map(|x| x.parse::<u8>().ok()).collect::<Vec<_>>()).into_owned(),
        None => p.into(),
    };
    row.split(" | ").map(part).collect::<Vec<_>>().join(" | ")
}

/// Everything (`state`), but a page's copy of its note's name and place, and the name a link keeps
/// beside its address, which is the last one seen.
fn now_is(c: &Connection) -> Vec<String> {
    let mut all: Vec<String> = state(c).iter().map(|r| readable(r)).filter(|r| !r.starts_with("pages | ") && !r.starts_with("line_links | ")).collect();
    all.extend(rows_as_text(c, "SELECT 'a link', item_id, dst FROM line_links ORDER BY item_id").iter().map(|r| readable(r)));
    all
}

fn differs(now: &[String], then: &[String]) -> Option<String> {
    let gone: Vec<&String> = then.iter().filter(|r| !now.contains(r)).collect();
    let new: Vec<&String> = now.iter().filter(|r| !then.contains(r)).collect();
    (!gone.is_empty() || !new.is_empty()).then(|| format!("should be {gone:#?}\nis {new:#?}"))
}

/// A step of the history, as the page keeps it.
#[derive(Clone)]
enum Way {
    Vault(Step),
    Save { prev: Note, next: Note },
    Trash { prev: Vec<Note>, at: i64 },
    Untrash { id: i64, at: i64, back: Back },
    Delete { notes: Vec<Note>, items: Vec<db::Item> },
    Name { place: i64, was: (String, Option<String>), now: String },
    Move { place: i64, was: (Option<i64>, f64), now: (Option<i64>, f64) },
    Folder(crate::places::Deleted),
    Link { item: i64, was: Option<String>, now: Option<String> },
}

/// What differs from `from` to `to` written on the note as it is now (store.svelte.ts `revertNote`).
fn put_keys(c: &Connection, from: &Note, to: &Note) -> Result<()> {
    let Ok(mut n) = db::get_note(c, to.id) else { return Ok(()) };
    if from.title != to.title {
        n.title = to.title.clone();
    }
    if from.archived != to.archived {
        (n.archived, n.archived_at) = (to.archived, to.archived_at);
    }
    if from.space != to.space {
        (n.space, n.board_id) = (to.space.clone(), to.board_id);
    }
    crate::save_note(c, &n).map(|_| ())
}

fn turn(c: &Connection, step: &mut Way, undo: bool, l: Look) -> Result<()> {
    match step {
        Way::Vault(s) => match super::undo(c, &s.what, l)? {
            Answer::Yes { it: Changed { undo: Some(next), .. }, .. } => *s = next,
            other => return Err(format!("nothing taken back: {:?}", other.done().is_some())),
        },
        Way::Save { prev, next } => put_keys(c, if undo { next } else { prev }, if undo { prev } else { next })?,
        Way::Trash { prev, at } => {
            if undo {
                let backs: Vec<Back> = prev.iter().map(|n| Back { id: n.id, archived: n.archived, archived_at: n.archived_at }).collect();
                crate::untrash_in(c, &backs)?;
            } else {
                crate::trash_in(c, &prev.iter().map(|n| n.id).collect::<Vec<_>>(), Some(*at), l)?;
            }
        }
        Way::Untrash { id, at, back } => {
            if undo {
                crate::trash_in(c, &[*id], Some(*at), l)?;
            } else {
                crate::untrash_in(c, std::slice::from_ref(back))?;
            }
        }
        Way::Delete { notes, items } => {
            if undo {
                crate::put_back(c, notes, items, &[])?;
            } else {
                for n in notes {
                    crate::remove_note(c, n.id, true, l)?;
                }
            }
        }
        Way::Name { place, was, now } => {
            if undo {
                crate::places::rename(c, *place, &was.0, was.1.as_deref())?;
            } else {
                crate::places::rename(c, *place, now, None)?;
            }
        }
        Way::Move { place, was, now } => {
            let to = if undo { was } else { now };
            crate::places::move_to(c, *place, to.0, Some(to.1))?;
        }
        Way::Folder(d) => {
            if undo {
                crate::places::put_back(c, d)?;
            } else {
                *d = crate::places::delete(c, d.place.id)?;
            }
        }
        Way::Link { item, was, now } => {
            if let Answer::No { why, .. } = crate::links::line_link_set(c, *item, if undo { was.as_deref() } else { now.as_deref() })? {
                return Err(why.into());
            }
        }
    }
    Ok(())
}

/// The archive time a note put in the Trash again gets is the PC's of that moment: as the first one,
/// so that what is compared is all the same.
fn at_first(c: &Connection, id: i64) -> i64 {
    Was::read(row_of(c, id).away_with.as_deref()).archived_at.unwrap() - at(0).now
}

type Made = Option<(String, Way, Option<i64>)>;

/// One change of the page's, at random: what it was, its step, and the moment its Redo needs.
fn change(c: &Connection, r: &mut Rng, l: Look) -> Made {
    let inboxes: Vec<i64> = SPACES.iter().filter_map(|s| db::inbox_of(c, s).unwrap()).collect();
    let all: Vec<i64> = ids(c, "SELECT id FROM notes").into_iter().filter(|i| !inboxes.contains(i)).collect();
    let live: Vec<i64> = all.iter().copied().filter(|i| !get(c, *i).archived).collect();
    let in_trash: Vec<i64> =
        all.iter().copied().filter(|i| crate::things::row(c, "note_id = ?1 AND place_id IS NULL AND away = 'trash'", [*i]).unwrap().is_some()).collect();
    let put_away = |i: i64| crate::things::row(c, "note_id = ?1 AND away IN ('trash', 'gone')", [i]).unwrap().is_some();
    let boards = ids(c, "SELECT id FROM places WHERE kind = 'board'");
    let away = ids(c, "SELECT id FROM places WHERE kind = 'board-away'");
    let folders = ids(c, "SELECT id FROM places WHERE kind = 'folder'");
    let space = SPACES[r.below(2)];
    let names = ["Dune", "Work", "Perso", "Inbox", "Website", "Travail"];
    let step = |what: String, a: Result<Answer<Changed>>| -> Made { a.unwrap().done().and_then(|c| c.undo.clone()).map(|s| (what, Way::Vault(s), None)) };
    match r.below(21) {
        0..=2 => {
            let some: Vec<i64> = (0..1 + r.below(3)).filter_map(|_| r.of(&live)).collect();
            let home = match r.below(6) {
                0 => Home::Main { space: space.into() },
                1 => Home::Inbox { space: space.into() },
                2 => Home::Own,
                _ => Home::Board { board: r.of(&boards)? },
            };
            step(format!("set_home {some:?} {home:?}"), set_home(c, &some, &home, l))
        }
        3 | 4 => {
            let (n, f) = (r.of(&live)?, if r.below(3) == 0 { r.of(&folders) } else { None });
            step(format!("make_board {n} {f:?}"), make_board(c, n, f, l))
        }
        5 => {
            let p = r.of(&boards)?;
            // (One that had no note keeps the one it is given.)
            own_of(c, p).unwrap()?;
            step(format!("unmake_board {p}"), unmake_board(c, p, l))
        }
        6 | 7 => {
            let (p, how, with) = (r.of(&[boards, away].concat())?, [ARCHIVE, TRASH][r.below(2)], r.below(3) > 0);
            step(format!("put_away_place {p} {how} {with}"), put_away_place(c, p, how, with, l))
        }
        8 | 9 => {
            let p = r.of(&away)?;
            step(format!("put_back_away {p}"), put_back_away(c, p, l))
        }
        10 => {
            let p = r.of(&away)?;
            step(format!("drop_away {p}"), drop_away(c, p, l))
        }
        11 => {
            let p = r.of(&boards)?;
            step(format!("place_space {p} {space}"), place_space(c, p, space, l))
        }
        12 | 13 => {
            // A note's title, space, or the Archive, in or out, also out of a board there.
            let n = get(c, r.of(&all)?);
            if put_away(n.id) {
                return None;
            }
            let of_board = stands_for_board(c, n.id).unwrap();
            let mut to = n.clone();
            match r.below(4) {
                0 if !n.archived => {
                    to.title = r.of(&names)?.into();
                    // (Never one that would become its space's Inbox: the page asks first.)
                    if to.title == "Inbox" && db::inbox_of(c, &n.space).unwrap().is_none_or(|i| n.id < i) {
                        return None;
                    }
                }
                1 if !n.archived && !of_board && n.space != space && n.title != "Inbox" => (to.space, to.board_id) = (space.into(), None),
                _ => (to.archived, to.archived_at) = (!n.archived, None),
            }
            let next = crate::save_note(c, &to).ok()?.0;
            let same = (&n.title, n.archived, &n.space) == (&next.title, next.archived, &next.space);
            (!same).then(|| (format!("save {}: {:?} to {:?}, archived {} to {}, to {}", n.id, n.title, next.title, n.archived, next.archived, next.space), Way::Save { prev: n, next }, None))
        }
        14 => {
            let mut some: Vec<i64> = (0..1 + r.below(2)).filter_map(|_| r.of(&all)).filter(|i| !put_away(*i) && !stands_for_board(c, *i).unwrap()).collect();
            some.sort();
            some.dedup();
            let prev: Vec<Note> = some.iter().map(|i| get(c, *i)).collect();
            let at = crate::trash_in(c, &some, None, l).unwrap().1.at;
            (!some.is_empty()).then(|| (format!("trash {some:?}"), Way::Trash { prev, at }, Some(l.mono)))
        }
        15 | 16 => {
            // Put back, also one inside a board in the Trash.
            let id = r.of(&in_trash)?;
            let t = row_of(c, id);
            let was = Was::read(t.away_with.as_deref());
            let back = Back { id, archived: was.archived, archived_at: get(c, id).archived_at.filter(|_| was.archived) };
            let first = at_first(c, id);
            crate::untrash_in(c, std::slice::from_ref(&back)).unwrap();
            Some((format!("put back {id}, from {}", was.with.is_some()), Way::Untrash { id, at: t.away_at.unwrap(), back }, Some(first)))
        }
        17 => {
            let id = r.of(&in_trash)?;
            let n = get(c, id);
            let items = ids(c, &format!("SELECT id FROM items WHERE note_id = {id}")).into_iter().map(|i| db::get_item(c, i).unwrap()).collect();
            crate::remove_note(c, id, true, l).unwrap();
            Some((format!("delete {id} for good"), Way::Delete { notes: vec![n], items }, None))
        }
        18 => {
            let p = find(c, r.of(&[boards, folders].concat())?).unwrap();
            let now = r.of(&names)?.to_string();
            let title = own_of(c, p.id).unwrap().map(|n| get(c, n).title);
            if now == p.name {
                return None;
            }
            crate::places::rename(c, p.id, &now, None).ok()?;
            Some((format!("rename {} {:?} to {now}", p.id, p.name), Way::Name { place: p.id, was: (p.name, title), now }, None))
        }
        19 => {
            if r.below(3) == 0 {
                let f = r.of(&[folders, boards.into_iter().filter(|b| own_of(c, *b).unwrap().is_none()).collect()].concat())?;
                return Some((format!("delete place {f}"), Way::Folder(crate::places::delete(c, f).unwrap()), None));
            }
            let p = find(c, r.of(&boards)?).unwrap();
            let there: Vec<i64> = folders.into_iter().filter(|f| find(c, *f).unwrap().space == p.space).collect();
            let to = if r.below(2) == 0 { None } else { r.of(&there) };
            let m = crate::places::move_to(c, p.id, to, None).ok()?;
            (m != p).then(|| (format!("move place {} to {to:?}", p.id), Way::Move { place: p.id, was: (p.parent_id, p.sort), now: (m.parent_id, m.sort) }, None))
        }
        _ => {
            let item = r.of(&ids(c, "SELECT id FROM items"))?;
            let to = if r.below(3) == 0 { None } else { Some(crate::things::list(c).unwrap()).and_then(|t| r.of(&t)).map(|t| t.address) };
            let a = crate::links::line_link_set(c, item, to.as_deref()).unwrap();
            let (was, now) = a.done().map(|a| (a.was.as_ref().map(|l| l.dst.clone()), a.link.as_ref().map(|l| l.dst.clone())))?;
            (was != now).then(|| (format!("link {item}: {was:?} to {now:?}"), Way::Link { item, was, now }, None))
        }
    }
}

/// Every note shows somewhere, each space has its Inbox, and a board and its note are one: put away
/// together, in one space, under one name.
fn well(c: &Connection) -> std::result::Result<(), String> {
    for n in ids(c, "SELECT id FROM notes") {
        where_of(c, n)?;
    }
    for s in SPACES {
        db::inbox_of(c, s).unwrap().ok_or(format!("{s} has no Inbox"))?;
    }
    for t in crate::things::list(c).unwrap() {
        let Some(p) = t.place_id.and_then(|p| find(c, p)) else { continue };
        if (p.kind == AWAY) != t.away.is_some() {
            return Err(format!("board {} hidden or marked, not both", p.id));
        }
        if let Some(n) = t.note_id.and_then(|n| db::get_note(c, n).ok()) {
            if n.space != p.space {
                return Err(format!("board {} and its note in two spaces", p.id));
            }
            if !agree(&n.title, &p.name) {
                return Err(format!("board {}: {:?} and {:?}", p.id, n.title, p.name));
            }
        }
    }
    match ids(c, "SELECT COUNT(*) FROM kinds WHERE place_id IS NOT NULL AND place_id NOT IN (SELECT id FROM places)")[..] {
        [0] => Ok(()),
        _ => Err("a kind names a board that isn't there".into()),
    }
}

fn world(owned: bool) -> Connection {
    let c = fresh();
    crate::things::tick(&c, at(0));
    for s in SPACES {
        let f = place(&c, s, "folder", None, "Studio");
        for (i, name) in ["Website", "Photos", "Books"].iter().enumerate() {
            let b = place(&c, s, "board", (i == 1).then_some(f), name);
            if owned || i == 0 {
                own_note(&c, b).unwrap();
            }
            for k in 0..2 {
                let n = note(&c, &format!("{name} {k}"), s, Some(b));
                if k == 0 {
                    written(&c, n);
                }
                db::create_item(&c, db::NewItem { note_id: n, kind: "task", text: "Call", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
            }
            if i == 2 {
                c.execute("INSERT INTO kinds (id, name, place_id) VALUES (?1, 'Book', ?2)", params![s, b]).unwrap();
            }
        }
        waiting(&c, "Waits", s);
    }
    c
}

/// A start changes nothing. (The rows of notes deleted for good go there, as they should.)
fn a_start(c: &Connection) -> std::result::Result<(), String> {
    sql(c, "DELETE FROM things WHERE place_id IS NULL AND note_id NOT IN (SELECT id FROM notes)", []);
    sql(c, "DELETE FROM line_links WHERE item_id NOT IN (SELECT id FROM items)", []);
    let before = now_is(c);
    db::migrate(c)?;
    differs(&now_is(c), &before).map_or(Ok(()), |d| Err(format!("a start changed: {d}")))
}

/// A step kept, with everything before it and after it.
struct Done {
    what: String,
    step: Way,
    /// The moment its Redo takes place at: the same archive times as the first time.
    when: Option<i64>,
    before: Vec<String>,
    after: Vec<String>,
}

fn taken_back_whole(seed: u64, turns: usize) -> std::result::Result<(), String> {
    let c = world(true);
    let mut r = Rng::new(seed);
    let mut ms = 1_000;
    let (mut done, mut undone): (Vec<Done>, Vec<Done>) = (vec![], vec![]);
    let mut story: Vec<String> = vec![];
    for i in 0..turns {
        ms += 1 + r.below(50_000) as i64;
        let way = r.below(10);
        if way <= 6 {
            let before = now_is(&c);
            let Some((what, step, when)) = change(&c, &mut r, at(ms)) else { continue };
            story.push(what.clone());
            undone.clear();
            done.push(Done { what, step, when, before, after: now_is(&c) });
        } else {
            let undo = way < 9;
            for _ in 0..1 + r.below(6) {
                let Some(mut h) = (if undo { done.pop() } else { undone.pop() }) else { break };
                let said = if undo { "Undo" } else { "Redo" };
                story.push(format!("{said}: {}", h.what));
                let told = |e: String| format!("seed {seed}, turn {i}\n{}\n{said}: {e}", story.join("\n"));
                let l = Look { now: h.when.map_or(at(ms).now, |w| at(w).now), ..at(ms) };
                turn(&c, &mut h.step, undo, l).map_err(told)?;
                if let Some(d) = differs(&now_is(&c), if undo { &h.before } else { &h.after }) {
                    return Err(told(d));
                }
                if undo { undone.push(h) } else { done.push(h) }
            }
        }
        well(&c).map_err(|e| format!("seed {seed}, turn {i}\n{}\n{e}", story.join("\n")))?;
    }
    a_start(&c).map_err(|e| format!("seed {seed}\n{}\n{e}", story.join("\n")))
}

/// What goes in no history: a board's first words or task, a new note, days passing.
fn quietly(c: &Connection, r: &mut Rng, ms: &mut i64, last_live: &BTreeMap<i64, i64>) -> std::result::Result<String, String> {
    let board = r.of(&ids(c, "SELECT id FROM places WHERE kind = 'board'"));
    Ok(match (r.below(8), board) {
        (0 | 1, Some(p)) => {
            let doc = r#"{"type":"doc","content":[{"type":"paragraph","attrs":{"id":"b1"},"content":[{"type":"text","text":"Words"}]}]}"#;
            let rev = crate::pages::read_place(c, p).unwrap().map_or(0, |p| p.rev);
            let s = crate::pages::save_place(c, p, rev, doc, 5).unwrap();
            assert!(matches!(s.answer, crate::pages::SaveAnswer::Saved { .. }), "{s:?}");
            format!("words on board {p}")
        }
        (2, Some(p)) => {
            let own = own_note(c, p).unwrap().unwrap().0.id;
            db::create_item(c, db::NewItem { note_id: own, kind: "task", text: "Call", due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap();
            format!("a task on board {p}")
        }
        (3 | 4, p) => {
            let space = p.and_then(|p| find(c, p)).map_or("work".to_string(), |p| p.space);
            format!("a new note {} on {p:?}", note(c, "New", &space, p))
        }
        (5, _) => format!("a new note that waits {}", waiting(c, "Wait", SPACES[r.below(2)])),
        _ => {
            *ms += [1, 10, 28][r.below(3)] * DAY;
            let gone = crate::things::tick(c, at(*ms));
            if let Some(n) = gone.iter().find(|n| last_live.get(n).is_some_and(|at| *ms - at <= DAY)) {
                return Err(format!("{n} gone for good a day after it was live"));
            }
            format!("days go by: {gone:?} gone")
        }
    })
}

fn nothing_hidden(seed: u64, turns: usize) -> std::result::Result<(), String> {
    let c = world(false);
    let mut r = Rng::new(seed);
    let mut ms = 1_000;
    let mut done: Vec<(String, Way)> = vec![];
    let mut undone = vec![];
    let mut story: Vec<String> = vec![];
    let mut last_live = BTreeMap::new();
    for i in 0..turns {
        for n in ids(&c, "SELECT id FROM notes WHERE archived = 0") {
            last_live.insert(n, ms);
        }
        ms += 1 + r.below(50_000) as i64;
        let failed = |e: String, story: &[String]| format!("seed {seed}, turn {i}\n{}\n{e}", story.join("\n"));
        match r.below(10) {
            0..=3 => {
                let Some((what, step, _)) = change(&c, &mut r, at(ms)) else { continue };
                story.push(what.clone());
                undone.clear();
                done.push((what, step));
            }
            4 | 5 => {
                let said = quietly(&c, &mut r, &mut ms, &last_live).map_err(|e| failed(e, &story))?;
                story.push(said);
            }
            way => {
                let undo = way < 8;
                for _ in 0..1 + r.below(4) {
                    let Some(mut h) = (if undo { done.pop() } else { undone.pop() }) else { break };
                    // (What changed since may leave nothing of it to take back.)
                    let went = turn(&c, &mut h.1, undo, at(ms));
                    story.push(format!("{}: {} {went:?}", if undo { "Undo" } else { "Redo" }, h.0));
                    if undo { undone.push(h) } else { done.push(h) }
                }
            }
        }
        well(&c).map_err(|e| failed(e, &story))?;
    }
    a_start(&c).map_err(|e| format!("seed {seed}\n{}\n{e}", story.join("\n")))
}

/// `one` for each story, on 8 threads; the shortest of those that fail are told.
fn stories(stories: u64, turns: usize, one: fn(u64, usize) -> std::result::Result<(), String>) {
    let given = |k: &str| std::env::var(k).ok().and_then(|s| s.parse::<u64>().ok());
    let (n, turns) = (given("STORIES").unwrap_or(stories), given("TURNS").map_or(turns, |t| t as usize));
    let first = given("SEEDS").unwrap_or(1);
    let run = |seed| std::panic::catch_unwind(|| one(seed, turns)).unwrap_or_else(|_| Err(format!("seed {seed} panicked"))).err();
    let mut bad: Vec<String> = std::thread::scope(|s| {
        let threads: Vec<_> = (0..8).map(|k| s.spawn(move || (first..first + n).filter(|x| x % 8 == k).filter_map(run).collect::<Vec<_>>())).collect();
        threads.into_iter().flat_map(|t| t.join().unwrap()).collect()
    });
    bad.sort_by_key(|b| b.len());
    assert!(bad.is_empty(), "{} of {n} stories:\n{}", bad.len(), bad.iter().take(4).cloned().collect::<Vec<_>>().join("\n=====\n"));
}

#[test]
fn each_undo_gives_back_what_was_there_and_each_redo_what_it_made() {
    stories(60, 40, taken_back_whole);
}

#[test]
fn with_what_is_in_no_history_between_nothing_is_hidden_or_gone_early() {
    stories(60, 40, nothing_hidden);
}

