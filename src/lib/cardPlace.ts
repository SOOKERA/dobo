// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A card that opens in a task's menu's place (the History of a repeating task, the When
// calendar): as tight as it must be to fit the board's height, above the task when a short board
// has room there and not under it, and the board scrolled just enough to show all of it.
import { reduced } from "./motion";
import type { Point } from "./rightclick.svelte";
import { ROOM, fixedRoom, topRoom } from "./boardTop";

/** How much the board's zoom scales `el` (its box on screen against its own width: never its
 * rounded `offsetHeight`, a px off on a line 38.5 px tall). */
export function zoomOf(el: HTMLElement, r: DOMRect = el.getBoundingClientRect()): number {
  const w = parseFloat(getComputedStyle(el).width);
  return w > 0 && r.width > 0 ? r.width / w : 1;
}

/** Tries its layouts (`data-fit` 0, 1, 2… on the card, its CSS tighter at each) until it fits its
 * cap (`atPointer`'s max height): the first that does, else the last; `over` when even that is
 * taller. Without a cap yet, null. Its foot's padding (tighter past 0) is kept for its fade
 * (app.css `[data-capped]`). */
export function fitLevel(card: HTMLElement, levels: number): { level: number; over: boolean } | null {
  const cap = parseFloat(card.style.maxHeight);
  if (!(cap > 0)) return null;
  delete card.dataset.squeezed;
  let level = 0;
  for (level = 0; level < levels; level++) {
    card.dataset.fit = String(level);
    card.style.setProperty("--cap-pad-bottom", getComputedStyle(card).paddingBottom);
    if (card.scrollHeight <= cap + 0.5) break;
  }
  level = Math.min(level, levels - 1);
  return { level, over: card.scrollHeight > cap + 0.5 };
}

/** Under its ⋯ (not at the pointer): above the task instead, when all of it fits there and not
 * under it. For a line in the Inbox at the top that stays, where nothing scrolls, on the side
 * with more room, whole or not (its cap, `atPointer`'s, is that side's room: it fits there). */
export function opensUp(card: HTMLElement, at: Point | null | undefined): boolean {
  if (at) return false;
  const sc = card.closest<HTMLElement>(ROOM);
  const host = card.offsetParent as HTMLElement | null;
  if (!sc || !host) return false;
  const box = sc.getBoundingClientRect();
  const r = host.getBoundingClientRect();
  const z = zoomOf(host, r);
  // (Under: from 30 px down the line, as its CSS puts it; above: up from 2 px into it, clear of
  // the fade under a top that stays.)
  const below = box.bottom - 8 - (r.top + 30 * z);
  const above = r.top + 2 * z - (box.top + topRoom(sc, 8));
  const h = card.offsetHeight * z;
  if (fixedRoom(sc)) return h > below && above > below;
  return h > below && h <= above;
}

/** The board scrolls just enough to show all of it, 8 px clear of its edges (its top first; its
 * foot first for a card taller than the board, `data-pinned`, its time and Set there). (A line in
 * the Inbox at the top that stays: nothing scrolls there, and it was made to fit.) */
export function reveal(card: HTMLElement, again = true) {
  // (Once more when it has settled in: what is around it may still have moved a few px. Not if
  // the board was scrolled by hand meanwhile: it never pulls it back.)
  if (again) {
    const left = untouched(card.closest<HTMLElement>(ROOM));
    setTimeout(() => left() && reveal(card, false), 320);
  }
  const sc = card.closest<HTMLElement>(ROOM);
  const host = card.offsetParent as HTMLElement | null;
  if (!sc || !host || !card.isConnected || fixedRoom(sc)) return;
  const box = sc.getBoundingClientRect();
  const h = host.getBoundingClientRect();
  const z = zoomOf(host, h);
  const top = h.top + card.offsetTop * z;
  const bottom = top + card.offsetHeight * z;
  const room = topRoom(sc, 8);
  const foot = "pinned" in card.dataset && bottom > box.bottom - 8;
  const by = foot ? bottom - (box.bottom - 8) : top < box.top + room ? top - box.top - room : bottom > box.bottom - 8 ? Math.min(bottom - (box.bottom - 8), top - box.top - room) : 0;
  if (by > 0) roomUnder(sc, card, by);
  if (Math.abs(by) >= 1) sc.scrollBy({ top: by, behavior: reduced() ? "auto" : "smooth" });
}

/** Until it is asked (once): the board `sc` hasn't been scrolled by hand (the wheel, a press, a
 * key, a touch) since. */
