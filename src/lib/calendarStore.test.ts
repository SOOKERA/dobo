// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's state in the store (no view yet), over the preview's sample boards and calendar
// lines (?boards=sample&calendar=sample): opening writes nothing, the layout is remembered when
// switched, each view keeps its own choice of boards, what is gone leaves the filters at the
// start, and a folder deleted leaves what it held ticked (Undo puts the filters back).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { agendaLines, byDay, lateLines, linePath, monthRange, namesFor } from "./agenda";
import { dayKey } from "./plan";
import { placeKey } from "./placeNav";
import { childrenOf } from "./places";
import { filterLast, type Selection } from "./calendarSettings";
import { pickChange } from "./calendarFilterEdit";

let s: Awaited<ReturnType<typeof testStore>>;
let ui: typeof import("./calendarUi.svelte");
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
  ui = await import("./calendarUi.svelte");
});

/** This month and the next (some sample times are "the next one", next month on its last day). */
const thisMonth = () => {
  const d = new Date();
  return { start: monthRange(d.getFullYear(), d.getMonth()).start, end: monthRange(d.getFullYear(), d.getMonth() + 1).end };
};
const board = (name: string) => s.store.places.find((p) => p.kind === "board" && p.name === name)!.id;
/** The view's choice of boards, picked as the filter menu picks it (one Undo step). */
const pick = (sel: Selection) => s.store.editCalendarFilters(pickChange(s.store.settings, s.store.view, sel), "Filter changed");
/** The view's choice of boards changed with no Undo step of its own (changed since, as a test
 * needs it). */
const pickQuietly = (sel: Selection) => s.store.setSetting("calendar_filter_last", { ...filterLast(s.store.settings), [s.store.view]: sel });

describe("the sample calendar", () => {
  it("lines with times over this month, in both spaces, with repeats and their history", async () => {
    const { store } = s;
    await store.setView("all");
    const lines = agendaLines(store.calendarSource, thisMonth(), Date.now());
    const texts = new Set(lines.map((l) => l.item.text));
    for (const t of ["Dentist, Dr Martin", "Homepage copy to Acme", "Send the invoice to Acme", "Call Paul back", "Pick up the dry cleaning", "Stand-up", "Gym", "Pay the rent"]) expect(texts, t).toContain(t);
    expect(lines.some((l) => l.inbox && l.note.space === "personal")).toBe(true);
    expect(lines.some((l) => l.step)).toBe(true);
    expect(lines.some((l) => l.occurrence === "later")).toBe(true);
    expect(lines.some((l) => l.occurrence === "past")).toBe(true);
    expect(lines.some((l) => l.deadline && !l.done)).toBe(true);
    expect(lateLines(store.calendarSource, Date.now()).some((l) => l.item.text === "Back up the NAS")).toBe(true);
    // (Every line once: unique keys.)
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
    expect(byDay(lines).size).toBeGreaterThan(10);
  });

  it("a note named like its board, on the sample boards: said once", () => {
    const { store } = s;
    const line = agendaLines(store.calendarSource, thisMonth(), Date.now()).find((l) => l.item.text === "Homepage copy to Acme")!;
    expect(namesFor(linePath(store.calendarSource, line), "path").join(" › ")).toBe("Work › Clients › Acme › Website");
  });
});

