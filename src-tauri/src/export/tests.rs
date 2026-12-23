// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Exports, in temp folders only: read back by a Markdown reader (reader.rs).

mod reader;

use super::*;
use crate::db::{self, NewItem, create_note};
use crate::things::{self, Look};
use crate::vault::{address_for, own_note};
use reader::{Block, decoded, links, read, words};
use serde_json::json;
use std::collections::BTreeMap;

const NOW: i64 = 1_800_000_000_000;

fn lk() -> Look {
    Look { now: NOW, run: 1, mono: 0 }
}

/// A notes file, Dobo's files beside it, and a place to save to.
struct Desk {
    dir: PathBuf,
    c: Connection,
}

impl Desk {
    fn new(tag: &str) -> Desk {
        let dir = std::env::temp_dir().join(format!("dobo-export-{tag}-{}", db::test_tag()));
        for d in ["data/page-pictures", "data/pictures", "to"] {
            std::fs::create_dir_all(dir.join(d)).unwrap();
        }
        let c = db::open(&dir.join("data/notes.sqlite")).unwrap();
        Desk { dir, c }
    }
    fn notes(&self) -> PathBuf {
        self.dir.join("data/notes.sqlite")
    }
    fn data(&self) -> PathBuf {
        self.dir.join("data")
    }
    fn to(&self) -> PathBuf {
        self.dir.join("to")
    }
    fn note(&self, title: &str, board: Option<i64>) -> i64 {
        let n = create_note(&self.c, title, "work", "soft", "Butter").unwrap();
        self.c.execute("UPDATE notes SET board_id = ?2 WHERE id = ?1", rusqlite::params![n.id, board]).unwrap();
        n.id
    }
    fn place(&self, kind: &str, parent: Option<i64>, name: &str) -> i64 {
        crate::places::create(&self.c, "work", kind, parent, name, None).unwrap().id
    }
    fn address(&self, of: Ref) -> String {
        address_for(&self.c, &of).unwrap().done().unwrap().thing.address.clone()
    }
    fn write(&self, note: i64, blocks: Value) {
        let doc = json!({ "format": 1, "type": "doc", "content": blocks });
        let rev = crate::pages::read(&self.c, note).unwrap().map_or(0, |p| p.rev);
        assert!(crate::pages::save(&self.c, note, rev, &doc.to_string(), 1).unwrap().saved_address().is_some());
    }
    fn item(&self, note: i64, kind: &str, text: &str, parent: Option<i64>) -> i64 {
        db::create_item(&self.c, NewItem { note_id: note, kind, text, due_at: None, parent_id: parent, alarm: "reminder", link: None, file: None }).unwrap().id
    }
    /// A picture or a file kept for the pages.
    fn kept(&self, n: u64, end: &str, bytes: &[u8]) -> String {
        let name = format!("{n:064x}{end}");
        std::fs::write(self.data().join("page-pictures").join(&name), bytes).unwrap();
        name
    }
    fn all(&self) -> Exported {
        match all(&self.notes(), &self.data(), &self.to()).unwrap() {
            Answer::Yes { it, .. } => it,
            no => panic!("{no:?}"),
        }
    }
    fn page(&self, of: Ref, name: &str) -> (Exported, String) {
        match page(&self.notes(), &self.data(), &of, &self.to().join(name)).unwrap() {
            Answer::Yes { it, .. } => {
                let text = std::fs::read_to_string(&it.path).unwrap();
                (it, text)
            }
            no => panic!("{no:?}"),
        }
    }
}

