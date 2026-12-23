// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Whether a "Dobo" folder in a chosen folder is this Dobo's alone, and which files in it are its
//! to remove. One rule: **a file goes from there only when it is certain that nobody else can need
//! it; anything less than certain, it stays, for ever if need be.** Certain is all of this:
//!
//! - **The folder has only ever served one data folder**, this one (`alone`). Its mark (`MARK`)
//!   says which (`Mark::only`, a `Home`): known by its own number on its drive, that drive's
//!   letter and number, and the computer. Renamed, moved on its drive, or its computer renamed, it
//!   is the same one. Any other data folder with the same notes' id (copied whole, moved to
//!   another drive, on another computer: which of them can't be told) takes that word out of the
//!   mark as it first looks, for good: from then on they all show, write and copy there, and none
//!   of them ever removes anything. Nobody is asked: sharing it harms nothing.
//! - **This Dobo put the file there itself** (`LIST`, in the data folder, never in the notes nor in
//!   the chosen folder). A file that was there already is somebody's, whatever its name, also when
//!   the same one is dropped here. Each line starts with the folder's own number (`Mark::spot`,
//!   given when it is marked).
//! - **Its notes let it go** (lib.rs `KeptFiles`).

use super::{MARK, own_name, own_thumb};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

/// In the data folder: the files this Dobo put in the folder chosen for them.
pub const LIST: &str = "files-put.txt";

/// A data folder, as told from any other. (Numbers only: nothing in the mark names a person, a
/// folder or a computer.)
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
pub struct Home {
    /// Its drive (a number made from its letter, or its share's name), and that drive's number.
    pub drive: String,
    pub volume: u64,
    /// Its own number on that drive, never given again there (0: not known, or a drive that gives
    /// none for good, exFAT).
    pub folder: u64,
    /// The computer ("": not known): not its name, which changes (`this_machine`).
    pub machine: String,
}

/// What a mark says. (One that can't be read: all empty, nobody's.)
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
pub struct Mark {
    /// The notes it serves (`super::ID_SETTING`).
    pub id: String,
    /// Its own number (`LIST`).
    pub spot: String,
    /// The only data folder it has ever served (None: more than one, or it can't be told).
    pub only: Option<Home>,
}

/// This computer: a number made from the one its maker gave it, which stays when it is renamed and
/// which a disk copied whole into another one doesn't take along ("": it has none).
fn this_machine() -> String {
    static ONCE: OnceLock<String> = OnceLock::new();
    ONCE.get_or_init(|| maker_number(&firmware()).map(|n| hex8(&[b"Dobo", &n[..]].concat())).unwrap_or_default()).clone()
}

fn hex8(of: &[u8]) -> String {
    Sha256::digest(of)[..8].iter().map(|b| format!("{b:02x}")).collect()
}

/// What the computer's firmware says of it (its SMBIOS tables; empty: it can't be asked).
fn firmware() -> Vec<u8> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::SystemInformation::{GetSystemFirmwareTable, RSMB};
        // SAFETY: asked for its size first, then into a buffer of that size.
        let size = unsafe { GetSystemFirmwareTable(RSMB, 0, std::ptr::null_mut(), 0) };
        let mut out = vec![0u8; size as usize];
        let got = unsafe { GetSystemFirmwareTable(RSMB, 0, out.as_mut_ptr(), size) };
        if got == 0 || got > size { vec![] } else { out }
    }
    #[cfg(not(windows))]
    {
        vec![]
    }
}

/// The computer's own number (its UUID) in the tables `raw`: an 8-byte head, then the tables, each
/// its kind, its length, its values, its words up to two zeros. None: none there, or one of those
/// some makers put in every computer.
fn maker_number(raw: &[u8]) -> Option<[u8; 16]> {
    let mut rest = raw.get(8..)?;
    while let [kind, len, ..] = *rest {
        let table = rest.get(..usize::from(len).max(4))?;
        if kind == 1 {
            let n: [u8; 16] = table.get(8..24)?.try_into().ok()?;
            let same_everywhere = n.iter().all(|b| *b == n[0])
                || n == [0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7, 0, 8, 0, 9]
                || n[8..] == [0x90, 0xab, 0xcd, 0xde, 0xef, 0xaa, 0xbb, 0xcc];
            return (!same_everywhere).then_some(n);
        }
        let words = &rest[table.len()..];
        rest = &words[words.windows(2).position(|w| w == [0, 0])? + 2..];
    }
    None
}

