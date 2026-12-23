// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its plan: seven stations along a Then thread, in the order of a first
// visit (the other side of your board → move around → your tools → pictures and their bar → the
// pencil on them → Then threads and Up next → back to the columns), and an eighth once there are
// pages (a note pulled longer to read its page there, a double-click to write: before Back). For each: what it sits beside
// (a thing of the wall, in world space, or a control on the glass), whether it brings a sample of
// its kind when the wall has none (held in memory, never saved), whether the ghost hand shows a
// gesture once, and its words. Nothing here touches the page. (Spec: design/wall-tour/DESIGN.md.)
import type { Key } from "./i18n.svelte";

export const WALL_STEPS = ["side", "move", "tools", "pics", "pencil", "threads", "long", "back"] as const;
export type WallStepId = (typeof WALL_STEPS)[number];
/** The stations of a run: "long" only once a first page exists anywhere (before that, a note on a
 * Wall can't be pulled longer: M6). Its place never moves the others' (the samples name theirs by
 * number). */
export const wallSteps = (pages: boolean): readonly WallStepId[] => (pages ? WALL_STEPS : WALL_STEPS.filter((s) => s !== "long"));

/** What a station sits beside: the board's notes, the zoom by the "?", the dock, a picture (its
 * bar out), a Then thread and its Up next note, or Back and the Columns · Wall switch. */
export type Beside = "notes" | "zoom" | "dock" | "picture" | "thread" | "switch";

/** Where a station is drawn: on the wall (world space: it moves with the camera, which glides to
 * frame it with its thing) or on the glass (pinned by a control that never moves; the route
 * still runs through it). */
export type Layer = "world" | "glass";

/** The sample a station brings when the wall has none of its kind (wallTour's layer, in memory):
 * a note, a picture, or two notes threaded Then (the first done, the next woken). */
export type SampleKind = "note" | "picture" | "thread";

/** The ghost hand's gesture, shown once (C's hand): a drag with the right button, or the pen
 * ringing a detail. */
export type Hand = "pan" | "pencil";

/** A keycap in a step's words: keys named by keysText ("Esc" → « Échap »), or words of their
 * own ("Ctrl+wheel" → « Ctrl+molette »). */
export type Cap = { keys: string } | { word: Key };

export interface WallStep {
  beside: Beside;
  layer: Layer;
  sample: SampleKind | null;
  hand: Hand | null;
  title: Key;
  /** One sentence or two; its keycaps are placeholders, filled from `caps`. */
  text: Key;
  /** The same for someone whose wheel zooms the wall (Settings › The Wall): said instead. */
  zoomText?: Key;
  caps: Readonly<Record<string, Cap>>;
}

export const WALL_PLAN: Readonly<Record<WallStepId, WallStep>> = {
  side: {
    beside: "notes",
    layer: "world",
    sample: "note",
    hand: null,
    title: "The other side of your board",
    text: "The same notes, live: tick a task here and it’s ticked in the columns too. Notes from other boards can visit, their path over their title.",
    caps: {},
  },
  move: {
    beside: "zoom",
    layer: "glass",
    sample: null,
    hand: "pan",
    title: "Move around",
    text: "The wheel moves the view and {zoom} zooms. Hold the right button and drag to go anywhere; {fit} shows the whole wall.",
    zoomText: "The wheel zooms. Hold the right button and drag to go anywhere; {fit} shows the whole wall.",
    caps: { zoom: { word: "Ctrl+wheel" }, fit: { keys: "Shift+1" } },
  },
  tools: {
    beside: "dock",
    layer: "glass",
    sample: null,
    hand: null,
    title: "Your tools",
    text: "Each has its key. Words and zones go straight on the paper: {words} to write, {zone} for a zone round what’s selected.",
    caps: { words: { keys: "T" }, zone: { keys: "Z" } },
  },
  pics: {
    beside: "picture",
    layer: "world",
    sample: "picture",
    hand: null,
    title: "Pictures, with their own tools",
    text: "Paste or drop them on the wall. Select one for its bar: actual size, turn, flip, crop, grey, see-through, and Float on top, over your other apps.",
    caps: {},
  },
  pencil: {
    beside: "picture",
    layer: "world",
    sample: "picture",
    hand: "pencil",
    title: "Mark them up",
    text: "{pencil} takes the pencil: draw on a picture as on a print, and the strokes move with it. {eraser} is the eraser.",
    caps: { pencil: { keys: "D" }, eraser: { keys: "E" } },
  },
  threads: {
    beside: "thread",
    layer: "world",
    sample: "thread",
    hand: null,
    title: "Then, up next",
    text: "Point at a note, then drag from one of its dots to another note: a Then thread. Once the first note is done, the next one wakes, Up next.",
    caps: {},
  },
  long: {
    beside: "notes",
    layer: "world",
    sample: "note",
    hand: null,
    title: "Its page, on the wall",
    text: "Pull a note’s bottom edge down and its page shows here, to read and tick. Double-click its words to write.",
    caps: {},
  },
  back: {
    beside: "switch",
    layer: "glass",
    sample: null,
    hand: null,
    title: "Back to the columns",
    text: "After the tour, ‹\u00a0Back, {esc} or {turn} turns the board over again. Find this tour in the {help} menu.",
    caps: { esc: { keys: "Esc" }, turn: { keys: "Ctrl+Shift+W" }, help: { keys: "?" } },
  },
};

/** The words of the samples a station brings (wallTour's layer; t() at the moment they show, so
 * they follow the language). */
export const SAMPLE_WORDS = {
  /** The note done (its tasks ticked), threaded Then to the next. */
  first: { title: "Plan the shoot", lines: ["Book the studio", "Choose the lights"] },
  /** The next note, woken Up next. */
  next: { title: "Shoot day", lines: ["Set up the lights", "Take the first shots"] },
  /** Words: a heading and a line. */
  words: ["Ideas", "Late-day light, by the glass roof."],
  zone: "Mood",
  /** The sample picture's name, for a screen reader. */
  picture: "Sample picture",
} as const satisfies {
  first: { title: Key; lines: readonly Key[] };
  next: { title: Key; lines: readonly Key[] };
  words: readonly Key[];
  zone: Key;
  picture: Key;
};

// ---- A step's words with their keycaps ----

/** Where a keycap goes in a step's words, as t() fills them (it never touches these). */
export const CAP_MARK = "\u2063";
/** A placeholder's stand-in: the keycap's number between two marks. */
export const capMark = (k: number) => `${CAP_MARK}${k}${CAP_MARK}`;
/** A piece of a step's words: plain words, or a keycap with what is glued after it (the full
 * stop, a comma: kept on its line with it). */
export type Piece = { text: string } | { cap: string; glue: string };
/** A step's words, filled with each keycap's mark (`capMark(k)` for `caps[k]`), cut into pieces. */
export function capPieces(filled: string, caps: readonly string[]): Piece[] {
  const out: Piece[] = [];
  const re = new RegExp(`${CAP_MARK}(\\d+)${CAP_MARK}`, "g");
  let last = 0;
  for (let m = re.exec(filled); m; m = re.exec(filled)) {
    if (m.index > last) out.push({ text: filled.slice(last, m.index) });
    const after = m.index + m[0].length;
    const glue = filled.slice(after).match(new RegExp(`^[^\\s${CAP_MARK}]*`))?.[0] ?? "";
    out.push({ cap: caps[Number(m[1])] ?? "", glue });
    last = after + glue.length;
    re.lastIndex = last;
  }
  if (last < filled.length) out.push({ text: filled.slice(last) });
  return out;
}

// ---- Where each station goes (T1, the engine) ----
// All of it is plain geometry on the wall's own units (world px, wallGeo.ts), worked out as a
// station is reached, never measured at mount. A station is drawn at the screen's size wherever
// the camera is (it is the tour's card, read as one), so its size in world px is its size in
// screen px over the zoom it is shown at.

/** A station's width (screen px; DESIGN: 300–340, the foot's three buttons and seven dots fit in
 * French too). */
export const STATION_W = 340;
/** Between a station and the thing it is about (screen px). */
export const STATION_GAP = 28;
/** Docked or narrow, the station is a sheet over the dock, this far from the stage's edges. */
export const SHEET_M = 12;
/** A station frames its thing at no more than 100 % and no less than 50 % (the last step's whole
 * route excepted). */
export const ZOOM_LO = 0.5;
export const ZOOM_HI = 1;
/** A station's far form: a small ticked chip, this tall (screen px). */
export const CHIP_H = 34;
/** The route's point in a station or its chip, from its top-left corner (screen px): under the
 * chip's tick, so the thread goes in under the card and comes out of the chip. */
export const PIN = { x: 18, y: 17 } as const;
/** How far from the stage's edges framing keeps (screen px). */
export const ROOM_M = 24;

export interface Pt {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Cam {
  x: number;
  y: number;
  zoom: number;
}

/** A station's height (screen px) for its words, before it is drawn: its title, its lines at
 * about 7.1 px a character (14 px type; keycaps count a little wider), its foot. Generous rather
 * than short: framing keeps it whole either way. */
export function stationH(title: string, text: string, w = STATION_W): number {
  const inner = w - 35;
  const titleLines = Math.max(1, Math.ceil((title.length * 9.6) / (inner - 32)));
  const lines = Math.max(1, Math.ceil((text.length * 7.3) / inner));
  return 16 + titleLines * 23 + 6 + lines * 21 + 16 + 30 + 12 + 3;
}

const area = (b: Rect) => Math.max(0, b.w) * Math.max(0, b.h);
/** The part of `a` inside `b` (empty: w or h 0). */
function inter(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}
/** The smallest box round all these. */
export function around(list: readonly Rect[]): Rect | null {
  if (!list.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of list) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const grow = (b: Rect, by: number): Rect => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });
