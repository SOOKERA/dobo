// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What happens around "This is a… Book" (kinds.svelte.ts, over ?vault=sample): its board made, gone, wanted
// again; what is said; what the menus and the lists of things show of it. No book is ever lost by any of
// it, nor a detail, and each is one Undo step.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Cell, Note, Place, Ref } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let th: typeof import("./things.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  th = await import("./things.svelte");
});
afterEach(() => vi.restoreAllMocks());

const boards = (name: string): Place[] => s.store.places.filter((p) => p.name === name && s.store.boardSpaces.has(p.id));
const board = (name: string): Place => boards(name)[0];
const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!;
const where = (n: Pick<Note, "id">) => s.store.whereOf(s.store.noteById(n.id)!);
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
const cells = async (of: Ref): Promise<Record<string, Cell>> => (await s.api.detailsOf(of))?.cells ?? {};
/** Every note as a person sees it: its words, where it is, what it is, its details. */
async function all() {
  const e = await s.api.loadAll();
  const notes: Record<string, unknown> = {};
  for (const n of e.notes) notes[n.id] = [n.title, n.archived, n.space, s.store.noteById(n.id) && where(n), s.store.awayOf(n.id), s.store.kindOf(n)?.name, await cells({ note: n.id })];
  return {
    notes,
    kinds: e.kinds!.filter((x) => x.gone_at == null).map((x) => [x.id, x.name, x.symbol, x.place_id]),
    boards: e.places!.filter((p) => p.kind === "board").map((p) => [p.id, p.name, p.space, p.parent_id]).sort(),
  };
}
/** One change: one step, Undo leaves all as it was, Redo as it became. */
async function round(change: () => Promise<unknown>) {
  const was = await all();
  expect(await change()).toBeTruthy();
  const now = await all();
  expect(now).not.toEqual(was);
  await s.store.undo();
  expect(await all(), "one Undo takes all of it back").toEqual(was);
  await s.store.redo();
  expect(await all(), "Redo").toEqual(now);
}
const asks = () => vi.spyOn(th.ends, "question").mockImplementation(() => Promise.resolve(true));
const listsOf = async (place: number, id: string) => JSON.stringify(JSON.parse((await s.store.readPlacePage(place))!.doc)).split(`"${id}"`).length - 1;

describe("Books deleted", () => {
  it.each(["trash", "archive"] as const)("loses no book, nor a word of their details (%s)", async (how) => {
    asks();
    const b = board("Books");
    const book = kind("Book").id;
    const books = k.thingsOf(book);
    const was = new Map(await Promise.all(books.map(async (n) => [n.id, await cells({ note: n.id })] as const)));
    const there = books.filter((n) => where(n).at === "board" && (where(n) as { id: number }).id === b.id);
    expect(there.length).toBeGreaterThan(1);
    await round(() => th.endBoard(b, how));
    expect(boards("Books")).toEqual([]);
    expect(k.thingsOf(book).map((n) => n.id).sort()).toEqual(books.map((n) => n.id).sort());
    for (const n of there) expect(where(n)).toEqual({ at: "inbox" });
    for (const n of books) expect(await cells({ note: n.id })).toEqual(was.get(n.id));
  });

  it("then wanted again: its own board back with its page, those that waited on it again, one step", async () => {
    asks();
    const b = board("Books");
    const on = s.store.notesOn(b.id).map((n) => n.id).sort();
    const page = (await s.store.readPlacePage(b.id))!.doc;
    await th.endBoard(b, "trash");
    expect(k.boardWanted(kind("Book").id)).toEqual({ name: "Books", back: true });
    await round(() => k.wantBoard(kind("Book").id));
    await s.store.undo();
    await k.wantBoard(kind("Book").id);
    expect(said()).toBe(`Board “Books” is back, with its ${on.length} notes`);
    expect(board("Books").id).toBe(b.id);
    expect(s.store.notesOn(b.id).map((n) => n.id).sort()).toEqual(on);
    expect((await s.store.readPlacePage(b.id))!.doc).toBe(page);
    expect(k.boardWanted(kind("Book").id)).toBeNull();
  });

  it("gone for good, then wanted again: another one, under its name, with the list", async () => {
    asks();
    const b = board("Books");
    const book = kind("Book").id;
    await th.endBoard(b, "trash");
    await th.dropBoard(b);
    expect(k.boardWanted(book)).toEqual({ name: "Books", back: false });
    await round(() => k.wantBoard(book));
    const now = board("Books");
    expect(now.id).not.toBe(b.id);
    expect([kind("Book").place_id, now.space]).toEqual([now.id, "personal"]);
    expect(await listsOf(now.id, book)).toBe(1);
    expect(k.thingsOf(book).every((n) => where(n).at !== "inbox")).toBe(true);
  });

  it("a board called Books made by hand meanwhile is used, the one in the Trash left there", async () => {
    asks();
    const b = board("Books");
    await th.endBoard(b, "trash");
    const mine = (await s.store.createPlace("personal", "board", null, "books"))!;
    const was = await all();
    expect(await k.wantBoard(kind("Book").id)).toBe(true);
    expect(kind("Book").place_id).toBe(mine.id);
    // (A board keeps the note of its own that its first words made.)
    await s.store.undo();
    const own = s.store.noteOfBoard(mine.id)!;
    const back = await all();
    delete back.notes[own.id];
    expect(back).toEqual(was);
    await s.store.redo();
    expect(kind("Book").place_id).toBe(mine.id);
    expect(s.store.awayBoards.map((x) => x.place.id)).toContain(b.id);
  });

  it("one more Book doesn't bring it back; the first again does", async () => {
    asks();
    const b = board("Books");
    const book = kind("Book").id;
    await th.endBoard(b, "trash");
    await k.giveKind({ note: note("Onion soup").id }, book);
    expect(boards("Books")).toEqual([]);
    for (const n of k.thingsOf(book)) await k.giveKind({ note: n.id }, null);
    const waits = s.store.notes.find((n) => n.title === "Dune")!;
    expect(where(waits)).toEqual({ at: "inbox" });
    await round(() => k.giveKind({ note: waits.id }, book));
    expect(board("Books").id).toBe(b.id);
    expect(where(waits)).toEqual({ at: "board", id: b.id });
  });
});

