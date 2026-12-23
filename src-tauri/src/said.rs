// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What the writing says of the things it links to: their names as they are now. A page keeps a link with
//! the name its thing had as it was written; its first words (a card's), the sentence round the link
//! ("Linked from") and what Search finds say the one it has today, as the page itself does once open
//! (src/lib/writing/pieces.ts `thingName`).
//!
//! - **In the rename's own step, whatever renames** (a note, a board, their Undo, a kind's board, a repair):
//!   temporary triggers see a name change and say the words of the pages that link there again, in the same
//!   transaction. They live in the connection that writes, never in the file, so an older Dobo never meets
//!   them; what one renamed is put right at the next start (`renamed_elsewhere`).
//! - **The writing is never touched:** neither the page's JSON nor its revision, so an open page never finds
//!   itself stale. Only pages that link to what was renamed are looked at.
//! - The board is told which pages say something else (`told`: keeper.rs), and Search reads them again; it
//!   knows by itself which names a page was read with (search.rs `names_said`).
//! - Gone for good, a thing has no name any more: the words are the page's own again, as last written.

use crate::db::{Result, err};
use rusqlite::functions::FunctionFlags;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::cell::RefCell;
use std::collections::HashMap;

/// SQL: the name a link shows, from a note's title, a board's name and kind, and the thing's mark (the
/// page's `thingLook`: a board that is there, or put away, by its own name; else the note's). NULL: none, and the
/// one kept with the link shows. (The Inbox is called otherwise on screen, and nothing links to it.)
fn named(title: &str, board: &str, kind: &str, away: &str) -> String {
    format!(
        "CASE WHEN {away} IS 'gone' THEN NULL WHEN TRIM(COALESCE({board}, '')) <> '' AND ({kind} = 'board' OR {away} IS NOT NULL) THEN TRIM({board})
         ELSE NULLIF(NULLIF(TRIM(COALESCE({title}, {board})), ''), 'Inbox') END"
    )
}

/// SQL: the name of the thing `t` (`JOINED` with its note `n` and its board `b`).
fn name_of() -> String {
    named("n.title", "b.name", "b.kind", "t.away")
}
const JOINED: &str = "main.things t LEFT JOIN main.notes n ON n.id = t.note_id LEFT JOIN main.places b ON b.id = t.place_id";

/// A name without the spaces round it, as the page shows it (none left: no name).
fn tidy(name: String) -> Option<String> {
    let name = name.trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// The name a link to `address` shows now (None: the one kept with it).
pub fn name_now(conn: &Connection, address: &str) -> Result<Option<String>> {
    conn.prepare_cached(&format!("SELECT {} FROM {JOINED} WHERE t.address = ?1", name_of()))
        .and_then(|mut st| st.query_row([address], |r| r.get(0)).optional())
        .map(|n| n.flatten().and_then(tidy))
        .map_err(err)
}

/// The names the links of a page show now, by address (`address` None: every page's links, together).
pub fn names_now(conn: &Connection, address: Option<&str>) -> Result<HashMap<String, String>> {
    let sql = format!("SELECT t.address, {} FROM {JOINED} WHERE t.address IN (SELECT dst FROM main.page_links WHERE ?1 IS NULL OR address = ?1)", name_of());
    conn.prepare_cached(&sql)
        .and_then(|mut st| st.query_map([address], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<Vec<(String, Option<String>)>>>())
        .map(|all| all.into_iter().filter_map(|(a, n)| Some((a, tidy(n?)?))).collect())
        .map_err(err)
}

/// The words of the pages that link to `address` said again with the names there are now: each page's first
/// words, how much it holds, the sentences round its links. The pages looked at.
fn say_again(conn: &Connection, address: &str) -> rusqlite::Result<Vec<String>> {
    let pages: Vec<String> = conn.prepare_cached("SELECT DISTINCT address FROM main.page_links WHERE dst = ?1")?.query_map([address], |r| r.get(0))?.filter_map(|a| a.ok()).collect();
    if pages.is_empty() {
        return Ok(pages);
    }
    // (A newer Dobo's page holds pieces this one can't read: its words are that one's to say.)
    let mut read = conn.prepare_cached("SELECT doc, summary, holds FROM main.pages WHERE address = ?1 AND format <= ?2")?;
    let mut put = conn.prepare_cached("UPDATE main.pages SET summary = ?2, holds = ?3 WHERE address = ?1")?;
    let mut round = conn.prepare_cached("UPDATE main.page_links SET words = ?4 WHERE address = ?1 AND block = ?2 AND dst = ?3 AND words IS NOT ?4")?;
    let names: RefCell<HashMap<String, Option<String>>> = RefCell::default();
    let name = |a: &str| names.borrow_mut().entry(a.to_string()).or_insert_with(|| name_now(conn, a).ok().flatten()).clone();
    for page in &pages {
        let found = read.query_row(params![page, crate::pages::FORMAT], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)));
        // (One that can't be read, a wrong value or its writing, is passed over with the words it had, till a
        // start: a rename is never refused for it, nor the repair that makes both right, mend.rs.)
        let Ok((doc, summary, holds)) = found else { continue };
        let Ok(doc) = serde_json::from_str(&doc) else { continue };
        let w = crate::pages::walk_named(&doc, &name);
        if (&summary, holds) != (&w.summary, w.holds) {
            put.execute(params![page, w.summary, w.holds])?;
        }
        for l in &w.links {
            round.execute(params![page, l.block, l.dst, l.words])?;
        }
    }
    Ok(pages)
}

