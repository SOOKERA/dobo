// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's geometry, pure: the camera (where the world sits in the stage and at what zoom), the
// culling grid (what is near enough the view to be drawn), which size of a picture to show, the
// first spots of a board's notes and of new things, and the reading order for Tab.
//
// World px are the Wall's own units: a note 248 wide is 248 world px, whatever the zoom. The
// world layer is drawn as `transform: translate(x, y) scale(zoom)` from its top-left corner, so a
// world point p shows at `p × zoom + (x, y)` in the stage (stage px: the Wall's own box, from its
// top-left corner). Every pointer maths goes through here.
import type { Box } from "./arrange";
import type { WallSpot } from "./types";

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Where the world sits in the stage: its origin at (x, y) stage px, drawn at `zoom`. Saved per
 * board as it is (setting `wall_views`). */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

/** 10 % to 400 %. */
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
/** The steps of − and + (and Ctrl+− / Ctrl++). */
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3, 4] as const;
/** Fit leaves this much room around what it shows (stage px). */
export const FIT_MARGIN = 48;

export const clampZoom = (zoom: number): number => (Number.isFinite(zoom) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom)) : 1);

/** A stage point (pointer, relative to the stage's top-left) as a world point. */
export function toWorld(cam: Camera, p: Point): Point {
  return { x: (p.x - cam.x) / cam.zoom, y: (p.y - cam.y) / cam.zoom };
}

/** A world point as a stage point. */
export function toStage(cam: Camera, p: Point): Point {
  return { x: p.x * cam.zoom + cam.x, y: p.y * cam.zoom + cam.y };
}

/** The camera at `zoom` (clamped), the world point under `at` (stage px) staying under it: the
 * wheel and the pinch zoom about the pointer, − and + about the stage's centre. */
export function zoomAbout(cam: Camera, zoom: number, at: Point): Camera {
  const z = clampZoom(zoom);
  const w = toWorld(cam, at);
  return { x: at.x - w.x * z, y: at.y - w.y * z, zoom: z };
}

/** The next step up (`dir` 1) or down (-1) from `zoom`; a zoom between two steps goes to the
 * nearer one on that side. At either end it stays. */
export function stepZoom(zoom: number, dir: 1 | -1): number {
  const eps = 0.005;
  if (dir > 0) return ZOOM_STEPS.find((s) => s > zoom + eps) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find((s) => s < zoom - eps) ?? ZOOM_MIN;
}

/** The box around all these (null: none). */
export function bounds(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The camera that shows all these in the stage, `margin` around them, centred, never above
 * `max` (100 %: Fit never blows a small wall up) nor outside 10–400 %. Nothing: 100 % at the
 * world's origin, `margin` in. */
export function fit(boxes: readonly Box[], stage: Size, margin = FIT_MARGIN, max = 1): Camera {
  const b = bounds(boxes);
  if (!b) return { x: margin, y: margin, zoom: 1 };
  const room = { w: Math.max(1, stage.w - 2 * margin), h: Math.max(1, stage.h - 2 * margin) };
  const zoom = clampZoom(Math.min(max, room.w / Math.max(1, b.w), room.h / Math.max(1, b.h)));
  return { x: stage.w / 2 - (b.x + b.w / 2) * zoom, y: stage.h / 2 - (b.y + b.h / 2) * zoom, zoom };
}

/** The world box the stage shows, grown by `margin` screens on each side (1: the view and one
 * screen of margin, what is drawn). */
export function viewBox(cam: Camera, stage: Size, margin = 0): Box {
  const w = stage.w / cam.zoom;
  const h = stage.h / cam.zoom;
  const tl = toWorld(cam, { x: 0, y: 0 });
  return { x: tl.x - w * margin, y: tl.y - h * margin, w: w * (1 + 2 * margin), h: h * (1 + 2 * margin) };
}

/** Whether two boxes meet (touching edges count). */
export const meets = (a: Box, b: Box): boolean => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/** The culling grid's cell (world px). */
export const CELL = 512;

/** The most cells a side a box is listed in, or a view asks: a bigger one (a zone the size of a
 * city, a bad value) goes in a short list checked box by box, so nothing ever walks millions of
 * cells (Rust keeps every spot within `WORLD_MAX`, 1e7 px, but that is still 20,000 cells). */
export const CELLS_MAX = 64;

/** What is near the view, found without looking at every thing: each thing is listed in the
 * 512-px cells its box covers; a view asks only its cells, then checks the boxes. Moving or
 * resizing a thing re-lists that one only. A thing wider or taller than `CELLS_MAX` cells is kept
 * apart and checked on every ask; a view that big checks every box. */
export class CullGrid<K = string> {
  private cells = new Map<string, Set<K>>();
  private boxes = new Map<K, Box>();
  private big = new Set<K>();

  constructor(private cell = CELL) {}

  /** Whether a box spans more than `CELLS_MAX` cells a side (or isn't a finite box). */
  private huge(b: Box): boolean {
    const span = (a: number, len: number) => Math.floor((a + len) / this.cell) - Math.floor(a / this.cell);
    const sx = span(b.x, b.w);
    const sy = span(b.y, b.h);
    return !(sx <= CELLS_MAX && sy <= CELLS_MAX);
  }

  private keys(b: Box): string[] {
    const out: string[] = [];
    const c0 = Math.floor(b.x / this.cell);
    const c1 = Math.floor((b.x + b.w) / this.cell);
    const r0 = Math.floor(b.y / this.cell);
    const r1 = Math.floor((b.y + b.h) / this.cell);
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) out.push(`${c},${r}`);
    return out;
  }

  /** Lists (or re-lists) a thing at its box. */
  set(id: K, box: Box) {
    this.delete(id);
    this.boxes.set(id, box);
    if (this.huge(box)) {
      this.big.add(id);
      return;
    }
    for (const k of this.keys(box)) {
      let s = this.cells.get(k);
      if (!s) this.cells.set(k, (s = new Set()));
      s.add(id);
    }
  }

  delete(id: K) {
    const was = this.boxes.get(id);
    if (!was) return;
    this.boxes.delete(id);
    if (this.big.delete(id)) return;
    for (const k of this.keys(was)) {
      const s = this.cells.get(k);
      s?.delete(id);
      if (s && !s.size) this.cells.delete(k);
    }
  }

  get size() {
    return this.boxes.size;
  }

  /** The things whose box meets `area`. */
  query(area: Box): Set<K> {
    const out = new Set<K>();
    if (this.huge(area)) {
      for (const [id, b] of this.boxes) if (meets(b, area)) out.add(id);
      return out;
    }
    for (const id of this.big) if (meets(this.boxes.get(id)!, area)) out.add(id);
    for (const k of this.keys(area))
      for (const id of this.cells.get(k) ?? []) if (!out.has(id) && meets(this.boxes.get(id)!, area)) out.add(id);
    return out;
  }
}

