// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Where the pictures and files are: a folder you choose (Settings › Pictures and files, the
//! vault's step B, D16). The notes file stays in the data folder; the files move: the notes'
//! pictures, link previews' pictures, the boards' backgrounds and the pages' pictures and files
//! (`FOLDERS`), all under one root, the data folder by default. The choice is the setting
//! `files_place` (the folder as picked; empty or missing: the data folder).
//! - **Never straight in the chosen folder:** the root there is a folder of Dobo's own inside it
//!   (`SUB`, "Dobo"), so a folder of yours that happens to be named as one of Dobo's (Windows'
//!   "Pictures" in your user folder: names ignore case) is never taken for Dobo's, cleaned up or
//!   moved. A "Dobo" folder there already holding anything Dobo didn't put there is refused
//!   ("not-empty") before anything moves.
//!
//! - **A move** copies each file, checks the copy by its SHA-256, and only once every file is
//!   there and the notes point at the copies removes the old ones. A small journal in the data
//!   folder (`JOURNAL`) says what is being moved where: a move cut short (Dobo quit, the PC off)
//!   carries on at the next start, never half done. A target without room for it all is refused
//!   before anything moves.
//! - **The notes keep full paths** for the notes' pictures, the walls' pictures, link previews'
//!   pictures and backgrounds, as before (an older Dobo reads them): a move points each at its
//!   copy (backup.rs `repoint_moved`, as after a restore). The pages name their files only, never
//!   a path, so they need nothing.
//! - **The chosen drive away** (a USB drive unplugged, a share not there): Dobo opens, those
//!   pictures show as not connected, new ones wait on this PC (`WAITING`, in the data folder) and
//!   move over once it is back. Nothing in an unreachable folder is ever cleaned up. No move
//!   starts while it is away ("away"), and a move whose either end is away waits, its journal
//!   kept, and carries on once both are there: never "done" with nothing moved (audit D1).
//! - **A move that fails** (a file that can't be read, a target that filled up) keeps its journal
//!   and says why (`FilesPlace::stuck`): Try again (`run`), or Cancel before the switch (`cancel`:
//!   the copies made go, the files stay where they were). Past the switch, finishing is the only
//!   way (audit D6).
//! - **Dobo's own folder carries its mark** (`MARK`, whose.rs: this Dobo's id, `ID_SETTING`, kept
//!   in the notes as this computer's own): a chosen folder counts as
//!   there only when its `SUB` folder holds that mark. Another USB stick under the same drive
//!   letter, or a "Dobo" folder deleted by hand, is away exactly as an unplugged drive: nothing
//!   taken for empty, nothing moved off it, nothing cleaned there, new files wait on this PC. A
//!   move into a folder writes the mark before anything is copied; a "Dobo" folder marked by
//!   another Dobo is refused ("another-dobo"), this Dobo's own from before is taken. A mark damaged
//!   or gone is written again when the folder holds what these notes hold (`holds_ours`). A folder
//!   lost for good is given up on with `forget_place` (back to the data folder, nothing moved from
//!   it; what waits here stays), and can be chosen again as long as one of these notes' files is
//!   in it.
//! - **Nothing goes from a chosen folder but what nobody else can need** (whose.rs: this Dobo put
//!   it there, its notes let it go, and the folder has only ever served this one data folder). A
//!   data folder copied whole names the same folder: both show, write and copy there, and from the
//!   moment the second one looks, a clean-up, a move, a Cancel, an uninstall remove nothing there,
//!   for good. A move off such a folder copies what the notes hold (`MoveSize::copies`).
//! - **Looking never holds the start:** a chosen folder on the network is looked at on a thread of
//!   its own (`Seen::Looking`: as away until it answers, lib.rs `files_first_look`), one on a
//!   drive here for `START_WAIT` at most. Later looks (`recheck`) are never on the main thread.

use crate::db::{self, Result};
use crate::files::hash_file;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, RwLock};

#[cfg(test)]
mod shared;
mod whose;
pub use whose::Own;
use whose::{Home, Mark, alone, mark, mark_of};

/// The setting holding the chosen root (empty: the data folder).
pub const SETTING: &str = "files_place";
/// The folders of files under the root.
pub const FOLDERS: [&str; 4] = ["pictures", "previews", "backgrounds", crate::pages::PICTURES];
/// In the data folder: where new files wait while the chosen folder can't be reached.
pub const WAITING: &str = "files-waiting";
/// In the data folder: the move under way.
pub const JOURNAL: &str = "files-move.json";
/// In a chosen folder: Dobo's own folder, the root of its files there (`root_in`).
pub const SUB: &str = "Dobo";
/// In Dobo's own folder in a chosen folder: whose it is (whose.rs).
pub const MARK: &str = ".dobo-place";
/// The setting holding this Dobo's id, made once (`id_made`): this computer's own, never taken
/// from a backup (backup.rs `LOCAL_SETTINGS`).
pub const ID_SETTING: &str = "files_place_id";
/// Room kept free on the target beyond what moves.
const MARGIN: u64 = 50_000_000;
/// How long the start waits for a chosen folder on a drive of this computer (asleep, say) before
/// the board shows without it.
#[cfg(not(test))]
const START_WAIT: std::time::Duration = std::time::Duration::from_millis(400);
#[cfg(test)]
const START_WAIT: std::time::Duration = std::time::Duration::from_secs(20);

/// What Settings shows (and the `files-place` event says).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct FilesPlace {
    /// The folder chosen, as picked (its files are in `SUB` inside it), or the data folder.
    pub path: String,
    /// The data folder (nothing chosen).
    pub default: bool,
    /// The chosen folder is there now.
    pub reachable: bool,
    pub moving: Option<Moving>,
    /// Files waiting on this PC for the chosen folder.
    pub waiting: u64,
    /// A move that stopped and waits (None: none, or it is under way: `moving`).
    pub stuck: Option<Stuck>,
    /// Not reachable though the folder chosen is there: its "Dobo" folder isn't this Dobo's (no
    /// mark, or another's): another drive under the same letter, or the folder deleted by hand.
    /// Plug the right one in, or forget it (`forget_place`).
    pub lost: bool,
    /// The folder chosen hasn't answered yet since the start (not reachable meanwhile).
    pub looking: bool,
}

/// A move that stopped before its end: its journal kept, carried on at each start (and once the
/// folder away is back).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Stuck {
    /// Where it goes, as Settings says it (as `Moving::to`).
    pub to: String,
    /// Why: "away" (the folder it moves from or to can't be reached now: it carries on once it is
    /// back), else what went wrong, in words (Try again or Cancel).
    pub why: String,
    /// The notes point at the new place already: it can only be finished, never cancelled.
    pub switched: bool,
}

/// A move under way.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Moving {
    pub done: u64,
    pub total: u64,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub to: String,
    /// Copied: the folder they are in keeps them all (`MoveSize::copies`).
    #[serde(default)]
    pub copies: bool,
}

/// What the chosen folder was at the last look.
#[derive(Clone, Debug, PartialEq)]
enum Seen {
    /// Not answered yet since the start.
    Looking,
    There,
    Away,
    /// There, its "Dobo" folder not this Dobo's.
    Lost,
}

struct Place {
    data: PathBuf,
    chosen: Option<PathBuf>,
    seen: Seen,
    /// The number of this Dobo's folder there while it is this one's alone (whose.rs `LIST`; "":
    /// it isn't, or not there: what is put there is on no list, and stays).
    spot: String,
    /// This Dobo's id (`ID_SETTING`; empty: none could be made).
    id: String,
    /// Its data folder, as told from any other.
    me: Home,
}

impl Place {
    fn reachable(&self) -> bool {
        self.chosen.is_none() || self.seen == Seen::There
    }
}

static PLACE: RwLock<Option<Place>> = RwLock::new(None);
static MOVING: Mutex<Option<Moving>> = Mutex::new(None);
/// Held for the whole of a move (`run`), so a cancel never runs beside it.
static RUN: Mutex<()> = Mutex::new(());

/// The root of the files in the chosen folder `chosen`: Dobo's own folder inside it, never the
/// chosen folder itself.
pub fn root_in(chosen: &Path) -> PathBuf {
    chosen.join(SUB)
}

/// The chosen folder as the notes keep it (None: the data folder).
pub fn chosen_in(conn: &Connection) -> Option<PathBuf> {
    db::get_setting(conn, SETTING).and_then(|v| v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(PathBuf::from))
}

/// This Dobo's id as the notes keep it ("": none yet).
fn id_in(conn: &Connection) -> String {
    db::get_setting(conn, ID_SETTING).and_then(|v| v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(String::from)).unwrap_or_default()
}

/// This Dobo's id, made and kept in the notes the first time.
fn id_made(conn: &Connection) -> Result<String> {
    let id = id_in(conn);
    if !id.is_empty() {
        return Ok(id);
    }
    let id: String = crate::wall::random_bytes::<16>().iter().map(|b| format!("{b:02x}")).collect();
    db::set_setting(conn, ID_SETTING, &serde_json::json!(id))?;
    Ok(id)
}

/// A look at the folder `chosen`: what it is to the Dobo of the data folder `data` (`id`, `me`),
/// and its number while it is this one's alone. May take as long as a share that is off takes to
/// say so.
fn look(chosen: &Path, id: &str, me: &Home, data: &Path) -> (Seen, String) {
    let root = root_in(chosen);
    if id.is_empty() {
        return (if chosen.is_dir() { Seen::Lost } else { Seen::Away }, String::new());
    }
    let m = match mark_of(&root) {
        Some(m) if m.id == id => m,
        // (Damaged, the PC off as it was written, or gone: written again when what is there is what
        // these notes hold. Who else it served can't be told any more.)
        m if m.as_ref().is_none_or(|m| m.id.is_empty()) && holds_ours(data, &root, |there, missing| there > missing) => {
            let m = Mark { id: id.into(), spot: whose::new_spot(), only: None };
            if let Err(e) = mark(&root, &m) {
                eprintln!("Dobo's mark in {} couldn't be written again: {e}", root.display());
                return (Seen::Lost, String::new());
            }
            m
        }
        _ if chosen.is_dir() => return (Seen::Lost, String::new()),
        _ => return (Seen::Away, String::new()),
    };
    let m = whose::seen_by(&root, m, me);
    if m.only.is_none() {
        // (Nothing goes from there any more: no list of what may. Whatever becomes of the mark, a
        // folder put back from an old copy, say.)
        whose::let_go(data, &m.spot, None);
        return (Seen::There, String::new());
    }
    (Seen::There, m.spot)
}

/// Whether the root `root` holds files of the notes in the data folder `data`, by their names
/// (the time they were kept, or the SHA-256 of their bytes: no two are alike): `enough` of them,
/// told how many are there and how many are neither there nor here.
fn holds_ours(data: &Path, root: &Path, enough: impl Fn(usize, usize) -> bool) -> bool {
    list(root).is_ok_and(|l| !l.is_empty()) && ours_in(data, root).is_some_and(|(found, missing)| found > 0 && enough(found, missing))
}

/// Of the files of the notes in the data folder `data`, how many are in the root `root`, and how many
/// neither there nor here (None: the notes can't be read now).
fn ours_in(data: &Path, root: &Path) -> Option<(usize, usize)> {
    let names = |r: &Path| -> std::collections::HashSet<String> { list(r).unwrap_or_default().iter().filter_map(|(rel, _)| Some(rel.file_name()?.to_string_lossy().to_lowercase())).collect() };
    let there = names(root);
    let kept = kept_in(data)?;
    let here = [names(data), names(&data.join(WAITING))];
    let (mut found, mut missing) = (0, 0);
    for n in kept.names() {
        if there.contains(n) {
            found += 1;
        } else if !here.iter().any(|h| h.contains(n)) {
            missing += 1;
        }
    }
    Some((found, missing))
}

/// `look` at a start: at once for a folder on the network (`Seen::Looking`), within `START_WAIT`
/// for one on a drive of this computer.
fn quick_look(chosen: &Path, id: &str, me: &Home, data: &Path) -> (Seen, String) {
    let not_yet = (Seen::Looking, String::new());
    if on_network(chosen) {
        return not_yet;
    }
    let (chosen, id, me, data) = (chosen.to_path_buf(), id.to_string(), me.clone(), data.to_path_buf());
    crate::backup::within(START_WAIT, move || look(&chosen, &id, &me, &data)).unwrap_or(not_yet)
}

/// Whether `p` is on another computer (a share, a drive letter given to one), told without asking
/// that computer.
fn on_network(p: &Path) -> bool {
    use std::path::{Component, Prefix};
    let Some(Component::Prefix(x)) = p.components().next() else { return false };
    match x.kind() {
        Prefix::UNC(..) | Prefix::VerbatimUNC(..) => true,
        #[cfg(windows)]
        Prefix::Disk(d) | Prefix::VerbatimDisk(d) => {
            let root = [u16::from(d), u16::from(b':'), u16::from(b'\\'), 0];
            // SAFETY: a NUL-terminated path that lives through the call.
            (unsafe { windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(root.as_ptr()) }) == windows_sys::Win32::System::WindowsProgramming::DRIVE_REMOTE
        }
        _ => false,
    }
}

