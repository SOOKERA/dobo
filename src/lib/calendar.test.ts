// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The When calendar (a task's menu › its time beside When) and the month it shares with a
// repeating task's History: its weeks, where the keyboard goes from a day, how far back it goes,
// the time a day and an hour picked mean (the nights the clocks change too), and Set: the same
// one Undo step as a time typed in the menu.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WEEK_ORDER, dayLabel, defaultHm, firstMonth, hmOf, keepFrom, monthAt, monthGrid, monthIndex, monthTitle, moveDay, noonOf, pickedAt, sameDay, startOf } from "./calendar";
import { monthGrid as historyGrid } from "./doneLog";
import { i18n } from "./i18n.svelte";

const ymd = (d: Date | null) => (d ? [d.getFullYear(), d.getMonth() + 1, d.getDate()] : null);

describe("a month of days", () => {
  it("is the History's own month: Monday first, whole weeks, each day at noon", () => {
    expect(historyGrid).toBe(monthGrid);
    // December 2026 starts on a Tuesday and ends on a Thursday: 5 weeks.
    const g = monthGrid(2026, 11);
    expect(g.length).toBe(5);
    expect(g[0][0]).toBeNull();
    expect(ymd(g[0][1])).toEqual([2026, 12, 1]);
    expect(g[0][1]!.getHours()).toBe(12);
    expect(ymd(g[4][3])).toEqual([2026, 12, 31]);
    expect(g[4].slice(4)).toEqual([null, null, null]);
    // March 2027 starts on a Monday; August 2027 needs six weeks.
    expect(ymd(monthGrid(2027, 2)[0][0])).toEqual([2027, 3, 1]);
    expect(monthGrid(2027, 7).length).toBe(6);
    expect([...WEEK_ORDER]).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it("is named in the app's language, as are its days", () => {
    i18n.choice = "en";
    expect(monthTitle(monthIndex(new Date(2026, 11, 4)))).toBe("December 2026");
    expect(dayLabel(new Date(2026, 11, 4, 12))).toBe("Friday 4 December");
    i18n.choice = "fr";
    expect(monthTitle(monthIndex(new Date(2026, 11, 4)))).toBe("Décembre 2026");
    expect(dayLabel(new Date(2026, 11, 4, 12))).toBe("Vendredi 4 décembre");
    i18n.choice = "en";
  });

  it("numbers its months across the years both ways", () => {
    const i = monthIndex(new Date(2026, 0, 10));
    expect(monthAt(i)).toEqual({ year: 2026, month: 0 });
    expect(monthAt(i - 1)).toEqual({ year: 2025, month: 11 });
    expect(monthAt(i + 12)).toEqual({ year: 2027, month: 0 });
  });
});

describe("the keyboard on the days", () => {
  const fri = new Date(2026, 11, 4, 12);
  it("arrows a day or a week, on into the month before or after", () => {
    expect(ymd(moveDay(fri, "ArrowLeft"))).toEqual([2026, 12, 3]);
    expect(ymd(moveDay(fri, "ArrowRight"))).toEqual([2026, 12, 5]);
    expect(ymd(moveDay(fri, "ArrowUp"))).toEqual([2026, 11, 27]);
    expect(ymd(moveDay(fri, "ArrowDown"))).toEqual([2026, 12, 11]);
    expect(ymd(moveDay(new Date(2026, 11, 31, 12), "ArrowRight"))).toEqual([2027, 1, 1]);
    expect(moveDay(fri, "ArrowDown")!.getHours()).toBe(12);
  });
  it("Home and End: the week's Monday and Sunday, across a month's edge too", () => {
    expect(ymd(moveDay(fri, "Home"))).toEqual([2026, 11, 30]);
    expect(ymd(moveDay(fri, "End"))).toEqual([2026, 12, 6]);
    const mon = new Date(2026, 10, 30, 12);
    expect(ymd(moveDay(mon, "Home"))).toEqual([2026, 11, 30]);
    const sun = new Date(2026, 11, 6, 12);
    expect(ymd(moveDay(sun, "End"))).toEqual([2026, 12, 6]);
    expect(ymd(moveDay(sun, "Home"))).toEqual([2026, 11, 30]);
  });
  it("Page Up / Page Down: a month on the same day (the last, when shorter); Shift: a year", () => {
    expect(ymd(moveDay(fri, "PageDown"))).toEqual([2027, 1, 4]);
    expect(ymd(moveDay(fri, "PageUp"))).toEqual([2026, 11, 4]);
    expect(ymd(moveDay(new Date(2027, 0, 31, 12), "PageDown"))).toEqual([2027, 2, 28]);
    expect(ymd(moveDay(new Date(2028, 0, 31, 12), "PageDown"))).toEqual([2028, 2, 29]);
    expect(ymd(moveDay(new Date(2028, 1, 29, 12), "PageDown", true))).toEqual([2029, 2, 28]);
    expect(ymd(moveDay(fri, "PageUp", true))).toEqual([2025, 12, 4]);
  });
  it("other keys aren't its own", () => {
    expect(moveDay(fri, "Enter")).toBeNull();
    expect(moveDay(fri, "a")).toBeNull();
  });
});

describe("what it opens on, and how far back it goes", () => {
  const now = new Date(2026, 11, 1, 15, 20);
  it("a line with a time: its day and hour", () => {
    const due = new Date(2027, 1, 14, 18, 45).getTime();
    const s = startOf(due, now);
    expect(ymd(s.day)).toEqual([2027, 2, 14]);
    expect(sameDay(s.focus, s.day)).toBe(true);
    expect(s.time).toBe("18:45");
  });
  it("a line without: no day yet, today has the keyboard, no hour of its own", () => {
    const s = startOf(null, now);
    expect(s.day).toBeNull();
    expect(ymd(s.focus)).toEqual([2026, 12, 1]);
    expect(s.time).toBeNull();
  });
  it("its hour then: 09:00 as a day typed alone; today past 09:00, the next whole hour", () => {
    expect(defaultHm(null, now)).toBe("09:00");
    expect(defaultHm(new Date(2026, 11, 2, 12), now)).toBe("09:00");
    expect(defaultHm(new Date(2026, 10, 30, 12), now)).toBe("09:00");
    expect(defaultHm(new Date(2026, 11, 1, 12), now)).toBe("16:00");
    expect(defaultHm(new Date(2026, 11, 1, 12), new Date(2026, 11, 1, 8, 59))).toBe("09:00");
    expect(defaultHm(new Date(2026, 11, 1, 12), new Date(2026, 11, 1, 9, 0))).toBe("10:00");
    // (Its last hour: never the next day.)
    expect(defaultHm(new Date(2026, 11, 1, 12), new Date(2026, 11, 1, 23, 10))).toBe("23:59");
  });
  it("Page Up past the first month stops on its same day (its last, when shorter)", () => {
    const first = monthIndex(new Date(2025, 11, 1));
    expect(ymd(keepFrom(new Date(2025, 0, 20, 12), first))).toEqual([2025, 12, 20]);
    expect(ymd(keepFrom(new Date(2025, 10, 31 - 1, 12), monthIndex(new Date(2026, 1, 1))))).toEqual([2026, 2, 28]);
    const inside = new Date(2026, 0, 5, 12);
    expect(keepFrom(inside, first)).toBe(inside);
  });
  it("back a year, or to the line's own month when that is earlier", () => {
    expect(monthAt(firstMonth(now, null))).toEqual({ year: 2025, month: 11 });
    expect(monthAt(firstMonth(now, new Date(2026, 5, 1).getTime()))).toEqual({ year: 2025, month: 11 });
    expect(monthAt(firstMonth(now, new Date(2024, 2, 9).getTime()))).toEqual({ year: 2024, month: 2 });
  });
});

describe("the time a day and an hour mean", () => {
  it("that day at that hour, in this computer's time zone", () => {
    const at = new Date(pickedAt(new Date(2026, 11, 24, 12), "07:05"));
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes(), at.getSeconds()]).toEqual([2026, 11, 24, 7, 5, 0]);
    expect(hmOf(at.getTime())).toBe("07:05");
    expect(sameDay(noonOf(at), new Date(2026, 11, 24, 12))).toBe(true);
  });

  // (Node's own: changing TZ changes the zone the dates below are made in.)
  describe("the nights the clocks change", () => {
    let tz: string | undefined;
    beforeAll(() => {
      tz = process.env.TZ;
    });
    afterAll(() => {
      if (tz == null) delete process.env.TZ;
      else process.env.TZ = tz;
    });
    const zones = [
      ["Europe/Paris", [2027, 2, 28], [2027, 9, 31], 2],
      ["America/New_York", [2027, 2, 14], [2027, 10, 7], 1],
    ] as const;
    it("an hour on either side keeps its time of day; an hour skipped is the one after; one that comes twice, its first", () => {
      for (const [zone, spring, autumn, again] of zones) {
        process.env.TZ = zone;
        for (const d of [spring, autumn]) {
          for (const hm of ["00:30", "09:00", "23:45"]) {
            const at = new Date(pickedAt(new Date(d[0], d[1], d[2], 12), hm));
            expect([at.getDate(), hmOf(at.getTime())], `${zone} ${d} ${hm}`).toEqual([d[2], hm]);
          }
        }
        const skipped = new Date(pickedAt(new Date(spring[0], spring[1], spring[2], 12), "02:30"));
        expect([skipped.getDate(), skipped.getHours(), skipped.getMinutes()], zone).toEqual([spring[2], 3, 30]);
        // (The hour the clocks go back over comes twice: the first, an hour before the second.)
        const twice = pickedAt(new Date(autumn[0], autumn[1], autumn[2], 12), `0${again}:30`);
        expect([new Date(twice).getHours(), new Date(twice + 3_600_000).getHours()], zone).toEqual([again, again]);
      }
    });
  });
});

