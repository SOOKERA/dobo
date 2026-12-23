// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's hands on its things, pure: what is under the pointer, what a lasso takes, how a click
// or a lasso changes the selection, the soft alignment guides a move snaps to, a nudge, a note's
// width between its handles, when cards draw in their far form, where a new note finds room, and
// how a carried line pans the Wall at its edges.
//
// Everything here is in world px (wallGeo.ts) unless it says otherwise: the snapping's reach is
// given in screen px and turned into world px by the caller's zoom.
import type { Box } from "./arrange";
import { meets, type Point } from "./wallGeo";

// ---- What is under the pointer ----

/** A thing as the hit tests see it: its box (world px), listed bottom first (as drawn). */
export interface Thing<K> {
  id: K;
  box: Box;
}

/** The topmost thing under `p` (null: the bare paper). */
export function hitAt<K>(p: Point, things: readonly Thing<K>[]): K | null {
  for (let i = things.length - 1; i >= 0; i--) {
    const b = things[i].box;
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return things[i].id;
  }
  return null;
}

/** The box a lasso drawn from `a` to `b` covers. */
export function lassoBox(a: Point, b: Point): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** What a lasso takes: everything it touches. */
export function lassoed<K>(area: Box, things: readonly Thing<K>[]): K[] {
  return things.filter((t) => meets(area, t.box)).map((t) => t.id);
}

// ---- The selection ----

/** A click on a thing: it alone; with Shift, added to the rest, or taken out of it when it was in. */
export function clickSelect<K>(sel: ReadonlySet<K>, id: K, shift: boolean): Set<K> {
  if (!shift) return new Set([id]);
  const out = new Set(sel);
  if (out.has(id)) out.delete(id);
  else out.add(id);
  return out;
}

/** A thing pressed to be moved: the selection if it is in it (they move together), else it alone
 * (with Shift, added to the rest). */
export function grabSelect<K>(sel: ReadonlySet<K>, id: K, shift: boolean): Set<K> {
  if (sel.has(id)) return new Set(sel);
  return shift ? new Set([...sel, id]) : new Set([id]);
}

/** A lasso drawn: what it took; with Shift, added to what was selected. */
export function lassoSelect<K>(sel: ReadonlySet<K>, took: readonly K[], shift: boolean): Set<K> {
  return shift ? new Set([...sel, ...took]) : new Set(took);
}

