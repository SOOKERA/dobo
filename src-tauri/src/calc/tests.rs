// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Calculations: what each gives, typed in both languages or picked; loops; what is worked out
//! again after any change Dobo can make; a start, a restore. (Random changes: random.rs.)

use super::studio::*;
use super::*;
use crate::db::{self, Item, Note};
use crate::kinds;
use crate::things;
use crate::vault::Ref;
use rusqlite::{backup::Backup, params};
use serde_json::{Value as Json, json};
use std::time::Duration;

fn french<T>(f: impl FnOnce() -> T) -> T {
    crate::i18n::set("fr");
    let done = f();
    crate::i18n::set("en");
    done
}

fn tried(c: &Connection, kind: &str, say: Say, row: &str) -> Tried {
    match try_it(c, &id(kind), None, &say, Some(row), noon()).unwrap() {
        Answer::Yes { it, .. } => it,
        Answer::No { why, names, .. } => panic!("{say:?}: {why} {names:?}"),
    }
}

fn typed(c: &Connection, kind: &str, text: &str, row: &str) -> Tried {
    tried(c, kind, Say::Text(text.into()), row)
}

fn refused(c: &Connection, kind: &str, text: &str) -> (&'static str, Vec<String>) {
    no(try_it(c, &id(kind), None, &Say::Text(text.into()), None, noon()).unwrap())
}

fn marked(c: &Connection) -> i64 {
    c.query_row("SELECT COUNT(*) FROM temp.calc_marks", [], |r| r.get(0)).unwrap()
}

// ---- What each one gives ----

/// Each function, typed in English (shown in English) and in French (shown in French), gives the
/// same tree and the same result; what is shown back, typed again, is that tree too.
#[test]
fn every_function_in_both_languages() {
    let Studio { c, atelier, website, .. } = studio();
    let project: Vec<(&str, &str, Json)> = vec![
        ("Hours × Rate", "Hours * Rate", json!(1920)),
        ("1 + 2 × 3 − 4 ÷ 2", "1 + 2 * 3 - 4 / 2", json!(5)),
        ("(1 + 2) × 3", "(1 + 2) × 3", json!(9)),
        ("10 − (3 − 2) − 1", "10 - (3 - 2) - 1", json!(8)),
        ("−Hours + 40", "-Hours + 40", json!(8)),
        ("1.5 + 0.25", "1,5 + 0,25", json!(1.75)),
        ("round(Price ÷ 7, 2)", "arrondi(Price ÷ 7; 2)", json!(274.29)),
        ("round(2.5)", "arrondi(2,5)", json!(3)),
        ("if(Paid, \"yes\", \"no\")", "si(Paid; « yes »; « no »)", json!("yes")),
        ("if(not Paid, \"late\")", "si(non Paid; \"late\")", json!(null)),
        ("if(Paid and Hours > 40, 1, 2)", "si(Paid et Hours > 40; 1; 2)", json!(2)),
        ("if(Paid or Hours > 40, 1, 2)", "si(Paid ou Hours > 40; 1; 2)", json!(1)),
        ("not Paid", "pas Paid", json!(0)),
        ("Price = 1920", "Price = 1920", json!(1)),
        ("Price ≠ 1920", "Price <> 1920", json!(0)),
        ("Price < 1920", "Price < 1920", json!(0)),
        ("Price ≤ 1920", "Price <= 1920", json!(1)),
        ("Price > 1919", "Price > 1919", json!(1)),
        ("Price ≥ 1921", "Price >= 1921", json!(0)),
        ("Status = \"late\"", "Status = « late »", json!(1)),
        ("Deadline − today", "Deadline - aujourd'hui", json!(20)),
        ("days(today, Deadline)", "jours(aujourd’hui; Deadline)", json!(20)),
        ("Deadline + 7", "Deadline + 7", json!("2027-01-15")),
        ("Deadline − 8", "Deadline − 8", json!("2026-12-31")),
        ("Deadline − Hours", "Deadline − Hours", json!("2026-12-07")),
        ("Deadline > 2026-12-31", "Deadline > 2026-12-31", json!(1)),
        ("today", "aujourd’hui", json!("2026-12-19")),
        ("month(Deadline)", "mois(Deadline)", json!(1)),
        ("week(Deadline)", "semaine(Deadline)", json!(1)),
        ("week(today)", "semaine(aujourd’hui)", json!(51)),
        ("words(name, \" · \", Note)", "texte(nom; \" · \"; Note)", json!("Website · Frank")),
        ("name + \", \" + Note", "nom + \", \" + Note", json!("Website, Frank")),
        ("empty(Spare)", "vide(Spare)", json!(1)),
        ("empty(Price)", "vide(Price)", json!(0)),
        ("open tasks", "tâches à faire", json!(2)),
        ("done tasks", "tâches faites", json!(3)),
        ("done tasks ÷ (open tasks + done tasks)", "tâches faites ÷ (tâches à faire + tâches faites)", json!(0.6)),
        ("next time", "prochaine date", json!("2026-12-20")),
        ("Client.Discount", "Client.Discount", json!(10)),
        ("Client.Since", "Client.Since", json!("2020-02-29")),
        ("Client.City", "Client.City", json!("Lyon")),
        ("Client", "Client", json!("Atelier Bois")),
        ("Price × (1 − Client.Discount ÷ 100)", "Price × (1 − Client.Discount ÷ 100)", json!(1728)),
    ];
    let client: Vec<(&str, &str, Json)> = vec![
        ("sum(Projects.Price)", "somme(Projects.Price)", json!(2910)),
        ("sum(Projects.Price where Paid)", "somme(Projects.Price où Paid)", json!(1920)),
        ("sum(Projects.Price where not Paid)", "somme(Projects.Price où non Paid)", json!(990)),
        ("sum(Projects.(Hours × Rate))", "somme(Projects.(Hours × Rate))", json!(2910)),
        ("average(Projects.Price)", "moyenne(Projects.Price)", json!(1455)),
        ("smallest(Projects.Price)", "minimum(Projects.Price)", json!(990)),
        ("largest(Projects.Price)", "maximum(Projects.Price)", json!(1920)),
        ("count(Projects)", "nombre(Projects)", json!(2)),
        ("count(Projects where Deadline < today)", "nombre(Projects où Deadline < aujourd’hui)", json!(1)),
        ("count(Projects where Status = \"Late\")", "nombre(Projects où Status = \"Late\")", json!(1)),
        ("count(Projects.Paid)", "nombre(Projects.Paid)", json!(1)),
        ("count(Projects.Note)", "nombre(Projects.Note)", json!(1)),
        ("share(Projects.Paid)", "part(Projects.Paid)", json!(50)),
        ("earliest(Projects.Deadline)", "premier(Projects.Deadline)", json!("2026-12-01")),
        ("latest(Projects.Deadline)", "dernier(Projects.Deadline)", json!("2027-01-08")),
        ("join(Projects.name where Paid)", "liste(Projects.nom où Paid)", json!("Website")),
        ("sum(Projects.open tasks)", "somme(Projects.tâches à faire)", json!(2)),
        ("sum(Projects.Price) + 1", "somme(Projects.Price) + 1", json!(2911)),
    ];
    for (kind, row, all) in [("Project", &website, project), ("Client", &atelier, client)] {
        for (en, fr, want) in all {
            let e = typed(&c, kind, en, row);
            let f = french(|| typed(&c, kind, fr, row));
            let got = serde_json::to_value(&e.cell).unwrap();
            assert!(if want.is_number() { got.as_f64() == want.as_f64() } else { got == want }, "{en}: {got}, not {want}");
            assert_eq!((&e.tree, &e.cell, e.gives), (&f.tree, &f.cell, f.gives), "{en} / {fr}");
            // Shown back, and each language's words understood in the other.
            assert_eq!(typed(&c, kind, &e.text, row).tree, e.tree, "{en} shown as {}", e.text);
            french(|| assert_eq!(typed(&c, kind, &f.text, row).tree, e.tree, "{fr} shown as {}", f.text));
            assert_eq!(tried(&c, kind, Say::Tree(e.tree.clone()), row), e, "{en}, picked");
        }
    }
    // As the sketches write them.
    let shown = |kind: &str, text: &str, row: &str| typed(&c, kind, text, row).text;
    assert_eq!(shown("Client", "SUM( projects . price WHERE paid )", &atelier), "sum(Projects.Price where Paid)");
    assert_eq!(french(|| shown("Client", "sum(projects.price where paid)", &atelier)), "somme(Projects.Price où Paid)");
    assert_eq!(shown("Project", "Price>100", &website), "Price > 100");
    assert_eq!(shown("Project", "days(today,Deadline)", &website), "Deadline − today");
    assert_eq!(french(|| shown("Project", "arrondi(Price/3;1)", &website)), "arrondi(Price ÷ 3 ; 1)");
    assert_eq!(shown("Project", "Client.Discount", &website), "sum(Client.Discount)");
}

