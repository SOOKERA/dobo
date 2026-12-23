// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A list's lines, over the preview's world (?vault=sample): what is shown is what is saved, after every
// change, whoever made it; a line that didn't change is the same object.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { taskFacts } from "./taskFacts";
import type { testStore } from "./testStore";
import type { Item, ListOf, Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let L: typeof import("./lists.svelte");
type Data = InstanceType<typeof L.ListData>;
const stops: (() => void)[] = [];
beforeEach(async () => {
  // (The sketches' morning: what is late depends on the hour.)
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 10, 30), toFake: ["Date"] });
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  L = await import("./lists.svelte");
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const boardId = (name: string) => s.store.places.find((p) => p.name === name && s.store.boardSpaces.has(p.id))!.id;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === boardId(on)))!;
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!.id;
const field = (of: string, name: string) => k.fieldsOf(kind(of)).find((f) => f.name === name)!.id;
const boardList = (name: string): ListOf => ({ board: s.store.thingOfPlace(boardId(name))!.address });
const NONE = { sort: [], where: [], archived: false };
const names = (d: Data, list: Parameters<Data["shown"]>[0] = NONE) => d.shown(list).map((l) => l.note.title);
async function open(of: ListOf) {
  const d = new L.ListData(() => of);
  stops.push(d.start());
  await vi.waitFor(() => expect(d.ready).toBe(true));
  return d;
}
/** What is shown of every line is what is saved of it. */
async function likeSaved(d: Data, of: ListOf) {
  const rows = new Map((await s.api.listRows(of)).map((r) => [r.note, r.cells]));
  const shown = new Map(d.lines.filter((l) => l.address != null).map((l) => [l.id, l.cells]));
  expect([...shown.keys()].sort()).toEqual([...rows.keys()].sort());
  for (const [id, cells] of rows) expect(shown.get(id), s.store.noteById(id)!.title).toEqual(cells);
}

describe("the lines of a kind", () => {
  it("every Book, wherever it lives, with its details; in order, what has none last either way", async () => {
    const of = { kind: kind("Book") };
    const d = await open(of);
    expect(d.lines).toHaveLength(8);
    await likeSaved(d, of);
    const rating = field("Book", "Rating");
    expect(names(d, { ...NONE, sort: [{ by: rating, down: true }, { by: "name" }] })).toEqual([
      "Dune",
      "Invisible Cities",
      "Piranesi",
      "Kitchen",
      "The Design of Everyday Things",
      "A Room of One’s Own",
      "Station Eleven",
      "The Left Hand of Darkness",
    ]);
    expect(names(d, { ...NONE, sort: [{ by: rating }, { by: "name" }] }).slice(0, 3)).toEqual(["A Room of One’s Own", "Kitchen", "The Design of Everyday Things"]);
    expect(names(d, { ...NONE, sort: [{ by: rating }, { by: "name", down: true }] }).slice(-2)).toEqual(["The Left Hand of Darkness", "Station Eleven"]);
    expect(d.key(d.lines.find((l) => l.note.title === "The Design of Everyday Things")!, "where")).toContain("Newsletter");
  });

  it("a detail typed, a total that follows through a link, an Undo: at once, and only those lines", async () => {
    const [projects, clients] = [{ kind: kind("Project") }, { kind: kind("Client") }];
    const [p, c] = [await open(projects), await open(clients)];
    const was = [...p.lines, ...c.lines];
    const site = p.lines.find((l) => l.note.title === "Website")!;
    await k.setCell({ address: site.address! }, field("Project", "Hours"), 10);
    await likeSaved(p, projects);
    await likeSaved(c, clients);
    const changed = [...p.lines, ...c.lines].filter((l) => !was.includes(l)).map((l) => l.note.title);
    expect(changed).toEqual(["Website", "Atelier Bois"]);
    await s.store.undo();
    await likeSaved(p, projects);
    await likeSaved(c, clients);
  });

  it("a note made one, or no more; put away, in the Trash, and back", async () => {
    const of = { kind: kind("Book") };
    const d = await open(of);
    const n = (await s.store.newNoteAt("The Waves", { at: "inbox", space: "personal" }))!;
    await k.giveKind({ note: n.id }, of.kind);
    expect(names(d)).toContain("The Waves");
    await likeSaved(d, of);
    await s.store.archive(note("Kitchen"));
    expect(names(d)).not.toContain("Kitchen");
    expect(names(d, { ...NONE, archived: true })).toContain("Kitchen");
    await likeSaved(d, of);
    await s.store.undo();
    await s.store.deleteNote(note("Kitchen"));
    expect(names(d, { ...NONE, archived: true })).not.toContain("Kitchen");
    await s.store.undo();
    expect(names(d)).toContain("Kitchen");
    await k.giveKind({ note: note("Dune").id }, null);
    expect(names(d)).not.toContain("Dune");
    await s.store.undo();
    expect(names(d)).toContain("Dune");
    await likeSaved(d, of);
  });

  it("its columns: those said, the gone ones aside; none said, what isn't quiet", async () => {
    const of = { kind: kind("Book") };
    const d = await open(of);
    const [author, rating] = [field("Book", "Author"), field("Book", "Rating")];
    expect(d.columns({ columns: null }).map((c) => c.field?.name ?? c.col)).toEqual(["name", "Author", "Status", "Rating", "Finished"]);
    const list = { columns: [{ col: "name", w: 300 }, { col: author }, { col: rating, w: 80 }, { col: "where" }] };
    await k.takeOutField(author);
    expect(d.columns(list)).toMatchObject([{ col: "name", w: 300 }, { col: rating, w: 80 }, { col: "where" }]);
    expect(d.key(d.lines[0], author)).toBeNull();
    await s.store.undo();
    expect(d.columns(list)).toHaveLength(4);
  });

  it("a kind taken out: gone, and back", async () => {
    const of = { kind: kind("Book") };
    const d = await open(of);
    await k.takeOutKind(of.kind);
    expect([d.gone, d.lines.length]).toEqual([true, 0]);
    await s.store.undo();
    expect([d.gone, d.lines.length]).toEqual([false, 8]);
    await likeSaved(d, of);
  });
});