/** `a` holds all of `b`. */
const holds = (a: Rect, b: Rect) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
const meet = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const mid = (b: Rect): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const clampZ = (z: number) => Math.min(ZOOM_HI, Math.max(ZOOM_LO, z));

/** A world point as a stage point, and back. */
export const onStage = (c: Cam, p: Pt): Pt => ({ x: p.x * c.zoom + c.x, y: p.y * c.zoom + c.y });
export const onWorld = (c: Cam, p: Pt): Pt => ({ x: (p.x - c.x) / c.zoom, y: (p.y - c.y) / c.zoom });
/** The world box the stage's box `r` shows. */
export const worldBox = (c: Cam, r: Rect): Rect => ({ x: (r.x - c.x) / c.zoom, y: (r.y - c.y) / c.zoom, w: r.w / c.zoom, h: r.h / c.zoom });
/** The stage box a world box shows at. */
export const stageBox = (c: Cam, b: Rect): Rect => ({ x: b.x * c.zoom + c.x, y: b.y * c.zoom + c.y, w: b.w * c.zoom, h: b.h * c.zoom });

/** The room a station frames in (stage px): `ROOM_M` in from the stage's edges, clear of what
 * takes its bottom (the dock: `bottom`) and, docked, of the sheet (`sheet`: its height). */
export function roomOf(stage: { w: number; h: number }, bottom: number, sheet = 0, sheetTop = false): Rect {
  const m = ROOM_M;
  const top = sheetTop && sheet ? sheet + SHEET_M : 0;
  const low = sheet && !sheetTop ? sheet + SHEET_M : Math.max(0, bottom - m);
  return { x: m, y: m + top, w: Math.max(1, stage.w - 2 * m), h: Math.max(1, stage.h - 2 * m - top - low) };
}

export type Side = "right" | "left" | "below" | "above";
const SIDES: readonly Side[] = ["right", "left", "below", "above"];

/** Where a station goes on the wall beside its thing `t` (world px), and the camera that frames
 * both: on the side with free room (right, left, below, above, in that order of liking, as the
 * quick tour's placeBubble), the zoom kept where it is when it may be (50–100 %), else as near it
 * as both fit in `room` (stage px). `others`: the boxes it should keep off (the wall's things, the
 * samples). A camera that already shows both stays as it is: the tour moves only when it must.
 * `fits`: both show whole; `free`: it lies on nothing. */
export function placeStation(t: Rect, sw: number, sh: number, cam: Cam, room: Rect, others: readonly Rect[], from: Pt | null = null): { cam: Cam; at: Pt; side: Side; fits: boolean; free: boolean } {
  const z0 = clampZ(cam.zoom);
  const g = STATION_GAP;
  // (Only what a place tried may meet: a heavy wall's far cards are never looked at.)
  const reach = grow(t, (Math.max(sw, sh) * 1.5 + g + 300) / ZOOM_LO);
  const close = others.filter((o) => meet(o, reach));
  // (The highest zoom each side lets both fit at, its station's box there.)
  const zMax = (s: Side) =>
    s === "right" || s === "left" ? Math.min((room.w - g - sw) / Math.max(1, t.w), room.h / Math.max(1, t.h), sh <= room.h ? Infinity : 0) : Math.min((room.h - g - sh) / Math.max(1, t.h), room.w / Math.max(1, t.w), sw <= room.w ? Infinity : 0);
  // (Along its side: lined up with the thing's start (the liked place), its end, its middle, or
  // half past either end, so a side taken where it lines up may still have room a little along.)
  const SLIDES = [0, 1, 0.5, -0.5, 1.5] as const;
  const boxAt = (s: Side, z: number, f: number): Rect => {
    const w = sw / z;
    const h = sh / z;
    const gw = g / z;
    // (How far along: 0 lined up with its start, 1 with its end.)
    const ax = t.x + f * (t.w - w);
    const ay = t.y + f * (t.h - h);
    const along = (a: number, lo: number, len: number, size: number) => (f === -0.5 ? lo - size / 2 : f === 1.5 ? lo + len - size / 2 : a);
    if (s === "right") return { x: t.x + t.w + gw, y: along(ay, t.y, t.h, h), w, h };
    if (s === "left") return { x: t.x - gw - w, y: along(ay, t.y, t.h, h), w, h };
    if (s === "below") return { x: along(ax, t.x, t.w, w), y: t.y + t.h + gw, w, h };
    return { x: along(ax, t.x, t.w, w), y: t.y - gw - h, w, h };
  };
  const tries = SIDES.flatMap((s, k) => {
    const top = zMax(s);
    const fits = top >= ZOOM_LO;
    const z = fits ? Math.min(z0, top) : ZOOM_LO;
    // (A zone round the thing itself doesn't count: the station sits on its paper beside it.)
    const overOf = (b: Rect) => {
      let over = 0;
      for (const o of close) if (meet(b, o) && !holds(o, t)) over += area(inter(b, o));
      return over;
    };
    // (Moved out from the thing, away from its side, by `d` world px.)
    const out = (b: Rect, d: number): Rect => (s === "right" ? { ...b, x: b.x + d } : s === "left" ? { ...b, x: b.x - d } : s === "below" ? { ...b, y: b.y + d } : { ...b, y: b.y - d });
    return SLIDES.flatMap((f, j) => {
      const b0 = boxAt(s, z, f);
      const over0 = overOf(b0);
      const free = (o: number, b: Rect) => o / Math.max(1, area(b)) < 0.02;
      const at = [{ b: b0, over: over0, j }];
      // (Taken where it lines up: a little further out, past what is in the way (a heading over
      // a picture), while both still show together. Liked less than any place beside it.)
      if (!free(over0, b0))
        for (let d = 24 / z; d <= 260 / z; d += 24 / z) {
          const b = out(b0, d);
          const o = overOf(b);
          if (free(o, b)) {
            at.push({ b, over: o, j: j + 10 });
            break;
          }
        }
      return at.map(({ b, over, j: jj }) => {
        // (From the station before: the nearer, the shorter the route's leg, the fewer things it
        // crosses. Only between sides alike in all else.)
        const near = from ? Math.round(dist(mid(b), from) / 200) : 0;
        // (Slid along or moved out, it must still show with the thing in the room together.)
        const u = around([t, b])!;
        const shows = u.w * z <= room.w + 0.5 && u.h * z <= room.h + 0.5;
        return { s, k, j: jj, z, b, fits: fits && (jj === 0 || shows), free: free(over, b), over, near };
      });
    });
  });
  // (Fitting first, then free of other things (else the least over them), then the nearest the
  // zoom it is at (in 5 % steps), then lined up before slid along, then the order of liking.)
  tries.sort((a, b) => +b.fits - +a.fits || +b.free - +a.free || (a.free ? 0 : a.over - b.over) || Math.round(b.z * 20) - Math.round(a.z * 20) || +(a.j >= 10) - +(b.j >= 10) || +(a.j > 0) - +(b.j > 0) || a.near - b.near || a.k - b.k || a.j - b.j);
  const best = tries[0];
  const z = best.z;
  const st = best.b;
  const u = around([t, st])!;
  // (Already in view at this zoom, the station and its thing: the camera stays.)
  const inView = (c: Cam, b: Rect) => {
    const s = stageBox(c, b);
    return s.x >= room.x - 0.5 && s.y >= room.y - 0.5 && s.x + s.w <= room.x + room.w + 0.5 && s.y + s.h <= room.y + room.h + 0.5;
  };
  if (Math.abs(cam.zoom - z) < 1e-6 && inView(cam, u)) return { cam, at: { x: st.x, y: st.y }, side: best.s, fits: true, free: best.free };
  // Both in the room's middle; when they can't both fit, the station whole and as much of its
  // thing as there is room for beside it.
  const c = mid(u);
  let to: Cam = { x: room.x + room.w / 2 - c.x * z, y: room.y + room.h / 2 - c.y * z, zoom: z };
  const s = stageBox(to, st);
  let dx = 0;
  let dy = 0;
  if (s.x < room.x) dx = room.x - s.x;
  else if (s.x + s.w > room.x + room.w) dx = room.x + room.w - (s.x + s.w);
  if (s.y < room.y) dy = room.y - s.y;
  else if (s.y + s.h > room.y + room.h) dy = room.y + room.h - (s.y + s.h);
  to = { ...to, x: to.x + dx, y: to.y + dy };
  return { cam: to, at: { x: st.x, y: st.y }, side: best.s, fits: best.fits, free: best.free };
}

// ---- The picture's own bar (the picture step: it is what the step is about) ----

/** The bar over a picture selected (WallView `picBar`, wallLoose.ts `barSpot`), as it is drawn
 * (screen px): how wide (its words in French too), how tall, and from the picture to its top edge
 * (the outline, the gap, the bar, and what keeps it under the stage's top fade). Narrow, it is
 * the short one. */
export const PIC_BAR = { wide: 520, narrow: 322, over: 62 } as const;
/** Whether the bar shows whole over a sheet (`top`: the sheet's top, its tab's with it, stage px).
 * In a window too short for it, the picture step is its words alone: nothing selected, no bar half
 * under the sheet (audit H2-3). */
export const barClear = (top: number): boolean => top >= ROOM_M + PIC_BAR.over;
/** A picture with its bar over it, at zoom `z` (world px): what the picture step frames and keeps
 * its station off. */
