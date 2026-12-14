// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1c fix round, over the preview's mock (?boards=sample and ?wall=sample: "Chanel VR" in
// Work › Clients, with its wall): notes arriving at once each get their own free spot (H1); a
// move, its Undo and its Redo never draw the note at a stray spot on its old wall (M1); a
// visitor's own items first in its menu (M2); the French toast (M3); the visitor path folded as
// the Calendar's (M4); the toast above the Wall's dock (M5); the rules the audit found untested
// (M6); and the small ones (L1–L9, L11), each as a behaviour.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { i18n } from "./i18n.svelte";
import { arrivalSpot, noteSpots, revealShift } from "./wallView";
import { meets } from "./wallGeo";
import type { Note, Place, WallItem, WallSpot } from "./types";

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
  i18n.choice = "en";
  ui.on = null;
  ui.hands = null;
  trip.wallTrip.back = null;
});

const store = () => s.store;
const note = (id: number) => store().notes.find((n) => n.id === id)!;
const undo = () => store().history.undo();
const redo = () => store().history.redo();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const own = (title: string) => store().notes.find((n) => n.title === title && n.board_id === chanel.id)!;
const plainSpaces = (x: string | null) => x?.replace(/[  ]/g, " ");
/** The live rows of a note on a wall as the mock's notes file has them. */
const fileRows = async (b: string, id: number) => ((await s.api.loadAll()).wall_items ?? []).filter((r) => r.board === b && r.note_id === id && r.deleted_at == null).map((r) => r.id);
const listRows = (b: string, id: number) => wall.itemsOf(b).filter((r) => r.note_id === id).map((r) => r.id);
/** The spots kept for notes with no row yet, on a wall (private: read for the tests). */
const kept = (b: string) => (wall as unknown as { kept: Map<string, Map<number, WallSpot>> }).kept.get(b) ?? new Map<number, WallSpot>();
let made = 0;
async function mainNote(): Promise<Note> {
  const n = await s.api.createNote(`Fix visitor ${++made}`, "work", "soft", "Sky", null);
  await store().reload();
  return note(n.id);
}

describe("H1: notes arriving at once each get their own free spot", () => {
  it("noteSpots gives five notes arriving in one pass five spots that never meet, round what is drawn", () => {
    const middle = { x: 600, y: 300 };
    const drawn = [{ x: 480, y: 200, w: 248, h: 200 }];
    const spots = noteSpots([], [1, 2, 3, 4, 5], null, new Map(), (_id, taken, waiting) => arrivalSpot(middle, drawn, taken, 200, waiting.length), true);
    const boxes = [...spots.values()].map((p) => ({ x: p.x, y: p.y, w: p.w, h: 200 }));
    expect(boxes).toHaveLength(5);
    for (let i = 0; i < boxes.length; i++) {
      expect(meets(boxes[i], drawn[0])).toBe(false);
      for (let j = i + 1; j < boxes.length; j++) expect(meets(boxes[i], boxes[j])).toBe(false);
    }
  });

  it("with room about the middle, they come in a row centred there, as their board's columns had them", () => {
    const middle = { x: 600, y: 300 };
    const spots = noteSpots([], [1, 2, 3, 4, 5], null, new Map(), (_id, taken, waiting) => arrivalSpot(middle, [{ x: 4000, y: 0, w: 248, h: 200 }], taken, 200, waiting.length), true);
    const boxes = [...spots.values()];
    const row = { x: boxes[0].x, w: boxes[4].x + boxes[4].w - boxes[0].x };
    expect(Math.abs(row.x + row.w / 2 - middle.x)).toBeLessThan(2);
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].y).toBe(boxes[0].y);
      expect(boxes[i].x).toBe(boxes[i - 1].x + boxes[i - 1].w + 18);
    }
    // (A note made alone still lands in the middle.)
    const one = arrivalSpot(middle, [], [], 140, 1);
    expect([one.x + one.w / 2, one.y + 70]).toEqual([600, 300]);
  });

  it("a board deleted while the main board's Wall shows: its notes land there at spots that never meet, written so", async () => {
    const main = "main:work";
    const held = store().notes.filter((n) => n.board_id === chanel.id).map((n) => n.id);
    expect(held.length).toBeGreaterThan(2);
    expect(await store().deletePlace(chanel)).toBe(true);
    // (The main board's Wall, its hands live: a note that comes arrives in the view's middle.)
    const drawn = wall.itemsOf(main).map((r) => ({ x: r.x, y: r.y, w: r.w, h: 200 }));
    const home = wall.homeNotes(main).map((n) => n.id);
    wall.spotsFor(main, home, null, (id, taken) => (held.includes(id) ? arrivalSpot({ x: 700, y: 400 }, drawn, taken, 200, held.length) : null));
    await wall.settle(main);
    const rows = held.map((id) => wall.noteRow(main, id)!);
    expect(rows.every(Boolean)).toBe(true);
    const boxes = rows.map((r) => ({ x: r.x, y: r.y, w: r.w, h: 200 }));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(meets(boxes[i], boxes[j])).toBe(false);
    expect(await undo()).toBe("Board deleted");
    for (const r of rows) expect(wall.byId.has(r.id)).toBe(false);
    expect(held.every((id) => store().noteBoard(note(id)) === chanel.id)).toBe(true);
  });
});

