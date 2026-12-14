// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1a, its fix round, by behaviour: the board held see-through for the glide back is let
// go on every way out (a turn cut short by another place too); on which side a new place opens
// (a tree pick, a space switch, the Calendar, the tour, Dobo starting, a glide back cut short);
// the board's name beside the switch never cut at 380 and 420 px, English and French, on the
// columns and on the Wall (widths read in the page); the main board's switch only on its columns
// (never over the Calendar); the Wall under Look back as it scrolls; the board away seen as
// stale for another width, note size or notes; what the Wall makes a frame (Fit on a big Wall);
// its layer kept through a pan; Fit clear of the dock.
import { describe, expect, it } from "vitest";
import { FIT_MARGIN, type Camera } from "./wallGeo";
import { SEE_THROUGH, UNDER_LOOK, awayStale, barFit, cullPlan, fitAbove, heldSeeThrough, letShow, placeChange, stripSwitch, wallTopUnder, type BarRoom, type PlaceChangeFrom } from "./wallView";

describe("the board see-through under its Wall, as the notes glide back", () => {
  const board = () => ({ style: { opacity: "" } });

  it("is held during the glide and let go once it is done", async () => {
    const b = board();
    let during = "";
    await heldSeeThrough(b, true, async () => {
      during = b.style.opacity;
    });
    expect(during).toBe(SEE_THROUGH);
    expect(b.style.opacity).toBe("");
  });

  it("is let go when the glide stops early or fails (H1: another place opened meanwhile)", async () => {
    const b = board();
    // (The glide back cut short: toColumns returns as another turn began.)
    let turn = 1;
    const glide = async () => {
      await Promise.resolve();
      if (turn !== 1) return;
      throw new Error("never here");
    };
    const going = heldSeeThrough(b, true, glide);
    turn = 2;
    await going;
    expect(b.style.opacity).toBe("");
    const c = board();
    await expect(
      heldSeeThrough(c, true, async () => {
        throw new Error("the board was gone");
      }),
    ).rejects.toThrow();
    expect(c.style.opacity).toBe("");
  });

  it("the race the audit found: Back, then a Wall, then another board's columns: never left see-through", async () => {
    const b = board();
    // (Back: the glide back starts…)
    let land: () => void = () => {};
    const going = heldSeeThrough(b, true, () => new Promise<void>((r) => (land = r)));
    expect(b.style.opacity).toBe(SEE_THROUGH);
    // (…120 ms later Work opens on its Wall: the place change lets the board show (it goes away
    // under Work's Wall anyway), and the old Wall's cards go with it…)
    letShow(b);
    expect(b.style.opacity).toBe("");
    // (…its glide ends, stopped: the hold it took is not taken again…)
    land();
    await going;
    // (…and Personal opens on its columns: its notes show.)
    expect(b.style.opacity).toBe("");
  });

  it("leaves an opacity it didn't set (the Calendar's swap), and holds nothing with `hold` false", async () => {
    const b = board();
    await heldSeeThrough(b, true, async () => {
      b.style.opacity = "0";
    });
    expect(b.style.opacity).toBe("0");
    const c = board();
    await heldSeeThrough(c, false, async () => {
      expect(c.style.opacity).toBe("");
    });
    await heldSeeThrough(null, true, async () => {});
  });
});

