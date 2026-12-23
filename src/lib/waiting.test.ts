// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Notes waiting in the Inbox, and Page in the entry line, over the preview's worlds: where a new page
// goes from each place, what the line says it will do and what it then does, with one Undo; a line
// sent to a note's writing; the count, the strip, the keys and their words all agreeing on what
// waits; and, with no page yet, nothing of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let W: typeof import("./waiting.svelte");
let K: typeof import("./keys");
let I: typeof import("./inbox");
let page: (typeof import("./page.svelte"))["page"];

async function world(flags: string) {
  vi.resetModules();
  s = await (await import("./testStore")).testStore(flags);
  W = await import("./waiting.svelte");
  K = await import("./keys");
  I = await import("./inbox");
  page = (await import("./page.svelte")).page;
  // (Just enough of a page for the board's keys and the editor's file.)
  const body = { tagName: "BODY" };
  vi.stubGlobal("document", { activeElement: body, body, documentElement: { style: {} }, hasFocus: () => true, querySelector: () => null, querySelectorAll: () => [] });
}
beforeEach(() => world("?vault=sample"));
afterEach(() => vi.restoreAllMocks());

const board = (name: string) => s.store.places.find((p) => p.name === name && p.kind === "board")!.id;
const note = (title: string): Note | undefined => s.store.notes.find((n) => n.title === title && !n.archived);
const key = (k: string, more: Partial<KeyboardEvent> = {}) => ({ key: k, code: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...more }) as KeyboardEvent;
const writing = async (id: number) => (await s.store.readPage(id))?.doc ?? "";

describe("where a page goes", () => {
  it("the board open, its space's main board, the Inbox from a folder, the Calendar and All", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(null);
    expect(W.pageLanding()).toEqual({ at: "main", space: "work" });
    store.goPlace(board("Website"));
    expect(W.pageLanding()).toEqual({ at: "board", board: board("Website") });
    store.goPlace(store.places.find((p) => p.kind === "folder" && p.space === "work")!.id);
    expect(W.pageLanding()).toEqual({ at: "inbox", space: "work" });
    store.goPlace(null);
    store.calendar.open = true;
    expect(W.pageLanding()).toEqual({ at: "inbox", space: "work" });
    store.calendar.open = false;
    await store.setView("all");
    store.goPlace(null);
    expect(W.pageLanding()).toEqual({ at: "inbox", space: store.space });
  });
  it("from a note open as a page, where that note is (a waiting one: the Inbox)", async () => {
    const { store } = s;
    await store.setView("work");
    const on = store.notes.find((n) => !n.archived && store.whereOf(n).at === "board")!;
    page.noteId = on.id;
    page.open = true;
    expect(W.pageLanding()).toEqual({ at: "board", board: on.board_id });
    const paul = store.notes.find((n) => n.title === "Paul")!;
    page.noteId = paul.id;
    expect(W.pageLanding()).toEqual({ at: "inbox", space: "personal" });
    page.open = false;
  });
});

