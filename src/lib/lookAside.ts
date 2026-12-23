// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A change of look (light or dark, a style, a theme, a colour) restyles everything drawn, in
// one frame: every colour comes from the page's root. Its crossfade (look.svelte.ts, View
// Transitions) restyles it all twice more: the browser restyles the whole page as it keeps the
// old frame and again as it lets the crossfade go. On a big board most of what is drawn is out
// of sight: the lines of a long note below the window's edge, the notes of the other columns
// further down, the Calendar kept ready. Smoothness round S16 (G7).
//
// So, just before a change of look, the parts out of sight are set aside: each one gets
// `content-visibility` with its own size (`contain-intrinsic-size`, to the 64th of a pixel the
// browser lays out in), and the browser leaves its insides alone. The change and its crossfade
// restyle only what can be seen. Once the crossfade has played, they're let back in, a few at a
// time in idle moments (not while something moves on screen), the nearest first: then the page
// is exactly as it was, in its new look.
//
// The rules (each one keeps what shows from ever moving or showing differently):
// - Only parts wholly out of the window, with room (`ROOM`): no shadow, ring or mark of one
//   reaches into sight while its drawing is held.
// - Only boxes that keep their size and place on their own (a block, a flex or grid box, a list
//   item; not inline, sticky, fixed, a scroll box or SVG; not a block whose first or last child's
//   margin reaches out through it), not one already skipped (Board's far notes, a folded note's
//   lines), not one holding the keyboard.
// - Checked in the frame after (`check`), before the change is made: each part, and the box around
//   it, must sit exactly where it sat in the box around it, and keep its size (`same`, `inBox`); a
//   part that moved is put back and never set aside again, the parts beside it (in a box that
//   moved) put back for this change only. Measured in the box around it, not on screen: a scroll
//   under way, or everything gliding together (a note, a panel sliding), moves nothing.
// - The parts near the window (within `NEAR` of a screen) are `hidden` while the crossfade plays:
//   with `auto` the browser would draw them anyway (it draws what is within half a screen of the
//   view), and they are most of the cost on a wide window. The ones further are `auto`. The
//   nearest are let back in first, so within a moment of the crossfade they are all back. Until
//   then, the first sign of a move (a wheel, a scroll, a key, a press) turns every `hidden` one
//   into `auto`: the browser draws a part as soon as it nears the view, the keyboard reaches into
//   it; and while the page is scrolled, those about to show are put back in each frame (`chase`). (Call: while a change is made and let back in, screen readers don't see the parts out of
//   sight, the `hidden` ones nor the `auto` ones (a skipped part isn't in the accessibility tree):
//   about a second at rest, the time the drain takes. Everything is in the tree again once it has
//   run. Smoothness wins, as for the covering views' `inert`; the owner's call on screen readers
//   and `content-visibility`, breakage fix round.)
// - Never while the page is coming in (`pageInPlace`: the docked panel slides in from off the
//   window) nor under something gliding (a part out of sight only because a box around it is
//   still on its way can't be trusted), and any `hidden` part that comes within `ROOM` of the
//   window anyway (a view or a page sliding in) is put back in that frame, before it is drawn
//   (`rescue`). Breakage fix round, looks H1.

/** Room around the window (px): a part set aside is at least this far out of sight. */
export const ROOM = 24;
/** A part with no element two levels down and fewer children than this isn't worth setting
 * aside. */
export const WORTH = 6;
/** A part with more elements than this is set aside piece by piece (its children): one piece
 * let back in at a time fits an idle moment. */
export const BIG = 240;
/** Within this many screens of the window: `hidden` while the change plays (see above). */
export const NEAR = 1;
/** Let back in per idle moment: about this many elements at first, then what fits. */
export const FIRST_BATCH = 100;
/** Spare time an idle moment needs for a batch (ms). */
export const BATCH_ROOM = 10;
/** A box in sight at least this tall (px) is looked into for parts out of sight. */
export const LOOK_INTO = 96;

export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

/** Wholly out of the window (`w` × `h`), by at least `room`. */
export function outOfSight(r: Box, w: number, h: number, room = ROOM): boolean {
  return r.bottom < -room || r.top > h + room || r.right < -room || r.left > w + room;
}

