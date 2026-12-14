// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W0b: its pure geometry (wallGeo.ts): the camera, Fit, the culling grid, which size of a
// picture shows, the first spots and the reading order.
import { describe, expect, it } from "vitest";
import { arrange } from "./arrange";
import {
  CullGrid,
  FIT_MARGIN,
  ZOOM_STEPS,
  clampZoom,
  drawn,
  fit,
  freeSpots,
  pickRung,
  readingOrder,
  seedSpots,
  stepZoom,
  toStage,
  toWorld,
  viewBox,
  zoomAbout,
  type Camera,
} from "./wallGeo";

const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

describe("the camera", () => {
  it("stage ↔ world round trips, at any zoom and offset", () => {
    for (const cam of [
      { x: 0, y: 0, zoom: 1 },
      { x: -586, y: 24, zoom: 0.68 },
      { x: 300.5, y: -120, zoom: 3 },
    ]) {
      for (const p of [
        { x: 0, y: 0 },
        { x: 640, y: 380 },
        { x: -20, y: 9999 },
      ]) {
        const back = toStage(cam, toWorld(cam, p));
        close(back.x, p.x);
        close(back.y, p.y);
      }
    }
    // A world point shows at p × zoom + offset.
    expect(toStage({ x: 10, y: 20, zoom: 2 }, { x: 5, y: 5 })).toEqual({ x: 20, y: 30 });
  });

  it("zooms about the pointer: the world point under it stays under it", () => {
    const cam: Camera = { x: -200, y: 50, zoom: 0.75 };
    const at = { x: 412, y: 233 };
    const under = toWorld(cam, at);
    const next = zoomAbout(cam, 2, at);
    expect(next.zoom).toBe(2);
    const still = toStage(next, under);
    close(still.x, at.x);
    close(still.y, at.y);
  });

  it("keeps the zoom between 10 % and 400 %", () => {
    expect(clampZoom(0.01)).toBe(0.1);
    expect(clampZoom(9)).toBe(4);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(zoomAbout({ x: 0, y: 0, zoom: 1 }, 12, { x: 0, y: 0 }).zoom).toBe(4);
  });

  it("steps through 10 25 33 50 67 75 90 100 125 150 200 300 400, from between two too", () => {
    expect([...ZOOM_STEPS]).toEqual([0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3, 4]);
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(0.8, 1)).toBe(0.9);
    expect(stepZoom(0.8, -1)).toBe(0.75);
    expect(stepZoom(4, 1)).toBe(4);
    expect(stepZoom(0.1, -1)).toBe(0.1);
    // (A zoom a hair off a step counts as that step.)
    expect(stepZoom(0.999, 1)).toBe(1.25);
  });
});

describe("Fit", () => {
  const stage = { w: 1000, h: 600 };

  it("shows everything with 48 px around it, centred", () => {
    const boxes = [
      { x: 0, y: 0, w: 2000, h: 400 },
      { x: 1800, y: 900, w: 200, h: 100 },
    ];
    const cam = fit(boxes, stage);
    // Bounds 2000 × 1000: (1000 − 96) / 2000 = 0.452 wide, (600 − 96) / 1000 = 0.504 tall.
    close(cam.zoom, (1000 - 2 * FIT_MARGIN) / 2000);
    const tl = toStage(cam, { x: 0, y: 0 });
    const br = toStage(cam, { x: 2000, y: 1000 });
    close(tl.x, FIT_MARGIN);
    close(br.x, 1000 - FIT_MARGIN);
    close((tl.y + br.y) / 2, 300);
  });

  it("never above 100 %: a small wall stays at its size, centred", () => {
    const cam = fit([{ x: 100, y: 100, w: 200, h: 100 }], stage);
    expect(cam.zoom).toBe(1);
    expect(toStage(cam, { x: 200, y: 150 })).toEqual({ x: 500, y: 300 });
  });

  it("never below 10 %", () => {
    expect(fit([{ x: 0, y: 0, w: 1e6, h: 10 }], stage).zoom).toBe(0.1);
  });

  it("an empty wall: 100 % at its origin", () => {
    expect(fit([], stage)).toEqual({ x: FIT_MARGIN, y: FIT_MARGIN, zoom: 1 });
  });
});