/// SQL function: a thing's name isn't what it was (its address). Called by the triggers, in the statement that
/// changed it.
const CHANGED: &str = "dobo_name_changed";

/// The triggers: each calls `CHANGED` for the things whose name isn't what it was. They say little themselves:
/// SQLite reads them again with nearly every statement that writes a note, a board or a thing.
/// `INSERT … ON CONFLICT DO UPDATE` (an Undo) is an update here too.
fn triggers() -> String {
    let of = |when: &str, was: String, now: String, whose: &str| format!("{when} BEGIN SELECT {CHANGED}(t.address) FROM {JOINED} WHERE {whose} AND {was} IS NOT {now}; END;");
    let note = |title: &str| named(title, "b.name", "b.kind", "t.away");
    let board = |name: &str, kind: &str| named("n.title", name, kind, "t.away");
    // (A thing's own row: its note and its board looked up as it named them, then as it does.)
    let thing = |r: &str| {
        let (title, name, kind) = (
            format!("(SELECT title FROM main.notes WHERE id = {r}.note_id)"),
            format!("(SELECT name FROM main.places WHERE id = {r}.place_id)"),
            format!("(SELECT kind FROM main.places WHERE id = {r}.place_id)"),
        );
        named(&title, &name, &kind, &format!("{r}.away"))
    };
    let mut all = String::from("CREATE TEMP TABLE IF NOT EXISTS said_told (address TEXT NOT NULL);");
    for (name, on) in [
        ("notes_up", of("AFTER UPDATE OF title ON main.notes WHEN OLD.title IS NOT NEW.title", note("OLD.title"), note("NEW.title"), "t.note_id = NEW.id")),
        ("notes_in", of("AFTER INSERT ON main.notes", note("NULL"), note("NEW.title"), "t.note_id = NEW.id")),
        ("notes_out", of("AFTER DELETE ON main.notes", note("OLD.title"), note("NULL"), "t.note_id = OLD.id")),
        (
            "places_up",
            of("AFTER UPDATE OF name, kind ON main.places WHEN (OLD.name, OLD.kind) IS NOT (NEW.name, NEW.kind)", board("OLD.name", "OLD.kind"), board("NEW.name", "NEW.kind"), "t.place_id = NEW.id"),
        ),
        ("places_in", of("AFTER INSERT ON main.places", board("NULL", "NULL"), board("NEW.name", "NEW.kind"), "t.place_id = NEW.id")),
        ("places_out", of("AFTER DELETE ON main.places", board("OLD.name", "OLD.kind"), board("NULL", "NULL"), "t.place_id = OLD.id")),
    ] {
        all.push_str(&format!("CREATE TEMP TRIGGER IF NOT EXISTS said_{name} {on}"));
    }
    let nothing = "NULL".to_string();
    for (name, when, r, was, now) in [
        ("things_up", "AFTER UPDATE OF note_id, place_id, away ON main.things WHEN (OLD.note_id, OLD.place_id, OLD.away) IS NOT (NEW.note_id, NEW.place_id, NEW.away)", "NEW", thing("OLD"), thing("NEW")),
        ("things_in", "AFTER INSERT ON main.things", "NEW", nothing.clone(), thing("NEW")),
        ("things_out", "AFTER DELETE ON main.things", "OLD", thing("OLD"), nothing),
    ] {
        all.push_str(&format!("CREATE TEMP TRIGGER IF NOT EXISTS said_{name} {when} BEGIN SELECT {CHANGED}({r}.address) WHERE {was} IS NOT {now}; END;"));
    }
    all
}

