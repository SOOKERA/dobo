// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! A Markdown reader, for the tests only: what an export says is read back with CommonMark's rules
//! (titles, lists by how far in they are, ticks, quotes, rules, links, stars, escapes), written
//! apart from what wrote it.

#[derive(Debug, Clone, PartialEq)]
pub enum Block {
    Title(usize, Words),
    Para(Words),
    Rule,
    Quote(Vec<Block>),
    /// Numbered from (None: bullets), each line: ticked or not (None: no tick), what it holds.
    List(Option<u64>, Vec<(Option<bool>, Vec<Block>)>),
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Words {
    pub text: String,
    /// (Its words, where it goes, whether it is a picture.)
    pub links: Vec<(String, String, bool)>,
    pub bold: Vec<String>,
    pub italic: Vec<String>,
}

pub fn read(md: &str) -> Vec<Block> {
    blocks(&md.lines().collect::<Vec<_>>())
}

/// Every word, in order, the spaces made one.
pub fn words(all: &[Block]) -> String {
    fn walk(b: &Block, out: &mut Vec<String>) {
        match b {
            Block::Title(_, w) | Block::Para(w) => out.push(w.text.clone()),
            Block::Rule => {}
            Block::Quote(b) => b.iter().for_each(|b| walk(b, out)),
            Block::List(_, items) => items.iter().flat_map(|i| &i.1).for_each(|b| walk(b, out)),
        }
    }
    let mut out = vec![];
    all.iter().for_each(|b| walk(b, &mut out));
    out.join(" ").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Every link and picture, in order.
pub fn links(all: &[Block]) -> Vec<(String, String, bool)> {
    let mut out = vec![];
    for b in all {
        match b {
            Block::Title(_, w) | Block::Para(w) => out.extend(w.links.clone()),
            Block::Rule => {}
            Block::Quote(b) => out.extend(links(b)),
            Block::List(_, items) => items.iter().for_each(|i| out.extend(links(&i.1))),
        }
    }
    out
}

fn indent(l: &str) -> usize {
    l.len() - l.trim_start_matches(' ').len()
}

fn rule(l: &str) -> bool {
    let t: String = l.chars().filter(|c| *c != ' ').collect();
    indent(l) < 4 && t.len() >= 3 && ["-", "_", "*"].iter().any(|c| t.chars().all(|x| x.to_string() == *c))
}

/// A list line's mark: (which list it is of, its number, where its words start).
fn mark(l: &str) -> Option<(char, Option<u64>, usize)> {
    let (at, t) = (indent(l), l.trim_start_matches(' '));
    if at > 3 || rule(l) {
        return None;
    }
    let digits = t.bytes().take_while(u8::is_ascii_digit).count();
    let (kind, n, len) = match t.chars().nth(digits)? {
        c @ ('-' | '*' | '+') if digits == 0 => (c, None, 1),
        c @ ('.' | ')') if (1..=9).contains(&digits) => (c, t[..digits].parse().ok(), digits + 1),
        _ => return None,
    };
    let rest = &t[len..];
    if rest.trim().is_empty() {
        return Some((kind, n, at + len + 1));
    }
    let spaces = indent(rest);
    (spaces > 0).then_some((kind, n, at + len + if spaces > 4 { 1 } else { spaces }))
}

fn title(l: &str) -> Option<(usize, &str)> {
    let t = l.trim_start_matches(' ');
    let n = t.bytes().take_while(|c| *c == b'#').count();
    (indent(l) < 4 && (1..=6).contains(&n) && (t.len() == n || t[n..].starts_with(' '))).then(|| {
        let t = t[n..].trim();
        let cut = t.trim_end_matches('#');
        (n, if cut.ends_with(' ') || cut.is_empty() { cut.trim_end() } else { t })
    })
}

/// Whether a line ends a paragraph that goes on.
fn breaks(l: &str) -> bool {
    let list = mark(l).is_some_and(|(_, n, at)| l.len() >= at && !l[at.min(l.len())..].trim().is_empty() && n.is_none_or(|n| n == 1));
    l.trim().is_empty() || title(l).is_some() || rule(l) || (indent(l) < 4 && l.trim_start().starts_with('>')) || list || l.trim_start().starts_with("```") || l.trim_start().starts_with("~~~")
}

fn blocks(lines: &[&str]) -> Vec<Block> {
    let mut out = vec![];
    let mut i = 0;
    while i < lines.len() {
        let l = lines[i];
        if l.trim().is_empty() {
            i += 1;
        } else if let Some((n, t)) = title(l) {
            out.push(Block::Title(n, inline(t)));
            i += 1;
        } else if rule(l) {
            out.push(Block::Rule);
            i += 1;
        } else if l.trim_start().starts_with("```") || l.trim_start().starts_with("~~~") || indent(l) >= 4 {
            panic!("code, which nothing here writes: {l:?}");
        } else if indent(l) < 4 && l.trim_start().starts_with('>') {
            let mut own = vec![];
            while i < lines.len() && lines[i].trim_start().starts_with('>') {
                let t = &lines[i].trim_start()[1..];
                own.push(t.strip_prefix(' ').unwrap_or(t));
                i += 1;
            }
            out.push(Block::Quote(blocks(&own)));
        } else if let Some((kind, start, _)) = mark(l) {
            let mut items = vec![];
            while i < lines.len() {
                // (Any number goes on with a list that is open; only 1 starts one right after words.)
                let Some((_, _, at)) = mark(lines[i]).filter(|m| m.0 == kind) else { break };
                let mut own = vec![lines[i].get(at..).unwrap_or("")];
                i += 1;
                while i < lines.len() && (indent(lines[i]) >= at || lines[i].trim().is_empty() || (!breaks(lines[i]) && mark(lines[i]).is_none() && !own.last().is_some_and(|l| l.trim().is_empty()))) {
                    own.push(lines[i].get(at..).filter(|_| indent(lines[i]) >= at).unwrap_or(lines[i].trim_start()));
                    i += 1;
                }
                let tick = if own[0].starts_with("[ ] ") { Some(false) } else if own[0].starts_with("[x] ") { Some(true) } else { None };
                if tick.is_some() {
                    own[0] = &own[0][4..];
                }
                items.push((tick, blocks(&own)));
            }
            out.push(Block::List(start, items));
        } else {
            let mut own = vec![l.trim_start().to_string()];
            i += 1;
            while i < lines.len() && !breaks(lines[i]) {
                let t = lines[i].trim();
                assert!(!(t.chars().all(|c| c == '=') || t.chars().all(|c| c == '-')), "a title made of the line above: {t:?}");
                own.push(lines[i].trim_start().to_string());
                i += 1;
            }
            let text = own.iter().map(|l| if l.ends_with("  ") { format!("{}\n", l.trim_end()) } else { format!("{l} ") }).collect::<String>();
            out.push(Block::Para(inline(text.trim_end())));
        }
    }
    out
}

fn inline(s: &str) -> Words {
    let mut w = Words::default();
    let c: Vec<char> = s.chars().collect();
    read_inline(&c, &mut w, false);
    w
}

fn read_inline(c: &[char], w: &mut Words, in_link: bool) {
    // Stars open: (how many, where their words start).
    let mut open: Vec<(usize, usize)> = vec![];
    let mut i = 0;
    while i < c.len() {
        let space = |x: Option<&char>| x.is_none_or(|x| x.is_whitespace());
        let sign = |x: Option<&char>| x.is_some_and(|x| !x.is_alphanumeric() && !x.is_whitespace());
        match c[i] {
            '\\' if c.get(i + 1).is_some_and(|x| x.is_ascii_punctuation()) => {
                w.text.push(c[i + 1]);
                i += 2;
            }
            '&' if c[i..].starts_with(&['&', 'n', 'b', 's', 'p', ';']) => i += 6,
            '`' => panic!("code: {}", c.iter().collect::<String>()),
            '&' if c.get(i + 1).is_some_and(|x| x.is_ascii_alphabetic() || *x == '#') => panic!("a character's name: {}", c.iter().collect::<String>()),
            '<' => {
                let end = c[i..].iter().position(|x| *x == '>').expect("a tag's end") + i;
                let tag: String = c[i + 1..end].iter().collect();
                if tag.starts_with("http") {
                    assert!(!in_link, "a link in a link");
                    w.text.push_str(&tag);
                    w.links.push((tag.clone(), tag, false));
                } else {
                    let known = ["u", "strong", "em"];
                    assert!(known.contains(&tag.trim_start_matches('/')), "<{tag}>");
                    match tag.as_str() {
                        "strong" => open.push((2, w.text.len())),
                        "em" => open.push((1, w.text.len())),
                        "/strong" | "/em" => worn(open.pop().unwrap(), w),
                        _ => {}
                    }
                }
                i = end + 1;
            }
            '*' => {
                let n = c[i..].iter().take_while(|x| **x == '*').count();
                let (before, after) = (i.checked_sub(1).map(|k| &c[k]), c.get(i + n));
                let opens = !space(after) && (!sign(after) || space(before) || sign(before));
                let closes = !space(before) && (!sign(before) || space(after) || sign(after));
                if closes && open.last().is_some_and(|o| o.0 == n) {
                    worn(open.pop().unwrap(), w);
                } else {
                    assert!(opens && n <= 3, "stars that stay stars: {}", c.iter().collect::<String>());
                    open.push((n, w.text.len()));
                }
                i += n;
            }
            '!' if c.get(i + 1) == Some(&'[') => i = link(c, i + 1, w, true),
            '[' => {
                assert!(!in_link, "a link in a link: {}", c.iter().collect::<String>());
                i = link(c, i, w, false);
            }
            ']' => panic!("a bracket: {}", c.iter().collect::<String>()),
            x => {
                w.text.push(x);
                i += 1;
            }
        }
    }
    assert!(open.is_empty(), "stars never closed: {}", c.iter().collect::<String>());
}

fn worn((n, from): (usize, usize), w: &mut Words) {
    let text = w.text[from..].to_string();
    if n >= 2 {
        w.bold.push(text.clone());
    }
    if n != 2 {
        w.italic.push(text);
    }
}

/// The link whose "[" is at `at`; where reading goes on.
fn link(c: &[char], at: usize, w: &mut Words, picture: bool) -> usize {
    let mut end = at + 1;
    while c[end] != ']' {
        end += if c[end] == '\\' { 2 } else { 1 };
    }
    assert_eq!(c.get(end + 1), Some(&'('), "a link's address: {}", c.iter().collect::<String>());
    let close = c[end..].iter().position(|x| *x == ')').expect("its end") + end;
    let to: String = c[end + 2..close].iter().collect();
    assert!(!to.contains([' ', '<', '(']) && !to.is_empty(), "{to:?}");
    let mut inner = Words::default();
    read_inline(&c[at + 1..end], &mut inner, true);
    if !picture {
        w.text.push_str(&inner.text);
    }
    w.bold.extend(inner.bold);
    w.italic.extend(inner.italic);
    w.links.push((inner.text, to.replace("&amp;", "&"), picture));
    close + 1
}

/// An address with its signs back.
pub fn decoded(at: &str) -> String {
    let (b, mut out, mut i) = (at.as_bytes(), vec![], 0);
    while i < b.len() {
        if b[i] == b'%' {
            out.push(u8::from_str_radix(&at[i + 1..i + 3], 16).unwrap());
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).unwrap()
}
