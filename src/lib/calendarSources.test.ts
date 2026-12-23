// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the Calendar's layouts read their lines from (calendarUi `source`, `sourceOf`, `now`,
// `nowOf`; full audit, speed M1 / M6): the same object while nothing in it changed (a day picked,
// a layout chosen), a layout out of sight held as it last was (a line written, the clock moving on
// redraw nothing there), caught up as it shows again. (In Node a derived is worked out at each
// read, so the same object through a day picked is measured in the browser: log/fix-F2.md.)
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";

let s: Awaited<ReturnType<typeof testStore>>;
let ui: typeof import("./calendarUi.svelte");
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
  ui = await import("./calendarUi.svelte");
});

describe("the Calendar's sources", () => {
  it("a layout reads what is current while it shows (or before it ever read), else what it read last", () => {
    const held: Partial<Record<"agenda" | "week" | "month", { v: number }>> = {};
    let cur = { v: 1 };
    const read = (l: "agenda" | "week" | "month", showing: "agenda" | "week" | "month") => ui.holdFor(held, l, showing, () => cur);
    expect(read("month", "agenda")).toBe(cur);
    const first = cur;
    cur = { v: 2 };
    expect(read("agenda", "agenda")).toBe(cur);
    expect(read("month", "agenda")).toBe(first);
    expect(read("week", "agenda")).toBe(cur);
    cur = { v: 3 };
    expect(read("month", "month")).toBe(cur);
    expect(read("agenda", "month")).toEqual({ v: 2 });
    // (A held 0 is a value too: the time.)
    const times: Partial<Record<"agenda" | "week" | "month", number>> = { week: 0 };
    expect(ui.holdFor(times, "week", "agenda", () => 5)).toBe(0);
  });

  it("a layout out of sight is held as it last was; shown again, it catches up", async () => {
    const { store } = s;
    const { calendarUi } = ui;
    store.openCalendar();
    await store.setCalendarLayout("month");
    const month = calendarUi.sourceOf("month");
    const monthNow = calendarUi.nowOf("month");
    await store.setCalendarLayout("agenda");
    // (A line written and the clock on, while the Agenda shows: the Agenda follows, the Month waits.)
    const it = store.items.find((i) => i.kind === "task" && i.due_at != null && !i.repeat)!;
    await store.editItem(it, `${it.text} (edited)`);
    store.now = new Date(store.now.getTime() + 60_000);
    // (In Node a derived is worked out at each read: what shows is checked by what it holds.)
    expect(calendarUi.sourceOf("agenda").items.some((i) => i.text.endsWith("(edited)"))).toBe(true);
    expect(calendarUi.nowOf("agenda")).toBe(store.now.getTime());
    expect(calendarUi.sourceOf("month")).toBe(month);
    expect(calendarUi.nowOf("month")).toBe(monthNow);
    expect(calendarUi.sourceOf("month").items.some((i) => i.text.endsWith("(edited)"))).toBe(false);
    // (Shown again: what it reads is the store's now.)
    await store.setCalendarLayout("month");
    expect(calendarUi.nowOf("month")).toBe(store.now.getTime());
    expect(calendarUi.sourceOf("month").items.some((i) => i.text.endsWith("(edited)"))).toBe(true);
    // (Now the Agenda is the one held.)
    const agenda = calendarUi.sourceOf("agenda");
    await store.editItem(store.items.find((i) => i.id === it.id)!, it.text);
    expect(calendarUi.sourceOf("agenda")).toBe(agenda);
    expect(calendarUi.sourceOf("month").items.some((i) => i.text.endsWith("(edited)"))).toBe(false);
    await store.setCalendarLayout("agenda");
    store.closeCalendar();
  });

  it("closed, every layout is held with the Calendar (a write meanwhile reaches none)", async () => {
    const { store } = s;
    const { calendarUi } = ui;
    store.openCalendar();
    await store.setCalendarLayout("agenda");
    const agenda = calendarUi.sourceOf("agenda");
    store.closeCalendar();
    const it = store.items.find((i) => i.kind === "task" && i.due_at != null && !i.repeat)!;
    await store.editItem(it, `${it.text}!`);
    expect(calendarUi.sourceOf("agenda")).toBe(agenda);
    expect(calendarUi.source).toBe(agenda);
    expect(agenda.items.some((i) => i.text.endsWith("!"))).toBe(false);
    store.openCalendar();
    expect(calendarUi.sourceOf("agenda")).not.toBe(agenda);
    expect(calendarUi.sourceOf("agenda").items.some((i) => i.text.endsWith("!"))).toBe(true);
    store.closeCalendar();
    await store.editItem(store.items.find((i) => i.id === it.id)!, it.text);
  });
});