/// The root `root` (a chosen folder's `SUB`), certainly only this Dobo's, left: removed when nothing
/// is in it but its mark; else its mark alone (what stays there is somebody's, and this one uses it
/// no more).
fn leave_root(root: &Path) {
    let only_mark = std::fs::read_dir(root).is_ok_and(|rd| rd.into_iter().all(|e| e.is_ok_and(|e| e.file_name() == MARK)));
    let _ = std::fs::remove_file(root.join(MARK));
    if only_mark {
        let _ = std::fs::remove_dir(root);
    }
}

/// `leave_root`, for one just marked and not used after all: only when nothing is in it.
fn leave_if_empty(root: &Path, id: &str, me: &Home) {
    if alone(root, id, me).is_some() && std::fs::read_dir(root).is_ok_and(|rd| rd.into_iter().all(|e| e.is_ok_and(|e| e.file_name() == MARK))) {
        leave_root(root);
    }
}

/// At start (and after a restore): the data folder and the choice the notes keep. This Dobo's id
/// is made then if it has none. True: the folder chosen hasn't answered yet (`quick_look`): a
/// `recheck` off the main thread is to come.
pub fn init(data: &Path, conn: &Connection) -> bool {
    let chosen = chosen_in(conn);
    let id = id_made(conn).unwrap_or_else(|e| {
        eprintln!("Dobo couldn't keep its id for the folder of pictures and files: {e}");
        String::new()
    });
    let me = Home::of(data);
    let (seen, spot) = chosen.as_deref().map_or((Seen::There, String::new()), |c| quick_look(c, &id, &me, data));
    let looking = seen == Seen::Looking;
    *PLACE.write().unwrap_or_else(|e| e.into_inner()) = Some(Place { data: data.to_path_buf(), chosen, seen, spot, id, me });
    looking
}

/// The data folder `data`, as told from any other.
fn home_of(data: &Path) -> Home {
    PLACE.read().unwrap_or_else(|e| e.into_inner()).as_ref().filter(|p| p.data == data).map(|p| p.me.clone()).unwrap_or_else(|| Home::of(data))
}

/// This Dobo's id for the data folder `data` ("" before `init`).
fn place_id(data: &Path) -> String {
    PLACE.read().unwrap_or_else(|e| e.into_inner()).as_ref().filter(|p| p.data == data).map(|p| p.id.clone()).unwrap_or_default()
}

/// The root the files are under now: the chosen folder, the waiting folder while it is away, or
/// the data folder. None before `init`. (Elsewhere: `files_root`, for a given data folder.)
#[cfg(test)]
pub fn root() -> Option<PathBuf> {
    let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
    p.as_ref().map(root_of)
}

fn root_of(p: &Place) -> PathBuf {
    match &p.chosen {
        Some(c) if p.reachable() => root_in(c),
        Some(_) => p.data.join(WAITING),
        None => p.data.clone(),
    }
}

/// The root of the files of the data folder `data` (backups use this): `root` when it is the data
/// folder in use, else `data` itself (tests, the recovery screen before the board starts).
pub fn files_root(data: &Path) -> PathBuf {
    let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
    match p.as_ref() {
        Some(p) if p.data == data => root_of(p),
        _ => data.to_path_buf(),
    }
}

/// `files_root` for the data folder `data` whose notes are `conn`, also before `init` (the backup
/// made before an update, at start, before the board): the chosen folder when it is there, the
/// waiting folder while it is away, else the data folder, as `files_root` gives once started.
/// None: the chosen folder isn't waited for (`quick_look`).
pub fn files_root_of(data: &Path, conn: &Connection) -> Option<PathBuf> {
    {
        let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
        if let Some(p) = p.as_ref().filter(|p| p.data == data) {
            return (p.seen != Seen::Looking).then(|| root_of(p));
        }
    }
    let Some(c) = chosen_in(conn) else { return Some(data.to_path_buf()) };
    match quick_look(&c, &id_in(conn), &Home::of(data), data).0 {
        Seen::Looking => None,
        Seen::There => Some(root_in(&c)),
        _ => Some(data.join(WAITING)),
    }
}

/// Whether the files' folder of the data folder `data` can be reached now (nothing chosen, or
/// another data folder: yes). Clean-ups skip it when not.
pub fn reachable_for(data: &Path) -> bool {
    PLACE.read().unwrap_or_else(|e| e.into_inner()).as_ref().is_none_or(|p| p.data != data || p.reachable())
}

/// Looks again at the chosen folder: true when what it is changed. Never on the main thread, nor
/// holding the notes: a share that is off takes its time to say so. Nothing else waits for it (the
/// place is held only to read it, then to write what was found).
pub fn recheck() -> bool {
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let asked = {
        let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
        p.as_ref().and_then(|p| Some((p.data.clone(), p.chosen.clone()?, p.id.clone(), p.me.clone())))
    };
    let Some((data, chosen, id, me)) = asked else { return false };
    let (seen, spot) = look(&chosen, &id, &me, &data);
    let mut p = PLACE.write().unwrap_or_else(|e| e.into_inner());
    // (Chosen elsewhere meanwhile: a move's switch says itself what it is.)
    let Some(p) = p.as_mut().filter(|p| p.data == data && p.chosen.as_ref() == Some(&chosen)) else { return false };
    let changed = p.seen != seen;
    (p.seen, p.spot) = (seen, spot);
    changed
}

/// `recheck` when the data folder in use is `data` (a backup's, a test's: never another's).
pub fn recheck_for(data: &Path) -> bool {
    let ours = PLACE.read().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|p| p.data == data);
    ours && recheck()
}

/// Every root of files Dobo may show from (the board's own folders: lib.rs `own_folders`): the
/// data folder, and with a folder chosen, the waiting folder, and Dobo's own folder in it once it
/// answered (never before nor while it is away: each picture asked of a share that is off would
/// hold what asks for as long as it takes to say so).
pub fn own_roots() -> Vec<PathBuf> {
    let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
    let Some(p) = p.as_ref() else { return vec![] };
    let mut out = vec![p.data.clone()];
    if let Some(c) = &p.chosen {
        if p.seen == Seen::There {
            out.push(root_in(c));
        }
        out.push(p.data.join(WAITING));
    }
    out
}

/// Where the file `name` of `folder` (`FOLDERS`) is, wherever it may be now: under the files' root,
/// else in the waiting folder or the data folder (it landed there as a move ended: `plan_waiting`
/// takes it along).
pub fn find(folder: &str, name: &str) -> Option<PathBuf> {
    let roots = {
        let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
        let p = p.as_ref()?;
        let mut roots = vec![root_of(p)];
        if p.chosen.is_some() {
            roots.extend([p.data.join(WAITING), p.data.clone()]);
        }
        roots
    };
    roots.into_iter().map(|r| r.join(folder).join(name)).find(|f| f.is_file())
}

/// The file `path`, just kept by Dobo in a folder of files, noted as its own when that is in the
/// folder chosen (whose.rs `LIST`) and it made it (`made`; one that was there before is somebody's,
/// and stays so). The files' root changed while it was being written (a move ended): taken to the
/// new one; what is left of it in a folder chosen before stays there. Where it is then. (With the
/// notes held, that is where it stays: a move only switches while it holds them.)
pub fn landed(path: PathBuf, made: bool) -> PathBuf {
    let mut made = made;
    let Some(data) = PLACE.read().unwrap_or_else(|e| e.into_inner()).as_ref().map(|p| p.data.clone()) else { return path };
    let mut path = path;
    for _ in 0..3 {
        let (Some(name), Some(dir)) = (path.file_name(), path.parent()) else { return path };
        let (Some(folder), Some(root)) = (dir.file_name(), dir.parent()) else { return path };
        if root != data && root != data.join(WAITING) && root.file_name().is_none_or(|n| n != SUB) {
            return path;
        }
        let rel = Path::new(folder).join(name);
        let now = files_root(&data);
        if root == now {
            if made {
                put(&data, &rel);
            }
            return path;
        }
        let to = now.join(&rel);
        made = !to.exists();
        if copy_checked(&path, &to).is_err() {
            // (Taken there by the move itself already, or it can't be: found where it is, `find`.)
            return if !path.exists() && to.is_file() { to } else { path };
        }
        if root.starts_with(&data) {
            let _ = std::fs::remove_file(&path);
        }
        path = to;
    }
    path
}

/// The file `rel` (from the root) put by this Dobo in the folder chosen, when the files are there.
fn put(data: &Path, rel: &Path) {
    let spot = PLACE.read().unwrap_or_else(|e| e.into_inner()).as_ref().filter(|p| p.data == data && p.chosen.is_some() && p.reachable()).map(|p| p.spot.clone());
    if let Some(spot) = spot {
        whose::put(data, &spot, rel);
    }
}

/// What a clean-up may remove under the files' root of the data folder `data` (`Clean::may`).
pub enum Clean {
    /// Nothing: the folder is away, or it isn't certain that it has only served this data folder.
    Nothing,
    /// Whatever the notes don't hold: the data folder is Dobo's own.
    Any,
    /// Only what this Dobo put in the folder chosen, while it is certainly this one's alone.
    Own(Alone),
}

/// A folder chosen that is this Dobo's alone (whose.rs `alone`): its root there, its number, what
/// this Dobo put in it.
pub struct Alone {
    root: PathBuf,
    id: String,
    me: Home,
    spot: String,
    own: Own,
}

impl Alone {
    fn of(data: &Path, root: PathBuf, id: String, me: Home) -> Option<Alone> {
        let spot = alone(&root, &id, &me)?;
        let own = Own::read(data, &spot);
        Some(Alone { root, id, me, spot, own })
    }

    /// Whether the file `rel` (from the root) may go now. (Asked as each one goes: another data
    /// folder may have come to use that folder since the last one.)
    fn may(&self, rel: &Path) -> bool {
        (self.own.has(rel) || half_written(rel)) && alone(&self.root, &self.id, &self.me).is_some()
    }
}

impl Clean {
    pub fn of(data: &Path) -> Clean {
        let (chosen, there, id, me) = {
            let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
            match p.as_ref().filter(|p| p.data == data) {
                Some(Place { chosen: Some(c), seen, id, me, .. }) => (c.clone(), *seen == Seen::There, id.clone(), me.clone()),
                _ => return Clean::Any,
            }
        };
        if !there {
            return Clean::Nothing;
        }
        Alone::of(data, root_in(&chosen), id, me).map_or(Clean::Nothing, Clean::Own)
    }

    /// Whether the file `rel` (from the root) may go.
    pub fn may(&self, rel: &Path) -> bool {
        match self {
            Clean::Nothing => false,
            Clean::Any => true,
            Clean::Own(a) => a.may(rel),
        }
    }

    /// Those files are gone.
    pub fn went(&self, data: &Path, gone: &[PathBuf]) {
        if let Clean::Own(a) = self
            && !gone.is_empty()
        {
            whose::let_go(data, &a.spot, Some(&gone.iter().map(|r| whose::listed(r)).collect()));
        }
    }
}

/// What Settings shows.
pub fn view() -> FilesPlace {
    let moving = MOVING.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
    let Some(p) = p.as_ref() else { return FilesPlace { path: String::new(), default: true, reachable: true, moving, waiting: 0, stuck: None, lost: false, looking: false } };
    let waiting = if p.chosen.is_some() { list(&p.data.join(WAITING)).map(|l| l.len() as u64).unwrap_or(0) } else { 0 };
    let stuck = if moving.is_some() {
        None
    } else {
        journal(&p.data).and_then(|j| {
            let why = j.error.clone()?;
            Some(Stuck { to: shown_to(&j), why, switched: j.switched || (p.reachable() && root_of(p) == j.to) })
        })
    };
    FilesPlace {
        path: p.chosen.as_ref().unwrap_or(&p.data).to_string_lossy().into_owned(),
        default: p.chosen.is_none(),
        reachable: p.reachable(),
        moving,
        waiting,
        stuck,
        lost: p.chosen.is_some() && p.seen == Seen::Lost,
        looking: p.chosen.is_some() && p.seen == Seen::Looking,
    }
}

/// Where a move goes, as Settings says it: the folder picked, or the data folder.
fn shown_to(j: &Journal) -> String {
    if j.setting.is_empty() { j.to.to_string_lossy().into_owned() } else { j.setting.clone() }
}

/// Whether an end of the move `j` of the data folder `data` can be reached now: the data folder and
/// its waiting folder, or Dobo's own folder (`SUB`) in a folder chosen, holding this Dobo's mark: a
/// move writes it there before anything is copied (`plan`), so a root without it is another
/// drive under the same letter, or one deleted by hand, never "only empty"; one that holds what
/// these notes hold has only lost its mark (`holds_ours`).
fn there(root: &Path, data: &Path, j: &Journal) -> bool {
    if root == data || root == data.join(WAITING) {
        return data.is_dir();
    }
    match root.file_name() {
        Some(n) if n == SUB => {
            !j.id.is_empty()
                && match mark_of(root) {
                    Some(m) if !m.id.is_empty() => m.id == j.id,
                    _ => holds_ours(data, root, |there, missing| there > missing),
                }
        }
        _ => root.is_dir(),
    }
}

/// Both ends of the move `j` can be reached now.
fn both_there(data: &Path, j: &Journal) -> bool {
    there(&j.from, data, j) && there(&j.to, data, j)
}