export function withBar(b: Rect, z: number, narrow: boolean): Rect {
  const w = Math.max(b.w + 12 / z, (narrow ? PIC_BAR.narrow : PIC_BAR.wide) / z);
  return { x: b.x - 6 / z, y: b.y - PIC_BAR.over / z, w, h: b.h + PIC_BAR.over / z };
}
/** `placeStation` for a picture with its bar out: the bar is drawn at the screen's size, so its
 * box is worked out again at the zoom found, until the two agree. When they can't all show, the
 * bar and the picture's top do, the station over the rest of it: never over the bar. */
export function placeByBar(b: Rect, sw: number, sh: number, cam: Cam, room: Rect, others: readonly Rect[], from: Pt | null = null) {
  const at = (part: Rect) => {
    let z = clampZ(cam.zoom);
    let r = placeStation(withBar(part, z, false), sw, sh, cam, room, others, from);
    for (let k = 0; k < 4 && Math.abs(r.cam.zoom - z) > 1e-3; k++) {
      // (Never back up: between two zooms, the lower one shows both.)
      z = Math.min(z, r.cam.zoom);
      r = placeStation(withBar(part, z, false), sw, sh, { ...cam, zoom: Math.min(cam.zoom, z) }, room, others, from);
    }
    return r;
  };
  let r = at(b);
  for (const k of [0.6, 0.35]) {
    if (r.fits) break;
    const part = at({ ...b, h: b.h * k });
    if (part.fits) r = part;
  }
  return r;
}

// ---- Short windows, and the sheet ----

/** The tab over a station (screen px, with its gap), kept on the stage too. */
export const TAB_H = 23;
/** Under this much stage (screen px) a station is drawn tight: closer margins, so its title, its
 * × and its foot all show. */
export const TIGHT_H = 250;
/** The least a station may be (screen px): its title, one line and its foot (tight: 8 px less
 * round them). */
export const STATION_MIN = 112;
/** The least room over a sheet (screen px) the last step's whole wall is shown in: under it, it
 * would be a stamp with no thread to see, so the view stays where the step before had it (audit
 * H2-4). */
export const WHOLE_MIN = 160;
/** The widest a sheet is drawn on a wide stage (screen px). */
export const SHEET_W = 720;

/** How the stations are drawn on this stage: a sheet over the dock (docked or narrow, and on any
 * stage too short for a station over the dock), tight or not, and how wide. `tallest`: the
 * tallest station beside its thing (screen px); `bottom`: what the dock takes. */
export function stationForm(stage: { w: number; h: number }, narrow: boolean, bottom: number, tallest: number): { sheet: boolean; tight: boolean; w: number } {
  const low = Math.max(SHEET_M, bottom);
  // (Beside the picture's bar, or over it with some of the picture: the room the picture step takes.)
  const besideBar = stage.w >= 2 * ROOM_M + PIC_BAR.wide + STATION_GAP + STATION_W;
  const sheet = narrow || stage.h < TAB_H + SHEET_M + tallest + low || (!besideBar && stage.h < ROOM_M + tallest + STATION_GAP + PIC_BAR.over + 48 + low);
  if (!sheet) return { sheet, tight: false, w: STATION_W };
  return { sheet, tight: stage.h < TIGHT_H, w: Math.max(200, Math.min(narrow ? Infinity : SHEET_W, stage.w - 2 * SHEET_M)) };
}

/** Where a sheet goes (stage px) and how tall it may be: over the dock when it fits there; else
 * over the dock itself, at the stage's foot (`low`), never past the stage's top with its tab; its
 * words scroll when even that is too short (`h` under `sh`). `top`: the dock's own step, at the
 * stage's top, clear of the dock and its keys (`keys` px over it) when there is room. */
export function sheetPlace(stage: { w: number; h: number }, form: { w: number; tight: boolean }, sh: number, bottom: number, top = false, keys = 34): { at: Pt; h: number; low: boolean } {
  const m = form.tight ? 8 : SHEET_M;
  const x = Math.round((stage.w - form.w) / 2);
  // (Tight, its tab isn't drawn: its room is the words'.)
  const head = m + (form.tight ? 0 : TAB_H - 1);
  const over = Math.max(SHEET_M, bottom - 4);
  if (top) {
    const room = stage.h - over - keys - head;
    if (room >= Math.min(sh, STATION_MIN + 42)) return { at: { x, y: head }, h: Math.min(sh, room), low: false };
  } else if (stage.h - over - sh >= head) return { at: { x, y: stage.h - over - sh }, h: sh, low: false };
  const h = Math.max(Math.min(sh, STATION_MIN), Math.min(sh, stage.h - m - head));
  return { at: { x, y: Math.max(form.tight ? 2 : head, stage.h - m - h) }, h, low: true };
}

/** A station on the glass by a control (stage px; `r`: the control's box, in the stage's px):
 * "above" it, its right edges lined up (the zoom at the corner); "left" of it, their feet lined
 * up (the dock), else above it; "below" it, their left edges lined up (the switch over the
 * stage). Kept `m` from the stage's edges, and 22 px under the top for its tab. */
export function besideGlass(r: Rect, sw: number, sh: number, stage: { w: number; h: number }, where: "above" | "left" | "below", m = 16): Pt {
  const cx = (x: number) => Math.max(m, Math.min(stage.w - m - sw, x));
  const cy = (y: number) => Math.max(m + 22, Math.min(stage.h - m - sh, y));
  if (where === "left") {
    const x = r.x - STATION_GAP - sw;
    if (x >= m) return { x, y: cy(r.y + r.h - sh) };
    return { x: cx(r.x + r.w / 2 - sw / 2), y: cy(r.y - STATION_GAP - sh) };
  }
  if (where === "above") return { x: cx(r.x + r.w - sw), y: cy(r.y - 12 - sh) };
  return { x: cx(r.x - 2), y: cy(r.y + r.h + 22 + 12) };
}

/** The camera for the last step: the whole route (its pins, with room right of and under each
 * for its chip) and what the tour brought, in `room` (stage px), never above 100 % (and, unlike
 * the other steps, below 50 % if it must). */
export function routeCamera(pins: readonly Pt[], extra: readonly Rect[], room: Rect, chip = { w: 230, h: CHIP_H }): Cam {
  const c = routeCameraFor(pins, extra, room, chip);
  // (Too far for the chips' names: they fold to their ticks (`COMPACT_Z`), which need less room,
  // so the route may come a little nearer, never as near as their names would need.)
  if (c.zoom >= COMPACT_Z || chip.w <= CHIP_TICK_W) return c;
  const near = routeCameraFor(pins, extra, room, { w: CHIP_TICK_W, h: chip.h });
  return near.zoom < COMPACT_Z ? near : routeCameraFor(pins, extra, room, { w: CHIP_TICK_W, h: chip.h }, COMPACT_Z - 0.005);
}
function routeCameraFor(pins: readonly Pt[], extra: readonly Rect[], room: Rect, chip: { w: number; h: number }, top = 1): Cam {
  const boxes = [...pins.map((p) => ({ x: p.x, y: p.y, w: 1, h: 1 })), ...extra];
  const b = around(boxes);
  if (!b) return { x: room.x, y: room.y, zoom: 1 };
  // (The chips are drawn at the screen's size: room is kept for them round the pins.)
  const w = Math.max(1, room.w - chip.w);
  const h = Math.max(1, room.h - chip.h);
  const zoom = Math.max(0.1, Math.min(top, w / Math.max(1, b.w), h / Math.max(1, b.h)));
  // (A chip reaches PIN left of and above its pin, the rest right of and under it.)
  const c = mid(b);
  return { x: room.x + PIN.x + w / 2 - c.x * zoom, y: room.y + PIN.y + h / 2 - c.y * zoom, zoom };
}

/** One leg of the route, from one station's pin to the next's (world px): a Then thread's soft
 * curve, leaving and arriving level when it goes more across than down, else upright. */
export function leg(a: Pt, b: Pt): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const across = Math.abs(dx) >= Math.abs(dy);
  const k = Math.max(40, Math.hypot(dx, dy) * 0.42);
  const c1 = across ? { x: a.x + Math.sign(dx || 1) * k, y: a.y } : { x: a.x, y: a.y + Math.sign(dy || 1) * k };
  const c2 = across ? { x: b.x - Math.sign(dx || 1) * k, y: b.y } : { x: b.x, y: b.y - Math.sign(dy || 1) * k };
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M${r(a.x)} ${r(a.y)} C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(b.x)} ${r(b.y)}`;
}

/** A path's points (`M x y` then cubic `C` triples, as `leg` and `routeLeg` write them), `n`
 * along each curve. */
export function pathPoints(d: string, n = 24): Pt[] {
  const v = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (v.length < 2) return [];
  const out: Pt[] = [{ x: v[0], y: v[1] }];
  for (let i = 2; i + 5 < v.length; i += 6) {
    const p0 = out[out.length - 1];
    const [x1, y1, x2, y2, x3, y3] = v.slice(i, i + 6);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      out.push({ x: u * u * u * p0.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, y: u * u * u * p0.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3 });
    }
  }
  return out;
}
const inside = (p: Pt, b: Rect) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
/** How much of a path runs over these boxes (world px along it). */
export function overLength(pts: readonly Pt[], boxes: readonly Rect[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) {
    const m = { x: (pts[i - 1].x + pts[i].x) / 2, y: (pts[i - 1].y + pts[i].y) / 2 };
    if (boxes.some((b) => inside(m, b))) n += dist(pts[i - 1], pts[i]);
  }
  return n;
}
/** The smooth curves through these points, as cubics ([from, its handle, the other's, to]): at each
 * bend it goes along the way from the point before to the one after, its curve as long as the
 * stretch it is on (so a short stretch by a long one never kinks or loops). */
function cubics(pts: readonly Pt[]): [Pt, Pt, Pt, Pt][] {
  const way = (i: number): Pt => {
    const p = pts[Math.max(0, i - 1)];
    const q = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.max(1, dist(p, q));
    return { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
  };
  return pts.slice(1).map((q, i) => {
    const p = pts[i];
    const l = dist(p, q) * 0.36;
    const u = way(i);
    const v = way(i + 1);
    return [p, { x: p.x + u.x * l, y: p.y + u.y * l }, { x: q.x - v.x * l, y: q.y - v.y * l }, q];
  });
}
/** They as a path. */
function through(pts: readonly Pt[]): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M${r(pts[0].x)} ${r(pts[0].y)}` + cubics(pts).map(([, u, v, q]) => ` C${r(u.x)} ${r(u.y)} ${r(v.x)} ${r(v.y)} ${r(q.x)} ${r(q.y)}`).join("");
}
/** They as points, about `step` apart. */
function along(pts: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [pts[0]];
  for (const [p, u, v, q] of cubics(pts)) {
    const n = Math.max(6, Math.min(40, Math.ceil(dist(p, q) / step)));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const s = 1 - t;
      const a = s * s * s;
      const b = 3 * s * s * t;
      const c = 3 * s * t * t;
      const d = t * t * t;
      out.push({ x: a * p.x + b * u.x + c * v.x + d * q.x, y: a * p.y + b * u.y + c * v.y + d * q.y });
    }
  }
  return out;
}
/** The points a path's curves go by (its ends with them). */
function knots(d: string): Pt[] {
  const v = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: Pt[] = [{ x: v[0], y: v[1] }];
  for (let i = 6; i + 1 < v.length; i += 6) out.push({ x: v[i], y: v[i + 1] });
  return out;
}

