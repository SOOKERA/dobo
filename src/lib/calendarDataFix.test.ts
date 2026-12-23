// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar fix F1 (the full audit's data findings): the Undo and Redo of a change to a repeat put
// its own time of day back exactly; a repeat done since a change to its time is left as it is by
// that change's Undo; an occurrence moved on its own moves on its own again; the When card's Set
// writes the line's own rule when the card left it as it was; a line added or carried onto a day
// that the Calendar's filter leaves out is said; "tonight" / « ce soir » on "+ Add on Thursday" is
// Thursday's evening; a page's repeat reads its rule as the Rust side reads it; the board is
// written once when the backend keeps a line as sent; a setting that isn't the Calendar's leaves
// its lines as they are; the layout is remembered after its switch's motion; the preview's mock
// writes its store once per moment. Over the preview's sample calendar, Monday 14 December 2026
// at 10:30.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lateLines } from "./agenda";
import { lateTo } from "./agendaView";
import { nextOccurrence, parseAt, validAt } from "./repeat";
import { parseCapture } from "./capture";
import { pickChange } from "./calendarFilterEdit";
import type { Item, Repeat } from "./types";

const NOW = new Date(2026, 11, 14, 10, 30);
const DAILY = { freq: "day", interval: 1, days: [], monthday: null, ends: { kind: "never" } } as unknown as Repeat;

async function start(view: "all" | "work" = "all") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore("?boards=sample&calendar=sample");
  await s.store.setView(view);
  return s;
}
type S = Awaited<ReturnType<typeof start>>;
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
/** A plain task of the main board made a daily repeat at `due` (08:00 from Sunday 13: late). */
async function daily({ store }: S, due: number) {
  const one = store.items.find((i) => i.kind === "task" && i.done_at == null && !i.repeat && i.parent_id == null && !store.inboxIds.has(i.note_id) && store.noteBoard(store.notes.find((n) => n.id === i.note_id)!) == null)!;
  await store.setRepeat(one, DAILY, due);
  return () => store.items.find((x) => x.id === one.id)!;
}
const when = (x: Item, due: number) => ({ due_at: due, alarm: x.alarm, rhythm: x.rhythm, repeat: x.repeat });
const state = (x: Item) => [x.due_at, x.repeat?.at, x.done_at != null, x.repeat?.done ?? 0];
const words = (t: string | (() => string) | undefined) => (typeof t === "function" ? t() : t);
const toastText = ({ store }: S) => words(store.toast?.text);

