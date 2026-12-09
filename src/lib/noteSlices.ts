// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A big note made a few lines a frame (NoteCard; smooth round, S9 b).
//
// A note of many lines was made whole in one frame: on a big board each note cost 110–140 ms at a
// slow CPU, as it came in (a board opened, the start-up, All). Now a note makes its first lines,
// and if those already reach past the bottom of the part in sight, the rest come SLICE_MORE a
// frame after, out of sight. A note whose first lines end in sight is made whole at once, before
// it is first drawn: a note in sight never grows under the eye.

/** The lines a big note makes with it. */
export const SLICE_FIRST = 20;
/** The lines it makes each frame after. */
export const SLICE_MORE = 16;
/** A note with only a few lines more than SLICE_FIRST is made whole (not worth another frame). */
export const SLICE_MIN = SLICE_FIRST + 8;
/** How far under the bottom of the part in sight a note's end still counts as in sight (px). */
export const SLICE_MARGIN = 48;

/** How many of a note's lines it makes with it (Infinity: all of them). */
export function sliceRows(lines: number): number {
  return lines > SLICE_MIN ? SLICE_FIRST : Infinity;
}

/** How many it shows after the next frame's (Infinity once that is all of them). */
export function nextShown(shown: number, lines: number, more = SLICE_MORE): number {
  const next = shown + more;
  return next >= lines ? Infinity : next;
}

/** The room of one line still to come (or one of its steps: each shows as a row of its own), px,
 * for the spacer that keeps their place: from the note's own last height when the board saw it
 * whole (less what is made), else the middle height of the rows made, each per row it shows (the
 * middle, not the mean: a few tall rows among them (steps, dates, pictures) made it far too big).
 * (The spacer's own height never counted: it made the guess grow with the lines still to come.
 * Last fix round, board H1.) */
export function unitHeight(made: readonly { h: number; units: number }[], waitUnits: number, shownH: number, lastH?: number | null): number {
  if (lastH != null && waitUnits > 0 && lastH > shownH) return Math.min(UNIT_MAX, Math.max(UNIT_MIN, (lastH - shownH) / waitUnits));
  const per = made.filter((r) => r.h > 0).map((r) => r.h / Math.max(1, r.units)).sort((a, b) => a - b);
  if (!per.length) return UNIT_GUESS;
  const m = per.length >> 1;
  const mid = per.length % 2 ? per[m] : (per[m - 1] + per[m]) / 2;
  return Math.min(UNIT_MAX, Math.max(UNIT_MIN, mid));
}
/** A row's room when none is made yet, and the bounds of a guess (px). */
export const UNIT_GUESS = 30;
const UNIT_MIN = 16;
const UNIT_MAX = 80;

/** Is line `id` made in a note still slicing: one of the lines made, or a step of one (each
 * made with its line)? The keyboard put on a line not made yet (an arrow pressed while a big note
 * is still coming a few lines a frame) makes the note whole at once (NoteCard; breakage fix
 * round, board L4): no ring shown, nothing to bring into sight otherwise. */
export function lineMade(id: number, made: readonly { id: number }[], steps: ReadonlyMap<number, readonly { id: number }[]>): boolean {
  for (const it of made) if (it.id === id || steps.get(it.id)?.some((s) => s.id === id)) return true;
  return false;
}
