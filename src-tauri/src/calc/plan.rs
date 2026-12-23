// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The details as a whole: which calculation reads what, in which order they are worked out, and
//! which go round. Read from `fields` each time it's needed (a few dozen rows: nothing to keep
//! right after a restore or an Undo).

use super::tree::{self, Across, Col, Expr, How, Ids, Op, Side};
use super::work::Res;
use crate::kinds::text_at;
use rusqlite::Connection;
use serde_json::Value as Json;
use std::collections::{HashMap, HashSet, VecDeque};

/// What a value is, so a stored one is read back as what it was.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gives {
    Number,
    /// A number too, 1 or 0: a tick, a comparison. Counted, only the yeses count.
    Yes,
    Day,
    Text,
}

impl Gives {
    /// As the page is told (`fields.options.gives`): a yes or a no is drawn as a tick.
    pub fn word(self) -> &'static str {
        if self == Gives::Yes { "tick" } else { self.sort() }
    }
    /// What it goes with: a yes or a no is a number to who asks for one.
    pub fn sort(self) -> &'static str {
        match self {
            Gives::Number | Gives::Yes => "number",
            Gives::Day => "date",
            Gives::Text => "text",
        }
    }
}

/// A detail's type, with what it needs of its options.
#[derive(PartialEq)]
pub enum What {
    Number,
    Tick,
    Date,
    /// Words, a web address; with the choices it had when it was one ((id, name), in order).
    Words(Vec<(String, String)>),
    /// (id, name), in order.
    Choice(Vec<(String, String)>),
    /// `to`: the kind at the other end (None: anything).
    Link { to: Option<u32> },
    /// The link it is the other side of.
    Back(Option<u32>),
    /// None: it can't be read.
    Calc { tree: Option<Expr>, decimals: Option<f64> },
    /// A newer Dobo's.
    Other,
}

pub struct Field {
    pub kind: u32,
    pub name: String,
    typ: String,
    pub what: What,
    pub gives: Gives,
    /// Taken out, it or its kind: whoever reads it says so. (It may be put back: the search for
    /// loops goes through it.)
    pub gone: bool,
}

impl Field {
    /// A link or its other side: rows, not a value.
    pub fn links(&self) -> bool {
        matches!(self.what, What::Link { .. } | What::Back(_))
    }
    pub fn is_calc(&self) -> bool {
        matches!(self.what, What::Calc { .. })
    }
}

/// Something a calculation reads, on a row. When it changes there, who reads it is worked out
/// again (`Plan::readers`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Source {
    Field(u32),
    Name,
    /// The note's own tasks.
    Lines,
    /// Whether the row is there at all for others: its kind, put away, gone.
    Row,
    /// Which rows a link names (`true`: from) / which name this row through it.
    Links(u32, bool),
    Today,
}

/// Where the reader is, seen from what it reads.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Via {
    Own,
    /// Through a link (`true`: from its own side).
    Link(u32, bool),
}

pub struct Plan {
    pub ids: Ids,
    /// All of them, those taken out too (`gone`).
    pub fields: HashMap<u32, Field>,
    /// The kinds there now, and every kind's name.
    pub kinds: HashMap<u32, (String, bool)>,
    /// The live calculations, each after everything it reads; those that go round last.
    pub order: Vec<u32>,
    /// Those that go round, or read one that does: an error, never worked out.
    pub round: HashSet<u32>,
    /// Source → the calculations reading it (their place in `order`) and how to get to them.
    pub readers: HashMap<Source, Vec<(usize, Via)>>,
}

