// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The pencil on the Wall's pictures (W9), pure: its colours, a stroke's points between the world
// and its picture's own frame, how a stroke is simplified, drawn and found under the eraser.
//
// A stroke is drawn on one picture and kept in that picture's own 0–1 frame (wallStyle `InkStyle`:
// fractions of the whole file, before its crop, its flips and its turn), so it moves, sizes,
// turns, flips and is cropped with the picture for free: WallPicture draws it inside the picture,
// in the file's own place (the frame `cropFrame` gives the file), as an SVG whose box is the whole
// file as drawn. In that SVG a stroke's x runs 0 to `INK_W` and its y 0 to `INK_W` × the file's
// height over its width as drawn, so its width (`size`, a part of the file's width as drawn) is the
// same both ways, whatever the box's shape.
//
// From the pointer: a world point is put in the picture's box (`toLocal` about its middle: its
// turn undone), then in what the box shows (its flips undone), then in the file (through its
// crop). Back the other way for the eraser, which measures in the file as drawn (world px).
//
// A stroke keeps a plain width and round ends (a pencil, as notes are written): no pressure, no
// taper, so it reads the same at every zoom and nothing about it needs a library (perfect-freehand
// was the other way: LOG.md W9). Its points are simplified once it ends (Ramer–Douglas–Peucker,
// under a third of a screen px), at most `INK_POINTS_MAX`.
import type { WallCrop, WallItem } from "./types";
import type { Point } from "./wallGeo";
import { fromLocal, toLocal } from "./wallCrop";
import { INK_POINTS_MAX, INK_SIZE, inkOf, pictureLook } from "./wallStyle";
import { softSwatches } from "./palette";
import { ZONE_COLOURS } from "./wallLoose";
import type { InkStyle } from "./types";
import type { WallTool } from "./wallUi.svelte";

/** The pencil's colours: ink, then the notes' nine (the zones' own, in their order). */
export const PENCIL_COLOURS = ["ink", ...ZONE_COLOURS] as const;
export type PencilColour = (typeof PENCIL_COLOURS)[number];
/** The pencil's colour until another is picked (this session's: never stored). */
export const PENCIL_NEW: PencilColour = "ink";
/** Ink: a warm near-black, the paper's own (wallInk `PAPER_INKS`' light ink). */
export const INK_HEX = "#1f1d1a";

/** A stroke's colour as drawn: ink, a note colour's dot, or ink for a key this Dobo doesn't know. */
export function inkColour(key: string): string {
  if (key === "ink") return INK_HEX;
  return softSwatches.find((s) => s.key === key && (ZONE_COLOURS as readonly string[]).includes(key))?.light.dot ?? INK_HEX;
}

/** How wide the pencil draws, on screen as it draws (CSS px): kept as a part of the picture's
 * width, so it grows and shrinks with it after. */
export const PENCIL_PX = 3;
/** A point is taken once the pointer has moved this far from the last (screen px). */
export const PENCIL_STEP = 0.75;
/** How much each point taken is held back toward the last (0: none): a steadier hand. */
export const STREAMLINE = 0.25;
/** The simplest a stroke may get from what was drawn (screen px). */
export const SIMPLIFY_PX = 0.35;
/** The eraser's reach round the pointer (screen px). */
export const ERASER_PX = 9;
/** A stroke's SVG width (`INK_W` units: the file's width as drawn). */
export const INK_W = 1000;

/** A stroke as WallPicture draws it: its row, and its style read. */
export interface Ink {
  row: WallItem;
  ink: InkStyle;
}

/** Where a picture's file lies on the world: its box (before its turn) and turn, its crop and
 * flips. */
export interface InkFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  crop: WallCrop;
  flip_x: boolean;
  flip_y: boolean;
}

const WHOLE: WallCrop = { x: 0, y: 0, w: 1, h: 1 };

export function inkFrame(row: Pick<WallItem, "x" | "y" | "w" | "h" | "rotation" | "style">): InkFrame {
  const look = pictureLook(row.style);
  return { x: row.x, y: row.y, w: Math.max(1e-6, row.w), h: Math.max(1e-6, row.h), rotation: row.rotation || 0, crop: look.crop ?? WHOLE, flip_x: look.flip_x, flip_y: look.flip_y };
}

