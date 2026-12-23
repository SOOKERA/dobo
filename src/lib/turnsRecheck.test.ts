// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The two rules of the store, one inside the other (turns.ts: the last one asked has the last word;
// history.ts: each Undo takes back its own), where the recheck of their fix rounds found them apart:
// a backup put back, a refusal, a step with no place, a question never answered, Dobo quitting,
// Rust's own news, and what is remembered of rows long gone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { History, PLACE_LIMIT } from "./history";
import type { testStore } from "./testStore";
import type { Everything, Item, Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let page: typeof import("./page.svelte").page;
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  page = (await import("./page.svelte")).page;
  await s.store.setView("work");
});
afterEach(() => vi.useRealTimers());

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const place = (name: string) => s.store.places.find((p) => p.name === name)!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === place(on).id))!;
type Run = (...a: never[]) => Promise<unknown>;
const commands = () => s.api as unknown as Record<string, Run>;
const inner = () => s.store as unknown as Record<string, (...a: never[]) => unknown> & { turns: { told(t: string, r: object): void; sizes(): { at: Record<string, number>; known: Record<string, number> } } };
const saved = async (): Promise<Everything> => (s.api as unknown as { loadAll(): Promise<Everything> }).loadAll();
const labels = () => (s.store.history as unknown as { past: { label: unknown }[] }).past.map((x) => (typeof x.label === "function" ? (x.label as () => string)() : String(x.label)));
const doc = (t: string) => JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
/** Rust: one command after another, each answered `ms` later. */
function rust(ms: number) {
  let line: Promise<unknown> = Promise.resolve();
  for (const [name, f] of Object.entries(commands())) {
    if (typeof f !== "function" || ["fileSrc", "onEvent", "onFocusChanged"].includes(name)) continue;
    const run = f.bind(s.api);
    commands()[name] = (...a) => {
      const did = line.then(() => run(...a));
      line = did.catch(() => {});
      return did.then(
        async (r) => (await wait(ms), r),
        async (e) => (await wait(ms), Promise.reject(e)),
      );
    };
  }
}

describe("R1: a backup put back", () => {
  /** The notes file as the backup has it: `n`'s page as it was. */
  const backup = (n: Note, old: object) => {
    const load = s.api.loadAll.bind(s.api);
    s.api.loadAll = async () => {
      const all = await load();
      return { ...all, pages: all.pages!.map((p) => (p.note === n.id ? old : p)) } as Everything;
    };
  };

  it("a page's first words are the backup's, and follow what is written after it", async () => {
    const { store } = s;
    const n = store.notes.find((x) => !x.archived && x.space === "work" && store.pageOf(x))!;
    const old = structuredClone(store.pageOf(n)!);
    let rev = old.rev;
    for (const t of ["later one", "later two", "later three"]) rev = ((await store.savePage(n.id, rev, doc(t))) as { info: { rev: number } }).info.rev;
    backup(n, old);
    inner().restoredNow();
    await store.reload({ tidy: true });
    expect([store.pageOf(n)!.rev, store.pageOf(n)!.summary]).toEqual([old.rev, old.summary]);
    // (The door gives the next revision of the backup's.)
    s.api.pageSave = async () => ({ ok: true, info: { ...old, rev: old.rev + 1, summary: "after the restore" } });
    await store.savePage(n.id, old.rev, doc("after the restore"));
    expect(store.pageOf(n)!.summary).toBe("after the restore");
  });

  it("the same with Rust's word of it unheard: a page empty in the backup isn't written", async () => {
    const { store } = s;
    const n = store.notes.find((x) => !x.archived && x.space === "work" && store.pageOf(x)?.holds)!;
    await store.savePage(n.id, store.pageOf(n)!.rev, doc("now"));
    backup(n, { ...structuredClone(store.pageOf(n)!), rev: 1, holds: 0, summary: "" });
    await store.reload({ tidy: true });
    expect(store.written(n)).toBe(false);
  });

  it("what Rust tells by itself just after counts: a line ticked from its notification shows ticked", async () => {
    const { store } = s;
    const l = (await store.addLine(note("Words").id, "one", "task"))!;
    inner().restoredNow();
    const news = structuredClone((await s.api.updateItem({ ...l, done_at: 5000 } as Item)) as Item);
    inner().turns.told("items", news);
    store.upsertItem(news);
    expect(store.items.find((i) => i.id === l.id)!.done_at).toBe(news.done_at);
  });

  it("a change held as it comes is never written into the notes put back: refused, and said", async () => {
    const { store } = s;
    const n = note("Words", "Website");
    commands().setHome = () => new Promise(() => {});
    void store.moveNoteTo(n, { space: "work", board: null, inbox: true });
    await wait(5);
    const toast = vi.spyOn(store, "showToast");
    const renamed = store.rename(store.noteById(n.id)!, "Sentences").then(
      () => "saved",
      () => "refused",
    );
    await wait(5);
    // (Rust saves what is written first, and what is held is sent then: it has it before the restore.)
    await page.flushWriting({ id: 1, wait: true }, { writingFlushed: async () => {} });
    inner().restoredNow();
    expect(await renamed).toBe("saved");
    // (Asked after that, and still held as the restore is said: never sent.)
    commands().setHome = () => new Promise(() => {});
    void store.moveNoteTo(note("This week"), { space: "work", board: null, inbox: true });
    await wait(5);
    const late = store.setFolded(store.noteById(note("This week").id)!, true).then(
      () => "saved",
      () => "refused",
    );
    await wait(5);
    inner().restoredNow();
    expect(await late).toBe("refused");
    expect(toast.mock.calls.some(([w]) => String(typeof w === "function" ? (w as () => string)() : w).includes("A backup was just put back"))).toBe(true);
  }, 10_000);
});

