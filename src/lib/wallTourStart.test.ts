// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its ways in (T2): when it starts by itself (`wallTourStep`, `maybeStart`)
// and every wait, the 1.5.0 users' toast (`usedWallBefore`, `wall_tour_since`), never twice, the
// place-change openings (wallTrip's `lastForced`), the "?" menu on a Wall, the Settings rows and
// their search words, and the quick tour's half-line.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { WallReach, WallTourWaits } from "./wallTourStart";
import { matchSettings, type Group } from "./settingsFind";
import { i18n, t, type Key } from "./i18n.svelte";

const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/SizeControl.svelte", "/src/components/settings/CalWallPage.svelte", "/src/components/settings/HelpPage.svelte", "/src/components/Tour.svelte", "/src/lib/wallTrip.svelte.ts"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

const WALL_TOUR_SINCE = "wall_tour_since";
// (The rules alone, loaded over the store's stand-ins: wallTourStart.ts reads the store.)
let plainReach: typeof import("./wallTourStart").plainReach;
let usedWallBefore: typeof import("./wallTourStart").usedWallBefore;
let wallTourStep: typeof import("./wallTourStart").wallTourStep;
beforeAll(async () => {
  const { testStore } = await import("./testStore");
  await testStore();
  ({ plainReach, usedWallBefore, wallTourStep } = await import("./wallTourStart"));
  expect((await import("./wallTourStart")).WALL_TOUR_SINCE).toBe(WALL_TOUR_SINCE);
});

const NEW = { how: "turn" as WallReach, seen: false, offered: false, before: false, open: false };
const WAITS: (keyof WallTourWaits)[] = ["setup", "quickTour", "whatsNew", "over", "busy", "hidden", "ringing", "showing"];
/** Those App says; the rest are read here as things are. */
const APP_WAITS = WAITS.filter((w) => w !== "ringing" && w !== "showing");

afterEach(() => {
  i18n.choice = "en";
});

describe("when the Wall's tour starts by itself", () => {
  it("starts at someone new's first plain opening, nothing in the way", () => {
    expect(wallTourStep(NEW, {})).toBe("start");
    expect(wallTourStep({ ...NEW, how: "opened" }, {})).toBe("start");
  });

  it("only a plain turn or a board opening on its Wall counts: a thread's →, a Show, Back to the wall wait", () => {
    expect((["turn", "opened"] as WallReach[]).every(plainReach)).toBe(true);
    for (const how of ["thread", "show", "back"] as WallReach[]) {
      expect(plainReach(how)).toBe(false);
      expect(wallTourStep({ ...NEW, how }, {})).toBe("wait");
      expect(wallTourStep({ ...NEW, how, before: true }, {})).toBe("wait");
    }
  });

  it("waits while each of these is so, for someone new and for a 1.5.0 Wall user alike", () => {
    for (const w of WAITS) {
      expect(wallTourStep(NEW, { [w]: true }), w).toBe("wait");
      expect(wallTourStep({ ...NEW, before: true }, { [w]: true }), w).toBe("wait");
    }
  });

  it("another ask showing holds up only the toast: the tour itself starts", () => {
    expect(wallTourStep(NEW, { asking: true })).toBe("start");
    expect(wallTourStep({ ...NEW, before: true }, { asking: true })).toBe("wait");
  });

  it("too short a stage holds up only the tour by itself (1.5.1): the toast offers it all the same", () => {
    expect(wallTourStep(NEW, { short: true })).toBe("wait");
    expect(wallTourStep({ ...NEW, before: true }, { short: true })).toBe("toast");
  });

  it("seen ends everything; offered once, never offered again nor started by itself", () => {
    for (const p of [{ seen: true }, { offered: true }, { seen: true, offered: true }]) {
      expect(wallTourStep({ ...NEW, ...p }, {})).toBe("never");
      expect(wallTourStep({ ...NEW, ...p, before: true }, {})).toBe("never");
    }
  });

  it("a 1.5.0 Wall user gets the toast, never the tour started by itself", () => {
    expect(wallTourStep({ ...NEW, before: true }, {})).toBe("toast");
    expect(wallTourStep({ ...NEW, how: "opened", before: true }, {})).toBe("toast");
  });

  it("already open (asked from the menu meanwhile): nothing more", () => {
    expect(wallTourStep({ ...NEW, open: true }, {})).toBe("wait");
  });
});

