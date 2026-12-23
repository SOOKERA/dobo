// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Values, and what is done with them on one row. No SQLite here.

use super::plan::{Field, Gives, What};
use super::tree::Op;
use crate::clock::{Zone, days_between};
use crate::kinds::Cell;
use jiff::civil::Date;
use std::rc::Rc;

/// A result's words are cut here: names joined over thousands of rows, or calculations doubling
/// each other's words, would fill the memory.
pub const WORDS: usize = 1000;

/// Why there is no value.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Why {
    /// Divided by nothing: shown empty, with the reason; a sum over it goes on without it.
    Zero,
    /// Goes round, or reads one that does.
    Round,
    /// Words where a number is needed.
    Type,
    /// A detail that is no longer there.
    Gone,
    TooBig,
    /// A calculation this Dobo can't read.
    Unread,
}

const WHYS: [(Why, &str); 6] =
    [(Why::Zero, "zero"), (Why::Round, "round"), (Why::Type, "type"), (Why::Gone, "gone"), (Why::TooBig, "big"), (Why::Unread, "unread")];

/// As `results.err` keeps it.
pub fn word_of(why: Why) -> &'static str {
    WHYS.iter().find(|w| w.0 == why).unwrap().1
}

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Empty,
    /// (Yes and no: 1 and 0.)
    Num(f64),
    /// Days since 1 January 1970.
    Day(i32),
    Text(Rc<str>),
    /// A choice that holds several (two at least): only "=" sees each of them (`Notes::raw`),
    /// anywhere else they are their words.
    Names(Rc<[Rc<str>]>),
    Err(Why),
}

impl Value {
    /// Several choices as their words: "Web, Money".
    pub fn in_words(self) -> Value {
        match self {
            Value::Names(n) => Value::Text(n.join(", ").into()),
            v => v,
        }
    }
    pub fn cell(&self) -> Option<Cell> {
        Some(match self {
            Value::Empty => return None,
            Value::Num(n) => Cell::Num(*n),
            Value::Day(d) => Cell::Text(day_text(*d)),
            Value::Text(t) => Cell::Text(t.to_string()),
            Value::Names(n) => Cell::Text(n.join(", ")),
            Value::Err(w) => Cell::Err { err: word_of(*w).into() },
        })
    }
}

/// What was typed in a detail, read as its type is now. Words under a number stay in the file
/// ("about 300") and count as empty until a number replaces them; a choice is read by its name,
/// and so is one kept under words. (The same as kinds.rs `read_as`, which the page is given.)
pub fn typed(f: &Field, num: Option<f64>, text: Option<&str>) -> Value {
    let words = |t: String| if t.is_empty() { Value::Empty } else { Value::Text(t.into()) };
    match &f.what {
        What::Number => num.map_or(Value::Empty, Value::Num),
        What::Tick => Value::Num(num.is_some_and(|n| n != 0.0) as u8 as f64),
        What::Date => text.and_then(day_of).map_or(Value::Empty, Value::Day),
        What::Words(was) => words(crate::kinds::words_held(&pairs(was), num, text).unwrap_or_default()),
        What::Choice(of) => {
            let of = pairs(of);
            let names: Vec<&str> = crate::kinds::each_name(&of, text.unwrap_or("")).into_iter().filter(|n| !n.is_empty()).collect();
            if names.len() > 1 { Value::Names(names.into_iter().map(Rc::from).collect()) } else { words(names.concat()) }
        }
        What::Link { .. } | What::Back(_) | What::Calc { .. } | What::Other => Value::Empty,
    }
}

fn pairs(of: &[(String, String)]) -> Vec<(&str, &str)> {
    of.iter().map(|(id, name)| (id.as_str(), name.as_str())).collect()
}

