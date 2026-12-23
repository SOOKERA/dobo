// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// App audit, fixer F (shell and speed core): a setting written wakes only what reads it, the look
// back's day stays the same object while its day is the same, a card's sizes are read once the
// page is written (and kept if it turns back), a view's keyboard comes a frame later unless it is
// a field, and a long wait for an idle moment settles for a frame's spare time.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { card, fold } from "./motion";
import { modal } from "./modal";
import { FRAME_ROOM, LONG_WAIT, roomFor } from "./calm";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample");
});

describe("a setting written (speed M7)", () => {
  // (In place: only what reads that one setting wakes, not every reader of any setting.)
  it("is written in place: the settings stay the same object, the value is there", async () => {
    const { store } = s;
    const was = store.settings;
    await store.setSetting("note_size", "large");
    expect(store.settings).toBe(was);
    expect(store.settings.note_size).toBe("large");
    expect(store.size).toBe("large");
    await store.setSetting("note_size", "comfortable");
    expect(store.size).toBe("comfortable");
  });
});

describe("the look back's day (speed M5)", () => {
  it("is the same object while its day is the same: a clock tick wakes nothing that reads it", () => {
    const { store } = s;
    store.openLookback();
    const day = store.lookback;
    expect(day).toBeInstanceOf(Date);
    store.now = new Date(store.now.getTime() + 60_000);
    expect(store.lookback).toBe(day);
    // (Another day: another Date.)
    store.now = new Date(store.now.getTime() + 86_400_000);
    expect(store.lookback).not.toBe(day);
    void store.dismissLookback();
  });
});

