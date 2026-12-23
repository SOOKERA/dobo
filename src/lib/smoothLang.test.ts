// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smooth round G8, the language switch: only the words in sight fade, each on its own (a
// non-inherited `--lang-w`), never one inherited value over the whole view (S6 d); the view's
// words clear in between (`lang-off`); the board held at its content's size, so its size watch
// never wakes, and never read while held (Board's `readSight`); the top bar fitted to the new words
// at the next frame, not in the same task as their writing.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./calm", () => ({ calmMoment: () => new Promise(() => {}) }));

import { heldForLanguage, innerSize, switchLanguage, i18n, wordsInSight } from "./i18n.svelte";

afterEach(() => {
  vi.unstubAllGlobals();
});

const raw = import.meta.glob<string>(["/src/components/Board.svelte", "/src/components/Header.svelte"], { query: "?raw", import: "default", eager: true });
// (CSS read as it is written: imported, the tests get it empty.)
const readCss = async (): Promise<string> => (await import(/* @vite-ignore */ "node:fs" as string)).readFileSync("src/app.css", "utf8");

// ---- A small page: elements with a box, styles and words, walked as the browser would ----

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };
interface Fake {
  tag: string;
  kids: (Fake | { text: string; parent?: Fake })[];
  box: Box;
  css: Record<string, string>;
  before?: string;
  attrs: Map<string, string>;
  classes: Set<string>;
  anims: { frames: Keyframe[]; cancelled: boolean; paused: boolean }[];
  style: Record<string, string>;
}
const at = (top: number, h = 20, left = 0, w = 300): Box => ({ top, bottom: top + h, left, right: left + w, width: w, height: h });
function el(tag: string, box: Box, kids: Fake["kids"] = [], css: Record<string, string> = {}, before?: string): Fake {
  const e: Fake = { tag, kids, box, css: { display: "block", contentVisibility: "visible", ...css }, before, attrs: new Map(), classes: new Set(), anims: [], style: {} };
  for (const k of kids) if ("text" in k) k.parent = e;
  return e;
}
const text = (s: string) => ({ text: s });
/** The fake as an Element for i18n.svelte.ts: what it reads of one, nothing more. */
const live = new WeakMap<Fake, Element>();
function asEl(f: Fake): Element {
  let e = live.get(f);
  if (e) return e;
  e = {
    __f: f,
    nodeType: 1,
    getBoundingClientRect: () => f.box,
    matches: (sel: string) => sel.split(",").some((s) => s.trim() === f.tag),
    setAttribute: (k: string, v: string) => void f.attrs.set(k, v),
    removeAttribute: (k: string) => void f.attrs.delete(k),
    classList: { add: (c: string) => void f.classes.add(c), remove: (c: string) => void f.classes.delete(c) },
    animate: (frames: Keyframe[]) => {
      const a = { frames, cancelled: false, paused: false };
      f.anims.push(a);
      return { finished: Promise.resolve(), cancel: () => void (a.cancelled = true), pause: () => void (a.paused = true), play: () => void (a.paused = false) };
    },
    contains: () => false,
    isConnected: true,
    closest: () => null,
    style: f.style,
  } as unknown as Element;
  live.set(f, e);
  return e;
}
const fakeOf = (e: Element) => (e as unknown as { __f: Fake }).__f;
function page(w = 420, h = 900) {
  const NodeFilter = { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 };
  vi.stubGlobal("NodeFilter", NodeFilter);
  vi.stubGlobal("Node", { TEXT_NODE: 3 });
  vi.stubGlobal("window", { innerWidth: w, innerHeight: h, matchMedia: () => ({ matches: false }), dispatchEvent: () => true });
  vi.stubGlobal("getComputedStyle", (e: Element | Fake, pseudo?: string) => {
    const f = "__f" in (e as object) ? fakeOf(e as Element) : (e as Fake);
    if (pseudo) return { content: pseudo === "::before" && f.before ? `"${f.before}"` : "none" };
    return f.css;
  });
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => setTimeout(() => cb(0), 0));
  const visited: string[] = [];
  vi.stubGlobal("document", {
    documentElement: { lang: "en" },
    querySelectorAll: () => [],
    createTreeWalker(root: Element, _show: number, filter: { acceptNode(n: unknown): number }) {
      // (Depth first, as the browser's: a rejected element's words and children are never looked at.)
      const visit = (f: Fake) => {
        for (const k of f.kids) {
          if ("text" in k) {
            const node = { nodeType: 3, data: k.text, parentElement: asEl(f) };
            filter.acceptNode(node);
            continue;
          }
          visited.push(k.tag);
          const r = filter.acceptNode(asEl(k));
          if (r === NodeFilter.FILTER_ACCEPT || r === NodeFilter.FILTER_SKIP) visit(k);
        }
      };
      visit(fakeOf(root));
      return { nextNode: () => null };
    },
  });
  return { visited };
}

