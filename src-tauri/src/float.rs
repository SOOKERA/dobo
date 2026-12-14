// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Float on top (the Wall's phase 2, W8): one picture or one zone of a Wall in a small window of
//! its own over the other apps, to keep a reference beside a drawing or a 3D app. The window is
//! borderless, transparent, always on top and never takes the keyboard (made hidden, shown
//! inactive once its page is there, not focusable, and a click on it answered "don't activate":
//! the keyboard stays with the app in front). Its page (float.html) shows the item live: the
//! board sends what it shows each time it changes (`wall_float_feed`), kept here so a page that
//! loads later gets it at once, each one numbered so the page keeps the newest.
//!
//! Its page moves and sizes it (`wall_float_drag`: the cursor read here, the window placed with
//! Win32, never the system's move loop, which a window that can't be activated doesn't follow
//! live), keeping the item's shape: the window is the item and its margin, never a transparent
//! band that catches clicks over the app under it (`wall_float_fit` wraps it again when the item's
//! shape changes: cropped, turned).
//!
//! Each float can be made see-through (its page's slider) and let clicks through to the app under
//! it (`set_through`). A window that lets clicks through can't be clicked any more, so
//! click-through is always undone by Ctrl+Alt+T (registered while a float lets clicks through,
//! freed when none does) and from the tray's "Floating pictures" menu, which is there while a float
//! is open, whether the keys could be taken or not.
//!
//! Each item's place, size and see-through are kept in the setting `wall_floats` (this PC's own,
//! never shared): its next float opens there. Click-through is never kept (a float always opens
//! clickable), and floats don't open again at the next start. Closing a float puts nothing back:
//! the item never left its wall.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::str::FromStr;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

type R<T> = Result<T, String>;

/// A float's window label: this, then its row's id.
pub const PREFIX: &str = "wallfloat-";
/// The keys that turn click-through off, every float's.
pub const RELEASE_KEYS: &str = "Ctrl+Alt+T";
/// The setting that keeps each item's float: `{ [row id]: { x, y, w, h, opacity, at, scale } }`.
pub const SETTING: &str = "wall_floats";
/// The most items kept (the oldest let go first).
pub const KEPT_MAX: usize = 200;
/// See-through from 10 % (never quite gone) to 100 %.
pub const OPACITY_MIN: f64 = 0.1;
/// Round the item inside its window (logical px): room for its shadow, and its edges' resize
/// band (float.html draws the same margin).
pub const MARGIN: f64 = 10.0;
/// The item's long side in a new float (logical px): at least, at most (a share of the screen),
/// and when its place on the Wall isn't known.
const LONG_MIN: f64 = 160.0;
const LONG_SHARE: f64 = 0.6;
const LONG_NEW: f64 = 360.0;
/// The smallest window (logical px; its controls still fit). An item too thin to fill it whole
/// is drawn in its middle (the only time a float has a band round its item).
const MIN_W: f64 = 160.0;
const MIN_H: f64 = 120.0;
/// A kept window's sides (physical px) and corner (each way) read as sound.
const SIDE_MIN: i64 = 64;
const SIDE_MAX: i64 = 30_000;
const SPOT_MAX: i64 = 1_000_000;
/// A page that hasn't said hello by then never will: its float is closed (its window never
/// showed), so the board doesn't say "Stop floating" for nothing on screen.
const HELLO_MS: u64 = 10_000;
/// How long a float floated again waits for its last window to be gone (ms).
const CLOSING_WAIT_MS: u64 = 1_500;

/// A row id fit for a window label: a wall row's ULID (26 letters and digits); nothing else ever
/// names a float's window.
pub fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric())
}

pub fn label_of(id: &str) -> String {
    format!("{PREFIX}{id}")
}

/// The row id of a float's window label (None: not a float's).
pub fn id_of(label: &str) -> Option<&str> {
    label.strip_prefix(PREFIX).filter(|id| valid_id(id))
}

/// Said when a float can't open (Tauri's own errors are English and say nothing useful).
fn could_not_open() -> String {
    tr!("This window couldn’t open.", "Cette fenêtre n’a pas pu s’ouvrir.")
}

// ---- What is kept per item (`wall_floats`) ----

/// An item's float as kept: its window (physical px, outer) and its see-through.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Kept {
    pub x: i64,
    pub y: i64,
    pub w: i64,
    pub h: i64,
    pub opacity: f64,
    /// When it was last kept (ms): the oldest go first past `KEPT_MAX`.
    pub at: i64,
    /// Its screen's scale then (0: not known, kept before it was): a float opened again after
    /// Windows' display scale changed keeps its size as seen, not in pixels.
    #[serde(default)]
    pub scale: f64,
}

/// A see-through read safely: 10 % to 100 % (anything else, or nothing: 100 %).
pub fn opacity_of(v: Option<&Value>) -> f64 {
    match v.and_then(Value::as_f64) {
        Some(o) if o.is_finite() => o.clamp(OPACITY_MIN, 1.0),
        _ => 1.0,
    }
}

/// One item's entry read safely: its window whole and sound (else None: the float opens over the
/// item on the Wall), its see-through as `opacity_of`, its scale if sound (else 0: not known).
pub fn kept_from(v: &Value) -> Option<Kept> {
    let int = |k: &str, lo: i64, hi: i64| -> Option<i64> {
        let f = v.get(k)?.as_f64()?;
        (f.is_finite() && f >= lo as f64 && f <= hi as f64).then_some(f.round() as i64)
    };
    Some(Kept {
        x: int("x", -SPOT_MAX, SPOT_MAX)?,
        y: int("y", -SPOT_MAX, SPOT_MAX)?,
        w: int("w", SIDE_MIN, SIDE_MAX)?,
        h: int("h", SIDE_MIN, SIDE_MAX)?,
        opacity: opacity_of(v.get("opacity")),
        at: v.get("at").and_then(Value::as_i64).unwrap_or(0),
        scale: v.get("scale").and_then(Value::as_f64).filter(|s| s.is_finite() && (0.5..=8.0).contains(s)).unwrap_or(0.0),
    })
}

/// A kept window at the scale its screen has now: its size as it was seen, about its middle.
pub fn rescaled(k: &Kept, now: f64) -> [i64; 4] {
    if k.scale > 0.0 && now.is_finite() && now > 0.0 && (now - k.scale).abs() > 0.001 {
        let r = now / k.scale;
        let (w, h) = ((k.w as f64 * r).round() as i64, (k.h as f64 * r).round() as i64);
        let (w, h) = (w.clamp(SIDE_MIN, SIDE_MAX), h.clamp(SIDE_MIN, SIDE_MAX));
        return [k.x + (k.w - w) / 2, k.y + (k.h - h) / 2, w, h];
    }
    [k.x, k.y, k.w, k.h]
}

/// The see-through kept for an item alone (its window not sound, or never kept: 100 %).
pub fn kept_opacity(all: Option<&Value>, id: &str) -> f64 {
    opacity_of(all.and_then(|a| a.get(id)).and_then(|e| e.get("opacity")))
}

/// The setting with `id`'s entry written: entries that can't be read go, then the oldest past
/// `KEPT_MAX`. (A setting that isn't an object starts again empty.)
pub fn with_kept(all: Option<Value>, id: &str, k: Kept) -> Value {
    let mut map: Vec<(String, Kept)> = match all {
        Some(Value::Object(m)) => m.iter().filter(|(key, _)| valid_id(key) && key.as_str() != id).filter_map(|(key, v)| Some((key.clone(), kept_from(v)?))).collect(),
        _ => Vec::new(),
    };
    map.push((id.to_string(), k));
    if map.len() > KEPT_MAX {
        map.sort_by(|a, b| b.1.at.cmp(&a.1.at).then_with(|| a.0.cmp(&b.0)));
        map.truncate(KEPT_MAX);
    }
    Value::Object(map.into_iter().map(|(key, k)| (key, serde_json::to_value(k).unwrap_or(Value::Null))).collect())
}

/// The setting kept for the rows still live only (`live`), its unreadable entries gone; None when
/// nothing changes.
pub fn pruned(all: &Value, live: &HashSet<String>) -> Option<Value> {
    let Value::Object(m) = all else { return Some(Value::Object(Default::default())) };
    let keep: serde_json::Map<String, Value> = m.iter().filter(|(k, v)| live.contains(k.as_str()) && kept_from(v).is_some()).map(|(k, v)| (k.clone(), v.clone())).collect();
    (keep.len() != m.len()).then_some(Value::Object(keep))
}

/// At start (Undo is gone by then): the entries of items no longer live on a wall go.
pub fn prune_at_start(conn: &rusqlite::Connection) {
    let Some(all) = crate::db::get_setting(conn, SETTING) else { return };
    let live: Result<HashSet<String>, _> = conn
        .prepare("SELECT id FROM wall_items WHERE deleted_at IS NULL AND kind IN ('picture', 'zone')")
        .and_then(|mut q| q.query_map([], |r| r.get::<_, String>(0))?.collect());
    // (The walls couldn't be read: nothing is let go.)
    let Ok(live) = live else { return };
    if let Some(next) = pruned(&all, &live) {
        let _ = crate::db::set_setting(conn, SETTING, &next);
    }
}

// ---- The floats open now ----

/// Ctrl+Alt+T: not wanted (no float lets clicks through), held by Dobo, or taken (another app has
/// it, or one of Dobo's own shortcuts is set to it): then only the tray undoes click-through.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum KeyState {
    #[default]
    Off,
    Held,
    Taken,
}

/// What the keys need now that the floats changed.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum KeyStep {
    Take,
    Free,
    Stay,
}

/// An edge or a corner of a float's window, as its page names it (floatLogic.ts `Edge`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Edge {
    North,
    South,
    East,
    West,
    NorthEast,
    NorthWest,
    SouthEast,
    SouthWest,
}

impl Edge {
    pub fn parse(s: &str) -> Option<Edge> {
        Some(match s {
            "North" => Edge::North,
            "South" => Edge::South,
            "East" => Edge::East,
            "West" => Edge::West,
            "NorthEast" => Edge::NorthEast,
            "NorthWest" => Edge::NorthWest,
            "SouthEast" => Edge::SouthEast,
            "SouthWest" => Edge::SouthWest,
            _ => return None,
        })
    }
    /// The sides it moves: west, east, north, south.
    fn sides(self) -> (bool, bool, bool, bool) {
        use Edge::*;
        (matches!(self, West | NorthWest | SouthWest), matches!(self, East | NorthEast | SouthEast), matches!(self, North | NorthEast | NorthWest), matches!(self, South | SouthEast | SouthWest))
    }
}

/// A move or a resize from the float's page, as it started: the cursor and the window then
/// (physical px), the item's shape (width / height; None: sized freely), the margin and the
/// smallest window and item at the window's scale.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Drag {
    /// None: moved.
    pub edge: Option<Edge>,
    pub from: (i64, i64),
    pub rect: [i64; 4],
    pub aspect: Option<f64>,
    pub margin: i64,
    pub min: (i64, i64),
    pub long_min: i64,
    /// The window's scale as it started (or since it last changed screens on the way).
    pub scale: f64,
}

impl Drag {
    /// The window for the cursor now.
    pub fn to(&self, cursor: (i64, i64)) -> [i64; 4] {
        let (dx, dy) = (cursor.0 - self.from.0, cursor.1 - self.from.1);
        match self.edge {
            None => [self.rect[0] + dx, self.rect[1] + dy, self.rect[2], self.rect[3]],
            Some(e) => sized(self.rect, e, dx, dy, self.aspect, self.margin, self.min, self.long_min),
        }
    }

