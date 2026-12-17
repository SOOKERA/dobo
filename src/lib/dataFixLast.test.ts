// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The last fix round's data fixes: an Undo pressed while a delete (or the Inbox) is still being
// read waits for that change (L1); a step only partly undone while a change was made meanwhile
// stays reachable, and the toast says the way back it really has (L2); the preview's untick waits
// a minute, as the app's (L4). (L3, the backups' one ranking, is tested in backup.rs.)
import { beforeEach, describe, expect, it, vi } from "vitest";
import { History, KeptStep } from "./history";
import type { Backend } from "./backend";
import type { Item } from "./types";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const words = (w: unknown) => (typeof w === "function" ? (w as () => string)() : w);

async function start() {
  vi.resetModules();
  const { testStore } = await import("./testStore");
  const t = await testStore();
  const { guardWrites } = await import("./backend");
  const store = t.store;
  const api = t.api;
  /** The backend with some of its calls slowed (inside the tracking of changes on their way). */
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
  return { store, api, slowed, add, line, inbox };
}

describe("An Undo pressed while a change is still reading (fix audit data L1)", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("during a note's delete: the delete is taken back, never the step before it", async () => {
    const { store, slowed, add, line, inbox } = await start();
    const a = await add("Alpha");
    const note = store.notes.find((n) => n.id !== inbox && !n.archived && !store.inboxIds.has(n.id))!;
    // (Into the Trash now: its trip there is what is slowed.)
    slowed({ trashNotes: 40 });
    const deleting = store.deleteNote(note);
    await sleep(5);
    await store.undo();
    await deleting;
    expect(store.notes.some((n) => n.id === note.id && !n.archived)).toBe(true);
    expect(store.trash.has(note.id)).toBe(false);
    expect(line(a.id)).toBeTruthy();
    // (Then Alpha's "Task added", and the delete is what Redo does again.)
    expect(store.history.canRedo).toBe(true);
    await store.redo();
    expect(store.trash.has(note.id)).toBe(true);
    expect(store.notes.some((n) => n.id === note.id && !n.archived)).toBe(false);
    expect(line(a.id)).toBeTruthy();
  });

  it("while the Inbox is read again: the line filed into it is what Undo takes back", async () => {
    const { store, slowed, add, line, inbox } = await start();
    const a = await add("Alpha");
    // (The Inbox not among the notes shown: read again before the line goes in.)
    store.notes = store.notes.filter((n) => n.id !== inbox);
    slowed({ loadAll: 40 });
    const filing = store.capture("Bravo", "task");
    await sleep(5);
    await store.undo();
    const b = await filing;
    expect(b).toBeTruthy();
    expect(line(b!.id)).toBeUndefined();
    expect(line(a.id)).toBeTruthy();
  });
});

describe("A step only partly undone while a change is made (fix audit data L2)", () => {
  const plain = (label: string) => ({ label, undo: () => {}, redo: () => {} });
  /** A step whose undo (or redo) does some of its lines and then fails, after `ms`. */
  const halfway = (label: string, ms = 20, fails: "undo" | "redo" = "undo", Kept = KeptStep) => {
    const tries = { undo: 0, redo: 0 };
    const run = (way: "undo" | "redo") => async () => {
      tries[way]++;
      await sleep(ms);
      if (way === fails && tries[way] === 1) throw new Kept(new Error("disk full"), true);
    };
    return { step: { label, undo: run("undo"), redo: run("redo") }, tries };
  };

  it("stays in Undo under the change made meanwhile, its Undo run again after it", async () => {
    const h = new History();
    h.record(plain("one"));
    const { step, tries } = halfway("two");
    h.record(step);
    const going = h.undo().catch((e) => e);
    await sleep(5);
    h.record(plain("tick"));
    const e = await going;
    expect(e).toBeInstanceOf(KeptStep);
    expect((e as KeptStep).behind).toBe(true);
    // (Nothing to redo: the tick came after. The step isn't lost for all that.)
    expect(h.canRedo).toBe(false);
    expect(await h.undo()).toBe("tick");
    expect(await h.undo()).toBe("two");
    expect(tries.undo).toBe(2);
    expect(await h.undo()).toBe("one");
    expect(await h.undo()).toBeNull();
  });

  it("without a change meanwhile: kept the other way, as before", async () => {
    const h = new History();
    const { step } = halfway("two", 5);
    h.record(step);
    const e = await h.undo().catch((x) => x);
    expect((e as KeptStep).behind).toBe(false);
    expect(h.canRedo).toBe(true);
    expect(await h.redo()).toBe("two");
  });

  it("a Redo partly done with a change meanwhile: undone whole after that change", async () => {
    const h = new History();
    const { step } = halfway("two", 20, "redo");
    h.record(step);
    expect(await h.undo()).toBe("two");
    const going = h.redo().catch((e) => e);
    await sleep(5);
    h.record(plain("tick"));
    expect(((await going) as KeptStep).behind).toBe(true);
    expect(await h.undo()).toBe("tick");
    expect(await h.undo()).toBe("two");
  });

  it("the toast offers Undo with the order to press it, never a Redo that isn't there", async () => {
    const { store } = await start();
    // (The store's own History module: loaded again with it.)
    const { KeptStep: Kept } = await import("./history");
    const { step } = halfway("Task added", 20, "undo", Kept);
    store.history.record(step);
    const undoing = store.undo();
    await sleep(5);
    store.history.record(plain("Renamed"));
    await undoing;
    expect(words(store.toast!.text)).toBe("Only partly undone. Undo twice for the rest (Error: disk full)");
    expect(words(store.toast!.action!.label)).toBe("Undo");
    expect(store.history.canRedo).toBe(false);
  });

  it("its words in French, written for French readers", async () => {
    const { tIn } = await import("./i18n.svelte");
    expect(tIn("fr", "Only partly undone. Undo twice for the rest ({error})", { error: "disque plein" })).toBe(
      "Annulation incomplète. Annulez deux fois pour le reste (disque plein)",
    );
    expect(tIn("fr", "Only partly redone. Undo twice to take it all back ({error})", { error: "disque plein" })).toBe(
      "Rétablissement incomplet. Annulez deux fois pour tout défaire (disque plein)",
    );
  });
});

describe("The preview's untick waits a minute (fix audit data L4)", () => {
  it("a task past its time, unticked (or its tick undone), rings again only a minute later", async () => {
    const { api, add, line } = await start();
    const t = await add("Reply to the email");
    const now = Date.now();
    await api.updateItem({ ...line(t.id)!, due_at: now - 5 * 60_000 } as Item);
    const ticked = (await api.updateItem({ ...(await api.loadAll()).items.find((x) => x.id === t.id)!, done_at: now })) as Item;
    expect(ticked.done_at).not.toBeNull();
    await api.updateItem({ ...ticked, done_at: null });
    const back = (await api.loadAll()).items.find((x) => x.id === t.id)!;
    expect(back.done_at).toBeNull();
    expect(back.ring_state).toBe("");
    expect(back.snooze_until).toBeGreaterThanOrEqual(now + 59_000);
    expect(back.snooze_until).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it("one whose time is still to come rings at its time, with no wait", async () => {
    const { api, add, line } = await start();
    const t = await add("Later today");
    await api.updateItem({ ...line(t.id)!, due_at: Date.now() + 3_600_000 } as Item);
    const ticked = (await api.updateItem({ ...(await api.loadAll()).items.find((x) => x.id === t.id)!, done_at: Date.now() })) as Item;
    await api.updateItem({ ...ticked, done_at: null });
    expect((await api.loadAll()).items.find((x) => x.id === t.id)!.snooze_until).toBeNull();
  });
});