/// The sentence of choices makes the tree the typed text does.
#[test]
fn picked_and_typed_are_one_tree() {
    let Studio { c, atelier, .. } = studio();
    let picked = json!({ "how": "sum", "link": id("Project.Client"), "side": "to", "what": { "own": id("Project.Price") }, "only": { "own": id("Project.Paid") } });
    assert_eq!(typed(&c, "Client", "sum(Projects.Price where Paid)", &atelier).tree, picked);
    let t = tried(&c, "Client", Say::Tree(picked), &atelier);
    assert_eq!((t.text.as_str(), t.gives, t.cell), ("sum(Projects.Price where Paid)", "number", Some(Cell::Num(1920.0))));
    // Tried on the kind's first by name when no row is said, never one in the Trash.
    let first = |kind: &str| ok(try_it(&c, &id(kind), None, &Say::Text("name".into()), None, noon()).unwrap()).cell;
    assert_eq!(first("Project"), words("Brochure"));
    let n: i64 = c.query_row("SELECT id FROM notes WHERE title = 'Brochure'", [], |r| r.get(0)).unwrap();
    things::trash(&c, &[n], None, lk()).unwrap();
    assert_eq!(first("Project"), words("Website"));
    kind(&c, "Book");
    assert_eq!(first("Book"), None);
}

/// Numbers as people write them.
#[test]
fn numbers_in_each_languages_signs() {
    let Studio { c, website, .. } = studio();
    let n = |t: &str| match typed(&c, "Project", t, &website).cell {
        Some(Cell::Num(n)) => n,
        other => panic!("{t}: {other:?}"),
    };
    assert_eq!(n("1920.5"), 1920.5);
    assert_eq!(n(".5"), 0.5);
    assert_eq!(n("1 920.5"), 1920.5);
    assert_eq!(n("round(1.234, 1)"), 1.2);
    assert_eq!(n("round(1.234,1)"), 1.2, "a comma is between parts in English");
    assert_eq!(n("arrondi(1,234; 1)"), 1.2, "French typed in an English Dobo: the ; says so");
    let says = |t: &str| typed(&c, "Project", t, &website).cell;
    french(|| {
        assert_eq!(n("1\u{202f}920,50"), 1920.5);
        assert_eq!(n("1.5"), 1.5);
        assert_eq!(n("round(1.234,1)"), 1.2);
        assert_eq!(typed(&c, "Project", "1234.5 + 0,25", &website).text, "1234,5 + 0,25");
        assert_eq!(says("texte(1,5; « h »)"), words("1,5h"));
        assert_eq!(says("texte(\"le \"; Deadline)"), words("le 8 janv. 2027"));
    });
    assert_eq!(says("words(1.5, \"h\")"), words("1.5h"));
    assert_eq!(says("words(\"by \", Deadline)"), words("by 8 Jan 2027"));
}

#[test]
fn an_empty_cell_adds_nothing_and_multiplies_to_nothing() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    let p = |t: &str| typed(&c, "Project", t, &website).cell;
    let n = |x: f64| Some(Cell::Num(x));
    assert_eq!(p("Spare + 5"), n(5.0));
    assert_eq!(p("5 − Spare"), n(5.0));
    assert_eq!(p("Spare − 5"), n(-5.0));
    for nothing in ["Spare", "Spare + Spare", "Spare × 5", "5 ÷ Spare", "Spare ÷ 5", "round(Spare)", "(next time − today) × Spare"] {
        assert_eq!(p(nothing), None, "{nothing}");
    }
    assert_eq!(p("Spare < 5"), n(0.0), "nothing is neither less nor more");
    assert_eq!(p("Spare > 5"), n(0.0));
    assert_eq!(p("Spare = 0"), n(0.0));
    assert_eq!(p("Price ÷ 0"), Some(Cell::Err { err: "zero".into() }));
    assert_eq!(p("empty(Price ÷ 0)"), n(1.0));
    // Over a link: a sum of nothing is 0, an average of nothing is nothing.
    let a = |t: &str| typed(&c, "Client", t, &atelier).cell;
    assert_eq!(a("sum(Projects.Spare)"), n(0.0));
    assert_eq!(a("count(Projects where Price > 9999)"), n(0.0));
    for nothing in ["average(Projects.Spare)", "smallest(Projects.Spare)", "latest(Projects.Deadline where Price > 9999)", "join(Projects.Note where not Paid)", "share(Projects.Paid where Price > 9999)"] {
        assert_eq!(a(nothing), None, "{nothing}");
    }
    // Divided by zero on one row: as empty in the total.
    set(&c, &brochure, "Project.Hours", json!(0));
    assert_eq!(a("sum(Projects.(Price ÷ Hours))"), n(60.0));
    // Never filled, or compared with no words at all: the same nothing.
    assert_eq!(typed(&c, "Project", "Note = \"\"", &brochure).cell, n(1.0));
}

#[test]
fn a_tick_is_yes_or_no_never_empty() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    for (row, paid) in [(&website, 1.0), (&brochure, 0.0)] {
        assert_eq!(typed(&c, "Project", "Paid", row).cell, Some(Cell::Num(paid)));
        assert_eq!(typed(&c, "Project", "empty(Paid)", row).cell, Some(Cell::Num(0.0)));
        assert_eq!(typed(&c, "Project", "Paid + 1", row).cell, Some(Cell::Num(paid + 1.0)));
    }
    let a = |t: &str| typed(&c, "Client", t, &atelier).cell;
    assert_eq!(a("sum(Projects.Paid)"), Some(Cell::Num(1.0)));
    assert_eq!(a("average(Projects.Paid)"), Some(Cell::Num(0.5)));
    // A calculation that says yes or no counts as a tick does.
    calc(&c, "Project.Big", "Price > 1000");
    assert_eq!(a("count(Projects.Big)"), Some(Cell::Num(1.0)));
    // Unticked again: no, and nothing of it stays to keep the note.
    set(&c, &website, "Project.Paid", json!(0));
    assert_eq!(get(&c, &website, "Project.Paid"), None);
    assert_eq!(a("count(Projects where Paid)"), Some(Cell::Num(0.0)));
}

#[test]
fn money_is_rounded_to_what_is_shown() {
    let Studio { c, website, .. } = studio();
    let n = |t: &str| typed(&c, "Project", t, &website).cell;
    assert_eq!(n("0.1 + 0.2"), Some(Cell::Num(0.3)));
    assert_eq!(n("round(1.005, 2)"), Some(Cell::Num(1.01)));
    assert_eq!(n("round(−2.5)"), Some(Cell::Num(-3.0)));
    assert_eq!(n("1234567.891 × 1"), Some(Cell::Num(1234567.891)));
    let big = "9".repeat(200);
    assert_eq!(n(&format!("{big} × {big}")), Some(Cell::Err { err: "big".into() }));
    // A calculation's own decimals: what is shown is what is added up after.
    let options = json!({ "calc": tree(&c, "Project", "Price ÷ 7"), "unit": " €", "decimals": 2 });
    field(&c, "Project.Seventh", "calc", options);
    assert_eq!(num(&c, &website, "Project.Seventh"), 274.29);
    calc(&c, "Project.Week", "Seventh × 7");
    assert_eq!(num(&c, &website, "Project.Week"), 1920.03);
}

/// Days are the calendar's: a change of hour neither adds nor takes one; a task's day is the
/// day it is here.
#[test]
fn days_over_a_change_of_hour() {
    let Studio { c, website, note, .. } = studio();
    let p = |t: &str| serde_json::to_value(typed(&c, "Project", t, &website).cell).unwrap();
    for (a, b, days) in [("2026-03-28", "2026-03-30", 2.0), ("2026-10-24", "2026-10-26", 2.0), ("2026-03-07", "2026-03-09", 2.0), ("2024-02-28", "2024-03-01", 2.0), ("2026-12-31", "2027-01-01", 1.0)] {
        assert_eq!(p(&format!("{b} − {a}")), json!(days), "{a} to {b}");
        assert_eq!(p(&format!("{a} + {days}")), json!(b));
        assert_eq!(p(&format!("{b} − {days}")), json!(a));
    }
    assert_eq!(p("week(2027-01-01)"), json!(53.0));
    assert_eq!(p("2026-12-21 + 99999999"), json!({ "err": "big" }));
    calc(&c, "Project.Next", "next time");
    for day in ["2026-03-29", "2026-10-25", "2026-03-08", "2026-11-01"] {
        for time in ["040000", "233000"] {
            c.execute("UPDATE items SET due_at = ?2 WHERE note_id = ?1", params![note, crate::clock::from_stamp(&format!("{day}_{time}")).unwrap()]).unwrap();
            settle(&c, noon()).unwrap();
            assert_eq!(get(&c, &website, "Project.Next"), words(day), "{time}");
        }
    }
    // The same in zones that do change, whatever this computer's is.
    for (zone, before, after) in [(crate::clock::zones::paris(), 1_774_738_800_000, 1_774_821_600_000), (crate::clock::zones::new_york(), 1_772_946_000_000, 1_773_028_800_000)] {
        // (Midnight of the short Sunday, and of the Monday 23 hours later.)
        let (a, b) = (value::day_at(&zone, before).unwrap(), value::day_at(&zone, after).unwrap());
        assert_eq!((b - a, value::day_at(&zone, before - 1).unwrap()), (1, a - 1));
    }
}

