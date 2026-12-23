// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1b over the preview's mock (?wall=sample): a note with no row yet keeps the spot
// worked out for it (it never jumps) and the next change on its Wall writes it in the same
// `wall_write`; a board opening on its Wall writes nothing; a note made on the Wall (the note tool,
// N, a line dropped on the paper) gets its row there, with no step of its own and never a place in
// the board's columns; Inbox and sample notes never get a row; a move of many is ONE Undo step;
// and the Wall's keys (a line's keys go on to the board's; the arrows nudge; Del does nothing; N;
// Esc's order).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { NOTE_W, freeSpots } from "./wallGeo";
import { noteAt } from "./wallPick";
import type { BoardHands } from "./store.svelte";
import type { WallSpot } from "./types";

let wall: typeof import("./wall.svelte").wall;
let wallUi: typeof import("./wallUi.svelte").wallUi;
let wallKey: typeof import("./wallKeyRun").wallKey;
let s: Awaited<ReturnType<typeof testStore>>;
let board: string;
beforeAll(async () => {
  s = await testStore("?wall=sample");
  ({ wall } = await import("./wall.svelte"));
  ({ wallUi } = await import("./wallUi.svelte"));
  ({ wallKey } = await import("./wallKeyRun"));
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  s.store.board = null;
  s.store.focus = null;
  wallUi.on = null;
  wallUi.hands = null;
  wallUi.tool = "select";
});

const home = () => wall.homeNotes(board).map((n) => n.id);
const row = (noteId: number) => wall.noteRow(board, noteId);
/** The step Undo would take back now (its label; how many there are). */
const top = () => {
  const past = (s.store.history as unknown as { past: { label: unknown }[] }).past;
  return `${past.length}:${String(past.at(-1)?.label)}`;
};
const spot = (x: number, y: number): WallSpot => ({ x, y, w: NOTE_W, h: 0, rotation: 0 });
/** A new note on the board, as the notes' file has it (no row on its Wall yet). */
async function newNote(title: string) {
  const n = await s.api.createNote(title, "work", "soft", "Sky", Number(board));
  await s.store.reload();
  return n;
}
/** The Wall's hands on `store.board`, as WallView puts them while it shows. */
function wallHands(): BoardHands {
  return {
    wall: true,
    point: () => null,
    around: () => ({ above: null, below: null }),
    place: async (id, at) => void (await wall.place(board, id, { ...noteAt(at), w: NOTE_W, h: 0, rotation: 0 })),
  };
}