describe("the words in sight (S6 d)", () => {
  it("finds the elements with words of their own, fields and drawn words in sight; never looks inside what isn't drawn or is off screen", () => {
    const label = el("span", at(10), [text("Language")]);
    const hint = el("small", at(30), [text("   ")]);
    const field = el("input", at(60));
    const sep = el("i", at(90, 20, 0, 10), [], {}, "›");
    const icon = el("svg", at(90, 20, 20, 10));
    const contents = el("div", at(0, 0, 0, 0), [el("b", at(120), [text("Inside display: contents")])], { display: "contents" });
    const gone = el("div", at(150), [el("span", at(150), [text("Not drawn")])], { display: "none" });
    const shut = el("div", at(180), [el("span", at(180), [text("Shut")])], { contentVisibility: "hidden" });
    const below = el("section", at(1200, 600), [el("p", at(1200), [text("Far below")])]);
    const scope = el("div", at(0, 2000), [label, hint, field, sep, icon, contents, gone, shut, below]);
    const { visited } = page();
    const found = wordsInSight([asEl(scope)]).map((e) => fakeOf(e));
    expect(found).toEqual(expect.arrayContaining([label, field, sep, contents.kids[0] as Fake]));
    expect(found).toHaveLength(4);
    // (Never a look inside: a place read there would be laid out.)
    expect(visited.includes("p")).toBe(false);
    expect(visited.filter((t) => t === "span")).toHaveLength(1);
  });
  it("a part wholly out of sight: nothing is looked at", () => {
    const scope = el("div", at(950, 300), [el("span", at(950), [text("Below the window")])]);
    const { visited } = page();
    expect(wordsInSight([asEl(scope)])).toEqual([]);
    expect(visited).toEqual([]);
  });
});

