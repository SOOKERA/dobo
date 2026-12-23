// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's vault (backendMockVault.ts) keeps Rust's rules: every command, its refusals, its
// Undo and its Redo; and its worlds load: ?vault=sample (the sketches') and ?vault=heavy.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Backend } from "./backend";
import type { Everything, ListRow, Note, VaultAnswer, VaultChanged, VaultPatch, VaultStep } from "./types";

let mem: Record<string, string> = {};
let mockBackend: () => Backend;
const stub = (search: string) => {
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => mem[k] ?? null,
    setItem: (k: string, v: string) => void (mem[k] = String(v)),
    removeItem: (k: string) => void delete mem[k],
  });
  vi.stubGlobal("location", { search });
};
beforeAll(async () => {
  stub("");
  await (await import("./backend")).backendPromise;
  mockBackend = (await import("./backendMock")).mockBackend;
});
let api: Backend;
let all: Everything;
const fresh = async (search: string) => {
  mem = {};
  stub(search);
  api = mockBackend();
  all = await api.loadAll();
};
/** The same preview started again, its notes as saved. */
const again = async (search: string) => {
  await new Promise((r) => setTimeout(r, 0));
  stub(search);
  api = mockBackend();
  all = await api.loadAll();
};
beforeEach(() => fresh("?vault=sample"));

const now = async () => (all = await api.loadAll());
const places = () => all.places!;
const place = (name: string) => places().find((p) => p.name === name)!;
const board = (name: string) => place(name).id;
const note = (title: string, on?: string): Note => all.notes.find((n) => n.title === title && (on === undefined || n.board_id === board(on)))!;
const noteAt = (id: number) => all.notes.find((n) => n.id === id)!;
const thing = (id: number) => all.things!.find((t) => t.note_id === id);
const address = (title: string, on?: string) => thing(note(title, on).id)!.address;
const kind = (name: string) => all.kinds!.find((k) => k.name === name)!;
const field = (of: string, name: string) => all.fields!.find((f) => f.name === name && f.kind === kind(of).id)!;
const id32 = (n: number) => n.toString(16).padStart(32, "a");
async function done<T extends object>(p: Promise<VaultAnswer<T>>): Promise<T> {
  const a = await p;
  if (!a.ok) throw new Error(`refused: ${a.why} ${a.names.join(", ")}`);
  await now();
  return a;
}
const why = async (p: Promise<VaultAnswer<object>>) => {
  const a = await p;
  return a.ok ? "ok" : a.why;
};
const rows = async (of: string) => new Map((await api.listRows({ kind: kind(of).id })).map((r) => [noteAt(r.note).title, r]));
const cell = (r: ListRow | undefined, of: string, name: string) => r?.cells[field(of, name).id];

/** All that a person could see, in an order of its own: revisions, orders and rows only made for
 * an address left out. */
async function seen() {
  const e = await api.loadAll();
  const by = <T>(list: T[], key: (x: T) => string | number) => [...list].sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const holding = (e.pages ?? []).filter((p) => p.holds || p.kind || p.details);
  const told = new Set([...(e.marks ?? []).map((m) => m.address), ...holding.map((p) => p.address), ...(e.line_links ?? []).map((l) => l.dst)]);
  return {
    notes: by(e.notes, (n) => n.id).map((n) => ({ ...n, archived_at: n.archived_at ?? null })),
    items: by(e.items, (i) => i.id),
    places: by(e.places!, (p) => p.id).map(({ sort: _, ...p }) => p),
    things: by(e.things!.filter((t) => (t.place_id != null && t.note_id != null) || t.waiting || t.away || told.has(t.address)), (t) => t.address),
    pages: by(holding, (p) => p.address).map(({ rev: _, krev: __, ...p }) => p),
    kinds: e.kinds!.filter((k) => k.gone_at == null),
    fields: e.fields!.filter((f) => f.gone_at == null),
    rows: by((await Promise.all(e.kinds!.filter((k) => k.gone_at == null).map((k) => api.listRows({ kind: k.id })))).flat(), (r) => r.address).map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).sort()) })),
    steps: e.settings.board_steps ?? {},
  };
}
/** A change, then its Undo, its Redo and its Undo again: each time what was there, or what it made. */
async function thereAndBack(change: () => Promise<VaultAnswer<VaultChanged>>): Promise<VaultChanged> {
  const before = await seen();
  const made = await done(change());
  const after = await seen();
  let step = made.undo as VaultStep;
  expect(step).not.toBeNull();
  for (const want of [before, after, before]) {
    step = (await done(api.vaultUndo(step))).undo!;
    expect(await seen()).toEqual(want);
  }
  await done(api.vaultUndo(step));
  expect(await seen()).toEqual(after);
  return made;
}

