// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The pencil's tie round (W9, audit of the extra round: M1, M2, L1, L3): a picture's strokes go
// with it to whichever wall it is taken out onto, another board's or another space's, their board
// with them; every Undo and Redo moves them back exactly; a restart keeps them; a row of another
// wall is never taken as the one an Undo brings back.
import { describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

/** The preview's backend started again on the same notes (Dobo restarted): its prune runs, as
 * Rust's does at each start. The store and wall store anew. */
async function restart() {
  await new Promise((r) => setTimeout(r, 0));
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

async function marked() {
  const s = await testStore("?boards=sample&wall=sample");
  const { wall } = await import("./wall.svelte");
  const a = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id);
  const p1 = wall.itemsOf(a).filter((r) => r.kind === "picture")[0];
  const noteId = wall.itemsOf(a).find((r) => r.kind === "note")!.note_id!;
  const s1 = (await wall.drawInk(a, p1.id, { points: [0.1, 0.1, 0.4, 0.4], colour: "Sky", size: 0.01 }))!;
  const s2 = (await wall.drawInk(a, p1.id, { points: [0.6, 0.6], colour: "ink", size: 0.01 }))!;
  const strokes = [s1.id, s2.id];
  /** Where the preview's backend has them: each live, on one row, of that row's wall. */
  const stored = async (api = s.api) => {
    const all = (await api.loadAll()).wall_items ?? [];
    const rows = all.filter((r) => strokes.includes(r.id));
    expect(rows.length).toBe(2);
    const ons = new Set(rows.map((r) => `${(r.style as { on: string }).on}@${r.board}`));
    expect(ons.size).toBe(1);
    return [...ons][0];
  };
  return { s, wall, a, p1, noteId, strokes, stored };
}

describe("a picture's strokes go with it from wall to wall (audit M1, M2)", () => {
  it("A → note → B (another board's wall): the strokes on B's row, their board B's; Undo, Undo: back on A; a restart keeps them", async () => {
    const { s, wall, a, p1, noteId, strokes, stored } = await marked();
    const pc = (await wall.pin(p1.id, noteId))!;
    const q = (await wall.unpin(pc.id, "main:work", 600, 400, 200))!;
    expect(wall.inksOf(q.id).map((k) => k.row.id)).toEqual(strokes);
    expect(wall.inks.filter((k) => strokes.includes(k.id)).map((k) => k.board)).toEqual(["main:work", "main:work"]);
    expect(await stored()).toBe(`${q.id}@main:work`);
    const h = s.store.history;
    expect(await h.undo()).toBe("Taken out of the note");
    expect(await h.undo()).toBe("Put in the note");
    expect(wall.inksOf(p1.id).map((k) => k.row.id)).toEqual(strokes);
    expect(await stored()).toBe(`${p1.id}@${a}`);
    await h.redo();
    await h.redo();
    expect(wall.inksOf(q.id).map((k) => k.row.id)).toEqual(strokes);
    // Dobo restarted with the picture out on B: its strokes are still there (they used to go).
    const again = await restart();
    expect(again.wall.inksOf(q.id).map((k) => k.row.id)).toEqual(strokes);
  });

  it("A → note → B → note → C (the other space): its four Undos and four Redos move them exactly; a restart after", async () => {
    const { s, wall, a, p1, noteId, strokes, stored } = await marked();
    const h = s.store.history;
    const n1 = (await wall.pin(p1.id, noteId))!;
    const q = (await wall.unpin(n1.id, "main:work", 600, 400, 200))!;
    const n2 = (await wall.pin(q.id, noteId))!;
    const r = (await wall.unpin(n2.id, "main:personal", 300, 300, 160))!;
    expect(wall.inksOf(r.id).map((k) => k.row.id)).toEqual(strokes);
    expect(await stored()).toBe(`${r.id}@main:personal`);
    // Undo ×4: waiting on R, back on Q (B), waiting on Q, back on P1 (A).
    await h.undo();
    expect(await stored()).toBe(`${r.id}@main:personal`);
    await h.undo();
    expect(wall.inksOf(q.id).map((k) => k.row.id)).toEqual(strokes);
    expect(await stored()).toBe(`${q.id}@main:work`);
    await h.undo();
    await h.undo();
    expect(wall.inksOf(p1.id).map((k) => k.row.id)).toEqual(strokes);
    expect(await stored()).toBe(`${p1.id}@${a}`);
    // Redo ×4: out on C again.
    for (let i = 0; i < 4; i++) await h.redo();
    expect(wall.inksOf(r.id).map((k) => k.row.id)).toEqual(strokes);
    expect(await stored()).toBe(`${r.id}@main:personal`);
    // Undo to the middle (in the note from B), then Dobo restarted: kept, and taken out onto A.
    await h.undo();
    const pc = s.store.pictures.find((p) => p.note_id === noteId && p.path === p1.path)!;
    const again = await restart();
    expect(await stored(again.api)).toBe(`${r.id}@main:personal`);
    const back = (await again.wall.unpin(pc.id, a, 200, 200, 160))!;
    expect(again.wall.inksOf(back.id).map((k) => k.row.id)).toEqual(strokes);
    expect(await stored(again.api)).toBe(`${back.id}@${a}`);
  });

  it("an Undo's row must be of the wall asked: a row of another wall is refused, nothing moved (audit L1)", async () => {
    const { s, wall, a, p1, noteId, strokes, stored } = await marked();
    const pc = (await wall.pin(p1.id, noteId))!;
    await expect(s.api.wallUnpin(pc.id, "main:work", 0, 0, 1, p1.id)).rejects.toBeTruthy();
    expect(s.store.pictures.some((p) => p.id === pc.id)).toBe(true);
    expect(await stored()).toBe(`${p1.id}@${a}`);
    // (Its own wall: P1 back; its strokes waited on P1 itself, so nothing to move.)
    const back = await s.api.wallUnpin(pc.id, a, 0, 0, 1, p1.id);
    expect(back.items.map((r) => r.id)).toEqual([p1.id]);
    expect(await stored()).toBe(`${p1.id}@${a}`);
  });
});
