// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Whose notes a wall shows once notes may wait in the Inbox and a note may be a board
// (wall.svelte.ts `homeOf`, over ?vault=sample): one waiting is on no wall, its rows kept for when
// it comes back; one let go on a wall lands where it was let go, whatever row it had; a board's own
// page is on its wall only once put there, and stays there wherever its card goes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Note, WallSpot } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
let wall: typeof import("./wall.svelte").wall;
let trip: typeof import("./wallTrip.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  ({ wall } = await import("./wall.svelte"));
  trip = await import("./wallTrip.svelte");
});

const board = (name: string) => s.store.places.find((p) => p.name === name && p.kind === "board")!.id;
const live = (id: number): Note => s.store.notes.find((n) => n.id === id)!;
const on = (b: number, title: string): Note => s.store.notes.find((n) => n.title === title && n.board_id === b && !n.archived)!;
const shown = (key: string) => [...wall.spotsFor(key, wall.homeNotes(key).map((n) => n.id)).keys()].filter((id) => wall.shows(key, live(id)));
const spot = (x: number, y: number): WallSpot => ({ x, y, w: 248, h: 0, rotation: 0 });
const undo = () => s.store.history.undo();
const redo = () => s.store.history.redo();

describe("a note waiting in the Inbox", () => {
  it("is on no wall: not its space's, not one it visited; it isn't offered one either", async () => {
    const { store } = s;
    const site = board("Website");
    const key = String(site);
    const n = on(site, "Launch");
    await wall.open(key);
    const visited = String(board("Photos"));
    await wall.putOn(visited, n.id, spot(0, 0));
    const at = wall.noteRow(key, n.id)!;
    expect(shown(visited)).toContain(n.id);
    await store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to the Inbox");
    expect(wall.homeOf(live(n.id))).toBeNull();
    for (const k of ["main:work", key, visited]) {
      expect(wall.homeNotes(k).map((x) => x.id)).not.toContain(n.id);
      expect(wall.shows(k, live(n.id))).toBe(false);
      expect(wall.mayPut(k, live(n.id))).toBe(false);
    }
    expect(wall.noteRow(key, n.id)).toBeUndefined();
    expect(trip.wallsFor(live(n.id))).toBe(false);
    expect(await wall.place("main:work", n.id, spot(0, 0))).toBeNull();
    // Back: its old spot at home, and the wall it visited.
    await undo();
    expect(wall.noteRow(key, n.id)).toMatchObject({ id: at.id, x: at.x, y: at.y });
    expect(shown(visited)).toContain(n.id);
    await redo();
    expect(wall.noteRow(key, n.id)).toBeUndefined();
  });
  it("let go on a wall, it lands there, whatever row it had; its Undo and Redo", async () => {
    const { store } = s;
    const site = board("Website");
    const key = String(site);
    const n = on(site, "Launch");
    await wall.open(key);
    const was = wall.noteRow(key, n.id)!;
    await store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to the Inbox");
    wall.landsAt(key, n.id, spot(1234, 567));
    expect(await store.moveNoteTo(live(n.id), { space: "work", board: site })).toBe(true);
    expect(wall.noteRow(key, n.id)).toMatchObject({ x: 1234, y: 567 });
    await wall.landed(key, n.id);
    expect(wall.noteRow(key, n.id)).toMatchObject({ id: was.id, x: 1234, y: 567 });
    const file = ((await s.api.loadAll()).wall_items ?? []).find((r) => r.board === key && r.note_id === n.id && r.deleted_at == null);
    expect(file).toMatchObject({ x: 1234, y: 567 });
    await undo();
    expect(wall.noteRow(key, n.id)).toBeUndefined();
    await redo();
    expect(wall.noteRow(key, n.id)).toMatchObject({ x: 1234, y: 567 });
    // Let go elsewhere next time: where it was comes back.
    expect(wall.landingOf(key, n.id)).toBeUndefined();
  });
  it("one that was never there gets its row where it was let go", async () => {
    const { store } = s;
    const n = store.waitingNotes[0];
    const site = board("Website");
    const key = String(site);
    await wall.open(key);
    wall.landsAt(key, n.id, spot(-400, 90));
    await store.moveNoteTo(n, { space: n.space, board: site });
    wall.spotsFor(key, wall.homeNotes(key).map((x) => x.id), null, (id) => wall.landingOf(key, id) ?? null);
    await wall.landed(key, n.id);
    expect(wall.noteRow(key, n.id)).toMatchObject({ x: -400, y: 90 });
  });
});

describe("a board's own page on its wall", () => {
  it("is there only once put there, no visitor; taken off; it stays when its card moves", async () => {
    const { store } = s;
    const site = board("Website");
    const key = String(site);
    const own = store.noteOfBoard(site)!;
    expect(store.whereOf(own).at).toBe("home");
    expect(wall.homeOf(own)).toBe(key);
    expect(wall.homeNotes(key).map((n) => n.id)).not.toContain(own.id);
    expect(wall.isVisitor(key, own)).toBe(false);
    expect(wall.mayPut(key, own)).toBe(true);
    const row = await wall.putOn(key, own.id, spot(10, 20));
    expect(row).toMatchObject({ note_id: own.id, x: 10, y: 20 });
    expect(shown(key)).toContain(own.id);
    expect(wall.mayPut(key, own)).toBe(false);
    expect(wall.isPut(key, own)).toBe(true);
    // Its card put on another board, and back: its page stays on its own wall.
    const photos = board("Photos");
    expect(await store.moveNoteTo(live(own.id), { space: "work", board: photos })).toBe(true);
    expect(wall.noteRow(key, own.id)?.id).toBe(row!.id);
    expect(wall.isVisitor(key, live(own.id))).toBe(false);
    expect(wall.homeNotes(String(photos)).map((n) => n.id)).toContain(own.id);
    await undo();
    expect(wall.noteRow(key, own.id)?.id).toBe(row!.id);
    expect(await undo()).toBe("Put on the wall");
    expect(wall.noteRow(key, own.id)).toBeUndefined();
  });
  it("from its menu: offered while it holds something and isn't there, long enough to be read, one Undo", async () => {
    const { store } = s;
    const site = board("Website");
    const key = String(site);
    const own = store.noteOfBoard(site)!;
    await wall.open(key);
    expect(trip.pageMayGo(site)).toBe(true);
    // (A board whose page holds nothing: nothing to put there.)
    const bare = store.places.find((p) => p.kind === "board" && !((store.pageOf(store.noteOfBoard(p.id) ?? ({ id: -1 } as Note))?.holds ?? 0) > 0))!;
    expect(trip.pageMayGo(bare.id)).toBe(false);
    expect(await trip.putPageOnWall(site)).toBe(true);
    const row = wall.noteRow(key, own.id)!;
    expect(row).toMatchObject({ w: 420, h: 520 });
    // In a free place: over none of the notes there.
    const others = wall.itemsOf(key).filter((r) => r.kind === "note" && r.id !== row.id);
    expect(others.filter((r) => r.x < row.x + row.w && r.x + r.w > row.x && r.y < row.y + row.h && r.y + 60 > row.y)).toEqual([]);
    expect(trip.pageMayGo(site)).toBe(false);
    await undo();
    expect(wall.noteRow(key, own.id)).toBeUndefined();
    expect(trip.pageMayGo(site)).toBe(true);
  });
});