/// A note's tasks as its "2 to do" counts them: not its ideas, nor the steps of its tasks.
#[test]
fn steps_and_ideas_are_not_tasks_of_the_note() {
    let Studio { c, website, note, .. } = studio();
    calc(&c, "Project.Open", "open tasks");
    let t = task(&c, note, "Print", None, false);
    assert_eq!(settle(&c, noon()).unwrap().len(), 1);
    assert_eq!(num(&c, &website, "Project.Open"), 3.0);
    let mut step = db::get_item(&c, task(&c, note, "Ink", None, false)).unwrap();
    step.parent_id = Some(t);
    db::update_item(&c, &step).unwrap();
    settle(&c, noon()).unwrap();
    assert_eq!(num(&c, &website, "Project.Open"), 3.0, "made a step: no longer counted");
    step.parent_id = None;
    db::update_item(&c, &step).unwrap();
    settle(&c, noon()).unwrap();
    assert_eq!(num(&c, &website, "Project.Open"), 4.0);
    step.kind = "idea".into();
    db::update_item(&c, &step).unwrap();
    settle(&c, noon()).unwrap();
    assert_eq!(num(&c, &website, "Project.Open"), 3.0);
}

// ---- What is refused, and how it is said ----

#[test]
fn what_dobo_cannot_read_is_named() {
    let Studio { c, .. } = studio();
    for (text, part) in [
        ("Prise × 2", "Prise"),
        ("Price × ", "Price ×"),
        ("", ""),
        ("sum(Price)", "Price"),
        ("Hours Rate", "Rate"),
        ("if(Paid)", "if"),
        ("Price ! 2", "!"),
        ("A1 + 2", "A1"),
        ("2026-13-45 + 1", "2026-13-45"),
        ("\"late", "\"late"),
        ("Client.Prise", "Prise"),
        ("(Price", "(Price"),
    ] {
        assert_eq!(refused(&c, "Project", text), ("unread", vec![part.to_string()]), "{text}");
    }
    // A chain goes through the other row's own calculation, never two links at once.
    assert_eq!(refused(&c, "Client", "sum(Projects.(Client.Discount))").0, "unread");
    for long in ["(".repeat(9000), "not ".repeat(2400), vec!["1"; 201].join("+"), "1".repeat(10_001)] {
        assert_eq!(refused(&c, "Project", &long).0, "limit");
    }
    for bad in [json!({ "n": "5" }), json!({ "do": "eval", "of": [] }), json!({ "do": "+", "of": [{ "n": 1 }] }), json!({ "how": "sum", "link": id("Project.Client"), "side": "to" }), json!([]), json!({ "own": "where" })] {
        assert_eq!(no(try_it(&c, &id("Client"), None, &Say::Tree(bad.clone()), None, noon()).unwrap()).0, "unread", "{bad}");
    }
    assert_eq!(no(try_it(&c, &id("Nothing"), None, &Say::Text("1".into()), None, noon()).unwrap()).0, "gone");
    assert_eq!(marked(&c), 0, "trying writes nothing");
}

#[test]
fn a_value_of_the_wrong_sort_is_refused_when_it_is_made() {
    let Studio { c, .. } = studio();
    for (kind, text, want) in [
        ("Project", "Price + Deadline × 2", "number"),
        ("Project", "Note × 2", "number"),
        ("Project", "round(name)", "number"),
        ("Project", "if(Paid, \"late\", 5)", "text"),
        ("Project", "if(Paid, Deadline, 5)", "date"),
        ("Project", "month(Price)", "date"),
        ("Project", "days(Price, today)", "date"),
        ("Project", "Price < Deadline", "number"),
        ("Project", "Deadline = Note", "date"),
        ("Project", "Deadline + Deadline", "number"),
        ("Client", "sum(Projects.Deadline)", "number"),
        ("Client", "sum(Projects.Note)", "number"),
        ("Client", "earliest(Projects.Price)", "date"),
        ("Client", "largest(Projects.name)", "number"),
    ] {
        let (why, names) = refused(&c, kind, text);
        assert_eq!((why, names[0].as_str()), ("type", want), "{text}: {names:?}");
    }
    assert_eq!(refused(&c, "Project", "Price < Deadline").1, ["number", "Deadline"], "and the part that isn't one");
    // What is another kind's can't be read here, nor what was taken out.
    let other = json!({ "own": id("Client.City") });
    assert_eq!(no(try_it(&c, &id("Project"), None, &Say::Tree(other), None, noon()).unwrap()).0, "gone");
    ok(write(&c, json!([{ "do": "field_set", "id": id("Project.Rate"), "gone": true }])));
    assert_eq!(refused(&c, "Project", "Hours × Rate"), ("gone", vec!["Rate".to_string()]));
}

// ---- Loops ----

#[test]
fn a_loop_is_refused_with_the_names_that_go_round() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    calc(&c, "Project.Cost", "Hours × Rate");
    calc(&c, "Client.Cost", "sum(Projects.Cost)");
    calc(&c, "Client.Result", "sum(Projects.Price) − Cost");
    let before = (num(&c, &atelier, "Client.Cost"), num(&c, &atelier, "Client.Result"));
    let round = |of: &str, text: &str| no(calc_as(&c, of, text));
    let way = |of: &[&str]| ("round", of.iter().map(|s| s.to_string()).collect::<Vec<_>>());
    // Its own field; two of one kind; through a link and its back side; in an "only where".
    assert_eq!(round("Project.Cost", "Cost + 1"), way(&["Project › Cost", "Project › Cost"]));
    assert_eq!(round("Client.Cost", "Result + 1"), way(&["Client › Cost", "Client › Result", "Client › Cost"]));
    assert_eq!(round("Project.Cost", "Client.Cost"), way(&["Project › Cost", "Client › Cost", "Project › Cost"]));
    assert_eq!(round("Project.Cost", "if(Client.Result > 0, 1)"), way(&["Project › Cost", "Client › Result", "Client › Cost", "Project › Cost"]));
    calc(&c, "Project.Dear", "Client.Cost > 100");
    assert_eq!(round("Client.Cost", "count(Projects where Dear)"), way(&["Client › Cost", "Project › Dear", "Client › Cost"]));
    // Said already while it is made.
    let said = try_it(&c, &id("Project"), Some(&id("Project.Cost")), &Say::Text("Client.Cost".into()), None, noon()).unwrap();
    assert_eq!(no(said), way(&["Project › Cost", "Client › Cost", "Project › Cost"]));
    assert_eq!(marked(&c), 0, "a refusal leaves no mark");
    assert_eq!((num(&c, &atelier, "Client.Cost"), num(&c, &atelier, "Client.Result")), before);
    assert_eq!(num(&c, &website, "Project.Cost"), 1920.0);
    // A total of one's own kind (a project and its sub-projects) is a loop of details too, even
    // where the things themselves don't go round.
    link(&c, "Project.Part of", "Project.Parts", false);
    assert_eq!(round("Project.Cost", "Hours × Rate + sum(Parts.Cost)"), way(&["Project › Cost", "Project › Cost"]));
    // But two things naming each other don't go round by themselves.
    set(&c, &website, "Project.Part of", json!([brochure]));
    set(&c, &brochure, "Project.Part of", json!([website]));
    calc(&c, "Project.Around", "sum(Parts.Price)");
    right(&c, noon(), "things in a ring");
    assert_eq!(num(&c, &website, "Project.Around"), 990.0);
}

/// Total reads Cost; Cost taken out; Share reads Total; Cost, made to read Share, put back.
#[test]
fn a_loop_through_a_detail_taken_out() {
    let Studio { c, website, .. } = studio();
    calc(&c, "Project.Cost", "Hours × Rate");
    calc(&c, "Project.Total", "Cost + 1");
    ok(write(&c, json!([{ "do": "field_set", "id": id("Project.Cost"), "gone": true }])));
    assert_eq!(why_not(&c, &website, "Project.Total"), "gone");
    calc(&c, "Project.Share", "Total × 2");
    let cost = json!({ "calc": tree(&c, "Project", "Share + 1") });
    let while_out = write(&c, json!([{ "do": "field_set", "id": id("Project.Cost"), "options": cost }]));
    assert_eq!(no(while_out).0, "round");
    // Already in the file that way (a crafted backup): putting it back is refused, and named.
    c.execute("UPDATE fields SET options = ?2 WHERE id = ?1", params![id("Project.Cost"), cost.to_string()]).unwrap();
    right(&c, noon(), "crafted");
    let back = json!([{ "do": "field_set", "id": id("Project.Cost"), "gone": false }]);
    assert_eq!(no(write(&c, back.clone())).0, "round");
    // The other end mended: it comes back.
    calc(&c, "Project.Share", "Price × 2");
    ok(write(&c, back));
    assert_eq!((num(&c, &website, "Project.Cost"), num(&c, &website, "Project.Total")), (3841.0, 3842.0));
}

