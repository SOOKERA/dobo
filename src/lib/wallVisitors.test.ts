// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1c: visitors and the ways between boards, over the preview's mock (?boards=sample and
// ?wall=sample: "Chenby Co" in Work › Clients, with its wall). A visitor is derived, never stored
// (its row on a wall that isn't its board's); a note put on a wall comes back at its old spot; a
// note moved to another board leaves its old wall inside the move's own Undo step, on every move
// path, with Undo and Redo; an archived or deleted note keeps its rows, hidden; a board deleted
// writes nothing on the walls, its Undo brings everything back and takes off the main board's
// wall what was written there for its notes since; the delete's question counts the wall's
// things; the picker offers only the walls of the note's space; "Back to the wall" goes on any
// other move.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { i18n } from "./i18n.svelte";
import type { Note, Place } from "./types";

let wall: typeof import("./wall.svelte").wall;
let placeEdit: typeof import("./placeEdit");
let trip: typeof import("./wallTrip.svelte");
let s: Awaited<ReturnType<typeof testStore>>;
let chenby: Place;
let workshops: Place;
let website: Place;
let board: string;
beforeAll(async () => {
  s = await testStore("?boards=sample&wall=sample");
  ({ wall } = await import("./wall.svelte"));
  placeEdit = await import("./placeEdit");
  trip = await import("./wallTrip.svelte");
  const named = (name: string) => s.store.places.find((p) => p.kind === "board" && p.name === name)!;
  chenby = named("Chenby Co");
  workshops = named("Workshops");
  website = named("Website");
  board = String(chenby.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  i18n.choice = "en";
});

const store = () => s.store;
const note = (id: number) => store().notes.find((n) => n.id === id)!;
const undo = () => store().history.undo();
const redo = () => store().history.redo();
/** A new Work note on the main board, never on a wall: a visitor to put on walls. */
let made = 0;
async function mainNote(): Promise<Note> {
  const n = await s.api.createNote(`Visitor ${++made}`, "work", "soft", "Sky", null);
  await store().reload();
  return note(n.id);
}
/** French words with French typography's spaces read as plain ones. */
const plainSpaces = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, " ");
/** One of Chenby Co's own notes (with its row there). */
const own = (title: string) => store().notes.find((n) => n.title === title && n.board_id === chenby.id)!;
/** The live rows on a wall as the mock's notes file has them. */
const fileRows = async (b: string) => ((await s.api.loadAll()).wall_items ?? []).filter((r) => r.board === b && r.deleted_at == null);
function spyWrites() {
  return vi.spyOn(s.api, "wallWrite");
}

describe("visitors are derived, never stored", () => {
  it("a note of another board of the space is a visitor; its own are at home; the other space never goes on", async () => {
    const n = await mainNote();
    expect(wall.homeOf(n)).toBe("main:work");
    expect(wall.isVisitor(board, own("Napkins"))).toBe(false);
    expect(wall.mayPut(board, n)).toBe(true);
    const row = await wall.putOn(board, n.id);
    expect(row?.note_id).toBe(n.id);
    expect(wall.isVisitor(board, n)).toBe(true);
    expect(wall.shows(board, n)).toBe(true);
    expect(wall.mayPut(board, n)).toBe(false);
    // (Its own board's notes and the other space's are never put on it.)
    const personal = store().notes.find((x) => x.space === "personal" && !store().inboxIds.has(x.id) && !x.archived)!;
    expect(wall.mayPut(board, personal)).toBe(false);
    expect(await wall.putOn(board, personal.id)).toBeNull();
    expect(wall.mayPut(board, own("Delivery"))).toBe(false);
    expect(await undo()).toBe("Put on the wall");
    expect(wall.noteRow(board, n.id)).toBeUndefined();
  });

  it("put back on a wall, it comes back as the same row at its old spot", async () => {
    const n = await mainNote();
    const first = (await wall.putOn(board, n.id))!;
    await wall.move([first.id], 120, 40);
    expect(await wall.remove([first.id])).toBe(true);
    expect(wall.noteRow(board, n.id)).toBeUndefined();
    // (The note itself is never touched.)
    expect(note(n.id)).toBeTruthy();
    const again = (await wall.putOn(board, n.id, { x: 9999, y: 9999, w: 248, h: 0, rotation: 0 }))!;
    expect(again.id).toBe(first.id);
    expect([again.x, again.y]).toEqual([first.x + 120, first.y + 40]);
    expect(await undo()).toBe("Put on the wall");
    expect(await redo()).toBe("Put on the wall");
    expect(wall.noteRow(board, n.id)?.id).toBe(first.id);
    await wall.remove([first.id]);
  });

  it("a new one goes to the given spot (the view's middle), else the first free spot right of the rest", async () => {
    const n = await mainNote();
    const at = { x: 300, y: 900, w: 248, h: 0, rotation: 0 };
    expect((await wall.putOn(board, n.id, at))!.x).toBe(300);
    await undo();
    const m = await mainNote();
    const right = Math.max(...wall.itemsOf(board).map((r) => r.x + r.w));
    const row = (await wall.putOn(board, m.id))!;
    expect(row.x).toBeGreaterThan(right);
    await undo();
  });

  it("a visitor moved to the other space keeps its row, hidden; moved back, it shows again", async () => {
    const n = await mainNote();
    const row = (await wall.putOn(board, n.id))!;
    await store().setNoteSpace(note(n.id), "personal");
    expect(wall.byId.get(row.id)).toBeTruthy();
    expect(wall.shows(board, note(n.id))).toBe(false);
    await store().setNoteSpace(note(n.id), "work");
    expect(wall.shows(board, note(n.id))).toBe(true);
    expect(wall.noteRow(board, n.id)?.id).toBe(row.id);
    await wall.remove([row.id]);
  });
});