/// From here on, what this connection renames is said everywhere in the same step (made as the
/// calculations' marks are, calc/marks.rs: once the notes are open, their tables as they stay; twice is safe).
pub fn watch(conn: &Connection) -> Result<()> {
    // (In memory, as there: a rename never waits for the temporary folder's disk.)
    if conn.query_row("SELECT NOT EXISTS(SELECT 1 FROM sqlite_temp_master)", [], |r| r.get(0)).map_err(err)? {
        let _ = conn.execute_batch("PRAGMA temp_store = MEMORY");
    }
    // (Never to be called by what a notes file brings with it: `DIRECTONLY`, which leaves out temporary triggers.)
    conn.create_scalar_function(CHANGED, 1, FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DIRECTONLY, |of| {
        let address: String = of.get(0)?;
        // SAFETY: the connection the function runs on, used here only, in its own thread, and let go before
        // it returns. It writes in `pages` and `page_links`, which no statement calling it reads.
        let conn = unsafe { of.get_connection()? };
        let mut tell = None;
        for page in say_again(&conn, &address)? {
            if tell.is_none() {
                tell = Some(conn.prepare("INSERT INTO temp.said_told (address) VALUES (?1)")?);
            }
            if let Some(t) = &mut tell {
                t.execute([page])?;
            }
        }
        Ok(None::<i64>)
    })
    .map_err(err)?;
    conn.execute_batch(&triggers()).map_err(err)
}

/// A page whose words say something else since a rename.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct PageSaid {
    pub address: String,
    pub rev: i64,
    pub summary: String,
    pub holds: i64,
}

/// The pages said again since the last time this was asked (nothing: nothing written, or it would wake the
/// keeper for ever).
pub fn told(conn: &Connection) -> Result<Vec<PageSaid>> {
    let any: bool = conn.prepare_cached("SELECT EXISTS(SELECT 1 FROM temp.said_told)").and_then(|mut st| st.query_row([], |r| r.get(0))).map_err(err)?;
    if !any {
        return Ok(vec![]);
    }
    let all = conn
        .prepare_cached("SELECT address, rev, summary, holds FROM main.pages WHERE gone_at IS NULL AND address IN (SELECT address FROM temp.said_told)")
        .and_then(|mut st| st.query_map([], |r| Ok(PageSaid { address: r.get(0)?, rev: r.get(1)?, summary: r.get(2)?, holds: r.get(3)? }))?.collect())
        .map_err(err)?;
    conn.execute("DELETE FROM temp.said_told", []).map_err(err)?;
    Ok(all)
}

/// Things that pages link to and an older Dobo renamed, asked at a start before anything is made right: their
/// name isn't the one last seen, or the words round a link don't say it.
pub fn renamed_elsewhere(conn: &Connection) -> Result<Vec<String>> {
    let name = name_of();
    conn.prepare(&format!(
        "SELECT t.address FROM {JOINED} WHERE t.address IN (SELECT dst FROM main.page_links) AND {name} IS NOT NULL
           AND (t.last_name IS NOT COALESCE(n.title, b.name) OR EXISTS(SELECT 1 FROM main.page_links l WHERE l.dst = t.address AND instr(l.words, {name}) = 0))"
    ))
    .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
    .map_err(err)
}

