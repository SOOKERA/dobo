// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Calculations as they are typed: `sum(Projects.Price where Paid)`,
//! « somme(Projets.Prix où Payé) ». Read in either language whatever Dobo speaks, and written
//! back in the one shown. What is written reads as the same tree (it is read to make sure).
//! The preview does the same (src/lib/backendMockCalc.ts); both are held to calc.cases.json.

use super::Refused;
use super::plan::{Gives, Plan, What};
use super::tree::{self, Across, Col, Expr, How, Op, Side};
use super::value::{day_of, day_text};

/// The longest text read.
const LONG: usize = 10_000;

#[derive(Clone, Copy, PartialEq)]
enum Fun {
    How(How),
    Op(Op),
}

/// A word of ours: in English, in French, and another way it may be typed.
type Said = (&'static str, &'static str, &'static str);
const FUNCTIONS: [(Fun, Said); 20] = [
    (Fun::How(How::Sum), ("sum", "somme", "")),
    (Fun::How(How::Average), ("average", "moyenne", "")),
    (Fun::How(How::Smallest), ("smallest", "minimum", "min")),
    (Fun::How(How::Largest), ("largest", "maximum", "max")),
    (Fun::How(How::Count), ("count", "nombre", "")),
    (Fun::How(How::Share), ("share", "part", "")),
    (Fun::How(How::Earliest), ("earliest", "premier", "")),
    (Fun::How(How::Latest), ("latest", "dernier", "")),
    (Fun::How(How::Join), ("join", "liste", "")),
    (Fun::Op(Op::Round), ("round", "arrondi", "")),
    (Fun::Op(Op::If), ("if", "si", "")),
    (Fun::Op(Op::And), AND),
    (Fun::Op(Op::Or), OR),
    (Fun::Op(Op::Not), NOT),
    (Fun::Op(Op::Days), ("days", "jours", "")),
    (Fun::Op(Op::Plus), ("plus", "plus", "")),
    (Fun::Op(Op::Week), ("week", "semaine", "")),
    (Fun::Op(Op::Month), ("month", "mois", "")),
    (Fun::Op(Op::Words), ("words", "texte", "")),
    (Fun::Op(Op::Empty), ("empty", "vide", "")),
];
const AND: Said = ("and", "et", "");
const OR: Said = ("or", "ou", "");
const NOT: Said = ("not", "non", "pas");
const WHERE: Said = ("where", "où", "");
const NOUNS: [(Expr, Said); 5] = [
    (Expr::Today, ("today", "aujourd’hui", "")),
    (Expr::Own(Col::Name), ("name", "nom", "")),
    (Expr::Own(Col::Open), ("open tasks", "tâches à faire", "")),
    (Expr::Own(Col::Done), ("done tasks", "tâches faites", "")),
    (Expr::Own(Col::Next), ("next time", "prochaine date", "")),
];

fn ways(s: Said) -> impl Iterator<Item = &'static str> {
    [s.0, s.1, s.2].into_iter().filter(|w| !w.is_empty())
}

/// A character as names are compared: no capital, no accent on a Latin letter, one apostrophe, one
/// sort of space (the preview's `low`).
fn low(c: char) -> char {
    let mut small = c.to_lowercase();
    let c = match (small.next(), small.next()) {
        (Some(l), None) => l,
        _ => c,
    };
    match c {
        '’' | '‘' | 'ʼ' => '\'',
        c if c.is_ascii_graphic() => c,
        c if c.is_whitespace() || c.is_control() => ' ',
        c => ACCENTED.iter().find(|(_, of)| of.contains(c)).map_or(c, |(plain, _)| *plain),
    }
}

