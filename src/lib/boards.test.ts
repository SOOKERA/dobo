// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Boards and folders in the store, over the preview's sample tree (?boards=sample): the board
// shows the open board's notes while the Next line and the strip still cover the whole space;
// making, renaming, moving and deleting places, and a note moved to a board, each one step Undo
// takes back whole, with the same ids.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { childrenOf } from "./places";
import type { Note, Place } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample");
});

const place = (name: string): Place => s.store.places.find((p) => p.name === name)!;
const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const titles = (list: readonly { title: string }[]) => list.map((n) => n.title).sort();
/** The words the toast says now. */
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
const saved = async () => s.api.loadAll();
const byId = (list: Place[] | undefined) => [...(list ?? [])].sort((a, b) => a.id - b.id);

describe("where you are", () => {
  it("opens on the main board, as before boards: every note not on another board", async () => {
    const { store } = s;
    await store.setView("work");
    expect(store.openPlace).toBeNull();
    expect(titles(store.boardNotes)).toEqual(["Hub", "Lindwick"]);
    expect(store.stripNotes.map((n) => n.title)).toEqual(["Inbox"]);
    // The Next line covers the whole space: Chenby's deadline, on Beta Studio, is in it.
    expect(store.timed.some((i) => i.text === "Send napkin samples to Chenby")).toBe(true);
    expect(store.stepsView).toBe("work");
  });

  it("shows only the open board's notes, the strip and the Next line staying as they are", () => {
    const { store } = s;
    const timed = store.timed;
    store.openAt(place("Beta Studio").id);
    expect(titles(store.boardNotes)).toEqual(["Chenby Co"]);
    expect(store.stripNotes.map((n) => n.title)).toEqual(["Inbox"]);
    expect(store.timed).toEqual(timed);
    expect(store.stepsView).toBe(`work@${place("Beta Studio").id}`);
    // A folder shows no notes (its boards and folders instead).
    store.openAt(place("Clients").id);
    expect(store.boardNotes).toEqual([]);
    expect(store.stripNotes.length).toBe(1);
    // Personal keeps its own place: its main board.
    store.openAt(null);
  });

  it("in All: both main boards at the top, one board alone once opened", async () => {
    const { store } = s;
    await store.setView("all");
    expect(titles(store.boardNotes)).toEqual(["Hub", "Lindwick", "Photographies", "Tarte du mois"]);
    // (The sample has Work's Inbox only.)
    expect(store.stripNotes.map((n) => n.title)).toEqual(["Inbox"]);
    store.openAt(place("Website").id);
    expect(titles(store.boardNotes)).toEqual(["Marquetry order"]);
    store.openAt(null);
    await store.setView("personal");
    // A Work board doesn't open in Personal.
    store.openAt(place("Website").id);
    expect(store.openPlace).toBeNull();
    await store.setView("work");
  });

  it("a note jumped to opens its board (and its space)", async () => {
    const { store } = s;
    await store.setView("personal");
    store.focusNote(note("Marquetry order").id);
    expect(store.view).toBe("work");
    expect(store.openPlace?.name).toBe("Website");
    store.focusNote(note("Hub").id);
    expect(store.openPlace).toBeNull();
  });
});