/** Reaches past an edge of the window. */
export function pastEdge(r: Box, w: number, h: number): boolean {
  return r.top < 0 || r.bottom > h || r.left < 0 || r.right > w;
}

/** How far out of the window it is (px; 0 in sight): the nearest are let back in first. */
export function distance(r: Box, w: number, h: number): number {
  const dy = r.top > h ? r.top - h : r.bottom < 0 ? -r.bottom : 0;
  const dx = r.left > w ? r.left - w : r.right < 0 ? -r.right : 0;
  return Math.max(dx, dy);
}

/** What `getComputedStyle` gives that matters here (as `getComputedStyle` gives it). */
export interface Styled {
  display: string;
  position: string;
  contentVisibility?: string;
  overflowX: string;
  overflowY: string;
  paddingLeft: string;
  paddingRight: string;
  paddingTop: string;
  paddingBottom: string;
  borderLeftWidth: string;
  borderRightWidth: string;
  borderTopWidth: string;
  borderBottomWidth: string;
  marginTop: string;
  marginBottom: string;
}

/** The same, read once (each property read of a live style is a lookup of its own). */
export interface Read {
  display: string;
  position: string;
  cv: string;
  scrolls: boolean;
  /** Padding and border, each side. */
  top: number;
  bottom: number;
  left: number;
  right: number;
  marginTop: number;
  marginBottom: number;
}

const SCROLLS = new Set(["auto", "scroll", "hidden"]);

export function read(s: Styled): Read {
  const n = (v: string) => parseFloat(v) || 0;
  return {
    display: s.display,
    position: s.position,
    cv: s.contentVisibility ?? "visible",
    scrolls: SCROLLS.has(s.overflowX) || SCROLLS.has(s.overflowY),
    top: n(s.paddingTop) + n(s.borderTopWidth),
    bottom: n(s.paddingBottom) + n(s.borderBottomWidth),
    left: n(s.paddingLeft) + n(s.borderLeftWidth),
    right: n(s.paddingRight) + n(s.borderRightWidth),
    marginTop: n(s.marginTop),
    marginBottom: n(s.marginBottom),
  };
}

const KEEPS = new Set(["block", "flow-root", "flex", "grid", "list-item"]);

/** A box that can be set aside without anything around it moving: one that keeps its size and
 * place on its own, not already skipped, not a scroll box. */
export function canSetAside(s: Read): boolean {
  if (!KEEPS.has(s.display)) return false;
  if (s.position === "fixed" || s.position === "sticky") return false;
  if (s.cv !== "visible") return false;
  return !s.scrolls;
}

/** A block whose first or last child's margin reaches out through it (no padding or border
 * between them): set aside, it would hold that margin in (it lays out on its own then), and
 * everything after it would move. */
export function marginsThrough(s: Read, first: Read | null, last: Read | null): boolean {
  if (s.display !== "block" && s.display !== "list-item") return false;
  if (first && s.top === 0 && first.marginTop !== 0) return true;
  if (last && s.bottom === 0 && last.marginBottom !== 0) return true;
  return false;
}

/** Its content box (what `contain-intrinsic-size` gives a box set aside), from its box on screen
 * `r` (exact: the browser lays out in 64ths of a pixel, which the computed width and height
 * round) and `zoom`, the CSS zoom it is drawn at (the board's note size). */
export function contentSize(s: Read, r: Box, zoom = 1): { w: number; h: number } {
  const z = zoom > 0 ? zoom : 1;
  // (Zoomed, a hair more than the size: the browser cuts what it lays out down to its 64ths;
  // the check gives it the rest.)
  const hair = z === 1 ? 0 : 1 / 256;
  return {
    w: Math.max(0, (r.width + hair) / z - s.left - s.right),
    h: Math.max(0, (r.height + hair) / z - s.top - s.bottom),
  };
}

/** The same place and size (to a hundredth of a pixel). */
export function same(a: Box, b: Box): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) < 0.01;
  return near(a.top, b.top) && near(a.left, b.left) && near(a.width, b.width) && near(a.height, b.height);
}

