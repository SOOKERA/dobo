// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1a, its view (wallView.ts): which board has a Wall (none in All nor in a folder), the
// wheel and the keys on its camera with both wheel settings, the paper's grain moving with the pan
// modulo its tile, narrow or wide with its hysteresis, the glide's spots from the board's hands (a
// fake origin, the note size 1.15, a scroll), the glide's plan, and where the notes sit before
// their rows are written.
import { describe, expect, it } from "vitest";
import {
  GLIDE_MAX,
  GLIDE_STAGGER,
  GLIDE_STEPS,
  HOME_AT,
  HYSTERESIS,
  NARROW_AT,
  cameraBetween,
  columnBox,
  columnsCamera,
  glidePlan,
  glideTransform,
  homeCamera,
  isNarrow,
  noteSpots,
  panBy,
  paperShift,
  screenBox,
  stepCamera,
  wallKeyOf,
  wheelCamera,
  zoomCamera,
  type BoardSpots,
} from "./wallView";
import { freeSpots, toStage, toWorld, type Camera } from "./wallGeo";
import type { Box } from "./arrange";
import type { WallItem } from "./types";

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);

describe("which board has a Wall", () => {
  it("a board, and each space's main board; never All nor a folder", () => {
    expect(wallKeyOf("work", { id: 7, kind: "board" })).toBe("7");
    expect(wallKeyOf("all", { id: 7, kind: "board" })).toBe("7");
    expect(wallKeyOf("work", null)).toBe("main:work");
    expect(wallKeyOf("personal", null)).toBe("main:personal");
    expect(wallKeyOf("all", null)).toBeNull();
    expect(wallKeyOf("work", { id: 3, kind: "folder" })).toBeNull();
  });
});

describe("the camera", () => {
  const cam: Camera = { x: 40, y: -20, zoom: 1.5 };
  const page = { w: 1000, h: 600 };
  const turn = (dx: number, dy: number, more: Partial<{ mode: number; ctrl: boolean; shift: boolean }> = {}) => ({ dx, dy, mode: 0, ctrl: false, shift: false, ...more });

  it("the wheel pans by default (Shift: sideways), lines and pages counted in px", () => {
    expect(wheelCamera(cam, turn(10, 30), { x: 0, y: 0 }, "pan", page)).toEqual({ x: 30, y: -50, zoom: 1.5 });
    expect(wheelCamera(cam, turn(0, 30, { shift: true }), { x: 0, y: 0 }, "pan", page)).toEqual({ x: 10, y: -20, zoom: 1.5 });
    expect(wheelCamera(cam, turn(0, 3, { mode: 1 }), { x: 0, y: 0 }, "pan", page)).toEqual({ x: 40, y: -68, zoom: 1.5 });
    expect(wheelCamera(cam, turn(0, 1, { mode: 2 }), { x: 0, y: 0 }, "pan", page)).toEqual({ x: 40, y: -620, zoom: 1.5 });
  });

  it("Ctrl + wheel zooms about the pointer, the point under it staying; with the setting “zoom”, the wheel alone", () => {
    const at = { x: 300, y: 200 };
    for (const [c, wheel] of [
      [true, "pan"],
      [false, "zoom"],
      [true, "zoom"],
    ] as const) {
      const before = toWorld(cam, at);
      const z = wheelCamera(cam, turn(0, -100, { ctrl: c }), at, wheel, page);
      expect(z.zoom).toBeGreaterThan(cam.zoom);
      const after = toWorld(z, at);
      near(after.x, before.x);
      near(after.y, before.y);
      expect(wheelCamera(cam, turn(0, 100, { ctrl: c }), at, wheel, page).zoom).toBeLessThan(cam.zoom);
    }
    // (Held to 10–400 %.)
    expect(wheelCamera({ ...cam, zoom: 3.9 }, turn(0, -5000, { ctrl: true }), at, "pan", page).zoom).toBe(4);
    expect(wheelCamera({ ...cam, zoom: 0.11 }, turn(0, 5000, { ctrl: true }), at, "pan", page).zoom).toBe(0.1);
  });

  it("+ and − step about the middle; 100 % and a drag", () => {
    const up = stepCamera({ x: 0, y: 0, zoom: 1 }, 1, page);
    expect(up.zoom).toBe(1.25);
    const mid = { x: 500, y: 300 };
    near(toWorld(up, mid).x, toWorld({ x: 0, y: 0, zoom: 1 }, mid).x);
    expect(stepCamera({ x: 0, y: 0, zoom: 1 }, -1, page).zoom).toBe(0.9);
    expect(zoomCamera(cam, 1, page).zoom).toBe(1);
    expect(panBy(cam, 5, -7)).toEqual({ x: 45, y: -27, zoom: 1.5 });
  });

  it("an ease between two cameras starts and ends on them", () => {
    const a = { x: 0, y: 0, zoom: 1 };
    const b = { x: -300, y: 80, zoom: 0.7 };
    const s0 = cameraBetween(a, b, 0, page);
    const s1 = cameraBetween(a, b, 1, page);
    for (const k of ["x", "y", "zoom"] as const) {
      near(s0[k], a[k]);
      near(s1[k], b[k]);
    }
  });

  it("with none saved, what is on the Wall from its top-left corner, at the note size", () => {
    expect(homeCamera([], 1.15)).toEqual({ x: HOME_AT.x, y: HOME_AT.y, zoom: 1.15 });
    const c = homeCamera(
      [
        { x: 566, y: 142 },
        { x: 880, y: 98 },
      ],
      1,
    );
    expect(toStage(c, { x: 566, y: 98 })).toEqual(HOME_AT);
  });
});

