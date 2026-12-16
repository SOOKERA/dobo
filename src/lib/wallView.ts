// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's view, pure: which board has a Wall, how the wheel, the keys and a drag move its
// camera, where its paper's grain sits as it pans, when it is narrow, and the glide between a
// board's columns and its Wall (where each note is in the columns, on screen, and where it goes).
//
// Stage px are the Wall's own box, from its top-left corner (wallGeo.ts). Client px are the
// window's (what `getBoundingClientRect` gives). The board's column spots are read in client px
// before anything changes for the swap, and turned into stage px once the stage is where it will
// be: what moves above the board on the way (its top pinning, the Inbox becoming chips, the main
// board's Wall bar) never makes a note jump.
import type { Box } from "./arrange";
import type { Place, Space, WallItem, WallSpot } from "./types";
import { FIT_MARGIN, NOTE_W, SPOT_GAP, clampZoom, fit, freeSpots, meets, stepZoom, toStage, zoomAbout, type Camera, type Point, type Size } from "./wallGeo";
import { mainKey, placeKey } from "./placeNav";
import { ROOM_GAP, freeNear } from "./wallPick";

/** The board whose Wall the view can show: a board (its id), or a space's main board; none in
 * All (it mixes two spaces) nor in a folder (it shows boards, not notes). */
export function wallKeyOf(view: Space | "all", open: Pick<Place, "id" | "kind"> | null): string | null {
  if (open) return open.kind === "board" ? placeKey(open.id) : null;
  return view === "all" ? null : mainKey(view);
}

/** The tree's wall mark (W5, X-tree): a board or a main board (never a folder) that opens on its
 * Wall (`opensOn`: wall.svelte.ts, its side kept, unless Settings say "always Columns"). */
export function wallMarked(row: { kind: "main" | "board" | "folder"; key: string }, opensOn: (key: string) => "wall" | "columns"): boolean {
  return row.kind !== "folder" && opensOn(row.key) === "wall";
}

// ---- The camera, moved ----

/** A wheel turn (or a touchpad's two fingers) as the Wall takes it. */
export interface WheelTurn {
  dx: number;
  dy: number;
  /** 0 px, 1 lines, 2 pages (WheelEvent.deltaMode). */
  mode: number;
  ctrl: boolean;
  shift: boolean;
}

/** A line of a wheel in px, and how fast a turn zooms (a mouse notch of 100 px: about 13 %). */
const LINE_PX = 16;
const ZOOM_PER_PX = 1 / 500;

/** The camera after a wheel turn at `at` (stage px): Ctrl + wheel (a pinch on a touchpad) zooms
 * about the pointer; else the wheel pans (`wheel` "pan", the default: Shift turns it sideways),
 * or zooms too (`wheel` "zoom", PureRef's way). */
export function wheelCamera(cam: Camera, turn: WheelTurn, at: Point, wheel: "pan" | "zoom", page: Size): Camera {
  const k = turn.mode === 1 ? LINE_PX : turn.mode === 2 ? page.h : 1;
  const dx = turn.dx * k;
  const dy = turn.dy * k;
  if (turn.ctrl || wheel === "zoom") {
    const d = dy || dx;
    if (!d) return cam;
    return zoomAbout(cam, cam.zoom * Math.pow(2, -d * ZOOM_PER_PX), at);
  }
  if (turn.shift && !dx) return { ...cam, x: cam.x - dy };
  return { ...cam, x: cam.x - dx, y: cam.y - dy };
}

/** The camera one zoom step in (`dir` 1) or out (-1), about the stage's centre. */
export function stepCamera(cam: Camera, dir: 1 | -1, stage: Size): Camera {
  return zoomAbout(cam, stepZoom(cam.zoom, dir), { x: stage.w / 2, y: stage.h / 2 });
}

/** The camera at `zoom`, about the stage's centre (Ctrl+0: 100 %). */
export function zoomCamera(cam: Camera, zoom: number, stage: Size): Camera {
  return zoomAbout(cam, clampZoom(zoom), { x: stage.w / 2, y: stage.h / 2 });
}