    /// A move carried onto a screen of another scale (`scale`), where Windows gave the window its
    /// new size (`size`, physical px): the drag taken up again from there, the point the mouse
    /// holds kept at the same place inside the window (as Windows' own move loop does), so the
    /// window stays under the cursor. None: nothing to change (no new scale, or a resize).
    pub fn rescaled(&self, scale: f64, size: (i64, i64)) -> Option<Drag> {
        let sound = scale.is_finite() && scale > 0.0 && size.0 > 0 && size.1 > 0;
        if self.edge.is_some() || !sound || (scale - self.scale).abs() < 0.001 {
            return None;
        }
        let [x, y, w, h] = self.rect;
        // (Where the mouse held the window, as a share of its sides.)
        let rx = if w > 0 { (self.from.0 - x) as f64 / w as f64 } else { 0.5 };
        let ry = if h > 0 { (self.from.1 - y) as f64 / h as f64 } else { 0.5 };
        let at = |from: i64, r: f64, side: i64| from - (r.clamp(0.0, 1.0) * side as f64).round() as i64;
        let (margin, min, long_min) = sizes_at(scale);
        Some(Drag { rect: [at(self.from.0, rx, size.0), at(self.from.1, ry, size.1), size.0, size.1], margin, min, long_min, scale, ..*self })
    }
}

/// The window an item of `iw` × `ih` takes (physical px): the item and its margin, never under
/// the smallest window (the item then in its middle).
fn around(iw: f64, ih: f64, margin: i64, min: (i64, i64)) -> (i64, i64) {
    (((iw.round() as i64) + 2 * margin).max(min.0).min(SIDE_MAX), ((ih.round() as i64) + 2 * margin).max(min.1).min(SIDE_MAX))
}

/// A window sized from its edge `edge` by the cursor's move (`dx`, `dy`, physical px), the
/// opposite side held (a corner: the opposite corner; a side: the opposite side, the other way
/// about its middle). With the item's shape (`aspect`), the item keeps it (PureRef's way: no band
/// round it that would catch clicks): a side sets its length, a corner the bigger of the two; its
/// long side never under `long_min`. The move is the item's, from the item as drawn now (never
/// the window's sides: a window held at its least, or kept for an older shape, is wider or taller
/// than its item, and sizing from it would make the item jump as the edge is pressed).
#[allow(clippy::too_many_arguments)]
pub fn sized(r: [i64; 4], edge: Edge, dx: i64, dy: i64, aspect: Option<f64>, margin: i64, min: (i64, i64), long_min: i64) -> [i64; 4] {
    let [x, y, w, h] = r;
    let (west, east, north, south) = edge.sides();
    let (nw, nh) = match aspect.filter(|a| a.is_finite() && *a > 0.0) {
        None => {
            let want_w = if east { w + dx } else if west { w - dx } else { w };
            let want_h = if south { h + dy } else if north { h - dy } else { h };
            (want_w.clamp(min.0, SIDE_MAX), want_h.clamp(min.1, SIDE_MAX))
        }
        Some(a) => {
            let m2 = 2 * margin;
            // (The item as the page draws it: whole inside the window's room, its shape kept.)
            let ih0 = ((w - m2) as f64 / a).min((h - m2) as f64).max(1.0);
            let iw0 = ih0 * a;
            let (dx, dy) = (dx as f64, dy as f64);
            let want_iw = if east { iw0 + dx } else if west { iw0 - dx } else { iw0 };
            let want_ih = if south { ih0 + dy } else if north { ih0 - dy } else { ih0 };
            let by_w = want_iw / a;
            let by_h = want_ih;
            let ih = match (west || east, north || south) {
                (true, false) => by_w,
                (false, true) => by_h,
                _ => by_w.max(by_h),
            };
            // (Its long side at least `long_min`.)
            let ih = ih.max(long_min as f64 / a.max(1.0));
            around(ih * a, ih, margin, min)
        }
    };
    let nx = if west { x + w - nw } else if east { x } else { x + (w - nw) / 2 };
    let ny = if north { y + h - nh } else if south { y } else { y + (h - nh) / 2 };
    [nx, ny, nw, nh]
}

/// The window wrapped round its item again (`item`: the item as drawn now, physical px), about
/// its middle: no bigger than the screen's work area (its shape kept), its long side at least
/// `long_min`, then moved in whole.
pub fn refit(rect: [i64; 4], item: (f64, f64), margin: i64, area: (i64, i64, i64, i64), min: (i64, i64), long_min: i64) -> [i64; 4] {
    let (mut iw, mut ih) = item;
    if !(iw.is_finite() && ih.is_finite() && iw > 0.0 && ih > 0.0) {
        return rect;
    }
    let grow = (long_min as f64 / iw.max(ih)).max(1.0);
    (iw, ih) = (iw * grow, ih * grow);
    if area.2 > 0 && area.3 > 0 {
        let k = ((area.2 - 2 * margin).max(1) as f64 / iw).min((area.3 - 2 * margin).max(1) as f64 / ih).min(1.0);
        (iw, ih) = (iw * k, ih * k);
    }
    let (w, h) = around(iw, ih, margin, min);
    let (cx, cy) = (rect[0] + rect[2] / 2, rect[1] + rect[3] / 2);
    fit([cx - w / 2, cy - h / 2, w, h], area, min)
}

#[derive(Clone, Debug, Default)]
pub struct Float {
    /// "picture" or "zone".
    pub kind: String,
    /// Clicks go through it.
    pub through: bool,
    /// Its see-through (10 % to 100 %).
    pub opacity: f64,
    /// Its page has said hello: the window shows.
    pub shown: bool,
    /// What it shows, as the board sent it last (numbered: `seq`).
    pub feed: Option<Value>,
    /// Which opening this is: a float closed and floated again is another one (a late timer for
    /// the old one leaves it alone).
    pub opening: u64,
    /// The feeds sent to it so far: each one carries its number, and the page keeps the newest
    /// (its hello's or an event's, whichever came first).
    pub seq: u64,
    /// A move or a resize from its page, under way.
    pub drag: Option<Drag>,
}

#[derive(Debug, Default)]
pub struct FloatSet {
    open: BTreeMap<String, Float>,
    pub key: KeyState,
    /// The floats closed whose window is still going (its fade, then destroyed): floated again
    /// meanwhile, the new one waits (`open`), and the old window's Destroyed leaves it alone.
    closing: HashSet<String>,
    openings: u64,
}

impl FloatSet {
    /// A float opened for `id`: its opening's number (None: it was open already).
    pub fn open(&mut self, id: &str, kind: &str, opacity: f64) -> Option<u64> {
        if self.open.contains_key(id) {
            return None;
        }
        self.openings += 1;
        self.open.insert(id.to_string(), Float { kind: kind.to_string(), opacity, opening: self.openings, ..Default::default() });
        Some(self.openings)
    }
    /// Its float closed (false: there was none).
    pub fn close(&mut self, id: &str) -> bool {
        self.open.remove(id).is_some()
    }
    pub fn get(&self, id: &str) -> Option<&Float> {
        self.open.get(id)
    }
    pub fn get_mut(&mut self, id: &str) -> Option<&mut Float> {
        self.open.get_mut(id)
    }
    pub fn ids(&self) -> Vec<String> {
        self.open.keys().cloned().collect()
    }
    pub fn is_empty(&self) -> bool {
        self.open.is_empty()
    }
    /// Its window is going (closed, not destroyed yet).
    pub fn closing(&mut self, id: &str) {
        self.closing.insert(id.to_string());
    }
    pub fn is_closing(&self, id: &str) -> bool {
        self.closing.contains(id)
    }
    /// Whether this opening of `id`'s float still stands (not closed meanwhile, nor closed and
    /// floated again: that's another opening).
    pub fn stands(&self, id: &str, opening: u64) -> bool {
        self.open.get(id).is_some_and(|f| f.opening == opening)
    }
    /// Its window made (or its old one gone): whether the opening still stands. If not (closed
    /// while its window was being made: "Stop floating", the tray's "Close them all"), the window
    /// just made is marked going, so it is destroyed by `open`, its Destroyed closes nothing, and
    /// the item floated again waits for it to be gone.
    pub fn made(&mut self, id: &str, opening: u64) -> bool {
        if self.stands(id, opening) {
            return true;
        }
        self.closing(id);
        false
    }
    /// An opening that failed: its float gone, if it is still that opening's.
    pub fn failed(&mut self, id: &str, opening: u64) {
        if self.stands(id, opening) {
            self.close(id);
        }
    }
    /// A float's window destroyed: whether its float closed with it (false: it was closed
    /// already, its window going, or there was none). A window closed by `close` leaves the set
    /// alone, so a float floated again meanwhile isn't closed by its old window's going.
    pub fn destroyed(&mut self, id: &str) -> bool {
        if self.closing.remove(id) {
            return false;
        }
        self.close(id)
    }
    /// What the board sent, numbered and kept whole for its hello; what its page gets (None: no
    /// such float). A picture's strokes (`ink`, an SVG data URL, up to tens of KB) travel only when
    /// they changed (audit 1.5.0 D2): the board says `inkSame` for strokes it sent this float last,
    /// filled in here from the feed kept; each picture's `inkSeq` says which feed its strokes came
    /// in, and the page is sent `ink` only in that feed (it keeps the URL it has; floatLogic
    /// `withInk`). Strokes said the same with none kept are left out (never another picture's).
    pub fn stamp(&mut self, id: &str, mut feed: Value) -> Option<Value> {
        let fl = self.open.get_mut(id)?;
        fl.seq += 1;
        let seq = fl.seq;
        if let Value::Object(m) = &mut feed {
            m.insert("seq".into(), Value::from(seq));
        }
        // Each picture's strokes as kept, and the feed they came in.
        let mut had: HashMap<String, (Value, Value)> = HashMap::new();
        if let Some(mut was) = fl.feed.take() {
            for p in pictures_mut(&mut was) {
                if let (Some(pid), Some(ink)) = (p.get("id").and_then(Value::as_str).map(String::from), p.remove("ink")) {
                    had.insert(pid, (ink, p.remove("inkSeq").unwrap_or(Value::Null)));
                }
            }
        }
        for p in pictures_mut(&mut feed) {
            let old = p.get("id").and_then(Value::as_str).and_then(|i| had.remove(i));
            let same = matches!(p.remove("inkSame"), Some(Value::Bool(true)));
            p.remove("inkSeq");
            let has = p.get("ink").is_some_and(Value::is_string);
            if !has {
                p.remove("ink");
            }
            let ink_seq = match old {
                Some((ink, s)) if same && !has && ink.is_string() && s.is_u64() => {
                    p.insert("ink".into(), ink);
                    s
                }
                Some((ink, s)) if has && p.get("ink") == Some(&ink) && s.is_u64() => s,
                _ if has => Value::from(seq),
                _ => Value::Null,
            };
            if !ink_seq.is_null() {
                p.insert("inkSeq".into(), ink_seq);
            }
        }
        fl.feed = Some(feed.clone());
        for p in pictures_mut(&mut feed) {
            if p.get("inkSeq").and_then(Value::as_u64) != Some(seq) {
                p.remove("ink");
            }
        }
        Some(feed)
    }
    /// Click-through set on one (false: no change, or no such float).
    pub fn set_through(&mut self, id: &str, on: bool) -> bool {
        match self.open.get_mut(id) {
            Some(f) if f.through != on => {
                f.through = on;
                true
            }
            _ => false,
        }
    }
    pub fn any_through(&self) -> bool {
        self.open.values().any(|f| f.through)
    }
    /// Click-through off on every float: those it was on for.
    pub fn release(&mut self) -> Vec<String> {
        self.open.iter_mut().filter(|(_, f)| f.through).map(|(id, f)| {
            f.through = false;
            id.clone()
        }).collect()
    }
    /// The keys are wanted while a float lets clicks through, and only then (a call, LOG.md W8
    /// fix round: Ctrl+Alt+T is Free Transform in Photoshop, AltGr+T on many keyboards; held
    /// only while it is the way back).
    pub fn key_step(&self) -> KeyStep {
        match (self.any_through(), self.key) {
            (true, KeyState::Off) => KeyStep::Take,
            (false, KeyState::Held | KeyState::Taken) => KeyStep::Free,
            _ => KeyStep::Stay,
        }
    }
    /// One of Dobo's own shortcuts let go of the keys (moved to others in Settings › Keyboard, or
    /// by a restore): found in use before, they may be free now. Whether to ask again (`changed`
    /// takes them at once while a float lets clicks through; audit 1.5.0 D3).
    pub fn keys_let_go(&mut self) -> bool {
        if self.key != KeyState::Taken {
            return false;
        }
        self.key = KeyState::Off;
        true
    }
    /// Its outcome: taken or not; freed (a key never held is never let go: it may be one of
    /// Dobo's own shortcuts, or another app's).
    pub fn key_done(&mut self, step: KeyStep, taken: bool) {
        match step {
            KeyStep::Take => self.key = if taken { KeyState::Held } else { KeyState::Taken },
            KeyStep::Free => self.key = KeyState::Off,
            KeyStep::Stay => {}
        }
    }
}