describe("the notes of a board", () => {
  it("all of them, those with no address too, in the board's order; never its own note", async () => {
    const of = boardList("Website");
    const d = await open(of);
    expect(names(d).sort()).toEqual(["Contact form", "Launch", "Photos", "Welcome screen", "Words"]);
    expect(d.board?.name).toBe("Website");
    const made = await s.store.newNoteAt("Colours", { at: "board", board: boardId("Website") });
    expect(names(d)).toContain("Colours");
    expect(d.lines.find((l) => l.id === made!.id)).toMatchObject({ cells: {} });
    await likeSaved(d, of);
  });
  it("how each stands, from its tasks", async () => {
    const d = await open(boardList("Website"));
    const of = (title: string) => d.facts(d.lines.find((l) => l.note.title === title)!);
    expect(d.lines.reduce((n, l) => n + d.facts(l).all, 0)).toBe(18);
    expect(d.lines.reduce((n, l) => n + d.facts(l).done, 0)).toBe(8);
    expect([of("Contact form"), of("Launch"), of("Words")]).toMatchObject([
      { done: 1, all: 4, standing: "late" },
      { done: 0, all: 3, standing: "none" },
      { done: 3, all: 3, standing: "done", next: null },
    ]);
    const by = (col: string, down = false) => names(d, { ...NONE, sort: [{ by: col, down }] });
    expect([by("status")[0], by("status").at(-1)]).toEqual(["Contact form", "Words"]);
    expect(by("progress", true)[0]).toBe("Words");
    expect(by("next")[0]).toBe("Contact form");
    expect([by("next").at(-1), by("next", true).at(-1)], "with no time: last, either way").toEqual(["Words", "Words"]);
  });
  it("a board in the Trash: nothing but that", async () => {
    const d = await open(boardList("Website"));
    await s.store.vaultDo("Board deleted", () => s.api.putAwayPlace(boardId("Website"), "trash", true));
    expect([d.gone, d.lines.length]).toEqual([true, 0]);
  });
});

describe("what is asked for, and when", () => {
  it("a change that comes while the list is on its way is never lost under the older answer", async () => {
    const of = { kind: kind("Book") };
    const rating = field("Book", "Rating");
    const d = await open(of);
    const usual = s.api.listRows;
    let go = () => {};
    const ask = vi.fn(async (x: ListOf) => {
      const rows = await usual(x);
      if (ask.mock.calls.length === 1) await new Promise<void>((r) => (go = r));
      return rows;
    });
    s.api.listRows = ask;
    // (Everything worked out again: the list asks.)
    (s.store as unknown as { tellVault(n: object): void }).tellVault({ rows: [], results: [], all: true });
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    await k.setCell({ note: note("Dune").id }, rating, 1);
    go();
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(d.lines.find((l) => l.note.title === "Dune")!.cells[rating]).toBe(1);
    await likeSaved(d, of);
    s.api.listRows = usual;
  });
  it("refused once, it is asked for again at the next change; stopped, never", async () => {
    const usual = s.api.listRows;
    const ask = vi.fn<typeof usual>(() => Promise.reject("the file is busy"));
    s.api.listRows = ask;
    const d = new L.ListData(() => ({ kind: kind("Book") }));
    const stop = d.start();
    await vi.waitFor(() => expect(d.failed).toBe(true));
    ask.mockImplementation(usual);
    await k.setCell({ note: note("Dune").id }, field("Book", "Rating"), 2);
    await vi.waitFor(() => expect(d.ready).toBe(true));
    expect(d.failed).toBe(false);
    stop();
    const times = ask.mock.calls.length;
    await k.setCell({ note: note("Dune").id }, field("Book", "Rating"), 3);
    expect(ask).toHaveBeenCalledTimes(times);
    s.api.listRows = usual;
  });
});

describe("how a note stands", () => {
  const task = (o: Partial<Item> = {}) => ({ kind: "task" as const, done_at: null, due_at: null, parent_id: null, ...o });
  it("from its own tasks alone", () => {
    expect(taskFacts([], 100)).toEqual({ done: 0, all: 0, next: null, standing: null });
    expect(taskFacts([{ ...task(), kind: "idea" }], 100).standing).toBeNull();
    expect(taskFacts([task(), task({ parent_id: 1, done_at: 5 })], 100)).toEqual({ done: 0, all: 1, next: null, standing: "none" });
    expect(taskFacts([task({ due_at: 300 }), task({ due_at: 200 }), task({ done_at: 5, due_at: 50 })], 100)).toEqual({ done: 1, all: 3, next: 200, standing: "under" });
    expect(taskFacts([task({ due_at: 99 }), task({ done_at: 5 })], 100).standing).toBe("late");
    expect(taskFacts([task({ done_at: 5, due_at: 50 })], 100)).toEqual({ done: 1, all: 1, next: null, standing: "done" });
  });
});