/** The camera dragged by (dx, dy) stage px (the Hand, Space + drag, the middle button). */
export const panBy = (cam: Camera, dx: number, dy: number): Camera => ({ ...cam, x: cam.x + dx, y: cam.y + dy });

/** Between two cameras, `p` of the way (0 to 1): the zoom eases on its own scale, and the world
 * point at the stage's centre moves in a straight line. */
export function cameraBetween(a: Camera, b: Camera, p: number, stage: Size): Camera {
  const c = { x: stage.w / 2, y: stage.h / 2 };
  const wa = { x: (c.x - a.x) / a.zoom, y: (c.y - a.y) / a.zoom };
  const wb = { x: (c.x - b.x) / b.zoom, y: (c.y - b.y) / b.zoom };
  const zoom = a.zoom * Math.pow(b.zoom / a.zoom, p);
  const w = { x: wa.x + (wb.x - wa.x) * p, y: wa.y + (wb.y - wa.y) * p };
  return { x: c.x - w.x * zoom, y: c.y - w.y * zoom, zoom };
}

// ---- The paper ----

/** Where the paper's one layer sits so its grain moves with the pan and keeps its size: one tile
 * up and left of the stage, then `pan` modulo the tile (never scaled with the zoom). */
export function paperShift(pan: Point, tile: number): Point {
  const m = (v: number) => (((v % tile) + tile) % tile) - tile;
  return { x: m(pan.x), y: m(pan.y) };
}

// ---- Narrow or wide ----

/** Below this width (the Wall's own, measured), the short dock with the zoom in it, and the
 * Boards | Inbox chips leave the bar. */
export const NARROW_AT = 760;
/** Back to wide only this much past it (a width dragged about the line never flickers). */
export const HYSTERESIS = 16;

export function isNarrow(width: number, was: boolean): boolean {
  if (width <= 0) return was;
  return was ? width < NARROW_AT + HYSTERESIS : width < NARROW_AT;
}

// ---- Between the columns and the Wall ----

/** What the board tells of where its notes are (Board.svelte's hands, `spots()`): its element's
 * top-left on the page (client px), the note size (its CSS zoom), each note's box in the board's
 * own units (arrange.ts `pos`, before the zoom), and where a note is now, when it is gliding or
 * was seen elsewhere (the board's units). */
export interface BoardSpots {
  origin: Point;
  z: number;
  pos: ReadonlyMap<number, Box>;
  at(id: number): Point | null;
  /** How far the board still is from its place as it slides in (client px; left out: it is there):
   * the origin, read where it is seen, counts it. */
  slide?: Point;
}

