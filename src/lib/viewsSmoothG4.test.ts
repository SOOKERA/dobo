// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The views' smoothness rules (smooth round, G4): a view on its way out is out of reach without
// `inert` (S2: `quietOut` on each view's root, no restyle of all it holds); the header's path
// measured by its observer (S12; Settings' long page, laid out only where it showed, went with
// that page); the tree's first focus waits for the push's first frame (S11).
import { describe, expect, it } from "vitest";

const SRC = import.meta.glob<string>("/src/components/**/*.svelte", { query: "?raw", import: "default", eager: true });
const src = (name: string) => SRC[`/src/components/${name}.svelte`];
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

describe("the header's path (S12)", () => {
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

describe("the tree's first focus waits for the push's first frame (S11)", () => {
  it("opened by the keyboard, it focuses two frames on, not in the push's first", () => {
    const s = src("places/TreePanel");
    const at = s.indexOf("keysDone = at;");
    const next = s.slice(at, s.indexOf("});", at));
    expect(next).toMatch(/requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) =>/);
  });
});
