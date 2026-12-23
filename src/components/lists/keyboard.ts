// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where the keyboard is in a list, and whose its keys are: one answer for its table, its cards, its short list,
// and the fields in them.
// - The keys act on what has the keyboard, and shows it: a cell, a head, a total, a card, a line. On "Add",
//   "Show all", a field, a menu, they are that one's, whatever cell one was in before.
// - The keyboard always has a place one can see: its line gone, it goes to the one that took its place
//   (`nextTo`); what it was on drawn no more, it comes back to the list.
// - Words half typed stay words: a field is done with when a person's own hand leaves it (`leftByHand`), never
//   when another window comes in front of Dobo.
// - A press is heard where it was made: nothing moves under a button held down (lib/noteAdd.ts `afterPress`).
import { taken } from "../../lib/holdKeys";

/** The line the keyboard goes to once `id` is no longer among those shown: the first still there of those that
 * came after it, else of those before it. Null: none is left. */
export function nextTo(was: readonly number[], now: readonly number[], id: number): number | null {
  const there = new Set(now);
  const i = was.indexOf(id);
  if (i < 0) return now[0] ?? null;
  return was.slice(i + 1).find((x) => there.has(x)) ?? was.slice(0, i).reverse().find((x) => there.has(x)) ?? now[0] ?? null;
}

/** Nothing has the keyboard: what had it isn't drawn any more. */
export const nowhere = (): boolean => !document.activeElement || document.activeElement === document.body;

/** A field's blur (it also has `use:holdKeys`, which gives the keyboard back when nobody moved it): whether a
 * person left it. Its Tab is a key of its own, heard as one. */
export const leftByHand = (e: FocusEvent): boolean => document.hasFocus() && !taken(e.currentTarget as HTMLElement, e);
