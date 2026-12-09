// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's Late lines moved (Today, Tomorrow, "Move all to today"): `store.putItems` writes
// many lines as ONE Undo step (one Redo), never changing the board's lists in place; a late repeat
// stays one line (only its live time moves, its rule and its history as they were); an Inbox
// line moves as any other. Over the preview's sample calendar, the clock on Monday 14 December
// 2026 at 10:30.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lateLines } from "./agenda";
import { lateTo } from "./agendaView";
import { nextOccurrence, ownDays } from "./repeat";
import { hmOf } from "./calendar";
import type { Item, Repeat } from "./types";

const NOW = new Date(2026, 11, 14, 10, 30);

async function start() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore("?boards=sample&calendar=sample");
  await s.store.setView("all");
  return s;
}
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

describe("store.putItems", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("many lines in one step: one Undo puts them all back, one Redo does them all again", async () => {
    const { store } = await start();
    const two = store.items.filter((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat).slice(0, 2);
    expect(two.length).toBe(2);
    const was = two.map((i) => i.due_at);
    const steps = (store.history as unknown as { past: unknown[] }).past.length;
    await store.putItems(
      two.map((i) => ({ ...i, due_at: i.due_at! + 3_600_000 })),
      "Moved to today",
    );
    expect((store.history as unknown as { past: unknown[] }).past.length).toBe(steps + 1);
    const now = () => two.map((i) => store.items.find((x) => x.id === i.id)!.due_at);
    expect(now()).toEqual(was.map((d) => d! + 3_600_000));
    expect(await store.history.undo()).toBe("Moved to today");
    expect(now()).toEqual(was);
    expect(await store.history.redo()).toBe("Moved to today");
    expect(now()).toEqual(was.map((d) => d! + 3_600_000));
  });

  it("never changes the board's lists or lines in place ($state.raw): new ones each time", async () => {
    const { store } = await start();
    const list = store.items;
    const one = list.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null)!;
    const before = plain(one);
    const listBefore = plain(list);
    await store.putItems([{ ...one, due_at: one.due_at! + 60_000 }], "Moved to today");
    expect(store.items).not.toBe(list);
    expect(plain(one)).toEqual(before);
    expect(plain(list)).toEqual(listBefore);
    const after = store.items;
    await store.history.undo();
    expect(store.items).not.toBe(after);
  });

  it("only the fields its own change made go back: a line renamed since keeps its new words", async () => {
    const { store } = await start();
    const one = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat)!;
    await store.putItems([{ ...one, due_at: one.due_at! + 60_000 }], "Moved to today");
    // (Renamed with a step of its own, that step forgotten: as an edit the move's Undo never saw.)
    await store.editItem(store.items.find((x) => x.id === one.id)!, "Renamed meanwhile");
    const h = store.history as unknown as { past: unknown[] };
    h.past.pop();
    expect(await store.history.undo()).toBe("Moved to today");
    const back = store.items.find((x) => x.id === one.id)!;
    expect([back.due_at, back.text]).toEqual([one.due_at, "Renamed meanwhile"]);
  });

  it("the saved lines come back onto the board in ONE update, however their replies come (a reply each in Tauri)", async () => {
    const { store, api } = await start();
    const three = store.items.filter((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat).slice(0, 3);
    const real = api.updateItem.bind(api);
    // (Each reply in a task of its own, the last one first; the board's lines as each comes.)
    const seen: unknown[] = [];
    vi.spyOn(api, "updateItem").mockImplementation(
      (it: Item, k?: boolean) =>
        new Promise((done) =>
          setTimeout(
            () => {
              seen.push(store.items);
              done(real(it, k));
            },
            30 - three.findIndex((x) => x.id === it.id) * 10,
          ),
        ),
    );
    vi.useRealTimers();
    await store.putItems(three.map((i) => ({ ...i, due_at: i.due_at! + 60_000 })), "Moved to today");
    vi.restoreAllMocks();
    // (No reply redrew the board before the last one came: all at once then.)
    expect(seen.length).toBe(3);
    expect(new Set(seen).size).toBe(1);
    expect(store.items).not.toBe(seen[0]);
    for (const i of three) expect(store.items.find((x) => x.id === i.id)!.due_at).toBe(i.due_at! + 60_000);
  });

  it("one line the backend refuses: the others keep their one Undo step, then the refusal comes", async () => {
    const { store, api } = await start();
    const three = store.items.filter((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat).slice(0, 3);
    const real = api.updateItem.bind(api);
    vi.spyOn(api, "updateItem").mockImplementation(async (it: Item) => (it.id === three[1].id ? Promise.reject(new Error("disk full")) : real(it)));
    await expect(store.putItems(three.map((i) => ({ ...i, due_at: i.due_at! + 60_000 })), "Moved to today")).rejects.toThrow("disk full");
    vi.restoreAllMocks();
    expect(await store.history.undo()).toBe("Moved to today");
    expect(store.items.find((x) => x.id === three[0].id)!.due_at).toBe(three[0].due_at);
    expect(store.items.find((x) => x.id === three[2].id)!.due_at).toBe(three[2].due_at);
  });
});

