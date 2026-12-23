// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! A page's JSON as Markdown that any app reads the same way: CommonMark, with ticks ("- [ ]").
//! Words stay the words that were written: whatever in them Markdown would read as a sign of its
//! own (or Obsidian: `#tag`, `$`, `%%`, `==`) is escaped. Underline is `<u>`, which Markdown has no
//! sign for; colours are left out. A toggle is a line of a list with what it folds under it.

use super::out::Stop;
use serde_json::Value;

/// What a page names outside itself, answered by export.rs.
pub trait Around {
    /// A link to a thing: its name now (`name`: as last seen, in the page), and where it is (None:
    /// nowhere in this export).
    fn thing(&mut self, to: &str, name: &str) -> (String, Option<String>);
    /// A picture or a file kept by Dobo (`stored`), copied beside under `label`: where (None: it
    /// isn't here now).
    fn kept(&mut self, stored: &str, label: &str) -> Result<Option<String>, Stop>;
    /// A list, its rows written beside: its name and where (None: what it lists is gone).
    fn list(&mut self, attrs: &Value) -> Result<(String, Option<String>), Stop>;
}

// ---- Blocks ----

/// What a chunk of lines is, for what follows it: two lists that touch would be read as one.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Is {
    Words,
    /// A list, its mark: '-' or '*'.
    Bullets(char),
    /// The same, one toggle after another: one list.
    Toggles(char),
    /// A numbered list, what follows its numbers: '.' or ')'.
    Numbers(char),
    Other,
}

#[derive(Debug)]
pub struct Chunk {
    pub is: Is,
    pub lines: Vec<String>,
}

/// Chunks one after another, an empty line between them.
#[derive(Default)]
pub struct Chunks(pub Vec<Chunk>);

impl Chunks {
    pub fn words(&mut self, line: String) {
        self.add(Is::Words, vec![line]);
    }
    pub fn add(&mut self, is: Is, lines: Vec<String>) {
        if !lines.is_empty() {
            self.0.push(Chunk { is, lines });
        }
    }
    fn last(&self) -> Option<Is> {
        self.0.last().map(|c| c.is)
    }
    /// The mark of a bullet list that comes next.
    pub fn bullet(&self) -> char {
        if matches!(self.last(), Some(Is::Bullets('-') | Is::Toggles('-'))) { '*' } else { '-' }
    }
    fn number(&self) -> char {
        if self.last() == Some(Is::Numbers('.')) { ')' } else { '.' }
    }
    /// Every line. `tight`: a list right under the words it belongs to (inside a list's line).
    pub fn lines(self, tight: bool) -> Vec<String> {
        let mut out: Vec<String> = vec![];
        let mut before = None;
        for c in self.0 {
            // (Only where every reader starts a list right after words: one with words in its
            // first line, numbered from 1.)
            let first = c.lines[0].as_str();
            let list = match c.is {
                Is::Bullets(_) | Is::Toggles(_) => first.len() > 2,
                Is::Numbers(end) => first.len() > 3 && first.starts_with(&format!("1{end} ")),
                _ => false,
            };
            let under = tight && before == Some(Is::Words) && list;
            let same = matches!((before, c.is), (Some(Is::Toggles(a)), Is::Toggles(b)) if a == b);
            if before.is_some() && !under && !same {
                out.push(String::new());
            }
            before = Some(c.is);
            out.extend(c.lines);
        }
        out
    }
}

/// One line of a list: `head` ("- ", "- [x] ", "3. "), what it holds lined up with its words.
pub fn item(head: &str, mut body: Chunks) -> Vec<String> {
    let wide = " ".repeat(head.find('[').unwrap_or(head.len()));
    // (A tick with no words after it would be read as its own signs.)
    if head.contains('[') && body.0.first().is_none_or(|c| c.is != Is::Words) {
        body.0.insert(0, Chunk { is: Is::Words, lines: vec!["&nbsp;".into()] });
    }
    let mut lines = body.lines(true).into_iter();
    let first = match lines.next().filter(|l| !l.is_empty()) {
        Some(l) => format!("{head}{l}"),
        None => head.trim_end().to_string(),
    };
    std::iter::once(first).chain(lines.map(|l| if l.is_empty() { l } else { format!("{wide}{l}") })).collect()
}

fn kids(n: &Value) -> &[Value] {
    n.get("content").and_then(|c| c.as_array()).map_or(&[], |a| a.as_slice())
}
fn kind(n: &Value) -> &str {
    n.get("type").and_then(|t| t.as_str()).unwrap_or("")
}
fn attr<'a>(n: &'a Value, key: &str) -> Option<&'a Value> {
    n.get("attrs").and_then(|a| a.get(key))
}
fn text<'a>(n: &'a Value, key: &str) -> &'a str {
    attr(n, key).and_then(|v| v.as_str()).unwrap_or("")
}

