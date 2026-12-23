// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Speed, P3: a page saved wakes only what reads that page. A note's page is its own reactive cell
// (`pageOf`, keyedLists' KeyedCells keyed by the page's note), so a sort, a filter or a view of a list
// of 1,000 lines, saved with its page, no longer goes over every line and every card again; and a
// list's notes and lines, the same as before, are the very same lists.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientModule, type ClientRuntime } from "./testClient";
import type { KeyedCells as Cells } from "./keyedLists.svelte";
import type { testStore } from "./testStore";
import type { Note } from "./types";

type P = { note: number; rev: number };
type Mod = { KeyedCells: new <V>(keyOf?: (v: V) => number) => Cells<V> };
let KC: Mod["KeyedCells"];
let $: ClientRuntime;
beforeAll(async () => {
  const src = import.meta.glob<string>("/src/lib/keyedLists.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/keyedLists.svelte.ts"];
  const c = await clientModule<Mod>(src, "keyedLists.svelte.ts");
  KC = c.mod.KeyedCells;
  $ = c.$;
});

/** Counts the runs of an effect reading `read` (the browser's runtime). */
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

describe("one cell per page, keyed by its note (the browser's runtime)", () => {
  it("a page saved wakes the readers of that page only", () => {
    const k = new KC<P>((p) => p.note);
    const [a, b] = [{ note: 1, rev: 1 }, { note: 2, rev: 1 }];
    k.replace([a, b]);
    const one = watch(() => k.get(1));
    const two = watch(() => k.get(2));
    const b2 = { note: 2, rev: 2 };
    k.replace([a, b2]);
    $.flush();
    expect([one.runs.n, two.runs.n]).toEqual([1, 2]);
    expect(two.runs.seen).toBe(b2);
    // (Its page gone: its reader sees none; the other still sleeps.)
    k.replace([b2]);
    $.flush();
    expect([one.runs.n, one.runs.seen]).toEqual([2, undefined]);
    expect(two.runs.n).toBe(2);
    one.stop();
    two.stop();
  });
  it("a note's id is still the key when none is said", () => {
    const k = new KC<{ id: number }>();
    const n = { id: 4 };
    k.replace([n]);
    expect(k.get(4)).toBe(n);
  });
});

let s: Awaited<ReturnType<typeof testStore>>;
let k: typeof import("./kinds.svelte");
let L: typeof import("./lists.svelte");
const stops: (() => void)[] = [];
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 10, 30), toFake: ["Date"] });
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  L = await import("./lists.svelte");
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const doc = (words: string) => JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "p0" }, content: [{ type: "text", text: words }] }] });

describe("the store's pages, one cell each", () => {
  it("a page saved, made or dropped: pageOf says it as the pages do", async () => {
    const { store } = s;
    const check = () => {
      for (const n of store.notes) expect(store.pageOf(n), n.title).toBe(store.pages.find((p) => p.note === n.id));
    };
    check();
    const fresh = store.notes.find((n: Note) => !store.pageOf(n) && !n.archived && n.title !== "Inbox")!;
    await store.savePage(fresh.id, 0, doc("First words"));
    expect(store.pageOf(fresh)?.summary).toContain("First words");
    check();
    const rev = store.pageOf(fresh)!.rev;
    await store.savePage(fresh.id, rev, doc("Other words"));
    expect(store.pageOf(fresh)?.summary).toContain("Other words");
    check();
    // (Written empty again: nothing kept of it.)
    await store.savePage(fresh.id, rev + 1, doc(""));
    check();
    await store.undo();
    check();
  });
});

describe("a list's lines, a page saved meanwhile", () => {
  it("the same notes and lines: the very same lists, nothing after them worked out again", async () => {
    const kind = k.liveKinds().find((x) => x.name === "Book")!.id;
    const d = new L.ListData(() => ({ kind }));
    stops.push(d.start());
    await vi.waitFor(() => expect(d.ready).toBe(true));
    const lines = d.lines;
    expect(lines.length).toBeGreaterThan(0);
    // (Another page saved, then one of its own books'.)
    const other = s.store.notes.find((n: Note) => !s.store.pageOf(n) && !n.archived && n.title !== "Inbox")!;
    await s.store.savePage(other.id, 0, doc("Words"));
    expect(d.lines).toBe(lines);
    const book = lines[0].note;
    const rev = s.store.pageOf(book)!.rev;
    await s.store.savePage(book.id, rev, doc("Read it twice"));
    expect(d.lines).toBe(lines);
    // (A change it shows: a new list, the other lines the same objects.)
    await k.giveKind({ note: book.id }, null);
    expect(d.lines).not.toBe(lines);
    expect(d.lines.every((l) => lines.includes(l))).toBe(true);
  });
});