describe("Calendar fix F1: a repeat's own time of day through Undo and Redo", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("Today, then the board's Time set: each Undo puts 08:00 back, each Redo what the change made (data H1)", async () => {
    const s = await start();
    const line = await daily(s, at(13, 8));
    const l = lateLines(s.store.calendarSource, NOW.getTime()).find((x) => x.item.id === line().id)!;
    const today = lateTo(l.at, s.store.now, "today");
    await s.store.moveLate([{ it: l.item, due: today }], "Moved to today");
    expect(state(line())).toEqual([today, "08:00", false, 0]);
    await s.store.setDue(line(), at(14, 14));
    // (Not a move of its own: the series follows the time set.)
    expect(state(line())).toEqual([at(14, 14), "14:00", false, 0]);
    await s.store.history.undo();
    expect(state(line())).toEqual([today, "08:00", false, 0]);
    await s.store.history.undo();
    expect(state(line())).toEqual([at(13, 8), "08:00", false, 0]);
    await s.store.history.redo();
    expect(state(line())).toEqual([today, "08:00", false, 0]);
    await s.store.history.redo();
    expect(state(line())).toEqual([at(14, 14), "14:00", false, 0]);
  });

  it("an on-time repeat carried to another day re-times its series; Undo gives its 08:00 back, Redo the new time", async () => {
    const s = await start();
    const line = await daily(s, at(15, 8));
    await s.store.reschedule(line(), when(line(), at(17, 10)), "Moved to another day");
    expect(state(line())).toEqual([at(17, 10), "10:00", false, 0]);
    await s.store.history.undo();
    expect(state(line())).toEqual([at(15, 8), "08:00", false, 0]);
    await s.store.history.redo();
    expect(state(line())).toEqual([at(17, 10), "10:00", false, 0]);
  });

  it("an occurrence moved on its own (Today), carried to Thursday: moves on its own again, the series keeps 08:00, through Undo and Redo (data M4, H1)", async () => {
    const s = await start();
    const line = await daily(s, at(13, 8));
    const l = lateLines(s.store.calendarSource, NOW.getTime()).find((x) => x.item.id === line().id)!;
    const today = lateTo(l.at, s.store.now, "today");
    await s.store.moveLate([{ it: l.item, due: today }], "Moved to today");
    // (Not late any more: the drag's own `once` is false.)
    expect(today).toBeGreaterThan(Date.now());
    await s.store.reschedule(line(), when(line(), at(17, 11)), "Moved to another day", false);
    expect(state(line())).toEqual([at(17, 11), "08:00", false, 0]);
    // (Its next one at its own time.)
    expect(nextOccurrence(line().repeat!, line().due_at!)).toBe(at(18, 8));
    await s.store.history.undo();
    expect(state(line())).toEqual([today, "08:00", false, 0]);
    await s.store.history.undo();
    expect(state(line())).toEqual([at(13, 8), "08:00", false, 0]);
    await s.store.history.redo();
    await s.store.history.redo();
    expect(state(line())).toEqual([at(17, 11), "08:00", false, 0]);
  });

  it("the card's repeat changed: the series follows, as from its menu (data M4)", async () => {
    const s = await start();
    const line = await daily(s, at(13, 8));
    const l = lateLines(s.store.calendarSource, NOW.getTime()).find((x) => x.item.id === line().id)!;
    await s.store.moveLate([{ it: l.item, due: lateTo(l.at, s.store.now, "today") }], "Moved to today");
    const x = line();
    await s.store.reschedule(x, { ...when(x, at(17, 11)), repeat: { ...x.repeat!, interval: 2 } }, "Moved to another day");
    expect(state(line())).toEqual([at(17, 11), "11:00", false, 0]);
    expect(line().repeat?.interval).toBe(2);
  });
});

describe("Calendar fix F1: a repeat done since a change to its time", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("carried to Thursday, done from its notification there, then Ctrl+Z: left done, its count kept (data M1)", async () => {
    const s = await start();
    const line = await daily(s, at(15, 8));
    await s.store.reschedule(line(), when(line(), at(17, 10)), "Moved to another day");
    vi.setSystemTime(new Date(at(17, 10, 5)));
    await s.store.answer(line(), "done");
    const done = line();
    expect(done.repeat?.done).toBe(1);
    await s.store.undo();
    expect(state(line())).toEqual(state(done));
    expect(line().repeat?.ticked).toEqual(done.repeat?.ticked);
    await s.store.reload();
    expect(line().repeat?.done).toBe(1);
  });

  it("the board's Time set on a repeat, done since: its Undo leaves it as it is; not done since: undone (data M1)", async () => {
    const s = await start();
    const line = await daily(s, at(15, 8));
    await s.store.setDue(line(), at(15, 9));
    vi.setSystemTime(new Date(at(15, 9, 5)));
    await s.store.answer(line(), "done");
    const done = line();
    await s.store.undo();
    expect(state(line())).toEqual(state(done));
    // (Not done since: the Undo puts the time and the rule back.)
    vi.setSystemTime(NOW);
    const other = await daily(s, at(16, 8));
    await s.store.setDue(other(), at(16, 9));
    await s.store.undo();
    expect(state(other())).toEqual([at(16, 8), "08:00", false, 0]);
  });
});