/** The length of the segment `p`–`q` inside `o` (world px). */
function cut(p: Pt, q: Pt, o: Rect): number {
  let t0 = 0;
  let t1 = 1;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  for (const [d, lo, hi] of [
    [dx, o.x - p.x, o.x + o.w - p.x],
    [dy, o.y - p.y, o.y + o.h - p.y],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (lo > 0 || hi < 0) return 0;
      continue;
    }
    t0 = Math.max(t0, Math.min(lo / d, hi / d));
    t1 = Math.min(t1, Math.max(lo / d, hi / d));
    if (t0 >= t1) return 0;
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}
/** The `n` of these boxes nearest the straight way from `a` to `b`. */
function nearest(a: Pt, b: Pt, list: readonly Rect[], n: number): readonly Rect[] {
  if (list.length <= n) return list;
  const len = Math.max(1, dist(a, b));
  const off = (o: Rect) => {
    const m = mid(o);
    const t = Math.max(0, Math.min(1, ((m.x - a.x) * (b.x - a.x) + (m.y - a.y) * (b.y - a.y)) / (len * len)));
    return dist(m, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }) - (o.w + o.h) / 4;
  };
  return list
    .map((o) => ({ o, d: off(o) }))
    .sort((p, q) => p.d - q.d)
    .slice(0, n)
    .map((x) => x.o);
}
// ---- A leg's way round the wall's things ----
// What lies where a leg may go is laid out once on a small grid, as a price for each px along it;
// every way tried is then added up by looking it up, so a heavy wall costs no more than a bare one.
// The way is found by the corners of what is in between, beside a few plain arcs; the best few are
// eased into the softest curve near them, and the cheapest is the thread. (Audits C9, H2-2.)

/** What a px of a leg costs, over its length: on the station's own thing or the picture selected;
 * on a card, a picture, words or a chip; close by one; along a leg drawn before it; off the stage it
 * is first seen on (`away`: a leg whose chip is out of sight there, so it isn't seen yet). */
const PRICE = { hard: 1000, soft: 16, edge: 4, beside: 8, off: 24, away: 3 } as const;
/** The most cells the grid has. */
const CELLS = 40000;
interface Ground {
  from: Pt;
  pad: number;
  /** The grid: its box (world px), a cell's side, its columns and rows, each cell's price (-1:
   * under the station, where nothing of the leg shows). */
  box: Rect;
  cell: number;
  w: number;
  h: number;
  price: Float32Array;
  /** The price past it. */
  off: number;
}
interface Round {
  soft: readonly Rect[];
  hard: readonly Rect[];
  /** How clear of them it stays (world px). */
  pad: number;
  /** The stage it is first seen on. */
  view: Rect | null;
  /** The legs before it, as points. */
  legs: readonly (readonly Pt[])[];
  /** The station it ends under. */
  cover: Rect | null;
}
const cornersOf = (b: Rect): Pt[] => [
  { x: b.x, y: b.y },
  { x: b.x + b.w, y: b.y },
  { x: b.x, y: b.y + b.h },
  { x: b.x + b.w, y: b.y + b.h },
];

/** The grid for a leg from `a` to one of `ends`. A box holding its start doesn't count (a chip's
 * own card, the zone it is on), nor one holding its end, unless that is under the station: there
 * what shows of it still does. */
function layGround(a: Pt, ends: readonly Pt[], r: Round): Ground {
  const { pad, cover } = r;
  const all = around([a, ...ends].map((p) => ({ ...p, w: 0, h: 0 })))!;
  const box = grow(all, Math.hypot(all.w, all.h) * 0.5 + pad * 6);
  const cell = Math.max(pad * 0.35, Math.sqrt((box.w * box.h) / CELLS));
  const w = Math.ceil(box.w / cell);
  const h = Math.ceil(box.h / cell);
  const price = new Float32Array(w * h);
  const each = (b: Rect, put: (i: number) => void) => {
    const x0 = Math.max(0, Math.round((b.x - box.x) / cell));
    const x1 = Math.min(w, Math.round((b.x + b.w - box.x) / cell));
    const y0 = Math.max(0, Math.round((b.y - box.y) / cell));
    const y1 = Math.min(h, Math.round((b.y + b.h - box.y) / cell));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(y * w + x);
  };
  const counts = (o: Rect) => meet(o, box) && !inside(a, grow(o, 2)) && (!!cover || !inside(ends[0], grow(o, 2)));
  for (const o of r.soft)
    if (counts(o)) {
      each(grow(o, pad / 2), (i) => (price[i] = Math.max(price[i], PRICE.edge)));
      each(o, (i) => (price[i] = PRICE.soft));
    }
  for (const o of r.hard) if (counts(o)) each(grow(o, pad / 2), (i) => (price[i] = PRICE.hard));
  // (Not where they leave, or come to, the same chip.)
  const beside = new Uint8Array(w * h);
  for (const l of r.legs)
    for (let i = 1; i < l.length; i++) {
      const n = Math.max(1, Math.ceil(dist(l[i - 1], l[i]) / (pad * 0.7)));
      for (let k = 0; k < n; k++) {
        const p = { x: l[i - 1].x + ((l[i].x - l[i - 1].x) * k) / n, y: l[i - 1].y + ((l[i].y - l[i - 1].y) * k) / n };
        if (dist(p, a) > pad * 3 && (cover || dist(p, ends[0]) > pad * 3)) each(grow({ ...p, w: 0, h: 0 }, pad * 0.9), (j) => (beside[j] = 1));
      }
    }
  for (let i = 0; i < price.length; i++) if (beside[i]) price[i] += PRICE.beside;
  // (Seen from a chip out of sight, the stage reaches to that chip.)
  const here = !r.view || inside(a, r.view);
  const off = !r.view ? 0 : here ? PRICE.off : PRICE.away;
  if (r.view) {
    const on = new Uint8Array(w * h);
    each(here ? r.view : around([r.view, grow({ ...a, w: 0, h: 0 }, pad)])!, (i) => (on[i] = 1));
    for (let i = 0; i < price.length; i++) if (!on[i]) price[i] += off;
  }
  if (cover) each(cover, (i) => (price[i] = -1));
  return { from: a, pad, box, cell, w, h, price, off };
}
function priceAt(g: Ground, x: number, y: number): number {
  const i = Math.floor((x - g.box.x) / g.cell);
  const j = Math.floor((y - g.box.y) / g.cell);
  return i < 0 || j < 0 || i >= g.w || j >= g.h ? g.off : g.price[j * g.w + i];
}

/** What a way costs, what shows of it: its length, what it lies on, and its bends: a thread bends
 * softly, it has no corners, never hooks back on itself and winds as little as it can. Infinity as
 * soon as it is over `most`. */
function costOf(g: Ground, pts: readonly Pt[], most = Infinity): number {
  const { pad } = g;
  let len = 0;
  let paid = 0;
  let turn = 0;
  let sharp = 0;
  let last = 0;
  /** The way gone to each point, and the turn taken by then. */
  const at: number[] = [0];
  const bend: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    const l = dist(p, q);
    if (l < 1e-6) continue;
    const v = priceAt(g, (p.x + q.x) / 2, (p.y + q.y) / 2);
    if (v < 0) continue;
    len += l;
    paid += l * v;
    if (len + paid > most) return Infinity;
    const a = Math.atan2(q.y - p.y, q.x - p.x);
    let d = bend.length ? a - last : 0;
    if (d > Math.PI) d -= 2 * Math.PI;
    else if (d < -Math.PI) d += 2 * Math.PI;
    last = a;
    turn += Math.abs(d);
    sharp += (d * d) / l;
    bend.push((bend.at(-1) ?? 0) + d);
    at.push(len);
  }
  // (The most it turns within `way` px of itself: a hook near, or a hairpin seen from further.)
  const within = (way: number) => {
    let most = 0;
    for (let i = 0, lo = 0; i < bend.length; i++) {
      while (at[i + 1] - at[lo + 1] > way) lo++;
      for (let k = lo; k < i; k++) most = Math.max(most, Math.abs(bend[i] - bend[k]));
    }
    return most;
  };
  const span = Math.max(1, dist(g.from, pts[pts.length - 1]));
  return len + paid + Math.max(0, turn - Math.PI / 2) * span * 0.3 + Math.max(0, within(pad * 3.5) - 1.3) * pad * 60 + Math.max(0, within(pad * 9) - 1.9) * pad * 30 + sharp * pad * pad * 8;
}

