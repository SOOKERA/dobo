// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Release tool (run from a terminal by scripts/release.ps1, never by users):
//!   Dobo.exe --release sign EXE VERSION [NOTES]   writes latest.json next to EXE
//!   Dobo.exe --release sign EXE VERSION --notes-file PATH
//!                                                  the same, the notes read from a UTF-8 file (what
//!                                                  release.ps1 uses: Windows PowerShell 5.1 splits
//!                                                  an argument with a " in it)
//!   Dobo.exe --release public                      prints the public key of the signing key
//!
//! The private key lives in %USERPROFILE%\.dobo-signing\dobo-signing.key (or DOBO_SIGNING_DIR):
//! never in the project. Its backup is in the Sookera vault (secrets/dobo/dobo-signing.key.age).
//! Losing it means Dobo can't take updates any more: users would have to install a new version
//! by hand.

use std::path::{Path, PathBuf};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};

use crate::updates::{Manifest, signed_message};

fn key_dir() -> PathBuf {
    if let Some(d) = std::env::var_os("DOBO_SIGNING_DIR") {
        return PathBuf::from(d);
    }
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
    home.join(".dobo-signing")
}

fn key_file() -> PathBuf {
    key_dir().join("dobo-signing.key")
}

pub fn main(args: Vec<String>) -> i32 {
    let rest: Vec<&str> = args.iter().skip(1).map(String::as_str).collect();
    let r = match rest.as_slice() {
        ["public"] => signing_key().map(|k| B64.encode(k.verifying_key().to_bytes())),
        ["sign", exe, version] => sign(Path::new(exe), version, ""),
        ["sign", exe, version, "--notes-file", file] => notes_from(Path::new(file)).and_then(|notes| sign(Path::new(exe), version, &notes)),
        ["sign", exe, version, notes] if !notes.starts_with("--") => sign(Path::new(exe), version, notes),
        _ => Err("Use: --release public | --release sign EXE VERSION [NOTES | --notes-file PATH]".into()),
    };
    match r {
        Ok(msg) => {
            println!("{msg}");
            0
        }
        Err(e) => {
            eprintln!("{e}");
            1
        }
    }
}

/// The notes as written in the file: UTF-8 (a BOM taken off), one final line end taken off.
fn notes_from(file: &Path) -> Result<String, String> {
    let text = std::fs::read_to_string(file).map_err(|e| format!("Can't read the notes in {} ({e}).", file.display()))?;
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let text = text.strip_suffix('\n').map(|t| t.strip_suffix('\r').unwrap_or(t)).unwrap_or(text);
    Ok(text.to_string())
}

fn signing_key() -> Result<SigningKey, String> {
    let text = std::fs::read_to_string(key_file()).map_err(|e| format!("No signing key at {} ({e}).", key_file().display()))?;
    let seed: [u8; 32] = B64
        .decode(text.trim_start_matches('\u{feff}').trim())
        .map_err(|_| "The signing key file is damaged.".to_string())?
        .try_into()
        .map_err(|_| "The signing key file is damaged.".to_string())?;
    Ok(SigningKey::from_bytes(&seed))
}

fn sign(exe: &Path, version: &str, notes: &str) -> Result<String, String> {
    let key = signing_key()?;
    let bytes = std::fs::read(exe).map_err(|e| format!("Can't read {}: {e}", exe.display()))?;
    let sha256 = format!("{:x}", Sha256::digest(&bytes));
    let size = bytes.len() as u64;
    let signature = B64.encode(key.sign(signed_message(version, &sha256, size, notes).as_bytes()).to_bytes());
    let m = Manifest { version: version.into(), sha256, size, notes: notes.into(), signature };
    crate::updates::verify(&m).map_err(|e| format!("Signed, but the app's public key doesn't match this key: {e}"))?;
    let out = exe.with_file_name("latest.json");
    std::fs::write(&out, serde_json::to_string_pretty(&m).map_err(|e| e.to_string())? + "\n").map_err(|e| e.to_string())?;
    Ok(format!("Wrote {}", out.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Notes from a file come back exactly, straight quotes and French spaces included.
    #[test]
    fn reads_the_notes_from_a_file() {
        let dir = std::env::temp_dir().join(format!("dobo-notes-{}-{:?}", crate::db::now_ms(), std::thread::current().id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("notes.txt");
        let notes = "Dobo says \"hello\" twice.\n\nEn français\u{a0}: «\u{a0}bonjour\u{a0}»\u{202f}!";
        for (written, why) in [(notes.to_string(), "as is"), (format!("\u{feff}{notes}\r\n"), "BOM and CRLF"), (format!("{notes}\n"), "LF")] {
            std::fs::write(&f, written).unwrap();
            assert_eq!(notes_from(&f).unwrap(), notes, "{why}");
        }
        assert!(notes_from(&dir.join("none.txt")).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A flag is never taken for the notes; anything else gets the usage line (nothing signed).
    #[test]
    fn refuses_odd_arguments() {
        let run = |v: &[&str]| main(std::iter::once("--release").chain(v.iter().copied()).map(String::from).collect());
        assert_eq!(run(&["sign", "x.exe", "1.0.0", "--notes-file"]), 1);
        assert_eq!(run(&["sign", "x.exe", "1.0.0", "--notes"]), 1);
        assert_eq!(run(&["sign", "x.exe", "1.0.0", "--notes-file", "a", "b"]), 1);
        assert_eq!(run(&["nothing"]), 1);
    }
}
