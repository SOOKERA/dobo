// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Phase 2's shared ground (W7-0), laid before W7 (a picture's tools), W8 (Float on top) and W9 (the
// pencil) so they never share a file: a picture's look read safely and drawn, a stroke's shape
// read, the store's one step per tool (`setStyle`, its Undo key by key), Alt + drag's copy of a
// picture (a new row, the same file), ink rows kept out of the lists until W9 draws them, the
// Float on top item shown only once W8 gives it a callback, the picture bar's slot, and every new
// word in French with its words back.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { i18n, isKey, tIn, type Key } from "./i18n.svelte";
import { backWords } from "./undoWords";
import { CROP_MIN, INK_POINTS_MAX, INK_SIZE, OPACITY_MIN, cropFrame, cropOf, fileBox, flipCss, inkOf, pictureLook, withStyle } from "./wallStyle";
import type { WallItem } from "./types";

const raw = import.meta.glob<string>(["/src/components/wall/*.svelte", "/src/lib/*.ts"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p] ?? "";

describe("a picture's look, read safely", () => {
  it("as it came in when its style says nothing (or what can't be read)", () => {
    const plain = { flip_x: false, flip_y: false, crop: null, grey: false, opacity: 1 };
    expect(pictureLook({})).toEqual(plain);
    expect(pictureLook(null)).toEqual(plain);
    expect(pictureLook({ flip_x: "yes", grey: 1, opacity: "half", crop: [0, 0, 1, 1] })).toEqual(plain);
    expect(pictureLook({ opacity: Number.NaN }).opacity).toBe(1);
  });

  it("its flips, greys and see-through, the see-through kept between 10 % and all", () => {
    expect(pictureLook({ flip_x: true, flip_y: true, grey: true, opacity: 0.4 })).toEqual({ flip_x: true, flip_y: true, crop: null, grey: true, opacity: 0.4 });
    expect(pictureLook({ opacity: 0 }).opacity).toBe(OPACITY_MIN);
    expect(pictureLook({ opacity: 3 }).opacity).toBe(1);
    expect(flipCss({ flip_x: false, flip_y: false })).toBe("");
    expect(flipCss({ flip_x: true, flip_y: false })).toBe("scale(-1, 1)");
    expect(flipCss({ flip_x: false, flip_y: true })).toBe("scale(1, -1)");
    expect(flipCss({ flip_x: true, flip_y: true })).toBe("scale(-1, -1)");
  });

  it("a crop: a part of the picture (fractions), never nothing, never past its edges; all of it is none", () => {
    expect(cropOf({ x: 0.25, y: 0.1, w: 0.5, h: 0.8 })).toEqual({ x: 0.25, y: 0.1, w: 0.5, h: 0.8 });
    expect(cropOf({ x: 0, y: 0, w: 1, h: 1 })).toBeNull();
    expect(cropOf({ x: 0.5, y: 0, w: 0.6, h: 1 })).toBeNull();
    expect(cropOf({ x: -0.2, y: 0, w: 0.5, h: 0.5 })).toBeNull();
    expect(cropOf({ x: 0, y: 0, w: CROP_MIN / 2, h: 0.5 })).toBeNull();
    expect(cropOf({ x: 0, y: 0, w: 0.5 })).toBeNull();
    expect(cropOf("0 0 1 1")).toBeNull();
    // (A hair past the edge is rounding: the edge.)
    expect(cropOf({ x: 0.5, y: -1e-9, w: 0.5 + 1e-9, h: 0.5 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });

  it("a crop drawn: the file bigger, moved, its box clipping it; the copy picked for the whole file's size", () => {
    expect(cropFrame(null)).toBeNull();
    expect(cropFrame({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 })).toEqual({ left: -50, top: -200, width: 200, height: 400 });
    expect(fileBox({ w: 200, h: 100 }, { x: 0.25, y: 0.5, w: 0.5, h: 0.25 })).toEqual({ w: 400, h: 400 });
    expect(fileBox({ w: 200, h: 100 }, null)).toEqual({ w: 200, h: 100 });
  });

  it("a tool's keys written into a style: null takes a key out, every other key kept", () => {
    const style = { pasted: true, grey: true, later: { a: 1 } };
    expect(withStyle(style, { grey: null, flip_x: true })).toEqual({ pasted: true, later: { a: 1 }, flip_x: true });
    expect(style).toEqual({ pasted: true, grey: true, later: { a: 1 } });
  });
});

describe("a pencil stroke's shape (W9), read safely", () => {
  it("its picture, its points in pairs (at most 2,000) and its colour; anything else is not drawn", () => {
    // (Its width: the usual one when its style has none, or one that can't be read: W9.)
    expect(inkOf({ on: "01PIC", points: [0.1, 0.2, 0.3, 0.4], colour: "ink" })).toEqual({ on: "01PIC", points: [0.1, 0.2, 0.3, 0.4], colour: "ink", size: INK_SIZE });
    expect(inkOf({ on: "01PIC", points: [0.1, 0.2], colour: "ink", size: 0.02 })?.size).toBe(0.02);
    for (const size of [0, -1, 2, "big", Number.NaN]) expect(inkOf({ on: "01PIC", points: [0.1, 0.2], colour: "ink", size })?.size).toBe(INK_SIZE);
    expect(inkOf({ on: "01PIC", points: [0.5, 0.5], colour: "Sky" })).not.toBeNull();
    expect(inkOf({ points: [0, 0], colour: "ink" })).toBeNull();
    expect(inkOf({ on: "01PIC", points: [0, 0, 1], colour: "ink" })).toBeNull();
    expect(inkOf({ on: "01PIC", points: [0, Number.POSITIVE_INFINITY], colour: "ink" })).toBeNull();
    expect(inkOf({ on: "01PIC", points: [], colour: "ink" })).toBeNull();
    expect(inkOf({ on: "01PIC", points: [0, 0], colour: "" })).toBeNull();
    expect(inkOf({ on: "01PIC", points: new Array(INK_POINTS_MAX * 2).fill(0.5), colour: "ink" })).not.toBeNull();
    expect(inkOf({ on: "01PIC", points: new Array(INK_POINTS_MAX * 2 + 2).fill(0.5), colour: "ink" })).toBeNull();
    expect(inkOf(null)).toBeNull();
  });
});

describe("the store: a picture's tools and copies", () => {
  let wall: typeof import("./wall.svelte").wall;
  let s: Awaited<ReturnType<typeof testStore>>;
  let board: string;
  beforeAll(async () => {
    s = await testStore("?wall=sample");
    ({ wall } = await import("./wall.svelte"));
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
  });
  afterEach(() => vi.restoreAllMocks());

  const pictures = () => wall.itemsOf(board).filter((r) => r.kind === "picture");
  const row = (id: string) => wall.byId.get(id)!;
  const inFile = async (id: string) => ((await s.api.loadAll()).wall_items ?? []).find((r) => r.id === id);

  it("each tool is ONE step named by it; Undo and Redo write only the style keys it changed", async () => {
    const pic = pictures()[0];
    expect(await wall.setStyle("flip", [{ id: pic.id, style: { flip_x: true } }])).toBe(true);
    expect(await wall.setStyle("crop", [{ id: pic.id, style: { crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } }, spot: { w: pic.w / 2, h: pic.h / 2 } }])).toBe(true);
    expect(row(pic.id).style).toMatchObject({ flip_x: true, crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } });
    expect([row(pic.id).w, row(pic.id).h]).toEqual([pic.w / 2, pic.h / 2]);
    // (The file's name and any other key stay.)
    expect(row(pic.id).text).toBe(pic.text);
    // The crop undone: its box and its crop back, the flip kept.
    expect(await s.store.history.undo()).toBe("Cropped");
    expect(row(pic.id).style).toEqual({ ...pic.style, flip_x: true });
    expect([row(pic.id).w, row(pic.id).h]).toEqual([pic.w, pic.h]);
    expect((await inFile(pic.id))?.style).toEqual({ ...pic.style, flip_x: true });
    expect(await s.store.history.redo()).toBe("Cropped");
    expect(row(pic.id).style.crop).toEqual({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
    // A key taken out (null) comes back with Undo.
    expect(await wall.setStyle("uncrop", [{ id: pic.id, style: { crop: null }, spot: { w: pic.w, h: pic.h } }])).toBe(true);
    expect("crop" in row(pic.id).style).toBe(false);
    expect(await s.store.history.undo()).toBe("Whole picture back");
    expect(row(pic.id).style.crop).toEqual({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
    for (let i = 0; i < 2; i++) await s.store.history.undo();
    expect(row(pic.id).style).toEqual(pic.style);
  });

  it("the Undo of one key never writes back over another changed since without a step", async () => {
    const pic = pictures()[0];
    await wall.setStyle("grey", [{ id: pic.id, style: { grey: true } }]);
    // (A key written meanwhile, as a newer Dobo's or a float's might be.)
    const saved = await s.api.wallWrite([{ id: pic.id, body: { text: row(pic.id).text, style: { ...row(pic.id).style, later: 7 } } }], []);
    wall.load([...wall.items.filter((r) => r.id !== pic.id), saved.items[0]], wall.links);
    expect(await s.store.history.undo()).toBe("Made grey");
    expect(row(pic.id).style).toEqual({ ...pic.style, later: 7 });
    await s.api.wallWrite([{ id: pic.id, body: { text: pic.text, style: pic.style } }], []);
    wall.load([...wall.items.filter((r) => r.id !== pic.id), { ...row(pic.id), style: pic.style }], wall.links);
  });

  it("each tool's label, every one with its French and its words back", async () => {
    const pic = pictures()[0];
    const tools = [
      ["actual", { spot: { w: pic.w + 1 } }, "Set to actual size"],
      ["rotate", { spot: { rotation: 90 } }, "Rotated"],
      ["flip", { style: { flip_y: true } }, "Flipped"],
      ["crop", { style: { crop: { x: 0, y: 0, w: 0.5, h: 1 } } }, "Cropped"],
      ["uncrop", { style: { crop: null } }, "Whole picture back"],
      ["grey", { style: { grey: true } }, "Made grey"],
      ["colour", { style: { grey: null } }, "Back in colour"],
      ["see-through", { style: { opacity: 0.5 } }, "See-through changed"],
      ["pack", { spot: { x: pic.x + 8 } }, "Packed"],
      ["align", { spot: { y: pic.y + 8 } }, "Aligned"],
      ["reset", { style: { flip_y: null, opacity: null }, spot: { rotation: 0 } }, "Picture reset"],
    ] as const;
    for (const [tool, change, label] of tools) {
      expect(await wall.setStyle(tool, [{ id: pic.id, ...change }]), tool).toBe(true);
    }
    for (const [, , label] of [...tools].reverse()) expect(await s.store.history.undo()).toBe(label);
    expect(row(pic.id)).toMatchObject({ x: pic.x, y: pic.y, w: pic.w, rotation: 0, style: pic.style });
    // Nothing changed: no step.
    expect(await wall.setStyle("grey", [{ id: pic.id, style: {} }])).toBe(false);
    expect(await wall.setStyle("grey", [{ id: "01NOTTHERE0000000000000000", style: { grey: true } }])).toBe(false);
  });

  it("Alt + drag's copy: words, zones and pictures, a picture a new row of the same file, ONE step", async () => {
    const pic = pictures()[0];
    const before = wall.itemsOf(board).length;
    const made = await wall.copy([pic.id], 40, 30, "drag");
    expect(made.length).toBe(1);
    const c = made[0];
    expect(c.id).not.toBe(pic.id);
    expect(c).toMatchObject({ kind: "picture", path: pic.path, sha256: pic.sha256, px_w: pic.px_w, px_h: pic.px_h, text: pic.text, style: pic.style, x: Math.round(pic.x + 40), y: Math.round(pic.y + 30), w: pic.w, h: pic.h });
    // Its ladder is the file's: known at once.
    expect(row(c.id).ladder).toEqual(row(pic.id).ladder);
    expect(row(c.id).z).toBeGreaterThan(Math.max(...wall.itemsOf(board).filter((r) => r.id !== c.id).map((r) => r.z)));
    expect(wall.itemsOf(board).length).toBe(before + 1);
    expect(await inFile(c.id)).toMatchObject({ path: pic.path });
    expect(await s.store.history.undo()).toBe("Copy made");
    expect(wall.byId.has(c.id)).toBe(false);
    expect(await s.store.history.redo()).toBe("Copy made");
    expect(wall.byId.has(c.id)).toBe(true);
    await s.store.history.undo();
    // Ctrl+D's (keys) still copies words and zones alone.
    expect(await wall.copy([pic.id], 40, 30)).toEqual([]);
  });

  it("ink rows (W9) never reach the lists: neither from the file nor from a write (they are the pencil's, by picture)", async () => {
    const pic = pictures()[0];
    const ink: WallItem = { ...pic, id: "01INKROW00000000000000000A", kind: "ink", path: null, sha256: null, px_w: null, px_h: null, text: null, style: { on: pic.id, points: [0, 0, 1, 1], colour: "ink" } };
    wall.load([...wall.items, ink], wall.links);
    expect(wall.byId.has(ink.id)).toBe(false);
    expect(wall.itemsOf(board).some((r) => r.kind === "ink")).toBe(false);
    expect(wall.inksOf(pic.id).map((k) => k.row.id)).toEqual([ink.id]);
    const write = s.api.wallWrite.bind(s.api);
    vi.spyOn(s.api, "wallWrite").mockImplementationOnce(async (items, links) => {
      const saved = await write(items, links);
      return { ...saved, items: [...saved.items, ink] };
    });
    await wall.setStyle("grey", [{ id: pic.id, style: { grey: true } }]);
    expect(wall.byId.has(ink.id)).toBe(false);
    await s.store.history.undo();
  });
});

describe("Float on top (W8): offered only once built", () => {
  it("no callback without a toggle (W8 sets one); then for pictures and zones alone", async () => {
    const { wallFloat, floatFor, floatable } = await import("./wallFloat.svelte");
    const row = (kind: WallItem["kind"]) => ({ id: "x", kind }) as WallItem;
    // (W8 built: offered from the start.)
    const built = wallFloat.toggle;
    expect(built).toBeTypeOf("function");
    wallFloat.toggle = null;
    expect(floatFor(row("picture"))).toBeUndefined();
    const seen: string[] = [];
    wallFloat.toggle = (r) => void seen.push(r.kind);
    for (const k of ["picture", "zone"] as const) floatFor(row(k))!();
    for (const k of ["note", "words", "ink"] as const) expect(floatFor(row(k)), k).toBeUndefined();
    expect(floatFor(undefined)).toBeUndefined();
    expect(seen).toEqual(["picture", "zone"]);
    expect([floatable(row("picture")), floatable(row("note"))]).toEqual([true, false]);
    wallFloat.toggle = built;
  });

  it("the menus of a picture and a zone show the item only with a callback; the Wall hands it over", () => {
    const menu = src("/src/components/wall/WallThingMenu.svelte");
    expect(menu).toMatch(/\{#snippet float\(\)\}\s*\{#if onFloat\}/);
    expect(menu).toMatch(/floating \? t\("Stop floating"\) : t\("Float on top"\)/);
    // (On a picture's first page, and a zone's; never words'.)
    expect(menu.match(/\{@render float\(\)\}/g)?.length).toBe(2);
    expect(menu).toMatch(/\{#if zone\}\{@render float\(\)\}\{\/if\}/);
    const view = src("/src/components/wall/WallView.svelte");
    expect(view).toMatch(/<WallThingMenu [^\n]*onFloat=\{floatFor\(r\)\} floating=\{wallFloat\.floating\.has\(r\.id\)\}/);
    // (And the picture bar, for the one picture selected: W7.)
    expect(view).toMatch(/onFloat=\{barPics\.length === 1 \? floatFor\(barPics\[0\]\) : undefined\}/);
  });
});

describe("the picture bar (W7; W7-0 laid its slot)", () => {
  it("drawn by the Wall over the stage at 100 %, never inside a picture (under the zoom, under a card)", () => {
    const pic = src("/src/components/wall/WallPicture.svelte");
    expect(pic).not.toMatch(/barShows|<PictureBar/);
    for (const p of ["alone = false", "floating = false"]) expect(pic).not.toContain(p);
    const view = src("/src/components/wall/WallView.svelte");
    expect(view).toMatch(/<div class="pic-bar"[^\n]*data-wall-bar/);
    expect(view).not.toMatch(/alone=\{selected\.size === 1\}/);
  });

  it("its look drawn: the picture alone flipped, cropped, grey and see-through; its copy picked for the whole file", () => {
    const pic = src("/src/components/wall/WallPicture.svelte");
    expect(pic).toMatch(/<div class="shot" class:cropped=\{!!frame\} class:grey=\{look\.grey\} style:transform=\{flip \|\| null\} style:opacity=/);
    expect(pic).toMatch(/pictureShows\(\{ \.\.\.row, \.\.\.fileBox\(sized, look\.crop\) \}/);
    // (The picture alone: its pencil strokes, W9, keep their colours.)
    expect(pic).toMatch(/\.shot\.grey img:not\(\.ink-img\) \{\s*filter: grayscale\(1\);/);
    // (The outline and its handles stay outside the look, never flipped nor see-through: the
    // Wall's, above the rest, turned with it. W7.)
    expect(pic).not.toContain("<WallSelection");
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/<div class="sel-turn"[^\n]*>\s*<WallSelection zoom=\{cam\.zoom\} corners/);
  });
});

describe("phase 2's words", () => {
  it("every Undo label laid down has its French and its own words back, both ways, in both languages", () => {
    const labels: Key[] = ["Set to actual size", "Rotated", "Flipped", "Cropped", "Whole picture back", "Made grey", "Back in colour", "See-through changed", "Packed", "Aligned", "Picture reset", "Copy made", "Stroke drawn", "Stroke erased", "Strokes erased"];
    for (const label of labels) {
      expect(isKey(label), label).toBe(true);
      expect(tIn("fr", label), label).not.toBe(label);
      for (const way of [0, 1] as const) {
        i18n.choice = "en";
        const en = backWords(label, way);
        i18n.choice = "fr";
        const fr = backWords(label, way);
        expect(en, label).not.toMatch(/^(Undone|Redone)/);
        expect(fr, label).not.toMatch(/^(Annulé|Rétabli)/);
        expect(fr, label).not.toBe(en);
      }
    }
    i18n.choice = "en";
  });

  it("French as French writes it: « » round a name, the spaces t() adds", () => {
    // (Each space t() adds is a no-break or thin one: read here as plain.)
    const fr = (k: Key, p: Record<string, string | number>) => tIn("fr", k, p).replace(/[\u00a0\u202f]/g, " ");
    expect(fr("Cropped “{name}”. The original is kept", { name: "Hallway" })).toBe("Image « Hallway » rognée. L’original est conservé");
    expect(fr("See-through: {n}%", { n: 40 })).toBe("Transparence : 40 %");
    expect(fr("{n} strokes", { n: 1 })).toBe("1 trait");
    expect(fr("{n} strokes", { n: 2 })).toBe("2 traits");
    expect(tIn("en", "{n} strokes", { n: 1 })).toBe("1 stroke");
  });
});
