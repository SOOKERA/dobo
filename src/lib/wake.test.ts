// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The wake (the Wall W3b, lib/wake.ts), as it behaves: which card a "Then" thread wakes and when
// (all done; ideas, repeats and steps not counting; two sources; a chain; archived, Inbox, the
// tour's, another space, an end row gone, a gone board; a stored "then" that isn't between two
// notes is just a line), Undo of the tick putting it back to sleep, the one Up next of Next by
// space, the Now card's reminders, which dismissed keys are kept, and a note's threads out.
import { describe, expect, it } from "vitest";
import { doneAt, firstOpen, footWall, keyThread, reminders, sameWake, seenKept, seenReachable, seenTidy, threadsOut, thenEnds, upNext, wake, wakeKey, type WakeWorld } from "./wake";
import type { Item, Note, Space, WallItem, WallLink } from "./types";

const note = (id: number, o: Partial<Note> = {}): Note => ({ id, title: `N${id}`, space: "work", palette: "soft", color: "Sky", sort: id, archived: false, created_at: 0, wide: false, folded: false, paper: "plain", board_id: 1, ...o });
let nextItem = 1;
const task = (note_id: number, done_at: number | null = null, o: Partial<Item> = {}): Item =>
  ({ id: nextItem++, note_id, kind: "task", text: "t", due_at: null, done_at, sort: nextItem, created_at: 0, parent_id: null, alarm: "reminder", rhythm: null, link: null, file: null, repeat: null, ring_state: "", rings: 0, ...o }) as Item;
const idea = (note_id: number) => task(note_id, null, { kind: "idea" });
const row = (id: string, o: Partial<WallItem> = {}): WallItem => ({ id, board: "1", kind: "note", note_id: null, path: null, sha256: null, px_w: null, px_h: null, text: null, x: 0, y: 0, w: 260, h: 0, rotation: 0, z: 0, style: {}, created_at: 0, deleted_at: null, ...o });
const link = (id: string, from: string, to: string, o: Partial<WallLink> = {}): WallLink => ({ id, board: "1", from_item: from, to_item: to, kind: "then", label: "", remind: false, bend: {}, created_at: 0, deleted_at: null, ...o });
const REPEAT = { freq: "day", interval: 1, ends: { kind: "never" } } as const;

/** A wall "1" of Work with notes 1…n, each on its own row "r<id>"; lines per note. */
function world(lines: Record<number, Item[]>, links: WallLink[], o: { notes?: Note[]; rows?: WallItem[]; spaces?: Record<string, Space | null>; away?: number[] } = {}): WakeWorld {
  const notes = o.notes ?? Object.keys(lines).map((k) => note(Number(k)));
  const rows = o.rows ?? notes.map((n) => row(`r${n.id}`, { note_id: n.id }));
  const spaces: Record<string, Space | null> = { "1": "work", "main:work": "work", "main:personal": "personal", ...o.spaces };
  return {
    links,
    rows: new Map(rows.map((r) => [r.id, r])),
    notes: new Map(notes.map((n) => [n.id, n])),
    lines: (id) => lines[id],
    spaceOf: (b) => spaces[b] ?? null,
    away: (id) => (o.away ?? []).includes(id),
  };
}
const woke = (w: WakeWorld) => [...wake(w).keys()].sort();

