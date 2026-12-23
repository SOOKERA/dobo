// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Boards and folders. A board holds notes; a folder holds boards and other folders (never notes
//! directly), at any depth. Each space also has its main board, which isn't one of these: a note
//! whose `board_id` is None is on it, as every note of an older file is.
//!
//! The rules, kept here and the same on the board (src/lib/places.ts):
//! - a name is trimmed and never empty; two folders in the same folder (or at the same top level)
//!   never share one, whatever its letter case. Boards may (each is a note's side: vault.rs), with
//!   each other and with a folder; none, at the top level, takes its space's main board's;
//! - a place's folder is a folder of its own space, never itself nor one inside it;
//! - nothing is lost by a delete: a board's notes (archived ones too) go to the board its own card
//!   is on, else the main board, its own note a plain one (vault.rs), a folder's contents up one level (`delete`), and Undo brings it all back with the same ids
//!   (`put_back`).
//!
//! A newer Dobo may keep places this one doesn't understand (another kind, a board inside a board):
//! this version never renames, moves or deletes one itself. Only when what holds it goes (a
//! folder or board deleted here, a folder missing at start: `delete`, `tidy`) does it go up a
//! level like the rest, with a free name if needed. This version shows only the boards and
//! folders it reaches from the top through folders (src/lib/places.ts `shownIds`); a note on any
//! other place shows on its main board here, and keeps its place.
//!
//! Each space's Inbox is never on a board: that is decided when the notes are read (the board's
//! `noteBoard`), never by changing its `board_id`. A note that becomes the Inbox (the one before
//! it went) keeps its board, and has it again once it is a plain note again (Undo).

use crate::db::{self, Note, Place, Result, err, now_ms};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// The columns as this version reads them: a value of another type (a damaged, hand-edited or
/// foreign file; a restored backup) is read as the type Dobo keeps (text "3" as the number 3),
/// never in the way of the notes. A row that still can't be read (no name, no space) is left out
/// (`readable`).
const PLACE_COLS: &str =
    "id, CAST(space AS TEXT), CAST(kind AS TEXT), CAST(parent_id AS INTEGER), CAST(name AS TEXT), CAST(sort AS REAL), CAST(created_at AS INTEGER)";

/// The longest name Dobo gives a board or folder (the page's field takes as many).
pub const NAME_MAX: usize = 80;
/// The longest name kept from a file (a crafted or foreign backup): a longer one is cut at the
/// start (`tidy`).
const NAME_KEPT_MAX: usize = 200;

fn place_from_row(r: &rusqlite::Row) -> rusqlite::Result<Place> {
    Ok(Place {
        id: r.get(0)?,
        space: r.get(1)?,
        kind: r.get(2)?,
        parent_id: r.get(3)?,
        name: r.get(4)?,
        sort: r.get::<_, Option<f64>>(5)?.filter(|s| s.is_finite()).unwrap_or(0.0),
        created_at: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
    })
}

/// The rows that can be read; one that can't is said and left out: a place is never worth the
/// whole board (the notes on it show on their main board, and keep their place).
fn readable(rows: impl Iterator<Item = rusqlite::Result<Place>>) -> Vec<Place> {
    rows.filter_map(|r| r.map_err(|e| eprintln!("A board or folder can’t be read, left out: {e}")).ok()).collect()
}

/// Every board and folder.
pub fn list(conn: &Connection) -> Result<Vec<Place>> {
    let mut st = conn.prepare(&format!("SELECT {PLACE_COLS} FROM places ORDER BY sort, id")).map_err(err)?;
    Ok(readable(st.query_map([], place_from_row).map_err(err)?))
}

pub fn get(conn: &Connection, id: i64) -> Result<Place> {
    conn.query_row(&format!("SELECT {PLACE_COLS} FROM places WHERE id = ?1"), [id], place_from_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| tr!("That board or folder isn’t there any more.", "Ce tableau ou ce dossier n’existe plus."))
}

/// A place as it is, of any kind (None: not there).
pub fn find(conn: &Connection, id: i64) -> Result<Option<Place>> {
    conn.query_row(&format!("SELECT {PLACE_COLS} FROM places WHERE id = ?1"), [id], place_from_row).optional().map_err(err)
}

/// `parent`, while it is a folder of that space, else the top level (None).
pub fn folder_there(conn: &Connection, space: &str, parent: Option<i64>) -> Result<Option<i64>> {
    let Some(id) = parent else { return Ok(None) };
    Ok(find(conn, id)?.filter(|f| f.kind == "folder" && f.space == space).map(|f| f.id))
}

/// Whether a place is at the top level under its space's main board's name.
pub fn is_main(p: &Place) -> bool {
    p.parent_id.is_none() && main_name(&p.space, &p.name)
}

/// A name as it is kept: trimmed, never empty, never longer than `NAME_MAX` characters.
pub fn clean_name(name: &str) -> Result<String> {
    let n = name.trim();
    if n.is_empty() {
        return Err(tr!("A board or folder needs a name.", "Un tableau ou un dossier a besoin d’un nom."));
    }
    if n.chars().count() > NAME_MAX {
        return Err(tr!("A name can have at most {} characters.", "Un nom peut avoir au plus {} caractères.", NAME_MAX));
    }
    Ok(n.to_string())
}

