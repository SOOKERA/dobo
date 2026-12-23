// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! What an export writes on the disk. Every file and folder is made new, or not at all: one that
//! is there is never written over. What was made is taken back when the export stops half way
//! (`Drop`), file by file, and a folder only once empty: what isn't ours is never deleted.

use std::io::{Error, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

/// Why an export stopped (a refusal's code: `code`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stop {
    Full,
    NotWritable,
}

impl Stop {
    pub fn code(self) -> &'static str {
        match self {
            Stop::Full => "full",
            Stop::NotWritable => "not-writable",
        }
    }
}

impl From<Error> for Stop {
    fn from(e: Error) -> Stop {
        // (ERROR_HANDLE_DISK_FULL, ERROR_DISK_FULL, ERROR_DISK_QUOTA_EXCEEDED.)
        let full = matches!(e.raw_os_error(), Some(39 | 112 | 1295)) || matches!(e.kind(), ErrorKind::StorageFull | ErrorKind::QuotaExceeded);
        if full { Stop::Full } else { Stop::NotWritable }
    }
}

#[derive(Default)]
pub struct Out {
    files: Vec<PathBuf>,
    dirs: Vec<PathBuf>,
    done: bool,
    /// Tests: what happens before anything is written, and the room left on the disk.
    #[cfg(test)]
    before: Option<Box<dyn FnMut()>>,
    #[cfg(test)]
    room: Option<u64>,
}

impl Out {
    #[cfg(test)]
    pub fn tried(room: Option<u64>, before: Option<Box<dyn FnMut()>>) -> Out {
        let mut out = Out::default();
        (out.room, out.before) = (room, before);
        out
    }
    /// A new folder. One of that name there already: refused.
    pub fn dir(&mut self, path: &Path) -> Result<(), Stop> {
        self.asked();
        std::fs::create_dir(path)?;
        self.dirs.push(path.to_path_buf());
        Ok(())
    }

    /// A new file holding `bytes`. One of that name there already: refused.
    pub fn file(&mut self, path: &Path, bytes: &[u8]) -> Result<(), Stop> {
        self.asked();
        let mut f = self.new_file(path)?;
        self.write(&mut f, bytes)
    }

    /// A copy of `from` as the new file `to`. False: `from` isn't there, or can't be read to its
    /// end (nothing is left of the copy then).
    pub fn copy(&mut self, from: &Path, to: &Path) -> Result<bool, Stop> {
        self.asked();
        // (A folder of that name can be opened on some systems: never a file.)
        let Ok(mut source) = std::fs::File::open(from) else { return Ok(false) };
        if !source.metadata().is_ok_and(|m| m.is_file()) {
            return Ok(false);
        }
        let mut f = self.new_file(to)?;
        let mut buf = vec![0; 1 << 18];
        loop {
            match source.read(&mut buf) {
                Ok(0) => return Ok(true),
                Ok(n) => self.write(&mut f, &buf[..n])?,
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(_) => {
                    drop(f);
                    std::fs::remove_file(to)?;
                    self.files.pop();
                    return Ok(false);
                }
            }
        }
    }

    fn new_file(&mut self, path: &Path) -> Result<std::fs::File, Stop> {
        let f = std::fs::OpenOptions::new().write(true).create_new(true).open(path)?;
        self.files.push(path.to_path_buf());
        Ok(f)
    }

    fn write(&mut self, f: &mut std::fs::File, bytes: &[u8]) -> Result<(), Stop> {
        #[cfg(test)]
        if let Some(room) = &mut self.room {
            *room = room.checked_sub(bytes.len() as u64).ok_or(Stop::Full)?;
        }
        Ok(f.write_all(bytes)?)
    }

    fn asked(&mut self) {
        #[cfg(test)]
        if let Some(f) = &mut self.before {
            f();
        }
    }

    /// `from`, made here, gets its real name `to`, never in place of something there (false:
    /// something has that name now).
    pub fn name(&mut self, from: &Path, to: &Path) -> Result<bool, Stop> {
        // (A folder just written may be held a moment by an antivirus or Windows' own search.)
        for wait in [0, 50, 100, 200, 400, 800, 1600] {
            std::thread::sleep(std::time::Duration::from_millis(wait));
            match rename_new(from, to) {
                Ok(()) => {
                    for p in self.files.iter_mut().chain(&mut self.dirs) {
                        if let Ok(rest) = p.strip_prefix(from) {
                            *p = if rest.as_os_str().is_empty() { to.to_path_buf() } else { to.join(rest) };
                        }
                    }
                    return Ok(true);
                }
                Err(_) if to.symlink_metadata().is_ok() => return Ok(false),
                Err(_) => {}
            }
        }
        Err(Stop::NotWritable)
    }

    /// All of it is there: it stays.
    pub fn done(mut self) {
        self.done = true;
    }
}

impl Drop for Out {
    fn drop(&mut self) {
        if self.done {
            return;
        }
        for f in self.files.iter().rev() {
            let _ = std::fs::remove_file(f);
        }
        for d in self.dirs.iter().rev() {
            let _ = std::fs::remove_dir(d);
        }
    }
}

/// A rename that never replaces (Rust's own does).
#[cfg(windows)]
fn rename_new(from: &Path, to: &Path) -> std::io::Result<()> {
    // (A path longer than Windows' old limit is said the way that has none.)
    let wide = |p: &Path| -> Vec<u16> {
        let text = p.to_string_lossy();
        let long = text.encode_utf16().count() > 240 && !text.starts_with(r"\\?\");
        let said = match text.strip_prefix(r"\\") {
            _ if !long => text.to_string(),
            Some(share) => format!(r"\\?\UNC\{share}"),
            None => format!(r"\\?\{text}"),
        };
        said.encode_utf16().chain([0]).collect()
    };
    let (from, to) = (wide(from), wide(to));
    // SAFETY: two NUL-terminated paths that live through the call.
    let ok = unsafe { windows_sys::Win32::Storage::FileSystem::MoveFileExW(from.as_ptr(), to.as_ptr(), 0) };
    if ok == 0 { Err(Error::last_os_error()) } else { Ok(()) }
}

#[cfg(not(windows))]
fn rename_new(from: &Path, to: &Path) -> std::io::Result<()> {
    if to.symlink_metadata().is_ok() {
        return Err(ErrorKind::AlreadyExists.into());
    }
    std::fs::rename(from, to)
}
