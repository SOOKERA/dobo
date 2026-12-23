// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board and places' rules from the last fix round (fixes audit, board-places): the Archive's
// counts whole beside a short path (M1), Search's scope named by what it shows (L1) and its names
// whole in the smallest window, a toast held only by a reach (L2) and the keyboard after its Undo,
// the entry line's placeholder against its real text box (L3), an idea's buttons faded while it is
// edited (L4), the carry's wheel gliding (L5), the tree's head unrounded (L6), a big board's
// slices after the place's arrival (L7).
import { describe, expect, it } from "vitest";
import { scopeBrief } from "./scopeFit";
import { keyboardLost, PASS_ON_MS, reaching } from "./toastReach";
import { GLIDE_CHAIN_MS, wheelTarget } from "./dragHand";
import { treeHeadDrop } from "./placeNav";
import { arriving } from "./boardSlices";

const SOURCES = import.meta.glob<string>(["/src/components/*.svelte", "/src/components/places/*.svelte"], { query: "?raw", import: "default", eager: true });
const src = (name: string): string => SOURCES[`/src/components/${name}`];
const css = (name: string): string => src(name).slice(src(name).indexOf("<style"));

describe("the Archive's counts beside its path (M1)", () => {
  it("whole, never a fixed half of the line: only the path's last 5.5em is kept from them", () => {
    const style = css("Archive.svelte");
    const counts = style.slice(style.indexOf(".meta > .counts {"), style.indexOf("}", style.indexOf(".meta > .counts {")));
    expect(counts).toMatch(/flex: none;/);
    expect(counts).toMatch(/max-width: calc\(100% - var\(--s2\) - 5\.5em\);/);
    expect(counts).not.toMatch(/max-width: 50%/);
  });
  it("its space is a PathText too, shortened with its own “…” when alone and too long", () => {
    expect(src("Archive.svelte")).toMatch(/<span class="space"><PathText parts=\{whereOf\(n\)\} \/><\/span>/);
  });
});