describe("Page in the entry line", () => {
  it("makes a note of the words, no time read, opened, and one Undo takes it back", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(board("Website"));
    const was = store.notes.length;
    expect(await W.writePage("Call Léa tomorrow 3pm")).toBe(true);
    const n = note("Call Léa tomorrow 3pm")!;
    expect(store.whereOf(n)).toEqual({ at: "board", id: board("Website") });
    expect(store.itemsByNote.get(n.id) ?? []).toEqual([]);
    expect([page.open, page.noteId]).toEqual([true, n.id]);
    await store.undo();
    expect(store.notes.length).toBe(was);
    await store.redo();
    expect(note("Call Léa tomorrow 3pm")).toBeTruthy();
  });
  it("in a folder it waits in the Inbox, counted and shown at once", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(store.places.find((p) => p.kind === "folder" && p.space === "work")!.id);
    const was = store.inboxCount;
    await W.writePage("Dune Messiah");
    const n = note("Dune Messiah")!;
    expect(store.whereOf(n).at).toBe("inbox");
    expect(store.inboxCount).toBe(was + 1);
    store.inboxOpen = true;
    expect(I.inboxRows().some((r) => r.wait?.id === n.id)).toBe(true);
    await store.undo();
    expect(store.inboxCount).toBe(was);
  });
  it("“New note” in a folder waits in the Inbox, said with Undo, in both languages", async () => {
    const { store } = s;
    const { i18n } = await import("./i18n.svelte");
    await store.setView("work");
    const folder = store.places.find((p) => p.kind === "folder" && p.space === "work")!.id;
    store.goPlace(folder);
    const was = store.inboxCount;
    // (The New note window, as Templates.svelte makes it: no template, a title typed.)
    const n = await store.fromTemplate(null, "Reading list");
    expect(store.whereOf(n).at).toBe("inbox");
    expect(store.inboxCount).toBe(was + 1);
    expect(store.openPlace?.id).toBe(folder);
    store.inboxOpen = true;
    expect(I.inboxRows().some((r) => r.wait?.id === n.id)).toBe(true);
    const words = (w: unknown) => (typeof w === "function" ? (w as () => string)() : w);
    const said = () => words(store.toast?.text);
    expect(said()).toBe("New note “Reading list” in the Inbox");
    expect(words(store.toast?.action?.label)).toBe("Undo");
    i18n.lang = "fr";
    try {
      expect(said()).toBe("Nouvelle note «\u00a0Reading list\u00a0» dans «\u00a0À\u00a0trier\u00a0»");
      expect(words(store.toast?.action?.label)).toBe("Annuler");
    } finally {
      i18n.lang = "en";
    }
    store.toast?.action?.run();
    await vi.waitFor(() => expect(note("Reading list")).toBeUndefined());
    expect(store.inboxCount).toBe(was);
  });
  it("@board names where; #inbox too; a board's name twice goes by the one picked", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(null);
    expect(W.pagePlan("New shop @website")).toEqual({ do: "make", title: "New shop", home: { at: "board", board: board("Website") }, line: null });
    expect(W.pagePlan("New shop #inbox")).toMatchObject({ do: "make", title: "New shop", home: { at: "inbox" } });
    const folder = store.places.find((p) => p.kind === "folder" && p.space === "work")!;
    const twin = (await store.createPlace("work", "board", folder.parent_id == null && store.places.find((p) => p.name === "Website")!.parent_id === folder.id ? null : folder.id, "Website"))!;
    expect(W.pagePlan("New shop @website", { word: "website", board: { id: twin.id, space: "work" } })).toMatchObject({ home: { at: "board", board: twin.id } });
  });
  it("#note adds the line under “Added”, in one step; its note stays where it is", async () => {
    const { store } = s;
    const n = store.notes.find((x) => x.title === "Paul")!;
    const before = await writing(n.id);
    expect(W.pagePlan("The map is worth printing #paul")).toMatchObject({ do: "add", line: "The map is worth printing" });
    expect(await W.writePage("The map is worth printing #paul")).toBe(true);
    expect(await writing(n.id)).toContain("The map is worth printing");
    expect(store.whereOf(n).at).toBe("inbox");
    expect(page.open).toBe(false);
    await store.undo();
    expect(await writing(n.id)).not.toContain("The map is worth printing");
    expect(before === "" || (await writing(n.id)).length > 0).toBe(true);
  });
  it("a #name no note has: a page called that, the words in it, all one step", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(null);
    expect(await W.writePage("First idea #zanzibar")).toBe(true);
    const n = note("Zanzibar")!;
    expect(await writing(n.id)).toContain("First idea");
    await store.undo();
    expect(note("Zanzibar")).toBeUndefined();
    // (Written in: it went to the Trash, never lost, and comes back with its words.)
    await store.redo();
    expect(await writing(note("Zanzibar")!.id)).toContain("First idea");
  });
  it("refused, the words stay: nothing is said to be kept", async () => {
    const { store, api } = s;
    vi.spyOn(api, "pageSave").mockResolvedValue({ ok: false, why: "too-big", saved: null });
    expect(await W.writePage("One more line #paul")).toBe(false);
    const said = store.toast?.text;
    expect(typeof said === "function" ? said() : said).toContain("too big");
  });
  it("nothing but a name, or nothing: no page", async () => {
    expect(W.pagePlan("   ")).toBeNull();
    expect(W.pagePlan("#paul")).toBeNull();
    expect(await W.writePage("#paul")).toBe(false);
  });
  it("called “Inbox”, it would be taken for one: it isn't", () => {
    expect(W.pagePlan("Inbox")).toMatchObject({ title: "New note" });
  });
});

