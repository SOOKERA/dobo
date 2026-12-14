// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// W7 fix round (audit design/canvas/audit/W7.md), the rules as they behave: a crop frame's keys as
// seen on a turned picture (M4), what a key does while a crop is open (M1, L1, L2), a crop never
// smaller than the least it is stored at (L7), a thread meeting a turned picture's own outline (the
// owner's call), and the lists the Wall keeps as they were after a write that changes no place
// (the speed audit's item 2).
import { describe, expect, it } from "vitest";
import { cropByKey, cropDrag, cropEnd, cropKeyPlan, cropStart, fromLocal, type CropFrame } from "./wallCrop";
import { CROP_MIN } from "./wallStyle";
import { ShapeCache, anchor, dotAt, type End } from "./wallThreads";
import { keptItems, keptList, placesKey, sameList } from "./wallPace";

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
/** A local delta as seen on screen (the box turned by `deg`). */
const seen = (d: { x: number; y: number }, deg: number) => fromLocal(d, deg);
/** A frame: the whole picture 400 × 200, the part kept 200 × 100 in its middle. */
const frame = (): CropFrame => ({ full: { x: -100, y: -50, w: 400, h: 200 }, rect: { x: 0, y: 0, w: 200, h: 100 } });
const centre = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

describe("a crop frame's keys, as seen on screen (audit M4)", () => {
  for (const deg of [0, 90, 180, -90, 45]) {
    it(`the arrows move it the way they point, the picture turned ${deg}°`, () => {
      for (const dir of [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ]) {
        const f = frame();
        const r = cropByKey(f, deg, dir, false, 10, 4);
        const a = centre(f.rect);
        const b = centre(r);
        const d = seen({ x: b.x - a.x, y: b.y - a.y }, deg);
        expect(close(d.x, dir.x * 10, 1e-6) && close(d.y, dir.y * 10, 1e-6), JSON.stringify({ deg, dir, d })).toBe(true);
        expect([r.w, r.h]).toEqual([200, 100]);
      }
    });
  }
  for (const deg of [0, 90, 180, -90]) {
    it(`Ctrl+→ grows it rightwards as seen and Ctrl+↓ downwards, the picture turned ${deg}°`, () => {
      const f = frame();
      // (What is seen: the frame's four corners on screen, before and after.)
      const extent = (b: { x: number; y: number; w: number; h: number }) => {
        const pts = [
          { x: b.x, y: b.y },
          { x: b.x + b.w, y: b.y },
          { x: b.x, y: b.y + b.h },
          { x: b.x + b.w, y: b.y + b.h },
        ].map((p) => seen(p, deg));
        return { l: Math.min(...pts.map((p) => p.x)), r: Math.max(...pts.map((p) => p.x)), t: Math.min(...pts.map((p) => p.y)), b: Math.max(...pts.map((p) => p.y)) };
      };
      const e0 = extent(f.rect);
      const right = extent(cropByKey(f, deg, { x: 1, y: 0 }, true, 10, 4));
      expect(close(right.r, e0.r + 10) && close(right.l, e0.l) && close(right.t, e0.t) && close(right.b, e0.b), JSON.stringify({ deg, e0, right })).toBe(true);
      const narrower = extent(cropByKey(f, deg, { x: -1, y: 0 }, true, 10, 4));
      expect(close(narrower.r, e0.r - 10) && close(narrower.l, e0.l), JSON.stringify({ deg, narrower })).toBe(true);
      const down = extent(cropByKey(f, deg, { x: 0, y: 1 }, true, 10, 4));
      expect(close(down.b, e0.b + 10) && close(down.t, e0.t) && close(down.l, e0.l), JSON.stringify({ deg, down })).toBe(true);
    });
  }
  it("kept inside the whole picture, whatever the turn", () => {
    const f = frame();
    const r = cropByKey(f, 90, { x: 1, y: 0 }, false, 1000, 4);
    expect(r.y).toBeCloseTo(-50);
  });
});

