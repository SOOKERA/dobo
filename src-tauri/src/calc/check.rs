// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Whether a calculation can be, before it is kept: each part gives what is asked of it, and all
//! it names is there. (Loops: plan.rs `way_round`.) Refused here, it is said while it's made;
//! from a file, work.rs says it on the row.

use super::plan::{Gives, Plan};
use super::tree::{Across, Col, Expr, How, Op};
use super::{Refused, say};

/// What a calculation on a `kind` gives (None: "" alone, which goes with anything). `kind` None: a
/// row that may be of any kind, at the other end of a link to anything.
pub fn check(plan: &Plan, kind: Option<u32>, e: &Expr) -> Result<Option<Gives>, Refused> {
    let given = |x: &Expr| check(plan, kind, x);
    // `x` must give `want` ("" alone: nothing there, which any of them may be).
    let must = |x: &Expr, want: Gives| match given(x)? {
        Some(g) if g.sort() != want.sort() => Err(wrong(plan, kind, want, x)),
        _ => Ok(()),
    };
    match e {
        Expr::Own(Col::Field(f)) => match plan.live(*f) {
            Some(d) if Some(d.kind) != kind => return Err(Refused::gone(&d.name)),
            Some(d) if d.links() => return Err(wrong(plan, kind, Gives::Text, e)),
            Some(_) => {}
            None => return Err(Refused::gone(plan.fields.get(f).map_or("", |d| &d.name))),
        },
        Expr::Num(_) | Expr::Text(_) | Expr::Day(_) | Expr::Today | Expr::Own(_) => {}
        Expr::Across(a) => across(plan, kind, a)?,
        Expr::Do(op, of) => match op {
            Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Round => of.iter().try_for_each(|x| must(x, Gives::Number))?,
            Op::Days | Op::Week | Op::Month => of.iter().try_for_each(|x| must(x, Gives::Day))?,
            Op::Plus => {
                must(&of[0], Gives::Day)?;
                must(&of[1], Gives::Number)?;
            }
            Op::And | Op::Or | Op::Not | Op::Words | Op::Empty => of.iter().try_for_each(|x| given(x).map(|_| ()))?,
            // The second of the two is of the first's sort.
            Op::Eq | Op::Lt | Op::Le | Op::If => {
                let (a, b) = if *op == Op::If { (&of[1], &of[2]) } else { (&of[0], &of[1]) };
                if *op == Op::If {
                    given(&of[0])?;
                }
                match given(a)? {
                    // (A choice, or words, compared with what it is called: a date, here.)
                    Some(Gives::Text) if *op == Op::Eq && matches!(b, Expr::Day(_)) => {}
                    Some(Gives::Day) if *op == Op::Eq && matches!(a, Expr::Day(_)) && given(b)? == Some(Gives::Text) => {}
                    Some(g) => must(b, g)?,
                    None => given(b).map(|_| ())?,
                }
            }
        },
    }
    Ok(plan.gives(e))
}

fn across(plan: &Plan, kind: Option<u32>, a: &Across) -> Result<(), Refused> {
    let named = plan.fields.get(&a.link).map_or("", |f| &f.name);
    let Some((mine, theirs)) = plan.ends(a.link, a.side) else { return Err(Refused::gone(named)) };
    if mine != kind {
        return Err(Refused::gone(named));
    }
    if let Some(only) = &a.only {
        check(plan, theirs, only)?;
    }
    let Some(what) = &a.what else { return Ok(()) };
    let got = check(plan, theirs, what)?.unwrap_or(Gives::Text).sort();
    let want = match a.how {
        How::Count | How::Share => return Ok(()),
        How::Sum | How::Average => Gives::Number,
        How::Smallest | How::Largest if got == "date" => return Ok(()),
        How::Smallest | How::Largest => Gives::Number,
        How::Earliest | How::Latest => Gives::Day,
        How::Join => Gives::Text,
    };
    if got == want.sort() { Ok(()) } else { Err(wrong(plan, theirs, want, what)) }
}

/// The sort asked for, and the part that isn't of it.
fn wrong(plan: &Plan, kind: Option<u32>, want: Gives, e: &Expr) -> Refused {
    Refused { why: "type", names: vec![want.sort().into(), say::print(plan, kind, e, crate::i18n::is_fr())] }
}