describe("a card all done wakes the card its Then thread points to", () => {
  it("all its tasks done: woken, at the latest tick; one still open: asleep", () => {
    const lines = { 1: [task(1, 100), task(1, 300), task(1, 200)], 2: [task(2), task(2, 50)] };
    const w = world(lines, [link("a", "r1", "r2")]);
    const got = wake(w).get(2)!;
    expect(got.at).toBe(300);
    expect(got.by.map((v) => [v.from, v.to, v.key])).toEqual([[1, 2, "a@300"]]);
    lines[1][0] = { ...lines[1][0], done_at: null };
    expect(woke(w)).toEqual([]);
  });

  it("ideas never count: a card of ideas alone wakes nothing, and ideas left open don't stop it", () => {
    expect(woke(world({ 1: [idea(1), idea(1)], 2: [task(2)] }, [link("a", "r1", "r2")]))).toEqual([]);
    expect(woke(world({ 1: [task(1, 5), idea(1)], 2: [task(2)] }, [link("a", "r1", "r2")]))).toEqual([2]);
    // (A card with ideas left only isn't woken: nothing to do there.)
    expect(woke(world({ 1: [task(1, 5)], 2: [idea(2), task(2, 9)] }, [link("a", "r1", "r2")]))).toEqual([]);
  });

  it("repeating tasks don't count: a card of repeats alone never wakes its next, nor is one woken by them", () => {
    expect(woke(world({ 1: [task(1, 5, { repeat: { ...REPEAT } })], 2: [task(2)] }, [link("a", "r1", "r2")]))).toEqual([]);
    expect(doneAt([task(1, 5, { repeat: { ...REPEAT } }), task(1, 7)])).toBe(7);
    expect(woke(world({ 1: [task(1, 5)], 2: [task(2, null, { repeat: { ...REPEAT } })] }, [link("a", "r1", "r2")]))).toEqual([]);
  });

  it("steps belong to their task: an open step under a done task, a done step under an open one change nothing", () => {
    const t1 = task(1, 5);
    expect(doneAt([t1, task(1, null, { parent_id: t1.id })])).toBe(5);
    const t2 = task(2);
    expect(firstOpen([task(2, 9), t2, task(2, 3, { parent_id: t2.id })])).toBe(t2);
  });

  it("two sources: woken while either is done, at the latest of them; each thread its own reminder", () => {
    const lines = { 1: [task(1, 100)], 2: [task(2, 400)], 3: [task(3)] };
    const got = wake(world(lines, [link("a", "r1", "r3"), link("b", "r2", "r3")])).get(3)!;
    expect(got.at).toBe(400);
    expect(got.by.map((v) => v.key)).toEqual(["b@400", "a@100"]);
  });

  it("a chain: A done wakes B; B done too wakes C, and B, nothing left to do, is no longer woken", () => {
    const lines = { 1: [task(1, 10)], 2: [task(2)], 3: [task(3)] };
    const w = world(lines, [link("ab", "r1", "r2"), link("bc", "r2", "r3")]);
    expect(woke(w)).toEqual([2]);
    lines[2] = [{ ...lines[2][0], done_at: 20 }];
    expect(woke(w)).toEqual([3]);
    expect(wake(w).get(3)!.at).toBe(20);
  });

  it("Undo of the tick: the done time gone, the card falls asleep by itself; ticked again later, it wakes at the new time", () => {
    const t1 = task(1, 100);
    const lines = { 1: [t1], 2: [task(2)] };
    const w = world(lines, [link("a", "r1", "r2", { remind: true })]);
    expect(reminders(wake(w), new Set()).map((v) => v.key)).toEqual(["a@100"]);
    lines[1] = [{ ...t1, done_at: null }];
    expect(reminders(wake(w), new Set())).toEqual([]);
    lines[1] = [{ ...t1, done_at: 900 }];
    expect(reminders(wake(w), new Set(["a@100"])).map((v) => v.key)).toEqual(["a@900"]);
  });
});

describe("only the threads the Wall draws as Then count", () => {
  const lines = () => ({ 1: [task(1, 5)], 2: [task(2)] });

  it("just a line, a thread taken out, a thread to itself: nothing", () => {
    expect(woke(world(lines(), [link("a", "r1", "r2", { kind: "line" })]))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2", { deleted_at: 9 })]))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r1")]))).toEqual([]);
  });

  it("a stored then that isn't between two notes is just a line (kindShown)", () => {
    const rows = [row("r1", { note_id: 1 }), row("w", { kind: "words", text: "hi" }), row("r2", { note_id: 2 })];
    const w = world(lines(), [link("a", "w", "r2"), link("b", "r1", "w")], { rows });
    expect(woke(w)).toEqual([]);
    expect(thenEnds(w.links[0], w)).toBeNull();
  });

  it("the card it comes from archived still wakes its next, at the same time (W3b fix round, M3); the card it points to archived: never woken", () => {
    const from = woke(world(lines(), [link("a", "r1", "r2")], { notes: [note(1), note(2)] }));
    const archived = world(lines(), [link("a", "r1", "r2")], { notes: [note(1, { archived: true }), note(2)] });
    expect(woke(archived)).toEqual(from);
    expect(wake(archived).get(2)?.by.map((v) => v.key)).toEqual(wake(world(lines(), [link("a", "r1", "r2")])).get(2)?.by.map((v) => v.key));
    expect(woke(world(lines(), [link("a", "r1", "r2")], { notes: [note(1), note(2, { archived: true })] }))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2")], { notes: [note(1, { archived: true }), note(2, { archived: true })] }))).toEqual([]);
  });

  it("an Inbox, the tour's sample, at either end: nothing", () => {
    expect(woke(world(lines(), [link("a", "r1", "r2")], { away: [1] }))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2")], { away: [2] }))).toEqual([]);
  });

  it("an end row gone (taken off), on another wall, a note deleted or of the other space now: nothing", () => {
    expect(woke(world(lines(), [link("a", "r1", "r2")], { rows: [row("r1", { note_id: 1 })] }))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2")], { rows: [row("r1", { note_id: 1 }), row("r2", { note_id: 2, deleted_at: 3 })] }))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2")], { rows: [row("r1", { note_id: 1 }), row("r2", { note_id: 2, board: "7" })] }))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2")], { notes: [note(1)] }))).toEqual([]);
    expect(woke(world(lines(), [link("a", "r1", "r2")], { notes: [note(1), note(2, { space: "personal" })] }))).toEqual([]);
  });

  it("a gone board's wall: nothing; a main board's wall: as any", () => {
    expect(woke(world(lines(), [link("a", "r1", "r2")], { spaces: { "1": null } }))).toEqual([]);
    const rows = [row("r1", { note_id: 1, board: "main:work" }), row("r2", { note_id: 2, board: "main:work" })];
    expect(woke(world(lines(), [link("a", "r1", "r2", { board: "main:work" })], { rows }))).toEqual([2]);
  });
});

