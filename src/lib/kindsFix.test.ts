// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What an audit of kinds and their details found, over the preview's world (?vault=sample): two changes
// made quickly, what is taken out and put back, a kind that is gone, the board a new one gets, what the
// preview refuses as Rust does.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Cell, ListOf, Note, Place, Ref, ThingField } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let w: typeof import("./cellWriting");
let L: typeof import("./lists.svelte");
let th: typeof import("./things.svelte");
const stops: (() => void)[] = [];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  w = await import("./cellWriting");
  L = await import("./lists.svelte");
  th = await import("./things.svelte");
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
});

const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!;
const field = (of: string, name: string): ThingField => k.fieldsOf(kind(of).id).find((f) => f.name === name)!;
const boards = (name: string): Place[] => s.store.places.filter((p) => p.name === name && s.store.boardSpaces.has(p.id));
const cell = async (of: Ref, f: string): Promise<Cell | undefined> => (await s.api.detailsOf(of))?.cells[f];
/** The first answer of a door comes late. */
function late(name: "vaultWrite", ms: number) {
  const run = s.api[name].bind(s.api);
  let first = true;
  vi.spyOn(s.api, name).mockImplementation(async (...a) => {
    const r = await run(...a);
    if (first) ((first = false), await new Promise((ok) => setTimeout(ok, ms)));
    return r;
  });
}
async function open(of: ListOf) {
  const d = new L.ListData(() => of);
  stops.push(d.start());
  await vi.waitFor(() => expect(d.ready).toBe(true));
  return d;
}

describe("a detail's choices, changed twice while the first is on its way", () => {
  const names = () => field("Book", "Status").options.choices!.map((c) => c.name);
  it("two made in two cells: both are there, each in its cell", async () => {
    const f = field("Book", "Status");
    late("vaultWrite", 30);
    await Promise.all([w.makeChoice({ note: note("Dune").id }, f, "Given up"), w.makeChoice({ note: note("Kitchen").id }, f, "Lost")]);
    expect(names()).toEqual(["To read", "Reading", "Read", "Given up", "Lost"]);
    const id = (n: string) => field("Book", "Status").options.choices!.find((c) => c.name === n)!.id;
    expect([await cell({ note: note("Dune").id }, f.id), await cell({ note: note("Kitchen").id }, f.id)]).toEqual([id("Given up"), id("Lost")]);
  });
  it("the same one made twice is one choice, in both cells", async () => {
    const f = field("Book", "Status");
    late("vaultWrite", 30);
    expect(await Promise.all([w.makeChoice({ note: note("Dune").id }, f, "Lost"), w.makeChoice({ note: note("Kitchen").id }, f, "lost")])).toEqual([true, true]);
    expect(names()).toEqual(["To read", "Reading", "Read", "Lost"]);
    expect(await cell({ note: note("Kitchen").id }, f.id)).toBe(await cell({ note: note("Dune").id }, f.id));
  });
  it("added, renamed, taken off from its card: each starts from what is there by then", async () => {
    const f = field("Book", "Status");
    const [toRead, , read] = f.options.choices!;
    late("vaultWrite", 30);
    await Promise.all([
      k.changeOptions(f.id, (o) => ({ choices: [...o.choices!, { id: "0000000a", name: "Lost" }] })),
      k.changeOptions(f.id, (o) => ({ choices: o.choices!.map((c) => (c.id === toRead.id ? { ...c, name: "Wanted" } : c)) })),
      k.changeOptions(f.id, (o) => ({ choices: o.choices!.filter((c) => c.id !== read.id) })),
    ]);
    expect(names()).toEqual(["Wanted", "Reading", "Lost"]);
  });
});

describe("the other side of a link, taken out alone", () => {
  it("can be put back, what it shows with it; not while its link is out too", async () => {
    const [link, back] = [field("Project", "Client"), field("Client", "Projects")];
    const bois = { note: note("Atelier Bois").id };
    const was = await cell(bois, back.id);
    expect(was).toBeTruthy();
    await k.takeOutField(back.id);
    expect(k.goneFields(kind("Client").id).map((f) => f.name)).toEqual(["Projects"]);
    expect(await k.putBackField(back.id)).toBe(true);
    expect(await cell(bois, back.id)).toEqual(was);
    // (It comes back with its link: one line on the link's side is enough.)
    await k.takeOutField(link.id);
    expect(k.goneFields(kind("Client").id)).toEqual([]);
    expect(k.goneFields(kind("Project").id).map((f) => f.name)).toContain("Client");
  });
});

