// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The vault in the store, over the preview's world (?vault=sample): its lists read with the notes;
// a change taken in whole, at once (nothing a person has is ever left off the board, or left on it
// once gone); one Undo step that takes it back and does it again, its walls with it; a refusal said,
// nothing changed; what the other parts ask of it (an address, a line's link, a board's page).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import { vaultWords } from "./vaultWords";
import { mainKey, placeKey } from "./placeNav";
import type { Everything, Note, VaultChanged, VaultStep } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
// (A store of its own for each test, and the very walls and page that store uses.)
let wall: (typeof import("./wall.svelte"))["wall"];
let page: (typeof import("./page.svelte"))["page"];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  wall = (await import("./wall.svelte")).wall;
  page = (await import("./page.svelte")).page;
});
afterEach(() => vi.restoreAllMocks());

const board = (name: string) => s.store.places.find((p) => p.name === name)!.id;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === board(on)))!;
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
const doc = (words: string) => JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "p0" }, content: [{ type: "text", text: words }] }] });
/** Nothing changed, in this shape, to fill in. */
const nothing = (): VaultChanged => ({ notes: [], gone_notes: [], places: null, things: [], gone_things: [], pages: [], gone_pages: [], kinds: [], fields: [], rows: [], results: [], settings: {}, quiet: [], undo: null });

/** What the store holds and what is saved, side by side: the same rows, whatever their order. */
async function likeSaved(why = "") {
  const e: Everything = await s.api.loadAll();
  const by = <T>(list: readonly T[], key: (x: T) => string | number) => [...list].map((x) => structuredClone(x)).sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const { store } = s;
  expect(by(store.notes, (n) => n.id), `${why}: notes`).toEqual(by(e.notes, (n) => n.id));
  expect(by(store.places, (p) => p.id), `${why}: places`).toEqual(by(e.places!, (p) => p.id));
  expect(by(store.things, (t) => t.address), `${why}: things`).toEqual(by(e.things!, (t) => t.address));
  expect(by(store.pages, (p) => p.address), `${why}: pages`).toEqual(by(e.pages!, (p) => p.address));
  expect(by(store.kinds, (k) => k.id), `${why}: kinds`).toEqual(by(e.kinds!, (k) => k.id));
  expect(by(store.fields, (f) => f.id), `${why}: fields`).toEqual(by(e.fields!, (f) => f.id));
  expect(store.settings.board_steps ?? null, `${why}: the saved columns`).toEqual(e.settings.board_steps ?? null);
}