/// The blocks of a page (or of a block that holds some) added to `out`. `top`: not inside another.
pub fn blocks(nodes: &[Value], top: bool, around: &mut dyn Around, out: &mut Chunks) -> Result<(), Stop> {
    nodes.iter().try_for_each(|n| block(n, top, around, out))
}

/// What a block holds, on its own.
fn inside(nodes: &[Value], around: &mut dyn Around) -> Result<Chunks, Stop> {
    let mut body = Chunks::default();
    blocks(nodes, false, around, &mut body)?;
    Ok(body)
}

fn block(n: &Value, top: bool, around: &mut dyn Around, out: &mut Chunks) -> Result<(), Stop> {
    match kind(n) {
        "paragraph" => paragraphs(kids(n), around, out),
        "heading" => {
            // (The page's title is the first level.)
            let level = attr(n, "level").and_then(|l| l.as_i64()).unwrap_or(1).clamp(1, 5) as usize;
            let words = one_line(kids(n), around);
            if !words.is_empty() {
                out.add(Is::Other, vec![format!("{} {words}", "#".repeat(level + 1))]);
            }
        }
        "bulletList" | "tickList" => {
            let mark = out.bullet();
            let mut lines = vec![];
            for i in kids(n) {
                let ticked = attr(i, "checked").and_then(|c| c.as_bool()).unwrap_or(false);
                let head = if kind(i) == "tickItem" { format!("{mark} [{}] ", if ticked { 'x' } else { ' ' }) } else { format!("{mark} ") };
                lines.extend(item(&head, inside(kids(i), around)?));
            }
            out.add(Is::Bullets(mark), lines);
        }
        "orderedList" => {
            let end = out.number();
            let start = attr(n, "start").and_then(|s| s.as_i64()).unwrap_or(1).clamp(0, 999_999);
            let mut lines = vec![];
            for (k, i) in kids(n).iter().enumerate() {
                lines.extend(item(&format!("{}{end} ", start + k as i64), inside(kids(i), around)?));
            }
            out.add(Is::Numbers(end), lines);
        }
        "blockquote" => {
            let lines = inside(kids(n), around)?.lines(false);
            out.add(Is::Other, lines.into_iter().map(|l| if l.is_empty() { ">".into() } else { format!("> {l}") }).collect());
        }
        "toggle" => {
            let Some((first, rest)) = kids(n).split_first() else { return Ok(()) };
            if kind(first) == "heading" {
                block(first, top, around, out)?;
                return blocks(rest, top, around, out);
            }
            let mark = match out.last() {
                Some(Is::Toggles(m)) => m,
                _ => out.bullet(),
            };
            let lines = item(&format!("{mark} "), inside(kids(n), around)?);
            out.add(Is::Toggles(mark), lines);
        }
        // (In a list, "- ---" would be the rule, not the list's line.)
        "divider" => out.add(Is::Other, vec![if top { "---" } else { "___" }.into()]),
        "picture" => {
            let alt = text(n, "alt");
            out.add(Is::Other, vec![match around.kept(text(n, "pic"), alt)? {
                Some(at) => picture(alt, &at),
                None => not_here(alt),
            }]);
        }
        "file" => {
            let (name, stored, path) = (text(n, "name"), text(n, "file"), text(n, "path"));
            out.words(if stored.is_empty() {
                file_link(path, name)
            } else {
                match around.kept(stored, name)? {
                    Some(at) => format!("[{}]({at})", label(name)),
                    None => not_here(name),
                }
            });
        }
        "bookmark" => out.words(web_link(text(n, "href"), text(n, "title"))),
        "list" => {
            let (name, at) = around.list(n.get("attrs").unwrap_or(&Value::Null))?;
            let name = label(&name);
            out.words(at.map_or(name.clone(), |at| format!("[{name}]({at})")));
        }
        // A block a newer Dobo made: its words, and that there was more to it.
        _ => {
            let mut words = vec![];
            all_words(n, &mut words);
            for w in words {
                paragraphs(&[serde_json::json!({ "type": "text", "text": w })], around, out);
            }
            out.words(said(&tr!("A newer Dobo made something here that this one can’t save.", "Une version plus récente de Dobo a mis ici quelque chose que celle-ci ne peut pas enregistrer.")));
        }
    }
    Ok(())
}

