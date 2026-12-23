// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Tests only: thousands of random changes with Dobo's own functions; after each, the results
//! are those of working everything out from nothing.

use super::studio::*;
use super::*;
use crate::db::{self, Item, Note};
use crate::kinds;
use crate::things;
use rusqlite::params;
use serde_json::{Value as Json, json};
use std::collections::{BTreeMap, HashSet};

struct Life {
    clients: Vec<String>,
    projects: Vec<String>,
    tasks: Vec<String>,
    /// What an Undo of a delete may put back: notes, and lines as they were.
    deleted: Vec<(Vec<Note>, Vec<Item>)>,
    /// Steps of the door's (kinds.rs).
    steps: Vec<Json>,
}

const CALCS: [(&str, &str); 45] = [
    ("Project.Hourly", "sum(Client.Rate)"),
    ("Project.Hourly", "Client.Rate"),
    ("Project.Hourly", "Client.Billed"),
    ("Project.Hourly", "Client.Average"),
    ("Project.Hourly", "Price ÷ Spent"),
    ("Project.Todo", "count(Tasks where not Finished)"),
    ("Project.Todo", "count(Tasks.Finished)"),
    ("Project.Spent", "sum(Tasks.Hours)"),
    ("Project.Spent", "sum(Tasks.(Hours × 2) where Who = \"me\")"),
    ("Project.Progress", "round(share(Tasks.Finished))"),
    ("Project.Progress", "done tasks ÷ (open tasks + done tasks)"),
    ("Project.Cost", "sum(Tasks.Cost)"),
    ("Project.Cost", "largest(Tasks.Cost)"),
    ("Project.Margin", "Price − Cost"),
    ("Project.Margin", "Price + sum(Client.Result)"),
    ("Project.Margin", "Price ÷ (open tasks − done tasks)"),
    ("Project.Soon", "earliest(Tasks.Due where not Finished)"),
    ("Project.Soon", "next time"),
    ("Project.Late", "if(not Paid and End < today, \"late\")"),
    ("Project.Late", "if(Paid, 1, next time − today)"),
    ("Project.Late", "End + open tasks"),
    ("Project.Late", "words(Status, \" \", name, \" \", End)"),
    ("Task.Cost", "round(Hours × Project.Hourly + Extra, 2)"),
    ("Task.Cost", "Extra ÷ Hours"),
    ("Task.Cost", "sum(Project.Margin)"),
    ("Task.Left", "if(Finished, \"\", Due − today)"),
    ("Task.Left", "week(Due) + month(Project.End)"),
    ("Client.Billed", "sum(Projects.Price where Paid)"),
    ("Client.Billed", "sum(Projects.Margin where not Paid)"),
    ("Client.Open", "sum(Projects.open tasks) + sum(Projects.Todo)"),
    ("Client.Cost", "sum(Projects.Cost)"),
    ("Client.Result", "Billed − Cost"),
    ("Client.Average", "round(average(Projects.Price), 2)"),
    ("Client.Average", "average(Projects.Margin)"),
    ("Client.Average", "share(Projects.(Price < Cost))"),
    ("Client.Best", "largest(Projects.Price)"),
    ("Client.Best", "smallest(Projects.Price)"),
    ("Client.Best", "count(Projects where Status = \"Done\")"),
    ("Client.Names", "join(Projects.name)"),
    ("Client.Names", "join(Projects.name where Paid)"),
    ("Client.Names", "join(Projects.Late)"),
    ("Client.Until", "latest(Projects.End)"),
    ("Client.Until", "latest(Projects.Soon)"),
    ("Client.Seen", "count(See)"),
    ("Client.Seen", "join(See.name)"),
];

