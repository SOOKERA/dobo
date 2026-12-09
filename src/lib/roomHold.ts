// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board under a room opening or closing in the top (the Now card folding away on a tick, or
// coming back): laid out once at its room's end, held by a `translate` that follows the top's foot
// each frame, then let go. The top above it (the header, the capture line, the card, the next line)
// moves by layout as it always did, but the board, whose every big note was painted again at each
// frame its place moved by layout (67 ms frames at 1440, CPU 4×), only slides. App audit, smoothness
// L2 / open call 5.
//
// While held, the board's stage is out of the panel's flow, at the top it has with the room gone
// (closing: what it will be; opening: what it is), so its size changes once: when the hold starts
// (closing) or when it is let go (opening). It is pushed down by what of the room shows, its foot
// past the panel's own (clipped there), as the board's foot was under the panel's edge. A scroll
// at its end that the board's one step taller cuts short is given back by a counter `translate` on
// what it scrolls, so nothing in sight moves otherwise than it did.
//
// What sits at the stage's foot stays at the panel's (Now card audit): the tree's New board / New
// folder (`data-held-foot`, the list above them cut there, `data-held-clip`) and the scroll bars'
// thumbs, drawn by stand-ins where the browser would draw them at each frame's height (the real
// ones, a step taller and pushed down, slid under the panel's edge). What takes a share of the
// board's height (the Inbox over the Calendar, `data-held-by`) takes it of the height it would have.
// A press or a menu on the board lets go at once: what it opens is placed on the board as it is.

import { handShown } from "./dragHand";

/** Where the stage is laid out while held (px from the panel's top): its top as seen now, less
 * what of the room is there now. */
export function heldTop(stageTop: number, room: number): number {
  return stageTop - Math.max(0, room);
}

/** How far the stage is pushed down: the top's foot (its top `chromeTop` plus its height) below
 * where the stage is laid out, to the fraction of a pixel (the board then sits where a layout
 * would have put it, the last tenths too). Never up: a foot above it lets the hold go (`held`). */
export function heldBy(chromeTop: number, chromeH: number, top: number): number {
  const by = chromeTop + chromeH - top;
  return by < 0.01 ? 0 : by;
}

/** Whether the hold can go on: the top's foot not above where the stage is laid out (it would
 * show a gap at the panel's foot). */
export function held(chromeTop: number, chromeH: number, top: number): boolean {
  return chromeTop + chromeH - top > -0.5;
}

/** The counter `translate` on what a scroller holds when the stage's one step cut its scroll
 * short (`was` before, `now` after; `end`: where its scroll would end at the new height, below
 * nothing when all of it shows): as the room closed a little at a time, its scroll would have been
 * cut a little at a time, to its end at each frame's height, the stage pushed down by `by`. */
export function counterBy(by: number, was: number, end: number, now: number): number {
  const c = Math.min(was, Math.max(0, end + by)) - now;
  return c < 0.01 ? 0 : -c;
}

/** The scrollers in the stage whose scroll the stage's one step can cut: the board's (and the
 * Calendar in it) and the tree of boards pushed beside it. */
export const HELD_SCROLLS = "[data-carry-scroll], [data-tree] > .list";

/** What in a scroller moves with its scroll: its children, and what is in the slots among them
 * (no box of their own). */
function movers(el: Element): HTMLElement[] {
  return [...el.children].flatMap((c) => (c.classList.contains("slot") ? movers(c) : "style" in c ? [c as HTMLElement] : []));
}

/** Chromium's smallest thumb (measured on Windows: 17 px, its own scroll bars' width, whatever
 * the bar's). */
export const THUMB_MIN = 17;

/** A scroll bar's thumb as Chromium draws it (ScrollbarTheme's ThumbLength and ThumbPosition): its
 * top in its track and its length, the track `track` px long, `view` px of `total` in sight,
 * scrolled to `at`. Null: nothing to scroll, no thumb. */
export function thumbAt(track: number, view: number, total: number, at: number): { top: number; len: number } | null {
  if (total <= view || track <= 0) return null;
  const len = Math.min(track, Math.max(THUMB_MIN, Math.round((view / total) * track)));
  const pos = (Math.max(0, at) * (track - len)) / (total - view);
  return { top: pos > 0 && pos < 1 ? 1 : Math.trunc(pos), len };
}

