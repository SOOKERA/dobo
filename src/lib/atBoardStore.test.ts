// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// @board and #note in the store, over the preview's sample tree (?boards=sample): a line sent to a
// board goes into its note there, or into a new note there (one step Undo takes back whole); a
// word naming no board stays in the line; #note looks on the open board first; a note restored
// from the archive says which board it is back on.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import type { Note, Place } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample");
});

const place = (name: string): Place => s.store.places.find((p) => p.name === name)!;
const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const linesOf = (n: Note) => s.store.items.filter((i) => i.note_id === n.id).map((i) => i.text);
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};

describe("@board", () => {
  it("as soon as a board exists anywhere: from Personal (none of its own), @website is Work's", async () => {
    const { store } = s;
    await store.setView("personal");
    expect(store.hasBoards).toBe(false);
    expect(store.anyBoards).toBe(true);
    const it = await store.capture("Book @website soon", "idea");
    expect(store.notes.find((n) => n.id === it!.note_id)).toMatchObject({ space: "work", board_id: place("Website").id });
    await store.undo();
    await store.setView("work");
    expect(store.atBoards.map((r) => r.name).slice(0, 3)).toEqual(["Work", "Workshops", "Beta Studio"]);
  });

  it("@board #note: into that note on that board, said with the way to it", async () => {
    const { store } = s;
    store.openAt(null);
    const it = await store.capture("Check the notches @website #marquetry", "task");
    expect(it?.note_id).toBe(note("Marquetry order").id);
    expect(it?.text).toBe("Check the notches");
    expect(said()).toBe("Added to “Marquetry order” on the board Website");
    await store.undo();
    expect(linesOf(note("Marquetry order"))).not.toContain("Check the notches");
  });

  it("@board alone: a new note on that board, titled with the line's words; one Undo takes both back", async () => {
    const { store } = s;
    const before = store.notes.length;
    const it = await store.capture("Draft the invoice for March tomorrow 10am @invoices", "task");
    const made = store.notes.find((n) => n.id === it!.note_id)!;
    expect(made).toMatchObject({ title: "Draft the invoice for March", board_id: place("Invoices").id, space: "work" });
    expect(it?.due_at).not.toBeNull();
    expect(said()).toBe("New note “Draft the invoice for March” on the board Invoices");
    await store.undo();
    expect(store.notes.length).toBe(before);
    expect(store.items.some((i) => i.id === it!.id)).toBe(false);
    await store.redo();
    expect(store.notes.find((n) => n.id === made.id)?.board_id).toBe(place("Invoices").id);
    expect(store.items.find((i) => i.id === it!.id)?.note_id).toBe(made.id);
    await store.undo();
  });

  it("@board #new: a new note of that name there; #inbox: the Inbox (it's on no board)", async () => {
    const { store } = s;
    const it = await store.capture("Agenda @workshops #kickoff", "idea");
    expect(store.notes.find((n) => n.id === it!.note_id)).toMatchObject({ title: "Kickoff", board_id: place("Workshops").id });
    await store.undo();
    const inboxed = await store.capture("Later @workshops #inbox", "idea");
    expect(store.inboxIds.has(inboxed!.note_id)).toBe(true);
    expect(store.notes.some((n) => n.title === "Inbox" && n.board_id != null)).toBe(false);
    await store.undo();
  });

  it("@work: the main board; a word naming no board stays, the line going where it would have", async () => {
    const { store } = s;
    store.openAt(place("Website").id);
    const it = await store.capture("Ship it @work #hub", "task");
    expect(it?.note_id).toBe(note("Hub").id);
    await store.undo();
    const plain = await store.capture("Mail me@site.com @nobody", "task");
    expect(plain?.text).toBe("Mail me@site.com @nobody");
    expect(store.inboxIds.has(plain!.note_id)).toBe(true);
    await store.undo();
    store.openAt(null);
  });

  it("a board picked from the list wins over a shared name typed", async () => {
    const { store } = s;
    const twin = await store.createPlace("work", "board", place("Acme").id, "Workshops");
    expect(twin).toBeTruthy();
    const other = store.places.find((p) => p.name === "Workshops" && p.parent_id === place("Acme").id)!;
    // Typed: the shorter path (the top-level Workshops).
    expect(store.readCapture("x @workshops", "task").to?.id).toBe(place("Workshops").id);
    // Picked: that one.
    expect(store.readCapture("x @workshops", "task", { word: "workshops", board: { id: other.id, space: "work" } }).to?.id).toBe(other.id);
    // (A board open inside Acme: the one there first.)
    store.openAt(place("Acme").id);
    expect(store.readCapture("x @workshops", "task").to?.id).toBe(other.id);
    store.openAt(null);
    await store.undo();
  });
});

