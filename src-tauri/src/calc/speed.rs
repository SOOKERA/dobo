// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Tests only, asked for by name (nothing else running): how long calculations and lists take on
//! 50 clients, 1,000 projects and 5,000 tasks, in a file.
//! `cargo test --release --lib -- --ignored --nocapture calc::speed`

use super::studio::*;
use super::*;
use crate::kinds::{ListOf, rows as list_rows};
use rusqlite::params;
use serde_json::json;
use std::time::Instant;

fn put(c: &Connection, a: &str, of: &str, num: Option<f64>, text: Option<&str>) {
    c.prepare_cached("INSERT INTO details (address, field, num, text) VALUES (?1, ?2, ?3, ?4)").unwrap().execute(params![a, id(of), num, text]).unwrap();
}

fn name(c: &Connection, of: &str, src: &str, dst: &str) {
    c.prepare_cached("INSERT INTO detail_links (field, src, dst) VALUES (?1, ?2, ?3)").unwrap().execute([&id(of), src, dst]).unwrap();
}

/// A thing with up to 6,000 characters of writing.
fn made(c: &Connection, d: &mut Dice, kind: &str, i: usize) -> (String, i64) {
    c.prepare_cached("INSERT INTO notes (title, created_at) VALUES (?1, 0)").unwrap().execute([format!("{kind} number {i}")]).unwrap();
    let (n, a) = (c.last_insert_rowid(), id(&format!("{kind} {i}")));
    c.prepare_cached("INSERT INTO things (address, note_id) VALUES (?1, ?2)").unwrap().execute(params![a, n]).unwrap();
    c.prepare_cached("INSERT INTO pages (address, kind, rev, doc) VALUES (?1, ?2, 1, ?3)").unwrap().execute(params![a, id(kind), "x".repeat(d.roll(6000))]).unwrap();
    (a, n)
}

fn middle(what: &str, mut each: impl FnMut(usize)) {
    let mut ms: Vec<f64> = (0..40)
        .map(|i| {
            let at = Instant::now();
            each(i);
            at.elapsed().as_secs_f64() * 1000.0
        })
        .collect();
    ms.sort_by(f64::total_cmp);
    println!("{what}: {:.1} ms in the middle, {:.1} at 95 %, {:.1} at most", ms[20], ms[37], ms[39]);
}

