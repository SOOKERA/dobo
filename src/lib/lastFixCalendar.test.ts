// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The last fix round's Calendar & shell fixes: a lifted card keeps its place in the Tab order (M1),
// the Month shows the day picked's week whole by keyboard and by the bar (M2, M3), Later… closes
// every way the Calendar closes (L1), the board back on the same
// note after a note size changed in the Calendar (L4).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { liftCard, tabNeighbour, tabOn } from "./whenLift";
import { noteShift, topNote } from "./boardNote";

let s: Awaited<ReturnType<typeof testStore>>;
let lines: typeof import("./calendarLines.svelte");
let ui: typeof import("./calendarUi.svelte");
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
  ui = await import("./calendarUi.svelte");
  lines = await import("./calendarLines.svelte");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---- M1 ----

/** A control on a page of positions: `pos` its place in the document's order. */
interface Fake {
  pos: number;
  name: string;
  tabIndex: number;
  focus: ReturnType<typeof vi.fn>;
  closest: () => null;
  checkVisibility: () => boolean;
  compareDocumentPosition: (o: { pos: number }) => number;
}
const doc = { activeElement: null as unknown };
function ctl(pos: number, name: string): Fake {
  const f: Fake = {
    pos,
    name,
    tabIndex: 0,
    focus: vi.fn(() => (doc.activeElement = f)),
    closest: () => null,
    checkVisibility: () => true,
    compareDocumentPosition: (o) => (o.pos > pos ? 4 : 2),
  };
  return f;
}
/** The board: the task's ⋯ (1), the start mark (2), the end mark (5), the next line's button (6);
 * the card lifted out (its controls at the page's end: 10, 11). */
function page() {
  const menu = ctl(1, "menu");
  const from = ctl(2, "mark");
  const to = ctl(5, "mark");
  const next = ctl(6, "next");
  const day = ctl(10, "day");
  const set = ctl(11, "set");
  const inside = [day, set];
  const card = { pos: 10, querySelectorAll: () => inside, contains: (n: unknown) => inside.includes(n as Fake) };
  const all = [menu, next, day, set];
  doc.activeElement = null;
  vi.stubGlobal("HTMLInputElement", class {});
  vi.stubGlobal("document", Object.assign(doc, { body: { querySelectorAll: () => all } }));
  return { menu, from, to, next, day, set, card, all };
}
const tab = (shiftKey = false) => ({ key: "Tab", shiftKey, ctrlKey: false, altKey: false, metaKey: false, defaultPrevented: false, preventDefault: vi.fn() });

describe("a lifted card keeps its place in the Tab order (M1)", () => {
  it("Tab past its end goes to the next control after its line, never to the page's end", () => {
    const p = page();
    doc.activeElement = p.set;
    const e = tab();
    tabOn(e as unknown as KeyboardEvent, p.card as unknown as HTMLElement, p.from as unknown as Element, p.to as unknown as Element);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(p.next.focus).toHaveBeenCalled();
  });
  it("Shift+Tab past its start (or from the card itself) goes to its line's ⋯", () => {
    const p = page();
    doc.activeElement = p.day;
    const e = tab(true);
    tabOn(e as unknown as KeyboardEvent, p.card as unknown as HTMLElement, p.from as unknown as Element, p.to as unknown as Element);
    expect(p.menu.focus).toHaveBeenCalled();
    doc.activeElement = p.card;
    tabOn(tab(true) as unknown as KeyboardEvent, p.card as unknown as HTMLElement, p.from as unknown as Element, p.to as unknown as Element);
    expect(p.menu.focus).toHaveBeenCalledTimes(2);
  });
  it("inside the card, Tab is the browser's own", () => {
    const p = page();
    doc.activeElement = p.day;
    const e = tab();
    tabOn(e as unknown as KeyboardEvent, p.card as unknown as HTMLElement, p.from as unknown as Element, p.to as unknown as Element);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(p.next.focus).not.toHaveBeenCalled();
  });
  it("nothing after its place (the Calendar's card, at the page's end): round to the page's first", () => {
    const p = page();
    const list = [p.menu, p.day, p.set] as unknown as HTMLElement[];
    expect(tabNeighbour(list, p.card as unknown as Element, p.to as unknown as Element, false)).toBe(p.menu);
    expect(tabNeighbour(list, p.card as unknown as Element, p.from as unknown as Element, true)).toBe(p.menu);
    // (Nothing before it either: round to the page's last.)
    expect(tabNeighbour([p.next, p.day] as unknown as HTMLElement[], p.card as unknown as Element, p.from as unknown as Element, true)).toBe(p.next);
    expect(tabNeighbour([p.day, p.set] as unknown as HTMLElement[], p.card as unknown as Element, p.to as unknown as Element, false)).toBeNull();
  });
  it("lifting it listens on its layer, its marks noted before the move", () => {
    const from = {};
    const to = {};
    const listen = vi.fn();
    const layer = { className: "", style: { cssText: "" }, append: () => {}, addEventListener: listen };
    const card = { closest: () => ({ append: () => {} }), contains: () => false, style: { pointerEvents: "" }, previousElementSibling: from, nextElementSibling: to };
    vi.stubGlobal("document", { activeElement: null, createElement: () => layer });
    liftCard(card as unknown as HTMLElement, {} as HTMLElement, 1);
    expect(listen).toHaveBeenCalledWith("keydown", expect.any(Function));
  });
});