/// A feed's pictures: its picture's, or those inside its zone.
fn pictures_mut(feed: &mut Value) -> Vec<&mut serde_json::Map<String, Value>> {
    if feed.get("picture").is_some_and(Value::is_object) {
        return feed.get_mut("picture").and_then(Value::as_object_mut).into_iter().collect();
    }
    match feed.get_mut("zone").and_then(|z| z.get_mut("pictures")) {
        Some(Value::Array(ps)) => ps.iter_mut().filter_map(Value::as_object_mut).collect(),
        _ => Vec::new(),
    }
}

/// The global keys, as `sync_keys` uses them (the tests count the calls).
pub trait Hotkey {
    /// Taken (false: another app, or one of Dobo's own shortcuts, has them).
    fn take(&self) -> bool;
    fn free(&self);
}

/// A step for the keys done (`held`: Dobo holds them now): whether they could be taken (freeing
/// always can). A key never held is never let go: it may be one of Dobo's own shortcuts, or
/// another app's.
pub fn do_step(step: KeyStep, held: bool, keys: &impl Hotkey) -> bool {
    match step {
        KeyStep::Take => keys.take(),
        KeyStep::Free => {
            if held {
                keys.free();
            }
            true
        }
        KeyStep::Stay => true,
    }
}

/// The keys made right for the floats now: taken as the first lets clicks through, freed as the
/// last stops (only when held). (`changed` does the same in two goes, the lock let go in between.)
#[cfg(test)]
pub fn sync_keys(set: &mut FloatSet, keys: &impl Hotkey) {
    let step = set.key_step();
    let ok = do_step(step, set.key == KeyState::Held, keys);
    set.key_done(step, ok);
}

/// The global shortcuts as `Global` needs them (the tests have their own).
pub trait Shortcuts {
    fn is_registered(&self, s: Shortcut) -> bool;
    fn register(&self, s: Shortcut) -> bool;
    fn unregister(&self, s: Shortcut);
}

impl Shortcuts for AppHandle {
    fn is_registered(&self, s: Shortcut) -> bool {
        self.global_shortcut().is_registered(s)
    }
    fn register(&self, s: Shortcut) -> bool {
        self.global_shortcut().register(s).is_ok()
    }
    fn unregister(&self, s: Shortcut) {
        let _ = self.global_shortcut().unregister(s);
    }
}

/// Ctrl+Alt+T for real.
pub struct Global<'a, S: Shortcuts>(pub &'a S);

impl<S: Shortcuts> Hotkey for Global<'_, S> {
    fn take(&self) -> bool {
        let Ok(s) = Shortcut::from_str(RELEASE_KEYS) else { return false };
        // (Already registered: one of Dobo's own shortcuts is set to these keys, and keeps them.)
        if self.0.is_registered(s) {
            return false;
        }
        self.0.register(s)
    }
    fn free(&self) {
        if let Ok(s) = Shortcut::from_str(RELEASE_KEYS) {
            self.0.unregister(s);
        }
    }
}

/// The floats open, and each one's moves waiting to be kept.
#[derive(Default)]
pub struct Floats {
    pub set: Mutex<FloatSet>,
    /// When each float last moved or resized (`steady_ms`).
    moves: Mutex<HashMap<String, u64>>,
    /// A keeper waits for it to stay still (one per float, not one per move).
    saving: Mutex<HashSet<String>>,
}

/// Dobo's own shortcut let go of Ctrl+Alt+T (`old`, the keys it had): a float that found them in
/// use takes them now, and every float and the tray are told.
pub fn shortcut_moved(app: &AppHandle, old: &str) {
    if !Shortcut::from_str(old).is_ok_and(|o| is_release(&o)) {
        return;
    }
    let Ok(f) = floats(app) else { return };
    if f.set.lock().unwrap_or_else(|e| e.into_inner()).keys_let_go() {
        changed(app);
    }
}

/// Whether these keys are Ctrl+Alt+T (the global shortcut handler asks).
pub fn is_release(s: &Shortcut) -> bool {
    Shortcut::from_str(RELEASE_KEYS).is_ok_and(|r| &r == s)
}

/// Whether a float holds these keys now (Settings › Keyboard says so rather than "another app").
pub fn holds(app: &AppHandle, s: &Shortcut) -> bool {
    is_release(s) && app.try_state::<Floats>().is_some_and(|f| f.set.lock().unwrap_or_else(|e| e.into_inner()).key == KeyState::Held)
}

/// The tray's view of the floats: None when none is open (its menu has no "Floating pictures").
pub struct TrayView {
    pub through: bool,
    pub taken: bool,
}

pub fn tray_view(app: &AppHandle) -> Option<TrayView> {
    let floats = app.try_state::<Floats>()?;
    let set = floats.set.lock().unwrap_or_else(|e| e.into_inner());
    (!set.is_empty()).then(|| TrayView { through: set.any_through(), taken: set.key == KeyState::Taken })
}

// ---- The window ----

/// The item's box on the board's page, where the menu was (CSS px of the main window).
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
pub struct At {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// A window `[x, y, w, h]` fitted whole inside a screen's work area `(x, y, w, h)`: no bigger than
/// it, no smaller than `min` (when that fits), moved in where it hangs off an edge.
pub fn fit(rect: [i64; 4], area: (i64, i64, i64, i64), min: (i64, i64)) -> [i64; 4] {
    let (ax, ay, aw, ah) = area;
    if aw <= 0 || ah <= 0 {
        return rect;
    }
    let w = rect[2].max(min.0).min(aw);
    let h = rect[3].max(min.1).min(ah);
    [rect[0].clamp(ax, ax + aw - w), rect[1].clamp(ay, ay + ah - h), w, h]
}

/// A new float's window (physical px) over the item where it is on the board's page (`at`, CSS
/// px; `origin`, the page's top-left on the screen; `scale`, the page's), its long side kept
/// between `LONG_MIN` and a share of the screen, its shape the item's, the margin round it;
/// centred on the item, then fitted to the screen.
pub fn new_rect(at: Option<At>, origin: (i64, i64), scale: f64, area: (i64, i64, i64, i64)) -> [i64; 4] {
    let scale = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    let sound = at.filter(|a| [a.x, a.y, a.w, a.h].iter().all(|v| v.is_finite()) && a.w > 0.0 && a.h > 0.0);
    let (aw, ah) = (area.2 as f64 / scale, area.3 as f64 / scale);
    let most = (aw.min(ah) * LONG_SHARE).max(LONG_MIN);
    let (w, h, cx, cy) = match sound {
        Some(a) => {
            let long = a.w.max(a.h).clamp(LONG_MIN, most);
            let k = long / a.w.max(a.h);
            (a.w * k, a.h * k, origin.0 as f64 + (a.x + a.w / 2.0) * scale, origin.1 as f64 + (a.y + a.h / 2.0) * scale)
        }
        None => (LONG_NEW.min(most), LONG_NEW.min(most) * 0.75, area.0 as f64 + area.2 as f64 / 2.0, area.1 as f64 + area.3 as f64 / 2.0),
    };
    let (w, h) = (((w + 2.0 * MARGIN) * scale).round(), ((h + 2.0 * MARGIN) * scale).round());
    let rect = [(cx - w / 2.0).round() as i64, (cy - h / 2.0).round() as i64, w as i64, h as i64];
    fit(rect, area, ((MIN_W * scale) as i64, (MIN_H * scale) as i64))
}

/// The margin, the smallest window and the item's shortest long side at a window's scale
/// (physical px).
fn sizes_at(scale: f64) -> (i64, (i64, i64), i64) {
    let s = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    ((MARGIN * s).round() as i64, ((MIN_W * s).round() as i64, (MIN_H * s).round() as i64), ((MIN_W - 2.0 * MARGIN) * s).round() as i64)
}

fn area_of(m: &tauri::Monitor) -> (i64, i64, i64, i64) {
    let a = m.work_area();
    (a.position.x as i64, a.position.y as i64, a.size.width as i64, a.size.height as i64)
}

/// The screen a point is on (physical px), else the board's, else the first one.
fn monitor_at(main: &WebviewWindow, x: i64, y: i64) -> Option<tauri::Monitor> {
    let all = main.available_monitors().ok().unwrap_or_default();
    let on = |m: &tauri::Monitor| {
        let (p, s) = (m.position(), m.size());
        x >= p.x as i64 && x < p.x as i64 + s.width as i64 && y >= p.y as i64 && y < p.y as i64 + s.height as i64
    };
    all.iter().find(|m| on(m)).cloned().or_else(|| main.current_monitor().ok().flatten()).or_else(|| all.into_iter().next())
}

// ---- Win32 itself, never tao's flag setters ----
//
// A float is shown by Win32 (`show_inactive`: tao's own `show` would activate it, its "don't
// focus" mark being gone once the window is made). So tao still thinks it hidden, and each of
// tao's window-flag setters (set_ignore_cursor_events, set_always_on_top, set_resizable,
// set_focusable, set_decorations, show, hide… : tao 0.37 window_state.rs `apply_diff`) would
// rewrite its styles from tao's own flags and hide it (SW_HIDE while its VISIBLE flag is off).
// So nothing here calls one on a float once it is made: its click-through, its place and its
// size go through the helpers below (the test `no_tao_flag_setter_on_a_float` holds this). The
// helpers take any of Dobo's windows: the main window's `show_no_activate` (window.rs) has the
// same trap.

/// Shown without taking the keyboard from the app in front (never activated).
fn show_inactive(win: &WebviewWindow) {
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::{SW_SHOWNOACTIVATE, ShowWindow};
        // SAFETY: the window's own handle, shown as it is.
        let _ = unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
    }
    #[cfg(not(windows))] // (No tao trap there.)
    let _ = win.show();
}

/// Click-through on or off: the styles tao's own setter writes (WS_EX_TRANSPARENT |
/// WS_EX_LAYERED: the mouse passes through to the window under it), written with Win32 so tao's
/// flags never hide the window (above). For any of Dobo's windows.
pub fn set_through(win: &WebviewWindow, on: bool) {
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::{
            GWL_EXSTYLE, GetWindowLongPtrW, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER, SetWindowLongPtrW, SetWindowPos,
            WS_EX_LAYERED, WS_EX_TRANSPARENT,
        };
        // SAFETY: the window's own handle; its extended style read, changed by two bits, and its
        // frame told, without moving, sizing, reordering or activating it.
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let bits = (WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as isize;
            let next = if on { ex | bits } else { ex & !bits };
            if next != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
                let _ = SetWindowPos(hwnd, None, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            }
        }
    }
    #[cfg(not(windows))] // (No tao trap there.)
    let _ = win.set_ignore_cursor_events(on);
}

/// A window placed (physical px): moved only (`move_only`: its size left as it is, a screen of
/// another scale rescaling it on the way), or moved and sized, never activated nor reordered.
fn place(win: &WebviewWindow, r: [i64; 4], move_only: bool) {
    let [x, y, w, h] = r.map(|v| v.clamp(i32::MIN as i64, i32::MAX as i64) as i32);
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::{SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER, SetWindowPos};
        let flags = SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE | if move_only { SWP_NOSIZE } else { Default::default() };
        // SAFETY: the window's own handle, placed as asked.
        let _ = unsafe { SetWindowPos(hwnd, None, x, y, w.max(1), h.max(1), flags) };
        return;
    }
    let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
    if !move_only {
        let _ = win.set_size(tauri::PhysicalSize::new(w.max(1) as u32, h.max(1) as u32));
    }
}