/// The small Latin letters with marks, by the letter they are made of (Unicode's own table).
const ACCENTED: [(char, &str); 25] = [
    ('a', "àáâãäåāăąǎǟǡǻȁȃȧḁạảấầẩẫậắằẳẵặ"),
    ('b', "ḃḅḇ"),
    ('c', "çćĉċčḉ"),
    ('d', "ďḋḍḏḑḓ"),
    ('e', "èéêëēĕėęěȅȇȩḕḗḙḛḝẹẻẽếềểễệ"),
    ('f', "ḟ"),
    ('g', "ĝğġģǧǵḡ"),
    ('h', "ĥȟḣḥḧḩḫẖ"),
    ('i', "ìíîïĩīĭįǐȉȋḭḯỉị"),
    ('j', "ĵǰ"),
    ('k', "ķǩḱḳḵ"),
    ('l', "ĺļľḷḹḻḽ"),
    ('m', "ḿṁṃ"),
    ('n', "ñńņňǹṅṇṉṋ"),
    ('o', "òóôõöōŏőơǒǫǭȍȏȫȭȯȱṍṏṑṓọỏốồổỗộớờởỡợ"),
    ('p', "ṕṗ"),
    ('r', "ŕŗřȑȓṙṛṝṟ"),
    ('s', "śŝşšșṡṣṥṧṩ"),
    ('t', "ţťțṫṭṯṱẗ"),
    ('u', "ùúûüũūŭůűųưǔǖǘǚǜȕȗṳṵṷṹṻụủứừửữự"),
    ('v', "ṽṿ"),
    ('w', "ŵẁẃẅẇẉẘ"),
    ('x', "ẋẍ"),
    ('y', "ýÿŷȳẏẙỳỵỷỹ"),
    ('z', "źżžẑẓẕ"),
];

/// An accent typed apart from its letter (as words copied from a Mac have them) put on it.
fn composed(text: &str) -> std::borrow::Cow<'_, str> {
    #[cfg(windows)]
    if text.chars().any(|c| ('\u{300}'..='\u{36f}').contains(&c)) {
        use windows::Win32::Globalization::{NormalizationC, NormalizeString};
        let from: Vec<u16> = text.encode_utf16().collect();
        // (Composed, words are never longer, but for a few signs: three times as long at most.)
        let mut to = vec![0u16; 3 * from.len()];
        // SAFETY: both buffers are whole slices, their lengths given with them.
        let n = unsafe { NormalizeString(NormalizationC, &from, Some(&mut to)) };
        if n > 0
            && let Some(said) = to.get(..n as usize).and_then(|t| String::from_utf16(t).ok())
        {
            return said.into();
        }
    }
    text.into()
}

fn folded(s: &str) -> Vec<char> {
    composed(s.trim()).chars().map(low).collect()
}

// ---- Reading ----

/// Reads what is typed for a detail of `kind`; refused with what isn't understood. (`fr`: Dobo
/// speaks French, whose numbers have a comma.)
pub fn read(plan: &Plan, kind: u32, text: &str, fr: bool) -> Result<Expr, Refused> {
    let raw: Vec<char> = text.chars().take(LONG + 1).collect();
    if raw.len() > LONG {
        return Err(Refused::limit());
    }
    let raw: Vec<char> = composed(text).chars().collect();
    let mut r = Reader { plan, low: raw.iter().map(|c| low(*c)).collect(), comma: fr || splits(&raw), raw, at: 0, deep: 0, pieces: 0 };
    let e = r.either(&Row { kind: Some(kind), across: false })?;
    r.space();
    if r.at < r.raw.len() {
        return Err(r.no(r.at));
    }
    if !tree::within(&e) {
        return Err(Refused::limit());
    }
    Ok(e)
}

/// A « ; » outside words: typed the French way, whatever Dobo speaks, so a comma between two
/// digits is a decimal's.
fn splits(raw: &[char]) -> bool {
    let mut end = None;
    for c in raw {
        match (end, c) {
            (Some(e), c) if *c == e => end = None,
            (Some(_), _) => {}
            (None, '"') => end = Some('"'),
            (None, '“') => end = Some('”'),
            (None, '«') => end = Some('»'),
            (None, ';') => return true,
            _ => {}
        }
    }
    false
}

/// Whose details are named: a thing of `kind` (None: of any), this row or (`across`) one linked.
struct Row {
    kind: Option<u32>,
    across: bool,
}

enum Found {
    Fun(Fun),
    Noun(Expr),
    Field(u32),
}

struct Reader<'a> {
    plan: &'a Plan,
    raw: Vec<char>,
    /// The same, character for character, as names are compared (`low`).
    low: Vec<char>,
    comma: bool,
    at: usize,
    deep: usize,
    pieces: usize,
}

type Read<T = Expr> = Result<T, Refused>;

