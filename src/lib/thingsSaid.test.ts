// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What is said of a board or a note that goes is what happened to it: how many notes went, what stays,
// what is gone, what Undo gives back; and a note is in a board put away only as Rust has it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let th: typeof import("./things.svelte");
let cards: typeof import("./awayCards.svelte");
let i18n: (typeof import("./i18n.svelte"))["i18n"];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  th = await import("./things.svelte");
  cards = await import("./awayCards.svelte");
  i18n = (await import("./i18n.svelte")).i18n;
  i18n.choice = "en";
  await s.store.setView("all");
});

const place = (name: string) => s.store.places.find((p) => p.name === name && p.kind !== "folder")!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === place(on).id))!;
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
/** What is said, in both languages. */
const both = () => {
  const en = said();
  i18n.choice = "fr";
  const fr = said();
  i18n.choice = "en";
  return [en, fr?.replace(/[\u00a0\u202f]/g, " ")];
};
const board = (id: number) => s.store.awayBoards.find((b) => b.place.id === id)!;

/** "Books" in the Archive with its notes: archived while "Book" was taken out, which is then put back. */
async function booksAway() {
  const { store } = s;
  const k = store.kinds.find((x) => x.place_id != null && store.boardSpaces.has(x.place_id) && store.notesOn(x.place_id).length)!;
  const b = store.places.find((p) => p.id === k.place_id)!;
  await store.vaultDo("Taken out of Dobo", () => s.api.vaultWrite([{ do: "kind_set", id: k.id, gone: true }]));
  await th.endBoard(b, "archive");
  await store.vaultDo("Details changed", () => s.api.vaultWrite([{ do: "kind_set", id: k.id, gone: false }]));
  expect(th.isKindBoard(b)).toBe(true);
  expect(board(b.id).notes.length).toBeGreaterThan(1);
  return board(b.id);
}

describe("a kind's board in the Archive", () => {
  it("deleted there, its notes are said to stay, and do", async () => {
    const books = await booksAway();
    const n = books.notes.length;
    await cards.trashAwayBoard(books);
    expect(board(books.place.id)).toMatchObject({ how: "trash", notes: [] });
    expect(both()).toEqual([
      `Board “${books.place.name}” is in the Trash. Its ${n} notes stay in the Archive`,
      `Le tableau « ${books.place.name} » est dans la corbeille. Ses ${n} notes restent dans les archives`,
    ]);
    await s.store.undo();
    expect(board(books.place.id).notes.length).toBe(n);
  });

  it("emptied with the Archive, its notes go to the Trash too, and all of it comes back", async () => {
    const books = await booksAway();
    const n = cards.awayCount("archive");
    await s.store.emptyArchive();
    expect(cards.awayCount("archive")).toBe(0);
    expect(said()).toBe("What was in the Archive is in the Trash now");
    await s.store.undo();
    expect(cards.awayCount("archive")).toBe(n);
    expect(board(books.place.id).notes.length).toBe(books.notes.length);
  });
});

describe("a board to the other space", () => {
  it("counts the notes that go, not the cards that are boards and stay", async () => {
    const { store } = s;
    const b = place("Website");
    if (!th.heldBy(b).stay.length) await th.makeBoard(th.heldBy(b).notes[0]);
    const go = th.heldBy(b).notes.length;
    expect(store.notesOn(b.id).length).toBeGreaterThan(go);
    await th.boardToSpace(b, "personal");
    expect(said()).toBe(`Board “Website” moved to Personal, with its ${go} notes`);
  });
  it("the same by its card", async () => {
    const { store } = s;
    const own = (await th.makeBoard(note("This week")))!;
    await store.setNoteBoard(note("Words"), own.id);
    await store.setNoteBoard(note("Launch"), own.id);
    await store.setNoteBoard(note("Contact form"), own.id);
    await th.makeBoard(note("Contact form"));
    await store.setNoteSpace(store.noteOfBoard(own.id)!, "personal");
    expect(said()).toBe("Board “This week” moved to Personal, with its 2 notes");
  });
});

