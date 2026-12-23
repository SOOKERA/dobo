// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Going back: a notes file that holds the vault, opened and changed by Dobo 1.5.3, 1.5.4 (1.5.5 to
//! 1.5.7 are the same) and 1.6.0 (1.6.1 is the same): their own code, taken from git
//! (vault_back/take.mjs). Then a start of this Dobo, then a second one that changes nothing. Tests only, on made-up files in temp folders.
//!
//! `world` is the file; `Old` an older Dobo running on it, doing what its page asks of it; `back`
//! this Dobo's start after it, with what must always hold: no note hidden, nothing written or filled
//! lost.

#[allow(dead_code, unused_imports, clippy::all)]
mod v153 {
    pub mod app;
    pub mod backup;
    pub mod db;
    #[path = "../all/look.rs"]
    pub mod look;
    #[path = "../all/places.rs"]
    pub mod places;
    pub mod reminders;
    #[path = "../all/wall.rs"]
    pub mod wall;
}

#[allow(dead_code, unused_imports, clippy::all)]
mod v154 {
    pub mod app;
    pub mod backup;
    pub mod db;
    #[path = "../all/look.rs"]
    pub mod look;
    #[path = "../all/places.rs"]
    pub mod places;
    pub mod reminders;
    pub mod things;
    #[path = "../all/wall.rs"]
    pub mod wall;
}

#[allow(dead_code, unused_imports, clippy::all)]
mod v160 {
    pub mod app;
    pub mod backup;
    pub mod db;
    #[path = "../all/look.rs"]
    pub mod look;
    #[path = "../all/places.rs"]
    pub mod places;
    pub mod reminders;
    pub mod things;
    #[path = "../all/wall.rs"]
    pub mod wall;
}

mod random;
mod table;
pub(crate) mod world;

use crate::db;
use crate::things::{DAY, Look};
use rusqlite::Connection;
use std::path::{Path, PathBuf};

/// The first moment of these tests (15 January 2027).
pub(crate) const T0: i64 = 1_800_000_000_000;

fn at(now: i64) -> Look {
    Look { now, run: now, mono: 0 }
}

/// Which older Dobo.
#[derive(Clone, Copy, Debug, PartialEq)]
enum V {
    /// 1.5.3: no Trash, a delete is for good.
    V153,
    /// 1.5.4, and 1.5.5 to 1.5.7, whose code on the notes is the same.
    V154,
    /// 1.6.0 and 1.6.1: as 1.5.4, and a note's card can have a colour (`notes.ground`).
    V160,
}
const EVERY: [V; 3] = [V::V153, V::V154, V::V160];
impl V {
    /// It has the 30-day Trash.
    fn trash(self) -> bool {
        self != V::V153
    }
}

/// An older Dobo running on the notes in `dir`.
struct Old {
    v: V,
    c: Connection,
    dir: PathBuf,
    now: i64,
}

/// That version's own code (`$m`) asked something.
macro_rules! ask {
    ($v:expr, $m:ident => $e:expr) => {
        match $v {
            V::V153 => {
                use v153 as $m;
                $e
            }
            V::V154 => {
                use v154 as $m;
                $e
            }
            V::V160 => {
                use v160 as $m;
                $e
            }
        }
    };
}
/// The same, of what 1.5.3 doesn't have (its Trash: `V::trash`).
macro_rules! ask_trash {
    ($v:expr, $m:ident => $e:expr) => {
        match $v {
            V::V153 => unreachable!("1.5.3 has no Trash"),
            V::V154 => {
                use v154 as $m;
                $e
            }
            V::V160 => {
                use v160 as $m;
                $e
            }
        }
    };
}

fn file(dir: &Path) -> PathBuf {
    dir.join(crate::paths::DB_FILE)
}

