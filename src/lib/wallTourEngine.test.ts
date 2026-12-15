// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its engine (T1): where each station goes on the wall and the camera that
// frames it, the route, the whole-route view, what each station is beside, the samples a station
// brings (in memory, never written, never in Undo), every way out putting back the view and the
// selection, the keys, the motion (and with less motion), and the hooks on the Wall.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n, t } from "./i18n.svelte";
import {
  CAP_MARK,
  PIN,
  SAMPLE_SIZE,
  STATION_GAP,
  besideGlass,
  capMark,
  capPieces,
  closePlan,
  frameTarget,
  freeSpot,
  homeWay,
  leg,
  movePlan,
  notesTarget,
  pictureTarget,
  placeStation,
  planSamples,
  ringPath,
  roomOf,
  routeCamera,
  sampleBox,
  stageBox,
  stationH,
  threadTarget,
  tourKey,
  worldTarget,
  type Cam,
  type Rect,
  type WallThings,
} from "./wallTourPlan";

const raw = import.meta.glob<string>(["/src/components/wall/WallTour.svelte", "/src/components/wall/WallView.svelte", "/src/components/wall/WallTourStation.svelte", "/src/components/wall/WallTourSample.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

const ROOM: Rect = { x: 24, y: 24, w: 1392, h: 700 };
const inRoom = (c: Cam, b: Rect, r = ROOM) => {
  const s = stageBox(c, b);
  return s.x >= r.x - 0.5 && s.y >= r.y - 0.5 && s.x + s.w <= r.x + r.w + 0.5 && s.y + s.h <= r.y + r.h + 0.5;
};
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const NONE: WallThings = { notes: [], pictures: [], threads: [], loose: [] };

afterEach(() => {
  i18n.choice = "en";
});

describe("where a station goes", () => {
  const T: Rect = { x: 0, y: 0, w: 200, h: 150 };

  it("beside its thing, on the right when there is room, and the camera stays when both show", () => {
    const cam = { x: 100, y: 100, zoom: 1 };
    const r = placeStation(T, 340, 200, cam, ROOM, []);
    expect(r.side).toBe("right");
    expect(r.at).toEqual({ x: 200 + STATION_GAP, y: 0 });
    expect(r.cam).toBe(cam);
  });

  it("on the side with free room: left when the right is taken, the camera framing both", () => {
    const r = placeStation(T, 340, 200, { x: 100, y: 100, zoom: 1 }, ROOM, [{ x: 240, y: 0, w: 300, h: 300 }]);
    expect(r.side).toBe("left");
    expect(r.at).toEqual({ x: -STATION_GAP - 340, y: 0 });
    expect(inRoom(r.cam, { x: r.at.x, y: 0, w: 568, h: 200 })).toBe(true);
  });

  it("a zone round the thing itself never counts as in the way", () => {
    expect(placeStation(T, 340, 200, { x: 100, y: 100, zoom: 1 }, ROOM, [{ x: -500, y: -500, w: 2000, h: 2000 }]).side).toBe("right");
  });

  it("between sides alike, the one nearer the station before (a shorter route)", () => {
    expect(placeStation(T, 340, 200, { x: 600, y: 300, zoom: 1 }, ROOM, [], { x: -1000, y: 75 }).side).toBe("left");
    expect(placeStation(T, 340, 200, { x: 600, y: 300, zoom: 1 }, ROOM, [], { x: 1400, y: 75 }).side).toBe("right");
  });

  it("frames at 50–100 %: never past 100 %, never under 50 %", () => {
    expect(placeStation(T, 340, 200, { x: 0, y: 0, zoom: 2 }, ROOM, []).cam.zoom).toBe(1);
    expect(placeStation(T, 340, 200, { x: 0, y: 0, zoom: 0.2 }, ROOM, []).cam.zoom).toBe(0.5);
    // (A thing too big for both at 50 %: the station whole in view, beside as much of it as fits.)
    const big = { x: 0, y: 0, w: 3000, h: 2000 };
    const r = placeStation(big, 340, 200, { x: 0, y: 0, zoom: 0.8 }, ROOM, []);
    expect(r.cam.zoom).toBe(0.5);
    expect(inRoom(r.cam, { ...r.at, w: 340 / 0.5, h: 200 / 0.5 })).toBe(true);
    // (Its zoom kept when both fit at it.)
    expect(placeStation(T, 340, 200, { x: 5000, y: 5000, zoom: 0.75 }, ROOM, []).cam.zoom).toBe(0.75);
  });

  it("on the glass, by its control: over the zoom, beside the dock, under the switch", () => {
    const S = { w: 1440, h: 660 };
    expect(besideGlass({ x: 1200, y: 610, w: 200, h: 40 }, 340, 180, S, "above")).toEqual({ x: 1060, y: 418 });
    expect(besideGlass({ x: 530, y: 600, w: 390, h: 44 }, 340, 180, S, "left")).toEqual({ x: 530 - STATION_GAP - 340, y: 464 });
    // (No room left of the dock: above it.)
    expect(besideGlass({ x: 100, y: 600, w: 390, h: 44 }, 340, 180, S, "left").y).toBe(600 - STATION_GAP - 180);
    // (The switch over the stage: the station under its top, 22 px kept for its tab.)
    expect(besideGlass({ x: 330, y: -40, w: 200, h: 28 }, 340, 180, S, "below")).toEqual({ x: 328, y: 38 });
  });

  it("docked, the room is above the sheet over the dock, and its thing is framed there", () => {
    const room = roomOf({ w: 420, h: 640 }, 70, 200);
    expect(room.y + room.h).toBe(640 - 24 - 200 - 12);
    const c = frameTarget({ x: 0, y: 0, w: 240, h: 200 }, room, { x: 0, y: 0, zoom: 1 });
    expect(inRoom(c, { x: 0, y: 0, w: 240, h: 200 }, room)).toBe(true);
    // (Already in view: it stays.)
    expect(frameTarget({ x: 0, y: 0, w: 100, h: 100 }, room, c)).toBe(c);
  });

  it("guesses a station's height from its words, taller for more words, and never short", () => {
    const one = stationH("Move around", "x".repeat(60));
    const four = stationH("Move around", "x".repeat(160));
    expect(four).toBeGreaterThan(one);
    expect(one).toBeGreaterThanOrEqual(140);
  });
});

describe("the route", () => {
  it("a leg is a Then thread's curve: level when it goes across, upright when it goes down", () => {
    expect(leg({ x: 0, y: 0 }, { x: 400, y: 100 })).toMatch(/^M0 0 C\d+(\.\d)? 0 /);
    expect(leg({ x: 0, y: 0 }, { x: 100, y: 400 })).toMatch(/^M0 0 C0 \d/);
  });

  it("the last step shows it whole, every pin in the room with room for its chip, below 50 % if it must", () => {
    const pins = [
      { x: 0, y: 0 },
      { x: 2000, y: 0 },
      { x: 2000, y: 1500 },
      { x: 0, y: 1500 },
    ];
    const c = routeCamera(pins, [], ROOM);
    expect(c.zoom).toBeLessThan(0.5);
    expect(c.zoom).toBeGreaterThan(0.1);
    for (const p of pins) expect(inRoom(c, { x: p.x - PIN.x / c.zoom, y: p.y - PIN.y / c.zoom, w: 220 / c.zoom, h: 34 / c.zoom })).toBe(true);
    expect(routeCamera([{ x: 0, y: 0 }, { x: 10, y: 10 }], [], ROOM).zoom).toBe(1);
  });

  it("the pen's ring goes round a detail of the picture, a little more than once", () => {
    const b = { x: 100, y: 100, w: 300, h: 200 };
    const r = ringPath(b);
    expect(r.start.x).toBeGreaterThan(b.x);
    expect(r.start.x).toBeLessThan(b.x + b.w);
    expect(r.d.match(/C/g)!.length).toBe(24);
  });
});

describe("what each station is beside", () => {
  const view = { x: 0, y: 0, w: 1400, h: 700 };
  const most = { w: 800, h: 600 };

  it("the board's own notes, nearest the view's middle, grouped while they fit (a visitor only when it has none)", () => {
    const t: WallThings = {
      ...NONE,
      notes: [
        { id: "1", box: { x: 600, y: 300, w: 240, h: 120 }, own: true },
        { id: "2", box: { x: 880, y: 300, w: 240, h: 120 }, own: true },
        { id: "3", box: { x: 680, y: 340, w: 240, h: 120 }, own: false },
        { id: "4", box: { x: 4000, y: 300, w: 240, h: 120 }, own: true },
      ],
    };
    // (The visitor between them, which the lit window would cut, is taken in whole: 1.5.1 C8.)
    expect(notesTarget(t, view, most)).toEqual({ x: 600, y: 300, w: 520, h: 160 });
    expect(notesTarget({ ...NONE, notes: [t.notes[2]] }, view, most)).toEqual(t.notes[2].box);
    expect(notesTarget(NONE, view, most)).toBeNull();
  });

  it("the largest picture in or near view, else the largest anywhere", () => {
    const pics = [
      { id: "a", box: { x: 100, y: 100, w: 200, h: 100 } },
      { id: "b", box: { x: 400, y: 100, w: 300, h: 200 } },
      { id: "c", box: { x: 9000, y: 100, w: 900, h: 900 } },
    ];
    expect(pictureTarget({ ...NONE, pictures: pics }, view)?.id).toBe("b");
    expect(pictureTarget({ ...NONE, pictures: [pics[2]] }, view)?.id).toBe("c");
  });

  it("a Then thread, a woken pair first, with its two notes", () => {
    const a = { x: 0, y: 0, w: 240, h: 120 };
    const b = { x: 400, y: 0, w: 240, h: 120 };
    const threads = [
      { id: "near", box: { x: 600, y: 330, w: 40, h: 10 }, a, b, woken: false },
      { id: "woke", box: { x: 240, y: 50, w: 160, h: 10 }, a, b: { ...b, y: 200 }, woken: true },
    ];
    expect(threadTarget({ ...NONE, threads }, view)).toEqual({ x: 0, y: 0, w: 640, h: 320 });
  });
});

describe("the samples a station brings", () => {
  const view = { x: 0, y: 0, w: 1400, h: 700 };

  it("an empty wall gets them all, laid together as a small example in the view's middle", () => {
    const s = planSamples(NONE, view);
    expect(s.map((x) => [x.kind, x.step])).toEqual([
      ["first", 0],
      ["words", 0],
      ["picture", 3],
      ["next", 5],
      ["then", 5],
    ]);
    const boxes = s.filter((x) => x.kind !== "then").map((x) => x.box);
    for (const a of boxes) for (const b of boxes) if (a !== b) expect(overlap(a, b)).toBe(false);
    for (const b of boxes) expect(overlap(b, view)).toBe(true);
    // (Ids of their own, never a row's.)
    for (const x of s) expect(x.id.startsWith("tour:")).toBe(true);
    expect(s.find((x) => x.kind === "then")!.ends).toHaveLength(2);
    // (Each station of the wall's own things finds them: the notes, the picture, the thread.)
    expect(worldTarget("side", NONE, s, view, { w: 900, h: 600 })).toEqual({ x: s[0].box.x, y: s[0].box.y, w: SAMPLE_SIZE.words.w, h: s[1].box.y + s[1].box.h - s[0].box.y });
    expect(worldTarget("pencil", NONE, s, view, { w: 900, h: 600 })).toEqual(sampleBox(s[2]));
    expect(worldTarget("move", NONE, s, view, { w: 900, h: 600 })).toBeNull();
  });

  it("a wall that has every kind gets none; one that lacks pictures gets one, in free room", () => {
    const full: WallThings = {
      notes: [{ id: "1", box: { x: 600, y: 300, w: 240, h: 120 }, own: true }],
      pictures: [{ id: "p", box: { x: 100, y: 100, w: 300, h: 200 } }],
      threads: [{ id: "t", box: { x: 0, y: 0, w: 10, h: 10 }, a: { x: 0, y: 0, w: 1, h: 1 }, b: { x: 0, y: 0, w: 1, h: 1 }, woken: false }],
      loose: [],
    };
    expect(planSamples(full, view)).toEqual([]);
    const s = planSamples({ ...full, pictures: [] }, view);
    expect(s.map((x) => x.kind)).toEqual(["picture"]);
    expect(overlap(s[0].box, full.notes[0].box)).toBe(false);
  });

  it("free room: the nearest spot clear of everything", () => {
    const busy = [{ x: -200, y: -200, w: 400, h: 400 }];
    const p = freeSpot({ w: 200, h: 100 }, { x: 0, y: 0 }, busy, 40);
    expect(overlap({ ...p, w: 200, h: 100 }, { x: -240, y: -240, w: 480, h: 480 })).toBe(false);
    expect(freeSpot({ w: 200, h: 100 }, { x: 0, y: 0 }, [])).toEqual({ x: -100, y: -50 });
  });
});

describe("a step's words with their keycaps", () => {
  it("are cut round the keycaps, what follows a keycap kept on its line with it", () => {
    const filled = `The wheel moves the view and ${capMark(0)} zooms. ${capMark(1)}+drag carries it anywhere.`;
    expect(capPieces(filled, ["Ctrl+wheel", "Space"])).toEqual([
      { text: "The wheel moves the view and " },
      { cap: "Ctrl+wheel", glue: "" },
      { text: " zooms. " },
      { cap: "Space", glue: "+drag" },
      { text: " carries it anywhere." },
    ]);
    expect(capPieces(`in the ${capMark(0)} menu`, ["?"])[1]).toEqual({ cap: "?", glue: "" });
    expect(capPieces(`menu ${capMark(0)}.`, ["?"])).toEqual([{ text: "menu " }, { cap: "?", glue: "." }]);
  });

  it("in French, t()'s typography is kept and never touches the marks", () => {
    i18n.choice = "fr";
    const filled = t("{pencil} takes the pencil: draw on a picture as on a print, and the strokes move with it. {eraser} is the eraser.", { pencil: capMark(0), eraser: capMark(1) });
    expect(filled).toContain(CAP_MARK);
    const p = capPieces(filled, ["D", "E"]);
    expect(p[0]).toEqual({ cap: "D", glue: "" });
    expect((p[1] as { text: string }).text).toContain("crayon :");
  });
});

describe("the keys while it shows", () => {
  const k = (key: string, m: Partial<{ ctrl: boolean; alt: boolean; shift: boolean; repeat: boolean; code: string }> = {}, onButton = false) =>
    tourKey({ key, code: m.code, ctrlKey: !!m.ctrl, altKey: !!m.alt, shiftKey: !!m.shift, repeat: !!m.repeat }, onButton);

  it("→ and Enter go on, ← goes back, Esc closes, Tab stays in the station", () => {
    expect(k("ArrowRight")).toBe("next");
    expect(k("Enter")).toBe("next");
    expect(k("Enter", {}, true)).toBe("press");
    expect(k("ArrowLeft")).toBe("back");
    expect(k("Escape")).toBe("close");
    expect(k("Tab")).toBe("tab");
    expect(k("Tab", { shift: true })).toBe("tab");
  });

  it("Alt+Left, Backspace and the browser's Back go through the app's own Back (the tour's layer)", () => {
    expect(k("ArrowLeft", { alt: true })).toBe("pass");
    expect(k("ArrowRight", { alt: true })).toBe("pass");
    expect(k("Backspace")).toBe("pass");
    expect(k("BrowserBack")).toBe("pass");
  });

  it("nothing else reaches the Wall: no tool key, Space, Delete, Undo or Redo; Ctrl+Shift+W closes it and turns the board", () => {
    for (const key of ["v", "h", "t", "z", "d", "e", " ", "Delete", "ArrowUp", "PageDown"]) expect(k(key), key).toBe("stop");
    expect(k("z", { ctrl: true, code: "KeyZ" })).toBe("stop");
    expect(k("y", { ctrl: true, code: "KeyY" })).toBe("stop");
    expect(k("Z", { ctrl: true, shift: true, code: "KeyZ" })).toBe("stop");
    expect(k("ArrowRight", { repeat: true })).toBe("stop");
    expect(k("W", { ctrl: true, shift: true, code: "KeyW" })).toBe("turn");
  });
});

describe("the motion", () => {
  it("Next: the station folds, its chip comes, the leg draws with the glide, the next rises at its end (≈ 0.6 s)", () => {
    const m = movePlan(1, false);
    expect(m.outMs).toBe(160);
    expect(m.line).toBe(m.glide);
    expect(m.lineMs).toBe(420);
    expect(m.chip).toBeLessThan(m.line);
    expect(m.rise).toBeLessThan(m.line + m.lineMs);
    expect(m.rise).toBeGreaterThan(m.line + m.lineMs * 0.6);
    expect(m.total).toBeLessThan(750);
  });

  it("Back plays it in reverse: the leg undraws with the glide back, then the chip unfolds", () => {
    const m = movePlan(-1, false);
    expect(m.line).toBeLessThan(m.rise);
    expect(m.chip).toBe(m.rise);
  });

  it("with less motion, the quick tour's fade way: out, the camera cuts, the route whole, in", () => {
    for (const dir of [1, -1] as const) {
      const m = movePlan(dir, true);
      expect(m.lineMs).toBe(0);
      expect(m.outMs).toBe(150);
      expect(m.riseMs).toBe(150);
      expect(m.glide).toBe(m.outMs);
      expect(m.rise).toBe(m.outMs);
    }
    expect(closePlan(5, true)).toMatchObject({ lineMs: 0, glideMs: 0 });
  });

  it("closing: the route undraws from its end (each leg in turn), the camera glides home (≈ 0.5 s)", () => {
    const c = closePlan(6, false);
    expect(c.glideMs).toBe(500);
    expect(c.legMs).toBeLessThanOrEqual(c.lineMs);
    expect(closePlan(0, false).lineMs).toBe(0);
  });

  it("the camera goes home every way: glides after Done, Skip, × or Esc; put back at once under what covers it or as the board turns; a Wall going keeps it", () => {
    expect(homeWay("done")).toBe("glide");
    expect(homeWay("covered")).toBe("cut");
    expect(homeWay("turn")).toBe("cut");
    expect(homeWay("gone")).toBe("stay");
  });
});

describe("the run: every way out puts back the view and the selection; the samples are never written", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  async function setUp() {
    const { testStore } = await import("./testStore");
    const { store, api } = await testStore("?boards=sample&wall=sample&walltour=new");
    const { wallTour } = await import("./wallTour.svelte");
    const { wall } = await import("./wall.svelte");
    const log: string[] = [];
    let cam: Cam = { x: 10, y: 20, zoom: 0.75 };
    const camera = {
      get: () => cam,
      size: () => ({ w: 1400, h: 700 }),
      bottom: () => 80,
      ease: (to: Cam, ms?: number) => (log.push(`ease ${JSON.stringify(to)} ${ms}`), (cam = to), Promise.resolve()),
      home: (to: Cam, ms?: number) => (log.push(`home ${JSON.stringify(to)} ${ms}`), (cam = to), Promise.resolve()),
      land: () => void log.push("land"),
      set: (to: Cam) => (log.push(`set ${JSON.stringify(to)}`), void (cam = to)),
      flush: () => void log.push("flush"),
    };
    let selected = "you had this";
    const things = { notes: [], pictures: [{ id: "pic", box: { x: 0, y: 0, w: 300, h: 200 } }], threads: [], loose: [] };
    const wallHands = {
      things: () => things,
      select: (id: string) => {
        const was = selected;
        selected = id;
        log.push(`select ${id}`);
        return () => (log.push("given back"), void (selected = was));
      },
    };
    const run = () => {
      wallTour.start("menu");
      wallTour.attach(camera, wallHands);
      cam = { x: 400, y: -30, zoom: 0.5 };
    };
    return { store, api, wallTour, wall, log, camera, wallHands, run, sel: () => selected, home: { x: 10, y: 20, zoom: 0.75 } };
  }

  it("taking the run writes a camera save still pending first, and notes the view you had", async () => {
    const { wallTour, log, run, home } = await setUp();
    run();
    // (A glide home from a run just closed lands first, then the pending save is written.)
    expect(log.slice(0, 2)).toEqual(["land", "flush"]);
    expect(wallTour.home).toEqual(home);
    // (Once: a second Wall can't take it over.)
    const other = { get: () => ({ x: 0, y: 0, zoom: 1 }), size: () => ({ w: 1, h: 1 }), bottom: () => 0, ease: () => Promise.resolve(), home: () => Promise.resolve(), land: () => {}, set: () => {}, flush: () => log.push("other flush") };
    wallTour.attach(other, { things: () => NONE, select: () => () => {} });
    expect(log).not.toContain("other flush");
    wallTour.close();
  });

  for (const [how, close, expected] of [
    ["Done on the last", (_w: unknown, wt: typeof import("./wallTour.svelte").wallTour) => {
      while (!wt.last) wt.next();
      wt.next();
    }, "ease"],
    ["Skip (Back on the first)", (_w: unknown, wt: typeof import("./wallTour.svelte").wallTour) => {
      while (wt.i > 0) wt.back();
      wt.back();
    }, "ease"],
    ["×, Skip or Esc", (_w: unknown, wt: typeof import("./wallTour.svelte").wallTour) => wt.close("done"), "ease"],
    ["a view opening, a reminder, the panel hiding", (_w: unknown, wt: typeof import("./wallTour.svelte").wallTour) => wt.close("covered"), "set"],
    ["Ctrl+Shift+W", (_w: unknown, wt: typeof import("./wallTour.svelte").wallTour) => wt.close("turn"), "set"],
    ["the Wall going", (_w: unknown, wt: typeof import("./wallTour.svelte").wallTour) => wt.close("gone"), null],
  ] as const)
    it(`closing by ${how}: the selection given back, the view home (${expected ?? "kept: never saved"})`, async () => {
      const { wallTour, log, run, home, sel, camera } = await setUp();
      run();
      for (let i = 0; i < 3; i++) wallTour.next();
      wallTour.hold("pic");
      expect(sel()).toBe("pic");
      close(camera as never, wallTour);
      expect(wallTour.open).toBe(false);
      expect(sel()).toBe("you had this");
      const homeLines = log.filter((l) => l.startsWith("home") || l.startsWith("ease") || l.startsWith("set"));
      // (The glide home is one that lands where it was going if anything stops it: M6.)
      if (expected === "ease") expect(homeLines).toEqual([`home ${JSON.stringify(home)} 500`]);
      else if (expected === "set") expect(homeLines).toEqual([`set ${JSON.stringify(home)}`]);
      else expect(homeLines).toEqual([]);
      expect(wallTour.layer.samples).toEqual([]);
      expect(wallTour.home).toBeNull();
    });

  it("the picture step's selection is given back as it is left, once, and taken only once", async () => {
    const { wallTour, log, run, sel } = await setUp();
    run();
    wallTour.hold("pic");
    wallTour.hold("pic");
    expect(log.filter((l) => l.startsWith("select"))).toHaveLength(1);
    wallTour.letGo();
    wallTour.letGo();
    expect(sel()).toBe("you had this");
    expect(log.filter((l) => l === "given back")).toHaveLength(1);
    wallTour.close("gone");
    expect(log.filter((l) => l === "given back")).toHaveLength(1);
  });

  it("the samples live in the tour's state only: a whole run writes nothing, adds no row, nothing in Undo, and they go on close", async () => {
    const { wallTour, wall, store, api, run } = await setUp();
    const writes = vi.spyOn(api, "wallWrite");
    const board = "main:work";
    const rows = wall.itemsOf(board);
    const items = store.items;
    const notes = store.notes;
    const undo = store.history.canUndo;
    run();
    wallTour.lay(planSamples(NONE, { x: 0, y: 0, w: 1400, h: 700 }));
    expect(wallTour.layer.samples.map((s) => s.for)).toEqual(["note", "note", "picture", "thread", "thread"]);
    for (let i = 0; i < 7; i++) wallTour.next();
    expect(wallTour.open).toBe(false);
    expect(wallTour.layer.samples).toEqual([]);
    expect(writes).not.toHaveBeenCalled();
    expect(wall.itemsOf(board)).toBe(rows);
    expect(store.items).toBe(items);
    expect(store.notes).toBe(notes);
    expect(store.history.canUndo).toBe(undo);
  });

  it("the sample's drawing reaches no store: it imports neither the store nor the wall's, and writes nothing", () => {
    const sample = src("/src/components/wall/WallTourSample.svelte");
    // (Its type alone may come from the tour's state: never a value of the store's or the wall's.)
    expect(sample).not.toMatch(/^\s*import \{[^}]*\} from "\.\.\/\.\.\/lib\/(store|wall|wallTour)\.svelte"/m);
    expect(sample).not.toMatch(/\b(wallWrite|setSetting|record|putOn|saveCamera)\(/);
  });
});

// (These read the sources: pins that the hooks are where they must be. The runs themselves, the
// restarts, the starts while covered and every close are played in wallTourFix.test.ts.)
describe("the hooks on the Wall (source pins)", () => {
  const view = src("/src/components/wall/WallView.svelte");
  const tourSrc = src("/src/components/wall/WallTour.svelte");

  it("the Wall's guards read the run drawn (attached), never `open`: no press, wheel, Space, zoom button while it shows; no camera saved (M1)", () => {
    expect(view).toMatch(/function downFirst\(e: PointerEvent\) \{\n[^\n]*\n\s+if \(!mine \|\| wallTour\.attached\) return;/);
    expect(view).toMatch(/function down\(e: PointerEvent\) \{\n\s+if \(!live \|\| !stage \|\| wallTour\.attached\) return;/);
    expect(view).toContain("if (wallTour.attached) return void e.preventDefault();");
    expect(view).toMatch(/if \(store\.focus\) return;\n[^\n]*\n\s+if \(wallTour\.attached\) return;\n\s+e\.preventDefault\(\);\n\s+spaceHeld = true;/);
    expect(view).toContain("if (!save || wallTour.attached) return;");
    expect(view).toContain("step: (dir: 1 | -1) => void (!wallTour.attached && easeTo(");
    expect(view).toMatch(/fit: \(\) => \{\n\s+if \(wallTour\.attached\) return;/);
    expect(view).not.toContain("wallTour.open");
  });

  it("every glide stopped on its way goes through `stopEase` (the glide home lands first: M6), and the arrival reads the middle lazily (L7)", () => {
    const cancels = view.match(/cancelAnimationFrame\(easing\);/g) ?? [];
    // (Only `stopEase` itself, and the Wall taken off the page.)
    expect(cancels).toHaveLength(2);
    expect(view).toMatch(/function stopEase\(\) \{\n\s+cancelAnimationFrame\(easing\);\n\s+const l = landing\.take\(\);\n\s+if \(l\) moveTo\(l, false\);/);
    expect(view).toMatch(/home: \(to, ms\) => \{\n\s+const done = easeTo\(to, ms, false\);\n\s+landing\.aim\(to\);/);
    expect(view).toContain("arrival(mine ? known : null, () => middleWorld(), () => lastBoxes, GUESS_H)");
  });

  it("the empty hint steps aside, a pending save is flushed, and the tour gets the Wall's things and selection", () => {
    expect(view).toContain("{:else if empty && !wallTour.attached}");
    expect(view).toMatch(/flush: \(\) => \{\n\s+if \(saveTimer === undefined\) return;\n\s+clearTimeout\(saveTimer\);/);
    expect(view).toContain("<WallTour {board} on={mine} {stage} camera={tourCamera} wall={tourWall}");
  });

  it("its layer mounts empty and runs nothing until the tour opens on this Wall; its keys are taken first", () => {
    const tpl = tourSrc.slice(tourSrc.lastIndexOf("</script>") + 9, tourSrc.indexOf("<style>")).trim();
    expect(tpl.startsWith("{#if r.live}")).toBe(true);
    expect(tpl.endsWith("{/if}")).toBe(true);
    expect(tourSrc).toContain('window.addEventListener("keydown", key, true)');
    expect(tourSrc).toContain("pushLayer(() => wallTour.close(\"done\")");
    // (The station and its chip are rehearsed off the page, in a calm moment.)
    expect(tourSrc).toMatch(/calmMoment\([^)]*\)[\s\S]*unmount\(mount\(WallTourStation/);
    // (Each station is a dialog, said politely.)
    expect(src("/src/components/wall/WallTourStation.svelte")).toContain('role="dialog" aria-modal="true"');
    expect(tourSrc).toContain('aria-live="polite">{cur >= 0 ? t("Wall tour, step {a} of {b}"');
  });

  it("a station's pin sits under its chip's tick", () => {
    expect(PIN).toEqual({ x: 18, y: 17 });
  });
});
