// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2b fix round (design/canvas/audit/W2b.md), its rules as they behave (audit M6): what a
// picture shows and how a sharper copy comes in (lib/wallPicShow.ts: never an original beyond
// the rule, the tile on a copy that can't be made, nothing asked until it is laid out, the
// stand-in kept until the copy wanted lands and never over it: L6, a passing refusal keeping what
// shows: M1); the size picked from where the view settled, never mid-gesture (M3); a small moving
// picture's still (M2); the small places' copies (M4); where a note's picture carried out goes;
// the tile's name (L9); the Viewer's Undo of a removal (L5); pin and unpin refused (do, Undo,
// Redo) leaving both sides as they were, their steps kept for one more try (L11); pictures laid
// in free room (OWNER-1); the flights told both ways (M5). How the components use them is tested
// as it behaves in wallPicsExtra.test.ts (the extra round, L5).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { picTier, pictureShows, smallCopy, takeOutGoes, tileName, tierOf } from "./wallPics";
import { PictureShow, type ShowKit } from "./wallPicShow";
import { between, flightPlan, meetsBox } from "./picFlight";
import { RUNGS, type Camera } from "./wallGeo";
import type { LadderApi, RungAnswer } from "./thumbs.svelte";
import type { WallItem } from "./types";

const SRC = import.meta.glob<string>(["/src/components/**/*.svelte", "/src/App.svelte"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => (SRC[path] ?? "").replace(/\r\n/g, "\n");

const flush = () => new Promise((r) => setTimeout(r, 0));

function row(over: Partial<WallItem> = {}): WallItem {
  return { id: "p", board: "1", kind: "picture", note_id: null, path: "C:\\d\\pictures\\1-0.jpg", sha256: null, px_w: 4000, px_h: 3000, text: null, x: 0, y: 0, w: 480, h: 360, rotation: 0, z: 0, style: {}, created_at: 0, deleted_at: null, ...over };
}

// ---- What a picture shows (WallPicture's rules, lib/wallPicShow.ts) ----

/** A show over a ladder and decodes the test answers by hand. */
function kit(made: number[] = []) {
  const asks: { long: number; then: (f: RungAnswer) => void; stopped: boolean }[] = [];
  const decodes: { url: string; done: (ok: boolean) => void }[] = [];
  const api: LadderApi = { wallThumb: async () => null, wallMoving: async () => null };
  const k: ShowKit = {
    api,
    fileSrc: (f) => `asset:${f}`,
    ladder: {
      ask: (_a, _p, long, _r, then) => {
        const a = { long, then, stopped: false };
        asks.push(a);
        return () => void (a.stopped = true);
      },
      made: () => made,
    },
    decodes: { run: (url) => new Promise<boolean>((done) => decodes.push({ url, done })) },
  };
  const show = new PictureShow(k);
  return { show, asks, decodes };
}

describe("what a picture on the Wall shows", () => {
  it("never its original beyond the rule: above 2048, or moving and not hovered, a rung (WallPicture's DOM)", () => {
    const at = (r: WallItem, live: boolean, moving: number | null | undefined, zoom = 4) => pictureShows(r, { tier: "near", zoom, dpr: 2, live, moving });
    // A big photo at a big zoom: its biggest rung, never itself.
    expect(at(row(), false, null)).toBe(2048);
    expect(at(row({ px_w: 2600, px_h: 2000 }), true, null)).toBe(2048);
    // Its own rung, still, at most 2048: itself.
    expect(at(row({ px_w: 1800, px_h: 1200, w: 480, h: 320 }), false, null)).toBe("original");
    // A moving one: its still rung; itself only hovered or selected, and up to 8 MB.
    const gif = row({ path: "C:\\d\\pictures\\2-0.gif", px_w: 1800, px_h: 1200, w: 480, h: 320 });
    expect(at(gif, false, 2_000_000)).toBe(1024);
    expect(at(gif, true, 2_000_000)).toBe("original");
    expect(at(gif, true, 9_000_000)).toBe(1024);
    // Not known yet whether it moves: held still.
    expect(at(gif, true, undefined)).toBe(1024);
  });

  it("a small moving picture shows its still at its own size, never nothing (audit M2)", () => {
    const tiny = row({ path: "C:\\d\\pictures\\3-0.gif", px_w: 120, px_h: 120, w: 120, h: 120 });
    expect(pictureShows(tiny, { tier: "near", zoom: 1, dpr: 1, live: false, moving: 40_000 })).toBe(RUNGS[0]);
    expect(pictureShows(tiny, { tier: "far", zoom: 1, dpr: 1, live: false, moving: 40_000 })).toBe(RUNGS[0]);
    expect(pictureShows(tiny, { tier: "near", zoom: 1, dpr: 1, live: true, moving: 40_000 })).toBe("original");
    // A small PNG that turns out still: itself; while that isn't known, its box a moment.
    const png = row({ path: "C:\\d\\pictures\\4-0.png", px_w: 120, px_h: 120, w: 120, h: 120 });
    expect(pictureShows(png, { tier: "near", zoom: 1, dpr: 1, live: false, moving: null })).toBe("original");
    expect(pictureShows(png, { tier: "near", zoom: 1, dpr: 1, live: false, moving: undefined })).toBe("none");
  });

  it("asks nothing until it is told what to show (rehearsed off the page: WallPicture never tells it)", () => {
    const { asks, decodes } = kit([256]);
    expect([asks.length, decodes.length]).toEqual([0, 0]);
    const p = src("/src/components/wall/WallPicture.svelte");
    // (Its one way to ask: the effect, which returns first while it isn't laid out.)
    expect(p).toMatch(/if \(!on \|\| !path\) return;\n\s*\/\/ \(What shows is read, never followed[^\n]*\n\s*return untrack\(\(\) => show\.want\(/);
    expect(p.match(/show\.want\(/g)?.length).toBe(1);
    expect(p).not.toMatch(/ladder\.ask\(/);
  });

  it("a rung that can't be made (null): the tile; one refused for a passing reason: what shows stays (audit M1)", async () => {
    const a = kit();
    a.show.want(512, "x", [], () => 0);
    a.asks[0].then(null);
    expect(a.show.failed).toBe(true);
    const b = kit([256]);
    b.show.want(256, "x", [256], () => 0);
    b.asks[0].then("x.L256");
    b.decodes[0].done(true);
    await flush();
    expect(b.show.shown?.size).toBe(256);
    b.show.want(1024, "x", [256], () => 0);
    b.asks[1].then(undefined);
    await flush();
    expect([b.show.failed, b.show.shown?.size, b.show.incoming]).toEqual([false, 256, null]);
  });

  it("the stand-in shows until the sharper copy is decoded, which then fades in over it", async () => {
    const { show, asks, decodes } = kit([256]);
    show.want(1024, "x", [256], () => 0);
    expect(asks.map((a) => a.long)).toEqual([256, 1024]);
    asks[0].then("x.L256");
    decodes[0].done(true);
    await flush();
    expect([show.shown?.size, show.incoming]).toEqual([256, null]);
    asks[1].then("x.L1024");
    await flush();
    // (Decoding: the stand-in still shows.)
    expect([show.shown?.size, show.incoming]).toEqual([256, null]);
    decodes[1].done(true);
    await flush();
    expect([show.shown?.size, show.incoming?.size]).toEqual([256, 1024]);
    show.landed();
    expect([show.shown?.size, show.incoming]).toEqual([1024, null]);
  });

  it("a stand-in decoded after the copy wanted never takes its place; none is asked when the copy wanted is made (audit L6)", async () => {
    const { show, asks, decodes } = kit([256]);
    show.want(1024, "x", [256], () => 0);
    asks[0].then("x.L256");
    asks[1].then("x.L1024");
    // (Both decoding; the sharp one lands first.)
    decodes[1].done(true);
    await flush();
    decodes[0].done(true);
    await flush();
    expect([show.shown?.size, show.incoming]).toEqual([1024, null]);
    const made = kit([256, 1024]);
    made.show.want(1024, "x", [256, 1024], () => 0);
    expect(made.asks.map((a) => a.long)).toEqual([1024]);
  });

  it("let go (the view moved on): its asks stopped, a late copy shows nothing", async () => {
    const { show, asks, decodes } = kit();
    const stop = show.want(512, "x", [], () => 0);
    stop();
    expect(asks.every((a) => a.stopped)).toBe(true);
    asks[0].then("x.L512");
    await flush();
    expect(decodes.length).toBe(0);
    expect(show.shown).toBeNull();
  });
});

describe("the size is picked where the view settles, never mid-gesture (audit M3)", () => {
  const stage = { w: 1440, h: 900 };
  it("a zoom out under way never asks more than the smallest rung of a picture come near meanwhile", () => {
    // Settled at 400 % on a few pictures; a wall of 400 more round them.
    const settled: Camera = { x: -4000, y: -3000, zoom: 4 };
    const rows = Array.from({ length: 400 }, (_, i) => row({ id: `r${i}`, x: (i % 20) * 520, y: Math.floor(i / 20) * 400, w: 480, h: 360 }));
    const nearAtSettle = new Set(rows.filter((r) => tierOf(r, settled, stage) === "near").map((r) => r.id));
    // The zoom out, frame by frame, no settle between.
    for (let z = 4; z >= 0.1; z *= 0.85) {
      const now: Camera = { x: 720 - (720 - settled.x) * (z / 4), y: 450 - (450 - settled.y) * (z / 4), zoom: z };
      for (const r of rows) {
        const tier = picTier(r, now, settled, stage);
        if (!tier) continue;
        const shows = pictureShows(r, { tier, zoom: settled.zoom, dpr: 1, live: false, moving: null });
        if (!nearAtSettle.has(r.id)) expect(shows, `${r.id} at ${z.toFixed(2)}`).toBe(256);
      }
    }
    // Settled at 10 %: each picks the size it takes there.
    const end: Camera = { x: 300, y: 200, zoom: 0.1 };
    expect(picTier(rows[0], end, end, stage)).toBe("near");
    expect(pictureShows(rows[0], { tier: "near", zoom: 0.1, dpr: 1, live: false, moving: null })).toBe(256);
  });

  it("drawn within two screens of the view now (or selected); none beyond", () => {
    const cam: Camera = { x: 0, y: 0, zoom: 1 };
    expect(picTier(row({ x: 100, y: 100 }), cam, cam, stage)).toBe("near");
    expect(picTier(row({ x: 3200, y: 100 }), cam, cam, stage)).toBe("far");
    expect(picTier(row({ x: 9000, y: 100 }), cam, cam, stage)).toBeNull();
    expect(picTier(row({ x: 9000, y: 100 }), cam, cam, stage, true)).toBe("far");
  });

});

describe("the small places' copies: the count's card, the Viewer's strip (audit M4)", () => {
  it("its smallest rung; else itself only when that small, not too big, and still; else a quiet stand-in", () => {
    expect(smallCopy(row(), "a.L256", null)).toEqual({ show: "rung", file: "a.L256" });
    // A big one with no rung (over 100 MP, unreadable, refused): never itself.
    expect(smallCopy(row({ px_w: 12000, px_h: 9000 }), null, null)).toEqual({ show: "none" });
    expect(smallCopy(row({ px_w: null, px_h: null }), null, null)).toEqual({ show: "none" });
    expect(smallCopy(row(), null, null)).toEqual({ show: "none" });
    // Small and still: itself.
    expect(smallCopy(row({ px_w: 200, px_h: 120 }), null, null)).toEqual({ show: "original" });
    // Small, may move: itself only once known still.
    const gif = row({ path: "C:\\d\\pictures\\2-0.gif", px_w: 200, px_h: 120 });
    expect(smallCopy(gif, null, undefined)).toEqual({ show: "none" });
    expect(smallCopy(gif, null, 30_000)).toEqual({ show: "none" });
    expect(smallCopy(gif, null, null)).toEqual({ show: "original" });
    // Not answered yet: nothing.
    expect(smallCopy(row({ px_w: 200, px_h: 120 }), undefined, null)).toEqual({ show: "none" });
  });
});

describe("the rest of the fix round's small rules", () => {
  it("a note's picture carried out: on the paper, once; on a card, the dock, a bar, or after Esc, nothing", () => {
    const at = { carried: true, escaped: false, overCard: false, overChrome: false, overPaper: true };
    expect(takeOutGoes(at)).toBe(true);
    expect(takeOutGoes({ ...at, overCard: true })).toBe(false);
    expect(takeOutGoes({ ...at, overChrome: true })).toBe(false);
    expect(takeOutGoes({ ...at, escaped: true })).toBe(false);
    expect(takeOutGoes({ ...at, carried: false })).toBe(false);
    expect(takeOutGoes({ ...at, overPaper: false })).toBe(false);
    // (How NotePictures carries it: wallPicsExtra.test.ts, PictureCarry.)
  });

  it("the tile names the file as it came in, a pasted one so, else nothing (audit L9)", () => {
    expect(tileName(row({ text: "Hallway, wide.jpg" }))).toEqual({ file: "Hallway, wide.jpg" });
    expect(tileName(row({ style: { pasted: true } }))).toEqual({ pasted: true });
    expect(tileName(row())).toBeNull();
  });

  it("a flight: from where it was to where it lands; reduced motion or an end out of sight, a fade; nothing drawn there, nothing (M5)", () => {
    const view = { left: 0, top: 0, width: 1440, height: 900 };
    const a = { left: 100, top: 100, width: 200, height: 150 };
    const b = { left: 700, top: 300, width: 248, height: 150 };
    expect(flightPlan({ reduce: false, from: a, to: b, picture: true, view })).toBe("fly");
    expect(flightPlan({ reduce: true, from: a, to: b, picture: true, view })).toBe("fade");
    expect(flightPlan({ reduce: false, from: { ...a, left: 3000 }, to: b, picture: true, view })).toBe("fade");
    expect(flightPlan({ reduce: false, from: a, to: b, picture: false, view })).toBe("fade");
    expect(flightPlan({ reduce: false, from: a, to: null, picture: true, view })).toBe("none");
    expect(between(a, b, 0.5)).toEqual({ left: 400, top: 200, width: 224, height: 150 });
    expect(meetsBox(a, view)).toBe(true);
  });
});

describe("over the store and the preview's mock (?wall=sample)", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  let wall: typeof import("./wall.svelte").wall;
  let thumbs: typeof import("./thumbs.svelte").thumbs;
  let viewer: typeof import("./viewer.svelte");
  let board: string;
  beforeAll(async () => {
    s = await testStore("?wall=sample");
    ({ wall } = await import("./wall.svelte"));
    ({ thumbs } = await import("./thumbs.svelte"));
    viewer = await import("./viewer.svelte");
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
  });
  afterEach(() => vi.restoreAllMocks());
  const pictures = () => wall.itemsOf(board).filter((r) => r.kind === "picture");
  const note = (title: string) => s.store.notes.find((n) => n.title === title && n.board_id === Number(board))!;
  /** Both sides as they are: the wall's rows and the notes' pictures. */
  const sides = () => ({ items: wall.items, pictures: s.store.pictures });

  it("a refused put-in or take-out leaves both sides as they were, and records nothing", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const before = sides();
    const record = vi.spyOn(s.store.history, "record");
    vi.spyOn(s.api, "wallPin").mockRejectedValue("refused");
    vi.spyOn(s.api, "wallUnpin").mockRejectedValue("refused");
    await expect(wall.pin(pictures()[0].id, note("Review with Chenby").id)).rejects.toBe("refused");
    await expect(wall.unpin(s.store.pictures[0].id, board, 0, 0, 200)).rejects.toBe("refused");
    expect(sides()).toEqual(before);
    expect(record).not.toHaveBeenCalled();
  });

  it("put in: a refused Undo or Redo leaves both sides as they were, and the step is kept for one more try (audit L11)", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const pic = pictures()[1];
    await wall.pin(pic.id, note("Review with Chenby").id);
    const unpin = s.api.wallUnpin;
    const spy = vi.spyOn(s.api, "wallUnpin").mockRejectedValueOnce("refused");
    let was = sides();
    await expect(s.store.history.undo()).rejects.toBeTruthy();
    expect(sides()).toEqual(was);
    // Kept: tried again, it goes.
    spy.mockImplementation(unpin);
    expect(await s.store.history.undo()).toBe("Put in the note");
    expect(wall.byId.get(pic.id)).toBeTruthy();
    const pin = s.api.wallPin;
    const pinSpy = vi.spyOn(s.api, "wallPin").mockRejectedValueOnce("refused");
    was = sides();
    await expect(s.store.history.redo()).rejects.toBeTruthy();
    expect(sides()).toEqual(was);
    pinSpy.mockImplementation(pin);
    expect(await s.store.history.redo()).toBe("Put in the note");
    expect(wall.byId.get(pic.id)).toBeUndefined();
    await s.store.history.undo();
  });

  it("taken out: a refused Undo or Redo leaves both sides as they were, kept for one more try", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const target = s.store.pictures.find((p) => p.note_id === note("Delivery")?.id) ?? s.store.pictures[0];
    const r = (await wall.unpin(target.id, board, 4000, 4000, 300))!;
    const pin = s.api.wallPin;
    const pinSpy = vi.spyOn(s.api, "wallPin").mockRejectedValueOnce("refused");
    let was = sides();
    await expect(s.store.history.undo()).rejects.toBeTruthy();
    expect(sides()).toEqual(was);
    pinSpy.mockImplementation(pin);
    expect(await s.store.history.undo()).toBe("Taken out of the note");
    expect(s.store.pictures.some((p) => p.id === target.id)).toBe(true);
    const unpin = s.api.wallUnpin;
    const spy = vi.spyOn(s.api, "wallUnpin").mockRejectedValueOnce("refused");
    was = sides();
    await expect(s.store.history.redo()).rejects.toBeTruthy();
    expect(sides()).toEqual(was);
    spy.mockImplementation(unpin);
    expect(await s.store.history.redo()).toBe("Taken out of the note");
    expect(wall.byId.get(r.id)).toBeTruthy();
    await s.store.history.undo();
  });

  it("told of each flight, both ways, just before the lists change (M5)", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const told: { to: string; on: boolean }[] = [];
    const pic = pictures()[2];
    const off = wall.onFlight((m) => told.push({ to: m.to, on: !!wall.byId.get(m.wallId) }));
    const p = (await wall.pin(pic.id, note("Review with Chenby").id))!;
    await s.store.history.undo();
    await s.store.history.redo();
    await s.store.history.undo();
    off();
    // (Put in: told while its row is still on the wall; taken out: before it is back.)
    expect(told).toEqual([
      { to: "note", on: true },
      { to: "wall", on: false },
      { to: "note", on: true },
      { to: "wall", on: false },
    ]);
    expect(p.path).toBe(pic.path);
  });

  it("laid in free room in view when no pointer says where (OWNER-1): the row's centre found from its size, one picture too", async () => {
    const png = new Blob([new Uint8Array(4).fill(7)], { type: "image/png" });
    const sizes: { w: number; h: number }[] = [];
    const rows = await wall.addPictures(board, [{ source: png }], {
      x: 0,
      y: 0,
      free: (size) => (sizes.push(size), { x: 5000, y: 6000 }),
    });
    expect(sizes).toEqual([{ w: rows[0].w, h: rows[0].h }]);
    expect([rows[0].x + rows[0].w / 2, rows[0].y + rows[0].h / 2]).toEqual([5000, 6000]);
    const two = await wall.addPictures(board, [{ source: png }, { source: png }], { x: 0, y: 0, free: (size) => (sizes.push(size), { x: 0, y: 0 }) });
    expect(sizes[1]).toEqual({ w: two[0].w + two[1].w + 24, h: Math.max(two[0].h, two[1].h) });
    expect(await s.store.history.undo()).toBe("Pictures added");
    expect(await s.store.history.undo()).toBe("Picture added");
  });

  it("the Viewer: the picture removed there, brought back by Undo, is shown (L5)", async () => {
    const ids = viewer.wallPictures(
      pictures().map((r) => r.id),
      wall.byId,
    ).ids;
    // (Removed the 1st of the list, then the list as Undo brings it back.)
    const after = ids.slice(1);
    expect(viewer.followWall(after, ids[1], 0)).toBe(0);
    expect(viewer.followWall(ids, ids[1], 0, ids[0])).toBe(0);
    expect(viewer.followWall(ids, ids[1], 0)).toBe(1);
    const v = src("/src/components/Viewer.svelte");
    expect(v).toMatch(/const ok = id \? await wall\.remove\(\[id\]\)\.catch\(\(\) => false\) : false;/);
  });
});
