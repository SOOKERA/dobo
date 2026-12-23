// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo's own menu for a right-click on a note or a line (a long press with a finger or a pen
// too: Windows sends the same right-click), and for Shift+F10 or the Menu key on the board's
// selected note or line. It is the same menu as their ⋯: App works out what was right-clicked
// (contextmenu.ts `menuTargetOf`) and asks for it here; the note (Board) or the task (ItemRow)
// opens its own menu, at the pointer, or at its ⋯ from the keyboard. An idea has no ⋯: App shows
// its short menu itself.
import { menuCap, placeMenu, type Point } from "./contextmenu";
import { ROOM, fixedRoom, topRoom } from "./boardTop";
import { zoomOf } from "./cardPlace";
import { keepWords } from "./addField";

export type { Point };

export interface MenuAsk {
  /** A note's menu, a line's menu, or a task's steps ("Add steps": the field under it). */
  kind: "note" | "line" | "steps";
  id: number;
  /** Where the pointer was (the window's pixels); null from the keyboard: at its ⋯. */
  at: Point | null;
  /** For its steps: what was typed already (after Ctrl+Enter, while the task was being saved). */
  text?: string;
  /** For its steps: the step of its the field opens right under ("Add a step below": Ctrl+Enter on
   * a step). Left out: where "Add steps" opens it. */
  after?: number;
  /** The one in the page beside the board is asked, not the card's. */
  beside?: boolean;
}
/** Whether what stands at `el` is the one asked: a line may show twice, on its card and in the page beside it. */
export const askedHere = (el: Element): boolean => !!rightClick.ask?.beside === !!el.closest("[data-beside]");

class RightClick {
  /** The menu asked for, until its note or its line takes it. */
  ask = $state.raw<MenuAsk | null>(null);
  /** A note is being carried or widened (Board): no menu opens under it. */
  carrying = $state(false);
}
export const rightClick = new RightClick();

/** Asks a note or a line for its menu (`at`: the pointer, or null for its ⋯ place). `beside`: pressed in the page
 * beside the board, where a line shows a second time. */
export function askMenu(kind: MenuAsk["kind"], id: number, at: Point | null, beside = false) {
  rightClick.ask = beside ? { kind, id, at, beside } : { kind, id, at };
  // (Nobody took it, the line not shown: it is forgotten, never opened later by surprise.)
  setTimeout(() => {
    if (rightClick.ask?.kind === kind && rightClick.ask.id === id) rightClick.ask = null;
  }, 250);
}

/** The menu asked of this note or line, taken (undefined when it wasn't asked). */
export function takeMenu(kind: MenuAsk["kind"], id: number): { at: Point | null } | undefined {
  const a = rightClick.ask;
  if (!a || a.kind !== kind || a.id !== id) return undefined;
  rightClick.ask = null;
  return { at: a.at };
}

/** Asks a task for its steps' field, `text` in it already (ItemRow takes it); `after`: right under
 * that step of its. Not taken (its line isn't shown), `text` waits in its note's "+ Add" instead,
 * never lost. */
export function askSteps(id: number, noteId: number, text = "", after?: number) {
  const beside = typeof document !== "undefined" && !!document.activeElement?.closest?.("[data-beside]");
  const ask: MenuAsk = { kind: "steps", id, at: null, text, ...(after == null ? {} : { after }), ...(beside ? { beside } : {}) };
  rightClick.ask = ask;
  setTimeout(() => {
    if (rightClick.ask !== ask) return;
    rightClick.ask = null;
    if (text.trim()) keepWords(noteId, text, "task");
  }, 250);
}
/** The steps asked of this task, taken (undefined when they weren't asked). */
export function takeSteps(id: number): { text: string; after?: number } | undefined {
  const a = rightClick.ask;
  if (!a || a.kind !== "steps" || a.id !== id) return undefined;
  rightClick.ask = null;
  return a.after == null ? { text: a.text ?? "" } : { text: a.text ?? "", after: a.after };
}

// ---- The keyboard's right-click (Shift+F10, the Menu key) ----
// Windows sends the page its own right-click for these keys too: the Menu key's when it comes
// back up, Shift+F10's as it goes down. When Dobo opened the menu itself from the key, that
// right-click is the same press, not another one: it is set aside (`swallowed`).
let keyAt = -Infinity;
let opened = -Infinity;

