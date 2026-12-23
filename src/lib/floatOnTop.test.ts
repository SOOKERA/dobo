// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Float on top (W8): what a float shows (src/float/feed.ts: a picture, or a zone with what lies
// wholly inside it, an item gone from its wall), its page's rules (src/float/floatLogic.ts: the
// fit, the see-through, its words while clicks go through it, the edges, the picture's copy), and
// the board's side over the preview's mock (lib/wallFloat.svelte.ts: opened, live, closed).
import { describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { CARD_LINES, floatFeed, type FeedKit } from "../float/feed";
import { aspectOf, atOf, barParts, edgeAt, feedFor, fitIn, idOfLabel, loose, MARGIN, newerFeed, notice, OPACITY_MIN, rungFor, seeThrough, stateFor, turnedBox } from "../float/floatLogic";
import type { Item, Note, WallItem } from "./types";

// (Not backend.ts's blankItem: importing it starts the preview's mock before testStore is set.)
const blankItem = (over: Partial<Item>): Item => ({ id: 0, note_id: 0, kind: "task", text: "", due_at: null, done_at: null, sort: 0, created_at: 1, parent_id: null, alarm: "reminder", rhythm: null, link: null, file: null, repeat: null, ring_state: "", rings: 0, last_ring_at: null, snooze_until: null, on_it_at: null, check_at: null, ...over }) as Item;

const row = (over: Partial<WallItem>): WallItem => ({
  id: "R",
  board: "7",
  kind: "picture",
  note_id: null,
  path: null,
  sha256: null,
  px_w: null,
  px_h: null,
  text: null,
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  rotation: 0,
  z: 0,
  style: {},
  created_at: 1,
  deleted_at: null,
  ...over,
});
const note = (id: number, title: string): Note => ({ id, title, space: "work", palette: "soft", color: "Sky", sort: 0, archived: false, created_at: 1, wide: false, folded: false, paper: "plain", board_id: 7 }) as Note;
const tone = { light: { bg: "#fff", ink: "#000", corner: "#eee", dot: "#00f" }, dark: { bg: "#111", ink: "#fff", corner: "#222", dot: "#00f" } };

function kitOf(rows: WallItem[], notes: Note[] = [], lines: Record<number, number> = {}, heights: Record<number, number> = {}): FeedKit {
  return {
    row: (id) => rows.find((r) => r.id === id),
    rowsOn: (b) => rows.filter((r) => r.board === b),
    note: (_b, id) => notes.find((n) => n.id === id),
    lines: (id) => Array.from({ length: lines[id] ?? 0 }, (_, i) => blankItem({ id: id * 100 + i, note_id: id, text: `Line ${i + 1}`, kind: i % 3 === 2 ? "idea" : "task", done_at: i === 0 ? 5 : null })),
    tone: () => tone,
    height: (id) => heights[id] ?? null,
  };
}

describe("what a float shows (feed.ts)", () => {
  it("a picture: its row as the Wall draws it, at its own origin, named by its file", () => {
    const pic = row({ id: "P", x: 400, y: 300, w: 240, h: 160, rotation: 90, path: "C:\\d\\pictures\\a.png", px_w: 1200, px_h: 800, text: "beach.png", ladder: [256], style: { grey: true } });
    const f = floatFeed("P", "picture", kitOf([pic]));
    expect(f).toMatchObject({ id: "P", kind: "picture", gone: false, name: "beach.png" });
    expect(f.picture).toMatchObject({ x: 0, y: 0, w: 240, h: 160, rotation: 90, ladder: [256], style: { grey: true }, px_w: 1200 });
    // (Pasted, no file name: the float says "Pasted picture" itself, in its language.)
    expect(floatFeed("P", "picture", kitOf([{ ...pic, text: null }])).name).toBeNull();
  });

  it("gone: deleted, taken off its wall, or not a picture or a zone any more", () => {
    expect(floatFeed("X", "zone", kitOf([]))).toEqual({ id: "X", kind: "zone", gone: true, name: null });
    expect(floatFeed("P", "picture", kitOf([row({ id: "P", deleted_at: 9 })])).gone).toBe(true);
    expect(floatFeed("P", "picture", kitOf([row({ id: "P", kind: "words" })])).gone).toBe(true);
  });

  it("a zone: what lies wholly inside it, at its spot in the zone, in the Wall's stack order", () => {
    const zone = row({ id: "Z", kind: "zone", x: 100, y: 100, w: 600, h: 500, text: "Refs", style: { colour: "Sage" } });
    const rows = [
      zone,
      row({ id: "P1", x: 120, y: 140, w: 100, h: 80, z: 5 }),
      row({ id: "P2", x: 650, y: 140, w: 100, h: 80, z: 1 }), // half out
      row({ id: "P3", x: 300, y: 300, w: 100, h: 80, z: 2 }),
      row({ id: "W", kind: "words", text: "Look here", x: 130, y: 500, w: 200, h: 0, z: 3 }),
      row({ id: "W0", kind: "words", text: "  ", x: 130, y: 520, w: 200, h: 0 }), // nothing written
      row({ id: "Z2", kind: "zone", x: 400, y: 120, w: 200, h: 150, text: "Inner", z: -1 }),
      row({ id: "N1", kind: "note", note_id: 1, x: 120, y: 260, w: 250, z: 9 }),
      row({ id: "N2", kind: "note", note_id: 2, x: 450, y: 400, w: 240, z: 8 }), // too tall to fit
      row({ id: "N3", kind: "note", note_id: 3, x: 450, y: 300, w: 240, z: 7 }), // doesn't show there
      row({ id: "OTHER", board: "8", x: 150, y: 150 }),
    ];
    const f = floatFeed("Z", "zone", kitOf(rows, [note(1, "Moodboard"), note(2, "Long")], { 1: 15, 2: 4 }, { 2: 400 }));
    expect(f).toMatchObject({ kind: "zone", gone: false, name: "Refs" });
    const z = f.zone!;
    expect([z.w, z.h, z.colour, z.text]).toEqual([600, 500, "Sage", "Refs"]);
    expect(z.pictures.map((p) => [p.id, p.x, p.y])).toEqual([
      ["P3", 200, 200],
      ["P1", 20, 40],
    ]);
    expect(z.words.map((w) => [w.id, w.x, w.y])).toEqual([["W", 30, 400]]);
    expect(z.zones.map((q) => [q.id, q.x, q.y, q.text])).toEqual([["Z2", 300, 20, "Inner"]]);
    // A note's height: measured on the Wall, else guessed from its lines (15 lines: 98 + 15 × 31 = 563 > 500: out).
    expect(z.cards.map((c) => c.id)).toEqual([]);
    const f2 = floatFeed("Z", "zone", kitOf(rows, [note(1, "Moodboard"), note(2, "Long")], { 1: 15, 2: 4 }, { 1: 200, 2: 400 }));
    const card = f2.zone!.cards[0];
    expect(f2.zone!.cards.map((c) => c.id)).toEqual([1]);
    expect([card.x, card.y, card.w, card.title, card.tone]).toEqual([20, 160, 250, "Moodboard", tone]);
    expect(card.lines.length).toBe(CARD_LINES);
    expect(card.more).toBe(3);
    expect(card.lines[0]).toEqual({ text: "Line 1", kind: "task", done: true });
    expect(card.lines[2].kind).toBe("idea");
    // An unnamed zone: its name said by the float ("Zone").
    expect(floatFeed("Z", "zone", kitOf([{ ...zone, text: "" }])).name).toBeNull();
  });
});

describe("the float's page (floatLogic.ts)", () => {
  it("see-through: 10 % to 100 %, to the per cent; anything else, all of it", () => {
    expect([seeThrough(0.456), seeThrough(0), seeThrough(4), seeThrough("0.5"), seeThrough(null), seeThrough(Number.NaN)]).toEqual([0.46, OPACITY_MIN, 1, 0.5, 1, 1]);
  });

  it("the item fits its window whole, centred inside the margin, turned or not", () => {
    expect(fitIn({ w: 200, h: 100 }, { w: 420, h: 420 })).toEqual({ scale: 2, x: MARGIN, y: MARGIN + 100 });
    expect(fitIn({ w: 100, h: 400 }, { w: 420, h: 220 })).toEqual({ scale: 0.5, x: MARGIN + 175, y: MARGIN });
    expect(fitIn({ w: 0, h: 0 }, { w: 300, h: 200 })).toEqual({ scale: 1, x: MARGIN, y: MARGIN });
    const t = turnedBox(200, 100, 90);
    expect([Math.round(t.w), Math.round(t.h)]).toEqual([100, 200]);
    const d = turnedBox(100, 100, 45);
    expect(Math.round(d.w)).toBe(141);
    expect(turnedBox(200, 100, Number.NaN)).toEqual({ w: 200, h: 100 });
  });

  it("while clicks go through it, it says how to turn that off (the tray, the keys taken)", () => {
    expect(notice({ through: false, taken: false })).toBeNull();
    expect(notice({ through: true, taken: false })).toBe("through");
    expect(notice({ through: true, taken: true })).toBe("taken");
  });

  it("its bar gives up its % then its name as the window narrows", () => {
    expect(barParts(480)).toEqual({ name: true, percent: true });
    expect(barParts(260)).toEqual({ name: false, percent: true });
    expect(barParts(160)).toEqual({ name: false, percent: false });
    // A zone's bar never names it: its own title is right beside it.
    expect(barParts(480, "zone")).toEqual({ name: false, percent: true });
  });

  it("a press in its margin sizes it by that edge (corners two margins long); inside, it moves", () => {
    const at = (x: number, y: number) => edgeAt(x, y, 400, 300);
    expect(at(200, 150)).toBeNull();
    expect([at(200, 2), at(200, 296), at(3, 150), at(398, 150)]).toEqual(["North", "South", "West", "East"]);
    expect([at(2, 2), at(15, 3), at(398, 1), at(2, 298), at(399, 285)]).toEqual(["NorthWest", "NorthWest", "NorthEast", "SouthWest", "SouthEast"]);
  });

  it("the picture's copy: the Wall's rule at its scale; a moving one held still, never its original", () => {
    const p = { path: "C:\\p\\a.jpg", px_w: 4000, px_h: 3000, w: 400, h: 300, style: {} };
    expect(rungFor(p, 1, 1)).toBe(512);
    expect(rungFor(p, 2, 1.5)).toBe(2048);
    expect(rungFor({ ...p, px_w: 1500, px_h: 1000 }, 3, 1)).toBe("original");
    expect(rungFor({ ...p, path: "C:\\p\\a.gif", px_w: 1500, px_h: 1000 }, 3, 1)).toBe(1024);
    expect(rungFor({ ...p, path: "C:\\p\\a.gif", px_w: 200, px_h: 100 }, 3, 1)).toBe(256);
    // (Cropped: the copy for the whole file's size.)
    expect(rungFor({ ...p, style: { crop: { x: 0, y: 0, w: 0.25, h: 0.25 } } }, 1, 1)).toBe(2048);
    expect(rungFor({ ...p, px_w: 20000, px_h: 20000 }, 1, 1)).toBe("tile");
  });

  it("a PNG the board knows is still gets its original, as on the Wall (W8 fix M2)", () => {
    const png = { path: "C:\\p\\pasted.png", px_w: 1500, px_h: 1000, w: 400, h: 300, style: {} };
    expect(rungFor({ ...png, moving: null }, 3, 1)).toBe("original");
    // Not known yet, or it moves: held still, never its original.
    expect(rungFor(png, 3, 1)).toBe(1024);
    expect(rungFor({ ...png, moving: 5_000_000 }, 3, 1)).toBe(1024);
  });

  it("the feed carries whether a picture moves only when the board knows it", () => {
    const pic = row({ id: "P", path: "C:\\d\\a.png", px_w: 800, px_h: 600 });
    const kit = (moving: number | null | undefined): FeedKit => ({ ...kitOf([pic]), moving: () => moving });
    expect(floatFeed("P", "picture", kit(null)).picture).toHaveProperty("moving", null);
    expect(floatFeed("P", "picture", kit(123)).picture?.moving).toBe(123);
    expect(floatFeed("P", "picture", kit(undefined)).picture).not.toHaveProperty("moving");
    expect(floatFeed("P", "picture", kitOf([pic])).picture).not.toHaveProperty("moving");
  });

  it("the newest feed is kept, its hello's or an event's, whichever came first (W8 fix L3)", () => {
    expect(newerFeed(null, { seq: 1 })).toBe(true);
    expect(newerFeed({ seq: 3 }, { seq: 4 })).toBe(true);
    expect(newerFeed({ seq: 4 }, { seq: 3 })).toBe(false);
    expect(newerFeed({ seq: 4 }, { seq: 4 })).toBe(false);
    // (Not numbered: the preview's, taken.)
    expect(newerFeed({}, {})).toBe(true);
    const page = import.meta.glob<string>("/src/float/Float.svelte", { query: "?raw", import: "default", eager: true })["/src/float/Float.svelte"];
    expect(page).toMatch(/let id = \$state\(untrack\(\(\) => idOfLabel\(api\.label\)\) \?\? ""\);/);
    expect(page.match(/newerFeed\(feed, f\)/g)?.length).toBe(2);
  });

  it("its window keeps the item's shape: sized by its shape, wrapped again when it changes (W8 fix M5)", () => {
    expect(aspectOf({ w: 300, h: 200 })).toBe(1.5);
    expect(aspectOf({ w: 0, h: 200 })).toBeNull();
    // Snug (the item and its margin): nothing to wrap.
    expect(loose({ w: 300, h: 200 }, { w: 320, h: 220 }, { scale: 1 })).toBeNull();
    expect(loose({ w: 300, h: 200 }, { w: 321.5, h: 220 }, { scale: 1 })).toBeNull();
    // Turned a quarter in a window made for it flat: the item as drawn now.
    const room = { w: 320, h: 220 };
    const f = fitIn({ w: 200, h: 300 }, room);
    expect(loose({ w: 200, h: 300 }, room, f)).toEqual({ w: 200 * f.scale, h: 300 * f.scale });
    expect(loose({ w: 0, h: 0 }, room, f)).toBeNull();
    // The page moves and sizes it through Rust, never the system's loops, and asks for a wrap.
    const page = import.meta.glob<string>("/src/float/Float.svelte", { query: "?raw", import: "default", eager: true })["/src/float/Float.svelte"];
    expect(page).not.toMatch(/startDragging|startResize/);
    expect(page).toMatch(/setPointerCapture/);
    expect(page).toMatch(/step\("start", edge, edge && !gone \? aspectOf\(box\) : null\)/);
    expect(page).toMatch(/api\.wallFloatFit\(item\.w, item\.h\)/);
  });

  it("its shadow stays inside the window's margin (W8 fix L7)", () => {
    const files = import.meta.glob<string>(["/src/float/FloatPicture.svelte", "/src/float/FloatZone.svelte"], { query: "?raw", import: "default", eager: true });
    for (const [name, src] of Object.entries(files)) {
      const layers = [...src.matchAll(/0 calc\((\d+)px \* var\(--inv, 1\)\) calc\((\d+)px \* var\(--inv, 1\)\)/g)];
      expect(layers.length, name).toBeGreaterThan(0);
      for (const m of layers) expect(Number(m[1]) + Number(m[2]), name).toBeLessThanOrEqual(MARGIN);
    }
  });

  it("when the keys are in use, its words say so without blaming another app, and its tip drops them (W8 fix L6)", () => {
    const page = import.meta.glob<string>("/src/float/Float.svelte", { query: "?raw", import: "default", eager: true })["/src/float/Float.svelte"];
    expect(page).toContain('t("{keys} is in use: turn click-through off from the tray menu."');
    expect(page).toContain('taken ? t("Clicks go through it to the app under it. The tray menu brings them back.")');
    expect(page).not.toContain("taken by another app");
  });

  it("it takes only its own feed and state, whole", () => {
    const good = { id: "A", kind: "picture", gone: false, name: null, picture: {} };
    expect(feedFor("A", good)).toBe(good);
    expect(feedFor("B", good)).toBeNull();
    expect(feedFor("A", { ...good, picture: undefined })).toBeNull();
    expect(feedFor("A", { id: "A", kind: "zone", gone: true, name: null })).not.toBeNull();
    expect(feedFor("A", { id: "A", kind: "note", gone: false })).toBeNull();
    expect(feedFor("A", "A")).toBeNull();
    expect(stateFor("A", { id: "A", through: true, taken: true, keys: "Ctrl+Alt+T" })).toEqual({ id: "A", through: true, taken: true, keys: "Ctrl+Alt+T" });
    expect(stateFor("A", { id: "B", through: true })).toBeNull();
    expect(stateFor("A", { id: "A" })).toBeNull();
    expect(idOfLabel("wallfloat-01ABC")).toBe("01ABC");
    for (const bad of ["main", "dump", "wallfloat-", "wallfloat-a/b"]) expect(idOfLabel(bad)).toBeNull();
  });

  it("where the item was on the board's page, when it is drawn there", () => {
    expect(atOf({ left: 10, top: 20, width: 300, height: 200 })).toEqual({ x: 10, y: 20, w: 300, h: 200 });
    expect(atOf({ left: 10, top: 20, width: 0, height: 200 })).toBeNull();
    expect(atOf(null)).toBeNull();
  });
});

describe("the board's side (wallFloat.svelte.ts), over the mock", () => {
  it("one watch, made the first time a float opens, sends what changed", () => {
    const src = import.meta.glob<string>("/src/lib/wallFloat.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/wallFloat.svelte.ts"];
    expect(src).toMatch(/function watch\(\) \{\s*if \(watching\) return;/);
    expect(src).toMatch(/\$effect\.root\(\(\) => \{\s*\$effect\(\(\) => sendDue\(\)\);/);
    expect(src).toMatch(/async function toggle\(row: WallItem\) \{\s*if \(!floatable\(row\) \|\| opening\.has\(row\.id\)\) return;\s*watch\(\);/);
  });

  it("asks which floats are open once the notes are loaded, whatever the view (W8 extra L3)", () => {
    // (Effects don't run in these tests: the wiring read; `recover` itself is tested below.)
    const src = import.meta.glob<string>("/src/lib/wallFloat.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/wallFloat.svelte.ts"];
    expect(src).toMatch(/\$effect\.root\(\(\) => \{\s*\$effect\(\(\) => \{\s*if \(!store\.loaded\) return;\s*recover\(\);/);
  });

  it("opens with what it shows, follows its changes, says it gone, and closes", async () => {
    const { store, api } = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const { wallFloat, feedNow, sendDue } = await import("./wallFloat.svelte");
    // (Tests run Svelte's server side, where effects don't run: the watch's run, by hand.)
    const flushSync = sendDue;
    const board = String(store.places.find((p) => p.name === "Chenby Co")!.id);
    const pic = wall.itemsOf(board).find((r) => r.kind === "picture")!;
    const zone = wall.itemsOf(board).find((r) => r.kind === "zone")!;
    const open = vi.spyOn(api, "wallFloatOpen");
    const feed = vi.spyOn(api, "wallFloatFeed");
    const close = vi.spyOn(api, "wallFloatClose");

    wallFloat.toggle!(pic);
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    const [id, kind, at, sent] = open.mock.calls[0];
    expect([id, kind, at]).toEqual([pic.id, "picture", null]);
    expect(sent).toMatchObject({ id: pic.id, kind: "picture", gone: false });
    await vi.waitFor(() => expect(wallFloat.floating.has(pic.id)).toBe(true));
    flushSync();
    expect(feed).not.toHaveBeenCalled();

    // Greyed on the Wall: sent again, once.
    await wall.setStyle("grey", [{ id: pic.id, style: { grey: true } }]);
    flushSync();
    await vi.waitFor(() => expect(feed).toHaveBeenCalledTimes(1));
    expect(feed.mock.calls[0][1].picture?.style).toMatchObject({ grey: true });

    // Taken off the wall: "isn't on the wall any more"; an Undo brings it back.
    await wall.remove([pic.id]);
    flushSync();
    await vi.waitFor(() => expect(feed.mock.calls.at(-1)?.[1].gone).toBe(true));
    await store.history.undo();
    flushSync();
    await vi.waitFor(() => expect(feed.mock.calls.at(-1)?.[1].gone).toBe(false));
    await store.history.undo();

    // A zone too, with its pictures; then Stop floating closes the picture's.
    wallFloat.toggle!(zone);
    await vi.waitFor(() => expect(wallFloat.floating.has(zone.id)).toBe(true));
    expect(feedNow(zone.id).zone?.pictures.length).toBe(7);
    wallFloat.toggle!(pic);
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(pic.id));
    await vi.waitFor(() => expect([...wallFloat.floating]).toEqual([zone.id]));
    wallFloat.toggle!(zone);
    await vi.waitFor(() => expect(wallFloat.floating.size).toBe(0));
  });

  it("a board page loaded again asks once which floats are open, and follows them (W8 fix L4)", async () => {
    const { store, api } = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const { wallFloat, floatFor } = await import("./wallFloat.svelte");
    const board = String(store.places.find((p) => p.name === "Chenby Co")!.id);
    const pic = wall.itemsOf(board).find((r) => r.kind === "picture")!;
    const asks = vi.spyOn(api, "wallFloatsOpen").mockResolvedValue([{ id: pic.id, kind: "picture" }]);
    expect(floatFor(pic)).toBeTypeOf("function");
    await vi.waitFor(() => expect(wallFloat.floating.has(pic.id)).toBe(true));
    floatFor(pic);
    floatFor(undefined);
    expect(asks).toHaveBeenCalledTimes(1);
    wallFloat.floating = new Set();
    asks.mockRestore();
  });

  it("a second press while its float opens does nothing: one float, never closed (W8 extra M2)", async () => {
    const { store, api } = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const { wallFloat } = await import("./wallFloat.svelte");
    const board = String(store.places.find((p) => p.name === "Chenby Co")!.id);
    const pic = wall.itemsOf(board).find((r) => r.kind === "picture")!;
    let made = () => {};
    const open = vi.spyOn(api, "wallFloatOpen").mockImplementation(() => new Promise<void>((r) => (made = r)));
    const close = vi.spyOn(api, "wallFloatClose");
    wallFloat.toggle!(pic);
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(wallFloat.floating.has(pic.id)).toBe(true);
    // A double-click on Float on top, or "Stop floating" picked as it opens.
    wallFloat.toggle!(pic);
    wallFloat.toggle!(pic);
    await new Promise((r) => setTimeout(r, 0));
    expect(open).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    made();
    await new Promise((r) => setTimeout(r, 0));
    expect(wallFloat.floating.has(pic.id)).toBe(true);
    // Once it's open, the next press stops it.
    wallFloat.toggle!(pic);
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(pic.id));
    open.mockRestore();
    close.mockRestore();
    wallFloat.floating = new Set();
  });

  it("closed from the tray as it opened, the board doesn't say it floats (W8 extra M2)", async () => {
    const { store, api } = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const { wallFloat } = await import("./wallFloat.svelte");
    const board = String(store.places.find((p) => p.name === "Chenby Co")!.id);
    const pic = wall.itemsOf(board).find((r) => r.kind === "picture")!;
    const real = api.wallFloatOpen;
    // (Rust: in the set at once, then "Close them all" before its window is made; it says so.)
    const open = vi.spyOn(api, "wallFloatOpen").mockImplementation(async (...args) => {
      await real(...args);
      await new Promise((r) => setTimeout(r, 0));
      await api.wallFloatClose(pic.id);
      await new Promise((r) => setTimeout(r, 0));
    });
    wallFloat.toggle!(pic);
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    await vi.waitFor(() => expect(wallFloat.floating.has(pic.id)).toBe(false));
    await new Promise((r) => setTimeout(r, 10));
    expect(wallFloat.floating.has(pic.id)).toBe(false);
    open.mockRestore();
  });
});
