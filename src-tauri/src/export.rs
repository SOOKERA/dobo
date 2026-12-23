// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! "Save as Markdown…": one page, or everything. Written only where the person chose, everything
//! into a new folder of its own there; a file or folder that is there is never written over nor
//! deleted (out.rs).
//!
//! - **The notes are read once, then let go** (world.rs): a slow drive never holds them.
//! - **Whole, or not at all:** it is written under a name that says it isn't finished, and gets its
//!   own once all of it is there; should it stop half way (a full disk), what was written is taken
//!   back. A picture or a file that isn't here now (its drive unplugged) is said in its place, and
//!   counted (`Exported::missing`).
//! - **Everything:** a folder for Work and one for Personal, in them the folders and boards as the
//!   tree has them, the notes of each main board beside them, "Inbox" (the notes that wait there)
//!   and "Archive". A board's own page is in its folder, under its name. Pictures and files are in
//!   one folder of their own, each list a CSV beside its page. What is in the Trash stays in Dobo.
//! - **Each note:** its name, what it is and its details, its tasks and ideas, its pictures, its
//!   writing (markdown.rs). Links between pages go from file to file.

mod lists;
mod markdown;
mod names;
mod out;
#[cfg(test)]
mod tests;
mod words;
mod world;

use crate::db::{Item, Result};
use crate::kinds::Cell;
use crate::vault::{Answer, Ref};
use markdown::{Around, Chunks, Is, label};
use out::{Out, Stop};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use world::{Away, World, inbox_name, space_name};

/// What was saved.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Exported {
    /// The file, or the folder made.
    pub path: String,
    pub pages: usize,
    /// Pictures and files beside them.
    pub files: usize,
    /// Those that aren't here now (their drive unplugged).
    pub missing: usize,
}

/// The name offered for a page's file ("Dune.md"), one Windows takes.
pub fn file_name(conn: &Connection, of: &Ref) -> String {
    let one = |sql: &str, id: &dyn rusqlite::ToSql| conn.query_row(sql, [id], |r| r.get::<_, String>(0)).ok();
    let name = match of {
        Ref::Note(id) => one("SELECT title FROM notes WHERE id = ?1", id),
        Ref::Place(id) => one("SELECT name FROM places WHERE id = ?1", id),
        Ref::Address(a) => one("SELECT COALESCE(n.title, p.name) FROM things t LEFT JOIN notes n ON n.id = t.note_id LEFT JOIN places p ON p.id = t.place_id WHERE t.address = ?1", a),
    };
    format!("{}.md", stem(&name.unwrap_or_default(), NAME_ROOM))
}

/// The longest name of a file or a folder (UTF-16 units; Windows takes 255), and the longest path
/// aimed at: past it some programs can't open the file (names get shorter, to a limit).
const NAME_ROOM: usize = 80;
const PATH_ROOM: usize = 240;

/// A note's or a board's name as a file's, never empty.
fn stem(title: &str, room: usize) -> String {
    let s = names::safe(title, room);
    if s.is_empty() { tr!("Untitled", "Sans titre") } else { s }
}

/// "2026-12-21 09:00" (the PC's time).
fn when(ms: i64) -> String {
    format!("{} {}", crate::clock::local_date(ms), crate::clock::local_hhmm(ms))
}

/// One page saved as `to` (`files`: where the pictures and files are: filesplace.rs), read from
/// `notes` (the notes file). One of that name is there already: "Dune (2).md". Its pictures and
/// files go in a folder beside it; a link to another page is that page's name.
pub fn page(notes: &Path, files: &Path, of: &Ref, to: &Path) -> Result<Answer<Exported>> {
    page_with(notes, files, of, to, Out::default())
}