describe("who used the Wall before the tour came", () => {
  const since = { [WALL_TOUR_SINCE]: 1_000 };
  it("someone with a wall item made before the first start with the tour", () => {
    expect(usedWallBefore(since, [{ created_at: 999 }])).toBe(true);
    expect(usedWallBefore(since, [{ created_at: 5_000 }, { created_at: 10 }])).toBe(true);
  });
  it("never someone whose wall items were all made since (a first opening the tour waited at)", () => {
    expect(usedWallBefore(since, [{ created_at: 1_000 }, { created_at: 7_000 }])).toBe(false);
    expect(usedWallBefore(since, [])).toBe(false);
  });
  it("unnoted (its write failed): any wall item counts, the safe side", () => {
    expect(usedWallBefore({}, [{ created_at: 7_000 }])).toBe(true);
    expect(usedWallBefore({ [WALL_TOUR_SINCE]: "x" }, [{ created_at: 7_000 }])).toBe(true);
    expect(usedWallBefore({}, [])).toBe(false);
  });
});

describe("maybeStart, over the store", () => {
  let target: EventTarget;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  async function load(search = "?walltour=new") {
    const { testStore } = await import("./testStore");
    const { store } = await testStore(search);
    // (A window the quiet can listen on.)
    target = new EventTarget();
    vi.stubGlobal("window", Object.assign(target, { matchMedia: () => ({ matches: false, addEventListener() {} }) }));
    const start = await import("./wallTourStart");
    const { wallTour } = await import("./wallTour.svelte");
    const { wallUi } = await import("./wallUi.svelte");
    const { wall } = await import("./wall.svelte");
    const settings = await import("./wallTourSettings");
    // (The sample's reminder answered: one ringing holds the tour up, below.)
    if (!search.includes("ring")) store.items = store.items.map((i) => (i.ring_state ? { ...i, ring_state: "" as const } : i));
    return { store, start, wallTour, wallUi, wall, settings };
  }
  const ctx = (over: Partial<{ how: WallReach; current: () => boolean }> = {}) => ({ board: "main:work", how: "turn" as WallReach, first: true, narrow: false, docked: false, cam: { x: 0, y: 0, zoom: 1 }, current: () => true, ...over });
  const press = (type: string, more: Record<string, unknown> = {}) => target.dispatchEvent(Object.assign(new Event(type), more));
  const fakeCamera = () => {
    let cam = { x: 0, y: 0, zoom: 1 };
    return { get: () => cam, size: () => ({ w: 1200, h: 700 }), bottom: () => 60, ease: (to: typeof cam) => ((cam = to), Promise.resolve()), home: (to: typeof cam) => ((cam = to), Promise.resolve()), land: () => {}, set: (to: typeof cam) => void (cam = to), flush: () => {} };
  };

  it("notes the first start with the tour once, and not once the tour is seen or offered", async () => {
    const { store, start } = await load();
    delete store.settings[WALL_TOUR_SINCE];
    start.noteWallTourSince(500);
    expect(store.settings[WALL_TOUR_SINCE]).toBe(500);
    start.noteWallTourSince(900);
    expect(store.settings[WALL_TOUR_SINCE]).toBe(500);
    delete store.settings[WALL_TOUR_SINCE];
    store.settings.wall_tour_seen = 1;
    start.noteWallTourSince(900);
    expect(store.settings[WALL_TOUR_SINCE]).toBeUndefined();
  });

  it("someone new: the tour starts after 400 ms of quiet, by itself ('first')", async () => {
    const { store, start, wallTour, wall } = await load();
    expect(wall.items).toHaveLength(0);
    start.noteWallTourSince(Date.now());
    start.maybeStart(ctx());
    vi.advanceTimersByTime(399);
    expect(wallTour.open).toBe(false);
    vi.advanceTimersByTime(1);
    expect(wallTour.open).toBe(true);
    expect(wallTour.how).toBe("first");
    expect(store.toast).toBeNull();
    // (Started for the Wall it was opened on.)
    expect(wallTour.board).toBe("main:work");
    // (Shown, then closed by the person: seen, never by itself again.)
    wallTour.attach(fakeCamera(), { things: () => ({ notes: [], pictures: [], threads: [], loose: [] }), select: () => () => {} });
    wallTour.close();
    start.maybeStart(ctx());
    vi.advanceTimersByTime(1000);
    expect(wallTour.open).toBe(false);
  });

  it("a hand at work in the quiet (a press, a held drag, the wheel, a key) waits for the next opening; holding keys and a bare move don't", async () => {
    const { start, wallTour } = await load();
    start.noteWallTourSince(Date.now());
    for (const [type, more] of [["pointerdown", {}], ["pointermove", { buttons: 1 }], ["wheel", {}], ["keydown", { key: "a" }]] as const) {
      start.maybeStart(ctx());
      vi.advanceTimersByTime(100);
      press(type, more);
      vi.advanceTimersByTime(1000);
      expect(wallTour.open, type).toBe(false);
    }
    start.maybeStart(ctx());
    press("keydown", { key: "Control" });
    press("keydown", { key: "w", repeat: true });
    press("pointermove", { buttons: 0 });
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(true);
  });

  it("checks the opening is still this one, its glide over, and the waits again, before starting", async () => {
    const { start, wallTour, wallUi } = await load();
    start.noteWallTourSince(Date.now());
    let live = true;
    start.maybeStart(ctx({ current: () => live }));
    live = false;
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(false);
    wallUi.gliding = true;
    start.maybeStart(ctx());
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(false);
    wallUi.gliding = false;
    let hidden = false;
    start.wallTourWaits(() => ({ hidden }));
    start.maybeStart(ctx());
    hidden = true;
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(false);
    hidden = false;
    start.maybeStart(ctx());
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(true);
  });

  it("each wait App reports holds it; a newer opening replaces one still in its quiet", async () => {
    const { start, wallTour } = await load();
    start.noteWallTourSince(Date.now());
    for (const w of APP_WAITS) {
      const off = start.wallTourWaits(() => ({ [w]: true }));
      start.maybeStart(ctx());
      vi.advanceTimersByTime(1000);
      expect(wallTour.open, w).toBe(false);
      off();
    }
    let n = 0;
    start.maybeStart(ctx({ current: () => (n++, true) }));
    vi.advanceTimersByTime(200);
    start.maybeStart(ctx({ how: "show" }));
    vi.advanceTimersByTime(1000);
    expect(n).toBe(0);
    expect(wallTour.open).toBe(false);
  });

  it("a reminder ringing in the Now card holds up the tour, and the toast with it; answered, the next plain opening has it (1.5.1)", async () => {
    const { store, start, wallTour } = await load("?walltour=new&ring");
    expect(store.ringing.length).toBeGreaterThan(0);
    start.noteWallTourSince(Date.now());
    start.maybeStart(ctx());
    vi.advanceTimersByTime(1000);
    expect(wallTour.open).toBe(false);
    store.items = store.items.map((i) => (i.ring_state ? { ...i, ring_state: "" as const } : i));
    // (Nothing comes by itself once it is answered: the next plain opening.)
    vi.advanceTimersByTime(5000);
    expect(wallTour.open).toBe(false);
    start.maybeStart(ctx());
    // (One that rings during the quiet, too.)
    const quiet = store.items;
    store.items = quiet.map((i, k) => (k === 0 ? { ...i, done_at: null, ring_state: "ringing" as const } : i));
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(false);
    store.items = quiet;
    start.maybeStart(ctx());
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(true);
  });

  it("the toast waits for a reminder ringing too, and isn't spent (1.5.1)", async () => {
    const { store, start, settings, wall } = await load("?walltour=new&boards=sample&wall=sample&ring");
    store.settings[WALL_TOUR_SINCE] = Math.max(...wall.items.map((r) => r.created_at)) + 1;
    expect(store.ringing.length).toBeGreaterThan(0);
    start.maybeStart(ctx());
    vi.advanceTimersByTime(1000);
    expect([store.toast, settings.wallTourOffered()]).toEqual([null, false]);
    store.items = store.items.map((i) => (i.ring_state ? { ...i, ring_state: "" as const } : i));
    start.maybeStart(ctx());
    vi.advanceTimersByTime(400);
    expect(settings.wallTourOffered()).toBe(true);
  });

  it("a note just shown (a notification, Up next, the Calendar, a toast's Show) is never covered by it (1.5.1 audit B1)", async () => {
    const { store, start, wallTour } = await load();
    start.noteWallTourSince(Date.now());
    const n = store.notes.find((x) => !x.archived && !store.inboxIds.has(x.id))!;
    expect(start.showingNote()).toBe(false);
    store.focusNote(n.id);
    expect(start.showingNote()).toBe(true);
    start.maybeStart(ctx({ how: "opened" }));
    vi.advanceTimersByTime(3000);
    expect(wallTour.open).toBe(false);
    // (From the Calendar: the note glows later, once the board is back.)
    store.glow = null;
    store.openCalendar();
    store.focusNote(n.id);
    expect([store.glow, store.glowLater?.note]).toEqual([null, n.id]);
    expect(start.showingNote()).toBe(true);
    store.glowLater = null;
    // (A glow that stays (a note just put on this Wall) isn't one, nor one long over.)
    store.glow = { id: n.id, at: Date.now(), stay: true };
    expect(start.showingNote()).toBe(false);
    store.glow = { id: n.id, at: Date.now() - 1000 };
    expect(start.showingNote()).toBe(false);
    start.maybeStart(ctx({ how: "opened" }));
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(true);
  });

  it("too short a stage waits for a taller one (1.5.1)", async () => {
    const { start, wallTour, wallUi } = await load();
    start.noteWallTourSince(Date.now());
    let height = start.MIN_STAGE - 1;
    wallUi.hands = { stage: () => ({ left: 0, top: 0, width: 420, height }) } as unknown as typeof wallUi.hands;
    start.maybeStart(ctx());
    vi.advanceTimersByTime(1000);
    expect(wallTour.open).toBe(false);
    height = start.MIN_STAGE;
    start.maybeStart(ctx());
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(true);
  });

  it("a 1.5.0 Wall user: once, the toast instead (Take the tour · Not now), noted as it shows; never again", async () => {
    const { store, start, wallTour, settings } = await load("?walltour=new&boards=sample&wall=sample");
    expect(store.settings.wall_tour_offered).toBeUndefined();
    const { wall } = await import("./wall.svelte");
    expect(wall.items.length).toBeGreaterThan(0);
    store.settings[WALL_TOUR_SINCE] = Math.max(...wall.items.map((r) => r.created_at)) + 1;
    const c = ctx();
    expect(start.shouldToast(c, store.settings)).toBe(true);
    start.maybeStart(c);
    vi.advanceTimersByTime(400);
    expect(wallTour.open).toBe(false);
    expect(settings.wallTourOffered()).toBe(true);
    const toast = store.toast!;
    expect(toast).toBeTruthy();
    const say = (w: unknown) => (typeof w === "function" ? w() : w);
    expect(say(toast.text)).toBe("New: a one-minute tour of the wall.");
    expect(say(toast.action?.label)).toBe("Take the tour");
    expect(say(toast.more?.label)).toBe("Not now");
    // (Its Take the tour asks the app, as the menu and Settings do.)
    let asked: unknown = null;
    target.addEventListener("dobo-wall-tour", (e) => (asked = (e as CustomEvent).detail));
    vi.stubGlobal("CustomEvent", class extends Event {
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        super(type);
        this.detail = init?.detail;
      }
    });
    toast.action?.run();
    expect(asked).toBe("toast");
    // (Never twice.)
    store.toast = null;
    expect(start.shouldToast(c, store.settings)).toBe(false);
    start.maybeStart(c);
    vi.advanceTimersByTime(1000);
    expect(store.toast).toBeNull();
    expect(wallTour.open).toBe(false);
  });

  it("the toast waits for another ask showing, and for the next plain opening", async () => {
    const { store, start, settings } = await load("?walltour=new&boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    store.settings[WALL_TOUR_SINCE] = Math.max(...wall.items.map((r) => r.created_at)) + 1;
    const off = start.wallTourWaits(() => ({ asking: true }));
    start.maybeStart(ctx());
    vi.advanceTimersByTime(1000);
    expect(settings.wallTourOffered()).toBe(false);
    off();
    start.maybeStart(ctx({ how: "back" }));
    vi.advanceTimersByTime(1000);
    expect(settings.wallTourOffered()).toBe(false);
    start.maybeStart(ctx({ how: "opened" }));
    vi.advanceTimersByTime(400);
    expect(settings.wallTourOffered()).toBe(true);
  });

  it("seen (?walltour=seen) or offered (?walltour=offered): nothing, ever", async () => {
    for (const flag of ["seen", "offered"]) {
      vi.resetModules();
      const { store, start, wallTour } = await load(`?walltour=${flag}`);
      start.maybeStart(ctx());
      vi.advanceTimersByTime(1000);
      expect(wallTour.open, flag).toBe(false);
      expect(store.toast, flag).toBeNull();
    }
  });
});

