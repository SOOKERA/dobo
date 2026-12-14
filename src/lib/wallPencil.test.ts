// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The pencil on pictures (W9): a stroke's points between the world and its picture's own frame
// (through its turn, flips and crop), simplified and drawn, found under the eraser; the store's
// steps (a stroke drawn, strokes erased, a picture taken off with its strokes, a copy with them);
// the keys, the dock, the words in French with their words back.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { i18n, isKey, tIn, type Key } from "./i18n.svelte";
import { backWords } from "./undoWords";
import { INK_POINTS_MAX, INK_SIZE } from "./wallStyle";
import { wallAct, type WallKeyCtx } from "./wallKeys";
import {
  INK_HEX,
  PENCIL_COLOURS,
  drawnFile,
  erasedAlong,
  fromInk,
  inkColour,
  inkFrame,
  inkImage,
  inkPath,
  inkSize,
  inksOf,
  keptPoints,
  onPicture,
  pictureAt,
  simplify,
  toInk,
  touches,
  traceStroke,
  type Ink,
} from "./wallPencil";
import type { WallItem } from "./types";

const raw = import.meta.glob<string>(["/src/components/wall/*.svelte", "/src/components/Settings.svelte", "/src/lib/*.ts"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p] ?? "";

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
const near = (a: { x: number; y: number }, b: { x: number; y: number }, d = 1e-9) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
  void d;
};
const inkRow = (id: string, on: string, points: number[], over: Record<string, unknown> = {}): WallItem => ({ ...pic(), id, kind: "ink", path: null, style: { on, points, colour: "ink", size: 0.01, ...over } });

describe("a stroke's points: the world and its picture's own frame", () => {
  it("upright and plain: a fraction of the box", () => {
    const f = inkFrame(pic());
    near(toInk(f, { x: 100, y: 50 }), { x: 0, y: 0 });
    near(toInk(f, { x: 300, y: 150 }), { x: 0.5, y: 0.5 });
    near(toInk(f, { x: 500, y: 250 }), { x: 1, y: 1 });
  });

  it("through its flips, crop and turn, both ways, the same point back", () => {
    for (const rotation of [0, 90, -90, 180, 37]) {
      for (const [flip_x, flip_y] of [[false, false], [true, false], [false, true], [true, true]]) {
        const f = inkFrame(pic({ rotation, style: { flip_x, flip_y, crop: { x: 0.2, y: 0.1, w: 0.5, h: 0.6 } } }));
        for (const q of [{ x: 0.2, y: 0.1 }, { x: 0.45, y: 0.4 }, { x: 0.7, y: 0.7 }, { x: 0.9, y: 0.05 }]) near(toInk(f, fromInk(f, q)), q);
        for (const p of [{ x: 120, y: 80 }, { x: 333, y: 170 }]) near(fromInk(f, toInk(f, p)), p);
      }
    }
  });

  it("flipped left to right, the box's left edge shows the crop's right edge; cropped, the box shows the crop", () => {
    const f = inkFrame(pic({ style: { flip_x: true, crop: { x: 0.2, y: 0.1, w: 0.5, h: 0.6 } } }));
    near(toInk(f, { x: 100, y: 50 }), { x: 0.7, y: 0.1 });
    near(toInk(f, { x: 500, y: 250 }), { x: 0.2, y: 0.7 });
    expect(drawnFile(f)).toEqual({ w: 800, h: 200 / 0.6 });
  });

  it("turned a quarter: its top-left is at the turned box's top-right", () => {
    // (400 × 200 about its middle (300, 150), a quarter turn clockwise: its top-left goes to
    // (400, -50).)
    const f = inkFrame(pic({ rotation: 90 }));
    near(fromInk(f, { x: 0, y: 0 }), { x: 400, y: -50 });
    expect(onPicture(f, { x: 395, y: 0 })).toBe(true);
    // (Inside the upright box, outside the turned one.)
    expect(onPicture(f, { x: 120, y: 60 })).toBe(false);
    expect(onPicture(f, { x: 120, y: 60 }, 200)).toBe(true);
  });

  it("its width kept as a part of the file's width as drawn, for a width on screen", () => {
    const f = inkFrame(pic());
    expect(inkSize(f, 1, 4)).toBeCloseTo(4 / 400);
    expect(inkSize(f, 2, 4)).toBeCloseTo(2 / 400);
    // (Cropped to half its width: the file is drawn twice as wide.)
    expect(inkSize(inkFrame(pic({ style: { crop: { x: 0, y: 0, w: 0.5, h: 1 } } })), 1, 4)).toBeCloseTo(4 / 800);
    expect(inkSize(f, 0.0001, 4)).toBe(1);
  });
});

