// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// W7: a picture's tools, their geometry (lib/wallCrop.ts): the turn, the flips composing with it,
// the crop both ways round its flips and turn, actual size and reset, packing and aligning.
import { describe, expect, it } from "vitest";
import { actualSpot, alignTo, cropDrag, cropEnd, cropStart, fileCrop, flipSeen, freeTurn, lookMatrix, normTurn, quarterTurn, resetSpot, seenCrop, shelfPack, spotAt, toLocal, fromLocal, turnBetween, turnedBox, turnedCorners, turnedResize, uncropSpot } from "./wallCrop";
import { cropFrame } from "./wallStyle";
import type { WallSpot } from "./types";

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const sameBox = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, eps = 1e-6) => close(a.x, b.x, eps) && close(a.y, b.y, eps) && close(a.w, b.w, eps) && close(a.h, b.h, eps);
const spot = (x: number, y: number, w: number, h: number, rotation = 0): WallSpot => ({ x, y, w, h, rotation });
/** Where a point of a picture's box (local px) is on the world: the box turned about its middle. */
const onWorld = (s: WallSpot, p: { x: number; y: number }) => {
  const d = fromLocal({ x: p.x - s.w / 2, y: p.y - s.h / 2 }, s.rotation);
  return { x: s.x + s.w / 2 + d.x, y: s.y + s.h / 2 + d.y };
};
/** Where a point of the whole file (0–1) shows on the world, for a picture's spot and look: its
 * crop, then its flips, then its turn (as WallPicture draws it: wallStyle `cropFrame` in a box that
 * is flipped, then turned). */
const fileOnWorld = (s: WallSpot, look: { flip_x: boolean; flip_y: boolean; crop: { x: number; y: number; w: number; h: number } | null }, u: number, v: number) => {
  const f = cropFrame(look.crop) ?? { left: 0, top: 0, width: 100, height: 100 };
  // (In the box before its flips: the file drawn at the frame's percentages.)
  let x = ((f.left + u * f.width) / 100) * s.w;
  let y = ((f.top + v * f.height) / 100) * s.h;
  if (look.flip_x) x = s.w - x;
  if (look.flip_y) y = s.h - y;
  return onWorld(s, { x, y });
};