describe("another place: on which side it opens (placeChange)", () => {
  const sides: Record<string, "wall" | "columns"> = { "7": "wall", "8": "columns", "main:work": "wall", "main:personal": "columns" };
  const from = (p: Partial<PlaceChangeFrom>): PlaceChangeFrom => ({ key: null, was: null, opensOn: (k) => sides[k] ?? "columns", calendar: false, tour: false, on: null, view: null, ...p });

  it("the same place: nothing", () => {
    expect(placeChange(from({ key: "7", was: "7", on: "7", view: "7" }))).toEqual({ to: "same" });
    expect(placeChange(from({ key: null, was: null }))).toEqual({ to: "same" });
  });

  it("Dobo starting: on its side, at once, with no slide", () => {
    expect(placeChange(from({ key: "main:work", was: undefined }))).toEqual({ to: "wall", key: "main:work", slide: false, away: "now", fromWall: false });
    expect(placeChange(from({ key: "main:personal", was: undefined }))).toEqual({ to: "columns", slide: false, fromWall: false });
    // (Starting in All: no Wall.)
    expect(placeChange(from({ key: null, was: undefined }))).toEqual({ to: "columns", slide: false, fromWall: false });
  });

  it("a tree pick: a board saved on its Wall slides in on it; from columns the old place slides out first", () => {
    expect(placeChange(from({ key: "7", was: "8" }))).toEqual({ to: "wall", key: "7", slide: true, away: "after-slide", fromWall: false });
    expect(placeChange(from({ key: "7", was: "main:work", on: "main:work", view: "main:work" }))).toEqual({ to: "wall", key: "7", slide: true, away: "now", fromWall: true });
    expect(placeChange(from({ key: "8", was: "7", on: "7", view: "7" }))).toEqual({ to: "columns", slide: true, fromWall: true });
    // (A folder has no Wall: its columns, the Wall leaving.)
    expect(placeChange(from({ key: null, was: "7", on: "7", view: "7" }))).toEqual({ to: "columns", slide: true, fromWall: true });
  });

  it("a space switch: that space's main board on its side", () => {
    expect(placeChange(from({ key: "main:personal", was: "main:work", on: "main:work", view: "main:work" }))).toEqual({ to: "columns", slide: true, fromWall: true });
    expect(placeChange(from({ key: "main:work", was: "main:personal" }))).toEqual({ to: "wall", key: "main:work", slide: true, away: "after-slide", fromWall: false });
    // (All: no Wall.)
    expect(placeChange(from({ key: null, was: "main:work", on: "main:work", view: "main:work" }))).toEqual({ to: "columns", slide: true, fromWall: true });
  });

  it("under the Calendar and in the tour: always the columns", () => {
    expect(placeChange(from({ key: "7", was: "8", calendar: true }))).toMatchObject({ to: "columns" });
    expect(placeChange(from({ key: "main:work", was: "8", tour: true }))).toMatchObject({ to: "columns" });
  });

  it("a glide back cut short (H1): counts as a Wall shown, so it goes and the board goes away at once", () => {
    // (Back pressed on 7's Wall: `on` is null, `view` still 7 while its notes glide.)
    expect(placeChange(from({ key: "main:work", was: "7", on: null, view: "7" }))).toEqual({ to: "wall", key: "main:work", slide: true, away: "now", fromWall: true });
    expect(placeChange(from({ key: "main:personal", was: "7", on: null, view: "7" }))).toEqual({ to: "columns", slide: true, fromWall: true });
  });
});