describe("the switch's fades (S6 d)", () => {
  it("fades each word in sight on its own (`--lang-w`), clears the view in between, and leaves nothing behind", async () => {
    const a = el("span", at(10), [text("Language")]);
    const b = el("input", at(40));
    const far = el("span", at(1500), [text("Far")]);
    const scope = el("div", at(0, 2000), [a, b, el("section", at(1400, 600), [far])]);
    page();
    i18n.system = "en";
    i18n.choice = "en";
    const states: string[] = [];
    await switchLanguage(
      "fr",
      () => {
        // (While the words are out of sight: the whole view clear, no word fading any more.)
        states.push(`${[...scope.classes].join()}|${a.attrs.has("data-lang-w")}`);
      },
      asEl(scope),
    );
    expect(states).toEqual(["lang-off|false"]);
    expect(i18n.lang).toBe("fr");
    // Out then in, on the words in sight only; the view itself never animated.
    expect(a.anims.map((x) => x.frames)).toEqual([
      [{ "--lang-w": 1 }, { "--lang-w": 0 }],
      [{ "--lang-w": 0 }, { "--lang-w": 1 }],
    ]);
    // (A field's hint fades with it.)
    expect(b.anims[0].frames).toEqual([
      { "--lang-w": 1, "--lang-p": 1 },
      { "--lang-w": 0, "--lang-p": 0 },
    ]);
    expect(far.anims).toEqual([]);
    expect(scope.anims).toEqual([]);
    // Nothing left: no fade, no mark, the view's words back.
    expect([...a.anims, ...b.anims].every((x) => x.cancelled && !x.paused)).toBe(true);
    expect(a.attrs.has("data-lang-w") || b.attrs.has("data-lang-w")).toBe(false);
    expect(scope.classes.size).toBe(0);
    i18n.choice = "en";
  });
  it("app.css: the fade's value is not inherited, the clear one is; the old inherited fade is gone", async () => {
    const css = await readCss();
    expect(css).toMatch(/@property --lang-w \{\s*syntax: "<number>";\s*inherits: false;/);
    expect(css).toMatch(/\[data-lang-w\] \{\s*-webkit-text-fill-color: color-mix\(in srgb, currentColor calc\(var\(--lang-w\) \* 100%\), transparent\);/);
    expect(css).toMatch(/\.lang-off \{\s*-webkit-text-fill-color: transparent;/);
    expect(css).not.toMatch(/--lang-a|\.lang-swap/);
  });
});

describe("the board held while the words change (S6 c, G8)", () => {
  it("is held at its content's size: its room under the notes never grows it", () => {
    page();
    const box = (css: Record<string, string>) => ({ __f: { css: { display: "block", ...css } } }) as unknown as HTMLElement;
    expect(innerSize(box({ width: "338px", height: "23364px", boxSizing: "border-box", paddingBottom: "44px", paddingTop: "0px", paddingLeft: "0px", paddingRight: "0px", borderTopWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px", borderRightWidth: "0px" }))).toEqual([338, 23320]);
    expect(innerSize(box({ width: "338px", height: "23320px", boxSizing: "content-box", paddingBottom: "44px" }))).toEqual([338, 23320]);
  });
  it("is known as held while it is, and its place is never read then (Board's `readSight`)", () => {
    const style = { contentVisibility: "hidden" };
    const inBoard = { closest: () => ({ style }) } as unknown as Element;
    expect(heldForLanguage(inBoard)).toBe(true);
    style.contentVisibility = "";
    expect(heldForLanguage(inBoard)).toBe(false);
    expect(heldForLanguage({ closest: () => null } as unknown as Element)).toBe(false);
    expect(raw["/src/components/Board.svelte"]).toMatch(/const off = sight && heldForLanguage\(boardEl\) \? sight\.off : boardEl\.getBoundingClientRect\(\)/);
  });
});

describe("the held board let go in a calm moment (G8)", () => {
  it("the board first, each note still held at the size it had; then each note (G9: a few a frame, its lines held too: smoothLangG9.test.ts)", async () => {
    const calls: string[] = [];
    vi.doMock("./calm", () => ({ calmMoment: () => Promise.resolve(null) }));
    vi.resetModules();
    const mod = await import("./i18n.svelte");
    page();
    const mk = (name: string, h: number) => {
      const style: Record<string, string> = {};
      return new Proxy({ name, isConnected: true, style, querySelectorAll: () => [], __f: { css: { width: "300px", height: `${h}px`, boxSizing: "content-box" } } }, {
        get: (t, k) => (k === "style" ? new Proxy(style, { set: (o, key, v) => ((o[key as string] = v), calls.push(`${name}.${String(key)}=${v}`), true) }) : t[k as keyof typeof t]),
      }) as unknown as HTMLElement;
    };
    const n1 = mk("n1", 120);
    const n2 = mk("n2", 80);
    const board = Object.assign(mk("board", 2000), { querySelectorAll: () => [n1, n2] });
    const scope = el("div", at(0, 0, 0, 0), []);
    vi.stubGlobal("document", { ...document, querySelectorAll: (sel: string) => (sel === "[data-lang-later]" ? [board] : []) });
    mod.i18n.system = "en";
    mod.i18n.choice = "en";
    await mod.switchLanguage("fr", () => {}, asEl(scope));
    await new Promise((r) => setTimeout(r, 80));
    const after = calls.slice(calls.indexOf("board.contentVisibility=hidden") + 1);
    // (Held at the size they had, then the board let go, then each note on its own.)
    expect(after).toEqual([
      "n1.containIntrinsicSize=300px 120px",
      "n1.contentVisibility=hidden",
      "n2.containIntrinsicSize=300px 80px",
      "n2.contentVisibility=hidden",
      "board.contain=",
      "board.containIntrinsicSize=",
      "board.contentVisibility=",
      "n1.contain=",
      "n1.containIntrinsicSize=",
      "n1.contentVisibility=",
      "n2.contain=",
      "n2.containIntrinsicSize=",
      "n2.contentVisibility=",
    ]);
    mod.i18n.choice = "en";
    vi.doUnmock("./calm");
  });
});

describe("the top bar in the new words", () => {
  it("is fitted at the next frame, not in the same task as the words' writing", () => {
    const h = raw["/src/components/Header.svelte"];
    expect(h).toMatch(/void i18n\.lang;\s*void floating;\s*untrack\(\(\) => \{\s*failsAt = \[0, 0, 0\];[\s\S]{0,300}requestAnimationFrame\(\(\) => fit\(\)\);/);
    expect(h).not.toMatch(/queueMicrotask\(fit\)/);
  });
});
