// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's Month (monthView.ts): its weeks with the days either side, every line of each
// day, a month on and back, the slices it is drawn in, the Deadlines card by day, and when the
// board is wide enough for the grid.
import { afterEach, describe, expect, it } from "vitest";
import { agendaLines, byDay, monthDeadlines, type AgendaLine, type AgendaSource } from "./agenda";
import {
  boardMonthGrid,
  dayWords,
  deadlineDays,
  deadlinesHead,
  deadlinesSpan,
  keepMonthDays,
  monthDays,
  monthGridFor,
  monthSpan,
  monthWeeks,
  shiftMonth,
  daySliceEnd,
  drawnWeeks,
  MONTH_GRID,
  MONTH_SLACK,
} from "./monthView";
import { dayKey } from "./plan";
import { i18n } from "./i18n.svelte";
import type { Item, Note } from "./types";

const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo, d, h, mi).getTime();
const keys = (w: Date[]) => w.map((d) => dayKey(d));

function note(id: number, title: string): Note {
  return { id, title, space: "work", palette: "soft", color: "Sky", sort: id, archived: false, created_at: 0, wide: false, folded: false, paper: "plain", board_id: null };
}
let nextId = 100;
function task(text: string, over: Partial<Item> = {}): Item {
  return { id: nextId++, note_id: 3, kind: "task", text, due_at: null, done_at: null, sort: 0, created_at: 0, parent_id: null, alarm: "reminder", rhythm: null, link: null, file: null, repeat: null, ring_state: "", rings: 0, last_ring_at: null, snooze_until: null, on_it_at: null, check_at: null, ...over };
}
function source(items: Item[]): AgendaSource {
  return {
    view: "work",
    notes: [note(3, "Routine")],
    items,
    doneLog: [],
    places: [],
    inboxIds: new Set(),
    noteBoard: () => null,
    boards: null,
    showDone: true,
    showRepeats: true,
    myDay: { start: "08:00", end: "22:00" },
  };
}

describe("the month's weeks", () => {
  it("Monday to Sunday, with the days before its 1st and after its last (December 2026: 30 Nov – 3 Jan)", () => {
    const w = monthWeeks(2026, 11);
    expect(w).toHaveLength(5);
    expect(keys(w[0])).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(keys(w[4])).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    for (const d of w.flat()) expect(d.getHours()).toBe(12);
  });

  it("four weeks when it starts on a Monday and fills them (February 2027), six when it spills (August 2026)", () => {
    expect(monthWeeks(2027, 1)).toHaveLength(4);
    expect(dayKey(monthWeeks(2027, 1)[0][0])).toBe("2027-02-01");
    const aug = monthWeeks(2026, 7);
    expect(aug).toHaveLength(6);
    expect(dayKey(aug[0][0])).toBe("2026-07-27");
    expect(dayKey(aug[5][6])).toBe("2026-09-06");
  });

  it("a month whose 1st is a Sunday starts six days before it; the clocks' change in it moves no day", () => {
    // (March 2026: Sunday 1st; the clocks go forward on the 29th in Europe.)
    const w = monthWeeks(2026, 2);
    expect(dayKey(w[0][0])).toBe("2026-02-23");
    expect(dayKey(w[0][6])).toBe("2026-03-01");
    expect(w.flat().map((d) => d.getDay())).toEqual(Array.from({ length: w.length * 7 }, (_, k) => [1, 2, 3, 4, 5, 6, 0][k % 7]));
    expect(new Set(w.flat().map((d) => dayKey(d))).size).toBe(w.length * 7);
  });

  it("its span covers every day shown, the days either side too", () => {
    const w = monthWeeks(2026, 11);
    const r = monthSpan(w);
    expect(r.start).toBe(at(2026, 10, 30, 0));
    expect(r.end).toBe(at(2027, 0, 4, 0));
  });
});

