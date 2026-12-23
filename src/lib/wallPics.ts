// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's pictures (W2b), pure: how new ones are laid out (pasted, dropped, picked), which
// file a picture shows (a ladder size, picked once a gesture settles; the original only where it
// is itself the rung and still; a moving one still until hovered or selected), how far from the
// view it is (near: its own size; a screen away: the smallest; two: not drawn), a corner pulled
// (its shape kept, Shift: free), the switch's count, and what a drop on the Wall takes.
import type { Box } from "./arrange";
import { ANIMATED_MAX_BYTES, MAX_PIXELS, RUNGS, pickRung, readingOrder, viewBox, meets, type Camera, type Point, type RungPick, type Size } from "./wallGeo";
import type { WallItem } from "./types";
import type { RungAnswer } from "./thumbs.svelte";

/** A picture file the Wall takes (as the notes do: store `IMAGE_EXT`). */
export const PICTURE_FILE = /\.(png|jpe?g|gif|webp|bmp)$/i;

/** A file that may move (a GIF, an animated WebP, an APNG): asked about (`wallMoving`) before it is
 * ever shown as itself, and held still until the answer comes. */
export function maybeMoving(path: string | null | undefined): boolean {
  if (!path) return false;
  if (path.startsWith("data:")) return /^data:image\/(gif|webp|png|apng)[;,]/i.test(path);
  return /\.(gif|webp|png|apng)$/i.test(path);
}

/** The long side a new picture opens at on the wall, at most (world px; wall.rs, as Rust sets it). */
export const NEW_LONG = 480;

/** A picture's box at its natural size, its long side `NEW_LONG` at most (unknown: 4 × 3, as Rust's
 * tile). */
export function naturalBox(px: Size | null, cap = NEW_LONG): Size {
  const w = px && px.w > 0 ? px.w : 4;
  const h = px && px.h > 0 ? px.h : 3;
  const k = Math.min(1, cap / Math.max(w, h)) || 1;
  return px && px.w > 0 && px.h > 0 ? { w: w * k, h: h * k } : { w: cap, h: (cap * 3) / 4 };
}

/** The room between pictures laid in a row (world px). */
export const ROW_GAP = 24;

/** Where each of several pictures goes (their centres), laid left to right in a row centred on
 * `at`, their tops lined up (the row's middle at `at.y`), `gap` apart. One: centred on `at`. */
export function rowCentres(sizes: readonly Size[], at: Point, gap = ROW_GAP): Point[] {
  if (!sizes.length) return [];
  const total = sizes.reduce((s, b) => s + b.w, 0) + gap * (sizes.length - 1);
  const tall = Math.max(...sizes.map((b) => b.h));
  const top = at.y - tall / 2;
  let x = at.x - total / 2;
  return sizes.map((b) => {
    const c = { x: x + b.w / 2, y: top + b.h / 2 };
    x += b.w + gap;
    return c;
  });
}

/** A picture's corners (it has no side handles: its shape is kept). */
export type Corner = "tl" | "tr" | "bl" | "br";
/** The smallest a picture is made by its corners (its short side, world px). */
export const PIC_MIN = 24;

/** A picture's box with a corner pulled by (dx, dy) world px, the opposite corner staying: its
 * shape kept (the size followed is the one the pointer pulled more), or, `free` (Shift), each side
 * as pulled. Never under `min` on its short side (free: on each side). */
export function cornerResize(box: Box, corner: Corner, dx: number, dy: number, free: boolean, min = PIC_MIN): Box {
  const sx = corner === "tr" || corner === "br" ? 1 : -1;
  const sy = corner === "bl" || corner === "br" ? 1 : -1;
  let w = box.w + sx * dx;
  let h = box.h + sy * dy;
  if (free) {
    w = Math.max(min, w);
    h = Math.max(min, h);
  } else {
    // (The side the pointer moved more, for its size, leads: growing or shrinking alike.)
    const kx = w / box.w;
    const ky = h / box.h;
    const k0 = Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky;
    const k = Math.max(k0, min / Math.max(1e-9, Math.min(box.w, box.h)));
    w = box.w * k;
    h = box.h * k;
  }
  const x = sx > 0 ? box.x : box.x + box.w - w;
  const y = sy > 0 ? box.y : box.y + box.h - h;
  return { x, y, w, h };
}

