// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K3, the store's side of the When card: `store.reschedule` (a line carried to a day, a
// late line's Pick a day…) gives a line its day and time, reminder or deadline and repeat in ONE
// write and ONE Undo step; `store.captureOn` ("+ Add on Thursday") files a line typed for a day
// in the Inbox (or its #note / @board), a time typed alone on that day, a day typed as typed, and
// asks for the When card when none is typed. Over the preview's sample calendar, the clock on
// Monday 14 December 2026 at 10:30.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WhenFields } from "./dayDrop";
import type { Item } from "./types";

const NOW = new Date(2026, 11, 14, 10, 30);
const THU = new Date(2026, 11, 17, 12);

async function start() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore("?boards=sample&calendar=sample");
  await s.store.setView("all");
  return s;
}
const past = (s: { history: unknown }) => (s.history as { past: unknown[] }).past.length;

describe("store.reschedule (the When card's Set)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("day, time, deadline and its rhythm, repeat: one write, one Undo gives every field back, one Redo again", async () => {
    const { store } = await start();
    const one = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat && i.alarm !== "deadline")!;
    const was = { due_at: one.due_at, alarm: one.alarm, rhythm: one.rhythm, repeat: one.repeat };
    const steps = past(store);
    const w: WhenFields = { due_at: new Date(2026, 11, 17, 14, 30).getTime(), alarm: "deadline", rhythm: { preset: "insistent" }, repeat: { freq: "week", interval: 1, days: [4], ends: { kind: "never" } } };
    expect(await store.reschedule(one, w, "Moved to another day")).toBe(true);
    expect(past(store)).toBe(steps + 1);
    const now = () => store.items.find((x) => x.id === one.id)!;
    expect(now().due_at).toBe(w.due_at);
    expect(now().alarm).toBe("deadline");
    expect(now().rhythm).toEqual({ preset: "insistent" });
    expect(now().repeat?.freq).toBe("week");
    expect(await store.history.undo()).toBe("Moved to another day");
    expect({ due_at: now().due_at, alarm: now().alarm, rhythm: now().rhythm, repeat: now().repeat ?? null }).toEqual({ ...was, repeat: was.repeat ?? null });
    expect(await store.history.redo()).toBe("Moved to another day");
    expect(now().due_at).toBe(w.due_at);
    expect(now().alarm).toBe("deadline");
  });

  it("an idea given a day becomes a task (its Undo makes it an idea again)", async () => {
    const { store } = await start();
    const inbox = await store.inboxId(store.space);
    const idea = await store.capture("A thought to plan", "idea");
    expect(idea?.kind).toBe("idea");
    expect(store.items.find((x) => x.id === idea!.id)?.note_id).toBe(inbox);
    await store.reschedule(idea!, { due_at: new Date(2026, 11, 17, 9).getTime(), alarm: "reminder", rhythm: null, repeat: null }, "Moved to another day");
    expect(store.items.find((x) => x.id === idea!.id)?.kind).toBe("task");
    await store.history.undo();
    const back = store.items.find((x) => x.id === idea!.id)!;
    expect([back.kind, back.due_at]).toEqual(["idea", null]);
  });

  it("an Inbox line dropped on a day: it stays in the Inbox, with its time", async () => {
    const { store } = await start();
    const inbox = await store.inboxId(store.space);
    const line = (await store.capture("Renew the passport", "task"))!;
    expect([line.note_id, line.due_at]).toEqual([inbox, null]);
    await store.reschedule(line, { due_at: new Date(2026, 11, 17, 9).getTime(), alarm: "reminder", rhythm: null, repeat: null }, "Moved to another day");
    const now = store.items.find((x) => x.id === line.id)!;
    expect([now.note_id, now.due_at]).toEqual([inbox, new Date(2026, 11, 17, 9).getTime()]);
    await store.history.undo();
    expect(store.items.find((x) => x.id === line.id)!.due_at).toBeNull();
  });

  it("a deadline back to a reminder drops its rhythm", async () => {
    const { store } = await start();
    const one = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && i.alarm === "deadline")!;
    await store.reschedule(one, { due_at: one.due_at!, alarm: "reminder", rhythm: { preset: "gentle" }, repeat: one.repeat }, "Time set");
    const now = store.items.find((x) => x.id === one.id)!;
    expect([now.alarm, now.rhythm]).toEqual(["reminder", null]);
  });

  it("a late repeat moved on its own (Pick a day…): this occurrence only, its own time kept for the next ones", async () => {
    const { store } = await start();
    const rep = store.items.find((i) => i.repeat && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && i.repeat.at)!;
    expect(rep).toBeTruthy();
    const at = rep.repeat!.at;
    const to = new Date(2026, 11, 16, 17, 45).getTime();
    await store.reschedule(rep, { due_at: to, alarm: rep.alarm, rhythm: rep.rhythm, repeat: rep.repeat }, "Time set", true);
    const now = store.items.find((x) => x.id === rep.id)!;
    expect(now.due_at).toBe(to);
    expect(now.repeat?.at).toBe(at);
    await store.history.undo();
    expect(store.items.find((x) => x.id === rep.id)!.due_at).toBe(rep.due_at);
  });

  it("its repeat changed in the card too: the series follows the new time", async () => {
    const { store } = await start();
    const rep = store.items.find((i) => i.repeat && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && i.repeat.at)!;
    const to = new Date(2026, 11, 16, 17, 45).getTime();
    await store.reschedule(rep, { due_at: to, alarm: rep.alarm, rhythm: rep.rhythm, repeat: { ...rep.repeat!, interval: 2 } }, "Time set", true);
    const now = store.items.find((x) => x.id === rep.id)!;
    expect(now.repeat?.interval).toBe(2);
    expect(now.repeat?.at).toBe("17:45");
  });

  it("a line done or gone meanwhile: nothing written, no step", async () => {
    const { store } = await start();
    const one = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && !i.repeat)!;
    await store.toggleDone(one);
    const steps = past(store);
    const w: WhenFields = { due_at: THU.getTime(), alarm: "reminder", rhythm: null, repeat: null };
    expect(await store.reschedule(one, w, "Moved to another day")).toBe(false);
    expect(await store.reschedule({ ...one, id: 999_999 } as Item, w, "Moved to another day")).toBe(false);
    expect(past(store)).toBe(steps);
  });
});

