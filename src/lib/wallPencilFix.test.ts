// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The pencil's fix round (W9, audit M1–M5, L1–L13): what is on top where the pencil and its eraser
// press (a card over a picture covers it), a picture's strokes read once and shown as their picture
// at once when it comes back into view, a change while they rest played, the eraser's second
// gesture over strokes being erased, a picture put in a note keeping its strokes for when it comes
// back (a restart between), E again taking the pencil back, the float's feed comparing strokes by
// which picture they are.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { erasedAlong, inkChange, inkDecoded, inksOf, markInkDecoded, pictureOnTop, type Ink } from "./wallPencil";
import type { WallItem } from "./types";

const pic = (over: Partial<WallItem> = {}): WallItem => ({
  id: "01PIC",
  board: "main:work",
  kind: "picture",
  note_id: null,
  path: "C:/p/1.png",
  sha256: null,
  px_w: 400,
  px_h: 200,
  text: null,
  x: 100,
  y: 50,
  w: 400,
  h: 200,
  rotation: 0,
  z: 1,
  style: {},
  created_at: 0,
  deleted_at: null,
  ...over,
});
const inkRow = (id: string, on: string, points: number[]): WallItem => ({ ...pic(), id, kind: "ink", path: null, style: { on, points, colour: "ink", size: 0.01 } });

/** An element as `elementsFromPoint` gives them, enough for `pictureOnTop`: its attributes and
 * its parent. */
class El {
  constructor(
    public attrs: Record<string, string> = {},
    public parent: El | null = null,
  ) {}
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  closest(sel: string): El | null {
    const keys = [...sel.matchAll(/\[([a-z-]+)\]/g)].map((m) => m[1]);
    for (let e: El | null = this; e; e = e.parent) if (keys.some((k) => k in e!.attrs)) return e;
    return null;
  }
  contains(e: El) {
    for (let x: El | null = e; x; x = x.parent) if (x === this) return true;
    return false;
  }
}

describe("what is on top where the pencil presses (audit M1, L3)", () => {
  const stage = new El({ class: "stage" });
  const world = new El({}, stage);
  const picture = new El({ "data-wall-thing": "01PIC", "data-wall-picture": "01PIC" }, world);
  const shot = new El({}, picture);
  const card = new El({ "data-wall-note": "7" }, world);
  const cardLine = new El({}, card);
  const words = new El({ "data-wall-thing": "01W" }, world);
  const outline = new El({ class: "zone-sel" }, world);
  const sheet = new El({ class: "ink-sheet" }, stage);
  const dock = new El({ class: "wall-dock" });
  const at = (...els: El[]) => pictureOnTop(els as unknown as Element[], sheet as unknown as Element, stage as unknown as Element);

  it("the picture under the sheet, through its own parts and what isn't a thing (an outline)", () => {
    expect(at(sheet, shot, picture, world, stage)).toBe("01PIC");
    expect(at(sheet, outline, picture, stage)).toBe("01PIC");
  });
  it("a card or words over it cover it; anything over the sheet (the dock) too; bare paper: none", () => {
    expect(at(sheet, cardLine, card, picture, stage)).toBeNull();
    expect(at(sheet, words, picture, stage)).toBeNull();
    expect(at(dock, sheet, picture, stage)).toBeNull();
    expect(at(sheet, stage)).toBeNull();
    expect(at(sheet, world, stage)).toBeNull();
  });
  it("the eraser at each step asks the same: a stroke under a card is never reached", () => {
    const a = pic();
    const s1 = { row: inkRow("01S1", "01PIC", [0.1, 0.5, 0.3, 0.5]), ink: { on: "01PIC", points: [0.1, 0.5, 0.3, 0.5], colour: "ink", size: 0.01 } };
    const s2 = { row: inkRow("01S2", "01PIC", [0.7, 0.5, 0.9, 0.5]), ink: { on: "01PIC", points: [0.7, 0.5, 0.9, 0.5], colour: "ink", size: 0.01 } };
    const strokes = new Map<string, Ink[]>([["01PIC", [s1, s2]]]);
    // (A card over the picture's left half, world x 100 to 300: what the page has on top there.)
    const top = (p: { x: number; y: number }) => (p.x < 300 ? null : p.x <= 500 && p.y >= 50 && p.y <= 250 ? a : null);
    const hit = erasedAlong([a], (id) => strokes.get(id), { x: 120, y: 150 }, { x: 480, y: 150 }, 3, () => 1, top);
    expect([...hit]).toEqual(["01S2"]);
    // (Without the card, both.)
    expect([...erasedAlong([a], (id) => strokes.get(id), { x: 120, y: 150 }, { x: 480, y: 150 }, 3, () => 1)].sort()).toEqual(["01S1", "01S2"]);
  });
});