/** Shift+F10 or the Menu key (pressed, or let go)? */
export function isMenuKey(e: KeyboardEvent): boolean {
  return (e.key === "ContextMenu" && !e.ctrlKey && !e.altKey && !e.metaKey) || (e.key === "F10" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey);
}
/** Notes the menu keys going down and up (App, on the window). */
export function noteMenuKey(e: KeyboardEvent) {
  if (!isMenuKey(e)) return;
  keyAt = performance.now();
  if (opened > -Infinity) opened = keyAt;
}
/** Dobo opened the menu from the key: the right-click Windows sends for it is set aside. */
export function openedByKey() {
  opened = performance.now();
}
/** Is this right-click the keyboard's (just after Shift+F10 or the Menu key)? */
export function fromKeys(e: MouseEvent): boolean {
  // (Chromium's own sign: no button. The key's time as well, in case.)
  return e.button < 0 || performance.now() - keyAt < 400;
}
/** The right-click Windows sends for a menu key Dobo already answered: true once, then not. */
export function swallowed(): boolean {
  const yes = performance.now() - opened < 400;
  opened = -Infinity;
  return yes;
}

// ---- The right button held to move a Wall's view ----
// Windows sends the right-click as the button comes back up, after a drag too: the one that ends
// such a drag (or comes after Esc ended it, the button still held) opens no menu. Only that one:
// the next press of any button is a press of its own.
let dragged = false;
/** The right button has moved the view: the right-click sent for that press is set aside. */
export function rightDragged(on: EventTarget | undefined = typeof window === "undefined" ? undefined : window) {
  dragged = true;
  on?.addEventListener("pointerdown", () => (dragged = false), { once: true, capture: true });
}
/** Is this the right-click sent for a press that moved the view? True once, then not. */
export function endsDrag(e: MouseEvent): boolean {
  if (!dragged || e.button !== 2) return false;
  dragged = false;
  return true;
}

/** A menu opened at the pointer (`use:atPointer={{ at, motion }}`; `at` null: where its CSS puts
 * it, at its ⋯):
 * to the right of it and below, else flipped or moved in to stay whole inside the board (or the
 * window), growing from the pointer; never taller than the board, scrolling inside itself past it.
 * `motion` (the menu's `pop` options, if given) gets the way it comes in: from above, or from
 * below when it opens above the pointer. (In the board's zoom: placed in its own pixels.)
 * For a line in the Inbox at the top that stays, its room is the whole board, which never scrolls
 * (boardTop `fixedRoom`): there it is never taller than the room left on its side, so all of it
 * shows and what grows in it (Repeat) scrolls inside it. Under its ⋯ (the keyboard), it opens on
 * the side with more room: under the line, or above it (`data-up`). */
export function atPointer(node: HTMLElement, opts: { at: Point | null | undefined; motion?: { y?: number }; margin?: number; fit?: unknown }) {
  let motion = opts.motion;
  // (`margin`: what it keeps clear of the board's edges, 28 px by default; `fit`: a card that
  // tightens itself to fit, placed again once it has, and that picks its side itself: cardPlace
  // `opensUp`, from the cap given here.)
  let margin = opts.margin;
  const card = "fit" in opts;
  const place = (p: Point | null | undefined) => {
    const s = node.style;
    const host = node.offsetParent as HTMLElement | null;
    const h = host?.getBoundingClientRect();
    const z = host && h ? zoomOf(host, h) : 1;
    const { room, fixed } = menuRoom(node);
    // (Never taller than the board's room, at the pointer or at its ⋯: past it, it scrolls inside
    // itself, so a long menu, a task's with Repeat open, is never cut off.)
    // (Its scroll is in app.css: Svelte puts the inline overflow back as it was once it is in.)
    const cap = (px: number) => (s.maxHeight = `${px.toFixed(1)}px`);
    cap(menuCap(room, z, margin));
    node.dataset.capped = "";
    if (!card) delete node.dataset.up;
    if (!p) {
      s.left = s.top = s.right = s.bottom = s.transformOrigin = "";
      // (It hangs from its line's right end, 300 px wide: from a note of the first column it would
      // pass the board's left edge, and is moved in, still growing from its ⋯.)
      let ox = "90%";
      const past = host && h ? room.left + 8 - (h.left + (host.clientLeft + node.offsetLeft) * z) : 0;
      if (past > 0) {
        s.left = `${(node.offsetLeft + past / z).toFixed(1)}px`;
        s.right = "auto";
        ox = `${(node.offsetWidth * 0.9 - past / z).toFixed(1)}px`;
        // (A card says itself whether it opens up or down: its CSS keeps where it grows from.)
        if (!card) s.transformOrigin = `${ox} 0`;
      }
      if (!fixed || !host || !h) return;
      // (Under its line, from 30 px down it as its CSS puts it, or above it, from 2 px into it:
      // as cardPlace `opensUp` measures them.)
      const below = room.bottom - 8 - (h.top + 30 * z);
      const above = h.top + 2 * z - (room.top + 8);
      if (card) return void cap(Math.max(80, below, above) / z);
      const up = node.scrollHeight * z > below && above > below;
      cap(Math.max(80, up ? above : below) / z);
      if (up) {
        node.dataset.up = "";
        s.top = "auto";
        s.bottom = "calc(100% - 2px)";
        s.transformOrigin = `${ox} 100%`;
      }
      if (motion) motion.y = up ? 4 : -4;
      return;
    }
    if (!host || !h) return;
    // (From a button on the Wall: the point is its top-right corner.)
    const r = placeMenu(p.end ? { x: p.x - node.offsetWidth * z, y: p.y } : p, node.offsetWidth * z, node.offsetHeight * z, room);
    s.right = s.bottom = "auto";
    s.left = `${((r.left - h.left) / z).toFixed(1)}px`;
    s.top = `${((r.top - h.top) / z).toFixed(1)}px`;
    s.transformOrigin = `${(r.ox / z).toFixed(1)}px ${(r.oy / z).toFixed(1)}px`;
    if (motion) motion.y = r.up ? 4 : -4;
    // (The board can't scroll to show what grows past its foot: it grows inside itself.)
    if (fixed) cap(Math.max(80, room.bottom - 8 - r.top) / z);
  };
  place(opts.at);
  const edges = capEdges(node);
  return {
    update(o: typeof opts) {
      motion = o.motion;
      margin = o.margin;
      place(o.at);
      edges.update();
    },
    destroy: edges.destroy,
  };
}