/** A stage's top-left on the page (client px) and its size. */
export interface StageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A note's box in the columns, on screen, in stage px (its height in the board's units × the
 * note size): the board's origin plus its spot × the note size, less the stage's corner (as
 * Board's own `point()` reads the page; never `pos × size − scroll`). `rest`: where it will be
 * (the notes going back to it), not where a glide of the board's has it now. */
export function columnBox(sp: BoardSpots, id: number, stage: Pick<StageRect, "left" | "top">, rest = false): Box | null {
  const p = sp.pos.get(id);
  if (!p) return null;
  const at = (rest ? null : sp.at(id)) ?? p;
  const o = rest ? restOrigin(sp) : sp.origin;
  return { x: o.x + at.x * sp.z - stage.left, y: o.y + at.y * sp.z - stage.top, w: p.w * sp.z, h: p.h * sp.z };
}

/** The board's origin once it is in its place (`slide`). */
const restOrigin = (sp: Pick<BoardSpots, "origin" | "slide">): Point => ({ x: sp.origin.x - (sp.slide?.x ?? 0), y: sp.origin.y - (sp.slide?.y ?? 0) });

/** How far up the notes come as an open Inbox folds above them (client px): the height its lines
 * take (`lines`), less what was scrolled away of them when they scroll with the notes (not
 * `pinned`: folded, the strip is at the top that stays, the first notes whole under it); nothing
 * when the notes' own top is scrolled out of sight (`seen` false): so is the Inbox, then. */
export const foldedAway = (o: { lines: number; pinned: boolean; scroll: number; seen: boolean }): number => (o.pinned ? o.lines : o.seen ? o.lines - o.scroll : 0);

/** The camera that shows the world as the columns show the board: its origin on the board's, at
 * the note size (the first opening: wall spots are column spots, so nothing moves). An Inbox open
 * there folds on the way: the notes are `lost` px up, where the columns have them without its lines
 * (`foldedAway`; kept where they were, a long one left nothing of them in view, then or at any
 * later turn: 1.5.3 audit B-H1). */
export const columnsCamera = (sp: Pick<BoardSpots, "origin" | "z" | "slide">, stage: Pick<StageRect, "left" | "top">, lost = 0): Camera => {
  const o = restOrigin(sp);
  return { x: o.x - stage.left, y: o.y - lost - stage.top, zoom: clampZoom(sp.z) };
};

/** A thing's box on screen (stage px) at a camera (its height `h` world px). */
export function screenBox(cam: Camera, spot: Pick<WallSpot, "x" | "y" | "w">, h: number): Box {
  const p = toStage(cam, spot);
  return { x: p.x, y: p.y, w: spot.w * cam.zoom, h: h * cam.zoom };
}

/** Where a card on the Wall starts (or ends) a glide, as its own transform in the world: at
 * `col` on screen (stage px), its width there (`col.w`) for its width on the wall. */
export function glideTransform(col: Box, spot: Pick<WallSpot, "w">, cam: Camera): { x: number; y: number; s: number } {
  return { x: (col.x - cam.x) / cam.zoom, y: (col.y - cam.y) / cam.zoom, s: col.w / Math.max(1, spot.w * cam.zoom) };
}

/** A card going back to the columns is, from the first frame, the note it is there: its width
 * there (`w`, the board's units), so its lines break as they will and it lands at its own height,
 * never a narrow card blown up over the ones under it. `s`: its scale as the glide starts, as wide
 * on screen as the card was on the Wall. Null: the same size on both sides (`h`: its height on the
 * Wall), nothing to change. */
export function landsAs(sp: Pick<BoardSpots, "pos">, id: number, spot: Pick<WallSpot, "w">, h: number): { w: number; s: number } | null {
  const p = sp.pos.get(id);
  if (!p || p.w <= 0 || (Math.abs(p.w - spot.w) <= 0.5 && Math.abs(p.h - h) <= 1)) return null;
  return { w: p.w, s: spot.w / p.w };
}

/** How the notes go between the columns and the Wall: those seen at either end glide (at most
 * `max`, in reading order of the end they're seen at, each a little after the one before:
 * `stagger` ms, never more than `steps` of it); the rest seen only at one end fade there; those
 * seen at neither just appear. */
export interface GlidePlan {
  glide: { id: number; delay: number }[];
  fade: number[];
}
export const GLIDE_MAX = 60;
export const GLIDE_STAGGER = 20;
export const GLIDE_STEPS = 8;
export const GLIDE_MS = 420;
/** Loose things (and, from W3a, threads) fade in after the notes are there. */
export const LOOSE_MS = 160;

export function glidePlan(notes: readonly { id: number; from: Box | null; to: Box | null }[], stage: Size, max = GLIDE_MAX): GlidePlan {
  const view: Box = { x: 0, y: 0, w: stage.w, h: stage.h };
  const seen = (b: Box | null) => !!b && meets(b, view);
  const both = notes.filter((n) => n.from && n.to && (seen(n.from) || seen(n.to)));
  // (Reading order, row by row: where each is first seen.)
  const key = (n: (typeof both)[number]) => (seen(n.from) ? n.from! : n.to!);
  both.sort((a, b) => Math.floor(key(a).y / 40) - Math.floor(key(b).y / 40) || key(a).x - key(b).x || a.id - b.id);
  const glide = both.slice(0, max).map((n, i) => ({ id: n.id, delay: Math.min(i, GLIDE_STEPS) * GLIDE_STAGGER }));
  const gliding = new Set(glide.map((g) => g.id));
  const fade = notes.filter((n) => !gliding.has(n.id) && (seen(n.from) || seen(n.to))).map((n) => n.id);
  return { glide, fade };
}

/** Where the board's notes start in its columns (its padding, at 100 %): a Wall shown with no
 * camera saved puts what is on it there, as the columns would. */
export const HOME_AT: Point = { x: 24, y: 18 };

/** The camera of a Wall shown with none saved (opened on its Wall side, never moved): what is on
 * it from its top-left corner, at the note size. */
export function homeCamera(boxes: readonly Pick<Box, "x" | "y">[], zoom: number): Camera {
  const z = clampZoom(zoom);
  if (!boxes.length) return { x: HOME_AT.x, y: HOME_AT.y, zoom: z };
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x: HOME_AT.x - x * z, y: HOME_AT.y - y * z, zoom: z };
}

