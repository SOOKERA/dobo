// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A big board made a few notes at a time (Board.svelte; app audit speed M4 b).
//
// Moving to a board used to make all of its notes at once, then lay them all out (~450 ms on a
// big board at a slow CPU, in one frame). Now the notes in sight are made first, and the others
// come a few per frame, from the top down. The notes not made yet are placed at a guessed height,
// so the notes shown must never depend on those guesses: a note is made only with every note its
// place depends on.
//
// - Saved columns: a note's place depends only on the notes above it in its column(s).
// - Masonry: each note goes to the column free the highest, in order, so the notes are put from
//   the top down. A note made only once every note above it is made is placed as it will be: the
//   columns still holding a guess end below it whatever the guess (a note is never shorter than
//   nothing, and the gap is 18 px).
// - Masonry with a wide note: whether it waits for the hole beside it to fill compares two
//   columns' heights, guesses included. Then the notes made are always a run from the start of
//   the placing sequence (every decision before them is made on real heights), asked again until
//   nothing more is needed once the notes just made are measured.
//
// So: the notes made are the ones highest on the board, every note above the lowest one made
// included (and, with a wide note in the masonry, everything placed before them too). Asked again
// once the notes just made are measured, until nothing more is needed: then no note made depends
// on a guess, and none of them ever moves as the others come in. `boardSlices.test.ts` checks it against random boards.

import type { Arranged, Step } from "./arrange";

/** Each note's last measured height (the board's units), kept across boards: a board made again
 * guesses its notes not made yet from it (its height, what to make first). Only ever a guess. */
export const lastHeights = new Map<number, number>();

/** The start-up's window sliding in (App's `.shell.shown`: 0.42 s, two frames after the board is
 * ready), and a little: the notes not in sight (and a big note's lines out of sight) wait for it. */
export const START_WAIT = 520;

export interface SliceAsk {
  /** The board as it is placed now (heights not known yet guessed). */
  layout: Pick<Arranged, "pos" | "seq">;
  /** The notes made so far. */
  made: ReadonlySet<number>;
  /** How far down the board must be made now (the board's units): the part in sight. */
  end: number;
  /** How much more to make past it in this slice (in `cost` units; 0: only what is in sight). */
  budget: number;
  /** What a note costs to make (its lines, say). */
  cost: (id: number) => number;
  /** Wide notes are placed by the masonry here (not all from saved columns). */
  loose: boolean;
  /** Notes on the board before this making started (made and measured, at their real heights:
   * notes joining a board shown, through All). They never make the notes above them needed: a
   * note joining below the view, made later on a guess, moves only notes further down. */
  settled?: ReadonlySet<number>;
}

/** The notes to make next, highest first. */
export function nextToMake(ask: SliceAsk): number[] {
  const { layout, made, end, cost, loose } = ask;
  const left: { id: number; y: number; x: number }[] = [];
  // (A note made on a guess can turn out lower than one not made yet, once measured: everything
  // above the lowest note made is made too, so no note made waits on a guess.)
  let reach = end;
  for (const [id, p] of layout.pos) {
    if (!made.has(id)) left.push({ id, y: p.y, x: p.x });
    else if (p.y > reach && !ask.settled?.has(id)) reach = p.y;
  }
  left.sort((a, b) => a.y - b.y || a.x - b.x);
  const out: number[] = [];
  let budget = ask.budget;
  for (const n of left) {
    if (n.y < reach) out.push(n.id);
    else if (budget > 0) {
      out.push(n.id);
      budget -= Math.max(1, cost(n.id));
    } else break;
  }
  if (!loose) return out;
  // (The run from the start of the placing sequence, up to the last note made. Asked again once
  // the notes just made are measured: their real heights can change the sequence itself.)
  const want = new Set([...made, ...out]);
  let last = -1;
  layout.seq.forEach((s: Step, i: number) => want.has(s.id) && !ask.settled?.has(s.id) && (last = i));
  for (let i = 0; i <= last; i++) {
    const id = layout.seq[i].id;
    if (!want.has(id)) {
      want.add(id);
      out.push(id);
    }
  }
  return out;
}

/** Is this place still arriving (its slide in waiting or playing: Svelte runs it, and the wait
 * before it, as the element's own animations)? Board.svelte's slices wait for it to have played.
 * (The element's own animations only: the page's would work out every element's style.) */
export const arriving = (place: { getAnimations?: () => readonly unknown[] }): boolean => (place.getAnimations?.().length ?? 0) > 0;