describe("F1: a refusal with another change of that note behind it", () => {
  /** Rust's main thread, `updateNote` refused while the disk is full for those `fail` says. */
  function full(fail: () => boolean) {
    let line: Promise<unknown> = Promise.resolve();
    for (const name of ["updateNote", "updateItem", "setSetting", "loadAll"]) {
      const run = commands()[name].bind(s.api);
      commands()[name] = (...a) => {
        const did = line.then(async () => {
          await wait(3);
          if (name === "updateNote" && fail()) throw new Error("disk full");
          return run(...a);
        });
        line = did.catch(() => {});
        return did.catch((e) => {
          inner().saveFailed(e as never);
          return Promise.reject(e);
        });
      };
    }
  }
  const renamedTwice = async (n: Note) => {
    await Promise.all([s.store.rename(n, "First").catch(() => {}), s.store.rename(s.store.noteById(n.id)!, "Second").catch(() => {})]);
    await wait(60);
  };
  const file = async (n: Note) => (await saved()).notes.find((x) => x.id === n.id)!.title;

  it("both refused: the board shows the name saved", async () => {
    const n = note("Words", "Website");
    full(() => true);
    await renamedTwice(n);
    expect([await file(n), s.store.noteById(n.id)!.title]).toEqual(["Words", "Words"]);
  });

  it("the first refused, the second saved: the second shows, and the next change keeps it", async () => {
    const n = note("Words", "Website");
    let k = 0;
    full(() => k++ === 0);
    await renamedTwice(n);
    expect([await file(n), s.store.noteById(n.id)!.title]).toEqual(["Second", "Second"]);
    await s.store.setFolded(s.store.noteById(n.id)!, true);
    expect(await file(n)).toBe("Second");
  });
});

it("two refusals one after the other: the board shows what is saved after both", async () => {
  const { store } = s;
  const l = (await store.addLine(note("Words").id, "first", "task"))!;
  const run = commands().updateItem.bind(s.api);
  commands().updateItem = async () => {
    const e = new Error("disk full");
    inner().saveFailed(e as never);
    throw e;
  };
  await store.editItem(l, "second").catch(() => {});
  await wait(1);
  await store.editItem(store.items.find((i) => i.id === l.id)!, "third").catch(() => {});
  await wait(60);
  commands().updateItem = run;
  // (Before, the second was never read again: within 2 s of the first, it showed "third" for good.)
  expect(store.items.find((i) => i.id === l.id)!.text).toBe("first");
});