describe("a kind back and forth", () => {
  it("Book, Recipe, nothing, Film, Book: every detail of each is as it was left", async () => {
    const dune = { note: note("Dune").id };
    const [book, recipe] = [kind("Book").id, kind("Recipe").id];
    /** What its page shows: the details of what it is. */
    const shown = async () => {
      const now = await cells(dune);
      return Object.fromEntries(k.fieldsOf(k.kindOfRef(dune)?.id ?? "").flatMap((f) => (now[f.id] === undefined ? [] : [[f.name, now[f.id]]])));
    };
    const was = await shown();
    expect(Object.keys(was).length).toBeGreaterThan(2);
    await k.giveKind(dune, recipe);
    const own = k.fieldsOf(recipe).find((f) => f.type === "text" || f.type === "number")!;
    await k.setCell(dune, own.id, own.type === "number" ? 4 : "Slow");
    const asRecipe = await shown();
    for (let i = 0; i < 3; i++) {
      await k.giveKind(dune, null);
      expect(await shown()).toEqual({});
      await k.makeKind(`Film ${i}`, { of: dune });
      await k.giveKind(dune, recipe);
      expect(await shown()).toEqual(asRecipe);
      await k.giveKind(dune, book);
      expect(await shown()).toEqual(was);
    }
    // (And all the way back.)
    for (let i = 0; i < 14; i++) await s.store.undo();
    expect(await shown()).toEqual(was);
    expect(where({ id: dune.note })).toEqual({ at: "board", id: board("Books").id });
    expect(k.liveKinds().map((x) => x.name)).toEqual(["Person", "Book", "Recipe", "Client", "Project"]);
  });

  it("taken out and typed again, its board gone meanwhile: both are back, with every detail", async () => {
    const book = kind("Book").id;
    const b = board("Books");
    const books = k.thingsOf(book).map((n) => n.id).sort();
    const was = await cells({ note: note("Dune").id });
    await k.takeOutKind(book);
    expect(said()).toContain("“Book” is removed");
    // (An ordinary board from then on: its notes may go with it.)
    asks();
    await th.endBoard(b, "trash");
    await round(() => k.makeKind("book"));
    expect(kind("Book").place_id).toBe(b.id);
    expect(board("Books").id).toBe(b.id);
    expect(k.thingsOf(book).map((n) => n.id).sort()).toEqual(books);
    expect(await cells({ note: note("Dune").id })).toEqual(was);
    expect(await listsOf(b.id, book), "never its list twice").toBe(1);
  });
});

describe("the first of a kind", () => {
  it("from the Inbox: the kind, its board, the note on it, one step; said, and its row lit", async () => {
    const n = (await s.store.newNoteAt("Playtime", { at: "inbox", space: "personal" }))!;
    await round(() => k.makeKind("Film", { of: { note: n.id } }));
    await s.store.undo();
    await k.makeKind("Film", { of: { note: n.id } });
    expect(where(n)).toEqual({ at: "board", id: board("Films").id });
    expect(said()).toBe("“Films” is in the boards’ tree");
    const { placeUi } = await import("./placeUi.svelte");
    expect(placeUi.flash?.key).toBe(String(board("Films").id));
  });
  it("“Add” in a list makes a Book in one step, and one Undo leaves nothing of it", async () => {
    const book = kind("Book").id;
    const notes = s.store.notes.length;
    await round(() => s.store.newThingAt("The Waves", { at: "board", board: board("Books").id }, book));
    expect(s.store.kindOf(note("The Waves"))?.id).toBe(book);
    await s.store.undo();
    expect(s.store.notes).toHaveLength(notes);
    // Refused: no plain note is left behind.
    const steps = (s.store.history as unknown as { past: unknown[] }).past.length;
    expect(await s.store.newThingAt("Lost", { at: "board", board: board("Books").id }, "f".repeat(32))).toBeNull();
    expect(note("Lost")).toBeUndefined();
    expect((s.store.history as unknown as { past: unknown[] }).past).toHaveLength(steps);
  });
});