/** The zoom a docked Wall eases to after its first opening (the card's width reads well there). */
export const DOCKED_ZOOM = 0.7;

// ---- Where the notes sit ----

/** The spots worked out anew, each one that hasn't moved the very object it was before: a card
 * whose spot is unchanged is never looked at again (a zone dropped with 40 notes in it moved
 * those, and every card drawn was gone through for its spot: W4). The same map back when
 * nothing changed at all. */
export function sameSpots(prev: ReadonlyMap<number, WallSpot>, next: Map<number, WallSpot>): ReadonlyMap<number, WallSpot> {
  let same = prev.size === next.size;
  for (const [id, s] of next) {
    const p = prev.get(id);
    if (p && p.x === s.x && p.y === s.y && p.w === s.w && p.h === s.h && p.rotation === s.rotation) next.set(id, p);
    else same = false;
  }
  return same ? prev : next;
}

/** Each of a board's notes on its Wall: its row's spot, else (no row yet) the spot worked out for
 * it before (`kept`: the wall store's, once a session, so it never jumps), else one worked out now
 * and kept: where it arrives (`arrive`: a note made while its Wall shows lands in the view's
 * middle), its spot in the columns when the Wall has no note rows at all (its first opening:
 * `seed`, wallGeo `seedSpots`), else the first free spots right of the rest, in the board's
 * order. `wall.open` and the next write on that Wall write those (`pendingCreates`), so the rows,
 * once written, change nothing on screen. Rows of notes that aren't the board's (visitors) keep
 * their spot too. `keep` false (a Wall rehearsed off the page, or made ready out of sight): the
 * spots are worked out the same way and `kept` is only read, never written, so a Wall drawn
 * unseen never decides where its notes go (W1b fix round, audit H1: the rehearsal kept the main
 * board's notes in one long row, and its first opening no longer started from the columns). */
export function noteSpots(rows: readonly WallItem[], home: readonly number[], seed: ReadonlyMap<number, WallSpot> | null, kept: Map<number, WallSpot> = new Map(), arrive?: Arrive, keep = true): Map<number, WallSpot> {
  const out = new Map<number, WallSpot>();
  for (const r of rows) if (r.kind === "note" && r.note_id != null) out.set(r.note_id, { x: r.x, y: r.y, w: r.w, h: r.h, rotation: r.rotation });
  if (!keep) kept = new Map(kept);
  // (A note with its row now: the row's spot is its own.)
  for (const id of [...kept.keys()]) if (out.has(id)) kept.delete(id);
  const missing = home.filter((id) => !out.has(id));
  if (!missing.length) return out;
  const todo: number[] = [];
  /** The spots given to notes arriving in this pass: each next one finds its room beside them
   * (W1c fix round, audit H1: a board deleted while the main board's Wall shows brings all its
   * notes at once, and they all took the one free spot in the view's middle). */
  const taken: WallSpot[] = [];
  /** Those with nothing kept yet (those that may be arriving: `arrive` tells which do). */
  const waiting = missing.filter((id) => !kept.has(id));
  for (const id of missing) {
    let k = kept.get(id) ?? null;
    if (!k) {
      k = arrive?.(id, taken, waiting) ?? null;
      if (k) taken.push(k);
    }
    if (!k) todo.push(id);
    else {
      kept.set(id, k);
      out.set(id, { ...k });
    }
  }
  if (!todo.length) return out;
  const first = !rows.some((r) => r.kind === "note");
  const given = first && seed ? seed : null;
  const free = freeSpots(
    [...rows.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h })), ...kept.values()],
    todo.filter((id) => !given?.has(id)).length,
  );
  for (const id of todo) {
    const g = given?.get(id);
    const s = g ? { ...g } : { ...free.shift()!, w: NOTE_W, h: 0, rotation: 0 };
    kept.set(id, s);
    out.set(id, { ...s });
  }
  return out;
}

