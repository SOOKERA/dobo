// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Links between things: from the writing (`page_links`, worked out at the saving door), from a
//! line (`line_links`, one a line at most) and from details (`detail_links`, kinds.rs). A link
//! names a thing's address, so it follows a rename and a move; the name kept beside it is only
//! for what is gone, for exports and for older words.

use crate::db::{Result, err};
use crate::kinds::text_at;
use crate::vault::Answer;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// A line's link to a thing.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct LineLink {
    pub item_id: i64,
    /// The thing's address.
    pub dst: String,
    /// Its name as last seen.
    pub name: String,
}

/// `line_link_set`'s answer: the line's link now, and the one it had (an Undo sets its `dst` again).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct LineLinkSaved {
    pub link: Option<LineLink>,
    pub was: Option<LineLink>,
}

/// One place that links to a thing.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct LinkedFrom {
    /// "page", "line" or "detail".
    pub from: &'static str,
    /// The address of the thing that links (None: a line on a note that has none).
    pub src: Option<String>,
    pub note: i64,
    /// The block's id, the line's id as text, or the field's id.
    pub block: String,
    /// The sentence it is in, the line's words, or "" (a detail: the page says its name).
    pub words: String,
    /// "" or "archive" (what is in the Trash links nothing).
    pub away: &'static str,
}

fn link_from_row(r: &rusqlite::Row) -> rusqlite::Result<LineLink> {
    Ok(LineLink { item_id: r.get(0)?, dst: text_at(r, 1)?, name: text_at(r, 2)? })
}

/// Every line's link. (A damaged name is read as far as it can be: never all the links gone for it.)
pub fn line_links(conn: &Connection) -> Result<Vec<LineLink>> {
    let mut st = conn.prepare("SELECT item_id, dst, name FROM line_links ORDER BY item_id").map_err(err)?;
    st.query_map([], link_from_row)
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)
}

/// One line's link.
fn line_link(conn: &Connection, item: i64) -> Result<Option<LineLink>> {
    conn.query_row("SELECT item_id, dst, name FROM line_links WHERE item_id = ?1", [item], link_from_row).optional().map_err(err)
}

/// SQL: a note `n` that links (`t`: its row, if any) is one to say so: not in the Trash, nor
/// dropped for good with its board.
const SAYS: &str = "(t.away IS NULL OR t.away NOT IN ('trash', 'gone'))";

/// Everything that links to a thing, but what is in the Trash: the pages, the last written first,
/// each one's links in the order of its writing; then the lines; then the details, those of a
/// kind the thing that links still has. Where nothing else tells two apart, the first made is first.
pub fn linked_from(conn: &Connection, address: &str) -> Result<Vec<LinkedFrom>> {
    let read = |sql: &str, from: &'static str| -> Result<Vec<LinkedFrom>> {
        let mut st = conn.prepare(sql).map_err(err)?;
        st.query_map([address], |r| {
            Ok(LinkedFrom { from, src: r.get(0)?, note: r.get(1)?, block: text_at(r, 2)?, words: text_at(r, 3)?, away: if r.get(4)? { crate::things::ARCHIVE } else { "" } })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)
    };
    let mut all = read(
        &format!(
            "SELECT l.address, n.id, l.block, l.words, n.archived <> 0
             FROM page_links l JOIN pages p ON p.address = l.address JOIN things t ON t.address = l.address JOIN notes n ON n.id = t.note_id
             WHERE l.dst = ?1 AND p.gone_at IS NULL AND {SAYS} ORDER BY p.saved_at DESC, n.id, l.block"
        ),
        "page",
    )?;
    // (Several in one page: in the order of its writing, which only the page itself knows.)
    for of_one in all.chunk_by_mut(|a, b| a.src == b.src).filter(|c| c.len() > 1) {
        let links = of_one[0].src.as_deref().map(|a| crate::pages::links_of(conn, a)).transpose()?.unwrap_or_default();
        let place: std::collections::HashMap<&str, usize> = links.iter().enumerate().filter(|(_, l)| l.dst == address).map(|(i, l)| (l.block.as_str(), i)).collect();
        of_one.sort_by_key(|l| place.get(l.block.as_str()).copied().unwrap_or(usize::MAX));
    }
    all.extend(read(
        &format!(
            "SELECT t.address, n.id, CAST(i.id AS TEXT), i.text, n.archived <> 0
             FROM line_links l JOIN items i ON i.id = l.item_id JOIN notes n ON n.id = i.note_id LEFT JOIN things t ON t.note_id = n.id
             WHERE l.dst = ?1 AND {SAYS} ORDER BY n.id, i.sort, i.id"
        ),
        "line",
    )?);
    all.extend(read(
        &format!(
            "SELECT t.address, n.id, f.id, '', n.archived <> 0
             FROM detail_links l JOIN fields f ON f.id = l.field JOIN kinds k ON k.id = f.kind
                JOIN pages p ON p.address = l.src AND p.kind = f.kind JOIN things t ON t.address = l.src JOIN notes n ON n.id = t.note_id
             WHERE l.dst = ?1 AND f.type = 'link' AND f.gone_at IS NULL AND k.gone_at IS NULL AND p.gone_at IS NULL AND {SAYS}
             ORDER BY k.sort, k.id, f.sort, f.id, n.id"
        ),
        "detail",
    )?);
    Ok(all)
}