fn life() -> (Connection, Life) {
    let c = open();
    for k in ["Client", "Project", "Task"] {
        kind(&c, k);
    }
    for (f, typ) in [
        ("Client.Rate", "number"),
        ("Project.Price", "number"),
        ("Project.Paid", "tick"),
        ("Project.End", "date"),
        ("Task.Hours", "number"),
        ("Task.Finished", "tick"),
        ("Task.Due", "date"),
        ("Task.Extra", "number"),
    ] {
        field(&c, f, typ, json!({}));
    }
    let choices = json!({ "choices": [{ "id": "00000001", "name": "Done" }, { "id": "00000002", "name": "me" }, { "id": "00000003", "name": "Soon" }] });
    field(&c, "Project.Status", "choice", choices.clone());
    field(&c, "Task.Who", "choice", choices);
    link(&c, "Project.Client", "Client.Projects", false);
    link(&c, "Task.Project", "Project.Tasks", false);
    field(&c, "Client.See", "link", json!({ "to": null, "back": null, "many": true }));
    // (Each made first as a number, so that they can name each other.)
    for (of, _) in CALCS {
        if !is_there(&c, "fields", of) {
            field(&c, of, "calc", json!({ "calc": { "n": 0 } }));
        }
    }
    let mut given = HashSet::new();
    for (of, text) in CALCS {
        let kind = id(of.split_once('.').unwrap().0);
        if !given.contains(of) && try_it(&c, &kind, Some(&id(of)), &Say::Text(text.into()), None, noon()).unwrap().done().is_some() {
            calc(&c, of, text);
            given.insert(of);
        }
    }
    assert_eq!(given.len(), 19, "each has one to begin with");
    let mut l = Life { clients: vec![], projects: vec![], tasks: vec![], deleted: vec![], steps: vec![] };
    let mut d = Dice(0x1234_5678_9abc_def1);
    for i in 0..6 {
        let (a, _) = thing(&c, "Client", &format!("Atelier {i}"));
        set(&c, &a, "Client.Rate", json!(40 + i));
        l.clients.push(a);
    }
    for i in 0..24 {
        let (a, n) = thing(&c, "Project", &format!("Website {i}"));
        set(&c, &a, "Project.Price", json!(d.roll(100_000) as f64 / 100.0));
        set(&c, &a, "Project.Client", json!([l.clients[i % 6]]));
        for _ in 0..3 {
            task(&c, n, "Draw", Some(noon() + (d.roll(40) as i64 - 20) * things::DAY), d.chance(50));
        }
        l.projects.push(a);
    }
    for i in 0..60 {
        let (a, _) = thing(&c, "Task", &format!("Page {i}"));
        set(&c, &a, "Task.Hours", json!(d.roll(80) as f64 / 4.0));
        set(&c, &a, "Task.Project", json!([l.projects[i % 24]]));
        l.tasks.push(a);
    }
    (c, l)
}

fn one_of<T: rusqlite::types::FromSql>(c: &Connection, sql: &str, of: impl rusqlite::Params) -> Option<T> {
    use rusqlite::OptionalExtension;
    c.query_row(sql, of, |r| r.get(0)).optional().unwrap()
}

/// Dobo's own door, its step kept for an Undo. What came of it.
fn door(c: &Connection, l: &mut Life, what: &str, patch: Json) -> String {
    match write(c, json!([patch])) {
        Answer::Yes { it, .. } => {
            l.steps.extend(it.undo.map(|u| u.what));
            format!("{what}: done")
        }
        Answer::No { why, .. } => format!("{what}: {why}"),
    }
}

/// A line saved by its own door, or (inside a transaction, where that one can't go) as it does.
fn save(c: &Connection, it: &Item) {
    if c.is_autocommit() {
        db::update_item(c, it).unwrap();
        return;
    }
    c.execute("UPDATE items SET note_id = ?2, kind = ?3, due_at = ?4, done_at = ?5, parent_id = ?6 WHERE id = ?1", params![it.id, it.note_id, it.kind, it.due_at, it.done_at, it.parent_id]).unwrap();
}

