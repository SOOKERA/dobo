// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smoothness S14 (fixer G6): a write to the lines wakes only the note (and the line's steps) it
// changed. Each note's lines and each line's steps are their own reactive list (keyedLists): a
// reader of one note never wakes for another note's tick, edit or Undo; the lists are always the
// lines as they are (the same as sorting them all again), a list that didn't change stays the
// very same list; and the saves, Undo and Redo are the same as before.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientModule, type ClientRuntime } from "./testClient";
import type { KeyedLists as Keyed } from "./keyedLists.svelte";
import type { Item } from "./types";

type Mod = { KeyedLists: new <V>() => Keyed<V> };
let K: Mod["KeyedLists"];
let $: ClientRuntime;
beforeAll(async () => {
  const src = import.meta.glob<string>("/src/lib/keyedLists.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/keyedLists.svelte.ts"];
  const c = await clientModule<Mod>(src, "keyedLists.svelte.ts");
  K = c.mod.KeyedLists;
  $ = c.$;
});

/** Counts the runs of an effect reading `read` (the browser's runtime). */
function watch(read: () => unknown) {
  const runs = { n: 0 };
  const stop = $.effect_root(() => {
    $.user_effect(() => {
      read();
      runs.n++;
    });
  });
  $.flush();
  return { runs, stop };
}

describe("keyed lists: who wakes (the browser's runtime)", () => {
  it("a reader of one key wakes for its key only, never for another's", () => {
    const k = new K<number>();
    k.write([
      [1, [10, 11]],
      [2, [20]],
    ]);
    const one = watch(() => k.get(1));
    expect(one.runs.n).toBe(1);
    k.write([[2, [20, 21]]]);
    $.flush();
    expect(one.runs.n).toBe(1);
    k.write([[1, [10]]]);
    $.flush();
    expect(one.runs.n).toBe(2);
    one.stop();
  });

  it("the same things in the same order: the same list, nobody wakes", () => {
    const k = new K<object>();
    const a = {};
    const b = {};
    k.write([[1, [a, b]]]);
    const list = k.get(1);
    const one = watch(() => k.get(1));
    k.write([[1, [a, b]]]);
    $.flush();
    expect(k.get(1)).toBe(list);
    expect(one.runs.n).toBe(1);
    // (Another order, or another thing: a new list.)
    k.write([[1, [b, a]]]);
    $.flush();
    expect(one.runs.n).toBe(2);
    one.stop();
  });

  it("a key with no list watches for keys added; given its own (quiet) cell, only its own", () => {
    const k = new K<number>();
    const lone = watch(() => k.get(7));
    k.write([[3, [1]]]);
    $.flush();
    expect(lone.runs.n).toBe(2);
    expect(k.get(7)).toBeUndefined();
    k.write([], [7]);
    const own = watch(() => k.get(7));
    k.write([[4, [1]]]);
    $.flush();
    expect(own.runs.n).toBe(1);
    k.write([[7, [5]]]);
    $.flush();
    expect(own.runs.n).toBe(2);
    expect(k.get(7)).toEqual([5]);
    lone.stop();
    own.stop();
  });

  it("replace: a key gone has none now (its reader wakes), the others stay asleep", () => {
    const k = new K<number>();
    k.write([
      [1, [1]],
      [2, [2]],
    ]);
    const one = watch(() => k.get(1));
    const two = watch(() => k.get(2));
    k.replace(new Map([[1, k.peek(1)!]]));
    $.flush();
    expect(one.runs.n).toBe(1);
    expect(two.runs.n).toBe(2);
    expect(k.get(2)).toBeUndefined();
    expect(k.has(2)).toBe(false);
    // (Back again: the reader holding its cell sees it.)
    k.write([[2, [9]]]);
    $.flush();
    expect(two.runs.n).toBe(3);
    expect(k.get(2)).toEqual([9]);
    one.stop();
    two.stop();
  });

  it("an empty list is no list", () => {
    const k = new K<number>();
    k.write([[1, []]]);
    expect(k.get(1)).toBeUndefined();
    expect(k.snapshot().size).toBe(0);
  });
});