/** The whole file as drawn for this frame (world px): its box shows the crop of it. */
export const drawnFile = (f: InkFrame): { w: number; h: number } => ({ w: f.w / f.crop.w, h: f.h / f.crop.h });

/** A world point in the box's own frame (px from its top-left, before its turn). */
export function localOf(f: InkFrame, p: Point): Point {
  const d = toLocal({ x: p.x - (f.x + f.w / 2), y: p.y - (f.y + f.h / 2) }, f.rotation);
  return { x: d.x + f.w / 2, y: d.y + f.h / 2 };
}

/** Whether a world point is on the picture as it shows (its box, turned; `pad` world px round it). */
export function onPicture(f: InkFrame, p: Point, pad = 0): boolean {
  const l = localOf(f, p);
  return l.x >= -pad && l.y >= -pad && l.x <= f.w + pad && l.y <= f.h + pad;
}

/** A world point in the picture's own 0–1 frame (the file's, before its crop, flips and turn). */
export function toInk(f: InkFrame, p: Point): Point {
  const l = localOf(f, p);
  let u = l.x / f.w;
  let v = l.y / f.h;
  if (f.flip_x) u = 1 - u;
  if (f.flip_y) v = 1 - v;
  return { x: f.crop.x + u * f.crop.w, y: f.crop.y + v * f.crop.h };
}

/** A point of the picture's own frame on the world (`toInk` the other way). */
export function fromInk(f: InkFrame, q: Point): Point {
  let u = (q.x - f.crop.x) / f.crop.w;
  let v = (q.y - f.crop.y) / f.crop.h;
  if (f.flip_x) u = 1 - u;
  if (f.flip_y) v = 1 - v;
  const d = fromLocal({ x: u * f.w - f.w / 2, y: v * f.h - f.h / 2 }, f.rotation);
  return { x: f.x + f.w / 2 + d.x, y: f.y + f.h / 2 + d.y };
}

/** A stroke's width kept (a part of the file's width as drawn) for one drawn `px` wide on screen at
 * `zoom`. */
export function inkSize(f: InkFrame, zoom: number, px = PENCIL_PX): number {
  const s = px / Math.max(1e-6, zoom) / drawnFile(f).w;
  return Math.min(1, Math.max(1e-5, Number.isFinite(s) ? s : INK_SIZE));
}

/** The points kept of a stroke (flat x, y pairs), within `tol` of what was drawn, measured with x
 * scaled by `sx` and y by `sy` (the file as drawn, so the same tolerance both ways): its first and
 * last always kept (Ramer–Douglas–Peucker, without recursion). */
export function simplify(points: readonly number[], tol: number, sx = 1, sy = 1): number[] {
  const n = points.length / 2;
  if (n <= 2) return [...points];
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = points[a * 2] * sx;
    const ay = points[a * 2 + 1] * sy;
    const bx = points[b * 2] * sx;
    const by = points[b * 2 + 1] * sy;
    let far = -1;
    let most = t2;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(points[i * 2] * sx, points[i * 2 + 1] * sy, ax, ay, bx, by);
      if (d > most) {
        most = d;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}

/** A stroke's points as kept: simplified within `tol` (as `simplify`), then more and more until
 * they are `max` at most (a very long stroke loses a little detail, never its ends). Tidied to
 * 1e-5 of the picture (a hundredth of a px on a 1000 px picture), so it stores small. */
export function keptPoints(points: readonly number[], tol: number, sx = 1, sy = 1, max = INK_POINTS_MAX): number[] {
  let t = Math.max(1e-9, tol);
  let out = simplify(points, t, sx, sy);
  while (out.length / 2 > max) {
    t *= 1.6;
    out = simplify(points, t, sx, sy);
  }
  return out.map((v) => Math.round(v * 1e5) / 1e5);
}

/** The squared distance from (px, py) to the segment (ax, ay)–(bx, by). */
export function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + t * dx - px;
  const y = ay + t * dy - py;
  return x * x + y * y;
}

const num = (v: number) => String(Math.round(v * 10) / 10);