describe("M1: a move, its Undo and its Redo never draw the note at a stray spot on its old wall", () => {
  /** Every backend write slow (a real Tauri write is in that range), and a reader of the old
   * wall's spots, as WallView's, sampled all along: the note there has its row's spot, or isn't
   * there at all. */
  async function watched(from: string, id: number, act: () => Promise<unknown>): Promise<string[]> {
    const bad: string[] = [];
    for (const name of ["wallWrite", "updateNote", "setNoteBoard"] as const) {
      const orig = (s.api[name] as (...a: unknown[]) => Promise<unknown>).bind(s.api);
      vi.spyOn(s.api, name).mockImplementation((async (...a: unknown[]) => {
        await sleep(40);
        return orig(...a);
      }) as never);
    }
    const look = () => {
      const home = wall.homeNotes(from).map((n) => n.id);
      const spots = wall.spotsFor(from, home);
      const p = spots.get(id);
      if (!p) return;
      const r = wall.noteRow(from, id);
      if (!r || r.x !== p.x || r.y !== p.y) bad.push(`${p.x},${p.y} (row ${r ? `${r.x},${r.y}` : "none"})`);
    };
    const timer = setInterval(look, 2);
    try {
      await act();
      look();
    } finally {
      clearInterval(timer);
      vi.restoreAllMocks();
    }
    return bad;
  }

  it("setNoteBoard: do, Undo, Redo, Undo; nothing kept for it on either wall", async () => {
    const n = own("Navmesh");
    expect(await watched(board, n.id, () => store().setNoteBoard(note(n.id), workshops.id))).toEqual([]);
    expect(kept(board).has(n.id)).toBe(false);
    expect(await watched(board, n.id, () => undo())).toEqual([]);
    expect(await watched(board, n.id, () => redo())).toEqual([]);
    expect(await watched(board, n.id, () => undo())).toEqual([]);
    expect(kept(board).has(n.id)).toBe(false);
    expect(wall.noteRow(board, n.id)).toBeTruthy();
  });

  it("moveNoteTo the other space and setNoteSpace: do, Undo, Redo, Undo", async () => {
    const n = own("Navmesh");
    expect(await watched(board, n.id, () => store().moveNoteTo(note(n.id), { space: "personal", board: null }))).toEqual([]);
    expect(await watched(board, n.id, () => undo())).toEqual([]);
    expect(await watched(board, n.id, () => redo())).toEqual([]);
    expect(await watched(board, n.id, () => undo())).toEqual([]);
    expect(await watched(board, n.id, () => store().setNoteSpace(note(n.id), "personal"))).toEqual([]);
    expect(await watched(board, n.id, () => undo())).toEqual([]);
    expect(await watched(board, n.id, () => redo())).toEqual([]);
    expect(await watched(board, n.id, () => undo())).toEqual([]);
    expect(kept(board).has(n.id)).toBe(false);
    expect(store().noteBoard(note(n.id))).toBe(chanel.id);
  });

  it("the list changes in the same tick as the note: never at home without its row, never a visitor where it is at home", async () => {
    const n = own("Navmesh");
    const row = wall.noteRow(board, n.id)!.id;
    const p = store().setNoteBoard(note(n.id), workshops.id);
    // (Before anything is answered: the note has left, and its row with it.)
    expect(store().noteBoard(note(n.id))).toBe(workshops.id);
    expect(wall.noteRow(board, n.id)).toBeUndefined();
    await p;
    const u = undo();
    await u;
    expect(wall.noteRow(board, n.id)?.id).toBe(row);
  });
});

