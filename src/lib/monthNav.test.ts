// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Month's days opened in the Agenda (calendarUi.svelte.ts `openDayInAgenda`): the day picked,
// the Agenda showing without being remembered as the layout used, and Back coming back to the
// Month on that day before it goes back to the board.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { layoutLast } from "./calendarSettings";
import { dayKey } from "./plan";

let s: Awaited<ReturnType<typeof testStore>>;
let ui: typeof import("./calendarUi.svelte");
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
  ui = await import("./calendarUi.svelte");
});

describe("a day of the Month opened in the Agenda", () => {
  it("shows the Agenda on that day; Back comes back to the Month, then to the board", async () => {
    const { store } = s;
    store.openCalendar();
    await store.setCalendarLayout("month");
    const day = new Date(2027, 0, 20, 9);
    ui.openDayInAgenda(day);
    expect(store.calendar.layout).toBe("agenda");
    expect(dayKey(store.calendarDay)).toBe("2027-01-20");
    expect(ui.calendarUi.backTo).toBe("month");
    // (Not remembered as the layout used: "Opens on: the last one used" stays the Month.)
    expect(layoutLast(store.settings)).toBe("month");
    ui.leaveCalendar();
    expect(store.calendar.open).toBe(true);
    expect(store.calendar.layout).toBe("month");
    expect(dayKey(store.calendarDay)).toBe("2027-01-20");
    expect(ui.calendarUi.backTo).toBe(null);
    ui.leaveCalendar();
    expect(store.calendar.open).toBe(false);
  });

  it("from the Agenda already, it only picks the day; Back goes to the board", () => {
    const { store } = s;
    store.openCalendar();
    store.calendar = { ...store.calendar, layout: "agenda" };
    ui.openDayInAgenda(new Date(2027, 1, 3, 12));
    expect(ui.calendarUi.backTo).toBe(null);
    expect(dayKey(store.calendarDay)).toBe("2027-02-03");
    ui.leaveCalendar();
    expect(store.calendar.open).toBe(false);
  });

  it("the header's button and Ctrl+Shift+A close it, not back to the Month (`shutCalendar`)", async () => {
    const { store } = s;
    store.openCalendar();
    await store.setCalendarLayout("month");
    ui.openDayInAgenda(new Date(2027, 0, 12, 12));
    expect(store.calendar.layout).toBe("agenda");
    ui.shutCalendar();
    expect(store.calendar.open).toBe(false);
    expect(ui.calendarUi.backTo).toBe(null);
  });

  it("another layout chosen meanwhile: Back goes to the board", async () => {
    const { store } = s;
    store.openCalendar();
    await store.setCalendarLayout("month");
    ui.openDayInAgenda(new Date(2027, 0, 5, 12));
    await store.setCalendarLayout("week");
    ui.leaveCalendar();
    expect(store.calendar.open).toBe(false);
    expect(ui.calendarUi.backTo).toBe(null);
  });
});

describe("what the Month and the strip show while they are out of sight", () => {
  it("the Month keeps its day while another layout moves on, and catches up as it shows; the strip keeps its own while the Month shows", async () => {
    const { store } = s;
    const { calendarUi } = ui;
    store.openCalendar();
    await store.setCalendarLayout("month");
    store.pickCalendarDay(new Date(2027, 2, 10, 12));
    expect(dayKey(calendarUi.dayOf("month"))).toBe("2027-03-10");
    // (The strip, folded away in the Month: as it was.)
    const strip = calendarUi.stripDay;
    store.pickCalendarDay(new Date(2027, 3, 2, 12));
    expect(calendarUi.stripDay).toBe(strip);
    // (Read as the Month reads it, showing.)
    expect(dayKey(calendarUi.dayOf("month"))).toBe("2027-04-02");
    await store.setCalendarLayout("agenda");
    expect(dayKey(calendarUi.stripDay)).toBe("2027-04-02");
    store.pickCalendarDay(new Date(2027, 5, 1, 12));
    // (The Month, out of sight: the day it last had; the strip follows.)
    expect(dayKey(calendarUi.dayOf("month"))).toBe("2027-04-02");
    expect(dayKey(calendarUi.stripDay)).toBe("2027-06-01");
    await store.setCalendarLayout("month");
    expect(dayKey(calendarUi.dayOf("month"))).toBe("2027-06-01");
    store.closeCalendar();
  });
});
