// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The page view's state (B3): Back against elsewhere, where each page was scrolled to, never the
// Inbox; its saving (a pause, a flush that takes what's on screen at once, one save at a time at
// the revision the last one gave, a refusal that never loses what was typed); the block menu's
// finding by the beginnings of words in either language.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, PAGE_TOP } from "./page.svelte";
import { PageSaver, type SaveDoor } from "./pageSaver.svelte";
import { findKinds, foldWord, KIND_LINES } from "../components/page/blockKinds";
import type { SaveAnswer } from "./types";

const info = (note: number, rev: number) => ({ address: "a", note, format: 1, rev, summary: "", holds: 1, kind: null, krev: 0, details: 0, cover: null });

describe("the page's state", () => {
  afterEach(async () => {
    await page.leave();
    page.configure({ refuse: () => false });
  });

  it("Back and elsewhere close it alike, and say which it was (Back: the note glows once)", async () => {
    await page.openPage(4, "menu");
    await page.back();
    expect([page.open, page.closedBy]).toEqual([false, "back"]);
    await page.openPage(4, "mark");
    await page.leave();
    expect([page.open, page.closedBy]).toEqual([false, "away"]);
    // (Closed already: Back does nothing, and says nothing new.)
    await page.back();
    expect(page.closedBy).toBe("away");
  });

  it("keeps where each page was scrolled to while Dobo runs: by its block at the top, and the pixels", () => {
    page.keepScroll(11, { top: 420.6, id: "k07", at: 6, dy: 12.4 });
    page.keepScroll(12, { top: -5, id: "k01", at: 0, dy: 3 });
    expect([page.scrollOf(11), page.scrollOf(12), page.scrollOf(13)]).toEqual([{ top: 421, id: "k07", at: 6, dy: 12 }, PAGE_TOP, PAGE_TOP]);
  });

  it("another note's page takes this one's place without closing in between (audit F9)", async () => {
    let saves = 0;
    let answer: () => void = () => {};
    const off = page.attach({ flush: () => (saves++, new Promise<void>((r) => (answer = r))) });
    await page.openPage(4, "menu");
    const seen: boolean[] = [];
    const next = page.openPage(5, "search", "b1");
    seen.push(page.open);
    expect([page.noteId, page.block, saves]).toEqual([5, "b1", 1]);
    answer();
    await next;
    seen.push(page.open);
    expect(seen).toEqual([true, true]);
    off();
  });

  it("the same page asked again shows the block asked, and keeps one already asked (audit F6)", async () => {
    await page.openPage(4, "menu");
    page.block = null;
    await page.openPage(4, "search", "k12");
    expect(page.block).toBe("k12");
    await page.openPage(4, "menu");
    expect(page.block).toBe("k12");
  });

  it("remembers where the keyboard was only as a page opens over the board, never page to page (audit F8)", async () => {
    let asked = 0;
    page.configure({ refuse: () => false, remember: () => asked++ });
    await page.openPage(4, "menu");
    await page.openPage(5, "search");
    await page.leave();
    await page.openPage(6, "key");
    expect(asked).toBe(2);
  });

  it("its place is kept as it closes or gives way, before anything else (audit F7)", async () => {
    const order: string[] = [];
    const off = page.attach({ keep: () => void order.push("keep"), flush: async () => void order.push("flush") });
    await page.openPage(4, "menu");
    await page.openPage(5, "menu");
    await page.back();
    expect(order).toEqual(["keep", "flush", "keep", "flush"]);
    off();
  });

  it("after a restore it closes without saving anything more (audit D2)", async () => {
    let flushed = 0;
    let discarded = 0;
    const off = page.attach({ flush: async () => void flushed++, discard: () => void discarded++ });
    await page.openPage(4, "menu");
    page.closeUnsaved();
    expect([page.open, page.closedBy, flushed, discarded]).toEqual([false, "away", 0, 1]);
    off();
  });

  it("keeps each page's Not saved copies while Dobo runs, past its closing (audit D8)", async () => {
    page.keepUnsaved(4, [{ id: 1, text: "mine" }]);
    await page.openPage(4, "menu");
    await page.back();
    await page.openPage(5, "menu");
    expect([page.unsavedOf(4), page.unsavedOf(5)]).toEqual([[{ id: 1, text: "mine" }], []]);
    page.keepUnsaved(4, []);
    expect(page.unsavedOf(4)).toEqual([]);
  });

  it("a drop with no page view to take it is not taken: the board's as usual (audit F1)", async () => {
    await page.openPage(4, "menu");
    expect(page.drop(["C:/a.png"], 1, 1)).toBe(false);
    const off = page.attach({ drop: () => true });
    expect(page.drop(["C:/a.png"], 1, 1)).toBe(true);
    off();
    await page.leave();
    expect(page.drop(["C:/a.png"], 1, 1)).toBe(false);
  });

  it("never opens what the board refuses (the Inbox)", async () => {
    page.configure({ refuse: (n) => n === 1 });
    await page.openPage(1, "key");
    expect(page.open).toBe(false);
    await page.openPage(2, "key");
    expect([page.open, page.noteId]).toEqual([true, 2]);
  });
});