/// One change of the sorts a person makes, with the functions the app makes it with. Its name.
fn change(c: &Connection, d: &mut Dice, l: &mut Life) -> String {
    let all: Vec<String> = l.clients.iter().chain(&l.projects).chain(&l.tasks).cloned().collect();
    let any = d.one(&all).clone();
    let note_of = |a: &str| one_of::<i64>(c, "SELECT n.id FROM things t JOIN notes n ON n.id = t.note_id WHERE t.address = ?1", [a]);
    match d.roll(100) {
        0..22 => {
            let f = *d.one(&[
                "Client.Rate",
                "Project.Price",
                "Project.Paid",
                "Task.Hours",
                "Task.Finished",
                "Task.Extra",
                "Project.End",
                "Task.Due",
                "Project.Status",
                "Task.Who",
            ]);
            let a = d.one(if f.starts_with('C') { &l.clients } else if f.starts_with('P') { &l.projects } else { &l.tasks }).clone();
            let cell = match f {
                _ if d.chance(12) => json!(null),
                "Project.Paid" | "Task.Finished" => json!(d.roll(2)),
                "Project.End" | "Task.Due" => json!(format!("2026-12-{:02}", 1 + d.roll(31))),
                "Project.Status" | "Task.Who" => json!(d.one(&["00000001", "00000002", "00000003", "00000001 00000003"])),
                _ => json!(d.one(&[0.0, 0.1, 33.33, -7.5, 1234.56, d.0 as f64 / 1e16])),
            };
            door(c, l, "a value", json!({ "do": "cell", "of": { "address": a }, "field": id(f), "cell": cell }))
        }
        22..32 => {
            let mut some = |of: &[String], most: usize| (0..d.roll(most + 1)).map(|_| d.one(of).clone()).collect::<Vec<_>>();
            let (f, a, to) = match any.as_bytes()[0] % 5 {
                0 => ("Project.Client", some(&l.projects, 1).pop(), some(&l.clients, 1)),
                1 => ("Client.Projects", some(&l.clients, 1).pop(), some(&l.projects, 3)),
                2 => ("Task.Project", some(&l.tasks, 1).pop(), some(&l.projects, 1)),
                3 => ("Project.Tasks", some(&l.projects, 1).pop(), some(&l.tasks, 4)),
                _ => ("Client.See", some(&l.clients, 1).pop(), some(&all, 3)),
            };
            let Some(a) = a else { return "no link".into() };
            door(c, l, "a link", json!({ "do": "cell", "of": { "address": a }, "field": id(f), "cell": to }))
        }
        32..46 => {
            let Some(it) = one_of::<i64>(c, "SELECT id FROM items ORDER BY id LIMIT 1 OFFSET ?1", [d.roll(70) as i64]) else { return "no line".into() };
            let it = db::get_item(c, it).unwrap();
            let target = note_of(d.one(&l.projects)).unwrap_or(it.note_id);
            let changed = match d.roll(6) {
                0 => Item { done_at: if it.done_at.is_some() { None } else { Some(9) }, ..it },
                1 => Item { note_id: target, parent_id: None, ..it },
                2 => Item { kind: d.one(&["task", "idea"]).to_string(), due_at: Some(now() + (d.roll(9) as i64 - 4) * things::DAY), ..it },
                3 => {
                    l.deleted.push((vec![], vec![it.clone()]));
                    if c.is_autocommit() { db::delete_item(c, it.id).map(|_| ()).unwrap() } else { c.execute("DELETE FROM items WHERE id = ?1 OR parent_id = ?1", [it.id]).map(|_| ()).unwrap() }
                    return "a line deleted".into();
                }
                4 => {
                    task(c, target, "New", Some(now()), false);
                    return "a new line".into();
                }
                _ => {
                    let parent = one_of::<i64>(c, "SELECT id FROM items WHERE note_id = ?1 AND id <> ?2 AND parent_id IS NULL LIMIT 1", [it.note_id, it.id]);
                    let has_steps = one_of::<i64>(c, "SELECT id FROM items WHERE parent_id = ?1", [it.id]).is_some();
                    Item { parent_id: parent.filter(|_| it.parent_id.is_none() && !has_steps), ..it }
                }
            };
            save(c, &changed);
            "a line".into()
        }
        46..52 => {
            // Undo's own way back: lines (replaced, though they may have moved since) and notes.
            if l.deleted.is_empty() {
                return "nothing deleted".into();
            }
            let (notes, items) = l.deleted.swap_remove(d.roll(l.deleted.len()));
            let items: Vec<Item> = items.into_iter().filter(|i| notes.iter().any(|n| n.id == i.note_id) || db::get_note(c, i.note_id).is_ok()).collect();
            db::restore_rows(c, &notes, &items, &[]).unwrap();
            "back by Undo".into()
        }
        52..57 => {
            let Some(n) = note_of(&any) else { return "no note".into() };
            let title = d.one(&["A", "Ébène", "Website", ""]).to_string();
            db::update_note(c, &Note { title, ..db::get_note(c, n).unwrap() }).unwrap();
            "a name".into()
        }
        57..64 => {
            let Some(n) = note_of(&any) else { return "no note".into() };
            if one_of::<i64>(c, "SELECT 1 FROM things WHERE note_id = ?1 AND away = 'trash'", [n]).is_some() {
                let archived = d.chance(40);
                things::untrash(c, &[things::Back { id: n, archived, archived_at: archived.then_some(5) }]).unwrap();
            } else if d.chance(50) {
                things::trash(c, &[n], None, lk()).unwrap();
            } else {
                let n = db::get_note(c, n).unwrap();
                db::update_note(c, &Note { archived: !n.archived, archived_at: (!n.archived).then_some(5), ..n }).unwrap();
            }
            "the Archive or the Trash".into()
        }
        64..69 => {
            // (Mostly back to what it was made as, or nothing would be left of the chain.)
            let was = if l.clients.contains(&any) { "Client" } else if l.projects.contains(&any) { "Project" } else { "Task" };
            let kind = if d.chance(85) { Some(id(was)) } else { d.one(&[Some(id("Client")), Some(id("Project")), None]).clone() };
            door(c, l, "what it is", json!({ "do": "give", "of": { "address": any }, "kind": kind }))
        }
        69..72 => {
            let Some(n) = note_of(&any) else { return "no note".into() };
            let items = db::load_all(c).unwrap().items.into_iter().filter(|i| i.note_id == n).collect();
            l.deleted.push((vec![db::get_note(c, n).unwrap()], items));
            db::delete_note(c, n).unwrap();
            "a note gone".into()
        }
        72..75 => {
            let kind = *d.one(&["Client", "Project", "Task"]);
            if one_of::<i64>(c, "SELECT 1 FROM kinds WHERE id = ?1 AND gone_at IS NULL", [id(kind)]).is_none() {
                return "no such kind now".into();
            }
            let (a, _) = thing(c, kind, &format!("{kind} {}", d.roll(100)));
            match kind {
                "Client" => l.clients.push(a),
                "Project" => l.projects.push(a),
                _ => l.tasks.push(a),
            }
            "a new one".into()
        }
        75..84 => {
            let (of, text) = *d.one(&CALCS);
            let kind = id(of.split_once('.').unwrap().0);
            match try_it(c, &kind, Some(&id(of)), &Say::Text(text.into()), None, now()).unwrap() {
                Answer::Yes { it, .. } => door(c, l, "a calculation", json!({ "do": "field_set", "id": id(of), "type": "calc", "options": { "calc": it.tree } })),
                Answer::No { why, .. } => format!("a calculation tried: {why}"),
            }
        }
        84..88 => {
            let f = *d.one(&["Project.Price", "Client.Rate", "Task.Hours", "Project.End", "Project.Status"]);
            let typ = *d.one(&["number", "number", "text", "date", "tick", "choice"]);
            door(c, l, "a type", json!({ "do": "field_set", "id": id(f), "type": typ }))
        }
        88..91 => {
            let f = *d.one(&["Project.Price", "Project.Cost", "Task.Finished", "Task.Project", "Project.Client", "Client.Projects", "Client.Billed"]);
            door(c, l, "a detail out or back", json!({ "do": "field_set", "id": id(f), "gone": d.chance(25) }))
        }
        91..93 => {
            let k = *d.one(&["Client", "Project", "Task"]);
            door(c, l, "a kind out or back", json!({ "do": "kind_set", "id": id(k), "gone": d.chance(12) }))
        }
        93 => {
            let f = *d.one(&["Project.Status", "Task.Who"]);
            if one_of::<String>(c, "SELECT type FROM fields WHERE id = ?1", [id(f)]).as_deref() != Some("choice") {
                return "no choices now".into();
            }
            let names = *d.one(&[["Done", "me", "Soon"], ["Finished", "me", "Soon"], ["me", "Done", "Never"]]);
            let choices: Vec<Json> = names.iter().take(d.roll(4)).enumerate().map(|(i, n)| json!({ "id": format!("0000000{}", i + 1), "name": n })).collect();
            door(c, l, "choices", json!({ "do": "field_set", "id": id(f), "options": { "choices": choices } }))
        }
        94..98 => {
            if l.steps.is_empty() {
                return "no step".into();
            }
            let step = l.steps.remove(if d.chance(60) { l.steps.len() - 1 } else { d.roll(l.steps.len()) });
            match kinds::undo(c, &step, lk()).unwrap() {
                Answer::Yes { it, .. } => {
                    if d.chance(40) {
                        l.steps.extend(it.undo.map(|u| u.what));
                    }
                    "Undo".into()
                }
                Answer::No { why, .. } => format!("Undo: {why}"),
            }
        }
        98 => {
            // As a crafted backup: put straight in the file, round or not.
            let over = d
                .one(&[
                    json!({ "calc": { "how": "sum", "link": id("Project.Client"), "side": "from", "what": { "own": id("Client.Result") } } }),
                    json!({ "calc": { "own": id("Project.Price") } }),
                    json!({ "calc": 3 }),
                ])
                .to_string();
            c.execute("UPDATE fields SET type = 'calc', options = ?2 WHERE id = ?1", params![id("Project.Hourly"), over]).unwrap();
            "past the door".into()
        }
        _ => {
            DAYS.set(DAYS.get() + 1);
            day_turned(c).unwrap();
            "the day turned".into()
        }
    }
}