/// As a crafted backup brings it, past every door: an error where it goes round, nothing hangs,
/// the rest goes on, and mending it brings the numbers back.
#[test]
fn a_loop_already_in_the_file_is_said_and_ends() {
    for whole in [1, usize::MAX] {
        let Studio { c, atelier, website, .. } = studio();
        calc(&c, "Project.Cost", "Hours × Rate");
        calc(&c, "Client.Cost", "sum(Projects.Cost)");
        calc(&c, "Client.Billed", "sum(Projects.Price where Paid)");
        let over = json!({ "calc": { "how": "sum", "link": id("Project.Client"), "side": "from", "what": { "own": id("Client.Cost") } } });
        work::WHOLE.set(Some(whole));
        c.execute("UPDATE fields SET options = ?2 WHERE id = ?1", params![id("Project.Cost"), over.to_string()]).unwrap();
        right(&c, noon(), "a loop");
        assert_eq!((why_not(&c, &website, "Project.Cost"), why_not(&c, &atelier, "Client.Cost")), ("round".into(), "round".into()));
        assert_eq!(num(&c, &atelier, "Client.Billed"), 1920.0);
        set(&c, &website, "Project.Hours", json!(40));
        right(&c, noon(), "a value in the loop");
        calc(&c, "Project.Cost", "Hours × Rate");
        assert_eq!(num(&c, &atelier, "Client.Cost"), 2400.0 + 990.0);
        // Nonsense in a calculation's place: unread, and nothing else stops.
        let deep = format!("{{\"calc\":{}{{\"n\":1}}{}}}", "{\"do\":\"not\",\"of\":[".repeat(9000), "]}".repeat(9000));
        for junk in ["not json", "{}", "{\"calc\":{\"do\":\"run\"}}", "{\"calc\":5}", &deep] {
            c.execute("UPDATE fields SET options = ?2 WHERE id = ?1", params![id("Project.Cost"), junk]).unwrap();
            right(&c, noon(), "junk");
            assert_eq!(why_not(&c, &website, "Project.Cost"), "unread");
        }
        work::WHOLE.set(None);
    }
}

#[test]
fn thousands_in_a_row_and_words_that_double() {
    let Studio { c, website, .. } = studio();
    let mut st = c.prepare("INSERT INTO fields (id, kind, name, type, options) VALUES (?1, ?2, 'f', 'calc', ?3)").unwrap();
    for i in 0..3000 {
        let own = json!({ "own": if i == 0 { "name".to_string() } else { id(&format!("f.{}", i - 1)) } });
        st.execute([id(&format!("f.{i}")), id("Project"), json!({ "calc": { "do": "words", "of": [own, own] } }).to_string()]).unwrap();
    }
    drop(st);
    right(&c, noon(), "3,000 in a row");
    let Some(Cell::Text(last)) = get(&c, &website, "f.2999") else { panic!() };
    assert_eq!(last.chars().count(), 1001, "a result's words are cut");
}

// ---- What is worked out again ----

#[test]
fn a_value_changes_what_reads_it_however_far() {
    let Studio { c, atelier, website, note, .. } = studio();
    calc(&c, "Project.Cost", "round(Hours × Rate, 2)");
    calc(&c, "Client.Cost", "sum(Projects.Cost)");
    calc(&c, "Client.Open", "sum(Projects.open tasks)");
    calc(&c, "Client.Names", "join(Projects.name where Paid)");
    // In the answer itself, for what goes through Dobo's door.
    let changed = set(&c, &website, "Project.Hours", json!(10));
    let mut got: Vec<(&str, Option<Cell>)> = changed.results.iter().map(|r| (if r.address == atelier { "client" } else { "project" }, r.cell.clone())).collect();
    got.sort_by_key(|g| g.0);
    assert_eq!(got, [("client", Some(Cell::Num(1590.0))), ("project", Some(Cell::Num(600.0)))]);
    assert_eq!(marked(&c), 0);
    // After it, for a tick, a name, a note put away (keeper.rs settles).
    let it = db::timed_items(&c).unwrap().remove(0);
    db::update_item(&c, &Item { done_at: Some(5), ..it }).unwrap();
    assert!(marked(&c) > 0);
    let said = settle(&c, noon()).unwrap();
    assert_eq!(said.iter().map(|r| (&r.address, &r.cell)).collect::<Vec<_>>(), [(&atelier, &Some(Cell::Num(1.0)))]);
    let n = db::get_note(&c, note).unwrap();
    db::update_note(&c, &Note { title: "Site".into(), ..n }).unwrap();
    settle(&c, noon()).unwrap();
    assert_eq!(get(&c, &atelier, "Client.Names"), words("Site"));
    // Nothing to say: nothing written.
    let was = c.total_changes();
    assert!(settle(&c, noon()).unwrap().is_empty());
    assert_eq!(c.total_changes(), was);
}

/// The owner's open question, one switch: archived things count across a link or not; the Trash,
/// and what is told to go for good, never.
#[test]
fn archived_counts_or_not_and_the_trash_never() {
    for counts in [true, false] {
        work::ARCHIVED.set(Some(counts));
        let Studio { c, atelier, website, note, .. } = studio();
        calc(&c, "Client.Billed", "sum(Projects.Price)");
        calc(&c, "Project.Net", "Price × 2");
        let billed = |when: &str, with: bool| {
            right(&c, noon(), when);
            assert_eq!(num(&c, &atelier, "Client.Billed"), if with { 2910.0 } else { 990.0 }, "{when}, archived counts: {counts}");
        };
        billed("there", true);
        let n = db::get_note(&c, note).unwrap();
        db::update_note(&c, &Note { archived: true, archived_at: Some(5), ..n.clone() }).unwrap();
        billed("archived", counts);
        things::trash(&c, &[note], None, lk()).unwrap();
        billed("from the Archive to the Trash", false);
        assert_eq!(num(&c, &website, "Project.Net"), 3840.0, "its own go on");
        things::untrash(&c, &[things::Back { id: note, archived: true, archived_at: Some(5) }]).unwrap();
        billed("back in the Archive", counts);
        db::update_note(&c, &n).unwrap();
        billed("restored", true);
        c.execute("UPDATE things SET away = 'gone' WHERE note_id = ?1", [note]).unwrap();
        billed("told to go", false);
        work::ARCHIVED.set(None);
    }
    const { assert!(work::ARCHIVED_COUNTS) };
}

/// A link to anything counts plain notes and boards too, by their names as they change.
#[test]
fn a_link_to_anything_counts_plain_notes_and_boards() {
    let Studio { c, website, .. } = studio();
    field(&c, "Project.See", "link", json!({ "to": null, "back": null, "many": true }));
    calc(&c, "Project.Seen", "count(See)");
    calc(&c, "Project.Names", "join(See.name)");
    let plain = db::create_note(&c, "Milk", "work", "soft", "Butter").unwrap();
    let address = |of: Ref| ok(crate::vault::address_for(&c, &of).unwrap()).thing.address;
    let board = crate::places::create(&c, "work", "board", None, "Studio", None).unwrap();
    let (a, b) = (address(Ref::Note(plain.id)), address(Ref::Place(board.id)));
    set(&c, &website, "Project.See", json!([a, b]));
    assert_eq!((num(&c, &website, "Project.Seen"), get(&c, &website, "Project.Names")), (2.0, words("Milk, Studio")));
    crate::places::rename(&c, board.id, "Office", None).unwrap();
    db::update_note(&c, &Note { title: "Bread".into(), ..plain.clone() }).unwrap();
    right(&c, noon(), "renamed");
    assert_eq!(get(&c, &website, "Project.Names"), words("Bread, Office"));
    db::delete_note(&c, plain.id).unwrap();
    crate::places::delete(&c, board.id).unwrap();
    right(&c, noon(), "gone");
    assert_eq!(num(&c, &website, "Project.Seen"), 0.0);
    assert_eq!(refused(&c, "Project", "sum(See.Price)").0, "unread", "it may be of any kind");
}