describe("?vault=sample, the sketches' world", () => {
  it("stands as drawn: the tree, Website's five notes, 8 of 18 done, its own note at home", () => {
    const top = (space: string, parent: number | null) => places().filter((p) => p.space === space && (p.parent_id ?? null) === parent && (p.kind as string) !== "board-away").sort((a, b) => a.sort - b.sort).map((p) => p.name);
    expect(top("work", board("Studio"))).toEqual(["Website", "Photos", "Newsletter", "Prices 2027", "Opening hours"]);
    expect(top("personal", null).sort()).toEqual(["Books", "Kitchen", "Trips"]);
    const site = all.things!.find((t) => t.place_id === board("Website"))!;
    const on = all.notes.filter((n) => n.board_id === board("Website") && n.id !== site.note_id);
    expect(on.map((n) => n.title).sort()).toEqual(["Contact form", "Launch", "Photos", "Welcome screen", "Words"]);
    const tasks = all.items.filter((i) => i.kind === "task" && on.some((n) => n.id === i.note_id));
    expect([tasks.filter((i) => i.done_at != null).length, tasks.length]).toEqual([8, 18]);
    expect(all.notes.some((n) => n.title === "Lindwick")).toBe(false);
  });
  it("works out what the sketches say: each project's price, each client's bill", async () => {
    const p = await rows("Project");
    expect([...p].map(([name, r]) => [name, cell(r, "Project", "Price")]).sort()).toEqual([["Brochure", 990], ["Logo", 720], ["Photos", 450], ["Shop signs", 1155], ["Website", 1920]]);
    expect(cell(p.get("Brochure"), "Project", "Progress")).toBe(60);
    expect([cell(p.get("Brochure"), "Project", "Status"), cell(p.get("Shop signs"), "Project", "Status"), cell(p.get("Logo"), "Project", "Status")]).toEqual(["On time", "Late", "Done"]);
    const c = await rows("Client");
    expect([...c].map(([name, r]) => [name, cell(r, "Client", "Billed"), cell(r, "Client", "Open"), (cell(r, "Client", "Projects") as string[]).length]).sort()).toEqual([["Atelier Bois", 2910, 2, 2], ["Lyon Cycles", 450, 0, 1], ["Martin’s bakery", 1875, 2, 2]]);
    expect((await rows("Book")).size).toBe(8);
  });
  it("links: from the writing, a line and a detail, the newest page first", async () => {
    const dune = await api.linkedFrom(address("Dune"));
    expect(dune.map((l) => [l.from, noteAt(l.note).title, l.words])).toEqual([
      ["page", "Website", "It should take its time, like the first chapter of Dune: one picture, then one sentence."],
      ["page", "Welcome screen", "The opening should take its time, like the first chapter of Dune."],
      ["line", "Welcome screen", "A slow opening, no slider"],
    ]);
    expect((await api.linkedFrom(address("Paul"))).map((l) => [l.from, noteAt(l.note).title, l.block])).toEqual([["detail", "A Room of One’s Own", field("Book", "Lent to").id]]);
  });
  it("is made once: started again, it is the same, and what was changed is kept", async () => {
    await done(api.vaultWrite([{ do: "cell", of: { note: note("Dune").id }, field: field("Book", "Rating").id, cell: 4 }]));
    const before = await seen();
    await again("?vault=sample");
    expect(await seen()).toEqual(before);
    expect(cell((await rows("Book")).get("Dune"), "Book", "Rating")).toBe(4);
  });
  it("Search finds a detail's words, by its field", async () => {
    const hits = await api.searchWriting("herbert", 20);
    expect(hits.map((h) => [noteAt(h.note).title, h.block])).toEqual([["Dune", `detail:${field("Book", "Author").id}`]]);
  });
  it("every page in it opens as this Dobo writes it, with nothing it can't read", async () => {
    const { readable } = await import("./writing/dom");
    type Piece = { type: string; content?: Piece[] };
    const walk = (n: Piece, parent: string) => {
      if (parent && n.type !== "text") expect(readable(n, parent), JSON.stringify(n).slice(0, 200)).toBe(true);
      n.content?.forEach((x) => walk(x, n.type));
    };
    for (const p of all.pages!) {
      walk(JSON.parse((await api.pageRead(p.note))!.doc) as Piece, "");
    }
  });
});

describe("?vault=heavy", () => {
  it("holds 1,000 books with their details and a board of 300 notes with a long page, kept nowhere", async () => {
    await fresh("?vault=heavy");
    const r = await api.listRows({ kind: kind("Book").id });
    expect(r.length).toBe(1000);
    expect(all.fields!.filter((f) => f.kind === kind("Book").id).length).toBe(8);
    expect(typeof cell(r[0], "Book", "Evenings")).toBe("number");
    const big = all.things!.find((t) => t.place_id === board("Big project"))!;
    expect(all.notes.filter((n) => n.board_id === board("Big project") && n.id !== big.note_id).length).toBe(300);
    expect(all.pages!.find((p) => p.address === big.address)!.holds).toBeGreaterThan(6000);
    await new Promise((res) => setTimeout(res, 0));
    expect(Object.keys(mem).filter((k) => k !== "ztodo-mock-seq")).toEqual([]);
  });
});

describe("where notes go", () => {
  it("a note waits in the Inbox, goes to a board, and an Undo has it wait again", async () => {
    const n = await api.createNote("Waits", "work", "soft", "Sky", null, true);
    await now();
    expect(thing(n.id)!.waiting).toBe(true);
    const made = await thereAndBack(() => api.setHome([n.id], { at: "board", board: board("Website") }));
    expect(made.notes.map((x) => x.board_id)).toEqual([board("Website")]);
    expect(thing(n.id)!.waiting).toBe(false);
    await thereAndBack(() => api.setHome([n.id], { at: "main", space: "personal" }));
    await thereAndBack(() => api.setHome([n.id], { at: "inbox", space: "work" }));
    expect(await why(api.setHome([n.id], { at: "home" }))).toBe("folder");
    expect(await why(api.setHome([n.id, note("Inbox").id], { at: "main", space: "work" }))).toBe("inbox");
    expect(await why(api.setHome([n.id], { at: "board", board: board("Studio") }))).toBe("folder");
    expect(await why(api.setHome([n.id], { at: "board", board: board("Spring catalogue") }))).toBe("away");
    // (Already there: nothing to take back.)
    expect((await done(api.setHome([n.id], { at: "inbox", space: "work" }))).undo).toBeNull();
  });
  it("a card that is a board takes it along to the other space, and goes home instead of the Inbox", async () => {
    await api.setSetting("board_steps", { [`work@${board("Photos")}:3`]: 2, [`all@${board("Photos")}:3`]: 1 });
    const card = note("Photos", "Website");
    const inside = all.notes.filter((n) => n.board_id === board("Photos")).map((n) => n.id);
    await thereAndBack(() => api.setHome([card.id], { at: "main", space: "personal" }));
    expect(place("Photos").space).toBe("personal");
    expect(inside.every((n) => noteAt(n).space === "personal")).toBe(true);
    expect(all.settings.board_steps).toEqual({ [`personal@${board("Photos")}:3`]: 2, [`all@${board("Photos")}:3`]: 1 });
    await done(api.setHome([card.id], { at: "inbox", space: "work" }));
    expect([noteAt(card.id).board_id, thing(card.id)!.waiting]).toEqual([board("Photos"), false]);
  });
  it("a board's card and a note on that board moved together come back together", async () => {
    const [card, inside] = [note("Photos", "Website").id, note("Frames").id];
    await thereAndBack(() => api.setHome([card, inside], { at: "main", space: "personal" }));
    expect([noteAt(inside).board_id, place("Photos").space]).toEqual([null, "personal"]);
  });
  it("an Undo leaves alone what moved since", async () => {
    const [a, b] = [note("Launch").id, note("Words").id];
    const made = await done(api.setHome([a, b], { at: "main", space: "work" }));
    await done(api.setHome([a], { at: "board", board: board("Newsletter") }));
    await done(api.vaultUndo(made.undo!));
    expect([noteAt(a).board_id, noteAt(b).board_id]).toEqual([board("Newsletter"), board("Website")]);
  });
  it("an Undo that leaves a note where it is, its board in the other space since, is no step", async () => {
    const n = note("Launch").id;
    const moved = await done(api.setHome([n], { at: "main", space: "work" }));
    await done(api.placeSpace(board("Website"), "personal"));
    const undone = await done(api.vaultUndo(moved.undo!));
    expect([undone.undo, noteAt(n).space, noteAt(n).board_id]).toEqual([null, "work", null]);
  });
  it("a board and everything in it to the other space, and back", async () => {
    await thereAndBack(() => api.placeSpace(board("Website"), "personal"));
    expect(all.notes.filter((n) => n.board_id === board("Website")).every((n) => n.space === "personal")).toBe(true);
    // (Photos is a board of its own: it stays, at home.)
    expect([place("Photos").space, note("Photos", "Photos").space]).toEqual(["work", "work"]);
  });
  it("a note put on a board since it changed space goes along when that is undone", async () => {
    const made = await done(api.placeSpace(board("Newsletter"), "personal"));
    const since = note("Garden").id;
    await done(api.setHome([since], { at: "board", board: board("Newsletter") }));
    const before = await seen();
    const back = await done(api.vaultUndo(made.undo!));
    expect([noteAt(since).space, noteAt(since).board_id, place("Newsletter").space]).toEqual(["work", board("Newsletter"), "work"]);
    await done(api.vaultUndo(back.undo!));
    expect(await seen()).toEqual(before);
  });
});