/// A stored result. Read as what it is, whatever the calculation gives by now: an old 5 under one
/// that gives words today, or words under one that gives a date, must be seen, to be taken away.
/// (Never `Empty`, which is no row at all: no words, for one that says nothing.)
pub fn stored(gives: Gives, num: Option<f64>, text: Option<&str>, err: Option<&str>) -> Value {
    if let Some(e) = err {
        return WHYS.iter().find(|w| w.1 == e).map_or(Value::Text("".into()), |w| Value::Err(w.0));
    }
    let day = text.filter(|_| gives == Gives::Day).and_then(day_of).map(Value::Day);
    num.map(Value::Num).or(day).unwrap_or_else(|| Value::Text(text.unwrap_or("").into()))
}

/// How many figures a number is kept to: the most it holds for certain. 0.1 + 0.2 is 0.3, and
/// 123,456,789.12 keeps its cents.
const FIGURES: i32 = 15;

/// `n` (finite) to so many decimals (below zero: tens, hundreds…), half away from zero, read as it
/// is written: 1.005 to 2 is 1.01, though a computer holds it a hair under. (The preview's is the
/// same to the last figure.)
fn at(n: f64, places: i32) -> f64 {
    let s = format!("{:e}", n.abs());
    let (figures, exp) = s.split_once('e').unwrap_or((&s, "0"));
    let figures: String = figures.chars().filter(|c| *c != '.').collect();
    let keep = exp.parse::<i32>().unwrap_or(0) + 1 + places;
    if keep >= figures.len() as i32 {
        return n + 0.0; // (-0 is 0)
    }
    let Ok(keep) = usize::try_from(keep) else { return 0.0 };
    let up = figures.as_bytes()[keep] >= b'5';
    let kept = figures[..keep].parse::<u64>().unwrap_or(0) + up as u64;
    format!("{kept}e{}", -places).parse::<f64>().unwrap_or(0.0).copysign(n) + 0.0
}

/// Its figures as they are written, and the place of the first (0: the units).
fn written(n: f64) -> (usize, i32) {
    let s = format!("{:e}", n.abs());
    let (figures, exp) = s.split_once('e').unwrap_or((&s, "0"));
    (figures.chars().filter(|c| *c != '.').count(), exp.parse().unwrap_or(0))
}

/// What comes out of × and ÷, as a computer holds it: a third, three times, is one.
fn made(n: f64) -> Value {
    if n.is_finite() { Value::Num(n) } else { Value::Err(Why::TooBig) }
}

/// What comes out of + and − of numbers that make `gross`, their signs aside. Nearly all of 1920.1
/// taken off leaves 0.1 and a computer's dust: the dust goes, where what is left is a short number
/// to the places such amounts have (or nothing at all). A third left stays a third.
fn left(n: f64, gross: f64) -> Value {
    if !n.is_finite() || !gross.is_finite() || n.fract() == 0.0 {
        return made(n);
    }
    let places = FIGURES - 1 - written(gross).1;
    let room = written(n).1 + 1 + places;
    let short = at(n, places);
    Value::Num(if short == 0.0 || room <= 3 || written(short).0 as i32 <= room - 2 { short } else { n })
}

/// A number as it is shown and kept: so it is too wherever it is compared, put among words or
/// added to a date, so that these go by what the person sees.
pub fn tidy(n: f64) -> Value {
    if !n.is_finite() {
        return Value::Err(Why::TooBig);
    }
    Value::Num(if n.fract() == 0.0 && n.abs() < 1e15 { n + 0.0 } else { at(n, FIGURES - 1 - written(n).1) })
}

/// To so many decimals, half away from zero, as on an invoice.
pub fn rounded(n: f64, places: f64) -> Value {
    match tidy(n) {
        Value::Num(n) => Value::Num(at(n, places.clamp(0.0, 10.0) as i32)),
        e => e,
    }
}

/// Numbers added up, what each adding rounds off kept apart (Neumaier): ten thousand times 0.1 is
/// 1000.
#[derive(Default)]
pub struct Total {
    sum: f64,
    off: f64,
    /// All of them, their signs aside: what each is off by in a computer adds up as they do.
    gross: f64,
}