describe("an @word that only starts or holds a board's name", () => {
  it("stays in the line, which goes where it would without it; the reading says so", async () => {
    const { store } = s;
    await store.setView("work");
    store.openAt(null);
    for (const line of ["Call @son about the car", "Ask @al", "Text @w", "Meet Bob @studio", "Ping @onal"]) {
      expect(store.readCapture(line, "task").to, line).toBeNull();
      const it = await store.capture(line, "task");
      expect(it?.text, line).toBe(line);
      expect(store.inboxIds.has(it!.note_id), line).toBe(true);
      await store.undo();
    }
    // The whole name, or its tag: that board.
    expect(store.readCapture("x @beta-studio", "task").to?.id).toBe(place("Beta Studio").id);
    expect(store.readCapture("x @Beta_Studio", "task").to?.id).toBe(place("Beta Studio").id);
  });
});

describe("#note prefers the open board", () => {
  it("then the rest of the space, then anywhere", async () => {
    const { store } = s;
    await store.setView("work");
    const twin = await store.newNote("Hub", "work", place("Website").id);
    store.openAt(place("Website").id);
    let it = await store.capture("One #hub", "task");
    expect(it?.note_id).toBe(twin.id);
    await store.undo();
    store.openAt(null);
    it = await store.capture("Two #hub", "task");
    expect(it?.note_id).toBe(store.notes.find((n) => n.title === "Hub" && n.board_id == null)!.id);
    await store.undo();
    // On another board than the one open: said, with the way to it.
    store.openAt(place("Beta Studio").id);
    it = await store.capture("Three #marquetry", "task");
    expect(it?.note_id).toBe(note("Marquetry order").id);
    expect(said()).toBe("Added to “Marquetry order” on the board Website");
    await store.undo();
    store.openAt(null);
    await store.deleteNote(twin);
  });
});

describe("restored from the archive", () => {
  it("says the board it is back on", async () => {
    const { store } = s;
    await store.setView("work");
    await store.archive(note("Chenby Co"));
    await store.unarchive(note("Chenby Co"));
    expect(said()).toBe("“Chenby Co” is back on the board Beta Studio");
    // (Out of sight: the way to it too.)
    expect(s.store.toast?.more).toBeTruthy();
    // (Pressed in the Archive, where Restore is: the Archive goes, the board shows. App audit fix D.)
    store.archiveOpen = "board";
    s.store.toast?.more?.run();
    expect(store.archiveOpen).toBeNull();
    expect(store.openPlace?.name).toBe("Beta Studio");
    store.openAt(null);
    await store.archive(note("Hub"));
    await store.unarchive(note("Hub"));
    expect(said()).toBe("“Hub” is back on the board Work");
    expect(s.store.toast?.more).toBeFalsy();
  });

  it("its board gone meanwhile: on the main board, said so", async () => {
    const { store } = s;
    const n = note("Ribbon · Great Pantry");
    await store.archive(n);
    // (As a board a newer Dobo keeps, or one gone while the note was out of sight.)
    store.notes = store.notes.map((x) => (x.id === n.id ? { ...x, board_id: 9999 } : x));
    await store.unarchive(note("Ribbon · Great Pantry"));
    expect(note("Ribbon · Great Pantry").board_id).toBeNull();
    expect(said()).toBe("Restored to Work: its board is gone");
  });
});