describe("a project ticked off", () => {
  it("on the Wall, its client's total follows; unticked, it is back", async () => {
    const [project, client] = [kind("Project"), kind("Client")];
    const open = k.fieldsOf(client.id).find((f) => f.name === "Open")!;
    const site = s.store.noteOfBoard(board("Website").id) ?? note("Website");
    expect(s.store.kindOf(site)?.id).toBe(project.id);
    const line = (await s.store.addLine(site.id, "Last check", "task"))!;
    s.api.onEvent("vault-changed", (p) => (s.store as unknown as { tellVault(x: object): void }).tellVault({ rows: [], ...(p as object) }));
    const bois = new k.ThingDetails(() => ({ note: note("Atelier Bois").id }));
    const stop = bois.start();
    await vi.waitFor(async () => expect(bois.cells[open.id]).toEqual((await cells({ note: note("Atelier Bois").id }))[open.id]));
    const was = bois.cells[open.id] as number;
    expect(was).toBeGreaterThan(0);
    // (A tick on the Wall is the store's own, as anywhere.)
    await s.store.toggleDone(s.store.items.find((i) => i.id === line.id)!);
    await vi.waitFor(() => expect(bois.cells[open.id] ?? 0).toBe(was - 1));
    await s.store.undo();
    await vi.waitFor(() => expect(bois.cells[open.id]).toBe(was));
    stop();
  });
});

describe("what is said", () => {
  it("moved, it says where; seen on its board, nothing; out of sight, what it is now", async () => {
    await s.store.setView("personal");
    s.store.goPlace(board("Books").id);
    const dune = { note: note("Dune").id };
    await k.giveKind(dune, kind("Recipe").id);
    expect(said()).toBe("Moved to Recipes");
    await k.giveKind(dune, kind("Book").id);
    s.store.toast = null;
    await k.giveKind(dune, null);
    expect(said()).toBeUndefined();
    await s.store.setView("work");
    await k.giveKind({ place: board("Trade shows").id }, kind("Project").id);
    expect(said()).toBe("“Trade shows” is now: Project");
    await k.giveKind({ place: board("Trade shows").id }, null);
    expect(said()).toBe("“Trade shows” is nothing in particular now");
  });
});

describe("the menus, and the signs", () => {
  it("“This is a…” on a note, a board and what waits; never on the Inbox, a kind's board, what is put away", async () => {
    const { kindLines } = await import("./kindLines.svelte");
    const labels = (of: Ref) => kindLines(of).map((l) => l.label);
    expect(labels({ note: note("Welcome screen").id })).toEqual(["This is a…"]);
    expect(labels({ place: board("Trade shows").id })).toEqual(["This is a…"]);
    expect(labels({ note: note("Dune").id })).toEqual(["This is something else…"]);
    expect(labels({ place: board("Books").id })).toEqual([]);
    const inbox = [...s.store.inboxIds][0];
    if (inbox != null) expect(labels({ note: inbox })).toEqual([]);
    const waits = (await s.store.newNoteAt("Later", { at: "inbox", space: "work" }))!;
    expect(labels({ note: waits.id })).toEqual(["This is a…"]);
    await s.store.archive(s.store.noteById(note("Dune").id)!);
    expect(labels({ note: note("Dune").id })).toEqual([]);
    const { kindsUi } = await import("./kindsUi.svelte");
    kindLines({ note: waits.id })[0].run({ x: 4, y: 5 });
    expect(kindsUi.pick).toEqual({ of: { note: waits.id }, at: { x: 4, y: 5 } });
  });
  it("who never opened a page sees nothing new", async () => {
    vi.resetModules();
    s = await (await import("./testStore")).testStore("?boards=sample");
    const { kindLines } = await import("./kindLines.svelte");
    const signs = await import("./kindSigns.svelte");
    expect(s.store.begun).toBe(false);
    for (const n of s.store.notes) expect([kindLines({ note: n.id }), signs.signOfNote(n.id)]).toEqual([[], null]);
    for (const p of s.store.places) expect([kindLines({ place: p.id }), signs.signOfBoard(p.id)]).toEqual([[], null]);
  });
  it("a Book has its symbol in its colour; Books its kind's, until Book is taken out; a Project's board its square", async () => {
    const signs = await import("./kindSigns.svelte");
    expect(signs.signOfNote(note("Dune").id)).toMatchObject({ sign: "book", name: "Dune" });
    expect(signs.signOfNote(note("Welcome screen").id)).toBeNull();
    expect(signs.signOfBoard(board("Books").id)).toBe("book");
    expect(signs.signOfBoard(board("Website").id)).toBeNull();
    await k.changeKind(kind("Book").id, { symbol: "star" });
    expect(signs.signOfBoard(board("Books").id)).toBe("star");
    await k.changeKind(kind("Book").id, { symbol: "comet" });
    expect(signs.signOfBoard(board("Books").id), "a newer Dobo's").toBeNull();
    await k.takeOutKind(kind("Book").id);
    expect([signs.signOfBoard(board("Books").id), signs.signOfNote(note("Dune").id)]).toEqual([null, null]);
  });
});