/** The cheapest straight stretches from `a` to each end by the corners round `boxes` and round
 * `all` of them together (Dijkstra; each bend costs a little): the points it goes by. */
function roundAbout(g: Ground, a: Pt, ends: readonly Pt[], boxes: readonly Rect[], all: Rect | null): { by: Pt[]; cost: number }[] {
  const { pad } = g;
  const at: Pt[] = [a, ...ends];
  const last = ends.length;
  for (const out of [pad * 0.6, pad * 1.4]) {
    for (const o of boxes)
      for (const p of cornersOf(grow(o, out))) {
        const v = priceAt(g, p.x, p.y);
        if (v >= 0 && v < PRICE.edge && !at.some((q) => dist(p, q) < pad * 0.4)) at.push(p);
      }
    if (!all) continue;
    const u = grow(all, out);
    const sides = [a, ends[0]].flatMap((e) => [
      { x: e.x, y: u.y },
      { x: e.x, y: u.y + u.h },
      { x: u.x, y: e.y },
      { x: u.x + u.w, y: e.y },
    ]);
    for (const p of [...cornersOf(u), ...sides]) if (priceAt(g, p.x, p.y) >= 0) at.push(p);
  }
  const far = at.map(() => Infinity);
  const from = at.map(() => -1);
  const done = at.map(() => false);
  far[0] = 0;
  for (let left = last; left; ) {
    let k = -1;
    for (let i = 0; i < at.length; i++) if (!done[i] && far[i] < Infinity && (k < 0 || far[i] < far[k])) k = i;
    if (k < 0) break;
    done[k] = true;
    if (k >= 1 && k <= last) {
      left--;
      continue;
    }
    const p = at[k];
    for (let i = 1; i < at.length; i++) {
      if (done[i]) continue;
      const l = dist(p, at[i]);
      let c = far[k] + pad * 3;
      // (What is left of it under the station is free: only an end is there.)
      if (i > last && c + l >= far[i]) continue;
      const n = Math.max(1, Math.ceil(l / (g.cell * 1.7)));
      const dx = (at[i].x - p.x) / n;
      const dy = (at[i].y - p.y) / n;
      for (let j = 0; j < n && c < far[i]; j++) {
        const v = priceAt(g, p.x + dx * (j + 0.5), p.y + dy * (j + 0.5));
        if (v >= 0) c += (l / n) * (1 + v);
      }
      if (c >= far[i]) continue;
      far[i] = c;
      from[i] = k;
    }
  }
  return ends.map((b, e) => {
    const by = [b];
    for (let k = from[e + 1]; k > 0; k = from[k]) by.unshift(at[k]);
    return { by: [a, ...by], cost: far[e + 1] };
  });
}

const EIGHT: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0.7, -0.7],
  [-0.7, -0.7],
];
/** A way's bends moved a little at a time, or left out, as long as that costs less. */
function eased(g: Ground, by: readonly Pt[], step: number): { by: readonly Pt[]; cost: number } {
  let v = by;
  let c = costOf(g, along(v, step));
  for (const far of [3, 1.2, 0.5])
    for (let n = 0; n < 4; n++) {
      let moved = false;
      for (let i = 1; i < v.length - 1; i++)
        for (const [x, y] of EIGHT) {
          const u = v.slice();
          u[i] = { x: v[i].x + x * far * g.pad, y: v[i].y + y * far * g.pad };
          const k = costOf(g, along(u, step), c);
          if (k >= c - 1e-3) continue;
          v = u;
          c = k;
          moved = true;
        }
      for (let i = 1; v.length > 3 && i < v.length - 1; i++) {
        const u = v.filter((_, j) => j !== i);
        const k = costOf(g, along(u, step), c * 1.01);
        if (k >= c * 1.01) continue;
        v = u;
        c = k;
        moved = true;
      }
      if (!moved) break;
    }
  return { by: v, cost: c };
}

/** The leg from `a` to the one of `ends` it best goes to (`like`: a way it had better be near, if
 * it costs about the same). */
function wayRound(a: Pt, ends: readonly Pt[], r: Round, like: string | null = null): string {
  const g = layGround(a, ends, r);
  const plain = leg(a, ends[0]);
  const plainCost = costOf(g, pathPoints(plain, 32));
  // (Nothing in the way: the plain Then curve.)
  if (!like && plainCost <= dist(a, ends[0]) * 1.2 + r.pad) return plain;
  const step = g.cell * 1.5;
  // (The two best of a few arcs, to either side.)
  const arcs: { by: Pt[]; cost: number }[] = [];
  for (const b of ends) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    for (const k of [0.12, -0.12, 0.3, -0.3, 0.55, -0.55])
      for (const t of [0.5, 0.28, 0.72]) {
        const by = [a, { x: a.x + dx * t - dy * k, y: a.y + dy * t + dx * k }, b];
        const cost = costOf(g, along(by, step), arcs[1]?.cost);
        if (cost === Infinity) continue;
        arcs.push({ by, cost });
        arcs.sort((p, q) => p.cost - q.cost);
        arcs.length = Math.min(2, arcs.length);
      }
  }
  // (And the three best by the corners.)
  const near = [...r.hard, ...nearest(a, ends[0], r.soft.filter((o) => meet(o, g.box)), 16)].filter((o) => !inside(a, grow(o, 2)));
  const all = around(r.soft.filter((o) => cut(a, ends[0], grow(o, r.pad / 2)) > 0));
  const round = roundAbout(g, a, ends, near, all).sort((p, q) => p.cost - q.cost);
  let best = plain;
  let cost = plainCost;
  const take = (by: readonly Pt[], more = 1) => {
    const w = eased(g, by, step);
    if (w.cost >= cost * more - 1e-6) return;
    best = through(w.by);
    cost = w.cost;
  };
  for (const w of [...arcs, ...round.slice(0, 3)]) take(w.by);
  if (like) take([a, ...knots(like).slice(1, -1), ends[0]], 1.15);
  return best;
}

/** One leg of the route (world px) from `a` to `b` that keeps off what is on the wall: the plain
 * Then curve (`leg`) when nothing is in its way, else the one that lies on least of it (`pad`
 * clear where it can), never over the `hard` boxes when there is a way (the station's own thing,
 * the picture selected), kept in `view` (the stage it is first seen on), bending softly, and not
 * along the legs before it (`legs`: their points), so each is read as its own. Boxes holding
 * either end don't count (a chip's own card, the zone it is on). `like`: the same leg to
 * elsewhere, which it had better be near (the one eases into the other). */
export function routeLeg(a: Pt, b: Pt, soft: readonly Rect[], hard: readonly Rect[], pad = 20, view: Rect | null = null, legs: readonly (readonly Pt[])[] = [], like: string | null = null): string {
  return wayRound(a, [b], { soft, hard, pad, view, legs, cover: null }, like);
}
/** The same to wherever is best under the station (`st`, its box there; `by` in from its edges): the
 * point nearest the chip it comes from, or by the middle of a side. Only what shows of it counts:
 * a note half under the station is still not run over (audit H2-2). */
export function routeUnder(a: Pt, st: Rect, by: number, soft: readonly Rect[], hard: readonly Rect[], pad = 20, view: Rect | null = null, legs: readonly (readonly Pt[])[] = []): string {
  const m = Math.min(by, st.w / 2, st.h / 2);
  const c = mid(st);
  const sides = [
    { x: c.x, y: st.y + m },
    { x: c.x, y: st.y + st.h - m },
    { x: st.x + m, y: c.y },
    { x: st.x + st.w - m, y: c.y },
  ];
  return wayRound(a, [underStation(st, a, by), ...sides], { soft, hard, pad, view, legs, cover: st });
}

/** A leg found once on a made-up wall, its way thrown away: the code is ready then, so the tour's
 * first Next is as quick as the next ones (run in a calm moment, long before: a few ms). */
export function rehearseRoute(): string {
  const cards = Array.from({ length: 24 }, (_, k): Rect => ({ x: 120 + (k % 6) * 270, y: -300 + Math.floor(k / 6) * 230, w: 230, h: 170 }));
  return routeUnder({ x: 0, y: 0 }, { x: 1500, y: 300, w: 340, h: 170 }, 22, cards, [cards[8]], 20, { x: -100, y: -500, w: 1900, h: 1100 }, [pathPoints("M0 0 C300 60 600 120 900 180", 16)]);
}

/** Two ways of one leg (as `leg` and `routeLeg` write them) with the same commands, their shapes
 * unchanged, so one can ease into the other (CSS `d`): the one with fewer curves has its longest
 * ones halved. */