/// The name of a thing, as it is now (None: not there, nor told to go for good, but for `going`).
fn name_at(conn: &Connection, address: &str, going: bool) -> Result<Option<String>> {
    conn.query_row(
        "SELECT COALESCE(n.title, p.name) FROM things t LEFT JOIN notes n ON n.id = t.note_id LEFT JOIN places p ON p.id = t.place_id
         WHERE t.address = ?1 AND (?2 OR t.away IS NOT 'gone')",
        params![address, going],
        |r| r.get::<_, Option<String>>(0),
    )
    .optional()
    .map_err(err)
    .map(Option::flatten)
}

/// Words, then the name of what they link to, unless they say it already, whole ("Ana" isn't in
/// "banana") and whatever the case. The page says the same (src/lib/lineWords.ts): both are held to
/// src/lib/lineWords.cases.json.
pub fn with_link(words: &str, name: &str) -> String {
    let n = name.trim();
    if n.is_empty() || holds(words, n) {
        return words.to_string();
    }
    format!("{} {n}", words.trim()).trim().to_string()
}

fn holds(words: &str, name: &str) -> bool {
    let (w, n) = (words.to_lowercase(), name.to_lowercase());
    let wordy = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
    let (first, last) = (wordy(n.chars().next()), wordy(n.chars().next_back()));
    w.char_indices()
        .filter(|&(i, _)| w[i..].starts_with(&n))
        .any(|(i, _)| !(first && wordy(w[..i].chars().next_back())) && !(last && wordy(w[i + n.len()..].chars().next())))
}

/// What a line says where it shows alone (a notification): its words, and the name of what it links
/// to, as it is now; of what is gone for good, the last one it had. A link that can't be read: its
/// words.
pub fn line_words(conn: &Connection, item: i64, words: &str) -> String {
    let Ok(Some(link)) = line_link(conn, item) else { return words.to_string() };
    // (A board by the name it shows, there or put away; made a note again, it is that note.)
    let now = conn
        .query_row(
            "SELECT CASE WHEN TRIM(COALESCE(p.name, '')) <> '' AND (p.kind = 'board' OR t.away IS NOT NULL) THEN p.name ELSE COALESCE(n.title, p.name) END
             FROM things t LEFT JOIN notes n ON n.id = t.note_id LEFT JOIN places p ON p.id = t.place_id
             WHERE t.address = ?1 AND t.away IS NOT 'gone'",
            [&link.dst],
            |r| text_at(r, 0),
        )
        .ok()
        .filter(|n| !n.trim().is_empty());
    with_link(words, now.as_deref().unwrap_or(&link.name))
}

/// A thing goes for good (in that very change): lines linked to it say its name as it was last,
/// plain words from then on, and its row knows it, and the space it was in. One with no name any more: the
/// one they had.
pub fn last_seen(conn: &Connection, address: &str) -> Result<()> {
    conn.execute(
        "UPDATE things SET last_space = s.space FROM (SELECT t.address, COALESCE(n.space, p.space) AS space FROM things t LEFT JOIN notes n ON n.id = t.note_id LEFT JOIN places p ON p.id = t.place_id) s
         WHERE things.address = ?1 AND s.address = ?1 AND s.space IS NOT NULL AND things.last_space IS NOT s.space",
        [address],
    )
    .map_err(err)?;
    let Some(name) = name_at(conn, address, true)?.filter(|n| !n.trim().is_empty()) else { return Ok(()) };
    for sql in ["UPDATE things SET last_name = ?2 WHERE address = ?1 AND last_name IS NOT ?2", "UPDATE line_links SET name = ?2 WHERE dst = ?1 AND name IS NOT ?2"] {
        conn.execute(sql, [address, &name]).map_err(err)?;
    }
    Ok(())
}