describe("the Late lines moved", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("Move all to today: every late line today (its hour when still ahead, else 11:00), ONE Undo puts them all back", async () => {
    const { store } = await start();
    // (An Inbox line made late too: it moves as any other.)
    const inbox = store.items.find((i) => store.inboxIds.has(i.note_id) && i.kind === "task" && i.done_at == null && !i.repeat)!;
    expect(inbox).toBeTruthy();
    await store.setDue(inbox, new Date(2026, 11, 13, 16, 0).getTime());
    const late = lateLines(store.calendarSource, NOW.getTime());
    expect(late.length).toBeGreaterThan(3);
    expect(late.some((l) => l.inbox)).toBe(true);
    expect(late.some((l) => l.repeat)).toBe(true);
    const was = new Map(late.map((l) => [l.item.id, l.item.due_at]));
    const nas = late.find((l) => l.item.text === "Back up the NAS")!.item;
    const nasLog = store.logOf(nas.id).length;
    const steps = (store.history as unknown as { past: unknown[] }).past.length;

    await store.moveLate(
      late.map((l) => ({ it: l.item, due: lateTo(l.at, store.now, "today") })),
      "Moved to today",
    );
    expect((store.history as unknown as { past: unknown[] }).past.length).toBe(steps + 1);
    expect(lateLines(store.calendarSource, NOW.getTime())).toEqual([]);
    for (const l of late) {
      const it = store.items.find((x) => x.id === l.item.id)!;
      const d = new Date(it.due_at!);
      expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 14]);
      const ahead = hmOf(l.at) > "10:30";
      expect(hmOf(it.due_at!)).toBe(ahead ? hmOf(l.at) : "11:00");
    }
    // The repeat: still one line, its rule and history as they were.
    const n = store.items.filter((x) => x.id === nas.id);
    expect(n.length).toBe(1);
    expect(n[0].repeat).toEqual(nas.repeat);
    expect(store.logOf(nas.id).length).toBe(nasLog);
    // Said, with its Undo.
    const text = store.toast!.text;
    expect(typeof text === "function" ? text() : text).toBe(`${late.length} tasks moved to today`);

    await store.undo();
    for (const [id, due] of was) expect(store.items.find((x) => x.id === id)!.due_at).toBe(due);
    expect(lateLines(store.calendarSource, NOW.getTime()).map((l) => l.key)).toEqual(late.map((l) => l.key));
  });

  it("Tomorrow: one line, at its own hour tomorrow, said with its words", async () => {
    const { store } = await start();
    const l = lateLines(store.calendarSource, NOW.getTime())[0];
    await store.moveLate([{ it: l.item, due: lateTo(l.at, store.now, "tomorrow") }], "Moved to tomorrow");
    const it = store.items.find((x) => x.id === l.item.id)!;
    const d = new Date(it.due_at!);
    expect([d.getDate(), hmOf(it.due_at!)]).toEqual([15, hmOf(l.at)]);
    const text = store.toast!.text;
    expect(typeof text === "function" ? text() : text).toBe(`Moved to tomorrow: “${l.item.text.length > 40 ? l.item.text.slice(0, 38) + "…" : l.item.text}”`);
    await store.undo();
    expect(store.items.find((x) => x.id === l.item.id)!.due_at).toBe(l.item.due_at);
  });

  it("a line gone meanwhile is left out; nothing to move, nothing recorded", async () => {
    const { store } = await start();
    const ghost = { id: 999_999, note_id: 1, text: "gone" } as Item;
    const steps = (store.history as unknown as { past: unknown[] }).past.length;
    await store.moveLate([{ it: ghost, due: Date.now() }], "Moved to today");
    expect((store.history as unknown as { past: unknown[] }).past.length).toBe(steps);
  });
});