// ---- M2, M3 ----

describe("the Month shows the day picked's week whole (M2, M3)", () => {
  /** A board and a Month whose week (`weekTop`…`weekTop + weekH` on the page) is below the fold
   * of a view 0…600; `drawing` while its grid is still drawn. */
  function month(o: { weekTop: number; weekH: number; drawing: boolean }) {
    const frames: (() => void)[] = [];
    const ends: (() => void)[] = [];
    const sc = {
      scrollTop: 0,
      clientHeight: 600,
      scrollHeight: 4000,
      getBoundingClientRect: () => ({ top: 0, bottom: 600 }),
      scrollTo: vi.fn(({ top }: { top: number }) => (sc.scrollTop = top)),
      addEventListener: (_k: string, f: () => void) => ends.push(f),
      removeEventListener: () => {},
    };
    const live = { matches: () => true, closest: () => null };
    const day = { ...live, tagName: "DIV", querySelector: () => null, getBoundingClientRect: () => ({ top: o.weekTop - sc.scrollTop, bottom: o.weekTop + o.weekH - sc.scrollTop }) };
    const state = o;
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    vi.stubGlobal("getComputedStyle", () => ({ scrollPaddingTop: "0", scrollMarginTop: "0" }));
    vi.stubGlobal("document", {
      activeElement: null,
      querySelector: (q: string) => (q.includes(".scroll") ? sc : null),
      querySelectorAll: (q: string) => (q.includes("[data-drawing]") ? (state.drawing ? [live] : []) : q.includes("[data-day=") ? [day] : []),
    });
    const run = async (n = 1) => {
      for (let i = 0; i < n; i++) {
        await Promise.resolve();
        await new Promise((r) => setTimeout(r));
        frames.splice(0).forEach((f) => f());
      }
    };
    return { sc, run, ends, state };
  }
  function openMonth() {
    s.store.calendar = { ...s.store.calendar, open: true, layout: "month" };
    ui.calendarUi.shown = true;
  }

  it("waits for the grid to be drawn, then scrolls once just enough for the week whole (the bar's path)", async () => {
    openMonth();
    const m = month({ weekTop: 700, weekH: 140, drawing: true });
    lines.showPickedWeek();
    await m.run(3);
    expect(m.sc.scrollTo).not.toHaveBeenCalled();
    // (Drawn: the week grew meanwhile, measured now.)
    m.state.weekH = 190;
    m.state.drawing = false;
    await m.run(2);
    expect(m.sc.scrollTo).toHaveBeenCalledTimes(1);
    expect(m.sc.scrollTop).toBe(700 + 190 + 8 - 600);
  });
  it("still cut once the scroll ends (it grew again), the rest of the way; not if moved by hand", async () => {
    openMonth();
    const m = month({ weekTop: 700, weekH: 140, drawing: false });
    lines.showPickedWeek();
    await m.run(2);
    expect(m.sc.scrollTop).toBe(248);
    m.state.weekH = 180;
    m.ends.splice(0).forEach((f) => f());
    expect(m.sc.scrollTo).toHaveBeenCalledTimes(2);
    expect(m.sc.scrollTop).toBe(288);

    const h = month({ weekTop: 700, weekH: 140, drawing: false });
    lines.showPickedWeek();
    await h.run(2);
    h.sc.scrollTop = 100;
    h.state.weekH = 180;
    h.ends.splice(0).forEach((f) => f());
    expect(h.sc.scrollTo).toHaveBeenCalledTimes(1);
  });
  it("by keyboard: the day takes the keyboard without a scroll of its own while the week's is to come (M2)", async () => {
    openMonth();
    const m = month({ weekTop: 700, weekH: 140, drawing: true });
    expect(lines.weekOwnsScroll()).toBe(true);
    lines.showPickedWeek();
    await m.run(1);
    // (Its scroll under way, the board already moved: still its own.)
    m.sc.scrollTop = 120;
    expect(lines.weekOwnsScroll()).toBe(true);
    m.state.drawing = false;
    await m.run(2);
    m.ends.splice(0).forEach((f) => f());
    // (Done: a key pressed later brings its day into view as before.)
    expect(lines.weekOwnsScroll()).toBe(false);
  });
  it("MonthView lands the keyboard quietly as it comes, and says while its grid is being drawn", () => {
    const src = (import.meta as unknown as { glob: (p: string, o: object) => Record<string, string> }).glob("../components/calendar/MonthView.svelte", { query: "?raw", import: "default", eager: true });
    const v = Object.values(src)[0];
    expect(v).toMatch(/focusDay\(store\.calendarDay, weekOwnsScroll\(\)\);/);
    expect(v).toMatch(/data-drawing=\{wide && kept && drawn < all \? "" : null\}/);
  });
});

