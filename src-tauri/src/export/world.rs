// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Everything an export needs of the notes, read once: then they are let go, and a slow drive
//! never holds them. What can't be read is an error, never left out in silence.

use crate::db::{self, Item, Note, Picture, Place, Result, err};
use crate::kinds::{Cell, Field, Kind};
use crate::things::{self, Thing};
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

/// Whether something is put away.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Away {
    No,
    Archive,
    /// In the Trash, or told to go for good: not exported.
    Gone,
}

pub struct World {
    pub notes: Vec<Note>,
    notes_at: HashMap<i64, usize>,
    /// Each note's lines, in order (their steps too).
    pub items: HashMap<i64, Vec<Item>>,
    /// Each note's pictures, its lines' too.
    pub pictures: HashMap<i64, Vec<Picture>>,
    pub places: HashMap<i64, Place>,
    pub by_address: HashMap<String, Thing>,
    by_note: HashMap<i64, String>,
    by_place: HashMap<i64, String>,
    pub kinds: HashMap<String, Kind>,
    pub fields: HashMap<String, Field>,
    /// What each thing is (an address, its kind's id).
    pub kind_at: HashMap<String, String>,
    cells: HashMap<String, BTreeMap<String, Cell>>,
    /// Lines' links: (the address, the name as last seen).
    pub line_links: HashMap<i64, (String, String)>,
    /// The writing, as saved.
    pub docs: HashMap<String, String>,
    /// The pictures and files the pages name (an address, stored names).
    pub files: HashMap<String, Vec<String>>,
    pub inboxes: HashSet<i64>,
}

/// The notes file, to read only.
fn open(file: &Path) -> Result<Connection> {
    let c = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).map_err(err)?;
    db::harden(&c)?;
    c.busy_timeout(std::time::Duration::from_secs(10)).map_err(err)?;
    Ok(c)
}

impl World {
    /// The notes of `file` as they are now, on a connection of its own, closed before this
    /// returns. With WAL, in one look (the app goes on writing meanwhile). With the classic
    /// journal (notes on another computer), where a reader makes the app wait, one table, then one
    /// page at a time.
    pub fn read(file: &Path) -> Result<World> {
        let c = open(file)?;
        let mode: String = c.query_row("PRAGMA journal_mode", [], |r| r.get(0)).map_err(err)?;
        if mode.eq_ignore_ascii_case("wal") {
            c.execute_batch("BEGIN").map_err(err)?;
        }
        World::load(&c)
    }

    fn load(c: &Connection) -> Result<World> {
        let all = db::load_all(c)?;
        // (Those `load_all` gives empty when they can't be read, so that the board opens all the
        // same: here that would lose them without a word.)
        let things = things::list(c)?;
        let (kinds, fields) = (crate::kinds::kinds(c)?, crate::kinds::fields(c)?);
        let line_links = crate::links::line_links(c)?;
        if !all.places_read {
            return Err("the boards and folders can't be read".into());
        }
        type Pair = (String, Option<String>);
        let pages: Vec<Pair> = c
            .prepare("SELECT address, kind FROM pages WHERE gone_at IS NULL")
            .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
            .map_err(err)?;
        let named: Vec<(String, String)> = c
            .prepare("SELECT address, name FROM page_files WHERE kind <> 'preview'")
            .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
            .map_err(err)?;
        let mut st = c.prepare("SELECT doc FROM pages WHERE address = ?1 AND gone_at IS NULL").map_err(err)?;
        let mut docs = HashMap::new();
        for (address, _) in &pages {
            let doc: Option<String> = st.query_row([address], |r| r.get(0)).optional().map_err(err)?;
            docs.extend(doc.filter(|d| !d.is_empty()).map(|d| (address.clone(), d)));
        }
        let with_note = things.iter().filter_map(|t| Some((t.note_id?, t.address.clone()))).collect();
        let cells = crate::kinds::rows_at(c, with_note)?.into_iter().map(|r| (r.address, r.cells)).collect();
        let mut files: HashMap<String, Vec<String>> = HashMap::new();
        named.into_iter().for_each(|(a, n)| files.entry(a).or_default().push(n));
        let mut items: HashMap<i64, Vec<Item>> = HashMap::new();
        all.items.into_iter().for_each(|i| items.entry(i.note_id).or_default().push(i));
        let mut pictures: HashMap<i64, Vec<Picture>> = HashMap::new();
        all.pictures.into_iter().for_each(|p| pictures.entry(p.note_id).or_default().push(p));
        let mut inboxes = HashSet::new();
        for space in db::inbox_spaces(c)? {
            inboxes.extend(db::inbox_of(c, &space)?);
        }
        Ok(World {
            notes_at: all.notes.iter().enumerate().map(|(i, n)| (n.id, i)).collect(),
            notes: all.notes,
            items,
            pictures,
            places: all.places.into_iter().map(|p| (p.id, p)).collect(),
            by_note: things.iter().filter_map(|t| Some((t.note_id?, t.address.clone()))).collect(),
            by_place: things.iter().filter_map(|t| Some((t.place_id?, t.address.clone()))).collect(),
            by_address: things.into_iter().map(|t| (t.address.clone(), t)).collect(),
            kinds: kinds.into_iter().map(|k| (k.id.clone(), k)).collect(),
            fields: fields.into_iter().map(|f| (f.id.clone(), f)).collect(),
            kind_at: pages.into_iter().filter_map(|(a, k)| Some((a, k?))).collect(),
            cells,
            line_links: line_links.into_iter().map(|l| (l.item_id, (l.dst, l.name))).collect(),
            docs,
            files,
            inboxes,
        })
    }

