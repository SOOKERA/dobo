// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The wake over the sample wall (the Wall W3b), as the store gives it: "Material rework" all done
// wakes "Walkthrough Hangars Y"; Next's one Up next by the space showing; the Now card's Up next
// entry through a tick from anywhere (a notification's Done arrives as `upsertItem`, a board's tick
// is an Undo step), its Undo, a dismissal kept across a restart, a new tick showing it again;
// Later… on the first open task (the When path's own step, the entry put away with it: its Undo
// shows it again); and the `wall_seen` keys pruned at the start (gone threads, deleted notes, of a
// thread the last and those whose time a task still holds), never mid-session, never for a card not
// done just now (W3b fix round: M1, M3, M4); no chain of Undos bringing back a reminder put away,
// and a refused write said (W3b extra round: L1, L4).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import type { Item, Note } from "./types";
import type { Backend } from "./backend";

let s: Awaited<ReturnType<typeof testStore>>;
let wall: typeof import("./wall.svelte").wall;
let up: typeof import("./upNext");
let board: string;
beforeAll(async () => {
  s = await testStore("?wall=sample");
  ({ wall } = await import("./wall.svelte"));
  up = await import("./upNext");
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id);
});
afterEach(() => vi.restoreAllMocks());

const note = (title: string): Note => s.store.notes.find((n) => n.title === title && n.board_id === Number(board))!;
const lines = (title: string): Item[] => s.store.itemsByNote.get(note(title).id) ?? [];
const line = (title: string, text: string): Item => lines(title).find((i) => i.text === text)!;
const thread = () => wall.linksOf(board).find((l) => l.from_item === wall.noteRow(board, note("Material rework").id)!.id && l.to_item === wall.noteRow(board, note("Walkthrough Hangars Y").id)!.id)!;
const nexts = () => s.store.nowList.flatMap((e) => (e.kind === "next" ? [e] : []));
/** A tick as a notification's Done brings it: `item-updated`, no step of the board's. */
const fromOutside = (it: Item, done_at: number | null) => s.store.upsertItem({ ...it, done_at });
/** The start again (the settings as the file has them, pruned: store `init`). */
const restart = () => s.store.reload({ tidy: true });

describe("the sample wall's thread wakes its next card", () => {
  it("Material rework all done: Walkthrough is woken, at its latest tick", () => {
    const at = Math.max(...lines("Material rework").map((i) => i.done_at!));
    expect(wall.wokenAt(note("Walkthrough Hangars Y").id)).toBe(at);
    expect(wall.wokenAt(note("Review with Chanel").id)).toBeNull();
  });

  it("Next: one Up next, in front, of the space showing (none in Personal; Work's in All)", async () => {
    await s.store.setView("work");
    expect(s.store.upNext?.note).toBe(note("Walkthrough Hangars Y").id);
    await s.store.setView("personal");
    expect(s.store.upNext).toBeNull();
    await s.store.setView("all");
    expect(s.store.upNext?.note).toBe(note("Walkthrough Hangars Y").id);
    await s.store.setView("work");
  });

  it("Next's entries: the Up next first, then the timed tasks, each kept the same while it is", async () => {
    const { nextEntries } = await import("./nextLine");
    const n = note("Walkthrough Hangars Y");
    const timed = s.store.timed.slice(0, 3);
    const first = nextEntries(n, timed, []);
    expect(first.map((e) => e.key)).toEqual([`up:${n.id}`, ...timed.map((i) => `item:${i.id}`)]);
    expect(nextEntries(n, timed, first)).toBe(first);
    const second = nextEntries(undefined, timed, first);
    expect(second.map((e) => e.key)).toEqual(timed.map((i) => `item:${i.id}`));
    expect(second[0]).toBe(first[1]);
  });

  it("the woken card archived: the wake goes with it, and comes back with it", async () => {
    const n = note("Walkthrough Hangars Y");
    await s.store.archive(n);
    expect(wall.wokenAt(n.id)).toBeNull();
    expect(await s.store.history.undo()).toBeTruthy();
    expect(wall.wokenAt(n.id)).not.toBeNull();
  });

  it("the finished card archived (M3): its next stays woken, at the same time, with the same key; put back, the same", async () => {
    const n = note("Walkthrough Hangars Y");
    const was = wall.woken.get(n.id)!;
    const key = was.by[0].key;
    const id = note("Material rework").id;
    const src = () => s.store.notes.find((x) => x.id === id)!;
    await s.store.archive(src());
    expect(src().archived).toBe(true);
    expect(wall.wokenAt(n.id)).toBe(was.at);
    expect(wall.woken.get(n.id)!.by.map((v) => v.key)).toEqual([key]);
    // (Next's Up next still says it.)
    expect(s.store.upNext?.note).toBe(n.id);
    await s.store.unarchive(src());
    expect(src().archived).toBe(false);
    expect(wall.wokenAt(n.id)).toBe(was.at);
    expect(wall.woken.get(n.id)!.by.map((v) => v.key)).toEqual([key]);
  });
});