/** Where a note with no spot yet arrives on a Wall (`noteSpots`): `taken`, the spots given so far
 * in this pass; `waiting`, every note with nothing kept yet. null: it doesn't arrive (it gets the
 * first free spot right of the rest). */
export type Arrive = (id: number, taken: readonly WallSpot[], waiting: readonly number[]) => WallSpot | null;

/** WallView's arrivals, while it is the Wall showing: a note it hasn't seen there (`known`; null:
 * it isn't showing) lands about the view's middle (`arrivalSpot`), in a row with the others
 * arriving in the same pass, counted among those waiting it hasn't seen either: one it saw there
 * before (moved away and back, its kept spot let go) never shifts the row (W1c extra round, audit
 * L5). */
export function arrival(known: ReadonlySet<number> | null, middle: () => Point, drawn: () => readonly Box[], h: number): Arrive {
  return (id, taken, waiting) => {
    if (!known || known.has(id)) return null;
    return arrivalSpot(middle(), drawn(), taken, h, waiting.filter((x) => !known.has(x)).length);
  };
}

/** What the Wall showing does as its notes change (`list`, its board's own): those it hadn't
 * seen are seen now (added to `known`); of them, those with no row yet (`hasRow`) are `fresh`. One
 * alone glows (`glow`; not again if it glows already: `glowing`), staying where it is (`stay`)
 * when it is in view (`inView`); several glow the first, and the view takes them all in (`fit`,
 * their boxes `h` tall) when they aren't (W1c fix round, audit H1; extra round, L6). */
export function arrivals(known: Set<number>, list: readonly number[], hasRow: (id: number) => boolean, spotOf: (id: number) => WallSpot | undefined, inView: (b: Box) => boolean, h: number, glowing: number | null): { fresh: number[]; glow: { id: number; stay: boolean } | null; fit: Box[] | null } {
  const came = list.filter((id) => !known.has(id));
  for (const id of came) known.add(id);
  const fresh = came.filter((id) => !hasRow(id));
  if (fresh.length > 1) {
    const boxes = fresh.map(spotOf).filter((p): p is WallSpot => !!p).map((p) => ({ x: p.x, y: p.y, w: p.w, h }));
    return { fresh, glow: { id: fresh[0], stay: true }, fit: boxes.every(inView) ? null : boxes };
  }
  const id = fresh[0];
  if (id == null || glowing === id) return { fresh, glow: null, fit: null };
  const p = spotOf(id);
  return { fresh, glow: { id, stay: !!p && inView({ x: p.x, y: p.y, w: p.w, h }) }, fit: null };
}

/** Where a note that arrives while its Wall shows lands: in free room nearest the view's middle
 * (`middle`, world px), clear of what is drawn (`drawn`). Several arriving at once (`coming`: a
 * board deleted while its space's main board's Wall shows) come in a row about the middle, as
 * their board's columns had them: each next one right of the last (`taken`, the spots given so
 * far in this pass), each taken as a whole column (`column` world px tall: a long note never runs
 * into the one under it), and beyond any room left near, right of everything (W1c fix round,
 * audit H1: they all took the one same spot). */