describe("boards and their notes", () => {
  it("a note made a board lands beside the board its card is on, and back again", async () => {
    const n = note("Welcome screen");
    const made = await thereAndBack(() => api.makeBoard(n.id, null));
    const p = made.places!.find((x) => x.name === "Welcome screen")!;
    expect([p.parent_id, p.sort > place("Website").sort, p.sort < place("Photos").sort, noteAt(n.id).board_id]).toEqual([board("Studio"), true, true, board("Website")]);
    expect((await done(api.makeBoard(n.id, null))).undo).toBeNull();
    await done(api.setHome([note("Words").id], { at: "board", board: p.id }));
    await thereAndBack(() => api.unmakeBoard(p.id));
    expect([thing(n.id)!.place_id, noteAt(note("Words").id).board_id]).toEqual([null, board("Website")]);
    // (Put back from the Trash: a board again, its notes where they went.)
    await thereAndBack(() => api.putBackAway(p.id));
    expect([thing(n.id)!.place_id, note("Words").board_id]).toEqual([p.id, board("Website")]);
    expect(await why(api.makeBoard(note("Inbox").id, null))).toBe("inbox");
  });
  it("a board called as the main one shows otherwise, a long title is kept whole, and both are renamed together", async () => {
    const n = await api.createNote("Work", "work", "soft", "Sky", null);
    const made = await done(api.makeBoard(n.id, null));
    const id = made.places!.find((p) => p.name === "Work (2)")!.id;
    const long = "Oak ".repeat(80).trim();
    await api.updateNote({ ...noteAt(n.id), title: long });
    await now();
    expect([noteAt(n.id).title, [...places().find((p) => p.id === id)!.name].length]).toEqual([long, 199]);
    await api.renamePlace(id, "Oak");
    await now();
    expect(noteAt(n.id).title).toBe("Oak");
    await expect((async () => api.updateNote({ ...noteAt(n.id), archived: true }))()).rejects.toMatch(/also a board/);
    expect((await now()).notes.find((x) => x.id === n.id)!.archived).toBe(false);
  });
  it("a board put back to its note, which went to the other space meanwhile: the board goes to it, and an Undo sends it back", async () => {
    const card = note("Photos", "Website").id;
    await done(api.unmakeBoard(board("Photos")));
    await done(api.setHome([card], { at: "main", space: "personal" }));
    await thereAndBack(() => api.putBackAway(board("Photos")));
    expect([noteAt(card).space, noteAt(card).board_id, place("Photos").space]).toEqual(["personal", null, "personal"]);
  });
  it("archived, then deleted, then put back: each time with its notes, those archived earlier left alone", async () => {
    const site = board("Website");
    const early = note("Words").id;
    await api.updateNote({ ...noteAt(early), archived: true });
    await thereAndBack(() => api.putAwayPlace(site, "archive", true));
    expect(note("Launch").archived).toBe(true);
    expect(note("Photos", "Website").archived).toBe(false);
    await thereAndBack(() => api.putAwayPlace(site, "trash", true));
    expect(thing(note("Launch").id)!.away).toBe("trash");
    expect(thing(early)?.away ?? null).toBeNull();
    await thereAndBack(() => api.putBackAway(site));
    expect(all.things!.find((t) => t.place_id === site)!.away).toBe("archive");
    await thereAndBack(() => api.putBackAway(site));
    expect([note("Launch").archived, noteAt(early).archived, (place("Website").kind as string)]).toEqual([false, true, "board"]);
  });
  it("deleted with its notes kept, they go to the board its card is on", async () => {
    await thereAndBack(() => api.putAwayPlace(board("Photos"), "trash", false));
    expect([note("Frames").board_id, note("Frames").archived]).toEqual([board("Website"), false]);
  });
  it("dropped for good, it shows nowhere, an Undo finds it whole, and the next start deletes it", async () => {
    const id = board("Open day 2025");
    expect(await why(api.dropAway(board("Spring catalogue")))).toBe("gone");
    await thereAndBack(() => api.dropAway(id));
    const gone = all.notes.filter((n) => n.board_id === id).length;
    expect(gone).toBe(5);
    await again("?vault=sample");
    expect(places().some((p) => p.id === id)).toBe(false);
    expect(all.notes.some((n) => n.title === "Coffee")).toBe(false);
    expect(all.notes.some((n) => n.title === "Cover")).toBe(true);
  });
  it("a board without a note gets one with its first words, task or kind, and not before", async () => {
    const id = board("Opening hours");
    expect(await api.pageReadPlace(id)).toBeNull();
    const nothing = await api.pageSavePlace(id, 0, '{"type":"doc","content":[{"type":"paragraph"}]}');
    expect(nothing.ok && "made" in nothing).toBe(false);
    expect((await now()).things!.some((t) => t.place_id === id && t.note_id != null)).toBe(false);
    const a = await api.pageSavePlace(id, 0, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Nine to five"}]}]}');
    expect(a.ok && a.made?.note.board_id).toBe(id);
    expect((await api.pageReadPlace(id))!.rev).toBe(1);
    const line = await done(api.placeItem(board("Prices 2027"), { kind: "task", text: "Compare with 2026" }));
    expect(line.made!.note.title).toBe("Prices 2027");
    expect((await done(api.placeItem(board("Prices 2027"), { kind: "task", text: "Round them" }))).made).toBeNull();
    expect((await api.pageSavePlace(board("Open day 2025"), 1, "{}")).ok).toBe(false);
  });
});

// (As vault/tests/undone.rs; the two were held to the same thousands of random stories.)
describe("an Undo gives back what was there, as Dobo does", () => {
  const away = (id: number) => all.things!.find((t) => t.place_id === id)?.away ?? null;
  const inside = (id: number) => (JSON.parse(thing(id)?.away_with ?? "{}") as { with?: string }).with ?? null;

  it("a board's first words go with it when it is put away again, and come back with it", async () => {
    const id = board("Opening hours");
    const deleted = (await done(api.putAwayPlace(id, "trash", true))).undo!;
    const put = (await done(api.putBackAway(id))).undo!;
    const line = await done(api.placeItem(id, { kind: "task", text: "Ask" }));
    const own = line.made!.note.id;
    const undone = (await done(api.vaultUndo(put))).undo!;
    expect([noteAt(own).archived, away(id)]).toEqual([true, "trash"]);
    const redone = (await done(api.vaultUndo(undone))).undo!;
    expect([noteAt(own).archived, away(id)]).toEqual([false, null]);
    await done(api.vaultUndo(redone));
    await done(api.vaultUndo(deleted));
    expect([noteAt(own).archived, away(id)]).toEqual([false, null]);
  });
  it("one note taken out of a board put away is inside it again when that is undone", async () => {
    const site = board("Website");
    const n = note("Launch").id;
    for (const how of ["archive", "trash"] as const) {
      const before = await seen();
      const step = (await done(api.putAwayPlace(site, how, true))).undo!;
      const gone = await seen();
      const filed = noteAt(n).archived_at!;
      const at = thing(n)!.away_at!;
      if (how === "archive") await api.updateNote({ ...noteAt(n), archived: false, archived_at: null });
      else await api.untrashNotes([{ id: n, archived: false, archived_at: null }]);
      await now();
      expect([noteAt(n).archived, inside(n)]).toEqual([false, null]);
      if (how === "archive") await api.updateNote({ ...noteAt(n), archived: true, archived_at: filed });
      else await api.trashNotes([n], at);
      expect(await seen()).toEqual(gone);
      await done(api.vaultUndo(step));
      expect(await seen()).toEqual(before);
    }
  });
  it("one note taken out of two boards put away, one after the other, is back in each as all is undone", async () => {
    const site = board("Website");
    const n = note("Launch").id;
    for (const how of ["archive", "trash"] as const) {
      const before = await seen();
      const out = async () => {
        const [filed, at] = [noteAt(n).archived_at!, thing(n)!.away_at!];
        if (how === "archive") await api.updateNote({ ...noteAt(n), archived: false, archived_at: null });
        else await api.untrashNotes([{ id: n, archived: false, archived_at: null }]);
        await now();
        return async () => {
          if (how === "archive") await api.updateNote({ ...noteAt(n), archived: true, archived_at: filed });
          else await api.trashNotes([n], at);
          await now();
        };
      };
      const tick = () => new Promise((r) => setTimeout(r, 3));
      const other = (await api.createPlace("work", "board", null, "Other", null)).id;
      const one = (await done(api.putAwayPlace(site, how, true))).undo!;
      const again1 = await out();
      const moved = (await done(api.setHome([n], { at: "board", board: other }))).undo!;
      await tick();
      const two = (await done(api.putAwayPlace(other, how, true))).undo!;
      const again2 = await out();
      await again2();
      await done(api.vaultUndo(two));
      await done(api.vaultUndo(moved));
      await again1();
      expect(inside(n), how).not.toBeNull();
      await done(api.vaultUndo(one));
      await api.deletePlace(other);
      await now();
      expect(await seen(), how).toEqual(before);
    }
  });
  it("a note in the Trash out of an archived board goes back inside it", async () => {
    const site = board("Website");
    const n = note("Launch").id;
    await done(api.putAwayPlace(site, "archive", true));
    const [filed, box] = [noteAt(n).archived_at!, inside(n)];
    await api.trashNotes([n]);
    await now();
    expect([thing(n)!.away, inside(n)]).toEqual(["trash", null]);
    await api.untrashNotes([{ id: n, archived: true, archived_at: filed }]);
    await now();
    expect([thing(n)!.away, inside(n)]).toEqual(["archive", box]);
  });
  it("a link to what is gone for good, taken off, is set again with its name", async () => {
    const l = all.line_links!.find((x) => x.name === "Dune")!;
    await api.updateNote({ ...note("Dune"), title: "Dune Messiah" });
    await api.deleteNote(all.things!.find((t) => t.address === l.dst)!.note_id!, true);
    await again("?vault=sample");
    const dead = all.line_links!.find((x) => x.item_id === l.item_id)!;
    expect(dead.name).toBe("Dune Messiah");
    await done(api.lineLinkSet(l.item_id, null));
    expect((await done(api.lineLinkSet(l.item_id, dead.dst))).link).toEqual(dead);
    const other = all.items.find((i) => i.id !== l.item_id)!.id;
    expect(await why(api.lineLinkSet(other, dead.dst))).toBe("gone");
  });
  it("a dead link never loses its last words, its thing's title emptied before it went", async () => {
    const l = all.line_links!.find((x) => x.name === "Dune")!;
    await api.updateNote({ ...note("Dune"), title: "" });
    await api.deleteNote(all.things!.find((t) => t.address === l.dst)!.note_id!, true);
    await now();
    expect(all.line_links!.find((x) => x.item_id === l.item_id)!.name).toBe("Dune");
  });
  it("a kind's board deleted from the Archive leaves its notes there, to wait in the Inbox once restored", async () => {
    const [id, book] = [board("Books"), kind("Book").id];
    const dune = note("Dune").id;
    await done(api.vaultWrite([{ do: "kind_set", id: book, gone: true }]));
    await done(api.putAwayPlace(id, "archive", true));
    expect(inside(dune)).not.toBeNull();
    await done(api.vaultWrite([{ do: "kind_set", id: book, gone: false }]));
    await thereAndBack(() => api.putAwayPlace(id, "trash", true));
    expect([thing(dune)!.away, noteAt(dune).archived, noteAt(dune).board_id]).toEqual([null, true, null]);
    await api.updateNote({ ...noteAt(dune), archived: false, archived_at: null });
    await now();
    expect(thing(dune)!.waiting).toBe(true);
  });
  it("a kind's board sends its notes to the Inbox, whatever is asked, in one step; gone, no kind names it", async () => {
    const id = board("Books");
    const dune = all.notes.find((n) => n.board_id === id && n.id !== all.things!.find((t) => t.place_id === id)!.note_id)!.id;
    await thereAndBack(() => api.putAwayPlace(id, "trash", true));
    expect([noteAt(dune).archived, noteAt(dune).board_id, thing(dune)!.waiting, kind("Book").place_id]).toEqual([false, null, true, id]);
    const n = await api.createNote("Shelf", "work", "soft", "Sky", null);
    const made = await done(api.makeBoard(n.id, null));
    const shelf = made.places!.find((p) => p.name === "Shelf")!.id;
    await done(api.vaultWrite([{ do: "kind_set", id: kind("Book").id, place: shelf }]));
    const undone = await done(api.vaultUndo(made.undo!));
    expect([kind("Book").place_id, undone.kinds.length]).toEqual([null, 1]);
    await done(api.vaultUndo(undone.undo!));
    expect(kind("Book").place_id).toBe(shelf);
  });
  it("a board deleted by the old door and put back: a note sent to the Inbox since stays there, its own note is its own again", async () => {
    const p = place("Website");
    const own = all.things!.find((t) => t.place_id === p.id)!;
    const [sent, stays] = [note("Launch").id, note("Words").id];
    await api.updateNote({ ...noteAt(own.note_id!), board_id: null });
    const gone = await api.deletePlace(p.id);
    await now();
    expect([gone.own, thing(own.note_id!)!.place_id, noteAt(stays).board_id]).toEqual([own.address, null, null]);
    await done(api.setHome([sent], { at: "inbox", space: "work" }));
    await api.putBackPlace(gone);
    await now();
    expect([noteAt(sent).board_id, thing(sent)!.waiting, noteAt(stays).board_id, thing(own.note_id!)!.place_id]).toEqual([null, true, p.id, p.id]);
  });
  it("a folder put back leaves what was renamed or moved since", async () => {
    const f = board("Studio");
    const inner = places().filter((p) => p.parent_id === f && p.kind === "board");
    const other = await api.createPlace("work", "folder", null, "Elsewhere");
    const gone = await api.deletePlace(f);
    await api.renamePlace(inner[0].id, "Renamed");
    await api.movePlace(inner[1].id, other.id, null);
    await api.putBackPlace(gone);
    await now();
    const is = (id: number) => [places().find((p) => p.id === id)!.name, places().find((p) => p.id === id)!.parent_id];
    expect([is(inner[0].id), is(inner[1].id)]).toEqual([["Renamed", f], [inner[1].name, other.id]]);
  });
});

describe("kinds and details", () => {
  const rate = (title: string, v: number | null): VaultPatch => ({ do: "cell", of: { note: note(title).id }, field: field("Project", "Rate").id, cell: v });
  it("a value changed answers what depends on it, through the link", async () => {
    const made = await thereAndBack(() => api.vaultWrite([rate("Brochure", 60)]));
    const said = new Map(made.results.map((r) => [`${noteAt(all.things!.find((t) => t.address === r.address)!.note_id!).title} ${all.fields!.find((f) => f.id === r.field)!.name}`, r.cell]));
    expect(Object.fromEntries(said)).toEqual({ "Brochure Price": 1080, "Atelier Bois Billed": 3000 });
  });
  it("a tick somewhere else is worked out after it, and told", async () => {
    const told = vi.fn();
    api.onEvent("vault-changed" as never, told);
    const line = all.items.find((i) => i.text === "Send it to print")!;
    await api.updateItem({ ...line, done_at: Date.now() });
    await vi.waitFor(() => expect(told).toHaveBeenCalled());
    const results = told.mock.calls[0][0].results as { field: string; cell: unknown }[];
    expect(results.map((r) => [all.fields!.find((f) => f.id === r.field)!.name, r.cell]).sort()).toEqual([["Open", 1], ["Progress", 80]]);
  });
  it("a kind made with its details, its board and its list, given at once: one step", async () => {
    const [film, seen_, where] = [id32(1), id32(2), id32(3)];
    const doc = JSON.stringify({ format: 1, type: "doc", content: [{ type: "list", attrs: { id: "l1", of: { kind: film } } }] });
    const made = await thereAndBack(() =>
      api.vaultWrite([
        { do: "kind_make", id: film, name: "Film", symbol: "film", sort: 9, home: { make: { space: "personal", name: "Films" }, page: { base_rev: 0, doc } } },
        { do: "field_make", id: seen_, kind: film, name: "Seen", type: "date", options: {}, sort: 1, quiet: false },
        { do: "field_make", id: where, kind: film, name: "Cinema", type: "text", options: {}, sort: 2, quiet: true },
        { do: "give", of: { note: note("Walks").id }, kind: film },
        { do: "cell", of: { note: note("Walks").id }, field: seen_, cell: "2026-12-01" },
        { do: "home", notes: [note("Walks").id], home: { at: "main", space: "work" } },
      ]),
    );
    expect(made.kinds.map((k) => [k.name, k.gone_at])).toEqual([["Film", null]]);
    expect(made.pages.length).toBe(2);
    expect([kind("Film").place_id, note("Walks").space]).toEqual([board("Films"), "work"]);
  });
  it("a kind board written in since stays when the kind is taken back", async () => {
    const film = id32(1);
    const doc = JSON.stringify({ format: 1, type: "doc", content: [{ type: "list", attrs: { id: "l1", of: { kind: film } } }] });
    const made = await done(api.vaultWrite([{ do: "kind_make", id: film, name: "Film", symbol: "film", sort: 9, home: { make: { space: "personal", name: "Films" }, page: { base_rev: 0, doc } } }]));
    await api.pageSavePlace(board("Films"), 1, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Mine"}]}]}');
    await done(api.vaultUndo(made.undo!));
    expect(place("Films")).toBeTruthy();
    expect(kind("Film").gone_at).not.toBeNull();
    expect((await api.pageReadPlace(board("Films")))!.doc).toContain("Mine");
  });
  it("Book to Recipe loses nothing: the details wait, and the note is kept from going for good", async () => {
    const dune = note("Dune").id;
    await thereAndBack(() => api.vaultWrite([{ do: "give", of: { note: dune }, kind: kind("Recipe").id }]));
    expect(all.pages!.find((p) => p.note === dune)!.details).toBe(4);
    await thereAndBack(() => api.vaultWrite([{ do: "give", of: { note: dune }, kind: null }]));
    await done(api.vaultWrite([{ do: "give", of: { note: dune }, kind: kind("Book").id }]));
    expect(cell((await rows("Book")).get("Dune"), "Book", "Author")).toBe("Frank Herbert");
    const bare = await api.createNote("Bare", "work", "soft", "Sky", null);
    await done(api.vaultWrite([{ do: "give", of: { note: bare.id }, kind: kind("Book").id }]));
    expect(await api.deleteNote(bare.id)).toEqual({ trashed: true });
  });
  it("a link shows on both sides, and is set from either", async () => {
    const [signs, bakery, cycles] = [address("Shop signs"), address("Martin’s bakery"), address("Lyon Cycles")];
    const back = field("Client", "Projects").id;
    await thereAndBack(() => api.vaultWrite([{ do: "cell", of: { address: cycles }, field: back, cell: [address("Photos", "Projects"), signs] }]));
    expect(cell((await rows("Project")).get("Shop signs"), "Project", "Client")).toEqual([cycles]);
    expect(cell((await rows("Client")).get("Martin’s bakery"), "Client", "Projects")).toEqual([address("Logo")]);
    expect((await api.detailsOf({ address: bakery }))!.cells[field("Client", "Billed").id]).toBe(720);
    expect(await why(api.vaultWrite([{ do: "cell", of: { address: signs }, field: field("Project", "Client").id, cell: [signs] }]))).toBe("type");
    expect(await why(api.vaultWrite([{ do: "cell", of: { address: signs }, field: field("Project", "Client").id, cell: [bakery, cycles] }]))).toBe("type");
  });
  it("a detail removed and put back, a link with its other side; its name again taken meanwhile", async () => {
    await thereAndBack(() => api.vaultWrite([{ do: "field_set", id: field("Project", "Client").id, gone: true }]));
    expect(field("Client", "Projects").gone_at).not.toBeNull();
    expect(cell((await rows("Client")).get("Atelier Bois"), "Client", "Billed")).toEqual({ err: "gone" });
    const paid = field("Project", "Paid").id;
    await done(api.vaultWrite([{ do: "field_set", id: paid, gone: true }, { do: "field_make", id: id32(5), kind: kind("Project").id, name: "paid", type: "tick", options: {}, sort: 1, quiet: false }]));
    expect(await why(api.vaultWrite([{ do: "field_set", id: paid, gone: false }]))).toBe("name");
  });
  it("a type changed rewrites nothing, and back it is as it was", async () => {
    const author = field("Book", "Author").id;
    const made = await done(api.vaultWrite([{ do: "field_set", id: author, type: "number", options: {} }]));
    expect(cell((await rows("Book")).get("Dune"), "Book", "Author")).toBe("Frank Herbert");
    expect(made.fields.map((f) => f.type)).toEqual(["number"]);
    await done(api.vaultUndo(made.undo!));
    expect(field("Book", "Author").type).toBe("text");
  });
  it("a value kept from before its type changed reads the same on the page and in Search", async () => {
    const status = field("Book", "Status").id;
    const was = cell((await rows("Book")).get("Dune"), "Book", "Status");
    const made = await done(api.vaultWrite([{ do: "field_set", id: status, type: "text", options: {} }]));
    expect(cell((await rows("Book")).get("Dune"), "Book", "Status")).toBe("Read");
    expect((await api.searchWriting("read", 50)).some((h) => h.block === `detail:${status}`)).toBe(true);
    await done(api.vaultUndo(made.undo!));
    expect(cell((await rows("Book")).get("Dune"), "Book", "Status")).toBe(was);
    const price = field("Project", "Hours").id;
    const hours = cell((await rows("Project")).get("Website"), "Project", "Hours");
    await done(api.vaultWrite([{ do: "field_set", id: price, type: "text", options: {} }]));
    expect(cell((await rows("Project")).get("Website"), "Project", "Hours")).toBe(String(hours));
    expect((await api.searchWriting(String(hours), 50)).some((h) => h.block === `detail:${price}`)).toBe(true);
  });
  it("words that look like a choice's id stay words; a choice taken out is never read as its code", async () => {
    const [author, status] = [field("Book", "Author").id, field("Book", "Status").id];
    const says = async (of: string) => cell((await rows("Book")).get("Dune"), "Book", of);
    const typ = (id: string, type: "text" | "choice", options: Record<string, unknown>) => done(api.vaultWrite([{ do: "field_set", id, type, options }]));
    await done(api.vaultWrite([{ do: "cell", of: { note: note("Dune").id }, field: author, cell: "12345678" }]));
    await typ(author, "choice", { choices: [{ id: "0000000a", name: "Yes" }] });
    await typ(author, "text", {});
    expect(await says("Author")).toBe("12345678");
    await done(api.vaultWrite([{ do: "cell", of: { note: note("Dune").id }, field: author, cell: "20261221" }]));
    expect(await says("Author")).toBe("20261221");
    // Taken out of the list, then words; words, then a list without it, then words again.
    const held = (await says("Status")) as string;
    const had = field("Book", "Status").options.choices!;
    const others = had.filter((c) => c.id !== held);
    await typ(status, "choice", { choices: others });
    await typ(status, "text", {});
    expect((await says("Status")) ?? null).toBeNull();
    await typ(status, "choice", { choices: had });
    await typ(status, "text", {});
    expect(await says("Status")).toBe("Read");
    await typ(status, "choice", { choices: others });
    await typ(status, "text", {});
    expect((await says("Status")) ?? null).toBeNull();
  });
  it("a detail's value is taken where Dobo takes it, and refused where Dobo refuses it", async () => {
    const hours = field("Project", "Hours").id;
    const paid = field("Project", "Paid").id;
    const site = address("Website");
    const set = (a: string, f: string, v: unknown) => api.vaultWrite([{ do: "cell", of: { address: a }, field: f, cell: v as never }]);
    // Of another kind, or taken out: gone, whatever is given.
    expect(await api.vaultWrite([{ do: "cell", of: { address: address("Dune") }, field: hours, cell: "x" }])).toMatchObject({ ok: false, why: "gone", names: ["Hours"] });
    // Unticked is as if it had never been.
    await done(set(site, paid, 1));
    expect(cell((await rows("Project")).get("Website"), "Project", "Paid")).toBe(1);
    await done(set(site, paid, 0));
    expect(cell((await rows("Project")).get("Website"), "Project", "Paid")).toBeUndefined();
    await done(api.vaultWrite([{ do: "field_set", id: paid, gone: true }]));
    expect(await why(set(site, paid, 1))).toBe("gone");
    // What is in the Trash is put back before a link newly names it; one that did stays.
    const link = field("Project", "Client");
    const client = thing((await api.listRows({ kind: link.options.to! })).find((r) => noteAt(r.note).title === "Atelier Bois")!.note)!;
    await api.trashNotes([client.note_id!], null as never);
    await now();
    const named = cell((await rows("Project")).get("Website"), "Project", "Client");
    expect(named).toEqual([client.address]);
    expect(await why(set(site, link.id, named))).toBe("ok");
    await done(set(site, link.id, null));
    expect(await why(set(site, link.id, named))).toBe("away");
  });
  it("a link made another type takes its other side out, and an Undo brings it back", async () => {
    const link = field("Project", "Client").id;
    await thereAndBack(() => api.vaultWrite([{ do: "field_set", id: link, type: "text", options: {} }]));
    expect(field("Client", "Projects").gone_at).not.toBeNull();
    expect(await why(api.vaultWrite([{ do: "field_set", id: field("Client", "Projects").id, type: "text" }]))).toBe("type");
    await done(api.vaultWrite([{ do: "field_set", id: link, type: "link" }]));
    expect(field("Client", "Projects").gone_at).toBeNull();
    expect(cell((await rows("Client")).get("Atelier Bois"), "Client", "Projects")).toBeTruthy();
  });
  it("a choice renamed is renamed where a calculation compares with it, and Search looks again", async () => {
    const status = field("Book", "Status");
    const is = id32(6);
    await done(api.vaultWrite([{ do: "field_make", id: is, kind: kind("Book").id, name: "Over", type: "calc", options: { calc: { do: "=", of: [{ own: status.id }, { t: "Read" }] } }, sort: 9, quiet: false }]));
    const krev = all.pages!.find((p) => p.note === note("Dune").id)!.krev;
    const choices = status.options.choices!.map((c) => (c.name === "Read" ? { ...c, name: "Finished it" } : c));
    await done(api.vaultWrite([{ do: "field_set", id: status.id, options: { ...status.options, choices } }]));
    expect((await rows("Book")).get("Dune")!.cells[is]).toBe(1);
    expect(all.pages!.find((p) => p.note === note("Dune").id)!.krev).toBe(krev + 1);
    expect((await api.searchWriting("finished it", 20)).length).toBe(6);
  });
  it("what can't be kept refuses the whole change, and nothing of it stays", async () => {
    const before = await seen();
    const project = kind("Project").id;
    const [hours, price] = [field("Project", "Hours").id, field("Project", "Price").id];
    const good: VaultPatch[] = [{ do: "give", of: { place: board("Opening hours") }, kind: project }, { do: "kind_make", id: id32(7), name: "Tool", symbol: "tool", sort: 1, home: { make: { space: "work", name: "Tools" }, page: { base_rev: 0, doc: '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]}' } } }];
    const calc = (own: string) => ({ calc: { do: "+" as const, of: [{ own }, { n: 1 }] } });
    for (const [bad, code] of [
      [{ do: "cell", of: { note: note("Logo").id }, field: hours, cell: "twelve" }, "type"],
      [{ do: "cell", of: { note: note("Logo").id }, field: price, cell: 5 }, "type"],
      [{ do: "cell", of: { note: note("Logo").id }, field: id32(8), cell: 5 }, "gone"],
      [{ do: "cell", of: { note: note("Old flyer").id }, field: hours, cell: 5 }, "away"],
      [{ do: "give", of: { note: note("Inbox").id }, kind: project }, "inbox"],
      [{ do: "field_set", id: hours, name: "rate" }, "name"],
      [{ do: "kind_set", id: project, name: "Book" }, "name"],
      [{ do: "kind_make", id: "short", name: "X", symbol: "", sort: 1, home: null }, "id"],
      [{ do: "field_set", id: price, options: calc(price) }, "round"],
      [{ do: "field_set", id: price, options: calc(field("Project", "Deadline").id) }, "type"],
      [{ do: "field_set", id: hours, type: "calc", options: calc(price) }, "round"],
      [{ do: "home", notes: [note("Logo").id], home: { at: "board", board: board("Studio") } }, "folder"],
    ] as [VaultPatch, string][]) {
      const a = await api.vaultWrite([...good, bad]);
      expect(a.ok ? "ok" : a.why, JSON.stringify(bad)).toBe(code);
      if (code === "round" && !a.ok) expect(a.names[0]).toBe(a.names[a.names.length - 1]);
      expect(await seen()).toEqual(before);
    }
  });
  it("a kind taken out takes nothing with it, and comes back", async () => {
    expect((await done(api.vaultWrite([{ do: "kind_set", id: kind("Book").id, gone: false }]))).undo, "there already").toBeNull();
    await thereAndBack(() => api.vaultWrite([{ do: "kind_set", id: kind("Book").id, gone: true }]));
    expect((await api.detailsOf({ note: note("Dune").id }))!.cells[field("Book", "Author").id]).toBe("Frank Herbert");
    await done(api.vaultWrite([{ do: "kind_set", id: kind("Book").id, gone: false }]));
    expect((await rows("Book")).size).toBe(8);
  });
  it("a calculation tried as it is typed: its tree, its words, what it gives on a row", async () => {
    const client = kind("Client").id;
    const t = await done(api.calcTry(client, null, { text: "sum(projects.price where paid)" }, address("Martin’s bakery")));
    expect([t.text, t.gives, t.cell]).toEqual(["sum(Projects.Price where Paid)", "number", 720]);
    const first = await done(api.calcTry(client, field("Client", "Billed").id, { tree: t.tree }, null));
    expect([first.row, first.cell]).toEqual([address("Atelier Bois"), 1920]);
    expect(await api.calcTry(client, null, { text: "Billed × Costs" }, null)).toEqual({ ok: false, why: "unread", names: ["Costs"] });
    expect(await why(api.calcTry(client, field("Client", "Billed").id, { text: "Billed + 1" }, null))).toBe("round");
  });
});

describe("links of lines, pins, Recent", () => {
  it("a line's link is set, replaced, taken off, and set again by an Undo", async () => {
    const line = all.items.find((i) => i.text === "Check every link")!.id;
    const [dune, site] = [address("Dune"), address("Website")];
    expect((await done(api.lineLinkSet(line, dune))).was).toBeNull();
    const a = await done(api.lineLinkSet(line, site));
    expect([a.link, a.was]).toEqual([{ item_id: line, dst: site, name: "Website" }, { item_id: line, dst: dune, name: "Dune" }]);
    expect(all.line_links!.find((l) => l.item_id === line)!.dst).toBe(site);
    await done(api.lineLinkSet(line, a.was!.dst));
    expect((await done(api.lineLinkSet(line, null))).link).toBeNull();
    expect(await why(api.lineLinkSet(line, id32(1)))).toBe("gone");
  });
  it("an address for a note or a board, never the Inbox nor a folder; a pin, and what was opened", async () => {
    expect(await why(api.addressFor({ note: note("Inbox").id }))).toBe("inbox");
    expect(await why(api.addressFor({ place: board("Studio") }))).toBe("folder");
    expect((await done(api.addressFor({ place: board("Opening hours") }))).thing.note_id).toBeNull();
    const p = await done(api.setPin({ place: board("Opening hours") }, 2));
    expect(all.marks!.find((m) => m.address === p.thing.address)).toEqual({ address: p.thing.address, pin: 2, opened_at: null });
    expect(await api.markOpened({ note: note("Inbox").id })).toBeNull();
    expect((await api.markOpened({ note: note("Garden").id }))!.opened_at).toBeGreaterThan(0);
  });
});

it("changes made at random: each Undo gives back what was there, each Redo what it made, and no note is lost, hidden or split from its board", async () => {
  let seed = 5;
  const r = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const one = <T>(list: T[]): T => list[r(list.length)];
  const steps: VaultStep[] = [];
  let done_ = 0;
  for (let i = 0; i < 400; i++) {
    const notes = all.notes.filter((n) => n.title !== "Inbox").map((n) => n.id);
    const boards = places().filter((p) => p.kind !== "folder").map((p) => p.id);
    const space = one(["work", "personal"] as const);
    const book = () => field("Book", one(["Author", "Rating", "Finished"])).id;
    const change = one<() => Promise<VaultAnswer<VaultChanged>>>([
      () => api.setHome([one(notes), one(notes)], one([{ at: "board", board: one(boards) }, { at: "main", space }, { at: "inbox", space }, { at: "home" }])),
      () => api.makeBoard(one(notes), null),
      () => api.unmakeBoard(one(boards)),
      () => api.putAwayPlace(one(boards), one(["archive", "trash"]), r(2) === 0),
      () => api.putBackAway(one(boards)),
      () => api.putBackAway(one(boards)),
      () => api.placeSpace(one(boards), space),
      () => api.vaultWrite([{ do: "give", of: { note: one(notes) }, kind: one([kind("Book").id, kind("Project").id, null]) }]),
      () => api.vaultWrite([{ do: "cell", of: { note: one(notes) }, field: book(), cell: one([3, "words", "2026-02-03", null]) }]),
      () => (steps.length ? api.vaultUndo(one(steps)) : api.unmakeBoard(one(boards))),
    ]);
    const count = all.notes.length;
    const before = await seen();
    const a = await change();
    await now();
    if (!a.ok) {
      expect(await seen()).toEqual(before);
      continue;
    }
    if (!a.undo) continue;
    done_++;
    const after = await seen();
    const back = await done(api.vaultUndo(a.undo));
    // (A board made a note again gives a board that had none its own: that note stays, at home.)
    if (after.notes.length === before.notes.length) expect(await seen(), `change ${i}`).toEqual(before);
    const redo = await done(api.vaultUndo(back.undo!));
    if (after.notes.length === before.notes.length) expect(await seen(), `change ${i}, again`).toEqual(after);
    steps.push(redo.undo!);
    expect(all.notes.length).toBeGreaterThanOrEqual(count);
    for (const n of all.notes) {
      const p = places().find((x) => x.id === n.board_id);
      if (n.board_id != null) expect(p?.space, `${n.title} (${i})`).toBe(n.space);
      const own = places().find((x) => x.id === thing(n.id)?.place_id);
      if (own) expect([own.space, (own.kind as string) === "board-away"], `${n.title}, a board (${i})`).toEqual([n.space, n.archived]);
      if (thing(n.id)?.waiting) expect([n.board_id, own]).toEqual([null, undefined]);
    }
  }
  expect(done_).toBeGreaterThan(100);
}, 60_000);
