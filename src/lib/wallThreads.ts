// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's threads (W3a), pure: where a thread leaves a thing and comes into another (the dots
// on each of its four sides; the sides that face each other, unless two were chosen), its curve,
// its arrow (a "Then" thread) or its two ends (just a line), its middle (a word on it sits there),
// what a press on the paper hits along it, and which threads a Wall draws at all.
//
// World px throughout (wallGeo.ts), as the Wall's notes. A thread joins two rows of its wall
// (`from_item`, `to_item`); one whose end is gone (taken off the wall, a note archived, deleted or
// moved to the other space) is hidden, never removed: its Undo, or the note coming back, shows it
// again (`threadEnds`). Only a thread between two notes may say what comes next ("then", an
// arrow); every other is just a line (Rust refuses the rest: `mayThen`).
//
// Its `bend` (the `wall_links` column, a JSON object) keeps what was chosen of its shape:
// `from` and `to`, the two sides when it was drawn from a dot onto another thing's dot (else the
// sides that face each other, worked out as things move), and `curve`, how far its middle was
// pulled off the plain curve (world px, across it). Anything else in it is kept, never dropped.
import type { Box } from "./arrange";
import { meets, type Point } from "./wallGeo";
import type { WallItem, WallLink, WallLinkKind } from "./types";

export type Side = "t" | "r" | "b" | "l";
export const SIDES: readonly Side[] = ["t", "r", "b", "l"];
const DIR: Record<Side, Point> = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } };

/** How far down a note's left and right ends sit: level with its head, never below its middle (a
 * tall note's thread meets it by its title, as the mock-ups draw it). */
export const NOTE_HEAD = 46;

/** One end of a thread: the thing's box (world px) and, for a note, its head's height (`head`: the
 * left and right sides' point is that far down, at most its middle). */
export interface End {
  box: Box;
  head?: number;
  /** A turned picture (W7): its own size before its turn and the turn (degrees, clockwise on
   * screen); `box` is then the upright box round it. */
  turn?: EndTurn;
}
export interface EndTurn {
  deg: number;
  w: number;
  h: number;
}

/** Where a thread meets a side of a thing: the middle of its top or bottom, and of its left or
 * right (a note's: level with its head). A turned picture's: where its turned outline meets the
 * line out of its middle that way (W7 fix round: never in the air beside a corner). */
export function anchor(e: End, s: Side): Point {
  const { x, y, w, h } = e.box;
  const t = e.turn;
  if (t && t.deg % 360 !== 0) {
    const r = (t.deg * Math.PI) / 180;
    const d = DIR[s];
    // (That way in the picture's own frame, then out to the nearer of its sides.)
    const lx = d.x * Math.cos(r) + d.y * Math.sin(r);
    const ly = -d.x * Math.sin(r) + d.y * Math.cos(r);
    const k = Math.min(Math.abs(lx) > 1e-9 ? t.w / 2 / Math.abs(lx) : Infinity, Math.abs(ly) > 1e-9 ? t.h / 2 / Math.abs(ly) : Infinity);
    return { x: x + w / 2 + d.x * k, y: y + h / 2 + d.y * k };
  }
  const mid = e.head == null ? h / 2 : Math.min(h / 2, e.head);
  if (s === "t") return { x: x + w / 2, y };
  if (s === "b") return { x: x + w / 2, y: y + h };
  if (s === "l") return { x, y: y + mid };
  return { x: x + w, y: y + mid };
}

/** A side's dot, `out` world px outside the thing (shown as it is hovered: drag from it to draw). */
export function dotAt(e: End, s: Side, out: number): Point {
  const a = anchor(e, s);
  return { x: a.x + DIR[s].x * out, y: a.y + DIR[s].y * out };
}

/** The side whose dot is within `reach` of `p` (the nearest), else null. */
export function dotNear(e: End, p: Point, out: number, reach: number): Side | null {
  let best: Side | null = null;
  let d = reach;
  for (const s of SIDES) {
    const q = dotAt(e, s, out);
    const k = Math.hypot(q.x - p.x, q.y - p.y);
    if (k <= d) {
      d = k;
      best = s;
    }
  }
  return best;
}

/** The sides a thread leaves `a` and comes into `b` by, when none were chosen: the two that face
 * each other across the wider gap between them (side by side: right to left; one above the other:
 * bottom to top), so a thread follows the things as they move. */