describe("the culling grid", () => {
  it("finds what meets an area, across cells and below zero", () => {
    const g = new CullGrid();
    g.set("a", { x: 10, y: 10, w: 100, h: 100 });
    g.set("big", { x: -900, y: -900, w: 3000, h: 3000 });
    g.set("far", { x: 5000, y: 5000, w: 10, h: 10 });
    expect([...g.query({ x: 0, y: 0, w: 50, h: 50 })].sort()).toEqual(["a", "big"]);
    expect([...g.query({ x: 4990, y: 4990, w: 5, h: 5 })]).toEqual([]);
    expect([...g.query({ x: 4990, y: 4990, w: 20, h: 20 })]).toEqual(["far"]);
    expect(g.size).toBe(3);
  });

  it("a box (or a view) wider than CELLS_MAX cells is checked box by box, never cell by cell", () => {
    const g = new CullGrid();
    g.set("huge", { x: -5e6, y: -5e6, w: 1e7, h: 1e7 });
    g.set("a", { x: 10, y: 10, w: 10, h: 10 });
    g.set("odd", { x: NaN, y: 0, w: 10, h: 10 });
    const at = performance.now();
    expect([...g.query({ x: 0, y: 0, w: 50, h: 50 })].sort()).toEqual(["a", "huge"]);
    expect([...g.query({ x: 6e6, y: 0, w: 5, h: 5 })]).toEqual([]);
    // A view the size of the world: every box checked once.
    expect([...g.query({ x: -1e7, y: -1e7, w: 2e7, h: 2e7 })].sort()).toEqual(["a", "huge"]);
    g.set("huge", { x: 0, y: 0, w: 100, h: 100 });
    expect([...g.query({ x: 60, y: 60, w: 5, h: 5 })]).toEqual(["huge"]);
    g.delete("huge");
    g.delete("odd");
    expect(g.size).toBe(1);
    expect(performance.now() - at).toBeLessThan(200);
  });

  it("at the edges: touching counts, one px away doesn't", () => {
    const g = new CullGrid();
    g.set("a", { x: 512, y: 0, w: 10, h: 10 });
    expect(g.query({ x: 500, y: 0, w: 12, h: 10 }).has("a")).toBe(true);
    expect(g.query({ x: 500, y: 0, w: 11, h: 10 }).has("a")).toBe(false);
  });

  it("re-lists a thing moved, and forgets one deleted", () => {
    const g = new CullGrid();
    g.set("a", { x: 0, y: 0, w: 10, h: 10 });
    g.set("a", { x: 2000, y: 0, w: 10, h: 10 });
    expect(g.query({ x: 0, y: 0, w: 100, h: 100 }).has("a")).toBe(false);
    expect(g.query({ x: 1990, y: 0, w: 100, h: 100 }).has("a")).toBe(true);
    g.delete("a");
    expect(g.size).toBe(0);
    expect(g.query({ x: 1990, y: 0, w: 100, h: 100 }).size).toBe(0);
  });

  it("draws the view and one screen of margin around it, no further", () => {
    const stage = { w: 800, h: 500 };
    const cam: Camera = { x: 0, y: 0, zoom: 0.5 };
    // The view is world 0..1600 × 0..1000; with one screen each side, −1600..3200 × −1000..2000.
    expect(viewBox(cam, stage, 1)).toEqual({ x: -1600, y: -1000, w: 4800, h: 3000 });
    const g = new CullGrid();
    g.set("in", { x: 100, y: 100, w: 10, h: 10 });
    g.set("margin", { x: 3100, y: 100, w: 10, h: 10 });
    g.set("beyond", { x: 3300, y: 100, w: 10, h: 10 });
    g.set("above", { x: 0, y: -1200, w: 10, h: 10 });
    expect([...drawn(g, cam, stage)].sort()).toEqual(["in", "margin"]);
  });
});