/** Where a held scroller's thumb is drawn, in its box (`base`: the box's padding top on the page
 * with the stage not pushed; `local`: the scroller's track top in the box; `view`: its height
 * held): as the browser would draw it with the stage pushed `by`, the scroller then `by` shorter,
 * its foot where it is (snapped to whole pixels as the browser snaps its box). */
export function thumbIn(base: number, local: number, view: number, total: number, at: number, by: number): { y: number; len: number } | null {
  const top = Math.round(base + by + local);
  const track = Math.round(base + local + view) - top;
  const t = thumbAt(track, Math.round(view - by), total, at);
  return t && { y: top + t.top - (base + by), len: t.len };
}

/** How tall what `s` scrolls is, its padding in: its scroll's height when that goes past it (the
 * browser gives its own height otherwise, whatever is in it). */
function contentOf(s: HTMLElement): number {
  if (s.scrollHeight > s.clientHeight) return s.scrollHeight;
  const top = s.getBoundingClientRect().top + s.clientTop - s.scrollTop;
  let end = top;
  for (const c of movers(s)) {
    const b = c.getBoundingClientRect();
    if (b.height || b.width) end = Math.max(end, b.bottom + (parseFloat(getComputedStyle(c).marginBottom) || 0));
  }
  return end - top + (parseFloat(getComputedStyle(s).paddingBottom) || 0);
}

let current: { release: () => void; until: (ms: number) => void } | null = null;

/** Holds the stage under `room` (a box in the top, `[data-chrome]`, whose height opens or closes)
 * for about `ms`: given back, the release (once; again by the timer). A hold already on goes on
 * (a fold turned back halfway), its stage where it is. Taken `wait` frames on (each step a frame
 * of its own: its layer made, the stage a step taller and its board painted once again), never in
 * the frame that draws what the press itself did (the line ticked, the card's answer, the card
 * put in); whatever of the room is there then is read then, so a late hold is still in place. */