describe("a picture's turn", () => {
  it("keeps angles in (−180, 180], tidy", () => {
    expect(normTurn(0)).toBe(0);
    expect(normTurn(180)).toBe(180);
    expect(normTurn(-180)).toBe(180);
    expect(normTurn(270)).toBe(-90);
    expect(normTurn(-270)).toBe(90);
    expect(normTurn(720 + 45)).toBe(45);
    expect(normTurn(89.999999999)).toBe(90);
    expect(normTurn(Number.NaN)).toBe(0);
    expect(Object.is(normTurn(-0), 0)).toBe(true);
  });
  it("turns a quarter at a time, four of them back where it began", () => {
    let r = 0;
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) seen.push((r = quarterTurn(r)));
    expect(seen).toEqual([90, 180, -90, 0]);
    expect(quarterTurn(30, -1)).toBe(-60);
    // (Played the short way: a quarter turn from 180 to −90 is +90, never −270.)
    expect(turnBetween(180, -90)).toBe(90);
    expect(turnBetween(-90, 0)).toBe(90);
  });
  it("turns freely round its middle, snapping to 45° within 4°", () => {
    const c = { x: 0, y: 0 };
    expect(freeTurn(0, c, { x: 10, y: 0 }, { x: 0, y: 10 })).toBe(90);
    expect(freeTurn(0, c, { x: 10, y: 0 }, { x: 10, y: 10 * Math.tan((30 * Math.PI) / 180) })).toBeCloseTo(30, 6);
    // (Near a diagonal: on it. Shift's own free turn never snaps when `free`.)
    const near = { x: 10, y: 10 * Math.tan((47 * Math.PI) / 180) };
    expect(freeTurn(0, c, { x: 10, y: 0 }, near)).toBe(45);
    expect(freeTurn(0, c, { x: 10, y: 0 }, near, true)).toBeCloseTo(47, 4);
    expect(freeTurn(170, c, { x: 10, y: 0 }, { x: 0, y: 10 })).toBe(-100);
  });
  it("is bounded by an upright box round it (culling, snapping, lasso, packing)", () => {
    expect(turnedBox({ x: 0, y: 0, w: 200, h: 100 }, 0)).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(sameBox(turnedBox({ x: 0, y: 0, w: 200, h: 100 }, 90), { x: 50, y: -50, w: 100, h: 200 })).toBe(true);
    const t = turnedBox({ x: 0, y: 0, w: 100, h: 100 }, 45);
    expect(close(t.w, 100 * Math.SQRT2)).toBe(true);
    const corners = turnedCorners({ x: 0, y: 0, w: 200, h: 100 }, 30);
    const b = turnedBox({ x: 0, y: 0, w: 200, h: 100 }, 30);
    for (const p of corners) expect(p.x >= b.x - 1e-9 && p.x <= b.x + b.w + 1e-9 && p.y >= b.y - 1e-9 && p.y <= b.y + b.h + 1e-9).toBe(true);
    expect(Math.min(...corners.map((p) => p.x))).toBeCloseTo(b.x, 9);
    // (Its spot moved so that box lands somewhere: the box lands there, the spot by the same.)
    const s = spotAt(spot(10, 20, 200, 100, 30), 30, { x: 0, y: 0 });
    const t2 = turnedBox(s, 30);
    expect(close(t2.x, 0) && close(t2.y, 0)).toBe(true);
  });
  it("is pulled by a corner in its own frame, the opposite corner staying put on the world", () => {
    for (const deg of [0, 30, 90, -135]) {
      const s = spot(100, 50, 300, 200, deg);
      // (The bottom-right corner pulled: the top-left one stays.)
      const stay = onWorld(s, { x: 0, y: 0 });
      const pull = fromLocal({ x: 60, y: 20 }, deg);
      const b = turnedResize(s, deg, "br", pull.x, pull.y, false, 24);
      expect(close(b.w / b.h, 1.5)).toBe(true);
      expect(close(b.w, 360)).toBe(true);
      const after = onWorld({ ...b, rotation: deg }, { x: 0, y: 0 });
      expect(close(after.x, stay.x) && close(after.y, stay.y)).toBe(true);
      // (Free: each side as pulled; the top-left corner pulled, the bottom-right stays.)
      const stay2 = onWorld(s, { x: s.w, y: s.h });
      const f = turnedResize(s, deg, "tl", ...(Object.values(fromLocal({ x: -40, y: 30 }, deg)) as [number, number]), true, 24);
      expect(close(f.w, 340) && close(f.h, 170)).toBe(true);
      const after2 = onWorld({ ...f, rotation: deg }, { x: f.w, y: f.h });
      expect(close(after2.x, stay2.x) && close(after2.y, stay2.y)).toBe(true);
    }
    // (Never under its smallest side.)
    const tiny = turnedResize(spot(0, 0, 100, 50, 0), 0, "br", -500, -500, false, 24);
    expect(close(tiny.h, 24)).toBe(true);
    expect(toLocal(fromLocal({ x: 3, y: 4 }, 77), 77).x).toBeCloseTo(3, 9);
  });
});

describe("flips and turns compose", () => {
  const same = (a: number[], b: number[]) => a.every((v, i) => close(v, b[i], 1e-9));
  const mirrorX = (m: number[]): number[] => [-m[0], m[1], -m[2], m[3]];
  const mirrorY = (m: number[]): number[] => [m[0], -m[1], m[2], -m[3]];
  it("a flip left to right mirrors the picture as seen, whatever its turn", () => {
    for (const deg of [0, 30, 90, 180, -45, -90, 135]) {
      for (const fx of [false, true]) {
        for (const fy of [false, true]) {
          const before = lookMatrix({ flip_x: fx, flip_y: fy }, deg);
          const a = flipSeen({ flip_x: fx, flip_y: fy }, deg, "x");
          expect(same(lookMatrix(a, a.rotation), mirrorX(before))).toBe(true);
          const b = flipSeen({ flip_x: fx, flip_y: fy }, deg, "y");
          expect(same(lookMatrix(b, b.rotation), mirrorY(before))).toBe(true);
        }
      }
    }
  });
  it("twice is as it was; a quarter turn after a flip is a flip after the opposite turn", () => {
    const one = flipSeen({ flip_x: false, flip_y: false }, 30, "x");
    const two = flipSeen(one, one.rotation, "x");
    expect(two).toEqual({ flip_x: false, flip_y: false, rotation: 30 });
    // (Flipped both ways: a half turn, as seen.)
    const both = flipSeen(flipSeen({ flip_x: false, flip_y: false }, 0, "x"), 0, "y");
    expect(same(lookMatrix(both, both.rotation), lookMatrix({ flip_x: false, flip_y: false }, 180))).toBe(true);
    const a = flipSeen({ flip_x: false, flip_y: false }, quarterTurn(0), "x");
    const b = flipSeen({ flip_x: false, flip_y: false }, 0, "x");
    expect(same(lookMatrix(a, a.rotation), lookMatrix(b, quarterTurn(b.rotation, -1)))).toBe(true);
  });
});