/// A new float's window put where it goes: moved first, then sized, each one done before the
/// next, so a screen of another scale (its DPI change, which rescales the window) comes before
/// the size is set. On the window's own thread.
fn place_new(win: &WebviewWindow, r: [i64; 4]) {
    place(win, r, true);
    place(win, r, false);
}

/// A click on a float never activates it: WM_MOUSEACTIVATE is answered MA_NOACTIVATE (its
/// WS_EX_NOACTIVATE alone stops the window manager, not WebView2, whose page takes focus on a
/// press: a cross-process child that would activate its top window). Should it be activated all
/// the same, the app that was in front gets the keyboard back at once: the one in front as the
/// mouse went down, when the press reached the float's window; else the one Windows says it took
/// the front from (WebView2's own windows may answer the press themselves, and the float's window
/// would then never hear of it).
#[cfg(windows)]
mod no_activate {
    use std::sync::atomic::{AtomicIsize, AtomicU64, Ordering};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::Shell::{DefSubclassProc, GetWindowSubclass, RemoveWindowSubclass, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{GetAncestor, GetForegroundWindow, GA_ROOT, IsChild, IsWindow, SetForegroundWindow};

    const SUBCLASS_ID: usize = 0xD0B0_F10A;
    const WM_ACTIVATE: u32 = 0x0006;
    const WM_MOUSEACTIVATE: u32 = 0x0021;
    const WM_NCDESTROY: u32 = 0x0082;
    const MA_NOACTIVATE: isize = 3;
    const WA_INACTIVE: usize = 0;
    /// The app in front is given back the keyboard only this soon after the press.
    const BACK_MS: u64 = 3_000;
    /// Handed back without a press at most this often (never a tug of war with another window).
    const AGAIN_MS: u64 = 500;

    /// The window in front as the mouse last went down on the float, and when; when the front was
    /// last handed back.
    struct Before {
        hwnd: AtomicIsize,
        at: AtomicU64,
        back: AtomicU64,
    }

    /// The window to hand the front back to, the float being activated: the one in front at the
    /// press (`pressed`, if this soon after it), else the one deactivated (`from`, WM_ACTIVATE's
    /// lParam: it may be none), unless the front was handed back without a press just now. 0:
    /// none. (Each one then checked to be a window, and not a float.)
    pub fn back_to(pressed: isize, soon: bool, from: isize, since_back: u64) -> isize {
        if pressed != 0 && soon {
            return pressed;
        }
        if from != 0 && since_back > AGAIN_MS {
            return from;
        }
        0
    }

    /// On the window's own thread (a subclass can't be set from another).
    pub fn hold(hwnd: HWND) {
        // Kept while the window lives; freed (and the subclass taken off) when it is destroyed.
        let data = Box::into_raw(Box::new(Before { hwnd: AtomicIsize::new(0), at: AtomicU64::new(0), back: AtomicU64::new(0) })) as usize;
        // SAFETY: the window's own handle, on its thread; `data` freed if it can't be hooked.
        unsafe {
            if !SetWindowSubclass(hwnd, Some(proc), SUBCLASS_ID, data).as_bool() {
                drop(Box::from_raw(data as *mut Before));
            }
        }
    }

    unsafe extern "system" fn proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM, _id: usize, data: usize) -> LRESULT {
        // SAFETY: `data` is the box set in `hold`, freed only on WM_NCDESTROY below.
        let before = unsafe { &*(data as *const Before) };
        match msg {
            WM_MOUSEACTIVATE => {
                // SAFETY: plain window queries.
                unsafe {
                    let front = GetForegroundWindow();
                    if !front.is_invalid() && front != hwnd && !IsChild(hwnd, front).as_bool() {
                        before.hwnd.store(front.0 as isize, Ordering::Relaxed);
                        before.at.store(crate::steady_ms(), Ordering::Relaxed);
                    }
                }
                return LRESULT(MA_NOACTIVATE);
            }
            WM_ACTIVATE if (wp.0 & 0xFFFF) != WA_INACTIVE => {
                let now = crate::steady_ms();
                let pressed = before.hwnd.swap(0, Ordering::Relaxed);
                let soon = now.saturating_sub(before.at.load(Ordering::Relaxed)) <= BACK_MS;
                let since_back = now.saturating_sub(before.back.load(Ordering::Relaxed));
                let to = back_to(pressed, soon, lp.0, since_back);
                if to != 0 {
                    // SAFETY: plain window queries, and a window handle checked to still be a
                    // window (its top window, never this float's own nor another float's, which
                    // carries this subclass); Dobo is in front now, so it may hand the front back.
                    unsafe {
                        let to = GetAncestor(HWND(to as *mut _), GA_ROOT);
                        let float = GetWindowSubclass(to, Some(proc), SUBCLASS_ID, None).as_bool();
                        if !to.is_invalid() && to != hwnd && !float && IsWindow(Some(to)).as_bool() {
                            if pressed == 0 || !soon {
                                before.back.store(now, Ordering::Relaxed);
                            }
                            let _ = SetForegroundWindow(to);
                        }
                    }
                }
            }
            WM_NCDESTROY => {
                // SAFETY: the window is going: the subclass taken off, then `data` freed.
                unsafe {
                    let _ = RemoveWindowSubclass(hwnd, Some(proc), SUBCLASS_ID);
                    drop(Box::from_raw(data as *mut Before));
                    return DefSubclassProc(hwnd, msg, wp, lp);
                }
            }
            _ => {}
        }
        // SAFETY: passed on to the window's next handler.
        unsafe { DefSubclassProc(hwnd, msg, wp, lp) }
    }
}

/// The float's window made never to activate on a click (on its own thread).
fn hold_inactive(win: &WebviewWindow) {
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        no_activate::hold(hwnd);
    }
    #[cfg(not(windows))]
    let _ = win;
}

/// WebView2's browser keys off (print, reload, find, developer tools), as the board's (window.rs
/// `app_keys_only`); left on in a development build.
fn app_keys_only(win: &WebviewWindow) {
    #[cfg(windows)]
    if !cfg!(debug_assertions) {
        let _ = win.with_webview(|w| {
            use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
            use windows::core::Interface;
            // SAFETY: WebView2's COM objects, used on the thread with_webview runs this on (the
            // window's own); each call is checked.
            unsafe {
                let Ok(core) = w.controller().CoreWebView2() else { return };
                let Ok(settings) = core.Settings() else { return };
                if let Ok(s) = settings.cast::<ICoreWebView2Settings3>() {
                    let _ = s.SetAreBrowserAcceleratorKeysEnabled(false);
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = win;
}

fn floats(app: &AppHandle) -> R<tauri::State<'_, Floats>> {
    app.try_state::<Floats>().ok_or_else(|| tr!("Dobo is still starting.", "Dobo démarre encore."))
}

/// After a float opened or closed, or its click-through changed: the keys, the tray's menu, the
/// board told which floats are open, and each float its state. Done on the main thread, one
/// change after another: the keys are registered there (the plugin waits for it), so nothing
/// here holds the floats' lock while they are.
fn changed(app: &AppHandle) {
    let a = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Ok(f) = floats(&a) else { return };
        let (step, held) = {
            let set = f.set.lock().unwrap_or_else(|e| e.into_inner());
            (set.key_step(), set.key == KeyState::Held)
        };
        let ok = do_step(step, held, &Global(&a));
        let (ids, states) = {
            let mut set = f.set.lock().unwrap_or_else(|e| e.into_inner());
            set.key_done(step, ok);
            let ids = set.ids();
            let states: Vec<FloatNow> = ids.iter().map(|id| now_of(&set, id)).collect();
            (ids, states)
        };
        crate::refresh_tray(&a);
        let _ = a.emit_to("main", "floats-open", ids);
        for s in states {
            let _ = a.emit_to(label_of(&s.id).as_str(), "float-state", s);
        }
    });
}

/// Each float's state, as its page shows it.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct FloatNow {
    pub id: String,
    pub through: bool,
    /// Ctrl+Alt+T couldn't be taken: the tray alone turns click-through off.
    pub taken: bool,
    pub keys: &'static str,
}

fn now_of(set: &FloatSet, id: &str) -> FloatNow {
    FloatNow { id: id.to_string(), through: set.get(id).is_some_and(|f| f.through), taken: set.key == KeyState::Taken, keys: RELEASE_KEYS }
}

/// What a float's page gets as it starts.
#[derive(Serialize)]
pub struct Hello {
    #[serde(flatten)]
    pub now: FloatNow,
    pub kind: String,
    pub opacity: f64,
    pub feed: Option<Value>,
}

/// A float floated again while its last window is still going: that window gone first (its fade
/// cut short), so the new one can take its label and its Destroyed can't close the new float.
fn wait_closed(app: &AppHandle, id: &str, label: &str) -> R<()> {
    let f = floats(app)?;
    let start = crate::steady_ms();
    let mut hurried = false;
    loop {
        if !f.set.lock().unwrap_or_else(|e| e.into_inner()).is_closing(id) {
            return Ok(());
        }
        let win = app.get_webview_window(label);
        if !hurried && let Some(w) = &win {
            hurried = true;
            let _ = w.destroy();
        }
        if crate::steady_ms().saturating_sub(start) > CLOSING_WAIT_MS {
            // (Its Destroyed never came: gone all the same, or stuck.)
            if win.is_none() {
                f.set.lock().unwrap_or_else(|e| e.into_inner()).destroyed(id);
                return Ok(());
            }
            return Err(could_not_open());
        }
        std::thread::sleep(std::time::Duration::from_millis(15));
    }
}

/// Opens an item's float (already open: what it shows is sent again). Its window is made hidden
/// and shown, inactive, once its page says hello (none within `HELLO_MS`: closed).
pub fn open(app: &AppHandle, id: &str, kind: &str, at: Option<At>, feed: Value) -> R<()> {
    if !valid_id(id) || !matches!(kind, "picture" | "zone") {
        return Err(tr!("Only a picture or a zone can float on top.", "Seule une image ou une zone peut flotter par-dessus tout."));
    }
    let label = label_of(id);
    let kept = {
        let state = app.state::<crate::AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        crate::db::get_setting(&conn, SETTING)
    };
    let opacity = kept_opacity(kept.as_ref(), id);
    // In the set at once (the tray and the board see it floating, so "Stop floating" or "Close
    // them all" during the opening reach it), then made; each step after a wait asks whether it
    // still stands.
    let opening = {
        let f = floats(app)?;
        let mut set = f.set.lock().unwrap_or_else(|e| e.into_inner());
        match set.open(id, kind, opacity) {
            None => {
                let feed = set.stamp(id, feed);
                drop(set);
                if let Some(feed) = feed {
                    let _ = app.emit_to(label.as_str(), "float-feed", feed);
                }
                return Ok(());
            }
            Some(opening) => {
                set.stamp(id, feed);
                opening
            }
        }
    };
    changed(app);
    let stands = || floats(app).is_ok_and(|f| f.set.lock().unwrap_or_else(|e| e.into_inner()).stands(id, opening));
    let failed = |e: String| -> R<()> {
        if let Ok(f) = floats(app) {
            f.set.lock().unwrap_or_else(|e| e.into_inner()).failed(id, opening);
        }
        changed(app);
        Err(e)
    };
    // (Its last window still going, or a window left from an opening stopped as it was made: gone
    // first, so the new one can take its label.)
    if app.get_webview_window(&label).is_some()
        && let Ok(f) = floats(app)
    {
        f.set.lock().unwrap_or_else(|e| e.into_inner()).closing(id);
    }
    if let Err(e) = wait_closed(app, id, &label) {
        return failed(e);
    }
    // (Stopped while it waited: nothing made.)
    if !stands() {
        return Ok(());
    }
    let made = (|| -> R<(WebviewWindow, [i64; 4])> {
        let main = app.get_webview_window("main").ok_or_else(could_not_open)?;
        let kept = kept.as_ref().and_then(|a| a.get(id)).and_then(kept_from);
        let (rect, scale) = match kept {
            Some(k) => {
                let mon = monitor_at(&main, k.x + k.w / 2, k.y + k.h / 2);
                let scale = mon.as_ref().map(|m| m.scale_factor()).unwrap_or(1.0);
                let r = rescaled(&k, scale);
                let min = sizes_at(scale).1;
                (mon.map(|m| fit(r, area_of(&m), min)).unwrap_or(r), scale)
            }
            None => {
                let origin = main.inner_position().map(|p| (p.x as i64, p.y as i64)).unwrap_or((0, 0));
                let page = main.scale_factor().unwrap_or(1.0);
                let centre = at.map(|a| (origin.0 + ((a.x + a.w / 2.0) * page) as i64, origin.1 + ((a.y + a.h / 2.0) * page) as i64)).unwrap_or(origin);
                let mon = monitor_at(&main, centre.0, centre.1).ok_or_else(could_not_open)?;
                // (The page's scale: `at` is in its CSS px.)
                (new_rect(at, origin, page, area_of(&mon)), mon.scale_factor())
            }
        };
        let mut b = tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App("float.html".into())).on_navigation(crate::window::own_page);
        // (The board's WebView2 folder: one browser process for all of Dobo's windows.)
        if let Some(dir) = crate::paths::place().and_then(|p| p.webview.clone()) {
            b = b.data_directory(dir);
        }
        // Made where it goes, in the target screen's logical px, so it is born at that screen's
        // scale (tao picks the screen the point falls on, at each one's scale); then placed to the
        // pixel on its thread (`place_new`). Not resizable for Windows: its page sizes it (a
        // resizable borderless window would get tao's and Tauri's own resize borders, the system's
        // sizing loop that a window never activated doesn't follow live).
        let s = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
        let win = b
            .title(tr!("{} · on top", "{} · par-dessus tout", crate::APP_NAME))
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .visible(false)
            .focused(false)
            .focusable(false)
            .position(rect[0] as f64 / s, rect[1] as f64 / s)
            .inner_size(rect[2] as f64 / s, rect[3] as f64 / s)
            .build()
            .map_err(|_| could_not_open())?;
        Ok((win, rect))
    })();
    let (win, rect) = match made {
        Ok(m) => m,
        Err(e) => return failed(e),
    };
    // (Stopped while its window was being made: that window goes, never shown, and nothing is
    // left holding its label.)
    let still = floats(app).is_ok_and(|f| f.set.lock().unwrap_or_else(|e| e.into_inner()).made(id, opening));
    if !still {
        let _ = win.destroy();
        changed(app);
        return Ok(());
    }
    app_keys_only(&win);
    let w = win.clone();
    let _ = app.run_on_main_thread(move || {
        place_new(&w, rect);
        hold_inactive(&w);
    });
    // (A page that never says hello: its float closed, the board told.)
    let (a, id) = (app.clone(), id.to_string());
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(HELLO_MS));
        let stuck = floats(&a).is_ok_and(|f| f.set.lock().unwrap_or_else(|e| e.into_inner()).get(&id).is_some_and(|fl| fl.opening == opening && !fl.shown));
        if stuck {
            close(&a, &id, true);
        }
    });
    changed(app);
    Ok(())
}

