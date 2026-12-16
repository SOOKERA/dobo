// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its fix round (design/wall-tour/audit/T.md), played as it runs: a run
// closed and asked again at 0, 150 and 600 ms (H1: each run its own, the way out's timer never
// cancelled by a move, the view you had found again); a toast's Show under the tour saves your
// view, never the tour's (H2); asked while something covers the Wall, it never waits open over
// it (M1); every way out puts the view back its way, and counts as seen only as the owner's call
// says (L4, L5); Esc, then a gesture during the glide home: it lands home first (M6); from All or
// a folder, the last board shown whose Wall exists (L6). The chips and the route keep off what is
// on the wall (P1, P2), and the rest of the round's pins (M2, M3, M5, M7, L1, L2, L3, L8, L11).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Landing, TourRun, beginStep } from "./wallTourRun.svelte";
import { CHIP_H, CHIP_M, COMPACT_Z, PIN, chipBox, chipSpot, inTheWay, pathPoints, overLength, placeStation, routeCamera, routeLeg, shownChips, type Cam, type Rect, type WallThings } from "./wallTourPlan";

const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/Toast.svelte", "/src/components/wall/WallView.svelte", "/src/components/wall/WallTour.svelte", "/src/components/wall/WallTourStation.svelte", "/src/components/wall/WallTourGhost.svelte", "/src/components/wall/WallZoom.svelte", "/src/lib/i18n/fr-walltour.ts", "/src/lib/i18n/fr-wall.ts"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

type Tour = typeof import("./wallTour.svelte").wallTour;
const NONE: WallThings = { notes: [], pictures: [], threads: [], loose: [] };
const HOME: Cam = { x: 10, y: 20, zoom: 0.75 };
const TOUR_CAM: Cam = { x: 400, y: -30, zoom: 0.5 };

/** WallView's camera as the tour drives it, with its glide home as WallView plays it: aimed with
 * a `Landing`, stopped on its way by anything (a gesture, a zoom button, another run), landing
 * home first then. `glide`: where the glide home has got to while it runs (half-way here). */
function wallCamera(start: Cam = HOME) {
  const log: string[] = [];
  const landing = new Landing();
  let cam = start;
  let gliding = false;
  const stopEase = () => {
    gliding = false;
    const l = landing.take();
    if (l) cam = l;
  };
  const camera = {
    get: () => cam,
    size: () => ({ w: 1400, h: 700 }),
    bottom: () => 80,
    ease: (to: Cam, ms?: number) => (stopEase(), log.push(`ease ${ms}`), (cam = to), Promise.resolve()),
    home: (to: Cam, ms?: number) => {
      stopEase();
      log.push(`home ${JSON.stringify(to)} ${ms}`);
      // (On its way: half-way between the tour's view and yours.)
      cam = { x: (cam.x + to.x) / 2, y: (cam.y + to.y) / 2, zoom: (cam.zoom + to.zoom) / 2 };
      gliding = true;
      landing.aim(to);
      return new Promise<void>(() => {});
    },
    land: () => {
      log.push("land");
      if (landing.aimed) stopEase();
    },
    set: (to: Cam) => (stopEase(), log.push(`set ${JSON.stringify(to)}`), void (cam = to)),
    flush: () => void log.push("flush"),
  };
  /** The Wall's hands' `view` (WallView): where a glide home is going, else the camera. */
  const view = (): Cam => landing.target ?? cam;
  /** A gesture of yours: it stops any glide (landing it first), then moves the view by `dx`. */
  const gesture = (dx: number) => {
    stopEase();
    cam = { ...cam, x: cam.x + dx };
  };
  /** The glide home reaching its end by itself. */
  const arrive = () => {
    if (!gliding) return;
    stopEase();
  };
  return { camera, log, view, gesture, arrive, now: () => cam, move: (c: Cam) => void (cam = c), gliding: () => gliding };
}
const hands = { things: () => NONE, select: () => () => {} };

async function loadTour(search = "?walltour=new") {
  const { testStore } = await import("./testStore");
  const { store } = await testStore(search);
  const { wallTour, seenBy } = await import("./wallTour.svelte");
  const settings = await import("./wallTourSettings");
  return { store, wallTour, seenBy, seen: () => settings.wallTourSeen(store.settings) };
}

/** One Wall drawing the tour, as WallTour.svelte does: it takes the run when `beginStep` says so,
 * and plays the way out (580 ms) as the tour closes. */
function aWall(wallTour: Tour, cam = wallCamera(), board = "main:work") {
  let resets = 0;
  const r = new TourRun(wallTour, () => resets++);
  let off: (() => void) | null = null;
  const tryBegin = (o: Partial<{ on: boolean; gliding: boolean; covered: boolean }> = {}) => {
    const step = beginStep({ open: wallTour.open, attached: wallTour.attached, on: o.on ?? true, stage: true, gliding: o.gliding ?? false, board, asked: wallTour.board, covered: o.covered ?? false });
    if (step === "close") wallTour.close("covered");
    else if (step === "begin" && r.begin(cam.camera, hands)) {
      off?.();
      off = wallTour.onClose(() => r.leave(580));
      // (The station's camera: the tour's, never saved.)
      cam.move(TOUR_CAM);
    }
    return step;
  };
  return { r, cam, tryBegin, resets: () => resets };
}