describe("Calendar fix F1: the When card's Set writes the line's own rule when the card left it as it was (data L3)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("its count changed while the card was open: the count as it is now is written", async () => {
    const s = await start();
    const line = await daily(s, at(15, 8));
    const opened = line();
    // (Done and open again meanwhile, as from its notification early in the day: its count moved.)
    const moved = await s.api.updateItem({ ...opened, repeat: { ...opened.repeat!, done: 3 } });
    await s.store.reload();
    expect(line().repeat?.done).toBe(3);
    await s.store.reschedule(opened, when(opened, at(17, 10)), "Moved to another day");
    expect(line().repeat?.done).toBe(moved.repeat?.done);
    expect(line().due_at).toBe(at(17, 10));
  });
});

describe("Calendar fix F1: a line added or carried where the Calendar's filter doesn't show (data M2, when M3)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  async function filtered() {
    const s = await start("work");
    const board = s.store.places.find((p) => p.kind === "board" && p.space === "work")!;
    await s.store.editCalendarFilters(pickChange(s.store.settings, "work", { boards: [String(board.id)], folders: [] }), "Filter changed");
    expect([...s.store.calendarBoards!]).toEqual([String(board.id)]);
    s.store.openCalendar();
    return s;
  }

  it("+ Add into the Inbox: said, with Undo and Show every board", async () => {
    const s = await filtered();
    const made = await s.store.captureOn("Call Paul 3pm", new Date(2026, 11, 17, 12));
    expect(made && typeof made === "object" && s.store.inboxIds.has(made.note_id)).toBe(true);
    expect(s.store.calendarShowsNote((made as Item).note_id)).toBe(false);
    expect(toastText(s)).toBe("Added to the Inbox: “Call Paul” (not on the boards shown)");
    expect(words(s.store.toast?.more?.label)).toBe("Show every board");
    const steps = () => (s.store.history as unknown as { past: unknown[] }).past.length;
    const had = steps();
    s.store.toast!.more!.run();
    await vi.waitFor(() => expect(steps()).toBe(had + 1));
    expect(s.store.calendarBoards).toBeNull();
    expect(s.store.calendarShowsNote((made as Item).note_id)).toBe(true);
    // (One step each: the filter's change, then the line's.)
    expect(await s.store.history.undo()).toBe("Filter changed");
    expect(await s.store.history.undo()).toBe("Added on a day");
    expect(s.store.items.some((x) => x.id === (made as Item).id)).toBe(false);
  });

  it("French words", async () => {
    const s = await filtered();
    const { i18n } = await import("./i18n.svelte");
    const was = i18n.lang;
    i18n.lang = "fr";
    await s.store.captureOn("Appeler Paul 15h", new Date(2026, 11, 17, 12));
    const said = toastText(s)!;
    expect(said.replace(/[  ]/g, " ")).toBe("Ajoutée à « À trier » : « Appeler Paul » (hors des tableaux affichés)");
    expect(said).toMatch(/ :/);
    i18n.lang = was;
  });

  it("an Inbox line carried onto a day: said where it went", async () => {
    const s = await filtered();
    const inbox = await s.store.inboxId("work");
    const line = s.store.items.find((x) => x.note_id === inbox && x.kind === "task" && x.done_at == null && x.parent_id == null)!;
    expect(await s.store.reschedule(line, { due_at: at(17, 15), alarm: "reminder", rhythm: null, repeat: line.repeat ?? null }, "Moved to another day")).toBe(true);
    expect(toastText(s)).toBe("Moved to Thu 15:00, in the Inbox (not on the boards shown)");
    expect(words(s.store.toast?.more?.label)).toBe("Show every board");
  });

  it("every board shown: nothing more than before is said", async () => {
    const s = await start("work");
    s.store.openCalendar();
    await s.store.captureOn("Call Paul 3pm", new Date(2026, 11, 17, 12));
    expect(s.store.toast).toBeNull();
  });
});