/** The room a menu at the pointer stays inside (the window's pixels): its board's, else the
 * window's, under a board's top that stays (clear of the notes' fade there) and, on the Wall,
 * clear of a toast showing (there every put says so, and at 380 or 420 px the toast sat over the
 * menu opened next. W1c extra round, audit L4). `fixed`: a board that never scrolls. */
export function menuRoom(node: HTMLElement): { room: { left: number; top: number; right: number; bottom: number }; fixed: boolean } {
  const roomEl = node.closest(ROOM) ?? node.closest(".shell") ?? document.documentElement;
  const box = roomEl.getBoundingClientRect();
  const room = {
    left: Math.max(0, box.left),
    top: Math.max(0, box.top + topRoom(roomEl, 0)),
    right: Math.min(window.innerWidth, box.right),
    bottom: Math.min(window.innerHeight, box.bottom),
  };
  if (roomEl.matches("[data-wall-menus]")) room.bottom = clearOfToast(room, toastTop());
  return { room, fixed: fixedRoom(roomEl) };
}

/** The top of the toast showing (Toast.svelte, the window's pixels), or null: none. */
function toastTop(): number | null {
  const r = document.querySelector("[data-toast] .toast")?.getBoundingClientRect();
  return r && r.height > 0 ? r.top : null;
}

/** A room's bottom kept 8 px clear of a toast's top (`toast`: none, null), never so high that
 * less than 160 px are left (a toast that high is not in a menu's way at the room's foot). */
export function clearOfToast(room: { top: number; bottom: number }, toast: number | null): number {
  if (toast == null) return room.bottom;
  const want = toast - 8;
  return want < room.bottom && want - room.top >= 160 ? want : room.bottom;
}

/** Something scrolling inside itself (`[data-capped]` in app.css): which of its edges have more
 * past them, for their fades. Its parts growing (a task's Repeat opening, a line added) can make
 * it scroll without it changing size. (Its padding, for the fades to reach its very edges: sticky
 * stops short of a scroller's padding.) */
export function capEdges(node: HTMLElement) {
  const pad = getComputedStyle(node);
  node.style.setProperty("--cap-pad-top", pad.paddingTop || "0px");
  node.style.setProperty("--cap-pad-bottom", pad.paddingBottom || "0px");
  const edges = () => {
    node.toggleAttribute("data-more-up", node.scrollTop > 0.5);
    node.toggleAttribute("data-more-down", node.scrollTop + node.clientHeight < node.scrollHeight - 0.5);
  };
  const grew = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(edges);
  const watch = () => {
    if (!grew) return;
    grew.observe(node);
    for (const c of Array.from(node.children)) grew.observe(c);
  };
  const added = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => (watch(), edges()));
  watch();
  added?.observe(node, { childList: true });
  node.addEventListener("scroll", edges, { passive: true });
  edges();
  return {
    update: edges,
    destroy() {
      grew?.disconnect();
      added?.disconnect();
      node.removeEventListener("scroll", edges);
      node.removeAttribute("data-more-up");
      node.removeAttribute("data-more-down");
    },
  };
}
