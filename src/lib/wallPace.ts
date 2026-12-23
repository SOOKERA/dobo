// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's pace (W4b, ideas taken from a study of AFFiNE's whiteboard; no code of theirs): the
// work a gesture leaves behind is spread over frames, so no single frame takes it all.
// - `CardForm`, `formAt`, `atSettle`, `toTurn`: each card's form is its own, its far title's size
//   with it, so a settle turns or resizes the cards a few a frame, nearest the view's middle first
//   (WallView's pump, within its frame budget), never all of them in the frame the settle is drawn
//   in; every settle looks at every card drawn, whatever it decided (fix round, audit M3).
// - `Stride`: a drag's extras (its snap guides drawn, its threads following) skip a frame after one
//   that ran heavy, never two running, and catch up the frame after; the things carried and the
//   pan at an edge follow the pointer at every frame. Heavy is read by the drag's own clock,
//   ticking every frame drawn, never by the gaps between the pointer's moves (fix round, audit M2).
// - `picsStep`: the pictures out of view wait while a gesture goes on or cards are made or turn;
//   those come into view are still made a few a frame.
// (A drop's write waiting a frame was tried and taken out: the freeze only came a frame later, and
// an Undo or an arrow pressed in that frame went ahead of it. Fix round, audit M1.)
// Pure of the page: the times are the frames' own (requestAnimationFrame's).
import { farForm, farLines, farTitle } from "./wallPick";

/** A frame that ran at least this long since the one before (ms) may have run heavy: it missed
 * one at 60 Hz. */
export const HEAVY_MS = 30;
/** A gap this long is a pause (nothing asked a frame: the pointer resting), not a heavy frame. */
export const PAUSE_MS = 250;
/** A frame 60 Hz draws (ms). */
const VSYNC = 1000 / 60;
/** The gaps the usual frame is read from. */
const USUAL_OF = 8;

/** Frame after frame, whether the one before ran heavy: longer than `HEAVY_MS` and half as long
 * again as the quickest of the last few (so a page whose every frame is slow, a big Wall on a slow
 * PC, is read by its own pace: only what comes on top of it is heavy). A pause is never heavy. */
export class FrameClock {
  private last = 0;
  private gaps: number[] = [];
  /** The frame starting at `now` (its requestAnimationFrame time): whether the one before ran
   * heavy. */
  tick(now: number): boolean {
    const gap = this.last > 0 ? now - this.last : 0;
    this.last = now;
    if (gap <= 0 || gap >= PAUSE_MS) return false;
    const usual = this.gaps.length ? Math.min(...this.gaps) : VSYNC;
    this.gaps.push(gap);
    if (this.gaps.length > USUAL_OF) this.gaps.shift();
    return gap > Math.max(HEAVY_MS, usual * 1.5);
  }
}

/** A drag's extras, frame by frame: whether they run in each. Its clock is told of every frame
 * drawn while the drag goes on (`seen`), not only those a pointer move asks for: a hand slowing
 * down moves the pointer 50 ms apart, and those gaps are no heavy frames. */
export class Stride {
  private clock = new FrameClock();
  private at = Number.NaN;
  private heavy = false;
  private ran = true;
  /** A frame drawn, starting at `now` (its requestAnimationFrame time): whether the one before it
   * ran heavy. Once a frame, however often it is told. */
  seen(now: number): boolean {
    if (now !== this.at) {
      this.at = now;
      this.heavy = this.clock.tick(now);
    }
    return this.heavy;
  }
  /** The drag's frame starting at `now`: its extras run unless the frame before ran heavy and they
   * ran in it (so they lag the pointer one frame at most). `force`: they run (the gesture's last). */
  extras(now: number, force = false): boolean {
    const heavy = this.seen(now);
    this.ran = force || !(heavy && this.ran);
    return this.ran;
  }
  /** Skipped in the drag's last frame: one more is owed, even if the pointer moves no more (it
   * runs them: never two skipped running). */
  get owed(): boolean {
    return !this.ran;
  }
}

/** The form a card is drawn in: far or near, and far, its title's size and lines (wallPick
 * `farTitle`, `farLines`) for the zoom it was decided at. Each card has its own, so a settle
 * changes them a few a frame, nearest the view's middle first, never all in the frame it is drawn
 * in (a title's size changed on 140 far cards at once was a 40 ms layout at a slow CPU). */