describe("a late repeat moved: only this occurrence (the repeat keeps its time)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  /** A line made an every-day repeat at 08:00, its last one yesterday's, still to do. */
  async function pills(store: Awaited<ReturnType<typeof start>>["store"]) {
    const one = store.items.find((i) => i.kind === "task" && i.done_at == null && !i.repeat && !store.inboxIds.has(i.note_id))!;
    await store.setRepeat(one, { freq: "day", interval: 1, ends: { kind: "never" } }, new Date(2026, 11, 13, 8, 0).getTime());
    const it = store.items.find((x) => x.id === one.id)!;
    expect(it.repeat!.at).toBe("08:00");
    return it;
  }

  it("Today at 10:30 for an 08:00 repeat: 11:00 today, the repeat still at 08:00, the next one tomorrow at 08:00", async () => {
    const { store } = await start();
    const it = await pills(store);
    const l = lateLines(store.calendarSource, NOW.getTime()).find((x) => x.item.id === it.id)!;
    await store.moveLate([{ it: l.item, due: lateTo(l.at, store.now, "today") }], "Moved to today");
    const moved = store.items.find((x) => x.id === it.id)!;
    expect(moved.due_at).toBe(new Date(2026, 11, 14, 11, 0).getTime());
    expect(moved.repeat!.at).toBe("08:00");
    // Done at 11:05: its next one is tomorrow at its own time.
    vi.setSystemTime(new Date(2026, 11, 14, 11, 5));
    await store.toggleDone(moved);
    const next = store.items.find((x) => x.id === it.id)!;
    expect(next.due_at).toBe(new Date(2026, 11, 15, 8, 0).getTime());
    expect(next.repeat!.at).toBe("08:00");
  });

  it("Move all and its Undo and Redo keep the repeat's time; its own editor still moves them all", async () => {
    const { store } = await start();
    const it = await pills(store);
    const late = lateLines(store.calendarSource, NOW.getTime());
    await store.moveLate(late.map((l) => ({ it: l.item, due: lateTo(l.at, store.now, "today") })), "Moved to today");
    expect(store.items.find((x) => x.id === it.id)!.repeat!.at).toBe("08:00");
    await store.undo();
    const back = store.items.find((x) => x.id === it.id)!;
    expect([back.due_at, back.repeat!.at]).toEqual([it.due_at, "08:00"]);
    await store.redo();
    expect(store.items.find((x) => x.id === it.id)!.repeat!.at).toBe("08:00");
    // (Its time set from its own editor: every occurrence at it from then on.)
    await store.setDue(store.items.find((x) => x.id === it.id)!, new Date(2026, 11, 14, 18, 0).getTime());
    expect(store.items.find((x) => x.id === it.id)!.repeat!.at).toBe("18:00");
  });

  it("Pick a day… (its When calendar): this occurrence on the day and time picked, the repeat still at 08:00, one Undo", async () => {
    const { store } = await start();
    const it = await pills(store);
    await store.setDueOnce(it, new Date(2026, 11, 15, 15, 0).getTime());
    const moved = store.items.find((x) => x.id === it.id)!;
    expect([moved.due_at, moved.repeat!.at]).toEqual([new Date(2026, 11, 15, 15, 0).getTime(), "08:00"]);
    vi.setSystemTime(new Date(2026, 11, 15, 15, 30));
    await store.toggleDone(moved);
    expect(store.items.find((x) => x.id === it.id)!.due_at).toBe(new Date(2026, 11, 16, 8, 0).getTime());
    // (Its Undo: the tick, then the day picked.)
    await store.undo();
    expect(await store.history.undo()).toBe("Time set");
    expect(store.items.find((x) => x.id === it.id)!.due_at).toBe(it.due_at);
  });

  it("an every-week repeat going by its time's day keeps its day: moved to Tuesday, its next one is still a Monday", async () => {
    const { store } = await start();
    const one = store.items.find((i) => i.kind === "task" && i.done_at == null && !i.repeat && !store.inboxIds.has(i.note_id))!;
    // (Monday 7 December, every week, no day written: its time's.)
    await store.setRepeat(one, { freq: "week", interval: 1, ends: { kind: "never" } }, new Date(2026, 11, 7, 9, 0).getTime());
    const it = store.items.find((x) => x.id === one.id)!;
    await store.moveLate([{ it, due: lateTo(it.due_at!, store.now, "tomorrow") }], "Moved to tomorrow");
    const moved = store.items.find((x) => x.id === it.id)!;
    expect(new Date(moved.due_at!).getDay()).toBe(2);
    expect(moved.repeat!.days).toEqual([1]);
    expect(nextOccurrence(moved.repeat!, moved.due_at!)).toBe(new Date(2026, 11, 21, 9, 0).getTime());
  });

  it("ownDays: the day of the week or the month written in only when the rule went by its time's", () => {
    const mon = new Date(2026, 11, 7, 9, 0).getTime();
    const week: Repeat = { freq: "week", interval: 1, ends: { kind: "never" } };
    const month: Repeat = { freq: "month", interval: 1, ends: { kind: "never" } };
    expect(ownDays(week, mon).days).toEqual([1]);
    expect(ownDays({ freq: "week", interval: 1, days: [3, 5], ends: { kind: "never" } }, mon)!.days).toEqual([3, 5]);
    expect(ownDays(month, mon).monthday).toBe(7);
    expect(ownDays({ freq: "month", interval: 1, monthday: 31, ends: { kind: "never" } }, mon)!.monthday).toBe(31);
    const day = { freq: "day" as const, interval: 1, ends: { kind: "never" as const } };
    expect(ownDays(day, mon)).toBe(day);
    expect(ownDays(null, mon)).toBe(null);
  });
});