/// The move `j` has nothing left to do: switched, Dobo's own folder in the one left gone (the last
/// thing a move does), and all that the notes hold is here or in the new one.
fn over(data: &Path, j: &Journal) -> bool {
    j.switched
        && in_chosen(data, &j.from)
        && !j.from.exists()
        && j.from.parent().is_some_and(Path::is_dir)
        && there(&j.to, data, j)
        && ours_in(data, &j.to).is_some_and(|(_, missing)| missing == 0)
}

/// Where else than in their root `root` files of the data folder `data` are, for its backups: those
/// that wait on this PC, or landed in the data folder, and the folder a move hasn't left yet. True: that
/// one is away, with some that are nowhere else.
pub fn beside(data: &Path, root: &Path) -> (Vec<PathBuf>, bool) {
    let mut all = vec![data.join(WAITING), data.to_path_buf()];
    let mut out = false;
    if let Some(j) = journal(data).filter(|j| in_chosen(data, &j.from) && j.from != root && (j.switched || j.to == root)) {
        if there(&j.from, data, &j) {
            all.push(j.from);
        } else {
            out = !over(data, &j) && ours_in(data, root).is_none_or(|(_, missing)| missing > 0);
        }
    }
    all.retain(|r| r != root && list(r).map_or(r.exists(), |l| !l.is_empty()));
    (all, out)
}

// ---- Choosing ----

/// Why a folder can't be chosen (the page says it in words): "inside-data" (the data folder or a
/// folder in it, or a folder inside the one the files are in now), "not-writable", "not-empty"
/// (its "Dobo" folder, `SUB`, holds something Dobo didn't put there), "another-dobo" (that folder
/// is another Dobo's), "full" (not enough room for what moves), "moving" (a move is under way, or
/// one stopped waits: `FilesPlace::stuck`), "away" (the folder chosen now can't be reached: its
/// files can't move from it now); `forget_place`'s "not-away" (the folder chosen is there: its
/// files can move back instead).
fn refuse(why: &str) -> String {
    why.to_string()
}

/// Whether `a` is `b` or a folder inside it (any letter case, any slashes).
fn inside(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| {
        let s = p.to_string_lossy().replace('/', "\\").to_lowercase();
        let s = s.strip_prefix(r"\\?\").map(String::from).unwrap_or(s);
        format!("{}\\", s.trim_end_matches('\\'))
    };
    norm(a).starts_with(&norm(b))
}

/// The move asked for: from where, to where (the roots themselves: for a chosen folder, the `SUB`
/// folder in it), and the setting once done.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Journal {
    pub from: PathBuf,
    pub to: PathBuf,
    /// `SETTING` once moved ("": the data folder).
    pub setting: String,
    /// The notes point at the new place already: only the old files are left to remove.
    pub switched: bool,
    /// Why the last run stopped short ("away", or what went wrong): None while it never did.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// The files (paths from the root) that were at `to` already, the same names as some to move,
    /// before the move began (another Dobo using the same folder may name them): a Cancel never
    /// removes them, only the copies the move made (audit-b recheck R2).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub had: Vec<PathBuf>,
    /// This Dobo's id (`ID_SETTING`): a "Dobo" end is there only holding its mark (`there`). A
    /// journal without one has no such end there: it waits.
    #[serde(default)]
    pub id: String,
    /// The data folder it was written in: one moved, or copied, since says its own (`journal`).
    #[serde(default)]
    pub data: PathBuf,
}

/// Where a move takes files from: its `from`, and the waiting folder (files kept on this PC while
/// the chosen folder was away, not moved over yet) when that isn't one of its ends: a move made
/// before the watcher moved them takes them along, never leaving them where Dobo no longer looks
/// (audit-b recheck R1).
fn sources(data: &Path, j: &Journal) -> Vec<PathBuf> {
    let waiting = data.join(WAITING);
    let mut out = vec![j.from.clone()];
    if j.from != waiting && j.to != waiting {
        out.push(waiting);
    }
    out
}

/// A file a move carries.
#[derive(Clone, Debug, PartialEq)]
struct Carried {
    /// The root it is under, and its path from there.
    src: PathBuf,
    rel: PathBuf,
    size: u64,
    /// It leaves its place once its copy is there. Never one in a chosen folder that somebody else
    /// may need (whose.rs).
    leaves: bool,
}

/// What the move `j` carries, in order: every file of the data folder's own places; of a folder
/// chosen, what this Dobo put there and what its notes hold (`kept`; None: they couldn't be read,
/// so everything of Dobo's there), any other file being somebody else's. Err: a folder can't be
/// listed whole, or is away (`list`).
fn carried(data: &Path, j: &Journal, kept: Option<&crate::KeptFiles>) -> std::io::Result<Vec<Carried>> {
    let mut out = vec![];
    for src in sources(data, j) {
        let own = in_chosen(data, &src).then(|| alone(&src, &j.id, &home_of(data)).map(|spot| Own::read(data, &spot)).unwrap_or_default());
        for (rel, size) in list(&src)? {
            let leaves = own.as_ref().is_none_or(|o| o.has(&rel));
            if leaves || kept.is_none_or(|k| whose::names(&rel).iter().any(|n| k.holds(n))) {
                out.push(Carried { src: src.clone(), rel, size, leaves });
            }
        }
    }
    Ok(out)
}

/// Whether the root `root` of the data folder `data`'s files is one in a folder chosen: not its own.
fn in_chosen(data: &Path, root: &Path) -> bool {
    root != data && root != data.join(WAITING)
}

/// What the notes of the data folder `data` hold, read from their file (None: they can't be now).
fn kept_in(data: &Path) -> Option<crate::KeptFiles> {
    let conn = Connection::open_with_flags(data.join(crate::paths::DB_FILE), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()?;
    db::harden(&conn).ok()?;
    crate::KeptFiles::of(data, &conn).map_err(|e| eprintln!("What the notes hold couldn't be read: {e}")).ok()
}

/// Of the files `files`, those `to` already holds by the same path (`Journal::had`).
fn had_at(files: &[Carried], to: &Path) -> Vec<PathBuf> {
    let mut had: Vec<PathBuf> = files.iter().map(|c| c.rel.clone()).filter(|rel| to.join(rel).exists()).collect();
    had.sort();
    had.dedup();
    had
}

/// A move to `to` (None: back to the data folder), checked: never into the data folder nor into
/// the folder the files are in now, only a folder that can be written, whose "Dobo" folder
/// (`SUB`, the root there) holds nothing but Dobo's own, and only with room for it all (`free`:
/// the room on a folder's drive). The journal written, nothing moved yet. The folder the files
/// are in already: nothing to move (no journal).
pub fn plan(data: &Path, to: Option<&Path>, free: impl Fn(&Path) -> Option<u64>) -> Result<Journal> {
    if MOVING.lock().unwrap_or_else(|e| e.into_inner()).is_some() || data.join(JOURNAL).is_file() {
        return Err(refuse("moving"));
    }
    // (The files are on a folder away now: none can move from it, and moving only those waiting
    // here would leave the rest behind for good: audit D1.)
    recheck();
    if !reachable_for(data) {
        return Err(refuse("away"));
    }
    let from = files_root(data);
    let (id, me) = (place_id(data), home_of(data));
    let picked = to.map(Path::to_path_buf).unwrap_or_else(|| data.to_path_buf());
    let root = to.map(root_in).unwrap_or_else(|| data.to_path_buf());
    let setting = to.map(|t| t.to_string_lossy().into_owned()).unwrap_or_default();
    if let Some(t) = to
        && (!t.is_absolute() || inside(t, data) || inside(data, &root) || inside(t, &from))
    {
        return Err(refuse("inside-data"));
    }
    if inside(&root, &from) && inside(&from, &root) {
        return Ok(Journal { from, to: root, setting, switched: true, error: None, had: vec![], id, data: data.to_path_buf() });
    }
    if !crate::paths::is_writable(&picked) {
        return Err(refuse("not-writable"));
    }
    // (A "Dobo" folder another Dobo marked as its own: refused as anything not Dobo's. This
    // Dobo's own from before: taken, whatever else is in it; so is one whose mark is gone, or can't
    // be read, when it holds nothing but Dobo's kind of files, or any of these notes': nothing that
    // is there now will ever go.)
    let there_already = if to.is_some() { mark_of(&root).filter(|m| !m.id.is_empty()) } else { None };
    if there_already.as_ref().is_some_and(|m| m.id != id) {
        return Err(refuse("another-dobo"));
    }
    if to.is_some() && there_already.is_none() && !holds_only_ours(&root) && !holds_ours(data, &root, |_, _| true) {
        return Err(refuse("not-empty"));
    }
    if to.is_some() && id.is_empty() {
        return Err(tr!("Dobo couldn’t keep its mark for that folder in your notes.", "Dobo n’a pas pu garder dans vos notes sa marque pour ce dossier."));
    }
    let mut j = Journal { from, to: root, setting, switched: false, error: None, had: vec![], id, data: data.to_path_buf() };
    let files = carried(data, &j, kept_in(data).as_ref()).unwrap_or_default();
    let need: u64 = files.iter().filter(|c| !same_size(&j.to.join(&c.rel), c.size)).map(|c| c.size).sum();
    if need > 0 && free(&picked).is_some_and(|room| room < need + MARGIN) {
        return Err(refuse("full"));
    }
    j.had = had_at(&files, &j.to);
    // Dobo's mark in its folder there, before anything is copied: from now on that folder is
    // there only while it holds it (`there`).
    if to.is_some() {
        if let Some(m) = there_already {
            whose::seen_by(&j.to, m, &me);
        } else {
            // (Files there already, of a Dobo that nothing names any more: not this one's alone.)
            let empty = list(&j.to).is_ok_and(|l| l.is_empty()) || !j.to.exists();
            if mark(&j.to, &Mark { id: j.id.clone(), spot: whose::new_spot(), only: empty.then(|| me.clone()) }).is_err() {
                return Err(refuse("not-writable"));
            }
        }
        if let Err(e) = keep_journal(data, &j) {
            leave_if_empty(&j.to, &j.id, &me);
            return Err(e);
        }
        return Ok(j);
    }
    keep_journal(data, &j)?;
    Ok(j)
}

/// What a move would carry and the room where it goes, for Settings' question before it ("Move
/// 3.2 GB to D:\Files?" "D: has 412 GB free."): Settings › Pictures and files.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct MoveSize {
    /// The files where they are now and those waiting on this PC (a folder away counts nothing).
    pub bytes: u64,
    /// The room on the drive of the folder picked (None: not known).
    pub free: Option<u64>,
    /// They are copied, never moved: the folder they are in keeps them all, as another Dobo may
    /// need them (whose.rs).
    pub copies: bool,
}

/// The size of a move to `to` (None: back to the data folder), as `plan` would make it. Reads
/// only: nothing is written, nothing refused (`plan` says that when the move is asked). The
/// folder the files are in already: nothing moves (0), as `plan` makes no move there, so Settings
/// never asks "Move 3.2 GB to …?" for a move that moves nothing.
pub fn move_size(data: &Path, to: Option<&Path>, free: impl Fn(&Path) -> Option<u64>) -> MoveSize {
    let from = files_root(data);
    let (id, me) = (place_id(data), home_of(data));
    let copies = in_chosen(data, &from) && alone(&from, &id, &me).is_none();
    let root = to.map(root_in).unwrap_or_else(|| data.to_path_buf());
    if inside(&root, &from) && inside(&from, &root) {
        return MoveSize { bytes: 0, free: free(to.unwrap_or(data)), copies };
    }
    // (A folder away can't be listed: it carries nothing.)
    let j = Journal { from, to: root, setting: String::new(), switched: false, error: None, had: vec![], id, data: data.to_path_buf() };
    let bytes = carried(data, &j, kept_in(data).as_ref()).unwrap_or_default().iter().map(|c| c.size).sum();
    MoveSize { bytes, free: free(to.unwrap_or(data)), copies }
}

/// Whether the root `root` (a chosen folder's `SUB`) holds only what Dobo puts there: nothing at
/// all (or not there yet), or only its mark (`MARK`: whose it is, `plan` reads it), its folders
/// (`FOLDERS`, by their exact names) with files named as Dobo names them (`own_name`) and their
/// thumbs (`own_thumb`). Windows' own `desktop.ini` and `Thumbs.db` aside. Anything else, or
/// anything that can't be read: no.
fn holds_only_ours(root: &Path) -> bool {
    /// The entries right in `dir`: (name, is a folder). None: it can't be read whole (or isn't a
    /// folder).
    fn entries(dir: &Path) -> Option<Vec<(String, bool)>> {
        let mut out = vec![];
        for e in std::fs::read_dir(dir).ok()? {
            let e = e.ok()?;
            let kind = e.file_type().ok()?;
            if !kind.is_file() && !kind.is_dir() {
                return None;
            }
            out.push((e.file_name().to_string_lossy().into_owned(), kind.is_dir()));
        }
        Some(out)
    }
    let windows_own = |name: &str| name.eq_ignore_ascii_case("desktop.ini") || name.eq_ignore_ascii_case("Thumbs.db");
    let top = match std::fs::symlink_metadata(root) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return true,
        Err(_) => return false,
        Ok(m) if !m.is_dir() => return false,
        Ok(_) => entries(root),
    };
    let Some(top) = top else { return false };
    top.into_iter().all(|(name, is_dir)| {
        if !is_dir {
            // (Its mark, or a mark cut short while being written: `mark` writes "<MARK>.part"
            // first; a crash there must not make Dobo's own folder look like someone else's.)
            return windows_own(&name) || name == MARK || name.strip_suffix(".part") == Some(MARK);
        }
        let Some(folder) = FOLDERS.into_iter().find(|f| *f == name) else { return false };
        let dir = root.join(folder);
        let Some(inside) = entries(&dir) else { return false };
        inside.into_iter().all(|(n, sub)| match sub {
            false => windows_own(&n) || own_name(folder, &n),
            true => n == crate::thumbs::DIR && entries(&dir.join(&n)).is_some_and(|t| t.into_iter().all(|(t, d)| !d && (windows_own(&t) || own_thumb(folder, &t)))),
        })
    })
}