export function alike(a: string, b: string): [string, string] {
  const n = Math.max(a.split("C").length, b.split("C").length) - 1;
  return [inCurves(a, n), inCurves(b, n)];
}
function inCurves(d: string, n: number): string {
  const v = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (v.length < 8) return d;
  let cur: Pt = { x: v[0], y: v[1] };
  const segs: [Pt, Pt, Pt, Pt][] = [];
  for (let i = 2; i + 5 < v.length; i += 6) {
    const s: [Pt, Pt, Pt, Pt] = [cur, { x: v[i], y: v[i + 1] }, { x: v[i + 2], y: v[i + 3] }, { x: v[i + 4], y: v[i + 5] }];
    segs.push(s);
    cur = s[3];
  }
  const half = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  while (segs.length < n) {
    let k = 0;
    for (let i = 1; i < segs.length; i++) if (dist(segs[i][0], segs[i][3]) > dist(segs[k][0], segs[k][3])) k = i;
    const [p, a, b, q] = segs[k];
    const pa = half(p, a);
    const ab = half(a, b);
    const bq = half(b, q);
    const l = half(pa, ab);
    const r = half(ab, bq);
    const m = half(l, r);
    segs.splice(k, 1, [p, pa, l, m], [m, r, bq, q]);
  }
  const f = (n: number) => Math.round(n * 10) / 10;
  return `M${f(segs[0][0].x)} ${f(segs[0][0].y)}` + segs.map(([, a, b, q]) => ` C${f(a.x)} ${f(a.y)} ${f(b.x)} ${f(b.y)} ${f(q.x)} ${f(q.y)}`).join("");
}

/** Where a leg goes in under its station (world px; `st`: the station's box there): the point of
 * it nearest the chip it comes from, `in` px in from its edges, so the thread always ends under
 * the card, wherever the station's own chip has found room (audit C2). */
export function underStation(st: Rect, from: Pt, by: number): Pt {
  const m = Math.min(by, st.w / 2, st.h / 2);
  return { x: Math.max(st.x + m, Math.min(st.x + st.w - m, from.x)), y: Math.max(st.y + m, Math.min(st.y + st.h - m, from.y)) };
}

/** Which way the view is carried as the right button's drag is shown (stage px): the station stays still on
 * the glass meanwhile, so what is under it on the wall (the thread's end `p`, in the station's own
 * px) is carried further in under it, never out of it (audit C1). Nor does it carry a chip that
 * shows (`chips`: their boxes, in the station's px too) in under it, when another way keeps both,
 * nor, if it can, off the stage (`stage`: its box, in the station's px; audit H2-5). */
export function panWay(p: Pt, st: { w: number; h: number }, chips: readonly Rect[] = [], stage: Rect | null = null): Pt {
  const x = p.x + 128 <= st.w ? 120 : -120;
  const y = p.y + 56 <= st.h ? 48 : -48;
  const ways = [x, -x].flatMap((dx) => [y, -y, 0].map((dy) => ({ x: dx, y: dy })));
  // (With its tab and shadow, as the chips keep off it at rest.)
  const off: Rect = { x: -4, y: -28, w: st.w + 8, h: st.h + 34 };
  const under = (d: Pt) => p.x + d.x >= 8 && p.x + d.x <= st.w - 8 && p.y + d.y >= 8 && p.y + d.y <= st.h - 8;
  const clear = (d: Pt) => !chips.some((c) => [0.25, 0.5, 0.75, 1].some((k) => meet({ ...c, x: c.x + d.x * k, y: c.y + d.y * k }, off)));
  const fits = (d: Pt) => !stage || chips.every((c) => holds(stage, { ...c, x: c.x + d.x, y: c.y + d.y }));
  return ways.find((d) => under(d) && clear(d) && fits(d)) ?? ways.find((d) => under(d) && clear(d)) ?? ways[0];
}

// ---- The chips (a station done, folded) ----

/** A chip's width (screen px) for its title, before it is drawn (WallTour measures them as it
 * starts; this is the guess if it can't). */
export const chipW = (title: string): number => Math.round(48 + title.length * 7.4);
/** A chip far away: its tick alone (screen px), its tick where it was. */
export const CHIP_TICK_W = 35;
/** Under this zoom (the last step's whole route, docked), the chips fold to their tick alone. */
export const COMPACT_Z = 0.35;
/** The chips keep this far (screen px) from the stage's edges and from what is on the glass. */
export const CHIP_M = 12;

/** Where a chip goes on the wall (its top-left corner, world px), its station shown at zoom `z`:
 * the first free of `others` (`pad` screen px clear) of the places in `prefer` (the station's own
 * corner first: it folds into it), else the nearest free place round the first, in `within` (world
 * px) when given; else the first (a chip with no free room is never shown there: it is counted).
 * `w`: its width (screen px). */
export function chipSpot(prefer: readonly Pt[], w: number, z: number, others: readonly Rect[], within: Rect | null = null, pad = 8, preferAnywhere = false): Pt {
  const W = w / z;
  const H = CHIP_H / z;
  const g = pad / z;
  const box = (p: Pt): Rect => ({ x: p.x, y: p.y, w: W, h: H });
  // (Only what is within reach of the search: a heavy wall's far cards are never looked at.)
  const reach = grow(around(prefer.map((p) => box(p)))!, 30 * Math.max(24 / z, W / 4, H) + W);
  const near = others.filter((o) => meet(o, reach));
  const free = (p: Pt) => !near.some((o) => meet(grow(box(p), g), o));
  const ok = (p: Pt) => (!within || holds(within, box(p))) && free(p);
  // (`preferAnywhere`: the places liked are by the station's own edge, on the stage by their
  // making; only the search round them keeps to `within`.)
  for (const p of prefer) if (preferAnywhere ? free(p) : ok(p)) return p;
  const o = prefer[0];
  const sx = Math.max(24 / z, W / 4);
  const sy = H * 0.75;
  for (let ring = 1; ring <= 28; ring++) {
    const cands: Pt[] = [];
    for (let i = -ring; i <= ring; i++)
      for (const [x, y] of [
        [i, -ring],
        [i, ring],
        [-ring, i],
        [ring, i],
      ])
        if (Math.abs(x) === ring || Math.abs(y) === ring) cands.push({ x: o.x + x * sx, y: o.y + y * sy });
    cands.sort((p, q) => dist(p, o) - dist(q, o));
    for (const p of cands) if (ok(p)) return p;
  }
  return o;
}

/** A chip on the glass (stage px) at camera `c`: drawn at the screen's size round its pin (its
 * tick on the pin), its tick alone when `compact`. */
export function chipBox(pin: Pt, w: number, c: Cam, compact: boolean): Rect {
  const p = onStage(c, pin);
  return { x: p.x - PIN.x, y: p.y - PIN.y, w: compact ? CHIP_TICK_W : w, h: CHIP_H };
}

/** Which chips show at a camera: each in the stage, `CHIP_M` from its edges, off what is on the
 * glass and the wall (`off`: the dock, the corner, the station or sheet with its tab, the cards,
 * pictures and words) and off the others shown (the latest first: they carry the route on to the
 * station). One with no room for its name may still show as its tick alone (`tick`: its box so;
 * `ticks` then). With `at` (the station the run is at), a chip the route can't reach (neither
 * the one before nor the one after it shows, nor is it the station's) isn't left alone on the
 * wall either. `offNames`: what a chip's name keeps off but its tick alone may lie over (the
 * wall's things, on the last step: the whole route shows, as its legs do, audit C6). The rest fold
 * into a count, on the station's tab row. */
export function shownChips(chips: readonly { k: number; box: Rect; tick?: Rect }[], off: readonly Rect[], stage: { w: number; h: number }, at: number | null = null, offNames: readonly Rect[] = []): { shown: number[]; hidden: number[]; ticks: number[] } {
  const m = CHIP_M;
  const safe: Rect = { x: m, y: m, w: stage.w - 2 * m, h: stage.h - 2 * m };
  const shown: { k: number; box: Rect }[] = [];
  const hidden: number[] = [];
  const ticks: number[] = [];
  const fits = (b: Rect) => holds(safe, b) && !off.some((o) => meet(b, o)) && !shown.some((s) => meet(grow(b, 4), s.box));
  for (const c of [...chips].sort((a, b) => b.k - a.k)) {
    if (fits(c.box) && !offNames.some((o) => meet(c.box, o))) shown.push(c);
    else if (c.tick && fits(c.tick)) {
      shown.push({ k: c.k, box: c.tick });
      ticks.push(c.k);
    } else hidden.push(c.k);
  }
  if (at != null)
    for (let gone = true; gone; ) {
      gone = false;
      const on = new Set(shown.map((s) => s.k));
      for (let i = shown.length - 1; i >= 0; i--) {
        const k = shown[i].k;
        if (k + 1 === at || on.has(k + 1) || on.has(k - 1)) continue;
        shown.splice(i, 1);
        hidden.push(k);
        gone = true;
      }
    }
  const kept = new Set(shown.map((s) => s.k));
  return { shown: [...kept].sort((a, b) => a - b), hidden: hidden.sort((a, b) => a - b), ticks: ticks.filter((k) => kept.has(k)).sort((a, b) => a - b) };
}

// ---- What each station is beside ----

/** What the tour reads of a wall (world px): its notes (`own`: the board's own, not a visitor),
 * its pictures, its Then threads between two notes (`woken`: its next note woken, Up next), and
 * its words and zones. */
export interface WallThings {
  notes: readonly { id: string; box: Rect; own: boolean }[];
  pictures: readonly { id: string; box: Rect }[];
  threads: readonly { id: string; box: Rect; a: Rect; b: Rect; woken: boolean }[];
  /** Its words and zones (whole boxes). */
  loose: readonly Rect[];
  /** Its words alone (what the route and the chips keep off; a zone's inside is paper). */
  words?: readonly Rect[];
  /** Its zones' names (a zone's name line, at the top of its box): kept off as words are. */
  labels?: readonly Rect[];
}