/** How far a picture is from the view: "near" (in it, or within one screen of it: its own size),
 * "far" (beyond one screen: the smallest size), null (beyond two: not drawn). */
export type Tier = "near" | "far";
export function tierOf(box: Box, cam: Camera, stage: Size): Tier | null {
  if (meets(viewBox(cam, stage, 1), box)) return "near";
  if (meets(viewBox(cam, stage, 2), box)) return "far";
  return null;
}

/** A picture's tier as the Wall draws it (W2b fix round, audit M3): drawn while it is within two
 * screens of the view now (`drawnAt`, which follows a gesture), or selected; its size picked from
 * where the view last settled (`settledAt`, set only as a gesture settles, and on a jump), never
 * mid-gesture. One come near only during a gesture (beyond two screens of where the view
 * settled) shows its smallest copy until the view settles, so a zoom out never asks Rust for big
 * copies of pictures that end up a few px wide. Null: not drawn. */
export function picTier(box: Box, drawnAt: Camera, settledAt: Camera, stage: Size, selected = false): Tier | null {
  if (!tierOf(box, drawnAt, stage) && !selected) return null;
  return tierOf(box, settledAt, stage) ?? "far";
}

/** What a picture shows (wallGeo `pickRung`): near, the size its box takes on screen at the zoom
 * last settled; far, the smallest. `moving`: undefined (not known yet, or a file that may move and
 * hasn't said), null (still), or its file's size (it moves). Not known: held still, as a moving
 * one. `live`: hovered or selected (a moving one plays then, up to 8 MB). */
export function pictureShows(row: Pick<WallItem, "path" | "px_w" | "px_h" | "w" | "h">, o: { tier: Tier; zoom: number; dpr: number; live: boolean; moving: number | null | undefined }): RungPick {
  const may = maybeMoving(row.path);
  const animated = may && o.moving !== null;
  // (Not known yet whether it moves: held still, and nothing for one with no still rung below its
  // size until it is known.)
  const info = { px_w: row.px_w, px_h: row.px_h, animated, known: !(may && o.moving === undefined) };
  if (o.tier === "far") return pickRung(info, 1, 1);
  const long = Math.max(row.w, row.h) * o.zoom;
  return pickRung(info, long, o.dpr, { live: o.live, bytes: typeof o.moving === "number" ? o.moving : null });
}

/** A rung made already that does instead of the one wanted: the smallest of those at least as big
 * and at most twice its size (a bigger one costs a decode too big for the box; then the one wanted
 * is made). None: null. */
export function madeInstead(want: number, made: readonly number[]): number | null {
  return [...made].filter((r) => r >= want && r <= want * 2).sort((a, b) => a - b)[0] ?? null;
}

/** What shows while the rung wanted is made: the biggest made below it (none: null). */
export function standIn(want: number, made: readonly number[]): number | null {
  return [...made].filter((r) => r < want).sort((a, b) => b - a)[0] ?? null;
}

/** The ladder's sizes, as `wallThumb` takes them. */
export const isRung = (n: number): boolean => (RUNGS as readonly number[]).includes(n);

/** A wall's things besides its notes, as the switch counts them ("Columns · Wall · 6"): its
 * pictures, words and zones. */
export interface WallCount {
  pictures: number;
  words: number;
  zones: number;
  total: number;
}
export function wallCount(rows: readonly Pick<WallItem, "kind">[]): WallCount {
  let pictures = 0;
  let words = 0;
  let zones = 0;
  for (const r of rows) {
    if (r.kind === "picture") pictures++;
    else if (r.kind === "words") words++;
    else if (r.kind === "zone") zones++;
  }
  return { pictures, words, zones, total: pictures + words + zones };
}

/** The most pictures the count's card shows. */
export const COUNT_THUMBS = 6;

/** The count's card: its pictures shown (the first `COUNT_THUMBS` in reading order), and what else
 * it says, each a number of a kind ("and 3 more pictures, 2 words, 1 zone"), nothing for a kind
 * there is none of. */
export function countCard(rows: readonly WallItem[], max = COUNT_THUMBS): { shown: WallItem[]; more: number; words: number; zones: number } {
  const pics = readingPictures(rows);
  const c = wallCount(rows);
  return { shown: pics.slice(0, max), more: Math.max(0, pics.length - max), words: c.words, zones: c.zones };
}