/// What an open float shows, sent again (the board saw it change): whether it was kept (false:
/// no such float now, so the board sends its next feed whole).
pub fn feed(app: &AppHandle, id: &str, feed: Value) -> bool {
    let Ok(f) = floats(app) else { return false };
    let Some(feed) = f.set.lock().unwrap_or_else(|e| e.into_inner()).stamp(id, feed) else { return false };
    let _ = app.emit_to(label_of(id).as_str(), "float-feed", feed);
    true
}

/// The floats open now (the board asks once, its page loaded again while floats stayed open).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct OpenFloat {
    pub id: String,
    pub kind: String,
}

pub fn open_now(app: &AppHandle) -> Vec<OpenFloat> {
    let Ok(f) = floats(app) else { return Vec::new() };
    let set = f.set.lock().unwrap_or_else(|e| e.into_inner());
    set.open.iter().map(|(id, fl)| OpenFloat { id: id.clone(), kind: fl.kind.clone() }).collect()
}

fn not_a_float() -> String {
    tr!("This isn’t a floating window.", "Ce n’est pas une fenêtre flottante.")
}

fn closed_float() -> String {
    tr!("This floating window is closed.", "Cette fenêtre flottante est fermée.")
}

/// A float's page is there: its state, and its window shown, inactive.
pub fn hello(app: &AppHandle, win: &WebviewWindow) -> R<Hello> {
    let id = id_of(win.label()).ok_or_else(not_a_float)?.to_string();
    let (hello, show) = {
        let f = floats(app)?;
        let mut set = f.set.lock().unwrap_or_else(|e| e.into_inner());
        let now = now_of(&set, &id);
        let fl = set.get_mut(&id).ok_or_else(closed_float)?;
        let show = !fl.shown;
        fl.shown = true;
        (Hello { now, kind: fl.kind.clone(), opacity: fl.opacity, feed: fl.feed.clone() }, show)
    };
    if show {
        show_inactive(win);
    }
    Ok(hello)
}

/// From a float's page: its see-through (kept for the item) and its click-through (the keys
/// taken or freed with it, every float told).
pub fn set(app: &AppHandle, win: &WebviewWindow, opacity: Option<f64>, through: Option<bool>) -> R<FloatNow> {
    let id = id_of(win.label()).ok_or_else(not_a_float)?.to_string();
    let f = floats(app)?;
    {
        let mut set = f.set.lock().unwrap_or_else(|e| e.into_inner());
        let fl = set.get_mut(&id).ok_or_else(closed_float)?;
        if let Some(o) = opacity {
            fl.opacity = opacity_of(Some(&Value::from(o)));
        }
        if let Some(on) = through {
            set.set_through(&id, on);
            if let Some(fl) = set.get_mut(&id) {
                fl.drag = None;
            }
        }
    }
    if let Some(on) = through {
        set_through(win, on);
        changed(app);
    }
    if opacity.is_some() {
        keep(app, &id);
    }
    let now = now_of(&f.set.lock().unwrap_or_else(|e| e.into_inner()), &id);
    Ok(now)
}

/// Ctrl+Alt+T, or the tray: click-through off on every float (each page told, the keys freed).
pub fn release(app: &AppHandle) {
    let ids = {
        let Ok(f) = floats(app) else { return };
        f.set.lock().unwrap_or_else(|e| e.into_inner()).release()
    };
    for id in &ids {
        if let Some(w) = app.get_webview_window(&label_of(id)) {
            set_through(&w, false);
        }
    }
    if !ids.is_empty() {
        changed(app);
    }
}

/// From a float's page: a move or a resize ("start", with the edge pressed, none to move, and
/// the item's shape; "move", as the mouse goes, the cursor read here; "end"). The window is
/// placed with Win32 (never the system's move loop: `open`).
pub fn drag(app: &AppHandle, win: &WebviewWindow, phase: &str, edge: Option<&str>, aspect: Option<f64>) -> R<()> {
    let id = id_of(win.label()).ok_or_else(not_a_float)?.to_string();
    let f = floats(app)?;
    let cursor = || win.cursor_position().ok().map(|p| (p.x.round() as i64, p.y.round() as i64));
    match phase {
        "start" => {
            let (Some(from), Ok(pos), Ok(size)) = (cursor(), win.outer_position(), win.outer_size()) else { return Ok(()) };
            let scale = win.scale_factor().unwrap_or(1.0);
            let (margin, min, long_min) = sizes_at(scale);
            let mut set = f.set.lock().unwrap_or_else(|e| e.into_inner());
            let fl = set.get_mut(&id).ok_or_else(closed_float)?;
            if !fl.through {
                let edge = edge.and_then(Edge::parse);
                fl.drag = Some(Drag { edge, from, rect: [pos.x as i64, pos.y as i64, size.width as i64, size.height as i64], aspect: aspect.filter(|a| a.is_finite() && *a > 0.0), margin, min, long_min, scale });
            }
        }
        "move" => {
            let Some(mut d) = f.set.lock().unwrap_or_else(|e| e.into_inner()).get(&id).and_then(|fl| fl.drag) else { return Ok(()) };
            let Some(now) = cursor() else { return Ok(()) };
            // (Carried onto a screen of another scale: Windows gave it that screen's size on the
            // way, so the drag goes on from there, the cursor still where it held the window.)
            if let (Ok(scale), Ok(size)) = (win.scale_factor(), win.outer_size())
                && let Some(next) = d.rescaled(scale, (size.width as i64, size.height as i64))
            {
                d = next;
                if let Some(fl) = f.set.lock().unwrap_or_else(|e| e.into_inner()).get_mut(&id).filter(|fl| fl.drag.is_some()) {
                    fl.drag = Some(d);
                }
            }
            place(win, d.to(now), d.edge.is_none());
        }
        _ => {
            if let Some(fl) = f.set.lock().unwrap_or_else(|e| e.into_inner()).get_mut(&id) {
                fl.drag = None;
            }
        }
    }
    Ok(())
}

/// From a float's page: its window wrapped round the item again (`w` × `h`, the item as drawn
/// now in the page's px): its shape changed (cropped, turned), or its window was kept for an
/// older shape. Not while it is being moved or sized.
pub fn refit_window(app: &AppHandle, win: &WebviewWindow, w: f64, h: f64) -> R<()> {
    let id = id_of(win.label()).ok_or_else(not_a_float)?.to_string();
    let f = floats(app)?;
    if f.set.lock().unwrap_or_else(|e| e.into_inner()).get(&id).ok_or_else(closed_float)?.drag.is_some() {
        return Ok(());
    }
    let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else { return Ok(()) };
    let scale = win.scale_factor().unwrap_or(1.0);
    let (margin, min, long_min) = sizes_at(scale);
    let rect = [pos.x as i64, pos.y as i64, size.width as i64, size.height as i64];
    let area = win.current_monitor().ok().flatten().map(|m| area_of(&m)).unwrap_or((0, 0, 0, 0));
    let next = refit(rect, (w * scale, h * scale), margin, area, min, long_min);
    if next != rect {
        place(win, next, false);
    }
    Ok(())
}

/// Keeps where an item's float is and its see-through (`wall_floats`).
fn keep(app: &AppHandle, id: &str) {
    let Some(win) = app.get_webview_window(&label_of(id)) else { return };
    let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else { return };
    let scale = win.scale_factor().unwrap_or(0.0);
    let opacity = {
        let Ok(f) = floats(app) else { return };
        let set = f.set.lock().unwrap_or_else(|e| e.into_inner());
        match set.get(id) {
            // (Not shown yet: where it was put, not where it was kept.)
            Some(fl) if fl.shown => fl.opacity,
            _ => return,
        }
    };
    let k = Kept { x: pos.x as i64, y: pos.y as i64, w: size.width as i64, h: size.height as i64, opacity, at: crate::db::now_ms(), scale };
    let state = app.state::<crate::AppState>();
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    let next = with_kept(crate::db::get_setting(&conn, SETTING), id, k);
    let _ = crate::db::set_setting(&conn, SETTING, &next);
}

/// Closes an item's float. From the board or the tray its page fades out first; from its own
/// page (`faded`), it has already.
pub fn close(app: &AppHandle, id: &str, faded: bool) {
    let label = label_of(id);
    keep(app, id);
    let win = app.get_webview_window(&label);
    let (gone, going) = floats(app)
        .map(|f| {
            let mut set = f.set.lock().unwrap_or_else(|e| e.into_inner());
            let gone = set.close(id);
            if gone && win.is_some() {
                set.closing(id);
            }
            (gone, set.is_closing(id))
        })
        .unwrap_or((false, false));
    // (A window whose float is gone and that isn't going yet: gone now.)
    if let Some(win) = win.filter(|_| gone || !going) {
        if faded || !gone {
            let _ = win.destroy();
        } else {
            let _ = app.emit_to(label.as_str(), "float-leave", id);
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(200));
                let _ = win.destroy();
            });
        }
    }
    if gone {
        changed(app);
    }
}

/// The tray's "Close them all".
pub fn close_all(app: &AppHandle) {
    let ids = floats(app).map(|f| f.set.lock().unwrap_or_else(|e| e.into_inner()).ids()).unwrap_or_default();
    for id in ids {
        close(app, &id, false);
    }
}

