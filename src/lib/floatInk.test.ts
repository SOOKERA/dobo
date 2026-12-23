// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A float's strokes travel only when they changed (audit 1.5.0 D2): the board leaves out the
// strokes it sent a float last (`inkSame`, Rust fills them in: float.rs `stamp`), and the float's
// page keeps the URL it has for a picture whose strokes came in an earlier feed (`withInk`), or
// asks for the whole feed when it missed one.
import { describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { withInk } from "../float/floatLogic";
import type { FloatFeed, FloatPicture } from "../float/feed";

const pic = (id: string, more: Partial<FloatPicture> = {}): FloatPicture => ({ id, path: `C:/${id}.png`, px_w: 10, px_h: 10, ladder: null, style: {}, x: 0, y: 0, w: 10, h: 10, rotation: 0, z: 0, ...more });
const zone = (seq: number, pictures: FloatPicture[]): FloatFeed => ({ id: "Z", kind: "zone", gone: false, name: null, seq, zone: { w: 100, h: 100, text: "", colour: "", zones: [], pictures, words: [], cards: [] } });

describe("the board sends a picture's strokes only when they changed", () => {
  it("leaves out the very strokes it sent that float last, by picture", async () => {
    await testStore("?boards=sample&wall=sample");
    const { feedKey, wireFeed } = await import("./wallFloat.svelte");
    const big = "data:image/svg+xml," + "x".repeat(100_000);
    const first = zone(0, [pic("P", { ink: big }), pic("Q", { ink: "data:q" }), pic("R")]);
    const was = feedKey(first);
    expect(was.ids).toEqual(["P", "Q"]);
    expect(wireFeed(first, undefined)).toBe(first);
    // P's the same, Q's changed, R's new.
    const next = zone(0, [pic("P", { ink: big }), pic("Q", { ink: "data:q2" }), pic("R", { ink: "data:r" })]);
    const wire = wireFeed(next, was);
    expect(wire.zone!.pictures.map((p) => [p.ink ?? null, p.inkSame ?? null])).toEqual([
      [null, true],
      ["data:q2", null],
      ["data:r", null],
    ]);
    expect(JSON.stringify(wire).length).toBeLessThan(2_000);
    // The feed itself is never changed (it is what was sent last, compared next time).
    expect(next.zone!.pictures[0].ink).toBe(big);
    // Another picture's strokes, the same string, never count: by picture.
    const swapped = zone(0, [pic("Q", { ink: big })]);
    expect(wireFeed(swapped, was).zone!.pictures[0].ink).toBe(big);
    // A picture's own float the same way.
    const one: FloatFeed = { id: "P", kind: "picture", gone: false, name: null, picture: pic("P", { ink: big }) };
    expect(wireFeed(one, feedKey(one)).picture).toMatchObject({ inkSame: true });
    expect(wireFeed(one, feedKey(one)).picture!.ink).toBeUndefined();
  });

  it("a zone floating: a stroke drawn is sent, then left out while a note or a picture changes", async () => {
    const { store, api } = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const { wallFloat, sendDue } = await import("./wallFloat.svelte");
    const board = String(store.places.find((p) => p.name === "Chenby Co")!.id);
    const zoneRow = wall.itemsOf(board).find((r) => r.kind === "zone")!;
    const open = vi.spyOn(api, "wallFloatOpen");
    const feed = vi.spyOn(api, "wallFloatFeed");
    wallFloat.toggle!(zoneRow);
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    await vi.waitFor(() => expect(wallFloat.floating.has(zoneRow.id)).toBe(true));
    const inside = (open.mock.calls[0][3].zone?.pictures ?? []).map((p) => p.id);
    expect(inside.length).toBeGreaterThan(1);
    const [a, b] = inside;

    await wall.drawInk(board, a, { points: [0.1, 0.1, 0.4, 0.3], colour: "Sky", size: 0.008 });
    sendDue();
    await vi.waitFor(() => expect(feed).toHaveBeenCalledTimes(1));
    const drawn = feed.mock.calls[0][1].zone!.pictures.find((p) => p.id === a)!;
    expect(drawn.ink).toMatch(/^data:image\/svg\+xml/);
    expect(drawn.inkSame).toBeUndefined();

    // Another picture greyed: the strokes said the same, not sent.
    await wall.setStyle("grey", [{ id: b, style: { grey: true } }]);
    sendDue();
    await vi.waitFor(() => expect(feed).toHaveBeenCalledTimes(2));
    const same = feed.mock.calls[1][1].zone!.pictures.find((p) => p.id === a)!;
    expect(same.ink).toBeUndefined();
    expect(same.inkSame).toBe(true);

    // Not kept by Rust (its float gone meanwhile): the next feed goes whole.
    feed.mockResolvedValueOnce(false as unknown as void);
    await wall.setStyle("grey", [{ id: b, style: { grey: false } }]);
    sendDue();
    await vi.waitFor(() => expect(feed).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    await wall.setStyle("grey", [{ id: b, style: { grey: true } }]);
    sendDue();
    await vi.waitFor(() => expect(feed).toHaveBeenCalledTimes(4));
    expect(feed.mock.calls[3][1].zone!.pictures.find((p) => p.id === a)!.ink).toMatch(/^data:/);
    wallFloat.toggle!(zoneRow);
  });
});

describe("the float's page keeps the strokes it has", () => {
  it("fills in strokes that came in an earlier feed, the very string", () => {
    const url = "data:image/svg+xml,abc";
    const shown = zone(3, [pic("P", { ink: url, inkSeq: 2 }), pic("Q")]);
    const next = zone(4, [pic("P", { inkSeq: 2, w: 20 }), pic("Q", { ink: "data:q", inkSeq: 4 })]);
    const whole = withInk(next, shown)!;
    expect(whole.zone!.pictures[0]).toMatchObject({ ink: url, inkSeq: 2, w: 20 });
    expect(whole.zone!.pictures[0].ink).toBe(url);
    expect(whole.zone!.pictures[1].ink).toBe("data:q");
    // Nothing owed: the very feed.
    const plain = zone(5, [pic("Q", { ink: "data:q", inkSeq: 4 }), pic("R")]);
    expect(withInk(plain, null)).toBe(plain);
    // Strokes erased: none, nothing owed.
    expect(withInk(zone(6, [pic("P")]), shown)!.zone!.pictures[0].ink).toBeUndefined();
  });

  it("asks for the whole feed when it missed the one its strokes came in", () => {
    const shown = zone(3, [pic("P", { ink: "data:old", inkSeq: 2 })]);
    expect(withInk(zone(5, [pic("P", { inkSeq: 4 })]), shown)).toBeNull();
    expect(withInk(zone(5, [pic("P", { inkSeq: 4 })]), null)).toBeNull();
    const one: FloatFeed = { id: "P", kind: "picture", gone: false, name: null, seq: 2, picture: pic("P", { inkSeq: 1 }) };
    expect(withInk(one, null)).toBeNull();
    expect(withInk(one, { ...one, seq: 1, picture: pic("P", { ink: "data:p", inkSeq: 1 }) })!.picture!.ink).toBe("data:p");
  });
});