impl Old {
    /// It starts (lib.rs `open_board`, what of it touches the notes or their files).
    fn start(v: V, dir: &Path, now: i64) -> Old {
        let c = ask!(v, old => {
            let c = old::db::open(&file(dir)).unwrap();
            old::look::migrate(&c).unwrap();
            old::backup::repoint_moved(&c, dir).unwrap();
            old::app::first_setup(&c).unwrap();
            c
        });
        if v.trash() {
            ask_trash!(v, old => { old::things::at_start(&c, old::things::Look { now, run: now, mono: 0 }, true).unwrap(); });
        }
        ask!(v, old => old::app::purge_at_start(dir, &c, false).unwrap());
        let o = Old { v, c, dir: dir.into(), now };
        // (What its page reads first: it must be able to.)
        ask!(v, old => { old::db::reopen_due(&o.c, now).unwrap(); let all = old::db::load_all(&o.c).unwrap(); assert!(all.places_read && all.walls_read); });
        o
    }

    /// Left running for ten hours, then closed, and started the next morning: `n` times.
    fn days(self, n: i64) -> Old {
        let (v, dir, now) = (self.v, self.dir.clone(), self.now);
        let mut o = self;
        for d in 1..=n {
            o.close();
            o = Old::start(v, &dir, now + d * DAY);
        }
        o
    }

    fn close(self) {
        if self.v.trash() {
            let t = 10 * 3_600_000;
            ask_trash!(self.v, old => { old::things::tick(&self.c, old::things::Look { now: self.now + t, run: self.now, mono: t }); });
        }
    }

