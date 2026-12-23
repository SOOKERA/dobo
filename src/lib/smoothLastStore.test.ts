// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Last smoothness round, the store's fixer:
// - what reads only some of the notes' fields (the Calendar's notes, the Inbox ids, the notes
//   that put their done tasks last, the archived ones, each note's own cell) is given anew only
//   when those fields changed: a fold, a paper or a size wakes none of them (looks.md fold,
//   board.md M2);
// - a note's save written onto the board once when the backend kept it as sent (looks.md fold a);
// - a line's save copies the line without `$state.snapshot`, its Undo the same (calendar.md M2);
// - keyed lists: a reader of a key without a cell wakes once a quiet cell is made for it
//   (board.md L1);
// - an Undo of a new time gives the reminder's state back as it was (calendar.md side note).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientModule, type ClientRuntime } from "./testClient";
import type { KeyedCells as Cells, KeyedLists as Lists } from "./keyedLists.svelte";
import { firstInboxes } from "./inboxes";
import { agendaLines, linePath, type AgendaSource } from "./agenda";
import type { Item, Note } from "./types";

type Mod = { KeyedLists: new <V>() => Lists<V>; KeyedCells: new <V extends { id: number }>() => Cells<V> };
let KL: Mod["KeyedLists"];
let KC: Mod["KeyedCells"];
let $: ClientRuntime;
beforeAll(async () => {
  const src = import.meta.glob<string>("/src/lib/keyedLists.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/keyedLists.svelte.ts"];
  const c = await clientModule<Mod>(src, "keyedLists.svelte.ts");
  KL = c.mod.KeyedLists;
  KC = c.mod.KeyedCells;
  $ = c.$;
});

/** Counts the runs of an effect reading `read` (the browser's runtime); `seen`, what it read last. */
function watch<T>(read: () => T) {
  const runs = { n: 0, seen: undefined as T | undefined };
  const stop = $.effect_root(() => {
    $.user_effect(() => {
      runs.seen = read();
      runs.n++;
    });
  });
  $.flush();
  return { runs, stop };
}

describe("keyed lists: a key read before its quiet cell (board.md L1)", () => {
  it("a reader of a key with no cell sees the list it is given later, through a quiet cell", () => {
    const k = new KL<number>();
    const r = watch(() => k.get(7));
    expect(r.runs.seen).toBeUndefined();
    // (The line 7 added: a quiet cell, no list yet; then its first step.)
    k.write([], [7]);
    $.flush();
    k.write([[7, [5]]]);
    $.flush();
    expect(r.runs.seen).toEqual([5]);
    // (Now it watches its own key only.)
    const n = r.runs.n;
    k.write([[8, [1]]]);
    $.flush();
    expect(r.runs.n).toBe(n);
    r.stop();
  });

  it("a quiet cell made for keys nobody read wakes no one", () => {
    const k = new KL<number>();
    k.write([[1, [1]]]);
    const one = watch(() => k.get(1));
    const lone = watch(() => k.get(5));
    k.write([], [6, 7, 8]);
    $.flush();
    expect(one.runs.n).toBe(1);
    expect(lone.runs.n).toBe(1);
    one.stop();
    lone.stop();
  });
});

describe("keyed cells: one note per cell (board.md M2)", () => {
  type N = { id: number; v: number };
  it("a reader of one note wakes for that note only, also when it goes or comes back", () => {
    const k = new KC<N>();
    const a = { id: 1, v: 0 };
    const b = { id: 2, v: 0 };
    k.replace([a, b]);
    const one = watch(() => k.get(1));
    const two = watch(() => k.get(2));
    const a2 = { id: 1, v: 1 };
    k.replace([a2, b]);
    $.flush();
    expect(one.runs.n).toBe(2);
    expect(one.runs.seen).toBe(a2);
    expect(two.runs.n).toBe(1);
    // (The same objects again, in another order: nobody wakes.)
    k.replace([b, a2]);
    $.flush();
    expect(one.runs.n + two.runs.n).toBe(3);
    // (Gone: its reader sees none; back: sees it.)
    k.replace([a2]);
    $.flush();
    expect(two.runs.seen).toBeUndefined();
    expect(k.peek(2)).toBeUndefined();
    k.replace([a2, b]);
    $.flush();
    expect(two.runs.seen).toBe(b);
    expect(one.runs.n).toBe(2);
    one.stop();
    two.stop();
  });

  it("a reader of a note not there yet sees it once it comes", () => {
    const k = new KC<N>();
    const r = watch(() => k.get(9));
    expect(r.runs.seen).toBeUndefined();
    const n = { id: 9, v: 0 };
    k.replace([n]);
    $.flush();
    expect(r.runs.seen).toBe(n);
    r.stop();
  });
});