// ---- The store: its lists are always the lines as they are ----

/** The lists as `lines` made them before: every line sorted, top lines by note, steps by line. */
function reference(items: Item[]) {
  const top = new Map<number, Item[]>();
  const steps = new Map<number, Item[]>();
  for (const it of [...items].sort((a, b) => a.sort - b.sort || a.id - b.id)) {
    const map = it.parent_id == null ? top : steps;
    const key = it.parent_id ?? it.note_id;
    map.set(key, [...(map.get(key) ?? []), it]);
  }
  return { top, steps };
}

type S = Awaited<ReturnType<typeof import("./testStore").testStore>>["store"];

/** The store's lists are the reference's, and every list whose lines are the same is the very
 * list it was (`was`: the lists before the write). */
function expectLists(store: S, was?: { top: Map<number, Item[]>; steps: Map<number, Item[]> }) {
  const want = reference(store.items);
  const top = store.itemsByNote.snapshot();
  const steps = store.stepsOf.snapshot();
  expect(new Map([...top].map(([k, v]) => [k, v.map((i) => i.id)]))).toEqual(new Map([...want.top].map(([k, v]) => [k, v.map((i) => i.id)])));
  expect(new Map([...steps].map(([k, v]) => [k, v.map((i) => i.id)]))).toEqual(new Map([...want.steps].map(([k, v]) => [k, v.map((i) => i.id)])));
  // (The objects themselves, the ones the board has.)
  for (const [k, v] of want.top) expect(v.every((x, i) => x === top.get(k)![i])).toBe(true);
  for (const [k, v] of want.steps) expect(v.every((x, i) => x === steps.get(k)![i])).toBe(true);
  // (Read through `get`, as the board reads them.)
  for (const [k, v] of top) expect(store.itemsByNote.get(k)).toBe(v);
  for (const [k, v] of steps) expect(store.stepsOf.get(k)).toBe(v);
  if (was) {
    for (const [k, v] of top) {
      const old = was.top.get(k);
      if (old && old.length === v.length && old.every((x, i) => x === v[i])) expect(v).toBe(old);
    }
    for (const [k, v] of steps) {
      const old = was.steps.get(k);
      if (old && old.length === v.length && old.every((x, i) => x === v[i])) expect(v).toBe(old);
    }
  }
  return { top, steps };
}

