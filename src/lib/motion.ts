// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Style panel's motion (transform and opacity only; reduced motion = a short crossfade):
// the selection ring glides from chip to chip, a row's title slides out and the new one in,
// swatches are dealt left to right landing with a slight tilt, a box whose content changes
// height eases to its new one (what sits below glides with it).
import { cubicInOut, cubicOut } from "svelte/easing";

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lands with a slight tilt that settles (a sticky note pressed down). */
const settle = (t: number) => {
  const c = 1.6;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

/** New swatches, dealt left to right ~30 ms apart. */
export function deal(_node: Element, { i = 0 }: { i?: number } = {}) {
  if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
  return {
    delay: 60 + i * 30,
    duration: 380,
    css: (t: number) => {
      const e = settle(t);
      const u = 1 - t;
      return `opacity:${Math.min(1, t * 2.2)};transform:translateY(${(12 * (1 - cubicOut(t))).toFixed(2)}px) rotate(${(-6 * u * u).toFixed(2)}deg) scale(${(0.9 + 0.1 * e).toFixed(3)})`;
    },
  };
}

/** Old swatches sink and fade. */
export function sink(_node?: Element) {
  if (reduced()) return { duration: 100, css: (t: number) => `opacity:${t}` };
  return { duration: 160, css: (t: number) => `opacity:${t};transform:translateY(${((1 - t) * 6).toFixed(2)}px) scale(${(0.96 + 0.04 * t).toFixed(3)})` };
}

/** A row title: the old one slides up and out, the new one comes in from below. */
export function titleIn(_node?: Element) {
  if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
  return { delay: 40, duration: 240, easing: cubicOut, css: (t: number) => `opacity:${t};transform:translateY(${((1 - t) * 9).toFixed(2)}px)` };
}
export function titleOut(_node?: Element) {
  if (reduced()) return { duration: 100, css: (t: number) => `opacity:${t}` };
  return { duration: 180, css: (t: number) => `opacity:${t};transform:translateY(${(-(1 - t) * 9).toFixed(2)}px)` };
}

/** A page of the panel slides in over the main one (and back). */
export function pageIn(_node: Element, { back = false }: { back?: boolean } = {}) {
  if (reduced()) return { duration: 140, css: (t: number) => `opacity:${t}` };
  return { duration: 320, easing: cubicOut, css: (t: number) => `opacity:${Math.min(1, t * 1.5)};transform:translateX(${((1 - t) * (back ? -28 : 100)).toFixed(2)}${back ? "px" : "%"})` };
}
export function pageOut(_node: Element, { back = false }: { back?: boolean } = {}) {
  if (reduced()) return { duration: 100, css: (t: number) => `opacity:${t}` };
  return { duration: 260, easing: cubicOut, css: (t: number) => `opacity:${t};transform:translateX(${((1 - t) * (back ? 100 : -28)).toFixed(2)}${back ? "%" : "px"})` };
}

/** The selection ring glides from the chip it was on to the one picked. The grid gets one ring;
 * the picked child carries data-sel. */
export function glideRing(grid: HTMLElement, _key: unknown) {
  const ring = document.createElement("span");
  ring.className = "glide-ring";
  ring.setAttribute("aria-hidden", "true");
  grid.appendChild(ring);
  let first = true;
  const place = () => {
    const picked = grid.querySelector<HTMLElement>(":scope > [data-sel='true']");
    const sel = picked?.querySelector<HTMLElement>("[data-ring]") ?? picked;
    if (!sel) {
      ring.style.opacity = "0";
      return;
    }
    const g = grid.getBoundingClientRect();
    const r = sel.getBoundingClientRect();
    const radius = getComputedStyle(sel).borderRadius;
    ring.style.width = `${r.width}px`;
    ring.style.height = `${r.height}px`;
    ring.style.borderRadius = radius;
    ring.style.transition = first || reduced() ? "none" : "";
    ring.style.transform = `translate(${r.left - g.left + grid.scrollLeft}px, ${r.top - g.top + grid.scrollTop}px)`;
    ring.style.opacity = "1";
    first = false;
  };
  requestAnimationFrame(place);
  const ro = new ResizeObserver(() => {
    first = true;
    place();
  });
  ro.observe(grid);
  return {
    update() {
      requestAnimationFrame(place);
    },
    destroy() {
      ro.disconnect();
      ring.remove();
    },
  };
}

/** A cubic-bezier(0.3, 0.8, 0.25, 1) look-alike for Svelte transitions (the app's "glide"). */
export const glide = (t: number) => 1 - Math.pow(1 - t, 3.4);
export const GLIDE = "cubic-bezier(0.3, 0.8, 0.25, 1)";

/** Until when each element moves by a transition of its own from here (a card coming or going, a
 * face crossfading: `card`, `fold`, `arrive`, `leave`): `easeHeight` leaves those to it. */
const ownMoves = new WeakMap<Element, number>();
function moving<T extends { delay?: number; duration?: number }>(node: Element, t: T): T {
  ownMoves.set(node, performance.now() + (t.delay ?? 0) + (t.duration ?? 0));
  return t;
}
/** Whether `el` is moving by a transition of its own (see `moving`). */
export function movesItself(el: Element): boolean {
  return (ownMoves.get(el) ?? 0) > performance.now();
}

/** A flex box that turns from a column to a row, or back, at some width (a container query): its
 * height eases there instead of jumping, and what sits below glides with it. Only at the turn: its
 * content's own changes of height are left to their own moves. */
export function easeTurn(node: HTMLElement) {
  let way = "";
  let h = 0;
  let anim: Animation | null = null;
  const ro = new ResizeObserver(([e]) => {
    const now = e.borderBoxSize?.[0]?.blockSize ?? node.offsetHeight;
    const dir = getComputedStyle(node).flexDirection;
    if (way && dir !== way && !reduced()) {
      const from = h;
      anim?.cancel();
      const to = node.offsetHeight;
      anim = node.animate([{ height: `${from}px`, overflow: "clip" }, { height: `${to}px`, overflow: "clip" }], { duration: 280, easing: GLIDE });
    }
    way = dir;
    h = now;
  });
  ro.observe(node);
  return {
    destroy() {
      ro.disconnect();
      anim?.cancel();
    },
  };
}

/** A box whose content changes height eases to its new height instead of jumping, so what sits
 * below glides with it (the room opens and closes in step). Use on an outer element whose only
 * child holds the content; that child is measured. Interrupted changes start from where the box
 * is seen. While it moves, the box clips (with a small margin so rings and shadows show), unless
 * `clip` is false: a card of its own that folds away over what rises under it stays whole
 * instead of being cut. Content that is already easing its own height (a card's own
 * transition) is left to it. While `still` says so (nobody sees it: lib/underView), it takes its
 * new height at once. */
export function easeHeight(node: HTMLElement, { grow = 320, shrink = 260, clip = true, still }: { grow?: number; shrink?: number; clip?: boolean; still?: () => boolean } = {}) {
  const inner = node.firstElementChild as HTMLElement | null;
  if (!inner) return {};
  // (The heights the observer gives, never a layout read of its own: one only when a move is
  // interrupted, to start from where the box is seen. In the box's own px, as the observer's,
  // under a zoom too.)
  const sizeOf = (e: ResizeObserverEntry) => e.borderBoxSize?.[0]?.blockSize ?? (e.target as HTMLElement).offsetHeight;
  const seenH = (el: HTMLElement) => parseFloat(getComputedStyle(el).height) || 0;
  // (Its first heights are the observer's first entries, given after the frame's own layout: no
  // read as it starts, in the middle of a view being made, which laid the page out for it. App
  // audit speed M9.)
  let last = -1;
  // What the box adds around its content (its own border and padding, or a margin of the content
  // that stays inside it): kept, so the box eases between its real heights, not its content's.
  let pad = 0;
  let anim: Animation | null = null;
  const ro = new ResizeObserver((es) => {
    let h = last;
    let box = -1;
    for (const e of es) {
      if (e.target === inner) h = sizeOf(e);
      else box = sizeOf(e);
    }
    // (Where it starts: nothing to ease from.)
    if (last < 0) {
      if (h < 0) return;
      last = h;
      if (box >= 0) pad = box - h;
      return;
    }
    if (Math.abs(h - last) < 0.5) {
      // (The box at rest at its own height: what it adds, as it is now.)
      if (box >= 0 && !anim) pad = box - last;
      return;
    }
    const from = anim ? seenH(node) : last + pad;
    if (!anim && box >= 0) pad = box - h;
    last = h;
    anim?.cancel();
    anim = null;
    // Content that is already easing its own height (a card arriving or leaving) is followed
    // as it is, not smoothed a second time. (Known from its transition, never asked of the page:
    // that would work the page's styles out again in the middle of a write.)
    if (reduced() || still?.() || !node.isConnected || movesItself(inner)) return;
    const to = h + pad;
    if (clip) {
      node.style.overflow = "clip";
      node.style.overflowClipMargin = "8px";
    }
    const a = node.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: to > from ? grow : shrink, easing: GLIDE });
    anim = a;
    const done = () => {
      // (Another one took over: it keeps the clip. Interrupted with none after it: let go.)
      if (anim && anim !== a) return;
      if (anim === a) anim = null;
      node.style.overflow = "";
      node.style.overflowClipMargin = "";
    };
    a.onfinish = done;
    a.oncancel = done;
  });
  ro.observe(inner);
  ro.observe(node);
  return {
    destroy() {
      ro.disconnect();
      anim?.cancel();
    },
  };
}

