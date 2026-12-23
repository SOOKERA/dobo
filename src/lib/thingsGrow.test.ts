// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// One thing that grows, over the preview's world: a note made a board and back, a board archived,
// deleted (its notes kept, or gone with it), put back, dropped for good, taken to the other space.
// Each is ONE Undo step, tried with Undo, Redo and a reload between; what the store holds is what is
// saved, each time; and nothing a person has is ever lost or shown twice on the way.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import { mainKey, placeKey } from "./placeNav";
import type { Everything, Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let th: typeof import("./things.svelte");
let page: (typeof import("./page.svelte"))["page"];
let wall: (typeof import("./wall.svelte"))["wall"];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  th = await import("./things.svelte");
  page = (await import("./page.svelte")).page;
  wall = (await import("./wall.svelte")).wall;
  await s.store.setView("work");
});

const place = (name: string) => s.store.places.find((p) => p.name === name)!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === place(on).id))!;
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
const steps = () => (s.store.history as unknown as { past: unknown[] }).past.length;

/** What the store holds is what is saved, row by row; what differs, said. (An empty field and one left
 * out are the same; a thing's last name and space are for the day it is gone: read again then.) */
async function likeSaved(why = "") {
  // (The pages that say a renamed thing's new name are told a moment after.)
  await new Promise((r) => setTimeout(r));
  const e: Everything = await s.api.loadAll();
  const { store } = s;
  const flat = (r: object) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && k !== "last_name" && k !== "last_space").sort(([x], [y]) => (x < y ? -1 : 1))));
  const differ = <T extends object>(what: string, mine: readonly T[], saved: readonly T[], key: (x: T) => string | number) => {
    const [a, b] = [mine, saved].map((l) => new Map(l.map((x) => [key(x), flat(x)] as const)));
    return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).map((k) => `${what} ${k}: shown ${a.get(k)}, saved ${b.get(k)}`);
  };
  const out = [
    ...differ("note", store.notes, e.notes, (n) => n.id),
    ...differ("place", store.places, e.places!, (p) => p.id),
    ...differ("thing", store.things, e.things!, (t) => t.address),
    ...differ("page", store.pages, e.pages!, (p) => p.address),
  ];
  if (out.length) throw new Error(`${out.join("\n")}\n(${why})`);
}
/** Where every note is, in words: what a person would see. */
function seen(): Record<string, string> {
  const { store } = s;
  const out: Record<string, string> = {};
  for (const n of store.notes) {
    if (store.inboxIds.has(n.id)) continue;
    const w = store.whereOf(n);
    const away = store.isDropped(n.id) ? "gone" : store.awayOf(n.id);
    out[`${n.id} ${n.title}`] = `${n.space} ${w.at}${"id" in w ? w.id : ""} ${away}`;
  }
  return out;
}
/** A change, then Undo, Redo, Undo, with a reload after each: one step, each way to the very same. */
async function round(what: string, change: () => Promise<unknown>, moves = true) {
  const { store } = s;
  const before = seen();
  const n = steps();
  expect(await change(), what).toBeTruthy();
  expect(steps(), `${what}: one step`).toBe(n + 1);
  await likeSaved(what);
  const after = seen();
  if (moves) expect(after, what).not.toEqual(before);
  for (const [way, is] of [["undo", before], ["redo", after], ["undo", before], ["redo", after]] as const) {
    await store[way]();
    expect(seen(), `${what}, ${way}`).toEqual(is);
    await likeSaved(`${what}, ${way}`);
    await store.reload();
    expect(seen(), `${what}, ${way}, read again`).toEqual(is);
  }
}
/** Answers the question as it is asked; gives it back. */
function answer(with_: boolean | null) {
  let q: import("./things.svelte").EndQuestion | null = null;
  const usual = th.ends.question.bind(th.ends);
  vi.spyOn(th.ends, "question").mockImplementation((x) => {
    q = x;
    const p = usual(x);
    th.ends.answer(with_);
    return p;
  });
  return () => q;
}