export function sidesFor(a: Box, b: Box): [Side, Side] {
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (gapX > gapY || (gapX === gapY && Math.abs(dx) >= Math.abs(dy))) return dx >= 0 ? ["r", "l"] : ["l", "r"];
  return dy >= 0 ? ["b", "t"] : ["t", "b"];
}

// ---- Its bend ----

/** What was chosen of a thread's shape (its `bend`). */
export interface Bend {
  from?: Side;
  to?: Side;
  curve?: number;
}
/** How far a middle may be pulled off (world px). */
export const CURVE_MAX = 20000;
const isSide = (v: unknown): v is Side => typeof v === "string" && (SIDES as readonly string[]).includes(v);

/** A thread's `bend` as it is drawn: two sides only when both are there and good, a curve only
 * when it is a finite number (held to `CURVE_MAX`). */
export function readBend(v: Record<string, unknown> | null | undefined): Bend {
  const out: Bend = {};
  if (isSide(v?.from) && isSide(v?.to)) {
    out.from = v.from;
    out.to = v.to;
  }
  const c = v?.curve;
  if (typeof c === "number" && Number.isFinite(c) && c !== 0) out.curve = Math.max(-CURVE_MAX, Math.min(CURVE_MAX, c));
  return out;
}

/** A thread's `bend` with `change` in it: whatever else it holds kept (a newer Dobo's keys), a key
 * set to undefined (or a curve of 0) taken out. */
export function withBend(v: Record<string, unknown>, change: Partial<Record<keyof Bend, Side | number | undefined>>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...v };
  for (const [k, x] of Object.entries(change)) {
    if (x === undefined || (k === "curve" && x === 0)) delete out[k];
    else out[k] = k === "curve" ? Math.round(x as number) : x;
  }
  return out;
}

// ---- Its shape ----

/** A thread as it is drawn (world px). */
export interface ThreadShape {
  /** The line (an SVG path: a cubic curve). */
  d: string;
  /** A "Then" thread's arrowhead (an open chevron at its end), else null. */
  head: string | null;
  /** Where it leaves its first thing (its tail's small ring), and where it meets the other (just
   * a line: a second ring there). */
  tail: Point;
  end: Point;
  /** Its middle (a word on it sits there). */
  mid: Point;
  /** Points along it, for what a press hits (`threadAt`), and their bounds. */
  pts: Point[];
  box: Box;
  sides: [Side, Side];
  /** Its rings' radius (world px): `RING` at its marks' scale. */
  ring: number;
}

/** How thick threads are drawn (world px) at 100 %; their marks (rings, arrowheads) grow with it. */
export const INK = 1.7;
/** The threads' scale for a zoom: their own size from 75 % up, and never thinner than 0.75 of a
 * screen pixel's worth of `INK` below (a thread at 25 % still reads). */
export const inkAt = (zoom: number): number => Math.max(1, 0.75 / Math.max(zoom, 0.01));

const SAMPLES = 24;
const r1 = (n: number) => Math.round(n * 10) / 10;
const pt = (p: Point) => `${r1(p.x)} ${r1(p.y)}`;

function bezier(p0: Point, c1: Point, c2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * c1.x + c * c2.x + d * p3.x, y: a * p0.y + b * c1.y + c * c2.y + d * p3.y };
}

/** The curve between two points leaving `p0` along `da` and coming into `p3` against `db`, its
 * middle pulled `curve` world px across it. */
function controls(p0: Point, da: Point, p3: Point, db: Point, curve = 0): [Point, Point] {
  const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  // (Out of each side, far enough to curve softly, never more than a short reach.)
  const k = Math.max(40, Math.min(140, dist * 0.45));
  let c1 = { x: p0.x + da.x * k, y: p0.y + da.y * k };
  let c2 = { x: p3.x + db.x * k, y: p3.y + db.y * k };
  if (curve && dist > 0) {
    // (Both controls moved across the line between its ends by 4/3 of it: its middle moves by
    // exactly `curve`.)
    const n = { x: -(p3.y - p0.y) / dist, y: (p3.x - p0.x) / dist };
    const m = curve / 0.75;
    c1 = { x: c1.x + n.x * m, y: c1.y + n.y * m };
    c2 = { x: c2.x + n.x * m, y: c2.y + n.y * m };
  }
  return [c1, c2];
}

