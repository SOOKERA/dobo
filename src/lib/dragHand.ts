// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The hand while something is carried (a line, a note) or a note's edge is pulled: one clear
// layer over the whole window, with that cursor. Set on <body>, the cursor (an inherited style)
// made the browser work out the style of every element of the page again, as the carry started
// and again as it ended: 100 ms each way on a big board at 4× (app audit speed M1). The layer is
// one element: nothing else changes.
//
// The layer takes the pointer, so what is under it is looked at through it (`under`), and the
// wheel goes on to what scrolls there. (Nothing of the page shows its hover while it is up:
// what a carry is over shows by its own state, as it always did.)

let layer: HTMLDivElement | null = null;
let holds = 0;

/** Shows the hand (`cursor`) until the returned function is called (once). */
export function holdHand(cursor: "grabbing" | "ew-resize" = "grabbing"): () => void {
  if (typeof document === "undefined") return () => {};
  if (!layer) layer = makeLayer();
  layer.style.cursor = cursor;
  if (!layer.isConnected) document.body.append(layer);
  holds++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--holds > 0 || !layer) return;
    holds = 0;
    layer.remove();
  };
}

/** Is the hand showing? */
export const handShown = (): boolean => !!layer?.isConnected;

/** What is at this point on the page, seen through the hand's layer (`document.elementFromPoint`
 * otherwise). */
export function under(x: number, y: number): Element | null {
  if (!layer?.isConnected) return document.elementFromPoint(x, y);
  layer.style.pointerEvents = "none";
  try {
    return document.elementFromPoint(x, y);
  } finally {
    layer.style.pointerEvents = "";
  }
}

function makeLayer(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "drag-hand";
  el.setAttribute("aria-hidden", "true");
  // (Inline: nothing of the page's style sheets to look through for it. Over everything.)
  el.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:transparent;touch-action:none";
  // (The wheel scrolls what is under it, as with no layer: a board, the Calendar, the tree.)
  el.addEventListener("wheel", (e) => scrollUnder(e), { passive: true });
  // (No menu of the page's own while it is up.)
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  return el;
}

/** The wheel under the hand glides, as the wheel's own scrolling does with no layer (App audit
 * fixes, board-places L5); at once with reduced motion. A notch while the glide of the one before
 * is still going adds to where that one was going (the browser's own `scrollBy` would start from
 * where the glide is, and lose the rest: three quick notches scrolled one). */
export const GLIDE_CHAIN_MS = 450;
export interface WheelGlide {
  el: Element;
  /** Where it was going, and where it started from. */
  top: number;
  left: number;
  fromTop: number;
  fromLeft: number;
  at: number;
}
/** Where a wheel's turn scrolls `el` to (each way kept within what it can scroll). The glide before
 * is gone on from only while `el` is still on its way (not moved since by something else, the
 * carry's edge scrolling). */
export function wheelTarget(el: Element, now: { top: number; left: number; maxTop: number; maxLeft: number }, dy: number, dx: number, last: WheelGlide | null, at: number): WheelGlide {
  const between = (v: number, a: number, b: number) => v >= Math.min(a, b) - 1 && v <= Math.max(a, b) + 1;
  const on = !!last && last.el === el && at - last.at < GLIDE_CHAIN_MS && between(now.top, last.fromTop, last.top) && between(now.left, last.fromLeft, last.left);
  const from = on && last ? last : now;
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  return { el, top: clamp(from.top + dy, now.maxTop), left: clamp(from.left + dx, now.maxLeft), fromTop: now.top, fromLeft: now.left, at };
}
let glide: WheelGlide | null = null;
const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The wheel's turn given to the first thing under the pointer that can scroll that way. */
function scrollUnder(e: WheelEvent) {
  scrollFrom(under(e.clientX, e.clientY), e);
}

/** The wheel's turn given to the first thing from `start` up that can scroll that way (also a
 * view fading out passing the wheel on to what is under it: lib/shield.ts). */
export function scrollFrom(start: Element | null, e: WheelEvent) {
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
  const dy = e.deltaY * k;
  const dx = e.deltaX * k;
  for (let n = start; n; n = n.parentElement) {
    if (!(n instanceof HTMLElement)) continue;
    const cs = getComputedStyle(n);
    const y = dy !== 0 && /(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight;
    const x = dx !== 0 && /(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth;
    if (y || x) {
      const at = performance.now();
      const now = { top: n.scrollTop, left: n.scrollLeft, maxTop: n.scrollHeight - n.clientHeight, maxLeft: n.scrollWidth - n.clientWidth };
      if (reducedMotion()) {
        glide = null;
        n.scrollBy({ top: y ? dy : 0, left: x ? dx : 0 });
        return;
      }
      glide = wheelTarget(n, now, y ? dy : 0, x ? dx : 0, glide, at);
      n.scrollTo({ top: glide.top, left: glide.left, behavior: "smooth" });
      return;
    }
  }
}