describe("the lists read with the notes", () => {
  it("kinds, details, pins and lines' links, and things by each way to ask", async () => {
    const { store, api } = s;
    const e = await api.loadAll();
    expect(store.kinds).toEqual(e.kinds);
    expect(store.fields).toEqual(e.fields);
    expect(store.marks).toEqual(e.marks);
    expect(store.lineLinks).toEqual(e.line_links);
    expect(store.kinds.length).toBeGreaterThan(0);
    const site = store.thingOfPlace(board("Website"))!;
    expect(store.thingOfNote(site.note_id!)).toBe(site);
    expect(store.thingAt(site.address)).toBe(site);
    expect(store.pageOfBoard(board("Website"))).toBe(store.pageOf(site.note_id!));
    const l = store.lineLinks[0];
    expect(store.linkOfLine(l.item_id)).toBe(l);
    const book = store.kindById(store.kindOf(note("Dune"))!.id)!;
    expect(book.name).toBe("Book");
  });
  it("read again as they were, they are the very same lists (nothing drawn again)", async () => {
    const { store } = s;
    const was = [store.things, store.kinds, store.fields, store.marks, store.lineLinks, store.pages];
    await store.reload();
    for (const [i, l] of [store.things, store.kinds, store.fields, store.marks, store.lineLinks, store.pages].entries()) expect(l, String(i)).toBe(was[i]);
  });
  it("an older Dobo's answer, without them: empty", async () => {
    const { store, api } = s;
    const usual = api.loadAll;
    api.loadAll = async () => {
      const { kinds: _, fields: __, marks: ___, line_links: ____, things: _____, ...rest } = await usual();
      return rest as Everything;
    };
    await store.reload();
    api.loadAll = usual;
    expect([store.things, store.kinds, store.fields, store.marks, store.lineLinks]).toEqual([[], [], [], [], []]);
  });
  it("a page given a kind with nothing written stays known (revision 0); one with neither goes", async () => {
    const { store, api } = s;
    const n = store.notes.find((x) => !store.pageOf(x) && !x.archived && !store.inboxIds.has(x.id) && !store.thingOfNote(x.id)?.place_id)!;
    const a = await store.vaultDo("Archived", () => api.vaultWrite([{ do: "give", of: { note: n.id }, kind: store.kinds[0].id }]));
    expect(a).not.toBeNull();
    expect(store.pageOf(n)).toMatchObject({ rev: 0, kind: store.kinds[0].id });
    await store.savePage(n.id, 0, doc(""));
    expect(store.pageOf(n)?.kind).toBe(store.kinds[0].id);
    await likeSaved();
  });
  it("a kind or a detail changed alone is seen at the next read", async () => {
    const { store, api } = s;
    const p = store.pages[0];
    const usual = api.loadAll;
    api.loadAll = async () => {
      const e = await usual();
      return { ...e, pages: e.pages!.map((x) => (x.address === p.address ? { ...x, krev: x.krev + 1, details: x.details + 1 } : x)) };
    };
    await store.reload();
    api.loadAll = usual;
    expect(store.pages.find((x) => x.address === p.address)).toMatchObject({ krev: p.krev + 1, details: p.details + 1 });
  });
});

describe("begun", () => {
  it("a first page, anywhere, begins it", async () => {
    vi.resetModules();
    const t = await (await import("./testStore")).testStore();
    expect(t.store.begun).toBe(false);
    const n = t.store.notes.find((x) => x.title !== "Inbox")!;
    await t.store.savePage(n.id, 0, doc("First words"));
    expect(t.store.begun).toBe(true);
  });
});

