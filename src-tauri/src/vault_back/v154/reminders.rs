// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.5.4's own reminders.rs, the part db.rs uses: taken from git by take.mjs, never edited by hand.

use super::db::{self, Item};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

pub const MIN: i64 = 60_000;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Rhythm {
    pub start: i64,
    pub pre: Vec<i64>,
    pub every: i64,
    pub max: i64,
    pub checkin: i64,
    pub notyet: i64,
}

impl Rhythm {
    pub fn preset(name: &str) -> Rhythm {
        match name {
            "gentle" => Rhythm { start: 30, pre: vec![15], every: 10, max: 3, checkin: 45, notyet: 20 },
            "insistent" => Rhythm { start: 120, pre: vec![60, 30, 15, 10, 5], every: 3, max: 10, checkin: 20, notyet: 10 },
            _ => Rhythm { start: 60, pre: vec![30, 15, 5], every: 5, max: 6, checkin: 30, notyet: 15 },
        }
    }
    pub fn standard() -> Rhythm {
        Rhythm { start: 0, pre: vec![], every: 5, max: 6, checkin: 30, notyet: 15 }
    }
    fn sane(mut self) -> Rhythm {
        self.every = self.every.clamp(1, 24 * 60);
        self.max = self.max.clamp(1, 50);
        self.checkin = self.checkin.clamp(1, 24 * 60);
        self.notyet = self.notyet.clamp(1, 24 * 60);
        self.start = self.start.clamp(0, 7 * 24 * 60);
        self.pre.retain(|p| *p > 0 && *p <= 7 * 24 * 60);
        self
    }
}

pub fn rhythm_of(conn: &Connection, it: &Item) -> Rhythm {
    if it.alarm != "deadline" {
        return Rhythm::standard();
    }
    let default_preset = db::get_setting(conn, "deadline_preset").and_then(|v| v.as_str().map(String::from)).unwrap_or_else(|| "normal".into());
    let custom_default = || db::get_setting(conn, "deadline_custom").and_then(|v| serde_json::from_value::<Rhythm>(v).ok());
    let r = match &it.rhythm {
        Some(v) => match v.get("preset").and_then(|p| p.as_str()) {
            Some("custom") => serde_json::from_value::<Rhythm>(v.clone()).ok().or_else(custom_default),
            Some(p) => Some(Rhythm::preset(p)),
            None => None,
        },
        None => None,
    };
    let r = r.unwrap_or_else(|| if default_preset == "custom" { custom_default().unwrap_or_else(|| Rhythm::preset("normal")) } else { Rhythm::preset(&default_preset) });
    r.sane()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Ring {
    Early,
    Due,
    Check,
}

pub fn slots(it: &Item, r: &Rhythm) -> Vec<(i64, Ring)> {
    let Some(due) = it.due_at else { return vec![] };
    if it.done_at.is_some() || it.alarm == "off" || it.kind != "task" || it.ring_state == "passed" {
        return vec![];
    }
    if let Some(c) = it.check_at {
        return (0..3).map(|k| (c.saturating_add(k * r.notyet * MIN), Ring::Check)).collect();
    }
    if it.on_it_at.is_some() {
        return vec![];
    }
    let deadline = it.alarm == "deadline";
    let mut v = Vec::new();
    let after = it.snooze_until.unwrap_or(i64::MIN);
    if let Some(s) = it.snooze_until {
        v.push((s, if s < due { Ring::Early } else { Ring::Due }));
    }
    if deadline {
        let mut befores: Vec<i64> = std::iter::once(r.start).chain(r.pre.iter().copied()).filter(|m| *m > 0).collect();
        befores.sort_unstable();
        befores.dedup();
        for m in befores {
            let t = due.saturating_sub(m * MIN);
            if t > after {
                v.push((t, Ring::Early));
            }
        }
    }
    let base = if after > due { after } else { due };
    for k in 0..r.max {
        let t = base.saturating_add(k * r.every * MIN);
        if t > after || (k == 0 && after <= due) {
            v.push((t, Ring::Due));
        }
    }
    v.sort_by_key(|(t, _)| *t);
    v.dedup_by_key(|(t, _)| *t);
    v
}