/** The SVG path of a stroke (`INK_W` units; `aspect`: the file's height over its width as drawn):
 * through the middles of its points with curves, so a hand's stroke reads smooth; one point, a
 * dot (its round ends). Kept for each stroke and shape (a stroke's points never change). */
export function inkPath(points: readonly number[], aspect: number): string {
  const byShape = paths.get(points) ?? paths.set(points, new Map()).get(points)!;
  const key = Math.round(aspect * 1e4);
  const was = byShape.get(key);
  if (was !== undefined) return was;
  const n = points.length / 2;
  const X = (i: number) => points[i * 2] * INK_W;
  const Y = (i: number) => points[i * 2 + 1] * INK_W * aspect;
  let d = `M${num(X(0))} ${num(Y(0))}`;
  if (n === 1) d += `L${num(X(0))} ${num(Y(0))}`;
  else if (n === 2) d += `L${num(X(1))} ${num(Y(1))}`;
  else {
    for (let i = 1; i < n - 1; i++) d += `Q${num(X(i))} ${num(Y(i))} ${num((X(i) + X(i + 1)) / 2)} ${num((Y(i) + Y(i + 1)) / 2)}`;
    d += `L${num(X(n - 1))} ${num(Y(n - 1))}`;
  }
  byShape.set(key, d);
  return d;
}
const paths = new WeakMap<readonly number[], Map<number, string>>();

/** A picture's strokes as one SVG picture of their own (a data URL): what WallPicture shows once
 * they rest, so they cost what a picture costs as the view moves (an SVG in the page was drawn
 * again at each frame of a pan: a far wall of 100 strokes, twice the frame). Kept for each list
 * and shape (a picture's list is the very same while its strokes are). */
export function inkImage(inks: readonly Ink[], aspect: number): string {
  const byShape = images.get(inks) ?? images.set(inks, new Map()).get(inks)!;
  const key = Math.round(aspect * 1e4);
  const was = byShape.get(key);
  if (was !== undefined) return was;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${INK_W} ${num(INK_W * aspect)}" preserveAspectRatio="none">`;
  for (const k of inks) svg += `<path d="${inkPath(k.ink.points, aspect)}" fill="none" stroke="${inkColour(k.ink.colour)}" stroke-width="${num((k.ink.size ?? INK_SIZE) * INK_W)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg + "</svg>")}`;
  byShape.set(key, url);
  return url;
}
const images = new WeakMap<readonly Ink[], Map<number, string>>();

/** The strokes' pictures (`inkImage`) decoded on this page, by list: a picture made again as the
 * view comes back to it shows its strokes as that picture at once, never drawn in the page first
 * (W9 fix round, audit M2). By list, so nothing is kept for a list gone. */
const decoded = new WeakMap<readonly Ink[], string>();
export const inkDecoded = (inks: readonly Ink[], url: string | null): boolean => !!url && decoded.get(inks) === url;
export const markInkDecoded = (inks: readonly Ink[], url: string) => void decoded.set(inks, url);

/** The strokes seen on this page, by row id: one that comes into a picture's list again (an Undo,
 * a Redo) fades in; a new one (the pencil's, already drawn on its canvas) shows at once. */
const seenInks = new Set<string>();
/** A picture's list changing from `was` to `next`: the strokes that come back (seen before, now
 * in again), and whether any went or came. Notes every stroke of `next` as seen. */
export function inkChange(was: readonly Ink[], next: readonly Ink[]): { back: Set<string>; changed: boolean } {
  const before = new Set(was.map((k) => k.row.id));
  const back = new Set<string>();
  let changed = was.length !== next.length;
  for (const k of next) {
    if (before.has(k.row.id)) continue;
    changed = true;
    if (seenInks.has(k.row.id)) back.add(k.row.id);
  }
  for (const k of was) seenInks.add(k.row.id);
  for (const k of next) seenInks.add(k.row.id);
  return { back, changed };
}

/** What a canvas needs to trace a stroke (the live one: WallPencil). */
export interface Tracer {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
}

