// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Names of files and folders from names of notes and boards, and the links between them: what
//! Windows refuses handled, two of one name in a folder kept apart whatever their letter case.

use std::collections::{HashMap, HashSet};

/// Refused by Windows in a name, or read as something else in a link by a Markdown app (a place
/// in the page, `#` and `^`; a link's own brackets), or in a short name Windows makes (`~1`).
const REFUSED: &str = "<>:\"/\\|?*#^[]~";

/// Marks that turn the writing round, shown as nothing: a name never hides what it is.
fn hidden(c: char) -> bool {
    matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
}

/// `title` as a file's or a folder's name, `room` UTF-16 units at most (empty: nothing of it can
/// be one). "AC/DC" is "AC-DC", "Dune: Part 2" is "Dune - Part 2", "CON" is "CON_".
pub fn safe(title: &str, room: usize) -> String {
    let mut s = String::new();
    let mut gap = false;
    for c in title.chars().filter(|c| !hidden(*c)) {
        if REFUSED.contains(c) || (c.is_control() && !c.is_whitespace()) {
            gap = true;
            continue;
        }
        if c.is_whitespace() && c != '\u{a0}' && c != '\u{202f}' {
            if gap && !s.is_empty() {
                s.push_str(if s.ends_with(' ') { "-" } else { " -" });
            }
            gap = false;
            if !s.is_empty() && !s.ends_with(' ') {
                s.push(' ');
            }
            continue;
        }
        if gap && !s.is_empty() {
            s.push('-');
        }
        gap = false;
        // (A name starting with a dot is hidden by many apps.)
        if !(s.is_empty() && c == '.') {
            s.push(c);
        }
    }
    let mut s = cut(s.trim_end_matches(['-', ' ']), room);
    if !s.is_empty() && crate::thumbs::own_name(&s).is_none() {
        // (A device's, whatever follows its first dot.)
        let at = s.find('.').unwrap_or(s.len());
        s.insert(s[..at].trim_end().len(), '_');
    }
    s
}

/// `s` cut to `room` UTF-16 units, never inside a letter and its accents or an emoji's parts, nor
/// ending with what Windows takes off a name.
fn cut(s: &str, room: usize) -> String {
    let joins = |c: char| matches!(c, '\u{200d}' | '\u{fe00}'..='\u{fe0f}' | '\u{300}'..='\u{36f}' | '\u{1f3fb}'..='\u{1f3ff}');
    let mut out = String::new();
    let mut units = 0;
    for c in s.chars() {
        units += c.len_utf16();
        if units > room {
            // (The letter this accent is for goes with it; so does what a joiner held.)
            if joins(c) {
                while out.pop().is_some_and(joins) {}
            }
            while out.ends_with('\u{200d}') {
                out.pop();
                while out.pop().is_some_and(joins) {}
            }
            break;
        }
        out.push(c);
    }
    out.trim_end_matches(|c: char| c == '.' || c.is_whitespace()).to_string()
}

/// The names taken in each folder (by its number).
#[derive(Default)]
pub struct Taken {
    names: HashSet<(usize, String)>,
    next: HashMap<(usize, String), usize>,
}

impl Taken {
    /// `stem` + `end` (".md", or "" for a folder) when no other in `dir` has it, else the first
    /// free of "stem (2)", "stem (3)"…
    pub fn free(&mut self, dir: usize, stem: &str, end: &str) -> String {
        let name = format!("{stem}{end}");
        if self.names.insert((dir, same(&name))) {
            return name;
        }
        let n = self.next.entry((dir, same(&name))).or_insert(2);
        loop {
            let name = format!("{stem} ({n}){end}");
            *n += 1;
            if self.names.insert((dir, same(&name))) {
                return name;
            }
        }
    }
}

/// What two names that Windows can't keep in one folder share.
fn same(name: &str) -> String {
    name.to_lowercase().to_uppercase()
}

/// A path's parts as a link's address in Markdown ("../Books/Dune%20%282%29.md" for `["..",
/// "Books", "Dune (2).md"]`: its own signs encoded, letters of any language as they are).
pub fn address<'a>(parts: impl IntoIterator<Item = &'a str>) -> String {
    parts.into_iter().map(encoded).collect::<Vec<_>>().join("/")
}

fn encoded(part: &str) -> String {
    let mut out = String::new();
    for c in part.chars() {
        if (c.is_ascii() && !c.is_ascii_alphanumeric() && !"-_.!,;=+@'".contains(c)) || c.is_whitespace() || c.is_control() {
            let mut buf = [0; 4];
            for b in c.encode_utf8(&mut buf).bytes() {
                out.push_str(&format!("%{b:02X}"));
            }
        } else {
            out.push(c);
        }
    }
    out
}
