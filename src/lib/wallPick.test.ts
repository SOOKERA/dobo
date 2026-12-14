// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1b, pure: what is under the pointer, the lasso, the selection's clicks, the snapping
// guides, a nudge, a note's width, the far form's line, where a new note finds room, and the pan
// of a carried line at the Wall's edges.
import { describe, expect, it } from "vitest";
import { FAR_IN, FAR_OUT, NOTE_MAX_W, NOTE_MIN_W, PAN_EDGE, PAN_STEP, SNAP_PX, TITLE_AT, around, clampWidth, clickSelect, edgeBand, edgePan, farForm, farLines, farTitle, freeNear, grabSelect, hitAt, inView, lassoBox, lassoSelect, lassoed, noteAt, nudgeOf, snapMove, snapWidth, widthBy } from "./wallPick";
import { ZOOM_STEPS } from "./wallGeo";
import { meets } from "./wallGeo";

const box = (x: number, y: number, w = 100, h = 80) => ({ x, y, w, h });

describe("what is under the pointer", () => {
  const things = [
    { id: 1, box: box(0, 0, 200, 200) },
    { id: 2, box: box(100, 100, 200, 200) },
  ];
  it("the topmost thing (listed bottom first), else the bare paper", () => {
    expect(hitAt({ x: 150, y: 150 }, things)).toBe(2);
    expect(hitAt({ x: 50, y: 50 }, things)).toBe(1);
    expect(hitAt({ x: 250, y: 50 }, things)).toBeNull();
    // (Its edges count.)
    expect(hitAt({ x: 300, y: 300 }, things)).toBe(2);
  });
});

describe("the lasso", () => {
  it("its box either way it is drawn", () => {
    expect(lassoBox({ x: 50, y: 60 }, { x: 10, y: 20 })).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  });
  it("takes what it touches, not only what is wholly inside", () => {
    const things = [
      { id: "a", box: box(0, 0) },
      { id: "b", box: box(90, 0) },
      { id: "c", box: box(500, 500) },
    ];
    expect(lassoed(box(101, 10, 10, 10), things)).toEqual(["b"]);
    expect(lassoed(box(95, 10, 10, 10), things)).toEqual(["a", "b"]);
    expect(lassoed(box(-10, -10, 120, 30), things)).toEqual(["a", "b"]);
    expect(lassoed(box(300, 300, 10, 10), things)).toEqual([]);
  });
  it("Shift adds what it takes to the selection; without, it is what it took", () => {
    expect([...lassoSelect(new Set([1]), [2, 3], true)].sort()).toEqual([1, 2, 3]);
    expect([...lassoSelect(new Set([1]), [2, 3], false)]).toEqual([2, 3]);
  });
});

describe("the selection's clicks", () => {
  it("a click selects it alone; Shift adds it, or takes it out", () => {
    expect([...clickSelect(new Set([1, 2]), 3, false)]).toEqual([3]);
    expect([...clickSelect(new Set([1, 2]), 3, true)]).toEqual([1, 2, 3]);
    expect([...clickSelect(new Set([1, 2]), 2, true)]).toEqual([1]);
  });
  it("a card pressed to be moved takes the selection with it when it is in it", () => {
    expect([...grabSelect(new Set([1, 2]), 2, false)]).toEqual([1, 2]);
    expect([...grabSelect(new Set([1, 2]), 3, false)]).toEqual([3]);
    expect([...grabSelect(new Set([1, 2]), 3, true)]).toEqual([1, 2, 3]);
  });
  it("the box round a few", () => {
    expect(around([box(10, 20), box(200, 0, 50, 50)])).toEqual({ x: 10, y: 0, w: 240, h: 100 });
    expect(around([])).toBeNull();
  });
});

describe("soft alignment guides", () => {
  const others = [box(0, 0, 200, 100), box(0, 400, 300, 100)];
  it("snaps an edge to an edge within the reach, and draws its guide over both", () => {
    const s = snapMove(box(204, 150, 100, 80), others, SNAP_PX);
    // (Its left 204 to the first one's right, 200; nothing near on y.)
    expect([s.dx, s.dy]).toEqual([-4, 0]);
    expect(s.guides).toEqual([{ axis: "x", at: 200, from: 0, to: 230 }]);
  });
  it("middles snap too, the nearest line winning on each axis", () => {
    // (Its middle 152 to the lower one's 150; its top 98 to the first one's bottom 100.)
    const s = snapMove(box(122, 98, 60, 80), others, SNAP_PX);
    expect([s.dx, s.dy]).toEqual([-2, 2]);
    expect(s.guides.map((g) => [g.axis, g.at])).toEqual([
      ["x", 150],
      ["y", 100],
    ]);
  });
  it("nothing within the reach: no nudge, no guide", () => {
    const s = snapMove(box(700, 700), others, SNAP_PX);
    expect(s).toEqual({ dx: 0, dy: 0, guides: [] });
  });
  it("the reach is in world px: 6 screen px at 25 % is 24 world px", () => {
    expect(snapMove(box(220, 150), others, SNAP_PX / 0.25).dx).toBe(-20);
    expect(snapMove(box(220, 150), others, SNAP_PX / 1).dx).toBe(0);
  });
});

