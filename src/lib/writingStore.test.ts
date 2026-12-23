// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Writing on notes in the store (B4), over the preview's door (backendMockPages.ts): a spell of
// writing is one Undo step ("Writing"), saved back through the door; an Undo of a new note never
// removes its writing (a written note goes to the Trash, and Redo puts it back live); "Make it a
// task" is one step; Empty the Trash then Undo brings the writing back; the work-hours clock waits
// while a page shows; Search's "In the writing" group and the one folded line for what's put away.
// (The store never imports the editor: testStore stubs `document`.)
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { desk } from "./desk.svelte";
import { page } from "./page.svelte";
import { i18n } from "./i18n.svelte";
import { awayCounts, awayWords, enterGoes, oneEach, snippetParts } from "./searchWriting";
import type { Note, WritingHit } from "./types";
import type { PageDoc } from "./writing/types";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore();
});
afterEach(async () => {
  i18n.choice = "en";
  await page.leave();
});

const store = () => s.store;
const doc = (...words: string[]): string =>
  JSON.stringify({ format: 1, type: "doc", content: words.map((w, i) => ({ type: "paragraph", attrs: { id: `p${i}` }, content: [{ type: "text", text: w }] })) } satisfies PageDoc);
const ticks = (...lines: string[]): string =>
  JSON.stringify({
    format: 1,
    type: "doc",
    content: [{ type: "tickList", attrs: { id: "l" }, content: lines.map((w, i) => ({ type: "tickItem", attrs: { id: `t${i}`, done: false }, content: [{ type: "paragraph", attrs: { id: `tp${i}` }, content: [{ type: "text", text: w }] }] })) }],
  } satisfies PageDoc);
const live = (id: number) => store().notes.some((n) => n.id === id && !n.archived);
const said = () => {
  const w = store().toast?.text;
  return typeof w === "function" ? w() : w;
};
let made = 0;
/** A new note as "New note" makes it: one Undo step takes it away. */
const fresh = (): Promise<Note> => store().fromTemplate(null, `Written ${++made}`);

/** What the page view does: the page opens, its writing is saved at each pause, and leaving it
 * makes the spell one "Writing" step. */
async function write(n: Note, text: string, step = true) {
  await page.openPage(n.id, "menu");
  const before = (await store().readPage(n.id))?.doc ?? null;
  const a = await store().savePage(n.id, store().pageOf(n)?.rev ?? 0, doc(text));
  expect(a.ok).toBe(true);
  await page.leave();
  if (step) store().writingStep({ note: n.id, before, after: doc(text) });
}