fn page_with(notes: &Path, files: &Path, of: &Ref, to: &Path, out: Out) -> Result<Answer<Exported>> {
    let w = World::read(notes)?;
    let (note, place) = match of {
        Ref::Note(n) => (Some(*n), None),
        Ref::Place(p) => (None, Some(*p)),
        Ref::Address(a) => w.by_address.get(a).map_or((None, None), |t| (t.note_id, t.place_id)),
    };
    let note = note.filter(|n| w.note(*n).is_some()).or_else(|| w.note_of_board(place?));
    if note.is_some_and(|n| w.inboxes.contains(&n)) {
        return Ok(Answer::no("inbox"));
    }
    if note.is_none() {
        match place.and_then(|p| w.places.get(&p)) {
            None => return Ok(Answer::no("gone")),
            Some(p) if p.kind == "folder" => return Ok(Answer::no("folder")),
            _ => {}
        }
    }
    let (Some(dir), Some(name)) = (to.parent(), to.file_name()) else { return Ok(Answer::no("not-writable")) };
    let name = name.to_string_lossy();
    let (first, end) = split(&name);
    let end = if end.is_empty() { ".md".to_string() } else { end.to_string() };
    let mut s = Saving::new(&w, files, out, Tree::new(dir.to_path_buf()), tr!("{} (files)", "{} (fichiers)", first));
    s.alone = true;
    let done = (|| -> std::result::Result<PathBuf, Stop> {
        s.enough_room(dir, note.into_iter().collect())?;
        let text = match note {
            Some(n) => s.note(n)?,
            None => s.board(place.unwrap_or_default()),
        };
        s.finish(dir, first, &end, |out, part| out.file(part, text.as_bytes()))
    })();
    Ok(s.answer(done, 1))
}

/// Everything, in a new folder inside `to` ("Dobo 2026-12-21"), read the same way.
pub fn all(notes: &Path, files: &Path, to: &Path) -> Result<Answer<Exported>> {
    all_with(notes, files, to, Out::default())
}

fn all_with(notes: &Path, files: &Path, to: &Path, out: Out) -> Result<Answer<Exported>> {
    let w = World::read(notes)?;
    let name = format!("Dobo {}", crate::clock::local_date(crate::db::now_ms()));
    let mut s = Saving::new(&w, files, out, Tree::new(to.join(&name)), tr!("Pictures and files", "Images et fichiers"));
    s.place_everything();
    let pages = s.at_note.len() + s.at_place.len();
    let done = (|| -> std::result::Result<PathBuf, Stop> {
        s.enough_room(to, s.at_note.keys().copied().collect())?;
        s.everything(to, &name)
    })();
    Ok(s.answer(done, pages))
}

/// A name's first part and its end (".pdf"; "" when it has none that is one).
fn split(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(i) if i > 0 && (2..=9).contains(&(name.len() - i)) && name[i + 1..].bytes().all(|b| b.is_ascii_alphanumeric()) => name.split_at(i),
        _ => (name, ""),
    }
}

/// The folders of an export.
struct Tree {
    root: PathBuf,
    /// The first is the root itself.
    dirs: Vec<(usize, String)>,
    taken: names::Taken,
}

impl Tree {
    fn new(root: PathBuf) -> Tree {
        Tree { root, dirs: vec![(0, String::new())], taken: Default::default() }
    }
    fn parts(&self, mut dir: usize) -> Vec<&str> {
        let mut names = vec![];
        while dir != 0 {
            names.push(self.dirs[dir].1.as_str());
            dir = self.dirs[dir].0;
        }
        names.reverse();
        names
    }
    fn path(&self, dir: usize) -> PathBuf {
        self.parts(dir).iter().fold(self.root.clone(), |p, n| p.join(n))
    }
    /// The longest name a file or folder in `dir` may have.
    fn room(&self, dir: usize) -> usize {
        let used = self.path(dir).to_string_lossy().encode_utf16().count();
        PATH_ROOM.saturating_sub(used + 10).clamp(16, NAME_ROOM)
    }
    /// A folder in `up`, under the first free name.
    fn dir(&mut self, up: usize, name: &str) -> usize {
        let stem = stem(name, self.room(up));
        let name = self.taken.free(up, &stem, "");
        self.dirs.push((up, name));
        self.dirs.len() - 1
    }
    /// A file's name in `dir`, the first free.
    fn file(&mut self, dir: usize, name: &str, end: &str) -> String {
        let stem = stem(name, self.room(dir));
        self.taken.free(dir, &stem, end)
    }
    /// The address of `file` in `dir`, from a page in `here`.
    fn link(&self, here: usize, dir: usize, file: &str) -> String {
        let (from, to) = (self.parts(here), self.parts(dir));
        let same = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
        names::address(std::iter::repeat_n("..", from.len() - same).chain(to[same..].iter().copied()).chain([file]))
    }
}

