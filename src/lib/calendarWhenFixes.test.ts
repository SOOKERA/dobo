// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The app-wide fix round's Calendar & When fixes (fixer E): the keyboard kept by a card lifted over
// the panel (time M1) and given back to a line not drawn yet (time M3), the When calendar lifted
// too (M5), the Later… list (M8, L1, L2), the Month showing today's week (L7), the hidden Calendar's
// size kept aside (speed M6) and its slices drawn by time (speed M11).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { laterChoices } from "./plan";
import { weekScroll } from "./calendarKeys";
import { liftCard, liftGains, liftSpot } from "./whenLift";
import { runSlices, AWAY_BUDGET, AWAY_SPARE } from "./awayWork";
import { fr } from "./i18n/fr";

let s: Awaited<ReturnType<typeof testStore>>;
let ui: typeof import("./calendarUi.svelte");
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
  ui = await import("./calendarUi.svelte");
});
afterEach(() => {
  vi.useRealTimers();
});

/** Just enough of a page for `focusCalm`: the keyboard on `active`; frames and timers run by hand. */
function page() {
  const body = { tagName: "BODY", isConnected: true, closest: () => null };
  const doc = { activeElement: body as unknown, body, documentElement: {}, querySelector: () => null, querySelectorAll: () => [] };
  vi.stubGlobal("document", doc);
  const frames: (() => void)[] = [];
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  let clock = 0;
  vi.stubGlobal("performance", { now: () => clock });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  /** One frame and the task after it, `ms` later. */
  const frame = (ms = 16) => {
    clock += ms;
    const run = frames.splice(0);
    for (const f of run) f();
    vi.advanceTimersByTime(1);
  };
  /** A box that takes the keyboard once it is drawn (`w` > 0), and `takes` lets it. */
  const box = (o: { w: number; takes?: boolean }) => {
    const el = {
      isConnected: true,
      closest: () => null,
      getBoundingClientRect: () => ({ width: o.w, height: o.w ? 20 : 0 }),
      focus: vi.fn(() => {
        if (o.takes !== false) doc.activeElement = el;
      }),
    };
    return el as unknown as HTMLElement & { focus: ReturnType<typeof vi.fn> };
  };
  return { doc, frame, box, set: (o: { w: number; takes?: boolean }, w: number) => (o.w = w) };
}

describe("the keyboard back on a line not drawn yet (time M3)", () => {
  it("waits for it to be drawn, frame after frame, then takes it", () => {
    const { frame, box } = page();
    const o = { w: 0 };
    const el = box(o);
    const then = vi.fn();
    ui.focusCalm(() => el, then);
    frame();
    frame();
    expect(el.focus).not.toHaveBeenCalled();
    o.w = 300;
    frame();
    expect(el.focus).toHaveBeenCalledTimes(1);
    expect(then).toHaveBeenCalledWith(el);
  });
  it("drawn but not taking the keyboard: tried once more a frame later, then left", () => {
    const { frame, box } = page();
    const el = box({ w: 300, takes: false });
    ui.focusCalm(() => el);
    frame();
    frame();
    frame();
    frame();
    expect(el.focus).toHaveBeenCalledTimes(2);
  });
  it("never longer than its wait", () => {
    const { frame, box } = page();
    const el = box({ w: 0 });
    ui.focusCalm(() => el);
    for (let i = 0; i < 200; i++) frame(16);
    expect(el.focus).not.toHaveBeenCalled();
  });
  it("something else took the keyboard meanwhile: it stays there", () => {
    const { doc, frame, box } = page();
    const o = { w: 0 };
    const el = box(o);
    ui.focusCalm(() => el);
    frame();
    doc.activeElement = { tagName: "INPUT", isConnected: true, closest: () => null };
    o.w = 300;
    frame();
    frame();
    expect(el.focus).not.toHaveBeenCalled();
  });
});