impl Reader<'_> {
    fn space(&mut self) {
        while self.low.get(self.at) == Some(&' ') {
            self.at += 1;
        }
    }

    /// Not understood from here: the words there, or the sign; at the end, all of it.
    fn no(&self, from: usize) -> Refused {
        let rest: String = self.raw[from..].iter().collect();
        let rest = rest.trim();
        let Some(first) = rest.chars().next() else {
            return Refused::unread(self.raw.iter().collect::<String>().trim());
        };
        let word = |c: char| c.is_alphanumeric() || matches!(c, '’' | '\'' | ' ');
        let part: String = if word(first) { rest.chars().take_while(|c| word(*c)).collect() } else { first.into() };
        Refused::unread(part.trim())
    }

    /// The first of these signs that is here, taken. (The longer ones first.)
    fn sign<T: Copy>(&mut self, signs: &[(&str, T)]) -> Option<T> {
        self.space();
        let (s, t) = signs.iter().find(|(s, _)| s.chars().enumerate().all(|(i, c)| self.raw.get(self.at + i) == Some(&c)))?;
        self.at += s.chars().count();
        Some(*t)
    }

    fn take(&mut self, c: &str) -> bool {
        self.sign(&[(c, ())]).is_some()
    }

    fn need(&mut self, c: &str) -> Read<()> {
        if self.take(c) { Ok(()) } else { Err(self.no(self.at)) }
    }

    fn opens(&self, from: usize) -> bool {
        self.low[from..].iter().find(|c| **c != ' ') == Some(&'(')
    }

    /// Where `name` ends when it is here, as whole words (None: it isn't).
    fn here(&self, name: &str) -> Option<usize> {
        let (n, mut at) = (folded(name), self.at);
        for (i, c) in n.iter().enumerate() {
            // (« ou » is "or", « où » is "where": there the accent counts.)
            let exact = n == ['o', 'u'] && i == 1;
            let there = if exact { self.raw.get(at).and_then(|c| c.to_lowercase().next()) } else { self.low.get(at).copied() };
            if there != Some(if exact { name.chars().nth(1)? } else { *c }) {
                return None;
            }
            at += 1;
            while *c == ' ' && self.low.get(at) == Some(&' ') {
                at += 1;
            }
        }
        let part = |c: Option<&char>| c.is_some_and(|c| c.is_alphanumeric());
        (!n.is_empty() && !(part(n.last()) && part(self.low.get(at)))).then_some(at)
    }

    fn word(&mut self, said: Said) -> bool {
        self.space();
        let end = ways(said).filter_map(|w| self.here(w)).max();
        self.at = end.unwrap_or(self.at);
        end.is_some()
    }

    /// The details named on a row (`links`: only its links).
    fn fields(&self, row: &Row, links: bool) -> Vec<(u32, &str)> {
        let mine = self.plan.fields.iter().filter(|(_, f)| Some(f.kind) == row.kind && !f.gone && (!links || f.links()));
        let mut mine: Vec<(u32, &str)> = mine.map(|(id, f)| (*id, f.name.as_str())).collect();
        mine.sort_unstable();
        mine
    }

    /// A name here: one of ours or a detail's, the longest; ours when as long.
    fn named(&mut self, row: &Row, links: bool) -> Read<Option<Found>> {
        self.space();
        if self.low.get(self.at) == Some(&'[') {
            return self.bracket(row, links).map(Some);
        }
        let mut best: Option<(usize, Found)> = None;
        let mut offer = |end: Option<usize>, f: Found| {
            if let Some(end) = end
                && best.as_ref().is_none_or(|b| end > b.0)
            {
                best = Some((end, f));
            }
        };
        if !links {
            for (fun, said) in FUNCTIONS {
                ways(said).for_each(|w| offer(self.here(w).filter(|end| self.opens(*end)), Found::Fun(fun)));
            }
            for (noun, said) in NOUNS {
                ways(said).for_each(|w| offer(self.here(w), Found::Noun(noun.clone())));
            }
        }
        for (id, name) in self.fields(row, links) {
            offer(self.here(name), Found::Field(id));
        }
        Ok(best.map(|(end, f)| {
            self.at = end;
            f
        }))
    }

    /// "[A name]" (a "]" in it typed twice).
    fn bracket(&mut self, row: &Row, links: bool) -> Read<Found> {
        let from = self.at;
        let mut name = String::new();
        self.at += 1;
        loop {
            match (self.raw.get(self.at), self.raw.get(self.at + 1)) {
                (None, _) => return Err(self.no(from + 1)),
                (Some(']'), Some(']')) => self.at += 1,
                (Some(']'), _) => break,
                _ => {}
            }
            name.push(self.raw[self.at]);
            self.at += 1;
        }
        self.at += 1;
        let key = folded(&name);
        let found = self.fields(row, links).into_iter().find(|(_, n)| folded(n) == key);
        found.map(|(id, _)| Found::Field(id)).ok_or_else(|| self.out(row, &name).unwrap_or_else(|| Refused::unread(name.trim())))
    }

    /// Is it the name of a detail taken out? Then it is gone, rather than not understood.
    fn out(&self, row: &Row, name: &str) -> Option<Refused> {
        let key = folded(name);
        self.plan.fields.values().find(|f| f.gone && Some(f.kind) == row.kind && folded(&f.name) == key).map(|f| Refused::gone(&f.name))
    }

    /// Nothing of this name here.
    fn unknown(&self, row: &Row, from: usize) -> Refused {
        let no = self.no(from);
        self.out(row, &no.names[0]).unwrap_or(no)
    }

    /// How a link is read: the link itself, its side, and the kind at the other end.
    fn way(&self, field: u32) -> Read<(u32, Side, Row)> {
        let (link, side) = match self.plan.live(field).map(|f| &f.what) {
            Some(What::Back(Some(link))) => (*link, Side::To),
            _ => (field, Side::From),
        };
        match self.plan.ends(link, side) {
            Some((_, theirs)) => Ok((link, side, Row { kind: theirs, across: true })),
            None => Err(Refused::gone(self.plan.fields.get(&field).map_or("", |f| &f.name))),
        }
    }

    /// After a link's name: ".Price", ".(Hours × Rate)".
    fn what(&mut self, there: &Row) -> Read<Option<Expr>> {
        if !self.take(".") {
            return Ok(None);
        }
        if self.take("(") {
            let e = self.either(there)?;
            self.need(")")?;
            return Ok(Some(e));
        }
        self.space();
        let from = self.at;
        match self.named(there, false)? {
            Some(Found::Field(f)) if !self.plan.fields[&f].links() => Ok(Some(Expr::Own(Col::Field(f)))),
            Some(Found::Noun(e)) if e != Expr::Today => Ok(Some(e)),
            None => Err(self.unknown(there, from)),
            _ => Err(self.no(from)),
        }
    }

    /// Inside sum(…) and the like: "Projects.Price where Paid".
    fn cross(&mut self, how: How, row: &Row) -> Read {
        self.space();
        let from = self.at;
        let Some(Found::Field(field)) = self.named(row, true)? else { return Err(self.unknown(row, from)) };
        let (link, side, there) = self.way(field)?;
        let mut what = self.what(&there)?;
        if what.is_none() && how == How::Join {
            what = Some(Expr::Own(Col::Name));
        }
        if what.is_none() && how != How::Count {
            let want = if matches!(how, How::Earliest | How::Latest) { Gives::Day } else { Gives::Number };
            return Err(Refused { why: "type", names: vec![want.word().into(), self.plan.fields[&field].name.clone()] });
        }
        let only = if self.word(WHERE) { Some(self.either(&there)?) } else { None };
        Ok(Expr::Across(Box::new(Across { how, link, side, what, only })))
    }

    fn parts(&mut self, row: &Row) -> Read<Vec<Expr>> {
        let mut out = vec![];
        if self.take(")") {
            return Ok(out);
        }
        loop {
            out.push(self.either(row)?);
            if self.sign(&[(";", ()), (",", ())]).is_none() {
                break;
            }
        }
        self.need(")")?;
        Ok(out)
    }

    /// Words in "…", “…” or «…».
    fn quoted(&mut self) -> Read<Option<Expr>> {
        let end = match self.raw.get(self.at) {
            Some('"') => '"',
            Some('“') => '”',
            Some('«') => '»',
            _ => return Ok(None),
        };
        let from = self.at;
        let mut s = String::new();
        self.at += 1;
        loop {
            let Some(c) = self.raw.get(self.at).copied() else {
                return Err(Refused::unread(self.raw[from..].iter().take(80).collect::<String>().trim()));
            };
            if c == end {
                // (A straight quote inside is typed twice.)
                if c != '"' || self.raw.get(self.at + 1) != Some(&'"') {
                    break;
                }
                self.at += 1;
            }
            s.push(c);
            self.at += 1;
        }
        self.at += 1;
        Ok(Some(tree::text(if end == '»' { s.trim() } else { &s })))
    }

    /// The number or date here, with where it ends: "1920.5", "1 920,50", ".5", "2026-12-21".
    fn number(&self) -> Read<Option<(usize, Expr)>> {
        let digit = |i: usize| self.raw.get(i).is_some_and(char::is_ascii_digit);
        let digits = |from: usize| (from..).take_while(|i| digit(*i)).count();
        let n = digits(self.at);
        let all = |i: usize, of: &[usize]| of.iter().all(|k| digit(i + k));
        if n == 4 && all(self.at + 5, &[0, 1]) && all(self.at + 8, &[0, 1]) && !digit(self.at + 10) && self.raw[self.at + 4] == '-' && self.raw[self.at + 7] == '-' {
            let text: String = self.raw[self.at..self.at + 10].iter().collect();
            return day_of(&text).map(|d| Some((self.at + 10, Expr::Day(d)))).ok_or_else(|| Refused::unread(&text));
        }
        // (English writes a thousand "1,000", which here would be two parts, 1 and 0. A space after
        // the comma tells them apart.)
        if !self.comma && (1..4).contains(&n) {
            let mut end = self.at + n;
            while self.raw.get(end) == Some(&',') && digits(end + 1) == 3 {
                end += 4;
            }
            if end > self.at + n {
                if self.raw.get(end) == Some(&'.') {
                    end += digits(end + 1) + usize::from(digit(end + 1));
                }
                return Err(Refused::unread(&self.raw[self.at..end].iter().collect::<String>()));
            }
        }
        let (mut at, mut s) = (self.at + n, self.raw[self.at..self.at + n].iter().collect::<String>());
        // (Thousands apart, as French writes them.)
        while (1..4).contains(&n) && self.low.get(at) == Some(&' ') && digits(at + 1) == 3 {
            s.extend(&self.raw[at + 1..at + 4]);
            at += 4;
        }
        let mark = |c: Option<&char>| c == Some(&'.') || (self.comma && c == Some(&','));
        if mark(self.raw.get(at)) && digit(at + 1) {
            let after = digits(at + 1);
            s.push('.');
            s.extend(&self.raw[at + 1..at + 1 + after]);
            at += 1 + after;
        }
        if at == self.at {
            return Ok(None);
        }
        // ("5h" is no number.)
        if self.raw.get(at).is_some_and(|c| c.is_alphanumeric()) {
            return Ok(None);
        }
        Ok(s.parse().ok().filter(|n: &f64| n.is_finite()).map(|n| (at, Expr::Num(n))))
    }

    fn primary(&mut self, row: &Row) -> Read {
        self.pieces += 1;
        if self.pieces > tree::PIECES {
            return Err(Refused::limit());
        }
        self.space();
        let from = self.at;
        if self.take("(") {
            let e = self.either(row)?;
            self.need(")")?;
            return Ok(e);
        }
        if let Some(e) = self.quoted()? {
            return Ok(e);
        }
        let number = self.number()?;
        let found = self.named(row, false)?;
        // (A detail called "12" is typed [12].)
        if let Some((end, e)) = number
            && self.at <= end
        {
            self.at = end;
            return Ok(e);
        }
        match found {
            None => Err(self.unknown(row, from)),
            Some(Found::Noun(e)) => Ok(e),
            Some(Found::Field(f)) if !self.plan.fields[&f].links() => Ok(Expr::Own(Col::Field(f))),
            // (A link read again from the other end of one: through that row's own calculation.)
            Some(Found::Field(_) | Found::Fun(Fun::How(_))) if row.across => Err(self.no(from)),
            Some(Found::Field(f)) => {
                // A link without a function: what it names, added up, the latest, or the names.
                let (link, side, there) = self.way(f)?;
                let what = self.what(&there)?.unwrap_or(Expr::Own(Col::Name));
                let how = match self.plan.gives(&what) {
                    Some(Gives::Number | Gives::Yes) => How::Sum,
                    Some(Gives::Day) => How::Latest,
                    _ => How::Join,
                };
                Ok(Expr::Across(Box::new(Across { how, link, side, what: Some(what), only: None })))
            }
            Some(Found::Fun(Fun::How(how))) => {
                self.need("(")?;
                let e = self.cross(how, row)?;
                self.need(")")?;
                Ok(e)
            }
            Some(Found::Fun(Fun::Op(op))) => self.function(op, row, from),
        }
    }

    fn function(&mut self, op: Op, row: &Row, from: usize) -> Read {
        self.need("(")?;
        if op == Op::Empty && !row.across {
            // (Is a link empty: it names nothing.)
            let back = self.at;
            if let Ok(Some(Found::Field(f))) = self.named(row, true)
                && self.take(")")
            {
                let (link, side, _) = self.way(f)?;
                let count = Expr::Across(Box::new(Across { how: How::Count, link, side, what: None, only: None }));
                return Ok(Expr::Do(Op::Eq, vec![count, Expr::Num(0.0)]));
            }
            self.at = back;
        }
        let mut of = self.parts(row)?;
        match (op, of.len()) {
            (Op::Round, 1) => of.push(Expr::Num(0.0)),
            (Op::If, 2) => of.push(tree::text("")),
            _ => {}
        }
        let (_, _, least, most) = tree::OPS.iter().find(|o| o.1 == op).expect("every op is there");
        if of.len() < *least || of.len() > *most {
            return Err(self.no(from));
        }
        Ok(Expr::Do(op, of))
    }

    fn unary(&mut self, row: &Row) -> Read {
        if self.sign(&[("−", ()), ("-", ())]).is_none() {
            return self.primary(row);
        }
        self.deeper()?;
        let e = minus(self.unary(row)?);
        self.deep -= 1;
        Ok(e)
    }

    /// (No stack is deep enough for a text of brackets only.)
    fn deeper(&mut self) -> Read<()> {
        self.deep += 1;
        if self.deep > 2 * tree::DEEP { Err(Refused::limit()) } else { Ok(()) }
    }

    fn times(&mut self, row: &Row) -> Read {
        let mut l = self.unary(row)?;
        // (`chained`: "a × b × c" is one product of three, "(a × b) × c" two.)
        let mut chained = false;
        while let Some(op) = self.sign(&[("×", Op::Mul), ("*", Op::Mul), ("÷", Op::Div), ("/", Op::Div)]) {
            let r = self.unary(row)?;
            (l, chained) = if op == Op::Mul { (more(op, l, r, chained), true) } else { (Expr::Do(op, vec![l, r]), false) };
        }
        Ok(l)
    }

    /// + and −, by what they join: dates have their own.
    fn sums(&mut self, row: &Row) -> Read {
        let mut l = self.times(row)?;
        let mut chained = false;
        while let Some(plus) = self.sign(&[("+", true), ("−", false), ("-", false)]) {
            let r = self.times(row)?;
            let sort = |e: &Expr| self.plan.gives(e).map_or("text", Gives::sort);
            let was = std::mem::take(&mut chained);
            l = match (sort(&l), plus, sort(&r)) {
                ("date", true, "number") => Expr::Do(Op::Plus, vec![l, r]),
                ("number", true, "date") => Expr::Do(Op::Plus, vec![r, l]),
                (a, true, b) => {
                    chained = true;
                    more(if a == "text" || b == "text" { Op::Words } else { Op::Add }, l, r, was)
                }
                ("date", false, "date") => Expr::Do(Op::Days, vec![r, l]),
                ("date", false, _) => Expr::Do(Op::Plus, vec![l, minus(r)]),
                _ => Expr::Do(Op::Sub, vec![l, r]),
            };
        }
        Ok(l)
    }

    fn compare(&mut self, row: &Row) -> Read {
        let l = self.sums(row)?;
        let signs = [("!=", "≠"), ("<>", "≠"), ("<=", "≤"), (">=", "≥"), ("≠", "≠"), ("≤", "≤"), ("≥", "≥"), ("=", "="), ("<", "<"), (">", ">")];
        let Some(sign) = self.sign(&signs) else { return Ok(l) };
        let r = self.sums(row)?;
        Ok(match sign {
            "=" => Expr::Do(Op::Eq, vec![l, r]),
            "≠" => Expr::Do(Op::Not, vec![Expr::Do(Op::Eq, vec![l, r])]),
            "<" => Expr::Do(Op::Lt, vec![l, r]),
            ">" => Expr::Do(Op::Lt, vec![r, l]),
            "≤" => Expr::Do(Op::Le, vec![l, r]),
            _ => Expr::Do(Op::Le, vec![r, l]),
        })
    }

    /// "not Paid". ("not(Paid)" is a function like the others; a detail called "Not sure" is
    /// itself.)
    fn denied(&mut self, row: &Row) -> Read {
        self.space();
        let back = self.at;
        if self.word(NOT) && !self.opens(self.at) {
            let after = std::mem::replace(&mut self.at, back);
            if !matches!(self.named(row, false), Ok(Some(Found::Field(_)))) {
                self.at = after;
                self.deeper()?;
                let e = self.denied(row)?;
                self.deep -= 1;
                return Ok(Expr::Do(Op::Not, vec![e]));
            }
        }
        self.at = back;
        self.compare(row)
    }

    fn both(&mut self, row: &Row) -> Read {
        let mut of = vec![self.denied(row)?];
        while self.word(AND) {
            of.push(self.denied(row)?);
        }
        Ok(if of.len() > 1 { Expr::Do(Op::And, of) } else { of.remove(0) })
    }

    fn either(&mut self, row: &Row) -> Read {
        self.deeper()?;
        let mut of = vec![self.both(row)?];
        while self.word(OR) {
            of.push(self.both(row)?);
        }
        self.deep -= 1;
        Ok(if of.len() > 1 { Expr::Do(Op::Or, of) } else { of.remove(0) })
    }
}