describe("Calendar fix F1: + Add on Thursday with a part of the day (when M5)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  const thursday = new Date(2026, 11, 17, 12);
  for (const [typed, h, m] of [
    // (One evening hour in both languages: owner's call, whole-app fix B.)
    ["Call Paul tonight", 19, 0],
    ["Call Paul this evening", 19, 0],
    ["Appeler Paul ce soir", 19, 0],
    ["Call Paul tonight 9pm", 21, 0],
    ["Appeler Paul ce soir 21h30", 21, 30],
  ] as const)
    it(`“${typed}”: on Thursday, ${h}:${String(m).padStart(2, "0")}`, async () => {
      const s = await start("work");
      // (Today's evening already gone, for « ce soir »: still its own hour on Thursday.)
      vi.setSystemTime(new Date(2026, 11, 14, 19, 30));
      const made = (await s.store.captureOn(typed, thursday)) as Item;
      expect(new Date(made.due_at!)).toEqual(new Date(2026, 11, 17, h, m));
      expect(s.store.toast).toBeNull();
    });

  it("a day typed with it stays that day; on the board, tonight is today's", async () => {
    const s = await start("work");
    const made = (await s.store.captureOn("Appeler Paul demain soir", thursday)) as Item;
    expect(new Date(made.due_at!)).toEqual(new Date(2026, 11, 15, 19, 0));
    const p = parseCapture("Call Paul tonight", "task", NOW);
    expect(p.dayTyped).toBe(false);
    expect(p.partHm).toBe(19 * 60);
    expect(new Date(p.due!)).toEqual(new Date(2026, 11, 14, 19, 0));
    expect(parseCapture("Call Paul tomorrow evening", "task", NOW).dayTyped).toBe(true);
    expect(parseCapture("Call Paul Friday evening", "task", NOW).partHm).toBeUndefined();
  });
});

describe("Calendar fix F1: a line filed by @board on a day keeps the day's Undo words (data L4)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("+ Add with @board #note: Added on a day", async () => {
    const s = await start("work");
    const made = (await s.store.captureOn("Check the notches 3pm @website #marquetry", new Date(2026, 11, 17, 12))) as Item;
    expect(s.store.notes.find((n) => n.id === made.note_id)?.title).toBe("Marquetry order");
    expect(await s.store.history.undo()).toBe("Added on a day");
  });
});

describe("Calendar fix F1: the page reads a repeat's rule as the Rust side does (data L2)", () => {
  const rule = (r: Partial<Repeat>) => ({ ...DAILY, ...r }) as Repeat;
  it("its time of day: one or two digits each side, white space around and after the colon", () => {
    for (const a of ["8:5", " 08:05", "8: 05", "08:05 "]) expect(parseAt(a), a).toBe(8 * 60 + 5);
    for (const a of ["25:00", "8:60", "8", "8:005", "", "h8:05", null]) expect(validAt(a), String(a)).toBe(false);
    expect(nextOccurrence(rule({ at: "8:5" }), at(14, 11))).toBe(at(15, 8, 5));
    expect(nextOccurrence(rule({ at: " 08:05" }), at(14, 11))).toBe(at(15, 8, 5));
  });
  it("its step and its day of the month cut as it cuts them", () => {
    expect(nextOccurrence(rule({ interval: 0 }), at(14, 8))).toBe(at(15, 8));
    expect(nextOccurrence(rule({ interval: -3 }), at(14, 8))).toBe(at(15, 8));
    expect(nextOccurrence(rule({ interval: 99_999 }), at(14, 8))).toBe(new Date(2026, 11, 14 + 3650, 8).getTime());
    // (Day 0 of the month: the 1st, never the month before's last day.)
    const m = nextOccurrence(rule({ freq: "month", monthday: 0 }), at(14, 8));
    expect(new Date(m!)).toEqual(new Date(2027, 0, 1, 8));
    expect(nextOccurrence(rule({ freq: "month", monthday: 40 }), new Date(2027, 0, 31, 8).getTime())).toBe(new Date(2027, 1, 28, 8).getTime());
  });
});