export function arrivalSpot(middle: Point, drawn: readonly Box[], taken: readonly WallSpot[] = [], h = 140, coming = 1, column = 1600): WallSpot {
  const boxes = [...drawn, ...taken.map((s) => ({ x: s.x, y: s.y, w: s.w, h: Math.max(s.h, column) }))];
  const last = taken[taken.length - 1];
  const row = Math.max(1, coming) * (NOTE_W + SPOT_GAP) - SPOT_GAP;
  const want = last ? { x: last.x + last.w + SPOT_GAP, y: last.y, w: NOTE_W, h } : { x: middle.x - row / 2, y: middle.y - h / 2, w: NOTE_W, h };
  let p = freeNear(want, boxes);
  const g = ROOM_GAP;
  if (boxes.some((b) => meets({ x: p.x - g, y: p.y - g, w: NOTE_W + 2 * g, h: h + 2 * g }, { x: b.x + 0.5, y: b.y + 0.5, w: Math.max(0, b.w - 1), h: Math.max(0, b.h - 1) }))) [p] = freeSpots(boxes, 1);
  return { x: Math.round(p.x), y: Math.round(p.y), w: NOTE_W, h: 0, rotation: 0 };
}

/** How far the view moves to bring a note's box (stage px) into it: its middle to the view's
 * middle, over the dock (`bottom`, the room it takes); one taller than the view has its head 24 px
 * under the top instead, never its middle with its head out of sight (W1c fix round, audit L6). */
export function revealShift(box: Box, stage: Size, bottom: number, margin = 24): Point {
  const room = stage.h - bottom;
  const y = box.h + 2 * margin <= room ? room / 2 : margin + box.h / 2;
  return { x: stage.w / 2 - (box.x + box.w / 2), y: y - (box.y + box.h / 2) };
}

// ---- Another place: on which side it shows (App.svelte's place change) ----

/** What the page is doing as the place changes: `on`, the Wall shown (wallUi.on); `view`, the
 * Wall on screen (as `on`, and still while its notes glide back to the columns). */
export interface PlaceChangeFrom {
  /** The new place's Wall (`wallKeyOf`; null: All, a folder). */
  key: string | null;
  /** The place's Wall before (undefined: nothing shown yet, Dobo starting). */
  was: string | null | undefined;
  /** The side the new place opens on (`wall.opensOn`). */
  opensOn: (key: string) => "wall" | "columns";
  calendar: boolean;
  tour: boolean;
  on: string | null;
  view: string | null;
}

/** How the page turns to a new place:
 * - `same`: nothing changed;
 * - `wall`: it opens on its Wall; the board goes away under it `now` (from a Wall, the notes
 *   gliding back to the columns included, or Dobo starting), or once the old place has slid out
 *   (`after-slide`: from a board's columns);
 * - `columns`: it opens on its columns.
 * `fromWall`: a Wall was on screen (shown, or its notes gliding back): it goes, and on the
 * columns the board comes back from under it.
 * `slide`: the Wall slides as a place does (never as Dobo starts). Under the Calendar or in the
 * tour, always the columns. */
export type PlaceChange = { to: "same" } | { to: "wall"; key: string; slide: boolean; away: "now" | "after-slide"; fromWall: boolean } | { to: "columns"; slide: boolean; fromWall: boolean };

export function placeChange(p: PlaceChangeFrom): PlaceChange {
  if (p.key === p.was) return { to: "same" };
  const first = p.was === undefined;
  const slide = !first;
  const fromWall = !!p.on || !!p.view;
  const side = p.key && !p.calendar && !p.tour ? p.opensOn(p.key) : "columns";
  if (side === "wall" && p.key) return { to: "wall", key: p.key, slide, away: fromWall || first ? "now" : "after-slide", fromWall };
  return { to: "columns", slide, fromWall };
}

// ---- The switch beside a board's name ----

/** The switch's three widths (px): both sides with their words (0), the side not showing as its
 * icon alone (1), both as icons (2: the side showing keeps its ink). */
export type SwitchLevel = 0 | 1 | 2;

