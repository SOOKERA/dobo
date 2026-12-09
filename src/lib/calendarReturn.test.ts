// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K2b-a: "Show on its board" and "Back to the calendar" in the store, over the preview's
// sample boards and calendar lines: its board and space show under the Calendar, the way back is
// the Calendar as it was (layout, day, scroll), the glow waits for the board, a Search hit opened
// from the Calendar offers the way back too, and opening the Calendar another way takes it away.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample&calendar=sample");
});
beforeEach(async () => {
  const { store } = s;
  store.closeCalendar();
  store.calendarReturn = null;
  store.glowLater = null;
  store.glow = null;
  await store.setView("all");
  store.goPlace(null);
});

const itemOf = (text: string) => s.store.items.find((i) => i.text === text)!;
const noteOf = (text: string) => s.store.notes.find((n) => n.id === itemOf(text).note_id)!;

describe("Show on its board", () => {
  it("its board shows under the Calendar, which stays open for its caller to close; the way back is remembered", async () => {
    const { store } = s;
    store.openCalendar();
    await store.setCalendarLayout("agenda");
    store.pickCalendarDay(new Date(2027, 0, 5, 9));
    store.calendarScroll = () => 420;
    const it = itemOf("Homepage copy to Acme");
    const n = noteOf("Homepage copy to Acme");
    expect(store.showLine(it)).toBe(true);
    // (Its board, under the Calendar still open: the board comes back there.)
    expect(store.calendar.open).toBe(true);
    expect(store.shownHere(store.view)).toBe(store.noteBoard(n));
    expect(store.visibleNotes.some((x) => x.id === n.id)).toBe(true);
    expect(store.calendarReturn).toEqual({ layout: "agenda", day: new Date(2027, 0, 5, 12).getTime(), scroll: 420, calendarView: "all", view: "all", place: store.noteBoard(n) });
    // (No glow yet: the board is out of sight; it glows, its line lit, once back.)
    expect(store.glow).toBeNull();
    expect(store.glowLater).toEqual({ note: n.id, line: it.id });
    store.calendarScroll = () => 0;
  });

  it("from Work, a Personal line: Personal shows", async () => {
    const { store } = s;
    await store.setView("work");
    store.openCalendar();
    const it = store.items.find((i) => i.due_at != null && store.notes.find((n) => n.id === i.note_id)?.space === "personal" && !store.inboxIds.has(i.note_id))!;
    store.showLine(it);
    expect(store.view).toBe("personal");
    expect(store.calendarReturn?.view).toBe("personal");
  });

  it("an Inbox line: the Inbox opens to show it", () => {
    const { store } = s;
    store.inboxOpen = false;
    store.openCalendar();
    const it = store.items.find((i) => store.inboxIds.has(i.note_id) && i.due_at != null)!;
    store.showLine(it);
    expect(store.inboxOpen).toBe(true);
    expect(store.glowLater?.note).toBe(it.note_id);
  });

  it("a note gone: nothing happens", () => {
    const { store } = s;
    store.openCalendar();
    expect(store.showLine({ id: -5, note_id: -77 })).toBe(false);
    expect(store.calendarReturn).toBeNull();
  });

  it("a folded note unfolds to show its line", async () => {
    const { store, api } = s;
    const it = itemOf("Send the invoice to Acme");
    const n = noteOf("Send the invoice to Acme");
    await (store as unknown as { patchNote: (n: unknown, p: { folded: boolean }, l: null) => Promise<void> }).patchNote(n, { folded: true }, null);
    const spy = vi.spyOn(api, "updateNote");
    store.openCalendar();
    store.showLine(it);
    await vi.waitFor(() => expect(store.notes.find((x) => x.id === n.id)!.folded).toBe(false));
    spy.mockRestore();
  });
});

describe("Back to the calendar", () => {
  it("the Calendar opens again as it was: its layout and day (not today's, not the layout it opens on)", async () => {
    const { store } = s;
    store.openCalendar();
    await store.setCalendarLayout("week");
    await store.setSetting("calendar_open_on", "agenda");
    const day = new Date(2027, 2, 9, 12).getTime();
    store.pickCalendarDay(day);
    store.showLine(itemOf("Homepage copy to Acme"));
    store.closeCalendar();
    // (Closed, out of sight: its day stays while the way back is offered.)
    expect(store.restCalendar()).toBe(false);
    const r = store.backToCalendar();
    expect(r?.layout).toBe("week");
    expect(store.calendar).toEqual({ open: true, layout: "week", day });
    expect(store.calendarReturn).toBeNull();
    expect(store.glowLater).toBeNull();
    // (Only once.)
    expect(store.backToCalendar()).toBeNull();
    await store.setSetting("calendar_open_on", "last");
    await store.setCalendarLayout("agenda");
  });

  it("opening the Calendar another way takes the offer away (and it opens on today)", () => {
    const { store } = s;
    store.openCalendar();
    store.pickCalendarDay(new Date(2027, 2, 9));
    store.showLine(itemOf("Homepage copy to Acme"));
    store.closeCalendar();
    store.openCalendar();
    expect(store.calendarReturn).toBeNull();
    expect(new Date(store.calendar.day).toDateString()).toBe(store.now.toDateString());
  });

  it("a Search hit (or a toast's Show) opened from the Calendar offers it too, the glow waiting for the board", () => {
    const { store } = s;
    store.openCalendar();
    store.calendarScroll = () => 120;
    const n = noteOf("Homepage copy to Acme");
    store.focusNote(n.id);
    expect(store.calendar.open).toBe(false);
    expect(store.calendarReturn).toMatchObject({ scroll: 120, view: "all", place: store.noteBoard(n) });
    expect(store.glow).toBeNull();
    expect(store.glowLater).toEqual({ note: n.id, line: null });
    store.calendarScroll = () => 0;
  });

  // Calendar fix F1 (data L6).
  it("a Search hit in the other space: back in the space the Calendar was reading, its view written as a switch writes it", async () => {
    const { store } = s;
    await store.setView("work");
    store.openCalendar();
    const n = store.notes.find((x) => x.space === "personal" && !x.archived && !store.inboxIds.has(x.id))!;
    store.focusNote(n.id);
    expect(store.view).toBe("personal");
    expect(store.calendarReturn).toMatchObject({ calendarView: "work", view: "personal" });
    const spy = vi.spyOn(s.api, "setSetting");
    store.backToCalendar();
    expect(store.view).toBe("work");
    expect(store.calendar.open).toBe(true);
    expect(spy).toHaveBeenCalledWith("view", "work");
    spy.mockRestore();
  });

  it("a note shown from the board itself glows at once, with nothing offered", () => {
    const { store } = s;
    const n = noteOf("Homepage copy to Acme");
    store.focusNote(n.id);
    expect(store.calendarReturn).toBeNull();
    expect(store.glow?.id).toBe(n.id);
  });
});