describe("a note made a board, and back", () => {
  it("its card stays, its board comes beside the one it is on; one step each way", async () => {
    const { store } = s;
    const n = note("Launch", "Website");
    await round("make", () => th.makeBoard(n), false);
    const b = store.boardOfNote(n)!;
    expect([b.name, b.parent_id]).toEqual(["Launch", place("Website").parent_id]);
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "board", id: place("Website").id });
    expect(th.notesInside(n)).toBe(0);
    expect(said()).toBeDefined();
    // (A board already: that one, and no step.)
    const was = steps();
    expect((await th.makeBoard(n))!.id).toBe(b.id);
    expect(steps()).toBe(was);
    await round("unmake", () => th.unmakeBoard(b), false);
    expect(store.boardOfNote(n)).toBeUndefined();
    expect(th.notesInside(n)).toBeNull();
  });
  it("says where it went, with Open", async () => {
    const { store } = s;
    await th.makeBoard(note("Launch", "Website"));
    expect(said()).toBe("“Launch” is a board now, in Studio");
    (store.toast!.more!.run as () => void)();
    await vi.waitFor(() => expect(store.openPlace?.name).toBe("Launch"));
    await th.makeBoard(note("This week"));
    expect(said()).toBe("“This week” is a board now, in the boards’ tree");
  });
  it("in a folder: at home there when it waited in the Inbox, its card where it was else", async () => {
    const { store } = s;
    const n = note("This week");
    await store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to the Inbox");
    await round("folder", () => th.makeBoard(n, place("Clients").id));
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "home", id: store.boardOfNote(n)!.id });
    expect(store.boardOfNote(n)!.parent_id).toBe(s.store.places.find((p) => p.name === "Clients" && p.kind === "folder")!.id);
  });
  it("made a note again, its notes go where its card is, and so does the view that showed it; Undo brings it back", async () => {
    const { store } = s;
    const photos = place("Photos");
    store.goPlace(photos.id);
    expect(store.boardNotes.length).toBe(3);
    expect(await th.unmakeBoard(photos)).toBe(true);
    expect(store.openPlace?.id).toBe(place("Website").id);
    expect(store.boardNotes.map((n) => n.title)).toEqual(expect.arrayContaining(["Photographer", "Retouching", "Frames", "Photos"]));
    expect(said()).toBe("“Photos” is a note again. Its 3 notes are on the board Website");
    await store.undo();
    expect(store.openPlace?.id).toBe(photos.id);
    expect(store.boardNotes.length).toBe(3);
  });
  it("its wall's own things are said first; Cancel leaves it as it is", async () => {
    const photos = place("Photos");
    vi.spyOn(wall, "looseOn").mockReturnValue({ pictures: 1, words: 0, zones: 0, threads: 0 });
    const was = steps();
    const q = answer(null);
    expect(await th.unmakeBoard(photos)).toBe(false);
    expect(q()).toMatchObject({ how: "note", notes: 3, to: "Website", wall: true });
    expect(steps()).toBe(was);
    vi.restoreAllMocks();
    vi.spyOn(wall, "looseOn").mockReturnValue({ pictures: 1, words: 0, zones: 0, threads: 0 });
    answer(false);
    expect(await th.unmakeBoard(photos)).toBe(true);
    // (Its other side waits in the Trash, as a board made a note again.)
    expect(s.store.awayBoards.find((b) => b.place.id === photos.id)).toMatchObject({ how: "trash", unmade: true, notes: [] });
  });
});

