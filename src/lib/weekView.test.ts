// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's Week (Calendar K4): the picked day's week, Monday to Sunday, every day kept with
// its lines; its name in the month's row; seven columns from a board of 980 px; which
// layout shows; and the layout remembered (the last one used, or the one Settings opens on), over
// the preview's sample boards and calendar lines.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { boardWeekWide, openCount, shownLayout, weekDays, weekName, weekRange, weekSpan, weekWideFor, weekdayTag, WEEK_WIDE } from "./weekView";
import { agendaLines, byDay, type AgendaLine } from "./agenda";
import { COLS_SLACK, LAYOUTS_BUILT } from "./agendaView";
import { dayKey } from "./plan";
import { i18n } from "./i18n.svelte";
import { testStore } from "./testStore";

afterEach(() => {
  i18n.choice = "en";
});

const day = (m: number, d: number, h = 12, min = 0) => new Date(2026, m, d, h, min);
const line = (at: Date, extra: Partial<AgendaLine> = {}) => ({ at: at.getTime(), day: dayKey(at), key: `k${at.getTime()}`, done: false, paused: false, ...extra }) as AgendaLine;

describe("the week's days", () => {
  it("are the picked day's week, Monday to Sunday, at noon, whichever day of it is picked", () => {
    for (const picked of [day(11, 14), day(11, 17, 23, 59), day(11, 20, 0, 1)]) {
      const days = weekDays(new Map(), picked);
      expect(days.map((d) => d.key)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
      expect(days.every((d) => d.day.getHours() === 12)).toBe(true);
    }
    // (A Sunday belongs to the week before it.)
    expect(weekDays(new Map(), day(11, 13))[0].key).toBe("2026-12-07");
  });

  it("keeps every day, those with nothing too, each with all its lines in order", () => {
    const lines = [line(day(11, 15, 9)), line(day(11, 15, 14)), line(day(11, 19, 8)), line(day(11, 21, 9))];
    const days = weekDays(byDay(lines), day(11, 16));
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.lines.length)).toEqual([0, 2, 0, 0, 0, 1, 0]);
    expect(days[1].lines.map((l) => new Date(l.at).getHours())).toEqual([9, 14]);
  });

  it("spans the year's end and the clocks' change", () => {
    expect(weekDays(new Map(), new Date(2026, 11, 31, 12)).map((d) => d.key)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    // (Spring forward, Sunday 29 March 2026 in Europe: still seven days, each its own.)
    const spring = weekDays(new Map(), new Date(2026, 2, 26, 12));
    expect(spring.map((d) => d.key)).toEqual(["2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29"]);
    const r = weekRange(new Date(2026, 2, 26, 12));
    expect(r.start).toBe(new Date(2026, 2, 23).getTime());
    expect(r.end).toBe(new Date(2026, 2, 30).getTime());
  });

  it("counts what is still to do (not done, not paused)", () => {
    expect(openCount([line(day(11, 15, 9)), line(day(11, 15, 10), { done: true }), line(day(11, 15, 11), { paused: true }), line(day(11, 15, 12))])).toBe(2);
    expect(openCount([])).toBe(0);
  });
});

describe("its name in the month's row", () => {
  it("says the days it spans and its number, in both languages", () => {
    expect(weekSpan(day(11, 9))).toBe("7 – 13");
    expect(weekName(day(11, 9))).toBe("week 50");
    expect(weekSpan(day(11, 2))).toBe("30 Nov – 6 Dec");
    // (ISO: the week of 1 January 2027, a Friday, is the 53rd of 2026.)
    expect(weekName(new Date(2027, 0, 1, 12))).toBe("week 53");
    expect(weekName(new Date(2027, 0, 4, 12))).toBe("week 1");
    expect(weekdayTag(day(11, 14))).toBe("Mon");
    i18n.choice = "fr";
    expect(weekName(day(11, 9))).toBe("semaine 50");
    expect(weekSpan(day(11, 2))).toBe("30 nov. – 6 déc.");
    expect(weekdayTag(day(11, 14))).toBe("Lun.");
  });
});

