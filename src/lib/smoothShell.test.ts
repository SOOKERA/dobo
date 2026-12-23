// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smooth round G1, the shell: the board under a view shielded at once instead of made inert (S1),
// the board's place leaving `data-leaving` (S2), the views' keyboard reading the new markers
// (modal.ts, keys.ts), the language switch's held board let go in a calm moment (S6 c), the board's
// own look on the parts that hold cards, never on the column (S8).
import { afterEach, describe, expect, it, vi } from "vitest";

const calm = vi.hoisted(() => ({ waits: [] as { stop?: () => boolean; go: (v: null) => void }[] }));
vi.mock("./calm", () => ({
  calmMoment: (stop?: () => boolean) => new Promise<null>((go) => calm.waits.push({ stop, go })),
}));

import { giveBack, modal, topTrapNode } from "./modal";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  calm.waits.length = 0;
});

const raw = import.meta.glob<string>(["/src/App.svelte", "/src/lib/modal.ts", "/src/lib/keys.ts"], { query: "?raw", import: "default", eager: true });

describe("the board under a view (S1)", () => {
  const app = raw["/src/App.svelte"];
  it("is shielded with the cover itself, at once: no settle wait, no `inert` on the board or the top bar", () => {
    expect(app).toMatch(/<div class="chrome" use:shield=\{fullCover\} data-cover(?: data-[a-z]+)*>/);
    expect(app).toMatch(/<div class="under" use:shield=\{covered\} data-cover(?: data-[a-z]+)*>/);
    expect(app).not.toMatch(/coverSettle|CoverSettle|boardInert|chromeInert/);
  });
  it("the width grip keeps `inert` (two elements: free), so a press over the view's edge goes to the view", () => {
    expect(app).toMatch(/tabindex="0"\s+inert=\{covered\}/);
  });
  it("the Calendar warming out of sight is shielded, never made inert", () => {
    expect(app).not.toMatch(/c\.inert\s*=/);
    expect(app.match(/setShield\(c, (true|false)\)/g)).toEqual(["setShield(c, true)", "setShield(c, false)", "setShield(c, false)"]);
  });
  it("the board's place leaves `data-leaving`, not inert (S2)", () => {
    expect(app).toMatch(/<div class="place looks"[^>]*out:placeOut=\{\{ dir: slide \}\}[^>]*use:quietOut/);
  });
  it("the focus landing under a cover goes to the view on top: modal.ts is the shield's home", () => {
    expect(raw["/src/lib/modal.ts"]).toMatch(/setShieldHome\(topTrapNode\);/);
    expect(raw["/src/lib/modal.ts"]).not.toMatch(/\[inert\]/);
  });
});

describe("a board's own look (S8)", () => {
  const app = raw["/src/App.svelte"];
  // (Six: the bar's and the Inbox's slots, the board's place, the Calendar's, a page's, whose tasks
  // and ideas are cards too, and Recent's, in a page's place.)
  it("is set on the parts that hold cards, never on the board's column", () => {
    const col = /<div\s+class="board-col"[\s\S]*?>/.exec(app)?.[0] ?? "";
    expect(col).not.toMatch(/textured|dark-board/);
    expect(app.match(/class="[^"]*\blooks\b[^"]*" class:textured class:dark-board=\{darkBoard\}/g)?.length).toBe(6);
    expect(app).toMatch(/\.looks\.textured \{\s+--card-shadow:/);
    expect(app).toMatch(/\.looks\.dark-board \{\s+--card-shadow:/);
    expect(app).not.toMatch(/\.board-col\.(textured|dark-board)/);
  });
});

describe("the keys' live lines (keys.ts)", () => {
  it("skip what is inert or leaving, and the board asleep under the Calendar; a shielded board is still the board", () => {
    // (keys.ts reads the store: its words only, here.)
    const LIVE = /export const LIVE = "([^"]+)";/.exec(raw["/src/lib/keys.ts"])?.[1];
    expect(LIVE).toBe(":not([inert], [inert] *, [data-leaving], [data-leaving] *, [data-away] *)");
    expect(LIVE).not.toMatch(/data-covered|data-cover\b/);
  });
});

// ---- modal.ts with the markers ----

/** A view node that may be marked (`data-leaving` / `data-covered`): `closest` answers for it. */
function fakeView(field: { focus: () => void }) {
  const marks = new Set<string>();
  const node = Object.assign(new EventTarget(), {
    isConnected: true,
    marks,
    closest: (sel: string) => ([...marks].some((m) => sel.includes(`[${m}]`)) ? node : null),
    contains: (el: unknown) => el === field,
    hasAttribute: () => false,
    querySelector: () => field,
    querySelectorAll: () => [],
  });
  return node;
}