describe("Ctrl+Z after a new note (the test written first)", () => {
  it("new note, write, Back, Ctrl+Z: the writing step goes first, then the note", async () => {
    const n = await fresh();
    await write(n, "Oak planks for the shelf");
    expect(store().pageOf(n)?.holds).toBe(5);

    await store().undo();
    expect(said()).toBe("Writing undone");
    expect(live(n.id)).toBe(true);
    expect(store().pageOf(n)?.holds ?? 0).toBe(0);

    await store().undo();
    expect(said()).toBe("Note taken out");
    expect(store().notes.some((x) => x.id === n.id)).toBe(false);
    expect(store().trash.has(n.id)).toBe(false);
    expect(store().pageOf(n.id)).toBeUndefined();

    // Redo: the note, then its writing, as they were.
    await store().redo();
    expect(live(n.id)).toBe(true);
    await store().redo();
    expect(said()).toBe("Writing redone");
    expect(store().pageOf(n)?.summary).toBe("Oak planks for the shelf");
    expect((await store().readPage(n.id))?.doc).toBe(doc("Oak planks for the shelf"));
  });

  it("with the writing step gone from the history, the note goes to the Trash with its writing; Redo puts it back live", async () => {
    const n = await fresh();
    await write(n, "Never lost", false);
    await store().undo();
    expect(said()).toBe("Note in the Trash, with its writing");
    expect(store().trash.has(n.id)).toBe(true);
    expect(store().trashed.some((x) => x.id === n.id)).toBe(true);
    expect(store().pageOf(n)?.summary).toBe("Never lost");
    expect((await s.api.loadAll()).things?.find((t) => t.note_id === n.id)?.away).toBe("trash");
    // (The way to it, beside Redo.)
    expect(store().toast?.more).toBeTruthy();

    await store().redo();
    expect(live(n.id)).toBe(true);
    expect(store().trash.has(n.id)).toBe(false);
    expect(store().visibleNotes.some((x) => x.id === n.id)).toBe(true);
    expect((await store().readPage(n.id))?.doc).toBe(doc("Never lost"));
    // Undo again: back in the Trash at the time it first went in.
    await store().undo();
    expect(store().trash.has(n.id)).toBe(true);
  });

  it("a new note with writing is never taken away as if never made (Esc on its title)", async () => {
    const n = await fresh();
    await write(n, "Kept", false);
    expect(await store().dropNew(n.id)).toBe(false);
    expect(live(n.id)).toBe(true);
  });

  it("Rust's safety net: a delete it sends to the Trash is read again, and Redo takes it out", async () => {
    const n = await fresh();
    await write(n, "Behind the board's back", false);
    // (The board never heard of that page: the store's list without it.)
    store().pages = store().pages.filter((p) => p.note !== n.id);
    await store().undo();
    expect(store().trash.has(n.id)).toBe(true);
    expect(store().pageOf(n)?.summary).toBe("Behind the board's back");
    await store().redo();
    expect(live(n.id)).toBe(true);
  });

  it("Ctrl+Z under its page, words typed a moment ago: the page saves and closes first, and the note goes to the Trash with them (audit D3)", async () => {
    const n = await fresh();
    await page.openPage(n.id, "menu");
    // (Words typed in the last 400 ms: saved only when the page is asked to.)
    let flushed = 0;
    const off = page.attach({
      flush: async () => {
        flushed++;
        await store().savePage(n.id, store().pageOf(n)?.rev ?? 0, doc("Just typed"));
      },
    });
    try {
      await store().undo();
    } finally {
      off();
    }
    expect(flushed).toBe(1);
    expect(page.open).toBe(false);
    expect(store().trash.has(n.id)).toBe(true);
    expect((await store().readPage(n.id))?.doc).toBe(doc("Just typed"));
    await store().redo();
    expect(live(n.id)).toBe(true);
  });

  it("a note made from a line, then written in: Undo puts the line back and the note in the Trash", async () => {
    const home = await store().fromTemplate(null, "Home of the line");
    const it = (await store().addLine(home.id, "Paint the fence", "task"))!;
    const n = (await store().noteFromLine(it, "work"))!;
    await write(n, "Two coats", false);
    await store().undo();
    expect(store().items.find((x) => x.id === it.id)?.note_id).toBe(home.id);
    expect(store().trash.has(n.id)).toBe(true);
    await store().redo();
    expect(live(n.id)).toBe(true);
    expect(store().items.find((x) => x.id === it.id)?.note_id).toBe(n.id);
  });
});

describe("a spell of writing as one step", () => {
  it("Undo saves the doc before at the revision now; a page saved meanwhile is no refusal", async () => {
    const n = await fresh();
    await write(n, "First");
    await write(n, "Second");
    // (Saved again elsewhere meanwhile, the board not told: its revision is behind.)
    const stale = store().pageOf(n)!;
    await s.api.pageSave(n.id, stale.rev, doc("Second"));
    await store().undo();
    expect((await store().readPage(n.id))?.doc).toBe(doc("First"));
    expect(store().pageOf(n)?.summary).toBe("First");
  });

  it("while its page shows, Undo goes through the open writing (one writer)", async () => {
    const n = await fresh();
    await write(n, "Through the door");
    await page.openPage(n.id, "menu");
    const put: string[] = [];
    const off = store().hostWriting({
      note: n.id,
      put: async (d) => {
        put.push(d);
        return store().savePage(n.id, store().pageOf(n)?.rev ?? 0, d);
      },
    });
    await store().undo();
    off();
    expect(put.length).toBe(1);
    expect(JSON.parse(put[0]).content[0].type).toBe("paragraph");
    expect(store().pageOf(n)?.holds ?? 0).toBe(0);
  });

  it("a refusal is said, never lost: the step stays to try again", async () => {
    const n = await fresh();
    await write(n, "Newer next");
    // (A newer Dobo wrote it since.)
    await s.api.pageSave(n.id, store().pageOf(n)!.rev, JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] }));
    const was = store().pageOf(n)!;
    store().pages = [...store().pages.filter((p) => p.note !== n.id), { ...was, format: 1 }];
    s.api.pageSave = ((orig) => async (note: number, rev: number, d: string) => (note === n.id ? { ok: false as const, why: "newer" as const, saved: null } : orig(note, rev, d)))(s.api.pageSave);
    await store().undo();
    expect(said()).toMatch(/couldn’t be saved: a newer Dobo wrote this page/);
    expect(store().history.canUndo).toBe(true);
  });

  it("nothing changed: no step (the next Undo is the note's)", async () => {
    const n = await fresh();
    store().writingStep({ note: n.id, before: doc("Same"), after: doc("Same") });
    store().writingStep({ note: n.id, before: null, after: JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph" }] }) });
    await store().undo();
    expect(store().notes.some((x) => x.id === n.id)).toBe(false);
  });
});