describe("seven columns, or a column of days", () => {
  it("side by side from 980 px, back to a column only 16 px under it", () => {
    expect(weekWideFor(979, false)).toBe(false);
    expect(weekWideFor(WEEK_WIDE, false)).toBe(true);
    expect(weekWideFor(WEEK_WIDE - COLS_SLACK, true)).toBe(true);
    expect(weekWideFor(WEEK_WIDE - COLS_SLACK - 1, true)).toBe(false);
    // (Not laid out: as it was.)
    expect(weekWideFor(0, true)).toBe(true);
    expect(weekWideFor(0, false)).toBe(false);
  });

  it("goes by the board's width at the notes' size", () => {
    expect(boardWeekWide(1008, 1, false)).toBe(true);
    // (Large notes: the same board is narrower for them.)
    expect(boardWeekWide(1008, 1.15, false)).toBe(false);
    expect(boardWeekWide(420, 1, false)).toBe(false);
  });
});

describe("which layout shows", () => {
  it("the one asked for when it is built, else the Agenda", () => {
    expect(shownLayout("week", ["agenda", "week"])).toBe("week");
    expect(shownLayout("month", ["agenda", "week"])).toBe("agenda");
    expect(shownLayout("month", ["agenda", "week", "month"])).toBe("month");
    expect(shownLayout("agenda", LAYOUTS_BUILT)).toBe("agenda");
    expect(LAYOUTS_BUILT).toContain("week");
  });
});

describe("the Week on the sample lines, and the layout remembered", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  let ui: typeof import("./calendarUi.svelte");
  beforeAll(async () => {
    s = await testStore("?boards=sample&calendar=sample");
    ui = await import("./calendarUi.svelte");
  });

  it("this week's lines all show, each on its own day, in time order", async () => {
    const { store } = s;
    await store.setView("all");
    const picked = store.now;
    const lines = agendaLines(store.calendarSource, weekRange(picked), Date.now());
    const days = weekDays(byDay(lines), picked);
    expect(days.reduce((n, d) => n + d.lines.length, 0)).toBe(lines.length);
    for (const d of days) {
      for (const l of d.lines) expect(l.day).toBe(d.key);
      expect(d.lines.map((l) => l.at)).toEqual([...d.lines.map((l) => l.at)].sort((a, b) => a - b));
    }
    expect(lines.length).toBeGreaterThan(0);
  });

  it("Week switched to is remembered (written once) and opened on next time, its day today again", async () => {
    const { store, api } = s;
    const spy = vi.spyOn(api, "setSetting");
    store.openCalendar();
    await store.setCalendarLayout("week");
    expect(ui.calendarUi.layout).toBe("week");
    store.pickCalendarDay(new Date(2027, 0, 6, 9));
    store.closeCalendar();
    store.openCalendar();
    expect(store.calendar.layout).toBe("week");
    expect(ui.calendarUi.layout).toBe("week");
    expect(dayKey(store.calendar.day)).toBe(dayKey(store.now));
    await store.setCalendarLayout("week");
    expect(spy.mock.calls.filter(([k]) => k === "calendar_layout_last")).toEqual([["calendar_layout_last", "week"]]);
    // (Back to the Agenda: remembered too.)
    await store.setCalendarLayout("agenda");
    store.closeCalendar();
    store.openCalendar();
    expect(store.calendar.layout).toBe("agenda");
    store.closeCalendar();
    spy.mockRestore();
  });

  it("opens on the layout Settings chose, whatever was last; one not built shows the Agenda", async () => {
    const { store } = s;
    await store.setCalendarLayout("agenda");
    await store.setSetting("calendar_open_on", "week");
    store.openCalendar();
    expect(ui.calendarUi.layout).toBe("week");
    store.closeCalendar();
    // (A layout this Dobo doesn't know, or one not built: the Agenda.)
    await store.setSetting("calendar_open_on", "last");
    await store.setSetting("calendar_layout_last", "day");
    store.openCalendar();
    expect(ui.calendarUi.layout).toBe("agenda");
    store.closeCalendar();
  });

  it("the Late lines: on the Late card in a narrow Week, in the bar's \"n late\" in a wide one", async () => {
    const { store } = s;
    const { calendarUi } = ui;
    store.openCalendar();
    await store.setCalendarLayout("week");
    calendarUi.weekWide = false;
    expect(calendarUi.lateInBar).toBe(false);
    calendarUi.weekWide = true;
    expect(calendarUi.lateInBar).toBe(true);
    await store.setCalendarLayout("agenda");
    calendarUi.cols = 1;
    expect(calendarUi.lateInBar).toBe(false);
    calendarUi.weekWide = false;
    store.closeCalendar();
  });
});