describe("a key while a crop is open (audit M1, L1, L2)", () => {
  const k = (key: string, o: Partial<{ latin: string; ctrl: boolean; shift: boolean; alt: boolean }> = {}) => ({ key, latin: o.latin ?? key.toLowerCase(), ctrl: !!o.ctrl, shift: !!o.shift, alt: !!o.alt });
  it("Ctrl+Z leaves the crop and goes no further (the step before is never undone); Ctrl+Y is eaten", () => {
    for (const on of ["frame", "tool", "input", "menu"] as const) {
      expect(cropKeyPlan(k("z", { ctrl: true }), on)).toEqual({ do: "cancel" });
      expect(cropKeyPlan(k("y", { ctrl: true }), on)).toEqual({ do: "eat" });
      expect(cropKeyPlan(k("Z", { latin: "z", ctrl: true, shift: true }), on)).toEqual({ do: "eat" });
    }
  });
  it("Esc with a menu open closes the menu first, then leaves the crop", () => {
    expect(cropKeyPlan(k("Escape"), "menu")).toEqual({ do: "pass" });
    expect(cropKeyPlan(k("Escape"), "frame")).toEqual({ do: "cancel" });
    expect(cropKeyPlan(k("Escape"), "tool")).toEqual({ do: "cancel" });
  });
  it("another control of the bar keeps its own keys: ← → along it, Enter presses it", () => {
    expect(cropKeyPlan(k("ArrowRight"), "tool")).toEqual({ do: "pass" });
    expect(cropKeyPlan(k("Enter"), "tool")).toEqual({ do: "pass" });
    expect(cropKeyPlan(k("Enter"), "menu")).toEqual({ do: "pass" });
  });
  it("on the frame (the Crop button too): Enter keeps it, the arrows move it, Ctrl+arrows size it", () => {
    expect(cropKeyPlan(k("Enter"), "frame")).toEqual({ do: "keep" });
    expect(cropKeyPlan(k("ArrowLeft"), "frame")).toEqual({ do: "move", dir: { x: -1, y: 0 } });
    expect(cropKeyPlan(k("ArrowDown", { ctrl: true }), "frame")).toEqual({ do: "size", dir: { x: 0, y: 1 } });
    // (Never in a field, nor with Alt.)
    expect(cropKeyPlan(k("ArrowLeft"), "input")).toEqual({ do: "pass" });
    expect(cropKeyPlan(k("ArrowLeft", { alt: true }), "frame")).toEqual({ do: "pass" });
    expect(cropKeyPlan(k("Enter"), "input")).toEqual({ do: "keep" });
  });
});

describe("a very small crop never squeezes its picture (audit L7)", () => {
  it("the frame stops at a hundredth of the whole picture a side, so its box shows what its crop does", () => {
    // (A picture already cropped to a tenth, 300 × 300 at 100 %: its whole is 3000 wide.)
    const spot = { x: 0, y: 0, w: 300, h: 300, rotation: 0 };
    const look = { flip_x: false, flip_y: false };
    const f = cropStart(spot, { x: 0.45, y: 0.45, w: 0.1, h: 0.1 }, look);
    expect(f.full.w).toBeCloseTo(3000);
    const rect = cropDrag(f.rect, f.full, "br", -295, -295, 12);
    expect(rect.w).toBeCloseTo(CROP_MIN * f.full.w);
    const out = cropEnd(spot, { full: f.full, rect }, look);
    // (Its box and its crop agree: the file's px per box px the same both ways.)
    expect(out.crop!.w).toBeCloseTo(CROP_MIN);
    expect(out.spot.w / out.crop!.w).toBeCloseTo(f.full.w);
    expect(out.spot.h / out.crop!.h).toBeCloseTo(f.full.h);
  });
});