describe("a board put away", () => {
  it("archived whole, its notes with it, without a question; one card in the Archive; restored", async () => {
    const { store } = s;
    const site = place("Website");
    const asked = vi.spyOn(th.ends, "question");
    const before = store.archived.length;
    await round("archive", () => th.endBoard(site, "archive"));
    expect(asked).not.toHaveBeenCalled();
    const card = store.awayBoards.find((b) => b.place.id === site.id)!;
    expect(card).toMatchObject({ how: "archive", unmade: false, filed: false });
    expect(card.note?.title).toBe("Website");
    expect(card.notes.map((n) => n.title).sort()).toEqual(["Contact form", "Launch", "Welcome screen", "Words"]);
    // (Never listed one by one as well.)
    expect(store.archived.length).toBe(before);
    // (Photos, a board whose card is on it, stays: at home meanwhile, back on it after.)
    expect(store.whereOf(note("Photos", "Website"))).toEqual({ at: "home", id: place("Photos").id });
    expect(store.places.find((p) => p.name === "Photos")!.kind).toBe("board");
    await round("restore", () => th.boardBack(site));
    expect(store.whereOf(note("Photos", "Website"))).toEqual({ at: "board", id: site.id });
    expect(said()).toBeDefined();
  });
  it("deleted: asked first, what it holds counted, its notes kept", async () => {
    const { store } = s;
    const site = place("Website");
    const q = answer(false);
    await round("delete, keep", () => th.endBoard(site, "trash"));
    expect(q()).toMatchObject({ how: "trash", card: false, notes: 4, both: true, to: "Work", page: true, wall: false, stay: ["Photos"] });
    expect(store.whereOf(note("Words"))).toEqual({ at: "main" });
    expect(store.awayBoards.find((b) => b.place.id === site.id)!.notes).toEqual([]);
    await round("put back", () => th.boardBack(site));
    expect(store.whereOf(note("Words"))).toEqual({ at: "main" });
  });
  it("deleted with its notes: they go and come back together, quiet meanwhile; a note archived before stays in the Archive", async () => {
    const { store } = s;
    const site = place("Website");
    const words = note("Words", "Website");
    await store.archive(words);
    const ring = store.items.filter((i) => i.note_id === note("Welcome screen", "Website").id);
    answer(true);
    await round("delete with", () => th.endBoard(site, "trash"));
    expect(said()).toBeDefined();
    expect(store.archived.some((n) => n.id === words.id)).toBe(true);
    expect(store.inTrash(words.id)).toBe(false);
    expect(store.trashed.some((n) => ring.some((i) => i.note_id === n.id))).toBe(false);
    expect(store.timed.some((i) => ring.some((r) => r.id === i.id))).toBe(false);
    await round("put back", () => th.boardBack(site));
    expect(store.timed.some((i) => ring.some((r) => r.id === i.id))).toBe(true);
    await th.endBoard(site, "trash");
    await round("for good", () => th.dropBoard(site));
    // (Shown nowhere any more: not in the Trash, not in the Archive.)
    expect(store.awayBoards.some((b) => b.place.id === site.id)).toBe(false);
    for (const list of [store.trashed, store.archived, store.visibleNotes]) expect(list.some((n) => store.isDropped(n.id))).toBe(false);
  });
  it("one answer: Cancel does nothing; gone meanwhile, nothing either", async () => {
    const was = [seen(), steps()];
    const q = answer(null);
    expect(await th.endBoard(place("Website"), "trash")).toBe(false);
    expect(q()).not.toBeNull();
    expect([seen(), steps()]).toEqual(was);
    expect(th.ends.ask).toBeNull();
  });
  it("on screen, the question fades before the board moves; Cancel is at once", async () => {
    const { ends } = th;
    const q = { board: place("Website"), how: "trash", card: false, notes: 4, both: true, to: "Work", page: true, wall: false, stay: [] } as const;
    const order: string[] = [];
    ends.drawn = true;
    const yes = ends.question({ ...q, stay: [] }).then((x) => void order.push(`answered ${x}`));
    ends.answer(true);
    expect(ends.ask).toBeNull();
    await Promise.resolve();
    order.push("gone");
    await yes;
    expect(order).toEqual(["gone", "answered true"]);
    const no = ends.question({ ...q, stay: [] });
    ends.answer(null);
    expect(await Promise.race([no, new Promise((ok) => setTimeout(() => ok("late"), 20))])).toBeNull();
  });
  it("from its card: it says it is a board, notes or not; the note is never put away alone", async () => {
    const { store } = s;
    const n = note("Launch", "Website");
    const b = (await th.makeBoard(n))!;
    const q = answer(true);
    await store.deleteNote(store.noteById(n.id)!);
    expect(q()).toMatchObject({ card: true, notes: 0 });
    expect(said()).toBe("Board “Launch” is in the Trash");
    expect(store.awayBoards.some((x) => x.place.id === b.id)).toBe(true);
    await store.undo();
    await store.archive(store.noteById(n.id)!);
    expect(said()).toBe("Board “Launch” archived");
    expect(store.awayBoards.find((x) => x.place.id === b.id)?.how).toBe("archive");
    await likeSaved();
  });
  it("Books: its notes are never deleted with it: they wait in the Inbox, one step with the board", async () => {
    const { store } = s;
    await store.setView("personal");
    const books = place("Books");
    const held = th.heldBy(books).notes.map((n) => n.id);
    expect(held.length).toBeGreaterThan(0);
    const q = answer(false);
    await round("Books", () => th.endBoard(books, "trash"));
    expect(q()).toMatchObject({ both: false, to: "the Inbox" });
    expect(held.every((id) => store.waitingNotes.some((n) => n.id === id))).toBe(true);
  });
  it("Books refused halfway: its notes are back on it, nothing half done", async () => {
    const { store, api } = s;
    const was = seen();
    const n = steps();
    answer(false);
    api.putAwayPlace = () => Promise.resolve({ ok: false, why: "gone", names: [] });
    expect(await th.endBoard(place("Books"), "trash")).toBe(false);
    expect(seen()).toEqual(was);
    expect(steps()).toBe(n);
    await likeSaved();
    expect(store.toast).not.toBeNull();
  });
  it("shown while it goes: the view goes up a level, and comes back with it", async () => {
    const { store } = s;
    const site = place("Website");
    store.goPlace(site.id);
    await th.endBoard(site, "archive");
    expect(store.openPlace?.name).toBe("Studio");
    await store.undo();
    expect(store.openPlace?.id).toBe(site.id);
    await store.redo();
    expect(store.openPlace?.name).toBe("Studio");
    // (Gone elsewhere since: it stays there.)
    store.goPlace(null);
    await store.undo();
    expect(store.openPlace).toBeNull();
  });
  it("a page of it open is saved and closed first", async () => {
    const own = s.store.noteOfBoard(place("Website").id)!;
    await page.openPage(own.id, "menu");
    await th.endBoard(place("Website"), "archive");
    expect(page.open).toBe(false);
  });
  it("the Archive and the Trash emptied, boards among them: one step each", async () => {
    const { store } = s;
    await store.archive(note("This week"));
    await th.endBoard(place("Website"), "archive");
    await round("empty the Archive", async () => (await store.emptyArchive(), true));
    expect(store.archived).toEqual([]);
    expect(store.awayBoards.every((b) => b.how === "trash")).toBe(true);
    const was = seen();
    await store.emptyTrash();
    expect(store.trashed).toEqual([]);
    expect(store.awayBoards).toEqual([]);
    await store.undo();
    expect(seen()).toEqual(was);
    // (Deleted from the Archive, a board goes back there.)
    expect(await th.boardBack(store.awayBoards.find((b) => b.place.name === "Website")!.place)).toBe(true);
    expect(said()).toBe("“Website” is back in the archive");
    expect(store.awayBoards.find((b) => b.place.name === "Website")!.how).toBe("archive");
  });
});

