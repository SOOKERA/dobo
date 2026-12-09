// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The whole-app audit's data fixes (fixer A): a change made while an Undo runs is kept in the
// history, and an Undo waits for the change still being saved (M1); a line's change built on the
// line as it is now, never an older copy (M2); a pasted picture that can't be kept says so and
// leaves no stray line (M3); a picture removed has Undo (M4); a #tag's new note and its line are
// one step (board M2); the preview's backend as the app's (L5, L6); refusals said (L7).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { History } from "./history";
import type { Backend } from "./backend";
import type { Item, Picture } from "./types";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe("History: a change made while an undo runs", () => {
  const step = (label: string, run: () => Promise<void> | void = () => {}) => ({ label, undo: run, redo: run });

  it("is recorded once the undo is done, and the next undo takes it back", async () => {
    const h = new History();
    h.record(step("one"));
    const slow = step("two", () => sleep(30));
    h.record(slow);
    const going = h.undo();
    // (Meanwhile: a tick.)
    await sleep(5);
    h.record(step("tick"));
    expect(await going).toBe("two");
    // (Nothing to redo any more: the tick came after.)
    expect(h.canRedo).toBe(false);
    expect(await h.undo()).toBe("tick");
    expect(await h.undo()).toBe("one");
  });

  it("is recorded after a failed undo too, and can be forgotten while held", async () => {
    const h = new History();
    h.record(step("one", () => sleep(20).then(() => Promise.reject(new Error("no")))));
    const going = h.undo().catch(() => "failed");
    await sleep(5);
    const held = step("held");
    h.record(held);
    h.record(step("kept"));
    expect(h.forget(held)).toBe(true);
    expect(await going).toBe("failed");
    expect(await h.undo()).toBe("kept");
    expect(h.canUndo).toBe(false);
  });
});

async function start() {
  vi.resetModules();
  const { testStore } = await import("./testStore");
  const t = await testStore();
  const { guardWrites, onSaveFailed, writesInFlight } = await import("./backend");
  const store = t.store;
  const api = t.api;
  /** The backend with some of its calls slowed (inside the tracking of changes on their way, as
   * a slow disk would). */
  const slowed = (ms: Partial<Record<keyof Backend, number>>) => {
    const slow = { ...api } as Backend;
    for (const [name, wait] of Object.entries(ms) as [keyof Backend, number][]) {
      const run = api[name] as (...a: unknown[]) => Promise<unknown>;
      (slow as unknown as Record<string, unknown>)[name] = async (...a: unknown[]) => {
        await sleep(wait);
        return run(...a);
      };
    }
    (store as unknown as { api: Backend }).api = guardWrites(slow);
  };
  const inbox = await store.inboxId(store.space);
  const add = async (text: string, noteId = inbox) => (await store.addLine(noteId, text, "task"))!;
  const line = (id: number) => store.items.find((x) => x.id === id);
  return { store, api, slowed, add, line, inbox, guardWrites, onSaveFailed, writesInFlight };
}

describe("Undo and changes on their way (data M1)", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("a tick made while an Undo runs is undone by the next Ctrl+Z, never the step before it", async () => {
    const { store, slowed, add, line } = await start();
    const a = await add("Alpha");
    const b = await add("Bravo");
    await store.deleteItem(line(a.id)!);
    slowed({ restore: 50 });
    const undoing = store.undo();
    await sleep(10);
    await store.toggleDone(line(b.id)!);
    await undoing;
    expect(line(a.id)).toBeTruthy();
    expect(line(b.id)!.done_at).not.toBeNull();
    // The next Ctrl+Z takes back the tick: Bravo stays, open.
    await store.undo();
    expect(line(b.id)).toBeTruthy();
    expect(line(b.id)!.done_at).toBeNull();
    expect(line(a.id)).toBeTruthy();
    // Nothing to redo but the tick (Alpha's delete never replayed over it).
    await store.redo();
    expect(line(b.id)!.done_at).not.toBeNull();
    expect(line(a.id)).toBeTruthy();
    expect(store.history.canRedo).toBe(false);
  });

  it("Ctrl+Z pressed while a tick is still being saved undoes the tick", async () => {
    const { store, slowed, add, line } = await start();
    const b = await add("Bravo");
    slowed({ updateItem: 40 });
    const ticking = store.toggleDone(line(b.id)!);
    await sleep(5);
    await store.undo();
    await ticking;
    expect(line(b.id)).toBeTruthy();
    expect(line(b.id)!.done_at).toBeNull();
    expect(store.toast && typeof store.toast.text === "function" ? store.toast.text() : store.toast?.text).toBe("Task back to do");
  });

  it("an Undo's own writes record nothing", async () => {
    const { store, add, line } = await start();
    const a = await add("Alpha");
    await store.deleteItem(line(a.id)!);
    await store.undo();
    expect(line(a.id)).toBeTruthy();
    // One step to redo (the delete), nothing else in between.
    await store.redo();
    expect(line(a.id)).toBeUndefined();
    await store.undo();
    await store.undo();
    // (Then "Task added" taken back: Alpha gone, and nothing more.)
    expect(line(a.id)).toBeUndefined();
  });
});