// ---- The store ----

type S = Awaited<ReturnType<typeof import("./testStore").testStore>>["store"];
type Api = Awaited<ReturnType<typeof import("./testStore").testStore>>["api"];
const NOW = new Date(2026, 11, 14, 10, 30);

async function start(search = "?boards=sample&calendar=sample") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore(search);
  await s.store.setView("all");
  return s;
}

/** Counts the store's writes of the notes (its setter). */
function countNoteWrites(store: S) {
  const proto = Object.getPrototypeOf(store);
  const d = Object.getOwnPropertyDescriptor(proto, "notes")!;
  const writes = { n: 0 };
  Object.defineProperty(store, "notes", {
    configurable: true,
    get: () => d.get!.call(store),
    set: (v: Note[]) => {
      writes.n++;
      d.set!.call(store, v);
    },
  });
  return writes;
}

/** What the notes' readers must hold, from the notes as they are. */
function expectKept(store: S) {
  const notes = store.notes;
  expect([...store.inboxIds].sort()).toEqual([...firstInboxes(notes).values()].sort());
  expect([...store.doneLastIds].sort()).toEqual(notes.filter((n) => n.done_last).map((n) => n.id).sort());
  const cal = store.calendarSource.notes;
  expect(cal.length).toBe(notes.length);
  for (const [i, n] of notes.entries()) {
    for (const k of ["id", "title", "space", "palette", "color", "archived", "board_id"] as const) expect(cal[i][k]).toBe(n[k]);
    expect(store.noteById(n.id)).toBe(n);
  }
}