/** Box `r` as it sits in the box around it (`up`, on screen; `scroll`: how far that box has
 * scrolled its insides): its offset there and its size. A scroll, or a move of everything around
 * it together (a transform: a note gliding, a panel sliding), leaves it as it is; a change of
 * layout (its size, its place in its box) doesn't. Smoothness round, last fixes (looks M1). */
export function inBox(r: Box, up: Box | null, scroll = { top: 0, left: 0 }): Box {
  if (!up) return r;
  const top = r.top - up.top + scroll.top;
  const left = r.left - up.left + scroll.left;
  return { top, left, width: r.width, height: r.height, bottom: top + r.height, right: left + r.width };
}

/** How a part is set aside: `hidden` near the window, `auto` further (see above). */
export function howFar(d: number, h: number): "hidden" | "auto" {
  return d < h * NEAR ? "hidden" : "auto";
}

/** The order parts are let back in, and how many at a time: nearest first, about `budget`
 * elements a batch (a part bigger than that goes alone). */
export function batches<T extends { n: number; d: number }>(parts: T[], budget: number): T[][] {
  const sorted = [...parts].sort((a, b) => a.d - b.d);
  const out: T[][] = [];
  let cur: T[] = [];
  let size = 0;
  for (const p of sorted) {
    if (cur.length && size + p.n > budget) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(p);
    size += p.n;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** The next batch's size: what `n` elements in `took` ms say this machine draws in
 * `BATCH_ROOM` ms, less what drawing it on screen takes after (between 40 and 250). */
export function nextBudget(n: number, took: number): number {
  return Math.max(40, Math.min(250, Math.round(((n / Math.max(took, 0.1)) * BATCH_ROOM) / 2)));
}

// ---- The page ----

/** What it needs of an element (an HTMLElement in the app; a stand-in in the tests). */
export interface Part {
  readonly firstElementChild: Part | null;
  readonly lastElementChild: Part | null;
  readonly nextElementSibling: Part | null;
  readonly parentElement: Part | null;
  readonly namespaceURI: string | null;
  readonly tagName: string;
  readonly className: unknown;
  readonly isConnected: boolean;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly scrollTop?: number;
  readonly scrollLeft?: number;
  readonly currentCSSZoom?: number;
  readonly style: {
    getPropertyValue(p: string): string;
    setProperty(p: string, v: string): void;
    removeProperty(p: string): string;
    readonly length: number;
    item(i: number): string;
  };
  getBoundingClientRect(): Box;
  getElementsByTagName(t: string): { length: number };
  contains(other: unknown): boolean;
}

/** Worth setting aside: more than a few elements inside (a line, a group, a page; not a lone
 * icon or a word). */
export function worth(el: Part): boolean {
  const first = el.firstElementChild;
  if (!first) return false;
  if (first.firstElementChild) return true;
  let n = 0;
  for (let c: Part | null = first; c; c = c.nextElementSibling) if (++n >= WORTH) return true;
  return false;
}

export interface Found {
  el: Part;
  r: Box;
  s: Read;
  /** Its elements. */
  n: number;
}

const HTML = "http://www.w3.org/1999/xhtml";

/** The inline style properties `read` gives a part (an element's own style may change them). */
const MATTERS = /^(display|position|content-visibility|overflow|padding|margin|border-.*width)/;

/** What an element's own style says of them: the key of its kind. (Only those: the board's notes
 * each have their own `transform`, which made each one a kind of its own, its style read in full.
 * Smoothness round, last fixes.) */
export function ownStyle(s: Part["style"]): string {
  let key = "";
  for (let i = 0, n = s.length; i < n; i++) {
    const p = s.item(i);
    if (MATTERS.test(p)) key += `${p}:${s.getPropertyValue(p)};`;
  }
  return key;
}

/** The parts out of sight under `top` worth setting aside. Every box in sight big enough to
 * hold something (a part of it may scroll or reach out of the window anywhere down), or reaching
 * past an edge, is looked into; one out of sight is set aside whole (piece by piece when big),
 * or looked into when it can't be. Styles are read once per kind of element (its tag, classes,
 * what its own style says of them, `ownStyle`, and its parent's classes): the lines of a note
 * are alike. (A kind read wrong is caught by the check.) */
export function findAside(top: Part, w: number, h: number, css: (el: Part) => Styled, focused: unknown, skip: (el: Part) => boolean = () => false): Found[] {
  const found: Found[] = [];
  const kinds = new Map<string, Read>();
  const readOf = (el: Part): Read => {
    const cls = (e: Part | null) => (e && typeof e.className === "string" ? e.className : "");
    const key = `${el.tagName}|${cls(el)}|${ownStyle(el.style)}|${cls(el.parentElement)}`;
    let s = kinds.get(key);
    if (!s) kinds.set(key, (s = read(css(el))));
    return s;
  };
  const stack: Part[] = [top];
  while (stack.length) {
    const el = stack.pop()!;
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (c.namespaceURI !== HTML || !c.firstElementChild || skip(c)) continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        // (No box: hidden, or `display: contents` with boxes of its own inside.)
        if (readOf(c).display === "contents") stack.push(c);
        continue;
      }
      if (!outOfSight(r, w, h)) {
        // (A small box wholly in sight, a line, a button, holds nothing far: not looked into.)
        if (r.height >= LOOK_INTO || pastEdge(r, w, h) || c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1) stack.push(c);
        continue;
      }
      if (focused != null && c.contains(focused)) continue;
      const s = readOf(c);
      // (Already skipped by the browser: left as it is, and never looked into: a look inside
      // would make the browser draw it. Read for this one: a class or an attribute may skip it.)
      if ((css(c).contentVisibility ?? "visible") !== "visible") continue;
      if (canSetAside(s) && r.height > 0 && !marginsThrough(s, c.firstElementChild && readOf(c.firstElementChild), c.lastElementChild && readOf(c.lastElementChild))) {
        const n = c.getElementsByTagName("*").length;
        // (Big: its pieces, each let back in on its own later.)
        if (n > BIG && worth(c.firstElementChild!) && c.firstElementChild!.nextElementSibling) stack.push(c);
        else if (n >= WORTH || worth(c)) found.push({ el: c, r, s, n });
      } else if (s.display === "contents" || KEEPS.has(s.display)) stack.push(c);
    }
  }
  return found;
}

