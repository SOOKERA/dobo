// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Agenda as it shows: the strip's days, the list's days, "now" among today's lines, the names
// of days, the wide board's columns of day cards, a late line's new time, and what a line's
// checkbox does.
import { afterEach, describe, expect, it } from "vitest";
import {
  addDays,
  armBy,
  boardColumns,
  boxState,
  columnsFor,
  dayHead,
  dayInitials,
  daysBetween,
  firstShown,
  inStrip,
  keepDays,
  keptLead,
  keepLines,
  keepPathSource,
  lateDay,
  lateTo,
  listDays,
  listRange,
  monthTag,
  newWidth,
  nowAt,
  placeCards,
  sliceEnd,
  stripDays,
  stripRange,
  stripStart,
  FIRST_LINES,
  LAYOUTS_BUILT,
  MONTH_READY,
  LIST_DAYS,
  SLICE_LINES,
  STRIP_WEEKS,
} from "./agendaView";
import { dayKey } from "./plan";
import { i18n } from "./i18n.svelte";
import type { AgendaLine } from "./agenda";

afterEach(() => {
  i18n.choice = "en";
});

/** Monday 14 December 2026, 10:30. */
const NOW = new Date(2026, 11, 14, 10, 30);
const day = (m: number, d: number, h = 12, min = 0) => new Date(2026, m, d, h, min);
const line = (at: Date, extra: Partial<AgendaLine> = {}) => ({ at: at.getTime(), day: dayKey(at), key: `k${at.getTime()}`, ...extra }) as AgendaLine;

describe("days", () => {
  it("a day on is a day on, at noon, across the clocks' change and the year's end", () => {
    expect(addDays(day(2, 28), 1).getDate()).toBe(29);
    expect(addDays(day(2, 28), 1).getHours()).toBe(12);
    expect(dayKey(addDays(day(11, 31), 1))).toBe("2027-01-01");
    expect(daysBetween(day(2, 28, 23), day(2, 30, 1))).toBe(2);
    expect(daysBetween(day(11, 14), day(11, 7))).toBe(-7);
  });
});

describe("the strip", () => {
  it("opens on the week before the picked day's, from its Monday", () => {
    const first = stripStart(day(11, 16));
    expect(dayKey(first)).toBe("2026-12-07");
    expect(first.getDay()).toBe(1);
    const days = stripDays(first, STRIP_WEEKS);
    expect(days).toHaveLength(63);
    expect(dayKey(days[0])).toBe("2026-12-07");
    expect(dayKey(days[62])).toBe("2027-02-07");
  });

  it("knows its days, and its span for the counts", () => {
    const first = stripStart(day(11, 16));
    expect(inStrip(first, 9, day(11, 7))).toBe(true);
    expect(inStrip(first, 9, day(11, 6))).toBe(false);
    expect(inStrip(first, 9, new Date(2027, 1, 7, 23))).toBe(true);
    expect(inStrip(first, 9, new Date(2027, 1, 8))).toBe(false);
    const r = stripRange(first, 1);
    expect(r.start).toBe(new Date(2026, 11, 7).getTime());
    expect(r.end).toBe(new Date(2026, 11, 14).getTime());
  });

  it("names weekdays in two letters and a month's first day by its month, in both languages", () => {
    expect([dayInitials(day(11, 14)), dayInitials(day(11, 17)), dayInitials(day(11, 20))]).toEqual(["Mo", "Th", "Su"]);
    expect(monthTag(new Date(2027, 0, 1, 12))).toBe("Jan");
    i18n.choice = "fr";
    expect([dayInitials(day(11, 14)), dayInitials(day(11, 17)), dayInitials(day(11, 20))]).toEqual(["Lu", "Je", "Di"]);
    expect(monthTag(new Date(2027, 0, 1, 12))).toBe("Janv.");
  });
});

