// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1c extra round, over the preview's mock (?boards=sample and ?wall=sample: "Chanel VR"
// in Work › Clients, with its wall): a move's Undo and Redo all or nothing across the note and
// its walls (M1); the changes held while the walls can't be read never written onto a restored
// backup, never lost at a restart, never lost without a word (M2); two moves in a row written in
// their order (L1); "Show" never saving a side (L2) and offered over the Calendar (L3); a menu on
// the Wall clear of the toast (L4); arrivals counted and handled by WallView's own helpers (L5,
// L6).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { KeptStep } from "./history";
import { arrival, arrivals, arrivalSpot } from "./wallView";
import { NOTE_W, SPOT_GAP } from "./wallGeo";
import type { Note, Place, WallSpot } from "./types";

let wall: typeof import("./wall.svelte").wall;
let trip: typeof import("./wallTrip.svelte");
let ui: typeof import("./wallUi.svelte").wallUi;
let s: Awaited<ReturnType<typeof testStore>>;
let chanel: Place;
let workshops: Place;
let board: string;
let W: string;
beforeAll(async () => {
  s = await testStore("?boards=sample&wall=sample");
  ({ wall } = await import("./wall.svelte"));
  trip = await import("./wallTrip.svelte");
  ({ wallUi: ui } = await import("./wallUi.svelte"));
  const named = (name: string) => s.store.places.find((p) => p.kind === "board" && p.name === name)!;
  chanel = named("Chanel VR");
  workshops = named("Workshops");
  board = String(chanel.id);
  W = String(workshops.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  ui.on = null;
  ui.under = false;
  ui.hands = null;
  ui.pick = () => {};
  trip.wallTrip.back = null;
});

const store = () => s.store;
const note = (id: number) => store().notes.find((n) => n.id === id)!;
const undo = () => store().history.undo();
const redo = () => store().history.redo();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const own = (title: string) => store().notes.find((n) => n.title === title && n.board_id === chanel.id)!;
const fileRows = async (b: string, id: number) => ((await s.api.loadAll()).wall_items ?? []).filter((r) => r.board === b && r.note_id === id && r.deleted_at == null).map((r) => r.id);
const listRows = (b: string, id: number) => wall.itemsOf(b).filter((r) => r.note_id === id).map((r) => r.id);
const fileNote = async (id: number) => (await s.api.loadAll()).notes.find((n) => n.id === id)!;
const fileSetting = async (key: string) => (await s.api.loadAll()).settings[key];
const kept = (b: string) => (wall as unknown as { kept: Map<string, Map<number, WallSpot>> }).kept.get(b) ?? new Map<number, WallSpot>();
/** The walls read (or not), as a reload gives them, with no other change. */
async function read(ok: boolean) {
  const all = await s.api.loadAll();
  wall.load(all.wall_items, all.wall_links, ok);
  await sleep(0);
  await sleep(0);
  await sleep(0);
}
/** On both walls, in the list and in the file: the note's rows. */
async function rowsAre(id: number, onChanel: string[], onW: string[]) {
  expect(listRows(board, id)).toEqual(onChanel);
  expect(await fileRows(board, id)).toEqual(onChanel);
  expect(listRows(W, id)).toEqual(onW);
  expect(await fileRows(W, id)).toEqual(onW);
}
/** The note's board, on the page and in the file. */
async function boardIs(id: number, b: number | null) {
  expect(store().noteBoard(note(id))).toBe(b);
  expect((await fileNote(id)).board_id).toBe(b);
}
let made = 0;
async function mainNote(): Promise<Note> {
  const n = await s.api.createNote(`Extra visitor ${++made}`, "work", "soft", "Sky", null);
  await store().reload();
  return note(n.id);
}

describe("M1: a move's Undo and Redo are all or nothing across the note and its walls", () => {
  /** Navmesh moved to Workshops, whose wall then gives it a row (its Undo takes that one off). */
  async function moved(title: string) {
    const n = own(title);
    const r0 = wall.noteRow(board, n.id)!.id;
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(true);
    const w1 = (await wall.open(W)).find((r) => r.note_id === n.id)!.id;
    await rowsAre(n.id, [], [w1]);
    return { id: n.id, r0, w1 };
  }

  it("the walls refused on Undo (P2): the note stays moved, its rows as moved; the step kept, a second Undo brings all back", async () => {
    const { id, r0, w1 } = await moved("Navmesh");
    vi.spyOn(s.api, "wallWrite").mockRejectedValueOnce("The disk is full.");
    await expect(undo()).rejects.toBeInstanceOf(KeptStep);
    await boardIs(id, workshops.id);
    await rowsAre(id, [], [w1]);
    expect(store().history.canUndo).toBe(true);
    expect(await undo()).toBe("Moved to another board");
    await boardIs(id, chanel.id);
    await rowsAre(id, [r0], []);
    // (Redo, the walls refused: as undone; a second Redo moves it all.)
    vi.spyOn(s.api, "wallWrite").mockRejectedValueOnce("The disk is full.");
    await expect(redo()).rejects.toBeInstanceOf(KeptStep);
    await boardIs(id, chanel.id);
    await rowsAre(id, [r0], []);
    expect(await redo()).toBe("Moved to another board");
    await boardIs(id, workshops.id);
    await rowsAre(id, [], [w1]);
    await undo();
    await rowsAre(id, [r0], []);
  });

  it("the note refused on Undo (P1): its walls put back as moved; the step kept, a second Undo brings all back", async () => {
    const { id, r0, w1 } = await moved("Delivery");
    vi.spyOn(s.api, "updateNote").mockRejectedValueOnce("The disk is full.");
    await expect(undo()).rejects.toBeInstanceOf(KeptStep);
    await boardIs(id, workshops.id);
    // (Never its old home row live with the note away: a visitor there for good.)
    await rowsAre(id, [], [w1]);
    expect(await undo()).toBe("Moved to another board");
    await boardIs(id, chanel.id);
    await rowsAre(id, [r0], []);
    vi.spyOn(s.api, "updateNote").mockRejectedValueOnce("The disk is full.");
    await expect(redo()).rejects.toBeInstanceOf(KeptStep);
    await boardIs(id, chanel.id);
    await rowsAre(id, [r0], []);
    expect(await redo()).toBe("Moved to another board");
    await boardIs(id, workshops.id);
    await rowsAre(id, [], [w1]);
    await undo();
  });

  it("the other space (putNote's step, setNoteSpace): the same, for Undo and Redo", async () => {
    const n = own("Material rework");
    const r0 = wall.noteRow(board, n.id)!.id;
    await store().setNoteSpace(note(n.id), "personal");
    expect(note(n.id).space).toBe("personal");
    for (const refuse of ["wallWrite", "updateNote"] as const) {
      vi.spyOn(s.api, refuse).mockRejectedValueOnce("The disk is full.");
      await expect(undo()).rejects.toBeInstanceOf(KeptStep);
      expect(note(n.id).space).toBe("personal");
      expect((await fileNote(n.id)).space).toBe("personal");
      expect(listRows(board, n.id)).toEqual([]);
      expect(await fileRows(board, n.id)).toEqual([]);
      await undo();
      expect((await fileNote(n.id)).space).toBe("work");
      expect(await fileRows(board, n.id)).toEqual([r0]);
      vi.spyOn(s.api, refuse).mockRejectedValueOnce("The disk is full.");
      await expect(redo()).rejects.toBeInstanceOf(KeptStep);
      expect((await fileNote(n.id)).space).toBe("work");
      expect(listRows(board, n.id)).toEqual([r0]);
      expect(await fileRows(board, n.id)).toEqual([r0]);
      await redo();
      expect((await fileNote(n.id)).space).toBe("personal");
      expect(await fileRows(board, n.id)).toEqual([]);
    }
    await undo();
    expect(await fileRows(board, n.id)).toEqual([r0]);
  });

  it("the do path: the note refused, its walls' write that went through is put back (list and file)", async () => {
    const n = own("Navmesh");
    const r0 = wall.noteRow(board, n.id)!.id;
    vi.spyOn(s.api, "setNoteBoard").mockRejectedValueOnce("That board is gone.");
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(false);
    await boardIs(n.id, chanel.id);
    await rowsAre(n.id, [r0], []);
    // (Tried again, it all goes: nothing it noted was left behind.)
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(true);
    await rowsAre(n.id, [], []);
    await undo();
    await rowsAre(n.id, [r0], []);
  });
});

describe("L1: two moves of one note in a row are written in their order", () => {
  it("moved to Workshops, then to the main board, without waiting: it ends on the main board, page and file", async () => {
    const n = own("Review with Chanel");
    const r0 = wall.noteRow(board, n.id)!.id;
    for (const name of ["wallWrite", "updateNote", "setNoteBoard"] as const) {
      const orig = (s.api[name] as (...a: unknown[]) => Promise<unknown>).bind(s.api);
      vi.spyOn(s.api, name).mockImplementation((async (...a: unknown[]) => {
        await sleep(40);
        return orig(...a);
      }) as never);
    }
    const a = store().setNoteBoard(note(n.id), workshops.id);
    const b = store().setNoteBoard(note(n.id), null);
    expect(await Promise.all([a, b])).toEqual([true, true]);
    vi.restoreAllMocks();
    await boardIs(n.id, null);
    await undo();
    await undo();
    await boardIs(n.id, chanel.id);
    expect(await fileRows(board, n.id)).toEqual([r0]);
  });
});

describe("M2: the changes held while the walls can't be read", () => {
  it("are kept in the notes file (wall_held) as they are made, and let go there once written", async () => {
    const n = own("Walkthrough Hangars Y");
    const r0 = wall.noteRow(board, n.id)!.id;
    await read(false);
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(true);
    expect(await fileSetting("wall_held")).toEqual({ [r0]: true });
    expect(await fileRows(board, n.id)).toEqual([r0]);
    await read(true);
    expect(await fileRows(board, n.id)).toEqual([]);
    expect(await fileSetting("wall_held")).toEqual({});
    await undo();
    expect(await fileRows(board, n.id)).toEqual([r0]);
  });

  it("a restart (a fresh store from the same file): the old home row is taken off at the first readable start", async () => {
    const n = own("Walkthrough Hangars Y");
    const r0 = wall.noteRow(board, n.id)!.id;
    await read(false);
    await store().setNoteBoard(note(n.id), workshops.id);
    // (Dobo closed: nothing of this session is left but the file.)
    (wall as unknown as { held: Map<string, unknown> }).held = new Map();
    store().history.clear();
    await store().reload({ tidy: true });
    await sleep(0);
    await sleep(0);
    await sleep(0);
    expect(await fileRows(board, n.id)).toEqual([]);
    expect(listRows(board, n.id)).toEqual([]);
    expect(await fileSetting("wall_held")).toEqual({});
    // (Back home by hand: its own row comes back with it.)
    await store().setNoteBoard(note(n.id), chanel.id);
    await sleep(0);
    expect(await fileRows(board, n.id)).toEqual([r0]);
  });

  it("a backup restored meanwhile: nothing held is written onto it", async () => {
    const n = own("Material rework");
    const r0 = wall.noteRow(board, n.id)!.id;
    await read(false);
    await store().setNoteBoard(note(n.id), workshops.id);
    // (Settings › Backups' restore: the history cleared, the file read again with tidy. The
    // backup was made before the move: its notes as they were, no changes held in it.)
    const all = await s.api.loadAll();
    const restored = { ...all, notes: all.notes.map((x) => (x.id === n.id ? { ...x, board_id: chanel.id } : x)), settings: { ...all.settings, wall_held: undefined } };
    vi.spyOn(s.api, "loadAll").mockResolvedValueOnce(restored);
    const writes = vi.spyOn(s.api, "wallWrite");
    store().history.clear();
    await store().reload({ tidy: true });
    await sleep(0);
    await sleep(0);
    expect(writes).not.toHaveBeenCalled();
    expect(listRows(board, n.id)).toEqual([r0]);
    expect(await fileRows(board, n.id)).toEqual([r0]);
    // (Put the mock's file back as that restore would have it.)
    vi.restoreAllMocks();
    await s.api.setNoteBoard(n.id, chanel.id);
    await s.api.setSetting("wall_held", {});
    await store().reload();
    expect(store().noteBoard(note(n.id))).toBe(chanel.id);
  });

  it("their write refused at the next read: said, the list as the file has it, kept for the next read", async () => {
    const n = own("Delivery");
    const r0 = wall.noteRow(board, n.id)!.id;
    await read(false);
    await store().setNoteBoard(note(n.id), workshops.id);
    const toast = vi.spyOn(store(), "showToast");
    vi.spyOn(s.api, "wallWrite").mockRejectedValueOnce("The disk is full.");
    await read(true);
    expect(String((toast.mock.calls.at(-1)![0] as () => string)())).toBe("Changes to the walls made while they couldn’t be read weren’t saved (The disk is full.). Dobo will try again at the next start.");
    expect(listRows(board, n.id)).toEqual([r0]);
    expect(await fileSetting("wall_held")).toEqual({ [r0]: true });
    await read(true);
    expect(await fileRows(board, n.id)).toEqual([]);
    expect(listRows(board, n.id)).toEqual([]);
    expect(await fileSetting("wall_held")).toEqual({});
    await undo();
    expect(await fileRows(board, n.id)).toEqual([r0]);
  });

  it("their keeping refused (the setting can't be written): the move is refused whole, and nothing is held", async () => {
    const n = own("Review with Chanel");
    const r0 = wall.noteRow(board, n.id)!.id;
    await read(false);
    vi.spyOn(s.api, "setSetting").mockRejectedValueOnce("The disk is full.");
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(false);
    await boardIs(n.id, chanel.id);
    expect(listRows(board, n.id)).toEqual([r0]);
    const writes = vi.spyOn(s.api, "wallWrite");
    await read(true);
    expect(writes).not.toHaveBeenCalled();
    expect(await fileRows(board, n.id)).toEqual([r0]);
  });
});

describe("L2, L3: a put's Show", () => {
  it("L2: from the board's own columns, Show opens its Wall without saving that side", async () => {
    const n = await mainNote();
    store().openAt(chanel.id);
    const picks: unknown[][] = [];
    ui.pick = (...a) => void picks.push(a);
    const toast = vi.spyOn(store(), "showToast");
    const sets = vi.spyOn(store(), "setSetting");
    expect(await trip.putOnWall(board, n.id)).toBe(true);
    toast.mock.calls[0][3]!.run();
    await sleep(0);
    expect(picks).toEqual([["wall", { save: false }]]);
    expect(sets.mock.calls.filter((c) => c[0] === "wall_sides")).toEqual([]);
    await undo();
  });

  it("L3: put from the Calendar over that very Wall: Show is offered, and opens it (never a glow under the Calendar)", async () => {
    const n = await mainNote();
    store().openAt(chanel.id);
    ui.on = board;
    ui.under = true;
    const reveal = vi.fn();
    ui.hands = { put: (id: number) => wall.putOn(board, id), revealNote: reveal, view: () => ({ x: 0, y: 0, zoom: 1 }) } as unknown as typeof ui.hands;
    const toast = vi.spyOn(store(), "showToast");
    expect(await trip.putOnWall(board, n.id)).toBe(true);
    const more = toast.mock.calls[0][3];
    expect(more).toBeTruthy();
    more!.run();
    expect(reveal).not.toHaveBeenCalled();
    expect(store().glow?.id).toBe(n.id);
    // (On screen, nothing over it: no Show, and Show's way glows it where it is.)
    ui.under = false;
    toast.mockClear();
    await undo();
    expect(await trip.putOnWall(board, n.id)).toBe(true);
    expect(toast.mock.calls[0][3]).toBeUndefined();
    trip.showOnWall(board, n.id);
    expect(reveal).toHaveBeenCalledWith(n.id);
    await undo();
  });
});

describe("L4: a menu opened on the Wall keeps clear of the toast", () => {
  it("placed under its button, it ends above the toast's top (and is capped to the room left)", async () => {
    const { atPointer, clearOfToast } = await import("./rightclick.svelte");
    const rect = (top: number, left: number, w: number, h: number) => ({ top, left, width: w, height: h, right: left + w, bottom: top + h }) as DOMRect;
    const toastBox = rect(700, 40, 300, 40);
    const g = globalThis as unknown as Record<string, unknown>;
    const was = { window: g.window, document: g.document, getComputedStyle: g.getComputedStyle };
    g.window = { ...window, innerWidth: 420, innerHeight: 760, matchMedia: () => ({ matches: false, addEventListener() {} }) };
    g.document = { ...document, querySelector: (q: string) => (q === "[data-toast] .toast" ? { getBoundingClientRect: () => toastBox } : null) };
    g.getComputedStyle = () => ({ width: "420px", paddingTop: "0px", paddingBottom: "0px" });
    const host = { getBoundingClientRect: () => rect(0, 0, 420, 760) };
    const room = { getBoundingClientRect: () => rect(0, 0, 420, 760), matches: (q: string) => q.includes("data-wall-menus"), classList: { contains: () => false } };
    const style: Record<string, string> & { setProperty?: unknown } = {};
    style.setProperty = () => {};
    const node = {
      style,
      dataset: {} as Record<string, string>,
      offsetParent: host,
      offsetWidth: 220,
      offsetHeight: 420,
      scrollHeight: 420,
      scrollTop: 0,
      clientHeight: 420,
      children: [],
      closest: (q: string) => (q.includes("data-wall-menus") ? room : null),
      addEventListener() {},
      removeEventListener() {},
      toggleAttribute() {},
      removeAttribute() {},
    };
    // (Its ⋯ 300 px down: under it, 420 px tall, it would run into the toast at 700.)
    try {
      atPointer(node as unknown as HTMLElement, { at: { x: 380, y: 300, end: true } });
    } finally {
      Object.assign(g, was);
    }
    const top = parseFloat(style.top);
    const cap = parseFloat(style.maxHeight);
    expect(top + Math.min(cap, 420)).toBeLessThanOrEqual(700 - 8);
    // (No toast: the room is the stage's.)
    expect(clearOfToast({ top: 0, bottom: 760 }, null)).toBe(760);
    expect(clearOfToast({ top: 0, bottom: 760 }, 700)).toBe(692);
    // (A toast too high to be at the room's foot changes nothing.)
    expect(clearOfToast({ top: 0, bottom: 760 }, 100)).toBe(760);
  });
});

describe("L5, L6: arrivals on the Wall showing (WallView's own helpers)", () => {
  const middle = { x: 1000, y: 500 };
  it("L5: a note the Wall saw before is no arrival, and isn't counted among those arriving", () => {
    const known = new Set([1]);
    const arrive = arrival(known, () => middle, () => [], 200);
    expect(arrive(1, [], [1, 2])).toBeNull();
    // (One arriving: centred on the middle, as alone; not half a column off for note 1.)
    const p = arrive(2, [], [1, 2])!;
    expect(p.x + NOTE_W / 2).toBe(middle.x);
    expect(p).toEqual(arrivalSpot(middle, [], [], 200, 1));
    // (Not showing: nothing arrives.)
    expect(arrival(null, () => middle, () => [], 200)(2, [], [2])).toBeNull();
    // (Two arriving: a row about the middle.)
    const two = arrival(new Set(), () => middle, () => [], 200);
    const a = two(3, [], [3, 4])!;
    const b = two(4, [a], [3, 4])!;
    expect(b.x).toBe(a.x + NOTE_W + SPOT_GAP);
    expect((a.x + b.x + NOTE_W) / 2).toBe(middle.x);
  });

  it("L6: those it hadn't seen are seen; one alone glows (staying when in view), not twice; several glow the first and are fitted when not all in view", () => {
    const known = new Set([1]);
    const spots = new Map<number, WallSpot>([
      [2, { x: 0, y: 0, w: NOTE_W, h: 0, rotation: 0 }],
      [3, { x: 5000, y: 0, w: NOTE_W, h: 0, rotation: 0 }],
    ]);
    const inView = (b: { x: number }) => b.x < 1000;
    const rowed = new Set([4]);
    const one = arrivals(known, [1, 2, 4], (id) => rowed.has(id), (id) => spots.get(id), inView, 140, null);
    expect(one).toEqual({ fresh: [2], glow: { id: 2, stay: true }, fit: null });
    expect([...known]).toEqual([1, 2, 4]);
    // (Seen already: nothing more.)
    expect(arrivals(known, [1, 2, 4], (id) => rowed.has(id), (id) => spots.get(id), inView, 140, null).fresh).toEqual([]);
    // (Glowing already: not again.)
    const k2 = new Set<number>();
    expect(arrivals(k2, [2], () => false, (id) => spots.get(id), inView, 140, 2).glow).toBeNull();
    // (Out of view, alone: its glow pulls the view to it.)
    expect(arrivals(new Set(), [3], () => false, (id) => spots.get(id), inView, 140, null).glow).toEqual({ id: 3, stay: false });
    // (Several: the first glows where it is; one out of view: the view takes them all in.)
    const many = arrivals(new Set(), [2, 3], () => false, (id) => spots.get(id), inView, 140, null);
    expect(many.glow).toEqual({ id: 2, stay: true });
    expect(many.fit).toEqual([
      { x: 0, y: 0, w: NOTE_W, h: 140 },
      { x: 5000, y: 0, w: NOTE_W, h: 140 },
    ]);
    expect(arrivals(new Set(), [2, 2], () => false, (id) => spots.get(id), inView, 140, null).fit).toBeNull();
  });

  it("L5: a note with only a kept spot on its wall, moved away and back by Undo, comes back to that spot", async () => {
    const n = await mainNote();
    const main = "main:work";
    const home = () => wall.homeNotes(main).map((x) => x.id);
    const at = wall.spotsFor(main, home()).get(n.id)!;
    expect(wall.noteRow(main, n.id)).toBeUndefined();
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(true);
    // (Its way back kept; the wall it went to has none for it.)
    expect(kept(main).get(n.id)).toEqual(at);
    expect(kept(W).has(n.id)).toBe(false);
    await undo();
    expect(wall.spotsFor(main, home()).get(n.id)).toEqual(at);
  });
});