describe("a note with no row yet (audit L2)", () => {
  it("keeps the spot worked out for it, whatever changes round it, until a change writes it", async () => {
    const n = await newNote("Kept spot");
    const calls = vi.spyOn(s.api, "wallWrite");
    // (A board opening on its Wall: drawn, nothing written.)
    const first = wall.spotsFor(board, home()).get(n.id)!;
    const right = Math.max(...wall.itemsOf(board).map((r) => r.x + r.w));
    expect(first).toMatchObject({ x: right + 18, w: NOTE_W });
    expect(calls).not.toHaveBeenCalled();
    // (Drawn again, another note coming meanwhile: the first stays where it was.)
    const m = await newNote("Kept spot 2");
    const again = wall.spotsFor(board, home());
    expect(again.get(n.id)).toEqual(first);
    expect(again.get(m.id)!.x).toBeGreaterThan(first.x);
    // (The rows read again, one moved far right: still where it was, never jumping.)
    const all = await s.api.loadAll();
    wall.load(
      all.wall_items!.map((r) => (r.kind === "zone" ? { ...r, x: r.x + 3000 } : r)),
      all.wall_links,
    );
    expect(wall.spotsFor(board, home()).get(n.id)).toEqual(first);
    await s.store.reload();
    expect(wall.pendingCreates(board).map((p) => p.note_id)).toEqual([n.id, m.id]);
    // (The next change made there writes them, in the same write, no part of its step.)
    const other = wall.itemsOf(board).find((r) => r.kind === "words")!;
    expect(await wall.move([other.id], 5, 0)).toBe(true);
    expect(calls).toHaveBeenCalledTimes(1);
    const [items] = calls.mock.calls[0];
    expect(items.slice(0, 2).map((p) => [p.note_id, p.spot?.x])).toEqual([
      [n.id, first.x],
      [m.id, again.get(m.id)!.x],
    ]);
    expect(row(n.id)).toMatchObject({ x: first.x, y: first.y });
    expect(wall.pendingCreates(board)).toEqual([]);
    // (Its Undo moves the words back; the rows stay where they were drawn.)
    expect(await s.store.history.undo()).toBe("Moved on the wall");
    expect(row(n.id)).toMatchObject({ x: first.x, y: first.y });
  });

  it("one that arrives while the Wall shows lands where it is told (the view's middle), and stays", async () => {
    const n = await newNote("Arrived");
    const mid = spot(-400, 900);
    expect(wall.spotsFor(board, home(), null, (id) => (id === n.id ? mid : null)).get(n.id)).toEqual(mid);
    expect(wall.spotsFor(board, home()).get(n.id)).toEqual(mid);
    // (Written by `settle`, no Undo step.)
    const before = top();
    await wall.settle(board);
    expect(row(n.id)).toMatchObject({ x: -400, y: 900 });
    expect(top()).toBe(before);
  });

  it("`open` writes the spots drawn, never others", async () => {
    const n = await newNote("Opened");
    const drawn = wall.spotsFor(board, home()).get(n.id)!;
    const rows = await wall.open(board);
    expect(rows.map((r) => [r.note_id, r.x, r.y])).toEqual([[n.id, drawn.x, drawn.y]]);
  });
});

describe("a note made on the Wall", () => {
  // (Its board open, as when its Wall shows: a note made there lands on it.)
  beforeAll(async () => {
    await s.store.goToPlace(Number(board));
  });

  it("the note tool and N: its row where it was clicked (its title under the pointer), no step of its own, the board's columns untouched", async () => {
    s.store.board = wallHands();
    const steps = JSON.stringify(s.store.settings.board_steps ?? null);
    const at = { x: 1234, y: 567 };
    const n = await s.store.fromTemplate(null, "", { at, fresh: true });
    await vi.waitFor(() => expect(row(n.id)).toBeTruthy());
    expect(row(n.id)).toMatchObject({ x: at.x - 28, y: at.y - 18, w: NOTE_W });
    expect(JSON.stringify(s.store.settings.board_steps ?? null)).toBe(steps);
    // (One step, the note's own: Undo takes the note away; its row stays, hidden, and comes back
    // with it.)
    expect(await s.store.history.undo()).toBe("Note added");
    expect(s.store.notes.some((x) => x.id === n.id)).toBe(false);
    expect(await s.store.history.redo()).toBe("Note added");
    expect(row(n.id)).toMatchObject({ x: at.x - 28, y: at.y - 18 });
  });

  it("a line dropped on the paper: a new note there, the board's columns untouched", async () => {
    s.store.board = wallHands();
    const steps = JSON.stringify(s.store.settings.board_steps ?? null);
    const it = s.store.items.find((i) => i.text === "Prepare the desk")!;
    const at = { x: 2000, y: 40 };
    const n = (await s.store.noteFromLine(it, "work", at))!;
    await vi.waitFor(() => expect(row(n.id)).toBeTruthy());
    expect(row(n.id)).toMatchObject({ x: at.x - 28, y: at.y - 18 });
    expect(s.store.items.find((i) => i.id === it.id)!.note_id).toBe(n.id);
    expect(JSON.stringify(s.store.settings.board_steps ?? null)).toBe(steps);
    expect(await s.store.history.undo()).toBe("Note made from a line");
  });

  it("never for an Inbox, nor the tour's sample notes", async () => {
    const inbox = await s.store.inboxId("work");
    expect(await wall.place(board, inbox, spot(0, 0))).toBeNull();
    expect(await wall.place(board, -7, spot(0, 0))).toBeNull();
    expect(home()).not.toContain(inbox);
    expect(wall.spotsFor(board, home()).has(inbox)).toBe(false);
    expect(wall.pendingCreates(board).some((p) => p.note_id === inbox || (p.note_id ?? 0) < 0)).toBe(false);
  });
});