/** A wall's pictures in reading order (row by row from the top, left to right): the Viewer's
 * order, the count's. */
export function readingPictures(rows: readonly WallItem[]): WallItem[] {
  const pics = rows.filter((r) => r.kind === "picture");
  const by = new Map(pics.map((r) => [r.id, r]));
  return readingOrder(pics.map((r) => ({ id: r.id, x: r.x, y: r.y }))).map((id) => by.get(id)!);
}

/** What a drop on the Wall's paper takes: its pictures (put on the wall, laid where dropped);
 * other files, left (the Wall holds pictures), and said: none of them a picture, only pictures go
 * on a wall; some, the others were left (W2b fix round, audit L1). No file at all: a drag from a
 * browser that brought none: copy and paste. */
export function wallDrop(paths: readonly string[]): { pictures: string[]; said: "browser" | "only-pictures" | "some-left" | null } {
  const pictures = paths.filter((p) => PICTURE_FILE.test(p));
  if (pictures.length) return { pictures, said: pictures.length < paths.length ? "some-left" : null };
  return { pictures, said: paths.length ? "only-pictures" : "browser" };
}

/** What a small place shows for a wall picture (the switch's count card, the Viewer's strip:
 * W2b fix round, audit M4): its smallest rung when it has one (`rung`: its file; null: it can't
 * be made; undefined: not known yet); else the picture itself only when it is that small itself
 * (its long side at most 256), not over `MAX_PIXELS`, and still (`moving` null: known still; a
 * file that may move and hasn't said shows nothing yet); else nothing ("none": a quiet stand-in,
 * never a big original decoded in a thumb, never a broken picture). */
export type SmallCopy = { show: "rung"; file: string } | { show: "original" } | { show: "none" };
export function smallCopy(row: Pick<WallItem, "path" | "px_w" | "px_h">, rung: string | null | undefined, moving: number | null | undefined): SmallCopy {
  if (rung) return { show: "rung", file: rung };
  const w = row.px_w ?? 0;
  const h = row.px_h ?? 0;
  const small = w > 0 && h > 0 && Math.max(w, h) <= RUNGS[0] && w * h <= MAX_PIXELS;
  const still = !maybeMoving(row.path) || moving === null;
  return rung === null && small && still && !!row.path ? { show: "original" } : { show: "none" };
}

/** Where a note's picture carried out of its card is let go (NotePictures, on a Wall): on the
 * Wall's paper it comes out there (once); on a card (its own or another), the Wall's dock, a bar
 * or a menu, or after Esc, nothing happens. */
export function takeOutGoes(o: { carried: boolean; escaped: boolean; overCard: boolean; overChrome: boolean; overPaper: boolean }): boolean {
  return o.carried && !o.escaped && !o.overCard && !o.overChrome && o.overPaper;
}

/** The name a picture's plain tile says (it can't be shown): its file's own name, kept as it came
 * in (its row's `text`; W2b fix round, audit L9), "Pasted picture" for a pasted one, else none
 * (never Dobo's own copy's name). */
export function tileName(row: Pick<WallItem, "text" | "style">): { file: string } | { pasted: true } | null {
  if (row.text?.trim()) return { file: row.text.trim() };
  return row.style?.pasted === true ? { pasted: true } : null;
}

/** Where pictures pasted on a Wall go: into the note under the pointer (as on the board), else at
 * the pointer when it is over the Wall's paper, else the middle of the view. */
export function pasteGoes(o: { note: number | null; pointer: Point | null }): { to: "note"; note: number } | { to: "pointer"; at: Point } | { to: "middle" } {
  if (o.note != null) return { to: "note", note: o.note };
  if (o.pointer) return { to: "pointer", at: o.pointer };
  return { to: "middle" };
}

/** The note a picture pasted goes into (App, on the board and on a Wall): the card the pointer is
 * over, followed as it moves over the window, and none once it has gone out of the window (or onto
 * a layer outside it), so a paste with the pointer away never lands in the last card it crossed: on
 * a Wall it goes in free room in view instead (`pasteGoes`; W2b, the paste over a card's round). */
