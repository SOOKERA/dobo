// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W3a, threads: where a thread meets a thing (its sides, a note's by its head), the sides
// that face each other, its curve and its arrow, its bend read and written, what a press hits,
// which threads a Wall draws (one whose end is gone hidden, never removed), only note → note may
// say Then, the shapes worked out again only for what moved; and over the preview's sample wall,
// each change ONE Undo step (drawn, changed: kind, remind, word, curve; removed), the store
// refusing Then between a note and anything else.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { CURVE_MAX, NOTE_HEAD, ShapeCache, anchor, curveFor, distanceTo, dotAt, dotKey, dotNear, dotThing, draftShape, inkAt, kindFor, linkBetween, mayThen, readBend, rowEnd, sidesFor, threadAt, threadEnds, threadShape, threadsDrawn, withBend, type End } from "./wallThreads";
import type { WallItem, WallLink } from "./types";

const box = (x: number, y: number, w = 200, h = 120) => ({ x, y, w, h });
const end = (x: number, y: number, w = 200, h = 120, head?: number): End => ({ box: box(x, y, w, h), head });
const link = (id: string, from: string, to: string, o: Partial<WallLink> = {}): WallLink => ({ id, board: "1", from_item: from, to_item: to, kind: "then", label: "", remind: false, bend: {}, created_at: 0, deleted_at: null, ...o });

describe("where a thread meets a thing", () => {
  it("the middle of each side; a note's left and right level with its head, never below its middle", () => {
    const e = end(100, 50, 200, 300);
    expect(anchor(e, "t")).toEqual({ x: 200, y: 50 });
    expect(anchor(e, "b")).toEqual({ x: 200, y: 350 });
    expect(anchor(e, "l")).toEqual({ x: 100, y: 200 });
    expect(anchor(e, "r")).toEqual({ x: 300, y: 200 });
    const note = end(100, 50, 200, 300, NOTE_HEAD);
    expect(anchor(note, "l")).toEqual({ x: 100, y: 50 + NOTE_HEAD });
    // (A short note: its middle.)
    expect(anchor(end(0, 0, 200, 60, NOTE_HEAD), "r")).toEqual({ x: 200, y: 30 });
  });

  it("each side's dot sits outside it; a point near one picks that side, else none", () => {
    const e = end(0, 0, 200, 100);
    expect(dotAt(e, "r", 12)).toEqual({ x: 212, y: 50 });
    expect(dotAt(e, "t", 12)).toEqual({ x: 100, y: -12 });
    expect(dotNear(e, { x: 214, y: 47 }, 12, 14)).toBe("r");
    expect(dotNear(e, { x: 100, y: 110 }, 12, 14)).toBe("b");
    expect(dotNear(e, { x: 100, y: 50 }, 12, 14)).toBeNull();
  });

  it("a dot names its thing: a note by its id, a row by its own", () => {
    expect(dotKey(12)).toBe("n12");
    expect(dotThing(dotKey(12))).toBe(12);
    expect(dotThing(dotKey("01JF0000000000000000000000"))).toBe("01JF0000000000000000000000");
    expect(dotThing(undefined)).toBeNull();
  });
});

describe("the sides a thread takes", () => {
  it("side by side: right to left (or left to right); one above the other: bottom to top", () => {
    expect(sidesFor(box(0, 0), box(400, 40))).toEqual(["r", "l"]);
    expect(sidesFor(box(400, 40), box(0, 0))).toEqual(["l", "r"]);
    expect(sidesFor(box(0, 0), box(30, 300))).toEqual(["b", "t"]);
    expect(sidesFor(box(30, 300), box(0, 0))).toEqual(["t", "b"]);
  });
  it("the wider gap wins: a card a little right and far below is reached from below", () => {
    // (The mock-ups: Review with Chanel → Delivery, straight down; Walkthrough → Review, side by side.)
    expect(sidesFor(box(1190, 423, 225, 189), box(1190, 676, 225, 124))).toEqual(["b", "t"]);
    expect(sidesFor(box(880, 272, 273, 233), box(1190, 423, 225, 189))).toEqual(["r", "l"]);
    expect(sidesFor(box(0, 0, 200, 100), box(220, 400, 200, 100))).toEqual(["b", "t"]);
  });
  it("two sides chosen are kept, wherever the things go", () => {
    const s = threadShape(end(0, 0), end(500, 0), { from: "b", to: "t" }, "then");
    expect(s.sides).toEqual(["b", "t"]);
    // (Its ring just off the edge, whole.)
    expect(s.tail).toEqual({ x: 100, y: 123.6 });
  });
});