describe("H1 · a run closed and asked again at once is a new run, the old one gone", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => vi.useRealTimers());

  for (const after of [0, 150, 600])
    it(`closed at step 3 by Esc, asked again ${after} ms later: it shows, attached, from the view you had; closed again, nothing is left`, async () => {
      const { wallTour } = await loadTour();
      const w = aWall(wallTour);
      wallTour.start("menu");
      expect(w.tryBegin()).toBe("begin");
      const first = w.r.run;
      wallTour.next();
      wallTour.next();
      w.r.at = 2;
      // (A move under way as it closes.)
      w.r.later(300, () => {});
      wallTour.close("done");
      expect(w.r.going).toBe(true);
      vi.advanceTimersByTime(after);
      wallTour.start("menu");
      expect(wallTour.attached).toBe(false);
      expect(w.tryBegin()).toBe("begin");
      // (A new run: attached, its own number, not on its way out, at no station yet.)
      expect([wallTour.attached, w.r.owns(), w.r.going, w.r.at, wallTour.i]).toEqual([true, true, false, -1, 0]);
      expect(w.r.run).not.toBe(first);
      // (The view it goes home to is yours, never a half-way glide's.)
      expect(wallTour.home).toEqual(HOME);
      // (The old way out's end never fires on the new run.)
      vi.advanceTimersByTime(2000);
      expect([w.r.mine, w.r.live, w.r.owns()]).toEqual([true, true, true]);
      wallTour.close("done");
      expect(w.r.going).toBe(true);
      vi.advanceTimersByTime(579);
      expect(w.r.live).toBe(true);
      vi.advanceTimersByTime(1);
      expect([w.r.live, w.r.mine, w.r.going, w.r.run, w.r.at]).toEqual([false, false, false, 0, -1]);
      expect(wallTour.open).toBe(false);
    });

  it("a move settling never cancels the way out's end (its own timer)", async () => {
    const { wallTour } = await loadTour();
    const w = aWall(wallTour);
    wallTour.start("menu");
    w.tryBegin();
    w.r.later(100, () => {});
    wallTour.close("done");
    // (What `settle` does as a station comes: the move's timers only.)
    w.r.clearMoves();
    expect(w.r.leavingNow).toBe(true);
    vi.advanceTimersByTime(580);
    expect([w.r.live, w.r.mine]).toEqual([false, false]);
    expect(w.resets()).toBe(1);
  });

  it("an older run's effects never act: only the run drawn now owns the Wall", async () => {
    const { wallTour } = await loadTour();
    const a = aWall(wallTour);
    wallTour.start("menu");
    a.tryBegin();
    expect(a.r.owns()).toBe(true);
    wallTour.close("done");
    expect(a.r.owns()).toBe(false);
    wallTour.start("menu");
    // (Not yet drawn: not owned, though this Wall is still on its way out.)
    expect(a.r.owns()).toBe(false);
    a.tryBegin();
    expect(a.r.owns()).toBe(true);
    wallTour.close("gone");
  });
});