export class PasteAim {
  note: number | null = null;
  /** The pointer came over an element: `card` is the `data-drop-note` of the card round it (none:
   * not over a card). */
  over(card: string | null | undefined) {
    const n = card == null || card === "" ? NaN : Number(card);
    this.note = Number.isFinite(n) ? n : null;
  }
  /** The pointer went out of an element: `stillIn` when it went to another of the window's own (its
   * `over` then follows), false when it left the window or went onto a layer outside it. */
  out(stillIn: boolean) {
    if (!stillIn) this.note = null;
  }
  /** Where pictures pasted on a Wall go, the pointer over its paper at `pointer` (world px; null:
   * not over it). */
  goes(pointer: Point | null) {
    return pasteGoes({ note: this.note, pointer });
  }
}

/** A note's picture taken out onto the Wall: its width there (world px), its natural size with its
 * long side `NEW_LONG` at most, as a picture pasted would open (unknown: `NEW_LONG` wide). */
export function takeOutWidth(px: Size | null): number {
  return Math.round(naturalBox(px).w);
}

// ---- The Wall's pictures as WallView, WallPicture, NotePictures and the menu use them (W2b extra
// round, audit L4, L5: their rules here, so they are tested as they behave) ----

/** How long after the camera last moved the view counts as settled (ms). */
export const PIC_SETTLE = 150;

/** When the view settles (WallView; W2b fix round, audit M3): `PIC_SETTLE` after the camera last
 * moved, or at once on a jump (`at`). While it moves only the smallest copies are asked
 * (`hold(true)`, only while the Wall is live); as it settles they are let go (`hold(false)`), and
 * so they are when the Wall goes mid-gesture (`stop`), never left held. */
export class SettleClock<C> {
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(
    private hands: { hold(on: boolean): void; settle(c: C): void; now(): C },
    private ms = PIC_SETTLE,
  ) {}
  /** The camera moved (by you: `live`). */
  moved(live: boolean) {
    clearTimeout(this.timer);
    if (live) this.hands.hold(true);
    this.timer = setTimeout(() => this.at(this.hands.now()), this.ms);
  }
  /** Settled at `c` (the timer, or a jump). */
  at(c: C) {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.hands.settle(c);
    this.hands.hold(false);
  }
  /** The Wall goes: a gesture cut short lets the bigger copies go. */
  stop() {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.hands.hold(false);
  }
}

/** A picture the Wall draws: how near it is to where the view settled, how far from that view's
 * middle (its files asked for nearest first), and whether it is in view now. */
export interface PicNear {
  row: WallItem;
  tier: Tier;
  rank: number;
  view: boolean;
}
/** The pictures to draw (WallView): those within two screens of the view (`at`), and whatever is
 * selected; each with its tier (`picTier`, from where the view last settled: `settled`), its rank
 * from that settled view's middle, and whether it is in the view now. */
export function picsNear(rows: readonly WallItem[], at: Camera, settled: Camera, stage: Size, selected: { has(id: string): boolean }): PicNear[] {
  const out: PicNear[] = [];
  if (stage.w <= 0) return out;
  const view = viewBox(at, stage, 0);
  const mid = { x: (stage.w / 2 - settled.x) / settled.zoom, y: (stage.h / 2 - settled.y) / settled.zoom };
  for (const r of rows) {
    const tier = picTier(r, at, settled, stage, selected.has(r.id));
    if (tier) out.push({ row: r, tier, rank: Math.hypot(r.x + r.w / 2 - mid.x, r.y + r.h / 2 - mid.y), view: meets(view, r) });
  }
  return out;
}

/** The box a picture's size is picked from (WallPicture; audit L8): its own, but the one it had as
 * a corner pull began while it is `held`, until the new box is written. */
export class HeldBox {
  private kept: Size = { w: 0, h: 0 };
  of(box: Size, held: boolean): Size {
    if (!held || !this.kept.w) this.kept = { w: box.w, h: box.h };
    return this.kept;
  }
}

/** What carrying a note's picture out of its card is doing (NotePictures, on a Wall): nothing past
 * the press until it has moved 6 px; then a small copy is made (`lift`) and follows the pointer;
 * let go where `takeOutGoes` says, the copy is handed to the Wall (`out`), which settles it into
 * the new picture's box; anywhere else it goes (`drop`). Esc while it is carried ends it, nothing
 * taken out. `end` once, whatever ends it. */
