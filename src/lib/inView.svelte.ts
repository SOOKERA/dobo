// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Only the rows in view are made, in the page: what a table and cards share. Draw `pieces` in one keyed
// run, gaps and items alike, in `body()`; start it in an effect (`$effect(() => rows.start())`). It follows
// the scroller the list stands in, a few new rows a frame, the item the keyboard is in always there.
//
// A change of what is drawn (a sort, a filter, cards instead of rows, lines that came or went) goes
// through `change`: the browser keeps its place by the row it sees, which is right for everything round the
// list and wrong when the list itself changes. What was looked at stays: the list's head, or the same
// place in it; or the words under it.
//
// Rows all have one height (`guess`). Cards are measured as they are drawn (`measure`). With no scroller
// round it (a note on a Wall), every item is made: show a few.
import { flushSync, untrack } from "svelte";
import { CAP, Heights, OVER, pieces, step, type Piece, type Span } from "./rowsInView";

export interface InViewOf {
  /** The box the pieces are drawn in (null: not there yet). */
  body: () => HTMLElement | null | undefined;
  /** How many items: rows, or rows of cards. */
  count: () => number;
  /** An item's height until it is measured (a table's row: its height). */
  guess: () => number;
  /** A lasting key for item i. */
  key: (i: number) => string;
  /** The item the keyboard is in (-1: none): always drawn, at its place. */
  pin?: () => number;
  /** How much of the view's top a head that stays covers (px). */
  head?: () => number;
  /** New items a frame, and how many are kept ready each side (a row of cards costs more than a row). */
  cap?: () => number;
  over?: () => number;
}