describe("making and tidying", () => {
  it("a new folder: refused with another's name there; a new board: undone and redone with its id", async () => {
    const { store } = s;
    const before = store.places.length;
    expect(await store.createPlace("work", "folder", null, "  clients ")).toBeNull();
    expect(said()).toBe("There’s already a board or folder called “clients” here.");
    expect(await store.createPlace("work", "board", null, "work")).toBeNull();
    const made = (await store.createPlace("work", "board", place("Admin").id, " Payroll "))!;
    expect(made).toMatchObject({ name: "Payroll", kind: "board", parent_id: place("Admin").id, space: "work" });
    expect((await saved()).places).toContainEqual(made);
    await store.history.undo();
    expect(store.places.length).toBe(before);
    expect((await saved()).places?.some((p) => p.id === made.id)).toBe(false);
    await store.history.redo();
    expect(store.places.find((p) => p.id === made.id)).toEqual(made);
  });

  it("rename and move: undone and redone; never into itself", async () => {
    const { store } = s;
    const acme = place("Acme");
    expect(await store.renamePlace(place("Admin"), "clients")).toBe(false);
    expect(await store.renamePlace(acme, "Acme Corp")).toBe(true);
    expect((await saved()).places?.find((p) => p.id === acme.id)?.name).toBe("Acme Corp");
    await store.history.undo();
    expect(place("Acme").id).toBe(acme.id);
    const clients = place("Clients");
    expect(await store.movePlace(clients, acme.id)).toBe(false);
    expect(said()).toBe("A folder can’t go inside itself.");
    expect(await store.movePlace(acme, null)).toBe(true);
    expect(childrenOf(store.places, "work", null).map((p) => p.name)).toEqual(["Workshops", "Clients", "Admin", "Acme"]);
    await store.history.undo();
    expect(place("Acme")).toEqual(acme);
    await store.history.redo();
    expect(place("Acme").parent_id).toBeNull();
    await store.history.undo();
  });

  it("a board deleted: its notes on the main board, the view a level up; Undo brings it all back", async () => {
    const { store } = s;
    await store.setView("work");
    const website = place("Website");
    const marquetry = note("Marquetry order");
    store.openAt(website.id);
    expect(await store.deletePlace(website)).toBe(true);
    expect(said()).toBe("Board “Website” deleted");
    expect(store.places.some((p) => p.id === website.id)).toBe(false);
    expect(note("Marquetry order").board_id).toBeNull();
    expect((await saved()).notes.find((n) => n.id === marquetry.id)?.board_id).toBeNull();
    expect(store.openPlace?.name).toBe("Acme");
    expect(store.boardNotes).toEqual([]);
    await store.history.undo();
    expect(place("Website")).toEqual(website);
    expect(note("Marquetry order").board_id).toBe(website.id);
    expect((await saved()).notes.find((n) => n.id === marquetry.id)?.board_id).toBe(website.id);
    store.openAt(website.id);
    expect(titles(store.boardNotes)).toEqual(["Marquetry order"]);
    store.openAt(null);
  });

  it("a folder deleted: its contents up one level, a folder renamed on a clash; Undo puts them back", async () => {
    const { store } = s;
    const start = [...store.places];
    // A board called Workshops inside Clients too: it keeps its name at the top. A folder called
    // Admin becomes "Admin (2)".
    await store.createPlace("work", "folder", place("Clients").id, "Admin");
    const before = [...store.places];
    const twin = (await store.createPlace("work", "board", place("Clients").id, "Workshops"))!;
    const all = byId(store.places);
    expect(await store.deletePlace(place("Clients"))).toBe(true);
    expect(childrenOf(store.places, "work", null).map((p) => p.name)).toEqual(["Workshops", "Beta Studio", "Workshops", "Acme", "Admin (2)", "Admin"]);
    expect(note("Chenby Co").board_id).toBe(place("Beta Studio").id);
    await store.history.undo();
    expect(byId(store.places)).toEqual(all);
    expect(byId((await saved()).places)).toEqual(all);
    await store.history.undo();
    expect(store.places.some((p) => p.id === twin.id)).toBe(false);
    expect(store.places.map((p) => p.id).sort()).toEqual(before.map((p) => p.id).sort());
  });

  it("a note moved to a board, also of the other space; never the Inbox", async () => {
    const { store } = s;
    const hub = note("Hub");
    const beta = place("Beta Studio");
    expect(await store.setNoteBoard(hub, beta.id)).toBe(true);
    expect(note("Hub").board_id).toBe(beta.id);
    await store.history.undo();
    expect(note("Hub").board_id).toBeNull();
    const trip = (await store.createPlace("personal", "board", null, "Trip"))!;
    expect(await store.setNoteBoard(note("Hub"), trip.id)).toBe(true);
    expect(note("Hub")).toMatchObject({ space: "personal", board_id: trip.id });
    expect((await saved()).notes.find((n) => n.id === hub.id)).toMatchObject({ space: "personal", board_id: trip.id });
    await store.history.undo();
    expect(note("Hub")).toMatchObject({ space: "work", board_id: null });
    expect((await saved()).notes.find((n) => n.id === hub.id)).toMatchObject({ space: "work", board_id: null });
    await store.history.redo();
    expect(note("Hub")).toMatchObject({ space: "personal", board_id: trip.id });
    // Moved back to Work with the space change: on Work's main board.
    await store.setNoteSpace(note("Hub"), "work");
    expect(note("Hub")).toMatchObject({ space: "work", board_id: null });
    const inbox = store.inboxOf("work")!;
    expect(await store.setNoteBoard(inbox, beta.id)).toBe(false);
    expect(note("Inbox").board_id ?? null).toBeNull();
  });

  it("archived notes keep their board, and come back to it, or to the main board once it's gone", async () => {
    const { store } = s;
    await store.setView("work");
    const beta = place("Beta Studio");
    const chenby = note("Chenby Co");
    await store.archive(chenby);
    expect(note("Chenby Co")).toMatchObject({ archived: true, board_id: beta.id });
    await store.unarchive(note("Chenby Co"));
    expect(note("Chenby Co")).toMatchObject({ archived: false, board_id: beta.id });
    await store.archive(note("Chenby Co"));
    await store.deletePlace(beta);
    expect((await saved()).notes.find((n) => n.id === chenby.id)?.board_id).toBeNull();
    await store.unarchive(note("Chenby Co"));
    expect(note("Chenby Co")).toMatchObject({ archived: false, board_id: null });
    expect(store.boardNotes.some((n) => n.id === chenby.id)).toBe(true);
  });

  it("a new note goes on the board it's given", async () => {
    const { store } = s;
    const workshops = place("Workshops");
    const n = await store.newNote("On a board", "work", workshops.id);
    expect(n.board_id).toBe(workshops.id);
    expect((await store.newNote("Main", "work")).board_id ?? null).toBeNull();
    // A board of the other space: its main board.
    expect((await store.newNote("Elsewhere", "personal", workshops.id)).board_id).toBeNull();
  });
});