describe("O1: each step has its place from the moment it is asked", () => {
  const ways: [string, (n: Note, l: Item) => Promise<unknown>, string][] = [
    ["a line deleted", (_n, l) => s.store.deleteItem(l), "Deleted"],
    ["a line added", (n) => s.store.addLine(n.id, "new", "task"), "Task added"],
    ["a line moved", (_n, l) => s.store.moveItem(l, { noteId: note("This week").id }), "Moved"],
    ["lines moved to a day", (_n, l) => s.store.putItems([{ ...l, due_at: Date.now() + 9e8 }], "Moved" as never), "Moved"],
    ["a note made", () => s.store.newNoteAt("Fresh", { at: "main", space: "work" } as never), "Note added"],
  ];
  it.each(ways)("%s, then a note renamed at once: the rename is taken back first", async (_w, act, label) => {
    const n = note("Words", "Website");
    const l = (await s.store.addLine(n.id, "one", "task"))!;
    rust(4);
    await Promise.all([act(n, l), s.store.rename(s.store.noteById(n.id)!, "Sentences")]);
    expect(labels().slice(-2)).toEqual([label, "Renamed"]);
  });

  it("words added on a Wall, then a note renamed at once", async () => {
    const { wall } = await import("./wall.svelte");
    const n = note("Words", "Website");
    rust(4);
    const board = String(place("Website").id);
    await Promise.all([wall.add({ board, kind: "words", spot: { x: 0, y: 0, w: 200, h: 0, rotation: 0 }, body: { text: "hello", style: {} } }), s.store.rename(n, "Sentences")]);
    expect(labels().slice(-2)).toEqual(["Words added", "Renamed"]);
  });

  it("writing left, its save slower than a rename that follows", async () => {
    const { desk } = await import("./desk.svelte");
    const n = note("Words", "Website");
    let text: string | null = null;
    const { PageWriting } = await import("../components/page/pageWriting.svelte");
    const w = new PageWriting(() => ({ note: n.id }), "wall", () => ({ take: () => text, replace: () => (text = null), rest: () => {}, blur: () => {} }));
    await desk.show({ note: n.id }, w).page;
    expect(await desk.write({ note: n.id }, w)).toBe(true);
    const save = s.api.pageSave.bind(s.api);
    s.api.pageSave = async (...a) => {
      const r = await save(...a);
      await wait(30);
      return r;
    };
    w.onSpellStart();
    text = doc("typed on the wall");
    w.onChange();
    await Promise.all([w.onSpellEnd(), s.store.rename(s.store.noteById(n.id)!, "Sentences")]);
    await wait(50);
    expect(labels().slice(-2)).toEqual(["Writing", "Renamed"]);
    desk.forget();
  });
});

describe("a place never filled is never in the way", () => {
  const step = (label: string, log: string[]) => ({ label, undo: () => void log.push(`undo ${label}`), redo: () => void log.push(`redo ${label}`) });
  it("given up after its limit: what came after is in the list, and its own step, come late, is recorded then", async () => {
    vi.useFakeTimers();
    const h = new History();
    const log: string[] = [];
    const slow = h.reserve();
    h.record(step("after", log));
    expect(h.canUndo).toBe(false);
    vi.advanceTimersByTime(PLACE_LIMIT);
    expect(h.canUndo).toBe(true);
    h.record(step("slow", log), slow);
    await h.undo();
    await h.undo();
    expect(log).toEqual(["undo slow", "undo after"]);
  });
  it("a step come late goes before one asked after it that still waits", async () => {
    vi.useFakeTimers();
    const h = new History();
    const log: string[] = [];
    const old = h.reserve();
    vi.advanceTimersByTime(PLACE_LIMIT - 10);
    const young = h.reserve();
    vi.advanceTimersByTime(20);
    h.record(step("old", log), old);
    h.record(step("young", log), young);
    await h.undo();
    expect(log).toEqual(["undo young"]);
  });
  it("an Undo pressed gives up the places still waiting: it takes back the last step known", async () => {
    const h = new History();
    const log: string[] = [];
    h.record(step("one", log));
    const slow = h.reserve();
    h.record(step("two", log));
    await h.undo();
    expect(log).toEqual(["undo two"]);
    h.record(step("slow", log), slow);
    await h.undo();
    expect(log).toEqual(["undo two", "undo slow"]);
  });
  it("cleared (a restore): a step of before, come late, is never recorded", () => {
    const h = new History();
    const slow = h.reserve();
    h.clear();
    h.record(step("slow", []), slow);
    expect(h.canUndo).toBe(false);
  });
});

