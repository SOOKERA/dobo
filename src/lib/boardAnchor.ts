// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What is in sight stays still when notes above it change height (Board.svelte; last fix round,
// board H1).
//
// The notes are placed by transforms, so the browser's own scroll anchoring never sees them move.
// When notes above the part in sight change height (drawn again after a jump past them, a note
// far below drawn late, a line changed in a note out of sight), every note in sight would be
// pushed up or down. Instead the board's scroll takes the change: the notes in sight stay where
// they are seen. Only when it is that alone: a note changing height in sight is a change the user
// sees and its own motion plays (unless its box only held a guess until now, its top above the
// view: drawn at last, a note long undrawn); notes changing columns, coming or going, a note in
// sight gliding or carried, or notes in sight moving by different amounts (columns of their own
// moving apart) leave it to the glides, as before. Notes changing below the part in sight move
// nothing in it.

/** A note's place (the board's units). */
export interface Placed {
  x: number;
  y: number;
  h: number;
}

export interface AnchorAsk {
  /** Each note's place at the placing round before, and now. */
  was: ReadonlyMap<number, Placed>;
  now: ReadonlyMap<number, Placed>;
  /** The part in sight (the board's units). */
  top: number;
  bottom: number;
  /** Shown where it was placed (not gliding, carried or going). */
  still: (id: number) => boolean;
  /** Its box held a guess until now (it was not drawn): its new height is no change of the user's. */
  guessed?: (id: number) => boolean;
}

/** How far the notes in sight moved, only because notes above them changed height (the board's
 * units; 0: no shift to take). Each column's first note in sight is its anchor (the first whose
 * top shows, else the one across the top of the view): every column's must have moved alike. */
export function anchorShift(a: AnchorAsk): number {
  if (!(a.bottom > a.top) || a.was.size !== a.now.size) return 0;
  let changed = false;
  for (const [id, w] of a.was) {
    const n = a.now.get(id);
    if (!n || Math.abs(n.x - w.x) > 0.5) return 0;
    if (Math.abs(n.h - w.h) <= 0.5 || w.y >= a.bottom) continue;
    // (A change in sight is the user's own, with its motion; unless only its guess gave way.)
    if (w.y + w.h > a.top && !a.guessed?.(id)) return 0;
    changed = true;
  }
  if (!changed) return 0;
  // Each column's anchor: its first note whose top shows, else the one across the view's top.
  const first = new Map<number, { id: number; y: number; shows: boolean }>();
  for (const [id, w] of a.was) {
    if (w.y >= a.bottom || w.y + w.h <= a.top) continue;
    const col = Math.round(w.x);
    const shows = w.y >= a.top;
    const f = first.get(col);
    if (!f || (shows && !f.shows) || (shows === f.shows && w.y < f.y)) first.set(col, { id, y: w.y, shows });
  }
  let d: number | null = null;
  for (const { id, y } of first.values()) {
    if (!a.still(id)) return 0;
    const dy = a.now.get(id)!.y - y;
    if (d == null) d = dy;
    else if (Math.abs(dy - d) > 0.5) return 0;
  }
  return d != null && Math.abs(d) >= 0.5 ? d : 0;
}

/** Where to scroll so a note (or its line) shows in the middle of the part in sight, as
 * `scrollIntoView({ block: "center" })` puts it (`padTop`: the scroll's own top padding). */
export function centredScroll(a: { boardTop: number; y: number; h: number; room: number; padTop: number; max: number }): number {
  const centre = a.boardTop + a.y + a.h / 2;
  const top = centre - a.padTop - (a.room - a.padTop) / 2;
  return Math.max(0, Math.min(a.max, top));
}

/** A jump aimed again (Board `aimAgain`): only when the note's place moved (notes above it took
 * their real heights), never for its own height (its unfold, its lines arriving): the anchor the
 * first aim chose stays, the box it centred (`firstH`: the note's height then) where the note is
 * now. Null: not aimed again. (Centring the whole unfolded note put the middle of a tall one in
 * sight and the line searched for far above it. Breakage fix round, board M1.) */
export function aimAgainAt(a: { was: { y: number; h: number }; now: { y: number; h: number }; firstH: number }): { y: number; h: number } | null {
  if (Math.abs(a.now.y - a.was.y) < 1) return null;
  return { y: a.now.y, h: a.firstH };
}

/** The board's width as the notes are laid out at it: to the whole pixel, as `clientWidth` gives
 * it (Chromium rounds the width under a note size's zoom the same way). Unrounded, a line at the
 * edge of its room wrapped differently (Breakage fix round, board / looks L6). */
export const wholePx = (w: number): number => Math.round(w);
