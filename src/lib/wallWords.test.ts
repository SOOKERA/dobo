// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2a over the preview's mock (?boards=sample&wall=sample: "Chanel VR" and its wall):
// words typed in place end as they should (new and empty: nothing, no step; emptied: removed, a
// step), zones named in place, pasted text (a link stays its words, nothing fetched), a zone and
// what it holds moved as ONE step, Delete on words and zones, the Wall's keys for them, Search's
// hits and the way to them, each with its words in French.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { backWords } from "./undoWords";
import { i18n, t } from "./i18n.svelte";
import { carried, inside, wallHits } from "./wallLoose";
import type { WallItem } from "./types";

let wall: typeof import("./wall.svelte").wall;
let ui: typeof import("./wallUi.svelte").wallUi;
let trip: typeof import("./wallTrip.svelte");
let wallKey: typeof import("./wallKeyRun").wallKey;
let s: Awaited<ReturnType<typeof testStore>>;
let board: string;
beforeAll(async () => {
  s = await testStore("?boards=sample&wall=sample");
  ({ wall } = await import("./wall.svelte"));
  ({ wallUi: ui } = await import("./wallUi.svelte"));
  trip = await import("./wallTrip.svelte");
  ({ wallKey } = await import("./wallKeyRun"));
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  i18n.choice = "en";
  ui.on = null;
  ui.hands = null;
  ui.seek = null;
  ui.pick = () => {};
});

const undo = () => s.store.history.undo();
const redo = () => s.store.history.redo();
const row = (id: string) => wall.byId.get(id);
const on = (k: WallItem["kind"]) => wall.itemsOf(board).filter((r) => r.kind === k);
const saved = async () => (await s.api.loadAll()).wall_items ?? [];
const spot = (x: number, y: number, w = 0, h = 0) => ({ x, y, w, h, rotation: 0 });
const NEW = { id: null, text: "", style: {} };
const plain = { kind: "plain", size: "M" };
/** The history's depth now (each step one). */
const depth = () => (s.store.history as unknown as { past: unknown[] }).past.length;

describe("words typed in place: their lifecycle", () => {
  it("new words left empty leave nothing: no row, no write, no step", async () => {
    const write = vi.spyOn(s.api, "wallWrite");
    const was = depth();
    expect(await wall.endWords(board, NEW, spot(40, 900), "  \n  ", plain)).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expect(depth()).toBe(was);
  });

  it("new words with words: ONE step (Words added), Undo takes them off, Redo puts them back", async () => {
    const was = depth();
    const r = (await wall.endWords(board, NEW, spot(40, 900), "\nMoodboard\n\nlater  ", { kind: "heading", size: "L" }))!;
    expect([r.text, r.style, r.w, r.h]).toEqual(["Moodboard\n\nlater", { kind: "heading", size: "L" }, 0, 0]);
    expect(depth()).toBe(was + 1);
    expect(await undo()).toBe("Words added");
    expect(row(r.id)).toBeUndefined();
    expect(await redo()).toBe("Words added");
    expect(row(r.id)!.text).toBe("Moodboard\n\nlater");
  });

  it("words there changed (their text, or only their kind): Words changed, the rest of their style kept", async () => {
    const r = (await wall.add({ board, kind: "words", spot: spot(40, 980, 300), body: { text: "Plan", style: { ...plain, future: 1 } } }))!;
    await wall.endWords(board, { id: r.id, text: "Plan", style: r.style }, spot(r.x, r.y, r.w), "Plan B", r.style);
    expect(row(r.id)!.text).toBe("Plan B");
    await wall.endWords(board, { id: r.id, text: "Plan B", style: r.style }, spot(r.x, r.y, r.w), "Plan B", { ...r.style, kind: "note" });
    expect(row(r.id)!.style).toEqual({ kind: "note", size: "M", future: 1 });
    expect(await undo()).toBe("Words changed");
    expect(row(r.id)!.style).toEqual({ ...plain, future: 1 });
    expect(await undo()).toBe("Words changed");
    expect(row(r.id)!.text).toBe("Plan");
    // (As they were: nothing written, no step.)
    const was = depth();
    await wall.endWords(board, { id: r.id, text: "Plan", style: row(r.id)!.style }, spot(r.x, r.y, r.w), "Plan", row(r.id)!.style);
    expect(depth()).toBe(was);
  });

  it("words there emptied are removed, a step: Undo brings them back with their words", async () => {
    const r = (await wall.add({ board, kind: "words", spot: spot(40, 1060, 300), body: { text: "Keep me", style: plain } }))!;
    expect(await wall.endWords(board, { id: r.id, text: "Keep me", style: plain }, spot(r.x, r.y), "", plain)).toBeNull();
    expect(row(r.id)).toBeUndefined();
    expect((await saved()).some((x) => x.id === r.id)).toBe(false);
    expect(await undo()).toBe("Removed from the wall");
    expect(row(r.id)!.text).toBe("Keep me");
  });
});

