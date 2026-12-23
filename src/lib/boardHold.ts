// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board held still on screen while what is above it moves (App.svelte, the Calendar's way in
// and out: its bar's room opening or closing, the Inbox's share eased, the top pinning or going
// back among the notes). Held by a `translate`, set before each frame is drawn; let go, what is
// left of it goes into the scroll, so nothing moves.

/** The `translate` (px) that puts the board at `y` on the page, its top seen at `seen` with `by`
 * already applied. Under half a pixel: none. */
export function holdBy(y: number, seen: number, by: number): number {
  const d = y - (seen - by);
  return Math.abs(d) < 0.5 ? 0 : d;
}

/** The scroll that keeps the board where it is seen once its hold (`by`) is let go. */
export function letGo(scrollTop: number, by: number): number {
  return Math.max(0, scrollTop - by);
}

/** The place the board comes back to, kept as the Calendar opens: the one read now (`seen`: where
 * it was seen, its scroll, the top's pin), unless it wasn't in sight (null: opened again as it was
 * going) or was still coming back (`returning`: read then, it would be off by what is still folding
 * above it, a few px lost at each quick round trip); then the one it had (`had`). */
export function placeOnOpening<T>(seen: T | null, had: T, returning: boolean): T {
  return seen && !returning ? seen : had;
}

/** Who holds each scroller's anchoring off. */
const holders = new WeakMap<HTMLElement, number>();
/** The browser's own scroll anchoring off on `el` while the scroll is set by hand (the look back
 * unfolding, the Calendar's swap): on again only once every holder has let go, whichever ends
 * first. The release given back works once. */
export function holdAnchor(el: HTMLElement): () => void {
  holders.set(el, (holders.get(el) ?? 0) + 1);
  el.style.overflowAnchor = "none";
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const n = (holders.get(el) ?? 1) - 1;
    if (n > 0) return void holders.set(el, n);
    holders.delete(el);
    el.style.overflowAnchor = "";
  };
}
