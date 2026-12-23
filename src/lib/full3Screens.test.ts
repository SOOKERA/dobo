// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The last look at the screens before 1.7.0: a Wall's view goes back once the page it made room for goes; one
// way back, whole, and forward again; a menu's second press reaches nothing.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { page } from "./page.svelte";
import { isSecond, startSecondPress } from "./secondPress";
import type { Stop } from "./trail.svelte";

const VIEW = Object.values(import.meta.glob<string>("/src/components/wall/WallView.svelte", { query: "?raw", import: "default", eager: true }))[0];
const CARD = Object.values(import.meta.glob<string>("/src/components/NoteCard.svelte", { query: "?raw", import: "default", eager: true }))[0];
const APP = Object.values(import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true }))[0];

let s: Awaited<ReturnType<typeof testStore>>["store"];
let way: typeof import("./trail.svelte");
let things: typeof import("./things.svelte");
beforeAll(async () => {
  ({ store: s } = await testStore("?vault=sample"));
  way = await import("./trail.svelte");
  things = await import("./things.svelte");
  page.configure({ refuse: (n) => s.inboxIds.has(n), ownNote: (p) => s.thingOfPlace(p)?.note_id ?? null });
});
const board = (name: string) => s.places.find((p) => p.name === name)!.id;
const note = (title: string) => s.notes.find((n) => n.title === title)!.id;
/** Where one is: the board (or folder), the page over it. As App does, the trail is told of each change. */
const at = async () => {
  await new Promise((r) => setTimeout(r));
  way.trail.arrived();
  return [s.openPlace?.name ?? null, page.open && page.place == null ? (s.noteById(page.noteId!)?.title ?? null) : null];
};
/** Alt+Left, Alt+Right (App.svelte `step`). */
const back = async () => {
  if (page.open && page.place == null) way.trail.back() || way.trail.step(() => (void page.back(), true));
  else way.trail.back() || way.trail.step(() => s.placeBack());
  return at();
};
const forward = async () => (way.trail.forward(), at());
beforeEach(async () => {
  await page.leave();
  page.dropped = null;
  await s.setView("work");
  await s.goToPlace(board("Website"));
  way.trail.clear();
  way.trail.arrived();
  way.trail.hands = {
    here: () => ({ scroll: 120, beside: false }),
    show: async (stop: Stop) => {
      void page.leave();
      s.openAt(stop.place);
      if (stop.page != null) await page.openPage(stop.page, "link");
    },
  };
});

describe("one way back, whole", () => {
  it("a note opened on a board come to by its card: Back closes it, then goes to the board the card is on (S2)", async () => {
    things.openCard(s.noteOfBoard(board("Photos"))!.id, "mark");
    expect(await at()).toEqual(["Photos", null]);
    things.openCard(note("Retouching"), "mark");
    expect(await at()).toEqual(["Photos", "Retouching"]);
    expect(way.trail.name).toBeNull();
    expect(await back()).toEqual(["Photos", null]);
    expect(way.trail.name).toBe("Website");
    expect(await back()).toEqual(["Website", null]);
  });

  it("forward again through all that Back left, and back once more (S3)", async () => {
    things.openCard(s.noteOfBoard(board("Photos"))!.id, "mark");
    await at();
    things.openCard(note("Retouching"), "mark");
    await at();
    await way.openThing({ note: note("Dune") }, "link");
    expect(await at()).toEqual(["Photos", "Dune"]);
    const stops = [["Photos", "Retouching"], ["Photos", null], ["Website", null], ["Studio", null]];
    for (const p of stops) expect(await back()).toEqual(p);
    for (const p of [["Website", null], ["Photos", null], ["Photos", "Retouching"], ["Photos", "Dune"]]) expect(await forward()).toEqual(p);
    expect(way.trail.forward()).toBe(false);
    for (const p of stops) expect(await back()).toEqual(p);
  });

  it("gone elsewhere, nothing is ahead; nor over the Calendar", async () => {
    things.openCard(s.noteOfBoard(board("Photos"))!.id, "mark");
    await at();
    await back();
    s.openCalendar();
    expect(way.trail.forward()).toBe(false);
    s.closeCalendar();
    await s.goToPlace(board("Newsletter"));
    await at();
    await s.goToPlace(board("Website"));
    await at();
    expect(way.trail.forward()).toBe(false);
  });

  it("the Calendar and Recent closed by Back come again; the Month left for a day, back in it, is no step", async () => {
    const { recent } = await import("./recent.svelte");
    way.trail.hands!.show = async (stop: Stop) => void (stop.calendar && s.openCalendar());
    s.openCalendar();
    expect(way.trail.top(() => true)).toBe(true);
    expect(way.trail.forward()).toBe(false);
    way.trail.top(() => (s.closeCalendar(), true));
    expect(way.trail.forward()).toBe(true);
    await at();
    expect(s.calendar.open).toBe(true);
    way.trail.top(() => (s.closeCalendar(), true));
    recent.open = true;
    expect(way.trail.forward()).toBe(false);
    way.trail.top(() => ((recent.open = false), true));
    expect(way.trail.forward()).toBe(true);
    await at();
    expect(recent.open).toBe(true);
    recent.open = false;
  });

  it("Alt+Left keeps each of its steps for Alt+Right: a page, a side turned, up a level", () => {
    expect(APP).toContain("(!pageCovered() && trail.forward())");
    expect(APP).toContain("trail.back() || trail.step(() => (void page.back(), true))");
    // (A card's page out beside the board goes before the board itself does.)
    expect(APP).toContain("trail.top(layerBack) || asideStep() || sideBack()");
    expect(APP).toContain("trail.step(() => (void page.closeAside(), true))");
    expect(APP).toContain('trail.step(wallBack, "columns")');
    expect(APP).toContain("trail.step(() => store.placeBack())");
  });
});