/** What a bar with Back, a name (or a path) and the switch lays out. */
export interface BarRoom {
  /** The bar's own width. */
  bar: number;
  /** Back's width. */
  back: number;
  /** The gaps between Back, the path and the switch, together. */
  gaps: number;
  /** The path's backing: its padding and edge, both sides. */
  inset: number;
  /** Each part of the path, whole (the last one: where you are). One part: a name alone. */
  parts: readonly number[];
  /** A separator with its gaps, and "…". */
  sep: number;
  dots: number;
  /** The switch at each level (0, 1, 2). */
  switches: readonly [number, number, number];
}

/** How a bar fits its name beside the switch, the name never cut while anything else can give:
 * first the path folds its middle into "…" (BarRoom's caller, `foldedCrumbs`) with the switch's
 * words; then the side not showing is its icon alone; then the path is the name alone; then
 * both sides are icons. (`alone`: the path is its last part alone.) The name is cut only when
 * even that can't hold it. */
export function barFit(r: BarRoom): { level: SwitchLevel; alone: boolean } {
  const n = r.parts.length;
  if (!n) return { level: 0, alone: false };
  const name = r.parts[n - 1];
  const room = (l: SwitchLevel) => r.bar - r.back - r.gaps - r.inset - r.switches[l];
  // (The least the whole path can be: its first part, "…" and where you are.)
  const least = n < 2 ? name : r.parts[0] + name + r.sep * (n > 2 ? 2 : 1) + (n > 2 ? r.dots : 0);
  if (least <= room(0)) return { level: 0, alone: false };
  if (least <= room(1)) return { level: 1, alone: false };
  if (n < 2) return { level: 2, alone: false };
  if (name <= room(1)) return { level: 1, alone: true };
  return { level: 2, alone: true };
}

// ---- The main board's switch in the Inbox's head ----

/** The main board's way to its Wall, in its Inbox's head: on the main board's columns only (not
 * in All, which has none, nor on a board, whose path bar has the switch, nor on its Wall, whose
 * bar has it, nor over the Calendar, which stands in the board's place). */
export const stripSwitch = (s: { view: Space | "all"; open: boolean; wall: boolean; calendar: boolean }): boolean => !s.open && s.view !== "all" && !s.wall && !s.calendar;

// ---- Look back over a Wall ----

/** The gap between Look back's bottom edge and the Wall's top. */
export const UNDER_LOOK = 8;

/** Where the Wall starts in its box (px from the box's top) while Look back is open above it:
 * right under Look back's bottom edge as it is now on screen (it scrolls with the notes' scroll,
 * so this is read again as it does); 0 when Look back is above the box, scrolled away. */
export const wallTopUnder = (lookBottom: number, boxTop: number): number => Math.max(0, Math.round(lookBottom - boxTop + UNDER_LOOK));

// ---- The board away under its Wall ----

/** How the board was laid out when it went away under its Wall: its width, the note size, how
 * many notes it had. */
export interface AwayShape {
  width: number;
  zoom: number;
  notes: number;
}

/** The board laid out under its Wall no longer matches the page: another width (the window, the
 * tree's room), another note size (Settings, the Calendar's A A A), notes made or gone meanwhile.
 * It is laid out again, out of sight, before the way back reads where its notes go. */
export const awayStale = (was: AwayShape, now: AwayShape): boolean => Math.abs(now.width - was.width) > 0.5 || now.zoom !== was.zoom || now.notes !== was.notes;

// ---- What the Wall draws, near the view ----

/** At most this many cards are made in a frame while what is in view fills in (nearest the
 * middle first): a card is 10 to 20 ms at a slow CPU. The ring round the view comes after, one a
 * frame. */
export const VIEW_BATCH = 3;
export const NEAR_BATCH = 1;

/** What the Wall draws now and what it makes next, a few a frame:
 * - kept: what is drawn and still within `keep`;
 * - now: the gliding cards (`extra`: needed whole at once, the glide starts from them);
 * - then, a few a frame (`pending`, in order): what is in view, nearest the middle first, then
 *   the ring round it (`want`), nearest first.
 * (Fit on a big Wall puts hundreds of cards in view: made in one frame, that frame took 1.5 s
 * at a slow CPU.) */
