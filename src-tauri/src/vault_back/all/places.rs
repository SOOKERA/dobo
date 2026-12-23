// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.5.3 to 1.6.1's own places.rs: taken from git by take.mjs, never edited by hand.

use super::db::{self, Note, Place, Result, err, now_ms};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

const PLACE_COLS: &str =
    "id, CAST(space AS TEXT), CAST(kind AS TEXT), CAST(parent_id AS INTEGER), CAST(name AS TEXT), CAST(sort AS REAL), CAST(created_at AS INTEGER)";

pub const NAME_MAX: usize = 80;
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

fn readable(rows: impl Iterator<Item = rusqlite::Result<Place>>) -> Vec<Place> {
    rows.filter_map(|r| r.map_err(|e| eprintln!("A board or folder can’t be read, left out: {e}")).ok()).collect()
}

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

pub fn same_name(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

pub fn free_name(taken: &[String], name: &str) -> String {
    let used = |n: &str| taken.iter().any(|t| same_name(t, n));
    if !used(name) {
        return name.to_string();
    }
    (2..).map(|k| format!("{name} ({k})")).find(|n| !used(n)).unwrap_or_else(|| name.to_string())
}

fn known(kind: &str) -> bool {
    kind == "board" || kind == "folder"
}

fn get_known(conn: &Connection, id: i64) -> Result<Place> {
    let p = get(conn, id)?;
    if !known(&p.kind) {
        return Err(tr!("That was made by a newer Dobo: this one leaves it as it is.", "Ceci a été créé par une version plus récente de Dobo : celle-ci le laisse tel quel."));
    }
    Ok(p)
}

fn clash(name: &str) -> String {
    tr!("There’s already a board or folder called “{}” here.", "Il y a déjà un tableau ou un dossier appelé « {} » ici.", name)
}

fn children(conn: &Connection, space: &str, parent: Option<i64>) -> Result<Vec<Place>> {
    let mut st = conn.prepare(&format!("SELECT {PLACE_COLS} FROM places WHERE space = ?1 AND parent_id IS ?2 ORDER BY sort, id")).map_err(err)?;
    Ok(readable(st.query_map(params![space, parent], place_from_row).map_err(err)?))
}

fn main_name(space: &str, name: &str) -> bool {
    main_names(space).iter().any(|m| same_name(m, name))
}

fn main_names(space: &str) -> [&'static str; 2] {
    if space == "work" { ["Work", "Travail"] } else { ["Personal", "Perso"] }
}

fn names_there(space: &str, parent: Option<i64>, mut names: Vec<String>) -> Vec<String> {
    if parent.is_none() {
        names.extend(main_names(space).iter().map(|m| m.to_string()));
    }
    names
}

fn taken(conn: &Connection, space: &str, parent: Option<i64>, name: &str, except: Option<i64>) -> Result<bool> {
    if parent.is_none() && main_name(space, name) {
        return Ok(true);
    }
    Ok(children(conn, space, parent)?.iter().any(|p| Some(p.id) != except && same_name(&p.name, name)))
}

pub fn inside(conn: &Connection, id: i64) -> Result<Vec<i64>> {
    let mut st = conn
        .prepare("WITH RECURSIVE sub(id) AS (SELECT ?1 UNION SELECT p.id FROM places p JOIN sub ON p.parent_id = sub.id) SELECT id FROM sub WHERE id != ?1")
        .map_err(err)?;
    st.query_map([id], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}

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

fn sort_at_end(conn: &Connection, space: &str, parent: Option<i64>, kind: &str) -> Result<f64> {
    let max: Option<f64> = conn
        .query_row("SELECT MAX(sort) FROM places WHERE space = ?1 AND parent_id IS ?2 AND kind = ?3", params![space, parent, kind], |r| r.get(0))
        .map_err(err)?;
    Ok(max.map(|m| m + 1.0).unwrap_or(0.0))
}

pub fn create(conn: &Connection, space: &str, kind: &str, parent: Option<i64>, name: &str, sort: Option<f64>) -> Result<Place> {
    if space != "work" && space != "personal" {
        return Err(tr!("There’s no space called “{}”.", "Il n’y a pas d’espace appelé « {} ».", space));
    }
    if !known(kind) {
        return Err(tr!("Dobo makes only boards and folders, not “{}”.", "Dobo ne crée que des tableaux et des dossiers, pas « {} ».", kind));
    }
    let name = clean_name(name)?;
    check_parent(conn, space, parent, None)?;
    if taken(conn, space, parent, &name, None)? {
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

pub fn rename(conn: &Connection, id: i64, name: &str) -> Result<Place> {
    let p = get_known(conn, id)?;
    let name = clean_name(name)?;
    if taken(conn, &p.space, p.parent_id, &name, Some(id))? {
        return Err(clash(&name));
    }
    conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![id, name]).map_err(err)?;
    get(conn, id)
}

pub fn move_to(conn: &Connection, id: i64, parent: Option<i64>, sort: Option<f64>) -> Result<Place> {
    let p = get_known(conn, id)?;
    check_parent(conn, &p.space, parent, Some(id))?;
    if taken(conn, &p.space, parent, &p.name, Some(id))? {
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

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Deleted {
    pub place: Place,
    pub moved: Vec<Place>,
    pub notes: Vec<i64>,
}

pub fn delete(conn: &Connection, id: i64) -> Result<Deleted> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let place = get_known(conn, id)?;
    let mut notes = Vec::new();
    let mut moved = Vec::new();
    if place.kind == "board" {
        let mut st = conn.prepare("SELECT id FROM notes WHERE board_id = ?1 ORDER BY id").map_err(err)?;
        notes = st.query_map([id], |r| r.get(0)).map_err(err)?.collect::<rusqlite::Result<Vec<i64>>>().map_err(err)?;
        conn.execute("UPDATE notes SET board_id = NULL WHERE board_id = ?1", [id]).map_err(err)?;
    } else {
        let up = place.parent_id;
        let inner = children(conn, &place.space, Some(id))?;
        let around: Vec<Place> = children(conn, &place.space, up)?.into_iter().filter(|p| p.id != id).collect();
        let mut names: Vec<String> = names_there(&place.space, up, around.iter().map(|p| p.name.clone()).collect());
        let mut renamed = std::collections::HashMap::new();
        for c in &inner {
            let n = free_name(&names, &c.name);
            names.push(n.clone());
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
        for p in inner.into_iter().filter(|p| !known(&p.kind)) {
            let name = renamed.get(&p.id).cloned().unwrap_or_else(|| p.name.clone());
            conn.execute("UPDATE places SET parent_id = ?2, name = ?3 WHERE id = ?1", params![p.id, up, name]).map_err(err)?;
            moved.push(p);
        }
    }
    let mut st = conn.prepare(&format!("SELECT {PLACE_COLS} FROM places WHERE parent_id = ?1 ORDER BY sort, id")).map_err(err)?;
    let left = readable(st.query_map([id], place_from_row).map_err(err)?);
    drop(st);
    for p in left {
        let to = if p.space == place.space { place.parent_id } else { None };
        let names = names_there(&p.space, to, children(conn, &p.space, to)?.into_iter().filter(|x| x.id != p.id && x.id != id).map(|x| x.name).collect());
        let name = free_name(&names, &p.name);
        conn.execute("UPDATE places SET parent_id = ?2, name = ?3 WHERE id = ?1", params![p.id, to, name]).map_err(err)?;
        moved.push(p);
    }
    conn.execute("DELETE FROM places WHERE id = ?1", [id]).map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(Deleted { place, moved, notes })
}

pub fn put_back(conn: &Connection, d: &Deleted) -> Result<()> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let p = &d.place;
    for m in &d.moved {
        conn.execute("UPDATE places SET parent_id = ?2, name = ?3, sort = ?4 WHERE id = ?1 AND space = ?5", params![m.id, m.parent_id, m.name, m.sort, m.space])
            .map_err(err)?;
    }
    let parent = p.parent_id.filter(|_| check_parent(conn, &p.space, p.parent_id, None).is_ok());
    let names = names_there(&p.space, parent, children(conn, &p.space, parent)?.into_iter().filter(|x| x.id != p.id).map(|x| x.name).collect());
    conn.execute(
        "INSERT INTO places (id, space, kind, parent_id, name, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET space = excluded.space, kind = excluded.kind, parent_id = excluded.parent_id, name = excluded.name,
            sort = excluded.sort, created_at = excluded.created_at",
        params![p.id, p.space, p.kind, parent, free_name(&names, &p.name), p.sort, p.created_at],
    )
    .map_err(err)?;
    if p.kind == "board" {
        for n in &d.notes {
            conn.execute("UPDATE notes SET board_id = ?2 WHERE id = ?1 AND board_id IS NULL AND space = ?3", params![n, p.id, p.space]).map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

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
    let mut top: HashMap<&str, HashMap<String, usize>> = HashMap::new();
    for p in all.iter().filter(|p| p.parent_id.is_none() || up.contains(&p.id)) {
        *top.entry(p.space.as_str()).or_default().entry(p.name.to_lowercase()).or_default() += 1;
    }
    for space in ["work", "personal"] {
        for m in main_names(space) {
            *top.entry(space).or_default().entry(m.to_lowercase()).or_default() += 1;
        }
    }
    let mut ups: Vec<&Place> = all.iter().filter(|p| up.contains(&p.id)).collect();
    ups.sort_by_key(|p| p.id);
    let mut named: HashMap<i64, String> = HashMap::new();
    for p in ups {
        let names = top.entry(p.space.as_str()).or_default();
        if let Some(n) = names.get_mut(&p.name.to_lowercase()) {
            *n -= 1;
        }
        let name = free_in(names, &p.name);
        *names.entry(name.to_lowercase()).or_default() += 1;
        conn.execute("UPDATE places SET parent_id = NULL, name = ?2 WHERE id = ?1", params![p.id, name]).map_err(err)?;
        named.insert(p.id, name);
    }
    let long: Vec<i64> = all.iter().filter(|p| named.get(&p.id).unwrap_or(&p.name).chars().count() > NAME_KEPT_MAX).map(|p| p.id).collect();
    if !long.is_empty() {
        let now = list(conn)?;
        let mut around: HashMap<(&str, Option<i64>), HashMap<String, usize>> = HashMap::new();
        for p in &now {
            *around.entry((p.space.as_str(), p.parent_id)).or_default().entry(p.name.to_lowercase()).or_default() += 1;
        }
        for space in ["work", "personal"] {
            for m in main_names(space) {
                *around.entry((space, None)).or_default().entry(m.to_lowercase()).or_default() += 1;
            }
        }
        for id in long {
            let Some(here) = now.iter().find(|x| x.id == id) else { continue };
            let names = around.entry((here.space.as_str(), here.parent_id)).or_default();
            if let Some(n) = names.get_mut(&here.name.to_lowercase()) {
                *n -= 1;
            }
            let cut = here.name.chars().take(NAME_KEPT_MAX).collect::<String>().trim().to_string();
            let name = free_in(names, if cut.is_empty() { "…" } else { &cut });
            *names.entry(name.to_lowercase()).or_default() += 1;
            conn.execute("UPDATE places SET name = ?2 WHERE id = ?1", params![id, name]).map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

fn free_in(names: &std::collections::HashMap<String, usize>, name: &str) -> String {
    let used = |n: &str| names.get(&n.to_lowercase()).is_some_and(|&c| c > 0);
    if !used(name) {
        return name.to_string();
    }
    (2..).map(|k| format!("{name} ({k})")).find(|n| !used(n)).unwrap_or_else(|| name.to_string())
}

pub fn set_note_board(conn: &Connection, note_id: i64, board: Option<i64>) -> Result<Note> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let had = db::inbox_spaces(conn)?;
    let n = db::get_note(conn, note_id)?;
    let space = match board {
        None => n.space.clone(),
        Some(b) => {
            if db::inbox_of(conn, &n.space)? == Some(n.id) {
                return Err(tr!("The Inbox can’t go on a board.", "« À trier » ne peut pas aller sur un tableau."));
            }
            let p = get(conn, b)?;
            if p.kind != "board" {
                return Err(tr!("Notes go only on a board.", "Les notes ne vont que sur un tableau."));
            }
            p.space
        }
    };
    conn.execute("UPDATE notes SET board_id = ?2, space = ?3 WHERE id = ?1", params![note_id, board, space]).map_err(err)?;
    super::app::keep_inboxes(conn, &had)?;
    let saved = db::get_note(conn, note_id)?;
    tx.commit().map_err(err)?;
    Ok(saved)
}