describe("the Late lines moved, at the edges", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("a line ticked (or moved ahead) between the list's drawing and the click is left as it is", async () => {
    const { store } = await start();
    const [a, b, c] = lateLines(store.calendarSource, NOW.getTime());
    // (Ticked from its notification; another given a later time elsewhere.)
    await store.toggleDone(a.item);
    await store.setDue(b.item, new Date(2026, 11, 14, 15, 0).getTime());
    const ticked = store.items.find((x) => x.id === a.item.id)!;
    await store.moveLate(
      [a, b, c].map((l) => ({ it: l.item, due: lateTo(l.at, store.now, "tomorrow") })),
      "Moved to tomorrow",
    );
    expect(store.items.find((x) => x.id === a.item.id)!.due_at).toBe(ticked.due_at);
    expect(store.items.find((x) => x.id === b.item.id)!.due_at).toBe(new Date(2026, 11, 14, 15, 0).getTime());
    expect(new Date(store.items.find((x) => x.id === c.item.id)!.due_at!).getDate()).toBe(15);
    const text = store.toast!.text;
    expect(typeof text === "function" ? text() : text).toMatch(/^Moved to tomorrow: /);
  });

  it("lateTo in the day's last hour: 23:59; in its last minute: tomorrow at 00:00, said as tomorrow", async () => {
    const ten = new Date(2026, 11, 13, 10, 0).getTime();
    expect(hmOf(lateTo(ten, new Date(2026, 11, 14, 23, 20), "today"))).toBe("23:59");
    const last = new Date(2026, 11, 14, 23, 59, 30);
    expect(lateTo(ten, last, "today")).toBe(new Date(2026, 11, 15, 0, 0).getTime());
    expect(lateTo(ten, last, "tomorrow")).toBe(new Date(2026, 11, 15, 10, 0).getTime());
    // (Through the store: the line really moves, and the toast says where.)
    const { store } = await start();
    vi.setSystemTime(last);
    const l = lateLines(store.calendarSource, last.getTime())[0];
    await store.moveLate([{ it: l.item, due: lateTo(l.at, last, "today") }], "Moved to today");
    expect(store.items.find((x) => x.id === l.item.id)!.due_at).toBe(new Date(2026, 11, 15, 0, 0).getTime());
    const text = store.toast!.text;
    expect(typeof text === "function" ? text() : text).toMatch(/^Moved to tomorrow: /);
  });

  it("an Undo of many lines where one can't be saved: the others go back, the step is kept (Redo), the refusal is said", async () => {
    const { store, api } = await start();
    const two = store.items.filter((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat).slice(0, 2);
    await store.putItems(two.map((i) => ({ ...i, due_at: i.due_at! + 3_600_000 })), "Moved to today");
    const real = api.updateItem.bind(api);
    vi.spyOn(api, "updateItem").mockImplementation(async (it: Item, k?: boolean) => (it.id === two[1].id ? Promise.reject(new Error("disk full")) : real(it, k)));
    await expect(store.history.undo()).rejects.toThrow("disk full");
    vi.restoreAllMocks();
    expect(store.items.find((x) => x.id === two[0].id)!.due_at).toBe(two[0].due_at);
    // (Kept: Redo does it again.)
    expect(store.history.canRedo).toBe(true);
    expect(await store.history.redo()).toBe("Moved to today");
    expect(store.items.find((x) => x.id === two[0].id)!.due_at).toBe(two[0].due_at! + 3_600_000);
    // (From the store's Undo: said, never thrown.)
    vi.spyOn(api, "updateItem").mockImplementation(async (it: Item, k?: boolean) => (it.id === two[1].id ? Promise.reject(new Error("disk full")) : real(it, k)));
    await expect(store.undo()).resolves.toBeUndefined();
    vi.restoreAllMocks();
    const text = store.toast!.text;
    // (Said as partly undone, with the Redo the step kept.)
    expect(typeof text === "function" ? text() : text).toBe("Only partly undone. You can still redo all of it (Error: disk full)");
    const label = () => {
      const w = store.toast!.action!.label;
      return typeof w === "function" ? w() : w;
    };
    expect(label()).toBe("Redo");
    // (And a Redo partly done: the Undo it kept.)
    vi.spyOn(api, "updateItem").mockImplementation(async (it: Item, k?: boolean) => (it.id === two[1].id ? Promise.reject(new Error("disk full")) : real(it, k)));
    await store.redo();
    vi.restoreAllMocks();
    const said = store.toast!.text;
    expect(typeof said === "function" ? said() : said).toBe("Only partly redone. You can still undo all of it (Error: disk full)");
    expect(label()).toBe("Undo");
    expect(store.history.canUndo).toBe(true);
  });

  it("the partly-undone words in French, written for French readers", async () => {
    const { tIn } = await import("./i18n.svelte");
    expect(tIn("fr", "Only partly undone. You can still redo all of it ({error})", { error: "disque plein" })).toBe("Annulation incomplète. Vous pouvez encore tout rétablir (disque plein)");
    expect(tIn("fr", "Only partly redone. You can still undo all of it ({error})", { error: "disque plein" })).toBe("Rétablissement incomplet. Vous pouvez encore tout annuler (disque plein)");
  });
});