/// What was renamed elsewhere (as asked before anything was made right), and by what was made right since.
pub fn again_all(conn: &Connection, before: Result<Vec<String>>) -> Result<()> {
    let mut all = before?;
    all.extend(renamed_elsewhere(conn)?);
    all.sort_unstable();
    all.dedup();
    if all.is_empty() { Ok(()) } else { again(conn, &all) }
}

/// These things' names said again by the pages that link to them, all or nothing (a start: db.rs `migrate`).
pub fn again(conn: &Connection, things: &[String]) -> Result<()> {
    crate::vault::all_or_nothing(conn, || things.iter().try_for_each(|a| say_again(conn, a).map(|_| ()).map_err(err)))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::db::{Note, create_note, get_note, update_note};
    use crate::links::linked_from;
    use crate::pages::{self, SaveAnswer};
    use crate::places;
    use crate::things::{self, Look};
    use crate::vault::{self, Answer, Ref, ThingIs, thing_at};
    use serde_json::json;
    use std::path::Path;

    /// The words of every page that links to something are what they would be, were it saved now. (Not one
    /// the tests wrote by hand, with nothing in it.)
    pub fn right(c: &Connection, when: &str) {
        let mut st = c.prepare("SELECT address, doc, summary, holds FROM pages WHERE doc <> '' AND instr(doc, 'thing') > 0 AND format <= 1 AND address IN (SELECT address FROM page_links)").unwrap();
        let all = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?))).unwrap();
        for (a, doc, summary, holds) in all.map(|r| r.unwrap()) {
            let w = pages::walk_named(&serde_json::from_str(&doc).unwrap(), &|a| name_now(c, a).unwrap());
            assert_eq!((summary, holds), (w.summary, w.holds), "{when}: page {a}");
            let mut links: Vec<_> = w.links.into_iter().map(|l| (l.block, l.dst, l.words)).collect();
            links.sort();
            let mut st = c.prepare("SELECT block, dst, words FROM page_links WHERE address = ?1 ORDER BY block, dst").unwrap();
            let kept: Vec<(String, String, String)> = st.query_map([&a], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().map(|r| r.unwrap()).collect();
            assert_eq!(kept, links, "{when}: the links of {a}");
        }
    }

    fn open(file: &Path) -> Connection {
        let c = crate::db::open(file).unwrap();
        watch(&c).unwrap();
        c
    }

    fn address(c: &Connection, of: Ref) -> String {
        let Answer::Yes { it: ThingIs { thing }, .. } = vault::address_for(c, &of).unwrap() else { panic!() };
        thing.address
    }

    /// A page that links to these things, one a paragraph, each under a name it doesn't have.
    pub fn linking(to: &[&str]) -> String {
        let line = |(i, a): (usize, &&str)| {
            json!({ "type": "paragraph", "attrs": { "id": format!("p{i}") }, "content": [
                { "type": "text", "text": "As good as " }, { "type": "thing", "attrs": { "to": a, "name": "Old" } }, { "type": "text", "text": ". More." }] })
        };
        json!({ "format": 1, "type": "doc", "content": to.iter().enumerate().map(line).collect::<Vec<_>>() }).to_string()
    }

    pub fn write(c: &Connection, note: i64, doc: &str) {
        let rev = pages::read(c, note).unwrap().map_or(0, |p| p.rev);
        assert!(matches!(pages::save(c, note, rev, doc, 5).unwrap(), SaveAnswer::Saved { .. }));
    }

    fn words(c: &Connection, note: i64, to: &str) -> (String, Vec<String>) {
        let from = linked_from(c, to).unwrap().into_iter().filter(|l| l.from == "page" && l.note == note).map(|l| l.words).collect();
        (pages::info_of(c, note).unwrap().unwrap().summary, from)
    }

    fn both(name: &str) -> (String, Vec<String>) {
        (format!("As good as {name}. More."), vec![format!("As good as {name}.")])
    }

    /// J2: a note, a board, renamed by any door and taken back: its new name in the words of the page that
    /// links to it, in the same step; the page's own writing isn't touched, nor any other page.
    #[test]
    fn a_renamed_things_new_name_is_said_in_the_same_step() {
        let c = open(Path::new(":memory:"));
        let [dune, other, piranesi] = ["Dune", "Other", "Piranesi"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
        let to = address(&c, Ref::Note(piranesi.id));
        write(&c, dune.id, &linking(&[&to]));
        write(&c, other.id, &pages::tests::page("As good as Piranesi"));
        assert_eq!(words(&c, dune.id, &to), both("Piranesi"), "the name now, whatever the page was saved with");
        let page = pages::read(&c, dune.id).unwrap();
        let named = |title: &str| update_note(&c, &Note { title: title.into(), ..get_note(&c, piranesi.id).unwrap() }).unwrap();
        // Rolled back: nothing said, nobody told.
        let tx = c.unchecked_transaction().unwrap();
        named("Strange");
        assert_eq!(words(&c, dune.id, &to), both("Strange"), "in the same transaction");
        tx.rollback().unwrap();
        assert_eq!((words(&c, dune.id, &to), told(&c).unwrap()), (both("Piranesi"), vec![]));
        named("Strange");
        assert_eq!(words(&c, dune.id, &to), both("Strange"));
        assert_eq!(told(&c).unwrap().len(), 1, "only the page that says it");
        assert_eq!((pages::read(&c, dune.id).unwrap(), pages::info_of(&c, other.id).unwrap().unwrap().summary.as_str()), (page.clone(), "As good as Piranesi"));
        // No name: the one the page keeps, as it shows.
        named("  ");
        assert_eq!(words(&c, dune.id, &to), both("Old"));
        named("Piranesi");
        // A colour, an archive, a place in the order: nothing to say.
        told(&c).unwrap();
        update_note(&c, &Note { color: "Sky".into(), archived: true, sort: 9.0, ..get_note(&c, piranesi.id).unwrap() }).unwrap();
        update_note(&c, &Note { archived: false, ..get_note(&c, piranesi.id).unwrap() }).unwrap();
        assert_eq!(told(&c).unwrap(), []);
        // Made a board, renamed as one, a note again: its name all along.
        let look = Look { now: 10, run: 1, mono: 10 };
        let Answer::Yes { it, .. } = vault::make_board(&c, piranesi.id, None, look).unwrap() else { panic!() };
        let board = it.places.unwrap()[0].id;
        assert_eq!(told(&c).unwrap(), [], "the same name");
        places::rename(&c, board, "Shelf", None).unwrap();
        assert_eq!(words(&c, dune.id, &to), both("Shelf"));
        right(&c, "a board");
        let step = it.undo.unwrap();
        vault::undo(&c, &step.what, look).unwrap();
        right(&c, "taken back");
        // A board with no note of its own.
        let site = places::create(&c, "work", "board", None, "Site", None).unwrap().id;
        let to = address(&c, Ref::Place(site));
        write(&c, dune.id, &linking(&[&to]));
        places::rename(&c, site, "Website", None).unwrap();
        assert_eq!(words(&c, dune.id, &to), both("Website"));
        // Deleted, and put back: the page's own words meanwhile.
        let gone = places::delete(&c, site).unwrap();
        right(&c, "deleted");
        places::put_back(&c, &gone).unwrap();
        right(&c, "put back");
    }

    /// Search finds it by its new name, by its old one no more; a crash before it was told changes nothing to that.
    #[test]
    fn search_finds_a_page_by_the_new_name() {
        let (c, file) = pages::tests::temp_db();
        watch(&c).unwrap();
        let [dune, piranesi] = ["Dune", "Piranesi"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
        let to = address(&c, Ref::Note(piranesi.id));
        write(&c, dune.id, &linking(&[&to]));
        let index = crate::search::open(&file.with_file_name("search.sqlite")).unwrap();
        let found = |q: &str| crate::search::find(&index, q, 9).unwrap().len();
        crate::search::reconcile(&index, &c).unwrap();
        assert_eq!((found("piranesi"), found("strange"), crate::search::reconcile(&index, &c).unwrap()), (1, 0, false));
        update_note(&c, &Note { title: "Strange".into(), ..piranesi }).unwrap();
        assert!(crate::search::reconcile(&index, &c).unwrap());
        assert_eq!((found("piranesi"), found("strange"), crate::search::reconcile(&index, &c).unwrap()), (0, 1, false));
    }

    /// What an older Dobo renamed (it has no trigger) is said at the next start.
    #[test]
    fn what_an_older_dobo_renamed_is_said_at_the_next_start() {
        let (c, file) = pages::tests::temp_db();
        let [dune, piranesi] = ["Dune", "Piranesi"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
        let site = places::create(&c, "work", "board", None, "Site", None).unwrap().id;
        let to = [address(&c, Ref::Note(piranesi.id)), address(&c, Ref::Place(site))];
        write(&c, dune.id, &linking(&[&to[0], &to[1]]));
        drop(c);
        // ("Pira" is in "Piranesi": the words alone wouldn't tell.)
        let old = Connection::open(&file).unwrap();
        old.execute_batch(&format!("UPDATE notes SET title = 'Pira' WHERE id = {}; UPDATE places SET name = 'Website' WHERE id = {site}", piranesi.id)).unwrap();
        drop(old);
        let c = crate::db::open(&file).unwrap();
        assert_eq!(words(&c, dune.id, &to[0]).1, ["As good as Pira."]);
        assert_eq!(words(&c, dune.id, &to[1]).1, ["As good as Website."]);
        right(&c, "after the start");
        assert_eq!(renamed_elsewhere(&c).unwrap(), Vec::<String>::new());
    }

    /// Gone for good, and back by its Undo; a page that can't be read, and a newer Dobo's, never stop a rename.
    #[test]
    fn a_rename_is_never_refused_for_a_page() {
        let c = open(Path::new(":memory:"));
        let [dune, odd, newer, piranesi] = ["Dune", "Odd", "Newer", "Piranesi"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
        let to = address(&c, Ref::Note(piranesi.id));
        for n in [&dune, &odd, &newer] {
            write(&c, n.id, &linking(&[&to]));
        }
        c.execute("UPDATE pages SET doc = '{' WHERE address = (SELECT address FROM things WHERE note_id = ?1)", [odd.id]).unwrap();
        c.execute("UPDATE pages SET format = 9 WHERE address = (SELECT address FROM things WHERE note_id = ?1)", [newer.id]).unwrap();
        update_note(&c, &Note { title: "Strange".into(), ..piranesi.clone() }).unwrap();
        assert_eq!([dune.id, odd.id, newer.id].map(|n| words(&c, n, &to).0), ["Strange", "Piranesi", "Piranesi"].map(|n| both(n).0));
        c.execute("UPDATE things SET away = 'gone' WHERE address = ?1", [&to]).unwrap();
        assert_eq!(words(&c, dune.id, &to).0, both("Old").0);
        c.execute("UPDATE things SET away = NULL WHERE address = ?1", [&to]).unwrap();
        crate::db::delete_note(&c, piranesi.id).unwrap();
        assert_eq!(words(&c, dune.id, &to).0, both("Old").0);
        assert!(thing_at(&c, &to).unwrap().is_some());
        crate::db::restore_rows(&c, &[Note { title: "Strange".into(), ..piranesi }], &[], &[]).unwrap();
        assert_eq!(words(&c, dune.id, &to).0, both("Strange").0);
        assert!(things::list(&c).unwrap().len() == 4);
    }

    /// G3: a page with a value that can't be read is passed over: what it links to is renamed all the same,
    /// and the other pages say the new name.
    #[test]
    fn a_wrong_value_in_a_page_never_stops_a_rename() {
        let c = open(Path::new(":memory:"));
        let [odd, dune, piranesi] = ["Odd", "Dune", "Piranesi"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
        let to = address(&c, Ref::Note(piranesi.id));
        for n in [&odd, &dune] {
            write(&c, n.id, &linking(&[&to]));
        }
        for (table, col) in [("pages", "summary"), ("pages", "holds"), ("pages", "doc"), ("pages", "format"), ("page_links", "words"), ("page_links", "block"), ("page_links", "address")] {
            for wrong in ["x'00ff'", "CAST(x'41ff' AS TEXT)", "7.5", "'x'"] {
                let tx = c.unchecked_transaction().unwrap();
                c.execute(&format!("UPDATE {table} SET {col} = {wrong} WHERE address = (SELECT address FROM things WHERE note_id = ?1)"), [odd.id]).unwrap();
                let renamed = update_note(&c, &Note { title: "Strange".into(), ..piranesi.clone() }).map(|_| ());
                assert_eq!((renamed, words(&c, dune.id, &to)), (Ok(()), both("Strange")), "{table}.{col} {wrong}");
                tx.rollback().unwrap();
            }
        }
    }

    /// G3: letters that are none in a thing's name and in the first words of a page that links to it: made
    /// right as the board is read, for good, with the names watched.
    #[test]
    fn two_damaged_words_are_made_right_with_the_names_watched() {
        let (c, file) = pages::tests::temp_db();
        let [dune, piranesi] = ["Dune", "Piranesi"].map(|t| create_note(&c, t, "work", "soft", "Butter").unwrap());
        let to = address(&c, Ref::Note(piranesi.id));
        write(&c, dune.id, &linking(&[&to]));
        drop(c);
        let c = Connection::open(&file).unwrap();
        c.execute("UPDATE notes SET title = CAST(x'41ff' AS TEXT) WHERE id = ?1", [piranesi.id]).unwrap();
        c.execute("UPDATE pages SET summary = CAST(x'41ff' AS TEXT)", []).unwrap();
        drop(c);
        let c = open(&file);
        let read = crate::read_all(&c).unwrap();
        assert_eq!(get_note(&c, piranesi.id).unwrap().title, "A\u{fffd}");
        let it = read.notes.iter().find(|n| n.id == piranesi.id).unwrap().clone();
        update_note(&c, &Note { title: "New".into(), ..it }).unwrap();
        assert_eq!(words(&c, dune.id, &to), both("New"));
    }

    /// 1,000 pages that link to one note, 400 words each, and as many that don't (`cargo test --release -- --ignored`).
    #[test]
    #[ignore]
    fn budget_a_rename_1000_pages_link_to() {
        let (c, _) = pages::tests::temp_db();
        watch(&c).unwrap();
        let it = create_note(&c, "Piranesi", "work", "soft", "Butter").unwrap();
        let to = address(&c, Ref::Note(it.id));
        let long: Vec<_> = (0..40).map(|i| json!({ "type": "paragraph", "attrs": { "id": format!("b{i}") }, "content": [{ "type": "text", "text": "ten words of a page that says nothing at all " }] })).collect();
        let tx = c.unchecked_transaction().unwrap();
        for i in 0..2000 {
            let n = create_note(&c, &format!("Page {i}"), "work", "soft", "Butter").unwrap();
            let mut doc: serde_json::Value = serde_json::from_str(&linking(&[to.as_str()][..1 - i % 2])).unwrap();
            doc["content"].as_array_mut().unwrap().extend(long.iter().cloned());
            write(&c, n.id, &doc.to_string());
        }
        tx.commit().unwrap();
        for name in ["Strange", "Piranesi", "Strange"] {
            let from = std::time::Instant::now();
            update_note(&c, &Note { title: name.into(), ..it.clone() }).unwrap();
            let took = from.elapsed();
            eprintln!("renamed, 1,000 pages said again: {took:?}; told: {}", told(&c).unwrap().len());
        }
        let from = std::time::Instant::now();
        update_note(&c, &Note { title: "Strange".into(), color: "Sky".into(), ..it }).unwrap();
        eprintln!("another change of that note: {:?}", from.elapsed());
        right(&c, "after");
    }
}