describe("the other space", () => {
  it("a board with everything in it, from the tree, or by its card", async () => {
    const { store } = s;
    const photos = place("Photos");
    await round("tree", () => th.boardToSpace(photos, "personal"));
    expect(place("Photos").space).toBe("personal");
    expect(store.notesOn(photos.id).length).toBe(3);
    expect(store.whereOf(store.noteOfBoard(photos.id)!)).toEqual({ at: "home", id: photos.id });
    await store.undo();
    const card = note("Photos", "Website");
    await round("card", () => store.moveNoteTo(card, { space: "personal", board: null }));
    expect(store.whereOf(store.noteById(card.id)!)).toEqual({ at: "main" });
    expect(place("Photos").space).toBe("personal");
    await store.undo();
    await store.setNoteSpace(card, "personal");
    expect(said()).toBe("Board “Photos” moved to Personal, with its 3 notes");
    expect(store.notesOn(photos.id).every((n) => n.space === "personal")).toBe(true);
    await likeSaved();
  });
});

describe("one name", () => {
  it("renamed on its card or in the sidebar, the other follows; Undo and Redo too", async () => {
    const { store } = s;
    const photos = place("Photos");
    const card = note("Photos", "Website");
    await store.rename(card, "Pictures");
    expect(place("Pictures").id).toBe(photos.id);
    await likeSaved("card");
    await store.undo();
    expect([place("Photos").id, store.noteById(card.id)!.title]).toEqual([photos.id, "Photos"]);
    await likeSaved("undone");
    await store.renamePlace(place("Photos"), "Portraits");
    expect(store.noteById(card.id)!.title).toBe("Portraits");
    await likeSaved("tree");
    await store.undo();
    expect(store.noteById(card.id)!.title).toBe("Photos");
    await store.redo();
    expect(store.noteById(card.id)!.title).toBe("Portraits");
    await likeSaved("again");
  });
  it("a long title is never cut by the board's Undo", async () => {
    const { store } = s;
    const card = note("Photos", "Website");
    const long = "A very long name, ".repeat(17).trim();
    await store.rename(card, long);
    expect(store.boardOfNote(card)!.name.length).toBeLessThanOrEqual(200);
    await store.renamePlace(store.boardOfNote(card)!, "Short");
    expect(store.noteById(card.id)!.title).toBe("Short");
    await store.undo();
    expect(store.noteById(card.id)!.title).toBe(long);
    await likeSaved();
  });
});