/** A box given a height it may not pass (or let go of it: an open Inbox's share of the board over
 * the Calendar) eases there from the height it had (`from`, read before the change), clipped on
 * the way, instead of being cut or given back in one frame. Its own transition (folding in or
 * out) is left to it. The animation is named "inbox-share", so what waits on it can end it. */
export function easeShare(el: HTMLElement, from: number, duration: number): Animation | null {
  if (reduced() || !el.isConnected || el.getAnimations().some((a) => a.id !== "inbox-share")) return null;
  for (const a of el.getAnimations()) a.cancel();
  const to = el.getBoundingClientRect().height;
  if (Math.abs(to - from) < 1) return null;
  el.style.overflow = "clip";
  const a = el.animate([{ maxHeight: `${from}px` }, { maxHeight: `${to}px` }], { duration, easing: GLIDE });
  a.id = "inbox-share";
  const done = () => void (el.style.overflow = "");
  a.onfinish = done;
  a.oncancel = done;
  return a;
}

/** Something stacked in one grid cell with what replaces it: while it leaves it steps out of
 * the flow (so the box can already ease to the newcomer's size) and fades, folding up a little. */
export function leave(node: Element, { duration = 140, y = -4, scaleY = 1 }: { duration?: number; y?: number; scaleY?: number } = {}) {
  if (reduced()) return { duration: 90, css: (t: number) => `position:absolute;inset:0 0 auto 0;opacity:${t}` };
  return moving(node, {
    duration,
    easing: cubicOut,
    css: (t: number, u: number) =>
      `position:absolute;inset:0 0 auto 0;opacity:${t.toFixed(3)};transform:translateY(${(u * y).toFixed(2)}px)${scaleY === 1 ? "" : ` scaleY(${(1 - u * (1 - scaleY)).toFixed(4)})`}`,
  });
}
/** ...and the newcomer arrives once the old one is mostly gone (never two strong at once). */
export function arrive(node: Element, { delay = 90, duration = 240, y = 4, scaleY = 1 }: { delay?: number; duration?: number; y?: number; scaleY?: number } = {}) {
  if (reduced()) return { delay: Math.min(delay, 60), duration: 120, css: (t: number) => `opacity:${t}` };
  return moving(node, {
    delay,
    duration,
    easing: glide,
    css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateY(${(u * y).toFixed(2)}px)${scaleY === 1 ? "" : ` scaleY(${(1 - u * (1 - scaleY)).toFixed(4)})`}`,
  });
}

/** Something that arrives in a row (a chip, a pill): the room opens sideways (its width and the
 * gap before the next one), then it fades in; it leaves the same way, backwards. */
export function widen(node: Element, { gap = 8, duration = 260, delay = 0 }: { gap?: number; duration?: number; delay?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  const out = opts?.direction === "out";
  const w = (node as HTMLElement).getBoundingClientRect().width;
  if (reduced()) return { duration: out ? 80 : 120, css: (t: number) => `opacity:${t}` };
  return {
    delay: out ? 0 : delay,
    duration: out ? Math.round(duration * 0.8) : duration,
    easing: cubicOut,
    css: (t: number) => {
      const room = Math.min(1, t / 0.6);
      const show = Math.max(0, (t - 0.3) / 0.7);
      return `overflow:hidden;flex-shrink:0;width:${(w * room).toFixed(2)}px;margin-right:${(-gap * (1 - room)).toFixed(2)}px;opacity:${show.toFixed(3)}`;
    },
  };
}

/** A small mark (a dot, a badge, a count) pops in / shrinks away. */
export function blip(_node: Element, { delay = 0, duration = 220 }: { delay?: number; duration?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  const out = opts?.direction === "out";
  if (reduced()) return { duration: out ? 80 : 120, css: (t: number) => `opacity:${t}` };
  return {
    delay: out ? 0 : delay,
    duration: out ? Math.round(duration * 0.7) : duration,
    easing: cubicOut,
    css: (t: number) => `opacity:${Math.min(1, t * 1.6).toFixed(3)};scale:${(0.4 + 0.6 * t).toFixed(4)}`,
  };
}

/** `animate:` for a list whose items keep their size: neighbours glide to their new place
 * (translate only, so text is never stretched). */
export function glideTo(_node: Element, { from, to }: { from: DOMRect; to: DOMRect }, { duration = 260, delay = 0 }: { duration?: number; delay?: number } = {}) {
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if ((!dx && !dy) || reduced()) return { duration: 0 };
  return { delay, duration, easing: glide, css: (_t: number, u: number) => `transform:translate(${(u * dx).toFixed(2)}px,${(u * dy).toFixed(2)}px)` };
}

/** A grid of lines (the Inbox strip's two columns): when a line comes or goes, the others glide
 * to their new cells instead of jumping. A line on its way out (Svelte makes it inert while its
 * own transition plays) steps out of the flow where it is, so the others can already move into
 * its room. Use on the grid itself (position: relative). */
export function gridGlide(grid: HTMLElement) {
  type At = { x: number; y: number };
  // (Their places in the grid's layout, not as seen: a glide under way doesn't count.)
  const where = () => {
    const m = new Map<Element, At>();
    for (const el of grid.children as HTMLCollectionOf<HTMLElement>) if (!el.inert) m.set(el, { x: el.offsetLeft, y: el.offsetTop });
    return m;
  };
  // (The places are first read when the browser has laid the grid out anyway, as it is first
  // seen: reading them as the grid is made would lay the page out once more, for every line of
  // it, just as the strip unfolds.)
  let last: Map<Element, At> | null = null;
  const mo = new MutationObserver((list) => {
    // (Only lines coming, going or leaving count, not what changes inside them.)
    if (!list.some((r) => r.target === grid || (r.target as Element).parentElement === grid)) return;
    last ??= where();
    for (const rec of list) {
      const el = rec.target as HTMLElement;
      if (rec.type !== "attributes" || el.parentElement !== grid) continue;
      if (el.inert && !el.dataset.out) {
        // Out of the flow, where it is seen, as wide as it was.
        const at = last.get(el);
        el.dataset.out = "1";
        el.style.position = "absolute";
        el.style.left = `${at?.x ?? el.offsetLeft}px`;
        el.style.top = `${at?.y ?? el.offsetTop}px`;
        el.style.width = `${el.offsetWidth}px`;
      } else if (!el.inert && el.dataset.out) {
        // (Its way out was called off: back in its place.)
        delete el.dataset.out;
        el.style.position = el.style.left = el.style.top = el.style.width = "";
      }
    }
    const now = where();
    if (!reduced())
      for (const [el, p] of now) {
        const was = last.get(el);
        if (!was) continue;
        const dx = was.x - p.x;
        const dy = was.y - p.y;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        (el as HTMLElement).animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 300, easing: GLIDE });
      }
    last = now;
  });
  // (A line's own `inert` is seen only with the subtree.)
  mo.observe(grid, { childList: true, attributes: true, subtree: true, attributeFilter: ["inert"] });
  // (What moves without a line coming or going, a line growing or the width changing, is taken
  // as it is: nothing glides from an old place.)
  const ro = new ResizeObserver(() => (last = where()));
  ro.observe(grid);
  return {
    destroy() {
      mo.disconnect();
      ro.disconnect();
    },
  };
}

/** A picture fades in once it has loaded (one already in the cache just shows: nothing moves
 * when a note is drawn again). Pair with CSS: `img { opacity: 0 }`, `img.loaded { opacity: 1 }`. */
export function imgFade(node: HTMLImageElement) {
  if (node.complete && node.naturalWidth) {
    node.classList.add("loaded", "instant");
    return {};
  }
  const on = () => node.classList.add("loaded");
  node.addEventListener("load", on, { once: true });
  return { destroy: () => node.removeEventListener("load", on) };
}

/** A mark drawn by hand (a path with pathLength="1": a note's "all done" check): it fades in
 * while its stroke runs from its start to its end, and leaves the same way, backwards, faster. */
export function drawMark(_node: Element, { delay = 0, duration = 620 }: { delay?: number; duration?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  const out = opts?.direction === "out";
  if (reduced()) return { duration: out ? 100 : 140, css: (t: number) => `opacity:${t}` };
  return {
    delay: out ? 0 : delay,
    duration: out ? Math.round(duration * 0.65) : duration,
    easing: cubicInOut,
    css: (t: number) => `opacity:${Math.min(1, t * 2.5).toFixed(3)};stroke-dasharray:1 1;stroke-dashoffset:${(1 - t).toFixed(4)}`,
  };
}

/** A quick fade (markers, hints): `fade` with the app's timing and reduced motion. */
export function fadeQuick(_node: Element, { delay = 0, duration = 140 }: { delay?: number; duration?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  const out = opts?.direction === "out";
  return { delay: out ? 0 : delay, duration: out ? Math.round(duration * 0.75) : duration, css: (t: number) => `opacity:${t.toFixed(3)}` };
}

// ---- Views, dialogs and menus: one family of motion, both ways ----
// Each one leaves the way it came: the same function runs backwards on the way out (Svelte plays
// an outro with t going from 1 to 0), a little faster. Transform and opacity only; reduced motion
// = a short crossfade.

type Move = { x?: number; y?: number; scale?: number; duration?: number; delay?: number };

function move(_node: Element, { x = 0, y = 0, scale = 1, duration = 280, delay = 0 }: Move, opts?: { direction?: "in" | "out" | "both" }) {
  const out = opts?.direction === "out";
  if (reduced()) return { duration: out ? 100 : 140, css: (t: number) => `opacity:${t}` };
  return {
    delay: out ? 0 : delay,
    duration: out ? Math.round(duration * 0.75) : duration,
    easing: cubicOut,
    css: (t: number, u: number) => {
      const s = scale === 1 ? "" : ` scale(${(1 - u * (1 - scale)).toFixed(4)})`;
      return `opacity:${Math.min(1, t * 1.4).toFixed(3)};transform:translate(${(u * x).toFixed(2)}px,${(u * y).toFixed(2)}px)${s}`;
    },
  };
}

/** A full view over the board (Settings, Tidy): comes down a touch and fades in; leaves the same way. */
export const sheet = (n: Element, p: Move = {}, o?: { direction?: "in" | "out" | "both" }) => move(n, { y: -8, duration: 280, ...p }, o);
/** A side panel (Style): slides in from its edge, goes back to it. */
export const side = (n: Element, p: Move = {}, o?: { direction?: "in" | "out" | "both" }) => move(n, { x: 24, duration: 320, ...p }, o);
/** A dialog or a card that opens in place: rises slightly and fades. */
export const rise = (n: Element, p: Move = {}, o?: { direction?: "in" | "out" | "both" }) => move(n, { y: 8, scale: 0.99, duration: 260, ...p }, o);
/** A menu: grows from its anchor (set transform-origin on the menu). */
export const pop = (n: Element, p: Move = {}, o?: { direction?: "in" | "out" | "both" }) => move(n, { y: -4, scale: 0.97, duration: 180, ...p }, o);
/** A popover that takes another's place where it was (a task's menu and its History): the one
 * leaving steps aside and is gone before the other comes in from the side it goes to, so the two
 * are never seen at once (`swap()`: 1 on to it, -1 back; 0: not a swap, a menu's `pop`). Read as
 * it starts, after the card has placed itself (above or below: `motion.y`). */
export function popSwap(node: Element, { motion = {}, swap }: { motion?: Move; swap?: () => number } = {}, o?: { direction?: "in" | "out" | "both" }) {
  return ({ direction }: { direction?: "in" | "out" | "both" } = {}) => {
    const dir = swap?.() ?? 0;
    if (!dir) return pop(node, motion, o);
    const out = direction === "out";
    if (reduced()) return out ? { duration: 80, css: (t: number) => `opacity:${t}` } : { delay: 70, duration: 120, css: (t: number) => `opacity:${t}` };
    if (out) return { duration: 90, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(-dir * u * 10).toFixed(2)}px)` };
    return { delay: 70, duration: 230, easing: glide, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(dir * u * 14).toFixed(2)}px)` };
  };
}
/** A veil or a dimmed backdrop. */
export function veil(_node: Element, { duration = 200 }: { duration?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  return { duration: opts?.direction === "out" ? Math.round(duration * 0.75) : duration, css: (t: number) => `opacity:${t}` };
}

/** Breadcrumb text: the old words leave before the new ones arrive, so the two are never both
 * strong (the weaker one stays under 35 % whenever both show). Both sit in the same grid cell. */
export function crumbOut(_node?: Element) {
  if (reduced()) return { duration: 80, css: (t: number) => `opacity:${t}` };
  return { duration: 120, css: (t: number) => `opacity:${t};transform:translateY(${(-(1 - t) * 5).toFixed(2)}px)` };
}
export function crumbIn(_node?: Element) {
  if (reduced()) return { delay: 80, duration: 100, css: (t: number) => `opacity:${t}` };
  return { delay: 110, duration: 200, easing: cubicOut, css: (t: number) => `opacity:${t};transform:translateY(${((1 - t) * 5).toFixed(2)}px)` };
}

/** While above 0, `card` and `fold` give no motion: `quietly`. */
let quiet = 0;
/** Runs `f` with the rows it makes arriving as they are, with no fold in: a big note's lines made
 * a few a frame below the part in sight (NoteCard, smooth round S9 b) are added, not arriving.
 * `f` makes them at once (`flushSync`). */
export function quietly(f: () => void) {
  quiet++;
  try {
    f();
  } finally {
    quiet--;
  }
}

/** A card that sits in the column above the board (Now card, look back, a banner): it fades and
 * lifts, and the room it takes opens and closes with it, so the board below glides instead of
 * jumping when it goes. Also rows, sections and lines that appear in place. `room` = the part
 * of the time the room takes to open (1 = all of it, like a fold), `show` = when the content
 * starts to show, `gap` = the flex/grid gap before it in its list (closed with it). */
export function card(
  node: Element,
  { y = -6, duration = 320, room: roomPart = 0.55, show: showFrom = 0.35, gap = 0 }: { y?: number; duration?: number; room?: number; show?: number; gap?: number } = {},
  opts?: { direction?: "in" | "out" | "both" },
) {
  // (Made a few at a time out of sight, a big note's lines: they arrive as they are.)
  if (quiet) return { duration: 0 };
  const out = opts?.direction === "out";
  // (Reduced motion only fades: nothing to measure.)
  if (reduced()) return { duration: out ? 100 : 140, css: (t: number) => `opacity:${t}` };
  // (Measured once the page is written: Svelte asks for it a moment later, after all of this
  // change is in. Read as the change was being made, it laid the board out once for the read and
  // again for the rest: 12 ms on a note's fold, 47 ms on a big board, at a slow CPU. App audit
  // speed H3, fixer F.)
  // (Once: turned back halfway, it goes on with the same sizes, never the half-open ones.)
  moving(node, { duration });
  let sized: ReturnType<typeof measured> | null = null;
  return () => (sized ??= measured(node, out, { y, duration, roomPart, showFrom, gap }));
}
function measured(node: Element, out: boolean, { y, duration, roomPart, showFrom, gap }: { y: number; duration: number; roomPart: number; showFrom: number; gap: number }) {
  const cs = getComputedStyle(node);
  const h = parseFloat(cs.height);
  const mt = parseFloat(cs.marginTop);
  const mb = parseFloat(cs.marginBottom);
  const pt = parseFloat(cs.paddingTop);
  const pb = parseFloat(cs.paddingBottom);
  const bt = parseFloat(cs.borderTopWidth);
  const bb = parseFloat(cs.borderBottomWidth);
  return moving(node, {
    duration: out ? Math.round(duration * 0.8) : duration,
    easing: cubicOut,
    css: (t: number, u: number) => {
      // The room opens in the first part (in) / closes in the last part (out); the card fades
      // and lifts over the rest, so it never shows squashed.
      const room = Math.min(1, t / roomPart);
      const show = Math.max(0, (t - showFrom) / (1 - showFrom));
      // (Its least height goes with it: one of its own would hold it open, and none would let a
      // full column, the Style panel's, squash it as it opens.)
      return (
        `overflow:clip;min-height:${(h * room).toFixed(2)}px;height:${(h * room).toFixed(2)}px;margin-top:${(mt * room - gap * (1 - room)).toFixed(2)}px;margin-bottom:${(mb * room).toFixed(2)}px;` +
        `padding-top:${(pt * room).toFixed(2)}px;padding-bottom:${(pb * room).toFixed(2)}px;border-top-width:${(bt * room).toFixed(2)}px;border-bottom-width:${(bb * room).toFixed(2)}px;` +
        `opacity:${show.toFixed(3)};transform:translateY(${(u * y).toFixed(2)}px)`
      );
    },
  });
}

/** A row, a line or a section that appears in place (a task, a step, a link card, a settings
 * line): its room opens over most of the time while it fades in, so neighbours glide; it folds
 * away the same way. */
export const fold = (n: Element, p: { y?: number; duration?: number; room?: number; show?: number; gap?: number } = {}, o?: { direction?: "in" | "out" | "both" }) =>
  card(n, { y: -4, duration: 280, room: 0.85, show: 0.25, ...p }, o);

/** What a transition gives (`fold`, `veil`…), once its sizes are read. */
export interface Played {
  delay?: number;
  duration?: number;
  easing?: (t: number) => number;
  css?: (t: number, u: number) => string;
}
/** One frame of a transition's `css` for `element.animate` ("margin-top:2px" → marginTop). */
export function cssFrame(css: string): Keyframe {
  const frame: Keyframe = {};
  for (const part of css.split(";")) {
    const at = part.indexOf(":");
    if (at < 0) continue;
    const prop = part.slice(0, at).trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    if (prop) frame[prop] = part.slice(at + 1).trim();
  }
  return frame;
}
/** The frames Svelte plays for a transition from `from` to `to` (1 in, 0 out): its `css` 60
 * times a second, eased, over its duration times the way left (pure, for tests). */
export function playedFrames({ duration = 0, easing = (t: number) => t, css }: Played, to: 0 | 1, from: number): { ms: number; frames: Keyframe[] } {
  const delta = to - from;
  const ms = duration * Math.abs(delta);
  if (!css || ms <= 0) return { ms: 0, frames: [] };
  const n = Math.ceil(ms / (1000 / 60));
  const frames: Keyframe[] = [];
  for (let i = 0; i <= n; i++) {
    const t = from + delta * easing(i / n);
    frames.push(cssFrame(css(t, 1 - t)));
  }
  return { ms, frames };
}
/** A run of `replay`: where it is (t, 0 shut to 1 open), and a way to stop it there. */
export interface Replay {
  t(): number;
  cancel(): void;
}
/** A transition played on an element that stays on the page (a folded note's body, kept: smooth
 * round, S9 a), with the frames Svelte would play for it; from `from` (where a run turned back
 * was), to `to`. Its last frame holds until `end` has set the element as it stays (shut, or
 * open), then lets go, in the same task: nothing in between is ever drawn. It says so as Svelte's
 * own do (`introstart` / `outrostart`, then `introend` / `outroend`): the board follows a note
 * easing its height by them (lib/movingIn.ts). */
export function replay(node: Element, played: Played, to: 0 | 1, from: number, end: () => void): Replay {
  const { ms, frames } = playedFrames(played, to, from);
  const easing = played.easing ?? ((t: number) => t);
  const delay = played.delay ?? 0;
  const way = to ? "intro" : "outro";
  if (!ms) {
    end();
    return { t: () => to, cancel() {} };
  }
  const a = node.animate(frames, { duration: ms, delay, fill: "forwards" });
  node.dispatchEvent(new CustomEvent(`${way}start`));
  let over = false;
  a.onfinish = () => {
    over = true;
    node.dispatchEvent(new CustomEvent(`${way}end`));
    end();
    a.cancel();
  };
  return {
    t: () => (over ? to : from + (to - from) * easing(Math.min(1, Math.max(0, (Number(a.currentTime ?? 0) - delay) / ms)))),
    cancel() {
      a.onfinish = null;
      a.cancel();
    },
  };
}

// ---- The quick tour ----

/** A step of a walk-through: the old words slide out the way you are going and are mostly gone
 * before the new ones slide in from the other side (never two strong at once). Going back runs
 * it the other way. `dir`: 1 forward, -1 back. Both sit in one grid cell. */
export function stepOut(_node: Element, { dir = 1 }: { dir?: number } = {}) {
  if (reduced()) return { duration: 90, css: (t: number) => `position:absolute;inset:0 0 auto 0;opacity:${t}` };
  return { duration: 150, easing: cubicOut, css: (t: number, u: number) => `position:absolute;inset:0 0 auto 0;opacity:${t.toFixed(3)};transform:translateX(${(-dir * u * 18).toFixed(2)}px)` };
}
export function stepIn(_node: Element, { dir = 1 }: { dir?: number } = {}) {
  if (reduced()) return { delay: 60, duration: 140, css: (t: number) => `opacity:${t}` };
  return { delay: 110, duration: 300, easing: glide, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(dir * u * 22).toFixed(2)}px)` };
}