describe("the Trash emptied", () => {
  it("one board refused: nothing is said to be gone for good over it", async () => {
    const { store } = s;
    await store.deleteNote(note("Words"));
    vi.spyOn(th.ends, "question").mockResolvedValue(true);
    await th.endBoard(place("Photos"), "trash");
    const drop = vi.spyOn(s.api, "dropAway").mockResolvedValue({ ok: false, why: "restored", names: [] } as never);
    await store.emptyTrash();
    expect(drop).toHaveBeenCalled();
    expect(said()).not.toBe("What was in the Trash is gone for good");
    expect(said()).toBeTruthy();
  });
  it("boards among what it held: its Undo doesn't speak of notes", async () => {
    const { store } = s;
    for (const n of [...store.trashed]) await store.putBackNote(n);
    vi.spyOn(th.ends, "question").mockResolvedValue(true);
    await th.endBoard(place("Photos"), "archive");
    await store.emptyArchive();
    await store.undo();
    expect(both()).toEqual(["Back in the Archive", "De retour dans les archives"]);
    await store.redo();
    expect(said()).toBe("Archive emptied again");
    await store.emptyTrash();
    await store.undo();
    expect(both()).toEqual(["Back in the Trash", "De retour dans la corbeille"]);
  });
});

describe("a note put back alone", () => {
  it("its board in the Trash, or in the Archive, is said to be there, not gone", async () => {
    const { store } = s;
    const words = note("Words", "Website");
    const launch = note("Launch", "Website");
    await store.deleteNote(words);
    await store.archive(launch);
    vi.spyOn(th.ends, "question").mockResolvedValue(true);
    await th.endBoard(place("Website"), "trash");
    await store.putBackNote(store.noteById(words.id)!);
    expect(both()).toEqual(["Put back on Work: its board is in the Trash", "Remise sur le tableau Travail : son tableau est dans la corbeille"]);
    await store.unarchive(store.noteById(launch.id)!);
    expect(both()).toEqual(["Restored to Work: its board is in the Trash", "Remise sur le tableau Travail : son tableau est dans la corbeille"]);
  });
  it("Undo pressed at once after one is taken out of a board put away takes that back", async () => {
    const { store } = s;
    const site = place("Website");
    const n = note("Words", "Website");
    await th.endBoard(site, "archive");
    const load = s.api.loadAll.bind(s.api);
    s.api.loadAll = async () => {
      const all = await load();
      await new Promise((ok) => setTimeout(ok, 15));
      return all;
    };
    const out = store.unarchive(store.noteById(n.id)!);
    await new Promise((ok) => setTimeout(ok, 3));
    await Promise.all([out, store.undo()]);
    expect([store.noteById(n.id)!.archived, board(site.id)?.how]).toEqual([true, "archive"]);
    expect(board(site.id).notes.some((x) => x.id === n.id)).toBe(true);
  });
});

describe("a line's link", () => {
  it("says the last name of what is deleted for good", async () => {
    const { store } = s;
    const lw = await import("./lineWords");
    const to = await store.newNoteAt("Old name", { at: "main", space: "work" });
    const line = (await store.addLine(note("Words").id, "Read", "task"))!;
    await store.setLineLink(line.id, await store.addressOf({ note: to.id }), "Link added");
    await store.rename(store.noteById(to.id)!, "New name");
    await store.deleteNote(store.noteById(to.id)!);
    await store.emptyTrash();
    expect(lw.lineWords(line)).toBe("Read New name");
    await store.reload();
    expect(lw.lineWords(line)).toBe("Read New name");
  });
});

describe("a note waiting in the Inbox", () => {
  it("is woken by no thread of a wall it visited, nor named at the foot of the card before it", async () => {
    const { store } = s;
    const { wall } = await import("./wall.svelte");
    await store.setView("work");
    const photos = String(place("Photos").id);
    const n = note("Launch", "Website");
    const a = store.notesOn(place("Photos").id)[0];
    for (const i of store.items.filter((x) => x.note_id === a.id && x.kind === "task")) await store.deleteItem(i);
    await store.addLine(n.id, "to do", "task");
    const t = (await store.addLine(a.id, "first", "task"))!;
    await wall.open(photos);
    await wall.putOn(photos, n.id, { x: 0, y: 0, w: 248, h: 0, rotation: 0 });
    await wall.link(photos, wall.noteRow(photos, a.id)!.id, wall.noteRow(photos, n.id)!.id);
    await store.toggleDone(t);
    expect([wall.wokenAt(n.id) != null, wall.outOf(photos, a.id)?.to.title]).toEqual([true, "Launch"]);
    await store.moveNoteTo(store.noteById(n.id)!, { space: "work", board: null, inbox: true });
    expect([wall.wokenAt(n.id) != null, wall.outOf(photos, a.id)]).toEqual([false, null]);
    // (Back on its board, it is as it was.)
    await store.undo();
    expect([wall.wokenAt(n.id) != null, wall.outOf(photos, a.id)?.to.title]).toEqual([true, "Launch"]);
  });
});

