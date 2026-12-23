// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Every place of the store that reads where a note is, one by one, over the preview's world: a note
// waiting in the Inbox never shows on the main board, nor a board's own note on its board; each is
// counted, named, opened and moved as what it is. A place forgotten here shows a note twice, or
// nowhere.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import { mainKey, placeKey } from "./placeNav";
import type { Item, Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let page: (typeof import("./page.svelte"))["page"];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  page = (await import("./page.svelte")).page;
  await import("./trail.svelte");
  await s.store.setView("work");
});

const board = (name: string) => s.store.places.find((p) => p.name === name && p.kind === "board")!.id;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === board(on)))!;
/** A board's own note. */
const own = (name: string): Note => s.store.noteById(s.store.thingOfPlace(board(name))!.note_id!)!;
/** That board was opened to show its own page (App.svelte shows it; there is no App here). */
async function onItsPage(name: string): Promise<void> {
  const { sides } = await import("./sides.svelte");
  expect(s.store.openPlace?.id).toBe(board(name));
  expect(sides.asked).toMatchObject({ place: board(name), side: "page" });
  expect(page.open).toBe(false);
  sides.asked = null;
}
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
/** A note of Work's main board, waiting in the Inbox. */
async function waiting(): Promise<Note> {
  const n = note("This week");
  expect(await s.store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to the Inbox")).toBe(true);
  return s.store.noteById(n.id)!;
}
const lineOf = (n: Note): Item => s.store.items.find((i) => i.note_id === n.id && i.kind === "task")!;
async function lineIn(n: Note): Promise<Item> {
  return (await s.store.addLine(n.id, "Something to do", "task"))!;
}

describe("what shows on a board (14, 15, 21, 27, 28)", () => {
  it("a waiting note: on no board, in no count, until it is put on one", async () => {
    const { store } = s;
    const on = (id: number) => store.visibleNotes.some((x) => x.id === id) || store.boardNotes.some((x) => x.id === id);
    expect(on(note("This week").id)).toBe(true);
    const before = store.boardCounts.get(mainKey("work"))!;
    const n = await waiting();
    expect(on(n.id)).toBe(false);
    expect(store.onOpenBoard(n)).toBe(false);
    expect(store.boardCounts.get(mainKey("work"))).toBe(before - 1);
    await store.setView("all");
    expect(on(n.id)).toBe(false);
    await store.undo();
    expect(on(n.id)).toBe(true);
  });
  it("a board's own note: never on its board, nor counted there; its card on another board is one of that board's notes", () => {
    const { store } = s;
    const site = own("Website");
    store.goPlace(board("Website"));
    expect(store.visibleNotes.some((n) => n.id === site.id)).toBe(false);
    expect(store.onOpenBoard(site)).toBe(false);
    expect(store.notesOn(board("Website")).map((n) => n.title).sort()).toEqual(["Contact form", "Launch", "Photos", "Welcome screen", "Words"]);
    expect(store.boardCounts.get(placeKey(board("Website")))).toBe(5);
    expect(store.boardCounts.get(placeKey(board("Photos")))).toBe(3);
    expect(store.visibleNotes.filter((n) => !store.inboxIds.has(n.id)).length).toBe(5);
    expect(store.notesOn(board("Photos")).length).toBe(3);
  });
});

describe("a line followed to its note (16, 26)", () => {
  it("a waiting note's task opens its page, the board under it stays; a board's own, that board on its page", async () => {
    const { store } = s;
    const n = await waiting();
    store.goPlace(board("Newsletter"));
    expect(store.showLine(lineOf(n))).toBe(true);
    expect([page.open, page.noteId]).toEqual([true, n.id]);
    expect(store.openPlace?.id).toBe(board("Newsletter"));
    expect(store.glowLater).toBeNull();
    await page.leave();
    const site = own("Website");
    const it1 = await lineIn(site);
    expect(store.showLine(it1)).toBe(true);
    await onItsPage("Website");
  });
  it("from the Calendar, the way back to it is offered as for any line", async () => {
    const { store } = s;
    const n = await waiting();
    store.openCalendar();
    expect(store.showLine(lineOf(n))).toBe(true);
    expect(store.calendarReturn).not.toBeNull();
  });
  it("gone to (a toast's Show, Search): its page, in its space", async () => {
    const { store } = s;
    const n = await waiting();
    await store.setView("personal");
    store.focusNote(n.id);
    expect([page.open, page.noteId]).toEqual([true, n.id]);
    expect(store.view).toBe("work");
    await page.leave();
    await store.setView("personal");
    store.focusNote(own("Website").id);
    await onItsPage("Website");
    expect(store.view).toBe("work");
    // (A card that is a board is on its board as any note is.)
    store.focusNote(note("Photos", "Website").id);
    expect(page.open).toBe(false);
    expect(store.openPlace?.id).toBe(board("Website"));
  });
});

describe("the Calendar (17, 23, 24)", () => {
  it("a waiting note counts as the Inbox, with its space's main board; a board's own under its board", async () => {
    const { store } = s;
    const n = await waiting();
    const src = store.calendarSource;
    expect(src.noteBoard(n)).toBeNull();
    expect(src.inboxIds.has(n.id)).toBe(true);
    expect(src.inboxIds.has([...store.inboxIds][0])).toBe(true);
    const site = own("Website");
    expect(src.noteBoard(site)).toBe(board("Website"));
    expect(src.inboxIds.has(site.id)).toBe(false);
    vi.spyOn(store, "calendarBoards", "get").mockReturnValue(new Set([placeKey(board("Website"))]));
    expect(store.calendarShowsNote(site.id)).toBe(true);
    expect(store.calendarShowsNote(n.id)).toBe(false);
    vi.spyOn(store, "calendarBoards", "get").mockReturnValue(new Set([mainKey("work")]));
    expect(store.calendarShowsNote(site.id)).toBe(false);
    expect(store.calendarShowsNote(n.id)).toBe(true);
  });
  it("the same source while nothing of that changed", async () => {
    const { store } = s;
    const n = await waiting();
    const was = store.calendarSource.inboxIds;
    await store.setFolded(n, true);
    expect(store.calendarSource.inboxIds).toBe(was);
  });
});

describe("a reminder (18, 19)", () => {
  it("shows in: a waiting note on every board, as the Inbox; a board's own nowhere by itself", async () => {
    const { store } = s;
    const n = await waiting();
    store.goPlace(board("Newsletter"));
    expect(store.showsIn(n, "work")).toBe(true);
    expect(store.showsIn(n, "personal")).toBe(false);
    store.goPlace(board("Website"));
    expect(store.showsIn(own("Website"), "work")).toBe(false);
    expect(store.showsIn(note("Photos", "Website"), "work")).toBe(true);
  });
  it("a ring of either offers its page, and moves nothing", async () => {
    const { store } = s;
    const n = await waiting();
    const ring = (store as unknown as { onRing(e: unknown): void }).onRing.bind(store);
    store.goPlace(board("Newsletter"));
    for (const x of [n, own("Website")]) {
      store.banner = null;
      const line = x.id === n.id ? lineOf(n) : await lineIn(x);
      ring({ item: line, space: "work" });
      expect(store.banner).toMatchObject({ kind: "offer", page: x.id });
      expect(store.openPlace?.id).toBe(board("Newsletter"));
      store.showBanner();
      if (x.id === n.id) expect([page.open, page.noteId]).toEqual([true, x.id]);
      else await onItsPage("Website");
      expect(store.banner).toBeNull();
      await page.leave();
    }
    store.goPlace(board("Newsletter"));
    // (A note of a board, as ever.)
    ring({ item: lineOf(note("Launch", "Website")), space: "work" });
    expect(store.banner).toMatchObject({ kind: "show", at: board("Website") });
    expect(store.openPlace?.id).toBe(board("Website"));
  });
});

describe("a line typed for a board (20, 22)", () => {
  it("#note looks on that board alone: never a note waiting, nor the board's own", async () => {
    const { store } = s;
    const n = await waiting();
    const to = { space: "work" as const, id: null };
    const ask = (raw: string) => store.readCapture(raw, "task").p;
    expect(store.boardTarget(ask("Oil it #week"), to as never)).not.toHaveProperty("note");
    await store.undo();
    expect(store.boardTarget(ask("Oil it #week"), to as never)).toEqual({ note: store.noteById(n.id) });
    const site = { space: "work" as const, id: board("Website") };
    expect(store.boardTarget(ask("Oil it #website"), site as never)).not.toHaveProperty("note");
  });
  it("sent to one out of sight, it says where: the Inbox, or the board it is", async () => {
    const { store } = s;
    const n = await waiting();
    const says = (id: number) => ((store as unknown as { landedElsewhere(id: number): void }).landedElsewhere(id), said());
    expect(says(n.id)).toBe("Added to “This week” in the Inbox");
    expect(says(own("Website").id)).toBe("Added to “Website”");
  });
});

describe("moved (29, 30, 36)", () => {
  it("from the Inbox to its space's main board is a move; there already, none", async () => {
    const { store } = s;
    const n = await waiting();
    expect(await store.setNoteBoard(n, null)).toBe(true);
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "main" });
    expect(store.visibleNotes.some((x) => x.id === n.id)).toBe(true);
    expect(await store.setNoteBoard(store.noteById(n.id)!, null)).toBe(false);
    await store.undo();
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
    expect(await store.moveNoteTo(store.noteById(n.id)!, { space: "work", board: null })).toBe(true);
    expect(said()).toBe("Moved to Work");
    expect(await store.moveNoteTo(store.noteById(n.id)!, { space: "work", board: null })).toBe(false);
    expect((await s.api.loadAll()).things!.find((t) => t.note_id === n.id)!.waiting).toBe(false);
  });
  it("a waiting note to the other space, or to a board: it waits no more, and one Undo has it wait again", async () => {
    const { store } = s;
    const n = await waiting();
    for (const to of [{ space: "personal" as const, board: null }, { space: "work" as const, board: board("Photos") }]) {
      expect(await store.moveNoteTo(store.noteById(n.id)!, to)).toBe(true);
      const now = store.noteById(n.id)!;
      expect(store.whereOf(now)).toEqual(to.board == null ? { at: "main" } : { at: "board", id: to.board });
      expect(now.space).toBe(to.space);
      await store.undo();
      expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
      await store.redo();
      expect(store.whereOf(store.noteById(n.id)!).at).not.toBe("inbox");
      await store.undo();
    }
  });
  it("Work or Personal in its menu: a waiting note waits in the other space's Inbox", async () => {
    const { store } = s;
    const n = await waiting();
    await store.setNoteSpace(n, "personal");
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
    expect(store.noteById(n.id)!.space).toBe("personal");
    await store.undo();
    expect(store.noteById(n.id)!.space).toBe("work");
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
  });
  it("sent to the Inbox, said; a card that is a board goes home instead, its board where it was", async () => {
    const { store } = s;
    const n = note("This week");
    expect(await store.moveNoteTo(n, { space: "work", board: null, inbox: true })).toBe(true);
    expect(said()).toBe("Moved to the Inbox");
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
    expect(await store.moveNoteTo(store.noteById(n.id)!, { space: "work", board: null, inbox: true })).toBe(false);
    const photos = note("Photos", "Website");
    expect(await store.moveNoteTo(photos, { space: "work", board: null, inbox: true })).toBe(true);
    expect(store.whereOf(store.noteById(photos.id)!)).toEqual({ at: "home", id: board("Photos") });
    expect(said()).toBe("“Photos” is off Website. Its own board stays in the boards’ tree");
    expect(store.waitingNotes.some((x) => x.id === photos.id)).toBe(false);
  });
});

