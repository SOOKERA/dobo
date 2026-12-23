// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Release 1.5.7 audit, steps: the field kept where it is when it is open (M1), drawn with the open
// steps when done ones are kept at the end (M2), places given again only around the spot and only
// once saved (L1, L3), a step never twice on the board (L2), kept words back under their step (L5).
import { describe, expect, it, vi } from "vitest";
import { stepFieldAt, stepRespace } from "./noteAdd";
import type { Backend } from "./backend";
import type { Item } from "./types";
import row from "../components/ItemRow.svelte?raw";

const order = (xs: { id: number; sort: number }[]) => [...xs].sort((a, b) => a.sort - b.sort || a.id - b.id).map((x) => x.id);
/** The steps with the new one (id 0) at its place, in their order. */
const withNew = (xs: { id: number; sort: number }[], plan: NonNullable<ReturnType<typeof stepRespace>>) => {
  const moved = new Map(plan.places.map((p) => [p.id, p.sort]));
  return order([...xs.map((x) => ({ id: x.id, sort: moved.get(x.id) ?? x.sort })), { id: 0, sort: plan.sort }]);
};

describe("places given again around a spot with no room (stepRespace)", () => {
  it("only the steps around it move, the others keep theirs, the order the same", () => {
    // (A chain typed under 12, halved down to no room before 13.)
    const xs = [
      { id: 1, sort: 10 },
      { id: 2, sort: 11 },
      { id: 3, sort: 12 },
      { id: 4, sort: 13 - 2e-7 },
      { id: 5, sort: 13 },
      { id: 6, sort: 14 },
    ];
    const plan = stepRespace(xs, 5)!;
    expect(withNew(xs, plan)).toEqual([1, 2, 3, 4, 0, 5, 6]);
    const moved = plan.places.map((p) => p.id);
    expect(moved).not.toContain(1);
    expect(moved).not.toContain(2);
    expect(moved).not.toContain(6);
    // (Room again on both sides of the new one.)
    const now = new Map([...xs.map((x) => [x.id, x.sort] as const), ...plan.places.map((p) => [p.id, p.sort] as const)]);
    expect(plan.sort - now.get(4)!).toBeGreaterThan(1e-3);
    expect(now.get(5)! - plan.sort).toBeGreaterThan(1e-3);
  });
  it("all at the same place: the ones before `before` go below it, it and the ones after it stay", () => {
    const xs = [1, 2, 3, 4].map((id) => ({ id, sort: 12 }));
    const plan = stepRespace(xs, 3)!;
    expect(withNew(xs, plan)).toEqual([1, 2, 0, 3, 4]);
    expect(plan.places.map((p) => p.id).sort()).toEqual([1, 2]);
  });
  it("places stay inside the range the moved steps had, `before` staying while there is room below (audit 2, L1)", () => {
    // (P, X a hair under L, L, then M deleted: X and the new step between P and L, L where it was.)
    const xs = [
      { id: 1, sort: 12 },
      { id: 2, sort: 13 - 1e-7 },
      { id: 3, sort: 13 },
    ];
    const plan = stepRespace(xs, 3)!;
    expect(withNew(xs, plan)).toEqual([1, 2, 0, 3]);
    expect(plan.places.map((p) => p.id)).toEqual([2]);
    expect(plan.sort).toBeGreaterThan(12);
    expect(plan.sort).toBeLessThan(13);
    // (No room below at all: the run grows upward, between two steps that stay.)
    const up = [
      { id: 1, sort: 5 },
      { id: 2, sort: 5 + 1e-7 },
      { id: 3, sort: 9 },
    ];
    const p2 = stepRespace(up, 2)!;
    expect(withNew(up, p2)).toEqual([1, 0, 2, 3]);
    for (const p of [...p2.places, { id: 0, sort: p2.sort }]) {
      expect(p.sort).toBeGreaterThan(5);
      expect(p.sort).toBeLessThan(9);
    }
  });
  it("at the end or the start, the room past them is used", () => {
    const end = [
      { id: 1, sort: 0 },
      { id: 2, sort: 5 },
      { id: 3, sort: 5 },
    ];
    expect(withNew(end, stepRespace(end, 3)!)).toEqual([1, 2, 0, 3]);
    expect(stepRespace(end, 3)!.places.some((p) => p.id === 1)).toBe(false);
    const start = [
      { id: 1, sort: 2 },
      { id: 2, sort: 2 },
      { id: 3, sort: 9 },
    ];
    expect(withNew(start, stepRespace(start, 2)!)).toEqual([1, 0, 2, 3]);
    expect(stepRespace(start, 2)!.places.some((p) => p.id === 3)).toBe(false);
    expect(stepRespace(start, 7)).toBeNull();
  });
});