describe("every line in each day", () => {
  it("each day has all its lines, in time order, the days either side theirs too, marked out of the month", () => {
    const busy = Array.from({ length: 12 }, (_, k) => task(`Busy ${k}`, { due_at: at(2026, 11, 10, 8 + k) }));
    const items = [...busy, task("Before", { due_at: at(2026, 10, 30, 9) }), task("After", { due_at: at(2027, 0, 2, 9) }), task("Too far", { due_at: at(2027, 0, 4, 9) })];
    const weeks = monthWeeks(2026, 11);
    const lines = agendaLines(source(items), monthSpan(weeks), at(2026, 11, 1, 9));
    const days = monthDays(byDay(lines), weeks, 11);
    const flat = days.flat();
    const tenth = flat.find((d) => d.key === "2026-12-10")!;
    // (No "+n more": all twelve.)
    expect(tenth.lines.map((l) => l.item.text)).toEqual(busy.map((b) => b.text));
    expect(tenth.inMonth).toBe(true);
    const first = flat[0];
    expect(first.key).toBe("2026-11-30");
    expect(first.inMonth).toBe(false);
    expect(first.lines.map((l) => l.item.text)).toEqual(["Before"]);
    const jan2 = flat.find((d) => d.key === "2027-01-02")!;
    expect(jan2.inMonth).toBe(false);
    expect(jan2.lines.map((l) => l.item.text)).toEqual(["After"]);
    // (After the last week: not read.)
    expect(lines.some((l) => l.item.text === "Too far")).toBe(false);
    expect(flat.filter((d) => !d.lines.length).length).toBe(35 - 3);
  });

  it("drawn anew, a day whose lines are the same is the same object (and its week)", () => {
    const a = task("A", { due_at: at(2026, 11, 3, 9) });
    const b = task("B", { due_at: at(2026, 11, 17, 9) });
    const weeks = monthWeeks(2026, 11);
    const span = monthSpan(weeks);
    const lines1 = agendaLines(source([a, b]), span, at(2026, 11, 1, 9));
    const one = monthDays(byDay(lines1), weeks, 11);
    // (B changes; A's line object kept as the Calendar keeps it: agendaView.ts keepLines.)
    const b2 = { ...b, text: "B again" };
    const lines2 = agendaLines(source([a, b2]), span, at(2026, 11, 1, 9)).map((l) => (l.item === a ? lines1.find((x) => x.item === a)! : l));
    const two = keepMonthDays(one, monthDays(byDay(lines2), weeks, 11));
    expect(two[0]).toBe(one[0]);
    expect(two[2]).not.toBe(one[2]);
    expect(two[2].find((d) => d.key === "2026-12-17")).not.toBe(one[2].find((d) => d.key === "2026-12-17"));
    expect(two[2].find((d) => d.key === "2026-12-16")).toBe(one[2].find((d) => d.key === "2026-12-16"));
  });

  it("drawn a slice of days at a time, in reading order: up to a budget of lines, at least one day", () => {
    const weeks = monthWeeks(2026, 11);
    const items = Array.from({ length: 20 }, (_, k) => task(`L${k}`, { due_at: at(2026, 11, 1, 6 + (k % 12), k) }));
    const days = monthDays(byDay(agendaLines(source(items), monthSpan(weeks), at(2026, 11, 1, 1))), weeks, 11);
    // (30 Nov: nothing (1); 1 Dec: 20 lines (21): over a budget of 10, still that one day.)
    expect(daySliceEnd(days, 0, 1)).toBe(1);
    expect(daySliceEnd(days, 1, 10)).toBe(2);
    expect(daySliceEnd(days, 0, 10)).toBe(2);
    // (Quiet days: 1 each.)
    expect(daySliceEnd(days, 2, 5)).toBe(7);
    expect(daySliceEnd(days, 0, 1000)).toBe(35);
    expect(daySliceEnd(days, 35, 10)).toBe(35);
    // (Drawn so far: whole weeks, then the first days of the next.)
    const d = drawnWeeks(days, 9);
    expect(d.map((w) => w.length)).toEqual([7, 2]);
    expect(d[1][1].key).toBe("2026-12-08");
    expect(drawnWeeks(days, 0)).toEqual([]);
    expect(drawnWeeks(days, 35).map((w) => w.length)).toEqual([7, 7, 7, 7, 7]);
  });
});

describe("a month on and back", () => {
  it("the same date, or its last day when it has fewer; across the year; on and back comes back", () => {
    expect(dayKey(shiftMonth(new Date(2026, 11, 31, 12), 2))).toBe("2027-02-28");
    expect(dayKey(shiftMonth(new Date(2026, 11, 14, 12), -1))).toBe("2026-11-14");
    expect(dayKey(shiftMonth(new Date(2026, 11, 14, 12), 1))).toBe("2027-01-14");
    expect(dayKey(shiftMonth(shiftMonth(new Date(2026, 11, 14, 10, 30), 1), -1))).toBe("2026-12-14");
    expect(shiftMonth(new Date(2026, 11, 14, 12), 1).getHours()).toBe(12);
    // (A leap year's February.)
    expect(dayKey(shiftMonth(new Date(2028, 0, 31, 12), 1))).toBe("2028-02-29");
  });
});