declare const process: { env: Record<string, string | undefined> };

describe("Set", () => {
  /** Tuesday 1 December 2026 at 15:20. */
  const NOW = new Date(2026, 11, 1, 15, 20);
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives the line the day and time as one Undo step, exactly as the same time typed", async () => {
    const { testStore } = await import("./testStore");
    const { parseCapture } = await import("./capture");
    const { store } = await testStore();
    const past = () => (store.history as unknown as { past: { label: string }[] }).past;
    // A repeating task still to do, and a plain one: both follow the time alike.
    const lines = [store.items.find((i) => i.kind === "task" && i.repeat && i.done_at == null && !i.repeat.ticked), store.items.find((i) => i.kind === "task" && !i.repeat && i.done_at == null)];
    for (const line of lines) {
      expect(line).toBeTruthy();
      const typed = parseCapture("x friday 3pm", "task", store.now).due!.getTime();
      const picked = pickedAt(new Date(2026, 11, 4, 12), "15:00");
      expect(picked).toBe(typed);

      const steps = past().length;
      await store.setDue(line!, picked);
      expect(past().length).toBe(steps + 1);
      expect(past().at(-1)!.label).toBe("Time set");
      const byCalendar = store.items.find((i) => i.id === line!.id)!;
      expect(byCalendar.due_at).toBe(picked);
      // (A repeat keeps its pattern, at the new time.)
      if (line!.repeat) expect(byCalendar.repeat).toMatchObject({ freq: line!.repeat.freq, at: "15:00" });

      await store.history.undo();
      expect(store.items.find((i) => i.id === line!.id)!.due_at).toBe(line!.due_at);
      await store.setDue(store.items.find((i) => i.id === line!.id)!, typed);
      const byTyping = store.items.find((i) => i.id === line!.id)!;
      expect(byTyping).toEqual(byCalendar);
      await store.history.undo();
    }
  });
});