describe("the Now card's Up next entry (Remind me when it's next)", () => {
  it("off: no entry; on: after what rings, \"Up next · from Material rework\"", async () => {
    expect(nexts()).toEqual([]);
    expect(await wall.setLink(thread().id, { remind: true })).toBe(true);
    const [e] = nexts();
    expect([e.note.title, e.from.title, e.link.id]).toEqual(["Walkthrough Hangars Y", "Material rework", thread().id]);
    expect(e.key).toBe(`${thread().id}@${wall.wokenAt(e.note.id)}`);
    // (Rings first: every entry after the last ring.)
    const kinds = s.store.nowList.map((x) => x.kind);
    expect(kinds.indexOf("next")).toBeGreaterThan(kinds.lastIndexOf("ring"));
    // (The same entry, the same object, while nothing of it changes.)
    expect(nexts()[0]).toBe(e);
  });

  it("a tick from outside (a notification's Done) takes it away and brings it back, with nothing written for it", async () => {
    const t = line("Material rework", "Fabric shader pass");
    const set = vi.spyOn(s.store, "setSetting");
    fromOutside(t, null);
    expect(nexts()).toEqual([]);
    const later = Date.now() + 1000;
    fromOutside(line("Material rework", "Fabric shader pass"), later);
    expect(nexts().map((e) => e.key)).toEqual([`${thread().id}@${later}`]);
    expect(set).not.toHaveBeenCalled();
    // (As the file has it again: a real Done is saved before it is told.)
    fromOutside(line("Material rework", "Fabric shader pass"), t.done_at);
    expect(nexts().map((e) => e.key)).toEqual([`${thread().id}@${wall.wokenAt(note("Walkthrough Hangars Y").id)}`]);
  });

  it("a tick on the board: its Undo puts the card back to sleep and the entry goes; its Redo brings both", async () => {
    const t = line("Material rework", "AO");
    await s.store.toggleDone(t);
    expect(nexts()).toEqual([]);
    expect(wall.wokenAt(note("Walkthrough Hangars Y").id)).toBeNull();
    await s.store.toggleDone(line("Material rework", "AO"));
    const key = nexts()[0].key;
    expect(await s.store.history.undo()).toBeTruthy();
    expect(nexts()).toEqual([]);
    expect(await s.store.history.redo()).toBeTruthy();
    expect(nexts().map((e) => e.key)).toEqual([key]);
  });

  it("×: put away, kept in wall_seen (no Undo step), and still away after a restart", async () => {
    const [e] = nexts();
    const record = vi.spyOn(s.store.history, "record");
    await up.dismissUpNext(e);
    expect(record).not.toHaveBeenCalled();
    expect(nexts()).toEqual([]);
    expect((await s.api.loadAll()).settings.wall_seen).toContain(e.key);
    await restart();
    expect(s.store.settings.wall_seen).toContain(e.key);
    expect(nexts()).toEqual([]);
    // (The card itself is still woken: Next and its tab still say so.)
    expect(wall.wokenAt(e.note.id)).not.toBeNull();
  });

  it("ticked again later: it wakes at a new time and the entry shows again; the old key stays, the new one put away beside it", async () => {
    const old = (s.store.settings.wall_seen as string[]).slice();
    const t = line("Material rework", "Consolidate Basic master");
    await s.store.toggleDone(t);
    await s.store.toggleDone(line("Material rework", "Consolidate Basic master"));
    const [e] = nexts();
    expect(old).not.toContain(e.key);
    await s.store.reload();
    expect(s.store.settings.wall_seen).toEqual(old);
    // (At the start too: its thread is there, its notes too. M4.)
    await restart();
    expect(s.store.settings.wall_seen).toEqual(old);
    // Put away: its key beside the old one (no chain of Undos brings either back: L1).
    await up.dismissUpNext(nexts()[0]);
    expect(s.store.settings.wall_seen).toEqual([...old, e.key]);
    // (Shown again for the next tests, its key let go as an Undo of Later… would.)
    await wall.unmarkSeen(e.key);
    expect(nexts().map((x) => x.key)).toEqual([e.key]);
  });

  it("put away, then the card it comes from not done a while (a task added), across a restart, then done again with no tick: still put away (M4)", async () => {
    const [e] = nexts();
    await up.dismissUpNext(e);
    const added = (await s.store.addLine(note("Material rework").id, "One more pass", "task"))!;
    expect(added).toBeTruthy();
    expect(wall.wokenAt(e.note.id)).toBeNull();
    await restart();
    expect(s.store.settings.wall_seen).toContain(e.key);
    await s.store.deleteItem(line("Material rework", "One more pass"));
    expect(wall.wokenAt(e.note.id)).toBe(e.at);
    expect(nexts()).toEqual([]);
    expect(s.store.settings.wall_seen).toContain(e.key);
    // (Shown again for the next tests.)
    await wall.unmarkSeen(e.key);
  });

  it("the start with a woken reminder showing: nothing written for it", async () => {
    expect(nexts().length).toBe(1);
    const set = vi.spyOn(s.store, "setSetting");
    await restart();
    expect(set.mock.calls.filter(([k]) => k === "wall_seen")).toEqual([]);
    expect(nexts().length).toBe(1);
  });

  it("Later…: the When card's task is the woken note's first open one; set, ONE step \"Time set\", and the entry goes", async () => {
    const [e] = nexts();
    const task = up.laterTask(e)!;
    expect(task.text).toBe("Lighting pass 1");
    expect(up.laterStart(task, new Date(2026, 11, 12, 10, 25).getTime())).toBe(new Date(2026, 11, 12, 11, 0).getTime());
    expect(up.laterStart({ ...task, due_at: 42 }, 0)).toBe(42);
    const due = Date.now() + 86_400_000;
    expect(await up.setUpNextLater(e, task, { due_at: due, alarm: "reminder", rhythm: null, repeat: null })).toBe(true);
    expect(line("Walkthrough Hangars Y", "Lighting pass 1").due_at).toBe(due);
    expect(nexts()).toEqual([]);
    expect(s.store.settings.wall_seen).toContain(e.key);
    // Its Undo (M1): the time taken back AND the reminder shown again, in the one step.
    expect(await s.store.history.undo()).toBe("Time set");
    expect(line("Walkthrough Hangars Y", "Lighting pass 1").due_at).toBeNull();
    expect(nexts().map((x) => x.key)).toEqual([e.key]);
    expect(s.store.settings.wall_seen).not.toContain(e.key);
    expect((await s.api.loadAll()).settings.wall_seen).not.toContain(e.key);
    // Its Redo: both again.
    expect(await s.store.history.redo()).toBe("Time set");
    expect(line("Walkthrough Hangars Y", "Lighting pass 1").due_at).toBe(due);
    expect(nexts()).toEqual([]);
    expect((await s.api.loadAll()).settings.wall_seen).toContain(e.key);
    // (Undone once more: the entry back for the next tests.)
    expect(await s.store.history.undo()).toBe("Time set");
    expect(nexts().map((x) => x.key)).toEqual([e.key]);
  });

  it("Later…'s When card stays on the task it opened on while that one waits; done from outside, or gone, it closes (whenStill: L3)", async () => {
    const [e] = nexts();
    const task = up.laterTask(e)!;
    expect(up.whenStill(task, s.store.itemsByNote)).toBe(true);
    expect(up.whenStill(null, s.store.itemsByNote)).toBe(false);
    // (Ticked by a notification's Done: no longer waiting, though the card has another open one.)
    fromOutside(task, Date.now());
    expect(up.whenStill(task, s.store.itemsByNote)).toBe(false);
    expect(up.laterTask(nexts()[0] ?? e)?.id).not.toBe(task.id);
    fromOutside(line("Walkthrough Hangars Y", task.text), null);
    expect(up.whenStill(task, s.store.itemsByNote)).toBe(true);
    // (Gone from its note.)
    expect(up.whenStill({ ...task, id: -1 }, s.store.itemsByNote)).toBe(false);
    expect(up.whenStill({ ...task, note_id: -1 }, s.store.itemsByNote)).toBe(false);
  });

  it("Later… whose time can't be set (its task done meanwhile): nothing put away, no step", async () => {
    const [e] = nexts();
    const task = up.laterTask(e)!;
    const record = vi.spyOn(s.store.history, "record");
    expect(await up.setUpNextLater(e, { ...task, id: -999 }, { due_at: Date.now() + 1000, alarm: "reminder", rhythm: null, repeat: null })).toBe(false);
    expect(record).not.toHaveBeenCalled();
    expect(nexts().map((x) => x.key)).toEqual([e.key]);
  });

  it("Open it: the note is shown (its board opens, it glows) and the entry goes", async () => {
    const t = line("Material rework", "Wetness / Raindrop");
    await s.store.toggleDone(t);
    await s.store.toggleDone(line("Material rework", "Wetness / Raindrop"));
    const [e] = nexts();
    const focus = vi.spyOn(s.store, "focusNote");
    up.openUpNext(e);
    expect(focus).toHaveBeenCalledWith(e.note.id);
    await vi.waitFor(() => expect(nexts()).toEqual([]));
    expect(s.store.settings.wall_seen).toContain(e.key);
  });

  it("a thread taken out: its key goes at the next start; a note deleted: its key too", async () => {
    // (A fresh wake to dismiss, on a new thread from Walkthrough to Delivery.)
    const from = wall.noteRow(board, note("Review with Chanel").id)!;
    const to = wall.noteRow(board, note("Delivery").id)!;
    for (const t of lines("Review with Chanel")) if (t.kind === "task" && t.done_at == null) await s.store.toggleDone(t);
    const l = wall.linksOf(board).find((x) => x.from_item === from.id && x.to_item === to.id)!;
    await wall.setLink(l.id, { remind: true });
    const e = nexts().find((x) => x.link.id === l.id)!;
    await up.dismissUpNext(e);
    expect(s.store.settings.wall_seen).toContain(e.key);
    await wall.unlink([l.id]);
    await s.store.reload();
    expect(s.store.settings.wall_seen).toContain(e.key);
    await restart();
    expect(s.store.settings.wall_seen).not.toContain(e.key);
  });
});