describe("the Deadlines card", () => {
  const line = (text: string, ms: number, deadline = true) => ({ item: { text }, at: ms, day: dayKey(ms), deadline }) as unknown as AgendaLine;
  it("by day, soonest first, a day's deadlines together under it", () => {
    const g = deadlineDays([line("a", at(2026, 11, 14, 15)), line("b", at(2026, 11, 14, 17)), line("c", at(2026, 11, 15, 9)), line("d", at(2026, 11, 31, 23, 59))]);
    expect(g.map((d) => [d.key, d.lines.map((l) => l.item.text)])).toEqual([
      ["2026-12-14", ["a", "b"]],
      ["2026-12-15", ["c"]],
      ["2026-12-31", ["d"]],
    ]);
    expect(g[0].day.getHours()).toBe(12);
    expect(deadlineDays([])).toEqual([]);
  });

  it("from the store's lines: the open deadlines from now to the month's end, later times of repeats too", () => {
    const now = at(2026, 11, 14, 10, 30);
    const items = [
      task("Past deadline", { due_at: at(2026, 11, 14, 9), alarm: "deadline" }),
      task("Today's", { due_at: at(2026, 11, 14, 15), alarm: "deadline" }),
      task("Plain line", { due_at: at(2026, 11, 14, 16) }),
      task("Done one", { due_at: at(2026, 11, 18, 9), alarm: "deadline", done_at: at(2026, 11, 13, 9) }),
      task("Rent", { due_at: at(2026, 11, 20, 9), alarm: "deadline", repeat: { freq: "week", interval: 1, days: [0], ends: { kind: "never" } } }),
      task("Next year", { due_at: at(2027, 0, 1, 9), alarm: "deadline" }),
    ];
    const weeks = monthWeeks(2026, 11);
    const lines = agendaLines(source(items), monthSpan(weeks), now);
    const g = deadlineDays(monthDeadlines(lines, 2026, 11, now));
    expect(g.map((d) => [d.key, d.lines.map((l) => l.item.text)])).toEqual([
      ["2026-12-14", ["Today's"]],
      ["2026-12-20", ["Rent"]],
      ["2026-12-27", ["Rent"]],
    ]);
    // (A later month: from its 1st; January's shown in December's weeks only up to the 3rd.)
    const jan = monthWeeks(2027, 0);
    expect(deadlineDays(monthDeadlines(agendaLines(source(items), monthSpan(jan), now), 2027, 0, now)).map((d) => d.key)).toEqual(["2027-01-01", "2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24", "2027-01-31"]);
  });

  it("names what it holds: the rest of this month, all of a later one, none of an earlier one", () => {
    const now = new Date(2026, 11, 14, 10, 30);
    expect(deadlinesSpan(2026, 11, now)).toBe("rest");
    expect(deadlinesSpan(2027, 0, now)).toBe("all");
    expect(deadlinesSpan(2026, 10, now)).toBe("past");
    expect(deadlinesSpan(2025, 11, now)).toBe("past");
  });
});

describe("the grid or the small month", () => {
  it("the grid from 760 px of board, back to the small month only 16 px under it", () => {
    expect(monthGridFor(MONTH_GRID - 1, false)).toBe(false);
    expect(monthGridFor(MONTH_GRID, false)).toBe(true);
    expect(monthGridFor(MONTH_GRID - MONTH_SLACK, true)).toBe(true);
    expect(monthGridFor(MONTH_GRID - MONTH_SLACK - 1, true)).toBe(false);
    // (Out of sight, not laid out: as it was.)
    expect(monthGridFor(0, true)).toBe(true);
    expect(monthGridFor(0, false)).toBe(false);
  });
  it("the notes' size counts: Large notes make the board narrower", () => {
    expect(boardMonthGrid(800, 1, false)).toBe(true);
    expect(boardMonthGrid(800, 1.15, false)).toBe(false);
    expect(boardMonthGrid(1008, 1.15, false)).toBe(true);
  });
});

// ---- Full-audit fix F4 ----

describe("the Deadlines card's head (full-audit fix F4)", () => {
  afterEach(() => {
    i18n.choice = "en";
  });
  it("says its span, then how many; none: no bare 0 (the sentence under it says so)", () => {
    expect(deadlinesHead("rest", "December", 10)).toEqual({ sub: "to the end of December", count: 10 });
    expect(deadlinesHead("all", "January", 3)).toEqual({ sub: "in January", count: 3 });
    expect(deadlinesHead("rest", "December", 0)).toEqual({ sub: "to the end of December", count: null });
    expect(deadlinesHead("past", "November", 0)).toEqual({ sub: "", count: null });
    i18n.choice = "fr";
    expect(deadlinesHead("all", "janvier", 3).sub).toBe("en janvier");
  });
});

describe("what a day says to screen readers (full-audit fix F4)", () => {
  afterEach(() => {
    i18n.choice = "en";
  });
  const l = (extra: Partial<AgendaLine>) => ({ done: false, paused: false, deadline: false, ...extra }) as AgendaLine;
  it("its name, how many still to do and whether one is a deadline, as the eye gets them", () => {
    expect(dayWords("Monday 14 December", [])).toBe("Monday 14 December");
    expect(dayWords("Monday 14 December", [l({}), l({ done: true }), l({ paused: true })])).toBe("Monday 14 December, 1 to do");
    expect(dayWords("Monday 14 December", [l({}), l({ deadline: true })])).toBe("Monday 14 December, 2 to do, with a deadline");
    // (A deadline done, or paused, no longer counts.)
    expect(dayWords("Monday 14 December", [l({}), l({ deadline: true, done: true })])).toBe("Monday 14 December, 1 to do");
    // (Where nothing shows the deadline (a Week's head): the count only.)
    expect(dayWords("Today, Monday 14 December", [l({ deadline: true })], false)).toBe("Today, Monday 14 December, 1 to do");
    i18n.choice = "fr";
    expect(dayWords("Lundi 14 décembre", [l({ deadline: true })])).toBe("Lundi 14 décembre, 1 à faire, avec une échéance");
  });
});
