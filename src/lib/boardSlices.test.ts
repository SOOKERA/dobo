// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { arrange, type Step } from "./arrange";
import { nextToMake } from "./boardSlices";

/** A small seeded random (the same boards every run). */
function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

interface Board {
  ids: number[];
  h: Map<number, number>;
  wide: Set<number>;
  cols: number;
  saved: Step[] | null;
}

function board(seed: number): Board {
  const r = rand(seed);
  const n = 1 + Math.floor(r() * 30);
  const ids = Array.from({ length: n }, (_, i) => 100 + i);
  const h = new Map(ids.map((id) => [id, Math.round(44 + r() * (r() < 0.2 ? 4000 : 500))]));
  const cols = 1 + Math.floor(r() * 4);
  const wide = new Set(ids.filter(() => r() < 0.15));
  // Saved columns for some boards (a note dragged), in a jumbled order, a few new notes left out.
  let saved: Step[] | null = null;
  if (r() < 0.4) {
    saved = ids.filter(() => r() < 0.85).map((id) => ({ id, c: Math.floor(r() * cols) }));
    saved.sort(() => r() - 0.5);
  }
  return { ids, h, wide, cols, saved };
}

const place = (b: Board, height: (id: number) => number) =>
  arrange({ ids: b.ids, wide: (id) => b.wide.has(id), height, cols: b.cols, colW: 250, gap: 18, saved: b.saved });

/** Makes the board slice by slice, as Board.svelte does; checks each slice against the board made whole. */
function makeAll(b: Board, guess: (id: number) => number, end: number, budget: number) {
  const whole = place(b, (id) => b.h.get(id)!);
  const made = new Set<number>();
  const loose = b.cols >= 2 && b.ids.some((id) => b.wide.has(id) && !b.saved?.some((s) => s.id === id));
  const now = () => place(b, (id) => (made.has(id) ? b.h.get(id)! : guess(id)));
  let first = true;
  for (let k = 0; k < 500; k++) {
    const out = nextToMake({ layout: now(), made, end: first ? end : 0, budget: first ? 0 : budget, cost: () => 1, loose });
    if (!out.length) {
      if (!first) break;
      // In sight made: every note whose real place starts in sight is there.
      for (const [id, p] of whole.pos) if (p.y < end) expect(made.has(id), `in sight ${id}`).toBe(true);
      first = false;
      continue;
    }
    for (const id of out) made.add(id);
    // Measured, then asked again until nothing more is needed (as Board.svelte does): every note
    // made is then where it will be once all are made, so nothing shown ever moves.
    for (let more = nextToMake({ layout: now(), made, end: 0, budget: 0, cost: () => 1, loose }); more.length; more = nextToMake({ layout: now(), made, end: 0, budget: 0, cost: () => 1, loose }))
      for (const id of more) made.add(id);
    const l = now();
    for (const id of made) expect(l.pos.get(id), `note ${id} after ${made.size}`).toEqual(whole.pos.get(id));
  }
  expect(made.size).toBe(b.ids.length);
}

describe("a big board made a few notes at a time (speed M4 b)", () => {
  it("never moves a note shown, whatever the guesses (random boards)", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const b = board(seed);
      const runs: [(id: number) => number, number, number][] = [[() => 0, 900, 1], [() => 140, 900, 1], [() => 5000, 900, 1], [(id) => (id % 2 ? 60 : 900), 400, 3]];
      for (const [g, end, budget] of runs) {
        try {
          makeAll(b, g, end, budget);
        } catch (e) {
          console.log("seed", seed, end, JSON.stringify({ cols: b.cols, wide: [...b.wide], saved: b.saved, h: [...b.h] }));
          throw e;
        }
      }
    }
  });

  it("makes what is in sight first, then the rest from the top down", () => {
    const b: Board = { ids: [1, 2, 3, 4], h: new Map([[1, 100], [2, 1000], [3, 100], [4, 100]]), wide: new Set(), cols: 1, saved: null };
    const l = place(b, () => 140);
    expect(nextToMake({ layout: l, made: new Set(), end: 200, budget: 0, cost: () => 1, loose: false })).toEqual([1, 2]);
    // (One past the part in sight, then the budget's worth.)
    expect(nextToMake({ layout: l, made: new Set([1, 2]), end: 0, budget: 2, cost: () => 1, loose: false })).toEqual([3, 4]);
    expect(nextToMake({ layout: l, made: new Set([1, 2]), end: 0, budget: 1, cost: () => 5, loose: false })).toEqual([3]);
  });

  it("with a wide note in the masonry, makes the run of the placing order up to the notes asked", () => {
    const seq = [
      { id: 1, c: 0 },
      { id: 2, c: 1 },
      { id: 3, c: 0 },
    ];
    // (2 is placed before 3 but lower: a wide note waiting, say.)
    const pos = new Map([
      [1, { x: 0, y: 0, w: 250, h: 900 }],
      [2, { x: 268, y: 500, w: 518, h: 100 }],
      [3, { x: 268, y: 0, w: 250, h: 100 }],
    ]);
    expect(nextToMake({ layout: { pos, seq }, made: new Set(), end: 10, budget: 0, cost: () => 1, loose: true })).toEqual([1, 3, 2]);
    expect(nextToMake({ layout: { pos, seq }, made: new Set(), end: 10, budget: 0, cost: () => 1, loose: false })).toEqual([1, 3]);
  });
});
