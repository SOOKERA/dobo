// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar fix F7 (the When card, the drop and "+ Add"): the rules behind them, in plain
// functions. A line dropped between two lines close together lands strictly between them; the
// carried slip and the one waiting on a day stay whole inside the panel; the card opens over the
// panel when the board is too short for it; a line moved out of sight is said; "+ Add"'s chip in a
// Week's column; a custom rhythm picked again.
import { describe, expect, it } from "vitest";
import { dropAmongHm } from "./agenda";
import { cardRoom, chipWhen, heldX, inRoom, rhythmPick, slipFit, tooShort } from "./dayDrop";

const NOW = new Date(2026, 11, 14, 10, 30);
const FRI = new Date(2026, 11, 18, 12);
const time = (h: number, m = 0, d = FRI) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();

describe("a line dropped between two lines (when L4)", () => {
  it("under half an hour apart: on the 5 minutes before halfway, never on the next line's time", () => {
    expect(dropAmongHm(FRI, time(9, 15), time(9, 30), NOW)).toBe("09:20");
    expect(dropAmongHm(FRI, time(9, 0), time(9, 20), NOW)).toBe("09:10");
    expect(dropAmongHm(FRI, time(9, 10), time(9, 35), NOW)).toBe("09:20");
  });
  it("closer still: the minute between them; none between: the first one's time", () => {
    expect(dropAmongHm(FRI, time(9, 0), time(9, 4), NOW)).toBe("09:02");
    expect(dropAmongHm(FRI, time(9, 0), time(9, 2), NOW)).toBe("09:01");
    expect(dropAmongHm(FRI, time(9, 0), time(9, 1), NOW)).toBe("09:00");
    expect(dropAmongHm(FRI, time(9, 0), time(9, 0), NOW)).toBe("09:00");
  });
  it("half an hour apart and more: halfway on the quarter hour, as before", () => {
    expect(dropAmongHm(FRI, time(9, 0), time(9, 30), NOW)).toBe("09:15");
    expect(dropAmongHm(FRI, time(9, 0), time(9, 45), NOW)).toBe("09:30");
    expect(dropAmongHm(FRI, time(11), time(15), NOW)).toBe("13:00");
  });
  it("whatever their order", () => {
    expect(dropAmongHm(FRI, time(9, 30), time(9, 15), NOW)).toBe("09:20");
  });
});

describe("the carried slip inside the panel (when L3)", () => {
  // A docked panel from 12 to 408 px.
  const L = 12;
  const R = 408;
  it("on the pointer's right, narrowed to the room there when its words need more", () => {
    // 408 - 8 - 2 - (200 + 14) = 184
    expect(slipFit(200, 260, false, L, R)).toBe(184);
    expect(slipFit(200, 150, false, L, R)).toBeNull();
  });
  it("on its left, to the room on the left", () => {
    // 300 - 14 - 8 - 12 = 266: room enough
    expect(slipFit(300, 260, true, L, R)).toBeNull();
    // 220 - 14 - 8 - 12 = 186
    expect(slipFit(220, 260, true, L, R)).toBe(186);
  });
  it("never under 80 px, at the panel's very edge", () => {
    expect(slipFit(390, 260, false, L, R)).toBe(80);
  });
  it("waiting on a day: never past the panel's right edge, nor its left", () => {
    // 408 - 8 - 14 - 260 = 126
    expect(heldX(200, 260, L, R)).toBe(126);
    expect(heldX(100, 260, L, R)).toBe(100);
    expect(heldX(-20, 120, L, R)).toBe(L - 14 + 4);
    // (Too narrow for both: its left edge wins.)
    expect(heldX(50, 600, L, R)).toBe(L - 14 + 4);
  });
});

describe("the When card in a short board (when M1)", () => {
  const room = { left: 0, top: 500, right: 400, bottom: 840 };
  it("opens over the panel when the board can't hold it whole, its 8 px edges kept", () => {
    expect(tooShort(392, room, 1)).toBe(true);
    expect(tooShort(324, room, 1)).toBe(false);
    expect(tooShort(325, room, 1)).toBe(true);
  });
  it("at the notes' size: its own pixels against the room's", () => {
    expect(tooShort(300, room, 1.15)).toBe(true);
    expect(tooShort(300, room, 0.9)).toBe(false);
  });
});

describe("a line moved out of sight is said (when L6)", () => {
  const room = { top: 300, bottom: 880 };
  it("shows: whole in the board's room", () => {
    expect(inRoom({ top: 400, bottom: 420, height: 20 }, room)).toBe(true);
    expect(inRoom({ top: 299, bottom: 319, height: 20 }, room)).toBe(true);
  });
  it("under the fold, under the board's top, or not drawn: not in sight", () => {
    expect(inRoom({ top: 870, bottom: 890, height: 20 }, room)).toBe(false);
    expect(inRoom({ top: 260, bottom: 280, height: 20 }, room)).toBe(false);
    expect(inRoom({ top: 0, bottom: 0, height: 0 }, room)).toBe(false);
  });
});

describe("“+ Add”'s chip (week-month M5)", () => {
  const thu = new Date(2026, 11, 17, 12);
  it("in a Week's column, on its own day: the time alone", () => {
    expect(chipWhen(new Date(2026, 11, 17, 15).getTime(), thu, true, NOW)).toBe("15:00");
  });
  it("another day typed there, or anywhere else: when, in full", () => {
    expect(chipWhen(new Date(2026, 11, 18, 15).getTime(), thu, true, NOW)).toBe("Fri 15:00");
    expect(chipWhen(new Date(2026, 11, 17, 15).getTime(), thu, false, NOW)).toBe("Thu 15:00");
    expect(chipWhen(new Date(2026, 11, 15, 9).getTime(), thu, false, NOW)).toBe("Tomorrow 09:00");
  });
});

describe("a rhythm picked in the When card (when L7)", () => {
  const own = { preset: "custom" as const, every: 5, until: 30 } as never;
  it("a preset: that preset", () => {
    expect(rhythmPick("gentle", own, null)).toEqual({ preset: "gentle" });
  });
  it("custom again after another: its own minutes back", () => {
    expect(rhythmPick("custom", own, { preset: "gentle" })).toBe(own);
  });
  it("custom with none of its own: as it was", () => {
    expect(rhythmPick("custom", null, { preset: "normal" })).toEqual({ preset: "normal" });
  });
});

describe("the When card's room in a board (M1, speed)", () => {
  const b = { left: -10, top: 100, right: 1500, bottom: 900 };
  it("in a board: 4 px more under its top that stays and 8 px over its foot (with the card's 8 px edge, as keepInView wants: it never scrolls the board as it opens)", () => {
    expect(cardRoom(b, 4, 1440, 1000)).toEqual({ left: 0, top: 104, right: 1440, bottom: 892 });
    expect(cardRoom(b, 30, 1440, 1000).top).toBe(130);
  });
  it("over the panel: all of it, inside the window", () => {
    expect(cardRoom(b, null, 1440, 850)).toEqual({ left: 0, top: 100, right: 1440, bottom: 850 });
  });
});