describe("where a task's steps' field is drawn (stepFieldAt)", () => {
  const s = (id: number, sort: number, done = false) => ({ id, sort, done_at: done ? 1 : null });
  it("done steps kept at the end: with no step under it, after the last open one, before the done ones", () => {
    // (Shown: the open ones, then the done ones.)
    const shown = [s(3, 12), s(4, 13), s(1, 10, true), s(2, 11, true)];
    expect(stepFieldAt(shown, null, null, true)).toBe(2);
    expect(stepFieldAt(shown, null, null, false)).toBe(4);
    // (Every step done: first.)
    expect(stepFieldAt([s(1, 10, true)], null, null, true)).toBe(0);
    // (A step just ticked keeping its place a moment: after the open one below it.)
    expect(stepFieldAt([s(1, 10), s(2, 11, true), s(3, 12), s(4, 13, true)], null, null, true)).toBe(3);
  });
  it("under a step: after it and the open ones come in since, before the next as saved", () => {
    const shown = [s(1, 10), s(5, 10.5), s(6, 10.75), s(2, 11), s(3, 12)];
    expect(stepFieldAt(shown, 1, 2, false)).toBe(3);
    expect(stepFieldAt(shown, 2, 3, false)).toBe(4);
    // (Its step gone: last.)
    expect(stepFieldAt(shown, 9, null, false)).toBe(5);
  });
});