/** The "Up next" tab over a woken note, and the caption under the sample picture (world px). */
export const NEXT_TAB = 24;
const tabbed = (b: Rect): Rect => ({ ...b, y: b.y - NEXT_TAB, h: b.h + NEXT_TAB });
/** The wall's things with the "Up next" tab of each woken note in its box (the Wall's own boxes
 * leave it out): the lit window, the stations and the chips all keep it whole (audit C7). */
export function withTabs(t: WallThings): WallThings {
  const woken = t.threads.filter((x) => x.woken).map((x) => x.b);
  if (!woken.length) return t;
  // (The same note: its middle in the thread's end.)
  const up = (b: Rect) => woken.some((w) => inside(mid(b), w));
  return {
    ...t,
    notes: t.notes.map((n) => (up(n.box) ? { ...n, box: tabbed(n.box) } : n)),
    threads: t.threads.map((x) => ({ ...x, a: up(x.a) ? tabbed(x.a) : x.a, b: x.woken || up(x.b) ? tabbed(x.b) : x.b })),
  };
}
/** A sample's box with what is drawn out of it: the next note's tab, the picture's caption. */
export const sampleBox = (s: Sample): Rect => (s.kind === "next" ? tabbed(s.box) : s.kind === "picture" ? { ...s.box, h: s.box.h + SAMPLE_SIZE.caption } : s.box);

/** What the route and the chips keep off on a wall: its notes, pictures, words and zones' names,
 * and the samples the tour brought (a thread's own run excepted). Never a zone's inside: it is
 * paper. */
export function inTheWay(t: WallThings, samples: readonly Sample[] = []): Rect[] {
  return [...t.notes.map((n) => n.box), ...t.pictures.map((p) => p.box), ...(t.words ?? t.loose), ...(t.labels ?? []), ...samples.filter((s) => s.kind !== "then").map(sampleBox)];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** The lit window round what a station is about: this far from it (world px, at the least zoom a
 * station frames at: 10 px on the screen). */
const LIT = 20;

/** The board's notes a station sits by: the one nearest the view's middle (the board's own before
 * a visitor) and those near it, as long as they stay a group the room shows at `zoom` with the
 * station beside (`most`: the most world px they may take). The window lit round them never cuts
 * through a note, words or a picture: what it meets is taken in whole, or the group stops before
 * it (audit C8). Null: none on it. */
export function notesTarget(t: WallThings, view: Rect, most: { w: number; h: number }): Rect | null {
  const pool = t.notes.some((n) => n.own) ? t.notes.filter((n) => n.own) : t.notes;
  if (!pool.length) return null;
  const c = mid(view);
  const near = grow(view, Math.max(view.w, view.h) * 0.25);
  const byNear = [...pool].sort((a, b) => dist(mid(a.box), c) - dist(mid(b.box), c));
  const first = byNear[0].box;
  // (Only what is near: a heavy wall's far cards are never looked at.)
  const reach = grow(around([near, first])!, Math.max(most.w, most.h));
  const notes = t.notes.map((n) => n.box).filter((b) => meet(b, reach));
  const all = [...notes, ...t.pictures.map((p) => p.box).filter((b) => meet(b, reach)), ...(t.words ?? []).filter((b) => meet(b, reach))];
  // (`b` with all its window would cut through taken in whole, and what that cuts in turn; null:
  // more than the room shows.)
  const whole = (b: Rect, things: readonly Rect[]): Rect | null => {
    for (let u = b; ; ) {
      const lit = grow(u, LIT);
      const next = around([u, ...things.filter((o) => meet(o, lit))])!;
      if (next.w > most.w || next.h > most.h) return null;
      if (holds(u, next)) return u;
      u = next;
    }
  };
  // (The nearest one alone when even it can't be had whole: too tight a wall.)
  let b = whole(first, all) ?? whole(first, notes) ?? first;
  for (const n of byNear.slice(1)) {
    if (!meet(near, n.box) || holds(b, n.box)) continue;
    const u = around([b, n.box])!;
    if (u.w > most.w || u.h > most.h) continue;
    b = whole(u, all) ?? b;
  }
  return b;
}

/** The picture a station sits by: the largest in view or near it (half a screen round), else
 * the largest on the wall. */
export function pictureTarget(t: WallThings, view: Rect): { id: string; box: Rect } | null {
  if (!t.pictures.length) return null;
  const near = grow(view, Math.max(view.w, view.h) * 0.5);
  const close = t.pictures.filter((p) => meet(near, p.box));
  const pool = close.length ? close : t.pictures;
  return [...pool].sort((a, b) => area(b.box) - area(a.box))[0];
}

/** The Then thread a station sits by, with its two notes: a woken pair first, then the nearest
 * the view's middle. */
export function threadTarget(t: WallThings, view: Rect): Rect | null {
  if (!t.threads.length) return null;
  const c = mid(view);
  const best = [...t.threads].sort((a, b) => +b.woken - +a.woken || dist(mid(a.box), c) - dist(mid(b.box), c))[0];
  return around([best.box, best.a, best.b]);
}

// ---- The samples a station brings (in memory, never written) ----

/** A thing the tour brings for a kind the wall lacks: a note (`first`, done once the threads'
 * step comes; `next`, woken Up next), words, a picture, or the thread between the two notes
 * (`then`: its box is where it runs, `from`/`to` its ends' boxes). `step`: the station that
 * brings it (it shows from there on). */
export interface Sample {
  id: string;
  kind: "first" | "next" | "words" | "picture" | "then";
  box: Rect;
  step: number;
  /** The thread's two ends (world px), for "then". */
  ends?: [Pt, Pt];
}

export const SAMPLE_SIZE = {
  note: { w: 240, h: 112 },
  words: { w: 280, h: 76 },
  picture: { w: 300, h: 200 },
  /** The picture's small caption under it ("Sample · in memory"). */
  caption: 26,
} as const;

/** The nearest free spot to `near` (its middle there, ideally) for a box of `size`, `pad` clear of
 * every box of `others`: looked for on rings of spots round it, nearest first. */
export function freeSpot(size: { w: number; h: number }, near: Pt, others: readonly Rect[], pad = 48): Pt {
  const at = (x: number, y: number): Rect => ({ x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h });
  const free = (b: Rect) => !others.some((o) => meet(grow(b, pad), o));
  const step = Math.max(40, Math.min(size.w, size.h) / 2);
  for (let ring = 0; ring <= 40; ring++) {
    const spots: Pt[] = [];
    if (ring === 0) spots.push(near);
    else
      for (let i = -ring; i <= ring; i++)
        for (const [x, y] of [
          [i, -ring],
          [i, ring],
          [-ring, i],
          [ring, i],
        ])
          if (Math.abs(x) === ring || Math.abs(y) === ring) spots.push({ x: near.x + x * step, y: near.y + y * step * 0.75 });
    spots.sort((a, b) => dist(a, near) - dist(b, near));
    for (const p of spots) {
      const b = at(p.x, p.y);
      if (free(b)) return { x: b.x, y: b.y };
    }
  }
  // (Nowhere near: right of everything.)
  const all = around(others);
  return all ? { x: all.x + all.w + pad, y: all.y } : { x: near.x - size.w / 2, y: near.y - size.h / 2 };
}

/** The samples the tour brings to this wall (none for a kind it has), laid in free room near the
 * view. An empty wall gets them all, laid together as a small example (frame A6): the first note
 * with words under it, the picture beside, the next note under the picture, the thread between
 * the two notes. */
export function planSamples(t: WallThings, view: Rect): Sample[] {
  const S = SAMPLE_SIZE;
  const needNote = !t.notes.length;
  const needPic = !t.pictures.length;
  const needThread = !t.threads.length;
  const empty = needNote && needPic && !t.loose.length;
  const out: Sample[] = [];
  const others: Rect[] = [...t.notes.map((n) => n.box), ...t.pictures.map((p) => p.box), ...t.threads.map((x) => x.box), ...t.loose];
  const c = mid(view);
  const then = (from: Rect, to: Rect): Sample => {
    const a = { x: from.x + from.w, y: from.y + 30 };
    const b = { x: to.x, y: to.y + 30 };
    const box = a.x <= b.x ? { x: a.x, y: Math.min(a.y, b.y), w: b.x - a.x, h: Math.abs(b.y - a.y) } : { x: b.x, y: Math.min(a.y, b.y), w: a.x - b.x, h: Math.abs(b.y - a.y) };
    return { id: "tour:then", kind: "then", box, step: 5, ends: [a, b] };
  };
  if (empty) {
    // (One block, in the view's middle: the note, its words, the picture, the next note.)
    const w = S.note.w + 56 + S.picture.w;
    const h = S.picture.h + S.caption + 48 + S.note.h;
    const o = { x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2 - 20) };
    const first = { x: o.x, y: o.y, ...S.note };
    const words = { x: o.x, y: o.y + S.note.h + 40, ...S.words };
    const pic = { x: o.x + S.note.w + 56, y: o.y, ...S.picture };
    const next = { x: pic.x, y: pic.y + S.picture.h + S.caption + 48, ...S.note };
    out.push({ id: "tour:first", kind: "first", box: first, step: 0 });
    out.push({ id: "tour:words", kind: "words", box: words, step: 0 });
    out.push({ id: "tour:picture", kind: "picture", box: pic, step: 3 });
    out.push({ id: "tour:next", kind: "next", box: next, step: 5 });
    out.push(then(first, next));
    return out;
  }
  const lay = (size: { w: number; h: number }) => {
    const p = freeSpot(size, c, others);
    const b = { x: p.x, y: p.y, ...size };
    others.push(b);
    return b;
  };
  let first: Rect | null = null;
  if (needNote) {
    first = lay(S.note);
    out.push({ id: "tour:first", kind: "first", box: first, step: 0 });
  }
  if (needPic) out.push({ id: "tour:picture", kind: "picture", box: lay({ w: S.picture.w, h: S.picture.h + S.caption }), step: 3 });
  if (needThread) {
    if (first) {
      // (Its first note is the sample already there: the next one comes beside it.)
      const p = freeSpot(S.note, { x: first.x + first.w + 140 + S.note.w / 2, y: first.y + 40 + S.note.h / 2 }, others);
      const next = { x: p.x, y: p.y, ...S.note };
      others.push(next);
      out.push({ id: "tour:next", kind: "next", box: next, step: 5 });
      out.push(then(first, next));
    } else {
      const pair = lay({ w: S.note.w * 2 + 120, h: S.note.h + 50 });
      const a = { x: pair.x, y: pair.y, ...S.note };
      const b = { x: pair.x + S.note.w + 120, y: pair.y + 50, ...S.note };
      out.push({ id: "tour:first", kind: "first", box: a, step: 5 });
      out.push({ id: "tour:next", kind: "next", box: b, step: 5 });
      out.push(then(a, b));
    }
  }
  // (A picture's caption is drawn under it, within its box.)
  return out.map((s) => (s.kind === "picture" && s.box.h > S.picture.h ? { ...s, box: { ...s.box, h: S.picture.h } } : s));
}

