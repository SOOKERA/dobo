// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Breakage fix round, looks: the page not set aside before it shows (H1; the rules themselves:
// lookAside.test.ts), the tooltip of the control the keyboard goes back to (L2), a wheel during the
// crossfade (L3), a language switch whose "before the new words" step fails (L7), and what a switch
// makes ahead (`warmLanguage`).
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./calm", () => ({ calmMoment: () => new Promise(() => {}) }));
vi.mock("./lookAside", () => ({
  asideHeld: () => false,
  setAside: () => ({ check() {}, release() {} }),
  pageInPlace() {},
}));

import { beforeNewWords, dateFmt, i18n, switchLanguage, warmLanguage } from "./i18n.svelte";
import { showWhenReachable } from "./tip";
import { testStore } from "./testStore";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const raw = import.meta.glob<string>(["/src/App.svelte"], { query: "?raw", import: "default", eager: true });

describe("the page set aside only once it shows (looks H1)", () => {
  it("App says when the panel shows: its `shown`, as it changes", () => {
    const app = raw["/src/App.svelte"];
    expect(app).toMatch(/import \{ pageInPlace \} from "\.\/lib\/lookAside";/);
    expect(app).toMatch(/\$effect\(\(\) => pageInPlace\(shown\)\);/);
  });
});

