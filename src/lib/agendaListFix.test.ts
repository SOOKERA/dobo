// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Full-audit fix F5: the Agenda's list kept as another day or filter is picked (only what is new
// made, a slice at a time), the Late list's lines coming back a slice at a time, and the strip
// opening with weeks enough either side for its width.
import { describe, expect, it } from "vitest";
import { drawnOf, keepDays, linesIn, listDays, sliceEnd, sliceNew, stripBack, stripPitch, stripSpan, stripStart, withTail, FIRST_LINES, LATE_FIRST, LATE_SLICE, SLICE_LINES, STRIP_WEEKS, type ListDay } from "./agendaView";
import { byDay, type AgendaLine } from "./agenda";
import { dayKey } from "./plan";

const day = (d: number, h = 12, min = 0) => new Date(2026, 11, d, h, min);
const line = (d: number, k: number, board = "main:work") => ({ at: day(d, 9, k).getTime(), day: dayKey(day(d)), key: `i${d}-${k}`, board }) as AgendaLine;
/** Days 1… with `counts[i]` lines each. */
const days = (counts: number[], first = 1): ListDay[] => counts.map((n, i) => ({ key: dayKey(day(first + i)), day: day(first + i), lines: Array.from({ length: n }, (_, k) => line(first + i, k)) }));

describe("the list kept as another day is picked (speed M4)", () => {
  it("a day two on: the days still shown cost nothing, only the two new ones are counted", () => {
    // (Days 1–10 drawn; picked two days on, the list is days 3–12.)
    const was = days([3, 5, 2, 4, 6, 1, 3, 2, 5, 4]);
    // (The lines kept as the same objects, as `keepLines` keeps them.)
    const now = keepDays(was, [...was.slice(2).map((d) => ({ ...d })), ...days([7, 9], 11)]);
    // (Kept as the same objects: drawn as they are.)
    expect(now[0]).toBe(was[2]);
    const had = drawnOf(was);
    // (Days 3–10 free; day 11: 1 + 7 = 8; day 12: 1 + 9 = 18 ≥ 16.)
    expect(sliceNew(now, 0, FIRST_LINES, had)).toBe(10);
    // (Made again from nothing, as before: only a screen's worth at once.)
    expect(sliceEnd(now, 0, FIRST_LINES)).toBeLessThan(5);
  });
  it("a day far away: nothing kept, a screen's worth at once, as before", () => {
    const was = days([3, 5, 2]);
    const far = days([3, 5, 2, 4, 6, 1], 20);
    expect(sliceNew(far, 0, FIRST_LINES, drawnOf(was))).toBe(sliceEnd(far, 0, FIRST_LINES));
  });
  it("a day whose lines changed: only its new lines count, its head and the others stay", () => {
    const was = days([3, 2]);
    const now: ListDay[] = [{ ...was[0], lines: [...was[0].lines, line(1, 9)] }, was[1]];
    expect(sliceNew(now, 0, 1, drawnOf(was))).toBe(1);
    expect(sliceNew(now, 0, 2, drawnOf(was))).toBe(2);
  });
  it("always a day at least, and none left: where it is", () => {
    expect(sliceNew(days([40, 1]), 0, 12, drawnOf([]))).toBe(1);
    expect(sliceNew([], 0, 12, drawnOf([]))).toBe(0);
    expect(sliceNew(days([1, 1]), 2, 12, drawnOf([]))).toBe(2);
  });
});

