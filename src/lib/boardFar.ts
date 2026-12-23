// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The notes far below the part of the board in sight are not drawn (Board.svelte; smoothness
// round S5), around a change of the whole board only.
//
// Every change that restyles or lays out the whole board (the note size, dark or light, a view
// covering the board, the language) paid for every note, seen or not: on a big board, most of
// them are far down. A note far below the view gets `content-visibility: auto` (its slot's class
// `far`): the browser skips its insides until it comes near the view again, and keeps its box at
// its last measured height meanwhile.
//
// Only around such a change (`armed`): a note size (Board arms it in the same update as the zoom),
// until the board is calm again; then every far note is drawn again, one per calm moment
// (`paced`). A note skipped by `content-visibility` is out of what screen readers see (Chromium
// marks it "not rendered": a reader's browse mode ends at the last note drawn), so at rest every
// note is drawn. (Breakage fix round, board M2. A look or language change sets the parts out of
// sight aside on its own: lib/lookAside.ts, i18n's hold.)
//
// The rules (each one keeps a note in sight from ever moving or showing differently):
// - Only below the view, with a screen of room: a note above it changing height would move the
//   notes in sight. Below, a note drawn again at a new height moves only the notes further down,
//   all out of sight (each note is placed under the ones above it in its column; the masonry puts
//   every later note at or below it).
// - With some give (`FAR_ON` to set it, `FAR_OFF` to take it away): a scroll back and forth at
//   the edge doesn't set and unset it.
// - Never one not measured yet (its box would be a guess), one that was near the view before
//   this placing round (gliding away from it), or one Board keeps drawn (its menu open, carried,
//   with the keyboard, jumped to and every note above it, ringing, a line carried out of it,
//   moving): `keep` and `until`.
// - Drawn again ahead of the view, in calm moments, one at a time (`paced`): a big note drawn
//   again is its whole style and paint (40–100 ms at a slow CPU), which landed in the scroll's
//   frames. Only a note already near the view is drawn at once (and the browser itself draws a
//   note with `content-visibility: auto` as it comes near the view, whatever its class).

/** Set below this many screens under the view's bottom; taken away above `FAR_OFF`. */
export const FAR_ON = 2;
export const FAR_OFF = 1.5;
/** Within this many screens under the view's bottom, drawn again at once, not in a calm moment.
 * (Only the notes about to show: the browser itself draws a `content-visibility: auto` note as
 * it nears the view. 0.75 drew a note pulled up by a fold in sight at once, in the fold's last
 * frame: 42 ms of style at a slow CPU. Last fix round, board M2.) */
export const FAR_NEAR = 0.1;
/** The same while the board is being scrolled, above the view too: the browser moves what is drawn already
 * before Board hears of it, and what a note under a page turned out to be tall is known before it shows. */
export const FAR_ROLL = FAR_OFF;

export interface FarAsk {
  /** Each note's place now (its top, in the board's units). */
  pos: ReadonlyMap<number, { y: number }>;
  /** Each note's place at the placing round before (null: none). */
  was: ReadonlyMap<number, { y: number }> | null;
  /** The bottom of the part in sight, and its height (the board's units). */
  bottom: number;
  screen: number;
  /** The notes far now (for the give). */
  prev: ReadonlySet<number>;
  /** Measured once, drawn: its height is known. */
  measured: (id: number) => boolean;
  /** Always drawn. */
  keep: (id: number) => boolean;
  /** Every note whose top is at or above this is drawn (a note jumped to, and those above it). */
  until?: number;
  /** Its box holds a height that is no longer its own (drawn last at another note size, in
   * another language, with other lines): drawn again, one per calm moment (`paced`). */
  stale?: (id: number) => boolean;
  /** Around a change of the whole board (true), or calm (false: none far, the far ones drawn
   * again one per calm moment, so screen readers reach every note). Left out: armed. */
  armed?: boolean;
  /** How many screens below the view's bottom a note may be left undrawn from (`FAR_ON` when left
   * out; taken away above three fifths of it, as `FAR_OFF` is of `FAR_ON`). */
  on?: number;
}

/** The board coming back from under its Wall (`farAhead`): only the notes in view and a quarter
 * of a screen below are drawn in the frame it shows again in, the others come back once it is
 * calm, nearest first. (With two screens below, a big board's first frame back still drew three
 * screens of notes: W4.) */
export const AHEAD_ON = 0.25;

/** Under a page shown whole, so many more notes left undrawn at each calm moment: marked all at once,
 * a board of 1,000 was one stretch of 200 ms at a slow CPU. P3. */
export const UNDER_STEP = 40;

/** The first `n` of them (all of them when they are no more). */
export function firstOf(ids: ReadonlySet<number>, n: number): ReadonlySet<number> {
  if (ids.size <= n) return ids;
  const out = new Set<number>();
  for (const id of ids) {
    if (out.size >= n) break;
    out.add(id);
  }
  return out;
}

/** The notes not drawn now. */
export function farNotes(a: FarAsk): Set<number> {
  const out = new Set<number>();
  if (!(a.screen > 0) || a.armed === false) return out;
  const on = a.bottom + a.screen * (a.on ?? FAR_ON);
  const off = a.bottom + a.screen * (a.on != null ? (a.on * FAR_OFF) / FAR_ON : FAR_OFF);
  for (const [id, p] of a.pos) {
    if (a.until != null && p.y <= a.until) continue;
    if (p.y <= (a.prev.has(id) ? off : on)) continue;
    const w = a.was?.get(id);
    if (w && w.y <= off) continue;
    if (!a.measured(id) || a.keep(id) || a.stale?.(id)) continue;
    out.add(id);
  }
  return out;
}

export const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean => a.size === b.size && [...a].every((x) => b.has(x));

/** So much of the board's height drawn again at each calm moment, always one note at least. Drawing any
 * again costs the browser the same 32 ms at a slow CPU, one note or forty of a few lines: one at a time, a board of
 * 1,000 took over a minute to be whole again, each a stop. P3. */
export const FAR_STEP = 3000;

/** The notes still not drawn as the far ones change: those `want` not drawn, and of those coming
 * back, all but the ones near the view (at or above `near` and not `passed`, or `now`: kept drawn, jumped to) and
 * `budget` more (from the top: the next ones the view reaches), each counting for `weigh` of it (1). The
 * rest wait for a calm moment. */
export function paced(prev: ReadonlySet<number>, want: ReadonlySet<number>, pos: ReadonlyMap<number, { y: number }>, near: number, budget: number, now: (id: number) => boolean, weigh: (id: number) => number = () => 1, passed: (id: number) => boolean = () => false): Set<number> {
  const out = new Set(want);
  const back = [...prev].filter((id) => !want.has(id) && pos.has(id)).sort((a, b) => pos.get(a)!.y - pos.get(b)!.y);
  for (const id of back) {
    if ((pos.get(id)!.y <= near && !passed(id)) || now(id)) continue;
    if (budget > 0) {
      budget -= weigh(id);
      continue;
    }
    out.add(id);
  }
  return out;
}