    /// The note saved, changed by `f`: its name, its space (its board then off, as the page does)
    /// or whether it is archived.
    fn save(&self, id: i64, title: Option<&str>, space: Option<&str>, archived: Option<bool>) {
        ask!(self.v, old => {
            let mut n = old::db::get_note(&self.c, id).unwrap();
            if let Some(t) = title {
                n.title = t.into();
            }
            if let Some(s) = space {
                n.space = s.into();
                n.board_id = None;
            }
            if let Some(a) = archived {
                n.archived = a;
                n.archived_at = None;
            }
            old::app::save_note(&self.c, &n).unwrap();
        });
    }
    fn rename(&self, id: i64, title: &str) {
        self.save(id, Some(title), None, None);
    }
    fn to_space(&self, id: i64, space: &str) {
        self.save(id, None, Some(space), None);
    }
    fn archive(&self, id: i64) {
        self.save(id, None, None, Some(true));
    }
    /// "Restore", in its Archive (and 1.5.4's Trash: "Put back").
    fn restore(&self, id: i64) {
        if self.in_trash(id) {
            ask_trash!(self.v, old => { old::app::untrash_in(&self.c, &[old::things::Back { id, archived: false, archived_at: None }]).unwrap(); });
        } else {
            self.save(id, None, None, Some(false));
        }
    }
    fn in_trash(&self, id: i64) -> bool {
        self.v.trash() && ask_trash!(self.v, old => old::things::list(&self.c).unwrap().iter().any(|t| t.note_id == Some(id) && t.away.as_deref() == Some("trash")))
    }
    /// "Card", in 1.6.0's colours of a note.
    fn colour(&self, id: i64, ground: &str) {
        assert_eq!(self.v, V::V160);
        let n = v160::db::get_note(&self.c, id).unwrap();
        v160::app::save_note(&self.c, &v160::db::Note { ground: ground.into(), ..n }).unwrap();
    }
    fn put_on(&self, id: i64, board: Option<i64>) {
        ask!(self.v, old => { old::places::set_note_board(&self.c, id, board).unwrap(); });
    }
    /// "Delete" on a note: for good in 1.5.3, into the Trash in 1.5.4.
    fn delete(&self, id: i64) {
        match self.v {
            V::V153 => self.delete_for_good(id),
            v => ask_trash!(v, old => { old::app::trash_in(&self.c, &[id], None, old::things::Look { now: self.now, run: self.now, mono: 0 }).unwrap(); }),
        }
    }
    fn delete_for_good(&self, id: i64) {
        ask!(self.v, old => { old::app::remove_note(&self.c, id).unwrap(); });
    }
    /// "Empty the archive": what its Archive shows (the notes archived, 1.5.4's not in its Trash).
    fn empty_archive(&self) {
        for id in ids(&self.c, "SELECT id FROM notes WHERE archived <> 0 ORDER BY id") {
            if !self.in_trash(id) {
                self.delete(id);
            }
        }
    }
    /// 1.5.4's "Empty the Trash": every note it shows there.
    fn empty_trash(&self) {
        for id in ids(&self.c, "SELECT id FROM notes WHERE archived <> 0 ORDER BY id") {
            if self.in_trash(id) {
                self.delete_for_good(id);
            }
        }
    }
    /// A note deleted for good, and its Undo.
    fn delete_and_undo(&self, id: i64) {
        ask!(self.v, old => {
            let all = old::db::load_all(&self.c).unwrap();
            let note = all.notes.into_iter().find(|n| n.id == id).unwrap();
            let items: Vec<_> = all.items.into_iter().filter(|i| i.note_id == id).collect();
            old::app::remove_note(&self.c, id).unwrap();
            old::app::put_back(&self.c, &[note], &items, &[]).unwrap();
        });
    }
    fn create_board(&self, space: &str, name: &str) -> i64 {
        ask!(self.v, old => old::places::create(&self.c, space, "board", None, name, None).unwrap().id)
    }
    fn rename_board(&self, id: i64, name: &str) {
        ask!(self.v, old => { old::places::rename(&self.c, id, name).unwrap(); });
    }
    /// A board or folder deleted (`undo`: and put back).
    fn delete_place(&self, id: i64, undo: bool) {
        ask!(self.v, old => {
            let d = old::places::delete(&self.c, id).unwrap();
            if undo {
                old::places::put_back(&self.c, &d).unwrap();
            }
        });
    }
    fn new_task(&self, note: i64, text: &str) -> i64 {
        ask!(self.v, old => old::db::create_item(&self.c, old::db::NewItem { note_id: note, kind: "task", text, due_at: None, parent_id: None, alarm: "reminder", link: None, file: None }).unwrap().id)
    }
    fn tick(&self, item: i64) {
        ask!(self.v, old => {
            let mut it = old::db::get_item(&self.c, item).unwrap();
            it.done_at = Some(self.now);
            old::db::update_item(&self.c, &it).unwrap();
        });
    }
    fn delete_line(&self, item: i64) {
        ask!(self.v, old => { old::db::delete_item(&self.c, item).unwrap(); });
    }
    /// Its backup's notes (backup.rs `copy_notes`), in a folder of their own.
    fn back_up(&self) -> PathBuf {
        let to = self.dir.join(format!("backup-{}", db::test_tag()));
        std::fs::create_dir_all(&to).unwrap();
        self.c.execute("VACUUM INTO ?1", [file(&to).to_string_lossy().to_string()]).unwrap();
        to
    }
    /// A backup's notes put back over these.
    fn restore_backup(&mut self, from: &Path) -> Result<(), String> {
        ask!(self.v, old => {
            let src = old::backup::open_checked_within(&file(from), (old::backup::WALL_ROWS_MAX, old::backup::WALL_ROWS_ALL_MAX))?;
            old::backup::put_back_notes(&mut self.c, &src, &self.dir)
        })
    }
    /// What its board shows: a note's board as it draws it (None: the main board), when it is live.
    fn shows(&self, id: i64) -> Option<Option<i64>> {
        ask!(self.v, old => {
            let n = old::db::get_note(&self.c, id).unwrap();
            let boards: Vec<i64> = old::places::list(&self.c).unwrap().into_iter().filter(|p| p.kind == "board").map(|p| p.id).collect();
            (!n.archived).then_some(n.board_id.filter(|b| boards.contains(b)))
        })
    }
}

fn ids(c: &Connection, sql: &str) -> Vec<i64> {
    c.prepare(sql).unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
}