interface Aside {
  el: Part;
  /** Its elements (for the batches). */
  n: number;
  /** How far out of sight it is. */
  d: number;
  /** What was written, to take back only that (someone else may have written there since). */
  cv: string;
  cis: string;
  /** What was there before. */
  wasCv: string;
  wasCis: string;
}

const CV = "content-visibility";
const CIS = "contain-intrinsic-size";

const aside = new Map<Part, Aside>();
let holds = 0;
let draining = false;
/** Parts that moved when set aside once: never again. */
let unsafe = new WeakSet<Part>();
/** The page is where it shows (App: the panel shown). Until then nothing is set aside. */
let inPlace = false;
/** Parts the drain has let back in: their own colour transitions, out of sight, aren't "something
 * moving on screen" (`moving`). */
let drained = new WeakSet<object>();

/** Says whether the page is where it shows (App: the panel shown, or on its way in under its own
 * slide, which `gliding` sees). Not yet, or hidden again: a change of look sets nothing aside. At
 * start the docked panel waits off the window for its slide; the saved light or dark mode, applied
 * then, set aside every part of it (all "out of sight"), and it slid in with its header, capture
 * line and Now card drawn empty, the capture line unable to take the keyboard. Breakage fix
 * round, looks H1. */
export function pageInPlace(on: boolean) {
  inPlace = on;
}

/** The elements gliding now (a transition or an animation that ends, on an element itself, not a
 * pseudo-element: a crossfade's own layers move nothing). A part under one is out of sight maybe
 * only for now: never set aside (looks H1). */
function gliding(): Element[] {
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") return [];
  const out: Element[] = [];
  for (const a of document.getAnimations()) {
    if (a.playState !== "running") continue;
    const fx = a.effect as KeyframeEffect | null;
    const end = fx?.getComputedTiming().endTime;
    if (typeof end !== "number" || !Number.isFinite(end) || !fx?.target || fx.pseudoElement) continue;
    out.push(fx.target);
  }
  return out;
}