/// A float window's own events (lib.rs hands them here).
pub fn window_event(app: &AppHandle, id: &str, event: &tauri::WindowEvent) {
    match event {
        // (Alt+F4 when it has the keyboard: as its own close.)
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            close(app, id, false);
        }
        tauri::WindowEvent::Destroyed => {
            let gone = floats(app).map(|f| f.set.lock().unwrap_or_else(|e| e.into_inner()).destroyed(id)).unwrap_or(false);
            if gone {
                changed(app);
            }
        }
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => moved(app, id),
        _ => {}
    }
}

/// Moved or resized: kept once it stays still 500 ms (one keeper for a whole drag).
fn moved(app: &AppHandle, id: &str) {
    let Ok(f) = floats(app) else { return };
    f.moves.lock().unwrap_or_else(|e| e.into_inner()).insert(id.to_string(), crate::steady_ms());
    if !f.saving.lock().unwrap_or_else(|e| e.into_inner()).insert(id.to_string()) {
        return;
    }
    let (app, id) = (app.clone(), id.to_string());
    std::thread::spawn(move || {
        let Ok(f) = floats(&app) else { return };
        loop {
            std::thread::sleep(std::time::Duration::from_millis(200));
            let last = f.moves.lock().unwrap_or_else(|e| e.into_inner()).get(&id).copied().unwrap_or(0);
            if crate::still_for(last, crate::steady_ms(), 500) {
                break;
            }
        }
        f.saving.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
        keep(&app, &id);
    });
}

// ---- The commands ----

/// The board: an item's float opened (`at`: where the item is on its page; `feed`: what it shows).
#[tauri::command(async)]
pub fn wall_float_open(app: AppHandle, id: String, kind: String, at: Option<At>, feed: Value) -> R<()> {
    open(&app, &id, &kind, at, feed)
}

/// The board: what an open float shows, changed (whether it was kept). Not async on purpose: the
/// board's feeds are numbered here as they come, and an async command's could be taken out of
/// order (an older one numbered last, then kept by the page). Its strokes travel only when they
/// changed (`stamp`), so what is read here is small.
#[tauri::command]
pub fn wall_float_feed(app: AppHandle, id: String, feed: Value) -> bool {
    self::feed(&app, &id, feed)
}

/// The board closes an item's float (`id`); a float's page closes itself (its own, whatever `id`).
#[tauri::command]
pub fn wall_float_close(app: AppHandle, window: WebviewWindow, id: Option<String>) {
    match id_of(window.label()) {
        Some(own) => close(&app, own, true),
        None => {
            if let Some(id) = id.filter(|i| valid_id(i)) {
                close(&app, &id, false);
            }
        }
    }
}

/// The board: the floats open now (its page loaded again while they stayed open).
#[tauri::command]
pub fn wall_floats_open(app: AppHandle) -> Vec<OpenFloat> {
    open_now(&app)
}

/// A float's page: its state and what it shows; its window then shows.
#[tauri::command]
pub fn wall_float_hello(app: AppHandle, window: WebviewWindow) -> R<Hello> {
    hello(&app, &window)
}

/// A float's page: its see-through, its click-through.
#[tauri::command]
pub fn wall_float_set(app: AppHandle, window: WebviewWindow, opacity: Option<f64>, through: Option<bool>) -> R<FloatNow> {
    set(&app, &window, opacity, through)
}

/// A float's page: moved or sized by the mouse (on the main thread, the window's own).
#[tauri::command]
pub fn wall_float_drag(app: AppHandle, window: WebviewWindow, phase: String, edge: Option<String>, aspect: Option<f64>) -> R<()> {
    drag(&app, &window, &phase, edge.as_deref(), aspect)
}