describe("the notes' readers (looks.md fold, board.md M2)", () => {
  let store: S;
  let api: Api;
  beforeEach(async () => {
    vi.resetModules();
    ({ store, api } = await start());
  });
  afterEach(() => vi.useRealTimers());

  it("a fold, a paper, a size and done tasks last leave the Calendar's notes and the lists of lines asleep", async () => {
    const n = store.boardNotes.map((x) => store.noteById(x.id)!).find((x) => !x.folded)!;
    // (The Calendar's source is read through its notes: in Node, a `$derived` is worked out again
    // at each read.)
    const was = { cal: store.calendarSource.notes, inbox: store.inboxIds, timed: store.timed, ringing: store.ringing, counts: store.boardCounts };
    await store.setFolded(n, true);
    await store.setPaper(store.noteById(n.id)!, "grid");
    await store.setWide(store.noteById(n.id)!, true);
    expect(store.notes.find((x) => x.id === n.id)).toMatchObject({ folded: true, paper: "grid", wide: true });
    expect(store.calendarSource.notes).toBe(was.cal);
    expect(store.inboxIds).toBe(was.inbox);
    expect(store.timed).toBe(was.timed);
    expect(store.ringing).toBe(was.ringing);
    expect(store.boardCounts).toEqual(was.counts);
    // (Done tasks last: its own set changes, nothing else.)
    const last = store.doneLastIds;
    await store.setDoneLast(store.noteById(n.id)!, true);
    expect(store.doneLastIds).not.toBe(last);
    expect(store.doneLastIds.has(n.id)).toBe(true);
    expect(store.calendarSource.notes).toBe(was.cal);
    expectKept(store);
    // Undo, Redo: the same, and the note as it was.
    for (let i = 0; i < 4; i++) await store.undo();
    expect(store.notes.find((x) => x.id === n.id)).toMatchObject({ folded: n.folded, paper: n.paper, wide: n.wide });
    expect(store.calendarSource.notes).toBe(was.cal);
    expectKept(store);
    await store.redo();
    expect(store.noteById(n.id)!.folded).toBe(true);
    expectKept(store);
  });

  it("a rename, a colour or a note archived reaches the Calendar's lines and the Inbox ids", async () => {
    const n = store.noteById(store.boardNotes[0].id)!;
    const cal = store.calendarSource.notes;
    await store.rename(n, "Renamed for the test");
    expect(store.calendarSource.notes).not.toBe(cal);
    expect(store.calendarSource.notes.find((x) => x.id === n.id)!.title).toBe("Renamed for the test");
    const cal2 = store.calendarSource.notes;
    await store.setColour(store.noteById(n.id)!, "soft", "Rose");
    expect(store.calendarSource.notes).not.toBe(cal2);
    expectKept(store);
    // (Archived: out of the Calendar, its ringing lines silent; Undo brings it back.)
    const cal3 = store.calendarSource.notes;
    await store.archive(store.noteById(n.id)!);
    expect(store.calendarSource.notes).not.toBe(cal3);
    expectKept(store);
    await store.undo();
    expect(store.noteById(n.id)!.archived).toBe(false);
    expectKept(store);
  });

  it("a fold is written onto the board once when the backend keeps it as sent; twice when it changes it", async () => {
    const n = store.boardNotes.map((x) => store.noteById(x.id)!).find((x) => !x.folded)!;
    const writes = countNoteWrites(store);
    await store.setFolded(n, true);
    expect(writes.n).toBe(1);
    // (The backend changing what it saves: its note put on the board.)
    const upd = api.updateNote.bind(api);
    api.updateNote = async (x: Note) => ({ ...(await upd(x)), title: x.title + "!" });
    await store.setFolded(store.noteById(n.id)!, false);
    expect(writes.n).toBe(2 + 1);
    expect(store.noteById(n.id)!.title).toBe(n.title + "!");
    api.updateNote = upd;
  });

  it("the Calendar's lines from its kept notes are the same as from the notes themselves", async () => {
    // (Folds, papers and sizes: the kept notes are older copies; the lines, paths and colours
    // read from them are the same.)
    for (const x of store.boardNotes.slice(0, 5)) await store.setFolded(store.noteById(x.id)!, !store.noteById(x.id)!.folded);
    const src = store.calendarSource;
    const fresh: AgendaSource = { ...src, notes: store.notes };
    expect(src.notes).not.toBe(store.notes);
    const r = { start: new Date(2026, 10, 1).getTime(), end: new Date(2027, 1, 1).getTime() };
    const a = agendaLines(src, r, NOW.getTime());
    const b = agendaLines(fresh, r, NOW.getTime());
    expect(a.length).toBeGreaterThan(20);
    expect(a.map((l) => l.key)).toEqual(b.map((l) => l.key));
    for (let i = 0; i < a.length; i++) {
      expect(linePath(src, a[i])).toEqual(linePath(fresh, b[i]));
      expect([a[i].note.palette, a[i].note.color, a[i].note.id]).toEqual([b[i].note.palette, b[i].note.color, b[i].note.id]);
    }
  });

  it("stay the notes as they are through any kind of write (random series, the same each run)", () => {
    let seed = 11;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
    const boards = [null, ...store.places.filter((p) => p.kind === "board").map((p) => p.id)];
    let next = 800_000;
    for (let round = 0; round < 400; round++) {
      const notes = store.notes;
      const pick = notes[rnd(notes.length)];
      const was = { calNotes: store.calendarSource.notes, inbox: store.inboxIds, last: store.doneLastIds, timed: store.timed };
      let quiet = false;
      const edit = (f: Partial<Note>) => (store.notes = notes.map((x) => (x === pick ? { ...x, ...f } : x)));
      switch (rnd(12)) {
        case 0:
          edit({ folded: !pick.folded });
          quiet = true;
          break;
        case 1:
          edit({ paper: pick.paper === "grid" ? "plain" : "grid" });
          quiet = true;
          break;
        case 2:
          edit({ wide: !pick.wide, sort: pick.sort + 0.5 });
          quiet = true;
          break;
        case 3:
          edit({ done_last: !pick.done_last });
          break;
        case 4:
          edit({ title: rnd(4) ? pick.title + "." : "Inbox" });
          break;
        case 5:
          edit({ color: pick.color === "Rose" ? "Sage" : "Rose" });
          break;
        case 6:
          edit({ archived: !pick.archived });
          break;
        case 7:
          edit({ space: pick.space === "work" ? "personal" : "work", board_id: null });
          break;
        case 8:
          edit({ board_id: boards[rnd(boards.length)] });
          break;
        case 9:
          store.notes = [...notes, { ...pick, id: next++, title: rnd(5) ? "New" : "Inbox", folded: false }];
          break;
        case 10:
          if (notes.length > 6) store.notes = notes.filter((x) => x !== pick);
          break;
        default:
          store.notes = [...notes].reverse();
      }
      expectKept(store);
      if (quiet) {
        // (Nothing the Calendar, the Inbox or the timed tasks read changed: the same objects.)
        expect(store.calendarSource.notes).toBe(was.calNotes);
        expect(store.inboxIds).toBe(was.inbox);
        expect(store.doneLastIds).toBe(was.last);
        expect(store.timed).toBe(was.timed);
      }
    }
  });
});

