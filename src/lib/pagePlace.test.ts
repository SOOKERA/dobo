// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a page is scrolled to, kept by its words (audit F7): the block at the window's top and how
// far it is scrolled past, found again in a page drawn fresh whose blocks above stand at a
// placeholder's height, never the pixels of the page as it was.
import { describe, expect, it } from "vitest";
import { blockOf, placeOf, putPlace } from "../components/page/pagePlace";
import { PAGE_TOP } from "./page.svelte";

/** A page of blocks of these heights (px), its writing starting `head` px down the scroller. */
function pageOf(heights: number[], head = 200, ids = true) {
  const scroller = {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 50 }) as DOMRect,
  };
  const blocks = heights.map((h, i) => ({
    dataset: ids ? { id: `b${i}` } : {},
    getBoundingClientRect() {
      const y = 50 + head + heights.slice(0, i).reduce((a, x) => a + x, 0) - scroller.scrollTop;
      return { top: y, bottom: y + h } as DOMRect;
    },
  }));
  const writing = { children: blocks as unknown as HTMLCollection } as Element;
  return { scroller: scroller as unknown as HTMLElement, writing };
}

describe("a page's place, kept by its words", () => {
  it("at its top, or above its writing: the pixels", () => {
    const p = pageOf([40, 40, 40]);
    expect(placeOf(p.scroller, p.writing)).toEqual(PAGE_TOP);
    p.scroller.scrollTop = 120;
    expect(placeOf(p.scroller, p.writing)).toEqual({ top: 120, id: null, at: -1, dy: 0 });
  });

  it("further down: the first block still in sight at the top, and how far it is scrolled past", () => {
    const p = pageOf(Array.from({ length: 300 }, (_, i) => 20 + (i % 7) * 10));
    p.scroller.scrollTop = 4321;
    const at = placeOf(p.scroller, p.writing);
    const b = blockOf(p.writing, at)!;
    expect(at.id).toBe(`b${at.at}`);
    const r = b.getBoundingClientRect();
    expect(r.top).toBeLessThanOrEqual(50);
    expect(r.bottom).toBeGreaterThan(50);
    expect(at.dy).toBe(50 - r.top);
  });

  it("drawn again with every block above at 26 px: the same words come back to the top (not the same pixels)", () => {
    const real = Array.from({ length: 200 }, (_, i) => 30 + (i % 5) * 18);
    const was = pageOf(real);
    was.scroller.scrollTop = 5000;
    const at = placeOf(was.scroller, was.writing);
    // (Fresh: the blocks above the place not laid out yet, each a 26 px placeholder.)
    const fresh = pageOf(real.map((h, i) => (i < at.at ? 26 : h)));
    expect(putPlace(fresh.scroller, fresh.writing, at)).toBe(true);
    const again = placeOf(fresh.scroller, fresh.writing);
    expect([again.id, again.dy]).toEqual([at.id, at.dy]);
    expect(fresh.scroller.scrollTop).toBeLessThan(5000);
  });

  it("blocks with no id (an old page): found by their place among the blocks", () => {
    const p = pageOf([50, 50, 50, 50, 50, 50], 0, false);
    p.scroller.scrollTop = 130;
    const at = placeOf(p.scroller, p.writing);
    expect([at.id, at.at, at.dy]).toEqual([null, 2, 30]);
    p.scroller.scrollTop = 0;
    putPlace(p.scroller, p.writing, at);
    expect(p.scroller.scrollTop).toBe(130);
  });

  it("its block gone meanwhile (the page changed): the pixels", () => {
    const p = pageOf([50, 50]);
    expect(putPlace(p.scroller, p.writing, { top: 77, id: "elsewhere", at: 9, dy: 4 })).toBe(false);
    expect(p.scroller.scrollTop).toBe(77);
  });
});