fn same_size(p: &Path, size: u64) -> bool {
    std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.len() == size)
}

fn keep_journal(data: &Path, j: &Journal) -> Result<()> {
    let file = data.join(JOURNAL);
    let part = data.join(format!("{JOURNAL}.part"));
    let text = serde_json::to_string(j).map_err(db::err)?;
    std::fs::write(&part, text).and_then(|()| std::fs::rename(&part, &file)).map_err(db::err)
}

/// The move left by a start before (None: none).
pub fn journal(data: &Path) -> Option<Journal> {
    let mut j: Journal = std::fs::read_to_string(data.join(JOURNAL)).ok().and_then(|t| serde_json::from_str(&t).ok())?;
    // (Read in another data folder than the one it was written in: that one moved, or this one is a
    // copy of it, which never moves the first one's files.)
    if !j.data.as_os_str().is_empty() && j.data != data {
        for end in [&mut j.from, &mut j.to] {
            if let Ok(rel) = end.strip_prefix(&j.data) {
                *end = if rel.as_os_str().is_empty() { data.to_path_buf() } else { data.join(rel) };
            }
        }
        j.data = data.to_path_buf();
    }
    Some(j)
}

/// Room on the drive of `dir` (None: not known).
pub fn free_space(dir: &Path) -> Option<u64> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let wide: Vec<u16> = dir.as_os_str().encode_wide().chain([0]).collect();
        let mut free: u64 = 0;
        // SAFETY: a NUL-terminated path and an out value that live through the call.
        let ok = unsafe { windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
        (ok != 0).then_some(free)
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
        None
    }
}

// ---- Moving ----

/// Every file under `root`'s folders (`FOLDERS`, their thumbs too): its path from the root, and
/// its size. Err: a folder that can't be listed whole, or the folder holding `root` isn't there
/// (a drive away: never taken for "empty", audit D1). A root not made yet, or a folder of it not
/// made yet, in a folder that is there: empty.
fn list(root: &Path) -> std::io::Result<Vec<(PathBuf, u64)>> {
    if !root.parent().is_some_and(Path::is_dir) {
        return Err(std::io::Error::new(std::io::ErrorKind::NotFound, tr!("{} can’t be reached.", "{} est hors d’atteinte.", root.display())));
    }
    fn walk(base: &Path, rel: &Path, out: &mut Vec<(PathBuf, u64)>) -> std::io::Result<()> {
        let dir = base.join(rel);
        let entries = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(e),
        };
        for e in entries {
            let e = e?;
            let m = e.metadata()?;
            let r = rel.join(e.file_name());
            if m.is_dir() {
                walk(base, &r, out)?;
            } else if m.is_file() && !r.to_string_lossy().ends_with(".part") {
                out.push((r, m.len()));
            }
        }
        Ok(())
    }
    let mut out = vec![];
    for f in FOLDERS {
        walk(root, Path::new(f), &mut out)?;
    }
    out.sort();
    Ok(out)
}

/// `from` copied to `to`, whole and checked: written beside it, read back and compared by its
/// SHA-256 with what was read, then put in its place. A copy already there and the same: kept.
fn copy_checked(from: &Path, to: &Path) -> std::io::Result<()> {
    let want = hash_file(from)?;
    if to.is_file() && hash_file(to).is_ok_and(|h| h == want) {
        return Ok(());
    }
    if let Some(dir) = to.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // (A name of its own: a move and `landed` may carry the same file at the same time.)
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let part = to.with_file_name(format!(".{}-{}-{}.part", std::process::id(), db::now_ms(), N.fetch_add(1, Ordering::Relaxed)));
    let done = (|| {
        std::fs::copy(from, &part)?;
        std::fs::OpenOptions::new().write(true).open(&part)?.sync_all()?;
        if hash_file(&part)? != want || hash_file(from)? != want {
            return Err(std::io::Error::other(tr!("The copy isn’t the same as the file.", "La copie n’est pas identique au fichier.")));
        }
        std::fs::rename(&part, to)
    })();
    // (The other one was first, and it is being read there: nothing left to do.)
    if done.is_err() && hash_file(to).is_ok_and(|h| h == want) {
        let _ = std::fs::remove_file(&part);
        return Ok(());
    }
    if done.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    done
}

/// What a move tells as it goes.
pub trait Progress {
    fn moved(&mut self, m: &Moving);
}
impl<F: FnMut(&Moving)> Progress for F {
    fn moved(&mut self, m: &Moving) {
        self(m)
    }
}

/// The move in `data`'s journal, done (or carried on): every file copied and checked, then (the
/// notes held only for this) the setting and every path the notes keep pointed at the copies,
/// then the files that came meanwhile, then the old ones removed. `stop`: asked to stop (Dobo
/// quitting): the journal stays, and the next start carries on. `notes`: the notes.
///
/// Stopped short (not by `stop`): the journal stays with why (`Journal::error`: "away" when either
/// end can't be reached, else what went wrong), Settings says it (`FilesPlace::stuck`), and it is
/// tried again at the next start, on Try again, or once the folder away is back.
pub fn run(data: &Path, notes: &Mutex<Connection>, stop: &AtomicBool, progress: &mut dyn Progress) -> Result<()> {
    let _run = RUN.lock().unwrap_or_else(|e| e.into_inner());
    let Some(mut j) = journal(data) else { return Ok(()) };
    let done = run_journal(data, &mut j, notes, stop, progress);
    let done = match done {
        Err(e) if e != "stopped" => {
            let why = if both_there(data, &j) { e } else { "away".to_string() };
            if data.join(JOURNAL).is_file() {
                j.error = Some(why.clone());
                if let Err(e) = keep_journal(data, &j) {
                    eprintln!("The move's journal couldn't say why it stopped: {e}");
                }
            }
            Err(why)
        }
        done => done,
    };
    *MOVING.lock().unwrap_or_else(|e| e.into_inner()) = None;
    done
}

/// A move that stopped short and waits for a folder away (`Journal::error` "away") whose both
/// ends are there now, or that has nothing left to do: it can carry on.
pub fn resumable(data: &Path) -> bool {
    journal(data).is_some_and(|j| j.error.as_deref() == Some("away") && (both_there(data, &j) || over(data, &j)))
}

/// A move waits in the data folder `data` (cut short, stopped, or failed).
pub fn waits(data: &Path) -> bool {
    data.join(JOURNAL).is_file()
}

/// The move left in `data`'s journal given up. Before its switch (the notes still point at
/// where the files are): the copies it made at the new place go (only those the same as the file
/// they copy, by their SHA-256; none when either end can't be reached now, nor from a folder that
/// isn't certainly this Dobo's alone: another one's notes may name them by now), then the journal.
/// Once switched, only while an end is away (its drive may never come back): nothing is removed
/// anywhere; else refused ("switched": finishing it is the only way). Refused while a move runs
/// ("moving").
pub fn cancel(data: &Path) -> Result<()> {
    let Ok(_run) = RUN.try_lock() else { return Err(refuse("moving")) };
    let Some(j) = journal(data) else { return Ok(()) };
    // (The files' place is where it goes already: switched, though its journal couldn't say so, a
    // backup tool holding it, or files that only join the others there. Its copies may be what the
    // notes point at.)
    if j.switched || (files_root(data) == j.to && there(&j.to, data, &j)) {
        if both_there(data, &j) {
            return Err(refuse("switched"));
        }
        return std::fs::remove_file(data.join(JOURNAL)).map_err(db::err);
    }
    let me = home_of(data);
    let to_spot = in_chosen(data, &j.to).then(|| alone(&j.to, &j.id, &me));
    if both_there(data, &j) && j.from != j.to && to_spot != Some(None) {
        let mut gone = std::collections::HashSet::new();
        let kept = kept_in(data);
        let from = carried(data, &j, kept.as_ref()).map_err(db::err)?;
        // (Copied, then let go of and cleaned up where it was: its copy goes as it did, a day old.)
        if let (Some(kept), Some(Some(spot))) = (&kept, &to_spot) {
            let own = Own::read(data, spot);
            let day_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(24 * 3600);
            for (rel, _) in list(&j.to).unwrap_or_default() {
                let copy = j.to.join(&rel);
                let let_go = own.has(&rel) && !j.had.contains(&rel) && !from.iter().any(|c| c.rel == rel) && !whose::names(&rel).iter().any(|n| kept.holds(n));
                if let_go && std::fs::metadata(&copy).and_then(|m| m.modified()).is_ok_and(|t| t < day_ago) && alone(&j.to, &j.id, &me).is_some() && std::fs::remove_file(&copy).is_ok() {
                    gone.insert(whose::listed(&rel));
                }
            }
        }
        for c in from {
            let copy = j.to.join(&c.rel);
            // (Never a file that was there before the move: audit-b recheck R2.)
            if j.had.contains(&c.rel) {
                continue;
            }
            if to_spot.is_some() && alone(&j.to, &j.id, &me).is_none() {
                break;
            }
            if copy.is_file() && hash_file(&copy).ok().is_some_and(|h| hash_file(&c.src.join(&c.rel)).is_ok_and(|w| w == h)) && std::fs::remove_file(&copy).is_ok() {
                gone.insert(whose::listed(&c.rel));
            }
        }
        if let Some(Some(spot)) = &to_spot {
            whose::let_go(data, spot, Some(&gone));
        }
        // (Its folders once emptied, in a folder of Dobo's own, then that folder with its mark
        // when nothing else is left in it; never the data folder's.)
        if j.to != data {
            for f in FOLDERS {
                let _ = std::fs::remove_dir(j.to.join(f).join(crate::thumbs::DIR));
                let _ = std::fs::remove_dir(j.to.join(f));
            }
            if in_chosen(data, &j.to) {
                leave_if_empty(&j.to, &j.id, &me);
            } else {
                let _ = std::fs::remove_dir(&j.to);
            }
        }
    }
    std::fs::remove_file(data.join(JOURNAL)).map_err(db::err)?;
    *MOVING.lock().unwrap_or_else(|e| e.into_inner()) = None;
    Ok(())
}