/// The same name, whatever its letter case ("Acme", "ACME").
pub fn same_name(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

/// `name` itself when none of `taken` has it (whatever the letter case), else the first of
/// "name (2)", "name (3)"… that none has. (A folder deleted moves its contents up a level: one
/// whose name is there already takes this one.)
pub fn free_name(taken: &[String], name: &str) -> String {
    let used = |n: &str| taken.iter().any(|t| same_name(t, n));
    if !used(name) {
        return name.to_string();
    }
    (2..).map(|k| format!("{name} ({k})")).find(|n| !used(n)).unwrap_or_else(|| name.to_string())
}

/// A kind this version knows: "board" or "folder".
fn known(kind: &str) -> bool {
    kind == "board" || kind == "folder"
}

/// A board or folder to change: never a place of a kind this version doesn't know (a newer
/// Dobo's: left as it is).
fn get_known(conn: &Connection, id: i64) -> Result<Place> {
    let p = get(conn, id)?;
    if !known(&p.kind) {
        return Err(tr!("That was made by a newer Dobo: this one leaves it as it is.", "Ceci a été créé par une version plus récente de Dobo : celle-ci le laisse tel quel."));
    }
    Ok(p)
}

/// The id a new place takes: one no place ever had (an Undo brings a place back with its own).
pub fn next_id(conn: &Connection) -> Result<i64> {
    conn.query_row("SELECT 1 + MAX(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'places'), 0), COALESCE((SELECT MAX(id) FROM places), 0))", [], |r| r.get(0))
        .map_err(err)
}

fn clash(name: &str) -> String {
    tr!("There’s already a board or folder called “{}” here.", "Il y a déjà un tableau ou un dossier appelé « {} » ici.", name)
}

/// What's in a folder (None: the top level of `space`), boards and folders alike, by their order.
fn children(conn: &Connection, space: &str, parent: Option<i64>) -> Result<Vec<Place>> {
    let mut st = conn.prepare(&format!("SELECT {PLACE_COLS} FROM places WHERE space = ?1 AND parent_id IS ?2 ORDER BY sort, id")).map_err(err)?;
    Ok(readable(st.query_map(params![space, parent], place_from_row).map_err(err)?))
}

/// A space's main board's names in either language: a board or folder at its top level never
/// takes one (two "Work" rows; "@work" would always mean the main board). As places.ts.
pub fn main_name(space: &str, name: &str) -> bool {
    main_names(space).iter().any(|m| same_name(m, name))
}

fn main_names(space: &str) -> [&'static str; 2] {
    if space == "work" { ["Work", "Travail"] } else { ["Personal", "Perso"] }
}

/// The names a place of this `kind` can't take where it goes (`parent`; None: the top level, where
/// the space's main board's names are taken by all): for a folder, those of the folders there.
fn names_there(space: &str, parent: Option<i64>, kind: &str, around: &[Place]) -> Vec<String> {
    let mut names: Vec<String> = around.iter().filter(|p| kind == "folder" && p.kind == "folder").map(|p| p.name.clone()).collect();
    if parent.is_none() {
        names.extend(main_names(space).iter().map(|m| m.to_string()));
    }
    names
}

/// Is this name taken in that folder for a place of this `kind`? A folder's by another folder
/// there (`except` aside); anything's by the main board, at the top level.
fn taken(conn: &Connection, space: &str, parent: Option<i64>, kind: &str, name: &str, except: Option<i64>) -> Result<bool> {
    let around: Vec<Place> = children(conn, space, parent)?.into_iter().filter(|p| Some(p.id) != except).collect();
    Ok(names_there(space, parent, kind, &around).iter().any(|n| same_name(n, name)))
}

/// Every place inside a folder, at any depth (not the folder itself). (UNION stops on a loop.)
pub fn inside(conn: &Connection, id: i64) -> Result<Vec<i64>> {
    let mut st = conn
        .prepare("WITH RECURSIVE sub(id) AS (SELECT ?1 UNION SELECT p.id FROM places p JOIN sub ON p.parent_id = sub.id) SELECT id FROM sub WHERE id != ?1")
        .map_err(err)?;
    st.query_map([id], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

/// A place's folder (`parent`; None: the top level) is a folder of its space, and, for a folder
/// being moved (`moving`), never itself nor one inside it.
fn check_parent(conn: &Connection, space: &str, parent: Option<i64>, moving: Option<i64>) -> Result<()> {
    let Some(pid) = parent else { return Ok(()) };
    let p = get(conn, pid)?;
    if p.kind != "folder" || p.space != space {
        return Err(tr!("Boards and folders go only into a folder of their own space.", "Les tableaux et les dossiers ne vont que dans un dossier de leur espace."));
    }
    if let Some(id) = moving
        && (pid == id || inside(conn, id)?.contains(&pid))
    {
        return Err(tr!("A folder can’t go inside itself.", "Un dossier ne peut pas aller dans lui-même."));
    }
    Ok(())
}

/// After the last of its kind in that folder.
pub fn sort_at_end(conn: &Connection, space: &str, parent: Option<i64>, kind: &str) -> Result<f64> {
    let max: Option<f64> = conn
        .query_row(&format!("SELECT {} FROM places WHERE space = ?1 AND parent_id IS ?2 AND kind = ?3", crate::db::LAST_SORT), params![space, parent, kind], |r| r.get(0))
        .map_err(err)?;
    Ok(max.map(|m| m + 1.0).unwrap_or(0.0))
}

/// A new board or folder in a folder of `space` (`parent`; None: the top level), at `sort` (None:
/// after the last of its kind there).
pub fn create(conn: &Connection, space: &str, kind: &str, parent: Option<i64>, name: &str, sort: Option<f64>) -> Result<Place> {
    if space != "work" && space != "personal" {
        return Err(tr!("There’s no space called “{}”.", "Il n’y a pas d’espace appelé « {} ».", space));
    }
    if !known(kind) {
        return Err(tr!("Dobo makes only boards and folders, not “{}”.", "Dobo ne crée que des tableaux et des dossiers, pas « {} ».", kind));
    }
    let name = clean_name(name)?;
    check_parent(conn, space, parent, None)?;
    if taken(conn, space, parent, kind, &name, None)? {
        return Err(clash(&name));
    }
    let sort = match sort.filter(|s| s.is_finite()) {
        Some(s) => s,
        None => sort_at_end(conn, space, parent, kind)?,
    };
    conn.execute(
        "INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![space, kind, parent, name, sort, now_ms()],
    )
    .map_err(err)?;
    get(conn, conn.last_insert_rowid())
}

/// A board's own note takes the name too (vault.rs), all or nothing. The name it has already: as
/// it is (a board may show the beginning of a longer title). `title`: the Undo of a rename gives
/// the note's title back with the name the board showed for it ("Work (2)" for a note called "Work").
pub fn rename(conn: &Connection, id: i64, name: &str, title: Option<&str>) -> Result<Place> {
    let p = get_known(conn, id)?;
    if let Some(title) = title
        && crate::vault::all_or_nothing(conn, || crate::vault::named_back(conn, &p, name, title))?
    {
        return get(conn, id);
    }
    if name.trim() == p.name {
        return Ok(p);
    }
    let name = clean_name(name)?;
    if taken(conn, &p.space, p.parent_id, &p.kind, &name, Some(id))? {
        return Err(clash(&name));
    }
    crate::vault::all_or_nothing(conn, || {
        conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![id, name]).map_err(err)?;
        if p.kind == "board" {
            crate::vault::place_renamed(conn, &p, &name)?;
        }
        get(conn, id)
    })
}

/// Into another folder of its space (`parent`; None: the top level) and/or to another place among
/// its kind there (`sort`; None: where it is in the same folder, after the last of its kind in
/// another). Its contents go with it.
pub fn move_to(conn: &Connection, id: i64, parent: Option<i64>, sort: Option<f64>) -> Result<Place> {
    let p = get_known(conn, id)?;
    check_parent(conn, &p.space, parent, Some(id))?;
    if taken(conn, &p.space, parent, &p.kind, &p.name, Some(id))? {
        return Err(clash(&p.name));
    }
    let sort = match sort.filter(|s| s.is_finite()) {
        Some(s) => s,
        None if parent == p.parent_id => p.sort,
        None => sort_at_end(conn, &p.space, parent, &p.kind)?,
    };
    conn.execute("UPDATE places SET parent_id = ?2, sort = ?3 WHERE id = ?1", params![id, parent, sort]).map_err(err)?;
    get(conn, id)
}

/// What a delete changed, for its Undo (`put_back`): the place as it was, the other places it
/// changed as they were (a folder's contents moved up, the places they were put among numbered
/// again), and the notes it held (a board's), now on the board `to` (None: the main one). `own`:
/// the address it shared with its own note, a plain one now (vault.rs `parted`). `names`: what each
/// of `moved` was called by the delete, so one renamed since keeps its name. `kinds`: those that
/// named the board.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Deleted {
    pub place: Place,
    pub moved: Vec<Place>,
    pub notes: Vec<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub own: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub names: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub kinds: Vec<String>,
}

/// Deletes a board or folder, losing nothing, all or nothing:
/// - a board's notes, archived ones too, go to the board its own card is on, else its space's main
///   board (the page's older steps: boards are put away now, vault.rs `put_away_place`);
/// - a folder's contents move up one level, into the folder it was in (or the top level). Its
///   boards come after the boards already there, its folders take its place among the folders,
///   each in their order. A folder whose name another has there already takes the first free
///   "Name (2)", "Name (3)"… (`free_name`); those already there keep theirs.
pub fn delete(conn: &Connection, id: i64) -> Result<Deleted> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let place = get_known(conn, id)?;
    let mut notes = Vec::new();
    let mut moved = Vec::new();
    let (mut own, mut to) = (None, None);
    let mut kinds = Vec::new();
    if place.kind == "board" {
        if let Some(t) = crate::things::row(conn, "place_id = ?1", [id])? {
            crate::links::last_seen(conn, &t.address)?;
        }
        // (A kind never names a board that isn't there.)
        kinds = crate::kinds::kinds(conn)?.into_iter().filter(|k| k.place_id == Some(id)).map(|k| k.id).collect();
        conn.execute("UPDATE kinds SET place_id = NULL WHERE place_id = ?1", [id]).map_err(err)?;
        // (Those of its space: an Inbox it left in the other one shows off any board.)
        let mut st = conn.prepare("SELECT id FROM notes WHERE board_id = ?1 AND space = ?2 ORDER BY id").map_err(err)?;
        notes = st.query_map(params![id, place.space], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<i64>>>().map_err(err)?;
        (own, to) = crate::vault::parted(conn, id)?;
        conn.execute("UPDATE notes SET board_id = ?2 WHERE board_id = ?1 AND space = ?3", params![id, to, place.space]).map_err(err)?;
        for &n in &notes {
            crate::pages::refresh(conn, n)?;
        }
    } else {
        let up = place.parent_id;
        let inner = children(conn, &place.space, Some(id))?;
        let around: Vec<Place> = children(conn, &place.space, up)?.into_iter().filter(|p| p.id != id).collect();
        let mut folders_there = names_there(&place.space, up, "folder", &around);
        let mut renamed = std::collections::HashMap::new();
        for c in &inner {
            let n = if c.kind == "folder" { free_name(&folders_there, &c.name) } else { free_name(&names_there(&place.space, up, &c.kind, &[]), &c.name) };
            if c.kind == "folder" {
                folders_there.push(n.clone());
            }
            renamed.insert(c.id, n);
        }
        let of = |list: &[Place], kind: &str| list.iter().filter(|p| p.kind == kind).cloned().collect::<Vec<_>>();
        let mut boards = of(&around, "board");
        boards.extend(of(&inner, "board"));
        let mut folders = of(&around, "folder");
        let before = folders.iter().filter(|f| f.sort < place.sort || (f.sort == place.sort && f.id < place.id)).count();
        let after = folders.split_off(before);
        folders.extend(of(&inner, "folder"));
        folders.extend(after);
        for list in [boards, folders] {
            for (i, p) in list.into_iter().enumerate() {
                let name = renamed.get(&p.id).cloned().unwrap_or_else(|| p.name.clone());
                let sort = i as f64;
                if p.parent_id != up || p.name != name || p.sort != sort {
                    conn.execute("UPDATE places SET parent_id = ?2, name = ?3, sort = ?4 WHERE id = ?1", params![p.id, up, name, sort]).map_err(err)?;
                    moved.push(p);
                }
            }
        }
        // (A newer Dobo's places in it go up with the rest, otherwise as they are.)
        for p in inner.into_iter().filter(|p| !known(&p.kind)) {
            let name = renamed.get(&p.id).cloned().unwrap_or_else(|| p.name.clone());
            conn.execute("UPDATE places SET parent_id = ?2, name = ?3 WHERE id = ?1", params![p.id, up, name]).map_err(err)?;
            moved.push(p);
        }
    }
    // Anything else it held (a newer Dobo's place inside a board; one of the other space, in a
    // damaged file) never points at nothing: up a level too (one of the other space to its own
    // top level), with a free name there, otherwise as it is. Undo puts it back.
    let mut st = conn.prepare(&format!("SELECT {PLACE_COLS} FROM places WHERE parent_id = ?1 ORDER BY sort, id")).map_err(err)?;
    let left = readable(st.query_map([id], place_from_row).map_err(err)?);
    drop(st);
    for p in left {
        let to = if p.space == place.space { place.parent_id } else { None };
        let around: Vec<Place> = children(conn, &p.space, to)?.into_iter().filter(|x| x.id != p.id && x.id != id).collect();
        let names = names_there(&p.space, to, &p.kind, &around);
        let name = free_name(&names, &p.name);
        conn.execute("UPDATE places SET parent_id = ?2, name = ?3 WHERE id = ?1", params![p.id, to, name]).map_err(err)?;
        moved.push(p);
    }
    conn.execute("DELETE FROM places WHERE id = ?1", [id]).map_err(err)?;
    let names = moved.iter().map(|m| Ok(get(conn, m.id)?.name)).collect::<Result<_>>()?;
    tx.commit().map_err(err)?;
    Ok(Deleted { place, moved, notes, own, to, names, kinds })
}

/// The Undo of `delete`, all or nothing: the place again, with its own id; every place it changed
/// back as it was (but one moved elsewhere since stays there, and one renamed since keeps its name);
/// and its notes back on it (those still where they went: one put on another board, or in the Inbox,
/// since stays there), its own note its own again.
pub fn put_back(conn: &Connection, d: &Deleted) -> Result<()> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let p = &d.place;
    let mut renamed = vec![];
    for (i, m) in d.moved.iter().enumerate() {
        let went = if m.space == p.space { p.parent_id } else { None };
        let Some(is) = find(conn, m.id)?.filter(|x| x.space == m.space && x.parent_id == went) else { continue };
        let name = if d.names.get(i).is_none_or(|n| *n == is.name) { &m.name } else { &is.name };
        conn.execute("UPDATE places SET parent_id = ?2, name = ?3, sort = ?4 WHERE id = ?1", params![m.id, m.parent_id, name, m.sort]).map_err(err)?;
        if *name != m.name && m.kind == "folder" {
            renamed.push(m);
        }
    }
    // (A folder's new name may be one of those it is among again.)
    for m in renamed {
        let name = get(conn, m.id)?.name;
        let around: Vec<Place> = children(conn, &m.space, m.parent_id)?.into_iter().filter(|x| x.id != m.id && x.id != p.id).collect();
        conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![m.id, free_name(&names_there(&m.space, m.parent_id, "folder", &around), &name)]).map_err(err)?;
    }
    // (Its folder as it was, while that is still a folder of its space; its name as it was, unless
    // something there has it now.)
    let parent = p.parent_id.filter(|_| check_parent(conn, &p.space, p.parent_id, None).is_ok());
    let around: Vec<Place> = children(conn, &p.space, parent)?.into_iter().filter(|x| x.id != p.id).collect();
    let names = names_there(&p.space, parent, &p.kind, &around);
    // An upsert (never INSERT OR REPLACE), as for notes.
    conn.execute(
        "INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET space = excluded.space, kind = excluded.kind, parent_id = excluded.parent_id, name = excluded.name,
            sort = excluded.sort, created_at = excluded.created_at",
        params![p.id, p.space, p.kind, parent, free_name(&names, &p.name), p.sort, p.created_at],
    )
    .map_err(err)?;
    if p.kind == "board" {
        for n in &d.notes {
            conn.execute(
                "UPDATE notes SET board_id = ?2 WHERE id = ?1 AND board_id IS ?4 AND space = ?3 AND id NOT IN (SELECT note_id FROM things WHERE waiting <> 0 AND note_id IS NOT NULL)",
                params![n, p.id, p.space, d.to],
            )
            .map_err(err)?;
            crate::pages::refresh(conn, *n)?;
        }
        if let Some(own) = &d.own {
            crate::vault::rejoined(conn, p.id, own)?;
        }
        for k in &d.kinds {
            conn.execute("UPDATE kinds SET place_id = ?2 WHERE id = ?1 AND place_id IS NULL", params![k, p.id]).map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

/// At each start (and on a restored backup), all or nothing: what points at a place that isn't
/// there, or is of the other space, points at the top instead: a note at its space's main board
/// (an older Dobo moved it to the other space, not knowing boards), a place at its space's top
/// level, whatever its kind (a newer Dobo's too: what held it is gone). Folders inside each other
/// in a loop: the one with the lowest id goes to the top, the others stay inside it as they were.
/// A folder moved up whose name another has there already, or a place with the main board's, takes
/// the first free "Name (2)"… (`free_name`), and a name longer than any Dobo gives (a crafted or foreign file) is cut, so the board never
/// draws a huge one. Everything else stays as it is: a place of a kind this version doesn't know,
/// or in one, and a note on one, as a newer Dobo left them. Nothing is ever deleted. Linear in
/// the number of places, so an odd file never holds the start back.
pub fn tidy(conn: &Connection) -> Result<()> {
    use std::collections::{HashMap, HashSet};
    let tx = conn.unchecked_transaction().map_err(err)?;
    conn.execute(
        "UPDATE notes SET board_id = NULL WHERE board_id IS NOT NULL AND board_id NOT IN (SELECT p.id FROM places p WHERE p.space = notes.space)",
        [],
    )
    .map_err(err)?;
    let all = list(conn)?;
    let space: HashMap<i64, &str> = all.iter().map(|p| (p.id, p.space.as_str())).collect();
    // Each place's folder, while it is a place of its space (the others go up).
    let mut parent: HashMap<i64, i64> = HashMap::new();
    let mut up: HashSet<i64> = HashSet::new();
    for p in &all {
        if let Some(pid) = p.parent_id {
            if space.get(&pid) == Some(&p.space.as_str()) {
                parent.insert(p.id, pid);
            } else {
                up.insert(p.id);
            }
        }
    }
    // Loops: each place walked once (`done`: known to reach the top); in each loop found, only
    // its lowest id goes up.
    let mut ids: Vec<i64> = all.iter().map(|p| p.id).collect();
    ids.sort_unstable();
    let mut done: HashSet<i64> = HashSet::new();
    for &start in &ids {
        let mut path: Vec<i64> = Vec::new();
        let mut on_path: HashSet<i64> = HashSet::new();
        let mut at = start;
        loop {
            if done.contains(&at) {
                break;
            }
            if !on_path.insert(at) {
                let from = path.iter().position(|&x| x == at).unwrap_or(0);
                let cut = path[from..].iter().copied().min().unwrap_or(at);
                parent.remove(&cut);
                up.insert(cut);
                break;
            }
            path.push(at);
            match parent.get(&at) {
                Some(&next) => at = next,
                None => break,
            }
        }
        done.extend(path);
    }
    // Their names: free among the top level they join, in the order of their ids, each one
    // against the names there now (as `free_name` with every other name at the top).
    let mut top: HashMap<&str, HashMap<String, usize>> = HashMap::new();
    for p in all.iter().filter(|p| p.kind == "folder" && (p.parent_id.is_none() || up.contains(&p.id))) {
        *top.entry(p.space.as_str()).or_default().entry(p.name.to_lowercase()).or_default() += 1;
    }
    // (The main board's names are taken at the top level: one moved up never takes them.)
    for space in ["work", "personal"] {
        for m in main_names(space) {
            *top.entry(space).or_default().entry(m.to_lowercase()).or_default() += 1;
        }
    }
    let mut ups: Vec<&Place> = all.iter().filter(|p| up.contains(&p.id)).collect();
    ups.sort_by_key(|p| p.id);
    let mut named: HashMap<i64, String> = HashMap::new();
    // (A board only against the main board's names.)
    let alone = |space: &str, parent: Option<i64>, name: &str| free_name(&names_there(space, parent, "board", &[]), name);
    for p in ups {
        if p.kind != "folder" {
            let name = alone(&p.space, None, &p.name);
            conn.execute("UPDATE places SET parent_id = NULL, name = ?2 WHERE id = ?1", params![p.id, name]).map_err(err)?;
            named.insert(p.id, name);
            continue;
        }
        let names = top.entry(p.space.as_str()).or_default();
        if let Some(n) = names.get_mut(&p.name.to_lowercase()) {
            *n -= 1;
        }
        let name = free_in(names, &p.name);
        *names.entry(name.to_lowercase()).or_default() += 1;
        conn.execute("UPDATE places SET parent_id = NULL, name = ?2 WHERE id = ?1", params![p.id, name]).map_err(err)?;
        named.insert(p.id, name);
    }
    // Names too long for the board: cut, with a free name where they are.
    let long: Vec<i64> = all.iter().filter(|p| named.get(&p.id).unwrap_or(&p.name).chars().count() > NAME_KEPT_MAX).map(|p| p.id).collect();
    if !long.is_empty() {
        let now = list(conn)?;
        let mut around: HashMap<(&str, Option<i64>), HashMap<String, usize>> = HashMap::new();
        for p in now.iter().filter(|p| p.kind == "folder") {
            *around.entry((p.space.as_str(), p.parent_id)).or_default().entry(p.name.to_lowercase()).or_default() += 1;
        }
        for space in ["work", "personal"] {
            for m in main_names(space) {
                *around.entry((space, None)).or_default().entry(m.to_lowercase()).or_default() += 1;
            }
        }
        for id in long {
            let Some(here) = now.iter().find(|x| x.id == id) else { continue };
            let cut = here.name.chars().take(NAME_KEPT_MAX).collect::<String>().trim().to_string();
            let cut = if cut.is_empty() { "…" } else { &cut };
            let name = if here.kind == "folder" {
                let names = around.entry((here.space.as_str(), here.parent_id)).or_default();
                if let Some(n) = names.get_mut(&here.name.to_lowercase()) {
                    *n -= 1;
                }
                let name = free_in(names, cut);
                *names.entry(name.to_lowercase()).or_default() += 1;
                name
            } else {
                alone(&here.space, here.parent_id, cut)
            };
            conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![id, name]).map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

/// `free_name` against the names somewhere, lowercased and counted (the tidy's: one lookup each).
fn free_in(names: &std::collections::HashMap<String, usize>, name: &str) -> String {
    let used = |n: &str| names.get(&n.to_lowercase()).is_some_and(|&c| c > 0);
    if !used(name) {
        return name.to_string();
    }
    (2..).map(|k| format!("{name} ({k})")).find(|n| !used(n)).unwrap_or_else(|| name.to_string())
}

/// Puts a note on a board (None: its space's main board). On a board of the other space, the note
/// goes to that space too. The Inbox never goes on a board. The note as saved.
pub fn set_note_board(conn: &Connection, note_id: i64, board: Option<i64>) -> Result<Note> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let had = db::inbox_spaces(conn)?;
    let n = db::get_note(conn, note_id)?;
    let home = match board {
        Some(b) => {
            if db::inbox_of(conn, &n.space)? == Some(n.id) {
                return Err(tr!("The Inbox can’t go on a board.", "« À trier » ne peut pas aller sur un tableau."));
            }
            if get(conn, b)?.kind != "board" {
                return Err(tr!("Notes go only on a board.", "Les notes ne vont que sur un tableau."));
            }
            crate::vault::Home::Board { board: b }
        }
        None => crate::vault::Home::Main { space: n.space.clone() },
    };
    if board.is_none() && db::inbox_of(conn, &n.space)? == Some(n.id) {
        conn.execute("UPDATE notes SET board_id = NULL WHERE id = ?1", [note_id]).map_err(err)?;
    } else if let crate::vault::Answer::No { .. } = crate::vault::set_home(conn, &[note_id], &home, crate::things::Look::at(now_ms()))? {
        // (Through the vault's door, which knows of a waiting note's mark, and takes a board along
        // with the card that is that board too: refused only while that board is put away.)
        return Err(tr!("This note is also a board: put the board back first.", "Cette note est aussi un tableau : restaurez d’abord le tableau."));
    }
    // (A note called "Inbox" taken to a space without one is its Inbox: shown off the board, by
    // the board's own reading.)
    crate::keep_inboxes(conn, &had)?;
    let saved = db::get_note(conn, note_id)?;
    tx.commit().map_err(err)?;
    Ok(saved)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db() -> Connection {
        let dir = std::env::temp_dir().join(format!("dobo-places-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        db::open(&dir.join("t.sqlite")).unwrap()
    }

    fn board(c: &Connection, space: &str, parent: Option<i64>, name: &str) -> Place {
        create(c, space, "board", parent, name, None).unwrap()
    }

    fn folder(c: &Connection, space: &str, parent: Option<i64>, name: &str) -> Place {
        create(c, space, "folder", parent, name, None).unwrap()
    }

    /// What a folder holds, as shown: its boards, then its folders, each by their order.
    fn shown(c: &Connection, space: &str, parent: Option<i64>) -> Vec<String> {
        let all = children(c, space, parent).unwrap();
        all.iter().filter(|p| p.kind == "board").chain(all.iter().filter(|p| p.kind == "folder")).map(|p| p.name.clone()).collect()
    }

    #[test]
    fn names_are_trimmed_needed_and_folders_never_share_one() {
        let c = temp_db();
        let clients = folder(&c, "work", None, "  Clients ");
        assert_eq!(clients.name, "Clients");
        assert!(create(&c, "work", "board", None, "   ", None).is_err(), "a name is needed");
        // Never two folders of one name, whatever the letter case. Boards' may repeat, but for the
        // main board's at the top level.
        assert!(create(&c, "work", "folder", None, "CLIENTS", None).is_err());
        board(&c, "work", None, "clients");
        board(&c, "work", None, "clients");
        assert!(create(&c, "work", "board", None, "work", None).is_err());
        // In another folder, or the other space, the name is free.
        folder(&c, "work", Some(clients.id), "Clients");
        board(&c, "work", Some(clients.id), "Clients");
        board(&c, "personal", None, "Clients");
        let acme = board(&c, "work", None, "Acme");
        assert_eq!(rename(&c, acme.id, "Clients", None).unwrap().name, "Clients");
        assert!(rename(&c, acme.id, "Travail", None).is_err());
        let admin = folder(&c, "work", None, "Admin");
        assert!(rename(&c, admin.id, "Clients", None).is_err());
        assert_eq!(rename(&c, acme.id, " ACME ", None).unwrap().name, "ACME", "its own name in other letters");
        assert!(rename(&c, acme.id, "", None).is_err());
        // A folder moved into one that has its name already: refused. A board goes.
        folder(&c, "work", Some(clients.id), "ADMIN");
        assert!(move_to(&c, admin.id, Some(clients.id), None).is_err());
        assert_eq!(get(&c, admin.id).unwrap().parent_id, None);
        board(&c, "work", Some(clients.id), "Acme");
        assert_eq!(move_to(&c, acme.id, Some(clients.id), None).unwrap().parent_id, Some(clients.id));
    }

    #[test]
    fn a_place_goes_only_into_a_folder_of_its_space_and_never_into_itself() {
        let c = temp_db();
        let clients = folder(&c, "work", None, "Clients");
        let acme = folder(&c, "work", Some(clients.id), "Acme");
        let site = board(&c, "work", Some(acme.id), "Website");
        let home = folder(&c, "personal", None, "Home");
        assert!(create(&c, "work", "board", Some(home.id), "Trip", None).is_err(), "a folder of the other space");
        assert!(create(&c, "work", "board", Some(site.id), "Inside a board", None).is_err(), "a board holds no places");
        assert!(create(&c, "work", "board", Some(999), "Nowhere", None).is_err());
        assert!(create(&c, "elsewhere", "board", None, "X", None).is_err());
        assert!(create(&c, "work", "note", None, "X", None).is_err());
        assert!(move_to(&c, clients.id, Some(clients.id), None).is_err(), "into itself");
        assert!(move_to(&c, clients.id, Some(acme.id), None).is_err(), "into one inside it");
        assert!(move_to(&c, site.id, Some(home.id), None).is_err(), "into the other space");
        // Up to the top: its contents go with it.
        let moved = move_to(&c, acme.id, None, None).unwrap();
        assert_eq!(moved.parent_id, None);
        assert_eq!(get(&c, site.id).unwrap().parent_id, Some(acme.id));
        assert_eq!(moved.sort, 1.0, "after the last folder there");
        assert_eq!(move_to(&c, acme.id, None, Some(-1.0)).unwrap().sort, -1.0);
        assert_eq!(move_to(&c, acme.id, Some(clients.id), Some(4.0)).unwrap().parent_id, Some(clients.id));
    }

    #[test]
    fn boards_come_first_then_folders_each_by_their_order() {
        let c = temp_db();
        folder(&c, "work", None, "Clients");
        board(&c, "work", None, "Workshops");
        folder(&c, "work", None, "Admin");
        board(&c, "work", None, "Ideas");
        assert_eq!(shown(&c, "work", None), ["Workshops", "Ideas", "Clients", "Admin"]);
        // Each kind numbered on its own.
        let all = children(&c, "work", None).unwrap();
        let sort = |n: &str| all.iter().find(|p| p.name == n).unwrap().sort;
        assert_eq!((sort("Clients"), sort("Admin"), sort("Workshops"), sort("Ideas")), (0.0, 1.0, 0.0, 1.0));
    }

    #[test]
    fn a_deleted_board_s_notes_go_to_the_main_board_and_come_back_with_undo() {
        let mut c = temp_db();
        let acme = board(&c, "work", None, "Acme");
        let other = board(&c, "work", None, "Other");
        let a = db::create_note_on(&c, "Site", "work", "soft", "Sky", Some(acme.id)).unwrap();
        let b = db::create_note_on(&c, "Invoices", "work", "soft", "Sage", Some(acme.id)).unwrap();
        let elsewhere = db::create_note_on(&c, "Elsewhere", "work", "soft", "Sage", Some(other.id)).unwrap();
        // An archived one goes too, and keeps its board while archived.
        let old = db::update_note(&c, &Note { archived: true, ..b.clone() }).unwrap();
        assert_eq!(old.board_id, Some(acme.id));
        let gone = delete(&c, acme.id).unwrap();
        assert_eq!(gone.notes, vec![a.id, b.id]);
        assert!(get(&c, acme.id).is_err());
        assert_eq!(db::get_note(&c, a.id).unwrap().board_id, None);
        assert_eq!(db::get_note(&c, b.id).unwrap().board_id, None);
        assert_eq!(db::get_note(&c, elsewhere.id).unwrap().board_id, Some(other.id));
        assert_eq!(db::note_count(&c), 3, "no note lost");
        // A board made meanwhile never gets its id.
        let fresh = board(&c, "work", None, "Fresh");
        assert!(fresh.id > acme.id);
        // Undo: the same board, the same id, its notes back on it.
        put_back(&c, &gone).unwrap();
        assert_eq!(get(&c, acme.id).unwrap(), acme);
        assert_eq!(db::get_note(&c, a.id).unwrap().board_id, Some(acme.id));
        assert_eq!(db::get_note(&c, b.id).unwrap().board_id, Some(acme.id));
        // Redo, then Undo again.
        let again = delete(&c, acme.id).unwrap();
        assert_eq!(again, gone);
        put_back(&c, &again).unwrap();
        // A note deleted and brought back by Undo is on its board again; on the main board when
        // its board went meanwhile.
        let snap = db::load_all(&c).unwrap();
        assert_eq!(snap.places.len(), 3);
        let kept: Vec<Note> = snap.notes.iter().filter(|n| n.id == a.id).cloned().collect();
        db::delete_note(&c, a.id).unwrap();
        db::restore(&mut c, &kept, &[], &[]).unwrap();
        assert_eq!(db::get_note(&c, a.id).unwrap().board_id, Some(acme.id));
        db::delete_note(&c, a.id).unwrap();
        delete(&c, acme.id).unwrap();
        db::restore(&mut c, &kept, &[], &[]).unwrap();
        assert_eq!(db::get_note(&c, a.id).unwrap().board_id, None);
    }

    #[test]
    fn a_deleted_folder_s_contents_move_up_in_order_and_come_back_with_undo() {
        let c = temp_db();
        // Work: board Workshops; folders Admin, Clients (Beta Studio, Acme (Website, Invoices),
        // Admin), Zeta.
        let workshops = board(&c, "work", None, "Workshops");
        folder(&c, "work", None, "Admin");
        let clients = folder(&c, "work", None, "Clients");
        let zeta = folder(&c, "work", None, "Zeta");
        let beta = board(&c, "work", Some(clients.id), "Beta Studio");
        let workshops2 = board(&c, "work", Some(clients.id), "workshops");
        let acme = folder(&c, "work", Some(clients.id), "Acme");
        let admin2 = folder(&c, "work", Some(clients.id), "ADMIN");
        let website = board(&c, "work", Some(acme.id), "Website");
        let note = db::create_note_on(&c, "Home page", "work", "soft", "Sky", Some(website.id)).unwrap();
        let before = list(&c).unwrap();
        let gone = delete(&c, clients.id).unwrap();
        assert!(get(&c, clients.id).is_err());
        assert!(gone.notes.is_empty());
        // Its boards after the boards there; its folders in its place among the folders; one whose
        // name another folder has there takes "(2)".
        assert_eq!(shown(&c, "work", None), ["Workshops", "Beta Studio", "workshops", "Admin", "Acme", "ADMIN (2)", "Zeta"]);
        assert_eq!(get(&c, workshops.id).unwrap().name, "Workshops", "those already there keep their names");
        assert_eq!(get(&c, beta.id).unwrap().parent_id, None);
        assert_eq!(get(&c, workshops2.id).unwrap().name, "workshops");
        assert_eq!(get(&c, admin2.id).unwrap().name, "ADMIN (2)");
        assert_eq!(get(&c, zeta.id).unwrap().parent_id, None);
        // What was inside its folders stays inside them, with its notes.
        assert_eq!(get(&c, website.id).unwrap().parent_id, Some(acme.id));
        assert_eq!(db::get_note(&c, note.id).unwrap().board_id, Some(website.id));
        // Undo: everything as it was, ids and all.
        put_back(&c, &gone).unwrap();
        assert_eq!(list(&c).unwrap(), before);
        // A nested one moves up into its folder, not to the top.
        let gone = delete(&c, acme.id).unwrap();
        assert_eq!(get(&c, website.id).unwrap().parent_id, Some(clients.id));
        assert_eq!(shown(&c, "work", Some(clients.id)), ["Beta Studio", "workshops", "Website", "ADMIN"]);
        put_back(&c, &gone).unwrap();
        assert_eq!(list(&c).unwrap(), before);
    }

    #[test]
    fn free_names_count_up_from_2() {
        let taken = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(free_name(&taken(&["Website"]), "Acme"), "Acme");
        assert_eq!(free_name(&taken(&["acme"]), "Acme"), "Acme (2)");
        assert_eq!(free_name(&taken(&["Acme", "ACME (2)", "Acme (3)"]), "Acme"), "Acme (4)");
        assert!(same_name("Écoles", "écoles"));
    }

    #[test]
    fn a_note_goes_on_a_board_and_with_it_to_its_space() {
        let c = temp_db();
        let inbox = crate::ensure_inbox(&c, "work").unwrap();
        let personal_inbox = crate::ensure_inbox(&c, "personal").unwrap();
        let site = board(&c, "work", None, "Website");
        let trip = board(&c, "personal", None, "Trip");
        let clients = folder(&c, "work", None, "Clients");
        let n = db::create_note(&c, "Home page", "work", "soft", "Sky").unwrap();
        assert_eq!(set_note_board(&c, n.id, Some(site.id)).unwrap().board_id, Some(site.id));
        // A board of the other space takes it there.
        let moved = set_note_board(&c, n.id, Some(trip.id)).unwrap();
        assert_eq!((moved.space.as_str(), moved.board_id), ("personal", Some(trip.id)));
        // Moved to the other space with the space change: on that space's main board.
        let back = db::update_note(&c, &Note { space: "work".into(), ..moved.clone() }).unwrap();
        assert_eq!((back.space.as_str(), back.board_id), ("work", None));
        // Never on a folder, nor on a board that's gone; never the Inbox.
        assert!(set_note_board(&c, n.id, Some(clients.id)).is_err());
        assert!(set_note_board(&c, n.id, Some(999)).is_err());
        assert!(set_note_board(&c, inbox, Some(site.id)).is_err());
        assert_eq!(db::get_note(&c, inbox).unwrap().board_id, None);
        // A board given with a save that isn't one of its space: the main board.
        let saved = db::update_note(&c, &Note { board_id: Some(trip.id), ..back.clone() }).unwrap();
        assert_eq!(saved.board_id, None);
        assert_eq!(db::update_note(&c, &Note { board_id: Some(clients.id), ..back.clone() }).unwrap().board_id, None);
        // Back to the main board.
        set_note_board(&c, n.id, Some(site.id)).unwrap();
        assert_eq!(set_note_board(&c, n.id, None).unwrap().board_id, None);
        // A new note made on a board, or on one of the other space (the main board then).
        assert_eq!(db::create_note_on(&c, "On it", "work", "soft", "Sky", Some(site.id)).unwrap().board_id, Some(site.id));
        assert_eq!(db::create_note_on(&c, "Not there", "work", "soft", "Sky", Some(trip.id)).unwrap().board_id, None);
        // A second note called "Inbox" taken to the other space, where the Inbox is gone: it is
        // that space's Inbox now, off the board.
        db::delete_note(&c, personal_inbox).unwrap();
        let second = db::create_note(&c, "Inbox", "work", "soft", "Butter").unwrap();
        let became = set_note_board(&c, second.id, Some(trip.id)).unwrap();
        // (Its board kept: the board shows the Inbox off it.)
        assert_eq!((became.space.as_str(), became.board_id), ("personal", Some(trip.id)));
        assert_eq!(db::inbox_of(&c, "personal").unwrap(), Some(second.id));
    }

    #[test]
    fn archived_notes_keep_their_board_and_come_back_to_it_or_to_the_main_board() {
        let c = temp_db();
        let site = board(&c, "work", None, "Website");
        let other = board(&c, "work", None, "Other");
        let a = db::create_note_on(&c, "Kept", "work", "soft", "Sky", Some(site.id)).unwrap();
        let b = db::create_note_on(&c, "Orphan", "work", "soft", "Sky", Some(other.id)).unwrap();
        let a = db::update_note(&c, &Note { archived: true, ..a }).unwrap();
        let b = db::update_note(&c, &Note { archived: true, ..b }).unwrap();
        assert_eq!((a.board_id, b.board_id), (Some(site.id), Some(other.id)));
        delete(&c, other.id).unwrap();
        // Out of the archive (the page sends the note as it had it, board and all).
        let a = db::update_note(&c, &Note { archived: false, ..a }).unwrap();
        let b = db::update_note(&c, &Note { archived: false, ..b }).unwrap();
        assert_eq!(a.board_id, Some(site.id), "back on its board");
        assert_eq!(b.board_id, None, "its board is gone: the main board");
    }

    #[test]
    fn notes_files_with_boards_pointing_nowhere_are_tidied_at_the_start() {
        let dir = std::env::temp_dir().join(format!("dobo-places-tidy-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("ztodo.sqlite");
        let (site, trip, n1, n2, n3, n4, inbox, f1, f2, lone) = {
            let c = db::open(&path).unwrap();
            let site = board(&c, "work", None, "Website");
            let trip = board(&c, "personal", None, "Trip");
            let f1 = folder(&c, "work", None, "Loop A");
            let f2 = folder(&c, "work", Some(f1.id), "Loop B");
            let lone = board(&c, "work", Some(f1.id), "Lone");
            // Its name at the top already: Lone, moved up, keeps it (boards' may repeat).
            board(&c, "work", None, "lone");
            let n1 = db::create_note_on(&c, "On a board", "work", "soft", "Sky", Some(site.id)).unwrap();
            let n2 = db::create_note(&c, "Nowhere", "work", "soft", "Sky").unwrap();
            let n3 = db::create_note(&c, "Other space", "work", "soft", "Sky").unwrap();
            let n4 = db::create_note(&c, "On a folder (a newer Dobo's?)", "work", "soft", "Sky").unwrap();
            let inbox = crate::ensure_inbox(&c, "work").unwrap();
            // As an odd file (or an older Dobo, not knowing boards) could leave them.
            c.execute_batch(&format!(
                "UPDATE notes SET board_id = 999 WHERE id = {};
                 UPDATE notes SET board_id = {} WHERE id = {};
                 UPDATE notes SET board_id = {} WHERE id = {};
                 UPDATE notes SET board_id = {} WHERE id = {};
                 UPDATE places SET parent_id = {} WHERE id = {};
                 UPDATE places SET parent_id = 777 WHERE id = {};",
                n2.id, trip.id, n3.id, f1.id, n4.id, site.id, inbox, f2.id, f1.id, lone.id
            ))
            .unwrap();
            (site, trip, n1, n2, n3, n4, inbox, f1, f2, lone)
        };
        // Every start: the same, nothing lost.
        for _ in 0..3 {
            let c = db::open(&path).unwrap();
            let board_of = |id: i64| db::get_note(&c, id).unwrap().board_id;
            assert_eq!(board_of(n1.id), Some(site.id));
            assert_eq!((board_of(n2.id), board_of(n3.id)), (None, None));
            // The Inbox keeps its board: shown off it by the board (never changed here).
            assert_eq!(board_of(inbox), Some(site.id));
            // A place of its space, of whatever kind, is left as it is (it shows on the main
            // board here: places.ts).
            assert_eq!(board_of(n4.id), Some(f1.id));
            assert_eq!(db::note_count(&c), 5);
            assert_eq!(get(&c, lone.id).unwrap().parent_id, None);
            assert_eq!(get(&c, lone.id).unwrap().name, "Lone");
            // The loop is broken where it costs least: its lowest id at the top, the other still
            // inside it.
            assert_eq!((get(&c, f1.id).unwrap().parent_id, get(&c, f2.id).unwrap().parent_id), (None, Some(f1.id)));
            assert_eq!((get(&c, f1.id).unwrap().name.as_str(), get(&c, f2.id).unwrap().name.as_str()), ("Loop A", "Loop B"));
            assert_eq!(list(&c).unwrap().len(), 6);
            assert_eq!(get(&c, trip.id).unwrap().space, "personal");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A file from a newer Dobo, with a place of a kind this one doesn't know (a "smart" board),
    /// a board inside it, and notes on both: every start leaves them exactly as they are, a save
    /// of such a note keeps its place, and this version never changes those places.
    #[test]
    fn a_newer_dobos_places_are_left_as_they_are() {
        let dir = std::env::temp_dir().join(format!("dobo-places-newer-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("ztodo.sqlite");
        let (smart, inner, a, b) = {
            let c = db::open(&path).unwrap();
            c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'smart', NULL, 'Due soon', 0, 1)", []).unwrap();
            let smart = c.last_insert_rowid();
            c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', ?1, 'Inside', 0, 1)", [smart]).unwrap();
            let inner = c.last_insert_rowid();
            let a = db::create_note(&c, "On the smart board", "work", "soft", "Sky").unwrap();
            let b = db::create_note(&c, "On the board inside", "work", "soft", "Sky").unwrap();
            c.execute("UPDATE notes SET board_id = ?2 WHERE id = ?1", [a.id, smart]).unwrap();
            c.execute("UPDATE notes SET board_id = ?2 WHERE id = ?1", [b.id, inner]).unwrap();
            (smart, inner, a, b)
        };
        let before = list(&db::open(&path).unwrap()).unwrap();
        for _ in 0..3 {
            let c = db::open(&path).unwrap();
            assert_eq!(list(&c).unwrap(), before);
            assert_eq!(get(&c, smart).unwrap().kind, "smart");
            assert_eq!(get(&c, inner).unwrap().parent_id, Some(smart));
            assert_eq!(db::get_note(&c, a.id).unwrap().board_id, Some(smart));
            assert_eq!(db::get_note(&c, b.id).unwrap().board_id, Some(inner));
        }
        let c = db::open(&path).unwrap();
        // A change to such a note (its colour) keeps its place. Moving a note onto one is
        // refused; an Undo (update_note) may put a note back on it, never on a folder.
        let saved = db::update_note(&c, &Note { color: "Sage".into(), ..db::get_note(&c, a.id).unwrap() }).unwrap();
        assert_eq!(saved.board_id, Some(smart));
        let other = db::create_note(&c, "Elsewhere", "work", "soft", "Sky").unwrap();
        assert!(set_note_board(&c, other.id, Some(smart)).is_err());
        let off = set_note_board(&c, a.id, None).unwrap();
        assert_eq!(off.board_id, None);
        assert_eq!(db::update_note(&c, &Note { board_id: Some(smart), ..off.clone() }).unwrap().board_id, Some(smart), "Undo puts it back");
        let folder = create(&c, "work", "folder", None, "Shelf", None).unwrap();
        assert_eq!(db::update_note(&c, &Note { board_id: Some(folder.id), ..other.clone() }).unwrap().board_id, None, "never on a folder");
        assert_eq!(db::update_note(&c, &Note { space: "personal".into(), board_id: Some(smart), ..other.clone() }).unwrap().board_id, None, "nor on the other space's");
        delete(&c, folder.id).unwrap();
        // Undo of a deleted note puts it back on it.
        let kept = db::get_note(&c, a.id).unwrap();
        db::delete_note(&c, a.id).unwrap();
        let mut c = c;
        db::restore(&mut c, std::slice::from_ref(&kept), &[], &[]).unwrap();
        assert_eq!(db::get_note(&c, a.id).unwrap().board_id, Some(smart));
        // Never renamed, moved or deleted by this version; never a new one of its kind.
        assert!(rename(&c, smart, "Mine", None).is_err());
        assert!(move_to(&c, smart, None, Some(4.0)).is_err());
        assert!(delete(&c, smart).is_err());
        assert!(create(&c, "work", "smart", None, "Mine", None).is_err());
        assert!(create(&c, "work", "board", Some(smart), "Mine", None).is_err(), "not a folder");
        assert_eq!(list(&c).unwrap(), before);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A folder deleted with a newer Dobo's place in it: that place goes up with the rest (its own
    /// order and kind kept, a free name if needed), and comes back with Undo.
    #[test]
    fn a_newer_dobos_place_in_a_deleted_folder_goes_up_with_the_rest() {
        let c = temp_db();
        let clients = folder(&c, "work", None, "Clients");
        board(&c, "work", None, "Due soon");
        c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'smart', ?1, 'due soon', 7, 1)", [clients.id]).unwrap();
        let smart = c.last_insert_rowid();
        let before = list(&c).unwrap();
        let gone = delete(&c, clients.id).unwrap();
        let p = get(&c, smart).unwrap();
        assert_eq!((p.parent_id, p.kind.as_str(), p.sort, p.name.as_str()), (None, "smart", 7.0, "due soon"));
        put_back(&c, &gone).unwrap();
        assert_eq!(list(&c).unwrap(), before);
    }

    /// Undo of a delete leaves alone what changed since: a note of the board put on another board
    /// or taken to the other space stays there; a place it had moved, deleted since, stays gone.
    #[test]
    fn undo_of_a_delete_leaves_what_changed_since() {
        let c = temp_db();
        let site = board(&c, "work", None, "Website");
        let other = board(&c, "work", None, "Other");
        let trip = board(&c, "personal", None, "Trip");
        let a = db::create_note_on(&c, "A", "work", "soft", "Sky", Some(site.id)).unwrap();
        let b = db::create_note_on(&c, "B", "work", "soft", "Sky", Some(site.id)).unwrap();
        let d = db::create_note_on(&c, "D", "work", "soft", "Sky", Some(site.id)).unwrap();
        let gone = delete(&c, site.id).unwrap();
        set_note_board(&c, a.id, Some(other.id)).unwrap();
        set_note_board(&c, b.id, Some(trip.id)).unwrap();
        put_back(&c, &gone).unwrap();
        assert_eq!(db::get_note(&c, a.id).unwrap().board_id, Some(other.id));
        assert_eq!((db::get_note(&c, b.id).unwrap().space.as_str(), db::get_note(&c, b.id).unwrap().board_id), ("personal", Some(trip.id)));
        assert_eq!(db::get_note(&c, d.id).unwrap().board_id, Some(site.id));
        // A folder whose board, moved up by the delete, was deleted since.
        let clients = folder(&c, "work", None, "Clients");
        let beta = board(&c, "work", Some(clients.id), "Beta");
        let gone = delete(&c, clients.id).unwrap();
        delete(&c, beta.id).unwrap();
        put_back(&c, &gone).unwrap();
        assert!(get(&c, beta.id).is_err(), "never made again by the Undo");
        assert_eq!(get(&c, clients.id).unwrap(), clients);
    }

    /// A tree as Dobo makes it, nested, opened again and again: exactly as it was.
    #[test]
    fn a_whole_tree_is_left_as_it_is_at_every_start() {
        let dir = std::env::temp_dir().join(format!("dobo-places-whole-{}", crate::db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("ztodo.sqlite");
        let notes = {
            let c = db::open(&path).unwrap();
            let clients = folder(&c, "work", None, "Clients");
            let acme = folder(&c, "work", Some(clients.id), "Acme");
            let deep = folder(&c, "work", Some(acme.id), "Deep");
            let site = board(&c, "work", Some(deep.id), "Website");
            board(&c, "work", Some(clients.id), "Beta");
            let home = folder(&c, "personal", None, "Home");
            let trip = board(&c, "personal", Some(home.id), "Trip");
            vec![
                db::create_note_on(&c, "Site", "work", "soft", "Sky", Some(site.id)).unwrap(),
                db::create_note_on(&c, "Trip", "personal", "soft", "Sky", Some(trip.id)).unwrap(),
            ]
        };
        let before = list(&db::open(&path).unwrap()).unwrap();
        for _ in 0..3 {
            let c = db::open(&path).unwrap();
            assert_eq!(list(&c).unwrap(), before);
            for n in &notes {
                assert_eq!(db::get_note(&c, n.id).unwrap().board_id, n.board_id);
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A place whose row isn't of the types Dobo keeps (a damaged, hand-edited or foreign file)
    /// never stops the notes loading: read as it can be, or left out (audit 1.3.0, data #1).
    #[test]
    fn a_badly_typed_place_never_stops_the_notes_loading() {
        let c = temp_db();
        let site = board(&c, "work", None, "Website");
        let n = db::create_note_on(&c, "Home page", "work", "soft", "Sky", Some(site.id)).unwrap();
        c.execute("UPDATE places SET sort = 'x', created_at = 'then' WHERE id = ?1", [site.id]).unwrap();
        c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', NULL, 'Text sort', '3', 1)", []).unwrap();
        // (NOT NULL in Dobo's own table: a foreign one may have none.)
        c.execute_batch(
            "CREATE TABLE p2 (id INTEGER PRIMARY KEY AUTOINCREMENT, space, kind, parent_id, name, sort, created_at);
             INSERT INTO p2 SELECT * FROM places; DROP INDEX places_parent; DROP TABLE places; ALTER TABLE p2 RENAME TO places;
             INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', NULL, NULL, 0, 1);
             INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', NULL, x'4142', 2.5, 1.5);",
        )
        .unwrap();
        tidy(&c).unwrap();
        let all = db::load_all(&c).unwrap();
        assert_eq!(all.notes.len(), 1);
        assert_eq!(all.notes[0].board_id, Some(n.board_id.unwrap()), "keeps its board");
        let names: Vec<(&str, f64)> = all.places.iter().map(|p| (p.name.as_str(), p.sort)).collect();
        assert!(names.contains(&("Website", 0.0)) && names.contains(&("Text sort", 3.0)) && names.contains(&("AB", 2.5)), "{names:?}");
        assert_eq!(all.places.len(), 3, "the one without a name left out");
    }

    /// Names: no longer than the page's field takes; a longer one from a file is cut at the
    /// start, with a free name (audit 1.3.0, backup #3).
    #[test]
    fn names_are_never_longer_than_the_board_can_show() {
        let c = temp_db();
        let long = "x".repeat(NAME_MAX + 1);
        assert!(create(&c, "work", "board", None, &long, None).is_err());
        assert!(create(&c, "work", "board", None, &"é".repeat(NAME_MAX), None).is_ok(), "characters, not bytes");
        let b = board(&c, "work", None, "Fine");
        assert!(rename(&c, b.id, &long, None).is_err());
        let huge = "y".repeat(5000);
        c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', NULL, ?1, 0, 1)", [&"y".repeat(NAME_KEPT_MAX)]).unwrap();
        c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', NULL, ?1, 0, 1)", [&huge]).unwrap();
        let id = c.last_insert_rowid();
        tidy(&c).unwrap();
        assert_eq!(get(&c, id).unwrap().name, "y".repeat(NAME_KEPT_MAX));
    }

    /// The tidy is linear: thousands of clashing names, a deep chain and a long loop (only a
    /// crafted file has them) never hold the start back (audit 1.3.0, backup #2).
    #[test]
    fn the_tidy_is_quick_on_odd_files() {
        let c = temp_db();
        c.execute_batch(
            "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000)
               INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) SELECT i, 'work', 'folder', 99999, 'A', 0, 1 FROM n;
             WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000)
               INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) SELECT 10000 + i, 'work', 'folder', CASE WHEN i = 1 THEN NULL ELSE 10000 + i - 1 END, 'C' || i, 0, 1 FROM n;
             WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000)
               INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) SELECT 20000 + i, 'work', 'folder', CASE WHEN i = 2000 THEN 20001 ELSE 20000 + i + 1 END, 'L' || i, 0, 1 FROM n;",
        )
        .unwrap();
        let (done, took) = crate::quick::work(|| tidy(&c));
        done.unwrap();
        assert!(took < std::time::Duration::from_secs(12), "took {took:?}");
        let all = list(&c).unwrap();
        let top_a = all.iter().filter(|p| p.parent_id.is_none() && (p.name == "A" || p.name.starts_with("A ("))).count();
        assert_eq!(top_a, 2000, "every orphan at the top");
        let mut names: Vec<String> = all.iter().filter(|p| p.parent_id.is_none()).map(|p| p.name.to_lowercase()).collect();
        let n = names.len();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), n, "no two names the same at the top");
        // The chain is whole; of the loop only its lowest id went up.
        assert_eq!(get(&c, 12000).unwrap().parent_id, Some(11999));
        assert_eq!(get(&c, 20001).unwrap().parent_id, None);
        assert!(all.iter().filter(|p| p.id > 20001).all(|p| p.parent_id == Some(if p.id == 22000 { 20001 } else { p.id + 1 })));
        // Twice: nothing more changes.
        tidy(&c).unwrap();
        assert_eq!(list(&c).unwrap(), all);
    }

    /// A delete never leaves a place pointing at nothing: a newer Dobo's place inside a board, and
    /// one of the other space (a damaged file), go up a level; Undo puts them back (audit 1.3.0,
    /// data #5).
    #[test]
    fn a_delete_lifts_whatever_was_inside() {
        let c = temp_db();
        let clients = folder(&c, "work", None, "Clients");
        let site = board(&c, "work", Some(clients.id), "Website");
        c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('work', 'board', ?1, 'Sub', 0, 1)", [site.id]).unwrap();
        let sub = c.last_insert_rowid();
        let home = folder(&c, "personal", None, "Home");
        board(&c, "personal", None, "Odd");
        c.execute("INSERT INTO places (space, kind, parent_id, name, sort, created_at) VALUES ('personal', 'board', ?1, 'Odd', 0, 1)", [clients.id]).unwrap();
        let odd = c.last_insert_rowid();
        let before = list(&c).unwrap();
        let gone = delete(&c, site.id).unwrap();
        assert_eq!(get(&c, sub).unwrap().parent_id, Some(clients.id), "up into the board's folder");
        put_back(&c, &gone).unwrap();
        assert_eq!(list(&c).unwrap(), before);
        let gone = delete(&c, clients.id).unwrap();
        let p = get(&c, odd).unwrap();
        assert_eq!((p.parent_id, p.name.as_str()), (None, "Odd"), "to its own space's top level");
        put_back(&c, &gone).unwrap();
        assert_eq!(list(&c).unwrap(), before);
        let _ = home;
    }

    /// The shared tree (places.cases.json), as the board's tests make it.
    fn shared_tree(cases: &serde_json::Value) -> Connection {
        let c = temp_db();
        for p in cases["places"].as_array().unwrap() {
            c.execute(
                "INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)",
                params![p["id"].as_i64(), p["space"].as_str(), p["kind"].as_str(), p["parent_id"].as_i64(), p["name"].as_str(), p["sort"].as_f64()],
            )
            .unwrap();
        }
        c
    }

    /// What may be made, renamed and moved where: the same as on the board (places.cases.json
    /// `names`, also read by places.test.ts).
    #[test]
    fn names_and_folders_follow_the_same_rules_as_on_the_board() {
        let cases: serde_json::Value = serde_json::from_str(include_str!("../../src/lib/places.cases.json")).unwrap();
        for case in cases["names"].as_array().unwrap() {
            let c = shared_tree(&cases);
            let name = case["name"].as_str().unwrap_or("");
            let ok = match case["do"].as_str().unwrap() {
                "create" => create(&c, case["space"].as_str().unwrap(), case["kind"].as_str().unwrap_or("board"), case["parent"].as_i64(), name, None).is_ok(),
                "rename" => rename(&c, case["id"].as_i64().unwrap(), name, None).is_ok(),
                _ => move_to(&c, case["id"].as_i64().unwrap(), case["parent"].as_i64(), None).is_ok(),
            };
            assert_eq!(ok, case["ok"].as_bool().unwrap(), "{case}");
        }
    }

    /// The start's tidy: the same as the board's mock (places.cases.json `tidy`, also read by
    /// places.test.ts `tidyPlaces`).
    #[test]
    fn the_tidy_is_the_same_as_on_the_board() {
        let cases: serde_json::Value = serde_json::from_str(include_str!("../../src/lib/places.cases.json")).unwrap();
        for case in cases["tidy"].as_array().unwrap() {
            let c = temp_db();
            for p in case["places"].as_array().unwrap() {
                c.execute(
                    "INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)",
                    params![p[0].as_i64(), p[1].as_str(), p[2].as_str(), p[3].as_i64(), p[4].as_str()],
                )
                .unwrap();
            }
            tidy(&c).unwrap();
            let mut after: Vec<serde_json::Value> = list(&c).unwrap().into_iter().map(|p| serde_json::json!([p.id, p.parent_id, p.name])).collect();
            after.sort_by_key(|v| v[0].as_i64());
            assert_eq!(serde_json::Value::Array(after), case["after"]);
        }
    }

    /// A place moved up to the top never takes the main board's name: two "Work" rows (fixes'
    /// audit F6). Inside a folder, the name is free.
    #[test]
    fn a_place_moved_up_never_takes_the_main_board_s_name() {
        let c = temp_db();
        let clients = folder(&c, "work", None, "Clients");
        let b = board(&c, "work", Some(clients.id), "Work");
        let t = board(&c, "work", Some(clients.id), "travail (x)");
        let before = list(&c).unwrap();
        let gone = delete(&c, clients.id).unwrap();
        assert_eq!(get(&c, b.id).unwrap().name, "Work (2)");
        assert_eq!(get(&c, t.id).unwrap().name, "travail (x)");
        assert!(move_to(&c, b.id, None, Some(9.0)).is_ok(), "it can be moved at the top");
        put_back(&c, &gone).unwrap();
        move_to(&c, b.id, Some(clients.id), Some(0.0)).unwrap();
        assert_eq!(list(&c).unwrap().iter().find(|p| p.id == b.id).unwrap().parent_id, before.iter().find(|p| p.id == b.id).unwrap().parent_id);
    }

    /// The same trees and deletes as the board's (src/lib/places.cases.json, also read by
    /// places.test.ts `withoutPlace`): the two can't drift apart.
    #[test]
    fn a_folder_deleted_moves_the_same_as_on_the_board() {
        let cases: serde_json::Value = serde_json::from_str(include_str!("../../src/lib/places.cases.json")).unwrap();
        for case in cases["cases"].as_array().unwrap() {
            let c = shared_tree(&cases);
            let id = case["delete"].as_i64().unwrap();
            let gone = delete(&c, id).unwrap();
            let mut after: Vec<serde_json::Value> =
                list(&c).unwrap().into_iter().map(|p| serde_json::json!([p.id, p.parent_id, p.name, p.sort as i64])).collect();
            after.sort_by_key(|v| v[0].as_i64());
            assert_eq!(serde_json::Value::Array(after), case["after"], "deleting {id}");
            let mut moved: Vec<i64> = gone.moved.iter().map(|p| p.id).collect();
            moved.sort_unstable();
            assert_eq!(serde_json::json!(moved), case["moved"], "deleting {id}");
        }
    }
}
