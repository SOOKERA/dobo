// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A picture's tools on the Wall (W7), their geometry, pure: its turn, its flips, its crop, its
// actual size and reset, and a selection packed or aligned.
//
// A picture row's spot (x, y, w, h) is its box before its turn: the box turns about its middle by
// `rotation` degrees (clockwise on screen), and the picture is drawn in it flipped (its style's
// flip_x, flip_y) and cropped (its style's crop: the part of the whole file the box shows, in the
// file's own 0–1 frame, before the flips). So on screen a picture is its file, cropped, then
// flipped, then turned, in that order; a pencil stroke (W9) drawn in the file's 0–1 frame follows
// all three for free.
//
// "Local" px are the box's own frame: from its top-left corner before the turn, in world px.
// "Seen" is a crop as it shows in the box (flipped as the picture is): the crop frame is dragged in
// that frame, and stored back in the file's.
import type { Box } from "./arrange";
import type { Point } from "./wallGeo";
import type { WallCrop, WallSpot } from "./types";
import { CROP_MIN } from "./wallStyle";
import type { Corner } from "./wallPics";

const RAD = Math.PI / 180;
/** A box's edges kept to a hundredth of a world px (a crop and its way back land on the same box). */
const px = (v: number) => Math.round(v * 100) / 100;
const tidyBox = <B extends { x: number; y: number; w: number; h: number }>(b: B): B => ({ ...b, x: px(b.x), y: px(b.y), w: px(b.w), h: px(b.h) });
/** Equal within rounding (world px, degrees, fractions alike). */
const EPS = 1e-6;

/** An angle in degrees, in (−180, 180] (a quarter turn past 180 is −90: the same turn). */
export function normTurn(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let r = deg % 360;
  if (r > 180) r -= 360;
  if (r <= -180) r += 360;
  // (Kept tidy: a free turn's float never stores as 89.99999999.)
  r = Math.round(r * 1e4) / 1e4;
  return Object.is(r, -0) ? 0 : r;
}

/** The shortest way from `from` to `to` (degrees, −180 to 180): how a quarter turn plays. */
export function turnBetween(from: number, to: number): number {
  return normTurn(to - from);
}

/** A local delta (in the box's own frame) as a world delta: turned by `deg`. */
export function fromLocal(d: Point, deg: number): Point {
  if (!deg) return { x: d.x, y: d.y };
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return { x: d.x * c - d.y * s, y: d.x * s + d.y * c };
}

/** A world delta as a local one (in the box's own frame): turned back by `deg`. */
export function toLocal(d: Point, deg: number): Point {
  return fromLocal(d, -deg);
}

/** A box's four corners on the world, turned by `deg` about its middle: top-left, top-right,
 * bottom-right, bottom-left (as the box's own). */
export function turnedCorners(b: Box, deg: number): Point[] {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return [
    { x: -b.w / 2, y: -b.h / 2 },
    { x: b.w / 2, y: -b.h / 2 },
    { x: b.w / 2, y: b.h / 2 },
    { x: -b.w / 2, y: b.h / 2 },
  ].map((p) => {
    const q = fromLocal(p, deg);
    return { x: cx + q.x, y: cy + q.y };
  });
}

/** The upright box round a box turned by `deg` about its middle (itself when it isn't turned):
 * what the Wall culls, snaps, lassos, aligns and packs it by. */
export function turnedBox(b: Box, deg: number): Box {
  const r = normTurn(deg);
  if (!r) return { x: b.x, y: b.y, w: b.w, h: b.h };
  const c = Math.abs(Math.cos(r * RAD));
  const s = Math.abs(Math.sin(r * RAD));
  const w = b.w * c + b.h * s;
  const h = b.w * s + b.h * c;
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}

/** A box in a picture's own frame (local px), as the upright box round it on the world: its crop
 * frame's whole picture, for one. */
export function localBounds(spot: WallSpot, b: Box): Box {
  const pts = [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ].map((p) => {
    const d = fromLocal({ x: p.x - spot.w / 2, y: p.y - spot.h / 2 }, spot.rotation);
    return { x: spot.x + spot.w / 2 + d.x, y: spot.y + spot.h / 2 + d.y };
  });
  const x = Math.min(...pts.map((p) => p.x));
  const y = Math.min(...pts.map((p) => p.y));
  return { x, y, w: Math.max(...pts.map((p) => p.x)) - x, h: Math.max(...pts.map((p) => p.y)) - y };
}