/** Every `hidden` part come within `ROOM` of the window (a view or a page sliding in, a transform
 * the check doesn't see by design: `inBox`) put back at once, in the frame, before it is drawn.
 * Looked at each frame while any is `hidden` (they are few: within a screen of the window). A
 * part made `auto` is drawn by the browser as it nears the view. Breakage fix round, looks H1. */
let rescuing = false;
function rescue() {
  if (rescuing || typeof requestAnimationFrame !== "function") return;
  rescuing = true;
  const look = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const near: Aside[] = [];
    let left = 0;
    for (const a of aside.values()) {
      if (a.cv !== "hidden" || !a.el.isConnected || a.el.style.getPropertyValue(CV) !== a.cv) continue;
      if (outOfSight(a.el.getBoundingClientRect(), w, h)) left++;
      else near.push(a);
    }
    for (const a of near) putBack(a);
    if (!left) rescuing = false;
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function putBack(a: Aside) {
  aside.delete(a.el);
  if (!a.el.isConnected) return;
  // (Only what was written here; what someone wrote since stays.)
  if (a.el.style.getPropertyValue(CV) === a.cv) {
    if (a.wasCv) a.el.style.setProperty(CV, a.wasCv);
    else a.el.style.removeProperty(CV);
  }
  if (a.el.style.getPropertyValue(CIS) === a.cis) {
    if (a.wasCis) a.el.style.setProperty(CIS, a.wasCis);
    else a.el.style.removeProperty(CIS);
  }
}

/** Where each box sits in the box around it (`inBox`), each box read on screen once (`seen`: those
 * read already). */
function placer(seen = new Map<Part, Box>()): (el: Part) => Box {
  const rect = (e: Part) => {
    let r = seen.get(e);
    if (!r) seen.set(e, (r = e.getBoundingClientRect()));
    return r;
  };
  const root = typeof document === "undefined" ? null : document.scrollingElement;
  const scrolls = new Map<Part, { top: number; left: number } | undefined>();
  // (The page's own scroll moves the root's box with all that is in it: nothing to add back.)
  const scrollOf = (up: Part) => {
    if (!scrolls.has(up)) scrolls.set(up, up === (root as unknown) ? undefined : { top: up.scrollTop ?? 0, left: up.scrollLeft ?? 0 });
    return scrolls.get(up);
  };
  return (el) => {
    const up = el.parentElement;
    if (!up) return rect(el);
    return inBox(rect(el), rect(up), scrollOf(up));
  };
}

/** The first sign of a move: every part `hidden` becomes `auto` (drawn as it nears the view).
 * (A wheel once woke only those on the side it scrolls to, but the scroll that follows every
 * wheel woke the rest in the next frame: the rule did nothing, and is gone. Breakage fix round,
 * looks L5.) */
function wake() {
  for (const a of aside.values()) {
    if (a.cv !== "hidden" || !a.el.isConnected || a.el.style.getPropertyValue(CV) !== a.cv) continue;
    a.el.style.setProperty(CV, "auto");
    a.cv = a.el.style.getPropertyValue(CV);
  }
  chase();
}
/** While the page is scrolled, in each frame before it is drawn: every part come within `AHEAD` screens
 * of the window put back. The browser draws an `auto` one a frame after it nears, half a screen or so
 * around: End, just after a change of look, went several screens a frame down a board with nothing on it. */
const AHEAD = 1.5;
const CHASE_REST = 12;
let chasing = 0;
let rested = 0;
function chase() {
  rested = 0;
  if (chasing || typeof requestAnimationFrame !== "function") return;
  const look = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const near = [...aside.values()].filter((a) => a.el.isConnected && distance(a.el.getBoundingClientRect(), w, h) < h * AHEAD);
    for (const a of near) {
      putBack(a);
      drained.add(a.el);
    }
    chasing = aside.size && ++rested < CHASE_REST ? requestAnimationFrame(look) : 0;
  };
  chasing = requestAnimationFrame(look);
}
const WAKES = ["wheel", "scroll", "keydown", "pointerdown", "touchstart"] as const;
let listening = false;
function listen(on: boolean) {
  if (on === listening || typeof window === "undefined") return;
  listening = on;
  const opts = { capture: true, passive: true } as const;
  for (const type of WAKES) (on ? window.addEventListener : window.removeEventListener)(type, wake, opts);
}