describe("zones named in place", () => {
  it("a new zone is ONE step (Zone added), named or not; renamed or recoloured: Zone changed", async () => {
    const z = (await wall.endZone(board, NEW, spot(0, 1200, 480, 320), "  Later\n", { colour: "Sky" }))!;
    expect([z.text, z.style, z.w, z.h]).toEqual(["Later", { colour: "Sky" }, 480, 320]);
    const unnamed = (await wall.endZone(board, NEW, spot(600, 1200, 300, 200), "", { colour: "Sand" }))!;
    expect(unnamed.text).toBe("");
    expect(await undo()).toBe("Zone added");
    expect(row(unnamed.id)).toBeUndefined();
    await wall.endZone(board, { id: z.id, text: "Later", style: z.style }, spot(z.x, z.y, z.w, z.h), "Later on", { colour: "Rose" });
    expect([row(z.id)!.text, row(z.id)!.style]).toEqual(["Later on", { colour: "Rose" }]);
    expect(await undo()).toBe("Zone changed");
    expect([row(z.id)!.text, row(z.id)!.style]).toEqual(["Later", { colour: "Sky" }]);
    expect(await undo()).toBe("Zone added");
  });
});

describe("pasted text", () => {
  it("becomes plain words centred on the view's middle, ONE step; a link stays its words and nothing is fetched", async () => {
    const fetch = vi.fn();
    const had = globalThis.fetch;
    globalThis.fetch = fetch;
    const write = vi.spyOn(s.api, "wallWrite");
    const pictures = [vi.spyOn(s.api, "wallSavePicture"), vi.spyOn(s.api, "wallAddPictureFile"), vi.spyOn(s.api, "wallThumb")];
    const url = "https://example.com/brief?x=1";
    const r = (await wall.pasteWords(board, url, { x: 500, y: 500 }))!;
    expect([r.text, r.style]).toEqual([url, plain]);
    expect(Math.abs(r.x + 1 - 500)).toBeLessThan(300);
    expect(write).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
    for (const p of pictures) expect(p).not.toHaveBeenCalled();
    expect(await undo()).toBe("Words added");
    expect(await wall.pasteWords(board, "   ", { x: 0, y: 0 })).toBeNull();
    globalThis.fetch = had;
  });
});

describe("a zone and what it holds", () => {
  it("the sample's zone holds its 7 pictures; moved with them, ONE step, its Undo puts all back", async () => {
    const zone = on("zone").find((r) => r.text === "References")!;
    const pics = on("picture");
    const held = inside(zone, pics.map((p) => ({ id: p.id, box: p })));
    expect(held.length).toBe(7);
    const moving = carried(new Set([zone.id]), [{ id: zone.id, box: zone }], pics.map((p) => ({ id: p.id, box: p })), false);
    const was = depth();
    expect(await wall.move([...moving], 40, 30, true)).toBe(true);
    expect(depth()).toBe(was + 1);
    expect(row(zone.id)!.x).toBe(zone.x + 40);
    for (const p of pics) expect([row(p.id)!.x, row(p.id)!.y]).toEqual([p.x + 40, p.y + 30]);
    // (Brought to the front in its own band: still below every note and picture as drawn.)
    expect(await undo()).toBe("Moved on the wall");
    expect(row(zone.id)!.x).toBe(zone.x);
    for (const p of pics) expect(row(p.id)!.x).toBe(p.x);
  });

  it("Delete takes words and zones off the wall as ONE step (Removed from the wall), notes never", async () => {
    const w = on("words")[0];
    const z = on("zone")[0];
    expect(await wall.remove([w.id, z.id])).toBe(true);
    expect([row(w.id), row(z.id)]).toEqual([undefined, undefined]);
    expect(await undo()).toBe("Removed from the wall");
    expect([row(w.id)!.text, row(z.id)!.text]).toEqual([w.text, z.text]);
  });
});