describe("the Late lines' Undo and Redo, the line changed since", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  /** A line made an every-day repeat at 08:00, its last one yesterday's, still to do. */
  async function pills(store: Awaited<ReturnType<typeof start>>["store"]) {
    const one = store.items.find((i) => i.kind === "task" && i.done_at == null && !i.repeat && !store.inboxIds.has(i.note_id))!;
    await store.setRepeat(one, { freq: "day", interval: 1, ends: { kind: "never" } }, new Date(2026, 11, 13, 8, 0).getTime());
    return store.items.find((x) => x.id === one.id)!;
  }
  const line = (store: Awaited<ReturnType<typeof start>>["store"], id: number) => plain(store.items.find((x) => x.id === id));

  it("moved, then done from its notification: Undo and Redo leave it ticked, waiting for tomorrow 08:00", async () => {
    const { store } = await start();
    const it = await pills(store);
    const l = lateLines(store.calendarSource, NOW.getTime()).find((x) => x.item.id === it.id)!;
    await store.moveLate([{ it: l.item, due: lateTo(l.at, store.now, "today") }], "Moved to today");
    vi.setSystemTime(new Date(2026, 11, 14, 11, 5));
    await store.answer(store.items.find((x) => x.id === it.id)!, "done");
    const waiting = line(store, it.id);
    expect(waiting.done_at).not.toBeNull();
    expect(waiting.due_at).toBe(new Date(2026, 11, 15, 8, 0).getTime());
    expect(waiting.repeat.done).toBe(1);
    vi.setSystemTime(new Date(2026, 11, 14, 12, 0));
    await store.undo();
    // (Never late again at Sunday 08:00, its count and its rule as they are.)
    expect(line(store, it.id)).toEqual(waiting);
    expect(store.history.canRedo).toBe(true);
    await store.redo();
    expect(line(store, it.id)).toEqual(waiting);
  });

  it("Move all, one of them done since: Undo puts the others back, the done one stays done", async () => {
    const { store } = await start();
    const it = await pills(store);
    const late = lateLines(store.calendarSource, NOW.getTime());
    const other = late.find((x) => x.item.id !== it.id)!;
    await store.moveLate(late.map((x) => ({ it: x.item, due: lateTo(x.at, store.now, "today") })), "Moved to today");
    vi.setSystemTime(new Date(2026, 11, 14, 11, 5));
    await store.answer(store.items.find((x) => x.id === it.id)!, "done");
    const waiting = line(store, it.id);
    await store.undo();
    expect(line(store, it.id)).toEqual(waiting);
    expect(line(store, other.item.id).due_at).toBe(other.item.due_at);
  });

  it("Pick a day…, then done from its notification: its Undo leaves it ticked", async () => {
    const { store } = await start();
    const it = await pills(store);
    await store.setDueOnce(it, new Date(2026, 11, 14, 15, 0).getTime());
    vi.setSystemTime(new Date(2026, 11, 14, 15, 5));
    await store.answer(store.items.find((x) => x.id === it.id)!, "done");
    const waiting = line(store, it.id);
    await store.undo();
    expect(line(store, it.id)).toEqual(waiting);
  });

  it("Pick a day… on a line done while its card was open: nothing written, no step", async () => {
    const { store } = await start();
    const it = await pills(store);
    await store.answer(it, "done");
    const waiting = line(store, it.id);
    const steps = (store.history as unknown as { past: unknown[] }).past.length;
    await store.setDueOnce(it, new Date(2026, 11, 16, 15, 0).getTime());
    expect(line(store, it.id)).toEqual(waiting);
    expect((store.history as unknown as { past: unknown[] }).past.length).toBe(steps);
  });

  it("a moved line gone since is nothing to undo: Ctrl+Z goes on to the older steps", async () => {
    const { store, api } = await start();
    const [a, b, c] = lateLines(store.calendarSource, NOW.getTime());
    const other = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && i.id !== a.item.id && i.id !== b.item.id)!;
    await store.setDue(other, other.due_at! + 3_600_000);
    await store.moveLate([{ it: b.item, due: lateTo(b.at, store.now, "today") }], "Moved to today");
    // (Gone without a step of its own.)
    await api.deleteItem(b.item.id);
    await store.reload();
    await store.undo();
    await store.undo();
    expect(line(store, other.id).due_at).toBe(other.due_at);
    // Move all with one gone: the others go back.
    await store.moveLate([a, c].map((x) => ({ it: x.item, due: lateTo(x.at, store.now, "today") })), "Moved to today");
    expect(line(store, a.item.id).due_at).not.toBe(a.item.due_at);
    await api.deleteItem(c.item.id);
    await store.reload();
    await store.undo();
    expect(line(store, a.item.id).due_at).toBe(a.item.due_at);
    expect(store.history.canRedo).toBe(true);
  });

  it("a malformed time in the rule: the old rule's, else the occurrence's, as db.rs reads it", async () => {
    const { store, api } = await start();
    const it = await pills(store);
    const eleven = new Date(2026, 11, 14, 11, 0).getTime();
    // (Never written by the app; Rust gives 08:00 for each, db.rs test
    // `a_malformed_time_in_the_rule_falls_back_to_the_old_rules_then_the_occurrences`.)
    const bad = { ...it.repeat!, at: "25:99" };
    expect((await api.updateItem({ ...it, due_at: eleven, repeat: bad }, true)).repeat!.at).toBe("08:00");
    const now = store.items.find((x) => x.id === it.id)!;
    expect((await api.updateItem({ ...now, repeat: bad }, false)).repeat!.at).toBe("08:00");
    // (What db.rs reads as a time is one here too: "8:5" is 08:05, kept as written.)
    expect((await api.updateItem({ ...it, due_at: eleven, repeat: { ...it.repeat!, at: "8:5" } }, true)).repeat!.at).toBe("8:5");
  });

  it("Undo and Redo of Move all put the lines back onto the board in ONE update each (none after the replies when kept as sent)", async () => {
    const { store, api } = await start();
    const late = lateLines(store.calendarSource, NOW.getTime());
    expect(late.length).toBeGreaterThan(2);
    await store.moveLate(late.map((x) => ({ it: x.item, due: lateTo(x.at, store.now, "today") })), "Moved to today");
    const real = api.updateItem.bind(api);
    const seen: unknown[] = [];
    vi.spyOn(api, "updateItem").mockImplementation(
      (it: Item, k?: boolean) =>
        new Promise((done) =>
          setTimeout(() => {
            seen.push(store.items);
            done(real(it, k));
          }, 5 + (it.id % 7)),
        ),
    );
    vi.useRealTimers();
    for (const run of [() => store.history.undo(), () => store.history.redo()]) {
      seen.length = 0;
      const before = store.items;
      await run();
      // (One update before the replies, none while they come; none after either, each line kept as
      // sent: one after only for the lines the backend changed.)
      expect(seen.length).toBe(late.length);
      expect(new Set(seen).size).toBe(1);
      expect(seen[0]).not.toBe(before);
      expect(store.items).toBe(seen[0]);
    }
    vi.restoreAllMocks();
    for (const x of late) expect(store.items.find((i) => i.id === x.item.id)!.due_at).not.toBe(x.item.due_at);
  });
});
