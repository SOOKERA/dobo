// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The docked panel's five sizes: how many columns of notes each shows, and a note below the view
// taking its own height again when the board goes from one column to several.
import { describe, expect, it, vi } from "vitest";
import { TUCK, fitsBeside } from "./beside";
import { DOCK_PRESETS } from "./dock";
import { sameEase } from "./movingIn";

const board = Object.values(import.meta.glob<string>("/src/components/Board.svelte", { query: "?raw", import: "default", eager: true }))[0];

describe("the columns each size shows", () => {
  const num = (name: string) => Number(new RegExp(`const ${name} = (\\d+);`).exec(board)?.[1]);
  const GAP = num("GAP");
  const MIN_COL = num("MIN_COL");
  // (The panel's own room at the notes' sides, its scrollbar's included, measured in a browser.)
  const SIDES = 58;
  const cols = (panel: number, zoom: number, min = MIN_COL) => Math.floor(((panel - SIDES) / zoom + GAP) / (min + GAP));
  it("1, 2, 3, 4 and 5 at Normal notes", () => {
    expect(DOCK_PRESETS.map(([w]) => cols(w, 1))).toEqual([1, 2, 3, 4, 5]);
  });
  it("as many on a board whose page waits at its edge, 20 px less for the notes", () => {
    expect(DOCK_PRESETS.filter(([w]) => fitsBeside(w)).map(([w]) => cols(w - TUCK, 1, MIN_COL - 1))).toEqual([2, 3, 4, 5]);
    // (Its columns a px narrower only once pages exist: before, as in 1.6.1.)
    expect(board).toContain("let minCol = $derived(MIN_COL - (store.begun ? 1 : 0));");
  });
  it("never more than 5, Small notes included", () => {
    expect(DOCK_PRESETS.map(([w]) => cols(w, 0.88))).toEqual([2, 2, 3, 4, 5]);
    expect(DOCK_PRESETS.map(([w]) => cols(w, 1.15))).toEqual([1, 2, 2, 3, 4]);
  });
});

describe("a note easing: is its end already known?", () => {
  const grip = {};
  const fold = {};
  const was = { anims: new Set([grip]), w: 254, far: true };
  it("yes with its very moves, at the same width, still skipped or still drawn", () => {
    expect(sameEase(was, { anims: new Set([grip]), w: 254, far: true })).toBe(true);
  });
  it("no once it is drawn again, or at another width: it ends at another height", () => {
    expect(sameEase(was, { anims: new Set([grip]), w: 254, far: false })).toBe(false);
    expect(sameEase(was, { anims: new Set([grip]), w: 502, far: true })).toBe(false);
  });
  it("no with other moves, or none known yet", () => {
    expect(sameEase(was, { anims: new Set([grip, fold]), w: 254, far: true })).toBe(false);
    expect(sameEase(was, { anims: new Set([fold]), w: 254, far: true })).toBe(false);
    expect(sameEase(undefined, { anims: new Set([grip]), w: 254, far: true })).toBe(false);
  });
});