describe("H2 · a Show pressed under the tour saves your view, never the tour's", () => {
  beforeEach(() => vi.resetModules());

  it("Show on its board: the view saved and kept for Back to the wall is the one you had", async () => {
    const { testStore } = await import("./testStore");
    const { store } = await testStore("?boards=sample&wall=sample&walltour=new");
    const { wallTour } = await import("./wallTour.svelte");
    const { wallUi } = await import("./wallUi.svelte");
    const { wall } = await import("./wall.svelte");
    const trip = await import("./wallTrip.svelte");
    const from = "main:work";
    const note = store.notes.find((n) => n.space === "work")!;
    wallUi.on = from;
    const cam = wallCamera();
    wallTour.start("menu");
    wallTour.attach(cam.camera, hands);
    // (The tour's camera, as the Wall shows it now.)
    wallUi.cam = TOUR_CAM;
    trip.showOnItsBoard(note.id, from);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(wall.camera(from)).toEqual(HOME);
    expect(trip.wallTrip.back?.cam).toEqual(HOME);
    wallTour.close("gone");
    // (No tour: the Wall's own camera, as before.)
    wallUi.cam = { x: 5, y: 6, zoom: 1 };
    trip.showOnItsBoard(note.id, from);
    await new Promise((r) => setTimeout(r, 0));
    expect(wall.camera(from)).toEqual({ x: 5, y: 6, zoom: 1 });
  });

  // (Toast.svelte's press, in one task: the tour closed, then the toast's act. `wallUi.cam` is copied
  // from the Wall's camera by an effect, which never runs between the two: it stays the tour's.)
  for (const [name, closedBefore] of [["pressed under the tour", false], ["pressed in the glide home after Esc", true]] as const)
    it(`Show on another wall, ${name}: the view saved and kept for Back to the wall is the one you had (1.5.1 audit A1)`, async () => {
      const { testStore } = await import("./testStore");
      const { store } = await testStore("?boards=sample&wall=sample&walltour=new");
      const { wallTour } = await import("./wallTour.svelte");
      const { wallUi } = await import("./wallUi.svelte");
      const { wall } = await import("./wall.svelte");
      const trip = await import("./wallTrip.svelte");
      const from = "main:work";
      const note = store.notes.find((n) => n.space === "work" && !store.inboxIds.has(n.id) && !n.archived)!;
      const to = store.places.find((p) => p.kind === "board" && p.space === "work" && wall.mayPut(String(p.id), note) && store.noteBoard(note) !== p.id)!;
      expect(await wall.putOn(String(to.id), note.id)).toBeTruthy();
      const cam = wallCamera();
      wallUi.on = from;
      wallUi.hands = { view: cam.view } as unknown as typeof wallUi.hands;
      wallTour.start("first", from);
      wallTour.attach(cam.camera, hands);
      cam.move(TOUR_CAM);
      wallUi.cam = TOUR_CAM;
      if (closedBefore) {
        wallTour.close("done");
        // (Half-way home, as the Wall shows it.)
        expect(cam.gliding()).toBe(true);
        wallUi.cam = cam.now();
        expect(cam.now()).not.toEqual(HOME);
      }
      // The press.
      wallTour.close("covered");
      trip.showOnWall(String(to.id), note.id);
      expect(wallUi.cam).not.toEqual(HOME);
      expect(trip.wallTrip.back?.cam).toEqual(HOME);
      await new Promise((r) => setTimeout(r, 0));
      expect(wall.camera(from)).toEqual(HOME);
      wallUi.hands = null;
    });

  it("the Wall says its own view: where a glide home is going, else its camera (1.5.1 audit A1)", () => {
    expect(src("/src/components/wall/WallView.svelte")).toContain("view: () => landing.target ?? cam,");
    const l = new Landing();
    expect(l.target).toBeNull();
    l.aim(HOME);
    // (Read, never taken.)
    expect([l.target, l.target, l.aimed]).toEqual([HOME, HOME, true]);
    l.take();
    expect(l.target).toBeNull();
  });

  it("a toast's button closes the tour first (its view put back), then does its act", () => {
    const toast = src("/src/components/Toast.svelte");
    expect(toast).toMatch(/store\.toast = null;\n\s+pressed\(e\.detail === 0\);\n(\s+\/\/[^\n]*\n)+\s+wallTour\.close\("covered"\);\n\s+run\(\);/);
  });
});