describe("a card's sizes (speed H3)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("are read once the page is written, not as the change is made, and once only", () => {
    const read = vi.fn(() => ({ height: "40px", marginTop: "2px", marginBottom: "0", paddingTop: "0", paddingBottom: "0", borderTopWidth: "0", borderBottomWidth: "0" }));
    vi.stubGlobal("getComputedStyle", read);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const el = {} as Element;
    const made = card(el, { duration: 300 }, { direction: "both" });
    expect(read).not.toHaveBeenCalled();
    expect(typeof made).toBe("function");
    const go = made as (o: { direction: "in" | "out" }) => { duration: number; css: (t: number, u: number) => string };
    const a = go({ direction: "in" });
    expect(read).toHaveBeenCalledTimes(1);
    expect(a.duration).toBe(300);
    expect(a.css(1, 0)).toContain("height:40.00px");
    // (Turned back halfway: the same sizes, never read again from the half-open card.)
    const b = go({ direction: "out" });
    expect(read).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);
  });
  it("a fold too; reduced motion only fades, nothing read", () => {
    const read = vi.fn();
    vi.stubGlobal("getComputedStyle", read);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const r = fold({} as Element) as { duration: number };
    expect(r.duration).toBe(140);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("a view taking the keyboard (speed L5)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const view = (target: { focus: () => void; matches?: (s: string) => boolean }) =>
    Object.assign(new EventTarget(), {
      isConnected: true,
      closest: () => null,
      contains: (el: unknown) => el === target,
      hasAttribute: () => true,
      querySelector: () => target,
      querySelectorAll: () => [],
    }) as unknown as HTMLElement;
  const page = (frames: (() => void)[]) => {
    const was = { isConnected: true, closest: () => null, focus: vi.fn(), blur: vi.fn() };
    vi.stubGlobal("document", { activeElement: was, body: {}, addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => (frames.push(f), frames.length));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    return was;
  };
  it("a button or the view itself: a frame later, once it is laid out", () => {
    const frames: (() => void)[] = [];
    page(frames);
    const button = { focus: vi.fn(), isConnected: true, closest: () => null, matches: (sel: string) => sel === "button" };
    const node = view(button);
    const m = modal(node, { initial: "#go" });
    expect(button.focus).not.toHaveBeenCalled();
    for (const f of frames.splice(0)) f();
    expect(button.focus).toHaveBeenCalledTimes(1);
    m.destroy();
  });
  it("not if the keyboard went elsewhere meanwhile, or the view closed", () => {
    const frames: (() => void)[] = [];
    const was = page(frames);
    const button = { focus: vi.fn(), isConnected: true, closest: () => null, matches: () => false };
    const m = modal(view(button), { initial: "#go" });
    (document as unknown as { activeElement: unknown }).activeElement = { other: true };
    for (const f of frames.splice(0)) f();
    expect(button.focus).not.toHaveBeenCalled();
    m.destroy();
    (document as unknown as { activeElement: unknown }).activeElement = was;
    const again = modal(view(button), { initial: "#go" });
    again.destroy();
    for (const f of frames.splice(0)) f();
    expect(button.focus).not.toHaveBeenCalled();
  });
  it("a field a frame later too; what is typed right away still goes there", () => {
    const frames: (() => void)[] = [];
    page(frames);
    let early: ((e: KeyboardEvent) => void) | null = null;
    vi.stubGlobal("window", { addEventListener: (_t: string, f: (e: KeyboardEvent) => void) => (early = f), removeEventListener: () => (early = null) });
    const field = { focus: vi.fn(), isConnected: true, closest: () => null, matches: (sel: string) => sel.includes("input"), dispatchEvent: vi.fn() };
    const m = modal(view(field), { initial: "#find" });
    expect(field.focus).not.toHaveBeenCalled();
    // (A letter in that frame: the field takes the keyboard during its keydown, and the key goes
    // on, so its character lands in the field.)
    const key = { key: "d", ctrlKey: false, altKey: false, metaKey: false, isComposing: false, keyCode: 68, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
    early!(key as unknown as KeyboardEvent);
    expect(field.focus).toHaveBeenCalledTimes(1);
    expect(key.preventDefault).not.toHaveBeenCalled();
    m.destroy();
  });
  it("a field: with no key meanwhile, it takes the keyboard a frame later", () => {
    const frames: (() => void)[] = [];
    page(frames);
    const field = { focus: vi.fn(), isConnected: true, closest: () => null, matches: (sel: string) => sel.includes("input") };
    const m = modal(view(field), { initial: "#find" });
    expect(field.focus).not.toHaveBeenCalled();
    for (const f of frames.splice(0)) f();
    expect(field.focus).toHaveBeenCalledTimes(1);
    m.destroy();
  });
});

describe("waiting for an idle moment (speed L2)", () => {
  it("asks for its room, then, after a long wait, a frame's spare time", () => {
    expect(roomFor(20, 0)).toBe(20);
    expect(roomFor(45, LONG_WAIT - 1)).toBe(45);
    expect(roomFor(45, LONG_WAIT)).toBe(FRAME_ROOM);
    expect(roomFor(8, LONG_WAIT * 2)).toBe(8);
  });
});

describe("a box easing its height (speed M9)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reads nothing as it starts: its first heights are the observer's first entries", async () => {
    const { easeHeight } = await import("./motion");
    let deliver: (es: unknown[]) => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(f: (es: unknown[]) => void) {
          deliver = f;
        }
        observe() {}
        disconnect() {}
      },
    );
    const read = vi.fn(() => ({ height: "0px" }));
    vi.stubGlobal("getComputedStyle", read);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const rect = vi.fn();
    const inner = { getBoundingClientRect: rect } as unknown as HTMLElement;
    const animate = vi.fn((_k: Keyframe[], _o?: unknown) => ({ finished: Promise.resolve(), cancel() {}, addEventListener() {}, onfinish: null }));
    const node = { firstElementChild: inner, getBoundingClientRect: rect, isConnected: true, style: {}, animate } as unknown as HTMLElement;
    const act = easeHeight(node) as { destroy?: () => void };
    expect(rect).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    // (The first entries: where it starts, nothing eased.)
    deliver([
      { target: inner, borderBoxSize: [{ blockSize: 100 }] },
      { target: node, borderBoxSize: [{ blockSize: 116 }] },
    ]);
    expect(animate).not.toHaveBeenCalled();
    // (It grows: from its box's height, with what the box adds around it.)
    deliver([{ target: inner, borderBoxSize: [{ blockSize: 140 }] }]);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0][0]).toEqual([{ height: "116px" }, { height: "156px" }]);
    expect(rect).not.toHaveBeenCalled();
    act.destroy?.();
  });
});

