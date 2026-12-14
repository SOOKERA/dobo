// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// 1.5.0 audit A1, the preview's mock as wall.rs `orphan_strokes`: a note's picture tied to a row
// keeps that row's strokes and nothing else. A copy of a marked-up picture put in a note, its board
// deleted: the original's stroke goes at the next start, the copy's waits for it.
import { expect, it, vi } from "vitest";
import { testStore } from "./testStore";

/** The preview's backend started again on the same notes (its prune runs, as Rust's at a start). */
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
  return { api, store, wall: (await import("./wall.svelte")).wall };
}

it("a tied picture keeps only its own row's strokes; the original's go with its board (audit A1)", async () => {
  const s = await testStore("?boards=sample&wall=sample");
  const { wall } = await import("./wall.svelte");
  const board = s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id;
  const a = String(board);
  const w = wall.itemsOf(a).filter((r) => r.kind === "picture")[0];
  const noteId = wall.itemsOf(a).find((r) => r.kind === "note")!.note_id!;
  const stroke = (await wall.drawInk(a, w.id, { points: [0.3, 0.3], colour: "Rose", size: 0.01 }))!;
  // Alt + drag: the copy W' and its own copy of the stroke.
  const [copy] = await wall.copy([w.id], 700, 0, "drag");
  const copied = wall.inksOf(copy.id).map((k) => k.row.id);
  expect(copied).toHaveLength(1);
  expect(await wall.pin(copy.id, noteId)).toBeTruthy();
  // The board deleted (its wall with it), Dobo restarted.
  await s.api.deletePlace(board);
  const { api } = await restart();
  const live = new Set(((await api.loadAll()).wall_items ?? []).map((r) => r.id));
  expect(live.has(copied[0])).toBe(true);
  expect(live.has(stroke.id)).toBe(false);
});