describe("A line's change from an older copy (data M2)", () => {
  it("a task done from its notification stays done when a held copy is given a time or moved", async () => {
    const { store, api, add, line } = await start();
    const t = await add("Call the dentist");
    const copy = structuredClone($state_snapshot(line(t.id)!));
    await store.answer(line(t.id)!, "done");
    expect(line(t.id)!.done_at).not.toBeNull();
    const at = new Date(2030, 0, 1, 11, 30).getTime();
    await store.setDue(copy, at);
    let saved = (await api.loadAll()).items.find((x) => x.id === t.id)!;
    expect(saved.done_at).not.toBeNull();
    expect(saved.due_at).toBe(at);
    const other = store.notes.find((n) => n.id !== t.note_id && !n.archived)!;
    await store.moveItem(copy, { noteId: other.id, parentId: null });
    saved = (await api.loadAll()).items.find((x) => x.id === t.id)!;
    expect(saved.done_at).not.toBeNull();
    expect(saved.note_id).toBe(other.id);
  });

  it("the words being typed still go with Make it an idea", async () => {
    const { store, add, line } = await start();
    const t = await add("Draft");
    await store.flipKind({ ...line(t.id)!, text: "Draft the plan" });
    expect(line(t.id)).toMatchObject({ kind: "idea", text: "Draft the plan" });
  });
});

/** Stand-in for `$state.snapshot` (the rows are plain objects in these tests). */
function $state_snapshot<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

describe("A #tag no note answers to (board M2)", () => {
  it("makes the note and the line as one step, said with Undo", async () => {
    const { store } = await start();
    const had = store.notes.length;
    const it = (await store.capture("Buy milk #groceries", "task"))!;
    const note = store.notes.find((n) => n.id === it.note_id)!;
    expect(note.title).toBe("Groceries");
    expect(store.notes.length).toBe(had + 1);
    const words = store.toast && typeof store.toast.text === "function" ? store.toast.text() : store.toast?.text;
    expect(String(words)).toContain("Groceries");
    expect(store.toast?.action).toBeTruthy();
    await store.undo();
    expect(store.notes.some((n) => n.id === note.id)).toBe(false);
    expect(store.items.some((x) => x.id === it.id)).toBe(false);
    await store.redo();
    expect(store.notes.some((n) => n.id === note.id)).toBe(true);
    expect(store.items.some((x) => x.id === it.id)).toBe(true);
  });
});

describe("Pasted pictures (data M3)", () => {
  const png = (bytes: number) => ({ size: bytes, type: "image/png", arrayBuffer: async () => new Uint8Array(Math.min(bytes, 8)).buffer }) as unknown as Blob;

  it("one too big is said, and no line is made for it", async () => {
    const { store, inbox } = await start();
    const had = store.items.length;
    expect(await store.pastePictures(inbox, [png(41_000_000)], "Picture")).toBe(false);
    expect(store.items.length).toBe(had);
    const words = typeof store.toast?.text === "function" ? store.toast.text() : store.toast?.text;
    expect(String(words)).toContain("40 MB");
  });

  it("a line whose pictures all fail goes again; one kept stays with its line", async () => {
    const { store, api, inbox } = await start();
    const had = store.items.length;
    const save = api.savePicture;
    (store as unknown as { api: Backend }).api = { ...api, savePicture: () => Promise.reject("The disk is full") } as Backend;
    expect(await store.pastePictures(inbox, [png(10)], "Picture")).toBe(false);
    expect(store.items.length).toBe(had);
    expect((await api.loadAll()).items.length).toBe(had);
    expect(String(store.toast?.text)).toContain("disk is full");
    (store as unknown as { api: Backend }).api = { ...api, savePicture: save } as Backend;
    expect(await store.pastePictures(inbox, [png(10), png(41_000_000)], "Picture")).toBe(true);
    expect(store.items.length).toBe(had + 1);
    const it = store.items[store.items.length - 1];
    expect(store.pictures.filter((p) => p.item_id === it.id).length).toBe(1);
  });
});