describe("the list", () => {
  it("shows the picked day and the 30 after it", () => {
    const r = listRange(day(11, 14));
    expect(r.start).toBe(new Date(2026, 11, 14).getTime());
    expect(r.end).toBe(new Date(2027, 0, 14).getTime());
    expect(listRange(day(11, 14), 1).end).toBe(new Date(2027, 1, 13).getTime());
    expect(LIST_DAYS).toBe(31);
  });

  it("leaves out the days with nothing, but today and the day picked", () => {
    const byDay = new Map([
      ["2026-12-16", [line(day(11, 16, 9))]],
      ["2026-12-20", [line(day(11, 20, 9)), line(day(11, 20, 10))]],
    ]);
    // (Picked on Tuesday 15: today, the 14th, is before the list.)
    let days = listDays(byDay, day(11, 15), 31, NOW, day(11, 15));
    expect(days.map((d) => d.key)).toEqual(["2026-12-15", "2026-12-16", "2026-12-20"]);
    expect(days[0].lines).toEqual([]);
    expect(days[2].lines).toHaveLength(2);
    // (Picked today: today once.)
    days = listDays(byDay, day(11, 14), 31, NOW, day(11, 14));
    expect(days.map((d) => d.key)).toEqual(["2026-12-14", "2026-12-16", "2026-12-20"]);
    // (Picked before today: both.)
    days = listDays(byDay, day(11, 12), 5, NOW, day(11, 12));
    expect(days.map((d) => d.key)).toEqual(["2026-12-12", "2026-12-14", "2026-12-16"]);
  });

  it("puts now before the first line still to come", () => {
    const lines = [line(day(11, 14, 7, 30)), line(day(11, 14, 10, 30)), line(day(11, 14, 11))];
    expect(nowAt(lines, NOW.getTime())).toBe(2);
    expect(nowAt(lines, day(11, 14, 6).getTime())).toBe(0);
    expect(nowAt(lines, day(11, 14, 23).getTime())).toBe(3);
    expect(nowAt([], NOW.getTime())).toBe(0);
  });
});

describe("drawn a slice at a time", () => {
  const days = (...counts: number[]) => counts.map((n, i) => ({ key: `d${i}`, day: day(11, i + 1), lines: Array.from({ length: n }, (_, k) => line(day(11, i + 1, 9, k))) }));
  it("the first slice: the days up to a screen's lines (a day's head counts one), then a few more each frame", () => {
    const d = days(3, 5, 0, 7, 2, 9, 4);
    // (4 + 6 + 1 + 8 = 19 ≥ 16.)
    expect(FIRST_LINES).toBe(16);
    expect(sliceEnd(d, 0, FIRST_LINES)).toBe(4);
    // (3 + 10 = 13 ≥ 12.)
    expect(sliceEnd(d, 4, SLICE_LINES)).toBe(6);
    expect(sliceEnd(d, 6, SLICE_LINES)).toBe(7);
    expect(sliceEnd(d, 7, SLICE_LINES)).toBe(7);
  });
  it("always a day at least, however full; none left: where it is", () => {
    expect(sliceEnd(days(40, 1), 0, 12)).toBe(1);
    expect(sliceEnd([], 0, 12)).toBe(0);
  });
});

describe("lines kept as they were", () => {
  const item = { id: 1 } as AgendaLine["item"];
  const a = line(day(11, 14, 9), { key: "i1", item, late: false, done: false });
  const b = line(day(11, 14, 11), { key: "i2", item, late: false, done: false });
  it("nothing changed (the clock's tick): the same list, the same lines", () => {
    const was = [a, b];
    const now = keepLines(was, [{ ...a }, { ...b }]);
    expect(now).toBe(was);
  });
  it("one line changed: a new list, the others kept as they were", () => {
    const was = [a, b];
    const now = keepLines(was, [{ ...a, late: true }, { ...b }]);
    expect(now).not.toBe(was);
    expect(now[0]).not.toBe(a);
    expect(now[0].late).toBe(true);
    expect(now[1]).toBe(b);
  });
  it("a line gone, or a new one: the list follows", () => {
    expect(keepLines([a, b], [{ ...b }])).toEqual([b]);
    expect(keepLines([a, b], [{ ...b }])[0]).toBe(b);
    const c = line(day(11, 15, 8), { key: "i3", item });
    expect(keepLines([a], [{ ...a }, c])).toEqual([a, c]);
    expect(keepLines([], [a])[0]).toBe(a);
  });
});