describe("the same wake is kept, so a tick that changes nothing here wakes no reader", () => {
  it("equal by note, time and thread; another time or another thread object is a change", () => {
    const lines = { 1: [task(1, 5)], 2: [task(2)] };
    const l = link("a", "r1", "r2");
    const w = world(lines, [l]);
    expect(sameWake(wake(w), wake(w))).toBe(true);
    const flipped = world(lines, [{ ...l, remind: true }]);
    expect(sameWake(wake(w), wake(flipped))).toBe(false);
    lines[1] = [{ ...lines[1][0], done_at: 6 }];
    const before = wake(world({ 1: [task(1, 5)], 2: [task(2)] }, [l]));
    expect(sameWake(before, wake(w))).toBe(false);
  });
});

describe("Next's Up next: one, the most recently woken of the space showing", () => {
  const lines = { 1: [task(1, 100)], 2: [task(2)], 3: [task(3, 500)], 4: [task(4)], 5: [task(5, 300)], 6: [task(6)] };
  const notes = [note(1), note(2), note(3), note(4), note(5, { space: "personal", board_id: null }), note(6, { space: "personal", board_id: null })];
  const rows = notes.map((n) => row(`r${n.id}`, { note_id: n.id, board: n.space === "work" ? "1" : "main:personal" }));
  const w = world(lines, [link("a", "r1", "r2"), link("b", "r3", "r4"), link("c", "r5", "r6", { board: "main:personal" })], { notes, rows });
  const map = new Map(notes.map((n) => [n.id, n]));
  it("Work: the one woken last of Work; Personal: its own; All: the latest of both", () => {
    expect(upNext(wake(w), map, "work")?.note).toBe(4);
    expect(upNext(wake(w), map, "personal")?.note).toBe(6);
    expect(upNext(wake(w), map, "all")?.note).toBe(4);
    expect(upNext(new Map(), map, "all")).toBeNull();
  });
});

describe("the Now card's Up next reminders", () => {
  it("only threads that remind, not dismissed, the earliest woken first", () => {
    const lines = { 1: [task(1, 300)], 2: [task(2)], 3: [task(3, 100)], 4: [task(4)], 5: [task(5, 50)], 6: [task(6)] };
    const w = world(lines, [link("a", "r1", "r2", { remind: true }), link("b", "r3", "r4", { remind: true }), link("c", "r5", "r6")]);
    expect(reminders(wake(w), new Set()).map((v) => v.key)).toEqual(["b@100", "a@300"]);
    expect(reminders(wake(w), new Set([wakeKey({ id: "b" }, 100)])).map((v) => v.key)).toEqual(["a@300"]);
  });
});