describe("1.5.1 audit · files, a paste and Up next while the tour shows", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  /** The tour showing on a Wall, its layer over the page until it has closed and the page is drawn
   * again (a tick): `at` is what is under it. */
  async function underTour(at: "paper" | "note") {
    const { testStore } = await import("./testStore");
    const { store } = await testStore("?boards=sample&wall=sample&walltour=new");
    const { wallTour } = await import("./wallTour.svelte");
    const { wallUi } = await import("./wallUi.svelte");
    const fd = await import("./filedrop.svelte");
    const note = store.notes.find((n) => n.space === "work" && !store.inboxIds.has(n.id) && !n.archived)!;
    const cam = wallCamera();
    const drops: { x: number; y: number; cam: Cam }[] = [];
    wallUi.on = "main:work";
    wallUi.hands = { view: cam.view, dropPictures: async (_p: string[], x: number, y: number) => void drops.push({ x, y, cam: cam.now() }) } as unknown as typeof wallUi.hands;
    wallTour.start("menu", "main:work");
    wallTour.attach(cam.camera, hands);
    cam.move(TOUR_CAM);
    let layer = true;
    wallTour.onClose(() => void Promise.resolve().then(() => (layer = false)));
    const stage = { dataset: { wall: "main:work" }, closest: (s: string) => (s === "[data-wall]" ? stage : null) };
    const card = { dataset: { dropNote: String(note.id) }, closest: (s: string) => (s === "[data-drop-note]" ? card : s === "[data-wall]" ? stage : null) };
    vi.stubGlobal("document", { ...document, elementFromPoint: () => (layer || at === "paper" ? stage : card) });
    return { store, wallTour, fd, note, drops };
  }

  it("a picture dropped closes the tour first, and lands through your own view (A2)", async () => {
    const { wallTour, fd, drops } = await underTour("paper");
    await fd.onFileDrop({ kind: "drop", paths: ["C:/pics/a.png"], x: 500, y: 400 });
    expect(wallTour.open).toBe(false);
    expect(drops).toEqual([{ x: 500, y: 400, cam: HOME }]);
  });

  it("a file dropped on a note under the tour goes in that note (A2)", async () => {
    const { store, wallTour, fd, note, drops } = await underTour("note");
    const files = vi.spyOn(store, "dropFiles").mockResolvedValue(undefined as never);
    await fd.onFileDrop({ kind: "over", paths: ["C:/docs/a.pdf"], x: 500, y: 400 });
    expect(wallTour.open).toBe(false);
    expect([fd.fileDrop.over, fd.fileDrop.note, fd.fileDrop.wall]).toEqual([true, note.id, null]);
    await fd.onFileDrop({ kind: "drop", paths: ["C:/docs/a.pdf"], x: 500, y: 400 });
    expect(files.mock.calls.map((c) => [c[0], c[1]])).toEqual([[note.id, ["C:/docs/a.pdf"]]]);
    expect(drops).toEqual([]);
  });

  it("carried over and away at once: nothing is left lit (the first \"over\" waited for the page)", async () => {
    const { fd } = await underTour("paper");
    const over = fd.onFileDrop({ kind: "over", paths: ["C:/pics/a.png"], x: 500, y: 400 });
    await fd.onFileDrop({ kind: "leave" } as Parameters<typeof fd.onFileDrop>[0]);
    await over;
    expect([fd.fileDrop.over, fd.fileDrop.note, fd.fileDrop.wall]).toEqual([false, null, null]);
  });

  it("nothing is pasted under it (Shift+Insert too), but the words typed in a field are (A4)", () => {
    const app = src("/src/App.svelte");
    const paste = app.slice(app.indexOf("async function onPaste("), app.indexOf("function onPointerOver("));
    expect(paste).toMatch(/if \(typedPaste\(\{ typing: typing\(\), text: words \}\)\) return;\n(\s+\/\/[^\n]*\n)+\s+if \(wallTour\.attached\) return void e\.preventDefault\(\);/);
    expect(paste.indexOf("wallTour.attached")).toBeLessThan(paste.indexOf("store.pastePictures"));
  });

  it("Up next's Open it closes the tour first, your view back, then shows the note (A5)", async () => {
    const { store, wallTour, note } = await underTour("paper");
    const { openUpNext } = await import("./upNext");
    const order: string[] = [];
    wallTour.onClose(() => order.push("tour closed"));
    vi.spyOn(store, "focusNote").mockImplementation(() => void order.push("shown"));
    openUpNext({ kind: "next", key: "k", note } as unknown as Parameters<typeof openUpNext>[0]);
    expect(order).toEqual(["tour closed", "shown"]);
  });

  it("the zoom's buttons read as off and dim while it shows, keeping the keyboard's place (C16)", () => {
    const z = src("/src/components/wall/WallZoom.svelte");
    expect(z).toContain("let off = $derived(wallTour.attached);");
    expect(z.match(/aria-disabled=\{off \|\| undefined\}/g)).toHaveLength(4);
    expect(z).not.toMatch(/\sdisabled=/);
    expect(z).toMatch(/button\[aria-disabled="true"\] \{\n\s+opacity: 0\.38;/);
  });
});

describe("M1 · asked while something covers the Wall, it never waits open over it", () => {
  beforeEach(() => vi.resetModules());

  it("the Wall closes it, unseen, instead of taking it; another board's Wall leaves it for its own", () => {
    const base = { open: true, attached: false, on: true, stage: true, gliding: false, board: "main:work", asked: null, covered: false };
    expect(beginStep(base)).toBe("begin");
    expect(beginStep({ ...base, covered: true })).toBe("close");
    expect(beginStep({ ...base, asked: "12" })).toBe("wait");
    expect(beginStep({ ...base, asked: "main:work" })).toBe("begin");
    for (const k of ["gliding", "attached"] as const) expect(beginStep({ ...base, [k]: true })).toBe("wait");
    for (const k of ["open", "on", "stage"] as const) expect(beginStep({ ...base, [k]: false })).toBe("wait");
  });

  it("closed before it ever showed, it doesn't count as seen, and starts at the next plain opening", async () => {
    const { wallTour, seen } = await loadTour();
    const w = aWall(wallTour);
    wallTour.start("first", "main:work");
    expect(w.tryBegin({ covered: true })).toBe("close");
    expect([wallTour.open, wallTour.attached, seen()]).toEqual([false, false, false]);
  });

  it("its own start reads what covers the Wall: Look back, a reminder's Later…, peeking, the quick tour, a view, Style", async () => {
    const { testStore } = await import("./testStore");
    const { store } = await testStore("?walltour=new");
    const start = await import("./wallTourStart");
    const { wallUi } = await import("./wallUi.svelte");
    const { look } = await import("./look.svelte");
    const { tour } = await import("./tour.svelte");
    const NEW = { how: "turn" as const, seen: false, offered: false, before: false, open: false };
    expect(start.wallTourStep(NEW, { covered: true })).toBe("wait");
    expect(start.wallTourStep({ ...NEW, before: true }, { covered: true })).toBe("wait");
    expect(start.wallTourCovered()).toBe(false);
    const sets: [string, () => void, () => void][] = [
      ["lookbackOpen", () => (store.lookbackOpen = true), () => (store.lookbackOpen = false)],
      ["laterFor", () => (store.laterFor = 1), () => (store.laterFor = null)],
      ["peek", () => (store.peek = true), () => (store.peek = false)],
      ["over", () => (store.over = true), () => (store.over = false)],
      ["under", () => (wallUi.under = true), () => (wallUi.under = false)],
      ["Style", () => (look.panelOpen = true), () => (look.panelOpen = false)],
      ["quick tour", () => (tour.open = true), () => (tour.open = false)],
    ];
    for (const [name, on, off] of sets) {
      on();
      expect(start.wallTourCovered(), name).toBe(true);
      off();
    }
  });

  it("App closes a run asked for a Wall that went before it showed (never shown on the next Wall reached another way)", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/if \(!wallTour\.open \|\| wallTour\.attached \|\| !wallTour\.board\) return;\n\s+if \(wallUi\.on !== wallTour\.board \|\| !wallUi\.shows\) untrack\(\(\) => wallTour\.close\("gone"\)\);/);
  });
});