describe("a reminder put away stays away through any chain of Undos (L1)", () => {
  const MR = "Material rework";
  const TASK = "Fabric shader pass";
  const WHEN = { alarm: "reminder" as const, rhythm: null, repeat: null };
  /** A tick a few ms on: each wake at a time of its own. */
  const tick = async () => {
    await new Promise((r) => setTimeout(r, 4));
    await s.store.toggleDone(line(MR, TASK));
  };
  /** A fresh wake: unticked, ticked again (two Undo steps). */
  const wakeAgain = async () => {
    await tick();
    await tick();
    const [e] = nexts();
    expect(e).toBeTruthy();
    return e;
  };
  const walk = () => note("Walkthrough Hangars Y").id;
  const undo = () => s.store.history.undo();
  const redo = () => s.store.history.redo();

  it("× at one wake, woken again, Later… set at the new one, then Undo × 3 back to the first: still away, across a restart too", async () => {
    const first = await wakeAgain();
    await up.dismissUpNext(first);
    const second = await wakeAgain();
    expect(second.key).not.toBe(first.key);
    expect(await up.setUpNextLater(second, up.laterTask(second)!, { due_at: Date.now() + 86_400_000, ...WHEN })).toBe(true);
    expect(nexts()).toEqual([]);
    expect(await undo()).toBe("Time set");
    expect(nexts().map((x) => x.key)).toEqual([second.key]);
    expect(await undo()).toBeTruthy();
    expect(wall.wokenAt(walk())).toBeNull();
    expect(await undo()).toBeTruthy();
    expect(wall.wokenAt(walk())).toBe(first.at);
    expect(nexts()).toEqual([]);
    // (The start keeps it: its time is a task's tick still.)
    await restart();
    expect(s.store.settings.wall_seen).toContain(first.key);
    expect(nexts()).toEqual([]);
  });

  it("× at one wake, woken again and × again: Undo back to the first, Redo to the second, both still away", async () => {
    const first = await wakeAgain();
    await up.dismissUpNext(first);
    const second = await wakeAgain();
    await up.dismissUpNext(second);
    expect(await undo()).toBeTruthy();
    expect(await undo()).toBeTruthy();
    expect(wall.wokenAt(walk())).toBe(first.at);
    expect(nexts()).toEqual([]);
    expect(await redo()).toBeTruthy();
    expect(await redo()).toBeTruthy();
    expect(wall.wokenAt(walk())).toBe(second.at);
    expect(nexts()).toEqual([]);
  });

  it("Later… set, undone, then × meanwhile: its Redo and Undo again leave it away (that step didn't put it away)", async () => {
    const e = await wakeAgain();
    const due = Date.now() + 86_400_000;
    expect(await up.setUpNextLater(e, up.laterTask(e)!, { due_at: due, ...WHEN })).toBe(true);
    expect(await undo()).toBe("Time set");
    expect(nexts().map((x) => x.key)).toEqual([e.key]);
    await up.dismissUpNext(nexts()[0]);
    expect(await redo()).toBe("Time set");
    expect(await undo()).toBe("Time set");
    expect(line("Walkthrough Hangars Y", "Lighting pass 1").due_at).toBeNull();
    expect(nexts()).toEqual([]);
    expect(s.store.settings.wall_seen).toContain(e.key);
  });

  it("the start keeps, of a thread, the last key and those whose time a task still holds; the others go", async () => {
    const l = thread().id;
    const kept = (s.store.settings.wall_seen as string[]).filter((k) => k.startsWith(`${l}@`));
    await s.store.setSetting("wall_seen", [`${l}@1`, ...kept, `${l}@2`]);
    await restart();
    const now = (s.store.settings.wall_seen as string[]).filter((k) => k.startsWith(`${l}@`));
    expect(now).not.toContain(`${l}@1`);
    expect(now.at(-1)).toBe(`${l}@2`);
    // (The wake now: its time is a task's tick, kept.)
    const at = wall.wokenAt(walk())!;
    expect(now).toContain(`${l}@${at}`);
  });
});