describe("a note moved to another board leaves its old wall, in the move's own step (audit M4)", () => {
  let n: Note;
  let row: string;
  beforeEach(() => {
    n = own("Napkins");
    row = wall.noteRow(board, n.id)!.id;
  });
  /** Its row on Chenby Co's wall is gone (tombstoned) / back as the same row, here and in the file. */
  async function gone() {
    expect(wall.noteRow(board, n.id)).toBeUndefined();
    expect((await fileRows(board)).some((r) => r.id === row)).toBe(false);
  }
  async function back() {
    expect(wall.noteRow(board, n.id)?.id).toBe(row);
    expect((await fileRows(board)).some((r) => r.id === row)).toBe(true);
    expect(store().noteBoard(note(n.id))).toBe(chenby.id);
  }

  it("1. setNoteBoard: one step, Undo brings the row back, Redo takes it off again", async () => {
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(true);
    await gone();
    expect(await undo()).toBe("Moved to another board");
    await back();
    expect(await redo()).toBe("Moved to another board");
    await gone();
    await undo();
    await back();
  });

  it("2. moveNoteTo's other space (its own step)", async () => {
    expect(await store().moveNoteTo(note(n.id), { space: "personal", board: null })).toBe(true);
    await gone();
    expect(note(n.id).space).toBe("personal");
    expect(await undo()).toBe("Moved to Personal");
    await back();
    expect(await redo()).toBe("Moved to Personal");
    await gone();
    await undo();
    await back();
  });

  it("3. setNoteSpace (the menu's Work / Personal)", async () => {
    await store().setNoteSpace(note(n.id), "personal");
    await gone();
    expect(await undo()).toBe("Moved to Personal");
    await back();
    expect(await redo()).toBe("Moved to Personal");
    await gone();
    await undo();
    await back();
  });

  it("4. a drop or the picker (moveNoteTo in the space), and a visitor row on the new board is at home there", async () => {
    // (On Workshops' wall as a visitor first.)
    const there = (await wall.putOn(String(workshops.id), n.id))!;
    expect(wall.isVisitor(String(workshops.id), note(n.id))).toBe(true);
    expect(await store().moveNoteTo(note(n.id), { space: "work", board: workshops.id })).toBe(true);
    await gone();
    expect(wall.noteRow(String(workshops.id), n.id)?.id).toBe(there.id);
    expect(wall.isVisitor(String(workshops.id), note(n.id))).toBe(false);
    expect(await undo()).toBe("Moved to another board");
    await back();
    // (Its visitor row there stays: it was there before the move.)
    expect(wall.noteRow(String(workshops.id), n.id)?.id).toBe(there.id);
    expect(wall.isVisitor(String(workshops.id), note(n.id))).toBe(true);
    await redo();
    await gone();
    await undo();
    await back();
    await wall.remove([there.id]);
  });

  it("its Undo takes off the new board's wall a row written there since (no visitor left behind); Redo brings it back", async () => {
    const to = String(website.id);
    await store().setNoteBoard(note(n.id), website.id);
    // (Website's Wall opened meanwhile: the note gets its row there.)
    const made = (await wall.open(to)).find((r) => r.note_id === n.id)!;
    expect(made).toBeTruthy();
    await undo();
    await back();
    expect(wall.noteRow(to, n.id)).toBeUndefined();
    await redo();
    await gone();
    expect(wall.noteRow(to, n.id)?.id).toBe(made.id);
    await undo();
    await back();
  });

  it("a move refused by the backend puts the wall's row back", async () => {
    vi.spyOn(s.api, "setNoteBoard").mockRejectedValueOnce("That board or folder isn’t there any more.");
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(false);
    await back();
  });
});

