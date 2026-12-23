// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The toast (Toast.svelte): when the pointer holds it, and where the keyboard goes once one of its
// buttons was pressed from it. App audit fixes, board-places L2 and the keyboard after Undo.

/** A pointer moving over the toast: a reach for it. (The browser also says "entered" when a toast
 * appears under a pointer at rest; that one isn't held, it goes in its time.) */
export const reaching = (e: { movementX: number; movementY: number }): boolean => e.movementX !== 0 || e.movementY !== 0;

/** How long the keyboard waits for the next toast (Undo's "Undone · Redo" comes once the step is
 * undone and saved) before it goes back where it was. */
export const PASS_ON_MS = 1500;

/** The keyboard is on nothing: on the page itself, or still on a toast's button that is going.
 * (Anywhere else, the button's own action put it there: it stays.) */
export function keyboardLost(active: Element | null, body: Element | null): boolean {
  if (!active || active === body || !active.isConnected) return true;
  return !!active.closest("[data-toast]");
}