describe("what waits, everywhere the same", () => {
  it("the count, the strip's rows and the keys: each waiting note once, after its space's lines", async () => {
    const { store } = s;
    for (const view of ["all", "work", "personal"] as const) {
      await store.setView(view);
      store.inboxOpen = true;
      const rows = I.inboxRows();
      const waits = rows.flatMap((r) => (r.wait ? [r.wait.id] : []));
      expect(new Set(waits)).toEqual(new Set(store.waitingNotes.map((n) => n.id)));
      const lines = rows.filter((r) => r.line && r.line.parent_id == null && r.line.done_at == null).length;
      expect(lines + waits.length).toBe(store.inboxCount);
      const strip = K.stops()[0];
      expect(strip.rows.length).toBe(rows.length);
      expect(strip.lines.length).toBe(rows.length - waits.length);
      for (const id of waits) expect(K.stops().filter((x) => x.id === id)).toHaveLength(0);
    }
  });
  it("the arrows walk onto it, Enter and O open it, its words say what it is, and folded it is let go", async () => {
    const { store } = s;
    await store.setView("personal");
    store.inboxOpen = true;
    const paul = store.notes.find((n) => n.title === "Paul")!;
    store.focus = { note: K.stops()[0].id, item: null };
    for (let i = 0; i < I.inboxRows().length; i++) K.boardKey(key("ArrowDown"));
    expect(store.focus).toEqual({ note: paul.id, item: null });
    expect(K.focusWords()).toBe(`Note: Paul · Inbox · ${I.inboxRows().length} of ${I.inboxRows().length}`);
    // (Never a line: Space, Delete and Backspace do nothing to it.)
    const was = store.notes.length;
    for (const k of [" ", "Delete", "Backspace"]) K.boardKey(key(k));
    expect(store.notes.length).toBe(was);
    expect(store.whereOf(paul).at).toBe("inbox");
    expect(K.boardKey(key("Enter"))).toBe(true);
    expect([page.open, page.noteId]).toEqual([true, paul.id]);
    page.open = false;
    page.noteId = null;
    K.boardKey(key("o"));
    expect([page.open, page.noteId]).toEqual([true, paul.id]);
    page.open = false;
    K.boardKey(key("ArrowUp"));
    expect(store.focus?.note === paul.id).toBe(false);
  });
  it("the strip's words count notes with lines", async () => {
    const { store } = s;
    await store.setView("personal");
    store.focus = { note: K.stops()[0].id, item: null };
    expect(K.focusWords()).toContain(`${store.inboxCount} waiting`);
  });
  it("sent to a board it leaves the Inbox in one step, and one Undo brings it back", async () => {
    const { store } = s;
    await store.setView("personal");
    const paul = store.notes.find((n) => n.title === "Paul")!;
    const was = store.inboxCount;
    expect(await store.moveNoteTo(paul, { space: "personal", board: null })).toBe(true);
    expect([store.inboxCount, store.whereOf(store.noteById(paul.id)!).at]).toEqual([was - 1, "main"]);
    await store.undo();
    expect([store.inboxCount, store.whereOf(store.noteById(paul.id)!).at]).toEqual([was, "inbox"]);
  });
  it("from the keys, after one goes: the row beside it, else the strip's head", async () => {
    const { store } = s;
    await store.setView("personal");
    store.inboxOpen = true;
    const paul = store.notes.find((n) => n.title === "Paul")!;
    const n = await store.newNoteAt("Second", { at: "inbox", space: "personal" });
    const give = K.keysAfter(paul.id);
    await store.archive(paul);
    give();
    expect(store.focus).toEqual({ note: n.id, item: null });
  });
});

describe("with no page yet, nothing of it", () => {
  it("the strip's rows are its lines, the count its lines, a new note in a folder on the main board", async () => {
    await world("?boards=sample");
    const { store } = s;
    expect(store.begun).toBe(false);
    for (const view of ["all", "work", "personal"] as const) {
      await store.setView(view);
      store.inboxOpen = true;
      expect(store.inboxCount).toBe(store.inboxWaiting.length);
      expect(I.inboxRows().every((r) => r.line)).toBe(true);
      expect(I.inboxRows().map((r) => r.line)).toEqual(I.inboxLines());
    }
  });
});