describe("put back (25, 34, 35)", () => {
  it("a waiting note out of the Archive, or of the Trash: it waits again, and it is said", async () => {
    const { store } = s;
    const n = await waiting();
    for (const how of ["archive", "deleteNote"] as const) {
      await store[how](store.noteById(n.id)!);
      expect(store.waitingNotes.some((x) => x.id === n.id)).toBe(false);
      await (how === "archive" ? store.unarchive(store.noteById(n.id)!) : store.putBackNote(store.noteById(n.id)!));
      expect(store.waitingNotes.some((x) => x.id === n.id)).toBe(true);
      expect(said()).toBe("“This week” is back in the Inbox");
    }
  });
  it("a board deleted, a note of it sent to the Inbox since: its Undo leaves that one waiting", async () => {
    const { store } = s;
    const p = store.places.find((x) => x.id === board("Opening hours"))!;
    const a = await store.newNote("Monday", "work", p.id);
    const b = await store.newNote("Tuesday", "work", p.id);
    await store.deletePlace(p);
    const undo = (store.history as unknown as { past: { undo(): Promise<void> }[] }).past.at(-1)!;
    await store.moveHome([a.id], { at: "inbox", space: "work" }, "Moved to the Inbox");
    await undo.undo();
    expect(store.whereOf(store.noteById(b.id)!)).toEqual({ at: "board", id: p.id });
    expect(store.whereOf(store.noteById(a.id)!)).toEqual({ at: "inbox" });
  });
});