function shapeOf(p0: Point, c1: Point, c2: Point, p3: Point, tip: Point | null, scale: number, sides: [Side, Side]): ThreadShape {
  const pts: Point[] = [];
  for (let i = 0; i <= SAMPLES; i++) pts.push(bezier(p0, c1, c2, p3, i / SAMPLES));
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  let head: string | null = null;
  if (tip) {
    // (Along the curve's own way in: its last stretch.)
    const tx = p3.x - c2.x;
    const ty = p3.y - c2.y;
    const tl = Math.hypot(tx, ty) || 1;
    const ux = tx / tl;
    const uy = ty / tl;
    const L = 9 * scale;
    const W = 5 * scale;
    const a = { x: tip.x - ux * L - uy * W, y: tip.y - uy * L + ux * W };
    const b = { x: tip.x - ux * L + uy * W, y: tip.y - uy * L - ux * W };
    head = `M${pt(a)} L${pt(tip)} L${pt(b)}`;
  }
  return { d: `M${pt(p0)} C${pt(c1)} ${pt(c2)} ${pt(p3)}`, head, tail: p0, end: tip ?? p3, mid: bezier(p0, c1, c2, p3, 0.5), pts, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, sides, ring: RING * scale };
}

/** A thread's small ring's radius (world px at 100 %): at its tail, and at both ends of a line. */
export const RING = 3.6;
/** A point `d` out of a side. */
const off = (p: Point, s: Side, d: number): Point => ({ x: p.x + DIR[s].x * d, y: p.y + DIR[s].y * d });

/** A thread between two things: from the sides chosen (both, or none: those that face each other),
 * a soft curve out of one into the other, pulled by its `curve`; its tail's ring (and a line's
 * other) just touching the thing's edge from outside, whole (the threads are drawn under the
 * cards); a "Then" thread ends in an arrowhead just off the other's edge. `scale`: `inkAt` the
 * zoom. */
export function threadShape(a: End, b: End, bend: Bend, kind: WallLinkKind, ink = 1): ThreadShape {
  const sides: [Side, Side] = bend.from && bend.to ? [bend.from, bend.to] : sidesFor(a.box, b.box);
  const [fa, fb] = sides;
  const scale = marksScale(anchor(a, fa), anchor(b, fb), ink);
  const p0 = off(anchor(a, fa), fa, RING * scale);
  const at = anchor(b, fb);
  const db = DIR[fb];
  const then = kind === "then";
  // (An arrow's line stops just off the edge, its point a little nearer: a sharp tip, never into
  // the card.)
  const p3 = off(at, fb, (then ? 3 : RING) * scale);
  const tip = then ? { x: at.x + db.x * 2 * scale, y: at.y + db.y * 2 * scale } : null;
  const [c1, c2] = controls(p0, DIR[fa], p3, db, bend.curve);
  return shapeOf(p0, c1, c2, p3, tip, scale, sides);
}

/** How much of a thread's length its marks may take: far away they grow (`inkAt`), never past a
 * share of the thread itself. */
export const MARKS_ROOM = 48;
/** A thread's marks' scale (its rings, its arrowhead): the ink's, but a thread between two cards
 * close together keeps them to its length, never less than their own size (far away, its ring and
 * its arrowhead were drawn over each other: W4). */
export function marksScale(from: Point, to: Point, ink: number): number {
  return Math.min(ink, Math.max(1, Math.hypot(to.x - from.x, to.y - from.y) / MARKS_ROOM));
}

/** A thread's rings as drawn (its tail's, then its end's, drawn for just a line): where they are
 * and how big, so one set again by hand as a card moves keeps them to its length too (W4 fix
 * round, audit L2). */
export function ringsOf(s: Pick<ThreadShape, "tail" | "end" | "ring">): { cx: number; cy: number; r: number }[] {
  return [
    { cx: s.tail.x, cy: s.tail.y, r: s.ring },
    { cx: s.end.x, cy: s.end.y, r: s.ring },
  ];
}

/** A thread being drawn from `a` (by its side `side`, else the one facing the pointer) to a free
 * point: the line it would be, ending there. */
export function draftShape(a: End, side: Side | null, p: Point, scale = 1): ThreadShape {
  const s = side ?? sidesFor(a.box, { x: p.x, y: p.y, w: 0, h: 0 })[0];
  const p0 = off(anchor(a, s), s, RING * scale);
  const dist = Math.hypot(p.x - p0.x, p.y - p0.y);
  const k = Math.max(20, Math.min(140, dist * 0.45));
  const c1 = { x: p0.x + DIR[s].x * k, y: p0.y + DIR[s].y * k };
  return shapeOf(p0, c1, p, p, null, scale, [s, s]);
}

