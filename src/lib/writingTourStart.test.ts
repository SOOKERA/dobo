// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tour of writing, its ways in: when it starts by itself (`writingTourStep`,
// `maybeStartWritingTour`) and every wait, never twice, its replay from the "?" menu and Settings
// (`askWritingTour`, an ask taken by its page), what counts as seen; and the page left exactly as
// it was after a whole tour and after Skip (its words, its revision, nothing for Undo, no setting
// but its own).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageFrom } from "./page.svelte";
import type { WritingTourWaits } from "./writingTourStart";

const raw = import.meta.glob<string>(
  ["/src/components/SizeControl.svelte", "/src/components/page/PageView.svelte", "/src/components/page/PageTour.svelte", "/src/components/page/PageTourSample.svelte", "/src/components/page/PageTourStation.svelte"],
  { query: "?raw", import: "default", eager: true },
);
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

let writingTourStep: typeof import("./writingTourStart").writingTourStep;
let shouldStartWritingTour: typeof import("./writingTourStart").shouldStartWritingTour;
let plainOpening: typeof import("./writingTourStart").plainOpening;
beforeAll(async () => {
  const { testStore } = await import("./testStore");
  await testStore();
  ({ writingTourStep, shouldStartWritingTour, plainOpening } = await import("./writingTourStart"));
});

const NEW = { from: "menu" as PageFrom, reading: false as const, seen: false, offered: false, open: false };
const WAITS: (keyof WritingTourWaits)[] = ["tours", "over", "ringing", "hidden", "short"];

describe("when the tour of writing starts by itself", () => {
  it("starts at someone's first page, nothing in the way", () => {
    expect(writingTourStep(NEW, {})).toBe("start");
    for (const from of ["menu", "mark", "key", "add", "wall"] as PageFrom[]) expect(writingTourStep({ ...NEW, from }, {}), from).toBe("start");
  });

  it("never once seen, nor once offered", () => {
    expect(writingTourStep({ ...NEW, seen: true }, {})).toBe("never");
    expect(writingTourStep({ ...NEW, offered: true }, {})).toBe("never");
    expect(shouldStartWritingTour({ writing_tour_seen: 1 }, "first")).toBe(false);
    expect(shouldStartWritingTour({ writing_tour_offered: 1 }, "first")).toBe(false);
    expect(shouldStartWritingTour({}, "first")).toBe(true);
    // (Asked for, always.)
    expect(shouldStartWritingTour({ writing_tour_seen: 1 }, "menu")).toBe(true);
    expect(shouldStartWritingTour({ writing_tour_seen: 1 }, "settings")).toBe(true);
  });

  it("waits while each of these is so", () => {
    for (const w of WAITS) expect(writingTourStep(NEW, { [w]: true }), w).toBe("wait");
  });

  it("waits on a page only to read (the Archive, the Trash, a newer Dobo's), open already, or opened by Search or for the tour", () => {
    for (const reading of ["archive", "trash", "newer"] as const) expect(writingTourStep({ ...NEW, reading }, {}), reading).toBe("wait");
    expect(writingTourStep({ ...NEW, open: true }, {})).toBe("wait");
    for (const from of ["search", "tour"] as PageFrom[]) {
      expect(plainOpening(from)).toBe(false);
      expect(writingTourStep({ ...NEW, from }, {}), from).toBe("wait");
    }
  });
});