#[test]
fn a_type_changed_and_back() {
    let Studio { c, atelier, website, .. } = studio();
    calc(&c, "Client.Billed", "sum(Projects.Price)");
    calc(&c, "Project.Twice", "Price × 2");
    let typ = |t: &str| ok(write(&c, json!([{ "do": "field_set", "id": id("Project.Price"), "type": t }])));
    typ("text");
    assert_eq!(get(&c, &website, "Project.Price"), words("1920"), "its words");
    let there: Option<f64> = c.query_row("SELECT num FROM details WHERE address = ?1 AND field = ?2", [&website, &id("Project.Price")], |r| r.get(0)).unwrap();
    assert_eq!(there, Some(1920.0), "nothing is rewritten");
    assert_eq!(why_not(&c, &atelier, "Client.Billed"), "type", "words aren't added up");
    set(&c, &website, "Project.Price", json!("about 300"));
    assert_eq!(why_not(&c, &atelier, "Client.Billed"), "type");
    typ("number");
    assert_eq!(get(&c, &website, "Project.Price"), words("about 300"), "kept until a number replaces it");
    assert_eq!((num(&c, &atelier, "Client.Billed"), get(&c, &website, "Project.Twice")), (990.0, None));
    let option = |of: &str, key: &str| c.query_row("SELECT json_extract(options, ?2) FROM fields WHERE id = ?1", [id(of), format!("$.{key}")], |r| r.get::<_, String>(0)).unwrap();
    assert_eq!(option("Project.Price", "unit"), " €", "its unit came back with it");
    set(&c, &website, "Project.Price", json!(300));
    assert_eq!(num(&c, &atelier, "Client.Billed"), 1290.0);
    // What a calculation gives is kept right too, for the page.
    calc(&c, "Project.Plain", "if(Paid, Price, Price)");
    calc(&c, "Project.Plainer", "Plain");
    assert_eq!(option("Project.Plainer", "gives"), "number");
    let changed = typ("date");
    assert_eq!((option("Project.Plain", "gives"), option("Project.Plainer", "gives")), ("date".into(), "date".into()));
    assert!(changed.fields.iter().any(|f| f.id == id("Project.Plainer")), "and said");
}

#[test]
fn choices_are_read_by_name_and_a_new_name_is_followed() {
    let Studio { c, atelier, website, .. } = studio();
    calc(&c, "Project.Says", "Status");
    calc(&c, "Client.Late", "count(Projects where Status = \"Late\")");
    let choices = |of: Json| ok(write(&c, json!([{ "do": "field_set", "id": id("Project.Status"), "options": { "choices": of } }])));
    choices(json!([{ "id": "0000000a", "name": "Overdue" }, { "id": "0000000b", "name": "On time" }]));
    assert_eq!((get(&c, &website, "Project.Says"), num(&c, &atelier, "Client.Late")), (words("Overdue"), 1.0));
    // The last choices taken off: nothing to read, nothing breaks; put back, all is as before.
    choices(json!([]));
    assert_eq!((get(&c, &website, "Project.Says"), num(&c, &atelier, "Client.Late")), (None, 0.0));
    assert_eq!(get(&c, &website, "Project.Status"), words("0000000a"));
    choices(json!([{ "id": "0000000a", "name": "Overdue" }]));
    assert_eq!(num(&c, &atelier, "Client.Late"), 1.0);
    right(&c, noon(), "choices");
}

/// Words stored by a calculation that gives a date today, on a thing with none: taken away, not
/// taken for nothing (found by the random changes).
#[test]
fn no_result_outlives_what_it_was() {
    let Studio { c, website, .. } = studio();
    calc(&c, "Project.Says", "Note");
    let left = || c.query_row("SELECT COUNT(*) FROM results", [], |r| r.get::<_, i64>(0)).unwrap();
    assert_eq!(left(), 1);
    set(&c, &website, "Project.Deadline", json!(null));
    calc(&c, "Project.Says", "if(Price > 5000, Deadline, Deadline)");
    assert_eq!(left(), 1, "the other's");
    c.execute("UPDATE results SET num = NULL, text = 'words', err = NULL", []).unwrap();
    c.execute("INSERT OR REPLACE INTO results (address, field) VALUES (?1, ?2)", [&website, &id("Project.Says")]).unwrap();
    c.execute("INSERT INTO temp.calc_marks (what, field) SELECT 'field', id FROM fields", []).unwrap();
    right(&c, noon(), "old results");
    assert_eq!(left(), 1);
}

/// A kind or a detail taken out: what reads it says so; Undo, or its name again after a restart,
/// brings the numbers back; 30 days later it is gone for good, and said so.
#[test]
fn a_kind_or_a_detail_taken_out_and_back() {
    let Studio { c, atelier, website, .. } = studio();
    calc(&c, "Client.Billed", "sum(Projects.Price)");
    calc(&c, "Project.City", "Client.City");
    for patch in [
        json!({ "do": "field_set", "id": id("Project.Price"), "gone": true }),
        json!({ "do": "field_set", "id": id("Project.Client"), "gone": true }),
        json!({ "do": "kind_set", "id": id("Project"), "gone": true }),
    ] {
        let out = ok(write(&c, json!([patch])));
        assert_eq!(why_not(&c, &atelier, "Client.Billed"), "gone", "{patch}");
        right(&c, noon(), "out");
        undo(&c, &out);
        assert_eq!((num(&c, &atelier, "Client.Billed"), get(&c, &website, "Project.City")), (2910.0, words("Lyon")), "Undo");
        // Out again, a restart, and back by its name (the page sends its id).
        ok(write(&c, json!([patch])));
        db::migrate(&c).unwrap();
        watch(&c).unwrap();
        let mut back = patch.clone();
        back["gone"] = json!(false);
        ok(write(&c, json!([back])));
        assert_eq!(num(&c, &atelier, "Client.Billed"), 2910.0, "its name again");
        right(&c, noon(), "back");
    }
    ok(write(&c, json!([{ "do": "kind_set", "id": id("Project"), "gone": true }])));
    let at = things::clock_now(&c, lk()).unwrap();
    assert!(kinds::purge(&c, at + 31 * things::DAY).unwrap() > 0);
    right(&c, noon(), "30 days later");
    assert_eq!(why_not(&c, &atelier, "Client.Billed"), "gone");
    assert_eq!(get(&c, &website, "Project.City"), None);
}

/// Each of Dobo's own ways of writing lines and notes is seen; what changes nothing read isn't.
#[test]
fn each_of_dobos_own_writes_is_seen() {
    let Studio { c, atelier, website, brochure, note } = studio();
    calc(&c, "Project.Open", "open tasks");
    calc(&c, "Project.Next", "next time");
    calc(&c, "Client.Open", "sum(Projects.Open)");
    let other: i64 = c.query_row("SELECT note_id FROM things WHERE address = ?1", [&brochure], |r| r.get(0)).unwrap();
    let it = db::timed_items(&c).unwrap().remove(0);
    let seen = |what: &str, marks: bool| {
        assert_eq!(marked(&c) > 0, marks, "{what}");
        right(&c, noon(), what);
    };
    db::update_item(&c, &Item { text: "Other".into(), ..it.clone() }).unwrap();
    seen("its words", false);
    c.execute("UPDATE items SET ring_state = 'ringing', rings = 1, sort = 3 WHERE id = ?1", [it.id]).unwrap();
    seen("a ring, a drag", false);
    db::update_item(&c, &Item { done_at: Some(noon()), ..it.clone() }).unwrap();
    seen("ticked", true);
    let ticked = db::get_item(&c, it.id).unwrap();
    db::update_item(&c, &Item { done_at: None, note_id: other, ..ticked }).unwrap();
    seen("moved to another note", true);
    assert_eq!((num(&c, &website, "Project.Open"), num(&c, &brochure, "Project.Open")), (1.0, 1.0));
    // Undo's INSERT OR REPLACE, on a line that has moved since: no delete trigger runs, and both
    // notes are seen all the same.
    db::restore_rows(&c, &[], std::slice::from_ref(&it), &[]).unwrap();
    seen("Undo", true);
    assert_eq!((num(&c, &website, "Project.Open"), num(&c, &brochure, "Project.Open"), num(&c, &atelier, "Client.Open")), (2.0, 0.0, 2.0));
    db::delete_item(&c, it.id).unwrap();
    seen("deleted", true);
    // A note deleted with its lines, and put back by Undo.
    let (n, lines) = (db::get_note(&c, note).unwrap(), db::load_all(&c).unwrap().items.into_iter().filter(|i| i.note_id == note).collect::<Vec<_>>());
    db::delete_note(&c, note).unwrap();
    seen("a note gone", true);
    assert_eq!(num(&c, &atelier, "Client.Open"), 0.0);
    db::restore_rows(&c, &[n], &lines, &[]).unwrap();
    seen("a note back", true);
    assert_eq!(num(&c, &atelier, "Client.Open"), 1.0);
    // A statement's own conflict rule takes the place of a trigger's: never a failure.
    c.execute("UPDATE OR ABORT items SET done_at = 11 WHERE note_id = ?1", [note]).unwrap();
    c.execute("UPDATE OR FAIL items SET done_at = 12 WHERE note_id = ?1", [note]).unwrap();
    seen("a conflict rule", true);
    // An ordinary to-do note: noted, and nothing to do.
    let plain = db::create_note(&c, "Groceries", "work", "soft", "Butter").unwrap();
    task(&c, plain.id, "Milk", None, false);
    assert!(settle(&c, noon()).unwrap().is_empty());
    assert_eq!(marked(&c), 0);
}