describe("a change taken in", () => {
  /** Each change, its Undo, its Redo, its Undo again: what the store holds is what is saved, each
   * time, and a first and a last Undo leave the very same. */
  async function round(label: string, change: () => Promise<VaultChanged | null>) {
    const { store } = s;
    const a = await change();
    expect(a, label).not.toBeNull();
    await likeSaved(label);
    for (const way of ["undo", "redo", "undo"] as const) {
      await store[way]();
      await likeSaved(`${label}, ${way}`);
    }
    return a!;
  }
  it("a note to another board, home, the Inbox and back; a note made a board and back", async () => {
    const { store, api } = s;
    const n = note("Words", "Website");
    await round("board", () => store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "board", board: board("Photos") })));
    await round("inbox", () => store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "inbox", space: "work" })));
    await round("make", () => store.vaultDo("Board added", () => api.makeBoard(n.id, null)));
    await round("unmake", () => store.vaultDo("Board deleted", () => api.unmakeBoard(board("Website"))));
  });
  it("a board to the Trash with its notes, or without; to the other space; a kind made, given, filled", async () => {
    const { store, api } = s;
    await round("with", () => store.vaultDo("Board deleted", () => api.putAwayPlace(board("Website"), "trash", true)));
    await round("without", () => store.vaultDo("Board deleted", () => api.putAwayPlace(board("Website"), "archive", false)));
    await round("space", () => store.vaultDo("Moved to Personal", () => api.placeSpace(board("Website"), "personal")));
    const id = "c0".repeat(16);
    await round("kind", () => store.vaultDo("Archived", () => api.vaultWrite([{ do: "kind_make", id, name: "Tool", symbol: "book", sort: 9, home: null }, { do: "give", of: { note: note("Launch").id }, kind: id }])));
  });
  it("its notes in the Trash are there at once, and leave it with the Undo", async () => {
    const { store, api } = s;
    const ids = store.notes.filter((n) => n.board_id === board("Website") && store.thingOfNote(n.id)?.place_id == null).map((n) => n.id);
    // (Its fifth, Photos, is a board.)
    expect(ids.length).toBe(4);
    await store.vaultDo("Board deleted", () => api.putAwayPlace(board("Website"), "trash", true));
    expect(ids.every((id) => store.inTrash(id))).toBe(true);
    await store.undo();
    expect(ids.some((id) => store.inTrash(id))).toBe(false);
    expect(ids.every((id) => store.notes.some((n) => n.id === id && !n.archived))).toBe(true);
  });
  it("only the rows it names are touched: every other note, line, page and thing is the same object", () => {
    const { store } = s;
    const n = note("Words", "Website");
    const [notes, items, pictures, things, pages] = [store.notes, store.items, store.pictures, store.things, store.pages];
    void store.tookIn({ ...nothing(), notes: [{ ...n, title: "Other words" }] });
    expect(store.noteById(n.id)?.title).toBe("Other words");
    expect(store.notes.length).toBe(notes.length);
    expect(store.notes.filter((x) => x.id !== n.id).every((x) => notes.includes(x))).toBe(true);
    expect([store.items, store.pictures, store.things, store.pages]).toEqual([items, pictures, things, pages]);
    expect(store.items).toBe(items);
    expect(store.things).toBe(things);
    expect(store.pages).toBe(pages);
  });
  it("a note gone takes its lines, its pictures and its page off with it, and the keyboard's place", () => {
    const { store } = s;
    const n = note("Words", "Website");
    const others = store.items.filter((i) => i.note_id !== n.id).length;
    store.focus = { note: n.id, item: null };
    void store.tookIn({ ...nothing(), gone_notes: [n.id] });
    expect(store.notes.some((x) => x.id === n.id)).toBe(false);
    expect(store.items.length).toBe(others);
    expect(store.pageOf(n.id)).toBeUndefined();
    expect(store.focus).toBeNull();
  });
  it("its lists' rows and results are told to who asked, until they stop", () => {
    const { store } = s;
    const heard: unknown[] = [];
    const stop = store.onVaultNews((x) => void heard.push(x));
    const results = [{ address: "a", field: "f", cell: 3 }];
    void store.tookIn({ ...nothing(), results });
    stop();
    void store.tookIn({ ...nothing(), results });
    expect(heard).toEqual([{ rows: [], results, all: false }]);
  });
});

describe("one Undo step", () => {
  it("is recorded once, under its words; nothing changed, none", async () => {
    const { store, api } = s;
    const n = note("Words", "Website");
    const record = vi.spyOn(store.history, "record");
    await store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "board", board: board("Photos") }));
    expect(record).toHaveBeenCalledTimes(1);
    // (There already: an answer, no step.)
    expect(await store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "board", board: board("Photos") }))).not.toBeNull();
    expect(record).toHaveBeenCalledTimes(1);
  });
  it("sends back the step the last answer gave, each time", async () => {
    const { store, api } = s;
    const sent: VaultStep[] = [];
    const usual = api.vaultUndo;
    api.vaultUndo = (step) => (sent.push(step), usual(step));
    await store.vaultDo("Moved to another board", () => api.setHome([note("Words", "Website").id], { at: "board", board: board("Photos") }));
    for (const way of ["undo", "redo", "undo", "redo"] as const) await store[way]();
    api.vaultUndo = usual;
    expect(sent.length).toBe(4);
    expect(note("Words", "Photos")).toBeDefined();
  });
  it("the notes' rows on their walls go and come back in the same tick, each as it was", async () => {
    const { store, api } = s;
    const n = note("Words", "Website");
    const [from, to] = [placeKey(board("Website")), placeKey(board("Photos"))];
    const moved = vi.spyOn(wall, "notesMoved");
    await store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "board", board: board("Photos") }));
    expect(moved).toHaveBeenLastCalledWith([{ id: n.id, from, to }]);
    await store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "main", space: "work" }));
    expect(moved).toHaveBeenLastCalledWith([{ id: n.id, from: to, to: mainKey("work") }]);
    // (Put away with its board, a note keeps its spot there.)
    moved.mockClear();
    await store.vaultDo("Board deleted", () => api.putAwayPlace(board("Website"), "archive", true));
    for (const c of moved.mock.calls) expect(c[0]).toEqual([]);
  });
  it("its walls refused: the notes are put back, nothing left half done, no step", async () => {
    const { store, api } = s;
    const n = note("Words", "Website");
    const record = vi.spyOn(store.history, "record");
    vi.spyOn(wall, "notesMoved").mockReturnValue({ run: () => Promise.reject(new Error("full")), back: async () => {} });
    expect(await store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "board", board: board("Photos") }))).toBeNull();
    expect(store.noteById(n.id)?.board_id).toBe(board("Website"));
    expect(record).not.toHaveBeenCalled();
    await likeSaved();
  });
});