describe("where the lines live, read again only when it may have changed", () => {
  const places: never[] = [];
  const notes: never[] = [];
  const inboxIds = new Set<number>();
  const src = { view: "all" as const, places, notes, inboxIds };
  it("the same space, places, Inboxes and notes (an opening, the clock): the same source as before", () => {
    expect(keepPathSource(src, { ...src })).toBe(src);
    expect(keepPathSource(null, src)).toBe(src);
  });
  it("one of them changed: the new one", () => {
    for (const k of [{ view: "work" as const }, { places: [] as never[] }, { notes: [] as never[] }, { inboxIds: new Set<number>() }]) {
      const now = { ...src, ...k };
      expect(keepPathSource(src, now)).toBe(now);
    }
  });
});

describe("names of days", () => {
  it("today, tomorrow and yesterday by name, the date in full; other days their weekday", () => {
    expect(dayHead(day(11, 14), NOW)).toEqual({ name: "Today", date: "Monday 14 December" });
    expect(dayHead(day(11, 15), NOW)).toEqual({ name: "Tomorrow", date: "Tuesday 15 December" });
    expect(dayHead(day(11, 13), NOW)).toEqual({ name: "Yesterday", date: "Sunday 13 December" });
    expect(dayHead(day(11, 17), NOW)).toEqual({ name: "Thursday", date: "17 December" });
    // (Half a year away: with its year.)
    expect(dayHead(new Date(2027, 6, 1, 12), NOW).date).toBe("1 Jul 2027");
    i18n.choice = "fr";
    expect(dayHead(day(11, 14), NOW)).toEqual({ name: "Aujourd’hui", date: "Lundi 14 décembre" });
    expect(dayHead(day(11, 17), NOW)).toEqual({ name: "Jeudi", date: "17 décembre" });
  });

  it("a late line's day: yesterday, a weekday and date within the week, else the date", () => {
    expect(lateDay(day(11, 14, 9).getTime(), NOW)).toBe("Today");
    expect(lateDay(day(11, 13, 20).getTime(), NOW)).toBe("Yesterday");
    expect(lateDay(day(11, 9, 17).getTime(), NOW)).toBe("Wed 9");
    expect(lateDay(day(10, 24, 9).getTime(), NOW)).toBe("24 Nov");
    expect(lateDay(new Date(2026, 0, 5, 9).getTime(), NOW)).toBe("5 Jan 2026");
    i18n.choice = "fr";
    expect(lateDay(day(11, 13, 20).getTime(), NOW)).toBe("Hier");
    expect(lateDay(day(11, 9, 17).getTime(), NOW)).toBe("Mer. 9");
  });
});

describe("a line's checkbox", () => {
  it("ticks a line of its own and a repeat's time now; never a drawn time, a past one, one waiting or a paused step", () => {
    expect(boxState({ occurrence: "one", paused: false })).toBe("tick");
    expect(boxState({ occurrence: "live", paused: false })).toBe("tick");
    expect(boxState({ occurrence: "later", paused: false })).toBe("later");
    expect(boxState({ occurrence: "past", paused: false })).toBe("past");
    expect(boxState({ occurrence: "waiting", paused: false })).toBe("waiting");
    expect(boxState({ occurrence: "one", paused: true })).toBe("paused");
  });
});

it("offers Agenda and Week, then Month once it is built (Calendar K4)", () => {
  expect(LAYOUTS_BUILT).toEqual(MONTH_READY ? ["agenda", "week", "month"] : ["agenda", "week"]);
});

