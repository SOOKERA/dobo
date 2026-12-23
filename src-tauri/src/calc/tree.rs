// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! A calculation's tree, and the JSON it is kept as (types.ts `Calc`).

use super::Refused;
use super::value::day_of;
use serde_json::{Map, Value as Json, json};
use std::collections::HashMap;
use std::rc::Rc;

/// Limits on one calculation, held when it is made and again when it is read from a file.
pub const PIECES: usize = 200;
pub const DEEP: usize = 32;

/// Ids as small numbers while working (fields and kinds in one set, addresses in another).
#[derive(Default)]
pub struct Ids {
    by_name: HashMap<Rc<str>, u32>,
    names: Vec<Rc<str>>,
}

impl Ids {
    pub fn of(&mut self, name: &str) -> u32 {
        if let Some(n) = self.by_name.get(name) {
            return *n;
        }
        let (n, name) = (self.names.len() as u32, Rc::<str>::from(name));
        self.names.push(name.clone());
        self.by_name.insert(name, n);
        n
    }
    pub fn name(&self, n: u32) -> Rc<str> {
        self.names[n as usize].clone()
    }
    pub fn known(&self, name: &str) -> Option<u32> {
        self.by_name.get(name).copied()
    }
}

/// Which way a link is read: `From` = the rows this row's link names (a Project's Client);
/// `To` = the rows whose link names this one (a Client's Projects, the "back" detail).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Side {
    From,
    To,
}