describe("archived or deleted, a note's rows stay, hidden, and come back with it", () => {
  it("archive: nothing written; hidden while archived; restored at its spot", async () => {
    const n = own("Delivery");
    const r = wall.noteRow(board, n.id)!;
    const writes = spyWrites();
    await store().archive(note(n.id));
    expect(writes).not.toHaveBeenCalled();
    expect(wall.byId.get(r.id)).toBeTruthy();
    expect(wall.shows(board, note(n.id))).toBe(false);
    await undo();
    expect(wall.shows(board, note(n.id))).toBe(true);
    expect([wall.noteRow(board, n.id)!.x, wall.noteRow(board, n.id)!.y]).toEqual([r.x, r.y]);
  });

  it("delete: nothing written; Undo brings the note back with its row as it was", async () => {
    const n = own("Delivery");
    const r = wall.noteRow(board, n.id)!;
    const writes = spyWrites();
    await store().deleteNote(note(n.id));
    expect(writes).not.toHaveBeenCalled();
    // (In the Trash, its row kept, hidden: never on a wall.)
    expect(store().trash.has(n.id)).toBe(true);
    expect(wall.byId.get(r.id)).toBeTruthy();
    expect(wall.shows(board, note(n.id))).toBe(false);
    expect(await undo()).toBe("Note deleted");
    expect(wall.shows(board, note(n.id))).toBe(true);
    expect(wall.noteRow(board, n.id)).toBe(r);
    await redo();
    await undo();
    expect(wall.noteRow(board, n.id)?.id).toBe(r.id);
  });
});

describe("a board deleted with its wall (owner decision 2)", () => {
  it("asks first, counting its wall's things; a board with only wall things asks too", () => {
    const things = wall.looseOn(board);
    expect(things).toEqual({ pictures: 7, words: 2, zones: 1, threads: 4 });
    expect(plainSpaces(placeEdit.deleteAsk(store().places, chenby, 5, things))).toBe("Delete the board “Chenby Co” and its wall: 7 pictures, 2 words, 1 zone, 4 threads? Its 5 notes go to Work.");
    expect(plainSpaces(placeEdit.deleteAsk(store().places, chenby, 0, { pictures: 1, words: 0, zones: 0, threads: 0 }))).toBe("Delete the board “Chenby Co” and its wall: 1 picture?");
    expect(placeEdit.deleteAsk(store().places, chenby, 0, { pictures: 0, words: 0, zones: 0, threads: 0 })).toBeNull();
    expect(placeEdit.deleteAsk(store().places, chenby, 2, null)).toBe("Delete the board “Chenby Co”? Its 2 notes go to Work.");
    i18n.choice = "fr";
    expect(plainSpaces(placeEdit.deleteAsk(store().places, chenby, 5, { pictures: 7, words: 2, zones: 0, threads: 1 }))).toBe("Supprimer le tableau « Chenby Co » et son mur : 7 images, 2 textes, 1 fil ? Ses 5 notes passent sur le tableau Travail.");
  });

  it("writes nothing on the walls; its notes land on the main board's wall; Undo brings it all back and takes off what was written there for them; Redo again", async () => {
    const main = "main:work";
    const held = store().notes.filter((n) => n.board_id === chenby.id).map((n) => n.id);
    const before = wall.itemsOf(board).map((r) => r.id).sort();
    const linksBefore = wall.linksOf(board).map((l) => l.id).sort();
    // (One of them is already on the main board's wall as a visitor: it stays there throughout.)
    const visitor = (await wall.putOn(main, held[0]))!;
    const writes = spyWrites();
    expect(await store().deletePlace(chenby)).toBe(true);
    expect(writes).not.toHaveBeenCalled();
    expect(held.every((id) => store().noteBoard(note(id)) == null)).toBe(true);
    // (Its rows stay, out of sight, until the next start's prune.)
    expect(wall.itemsOf(board).map((r) => r.id).sort()).toEqual(before);
    expect((await fileRows(board)).length).toBe(before.length);
    writes.mockRestore();
    // The main board's Wall opened: they land there at free spots.
    const landed = (await wall.open(main)).filter((r) => held.includes(r.note_id!));
    expect(landed.map((r) => r.note_id).sort()).toEqual(held.slice(1).sort());
    expect(wall.noteRow(main, held[0])?.id).toBe(visitor.id);
    expect(await undo()).toBe("Board deleted");
    expect(store().places.some((p) => p.id === chenby.id)).toBe(true);
    expect(held.every((id) => store().noteBoard(note(id)) === chenby.id)).toBe(true);
    // (What was written for them on the main board's wall went in the same step; the visitor row stays.)
    for (const r of landed) expect(wall.byId.has(r.id)).toBe(false);
    expect(wall.noteRow(main, held[0])?.id).toBe(visitor.id);
    expect(wall.itemsOf(board).map((r) => r.id).sort()).toEqual(before);
    expect(wall.linksOf(board).map((l) => l.id).sort()).toEqual(linksBefore);
    expect(await redo()).toBe("Board deleted");
    for (const r of landed) expect(wall.byId.get(r.id)?.board).toBe(main);
    await undo();
    for (const r of landed) expect(wall.byId.has(r.id)).toBe(false);
    expect(held.every((id) => store().noteBoard(note(id)) === chenby.id)).toBe(true);
    await wall.remove([visitor.id]);
  });
});