describe("N1, N2: nothing waits for ever, and quitting waits for what is held", () => {
  it("one question never answered: what is asked behind it is sent after its limit, and Undo takes back its own", async () => {
    const { store } = s;
    const other = note("This week");
    const l = (await store.addLine(other.id, "one", "task"))!;
    commands().setHome = () => new Promise(() => {});
    void store.moveNoteTo(note("Words", "Website"), { space: "work", board: null, inbox: true });
    await wait(5);
    void store.rename(store.noteById(other.id)!, "Elsewhere");
    void store.setSetting("text_size", 4);
    await store.editItem(l, "two");
    const all = await saved();
    expect([all.notes.find((x) => x.id === other.id)!.title, all.settings.text_size, all.items.find((i) => i.id === l.id)!.text]).toEqual(["Elsewhere", 4, "two"]);
    await store.undo();
    expect(store.items.find((i) => i.id === l.id)?.text).toBe("one");
  });

  it("Rust's flush: what is held behind a slow answer is in the file before Dobo is told all is saved", async () => {
    const { store } = s;
    const other = note("This week");
    const run = s.api.restore.bind(s.api);
    s.api.restore = async (...a) => {
      await wait(80);
      return run(...a);
    };
    const l = (await store.addLine(note("Words", "Website").id, "one", "task"))!;
    await store.deleteItem(l);
    const back = store.undo();
    await wait(15);
    void store.rename(store.noteById(other.id)!, "Elsewhere");
    void store.setSetting("text_size", 4);
    let at: Everything | null = null;
    await page.flushWriting({ id: 1, wait: true }, { writingFlushed: async () => void (at = structuredClone(await saved())) });
    expect([at!.notes.find((x) => x.id === other.id)!.title, at!.settings.text_size]).toEqual(["Elsewhere", 4]);
    await back;
  });

  it("past Rust's 600 ms, what is held is sent all the same", async () => {
    const { store } = s;
    const other = note("This week");
    commands().setHome = () => new Promise(() => {});
    void store.moveNoteTo(note("Words", "Website"), { space: "work", board: null, inbox: true });
    await wait(5);
    void store.rename(store.noteById(other.id)!, "Elsewhere");
    // (By the test's own clock, whatever else the PC is doing: told before Rust stops waiting.)
    vi.useFakeTimers();
    let at: Everything | null = null;
    const told = page.flushWriting({ id: 1, wait: true }, { writingFlushed: async () => void (at = structuredClone(await saved())) });
    await vi.advanceTimersByTimeAsync(599);
    expect(at).not.toBeNull();
    await told;
    expect(at!.notes.find((x) => x.id === other.id)!.title).toBe("Elsewhere");
  });
});

describe("T1: what Rust tells by itself while the notes are being read", () => {
  const slowRead = () => {
    const load = s.api.loadAll.bind(s.api);
    s.api.loadAll = async () => {
      const a = structuredClone(await load());
      await wait(15);
      return a;
    };
  };
  it("a line from the quick dump bar stays on the board", async () => {
    const { store } = s;
    slowRead();
    const read = store.reload();
    await wait(3);
    const made = (await s.api.createItem({ noteId: note("Words").id, kind: "task", text: "dumped", dueAt: null } as never)) as Item;
    inner().turns.told("items", made);
    store.upsertItem(made);
    await read;
    expect(store.items.some((i) => i.id === made.id)).toBe(true);
  });
  it("two readings on their way, both from before it: neither takes it back", async () => {
    const { store } = s;
    const l = (await store.addLine(note("Words").id, "one", "task"))!;
    slowRead();
    const reads = [store.reload(), store.reload()];
    await wait(3);
    const news = structuredClone((await s.api.updateItem({ ...l, done_at: 5000 } as Item)) as Item);
    inner().turns.told("items", news);
    store.upsertItem(news);
    await Promise.all(reads);
    expect(store.items.find((i) => i.id === l.id)!.done_at).toBe(news.done_at);
  });
  it("a line ticked from its notification stays ticked", async () => {
    const { store } = s;
    const l = (await store.addLine(note("Words").id, "one", "task"))!;
    slowRead();
    const read = store.reload();
    await wait(3);
    const news = structuredClone((await s.api.updateItem({ ...l, done_at: 5000 } as Item)) as Item);
    inner().turns.told("items", news);
    store.upsertItem(news);
    await read;
    expect(store.items.find((i) => i.id === l.id)!.done_at).toBe(news.done_at);
  });
});

it("M1: what is remembered of rows long gone is let go at the next reading", async () => {
  const { store } = s;
  const n = note("Words", "Website");
  for (let i = 0; i < 60; i++) {
    const l = (await store.addLine(n.id, `line ${i}`, "task"))!;
    await store.editItem(l, `again ${i}`);
    await store.deleteItem(store.items.find((x) => x.id === l.id)!);
  }
  expect(inner().turns.sizes().at.items).toBeGreaterThan(50);
  await store.reload();
  expect([inner().turns.sizes().at.items, inner().turns.sizes().known.items]).toEqual([0, 0]);
});