export interface CardForm {
  far: boolean;
  px: number;
  rows: 0 | 1 | 2;
}
/** The same form (near, a near form's title is never drawn: whatever its size). */
export const sameForm = (a: CardForm | undefined, b: CardForm): boolean => !!a && a.far === b.far && (!a.far || (a.px === b.px && a.rows === b.rows));
/** The cards drawn whose form is to change to `to` (one with none yet too), nearest the middle
 * first (`far`: how far each is from it). */
export function toTurn<K>(shown: Iterable<K>, formOf: (k: K) => CardForm | undefined, to: CardForm, far: (k: K) => number): K[] {
  return [...shown].filter((k) => !sameForm(formOf(k), to)).sort((a, b) => far(a) - far(b));
}

/** The form the zoom asks for (`wasFar`: the form decided before; wallPick `farForm` keeps
 * room either side), its far title's size and lines for that zoom. A card made while a gesture
 * goes on is made in it, at its size (fix round, audit M3: never the size of the last settle, a
 * 19 px title at 33 %). */
export function formAt(zoom: number, wasFar: boolean): CardForm {
  return { far: farForm(zoom, wasFar), px: farTitle(zoom), rows: farLines(zoom) };
}

/** A gesture settled at `zoom`: the form decided, and the cards drawn to turn to it, nearest the
 * middle first. Every settle looks at every card drawn, whether or not the form changed: cards
 * made far during a zoom out that came back to 50 % before any settle turn back (fix round, audit
 * M3); far again at another size, their titles change too. */
export function atSettle<K>(shown: Iterable<K>, formOf: (k: K) => CardForm | undefined, zoom: number, wasFar: boolean, far: (k: K) => number): { to: CardForm; turn: K[] } {
  const to = formAt(zoom, wasFar);
  return { to, turn: toTurn(shown, formOf, to, far) };
}

/** The pictures to make in a frame (`queue`: those wanted and not made, nearest first), and
 * whether to look again the next frame. Held (`moving`: a gesture goes on; `busy`: cards are made
 * or turn), only those in view now, a few a frame (never a hole), and looked at again each frame
 * only while the gesture goes on (the rest once it rests and the cards are made: the Wall asks
 * again then). Else the next few, nearest first. */
export function picsStep<K>(queue: readonly K[], hold: { moving: boolean; busy: boolean }, inView: (k: K) => boolean, batch: number): { make: K[]; again: boolean } {
  const held = hold.moving || hold.busy;
  const make = (held ? queue.filter(inView) : queue).slice(0, batch);
  return { make, again: queue.length > make.length && (!held || hold.moving) };
}

// ---- A write that changes no place (W7 fix round, the speed audit's item 2) ----
// A write answered (`take()`) makes the store's lists again, so every list the Wall works out from
// them is new, and each thing drawn asked whether its stack, its zone's count or its threads
// changed: about 60 ms of a write's frame on a big Wall at a slow CPU, for a picture made grey.
// What only a place, a size, a turn or a stack reads is kept as it was while those are the same:
// the very same list or map, so nothing after it runs again (Svelte stops at `===`).

/** Two lists of the very same things, in the same order. */
export function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** `now`, or `was` itself when it holds the very same things. */
export const keptList = <T>(was: T[], now: T[]): T[] => (sameList(was, now) ? was : now);

/** Where rows are and how they stack (their places, sizes, turns and stack order), as one string:
 * equal for a write that changes only a look (grey, see-through, a flip without a turn, words'
 * colour…). */
export function placesKey(rows: readonly { id: string; x: number; y: number; w: number; h: number; rotation?: number; z: number }[]): string {
  let s = "";
  for (const r of rows) s += `${r.id},${r.x},${r.y},${r.w},${r.h},${r.rotation ?? 0},${r.z};`;
  return s;
}

/** Items worked out again (`now`) with those that are the same as before kept (`was`, matched by
 * `key`, the same by `same`): the very same objects, and `was` itself when nothing changed. A
 * picture's entry whose row and distances are unchanged stays the object its WallPicture has. */
export function keptItems<T>(was: readonly T[], now: T[], key: (x: T) => string, same: (a: T, b: T) => boolean): T[] {
  const old = new Map(was.map((x) => [key(x), x]));
  let all = was.length === now.length;
  for (let i = 0; i < now.length; i++) {
    const o = old.get(key(now[i]));
    if (o && same(o, now[i])) now[i] = o;
    if (now[i] !== was[i]) all = false;
  }
  return all ? (was as T[]) : now;
}