describe("the place-change openings", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("wallTrip says which opening was made to open on its Wall, and why; one on its own side, none", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const { testStore } = await import("./testStore");
    await testStore("?boards=sample");
    const { wallTrip } = await import("./wallTrip.svelte");
    wallTrip.openOnWall("main:work", "back");
    expect(wallTrip.opensOn("main:work")).toBe("wall");
    expect(wallTrip.lastForced).toEqual({ board: "main:work", why: "back" });
    wallTrip.opensOn("main:personal");
    expect(wallTrip.lastForced).toBeNull();
    wallTrip.openOnWall("main:work");
    wallTrip.opensOn("main:work");
    expect(wallTrip.lastForced?.why).toBe("show");
    wallTrip.openOnWall("main:work", "back");
    vi.advanceTimersByTime(1);
    // (Left unused, it lapses: the next opening is its own.)
    wallTrip.opensOn("main:work");
    expect(wallTrip.lastForced).toBeNull();
  });

  it("Back to the wall says so; a Show and Search's say show", () => {
    const trip = src("/src/lib/wallTrip.svelte.ts");
    expect(trip).toContain('wallTrip.openOnWall(b.wall, "back");');
    expect(trip.match(/wallTrip\.openOnWall\(board\);/g)).toHaveLength(2);
  });

  it("App calls maybeStart for a board opening on its Wall side: 'opened', or why it was made to", () => {
    const app = src("/src/App.svelte");
    const fx = app.slice(app.indexOf("const change = placeChange("), app.indexOf("if (!fromWall) return;"));
    // (Or a note being shown made it: a Show too. 1.5.1 audit B1.)
    expect(fx).toContain('const forced = wallTrip.lastForced?.board === key ? wallTrip.lastForced.why : showingNote() ? "show" : null;');
    expect(fx).toContain('wallOpened(key, forced ?? "opened");');
    const opened = app.slice(app.indexOf("function wallOpened("), app.indexOf("// A view over the board closes what floats"));
    // (Once it has shown a moment; Dobo starting hidden, once the panel shows.)
    expect(opened).toContain("if (shown) setTimeout(() => wallOpenedShown()");
    expect(opened).toMatch(/maybeStart\(\{ board: o\.key, how: o\.how, first: false,/);
    expect(opened).toContain("const live = () => wallUi.on === o.key && wallTurn === o.turn && wallUi.shows;");
    expect(app).toMatch(/tourNews\(\);\n\s+wallOpenedShown\(\);/);
  });

  it("App says what the page is doing, and notes the first start with the tour, as Dobo starts", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/noteWallTourSince\(\);\n\s+wallTourWaits\(wallTourWaitsNow\);\n\s+started = true;/);
    const w = app.slice(app.indexOf("function wallTourWaitsNow()"), app.indexOf("const wallTourAsked"));
    for (const k of ["setup: onboarding || termsOpen", "quickTour: tour.open", "whatsNew: !!whatsNew || whatsNewDue()", "store.calendar.open", "wallUi.under", "boardCovered()", "look.panelOpen", "searchOpen", "tidyOpen", "store.archiveOpen", "itemDrag.item", "midTyping()", "hidden: !shown || document.hidden || store.peek", "asking: !!store.toast"]) expect(w, k).toContain(k);
    expect(app).toContain('return planAfterStart(store.settings.whats_new_seen, running, bundled(i18n.lang)).kind === "show";');
  });
});