describe("a move of many is ONE Undo step", () => {
  it("three notes moved together and to the front; one Undo puts all three back", async () => {
    await wall.settle(board);
    const before = top();
    const notes = wall.itemsOf(board).filter((r) => r.kind === "note").slice(0, 3);
    const was = notes.map((r) => [r.x, r.y, r.z]);
    expect(await wall.move(
      notes.map((r) => r.id),
      40,
      30,
      true,
    )).toBe(true);
    expect(notes.map((r) => wall.byId.get(r.id)!.x)).toEqual(was.map((w) => w[0] + 40));
    expect(await s.store.history.undo()).toBe("Moved on the wall");
    expect(notes.map((r) => [wall.byId.get(r.id)!.x, wall.byId.get(r.id)!.y, wall.byId.get(r.id)!.z])).toEqual(was);
    // (Nothing more was in that step: the one under it is another.)
    expect(top()).toBe(before);
  });
});

describe("the Wall's keys (the stub: audit M6)", () => {
  const key = (k: Partial<KeyboardEvent>) => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...k }) as KeyboardEvent;
  function hands(selected = 0) {
    const h = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: vi.fn(() => selected > 0), selected: () => selected, deselect: vi.fn(() => selected > 0), newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), threadOff: () => false, rightPress: () => {}, remove: vi.fn(() => selected > 0), edit: vi.fn(() => false), paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: async () => {} };
    wallUi.hands = h;
    wallUi.on = board;
    return h;
  }

  it("a line focused in a wall card: its keys go on to the board's, as on the board", () => {
    const h = hands(2);
    const it = s.store.items.find((i) => i.note_id != null && !s.store.inboxIds.has(i.note_id))!;
    s.store.focus = { note: it.note_id, item: it.id };
    for (const k of [" ", "Enter", "F2", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) expect(wallKey(key({ key: k })), k).toBe(false);
    expect(wallKey(key({ key: "ArrowDown", ctrlKey: true }))).toBe(false);
    expect(h.nudge).not.toHaveBeenCalled();
  });

  it("the arrows nudge a selection (1, Shift 10); with none, they move the view (W5)", () => {
    const h = hands(1);
    expect(wallKey(key({ key: "ArrowLeft" }))).toBe(true);
    expect(wallKey(key({ key: "ArrowDown", shiftKey: true }))).toBe(true);
    expect(h.nudge.mock.calls).toEqual([
      [-1, 0],
      [0, 10],
    ]);
    const none = Object.assign(hands(0), { scroll: vi.fn() });
    expect(wallKey(key({ key: "ArrowLeft" }))).toBe(true);
    expect(none.scroll).toHaveBeenCalledWith(-1, 0, false);
  });

  it("Del on a selected note does nothing (and nothing else gets it)", () => {
    hands(1);
    expect(wallKey(key({ key: "Delete" }))).toBe(true);
    hands(0);
    expect(wallKey(key({ key: "Delete" }))).toBe(false);
  });

  it("N makes a note in the middle; Esc: the line's focus, the tool, the selection, then Back", () => {
    const h = hands(1);
    expect(wallKey(key({ key: "n", code: "KeyN" }))).toBe(true);
    expect(h.newNote).toHaveBeenCalledTimes(1);
    // (Held down: one note.)
    expect(wallKey(key({ key: "n", code: "KeyN", repeat: true }))).toBe(true);
    expect(h.newNote).toHaveBeenCalledTimes(1);
    const pick = vi.fn();
    wallUi.pick = pick;
    s.store.focus = { note: 1, item: null };
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(s.store.focus).toBeNull();
    wallUi.tool = "note";
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(wallUi.tool).toBe("select");
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(h.deselect).toHaveBeenCalled();
    expect(pick).not.toHaveBeenCalled();
    hands(0);
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(pick).toHaveBeenCalledWith("columns");
  });
});