// The views that hold one column of words: at Wider and Widest they stand in the middle, and up to
// Wide (880 px) just where they stood before.
describe("a wide panel's other views", () => {
  const raw = import.meta.glob<string>(["/src/components/{Settings,Search,WhatsNew,Report,LookBack}.svelte"], { query: "?raw", import: "default", eager: true });
  const css = (name: string) => raw[`/src/components/${name}.svelte`].replace(/\s+/g, " ");
  const S6 = 24;
  const GUTTER = 10;
  /** What a rule's `max(…)` gives at a panel's width. */
  const at = (rule: string, w: number) =>
    Function(`return ${rule.replace(/calc/g, "").replace(/max\(/g, "Math.max(").replace(/min\(/g, "Math.min(").replace(/100cqw|100%/g, `${w}`).replace(/var\(--s6\)/g, `${S6}`).replace(/var\(--gutter\)/g, `${GUTTER}`).replace(/px/g, "")}`)() as number;
  const rule = (name: string, prop: string) => new RegExp(`[ ;{]${prop}: (max\\(.*?\\)); `).exec(css(name))![1];

  it("Settings: its column and page, 880 px, in the middle", () => {
    const side = rule("Settings", "--side");
    expect([420, 720, 880, 928].map((w) => at(side, w))).toEqual([S6, S6, S6, S6]);
    expect([1120, 1400].map((w) => at(side, w))).toEqual([120, 260]);
  });
  it("Search: 920 px at most", () => {
    for (const side of ["left", "right"]) expect([420, 880, 968, 1120, 1400].map((w) => at(rule("Search", side), w))).toEqual([S6, S6, S6, 100, 240]);
  });
  it("What's new and Report: their 640 px in the middle, coming there without a jump", () => {
    for (const name of ["WhatsNew", "Report"]) {
      const into = rule(name, "--in");
      expect([420, 720, 880].map((w) => at(into, w))).toEqual([0, 0, 0]);
      expect([1120, 1400].map((w) => at(into, w))).toEqual([211, 351]);
      for (let w = 420; w < 1500; w++) expect(at(into, w + 1) - at(into, w)).toBeLessThanOrEqual(1);
    }
  });
  it("Look back: done beside still open, once there is room for both", () => {
    expect(css("LookBack")).toMatch(/@container look \(min-width: 900px\) \{ \.cols \{ flex-direction: row;/);
  });
  it("a line's menu and its cards go by the window's width, never their note's (`cqw`)", () => {
    const menus = import.meta.glob<string>(["/src/components/{ItemMenu,RepeatHistory,WhenCalendar,WhenCard}.svelte"], { query: "?raw", import: "default", eager: true });
    expect(Object.keys(menus)).toHaveLength(4);
    for (const [file, text] of Object.entries(menus)) {
      expect(text, file).toMatch(/max-width: calc\(100vw - 40px\);/);
      expect(text, file).not.toMatch(/100cqw/);
    }
  });
});

// 1.6.2, the fixes' audit: 300 px wide again, a line's menu hung past the left edge from the first column.
describe("a menu under its ⋯ stays inside the board", () => {
  type Box = { left: number; right: number; top: number; bottom: number };
  const place = async (host: Box, offsetLeft: number, width = 300) => {
    const { atPointer } = await import("./rightclick.svelte");
    const rect = (b: Box) => ({ ...b, width: b.right - b.left, height: b.bottom - b.top });
    const room = { getBoundingClientRect: () => rect({ left: 0, top: 0, right: 1120, bottom: 1000 }), matches: () => false, classList: { contains: () => false }, dataset: {}, style: {}, querySelector: () => null, hasAttribute: () => false, getAttribute: () => null, closest: () => null };
    const style: Record<string, string> = { setProperty: () => {} } as never;
    const hostEl = { getBoundingClientRect: () => rect(host), offsetWidth: host.right - host.left, clientLeft: 0 };
    const node = { style, dataset: {}, offsetParent: hostEl, offsetLeft, offsetWidth: width, offsetHeight: 400, scrollHeight: 400, scrollTop: 0, clientHeight: 400, children: [], closest: () => room, toggleAttribute: () => {}, addEventListener: () => {} };
    vi.stubGlobal("window", { innerWidth: 1120, innerHeight: 1000 });
    vi.stubGlobal("document", { documentElement: room, querySelector: () => null });
    vi.stubGlobal("getComputedStyle", () => ({ paddingTop: "0px", paddingBottom: "0px", getPropertyValue: () => "" }));
    try {
      atPointer(node as never, { at: null });
    } finally {
      vi.unstubAllGlobals();
    }
    return style;
  };
  it("from the first column it is moved in, 8 px clear, still growing from its ⋯", async () => {
    // (The line ends 267 px from the edge: the menu would start at −33.)
    const s = await place({ left: 32, right: 267, top: 300, bottom: 330 }, -65);
    expect(s.left).toBe("-24.0px");
    expect(s.right).toBe("auto");
    expect(s.transformOrigin).toBe("229.0px 0");
  });
  it("with room for it, its CSS places it", async () => {
    const s = await place({ left: 600, right: 850, top: 300, bottom: 330 }, -50);
    expect([s.left, s.right, s.transformOrigin]).toEqual(["", "", ""]);
  });
  it("a line's room opens and closes past a least height of its own (`fold`)", () => {
    const motion = Object.values(import.meta.glob<string>("/src/lib/motion.ts", { query: "?raw", import: "default", eager: true }))[0];
    expect(motion).toMatch(/`overflow:clip;min-height:\$\{\(h \* room\)\.toFixed\(2\)\}px;height:\$\{\(h \* room\)\.toFixed\(2\)\}px;/);
  });
});

describe("what only the built app, or a name used twice, gets wrong", () => {
  const all = import.meta.glob<string>("/src/**/*.svelte", { query: "?raw", import: "default", eager: true });
  it("no rule sets both `translate` and `transform`: the build's minifier drops the first", () => {
    for (const [file, text] of Object.entries(all)) {
      const css = (/<style>([\s\S]*)<\/style>/.exec(text)?.[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, body] of css.matchAll(/\{([^{}]*)[{}]/g)) expect(/(^|[;\s])translate:/.test(body) && /(^|[;\s])transform:/.test(body), `${file}: ${body.trim().slice(0, 120)}`).toBe(false);
    }
  });
  it("the tour finds the hours by a mark of their own, not a class the typed time's marks share", () => {
    expect(all["/src/components/HoursRuler.svelte"]).toMatch(/class="ruler"\s+data-hours/);
    expect(all["/src/components/Tour.svelte"]).not.toMatch(/\.shell \.ruler/);
  });
});