export class PictureCarry<T> {
  private copy: T | null = null;
  private ended = false;
  constructor(
    private from: Point,
    private hands: { lift(): T; follow(copy: T, at: Point): void; drop(copy: T): void; out(copy: T, at: Point): void; end(): void },
  ) {}
  get carried(): boolean {
    return !!this.copy;
  }
  move(at: Point) {
    if (this.ended) return;
    if (!this.copy) {
      if (Math.hypot(at.x - this.from.x, at.y - this.from.y) < 6) return;
      this.copy = this.hands.lift();
    }
    this.hands.follow(this.copy, at);
  }
  /** Esc: taken (true) only while something is carried. */
  escape(): boolean {
    if (this.ended || !this.copy) return false;
    this.finish();
    return true;
  }
  /** Let go at `at`, over what `under` says (read only when something is carried). */
  up(at: Point, under: () => { overCard: boolean; overChrome: boolean; overPaper: boolean }) {
    if (this.ended) return;
    const copy = this.copy;
    const goes = !!copy && takeOutGoes({ carried: true, escaped: false, ...under() });
    if (goes) this.copy = null;
    this.finish();
    if (goes && copy) this.hands.out(copy, at);
  }
  /** Called off (the pointer lost). */
  cancel() {
    this.finish();
  }
  private finish() {
    if (this.ended) return;
    this.ended = true;
    if (this.copy) this.hands.drop(this.copy);
    this.copy = null;
    this.hands.end();
  }
}

/** What a note's picture shows in its card on a Wall when it has no thumb (NotePictures; W2b fix
 * round L12, extra round L4): never its original (up to 40 MB) in the Wall's page, and, as the
 * Wall's own pictures, never a moving one playing unless hovered (`live`; its file up to 8 MB).
 * A still one: its ladder copy of 1024, else (it is that small) itself. One that moves, or may and
 * hasn't said (held still): the biggest copy of 1024 or less that can be made, down to its smallest
 * (a still of its first frame, at its own size when it is that small: thumbs.rs `still_size`).
 * `got(long)`: the ladder's answer for that copy; one not answered yet is to be asked (`wait`). */
export type CardCopy = { show: "rung"; long: number; file: string } | { show: "original" } | { show: "wait"; ask: number };
export function noteCardShows(o: { path: string; moving: number | null | undefined; live: boolean; got: (long: number) => RungAnswer }): CardCopy {
  const moves = maybeMoving(o.path) && o.moving !== null;
  if (moves && o.live && typeof o.moving === "number" && o.moving <= ANIMATED_MAX_BYTES) return { show: "original" };
  for (const long of moves ? [1024, 512, 256] : [1024]) {
    const f = o.got(long);
    if (f === undefined) return { show: "wait", ask: long };
    if (f) return { show: "rung", long, file: f };
  }
  // (No copy can be made: a still one that small is its own; one that can't be read shows its
  // place by the picture's own failed load.)
  return { show: "original" };
}

/** A paste while something is typed in (App `onPaste`; extra round L3): when the clipboard carries
 * words, they are pasted where they are typed (the field's own paste), even beside a picture (Word
 * and Excel put a picture of what was copied beside its text): never a picture put on the wall or
 * in a note, and the typing never ends. A clipboard of pictures alone goes on as pictures. */
export function typedPaste(o: { typing: boolean; text: string }): boolean {
  return o.typing && !!o.text.trim();
}

/** The Wall button's name for screen readers (WallSwitch; audit L4): "Wall", and what is on it. */
export function wallButtonName(counted: number, say: (key: "Wall" | "{n} things on the wall", params?: { n: number }) => string): string {
  return counted ? `${say("Wall")}, ${say("{n} things on the wall", { n: counted })}` : say("Wall");
}

/** A key in a picture's menu (WallThingMenu; audit L10): on its notes page, Left or Backspace goes
 * back; on "Put in a note…", Right opens that page. Else none of its own. */
export function notesPageKey(key: string, picking: boolean): "back" | "open" | null {
  if (picking) return key === "ArrowLeft" || key === "Backspace" ? "back" : null;
  return key === "ArrowRight" ? "open" : null;
}

/** Where the picture's menu is placed (WallThingMenu; audit L10): a new point (the same spot) as
 * it moves between its two pages, so it is placed again for its new height. */
export function menuPlace<P extends object>(at: P | null, picking: boolean, motion: { y: number }): { at: P | null; motion: { y: number } } {
  return { at: at && picking ? { ...at } : at, motion };
}