describe("a kind removed, and the links to it", () => {
  it("offer nothing and make nothing; what they name shows still, and can be taken off", async () => {
    const f = field("Project", "Client");
    const at = { note: note("Brochure").id };
    const was = (await cell(at, f.id)) as string[];
    await k.takeOutKind(kind("Client").id);
    const ask = w.linkAskFor(at, f, { at: { x: 0, y: 0 }, now: was[0], pick: () => {} });
    const { findThings } = await import("./links.svelte");
    expect(findThings("", 30, { not: ask.not, among: ask.among })).toEqual([]);
    expect(ask.make).toBeUndefined();
    expect(w.linkedGone(f)).toBe(true);
    expect(await w.setLinks(at, f.id, [])).toBe(true);
    expect(await cell(at, f.id)).toBeUndefined();
  });
  it("“Several at once” and the rest of such a link can still be changed", async () => {
    const f = field("Project", "Client");
    await k.takeOutKind(kind("Client").id);
    expect(await k.changeOptions(f.id, () => ({ many: true }))).toBe(true);
    expect(field("Project", "Client").options.many).toBe(true);
  });
});

describe("a thing made for a link", () => {
  it("made, told what it is and linked are one step; refused, nothing is left of it", async () => {
    const f = field("Project", "Client");
    const at = { note: note("Brochure").id };
    const was = await cell(at, f.id);
    const n = s.store.notes.length;
    expect(await w.makeLinked(at, f, "New Client", [])).toBe(true);
    const made = note("New Client");
    expect(s.store.kindOf(made)?.name).toBe("Client");
    expect(await cell(at, f.id)).toEqual([s.store.thingOfNote(made.id)!.address]);
    await s.store.undo();
    expect([s.store.notes.length, await cell(at, f.id)]).toEqual([n, was]);
    await s.store.redo();
    expect(await cell(at, f.id)).toEqual([s.store.thingOfNote(note("New Client").id)!.address]);
    await s.store.undo();
    // (Removed just before it is made.)
    await k.takeOutKind(kind("Client").id);
    expect(await w.makeLinked(at, f, "Another", [])).toBe(false);
    expect([s.store.notes.length, note("Another"), await cell(at, f.id)]).toEqual([n, undefined, was]);
  });
});

describe("the board a kind gets", () => {
  it("“Books” typed for a first one: the board is “Books”, and it finds the kind “Book”", async () => {
    const film = (await k.makeKind("Films", { of: { note: note("Onion soup").id } }))!;
    expect(k.boardOfKind(s.store.kindById(film))?.name).toBe("Films");
    expect(k.kindMeant("books")?.name).toBe("Book");
    expect(k.kindMeant("Films")?.id).toBe(film);
    expect(k.kindMeant("Song")).toBeUndefined();
    await k.takeOutKind(kind("Book").id);
    expect(k.kindMeant("Books")?.name).toBe("Book");
  });
  it("a board told it is what it would hold is that kind's board, and no one of them", async () => {
    const b = (await s.store.createPlace("work", "board", null, "Songs"))!;
    const id = (await k.makeKind("Song", { of: { place: b.id } }))!;
    expect(s.store.kindById(id)!.place_id).toBe(b.id);
    expect(k.thingsOf(id)).toEqual([]);
    expect(k.kindOfRef({ place: b.id })).toBeUndefined();
    await s.store.undo();
    expect([k.kindNamed("Song")?.gone_at == null && !!k.kindNamed("Song"), boards("Songs").length]).toEqual([false, 1]);
  });
  it("“Add” where its board is gone: with the others, waiting in the Inbox of their space", async () => {
    vi.spyOn(th.ends, "question").mockImplementation(() => Promise.resolve(true));
    const { addLine } = await import("../components/lists/addLine");
    const book = kind("Book").id;
    const was = boards("Books")[0];
    await th.endBoard(was, "trash");
    s.store.view = "personal";
    const n = s.store.noteById((await addLine(await open({ kind: book }), "The Waves"))!)!;
    expect([s.store.whereOf(n).at, n.space]).toEqual(["inbox", was.space]);
    await k.wantBoard(book);
    expect(s.store.whereOf(s.store.noteById(n.id)!)).toMatchObject({ at: "board", id: boards("Books")[0].id });
  });
  it("“Add” where none is left: as the first one, its board made with it, one step", async () => {
    vi.spyOn(th.ends, "question").mockImplementation(() => Promise.resolve(true));
    const { addLine } = await import("../components/lists/addLine");
    const book = kind("Book").id;
    await th.endBoard(boards("Books")[0], "trash");
    for (const n of k.thingsOf(book, true)) await k.giveKind({ note: n.id }, null);
    const before = s.store.notes.length;
    const n = s.store.noteById((await addLine(await open({ kind: book }), "The Waves"))!)!;
    expect(s.store.kindOf(n)?.id).toBe(book);
    expect(boards("Books")).toHaveLength(1);
    expect(s.store.whereOf(n)).toMatchObject({ at: "board", id: boards("Books")[0].id });
    await s.store.undo();
    expect([boards("Books").length, s.store.notes.length, s.store.noteById(n.id)]).toEqual([0, before, undefined]);
    await s.store.redo();
    expect(boards("Books")).toHaveLength(1);
    expect(s.store.whereOf(s.store.noteById(n.id)!).at).toBe("board");
  });
});