describe("the ways to take it again", () => {
  it("App takes the ask: closes what is open, turns the board over (unsaved), on All or a folder the last board shown whose Wall exists (else the space's main board) first, then starts", () => {
    const app = src("/src/App.svelte");
    expect(app).toContain('window.addEventListener("dobo-wall-tour", (e) => takeWallTour(wallTourAsked((e as CustomEvent).detail)));');
    const go = app.slice(app.indexOf("async function wallTourGo("), app.indexOf("async function wallReady("));
    expect(go).toContain("const found = tourBoard(within);");
    expect(go).toContain("key = found ?? mainKey(space);");
    expect(go).toContain("store.openAt(null);");
    expect(go).toContain("store.openAt(Number(key));");
    expect(go).toContain("if (!(await placeReady(key, stale))) return;");
    // (Never a never-opened Wall at once: it starts from its columns, by the glide.)
    expect(go).not.toContain("openOnWall");
    // (A turn still under way first, else `toWall` refuses and the ask is lost. 1.5.1 audit B5.)
    expect(go).toMatch(/if \(!\(await turnOver\(stale\)\) \|\| wallBoard !== key\) return;\n\s+if \(wallUi\.on !== key\) await toWall\(false\);/);
    expect(go).toMatch(/async function turnOver\(stale: \(\) => boolean\): Promise<boolean> \{\n\s+for \(const t0 = performance\.now\(\); wallUi\.gliding; \)/);
    expect(go).toContain("if (await wallReady(key, stale)) wallTour.start(how, key);");
    // (Not while something covers the Wall: it would wait, open, over a Wall it freezes. M1.)
    expect(app.slice(app.indexOf("async function wallReady("), app.indexOf("let wallOpenedAt"))).toContain("&& !wallTourCovered()");
    // (The quick tour and the Wall's never show together: the Wall's put back at once. M2.)
    expect(app.slice(app.indexOf("function startTour()"), app.indexOf("function wallTourWaitsNow()"))).toMatch(/if \(onboarding \|\| tour\.open\) return;\n(\s+\/\/[^\n]*\n)+\s+wallTour\.close\("covered"\);/);
    expect(app.slice(app.indexOf("function takeWallTour("), app.indexOf("async function wallTourGo("))).toContain("tour.close();");
  });

  it("Dobo opened again while the Wall's tour shows leaves the keyboard in it (1.5.1 audit B4)", () => {
    const app = src("/src/App.svelte");
    const appear = app.slice(app.indexOf("function appear()"), app.indexOf("function hide()"));
    expect(appear).toContain("!tour.open && !wallTour.open) setTimeout(() => !tour.open && !wallTour.open && !ahead.on && captureInput?.focus()");
  });

  it("a restored backup without the first start noted: noted again at once (1.5.1 audit B6)", () => {
    expect(src("/src/App.svelte")).toContain("if (started && store.settings[WALL_TOUR_SINCE] == null) untrack(() => noteWallTourSince());");
  });

  it("on a Wall the '?' button is named for both tours; on the columns, as before (1.5.1)", () => {
    const sc = src("/src/components/SizeControl.svelte");
    // (A Wall showing, not under a page; a page that can be written in has its own tour: B6.)
    expect(sc).toContain("let onWall = $derived(wallUi.shows && !page.open);");
    // (And on a board whose page shows at its edge: P1.)
    expect(sc).toContain('let helpName = $derived(onWall || onPage || besideHere ? t("Help and tours") : t("Help and the quick tour"));');
    expect(sc).toContain("aria-label={helpName}");
    expect(sc).toContain("data-tip={helpName}");
    expect(sc).toContain("label={helpName}");
    i18n.choice = "fr";
    expect(t("Help and tours")).toBe("Aide et visites");
  });

  it("the '?' menu on a Wall: the Wall's tour first and primary, the quick tour below; on the columns, as before", () => {
    const sc = src("/src/components/SizeControl.svelte");
    const items = sc.slice(sc.indexOf("let items = $derived<MenuItem[]>(["), sc.indexOf("]);", sc.indexOf("let items = $derived<MenuItem[]>([")));
    // (The place's own tour first: the Wall's, or on a page the tour of writing, B6.)
    const own = sc.slice(sc.indexOf("let own = $derived<MenuItem | null>("), sc.indexOf("let also = $derived<MenuItem[]>("));
    expect(own).toMatch(/onWall\s*\? \{ icon: "tour", label: t\("Tour of the wall"\), hint: t\("1 min"\), primary: true, run: \(\) => askWallTour\("menu"\) \}/);
    const wallAt = items.indexOf("...(own ? [own] : [])");
    // (On a Wall it reads "Quick tour", so the two read apart: owner's call, fix round L3.)
    const quickAt = items.indexOf('label: own ? t("Quick tour") : t("Take the tour"), hint: t("1 min"), primary: !own, run: askTour');
    expect(wallAt).toBeGreaterThan(0);
    expect(quickAt).toBeGreaterThan(wallAt);
    expect(items.indexOf('t("Keyboard shortcuts")')).toBeGreaterThan(quickAt);
  });

  it("Settings: a row under The Wall, and one under Help beside the quick tour, each starting it from Settings", () => {
    // (Once pages exist, eight: P1.)
    const row = '<span>{t("Tour of the wall")} <small>{t(store.begun ? "Eight short steps on the wall itself: moving, tools, pictures, the pencil, threads, pages." : "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.")}</small></span>';
    const page = src("/src/components/settings/CalWallPage.svelte");
    const wallSec = page.slice(page.indexOf('<Part key="wall"'));
    expect(wallSec).toContain(row);
    expect(wallSec).toContain('<button class="small strong" onclick={() => askWallTour("settings")}>{t("Take the tour")}</button>');
    // (Help's tours, as a list: the wall's after the quick tour, before the All keys and gestures row.)
    const help = src("/src/components/settings/HelpPage.svelte");
    const quick = help.indexOf('{ title: "Quick tour"');
    const wall = help.indexOf('{ title: "Tour of the wall"');
    expect(quick).toBeGreaterThan(-1);
    expect(wall).toBeGreaterThan(quick);
    expect(help.slice(wall)).toMatch(/^\{ title: "Tour of the wall", text: store\.begun \? "Eight short steps on the wall itself: moving, tools, pictures, the pencil, threads, pages\." : "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads\.", run: \(\) => askWallTour\("settings"\) \}/);
    expect(help).toMatch(/\{#each TOURS as tour \(tour\.title\)\}\s*<div class="line tour-row">\s*<span>\{t\(tour\.title\)\} <small>\{t\(tour\.text\)\}<\/small><\/span>/);
    expect(help.indexOf("{#each TOURS as tour")).toBeLessThan(help.indexOf('<GoRow label={t("All keys and gestures")}'));
  });

  it("their words, in both languages", () => {
    i18n.choice = "fr";
    expect(t("Tour of the wall")).toBe("Visite du mur");
    expect(t("Take the tour")).toBe("Faire la visite");
    expect(t("Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.")).toBe("Sept étapes sur le mur lui-même : se déplacer, les outils, les images, le crayon, les fils.");
    expect(t("New: a one-minute tour of the wall.")).toBe("Nouveau : une visite du mur en une minute.");
  });

  it("Settings' search finds it by its other words, in English and in French", () => {
    const G: Group[] = [
      { section: "The Wall", text: "Turn a board over Ctrl+Shift+W" },
      { section: "The Wall", text: "Tour of the wall Seven short steps on the wall itself Take the tour" },
      { section: "Help", text: "Quick tour Ten short steps Take the tour" },
      { section: "Backups", text: "Back up every day" },
    ];
    const F: Group[] = [
      { section: "Le mur", key: "The Wall", text: "Retourner un tableau" },
      { section: "Aide", key: "Help", text: "Visite rapide Faire la visite" },
      { section: "Sauvegardes", key: "Backups", text: "Sauvegarder chaque jour" },
    ];
    const found = (q: string, g: Group[]) => [...new Set(g.filter((_, i) => matchSettings(q, g).show[i]).map((x) => x.key ?? x.section))];
    for (const q of ["tutorial", "walkthrough", "wall tour", "tour"]) expect(found(q, G), q).toEqual(["The Wall", "Help"]);
    // (A question answers with Help, never with the whole of The Wall. 1.5.1 audit B7.)
    expect(found("how to change the clock", G)).toEqual(["Help"]);
    for (const q of ["visite", "didacticiel", "tutoriel", "visite du mur", "prise en main", "découvrir"]) expect(found(q, F), q).toEqual(["The Wall", "Help"]);
  });

  it("the quick tour's Wall step has its half-line, on a board and in All or a folder", () => {
    const tr = src("/src/components/Tour.svelte");
    expect(tr).toContain('wall: { title: "Lay it all out on a wall", text: "Every board has a second side: its wall, where notes, pictures and words go freely. Click this switch or press {keys}. It has its own short tour." },');
    expect(tr).toContain('const WALL_ELSEWHERE: Key = "Every board has a second side: its wall, where notes, pictures and words go freely. Open a board, Work or Personal, then click its Columns · Wall switch, or press {keys}. It has its own short tour.";');
    i18n.choice = "fr";
    expect(t("Every board has a second side: its wall, where notes, pictures and words go freely. Click this switch or press {keys}. It has its own short tour." as Key, { keys: "Ctrl+Maj+W" })).toMatch(/faites Ctrl\+Maj\+W\. Il a sa propre petite visite\.$/);
  });
});