describe("counts", () => {
  it("the tree counts notes, the card says its own tasks and its notes inside, never added", async () => {
    const { store } = s;
    const card = note("Photos", "Website");
    const open = () => (store.itemsByNote.get(card.id) ?? []).filter((i) => i.kind === "task" && i.done_at == null).length;
    expect([open(), th.notesInside(card), store.boardCounts.get(placeKey(place("Photos").id))]).toEqual([1, 3, 3]);
    await store.addLine(note("Photographer", "Photos").id, "One more", "task");
    expect([open(), th.notesInside(card)]).toEqual([1, 3]);
    await store.newNote("Prints", "work", place("Photos").id);
    expect([open(), th.notesInside(card), store.boardCounts.get(placeKey(place("Photos").id))]).toEqual([1, 4, 4]);
    expect(store.boardCounts.get(placeKey(place("Website").id))).toBe(5);
    expect(store.boardCounts.get(mainKey("work"))).toBe(store.notes.filter((n) => n.space === "work" && !n.archived && store.whereOf(n).at === "main").length);
  });
});

describe("made and taken back", () => {
  it("a new board written in since goes to the Trash with its page, and its Redo has it back", async () => {
    const { store } = s;
    const b = (await store.createPlace("work", "board", null, "Plans"))!;
    const doc = JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "p0" }, content: [{ type: "text", text: "Some words" }] }] });
    expect((await store.savePlacePage(b.id, 0, doc)).ok).toBe(true);
    await store.undo();
    expect(store.awayBoards.find((x) => x.place.id === b.id)?.note?.title).toBe("Plans");
    expect(said()).toBe("Board in the Trash, with its page");
    await likeSaved();
    await store.redo();
    expect(store.boardSpaces.has(b.id)).toBe(true);
    expect(store.pageOfBoard(b.id)?.holds).toBeGreaterThan(0);
    await likeSaved();
  });
  it("a note given a kind or a detail since is kept as one written in", async () => {
    const { store, api } = s;
    const n = await store.newNoteAt("Emma", { at: "board", board: place("Photos").id });
    await store.vaultDo("Edited", () => api.vaultWrite([{ do: "give", of: { note: n.id }, kind: store.kinds[0].id }]));
    expect([store.written(n.id), store.kept(n.id)]).toEqual([false, true]);
    const made = (store.history as unknown as { past: { undo(): Promise<void> }[] }).past.at(-2)!;
    await made.undo();
    expect(store.inTrash(n.id)).toBe(true);
    expect(store.kindOf(n.id)?.id).toBe(store.kinds[0].id);
  });
});

describe("what moves on the board", () => {
  it("the cards that leave fade together before the change, those that come settle in after; a board that goes is one movement", async () => {
    const { store } = s;
    const left: number[][] = [];
    store.noteLeaves = async (ids) => void left.push(ids);
    store.goPlace(place("Website").id);
    const n = note("Words", "Website");
    await store.moveNoteTo(n, { space: "work", board: null, inbox: true });
    expect(left.splice(0)).toEqual([[n.id]]);
    store.arriving = [];
    await store.undo();
    expect(store.arriving).toEqual([n.id]);
    store.arriving = [];
    await store.redo();
    expect(left.splice(0)).toEqual([[n.id]]);
    // (Dropped on the tree: gone from the board already.)
    await store.undo();
    await store.moveNoteTo(store.noteById(n.id)!, { space: "work", board: null, inbox: true }, { left: true });
    expect(left.splice(0)).toEqual([]);
    store.arriving = [];
    await th.endBoard(place("Website"), "archive");
    expect([left, store.arriving]).toEqual([[], []]);
    // (Its notes come where the main board shows: kept as it is deleted.)
    await store.undo();
    store.goPlace(null);
    store.arriving = [];
    answer(false);
    await th.endBoard(place("Website"), "trash");
    expect([...store.arriving].sort()).toEqual(["Welcome screen", "Contact form", "Launch"].map((x) => note(x).id).sort());
    store.noteLeaves = null;
  });
  it("a note renamed while its card leaves keeps its new name", async () => {
    const { store } = s;
    store.goPlace(place("Website").id);
    const n = note("Words", "Website");
    let renamed: Promise<void> | null = null;
    store.noteLeaves = async () => {
      // (No timers: which of two comes first is the PC's to say when it is busy.)
      await 0;
      renamed = store.rename(store.noteById(n.id)!, "Sentences");
      await 0;
    };
    await store.moveNoteTo(n, { space: "work", board: null, inbox: true });
    expect(renamed).not.toBeNull();
    await renamed;
    store.noteLeaves = null;
    expect(store.noteById(n.id)!.title).toBe("Sentences");
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "inbox" });
    await likeSaved();
  });
});