describe("wide: the days on cards, side by side", () => {
  it("three columns from 1000 px, two from 680, else the list", () => {
    expect([columnsFor(1382, 1), columnsFor(1000, 1), columnsFor(999, 1), columnsFor(680, 1), columnsFor(679, 1), columnsFor(380, 1)]).toEqual([3, 3, 2, 2, 1, 1]);
  });

  it("back down only 16 px under a step (a width on the edge never flickers)", () => {
    expect([columnsFor(990, 3), columnsFor(985, 3), columnsFor(984, 3), columnsFor(983, 3)]).toEqual([3, 3, 3, 2]);
    expect([columnsFor(670, 2), columnsFor(664, 2), columnsFor(663, 2)]).toEqual([2, 2, 1]);
    // (From three straight to the list, and up again at the step itself.)
    expect([columnsFor(500, 3), columnsFor(990, 2), columnsFor(670, 1)]).toEqual([1, 2, 1]);
  });

  it("on the board's own width (its column, not the Calendar's 58 px narrower inside it), the notes' size counted", () => {
    // (The plan's checks: a 1000 px board is three columns, 720 two, 680 two, under that the list.)
    expect([boardColumns(1000, 1, 1), boardColumns(720, 1, 1), boardColumns(680, 1, 1), boardColumns(679, 1, 1)]).toEqual([3, 2, 2, 1]);
    // (Large notes: a 1000 px board is 800 px of notes, two columns; 1250 is three again.)
    expect([boardColumns(1000, 1.25, 1), boardColumns(1250, 1.25, 1), boardColumns(850, 1.25, 1)]).toEqual([2, 3, 2]);
    expect(boardColumns(0, 1, 3)).toBe(3);
  });

  it("the columns' wait starts again on a new width only, never on a change of height alone", () => {
    const seen = new Map<string, number>();
    // (First sight: a width.)
    expect(newWidth(seen, [["board", 1084], ["calendar", 1026]])).toBe(true);
    // (The board easing its height after a resize: the same widths, give or take a rounding.)
    expect(newWidth(seen, [["board", 1084]])).toBe(false);
    expect(newWidth(seen, [["board", 1084.4], ["calendar", 1025.7]])).toBe(false);
    // (Narrower or wider: a new width, then the same again is none.)
    expect(newWidth(seen, [["board", 744]])).toBe(true);
    expect(newWidth(seen, [["board", 744]])).toBe(false);
    expect(newWidth(seen, [["calendar", 686]])).toBe(true);
  });

  it("the \"n late\" actions: the mouse arms them after resting, a finger or a pen at its first press", () => {
    expect([armBy("enter", "mouse"), armBy("leave", "mouse"), armBy("down", "mouse")]).toEqual(["later", "off", null]);
    // (Touch: no hover; its lift is a leave, which never disarms.)
    expect([armBy("enter", "touch"), armBy("leave", "touch"), armBy("down", "touch")]).toEqual([null, null, "now"]);
    expect([armBy("enter", "pen"), armBy("leave", "pen"), armBy("down", "pen")]).toEqual([null, null, "now"]);
  });

  it("a width of 0 (out of sight, not laid out) keeps what it has", () => {
    expect([columnsFor(0, 3), columnsFor(0, 1)]).toEqual([3, 1]);
  });

  it("on three columns, the day before the picked one first (at its left), kept even with nothing", () => {
    expect(dayKey(firstShown(day(11, 16), 3))).toBe("2026-12-15");
    expect(dayKey(firstShown(day(11, 16), 2))).toBe("2026-12-16");
    expect(dayKey(firstShown(day(11, 16), 1))).toBe("2026-12-16");
    const byDay = new Map([["2026-12-18", [line(day(11, 18, 9))]]]);
    expect(listDays(byDay, day(11, 15), 5, NOW, day(11, 16), true).map((d) => d.key)).toEqual(["2026-12-15", "2026-12-16", "2026-12-18"]);
    expect(listDays(byDay, day(11, 15), 5, NOW, day(11, 16)).map((d) => d.key)).toEqual(["2026-12-16", "2026-12-18"]);
  });

  it("the k-th day in column k mod the columns, under the one before it there", () => {
    const keys = ["mo", "tu", "we", "th", "fr", "sa", "su"];
    const h = new Map([
      ["mo", 100],
      ["tu", 200],
      ["we", 50],
      ["th", 80],
    ]);
    const p = placeCards(keys, h, 3, 300, 16, 150);
    expect([...p.at.entries()].map(([k, v]) => `${k} ${v.x},${v.y}`)).toEqual(["mo 0,0", "tu 316,0", "we 632,0", "th 0,116", "fr 316,216", "sa 632,66", "su 0,212"]);
    // (The tallest column: tu 200 + gap + fr's guess 150.)
    expect(p.height).toBe(366);
    const two = placeCards(keys.slice(0, 3), h, 2, 400, 16);
    expect([...two.at.values()]).toEqual([
      { x: 0, y: 0 },
      { x: 416, y: 0 },
      { x: 0, y: 116 },
    ]);
    expect(placeCards([], h, 3, 300, 16).height).toBe(0);
  });

  it("another day picked among those drawn: they stay, a slice of the new ones comes", () => {
    const d = (k: string, n = 3) => ({ key: k, day: NOW, lines: Array.from({ length: n }, () => ({}) as AgendaLine) });
    const days = [d("15"), d("16"), d("17"), d("18"), d("19"), d("20"), d("21")];
    expect(keptLead(days, new Set(["14", "15", "16", "17"]), 8)).toBe(5);
    expect(keptLead(days, new Set(days.map((x) => x.key)), 8)).toBe(7);
    // (A day new among them, the picked one empty before: from there.)
    expect(keptLead(days, new Set(["15", "17", "18"]), 4)).toBe(2);
  });
});