/** Its spot moved so its upright box (`turnedBox`) has its top-left at `at`. */
export function spotAt<S extends Box>(spot: S, deg: number, at: Point): S {
  const t = turnedBox(spot, deg);
  return { ...spot, x: spot.x + at.x - t.x, y: spot.y + at.y - t.y };
}

/** A box with a new size `w` × `h`, its middle moved by `d` (local px: in its own frame), turned
 * by `deg`: the box that shows a new part, or a new size, of a turned picture where it should. */
function regrown(spot: Box, deg: number, w: number, h: number, d: Point): Box {
  const o = fromLocal(d, deg);
  const cx = spot.x + spot.w / 2 + o.x;
  const cy = spot.y + spot.h / 2 + o.y;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

// ---- Its size by a corner ----

/** A turned picture's box with a corner pulled by (dx, dy) world px, the opposite corner staying
 * where it is on the world: its shape kept (the side the pointer moved more leads), or, `free`,
 * each side as pulled. Never under `min` on its short side (free: on each side). Not turned, the
 * same as the Wall's upright pull (wallPics `cornerResize`). */
export function turnedResize(box: Box, deg: number, corner: Corner, dx: number, dy: number, free: boolean, min: number): Box {
  const d = toLocal({ x: dx, y: dy }, deg);
  const sx = corner === "tr" || corner === "br" ? 1 : -1;
  const sy = corner === "bl" || corner === "br" ? 1 : -1;
  let w = box.w + sx * d.x;
  let h = box.h + sy * d.y;
  if (free) {
    w = Math.max(min, w);
    h = Math.max(min, h);
  } else {
    const kx = w / box.w;
    const ky = h / box.h;
    const k0 = Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky;
    const k = Math.max(k0, min / Math.max(1e-9, Math.min(box.w, box.h)));
    w = box.w * k;
    h = box.h * k;
  }
  // (Its middle moves half the change, away from the corner that stays, in its own frame.)
  return regrown(box, deg, w, h, { x: (sx * (w - box.w)) / 2, y: (sy * (h - box.h)) / 2 });
}

// ---- Its turn ----

/** A free turn snaps to every this many degrees… */
export const TURN_SNAP = 45;
/** …when within this many of one. */
export const TURN_NEAR = 4;

/** The turn of a picture whose corner is pulled round its middle `c` from `from` to `to` (world
 * points), from the turn `start` it had: snapped to the nearest 45° within 4° (straight, a quarter
 * turn, a diagonal), unless `free`. */
export function freeTurn(start: number, c: Point, from: Point, to: Point, free = false): number {
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  const a1 = Math.atan2(to.y - c.y, to.x - c.x);
  const r = normTurn(start + (a1 - a0) / RAD);
  if (free) return r;
  const near = Math.round(r / TURN_SNAP) * TURN_SNAP;
  return Math.abs(r - near) <= TURN_NEAR ? normTurn(near) : r;
}

/** A quarter turn clockwise (`by` 1) or back (-1). */
export const quarterTurn = (deg: number, by: 1 | -1 = 1): number => normTurn(deg + 90 * by);

// ---- Its flips ----

export interface Flips {
  flip_x: boolean;
  flip_y: boolean;
}

/** A picture flipped as you see it: left to right (`x`) or upside down (`y`) on screen, whatever
 * its turn. Flipped in its own frame and turned the other way, which on screen is the same as a
 * mirror of the turned picture (a mirror times a turn is the opposite turn times the mirror). */
export function flipSeen(look: Flips, deg: number, axis: "x" | "y"): Flips & { rotation: number } {
  return {
    flip_x: axis === "x" ? !look.flip_x : look.flip_x,
    flip_y: axis === "y" ? !look.flip_y : look.flip_y,
    rotation: normTurn(-deg),
  };
}

/** How a picture shows (its 2 × 2 matrix, `[a, b, c, d]`: x' = a·x + c·y, y' = b·x + d·y): its
 * flips, then its turn, as WallPicture draws them. (For tests: two looks that show the same.) */
export function lookMatrix(look: Flips, deg: number): [number, number, number, number] {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  const fx = look.flip_x ? -1 : 1;
  const fy = look.flip_y ? -1 : 1;
  return [c * fx, s * fx, -s * fy, c * fy];
}

// ---- Its crop ----

const WHOLE: WallCrop = { x: 0, y: 0, w: 1, h: 1 };
const isWhole = (c: WallCrop) => c.x <= EPS && c.y <= EPS && c.w >= 1 - EPS && c.h >= 1 - EPS;
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

/** A crop in the file's frame as it shows in the box (flipped as the picture is), or back: the
 * same both ways. No crop: the whole picture. */
export function seenCrop(crop: WallCrop | null, look: Flips): WallCrop {
  const c = crop ?? WHOLE;
  return { x: look.flip_x ? 1 - c.x - c.w : c.x, y: look.flip_y ? 1 - c.y - c.h : c.y, w: c.w, h: c.h };
}

/** A crop seen in the box, stored in the file's frame (null: the whole picture, no crop). Kept
 * within the picture, never under `CROP_MIN` a side. */
export function fileCrop(seen: WallCrop, look: Flips): WallCrop | null {
  const w = Math.min(1, Math.max(CROP_MIN, seen.w));
  const h = Math.min(1, Math.max(CROP_MIN, seen.h));
  const x = Math.min(1 - w, Math.max(0, seen.x));
  const y = Math.min(1 - h, Math.max(0, seen.y));
  const c = seenCrop({ x, y, w, h }, look);
  const out = { x: tidy(c.x), y: tidy(c.y), w: tidy(c.w), h: tidy(c.h) };
  return isWhole(out) ? null : out;
}

/** A crop being made: the whole picture (`full`) and the frame kept (`rect`), in the box's local
 * px, as it shows (flipped). It starts as the box itself, the whole picture round it. */
export interface CropFrame {
  full: Box;
  rect: Box;
}

/** The crop frame of a picture `w` × `h` (its box) showing `crop` of its file. */
export function cropStart(box: { w: number; h: number }, crop: WallCrop | null, look: Flips): CropFrame {
  const s = seenCrop(crop, look);
  // (`+ 0`: never a −0.)
  return { full: { x: (-s.x / s.w) * box.w + 0, y: (-s.y / s.h) * box.h + 0, w: box.w / s.w, h: box.h / s.h }, rect: { x: 0, y: 0, w: box.w, h: box.h } };
}

/** What a crop frame's edges or body do: a corner, a side, or the whole frame moved ("m"). */
export type CropHandle = Corner | "l" | "r" | "t" | "b" | "m";

/** The crop frame `rect` with `handle` pulled by (dx, dy) local px (`from`: the frame as the pull
 * began), kept inside the whole picture and never under `min` a side. */
export function cropDrag(from: Box, full: Box, handle: CropHandle, dx: number, dy: number, min: number): Box {
  const fx1 = full.x + full.w;
  const fy1 = full.y + full.h;
  // (Never under a hundredth of the whole picture a side either, the least a crop is stored at
  // (`fileCrop`): a smaller frame would be kept wider than its box, the picture squeezed. Audit L7.)
  const mw = Math.min(full.w, Math.max(min, CROP_MIN * full.w));
  const mh = Math.min(full.h, Math.max(min, CROP_MIN * full.h));
  if (handle === "m") {
    const x = Math.min(fx1 - from.w, Math.max(full.x, from.x + dx));
    const y = Math.min(fy1 - from.h, Math.max(full.y, from.y + dy));
    return { x, y, w: from.w, h: from.h };
  }
  let x0 = from.x;
  let y0 = from.y;
  let x1 = from.x + from.w;
  let y1 = from.y + from.h;
  if (handle === "l" || handle === "tl" || handle === "bl") x0 = Math.min(x1 - mw, Math.max(full.x, x0 + dx));
  if (handle === "r" || handle === "tr" || handle === "br") x1 = Math.max(x0 + mw, Math.min(fx1, x1 + dx));
  if (handle === "t" || handle === "tl" || handle === "tr") y0 = Math.min(y1 - mh, Math.max(full.y, y0 + dy));
  if (handle === "b" || handle === "bl" || handle === "br") y1 = Math.max(y0 + mh, Math.min(fy1, y1 + dy));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** What a crop frame's key moves: the arrows move it ("move"), Ctrl+arrows size it ("size"), as
 * seen on screen, whatever its picture's turn (`deg`): → moves it right on screen, and Ctrl+→ moves
 * the side seen on the right (its own side whose outward way, turned, is nearest the screen's
 * right; ↑ ↓ the side seen at the bottom) to the right. Audit M4. `step` and `min` local px. */
export function cropByKey(f: CropFrame, deg: number, dir: Point, size: boolean, step: number, min: number): Box {
  const d = toLocal({ x: dir.x * step, y: dir.y * step }, deg);
  if (!size) return cropDrag(f.rect, f.full, "m", d.x, d.y, min);
  const n = toLocal(dir.x ? { x: 1, y: 0 } : { x: 0, y: 1 }, deg);
  const side: CropHandle = Math.abs(n.x) >= Math.abs(n.y) ? (n.x > 0 ? "r" : "l") : n.y > 0 ? "b" : "t";
  return cropDrag(f.rect, f.full, side, d.x, d.y, min);
}

/** Where a key pressed during a crop lands: the More menu or a layer over it ("menu"), a control
 * of the bar other than Crop ("tool"), a field (the see-through slider: "input"), or the frame
 * itself (the picture, the stage, the Crop button: "frame"). */
export type CropKeyOn = "menu" | "tool" | "input" | "frame";
export type CropKeyPlan = { do: "pass" } | { do: "eat" } | { do: "cancel" } | { do: "keep" } | { do: "move" | "size"; dir: Point };
const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

/** What a key does while a crop frame is open (W7 fix round, audit M1, L1, L2):
 * - Esc leaves the picture as it was, unless a menu over it takes it first (it closes that);
 * - Ctrl+Z does the same, and goes no further: the crop wrote no step, so an Undo passing through
 *   took back the one before it; Ctrl+Y (Ctrl+Shift+Z) is eaten (there is nothing to redo here);
 * - on another control of the bar, its own keys stay its own (← → along it, Enter presses it);
 * - Enter keeps the crop; the arrows move the frame, Ctrl+arrows size it (never in a field, nor
 *   with Alt). */
export function cropKeyPlan(k: { key: string; latin: string; ctrl: boolean; shift: boolean; alt: boolean }, on: CropKeyOn): CropKeyPlan {
  if (k.key === "Escape") return on === "menu" ? { do: "pass" } : { do: "cancel" };
  if (k.ctrl && k.latin === "z" && !k.shift) return { do: "cancel" };
  if (k.ctrl && (k.latin === "y" || k.latin === "z")) return { do: "eat" };
  if (on === "menu" || on === "tool") return { do: "pass" };
  if (k.key === "Enter") return { do: "keep" };
  const d = ARROWS[k.key];
  if (!d || on === "input" || k.alt) return { do: "pass" };
  return { do: k.ctrl ? "size" : "move", dir: d };
}

/** A crop kept: its crop in the file's frame (null: the whole picture) and its new box, which
 * shows the part kept just where it showed in the crop frame (turned with the picture). */
export function cropEnd(spot: WallSpot, frame: CropFrame, look: Flips): { crop: WallCrop | null; spot: WallSpot } {
  const { full, rect } = frame;
  const crop = fileCrop({ x: (rect.x - full.x) / full.w, y: (rect.y - full.y) / full.h, w: rect.w / full.w, h: rect.h / full.h }, look);
  const b = regrown(spot, spot.rotation, rect.w, rect.h, { x: rect.x + rect.w / 2 - spot.w / 2, y: rect.y + rect.h / 2 - spot.h / 2 });
  return { crop, spot: tidyBox({ ...b, rotation: spot.rotation }) };
}

/** The whole picture shown again ("Show the whole picture"): the part shown stays where it is, the
 * rest round it, at the same size. */
export function uncropSpot(spot: WallSpot, crop: WallCrop | null, look: Flips): WallSpot {
  const f = cropStart(spot, crop, look);
  return cropEnd(spot, { full: f.full, rect: f.full }, look).spot;
}

// ---- Its size ----

/** One pixel of the file a world px ("Actual size": at 100 % it shows as its own pixels), the
 * part shown only, its middle where it was, its turn kept. */
export function actualSpot(spot: WallSpot, px: { w: number; h: number }, crop: WallCrop | null): WallSpot {
  const w = px.w * (crop?.w ?? 1);
  const h = px.h * (crop?.h ?? 1);
  return tidyBox({ x: spot.x + spot.w / 2 - w / 2, y: spot.y + spot.h / 2 - h / 2, w, h, rotation: spot.rotation });
}

/** A picture reset: the whole of it, upright, its own shape (`px`: its file's size; unknown, the
 * box's), as wide as the whole file showed, its middle where it was. */
export function resetSpot(spot: WallSpot, crop: WallCrop | null, px: { w: number; h: number } | null): WallSpot {
  const w = spot.w / (crop?.w ?? 1);
  const h = px && px.w > 0 && px.h > 0 ? (w * px.h) / px.w : spot.h / (crop?.h ?? 1);
  return tidyBox({ x: spot.x + spot.w / 2 - w / 2, y: spot.y + spot.h / 2 - h / 2, w, h, rotation: 0 });
}

// ---- A selection packed, or aligned ----

/** The room left between things packed. */
export const PACK_GAP = 8;

export interface Placed<K> {
  id: K;
  box: Box;
}

/** Things packed in shelves (rows) from the top-left of all of them, `gap` apart: the tallest
 * first (ties in the order given), each row filled left to right up to a width. The width is the
 * one, of the widths the rows could break at, that packs them tightest in a block nearest 4 : 3 (a
 * screen's shape); never narrower than the widest thing. Each thing's new top-left. */
export function shelfPack<K>(things: readonly Placed<K>[], gap = PACK_GAP): Map<K, Point> {
  if (!things.length) return new Map();
  const x0 = Math.min(...things.map((t) => t.box.x));
  const y0 = Math.min(...things.map((t) => t.box.y));
  const order = things.map((t, i) => ({ t, i })).sort((a, b) => b.t.box.h - a.t.box.h || a.i - b.i);
  const widest = Math.max(...things.map((t) => t.box.w));
  // (The widths a row could end at: the widest thing alone, then each run of the order. At most
  // 160 of them looked at, evenly: a few hundred pictures stay a few ms.)
  const ends: number[] = [];
  let run = -gap;
  for (const { t } of order) ends.push(Math.max(widest, (run += t.box.w + gap)));
  const step = Math.max(1, Math.ceil(ends.length / 160));
  const widths = [...new Set(ends.filter((_, i) => i % step === 0 || i === ends.length - 1))];
  const lay = (room: number) => {
    const at = new Map<K, Point>();
    let x = 0;
    let y = 0;
    let row = 0;
    let w = 0;
    for (const { t } of order) {
      if (x > 0 && x + t.box.w > room + EPS) {
        y += row + gap;
        x = 0;
        row = 0;
      }
      at.set(t.id, { x: x0 + x, y: y0 + y });
      w = Math.max(w, x + t.box.w);
      x += t.box.w + gap;
      row = Math.max(row, t.box.h);
    }
    const h = y + row;
    // (Tight, and near 4 : 3: its area, more the further its shape is from that.)
    return { at, score: w * h * (1 + Math.abs(Math.log(w / Math.max(1e-9, h) / (4 / 3)))) };
  };
  let best = lay(widths[0]);
  for (const room of widths.slice(1)) {
    const next = lay(room);
    if (next.score < best.score - EPS) best = next;
  }
  return best.at;
}

export type AlignSide = "left" | "right" | "top" | "bottom";

/** Things lined up on the edge of all of them: their left edges on the leftmost, their right on
 * the rightmost, and so on. Each thing's new top-left. */
export function alignTo<K>(things: readonly Placed<K>[], side: AlignSide): Map<K, Point> {
  const out = new Map<K, Point>();
  if (!things.length) return out;
  const left = Math.min(...things.map((t) => t.box.x));
  const top = Math.min(...things.map((t) => t.box.y));
  const right = Math.max(...things.map((t) => t.box.x + t.box.w));
  const bottom = Math.max(...things.map((t) => t.box.y + t.box.h));
  for (const { id, box } of things) {
    const x = side === "left" ? left : side === "right" ? right - box.w : box.x;
    const y = side === "top" ? top : side === "bottom" ? bottom - box.h : box.y;
    out.set(id, { x, y });
  }
  return out;
}