/** Each step's thing on the wall (world px), from what the wall has, else from the samples
 * (null: a control on the glass, found by the page). */
export function worldTarget(step: WallStepId, t: WallThings, samples: readonly Sample[], view: Rect, most: { w: number; h: number }): Rect | null {
  const sample = (...k: Sample["kind"][]) => around(samples.filter((s) => k.includes(s.kind)).map(sampleBox));
  if (step === "side" || step === "long") return notesTarget(t, view, most) ?? sample("first", "words");
  if (step === "pics" || step === "pencil") return pictureTarget(t, view)?.box ?? sample("picture");
  if (step === "threads") return threadTarget(t, view) ?? sample("first", "next", "then");
  return null;
}

// ---- The keys ----

/** What a key does while the tour shows: "next", "back", "close", "turn" (Ctrl+Shift+W: the tour
 * closes, and the key goes on to turn the board over), "pass" (Alt+Left / Alt+Right, Backspace,
 * Browser Back / Forward: the app's own Back and Forward, which land on the tour's layer), "tab"
 * (kept in the station), "press" (Enter on one of its buttons), "stop" (nothing: it never reaches
 * the Wall or the app). */
export type TourKey = "next" | "back" | "close" | "turn" | "pass" | "tab" | "press" | "stop";
export function tourKey(e: { key: string; code?: string; ctrlKey: boolean; metaKey?: boolean; altKey: boolean; shiftKey: boolean; repeat?: boolean }, onButton = false): TourKey {
  const ctrl = e.ctrlKey || !!e.metaKey;
  const plain = !ctrl && !e.shiftKey;
  if ((plain && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) || (plain && !e.altKey && e.key === "Backspace") || e.key === "BrowserBack" || e.key === "BrowserForward") return "pass";
  if (e.key === "Tab" && !ctrl && !e.altKey) return "tab";
  if (ctrl && e.shiftKey && !e.altKey && (e.code === "KeyW" || e.key.toLowerCase() === "w")) return "turn";
  if (ctrl || e.altKey) return "stop";
  if (e.key === "Escape") return "close";
  if (e.repeat) return "stop";
  if (e.key === "ArrowRight") return "next";
  if (e.key === "ArrowLeft") return "back";
  if (e.key === "Enter") return onButton ? "press" : "next";
  return "stop";
}

/** Whose key it is while the tour shows: "tour" unless something out of the tour and its Wall has
 * the keyboard (audit A3, B3): a field keeps every key; a menu, a dialog or the boards' tree keeps
 * its own (↓, Enter, Esc, letters, Tab…), but no Ctrl key goes through it to the app (no Undo). */
export type KeyPlace = "field" | "layer" | null;
export function keyKept(at: KeyPlace, e: { ctrlKey: boolean; metaKey?: boolean }): boolean {
  return at === "field" || (at === "layer" && !e.ctrlKey && !e.metaKey);
}
/** What has the keyboard, when it isn't the tour or its Wall (`mine`): a field, or a menu, a
 * dialog or a tree; null: neither (the tour's keys work). */
export function keyPlace(el: Element | null, mine: (el: Element) => boolean): KeyPlace {
  if (!el || mine(el)) return null;
  const field = el.closest("textarea, select, input, [contenteditable]:not([contenteditable='false'])");
  if (field && !/^(button|checkbox|radio|submit|reset|color)$/.test((field as HTMLInputElement).type ?? "")) return "field";
  return el.closest("[role='menu'], [role='menubar'], [role='listbox'], [role='dialog'], [role='alertdialog'], [role='tree']") ? "layer" : null;
}

// ---- How it closes ----

/** Why the tour closes: Done, Skip, × or Esc ("done"); the Wall going (its board turned over,
 * another place: "gone"); something over it or taking the window (a view, the Calendar, Style, a
 * reminder, the panel hiding or peeking, the quick tour: "covered"); Ctrl+Shift+W ("turn"). */
export type CloseWhy = "done" | "gone" | "covered" | "turn";
/** How the camera goes home as it closes: it glides back to the exact view you had; it is put
 * back at once under what covers it, and as the board turns (the glide back to the columns then
 * starts from there); a Wall already going keeps its camera (its glide back to the columns
 * started from it; the view saved is yours, never the tour's). */
export function homeWay(why: CloseWhy): "glide" | "cut" | "stay" {
  return why === "done" ? "glide" : why === "gone" ? "stay" : "cut";
}

// ---- The motion ----

/** One move between stations (ms from the press): the station leaving (`out`, folding to its
 * chip going on, sinking going back), the chip coming (`chip`), the route's leg drawing or
 * undrawing with the camera's glide (`line`, `glide`), the next station rising in (`rise`)
 * overlapping the glide's end, and how long each part takes. With less motion (the quick tour's
 * fade way): the station fades out, the camera cuts, the route shows whole, the next fades in. */
export interface MovePlan {
  out: number;
  chip: number;
  line: number;
  glide: number;
  rise: number;
  outMs: number;
  chipMs: number;
  lineMs: number;
  riseMs: number;
  total: number;
}
export function movePlan(dir: 1 | -1, less: boolean): MovePlan {
  if (less) return { out: 0, chip: 0, line: 150, glide: 150, rise: 150, outMs: 150, chipMs: 150, lineMs: 0, riseMs: 150, total: 300 };
  if (dir > 0) return { out: 0, chip: 90, line: 140, glide: 140, rise: 430, outMs: 160, chipMs: 170, lineMs: 420, riseMs: 260, total: 690 };
  return { out: 0, chip: 380, line: 80, glide: 80, rise: 380, outMs: 160, chipMs: 140, lineMs: 420, riseMs: 260, total: 640 };
}
/** Closing: the station sinks, the chips fade, the route undraws from end to start (each leg
 * `legMs`, one after another over `lineMs` in all), the camera glides home (`glide` on, over
 * `glideMs`); with less motion all fade at once and the camera cuts. */
export function closePlan(legs: number, less: boolean): { lineMs: number; legMs: number; glide: number; glideMs: number; total: number } {
  if (less) return { lineMs: 0, legMs: 0, glide: 150, glideMs: 0, total: 160 };
  const lineMs = legs ? 420 : 0;
  return { lineMs, legMs: legs ? Math.min(220, lineMs / Math.max(1, legs) + 120) : 0, glide: 60, glideMs: 500, total: 580 };
}

/** The camera that frames `t` (world px) in `room` (stage px) with a sheet over the dock: the
 * zoom kept where it is when it may be (50–100 %), else as near it as `t` fits (not under 50 %:
 * a thing too big shows from its top-left corner); a camera that shows it already stays. */
export function frameTarget(t: Rect, room: Rect, cam: Cam): Cam {
  const z = Math.max(ZOOM_LO, Math.min(clampZ(cam.zoom), room.w / Math.max(1, t.w), room.h / Math.max(1, t.h)));
  const s = stageBox(cam, t);
  if (Math.abs(cam.zoom - z) < 1e-6 && s.x >= room.x && s.y >= room.y && s.x + s.w <= room.x + room.w && s.y + s.h <= room.y + room.h) return cam;
  const x = t.w * z <= room.w ? room.x + room.w / 2 - (t.x + t.w / 2) * z : room.x - t.x * z;
  const y = t.h * z <= room.h ? room.y + room.h / 2 - (t.y + t.h / 2) * z : room.y - t.y * z;
  return { x, y, zoom: z };
}

/** The ghost pen's ring round a detail of a picture `b` (world px): a loop drawn by hand, a little
 * more than once round from its top right, opening a touch as it ends (Catmull-Rom through its
 * points, as cubic curves). `start`: where the pen sets down. */
export function ringPath(b: Rect): { d: string; start: Pt } {
  const cx = b.x + b.w * 0.36;
  const cy = b.y + b.h * 0.44;
  const rx = Math.max(16, Math.min(b.w, b.h) * 0.2);
  const ry = rx * 0.8;
  const n = 24;
  const pts: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const a = -0.7 + (k / n) * (Math.PI * 2 + 0.55);
    const r = (1 + 0.05 * Math.sin(k * 1.9)) * (1 + 0.09 * (k / n));
    pts.push({ x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r });
  }
  const f = (n: number) => Math.round(n * 10) / 10;
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d += ` C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return { d, start: pts[0] };
}