impl Total {
    pub fn add(&mut self, n: f64) {
        let sum = self.sum + n;
        self.off += if self.sum.abs() >= n.abs() { (self.sum - sum) + n } else { (n - sum) + self.sum };
        self.sum = sum;
        self.gross += n.abs();
    }
    pub fn value(&self) -> Value {
        left(self.sum + self.off, self.gross)
    }
}

pub fn cut(t: Rc<str>) -> Rc<str> {
    match t.char_indices().nth(WORDS) {
        Some((at, _)) => format!("{}…", &t[..at]).into(),
        None => t,
    }
}

pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Num(n) => *n != 0.0,
        Value::Day(_) => true,
        Value::Text(t) => !t.is_empty(),
        Value::Names(_) => true,
        Value::Empty | Value::Err(_) => false,
    }
}

/// The same words, whatever their capitals ("late" is the choice "Late").
pub fn same_words(a: &str, b: &str) -> bool {
    a == b || a.to_lowercase() == b.to_lowercase()
}

fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Text(a), Value::Text(b)) => same_words(a, b),
        // (A choice, or words, called "2026-12-21".)
        (Value::Text(t), Value::Day(d)) | (Value::Day(d), Value::Text(t)) => day_of(t) == Some(*d),
        _ => a == b,
    }
}

/// "=", where a side may be a choice that holds several: one of them is enough, as in a list's
/// filter (src/lib/listFilter.ts `holds`); the words of them all are it too.
fn same_any(a: &Value, b: &Value) -> bool {
    let each = |v: &Value| match v {
        Value::Names(n) => n.iter().map(|n| Value::Text(n.clone())).collect(),
        v => vec![v.clone()],
    };
    let (some, any) = (each(a), each(b));
    if some.len() + any.len() == 2 {
        return same(a, b);
    }
    same(&a.clone().in_words(), &b.clone().in_words()) || some.iter().any(|x| any.iter().any(|y| same(x, y)))
}

/// None: not two of the same sort.
pub fn before(a: &Value, b: &Value) -> Option<bool> {
    match (a, b) {
        (Value::Num(a), Value::Num(b)) => Some(a < b),
        (Value::Day(a), Value::Day(b)) => Some(a < b),
        (Value::Text(a), Value::Text(b)) => Some(a.to_lowercase() < b.to_lowercase()),
        _ => None,
    }
}

/// A value among words, as people write it in the language shown: "1.5" or "1,5", "8 Jan 2027"
/// or "8 janv. 2027". (The language changed: keeper.rs works everything out again.)
pub fn shown(v: &Value) -> String {
    match v {
        Value::Num(n) if crate::i18n::is_fr() => n.to_string().replace('.', ","),
        Value::Num(n) => n.to_string(),
        Value::Day(d) => {
            let d = date(*d);
            let day = if crate::i18n::is_fr() && d.day() == 1 { "1er".into() } else { d.day().to_string() };
            format!("{day} {} {}", crate::i18n::month_short(d.month() as u32), d.year())
        }
        Value::Text(t) => t.to_string(),
        Value::Names(n) => n.join(", "),
        Value::Empty | Value::Err(_) => String::new(),
    }
}