describe("saving a page", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A door that keeps what it's given (rev + 1), or answers what `next` says. */
  function door() {
    const seen: [number, string][] = [];
    let rev = 3;
    let next: ((base: number, doc: string) => SaveAnswer | Error) | null = null;
    const save: SaveDoor = async (note, base, doc) => {
      seen.push([base, doc]);
      const forced = next?.(base, doc);
      if (forced instanceof Error) throw forced;
      if (forced) return forced;
      if (base !== rev) return { ok: false, why: "stale", saved: { address: "a", note, format: 1, rev, doc: "theirs" } };
      rev++;
      return { ok: true, info: info(note, rev) };
    };
    return { seen, save, set: (f: typeof next) => (next = f) };
  }

  it("saves at the pause after the last change, once", async () => {
    const d = door();
    let screen = "a";
    const s = new PageSaver(5, { rev: 3, doc: "" }, d.save, () => screen, () => {});
    s.changed();
    screen = "ab";
    await vi.advanceTimersByTimeAsync(300);
    s.changed();
    screen = "abc";
    await vi.advanceTimersByTimeAsync(399);
    expect(d.seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(d.seen).toEqual([[3, "abc"]]);
    expect([s.rev, s.saved, s.pending]).toEqual([4, "abc", false]);
  });

  it("a flush takes what's on screen at that very moment, and saves it without the pause", async () => {
    const d = door();
    let screen = "typed";
    const s = new PageSaver(5, { rev: 3, doc: "" }, d.save, () => screen, () => {});
    s.changed();
    const f = s.flush();
    // (The page closes in the same moment: what shows afterwards isn't the page's.)
    screen = "gone";
    await f;
    expect(d.seen).toEqual([[3, "typed"]]);
    // (Nothing more after it: the pause was let go.)
    await vi.advanceTimersByTimeAsync(1000);
    expect(d.seen.length).toBe(1);
  });

  it("one save at a time, each at the revision the last one gave; the same again isn't sent", async () => {
    const d = door();
    let screen = "one";
    const s = new PageSaver(5, { rev: 3, doc: "" }, d.save, () => screen, () => {});
    const a = s.flush();
    screen = "two";
    const b = s.flush();
    const c = s.flush();
    await Promise.all([a, b, c]);
    expect(d.seen).toEqual([
      [3, "one"],
      [4, "two"],
    ]);
  });

  it("nothing written (null): nothing sent", async () => {
    const d = door();
    const s = new PageSaver(5, { rev: 0, doc: "" }, d.save, () => null, () => {});
    await s.flush();
    expect(d.seen).toEqual([]);
  });

  it("refused (saved meanwhile elsewhere): what was typed is handed over, the next save builds on theirs", async () => {
    const d = door();
    const got: [string, string][] = [];
    let screen = "mine";
    const s = new PageSaver(5, { rev: 1, doc: "" }, d.save, () => screen, (a, unsaved) => got.push([a.why, unsaved]));
    await s.flush();
    expect(got).toEqual([["stale", "mine"]]);
    expect([s.rev, s.saved]).toEqual([3, "theirs"]);
    expect(s.trouble).toEqual({ why: "stale", unsaved: "mine" });
    screen = "again";
    await s.flush();
    expect(d.seen.at(-1)).toEqual([3, "again"]);
    expect([s.rev, s.trouble]).toEqual([4, null]);
  });

  it("a save waiting its turn behind one that is refused is not sent: what it held is in what was kept aside (audit D7)", async () => {
    const d = door();
    const got: string[] = [];
    let screen = "mine";
    const s = new PageSaver(5, { rev: 1, doc: "" }, d.save, () => screen, (_a, unsaved) => got.push(unsaved));
    const first = s.flush();
    screen = "mine, more";
    const second = s.flush();
    await Promise.all([first, second]);
    // (Only the first went: refused, "theirs" kept at 3; the second, taken before the answer,
    // would have written over it.)
    expect(d.seen).toEqual([[1, "mine"]]);
    expect([s.rev, s.saved, got]).toEqual([3, "theirs", ["mine, more"]]);
    screen = "after";
    await s.flush();
    expect(d.seen.at(-1)).toEqual([3, "after"]);
  });

  it("refused with nothing kept (a restore of a time before this page): handed over once, the next save writes it from its start (audit D2)", async () => {
    const d = door();
    const got: string[] = [];
    let screen = "mine";
    const s = new PageSaver(5, { rev: 7, doc: "old" }, d.save, () => screen, (_a, unsaved) => got.push(unsaved));
    d.set((base) => (base !== 0 ? { ok: false, why: "stale", saved: null } : { ok: true, info: info(5, 1) }));
    await s.flush();
    expect([s.rev, s.saved, got]).toEqual([0, "", ["mine"]]);
    // (Before, it stayed at 7: refused again at every pause, one more "Not saved" each time.)
    screen = "mine, more";
    s.changed();
    await vi.advanceTimersByTimeAsync(400);
    expect(d.seen.at(-1)).toEqual([0, "mine, more"]);
    expect([s.rev, s.trouble, got]).toEqual([1, null, ["mine"]]);
  });

  it("a page put back by the board's Undo is saved in the saver's own line: a pause meanwhile comes after it, at its revision (audit D16)", async () => {
    const d = door();
    let screen = "typed";
    const s = new PageSaver(5, { rev: 3, doc: "" }, d.save, () => screen, () => {});
    const put = s.putDoc("undone");
    // (A key typed while the put is on its way: its pause.)
    screen = "undone, then more";
    s.changed();
    const a = await put;
    expect(a.ok).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(d.seen).toEqual([
      [3, "undone"],
      [4, "undone, then more"],
    ]);
    expect([s.rev, s.trouble]).toEqual([5, null]);
  });

  it("a page put back that fails (the disk full): what was taken of it meanwhile isn't saved after it", async () => {
    const d = door();
    let fail = true;
    const failing: SaveDoor = (note, base, doc) => (fail ? Promise.reject(new Error("disk full")) : d.save(note, base, doc));
    const s = new PageSaver(5, { rev: 3, doc: "before" }, failing, () => "put back", () => {});
    const put = s.putDoc("put back").catch(() => "failed");
    // (Taken while it is on its way: the page put back, as the desk shows it until it fails.)
    const pause = s.flush();
    fail = false;
    expect(await put).toBe("failed");
    await pause;
    // (Before, it was sent then: the page held what the desk had taken back off the screen.)
    expect([d.seen, s.rev, s.saved]).toEqual([[], 3, "before"]);
  });

  it("too big or failed: kept on screen, said, and saved again at the next change", async () => {
    const d = door();
    const refused = vi.fn();
    let screen = "huge";
    const s = new PageSaver(5, { rev: 3, doc: "" }, d.save, () => screen, refused);
    d.set(() => ({ ok: false, why: "too-big", saved: null }));
    await s.flush();
    expect(s.trouble).toEqual({ why: "too-big" });
    d.set(() => new Error("disk full"));
    screen = "huge, still";
    await s.flush();
    expect(s.trouble).toEqual({ why: "error", error: "Error: disk full" });
    expect(refused).not.toHaveBeenCalled();
    d.set(null);
    screen = "smaller";
    s.changed();
    await vi.advanceTimersByTimeAsync(400);
    expect([s.trouble, s.saved, s.rev]).toEqual([null, "smaller", 4]);
  });

  it("discarded after a restore: a save still waiting its turn is never sent into the notes put back (audit-b recheck R3)", async () => {
    const d = door();
    let answer: () => void = () => {};
    const slow: SaveDoor = (note, base, doc) => new Promise((res) => (answer = () => void d.save(note, base, doc).then(res)));
    let screen = "before the restore";
    const s = new PageSaver(5, { rev: 3, doc: "" }, slow, () => screen, () => {});
    // A save slower than Rust's wait, and one taken behind it (the flush Rust asked for).
    const first = s.flush();
    screen = "before the restore, more";
    const second = s.flush();
    // The notes put back: the page closes without saving ("restored").
    s.discard();
    const answered = answer;
    answer();
    await first;
    await vi.advanceTimersByTimeAsync(0);
    // (Before, the second went too, at the revision the first gave, into the notes put back.)
    if (answer !== answered) answer();
    await second;
    expect(d.seen).toEqual([[3, "before the restore"]]);
    const put = await s.putDoc("undone");
    expect([put.ok, d.seen.length]).toEqual([false, 1]);
  });

  it("stopped: no more pauses (its last flush took what there was)", async () => {
    const d = door();
    const s = new PageSaver(5, { rev: 3, doc: "" }, d.save, () => "x", () => {});
    s.changed();
    s.stop();
    s.changed();
    await vi.advanceTimersByTimeAsync(1000);
    expect(d.seen).toEqual([]);
  });
});