describe("a nudge", () => {
  it("1 px by the arrows, 10 with Shift; another key none", () => {
    expect(nudgeOf("ArrowLeft", false)).toEqual({ x: -1, y: 0 });
    expect(nudgeOf("ArrowDown", true)).toEqual({ x: 0, y: 10 });
    expect(nudgeOf("ArrowUp", false)).toEqual({ x: 0, y: -1 });
    expect(nudgeOf("ArrowRight", true)).toEqual({ x: 10, y: 0 });
    expect(nudgeOf("Enter", false)).toBeNull();
  });
});

describe("a note's width", () => {
  it("180 to 720 world px", () => {
    expect([clampWidth(10), clampWidth(400), clampWidth(9000), clampWidth(Number.NaN)]).toEqual([NOTE_MIN_W, 400, NOTE_MAX_W, NOTE_MIN_W]);
  });
  it("the right handle moves its right edge; the left one its left edge, the right one staying", () => {
    expect(widthBy({ x: 100, w: 248 }, "right", 52)).toEqual({ x: 100, w: 300 });
    expect(widthBy({ x: 100, w: 248 }, "left", -52)).toEqual({ x: 48, w: 300 });
    // (Held at 180: the left edge stops where the width does.)
    expect(widthBy({ x: 100, w: 248 }, "left", 500)).toEqual({ x: 168, w: 180 });
    expect(widthBy({ x: 100, w: 248 }, "right", 2000)).toEqual({ x: 100, w: 720 });
  });
});

describe("the far form", () => {
  it("below 50 %, with room under the line (48–50 %): no flicker about it", () => {
    expect([FAR_IN, FAR_OUT]).toEqual([0.48, 0.5]);
    expect(farForm(0.49, false)).toBe(false);
    expect(farForm(0.47, false)).toBe(true);
    expect(farForm(0.49, true)).toBe(true);
    expect(farForm(0.5, true)).toBe(false);
    // (Each step about the line: it stays as it was until it is clearly past.)
    let far = false;
    const seen = [0.6, 0.5, 0.49, 0.47, 0.49, 0.495, 0.5, 0.6].map((z) => (far = farForm(z, far)));
    expect(seen).toEqual([false, false, false, true, true, true, false, false]);
  });
  it("the zoom's step to 50 % looks the same whichever way it was reached (audit L4)", () => {
    expect(ZOOM_STEPS).toContain(0.5);
    expect(farForm(0.5, false)).toBe(farForm(0.5, true));
    expect(farForm(0.5, true)).toBe(false);
    expect(farForm(0.33, false)).toBe(true);
  });
  it("its title is 10 px or more on screen down to 25 % (audit O1), never under the card's own", () => {
    for (const z of [0.25, 0.3, 0.33, 0.4, 0.45, 0.48]) expect(farTitle(z) * z, String(z)).toBeGreaterThanOrEqual(10);
    expect(farTitle(0.45)).toBe(23);
    expect(farTitle(0.33)).toBe(31);
    expect(farTitle(0.25)).toBe(40);
    expect(farTitle(0.1)).toBe(40);
    expect(farTitle(0.6)).toBe(19);
  });
  it("two lines of whole words; one with “…” at 25 % and under; none under 20 % (a map: dot and bar)", () => {
    expect([0.48, 0.33, 0.26].map(farLines)).toEqual([2, 2, 2]);
    expect([0.25, 0.22, 0.2].map(farLines)).toEqual([1, 1, 1]);
    expect([0.19, 0.1].map(farLines)).toEqual([0, 0]);
  });
});

describe("a card's edge band", () => {
  it("6 px on screen at every zoom (world px for the zoom it settled at)", () => {
    for (const z of [0.1, 0.25, 0.5, 1, 1.5, 3, 4]) expect(Math.abs(edgeBand(z) * z - 6), String(z)).toBeLessThanOrEqual(0.25 * z + 1e-9);
    expect(edgeBand(1)).toBe(6);
    expect(edgeBand(3)).toBe(2);
    expect(edgeBand(0.25)).toBe(24);
  });
});