/// Everything but `if`, which reads only the side it takes (work.rs).
pub fn combine(op: Op, of: &[Value]) -> Value {
    use Value::{Day, Empty, Err as Bad, Num, Text};
    let yes = |b: bool| Num(b as u8 as f64);
    if op == Op::Empty && of[0] == Bad(Why::Zero) {
        return yes(true);
    }
    if let Some(e) = of.iter().find(|v| matches!(v, Bad(_))) {
        return e.clone();
    }
    // (Added and multiplied as they are, read as they are seen.)
    let seen: Vec<Value>;
    let of = if matches!(op, Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Round) {
        of
    } else {
        seen = of.iter().map(|v| if let Num(n) = v { tidy(*n) } else { v.clone() }).collect();
        &seen
    };
    match op {
        Op::Empty => yes(of[0] == Empty),
        Op::And => yes(of.iter().all(truthy)),
        Op::Or => yes(of.iter().any(truthy)),
        Op::Not => yes(!truthy(&of[0])),
        Op::Eq => yes(same_any(&of[0], &of[1])),
        Op::Lt | Op::Le if of.contains(&Empty) => yes(false),
        Op::Lt => before(&of[0], &of[1]).map_or(Bad(Why::Type), yes),
        Op::Le => before(&of[1], &of[0]).map_or(Bad(Why::Type), |b| yes(!b)),
        Op::Words => Text(of.iter().map(shown).collect::<String>().into()),
        Op::Days => match (&of[0], &of[1]) {
            (Day(a), Day(b)) => Num((*b as i64 - *a as i64) as f64),
            (Empty, Empty | Day(_)) | (Day(_), Empty) => Empty,
            _ => Bad(Why::Type),
        },
        Op::Plus => match (&of[0], &of[1]) {
            (Day(a), Num(n)) if n.abs() < 4e6 && DAYS.contains(&(*a + *n as i32)) => Day(*a + *n as i32),
            (Day(_), Num(_)) => Bad(Why::TooBig),
            (Empty, Empty | Num(_)) | (Day(_), Empty) => Empty,
            _ => Bad(Why::Type),
        },
        Op::Week | Op::Month => match &of[0] {
            Day(d) if op == Op::Month => Num(date(*d).month() as f64),
            Day(d) => Num(date(*d).iso_week_date().week() as f64),
            Empty => Empty,
            _ => Bad(Why::Type),
        },
        _ => arithmetic(op, of),
    }
}

/// + and − take an empty cell for nothing to add; × ÷ and round give nothing without both.
fn arithmetic(op: Op, of: &[Value]) -> Value {
    let mut n: Vec<Option<f64>> = Vec::with_capacity(of.len());
    for v in of {
        n.push(match v {
            Value::Num(n) => Some(*n),
            Value::Empty => None,
            _ => return Value::Err(Why::Type),
        });
    }
    if n.iter().all(Option::is_none) || (!matches!(op, Op::Add | Op::Sub) && n.contains(&None)) {
        return Value::Empty;
    }
    let n: Vec<f64> = n.into_iter().map(|n| n.unwrap_or(0.0)).collect();
    match op {
        Op::Add => total(&n),
        Op::Sub => total(&[n[0], -n[1]]),
        Op::Mul => made(n.iter().product()),
        Op::Div if n[1] == 0.0 => Value::Err(Why::Zero),
        Op::Div => made(n[0] / n[1]),
        _ => rounded(n[0], n[1]),
    }
}

fn total(of: &[f64]) -> Value {
    let mut t = Total::default();
    of.iter().for_each(|n| t.add(*n));
    t.value()
}

// ---- Dates: whole days, so a change of hour never counts ----

/// The years 1 to 9999.
const DAYS: std::ops::RangeInclusive<i32> = -719_162..=2_932_896;
const FIRST: Date = jiff::civil::date(1970, 1, 1);

fn date(day: i32) -> Date {
    // (Always among `DAYS`: nothing makes another.)
    FIRST.checked_add(jiff::Span::new().days(day)).unwrap_or(FIRST)
}

fn day(d: Date) -> Option<i32> {
    i32::try_from(days_between(FIRST, d)).ok().filter(|d| DAYS.contains(d))
}

pub fn day_text(day: i32) -> String {
    let d = date(day);
    format!("{:04}-{:02}-{:02}", d.year(), d.month(), d.day())
}

/// The day "2026-12-21" is; None for anything else.
pub fn day_of(text: &str) -> Option<i32> {
    let b = text.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let n = |r: std::ops::Range<usize>| b[r].iter().try_fold(0i16, |n, c| c.is_ascii_digit().then(|| n * 10 + (c - b'0') as i16));
    day(Date::new(n(0..4)?, n(5..7)? as i8, n(8..10)? as i8).ok()?)
}

/// The day `ms` falls on, on `zone`'s clock.
pub fn day_at(zone: &impl Zone, ms: i64) -> Option<i32> {
    day(zone.civil(ms)?.date())
}