describe("every way out: the view put back its way, and seen only as the owner's call says (L4, L5)", () => {
  beforeEach(() => vi.resetModules());

  it("the rule: never for a run that never showed; always for a close the person made; else only past the first station", async () => {
    const { seenBy } = await loadTour();
    for (const why of ["done", "turn", "covered", "gone"] as const) expect(seenBy(why, false, 3), why).toBe(false);
    for (const why of ["done", "turn"] as const) expect(seenBy(why, true, 0), why).toBe(true);
    for (const why of ["covered", "gone"] as const) {
      expect(seenBy(why, true, 0), why).toBe(false);
      expect(seenBy(why, true, 1), why).toBe(true);
    }
  });

  for (const [why, way, steps, seen] of [
    ["done", "home", 0, true],
    ["done", "home", 4, true],
    ["turn", "set", 0, true],
    ["covered", "set", 0, false],
    ["covered", "set", 1, true],
    ["gone", null, 0, false],
    ["gone", null, 2, true],
  ] as const)
    it(`closed "${why}" after ${steps} Next: the view ${way ?? "kept (a Wall going: never saved)"}, ${seen ? "seen" : "not seen: it starts at the next plain opening"}`, async () => {
      const { wallTour, seen: isSeen } = await loadTour();
      const cam = wallCamera();
      wallTour.start("first", "main:work");
      wallTour.attach(cam.camera, hands);
      cam.move(TOUR_CAM);
      for (let i = 0; i < steps; i++) wallTour.next();
      wallTour.close(why);
      const lines = cam.log.filter((l) => /^(home|set|ease)/.test(l));
      if (way === "home") expect(lines).toEqual([`home ${JSON.stringify(HOME)} 500`]);
      else if (way === "set") expect(lines).toEqual([`set ${JSON.stringify(HOME)}`]);
      else expect(lines).toEqual([]);
      expect(isSeen()).toBe(seen);
    });

  it("Back from a later station to the first, then a reminder: the furthest reached counts (seen)", async () => {
    const { wallTour, seen } = await loadTour();
    wallTour.start("first");
    wallTour.attach(wallCamera().camera, hands);
    wallTour.next();
    wallTour.back();
    wallTour.close("covered");
    expect(seen()).toBe(true);
  });

  it("one station at a time: `go` moves to a neighbour only (a move is one leg of the route, L8)", async () => {
    const { wallTour } = await loadTour();
    wallTour.start("menu");
    wallTour.go(3);
    expect(wallTour.i).toBe(0);
    wallTour.go(1);
    expect(wallTour.i).toBe(1);
    wallTour.close("gone");
  });
});

describe("M6 · Esc, then a gesture or a button during the glide home: it lands home first", () => {
  beforeEach(() => vi.resetModules());

  it("a wheel or a drag during the glide starts from your view, never a half-way one", async () => {
    const { wallTour } = await loadTour();
    const cam = wallCamera();
    wallTour.start("menu");
    wallTour.attach(cam.camera, hands);
    cam.move(TOUR_CAM);
    wallTour.close("done");
    // (Half-way home…)
    expect(cam.gliding()).toBe(true);
    expect(cam.now()).not.toEqual(HOME);
    // (…a gesture of yours lands it first, then moves on from there.)
    cam.gesture(40);
    expect(cam.now()).toEqual({ ...HOME, x: HOME.x + 40 });
  });

  it("a zoom button (another glide) starts from your view too; a glide that arrives lands nothing more", async () => {
    const { wallTour } = await loadTour();
    const cam = wallCamera();
    wallTour.start("menu");
    wallTour.attach(cam.camera, hands);
    cam.move(TOUR_CAM);
    wallTour.close("done");
    void cam.camera.ease({ x: 0, y: 0, zoom: 1 }, 180);
    // (It started from home: the landing came first.)
    expect(cam.log.slice(-1)).toEqual(["ease 180"]);
    const l = new Landing();
    const to = { x: 1, y: 2, zoom: 1 };
    l.aim(to);
    l.done(to);
    expect([l.aimed, l.take()]).toEqual([false, null]);
  });
});