describe("a thread meets a turned picture's own outline (W7 fix round, the owner's call)", () => {
  const upright = (x: number, y: number, w: number, h: number, deg: number) => {
    const c = Math.abs(Math.cos((deg * Math.PI) / 180));
    const s = Math.abs(Math.sin((deg * Math.PI) / 180));
    const W = w * c + h * s;
    const H = w * s + h * c;
    return { x: x + w / 2 - W / 2, y: y + h / 2 - H / 2, w: W, h: H };
  };
  it("a square at 45°: its corners are where its sides' threads meet it", () => {
    const e: End = { box: upright(0, 0, 100, 100, 45), turn: { deg: 45, w: 100, h: 100 } };
    const r = anchor(e, "r");
    expect(r.x).toBeCloseTo(50 + 50 * Math.SQRT2);
    expect(r.y).toBeCloseTo(50);
    const t = anchor(e, "t");
    expect(t.x).toBeCloseTo(50);
    expect(t.y).toBeCloseTo(50 - 50 * Math.SQRT2);
  });
  it("a picture at 30°: the point is on its turned outline, inside the upright box round it", () => {
    const e: End = { box: upright(0, 0, 200, 100, 30), turn: { deg: 30, w: 200, h: 100 } };
    for (const side of ["t", "r", "b", "l"] as const) {
      const p = anchor(e, side);
      // (In the picture's own frame, from its middle: on one of its sides.)
      const l = fromLocal({ x: p.x - 100, y: p.y - 50 }, -30);
      const onSide = close(Math.abs(l.x), 100, 1e-6) ? Math.abs(l.y) <= 50 + 1e-6 : close(Math.abs(l.y), 50, 1e-6) && Math.abs(l.x) <= 100 + 1e-6;
      expect(onSide, JSON.stringify({ side, p, l })).toBe(true);
      expect(p.x >= e.box.x - 1e-6 && p.x <= e.box.x + e.box.w + 1e-6 && p.y >= e.box.y - 1e-6 && p.y <= e.box.y + e.box.h + 1e-6).toBe(true);
    }
    // (A side's dot is just out of that point.)
    const d = dotAt(e, "r", 16);
    expect(d.x).toBeCloseTo(anchor(e, "r").x + 16);
  });
  it("upright (or a whole turn), as before", () => {
    const box = { x: 10, y: 20, w: 200, h: 100 };
    expect(anchor({ box, turn: { deg: 0, w: 200, h: 100 } }, "r")).toEqual(anchor({ box }, "r"));
    expect(anchor({ box, turn: { deg: 360, w: 200, h: 100 } }, "b")).toEqual(anchor({ box }, "b"));
  });
  it("a thread's shape is worked out again when its picture turns, even if its upright box stays", () => {
    const cache = new ShapeCache();
    const a: End = { box: { x: 0, y: 0, w: 100, h: 100 } };
    const b = (deg: number): End => ({ box: { x: 300, y: 0, w: 100, h: 100 }, turn: { deg, w: 100, h: 100 } });
    const s1 = cache.get("t", a, b(90), {}, "line", 1);
    // (90° and −90° make the same upright box, and here the same outline: the same shape is fine;
    // 30° makes another.)
    const s2 = cache.get("t", a, b(30), {}, "line", 1);
    expect(s2).not.toBe(s1);
    expect(cache.get("t", a, b(30), {}, "line", 1)).toBe(s2);
  });
});

describe("what the Wall keeps after a write that changes no place (the speed audit's item 2)", () => {
  const row = (id: string, o: Partial<{ x: number; z: number; rotation: number; style: Record<string, unknown> }> = {}) => ({ id, x: o.x ?? 0, y: 0, w: 10, h: 10, rotation: o.rotation ?? 0, z: o.z ?? 1, style: o.style ?? {} });
  it("the same things: the very same list", () => {
    const a = row("a");
    const b = row("b");
    const was = [a, b];
    expect(sameList(was, [a, b])).toBe(true);
    expect(keptList(was, [a, b])).toBe(was);
    const c = { ...b };
    expect(keptList(was, [a, c])).not.toBe(was);
    expect(sameList([a, b], [b, a])).toBe(false);
  });
  it("a look changed (grey, see-through): the places' key is the same; a move, a size, a turn or a stack is not", () => {
    const rows = [row("a"), row("b")];
    const k = placesKey(rows);
    expect(placesKey([rows[0], { ...rows[1], style: { grey: true } }])).toBe(k);
    expect(placesKey([rows[0], { ...rows[1], x: 1 }])).not.toBe(k);
    expect(placesKey([rows[0], { ...rows[1], rotation: 90 }])).not.toBe(k);
    expect(placesKey([rows[0], { ...rows[1], z: 2 }])).not.toBe(k);
  });
  it("items worked out again keep those unchanged as the very same objects", () => {
    type P = { row: { id: string }; rank: number };
    const r1 = { id: "1" };
    const r2 = { id: "2" };
    const was: P[] = [
      { row: r1, rank: 1 },
      { row: r2, rank: 2 },
    ];
    const same = (a: P, b: P) => a.row === b.row && a.rank === b.rank;
    const key = (p: P) => p.row.id;
    // (Nothing changed: the list itself.)
    expect(
      keptItems(
        was,
        [
          { row: r1, rank: 1 },
          { row: r2, rank: 2 },
        ],
        key,
        same,
      ),
    ).toBe(was);
    // (One changed: a new list, the other the very same object.)
    const r2b = { id: "2" };
    const now = keptItems(
      was,
      [
        { row: r1, rank: 1 },
        { row: r2b, rank: 2 },
      ],
      key,
      same,
    );
    expect(now).not.toBe(was);
    expect(now[0]).toBe(was[0]);
    expect(now[1]).not.toBe(was[1]);
  });
});