describe("Make it a task (D6)", () => {
  it("the task is made first, then the tick leaves the writing: one step, Undo and Redo", async () => {
    const n = await fresh();
    await page.openPage(n.id, "menu");
    await store().savePage(n.id, 0, ticks("Call the framer", "Buy glue"));
    await page.leave();
    const order: string[] = [];
    const it = await store().makeItTask(n.id, "Call the framer", {
      before: ticks("Call the framer", "Buy glue"),
      after: ticks("Buy glue"),
      take: async () => {
        order.push(store().items.some((x) => x.note_id === n.id && x.text === "Call the framer") ? "task, then tick" : "tick first");
        await store().savePage(n.id, store().pageOf(n)!.rev, ticks("Buy glue"));
      },
    });
    expect(order).toEqual(["task, then tick"]);
    expect(it?.kind).toBe("task");
    expect(store().pageOf(n)?.summary).toBe("Buy glue");

    await store().undo();
    expect(said()).toBe("Tick back in the writing");
    expect(store().items.some((x) => x.id === it!.id)).toBe(false);
    expect((await store().readPage(n.id))?.doc).toBe(ticks("Call the framer", "Buy glue"));

    await store().redo();
    expect(said()).toBe("Made a task again");
    expect(store().items.find((x) => x.id === it!.id)?.text).toBe("Call the framer");
    expect((await store().readPage(n.id))?.doc).toBe(ticks("Buy glue"));
  });

  it("with no page open, the store takes the tick out through the door itself", async () => {
    const n = await fresh();
    await store().savePage(n.id, 0, ticks("Sand it"));
    const it = await store().makeItTask(n.id, "Sand it", { before: ticks("Sand it"), after: doc("") });
    expect(it?.text).toBe("Sand it");
    expect(store().pageOf(n)?.holds).toBe(0);
  });
});

describe("Empty the Trash, then Undo", () => {
  it("the writing comes back with its note", async () => {
    const n = await fresh();
    await write(n, "Back from the void", false);
    await store().deleteNote(store().notes.find((x) => x.id === n.id)!);
    expect(store().trash.has(n.id)).toBe(true);
    await store().emptyTrash();
    expect(store().notes.some((x) => x.id === n.id)).toBe(false);
    expect(store().pageOf(n.id)).toBeUndefined();
    expect(await store().readPage(n.id)).toBeNull();
    await store().undo();
    expect(store().trash.has(n.id)).toBe(true);
    expect(store().pageOf(n)?.summary).toBe("Back from the void");
    expect((await store().readPage(n.id))?.doc).toBe(doc("Back from the void"));
    await store().redo();
    expect(store().pageOf(n.id)).toBeUndefined();
  });
});

