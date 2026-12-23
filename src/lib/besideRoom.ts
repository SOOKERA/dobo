// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The room the board gives the page beside it (Sheet.svelte): none, its tucked edge's (the notes and
// their scroll bar stop before it; a Wall goes under it), or its whole width.
//
// The order is everything (trial T1): the sheet's slide starts first, then the notes are laid out, once,
// at the width they go to, and glide there as it lands. The room itself is never eased: opening, it is
// taken as the sheet lands, over what it covers; closing, given back at once, under it. What keeps to
// the right edge (the bar, the Inbox's strip, a Wall's tools) glides along.
import { TUCK, cornerAway, dockAt, dockWay } from "./beside";
import { GLIDE, reduced } from "./motion";
import { store } from "./store.svelte";

/** While the notes make room: they glide straight to their places, and the one seen at the top stays
 * where it is seen (Board.svelte). */
export const makingRoom = {
  until: 0,
  /** The card whose page comes or goes: it is the one that stays where it is seen (null: the board's own page). */
  card: null as number | null,
  get on(): boolean {
    return performance.now() < this.until;
  },
};

/** A Wall less wide than this has fewer tools (WallView's `isNarrow`, its wider end). */
const NARROW = 780;
/** The note sizes at the board's corner (SizeControl). */
export const cornerEl = () => document.querySelector<HTMLElement>(".under > .corner");
/** Where they were sent last. */
let cornerPx = 0;
/** They go `px` aside as a page covers the board, or another board comes: out, then in there, never across
 * the paper on its way. (As the sheet slides, they go along with it: Sheet.svelte.) */
export function cornerTo(px: number) {
  const c = cornerEl();
  if (!c || px === cornerPx) return;
  const [was, to] = [`translateX(${-cornerPx}px)`, `translateX(${-px}px)`];
  cornerPx = px;
  c.style.transform = px ? to : "";
  c.animate([{ transform: was, opacity: 1 }, { transform: was, opacity: 0, offset: 0.25 }, { transform: to, opacity: 0, offset: 0.55 }, { transform: to, opacity: 1 }], { duration: reduced() ? 200 : 360 });
}
/** They went there with the sheet. */
export const cornerWent = (px: number) => void (cornerPx = px);

export interface RoomParts {
  /** The board's column, and what stands for the sheet at its right. */
  col: HTMLElement;
  spacer: HTMLElement;
  /** The board's top stays over it: else its bar and Inbox are among the notes. */
  pinned(): boolean;
  /** The Calendar, which waits under the board at the width it opens at: the whole (null: not made). */
  calendar(): HTMLElement | null | undefined;
  /** Its notes show in their columns (a Wall: its tools move, no note does). */
  columns(): boolean;
}

export class BesideRoom {
  parts: RoomParts | null = null;
  /** The room as laid out now. */
  #laid = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #along: Animation[] = [];
  /** How much the last `set` gave the board, and when (the tree's push, in that same moment). */
  #shift = { by: 0, at: -Infinity };

