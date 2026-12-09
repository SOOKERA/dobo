// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K2b-a: the Calendar's keys as rules (calendarKeys.ts).
import { describe, expect, it } from "vitest";
import { calendarAct, firstFrom, keysFollowLayout, lineStep, monthOn, pickedScroll, popTakes, stepFrom, undoAct } from "./calendarKeys";
import type { CalendarLayout } from "./calendarSettings";

const press = (key: string, code = "", mods: Partial<Record<"ctrlKey" | "altKey" | "metaKey" | "shiftKey", boolean>> = {}) => ({ key, code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });
const all: readonly CalendarLayout[] = ["agenda", "week", "month"];
const at = (layout: CalendarLayout = "agenda", onLine = false, layouts = all) => ({ layout, layouts, onLine });

describe("the Calendar's keys", () => {
  it("← / → a day, ↑ / ↓ a line", () => {
    expect(calendarAct(press("ArrowLeft", "ArrowLeft"), at())).toEqual({ kind: "day", by: -1 });
    expect(calendarAct(press("ArrowRight", "ArrowRight"), at())).toEqual({ kind: "day", by: 1 });
    expect(calendarAct(press("ArrowUp", "ArrowUp"), at())).toEqual({ kind: "line", by: -1 });
    expect(calendarAct(press("ArrowDown", "ArrowDown"), at())).toEqual({ kind: "line", by: 1 });
  });
  it("Page Up / Down: a week in Agenda and Week, a month in Month", () => {
    expect(calendarAct(press("PageDown", "PageDown"), at("agenda"))).toEqual({ kind: "week", by: 1 });
    expect(calendarAct(press("PageUp", "PageUp"), at("week"))).toEqual({ kind: "week", by: -1 });
    expect(calendarAct(press("PageDown", "PageDown"), at("month"))).toEqual({ kind: "month", by: 1 });
    expect(calendarAct(press("PageUp", "PageUp"), at("month"))).toEqual({ kind: "month", by: -1 });
  });
  it("T today, on any keyboard (a Russian layout's T key too)", () => {
    expect(calendarAct(press("t", "KeyT"), at())).toEqual({ kind: "today" });
    expect(calendarAct(press("е", "KeyT"), at())).toEqual({ kind: "today" });
    expect(calendarAct(press("T", "KeyT", { shiftKey: true }), at())).toBeNull();
  });
  it("1 / 2 / 3 by the key's place (AZERTY types & é \"), only the layouts there are", () => {
    expect(calendarAct(press("&", "Digit1"), at())).toEqual({ kind: "layout", layout: "agenda" });
    expect(calendarAct(press("é", "Digit2"), at())).toEqual({ kind: "layout", layout: "week" });
    expect(calendarAct(press("3", "Numpad3"), at())).toEqual({ kind: "layout", layout: "month" });
    expect(calendarAct(press("é", "Digit2"), at("agenda", false, ["agenda"]))).toBeNull();
    expect(calendarAct(press("4", "Digit4"), at())).toBeNull();
  });
  it("Enter edits and Del deletes only with the keyboard on a line", () => {
    expect(calendarAct(press("Enter", "Enter"), at("agenda", true))).toEqual({ kind: "edit" });
    expect(calendarAct(press("Delete", "Delete"), at("agenda", true))).toEqual({ kind: "delete" });
    expect(calendarAct(press("Enter", "Enter"), at())).toBeNull();
    expect(calendarAct(press("Delete", "Delete"), at())).toBeNull();
    // (Space is the box's own: it ticks.)
    expect(calendarAct(press(" ", "Space"), at("agenda", true))).toBeNull();
  });
  it("never with Ctrl, Alt, Win or Shift (Ctrl+Z, Alt+← Back, Shift+F10 the menu)", () => {
    for (const m of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }]) {
      expect(calendarAct(press("ArrowLeft", "ArrowLeft", m), at())).toBeNull();
      expect(calendarAct(press("PageDown", "PageDown", m), at())).toBeNull();
      expect(calendarAct(press("t", "KeyT", m), at())).toBeNull();
    }
    expect(calendarAct(press("F10", "F10", { shiftKey: true }), at("agenda", true))).toBeNull();
    expect(calendarAct(press("Backspace", "Backspace"), at("agenda", true))).toBeNull();
    expect(calendarAct(press("Home", "Home"), at())).toBeNull();
  });
});

describe("a month on or back", () => {
  it("the same date, or the month's last day when it has fewer", () => {
    const d = (y: number, m: number, day: number) => new Date(y, m, day, 12).getTime();
    expect(monthOn(d(2026, 11, 14), 1).getTime()).toBe(d(2027, 0, 14));
    expect(monthOn(d(2027, 0, 31), 1).getTime()).toBe(d(2027, 1, 28));
    expect(monthOn(d(2028, 0, 31), 1).getTime()).toBe(d(2028, 1, 29));
    expect(monthOn(d(2026, 2, 31), -1).getTime()).toBe(d(2026, 1, 28));
    expect(monthOn(d(2026, 0, 15), -1).getTime()).toBe(d(2025, 11, 15));
    // (Its noon, whatever the time given.)
    expect(monthOn(new Date(2026, 9, 25, 2, 30), 1).getHours()).toBe(12);
  });
});

