// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The last smoothness fix round, covers: a view opened from a view that leaves
// takes the keyboard and gives it back down the chain (M3), the wheel over a view fading out goes
// to the board (L1), the keyboard let go of a covered opener (L3), what floats over the board
// closed by a cover (L4), no view over a carried note (L5), a right-click on a veil (L6), the
// dialogs modal for screen readers (L7), every section on a whole pixel (the Settings 1 px).
import { afterEach, describe, expect, it, vi } from "vitest";
import { backTo, modal } from "./modal";
import { LEAVING, passWheel, quietOut, resetShieldForTests, setShield } from "./shield";

const SRC = import.meta.glob<string>(["/src/components/*.svelte", "/src/App.svelte"], { query: "?raw", import: "default", eager: true });
const WINDOW_PAGE = import.meta.glob<string>("/src/components/settings/WindowPage.svelte", { query: "?raw", import: "default", eager: true });
const src = (path: string) => SRC[path];

afterEach(() => {
  vi.unstubAllGlobals();
  resetShieldForTests();
});

// ---- A small page: elements with parents, attributes and focus ----
class Node0 extends EventTarget {
  parentElement: Node0 | null = null;
  attrs = new Map<string, string>();
  connected = true;
  focus = vi.fn(() => void (page.activeElement = this));
  blur = vi.fn(() => void (page.activeElement === this && (page.activeElement = page.body)));
  constructor(public name = "") {
    super();
  }
  add(name = ""): Node0 {
    const k = new Node0(name);
    k.parentElement = this;
    return k;
  }
  get isConnected(): boolean {
    let e: Node0 = this;
    while (e.parentElement) e = e.parentElement;
    return e.connected;
  }
  get ownerDocument() {
    return page as unknown as Document;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  matches(sel: string) {
    return sel.split(",").some((s) => {
      const m = /^\[([\w-]+)\]$/.exec(s.trim());
      return !!m && this.attrs.has(m[1]);
    });
  }
  closest(sel: string): Node0 | null {
    for (let e: Node0 | null = this; e; e = e.parentElement) if (e.matches(sel)) return e;
    return null;
  }
  contains(o: Node0 | null) {
    for (let e = o; e; e = e.parentElement) if (e === this) return true;
    return false;
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
}
let page: { activeElement: Node0 | null; body: Node0; addEventListener: () => void; getElementById: () => null; querySelectorAll: () => never[]; elementsFromPoint?: (x: number, y: number) => Node0[] };
function newPage() {
  const body = new Node0("body");
  page = { activeElement: body, body, addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] };
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", new EventTarget());
  return body;
}
const H = (n: Node0) => n as unknown as HTMLElement;

describe("a view opened from a view that leaves (covers M3)", () => {
  it("takes the keyboard a frame later though the leaving view let it go (nowhere, not where it was)", () => {
    const body = newPage();
    const settingsView = body.add("settings");
    const openArchive = settingsView.add("open the archive");
    page.activeElement = openArchive;
    let frame: (() => void) | null = null;
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => ((frame = f), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const archive = body.add("archive");
    archive.setAttribute("tabindex", "-1");
    const view = modal(H(archive), { initial: "self" });
    // (Settings leaving: quietOut marks it and lets its focus go.)
    settingsView.setAttribute(LEAVING, "");
    page.activeElement = body;
    frame!();
    expect(archive.focus).toHaveBeenCalledTimes(1);
    view.destroy();
  });

  it("…but not when the keyboard went somewhere else meanwhile", () => {
    const body = newPage();
    const opener = body.add("opener");
    const elsewhere = body.add("elsewhere");
    page.activeElement = opener;
    let frame: (() => void) | null = null;
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => ((frame = f), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const archive = body.add("archive");
    archive.setAttribute("tabindex", "-1");
    const view = modal(H(archive), { initial: "self" });
    page.activeElement = elsewhere;
    frame!();
    expect(archive.focus).not.toHaveBeenCalled();
    view.destroy();
  });

  it("closing, gives it back down the chain: what opened the view that opened it", async () => {
    const body = newPage();
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const more = body.add("More");
    // More opens Settings…
    page.activeElement = more;
    const sheet = body.add("settings");
    const settingsView = modal(H(sheet), { initial: "none" });
    const openArchive = sheet.add("open the archive");
    page.activeElement = openArchive;
    // …whose button opens the Archive, Settings leaving for it (then gone from the page).
    const archive = body.add("archive");
    const archiveView = modal(H(archive), { initial: "none" });
    sheet.dispatchEvent(new Event("outrostart"));
    sheet.connected = false;
    sheet.parentElement = null;
    expect(backTo(openArchive as unknown as Element)).toBe(more);
    // The Archive closes: the keyboard goes back to More (not the entry line, not nowhere).
    page.activeElement = body;
    archive.dispatchEvent(new Event("outrostart"));
    await Promise.resolve();
    expect(more.focus).toHaveBeenCalledTimes(1);
    archiveView.destroy();
    settingsView.destroy();
  });

  it("what had it, still there and in reach, is kept as it is", () => {
    const body = newPage();
    const b = body.add("button");
    expect(backTo(b as unknown as Element)).toBe(b);
    expect(backTo(null)).toBeNull();
  });
});

describe("a key on the opener a cover covers, before the view takes the keyboard (covers L3)", () => {
  function setup(covered: boolean) {
    const body = newPage();
    // (The view's own frame is the first asked for; the shield asks for its own after.)
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const win = window as unknown as EventTarget;
    vi.stubGlobal("KeyboardEvent", class extends Event {
      key: string;
      constructor(type: string, init: { key?: string } = {}) {
        super(type, { bubbles: true, cancelable: true });
        this.key = init.key ?? "";
      }
    });
    const chrome = body.add("chrome");
    const tidyButton = chrome.add("Tidy");
    page.activeElement = tidyButton;
    const tidy = body.add("tidy");
    tidy.setAttribute("tabindex", "-1");
    const got = vi.fn();
    tidy.addEventListener("keydown", (e) => got((e as KeyboardEvent).key));
    const view = modal(H(tidy), { initial: "self" });
    if (covered) setShield(H(chrome), true);
    const key = (k: string) => {
      const e = new (globalThis.KeyboardEvent as unknown as new (t: string, i: object) => Event)("keydown", { key: k });
      win.dispatchEvent(e);
      return e;
    };
    return { chrome, tidyButton, tidy, got, view, key, frame: () => frames[0]() };
  }

  it("goes to the view with the keyboard (an Esc at once closes it, never lost under the cover)", () => {
    const { chrome, tidy, got, view, key, frame } = setup(true);
    const e = key("Escape");
    expect(e.defaultPrevented).toBe(true);
    expect(tidy.focus).toHaveBeenCalledTimes(1);
    expect(got).toHaveBeenCalledWith("Escape");
    // (After that frame, nothing more: its own keys are the view's.)
    frame();
    key("a");
    expect(got).toHaveBeenCalledTimes(1);
    setShield(H(chrome), false);
    view.destroy();
  });

  it("no key: nothing moves until the view takes the keyboard, a frame later (no focus churn)", () => {
    const { chrome, tidyButton, tidy, view, frame } = setup(true);
    expect(tidyButton.blur).not.toHaveBeenCalled();
    expect(tidy.focus).not.toHaveBeenCalled();
    frame();
    expect(tidy.focus).toHaveBeenCalledTimes(1);
    setShield(H(chrome), false);
    view.destroy();
  });

  it("an opener not covered keeps its keys", () => {
    const { got, view, key } = setup(false);
    const e = key("Enter");
    expect(e.defaultPrevented).toBe(false);
    expect(got).not.toHaveBeenCalled();
    view.destroy();
  });
});

describe("the wheel over a view fading out (covers L1, owner call)", () => {
  class Wheel extends Event {
    deltaY: number;
    clientX = 10;
    clientY = 20;
    ctrlKey: boolean;
    constructor(type: string, init: { deltaY?: number; ctrlKey?: boolean; cancelable?: boolean; bubbles?: boolean } = {}) {
      super(type, { cancelable: true, bubbles: true, ...init });
      this.deltaY = init.deltaY ?? 0;
      this.ctrlKey = init.ctrlKey ?? false;
    }
  }
  const trusted = (e: Wheel) => (Object.defineProperty(e, "isTrusted", { value: true }), e);

  it("goes on to what is under it: its listeners first, then what scrolls there", () => {
    const body = newPage();
    vi.stubGlobal("WheelEvent", Wheel);
    const board = body.add("board");
    const sheet = body.add("sheet");
    page.elementsFromPoint = () => [sheet, board, body];
    const seen = vi.fn();
    board.addEventListener("wheel", seen);
    const scroll = vi.fn();
    const e = new Wheel("wheel", { deltaY: 120 });
    Object.defineProperty(e, "target", { value: sheet });
    sheet.setAttribute(LEAVING, "");
    passWheel(e as unknown as WheelEvent, scroll);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith(board, e);
  });

  it("Ctrl+wheel (the note size) or a listener that took it: no scroll; under a cover: nothing", () => {
    const body = newPage();
    vi.stubGlobal("WheelEvent", Wheel);
    const board = body.add("board");
    const sheet = body.add("sheet");
    sheet.setAttribute(LEAVING, "");
    page.elementsFromPoint = () => [sheet, board];
    const scroll = vi.fn();
    const ctrl = new Wheel("wheel", { deltaY: -100, ctrlKey: true });
    Object.defineProperty(ctrl, "target", { value: sheet });
    const sized = vi.fn();
    board.addEventListener("wheel", sized);
    passWheel(ctrl as unknown as WheelEvent, scroll);
    expect(sized).toHaveBeenCalledTimes(1);
    expect(scroll).not.toHaveBeenCalled();
    board.addEventListener("wheel", (x) => x.preventDefault());
    const taken = new Wheel("wheel", { deltaY: 100 });
    Object.defineProperty(taken, "target", { value: sheet });
    passWheel(taken as unknown as WheelEvent, scroll);
    expect(scroll).not.toHaveBeenCalled();
    board.setAttribute("data-covered", "");
    passWheel(taken as unknown as WheelEvent, scroll);
    expect(sized).toHaveBeenCalledTimes(2);
  });

  it("the guard passes only a leaving view's real wheel on; a covered part's wheel and every press stay swallowed", () => {
    const body = newPage();
    vi.stubGlobal("WheelEvent", Wheel);
    // (Nothing in this page scrolls: lib/dragHand looks for an HTMLElement that does.)
    vi.stubGlobal("HTMLElement", class {});
    const board = body.add("board");
    const sheet = body.add("sheet");
    page.elementsFromPoint = () => [sheet, board];
    const got = vi.fn();
    board.addEventListener("wheel", got);
    // (Svelte's inert on its way out lands on quietOut's marker.)
    quietOut(H(sheet));
    (sheet as unknown as { inert: boolean }).inert = true;
    const w = trusted(new Wheel("wheel", { deltaY: 100 }));
    sheet.dispatchEvent(w);
    expect(w.defaultPrevented).toBe(true);
    expect(got).toHaveBeenCalledTimes(1);
    const press = new Event("pointerdown", { cancelable: true });
    sheet.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    // (A copy, not a real wheel: never passed on again.)
    sheet.dispatchEvent(new Wheel("wheel", { deltaY: 100 }));
    expect(got).toHaveBeenCalledTimes(1);
    (sheet as unknown as { inert: boolean }).inert = false;
    // (Covered, not leaving: swallowed, as before.)
    setShield(H(sheet), true);
    sheet.dispatchEvent(trusted(new Wheel("wheel", { deltaY: 100 })));
    expect(got).toHaveBeenCalledTimes(1);
    setShield(H(sheet), false);
  });

  it("shield.ts says so, and keeps presses swallowed", () => {
    const s = import.meta.glob<string>("/src/lib/shield.ts", { query: "?raw", import: "default", eager: true })["/src/lib/shield.ts"];
    expect(s).toMatch(/if \(e\.type === "wheel" && e\.isTrusted && onlyLeaving\(e\.currentTarget\)\) passWheel\(e as WheelEvent\);/);
    expect(s).toMatch(/const SWALLOW = \["pointerdown", "mousedown", "click", "dblclick", "auxclick", "contextmenu", "keydown", "keypress", "wheel"\]/);
  });
});

describe("every part of Settings on a whole pixel", () => {
  it("the mode cards' row and the screens' drawing are a whole number of px tall", async () => {
    // (The widgets' styles live in settings.css now; Window's page draws the screens.)
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const c = (fs.readFileSync("src/components/settings/settings.css", "utf8") as string).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(c).toMatch(/\.modes \{\s*height: calc-size\(auto, round\(size, 1px\)\);/);
    expect(WINDOW_PAGE["/src/components/settings/WindowPage.svelte"]).toMatch(/<div class="screens" style:--ratio=\{layout\.ratio\}/);
    expect(c).toMatch(/\.screens \{[^}]*height: round\(calc\(var\(--w\) \/ var\(--ratio\)\), 1px\);/);
    // (The cards' words keep their lines.)
    expect(c).toMatch(/\.mode-text \{\s*font-size: var\(--t-sm\);\s*line-height: 1\.45;/);
  });
});

describe("a cover closes what floats over the board, and opens nothing over a carry (covers L4, L5)", () => {
  const app = () => src("/src/App.svelte");
  it("the board's, an idea's, the Copy, a place's and a Calendar line's menus (the Style panel: breakFixCovers)", () => {
    const a = app();
    const at = a.indexOf("$effect(() => {\n    if (!covered) return;");
    expect(at).toBeGreaterThan(-1);
    const body = a.slice(at, a.indexOf("});\n  });", at));
    for (const close of ["boardMenuAt = null;", "ideaMenu = null;", "copyAt = null;", "placeUi.menu = null;", "placeUi.picker = null;", "links.picker = null;", "closeLineMenu();"]) expect(body, close).toContain(close);
  });
  it("no key opens a view while a note is carried, as while a line is", () => {
    const a = app();
    expect(a).toMatch(/\/\/ \(Not in the middle of carrying a line or a note: nothing opens under it\.\)\s*if \(itemDrag\.item \|\| store\.carrying\) return;/);
    expect(a).toMatch(/Covers fix L5\.\)\s*if \(itemDrag\.item \|\| store\.carrying\) return;/);
  });
});

describe("Search's and New note's veils and dialogs (covers L6, L7)", () => {
  it("a right-click on the veil closes it and opens no menu under it", () => {
    const search = src("/src/components/Search.svelte");
    expect(search).toMatch(/<div class="veil"[^>]*onpointerdown=\{\(e\) => e\.button !== 2 && !isWindowDrag\(e\) && onClose\(\)\} oncontextmenu=\{\(e\) => \(e\.preventDefault\(\), onClose\(\)\)\}/);
    expect(src("/src/components/Templates.svelte")).toMatch(/<div class="veil" data-drag-through onclick=\{[^}]*\} oncontextmenu=\{\(e\) => \(e\.preventDefault\(\), onClose\(\)\)\}/);
  });
  it("screen readers keep to the dialog (the top bar isn't hidden under them)", () => {
    expect(src("/src/components/Search.svelte")).toMatch(/<div class="find" role="dialog" aria-modal="true"/);
    expect(src("/src/components/Templates.svelte")).toMatch(/<div class="dialog" role="dialog" aria-modal="true"/);
  });
});