describe("a stroke simplified and drawn", () => {
  it("a straight line keeps its two ends; a corner stays; the ends are never lost", () => {
    const line = Array.from({ length: 50 }, (_, i) => [i / 49, 0.5]).flat();
    expect(simplify(line, 0.001)).toEqual([0, 0.5, 1, 0.5]);
    const corner = [...Array.from({ length: 20 }, (_, i) => [i / 19, 0]).flat(), ...Array.from({ length: 20 }, (_, i) => [1, (i + 1) / 20]).flat()];
    const s = simplify(corner, 0.001);
    expect(s.slice(0, 2)).toEqual([0, 0]);
    expect(s.slice(-2)).toEqual([1, 1]);
    expect(s).toContain(1);
    expect(s.length).toBe(6);
    // (Measured in the file as drawn: a wiggle of 0.004 is 2 px on a 500 px tall picture, kept,
    // and nothing on a 50 px one.)
    const wiggle = [0, 0, 0.5, 0.004, 1, 0];
    expect(simplify(wiggle, 1, 100, 500).length).toBe(6);
    expect(simplify(wiggle, 1, 100, 50).length).toBe(4);
  });

  it("at most 2,000 points, however long the stroke; tidied small", () => {
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const long = Array.from({ length: 9000 }, () => [r(), r()]).flat();
    const kept = keptPoints(long, 0.0001, 1000, 1000);
    expect(kept.length / 2).toBeLessThanOrEqual(INK_POINTS_MAX);
    expect(kept.slice(0, 2)).toEqual([Math.round(long[0] * 1e5) / 1e5, Math.round(long[1] * 1e5) / 1e5]);
    expect(kept.every((v) => Math.round(v * 1e5) / 1e5 === v)).toBe(true);
    expect(keptPoints([0.3, 0.3], 0.01)).toEqual([0.3, 0.3]);
  });

  it("its path: a dot, a line, curves through the middles; its y by the file's shape", () => {
    expect(inkPath([0.5, 0.5], 0.5)).toBe("M500 250L500 250");
    expect(inkPath([0, 0, 1, 1], 1)).toBe("M0 0L1000 1000");
    const three = [0, 0, 0.5, 0.5, 1, 0];
    expect(inkPath(three, 1)).toBe("M0 0Q500 500 750 250L1000 0");
    expect(inkPath(three, 2)).toBe("M0 0Q500 1000 750 500L1000 0");
    // (The same stroke and shape: the very same path, made once.)
    expect(inkPath(three, 1)).toBe(inkPath(three, 1));
  });

  it("a picture's strokes, resting, as one SVG picture of their own: each path, its colour and width; made once", () => {
    const list: Ink[] = inksOf([inkRow("01A", "01PIC", [0, 0, 0.5, 0.5, 1, 0], { colour: "Sky", size: 0.004 }), inkRow("01B", "01PIC", [0.5, 0.5])]);
    const url = inkImage(list, 0.5);
    expect(url.startsWith("data:image/svg+xml,")).toBe(true);
    const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
    expect(svg).toContain('viewBox="0 0 1000 500" preserveAspectRatio="none"');
    expect(svg).toContain(`<path d="${inkPath([0, 0, 0.5, 0.5, 1, 0], 0.5)}" fill="none" stroke="#5D8BC2" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);
    expect(svg.match(/<path /g)?.length).toBe(2);
    expect(svg).toContain(`stroke="${INK_HEX}" stroke-width="10"`);
    expect(inkImage(list, 0.5)).toBe(url);
    expect(inkImage(list, 1)).not.toBe(url);
  });

  it("the live stroke traced the same way on its canvas", () => {
    const calls: string[] = [];
    const c = { moveTo: (x: number, y: number) => calls.push(`M${x} ${y}`), lineTo: (x: number, y: number) => calls.push(`L${x} ${y}`), quadraticCurveTo: (a: number, b: number, x: number, y: number) => calls.push(`Q${a} ${b} ${x} ${y}`) };
    traceStroke(c, [
      { x: 0, y: 0 },
      { x: 500, y: 500 },
      { x: 1000, y: 0 },
    ]);
    expect(calls.join("")).toBe("M0 0Q500 500 750 250L1000 0");
  });

  it("its colours: ink, then the notes' nine; a colour this Dobo doesn't know is ink", () => {
    expect(PENCIL_COLOURS).toEqual(["ink", "Butter", "Sage", "Rose", "Sky", "Lilac", "Peach", "Ocean", "Sand", "Stone"]);
    expect(inkColour("ink")).toBe(INK_HEX);
    expect(inkColour("Sky")).toBe("#5D8BC2");
    expect(inkColour("Paper")).toBe(INK_HEX);
    expect(inkColour("later")).toBe(INK_HEX);
  });

  it("strokes read from rows: one whose style can't be read is left out", () => {
    const ok = inkRow("01A", "01PIC", [0.1, 0.1]);
    const odd = { ...inkRow("01B", "01PIC", [0.1]) };
    expect(inksOf([ok, odd]).map((k) => k.row.id)).toEqual(["01A"]);
  });
});

describe("the eraser finds whole strokes", () => {
  const f = inkFrame(pic());
  const stroke = (points: number[], size = 0.01) => ({ on: "01PIC", points, colour: "ink", size });

  it("near it (its own width counted), never far, never where the picture doesn't show", () => {
    // (From (0.1, 0.5) to (0.9, 0.5): world y 150, x 140 to 460; 4 px wide.)
    const s = stroke([0.1, 0.5, 0.9, 0.5]);
    expect(touches(s, f, { x: 300, y: 150 }, 1)).toBe(true);
    expect(touches(s, f, { x: 300, y: 154.5 }, 3)).toBe(true);
    expect(touches(s, f, { x: 300, y: 160 }, 3)).toBe(false);
    expect(touches(s, f, { x: 470, y: 150 }, 3)).toBe(false);
    // (A dot.)
    expect(touches(stroke([0.5, 0.5]), f, { x: 302, y: 150 }, 3)).toBe(true);
    // (Cropped to its left half: the stroke's right half is hidden, and never erased there.)
    const cropped = inkFrame(pic({ w: 200, style: { crop: { x: 0, y: 0, w: 0.5, h: 1 } } }));
    expect(touches(s, cropped, { x: 150, y: 150 }, 3)).toBe(true);
    expect(touches(s, cropped, { x: 340, y: 150 }, 3)).toBe(false);
  });

  it("on a turned picture, where it shows", () => {
    const t = inkFrame(pic({ rotation: 90 }));
    const s = stroke([0.1, 0.5, 0.9, 0.5]);
    const mid = fromInk(t, { x: 0.5, y: 0.5 });
    expect(touches(s, t, mid, 2)).toBe(true);
    expect(touches(s, t, fromInk(t, { x: 0.3, y: 0.5 }), 2)).toBe(true);
    expect(touches(s, t, fromInk(t, { x: 0.3, y: 0.9 }), 2)).toBe(false);
  });

  it("the picture on top where it passes: a stroke under another picture is never reached through it", () => {
    const a = pic();
    const b = pic({ id: "01TOP", x: 300, y: 50, w: 400, h: 200 });
    const rank = (id: string) => (id === "01TOP" ? 2 : 1);
    expect(pictureAt([a, b], { x: 350, y: 150 }, rank)?.id).toBe("01TOP");
    expect(pictureAt([a, b], { x: 150, y: 150 }, rank)?.id).toBe("01PIC");
    expect(pictureAt([a, b], { x: 50, y: 150 }, rank)).toBeNull();
    const strokes = new Map<string, Ink[]>([
      [
        "01PIC",
        [
          { row: inkRow("01S1", "01PIC", [0.1, 0.5, 0.3, 0.5]), ink: stroke([0.1, 0.5, 0.3, 0.5]) },
          { row: inkRow("01S2", "01PIC", [0.8, 0.5, 0.9, 0.5]), ink: stroke([0.8, 0.5, 0.9, 0.5]) },
        ],
      ],
    ]);
    // (A drag along y 150 from x 120 to 480: the first stroke, then the second under 01TOP.)
    const hit = erasedAlong([a, b], (id) => strokes.get(id), { x: 120, y: 150 }, { x: 480, y: 150 }, 3, rank);
    expect([...hit]).toEqual(["01S1"]);
    // (01TOP sent to the back: the second is reached.)
    const both = erasedAlong([a, b], (id) => strokes.get(id), { x: 120, y: 150 }, { x: 480, y: 150 }, 3, (id) => (id === "01TOP" ? 0 : 1));
    expect([...both].sort()).toEqual(["01S1", "01S2"]);
  });
});

describe("the store: strokes drawn, erased, and going with their picture", () => {
  let wall: typeof import("./wall.svelte").wall;
  let s: Awaited<ReturnType<typeof testStore>>;
  let board: string;
  beforeAll(async () => {
    s = await testStore("?wall=sample");
    ({ wall } = await import("./wall.svelte"));
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id);
  });
  afterEach(() => vi.restoreAllMocks());
  // (Its pictures, last first: none has a stroke yet.)
  const pictures = () => wall.itemsOf(board).filter((r) => r.kind === "picture").reverse();
  const inFile = async (id: string) => ((await s.api.loadAll()).wall_items ?? []).find((r) => r.id === id);

  it("a stroke drawn is its own row, kept apart from the rest: ONE step, its Undo and Redo", async () => {
    const p = pictures()[0];
    const items = wall.items;
    const r = await wall.drawInk(board, p.id, { points: [0.1, 0.1, 0.4, 0.3], colour: "Sky", size: 0.008 });
    expect(r?.kind).toBe("ink");
    expect(r?.style).toEqual({ on: p.id, points: [0.1, 0.1, 0.4, 0.3], colour: "Sky", size: 0.008 });
    // (The Wall's own rows untouched: nothing of it is drawn again.)
    expect(wall.items).toBe(items);
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([r!.id]);
    expect(await s.store.history.undo()).toBe("Stroke drawn");
    expect(wall.inksOf(p.id)).toEqual([]);
    expect((await inFile(r!.id))).toBeUndefined();
    expect(await s.store.history.redo()).toBe("Stroke drawn");
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([r!.id]);
    await s.store.history.undo();
  });

  it("only on a live picture of that wall, never while the walls can't be read", async () => {
    const p = pictures()[0];
    expect(await wall.drawInk(board, "nope", { points: [0.1, 0.1], colour: "ink", size: 0.01 })).toBeNull();
    expect(await wall.drawInk("main:work", p.id, { points: [0.1, 0.1], colour: "ink", size: 0.01 })).toBeNull();
    expect(await wall.drawInk(board, p.id, { points: [], colour: "ink", size: 0.01 })).toBeNull();
  });

  it("the eraser: strokes erased together, ONE step, named by how many; Undo puts them back", async () => {
    const p = pictures()[0];
    const a = (await wall.drawInk(board, p.id, { points: [0.1, 0.1], colour: "ink", size: 0.01 }))!;
    const b = (await wall.drawInk(board, p.id, { points: [0.2, 0.2], colour: "Rose", size: 0.01 }))!;
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([a.id, b.id]);
    expect(await wall.erase([a.id, b.id, a.id, "nope"])).toBe(true);
    expect(wall.inksOf(p.id)).toEqual([]);
    expect(await s.store.history.undo()).toBe("Strokes erased");
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([a.id, b.id]);
    expect(await wall.erase([b.id])).toBe(true);
    expect(await s.store.history.undo()).toBe("Stroke erased");
    expect(await wall.erase(["nope"])).toBe(false);
    for (let i = 0; i < 2; i++) await s.store.history.undo();
    expect(wall.inksOf(p.id)).toEqual([]);
  });

  it("a picture taken off its wall takes its strokes, and its Undo brings them back", async () => {
    const p = pictures()[1];
    const a = (await wall.drawInk(board, p.id, { points: [0.5, 0.5], colour: "ink", size: 0.01 }))!;
    expect(await wall.remove([p.id])).toBe(true);
    expect(wall.inksOf(p.id)).toEqual([]);
    expect((await inFile(a.id))).toBeUndefined();
    expect(await s.store.history.undo()).toBe("Removed from the wall");
    expect(wall.byId.has(p.id)).toBe(true);
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([a.id]);
    await s.store.history.undo();
  });

  it("Alt + drag's copy brings its strokes onto the copy, in the same step; the copies answered are the pictures", async () => {
    const p = pictures()[2];
    const a = (await wall.drawInk(board, p.id, { points: [0.1, 0.2, 0.3, 0.4], colour: "Sage", size: 0.02 }))!;
    const made = await wall.copy([p.id], 40, 30, "drag");
    expect(made.map((r) => r.kind)).toEqual(["picture"]);
    const copied = wall.inksOf(made[0].id);
    expect(copied.length).toBe(1);
    expect(copied[0].row.id).not.toBe(a.id);
    expect(copied[0].ink).toMatchObject({ on: made[0].id, points: [0.1, 0.2, 0.3, 0.4], colour: "Sage", size: 0.02 });
    expect(await s.store.history.undo()).toBe("Copy made");
    expect(wall.inksOf(made[0].id)).toEqual([]);
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([a.id]);
    await s.store.history.undo();
  });

  it("a picture floating on top shows its strokes as the Wall does resting (W8's feed)", async () => {
    const p = pictures()[0];
    const { feedNow } = await import("./wallFloat.svelte");
    expect(feedNow(p.id).picture?.ink).toBeUndefined();
    await wall.drawInk(board, p.id, { points: [0.2, 0.2, 0.8, 0.8], colour: "Sky", size: 0.01 });
    const ink = feedNow(p.id).picture?.ink ?? "";
    expect(ink).toBe(inkImage(wall.inksOf(p.id), p.h / p.w));
    expect(decodeURIComponent(ink)).toContain('stroke="#5D8BC2"');
    await s.store.history.undo();
    expect(feedNow(p.id).picture?.ink).toBeUndefined();
  });

  it("read again from the file: the strokes by picture, a stroke of a gone picture never drawn", async () => {
    const p = pictures()[0];
    const a = (await wall.drawInk(board, p.id, { points: [0.5, 0.5], colour: "ink", size: 0.01 }))!;
    const all = await s.api.loadAll();
    wall.load(all.wall_items, all.wall_links);
    expect(wall.inksOf(p.id).map((k) => k.row.id)).toEqual([a.id]);
    await s.store.history.undo();
  });
});

describe("the pencil's keys, dock, menu and words", () => {
  const ctx: WallKeyCtx = { typing: false, where: "wall", line: false, focus: false, selected: 0, thread: false, picked: false, tool: "select", layers: 0 };
  const key = (k: string, code: string, over: Partial<KeyboardEvent> = {}) => ({ key: k, code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...over });

  it("D the pencil, E its eraser, on any keyboard; never while typing, never held", () => {
    expect(wallAct(key("d", "KeyD"), ctx)).toEqual({ do: "tool", tool: "pencil" });
    expect(wallAct(key("e", "KeyE"), ctx)).toEqual({ do: "tool", tool: "eraser" });
    // (A Cyrillic layout's D and E keys.)
    expect(wallAct(key("в", "KeyD"), ctx)).toEqual({ do: "tool", tool: "pencil" });
    expect(wallAct(key("у", "KeyE"), ctx)).toEqual({ do: "tool", tool: "eraser" });
    expect(wallAct(key("d", "KeyD"), { ...ctx, typing: true })).toBeNull();
    expect(wallAct({ ...key("d", "KeyD"), repeat: true }, ctx)).toEqual({ do: "held" });
    // (Esc puts it down, as any tool.)
    expect(wallAct(key("Escape", "Escape"), { ...ctx, tool: "pencil" })).toEqual({ do: "esc", step: "tool" });
    expect(wallAct(key("Escape", "Escape"), { ...ctx, tool: "eraser" })).toEqual({ do: "esc", step: "tool" });
    // (Ctrl+D still copies; Ctrl+E is nothing of the Wall's.)
    expect(wallAct(key("d", "KeyD", { ctrlKey: true }), ctx)).toEqual({ do: "copy" });
  });

  it("the dock: the pencil named, its key; its tray: the colours as a radio group, the eraser named", () => {
    const dock = src("/src/components/wall/WallDock.svelte");
    expect(dock).toContain('{ icon: "pencil", label: "Pencil", tool: "pencil", keys: "D" }');
    expect(dock).toMatch(/role="radiogroup" aria-label=\{t\("Pencil colour"\)\}/);
    expect(dock).toMatch(/aria-label=\{t\("Eraser"\)\} aria-pressed=\{wallUi\.tool === "eraser"\}/);
    expect(dock).toContain('data-tip-keys="E"');
    expect(dock).toContain('t("The pencil draws on pictures")');
    // (Not wide-only: the short dock has it too.)
    expect(dock).not.toMatch(/label: "Pencil"[^}]*wide: true/);
  });

  it("Settings' keys name them; a picture's menu erases its strokes (the keyboard's way)", () => {
    expect(src("/src/components/Settings.svelte")).toContain('["D · E", "the pencil, to draw on pictures · its eraser"]');
    const menu = src("/src/components/wall/WallThingMenu.svelte");
    expect(menu).toMatch(/\{#if strokes > 0\}\s*<button class="item" onclick=\{run\(onErase\)\}><span>\{t\("Erase its strokes"\)\}/);
    // (Said as the eraser says it: W9 fix round, audit M5; the browser checks hear it.)
    expect(src("/src/components/wall/WallView.svelte")).toContain("onErase={() => eraseAll(menuThing)}");
  });

  it("the live stroke on its own canvas, written once let go; never a side effect at mount", () => {
    const p = src("/src/components/wall/WallPencil.svelte");
    expect(p).toContain("wall.drawInk(board, row.id, { points, colour, size: inkSize(frame, s.zoom) })");
    expect(p.match(/wall\.drawInk\(/g)?.length).toBe(1);
    expect(p).toMatch(/<canvas class="ink-live"/);
    // (Mounted only on the Wall showing, with the pencil or eraser in hand.)
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/\{#if mine && stage && penciling\(wallUi\.tool\)\}\s*<!--[\s\S]*?-->\s*<WallPencil/);
  });

  it("every word in French, and the steps' words back", () => {
    const words: Key[] = ["Pencil", "Eraser", "Draw on a picture", "The pencil draws on pictures", "Click or drag over a stroke to erase it", "Pencil colour", "Erase its strokes", "the pencil, to draw on pictures · its eraser", "Ink"];
    for (const w of words) {
      expect(isKey(w), w).toBe(true);
      expect(tIn("fr", w), w).not.toBe(w);
    }
    expect(tIn("fr", "Erase its strokes")).toBe("Effacer ses traits");
    for (const step of ["Stroke drawn", "Stroke erased", "Strokes erased"] as Key[]) {
      expect(tIn("fr", step)).not.toBe(step);
      for (const way of [0, 1] as const) expect(backWords(step, way), step).not.toMatch(/^(Undone|Redone)/);
    }
    void i18n;
    void INK_SIZE;
  });
});