describe("a card lifted over the panel keeps the keyboard (time M1, M5)", () => {
  it("the day picked takes it again once moved", () => {
    const appended: unknown[] = [];
    const day = { focus: vi.fn() };
    const layer = { className: "", style: { cssText: "" }, append: (n: unknown) => appended.push(n) };
    const under = { append: vi.fn() };
    const card = { closest: () => under, contains: (n: unknown) => n === day, style: { pointerEvents: "" } };
    vi.stubGlobal("document", { activeElement: day, createElement: () => layer });
    const got = liftCard(card as unknown as HTMLElement, {} as HTMLElement, 1.25);
    expect(got).toBe(layer);
    expect(under.append).toHaveBeenCalledWith(layer);
    expect(appended).toEqual([card]);
    expect(layer.style.cssText).toContain("zoom:1.25");
    expect(day.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
  it("the keyboard elsewhere: left where it is", () => {
    const field = { focus: vi.fn() };
    const layer = { className: "", style: { cssText: "" }, append: () => {} };
    const card = { closest: () => ({ append: () => {} }), contains: () => false, style: { pointerEvents: "" } };
    vi.stubGlobal("document", { activeElement: field, createElement: () => layer });
    liftCard(card as unknown as HTMLElement, {} as HTMLElement, 1);
    expect(field.focus).not.toHaveBeenCalled();
  });
  it("lifted only when the panel gives it clearly more room; as near its line as it can, whole", () => {
    const room = { left: 0, top: 100, right: 380, bottom: 700 };
    expect(liftGains(235, room)).toBe(true);
    expect(liftGains(570, room)).toBe(false);
    // (Its line low in the window: up as far as it must, 8 px clear.)
    expect(liftSpot({ left: 70, top: 600, right: 370, bottom: 835 }, 300, 340, room)).toEqual({ x: 70, y: 352 });
    // (Under the header at most; never past the right edge.)
    expect(liftSpot({ left: 200, top: 40, right: 500, bottom: 275 }, 300, 340, room)).toEqual({ x: 72, y: 108 });
  });
});

describe("Later… (time M8, L1, L2)", () => {
  const day = { start: "08:00", end: "22:00" };
  it("a Sunday never offers Monday morning twice", () => {
    const sun = new Date(2026, 11, 6, 10, 0).getTime();
    const c = laterChoices(sun, day);
    expect(c.map((x) => x.label)).toEqual(["1 hour", "This evening", "Tomorrow morning"]);
    const sat = new Date(2026, 11, 5, 10, 0).getTime();
    expect(laterChoices(sat, day).map((x) => x.label)).toContain("Next Monday");
    // (Late on a Sunday night, after midnight: Monday's morning is "Tomorrow morning", next Monday a week on.)
    const mon = new Date(2026, 11, 7, 1, 0).getTime();
    const n = laterChoices(mon, day);
    expect(n.filter((x) => x.label === "Next Monday").length).toBe(1);
    expect(new Set(n.map((x) => x.at)).size).toBe(n.length);
  });
  it("its field's hint is short enough to show whole, in French too", () => {
    expect(fr["Pick a time… (tomorrow 2pm)"]).toBe("Choisir une heure… (demain 14h)");
    expect("Pick a time… (tomorrow 2pm)".length).toBeLessThanOrEqual(32);
    expect(fr["Pick a time… (tomorrow 2pm)"].length).toBeLessThanOrEqual(32);
  });
  it("closes with the Calendar (owner's call)", () => {
    const { store } = s;
    vi.stubGlobal("document", { activeElement: null, querySelector: () => null });
    store.openCalendar();
    store.laterFor = 42;
    ui.shutCalendar();
    expect(store.laterFor).toBeNull();
    expect(store.calendar.open).toBe(false);
  });
});

describe("the Month shows the day picked's week (time L7, owner's call)", () => {
  it("scrolls just enough for that week whole, never when it shows already", () => {
    // (A week 140 px tall at 700 in a room of 600: up to show it, 8 px clear of the foot.)
    expect(weekScroll(700, 140, 600, 0)).toBe(248);
    expect(weekScroll(300, 140, 600, 0)).toBeNull();
    // (Taller than the room: its top at the view's top.)
    expect(weekScroll(700, 640, 600, 0)).toBe(700);
    // (Its foot just inside, within the margin: nothing moves for a pixel.)
    expect(weekScroll(452, 140, 600, 0)).toBeNull();
  });
});

describe("the hidden Calendar's size kept aside (speed M6)", () => {
  it("waits aside while out of sight; taken as it is laid out again, or as it opens", () => {
    const { calendarUi } = ui;
    calendarUi.stale = false;
    const was = calendarUi.sizeAhead();
    const next = { width: was.width + 200, cols: (was.cols === 1 ? 2 : 1) as 1 | 2, weekWide: !was.weekWide, monthGrid: !was.monthGrid };
    calendarUi.holdSize(next);
    // (Nothing redrawn yet: what it has is as it was.)
    expect(calendarUi.width).toBe(was.width);
    expect(calendarUi.cols).toBe(was.cols);
    expect(calendarUi.stale).toBe(true);
    expect(calendarUi.sizeAhead()).toEqual(next);
    calendarUi.stale = false;
    expect(calendarUi.width).toBe(next.width);
    expect(calendarUi.cols).toBe(next.cols);
    expect(calendarUi.weekWide).toBe(next.weekWide);
    expect(calendarUi.monthGrid).toBe(next.monthGrid);
    // (The same as it has: nothing waits, nothing to lay out again.)
    calendarUi.holdSize(calendarUi.sizeAhead());
    expect(calendarUi.stale).toBe(false);
    // (Back as it was.)
    calendarUi.holdSize(was);
    calendarUi.takeSize();
    expect(calendarUi.sizeAhead()).toEqual(was);
  });
});

describe("the hidden Calendar drawn by time (speed M11)", () => {
  it("one slice at least, then more while under the budget with time to spare; the lists take turns", () => {
    let t = 0;
    const order: string[] = [];
    const steps = new Set<() => void>();
    const list = (name: string, cost: number, left: number) => {
      const step = () => {
        order.push(name);
        t += cost;
        // (Its next slice, at the queue's end, as its effect asks once drawn.)
        if (--left > 0) steps.add(step2());
      };
      const step2 = () => step;
      return step;
    };
    steps.add(list("a", 4, 3));
    steps.add(list("b", 4, 3));
    const ran = runSlices(steps, { timeRemaining: () => 40 - t }, () => t, () => {});
    // (4 ms each: 3 run (12 ms is the budget), taking turns.)
    expect(AWAY_BUDGET).toBe(12);
    expect(ran).toBe(3);
    expect(order).toEqual(["a", "b", "a"]);
    // (A big slice still runs alone, once.)
    t = 0;
    const big = new Set<() => void>([() => (t += 30), () => (t += 30)]);
    expect(runSlices(big, { timeRemaining: () => 50 }, () => t, () => {})).toBe(1);
    // (No time to spare in the idle moment: one only.)
    t = 0;
    const two = new Set<() => void>([() => (t += 1), () => (t += 1)]);
    expect(runSlices(two, { timeRemaining: () => AWAY_SPARE }, () => t, () => {})).toBe(1);
    // (No idle moment given (no idle callbacks): one a frame.)
    expect(runSlices(new Set([() => {}, () => {}]), null, () => 0, () => {})).toBe(1);
  });
});