describe("a note put away with its board", () => {
  it("is in its card only when both went together, as Rust has it; otherwise it has a card of its own", async () => {
    const { store } = s;
    const site = place("Website");
    const n = note("Words", "Website");
    await th.endBoard(site, "archive");
    expect(store.archived.some((x) => x.id === n.id)).toBe(false);
    for (const loose of [{ archived_at: 1 }, { board_id: place("Photos").id }]) {
      const was = store.notes;
      store.notes = was.map((x) => (x.id === n.id ? { ...x, ...loose } : x));
      expect(board(site.id).notes.some((x) => x.id === n.id), JSON.stringify(loose)).toBe(false);
      expect(store.archived.some((x) => x.id === n.id), JSON.stringify(loose)).toBe(true);
      store.notes = was;
    }
  });
  it("one that is in it no more, deleted from the Archive with it, goes back to the Archive", async () => {
    const { store } = s;
    const site = place("Website");
    const n = note("Words", "Website");
    await th.endBoard(site, "archive");
    await cards.trashAwayBoard(board(site.id));
    expect(store.fromArchive(n.id)).toBe(false);
    const was = store.notes;
    store.notes = was.map((x) => (x.id === n.id ? { ...x, archived_at: 1 } : x));
    expect([store.trashed.some((x) => x.id === n.id), store.fromArchive(n.id)]).toEqual([true, true]);
    store.notes = was;
    expect(store.fromArchive(n.id)).toBe(false);
  });
  it("the preview's own boards put away hold their notes, whatever the moment it is made", async () => {
    let t = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => (t += 1));
    vi.resetModules();
    const { store } = await (await import("./testStore")).testStore("?vault=sample");
    vi.mocked(Date.now).mockRestore();
    const at = new Map(store.things.filter((x) => x.place_id != null && x.away).map((x) => [x.address, x.away_at]));
    const held = store.things.flatMap((x) => {
      const w = (JSON.parse(x.away_with ?? "{}") as { with?: string }).with;
      return w ? [[x.away_at, at.get(w)]] : [];
    });
    expect(held.length).toBeGreaterThan(0);
    for (const [mine, its] of held) expect(mine).toBe(its);
  });
});

describe("a board's page out beside it", () => {
  it("holds the clock's switch of space, and a reminder only offers itself, as with a page open", async () => {
    const { store } = s;
    const { page } = await import("./page.svelte");
    const inner = store as unknown as { applyClock: (atStart: boolean) => void; onRing: (e: object) => void };
    const now = store.clockSpace(new Date());
    const other = now === "work" ? "personal" : "work";
    await store.setSetting("work_hours", { ...store.workHours, on: true });
    await store.setView(other);
    await store.setSetting("clock_space_last", other);
    page.beside = true;
    inner.applyClock(false);
    expect(store.view).toBe(other);
    const n = store.notes.find((x) => !x.archived && x.space === now && store.whereOf(x).at === "main" && !store.inboxIds.has(x.id))!;
    const line = (await store.addLine(n.id, "ring", "task"))!;
    inner.onRing({ item: line, space: n.space, note_title: n.title });
    expect([store.view, store.banner?.kind]).toEqual([other, "offer"]);
    page.beside = false;
    inner.applyClock(false);
    expect(store.view).toBe(now);
  });
});

describe("a board called Inbox", () => {
  it("is “Inbox (2)” from the moment it has a note of its own, as saved; a note again and back too", async () => {
    const { store } = s;
    const b = (await store.createPlace("work", "board", null, "Fresh"))!;
    const name = () => store.places.find((p) => p.id === b.id)!.name;
    await store.renamePlace(b, "Inbox");
    expect(name()).toBe("Inbox");
    await store.placeLine(b.id, "a task", "task");
    expect(name()).toBe("Inbox (2)");
    await th.unmakeBoard(b);
    await store.undo();
    expect(name()).toBe("Inbox (2)");
  });
});