/// An export under way.
struct Saving<'a> {
    w: &'a World,
    /// Where Dobo keeps the pictures and files.
    files: &'a Path,
    out: Out,
    tree: Tree,
    /// One page only: a link to another is its name alone.
    alone: bool,
    /// Where each note's file is, and those of boards with no note of their own that have an
    /// address (something may link to them).
    at_note: HashMap<i64, (usize, String)>,
    at_place: HashMap<i64, (usize, String)>,
    /// The folder and the title of the page being written.
    here: usize,
    title: String,
    /// The folder of the pictures and files (made with the first of them), its name.
    beside: Option<usize>,
    beside_name: String,
    /// Where each picture and file was copied (None: it isn't here).
    copied: HashMap<PathBuf, Option<String>>,
    missing: usize,
    now: i64,
}

impl<'a> Saving<'a> {
    fn new(w: &'a World, files: &'a Path, out: Out, tree: Tree, beside_name: String) -> Saving<'a> {
        Saving {
            w,
            files,
            out,
            tree,
            alone: false,
            at_note: HashMap::new(),
            at_place: HashMap::new(),
            here: 0,
            title: String::new(),
            beside: None,
            beside_name,
            copied: HashMap::new(),
            missing: 0,
            now: crate::db::now_ms(),
        }
    }

    fn answer(self, done: std::result::Result<PathBuf, Stop>, pages: usize) -> Answer<Exported> {
        match done {
            Ok(path) => {
                let files = self.copied.values().filter(|c| c.is_some()).count();
                self.out.done();
                Answer::yes(Exported { path: path.to_string_lossy().into(), pages, files, missing: self.missing })
            }
            // (What was written goes with `out`.)
            Err(stop) => Answer::no(stop.code()),
        }
    }

    /// Refused before anything is written when the pictures, files and writing of `notes` can't
    /// fit where they go: a disk is never filled to its last byte (the notes may be on it too).
    fn enough_room(&self, to: &Path, notes: Vec<i64>) -> std::result::Result<(), Stop> {
        let size = |p: PathBuf| std::fs::metadata(p).map_or(0, |m| m.len());
        let need: u64 = notes
            .iter()
            .map(|n| {
                let address = self.w.address_of(*n).unwrap_or("");
                let named = self.w.files.get(address).into_iter().flatten().map(|f| size(self.files.join(crate::pages::PICTURES).join(f)));
                let own = self.w.pictures.get(n).into_iter().flatten().filter_map(|p| World::picture_file(self.files, &p.path)).map(size);
                named.chain(own).sum::<u64>() + self.w.docs.get(address).map_or(0, |d| d.len() as u64)
            })
            .sum();
        match crate::filesplace::free_space(to) {
            Some(free) if free < need + 50 * 1024 * 1024 => Err(Stop::Full),
            _ => Ok(()),
        }
    }

    /// Written by `make` under a name that says it isn't finished, then given its own in `dir`
    /// (`first` + `end`, or the first free after it). Where it is.
    fn finish(&mut self, dir: &Path, first: &str, end: &str, make: impl FnOnce(&mut Out, &Path) -> std::result::Result<(), Stop>) -> std::result::Result<PathBuf, Stop> {
        let mut names = (1..).map(|n| if n == 1 { format!("{first}{end}") } else { format!("{first} ({n}){end}") }).map(|n| (dir.join(format!(".{n}.part")), dir.join(n)));
        let free = |p: &Path| p.symlink_metadata().is_err();
        let (part, mut to) = names.find(|(part, to)| free(part) && free(to)).ok_or(Stop::NotWritable)?;
        make(&mut self.out, &part)?;
        while !self.out.name(&part, &to)? {
            to = names.find(|(_, to)| free(to)).ok_or(Stop::NotWritable)?.1;
        }
        Ok(to)
    }

    // ---- Everything ----

    /// Every folder and file given its place and its name, before a word is written: a link is
    /// then known wherever it goes.
    fn place_everything(&mut self) {
        let w = self.w;
        let mut spaces: HashMap<String, usize> = HashMap::new();
        for space in ["work", "personal"] {
            if w.notes.iter().any(|n| n.space == space && self.worth(n.id)) || w.places.values().any(|p| p.space == space) {
                spaces.insert(space.into(), self.tree.dir(0, &space_name(space)));
            }
        }
        // (Its folder's name is this export's: no space nor folder takes it.)
        self.beside_name = self.tree.taken.free(0, &self.beside_name.clone(), "");
        let mut space_dir = |tree: &mut Tree, space: &str| *spaces.entry(space.to_string()).or_insert_with(|| tree.dir(0, &space_name(space)));
        // The tree: each folder's boards and folders, from the top down. One that nothing leads to
        // (a damaged file) is at the top of its space.
        let mut at: HashMap<i64, usize> = HashMap::new();
        let mut places: Vec<_> = w.places.values().filter(|p| p.kind == "board" || p.kind == "folder").collect();
        places.sort_by(|a, b| a.sort.total_cmp(&b.sort).then(a.id.cmp(&b.id)));
        while at.len() < places.len() {
            let before = at.len();
            for p in &places {
                if at.contains_key(&p.id) {
                    continue;
                }
                let up = match p.parent_id.filter(|u| places.iter().any(|x| x.id == *u && x.kind == "folder")) {
                    None => Some(space_dir(&mut self.tree, &p.space)),
                    Some(u) => at.get(&u).copied(),
                };
                if let Some(up) = up {
                    at.insert(p.id, self.tree.dir(up, &p.name));
                }
            }
            if at.len() == before
                && let Some(p) = places.iter().find(|p| !at.contains_key(&p.id))
            {
                let up = space_dir(&mut self.tree, &p.space);
                at.insert(p.id, self.tree.dir(up, &p.name));
            }
        }
        // Boards put away in the Archive, in its folder.
        let mut archives: HashMap<String, usize> = HashMap::new();
        let mut archive = |tree: &mut Tree, up: usize, space: &str| *archives.entry(space.to_string()).or_insert_with(|| tree.dir(up, &tr!("Archive", "Archives")));
        let mut away: Vec<_> = w.places.values().filter(|p| w.place_away(p.id) == Away::Archive).collect();
        away.sort_by_key(|p| p.id);
        for p in away {
            let top = space_dir(&mut self.tree, &p.space);
            let up = archive(&mut self.tree, top, &p.space);
            at.insert(p.id, self.tree.dir(up, &p.name));
        }
        // Each board's own page first, so that it has the board's name.
        let mut boards: Vec<(i64, usize)> = at.iter().map(|(p, d)| (*p, *d)).collect();
        boards.sort();
        for (place, dir) in boards {
            if let Some(note) = w.note_of_board(place) {
                let file = self.tree.file(dir, &w.title(note), ".md");
                self.at_note.insert(note, (dir, file));
            } else if w.address_of_place(place).is_some() {
                let file = self.tree.file(dir, &w.places[&place].name, ".md");
                self.at_place.insert(place, (dir, file));
            }
        }
        let mut inboxes: HashMap<String, usize> = HashMap::new();
        for n in &w.notes {
            let put_away = w.note_away(n.id);
            if self.at_note.contains_key(&n.id) || put_away == Away::Gone || !self.worth(n.id) {
                continue;
            }
            let board = w.board_of(n).and_then(|b| at.get(&b).map(|d| (b, *d)));
            let dir = if put_away == Away::Archive {
                // (With its board when it left with it.)
                let with = w.address_of(n.id).and_then(|a| w.by_address[a].away_with.as_deref()).and_then(|j| serde_json::from_str::<Value>(j).ok());
                let with = with.as_ref().and_then(|j| j.get("with")).and_then(|a| a.as_str());
                match board {
                    Some((b, d)) if with.is_some() && with == w.address_of_place(b) => d,
                    _ => {
                        let top = space_dir(&mut self.tree, &n.space);
                        archive(&mut self.tree, top, &n.space)
                    }
                }
            } else if w.waits(n.id) {
                let top = space_dir(&mut self.tree, &n.space);
                *inboxes.entry(n.space.clone()).or_insert_with(|| self.tree.dir(top, &inbox_name()))
            } else {
                board.map_or_else(|| space_dir(&mut self.tree, &n.space), |(_, d)| d)
            };
            let file = self.tree.file(dir, &w.title(n.id), ".md");
            self.at_note.insert(n.id, (dir, file));
        }
    }

    /// Whether a note has a file: an Inbox with nothing in it has none.
    fn worth(&self, note: i64) -> bool {
        !self.w.inboxes.contains(&note) || self.w.items.contains_key(&note) || self.w.pictures.contains_key(&note)
    }

    fn everything(&mut self, to: &Path, name: &str) -> std::result::Result<PathBuf, Stop> {
        let mut root = None;
        // (Its folder is made at once, under the name that says it isn't finished.)
        let mut names = (1..).map(|n| if n == 1 { name.to_string() } else { format!("{name} ({n})") });
        let free = |p: PathBuf| p.symlink_metadata().is_err();
        while root.is_none() {
            let n = names.next().unwrap_or_default();
            if free(to.join(&n)) && free(to.join(format!(".{n}.part"))) {
                root = Some(n);
            }
        }
        let first = root.unwrap_or_default();
        self.tree.root = to.join(format!(".{first}.part"));
        for d in 0..self.tree.dirs.len() {
            self.out.dir(&self.tree.path(d))?;
        }
        let mut notes: Vec<(i64, (usize, String))> = self.at_note.iter().map(|(n, a)| (*n, a.clone())).collect();
        notes.sort();
        for (note, (dir, file)) in notes {
            self.here = dir;
            let text = self.note(note)?;
            self.out.file(&self.tree.path(dir).join(file), text.as_bytes())?;
        }
        let mut boards: Vec<(i64, (usize, String))> = self.at_place.iter().map(|(p, a)| (*p, a.clone())).collect();
        boards.sort();
        for (place, (dir, file)) in boards {
            self.here = dir;
            let text = self.board(place);
            self.out.file(&self.tree.path(dir).join(file), text.as_bytes())?;
        }
        let part = self.tree.root.clone();
        let mut last = first;
        while !self.out.name(&part, &to.join(&last))? {
            last = names.find(|n| free(to.join(n))).unwrap_or_default();
        }
        Ok(to.join(last))
    }

    // ---- A page ----

    /// A note as Markdown: its name, what it is, its tasks and ideas, its pictures, its writing.
    fn note(&mut self, note: i64) -> std::result::Result<String, Stop> {
        let w = self.w;
        self.title = w.title(note);
        let mut all = Chunks::default();
        all.add(Is::Other, vec![format!("# {}", label(&self.title))]);
        self.details(note, &mut all);
        let lines = w.items.get(&note).map_or(&[][..], |i| i.as_slice());
        let last = w.note(note).is_some_and(|n| n.done_last);
        for kind in ["task", "idea"] {
            let mut own: Vec<&Item> = lines.iter().filter(|i| (i.kind == "idea") == (kind == "idea") && self.top(i, lines)).collect();
            if last && kind == "task" {
                own.sort_by_key(|i| i.done_at.is_some());
            }
            self.lines(&own, lines, last, &mut all)?;
        }
        let line_of = |item: Option<i64>| item.is_some_and(|id| lines.iter().any(|i| i.id == id));
        for p in w.pictures.get(&note).into_iter().flatten().filter(|p| !line_of(p.item_id)) {
            let said = self.own_picture(&p.path)?;
            all.add(Is::Other, vec![said]);
        }
        if let Some(doc) = w.address_of(note).and_then(|a| w.docs.get(a)) {
            match serde_json::from_str::<Value>(doc) {
                Ok(doc) => markdown::blocks(doc.get("content").and_then(|c| c.as_array()).map_or(&[], |a| a.as_slice()), true, self, &mut all)?,
                Err(e) => {
                    eprintln!("A page couldn't be read to be saved as Markdown: {e}");
                    self.missing += 1;
                    all.words(format!("*{}*", tr!("The writing of this page couldn’t be read.", "Le texte de cette page n’a pas pu être lu.")));
                }
            }
        }
        Ok(all.lines(false).join("\n") + "\n")
    }

    /// A line shown by itself: not a step, or a step whose line is gone.
    fn top(&self, item: &Item, all: &[Item]) -> bool {
        item.parent_id.is_none_or(|p| !all.iter().any(|i| i.id == p))
    }

    /// The page of a board with nothing written on it: its name, and its notes.
    fn board(&mut self, place: i64) -> String {
        let w = self.w;
        let mut all = Chunks::default();
        all.add(Is::Other, vec![format!("# {}", label(&markdown::flat(&w.places[&place].name)))]);
        let on: Vec<i64> = w.notes.iter().filter(|n| n.board_id == Some(place) && w.note_away(n.id) == w.place_away(place)).map(|n| n.id).collect();
        let lines = on.into_iter().map(|n| format!("- {}", self.link_to_note(n))).collect();
        all.add(Is::Bullets('-'), lines);
        all.lines(false).join("\n") + "\n"
    }

    fn link_to_note(&self, note: i64) -> String {
        let name = label(&self.w.title(note));
        match self.at_note.get(&note) {
            Some((dir, file)) if !self.alone => format!("[{name}]({})", self.tree.link(self.here, *dir, file)),
            _ => markdown::at_start(&name),
        }
    }

    /// What a thing is, its details one under the other (those filled), and, for a board whose card
    /// is on another, which.
    fn details(&mut self, note: i64, all: &mut Chunks) {
        let w = self.w;
        let mut lines = vec![];
        if let Some(kind) = w.address_of(note).and_then(|a| w.kind_at.get(a)).and_then(|k| w.kinds.get(k)).filter(|k| k.gone_at.is_none()) {
            all.words(format!("**{}**", label(&kind.name)));
            for f in w.fields_of(&kind.id) {
                let Some(cell) = w.cell(note, f) else { continue };
                let value = match cell {
                    Cell::Links(to) => to.iter().filter(|a| w.thing(a).is_some()).map(|a| self.link(a, "")).collect::<Vec<_>>().join(", "),
                    Cell::Text(t) if f.typ == "web" => markdown::web_link(t, ""),
                    c => markdown::plain_lines(&w.cell_words(f, c, Some(if crate::i18n::is_fr() { ',' } else { '.' }))).join(" "),
                };
                if !value.is_empty() {
                    lines.push(format!("- **{}** {value}", tr!("{}:", "{} :", label(&f.name))));
                }
            }
        }
        if let Some(n) = w.note(note)
            && let Some(own) = w.board_of_note(note)
            && n.board_id != Some(own)
        {
            let on = w.board_of(n).map_or_else(|| space_name(&n.space), |b| w.places[&b].name.clone());
            lines.push(format!("- **{}** {}", tr!("Its card is on:", "Sa carte est sur :"), label(&on)));
        }
        all.add(Is::Bullets('-'), lines);
    }

    /// Lines of a note as a list (`own`, among `all` of the note's), each with its steps.
    fn lines(&mut self, own: &[&Item], all: &[Item], last: bool, out: &mut Chunks) -> std::result::Result<(), Stop> {
        let mark = out.bullet();
        let mut lines = vec![];
        for it in own {
            let mut steps: Vec<&Item> = all.iter().filter(|i| i.parent_id == Some(it.id) && i.id != it.id).collect();
            if last {
                steps.sort_by_key(|i| i.done_at.is_some());
            }
            let mut body = Chunks::default();
            let words = self.line(it)?;
            body.add(Is::Words, markdown::one_paragraph(&words));
            // (Steps have none of their own.)
            if it.parent_id.is_none() {
                self.lines(&steps, all, last, &mut body)?;
            }
            let head = if it.kind == "idea" { format!("{mark} ") } else { format!("{mark} [{}] ", if it.done_at.is_some() { 'x' } else { ' ' }) };
            lines.extend(markdown::item(&head, body));
        }
        out.add(Is::Bullets(mark), lines);
        Ok(())
    }

    /// A line: its words with its time and what it links to, then its web page, file and pictures
    /// on lines of their own.
    fn line(&mut self, it: &Item) -> std::result::Result<Vec<String>, Stop> {
        let w = self.w;
        let mut out = markdown::plain_lines(&it.text);
        let mut after = vec![];
        if let Some((to, name)) = w.line_links.get(&it.id) {
            after.push(self.link(to, name));
        }
        if let Some(due) = it.due_at {
            let again = it.repeat.as_ref().and_then(repeats).map(|r| format!(", {r}")).unwrap_or_default();
            after.push(format!("({}{again})", when(due)));
        }
        if !after.is_empty() {
            let after = after.join(" ");
            match out.last_mut() {
                Some(l) => *l = format!("{l} {after}"),
                None => out.push(after),
            }
        }
        if let Some(link) = &it.link {
            let text = |k: &str| link.get(k).and_then(|v| v.as_str()).unwrap_or("");
            if !text("url").is_empty() && !it.text.contains(text("url")) {
                out.push(markdown::web_link(text("url"), text("title")));
            }
        }
        if let Some(file) = it.file.as_deref().filter(|f| !f.trim().is_empty()) {
            out.push(markdown::file_link(file, ""));
        }
        for p in w.pictures.get(&it.note_id).into_iter().flatten().filter(|p| p.item_id == Some(it.id)) {
            out.push(self.own_picture(&p.path)?);
        }
        Ok(out)
    }

    fn link(&mut self, to: &str, name: &str) -> String {
        let (name, at) = self.thing(to, name);
        let name = label(&name);
        at.map_or(name.clone(), |at| format!("[{name}]({at})"))
    }

    // ---- Beside a page ----

    /// A note's picture, copied beside.
    fn own_picture(&mut self, path: &str) -> std::result::Result<String, Stop> {
        let source = World::picture_file(self.files, path);
        let at = match source {
            Some(s) => self.copy(s, "")?,
            None => {
                self.missing += 1;
                None
            }
        };
        Ok(at.map_or_else(|| markdown::not_here(""), |at| markdown::picture("", &at)))
    }

    /// `source` copied beside, once, under `name` (none: the page's): its address from this page.
    /// None: it isn't here now.
    fn copy(&mut self, source: PathBuf, name: &str) -> std::result::Result<Option<String>, Stop> {
        if !self.copied.contains_key(&source) {
            let kept = source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let end = split(&kept).1;
            let (first, own) = split(name);
            // (Its own end when it says the same: "Report.PDF", "photo.jpeg".)
            let jpeg = |e: &str| [".jpg", ".jpeg"].iter().any(|j| e.eq_ignore_ascii_case(j));
            let (first, end) = if !own.is_empty() && (end.is_empty() || own.eq_ignore_ascii_case(end) || (jpeg(own) && jpeg(end))) { (first, own) } else { (name, end) };
            let first = if names::safe(first, NAME_ROOM).is_empty() { self.title.clone() } else { first.to_string() };
            let file = if source.is_file() { Some(self.beside_file(&first, end)?) } else { None };
            let done = match file {
                Some((dir, file)) => self.out.copy(&source, &self.tree.path(dir).join(&file))?.then_some(file),
                None => None,
            };
            self.missing += usize::from(done.is_none());
            self.copied.insert(source.clone(), done);
        }
        let file = self.copied.get(&source).cloned().flatten();
        Ok(file.map(|f| self.tree.link(self.here, self.beside.unwrap_or(0), &f)))
    }

    /// A new file's place in the folder beside (made now when it is the first).
    fn beside_file(&mut self, name: &str, end: &str) -> std::result::Result<(usize, String), Stop> {
        let dir = match self.beside {
            Some(d) => d,
            None => {
                // (Beside one page, a folder of that name may be there already: another, then.)
                let wanted = stem(&self.beside_name, NAME_ROOM);
                let free = (1..).map(|n| if n == 1 { wanted.clone() } else { format!("{wanted} ({n})") }).find(|n| self.tree.root.join(n).symlink_metadata().is_err());
                self.tree.dirs.push((0, free.unwrap_or(wanted)));
                let d = self.tree.dirs.len() - 1;
                self.out.dir(&self.tree.path(d))?;
                self.beside = Some(d);
                d
            }
        };
        Ok((dir, self.tree.file(dir, name, end)))
    }
}