describe("days kept as they were", () => {
  it("a day with the same lines is the same object; one whose lines changed is the new one", () => {
    const a = line(day(11, 15, 9));
    const b = line(day(11, 16, 9));
    const was = [
      { key: "2026-12-15", day: day(11, 15), lines: [a] },
      { key: "2026-12-16", day: day(11, 16), lines: [b] },
    ];
    const now = [
      { key: "2026-12-15", day: day(11, 15), lines: [a] },
      { key: "2026-12-16", day: day(11, 16), lines: [b, line(day(11, 16, 10))] },
      { key: "2026-12-17", day: day(11, 17), lines: [] },
    ];
    const kept = keepDays(was, now);
    expect(kept[0]).toBe(was[0]);
    expect(kept[1]).toBe(now[1]);
    expect(kept[2]).toBe(now[2]);
    expect(keepDays([], now)).toBe(now);
  });
});

describe("a late line moved", () => {
  const hm = (ms: number) => {
    const d = new Date(ms);
    return `${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  it("Today: at its own hour when that is still ahead, else the next whole hour", () => {
    expect(hm(lateTo(day(11, 11, 16, 30).getTime(), NOW, "today"))).toBe("14 16:30");
    expect(hm(lateTo(day(11, 9, 9, 15).getTime(), NOW, "today"))).toBe("14 11:00");
    expect(hm(lateTo(day(11, 14, 10, 18).getTime(), NOW, "today"))).toBe("14 11:00");
    // (In the day's last hour: 23:59.)
    expect(hm(lateTo(day(11, 13, 20).getTime(), day(11, 14, 23, 20), "today"))).toBe("14 23:59");
  });

  it("Tomorrow: at its own hour, whatever the time now", () => {
    expect(hm(lateTo(day(11, 9, 9, 15).getTime(), NOW, "tomorrow"))).toBe("15 09:15");
    expect(hm(lateTo(day(11, 13, 23, 45).getTime(), NOW, "tomorrow"))).toBe("15 23:45");
  });
});