impl Plan {
    pub fn read(conn: &Connection) -> Res<Plan> {
        let mut ids = Ids::default();
        let mut kinds = HashMap::new();
        let mut st = conn.prepare_cached("SELECT id, name, gone_at IS NULL FROM kinds")?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            kinds.insert(ids.of(&text_at(r, 0)?), (text_at(r, 1)?, r.get(2)?));
        }
        let mut fields = HashMap::new();
        let mut st = conn.prepare_cached("SELECT id, kind, name, type, options, gone_at IS NOT NULL FROM fields ORDER BY sort, id")?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let (id, kind) = (ids.of(&text_at(r, 0)?), ids.of(&text_at(r, 1)?));
            let (typ, options) = (text_at(r, 3)?, text_at(r, 4)?);
            let (what, gives) = what_of(&typ, &options_of(&typ, &options), &mut ids);
            let gone = r.get::<_, bool>(5)? || !kinds.get(&kind).is_some_and(|k: &(String, bool)| k.1);
            fields.insert(id, Field { kind, name: text_at(r, 2)?, typ, what, gives, gone });
        }
        drop(rows);
        drop(st);
        let mut plan = Plan { ids, fields, kinds, order: vec![], round: HashSet::new(), readers: HashMap::new() };
        plan.put_in_order();
        plan.settle_types();
        Ok(plan)
    }

    /// Whether the calculations read a detail as they did with the options it had (`was`).
    pub fn reads_alike(&mut self, field: u32, was: &str) -> bool {
        let Some(f) = self.fields.get(&field) else { return false };
        what_of(&f.typ, &options_of(&f.typ, was), &mut self.ids).0 == f.what
    }

    /// A detail that is there.
    pub fn live(&self, field: u32) -> Option<&Field> {
        self.fields.get(&field).filter(|f| !f.gone)
    }

    /// "Project › Cost".
    pub fn title(&self, field: u32) -> String {
        let Some(f) = self.fields.get(&field) else { return "…".into() };
        format!("{} › {}", self.kinds.get(&f.kind).map_or("…", |k| &k.0), f.name)
    }

    /// The detail a link's other side is shown as, if it has one.
    pub fn back_of(&self, link: u32) -> Option<u32> {
        let found = |f: &Field| matches!(f.what, What::Back(Some(l)) if l == link);
        self.fields.iter().filter(|(_, f)| found(f)).map(|(id, f)| (f.gone, *id)).min().map(|x| x.1)
    }

    /// The kinds a link read from `side` joins: this row's, the others' (None: anything).
    pub fn ends(&self, link: u32, side: Side) -> Option<(Option<u32>, Option<u32>)> {
        let Some(Field { kind, what: What::Link { to }, .. }) = self.live(link) else { return None };
        Some(if side == Side::From { (Some(*kind), *to) } else { (*to, Some(*kind)) })
    }

    fn tree(&self, calc: u32) -> Option<&Expr> {
        match self.fields.get(&calc) {
            Some(Field { what: What::Calc { tree, .. }, .. }) => tree.as_ref(),
            _ => None,
        }
    }

    /// What a calculation reads, with the way to each.
    fn reads(&self, calc: u32) -> Vec<(Source, Via)> {
        let mut out = vec![];
        if let Some(e) = self.tree(calc) {
            walk(e, Via::Own, &mut out);
        }
        out.sort_unstable();
        out.dedup();
        out
    }

    /// The calculations a calculation reads, on its own row or through a link alike: the graph of
    /// fields. Two rows linking each other can then never go round, whatever the links.
    fn reads_calcs(&self, calc: u32) -> Vec<u32> {
        let calcs = self.reads(calc).into_iter().filter_map(|(s, _)| match s {
            Source::Field(f) if self.fields.get(&f).is_some_and(Field::is_calc) => Some(f),
            _ => None,
        });
        let mut out: Vec<u32> = calcs.collect();
        out.dedup();
        out
    }

    /// Each live calculation after those it reads (Kahn). What is left over goes round. No
    /// recursion: a file made to have ten thousand in a row can't exhaust the stack.
    fn put_in_order(&mut self) {
        let mut calcs: Vec<u32> = self.fields.iter().filter(|(_, f)| !f.gone && f.is_calc()).map(|(id, _)| *id).collect();
        calcs.sort_unstable();
        let mut waits: HashMap<u32, usize> = HashMap::new();
        let mut read_by: HashMap<u32, Vec<u32>> = HashMap::new();
        for c in &calcs {
            let mut reads = self.reads_calcs(*c);
            reads.retain(|r| self.live(*r).is_some());
            waits.insert(*c, reads.len());
            for r in reads {
                read_by.entry(r).or_default().push(*c);
            }
        }
        self.order = calcs.iter().copied().filter(|c| waits[c] == 0).collect();
        let mut at = 0;
        while at < self.order.len() {
            for c in read_by.get(&self.order[at]).into_iter().flatten() {
                let w = waits.entry(*c).or_default();
                *w -= 1;
                if *w == 0 {
                    self.order.push(*c);
                }
            }
            at += 1;
        }
        self.round = calcs.iter().copied().filter(|c| waits[c] > 0).collect();
        self.order.extend(calcs.iter().filter(|c| waits[c] > 0));
        for (i, c) in self.order.iter().enumerate() {
            for (source, via) in self.reads(*c) {
                self.readers.entry(source).or_default().push((i, via));
            }
        }
    }

    /// The shortest way round from a calculation back to itself, if there is one, through those
    /// taken out too: [Billed, Total, Billed].
    pub fn way_round(&self, from: u32) -> Option<Vec<u32>> {
        let mut came: HashMap<u32, u32> = HashMap::new();
        let mut next = VecDeque::from([from]);
        while let Some(c) = next.pop_front() {
            for r in self.reads_calcs(c) {
                if r == from {
                    let (mut way, mut at) = (vec![from], c);
                    while at != from {
                        way.push(at);
                        at = came[&at];
                    }
                    way.push(from);
                    way.reverse();
                    return Some(way);
                }
                if let std::collections::hash_map::Entry::Vacant(v) = came.entry(r) {
                    v.insert(c);
                    next.push_back(r);
                }
            }
        }
        None
    }

    /// Some fields' own calculations and everything that reads them, however far. (All of them in
    /// one walk: one walk each took 87 seconds on a file made to have 10,000 in a row.)
    pub fn and_readers(&self, fields: &HashSet<u32>) -> HashSet<usize> {
        let mut found: HashSet<usize> = (0..self.order.len()).filter(|i| fields.contains(&self.order[*i])).collect();
        let mut next: Vec<u32> = fields.iter().copied().collect();
        while let Some(f) = next.pop() {
            for s in [Source::Field(f), Source::Links(f, true), Source::Links(f, false)] {
                for (i, _) in self.readers.get(&s).into_iter().flatten() {
                    if found.insert(*i) {
                        next.push(self.order[*i]);
                    }
                }
            }
        }
        found
    }

    /// What a calculation gives, read from its tree, whatever is wrong with it (so a stored text
    /// is known to be a date). None: "" alone, which goes with anything.
    pub fn gives(&self, e: &Expr) -> Option<Gives> {
        Some(match e {
            Expr::Text(t) if t.is_empty() => return None,
            Expr::Text(_) | Expr::Own(Col::Name) | Expr::Do(Op::Words, _) => Gives::Text,
            Expr::Day(_) | Expr::Today | Expr::Own(Col::Next) | Expr::Do(Op::Plus, _) => Gives::Day,
            Expr::Own(Col::Field(f)) => self.fields.get(f).map_or(Gives::Number, |f| f.gives),
            Expr::Across(a) => match (a.how, &a.what) {
                (How::Earliest | How::Latest, _) => Gives::Day,
                (How::Join, _) => Gives::Text,
                (How::Smallest | How::Largest, Some(w)) => return self.gives(w),
                _ => Gives::Number,
            },
            Expr::Do(Op::If, of) => match (self.gives(&of[1]), self.gives(&of[2])) {
                (Some(Gives::Yes), Some(Gives::Number)) => Gives::Number,
                (a, b) => return a.or(b),
            },
            Expr::Do(Op::And | Op::Or | Op::Not | Op::Eq | Op::Lt | Op::Le | Op::Empty, _) => Gives::Yes,
            _ => Gives::Number,
        })
    }

    /// Filled in the plan's order, so what each reads is known before it.
    fn settle_types(&mut self) {
        for c in self.order.clone() {
            if let Some(g) = self.tree(c).map(|e| self.gives(e).unwrap_or(Gives::Text))
                && let Some(f) = self.fields.get_mut(&c)
            {
                f.gives = g;
            }
        }
    }
}