// ---- L1 ----

describe("Later… closes every way the Calendar closes (L1)", () => {
  it("a board picked, “Show on its board”, a note's path: all close it through the store", () => {
    const { store } = s;
    store.openCalendar();
    store.laterFor = 42;
    store.closeCalendar();
    expect(store.laterFor).toBeNull();
    expect(store.calendar.open).toBe(false);
  });
  it("the Calendar already closed: Later… over the board stays open", () => {
    const { store } = s;
    store.laterFor = 42;
    store.closeCalendar();
    expect(store.laterFor).toBe(42);
    store.laterFor = null;
  });
});

// ---- L2 ----
// (The cover's `inert` timing went with `inert` itself: the board is shielded at once, smooth
// round S1; its rules are in shield.test.ts and smoothShell.test.ts.)

// ---- L4 ----

describe("the board back on the same note after its size changed in the Calendar (L4)", () => {
  it("the note at the top: the one across the view's top (the leftmost); else the highest under it", () => {
    const notes = [
      { id: "a", top: -300, bottom: -10, left: 0 },
      { id: "b", top: -40, bottom: 200, left: 300 },
      { id: "c", top: -60, bottom: 120, left: 10 },
      { id: "d", top: 80, bottom: 300, left: 0 },
    ];
    expect(topNote(notes, 0)?.id).toBe("c");
    // (A gap between notes at the view's top: the highest under it, then the leftmost.)
    expect(topNote([notes[0], { id: "e", top: 40, bottom: 90, left: 300 }, { id: "f", top: 40, bottom: 99, left: 20 }], 0)?.id).toBe("f");
    expect(topNote([], 0)).toBeNull();
  });
  it("the scroll goes on so the same part of that note is at the top; nothing when the size is the same", () => {
    // (100 px of it above the view's top, 700 px down the board, 400 tall; 15 % larger now.)
    const seen = { id: "c", at: 700, h: 400, off: 100, zoom: 1, band: 0, pad: 0 };
    expect(noteShift(seen, 1.15, { at: 805, h: 460 })).toBeCloseTo(105 + 15);
    // (Starting 200 px under the view's top: what is between grows with it.)
    expect(noteShift({ ...seen, off: -200 }, 1.15, { at: 805, h: 460 })).toBeCloseTo(105 - 30);
    expect(noteShift(seen, 1, { at: 805, h: 460 })).toBe(0);
    expect(noteShift(seen, 1.15, null)).toBe(0);
    expect(noteShift(null, 1.15, { at: 805, h: 460 })).toBe(0);
  });
});
