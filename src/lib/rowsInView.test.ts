// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The arithmetic of a long list: the gaps stand for exactly what isn't drawn, whatever was measured, the
// keyboard's row is never lost, and what is in view comes within a few frames, a few rows in each.
import { describe, expect, it } from "vitest";
import { CAP, Heights, KEEP, OVER, pieces, step, type Span } from "./rowsInView";

const key = (i: number) => `r${i}`;
/** A seeded run of numbers. */
const dice = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;

describe("heights", () => {
  it("guessed until measured, forgotten with another guess", () => {
    const h = new Heights(1000, 46);
    expect([h.top(0), h.top(10), h.top(1000), h.top(5000), h.top(-3)]).toEqual([0, 460, 46000, 46000, 0]);
    expect([h.hit(0), h.hit(45), h.hit(46), h.hit(1e9), h.hit(-5)]).toEqual([0, 0, 1, 999, 0]);
    expect(h.set(2, 100)).toBe(true);
    expect(h.set(2, 100.2)).toBe(false);
    expect(h.set(5000, 10)).toBe(false);
    expect([h.top(2), h.top(3), h.top(1000)]).toEqual([92, 192, 46054]);
    expect(h.hit(191)).toBe(2);
    h.reset(4);
    expect(h.top(4)).toBe(46 * 3 + 100);
    h.reset(4, 278);
    expect(h.top(4)).toBe(278 * 4);
    h.reset(0);
    expect([h.top(0), h.hit(10)]).toEqual([0, 0]);
  });
});

describe("what is drawn", () => {
  it("gaps and items add up to the whole list, each once and in order, the keyboard's always there", () => {
    const rnd = dice(7);
    const int = (n: number) => Math.floor(rnd() * n);
    for (let run = 0; run < 2000; run++) {
      const n = int(60);
      const h = new Heights(n, 20 + int(60));
      for (let k = int(20); k > 0; k--) h.set(int(n || 1), 10 + int(300));
      const from = int(n + 1);
      const s: Span = { from, to: from + int(n - from + 1) };
      const pin = int(3) ? int(n + 1) - 1 : -1;
      const all = pieces(h, s, pin, key);
      let y = 0;
      const drawn: number[] = [];
      for (const p of all) {
        if (p.i < 0) {
          expect(p.gap).toBeGreaterThan(0);
          y += p.gap;
        } else {
          expect(h.top(p.i)).toBeCloseTo(y, 6);
          y = h.top(p.i + 1);
          drawn.push(p.i);
        }
      }
      expect(y).toBeCloseTo(h.top(n), 6);
      expect(drawn).toEqual([...new Set(drawn)].sort((a, b) => a - b));
      for (let i = s.from; i < s.to; i++) expect(drawn).toContain(i);
      if (pin >= 0 && pin < n) expect(drawn).toContain(pin);
      expect(new Set(all.map((p) => p.key)).size).toBe(all.length);
    }
  });
});

describe("a few rows a frame", () => {
  it("never more than the cap, all in view in the end, what is far behind let go", () => {
    const rnd = dice(11);
    const int = (n: number) => Math.floor(rnd() * n);
    for (let run = 0; run < 500; run++) {
      const n = 1 + int(1000);
      let now: Span = { from: 0, to: 0 };
      let was = 0;
      for (let move = 0; move < 6; move++) {
        const from = int(n);
        const v: Span = { from, to: Math.min(n, from + 1 + int(25)) };
        let still = false;
        for (let frame = 0; frame < 12 && !still; frame++) {
          const next = step(now, v, n, frame ? 0 : v.from - was);
          let made = 0;
          for (let i = next.from; i < next.to; i++) if (i < now.from || i >= now.to) made++;
          expect(made).toBeLessThanOrEqual(CAP);
          expect(next.from).toBeGreaterThanOrEqual(0);
          expect(next.to).toBeLessThanOrEqual(n);
          still = next === now;
          now = next;
        }
        was = v.from;
        expect(still).toBe(true);
        expect(now.from).toBeLessThanOrEqual(v.from);
        expect(now.to).toBeGreaterThanOrEqual(v.to);
        expect(now.to - now.from).toBeLessThanOrEqual(v.to - v.from + 2 * (OVER + KEEP));
      }
    }
  });
});
