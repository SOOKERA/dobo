// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The ring-back audit (an Undo of a new time gives the reminder's state back, `RingBack`):
// - Undo, then the reminder changes (rings, snoozed, answered), Redo, Undo again: the state the
//   line had just before that Redo, never the one before the first change (an older last ring
//   rang again at once, its count going back);
// - the preview's backend starts the reminder again on a change of kind, as the Rust one does
//   (db.rs `update_item_back`'s `restart`), and refuses a negative count as it does.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Item } from "./types";

const NOW = new Date(2026, 11, 14, 10, 30);

async function start() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore("?boards=sample&calendar=sample");
  await s.store.setView("all");
  return s;
}

const ring = (x: Item) => ({ ring_state: x.ring_state, rings: x.rings, last_ring_at: x.last_ring_at, snooze_until: x.snooze_until, on_it_at: x.on_it_at, check_at: x.check_at });

describe("ring back after Undo, Redo, Undo (ringback audit)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  async function snoozed() {
    const s = await start();
    const it = s.store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && !i.repeat && i.alarm === "reminder")!;
    await s.store.answer(it, "snooze:60");
    return { ...s, it: s.store.items.find((x) => x.id === it.id)! };
  }
  const line = (store: { items: Item[] }, id: number) => store.items.find((x) => x.id === id)!;

  it("the second Undo gives back the state just before the Redo, not the first one", async () => {
    const { store, api, it } = await snoozed();
    await store.setDue(it, NOW.getTime() + 2 * 3_600_000);
    await store.undo();
    expect(ring(line(store, it.id))).toEqual(ring(it));
    // (A minute later, snoozed again for 10 minutes from the Now card.)
    vi.setSystemTime(NOW.getTime() + 60_000);
    await store.answer(line(store, it.id), "snooze:10");
    const later = line(store, it.id);
    expect(later.snooze_until).toBe(NOW.getTime() + 60_000 + 10 * 60_000);
    await store.redo();
    expect(line(store, it.id)).toMatchObject({ due_at: NOW.getTime() + 2 * 3_600_000, ring_state: "", snooze_until: null });
    await store.undo();
    expect(line(store, it.id).due_at).toBe(it.due_at);
    expect(ring(line(store, it.id))).toEqual(ring(later));
    expect(ring((await api.loadAll()).items.find((x) => x.id === it.id)!)).toEqual(ring(later));
  });

  it("quiet before the Redo (answered since): the Undo after it gives back quiet", async () => {
    const { store, api, it } = await snoozed();
    await store.setDue(it, NOW.getTime() + 2 * 3_600_000);
    await store.undo();
    const sent: unknown[] = [];
    const upd = api.updateItem.bind(api);
    api.updateItem = (x: Item, keep?: boolean, back?: unknown) => (sent.push(back), upd(x, keep, back as never));
    // (Its reminder put back to quiet meanwhile: the line's own state, as on the board.)
    store.upsertItem({ ...line(store, it.id), ring_state: "", rings: 0, last_ring_at: null, snooze_until: null, on_it_at: null, check_at: null });
    await store.redo();
    await store.undo();
    expect(sent.at(-1)).toBeUndefined();
    api.updateItem = upd;
  });

  it("the preview's backend: a change of kind starts the reminder again; a negative count is refused", async () => {
    const { store, api, it } = await snoozed();
    const asNote = await api.updateItem({ ...line(store, it.id), kind: "idea" });
    expect(asNote.ring_state).toBe("");
    const back = await api.updateItem({ ...asNote, kind: "task" }, false, { from: ring(asNote), to: { ...ring(it), rings: -1 } });
    expect(ring(back)).toEqual(ring(asNote));
    const ok = await api.updateItem({ ...back, kind: "idea" });
    const given = await api.updateItem({ ...ok, kind: "task" }, false, { from: ring(ok), to: ring(it) });
    expect(ring(given)).toEqual(ring(it));
  });
});
