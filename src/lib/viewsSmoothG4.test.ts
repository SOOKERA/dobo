// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The views' smoothness rules (smooth round, G4): a view on its way out is out of reach without
// `inert` (S2: `quietOut` on each view's root, no restyle of all it holds); Settings lays out only
// the sections that show (S12), each keeping its height meanwhile (lib/settingsRoom.ts); the
// tree's first focus waits for the push's first frame (S11).
import { beforeEach, describe, expect, it } from "vitest";
import { forgetRooms, guessRoom, room, sawRoom } from "./settingsRoom";

const SRC = import.meta.glob<string>("/src/components/**/*.svelte", { query: "?raw", import: "default", eager: true });
const src = (name: string) => SRC[`/src/components/${name}.svelte`];
/** The component's style block alone, its comments left out. */
const css = (name: string) => src(name).slice(src(name).indexOf("<style")).replace(/\/\*[\s\S]*?\*\//g, "");
/** The opening tag that holds `needle` (one tag, whatever its line breaks). */
function tagWith(name: string, needle: string): string {
  const s = src(name);
  const i = s.indexOf(needle);
  expect(i, `${name}: ${needle}`).toBeGreaterThan(-1);
  return s.slice(s.lastIndexOf("<", i), s.indexOf(">", i) + 1);
}

describe("a view leaving is out of reach without `inert` (S2)", () => {
  // (Each view's root: the element whose transition takes it away.)
  const ROOTS: [string, string][] = [
    ["Settings", "transition:sheet|global"],
    ["Tidy", "transition:sheet|global"],
    ["Search", "transition:pop|global"],
    ["Templates", "transition:rise|global"],
    ["Archive", "transition:sheet|global"],
    ["WhatsNew", "transition:sheet|global"],
    ["Report", "transition:sheet|global"],
    ["Viewer", "transition:veil|global"],
    ["style/StylePanel", "transition:side|global"],
    ["style/StylePanel", "out:pageOut"],
  ];
  it.each(ROOTS)("%s: `quietOut` on the element of %s", (name, transition) => {
    expect(tagWith(name, transition)).toMatch(/use:quietOut\b/);
  });

  it("nothing in the views asks `[inert]` alone: a leaving view is `data-leaving` now", () => {
    for (const name of ["Settings", "Tidy", "Search", "Templates", "Archive", "WhatsNew", "Report", "Viewer", "ViewHeader", "style/StylePanel", "places/TreePanel"]) {
      expect(src(name), name).not.toMatch(/closest\(\s*["'`]\[inert\]/);
    }
    // (Templates' live choices and Archive's keyboard read the markers. The Style panel's next
    // page counts its controls with modal.ts' `tabbables`, which leaves out the page leaving.)
    expect(src("Templates")).toMatch(/!isOff\(o\)/);
    expect(src("Archive")).toMatch(/!isUnreachable\(a\)/);
  });
});

describe("Settings lays out only the sections that show (S12)", () => {
  it("each section is skipped out of sight, keeping its height (`--room`), its rings showing", () => {
    const c = css("Settings");
    const sec = c.slice(c.search(/\n {2}section \{/), c.indexOf("}", c.search(/\n {2}section \{/)));
    expect(sec).toMatch(/content-visibility: auto;/);
    expect(sec).toMatch(/contain-intrinsic-size: auto calc\(var\(--room, \d+px\) - 2 \* var\(--s4\) - 1px\);/);
    expect(sec).toMatch(/overflow-clip-margin: \d+px;/);
    // (While searching, or on a smooth way to a section, every one is drawn; in calm moments
    // after the opening, each one is drawn for good, contained as `auto` draws it: break fix,
    // covers M2.)
    expect(c).toMatch(/\.sheet:global\(\.whole\) section \{\s*content-visibility: visible;/);
    expect(c).toMatch(/section:global\(\.kept\) \{\s*content-visibility: visible;\s*contain: layout style paint;/);
  });

  it("each section is drawn for good in a calm moment, one at a time, a frame each for one not drawn yet", () => {
    const s = src("Settings");
    const at = s.indexOf("for (const sec of el.querySelectorAll<HTMLElement>(\"section\"))");
    expect(at).toBeGreaterThan(-1);
    const loop = s.slice(at, s.indexOf("\n  }\n", at));
    // (Its calm moment: `calm` in `keepRest`, which waits too for a still width and a switch over: fixes 2, covers L1.)
    expect(s).toMatch(/await calmMoment\(gone, \d+\);/);
    expect(loop).toMatch(/if \(!\(await calm\(\)\)\) return;/);
    expect(loop).toMatch(/const drawn = sec\.firstElementChild\?\.checkVisibility\?\.\(\{ contentVisibilityAuto: true \}\) !== false;/);
    expect(loop).toMatch(/sec\.classList\.add\("kept"\);\s*if \(!drawn\) await new Promise\(\(r\) => requestAnimationFrame\(\(\) => requestAnimationFrame\(r\)\)\);/);
    // (Never taken back: a section skipped out of sight is missing from what screen readers see.)
    expect(loop).not.toMatch(/classList\.remove/);
  });

  it("every section gives its own height, and each has a guess of its own", () => {
    const keys = [...src("Settings").matchAll(/<section data-key="([^"]+)"([^>]*)>/g)];
    expect(keys.length).toBe(15);
    for (const [, key, rest] of keys) {
      expect(rest, key).toContain(`style:--room={roomOf("${key}")}`);
      expect(guessRoom(key, 420), key).not.toBe(guessRoom("Not a section", 420));
    }
  });

  it("a search and a smooth jump draw every section first; opening reads nothing to filter", () => {
    const s = src("Settings");
    const filter = s.slice(s.indexOf("function filter("), s.indexOf("$effect(", s.indexOf("function filter(")));
    // (Nothing searched, nothing set aside: back before any read of the page.)
    expect(filter.indexOf('!root.querySelector(".gone")')).toBeLessThan(filter.indexOf("getBoundingClientRect"));
    expect(filter.indexOf("drawAll()")).toBeGreaterThan(-1);
    expect(filter.indexOf("drawAll()")).toBeLessThan(filter.indexOf("getBoundingClientRect"));
    const goTo = s.slice(s.indexOf("function goTo("), s.indexOf("}", s.indexOf("place(key, smooth)")));
    expect(goTo).toMatch(/if \(smooth\) drawAll\(\);\s*place\(key, smooth\);/);
    // (Each section's height seen is kept for the next opening.)
    expect(s).toMatch(/sawRoom\(sec\.dataset\.key/);
    // (Where you are is read again only when a search set something aside or brought it back.)
    expect(s).toMatch(/if \(filter\(text\)\) onScroll\(\);/);
  });

  it("the header's path is measured when the observer gives its sizes, not as the view is made", () => {
    const s = src("ViewHeader");
    const effect = s.slice(s.indexOf("const check = () =>"), s.indexOf("return () => ro.disconnect();"));
    expect(effect).toMatch(/new ResizeObserver\(check\)/);
    // (No call of its own: that read laid the whole new view out in the middle of its making.)
    expect(effect).not.toMatch(/\n\s*check\(\);/);
    // (What else the measure depends on is read by the effect, so a change measures again.)
    expect(s).toMatch(/const opts = \{ big, fit: fit \|\| keepFirst \};/);
  });
});

describe("a section's height while it isn't drawn (lib/settingsRoom.ts)", () => {
  beforeEach(() => forgetRooms());

  it("guesses from its usual heights, in proportion between widths, within the table's ends", () => {
    expect(guessRoom("Keyboard", 420)).toBe(2764);
    expect(guessRoom("Keyboard", 1000)).toBe(1687);
    // (A floating window as narrow as it goes, 380, and narrower: the narrowest column.)
    expect(guessRoom("Keyboard", 380)).toBe(2796);
    expect(guessRoom("Keyboard", 300)).toBe(2796);
    expect(guessRoom("Keyboard", 1440)).toBe(1687);
    const mid = guessRoom("Keyboard", 490);
    expect(mid).toBeLessThan(2764);
    expect(mid).toBeGreaterThan(1760);
    expect(guessRoom("Work hours", 700)).toBe(107);
  });

  it("French has its own heights, a little taller (covers M1: a guess too short left End short)", () => {
    expect(guessRoom("Keyboard", 420, "fr")).toBe(2828);
    expect(guessRoom("About", 380, "fr")).toBeGreaterThan(guessRoom("About", 380, "en"));
    for (const w of [380, 420, 560, 760, 1000]) {
      for (const k of ["Appearance", "Updates", "Window", "Keyboard", "Help", "About"]) expect(guessRoom(k, w, "fr"), `${k} ${w}`).toBeGreaterThanOrEqual(guessRoom(k, w, "en"));
    }
  });

  it("keeps the height last seen at this width and in this language, else the guess", () => {
    expect(room("Help", 420, "en")).toBe(1649);
    sawRoom("Help", 420, "en", 1700.4);
    expect(room("Help", 420, "en")).toBe(1700);
    // (Another width, another language: their own.)
    expect(room("Help", 421, "en")).toBe(guessRoom("Help", 421));
    expect(room("Help", 420, "fr")).toBe(1664);
  });

  it("a section set aside (no height) isn't a height", () => {
    sawRoom("Help", 420, "en", 0);
    sawRoom("Help", 420, "en", Number.NaN);
    expect(room("Help", 420, "en")).toBe(1649);
  });
});

describe("the tree's first focus waits for the push's first frame (S11)", () => {
  it("opened by the keyboard, it focuses two frames on, not in the push's first", () => {
    const s = src("places/TreePanel");
    const at = s.indexOf("keysDone = at;");
    const next = s.slice(at, s.indexOf("});", at));
    expect(next).toMatch(/requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) =>/);
  });
});