describe("a picture's strokes, resting and changing (audit M2, M3, L7)", () => {
  it("each stroke's row is read once, the same Ink while its row is", () => {
    const r = inkRow("01A", "01PIC", [0.1, 0.1, 0.2, 0.2]);
    const [k1] = inksOf([r]);
    const [k2] = inksOf([r, inkRow("01B", "01PIC", [0.5, 0.5])]);
    expect(k2).toBe(k1);
    // (A row whose style can't be read stays out, read once too.)
    const odd = { ...r, id: "01C", style: { on: "01PIC", points: [0.1] } };
    expect(inksOf([odd])).toEqual([]);
    expect(inksOf([odd, r])).toEqual([k1]);
  });
  it("a list decoded as a picture is known as such: made again, the picture shows it at once", () => {
    const list = inksOf([inkRow("01D", "01PIC", [0.1, 0.1])]);
    expect(inkDecoded(list, "data:a")).toBe(false);
    markInkDecoded(list, "data:a");
    expect(inkDecoded(list, "data:a")).toBe(true);
    // (Another shape of it, or another list with the same strokes: not that picture.)
    expect(inkDecoded(list, "data:b")).toBe(false);
    expect(inkDecoded([...list], "data:a")).toBe(false);
    expect(inkDecoded(list, null)).toBe(false);
  });
  it("a change: the strokes coming back (seen before) fade in; a new one (the pencil's) doesn't", () => {
    const a = inksOf([inkRow("01E1", "01PIC", [0.1, 0.1])]);
    const ab = inksOf([inkRow("01E1", "01PIC", [0.1, 0.1]), inkRow("01E2", "01PIC", [0.2, 0.2])]);
    expect(inkChange([], a)).toEqual({ back: new Set(), changed: true });
    // (A new stroke drawn: no fade in.)
    expect(inkChange(a, ab)).toEqual({ back: new Set(), changed: true });
    // (Undone: one gone; Redone: back, it fades in.)
    expect(inkChange(ab, a)).toEqual({ back: new Set(), changed: true });
    expect(inkChange(a, ab)).toEqual({ back: new Set(["01E2"]), changed: true });
    // (The same strokes in a new list: nothing to play.)
    expect(inkChange(ab, [...ab]).changed).toBe(false);
  });
});

