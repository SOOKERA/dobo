// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Breakage fix round, the store (design audit store L1–L3):
// - the ring back crosses to Rust as it should: the key `ringBack` (lib.rs `ring_back`), every
//   field of `RingFields` (L2; the Rust side: db.rs `the_ring_back_the_store_sends_reads_as_a_ring_back`);
// - the board's lists of notes hold no card fields (`ListNote`), so no reader can take a stale fold,
//   paper or colour from them: the type check refuses it (L3); Peek's tones and the Inbox strip's
//   done-last order follow the note as it is now (L3);
// - a step appended in the same write as its line is grouped under it (missing test 4).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Item } from "./types";
import type { RingBack, RingFields } from "./backend";
import { doneOrder } from "./doneOrder";
import { swatchOf } from "./palette";

const NOW = new Date(2026, 11, 14, 10, 30);
const RING_KEYS = ["ring_state", "rings", "last_ring_at", "snooze_until", "on_it_at", "check_at"];
const raw = import.meta.glob<string>(["/src-tauri/src/lib.rs", "/src-tauri/src/db.rs"], { query: "?raw", import: "default", eager: true });

async function start(search = "?boards=sample&calendar=sample") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore(search);
  await s.store.setView("all");
  return s;
}

describe("the ring back across to Rust (store L2)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("@tauri-apps/api/core");
    vi.doUnmock("@tauri-apps/api/event");
    vi.doUnmock("@tauri-apps/api/window");
    vi.doUnmock("@tauri-apps/api/webview");
  });

  it("is sent as `ringBack`, and only when there is one", async () => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    vi.doMock("@tauri-apps/api/core", () => ({
      invoke: async (cmd: string, args?: Record<string, unknown>) => (calls.push([cmd, args]), cmd === "own_folders" ? [] : args?.item),
      convertFileSrc: (p: string) => p,
    }));
    vi.doMock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
    vi.doMock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }));
    vi.doMock("@tauri-apps/api/webview", () => ({ getCurrentWebview: () => ({}) }));
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {}, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
    const { backendPromise, inTauri } = await import("./backend");
    expect(inTauri).toBe(true);
    const api = await backendPromise;
    const item = { id: 7, note_id: 1, kind: "task", text: "Pay" } as Item;
    const fields: RingFields = { ring_state: "", rings: 0, last_ring_at: null, snooze_until: null, on_it_at: null, check_at: null };
    const back: RingBack = { from: fields, to: { ...fields, ring_state: "snoozed", rings: 2 } };
    await api.updateItem(item, false, back);
    expect(calls.at(-1)).toEqual(["update_item", { item, ringBack: back }]);
    await api.updateItem(item, true);
    expect(calls.at(-1)).toEqual(["update_item", { item, keepTime: true }]);
  });

  it("lib.rs's `update_item` takes it as `ring_back: Option<db::RingBack>` (Tauri's camelCase: `ringBack`)", () => {
    const lib = raw["/src-tauri/src/lib.rs"];
    const sig = lib.match(/fn update_item\(([^)]*)\)/)?.[1] ?? "";
    expect(sig).toContain("keep_time: Option<bool>");
    expect(sig).toContain("ring_back: Option<db::RingBack>");
    // (Arguments renamed for the whole command would break both keys.)
    const attr = lib.slice(0, lib.indexOf("fn update_item(")).split("#[tauri::command").at(-1) ?? "";
    expect(attr).not.toMatch(/rename_all/);
  });

  it("holds every field of `RingFields`, as db.rs's test reads it", async () => {
    const { store, api } = await start();
    const it0 = store.items.find((i) => i.kind === "task" && i.due_at != null && i.done_at == null && i.due_at < NOW.getTime() && !i.repeat && i.alarm === "reminder")!;
    await store.answer(it0, "snooze:60");
    const sent: unknown[] = [];
    const upd = api.updateItem.bind(api);
    api.updateItem = (x: Item, keep?: boolean, back?: unknown) => (sent.push(back), upd(x, keep, back as never));
    // (The line menu's switch to a deadline, then its Undo: the path most people take.)
    await store.setAlarm(store.items.find((x) => x.id === it0.id)!, "deadline");
    await store.undo();
    api.updateItem = upd;
    const back = JSON.parse(JSON.stringify(sent.at(-1))) as Record<string, Record<string, unknown>>;
    expect(Object.keys(back).sort()).toEqual(["from", "to"]);
    for (const side of ["from", "to"]) expect(Object.keys(back[side]).sort(), side).toEqual([...RING_KEYS].sort());
    expect(back.to.ring_state).toBe("snoozed");
    // db.rs reads exactly this shape (its literal: the same keys, nulls said).
    const lit = raw["/src-tauri/src/db.rs"].match(/fn the_ring_back_the_store_sends_reads_as_a_ring_back[\s\S]*?let sent = r#"(.*?)"#;/)?.[1];
    expect(lit, "db.rs's literal").toBeTruthy();
    const rust = JSON.parse(lit!) as Record<string, Record<string, unknown>>;
    for (const side of ["from", "to"]) expect(Object.keys(rust[side]).sort(), side).toEqual(Object.keys(back[side]).sort());
  });
});