describe("its run, over the store", () => {
  let target: EventTarget;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  async function load(search = "?pages=sample") {
    const { testStore } = await import("./testStore");
    const { store, api } = await testStore(search);
    target = new EventTarget();
    vi.stubGlobal("window", Object.assign(target, { matchMedia: () => ({ matches: false, addEventListener() {} }) }));
    const start = await import("./writingTourStart");
    const { writingTour } = await import("./writingTour.svelte");
    const { page } = await import("./page.svelte");
    // (The sample's reminder answered: one ringing holds the tour up.)
    store.items = store.items.map((i) => (i.ring_state ? { ...i, ring_state: "" as const } : i));
    delete store.settings.writing_tour_seen;
    delete store.settings.writing_tour_offered;
    return { store, api, start, writingTour, page };
  }
  const press = (type: string, more: Record<string, unknown> = {}) => target.dispatchEvent(Object.assign(new Event(type), more));
  const ctx = (note: number, over: Partial<{ current: () => boolean; short: () => boolean; from: PageFrom }> = {}) => ({ note, from: "mark" as PageFrom, reading: false as const, current: () => true, short: () => false, ...over });
  const named = (store: { notes: { id: number; title: string }[] }, title: string) => store.notes.find((n) => n.title === title)!.id;

  it("starts after 400 ms of quiet on the page that slid in, and only then", async () => {
    const { store, start, writingTour } = await load();
    const n = named(store, "Welcome screen");
    start.maybeStartWritingTour(ctx(n));
    vi.advanceTimersByTime(399);
    expect(writingTour.open).toBe(false);
    vi.advanceTimersByTime(1);
    expect(writingTour.open).toBe(true);
    expect(writingTour.note).toBe(n);
    expect(writingTour.how).toBe("first");
    expect(writingTour.i).toBe(0);
    writingTour.close("covered");
  });

  it("a hand at work meanwhile, the page gone, a reminder ringing or a view over the page: a later page", async () => {
    const { store, start, writingTour } = await load();
    const n = named(store, "Welcome screen");
    start.maybeStartWritingTour(ctx(n));
    press("keydown", { key: "a" });
    vi.advanceTimersByTime(1000);
    expect(writingTour.open).toBe(false);
    start.maybeStartWritingTour(ctx(n, { current: () => false }));
    vi.advanceTimersByTime(1000);
    expect(writingTour.open).toBe(false);
    store.over = true;
    start.maybeStartWritingTour(ctx(n));
    vi.advanceTimersByTime(1000);
    expect(writingTour.open).toBe(false);
    store.over = false;
    start.maybeStartWritingTour(ctx(n, { short: () => true }));
    vi.advanceTimersByTime(1000);
    expect(writingTour.open).toBe(false);
    start.maybeStartWritingTour(ctx(n, { from: "search" }));
    vi.advanceTimersByTime(1000);
    expect(writingTour.open).toBe(false);
    // (The page going calls its quiet off.)
    start.maybeStartWritingTour(ctx(n));
    start.cancelWritingTourStart();
    vi.advanceTimersByTime(1000);
    expect(writingTour.open).toBe(false);
  });

  it("counts as seen once it has shown and was closed by the person, or went past its first station; then never by itself again", async () => {
    const { store, start, writingTour } = await load();
    const n = named(store, "Welcome screen");
    const run = () => {
      start.maybeStartWritingTour(ctx(n));
      vi.advanceTimersByTime(400);
    };
    // (Closed before its page drew it: not seen.)
    run();
    writingTour.close("done");
    expect(store.settings.writing_tour_seen).toBeFalsy();
    // (Covered on its first station: not seen, it comes again.)
    run();
    writingTour.showing();
    writingTour.close("covered");
    expect(store.settings.writing_tour_seen).toBeFalsy();
    // (Covered past the first: seen.)
    run();
    writingTour.showing();
    writingTour.next();
    writingTour.close("covered");
    await vi.waitFor(() => expect(store.settings.writing_tour_seen).toBeTruthy());
    run();
    expect(writingTour.open).toBe(false);
  });

  it("Skip on the first station (its Back) and Esc close it, seen", async () => {
    const { store, start, writingTour } = await load();
    const n = named(store, "Welcome screen");
    start.maybeStartWritingTour(ctx(n));
    vi.advanceTimersByTime(400);
    writingTour.showing();
    writingTour.back();
    expect(writingTour.open).toBe(false);
    await vi.waitFor(() => expect(store.settings.writing_tour_seen).toBeTruthy());
  });

  it("goes a station at a time, both ways; Done on the last closes it", async () => {
    const { store, writingTour } = await load();
    writingTour.start("menu", named(store, "Welcome screen"));
    writingTour.showing();
    writingTour.go(3);
    expect(writingTour.i).toBe(0);
    for (let k = 1; k < 5; k++) {
      writingTour.next();
      expect(writingTour.i).toBe(k);
      expect(writingTour.dir).toBe(1);
    }
    expect(writingTour.station).toBe("back");
    writingTour.back();
    expect(writingTour.i).toBe(3);
    expect(writingTour.dir).toBe(-1);
    writingTour.next();
    writingTour.next();
    expect(writingTour.open).toBe(false);
  });

  it("asked with a page showing: the ask waits for that page, taken once, fresh", async () => {
    const { store, start, writingTour, page } = await load();
    const n = named(store, "Welcome screen");
    await page.openPage(n, "menu");
    expect(page.open).toBe(true);
    start.askWritingTour("menu");
    expect(writingTour.asked).toMatchObject({ how: "menu", note: n });
    expect(writingTour.take(n + 1)).toBe(false);
    expect(writingTour.take(n)).toBe(true);
    expect(writingTour.open).toBe(true);
    expect(writingTour.how).toBe("menu");
    writingTour.close("done");
    // (Not taken within 4 s: dropped.)
    start.askWritingTour("menu");
    vi.advanceTimersByTime(4001);
    expect(writingTour.take(n)).toBe(false);
    expect(writingTour.open).toBe(false);
    await page.leave();
  });

  it("asked from Settings with no page showing: the last page opened comes, for the tour; never the Inbox, a note archived or in the Trash", async () => {
    const { store, start, writingTour, page } = await load();
    const n = named(store, "Welcome screen");
    await page.openPage(n, "menu");
    await page.back();
    start.askWritingTour("settings");
    await vi.waitFor(() => expect(page.open).toBe(true));
    expect(page.noteId).toBe(n);
    expect(page.from).toBe("tour");
    expect(writingTour.take(n)).toBe(true);
    writingTour.close("done");
    await page.leave();
    // (Its note archived: another, one that can be written in.)
    store.notes = store.notes.map((x) => (x.id === n ? { ...x, archived: true } : x));
    const t = start.tourNote();
    expect(t).not.toBe(n);
    expect(t).not.toBeNull();
    const note = store.notes.find((x) => x.id === t)!;
    expect(note.archived).toBeFalsy();
    expect(store.inTrash(t!)).toBe(false);
    expect(store.inboxIds.has(t!)).toBe(false);
  });

  it("leaves the page exactly as it was: its words and revision, nothing for Undo, no setting but its own (a whole tour, and Skip)", async () => {
    const { store, api, start, writingTour, page } = await load();
    const n = named(store, "Welcome screen");
    const before = { pages: JSON.stringify(store.pages), doc: JSON.stringify(await store.readPage(n)), undo: store.history.canUndo, settings: { ...store.settings } };
    const save = vi.spyOn(store, "savePage");
    const step = vi.spyOn(store, "writingStep");
    const set = vi.spyOn(store, "setSetting");
    const door = vi.spyOn(api, "pageSave");
    await page.openPage(n, "mark");
    // A whole tour.
    start.maybeStartWritingTour(ctx(n));
    vi.advanceTimersByTime(400);
    writingTour.showing();
    for (let k = 0; k < 5; k++) writingTour.next();
    expect(writingTour.open).toBe(false);
    // Asked again, and skipped at once.
    start.askWritingTour("menu");
    writingTour.take(n);
    writingTour.showing();
    writingTour.back();
    await page.leave();
    await vi.waitFor(() => expect(store.settings.writing_tour_seen).toBeTruthy());
    expect(save).not.toHaveBeenCalled();
    expect(door).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    expect(set.mock.calls.map((c) => c[0])).toEqual(["writing_tour_seen"]);
    expect(JSON.stringify(store.pages)).toBe(before.pages);
    expect(JSON.stringify(await store.readPage(n))).toBe(before.doc);
    expect(store.history.canUndo).toBe(before.undo);
    const { writing_tour_seen: _, ...rest } = store.settings;
    expect(rest).toEqual(before.settings);
  });
});