#[test]
fn a_change_taken_back_takes_its_marks_and_results_along() {
    let Studio { c, atelier, website, .. } = studio();
    calc(&c, "Client.Billed", "sum(Projects.Price)");
    let tx = c.unchecked_transaction().unwrap();
    set(&c, &website, "Project.Price", json!(1));
    c.execute("UPDATE items SET done_at = NULL", []).unwrap();
    assert_eq!(num(&c, &atelier, "Client.Billed"), 991.0);
    tx.rollback().unwrap();
    assert_eq!((marked(&c), num(&c, &atelier, "Client.Billed")), (0, 2910.0));
    assert_eq!(right(&c, noon(), "rolled back"), 0);
    // A full disk half-way through a statement.
    c.execute_batch("CREATE TEMP TRIGGER full BEFORE UPDATE ON main.items WHEN OLD.id = (SELECT MAX(id) FROM main.items) BEGIN SELECT RAISE(ABORT, 'full'); END").unwrap();
    assert!(c.execute("UPDATE items SET done_at = 99", []).is_err());
    assert_eq!(marked(&c), 0);
}

/// The calculations failing never takes a person's change with it: it is kept, and they are
/// tried again.
#[test]
fn a_change_is_kept_when_the_calculations_fail() {
    let Studio { c, atelier, website, .. } = studio();
    calc(&c, "Client.Billed", "sum(Projects.Price)");
    c.execute_batch("CREATE TEMP TRIGGER broken BEFORE INSERT ON main.results BEGIN SELECT RAISE(ABORT, 'broken'); END").unwrap();
    let changed = set(&c, &website, "Project.Price", json!(10));
    assert!(changed.results.is_empty() && changed.undo.is_some());
    assert_eq!(get(&c, &website, "Project.Price"), Some(Cell::Num(10.0)));
    assert!(marked(&c) > 0 && settle(&c, noon()).is_err());
    c.execute_batch("DROP TRIGGER temp.broken").unwrap();
    right(&c, noon(), "tried again");
    assert_eq!(num(&c, &atelier, "Client.Billed"), 1000.0);
    // Too long to wait for: the same, and everything is worked out beside.
    work::LONGEST.set(Some(Duration::ZERO));
    let changed = set(&c, &website, "Project.Price", json!(20));
    assert!(changed.results.is_empty() && marked(&c) > 0);
    assert!(settle_soon(&c, noon()).unwrap().is_none());
    let m = Mutex::new(c);
    assert!(everything(&m, Path::new(":memory:"), noon()).unwrap());
    work::LONGEST.set(None);
    let c = m.into_inner().unwrap();
    assert_eq!((marked(&c), num(&c, &atelier, "Client.Billed")), (0, 1010.0));
    // Without the triggers at all (they couldn't be made): the change is kept too.
    for t in triggers(&c) {
        c.execute_batch(&format!("DROP TRIGGER temp.{t}")).unwrap();
    }
    c.execute_batch("DROP TABLE temp.calc_marks").unwrap();
    set(&c, &website, "Project.Price", json!(30));
    assert_eq!(get(&c, &website, "Project.Price"), Some(Cell::Num(30.0)));
}

fn triggers(c: &Connection) -> Vec<String> {
    c.prepare("SELECT name FROM sqlite_temp_master WHERE type = 'trigger' AND name LIKE 'calc_%' ORDER BY name").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
}

// ---- A start, a restore ----