describe("L6 · from All or a folder: the last board shown whose Wall already exists", () => {
  beforeEach(() => vi.resetModules());

  it("this session's latest first, in the space asked; else the one whose wall was last added to; none: null (the main board then)", async () => {
    const { testStore } = await import("./testStore");
    await testStore();
    const { tourBoard, noteBoardShown } = await import("./wallTourStart");
    const spaces: Record<string, "work" | "personal"> = { "main:work": "work", "main:personal": "personal", "12": "work", "13": "personal", "14": "work" };
    const walls = new Set(["12", "13", "main:work"]);
    const o = { spaceOf: (k: string) => spaces[k] ?? null, exists: (k: string) => walls.has(k) };
    // (Latest shown first; one with no Wall yet passed over.)
    expect(tourBoard(null, { ...o, lately: ["14", "13", "12"], items: [] })).toBe("13");
    expect(tourBoard("work", { ...o, lately: ["14", "13", "12"], items: [] })).toBe("12");
    // (Nothing shown this session: the wall last added to.)
    const items = [
      { board: "12", created_at: 100 },
      { board: "main:work", created_at: 300 },
      { board: "13", created_at: 200 },
    ];
    expect(tourBoard(null, { ...o, lately: [], items })).toBe("main:work");
    expect(tourBoard("personal", { ...o, lately: [], items })).toBe("13");
    // (A board deleted since is passed over.)
    expect(tourBoard(null, { ...o, lately: ["99"], items: [] })).toBeNull();
    expect(tourBoard("personal", { ...o, lately: ["12"], items: [{ board: "12", created_at: 1 }] })).toBeNull();
    // (App notes each board shown, the latest first, no repeats.)
    noteBoardShown("12");
    noteBoardShown("13");
    noteBoardShown("12");
    expect(tourBoard(null, { ...o, items: [] })).toBe("12");
  });
});