impl Around for Saving<'_> {
    fn thing(&mut self, to: &str, name: &str) -> (String, Option<String>) {
        let Some((now, there)) = self.w.thing(to) else { return (name.to_string(), None) };
        let at = self.w.by_address.get(to).filter(|_| there && !self.alone);
        let at = at.and_then(|t| t.note_id.and_then(|n| self.at_note.get(&n)).or_else(|| self.at_place.get(&t.place_id?)));
        (now, at.map(|(dir, file)| self.tree.link(self.here, *dir, file)))
    }

    fn kept(&mut self, stored: &str, name: &str) -> std::result::Result<Option<String>, Stop> {
        // (A name no Dobo gives is never made a path.)
        if !crate::pages::stored_name(stored) {
            self.missing += 1;
            return Ok(None);
        }
        self.copy(self.files.join(crate::pages::PICTURES).join(stored), name)
    }

    fn list(&mut self, attrs: &Value) -> std::result::Result<(String, Option<String>), Stop> {
        let own = || attrs.get("name").and_then(|n| n.as_str()).unwrap_or("").to_string();
        let (Some(name), Some(csv)) = (lists::name(self.w, attrs), lists::csv(self.w, attrs, self.now)) else { return Ok((own(), None)) };
        let (dir, file) = if self.alone { self.beside_file(&name, ".csv")? } else { (self.here, self.tree.file(self.here, &name, ".csv")) };
        self.out.file(&self.tree.path(dir).join(&file), csv.as_bytes())?;
        Ok((name, Some(self.tree.link(self.here, dir, &file))))
    }
}

/// How a line comes back, in words.
fn repeats(r: &Value) -> Option<String> {
    let n = r.get("interval").and_then(|i| i.as_i64()).unwrap_or(1).max(1);
    Some(match (r.get("freq")?.as_str()?, n) {
        ("weekday", _) => tr!("every weekday", "du lundi au vendredi"),
        ("day", 1) => tr!("every day", "tous les jours"),
        ("day", n) => tr!("every {} days", "tous les {} jours", n),
        ("week", 1) => tr!("every week", "toutes les semaines"),
        ("week", n) => tr!("every {} weeks", "toutes les {} semaines", n),
        ("month", 1) => tr!("every month", "tous les mois"),
        ("month", n) => tr!("every {} months", "tous les {} mois", n),
        _ => return None,
    })
}
