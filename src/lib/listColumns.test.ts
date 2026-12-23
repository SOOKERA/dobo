// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { columnMoved, columnShown, ownWidth, W_MAX, W_MIN, widened, widths } from "./listColumns";

const NAME = { min: 160, base: 220, grow: 3 };
const WORDS = { min: 116, base: 160, grow: 2 };
const DATE = { min: 96, base: 104, grow: 0 };
const total = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe("a table's widths", () => {
  it("fill the room exactly, in whole px, the names taking the most of what is left", () => {
    for (let room = 484; room < 1200; room += 7) {
      const all = widths([NAME, WORDS, DATE], room);
      expect(total(all), String(room)).toBe(room);
      expect(all.every(Number.isInteger)).toBe(true);
      expect(Math.abs(all[2] - 104)).toBeLessThanOrEqual(1);
    }
  });
  it("too little: down to what still reads, then past the room", () => {
    const tight = widths([NAME, WORDS, DATE], 400);
    expect(total(tight)).toBe(400);
    expect(tight[0]).toBeGreaterThan(160);
    expect(widths([NAME, WORDS, DATE], 330)).toEqual([160, 116, 96]);
  });
  it("one put by hand keeps its width, the others share what is left", () => {
    const all = widths([NAME, { ...WORDS, w: 300 }, DATE], 966);
    expect(all[1]).toBe(300);
    expect(total(all)).toBe(966);
    // (All of them by hand: the room left stays empty.)
    expect(widths([{ ...NAME, w: 200 }, { ...WORDS, w: 300 }], 966)).toEqual([200, 300]);
  });
  it("the names put wide in a wide window leave the others their room in a narrow one", () => {
    expect(widths([{ ...NAME, w: 490 }, WORDS, DATE], 1074)[0]).toBe(490);
    expect(widths([{ ...NAME, w: 490 }, WORDS, DATE], 354)[0]).toBe(214);
    // (Never under their least, and alone they take what they were given.)
    expect(widths([{ ...NAME, w: 490 }, WORDS, DATE], 280)[0]).toBe(160);
    expect(widths([{ ...NAME, w: 490 }], 354)).toEqual([490]);
    // (Another one changed there: theirs is kept as it was put.)
    expect(widened([{ col: "name", w: 490 }, { col: "a" }, { col: "b" }], 1, 130, [214, 116, 96])[0].w).toBe(490);
  });
});

describe("the columns changed by hand", () => {
  const cols = [{ col: "name" }, { col: "a" }, { col: "b", w: 90 }, { col: "c" }];
  it("an edge dragged: what is before it stays where it is", () => {
    expect(widened(cols, 1, 210.4, [300, 180, 90, 120])).toEqual([{ col: "name", w: 300 }, { col: "a", w: 210 }, { col: "b", w: 90 }, { col: "c" }]);
    expect(widened(cols, 0, 4, [300, 180, 90, 120])[0].w).toBe(W_MIN);
    expect(widened(cols, 0, 4000, [300, 180, 90, 120])[0].w).toBe(W_MAX);
    expect(ownWidth(cols, "b")).toEqual([{ col: "name" }, { col: "a" }, { col: "b" }, { col: "c" }]);
  });
  it("moved, the names staying first", () => {
    const order = (c: typeof cols) => c.map((x) => x.col).join("");
    expect(order(columnMoved(cols, "c", 1))).toBe("namecab");
    expect(order(columnMoved(cols, "a", 0))).toBe("nameabc");
    expect(order(columnMoved(cols, "a", 9))).toBe("namebca");
    expect(columnMoved(cols, "b", 2)).toBe(cols);
    expect(columnMoved(cols, "name", 2)).toBe(cols);
    expect(columnMoved(cols, "b", 1)[1]).toEqual({ col: "b", w: 90 });
  });
  it("hidden, and shown again at its own place", () => {
    const order = ["name", "a", "b", "c", "where"];
    const without = columnShown(cols, "b", false, order);
    expect(without.map((c) => c.col)).toEqual(["name", "a", "c"]);
    expect(columnShown(without, "b", true, order).map((c) => c.col)).toEqual(["name", "a", "b", "c"]);
    expect(columnShown(without, "where", true, order).at(-1)).toEqual({ col: "where" });
    expect(columnShown(cols, "name", false, order)).toBe(cols);
    expect(columnShown([{ col: "name" }], "c", true, order).map((c) => c.col)).toEqual(["name", "c"]);
  });
});