describe("P1, P2 · the chips sit in free room, the route keeps off what is on the wall", () => {
  const card: Rect = { x: 300, y: 0, w: 240, h: 300 };
  const pic: Rect = { x: 600, y: -50, w: 300, h: 200 };

  it("a chip goes in a free corner of its station, else the nearest free place, never over a card", () => {
    const z = 1;
    // (Its top-left corner is on words: the top-right is free.)
    const words: Rect = { x: 200, y: 100, w: 100, h: 40 };
    const at = { x: 150, y: 100 };
    const p = chipSpot([at, { x: at.x + 360 - 190, y: at.y }], 190, z, [words]);
    expect(p).toEqual({ x: at.x + 360 - 190, y: at.y });
    // (Both on cards: the nearest free place round the first.)
    const q = chipSpot([{ x: 320, y: 20 }], 190, z, [card]);
    const box = { x: q.x, y: q.y, w: 190, h: CHIP_H };
    expect(box.x + box.w <= card.x || box.x >= card.x + card.w || box.y + box.h <= card.y || box.y >= card.y + card.h).toBe(true);
    // (Kept in the room when asked.)
    const room = { x: 0, y: 0, w: 260, h: 400 };
    const r = chipSpot([{ x: 320, y: 20 }], 190, z, [card], room);
    expect(r.x >= room.x && r.x + 190 <= room.x + room.w).toBe(true);
  });

  it("a leg that would cross a card or the picture bends round them; never over a hard box when there is a way", () => {
    const a = { x: 0, y: 100 };
    const b = { x: 1000, y: 100 };
    const d = routeLeg(a, b, [card], [pic], 20);
    const pts = pathPoints(d, 40);
    expect(overLength(pts, [pic])).toBe(0);
    expect(overLength(pts, [card])).toBe(0);
    // (Nothing in the way: the plain Then curve.)
    expect(routeLeg(a, { x: 200, y: 100 }, [card], [pic])).toMatch(/^M0 100 C/);
    // (A box holding an end doesn't count: the chip's own card.)
    expect(overLength(pathPoints(routeLeg({ x: 310, y: 10 }, { x: 1000, y: 400 }, [card], []), 40), [{ x: 800, y: 380, w: 10, h: 10 }])).toBe(0);
  });

  it("a leg stays on the stage it is first seen on where it can", () => {
    const view: Rect = { x: -50, y: -140, w: 1200, h: 440 };
    const d = routeLeg({ x: 0, y: 100 }, { x: 1000, y: 100 }, [card], [pic], 20, view);
    const off = pathPoints(d, 40).filter((p) => p.x < view.x || p.x > view.x + view.w || p.y < view.y || p.y > view.y + view.h);
    expect(off).toHaveLength(0);
  });

  it("on the stage: a chip shows only fully in, CHIP_M from its edges, off the dock, the station, the wall's things and other chips; the rest are counted", () => {
    const stage = { w: 420, h: 900 };
    const dock: Rect = { x: 40, y: 800, w: 340, h: 60 };
    const chips = [
      { k: 0, box: { x: 4, y: 100, w: 150, h: CHIP_H } },
      { k: 1, box: { x: 100, y: 820, w: 150, h: CHIP_H } },
      { k: 2, box: { x: 100, y: 300, w: 150, h: CHIP_H } },
      { k: 3, box: { x: 120, y: 310, w: 150, h: CHIP_H } },
      { k: 4, box: { x: CHIP_M, y: 500, w: 150, h: CHIP_H } },
    ];
    const v = shownChips(chips, [dock], stage);
    // (0: at the edge; 1: on the dock; 2: under the later 3.)
    expect(v).toEqual({ shown: [3, 4], hidden: [0, 1, 2], ticks: [] });
    // (No room for its name: its tick alone, when that fits.)
    const t = shownChips([{ k: 0, box: { x: 300, y: 100, w: 150, h: CHIP_H }, tick: { x: 300, y: 100, w: 35, h: CHIP_H } }], [], stage);
    expect(t).toEqual({ shown: [0], hidden: [], ticks: [0] });
  });

  it("a chip the route can't reach isn't left alone on the wall: it is counted with the rest", () => {
    const stage = { w: 1400, h: 900 };
    const at = (x: number) => ({ x, y: 100, w: 150, h: CHIP_H });
    const chips = [0, 1, 2, 3].map((k) => ({ k, box: at(40 + k * 200) }));
    // (The station is at 4: 3 leads to it, 2 to 3; 0 and 1 lead on to each other.)
    expect(shownChips(chips, [], stage, 4).shown).toEqual([0, 1, 2, 3]);
    // (2 has no room: 3 still leads to the station; 0 and 1 still meet.)
    const off = [{ x: 440, y: 90, w: 150, h: 60 }];
    expect(shownChips(chips, off, stage, 4)).toEqual({ shown: [0, 1, 3], hidden: [2], ticks: [] });
    // (Only 1 has room, alone: counted too.)
    const off2 = [{ x: 0, y: 90, w: 230, h: 60 }, { x: 440, y: 90, w: 900, h: 60 }];
    expect(shownChips(chips, off2, stage, 4)).toEqual({ shown: [], hidden: [0, 1, 2, 3], ticks: [] });
  });

  it("a chip is drawn round its pin, its tick on it whatever the zoom; far away, its tick alone", () => {
    const c: Cam = { x: 10, y: 20, zoom: 0.5 };
    const pin = { x: 100, y: 60 };
    const b = chipBox(pin, 190, c, false);
    expect([b.x + PIN.x, b.y + PIN.y]).toEqual([pin.x * c.zoom + c.x, pin.y * c.zoom + c.y]);
    expect(chipBox(pin, 190, c, true).w).toBe(35);
  });

  it("the whole route far away folds the chips to their ticks, and comes nearer for it (M4)", () => {
    const pins = [0, 1, 2, 3, 4, 5].map((k) => ({ x: k * 900, y: (k % 2) * 700 }));
    const room = { x: 24, y: 24, w: 372, h: 520 };
    const c = routeCamera(pins, [], room, { w: 230, h: CHIP_H });
    expect(c.zoom).toBeLessThan(COMPACT_Z);
    const full = (() => {
      const w = room.w - 230;
      return Math.min(1, w / 4500, (room.h - CHIP_H) / 700);
    })();
    expect(c.zoom).toBeGreaterThan(full);
  });

  it("a station keeps off a heading over its picture: past it, before sitting on it (L12)", () => {
    const pic2: Rect = { x: 0, y: 200, w: 300, h: 200 };
    const heading: Rect = { x: 0, y: 120, w: 460, h: 40 };
    // (Left and right taken, below taken: above, past the heading.)
    const left: Rect = { x: -700, y: 0, w: 690, h: 800 };
    const right: Rect = { x: 310, y: 0, w: 900, h: 800 };
    const below: Rect = { x: -10, y: 410, w: 400, h: 600 };
    const r = placeStation(pic2, 340, 150, { x: 600, y: 400, zoom: 1 }, { x: 24, y: 24, w: 1392, h: 800 }, [heading, left, right, below]);
    const st = { ...r.at, w: 340, h: 150 };
    expect(st.y + st.h <= heading.y || st.y >= heading.y + heading.h || st.x >= heading.x + heading.w || st.x + st.w <= heading.x).toBe(true);
    expect(r.side).toBe("above");
  });

  it("what they keep off: notes, pictures, words and zones' names, the samples but their thread's run; never a zone's inside", () => {
    const t: WallThings = { notes: [{ id: "1", box: card, own: true }], pictures: [{ id: "p", box: pic }], threads: [], loose: [{ x: 0, y: 0, w: 900, h: 900 }], words: [{ x: 5, y: 5, w: 50, h: 20 }], labels: [{ x: 0, y: 0, w: 120, h: 40 }] };
    const out = inTheWay(t, [{ id: "tour:then", kind: "then", box: { x: 1, y: 1, w: 1, h: 1 }, step: 5 }]);
    expect(out).toEqual([card, pic, { x: 5, y: 5, w: 50, h: 20 }, { x: 0, y: 0, w: 120, h: 40 }]);
  });
});