describe("the board's lists of notes hold no card fields (store L3)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  it("refuses a card field read from them, or one of them handed to a store method (the type check)", async () => {
    const { store } = await start();
    const n = store.boardNotes[0];
    const strip = store.stripNotes[0];
    // (Each line below is refused by `npm run check`: an unused `@ts-expect-error` is an error too.)
    // @ts-expect-error a fold is a card's own field
    void n.folded;
    // @ts-expect-error a colour too
    void store.visibleNotes[0].color;
    // @ts-expect-error a palette too
    void store.spaceNotes[0].palette;
    // @ts-expect-error a paper too
    void n.paper;
    // @ts-expect-error done last too
    void strip.done_last;
    // @ts-expect-error a store method takes the note as it is now (`noteById`)
    const refused = () => store.setFolded(n, true);
    void refused;
    // What the lists are for reads as it is.
    expect(store.noteById(n.id)!.title).toBe(n.title);
    expect(typeof n.wide).toBe("boolean");
  });

  it("Peek's tab takes a note's new colour (its list keeps the older copy)", async () => {
    const { store } = await start();
    // (The server renderer from the same modules as the component, made afresh with the store.)
    const { render } = await import("svelte/server");
    const { default: Peek } = await import("../components/Peek.svelte");
    const n = store.noteById(store.boardNotes.find((x) => !store.inboxIds.has(x.id))!.id)!;
    const list = store.spaceNotes;
    const tabOf = (html: string) => html.split("<button").find((b) => b.includes(`>${n.title}<`)) ?? "";
    const before = tabOf(render(Peek).body);
    const was = swatchOf(n, store.custom).light;
    expect(before).toContain(was.bg);
    const colour = n.palette === "soft" && n.color === "Rose" ? "Sky" : "Rose";
    await store.setColour(n, "soft", colour);
    expect(store.spaceNotes, "the same list").toBe(list);
    const now = swatchOf(store.noteById(n.id)!, store.custom).light;
    expect(now.bg).not.toBe(was.bg);
    const after = tabOf(render(Peek).body);
    expect(after).toContain(now.bg);
    expect(after).toContain(now.dot);
    expect(after).not.toContain(was.bg);
    // Undo: as it was.
    await store.undo();
    expect(tabOf(render(Peek).body)).toContain(was.bg);
  });

  it("the Inbox strip puts its done tasks last as soon as the Inbox note says so, and back", async () => {
    const { store } = await start("?boards=sample");
    const { inboxGroups } = await import("./inbox");
    const inbox = store.noteById(store.stripNotes.find((x) => x.space === "work")!.id)!;
    const tasks = () => inboxGroups().find((g) => g.space === "work")!.tasks.map((x) => x.id);
    const first = store.itemsByNote.get(inbox.id)!.find((x) => x.kind === "task" && x.done_at == null)!;
    await store.toggleDone(first);
    const order = tasks();
    expect(order[0], "done where it is").toBe(first.id);
    const list = store.spaceNotes;
    await store.setDoneLast(store.noteById(inbox.id)!, true);
    expect(store.spaceNotes, "the same list").toBe(list);
    expect(tasks()).toEqual([...order.slice(1), first.id]);
    expect(tasks()).toEqual(doneOrder(inboxGroups().find((g) => g.space === "work")!.tasks, true).map((x) => x.id));
    await store.undo();
    expect(tasks()).toEqual(order);
  });
});

describe("a step appended with its line (missing test 4)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.useRealTimers());

  /** Every note's lines and every line's steps, as a whole regroup makes them. */
  function grouped(items: Item[]) {
    const top = new Map<number, number[]>();
    const steps = new Map<number, number[]>();
    for (const it of [...items].sort((a, b) => a.sort - b.sort || a.id - b.id)) {
      const map = it.parent_id == null ? top : steps;
      const key = it.parent_id ?? it.note_id;
      map.set(key, [...(map.get(key) ?? []), it.id]);
    }
    return { top, steps };
  }

  for (const stepFirst of [false, true]) {
    it(`groups both under their note and line${stepFirst ? " (the step written first)" : ""}`, async () => {
      const { store } = await start();
      const note = store.boardNotes[0].id;
      const base = Math.max(...store.items.map((x) => x.id)) + 1;
      const proto = store.itemsByNote.get(note)![0];
      const line: Item = { ...proto, id: base, parent_id: null, text: "A new line", sort: 99, done_at: null, due_at: null, repeat: null };
      const step: Item = { ...proto, id: base + 1, parent_id: base, text: "Its first step", sort: 0, done_at: null, due_at: null, repeat: null };
      const was = store.stepsOf.get(base);
      expect(was ?? []).toEqual([]);
      store.items = [...store.items, ...(stepFirst ? [step, line] : [line, step])];
      expect(store.stepsOf.get(base)!.map((x) => x.id)).toEqual([step.id]);
      expect(store.itemsByNote.get(note)!.map((x) => x.id)).toContain(line.id);
      expect(store.stepsOf.get(step.id) ?? []).toEqual([]);
      const want = grouped(store.items);
      for (const [k, ids] of want.top) expect(store.itemsByNote.get(k)!.map((x) => x.id), `note ${k}`).toEqual(ids);
      for (const [k, ids] of want.steps) expect(store.stepsOf.get(k)!.map((x) => x.id), `line ${k}`).toEqual(ids);
    });
  }
});
