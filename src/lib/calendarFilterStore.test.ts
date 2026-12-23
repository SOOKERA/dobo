// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K2b: the filter menu's changes in the store (store.editCalendarFilters), over the
// preview's sample boards and lines: each one Undo step, Undo and Redo entry by entry, a write
// refused, the boards each shows, the counts the menu lists, and the empty states.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { agendaLines, monthRange, timedCounts } from "./agenda";
import { pickChange, renameChange, saveChange, tickChange, deleteChange, emptyCase } from "./calendarFilterEdit";
import { calendarFilters, filterLast } from "./calendarSettings";
import { placeKey } from "./placeNav";
import { backWords } from "./undoWords";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
});
const board = (name: string) => s.store.places.find((p) => p.kind === "board" && p.name === name)!.id;
const folder = (name: string) => s.store.places.find((p) => p.kind === "folder" && p.name === name)!.id;
const reset = async () => {
  await s.store.setSetting("calendar_filters", []);
  await s.store.setSetting("calendar_filter_last", {});
};
const thisMonth = () => {
  const d = new Date();
  return { start: monthRange(d.getFullYear(), d.getMonth()).start, end: monthRange(d.getFullYear(), d.getMonth() + 1).end };
};

describe("the filter menu's changes", () => {
  it("saved, renamed, a box ticked, picked, deleted: one Undo step each, and Redo", async () => {
    const { store } = s;
    await store.setView("work");
    await reset();
    // A box unticked with every board showing: boards picked (Website out).
    await store.editCalendarFilters(tickChange(store.settings, "work", placeKey(board("Website")), false, store.places), "Filter changed");
    expect(store.calendarBoards?.has(placeKey(board("Website")))).toBe(false);
    expect(store.calendarBoards?.has(placeKey(board("Invoices")))).toBe(true);
    // Saved as a filter: the view shows it.
    await store.editCalendarFilters(saveChange(store.settings, "work", "Acme launch", "f1", store.places), "Filter saved");
    expect(filterLast(store.settings).work).toBe("f1");
    await store.editCalendarFilters(renameChange(store.settings, "f1", "Launch"), "Filter renamed");
    expect(calendarFilters(store.settings)[0].name).toBe("Launch");
    // A box ticked with it showing changes it at once.
    await store.editCalendarFilters(tickChange(store.settings, "work", placeKey(board("Website")), true, store.places), "Filter changed");
    expect(store.calendarBoards?.has(placeKey(board("Website")))).toBe(true);
    await store.editCalendarFilters(deleteChange(store.settings, "f1"), "Filter deleted");
    expect(calendarFilters(store.settings)).toEqual([]);
    expect(store.calendarSelection).toBeNull();

    // Undo, one at a time, each its own words.
    expect(backWords("Filter deleted", 0)).toBe("Filter put back");
    await store.history.undo();
    expect(calendarFilters(store.settings)[0]).toMatchObject({ id: "f1", name: "Launch" });
    expect(store.calendarSelection).toBe("f1");
    await store.history.undo();
    expect(store.calendarBoards?.has(placeKey(board("Website")))).toBe(false);
    await store.history.undo();
    expect(calendarFilters(store.settings)[0].name).toBe("Acme launch");
    await store.history.undo();
    expect(calendarFilters(store.settings)).toEqual([]);
    expect(typeof store.calendarSelection).toBe("object");
    expect(store.calendarSelection).not.toBeNull();
    await store.history.undo();
    expect(store.calendarSelection).toBeNull();
    // Redo, all the way.
    for (let i = 0; i < 5; i++) await store.history.redo();
    expect(calendarFilters(store.settings)).toEqual([]);
    expect(store.settings.calendar_filter_last).toMatchObject({ work: "f1" });
    await reset();
  });

  it("Undo puts back only what it changed and is still as it left it", async () => {
    const { store } = s;
    await store.setView("work");
    await reset();
    await store.editCalendarFilters(saveChange(store.settings, "work", "Clients", "f1", store.places), "Filter saved");
    await store.editCalendarFilters(renameChange(store.settings, "f1", "Clients 2"), "Filter renamed");
    // (Another view's choice, picked without a step since: kept by the rename's Undo.)
    await store.setSetting("calendar_filter_last", { ...(store.settings.calendar_filter_last as object), personal: "f1" });
    await store.history.undo();
    expect(calendarFilters(store.settings)[0].name).toBe("Clients");
    expect(store.settings.calendar_filter_last).toEqual({ work: "f1", personal: "f1" });
    // The save's Undo: the filter goes, Work back to every board; Personal, picked since, kept.
    await store.history.undo();
    expect(store.settings.calendar_filters).toEqual([]);
    expect(store.settings.calendar_filter_last).toEqual({ personal: "f1" });
    await reset();
  });

  it("nothing changed: no step", async () => {
    const { store } = s;
    await reset();
    const spy = vi.spyOn(store.history, "record");
    expect(await store.editCalendarFilters(pickChange(store.settings, store.view, null), "Filter changed")).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("a write refused: what was written is the step, never thrown", async () => {
    const { store, api } = s;
    await store.setView("work");
    await reset();
    const real = api.setSetting.bind(api);
    const spy = vi.spyOn(api, "setSetting").mockImplementation((k, v) => (k === "calendar_filter_last" ? Promise.reject(new Error("disk full")) : real(k, v)));
    expect(await store.editCalendarFilters(saveChange(store.settings, "work", "A", "f9", store.places), "Filter saved")).toBe(false);
    spy.mockRestore();
    expect(calendarFilters(store.settings).map((f) => f.id)).toEqual(["f9"]);
    await store.history.undo();
    expect(store.settings.calendar_filters).toEqual([]);
    // (Nothing written at all: no step.)
    const none = vi.spyOn(api, "setSetting").mockRejectedValue(new Error("disk full"));
    const rec = vi.spyOn(store.history, "record");
    expect(await store.editCalendarFilters(saveChange(store.settings, "work", "B", "f8", store.places), "Filter saved")).toBe(false);
    expect(rec).not.toHaveBeenCalled();
    none.mockRestore();
    rec.mockRestore();
    await reset();
  });

  it("a folder ticked whole takes a board put in it later", async () => {
    const { store } = s;
    await store.setView("work");
    await reset();
    const acme = folder("Acme");
    await store.editCalendarFilters({ filters: [{ id: "f1", name: "Acme", boards: [], folders: [placeKey(acme)] }], last: { work: "f1" } }, "Filter saved");
    expect(store.calendarBoards).toEqual(new Set([placeKey(board("Website")), placeKey(board("Invoices"))]));
    await store.createPlace("work", "board", acme, "Design");
    expect(store.calendarBoards?.has(placeKey(board("Design")))).toBe(true);
    await reset();
  });
});

describe("the counts and the empty states", () => {
  it("each board's lines with a time; done ones only while done lines show", async () => {
    const { store } = s;
    await store.setView("work");
    await reset();
    const c = timedCounts(store.calendarSource);
    expect(c.get(placeKey(board("Website")))).toBeGreaterThan(3);
    expect(c.get("main:work")).toBeGreaterThan(5);
    // (Personal isn't in Work.)
    expect(c.has("main:personal")).toBe(false);
    await store.setSetting("calendar_show_done", false);
    expect(timedCounts(store.calendarSource).get(placeKey(board("Website")))).toBeLessThan(c.get(placeKey(board("Website")))!);
    await store.setSetting("calendar_show_done", true);
  });

  it("a filter that shows nothing says so; every board shows something", async () => {
    const { store } = s;
    await store.setView("work");
    await reset();
    expect(emptyCase(timedCounts(store.calendarSource), store.calendarBoards, store.calendarSelection, [])).toBeNull();
    // (Admin holds no board.)
    await store.editCalendarFilters({ filters: [{ id: "f1", name: "Admin", boards: [], folders: [placeKey(folder("Admin"))] }], last: { work: "f1" } }, "Filter saved");
    expect(agendaLines(store.calendarSource, thisMonth(), Date.now())).toEqual([]);
    expect(emptyCase(timedCounts(store.calendarSource), store.calendarBoards, store.calendarSelection, calendarFilters(store.settings))).toEqual({ kind: "filter", name: "Admin" });
    // Boards picked that show nothing: said without a name.
    await store.editCalendarFilters(pickChange(store.settings, "work", { boards: [], folders: [placeKey(folder("Admin"))] }), "Filter changed");
    expect(emptyCase(timedCounts(store.calendarSource), store.calendarBoards, store.calendarSelection, calendarFilters(store.settings))).toEqual({ kind: "filter", name: null });
    await reset();
  });
});