  get laid(): number {
    return this.#laid;
  }
  #lay(to: number) {
    const p = this.parts;
    if (!p) return;
    this.#laid = to;
    p.spacer.style.width = to > TUCK ? `${to}px` : "";
    p.col.toggleAttribute("data-edged", to === TUCK);
    // (Out: on a narrow Wall the way to the Archive gives its place to the tools. App.svelte.)
    p.col.closest("[data-stage]")?.toggleAttribute("data-page-out", to > TUCK);
    this.widenCalendar();
  }
  /** The Calendar kept as wide as it opens, whatever room the board gives. */
  widenCalendar() {
    const c = this.parts?.calendar();
    if (c) c.style.right = this.#laid ? `${-this.#laid / store.zoom}px` : "";
  }
  /** (`hushed`: what `hushFor` began goes on.) */
  #stop(hushed = false) {
    this.#stand = null;
    clearTimeout(this.#timer);
    if (hushed) return;
    this.#hushed = [];
    this.parts?.col.removeAttribute("data-chips-off");
    this.parts?.col.closest("[data-stage]")?.removeAttribute("data-hushed");
    for (const a of this.#along.splice(0)) a.cancel();
  }
  /** At once, nothing glides (another board, the window's width). */
  set(to: number) {
    if (!this.parts) return;
    this.#stop();
    if (to === this.#laid) return;
    this.#shift = { by: this.#laid - to, at: performance.now() };
    this.#lay(to);
  }
  /** What `set` gave the board just now (px; less than 0: took), for a push that starts with it. */
  justGiven(): number {
    return performance.now() - this.#shift.at < 60 ? this.#shift.by : 0;
  }
  /** As a slide starts, before the room changes: on a Wall it turns narrow or wide again, its tools and the
   * note sizes go first. */
  hushFor(to: number) {
    const p = this.parts;
    const dock = p?.columns() ? null : p?.col.querySelector<HTMLElement>(".wall-host:not([data-away]) .wall-dock");
    const corner = cornerEl();
    if (!p || !dock || !corner || reduced() || to === this.#laid) return;
    const w = p.col.clientWidth;
    // (Tucked, a Wall goes on under the edge: it takes no room there.)
    const now = this.#laid > TUCK ? this.#laid : 0;
    if (Math.min(w, w + now - (to > TUCK ? to : 0)) >= NARROW) return;
    this.#stop();
    // (Its bar's own chips, Boards and Inbox, too: a narrow Wall has none, and its bar goes straight to what it
    // is then, never squeezed against them.)
    p.col.toggleAttribute("data-chips-off", true);
    this.#hush(dock, corner, to > TUCK);
  }
  /** The board makes room, or takes it back, as the sheet slides (`ms` left of its slide). `glides`
   * false: what is on it comes in with the sheet, its width held meanwhile. */
  give(to: number, ms: number, glides = true) {
    const p = this.parts;
    if (!p) return;
    const from = this.#laid;
    const quick = reduced();
    const notes = glides && p.columns();
    this.#stop(this.#hushed.length > 0);
    if (notes) {
      if (!quick) {
        makingRoom.until = performance.now() + ms + 200;
        store.board?.farAhead?.();
      }
      store.boardHold = from - to;
    }
    if (to === from) return;
    const opening = to > from;
    if (quick) {
      this.#lay(to);
      if (notes) this.#timer = setTimeout(() => (store.boardHold = 0), 60);
      return;
    }
    // (The Wall's tools where they are seen now: its width, changed, moves them at once.)
    const dock = p.columns() ? null : p.col.querySelector<HTMLElement>(".wall-host:not([data-away]) .wall-dock");
    const seen = dock?.getBoundingClientRect().left ?? 0;
    if (!opening) this.#lay(to);
    this.#glideAlong(p, from, to, ms, dock, seen);
    this.#timer = setTimeout(() => {
      if (opening) {
        this.#lay(to);
        this.#stand?.();
      }
      this.#stand = null;
      const back = this.#hushed.splice(0);
      p.col.closest("[data-stage]")?.removeAttribute("data-hushed");
      // (Once the Wall has said whether it is narrow: they are back, or gone for good.)
      requestAnimationFrame(() => requestAnimationFrame(() => this.#laid === to && p.col.removeAttribute("data-chips-off")));
      for (const a of this.#along.splice(0)) a.cancel();
      if (!p.columns()) this.#dockLooks();
      // (A moment at nothing first: the tools find their place.)
      for (const el of back) this.#along.push(el.animate({ opacity: [0, 0, 1], offset: [0, 0.4, 1] }, { duration: 240 }));
      // (Once the board has taken that width itself: a frame sooner, it fell back to the old one.)
      requestAnimationFrame(() => requestAnimationFrame(() => this.#laid === to && notes && (store.boardHold = 0)));
    }, ms + 30);
  }
  /** What keeps to the board's right edge, or its middle, goes with it. */
  #glideAlong(p: RoomParts, from: number, to: number, ms: number, dock: HTMLElement | null, seen: number) {
    // (Tucked, a Wall goes on under the edge: nothing of it made room there.)
    const takes = (x: number) => (p.columns() || x > TUCK ? x : 0);
    const by = takes(to) - takes(from);
    const opening = to > from;
    const go = (el: Element | null | undefined, prop: "paddingRight" | "marginRight", unit = 1) => {
      if (!(el instanceof HTMLElement)) return;
      const base = parseFloat(getComputedStyle(el)[prop]) || 0;
      const far = Math.abs(by) / unit;
      const frames = opening ? [`${base}px`, `${base + far}px`] : [`${base + far}px`, `${base}px`];
      this.#along.push(el.animate({ [prop]: frames }, { duration: ms, easing: GLIDE, fill: "forwards" }));
    };
    if (p.pinned()) go(p.col.querySelector(":scope > .top"), "paddingRight");
    else {
      go(p.col.querySelector(".scroll .placebar"), "marginRight");
      go(p.col.querySelector(".scroll [data-inbox-strip]"), "marginRight", store.zoom);
    }
    const stage = dock?.parentElement?.getBoundingClientRect();
    const corner = cornerEl();
    if (!dock || !stage || !corner) return;
    // (Its place is its own (WallDock): looked for as the Wall's width changes, from where the corner is at
    // that very moment. So where it stands meanwhile, and where it lands, are worked out as it does.)
    if (this.#hushed.length) return;
    const d = dock.getBoundingClientRect();
    const c = corner.getBoundingClientRect();
    const home = (corner.offsetParent?.getBoundingClientRect().left ?? 0) + corner.offsetLeft;
    const wide = stage.width - (opening ? by : 0);
    const lands = dockAt(wide, d.width, home - (to > TUCK ? cornerAway(to) : 0) - stage.left);
    const stands = opening ? d.left - stage.left : dockAt(wide, d.width, c.left - stage.left);
    // (On the sheet's own clock, as the note sizes are.)
    // (Its own look comes a frame after the Wall's new width is painted: put there with it.)
    const put = (left: number, w: number) => () => void (dock.style.translate = `${left - (w - d.width) / 2}px 0`);
    if (opening) this.#stand = put(lands, wide);
    else put(stands, wide)();
    const slide = corner.getAnimations()[0];
    const sheet = document.querySelector("[data-beside]")?.getBoundingClientRect();
    const p0 = Math.min(0.9, slide?.effect?.getComputedTiming().progress ?? 0);
    const x = sheet ? stage.left + stage.width + (opening ? from : to) - sheet.left : from;
    const x0 = (x - to * p0) / (1 - p0);
    const way = dockWay({ from: seen - stage.left, lands, dock: d.width, p0, corner: (p) => home - cornerAway(x0 + (to - x0) * p) - stage.left });
    const a = dock.animate({ transform: way.map((left) => `translateX(${left - stands}px)`) }, { duration: slide ? Number(slide.effect!.getTiming().duration) : ms, easing: GLIDE, fill: "forwards", composite: "add" });
    if (slide?.startTime != null) a.startTime = slide.startTime;
    this.#along.push(a);
  }
  /** The Wall turns narrow, or wide again: its tools and the note sizes change, and both don't fit on the
   * way. They go, and are there again at their places once the sheet has landed. */
  #hush(dock: HTMLElement, corner: HTMLElement, opening: boolean) {
    this.#hushed = [dock, corner];
    dock.closest("[data-stage]")?.toggleAttribute("data-hushed", true);
    // (The note sizes first: they are already on their way, towards the tools.)
    for (const el of this.#hushed) this.#along.push(el.animate({ opacity: [getComputedStyle(el).opacity, "0"] }, { duration: el === corner ? 30 : opening ? 90 : 50, fill: "forwards" }));
  }
  #hushed: HTMLElement[] = [];
  /** Puts the tools where they land, as the Wall takes its width. */
  #stand: (() => void) | null = null;
  /** A Wall's tools look for their place again, the corner at rest: only a change of size makes them. */
  #dockLooks() {
    const c = cornerEl();
    if (!c) return;
    c.style.minWidth = `${c.offsetWidth + 0.6}px`;
    requestAnimationFrame(() => requestAnimationFrame(() => (c.style.minWidth = "")));
  }
}