describe("M6: a rapid sequence of moves, both tables (the audit's p2, sequence A)", () => {
  it("move, open the new wall, move back, open the old one, Undo ×2, Redo ×2, Undo ×2: the list and the file agree at every step", async () => {
    const n = own("Navmesh");
    const r0 = wall.noteRow(board, n.id)!;
    const at = async (c: string[], w: string[]) => {
      expect(listRows(board, n.id)).toEqual(c);
      expect(await fileRows(board, n.id)).toEqual(c);
      expect(listRows(W, n.id)).toEqual(w);
      expect(await fileRows(W, n.id)).toEqual(w);
    };
    await store().setNoteBoard(note(n.id), workshops.id);
    await at([], []);
    const w1 = (await wall.open(W)).find((r) => r.note_id === n.id)!.id;
    await at([], [w1]);
    // (Moved back by hand: its own row there at once, at its own spot (audit L3); its row on the
    // wall it leaves goes.)
    await store().setNoteBoard(note(n.id), chanel.id);
    await at([r0.id], []);
    expect([wall.noteRow(board, n.id)!.x, wall.noteRow(board, n.id)!.y]).toEqual([r0.x, r0.y]);
    expect(await wall.open(board)).toEqual([]);
    await at([r0.id], []);
    expect(await undo()).toBe("Moved to another board");
    await at([], [w1]);
    expect(await undo()).toBe("Moved to another board");
    await at([r0.id], []);
    expect(await redo()).toBe("Moved to another board");
    await at([], [w1]);
    expect(await redo()).toBe("Moved to another board");
    await at([r0.id], []);
    await undo();
    await undo();
    await at([r0.id], []);
    expect(store().noteBoard(note(n.id))).toBe(chanel.id);
  });
});