describe("the store's lists of lines (S14)", () => {
  let store: S;
  beforeEach(async () => {
    vi.resetModules();
    const { testStore } = await import("./testStore");
    ({ store } = await testStore("?boards=sample"));
  });
  afterEach(() => vi.useRealTimers());

  it("start as the lines are", () => {
    expect(store.items.length).toBeGreaterThan(10);
    expect(store.stepsOf.snapshot().size).toBeGreaterThan(0);
    expectLists(store);
  });

  it("stay the lines as they are through any kind of write (changed in place, added, gone, moved, re-sorted)", () => {
    // A fixed series of pseudo-random writes (the same each run).
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
    const notes = [...new Set(store.items.map((i) => i.note_id))];
    let next = 900_000;
    for (let round = 0; round < 300; round++) {
      const before = expectLists(store);
      const items = store.items;
      const pick = items[rnd(items.length)];
      switch (rnd(8)) {
        case 0: // ticked (in place)
          store.items = items.map((x) => (x === pick ? { ...x, done_at: x.done_at ? null : 1 } : x));
          break;
        case 1: // a few edited at once (Move all)
          store.items = items.map((x, i) => (i % 5 === round % 5 ? { ...x, text: x.text + "." } : x));
          break;
        case 2: // added at the end, top line or step
          store.items = [...items, { ...pick, id: next++, sort: rnd(40), parent_id: rnd(3) ? null : pick.parent_id ?? pick.id, text: "new" }];
          break;
        case 3: // gone
          store.items = items.filter((x) => x !== pick);
          break;
        case 4: // moved to another note
          store.items = items.map((x) => (x === pick && x.parent_id == null ? { ...x, note_id: notes[rnd(notes.length)] } : x));
          break;
        case 5: // re-sorted
          store.items = items.map((x) => (x === pick ? { ...x, sort: rnd(40) } : x));
          break;
        case 6: // made a step / a top line again
          store.items = items.map((x) => (x === pick ? { ...x, parent_id: x.parent_id == null ? items[rnd(items.length)].id : null } : x));
          break;
        default: // read again in another order (the same lines)
          store.items = [...items].reverse();
      }
      expectLists(store, before);
    }
  });

  it("a tick through the store: its note gets a new list, every other note and line keeps its own", async () => {
    const before = expectLists(store);
    const it = store.items.find((i) => i.kind === "task" && i.parent_id == null && i.done_at == null && !i.repeat)!;
    await store.toggleDone(it);
    const after = expectLists(store, before);
    expect(after.top.get(it.note_id)).not.toBe(before.top.get(it.note_id));
    for (const [k, v] of after.top) if (k !== it.note_id) expect(v).toBe(before.top.get(k));
    for (const [k, v] of after.steps) expect(v).toBe(before.steps.get(k));
    // Undo and Redo: the same, each time.
    await store.undo();
    const undone = expectLists(store, after);
    expect(store.items.find((x) => x.id === it.id)!.done_at).toBeNull();
    for (const [k, v] of undone.top) if (k !== it.note_id) expect(v).toBe(before.top.get(k));
    await store.redo();
    expectLists(store, undone);
    expect(store.items.find((x) => x.id === it.id)!.done_at).not.toBeNull();
  });

  it("a step ticked: only its line's steps change, its note's lines stay the same list", async () => {
    const step = store.items.find((i) => i.parent_id != null && i.done_at == null)!;
    const before = expectLists(store);
    await store.toggleDone(step);
    const after = expectLists(store, before);
    expect(after.steps.get(step.parent_id!)).not.toBe(before.steps.get(step.parent_id!));
    for (const [k, v] of after.top) expect(v).toBe(before.top.get(k));
    await store.undo();
    expectLists(store, after);
    expect(store.items.find((x) => x.id === step.id)!.done_at).toBeNull();
  });

  it("an edit, a step added, a line deleted and their Undo: the lists follow, saved as before", async () => {
    const it = store.items.find((i) => i.kind === "task" && i.parent_id == null && !i.repeat)!;
    await store.editItem(it, "Edited by the S14 test");
    expectLists(store);
    expect(store.itemsByNote.get(it.note_id)!.find((x) => x.id === it.id)!.text).toBe("Edited by the S14 test");
    const step = await store.addStep(it, "A first step");
    expectLists(store);
    expect(store.stepsOf.get(it.id)!.some((x) => x.id === step!.id)).toBe(true);
    await store.deleteItem(it);
    expectLists(store);
    expect(store.itemsByNote.get(it.note_id)?.some((x) => x.id === it.id) ?? false).toBe(false);
    expect(store.stepsOf.get(it.id)).toBeUndefined();
    await store.undo();
    expectLists(store);
    expect(store.itemsByNote.get(it.note_id)!.some((x) => x.id === it.id)).toBe(true);
    // What the backend keeps is what the board shows.
    const shown = store.items.map((x) => x.id).sort();
    await store.reload();
    expect(store.items.map((x) => x.id).sort()).toEqual(shown);
    expectLists(store);
  });

  it("the Now card's, the hours' and the Inbox's lists stay the same list while their lines are the same", async () => {
    const ringing = store.ringing;
    const timed = store.timed;
    const waiting = store.inboxWaiting;
    // A write to a line none of them shows (an idea's words).
    const idea = store.items.find((i) => i.kind === "idea" && !store.inboxIds.has(i.note_id))!;
    store.items = store.items.map((x) => (x.id === idea.id ? { ...x, text: x.text + "!" } : x));
    expect(store.ringing).toBe(ringing);
    expect(store.timed).toBe(timed);
    expect(store.inboxWaiting).toBe(waiting);
  });
});