export function cullPlan<K>(c: { shown: ReadonlySet<K>; inView: ReadonlySet<K>; want: ReadonlySet<K>; keep: ReadonlySet<K>; extra: ReadonlySet<K>; far: (k: K) => number }): { next: Set<K>; pending: K[]; inView: number } {
  const next = new Set<K>();
  for (const k of c.shown) if (c.keep.has(k) || c.extra.has(k)) next.add(k);
  for (const k of c.extra) next.add(k);
  const byFar = (a: K, b: K) => c.far(a) - c.far(b);
  const view = [...c.inView].filter((k) => !next.has(k)).sort(byFar);
  const ring = [...c.want].filter((k) => !next.has(k) && !c.inView.has(k)).sort(byFar);
  return { next, pending: [...view, ...ring], inView: view.length };
}

/** Everything on a Wall in view (Fit), clear of what sits at the stage's bottom (the dock, and the
 * corner's controls when narrow): `bottom` px of it taken from the stage's height, beyond the
 * usual margin. */
export function fitAbove(boxes: readonly Box[], stage: Size, bottom: number): Camera {
  const extra = Math.max(0, bottom - FIT_MARGIN);
  return fit(boxes, { w: stage.w, h: Math.max(1, stage.h - extra) });
}

/** The board's opacity while it waits, see-through, under its Wall for the notes gliding back:
 * not quite 0, so its notes are drawn meanwhile (the frame they land in only shows them). */
export const SEE_THROUGH = "0.001";

/** Runs `glide` with `board` held see-through (when `hold`), and lets it go on every way out of
 * it: done, stopped early (another turn of the board, another place), or failed. Only its own
 * hold: an opacity something else set meanwhile (the Calendar's swap) is left as it is. */
export async function heldSeeThrough<T>(board: { style: { opacity: string } } | null | undefined, hold: boolean, glide: () => Promise<T>): Promise<T> {
  if (board && hold) board.style.opacity = SEE_THROUGH;
  try {
    return await glide();
  } finally {
    letShow(board);
  }
}

/** The board shows again if it was held see-through. */
export function letShow(board: { style: { opacity: string } } | null | undefined): void {
  if (board && board.style.opacity === SEE_THROUGH) board.style.opacity = "";
}

/** How long a thread asked to be lit (a note's foot in the columns clicked: W3b) may wait for its
 * Wall to show: past that (the glide cut, Back at once), never. */
export const LIGHT_WAIT_MS = 4000;
/** How long a thread is lit. */
export const LIT_MS = 1600;

/** What the Wall does for a thread asked to be lit, once it shows (`box`: the thread's, world px;
 * `bottom`: the stage's bottom the dock takes, `bottomTaken`; `asked`: when it was asked): too
 * late, nothing ("drop"); else it is lit, and the view stays where it is when the thread is in
 * view (24 px clear of the edges and above the dock), else the thread is centred at the zoom it
 * has when it fits there ("pan", the camera to ease to), else the view fits it above the dock
 * ("fit"). */
export function lightPlan(cam: Camera, box: Box, stage: Size, bottom: number, asked: number, now: number): { do: "drop" } | { do: "stay" } | { do: "pan"; cam: Camera } | { do: "fit"; cam: Camera } {
  if (now - asked > LIGHT_WAIT_MS) return { do: "drop" };
  const low = Math.max(24, bottom);
  const sb = screenBox(cam, box, box.h);
  if (sb.x >= 24 && sb.y >= 24 && sb.x + sb.w <= stage.w - 24 && sb.y + sb.h <= stage.h - low) return { do: "stay" };
  const fits = box.w * cam.zoom <= stage.w - 48 && box.h * cam.zoom <= stage.h - 24 - low;
  if (fits) return { do: "pan", cam: panBy(cam, stage.w / 2 - (cam.x + (box.x + box.w / 2) * cam.zoom), (stage.h - low + 24) / 2 - (cam.y + (box.y + box.h / 2) * cam.zoom)) };
  return { do: "fit", cam: fitAbove([box], stage, bottom) };
}
