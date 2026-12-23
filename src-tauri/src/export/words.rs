// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Words compared, and put in order, as the page does both (src/lib/listFilter.ts `folded`; cells.ts
//! `compareKeys`, the browser's own order of names): no capitals, no accents, numbers as numbers. The
//! same cases hold the two together (src/lib/list.cases.json).

use icu_normalizer::DecomposingNormalizerBorrowed;
use icu_normalizer::properties::CanonicalCombiningClassMapBorrowed;
use std::cmp::Ordering;

/// Accents apart from their letters, then left out.
fn bare(s: &str, by: &DecomposingNormalizerBorrowed) -> String {
    let marks = const { CanonicalCombiningClassMapBorrowed::new() };
    by.normalize(s).chars().filter(|c| marks.get_u8(*c) == 0).collect()
}

/// As a filter compares words: no capitals, no accents, « œ » spelled out, either apostrophe, one space.
pub fn folded(s: &str) -> String {
    let s = crate::search::fold(s).replace(['’', '‘'], "'");
    bare(&s, &DecomposingNormalizerBorrowed::new_nfd()).split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Signs in the order names go by, before figures and letters; those side by side in one piece count as
/// one another.
const SIGNS: [&str; 58] = [
    "\u{a0}\u{202f} \t\r\n", "_", "-", "–", "—", ",", ";", ":", "!", "¡", "?", "¿", ".", "…", "·", "'‘’", "‹", "›", "\"“”", "«", "»", "(", ")", "[", "]", "{", "}", "§", "¶", "@", "*", "/", "\\", "&", "#", "%", "•", "`", "´", "^", "¯", "¨", "°", "©", "®", "→", "+", "±", "÷", "×", "<", "=", ">", "¬", "|", "¦", "~", "√",
];
/// Money comes after every other sign.
const MONEY: [char; 5] = ['¤', '¢', '$', '£', '¥'];

/// A piece of a name: what it is ordered by.
#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum Piece {
    Sign(usize, char),
    /// (A number: the longer, the larger.)
    Number(usize, String),
    Letter(char),
}

fn pieces(s: &str) -> Vec<Piece> {
    let mut out = vec![];
    let mut digits: Option<String> = None;
    let number = |d: String| {
        let d = d.trim_start_matches('0');
        Piece::Number(d.len(), d.to_string())
    };
    let sign = |c: char| {
        let money = MONEY.iter().position(|m| *m == c).or((c == '€').then_some(MONEY.len()));
        let at = SIGNS.iter().position(|x| x.contains(c));
        at.map(|i| Piece::Sign(i, ' ')).or(money.map(|i| Piece::Sign(SIGNS.len() + 1 + i, ' ')))
    };
    for c in s.chars() {
        // (A sign is itself: "´" isn't a space with an accent.)
        let plain = match sign(c) {
            Some(p) => {
                out.extend(digits.take().map(number));
                out.push(p);
                continue;
            }
            None => bare(&crate::search::fold(&c.to_string()), &DecomposingNormalizerBorrowed::new_nfkd()),
        };
        for c in plain.chars() {
            if c.is_ascii_digit() {
                digits.get_or_insert_default().push(c);
                continue;
            }
            out.extend(digits.take().map(number));
            match c {
                'ß' => out.extend([Piece::Letter('s'), Piece::Letter('s')]),
                'ø' => out.push(Piece::Letter('o')),
                'đ' | 'ð' => out.push(Piece::Letter('d')),
                'ł' => out.push(Piece::Letter('l')),
                'ħ' => out.push(Piece::Letter('h')),
                c if c.is_alphanumeric() => out.push(Piece::Letter(c)),
                c => out.push(sign(c).unwrap_or(Piece::Sign(SIGNS.len(), c))),
            }
        }
    }
    out.extend(digits.map(number));
    out
}

/// The order two names go in.
pub fn in_order(a: &str, b: &str) -> Ordering {
    pieces(a).cmp(&pieces(b))
}