describe("its curve and its marks", () => {
  it("leaves its side straight out and comes into the other straight in", () => {
    const s = threadShape(end(0, 0), end(500, 0), {}, "line");
    expect(s.d.startsWith("M203.6 60 C")).toBe(true);
    // (The first control is out of the right side, the last into the left side, level with them.)
    const [, c] = s.d.split(" C");
    const n = c.split(" ").map(Number);
    expect(n[1]).toBe(60);
    expect(n[0]).toBeGreaterThan(204);
    expect(n[3]).toBe(60);
    expect(n[2]).toBeLessThan(500);
    // (Just a line: its other ring just off the other edge.)
    expect(s.end).toEqual({ x: 496.4, y: 60 });
    expect(s.mid.x).toBeCloseTo(350);
    expect(s.mid.y).toBeCloseTo(60);
  });
  it("a Then thread ends in an arrowhead just off the other's edge; just a line has none", () => {
    const then = threadShape(end(0, 0), end(500, 0), {}, "then");
    expect(then.head).not.toBeNull();
    // (Its tip 2 px off the left edge, out of the card.)
    expect(then.end).toEqual({ x: 498, y: 60 });
    expect(threadShape(end(0, 0), end(500, 0), {}, "line").head).toBeNull();
  });
  it("its marks grow with the ink (a thread at 25 % still reads)", () => {
    expect(inkAt(1)).toBe(1);
    expect(inkAt(2)).toBe(1);
    expect(inkAt(0.25)).toBe(3);
    const big = threadShape(end(0, 0), end(500, 0), {}, "then", 3);
    expect(big.end).toEqual({ x: 494, y: 60 });
  });
  it("its curve pulls its middle across it by exactly that much, and `curveFor` finds it back", () => {
    const a = end(0, 0);
    const b = end(500, 0);
    const plain = threadShape(a, b, {}, "line");
    const pulled = threadShape(a, b, { curve: 80 }, "line");
    expect(pulled.mid.x).toBeCloseTo(plain.mid.x);
    expect(pulled.mid.y - plain.mid.y).toBeCloseTo(80);
    expect(curveFor(a, b, {}, "line", { x: 350, y: 140 })).toBe(80);
    expect(curveFor(a, b, { curve: 80 }, "line", { x: 350, y: 20 })).toBe(-40);
  });
  it("a thread being drawn runs out of its side to the pointer, the side facing it when none was picked", () => {
    const s = draftShape(end(0, 0), null, { x: 100, y: 400 });
    expect(s.sides[0]).toBe("b");
    expect(s.end).toEqual({ x: 100, y: 400 });
    expect(draftShape(end(0, 0), "r", { x: 100, y: 400 }).tail).toEqual({ x: 203.6, y: 60 });
  });
});

describe("its bend", () => {
  it("two good sides or none, a finite curve held to its bounds; the rest of it ignored", () => {
    expect(readBend({ from: "r", to: "t", curve: 30 })).toEqual({ from: "r", to: "t", curve: 30 });
    expect(readBend({ from: "r" })).toEqual({});
    expect(readBend({ from: "x", to: "t" })).toEqual({});
    expect(readBend({ curve: Infinity })).toEqual({});
    expect(readBend({ curve: 0 })).toEqual({});
    expect(readBend({ curve: 1e9 })).toEqual({ curve: CURVE_MAX });
    expect(readBend(null)).toEqual({});
  });
  it("changed, what else it holds is kept; a curve of 0 (or none) taken out, a curve rounded", () => {
    expect(withBend({ from: "r", to: "l", newer: 1 }, { curve: 12.6 })).toEqual({ from: "r", to: "l", newer: 1, curve: 13 });
    expect(withBend({ curve: 13, newer: 1 }, { curve: 0 })).toEqual({ newer: 1 });
  });
});