describe("another filter drawn in place (words M7)", () => {
  // Two boards' lines over ten days; the filter keeps "main:work" only, then shows both again.
  const both = Array.from({ length: 10 }, (_, i) => [line(i + 1, 0, "main:work"), line(i + 1, 1, "p7"), line(i + 1, 2, "p7")]).flat();
  const shown = (lines: AgendaLine[]) => listDays(byDay(lines), day(1), 10, day(30), day(1));
  const all = shown(both);
  const work = keepDays(all, shown(both.filter((l) => l.board === "main:work")));

  it("a board left out: every line left is drawn already, so all the days at once (their rows kept)", () => {
    expect(sliceNew(work, 0, FIRST_LINES, drawnOf(all))).toBe(work.length);
  });
  it("a board shown again: its lines come a slice at a time, the days below as they were until then", () => {
    const back = keepDays(work, shown(both));
    const had = drawnOf(work);
    // (Each day: two new lines; 16 → 8 days at once.)
    const first = sliceNew(back, 0, FIRST_LINES, had);
    expect(first).toBe(8);
    const seen = withTail(back, first, work);
    expect(seen.map((d) => d.key)).toEqual(back.map((d) => d.key));
    expect(seen.slice(0, 8)).toEqual(back.slice(0, 8));
    // (The last two as they were drawn, with one line each.)
    expect(seen[8]).toBe(work[8]);
    expect(seen[9].lines).toHaveLength(1);
    // (The next frame: what is drawn now counts nothing.)
    expect(sliceNew(back, first, SLICE_LINES, drawnOf(seen))).toBe(10);
    expect(withTail(back, 10, work)).toBe(back);
  });
  it("the days drawn before that the new ones no longer have go as the slices pass them", () => {
    const a = days([1, 1, 1]);
    const b = [a[0], a[2]];
    expect(withTail(b, 1, a).map((d) => d.key)).toEqual([a[0].key, a[1].key, a[2].key]);
    expect(withTail(b, 2, a).map((d) => d.key)).toEqual([a[0].key, a[2].key]);
    expect(withTail(b, 1, [])).toEqual([a[0]]);
  });
});

describe("the Late list's lines, many at once (speed M9)", () => {
  const late = Array.from({ length: 100 }, (_, k) => line(1, k));
  it("those shown stay, the new ones come a slice at a time in their places", () => {
    const first = linesIn(late, new Set(), LATE_FIRST);
    expect(first).toEqual(late.slice(0, LATE_FIRST));
    const next = linesIn(late, new Set(first.map((l) => l.key)), LATE_SLICE);
    expect(next).toHaveLength(LATE_FIRST + LATE_SLICE);
    // (A line shown kept wherever it is, a new one among them in its place.)
    const had = new Set([late[50].key, late[51].key]);
    expect(linesIn(late, had, 2).map((l) => l.key)).toEqual([late[0].key, late[1].key, late[50].key, late[51].key]);
  });
  it("all of them shown: the same array (nothing drawn again)", () => {
    const few = late.slice(0, 5);
    expect(linesIn(few, new Set(), LATE_FIRST)).toBe(few);
    expect(linesIn(late, new Set(late.map((l) => l.key)), 0)).toBe(late);
  });
});

describe("the strip opens with weeks enough for its width (speed M7)", () => {
  it("a day's cell as the CSS has it: 32 to 46 px, and the 2 px between", () => {
    expect(stripPitch(380)).toBe(48);
    expect(stripPitch(1394)).toBe(48);
    // (Large notes in the smallest window: the cells close up to fit a week.)
    expect(stripPitch(259)).toBeCloseTo((259 - 26) / 7 + 2);
    expect(stripPitch(200)).toBe(34);
  });
  it("narrow: a week back and nine in all, as before; not laid out yet: the same", () => {
    expect(stripBack(380)).toBe(1);
    expect(stripSpan(380)).toBe(STRIP_WEEKS);
    expect(stripBack(0)).toBe(1);
    expect(stripSpan(0)).toBe(STRIP_WEEKS);
  });
  it("wide: its start more than half its width from its first day, its end the same from its last", () => {
    for (const w of [700, 1000, 1394, 2400, 3800]) {
      const week = 7 * stripPitch(w);
      const back = stripBack(w);
      const span = stripSpan(w);
      const shown = w - 2;
      // (Scrolled to the picked day's Monday: `back` weeks in, never within half its width.)
      expect(back * week).toBeGreaterThanOrEqual(shown / 2);
      // (Nor its end, a screen on.)
      expect((span - back) * week - shown).toBeGreaterThanOrEqual(shown / 2);
    }
    expect(stripBack(1394)).toBe(3);
    const first = stripStart(day(16), stripBack(1394));
    expect(dayKey(first)).toBe("2026-11-23");
    expect(first.getDay()).toBe(1);
  });
});