describe("Search's scope (L1, owner call)", () => {
  it("the short name only when the title wouldn't be whole beside the full one; the same answer whichever shows", () => {
    // « Rechercher » 85 px; the room with « Cet espace » 80 px: « Ici » (and, showing « Ici », 51 px more room).
    expect(scopeBrief(85, 80, 78, 27, false)).toBe(true);
    expect(scopeBrief(85, 131, 78, 27, true)).toBe(true);
    // "Search" 50 px fits beside "This space": the full name, from either state.
    expect(scopeBrief(50, 80, 76, 39, false)).toBe(false);
    expect(scopeBrief(50, 117, 76, 39, true)).toBe(false);
    // (Half a pixel of rounding doesn't flip it.)
    expect(scopeBrief(80.4, 80, 78, 27, false)).toBe(false);
  });
  it("the button is named by the words it shows; the full name is its tooltip when short", () => {
    const s = src("Search.svelte");
    const button = s.slice(s.indexOf('<button class:on={scope === "this"}'), s.indexOf("</button", s.indexOf('<button class:on={scope === "this"}')));
    expect(button).not.toMatch(/aria-label=/);
    expect(button).toMatch(/data-tip=\{brief \? t\("This space"\) : null\}/);
    expect(s).toMatch(/<div class="seg" class:brief/);
    expect(s).not.toMatch(/@container find \(max-width: 340px\)/);
    // (The name not shown: laid out unseen, so it is never read out.)
    expect(css("Search.svelte")).toMatch(/\.seg \.brief,\s*\.seg\.brief \.full \{\s*position: absolute;\s*left: 0;\s*visibility: hidden;/);
  });
  it("a result's words keep their room (« Photographies » whole at 380): where it is gives way first", () => {
    const style = css("Search.svelte");
    expect(style).toMatch(/\.text \{\s*flex: 1;\s*min-width: min\(7em, 50%\);/);
    const where = style.slice(style.indexOf("  .where {"), style.indexOf("}", style.indexOf("  .where {")));
    expect(where).toMatch(/flex-shrink: 1;\s*min-width: 0;/);
    expect(style).toMatch(/@container shell \(max-width: 400px\) \{\s*\.note \.wdiv,\s*\.note \.wrest \{\s*display: none;/);
  });
});

describe("a path's folders (seen in Search: « Travai › Clients »)", () => {
  it("fold to “…” as soon as they are short of a pixel, never half a word", () => {
    const p = SOURCES["/src/components/places/PathText.svelte"];
    expect(p).toContain("return u && u.scrollWidth > u.clientWidth;");
    // (All those of a list at once: shown whole, then read, then cut. P3.)
    const all = p.slice(p.indexOf("function fitAll()"), p.indexOf("/** In this moment"));
    expect(all.indexOf('classList.remove("cut")')).toBeLessThan(all.indexOf("scrollWidth"));
    expect(all.indexOf("scrollWidth")).toBeLessThan(all.indexOf('classList.add("cut")'));
  });
});

describe("a toast (L2) and the keyboard after its button", () => {
  it("held by a pointer that moves onto it, not by one at rest where it appears", () => {
    expect(reaching({ movementX: 0, movementY: 0 })).toBe(false);
    expect(reaching({ movementX: 2, movementY: 0 })).toBe(true);
    expect(reaching({ movementX: 0, movementY: -1 })).toBe(true);
    const t = src("Toast.svelte");
    expect(t).not.toMatch(/onpointerenter=/);
    expect(t).toMatch(/onpointermove=\{\(e\) => !pointerIn && reaching\(e\) && hold\(true, null\)\}/);
  });
  it("the keyboard is lost on the page or on a going toast's button; anywhere else, the action put it there", () => {
    const body = { isConnected: true, closest: () => null } as unknown as Element;
    const inToast = { isConnected: true, closest: (s: string) => (s === "[data-toast]" ? {} : null) } as unknown as Element;
    const elsewhere = { isConnected: true, closest: () => null } as unknown as Element;
    const removed = { isConnected: false, closest: () => null } as unknown as Element;
    expect(keyboardLost(null, body)).toBe(true);
    expect(keyboardLost(body, body)).toBe(true);
    expect(keyboardLost(inToast, body)).toBe(true);
    expect(keyboardLost(removed, body)).toBe(true);
    expect(keyboardLost(elsewhere, body)).toBe(false);
    expect(PASS_ON_MS).toBeGreaterThanOrEqual(1000);
  });
  it("a button pressed from the keyboard passes it to the next toast's first button, else back where it was", () => {
    const t = src("Toast.svelte");
    // (The Wall's own tour put away first, between: its fix round, H2.)
    expect(t).toMatch(/pressed\(e\.detail === 0\);\s*(\/\/[^\n]*\n\s*)*wallTour\.close\("covered"\);\s*run\(\);/);
    expect(t).toMatch(/use:takeKeyboard=\{i === 0 \|\| !store\.toast\.action\}/);
    expect(t).toMatch(/if \(toast && !toast\.action && !toast\.more\) untrack\(giveBack\);/);
    expect(t).toMatch(/data-toast\n|data-toast\r\n/);
  });
});

describe("the entry line's placeholder (L3)", () => {
  it("measured against the field less its real padding", () => {
    const c = src("Capture.svelte");
    expect(c).not.toMatch(/clientWidth - 2\b/);
    expect(c).toMatch(/node\.clientWidth - parseFloat\(cs\.paddingLeft\) - parseFloat\(cs\.paddingRight\)/);
  });
});

describe("an idea being edited (L4)", () => {
  it("keeps its buttons on the page, faded out by a class (as a task row's), so they fade both ways", () => {
    const r = src("IdeaRow.svelte");
    expect(r).not.toMatch(/\{#if !editing\}\s*<span class="acts">/);
    expect(r).toMatch(/<div class="idea" class:drop=\{dropHere\} class:focused class:editing/);
    expect(css("IdeaRow.svelte")).toMatch(/\.idea\.editing \.acts \{\s*opacity: 0;\s*pointer-events: none;/);
  });
});

describe("the carry's wheel (L5)", () => {
  const el = {} as Element;
  const now = (top: number) => ({ top, left: 0, maxTop: 1000, maxLeft: 0 });
  it("a notch glides to 100 px on; quick notches add up from where the glide was going", () => {
    const a = wheelTarget(el, now(0), 100, 0, null, 0);
    expect(a.top).toBe(100);
    const b = wheelTarget(el, now(40), 100, 0, a, 30);
    expect(b.top).toBe(200);
    const c = wheelTarget(el, now(120), 100, 0, b, 60);
    expect(c.top).toBe(300);
  });
  it("from where it is once the glide is old, on another scroller, or moved by something else", () => {
    const a = wheelTarget(el, now(0), 100, 0, null, 0);
    expect(wheelTarget(el, now(100), 100, 0, a, GLIDE_CHAIN_MS + 1).top).toBe(200);
    expect(wheelTarget({} as Element, now(500), 100, 0, a, 30).top).toBe(600);
    // (The carry's edge scrolling took it to 400: not on the glide's way any more.)
    expect(wheelTarget(el, now(400), 100, 0, a, 30).top).toBe(500);
  });
  it("kept within what it can scroll", () => {
    expect(wheelTarget(el, now(950), 100, 0, null, 0).top).toBe(1000);
    expect(wheelTarget(el, now(30), -100, 0, null, 0).top).toBe(0);
  });
  it("scrolls by scrollTo with a glide (at once with reduced motion)", () => {
    const d = SOURCE_DRAG;
    expect(d).toMatch(/n\.scrollTo\(\{ top: glide\.top, left: glide\.left, behavior: "smooth" \}\)/);
    expect(d).toMatch(/if \(reducedMotion\(\)\) \{\s*glide = null;\s*n\.scrollBy\(/);
  });
});
const SOURCE_DRAG = Object.values(import.meta.glob<string>("/src/lib/dragHand.ts", { query: "?raw", import: "default", eager: true }))[0];

describe("the tree's head (L6)", () => {
  it("not rounded to the pixel: level with the strip's head at the Large size too", () => {
    expect(treeHeadDrop(false, false, 1.15)).toBe(10.6);
    expect(treeHeadDrop(false, false, 1)).toBe(7);
    expect(treeHeadDrop(true, false, 1.15)).toBe(0);
  });
});

describe("a big board's slices wait for the place's arrival (L7)", () => {
  it("a place with an animation of its own (the slide in, or Svelte's wait before it) is arriving", () => {
    expect(arriving({ getAnimations: () => [{}] })).toBe(true);
    expect(arriving({ getAnimations: () => [] })).toBe(false);
    expect(arriving({})).toBe(false);
  });
  it("the notes in sight first, then the rest after the arrival (its end, a wheel's turn, or MOVE_MS)", () => {
    const b = src("Board.svelte");
    // (Smoothness round G2: notes joining a board shown wait for its glides instead, `join`.)
    expect(b).toMatch(/cancelAnimationFrame\(sliceFrame\);\s*afterArrival\(slice, join, startUp\);/);
    expect(b).toMatch(/: place && arriving\(place\) \? MOVE_MS : 0;/);
    expect(b).toMatch(/const cap = setTimeout\(done, wait\);\s*if \(!join && !startUp\) place\?\.addEventListener\("introend", done\);\s*scroller\?\.addEventListener\("wheel", done, \{ passive: true \}\);/);
    expect(b).toMatch(/cancelAnimationFrame\(sliceFrame\);\s*stopWaiting\(\);/);
  });
});