describe("a refusal", () => {
  it("is said in its words, with nothing changed and no step", async () => {
    const { store, api } = s;
    const was = [store.notes, store.places, store.things];
    const record = vi.spyOn(store.history, "record");
    expect(await store.vaultDo("Moved to another board", () => api.setHome([store.inboxIds.values().next().value!], { at: "board", board: board("Photos") }))).toBeNull();
    expect(said()).toBe("The Inbox can’t do that.");
    expect(said()).toBe(vaultWords({ why: "inbox", names: [] }));
    expect([store.notes, store.places, store.things]).toEqual(was);
    expect(record).not.toHaveBeenCalled();
  });
  it("of an Undo: said, the step kept to be tried again", async () => {
    const { store, api } = s;
    const n = note("Words", "Website");
    await store.vaultDo("Moved to another board", () => api.setHome([n.id], { at: "board", board: board("Photos") }));
    const usual = api.vaultUndo;
    api.vaultUndo = () => Promise.resolve({ ok: false, why: "away", names: [] });
    await store.undo();
    api.vaultUndo = usual;
    expect(said()).toBe("Put it back first.");
    expect(store.noteById(n.id)?.board_id).toBe(board("Photos"));
    await store.undo();
    expect(store.noteById(n.id)?.board_id).toBe(board("Website"));
  });
});