fn minus(e: Expr) -> Expr {
    match e {
        Expr::Num(n) => Expr::Num(0.0 - n),
        e => Expr::Do(Op::Sub, vec![Expr::Num(0.0), e]),
    }
}

/// One more part of a chain of the same sign.
fn more(op: Op, l: Expr, r: Expr, chained: bool) -> Expr {
    match l {
        Expr::Do(o, mut of) if chained && o == op => {
            of.push(r);
            Expr::Do(op, of)
        }
        l => Expr::Do(op, vec![l, r]),
    }
}

// ---- Writing ----

/// A calculation as it would be typed, in French or in English. Read back, it is the same tree:
/// where the plain way isn't (a detail called "Price where Paid"), every name is in brackets and
/// the dates' signs are functions.
pub fn print(plan: &Plan, kind: Option<u32>, e: &Expr, fr: bool) -> String {
    let plain = Writer { plan, fr, sure: false }.say(e, ANY);
    let same = kind.is_none_or(|k| read(plan, k, &plain, fr).as_ref() == Ok(e));
    if same { plain } else { Writer { plan, fr, sure: true }.say(e, ANY) }
}

// How strongly each sign holds its parts ("or" the least).
const ANY: u8 = 1;
const BOTH: u8 = 2;
const SAME: u8 = 4;
const SUM: u8 = 5;
const TIMES: u8 = 6;
const ONE: u8 = 7;