#[test]
#[ignore = "a measure, not a check"]
fn how_long_it_takes() {
    let dir = std::env::temp_dir().join(format!("dobo-speed-{}", crate::db::test_tag()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("t.sqlite");
    let c = crate::db::open(&file).unwrap();
    let mut d = Dice(0x1234_5678_9abc_def1);
    for k in ["Client", "Project", "Task"] {
        kind(&c, k);
    }
    let choices = json!({ "choices": [{ "id": "00000001", "name": "Soon" }, { "id": "00000002", "name": "Done" }] });
    for (f, typ) in [("Client.Rate", "number"), ("Project.Price", "number"), ("Project.Paid", "tick"), ("Project.Start", "date"), ("Project.End", "date"), ("Project.Where", "text"), ("Project.Brief", "web"), ("Project.Status", "choice"), ("Task.Hours", "number"), ("Task.Finished", "tick"), ("Task.Due", "date"), ("Task.Extra", "number"), ("Task.Words", "text")] {
        field(&c, f, typ, if typ == "choice" { choices.clone() } else { json!({}) });
    }
    link(&c, "Project.Client", "Client.Projects", false);
    link(&c, "Task.Project", "Project.Tasks", false);
    for (of, text) in [
        ("Project.Hourly", "Client.Rate"),
        ("Task.Cost", "round(Hours × Project.Hourly + Extra, 2)"),
        ("Task.Left", "if(Finished, \"\", Due − today)"),
        ("Project.Lines", "open tasks"),
        ("Project.Todo", "count(Tasks where not Finished)"),
        ("Project.Progress", "round(share(Tasks.Finished))"),
        ("Project.Cost", "sum(Tasks.Cost)"),
        ("Project.Margin", "Price − Cost"),
        ("Project.Next", "earliest(Tasks.Due where not Finished)"),
        ("Project.Late", "if(not Paid and End < today, \"late\")"),
        ("Client.Billed", "sum(Projects.Price where Paid)"),
        ("Client.Open", "sum(Projects.Lines) + sum(Projects.Todo)"),
        ("Client.Cost", "sum(Projects.Cost)"),
        ("Client.Result", "Billed − Cost"),
        ("Client.Average", "round(average(Projects.Price), 2)"),
        ("Client.Names", "join(Projects.name)"),
        ("Client.Until", "latest(Projects.End)"),
    ] {
        calc(&c, of, text);
    }
    let tx = c.unchecked_transaction().unwrap();
    let day = |d: &mut Dice| format!("2026-{:02}-{:02}", 1 + d.roll(12), 1 + d.roll(28));
    let clients: Vec<String> = (0..50).map(|i| made(&c, &mut d, "Client", i).0).collect();
    clients.iter().for_each(|a| put(&c, a, "Client.Rate", Some(40.0 + d.roll(60) as f64), None));
    let projects: Vec<(String, i64)> = (0..1000).map(|i| made(&c, &mut d, "Project", i)).collect();
    for (i, (a, _)) in projects.iter().enumerate() {
        put(&c, a, "Project.Price", Some(d.roll(1_000_000) as f64 / 100.0), None);
        put(&c, a, "Project.Paid", Some(1.0), None);
        for f in ["Project.Start", "Project.End"] {
            put(&c, a, f, None, Some(&day(&mut d)));
        }
        put(&c, a, "Project.Where", None, Some("Lyon, at the back of the yard"));
        put(&c, a, "Project.Brief", None, Some("https://example.com/brief.pdf"));
        put(&c, a, "Project.Status", None, Some("00000001"));
        name(&c, "Project.Client", a, &clients[i % 50]);
    }
    let mut lines = vec![];
    for i in 0..5000 {
        c.execute("INSERT INTO items (note_id, text, created_at, done_at) VALUES (?1, 'Draw', 0, ?2)", params![projects[i % 1000].1, d.chance(50).then_some(1)]).unwrap();
        lines.push(c.last_insert_rowid());
        let (a, _) = made(&c, &mut d, "Task", i);
        put(&c, &a, "Task.Hours", Some(d.roll(80) as f64 / 4.0), None);
        put(&c, &a, "Task.Extra", Some(d.roll(5000) as f64 / 100.0), None);
        put(&c, &a, "Task.Due", None, Some(&day(&mut d)));
        put(&c, &a, "Task.Words", None, Some("The one with the long table"));
        name(&c, "Task.Project", &a, &projects[i % 1000].0);
    }
    tx.commit().unwrap();
    let notes = Mutex::new(c);
    let at = Instant::now();
    assert!(everything(&notes, &file, noon()).unwrap());
    println!("everything, from no results: {:.0} ms", at.elapsed().as_secs_f64() * 1000.0);
    let of_all: i64 = held(&notes).query_row("SELECT COUNT(*) FROM results", [], |r| r.get(0)).unwrap();
    middle(&format!("everything, nothing changed ({of_all} results)"), |_| assert!(!everything(&notes, &file, noon()).unwrap()));
    let c = notes.into_inner().unwrap();
    middle("a line ticked, with its commit", |i| {
        c.execute("UPDATE items SET done_at = IIF(done_at IS NULL, 5, NULL) WHERE id = ?1", [lines[i * 7]]).unwrap();
    });
    c.execute("DELETE FROM temp.calc_marks WHERE rowid < 0", []).unwrap();
    let mut settled = vec![];
    middle("the same, then settled beside", |i| {
        c.execute("UPDATE items SET done_at = IIF(done_at IS NULL, 5, NULL) WHERE id = ?1", [lines[i * 7]]).unwrap();
        settled.push(settle(&c, noon()).unwrap().len());
    });
    middle("a task's hours, through the door", |i| {
        assert!(!set(&c, &id(&format!("Task {}", i * 11)), "Task.Hours", json!(i as f64 + 0.5)).results.is_empty());
    });
    middle("a client's rate, down to the tasks and back", |i| {
        set(&c, &clients[i], "Client.Rate", json!(33.5));
    });
    middle("a list of 1,000 projects", |_| assert_eq!(list_rows(&c, &ListOf::Kind(id("Project"))).unwrap().len(), 1000));
    middle("as the JSON the page gets", |_| {
        serde_json::to_string(&list_rows(&c, &ListOf::Kind(id("Project"))).unwrap()).unwrap();
    });
    right(&c, noon(), "after all that");
}