fn run_journal(data: &Path, j: &mut Journal, notes: &Mutex<Connection>, stop: &AtomicBool, progress: &mut dyn Progress) -> Result<()> {
    // (Either end away, a drive unplugged: nothing is listed as "empty", nothing switched,
    // nothing removed; the journal waits for it: audit D1. A "Dobo" folder without this Dobo's
    // mark, another drive under the same letter, is away too.)
    if over(data, j) {
        return std::fs::remove_file(data.join(JOURNAL)).map_err(db::err);
    }
    if !both_there(data, j) {
        return Err("away".into());
    }
    // (Both ends know this data folder from now on: one copied in the middle of a move takes its
    // journal along, and may be the second one there.)
    let me = home_of(data);
    for end in [&j.from, &j.to].into_iter().filter(|end| in_chosen(data, end)) {
        if let Some(m) = mark_of(end).filter(|m| m.id == j.id) {
            whose::seen_by(end, m, &me);
        }
    }
    let to_spot = alone(&j.to, &j.id, &me).unwrap_or_default();
    // (Read again for each list: the notes go on being written while the files move.)
    let carry = |j: &Journal| -> Result<Vec<Carried>> {
        let kept = crate::KeptFiles::of(data, &notes.lock().unwrap_or_else(|e| e.into_inner())).map_err(|e| eprintln!("What the notes hold couldn't be read: {e}")).ok();
        carried(data, j, kept.as_ref()).map_err(db::err)
    };
    // A file copied, and noted as this Dobo's own where it goes (never one that was there before).
    // One gone from its place meanwhile, that place still there: what wrote it took it there itself
    // (`landed`), or took it back.
    let copy = |j: &Journal, c: &Carried| -> Result<()> {
        let (from, to) = (c.src.join(&c.rel), j.to.join(&c.rel));
        if let Err(e) = copy_checked(&from, &to) {
            return if !from.exists() && both_there(data, j) { Ok(()) } else { Err(tr!("{}: {}", "{} : {}", c.rel.display(), crate::i18n::io_error(&e))) };
        }
        if !j.had.contains(&c.rel) {
            whose::put(data, &to_spot, &c.rel);
        }
        Ok(())
    };
    let files = carry(j)?;
    // (`to` as Settings says it: the folder picked, or the data folder.)
    let shown = shown_to(j);
    let mut m = Moving { done: 0, total: files.len() as u64, bytes_done: 0, bytes_total: files.iter().map(|c| c.size).sum(), to: shown, copies: in_chosen(data, &j.from) && alone(&j.from, &j.id, &me).is_none() };
    *MOVING.lock().unwrap_or_else(|e| e.into_inner()) = Some(m.clone());
    progress.moved(&m);
    if !j.switched {
        for c in &files {
            if stop.load(Ordering::SeqCst) {
                return Err("stopped".into());
            }
            copy(j, c)?;
            m.done += 1;
            m.bytes_done += c.size;
            *MOVING.lock().unwrap_or_else(|e| e.into_inner()) = Some(m.clone());
            progress.moved(&m);
        }
        // (Still the same drives, marked: one swapped meanwhile under the same letter waits.)
        if !both_there(data, j) {
            return Err("away".into());
        }
        // The switch: the notes point at the copies, and new files go to the new place.
        {
            let conn = notes.lock().unwrap_or_else(|e| e.into_inner());
            db::set_setting(&conn, SETTING, &serde_json::json!(j.setting))?;
            if let Err(e) = crate::backup::repoint_moved(&conn, &j.to) {
                eprintln!("Some pictures weren't pointed at their new place: {e}");
            }
            let mut p = PLACE.write().unwrap_or_else(|e| e.into_inner());
            if let Some(p) = p.as_mut().filter(|p| p.data == data) {
                p.chosen = (!j.setting.is_empty()).then(|| PathBuf::from(&j.setting));
                p.seen = Seen::There;
                p.spot = to_spot.clone();
            }
        }
        j.switched = true;
        keep_journal(data, j)?;
    }
    // Files the old place got meanwhile (until the switch): over too, and pointed at.
    let late: Vec<_> = carry(j)?.into_iter().filter(|c| !same_size(&j.to.join(&c.rel), c.size)).collect();
    for c in &late {
        copy(j, c)?;
    }
    if !late.is_empty() {
        let conn = notes.lock().unwrap_or_else(|e| e.into_inner());
        if let Err(e) = crate::backup::repoint_moved(&conn, &j.to) {
            eprintln!("Some pictures weren't pointed at their new place: {e}");
        }
    }
    // The old files go: only those whose copy is there, the same size (each was checked), only
    // from the folders that are still the ones marked, and never one that isn't this Dobo's.
    if !both_there(data, j) {
        return Err("away".into());
    }
    for c in carry(j)? {
        // (Asked for each: another data folder may look at that folder meanwhile, for the first time.)
        let still = || !in_chosen(data, &c.src) || alone(&c.src, &j.id, &me).is_some();
        if c.leaves && same_size(&j.to.join(&c.rel), c.size) && still() {
            let _ = std::fs::remove_file(c.src.join(&c.rel));
        }
    }
    // (The journal before the folders: stopped just after it, an empty folder is all that is left.)
    std::fs::remove_file(data.join(JOURNAL)).map_err(db::err)?;
    for src in sources(data, j) {
        let spot = in_chosen(data, &src).then(|| alone(&src, &j.id, &me));
        if spot == Some(None) {
            continue;
        }
        for f in FOLDERS {
            let _ = std::fs::remove_dir(src.join(f).join(crate::thumbs::DIR));
            let _ = std::fs::remove_dir(src.join(f));
        }
        // The waiting folder, or Dobo's own folder in the folder left with its mark, once empty
        // (never the data folder, nor the folder that was chosen).
        if src == data.join(WAITING) {
            let _ = std::fs::remove_dir(src);
        } else if let Some(Some(spot)) = spot {
            leave_root(&src);
            whose::let_go(data, &spot, None);
        }
    }
    m.done = m.total;
    m.bytes_done = m.bytes_total;
    progress.moved(&m);
    Ok(())
}

/// The chosen folder is there and files wait on this PC, or landed in the data folder as a move to
/// it ended (audit before 1.7.0, D5): their move, planned (None: nothing to do).
pub fn plan_waiting(data: &Path) -> Option<Journal> {
    let (chosen, id) = {
        let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
        let p = p.as_ref().filter(|p| p.data == data && p.reachable())?;
        (p.chosen.clone()?, p.id.clone())
    };
    let some_in = |root: &Path| list(root).is_ok_and(|l| !l.is_empty());
    let from = [data.to_path_buf(), data.join(WAITING)].into_iter().find(|r| some_in(r))?;
    if data.join(JOURNAL).is_file() {
        return None;
    }
    let mut j = Journal { from, to: root_in(&chosen), setting: chosen.to_string_lossy().into_owned(), switched: false, error: None, had: vec![], id, data: data.to_path_buf() };
    j.had = had_at(&carried(data, &j, None).ok()?, &j.to);
    keep_journal(data, &j).ok()?;
    Some(j)
}

/// The folder chosen given up on while it is away (a stick lost for good, its "Dobo" folder
/// deleted by hand): back to the data folder, nothing moved from it, nothing removed there. The
/// files waiting on this PC become the data folder's, moved over by the journal planned here
/// (`run`: copied, checked, pointed at, then removed from the waiting folder); the notes' pictures
/// in the folder given up on keep their paths and show as missing (should it come back, choosing
/// it again finds them: `repoint_moved`). A move off that folder (or into it) that stopped before
/// its switch is given up with it: nothing it copied is removed (in the data folder, the notes
/// are pointed at those copies at the switch). None: nothing chosen, nothing to do.
///
/// Refused while the folder chosen is there ("not-away": its files can move back instead), while
/// a move runs, and while another move waits ("moving").
pub fn forget_place(data: &Path) -> Result<Option<Journal>> {
    let Ok(_run) = RUN.try_lock() else { return Err(refuse("moving")) };
    if MOVING.lock().unwrap_or_else(|e| e.into_inner()).is_some() {
        return Err(refuse("moving"));
    }
    recheck();
    let (chosen, reachable, id) = {
        let p = PLACE.read().unwrap_or_else(|e| e.into_inner());
        let Some(p) = p.as_ref().filter(|p| p.data == data) else { return Ok(None) };
        (p.chosen.clone(), p.reachable(), p.id.clone())
    };
    let Some(chosen) = chosen else { return Ok(None) };
    if reachable {
        return Err(refuse("not-away"));
    }
    let lost = root_in(&chosen);
    if let Some(j) = journal(data) {
        if j.switched || (j.from != lost && j.to != lost) {
            return Err(refuse("moving"));
        }
        std::fs::remove_file(data.join(JOURNAL)).map_err(db::err)?;
    }
    let waiting = data.join(WAITING);
    let mut j = Journal { from: waiting, to: data.to_path_buf(), setting: String::new(), switched: false, error: None, had: vec![], id, data: data.to_path_buf() };
    j.had = had_at(&carried(data, &j, None).unwrap_or_default(), data);
    keep_journal(data, &j)?;
    Ok(Some(j))
}

// ---- Uninstalling ("Also delete my notes", install.rs) ----

/// What uninstalling finds in the folders chosen for the pictures and files (`chosen_roots`).
#[derive(Debug, Default, PartialEq)]
pub struct Chosen {
    /// Dobo's own folder in each that is certainly this one's alone, and what this Dobo put there.
    pub roots: Vec<(PathBuf, Own)>,
    /// Another one is named whose files stay: its drive unplugged, or another Dobo may need them.
    pub stays: bool,
}

impl Chosen {
    /// Dobo's own files in them removed (`remove_own`). True: something is left there.
    pub fn remove(&self) -> bool {
        let mut left = self.stays;
        for (root, own) in &self.roots {
            if !remove_own(root, own) {
                eprintln!("Some of Dobo's pictures and files in {} couldn't be deleted.", root.display());
            }
            left |= root.exists();
        }
        left
    }
}

/// Dobo's own folders (`SUB`) in the folders chosen for the pictures and files of the data folder
/// `data`: in the one its notes name, and both ends of a move cut short (`JOURNAL`), each only
/// while it is certainly this one's alone (whose.rs `alone`: another drive under the same letter
/// isn't touched, nor a folder that ever served another data folder: `Chosen::stays`). Never
/// the data folder or a folder inside it (those go with it), never the chosen folder itself. Read
/// before the data folder goes; notes that can't be read name none.
pub fn chosen_roots(data: &Path) -> Chosen {
    let mut found = vec![];
    let file = data.join(crate::paths::DB_FILE);
    if file.is_file()
        && let Ok(conn) = Connection::open_with_flags(&file, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX)
    {
        let id = id_in(&conn);
        found.extend(chosen_in(&conn).map(|c| (root_in(&c), id)));
    }
    if let Some(j) = journal(data) {
        found.extend([(j.from, j.id.clone()), (j.to, j.id)]);
    }
    let me = Home::of(data);
    let mut out = Chosen::default();
    for (r, id) in found {
        if r.file_name().is_none_or(|n| n != SUB) || !r.is_absolute() || inside(&r, data) || out.roots.iter().any(|(o, _)| inside(o, &r) && inside(&r, o)) {
            continue;
        }
        match alone(&r, &id, &me) {
            Some(spot) => out.roots.push((r, Own::read(data, &spot))),
            None => out.stays = true,
        }
    }
    out
}

/// A copy of its own Dobo never finished (`rel` from the root): nobody's.
fn half_written(rel: &Path) -> bool {
    let part = |rel: &Path| Some((rel.parent()?.to_str()?.to_string(), rel.file_name()?.to_str().filter(|n| n.ends_with(".part"))?.to_string()));
    part(rel).is_some_and(|(folder, name)| own_name(&folder, &name) || folder.split_once(['/', '\\']).is_some_and(|(f, _)| own_thumb(f, &name)))
}

/// Removes Dobo's own files from its folder `root` in a chosen folder (`SUB`: `FOLDERS` and their
/// thumbs), each of those folders once emptied by it, its mark, and `root` itself once nothing
/// else is in it. Only the files this Dobo put there (`own`), named as Dobo names them
/// (`own_name`; and what it left half written): anything else in there stays, and so do the chosen
/// folder and everything else in it. False: something of Dobo's couldn't be removed.
pub fn remove_own(root: &Path, own: &Own) -> bool {
    let mut all = true;
    for folder in FOLDERS {
        let dir = root.join(folder);
        let thumbs = dir.join(crate::thumbs::DIR);
        let mine = |rel: PathBuf| own.has(&rel) || half_written(&rel);
        let (thumbs_all, from_thumbs) = remove_named(&thumbs, |n| own_thumb(folder, n) && mine(Path::new(folder).join(crate::thumbs::DIR).join(n)));
        if from_thumbs {
            let _ = std::fs::remove_dir(&thumbs);
        }
        let (dir_all, from_dir) = remove_named(&dir, |n| own_name(folder, n) && mine(Path::new(folder).join(n)));
        if from_dir || from_thumbs {
            let _ = std::fs::remove_dir(&dir);
        }
        all &= thumbs_all && dir_all;
    }
    if root.file_name().is_some_and(|n| n == SUB) {
        leave_root(root);
    }
    all
}

/// The files right in `dir` whose names `ours` takes, removed: (all of them went, some did).
fn remove_named(dir: &Path, ours: impl Fn(&str) -> bool) -> (bool, bool) {
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) => return (e.kind() == std::io::ErrorKind::NotFound, false),
    };
    let (mut all, mut some) = (true, false);
    for e in entries {
        let Ok(e) = e else {
            all = false;
            continue;
        };
        let name = e.file_name().to_string_lossy().into_owned();
        if !e.file_type().is_ok_and(|t| t.is_file()) || !ours(&name) {
            continue;
        }
        match std::fs::remove_file(e.path()) {
            Ok(()) => some = true,
            Err(_) => all = false,
        }
    }
    (all, some)
}

/// A name Dobo gives a file in `folder` (`FOLDERS`): a note's or a wall's picture
/// "<ms>-<n>.<ext>" (lib.rs `picture_path_in`), a background "<ms>.<ext>" (look.rs
/// `background_dest`), a link preview's picture "preview-<16 hex>.<ext>" (preview.rs
/// `image_path`), a page's picture or file by its SHA-256 (pages.rs `stored_name`); and a copy
/// of one cut short ("<name>.part", ".<pid>-<ms>-<n>.part").
fn own_name(folder: &str, name: &str) -> bool {
    let (cut_short, name) = name.strip_suffix(".part").map_or((false, name), |n| (true, n.strip_prefix('.').unwrap_or(n)));
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if cut_short && name.split('-').count() == 3 && name.split('-').all(digits) {
        return true;
    }
    let ext_ok = |e: &str| (1..=8).contains(&e.len()) && e.bytes().all(|b| b.is_ascii_alphanumeric());
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    match folder {
        "pictures" => ext_ok(ext) && stem.split_once('-').is_some_and(|(a, b)| digits(a) && digits(b)),
        "backgrounds" => ext_ok(ext) && digits(stem),
        "previews" => ext_ok(ext) && stem.strip_prefix("preview-").is_some_and(|h| h.len() == 16 && h.bytes().all(|b| b.is_ascii_hexdigit())),
        _ => crate::pages::stored_name(name),
    }
}

/// A thumb Dobo made of one of its pictures in `folder`: "<picture's name>.<anything>"
/// (thumbs.rs: its sizes, its rungs, ".none", ".failed").
fn own_thumb(folder: &str, name: &str) -> bool {
    name.match_indices('.').any(|(i, _)| i + 1 < name.len() && own_name(folder, &name[..i]))
}

/// For tests: Dobo's folder in `chosen` marked as the one of the notes `conn` (as a move there
/// does), for tests that set the setting and make the folder themselves.
#[cfg(test)]
pub fn mark_as_ours(conn: &Connection, chosen: &Path) {
    let data = PathBuf::from(conn.path().unwrap());
    let m = Mark { id: id_made(conn).unwrap(), spot: "a-spot".into(), only: Some(Home::of(data.parent().unwrap())) };
    mark(&root_in(chosen), &m).unwrap();
}

