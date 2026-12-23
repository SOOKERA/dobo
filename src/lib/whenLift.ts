// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A When card (the Calendar's) or a task's When calendar (its menu › When) in a board too short
// for it whole even at its tightest (a small window with the Now card, the Inbox open): it opens
// over the panel under the header instead, a moment over the Now card and the entry line, whole,
// rather than its month squeezed into the board's last few lines. (Calendar fix F7 for the When
// card; app-wide fix round, time M1 and M5: the keyboard kept, the When calendar too.)
import { cardRoom, type Box } from "./dayDrop";
import { tabbables } from "./modal";

/** Moves `card` into a layer of the panel's own (in the board's `.under`, so the note sizes still
 * step aside; zoomed as the board, `z`, so it keeps the notes' size) and returns the layer. The
 * keyboard, inside it before the move (a move drops it), goes back where it was: the day picked.
 * (Its component keeps its place with marks either side of where it was; the layer goes when it
 * does.) */
export function liftCard(card: HTMLElement, panel: HTMLElement, z: number): HTMLElement {
  const under = card.closest(".under[data-cover]") ?? panel;
  const layer = document.createElement("div");
  layer.className = "when-lift";
  layer.style.cssText = `position:absolute;inset:0;z-index:40;pointer-events:none;zoom:${z}`;
  under.append(layer);
  const had = card.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  // (Its place in the Tab order: the marks either side of where it was. Last fix round, M1.)
  const from = card.previousElementSibling;
  const to = card.nextElementSibling;
  layer.append(card);
  card.style.pointerEvents = "auto";
  had?.focus({ preventScroll: true });
  if (from && to) layer.addEventListener("keydown", (e) => tabOn(e, card, from, to));
  return layer;
}

/** Tab past a lifted card's end (Shift+Tab past its start) goes on from where the card was, its
 * line's place, not the page's end: the next control after its place (the one before); nothing
 * after it (the Calendar's own card, at the page's end), round to the page's first (last). Focus
 * leaves with somewhere to go, so the card closes as in the board (`closeOnLeave`). */
export function tabOn(e: KeyboardEvent, card: HTMLElement, from: Element, to: Element) {
  if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
  const inside = tabbables(card);
  const a = document.activeElement;
  const edge = e.shiftKey ? a === card || a === inside[0] : a === inside[inside.length - 1] || (!inside.length && a === card);
  if (!edge) return;
  const next = tabNeighbour(tabbables(document.body), card, e.shiftKey ? from : to, e.shiftKey);
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** In `list` (the page's Tab order), the first control after `mark` (`back`: the last before it),
 * leaving out the card's own; none, round to the list's first (last). Null: nothing else at all.
 * Pure but for the DOM's order, for tests. */
export function tabNeighbour(list: HTMLElement[], card: Element, mark: Element, back: boolean): HTMLElement | null {
  const AFTER = 4; // Node.DOCUMENT_POSITION_FOLLOWING
  const out = list.filter((el) => !card.contains(el));
  if (back) {
    for (let i = out.length - 1; i >= 0; i--) if (out[i].compareDocumentPosition(mark) & AFTER) return out[i];
    return out.at(-1) ?? null;
  }
  return out.find((el) => mark.compareDocumentPosition(el) & AFTER) ?? out[0] ?? null;
}

/** The panel's room under its header (the window's pixels). */
export function panelRoom(panel: HTMLElement): Box {
  const clear = cardRoom(panel.getBoundingClientRect(), null, window.innerWidth, window.innerHeight);
  const head = panel.querySelector(".chrome header")?.getBoundingClientRect();
  if (head?.height) clear.top = Math.max(clear.top, head.bottom);
  return clear;
}

/** Worth lifting: the panel's room (less its 8 px edges) is clearly taller than the board's cap
 * the card was squeezed into (`cap`, the window's pixels). */
export const liftGains = (cap: number, room: Box) => room.bottom - room.top - 16 > cap + 24;

/** Where a lifted card goes (its top left, the window's pixels): as near its row as it can (`was`:
 * its box before, in the board), whole in `room`, 8 px clear of its edges; `w` × `h` its size. */
export function liftSpot(was: Box, w: number, h: number, room: Box): { x: number; y: number } {
  const x = Math.max(room.left + 8, Math.min(was.left, room.right - 8 - w));
  const y = Math.max(room.top + 8, Math.min(was.top, room.bottom - 8 - h));
  return { x, y };
}
