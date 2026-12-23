// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The pencil's extra round (W9, audit of the fix round: H1, M1, L1–L7): a picture's strokes go with
// whichever row of it shows through every Undo and Redo of putting it in a note and taking it out
// (a restart after), the same file in two notes coming back with its own strokes, the eraser never
// reaching ink under a card's edge, the dock's Pencil doing what D does, the float's feed keeping
// nothing but what each float was sent last, and the words said as strokes are erased.
import { describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { erasedAlong, erasedWords, inkNear, inkFrame, missToSay, pickTool, type Ink } from "./wallPencil";
import { fr } from "./i18n/fr";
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
const ink = (id: string, points: number[]): Ink => ({ row: { ...pic(), id, kind: "ink", path: null, style: { on: "01PIC", points, colour: "ink", size: 0.01 } }, ink: { on: "01PIC", points, colour: "ink", size: 0.01 } });

/** The preview's backend started again on the same notes (Dobo restarted): its prune runs, as
 * Rust's does at each start. The store and wall store anew. */
async function restart() {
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
  return { api, wall: (await import("./wall.svelte")).wall };
}

describe("a picture's strokes through every Undo and Redo of put in / take out (audit H1)", () => {
  it("Undo the take-out, Undo the put-in: the picture back WITH its strokes; Redo, Redo: on the new row; a restart keeps them", async () => {
    const s = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const p1 = wall.itemsOf(board).filter((r) => r.kind === "picture")[0];
    const noteId = wall.itemsOf(board).find((r) => r.kind === "note")!.note_id!;
    const a = (await wall.drawInk(board, p1.id, { points: [0.1, 0.1, 0.4, 0.4], colour: "Sky", size: 0.01 }))!;
    const b = (await wall.drawInk(board, p1.id, { points: [0.6, 0.6], colour: "ink", size: 0.01 }))!;
    const strokes = [a.id, b.id];
    const on = (id: string) => wall.inksOf(id).map((k) => k.row.id);
    /** Where Rust (the preview's backend) has them: each live, on one row. */
    const stored = async () => {
      const rows = ((await s.api.loadAll()).wall_items ?? []).filter((r) => strokes.includes(r.id));
      expect(rows.length).toBe(2);
      const ons = new Set(rows.map((r) => (r.style as { on: string }).on));
      expect(ons.size).toBe(1);
      return [...ons][0];
    };
    const h = s.store.history;
    const pc = (await wall.pin(p1.id, noteId))!;
    const p2 = (await wall.unpin(pc.id, board, 600, 400, 200))!;
    expect(on(p2.id)).toEqual(strokes);
    expect(await stored()).toBe(p2.id);
    // Undo the take-out: in the note again, shown by no row.
    expect(await h.undo()).toBe("Taken out of the note");
    expect(wall.byId.has(p2.id)).toBe(false);
    // Undo the put-in: P1 back, with its strokes (they used to stay on P2, then go at a restart).
    expect(await h.undo()).toBe("Put in the note");
    expect(wall.byId.has(p1.id)).toBe(true);
    expect(on(p1.id)).toEqual(strokes);
    expect(await stored()).toBe(p1.id);
    // Redo, Redo: out on P2 again, its strokes with it.
    expect(await h.redo()).toBe("Put in the note");
    expect(await h.redo()).toBe("Taken out of the note");
    expect(on(p2.id)).toEqual(strokes);
    expect(on(p1.id)).toEqual([]);
    expect(await stored()).toBe(p2.id);
    // Undo, Redo the take-out (no step between): still P2's.
    await h.undo();
    await h.redo();
    expect(on(p2.id)).toEqual(strokes);
    // Undo both again, then Dobo restarted: P1 shows its strokes, kept by the start's prune.
    await h.undo();
    await h.undo();
    expect(on(p1.id)).toEqual(strokes);
    await new Promise((r) => setTimeout(r, 0));
    const again = await restart();
    const live = ((await again.api.loadAll()).wall_items ?? []).filter((r) => strokes.includes(r.id));
    expect(live.map((r) => [r.id, r.deleted_at, (r.style as { on: string }).on])).toEqual([
      [a.id, null, p1.id],
      [b.id, null, p1.id],
    ]);
    expect(again.wall.inksOf(p1.id).map((k) => k.row.id)).toEqual(strokes);
  });

  it("put in, Undo, Redo, then taken out, a restart between: the strokes come out with it", async () => {
    const s = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const p1 = wall.itemsOf(board).filter((r) => r.kind === "picture")[1];
    const noteId = wall.itemsOf(board).find((r) => r.kind === "note")!.note_id!;
    const a = (await wall.drawInk(board, p1.id, { points: [0.2, 0.2], colour: "ink", size: 0.01 }))!;
    const pc = (await wall.pin(p1.id, noteId))!;
    await s.store.history.undo();
    expect(wall.inksOf(p1.id).map((k) => k.row.id)).toEqual([a.id]);
    await s.store.history.redo();
    await new Promise((r) => setTimeout(r, 0));
    const again = await restart();
    const row = (await again.wall.unpin(pc.id, board, 300, 300, 160))!;
    expect(again.wall.inksOf(row.id).map((k) => k.row.id)).toEqual([a.id]);
  });
});

describe("the same file in two notes: each comes back with its own strokes (audit L2)", () => {
  it("a picture and its copy, marked up their own ways, put in two notes and taken out in either order", async () => {
    const s = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const p1 = wall.itemsOf(board).filter((r) => r.kind === "picture")[2];
    const notes = wall.itemsOf(board).filter((r) => r.kind === "note").map((r) => r.note_id!);
    const arrows = (await wall.drawInk(board, p1.id, { points: [0.1, 0.1], colour: "ink", size: 0.01 }))!;
    const copy = (await wall.copy([p1.id], 40, 40, "drag"))[0];
    expect(copy.path).toBe(p1.path);
    for (const k of wall.inksOf(copy.id)) await wall.erase([k.row.id]);
    const circles = (await wall.drawInk(board, copy.id, { points: [0.8, 0.8], colour: "Rose", size: 0.01 }))!;
    const inA = (await wall.pin(p1.id, notes[0]))!;
    const inB = (await wall.pin(copy.id, notes[1]))!;
    // (A first: the newest row of that file gone, B's, was the one it got before ties were kept.)
    const outA = (await wall.unpin(inA.id, board, 900, 500, 200))!;
    const outB = (await wall.unpin(inB.id, board, 500, 500, 200))!;
    expect(wall.inksOf(outB.id).map((k) => k.row.id)).toEqual([circles.id]);
    expect(wall.inksOf(outA.id).map((k) => k.row.id)).toEqual([arrows.id]);
  });
});

describe("the eraser never reaches ink under a card's edge (audit L3)", () => {
  // (A picture at world 100–500 × 50–250, 400 × 200 file px; a card over x < 300.)
  const a = pic();
  const top = (p: { x: number; y: number }) => (p.x < 300 ? null : p.x <= 500 && p.y >= 50 && p.y <= 250 ? a : null);
  it("a stroke just under the card, within reach of the eraser beside it: kept", () => {
    // (A vertical stroke at file x 0.49 → world 296, under the card; the eraser at 302, reach 9.)
    const s = ink("01U", [0.49, 0.2, 0.49, 0.8]);
    expect(inkNear(s.ink, inkFrame(a), { x: 302, y: 150 }, 9)).not.toBeNull();
    const hit = erasedAlong([a], () => [s], { x: 302, y: 150 }, { x: 302, y: 150 }, 9, () => 1, top);
    expect([...hit]).toEqual([]);
  });
  it("a stroke beside the card, in reach: erased; one under the eraser itself too", () => {
    const s = ink("01V", [0.52, 0.2, 0.52, 0.8]);
    const t = ink("01W", [0.505, 0.2, 0.505, 0.8]);
    expect([...erasedAlong([a], () => [s, t], { x: 306, y: 150 }, { x: 306, y: 150 }, 9, () => 1, top)].sort()).toEqual(["01V", "01W"]);
  });
  it("the ink's nearest edge, not its middle line: a wide stroke whose middle is under the card but whose ink shows beside it is reached", () => {
    // (Size 0.04: 16 px wide, its middle at world 296, its ink to 304.)
    const s: Ink = { ...ink("01X", [0.49, 0.2, 0.49, 0.8]), ink: { on: "01PIC", points: [0.49, 0.2, 0.49, 0.8], colour: "ink", size: 0.04 } };
    const at = inkNear(s.ink, inkFrame(a), { x: 310, y: 150 }, 9)!;
    expect(at.x).toBeCloseTo(304, 5);
    expect([...erasedAlong([a], () => [s], { x: 310, y: 150 }, { x: 310, y: 150 }, 9, () => 1, top)]).toEqual(["01X"]);
  });
});

describe("one rule for the Pencil, its key and the dock (audit L5), and the words said (M5, L8)", () => {
  it("D or the dock's Pencil: the eraser in hand takes the pencil back; the pencil in hand puts it down", () => {
    expect(pickTool("eraser", "pencil")).toBe("pencil");
    expect(pickTool("pencil", "pencil")).toBe("select");
    expect(pickTool("select", "pencil")).toBe("pencil");
    expect(pickTool("eraser", "eraser")).toBe("pencil");
    expect(pickTool("pencil", "eraser")).toBe("eraser");
    expect(pickTool("thread", "thread")).toBe("select");
    expect(pickTool("select", "select")).toBe("select");
  });
  it("the dock's Pencil and the keys ask that rule", async () => {
    const dock = (await import("../components/wall/WallDock.svelte?raw")).default;
    expect(dock).toMatch(/tool === "pencil" \? pickTool\(wallUi\.tool, tool\)/);
    const keys = (await import("./wallKeyRun.ts?raw")).default;
    expect(keys).toMatch(/wallUi\.tool = pickTool\(wallUi\.tool, act\.tool\)/);
  });
  it("strokes erased are said as the eraser says them, in French too; the dock's hint only for a miss after its mount", () => {
    expect(erasedWords(1)).toBe("Stroke erased");
    expect(erasedWords(3)).toBe("Strokes erased");
    expect(fr["Stroke erased"]).toBeTruthy();
    expect(fr["Strokes erased"]).toBe("Traits effacés");
    expect(missToSay(0, 0)).toBe(false);
    expect(missToSay(500, 500)).toBe(false);
    expect(missToSay(900, 500)).toBe(true);
    expect(missToSay(900, 0)).toBe(true);
  });
});

describe("the float's feed keeps nothing but what each float was sent last (audit L6)", () => {
  it("strokes compared as the very strings they are, never kept in a table of every URL seen", async () => {
    const mod = await import("./wallFloat.svelte");
    expect("inkToken" in mod).toBe(false);
    const big = "data:image/svg+xml," + "x".repeat(200_000);
    const feed = (ink: string | null) => ({ kind: "picture", picture: { path: "C:/p.png", ink } }) as unknown as Parameters<typeof mod.feedKey>[0];
    const a = mod.feedKey(feed(big));
    expect(a.key.length).toBeLessThan(200);
    expect(mod.sameFeed(a, mod.feedKey(feed(big)))).toBe(true);
    expect(mod.sameFeed(a, mod.feedKey(feed(big + "y")))).toBe(false);
    expect(mod.sameFeed(a, mod.feedKey(feed(null)))).toBe(false);
    expect(mod.sameFeed(undefined, a)).toBe(false);
  });
});