describe("the paper", () => {
  it("moves with the pan modulo its tile, one tile up and left at most, never scaled", () => {
    for (const tile of [18, 100, 256, 280, 512]) {
      for (const p of [0, 1, 17, tile - 1, tile, tile + 5, -1, -tile, -tile - 5, 12345.5, -9876.25]) {
        const s = paperShift({ x: p, y: -p }, tile);
        for (const v of [s.x, s.y]) {
          expect(v).toBeGreaterThanOrEqual(-tile);
          expect(v).toBeLessThan(0);
        }
        // (A tile further is the same grain.)
        near(paperShift({ x: p + tile, y: 0 }, tile).x, s.x);
        // (The grain lines up with the pan: shift ≡ pan, modulo the tile.)
        const m = (((s.x - p) % tile) + tile) % tile;
        expect(Math.min(m, tile - m)).toBeLessThan(1e-6);
      }
    }
  });
});

describe("narrow or wide", () => {
  it("narrow under 760 px, wide again only from 776 px", () => {
    expect(isNarrow(759, false)).toBe(true);
    expect(isNarrow(760, false)).toBe(false);
    expect(isNarrow(770, true)).toBe(true);
    expect(isNarrow(NARROW_AT + HYSTERESIS - 1, true)).toBe(true);
    expect(isNarrow(NARROW_AT + HYSTERESIS, true)).toBe(false);
    // (Not measured yet: as it was.)
    expect(isNarrow(0, true)).toBe(true);
    expect(isNarrow(0, false)).toBe(false);
  });
});

describe("the glide's spots", () => {
  // The board at (24, 130) on the page, already scrolled 400 px: its origin is 400 px higher. The
  // note size 1.15. The stage's corner at (24, 118).
  const pos = new Map<number, Box>([
    [1, { x: 0, y: 0, w: 248, h: 180 }],
    [2, { x: 266, y: 400, w: 248, h: 120 }],
  ]);
  const sp: BoardSpots = { origin: { x: 24, y: 130 - 400 }, z: 1.15, pos, at: (id) => (id === 2 ? { x: 266, y: 380 } : null) };
  const stage = { left: 24, top: 118 };

  it("a note's box on screen is the origin plus its spot × the note size, less the stage's corner (where a gliding one is now)", () => {
    expect(columnBox(sp, 1, stage)).toEqual({ x: 0, y: 130 - 400 - 118, w: 248 * 1.15, h: 180 * 1.15 });
    const b = columnBox(sp, 2, stage)!;
    near(b.x, 266 * 1.15);
    near(b.y, 130 - 400 + 380 * 1.15 - 118);
    expect(columnBox(sp, 9, stage)).toBeNull();
  });

  it("the first opening's camera shows each note where the columns show it: nothing moves", () => {
    const c = columnsCamera(sp, stage);
    expect(c.zoom).toBe(1.15);
    const b = columnBox(sp, 1, stage)!;
    const s = screenBox(c, { x: 0, y: 0, w: 248 }, 180);
    for (const k of ["x", "y", "w", "h"] as const) near(s[k], b[k]);
    // (Its glide is from where it is to where it is.)
    expect(glideTransform(b, { w: 248 }, c)).toEqual({ x: 0, y: 0, s: 1 });
  });

  it("a card's glide starts at its column box: its transform in the world maps it there", () => {
    const cam = { x: -100, y: 60, zoom: 0.8 };
    const col = columnBox(sp, 2, stage)!;
    const t = glideTransform(col, { w: 260 }, cam);
    // (The card's top-left, moved by the transform, through the camera: the column box's.)
    const tl = toStage(cam, { x: t.x, y: t.y });
    near(tl.x, col.x);
    near(tl.y, col.y);
    near(260 * t.s * cam.zoom, col.w);
  });
});