/// (1,500 each way here; DOBO_EDITS=20000, and DOBO_SEED, for the long runs.)
fn random_changes(archived: bool) {
    work::ARCHIVED.set(Some(archived));
    let env = |k: &str| std::env::var(k).ok().and_then(|s| s.parse::<u64>().ok());
    let seed = env("DOBO_SEED").unwrap_or(0x00de_ad00_beef);
    let edits = env("DOBO_EDITS").unwrap_or(1500) as usize;
    let (c, mut l) = life();
    let mut d = Dice(seed + archived as u64);
    let (mut done, mut results, mut round) = (0, 0, 0);
    let mut said = BTreeMap::<String, usize>::new();
    let mut log: Vec<String> = vec![];
    while done < edits {
        log.clear();
        let (n, undone, days) = (1 + d.roll(5), d.chance(8), DAYS.get());
        let was_marked: i64 = one_of(&c, "SELECT COUNT(*) FROM temp.calc_marks", []).unwrap();
        let lens = (l.clients.len(), l.projects.len(), l.tasks.len());
        // (Both ways of reading: row by row, and everything at once from a few rows on.)
        work::WHOLE.set(Some(*d.one(&[1, 5, 40, 400])));
        // (Each on its own, as commands are, or all in one transaction.)
        let tx = (undone || d.chance(50)).then(|| c.unchecked_transaction().unwrap());
        for _ in 0..n {
            let what = change(&c, &mut d, &mut l);
            *said.entry(what.clone()).or_default() += 1;
            log.push(what);
        }
        done += n;
        if undone {
            tx.unwrap().rollback().unwrap();
            assert_eq!(one_of::<i64>(&c, "SELECT COUNT(*) FROM temp.calc_marks", []).unwrap(), was_marked);
            DAYS.set(days);
            l.clients.truncate(lens.0);
            l.projects.truncate(lens.1);
            l.tasks.truncate(lens.2);
            // (They may name what never was.)
            l.deleted.clear();
            l.steps.clear();
            log.push("rolled back".into());
        } else if let Some(tx) = tx {
            tx.commit().unwrap();
        }
        results += right(&c, now(), &format!("change {done}, seed {seed}: {log:?}"));
        round += one_of::<i64>(&c, "SELECT EXISTS(SELECT 1 FROM results WHERE err = 'round')", []).unwrap();
        if l.tasks.len() > 90 {
            let a = l.tasks.remove(0);
            c.execute("DELETE FROM notes WHERE id = (SELECT note_id FROM things WHERE address = ?1)", [&a]).unwrap();
            c.execute("DELETE FROM things WHERE address = ?1", [&a]).unwrap();
        }
    }
    println!("{done} changes, {results} results at the last settles, {round} looks with one going round; {said:#?}");
    for what in ["a value: done", "a link: done", "a calculation: done", "Undo", "a type: done", "a kind out or back: done", "choices: done"] {
        assert!(said.contains_key(what), "{what} never happened");
    }
    DAYS.set(0);
    work::WHOLE.set(None);
    work::ARCHIVED.set(None);
}

#[test]
fn random_changes_archived_counts() {
    random_changes(true);
}

#[test]
fn random_changes_archived_left_out() {
    random_changes(false);
}