describe("the board's name beside the switch (barFit, H2)", () => {
  // Widths read in the page (?wall=sample, Chanel VR in Work › Sample folder, 2026-12-11): the
  // bar at a 380 px window is 322 px, at 420 px 362; Back; the path's parts whole; the switch at
  // its three levels, on the columns and on the Wall (the side showing has its word longest).
  const gaps = 24;
  const inset = 26;
  const en = { back: 67.7, parts: [32.19, 42.05, 89.78], cols: [171.09, 132.8, 64], wall: [170.81, 102.84, 64], main: [47.09] };
  const fr = { back: 77.89, parts: [40.5, 42.05, 89.78], cols: [173.52, 136.84, 64], wall: [173.14, 101.08, 64], main: [57.45] };
  const room = (bar: number, l: typeof en, side: "cols" | "wall" | "main"): BarRoom => ({
    bar,
    back: l.back,
    gaps,
    inset,
    parts: side === "main" ? l.main : l.parts,
    sep: 5 + 12,
    dots: 11.25,
    switches: (side === "cols" ? l.cols : l.wall) as [number, number, number],
  });
  /** The name's room as laid out: the bar less Back, the gaps, the backing and the switch shown. */
  const nameRoom = (r: BarRoom, level: 0 | 1 | 2) => r.bar - r.back - r.gaps - r.inset - r.switches[level];

  for (const [lang, l] of [
    ["English", en],
    ["French", fr],
  ] as const)
    for (const bar of [322, 362])
      for (const side of ["cols", "wall", "main"] as const)
        it(`${lang}, a ${bar === 322 ? 380 : 420} px window, ${side}: the name is never cut`, () => {
          const r = room(bar, l, side);
          const f = barFit(r);
          const name = r.parts[r.parts.length - 1];
          expect(name).toBeLessThanOrEqual(nameRoom(r, f.level));
          // (Before 1.5 the board's bar showed its whole name: still so, and the switch gives way first.)
          if (side !== "main" && f.alone) expect(f.level).toBeGreaterThan(0);
        });

  it("the ladder: words, then the side not showing as its icon, then the name alone, then both icons", () => {
    const r = (bar: number): BarRoom => ({ ...room(bar, en, "cols") });
    expect(barFit(r(1000))).toEqual({ level: 0, alone: false });
    // (The least path, "Work › … › Chanel VR": 32.19 + 89.78 + 2 × 17 + 11.25 = 167.22. The
    // room it has at level 0: the bar − 288.79; at level 1: the bar − 250.5.)
    expect(barFit(r(457))).toEqual({ level: 0, alone: false });
    expect(barFit(r(456))).toEqual({ level: 1, alone: false });
    expect(barFit(r(418))).toEqual({ level: 1, alone: false });
    expect(barFit(r(417))).toEqual({ level: 1, alone: true });
    expect(barFit(r(341))).toEqual({ level: 1, alone: true });
    expect(barFit(r(340))).toEqual({ level: 2, alone: true });
    // (A name alone, the main board's: the switch's sides go to icons, never cut while they can.)
    const m = (bar: number) => barFit({ ...room(bar, fr, "main") });
    expect(m(500).level).toBe(0);
    expect(m(330).level).toBe(1);
    expect(m(250).level).toBe(2);
  });
});

describe("the main board's switch in the Inbox's head (M2)", () => {
  it("only on the main board's columns: never in All, on a board, on its Wall, nor over the Calendar", () => {
    const at = (p: Partial<Parameters<typeof stripSwitch>[0]>) => stripSwitch({ view: "work", open: false, wall: false, calendar: false, ...p });
    expect(at({})).toBe(true);
    expect(at({ view: "personal" })).toBe(true);
    expect(at({ view: "all" })).toBe(false);
    expect(at({ open: true })).toBe(false);
    expect(at({ wall: true })).toBe(false);
    // (The Calendar opened from the main board's Wall: Columns pressed there was wrong, Wall did nothing.)
    expect(at({ calendar: true })).toBe(false);
  });
});

describe("the Wall under Look back (M3)", () => {
  it("starts right under Look back's bottom edge as it scrolls, never above the box", () => {
    // (The probe: Look back taller than the view, its bottom 982 px at scroll 0, the box's top
    // 120: the Wall starts at 870, below the box. Scrolled 170, Look back's bottom is at 812.)
    const boxTop = 120;
    const layoutBottom = 982;
    for (const scroll of [0, 60, 170]) {
      const lookBottom = layoutBottom - scroll;
      const top = wallTopUnder(lookBottom, boxTop);
      expect(boxTop + top).toBe(lookBottom + UNDER_LOOK);
    }
    // (Scrolled past it: the Wall takes the whole box.)
    expect(wallTopUnder(100, boxTop)).toBe(0);
  });
});

describe("the board away under its Wall goes stale (M9)", () => {
  const was = { width: 900, zoom: 1, notes: 12 };
  it("for another width, note size or count of notes; never for the same", () => {
    expect(awayStale(was, { ...was })).toBe(false);
    expect(awayStale(was, { ...was, width: 900.3 })).toBe(false);
    expect(awayStale(was, { ...was, width: 860 })).toBe(true);
    // (Settings › Note size, or the Calendar's A A A, while the board was away.)
    expect(awayStale(was, { ...was, zoom: 1.15 })).toBe(true);
    // (Notes made on the Wall, W1b.)
    expect(awayStale(was, { ...was, notes: 13 })).toBe(true);
  });
});