export function holdUnder(room: HTMLElement, ms: number, wait = 0): () => void {
  if (current) {
    current.until(ms);
    return current.release;
  }
  const chrome = room.closest<HTMLElement>("[data-chrome]");
  const shell = chrome?.parentElement;
  const stage = shell?.querySelector<HTMLElement>(":scope > [data-under] > [data-stage]");
  if (!chrome || !shell || !stage || typeof ResizeObserver !== "function") return () => {};
  const st = stage.style;
  let top = 0;
  let chromeTop = 0;
  let countered: { s: HTMLElement; was: number; end: number; now: number; c: number }[] = [];
  /** The scroll bars' stand-ins: the scroller, the box they are drawn in, the thumb, how tall
   * what it scrolls is when that is less than its height held (the browser says its height). */
  let bars: { s: HTMLElement; box: HTMLElement; thumb: HTMLElement; content: number }[] = [];
  let feet: HTMLElement[] = [];
  let clips: HTMLElement[] = [];
  let shares: HTMLElement[] = [];
  let by = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let started = false;
  let done = false;
  const sizes = new ResizeObserver((es) => {
    const e = es[es.length - 1];
    place(e.borderBoxSize?.[0]?.blockSize ?? chrome.getBoundingClientRect().height);
  });
  // (A press on the board or its menu asked for, the keyboard's too: let go before it is worked
  // out, so what it opens or carries is placed on the board as it is, its foot at the panel's.)
  const press = (e: Event) => void (stage.contains(e.target as Node | null) && release());
  const doc = typeof document === "undefined" ? null : document;
  doc?.addEventListener("pointerdown", press, true);
  doc?.addEventListener("contextmenu", press, true);
  function start() {
    if (done) return;
    // (Something carried over the board: it stays laid out as it is, its edges where they show.)
    if (handShown()) return release();
    started = true;
    // (Read once, the page laid out for the card's own sizes: never in the frames after.)
    const base = shell!.getBoundingClientRect().top + shell!.clientTop;
    chromeTop = chrome!.getBoundingClientRect().top - base;
    const seen = stage!.getBoundingClientRect().top - base;
    top = heldTop(seen, room.getBoundingClientRect().height);
    const scrollers = [...stage!.querySelectorAll<HTMLElement>(HELD_SCROLLS)];
    const scrolls = top < seen - 0.5 ? scrollers.map((s) => ({ s, was: s.scrollTop, end: s.scrollHeight, now: 0, c: 0 })) : [];
    // (Each bar's stand-in at the scroller's own bar, in its box: drawn once placed.)
    for (const s of scrollers) {
      const box = s.parentElement;
      const w = s.offsetWidth - s.clientWidth - 2 * s.clientLeft;
      if (!box || !doc || !(w >= 1) || getComputedStyle(box).position === "static") continue;
      const b = box.getBoundingClientRect();
      const r = s.getBoundingClientRect();
      const thumb = doc.createElement("div");
      thumb.className = "held-thumb";
      thumb.setAttribute("aria-hidden", "true");
      thumb.style.cssText = `left:${(r.left + s.clientLeft + s.clientWidth - b.left - box.clientLeft).toFixed(2)}px;width:${w}px;display:none`;
      bars.push({ s, box, thumb, content: 0 });
    }
    feet = [...stage!.querySelectorAll<HTMLElement>("[data-held-foot]")];
    clips = [...stage!.querySelectorAll<HTMLElement>("[data-held-clip]")];
    shares = [...stage!.querySelectorAll<HTMLElement>("[data-held-by]")];
    st.position = "absolute";
    st.top = `${top}px`;
    st.left = st.right = st.bottom = "0";
    st.willChange = "transform";
    // (Its scrolls read again: laid out a step taller, the browser cut what went past their end.)
    for (const x of scrolls) (x.now = x.s.scrollTop), (x.end -= x.s.clientHeight);
    countered = scrolls.filter((x) => x.was - x.now >= 0.01);
    for (const b of bars) {
      b.content = contentOf(b.s);
      b.box.append(b.thumb);
      b.s.setAttribute("data-held-bar", "");
      b.s.addEventListener("scroll", redraw, { passive: true });
    }
    place(chrome!.getBoundingClientRect().height);
    if (!done) sizes.observe(chrome!);
  }
  function place(chromeH: number) {
    if (done) return;
    if (!held(chromeTop, chromeH, top)) return release();
    const to = heldBy(chromeTop, chromeH, top);
    if (to === by) return;
    by = to;
    st.translate = by ? `0 ${by}px` : "";
    for (const x of countered) {
      x.c = counterBy(by, x.was, x.end, x.now);
      for (const m of movers(x.s)) m.style.translate = x.c ? `0 ${x.c}px` : "";
    }
    for (const f of feet) f.style.translate = by ? `0 ${-by}px` : "";
    for (const c of clips) c.style.clipPath = by ? `inset(0 0 ${by}px 0)` : "";
    for (const s of shares) s.style.setProperty("--held-by", `${by}px`);
    redraw();
  }
  /** The thumbs where the browser would draw them now (read with the stage where it is pushed). */
  function redraw() {
    if (done || by < 0) return;
    const at = bars.map(({ s, box, content }) => {
      const b = box.getBoundingClientRect();
      const r = s.getBoundingClientRect();
      const c = countered.find((x) => x.s === s)?.c ?? 0;
      // (Its height to the fraction, as the browser rounds the box it would have, not its own.)
      return thumbIn(b.top + box.clientTop - by, r.top + s.clientTop - b.top - box.clientTop, r.height - 2 * s.clientTop, s.scrollHeight > s.clientHeight ? s.scrollHeight : content, s.scrollTop - c, by);
    });
    bars.forEach(({ thumb }, i) => {
      const t = at[i];
      thumb.style.display = t ? "" : "none";
      if (!t) return;
      thumb.style.height = `${t.len}px`;
      thumb.style.translate = `0 ${Math.round(t.y)}px`;
    });
  }
  function until(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(release, ms + 200);
  }
  function release() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    sizes.disconnect();
    doc?.removeEventListener("pointerdown", press, true);
    doc?.removeEventListener("contextmenu", press, true);
    if (current?.release === release) current = null;
    if (!started) return;
    st.position = st.top = st.left = st.right = st.bottom = st.willChange = st.translate = "";
    // (Let go before its end (a press, its time up): a scroll given back goes into the scroll, so
    // what shows stays where it is; the browser cuts it at the height the board has then.)
    for (const x of countered) {
      for (const m of movers(x.s)) m.style.translate = "";
      if (x.c) x.s.scrollTop -= x.c;
    }
    for (const f of feet) f.style.translate = "";
    for (const c of clips) c.style.clipPath = "";
    for (const s of shares) s.style.removeProperty("--held-by");
    for (const b of bars) {
      b.thumb.remove();
      b.s.removeAttribute("data-held-bar");
      b.s.removeEventListener("scroll", redraw);
    }
  }
  current = { release, until };
  until(ms);
  const after = (n: number) => (n > 0 ? (frame = requestAnimationFrame(() => after(n - 1))) : start());
  after(wait);
  return release;
}