/** The box around a few boxes (null: none). */
export function around(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---- Soft alignment guides ----

/** How near (screen px) an edge or a middle must come to another's to snap to it. */
export const SNAP_PX = 6;

/** A guide drawn while a move snaps: a line along `axis` ("x": an upright line at x = `at`; "y":
 * a level one at y = `at`), from `from` to `to` on the other axis. */
export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

/** A box's three lines along one axis: its start, its middle, its end. */
const linesOf = (b: Box, axis: "x" | "y"): [number, number, number] => (axis === "x" ? [b.x, b.x + b.w / 2, b.x + b.w] : [b.y, b.y + b.h / 2, b.y + b.h]);

/** The nudge (dx, dy) that lines `moving` up with the others, edge to edge or middle to middle,
 * within `reach` (world px) on each axis, the nearest line winning; and the guides to draw, each
 * one covering the boxes that share that line. Nothing near: no nudge, no guide. */
export function snapMove(moving: Box, others: readonly Box[], reach: number): { dx: number; dy: number; guides: Guide[] } {
  const best = { x: { d: Infinity, at: 0 }, y: { d: Infinity, at: 0 } };
  for (const axis of ["x", "y"] as const) {
    const mine = linesOf(moving, axis);
    for (const o of others) {
      for (const at of linesOf(o, axis)) {
        for (const m of mine) {
          const d = at - m;
          if (Math.abs(d) <= reach && Math.abs(d) < Math.abs(best[axis].d)) best[axis] = { d, at };
        }
      }
    }
  }
  const dx = Number.isFinite(best.x.d) ? best.x.d : 0;
  const dy = Number.isFinite(best.y.d) ? best.y.d : 0;
  const moved: Box = { ...moving, x: moving.x + dx, y: moving.y + dy };
  const guides: Guide[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (const axis of ["x", "y"] as const) {
    if (!Number.isFinite(best[axis].d)) continue;
    const at = best[axis].at;
    const lined = [moved, ...others.filter((o) => linesOf(o, axis).some((v) => near(v, at)))];
    // (Along the other axis: from the first box's start to the last one's end.)
    const span = lined.map((b) => (axis === "x" ? [b.y, b.y + b.h] : [b.x, b.x + b.w]));
    guides.push({ axis, at, from: Math.min(...span.map((s) => s[0])), to: Math.max(...span.map((s) => s[1])) });
  }
  return { dx, dy, guides };
}

// ---- Nudging ----

/** Arrows nudge a selection 1 world px; with Shift, 10. Another key: none. */
export function nudgeOf(key: string, shift: boolean): Point | null {
  const n = shift ? 10 : 1;
  switch (key) {
    case "ArrowLeft":
      return { x: -n, y: 0 };
    case "ArrowRight":
      return { x: n, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -n };
    case "ArrowDown":
      return { x: 0, y: n };
  }
  return null;
}

// ---- A note's width ----

/** A note on the Wall is 180 to 720 world px wide; its height follows what is in it. */
export const NOTE_MIN_W = 180;
export const NOTE_MAX_W = 720;

export const clampWidth = (w: number, min = NOTE_MIN_W, max = NOTE_MAX_W): number => Math.min(max, Math.max(min, Number.isFinite(w) ? w : min));

/** The widths a thing's handles keep it within (a note's by default; words' are wider: W2a). */
export interface WidthBounds {
  min: number;
  max: number;
}
const NOTE_BOUNDS: WidthBounds = { min: NOTE_MIN_W, max: NOTE_MAX_W };

/** A note's left and width after its `side` handle is dragged `dx` world px: the right handle moves
 * its right edge; the left one its left edge, the right one staying where it was. */
export function widthBy(spot: { x: number; w: number }, side: "left" | "right", dx: number, b: WidthBounds = NOTE_BOUNDS): { x: number; w: number } {
  if (side === "right") return { x: spot.x, w: clampWidth(spot.w + dx, b.min, b.max) };
  const w = clampWidth(spot.w - dx, b.min, b.max);
  return { x: spot.x + spot.w - w, w };
}

/** A width handle dragged `dx` world px, snapping as a move does (audit L8): the edge it moves
 * lines up with the others' upright lines (their starts, middles and ends) within `reach` world
 * px, the nearest winning, the width kept within 180 to 720 (a snap that would pass them is no
 * snap); the guide covers the boxes on that line. `reach` 0 (Alt): free. */
export function snapWidth(box: Box, side: "left" | "right", dx: number, others: readonly Box[], reach: number, b: WidthBounds = NOTE_BOUNDS): { x: number; w: number; guides: Guide[] } {
  const free = widthBy(box, side, dx, b);
  if (reach <= 0 || !others.length) return { ...free, guides: [] };
  const edge = side === "right" ? free.x + free.w : free.x;
  let best = { d: Infinity, at: 0 };
  for (const o of others)
    for (const at of linesOf(o, "x")) {
      const d = at - edge;
      if (Math.abs(d) <= reach && Math.abs(d) < Math.abs(best.d)) best = { d, at };
    }
  if (!Number.isFinite(best.d)) return { ...free, guides: [] };
  const snapped = widthBy(box, side, dx + best.d, b);
  // (Held by the width's bounds short of the line: not lined up, no guide.)
  if (Math.abs((side === "right" ? snapped.x + snapped.w : snapped.x) - best.at) >= 0.5) return { ...free, guides: [] };
  // (The guide covers the others on that line and reaches the note, never runs along the note's
  // own edge: its outline is there, and two blue lines side by side read as one doubled. L9.)
  const lined = others.filter((o) => linesOf(o, "x").some((v) => Math.abs(v - best.at) < 0.5));
  let from = Math.min(...lined.map((b) => b.y));
  let to = Math.max(...lined.map((b) => b.y + b.h));
  if (box.y >= to) to = box.y;
  else if (box.y + box.h <= from) from = box.y + box.h;
  else [from, to] = [Math.min(from, box.y), Math.max(to, box.y + box.h)];
  return { ...snapped, guides: [{ axis: "x", at: best.at, from, to }] };
}

// ---- The far form ----

/** Below 50 %, cards draw in their far form (title, a thin progress bar, the colour dot); the line
 * has room under it so a zoom resting about it never flickers: in under 48 %, out at 50 % and
 * over. (Out at 50 % itself, not over 52 %: the zoom's own step to 50 % then looks the same
 * whichever way it was reached. Audit L4.) */
export const FAR_IN = 0.48;
export const FAR_OUT = 0.5;

export function farForm(zoom: number, was: boolean): boolean {
  return was ? zoom < FAR_OUT : zoom < FAR_IN;
}

/** The far form's title on screen never under this (px), down to 25 % (audit O1). */
export const FAR_READ_PX = 10;
/** Under this zoom, the far form is a map: its colour dot and its bar, the title on hover. */
export const FAR_MAP = 0.2;

/** The far form's title size (world px), for the zoom it was decided at: 10 px or more on screen
 * down to 25 % (O1), never smaller than the card's own title (19), nor over 40 (from there, under
 * 25 %, it gets smaller on screen with the zoom). */
export function farTitle(zoom: number): number {
  return Math.ceil(Math.min(40, Math.max(19, FAR_READ_PX / Math.max(0.05, zoom))));
}

/** How many lines the far form's title takes at a zoom: two, whole words; one with "…" once its
 * size is at its most (40, 25 % and under: fewer words would fit on two); none under 20 % (`FAR_MAP`:
 * its dot and its bar, the title on hover). */
export function farLines(zoom: number): 0 | 1 | 2 {
  if (zoom < FAR_MAP) return 0;
  return farTitle(zoom) >= 40 ? 1 : 2;
}

/** A card's edge band (the thin band round it that moves it), in world px for a zoom: 6 px on
 * screen, decided when a gesture settles (audit L6: 6 world px was 18 on screen at 300 %, taking
 * presses meant for the lasso beside it, and 1.5 at 25 %). Kept to half pixels. */
export function edgeBand(zoom: number): number {
  return Math.round((6 / Math.max(0.05, zoom)) * 2) / 2;
}

// ---- Where a new note goes ----

/** Where the pointer sits on a new note's title (from its top-left corner): a note made where
 * you click (the note tool, the board's menu, a line dropped on the paper) comes in under it. */
export const TITLE_AT: Point = { x: 28, y: 18 };

/** A new note's top-left for a click at `at`. */
export const noteAt = (at: Point): Point => ({ x: at.x - TITLE_AT.x, y: at.y - TITLE_AT.y });

/** A new note's spot kept inside the view (world px: `view`, the part of the stage left clear
 * of its margins and the dock), so a note made near an edge comes in whole where it was asked
 * for, the camera never moving to it (audit M5). A view too small for it: its top-left corner in
 * view. */
export function inView(spot: Point & { w: number; h: number }, view: Box): Point {
  const x = Math.max(view.x, Math.min(spot.x, view.x + view.w - spot.w));
  const y = Math.max(view.y, Math.min(spot.y, view.y + view.h - spot.h));
  return { x, y };
}

/** The room kept between a new note and its neighbours. */
export const ROOM_GAP = 18;

/** The free spot nearest `want` (its top-left), for a box `want.w` × `want.h`: one that meets none
 * of `boxes` with `gap` between, looked for ring by ring around it (24 px apart); none within
 * `rings`: `want` itself. `within`: only spots whose whole box is in it count (the view's room). */
export function freeNear(want: Box, boxes: readonly Box[], gap = ROOM_GAP, rings = 40, step = 24, within?: Box): Point {
  const fits = (x: number, y: number) => !within || (x >= within.x - 0.5 && y >= within.y - 0.5 && x + want.w <= within.x + within.w + 0.5 && y + want.h <= within.y + within.h + 0.5);
  const free = (x: number, y: number) => fits(x, y) && !boxes.some((b) => meets({ x: x - gap, y: y - gap, w: want.w + 2 * gap, h: want.h + 2 * gap }, { x: b.x + 0.5, y: b.y + 0.5, w: Math.max(0, b.w - 1), h: Math.max(0, b.h - 1) }));
  if (free(want.x, want.y)) return { x: want.x, y: want.y };
  for (let r = 1; r <= rings; r++) {
    // (Each spot on the ring, nearest first.)
    const ring: Point[] = [];
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) ring.push({ x: want.x + i * step, y: want.y + j * step });
    ring.sort((a, b) => Math.hypot(a.x - want.x, a.y - want.y) - Math.hypot(b.x - want.x, b.y - want.y));
    const hit = ring.find((p) => free(p.x, p.y));
    if (hit) return hit;
  }
  return { x: want.x, y: want.y };
}

// ---- A carried line at the Wall's edges ----

/** How near the stage's edge (screen px) a carried line pans the Wall, and its most per step. */
export const PAN_EDGE = 48;
export const PAN_STEP = 12;

/** How far a carried line at `p` pans the Wall this step (screen px, the camera's way: near the
 * left edge the world comes right). Faster the nearer the edge; nothing away from them, nor once
 * the pointer has left the stage (over the bar, the Inbox, the tree: it is carried there). */
export function edgePan(p: Point, stage: { left: number; top: number; right: number; bottom: number }, edge = PAN_EDGE, most = PAN_STEP): Point {
  if (p.x < stage.left || p.x > stage.right || p.y < stage.top || p.y > stage.bottom) return { x: 0, y: 0 };
  const by = (into: number) => (into < edge ? Math.round(most * (1 - into / edge)) : 0);
  const dx = by(p.x - stage.left) - by(stage.right - p.x);
  const dy = by(p.y - stage.top) - by(stage.bottom - p.y);
  return { x: dx, y: dy };
}