describe("a refused wall_seen write (L4)", () => {
  it("is said (the write's guard: the toast, the file read again), and the entry shows again", async () => {
    // (A fresh wake to put away.)
    for (let i = 0; i < 2; i++) {
      await new Promise((r) => setTimeout(r, 4));
      await s.store.toggleDone(line("Material rework", "AO"));
    }
    const [e] = nexts();
    expect(e).toBeTruthy();
    const { guardWrites, onSaveFailed } = await import("./backend");
    const told: unknown[] = [];
    const store = s.store as unknown as { saveFailed(e: unknown): void; resynced: number };
    store.resynced = 0;
    // (Wired as the store's start wires it: store `init`.)
    onSaveFailed((err) => {
      told.push(err);
      store.saveFailed(err);
    });
    const toast = vi.spyOn(s.store, "showToast");
    const refused = guardWrites({ setSetting: () => Promise.reject("disk full") } as unknown as Backend);
    vi.spyOn(s.api, "setSetting").mockImplementation(refused.setSetting);
    await up.dismissUpNext(e);
    expect(told).toEqual(["disk full"]);
    expect(toast).toHaveBeenCalled();
    expect(String((toast.mock.calls[0][0] as () => string)())).toMatch(/disk full/);
    await vi.waitFor(() => expect(nexts().map((x) => x.key)).toEqual([e.key]));
    expect((await s.api.loadAll()).settings.wall_seen).not.toContain(e.key);
    onSaveFailed(() => {});
  });
});