describe("the work-hours clock while a page shows", () => {
  it("never changes the space under a page; it does once the page has gone", async () => {
    const st = store();
    const clock = (st as unknown as { applyClock: (atStart: boolean) => void }).applyClock.bind(st);
    const now = st.clockSpace(new Date());
    const other = now === "work" ? "personal" : "work";
    await st.setSetting("work_hours", { ...st.workHours, on: true });
    await st.setView(other);
    await st.setSetting("clock_space_last", other);
    const n = await fresh();
    await page.openPage(n.id, "menu");
    clock(false);
    await Promise.resolve();
    expect(st.view).toBe(other);
    await page.leave();
    clock(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(st.view).toBe(now);
    await st.setSetting("work_hours", { ...st.workHours, on: false });
  });
});

describe("Search's writing and what's put away", () => {
  const hit = (note: number, snippet: string, marks: [number, number][] = [], away: WritingHit["away"] = ""): WritingHit => ({ note, address: `a${note}`, block: `b${note}`, snippet, marks, away });

  it("the words found are marked by their places in characters (an emoji counts one)", () => {
    expect(snippetParts("…the grain of the oak should", [[18, 21]])).toEqual([
      { text: "…the grain of the ", mark: false },
      { text: "oak", mark: true },
      { text: " should", mark: false },
    ]);
    expect(snippetParts("🌳 oak", [[2, 5]])).toEqual([
      { text: "🌳 ", mark: false },
      { text: "oak", mark: true },
    ]);
    // (Marks out of order or past the end are taken as they can be.)
    expect(snippetParts("ab", [[1, 9]])).toEqual([
      { text: "a", mark: false },
      { text: "b", mark: true },
    ]);
  });

  it("Enter: words in a page open it, put away or not (to read, D10); a name or a line put away shows in its place", () => {
    expect(enterGoes({ kind: "writing", away: "" })).toBe("page");
    expect(enterGoes({ kind: "writing", away: "archive" })).toBe("page");
    expect(enterGoes({ kind: "writing", away: "trash" })).toBe("page");
    for (const kind of ["note", "task", "idea"]) {
      expect(enterGoes({ kind, away: "archive" })).toBe("archive");
      expect(enterGoes({ kind, away: "trash" })).toBe("trash");
      expect(enterGoes({ kind, away: "" })).toBe("board");
    }
    expect(enterGoes({ kind: "away" })).toBe("fold");
    expect(enterGoes({ kind: "board" })).toBe("board");
  });

  it("one hit per note, in the index's order", () => {
    expect(oneEach([hit(1, "a"), hit(2, "b"), hit(1, "c")]).map((h) => h.snippet)).toEqual(["a", "b"]);
  });

  it("the folded line: archive and Trash counted together, said in each language", () => {
    const c = awayCounts(["archive", "trash", "archive", "", "trash", "archive"]);
    expect(c).toEqual({ archive: 3, trash: 2 });
    expect(awayWords(c)).toBe("3 in the Archive · 2 in the Trash");
    expect(awayWords({ archive: 0, trash: 1 })).toBe("1 in the Trash");
    i18n.choice = "fr";
    expect(awayWords({ archive: 2, trash: 1 })).toBe("2 dans les archives · 1 dans la corbeille");
  });

  it("the store asks the index by beginnings of words, and away notes say where they are", async () => {
    const st = store();
    const a = await fresh();
    const b = await fresh();
    await st.savePage(a.id, 0, doc("The grain of the oak should fill the screen"));
    await st.savePage(b.id, 0, doc("An oak leaf pressed in the middle"));
    await st.archive(st.notes.find((x) => x.id === b.id)!);
    const hits = await st.searchWriting("oa", 20);
    const mine = hits.filter((h) => h.note === a.id || h.note === b.id);
    expect(mine.map((h) => [h.note, h.away])).toEqual([
      [a.id, ""],
      [b.id, "archive"],
    ]);
    expect(st.awayOf(b.id)).toBe("archive");
    expect((await st.searchWriting("ak", 20)).some((h) => h.note === a.id)).toBe(false);
  });
});

describe("An Undo of writing over words it doesn't know (audit 2, D2)", () => {
  it("keeps them under the page's “Not saved”, and says so in both languages", async () => {
    const n = await fresh();
    await write(n, "Mine");
    // (Written there by another way, with no step of its own.)
    const a = await store().savePage(n.id, store().pageOf(n)!.rev, doc("Mine", "Theirs"));
    expect(a.ok).toBe(true);
    await store().undo();
    expect(store().pageOf(n)?.holds ?? 0).toBe(0);
    const kept = desk.unsavedOf({ note: n.id });
    expect(kept.map((u) => u.text).join()).toContain("Theirs");
    expect(kept.map((u) => u.text).join()).not.toContain("Mine");
    expect(said()).toBe("Writing undone. The other words are on its page, under “Not saved”");
    i18n.choice = "fr";
    expect(said()).toMatch(/^Modification du texte annulée\. Les autres mots .*sous «.Non enregistré.»$/);
  });
  it("“Put it back in the page”, undone, waits there again; redone, it is in the page", async () => {
    const n = await fresh();
    await write(n, "Mine");
    const before = (await store().readPage(n.id))!.doc;
    const after = doc("Mine", "Kept");
    await store().savePage(n.id, store().pageOf(n)!.rev, after);
    const aside = { id: 900, text: doc("Kept") };
    store().writingStep({ note: n.id, before, after, aside });
    await store().undo();
    expect(desk.unsavedOf({ note: n.id })).toEqual([aside]);
    await store().redo();
    expect(desk.unsavedOf({ note: n.id })).toEqual([]);
    expect((await store().readPage(n.id))!.doc).toBe(after);
  });
});

describe("The clock and a reminder leave what is written in alone (audit 2, D6)", () => {
  it("the page out beside its board, and words being written on a Wall", async () => {
    const st = store() as unknown as { applyClock(b: boolean): void; clockSpace(d: Date): string; workHours: object };
    const from = store().view;
    const other = from === "work" ? "personal" : "work";
    await store().setSetting("work_hours", { ...(st.workHours as object), on: true });
    await store().setSetting("clock_space_last", from);
    st.clockSpace = () => other;
    try {
      page.beside = true;
      st.applyClock(false);
      expect(store().view).toBe(from);
      page.beside = false;
      const n = await fresh();
      const view = { where: "wall" as const, draw() {}, take: () => null, rest() {} };
      const shown = desk.show({ note: n.id }, view);
      await shown.page;
      expect(await desk.write({ note: n.id }, view)).toBe(true);
      st.applyClock(false);
      expect(store().view).toBe(from);
      await shown.leave();
      st.applyClock(false);
      await Promise.resolve();
      expect(store().settings.clock_space_last).toBe(other);
    } finally {
      page.beside = false;
      delete (st as { clockSpace?: unknown }).clockSpace;
      await store().setSetting("work_hours", { ...(st.workHours as object), on: false });
      await store().setView(from);
    }
  });
});