/** The `curve` that pulls a thread's middle as near as it goes to `p` (a selected thread's middle
 * dragged): how far `p` is across the plain curve's middle. */
export function curveFor(a: End, b: End, bend: Bend, kind: WallLinkKind, p: Point): number {
  const plain = threadShape(a, b, { ...bend, curve: 0 }, kind);
  const p0 = plain.tail;
  const p3 = plain.pts[plain.pts.length - 1];
  const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  if (!dist) return 0;
  const n = { x: -(p3.y - p0.y) / dist, y: (p3.x - p0.x) / dist };
  const c = (p.x - plain.mid.x) * n.x + (p.y - plain.mid.y) * n.y;
  return Math.round(Math.max(-CURVE_MAX, Math.min(CURVE_MAX, c)));
}

// ---- What a press hits ----

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** How far `p` is from a thread (world px). */
export function distanceTo(s: ThreadShape, p: Point): number {
  let d = Infinity;
  for (let i = 1; i < s.pts.length; i++) d = Math.min(d, toSegment(p, s.pts[i - 1], s.pts[i]));
  return d;
}

/** The thread a press at `p` hits: the nearest within `reach` (world px; a few screen px at the
 * zoom), else null. Only threads whose bounds come near are measured. */
export function threadAt(shapes: Iterable<readonly [string, ThreadShape]>, p: Point, reach: number): string | null {
  let best: string | null = null;
  let d = reach;
  const near: Box = { x: p.x - reach, y: p.y - reach, w: reach * 2, h: reach * 2 };
  for (const [id, s] of shapes) {
    if (!meets(near, s.box)) continue;
    const k = distanceTo(s, p);
    if (k <= d) {
      d = k;
      best = id;
    }
  }
  return best;
}

// ---- Which threads, and what they may say ----

/** A row's end as a Wall draws it (`end`: its box, worked out only then): a row of that wall,
 * and a note's only while its card is drawn there (`alive`: not archived, deleted, an Inbox nor of
 * the other space); else null. */
export function rowEnd(r: Pick<WallItem, "board" | "kind" | "note_id"> | undefined, board: string, alive: ReadonlySet<number>, end: () => End | null): End | null {
  if (!r || r.board !== board) return null;
  if (r.kind === "note" && (r.note_id == null || !alive.has(r.note_id))) return null;
  return end();
}

/** A thread's two ends as its Wall draws them (`end`: a row's, null when it isn't drawn there:
 * taken off, a note archived, deleted or of the other space), else null: hidden, never removed. */
export function threadEnds(l: Pick<WallLink, "from_item" | "to_item">, end: (rowId: string) => End | null): [End, End] | null {
  if (l.from_item === l.to_item) return null;
  const a = end(l.from_item);
  const b = a && end(l.to_item);
  return a && b ? [a, b] : null;
}

/** Only a thread between two notes may say what comes next (an arrow that wakes, W3b). */
export const mayThen = (a: Pick<WallItem, "kind">, b: Pick<WallItem, "kind">): boolean => a.kind === "note" && b.kind === "note";

/** A new thread's kind: "then" between two notes, else just a line. */
export const kindFor = (a: Pick<WallItem, "kind">, b: Pick<WallItem, "kind">): WallLinkKind => (mayThen(a, b) ? "then" : "line");

/** A thread already joining these two rows, either way round (a second one is never drawn: the
 * first is picked instead). */
export function linkBetween(links: readonly WallLink[], a: string, b: string): WallLink | undefined {
  return links.find((l) => (l.from_item === a && l.to_item === b) || (l.from_item === b && l.to_item === a));
}

/** A thread as the Wall draws it: its two rows' ends, what was chosen of its shape, the shape. */
export interface DrawnThread {
  id: string;
  kind: WallLinkKind;
  label: string;
  from: string;
  to: string;
  a: End;
  b: End;
  bend: Bend;
  shape: ThreadShape;
}

/** What a thread says as it is drawn (and its menu, and the wake, W3b): its own kind, but a stored
 * "then" between things that aren't two notes (data from elsewhere: a hand-edited backup, a merge)
 * is just a line (`notes`: both its ends are notes). */