describe("a picture's crop", () => {
  it("is stored in the file's frame and seen flipped, the same function both ways", () => {
    const c = { x: 0.1, y: 0.2, w: 0.5, h: 0.3 };
    expect(seenCrop(c, { flip_x: false, flip_y: false })).toEqual(c);
    const s = seenCrop(c, { flip_x: true, flip_y: true });
    expect(s.x).toBeCloseTo(0.4, 9);
    expect(s.y).toBeCloseTo(0.5, 9);
    expect(fileCrop(s, { flip_x: true, flip_y: true })).toEqual(c);
    expect(seenCrop(null, { flip_x: true, flip_y: false })).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    // (The whole picture is no crop; one past its edges is kept inside, never under 1 %.)
    expect(fileCrop({ x: 0, y: 0, w: 1, h: 1 }, { flip_x: false, flip_y: false })).toBeNull();
    expect(fileCrop({ x: -0.2, y: 0.9, w: 0.5, h: 0.5 }, { flip_x: false, flip_y: false })).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });
    expect(fileCrop({ x: 0.5, y: 0.5, w: 0.0001, h: 0.2 }, { flip_x: false, flip_y: false })?.w).toBe(0.01);
  });
  it("starts as the box, the whole picture round it", () => {
    const f = cropStart({ w: 200, h: 100 }, { x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, { flip_x: false, flip_y: false });
    expect(f.rect).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(f.full).toEqual({ x: -100, y: -100, w: 400, h: 200 });
    // (Flipped left to right: the whole picture's other side is on the left.)
    const g = cropStart({ w: 200, h: 100 }, { x: 0, y: 0, w: 0.5, h: 1 }, { flip_x: true, flip_y: false });
    expect(g.full).toEqual({ x: -200, y: 0, w: 400, h: 100 });
  });
  it("is dragged inside the whole picture, never under its smallest", () => {
    const full = { x: -100, y: -100, w: 400, h: 200 };
    const r = { x: 0, y: 0, w: 200, h: 100 };
    expect(cropDrag(r, full, "l", -500, 0, 8)).toEqual({ x: -100, y: 0, w: 300, h: 100 });
    expect(cropDrag(r, full, "r", -500, 0, 8)).toEqual({ x: 0, y: 0, w: 8, h: 100 });
    expect(cropDrag(r, full, "br", 50, 500, 8)).toEqual({ x: 0, y: 0, w: 250, h: 100 });
    expect(cropDrag(r, full, "m", 1000, -1000, 8)).toEqual({ x: 100, y: -100, w: 200, h: 100 });
    expect(cropDrag(r, full, "t", 0, 30, 8)).toEqual({ x: 0, y: 30, w: 200, h: 70 });
  });
  it("kept, shows the part kept just where it showed: flipped, turned, both", () => {
    for (const deg of [0, 30, 90, -120]) {
      for (const flip_x of [false, true]) {
        for (const flip_y of [false, true]) {
          const look = { flip_x, flip_y };
          const s = spot(400, 300, 300, 200, deg);
          const was = { x: 0.1, y: 0.2, w: 0.6, h: 0.5 };
          const f = cropStart(s, was, look);
          // (Its right side in by 60, its top down by 40.)
          const rect = cropDrag(cropDrag(f.rect, f.full, "r", -60, 0, 8), f.full, "t", 0, 40, 8);
          const out = cropEnd(s, { full: f.full, rect }, look);
          expect(out.spot.rotation).toBe(deg);
          // (Every point of the file still in the crop shows where it showed before: its corners.)
          for (const [u, v] of [
            [out.crop!.x, out.crop!.y],
            [out.crop!.x + out.crop!.w, out.crop!.y + out.crop!.h],
            [out.crop!.x + out.crop!.w, out.crop!.y],
          ]) {
            const a = fileOnWorld(s, { ...look, crop: was }, u, v);
            const b = fileOnWorld(out.spot, { ...look, crop: out.crop }, u, v);
            // (Within the hundredth of a px a box is kept to.)
            expect(close(a.x, b.x, 0.03) && close(a.y, b.y, 0.03)).toBe(true);
          }
          // (It is the part the frame kept: 240 × 160 of a box that was 300 × 200.)
          expect(close(out.spot.w, 240, 0.01) && close(out.spot.h, 160, 0.01)).toBe(true);
        }
      }
    }
  });
  it("the whole picture back keeps the part shown where it was, the rest round it", () => {
    const look = { flip_x: true, flip_y: false };
    const s = spot(0, 0, 100, 100, 90);
    const c = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    const w = uncropSpot(s, c, look);
    expect(close(w.w, 200) && close(w.h, 200)).toBe(true);
    const a = fileOnWorld(s, { ...look, crop: c }, 0.5, 0.4);
    const b = fileOnWorld(w, { ...look, crop: null }, 0.5, 0.4);
    expect(close(a.x, b.x, 0.03) && close(a.y, b.y, 0.03)).toBe(true);
    // (Cropped then uncropped: the box it had.)
    const f = cropStart(s, null, look);
    const cut = cropEnd(s, { full: f.full, rect: { x: 10, y: 20, w: 50, h: 40 } }, look);
    const back = uncropSpot(cut.spot, cut.crop, look);
    expect(sameBox(back, s, 1e-6)).toBe(true);
  });
});