/// A detail's options, read only where there is something in them for its type.
fn options_of(typ: &str, options: &str) -> Json {
    if matches!(typ, "text" | "web" | "choice" | "link" | "back" | "calc") { serde_json::from_str(options).unwrap_or_default() } else { Json::Null }
}

/// A detail's type as the calculations see it.
pub fn what_of(typ: &str, options: &Json, ids: &mut Ids) -> (What, Gives) {
    let own = |of: Vec<(&str, &str)>| of.into_iter().map(|(id, n)| (id.to_string(), n.to_string())).collect();
    let mut named = |key: &str| options.get(key).and_then(Json::as_str).map(|id| ids.of(id));
    match typ {
        "number" => (What::Number, Gives::Number),
        "tick" => (What::Tick, Gives::Yes),
        "date" => (What::Date, Gives::Day),
        "text" | "web" => (What::Words(own(crate::kinds::choices_before(options))), Gives::Text),
        "choice" => (What::Choice(own(crate::kinds::choices(options))), Gives::Text),
        "link" => (What::Link { to: named("to") }, Gives::Text),
        "back" => (What::Back(named("of")), Gives::Text),
        "calc" => {
            let decimals = options.get("decimals").and_then(Json::as_f64);
            (What::Calc { tree: options.get("calc").and_then(|c| tree::read(c, ids).ok()), decimals }, Gives::Number)
        }
        _ => (What::Other, Gives::Text),
    }
}

fn walk(e: &Expr, via: Via, out: &mut Vec<(Source, Via)>) {
    match e {
        Expr::Num(_) | Expr::Text(_) | Expr::Day(_) => {}
        Expr::Today => out.push((Source::Today, Via::Own)),
        Expr::Own(Col::Field(f)) => out.push((Source::Field(*f), via)),
        Expr::Own(Col::Name) => out.push((Source::Name, via)),
        Expr::Own(_) => out.push((Source::Lines, via)),
        Expr::Do(_, of) => of.iter().for_each(|e| walk(e, via, out)),
        Expr::Across(a) => {
            let Across { link, side, what, only, .. } = &**a;
            let from = *side == Side::From;
            out.push((Source::Links(*link, from), Via::Own));
            out.push((Source::Row, Via::Link(*link, from)));
            for e in [what, only].into_iter().flatten() {
                walk(e, Via::Link(*link, from), out);
            }
        }
    }
}
