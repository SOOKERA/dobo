// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Step B's way in (B5): "Open as a page" in a note's menu, the lines mark on a written card (on a
// Wall too), the first words of a note with only writing, "O" on a focused note, and "+ Add"'s
// Page once a first page exists (D13), Alt+Enter then putting the line under "Added". Before any
// page, a to-do user sees exactly one new line: the menu's.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { EditorState } from "prosemirror-state";
import { testStore } from "./testStore";
import { page } from "./page.svelte";
import { addKey, kindsKey, ROOMY_PAGE_PX, ROOMY_PX } from "./addField";
import { addToPage, type AddToPageDeps } from "./addToPage";
import { firstWords, opensAsPage, pageMark } from "./wayIn";
import { fromJSON, toJSON } from "./writing/json";
import { appendAdded } from "./writing/insert";
import { configureWriting } from "./writing/setup";
import { fr } from "./i18n/fr";
import type { Note, PageRead, SaveAnswer } from "./types";
import type { PageDoc } from "./writing/types";

const SRC = import.meta.glob<string>(
  ["/src/components/AddField.svelte", "/src/components/NoteCard.svelte", "/src/components/NoteMenu.svelte", "/src/lib/keys.ts", "/src/lib/wallKeyRun.ts"],
  { query: "?raw", import: "default", eager: true },
);
const src = (path: string) => SRC[`/src/${path}`];
const markup = (path: string) => src(path).slice(src(path).indexOf("</script>"));

/** The editor's file, as addToPage takes it (its view isn't needed: Node has no page to draw). */
const editor: AddToPageDeps["editor"] = async () => ({
  makeState: (json: unknown) => EditorState.create({ doc: fromJSON(json) }),
  appendAdded,
  toJSON,
});
const para = (id: string, text: string) => ({ type: "paragraph", attrs: { id }, ...(text ? { content: [{ type: "text", text }] } : {}) });
const docOf = (...words: string[]): string => JSON.stringify({ format: 1, type: "doc", content: words.map((w, i) => para(`p${i}`, w)) } satisfies PageDoc);
/** The page's blocks as text: "h3 Added · Thu 17 Dec", "p Milk". */
const blocks = (doc: string) =>
  (JSON.parse(doc) as PageDoc).content.map((b) => `${b.type === "heading" ? "h3" : "p"} ${(b.content ?? []).map((c) => c.text ?? "").join("")}`.trim());
const DAY = new Date(2026, 11, 17, 10, 0);