describe("store.captureOn (+ Add on Thursday)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("a time typed alone: that day, into the Inbox (never the note picked on the board), one Undo", async () => {
    const { store } = await start();
    const inbox = await store.inboxId(store.space);
    const other = store.notes.find((n) => !n.archived && n.id !== inbox && n.space === store.space)!;
    store.target = other.id;
    const steps = past(store);
    const made = (await store.captureOn("Call Paul 3pm", THU)) as Item;
    expect(made.text).toBe("Call Paul");
    expect(made.note_id).toBe(inbox);
    expect(made.due_at).toBe(new Date(2026, 11, 17, 15).getTime());
    expect(past(store)).toBe(steps + 1);
    expect(await store.history.undo()).toBe("Added on a day");
    expect(store.items.some((x) => x.id === made.id)).toBe(false);
  });

  it("no time typed: the When card asks; its Set adds the line with all it set", async () => {
    const { store } = await start();
    const n = store.items.length;
    expect(await store.captureOn("Book the tickets !", THU)).toBe("card");
    expect(store.items.length).toBe(n);
    const w: WhenFields = { due_at: new Date(2026, 11, 17, 9).getTime(), alarm: "deadline", rhythm: { preset: "gentle" }, repeat: null };
    const made = (await store.captureOn("Book the tickets !", THU, w)) as Item;
    const now = store.items.find((x) => x.id === made.id)!;
    expect([now.text, now.due_at, now.alarm, now.rhythm]).toEqual(["Book the tickets", w.due_at, "deadline", { preset: "gentle" }]);
    expect(await store.history.undo()).toBe("Added on a day");
    expect(store.items.some((x) => x.id === made.id)).toBe(false);
  });

  it("a day typed wins, said in a toast with Undo", async () => {
    const { store } = await start();
    const made = (await store.captureOn("Pay the bill Friday 3pm", THU)) as Item;
    expect(made.due_at).toBe(new Date(2026, 11, 18, 15).getTime());
    const words = (w: unknown) => (typeof w === "function" ? w() : w);
    expect(words(store.toast?.text)).toMatch(/^Added: /);
    expect(words(store.toast?.action?.label)).toBe("Undo");
  });

  it("a repeat from that day on; a #note files it there", async () => {
    const { store } = await start();
    const rep = (await store.captureOn("Water the plants every day 3pm", THU)) as Item;
    expect(rep.due_at).toBe(new Date(2026, 11, 17, 15).getTime());
    expect(rep.repeat?.freq).toBe("day");
    const note = store.notes.find((n) => !n.archived && n.title && !store.inboxIds.has(n.id))!;
    const tag = note.title.split(/\s+/)[0];
    const filed = (await store.captureOn(`#${tag} Check the figures 4pm`, THU)) as Item;
    expect(store.notes.find((n) => n.id === filed.note_id)?.title.split(/\s+/)[0]).toBe(tag);
    expect(filed.due_at).toBe(new Date(2026, 11, 17, 16).getTime());
  });

  it("nothing typed but a time: nothing made", async () => {
    const { store } = await start();
    expect(await store.captureOn("   ", THU)).toBeNull();
  });
});