// ---- Boards and folders ----

/** The board's content between places: going deeper (`dir` 1) the old content slides a little
 * to the left and fades, and is mostly gone before the new one comes in from the right; going up
 * (-1), the other way. Both sit in one grid cell. */
export function placeOut(_node: Element, { dir = 1 }: { dir?: number } = {}) {
  if (reduced()) return { duration: 90, css: (t: number) => `opacity:${t}` };
  return { duration: 170, easing: cubicOut, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(-dir * u * 26).toFixed(2)}px)` };
}
/** A move between places, whole: the old one slides out (170 ms) as the new one slides in (from
 * 120 ms to 440 ms). The board's look crossfades across all of it (BoardBackground.svelte). */
export const MOVE_MS = 440;
export function placeIn(_node: Element, { dir = 1 }: { dir?: number } = {}) {
  if (reduced()) return { delay: 60, duration: 140, css: (t: number) => `opacity:${t}` };
  return { delay: 120, duration: 320, easing: glide, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(dir * u * 32).toFixed(2)}px)` };
}

/** The tree's room at the board's left, opening (the board pushed aside as it goes) and closing
 * the same way back. */
export function pushRoom(_node: Element, { width = 256, duration = 340 }: { width?: number; duration?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  if (reduced()) return { duration: 0 };
  const out = opts?.direction === "out";
  return { duration: out ? Math.round(duration * 0.85) : duration, easing: out ? cubicInOut : glide, css: (t: number) => `width:${(width * t).toFixed(2)}px` };
}

/** The tree over the board (no room to push it): it slides in from the board's left edge, whole,
 * and back out the same way. */
export function drawer(_node: Element, { duration = 300 }: { duration?: number } = {}, opts?: { direction?: "in" | "out" | "both" }) {
  const out = opts?.direction === "out";
  if (reduced()) return { duration: out ? 100 : 140, css: (t: number) => `opacity:${t}` };
  return { duration: out ? Math.round(duration * 0.8) : duration, easing: out ? cubicInOut : glide, css: (_t: number, u: number) => `transform:translateX(${(-u * 100).toFixed(3)}%)` };
}

export interface Box4 {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Partway from one box to another (p from 0 to 1). */
export const between = (a: Box4, b: Box4, p: number): Box4 => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p });

