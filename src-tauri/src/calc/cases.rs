// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Tests only: the cases shared with the preview (src/lib/calc.cases.json, also read by
//! calc.test.ts). Their short ids are made 32 hex digits here, as Dobo's own are.

use super::studio::{id, lk, no, ok};
use super::*;
use rusqlite::params;
use serde_json::{Value as Json, json};

fn cases() -> Json {
    serde_json::from_str(include_str!("../../../src/lib/calc.cases.json")).unwrap()
}

/// The ids in a tree or in options, made long.
fn long(v: &Json) -> Json {
    match v {
        Json::Array(of) => of.iter().map(long).collect(),
        Json::Object(o) => o
            .iter()
            .map(|(k, v)| {
                let names = matches!(k.as_str(), "own" | "link" | "to" | "back") || (k == "of" && v.is_string());
                let ours = matches!(v.as_str(), None | Some("name" | "open" | "done" | "next"));
                (k.clone(), if names && !ours { json!(id(v.as_str().unwrap())) } else { long(v) })
            })
            .collect(),
        v => v.clone(),
    }
}

fn s(v: &Json) -> &str {
    v.as_str().unwrap()
}

fn list(v: &Json) -> impl Iterator<Item = &Json> {
    v.as_array().into_iter().flatten()
}

fn day(text: &str, time: &str) -> i64 {
    crate::clock::from_stamp(&format!("{text}_{time}")).unwrap()
}

/// The cases' small world, and its noon.
fn world(cases: &Json) -> (Connection, i64) {
    let c = super::studio::open();
    for k in list(&cases["kinds"]) {
        c.execute("INSERT INTO kinds (id, name) VALUES (?1, ?2)", [&id(s(&k[0])), s(&k[1])]).unwrap();
    }
    for f in list(&cases["fields"]) {
        c.execute("INSERT INTO fields (id, kind, name, type, options) VALUES (?1, ?2, ?3, ?4, ?5)", params![id(s(&f[0])), id(s(&f[1])), s(&f[2]), s(&f[3]), long(&f[4]).to_string()]).unwrap();
    }
    for t in list(&cases["things"]) {
        let n = crate::db::create_note(&c, s(&t[1]), "work", "soft", "Butter").unwrap().id;
        let away = Some(s(&t[3])).filter(|a| !a.is_empty());
        c.execute("INSERT INTO things (address, note_id, away) VALUES (?1, ?2, ?3)", params![s(&t[0]), n, away]).unwrap();
        c.execute("UPDATE notes SET archived = ?2 WHERE id = ?1", params![n, away.is_some()]).unwrap();
        crate::pages::ensure(&c, s(&t[0])).unwrap();
        c.execute("UPDATE pages SET kind = ?2 WHERE address = ?1", params![s(&t[0]), t[2].as_str().map(id)]).unwrap();
        let mut task = None;
        for i in list(&t[4]) {
            let due = i[1].as_str().map(|d| day(d, "233000"));
            let parent = if i[2] == json!(true) { task } else { None };
            c.execute("INSERT INTO items (note_id, text, created_at, due_at, done_at, parent_id) VALUES (?1, 'x', 0, ?2, ?3, ?4)", params![n, due, (i[0] == json!(true)).then_some(5), parent]).unwrap();
            task = Some(c.last_insert_rowid());
        }
    }
    for (a, of) in cases["details"].as_object().unwrap() {
        for (f, v) in of.as_object().unwrap() {
            c.execute("INSERT INTO details (address, field, num, text) VALUES (?1, ?2, ?3, ?4)", params![a, id(f), v.as_f64(), v.as_str()]).unwrap();
        }
    }
    for (f, of) in cases["links"].as_object().unwrap() {
        for (src, to) in of.as_object().unwrap() {
            for (i, dst) in list(to).enumerate() {
                c.execute("INSERT INTO detail_links (field, src, dst, sort) VALUES (?1, ?2, ?3, ?4)", params![id(f), src, s(dst), i as i64]).unwrap();
            }
        }
    }
    let now = day(s(&cases["today"]), "120000");
    settle(&c, now).unwrap();
    (c, now)
}

fn speaking<T>(fr: bool, f: impl FnOnce() -> T) -> T {
    crate::i18n::set(if fr { "fr" } else { "en" });
    let done = f();
    crate::i18n::set("en");
    done
}