/** What is drawn: the view and one screen of margin around it. */
export function drawn<K>(grid: CullGrid<K>, cam: Camera, stage: Size): Set<K> {
  return grid.query(viewBox(cam, stage, 1));
}

// ---- Which size of a picture to show ----

/** The ladder's sizes (long side, px), made by Rust when asked (`wallThumb`), each only below the
 * picture's own long side. */
export const RUNGS = [256, 512, 1024, 2048] as const;
/** The biggest original the Wall shows itself (long side), when it is the rung and still. */
export const ORIGINAL_MAX = 2048;
/** Above this many pixels a picture has no rung (thumbs.rs `MAX_PIXELS`): a plain tile. */
export const MAX_PIXELS = 100_000_000;
/** An animated original plays only while hovered or selected, and only up to this file size. */
export const ANIMATED_MAX_BYTES = 8 * 1024 * 1024;

/** What to show for a picture: a rung (its long side, px), the original itself, a plain tile with
 * its name ("Can’t show this picture": over 100 MP or unreadable), or nothing yet ("none": a
 * picture that may move, too small for any rung, while it isn't known whether it does; its box
 * only until that is known, a moment). */
export type RungPick = number | "original" | "tile" | "none";

export interface PictureInfo {
  /** Its natural size, upright (null: unreadable). */
  px_w: number | null;
  px_h: number | null;
  /** A GIF, an animated WebP… (or a file that may be one, held still until it is known). */
  animated?: boolean;
  /** Whether `animated` is known (false: a file that may move, not asked yet). */
  known?: boolean;
}

/** The size to show for a picture `screenLong` stage px long on its long side, at `dpr`: the
 * smallest rung at least that × DPR and below the picture's own long side; none big enough, the
 * original when it is ≤ 2048 on its long side and still, else the biggest rung it can have. An
 * animated picture shows its still rung, and its original only while `live` (hovered or
 * selected) and its file (`bytes`) is ≤ 8 MB. */
export function pickRung(p: PictureInfo, screenLong: number, dpr: number, opts: { live?: boolean; bytes?: number | null } = {}): RungPick {
  const { px_w: w, px_h: h } = p;
  if (!w || !h || w <= 0 || h <= 0 || w * h > MAX_PIXELS) return "tile";
  const own = Math.max(w, h);
  if (p.animated && opts.live && opts.bytes != null && opts.bytes <= ANIMATED_MAX_BYTES) return "original";
  const need = screenLong * (dpr || 1);
  const below = RUNGS.filter((r) => r < own);
  const fits = below.find((r) => r >= need);
  if (fits != null) return fits;
  if (!p.animated && own <= ORIGINAL_MAX) return "original";
  if (below.length) return below[below.length - 1];
  // (A moving picture smaller than every rung: its smallest rung all the same, a still at its own
  // size, Rust makes it (thumbs.rs `still_size`; W2b fix round, audit M2). Not known yet whether
  // it moves: nothing, a moment.)
  return p.animated && p.known !== false ? RUNGS[0] : "none";
}

// ---- Spots ----

/** A note's first spot on its wall: its spot in the columns (arrange.ts `pos`, board units before
 * the note size's zoom), its column's width; its height its content's. The first opening then
 * shows the board as it is. */
export function seedSpots(pos: ReadonlyMap<number, Box>): Map<number, WallSpot> {
  const out = new Map<number, WallSpot>();
  for (const [id, b] of pos) out.set(id, { x: b.x, y: b.y, w: b.w, h: 0, rotation: 0 });
  return out;
}

/** A note's width on the wall when nothing else says (a column's). */
export const NOTE_W = 248;
/** The room between two things a free spot leaves. */
export const SPOT_GAP = 18;

/** The first free spots right of everything on a wall (`boxes`), one for each of `n` new things,
 * in a row of `w` wide slots `gap` apart, along the top of what is there (an empty wall: from its
 * origin). */
export function freeSpots(boxes: readonly Box[], n = 1, w = NOTE_W, gap = SPOT_GAP): Point[] {
  const b = bounds(boxes);
  const x0 = b ? b.x + b.w + gap : 0;
  const y = b ? b.y : 0;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y }));
}

/** A row band of the reading order (world px). */
export const READING_BAND = 120;

/** The order Tab walks the things in: row by row (bands of 120 world px from the top), left to
 * right in each; ties by their top, then their id. */
export function readingOrder<K extends string | number>(things: readonly { id: K; x: number; y: number }[], band = READING_BAND): K[] {
  return [...things]
    .sort((a, b) => Math.floor(a.y / band) - Math.floor(b.y / band) || a.x - b.x || a.y - b.y || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((t) => t.id);
}