/** A change of look's parts set aside: `check` in the frame after (once the browser has laid
 * them out), then `release` once the change has been made and played. */
export interface AsideTurn {
  check(): void;
  release(): void;
}

/** Sets aside the parts of the page out of sight, for a change of look about to be made (and
 * its crossfade). Only reads, then writes: the browser lays them out with the next frame, and
 * `check` (called then) makes sure nothing else moved. `release` once the change has been made
 * and played: the parts are then let back in, in idle moments. Turns may overlap: they're let
 * back in after the last one. */
export function setAside(top: Part | null = typeof document === "undefined" ? null : (document.body as unknown as Part)): AsideTurn {
  holds++;
  let released = false;
  let checked = false;
  type Made = Aside & { r: Box; z: number; cw: number; ch: number };
  let made: Made[] = [];
  // (For the check: each part set aside and the box around it, where they were in the box around
  // each, `inBox`.)
  const looked = new Map<Part, Box>();
  const size = (a: Made) => {
    a.el.style.setProperty(CIS, `auto ${a.cw}px auto ${a.ch}px`);
    // (Read back as the browser wrote it, to know it again when letting it back in.)
    a.cis = a.el.style.getPropertyValue(CIS);
  };
  // The check: each one, and the box around it, exactly where it was. (A box keeping its place
  // and size moves nothing beside it: only boxes laid out as blocks, flex or grid boxes are set
  // aside, never inline ones.) Zoomed (a note size other than Normal), the browser rounds the
  // size given to its 64ths of a pixel its own way: a part a 64th off is given the difference,
  // and looked at again.
  const checkMade = () => {
    let moved = new Set<Part>();
    let live = made;
    for (let turn = 0; turn < 5 && live.length; turn++) {
      moved = new Set<Part>();
      const now = new Map<Part, Box>();
      const where = placer();
      for (const [el, r] of looked) {
        if (!el.isConnected) continue;
        const q = where(el);
        now.set(el, q);
        if (!same(q, r)) moved.add(el);
      }
      if (!moved.size || turn === 4) break;
      // (Twice at most: a part off by a little is given the difference.)
      let off = 0;
      if (turn < 2)
        for (const a of live) {
          const q = now.get(a.el);
          if (!q) continue;
          const dw = a.r.width - q.width;
          const dh = a.r.height - q.height;
          if (Math.abs(dw) < 0.01 && Math.abs(dh) < 0.01) continue;
          // (A size given in its own units: the zoom it is drawn at.)
          a.cw = Math.max(0, a.cw + dw / a.z);
          a.ch = Math.max(0, a.ch + dh / a.z);
          off++;
        }
      if (off) {
        for (const a of live) size(a);
        continue;
      }
      // Something moved that a size can't put right: the parts that moved are put back and never
      // set aside again; those beside one (under a box that moved) are put back for this change
      // only (they may not be the cause); the rest looked at once more.
      const keep: Made[] = [];
      for (const a of live) {
        const up = a.el.parentElement;
        if (moved.has(a.el)) {
          unsafe.add(a.el);
          putBack(a);
        } else if (up && moved.has(up)) putBack(a);
        else keep.push(a);
      }
      live = keep;
    }
    // (Still not right: all put back, the page as it was.)
    if (moved.size) for (const a of live) putBack(a);
    made = [];
    looked.clear();
  };
  const turn: AsideTurn = {
    check: () => {
      if (checked) return;
      checked = true;
      try {
        checkMade();
      } catch {
        // (Never in the way of the change: whatever was set aside is put back.)
        for (const a of made) putBack(a);
        made = [];
        looked.clear();
      }
    },
    release: () => {
      if (released) return;
      turn.check();
      released = true;
      holds--;
      if (holds === 0) drain();
    },
  };
  if (!top || typeof window === "undefined" || !inPlace) return turn;
  try {
    write(top);
  } catch {
    // (Never in the way of the change: whatever was set aside is put back.)
    for (const a of made) if (aside.get(a.el) === a) putBack(a);
    made = [];
    looked.clear();
  }
  return turn;

  function write(top: Part) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const css = (el: Part) => getComputedStyle(el as unknown as Element) as unknown as Styled;
    const moving = gliding();
    const found = findAside(top, w, h, css, document.activeElement, (el) => aside.has(el) || unsafe.has(el)).filter((f) => !moving.some((m) => m.contains(f.el as unknown as Node)));
    // (Everything read first, then written.)
    const where = placer(new Map(found.map((f) => [f.el, f.r])));
    for (const { el, r, s, n } of found) {
      const z = el.currentCSSZoom ?? 1;
      const { w: cw, h: ch } = contentSize(s, r, z);
      const d = distance(r, w, h);
      made.push({
        el,
        n,
        d,
        cv: howFar(d, h),
        cis: "",
        wasCv: el.style.getPropertyValue(CV),
        wasCis: el.style.getPropertyValue(CIS),
        r,
        z,
        cw,
        ch,
      });
      looked.set(el, where(el));
      const up = el.parentElement;
      if (up && !looked.has(up)) looked.set(up, where(up));
    }
    for (const a of made) {
      size(a);
      a.el.style.setProperty(CV, a.cv);
      a.cv = a.el.style.getPropertyValue(CV);
      aside.set(a.el, a);
    }
    if (made.length) listen(true);
    if (made.some((a) => a.cv === "hidden")) rescue();
  }
}