/// A float's page: its window wrapped round its item again.
#[tauri::command]
pub fn wall_float_fit(app: AppHandle, window: WebviewWindow, w: f64, h: f64) -> R<()> {
    refit_window(&app, &window, w, h)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::cell::Cell;

    #[test]
    fn labels_carry_a_wall_rows_id_only() {
        let id = "01JF2Z8Q3K4M5N6P7R8S9T0V1W";
        assert_eq!(id_of(&label_of(id)), Some(id));
        for bad in ["main", "dump", "wallfloat-", "wallfloat-a/b", "wallfloat-a b", "wallfloat-../x"] {
            assert_eq!(id_of(bad), None, "{bad}");
        }
        assert!(!valid_id(&"a".repeat(65)));
    }

    #[test]
    fn a_kept_float_is_read_safely() {
        let good = json!({ "x": -1200, "y": 40, "w": 480, "h": 360, "opacity": 0.4, "at": 5 });
        assert_eq!(kept_from(&good), Some(Kept { x: -1200, y: 40, w: 480, h: 360, opacity: 0.4, at: 5, scale: 0.0 }));
        // Its screen's scale, when sound (else 0: not known).
        assert_eq!(kept_from(&json!({ "x": 0, "y": 0, "w": 100, "h": 100, "scale": 1.5 })).unwrap().scale, 1.5);
        for bad in [json!(0), json!(20), json!("1.5"), json!(null)] {
            assert_eq!(kept_from(&json!({ "x": 0, "y": 0, "w": 100, "h": 100, "scale": bad })).unwrap().scale, 0.0, "{bad}");
        }
        // See-through out of range or not a number: kept within 10–100 %, or 100 %.
        assert_eq!(kept_from(&json!({ "x": 0, "y": 0, "w": 100, "h": 100, "opacity": 0.01 })).unwrap().opacity, OPACITY_MIN);
        assert_eq!(kept_from(&json!({ "x": 0, "y": 0, "w": 100, "h": 100, "opacity": 7 })).unwrap().opacity, 1.0);
        assert_eq!(kept_from(&json!({ "x": 0, "y": 0, "w": 100, "h": 100, "opacity": "half" })).unwrap().opacity, 1.0);
        assert_eq!(kept_from(&json!({ "x": 0, "y": 0, "w": 100, "h": 100 })).unwrap().opacity, 1.0);
        // A window that isn't whole and sound: none (the float opens over the item).
        for bad in [
            json!({ "x": 0, "y": 0, "w": 100 }),
            json!({ "x": 0, "y": 0, "w": 10, "h": 100 }),
            json!({ "x": 0, "y": 0, "w": 100, "h": 1e9 }),
            json!({ "x": 1e12, "y": 0, "w": 100, "h": 100 }),
            json!({ "x": "0", "y": 0, "w": 100, "h": 100 }),
            json!([1, 2, 3, 4]),
            json!(null),
        ] {
            assert_eq!(kept_from(&bad), None, "{bad}");
        }
        assert_eq!(kept_opacity(Some(&json!({ "A": { "opacity": 0.3 } })), "A"), 0.3);
        assert_eq!(kept_opacity(Some(&json!("nonsense")), "A"), 1.0);
        assert_eq!(kept_opacity(None, "A"), 1.0);
    }

    #[test]
    fn keeping_one_float_keeps_the_others_and_drops_what_cant_be_read() {
        let k = |at| Kept { x: 1, y: 2, w: 300, h: 200, opacity: 0.5, at, scale: 1.25 };
        let all = json!({ "OLD": { "x": 0, "y": 0, "w": 100, "h": 100, "at": 1 }, "BAD": { "x": 0 }, "no/good": { "x": 0, "y": 0, "w": 100, "h": 100 } });
        let next = with_kept(Some(all), "NEW", k(9));
        let m = next.as_object().unwrap();
        assert_eq!(m.keys().cloned().collect::<Vec<_>>(), ["NEW", "OLD"]);
        assert_eq!(kept_from(&m["NEW"]), Some(k(9)));
        // Not an object: starts again.
        assert_eq!(with_kept(Some(json!([1])), "A", k(1)).as_object().unwrap().len(), 1);
        assert_eq!(with_kept(None, "A", k(1)).as_object().unwrap().len(), 1);
        // The oldest go past the most kept.
        let mut all = None;
        for i in 0..(KEPT_MAX as i64 + 5) {
            all = Some(with_kept(all, &format!("R{i}"), k(i)));
        }
        let m = all.unwrap();
        let m = m.as_object().unwrap();
        assert_eq!(m.len(), KEPT_MAX);
        assert!(!m.contains_key("R0") && !m.contains_key("R4") && m.contains_key("R5") && m.contains_key(&format!("R{}", KEPT_MAX + 4)));
    }

    #[test]
    fn at_start_only_live_items_keep_their_float() {
        let all = json!({ "A": { "x": 0, "y": 0, "w": 100, "h": 100 }, "B": { "x": 0, "y": 0, "w": 100, "h": 100 }, "C": { "x": 0 } });
        let live: HashSet<String> = ["A".to_string(), "C".to_string()].into();
        assert_eq!(pruned(&all, &live), Some(json!({ "A": { "x": 0, "y": 0, "w": 100, "h": 100 } })));
        let only: HashSet<String> = ["A".to_string(), "B".to_string()].into();
        assert_eq!(pruned(&json!({ "A": { "x": 0, "y": 0, "w": 100, "h": 100 } }), &only), None, "nothing changes");
        assert_eq!(pruned(&json!("x"), &only), Some(json!({})));
    }

    #[test]
    fn at_start_the_setting_is_pruned_against_the_walls() {
        let conn = crate::db::open(std::path::Path::new(":memory:")).unwrap();
        conn.execute_batch(
            "INSERT INTO wall_items (id, board, kind, x, y, w, h, created_at, spot_at, z_at, body_at, gone_at) VALUES
               ('LIVE', 'main:work', 'picture', 0, 0, 10, 10, 1, '', '', '', ''),
               ('GONE', 'main:work', 'zone', 0, 0, 10, 10, 1, '', '', '', '');
             UPDATE wall_items SET deleted_at = 5 WHERE id = 'GONE';",
        )
        .unwrap();
        let e = json!({ "x": 0, "y": 0, "w": 100, "h": 100 });
        crate::db::set_setting(&conn, SETTING, &json!({ "LIVE": e, "GONE": e, "NEVER": e })).unwrap();
        prune_at_start(&conn);
        assert_eq!(crate::db::get_setting(&conn, SETTING), Some(json!({ "LIVE": e })));
    }

    #[test]
    fn a_float_opens_over_its_item_fitted_to_the_screen() {
        let area = (0, 0, 1920, 1040);
        // At 100 %: the item's box, its margin round it, centred where it was.
        let r = new_rect(Some(At { x: 100.0, y: 100.0, w: 300.0, h: 200.0 }), (500, 50), 1.0, area);
        assert_eq!(r, [590, 140, 320, 220]);
        // At 150 %: physical px; small items grow to LONG_MIN, their shape kept.
        let r = new_rect(Some(At { x: 0.0, y: 0.0, w: 40.0, h: 20.0 }), (0, 0), 1.5, area);
        assert_eq!((r[2], r[3]), (((160.0 + 20.0) * 1.5) as i64, (MIN_H * 1.5) as i64), "its long side, and never under the smallest window");
        // A huge one is kept to a share of the screen, and inside it.
        let r = new_rect(Some(At { x: -500.0, y: -500.0, w: 4000.0, h: 3000.0 }), (0, 0), 1.0, area);
        assert!(r[2] <= 1920 && r[3] <= 1040 && r[0] >= 0 && r[1] >= 0, "{r:?}");
        assert_eq!(r[2], (1040.0 * LONG_SHARE + 20.0) as i64);
        // Not known (or not sound): in the screen's middle.
        for at in [None, Some(At { x: f64::NAN, y: 0.0, w: 10.0, h: 10.0 }), Some(At { x: 0.0, y: 0.0, w: 0.0, h: 10.0 })] {
            let r = new_rect(at, (0, 0), 1.0, area);
            assert_eq!((r[0] + r[2] / 2, r[1] + r[3] / 2), (960, 520), "{at:?}");
        }
        // Hanging off an edge: moved in whole.
        assert_eq!(fit([1800, -50, 300, 200], area, (160, 120)), [1620, 0, 300, 200]);
        assert_eq!(fit([0, 0, 50, 50], area, (160, 120)), [0, 0, 160, 120]);
        assert_eq!(fit([5, 5, 100, 100], (0, 0, 0, 0), (160, 120)), [5, 5, 100, 100], "no room: as it was");
    }

    #[test]
    fn floats_open_close_and_let_clicks_through_one_by_one() {
        let mut s = FloatSet::default();
        assert_eq!(s.open("A", "picture", 1.0), Some(1));
        assert_eq!(s.open("A", "picture", 1.0), None, "once");
        assert_eq!(s.open("B", "zone", 0.5), Some(2), "each opening its own number");
        assert_eq!(s.ids(), ["A", "B"]);
        assert!(s.set_through("A", true));
        assert!(!s.set_through("A", true), "no change");
        assert!(!s.set_through("Z", true), "no such float");
        assert!(s.any_through());
        assert!(s.close("A"));
        assert!(!s.close("A"));
        assert!(!s.any_through());
    }

    #[test]
    fn a_stuck_click_through_is_always_undone() {
        let mut s = FloatSet::default();
        for id in ["A", "B", "C"] {
            s.open(id, "picture", 1.0);
        }
        s.set_through("A", true);
        s.set_through("C", true);
        // Ctrl+Alt+T or the tray: every float clickable again, and told which were not.
        assert_eq!(s.release(), ["A", "C"]);
        assert!(!s.any_through());
        assert_eq!(s.release(), Vec::<String>::new());
        // With the keys taken by another app, the tray still does it (the same release).
        s.key = KeyState::Taken;
        s.set_through("B", true);
        assert_eq!(s.release(), ["B"]);
    }

    struct Fake {
        free: bool,
        takes: Cell<u32>,
        frees: Cell<u32>,
    }
    impl Hotkey for Fake {
        fn take(&self) -> bool {
            self.takes.set(self.takes.get() + 1);
            self.free
        }
        fn free(&self) {
            self.frees.set(self.frees.get() + 1);
        }
    }

    #[test]
    fn the_keys_are_held_only_while_a_float_lets_clicks_through() {
        let keys = Fake { free: true, takes: Cell::new(0), frees: Cell::new(0) };
        let mut s = FloatSet::default();
        s.open("A", "picture", 1.0);
        s.open("B", "zone", 1.0);
        sync_keys(&mut s, &keys);
        assert_eq!((keys.takes.get(), s.key), (0, KeyState::Off), "floats open, none lets clicks through: not taken");
        s.set_through("A", true);
        sync_keys(&mut s, &keys);
        assert_eq!((keys.takes.get(), s.key), (1, KeyState::Held), "taken as clicks go through the first");
        s.set_through("B", true);
        sync_keys(&mut s, &keys);
        s.set_through("A", false);
        sync_keys(&mut s, &keys);
        assert_eq!((keys.takes.get(), keys.frees.get(), s.key), (1, 0, KeyState::Held), "once, kept while one lets clicks through");
        // Its float closed: the last click-through gone, the keys freed.
        s.close("B");
        sync_keys(&mut s, &keys);
        assert_eq!((keys.frees.get(), s.key), (1, KeyState::Off), "freed with the last");
        sync_keys(&mut s, &keys);
        assert_eq!(keys.frees.get(), 1, "once");
        // Ctrl+Alt+T itself: every float clickable, the keys freed.
        s.set_through("A", true);
        sync_keys(&mut s, &keys);
        assert_eq!(s.release(), ["A"]);
        sync_keys(&mut s, &keys);
        assert_eq!((keys.takes.get(), keys.frees.get(), s.key), (2, 2, KeyState::Off));
    }

    #[test]
    fn keys_another_app_holds_are_never_let_go() {
        let keys = Fake { free: false, takes: Cell::new(0), frees: Cell::new(0) };
        let mut s = FloatSet::default();
        s.open("A", "picture", 1.0);
        s.set_through("A", true);
        sync_keys(&mut s, &keys);
        assert_eq!(s.key, KeyState::Taken, "said: the tray turns click-through off");
        assert!(now_of(&s, "A").taken);
        s.open("B", "picture", 1.0);
        s.set_through("B", true);
        sync_keys(&mut s, &keys);
        assert_eq!(keys.takes.get(), 1, "not asked again while clicks go through");
        s.release();
        sync_keys(&mut s, &keys);
        assert_eq!((keys.frees.get(), s.key), (0, KeyState::Off), "never freed: not Dobo's");
        // The next click-through asks again (the other app may have let them go).
        s.set_through("A", true);
        sync_keys(&mut s, &keys);
        assert_eq!(keys.takes.get(), 2);
    }

    struct Keys {
        dobos: bool,
        registers: Cell<u32>,
        unregisters: Cell<u32>,
    }
    impl Shortcuts for Keys {
        fn is_registered(&self, _: Shortcut) -> bool {
            self.dobos
        }
        fn register(&self, _: Shortcut) -> bool {
            self.registers.set(self.registers.get() + 1);
            true
        }
        fn unregister(&self, _: Shortcut) {
            self.unregisters.set(self.unregisters.get() + 1);
        }
    }

    #[test]
    fn keys_one_of_dobos_shortcuts_holds_are_taken_never_registered_again() {
        // One of Dobo's own shortcuts set to Ctrl+Alt+T: taken (the tray says it), never
        // registered over it, and never freed (it is that shortcut's).
        let dobos = Keys { dobos: true, registers: Cell::new(0), unregisters: Cell::new(0) };
        let mut s = FloatSet::default();
        s.open("A", "picture", 1.0);
        s.set_through("A", true);
        let step = s.key_step();
        let ok = do_step(step, s.key == KeyState::Held, &Global(&dobos));
        s.key_done(step, ok);
        assert_eq!((s.key, dobos.registers.get()), (KeyState::Taken, 0));
        s.release();
        let step = s.key_step();
        do_step(step, s.key == KeyState::Held, &Global(&dobos));
        assert_eq!(dobos.unregisters.get(), 0);
        // Free: registered, then let go.
        let free = Keys { dobos: false, registers: Cell::new(0), unregisters: Cell::new(0) };
        assert!(Global(&free).take());
        Global(&free).free();
        assert_eq!((free.registers.get(), free.unregisters.get()), (1, 1));
    }

    #[test]
    fn a_float_floated_again_isnt_closed_by_its_old_windows_going() {
        let mut s = FloatSet::default();
        s.open("A", "picture", 1.0);
        // Closed: its window going (the fade, then destroyed).
        assert!(s.close("A"));
        s.closing("A");
        assert!(s.is_closing("A"));
        // Floated again once the old window is gone (`open` waits for it)…
        assert!(!s.destroyed("A"), "the old window's going closes nothing");
        assert!(!s.is_closing("A"));
        assert_eq!(s.open("A", "picture", 1.0), Some(2));
        // …and the new one closes with its own window only.
        assert!(s.destroyed("A"), "its window destroyed unasked: closed");
        assert!(s.get("A").is_none());
        assert!(!s.destroyed("A"));
    }

    /// M2 (W8 extra round): "Stop floating" (or the tray's "Close them all") while the window is
    /// being made: that opening no longer stands, its window goes as it is made, and its going
    /// closes nothing; the item floats again after.
    #[test]
    fn a_float_stopped_while_its_window_is_made_leaves_nothing_behind() {
        let mut s = FloatSet::default();
        let first = s.open("A", "picture", 1.0).unwrap();
        assert!(s.stands("A", first));
        // Stopped before its window was made: in the set no more.
        assert!(s.close("A"));
        assert!(!s.stands("A", first));
        // Its window made all the same: refused, and marked going.
        assert!(!s.made("A", first), "the window just made goes");
        assert!(s.is_closing("A"));
        // Floated again at once: a new opening, which the old window's going doesn't close.
        let second = s.open("A", "picture", 1.0).unwrap();
        assert!(!s.stands("A", first) && s.stands("A", second));
        assert!(!s.destroyed("A"), "the old window's Destroyed");
        assert!(s.stands("A", second));
        assert!(s.made("A", second), "its own window stays");
        assert!(!s.is_closing("A"));
        // A failed opening closes only itself, never a newer one.
        s.failed("A", first);
        assert!(s.stands("A", second));
        s.failed("A", second);
        assert!(s.get("A").is_none());
    }

    /// L1 (W8 extra round): a float activated all the same hands the front back: to the window in
    /// front at the press, else the one it took the front from, never twice in a row unpressed.
    #[cfg(windows)]
    #[test]
    fn a_float_activated_all_the_same_hands_the_front_back() {
        use no_activate::back_to;
        assert_eq!(back_to(11, true, 22, 0), 11, "the press came first");
        assert_eq!(back_to(11, false, 22, 9_999), 22, "a press long ago: the one deactivated");
        assert_eq!(back_to(0, true, 22, 9_999), 22, "WebView2 answered the press: the one deactivated");
        assert_eq!(back_to(0, false, 22, 100), 0, "just handed back: no tug of war");
        assert_eq!(back_to(0, false, 0, 9_999), 0, "none known");
    }

    #[test]
    fn feeds_are_numbered_so_the_page_keeps_the_newest() {
        let mut s = FloatSet::default();
        assert_eq!(s.stamp("A", json!({ "id": "A" })), None, "no such float");
        s.open("A", "picture", 1.0);
        assert_eq!(s.stamp("A", json!({ "id": "A", "gone": false })), Some(json!({ "id": "A", "gone": false, "seq": 1 })));
        assert_eq!(s.stamp("A", json!({ "id": "A", "gone": true })).unwrap()["seq"], 2);
        assert_eq!(s.get("A").unwrap().feed.as_ref().unwrap()["seq"], 2, "kept for its hello, numbered");
        // Floated again: counted again from its own first.
        s.close("A");
        s.open("A", "picture", 1.0);
        assert_eq!(s.stamp("A", json!({})).unwrap()["seq"], 1);
    }

    #[test]
    fn strokes_travel_only_when_they_changed() {
        let mut s = FloatSet::default();
        s.open("Z", "zone", 1.0);
        let zone = |a: Value, b: Value| json!({ "id": "Z", "kind": "zone", "gone": false, "zone": { "pictures": [a, b] } });
        // The first feed: every stroke sent, each said to come in it.
        let out = s.stamp("Z", zone(json!({ "id": "P", "ink": "data:A" }), json!({ "id": "Q" }))).unwrap();
        assert_eq!(out["zone"]["pictures"][0], json!({ "id": "P", "ink": "data:A", "inkSeq": 1 }));
        assert_eq!(out["zone"]["pictures"][1], json!({ "id": "Q" }), "no strokes, nothing said");
        // The board says P's are the same: filled in for its hello, left out for its page.
        let out = s.stamp("Z", zone(json!({ "id": "P", "inkSame": true }), json!({ "id": "Q", "ink": "data:B" }))).unwrap();
        assert_eq!(out["zone"]["pictures"][0], json!({ "id": "P", "inkSeq": 1 }), "the page keeps the URL it has");
        assert_eq!(out["zone"]["pictures"][1], json!({ "id": "Q", "ink": "data:B", "inkSeq": 2 }));
        let kept = &s.get("Z").unwrap().feed.as_ref().unwrap()["zone"]["pictures"];
        assert_eq!(kept[0], json!({ "id": "P", "ink": "data:A", "inkSeq": 1 }), "kept whole for a hello");
        // The same string sent again (a board loaded again): still not sent on.
        let out = s.stamp("Z", zone(json!({ "id": "P", "ink": "data:A" }), json!({ "id": "Q", "ink": "data:C" }))).unwrap();
        assert_eq!(out["zone"]["pictures"][0], json!({ "id": "P", "inkSeq": 1 }));
        assert_eq!(out["zone"]["pictures"][1], json!({ "id": "Q", "ink": "data:C", "inkSeq": 3 }), "changed: sent");
        // Erased: gone from the kept feed; said the same later with none kept, left out (never
        // another picture's, never a number from the board).
        s.stamp("Z", zone(json!({ "id": "P" }), json!({ "id": "Q", "inkSame": true })));
        let out = s.stamp("Z", zone(json!({ "id": "P", "inkSame": true, "inkSeq": 1 }), json!({ "id": "Q", "inkSame": true }))).unwrap();
        assert_eq!(out["zone"]["pictures"][0], json!({ "id": "P" }));
        assert_eq!(out["zone"]["pictures"][1], json!({ "id": "Q", "inkSeq": 3 }));
        assert_eq!(s.get("Z").unwrap().feed.as_ref().unwrap()["zone"]["pictures"][1]["ink"], "data:C");
        // A picture's own float the same way.
        s.open("P", "picture", 1.0);
        s.stamp("P", json!({ "id": "P", "picture": { "id": "P", "ink": "data:A" } }));
        let out = s.stamp("P", json!({ "id": "P", "picture": { "id": "P", "ink": "data:A", "w": 2 } })).unwrap();
        assert_eq!(out["picture"], json!({ "id": "P", "w": 2, "inkSeq": 1 }));
        assert_eq!(s.get("P").unwrap().feed.as_ref().unwrap()["picture"]["ink"], "data:A");
        // A gone item has no pictures: nothing to do.
        assert_eq!(s.stamp("P", json!({ "id": "P", "gone": true })).unwrap(), json!({ "id": "P", "gone": true, "seq": 3 }));
    }

    #[test]
    fn keys_dobos_own_shortcut_lets_go_of_are_taken_then() {
        let mut s = FloatSet::default();
        let dobos = Fake { free: false, takes: Cell::new(0), frees: Cell::new(0) };
        let keys = Fake { free: true, takes: Cell::new(0), frees: Cell::new(0) };
        s.open("A", "picture", 1.0);
        s.set_through("A", true);
        // Dobo's "open or hide" holds Ctrl+Alt+T: found in use, the tray is the way back.
        sync_keys(&mut s, &dobos);
        assert_eq!(s.key, KeyState::Taken);
        sync_keys(&mut s, &keys);
        assert_eq!((keys.takes.get(), s.key), (0, KeyState::Taken), "never asked again by itself");
        // Moved to other keys: asked again, taken at once.
        assert!(s.keys_let_go());
        sync_keys(&mut s, &keys);
        assert_eq!(s.key, KeyState::Held, "Ctrl+Alt+T turns click-through off again");
        assert!(!s.keys_let_go(), "held, or off: nothing to ask");
        // No float letting clicks through: left off.
        s.set_through("A", false);
        sync_keys(&mut s, &keys);
        assert!(!s.keys_let_go());
        assert_eq!(s.key, KeyState::Off);
    }

    #[test]
    fn edges_are_read_as_the_page_names_them() {
        assert_eq!(Edge::parse("SouthEast"), Some(Edge::SouthEast));
        assert_eq!(Edge::parse("North"), Some(Edge::North));
        assert_eq!(Edge::parse("Up"), None);
        assert_eq!(Edge::SouthWest.sides(), (true, false, false, true));
    }

    #[test]
    fn moving_a_float_follows_the_cursor_its_size_kept() {
        let d = Drag { edge: None, from: (500, 400), rect: [100, 100, 320, 220], aspect: Some(1.5), margin: 10, min: (160, 120), long_min: 140, scale: 1.0 };
        assert_eq!(d.to((530, 380)), [130, 80, 320, 220]);
        assert_eq!(d.to((500, 400)), d.rect);
    }

    /// L2 (W8 extra round): carried onto a screen of another scale, Windows resizes the window on
    /// the way; the drag goes on from there, the cursor still where it held the window.
    #[test]
    fn a_float_moved_onto_a_screen_of_another_scale_stays_under_the_cursor() {
        // A 480 px float on a 150 % screen, held 400 px from its left (5/6 of its width).
        let d = Drag { edge: None, from: (1400, 300), rect: [1000, 200, 480, 360], aspect: Some(4.0 / 3.0), margin: 15, min: (240, 180), long_min: 210, scale: 1.5 };
        // Over the 100 % screen: Windows made it 320 × 240.
        let next = d.rescaled(1.0, (320, 240)).expect("a new scale");
        let cursor = (2100, 320);
        let r = next.to(cursor);
        assert_eq!((r[2], r[3]), (320, 240), "the new size kept");
        assert_eq!(cursor.0 - r[0], 267, "held at 5/6 of its width still (not 400 px, past its right edge)");
        assert_eq!(cursor.1 - r[1], 67, "and 100/360 of its height");
        assert_eq!((next.margin, next.min, next.long_min, next.scale), (10, (160, 120), 140, 1.0), "sizes at the new scale");
        // Moving on, on the same screen: nothing to change.
        assert_eq!(next.rescaled(1.0, (320, 240)), None);
        // A resize under way, or nothing sound: as it was.
        assert_eq!(Drag { edge: Some(Edge::East), ..d }.rescaled(1.0, (320, 240)), None);
        assert_eq!(d.rescaled(f64::NAN, (320, 240)), None);
        assert_eq!(d.rescaled(1.0, (0, 240)), None);
    }

    #[test]
    fn sizing_a_float_keeps_its_items_shape() {
        // An item of 300 × 200 (3:2) and its 10 px margin.
        let r = [100, 100, 320, 220];
        let s = |e, dx, dy| sized(r, e, dx, dy, Some(1.5), 10, (160, 120), 140);
        // A side sets its length, the other follows, about its middle; the opposite side held.
        assert_eq!(s(Edge::East, 150, 0), [100, 50, 470, 320]);
        assert_eq!(s(Edge::West, -150, 999), [-50, 50, 470, 320]);
        assert_eq!(s(Edge::South, 0, 100), [25, 100, 470, 320]);
        assert_eq!(s(Edge::North, 0, -100), [25, 0, 470, 320]);
        // A corner: the bigger of the two, the opposite corner held.
        assert_eq!(s(Edge::SouthEast, 150, 10), [100, 100, 470, 320]);
        assert_eq!(s(Edge::NorthWest, 10, -100), [-50, 0, 470, 320]);
        // The item keeps its shape whatever the window was (a kept one, an older shape).
        let odd = sized([0, 0, 520, 220], Edge::East, 0, 0, Some(1.5), 10, (160, 120), 140);
        assert!(((odd[2] - 20) as f64 / (odd[3] - 20) as f64 - 1.5).abs() < 0.01, "{odd:?}");
        // Never under its long side's least; a thin item then in the smallest window.
        let small = s(Edge::SouthEast, -1000, -1000);
        assert_eq!(small, [100, 100, 160, 120], "item 140 × 93, the window 160 × 120");
        let thin = sized([0, 0, 1020, 120], Edge::East, -2000, 0, Some(10.0), 10, (160, 120), 140);
        assert_eq!(thin, [0, 0, 160, 120]);
        // No shape known (a gone card): sized freely, never under the smallest window.
        assert_eq!(sized(r, Edge::SouthEast, 50, -10, None, 10, (160, 120), 140), [100, 100, 370, 210]);
        assert_eq!(sized(r, Edge::NorthWest, 500, 500, None, 10, (160, 120), 140), [260, 200, 160, 120]);
        assert_eq!(sized(r, Edge::East, 30, 0, Some(f64::NAN), 10, (160, 120), 140), [100, 100, 350, 220]);
    }

    /// M1 (W8 extra round): a window held at its least (or kept for an older shape) is bigger
    /// than its item; sizing goes from the item as drawn, so pressing an edge moves nothing.
    #[test]
    fn sizing_a_float_held_at_its_least_starts_from_its_item() {
        // A 1:2 item at its least: 70 × 140 in a 160 × 160 window.
        let least = [0, 0, 160, 160];
        for e in [Edge::SouthEast, Edge::East, Edge::South, Edge::NorthWest, Edge::West] {
            assert_eq!(sized(least, e, 0, 0, Some(0.5), 10, (160, 120), 140), least, "{e:?} pressed, not moved: no change");
        }
        // Grown by its corner: the item by the mouse's move (the bigger of the two), not doubled.
        assert_eq!(sized(least, Edge::SouthEast, 10, 10, Some(0.5), 10, (160, 120), 140), [0, 0, 160, 180], "item 80 × 160");
        // A tall screenshot (1080 × 8000), freshly floated: item ≈ 84 × 624 in a 160 × 644 window.
        let a = 1080.0 / 8000.0;
        let tall = [0, 0, 160, 644];
        let r = sized(tall, Edge::East, 1, 0, Some(a), 10, (160, 120), 140);
        assert!(r[3] > 644 && r[3] < 660, "a pixel to the right grows it a few pixels, not to ≈ 1064: {r:?}");
        assert_eq!(sized(tall, Edge::SouthEast, 0, 0, Some(a), 10, (160, 120), 140)[3], 644);
        // A panorama under 100 px tall, by its bottom edge.
        let pano = [0, 0, 420, 120];
        assert_eq!(sized(pano, Edge::South, 0, 0, Some(5.0), 10, (160, 120), 140), pano);
    }

    #[test]
    fn a_float_is_wrapped_round_its_item_again() {
        let area = (0, 0, 1920, 1040);
        // A 3:2 item turned a quarter (2:3) at the same scale: the window wraps it, about its middle.
        assert_eq!(refit([100, 100, 320, 220], (200.0, 300.0), 10, area, (160, 120), 140), [150, 50, 220, 320]);
        // No bigger than the screen (its shape kept), moved in whole.
        let big = refit([0, 0, 320, 220], (4000.0, 2000.0), 10, area, (160, 120), 140);
        assert_eq!(big, [0, 0, 1920, 970]);
        // Too small: its long side grown to the least.
        assert_eq!(refit([500, 500, 320, 220], (70.0, 35.0), 10, area, (160, 120), 140), [580, 550, 160, 120]);
        // Nothing sound: as it was.
        assert_eq!(refit([1, 2, 3, 4], (0.0, 10.0), 10, area, (160, 120), 140), [1, 2, 3, 4]);
    }

    #[test]
    fn a_kept_window_keeps_its_size_as_seen_when_the_scale_changed() {
        let k = Kept { x: 100, y: 100, w: 400, h: 300, opacity: 1.0, at: 0, scale: 1.0 };
        assert_eq!(rescaled(&k, 1.5), [0, 25, 600, 450]);
        assert_eq!(rescaled(&k, 1.0), [100, 100, 400, 300]);
        assert_eq!(rescaled(&Kept { scale: 0.0, ..k }, 2.0), [100, 100, 400, 300], "its scale not known: as kept");
    }

    /// H1 (W8 audit): a float is shown with Win32, so any of tao's window-flag setters would
    /// hide it. Its click-through, place and size go through `set_through` and `place` alone.
    #[test]
    fn no_tao_flag_setter_on_a_float() {
        let src = include_str!("float.rs");
        let code = &src[..src.find(&["\n", "mod tests {"].concat()).unwrap()];
        let setters = ["set_ignore_cursor_events", "set_always_on_top", "set_always_on_bottom", "set_resizable", "set_focusable", "set_decorations", "set_visible", "set_skip_taskbar", "set_maximizable", "set_minimizable", "set_closable", "set_fullscreen", "set_shadow", "show", "hide", "set_focus"];
        let mut prev = "";
        for line in code.lines() {
            // (Not Windows: no trap there.)
            if !prev.contains("cfg(not(windows))") {
                for s in setters {
                    assert!(!line.contains(&[".", s, "("].concat()), "a tao flag setter on a float: {line}");
                }
            }
            prev = line;
        }
    }

    #[test]
    fn the_release_keys_are_ctrl_alt_t() {
        assert!(is_release(&Shortcut::from_str("Ctrl+Alt+T").unwrap()));
        assert!(is_release(&Shortcut::from_str("Control+Alt+KeyT").unwrap()));
        assert!(!is_release(&Shortcut::from_str("Ctrl+Shift+T").unwrap()));
    }

    #[test]
    fn a_page_is_told_its_floats_state() {
        let mut s = FloatSet::default();
        s.open("A", "picture", 1.0);
        s.set_through("A", true);
        s.key = KeyState::Taken;
        assert_eq!(now_of(&s, "A"), FloatNow { id: "A".into(), through: true, taken: true, keys: RELEASE_KEYS });
        assert!(!now_of(&s, "B").through);
    }
}