export const kindShown = (l: Pick<WallLink, "kind">, notes: boolean): WallLinkKind => (notes ? l.kind : "line");

/** The threads a Wall draws, of its `links`: those whose two ends it draws (`end`), each shape
 * from the cache (worked out again only when what it is drawn from changed). `notes`: both of a
 * thread's ends are notes (else it is drawn just a line, whatever its row says: `kindShown`). */
export function threadsDrawn(links: readonly WallLink[], end: (rowId: string) => End | null, cache: ShapeCache, scale: number, notes: (l: WallLink) => boolean = () => true): DrawnThread[] {
  const out: DrawnThread[] = [];
  for (const l of links) {
    const ends = threadEnds(l, end);
    if (!ends) continue;
    const bend = readBend(l.bend);
    const kind = kindShown(l, notes(l));
    out.push({ id: l.id, kind, label: l.label, from: l.from_item, to: l.to_item, a: ends[0], b: ends[1], bend, shape: cache.get(l.id, ends[0], ends[1], bend, kind, scale) });
  }
  cache.keep(new Set(out.map((x) => x.id)));
  return out;
}

/** The shapes kept between drawings: one is worked out again only when what it is drawn from
 * changed (its two ends' boxes, its bend, its kind, the ink), so a move recomputes only the
 * threads of what moved. `made` counts the shapes worked out (tests). */
export class ShapeCache {
  private kept = new Map<string, { key: string; shape: ThreadShape }>();
  made = 0;
  get(id: string, a: End, b: End, bend: Bend, kind: WallLinkKind, scale: number): ThreadShape {
    const box = (e: End) => `${e.box.x},${e.box.y},${e.box.w},${e.box.h},${e.head ?? ""},${e.turn ? `${e.turn.deg},${e.turn.w},${e.turn.h}` : ""}`;
    const key = `${box(a)}|${box(b)}|${bend.from ?? ""}${bend.to ?? ""}${bend.curve ?? 0}|${kind}|${scale}`;
    const k = this.kept.get(id);
    if (k && k.key === key) return k.shape;
    this.made++;
    const shape = threadShape(a, b, bend, kind, scale);
    this.kept.set(id, { key, shape });
    return shape;
  }
  /** Only these threads' shapes kept. */
  keep(ids: ReadonlySet<string>) {
    for (const id of this.kept.keys()) if (!ids.has(id)) this.kept.delete(id);
  }
}

// ---- Drawing one (W3a fix round: the rules WallView follows, as they behave) ----

/** How far a side's dot sits outside a thing, and how wide it takes a press (screen px): a small
 * mark of its own, clear of the thing's handles and of its threads' rings and arrowheads. */
export const DOT_OUT = 16;
export const DOT_HIT = 16;
/** The dot's mark (screen px across), and the ring of paper round it. */
export const DOT_MARK = 7;
export const DOT_HALO = 2;

/** The sides whose dot is shown: those whose press area (`hit`: its radius) lies on no other
 * thing that takes a press (`others`: the cards, words and pictures near; a zone's body takes
 * none). A dot there would start a thread where the next card is grabbed. */
export function dotsShown(e: End, out: number, others: readonly Box[], hit: number): Side[] {
  return SIDES.filter((s) => {
    const q = dotAt(e, s, out);
    return !others.some((b) => q.x >= b.x - hit && q.x <= b.x + b.w + hit && q.y >= b.y - hit && q.y <= b.y + b.h + hit);
  });
}

/** The thing a thread is let go on (or aimed at), from what lies under the pointer, top first
 * (`hits`: a thing; null, a layer of the Wall that is none; "paper", the Wall's bare paper; "out",
 * off the Wall or on its controls). Its own thing stops it there: let go back on it is "never
 * mind", never the thing beneath. "paper": nothing under it (a dot just off a thing, or a zone's
 * body, may still be it). */
export function thingAlong<T>(hits: Iterable<T | "paper" | "out" | null>, not: T | null): T | "paper" | null {
  for (const h of hits) {
    if (h === "out") return null;
    if (h === "paper") return "paper";
    if (h == null) continue;
    return h === not ? null : h;
  }
  return null;
}

/** The zone whose body holds `p` (the topmost: its stack, as `zoneStack`), but `not`. A zone's
 * body lets presses through to the paper, so a thread finds it here. */