struct Writer<'a> {
    plan: &'a Plan,
    fr: bool,
    sure: bool,
}

impl Writer<'_> {
    fn said(&self, s: Said) -> &'static str {
        if self.fr { s.1 } else { s.0 }
    }

    fn name(&self, field: u32) -> String {
        let name = self.plan.fields.get(&field).map_or("…", |f| &f.name);
        let mut chars = name.chars();
        let clear = chars.next().is_some_and(char::is_alphabetic) && chars.all(|c| c.is_alphanumeric() || matches!(c, ' ' | '’' | '\'' | '-'));
        let key = folded(name);
        let ours = [AND, OR, NOT, WHERE].into_iter().chain(NOUNS.map(|n| n.1)).flat_map(ways).any(|w| folded(w) == key);
        if clear && !ours && !self.sure { name.into() } else { format!("[{}]", name.replace(']', "]]")) }
    }

    fn number(&self, n: f64) -> String {
        let s = n.abs().to_string();
        if self.fr { s.replace('.', ",") } else { s }
    }

    fn function(&self, f: Fun, of: &[String]) -> (String, u8) {
        let said = FUNCTIONS.iter().find(|x| x.0 == f).expect("every function has its words").1;
        (format!("{}({})", self.said(said), of.join(if self.fr { " ; " } else { ", " })), ONE)
    }

    /// `e`, in brackets where it holds less than what is around it.
    fn say(&self, e: &Expr, least: u8) -> String {
        let (s, holds) = self.piece(e);
        if holds < least { format!("({s})") } else { s }
    }

    fn two(&self, a: &Expr, sign: &str, b: &Expr, holds: (u8, u8, u8)) -> (String, u8) {
        (format!("{} {sign} {}", self.say(a, holds.0), self.say(b, holds.1)), holds.2)
    }

    /// A chain: its first part may hold as much, but for the same sign again.
    fn chain(&self, op: Op, of: &[Expr], sign: &str, holds: u8) -> (String, u8) {
        let again = |e: &Expr| matches!(e, Expr::Do(o, _) if *o == op);
        let parts: Vec<String> = of.iter().enumerate().map(|(i, e)| self.say(e, if i == 0 && !again(e) { holds } else { holds + 1 })).collect();
        (parts.join(sign), holds)
    }

    fn piece(&self, e: &Expr) -> (String, u8) {
        match e {
            Expr::Num(n) if *n < 0.0 => (format!("−{}", self.number(*n)), TIMES),
            Expr::Num(n) => (self.number(*n), ONE),
            Expr::Text(t) => (format!("\"{}\"", t.replace('"', "\"\"")), ONE),
            Expr::Day(d) => (day_text(*d), ONE),
            Expr::Own(Col::Field(f)) => (self.name(*f), ONE),
            Expr::Today | Expr::Own(_) => (NOUNS.iter().find(|n| n.0 == *e).map_or("", |n| self.said(n.1)).into(), ONE),
            Expr::Across(a) => {
                let side = if a.side == Side::To { self.plan.back_of(a.link) } else { None };
                let mut s = self.name(side.unwrap_or(a.link));
                match &a.what {
                    Some(w @ Expr::Own(_)) => s += &format!(".{}", self.say(w, ONE)),
                    Some(w) => s += &format!(".({})", self.say(w, ANY)),
                    None => {}
                }
                if let Some(only) = &a.only {
                    s += &format!(" {} {}", self.said(WHERE), self.say(only, ANY));
                }
                self.function(Fun::How(a.how), &[s])
            }
            Expr::Do(op, of) => self.sign(*op, of).unwrap_or_else(|| self.function(Fun::Op(*op), &of.iter().map(|e| self.say(e, ANY)).collect::<Vec<_>>())),
        }
    }

    /// Those written with a sign. None: as a function.
    fn sign(&self, op: Op, of: &[Expr]) -> Option<(String, u8)> {
        let two = |sign, holds| Some(self.two(&of[0], sign, &of[1], holds));
        match op {
            Op::Add => Some(self.chain(op, of, " + ", SUM)),
            Op::Mul => Some(self.chain(op, of, " × ", TIMES)),
            Op::Sub => two("−", (SUM, TIMES, SUM)),
            Op::Div => two("÷", (TIMES, ONE, TIMES)),
            Op::And | Op::Or if of.len() > 1 => {
                let (holds, said) = if op == Op::Or { (ANY, OR) } else { (BOTH, AND) };
                let parts: Vec<String> = of.iter().map(|e| self.say(e, holds + 1)).collect();
                Some((parts.join(&format!(" {} ", self.said(said))), holds))
            }
            Op::Not => match &of[0] {
                Expr::Do(Op::Eq, of) => Some(self.two(&of[0], "≠", &of[1], (SUM, SUM, SAME))),
                _ => None,
            },
            Op::Eq => two("=", (SUM, SUM, SAME)),
            // (What never changes reads better after the sign.)
            Op::Lt | Op::Le => {
                let still = |e: &Expr| matches!(e, Expr::Num(_) | Expr::Text(_) | Expr::Day(_) | Expr::Today);
                let (less, more) = if op == Op::Lt { ("<", ">") } else { ("≤", "≥") };
                Some(if still(&of[0]) && !still(&of[1]) { self.two(&of[1], more, &of[0], (SUM, SUM, SAME)) } else { self.two(&of[0], less, &of[1], (SUM, SUM, SAME)) })
            }
            Op::Days if !self.sure => Some(self.two(&of[1], "−", &of[0], (SUM, TIMES, SUM))),
            Op::Plus if !self.sure => Some(match &of[1] {
                Expr::Num(n) if *n < 0.0 => (format!("{} − {}", self.say(&of[0], SUM), self.number(*n)), SUM),
                Expr::Do(Op::Sub, b) if b[0] == Expr::Num(0.0) => self.two(&of[0], "−", &b[1], (SUM, TIMES, SUM)),
                b => self.two(&of[0], "+", b, (SUM, TIMES, SUM)),
            }),
            _ => None,
        }
    }
}