    pub fn note(&self, id: i64) -> Option<&Note> {
        self.notes_at.get(&id).map(|i| &self.notes[*i])
    }
    pub fn address_of(&self, note: i64) -> Option<&str> {
        self.by_note.get(&note).map(String::as_str)
    }
    pub fn address_of_place(&self, place: i64) -> Option<&str> {
        self.by_place.get(&place).map(String::as_str)
    }
    /// The board a note stands for (its card, or the board's own note).
    pub fn board_of_note(&self, note: i64) -> Option<i64> {
        self.by_address.get(self.address_of(note)?)?.place_id
    }
    /// A board's own note.
    pub fn note_of_board(&self, place: i64) -> Option<i64> {
        self.by_address.get(self.address_of_place(place)?)?.note_id.filter(|n| self.note(*n).is_some())
    }

    /// A note's title, as the board shows it.
    pub fn title(&self, note: i64) -> String {
        let t = self.note(note).map_or("", |n| n.title.as_str());
        let t = if self.inboxes.contains(&note) { crate::i18n::note_title(t) } else { super::markdown::flat(t) };
        if t.is_empty() { tr!("Untitled", "Sans titre") } else { t }
    }

    // ---- Where things are ----

    /// Whether a board is put away: its own mark says where. A board or folder never is.
    pub fn place_away(&self, place: i64) -> Away {
        let Some(p) = self.places.get(&place) else { return Away::Gone };
        let mark = self.address_of_place(place).and_then(|a| self.by_address.get(a)).and_then(|t| t.away.as_deref());
        match (p.kind.as_str(), mark) {
            ("board" | "folder", _) => Away::No,
            (_, Some(things::TRASH | "gone")) => Away::Gone,
            (_, Some(things::ARCHIVE)) => Away::Archive,
            _ => Away::No,
        }
    }

    /// Whether a note is put away. One that stands for a board goes where the board goes.
    pub fn note_away(&self, note: i64) -> Away {
        if let Some(board) = self.board_of_note(note).filter(|b| self.places.contains_key(b)) {
            return self.place_away(board);
        }
        let mark = self.address_of(note).and_then(|a| self.by_address.get(a)).and_then(|t| t.away.as_deref());
        match (mark, self.note(note)) {
            (Some(things::TRASH | "gone"), _) | (_, None) => Away::Gone,
            (_, Some(n)) if n.archived => Away::Archive,
            _ => Away::No,
        }
    }

    /// Whether a note waits in the Inbox.
    pub fn waits(&self, note: i64) -> bool {
        self.address_of(note).and_then(|a| self.by_address.get(a)).is_some_and(|t| t.waiting && t.place_id.is_none())
    }

    /// The board a note is on, as this version shows it (None: its space's main board).
    pub fn board_of(&self, note: &Note) -> Option<i64> {
        note.board_id.filter(|b| self.places.get(b).is_some_and(|p| p.kind == "board" || p.kind == "board-away"))
    }

    /// The names from a space down to a place, as its path shows ("Work › Studio › Website").
    fn path(&self, space: &str, place: Option<i64>) -> Vec<String> {
        let mut names = vec![];
        let (mut at, mut seen) = (place, HashSet::new());
        while let Some(p) = at.and_then(|id| self.places.get(&id))
            && seen.insert(p.id)
        {
            names.push(p.name.clone());
            at = p.parent_id;
        }
        names.push(space_name(space));
        names.reverse();
        names
    }

