// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Kinds, their details and a thing's own, over the preview's world (?vault=sample): each change is one
// Undo step, whole, and leaves what is saved and what is shown the same; nothing typed is lost by any.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Cell, Note, Ref } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
});
afterEach(() => vi.restoreAllMocks());

const board = (name: string) => s.store.places.find((p) => p.name === name && s.store.boardSpaces.has(p.id))!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === board(on).id))!;
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!;
const field = (of: string, name: string) => k.fieldsOf(kind(of).id).find((f) => f.name === name)!;
const cells = async (of: Ref): Promise<Record<string, Cell>> => (await s.api.detailsOf(of))?.cells ?? {};
const where = (n: Note) => s.store.whereOf(s.store.noteById(n.id)!);
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
/** Everything kept of kinds and of where notes are, in an order of its own. */
async function all() {
  const e = await s.api.loadAll();
  const by = <T>(list: readonly T[], key: (x: T) => unknown) => [...list].map((x) => structuredClone(x)).sort((a, b) => (String(key(a)) < String(key(b)) ? -1 : 1));
  return {
    kinds: by(e.kinds!.filter((x) => x.gone_at == null), (x) => x.id),
    fields: by(e.fields!.filter((x) => x.gone_at == null), (x) => x.id),
    is: by(e.pages!.filter((p) => p.kind).map((p) => [p.address, p.kind]), (x) => x[0]),
    notes: by(e.notes.map((n) => [n.id, n.board_id, n.archived]), (x) => x[0]),
    waits: by(e.things!.filter((t) => t.waiting).map((t) => t.address), (x) => x),
    boards: by(e.places!.map((p) => [p.id, p.name, p.kind]), (x) => x[0]),
  };
}
/** The store as the file has it. */
async function likeSaved() {
  const e = await s.api.loadAll();
  const ids = <T extends { id: string }>(l: readonly T[]) => [...l].map((x) => structuredClone(x)).sort((a, b) => (a.id < b.id ? -1 : 1));
  expect(ids(s.store.kinds)).toEqual(ids(e.kinds!));
  expect(ids(s.store.fields)).toEqual(ids(e.fields!));
}
/** One change: one step, its Undo leaves all as it was, its Redo as it became. */
async function round(change: () => Promise<unknown>) {
  const was = await all();
  expect(await change()).toBeTruthy();
  const now = await all();
  expect(now).not.toEqual(was);
  await likeSaved();
  await s.store.undo();
  expect(await all(), "one Undo takes all of it back").toEqual(was);
  await likeSaved();
  await s.store.redo();
  expect(await all(), "Redo").toEqual(now);
  await likeSaved();
}

describe("read", () => {
  it("kinds and details in their order, those taken out aside; a thing's kind, a board's too", async () => {
    expect(k.liveKinds().map((x) => x.name)).toEqual(["Person", "Book", "Recipe", "Client", "Project"]);
    expect(k.fieldsOf(kind("Book").id).map((f) => f.name)).toEqual(["Author", "Status", "Rating", "Finished", "Lent to"]);
    expect(k.kindOfRef({ note: note("Dune").id })?.name).toBe("Book");
    expect(k.kindOfRef({ place: board("Books").id })).toBeUndefined();
    expect(k.thingsOf(kind("Book").id)).toHaveLength(8);
    await k.takeOutKind(kind("Person").id);
    expect(k.liveKinds().map((x) => x.name)).not.toContain("Person");
    expect(k.kindOfRef({ note: note("Paul").id })).toBeUndefined();
    expect(k.kindNamed("person")?.gone_at).not.toBeNull();
  });
  it("what is behind “2 more”: a quiet detail with nothing in it", () => {
    const of = k.fieldsOf(kind("Book").id);
    const lent = field("Book", "Lent to");
    expect(k.splitDetails(of, {}).more).toEqual([lent]);
    expect(k.splitDetails(of, { [lent.id]: ["x"] })).toEqual({ shown: of, more: [] });
  });
});