/** The parts set aside now (tests and the measuring scripts). */
export function asideCount(): number {
  return aside.size;
}

/** A change of look is being made with parts set aside (one more would find nothing new). */
export function asideHeld(): boolean {
  return holds > 0;
}

/** Something on screen is moving (a transition or an animation that ends; not a looping one). Not
 * the transitions of the parts the drain has let back in: each takes its new look's colours with
 * its own transitions (a box's border, a line's words), out of sight, and each batch waited 120 ms
 * more for them: ~4 s after a Style pick and its Undo instead of ~1 s. Breakage fix round, looks
 * L4. */
function moving(): boolean {
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") return false;
  return document.getAnimations().some((a) => {
    if (a.playState !== "running") return false;
    const end = a.effect?.getComputedTiming().endTime;
    if (typeof end !== "number" || !Number.isFinite(end)) return false;
    for (let e: Element | null = (a.effect as KeyframeEffect | null)?.target ?? null; e; e = e.parentElement) if (drained.has(e)) return false;
    return true;
  });
}

/** Lets the parts set aside back in, nearest first, a batch per idle moment (drawn there, so the
 * work is done in the idle time rather than in the next frame). */
function drain() {
  if (draining) return;
  draining = true;
  let budget = FIRST_BATCH;
  const step = (d?: IdleDeadline) => {
    if (holds > 0 || !aside.size) return stop();
    if (d && d.timeRemaining() < BATCH_ROOM) return next();
    // (Not while something moves on screen, a view opening, a panel sliding: after it.)
    if (moving()) return void setTimeout(next, 120);
    const w = window.innerWidth;
    const h = window.innerHeight;
    // (Where each one is now: the page may have scrolled since.)
    const all: Aside[] = [];
    for (const a of aside.values()) {
      if (!a.el.isConnected) aside.delete(a.el);
      else {
        a.d = distance(a.el.getBoundingClientRect(), w, h);
        all.push(a);
      }
    }
    const batch = batches(all, budget)[0] ?? [];
    const t0 = performance.now();
    let n = 0;
    for (const a of batch) {
      putBack(a);
      drained.add(a.el);
      n += a.n;
    }
    // (Drawn now, in the idle time.)
    if (batch[0]?.el.isConnected) void batch[0].el.getBoundingClientRect();
    if (n > 0) budget = nextBudget(n, performance.now() - t0);
    next();
  };
  const stop = () => {
    draining = false;
    if (!aside.size) listen(false);
    drained = new WeakSet();
  };
  const next = () => {
    if (!aside.size) return stop();
    if (typeof requestIdleCallback === "function") requestIdleCallback(step);
    else setTimeout(() => step(), 50);
  };
  next();
}

/** For the tests: nothing set aside, nothing held. */
export function resetAsideForTests() {
  aside.clear();
  holds = 0;
  draining = false;
  unsafe = new WeakSet();
  drained = new WeakSet();
  inPlace = true;
  rescuing = false;
  chasing = rested = 0;
  listen(false);
}