describe("before any page: step A's, plus one line in the menu (9-first)", () => {
  it("\"+ Add\" has no Page, and its Alt+Enter adds the kind picked", () => {
    expect(addKey({ key: "Enter", shiftKey: false, altKey: true }, "task")).toBe("task");
    expect(addKey({ key: "Enter", shiftKey: false, altKey: true }, "idea")).toBe("idea");
    expect(addKey({ key: "Enter", shiftKey: true, altKey: true }, "task")).toBe("idea");
    expect(addKey({ key: "Enter", shiftKey: false }, "task")).toBe("task");
    // (Page only shows once a first page exists: the button is behind `pages`.)
    const field = markup("components/AddField.svelte");
    expect(field).toMatch(/\{#if pages\}[\s\S]*?class="kind page"[\s\S]*?\{\/if\}/);
    expect(src("components/AddField.svelte")).toMatch(/let pages = \$derived\(store\.begun\);/);
  });

  it("no card shows a mark, a room for one or first words", () => {
    expect(pageMark(undefined, true)).toEqual({ room: false, shown: false });
    expect(firstWords(undefined, true, 0)).toBe("");
    const card = markup("components/NoteCard.svelte");
    expect(card).toMatch(/\{#if pageRoom\}\s+<!--[\s\S]*?-->\s+<span class="page-room">\s+\{#if written\}/);
  });

  it("the menu's one new line, \"Open as a page\", sits right under Add, for every note but the Inbox (D10)", () => {
    const menu = markup("components/NoteMenu.svelte");
    const add = menu.indexOf('t("Add")');
    const open = menu.indexOf('t("Open as a page")');
    expect(add).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(add);
    expect(open).toBeLessThan(menu.indexOf('t("Move to board…")'));
    expect(menu.slice(add, open)).toMatch(/\{#if canPage\}/);
    expect(menu.slice(open - 200, open)).toMatch(/openHere\(note\.id, onWall \? "wall" : "menu", "page", false, e\.detail > 0\);/);
    expect(opensAsPage(3, new Set([3]), () => false)).toBe(false);
    expect(opensAsPage(4, new Set([3]), () => false)).toBe(true);
    expect(opensAsPage(-9, new Set(), (id) => id < 0)).toBe(false);
  });
});

describe("once a first page exists: Page, its key, and the mark", () => {
  it("Page shows; Alt+Enter is its key (never AltGr's); Shift+Enter stays an idea", () => {
    expect(addKey({ key: "Enter", shiftKey: false, altKey: true }, "task", true)).toBe("page");
    expect(addKey({ key: "Enter", shiftKey: false, altKey: true }, "idea", true)).toBe("page");
    expect(addKey({ key: "Enter", shiftKey: false, altKey: true, ctrlKey: true }, "task", true)).toBe("task");
    expect(addKey({ key: "Enter", shiftKey: true, altKey: true }, "task", true)).toBe("idea");
    expect(addKey({ key: "Enter", shiftKey: false }, "page", true)).toBe("page");
    expect(addKey({ key: "Enter", shiftKey: false }, "task", true)).toBe("task");
    // (Page picked with no page anywhere any more: a task, never a line lost.)
    expect(addKey({ key: "Enter", shiftKey: false }, "page", false)).toBe("task");
    // (Three kinds: the arrows go one by one, Home and End to the ends.)
    expect(kindsKey("ArrowRight", 1, 3)).toBe(2);
    expect(kindsKey("ArrowRight", 2, 3)).toBe(2);
    expect(kindsKey("ArrowLeft", 2, 3)).toBe(1);
    expect(kindsKey("End", 0, 3)).toBe(2);
    expect(kindsKey("Home", 2, 3)).toBe(0);
    expect(ROOMY_PAGE_PX).toBeGreaterThan(ROOMY_PX);
    // (A wide note of the narrowest columns shows each key beside its word, as 12-add draws it.)
    expect(2 * 247 + 18 - 2 - 16).toBeGreaterThanOrEqual(ROOMY_PAGE_PX);
  });

  it("Page has its key beside its word with room, on pointing without; its words in French", () => {
    const field = src("components/AddField.svelte");
    expect(field).toMatch(/data-tip-key=\{roomy \? null : "Add to the writing, under Added"\}\s+data-tip-keys=\{roomy \? null : "Alt\+Enter"\}/);
    expect(field).toMatch(/\{t\("Page"\)\}\{#if roomy\}<span class="key" aria-hidden="true">\{keysText\("Alt\+Enter"\)\}<\/span>\{\/if\}/);
    expect(field).toMatch(/\.thumb\.page \{\s+width: var\(--page-w\);\s+transform: translateX\(calc\(var\(--task-w\) \+ var\(--idea-w\) \+ 4px\)\);/);
    for (const k of ["Page", "Open as a page", "Open “{name}” as a page", "Add to the writing, under Added", "A line for its page", "Added to its page", "Couldn’t add it to the page", "Couldn’t add it to the page: {error}", "Open"]) expect(fr, k).toHaveProperty([k]);
  });

  it("the mark: shown once the page holds something, gone when it's emptied, its room kept", () => {
    expect(pageMark({ holds: 4 }, true)).toEqual({ room: true, shown: true });
    expect(pageMark({ holds: 0 }, true)).toEqual({ room: true, shown: false });
    expect(pageMark({ holds: 4 }, false)).toEqual({ room: false, shown: false });
    const card = src("components/NoteCard.svelte");
    // (Last in the head, after ⋯ and the fold arrow, as 9-first draws it; always shown: a touch
    // has no hover. Its tip says what a click does, and O.)
    const end = card.slice(card.indexOf('<span class="end">'), card.indexOf("{#if made}"));
    expect(end.indexOf('class="more"')).toBeLessThan(end.indexOf('class="chev"'));
    expect(end.indexOf('class="chev"')).toBeLessThan(end.indexOf('class="page-mark"'));
    expect(end).toMatch(/class="page-mark" aria-label=\{t\("“\{name\}” has writing in it: open its page", \{ name: noteTitle\(note\) \}\)\} data-tip-key="Open as a page" data-tip-keys="O" onclick=\{openPage\}/);
    // (Its page out beside the board already, a click on it puts it away, as one on the dot: `again`.)
    expect(card).toMatch(/function openPage\(e: MouseEvent\) \{\s+if \(e\.detail && !pressed\) return;\s+if \(strayKey\(e\)\) return;\s+openHere\(note\.id, onWall \? "wall" : "mark", "page", true, e\.detail > 0\);/);
    const css = card.split("<style>")[1];
    expect(css).toMatch(/\.page-room \{\s+flex-shrink: 0;\s+width: 28px;\s+height: 28px;/);
    expect(css.slice(css.indexOf(".page-mark {"), css.indexOf("}", css.indexOf(".page-mark {")))).not.toMatch(/opacity/);
  });

  it("its dot opens it, written in or not: the dot's own button, never the menu's (owner, 2026-12-22)", () => {
    const card = src("components/NoteCard.svelte");
    const head = card.slice(card.indexOf('<div class="head"'), card.indexOf('<span class="end">'));
    // (Every note that opens as a page, whatever its page holds; the Inbox and the tours' samples: a plain dot.)
    expect(head).toMatch(/\{#if canPage\}[\s\S]*?<button class="dot opens"[\s\S]*?onclick=\{openDot\}[\s\S]*?\{:else\}\s+<span class="dot" aria-hidden="true">/);
    expect(head).toMatch(/data-tip-key=\{toolsPress \? null : isBoard \? "Open the board" : aside \? "Put its page away" : "Open as a page"\}/);
    // (It says whether its page is out beside the board, and stays a small page while it is.)
    expect(head).toMatch(/aria-pressed=\{isBoard \? undefined : aside\}/);
    expect(card).toMatch(/\.card:is\(:hover, \.focused, \.turned\) \.ready > \.leaf,/);
    expect(head).not.toMatch(/onMenu/);
    // (Its page; a card that is a board, that board, as O does. A carry let go over it opens nothing.)
    expect(card).toMatch(/function openDot\(e: MouseEvent\) \{[\s\S]*?if \(e\.detail && \(dotPulled \|\| !pressed\)\) return;\s+onlyOnce\(e\);\s+openHere\(note\.id, onWall \? "wall" : "mark", isBoard \? undefined : "page", true, e\.detail > 0\);/);
    // (Pressed and moved, it carries the card, from where it was pressed.)
    expect(card).toMatch(/if \(on && on === dotEl && !toolsPress\) return pressDot\(e\);\s+if \(!on \|\| on === dotEl\) onGrab\(e\);/);
    expect(card).toMatch(/dotPulled = true;\s+onGrab\(e\);/);
    // (With the menu open, a press on the dot closes it, as any press beside it does.)
    expect(src("components/NoteMenu.svelte")).toMatch(/if \(t\.closest\("\.more"\) && t\.closest\("\.card"\) === cardOf\(\)\) return;/);
  });

  it("on a Wall with a tool in hand, a press on the dot or the lines mark is the tool's; each press starts afresh, a title being edited or not", () => {
    const card = src("components/NoteCard.svelte");
    expect(card).toMatch(/let toolsPress = \$derived\(!!onWall && wallUi\.tool !== "select"\);/);
    // (Before anything else in the press: a carry of before is forgotten though the title is edited. And a
    // press the Wall took first, a thread's end, never comes here: the next press anywhere forgets this one before
    // the Wall can take it, so its click opens nothing, on a card pressed before too.)
    expect(card).toMatch(/function grab\(e: PointerEvent\) \{\s+dotPulled = false;\s+pressed = e\.button === 0 && !toolsPress;\s+\/\/[^\n]*\s+\/\/[^\n]*\s+if \(pressed\) addEventListener\("pointerdown", \(\) => \(pressed = false\), \{ capture: true, once: true \}\);\s+if \(e\.button !== 0 \|\| editingTitle\) return;/);
    // (Nor does it look as if it would open: no page, no ground, no hand.)
    expect(card).toMatch(/class:ready=\{!toolsPress\}/);
    const css = card.split("<style>")[1];
    expect(css).toMatch(/\.ready:hover::before,/);
    expect(css).toMatch(/\.ready \{\s+cursor: pointer;/);
    expect(css).not.toMatch(/\.card:is\(:hover, \.focused(, \.turned)?\) \.(leaf|plain >|board >)/);
  });

  it("stands level with the title's first line, on every paper, however long the title", () => {
    const css = src("components/NoteCard.svelte").split("<style>")[1];
    const head = css.slice(css.indexOf("\n  .head {"), css.indexOf("}", css.indexOf("\n  .head {")));
    expect(head).toMatch(/align-items: start;/);
    expect(css).toMatch(/\n  \.title \{[^}]*margin: calc\(\(28px - 1lh\) \/ 2\) 0 0;/);
    expect(css).toMatch(/\n  \.dot \{[^}]*left: 2px;\s+top: -2px;[^}]*margin-top: 2px;/);
  });

  it("the dot at rest is the plain dot; pointed at, one shape becomes the other, both ways, and a plain change with less motion", () => {
    const css = src("components/NoteCard.svelte").split("<style>")[1];
    // (The dot itself shows at rest, and gives its place at the very moment the shape, the same circle, starts.)
    expect(css).toMatch(/\.leaf \{[^}]*opacity: 0;\s+transition:\s+opacity 0s 0\.2s,/);
    expect(css).toMatch(/\.plain > \.swatch \{\s+transition: opacity 0s 0\.2s;/);
    expect(css).toMatch(/\.leaf > \.shape \{\s+d: path\("([^"]+)"\);\s+fill: color-mix\(in oklab, var\(--deep\) calc\(var\(--leaf\) \* 100%\), var\(--dot\)\);\s+transition:\s+d 0\.2s var\(--ease-out\),\s+--leaf 0\.2s;/);
    // (A shape changes smoothly only into one drawn with the same strokes.)
    const paths = [...css.matchAll(/d: path\("(M[^"]+C[^"]+Z)"\)/g)].map((m) => m[1].replace(/[-\d. ]+/g, " "));
    expect(paths.length).toBe(5);
    expect(new Set(paths).size).toBe(1);
    expect(css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n    .leaf,"))).toMatch(/^[^}]*transition: none;/);
  });

  it("a note with only writing shows its first words where \"2 to do\" would be, and isn't \"Empty\"", () => {
    expect(firstWords({ holds: 9, summary: "Dear Paul, the oak table" }, true, 0)).toBe("Dear Paul, the oak table");
    expect(firstWords({ holds: 9, summary: "Dear Paul" }, true, 2)).toBe("");
    expect(firstWords({ holds: 0, summary: "" }, true, 0)).toBe("");
    const card = src("components/NoteCard.svelte");
    expect(card).toMatch(/\.filter\(Boolean\)\.join\(" · "\) \|\| firstWords,/);
    expect(card).toMatch(/\{#if !tasks\.length && !ideas\.length && !pictures\.length && !blanks\.task && !blanks\.idea && !written\}/);
  });
});

describe("\"O\" and the writing's own keys", () => {
  it("O on a focused note opens its page (never the Inbox), as F folds it", () => {
    const keys = src("lib/keys.ts");
    expect(keys).toMatch(/switch \(letter === "f" \|\| letter === "o" \? letter : e\.key\)/);
    expect(keys).toMatch(/case "o":[\s\S]*?if \(ctrl \|\| e\.altKey\) return false;\s+if \(note\.inbox \|\| inMemory\(note\.id\)\) return true;\s+openHere\(note\.id, "key", undefined, true\);/);
  });

  it("the writing is a text field for the board's keys: Ctrl+Z, Backspace, letters and / stay the editor's", () => {
    expect(src("lib/keys.ts")).toMatch(/a\.isContentEditable \|\| !!a\.closest\?\.\(IN_WRITING\)/);
    expect(src("lib/keys.ts")).toMatch(/export const IN_WRITING = "\[data-page\] \.writing";/);
  });

  it("a page over a Wall puts its keys to sleep: nothing made or removed on it out of sight (D2)", () => {
    expect(src("lib/wallKeyRun.ts")).toMatch(/if \(!h \|\| !wallUi\.on\) return false;[\s\S]{0,260}if \(page\.open\) return false;/);
  });
});

describe("Alt+Enter's line lands under \"Added\" (D13)", () => {
  configureWriting({ t: (k, p) => (k === "Added · {date}" ? `Added · ${p?.date}` : k), lang: "en" });

  /** A door in memory, as pages.rs keeps it: a save at the revision read only. */
  function door(start: string | null, { stale = 0, newer = false } = {}) {
    let kept: PageRead | null = start == null ? null : { address: "a", note: 7, format: newer ? 2 : 1, rev: 3, doc: start };
    let staleLeft = stale;
    const steps: { before: string | null; after: string }[] = [];
    const deps: AddToPageDeps = {
      readPage: async () => kept,
      savePage: async (note, base, doc): Promise<SaveAnswer> => {
        if (staleLeft > 0) {
          staleLeft--;
          kept = { ...(kept ?? { address: "a", note, format: 1, rev: 0, doc: docOf("elsewhere") }), rev: (kept?.rev ?? 0) + 1 };
          return { ok: false, why: "stale", saved: kept };
        }
        if (base !== (kept?.rev ?? 0)) return { ok: false, why: "stale", saved: kept };
        kept = { address: "a", note, format: 1, rev: base + 1, doc };
        return { ok: true, info: { address: "a", note, format: 1, rev: base + 1, summary: "", holds: 1, kind: null, krev: 0, details: 0, cover: null } };
      },
      writingStep: (s) => void steps.push({ before: s.before, after: s.after }),
      editor,
    };
    return { deps, steps, kept: () => kept };
  }

  it("at the end of the writing, under the day's heading, made once a day; one Undo step each", async () => {
    const d = door(docOf("The first screen", ""));
    expect(await addToPage(7, "Milk", d.deps, DAY)).toEqual({ ok: true });
    expect(blocks(d.kept()!.doc)).toEqual(["p The first screen", "h3 Added · Thu 17 Dec", "p Milk", "p"]);
    expect(await addToPage(7, "Bread", d.deps, DAY)).toEqual({ ok: true });
    expect(blocks(d.kept()!.doc)).toEqual(["p The first screen", "h3 Added · Thu 17 Dec", "p Milk", "p Bread", "p"]);
    expect(d.steps.length).toBe(2);
    expect(d.steps[0].before).toBe(docOf("The first screen", ""));
    expect(d.steps[1].before).toBe(d.steps[0].after);
  });

  it("a note with no page yet gets one: the heading and the line, its Undo back to nothing", async () => {
    const d = door(null);
    expect(await addToPage(7, "Ask Léa", d.deps, DAY)).toEqual({ ok: true });
    expect(blocks(d.kept()!.doc)).toEqual(["h3 Added · Thu 17 Dec", "p Ask Léa"]);
    expect(d.kept()!.rev).toBe(1);
    expect(d.steps[0].before).toBeNull();
  });

  it("saved meanwhile elsewhere: read again and tried once more; a newer Dobo's page is never written", async () => {
    const d = door(docOf("x"), { stale: 1 });
    expect(await addToPage(7, "Again", d.deps, DAY)).toEqual({ ok: true });
    expect(blocks(d.kept()!.doc)).toContain("p Again");
    const twice = door(docOf("x"), { stale: 2 });
    expect(await addToPage(7, "Again", twice.deps, DAY)).toEqual({ ok: false, why: "stale" });
    expect(twice.steps).toEqual([]);
    const newer = door(docOf("x"), { newer: true });
    expect(await addToPage(7, "No", newer.deps, DAY)).toEqual({ ok: false, why: "newer" });
    expect(newer.kept()!.doc).toBe(docOf("x"));
  });

  it("the field sends Page's lines there, words only, and keeps them when it can't", () => {
    const field = src("components/AddField.svelte");
    expect(field).toMatch(/if \(as === "page"\) \{\s+if \(!\(await toPage\(raw\)\)\) giveBack\(raw, as, words\);/);
    expect(field).toMatch(/draft\.trim\(\) && kind !== "page" \? parseCapture\(draft, kind,/);
    // (Through the desk, then the door: waiting.svelte.ts. Never a way of its own past what is written.)
    expect(field).toMatch(/const toPage = \(raw: string\): Promise<boolean> => sendToPage\(home, raw\);/);
    expect(field).not.toMatch(/savePage|addToPage/);
  });
});

describe("over the preview's door, the store's pages make the marks", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  beforeAll(async () => {
    s = await testStore();
  });
  afterEach(async () => {
    await page.leave();
  });

  it("a page written shows the mark; emptied, the mark goes and its room stays; Alt+Enter's line comes back with Undo", async () => {
    const store = s.store;
    expect(store.begun).toBe(false);
    const n: Note = (await store.fromTemplate(null, "Groceries")) as Note;
    expect(pageMark(store.pageOf(n), true)).toEqual({ room: false, shown: false });
    const a = await addToPage(n.id, "Oat milk", { readPage: (x) => store.readPage(x), savePage: (x, r, d) => store.savePage(x, r, d), writingStep: (sp) => store.writingStep(sp), editor }, DAY);
    expect(a).toEqual({ ok: true });
    expect(store.begun).toBe(true);
    expect(pageMark(store.pageOf(n), true)).toEqual({ room: true, shown: true });
    expect(firstWords(store.pageOf(n), true, 0)).toMatch(/Oat milk/);
    // (Ctrl+Z: the line leaves the writing, the page now empty: no mark, its room kept.)
    await store.undo();
    expect(pageMark(store.pageOf(n), true)).toEqual({ room: true, shown: false });
    await store.redo();
    expect(pageMark(store.pageOf(n), true).shown).toBe(true);
  });
});