describe("the glide's plan", () => {
  const stage = { w: 1000, h: 600 };
  const at = (x: number, y: number): Box => ({ x, y, w: 200, h: 150 });

  it("those seen at either end glide, in reading order, each 20 ms after the one before, never more than 8 steps", () => {
    const notes = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, from: at((i % 4) * 220, Math.floor(i / 4) * 170), to: at(2000, 2000) }));
    const p = glidePlan(notes, stage);
    expect(p.glide.map((g) => g.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(p.glide.map((g) => g.delay)).toEqual([0, 20, 40, 60, 80, 100, 120, 140, 160, 160, 160, 160]);
    expect(Math.max(...p.glide.map((g) => g.delay))).toBe(GLIDE_STEPS * GLIDE_STAGGER);
    expect(p.fade).toEqual([]);
  });

  it("at most 60 glide; the rest seen fade; those seen at neither end just appear", () => {
    const seen = Array.from({ length: 70 }, (_, i) => ({ id: i + 1, from: at(i * 10, 10), to: at(i * 10, 10) }));
    const away = { id: 999, from: at(5000, 5000), to: at(-5000, 0) };
    const onlyTo = { id: 500, from: null, to: at(10, 10) };
    const p = glidePlan([...seen, away, onlyTo], stage);
    expect(p.glide).toHaveLength(GLIDE_MAX);
    expect(p.fade).toContain(500);
    expect(p.fade).toHaveLength(70 - GLIDE_MAX + 1);
    expect([...p.glide.map((g) => g.id), ...p.fade]).not.toContain(999);
  });
});

describe("where the notes sit", () => {
  const row = (id: string, note_id: number, x: number, y: number, kind: WallItem["kind"] = "note"): WallItem => ({
    id,
    board: "7",
    kind,
    note_id: kind === "note" ? note_id : null,
    path: null,
    sha256: null,
    px_w: null,
    px_h: null,
    text: null,
    x,
    y,
    w: 248,
    h: 0,
    rotation: 0,
    z: 0,
    style: {},
    created_at: 0,
    deleted_at: null,
  });
  const seed = new Map([
    [1, { x: 0, y: 0, w: 260, h: 0, rotation: 0 }],
    [2, { x: 278, y: 0, w: 260, h: 0, rotation: 0 }],
  ]);

  it("the first opening: every note at its spot in the columns", () => {
    const s = noteSpots([], [1, 2], seed);
    expect(s.get(1)).toEqual(seed.get(1));
    expect(s.get(2)).toEqual(seed.get(2));
  });

  it("rows win; a note with no row yet goes to the first free spot, as `wall.open` writes it", () => {
    const rows = [row("a", 1, 100, 50), row("z", 0, 900, 20, "zone")];
    const s = noteSpots(rows, [1, 2, 3], seed);
    expect(s.get(1)).toMatchObject({ x: 100, y: 50 });
    const free = freeSpots(
      rows.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h })),
      2,
    );
    // (The seed is the first opening's only: a Wall with notes on it gives free spots.)
    expect(s.get(2)).toMatchObject(free[0]);
    expect(s.get(3)).toMatchObject(free[1]);
    // (A visitor's row keeps its spot too.)
    expect(noteSpots([row("v", 42, 5, 6)], [], null).get(42)).toMatchObject({ x: 5, y: 6 });
  });
});