describe("from line to line", () => {
  it("down from the strip to the first; up past the first to the strip; the last stays the last", () => {
    expect(lineStep(-1, 5, 1)).toBe(0);
    expect(lineStep(-1, 5, -1)).toBe(-1);
    expect(lineStep(0, 5, -1)).toBe(-1);
    expect(lineStep(2, 5, 1)).toBe(3);
    expect(lineStep(4, 5, 1)).toBe(4);
    expect(lineStep(-1, 0, 1)).toBe(-1);
  });
});

// Full-audit fix F2.
describe("the bar's \"n late\" list (agenda M4)", () => {
  it("takes its lines' keys (↑ / ↓, Enter edits, Del), never a day's, a layout's or Today", () => {
    const on = at("agenda", true);
    for (const [key, code] of [["ArrowUp", "ArrowUp"], ["ArrowDown", "ArrowDown"], ["Enter", "Enter"], ["Delete", "Delete"]]) expect(popTakes(calendarAct(press(key, code), on)!), key).toBe(true);
    for (const [key, code] of [["ArrowLeft", "ArrowLeft"], ["ArrowRight", "ArrowRight"], ["PageDown", "PageDown"], ["t", "KeyT"], ["2", "Digit2"]]) expect(popTakes(calendarAct(press(key, code), on)!), key).toBe(false);
  });
});

describe("down from the strip (the owner's call)", () => {
  it("to the first line of the day picked, past the Late lines and the days before it (three columns)", () => {
    const days = [null, null, "2026-12-15", "2026-12-15", "2026-12-16", "2026-12-17"];
    expect(firstFrom(days, "2026-12-16")).toBe(4);
    expect(firstFrom(days, "2026-12-15")).toBe(2);
  });
  it("a day without lines: the first after it; none after: none (the first of all then)", () => {
    expect(firstFrom([null, "2026-12-14", "2026-12-18"], "2026-12-16")).toBe(2);
    expect(firstFrom([null, "2026-12-14"], "2026-12-16")).toBe(-1);
    expect(firstFrom([], "2026-12-16")).toBe(-1);
  });
});

describe("1 / 2 / 3 with the keyboard in the Calendar (agenda M1, week-month M4)", () => {
  it("in the layout that goes, the keyboard follows to the one that comes", () => {
    expect(keysFollowLayout("agenda", "week", "pane")).toBe(true);
    expect(keysFollowLayout("month", "agenda", "pane")).toBe(true);
  });
  it("on the strip: only when the Month folds it away", () => {
    expect(keysFollowLayout("agenda", "month", "strip")).toBe(true);
    expect(keysFollowLayout("agenda", "week", "strip")).toBe(false);
  });
  it("the same layout again, or the keyboard elsewhere (the bar): it stays", () => {
    expect(keysFollowLayout("agenda", "agenda", "pane")).toBe(false);
    expect(keysFollowLayout("agenda", "week", "other")).toBe(false);
  });
});

describe("the day picked brought into sight (agenda M3)", () => {
  it("in sight already (its top at or below the view's): nothing moves", () => {
    expect(pickedScroll(600, 300, 360, 600)).toBeNull();
    expect(pickedScroll(900, 300, 360, 600)).toBeNull();
  });
  it("above the view, and its top and a few lines fit from the board's top: to the top (the month's row and the strip with it)", () => {
    expect(pickedScroll(150, 400, 700, 2500)).toBe(0);
  });
  it("above the view, too far down for that (a long Late card before it): to its own top", () => {
    expect(pickedScroll(567, 400, 360, 2500)).toBe(567);
  });
});

describe("Undo / Redo on a line (agenda M2: the keyboard kept in the Calendar)", () => {
  it("Ctrl+Z undoes; Ctrl+Y and Ctrl+Shift+Z redo, by the letter as the app reads it (AZERTY: its Z is at KeyW)", () => {
    expect(undoAct(press("z", "KeyZ", { ctrlKey: true }))).toBe("undo");
    expect(undoAct(press("z", "KeyW", { ctrlKey: true }))).toBe("undo");
    expect(undoAct(press("y", "KeyY", { ctrlKey: true }))).toBe("redo");
    expect(undoAct(press("Z", "KeyZ", { ctrlKey: true, shiftKey: true }))).toBe("redo");
  });
  it("never without Ctrl, nor with Alt, nor another letter", () => {
    expect(undoAct(press("z", "KeyZ"))).toBeNull();
    expect(undoAct(press("z", "KeyZ", { ctrlKey: true, altKey: true }))).toBeNull();
    expect(undoAct(press("x", "KeyX", { ctrlKey: true }))).toBeNull();
  });
});

describe("the day ← / → and Page Up / Down step from (week-month L7)", () => {
  const picked = new Date(2026, 11, 7, 12).getTime();
  it("the day of the line or day the keyboard is on, at noon", () => {
    const d = stepFrom("2026-12-16", picked) as Date;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 16, 12]);
  });
  it("on no day (a Late line, the page) or a key it can't read: the day picked", () => {
    expect(stepFrom(null, picked)).toBe(picked);
    expect(stepFrom(undefined, picked)).toBe(picked);
    expect(stepFrom("", picked)).toBe(picked);
  });
});