describe("what a press hits", () => {
  const a = end(0, 0);
  const b = end(500, 0);
  const s = threadShape(a, b, {}, "line");
  it("a point on it, or a few px off, hits it; farther, or off its ends, nothing", () => {
    expect(distanceTo(s, s.mid)).toBeLessThan(1);
    expect(threadAt([["t", s]], { x: s.mid.x, y: s.mid.y + 5 }, 6)).toBe("t");
    expect(threadAt([["t", s]], { x: s.mid.x, y: s.mid.y + 9 }, 6)).toBeNull();
    expect(threadAt([["t", s]], { x: 800, y: 60 }, 6)).toBeNull();
  });
  it("of two near, the nearest", () => {
    const other = threadShape(a, b, { curve: 8 }, "line");
    expect(threadAt([["t", s], ["u", other]], { x: s.mid.x, y: s.mid.y + 6 }, 10)).toBe("u");
    expect(threadAt([["t", s], ["u", other]], { x: s.mid.x, y: s.mid.y + 1 }, 10)).toBe("t");
  });
  it("a curved one is hit along its curve, not along the straight line between its ends", () => {
    const c = threadShape(a, b, { curve: 120 }, "line");
    expect(threadAt([["c", c]], { x: 350, y: 180 }, 6)).toBe("c");
    expect(threadAt([["c", c]], { x: 350, y: 60 }, 6)).toBeNull();
  });
});

describe("which threads a Wall draws", () => {
  const rows: Record<string, Pick<WallItem, "board" | "kind" | "note_id">> = {
    A: { board: "1", kind: "note", note_id: 1 },
    B: { board: "1", kind: "note", note_id: 2 },
    P: { board: "1", kind: "picture", note_id: null },
    X: { board: "2", kind: "words", note_id: null },
  };
  const ends = (alive: number[]) => (id: string) => rowEnd(rows[id], "1", new Set(alive), () => end(0, 0));
  it("both ends drawn: drawn; an end gone (taken off, archived, deleted, another wall's): hidden", () => {
    expect(threadEnds(link("1", "A", "B"), ends([1, 2]))).not.toBeNull();
    expect(threadEnds(link("1", "A", "P"), ends([1]))).not.toBeNull();
    // (Note 2 archived, deleted or moved to the other space: its card isn't drawn.)
    expect(threadEnds(link("1", "A", "B"), ends([1]))).toBeNull();
    // (The picture taken off the wall: no row.)
    expect(threadEnds(link("1", "A", "Q"), ends([1, 2]))).toBeNull();
    // (Another wall's row.)
    expect(threadEnds(link("1", "A", "X"), ends([1, 2]))).toBeNull();
    expect(threadEnds(link("1", "A", "A"), ends([1, 2]))).toBeNull();
  });
  it("hidden, never removed: the list keeps it, and it is drawn again once its end is back", () => {
    const cache = new ShapeCache();
    const links = [link("t", "A", "B")];
    expect(threadsDrawn(links, ends([1]), cache, 1)).toEqual([]);
    expect(links.length).toBe(1);
    expect(threadsDrawn(links, ends([1, 2]), cache, 1).map((x) => x.id)).toEqual(["t"]);
  });
  it("its shape is worked out again only when what it is drawn from changed (what moved)", () => {
    const cache = new ShapeCache();
    const at: Record<string, End> = { A: end(0, 0), B: end(500, 0), C: end(0, 400), D: end(500, 400) };
    const links = [link("ab", "A", "B"), link("cd", "C", "D")];
    const f = (id: string) => at[id];
    threadsDrawn(links, f, cache, 1);
    expect(cache.made).toBe(2);
    threadsDrawn(links, f, cache, 1);
    expect(cache.made).toBe(2);
    at.A = end(20, 0);
    const again = threadsDrawn(links, f, cache, 1);
    expect(cache.made).toBe(3);
    expect(again[0].shape.tail.x).toBeCloseTo(223.6);
    // (Another zoom's ink: all of them, once.)
    threadsDrawn(links, f, cache, 2);
    expect(cache.made).toBe(5);
  });
});