describe("A picture removed (data M4)", () => {
  it("is said with Undo; Undo puts it back where it was, Redo removes it again", async () => {
    const { store, api, inbox } = await start();
    const blob = { size: 4, type: "image/png", arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } as unknown as Blob;
    const p1 = (await store.addPictureBlob(inbox, null, blob))!;
    const p2 = (await store.addPictureBlob(inbox, null, blob))!;
    const order = () => store.pictures.filter((p) => p.note_id === inbox).map((p) => p.id);
    expect(order()).toEqual([p1.id, p2.id]);
    await store.deletePicture(p1);
    expect(order()).toEqual([p2.id]);
    expect(store.toast?.action).toBeTruthy();
    await store.undo();
    expect(order()).toEqual([p1.id, p2.id]);
    expect((await api.loadAll()).pictures!.some((p: Picture) => p.id === p1.id)).toBe(true);
    await store.redo();
    expect(order()).toEqual([p2.id]);
    expect((await api.loadAll()).pictures!.some((p: Picture) => p.id === p1.id)).toBe(false);
  });
});

describe("The preview's backend as the app's (data L5, L6)", () => {
  it("a line moved to another note takes its steps of steps and their pictures", async () => {
    const { store, api, add, line, inbox } = await start();
    const t = await add("Trip");
    const s = (await store.addStep(line(t.id)!, "Hotel"))!;
    const ss = (await api.createItem({ noteId: inbox, kind: "task", text: "Pay", parentId: s.id })) as Item;
    await api.savePicture(inbox, ss.id, new Uint8Array([1]), "png");
    const other = store.notes.find((n) => n.id !== inbox && !n.archived)!;
    await api.updateItem({ ...line(t.id)!, note_id: other.id });
    const all = await api.loadAll();
    expect(all.items.find((x) => x.id === ss.id)!.note_id).toBe(other.id);
    expect(all.pictures!.find((p: Picture) => p.item_id === ss.id)!.note_id).toBe(other.id);
  });

  it("a tick quiets its steps' rings; an answer to a done task changes nothing; a restore keeps the live rings", async () => {
    const { store, api, add, line } = await start();
    const t = await add("Trip");
    const s = (await store.addStep(line(t.id)!, "Hotel"))!;
    // (Its step ringing.)
    await api.restore([], [{ ...line(s.id)!, ring_state: "ringing", due_at: Date.now() - 60_000 }], []);
    await api.updateItem({ ...line(t.id)!, done_at: Date.now() });
    let all = await api.loadAll();
    expect(all.items.find((x) => x.id === s.id)!.ring_state).toBe("");
    const done = all.items.find((x) => x.id === t.id)!;
    expect(await api.answerRing(t.id, "snooze:10")).toMatchObject({ done_at: done.done_at, snooze_until: done.snooze_until });
    // A restore of a line still there keeps its own ring fields.
    await api.restore([], [{ ...all.items.find((x) => x.id === s.id)!, ring_state: "ringing", rings: 3 }], []);
    all = await api.loadAll();
    expect(all.items.find((x) => x.id === s.id)).toMatchObject({ ring_state: "", rings: 0 });
  });
});

describe("Refusals said (data L7)", () => {
  it("an answer to a reminder that can't be saved is told", async () => {
    const { guardWrites, onSaveFailed } = await start();
    const told: unknown[] = [];
    onSaveFailed((e) => told.push(e));
    const b = guardWrites({ answerRing: () => Promise.reject("refused"), inboxFor: () => Promise.reject("no"), dropEmptyInbox: () => Promise.reject("no") } as unknown as Backend);
    await expect(b.answerRing(1, "done")).rejects.toBe("refused");
    await expect(b.inboxFor("work")).rejects.toBe("no");
    await expect(b.dropEmptyInbox(1)).rejects.toBe("no");
    expect(told).toEqual(["refused", "no", "no"]);
  });

  it("a change on its way is listed until it is answered", async () => {
    const { guardWrites, writesInFlight } = await start();
    let answer!: () => void;
    const b = guardWrites({ updateItem: () => new Promise<void>((r) => (answer = r)) } as unknown as Backend);
    const p = b.updateItem({} as Item);
    expect(writesInFlight().length).toBe(1);
    answer();
    await p;
    await sleep(0);
    expect(writesInFlight().length).toBe(0);
  });
});
