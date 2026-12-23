// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note that grows below the part in sight (its lines made a few at a time past the view's
// bottom, smoothness S9 b; a far note drawn again at a new height, S5) moves no note in sight:
// every note placed after it is at or below its top, so only notes further down move. Checked
// against random boards, saved columns and wide notes included.
import { describe, expect, it } from "vitest";
import { arrange, type Step } from "./arrange";

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("a note growing past the view's bottom moves nothing in sight (smooth S5, S9 b)", () => {
  it("whatever it grows to, and one wholly below whatever its new height (random boards)", () => {
    let checked = 0;
    for (let seed = 1; seed <= 600; seed++) {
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
      const place = (height: (id: number) => number) => arrange({ ids, wide: (id) => wide.has(id), height, cols, colW: 250, gap: 18, saved });
      const now = place((id) => h.get(id)!);
      const end = 200 + r() * 1500;
      // A note across the view's bottom (its top in sight, its foot below), or one wholly below.
      for (const [id, p] of now.pos) {
        if (p.y + p.h <= end) continue;
        // (Wholly below the view, it may come back shorter too: a far note drawn again.)
        for (const more of p.y >= end ? [1, 60, 900, -30, -400] : [1, 60, 900]) {
          const grown = place((x) => Math.max(20, h.get(x)! + (x === id ? more : 0)));
          for (const [o, q] of now.pos) {
            if (o === id || q.y >= end) continue;
            expect(grown.pos.get(o), `seed ${seed}: ${id} grew, ${o} in sight`).toEqual(q);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});
