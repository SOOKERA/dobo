// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Notes joining a board shown (Personal → All) are made a few at a time too (smoothness S7 b):
// those in sight at once, the rest later. The notes already there are `settled` (made, at their
// real heights): they never make the joining notes above them needed. Checked against random
// boards: nothing in sight ever moves as the joining notes come in, whatever their guesses.
import { describe, expect, it } from "vitest";
import { arrange, type Step } from "./arrange";
import { nextToMake } from "./boardSlices";

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("notes joining a board shown, made a few at a time (smooth S7 b)", () => {
  it("never moves a note in sight, whatever the joining notes' guesses (random boards)", () => {
    let checked = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const r = rand(seed);
      const n = 2 + Math.floor(r() * 30);
      const ids = Array.from({ length: n }, (_, i) => 100 + i);
      const h = new Map(ids.map((id) => [id, Math.round(44 + r() * (r() < 0.2 ? 3000 : 500))]));
      const cols = 1 + Math.floor(r() * 4);
      const wide = new Set(ids.filter(() => r() < 0.15));
      let saved: Step[] | null = null;
      if (r() < 0.4) {
        saved = ids.filter(() => r() < 0.85).map((id) => ({ id, c: Math.floor(r() * cols) }));
        saved.sort(() => r() - 0.5);
      }
      // Some notes were on the board already (real heights); the others join.
      const settled = new Set(ids.filter(() => r() < 0.5));
      const loose = cols >= 2 && ids.some((id) => wide.has(id) && !saved?.some((s) => s.id === id));
      const end = 200 + r() * 1200;
      for (const guess of [() => 0, () => 140, () => 5000, (id: number) => (id % 2 ? 60 : 900)]) {
        const place = (height: (id: number) => number) => arrange({ ids, wide: (id) => wide.has(id), height, cols, colW: 250, gap: 18, saved });
        const whole = place((id) => h.get(id)!);
        const made = new Set(settled);
        const now = () => place((id) => (made.has(id) ? h.get(id)! : guess(id)));
        // In sight first, measured, asked again until nothing more is needed (as Board does).
        for (let more = nextToMake({ layout: now(), made, end, budget: 0, cost: () => 1, loose, settled }); more.length; more = nextToMake({ layout: now(), made, end, budget: 0, cost: () => 1, loose, settled }))
          for (const id of more) made.add(id);
        const l = now();
        // Every note made whose place is in sight is where it will be once all are made.
        for (const id of made) {
          const p = l.pos.get(id)!;
          if (p.y >= end) continue;
          expect(p, `seed ${seed} note ${id}`).toEqual(whole.pos.get(id));
          checked++;
        }
        // And every note whose real place is in sight is made.
        for (const [id, p] of whole.pos) if (p.y < end) expect(made.has(id), `seed ${seed} in sight ${id}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("leaves the joining notes below the view for later, the notes there never pulling them in", () => {
    // One column: a settled note far down doesn't make the joining notes above it needed.
    const pos = new Map([
      [1, { x: 0, y: 0, w: 250, h: 300 }],
      [2, { x: 0, y: 318, w: 250, h: 300 }],
      [3, { x: 0, y: 636, w: 250, h: 300 }],
      [4, { x: 0, y: 2000, w: 250, h: 300 }],
    ]);
    const seq = [1, 2, 3, 4].map((id) => ({ id, c: 0 }));
    const base = { layout: { pos, seq }, end: 400, budget: 0, cost: () => 1, loose: false };
    expect(nextToMake({ ...base, made: new Set([1, 4]), settled: new Set([1, 4]) })).toEqual([2]);
    // (Without: everything above the lowest note made.)
    expect(nextToMake({ ...base, made: new Set([1, 4]) })).toEqual([2, 3]);
  });
});
