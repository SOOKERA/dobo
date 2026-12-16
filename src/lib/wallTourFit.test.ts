// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour on screen, its 1.5.1 pre-release fixes (audit C, and A3 / B3's keys): the
// station stays in reach on every stage Dobo allows (C4, C5), its thread always ends under it (C2)
// and never leaves it as the view is carried (C1), the picture's bar is framed with its picture
// (C3), the last step shows the route over the wall's things (C6), the lit window cuts through
// nothing (C7, C8), and a field, a menu or the boards' tree keeps its own keys.
import { describe, expect, it } from "vitest";
import {
  CHIP_H,
  PIC_BAR,
  SHEET_M,
  STATION_W,
  TAB_H,
  WHOLE_MIN,
  alike,
  barClear,
  grow,
  inTheWay,
  keyKept,
  keyPlace,
  notesTarget,
  overLength,
  panWay,
  pathPoints,
  placeByBar,
  planSamples,
  roomOf,
  rehearseRoute,
  routeLeg,
  routeUnder,
  sampleBox,
  sheetPlace,
  shownChips,
  stageBox,
  stationForm,
  underStation,
  withBar,
  withTabs,
  worldTarget,
  type Rect,
  type WallThings,
} from "./wallTourPlan";

const raw = import.meta.glob<string>(["/src/components/wall/WallTour.svelte", "/src/components/wall/WallTourStation.svelte", "/src/components/wall/PictureBar.svelte", "/src/components/wall/WallTourGhost.svelte", "/src/components/Tour.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");
const tour = src("/src/components/wall/WallTour.svelte");
const NONE: WallThings = { notes: [], pictures: [], threads: [], loose: [] };
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const holds = (a: Rect, b: Rect) => a.x <= b.x + 0.01 && a.y <= b.y + 0.01 && a.x + a.w >= b.x + b.w - 0.01 && a.y + a.h >= b.y + b.h - 0.01;

describe("C5 · a station is whole on every stage", () => {
  // (From the smallest window Dobo allows, 380 × 420, whose stage is 133 px tall, to a wide one.)
  const heights = [133, 174, 210, 250, 273, 314, 374, 412, 560, 654, 900];
  for (const w of [380, 420, 744, 780, 1000, 1440])
    it(`${w} px wide: its top (and tab) and its foot on the stage, over the dock or on its edge`, () => {
      for (const h of heights) {
        const S = { w, h };
        const form = stationForm(S, w < 760, 74, 210);
        if (!form.sheet) {
          // (Beside its thing: the tallest fits between the tab's room and the dock.)
          expect(h - 74).toBeGreaterThanOrEqual(210 + TAB_H);
          expect(form.w).toBe(STATION_W);
          continue;
        }
        for (const sh of [128, 168, 210]) {
          for (const top of [false, true]) {
            const p = sheetPlace(S, form, sh, 74, top);
            const head = form.tight ? 0 : TAB_H - 1;
            expect(p.at.y - head, `${w}x${h} ${sh}`).toBeGreaterThanOrEqual(0);
            expect(p.at.y + p.h, `${w}x${h} ${sh}`).toBeLessThanOrEqual(h);
            expect(p.at.x).toBeGreaterThanOrEqual(SHEET_M - 0.5);
            expect(p.at.x + form.w).toBeLessThanOrEqual(w - SHEET_M + 0.5);
            // (Never half over the dock: clear of it, or over it to the stage's foot.)
            if (!p.low) expect(p.at.y + p.h).toBeLessThanOrEqual(h - 70);
            else expect(h - (p.at.y + p.h)).toBeLessThanOrEqual(SHEET_M);
            // (Its words are cut only when nothing else is left to give.)
            if (p.h < sh && !top) expect(p.low).toBe(true);
          }
        }
      }
    });

  it("a sheet on a wide, short stage isn't stretched across it; a docked one is as wide as the stage allows", () => {
    expect(stationForm({ w: 1440, h: 250 }, false, 74, 210)).toEqual({ sheet: true, tight: false, w: 720 });
    expect(stationForm({ w: 744, h: 640 }, true, 74, 210)).toEqual({ sheet: true, tight: false, w: 720 });
    expect(stationForm({ w: 420, h: 133 }, true, 74, 210)).toEqual({ sheet: true, tight: true, w: 396 });
  });

  it("its title, its × and its foot never scroll away, its words do (by the wheel, and by ↑ and ↓)", () => {
    const st = src("/src/components/wall/WallTourStation.svelte");
    expect(st).toMatch(/\.cut > :not\(\.text\) \{\n\s+flex: none;/);
    expect(st).toMatch(/\.cut \.text \{[^}]*overflow-y: auto;/);
    expect(tour).toContain('closest?.(".station .text")');
    expect(tour).toContain('.text")?.scrollBy(');
  });
});

describe("C4 · the stage changing size works the stations out again", () => {
  it("watched while a run is under way, once it rests; Next pressed before that works them out first", () => {
    expect(tour).toMatch(/new ResizeObserver\(\(\) => \{\n\s+clearTimeout\(rest\);[\s\S]{0,320}replan\(\);\n\s+\}, 120\);/);
    expect(tour).toMatch(/if \(stale\) \{\n\s+measure\(\);\n\s+spots = \[\];/);
  });
});

describe("C1, C2 · the thread ends under its station", () => {
  const st: Rect = { x: 400, y: 300, w: 340, h: 170 };
  it("at a point under it wherever the chip before is", () => {
    for (const from of [{ x: 0, y: 0 }, { x: 900, y: 380 }, { x: 560, y: 900 }, { x: -50, y: 400 }]) {
      const p = underStation(st, from, 22);
      expect(holds(st, grow({ ...p, w: 0, h: 0 }, 21))).toBe(true);
    }
  });
  it("and stays under it as the view is carried by the ghost hand (it goes further in, either way)", () => {
    for (const [x, y] of [[22, 22], [318, 22], [22, 148], [318, 148], [170, 85]]) {
      const d = panWay({ x, y }, st);
      expect(Math.abs(d.x)).toBe(120);
      expect(x + d.x > 0 && x + d.x < st.w && y + d.y > 0 && y + d.y < st.h, `${x},${y}`).toBe(true);
    }
    // (Nor does a chip that shows go in under it with the wall: the other way then. H2-5.)
    const chip: Rect = { x: -90, y: -90, w: 230, h: 34 };
    const d = panWay({ x: 170, y: 85 }, st, [chip]);
    expect(meets({ ...chip, x: chip.x + d.x, y: chip.y + d.y }, { x: 0, y: -TAB_H, w: st.w, h: st.h + TAB_H })).toBe(false);
    expect(panWay({ x: 170, y: 85 }, st)).toEqual({ x: 120, y: 48 });
    // (Nor off the stage, when there is a way that keeps it on.)
    const stage: Rect = { x: -100, y: -100, w: 900, h: 600 };
    const e = panWay({ x: 170, y: 85 }, st, [{ ...chip, w: 60 }], stage);
    expect(holds(stage, { ...chip, w: 60, x: chip.x + e.x, y: chip.y + e.y })).toBe(true);
    expect(tour).toContain("panWay({ x: e.x - o.x, y: e.y - o.y }, s, chips, {");
    // (The station itself still on the glass while the camera is carried.)
    expect(tour).toContain("style:translate={panning ?");
  });
  it("its two ways (under the station, and to its chip elsewhere) have the same commands and keep their shapes", () => {
    const a = "M0 0 C100 0 200 100 300 100";
    const b = "M0 0 C50 0 100 40 150 60 C200 80 250 200 300 300 C320 340 360 400 400 420";
    const [a2, b2] = alike(a, b);
    expect(a2.split("C")).toHaveLength(4);
    expect(b2).toBe(b);
    const at = (d: string, n: number) => pathPoints(d, n);
    expect(at(a2, 8)[0]).toEqual({ x: 0, y: 0 });
    expect(at(a2, 8).at(-1)).toEqual({ x: 300, y: 100 });
    for (const p of at(a2, 8)) expect(Math.min(...at(a, 200).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))).toBeLessThan(1.5);
  });
  it("C9: it goes round what is between its ends when there is paper, and not along the leg before it", () => {
    const cards: Rect[] = [
      { x: 200, y: -80, w: 200, h: 240 },
      { x: 520, y: 20, w: 220, h: 260 },
      { x: 820, y: -120, w: 160, h: 240 },
    ];
    const view: Rect = { x: -60, y: -300, w: 1300, h: 700 };
    const pts = pathPoints(routeLeg({ x: 0, y: 60 }, { x: 1150, y: 60 }, cards, [], 20, view), 40);
    expect(overLength(pts, cards)).toBe(0);
    const before = pathPoints("M0 0 C300 0 600 0 900 0", 32);
    const next = pathPoints(routeLeg({ x: 900, y: 0 }, { x: 0, y: 6 }, [], [], 20, null, [before]), 40);
    expect(Math.max(...next.map((p) => Math.abs(p.y)))).toBeGreaterThan(20);
  });
  it("H2-2: what shows of the thread keeps off a note half under the station, whichever side it goes in by", () => {
    // (The note over the station's right end, where the point nearest the chip is.)
    const card: Rect = { x: 620, y: 60, w: 200, h: 300 };
    const view: Rect = { x: 0, y: 0, w: 1300, h: 700 };
    const pts = pathPoints(routeUnder({ x: 1200, y: 100 }, st, 22, [card], [], 20, view), 60);
    expect(holds(st, { ...pts.at(-1)!, w: 0, h: 0 })).toBe(true);
    const shown = pts.filter((p) => !meets(st, { ...p, w: 0.1, h: 0.1 }));
    expect(shown.some((p) => meets(card, { ...p, w: 0.1, h: 0.1 }))).toBe(false);
  });
  it("H2-2: the thread's way is rehearsed in a calm moment, never under a tour opening", () => {
    expect(rehearseRoute()).toMatch(/^M0 0( C[-\d. ]+){2,}$/);
    expect(tour).toMatch(/if \(stop \|\| wallTour\.open\) return;\n\s+rehearseRoute\(\);/);
  });
  it("H2-2: it never hooks back on itself as it leaves its chip", () => {
    // (Within 70 px of itself it turns less than a right angle, with the leg before it straight
    // where it would go.)
    const before = pathPoints("M0 0 C300 60 600 120 900 180", 32);
    const pts = pathPoints(routeUnder({ x: 900, y: 180 }, { x: -200, y: 260, w: 340, h: 170 }, 22, [{ x: 300, y: 300, w: 240, h: 160 }], [], 20, { x: -240, y: -60, w: 1300, h: 600 }, [before]), 40);
    const turns = pts.slice(2).map((q, i) => {
      const d = Math.atan2(q.y - pts[i + 1].y, q.x - pts[i + 1].x) - Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
      return Math.atan2(Math.sin(d), Math.cos(d));
    });
    let most = 0;
    for (let i = 0; i < turns.length; i++)
      for (let k = i, sum = 0, way = 0; k < turns.length && way < 70; k++) {
        sum += turns[k];
        way += Math.hypot(pts[k + 2].x - pts[k + 1].x, pts[k + 2].y - pts[k + 1].y);
        most = Math.max(most, Math.abs(sum));
      }
    expect(most).toBeLessThan(Math.PI / 2);
  });
});

describe("C3 · the picture's bar, framed with its picture", () => {
  it("its box is the bar's as it is drawn (PictureBar), over the picture", () => {
    const b: Rect = { x: 100, y: 200, w: 300, h: 200 };
    for (const z of [0.5, 1]) {
      const s = stageBox({ x: 0, y: 0, zoom: z }, withBar(b, z, false));
      expect(s.w).toBe(Math.max(b.w * z + 12, PIC_BAR.wide));
      expect(b.y * z - s.y).toBeCloseTo(PIC_BAR.over);
    }
  });
  it("the station never lies on the bar: beside, below or above both; else over the picture's foot", () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const big: Rect = { x: 0, y: 0, w: 292, h: 186 };
    for (const [w, h] of [[1440, 654], [1200, 560], [1000, 520], [960, 340], [780, 470]]) {
      const room = roomOf({ w, h }, 74);
      const r = placeByBar(big, 340, 210, cam, room, []);
      const z = r.cam.zoom;
      const bar = stageBox(r.cam, { ...withBar(big, z, false), h: PIC_BAR.over / z });
      const st = { x: r.at.x * z + r.cam.x, y: r.at.y * z + r.cam.y, w: 340, h: 210 };
      expect(meets(bar, st), `${w}x${h}`).toBe(false);
      expect(bar.y >= 0 && bar.x >= 0 && bar.x + bar.w <= w && st.y >= 0 && st.y + st.h <= h, `${w}x${h}`).toBe(true);
    }
  });
  it("H2-3: over a sheet with no room for the bar, the picture isn't selected", () => {
    expect(barClear(24)).toBe(false);
    expect(barClear(86)).toBe(true);
    expect(tour).toContain("if (s.pic && (!s.sheet || barClear(s.sheet.y - (form.tight ? 0 : TAB_H)))) wallTour.hold(s.pic);");
  });
  it("C15: a sample picture has a still one, with the real bar's drawings", () => {
    const ghost = src("/src/components/wall/WallTourGhost.svelte");
    const bar = src("/src/components/wall/PictureBar.svelte");
    for (const d of ['<path d="M16.5 10.8 19 13.3l2.5-2.5" />', '<path d="M8.5 7.5v9L3 16.5z" />', '<path d="M2.5 6.5H15a2.5 2.5 0 0 1 2.5 2.5v12.5" />']) {
      expect(bar).toContain(d);
      expect(ghost).toContain(d);
    }
    expect(tour).toContain('kind="bar"');
  });
});

describe("C6 · the last step shows the whole route", () => {
  it("a tick may lie over the wall's things there, a chip's name never", () => {
    const stage = { w: 1400, h: 800 };
    const chip = (k: number, x: number) => ({ k, box: { x, y: 100, w: 150, h: CHIP_H }, tick: { x, y: 100, w: 35, h: CHIP_H } });
    const card: Rect = { x: 280, y: 60, w: 300, h: 200 };
    const chips = [chip(0, 40), chip(1, 300), chip(2, 800)];
    expect(shownChips(chips, [card], stage, 3).hidden).toContain(1);
    expect(shownChips(chips, [], stage, 3, [card])).toEqual({ shown: [0, 1, 2], hidden: [], ticks: [1] });
  });
});

describe("H2-4 · the last step over a sheet with little room", () => {
  it("the view stays where it was: the wall is never a stamp over the words", () => {
    // (Over the sheet of a 1000 × 560 window's stage, and of a docked one's.)
    const over = (w: number, h: number) => roomOf({ w, h }, 0, h - sheetPlace({ w, h }, stationForm({ w, h }, w < 760, 74, 210), 170, 74).at.y - SHEET_M + 10, false).h;
    expect(over(1000, 374)).toBeLessThan(WHOLE_MIN);
    expect(over(420, 654)).toBeGreaterThan(WHOLE_MIN);
    expect(tour).toContain("const cam = over.h < WHOLE_MIN ? prev : whole(over);");
  });
});

describe("C7, C8, C10 · the lit window cuts through nothing", () => {
  const note = (id: string, x: number, y: number, h: number, own = true) => ({ id, box: { x, y, w: 240, h }, own });
  const view: Rect = { x: 0, y: 0, w: 1440, h: 700 };

  it("a woken note's tab is in its box, for the window, the chips and the stations", () => {
    const a = note("1", 0, 0, 120);
    const b = note("2", 400, 0, 120);
    const t = withTabs({ ...NONE, notes: [a, b], threads: [{ id: "t", box: { x: 240, y: 30, w: 160, h: 4 }, a: a.box, b: b.box, woken: true }] });
    expect(t.notes[0].box).toEqual(a.box);
    expect(t.notes[1].box).toEqual({ ...b.box, y: -24, h: 144 });
    expect(t.threads[0].b).toEqual(t.notes[1].box);
    expect(withTabs({ ...NONE, notes: [a, b] }).notes[1].box).toEqual(b.box);
  });

  it("a note the window would cut is taken in whole, or the group stops before it", () => {
    // (The sample wall's: a column of two beside another; the last one too low for the room.)
    const t: WallThings = { ...NONE, notes: [note("1", 560, 140, 220), note("2", 880, 100, 280), note("3", 1190, 250, 210), note("4", 560, 420, 180), note("5", 1190, 500, 190)] };
    for (const most of [{ w: 1024, h: 540 }, { w: 1024, h: 420 }, { w: 1200, h: 640 }, { w: 600, h: 300 }]) {
      const lit = grow(notesTarget(t, view, most)!, 20);
      for (const n of t.notes) expect(!meets(lit, n.box) || holds(lit, n.box), `${most.w}x${most.h} note ${n.id}`).toBe(true);
    }
  });

  it("the samples' tab and caption count too: the window, and what the chips keep off", () => {
    const s = planSamples(NONE, view);
    const pic = s.find((x) => x.kind === "picture")!;
    const next = s.find((x) => x.kind === "next")!;
    expect(sampleBox(pic).h).toBe(pic.box.h + 26);
    expect(sampleBox(next).y).toBe(next.box.y - 24);
    expect(inTheWay(NONE, s)).toContainEqual(sampleBox(pic));
    expect(worldTarget("threads", NONE, s, view, { w: 900, h: 600 })!.y).toBeLessThanOrEqual(sampleBox(next).y);
    for (const a of s) for (const b of s) if (a !== b && a.kind !== "then" && b.kind !== "then") expect(meets(sampleBox(a), sampleBox(b))).toBe(false);
  });
});

describe("A3, B3 · a field, a menu or the tree out of the Wall keeps its own keys", () => {
  const key = (ctrlKey = false) => ({ ctrlKey });
  it("a field keeps them all, a menu or the tree all but the Ctrl keys (no Undo through it); else they are the tour's", () => {
    expect(keyKept("field", key())).toBe(true);
    expect(keyKept("field", key(true))).toBe(true);
    expect(keyKept("layer", key())).toBe(true);
    expect(keyKept("layer", key(true))).toBe(false);
    expect(keyKept(null, key())).toBe(false);
  });
  it("what has the keyboard: told by what it is in, never in the tour or its Wall", () => {
    // (An element as `closest` sees it: the kinds of box it is in.)
    const el = (kinds: string[], type = "text") => ({ closest: (sel: string) => (kinds.some((k) => sel.includes(k)) ? { type } : null) }) as unknown as Element;
    const no = () => false;
    expect(keyPlace(el(["input"]), no)).toBe("field");
    expect(keyPlace(el(["[role='menu']"]), no)).toBe("layer");
    expect(keyPlace(el(["[role='tree']"]), no)).toBe("layer");
    expect(keyPlace(el([]), no)).toBeNull();
    expect(keyPlace(el(["input"], "checkbox"), no)).toBeNull();
    expect(keyPlace(el(["input"]), () => true)).toBeNull();
    expect(keyPlace(null, no)).toBeNull();
  });
  it("asked first of all in the tour's key handler, once its first station has the keyboard (the capture line had it before); and Next never takes it from them after that", () => {
    const at = tour.indexOf("const key = (e: KeyboardEvent) => {");
    expect(tour.slice(at, tour.indexOf("tourKey(e, onButton)", at))).toContain("if (shownLast >= 0 && keyKept(keyPlace(a, ours), e)) return;");
    expect(tour).toContain("take && (opening || !keyPlace(document.activeElement, ours))) nextEl?.focus(");
  });
});

describe("B2, C13, C14 · the rest, where it is", () => {
  it("a toast stays above a station at the stage's foot", () => {
    expect(tour).toMatch(/\{#if toastFloor\}\n\s+<div class="toast-floor"[^>]*use:toastAbove><\/div>/);
  });
  it("H2-1: from a station to the next the toast keeps its place: its floor is the one the run goes to, the leaving one's until that has come", () => {
    const at = tour.indexOf("let toastFloor = $derived.by(");
    const floor = tour.slice(at, tour.indexOf("});", at));
    expect(floor).toContain("const to = floorOf(r.at);");
    expect(floor).toContain("cur >= 0 && cur === r.at ? null : floorOf(shownLast)");
    expect(tour).toContain("let shownLast = $state(-1);");
  });
  it("the dots' mark travels from the last step's place; the dots to come can be told from the card", () => {
    const st = src("/src/components/wall/WallTourStation.svelte");
    expect(st).toMatch(/@keyframes now-in \{\n\s+from \{\n\s+transform: translateX\(var\(--from\)\);/);
    for (const f of [st, src("/src/components/Tour.svelte")]) expect(f).toMatch(/\.dot \{[^}]*background: color-mix\(in srgb, var\(--soft\) 35%, var\(--card\)\);/);
  });
});