describe("actual size and reset", () => {
  it("actual size: one file px a world px, the part shown, its middle kept, its turn too", () => {
    const s = spot(100, 100, 480, 320, 30);
    expect(actualSpot(s, { w: 1920, h: 1280 }, null)).toEqual({ x: 340 - 960, y: 260 - 640, w: 1920, h: 1280, rotation: 30 });
    const c = actualSpot(s, { w: 1920, h: 1280 }, { x: 0, y: 0, w: 0.5, h: 0.25 });
    expect([c.w, c.h]).toEqual([960, 320]);
  });
  it("reset: the whole picture, upright, its own shape, as wide as the whole showed", () => {
    // (Cropped to half its width and squashed by a free pull: the whole, 2 : 1 again.)
    const r = resetSpot(spot(0, 0, 200, 300, 45), { x: 0.5, y: 0, w: 0.5, h: 1 }, { w: 2000, h: 1000 });
    expect(r).toEqual({ x: 100 - 200, y: 150 - 100, w: 400, h: 200, rotation: 0 });
    // (Its size unknown: the box's shape, uncropped.)
    expect(resetSpot(spot(0, 0, 100, 50, 10), null, null)).toEqual({ x: 0, y: 0, w: 100, h: 50, rotation: 0 });
  });
});

describe("a selection packed and aligned", () => {
  const boxes = [
    { id: "a", box: { x: 500, y: 300, w: 400, h: 300 } },
    { id: "b", box: { x: 100, y: 900, w: 200, h: 100 } },
    { id: "c", box: { x: 50, y: 120, w: 300, h: 400 } },
    { id: "d", box: { x: 700, y: 50, w: 100, h: 100 } },
  ];
  it("packs in shelves from their top-left, tallest first, 8 px apart, never overlapping", () => {
    const at = shelfPack(boxes);
    expect(at.get("c")).toEqual({ x: 50, y: 50 });
    expect(at.get("a")).toEqual({ x: 50 + 300 + 8, y: 50 });
    const placed = boxes.map((b) => ({ ...b.box, ...at.get(b.id)! }));
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const p = placed[i];
        const q = placed[j];
        const apart = p.x + p.w + 8 <= q.x + 1e-9 || q.x + q.w + 8 <= p.x + 1e-9 || p.y + p.h + 8 <= q.y + 1e-9 || q.y + q.h + 8 <= p.y + 1e-9;
        expect(apart).toBe(true);
      }
    // (About 4 : 3, never narrower than the widest.)
    const w = Math.max(...placed.map((p) => p.x + p.w)) - 50;
    const h = Math.max(...placed.map((p) => p.y + p.h)) - 50;
    expect(w / h).toBeGreaterThan(0.9);
    expect(w / h).toBeLessThan(2.4);
    expect(shelfPack([{ id: 1, box: { x: 0, y: 0, w: 5000, h: 10 } }]).get(1)).toEqual({ x: 0, y: 0 });
    expect(shelfPack([]).size).toBe(0);
  });
  it("packs equal pictures in even rows, ties in the order given", () => {
    const ten = Array.from({ length: 9 }, (_, i) => ({ id: i, box: { x: i * 1000, y: 0, w: 400, h: 300 } }));
    const at = shelfPack(ten);
    const rows = new Set([...at.values()].map((p) => p.y));
    expect(rows.size).toBe(3);
    expect([...at.keys()]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(at.get(1)).toEqual({ x: 408, y: 0 });
    expect(at.get(3)).toEqual({ x: 0, y: 308 });
  });
  it("aligns on the edge of them all", () => {
    expect(alignTo(boxes, "left").get("a")).toEqual({ x: 50, y: 300 });
    expect(alignTo(boxes, "right").get("b")).toEqual({ x: 900 - 200, y: 900 });
    expect(alignTo(boxes, "top").get("b")).toEqual({ x: 100, y: 50 });
    expect(alignTo(boxes, "bottom").get("d")).toEqual({ x: 700, y: 1000 - 100 });
  });
});