describe("in whatever order", () => {
  it.each([1, 2, 3, 4, 5, 6])("anything, undone and redone at random: what shows is what is saved, no note lost (%i)", async (seed) => {
    const { store } = s;
    let x = seed * 2654435761;
    const rnd = (n: number) => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0), Math.floor((x / 2 ** 32) * n));
    const pick = <T>(l: readonly T[]): T => l[rnd(l.length)];
    vi.spyOn(th.ends, "question").mockImplementation(() => Promise.resolve([true, false, null][rnd(3)]));
    const ids = new Set(store.notes.map((n) => n.id));
    const boards = () => store.places.filter((p) => store.boardSpaces.has(p.id));
    const plain = () => store.notes.filter((n) => !n.archived && !store.inboxIds.has(n.id));
    const log: string[] = [];
    for (let i = 0; i < 45; i++) {
      const n = pick(plain());
      // (Every board put away: there is none to do anything to.)
      const b = pick(boards()) ?? { ...store.places[0], id: -1 };
      const space = pick(["work", "personal"] as const);
      const go: [string, () => Promise<unknown>][] = [
        [`make ${n.id}`, () => th.makeBoard(n)],
        [`unmake ${b.id}`, () => th.unmakeBoard(b)],
        [`archive ${b.id}`, () => th.endBoard(b, "archive")],
        [`trash ${b.id}`, () => th.endBoard(b, "trash")],
        ["back", async () => store.awayBoards.length && th.boardBack(pick(store.awayBoards).place)],
        [`space ${b.id}`, () => th.boardToSpace(b, space)],
        [`inbox ${n.id}`, () => store.moveNoteTo(n, { space: n.space, board: null, inbox: true })],
        [`move ${n.id} ${b.id}`, () => store.moveNoteTo(n, { space: b.space, board: b.id })],
        [`main ${n.id} ${space}`, () => store.moveNoteTo(n, { space, board: null })],
        [`bin ${n.id}`, () => store.deleteNote(n)],
        [`file ${n.id}`, () => store.archive(n)],
        ["note back", async () => store.trashed.length && store.putBackNote(pick(store.trashed))],
        ["restore", async () => store.archived.length && store.unarchive(pick(store.archived))],
        [`rename ${n.id}`, () => store.rename(n, `Name ${i}`)],
        [`rename board ${b.id}`, () => store.renamePlace(b, `Board ${i}`)],
        ["go", async () => store.goPlace(pick([null, b.space === store.view ? b.id : null]))],
        ["undo", () => store.undo()],
        ["undo", () => store.undo()],
        ["undo", () => store.undo()],
        ["redo", () => store.redo()],
        ["redo", () => store.redo()],
      ];
      const [what, run] = pick(go);
      log.push(what);
      await run();
      await likeSaved(log.join(" · "));
      for (const id of ids) expect(store.notes.some((m) => m.id === id), `${id} lost: ${log.join(" · ")}`).toBe(true);
      // (Each live note shows in one place, and one only.)
      for (const m of plain()) {
        const w = store.whereOf(m);
        if (w.at === "board") expect(store.boardSpaces.get(w.id), log.join(" · ")).toBe(m.space);
        expect(store.waitingNotes.some((k) => k.id === m.id)).toBe(w.at === "inbox" && (store.view === "all" || store.view === m.space));
      }
    }
    for (let i = 0; i < 60 && store.history.canUndo; i++) await store.undo();
    await likeSaved(`all undone: ${log.join(" · ")}`);
  }, 60_000);
});