describe("Calendar fix F1: the board written once per save when kept as sent (speed M2)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("kept as sent: no second update; changed by the backend: the line as it saved it", async () => {
    const s = await start();
    const plainLine = s.store.items.find((i) => i.kind === "task" && i.done_at == null && !i.repeat && i.due_at != null && !i.ring_state && !i.rings && i.last_ring_at == null && i.snooze_until == null)!;
    const real = s.api.updateItem.bind(s.api);
    let atReply: unknown = null;
    vi.spyOn(s.api, "updateItem").mockImplementation(async (it: Item, k?: boolean) => {
      atReply = s.store.items;
      return real(it, k);
    });
    await s.store.setAlarm(plainLine, "deadline");
    expect(s.store.items).toBe(atReply);
    // (A repeat given another time: the backend sets its own time of day.)
    vi.restoreAllMocks();
    const line = await daily(s, at(15, 8));
    vi.spyOn(s.api, "updateItem").mockImplementation(async (it: Item, k?: boolean) => {
      atReply = s.store.items;
      return real(it, k);
    });
    await s.store.setDue(line(), at(15, 9));
    expect(s.store.items).not.toBe(atReply);
    expect(line().repeat?.at).toBe("09:00");
  });
});

describe("Calendar fix F1: the Calendar's lines and its settings (speed M3)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  // (What the source is made of keeps its identity, so the page's `$derived` source does too; in
  // Node, Svelte's server build recomputes a derived at each read, so the source itself is checked
  // in the page: the fix log's timings.)
  it("a setting that isn't the Calendar's (or one that leaves its boards as they are) keeps what its source is made of", async () => {
    const s = await start("work");
    const board = s.store.places.find((p) => p.kind === "board" && p.space === "work")!;
    await s.store.editCalendarFilters(pickChange(s.store.settings, "work", { boards: [String(board.id)], folders: [] }), "Filter changed");
    const src = s.store.calendarSource;
    await s.store.setSetting("some_other_setting", 1);
    await s.store.setSetting("calendar_names", "note");
    await s.store.setSetting("calendar_filters", [{ id: "f9", name: "Other", boards: ["main:work"], folders: [] }]);
    const now = s.store.calendarSource;
    expect(now.boards).toBe(src.boards);
    expect([now.showDone, now.showRepeats, now.myDay.start, now.myDay.end]).toEqual([src.showDone, src.showRepeats, src.myDay.start, src.myDay.end]);
    // (Its boards changed: another set.)
    await s.store.editCalendarFilters(pickChange(s.store.settings, "work", null), "Filter changed");
    expect(s.store.calendarSource.boards).toBeNull();
    await s.store.editCalendarFilters(pickChange(s.store.settings, "work", { boards: [String(board.id)], folders: [] }), "Filter changed");
    expect(s.store.calendarSource.boards).not.toBe(src.boards);
  });

  it("the layout is remembered once its switch's motion is over, the last one switched to only", async () => {
    const s = await start();
    const spy = vi.spyOn(s.api, "setSetting");
    s.store.openCalendar();
    const week = s.store.setCalendarLayout("week");
    expect(s.store.calendar.layout).toBe("week");
    expect(spy).not.toHaveBeenCalledWith("calendar_layout_last", expect.anything());
    const month = s.store.setCalendarLayout("month");
    await Promise.all([week, month]);
    expect(spy.mock.calls.filter(([k]) => k === "calendar_layout_last")).toEqual([["calendar_layout_last", "month"]]);
  });
});

describe("Calendar fix F1: the preview's mock writes its store once per moment (speed M9)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("Move all: one write of the whole store however many lines", async () => {
    const s = await start();
    const late = lateLines(s.store.calendarSource, NOW.getTime());
    expect(late.length).toBeGreaterThan(2);
    const spy = vi.spyOn(localStorage, "setItem");
    await s.store.moveLate(late.map((x) => ({ it: x.item, due: lateTo(x.at, s.store.now, "today") })), "Moved to today");
    await Promise.resolve();
    expect(spy.mock.calls.filter(([k]) => k === "ztodo-mock-v3").length).toBe(1);
  });
});