describe("this is a…", () => {
  it("given to a note on a board, it stays there; one Undo", async () => {
    const n = note("Welcome screen");
    const at = where(n);
    await round(() => k.giveKind({ note: n.id }, kind("Project").id));
    expect(where(n)).toEqual(at);
  });
  it("a note waiting in the Inbox goes to the board of what it is", async () => {
    const n = (await s.store.newNoteAt("The Waves", { at: "inbox", space: "personal" }))!;
    await round(() => k.giveKind({ note: n.id }, kind("Book").id));
    expect(where(n)).toEqual({ at: "board", id: board("Books").id });
  });
  it("a Book made a Recipe leaves Books for Recipes, its details kept for the day it is a Book again", async () => {
    const dune = note("Dune");
    const was = await cells({ note: dune.id });
    await round(() => k.giveKind({ note: dune.id }, kind("Recipe").id));
    expect(where(dune)).toEqual({ at: "board", id: board("Recipes").id });
    await k.giveKind({ note: dune.id }, kind("Book").id);
    expect(where(dune)).toEqual({ at: "board", id: board("Books").id });
    expect(await cells({ note: dune.id })).toEqual(was);
  });
  it("a Book that lives elsewhere stays there; with none, it stays on Books", async () => {
    const don = note("The Design of Everyday Things");
    const at = where(don);
    await k.giveKind({ note: don.id }, kind("Recipe").id);
    expect(where(don)).toEqual(at);
    const dune = note("Dune");
    await round(() => k.giveKind({ note: dune.id }, null));
    expect(where(dune)).toEqual({ at: "board", id: board("Books").id });
  });
  it("a board, whose own note is made for it", async () => {
    const b = board("Trade shows");
    expect(s.store.thingOfPlace(b.id)?.note_id ?? null).toBeNull();
    expect(await k.giveKind({ place: b.id }, kind("Project").id)).toBe(true);
    expect(k.kindOfRef({ place: b.id })?.name).toBe("Project");
    await s.store.undo();
    expect(k.kindOfRef({ place: b.id })).toBeUndefined();
  });
});

describe("a new one", () => {
  it("the first Film: the kind, its board with its list, and the note on it from the Inbox, in one step", async () => {
    const n = (await s.store.newNoteAt("Playtime", { at: "inbox", space: "personal" }))!;
    let id: string | null = null;
    await round(async () => (id = await k.makeKind("Film", { symbol: "film", of: { note: n.id } })));
    const films = board("Films");
    expect(films.space).toBe("personal");
    expect(kind("Film")).toMatchObject({ id, symbol: "film", place_id: films.id });
    expect(where(n)).toEqual({ at: "board", id: films.id });
    const page = JSON.parse((await s.store.readPlacePage(films.id))!.doc);
    expect(page.content).toMatchObject([{ type: "list", attrs: { of: { kind: id } } }]);
  });
  it("a note that lives on a board stays there", async () => {
    const n = note("Welcome screen");
    const at = where(n);
    await round(() => k.makeKind("Screen", { of: { note: n.id } }));
    expect(where(n)).toEqual(at);
  });
  it("a board called so already is used, its writing kept, the list after it", async () => {
    const b = (await s.store.createPlace("personal", "board", null, "Films"))!;
    const words = { type: "paragraph", attrs: { id: "p0" }, content: [{ type: "text", text: "To watch by the fire" }] };
    await s.store.savePlacePage(b.id, 0, JSON.stringify({ format: 1, type: "doc", content: [words] }));
    const boards = s.store.places.length;
    s.store.view = "personal";
    const id = await k.makeKind("film");
    expect(s.store.places).toHaveLength(boards);
    expect(s.store.kindById(id!)?.place_id).toBe(b.id);
    const doc = async () => JSON.parse((await s.store.readPlacePage(b.id))!.doc).content;
    expect(await doc()).toMatchObject([words, { type: "list", attrs: { of: { kind: id } } }]);
    await s.store.undo();
    expect(await doc()).toEqual([words]);
    expect(s.store.places.some((p) => p.id === b.id)).toBe(true);
  });
  it("the board of another kind is left to it", async () => {
    await k.changeKind(kind("Book").id, { name: "Novel" });
    const id = await k.makeKind("Book", { of: { note: note("Dune").id } });
    expect(s.store.kindById(id!)?.place_id).not.toBe(board("Books").id);
  });
  it("a name that is there is that one, given", async () => {
    const n = note("Welcome screen");
    expect(await k.makeKind(" book ", { of: { note: n.id } })).toBe(kind("Book").id);
    expect(k.kindOfRef({ note: n.id })?.name).toBe("Book");
  });
  it("taken out, then asked for by its name: back, with its details and what was typed", async () => {
    const book = kind("Book").id;
    const was = await cells({ note: note("Dune").id });
    await round(() => k.takeOutKind(book));
    expect(k.kindOfRef({ note: note("Dune").id })).toBeUndefined();
    await round(() => k.makeKind("Book"));
    expect(kind("Book").id).toBe(book);
    expect(k.fieldsOf(book)).toHaveLength(5);
    expect(await cells({ note: note("Dune").id })).toEqual(was);
  });
});

