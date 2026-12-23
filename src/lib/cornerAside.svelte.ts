// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.

// The note sizes' A A A and "?" at the board's corner (SizeControl) step aside while a menu over
// the board is open (a note's, a line's or its cards, the Calendar's "n late", filter and "How
// lines show" lists): the menu may reach down to that corner. Said by a count the menus hold,
// not by `.under:has(.menu-open)`: that rule had each restyle of the corner look through the
// whole board (smoothness round, the integrator's part of G7's note).
//
// Only a menu on the board counts (inside `.under`, as the rule read): one in a covering view, or
// rehearsed off the page, holds nothing.

// (The count itself is a plain number, only `on` is state and only ever written: an effect that
// holds the corner never reads it, so never wakes for it.)
let held = 0;
let on = $state(false);

export const cornerAside = {
  /** A menu over the board is open. */
  get on() {
    return on;
  },
};

/** Counts `el`'s menu as open while it is on the board; the function given back lets it go
 *  (once, however often it is called). */
export function holdCorner(el: Element | null | undefined): () => void {
  if (!el?.closest(".under")) return () => {};
  on = ++held > 0;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    on = --held > 0;
  };
}

/** Holds the corner aside for a card that is over the board though it opened outside it (the Now
 * card's Later… When card, from the header: it reaches down to the corner at a narrow window, W3b
 * fix round). The function given back lets it go (once). */
export function holdCornerOver(): () => void {
  on = ++held > 0;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    on = --held > 0;
  };
}

/** `use:asideCorner` on a menu that exists only while open. */
export function asideCorner(el: Element) {
  return { destroy: holdCorner(el) };
}