describe("the Wall's keys for its words and zones", () => {
  const key = (k: Partial<KeyboardEvent>) => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...k }) as KeyboardEvent;
  function hands(selected: number, one = false) {
    const h = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: vi.fn(() => selected > 0), selected: () => selected, deselect: vi.fn(() => selected > 0), newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), threadOff: () => false, rightPress: () => {}, remove: vi.fn(() => selected > 0), edit: vi.fn(() => one), paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: async () => {} };
    ui.hands = h;
    ui.on = board;
    return h;
  }
  it("T: new words in the middle (held down: one)", () => {
    const h = hands(0);
    expect(wallKey(key({ key: "t", code: "KeyT" }))).toBe(true);
    expect(wallKey(key({ key: "t", code: "KeyT", repeat: true }))).toBe(true);
    expect(h.newWords).toHaveBeenCalledTimes(1);
  });
  it("Delete or Backspace with a selection: taken off (the Wall's); with none, Backspace goes on (Back)", () => {
    const h = hands(2);
    expect(wallKey(key({ key: "Delete" }))).toBe(true);
    expect(wallKey(key({ key: "Backspace" }))).toBe(true);
    expect(h.remove).toHaveBeenCalledTimes(2);
    hands(0);
    expect(wallKey(key({ key: "Backspace" }))).toBe(false);
  });
  it("Enter or F2 on one words or zone types in it again; else Enter goes on", () => {
    const h = hands(1, true);
    expect(wallKey(key({ key: "Enter" }))).toBe(true);
    expect(wallKey(key({ key: "F2" }))).toBe(true);
    expect(h.edit).toHaveBeenCalledTimes(2);
    hands(1, false);
    expect(wallKey(key({ key: "Enter" }))).toBe(false);
  });
  it("Esc puts the words or zone tool down first", () => {
    hands(0);
    for (const tool of ["words", "zone"] as const) {
      ui.tool = tool;
      expect(wallKey(key({ key: "Escape" }))).toBe(true);
      expect(ui.tool).toBe("select");
    }
  });
});

describe("Search finds wall words and zone names", () => {
  it("the sample's words and zone, with where they are: On the wall · Chanel VR", () => {
    const hits = wallHits(wall.items, "stills", (x) => x.toLowerCase(), () => true);
    expect(hits.map((h) => [h.row.board, h.text])).toEqual([[board, "Friday: show the walkthrough, not the stills."]]);
    expect(wallHits(wall.items, "references", (x) => x.toLowerCase(), () => true)[0].row.kind).toBe("zone");
    expect(t("On the wall · {board}", { board: trip.wallName(board) })).toBe("On the wall · Chanel VR");
    i18n.choice = "fr";
    expect(t("On the wall · {board}", { board: trip.wallName(board) })).toBe("Sur le mur · Chanel VR");
  });

  it("a hit opens that wall on its Wall side (not saved as its side), then the Wall goes to it", async () => {
    const r = on("words")[0];
    // (Elsewhere: the Work main board's columns.)
    await s.store.setView("work");
    s.store.openAt(null);
    const pick = vi.fn();
    ui.pick = pick;
    const sides = s.store.settings.wall_sides;
    trip.showThing(board, r.id);
    expect(ui.seek).toMatchObject({ board, id: r.id });
    expect(s.store.openPlace?.id).toBe(Number(board));
    expect(trip.wallTrip.opensOn(board)).toBe("wall");
    expect(s.store.settings.wall_sides).toEqual(sides);
    // (On it already: only the seek; nothing else moves.)
    ui.on = board;
    (ui as unknown as { under: boolean }).under = false;
    ui.seek = null;
    trip.showThing(board, r.id);
    expect(ui.seek).toMatchObject({ board, id: r.id });
    // (A row of another wall, or none: nothing.)
    ui.seek = null;
    trip.showThing("main:work", r.id);
    expect(ui.seek).toBeNull();
  });
});

describe("their words in French", () => {
  it("every word W2a shows has its French, with its spaces", () => {
    i18n.choice = "fr";
    expect(t("Name this zone")).toBe("Nommer cette zone");
    expect(t("Heading")).toBe("Titre");
    expect(t("Aside")).toBe("Remarque");
    expect(t("Plain (words)")).toBe("Simple");
    expect(t("Remove from the wall")).toBe("Retirer du mur");
    expect(t("{n} pictures", { n: 7 })).toBe("7 images");
    i18n.choice = "en";
    expect(t("Plain (words)")).toBe("Plain");
    expect(t("Large (words)")).toBe("Large");
    expect(t("{n} pictures", { n: 1 })).toBe("1 picture");
  });
  it("each Undo step W2a records has its words back", () => {
    for (const label of ["Words added", "Words changed", "Zone added", "Zone changed", "Removed from the wall", "Moved on the wall", "Resized"] as const) {
      // (Its own words back, never the plain "Undone: …".)
      expect(backWords(label, 0), label).not.toMatch(/^Undone/);
      expect(backWords(label, 1), label).not.toMatch(/^Redone/);
    }
  });
});
