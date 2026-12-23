// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Only the rows in view are made: the arithmetic, no page. A list of n items whose heights are known or
// guessed; which of them to draw for a stretch of it; and the flat run of gaps and items that goes in the
// page, in order, so that the browser keeps its place and a reader its way. What listens to the scrolling
// and measures: inView.svelte.ts.

/** The heights of n items, those not measured yet guessed. */
export class Heights {
  private known = new Map<number, number>();
  private at: Float64Array | null = null;
  constructor(
    public n: number,
    public guess: number,
  ) {}
  /** Another number of items, or other ones (another guess: those measured are forgotten). */
  reset(n: number, guess = this.guess): void {
    if (guess !== this.guess) this.known.clear();
    else if (n === this.n) return;
    this.n = n;
    this.guess = guess;
    this.at = null;
  }
  /** Other items in their places: nothing measured holds any more. */
  forget(): void {
    this.known.clear();
    this.at = null;
  }
  /** Item i measured. Whether that changed anything. */
  set(i: number, h: number): boolean {
    if (i < 0 || i >= this.n || Math.abs((this.known.get(i) ?? this.guess) - h) < 0.5) return false;
    this.known.set(i, h);
    this.at = null;
    return true;
  }
  /** Where item i starts (i = n: the whole height). */
  top(i: number): number {
    i = Math.max(0, Math.min(this.n, i));
    if (!this.known.size) return i * this.guess;
    if (!this.at) {
      this.at = new Float64Array(this.n + 1);
      for (let k = 0; k < this.n; k++) this.at[k + 1] = this.at[k] + (this.known.get(k) ?? this.guess);
    }
    return this.at[i];
  }
  /** The item standing at y. */
  hit(y: number): number {
    let a = 0;
    let b = this.n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.top(m + 1) > y) b = m;
      else a = m + 1;
    }
    return Math.min(a, Math.max(0, this.n - 1));
  }
}

/** Items `from` to `to`, `to` not in it. */
export interface Span {
  from: number;
  to: number;
}
/** Kept ready each side of what is in view, and kept a while once passed. */
export const OVER = 12;
export const KEEP = 8;
/** At most so many new rows a frame: without it, each slow frame asks for more in the next one. */
export const CAP = 10;

/** The next stretch to draw, with at most `cap` new items, however far the scroll went: what is in view
 * first, then ahead the way it goes, then behind. The same one back: nothing left to do. `going`: how
 * far the last scroll went, in items, with its sign. */
export function step(now: Span, v: Span, n: number, going = 0, cap = CAP, over = OVER): Span {
  const size = now.to - now.from;
  if (!size || now.to < v.from || now.from > v.to || now.from >= n) {
    // (Somewhere else: from the end of the view it came in by.)
    return going < 0 ? { from: Math.max(0, v.to - cap), to: v.to } : { from: v.from, to: Math.min(n, v.to, v.from + cap) };
  }
  let { from, to } = now;
  let left = cap;
  const up = (goal: number) => {
    const k = Math.min(left, Math.max(0, from - Math.max(0, goal)));
    from -= k;
    left -= k;
  };
  const down = (goal: number) => {
    const k = Math.min(left, Math.max(0, Math.min(n, goal) - to));
    to += k;
    left -= k;
  };
  if (going < 0) {
    up(v.from);
    down(v.to);
    up(v.from - over);
    if (going > -3) down(v.to + over);
  } else {
    down(v.to);
    up(v.from);
    down(v.to + over);
    if (going < 3) up(v.from - over);
  }
  from = Math.max(from, v.from - over - KEEP);
  to = Math.min(to, n, v.to + over + KEEP);
  return from === now.from && to === now.to ? now : { from, to };
}

/** A gap (`i` -1) as tall as the items it stands for, or item i. */
export type Piece = { key: string; gap: number; i: -1 } | { key: string; gap: 0; i: number };
/** Gaps and items in order; `pin` (the item the keyboard is in, -1: none) is always there, at its place. */
export function pieces(h: Heights, s: Span, pin: number, key: (i: number) => string): Piece[] {
  const out: Piece[] = [];
  let y = 0;
  let g = 0;
  const put = (i: number) => {
    const t = h.top(i);
    if (t > y) out.push({ key: `gap${g}`, gap: t - y, i: -1 });
    g++;
  };
  const one = (i: number) => {
    out.push({ key: key(i), gap: 0, i });
    y = h.top(i + 1);
  };
  if (pin >= 0 && pin < s.from && pin < h.n) {
    put(pin);
    one(pin);
  }
  if (s.to > s.from) {
    put(s.from);
    for (let i = s.from; i < s.to; i++) one(i);
  }
  if (pin >= s.to && pin >= s.from && pin < h.n) {
    put(pin);
    one(pin);
  }
  const end = h.top(h.n);
  if (end > y) out.push({ key: "gapend", gap: end - y, i: -1 });
  return out;
}