describe("the rest of the round, where it is", () => {
  const app = src("/src/App.svelte");
  const tourSrc = src("/src/components/wall/WallTour.svelte");
  const station = src("/src/components/wall/WallTourStation.svelte");
  const view = src("/src/components/wall/WallView.svelte");

  it("M2, M3: the quick tour, the panel hiding, a reminder's or a notification's ask put the Wall's tour away at once (covered)", () => {
    expect(app).toMatch(/function hide\(\) \{\n\s+if \(!shown\) return;\n\s+tour\.close\(\);\n\s+wallTour\.close\("covered"\);/);
    for (const ev of ['"open-tidy": () => {', '"focus-item": (id) => {', '"later-item": (id) => {', 'onEvent("focus-note", (id) => {', 'onEvent("peek-shown", () => {'])
      expect(app.slice(app.indexOf(ev), app.indexOf(ev) + 160), ev).toMatch(/tour\.close\(\);\n\s+wallTour\.close\("covered"\);/);
    expect(app).toContain('"open-lookback": (day) => (tour.close(), wallTour.close("covered"),');
    expect(app).toContain('window.addEventListener("dobo-tidy", () => (tour.close(), wallTour.close("covered"),');
  });

  it("M5: Skip shows between the first and the last station only (Back reads Skip on the first; Done alone ends the last)", () => {
    expect(station).toContain("{#if !first && !last}");
  });

  it("M7: the picture step gives back the keyboard's place on the Wall with the selection", () => {
    expect(view).toContain("const was = { things: selected, thread: threadSel, kb, turn };");
    expect(view).toMatch(/void tick\(\)\.then\(\(\) => \{\n\s+const k = was\.kb;[\s\S]{0,200}turn = was\.turn;/);
  });

  it("L1: Tab between two stations stops there; a field outside the stage pressed puts the tour away (not the keyboard merely given back to one)", () => {
    expect(tourSrc).toMatch(/function trap\(e: KeyboardEvent\) \{\n\s+e\.stopPropagation\(\);/);
    expect(tourSrc).toMatch(/document\.addEventListener\("pointerdown", field, true\)/);
    expect(tourSrc).not.toContain('"focusin"');
    expect(tourSrc).toContain('if (el.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=\'false\'])")) wallTour.close("covered");');
  });

  it("Move around: a drag with the right button, in its words and by the ghost hand (a small mouse, its right button lit as the hand holds)", () => {
    const fr = src("/src/lib/i18n/fr-walltour.ts");
    expect(fr).toContain('drag: "glisser",');
    expect(fr).not.toContain("{pan}");
    expect(tourSrc).toContain('<WallTourGhost kind="hand" down={hand.down} word={t("drag")} />');
    const ghost = src("/src/components/wall/WallTourGhost.svelte");
    // (With less motion it is drawn still: lit from the start.)
    expect(tourSrc).toContain("hand = { ...p0, down: reduced() };");
    expect(ghost).toMatch(/<span class="with" class:down>\n\s+<svg class="mouse"/);
    expect(ghost).toMatch(/\.down \.mouse \.right \{\n\s+opacity: 1;/);
  });

  it("L8: no unused pieces: no `docked` prop, the demo's animations stopped, the quick tour's old Wall-step words gone", () => {
    expect(tourSrc).not.toMatch(/\bdocked\b: boolean/);
    expect(view).not.toContain('docked={store.win.mode === "docked"} />');
    expect(tourSrc).toMatch(/for \(const a of d\.anims\) \{[\s\S]{0,140}a\.cancel\(\);/);
    expect(src("/src/lib/i18n/fr-wall.ts")).not.toContain("Click this switch or press {keys}.\"");
  });

  it("L11: after Done the keyboard goes back where it was, else nowhere (no ring round the whole Wall)", () => {
    expect(tourSrc).not.toContain("[data-wall-keys][tabindex=\"0\"]");
    expect(tourSrc).toMatch(/before\.focus\(\{ preventScroll: true \}\);\n\s+else a\?\.blur\?\.\(\);/);
  });

  it("L10: each station's height and chip's width are measured as it starts (off the page, in one go)", () => {
    expect(tourSrc).toMatch(/heights = boxes\.map\(\(b\) => b\.offsetHeight \|\| 0\);\n\s+chipWs = chips\.map\(\(c\) => c\.offsetWidth \|\| 0\);/);
    expect(tourSrc).toContain("const sh = heights[k] || stationH(");
  });
});