describe("the Wall's view that made room (S1)", () => {
  it("goes back as the page is put away, unless it was moved; what is written ends where it would have", () => {
    const go = VIEW.slice(VIEW.indexOf("let gave:"), VIEW.indexOf("function asideForPage("));
    // (A card's page beside the Wall, or the board's own.)
    expect(go).toContain("if (page.beside || besideUi.outNow(besideUi.here)) return;");
    expect(go).toMatch(/if \(!g \|\| !sameCamera\(cam, g\.to\)\) return;[^]*easeTo\(g\.was, 320, false\)/);
    expect(VIEW).toContain("gave = { was: before?.was ?? cam, to };");
  });
});

describe("a menu pressed twice (S4)", () => {
  const el = (o: { role?: string; gone?: boolean; holds?: unknown[]; menu?: unknown } = {}) => ({
    isConnected: true,
    getAttribute: () => o.role ?? null,
    contains: (x: unknown) => !!o.holds?.includes(x),
    closest: (q: string) => (q.includes("data-leaving") ? (o.gone ? {} : null) : q.includes("role=menu]") ? (o.menu ?? null) : null),
  });
  const press = (target: unknown, o = {}) => ({ target, clientX: 100, clientY: 100, timeStamp: 1100, button: 0, ...o }) as never;
  it("the second press, soon and near, is no choice of what came there", () => {
    const [line, row] = [el(), el()];
    const first = { menu: el({ role: "menu", gone: true, holds: [line] }), line, x: 100, y: 100, at: 1000 } as never;
    expect(isSecond(first, press(row))).toBe(true);
    expect(isSecond(first, press(row, { timeStamp: 1600 }))).toBe(false);
    expect(isSecond(first, press(row, { clientX: 130 }))).toBe(false);
    expect(isSecond(null, press(row))).toBe(false);
  });
  it("a line still there takes each press; one that gave its place to a question takes no second", () => {
    const [line, other] = [el(), el()];
    const menu = el({ role: "menu", holds: [line, other] });
    expect(isSecond({ menu, line, x: 100, y: 100, at: 1000 } as never, press(line))).toBe(false);
    expect(isSecond({ menu, line: { ...line, isConnected: false }, x: 100, y: 100, at: 1000 } as never, press(other))).toBe(true);
  });
  it("a note's menu on a Wall leaves as it is closed, never kept there to take the second press", () => {
    expect(CARD.slice(CARD.indexOf("{#snippet wallMenu()}"), CARD.indexOf("{/snippet}", CARD.indexOf("{#snippet wallMenu()}")))).toMatch(/\{#if menuOpen\}\s+<NoteMenu/);
  });
  it("heard first, on the window: the press and its click reach nothing; the keyboard's do", () => {
    const on: Record<string, (e: unknown) => void> = {};
    startSecondPress({ addEventListener: (k: string, f: (e: unknown) => void) => (on[k] = f) } as never);
    let stopped: string[] = [];
    const e = (kind: string, target: unknown, o = {}) => on[kind]({ detail: 1, ...(press(target, o) as object), preventDefault() {}, stopImmediatePropagation: () => stopped.push(kind) });
    const menu = el({ role: "menu", gone: true });
    const line = { ...el({ menu }), closest: (q: string) => (q.startsWith("button") ? line : q.includes("role=menu]") ? menu : null) };
    e("pointerdown", line, { timeStamp: 900 });
    e("click", line, { timeStamp: 1000 });
    expect(stopped).toEqual([]);
    for (const k of ["pointerdown", "mousedown", "click", "dblclick"]) e(k, el());
    expect(stopped).toEqual(["pointerdown", "mousedown", "click", "dblclick"]);
    stopped = [];
    e("click", el(), { detail: 0 });
    e("pointerdown", el(), { timeStamp: 1200 });
    e("click", el(), { timeStamp: 1250 });
    expect(stopped).toEqual([]);
  });
});