describe("the audit's cases", () => {
  it("Undo of a move to the other space puts the note back on its board", async () => {
    const { store } = s;
    await store.setView("work");
    const beta = place("Workshops");
    const ribbon = note("Ribbon · Great Pantry");
    expect(ribbon.board_id).toBe(beta.id);
    await store.setNoteSpace(ribbon, "personal");
    expect(note("Ribbon · Great Pantry")).toMatchObject({ space: "personal", board_id: null });
    await store.history.undo();
    expect(note("Ribbon · Great Pantry")).toMatchObject({ space: "work", board_id: beta.id });
    expect((await saved()).notes.find((n) => n.id === ribbon.id)).toMatchObject({ space: "work", board_id: beta.id });
    await store.history.redo();
    expect(note("Ribbon · Great Pantry")).toMatchObject({ space: "personal", board_id: null });
    await store.history.undo();
  });

  it("a move to a board the backend refuses is taken back, and says why", async () => {
    const { store, api } = s;
    const hub = note("Hub");
    const gone = place("Workshops");
    // The board goes in the backend only (another window, say).
    await api.deletePlace(gone.id);
    expect(await store.setNoteBoard(hub, gone.id)).toBe(false);
    expect(note("Hub")).toMatchObject({ space: "work", board_id: null });
    expect(store.places.some((p) => p.id === gone.id)).toBe(false);
    expect(said()).toBe("That board or folder isn’t there any more.");
    await store.reload();
  });

  it("a reminder opens its note's board, and Back gives the board that was open too", async () => {
    const { store } = s;
    const website = place("Website");
    const marquetry = note("Marquetry order");
    const line = (await store.addLine(marquetry.id, "Check the lacquer", "task"))!;
    await store.setView("work");
    store.openAt(place("Clients").id);
    await store.setView("personal");
    (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: marquetry.title });
    expect(store.view).toBe("work");
    expect(store.openPlace?.id).toBe(website.id);
    expect(store.boardNotes.some((n) => n.id === marquetry.id)).toBe(true);
    await store.bannerBack();
    expect(store.view).toBe("personal");
    await store.setView("work");
    expect(store.openPlace?.name).toBe("Clients");
    // In the same space: its board opens, the banner naming it, its Back giving the folder that
    // was open.
    (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: marquetry.title });
    expect(store.openPlace?.id).toBe(website.id);
    expect(store.banner).toMatchObject({ kind: "show", view: "work", at: website.id, prev: place("Clients").id, spaceChanged: false, placeChanged: true });
    await store.bannerBack();
    expect(store.openPlace?.name).toBe("Clients");
    expect(store.banner).toBeNull();
    store.openAt(null);
  });

  it("a reminder never changes the board under words being typed: the banner offers it", async () => {
    const { store } = s;
    const website = place("Website");
    const marquetry = note("Marquetry order");
    const line = (await store.addLine(marquetry.id, "Send the proofs", "task"))!;
    await store.setView("work");
    store.openAt(place("Clients").id);
    const typing = store.typingOnBoard;
    store.typingOnBoard = () => true;
    try {
      (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: marquetry.title });
      expect(store.openPlace?.name).toBe("Clients");
      expect(store.banner).toMatchObject({ kind: "offer", at: website.id });
      // "Show it": now it opens, Back giving the folder as it was.
      store.showBanner();
      expect(store.openPlace?.id).toBe(website.id);
      expect(store.banner?.kind).toBe("show");
      await store.bannerBack();
      expect(store.openPlace?.name).toBe("Clients");
      // From the other space, typing: nothing switches either.
      await store.setView("personal");
      (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: marquetry.title });
      expect(store.view).toBe("personal");
      expect(store.banner).toMatchObject({ kind: "offer", view: "work", spaceChanged: true });
    } finally {
      store.typingOnBoard = typing;
    }
    await store.setView("work");
    store.openAt(null);
  });

  it("a note being carried: a reminder only offers, Undo waits (audit 1.3.0, ui #1)", async () => {
    const { store } = s;
    const marquetry = note("Marquetry order");
    const line = (await store.addLine(marquetry.id, "Carry check", "task"))!;
    await store.setView("work");
    store.openAt(null);
    store.carrying = true;
    try {
      (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: marquetry.title });
      expect(store.openPlace).toBeNull();
      expect(store.banner?.kind).toBe("offer");
      await store.undo();
      expect(store.items.some((i) => i.id === line.id)).toBe(true);
    } finally {
      store.carrying = false;
    }
    store.banner = null;
    await store.undo();
  });

  it("the banner's Back after its folder went, and Show it from where you are then (audit 1.3.0, ui #2)", async () => {
    const { store } = s;
    const website = place("Website");
    const marquetry = note("Marquetry order");
    const line = (await store.addLine(marquetry.id, "Banner check", "task"))!;
    const ring = () => (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: marquetry.title });
    await store.setView("work");
    const shelf = (await store.createPlace("work", "folder", null, "Shelf"))!;
    store.openAt(shelf.id);
    ring();
    expect(store.banner).toMatchObject({ kind: "show", prev: shelf.id });
    await store.deletePlace(shelf);
    // (Shelf was at the top level: Back gives the main board.)
    expect(store.banner?.prev).toBeNull();
    await store.bannerBack();
    expect(store.openPlace).toBeNull();
    // Offered while typing on the main board, shown later from a folder: Back returns there.
    const typing = store.typingOnBoard;
    store.typingOnBoard = () => true;
    ring();
    store.typingOnBoard = typing;
    expect(store.banner).toMatchObject({ kind: "offer", prev: null });
    const clients = store.places.find((p) => p.name === "Clients")!;
    store.openAt(clients.id);
    store.showBanner();
    expect(store.openPlace?.id).toBe(website.id);
    await store.bannerBack();
    expect(store.openPlace?.id).toBe(clients.id);
    store.openAt(null);
  });

  it("a note called Inbox refused before it leaves the board, and said (audit 1.3.0, ui #10)", async () => {
    const { store } = s;
    await store.setView("work");
    store.openAt(null);
    const plain = await store.newNote("Inbox", "work", null);
    const trip = store.places.find((p) => p.space === "personal" && p.kind === "board");
    const to = { space: "personal" as const, board: trip?.id ?? null };
    const leaves = store.noteLeaves;
    let left = false;
    store.noteLeaves = async () => void (left = true);
    expect(await store.moveNoteTo(plain, to)).toBe(false);
    store.noteLeaves = leaves;
    expect(said()).toBe("A note called “Inbox” stays in its space.");
    expect(left).toBe(false);
    await store.undo();
  });

  it("a folder deleted while a board inside it is open: that board stays open", async () => {
    const { store } = s;
    await store.setView("work");
    const website = place("Website");
    store.openAt(website.id);
    await store.deletePlace(place("Acme"));
    expect(store.openPlace?.id).toBe(website.id);
    expect(titles(store.boardNotes)).toEqual(["Marquetry order"]);
    await store.history.undo();
    expect(store.openPlace?.id).toBe(website.id);
    store.openAt(null);
  });

  it("Undo of a new board while it is open: back to its folder", async () => {
    const { store } = s;
    const clients = place("Clients");
    const made = (await store.createPlace("work", "board", clients.id, "Fresh"))!;
    store.openAt(made.id);
    await store.history.undo();
    expect(store.openPlace?.id).toBe(clients.id);
    store.openAt(null);
  });

  it("a note jumped to in All opens its board there", async () => {
    const { store } = s;
    await store.setView("all");
    store.openAt(place("Invoices").id);
    store.focusNote(note("Marquetry order").id);
    expect(store.view).toBe("all");
    expect(store.openPlace?.name).toBe("Website");
    store.focusNote(note("Tarte du mois").id);
    expect(store.openPlace).toBeNull();
    await store.setView("work");
  });
});