/// The number of the drive `dir` is on, and the folder's own there (0: not known, or not one that
/// stays its own).
fn numbers_of(dir: &Path) -> (u64, u64) {
    #[cfg(windows)]
    {
        use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
        use windows_sys::Win32::Storage::FileSystem::{BY_HANDLE_FILE_INFORMATION, FILE_FLAG_BACKUP_SEMANTICS, GetFileInformationByHandle, GetVolumeInformationByHandleW};
        /// (winnt.h FILE_SUPPORTS_OPEN_BY_FILE_ID: its numbers are for good. NTFS, ReFS.)
        const NUMBERS_FOR_GOOD: u32 = 0x0100_0000;
        // (Asks for no right on it: only what it is.)
        let Ok(f) = std::fs::OpenOptions::new().access_mode(0).custom_flags(FILE_FLAG_BACKUP_SEMANTICS).open(dir) else { return (0, 0) };
        let mut kind = 0u32;
        // SAFETY: a plain struct of numbers, filled by the calls; the handle lives through them.
        let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
        let known = unsafe {
            GetFileInformationByHandle(f.as_raw_handle() as _, &mut info) != 0
                && GetVolumeInformationByHandleW(f.as_raw_handle() as _, std::ptr::null_mut(), 0, std::ptr::null_mut(), std::ptr::null_mut(), &mut kind, std::ptr::null_mut(), 0) != 0
        };
        if !known || kind & NUMBERS_FOR_GOOD == 0 {
            return (0, 0);
        }
        (u64::from(info.dwVolumeSerialNumber), (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow))
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
        (0, 0)
    }
}

/// The drive of a path ("d:", "\\server\share"), its letter case and `\\?\` aside.
fn drive_of(p: &Path) -> String {
    use std::path::{Component, Prefix};
    let Some(Component::Prefix(x)) = p.components().next() else { return String::new() };
    match x.kind() {
        Prefix::Disk(d) | Prefix::VerbatimDisk(d) => format!("{}:", char::from(d).to_ascii_lowercase()),
        Prefix::UNC(s, d) | Prefix::VerbatimUNC(s, d) => format!(r"\\{}\{}", s.to_string_lossy(), d.to_string_lossy()).to_lowercase(),
        _ => x.as_os_str().to_string_lossy().to_lowercase(),
    }
}

impl Home {
    pub fn of(data: &Path) -> Home {
        let (volume, folder) = numbers_of(data);
        let drive = drive_of(data);
        Home { drive: if drive.is_empty() { drive } else { hex8(drive.as_bytes()) }, volume, folder, machine: this_machine() }
    }

    /// Certainly the same data folder: nothing about it unknown, nothing different.
    pub fn is(&self, o: &Home) -> bool {
        self.volume != 0 && self.folder != 0 && !self.drive.is_empty() && !self.machine.is_empty() && self == o
    }
}

/// A number of its own for a folder newly marked.
pub fn new_spot() -> String {
    crate::wall::random_bytes::<8>().iter().map(|b| format!("{b:02x}")).collect()
}