describe("a line's save copies it plainly (calendar.md M2)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("the board never holds the caller's object: changed later, the line on the board stays as saved", async () => {
    const { store } = await start();
    const it = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat && i.parent_id == null)!;
    const repeat = { freq: "day", interval: 1, ends: { kind: "never" }, done: 0 } as unknown as NonNullable<Item["repeat"]>;
    await store.reschedule(it, { due_at: it.due_at! + 3_600_000, alarm: "reminder", rhythm: null, repeat }, "Time set");
    const saved = store.items.find((x) => x.id === it.id)!;
    expect(saved.repeat).not.toBe(repeat);
    (repeat as unknown as { interval: number }).interval = 9;
    expect(store.items.find((x) => x.id === it.id)!.repeat!.interval).toBe(1);
    // Its Undo gives the line back as it was, its Redo as saved.
    await store.undo();
    expect(store.items.find((x) => x.id === it.id)).toMatchObject({ due_at: it.due_at, repeat: it.repeat ?? null });
    await store.redo();
    expect(store.items.find((x) => x.id === it.id)!.repeat).toMatchObject({ freq: "day", interval: 1 });
  });

  it("`plain` copies as `$state.snapshot` does: the same values, never the same objects", async () => {
    const { store } = await start();
    const { plain } = await import("./store.svelte");
    for (const x of [...store.items, ...store.notes]) {
      const c = plain(x);
      expect(c).not.toBe(x);
      expect(c).toEqual(JSON.parse(JSON.stringify(x)));
      expect(c).toEqual(structuredClone(x));
      for (const [k, v] of Object.entries(x)) if (v && typeof v === "object") expect((c as unknown as Record<string, unknown>)[k]).not.toBe(v);
    }
    expect(plain(null)).toBeNull();
    expect(plain([1, { a: [2] }])).toEqual([1, { a: [2] }]);
  });

  it("Move all and its Undo, Redo: the lines as before (the same values saved, one step)", async () => {
    const { store, api } = await start();
    const late = store.items.filter((i) => i.kind === "task" && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && !i.repeat);
    expect(late.length).toBeGreaterThan(1);
    const before = new Map(late.map((i) => [i.id, i.due_at]));
    await store.moveLate(
      late.map((it) => ({ it, due: NOW.getTime() + 3_600_000 })),
      "Moved to today",
    );
    for (const i of late) expect(store.items.find((x) => x.id === i.id)!.due_at).toBe(NOW.getTime() + 3_600_000);
    await store.undo();
    for (const i of late) expect(store.items.find((x) => x.id === i.id)!.due_at).toBe(before.get(i.id));
    const all = await api.loadAll();
    for (const i of late) expect(all.items.find((x) => x.id === i.id)!.due_at).toBe(before.get(i.id));
    await store.redo();
    for (const i of late) expect(store.items.find((x) => x.id === i.id)!.due_at).toBe(NOW.getTime() + 3_600_000);
  });
});