describe("details", () => {
  it("added, changed, moved, taken out and back: a step each", async () => {
    const book = kind("Book").id;
    let id = "";
    await round(async () => (id = (await k.addField(book, { name: "Pages", type: "number" }))!));
    const names = () => k.fieldsOf(book).map((f) => f.name);
    expect(names()).toEqual(["Author", "Status", "Rating", "Finished", "Lent to", "Pages"]);
    await round(() => k.moveField(id, 1));
    expect(names()).toEqual(["Author", "Pages", "Status", "Rating", "Finished", "Lent to"]);
    await round(() => k.changeField(id, { name: "Length", options: { unit: " p." } }));
    await round(() => k.takeOutField(id));
    expect(names()).not.toContain("Length");
    await round(() => k.putBackField(id));
    expect(names()[1]).toBe("Length");
  });
  it("moved again and again between the same two, there is always room", async () => {
    const book = kind("Book").id;
    const [a, b] = k.fieldsOf(book).map((f) => f.id);
    for (let i = 0; i < 130; i++) await k.moveField(k.fieldsOf(book)[2].id, 1);
    const now = k.fieldsOf(book);
    expect(now[0].id).toBe(a);
    expect(now).toHaveLength(5);
    expect(new Set(now.map((f) => f.sort)).size).toBe(5);
    expect(now.some((f) => f.id === b)).toBe(true);
  });
  it("a link shows on both sides, the other called by those that link", async () => {
    const [book, person] = [kind("Book").id, kind("Person").id];
    const id = await k.addField(book, { name: "Given by", type: "link", options: { to: person, many: false } });
    const back = k.fieldsOf(person).at(-1)!;
    expect(back).toMatchObject({ type: "back", name: "Books", options: { of: id } });
    const [dune, paul] = [s.store.thingOfNote(note("Dune").id)!.address, s.store.thingOfNote(note("Paul").id)!.address];
    expect(await k.setCell({ address: dune }, id!, [paul])).toBe(true);
    expect((await cells({ address: paul }))[back.id]).toEqual([dune]);
    await s.store.undo();
    await s.store.undo();
    expect(k.fieldsOf(person).map((f) => f.name)).not.toContain("Books");
  });
  it("a kind that links to itself has two names for its two sides", async () => {
    const id = await k.addField(kind("Book").id, { name: "Books", type: "link", options: { to: kind("Book").id } });
    expect(id).not.toBeNull();
    expect(k.fieldsOf(kind("Book").id).map((f) => f.name).slice(-2)).toEqual(["Books", "Books (2)"]);
  });
  it("a refusal is said, and nothing is left of it", async () => {
    const was = await all();
    expect(await k.addField(kind("Book").id, { name: "author", type: "text" })).toBeNull();
    expect(said()).toBe("There’s already one called “author”.");
    expect(await all()).toEqual(was);
  });
});

describe("a thing's own details", () => {
  it("typed, as its type reads it; what can't be is said and not kept", async () => {
    const dune = { note: note("Dune").id };
    const rating = field("Book", "Rating");
    expect(await k.typeCell(dune, rating, "4,5")).toBeNull();
    expect((await cells(dune))[rating.id]).toBe(4.5);
    expect(await k.typeCell(dune, rating, "about 300")).toBe("That isn’t a number.");
    expect((await cells(dune))[rating.id]).toBe(4.5);
    await s.store.undo();
    expect((await cells(dune))[rating.id]).toBe(5);
    expect(await k.typeCell(dune, rating, "")).toBeNull();
    expect((await cells(dune))[rating.id]).toBeUndefined();
  });

  it("watched: what is shown follows every change, what is worked out with it, from this side or the other", async () => {
    const site = s.store.thingOfPlace(board("Website").id)!.address;
    const bois = s.store.thingOfNote(note("Atelier Bois").id)!.address;
    const project = new k.ThingDetails(() => ({ address: site }));
    const client = new k.ThingDetails(() => ({ address: bois }));
    const stop = [project.start(), client.start()];
    await vi.waitFor(() => expect(project.ready && client.ready).toBe(true));
    const [hours, price, billed] = [field("Project", "Hours").id, field("Project", "Price").id, field("Client", "Billed").id];
    expect([project.cells[price], client.cells[billed]]).toEqual([1920, 2910]);
    await k.setCell({ address: site }, hours, 10);
    expect([project.cells[hours], project.cells[price], client.cells[billed]]).toEqual([10, 600, 1590]);
    expect(project.cells).toEqual(await cells({ address: site }));
    expect(client.cells).toEqual(await cells({ address: bois }));
    await s.store.undo();
    expect([project.cells[price], client.cells[billed]]).toEqual([1920, 2910]);
    // (Let go: told no more.)
    stop.forEach((f) => f());
    await k.setCell({ address: site }, hours, 1);
    expect(project.cells[price]).toBe(1920);
  });
  it("an answer asked for before a change never takes its place", async () => {
    const of = { note: note("Dune").id };
    const rating = field("Book", "Rating").id;
    const usual = s.api.detailsOf;
    let late = () => {};
    s.api.detailsOf = async (r) => {
      const row = await usual(r);
      await new Promise<void>((go) => (late = go));
      return row;
    };
    const d = new k.ThingDetails(() => of);
    const stop = d.start();
    await vi.waitFor(() => expect(late).not.toBe(undefined));
    await k.setCell(of, rating, 1);
    late();
    await new Promise((r) => setTimeout(r, 0));
    expect(d.cells[rating]).toBe(1);
    stop();
    s.api.detailsOf = usual;
  });
});