/// The mark in the root `root` (None: no mark there; an unreadable one: nobody's).
pub fn mark_of(root: &Path) -> Option<Mark> {
    match std::fs::read_to_string(root.join(MARK)) {
        Ok(t) => Some(serde_json::from_str(&t).unwrap_or_default()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => Some(Mark::default()),
    }
}

/// The mark `m` written in the root `root` (made if need be), whole or not at all.
pub fn mark(root: &Path, m: &Mark) -> std::io::Result<()> {
    std::fs::create_dir_all(root)?;
    write_whole(&root.join(MARK), &serde_json::to_string(m)?)
}

fn write_whole(to: &Path, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    let part = PathBuf::from(format!("{}.part", to.to_string_lossy()));
    // (On the disk before it has its name: a PC turned off just then leaves the old one, or this
    // one, never an empty one.)
    let done = std::fs::File::create(&part)
        .and_then(|mut f| f.write_all(text.as_bytes()).and_then(|()| f.sync_all()))
        .and_then(|()| std::fs::rename(&part, to));
    if done.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    done
}

/// The mark `m` of the root `root`, these notes' own, as it is once the data folder `me` has seen
/// it: one that said another data folder says none from now on, for good.
pub fn seen_by(root: &Path, m: Mark, me: &Home) -> Mark {
    if m.only.as_ref().is_none_or(|h| h.is(me)) {
        return m;
    }
    let m = Mark { only: None, ..m };
    // (One that can't be written: the next look tries again. Nothing is removed there meanwhile.)
    if let Err(e) = mark(root, &m) {
        eprintln!("Dobo's mark in {} couldn't say that it serves more than one: {e}", root.display());
    }
    m
}

/// The number (`Mark::spot`) of the root `root` when it is certain that it has only ever served
/// the notes `id` in the data folder `me`. Read from its mark each time: another one may have come
/// since. None: nothing there may be removed.
pub fn alone(root: &Path, id: &str, me: &Home) -> Option<String> {
    mark_of(root).filter(|m| !id.is_empty() && m.id == id && !m.spot.is_empty() && m.only.as_ref().is_some_and(|h| h.is(me))).map(|m| m.spot)
}

// ---- The files this Dobo put there ----

/// One change of the list at a time.
static ONE: Mutex<()> = Mutex::new(());

/// A file of a root by its path from there, as the list has it ("pictures/1-0.png", lower case).
pub fn listed(rel: &Path) -> String {
    rel.to_string_lossy().replace('\\', "/").to_lowercase()
}

/// The files of its own in one root.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Own(HashSet<String>);

impl Own {
    /// Those `data`'s list has for the folder numbered `spot`.
    pub fn read(data: &Path, spot: &str) -> Own {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        if spot.is_empty() {
            return Own::default();
        }
        Own(lines(data).iter().filter_map(|l| l.strip_prefix(spot)?.strip_prefix('/').map(String::from)).collect())
    }

    /// Whether the file `rel` (from the root) is one, or a thumb made of one.
    pub fn has(&self, rel: &Path) -> bool {
        names(rel).iter().any(|n| self.0.contains(n))
    }
}

/// What the file `rel` (from its root) stands for: itself, or for a thumb the picture it was made
/// of (every one its name may say).
pub fn names(rel: &Path) -> Vec<String> {
    let said = listed(rel);
    let parts: Vec<&str> = said.split('/').collect();
    match parts[..] {
        [folder, crate::thumbs::DIR, thumb] if own_thumb(folder, thumb) => {
            thumb.match_indices('.').map(|(i, _)| &thumb[..i]).filter(|n| own_name(folder, n)).map(|n| format!("{folder}/{n}")).collect()
        }
        _ => vec![said],
    }
}

fn lines(data: &Path) -> Vec<String> {
    std::fs::read(data.join(LIST)).map(|b| String::from_utf8_lossy(&b).lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect()).unwrap_or_default()
}

/// The file `rel` noted as put by this Dobo in the folder numbered `spot`.
pub fn put(data: &Path, spot: &str, rel: &Path) {
    use std::io::Write;
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    if spot.is_empty() {
        return;
    }
    // (On a line of its own, also after one cut short.)
    let line = format!("\n{spot}/{}\n", listed(rel));
    if let Err(e) = std::fs::OpenOptions::new().create(true).append(true).open(data.join(LIST)).and_then(|mut f| f.write_all(line.as_bytes())) {
        // (It then stays there for good, as somebody's: never the other way round.)
        eprintln!("{} couldn't be noted as Dobo's own: {e}", rel.display());
    }
}

/// `gone` (None: every one) of the folder numbered `spot` off the list.
pub fn let_go(data: &Path, spot: &str, gone: Option<&HashSet<String>>) {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let mut all = lines(data);
    let before = all.len();
    let mut seen = HashSet::new();
    all.retain(|l| seen.insert(l.clone()) && !l.strip_prefix(spot).and_then(|l| l.strip_prefix('/')).is_some_and(|n| gone.is_none_or(|g| g.contains(n))));
    if all.len() == before {
        return;
    }
    let file = data.join(LIST);
    let done = if all.is_empty() { std::fs::remove_file(&file) } else { write_whole(&file, &format!("{}\n", all.join("\n"))) };
    if let Err(e) = done {
        eprintln!("The list of Dobo's own files couldn't be put right: {e}");
    }
}