describe("an Undo of a new time gives the reminder's state back (calendar.md side note)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  const ring = (x: Item) => ({ ring_state: x.ring_state, rings: x.rings, last_ring_at: x.last_ring_at, snooze_until: x.snooze_until, on_it_at: x.on_it_at, check_at: x.check_at });

  /** A late reminder, snoozed (its reminder has a state of its own). */
  async function snoozed() {
    const s = await start();
    const it = s.store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && !i.repeat && i.alarm === "reminder")!;
    await s.store.answer(it, "snooze:60");
    const was = s.store.items.find((x) => x.id === it.id)!;
    expect(was.ring_state).toBe("snoozed");
    return { ...s, it: was };
  }

  it("a time set, then undone: snoozed as it was; Redo: started again, quiet", async () => {
    const { store, api, it } = await snoozed();
    await store.setDue(it, NOW.getTime() + 2 * 3_600_000);
    expect(store.items.find((x) => x.id === it.id)!.ring_state).toBe("");
    await store.undo();
    const back = store.items.find((x) => x.id === it.id)!;
    expect(back.due_at).toBe(it.due_at);
    expect(ring(back)).toEqual(ring(it));
    expect(ring((await api.loadAll()).items.find((x) => x.id === it.id)!)).toEqual(ring(it));
    await store.redo();
    expect(store.items.find((x) => x.id === it.id)).toMatchObject({ due_at: NOW.getTime() + 2 * 3_600_000, ring_state: "", rings: 0, snooze_until: null });
  });

  it("Move all, then undone: each line's reminder as it was", async () => {
    const { store, it } = await snoozed();
    const other = store.items.find((i) => i.id !== it.id && i.kind === "task" && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && !i.repeat)!;
    await store.moveLate(
      [it, other].map((x) => ({ it: x, due: NOW.getTime() + 3_600_000 })),
      "Moved to today",
    );
    expect(store.items.find((x) => x.id === it.id)!.ring_state).toBe("");
    await store.undo();
    expect(ring(store.items.find((x) => x.id === it.id)!)).toEqual(ring(it));
    expect(store.items.find((x) => x.id === other.id)!.due_at).toBe(other.due_at);
  });

  it("rung at its new time since (its state not the one the change left): started again, as before", async () => {
    const { store, api, it } = await snoozed();
    await store.setDue(it, NOW.getTime() - 60_000);
    // (The clock answered meanwhile: "I'm on it".)
    store.upsertItem(await api.answerRing(it.id, "onit"));
    await store.undo();
    const back = store.items.find((x) => x.id === it.id)!;
    expect(back.due_at).toBe(it.due_at);
    expect(back).toMatchObject({ ring_state: "", rings: 0, snooze_until: null, on_it_at: null });
  });

  it("only a change of time, reminder, rhythm or kind sends it; never a Redo, an edit, or a line done since", async () => {
    const { store, api, it } = await snoozed();
    const sent: unknown[] = [];
    const upd = api.updateItem.bind(api);
    api.updateItem = (x: Item, keep?: boolean, back?: unknown) => (sent.push(back), upd(x, keep, back as never));
    await store.editItem(it, it.text + " and more");
    await store.undo();
    expect(sent.every((b) => b === undefined)).toBe(true);
    await store.setDue(store.items.find((x) => x.id === it.id)!, NOW.getTime() + 3_600_000);
    await store.undo();
    expect(sent.at(-1)).toMatchObject({ to: { ring_state: "snoozed" }, from: { ring_state: "" } });
    await store.redo();
    expect(sent.at(-1)).toBeUndefined();
    // (Done since its new time, from its notification: its Undo puts the time back only.)
    await store.setDue(store.items.find((x) => x.id === it.id)!, NOW.getTime() + 3_600_000);
    store.upsertItem(await api.answerRing(it.id, "done"));
    await store.undo();
    expect(sent.at(-1)).toBeUndefined();
    expect(store.items.find((x) => x.id === it.id)!.done_at).not.toBeNull();
    api.updateItem = upd;
  });
});