describe("M6: the rest the audit found untested", () => {
  it("Inbox and tour sample notes are never put on a wall, nor offered it", async () => {
    const inbox = store().inboxOf("work")!;
    expect(wall.mayPut(board, inbox)).toBe(false);
    expect(trip.wallsFor(inbox)).toBe(false);
    const sample = { ...own("Navmesh"), id: -42, board_id: null } as Note;
    vi.spyOn(store(), "notes", "get").mockReturnValue([...store().notes, sample]);
    expect(wall.mayPut(board, sample)).toBe(false);
    expect(trip.wallsFor(sample)).toBe(false);
    expect(await trip.putOnWall(board, sample.id)).toBe(false);
    vi.restoreAllMocks();
    expect(trip.wallsFor(await mainNote())).toBe(true);
  });

  it("Back to the wall puts the camera back as it was left", async () => {
    const n = await mainNote();
    await wall.putOn(board, n.id);
    store().openAt(chanel.id);
    ui.on = board;
    ui.cam = { x: -320, y: 140, zoom: 0.8 };
    trip.showOnItsBoard(n.id, board);
    ui.on = null;
    // (Moved since, elsewhere: the camera saved for it changed.)
    await wall.saveCamera(board, { x: 0, y: 0, zoom: 1 });
    expect(trip.backToWall()).toBe(true);
    await sleep(0);
    expect(wall.camera(board)).toEqual({ x: -320, y: 140, zoom: 0.8 });
    await undo();
  });

  it("restored from the Archive (unarchive), a note is back at its own row and spot", async () => {
    const n = own("Delivery");
    const r = wall.noteRow(board, n.id)!;
    await store().archive(note(n.id));
    expect(wall.shows(board, note(n.id))).toBe(false);
    await store().unarchive(note(n.id));
    expect(wall.shows(board, note(n.id))).toBe(true);
    const back = wall.noteRow(board, n.id)!;
    expect([back.id, back.x, back.y]).toEqual([r.id, r.x, r.y]);
  });

  it("Search over a Wall: Alt+Enter (or its button) puts the note on that wall, one step, no Show", async () => {
    const n = await mainNote();
    ui.on = board;
    const toast = vi.spyOn(store(), "showToast");
    expect(await trip.putOnWall(board, n.id)).toBe(true);
    expect(wall.isVisitor(board, note(n.id))).toBe(true);
    expect(toast.mock.calls[0][3]).toBeUndefined();
    expect(await undo()).toBe("Put on the wall");
    expect(wall.noteRow(board, n.id)).toBeUndefined();
    // (Its keys: Alt+Enter puts, Enter jumps; the button the same put.)
    const search = src("/src/components/Search.svelte");
    expect(search).toMatch(/if \(e\.altKey\) put\(flat\[sel\]\);\s*else jump\(flat\[sel\]\);/);
    expect(search).toMatch(/void putOnWall\(wallHere, h\.noteId\);/);
    expect(search).toMatch(/onclick=\{\(\) => put\(h\)\}/);
  });

  it("Back to the wall's chip goes with the page moving on (WallReturn's effect) and with its wall's board", () => {
    const ret = src("/src/components/wall/WallReturn.svelte");
    expect(ret).toMatch(/if \(!wallTrip\.stillThere\(\{ view: store\.view, place: store\.shownHere\(store\.view\), calendar: store\.calendar\.open, tour: tour\.open \}\)\) wallTrip\.back = null;/);
    trip.wallTrip.back = { wall: "4242", cam: { x: 0, y: 0, zoom: 1 }, note: 1, from: "work", view: "work", place: null };
    expect(trip.wallTrip.stillThere({ view: "work", place: null, calendar: false, tour: false })).toBe(false);
  });

  it("Delete asks first, wherever it is pressed (the place menu twice, the tree's Delete key)", () => {
    const menu = src("/src/components/places/PlaceMenu.svelte");
    expect(menu.match(/askBeforeDelete\(/g)?.length).toBe(2);
    expect(src("/src/components/places/TreePanel.svelte")).toMatch(/if \(!askBeforeDelete\(p\)\) return void store\.deletePlace\(p\);/);
  });
});

const sources = import.meta.glob<string>(["/src/components/**/*.svelte"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => sources[path];

describe("M2–M5: the visitor's menu, the French, its path, the toast over the dock", () => {
  it("M2: a visitor's own ways come first in its menu, above Colour, then a divider", () => {
    const menu = src("/src/components/NoteMenu.svelte");
    const markup = menu.slice(menu.indexOf("</script>"));
    const show = markup.indexOf('t("Show on its board")');
    const off = markup.indexOf('t("Take off this wall")');
    const colour = markup.indexOf('t("Colour")');
    expect(show).toBeGreaterThan(0);
    expect(show).toBeLessThan(off);
    expect(off).toBeLessThan(colour);
    expect(markup.slice(off, colour)).toMatch(/<div class="divider"><\/div>/);
    // (L8: its icon, so the right-hand column lines up.)
    expect(markup.slice(off, off + 120)).toMatch(/<Icon name="wall-off"/);
  });

  it("M3: the French toast never reads « de Atelier »; neither does a visitor's path", async () => {
    const n = await mainNote();
    const toast = vi.spyOn(store(), "showToast");
    i18n.choice = "fr";
    await trip.putOnWall(W, n.id);
    expect(plainSpaces(String((toast.mock.calls[0][0] as () => string)()))).toBe(`« ${n.title} » est sur le mur du tableau Workshops`);
    const { t } = await import("./i18n.svelte");
    expect(plainSpaces(t("From {board}", { board: "Travail › Atelier" }))).toBe("Tableau d’origine : Travail › Atelier");
    i18n.choice = "en";
    await undo();
  });

  it("M4: the visitor's path folds as the Calendar's (PathText: the folders give way, the board kept)", () => {
    const card = src("/src/components/NoteCard.svelte");
    expect(card).toMatch(/<PathText parts=\{from\} \/>/);
  });

  it("M5: the Wall's dock keeps the toast above it, only while its Wall shows", () => {
    expect(src("/src/components/wall/WallDock.svelte")).toMatch(/use:toastAbove=\{!going && wallUi\.shows\}/);
  });

  it("O1: a put out of sight says it with Undo and Show; Show opens that board on its Wall side, the way back offered from a Wall", async () => {
    const n = await mainNote();
    const toast = vi.spyOn(store(), "showToast");
    store().openAt(null);
    ui.on = "main:work";
    expect(await trip.putOnWall(board, n.id)).toBe(true);
    const more = toast.mock.calls[0][3]!;
    expect(String((more.label as () => string)())).toBe("Show");
    more.run();
    expect(store().shownHere(store().view)).toBe(chanel.id);
    expect(store().glow?.id).toBe(n.id);
    // (Its Wall side, once, whatever the board opens on.)
    expect(trip.wallTrip.opensOn(board)).toBe("wall");
    expect(trip.wallTrip.back?.wall).toBe("main:work");
    trip.wallTrip.back = null;
    await undo();
  });
});

describe("L: the small ones", () => {
  it("L1: a refused wall write leaves the note where it was, its row there, and says why", async () => {
    const n = own("Navmesh");
    const row = wall.noteRow(board, n.id)!.id;
    vi.spyOn(s.api, "wallWrite").mockRejectedValueOnce("The disk is full.");
    const toast = vi.spyOn(store(), "showToast");
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(false);
    expect(store().noteBoard(note(n.id))).toBe(chanel.id);
    expect(wall.noteRow(board, n.id)?.id).toBe(row);
    expect(String((toast.mock.calls.at(-1)![0] as () => string)())).toBe("The disk is full.");
    // (The other space's way too.)
    vi.spyOn(s.api, "wallWrite").mockRejectedValueOnce("The disk is full.");
    expect(await store().moveNoteTo(note(n.id), { space: "personal", board: null })).toBe(false);
    expect(note(n.id).space).toBe("work");
    expect(wall.noteRow(board, n.id)?.id).toBe(row);
    vi.spyOn(s.api, "wallWrite").mockRejectedValueOnce("The disk is full.");
    await store().setNoteSpace(note(n.id), "personal");
    expect(note(n.id).space).toBe("work");
    expect(wall.noteRow(board, n.id)?.id).toBe(row);
    expect((await fileRows(board, n.id))).toEqual([row]);
  });

  it("L2: a move while the walls can't be read is written at the next read; its Undo meanwhile cancels it", async () => {
    const n = own("Navmesh");
    const row = wall.noteRow(board, n.id)!.id;
    const read = async (ok: boolean) => {
      const all = await s.api.loadAll();
      wall.load(all.wall_items, all.wall_links, ok);
      await sleep(0);
      await sleep(0);
    };
    await read(false);
    const writes = vi.spyOn(s.api, "wallWrite");
    expect(await store().setNoteBoard(note(n.id), workshops.id)).toBe(true);
    expect(writes).not.toHaveBeenCalled();
    expect(wall.noteRow(board, n.id)).toBeUndefined();
    await read(true);
    expect(await fileRows(board, n.id)).toEqual([]);
    expect(wall.noteRow(board, n.id)).toBeUndefined();
    await undo();
    expect(await fileRows(board, n.id)).toEqual([row]);
    // (Moved and taken back while unreadable: nothing to write at the next read.)
    await read(false);
    await store().setNoteBoard(note(n.id), workshops.id);
    await undo();
    writes.mockClear();
    await read(true);
    expect(writes).not.toHaveBeenCalled();
    expect(wall.noteRow(board, n.id)?.id).toBe(row);
  });

  it("L4: the delete question counts only the threads it draws, each number held to its noun", async () => {
    // (A note with threads: archived, its threads are hidden, so not counted.)
    const ends = new Set(wall.linksOf(board).flatMap((l) => [l.from_item, l.to_item]));
    const r = wall.itemsOf(board).find((x) => x.kind === "note" && ends.has(x.id))!;
    const n = note(r.note_id!);
    const before = wall.looseOn(board).threads;
    const touching = wall.linksOf(board).filter((l) => l.from_item === r.id || l.to_item === r.id).length;
    expect(touching).toBeGreaterThan(0);
    await store().archive(note(n.id));
    expect(wall.looseOn(board).threads).toBe(before - touching);
    await undo();
    expect(wall.looseOn(board).threads).toBe(before);
    const { wallThingsText } = await import("./placeEdit");
    i18n.choice = "fr";
    expect(wallThingsText({ pictures: 0, words: 0, zones: 1, threads: 4 })).toBe("1 zone, 4 fils");
  });

  it("L6: a card taller than the view comes in by its head, 24 px under the top; a short one by its middle", () => {
    const stage = { w: 380, h: 600 };
    const tall = revealShift({ x: 100, y: 900, w: 248, h: 900 }, stage, 70);
    expect(900 + tall.y).toBe(24);
    const short = revealShift({ x: 100, y: 900, w: 248, h: 200 }, stage, 70);
    expect(900 + short.y + 100).toBe((600 - 70) / 2);
  });

  it("L7: a deleted board's wall is never offered as the way back", async () => {
    const n = await mainNote();
    await wall.putOn(W, n.id);
    trip.showOnItsBoard(n.id, W);
    expect(trip.wallTrip.back?.wall).toBe(W);
    const at = { view: store().view, place: store().shownHere(store().view), calendar: false, tour: false };
    expect(trip.wallTrip.stillThere(at)).toBe(true);
    await store().deletePlace(workshops);
    expect(trip.wallTrip.stillThere(at)).toBe(false);
    await undo();
    trip.wallTrip.back = null;
    await undo();
  });

  it("L9: Work / Personal pressed on the space it is in already does nothing (its board and wall row kept)", async () => {
    const n = own("Navmesh");
    const writes = vi.spyOn(s.api, "wallWrite");
    const notes = vi.spyOn(s.api, "updateNote");
    await store().setNoteSpace(note(n.id), "work");
    expect(writes).not.toHaveBeenCalled();
    expect(notes).not.toHaveBeenCalled();
    expect(store().noteBoard(note(n.id))).toBe(chanel.id);
  });

  it("L11: a wall's notes are sorted out with its space looked up once (showsIn)", () => {
    const view = src("/src/components/wall/WallView.svelte");
    expect(view).toMatch(/const space = wall\.spaceOf\(board\);\s*const alive = new Set\(store\.notes\.filter\(\(n\) => wall\.showsIn\(space, n\)\)/);
  });
});