describe("the block menu finds by the beginnings of words", () => {
  const fr: Record<string, string> = { "Heading 2": "Titre 2", "Tick list": "Cases à cocher", Quote: "Citation", Picture: "Image", Toggle: "Bloc repliable" };
  const en = (l: (typeof KIND_LINES)[number]) => l.label;
  const frName = (l: (typeof KIND_LINES)[number]) => fr[l.label] ?? l.label;
  it("everything for nothing typed, in the menu's order", () => {
    expect(findKinds("", en).map((l) => l.kind)).toEqual(KIND_LINES.map((l) => l.kind));
    expect(KIND_LINES.length).toBe(16);
  });
  it("names first, then other words for them; either language; accents and œ folded", () => {
    expect(findKinds("head", en)[0].kind).toBe("h1");
    expect(findKinds("h2", en).map((l) => l.kind)).toEqual(["h2"]);
    expect(findKinds("tit", frName).map((l) => l.kind).slice(0, 3)).toEqual(["h2", "h1", "h3"]);
    expect(findKinds("case", frName)[0].kind).toBe("ticks");
    expect(findKinds("todo", frName)[0].kind).toBe("ticks");
    expect(findKinds("cit", frName)[0].kind).toBe("quote");
    expect(findKinds("separa", en)[0].kind).toBe("divider");
    expect(findKinds("img", en).map((l) => l.kind)).toEqual(["picture"]);
    expect(findKinds("fich", frName).map((l) => l.kind)).toEqual(["file"]);
    expect(findKinds("pdf", en).map((l) => l.kind)).toEqual(["file"]);
    expect(findKinds("pièce", frName).map((l) => l.kind)).toEqual(["file"]);
    expect(findKinds("zzz", en)).toEqual([]);
    expect(foldWord("Cœur Élève")).toBe("coeur eleve");
  });
});