fn on_disk(s: &Studio) -> (std::path::PathBuf, Mutex<Connection>) {
    let dir = std::env::temp_dir().join(format!("dobo-calc-{}", db::test_tag()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("t.sqlite");
    s.c.execute("VACUUM INTO ?1", [file.to_str().unwrap()]).unwrap();
    let c = db::open(&file).unwrap();
    (file, Mutex::new(c))
}

/// Nothing is left in the file for an older Dobo to meet; what it ticked meanwhile is put right
/// at the next start.
#[test]
fn a_start_puts_right_what_an_older_dobo_did() {
    let s = studio();
    calc(&s.c, "Client.Open", "sum(Projects.open tasks)");
    let (file, notes) = on_disk(&s);
    watch(&notes.lock().unwrap()).unwrap();
    let older = Connection::open(&file).unwrap();
    assert_eq!(older.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger' OR name LIKE 'calc%'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    older.execute("UPDATE items SET done_at = 5", []).unwrap();
    drop(older);
    assert_eq!(marked(&notes.lock().unwrap()), 0);
    assert!(everything(&notes, &file, noon()).unwrap());
    assert!(!everything(&notes, &file, noon()).unwrap(), "a second time: nothing to say");
    let c = notes.into_inner().unwrap();
    assert_eq!(num(&c, &s.atelier, "Client.Open"), 0.0);
    // A trigger that went with its table (made again by a repair) is made again.
    let all = triggers(&c);
    c.execute_batch("DROP TRIGGER temp.calc_items_up").unwrap();
    watch(&c).unwrap();
    assert_eq!(triggers(&c), all);
}

/// Everything worked out beside the person: what they tick and rate meanwhile is neither lost nor
/// written over, wherever it falls.
#[test]
fn everything_again_beside_the_person() {
    let s = studio();
    calc(&s.c, "Client.Billed", "sum(Projects.Price)");
    calc(&s.c, "Client.Open", "sum(Projects.open tasks)");
    let (file, notes) = on_disk(&s);
    for at in [Pause::Read, Pause::Wrote] {
        {
            let c = notes.lock().unwrap();
            watch(&c).unwrap();
            c.execute("DELETE FROM results", []).unwrap();
        }
        let mut n = 0;
        everything_with(&notes, &file, noon(), &mut false, &mut |p| {
            if p == at && n < 2 {
                n += 1;
                let c = notes.lock().unwrap();
                set(&c, &s.website, "Project.Price", json!(100 + n));
                c.execute("UPDATE items SET done_at = IIF(done_at IS NULL, 5, NULL)", []).unwrap();
            }
        })
        .unwrap();
        assert!(n > 0, "{at:?}");
        let c = notes.lock().unwrap();
        right(&c, noon(), "beside");
        assert_eq!(num(&c, &s.atelier, "Client.Billed"), 990.0 + 100.0 + n as f64);
    }
    // One who never stops: given up for now, with nothing wrong; the keeper tries again.
    let mut n = 0;
    let gave_up = everything_with(&notes, &file, noon(), &mut false, &mut |_| {
        n += 1;
        set(&notes.lock().unwrap(), &s.website, "Project.Price", json!(1000 + n));
    });
    assert!(gave_up.is_err());
    right(&notes.lock().unwrap(), noon(), "given up");
}

/// A backup put back while everything was being worked out, or with a change not settled yet.
#[test]
fn a_restore_while_a_change_is_on_its_way() {
    let s = studio();
    calc(&s.c, "Client.Billed", "sum(Projects.Price)");
    let (file, notes) = on_disk(&s);
    let mut ready = Connection::open_in_memory().unwrap();
    Backup::new(&s.c, &mut ready).unwrap().run_to_completion(256, Duration::ZERO, None).unwrap();
    ready.execute_batch(&format!("DELETE FROM results; UPDATE details SET num = 7 WHERE field = '{}'", id("Project.Price"))).unwrap();
    let swap = || {
        let mut c = notes.lock().unwrap();
        let b = Backup::new(&ready, &mut c).unwrap();
        assert!(matches!(b.step(-1).unwrap(), rusqlite::backup::StepResult::Done));
    };
    // A value changed and not settled, then the notes put back.
    {
        let c = notes.lock().unwrap();
        watch(&c).unwrap();
        c.execute("UPDATE details SET num = 5000 WHERE field = ?1", [id("Project.Price")]).unwrap();
        assert!(marked(&c) > 0);
    }
    swap();
    assert!(everything(&notes, &file, noon()).unwrap());
    {
        let c = notes.lock().unwrap();
        right(&c, noon(), "put back");
        assert_eq!(num(&c, &s.atelier, "Client.Billed"), 14.0);
        // The triggers outlive it.
        c.execute("UPDATE details SET num = 6 WHERE field = ?1", [id("Project.Price")]).unwrap();
        assert!(right(&c, noon(), "a change after") > 0);
        c.execute("DELETE FROM results", []).unwrap();
    }
    // Put back between the reading and the writing: backup.rs asks for everything again after it.
    let mut once = true;
    everything_with(&notes, &file, noon(), &mut false, &mut |p| {
        if p == Pause::Read && std::mem::take(&mut once) {
            swap();
        }
    })
    .unwrap();
    everything(&notes, &file, noon()).unwrap();
    right(&notes.lock().unwrap(), noon(), "put back half-way");
}

#[test]
fn the_day_turns() {
    let Studio { c, website, brochure, .. } = studio();
    calc(&c, "Project.Left", "Deadline − today");
    calc(&c, "Project.State", "if(Left < 20, \"Late\", \"On time\")");
    assert_eq!(get(&c, &website, "Project.State"), words("On time"));
    day_turned(&c).unwrap();
    right(&c, noon() + things::DAY, "tomorrow");
    assert_eq!((num(&c, &website, "Project.Left"), num(&c, &brochure, "Project.Left")), (19.0, -19.0));
    assert_eq!(get(&c, &website, "Project.State"), words("Late"));
}

/// No walk through the pages (their rows carry the writing), both ends of a link from an index.
#[test]
fn what_is_read_is_found_by_its_indexes() {
    let Studio { c, .. } = studio();
    for sql in notes::queries() {
        let sql = sql.replace("?1", "'a'").replace("?2", "'b'").replace("?3", "'c'");
        let plan: Vec<String> = c
            .prepare(&format!("EXPLAIN QUERY PLAN {sql}"))
            .unwrap_or_else(|e| panic!("{sql}: {e}"))
            .query_map([], |r| r.get(3))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        println!("{sql}\n  {}", plan.join("\n  "));
        for line in &plan {
            assert!(!line.contains("AUTOMATIC"), "{sql}\n{plan:#?}");
            if line.starts_with("SCAN") {
                assert!(!sql.contains("= 'a'"), "one row asked for, a whole table read: {sql}\n{plan:#?}");
                assert!(!line.starts_with("SCAN p") || line.contains("COVERING INDEX pages_kind"), "{sql}\n{plan:#?}");
            }
        }
    }
}

// ---- Typed text, read back ----

/// Any tree that can be made is shown in words that give it again, whatever its details are
/// called, in both languages.
#[test]
fn what_is_shown_is_read_back_the_same() {
    let Studio { c, .. } = studio();
    for (f, typ) in [
        ("Project.Or", "number"),
        ("Project.Sum", "number"),
        ("Project.Open tasks", "number"),
        ("Project.Price − Rate", "number"),
        ("Project.Prix (HT), « net »", "number"),
        ("Project.a ] b [", "number"),
        ("Project.Name", "text"),
        ("Project.Today", "date"),
        ("Project.Price where Paid", "tick"),
        ("Project.Été", "date"),
        ("Project.12", "number"),
        ("Project.l’an", "number"),
    ] {
        field(&c, f, typ, json!({}));
    }
    let mut plan = plan::Plan::read(&c).unwrap();
    let (project, client) = (plan.ids.of(&id("Project")), plan.ids.of(&id("Client")));
    let mut d = Dice(0x5eed_5eed);
    let mut seen = 0;
    while seen < 4000 {
        let kind = if d.chance(60) { project } else { client };
        let Some(e) = any_tree(&plan, &mut d, kind, 0, true, &mut 12) else { continue };
        if check::check(&plan, Some(kind), &e).is_err() {
            continue;
        }
        seen += 1;
        let json = tree::to_json(&e, &plan.ids);
        for fr in [false, true] {
            let text = say::print(&plan, Some(kind), &e, fr);
            let read = say::read(&plan, kind, &text, fr).unwrap_or_else(|no| panic!("{fr}: {text} ({json}): {no:?}"));
            assert_eq!(read, e, "{fr}: {text}");
        }
        assert_eq!(tree::read(&json, &mut plan.ids).unwrap(), e);
    }
}

fn any_tree(p: &plan::Plan, d: &mut Dice, kind: u32, deep: usize, links: bool, left: &mut i32) -> Option<tree::Expr> {
    use tree::*;
    *left -= 1;
    if deep > 4 || *left < 0 || d.chance(30) {
        return Some(match d.roll(9) {
            0 => Expr::Num(*d.one(&[0.0, 1.0, -7.0, 0.25, 1920.0, 12345.678])),
            1 => tree::text(d.one(&["", "late", "a \"b\" « c »", "2026-12-21", "5", " h", "où"])),
            2 => Expr::Today,
            3 => Expr::Own(*d.one(&[Col::Name, Col::Open, Col::Done, Col::Next])),
            _ => {
                let mut of: Vec<u32> = p.fields.iter().filter(|(_, f)| f.kind == kind && !f.links()).map(|(id, _)| *id).collect();
                of.sort_unstable();
                Expr::Own(Col::Field(*d.one(&of)))
            }
        });
    }
    if links && d.chance(25) {
        let mut of: Vec<(u32, Side, u32)> = vec![];
        for (id, f) in &p.fields {
            if let plan::What::Link { to: Some(to), .. } = f.what {
                of.extend((f.kind == kind).then_some((*id, Side::From, to)));
                of.extend((to == kind).then_some((*id, Side::To, f.kind)));
            }
        }
        let (link, side, other) = *d.one(&of);
        let (_, how) = *d.one(&tree::HOWS);
        let what = if how == How::Count && d.chance(50) { None } else { Some(any_tree(p, d, other, deep + 1, false, left)?) };
        let only = if d.chance(40) { Some(any_tree(p, d, other, deep + 1, false, left)?) } else { None };
        return Some(Expr::Across(Box::new(Across { how, link, side, what, only })));
    }
    let (_, op, least, most) = *d.one(&tree::OPS);
    let n = least + if most > 3 { d.roll(2) } else { 0 };
    let of = (0..n).map(|_| any_tree(p, d, kind, deep + 1, links, left)).collect::<Option<Vec<_>>>()?;
    Some(Expr::Do(op, of))
}

/// Whatever is typed, an answer: never a crash, never a wait.
#[test]
fn nothing_typed_breaks_it() {
    let Studio { c, .. } = studio();
    let mut plan = plan::Plan::read(&c).unwrap();
    let kind = plan.ids.of(&id("Client"));
    let mut d = Dice(77);
    let parts = [
        "sum", "(", ")", "Projects", ".", "Price", " where ", "où", "\"", "«", "»", "“", "1", ",", ";", "2026-12-21", "[", "]", "-", "not ", "if", "é", "İ", "ß", "👩‍🚀", "\u{a0}", "\0", "=", "<", ">", "today", "’", "e", "+",
        "Discount",
    ];
    let mut read = 0;
    for _ in 0..20_000 {
        let text: String = (0..d.roll(14)).map(|_| *d.one(&parts)).collect();
        if let Ok(e) = say::read(&plan, kind, &text, d.chance(50)) {
            read += 1;
            let _ = check::check(&plan, Some(kind), &e);
            say::print(&plan, Some(kind), &e, false);
        }
    }
    assert!(read > 50, "{read}");
}

// ---- What is seen is what is worked with (audit 1, numbers) ----

/// Two prices that add up to what was received are the same as it, in a comparison, among words,
/// and in days; the cents of a large amount stay.
#[test]
fn a_number_is_what_it_shows() {
    let Studio { c, atelier, website, brochure, .. } = studio();
    field(&c, "Client.Received", "number", json!({ "unit": " €", "decimals": 2 }));
    set(&c, &website, "Project.Price", json!(1.1));
    set(&c, &brochure, "Project.Price", json!(2.2));
    set(&c, &atelier, "Client.Received", json!(3.3));
    calc(&c, "Client.State", "if(sum(Projects.Price) = Received, \"Paid\", \"Due\")");
    calc(&c, "Client.Over", "if(sum(Projects.Price) > Received, \"Owes\", \"Fine\")");
    calc(&c, "Client.Says", "sum(Projects.Price) + \" €\"");
    settle(&c, noon()).unwrap();
    assert_eq!((get(&c, &atelier, "Client.State"), get(&c, &atelier, "Client.Over"), get(&c, &atelier, "Client.Says")), (words("Paid"), words("Fine"), words("3.3 €")));
    let on = |text: &str| typed(&c, "Client", text, &atelier).cell;
    assert_eq!(on("sum(Projects.Price) − Received"), Some(Cell::Num(0.0)));
    assert_eq!(on("1 ÷ (sum(Projects.Price) − Received)"), Some(Cell::Err { err: "zero".into() }));
    assert_eq!(on("2026-12-01 + 1.15 × 100"), words("2027-03-26"), "115 days, not 114");
    // (What is left when nearly all is taken off is no finer than what it was taken from.)
    assert_eq!(on("1920.1 − 1920"), Some(Cell::Num(0.1)));
    assert_eq!(on("1000000000.1 − 1000000000"), Some(Cell::Num(0.1)));
    set(&c, &website, "Project.Price", json!(123456789.12));
    set(&c, &brochure, "Project.Price", json!(0));
    field(&c, "Client.Billed", "calc", json!({ "calc": tree(&c, "Client", "sum(Projects.Price)"), "decimals": 2 }));
    assert_eq!(num(&c, &atelier, "Client.Billed"), 123456789.12);
    assert_eq!(on("round(98765432109, 0)"), Some(Cell::Num(98765432109.0)));
    assert_eq!(on("round(1.005, 2)"), Some(Cell::Num(1.01)));
    assert_eq!(on("round(2.675, 2) + round(−2.5, 0)"), Some(Cell::Num(-0.32)), "half away from zero, both ways");
    // Nothing below nothing.
    set(&c, &website, "Project.Hours", json!(0));
    assert_eq!(typed(&c, "Project", "Hours × −1 + \" h\"", &website).cell, words("0 h"));
}

/// Ten thousand small amounts come out clean.
#[test]
fn a_long_sum_comes_out_clean() {
    let mut t = value::Total::default();
    (0..10_000).for_each(|_| t.add(0.1));
    assert_eq!(t.value(), value::Value::Num(1000.0));
    let mut t = value::Total::default();
    for i in 0..10_000 {
        t.add(if i % 2 == 0 { 19.99 } else { -19.98 });
    }
    assert_eq!(t.value(), value::Value::Num(50.0));
}

/// A calculation that goes round (a backup brought it) can be taken out, renamed, and made into
/// one that doesn't; never put back, nor another made to go round.
#[test]
fn a_loop_already_there_can_be_taken_out() {
    let Studio { c, .. } = studio();
    let round = json!({ "calc": { "do": "if", "of": [{ "do": "=", "of": [{ "own": id("Project.Status") }, { "t": "Late" }] }, { "own": id("Project.Round") }, { "n": 1 }] } });
    c.execute("INSERT INTO fields (id, kind, name, type, options) VALUES (?1, ?2, 'Round', 'calc', ?3)", [id("Project.Round"), id("Project"), round.to_string()]).unwrap();
    settle(&c, noon()).unwrap();
    let change = |of: Json| write(&c, json!([of]));
    ok(change(json!({ "do": "field_set", "id": id("Project.Round"), "name": "Round and round" })));
    let options = json!({ "choices": [{ "id": "0000000a", "name": "Overdue" }, { "id": "0000000b", "name": "On time" }] });
    ok(change(json!({ "do": "field_set", "id": id("Project.Status"), "options": options })));
    ok(change(json!({ "do": "field_set", "id": id("Project.Round"), "gone": true })));
    assert_eq!(no(change(json!({ "do": "field_set", "id": id("Project.Round"), "gone": false }))).0, "round");
    ok(change(json!({ "do": "field_set", "id": id("Project.Round"), "options": { "calc": { "n": 5 } } })));
    ok(change(json!({ "do": "field_set", "id": id("Project.Round"), "gone": false })));
    right(&c, noon(), "out and back");
}

/// What a choice is called never hides it from a calculation, even a name that is a date.
#[test]
fn a_choice_called_as_a_date_is_still_counted() {
    let Studio { c, atelier, .. } = studio();
    calc(&c, "Client.Late", "count(Projects where Status = \"Late\")");
    let called = |name: &str| ok(write(&c, json!([{ "do": "field_set", "id": id("Project.Status"), "options": { "choices": [{ "id": "0000000a", "name": name }, { "id": "0000000b", "name": "On time" }] } }])));
    called("2026-12-21");
    assert_eq!(num(&c, &atelier, "Client.Late"), 1.0);
    calc(&c, "Client.Late", "count(Projects where Status = 2026-12-21)");
    assert_eq!(num(&c, &atelier, "Client.Late"), 1.0, "and can be typed again");
    called("Soon");
    assert_eq!(num(&c, &atelier, "Client.Late"), 1.0);
    assert_eq!(refused(&c, "Project", "Deadline = \"soon\"").0, "type");
}

/// A link sent to another kind: what read it from the first says why it has nothing.
#[test]
fn a_link_sent_to_another_kind_says_so() {
    let Studio { c, atelier, .. } = studio();
    calc(&c, "Client.Billed", "sum(Projects.Price)");
    kind(&c, "Person");
    ok(write(
        &c,
        json!([make("Person.Work", "back", json!({ "of": id("Project.Client") })),
            { "do": "field_set", "id": id("Project.Client"), "options": { "to": id("Person"), "back": id("Person.Work"), "many": false } }]),
    ));
    assert_eq!(why_not(&c, &atelier, "Client.Billed"), "gone");
    right(&c, noon(), "sent elsewhere");
    // Tried on a thing of another kind: nothing.
    let t = try_it(&c, &id("Project"), None, &Say::Text("5 + 1".into()), Some(&atelier), noon()).unwrap();
    assert_eq!(ok(t).cell, None);
}

/// What may take long gives up in time while the rows are being marked and read too, and what
/// changes no result (a unit, a choice's colour) asks for nothing.
#[test]
fn giving_up_in_time_and_asking_for_nothing() {
    let Studio { c, website, .. } = studio();
    calc(&c, "Project.Cost", "Hours × Rate");
    calc(&c, "Project.Late", "if(Status = \"Late\", 1, 0)");
    work::LONGEST.set(Some(Duration::ZERO));
    let set_it = |f: &str, options: Json| ok(write(&c, json!([{ "do": "field_set", "id": id(f), "options": options }])));
    set_it("Project.Hours", json!({ "unit": " hours", "decimals": 1 }));
    set_it("Project.Status", json!({ "choices": [{ "id": "0000000a", "name": "Late", "colour": "Sky" }, { "id": "0000000b", "name": "On time" }] }));
    assert!(settle_soon(&c, noon()).unwrap().is_some() && marked(&c) == 0, "nothing to work out again");
    set_it("Project.Status", json!({ "choices": [{ "id": "0000000a", "name": "Later" }, { "id": "0000000b", "name": "On time" }] }));
    assert!(marked(&c) > 0, "a name changed");
    work::LONGEST.set(None);
    right(&c, noon(), "a name");
    // Marking the rows and reading them look at the time too.
    let plan = plan::Plan::read(&c).unwrap();
    let mut n = notes::Notes::new(&c, plan, noon());
    n.until = Some(std::time::Instant::now());
    let mut todo = vec![Default::default(); n.plan.order.len()];
    assert!(matches!(n.every_row(0..todo.len(), &mut todo), Err(work::Stop::Late)));
    assert!(matches!(n.read_all(), Err(work::Stop::Late)));
    let _ = website;
}

/// A yes or a no is told apart from a number, for the page to draw a tick.
#[test]
fn a_calculation_that_says_yes_or_no_gives_a_tick() {
    let Studio { c, website, .. } = studio();
    calc(&c, "Project.Big", "Hours > 20");
    calc(&c, "Project.Same", "Big");
    calc(&c, "Project.Sum", "Big + 1");
    let gives = |of: &str| kinds::fields(&c).unwrap().into_iter().find(|f| f.id == id(of)).unwrap().options["gives"].clone();
    assert_eq!((gives("Project.Big"), gives("Project.Same"), gives("Project.Sum")), (json!("tick"), json!("tick"), json!("number")));
    assert_eq!(typed(&c, "Project", "Big and Paid", &website).gives, "tick");
    assert_eq!(refused(&c, "Project", "Big = \"x\""), ("type", vec!["number".to_string(), "\"x\"".to_string()]), "still a number to who asks for one");
}

/// Full audit, C13: from a column's head, a calculation is tried on the first thing, by name, that it
/// gives something on; where it gives nothing at all, on the first of them.
#[test]
fn it_is_tried_on_the_first_that_has_a_result() {
    let Studio { c, brochure, website, .. } = studio();
    let (aaa, _) = thing(&c, "Project", "Aaa");
    let try_on = |text: &str| ok(try_it(&c, &id("Project"), None, &Say::Text(text.into()), None, noon()).unwrap());
    let on = |text: &str| (try_on(text).row.unwrap(), try_on(text).cell);
    assert_eq!(on("Hours × Rate"), (brochure.clone(), Some(Cell::Num(990.0))));
    // (A result before a reason why there is none.)
    set(&c, &aaa, "Project.Hours", json!(1));
    set(&c, &aaa, "Project.Spare", json!(0));
    set(&c, &website, "Project.Spare", json!(2));
    assert_eq!(on("Hours ÷ Spare"), (website.clone(), Some(Cell::Num(16.0))));
    // (Nothing on any of them, or a reason only: the first that has at least that, else the first.)
    assert_eq!(on("Spare × Client.Discount × 0 ÷ 0").0, aaa);
    set(&c, &aaa, "Project.Spare", Json::Null);
    set(&c, &aaa, "Project.Hours", Json::Null);
    assert_eq!(on("Note"), (website.clone(), words("Frank")));
    set(&c, &website, "Project.Note", Json::Null);
    assert_eq!(on("Note"), (aaa, None));
}