describe("the store and the keys (audit M4, L4, L11, L12)", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  let wall: typeof import("./wall.svelte").wall;
  let wallUi: typeof import("./wallUi.svelte").wallUi;
  let board: string;
  beforeAll(async () => {
    s = await testStore("?boards=sample&wall=sample");
    ({ wall } = await import("./wall.svelte"));
    ({ wallUi } = await import("./wallUi.svelte"));
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
  });
  afterEach(() => {
    wallUi.on = null;
    wallUi.hands = null;
    wallUi.tool = "select";
  });
  const pictures = () => wall.itemsOf(board).filter((r) => r.kind === "picture");
  const live = async () => ((await s.api.loadAll()).wall_items ?? []).filter((r) => r.deleted_at == null);

  it("a second erase of strokes already being erased is no second step", async () => {
    const p = pictures()[0];
    const a = (await wall.drawInk(board, p.id, { points: [0.1, 0.1], colour: "ink", size: 0.01 }))!;
    const b = (await wall.drawInk(board, p.id, { points: [0.2, 0.2], colour: "ink", size: 0.01 }))!;
    const rec = vi.spyOn(s.store.history, "record");
    const both = await Promise.all([wall.erase([a.id, b.id]), wall.erase([b.id]), wall.erase([a.id, b.id])]);
    expect(both).toEqual([true, false, false]);
    expect(rec).toHaveBeenCalledTimes(1);
    rec.mockRestore();
    expect(wall.inksOf(p.id)).toEqual([]);
    // (Its answer in: the same strokes, brought back by its Undo, can be erased again.)
    expect(await s.store.history.undo()).toBe("Strokes erased");
    expect(await wall.erase([b.id])).toBe(true);
    for (let i = 0; i < 4; i++) await s.store.history.undo();
    expect(wall.inksOf(p.id)).toEqual([]);
  });

  it("a picture put in a note keeps its strokes: taken out onto that wall, they come with it, in the same step", async () => {
    const p = pictures()[1];
    const noteId = wall.itemsOf(board).find((r) => r.kind === "note")!.note_id!;
    const a = (await wall.drawInk(board, p.id, { points: [0.1, 0.1, 0.5, 0.5], colour: "Sky", size: 0.01 }))!;
    const pc = (await wall.pin(p.id, noteId))!;
    // (Put in: its strokes stay live, on its row gone, drawn by nothing.)
    expect((await live()).some((r) => r.id === a.id)).toBe(true);
    const row = (await wall.unpin(pc.id, board, 500, 400, 200))!;
    expect(row.id).not.toBe(p.id);
    expect(wall.inksOf(row.id).map((k) => k.row.id)).toEqual([a.id]);
    expect(wall.inksOf(row.id)[0].ink).toMatchObject({ on: row.id, points: [0.1, 0.1, 0.5, 0.5], colour: "Sky" });
    // (Its Undo puts it back in the note, its strokes with it; Redo brings both out again.)
    expect(await s.store.history.undo()).toBe("Taken out of the note");
    expect(wall.byId.has(row.id)).toBe(false);
    expect(await s.store.history.redo()).toBe("Taken out of the note");
    expect(wall.inksOf(row.id).map((k) => k.row.id)).toEqual([a.id]);
    for (let i = 0; i < 3; i++) await s.store.history.undo();
  });

  it("E again takes the pencil back (as the tray's Eraser); D again, or V, puts it down", async () => {
    const { wallKey } = await import("./wallKeyRun");
    const ev = (key: string, code: string) => ({ key, code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false }) as KeyboardEvent;
    wallUi.hands = { selected: () => 0, thread: () => false } as unknown as typeof wallUi.hands;
    wallUi.on = board;
    expect(wallKey(ev("d", "KeyD"))).toBe(true);
    expect(wallUi.tool).toBe("pencil");
    wallKey(ev("e", "KeyE"));
    expect(wallUi.tool).toBe("eraser");
    wallKey(ev("e", "KeyE"));
    expect(wallUi.tool).toBe("pencil");
    wallKey(ev("e", "KeyE"));
    wallKey(ev("d", "KeyD"));
    expect(wallUi.tool).toBe("pencil");
    wallKey(ev("d", "KeyD"));
    expect(wallUi.tool).toBe("select");
  });

  it("a float's feed compares a picture's strokes by which picture they are, never their whole URL", async () => {
    const { feedKey, sameFeed } = await import("./wallFloat.svelte");
    const big = "data:image/svg+xml," + "x".repeat(200_000);
    const feed = (ink: string) => ({ ink }) as unknown as Parameters<typeof feedKey>[0];
    expect(sameFeed(feedKey(feed(big)), feedKey(feed(big)))).toBe(true);
    expect(feedKey(feed(big)).key.length).toBeLessThan(32);
    expect(sameFeed(feedKey(feed(big)), feedKey(feed(big + "y")))).toBe(false);
  });
});

describe("put in a note, then a restart: its strokes still come back with it (audit M4)", () => {
  it("the start's prune keeps them while a note has its file; taken out onto that wall, they are on it", async () => {
    const s = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const p = wall.itemsOf(board).filter((r) => r.kind === "picture")[2];
    const noteId = wall.itemsOf(board).find((r) => r.kind === "note")!.note_id!;
    const a = (await wall.drawInk(board, p.id, { points: [0.3, 0.3], colour: "ink", size: 0.01 }))!;
    const pc = (await wall.pin(p.id, noteId))!;
    await new Promise((r) => setTimeout(r, 0));
    // (Dobo started again on the same notes: the preview's backend reads them back and prunes, as
    // Rust does at each start.)
    const mem: Record<string, string> = {};
    for (const k of ["ztodo-mock-v3", "ztodo-mock-seq"]) {
      const v = localStorage.getItem(k);
      if (v != null) mem[k] = v;
    }
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => void (mem[k] = String(v)), removeItem: (k: string) => void delete mem[k] });
    vi.stubGlobal("location", { search: "" });
    const { store } = await import("./store.svelte");
    const { backendPromise } = await import("./backend");
    const api = await backendPromise;
    (store as unknown as { api: typeof api }).api = api;
    await store.reload();
    const again = (await import("./wall.svelte")).wall;
    expect(again).not.toBe(wall);
    expect((await api.loadAll()).wall_items?.some((r) => r.id === a.id && r.deleted_at == null)).toBe(true);
    const row = (await again.unpin(pc.id, board, 300, 300, 160))!;
    expect(row.id).not.toBe(p.id);
    expect(again.inksOf(row.id).map((k) => k.row.id)).toEqual([a.id]);
  });
});