describe("what the other parts ask of it", () => {
  it("moveHome: a note waits in the Inbox, counted there, on no board; its Undo", async () => {
    const { store } = s;
    const n = note("Words", "Website");
    const had = store.inboxCount;
    expect(await store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to another board")).toBe(true);
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
    expect(store.inboxCount).toBe(had + 1);
    await store.undo();
    expect(store.inboxCount).toBe(had);
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "board", id: board("Website") });
  });
  it("a waiting note given a board the older way waits no more, even back on the main board", async () => {
    const { store } = s;
    const n = note("Words", "Website");
    await store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to another board");
    await store.setNoteBoard(store.noteById(n.id)!, board("Photos"));
    await store.setNoteBoard(store.noteById(n.id)!, null);
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "main" });
    await likeSaved();
  });
  it("addressOf: the one it has, else one made and known from then on", async () => {
    const { store, api } = s;
    const ask = vi.spyOn(api, "addressFor");
    const site = store.thingOfPlace(board("Website"))!;
    expect(await store.addressOf({ place: board("Website") })).toBe(site.address);
    expect(ask).not.toHaveBeenCalled();
    const n = await store.fromTemplate(null, "Nothing links to it yet");
    expect(store.thingOfNote(n.id)).toBeUndefined();
    const made = await store.addressOf({ note: n.id });
    expect(store.thingOfNote(n.id)?.address).toBe(made);
    expect(await store.addressOf({ note: store.inboxIds.values().next().value! })).toBeNull();
    await likeSaved();
  });
  it("a line's link: set, replaced, taken off, each one step", async () => {
    const { store } = s;
    const line = store.items.find((i) => i.text === "Check every link")!.id;
    const [dune, site] = [(await store.addressOf({ note: note("Dune").id }))!, store.thingOfPlace(board("Website"))!.address];
    expect(await store.setLineLink(line, dune, "Edit")).toBe(true);
    expect(await store.setLineLink(line, site, "Edit")).toBe(true);
    expect(store.linkOfLine(line)?.dst).toBe(site);
    await store.undo();
    expect(store.linkOfLine(line)?.dst).toBe(dune);
    await store.undo();
    expect(store.linkOfLine(line)).toBeUndefined();
    await store.redo();
    expect(store.linkOfLine(line)?.dst).toBe(dune);
    expect((await s.api.loadAll()).line_links!.find((l) => l.item_id === line)?.dst).toBe(dune);
  });
  it("a board's page: its own note made by its first words, then the same page", async () => {
    const { store } = s;
    const id = board("Opening hours");
    expect(store.thingOfPlace(id)?.note_id ?? null).toBeNull();
    expect(await store.readPlacePage(id)).toBeNull();
    const a = await store.savePlacePage(id, 0, doc("Nine to six"));
    expect(a.ok).toBe(true);
    const own = store.thingOfPlace(id)!.note_id!;
    expect(store.noteById(own)?.title).toBe("Opening hours");
    expect(store.whereOf(store.noteById(own)!)).toEqual({ at: "home", id });
    expect(store.pageOfBoard(id)?.summary).toContain("Nine to six");
    expect((await store.readPlacePage(id))?.rev).toBe(1);
    await likeSaved();
  });
  it("a line on a board that has no note yet: the note made with it; its Undo takes the line, the note stays at home", async () => {
    const { store } = s;
    const id = board("Opening hours");
    const it = (await store.placeLine(id, "Print the sign", "task"))!;
    const own = store.thingOfPlace(id)!.note_id!;
    expect(it.note_id).toBe(own);
    await store.undo();
    expect(store.items.some((i) => i.id === it.id)).toBe(false);
    expect(store.noteById(own)).toBeDefined();
    const second = (await store.placeLine(id, "Ring the painter", "task"))!;
    expect(second.note_id).toBe(own);
    await likeSaved();
  });
  it("a note made waiting in the Inbox is there from its first moment, not on the main board; Undo and Redo", async () => {
    const { store } = s;
    const seen: string[] = [];
    const usual = s.api.createNote;
    s.api.createNote = async (...a) => {
      const n = await usual(...a);
      seen.push(`${a[5]}`);
      return n;
    };
    const n = await store.newNoteAt("Dune, again", { at: "inbox", space: "personal" });
    s.api.createNote = usual;
    expect(seen).toEqual(["true"]);
    expect(store.whereOf(n)).toEqual({ at: "inbox" });
    expect(n.space).toBe("personal");
    await store.undo();
    expect(store.notes.some((x) => x.id === n.id)).toBe(false);
    await store.redo();
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
    await likeSaved();
    const on = await store.newNoteAt("On a board", { at: "board", board: board("Photos") });
    expect(store.whereOf(on)).toEqual({ at: "board", id: board("Photos") });
  });
  it("opened and pinned are kept", async () => {
    const { store } = s;
    const n = note("Garden");
    await store.opened({ note: n.id });
    const a = store.thingOfNote(n.id)!.address;
    expect(store.markOf(a)?.opened_at).toBeGreaterThan(0);
    expect(await store.pin({ note: n.id }, 3)).toBe(true);
    expect(store.markOf(a)?.pin).toBe(3);
    expect((await s.api.loadAll()).marks!.find((m) => m.address === a)?.pin).toBe(3);
  });
  it("the page open on a note that goes is saved, then closed", async () => {
    const { store, api } = s;
    const n = note("Words", "Website");
    await page.openPage(n.id, "menu");
    await store.vaultDo("Board deleted", () => api.putAwayPlace(board("Website"), "trash", true), { leaves: [n.id] });
    expect(page.open).toBe(false);
  });
});