describe("what a thread may say", () => {
  it("only note → note may be Then; anything else is just a line", () => {
    expect(mayThen({ kind: "note" }, { kind: "note" })).toBe(true);
    for (const k of ["picture", "words", "zone"] as const) {
      expect(mayThen({ kind: "note" }, { kind: k })).toBe(false);
      expect(mayThen({ kind: k }, { kind: "note" })).toBe(false);
      expect(kindFor({ kind: k }, { kind: "note" })).toBe("line");
    }
    expect(kindFor({ kind: "note" }, { kind: "note" })).toBe("then");
  });
  it("two things joined already, either way round, are found", () => {
    const l = [link("t", "A", "B")];
    expect(linkBetween(l, "A", "B")?.id).toBe("t");
    expect(linkBetween(l, "B", "A")?.id).toBe("t");
    expect(linkBetween(l, "A", "C")).toBeUndefined();
  });
});

// ---- Over the sample wall: the store's steps ----

let wall: typeof import("./wall.svelte").wall;
let s: Awaited<ReturnType<typeof testStore>>;
let board: string;
describe("threads over the sample wall", () => {
  beforeAll(async () => {
    s = await testStore("?wall=sample");
    ({ wall } = await import("./wall.svelte"));
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id);
  });
  afterEach(() => vi.restoreAllMocks());
  const card = (title: string) => {
    const n = s.store.notes.find((x) => x.title === title && x.board_id === Number(board))!;
    return wall.noteRow(board, n.id)!;
  };
  const one = (id: string) => wall.links.find((l) => l.id === id)!;
  const undo = () => s.store.history.undo();
  const redo = () => s.store.history.redo();

  it("drawn by its sides: the bend kept with it; Undo takes it off, Redo brings the same thread", async () => {
    const l = (await wall.link(board, card("Navmesh").id, card("Delivery").id, undefined, { from: "b", to: "t" }))!;
    expect(l.kind).toBe("then");
    expect(readBend(one(l.id).bend)).toEqual({ from: "b", to: "t" });
    expect(await undo()).toBe("Thread drawn");
    expect(wall.links.some((x) => x.id === l.id)).toBe(false);
    expect(await redo()).toBe("Thread drawn");
    expect(one(l.id).bend).toEqual({ from: "b", to: "t" });
    await wall.unlink([l.id]);
  });

  it("Then only between two notes: a line to a zone can't become one (no write, no step)", async () => {
    const zone = wall.itemsOf(board).find((r) => r.kind === "zone")!;
    const l = (await wall.link(board, card("Navmesh").id, zone.id))!;
    expect(l.kind).toBe("line");
    const write = vi.spyOn(s.api, "wallWrite");
    const record = vi.spyOn(s.store.history, "record");
    expect(await wall.setLink(l.id, { kind: "then" })).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(one(l.id).kind).toBe("line");
    await wall.unlink([l.id]);
  });

  it("changed: its kind, its reminder, its word and its curve, each ONE step undone alone", async () => {
    const l = (await wall.link(board, card("Navmesh").id, card("Delivery").id))!;
    await wall.setLink(l.id, { kind: "line" });
    await wall.setLink(l.id, { label: "Friday" });
    await wall.setLink(l.id, { bend: withBend(one(l.id).bend, { curve: 40 }) });
    expect(one(l.id)).toMatchObject({ kind: "line", label: "Friday", bend: { curve: 40 } });
    // (Back to Then, and the reminder on: a Then thread's.)
    await wall.setLink(l.id, { kind: "then" });
    await wall.setLink(l.id, { remind: true });
    expect(one(l.id)).toMatchObject({ kind: "then", remind: true });
    expect(await undo()).toBe("Thread changed");
    expect(one(l.id)).toMatchObject({ kind: "then", remind: false, label: "Friday" });
    expect(await undo()).toBe("Thread changed");
    expect(one(l.id).kind).toBe("line");
    expect(await undo()).toBe("Thread changed");
    expect(one(l.id).bend).toEqual({});
    expect(one(l.id).label).toBe("Friday");
    expect(await undo()).toBe("Thread changed");
    expect(one(l.id).label).toBe("");
    expect(await undo()).toBe("Thread changed");
    expect(one(l.id).kind).toBe("then");
    expect(await redo()).toBe("Thread changed");
    expect(one(l.id).kind).toBe("line");
    await undo();
    await wall.unlink([l.id]);
  });

  it("removed: ONE step; its Undo brings back the very thread, its word with it", async () => {
    const l = (await wall.link(board, card("Navmesh").id, card("Delivery").id))!;
    await wall.setLink(l.id, { label: "after" });
    await wall.unlink([l.id]);
    expect(wall.links.some((x) => x.id === l.id)).toBe(false);
    expect(await undo()).toBe("Thread removed");
    expect(one(l.id).label).toBe("after");
    expect(await redo()).toBe("Thread removed");
    expect(wall.links.some((x) => x.id === l.id)).toBe(false);
  });

  it("a thing taken off the wall hides its thread (never removed); its Undo shows it again", async () => {
    const zone = wall.itemsOf(board).find((r) => r.kind === "zone")!;
    const l = (await wall.link(board, card("Navmesh").id, zone.id))!;
    const alive = new Set(s.store.notes.map((n) => n.id));
    const drawn = () =>
      threadsDrawn(
        wall.linksOf(board),
        (id) => {
          const r = wall.byId.get(id);
          return rowEnd(r, board, alive, () => ({ box: r! }));
        },
        new ShapeCache(),
        1,
      ).map((x) => x.id);
    expect(drawn()).toContain(l.id);
    await wall.remove([zone.id]);
    expect(wall.links.some((x) => x.id === l.id)).toBe(true);
    expect(drawn()).not.toContain(l.id);
    expect(await undo()).toBe("Removed from the wall");
    expect(drawn()).toContain(l.id);
    await wall.unlink([l.id]);
  });
});