#[test]
fn the_cases_shared_with_the_preview_work() {
    let cases = cases();
    let (c, now) = world(&cases);
    for w in list(&cases["works"]) {
        let (name, kind, tree) = (s(&w["name"]), id(s(&w["kind"])), long(&w["tree"]));
        let read = |text: &str, fr: bool| speaking(fr, || ok(try_it(&c, &kind, None, &Say::Text(text.into()), None, now).unwrap()));
        for (text, fr) in [("en", false), ("fr", true)] {
            let t = read(s(&w[text]), fr);
            assert_eq!((&t.tree, t.text.as_str(), t.gives), (&tree, s(&w[text]), s(&w["gives"])), "{name}");
        }
        for t in list(&w["typed"]).map(s) {
            assert_eq!(read(t.trim_start_matches("fr:"), t.starts_with("fr:")).tree, tree, "{name}: {t}");
        }
        let mut options = w["options"].as_object().cloned().unwrap_or_default();
        options.insert("calc".into(), tree);
        c.execute("INSERT INTO fields (id, kind, name, type, options) VALUES (?1, ?2, 'It', 'calc', ?3)", params![id("it"), kind, Json::Object(options).to_string()]).unwrap();
        settle(&c, now).unwrap();
        assert!(differences(&c, now).unwrap().is_empty(), "{name}");
        let mut st = c.prepare("SELECT address, num, text, err FROM results WHERE field = ?1").unwrap();
        let cells: serde_json::Map<String, Json> = st
            .query_map([id("it")], |r| {
                let (num, text, err): (Option<f64>, Option<String>, Option<String>) = (r.get(1)?, r.get(2)?, r.get(3)?);
                Ok((r.get(0)?, err.map(|e| json!({ "err": e })).or(text.map(Json::from)).unwrap_or_else(|| tree::number(num.unwrap()))))
            })
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        assert_eq!(Json::Object(cells), w["cells"], "{name}");
        c.execute("DELETE FROM fields WHERE id = ?1", [id("it")]).unwrap();
        settle(&c, now).unwrap();
    }
}

#[test]
fn the_cases_shared_with_the_preview_are_refused() {
    let cases = cases();
    let (c, now) = world(&cases);
    for r in list(&cases["refused"]) {
        let (why, names) = no(try_it(&c, &id(s(&r["kind"])), None, &Say::Text(s(&r["en"]).into()), None, now).unwrap());
        assert_eq!(json!([why, names]), json!([r["why"], r["names"]]), "{}", r["en"]);
    }
}

#[test]
fn the_cases_shared_with_the_preview_go_round() {
    let cases = cases();
    for l in list(&cases["loops"]) {
        let (c, now) = world(&cases);
        let mut said = None;
        for f in list(&l["set"]) {
            let options = json!({ "calc": long(&f[3]) });
            let there = crate::calc::studio::is_there(&c, "fields", s(&f[0]));
            let patch = if there {
                json!({ "do": "field_set", "id": id(s(&f[0])), "type": "calc", "options": options })
            } else {
                json!({ "do": "field_make", "id": id(s(&f[0])), "kind": id(s(&f[1])), "name": f[2], "type": "calc", "options": options, "sort": 0, "quiet": false })
            };
            assert!(said.is_none(), "{}", l["name"]);
            // (One that names a detail still to be made is put in by hand: no door would take it.)
            match crate::kinds::write(&c, &[serde_json::from_value(patch).unwrap()], lk()).unwrap() {
                Answer::Yes { .. } => {}
                Answer::No { why: "gone", .. } => {
                    c.execute("INSERT INTO fields (id, kind, name, type, options) VALUES (?1, ?2, ?3, 'calc', ?4)", params![id(s(&f[0])), id(s(&f[1])), s(&f[2]), options.to_string()]).unwrap();
                }
                Answer::No { why, names, .. } => said = Some((why, names)),
            }
        }
        assert_eq!(said.map(|s| json!([s.0, s.1])), Some(json!(["round", l["names"]])), "{}", l["name"]);
        settle(&c, now).unwrap();
        assert!(differences(&c, now).unwrap().is_empty());
    }
}