describe("the tooltip of the control the keyboard goes back to (looks L2)", () => {
  /** A MutationObserver called by hand. */
  function observers() {
    const all: { cb: () => void; on: boolean }[] = [];
    vi.stubGlobal(
      "MutationObserver",
      class {
        o: { cb: () => void; on: boolean };
        constructor(cb: () => void) {
          this.o = { cb, on: false };
          all.push(this.o);
        }
        observe() {
          this.o.on = true;
        }
        disconnect() {
          this.o.on = false;
        }
      },
    );
    vi.stubGlobal("window", { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) });
    return { changed: () => all.filter((o) => o.on).forEach((o) => o.cb()), watching: () => all.some((o) => o.on) };
  }
  function control() {
    const c = { covered: true, isConnected: true, closest: (_: string) => (c.covered ? {} : null) };
    return c;
  }

  it("Esc closing a view: the keyboard on the sun / moon under the header's cover mark; its tooltip shows once the mark is gone", () => {
    const { changed, watching } = observers();
    const t = control();
    const focus = t as unknown as Element;
    vi.stubGlobal("document", { activeElement: focus, body: {} });
    const shown = vi.fn();
    showWhenReachable(focus, t as unknown as Element, shown);
    expect(shown).not.toHaveBeenCalled();
    // (Another mark changes: still covered.)
    changed();
    expect(shown).not.toHaveBeenCalled();
    t.covered = false;
    changed();
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledWith(t);
    expect(watching()).toBe(false);
  });

  it("not if the keyboard has moved on meanwhile; at once if nothing covers it", () => {
    const { changed, watching } = observers();
    const t = control();
    const doc = { activeElement: t as unknown, body: {} };
    vi.stubGlobal("document", doc);
    const shown = vi.fn();
    showWhenReachable(t as unknown as Element, t as unknown as Element, shown);
    doc.activeElement = {};
    t.covered = false;
    changed();
    expect(shown).not.toHaveBeenCalled();
    expect(watching()).toBe(false);
    doc.activeElement = t;
    showWhenReachable(t as unknown as Element, t as unknown as Element, shown);
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it("tip.ts: a tooltip the keyboard asked for stays while the page changes under a resting pointer (a panel going from under it); the pointer moving takes it away", async () => {
    const src = (await import(/* @vite-ignore */ "node:fs" as string)).readFileSync("src/lib/tip.ts", "utf8") as string;
    // (And while it is on its way: pre-release fix round, looks L1; its behaviour: fixes2Looks.test.ts.)
    expect(src).toMatch(/const resting = \(e: PointerEvent\) => byKeys && \(current !== null \|\| timer !== 0 \|\| reach !== null\) && e\.clientX === pointerAt\.x && e\.clientY === pointerAt\.y;/);
    expect(src).toMatch(/function over\(e: PointerEvent\) \{\s*if \(e\.pointerType === "touch" \|\| resting\(e\)\) return;/);
    expect(src).toMatch(/function out\(e: PointerEvent\) \{\s*if \(resting\(e\)\) return;/);
    expect(src).toMatch(/function show\(target: Element\) \{\s*byKeys = false;/);
    // (Before it is kept: the pointer moving at last over what came under it while it rested shows its tip.)
    expect(src).toMatch(/"pointermove",\s*\(e\) => \{\s*\/\/[^\n]*\n\s*if \(unmoved && \(e\.clientX !== pointerAt\.x \|\| e\.clientY !== pointerAt\.y\)\) over\(e\);\s*pointerAt\.x = e\.clientX;\s*pointerAt\.y = e\.clientY;/);
  });

  it("tip.ts: keyboard focus shows it through this wait; any key or hide stops the wait", async () => {
    const src = (await import(/* @vite-ignore */ "node:fs" as string)).readFileSync("src/lib/tip.ts", "utf8") as string;
    expect(src).toMatch(/if \(document\.activeElement === el\) showWhenReachable\(el, t, showByKeys\);/);
    expect(src).toMatch(/export function hideTip\(\) \{\s*stopReach\(\);/);
    expect(src).toMatch(/if \(!current\) \{\s*clearTimeout\(timer\);\s*timer = 0;\s*stopReach\(\);/);
  });
});

describe("a wheel during the crossfade (looks L3)", () => {
  it("ends the crossfade at once, so the next wheels go to the board; not listened to after it", async () => {
    await testStore("?boards=sample");
    const wheels = new EventTarget();
    vi.stubGlobal("window", {
      addEventListener: wheels.addEventListener.bind(wheels),
      removeEventListener: wheels.removeEventListener.bind(wheels),
      matchMedia: () => ({ matches: false, addEventListener() {} }),
    });
    let end!: () => void;
    const skip = vi.fn();
    const vt = { finished: new Promise<void>((r) => (end = r)), updateCallbackDone: Promise.resolve(), skipTransition: skip };
    vi.stubGlobal("document", {
      documentElement: { dataset: { mode: "light" }, style: {} },
      querySelector: () => null,
      hasFocus: () => true,
      visibilityState: "visible",
      startViewTransition: (cb: () => Promise<void>) => (void cb(), vt),
    });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0));
    const { crossfade } = await import("./look.svelte");
    await crossfade(async () => {});
    wheels.dispatchEvent(new Event("wheel"));
    expect(skip).toHaveBeenCalledTimes(1);
    end();
    await new Promise((r) => setTimeout(r, 0));
    wheels.dispatchEvent(new Event("wheel"));
    expect(skip).toHaveBeenCalledTimes(1);
  });
});

/** A page with a view and the board under it held for the switch (`data-lang-later`). */
function page(log: string[], root: Record<string, unknown> = { lang: "en" }) {
  vi.stubGlobal("NodeFilter", { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 });
  vi.stubGlobal("Node", { TEXT_NODE: 3 });
  vi.stubGlobal("window", { innerWidth: 420, innerHeight: 900, matchMedia: () => ({ matches: false }), dispatchEvent: () => true });
  vi.stubGlobal("getComputedStyle", () => ({ display: "block", contentVisibility: "visible", width: "400px", height: "2000px", boxSizing: "content-box" }));
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => setTimeout(() => (log.push("frame"), cb(0)), 0));
  const board = { style: {} as Record<string, string>, querySelectorAll: () => [] };
  vi.stubGlobal("document", {
    documentElement: root,
    querySelectorAll: (sel: string) => (sel === "[data-lang-later]" ? [board] : []),
    createTreeWalker: () => ({ nextNode: () => null }),
  });
  const classes = new Set<string>();
  const scope = {
    getBoundingClientRect: () => ({ top: 0, bottom: 900, left: 0, right: 420, width: 420, height: 900 }),
    classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) },
    contains: () => false,
    isConnected: true,
    closest: () => null,
  };
  return { scope, board, classes };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("a language switch whose step before the new words fails (looks L7)", () => {
  it("one that fails gives nothing up: the switch goes on, the others are asked, and the board is let go as the view leaves, its frames ending", async () => {
    const log: string[] = [];
    const { scope, board, classes } = page(log);
    i18n.system = "en";
    i18n.choice = "en";
    const seen: string[] = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stopA = beforeNewWords(() => {
      throw new Error("gone");
    });
    const stopB = beforeNewWords(() => (seen.push("b"), false));
    await switchLanguage("fr", () => {}, scope as unknown as Element);
    stopA();
    stopB();
    expect(i18n.lang).toBe("fr");
    expect(seen).toEqual(["b"]);
    expect(classes.has("lang-off")).toBe(false);
    // (Held until a calm moment, or the view leaving.)
    expect(board.style.contentVisibility).toBe("hidden");
    scope.isConnected = false;
    await wait(30);
    expect(board.style.contentVisibility).toBe("");
    const n = log.length;
    await wait(30);
    expect(log.length).toBe(n);
    i18n.choice = "en";
  });

  it("whatever stops the switch before the new words are in: the board let go, the words shown again, no frame asked forever", async () => {
    const log: string[] = [];
    const root = {
      get lang() {
        return "en";
      },
      set lang(_: string) {
        throw new Error("no lang");
      },
    };
    const { scope, board, classes } = page(log, root);
    i18n.system = "en";
    i18n.choice = "en";
    await expect(switchLanguage("fr", () => {}, scope as unknown as Element)).rejects.toThrow("no lang");
    expect(board.style.contentVisibility).toBe("");
    expect(board.style.containIntrinsicSize).toBe("");
    expect(classes.has("lang-off")).toBe(false);
    scope.isConnected = false;
    await wait(30);
    const n = log.length;
    await wait(30);
    expect(log.length).toBe(n);
    i18n.choice = "en";
  });
});

describe("what a switch makes ahead while the words fade out (warmLanguage)", () => {
  it("the page's date formats in the new language, a few at a time; nothing more once stopped", async () => {
    i18n.system = "en";
    i18n.choice = "en";
    const opts = { weekday: "long", day: "numeric" } as const;
    dateFmt(opts);
    const made: string[] = [];
    const Real = Intl.DateTimeFormat;
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (locale?: string | string[], o?: Intl.DateTimeFormatOptions) {
      made.push(String(locale));
      return new Real(locale, o);
    } as unknown as typeof Intl.DateTimeFormat);
    const w = warmLanguage("fr");
    await wait(30);
    w.stop();
    expect(made.filter((l) => l === "fr-FR").length).toBeGreaterThan(0);
    // (Made already: the switch's first use makes nothing.)
    const before = made.length;
    i18n.choice = "fr";
    dateFmt(opts);
    expect(made.length).toBe(before);
    i18n.choice = "en";
    // (Stopped before it starts: nothing made.)
    made.length = 0;
    warmLanguage("fr").stop();
    await wait(10);
    expect(made).toEqual([]);
  });
});