describe("a width handle snaps (audit L8)", () => {
  const me = box(100, 100, 248, 200);
  const other = box(100, 400, 300, 150);
  it("the edge it moves lines up with another's start, middle or end within reach, with its guide", () => {
    // (Right edge 348 + 49 = 397, 3 from the other's end at 400: snaps to 400.)
    const r = snapWidth(me, "right", 49, [other], 6);
    expect(r).toMatchObject({ x: 100, w: 300 });
    // (From the note's foot to the other's: never along the note's own edge, where its outline is.)
    expect(r.guides).toEqual([{ axis: "x", at: 400, from: 300, to: 550 }]);
    expect(snapWidth(box(100, 700, 248, 100), "right", 49, [other], 6).guides).toEqual([{ axis: "x", at: 400, from: 400, to: 700 }]);
    // (The left edge: 100 − 46 = 54, 4 from 50 (another's start): its left at 50, its right kept.)
    const l = snapWidth(me, "left", -46, [box(50, 0, 200, 50)], 6);
    expect(l).toMatchObject({ x: 50, w: 298 });
    expect(l.x + l.w).toBe(348);
  });
  it("nothing near, or Alt (no reach): free, no guide", () => {
    expect(snapWidth(me, "right", 20, [other], 6)).toEqual({ x: 100, w: 268, guides: [] });
    expect(snapWidth(me, "right", 49, [other], 0)).toEqual({ x: 100, w: 297, guides: [] });
  });
  it("never past its bounds: a line it can't reach at 180 to 720 is no snap", () => {
    const narrow = box(0, 0, 182, 100);
    const r = snapWidth(narrow, "right", -1, [box(175, 300, 100, 50)], 6);
    expect(r.w).toBe(181);
    expect(r.guides).toEqual([]);
  });
});

describe("a new note made near an edge", () => {
  it("comes in whole inside the view, where it was asked for when it fits", () => {
    const view = box(0, 0, 1000, 600);
    expect(inView({ x: 300, y: 200, w: 260, h: 140 }, view)).toEqual({ x: 300, y: 200 });
    expect(inView({ x: 900, y: 550, w: 260, h: 140 }, view)).toEqual({ x: 740, y: 460 });
    expect(inView({ x: -50, y: -30, w: 260, h: 140 }, view)).toEqual({ x: 0, y: 0 });
    // (A view smaller than the note: its top-left corner in view.)
    expect(inView({ x: 500, y: 500, w: 260, h: 140 }, box(0, 0, 200, 100))).toEqual({ x: 0, y: 0 });
  });
});

describe("where a new note goes", () => {
  it("made where it is clicked: the pointer on its title", () => {
    expect(noteAt({ x: 500, y: 300 })).toEqual({ x: 500 - TITLE_AT.x, y: 300 - TITLE_AT.y });
  });
  it("in free room: the spot asked when it is free, else the nearest free one", () => {
    const want = box(0, 0, 248, 140);
    expect(freeNear(want, [box(1000, 1000)])).toEqual({ x: 0, y: 0 });
    const busy = [box(-20, -20, 300, 200)];
    const p = freeNear(want, busy);
    expect(busy.some((b) => meets({ ...want, x: p.x, y: p.y }, b))).toBe(false);
    // (Near: within a few rings of where it was asked.)
    expect(Math.hypot(p.x, p.y)).toBeLessThan(400);
    // (Room kept between it and the others.)
    const gap = 18;
    expect(busy.some((b) => meets({ x: p.x - gap + 1, y: p.y - gap + 1, w: want.w + 2 * gap - 2, h: want.h + 2 * gap - 2 }, b))).toBe(false);
  });
});

describe("a carried line at the Wall's edges", () => {
  const stage = { left: 0, top: 100, right: 1000, bottom: 700 };
  it("pans towards the edge it is near, faster the nearer; nothing in the middle", () => {
    expect(edgePan({ x: 500, y: 400 }, stage)).toEqual({ x: 0, y: 0 });
    expect(edgePan({ x: 2, y: 400 }, stage).x).toBe(Math.round(PAN_STEP * (1 - 2 / PAN_EDGE)));
    expect(edgePan({ x: 998, y: 400 }, stage).x).toBeLessThan(0);
    expect(edgePan({ x: 500, y: 690 }, stage).y).toBeLessThan(0);
    expect(edgePan({ x: 500, y: 110 }, stage).y).toBeGreaterThan(0);
    expect(Math.abs(edgePan({ x: 30, y: 400 }, stage).x)).toBeLessThan(Math.abs(edgePan({ x: 5, y: 400 }, stage).x));
  });
  it("never once the pointer has left the stage (over the bar, the Inbox, the tree)", () => {
    expect(edgePan({ x: 500, y: 60 }, stage)).toEqual({ x: 0, y: 0 });
    expect(edgePan({ x: -40, y: 400 }, stage)).toEqual({ x: 0, y: 0 });
  });
});