/** What scrolls round an element (the page's scroller; null: nothing does). */
export function scrollerOf(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/(?:auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

export class InView {
  readonly #o: InViewOf;
  readonly #h = new Heights(0, 1);
  #measured = $state(0);
  #span = $state.raw<Span>({ from: 0, to: 0 });
  #alone = $state(false);
  #scroller: HTMLElement | null = null;

  constructor(o: InViewOf) {
    this.#o = o;
  }
  #fit(): number {
    const n = this.#o.count();
    this.#h.reset(n, this.#o.guess());
    return n;
  }

  /** The keyboard's item when it is further off than those drawn (else -1): going from one to the next among
   * those drawn makes nothing again. */
  readonly #far = $derived.by((): number => {
    const pin = this.#o.pin?.() ?? -1;
    return pin >= this.#span.from && pin < this.#span.to ? -1 : pin;
  });
  /** What to draw, in order: gaps (`i` -1, `gap` px tall) and items. Reactive. */
  readonly pieces = $derived.by((): Piece[] => {
    void this.#measured;
    const n = this.#fit();
    const s = this.#alone ? { from: 0, to: n } : { from: Math.min(this.#span.from, n), to: Math.min(this.#span.to, n) };
    return pieces(this.#h, s, this.#far, this.#o.key);
  });
  /** The items drawn (the keyboard's, further off, aside). */
  get span(): Span {
    return this.#span;
  }
  /** The first item in view. */
  firstSeen(): number {
    return untrack(() => this.#view().from);
  }
  /** Where item i starts, from the body's top. */
  top(i: number): number {
    untrack(() => this.#fit());
    return this.#h.top(i);
  }

  /** The items in the scroller's view now (one, when the list isn't in it). */
  #view(): Span {
    const body = this.#o.body();
    const n = this.#fit();
    if (!body || !this.#scroller || !n) return { from: 0, to: Math.min(n, 1) };
    const s = this.#scroller.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    const bottom = s.bottom - b.top;
    if (bottom <= 0) return { from: 0, to: 1 };
    return { from: this.#h.hit(Math.max(0, s.top - b.top)), to: Math.min(n, this.#h.hit(bottom) + 1) };
  }

  // ---- A few more each frame ----
  #frame = 0;
  #done: unknown = -1;
  #was = 0;
  #going = 0;
  #seenAt = 0;
  /** One step a frame, whether a scroll or the frame itself asked. Whether there is more to come. */
  #once(): boolean {
    const frame = document.timeline.currentTime;
    if (frame === this.#done) return true;
    const next = step(this.#span, this.#view(), this.#o.count(), this.#going, this.#o.cap?.() ?? CAP, this.#o.over?.() ?? OVER);
    if (next.from === this.#span.from && next.to === this.#span.to) return false;
    this.#done = frame;
    this.#span = next;
    return true;
  }
  /** It scrolled, or something above it changed its height. */
  readonly look = (): void => {
    if (!this.#scroller) return;
    untrack(() => {
      const v = this.#view();
      const t = performance.now();
      // (How far it went, in items. Long ago, or a jump: it isn't going anywhere.)
      this.#going = t - this.#seenAt > 200 || Math.abs(v.from - this.#was) > 40 ? 0 : v.from - this.#was;
      this.#was = v.from;
      this.#seenAt = t;
      this.#once();
      this.#more();
    });
  };
  #more(): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (!this.#scroller) return;
      if (performance.now() - this.#seenAt > 100) this.#going = 0;
      if (untrack(() => this.#once()) || this.#going) this.#more();
    });
  }

  /** Follows the scroller round `body()` until the function given back is called. */
  start(): () => void {
    const body = this.#o.body();
    if (!body) return () => {};
    return untrack(() => {
      const s = (this.#scroller = scrollerOf(body));
      this.#alone = !s;
      if (!s) return () => void (this.#alone = false);
      s.addEventListener("scroll", this.look, { passive: true });
      // (What stands over it changed its height without a scroll, or the window did.)
      const sized = new ResizeObserver(this.look);
      sized.observe(s);
      if (s.firstElementChild) sized.observe(s.firstElementChild);
      this.look();
      return () => {
        s.removeEventListener("scroll", this.look);
        sized.disconnect();
        cancelAnimationFrame(this.#frame);
        clearTimeout(this.#rest);
        this.#frame = 0;
        this.#scroller = null;
      };
    });
  }

  /** Cards just drawn are as tall as they are: `use:rows.measure={i}` on each item. */
  readonly measure = (node: HTMLElement, i: number) => {
    const read = () => {
      if (this.#h.set(i, node.offsetHeight)) this.#measured++;
    };
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return {
      update: (next: number) => {
        i = next;
        read();
      },
      destroy: () => ro.disconnect(),
    };
  };

  // ---- The list itself changes ----

  /** A change of what is drawn, its place held: `f` makes it (a sort, a filter, another view of it).
   * `hand`: asked by the list's own buttons, so its head is what stays, even if the words under it were
   * in view. `others`: other items in the same places (a sort of cards): their measures go. */
  change(f: () => void, o: { hand?: boolean; others?: boolean } = {}): void {
    const s = this.#scroller;
    const body = this.#o.body();
    if (!s || !body) return f();
    const y = s.scrollTop;
    const v0 = s.getBoundingClientRect();
    const b0 = body.getBoundingClientRect();
    // (All of it over the view's end, the words under it being read: its end stays where it is.)
    const end = !o.hand && b0.top < v0.top && b0.bottom <= v0.bottom;
    const anchored = s.style.overflowAnchor;
    s.style.overflowAnchor = "none";
    if (o.others) this.#h.forget();
    f();
    // (Only what will be seen is made, never the stretch drawn before and then this one.)
    untrack(() => {
      const n = this.#fit();
      if (end) this.#span = { from: Math.max(0, n - Math.ceil(v0.height / this.#o.guess()) - 1), to: n };
      else this.#span = this.#round();
    });
    flushSync();
    if (end) s.scrollTop += this.#o.body()!.getBoundingClientRect().bottom - b0.bottom;
    else {
      if (s.scrollTop !== y) s.scrollTop = y;
      // (Shorter than where it was read: its first line under its head, not the words after it.)
      const b1 = this.#o.body()!.getBoundingClientRect();
      const head = this.#o.head?.() ?? 0;
      if (b0.top < v0.top && b1.bottom < v0.top + head + untrack(this.#o.guess)) s.scrollTop += b1.top - v0.top - head;
    }
    untrack(() => (this.#span = this.#round()));
    flushSync();
    // (Laid out as it is now, before the browser holds its place by what it sees again.)
    void s.offsetHeight;
    s.style.overflowAnchor = anchored;
    this.look();
  }
  /** A change that moves nothing round the rows nor their number (another order): what is in view is drawn
   * again in its place, the browser kept from following a row that went elsewhere. */
  still(f: () => void): void {
    const s = this.#scroller;
    if (!s) return f();
    s.style.overflowAnchor = "none";
    f();
    // (Only what is in view made now, as `change` does: those kept ready each side come a few a frame
    // after. A sort of 1,000 made some 50 rows at once, 25 of them out of sight. P3.)
    untrack(() => (this.#span = this.#round()));
    flushSync();
    cancelAnimationFrame(this.#held);
    this.#held = requestAnimationFrame(() => (s.style.overflowAnchor = ""));
    // (Once the lines have glided to their places. A scroll meanwhile asks for them itself.)
    clearTimeout(this.#rest);
    this.#rest = setTimeout(() => this.#more(), 320);
  }
  #held = 0;
  #rest: ReturnType<typeof setTimeout> | undefined;
  /** What is in view, and one more each side. */
  #round(): Span {
    const v = this.#view();
    return { from: Math.max(0, v.from - 1), to: Math.min(this.#o.count(), v.to + 1) };
  }

  /** Item i drawn and in sight, clear of the head and of `foot` px at the bottom: before the keyboard
   * goes to it. `top`: at the top of the view, where it was in another view of the list. */
  bring(i: number, foot = 0, top = false): void {
    const s = this.#scroller;
    const body = this.#o.body();
    const n = untrack(() => this.#fit());
    if (!s || !body || i < 0 || i >= n) return;
    const v = s.getBoundingClientRect();
    const y = body.getBoundingClientRect().top + this.#h.top(i) - v.top;
    const head = this.#o.head?.() ?? 0;
    const tall = this.#h.top(i + 1) - this.#h.top(i);
    // (Far off: in the middle; else just enough.)
    if (top) s.scrollTop += y - head;
    else if (y < -400 || y > v.height + 400) s.scrollTop += y - (v.height - tall) / 2;
    else if (y < head) s.scrollTop += y - head;
    else if (y + tall > v.height - foot) s.scrollTop += y + tall - v.height + foot;
    untrack(() => {
      const seen = this.#view();
      if (i < this.#span.from || i >= this.#span.to) this.#span = { from: Math.min(i, seen.from), to: Math.min(n, Math.max(i + 1, seen.to)) };
    });
    flushSync();
    this.look();
  }
}
