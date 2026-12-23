// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A card's colour (`Note.ground`) on what else a note can be: a board, waiting in the Inbox, put away
// with its board, a page; and changes asked while another of the vault is on its way: a step put before
// another, a step of a task just deleted, a note moved as it becomes a board.
import { beforeEach, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
let s: Awaited<ReturnType<typeof testStore>>, th: typeof import("./things.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  th = await import("./things.svelte");
  await s.store.setView("work");
});
const note = (title: string) => s.store.notes.find((n) => n.title === title)!;
const saved = async (id: number) => (await s.api.loadAll()).notes.find((n) => n.id === id)!.ground;

it("a coloured note made a board and a note again, sent to the Inbox and back, keeps its colour, each Undo too", async () => {
  const { store } = s;
  const n = note("Launch");
  await store.setGround(n, "vivid:Coral");
  const is = async (where: string) => {
    const now = store.noteById(n.id)!;
    expect([store.whereOf(now).at, now.ground, await saved(n.id)]).toEqual([where, "vivid:Coral", "vivid:Coral"]);
  };
  await th.makeBoard(store.noteById(n.id)!);
  await is("board");
  await th.unmakeBoard(store.boardOfNote(store.noteById(n.id)!)!);
  await store.moveNoteTo(store.noteById(n.id)!, { space: "work", board: null, inbox: true });
  await is("inbox");
  await store.undo();
  await is("board");
  await store.reload();
  await is("board");
});

it("a board put away and back brings its cards back in their colours", async () => {
  const { store } = s;
  const [a, own] = [note("Launch"), note("Photos")];
  await store.setGround(a, "soft:Sky");
  await store.setGround(own, "vivid:Lemon");
  const site = store.places.find((p) => p.name === "Website")!;
  vi.spyOn(th.ends, "question").mockResolvedValue(true);
  await th.endBoard(site, "archive");
  expect(store.awayBoards.some((b) => b.place.id === site.id)).toBe(true);
  await th.boardBack(site);
  expect([store.noteById(a.id)!.ground, store.noteById(own.id)!.ground]).toEqual(["soft:Sky", "vivid:Lemon"]);
  expect([await saved(a.id), await saved(own.id)]).toEqual(["soft:Sky", "vivid:Lemon"]);
});

it("coloured while its move to a board is on its way: both kept, each taken back by its own Undo", async () => {
  const { store } = s;
  const n = note("Launch");
  const to = store.places.find((p) => p.name === "Trade shows")!;
  await Promise.all([store.moveNoteTo(n, { space: "work", board: to.id }), store.setGround(store.noteById(n.id)!, "vivid:Coral")]);
  expect([store.boardFor(store.noteById(n.id)!), store.noteById(n.id)!.ground, await saved(n.id)]).toEqual([to.id, "vivid:Coral", "vivid:Coral"]);
  // (The move is asked once its card has left, after the colour: taken back first.)
  await store.undo();
  expect([store.boardFor(store.noteById(n.id)!), store.noteById(n.id)!.ground]).toEqual([n.board_id, "vivid:Coral"]);
  await store.undo();
  expect([store.noteById(n.id)!.ground ?? "", await saved(n.id)]).toEqual(["", ""]);
});

it("a step put before another, then a tick asked before its answer: Undo takes the tick back first, then the step", async () => {
  const { store } = s;
  const task = store.items.find((i) => i.note_id === note("Launch").id && i.kind === "task" && i.parent_id == null && i.done_at == null)!;
  const last = (await store.addStep(task, "Last"))!;
  const other = store.items.find((i) => i.kind === "task" && i.parent_id == null && i.done_at == null && i.id !== task.id && !i.repeat)!;
  const [first] = await Promise.all([store.addStep(task, "First", last.id), store.toggleDone(other)]);
  const steps = () => store.items.filter((i) => i.parent_id === task.id).sort((a, b) => a.sort - b.sort).map((i) => i.text);
  expect(steps()).toEqual(["First", "Last"]);
  await store.undo();
  expect([store.items.find((i) => i.id === other.id)!.done_at, steps()]).toEqual([null, ["First", "Last"]]);
  await store.undo();
  expect(store.items.some((i) => i.id === first!.id)).toBe(false);
  expect(steps()).toEqual(["Last"]);
});

// (Found by the random stories, seed 5094: the step stayed on screen, in a file that no longer had it.)
it("a step still on its way as its task is deleted goes with it, and doesn't come up when the task is back", async () => {
  const { store } = s;
  const task = store.items.find((i) => i.note_id === note("Launch").id && i.kind === "task" && i.parent_id == null && i.done_at == null)!;
  const steps = () => store.items.filter((i) => i.parent_id === task.id);
  const kept = async () => (await s.api.loadAll()).items.filter((i) => i.parent_id === task.id);
  for (const back of [false, true]) {
    // (The step's answer comes last.)
    const real = s.api.createItem.bind(s.api);
    let answer!: () => void;
    const late = new Promise<void>((ok) => (answer = ok));
    (store as unknown as { api: typeof s.api }).api = { ...s.api, createItem: async (...a: Parameters<typeof real>) => ((async (r) => (await late, r))(await real(...a))) } as typeof s.api;
    const adding = store.addStep(store.items.find((i) => i.id === task.id)!, "Too late");
    await store.deleteItem(store.items.find((i) => i.id === task.id)!);
    if (back) await store.undo();
    answer();
    await adding;
    expect([steps(), await kept()]).toEqual([[], []]);
    if (!back) await store.undo();
    expect(store.items.some((i) => i.id === task.id)).toBe(true);
    expect([steps(), await kept()]).toEqual([[], []]);
  }
});

// (Found by the random stories, seed 3291: the board showed in the space it had left.)
it("moved to the other space's board as it becomes a board itself: its board goes along, on screen too", async () => {
  const { store } = s;
  const n = note("Launch");
  const to = store.places.find((p) => p.space === "personal" && p.kind === "board" && store.shown.has(p.id))!;
  const spaces = async () => {
    const own = store.boardOfNote(store.noteById(n.id)!);
    const all = await s.api.loadAll();
    return [store.noteById(n.id)!.space, own?.space, all.places!.find((p) => p.id === own?.id)?.space];
  };
  const made = th.makeBoard(n);
  await Promise.resolve();
  await Promise.all([made, store.moveNoteTo(store.noteById(n.id)!, { space: "personal", board: to.id })]);
  expect(await spaces()).toEqual(["personal", "personal", "personal"]);
  await store.undo();
  expect(await spaces()).toEqual(["work", "work", "work"]);
  await store.undo();
  expect([store.boardOfNote(store.noteById(n.id)!), store.boardFor(store.noteById(n.id)!)]).toEqual([undefined, n.board_id]);
});