impl Drop for Desk {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn p(text: &str) -> Value {
    json!({ "type": "paragraph", "content": [{ "type": "text", "text": text }] })
}
fn t(text: &str, marks: &[&str]) -> Value {
    json!({ "type": "text", "text": text, "marks": marks.iter().map(|m| json!({ "type": m })).collect::<Vec<_>>() })
}

/// Every file and folder under `dir`, by its path from there ("/" between), a file with what it holds.
fn tree(dir: &Path) -> BTreeMap<String, Option<Vec<u8>>> {
    fn walk(dir: &Path, from: &str, out: &mut BTreeMap<String, Option<Vec<u8>>>) {
        for e in std::fs::read_dir(dir).unwrap().flatten() {
            let name = format!("{from}{}", e.file_name().to_string_lossy());
            if e.path().is_dir() {
                walk(&e.path(), &format!("{name}/"), out);
                out.insert(name, None);
            } else {
                out.insert(name, Some(std::fs::read(e.path()).unwrap()));
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(dir, "", &mut out);
    out
}

fn names(dir: &Path) -> Vec<String> {
    tree(dir).into_keys().collect()
}

/// Every link between files of an export goes to a file that is there. How many.
fn links_hold(root: &Path) -> usize {
    let mut n = 0;
    for (name, bytes) in tree(root).iter().filter(|(n, _)| n.ends_with(".md")) {
        let Some(bytes) = bytes else { continue };
        let here = root.join(name).parent().unwrap().to_path_buf();
        for (_, to, _) in links(&read(std::str::from_utf8(bytes).unwrap())) {
            if to.starts_with("http") || to.starts_with("file:") {
                continue;
            }
            let file = decoded(&to).split('/').fold(here.clone(), |p, part| if part == ".." { p.parent().unwrap().to_path_buf() } else { p.join(part) });
            assert!(file.is_file(), "{name}: {to}");
            n += 1;
        }
    }
    n
}

// ---- The writing ----

/// Everything a page holds, as it is written.
#[test]
fn a_page_is_saved_as_markdown() {
    let d = Desk::new("page");
    let n = d.note("Dune", None);
    let other = d.note("Saga", None);
    let saga = d.address(Ref::Note(other));
    let pic = d.kept(1, ".jpg", b"jpg");
    let pdf = d.kept(2, ".pdf", b"pdf");
    let a = d.item(n, "task", "Buy it!", None);
    d.item(n, "task", "the old one", Some(a));
    d.item(n, "idea", "A map\nof the desert", None);
    d.c.execute("UPDATE items SET done_at = 5 WHERE text = 'the old one'", []).unwrap();
    d.c.execute("UPDATE items SET due_at = ?2, repeat = '{\"freq\":\"week\",\"interval\":2}' WHERE id = ?1", rusqlite::params![a, NOW]).unwrap();
    d.c.execute("INSERT INTO line_links (item_id, dst, name) VALUES (?1, ?2, 'Saga')", rusqlite::params![a, saga]).unwrap();
    d.write(
        n,
        json!([
            { "type": "heading", "attrs": { "level": 1 }, "content": [t("First", &[])] },
            { "type": "paragraph", "content": [t("Some ", &[]), t("bold ", &["bold"]), t("and italic", &["italic"]), t(", ", &[]), t("both", &["bold", "italic"]), t(" and ", &[]), t("under", &["underline"]),
                { "type": "hardBreak" }, t("then ", &[]), { "type": "thing", "attrs": { "to": saga, "name": "Old name" } }, t(".", &[])] },
            { "type": "bulletList", "content": [{ "type": "listItem", "content": [p("one"), { "type": "orderedList", "attrs": { "start": 3 }, "content": [{ "type": "listItem", "content": [p("three")] }] }] }, { "type": "listItem", "content": [p("two"), p("more")] }] },
            { "type": "tickList", "content": [{ "type": "tickItem", "attrs": { "checked": true }, "content": [p("done")] }, { "type": "tickItem", "attrs": { "checked": false }, "content": [p("to do")] }] },
            { "type": "toggle", "attrs": { "open": false }, "content": [p("Fold"), p("inside")] },
            { "type": "toggle", "attrs": { "open": true }, "content": [{ "type": "heading", "attrs": { "level": 2 }, "content": [t("Titled", &[])] }, p("under it")] },
            { "type": "blockquote", "content": [p("a"), p("b")] },
            { "type": "divider" },
            { "type": "picture", "attrs": { "pic": pic, "alt": "The map" } },
            { "type": "file", "attrs": { "file": pdf, "name": "Report v1.2.pdf" } },
            { "type": "file", "attrs": { "path": "C:\\My files\\a (1).txt", "name": "a (1).txt" } },
            { "type": "bookmark", "attrs": { "href": "https://example.org/a_(b)?x=1&copy=2", "title": "A page" } }
        ]),
    );
    let (done, text) = d.page(Ref::Note(n), "Dune.md");
    let time = when(NOW);
    // (A new line within a paragraph: two spaces.)
    let two = "  ";
    let want = format!(
        "# Dune

- [ ] Buy it! Saga ({time}, every 2 weeks)
  - [x] the old one

* A map{two}
  of the desert

## First

Some **bold** *and italic*, ***both*** and <u>under</u>{two}
then Saga.

- one

  3. three
- two

  more

* [x] done
* [ ] to do

- Fold

  inside

### Titled

under it

> a
>
> b

---

![The map](Dune%20%28files%29/The%20map.jpg)

[Report v1.2.pdf](Dune%20%28files%29/Report%20v1.2.pdf)

[a (1).txt](file:///C:/My%20files/a%20%281%29.txt)

[A page](https://example.org/a_%28b%29?x=1&amp;copy=2)
"
    );
    assert_eq!(text, want);
    assert_eq!((done.pages, done.files, done.missing), (1, 2, 0));
    assert_eq!(names(&d.to()), ["Dune (files)", "Dune (files)/Report v1.2.pdf", "Dune (files)/The map.jpg", "Dune.md"]);
    links_hold(&d.to());
    let b = read(&text);
    assert!(matches!(&b[1], Block::List(None, i) if i[0].0 == Some(false) && matches!(&i[0].1[1], Block::List(None, s) if s[0].0 == Some(true))), "a step under its line: {b:?}");
}

/// Words that look like Markdown stay words, for CommonMark and for Obsidian.
#[test]
fn words_that_look_like_markdown_stay_words() {
    for (said, want) in [
        ("# not a title", "\\# not a title"),
        ("#tag and C#", "\\#tag and C#"),
        ("- not a list", "\\- not a list"),
        ("-5 degrees", "-5 degrees"),
        ("1. first", "1\\. first"),
        ("2026. Then", "2026\\. Then"),
        ("1.5 litres", "1.5 litres"),
        ("---", "\\---"),
        ("===", "\\=\\=\\="),
        ("> quote", "\\> quote"),
        ("a * b * c", "a \\* b \\* c"),
        ("snake_case _under_", "snake_case \\_under\\_"),
        ("[x] and [a](b)", "\\[x\\] and \\[a\\]\\(b)"),
        ("<b>bold</b> &amp; 5 < 6", "\\<b>bold\\</b> \\&amp; 5 \\< 6"),
        ("cost $5 or $6", "cost \\$5 or \\$6"),
        ("==lit== and %%hidden%%", "\\=\\=lit\\=\\= and \\%\\%hidden\\%\\%"),
        ("`code` | pipe", "\\`code\\` \\| pipe"),
        ("C:\\new\\*", "C:\\\\new\\\\\\*"),
        ("See https://a.example/x_y*z, then.", "See <https://a.example/x_y*z>, then."),
        ("    far in", "far in"),
        ("~not struck~ www.a.example/x_*", "\\~not struck\\~ www\\.a.example/x\\_\\*"),
        ("ftp://a.example/é https://é.example/a*b", "ftp\\://a.example/é https\\://é.example/a\\*b"),
        ("Café « été » – œuf 😀", "Café « été » – œuf 😀"),
    ] {
        let lines = markdown::plain_lines(said);
        assert_eq!(lines, [want], "{said}");
        assert_eq!(words(&read(&lines[0])), said.split_whitespace().collect::<Vec<_>>().join(" "), "{said}");
    }
}

/// A random page: pieces picked to trip a reader up.
fn random_doc(next: &mut impl FnMut(usize) -> usize, depth: usize, words: &mut Vec<String>) -> Vec<Value> {
    const BITS: [&str; 46] = [
        "word", "été", "«", "»", "*", "**", "_", "__", "`", "```", "~~", "~", "#", "##", "-", "+", "1.", "2)", ">", "[", "]", "](x)", "!", "![", "<u>", "<!--", "&lt;", "&", "|", "\\", "$", "==", "=", "%%", ":--|--", "---",
        "a_b_c", "x*y", "https://a.example/q?x=1&y=(2)", "^id", "😀", "日本", "“Dune”", "…", "(", ").",
    ];
    let line = |next: &mut dyn FnMut(usize) -> usize, words: &mut Vec<String>| -> Vec<Value> {
        let mut out = vec![];
        let mut said = String::new();
        for _ in 0..1 + next(5) {
            if next(9) == 0 {
                out.push(json!({ "type": "hardBreak" }));
                said.push(' ');
                continue;
            }
            let mut text = String::new();
            for _ in 0..1 + next(4) {
                text.push_str(BITS[next(BITS.len())]);
                if next(2) == 0 {
                    text.push(' ');
                }
            }
            said.push_str(&text);
            let mut marks: Vec<Value> = ["bold", "italic", "underline"].iter().filter(|_| next(3) == 0).map(|m| json!({ "type": m })).collect();
            if next(6) == 0 {
                let href = ["https://one.example/a_b", "http://two.example/(x)?a&b"][next(2)];
                marks.push(json!({ "type": "link", "attrs": { "href": href } }));
            }
            out.push(json!({ "type": "text", "text": text, "marks": marks }));
        }
        words.push(said);
        out
    };
    let mut out = vec![];
    for _ in 0..1 + next(4) {
        let para = |next: &mut dyn FnMut(usize) -> usize, words: &mut Vec<String>| json!({ "type": "paragraph", "content": line(next, words) });
        let kind = next(if depth < 3 { 9 } else { 3 });
        out.push(match kind {
            0 | 1 => para(next, words),
            2 => json!({ "type": "divider" }),
            3 => json!({ "type": "heading", "attrs": { "level": 1 + next(3) }, "content": line(next, words) }),
            4..=6 => {
                let (list, item) = [("bulletList", "listItem"), ("orderedList", "listItem"), ("tickList", "tickItem")][kind - 4];
                let items: Vec<Value> = (0..1 + next(3))
                    .map(|_| {
                        let mut content = vec![if next(8) == 0 { json!({ "type": "paragraph" }) } else { json!({ "type": "paragraph", "content": line(next, words) }) }];
                        if next(2) == 0 {
                            content.extend(random_doc(&mut *next, depth + 1, words));
                        }
                        json!({ "type": item, "attrs": { "checked": next(2) == 0 }, "content": content })
                    })
                    .collect();
                json!({ "type": list, "attrs": { "start": next(4) }, "content": items })
            }
            7 => json!({ "type": "blockquote", "content": random_doc(&mut *next, depth + 1, words) }),
            _ => {
                let mut content = vec![para(next, words)];
                content.extend(random_doc(&mut *next, depth + 1, words));
                json!({ "type": "toggle", "content": content })
            }
        });
    }
    out
}

struct Alone;
impl Around for Alone {
    fn thing(&mut self, _: &str, name: &str) -> (String, Option<String>) {
        (name.into(), None)
    }
    fn kept(&mut self, _: &str, _: &str) -> std::result::Result<Option<String>, Stop> {
        Ok(None)
    }
    fn list(&mut self, _: &Value) -> std::result::Result<(String, Option<String>), Stop> {
        Ok((String::new(), None))
    }
}

/// Every word of 4,000 random pages is read back, in order, none become a sign. (With
/// `DOBO_MARKDOWN_DUMP`, a file: the pages and their words, for a real reader to read too.)
#[test]
fn random_pages_are_read_back_word_for_word() {
    let mut seed: u64 = 7;
    let mut next = move |n: usize| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (seed >> 33) as usize % n
    };
    let mut dump = vec![];
    for k in 0..4_000 {
        let mut said = vec![];
        let doc = random_doc(&mut next, 0, &mut said);
        let mut out = Chunks::default();
        assert!(markdown::blocks(&doc, true, &mut Alone, &mut out).is_ok());
        let md = out.lines(false).join("\n");
        let want = said.join(" ").split_whitespace().collect::<Vec<_>>().join(" ");
        let got = std::panic::catch_unwind(|| words(&read(&md))).unwrap_or_else(|_| panic!("page {k}:\n{md}\n{}", serde_json::to_string(&doc).unwrap()));
        assert_eq!(got, want, "page {k}:\n{md}");
        dump.push(json!({ "md": md, "words": want }));
    }
    if let Ok(file) = std::env::var("DOBO_MARKDOWN_DUMP") {
        std::fs::write(file, serde_json::to_string(&dump).unwrap()).unwrap();
    }
}

// ---- Names ----

#[test]
fn names_windows_refuses_are_handled() {
    for (title, want) in [
        ("Dune", "Dune"),
        ("AC/DC", "AC-DC"),
        ("Dune: Part 2", "Dune - Part 2"),
        ("What?", "What"),
        ("a<b>c|d\"e*f", "a-b-c-d-e-f"),
        ("C:\\Users\\me", "C-Users-me"),
        ("..", ""),
        (".hidden", "hidden"),
        ("the end...", "the end"),
        ("trailing ", "trailing"),
        ("CON", "CON_"),
        ("con.txt", "con_.txt"),
        ("COM1", "COM1_"),
        ("LPT\u{b9}", "LPT\u{b9}_"),
        ("aux .md", "aux_ .md"),
        ("CONSOLE", "CONSOLE"),
        ("???", ""),
        ("two\nlines\tand more", "two lines and more"),
        ("bell\u{7}", "bell"),
        ("evil\u{202e}gpj.exe", "evilgpj.exe"),
        ("LONGNA~1", "LONGNA-1"),
        ("Issue #12 [draft]", "Issue -12 -draft"),
        ("Été à Noël 😀", "Été à Noël 😀"),
    ] {
        assert_eq!(names::safe(title, 80), want, "{title:?}");
    }
    // Cut without breaking a letter from its accent, nor an emoji.
    assert_eq!(names::safe(&"a".repeat(300), 80).len(), 80);
    assert_eq!(names::safe("ab😀", 3), "ab");
    assert_eq!(names::safe("abe\u{301}", 3), "ab");
    assert_eq!(names::safe("a 👩\u{200d}💻", 5), "a");
    assert_eq!(names::safe("ab. cd", 4), "ab");
    let mut taken = names::Taken::default();
    assert_eq!(["Dune", "dune", "DUNE", "Dune (2)"].map(|n| taken.free(0, n, ".md")), ["Dune.md", "dune (2).md", "DUNE (3).md", "Dune (2) (2).md"]);
    assert_eq!((taken.free(1, "Dune", ".md"), taken.free(0, "Dune", "")), ("Dune.md".into(), "Dune".into()));
    assert_eq!(taken.free(2, "Straße", ""), "Straße");
    assert_eq!(taken.free(2, "STRASSE", ""), "STRASSE (2)");
}

#[test]
fn the_name_offered_is_the_pages() {
    let d = Desk::new("offered");
    let n = d.note("Dune: Part 2?", None);
    let b = d.place("board", None, "Books");
    let a = d.address(Ref::Place(b));
    assert_eq!(file_name(&d.c, &Ref::Note(n)), "Dune - Part 2.md");
    assert_eq!(file_name(&d.c, &Ref::Place(b)), "Books.md");
    assert_eq!(file_name(&d.c, &Ref::Address(a)), "Books.md");
    assert_eq!(file_name(&d.c, &Ref::Note(999)), "Untitled.md");
    crate::i18n::set("fr");
    assert_eq!(file_name(&d.c, &Ref::Note(999)), "Sans titre.md");
    crate::i18n::set("en");
}

// ---- Everything ----

/// The folders as the tree, every note once, each where it is; links between pages that work
/// there; two notes, two boards of one name apart; nothing of the Trash.
#[test]
fn everything_is_saved_as_the_tree_has_it() {
    let d = Desk::new("all");
    crate::ensure_inbox(&d.c, "work").unwrap();
    let studio = d.place("folder", None, "Studio");
    let deep = d.place("folder", Some(studio), "20/27");
    let site = d.place("board", Some(deep), "Website");
    let empty = d.place("board", None, "Empty");
    let photos = d.place("board", Some(studio), "CON");
    let dune = d.note("Dune", None);
    let twin = d.note("dune", None);
    let on = d.note("Contact: form", Some(site));
    let same = d.note("Website", Some(site));
    let (own, ..) = own_note(&d.c, site).unwrap().unwrap();
    // A card on Website that stands for the board Photos; a board only linked to.
    let (card, ..) = own_note(&d.c, photos).unwrap().unwrap();
    d.c.execute("UPDATE notes SET board_id = ?2 WHERE id = ?1", rusqlite::params![card.id, site]).unwrap();
    let to = |r: Ref| json!({ "type": "thing", "attrs": { "to": d.address(r), "name": "before" } });
    let trashed = d.note("Thrown away", None);
    d.write(trashed, json!([p("secret words")]));
    let said = [Ref::Note(twin), Ref::Note(on), Ref::Place(site), Ref::Place(empty), Ref::Note(card.id), Ref::Note(trashed)];
    d.write(dune, json!([{ "type": "paragraph", "content": said.iter().map(|r| to(r.clone())).collect::<Vec<_>>() }]));
    d.write(own.id, json!([p("the board’s own page"), { "type": "paragraph", "content": [to(Ref::Note(dune))] }]));
    d.write(same, json!([{ "type": "paragraph", "content": [to(Ref::Place(site))] }]));
    let old = d.note("Old", Some(site));
    d.c.execute("UPDATE notes SET archived = 1, archived_at = 5 WHERE id = ?1", [old]).unwrap();
    let waits = d.note("Later", None);
    crate::vault::wait(&d.c, waits).unwrap();
    things::trash(&d.c, &[trashed], None, lk()).unwrap();
    let done = d.all();
    let root = PathBuf::from(&done.path);
    assert_eq!(root.file_name().unwrap().to_string_lossy(), format!("Dobo {}", crate::clock::local_date(db::now_ms())));
    assert_eq!(
        names(&root),
        [
            "Work",
            "Work/Archive",
            "Work/Archive/Old.md",
            "Work/Dune.md",
            "Work/Empty",
            "Work/Empty/Empty.md",
            "Work/Inbox",
            "Work/Inbox/Later.md",
            "Work/Studio",
            "Work/Studio/20-27",
            "Work/Studio/20-27/Website",
            "Work/Studio/20-27/Website/Contact - form.md",
            "Work/Studio/20-27/Website/Website (2).md",
            "Work/Studio/20-27/Website/Website.md",
            "Work/Studio/CON_",
            "Work/Studio/CON_/CON_.md",
            "Work/dune (2).md"
        ],
        "an Inbox with nothing in it has no file"
    );
    assert_eq!((done.pages, done.files, done.missing), (9, 0, 0));
    let text = std::fs::read_to_string(root.join("Work/Dune.md")).unwrap();
    let at: Vec<(String, String)> = links(&read(&text)).into_iter().map(|(n, to, _)| (n, decoded(&to))).collect();
    let want = [("dune", "dune (2).md"), ("Contact: form", "Studio/20-27/Website/Contact - form.md"), ("Website", "Studio/20-27/Website/Website.md"), ("Empty", "Empty/Empty.md"), ("CON", "Studio/CON_/CON_.md")];
    assert_eq!(at, want.map(|(a, b)| (a.to_string(), b.to_string())));
    assert!(text.contains("Thrown away") && !text.contains("secret"), "a link to the Trash is its name");
    let up = std::fs::read_to_string(root.join("Work/Studio/20-27/Website/Website.md")).unwrap();
    assert!(up.contains("](../../../Dune.md)"), "{up}");
    let photos = std::fs::read_to_string(root.join("Work/Studio/CON_/CON_.md")).unwrap();
    assert_eq!(photos, "# CON\n\n- **Its card is on:** Website\n");
    assert_eq!(links_hold(&root), 7);
    // Once more: another folder, the first as it was.
    let before = tree(&root);
    assert!(d.all().path.ends_with(" (2)"));
    assert_eq!(tree(&root), before);
}

/// Folders that go round (a damaged or crafted file) and boards nothing leads to: each note is
/// there all the same.
#[test]
fn folders_that_go_round_lose_nothing() {
    let d = Desk::new("round");
    let a = d.place("folder", None, "A");
    let b = d.place("folder", Some(a), "B");
    let c = d.place("board", Some(b), "C");
    d.note("Lost?", Some(c));
    d.note("On nothing", Some(999));
    d.c.execute("UPDATE places SET parent_id = ?2 WHERE id = ?1", [a, b]).unwrap();
    let root = PathBuf::from(d.all().path);
    let all = names(&root);
    assert!(all.iter().any(|n| n.ends_with("C/Lost.md")) && all.contains(&"Work/On nothing.md".to_string()), "{all:?}");
}

/// Boards put away: in the Archive with what left with them, nowhere when in the Trash. One made
/// a note again is that note, its own board's side left out.
#[test]
fn boards_put_away_are_in_the_archive_or_left_out() {
    let d = Desk::new("away");
    let earlier = d.note("Earlier", None);
    for (name, how) in [("Kept", things::ARCHIVE), ("Thrown", things::TRASH), ("Dropped", things::TRASH), ("Only a note", "")] {
        let b = d.place("board", None, name);
        own_note(&d.c, b).unwrap().unwrap();
        d.note(&format!("In {name}"), Some(b));
        if name == "Kept" {
            d.c.execute("UPDATE notes SET board_id = ?2, archived = 1, archived_at = 5 WHERE id = ?1", rusqlite::params![earlier, b]).unwrap();
        }
        let done = if how.is_empty() { crate::vault::unmake_board(&d.c, b, lk()) } else { crate::vault::put_away_place(&d.c, b, how, true, lk()) };
        assert!(done.unwrap().done().is_some());
        if name == "Dropped" {
            assert!(crate::vault::drop_away(&d.c, b, lk()).unwrap().done().is_some());
        }
    }
    let root = PathBuf::from(d.all().path);
    let all: Vec<String> = names(&root).into_iter().filter(|n| n.ends_with(".md")).collect();
    assert_eq!(all, ["Work/Archive/Earlier.md", "Work/Archive/Kept/In Kept.md", "Work/Archive/Kept/Kept.md", "Work/In Only a note.md", "Work/Only a note.md"]);
}

// ---- What is there already ----

/// A folder with files in it: none is touched, whatever their names, and whatever stops the export.
#[test]
fn nothing_that_is_there_is_written_over_or_deleted() {
    let d = Desk::new("there");
    let n = d.note("Dune", None);
    let pic = d.kept(1, ".jpg", &[7; 3000]);
    d.write(n, json!([p("spice"), { "type": "picture", "attrs": { "pic": pic } }]));
    d.place("board", None, "Books");
    let to = d.to();
    let today = format!("Dobo {}", crate::clock::local_date(db::now_ms()));
    for (name, bytes) in [("Dune.md", "mine"), ("Dune (files)/Dune.jpg", "mine too"), (".Dune (3).md.part", "odd")] {
        std::fs::create_dir_all(to.join(name).parent().unwrap()).unwrap();
        std::fs::write(to.join(name), bytes).unwrap();
    }
    std::fs::create_dir_all(to.join(&today).join("Work")).unwrap();
    std::fs::write(to.join(&today).join("Work/Dune.md"), "an older one").unwrap();
    std::fs::write(to.join(format!("{today} (2)")), "a file of that name").unwrap();
    let before = tree(&to);
    let kept = |what: &str| {
        let after = tree(&to);
        for (name, bytes) in &before {
            assert_eq!(after.get(name), Some(bytes), "{what}: {name}");
        }
        after.len()
    };
    // A full disk, wherever it fills up: nothing is left of it.
    for room in [0, 1, 50, 2_999, 3_000, 3_001, 3_050] {
        let full = || Out::tried(Some(room), None);
        let one = page_with(&d.notes(), &d.data(), &Ref::Note(n), &to.join("Dune.md"), full()).unwrap();
        assert!(matches!(one, Answer::No { why: "full", .. }), "{room}: {one:?}");
        assert_eq!(kept("full, one page"), before.len(), "{room}");
        let every = all_with(&d.notes(), &d.data(), &to, full()).unwrap();
        assert!(matches!(every, Answer::No { why: "full", .. }), "{room}: {every:?}");
        assert_eq!(kept("full, everything"), before.len(), "{room}");
    }
    // Whole: beside what is there.
    let (one, text) = d.page(Ref::Note(n), "Dune.md");
    assert!(one.path.ends_with("Dune (2).md"), "{}", one.path);
    assert!(text.contains("](Dune%20%28files%29%20%282%29/Dune.jpg)"), "{text}");
    let (again, _) = d.page(Ref::Note(n), "Dune.md");
    assert!(again.path.ends_with("Dune (4).md"), "its part’s name was taken: {}", again.path);
    assert!(d.all().path.ends_with(" (3)"));
    kept("whole");
    // A file someone puts in the folder being made stays, with the folder, when it stops.
    let mine = to.join(format!(".{today} (4).part")).join("mine.txt");
    let mut first = true;
    let theirs = mine.clone();
    let before_each = move || {
        if theirs.parent().unwrap().is_dir() && std::mem::take(&mut first) {
            std::fs::write(&theirs, "just saved here").unwrap();
        }
    };
    let out = Out::tried(Some(100), Some(Box::new(before_each)));
    assert!(all_with(&d.notes(), &d.data(), &to, out).unwrap().done().is_none());
    assert_eq!(std::fs::read_to_string(&mine).unwrap(), "just saved here");
    kept("someone else’s");
    // Nowhere to write: said.
    let nowhere = all(&d.notes(), &d.data(), &to.join("not there")).unwrap();
    assert!(matches!(nowhere, Answer::No { why: "not-writable", .. }));
    assert!(!to.join("not there").exists());
}

/// The name it was to have is taken while it is written: the next one, never over it.
#[test]
fn a_name_taken_meanwhile_is_left_alone() {
    let d = Desk::new("meanwhile");
    let n = d.note("Dune", None);
    let file = d.to().join("Dune.md");
    let theirs = file.clone();
    let out = Out::tried(None, Some(Box::new(move || std::fs::write(&theirs, "theirs").unwrap())));
    let done = page_with(&d.notes(), &d.data(), &Ref::Note(n), &file, out).unwrap();
    assert!(done.done().unwrap().path.ends_with("Dune (2).md"));
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "theirs");
    assert_eq!(names(&d.to()), ["Dune (2).md", "Dune.md"]);
}

/// The notes are let go before a word is written: the app writes, and its log goes back into the
/// file, all through an export.
#[test]
fn the_notes_are_never_held_while_it_is_written() {
    for classic in [false, true] {
        let d = Desk::new("held");
        if classic {
            d.c.execute_batch("PRAGMA journal_mode = DELETE").unwrap();
        }
        let n = d.note("Dune", None);
        d.write(n, json!([p("spice")]));
        let app = db::open(&d.notes()).unwrap();
        if classic {
            app.execute_batch("PRAGMA journal_mode = DELETE").unwrap();
        }
        app.busy_timeout(std::time::Duration::ZERO).unwrap();
        let times = std::rc::Rc::new(std::cell::Cell::new(0));
        let counted = times.clone();
        let app_writes = move || {
            app.execute("UPDATE notes SET title = title || '!'", []).unwrap();
            let busy: i64 = app.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |r| r.get(0)).unwrap();
            assert_eq!(busy, 0, "no reader is left");
            counted.set(counted.get() + 1);
        };
        let out = Out::tried(None, Some(Box::new(app_writes)));
        assert!(all_with(&d.notes(), &d.data(), &d.to(), out).unwrap().done().is_some());
        assert!(times.get() > 2);
        let root = std::fs::read_dir(d.to()).unwrap().flatten().next().unwrap().path();
        assert_eq!(std::fs::read_to_string(root.join("Work/Dune.md")).unwrap(), "# Dune\n\nspice\n", "as they were when it began");
    }
}

// ---- Pictures and files ----

/// Each picture and file once, under its own name, beside; one that isn't here is said in its
/// place and counted; a path in the notes is never followed.
#[test]
fn pictures_and_files_go_beside_and_those_missing_are_said() {
    let d = Desk::new("files");
    let n = d.note("Trip", None);
    let m = d.note("Other", None);
    let pdf = d.kept(1, ".pdf", b"pdf");
    let raw = d.kept(2, "", b"raw");
    let gone = format!("{:064x}.png", 3);
    let outside = d.dir.join("outside.jpg");
    std::fs::write(&outside, b"not Dobo's").unwrap();
    std::fs::write(d.data().join("pictures/5-1.jpg"), b"own").unwrap();
    for path in [d.data().join("pictures/5-1.jpg").to_string_lossy().to_string(), outside.to_string_lossy().into(), r"\\share.example\x\y.jpg".into()] {
        d.c.execute("INSERT INTO pictures (note_id, path, created_at) VALUES (?1, ?2, 1)", rusqlite::params![n, path]).unwrap();
    }
    d.write(
        n,
        json!([
            { "type": "file", "attrs": { "file": pdf, "name": "Tickets: final.PDF" } },
            { "type": "file", "attrs": { "file": raw, "name": "..\\..\\start.bat" } },
            { "type": "picture", "attrs": { "pic": gone, "alt": "Sunset" } },
            { "type": "file", "attrs": { "path": "\\\\share.example\\x\\plan.txt", "name": "plan.txt" } }
        ]),
    );
    d.write(m, json!([{ "type": "file", "attrs": { "file": pdf, "name": "Tickets: final.PDF" } }]));
    let done = d.all();
    let root = PathBuf::from(&done.path);
    let files: Vec<String> = names(&root).into_iter().filter(|n| n.starts_with("Pictures and files/")).collect();
    assert_eq!(files, ["Pictures and files/Tickets - final.PDF", "Pictures and files/Trip.jpg", "Pictures and files/start.bat"]);
    assert_eq!((done.files, done.missing), (3, 3));
    let text = std::fs::read_to_string(root.join("Work/Trip.md")).unwrap();
    assert!(text.contains("*“Sunset” wasn’t found when this was saved.*") && text.contains("*A picture wasn’t found when this was saved.*"), "{text}");
    assert!(text.contains("plan.txt (\\\\\\\\share.example\\\\x\\\\plan.txt)") && !text.contains("](file:"), "another computer’s file is said, never a link: {text}");
    assert_eq!(std::fs::read(root.join("Pictures and files/Trip.jpg")).unwrap(), b"own");
    assert_eq!(links_hold(&root), 4);
}

// ---- Details and lists ----

/// Books as the sketches have them: Dune and two others, with their details.
fn books(d: &Desk) -> (i64, Vec<i64>) {
    let id = |n: u64| format!("{n:032x}");
    let board = d.place("board", None, "Books");
    let (k, author, state, rating, price, read, done, series, why, total) = (id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8), id(9), id(10));
    d.c.execute("INSERT INTO kinds (id, name, symbol, place_id) VALUES (?1, 'Book', 'book', ?2)", rusqlite::params![k, board]).unwrap();
    let choices = r#"{"choices":[{"id":"a1","name":"To read"},{"id":"a2","name":"Read, twice"}]}"#;
    for (i, (f, name, typ, options, quiet)) in [
        (&author, "Author", "text", "{}", 0),
        (&state, "Status", "choice", choices, 0),
        (&rating, "Rating", "number", "{}", 0),
        (&price, "Price", "number", r#"{"unit":" €","decimals":2}"#, 0),
        (&read, "Finished", "date", "{}", 0),
        (&done, "Lent", "tick", "{}", 1),
        (&series, "Series", "link", r#"{"to":null,"back":null,"many":true}"#, 0),
        (&why, "Site", "web", "{}", 0),
        (&total, "Total", "calc", r#"{"calc":{"n":1},"gives":"number","unit":" €"}"#, 0),
    ]
    .into_iter()
    .enumerate()
    {
        d.c.execute("INSERT INTO fields (id, kind, name, type, options, sort, quiet) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)", rusqlite::params![f, k, name, typ, options, i as f64, quiet]).unwrap();
    }
    let mut all = vec![];
    for (title, who, st, stars) in [("Dune", "Frank Herbert", "a2", 5.0), ("Piranesi", "Susanna Clarke", "a1", 4.0), ("Kitchen", "Yoshimoto, Banana", "a2", 4.0)] {
        let n = d.note(title, Some(board));
        let a = d.address(Ref::Note(n));
        crate::pages::ensure(&d.c, &a).unwrap();
        d.c.execute("UPDATE pages SET kind = ?2, details = 3 WHERE address = ?1", [&a, &k]).unwrap();
        d.c.execute("INSERT INTO details (address, field, text) VALUES (?1, ?2, ?3), (?1, ?4, ?5)", [&a, &author, who, &state, st]).unwrap();
        d.c.execute("INSERT INTO details (address, field, num) VALUES (?1, ?2, ?3)", rusqlite::params![a, rating, stars]).unwrap();
        all.push(n);
    }
    let dune = d.address(Ref::Note(all[0]));
    d.c.execute("INSERT INTO details (address, field, num, text) VALUES (?1, ?2, 12.5, NULL), (?1, ?3, NULL, '2026-11-22'), (?1, ?4, 1, NULL), (?1, ?5, NULL, 'https://dune.example')", [&dune, &price, &read, &done, &why]).unwrap();
    d.c.execute("INSERT INTO detail_links (field, src, dst) VALUES (?1, ?2, ?3)", [&series, &dune, &d.address(Ref::Note(all[2]))]).unwrap();
    d.c.execute("INSERT INTO results (address, field, num) VALUES (?1, ?2, 1234.5)", [&dune, &total]).unwrap();
    (board, all)
}

#[test]
fn details_are_at_the_top_in_both_languages() {
    let d = Desk::new("details");
    let (_, all) = books(&d);
    let root = PathBuf::from(d.all().path);
    let text = std::fs::read_to_string(root.join("Work/Books/Dune.md")).unwrap();
    assert_eq!(
        text,
        "# Dune

**Book**

- **Author:** Frank Herbert
- **Status:** Read, twice
- **Rating:** 5
- **Price:** 12.50 €
- **Finished:** 2026-11-22
- **Lent:** Yes
- **Series:** [Kitchen](Kitchen.md)
- **Site:** <https://dune.example>
- **Total:** 1234.5 €
"
    );
    links_hold(&root);
    crate::i18n::set("fr");
    let (_, text) = d.page(Ref::Note(all[0]), "Dune.md");
    let root = d.all().path;
    crate::i18n::set("en");
    assert!(text.contains("- **Author\u{a0}:** Frank Herbert") && text.contains("12,50 €") && text.contains("\u{a0}:** Oui"), "{text}");
    assert!(text.contains("\u{a0}:** Kitchen\n"), "one page alone: a link is its name");
    assert!(names(&PathBuf::from(root)).contains(&"Travail/Books/Dune.md".to_string()));
    // What it was: with the kind taken out, a plain note.
    d.c.execute("UPDATE kinds SET gone_at = 5", []).unwrap();
    assert_eq!(d.page(Ref::Note(all[0]), "Plain.md").1, "# Dune\n");
}

/// A list is a CSV beside its page: what it shows, in its order, filtered as it is.
#[test]
fn lists_are_csv_files_beside_their_page() {
    let d = Desk::new("lists");
    let (board, all) = books(&d);
    let id = |n: u64| format!("{n:032x}");
    let (own, ..) = own_note(&d.c, board).unwrap().unwrap();
    d.item(all[1], "task", "Buy", None);
    let boards = json!({ "type": "list", "attrs": { "id": "l3", "of": { "board": d.address(Ref::Place(board)) }, "name": "Where it stands" } });
    let list = |more: Value| {
        let mut a = json!({ "id": "l", "of": { "kind": id(1) } });
        a.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        json!({ "type": "list", "attrs": a })
    };
    d.write(
        own.id,
        json!([
            list(json!({})),
            list(json!({ "name": "Best: first", "sort": [{ "by": id(4), "down": true }], "columns": [{ "col": id(4) }, { "col": id(2) }, { "col": "where" }], "where": [{ "col": id(3), "is": "is", "to": "a2" }] })),
            boards,
            list(json!({ "name": "Odd", "columns": [{ "col": "name" }], "where": [{ "col": id(2), "is": "sounds like", "to": "x" }, { "col": id(5), "is": "filled" }] })),
            { "type": "list", "attrs": { "id": "x", "of": { "kind": id(77) }, "name": "Gone" } }
        ]),
    );
    let root = PathBuf::from(d.all().path);
    let read_csv = |n: &str| String::from_utf8(std::fs::read(root.join("Work/Books").join(n)).unwrap()).unwrap();
    assert_eq!(
        read_csv("Books.csv"),
        "\u{feff}Name,Author,Status,Rating,Price,Finished,Series,Site,Total\r\n\
         Dune,Frank Herbert,\"Read, twice\",5,12.50,2026-11-22,Kitchen,https://dune.example,1234.5\r\n\
         Piranesi,Susanna Clarke,To read,4,,,,,\r\n\
         Kitchen,\"Yoshimoto, Banana\",\"Read, twice\",4,,,,,\r\n"
    );
    assert_eq!(read_csv("Best - first.csv"), "\u{feff}Name,Rating,Author,Where\r\nDune,5,Frank Herbert,Work › Books\r\nKitchen,4,\"Yoshimoto, Banana\",Work › Books\r\n");
    assert_eq!(read_csv("Where it stands.csv"), "\u{feff}Note,Progress,Next time,Status\r\nDune,,,\r\nPiranesi,0 of 1,,Not started\r\nKitchen,,,\r\n", "never the board’s own note");
    assert_eq!(read_csv("Odd.csv"), "\u{feff}Name\r\nDune\r\n", "a filter it doesn’t know leaves the rows in");
    let text = std::fs::read_to_string(root.join("Work/Books/Books.md")).unwrap();
    assert!(text.contains("[Best: first](Best%20-%20first.csv)") && text.ends_with("\nGone\n"), "{text}");
    links_hold(&root);
}

// ---- What can't be ----

#[test]
fn what_has_no_page_is_refused_and_what_cant_be_read_is_said() {
    let d = Desk::new("refused");
    crate::ensure_inbox(&d.c, "work").unwrap();
    let inbox = db::inbox_of(&d.c, "work").unwrap().unwrap();
    let folder = d.place("folder", None, "Studio");
    let board = d.place("board", None, "Books");
    d.note("On it", Some(board));
    for (of, why) in [(Ref::Note(inbox), "inbox"), (Ref::Place(folder), "folder"), (Ref::Note(999), "gone"), (Ref::Place(999), "gone"), (Ref::Address("0".repeat(32)), "gone")] {
        let said = page(&d.notes(), &d.data(), &of, &d.to().join("x.md")).unwrap();
        assert!(matches!(said, Answer::No { why: w, .. } if w == why), "{of:?}: {said:?}");
    }
    assert!(names(&d.to()).is_empty());
    assert_eq!(d.page(Ref::Place(board), "Books").1, "# Books\n\n- On it\n", "a board with nothing written: its notes");
    assert!(d.to().join("Books.md").is_file(), "its end is given to it");
    // Writing that can't be read: said in its place, counted, the rest there.
    let n = d.note("Broken", None);
    d.item(n, "task", "still here", None);
    d.write(n, json!([p("words")]));
    d.c.execute("UPDATE pages SET doc = '{\"type\": broken'", []).unwrap();
    let (done, text) = d.page(Ref::Note(n), "Broken.md");
    assert_eq!((done.missing, text.as_str()), (1, "# Broken\n\n- [ ] still here\n\n*The writing of this page couldn’t be read.*\n"));
    // A table that can't be read: an error, never an export without it.
    d.c.execute_batch("DROP TABLE things; CREATE TABLE things (address TEXT);").unwrap();
    assert!(all(&d.notes(), &d.data(), &d.to()).is_err());
}

/// A newer Dobo's pieces: their words, and that there was more.
#[test]
fn what_a_newer_dobo_made_keeps_its_words() {
    let d = Desk::new("newer");
    let n = d.note("New", None);
    d.write(n, json!([{ "type": "columns", "content": [p("left"), p("right")] }, { "type": "paragraph", "content": [{ "type": "sparkle", "text": "shiny" }, t(" words", &[])] }]));
    let (_, text) = d.page(Ref::Note(n), "New.md");
    assert_eq!(text, "# New\n\nleft\n\nright\n\n*A newer Dobo made something here that this one can’t save.*\n\nshiny words\n");
}

/// 1,000 pages that link to each other, some names a hundred times over, folders deep in folders.
#[test]
fn a_thousand_pages() {
    let d = Desk::new("thousand");
    let tx = d.c.unchecked_transaction().unwrap();
    let mut up = None;
    for k in 0..12 {
        up = Some(d.place("folder", up, &format!("{k} a folder with quite a long name of its own")));
    }
    let deep = d.place("board", up, "Deep down");
    let notes: Vec<i64> = (0..1_000).map(|i| d.note(&format!("Page {}", i % 10), (i % 3 == 0).then_some(deep))).collect();
    let addresses: Vec<String> = notes.iter().map(|n| d.address(Ref::Note(*n))).collect();
    for (i, n) in notes.iter().enumerate() {
        let to = |k: usize| json!({ "type": "thing", "attrs": { "to": addresses[(i * 7 + k) % 1_000], "name": "x" } });
        d.write(*n, json!([p(&format!("number {i}")), { "type": "paragraph", "content": [to(1), to(2), to(3)] }]));
    }
    tx.commit().unwrap();
    let t = std::time::Instant::now();
    let done = d.all();
    eprintln!("1,000 pages saved in {:?}", t.elapsed());
    assert_eq!((done.pages, done.missing), (1_000, 0));
    let root = PathBuf::from(done.path);
    let files = tree(&root);
    let said: std::collections::HashSet<String> =
        files.values().flatten().map(|b| words(&read(std::str::from_utf8(b).unwrap())).split("number ").nth(1).unwrap().split(' ').next().unwrap().to_string()).collect();
    assert_eq!(said.len(), 1_000, "each page once");
    assert_eq!(links_hold(&root), 3_000);
}

/// Audit 1, N4 and N15: an export says what the page shows of a value kept from before its type
/// changed; a yes is a yes, a number has its decimals as shown, and no text is a formula to a
/// spreadsheet.
#[test]
fn an_export_says_what_the_page_shows() {
    let d = Desk::new("shows");
    let n = d.note("=2+2", None);
    let a = d.address(Ref::Note(n));
    crate::pages::ensure(&d.c, &a).unwrap();
    let hex = |n: u64| format!("{n:032x}");
    let kept = r#"{"choices":[{"id":"0000000a","name":"Late"}],"unit":" €"}"#;
    d.c.execute("INSERT INTO kinds (id, name) VALUES (?1, 'Book')", [hex(1)]).unwrap();
    let field = |i: u64, name: &str, typ: &str, options: &str, num: Option<f64>, text: Option<&str>| {
        d.c.execute("INSERT INTO fields (id, kind, name, type, options, sort) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", rusqlite::params![hex(i), hex(1), name, typ, options, i as i64]).unwrap();
        let table = if typ == "calc" { "results" } else { "details" };
        d.c.execute(&format!("INSERT INTO {table} (address, field, num, text) VALUES (?1, ?2, ?3, ?4)"), rusqlite::params![a, hex(i), num, text]).unwrap();
    };
    field(11, "State", "text", kept, None, Some("0000000a"));
    field(12, "Hours", "text", "{}", Some(32.5), None);
    field(13, "Price", "number", kept, None, Some("about 300"));
    field(14, "Day", "date", "{}", Some(32.0), None);
    field(15, "Done", "calc", r#"{"gives":"tick"}"#, Some(1.0), None);
    field(16, "Cost", "number", r#"{"decimals":2,"unit":" €"}"#, Some(1.005), None);
    field(17, "Chairs", "text", "{}", None, Some("-5 chairs"));
    field(18, "Plus", "text", "{}", None, Some("+33 1 23"));
    field(19, "Less", "number", "{}", Some(-5.0), None);
    field(20, "Minus", "text", "{}", None, Some("-5"));
    field(21, "At", "text", "{}", None, Some("@SUM(A1), now"));
    d.c.execute("UPDATE pages SET kind = ?2, details = 10 WHERE address = ?1", [&a, &hex(1)]).unwrap();
    let list = |attrs: Value| lists::csv(&World::read(&d.notes()).unwrap(), &attrs, NOW).unwrap();
    let all = list(json!({ "of": { "kind": hex(1) } }));
    let rows: Vec<&str> = all.trim_start_matches('\u{feff}').lines().collect();
    assert_eq!(rows[0], "Name,State,Hours,Price,Day,Done,Cost,Chairs,Plus,Less,Minus,At");
    assert_eq!(rows[1], "'=2+2,Late,32.5,,,Yes,1.01,'-5 chairs,+33 1 23,-5,-5,\"'@SUM(A1), now\"");
    for (col, is) in [(13, "empty"), (14, "empty"), (11, "filled"), (12, "filled")] {
        let kept = list(json!({ "of": { "kind": hex(1) }, "where": [{ "col": hex(col), "is": is }], "columns": [] }));
        assert_eq!(kept.lines().count(), 2, "{col} {is}");
    }
    assert_eq!(list(json!({ "of": { "kind": hex(1) }, "where": [{ "col": hex(11), "is": "is", "to": "Late" }], "columns": [] })).lines().count(), 2);
    d.all();
    let file = tree(&d.to()).into_iter().find_map(|(n, b)| n.contains("2+2").then_some(b)).flatten().unwrap();
    let text = String::from_utf8(file).unwrap();
    assert!(text.contains("**State:** Late") && text.contains("**Hours:** 32.5") && text.contains("1.01 €") && text.contains("**Done:** Yes"), "{text}");
    assert!(!text.contains("Price") && !text.contains("**Day"), "{text}");
}

/// A ' goes before what a spreadsheet would take for a formula, and before nothing else.
#[test]
fn a_csv_keeps_formulas_as_words_and_phone_numbers_as_they_are() {
    let d = Desk::new("csv-plain");
    let n = d.note("Row", None);
    let a = d.address(Ref::Note(n));
    crate::pages::ensure(&d.c, &a).unwrap();
    let hex = |n: u64| format!("{n:032x}");
    d.c.execute("INSERT INTO kinds (id, name) VALUES (?1, 'Book')", [hex(1)]).unwrap();
    d.c.execute("INSERT INTO fields (id, kind, name, type) VALUES (?1, ?2, 'Says', 'text')", [hex(2), hex(1)]).unwrap();
    d.c.execute("UPDATE pages SET kind = ?2, details = 1 WHERE address = ?1", [&a, &hex(1)]).unwrap();
    let words = ["=1+1", " =1+1", "\u{a0}=1+1", "@sookera", "\tx", "\rx", "- milk\n- eggs", "+SUM(A1)", "-5 chairs", "-2+cmd|' /C calc'!A0", "+é", "-inf"];
    let left = ["+33 1 23 45 67 89", "+33123456789", "-5%", "-12 €", "-32,5", "-32.5", "-21/12/2026", "- 5", "-1e5", "—", "a=b", "5-a", "'x"];
    for (says, marked) in words.iter().map(|w| (w, true)).chain(left.iter().map(|w| (w, false))) {
        d.c.execute("INSERT OR REPLACE INTO details (address, field, text) VALUES (?1, ?2, ?3)", [a.as_str(), &hex(2), says]).unwrap();
        let out = lists::csv(&World::read(&d.notes()).unwrap(), &json!({ "of": { "kind": hex(1) }, "columns": [{ "col": hex(2) }] }), NOW).unwrap();
        let cell = out.split_once("\r\nRow,").unwrap().1.trim_end_matches("\r\n").trim_matches('"');
        assert_eq!(cell, if marked { format!("'{says}") } else { says.to_string() });
    }
}

/// What a list shows, held to the same cases as the page (src/lib/list.cases.json; listCases.test.ts): the
/// same lines, in the same order.
#[test]
fn a_csv_has_the_lines_its_list_shows_in_their_order() {
    let world: Value = serde_json::from_str(include_str!("../../../src/lib/list.cases.json")).unwrap();
    let (s, all) = (|v: &Value| v.as_str().unwrap().to_string(), |v: &Value| v.as_array().unwrap().clone());
    let ms = |at: &str| crate::clock::from_stamp(&format!("{}00", at.replace('T', "_").replace(':', ""))).unwrap();
    let now = ms(&s(&world["now"]));
    let d = Desk::new("list-cases");
    let kind = "b".repeat(32);
    d.c.execute("INSERT INTO kinds (id, name) VALUES (?1, 'Tome')", [&kind]).unwrap();
    let (mut ids, mut named) = (std::collections::HashMap::new(), std::collections::HashMap::new());
    for (i, f) in all(&world["fields"]).iter().enumerate() {
        let id = format!("{:032x}", i + 1);
        let gone = f.get("gone").map(|_| 5i64);
        d.c.execute("INSERT INTO fields (id, kind, name, type, options, sort, gone_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)", rusqlite::params![id, kind, s(&f["name"]), s(&f["type"]), f["options"].to_string(), i as f64, gone]).unwrap();
        ids.insert(s(&f["key"]), id);
    }
    let mut boards = std::collections::HashMap::new();
    for b in all(&world["boards"]).iter().map(s) {
        let p = d.place("board", None, &b);
        named.insert(format!("@{b}"), d.address(Ref::Place(p)));
        boards.insert(b, p);
    }
    let notes: Vec<(Value, i64, String)> = all(&world["notes"])
        .into_iter()
        .map(|n| {
            let at = s(&n["at"]);
            let (space, inbox) = at.split_once('-').map_or((at.as_str(), false), |(s, _)| (s, true));
            let space = if boards.contains_key(&at) { "work" } else { space };
            let id = create_note(&d.c, &s(&n["title"]), space, "soft", "Butter").unwrap().id;
            let a = d.address(Ref::Note(id));
            d.c.execute("UPDATE notes SET board_id = ?2, sort = ?3, archived = ?4, archived_at = ?5 WHERE id = ?1", rusqlite::params![id, boards.get(&at), n["sort"].as_f64(), n.get("archived").is_some(), n.get("archived").map(|x| now + x.as_i64().unwrap())]).unwrap();
            d.c.execute("UPDATE things SET waiting = ?2 WHERE address = ?1", rusqlite::params![a, inbox]).unwrap();
            crate::pages::ensure(&d.c, &a).unwrap();
            d.c.execute("UPDATE pages SET kind = ?2, details = 1 WHERE address = ?1", [&a, &kind]).unwrap();
            named.insert(format!("@{}", s(&n["title"])), a.clone());
            (n, id, a)
        })
        .collect();
    for (n, id, a) in &notes {
        for (key, v) in n["cells"].as_object().unwrap() {
            let f = &ids[key];
            for (i, x) in v.as_array().into_iter().flatten().enumerate() {
                d.c.execute("INSERT INTO detail_links (field, src, dst, sort) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![f, a, named[&s(x)], i as f64]).unwrap();
            }
            if !v.is_array() {
                d.c.execute("INSERT INTO details (address, field, num, text) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![a, f, v.as_f64(), v.as_str()]).unwrap();
            }
        }
        for t in all(&n["tasks"]) {
            let i = d.item(*id, "task", "It", None);
            let done = t.get("done").map(|_| now - 1000);
            d.c.execute("UPDATE items SET due_at = ?2, done_at = ?3 WHERE id = ?1", rusqlite::params![i, t.get("due").map(|x| ms(&s(x))), done]).unwrap();
        }
    }
    for b in all(&world["gone"]).iter().map(s) {
        assert!(matches!(crate::vault::put_away_place(&d.c, boards[&b], "trash", true, lk()).unwrap(), Answer::Yes { .. }));
    }
    let w = World::read(&d.notes()).unwrap();
    let col = |k: &Value| json!(ids.get(k.as_str().unwrap()).cloned().unwrap_or_else(|| s(k).trim_end_matches('_').to_string()));
    let to = |v: &Value| match v.as_str() {
        Some(x) if x.starts_with('#') => all(&world["fields"][1]["options"]["choices"]).iter().find(|c| c["name"] == x[1..]).unwrap()["id"].clone(),
        Some(x) => json!(named.get(x).map_or(x, |a| a.as_str())),
        None => v.clone(),
    };
    let mut bad = vec![];
    for c in all(&world["cases"]) {
        let mut l = c["list"].clone();
        l["of"] = if let Some(b) = c.get("board") { json!({ "board": named[&format!("@{}", s(b))] }) } else { json!({ "kind": kind }) };
        l["columns"] = json!([]);
        for x in l.get_mut("sort").and_then(|x| x.as_array_mut()).into_iter().flatten() {
            x["by"] = col(&x["by"]);
        }
        for x in l.get_mut("where").and_then(|x| x.as_array_mut()).into_iter().flatten() {
            x["col"] = col(&x["col"]);
            if let Some(v) = x.get("to").map(to) {
                x["to"] = v;
            }
        }
        let out = lists::csv(&w, &l, now).unwrap();
        let is: Vec<&str> = out.lines().skip(1).collect();
        if json!(is) != c["shows"] {
            bad.push(format!("{}: {is:?}, not {}", s(&c["why"]), c["shows"]));
        }
    }
    assert!(bad.is_empty(), "{} of them: {bad:#?}", bad.len());
}

/// Names go in the order the page has them in (numbers as numbers, accents and capitals aside).
#[test]
fn names_are_in_the_order_of_the_page() {
    let world: Value = serde_json::from_str(include_str!("../../../src/lib/list.cases.json")).unwrap();
    let all: Vec<&str> = world["order"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
    for two in all.windows(2) {
        let want = if two[1].starts_with('=') { std::cmp::Ordering::Equal } else { std::cmp::Ordering::Less };
        let [a, b] = [two[0], two[1]].map(|x| x.strip_prefix('=').unwrap_or(x));
        assert_eq!(lists::in_order(a, b), want, "{a:?} {b:?}");
        assert_eq!(lists::in_order(b, a), want.reverse(), "{b:?} {a:?}");
    }
}

/// The columns are those the list shows, under the heads it shows.
#[test]
fn a_csv_has_the_columns_and_heads_of_its_list() {
    let d = Desk::new("list-heads");
    let (board, _) = books(&d);
    let board = d.address(Ref::Place(board));
    let w = World::read(&d.notes()).unwrap();
    let head = |attrs: Value| lists::csv(&w, &attrs, NOW).unwrap().trim_start_matches('\u{feff}').lines().next().unwrap().to_string();
    let (kind, board) = (json!({ "kind": format!("{:032x}", 1) }), json!({ "board": board }));
    assert_eq!(head(json!({ "of": kind })), "Name,Author,Status,Rating,Price,Finished,Series,Site,Total");
    assert_eq!(head(json!({ "of": kind, "columns": [{ "col": "where" }, { "col": "name" }, { "col": "next" }] })), "Name,Where,Next time");
    assert_eq!(head(json!({ "of": board })), "Note,Progress,Next time,Status");
}