describe("which size of a picture shows", () => {
  const photo = { px_w: 6000, px_h: 4000 };

  it("the smallest rung at least its size on screen × DPR (1, 1.5, 2)", () => {
    expect(pickRung(photo, 300, 1)).toBe(512);
    expect(pickRung(photo, 300, 1.5)).toBe(512);
    expect(pickRung(photo, 300, 2)).toBe(1024);
    expect(pickRung(photo, 120, 2)).toBe(256);
    expect(pickRung(photo, 1000, 2)).toBe(2048);
  });

  it("none big enough: the biggest it can have, never the big original", () => {
    expect(pickRung(photo, 1500, 2)).toBe(2048);
    expect(pickRung({ px_w: 3000, px_h: 2000 }, 2000, 1.5)).toBe(2048);
  });

  it("a small original is its own rung above its size: it shows itself", () => {
    const small = { px_w: 800, px_h: 600 };
    expect(pickRung(small, 300, 1)).toBe(512);
    expect(pickRung(small, 300, 2)).toBe("original");
    expect(pickRung(small, 600, 1.5)).toBe("original");
    // (No rung at or above its own long side.)
    expect(pickRung({ px_w: 512, px_h: 300 }, 400, 1)).toBe("original");
  });

  it("an animated picture shows its still rung; its original only live and under 8 MB", () => {
    const gif = { px_w: 800, px_h: 600, animated: true };
    expect(pickRung(gif, 300, 2)).toBe(512);
    expect(pickRung(gif, 300, 2, { live: true, bytes: 2_000_000 })).toBe("original");
    expect(pickRung(gif, 300, 2, { live: true, bytes: 9_000_000 })).toBe(512);
    expect(pickRung(gif, 300, 2, { live: false, bytes: 2_000_000 })).toBe(512);
    // Too small for any rung: its smallest rung all the same, a still at its own size (W2b fix
    // round, audit M2); not known yet whether it moves: nothing, a moment.
    expect(pickRung({ px_w: 200, px_h: 200, animated: true }, 200, 1)).toBe(256);
    expect(pickRung({ px_w: 120, px_h: 120, animated: true }, 1, 1)).toBe(256);
    expect(pickRung({ px_w: 200, px_h: 200, animated: true, known: false }, 200, 1)).toBe("none");
    expect(pickRung({ px_w: 200, px_h: 200, animated: true }, 200, 1, { live: true, bytes: 40_000 })).toBe("original");
  });

  it("over 100 MP or unreadable: the plain tile", () => {
    expect(pickRung({ px_w: 12000, px_h: 9000 }, 300, 1)).toBe("tile");
    expect(pickRung({ px_w: null, px_h: null }, 300, 1)).toBe("tile");
    expect(pickRung({ px_w: 0, px_h: 10 }, 300, 1)).toBe("tile");
  });
});

describe("spots", () => {
  it("a note's first spot is its column spot, its column's width, its height its own", () => {
    const heights: Record<number, number> = { 1: 200, 2: 120, 3: 300, 4: 90 };
    const { pos } = arrange({ ids: [1, 2, 3, 4], wide: (id) => id === 3, height: (id) => heights[id], cols: 3, colW: 248, gap: 18 });
    const spots = seedSpots(pos);
    expect(spots.size).toBe(4);
    for (const [id, b] of pos) expect(spots.get(id)).toEqual({ x: b.x, y: b.y, w: b.w, h: 0, rotation: 0 });
    expect(spots.get(3)!.w).toBe(248 * 2 + 18);
  });

  it("free spots go right of everything, in a row of 248 + 18", () => {
    expect(freeSpots([], 2)).toEqual([
      { x: 0, y: 0 },
      { x: 266, y: 0 },
    ]);
    const boxes = [
      { x: 100, y: 40, w: 250, h: 0 },
      { x: 500, y: 300, w: 200, h: 100 },
    ];
    expect(freeSpots(boxes, 3)).toEqual([
      { x: 718, y: 40 },
      { x: 984, y: 40 },
      { x: 1250, y: 40 },
    ]);
  });

  it("reading order: by rows of 120 world px, then left to right", () => {
    const things = [
      { id: "c", x: 900, y: 10 },
      { id: "a", x: 0, y: 100 },
      { id: "b", x: 400, y: 0 },
      { id: "d", x: 50, y: 130 },
      { id: "e", x: 10, y: 500 },
    ];
    expect(readingOrder(things)).toEqual(["a", "b", "c", "d", "e"]);
  });
});