describe("the preview refuses what Rust does", () => {
  const why = async (...p: Parameters<typeof s.api.vaultWrite>[0]) => {
    const a = await s.api.vaultWrite(p);
    return a.ok ? "ok" : [a.why, ...a.names];
  };
  it("two choices of one name, one with no name, an id that isn't one", async () => {
    const f = field("Book", "Status");
    const set = (choices: { id: string; name: string }[]) => why({ do: "field_set", id: f.id, options: { ...f.options, choices } });
    expect(await set([{ id: "0000000a", name: "Read" }, { id: "0000000b", name: "read " }])).toEqual(["name", "read"]);
    expect(await set([{ id: "0000000a", name: " " }])).toEqual(["name", ""]);
    expect(await set([{ id: "a1", name: "Read" }])).toEqual(["id"]);
    expect(await set([{ id: "0000000a", name: " Read " }])).toBe("ok");
    expect(field("Book", "Status").options.choices!.length).toBe(3);
  });
  it("a link given a kind that is gone; one that had it keeps it", async () => {
    const [f, book] = [field("Project", "Client"), kind("Book").id];
    await k.takeOutKind(book);
    expect(await why({ do: "field_make", id: "e".repeat(32), kind: kind("Project").id, name: "Reads", type: "link", options: { to: book, back: null, many: false }, sort: 9, quiet: false })).toEqual(["gone"]);
    await k.takeOutKind(kind("Client").id);
    expect(await why({ do: "field_set", id: f.id, options: { ...f.options, many: true } })).toBe("ok");
  });
  it("a change refused at its end leaves nothing: a board's page is as it was, and can be saved", async () => {
    const b = boards("Newsletter")[0].id;
    const doc = (words: string) => JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
    const rev = (await s.store.readPlacePage(b))?.rev ?? 0;
    const make = (name: string) => why({ do: "kind_make", id: "c".repeat(32), name, symbol: "book", sort: 9, home: { place: b, page: { base_rev: rev, doc: doc(name) } } });
    expect(await make("book")).toEqual(["name", "book"]);
    expect((await s.store.readPlacePage(b))?.rev ?? 0).toBe(rev);
    expect(await make("Letter")).toBe("ok");
  });
  it("a folder, a board put away: each refused in its own words", async () => {
    const folder = (await s.store.createPlace("work", "folder", null, "Loft"))!.id;
    const away = boards("Newsletter")[0].id;
    expect((await s.api.putAwayPlace(away, "archive", true)).ok).toBe(true);
    for (const [place, no] of [[folder, "folder"], [away, "away"], [9999, "gone"]] as const) expect(await why({ do: "kind_set", id: kind("Book").id, place }), no).toEqual([no]);
  });
  it("a kind's making undone once something else is one: it stays, with its board", async () => {
    const id = (await k.makeKind("Film", { of: { note: note("Onion soup").id } }))!;
    const step = await s.api.vaultWrite([{ do: "give", of: { note: note("Kitchen").id }, kind: id }]);
    expect(step.ok).toBe(true);
    await s.store.undo();
    const now = await s.api.loadAll();
    expect(now.kinds!.find((x) => x.id === id)!.gone_at).toBeNull();
    expect(now.places!.some((p) => p.name === "Films")).toBe(true);
  });
});