/** A stroke traced the way `inkPath` draws it (points in the canvas's own px). */
export function traceStroke(c: Tracer, pts: readonly Point[]) {
  const n = pts.length;
  if (!n) return;
  c.moveTo(pts[0].x, pts[0].y);
  if (n === 1) return c.lineTo(pts[0].x, pts[0].y);
  if (n === 2) return c.lineTo(pts[1].x, pts[1].y);
  for (let i = 1; i < n - 1; i++) c.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
  c.lineTo(pts[n - 1].x, pts[n - 1].y);
}

/** Strokes read from their rows: those that can be (a row whose style can't be read isn't drawn).
 * Each row read once (a stroke's points are checked as it is read: thousands of numbers each, read
 * again at every change of any stroke before). */
export function inksOf(rows: readonly WallItem[]): Ink[] {
  const out: Ink[] = [];
  for (const row of rows) {
    let k = read.get(row);
    if (k === undefined) {
      const ink = inkOf(row.style);
      k = ink ? { row, ink } : null;
      read.set(row, k);
    }
    if (k) out.push(k);
  }
  return out;
}
const read = new WeakMap<WallItem, Ink | null>();

/** A stroke's box in its picture's own frame (kept for each stroke). */
function boxOf(points: readonly number[]): { x0: number; y0: number; x1: number; y1: number } {
  const was = boxes.get(points);
  if (was) return was;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    x0 = Math.min(x0, points[i]);
    x1 = Math.max(x1, points[i]);
    y0 = Math.min(y0, points[i + 1]);
    y1 = Math.max(y1, points[i + 1]);
  }
  const b = { x0, y0, x1, y1 };
  boxes.set(points, b);
  return b;
}
const boxes = new WeakMap<readonly number[], { x0: number; y0: number; x1: number; y1: number }>();

/** Whether the eraser at world point `p` (its reach `r` world px) touches the stroke `ink` on the
 * picture of frame `f`: only where the picture shows (its box, turned), the stroke's own width
 * counted. Measured in the file as drawn (world px). */
export function touches(ink: InkStyle, f: InkFrame, p: Point, r: number): boolean {
  return inkNear(ink, f, p, r) != null;
}

/** Where the eraser at world point `p` (reach `r` world px) touches the stroke `ink` on the picture
 * of frame `f`: the point of the stroke's ink nearest `p` (world px; `p` itself when it is over
 * the ink), or null when it doesn't touch it. Only where the picture shows. */
export function inkNear(ink: InkStyle, f: InkFrame, p: Point, r: number): Point | null {
  if (!onPicture(f, p, r)) return null;
  const file = drawnFile(f);
  const q = toInk(f, p);
  const half = ((ink.size ?? INK_SIZE) * file.w) / 2;
  const reach = r + half;
  const b = boxOf(ink.points);
  const rx = reach / file.w;
  const ry = reach / file.h;
  if (q.x < b.x0 - rx || q.x > b.x1 + rx || q.y < b.y0 - ry || q.y > b.y1 + ry) return null;
  const px = q.x * file.w;
  const py = q.y * file.h;
  const pts = ink.points;
  let best = reach * reach;
  let at: Point | null = null;
  const seg = (ax: number, ay: number, bx: number, by: number) => {
    const c = segNearest(px, py, ax, ay, bx, by);
    const d2 = (c.x - px) ** 2 + (c.y - py) ** 2;
    if (d2 <= best) {
      best = d2;
      at = c;
    }
  };
  if (pts.length === 2) seg(pts[0] * file.w, pts[1] * file.h, pts[0] * file.w, pts[1] * file.h);
  for (let i = 0; i + 3 < pts.length; i += 2) seg(pts[i] * file.w, pts[i + 1] * file.h, pts[i + 2] * file.w, pts[i + 3] * file.h);
  const c = at as Point | null;
  if (!c) return null;
  // (From the stroke's middle line to the edge of its ink nearest the eraser.)
  const d = Math.sqrt(best);
  if (d <= half) return p;
  const k = half / d;
  return fromInk(f, { x: (c.x + (px - c.x) * k) / file.w, y: (c.y + (py - c.y) * k) / file.h });
}

/** The point of the segment (ax, ay)–(bx, by) nearest (px, py). */
function segNearest(px: number, py: number, ax: number, ay: number, bx: number, by: number): Point {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: ax + t * dx, y: ay + t * dy };
}