// ---- Settings' pages (Settings.svelte) ----
// Kept screens (A's list, each page) moved with `replayHeld`: each move's in and out start
// together, and one turned back goes on from where it is seen (`Replay.t()`). Each pair below
// draws one screen the same way both ways, so turning back never jumps: `pushIn` going on and
// `pushOut({ back })` are the page's own track, `pushOut` going on and `pushIn({ back })` the
// one it covers.

/** A's slide (also a page ↔ All keys in B), 280 ms: the coming screen slides in from the right,
 * whole, over the one it leaves, which moves a third of the way left and fades. Back: the page
 * slides out to the right while the one under it comes back from the left. Reduced motion: a
 * 140 ms fade, nothing moves. */
export const PUSH_MS = 280;
export function pushIn(_node?: Element, { back = false }: { back?: boolean } = {}): Played {
  if (reduced()) return { duration: 140, css: (t: number) => `opacity:${t.toFixed(3)}` };
  return back ? pushUnder() : pushTop();
}
export function pushOut(_node?: Element, { back = false }: { back?: boolean } = {}): Played {
  if (reduced()) return { duration: 140, css: (t: number) => `opacity:${t.toFixed(3)}` };
  return back ? pushTop() : pushUnder();
}
/** (The screen on top: in from 100 %, out to 100 %.) */
const pushTop = (): Played => ({ duration: PUSH_MS, easing: glide, css: (_t: number, u: number) => `transform:translateX(${(u * 100).toFixed(3)}%)` });
/** (The screen under it: out to -30 % fading, back from there.) */
const pushUnder = (): Played => ({ duration: PUSH_MS, easing: glide, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(-u * 30).toFixed(3)}%)` });

/** B's drift between two pages of the column (`dir` 1 going down it): the old page fades and
 * rises a little (140 ms) as the new one comes from a little below, from 60 ms (240 ms): never a
 * moment of bare ground between them (from 90 ms, the two summed under 0.2 for three
 * frames). Played on the same page both ways (in with `dir`, out with `-dir` is the same track). Reduced motion:
 * 140 ms fades, nothing moves. */
export function driftOut(_node?: Element, { dir = 1 }: { dir?: number } = {}): Played {
  if (reduced()) return { duration: 140, css: (t: number) => `opacity:${t.toFixed(3)}` };
  return { duration: 140, easing: cubicOut, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateY(${(-dir * u * 10).toFixed(2)}px)` };
}
export function driftIn(_node?: Element, { dir = 1 }: { dir?: number } = {}): Played {
  if (reduced()) return { duration: 140, css: (t: number) => `opacity:${t.toFixed(3)}` };
  return { delay: 60, duration: 240, easing: glide, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateY(${(dir * u * 10).toFixed(2)}px)` };
}

/** The dip: what changes all at once under a still header (Settings crossing 860 px, the search
 * coming and going) fades out (90 ms), changes, and comes back (160 ms). Reduced motion: no fade
 * out, a 100 ms fade in. */
export function dipOut(_node?: Element): Played {
  if (reduced()) return { duration: 0 };
  return { duration: 90, css: (t: number) => `opacity:${t.toFixed(3)}` };
}
export function dipIn(_node?: Element): Played {
  if (reduced()) return { duration: 100, css: (t: number) => `opacity:${t.toFixed(3)}` };
  return { duration: 160, easing: cubicOut, css: (t: number) => `opacity:${t.toFixed(3)}` };
}

/** `replay`, held at its first frame through its delay too (a screen coming in after a moment is
 * never seen as it stays before it), and with a way to end it at once where it goes (`finish`:
 * its `end` runs). The delay only counts from rest: turned back, it goes on at once. */
export interface HeldReplay extends Replay {
  finish(): void;
}
export function replayHeld(node: Element, played: Played, to: 0 | 1, from: number, end: () => void): HeldReplay {
  const fromRest = from === (to ? 0 : 1);
  const { ms, frames } = playedFrames(played, to, from);
  const easing = played.easing ?? ((t: number) => t);
  const delay = fromRest ? (played.delay ?? 0) : 0;
  let ended = false;
  const done = () => {
    if (ended) return;
    ended = true;
    end();
  };
  if (!ms) {
    done();
    return { t: () => to, cancel() {}, finish() {} };
  }
  const a = node.animate(frames, { duration: ms, delay, fill: "both" });
  a.onfinish = () => {
    done();
    a.cancel();
  };
  return {
    t: () => (ended ? to : from + (to - from) * easing(Math.min(1, Math.max(0, (Number(a.currentTime ?? 0) - delay) / ms)))),
    cancel() {
      a.onfinish = null;
      a.cancel();
    },
    finish() {
      a.onfinish = null;
      a.cancel();
      done();
    },
  };
}