describe("the Calendar's state", () => {
  it("opening writes nothing; it opens on today and on Agenda the first time", () => {
    const { store, api } = s;
    const spy = vi.spyOn(api, "setSetting");
    store.openCalendar();
    expect(store.calendar.open).toBe(true);
    expect(store.calendar.layout).toBe("agenda");
    expect(dayKey(store.calendar.day)).toBe(dayKey(store.now));
    expect(new Date(store.calendar.day).getHours()).toBe(12);
    store.pickCalendarDay(new Date(2027, 0, 3, 7));
    expect(dayKey(store.calendar.day)).toBe("2027-01-03");
    store.closeCalendar();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("a layout switched by hand is remembered (written once), and opened on next time", async () => {
    const { store, api } = s;
    const spy = vi.spyOn(api, "setSetting");
    store.openCalendar();
    await store.setCalendarLayout("week");
    await store.setCalendarLayout("week");
    expect(spy.mock.calls.filter(([k]) => k === "calendar_layout_last")).toEqual([["calendar_layout_last", "week"]]);
    store.closeCalendar();
    store.openCalendar();
    expect(store.calendar.layout).toBe("week");
    // (Opens on Month, whatever was last.)
    await store.setSetting("calendar_open_on", "month");
    store.openCalendar();
    expect(store.calendar.layout).toBe("month");
    await store.setSetting("calendar_open_on", "last");
    store.closeCalendar();
    spy.mockRestore();
  });

  it("each view keeps its own choice of boards", async () => {
    const { store } = s;
    await store.setView("work");
    expect(store.calendarBoards).toBeNull();
    await pick({ boards: [placeKey(board("Website"))], folders: [] });
    expect([...store.calendarBoards!]).toEqual([placeKey(board("Website"))]);
    const lines = agendaLines(store.calendarSource, thisMonth(), Date.now());
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.board === placeKey(board("Website")))).toBe(true);
    await store.setView("personal");
    expect(store.calendarBoards).toBeNull();
    await store.setView("work");
    expect(store.calendarBoards).not.toBeNull();
    await pick(null);
    expect(store.calendarBoards).toBeNull();
  });

  it("a saved filter: its folder takes the boards in it", async () => {
    const { store } = s;
    const clients = store.places.find((p) => p.kind === "folder" && p.name === "Clients")!.id;
    await store.setSetting("calendar_filters", [{ id: "f1", name: "Clients", boards: [], folders: [placeKey(clients)] }]);
    await pick("f1");
    expect([...store.calendarBoards!].sort()).toEqual([board("Beta Studio"), board("Website"), board("Invoices")].map(placeKey).sort());
    await pick(null);
  });

  it("at the start, what is gone leaves the filters (the rest kept)", async () => {
    const { store } = s;
    const website = placeKey(board("Website"));
    await store.setSetting("calendar_filters", [{ id: "f1", name: "Acme", boards: [website, "9999", "main:work"], folders: ["9998"] }]);
    await store.setSetting("calendar_filter_last", { work: "f1", personal: "gone", all: { boards: ["9997"], folders: [] } });
    await store.pruneCalendarFilters();
    expect(store.settings.calendar_filters).toEqual([{ id: "f1", name: "Acme", boards: [website, "main:work"], folders: [] }]);
    // (Boards ticked unsaved, all gone: every board again.)
    expect(store.settings.calendar_filter_last).toEqual({ work: "f1", personal: null, all: null });
    const spy = vi.spyOn(s.api, "setSetting");
    await store.pruneCalendarFilters();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("when the boards can't be read at the start, every filter is kept", async () => {
    const { store } = s;
    const filters = [{ id: "f1", name: "Acme", boards: [placeKey(board("Website")), "main:work"], folders: [] }];
    await store.setSetting("calendar_filters", filters);
    const all = await s.api.loadAll();
    vi.spyOn(s.api, "loadAll").mockResolvedValue({ ...all, places: [], places_read: false });
    await store.reload({ tidy: true });
    expect(store.placesRead).toBe(false);
    await store.pruneCalendarFilters();
    expect(store.settings.calendar_filters).toEqual(filters);
    vi.restoreAllMocks();
    await store.reload();
    expect(store.placesRead).toBe(true);
  });

  it("a folder deleted: the filters that ticked it tick what it held, in the same Undo step", async () => {
    const { store } = s;
    await store.setView("work");
    const clients = store.places.find((p) => p.kind === "folder" && p.name === "Clients")!;
    const key = placeKey(clients.id);
    const held = childrenOf(store.places, "work", clients.id).filter((p) => p.kind === "board" || p.kind === "folder");
    expect(held.length).toBeGreaterThan(1);
    const filters = [{ id: "f1", name: "Clients", boards: ["main:work"], folders: [key], colour: "Sky" }];
    const last = { work: "f1", personal: { boards: [], folders: [key] } };
    await store.setSetting("calendar_filters", filters);
    await store.setSetting("calendar_filter_last", last);
    const shown = [...store.calendarBoards!].sort();
    expect(shown.length).toBeGreaterThan(2);

    expect(await store.deletePlace(clients)).toBe(true);
    expect(store.places.some((p) => p.id === clients.id)).toBe(false);
    const f = (store.settings.calendar_filters as { folders: string[]; boards: string[]; colour: string }[])[0];
    expect(f.folders).not.toContain(key);
    expect(f.colour).toBe("Sky");
    expect([...f.boards, ...f.folders].sort()).toEqual(["main:work", ...held.map((p) => placeKey(p.id))].sort());
    // (The same boards, moved up a level.)
    expect([...store.calendarBoards!].sort()).toEqual(shown);
    expect((store.settings.calendar_filter_last as { personal: { folders: string[] } }).personal.folders).not.toContain(key);

    await store.history.undo();
    expect(store.places.some((p) => p.id === clients.id)).toBe(true);
    expect(store.settings.calendar_filters).toEqual(filters);
    expect(store.settings.calendar_filter_last).toEqual(last);
    expect([...store.calendarBoards!].sort()).toEqual(shown);

    await store.history.redo();
    expect((store.settings.calendar_filters as { folders: string[] }[])[0].folders).not.toContain(key);
    // (A view's choice changed since: the Undo leaves it, and puts back the rest.)
    await pickQuietly(null);
    await store.history.undo();
    expect(store.settings.calendar_filters).toEqual(filters);
    expect(filterLast(store.settings).work).toBeNull();
    expect(store.settings.calendar_filter_last).toEqual({ ...last, work: null });
    await store.setSetting("calendar_filters", []);
    await store.setSetting("calendar_filter_last", {});
  });

  it("a folder delete's Undo, view by view and filter by filter: what changed since keeps that change", async () => {
    const { store } = s;
    const clients = store.places.find((p) => p.kind === "folder" && p.name === "Clients")!;
    const key = placeKey(clients.id);
    const filters = [
      { id: "f1", name: "Clients", boards: [], folders: [key] },
      { id: "f2", name: "Also", boards: ["main:work"], folders: [key] },
    ];
    const last = { work: { boards: [], folders: [key] }, personal: { boards: ["main:personal"], folders: [key] } };
    await store.setSetting("calendar_filters", filters);
    await store.setSetting("calendar_filter_last", last);
    expect(await store.deletePlace(clients)).toBe(true);
    // (Picked since in Personal; f2 ticked by hand since, f1 renamed.)
    await store.setView("personal");
    await pickQuietly(null);
    const now = store.settings.calendar_filters as { name: string; boards: string[] }[];
    await store.setSetting("calendar_filters", [{ ...now[0], name: "Clients (old)" }, { ...now[1], boards: ["main:work"] }]);
    await store.history.undo();
    // (Work ticks the folder again; Personal keeps its pick; f1 its ticks back with its new name;
    // f2 as ticked since.)
    expect(store.settings.calendar_filter_last).toEqual({ work: last.work, personal: null });
    const f = store.settings.calendar_filters as { name: string; boards: string[]; folders: string[] }[];
    expect(f[0]).toEqual({ ...filters[0], name: "Clients (old)" });
    expect(f[1].folders).not.toContain(key);
    expect(f[1].boards).toEqual(["main:work"]);
    await store.setView("work");
    await store.setSetting("calendar_filters", []);
    await store.setSetting("calendar_filter_last", {});
  });

  it("the key order the backend reads back doesn't stop the Undo", async () => {
    const { store } = s;
    const clients = store.places.find((p) => p.kind === "folder" && p.name === "Clients")!;
    const key = placeKey(clients.id);
    const last = { work: { boards: [], folders: [key] }, all: null };
    await store.setSetting("calendar_filter_last", last);
    expect(await store.deletePlace(clients)).toBe(true);
    // (As the backend reads it back: keys sorted.)
    const wrote = store.settings.calendar_filter_last as Record<string, { boards: string[]; folders: string[] } | null>;
    store.settings = { ...store.settings, calendar_filter_last: { all: null, work: { folders: wrote.work!.folders, boards: wrote.work!.boards } } };
    await store.history.undo();
    expect(store.settings.calendar_filter_last).toEqual(last);
    await store.setSetting("calendar_filter_last", {});
  });

  it("a filters write that fails during a folder delete: the delete still has its Undo", async () => {
    const { store, api } = s;
    const clients = store.places.find((p) => p.kind === "folder" && p.name === "Clients")!;
    const key = placeKey(clients.id);
    const filters = [{ id: "f1", name: "Clients", boards: [], folders: [key] }];
    const last = { work: { boards: [], folders: [key] } };
    await store.setSetting("calendar_filters", filters);
    await store.setSetting("calendar_filter_last", last);
    // (The filters are written, the views' choice fails.)
    const real = api.setSetting.bind(api);
    const spy = vi.spyOn(api, "setSetting").mockImplementation((k, v) => (k === "calendar_filter_last" ? Promise.reject(new Error("disk full")) : real(k, v)));
    expect(await store.deletePlace(clients)).toBe(true);
    spy.mockRestore();
    expect(store.places.some((p) => p.id === clients.id)).toBe(false);
    expect(store.history.canUndo).toBe(true);
    await store.history.undo();
    expect(store.places.some((p) => p.id === clients.id)).toBe(true);
    expect(store.settings.calendar_filters).toEqual(filters);
    await store.setSetting("calendar_filters", []);
    await store.setSetting("calendar_filter_last", {});
  });
});

describe("the Calendar open, and the rest of Dobo", () => {
  it("before it is first opened, its day is today's; the header's button opens it and closes it again", () => {
    const { store } = s;
    expect(dayKey(store.calendarDay)).toBe(dayKey(store.now));
    store.focus = { note: 1, item: null };
    store.toggleCalendar();
    expect(store.calendar.open).toBe(true);
    // (The board's keyboard place goes: the board waits under it, out of reach.)
    expect(store.focus).toBeNull();
    store.toggleCalendar();
    expect(store.calendar.open).toBe(false);
  });

  it("a board picked (the tree, the path, a folder's card), a space's main board, a note shown: it steps away", async () => {
    const { store } = s;
    await store.setView("work");
    store.openCalendar();
    store.goPlace(board("Website"));
    expect(store.calendar.open).toBe(false);
    expect(store.openPlace?.id).toBe(board("Website"));
    store.openCalendar();
    // (The board already open, picked again: it shows.)
    store.goPlace(board("Website"));
    expect(store.calendar.open).toBe(false);
    await store.setView("all");
    store.openCalendar();
    await store.openMainOf("personal");
    expect(store.calendar.open).toBe(false);
    store.openCalendar();
    store.focusNote(store.notes.find((n) => !n.archived)!.id);
    expect(store.calendar.open).toBe(false);
    await store.setView("work");
    store.goPlace(null);
  });

  it("a space switched: it stays, on the same day, showing that space", async () => {
    const { store } = s;
    await store.setView("all");
    store.openCalendar();
    store.pickCalendarDay(new Date(2027, 0, 3));
    await store.setView("personal");
    expect(store.calendar.open).toBe(true);
    expect(dayKey(store.calendarDay)).toBe("2027-01-03");
    expect(store.calendarSource.view).toBe("personal");
    store.closeCalendar();
    await store.setView("work");
  });

  it("a reminder ringing for a note elsewhere only offers to show it; showing it leaves the Calendar", async () => {
    const { store } = s;
    await store.setView("work");
    const note = store.notes.find((n) => n.space === "personal" && !n.archived && !store.inboxIds.has(n.id))!;
    const item = store.items.find((i) => i.note_id === note.id)!;
    store.openCalendar();
    (store as unknown as { onRing: (e: { item: typeof item; space: "personal"; note_title: string }) => void }).onRing({ item, space: "personal", note_title: note.title });
    expect(store.view).toBe("work");
    expect(store.calendar.open).toBe(true);
    expect(store.banner?.kind).toBe("offer");
    store.showBanner();
    expect(store.calendar.open).toBe(false);
    expect(store.view).toBe("personal");
    await store.bannerBack();
    await store.setView("work");
  });
});

describe("the Calendar made once, waiting out of sight", () => {
  it("closed, it reads the store as it last was (a board's edits redraw nothing); opened, anew", async () => {
    const { store } = s;
    await store.setView("all");
    store.openCalendar();
    const { calendarUi } = ui;
    expect(calendarUi.source.view).toBe("all");
    store.closeCalendar();
    const kept = calendarUi.source;
    const keptNow = calendarUi.now;
    // (Changes meanwhile, the space switched: the store's source follows, the Calendar's is kept.)
    await store.setView("work");
    store.now = new Date(store.now.getTime() + 60_000);
    expect(store.calendarSource.view).toBe("work");
    expect(calendarUi.source).toBe(kept);
    expect(calendarUi.source.view).toBe("all");
    expect(calendarUi.now).toBe(keptNow);
    store.openCalendar();
    expect(calendarUi.source.view).toBe("work");
    expect(calendarUi.now).toBe(store.now.getTime());
    store.closeCalendar();
  });

  it("out of sight, its day goes back to today (once: nothing to do when it is there already)", () => {
    const { store } = s;
    store.openCalendar();
    store.pickCalendarDay(new Date(2027, 2, 9));
    // (Not while it is open.)
    expect(store.restCalendar()).toBe(false);
    store.closeCalendar();
    expect(store.restCalendar()).toBe(true);
    expect(dayKey(store.calendarDay)).toBe(dayKey(store.now));
    expect(store.restCalendar()).toBe(false);
    store.openCalendar();
    expect(store.restCalendar()).toBe(false);
    store.closeCalendar();
  });

  it("opened from the keyboard (a click with no pointer), the keyboard is to go to the day picked; with the mouse, not", () => {
    const { store } = s;
    const { calendarUi, openCalendar } = ui;
    const button = {} as HTMLElement;
    const click = (detail: number) => ({ detail, currentTarget: button }) as unknown as MouseEvent;
    openCalendar(click(0));
    expect(store.calendar.open).toBe(true);
    expect(calendarUi.wantKeys).toBe(true);
    expect(calendarUi.opener).toBe(button);
    store.closeCalendar();
    openCalendar(click(1));
    expect(calendarUi.wantKeys).toBe(false);
    store.closeCalendar();
  });
});