    /// Where a note is, in words.
    pub fn path_of_note(&self, note: i64) -> String {
        let Some(n) = self.note(note) else { return String::new() };
        let mut path = if self.waits(note) { vec![space_name(&n.space), inbox_name()] } else { self.path(&n.space, self.board_of(n)) };
        // (A board's own note, at home: the folder the board is in.)
        if path.len() > 1 && self.board_of_note(note).is_some_and(|b| n.board_id == Some(b)) {
            path.pop();
        }
        path.join(" › ")
    }

    // ---- What hangs on them ----

    /// A note's tasks (never their steps).
    pub fn tasks(&self, note: i64) -> impl Iterator<Item = &Item> {
        self.items.get(&note).into_iter().flatten().filter(|i| i.kind == "task" && i.parent_id.is_none())
    }

    /// A kind's details as it has them now, in order.
    pub fn fields_of<'a>(&'a self, kind: &'a str) -> impl Iterator<Item = &'a Field> {
        let mut all: Vec<&Field> = self.fields.values().filter(|f| f.kind == kind && f.gone_at.is_none()).collect();
        all.sort_by(|a, b| a.sort.total_cmp(&b.sort).then(a.id.cmp(&b.id)));
        all.into_iter()
    }

    /// What a note has in a detail, as the page shows it: what was typed there under another type
    /// isn't a value of this one (kinds.rs `read_as`).
    pub fn cell(&self, note: i64, field: &Field) -> Option<&Cell> {
        self.cells.get(self.address_of(note)?)?.get(&field.id).filter(|c| crate::kinds::fits(field, c))
    }

    /// The name of a thing now, and whether it can be gone to (not in the Trash). None: it is gone.
    pub fn thing(&self, address: &str) -> Option<(String, bool)> {
        let t = self.by_address.get(address).filter(|t| t.away.as_deref() != Some("gone"))?;
        if let Some(n) = t.note_id.filter(|n| self.note(*n).is_some()) {
            return Some((self.title(n), self.note_away(n) != Away::Gone));
        }
        let p = t.place_id.and_then(|p| self.places.get(&p))?;
        Some((p.name.clone(), self.place_away(p.id) != Away::Gone))
    }

    /// A detail's value in words. `decimal`: the sign before a number's decimals, with its unit
    /// (None: for a CSV, the number alone).
    pub fn cell_words(&self, f: &Field, cell: &Cell, decimal: Option<char>) -> String {
        match cell {
            Cell::Num(n) if f.typ == "tick" || (f.typ == "calc" && f.options.get("gives").is_some_and(|g| g == "tick")) => {
                if *n != 0.0 {
                    tr!("Yes", "Oui")
                } else {
                    tr!("No", "Non")
                }
            }
            Cell::Num(n) => {
                let option = |k: &str| f.options.get(k);
                let places = option("decimals").and_then(|d| d.as_u64()).map(|d| d.min(10) as usize);
                let said = places.map_or_else(|| format!("{n}"), |p| format!("{:.p$}", crate::calc::to_decimals(*n, p)));
                match decimal {
                    None => said,
                    Some(c) => format!("{}{}", said.replace('.', &c.to_string()), option("unit").and_then(|u| u.as_str()).unwrap_or("")),
                }
            }
            Cell::Text(t) if f.typ == "choice" => crate::kinds::names_of(&crate::kinds::choices(&f.options), t),
            Cell::Text(t) => t.clone(),
            Cell::Links(l) => l.iter().filter_map(|a| self.thing(a)).map(|(name, _)| name).collect::<Vec<_>>().join(", "),
            Cell::Err { .. } => String::new(),
        }
    }

    /// Where a note's picture is now: only ever in Dobo's own folder of pictures, by its name
    /// there (a path of the notes is never followed: a backup from elsewhere may name a share).
    pub fn picture_file(files: &Path, path: &str) -> Option<PathBuf> {
        Some(files.join("pictures").join(crate::thumbs::own_name(path)?))
    }
}

pub fn space_name(space: &str) -> String {
    match space {
        "work" => tr!("Work", "Travail"),
        "personal" => tr!("Personal", "Perso"),
        other => other.to_string(),
    }
}

pub fn inbox_name() -> String {
    tr!("Inbox", "À trier")
}