/// The same for what an older Dobo deleted (`which`, SQL on `things`, whose rows are about to go): the
/// name they were last seen with.
pub fn last_seen_of(conn: &Connection, which: &str) -> Result<()> {
    conn.execute(
        &format!(
            "UPDATE line_links SET name = t.last_name FROM (SELECT address, last_name FROM things WHERE {which} AND last_name <> '') t
             WHERE line_links.dst = t.address AND line_links.name IS NOT t.last_name"
        ),
        [],
    )
    .map_err(err)?;
    Ok(())
}

/// A line's link set (`dst`: an address, in place of the one it had: a line holds one) or taken
/// off (None). Refused ("gone"): a line or a thing that isn't there any more. One in the Archive or
/// the Trash is still there. The link this line had, set again (an Undo): as it was, its name all
/// that is left of it when its thing is gone for good.
pub fn line_link_set(conn: &Connection, item: i64, dst: Option<&str>) -> Result<Answer<LineLinkSaved>> {
    let there: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM items WHERE id = ?1)", [item], |r| r.get(0)).map_err(err)?;
    if !there {
        return Ok(Answer::no("gone"));
    }
    let was = line_link(conn, item)?;
    let name = match dst {
        None => None,
        Some(dst) => match name_at(conn, dst, false)?.map_or_else(|| crate::vault::run::link_was(conn, item, dst), |n| Ok(Some(n)))? {
            None => return Ok(Answer::no("gone")),
            name => name,
        },
    };
    if let Some(w) = was.as_ref().filter(|w| Some(w.dst.as_str()) != dst) {
        crate::vault::run::link_off(conn, item, &w.dst, &w.name)?;
    }
    match dst {
        None => conn.execute("DELETE FROM line_links WHERE item_id = ?1", [item]).map_err(err)?,
        Some(dst) => {
            conn.execute(
                "INSERT INTO line_links (item_id, dst, name) VALUES (?1, ?2, ?3) ON CONFLICT(item_id) DO UPDATE SET dst = excluded.dst, name = excluded.name",
                params![item, dst, name],
            )
            .map_err(err)?
        }
    };
    Ok(Answer::yes(LineLinkSaved { link: line_link(conn, item)?, was }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Note};
    use crate::pages::{self, SaveAnswer};
    use crate::things::{self, DAY, Look};
    use crate::vault::{self, Ref, ThingIs};

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("dobo-links-{}", db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("t.sqlite");
        (db::open(&file).unwrap(), file)
    }

    fn lk(now: i64) -> Look {
        Look { now, run: 1, mono: now }
    }

    fn note(c: &Connection, title: &str) -> i64 {
        db::create_note(c, title, "work", "soft", "Butter").unwrap().id
    }

    fn line(c: &Connection, note_id: i64, text: &str) -> i64 {
        db::create_item(c, db::NewItem { note_id, kind: "task", text, due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id
    }

    fn address(c: &Connection, note: i64) -> String {
        let Answer::Yes { it: ThingIs { thing }, .. } = vault::address_for(c, &Ref::Note(note)).unwrap() else { panic!() };
        thing.address
    }

    /// A page of paragraphs, each: its id, words, a link named "Dune", words.
    fn linking(lines: &[(&str, &str, &str)], to: &str) -> String {
        let text = |t: &str| serde_json::json!({ "type": "text", "text": t });
        let content: Vec<_> = lines
            .iter()
            .map(|(id, before, after)| {
                let mut parts = vec![text(before), serde_json::json!({ "type": "thing", "attrs": { "to": to, "name": "Dune" } })];
                if !after.is_empty() {
                    parts.push(text(after));
                }
                serde_json::json!({ "type": "paragraph", "attrs": { "id": id }, "content": parts })
            })
            .collect();
        serde_json::json!({ "format": 1, "type": "doc", "content": content }).to_string()
    }

    fn write(c: &Connection, note: i64, rev: i64, doc: &str, at: i64) {
        assert!(matches!(pages::save(c, note, rev, doc, at).unwrap(), SaveAnswer::Saved { .. }));
    }

    fn set(c: &Connection, item: i64, dst: Option<&str>) -> LineLinkSaved {
        match line_link_set(c, item, dst).unwrap() {
            Answer::Yes { it, .. } => it,
            no => panic!("{no:?}"),
        }
    }

    /// The same words as on the page (src/lib/lineWords.cases.json, also read by lineWords.test.ts).
    #[test]
    fn a_line_says_its_links_name_as_the_page_does() {
        let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../src/lib/lineWords.cases.json")).unwrap();
        assert!(cases.len() > 10);
        for c in cases {
            let t = |k: &str| c[k].as_str().unwrap();
            assert_eq!(with_link(t("words"), t("name")), t("says"), "{c}");
        }
    }

    #[test]
    fn a_notification_says_the_links_name_as_it_is_now_then_the_last_one() {
        let (c, _) = temp_db();
        let n = note(&c, "Today");
        let it = line(&c, n, "Check every picture in");
        assert_eq!(line_words(&c, it, "Check every picture in"), "Check every picture in");
        let photos = note(&c, "Photos");
        set(&c, it, Some(&address(&c, photos)));
        assert_eq!(line_words(&c, it, "Check every picture in"), "Check every picture in Photos");
        c.execute("UPDATE notes SET title = 'Pictures' WHERE id = ?1", [photos]).unwrap();
        assert_eq!(line_words(&c, it, "Check every picture in"), "Check every picture in Pictures");
        // A board that has no note of its own, by its name; gone, by the last one seen.
        let board = crate::places::create(&c, "work", "board", None, "Website", None).unwrap().id;
        let Answer::Yes { it: ThingIs { thing }, .. } = vault::address_for(&c, &Ref::Place(board)).unwrap() else { panic!() };
        set(&c, it, Some(&thing.address));
        assert_eq!(line_words(&c, it, "See"), "See Website");
        c.execute("DELETE FROM things WHERE address = ?1", [&thing.address]).unwrap();
        assert_eq!(line_words(&c, it, "See"), "See Website");
    }

    #[test]
    fn what_links_to_a_thing_pages_then_lines_then_details() {
        let (c, _) = temp_db();
        let (dune, a, b) = (note(&c, "Dune"), note(&c, "Reading"), note(&c, "Trip"));
        let to = address(&c, dune);
        write(&c, a, 0, &linking(&[("z", "First came ", ". Then the rest."), ("a", "Again ", "")], &to), 10);
        write(&c, b, 0, &linking(&[("b", "Took ", " along.")], &to), 20);
        // A line of a note without an address.
        let plain = note(&c, "Plain");
        let one = line(&c, plain, "Give it back");
        set(&c, one, Some(&to));
        // A detail: only of a kind its thing still has.
        c.execute_batch(&format!(
            "INSERT INTO kinds (id, name) VALUES ('k1', 'Project'), ('k2', 'Book');
             INSERT INTO fields (id, kind, name, type) VALUES ('f1', 'k1', 'About', 'link'), ('f2', 'k2', 'Like', 'link');
             INSERT INTO detail_links (field, src, dst) VALUES ('f1', '{b}', '{to}'), ('f2', '{b}', '{to}');
             UPDATE pages SET kind = 'k1' WHERE address = '{b}';",
            b = address(&c, b)
        ))
        .unwrap();
        let all = linked_from(&c, &to).unwrap();
        assert_eq!(
            all.iter().map(|l| (l.from, l.note, l.block.as_str(), l.words.as_str(), l.away)).collect::<Vec<_>>(),
            [
                ("page", b, "b", "Took Dune along.", ""),
                // (In the order of the writing, not of the blocks' ids.)
                ("page", a, "z", "First came Dune.", ""),
                ("page", a, "a", "Again Dune", ""),
                ("line", plain, one.to_string().as_str(), "Give it back", ""),
                ("detail", b, "f1", "", ""),
            ]
        );
        assert_eq!(all[3].src, None, "a note that has no address");
        assert_eq!(all[0].src, Some(address(&c, b)));
        // The detail, then its kind, taken out: not said; back: said again.
        for table in ["fields", "kinds"] {
            c.execute(&format!("UPDATE {table} SET gone_at = 5 WHERE id IN ('f1', 'k1')"), []).unwrap();
            assert_eq!(linked_from(&c, &to).unwrap().len(), 4);
            c.execute(&format!("UPDATE {table} SET gone_at = NULL"), []).unwrap();
        }
        assert!(linked_from(&c, "0").unwrap().is_empty());
        // The link taken out of the writing: gone from here too, in the same save.
        write(&c, b, 1, &pages::tests::page("nothing"), 30);
        assert!(!linked_from(&c, &to).unwrap().iter().any(|l| l.from == "page" && l.note == b));
    }

    /// A link follows its thing: renamed, archived, in the Trash, gone after 30 days (its words
    /// stay); and what is put away itself says so, or says nothing from the Trash.
    #[test]
    fn links_follow_a_thing_to_its_end() {
        let (c, file) = temp_db();
        let (dune, a) = (note(&c, "Dune"), note(&c, "Reading"));
        let to = address(&c, dune);
        write(&c, a, 0, &linking(&[("p", "About ", "")], &to), 10);
        let task = line(&c, a, "Finish it");
        assert_eq!(set(&c, task, Some(&to)), LineLinkSaved { link: Some(LineLink { item_id: task, dst: to.clone(), name: "Dune".into() }), was: None });
        // Renamed: the same address, whatever the name kept.
        db::update_note(&c, &Note { title: "Dune (1965)".into(), ..db::get_note(&c, dune).unwrap() }).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap().len(), 2);
        assert_eq!(set(&c, task, Some(&to)).link.unwrap().name, "Dune (1965)", "its name as last seen");
        // What links, archived: said so. In the Trash: not said.
        db::update_note(&c, &Note { archived: true, archived_at: Some(5), ..db::get_note(&c, a).unwrap() }).unwrap();
        assert!(linked_from(&c, &to).unwrap().iter().all(|l| l.away == "archive"));
        let now = 1_800_000_000_000;
        things::trash(&c, &[a], Some(now), lk(now)).unwrap();
        assert!(linked_from(&c, &to).unwrap().is_empty());
        things::untrash(&c, &[things::Back { id: a, archived: false, archived_at: None }]).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap().iter().map(|l| l.away).collect::<Vec<_>>(), ["", ""]);
        // The thing itself in the Trash, then gone: its links stay as they were written.
        things::trash(&c, &[dune], Some(now - 31 * DAY), lk(now)).unwrap();
        c.execute("UPDATE notes SET space = 'personal' WHERE id = ?1", [dune]).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap().len(), 2);
        set(&c, task, Some(&to));
        last_seen(&c, &to).unwrap();
        assert_eq!(things::list(&c).unwrap().iter().find(|t| t.address == to).unwrap().last_space, "personal", "the space it was last in");
        assert_eq!(things::at_start(&c, lk(now), true).unwrap(), [dune]);
        drop(c);
        let c = db::open(&file).unwrap();
        assert_eq!(line_links(&c).unwrap(), [LineLink { item_id: task, dst: to.clone(), name: "Dune (1965)".into() }], "its last name, as plain words");
        assert!(pages::read(&c, a).unwrap().unwrap().doc.contains(&to));
        // Never linked again to what is gone, nor a line that isn't there.
        assert_eq!(line_link_set(&c, task, Some(&to)).unwrap(), Answer::no("gone"));
        assert_eq!(line_link_set(&c, 999, None).unwrap(), Answer::no("gone"));
        assert_eq!(line_links(&c).unwrap().len(), 1, "a refusal changes nothing");
    }

    /// One name that isn't words any more (a damaged file): that one is read as far as it can be, and
    /// every other line keeps its link.
    #[test]
    fn a_damaged_name_never_takes_the_other_links_away() {
        let (c, _) = temp_db();
        let (n, to) = (note(&c, "Plan"), address(&c, note(&c, "Dune")));
        let [a, b, d] = ["One", "Two", "Three"].map(|t| line(&c, n, t));
        for l in [a, b, d] {
            set(&c, l, Some(&to));
        }
        c.execute("UPDATE line_links SET name = CAST(x'44FF65' AS TEXT) WHERE item_id = ?1", [a]).unwrap();
        c.execute("UPDATE line_links SET name = x'44' WHERE item_id = ?1", [b]).unwrap();
        c.execute("UPDATE items SET text = CAST(x'4FFF' AS TEXT) WHERE id = ?1", [d]).unwrap();
        let names: Vec<String> = line_links(&c).unwrap().into_iter().map(|l| l.name).collect();
        assert_eq!(names, ["D\u{fffd}e", "", "Dune"]);
        assert_eq!(linked_from(&c, &to).unwrap().len(), 3);
        // Taken off and put back, it has its thing's name again.
        assert_eq!(set(&c, a, None).was.unwrap().name, "D\u{fffd}e");
        assert_eq!(set(&c, a, Some(&to)).link.unwrap().name, "Dune");
        // A thing's last name, too: never every thing for it.
        c.execute("UPDATE things SET last_name = CAST(x'44FF' AS TEXT)", []).unwrap();
        assert_eq!(things::list(&c).unwrap()[0].last_name, "D\u{fffd}");
    }

    /// Set, replaced, taken off, each with its Undo; a board only linked to gets no note.
    #[test]
    fn a_line_holds_one_link() {
        let (c, _) = temp_db();
        let n = note(&c, "Plan");
        let task = line(&c, n, "Call");
        let board = crate::places::create(&c, "work", "board", None, "Website", None).unwrap();
        let Answer::Yes { it: ThingIs { thing: site }, .. } = vault::address_for(&c, &Ref::Place(board.id)).unwrap() else { panic!() };
        let to = address(&c, note(&c, "Dune"));
        let first = set(&c, task, Some(&site.address));
        assert_eq!((first.link.as_ref().unwrap().name.as_str(), first.was), ("Website", None));
        let second = set(&c, task, Some(&to));
        assert_eq!(second.was, first.link);
        assert_eq!(line_links(&c).unwrap(), [second.link.clone().unwrap()]);
        // Undo of each: what it was is set again.
        let dst = |l: &Option<LineLink>| l.as_ref().map(|l| l.dst.clone());
        assert_eq!(set(&c, task, dst(&second.was).as_deref()).link, first.link);
        assert_eq!(set(&c, task, None), LineLinkSaved { link: None, was: first.link.clone() });
        assert_eq!(set(&c, task, dst(&first.link).as_deref()).link, first.link);
        assert_eq!(things::list(&c).unwrap().iter().find(|t| t.place_id == Some(board.id)).unwrap().note_id, None);
        // The same again: as it is.
        assert_eq!(set(&c, task, Some(&site.address)), LineLinkSaved { link: first.link.clone(), was: first.link.clone() });
    }

    /// A line, then a note with its page and its lines, deleted and put back, then a restart: each
    /// link is there. Deleted for good, its links go at the next start.
    #[test]
    fn a_delete_undone_then_a_restart_keeps_every_link() {
        let (c, file) = temp_db();
        let (dune, a) = (note(&c, "Dune"), note(&c, "Reading"));
        let to = address(&c, dune);
        write(&c, a, 0, &linking(&[("p", "About ", "")], &to), 10);
        let task = line(&c, a, "Finish it");
        set(&c, task, Some(&to));
        let before = linked_from(&c, &to).unwrap();
        let saved = db::get_item(&c, task).unwrap();
        db::delete_item(&c, task).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap().len(), 1);
        db::restore_rows(&c, &[], std::slice::from_ref(&saved), &[]).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap(), before);
        let whole = db::get_note(&c, a).unwrap();
        pages::mark_gone(&c, a, 20).unwrap();
        db::delete_note(&c, a).unwrap();
        assert!(linked_from(&c, &to).unwrap().is_empty());
        db::restore_rows(&c, &[whole], &[saved], &[]).unwrap();
        pages::ungone(&c, &[a]).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap(), before);
        drop(c);
        let c = db::open(&file).unwrap();
        assert_eq!(linked_from(&c, &to).unwrap(), before);
        pages::mark_gone(&c, a, 20).unwrap();
        db::delete_note(&c, a).unwrap();
        drop(c);
        let c = db::open(&file).unwrap();
        assert!(linked_from(&c, &to).unwrap().is_empty());
        assert_eq!(c.query_row("SELECT COUNT(*) FROM page_links", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    }
}