describe("the Wall's keys for threads", () => {
  let ui: typeof import("./wallUi.svelte").wallUi;
  let wallKey: typeof import("./wallKeyRun").wallKey;
  beforeAll(async () => {
    // (The page stood in for by the block above: testStore.ts.)
    ({ wallUi: ui } = await import("./wallUi.svelte"));
    ({ wallKey } = await import("./wallKeyRun"));
  });
  const key = (k: Partial<KeyboardEvent>) => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...k }) as KeyboardEvent;
  function hands(o: { picked?: boolean; selected?: boolean } = {}) {
    let picked = !!o.picked;
    let sel = !!o.selected;
    // (W5: a thing picked is the Wall's own `threadPicked`; a thread selected, `thread()`.)
    ui.threadPicked = picked;
    const h = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: vi.fn(() => false), selected: () => 0, thread: () => sel, deselect: vi.fn(() => (sel ? ((sel = false), true) : false)), newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), rightPress: vi.fn(), threadOff: vi.fn(() => (picked ? ((picked = false), (ui.threadPicked = false), true) : false)), remove: vi.fn(() => sel), edit: vi.fn(() => sel), paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: async () => {} };
    ui.hands = h;
    ui.on = "1";
    ui.tool = "select";
    return h;
  }
  it("L takes the thread tool (AZERTY's too), and again puts it down; held down: once", () => {
    hands();
    expect(wallKey(key({ key: "l", code: "KeyL" }))).toBe(true);
    expect(ui.tool).toBe("thread");
    expect(wallKey(key({ key: "l", code: "KeyL", repeat: true }))).toBe(true);
    expect(ui.tool).toBe("thread");
    expect(wallKey(key({ key: "l", code: "KeyL" }))).toBe(true);
    expect(ui.tool).toBe("select");
  });
  it("Esc: a thing picked let go first (the tool kept), then the tool, then the thread selected", () => {
    const h = hands({ picked: true, selected: true });
    ui.tool = "thread";
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(h.threadOff).toHaveBeenCalledTimes(1);
    expect(ui.tool).toBe("thread");
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(ui.tool).toBe("select");
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(h.deselect).toHaveBeenCalledTimes(1);
  });
  it("a thread selected: Delete takes it off, F2 types its word", () => {
    const h = hands({ selected: true });
    expect(wallKey(key({ key: "F2" }))).toBe(true);
    expect(h.edit).toHaveBeenCalled();
    expect(wallKey(key({ key: "Delete" }))).toBe(true);
    expect(h.remove).toHaveBeenCalled();
  });
});