describe("a dismissed reminder's key, at the start or after a restore", () => {
  const lines = { 1: [task(1, 100)], 2: [task(2)] };
  const l = link("a", "r1", "r2", { remind: true });
  it("kept while its thread is live and its notes are there, whatever its card's time now (M4: a card not done just now may be done at that time again with no tick)", () => {
    expect(seenKept("a@100", world(lines, [l]))).toBe(true);
    expect(seenKept("a@99", world(lines, [l]))).toBe(true);
    expect(seenKept("a@100", world({ 1: [task(1, 100), task(1)], 2: [task(2)] }, [l]))).toBe(true);
  });
  it("gone: a thread gone, a note deleted, a key that isn't one", () => {
    expect(seenKept("a@100", world(lines, []))).toBe(false);
    expect(seenKept("a@100", world(lines, [{ ...l, deleted_at: 5 }]))).toBe(false);
    // (Note 2 deleted, its row still on the wall until Rust's clean-up at the next start.)
    expect(seenKept("a@100", world(lines, [l], { notes: [note(1)], rows: [row("r1", { note_id: 1 }), row("r2", { note_id: 2 })] }))).toBe(false);
    expect(seenKept("a", world(lines, [l]))).toBe(false);
    expect(seenKept("a@x", world(lines, [l]))).toBe(false);
  });
  it("an end taken off its wall can't be looked at: kept; an archived card still looked at", () => {
    expect(seenKept("a@100", world(lines, [l], { rows: [row("r2", { note_id: 2 })] }))).toBe(true);
    expect(seenKept("a@100", world(lines, [l], { notes: [note(1, { archived: true }), note(2)] }))).toBe(true);
  });
});

describe("the dismissed keys kept at the start (L1: a chain of Undos never brings one back; M4: bounded)", () => {
  it("a key's thread", () => {
    expect(keyThread("01ABC@123")).toBe("01ABC");
    expect(keyThread("x@y@5")).toBe("x@y");
    expect(keyThread("nokey")).toBe("");
  });
  it("a time that can come back with no tick: one of the card's counted tasks ticked at it", () => {
    const lines = { 1: [task(1, 100), task(1, 300), task(1, 200, { parent_id: 9 }), task(1, 400, { repeat: REPEAT })], 2: [task(2)] };
    const w = world(lines, [link("a", "r1", "r2")]);
    expect(seenReachable("a@100", w)).toBe(true);
    expect(seenReachable("a@300", w)).toBe(true);
    // (A step's or a repeat's time: the wake never counts them.)
    expect(seenReachable("a@200", w)).toBe(false);
    expect(seenReachable("a@400", w)).toBe(false);
    expect(seenReachable("a@250", w)).toBe(false);
    expect(seenReachable("b@100", w)).toBe(false);
    expect(seenReachable("a@x", w)).toBe(false);
    // (Its card taken off the wall: can't be looked at.)
    expect(seenReachable("a@100", world(lines, [link("a", "r1", "r2")], { rows: [row("r2", { note_id: 2 })] }))).toBe(false);
  });
  it("kept: the last of each thread, and those whose time can come back; in the order they came, once each", () => {
    const back = new Set(["a@1"]);
    expect(seenTidy(["a@1", "b@2", "a@3", "a@5"], (k) => back.has(k))).toEqual(["a@1", "b@2", "a@5"]);
    expect(seenTidy(["a@1", "b@2"], () => false)).toEqual(["a@1", "b@2"]);
    expect(seenTidy(["a@1", "a@1", "a@3"], () => true)).toEqual(["a@1", "a@3"]);
    expect(seenTidy([], () => true)).toEqual([]);
  });
});

describe("the Wall a note's foot goes to", () => {
  it("the open board's, a space's main board's; never in All, never on a Wall itself", () => {
    expect(footWall(false, "work", { id: 7, kind: "board" })).toBe("7");
    expect(footWall(false, "work", null)).toBe("main:work");
    expect(footWall(false, "all", null)).toBeNull();
    expect(footWall(false, "all", { id: 7, kind: "board" })).toBe("7");
    expect(footWall(false, "work", { id: 3, kind: "folder" })).toBeNull();
    expect(footWall(true, "work", { id: 7, kind: "board" })).toBeNull();
  });
});

describe("a note's Then threads out (its foot in the columns)", () => {
  it("the first drawn first, with how many more; only Then threads the wake counts, on that wall", () => {
    const lines = { 1: [task(1)], 2: [task(2)], 3: [task(3)], 4: [task(4)] };
    const links = [link("x", "r1", "r3", { created_at: 5 }), link("y", "r1", "r2", { created_at: 2 }), link("z", "r1", "r4", { kind: "line" }), link("w", "r2", "r3", { created_at: 1 })];
    const w = world(lines, links);
    const out = threadsOut("1", links, w);
    expect(out.get(1)?.link.id).toBe("y");
    expect(out.get(1)?.to.id).toBe(2);
    expect(out.get(1)?.more).toBe(1);
    expect(out.get(2)?.more).toBe(0);
    expect(out.has(3)).toBe(false);
    expect(threadsOut("main:work", links, w).size).toBe(0);
  });
});