/// For tests: the place forgotten.
#[cfg(test)]
pub fn forget() {
    *PLACE.write().unwrap_or_else(|e| e.into_inner()) = None;
    *MOVING.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// The place is one for the whole process: these tests take turns.
    pub(crate) static ONE: Mutex<()> = Mutex::new(());

    fn temp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dobo-files-{tag}-{}", db::test_tag()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn notes(data: &Path) -> Mutex<Connection> {
        Mutex::new(db::open(&data.join(crate::paths::DB_FILE)).unwrap())
    }

    /// `n` note pictures, a page picture and a background in `data`.
    fn fill(data: &Path, conn: &Mutex<Connection>, n: usize) -> Vec<i64> {
        let c = conn.lock().unwrap();
        let note = db::create_note(&c, "N", "work", "soft", "Butter").unwrap();
        std::fs::create_dir_all(data.join("pictures").join("thumbs")).unwrap();
        let mut ids = vec![];
        for i in 0..n {
            let p = data.join("pictures").join(format!("{i}-0.png"));
            std::fs::write(&p, format!("picture {i}")).unwrap();
            ids.push(db::add_picture(&c, note.id, None, &p.to_string_lossy()).unwrap().id);
        }
        std::fs::write(data.join("pictures").join("thumbs").join("0-0.png.10x10.webp"), b"t").unwrap();
        std::fs::create_dir_all(data.join(crate::pages::PICTURES)).unwrap();
        std::fs::write(data.join(crate::pages::PICTURES).join(format!("{}.png", "a".repeat(64))), b"page pic").unwrap();
        ids
    }

    fn path_of(conn: &Mutex<Connection>, id: i64) -> String {
        db::get_picture(&conn.lock().unwrap(), id).unwrap().path
    }

    #[test]
    fn a_thousand_files_move_stop_halfway_and_carry_on_at_the_next_start() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("move");
        let (data, to) = (dir.join("data"), dir.join("elsewhere"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 1_000);
        init(&data, &conn.lock().unwrap());
        plan(&data, Some(&to), |_| Some(u64::MAX)).unwrap();
        // Quit halfway.
        let stop = AtomicBool::new(false);
        let mut seen = 0;
        let err = run(&data, &conn, &stop, &mut |m: &Moving| {
            seen = m.done;
            if m.done >= 500 {
                stop.store(true, Ordering::SeqCst);
            }
        })
        .unwrap_err();
        assert_eq!(err, "stopped");
        assert!((500..1_002).contains(&seen));
        // Nothing switched, nothing removed: the notes still use the data folder.
        assert!(path_of(&conn, ids[999]).starts_with(&*data.to_string_lossy()));
        assert!(data.join("pictures").join("999-0.png").is_file());
        assert!(journal(&data).is_some());
        // The next start carries on.
        forget();
        init(&data, &conn.lock().unwrap());
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(journal(&data).is_none());
        for &id in &ids {
            let p = path_of(&conn, id);
            assert!(p.starts_with(&*to.to_string_lossy()), "{p}");
            assert!(Path::new(&p).is_file());
        }
        assert!(!data.join("pictures").exists(), "the old files gone");
        // (In Dobo's own folder in the one chosen, never straight in it.)
        let root_there = to.join(SUB);
        assert!(root_there.join(crate::pages::PICTURES).join(format!("{}.png", "a".repeat(64))).is_file());
        assert!(root_there.join("pictures").join("thumbs").join("0-0.png.10x10.webp").is_file(), "thumbs too");
        assert!(!to.join("pictures").exists());
        assert!(path_of(&conn, ids[0]).starts_with(&*root_there.to_string_lossy()));
        assert_eq!(root(), Some(root_there.clone()));
        assert_eq!(chosen_in(&conn.lock().unwrap()), Some(to.clone()), "the setting keeps the folder as picked");
        assert_eq!(view().path, to.to_string_lossy());
        assert_eq!(std::fs::read_to_string(root_there.join("pictures").join("7-0.png")).unwrap(), "picture 7");
        // An older Dobo's start (its own repoint, to its data folder) still finds them by their
        // full paths.
        crate::backup::repoint_moved(&conn.lock().unwrap(), &data).unwrap();
        assert!(path_of(&conn, ids[3]).starts_with(&*to.to_string_lossy()));
        // And back to the data folder.
        plan(&data, None, |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(path_of(&conn, ids[3]).starts_with(&*data.to_string_lossy()));
        assert_eq!(chosen_in(&conn.lock().unwrap()), None);
        assert_eq!(root(), Some(data.clone()));
        assert!(!root_there.exists() && to.is_dir(), "Dobo's own folder went, the one chosen stays");
        forget();
    }

    #[test]
    fn a_full_target_or_the_data_folder_is_refused_before_anything_moves() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("full");
        let (data, to) = (dir.join("data"), dir.join("small"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 10);
        init(&data, &conn.lock().unwrap());
        assert_eq!(plan(&data, Some(&to), |_| Some(1_000)).unwrap_err(), "full");
        assert!(journal(&data).is_none());
        // (Settings' question before it: what moves, the room where it goes; nothing written.)
        let size = move_size(&data, Some(&to), |p| (p == to).then_some(1_000));
        let pictures: u64 = (0..10).map(|i| format!("picture {i}").len() as u64).sum();
        assert_eq!(size, MoveSize { bytes: pictures + 1 + 8, free: Some(1_000), copies: false });
        assert!(journal(&data).is_none());
        assert!(path_of(&conn, ids[0]).starts_with(&*data.to_string_lossy()));
        assert_eq!(plan(&data, Some(&data.join("pictures")), |_| None).unwrap_err(), "inside-data");
        assert_eq!(plan(&data, Some(&data), |_| None).unwrap_err(), "inside-data");
        assert_eq!(plan(&data, Some(Path::new("relative")), |_| None).unwrap_err(), "inside-data");
        // A "Dobo" folder there holding anything Dobo didn't put there: refused, nothing moved.
        let theirs = dir.join("theirs");
        std::fs::create_dir_all(theirs.join(SUB).join("pictures")).unwrap();
        std::fs::write(theirs.join(SUB).join("pictures").join("77-0.png"), b"ours").unwrap();
        std::fs::write(theirs.join(SUB).join("pictures").join("IMG_0001.jpg"), b"a stranger's").unwrap();
        assert_eq!(plan(&data, Some(&theirs), |_| None).unwrap_err(), "not-empty");
        std::fs::remove_file(theirs.join(SUB).join("pictures").join("IMG_0001.jpg")).unwrap();
        std::fs::create_dir_all(theirs.join(SUB).join("Music")).unwrap();
        assert_eq!(plan(&data, Some(&theirs), |_| None).unwrap_err(), "not-empty", "a folder of theirs");
        std::fs::remove_dir(theirs.join(SUB).join("Music")).unwrap();
        std::fs::write(theirs.join(SUB).join("pictures").join(crate::thumbs::DIR), b"").unwrap();
        assert_eq!(plan(&data, Some(&theirs), |_| None).unwrap_err(), "not-empty", "a file where a folder of Dobo's goes");
        std::fs::remove_file(theirs.join(SUB).join("pictures").join(crate::thumbs::DIR)).unwrap();
        let file_named_dobo = dir.join("file-named-dobo");
        std::fs::create_dir_all(&file_named_dobo).unwrap();
        std::fs::write(file_named_dobo.join(SUB), b"x").unwrap();
        assert_eq!(plan(&data, Some(&file_named_dobo), |_| None).unwrap_err(), "not-empty");
        assert!(journal(&data).is_none());
        assert_eq!(std::fs::read(theirs.join(SUB).join("pictures").join("77-0.png")).unwrap(), b"ours");
        // Only Dobo's own there (left by a move before, Windows' desktop.ini): taken.
        std::fs::write(theirs.join(SUB).join("pictures").join("desktop.ini"), b"").unwrap();
        plan(&data, Some(&theirs), |_| None).unwrap();
        assert_eq!(journal(&data).unwrap().to, theirs.join(SUB));
        assert_eq!(journal(&data).unwrap().setting, theirs.to_string_lossy());
        std::fs::remove_file(data.join(JOURNAL)).unwrap();
        // (A mark cut short while it was written, "<MARK>.part", left by a crash: still Dobo's
        // own folder, taken; anything else named so isn't.)
        std::fs::write(theirs.join(SUB).join(format!("{MARK}.part")), b"").unwrap();
        plan(&data, Some(&theirs), |_| None).unwrap();
        std::fs::remove_file(data.join(JOURNAL)).unwrap();
        std::fs::write(theirs.join(SUB).join("notes.part"), b"").unwrap();
        plan(&data, Some(&theirs), |_| None).unwrap();
        std::fs::remove_file(data.join(JOURNAL)).unwrap();
        std::fs::remove_file(theirs.join(SUB).join(MARK)).unwrap();
        assert_eq!(plan(&data, Some(&theirs), |_| None).unwrap_err(), "not-empty");
        std::fs::remove_file(theirs.join(SUB).join("notes.part")).unwrap();
        // The question before a move that moves nothing (the folder the files are in already,
        // any letter case): nothing to say, Settings goes straight on.
        assert_eq!(move_size(&data, None, |_| Some(7)), MoveSize { bytes: 0, free: Some(7), copies: false });
        // The folder the files are in already: nothing to move, nothing removed.
        let j = plan(&data, None, |_| None).unwrap();
        assert!(journal(&data).is_none() && j.from == j.to);
        run(&data, &notes(&data), &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(data.join("pictures").join("0-0.png").is_file());
        forget();
    }

    #[test]
    fn the_drive_gone_at_start_new_files_wait_and_move_over_once_it_is_back() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("away");
        let (data, usb) = (dir.join("data"), dir.join("usb"));
        std::fs::create_dir_all(&data).unwrap();
        std::fs::create_dir_all(usb.join(SUB).join("pictures")).unwrap();
        let conn = notes(&data);
        let on_usb = usb.join(SUB).join("pictures").join("1-0.png");
        std::fs::write(&on_usb, b"usb").unwrap();
        let note = {
            let c = conn.lock().unwrap();
            db::set_setting(&c, SETTING, &serde_json::json!(usb.to_string_lossy())).unwrap();
            mark_as_ours(&c, &usb);
            let n = db::create_note(&c, "N", "work", "soft", "Butter").unwrap();
            db::add_picture(&c, n.id, None, &on_usb.to_string_lossy()).unwrap();
            n
        };
        // Unplugged.
        let away = dir.join("usb-away");
        std::fs::rename(&usb, &away).unwrap();
        init(&data, &conn.lock().unwrap());
        assert!(!reachable_for(&data));
        assert_eq!(root(), Some(data.join(WAITING)));
        assert!(!view().reachable && !view().default);
        // Its pictures keep their paths (pointed at nothing here: a start's repoint).
        crate::backup::repoint_moved(&conn.lock().unwrap(), &root().unwrap()).unwrap();
        let first = db::load_all(&conn.lock().unwrap()).unwrap().pictures;
        assert_eq!(first[0].path, on_usb.to_string_lossy());
        // A new picture waits here.
        let waits = data.join(WAITING).join("pictures").join("2-0.png");
        std::fs::create_dir_all(waits.parent().unwrap()).unwrap();
        std::fs::write(&waits, b"new").unwrap();
        db::add_picture(&conn.lock().unwrap(), note.id, None, &waits.to_string_lossy()).unwrap();
        assert_eq!(view().waiting, 1);
        assert!(plan_waiting(&data).is_none(), "not while away");
        // Back.
        std::fs::rename(&away, &usb).unwrap();
        assert!(recheck());
        assert_eq!(root(), Some(usb.join(SUB)));
        assert_eq!(view().path, usb.to_string_lossy());
        assert!(plan_waiting(&data).is_some());
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        let pics = db::load_all(&conn.lock().unwrap()).unwrap().pictures;
        assert!(pics.iter().all(|p| p.path.starts_with(&*usb.join(SUB).to_string_lossy()) && Path::new(&p.path).is_file()), "{pics:?}");
        assert_eq!(view().waiting, 0);
        assert!(!data.join(WAITING).exists());
        forget();
    }

    /// Audit D1: a move whose source drive is away never "finishes" with nothing moved: no move
    /// starts from a folder away, and one cut short whose source went away keeps its journal, the
    /// setting and every file where they were, says "away", and carries on once it is back.
    #[test]
    fn a_move_whose_source_drive_is_away_waits_for_it_and_never_finishes_empty() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("source-away");
        let (data, usb) = (dir.join("data"), dir.join("usb"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 20);
        init(&data, &conn.lock().unwrap());
        plan(&data, Some(&usb), |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(path_of(&conn, ids[0]).starts_with(&*usb.to_string_lossy()));
        let away = dir.join("usb-away");
        // Unplugged: no move from it starts, back to the default folder nor elsewhere.
        std::fs::rename(&usb, &away).unwrap();
        assert_eq!(plan(&data, None, |_| Some(u64::MAX)).unwrap_err(), "away");
        assert_eq!(plan(&data, Some(&dir.join("other")), |_| Some(u64::MAX)).unwrap_err(), "away");
        assert!(journal(&data).is_none());
        // Back, a move to the default folder starts, Dobo quits halfway, and the stick goes.
        std::fs::rename(&away, &usb).unwrap();
        plan(&data, None, |_| Some(u64::MAX)).unwrap();
        let stop = AtomicBool::new(false);
        assert_eq!(run(&data, &conn, &stop, &mut |m: &Moving| stop.store(m.done >= 5, Ordering::SeqCst)).unwrap_err(), "stopped");
        std::fs::rename(&usb, &away).unwrap();
        // The next start: it waits, nothing switched, nothing forgotten.
        forget();
        init(&data, &conn.lock().unwrap());
        assert_eq!(run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap_err(), "away");
        assert_eq!(journal(&data).unwrap().error.as_deref(), Some("away"));
        assert_eq!(chosen_in(&conn.lock().unwrap()), Some(usb.clone()), "the setting stays");
        assert!(ids.iter().all(|&id| path_of(&conn, id).starts_with(&*usb.to_string_lossy())), "the notes still point at the stick");
        assert_eq!(view().stuck, Some(Stuck { to: data.to_string_lossy().into_owned(), why: "away".into(), switched: false }));
        assert!(!resumable(&data));
        assert_eq!(plan(&data, None, |_| Some(u64::MAX)).unwrap_err(), "moving");
        // Back: it carries on and ends.
        std::fs::rename(&away, &usb).unwrap();
        assert!(resumable(&data));
        recheck();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(journal(&data).is_none() && view().stuck.is_none());
        assert_eq!(chosen_in(&conn.lock().unwrap()), None);
        for &id in &ids {
            let p = path_of(&conn, id);
            assert!(p.starts_with(&*data.to_string_lossy()) && Path::new(&p).is_file(), "{p}");
        }
        // (A folder away is never listed as empty.)
        assert!(list(&dir.join("gone").join(SUB)).is_err());
        assert_eq!(list(&usb.join(SUB)).unwrap(), vec![], "there, emptied: empty");
        forget();
    }

    /// Audit D6: a move that fails keeps its journal and says why; Try again runs it again; Cancel
    /// before the switch removes the copies it made and leaves everything where it was; once
    /// switched, it can only be finished.
    #[test]
    fn a_failed_move_says_why_and_can_be_tried_again_or_cancelled() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("failed");
        let (data, to) = (dir.join("data"), dir.join("stick"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 10);
        init(&data, &conn.lock().unwrap());
        plan(&data, Some(&to), |_| Some(u64::MAX)).unwrap();
        // Something in the way of one copy (as a file that can't be written there).
        let blocker = to.join(SUB).join("pictures").join("5-0.png");
        std::fs::create_dir_all(blocker.join("x")).unwrap();
        let why = run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap_err();
        assert!(why.contains("5-0.png"), "{why}");
        let stuck = view().stuck.unwrap();
        assert_eq!((stuck.why.as_str(), stuck.switched, stuck.to), (why.as_str(), false, to.to_string_lossy().into_owned()));
        assert_eq!(plan(&data, None, |_| None).unwrap_err(), "moving", "no new choice while it waits");
        // Try again: the same.
        assert!(run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).is_err());
        assert!(path_of(&conn, ids[0]).starts_with(&*data.to_string_lossy()), "nothing switched");
        // Cancel: the copies made go, the files stay, a new choice can be made.
        assert!(to.join(SUB).join("pictures").join("0-0.png").is_file());
        cancel(&data).unwrap();
        assert!(journal(&data).is_none() && view().stuck.is_none());
        assert!(!to.join(SUB).join("pictures").join("0-0.png").exists(), "its copy went");
        assert!(blocker.join("x").is_dir(), "what wasn't Dobo's copy stays");
        assert!(data.join("pictures").join("0-0.png").is_file() && path_of(&conn, ids[0]).starts_with(&*data.to_string_lossy()));
        // Out of the way, tried again from the start: done.
        std::fs::remove_dir_all(&blocker).unwrap();
        plan(&data, Some(&to), |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(path_of(&conn, ids[9]).starts_with(&*to.to_string_lossy()));
        // Past the switch: never cancelled.
        keep_journal(&data, &Journal { from: data.clone(), to: to.join(SUB), setting: to.to_string_lossy().into_owned(), switched: true, error: Some("x".into()), had: vec![], id: place_id(&data), data: data.clone() }).unwrap();
        assert_eq!(cancel(&data).unwrap_err(), "switched");
        assert!(view().stuck.is_some_and(|s| s.switched));
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(journal(&data).is_none());
        forget();
    }

    /// "Also delete my notes" with pictures and files in a chosen folder: Dobo's own files in its
    /// folder there go, and its folders once emptied, the "Dobo" one too; the chosen folder stays,
    /// and so does everything else in it (Windows' "Pictures" in your user folder), also a file of
    /// yours put in Dobo's folder.
    #[test]
    fn uninstalling_removes_only_dobos_own_files_from_the_chosen_folder() {
        let dir = temp("uninstall");
        let (data, chosen, other) = (dir.join("data"), dir.join("Mine"), dir.join("half-way"));
        std::fs::create_dir_all(&data).unwrap();
        let sha = "a".repeat(64);
        let ours = [
            "pictures/1-0.png".to_string(),
            "pictures/1765000000000-12.jpg.part".into(),
            "pictures/thumbs/1-0.png.1200x900.webp".into(),
            "pictures/thumbs/1-0.png.L256.webp".into(),
            "pictures/thumbs/1-0.png.none".into(),
            "previews/preview-0123456789abcdef.png".into(),
            "backgrounds/1765000000000.jpg".into(),
            format!("page-pictures/{sha}.png"),
            format!("page-pictures/{sha}"),
            "page-pictures/.1234-1765000000000-0.part".into(),
            format!("page-pictures/thumbs/{sha}.png.640x480.webp"),
        ];
        // Yours, beside Dobo's folder: some named as Dobo names its own.
        let theirs = [
            "Pictures/IMG_0001.jpg",
            "Pictures/1-0.png",
            "Pictures/thumbs/holiday.jpg",
            "Pictures/desktop.ini",
            "previews/preview-0123456789abcdef.png",
            "backgrounds/1765000000000.jpg",
            "Music/song.mp3",
            "notes.txt",
        ];
        for f in ours.iter().map(|f| format!("{SUB}/{f}")).chain(theirs.iter().map(|f| f.to_string())) {
            let p = chosen.join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, b"x").unwrap();
        }
        for f in ours.iter().map(String::as_str).chain(["pictures/IMG_0002.jpg"]) {
            let p = other.join(SUB).join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, b"x").unwrap();
        }
        // The notes name the chosen folder; a move cut short names another one too.
        let id = {
            let conn = db::open(&data.join(crate::paths::DB_FILE)).unwrap();
            db::set_setting(&conn, SETTING, &serde_json::json!(chosen.to_string_lossy())).unwrap();
            mark_as_ours(&conn, &chosen);
            id_in(&conn)
        };
        mark(&other.join(SUB), &Mark { id: id.clone(), spot: "half".into(), only: Some(Home::of(&data)) }).unwrap();
        // (Put there by this Dobo: its list. A "1-0.png" someone else put there isn't on it.)
        for f in &ours {
            whose::put(&data, "a-spot", Path::new(f));
            whose::put(&data, "half", Path::new(f));
        }
        keep_journal(&data, &Journal { from: chosen.join(SUB), to: other.join(SUB), setting: String::new(), switched: false, error: None, had: vec![], id: id.clone(), data: data.clone() }).unwrap();
        let roots = |data: &Path| chosen_roots(data).roots.into_iter().map(|(r, _)| r).collect::<Vec<_>>();
        assert_eq!(roots(&data), vec![chosen.join(SUB), other.join(SUB)]);
        let found = chosen_roots(&data);
        assert!(!found.stays);
        // (Never the data folder or one inside it: those go with it; never a folder not Dobo's own.)
        keep_journal(&data, &Journal { from: data.join(WAITING), to: other.clone(), setting: String::new(), switched: false, error: None, had: vec![], id: id.clone(), data: data.clone() }).unwrap();
        assert_eq!(roots(&data), vec![chosen.join(SUB)]);
        assert_eq!(chosen_roots(&dir.join("none")), Chosen::default(), "no notes: none");
        let (own_chosen, own_other) = (found.roots[0].1.clone(), found.roots[1].1.clone());

        assert!(remove_own(&chosen.join(SUB), &own_chosen));
        assert!(!chosen.join(SUB).exists(), "Dobo's own folder went once emptied");
        for f in theirs {
            assert_eq!(std::fs::read(chosen.join(f)).unwrap(), b"x", "{f} stays");
        }
        assert!(chosen.is_dir(), "the chosen folder stays");
        // A file of yours in Dobo's folder: it stays, and so do the folders holding it.
        std::fs::write(other.join(SUB).join("pictures").join("2-0.png"), b"another Dobo's").unwrap();
        assert!(remove_own(&other.join(SUB), &own_other));
        for f in &ours {
            assert!(!other.join(SUB).join(f).exists(), "{f} went");
        }
        assert!(other.join(SUB).join("pictures").join("IMG_0002.jpg").is_file());
        assert!(other.join(SUB).join("pictures").join("2-0.png").is_file(), "named as Dobo names its own, never put there by it");
        assert!(mark_of(&other.join(SUB)).is_none(), "no longer said to be a Dobo's");
        assert!(!other.join(SUB).join(crate::pages::PICTURES).exists());
        assert!(remove_own(&dir.join("gone").join(SUB), &own_other), "a folder not there: nothing to do");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Recheck (audit-b recheck R1): files that waited on this PC while the stick was away go with
    /// any move made once it is back, before the watcher has moved them over: back to the default
    /// folder, they would otherwise stay in the waiting folder, which Dobo no longer looks in.
    #[test]
    fn a_move_takes_the_files_still_waiting_on_this_pc_with_it() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("waiting-too");
        let (data, usb) = (dir.join("data"), dir.join("usb"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 3);
        init(&data, &conn.lock().unwrap());
        plan(&data, Some(&usb), |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        // Unplugged: a picture and a page's picture wait on this PC.
        let away = dir.join("usb-away");
        std::fs::rename(&usb, &away).unwrap();
        recheck();
        let waiting = data.join(WAITING);
        assert_eq!(files_root(&data), waiting);
        std::fs::create_dir_all(waiting.join("pictures")).unwrap();
        let waited = waiting.join("pictures").join("1765000000000-0.png");
        std::fs::write(&waited, b"taken while away").unwrap();
        let note = db::create_note(&conn.lock().unwrap(), "W", "work", "soft", "Butter").unwrap();
        let pic = db::add_picture(&conn.lock().unwrap(), note.id, None, &waited.to_string_lossy()).unwrap().id;
        let page_pic = format!("{}.png", "b".repeat(64));
        std::fs::create_dir_all(waiting.join(crate::pages::PICTURES)).unwrap();
        std::fs::write(waiting.join(crate::pages::PICTURES).join(&page_pic), b"page pic while away").unwrap();
        // Back, Settings looks (its own recheck), and the default folder is chosen at once.
        std::fs::rename(&away, &usb).unwrap();
        assert!(recheck());
        plan(&data, None, |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert_eq!(files_root(&data), data);
        let p = path_of(&conn, pic);
        assert!(p.starts_with(&*data.join("pictures").to_string_lossy()) && Path::new(&p).is_file(), "the picture that waited: {p}");
        assert_eq!(std::fs::read(data.join(crate::pages::PICTURES).join(&page_pic)).unwrap(), b"page pic while away");
        assert!(ids.iter().all(|&id| Path::new(&path_of(&conn, id)).is_file()));
        assert!(!waiting.exists(), "nothing left waiting where Dobo no longer looks");
        forget();
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Recheck (audit-b recheck R2): Cancel removes only the copies the move made, never a file
    /// that was in the folder before it; and nothing at all from a folder that may be someone else's
    /// too (files there, no mark to say whose).
    #[test]
    fn a_cancel_never_removes_what_was_there_before_the_move() {
        cancelled(true);
        cancelled(false);
    }

    fn cancelled(alone: bool) {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("cancel-had");
        let (data, shared) = (dir.join("data"), dir.join("nas"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        fill(&data, &conn, 4);
        // Another Dobo's copy of the same picture, there already.
        let theirs = shared.join(SUB).join("pictures").join("0-0.png");
        std::fs::create_dir_all(theirs.parent().unwrap()).unwrap();
        std::fs::copy(data.join("pictures").join("0-0.png"), &theirs).unwrap();
        init(&data, &conn.lock().unwrap());
        if alone {
            mark(&shared.join(SUB), &Mark { id: place_id(&data), spot: "before".into(), only: Some(Home::of(&data)) }).unwrap();
        }
        plan(&data, Some(&shared), |_| Some(u64::MAX)).unwrap();
        // Something in the way of one copy: the move stops before its switch.
        let blocker = shared.join(SUB).join("pictures").join("3-0.png");
        std::fs::create_dir_all(blocker.join("x")).unwrap();
        assert!(run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).is_err());
        assert!(shared.join(SUB).join("pictures").join("1-0.png").is_file());
        cancel(&data).unwrap();
        assert_eq!(shared.join(SUB).join("pictures").join("1-0.png").exists(), !alone, "the move's own copy");
        assert!(theirs.is_file(), "what was there before stays");
        assert!(!waits(&data) && files_root(&data) == data);
        forget();
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Every file under `dir`, with its bytes (to see that nothing there changed).
    fn snapshot(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        fn walk(base: &Path, d: &Path, out: &mut Vec<(PathBuf, Vec<u8>)>) {
            for e in std::fs::read_dir(d).unwrap() {
                let p = e.unwrap().path();
                if p.is_dir() {
                    out.push((p.strip_prefix(base).unwrap().join(""), vec![]));
                    walk(base, &p, out);
                } else {
                    out.push((p.strip_prefix(base).unwrap().to_path_buf(), std::fs::read(&p).unwrap()));
                }
            }
        }
        let mut out = vec![];
        walk(dir, dir, &mut out);
        out.sort();
        out
    }

    /// Marker (audit-b recheck): another stick plugged in under the same letter is away, exactly
    /// as an unplugged one: nothing on it is taken for empty, moved off, cleaned or written to;
    /// new files wait on this PC; the right stick back is there again and they move over.
    #[test]
    fn another_stick_under_the_same_letter_is_away_and_never_touched() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("other-stick");
        let (data, usb) = (dir.join("data"), dir.join("E"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 12);
        init(&data, &conn.lock().unwrap());
        plan(&data, Some(&usb), |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        let m = mark_of(&usb.join(SUB)).unwrap();
        assert_eq!((m.id, m.only), (place_id(&data), Some(Home::of(&data))), "the mark: this Dobo's id, and the only data folder it serves");
        // A move back starts, Dobo quits halfway.
        plan(&data, None, |_| Some(u64::MAX)).unwrap();
        let stop = AtomicBool::new(false);
        assert_eq!(run(&data, &conn, &stop, &mut |m: &Moving| stop.store(m.done >= 4, Ordering::SeqCst)).unwrap_err(), "stopped");
        // The right stick out, another one in under the same letter: one with nothing of Dobo's,
        // then one with a "Dobo" folder of old files named as Dobo names its own, no mark.
        let right = dir.join("E-right");
        std::fs::rename(&usb, &right).unwrap();
        for other in ["bare", "old-dobo"] {
            std::fs::create_dir_all(usb.join("Holiday")).unwrap();
            std::fs::write(usb.join("Holiday").join("IMG_0001.jpg"), b"theirs").unwrap();
            if other == "old-dobo" {
                std::fs::create_dir_all(usb.join(SUB).join("pictures")).unwrap();
                let old = usb.join(SUB).join("pictures").join("1700000000000-0.png");
                std::fs::write(&old, b"old").unwrap();
                std::fs::File::options().write(true).open(&old).unwrap().set_modified(std::time::SystemTime::now() - std::time::Duration::from_secs(30 * 86_400)).unwrap();
            }
            let before = snapshot(&usb);
            // A start with it: away, the files' root the waiting folder.
            forget();
            assert_eq!(files_root_of(&data, &conn.lock().unwrap()), Some(data.join(WAITING)), "{other}: before the board starts too");
            init(&data, &conn.lock().unwrap());
            assert!(!reachable_for(&data), "{other}");
            assert_eq!(files_root(&data), data.join(WAITING));
            let v = view();
            assert!(!v.reachable && v.lost && !v.default, "{other}: {v:?}");
            // The move cut short waits ("away"): nothing switched, nothing removed, nothing copied.
            assert_eq!(run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap_err(), "away", "{other}");
            assert!(!resumable(&data));
            assert_eq!(chosen_in(&conn.lock().unwrap()), Some(usb.clone()));
            assert!(ids.iter().all(|&id| path_of(&conn, id).starts_with(&*right.to_string_lossy()) || path_of(&conn, id).starts_with(&*usb.to_string_lossy())));
            // No new move starts from it; Cancel leaves it alone too.
            assert_eq!(plan(&data, Some(&dir.join("F")), |_| Some(u64::MAX)).unwrap_err(), "moving");
            // The start's clean-up and the uninstall's skip it.
            crate::purge_in(&data, &conn.lock().unwrap()).unwrap();
            let found = chosen_roots(&data);
            assert!(found.stays && found.roots.iter().all(|(r, _)| !r.starts_with(&usb)), "{other}: {found:?}");
            assert_eq!(snapshot(&usb), before, "{other}: nothing on that stick changed");
            std::fs::remove_dir_all(&usb).unwrap();
        }
        // And with no move waiting: none starts from it ("away"), none to it either.
        let j = journal(&data).unwrap();
        std::fs::remove_file(data.join(JOURNAL)).unwrap();
        std::fs::create_dir_all(&usb).unwrap();
        recheck();
        assert_eq!(plan(&data, None, |_| Some(u64::MAX)).unwrap_err(), "away");
        assert_eq!(snapshot(&usb), vec![], "nothing written there");
        std::fs::remove_dir(&usb).unwrap();
        // The right one back: there, and the move carries on to its end.
        std::fs::rename(&right, &usb).unwrap();
        keep_journal(&data, &j).unwrap();
        assert!(recheck() && reachable_for(&data) && !view().lost);
        assert_eq!(files_root(&data), usb.join(SUB));
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        for &id in &ids {
            let p = path_of(&conn, id);
            assert!(p.starts_with(&*data.to_string_lossy()) && Path::new(&p).is_file(), "{p}");
        }
        assert!(!usb.join(SUB).exists(), "Dobo's folder there went with its mark once emptied");
        forget();
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Marker: a "Dobo" folder another Dobo marked is refused as "another-dobo", even empty or
    /// holding only files named as Dobo names its own; this Dobo's own from before is taken.
    #[test]
    fn a_dobo_folder_marked_by_another_dobo_is_refused_and_this_dobos_own_is_taken() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("other-mark");
        let (data, nas, mine) = (dir.join("data"), dir.join("nas"), dir.join("mine"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        fill(&data, &conn, 3);
        init(&data, &conn.lock().unwrap());
        let theirs = Mark { id: "another-dobos-id".into(), spot: "theirs".into(), only: None };
        mark(&nas.join(SUB), &theirs).unwrap();
        assert_eq!(plan(&data, Some(&nas), |_| Some(u64::MAX)).unwrap_err(), "another-dobo", "only its mark");
        std::fs::create_dir_all(nas.join(SUB).join("pictures")).unwrap();
        std::fs::write(nas.join(SUB).join("pictures").join("5-0.png"), b"theirs").unwrap();
        assert_eq!(plan(&data, Some(&nas), |_| Some(u64::MAX)).unwrap_err(), "another-dobo", "Dobo's kind of files, another's mark");
        assert!(journal(&data).is_none());
        assert_eq!(mark_of(&nas.join(SUB)), Some(theirs), "its mark kept");
        // An unreadable mark (here: a folder by its name) is nobody's: refused too.
        std::fs::create_dir_all(mine.join(SUB).join(MARK)).unwrap();
        assert_eq!(plan(&data, Some(&mine), |_| Some(u64::MAX)).unwrap_err(), "not-empty");
        std::fs::remove_dir(mine.join(SUB).join(MARK)).unwrap();
        // This Dobo's own place from before, with a file it left there: taken, still its own.
        mark(&mine.join(SUB), &Mark { id: place_id(&data), spot: "before".into(), only: Some(Home::of(&data)) }).unwrap();
        std::fs::create_dir_all(mine.join(SUB).join("pictures")).unwrap();
        std::fs::write(mine.join(SUB).join("pictures").join("99-0.png"), b"left").unwrap();
        plan(&data, Some(&mine), |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert_eq!(files_root(&data), mine.join(SUB));
        assert_eq!(alone(&mine.join(SUB), &place_id(&data), &Home::of(&data)).as_deref(), Some("before"), "its number, and its list with it");
        assert_eq!(std::fs::read(mine.join(SUB).join("pictures").join("99-0.png")).unwrap(), b"left");
        assert_eq!(std::fs::read(nas.join(SUB).join("pictures").join("5-0.png")).unwrap(), b"theirs");
        forget();
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Marker: a "Dobo" folder deleted by hand stays away for good (never taken for empty, not
    /// even made again by hand), nothing moves off it; "Forget that folder" (`forget_place`),
    /// refused while it is there, goes back to the data folder with nothing moved from it: what
    /// waited on this PC is kept, and what a move cut short had copied is pointed at.
    #[test]
    fn a_dobo_folder_deleted_by_hand_is_away_for_good_until_forgotten() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = temp("deleted");
        let (data, chosen) = (dir.join("data"), dir.join("Files"));
        std::fs::create_dir_all(&data).unwrap();
        let conn = notes(&data);
        let ids = fill(&data, &conn, 20);
        init(&data, &conn.lock().unwrap());
        plan(&data, Some(&chosen), |_| Some(u64::MAX)).unwrap();
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert_eq!(forget_place(&data).unwrap_err(), "not-away", "refused while it is there");
        // A move back starts and stops; then the "Dobo" folder is deleted by hand.
        plan(&data, None, |_| Some(u64::MAX)).unwrap();
        let stop = AtomicBool::new(false);
        assert_eq!(run(&data, &conn, &stop, &mut |m: &Moving| stop.store(m.done >= 5, Ordering::SeqCst)).unwrap_err(), "stopped");
        std::fs::remove_dir_all(chosen.join(SUB)).unwrap();
        recheck();
        assert!(!reachable_for(&data) && view().lost);
        assert_eq!(run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap_err(), "away");
        assert_eq!(chosen_in(&conn.lock().unwrap()), Some(chosen.clone()), "nothing switched");
        // Made again by hand, empty: still not Dobo's.
        std::fs::create_dir_all(chosen.join(SUB)).unwrap();
        assert!(!recheck() && !reachable_for(&data) && !resumable(&data));
        // A picture and a page's picture taken meanwhile wait on this PC.
        let waiting = data.join(WAITING);
        assert_eq!(files_root(&data), waiting);
        std::fs::create_dir_all(waiting.join("pictures")).unwrap();
        let waited = waiting.join("pictures").join("1765000000000-0.png");
        std::fs::write(&waited, b"taken meanwhile").unwrap();
        let note = db::create_note(&conn.lock().unwrap(), "W", "work", "soft", "Butter").unwrap();
        let pic = db::add_picture(&conn.lock().unwrap(), note.id, None, &waited.to_string_lossy()).unwrap().id;
        let page_pic = format!("{}.png", "d".repeat(64));
        std::fs::create_dir_all(waiting.join(crate::pages::PICTURES)).unwrap();
        std::fs::write(waiting.join(crate::pages::PICTURES).join(&page_pic), b"page pic meanwhile").unwrap();
        // Another move waiting (past its switch): not forgotten with it.
        let cut = journal(&data).unwrap();
        keep_journal(&data, &Journal { switched: true, from: dir.join("elsewhere").join(SUB), ..cut.clone() }).unwrap();
        assert_eq!(forget_place(&data).unwrap_err(), "moving");
        keep_journal(&data, &cut).unwrap();
        // Forgotten: back to the data folder, nothing moved from the folder given up on.
        assert!(forget_place(&data).unwrap().is_some());
        run(&data, &conn, &AtomicBool::new(false), &mut |_: &Moving| {}).unwrap();
        assert!(journal(&data).is_none());
        assert_eq!(chosen_in(&conn.lock().unwrap()), None);
        assert_eq!(files_root(&data), data);
        let v = view();
        assert!(v.default && v.reachable && !v.lost && v.stuck.is_none(), "{v:?}");
        let p = path_of(&conn, pic);
        assert!(p.starts_with(&*data.join("pictures").to_string_lossy()), "{p}");
        assert_eq!(std::fs::read(&p).unwrap(), b"taken meanwhile");
        assert_eq!(std::fs::read(data.join(crate::pages::PICTURES).join(&page_pic)).unwrap(), b"page pic meanwhile");
        assert!(!waiting.exists());
        // What the move cut short had copied here is pointed at; the rest keep their paths (missing).
        let (here, missing): (Vec<String>, Vec<String>) = ids.iter().map(|&id| path_of(&conn, id)).partition(|p| p.starts_with(&*data.to_string_lossy()));
        assert!(here.len() >= 4 && !missing.is_empty(), "{here:?} {missing:?}");
        assert!(here.iter().all(|p| Path::new(p).is_file()));
        assert!(missing.iter().all(|p| p.starts_with(&*chosen.join(SUB).to_string_lossy())));
        assert!(chosen.join(SUB).is_dir(), "nothing removed there");
        assert!(forget_place(&data).unwrap().is_none(), "nothing chosen: nothing to do");
        forget();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn dobos_own_names() {
        assert!(own_name("pictures", "1765000000000-3.webp"));
        assert!(!own_name("pictures", "IMG_0001.jpg") && !own_name("pictures", "2024-07-01.png") && !own_name("pictures", "1-0"));
        assert!(own_name("backgrounds", "17.jpg") && !own_name("backgrounds", "17-1.jpg"));
        assert!(own_name("previews", "preview-0123456789abcdef.jpg") && !own_name("previews", "preview-1.jpg"));
        assert!(own_name(crate::pages::PICTURES, &"0".repeat(64)) && !own_name(crate::pages::PICTURES, "photo.png"));
        assert!(own_thumb("pictures", "1-0.png.10x10.webp") && !own_thumb("pictures", "1-0.png") && !own_thumb("pictures", "holiday.jpg.10x10.webp"));
    }
}