/// Every word under a piece, in order.
fn all_words(n: &Value, out: &mut Vec<String>) {
    if let Some(t) = n.get("text").and_then(|t| t.as_str()).filter(|t| !t.trim().is_empty()) {
        out.push(t.to_string());
    }
    kids(n).iter().for_each(|k| all_words(k, out));
}

/// Dobo's own words in the middle of the person's.
fn said(words: &str) -> String {
    format!("*{words}*")
}

/// Said in place of a picture or a file that isn't here now.
pub fn not_here(name: &str) -> String {
    let name = label(name);
    said(&if name.is_empty() {
        tr!("A picture wasn’t found when this was saved.", "Une image était introuvable lors de l’enregistrement.")
    } else {
        tr!("“{}” wasn’t found when this was saved.", "« {} » était introuvable lors de l’enregistrement.", name)
    })
}

/// A name as a link's words.
pub fn label(name: &str) -> String {
    escaped(&flat(name), false)
}

pub fn picture(alt: &str, at: &str) -> String {
    format!("![{}]({at})", label(alt))
}

/// A web page's link (an address Dobo wouldn't open: its words alone).
pub fn web_link(href: &str, title: &str) -> String {
    let (href, title) = (href.trim(), flat(title));
    let whole = || web_at(&href.chars().collect::<Vec<_>>()) == Some(href.chars().count());
    match web(href) {
        Some(_) if title.is_empty() && whole() => format!("<{href}>"),
        Some(at) => format!("[{}]({at})", label(if title.is_empty() { href } else { &title })),
        None => at_start(&escaped(flat(&format!("{title} {href}")).trim(), true)),
    }
}

/// A link to a file of this computer, where it is (never copied). One on another computer's disk
/// is said, never a link: opening it would reach that computer.
pub fn file_link(path: &str, name: &str) -> String {
    let shown = flat(if name.trim().is_empty() { crate::thumbs::own_name(path).unwrap_or(path) } else { name });
    let parts: Vec<&str> = path.split(['\\', '/']).collect();
    let drive = parts[0].len() == 2 && parts[0].ends_with(':') && parts[0].starts_with(|c: char| c.is_ascii_alphabetic());
    if drive && parts.len() > 1 {
        return format!("[{}](file:///{}/{})", label(&shown), parts[0], super::names::address(parts[1..].iter().copied()));
    }
    let path = flat(path);
    at_start(&if path.is_empty() || path == shown { label(&shown) } else { format!("{} ({})", label(&shown), label(&path)) })
}

/// A web address as a link's (None: not one Dobo opens: dom.ts `safeHref`).
fn web(href: &str) -> Option<String> {
    let h = href.trim();
    let starts = |s: &str| h.get(..s.len()).is_some_and(|x| x.eq_ignore_ascii_case(s));
    if !(starts("https://") || starts("http://")) || h.contains(|c: char| c.is_whitespace() || c.is_control() || "<>\"".contains(c)) {
        return None;
    }
    let mut out = String::new();
    for (i, c) in h.char_indices() {
        match c {
            '(' => out.push_str("%28"),
            ')' => out.push_str("%29"),
            '\\' => out.push_str("%5C"),
            '|' => out.push_str("%7C"),
            // ("&copy=1" would be read as ©.)
            '&' if h[i + 1..].starts_with(|c: char| c == '#' || c.is_ascii_alphabetic()) => out.push_str("&amp;"),
            c => out.push(c),
        }
    }
    Some(out)
}

/// Words on one line, their spaces made one.
pub fn flat(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

// ---- Lines ----

/// The marks words wear (colours aside).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Worn {
    bold: bool,
    italic: bool,
    under: bool,
}

/// Some words of a line, a break, or a link to a thing.
#[derive(Clone, Debug)]
enum Part {
    /// (Their link, if any.)
    Words(String, Worn, Option<String>),
    Break,
    /// Markdown as it is.
    Made(String),
}

fn parts(nodes: &[Value], around: &mut dyn Around) -> Vec<Part> {
    let mut out: Vec<Part> = vec![];
    for n in nodes {
        match kind(n) {
            "hardBreak" => out.push(Part::Break),
            "thing" => {
                let (name, at) = around.thing(text(n, "to"), text(n, "name"));
                let name = label(&name);
                out.push(Part::Made(match at {
                    Some(at) if !name.is_empty() => format!("[{name}]({at})"),
                    _ => name,
                }));
            }
            // (Words, or a newer Dobo's part of a line: its words.)
            _ => {
                let marks = n.get("marks").and_then(|m| m.as_array()).map_or(&[][..], |a| a.as_slice());
                let on = |t: &str| marks.iter().any(|m| kind(m) == t);
                let worn = Worn { bold: on("bold"), italic: on("italic"), under: on("underline") };
                let href = marks.iter().find(|m| kind(m) == "link").and_then(|m| web(text(m, "href")));
                let words = n.get("text").and_then(|t| t.as_str()).unwrap_or("");
                add_words(&mut out, words, worn, href);
            }
        }
    }
    out
}