describe("light or dark (speed M10)", () => {
  it("leaves the clock as it is; by the hour reads the time now", async () => {
    const { store } = s;
    const { look } = await import("./look.svelte");
    const now = store.now;
    await look.setDarkMode({ mode: "dark", from: "19:00", until: "07:00" });
    expect(store.now).toBe(now);
    await look.setDarkMode({ mode: "hours", from: "19:00", until: "07:00" });
    expect(store.now).not.toBe(now);
    await look.setDarkMode({ mode: "windows", from: "19:00", until: "07:00" });
  });
});

describe("the shell's rules (time M2, places L7, speed M8, words M7, H2, M9)", () => {
  const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/SizeControl.svelte", "/src/components/Header.svelte", "/src/components/NowCard.svelte", "/src/lib/i18n.svelte.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
  });
  it("the A A A corner, faded, is hidden from the keyboard too, by two rules never joined", () => {
    const sc = raw["/src/components/SizeControl.svelte"];
    expect(sc).toMatch(/\.corner\.hushed \{[^}]*visibility: hidden;[^}]*transition: opacity 0\.18s, visibility 0s 0\.18s;/);
    expect(sc).toMatch(/\.corner\.aside:not\(\.hushed\) \{[^}]*visibility: hidden;/);
    expect(sc).not.toMatch(/\.corner\.hushed,\s*\.corner\.aside/);
  });
  it("Settings' found words are highlighted under Settings' sheet only", async () => {
    // (CSS comes in empty through Vite here: read from the disk.)
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const css: string = fs.readFileSync("src/app.css", "utf8");
    expect(css).toMatch(/\.sheet\[role="dialog"\] ::highlight\(settings-find\)/);
    expect(css).not.toMatch(/^::highlight\(settings-find\)/m);
  });
  it("the Boards button says open or closed as the strip's does", () => {
    const h = raw["/src/components/Header.svelte"];
    expect(h).toMatch(/aria-expanded=\{tree\.open\}/);
    expect(h).not.toMatch(/aria-pressed=\{tree\.open\}/);
  });
  it("the header starts in two rows where one never holds, and fits again only on a width change", () => {
    const h = raw["/src/components/Header.svelte"];
    expect(h).toMatch(/const TWO_ROWS_UNDER = 700;/);
    expect(h).toMatch(/let step = \$state\(window\.innerWidth - 24 < TWO_ROWS_UNDER \? 3 : 0\);/);
    expect(h).toMatch(/if \(w !== lastW \|\| w < 0\) \{\s*if \(shown && underView\.hidden\) owed\.add\(\);\s*else fit\(\);/);
  });
  it("the language switch ends its own fades, never asks the page for its animations", () => {
    const i = raw["/src/lib/i18n.svelte.ts"];
    expect(i).toMatch(/for \(const a of fades\) a\.cancel\(\);/);
    expect(i).not.toMatch(/getAnimations\(/);
  });
  it("the board under a view is shielded at once, never made inert (smooth round S1: smoothShell.test.ts)", () => {
    const app = raw["/src/App.svelte"];
    expect(app).toMatch(/<div class="under" use:shield=\{covered\} data-cover(?: data-[a-z]+)*>/);
    expect(app).not.toMatch(/coverSettle/);
  });
  it("the Now card's buttons stay the same list while they are the same", () => {
    const n = raw["/src/components/NowCard.svelte"];
    expect(n).toMatch(/return same \? buttonsWas : \(buttonsWas = b\.map\(\(\[, a, p\]\) => \[a, p\]\)\);/);
    expect(n).toMatch(/\{#each buttons as \[action, primary\] \(action\)\}/);
    expect(n).toMatch(/\{buttonWords\.get\(action\)\}/);
  });
});