describe("the steps' field in its row (ItemRow)", () => {
  it("open already, it is moved only by a step's Enter, and refocused once in its new place (M1)", () => {
    expect(row).toMatch(/const moves = fresh \|\| after != null;\s+if \(moves\) \{/);
    expect(row).toMatch(/if \(moves\) \{\s+shifting = true;\s+void tick\(\)\.then\(\(\) => \(\(shifting = false\), back\(\)\)\);\s+\} else back\(\);/);
    // (Moved with the keyboard in it, a step's "Add a step below": that blur isn't its leaving.)
    expect(row).toMatch(/else if \(stepInput && \(moves \|\| document\.activeElement !== stepInput\)\) \{/);
    expect(row).toMatch(/function stepLeft\(\) \{\s+if \(shifting\) return;/);
  });
  it("words kept come back under the step they were typed under (L5)", () => {
    expect(row).toMatch(/if \(fresh && after == null && keptAt && keptStep\(item\.id\)\) \(\{ after, before \} = keptAt\);/);
    expect(row).toMatch(/keepStep\(item\.id, t\);\s+keptAt = at;/);
    expect(row).toMatch(/if \(words\.trim\(\)\) keptAt = here\(\);/);
    // (Its step before only while it still comes after the one it was typed under; audit 2, L2.)
    expect(row).toMatch(/const b = a && was && \(was\.sort > a\.sort \|\| \(was\.sort === a\.sort && was\.id > a\.id\)\) \? was\.id : stepAfterBySort\(steps, a\?\.id \?\? -1\);/);
  });
});

async function start() {
  vi.resetModules();
  const { testStore } = await import("./testStore");
  const { store, api } = await testStore();
  const inbox = await store.inboxId(store.space);
  const task = (await store.addLine(inbox, "Move house", "task"))!;
  const steps: Item[] = [];
  for (const t of ["Book the van", "Pack the books", "Pack the kitchen", "Label everything"]) steps.push((await store.addStep(store.items.find((x) => x.id === task.id)!, t))!);
  /** Its steps' places, put in the file and read again. */
  const place = async (sorts: number[]) => {
    for (const [i, x] of steps.entries()) await api.updateItem({ ...(await api.loadAll()).items.find((y) => y.id === x.id)!, sort: sorts[i] });
    await store.reload();
  };
  const kids = () => store.items.filter((x) => x.parent_id === task.id);
  const shown = () => order(kids()).map((id) => kids().find((x) => x.id === id)!.text);
  const saved = async () => {
    const all = (await api.loadAll()).items.filter((x: Item) => x.parent_id === task.id);
    return order(all).map((id) => all.find((x: Item) => x.id === id)!.text);
  };
  const parent = () => store.items.find((x) => x.id === task.id)!;
  return { store, api, steps, place, kids, shown, saved, parent };
}

describe("a step added just before another, no room left (store addStep)", () => {
  it("the steps around the spot get new places, the others keep theirs (L3)", async () => {
    const { store, steps, place, kids, shown, saved, parent } = await start();
    await place([10, 11, 12, 12]);
    await store.addStep(parent(), "Tape", steps[3].id);
    expect(shown()).toEqual(["Book the van", "Pack the books", "Pack the kitchen", "Tape", "Label everything"]);
    expect(await saved()).toEqual(shown());
    expect(kids().find((x) => x.id === steps[0].id)!.sort).toBe(10);
  });

  it("an Undo of a delete made before it keeps the order, at the end too (audit 2, L1)", async () => {
    const { store, steps, place, shown, parent } = await start();
    // (P, X a hair under L, L, M.)
    await place([12, 13 - 1e-7, 13, 14]);
    await store.deleteItem(store.items.find((x) => x.id === steps[3].id)!);
    await store.addStep(parent(), "Tape", steps[2].id);
    expect(shown()).toEqual(["Book the van", "Pack the books", "Tape", "Pack the kitchen"]);
    await store.undo();
    await store.undo();
    expect(shown()).toEqual(["Book the van", "Pack the books", "Pack the kitchen", "Label everything"]);
  });

  it("a long chain under the step before the last: the last one keeps its place (audit 2, L1)", async () => {
    const { store, steps, place, kids, shown, saved, parent } = await start();
    await place([10, 11, 12, 13]);
    const typed: string[] = [];
    for (let k = 0; k < 24; k++) {
      typed.push("c" + k);
      await store.addStep(parent(), "c" + k, steps[3].id);
    }
    expect(shown()).toEqual(["Book the van", "Pack the books", "Pack the kitchen", ...typed, "Label everything"]);
    expect(await saved()).toEqual(shown());
    const sortOf = (id: number) => kids().find((x) => x.id === id)!.sort;
    expect([sortOf(steps[0].id), sortOf(steps[1].id), sortOf(steps[2].id), sortOf(steps[3].id)]).toEqual([10, 11, 12, 13]);
  });

  it("an Undo of a move made before it keeps the order (L3)", async () => {
    const { store, steps, place, shown, parent } = await start();
    await place([10, 11, 12, 12]);
    await store.moveLine(store.items.find((x) => x.id === steps[0].id)!, 1);
    expect(shown()).toEqual(["Pack the books", "Book the van", "Pack the kitchen", "Label everything"]);
    await store.addStep(parent(), "Tape", steps[3].id);
    // (The step's add, then the move.)
    await store.undo();
    await store.undo();
    expect(shown()).toEqual(["Book the van", "Pack the books", "Pack the kitchen", "Label everything"]);
  });

  it("a place refused: the step goes last, once; the others as they were in the file (L1, L2)", async () => {
    const { store, api, steps, place, kids, shown, saved, parent } = await start();
    await place([10, 12, 12, 12]);
    const was = await saved();
    // (The books' new place saved, the kitchen's refused, the notes read again meanwhile, as the
    // guard does: the books' is put back.)
    const update = api.updateItem.bind(api);
    let refused = 0;
    (store as unknown as { api: Backend }).api = {
      ...api,
      updateItem: async (it: Item, ...rest: unknown[]) => {
        if (it.id === steps[2].id && it.sort !== 12 && !refused++) {
          await store.reload();
          throw new Error("refused");
        }
        return (update as (...a: unknown[]) => Promise<Item>)(it, ...rest);
      },
    } as Backend;
    const s = (await store.addStep(parent(), "Tape", steps[3].id))!;
    expect(refused).toBe(1);
    expect(kids().filter((x) => x.id === s.id)).toHaveLength(1);
    expect(shown()).toEqual([...was, "Tape"]);
    expect(await saved()).toEqual([...was, "Tape"]);
    expect((await api.loadAll()).items.find((x: Item) => x.id === steps[1].id)!.sort).toBe(12);
  });

  it("the notes read again while it is placed: on the board once (L2)", async () => {
    const { store, api, steps, kids, parent } = await start();
    // (Read between its making and its place, in the order asked, as Rust does them: turns.ts.)
    const create = api.createItem.bind(api);
    let read = 0;
    (store as unknown as { api: Backend }).api = {
      ...api,
      createItem: async (o: Parameters<Backend["createItem"]>[0]) => {
        const it = await create(o);
        await store.reload();
        read = kids().filter((x) => x.id === it.id).length;
        return it;
      },
    } as Backend;
    const s = (await store.addStep(parent(), "Tape", steps[2].id))!;
    expect(read).toBe(1);
    expect(kids().filter((x) => x.id === s.id)).toHaveLength(1);
    expect(kids().find((x) => x.id === s.id)!.sort).toBeLessThan(kids().find((x) => x.id === steps[2].id)!.sort);
  });
});