describe("what the Wall makes, a frame at a time (M5)", () => {
  const ids = (n: number, from = 0) => new Set(Array.from({ length: n }, (_, i) => i + from));
  const far = (k: number) => k;

  it("Fit on a big Wall: 300 cards in view, none made at once; nearest the middle first, then the ring", () => {
    const p = cullPlan({ shown: new Set<number>(), inView: ids(300), want: ids(320), keep: ids(340), extra: new Set<number>(), far: (k) => (k < 300 ? 300 - k : k) });
    expect(p.next.size).toBe(0);
    expect(p.inView).toBe(300);
    expect(p.pending.slice(0, 3)).toEqual([299, 298, 297]);
    expect(p.pending.slice(300)).toEqual([...ids(20, 300)]);
  });

  it("keeps what is drawn while near; the gliding cards always, at once", () => {
    const p = cullPlan({ shown: new Set([1, 2, 50]), inView: ids(10), want: ids(20), keep: ids(30), extra: new Set([90, 91]), far });
    expect([...p.next].sort((a, b) => a - b)).toEqual([1, 2, 90, 91]);
    expect(p.pending).toEqual([0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(p.inView).toBe(8);
    // (A card gliding is kept even far away; once it lands, it goes if it is far.)
    const q = cullPlan({ shown: new Set([90]), inView: ids(1), want: ids(1), keep: ids(1), extra: new Set([90]), far });
    expect(q.next.has(90)).toBe(true);
    expect(cullPlan({ shown: new Set([90]), inView: ids(1), want: ids(1), keep: ids(1), extra: new Set<number>(), far }).next.has(90)).toBe(false);
  });
});

describe("Fit, clear of the dock (L6)", () => {
  it("everything above what the dock takes at the bottom, with the usual margin elsewhere", () => {
    const boxes = [
      { x: 0, y: 0, w: 260, h: 400 },
      { x: 2000, y: 1500, w: 260, h: 600 },
    ];
    const stage = { w: 1200, h: 800 };
    const bottom = 56 + 16;
    const c: Camera = fitAbove(boxes, stage, bottom);
    const lowest = (1500 + 600) * c.zoom + c.y;
    const highest = 0 * c.zoom + c.y;
    expect(lowest).toBeLessThanOrEqual(stage.h - bottom + 1e-6);
    expect(highest).toBeGreaterThanOrEqual(FIT_MARGIN - 1e-6);
    // (Never above 100 %.)
    expect(fitAbove([{ x: 0, y: 0, w: 10, h: 10 }], stage, bottom).zoom).toBe(1);
  });
});

describe("wired in (the page's own code)", () => {
  const src = (path: string) => (import.meta.glob<string>(["/src/App.svelte", "/src/components/**/*.svelte"], { query: "?raw", import: "default", eager: true })[path] ?? "").replace(/\r\n/g, "\n");
  const app = src("/src/App.svelte");
  const view = src("/src/components/wall/WallView.svelte");

  it("the glide back holds the board through `heldSeeThrough`; a place change lets it show (H1)", () => {
    expect(app).toMatch(/async function toColumns\(glide = true, save = true\) \{[\s\S]*?await heldSeeThrough\(b, glide && !quick, async \(\) => \{/);
    expect(app).not.toMatch(/style\.opacity = "0\.001"/);
    expect(app).toMatch(/const change = placeChange\(\{[\s\S]*?letShow\(boardPlace\);/);
  });

  it("the Wall's top follows Look back's scroll (M3); the cards fade at the top (M4; W1b's fix round: a band of the look over them, no mask)", () => {
    expect(app).toMatch(/wallTop = wallTopUnder\([\s\S]*?s\?\.addEventListener\("scroll", look, \{ passive: true \}\);/);
    expect(view).toMatch(/\.cards \{\n\s*position: absolute;\n\s*inset: 0;\n\s*\}/);
    expect(view).not.toMatch(/mask-image/);
    expect(view).toMatch(/<WallTopFade /);
  });

  it("in view, cards are made a few a frame (M5); the world is never a layer of its own (W4, was M6)", () => {
    expect(view).toMatch(/const plan = cullPlan\(\{/);
    expect(view).not.toMatch(/recull\(true\)/);
    expect(view).not.toMatch(/class:layered/);
    expect(view).not.toMatch(/\.world(\.\w+)?\s*\{[^}]*will-change/);
  });
});