export function untouched(sc: HTMLElement | null): () => boolean {
  if (!sc) return () => true;
  let still = true;
  const moved = () => (still = false);
  const kinds = ["wheel", "pointerdown", "touchstart"] as const;
  for (const k of kinds) sc.addEventListener(k, moved, { passive: true });
  window.addEventListener("keydown", moved, true);
  return () => {
    for (const k of kinds) sc.removeEventListener(k, moved);
    window.removeEventListener("keydown", moved, true);
    return still;
  };
}

/** A menu or a card opened on one of the last lines reaches past the end of the notes, and the
 * board can only scroll as far as its own border box (never its clear room under it): while it is
 * open, the notes get that much more room at their foot, so it comes into view clear of the
 * board's edge, as anywhere else. `by`: how far the board is to scroll for it. Returns what lets
 * that room go (the popover gone): the last one open lets it go, and the notes' foot glides back
 * (App.svelte, `.scroll > .zoom`).
 * (Put straight on the notes' box, inline: a custom property on the scroller, or a `:has()` rule
 * looking for the popover, restyled the whole board on its first opening. App audit speed H3.) */
export function roomUnder(sc: HTMLElement, node: HTMLElement, by: number): () => void {
  const notes = sc.querySelector<HTMLElement>(":scope > .zoom");
  if (!notes) return () => {};
  // (The room there now: none, or what an open one already has, kept: never less while one is
  // open, or the board would jump back up under it.)
  let open = rooms.get(sc);
  const cur = open?.holders.size ? open.room : 0;
  const n = notes.getBoundingClientRect();
  const z = zoomOf(notes, n);
  const box = sc.getBoundingClientRect();
  const end = n.bottom - cur * z - box.top + sc.scrollTop + (parseFloat(getComputedStyle(sc).paddingBottom) || 0);
  const need = Math.max(cur, (sc.scrollTop + by + sc.clientHeight - end) / z);
  if (!open) rooms.set(sc, (open = { room: 0, holders: new Set() }));
  open.room = need;
  open.holders.add(node);
  // (At once, before the board scrolls into it: no glide on the way in.)
  notes.style.transition = "none";
  notes.style.paddingBottom = `calc(${NOTES_FOOT}px + ${need.toFixed(1)}px)`;
  sc.dataset.room = "";
  const held = open;
  return () => {
    if (!held.holders.delete(node) || held.holders.size) return;
    rooms.delete(sc);
    // (Its own foot again, App.svelte's, with its glide back.)
    notes.style.removeProperty("transition");
    notes.style.removeProperty("padding-bottom");
    delete sc.dataset.room;
  };
}
/** The notes' own room at their foot (App.svelte, `.scroll > .zoom`). */
const NOTES_FOOT = 44;
/** The room each board's scroller has under its notes now, and the popovers holding it. */
const rooms = new WeakMap<HTMLElement, { room: number; holders: Set<HTMLElement> }>();

/** While it slides in where the one before it was (the menu and its History or calendar taking
 * each other's place), a press on it is nobody's: the second click of a double-click on Back, on
 * Set or on the When button never lands on what has just come in under the pointer. For `ms`
 * (about its swap-in); returns what ends it early. */
export function settling(node: HTMLElement, ms = 250): () => void {
  const stop = (e: Event) => {
    // (Not the keyboard's: Enter or Space on a button there clicks it as always.)
    if (e.type === "click" && (e as MouseEvent).detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const kinds = ["pointerdown", "mousedown", "click", "dblclick"] as const;
  for (const k of kinds) node.addEventListener(k, stop, true);
  const end = () => {
    clearTimeout(timer);
    for (const k of kinds) node.removeEventListener(k, stop, true);
  };
  const timer = setTimeout(end, ms);
  return end;
}

/** A card that just closed itself (the calendar's Set, Remove the time): for `ms` after, a press
 * where it was is nobody's, so the second click of a double-click never lands on what was under
 * it (the note sizes' corner, another line's ⋯ or time). Taken at the first click, before it
 * closes; `done()` once it has, the time counting from then. (The keyboard's clicks go through.) */
export function guardSpot(where: DOMRect): { done: (ms?: number) => void } {
  const inside = (e: MouseEvent) => e.clientX >= where.left && e.clientX <= where.right && e.clientY >= where.top && e.clientY <= where.bottom;
  const stop = (e: Event) => {
    const m = e as MouseEvent;
    if ((e.type === "click" && m.detail === 0) || !inside(m)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const kinds = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "contextmenu"] as const;
  for (const k of kinds) window.addEventListener(k, stop, true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = () => {
    clearTimeout(timer);
    for (const k of kinds) window.removeEventListener(k, stop, true);
  };
  // (Never longer than a moment, whatever happens.)
  timer = setTimeout(end, 1500);
  return {
    done(ms = 300) {
      clearTimeout(timer);
      timer = setTimeout(end, ms);
    },
  };
}