/// What can be read on a row.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Col {
    Field(u32),
    Name,
    /// The note's own tasks, steps aside: still open, done, the day of the next open one.
    Open,
    Done,
    Next,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum How {
    Sum,
    Average,
    Smallest,
    Largest,
    Count,
    /// Out of a hundred.
    Share,
    Earliest,
    Latest,
    Join,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Op {
    Add,
    Sub,
    Mul,
    Div,
    Round,
    If,
    And,
    Or,
    Not,
    Eq,
    Lt,
    Le,
    /// Days from the first date to the second.
    Days,
    /// A date plus a number of days.
    Plus,
    /// ISO's week: from Monday, the first holds 4 January.
    Week,
    Month,
    /// Words put together.
    Words,
    Empty,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Expr {
    Num(f64),
    Text(Rc<str>),
    /// Words that are a date ("2026-12-21"): that date.
    Day(i32),
    Today,
    Own(Col),
    Across(Box<Across>),
    Do(Op, Vec<Expr>),
}

/// "The sum of Price in Projects, only where Paid is ticked." `what` and `only` are worked out on
/// each linked row and may not cross a link again: a chain goes through the other row's own
/// calculation.
#[derive(Debug, Clone, PartialEq)]
pub struct Across {
    pub how: How,
    /// The link field, never its back's.
    pub link: u32,
    pub side: Side,
    pub what: Option<Expr>,
    pub only: Option<Expr>,
}

pub const HOWS: [(&str, How); 9] = [
    ("sum", How::Sum),
    ("average", How::Average),
    ("smallest", How::Smallest),
    ("largest", How::Largest),
    ("count", How::Count),
    ("share", How::Share),
    ("earliest", How::Earliest),
    ("latest", How::Latest),
    ("join", How::Join),
];
/// Each with how many parts it takes: at least, at most.
pub const OPS: [(&str, Op, usize, usize); 18] = [
    ("+", Op::Add, 2, PIECES),
    ("-", Op::Sub, 2, 2),
    ("*", Op::Mul, 2, PIECES),
    ("/", Op::Div, 2, 2),
    ("round", Op::Round, 2, 2),
    ("if", Op::If, 3, 3),
    ("and", Op::And, 1, PIECES),
    ("or", Op::Or, 1, PIECES),
    ("not", Op::Not, 1, 1),
    ("=", Op::Eq, 2, 2),
    ("<", Op::Lt, 2, 2),
    ("<=", Op::Le, 2, 2),
    ("days", Op::Days, 2, 2),
    ("plus", Op::Plus, 2, 2),
    ("week", Op::Week, 1, 1),
    ("month", Op::Month, 1, 1),
    ("words", Op::Words, 1, PIECES),
    ("empty", Op::Empty, 1, 1),
];
const COLS: [(&str, Col); 4] = [("name", Col::Name), ("open", Col::Open), ("done", Col::Done), ("next", Col::Next)];

/// Words as a piece of a tree.
pub fn text(t: &str) -> Expr {
    day_of(t).map_or_else(|| Expr::Text(t.into()), Expr::Day)
}

/// A field's or a kind's id: 32 hex digits, as the page makes them.
pub fn is_id(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Reads a calculation's JSON; refused: one this Dobo can't work out, or past the limits.
pub fn read(json: &Json, ids: &mut Ids) -> Result<Expr, Refused> {
    let mut pieces = 0;
    piece(json, ids, &mut pieces, 1, false)
}

fn piece(json: &Json, ids: &mut Ids, pieces: &mut usize, deep: usize, across: bool) -> Result<Expr, Refused> {
    *pieces += 1;
    if deep > DEEP || *pieces > PIECES {
        return Err(Refused::limit());
    }
    let no = || Refused::unread("");
    let o = json.as_object().ok_or_else(no)?;
    let word = |key: &str| o.get(key).and_then(Json::as_str);
    if let Some(n) = o.get("n") {
        return n.as_f64().filter(|n| n.is_finite()).map(Expr::Num).ok_or_else(no);
    }
    if let Some(t) = word("t") {
        return Ok(text(t));
    }
    if o.get("today") == Some(&json!(true)) {
        return Ok(Expr::Today);
    }
    if let Some(own) = word("own") {
        let col = COLS.iter().find(|c| c.0 == own).map(|c| c.1);
        return col.or_else(|| is_id(own).then(|| Col::Field(ids.of(own)))).map(Expr::Own).ok_or_else(no);
    }
    if let Some(of) = word("do") {
        let (_, op, least, most) = OPS.iter().find(|x| x.0 == of).ok_or_else(no)?;
        let parts = o.get("of").and_then(Json::as_array).ok_or_else(no)?;
        if parts.len() > PIECES {
            return Err(Refused::limit());
        }
        if parts.len() < *least || parts.len() > *most {
            return Err(no());
        }
        return Ok(Expr::Do(*op, parts.iter().map(|p| piece(p, ids, pieces, deep + 1, across)).collect::<Result<_, _>>()?));
    }
    let how = word("how").and_then(|h| HOWS.iter().find(|x| x.0 == h)).filter(|_| !across).ok_or_else(no)?.1;
    let side = match word("side") {
        Some("from") => Side::From,
        Some("to") => Side::To,
        _ => return Err(no()),
    };
    let link = word("link").filter(|l| is_id(l)).ok_or_else(no)?;
    let link = ids.of(link);
    let mut part = |key: &str| o.get(key).filter(|v| !v.is_null()).map(|v| piece(v, ids, pieces, deep + 1, true)).transpose();
    let (what, only) = (part("what")?, part("only")?);
    if what.is_none() && how != How::Count {
        return Err(no());
    }
    Ok(Expr::Across(Box::new(Across { how, link, side, what, only })))
}

/// Within the limits (a tree just typed).
pub fn within(e: &Expr) -> bool {
    fn count(e: &Expr, left: &mut usize, deep: usize) -> bool {
        if *left == 0 || deep > DEEP {
            return false;
        }
        *left -= 1;
        match e {
            Expr::Do(_, of) => of.iter().all(|e| count(e, left, deep + 1)),
            Expr::Across(a) => [&a.what, &a.only].into_iter().flatten().all(|e| count(e, left, deep + 1)),
            _ => true,
        }
    }
    count(e, &mut { PIECES }, 1)
}

/// A number as the page would write it (5, not 5.0).
pub fn number(n: f64) -> Json {
    if n.fract() == 0.0 && n.abs() < 9e15 { json!(n as i64) } else { json!(n) }
}

pub fn to_json(e: &Expr, ids: &Ids) -> Json {
    match e {
        Expr::Num(n) => json!({ "n": number(*n) }),
        Expr::Text(t) => json!({ "t": &**t }),
        Expr::Day(d) => json!({ "t": super::value::day_text(*d) }),
        Expr::Today => json!({ "today": true }),
        Expr::Own(Col::Field(f)) => json!({ "own": &*ids.name(*f) }),
        Expr::Own(c) => json!({ "own": COLS.iter().find(|x| x.1 == *c).unwrap().0 }),
        Expr::Do(op, of) => json!({ "do": OPS.iter().find(|x| x.1 == *op).unwrap().0, "of": of.iter().map(|e| to_json(e, ids)).collect::<Vec<_>>() }),
        Expr::Across(a) => {
            let mut o = Map::new();
            o.insert("how".into(), json!(HOWS.iter().find(|x| x.1 == a.how).unwrap().0));
            o.insert("link".into(), json!(&*ids.name(a.link)));
            o.insert("side".into(), json!(if a.side == Side::From { "from" } else { "to" }));
            for (key, e) in [("what", &a.what), ("only", &a.only)] {
                if let Some(e) = e {
                    o.insert(key.into(), to_json(e, ids));
                }
            }
            Json::Object(o)
        }
    }
}

/// In a calculation's JSON, words compared with the choice `field` follow its choices' new names
/// (was, now). Whether any did.
pub fn rename_choices(calc: &mut Json, field: &str, names: &[(String, String)]) -> bool {
    let Some(o) = calc.as_object_mut() else { return false };
    let mut did = false;
    if o.get("do") == Some(&json!("="))
        && let Some(of) = o.get_mut("of").and_then(Json::as_array_mut)
        && of.iter().any(|e| e.get("own").and_then(Json::as_str) == Some(field))
    {
        for e in of.iter_mut() {
            if let Some(Json::String(t)) = e.get_mut("t")
                && let Some((_, now)) = names.iter().find(|(was, _)| super::value::same_words(was, t))
            {
                *t = now.clone();
                did = true;
            }
        }
    }
    for key in ["of", "what", "only"] {
        match o.get_mut(key) {
            Some(Json::Array(of)) => of.iter_mut().for_each(|e| did |= rename_choices(e, field, names)),
            Some(e) => did |= rename_choices(e, field, names),
            None => {}
        }
    }
    did
}
