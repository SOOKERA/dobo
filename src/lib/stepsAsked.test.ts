// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Each Undo step has its place in the list from the moment it is asked, the looks' and the kinds' too
// (a change of the vault, from the moment Rust is asked, the order it is done in):
// one answered late never lands behind a change asked after it, so Ctrl+Z takes back the last one
// asked first (history.ts `reserve`). And a change of the vault refused leaves nothing in the file,
// a page made on the way neither, as Rust's savepoint does (the preview's mock, which the stories
// stand on).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Note } from "./types";

// (The parts of the page set aside around a crossfade: nothing here to set aside.)
vi.mock("./lookAside", () => ({
  asideHeld: () => false,
  setAside: () => ({ check() {}, release() {} }),
}));

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let kinds: typeof import("./kinds.svelte");
beforeEach(async () => {
  vi.resetModules();
  vi.unstubAllGlobals();
  s = await (await import("./testStore")).testStore("?vault=sample");
  kinds = await import("./kinds.svelte");
  await s.store.setView("all");
});

const plain = (): Note => s.store.notes.find((n) => !n.archived && !s.store.inboxIds.has(n.id) && s.store.whereOf(n).at === "board" && !s.store.boardOfNote(n))!;
const titleOf = (n: Note) => s.store.noteById(n.id)?.title;
/** A note renamed just after the change: its Undo comes first, then the change's. */
async function renamedAfter(change: () => Promise<unknown>, check: { done: () => unknown; undone: () => unknown }) {
  const { store } = s;
  const n = plain();
  const was = titleOf(n);
  const go = change();
  const renamed = store.rename(n, "Asked after it");
  await Promise.all([go, renamed]);
  expect([titleOf(n), check.done()]).toEqual(["Asked after it", true]);
  await store.undo();
  expect([titleOf(n), check.done()], "the rename, asked last, is taken back first").toEqual([was, true]);
  await store.undo();
  expect(check.undone()).toBe(true);
}

describe("the kinds' changes have their place as they are asked of Rust", () => {
  /** A change whose answer takes a while, a note renamed as soon as it is asked. (Asked of Rust, not at the
   * click: until then it waits for its turn, and what is done meanwhile is done before it.) */
  async function slowly(change: () => Promise<unknown>, check: { done: () => unknown; undone: () => unknown }) {
    const run = s.api.vaultWrite.bind(s.api);
    let heard = () => {};
    const asked = new Promise<void>((ok) => (heard = ok));
    s.api.vaultWrite = async (...a) => {
      const r = await run(...a);
      heard();
      await new Promise((ok) => setTimeout(ok, 25));
      return r;
    };
    const go = change();
    await asked;
    await renamedAfter(() => go, check);
  }

  it("a kind's symbol (its window)", async () => {
    const k = kinds.liveKinds()[0];
    const was = k.symbol;
    const to = was === "book" ? "film" : "book";
    const now = () => s.store.kindById(k.id)?.symbol;
    await slowly(() => kinds.changeKind(k.id, { symbol: to }), { done: () => now() === to, undone: () => now() === was });
  });

  it("a detail changed, and its options (its window, a calculation kept)", async () => {
    const f = s.store.fields.find((x) => x.gone_at == null && x.type === "number")!;
    const now = () => kinds.fieldById(f.id)!;
    const was = f.options.decimals ?? null;
    const to = was === 2 ? 1 : 2;
    await slowly(() => kinds.changeOptions(f.id, () => ({ decimals: to })), { done: () => now().options.decimals === to, undone: () => (now().options.decimals ?? null) === was });
    await slowly(() => kinds.changeField(f.id, { quiet: !f.quiet }), { done: () => now().quiet === !f.quiet, undone: () => now().quiet === f.quiet });
  });

  it("a detail added (a new calculation kept)", async () => {
    const k = kinds.liveKinds()[0];
    const there = () => kinds.fieldsOf(k.id).some((f) => f.name === "Fresh");
    await slowly(() => kinds.addField(k.id, { name: "Fresh", type: "number" }), { done: there, undone: () => !there() });
  });

  it("a new kind with its board", async () => {
    const there = () => kinds.liveKinds().some((k) => k.name === "Trip");
    await slowly(() => kinds.makeKind("Trip"), { done: there, undone: () => !there() });
  });

  it("“Add” in a list of them", async () => {
    const k = kinds.liveKinds().find((x) => kinds.boardOfKind(x))!;
    const there = () => kinds.thingsOf(k.id).some((n) => n.title === "One more");
    await slowly(() => kinds.newOfKind("One more", k.id), { done: there, undone: () => !there() });
  });
});

describe("the looks' changes have their place as they are asked", () => {
  it("a style picked, its crossfade waiting for a frame: a rename asked meanwhile is taken back first", async () => {
    const { look } = await import("./look.svelte");
    const frames: (() => void)[] = [];
    vi.stubGlobal("document", { documentElement: { dataset: { mode: "light" }, style: {} }, querySelector: () => null, hasFocus: () => true, visibilityState: "visible", startViewTransition: () => ({}) });
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, matchMedia: (q: string) => ({ matches: q.includes("reduce"), addEventListener() {} }) });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    const tick = setInterval(() => frames.splice(0).forEach((f) => f()), 2);
    try {
      const was = JSON.stringify(look.active);
      await renamedAfter(() => look.pickStyle({ kind: "ours", id: "blueprint" })!, { done: () => JSON.stringify(look.active) !== was, undone: () => JSON.stringify(look.active) === was });
    } finally {
      clearInterval(tick);
    }
  });
});

describe("a change of the vault refused leaves nothing in the file", () => {
  it("a page made on the way (a kind given, then a refusal) goes with it", async () => {
    const { store, api } = s;
    const n = store.notes.find((x) => !x.archived && !store.pageOf(x))!;
    const k = kinds.liveKinds()[0];
    const before = (await api.loadAll()).pages!.map((p) => p.address).sort();
    const a = await api.vaultWrite([{ do: "give", of: { note: n.id }, kind: k.id }, { do: "kind_set", id: "0".repeat(32), name: "Nothing" }]);
    expect(a.ok).toBe(false);
    expect((await api.loadAll()).pages!.map((p) => p.address).sort()).toEqual(before);
  });
});
