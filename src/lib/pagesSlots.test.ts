// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Writing on notes, as laid down before the page view comes: the page's state (leave saves,
// then closes; Rust's flush is answered), and the preview's door (backendMockPages.ts), which the
// store reads as Rust's: a save only at its revision, a written note to the Trash when deleted.
import { describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { page } from "./page.svelte";
import { fold, walk } from "./backendMockPages";
import { emptyPage, type PageDoc } from "./writing/types";

// (One preview backend for the whole file, as in the app: each test writes on notes of its own.)
const fresh = async (api: Awaited<ReturnType<typeof testStore>>["api"], title: string) => api.createNote(title, "work", "soft", "Sky");

const doc = (...words: string[]): string =>
  JSON.stringify({ format: 1, type: "doc", content: words.map((w, i) => ({ type: "paragraph", attrs: { id: `p${i}` }, content: [{ type: "text", text: w }] })) } satisfies PageDoc);

describe("the page's state", () => {
  it("opens, and leave saves first, then closes; closed, leave does nothing", async () => {
    const said: string[] = [];
    const off = page.attach({ flush: async () => void said.push("saved") });
    await page.openPage(7, "menu", "b1");
    expect([page.open, page.noteId, page.from, page.block]).toEqual([true, 7, "menu", "b1"]);
    const left = page.leave();
    // (Closed at once, so whatever called it goes on in the same moment.)
    expect(page.open).toBe(false);
    await left;
    expect(said).toEqual(["saved"]);
    await page.leave();
    expect(said).toEqual(["saved"]);
    off();
  });

  it("another note's page: the first is saved and closed before", async () => {
    const said: string[] = [];
    const off = page.attach({ flush: async () => void said.push(`saved ${page.noteId}`) });
    await page.openPage(1, "menu");
    await page.openPage(2, "search");
    expect([page.open, page.noteId, page.from]).toEqual([true, 2, "search"]);
    expect(said).toEqual(["saved 1"]);
    await page.leave();
    off();
  });

  it("Rust's flush is answered when it waits, even with no page and a save that failed", async () => {
    const answered: number[] = [];
    const api = { writingFlushed: async (id: number) => void answered.push(id) };
    await page.flushWriting({ id: 3, wait: true }, api);
    await page.flushWriting({ id: 4, wait: false }, api);
    const off = page.attach({ flush: () => Promise.reject("disk full") });
    await page.flushWriting({ id: 5, wait: true }, api);
    off();
    expect(answered).toEqual([3, 5]);
  });

  it("a drop goes to the page only while it shows", async () => {
    const got: string[][] = [];
    const off = page.attach({ drop: (paths) => (got.push(paths), true) });
    expect(page.drop(["a.png"], 0, 0)).toBe(false);
    await page.openPage(1, "menu");
    expect(page.drop(["b.png"], 10, 10)).toBe(true);
    await page.leave();
    off();
    expect(got).toEqual([["b.png"]]);
  });
});

describe("the preview's door (pages.rs, as backendMockPages.ts keeps it)", () => {
  it("reads what a page holds and its first words as Rust does", () => {
    const w = walk({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Buy oak  planks" }] }, { type: "divider" }, { type: "mention", attrs: {} }] });
    expect(w.holds).toBe(3 + 1 + 1);
    expect(w.summary).toBe("Buy oak planks");
    expect(walk(emptyPage() as never).holds).toBe(0);
    expect(fold("Cœur, élève, Æther")).toBe("coeur, eleve, aether");
  });

  it("?pages=sample: two pages in load_all, never their writing; pageOf finds them", async () => {
    const { store } = await testStore("?pages=sample");
    expect(store.pages.length).toBe(2);
    for (const p of store.pages) expect(Object.keys(p).sort()).toEqual(["address", "cover", "details", "format", "holds", "kind", "krev", "note", "rev", "summary"]);
    const welcome = store.notes.find((n) => n.title === "Welcome screen")!;
    expect(store.pageOf(welcome)?.holds).toBeGreaterThan(0);
    expect(store.pageOf(welcome.id)?.summary.startsWith("The first screen")).toBe(true);
  });

  it("a save is kept only at its revision; a first save that holds nothing writes nothing", async () => {
    const { store, api } = await testStore();
    const n = await fresh(api, "Door");
    expect(await store.readPage(n.id)).toBeNull();
    const empty = await store.savePage(n.id, 0, JSON.stringify(emptyPage()));
    expect(empty).toMatchObject({ ok: true, info: { rev: 0, holds: 0 } });
    expect(store.pageOf(n)).toBeUndefined();
    const first = await store.savePage(n.id, 0, doc("First words"));
    expect(first).toMatchObject({ ok: true, info: { rev: 1, holds: 2, summary: "First words" } });
    expect(store.pageOf(n)?.rev).toBe(1);
    // (Saved meanwhile elsewhere: refused, with what's saved now.)
    const stale = await store.savePage(n.id, 0, doc("Older"));
    expect(stale).toMatchObject({ ok: false, why: "stale", saved: { rev: 1 } });
    expect(await api.pageSave(n.id, 1, JSON.stringify({ format: 2, type: "doc", content: [] }))).toMatchObject({ ok: false, why: "newer" });
    expect(await api.pageSave(n.id, 1, "x".repeat(4 * 1024 * 1024 + 1))).toMatchObject({ ok: false, why: "too-big" });
    expect(await api.pageSave(999_999, 0, doc("Nowhere"))).toMatchObject({ ok: false, why: "gone" });
    expect((await store.readPage(n.id))?.doc).toBe(doc("First words"));
  });

  it("a written note deleted goes to the Trash; for good, its page waits aside for an Undo", async () => {
    const { store, api } = await testStore();
    const [a, b] = [await fresh(api, "Kept"), await fresh(api, "Not written")];
    await store.savePage(a.id, 0, doc("Kept"));
    expect(await api.deleteNote(a.id)).toEqual({ trashed: true });
    let all = await api.loadAll();
    expect(all.things?.find((t) => t.note_id === a.id)?.away).toBe("trash");
    expect(all.notes.some((n) => n.id === a.id)).toBe(true);
    // (A note with nothing written goes as before.)
    expect(await api.deleteNote(b.id)).toEqual({ trashed: false });
    // For good: gone, and its page with it from load_all; put back, its page is back too.
    const note = all.notes.find((n) => n.id === a.id)!;
    expect(await api.deleteNote(a.id, true)).toEqual({ trashed: false });
    all = await api.loadAll();
    expect(all.pages?.some((p) => p.note === a.id)).toBe(false);
    await api.restore([note], [], []);
    all = await api.loadAll();
    expect(all.pages?.find((p) => p.note === a.id)?.summary).toBe("Kept");
  });

  it("search finds beginnings of words, œ and accents folded, the words found marked", async () => {
    const { store, api } = await testStore();
    const [a, b] = [await fresh(api, "Cœur"), await fresh(api, "Coeur")];
    await store.savePage(a.id, 0, doc("Le cœurdonnant de l’élèvequin"));
    await store.savePage(b.id, 0, doc("Another coeurdonnant here"));
    const hits = await api.searchWriting("coeurd ELEVEQ", 10);
    expect(hits.map((h) => h.note)).toEqual([a.id]);
    const h = hits[0];
    expect(h.marks.map(([s, e]) => h.snippet.slice(s, e))).toEqual(["cœurd", "élèveq"]);
    expect((await api.searchWriting("oeurdon", 10)).length).toBe(0);
    expect((await api.searchWriting("coeurdon", 10)).map((x) => x.note).sort()).toEqual([a.id, b.id].sort());
  });
});