/// Words added after those that wear the same, their own new lines as breaks.
fn add_words(out: &mut Vec<Part>, words: &str, worn: Worn, href: Option<String>) {
    for (i, line) in words.replace("\r\n", "\n").split(['\n', '\r']).enumerate() {
        if i > 0 {
            out.push(Part::Break);
        }
        match out.last_mut() {
            Some(Part::Words(text, w, h)) if *w == worn && *h == href => text.push_str(line),
            _ if line.is_empty() => {}
            _ => out.push(Part::Words(line.into(), worn, href.clone())),
        }
    }
}

/// Plain words (a line of a note) as lines of one paragraph, a web address in them a link.
pub fn plain_lines(words: &str) -> Vec<String> {
    let mut all = vec![];
    add_words(&mut all, words, Worn::default(), None);
    all.split(|p| matches!(p, Part::Break)).map(line).filter(|l| !l.is_empty()).collect()
}

/// Lines as one paragraph's (two spaces: a new line within it, for every app).
pub fn one_paragraph(lines: &[String]) -> Vec<String> {
    lines.iter().enumerate().map(|(i, l)| if i + 1 < lines.len() { format!("{l}  ") } else { l.clone() }).collect()
}

/// A paragraph: one, or several where empty lines were left in it.
fn paragraphs(nodes: &[Value], around: &mut dyn Around, out: &mut Chunks) {
    let lines: Vec<String> = parts(nodes, around).split(|p| matches!(p, Part::Break)).map(line).collect();
    for group in lines.split(|l| l.is_empty()) {
        out.add(Is::Words, one_paragraph(group));
    }
}

/// The same on one line (a heading).
fn one_line(nodes: &[Value], around: &mut dyn Around) -> String {
    parts(nodes, around).split(|p| matches!(p, Part::Break)).map(line).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" ")
}

/// One line's parts as Markdown.
fn line(parts: &[Part]) -> String {
    let mut out = String::new();
    let mut i = 0;
    while let Some(part) = parts.get(i) {
        i += 1;
        match part {
            Part::Break => {}
            Part::Made(md) => {
                link_after(&mut out);
                out.push_str(md);
            }
            Part::Words(_, _, Some(h)) => {
                // One link for all the words that share it, whatever else they wear.
                let more = parts[i..].iter().take_while(|p| matches!(p, Part::Words(_, _, Some(x)) if x == h)).count();
                let mine = &parts[i - 1..i + more];
                i += more;
                let mut inner = String::new();
                for (k, p) in mine.iter().enumerate() {
                    wear(&mut inner, p, mine.get(k + 1), false);
                }
                let (lead, words, trail) = edges(&inner);
                out.push_str(lead);
                if !words.is_empty() {
                    link_after(&mut out);
                    out.push_str(&format!("[{words}]({h}){trail}"));
                }
            }
            p => wear(&mut out, p, parts.get(i), true),
        }
    }
    at_start(out.trim())
}

/// "!" right before a link would make it a picture.
fn link_after(out: &mut String) {
    if out.ends_with('!') {
        out.pop();
        out.push_str("\\!");
    }
}

/// `s` as (its first spaces, its words, its last spaces).
fn edges(s: &str) -> (&str, &str, &str) {
    let words = s.trim();
    let lead = s.len() - s.trim_start().len();
    if words.is_empty() { (s, "", "") } else { (&s[..lead], words, &s[lead + words.len()..]) }
}

