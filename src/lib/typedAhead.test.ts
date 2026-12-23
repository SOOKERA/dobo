// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What is typed before a page's editor is there (audit 2, W1, W2): which keys are the page's and which
// stay Dobo's, the words put in as if typed there, after the last ones, and, the page left before that,
// put in all the same; a link chosen as the page is left (W8). The keyboard itself, the field and an IME's
// word were tried in a browser: vitest has no page.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeState, toJSON } from "./writing/editor";
import { afterLastWords, typedOnto, type Typed } from "./writing/typeIn";
import { wordsAt } from "./writing/insert";
import type { testStore } from "./testStore";

const key = (k: string, more: Partial<KeyboardEvent> = {}) => ({ key: k, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...more });
const p = (text?: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
const page = (...content: unknown[]) => ({ format: 1, type: "doc", content });
const shape = (doc: unknown): string => {
  const one = (n: { type: string; text?: string; content?: never[] }): string => n.text ?? `${n.type}(${(n.content ?? []).map(one).join(",")})`;
  return ((doc as { content: never[] }).content ?? []).map(one).join(" ");
};
const onto = (doc: unknown, ...steps: Typed[]) => shape(toJSON(typedOnto(makeState(doc), steps).doc));

let s: Awaited<ReturnType<typeof testStore>>;
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
});

describe("the keys", () => {
  it("letters, signs and the ones that move in the words are the field's: never the board's", async () => {
    const { aheadKey } = await import("./typedAhead.svelte");
    for (const k of ["a", "/", "?", " ", "Enter", "ArrowLeft", "Home", "Delete", "Dead", "é"]) expect(aheadKey(key(k), true), k).toBe("type");
    // (AltGr is Ctrl and Alt: it types.)
    expect(aheadKey(key("@", { ctrlKey: true, altKey: true }), true)).toBe("type");
    for (const k of ["z", "y", "v", "c", "a", "x"]) expect(aheadKey(key(k, { ctrlKey: true }), true), k).toBe("type");
  });
  it("the writing's own keys wait their turn", async () => {
    const { aheadKey } = await import("./typedAhead.svelte");
    expect(aheadKey(key("Tab"), false)).toEqual({ key: "Tab" });
    expect(aheadKey(key("Tab", { shiftKey: true }), false)).toEqual({ key: "Tab", shift: true });
    expect(aheadKey(key("Enter", { shiftKey: true }), false)).toEqual({ key: "Enter", shift: true });
    expect(aheadKey(key("b", { ctrlKey: true }), false)).toEqual({ key: "b", ctrl: true });
    expect(aheadKey(key("Backspace"), true)).toEqual({ key: "Backspace" });
    expect(aheadKey(key("Backspace"), false)).toBe("type");
  });
  it("Esc is out of it; Back and the shortcuts stay Dobo's; Alt+Enter held makes no line", async () => {
    const { aheadKey } = await import("./typedAhead.svelte");
    expect(aheadKey(key("Escape"), false)).toBe("out");
    expect(aheadKey(key("ArrowLeft", { altKey: true }), false)).toBe("app");
    expect(aheadKey(key("F", { ctrlKey: true, shiftKey: true }), false)).toBe("app");
    expect(aheadKey(key("F1"), false)).toBe("app");
    expect(aheadKey(key("Enter", { altKey: true }), true)).toBe("no");
  });
  it("its words as a field shows them", async () => {
    const { wordsOf } = await import("./typedAhead.svelte");
    expect(wordsOf([{ text: "a🙂" }, { key: { key: "Backspace" } }, { key: { key: "Enter", shift: true } }, { paste: { text: "b", html: "", files: [] } }, { key: { key: "Tab" } }])).toBe("a\nb");
  });
});

describe("typed into the page in its turn", () => {
  it("as if typed there: a list by its sign, its next line, a step in, bold", () => {
    expect(onto(page(p()), { text: "First/ words\nand on" })).toBe("paragraph(First/ words) paragraph(and on)");
    expect(onto(page(p()), { text: "- milk\nbread\n" }, { key: { key: "Tab" } }, { text: "rye" })).toBe("bulletList(listItem(paragraph(milk)),listItem(paragraph(bread),bulletList(listItem(paragraph(rye)))))");
    expect(onto(page(p()), { text: "ab" }, { key: { key: "Backspace" } }, { paste: { text: "two\nlines", html: "", files: [] } }, { text: "!" })).toMatch(/^paragraph\(atwo\) paragraph\(lines!\)$/);
  });
  it("after the last words, whatever ends the page", () => {
    expect(onto(page(p("one"), p("two")), { text: " more" })).toBe("paragraph(one) paragraph(two more)");
    const line = { type: "divider" };
    expect(onto(page(p("one"), line), { text: " more" })).toBe("paragraph(one more) divider()");
    // (Never where a folded toggle hides it.)
    const folded = { type: "toggle", attrs: { open: false }, content: [p("head"), p("hidden")] };
    expect(onto(page(p("one"), folded), { text: " more" })).toBe("paragraph(one) toggle(paragraph(head more),paragraph(hidden))");
    expect(afterLastWords(makeState(page(line)))).toBeNull();
  });
  it("words are found again where they stand, else the last of them", () => {
    const { doc } = makeState(page(p("Ask @quux"), p("and @quux")));
    expect(wordsAt(doc, "@quux", 5)).toEqual({ from: 5, to: 10 });
    expect(wordsAt(doc, "@quux", 2)).toEqual({ from: 16, to: 21 });
    expect(wordsAt(doc, "@nobody", 5)).toBeNull();
  });
});

describe("a page no view shows any more", () => {
  it("is changed all the same, one Undo step; again after a save that came between; refused: said so", async () => {
    const { changePage } = await import("./pageChange");
    const { store } = s;
    const n = await store.newNoteAt("A page", { at: "main", space: "work" });
    const words = async () => shape(JSON.parse((await store.readPage(n.id))!.doc));
    expect(await changePage({ note: n.id }, () => page(p("kept")) as never)).toBe(true);
    expect(await words()).toBe("paragraph(kept)");
    const save = store.savePage.bind(store);
    let first = true;
    const door = (await import("./desk.svelte")).desk.door!;
    const spy = vi.spyOn(door, "savePage").mockImplementation(async (note, rev, doc) => {
      if (first) {
        first = false;
        await save(note, rev, JSON.stringify(page(p("between"))));
      }
      return save(note, rev, doc);
    });
    expect(await changePage({ note: n.id }, (d) => ({ ...d, content: [...d.content, p("after")] }) as never)).toBe(true);
    expect(await words()).toBe("paragraph(between) paragraph(after)");
    spy.mockRejectedValue("disk full");
    expect(await changePage({ note: n.id }, () => page(p("lost?")) as never)).toBe(false);
    spy.mockRestore();
    await store.undo();
    expect(await words()).toBe("paragraph(between)");
  });
  it("a page opened by \"add\" asks for its end, once; by anything else, not", async () => {
    const { page: P } = await import("./page.svelte");
    const n = s.store.notes.find((x) => x.title === "Welcome screen")!;
    await P.openPage(n.id, "add");
    expect(P.toEnd).toBe(true);
    await P.leave();
    expect(P.toEnd).toBe(false);
    await P.openPage(n.id, "menu");
    expect(P.toEnd).toBe(false);
  });
});