/** The picture a world point is on, the one on top (`rank`: its place in the stack); null: none. */
export function pictureAt<R extends Pick<WallItem, "id" | "x" | "y" | "w" | "h" | "rotation" | "style">>(rows: readonly R[], p: Point, rank: (id: string) => number): R | null {
  let top: R | null = null;
  let best = -Infinity;
  for (const r of rows) {
    if (!onPicture(inkFrame(r), p)) continue;
    const k = rank(r.id);
    if (k > best || (k === best && top && r.id > top.id)) {
      best = k;
      top = r;
    }
  }
  return top;
}

/** The strokes the eraser touches going from `a` to `b` (world px; reach `r`), on the picture on
 * top at each place it passes (a stroke under another picture is never reached through it): the
 * way is looked at every half reach. `rows`: the pictures; `inks(id)`: a picture's strokes.
 * `top`, when given, says what is on top at a point as the page has it (a card or words over a
 * picture cover it: W9 fix round, audit M1); else the pictures' boxes and `rank` say it. */
export function erasedAlong<R extends Pick<WallItem, "id" | "x" | "y" | "w" | "h" | "rotation" | "style">>(
  rows: readonly R[],
  inks: (id: string) => readonly Ink[] | undefined,
  a: Point,
  b: Point,
  r: number,
  rank: (id: string) => number,
  top?: (p: Point) => R | null,
): Set<string> {
  const out = new Set<string>();
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.min(200, Math.max(1, Math.ceil(len / Math.max(1e-6, r / 2))));
  for (let i = 0; i <= steps; i++) {
    const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
    const pic = top ? top(p) : pictureAt(rows, p, rank);
    if (!pic) continue;
    const f = inkFrame(pic);
    for (const k of inks(pic.id) ?? []) {
      if (out.has(k.row.id)) continue;
      const at = inkNear(k.ink, f, p, r);
      // (Its ink the eraser reaches must show there too: a stroke tucked under a card's edge
      // beside the eraser is under the card. W9 extra round, audit L3.)
      if (at && (!top || at === p || top(at)?.id === pic.id)) out.add(k.row.id);
    }
  }
  return out;
}

/** The tool in hand after the tool `pressed` is picked (its key, or the dock's button for the
 * pencil) with `now` in hand: one rule for both (W9 extra round, audit L5). The eraser is the
 * pencil's own: the pencil pressed with it in hand takes the pencil back, and the eraser pressed
 * again too; a tool pressed again (the pencil, the thread, the hand) is put down: Select. */
export function pickTool(now: WallTool, pressed: WallTool): WallTool {
  if (pressed === "eraser" && now === "eraser") return "pencil";
  return pressed !== "select" && now === pressed ? "select" : pressed;
}

/** What the page says as strokes are erased (`n` of them: the eraser, or "Erase its strokes"): one
 * wording for both (W9 fix round, audit M5). */
export const erasedWords = (n: number) => (n > 1 ? "Strokes erased" : "Stroke erased") as "Strokes erased" | "Stroke erased";

/** Whether the dock says where the pencil draws for the press off any picture made `at`, `seen` the
 * one already known as it mounted (a dock made anew says nothing at its mount; audit L8). */
export const missToSay = (at: number, seen: number): boolean => !!at && at !== seen;

/** What the page has on top at a point, as `document.elementsFromPoint` lists it there (top
 * first), for the pencil's sheet: the id of a picture of the Wall (`stage`) that shows there, or
 * null: something else over it (a card, words, a zone's name), anything over the sheet itself (the
 * dock, a bar, a toast), or nothing. What isn't a thing of the Wall under the sheet (an outline,
 * a guide, the live canvas) is passed over. The pencil's press, its cursor and the eraser at each
 * step ask it, so all three agree (W9 fix round, audit M1, L3). */
export function pictureOnTop(els: Iterable<Element>, sheet: Element | null | undefined, stage: Element): string | null {
  let under = !sheet;
  for (const el of els) {
    if (el === sheet) {
      under = true;
      continue;
    }
    if (!under || el === stage) return null;
    const thing = el.closest("[data-wall-note], [data-wall-thing]");
    if (!thing || !stage.contains(thing)) continue;
    return thing.getAttribute("data-wall-picture");
  }
  return null;
}