describe("a view's keyboard with the markers (modal.ts)", () => {
  function page(active: unknown) {
    const body = {};
    const doc = { activeElement: active, body, addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] };
    vi.stubGlobal("document", doc);
    // (Each frame at once: the keyboard comes a frame later, a field's too.)
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => (f(), 0));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    return doc;
  }
  it("a view on its way out (`data-leaving`) never takes the keyboard back when its focus is let go", async () => {
    const field = { isConnected: true, closest: () => null, focus: vi.fn() };
    const node = fakeView(field);
    const doc = page(null);
    const view = modal(node as unknown as HTMLElement, { initial: "#field" });
    expect(field.focus).toHaveBeenCalledTimes(1);
    expect(topTrapNode()).toBe(node);
    // (Still open, its focused control gone: the keyboard comes back to it.)
    doc.activeElement = doc.body;
    node.dispatchEvent(Object.assign(new Event("focusout"), { relatedTarget: null }));
    await new Promise((r) => setTimeout(r));
    expect(field.focus).toHaveBeenCalledTimes(2);
    // (Leaving: quietOut lets its focus go; the view stays where it is.)
    node.marks.add("data-leaving");
    node.dispatchEvent(Object.assign(new Event("focusout"), { relatedTarget: null }));
    await new Promise((r) => setTimeout(r));
    expect(field.focus).toHaveBeenCalledTimes(2);
    view.destroy();
    expect(topTrapNode()).toBeUndefined();
  });
  it("gives the keyboard back to what had it, not to something still shielded (the entry line then)", () => {
    const capture = { closest: () => null, focus: vi.fn() };
    const shielded = { isConnected: true, closest: (sel: string) => (sel.includes("[data-covered]") ? {} : null), focus: vi.fn() };
    const doc = page(null);
    doc.getElementById = (() => capture) as never;
    const node = { contains: () => false } as unknown as HTMLElement;
    giveBack(node, shielded as unknown as Element);
    expect(shielded.focus).not.toHaveBeenCalled();
    expect(capture.focus).toHaveBeenCalledTimes(1);
    // (Its shield gone, as on close: back to it.)
    shielded.closest = () => null;
    giveBack(node, shielded as unknown as Element);
    expect(shielded.focus).toHaveBeenCalledTimes(1);
  });
});

// ---- The language switch's held board (S6 c) ----

describe("the board held by a language switch (S6 c)", () => {
  /** A page with a view (`scope`) over a board that takes its new words later (`data-lang-later`). */
  function page() {
    const anim = () => ({ finished: Promise.resolve(), cancel: () => {} });
    const marks = new Set<string>();
    // (Nothing of the view in sight: no words to fade, smoothLang.test.ts has those.)
    const none = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const scope = { isConnected: true, marks, classList: { add() {}, remove() {} }, animate: anim, getBoundingClientRect: () => none, contains: () => false, closest: (sel: string) => ([...marks].some((m) => sel.includes(`[${m}]`)) ? scope : null) };
    // (A note on it: let go after the board, a frame later; smoothLang.test.ts, G8.)
    // (G9: its lines held and let go a few at a time too: none here.)
    // (In sight: let go with the board as the view leaves.)
    const note = { isConnected: true, style: { contentVisibility: "", containIntrinsicSize: "", contain: "" }, querySelectorAll: () => [], getBoundingClientRect: () => ({ ...none, top: 100, bottom: 300, height: 200 }) };
    const board = { offsetWidth: 400, offsetHeight: 3000, style: { contentVisibility: "", containIntrinsicSize: "" }, note, querySelectorAll: () => [note] };
    vi.stubGlobal("document", {
      documentElement: { lang: "en" },
      body: scope,
      querySelectorAll: (sel: string) => (sel === "[data-lang-later]" ? [board] : []),
    });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }), dispatchEvent: () => true, innerWidth: 420, innerHeight: 900 });
    vi.stubGlobal("getComputedStyle", () => ({ width: "400px", height: "3000px", boxSizing: "content-box" }));
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => setTimeout(() => f(0), 1));
    return { scope, board };
  }
  const frames = (n = 3) => new Promise((r) => setTimeout(r, 4 * n));

  it("stays held after the words have faded in, until a calm moment; a next pick never waits for it", async () => {
    const { switchLanguage, i18n } = await import("./i18n.svelte");
    const { scope, board } = page();
    i18n.system = "en";
    i18n.choice = "en";
    await switchLanguage("fr", () => {}, scope as unknown as Element);
    expect(i18n.lang).toBe("fr");
    // (The switch is done; the board still waits, laid out later.)
    expect(board.style.contentVisibility).toBe("hidden");
    expect(calm.waits).toHaveLength(1);
    calm.waits[0].go(null);
    await frames();
    expect(board.style.contentVisibility).toBe("");
    // (Its notes one a frame after it, each held at its size until then: G8.)
    await frames(4);
    expect(board.note.style).toEqual({ contentVisibility: "", containIntrinsicSize: "", contain: "" });
  });
  it("is let go at once when the view starts to leave (`data-leaving`), calm or not", async () => {
    const { switchLanguage, i18n } = await import("./i18n.svelte");
    const { scope, board } = page();
    i18n.choice = "en";
    await switchLanguage("fr", () => {}, scope as unknown as Element);
    expect(board.style.contentVisibility).toBe("hidden");
    scope.marks.add("data-leaving");
    await frames();
    expect(board.style.contentVisibility).toBe("");
    expect(board.note.style).toEqual({ contentVisibility: "", containIntrinsicSize: "", contain: "" });
    // (Nothing left to wait for.)
    expect(calm.waits[0].stop?.()).toBe(true);
  });
  it("a second switch takes the hold over: only its own calm moment lets the board go", async () => {
    const { switchLanguage, i18n } = await import("./i18n.svelte");
    const { scope, board } = page();
    i18n.choice = "en";
    await switchLanguage("fr", () => {}, scope as unknown as Element);
    await switchLanguage("en", () => {}, scope as unknown as Element);
    expect(calm.waits).toHaveLength(2);
    expect(calm.waits[0].stop?.()).toBe(true);
    calm.waits[0].go(null);
    await frames();
    expect(board.style.contentVisibility).toBe("hidden");
    calm.waits[1].go(null);
    await frames();
    expect(board.style.contentVisibility).toBe("");
    // (Its notes after it, then nothing left watching.)
    await frames(4);
  });
});