export function zoneAt(zones: readonly { id: string; z: number; box: Box }[], p: Point, not: unknown = null): string | null {
  let best: { id: string; z: number } | null = null;
  for (const zn of zones) {
    if (zn.id === not) continue;
    const b = zn.box;
    if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) continue;
    if (!best || zn.z > best.z || (zn.z === best.z && zn.id > best.id)) best = zn;
  }
  return best?.id ?? null;
}

/** A thing picked for a thread (a dot clicked, or a thing with the thread tool): `side`, its dot's;
 * `touch`, picked by a tap (no line drawn to a pointer that isn't there). */
export interface Picked<T> {
  key: T;
  side: Side | null;
  touch?: boolean;
}

/** A press on the Wall as a thread sees it (WallView reads it off the page). */
export interface Press<T> {
  /** Its button (0 the left, 1 the middle, 2 the right). */
  button: number;
  touch: boolean;
  /** It moves the view: the middle button, or the left with Space held or the Hand in hand. */
  pan: boolean;
  /** On the Wall's own controls (the dock, a menu, the bar). */
  chrome: boolean;
  /** The thing it is on (the paper in a zone's body: that zone), else null. */
  thing: T | null;
  /** On one of a thing's dots: its side. */
  dot: Side | null;
}

/** What a press does for threads: `pass`, nothing (the press goes on as it would); `pan`, the view
 * moves and the thing picked stays picked (the click-click way joins things far apart); `off`, the
 * thing picked let go (`eat`: the press goes no further); `join`, the thing picked joined to this
 * one (by both dots' sides when both were dots); `start`, the thread tool on a thing: a thread
 * from it (dragged, or a click picks it; a tap picks it at once). */
export type PressPlan<T> = { do: "pass" } | { do: "pan" } | { do: "off"; eat: boolean } | { do: "join"; from: T; to: T; bend: Bend } | { do: "start"; key: T };

export function pressPlan<T>(picked: Picked<T> | null, tool: string, p: Press<T>): PressPlan<T> {
  if (picked) {
    if (p.pan) return { do: "pan" };
    if (p.chrome || p.button !== 0) return { do: "off", eat: false };
    if (p.thing != null && p.thing !== picked.key) return { do: "join", from: picked.key, to: p.thing, bend: picked.side && p.dot ? { from: picked.side, to: p.dot } : {} };
    // (A finger on the paper moves the view: the tap's pick kept.)
    if (p.touch && p.thing == null) return { do: "pan" };
    return { do: "off", eat: true };
  }
  if (tool !== "thread" || p.button !== 0 || p.pan || p.chrome || p.dot || p.thing == null) return { do: "pass" };
  return { do: "start", key: p.thing };
}

/** Two rows about to be joined: the thread joining them already (either way round) selected, never
 * a second; else a new one drawn. Null: nothing (a row missing, or one thing twice). */
export function joinPlan(links: readonly WallLink[], a: string | undefined, b: string | undefined): { select: string } | { draw: true } | null {
  if (!a || !b || a === b) return null;
  const had = linkBetween(links, a, b);
  return had ? { select: had.id } : { draw: true };
}

/** The tool after a thread is drawn (or one found): the thread tool goes back to Select, as the
 * other tools do after one thing; any other stays. */
export const toolAfter = <T extends string>(tool: T): T | "select" => (tool === "thread" ? "select" : tool);

/** A thread's word as it is ended: null (Esc) writes nothing; else its spaces run together and
 * trimmed ("": its word taken off). */
export const wordLabel = (text: string | null): string | null => (text == null ? null : text.replace(/\s+/g, " ").trim());

/** A switch flipped by hand, then written: refused (`write` answers false: the wall can't be
 * written just now), it shows again what is stored. */
export async function flipSwitch(box: { checked: boolean }, write: (on: boolean) => unknown, stored: () => boolean): Promise<void> {
  const ok = await write(box.checked);
  if (ok === false) box.checked = stored();
}

/** A thing's key on its dots (`data-dot-of`): a note's "n" and its id, a row's id as it is (a
 * ULID never starts with a lower-case letter). */
export const dotKey = (k: number | string): string => (typeof k === "number" ? `n${k}` : k);
/** The thing a dot's key names (null: none). */
export function dotThing(v: string | undefined | null): number | string | null {
  if (!v) return null;
  if (/^n\d+$/.test(v)) return Number(v.slice(1));
  return v;
}