describe("its pieces on the screen", () => {
  it("the page view mounts it at its tour point, with the page's note, glide and reading", () => {
    expect(src("/src/components/page/PageView.svelte")).toContain('<div class="page-tour-point" data-page-tour><PageTour {note} {settled} {reading} /></div>');
  });

  it("never writes: no save, no step for Undo, no editor, its samples drawn inert", () => {
    for (const f of ["/src/components/page/PageTour.svelte", "/src/components/page/PageTourSample.svelte", "/src/components/page/PageTourStation.svelte"]) {
      const s = src(f);
      for (const w of ["savePage", "writingStep", "putWriting", "hostWriting", "openEditor", "loadEditor", "history.record", "setSetting", "execCommand"]) expect(s, `${f}: ${w}`).not.toContain(w);
    }
    expect(src("/src/components/page/PageTourSample.svelte")).toMatch(/class="sample"[^>]*\binert\b/);
  });

  it("the \"?\" menu has \"Tour of writing\" first on a page that can be written in; a page over a Wall shows the note sizes, not the Wall's zoom", () => {
    const s = src("/src/components/SizeControl.svelte");
    expect(s).toContain("let onWall = $derived(wallUi.shows && !page.open);");
    expect(s).toContain("let onPage = $derived(page.open && !page.reading);");
    expect(s).toContain('label: t("Tour of writing"), hint: t("1 min"), primary: true, run: () => askWritingTour("menu")');
    expect(s).toContain('let parts = $derived(onWall ? (wallUi.narrow ? "none" : "zoom") : "sizes");');
    expect(s).not.toMatch(/\{#if wallUi\.shows\}/);
  });
});
