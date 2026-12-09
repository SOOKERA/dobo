// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K3: the time a line carried onto a day is given there (on the day: its own time; among
// its lines: one that fits where it lands; never in the past today), and the time "+ Add on
// Thursday" gives the words typed. The clock: Monday 14 December 2026 at 10:30.
import { describe, expect, it } from "vitest";
import { addTime, cardSpot, dayOfKey, dropOn, dropWords, dueOnDay, overlaps, pastDay, type ZoneLine } from "./dayDrop";
import { parseCapture } from "./capture";
import { hmOf } from "./calendar";

const NOW = new Date(2026, 11, 14, 10, 30);
const THU = new Date(2026, 11, 17, 12);
const at = (d: Date, h: number, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
/** Lines 30 px high, one under the other from y = 100. */
const lines = (d: Date, ...hm: [number, number][]): ZoneLine[] => hm.map(([h, m], i) => ({ at: at(d, h, m), top: 100 + i * 30, bottom: 130 + i * 30 }));

describe("dropOn: a line dropped on a day", () => {
  it("on the day itself (its head, a strip day or Month cell, a day with nothing): its own time of day", () => {
    const old = at(new Date(2026, 11, 10), 14, 5);
    expect(dropOn(THU, { whole: true, lines: lines(THU, [9, 0]), y: 110, old }, NOW)).toEqual({ hm: "14:05", mark: null });
    expect(dropOn(THU, { head: true, lines: lines(THU, [9, 0]), y: 90, old }, NOW)).toEqual({ hm: "14:05", mark: null });
    expect(dropOn(THU, { lines: [], y: 90, old }, NOW)).toEqual({ hm: "14:05", mark: null });
  });

  it("a line without a time (an Inbox line): 09:00, today the next whole hour", () => {
    expect(dropOn(THU, { whole: true, lines: [], y: 0, old: null }, NOW).hm).toBe("09:00");
    expect(dropOn(NOW, { whole: true, lines: [], y: 0, old: null }, NOW).hm).toBe("11:00");
  });

  it("among its lines: above a 15:00 line 14:00, between 14:00 and 15:00 14:30, below the last an hour after it", () => {
    const ls = lines(THU, [14, 0], [15, 0]);
    expect(dropOn(THU, { lines: lines(THU, [15, 0]), y: 105, old: null }, NOW)).toEqual({ hm: "14:00", mark: 100 });
    expect(dropOn(THU, { lines: ls, y: 125, old: null }, NOW)).toEqual({ hm: "14:30", mark: 130 });
    expect(dropOn(THU, { lines: ls, y: 150, old: null }, NOW)).toEqual({ hm: "16:00", mark: 160 });
  });

  it("halfway is on the quarter hour, never outside the two lines, never on the next one's time", () => {
    expect(dropOn(THU, { lines: lines(THU, [9, 0], [10, 10]), y: 125, old: null }, NOW).hm).toBe("09:30");
    // (Fix F7, when L4: strictly between them.)
    expect(dropOn(THU, { lines: lines(THU, [14, 10], [14, 12]), y: 125, old: null }, NOW).hm).toBe("14:11");
  });

  it("an hour earlier never before 00:00; an hour later never past 23:45", () => {
    expect(dropOn(THU, { lines: lines(THU, [0, 30]), y: 101, old: null }, NOW).hm).toBe("00:00");
    expect(dropOn(THU, { lines: lines(THU, [23, 10]), y: 129, old: null }, NOW).hm).toBe("23:45");
  });

  it("never in the past today: a time already gone is the next whole hour", () => {
    expect(dropOn(NOW, { lines: lines(NOW, [11, 0]), y: 101, old: null }, NOW).hm).toBe("11:00");
    expect(dropOn(NOW, { whole: true, lines: [], y: 0, old: at(NOW, 8, 0) }, NOW).hm).toBe("11:00");
    // (Still ahead: kept.)
    expect(dropOn(NOW, { lines: lines(NOW, [9, 0], [15, 0]), y: 125, old: null }, NOW).hm).toBe("12:00");
  });

  it("a day gone by takes no drop", () => {
    expect(pastDay("2026-12-13", NOW)).toBe(true);
    expect(pastDay("2026-12-14", NOW)).toBe(false);
    expect(dayOfKey("2026-12-17").getTime()).toBe(THU.getTime());
  });

  it("the carried slip says when it would be", () => {
    expect(dropWords("2026-12-14", "11:00", NOW)).toMatch(/11:00/);
    expect(dropWords("2026-12-17", "14:30", NOW)).toMatch(/14:30/);
  });
});

describe("cardSpot: the When card beside what it is about", () => {
  const room = { left: 0, top: 100, right: 420, bottom: 900 };
  const card = { w: 300, h: 400 };
  it("under it, else above it, else beside it, whole in the room", () => {
    expect(cardSpot({ left: 40, top: 200, right: 200, bottom: 234 }, card, room)).toEqual({ x: 40, y: 244 });
    expect(cardSpot({ left: 40, top: 600, right: 200, bottom: 634 }, card, room)).toEqual({ x: 40, y: 190 });
    // (Near the right edge: moved in.)
    expect(cardSpot({ left: 300, top: 200, right: 400, bottom: 234 }, card, room).x).toBe(112);
    const wide = { left: 0, top: 100, right: 1400, bottom: 600 };
    expect(cardSpot({ left: 100, top: 300, right: 260, bottom: 334 }, card, wide)).toEqual({ x: 270, y: 192 });
  });
  it("no side with room: over it, whole in the room when it can be", () => {
    const short = { left: 0, top: 100, right: 420, bottom: 560 };
    const at = cardSpot({ left: 40, top: 300, right: 200, bottom: 334 }, card, short);
    expect(at.y + card.h).toBeLessThanOrEqual(552);
    expect(at.y).toBeGreaterThanOrEqual(108);
    expect(overlaps({ left: at.x, top: at.y, right: at.x + card.w, bottom: at.y + card.h }, { left: 40, top: 300, right: 200, bottom: 334 })).toBe(true);
  });
});

describe("dueOnDay: + Add on Thursday", () => {
  const due = (raw: string, day = THU) => {
    const got = dueOnDay(parseCapture(raw, "task", NOW), day, NOW, (ref) => parseCapture(raw, "task", ref));
    return got ? { at: new Date(got.due), repeat: got.repeat } : null;
  };

  it("an hour alone is that day's", () => {
    expect(due("Call Paul 3pm")!.at).toEqual(new Date(2026, 11, 17, 15, 0));
    expect(due("Appeler Paul à 15h")!.at).toEqual(new Date(2026, 11, 17, 15, 0));
  });

  it("a day typed wins (as typed)", () => {
    expect(due("Call Paul Friday 3pm")!.at).toEqual(new Date(2026, 11, 18, 15, 0));
    expect(due("Call Paul tomorrow")!.at).toEqual(new Date(2026, 11, 15, 9, 0));
  });

  it("today, an hour gone by is kept as typed (the person said that hour)", () => {
    expect(due("Call Paul 8am", NOW)!.at).toEqual(new Date(2026, 11, 14, 8, 0));
  });

  it("no time typed: none (the When card asks), which opens at 09:00, today the next whole hour", () => {
    expect(due("Call Paul")).toBeNull();
    expect(hmOf(addTime(THU, NOW))).toBe("09:00");
    expect(hmOf(addTime(NOW, NOW))).toBe("11:00");
    expect(hmOf(addTime(NOW, new Date(2026, 11, 14, 7, 20)))).toBe("09:00");
  });

  it("a repeat starts on that day", () => {
    const r = due("Water the plants every day 3pm")!;
    expect(r.at).toEqual(new Date(2026, 11, 17, 15, 0));
    expect(r.repeat?.freq).toBe("day");
    const w = due("Stand-up every week 9am")!;
    expect(w.at).toEqual(new Date(2026, 11, 17, 9, 0));
    expect(w.repeat?.days).toEqual([4]);
  });
});