/// Words added to `out` with the marks they wear: `**` and `*` where every reader sees them the
/// same, the tags they stand for elsewhere (against other stars, or beside a sign or a letter that
/// would leave them stars).
fn wear(out: &mut String, part: &Part, next: Option<&Part>, webs: bool) {
    let Part::Words(all, worn, _) = part else { return };
    let (lead, words, trail) = edges(all);
    out.push_str(lead);
    if words.is_empty() {
        return;
    }
    let stars = match (worn.bold, worn.italic) {
        (true, true) => "***",
        (true, false) => "**",
        (false, true) => "*",
        _ => "",
    };
    let letter = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
    let clear = |c: Option<char>| c.is_none_or(|c| c.is_whitespace() || (c.is_ascii_punctuation() && c != '*'));
    // (What comes right after, the spaces being outside.)
    let after = match next {
        _ if worn.under || !trail.is_empty() => None,
        // (Another link: its bracket. In a link, all its words share it.)
        Some(Part::Words(_, _, Some(_))) if webs => Some('['),
        Some(Part::Words(t, ..)) => t.chars().next(),
        Some(Part::Made(md)) => md.chars().next(),
        _ => None,
    };
    let before = if worn.under { None } else { out.chars().last() };
    let said = escaped(words, webs);
    let opens = before != Some('*') && (letter(said.chars().next()) || clear(before));
    let closes = letter(said.chars().last()) || clear(after);
    let tags = !(opens && closes);
    if worn.under {
        out.push_str("<u>");
    }
    match tags {
        true => [(worn.bold, "<strong>"), (worn.italic, "<em>")].iter().for_each(|(on, t)| out.push_str(if *on { t } else { "" })),
        false => out.push_str(stars),
    }
    out.push_str(&said);
    match tags {
        true => [(worn.italic, "</em>"), (worn.bold, "</strong>")].iter().for_each(|(on, t)| out.push_str(if *on { t } else { "" })),
        false => out.push_str(stars),
    }
    if worn.under {
        out.push_str("</u>");
    }
    out.push_str(trail);
}

/// `words` with whatever Markdown would read as its own escaped. `webs`: a web address in them is
/// a link as it stands (never inside a link).
pub fn escaped(words: &str, webs: bool) -> String {
    let chars: Vec<char> = words.chars().collect();
    let mut out = String::with_capacity(words.len() + 8);
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        let (before, after) = (i.checked_sub(1).map(|k| chars[k]), chars.get(i + 1).copied());
        let letter = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
        if webs
            && !letter(before)
            && let Some(len) = web_at(&chars[i..])
        {
            out.push('<');
            out.extend(&chars[i..i + len]);
            out.push('>');
            i += len;
            continue;
        }
        let escape = match c {
            '\\' | '`' | '*' | '[' | ']' | '<' | '|' | '$' | '~' => true,
            '_' => !(letter(before) && letter(after)),
            '&' => after.is_some_and(|c| c == '#' || c.is_ascii_alphabetic()),
            '=' | '%' => before == Some(c) || after == Some(c),
            // (Many readers make a link of an address that isn't marked as one, this sign's
            // neighbours and their escapes in it.)
            ':' => after == Some('/') && chars.get(i + 2) == Some(&'/'),
            '.' => i >= 3 && chars[i - 3..i].iter().all(|w| w.eq_ignore_ascii_case(&'w')) && !letter(i.checked_sub(4).map(|k| chars[k])),
            '#' | '^' => !letter(before),
            '!' => after == Some('['),
            '(' => before == Some(']'),
            _ => false,
        };
        if escape {
            out.push('\\');
        }
        match c {
            '\t' => out.push(' '),
            c if c.is_control() => {}
            c => out.push(c),
        }
        i += 1;
    }
    out
}

/// How many characters of a web address start here (None: none does), without the full stop or
/// the bracket that ends the sentence it is in.
fn web_at(chars: &[char]) -> Option<usize> {
    let start = chars.iter().take(8).collect::<String>().to_ascii_lowercase();
    let head = if start == "https://" { 8 } else if start.starts_with("http://") { 7 } else { return None };
    let mut end = chars.iter().position(|c| c.is_whitespace() || c.is_control() || "<>\"«»“”".contains(*c)).unwrap_or(chars.len());
    while end > head && ".,;:!?)]}'’…*_~".contains(chars[end - 1]) {
        end -= 1;
    }
    // (With a backslash or letters of other alphabets in it, readers don't agree: left as words.)
    (end > head && chars[..end].iter().all(|c| c.is_ascii() && *c != '\\')).then_some(end)
}

/// A line whose first sign would start something else (a list, a quote, a rule, a title's
/// underline) with that sign escaped.
pub fn at_start(line: &str) -> String {
    let mut c = line.chars();
    let (first, second) = (c.next(), c.next());
    let alone = |c: Option<char>| c.is_none_or(char::is_whitespace);
    let escape = match first {
        Some('>') => true,
        Some('-' | '+') => alone(second) || second == first,
        Some('=') => line.chars().all(|c| c == '=' || c.is_whitespace()),
        Some(':') => second == Some('-'),
        _ => false,
    };
    if escape {
        return format!("\\{line}");
    }
    let digits = line.bytes().take_while(u8::is_ascii_digit).count();
    let mut after = line[digits..].chars();
    if (1..=9).contains(&digits) && matches!(after.next(), Some('.' | ')')) && alone(after.next()) {
        return format!("{}\\{}", &line[..digits], &line[digits..]);
    }
    line.to_string()
}