describe("Put on a wall…: the walls of the note's space only", () => {
  it("lists its space's main board and boards, never its own board's, marking the walls it is on", () => {
    const rows = placeEdit.wallChoices(store().places, store().shown, { space: "work", board: chenby.id }, new Set(["main:work"]));
    const picks = rows.filter((r) => r.pick);
    expect(picks.some((r) => r.id === chenby.id)).toBe(false);
    expect(picks.every((r) => r.space === "work")).toBe(true);
    expect(picks.find((r) => r.key === "main:work")?.current).toBe(true);
    expect(picks.find((r) => r.id === workshops.id)?.current).toBe(false);
    // (A folder with no wall left to offer isn't shown: Clients holds Beta Studio still.)
    expect(rows.filter((r) => r.kind === "folder").every((f) => rows.some((r) => r.pick && r.depth > f.depth))).toBe(true);
    // (The other space's walls are never offered.)
    expect(placeEdit.wallChoices(store().places, store().shown, { space: "personal", board: null }, new Set()).every((r) => r.space === "personal" && r.key !== "main:personal")).toBe(true);
  });

  it("put on through the picker's pick: said, with Undo", async () => {
    const n = await mainNote();
    const toast = vi.spyOn(store(), "showToast");
    expect(await trip.putOnWall(String(workshops.id), n.id)).toBe(true);
    expect(wall.isVisitor(String(workshops.id), note(n.id))).toBe(true);
    expect(String((toast.mock.calls[0][0] as () => string)())).toBe(`“${n.title}” is on the wall of Workshops`);
    expect(await undo()).toBe("Put on the wall");
    expect(wall.noteRow(String(workshops.id), n.id)).toBeUndefined();
  });
});

describe("Back to the wall: its life", () => {
  it("goes on a place change, a space switch, the Calendar and the tour; stays while the page stays", () => {
    trip.wallTrip.back = { wall: board, cam: { x: 0, y: 0, zoom: 1 }, note: 1, from: "work", view: "work", place: null };
    const at = { view: "work" as const, place: null, calendar: false, tour: false };
    expect(trip.wallTrip.stillThere(at)).toBe(true);
    expect(trip.wallTrip.stillThere({ ...at, place: workshops.id })).toBe(false);
    expect(trip.wallTrip.stillThere({ ...at, view: "personal" })).toBe(false);
    expect(trip.wallTrip.stillThere({ ...at, calendar: true })).toBe(false);
    expect(trip.wallTrip.stillThere({ ...at, tour: true })).toBe(false);
    trip.wallTrip.back = null;
    expect(trip.wallTrip.stillThere(at)).toBe(false);
  });

  it("Show on its board offers the way back; it opens the wall again on its Wall side, once, at its camera", async () => {
    const n = await mainNote();
    await wall.putOn(board, n.id);
    store().openAt(chenby.id);
    trip.showOnItsBoard(n.id, board);
    expect(store().shownHere(store().view)).toBeNull();
    expect(trip.wallTrip.back?.wall).toBe(board);
    expect(trip.backToWall()).toBe(true);
    expect(trip.wallTrip.back).toBeNull();
    expect(store().shownHere(store().view)).toBe(chenby.id);
    // (Its Wall side, whatever the board opens on, for that one change only.)
    await wall.setSide(board, "columns");
    trip.wallTrip.openOnWall(board);
    expect(trip.wallTrip.opensOn(board)).toBe("wall");
    expect(trip.wallTrip.opensOn(board)).toBe("columns");
    await undo();
  });
});
