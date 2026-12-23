// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board's rules from the smoothness round (fixer G2): the notes far below the view not drawn
// (S5), a note size laid out once (S3), the tree's push ending without a second layout (S11), the
// notes joining a board shown and the start-up's board made a few at a time (S7 b, S20; the order
// itself: boardJoin.test.ts), a gliding note's place worked out from its glide (S7 a), and the
// note carry looking under the pointer before the frame's changes (S10).
import { describe, expect, it } from "vitest";
import { FAR_NEAR, FAR_OFF, FAR_ON, farNotes, paced, sameSet, type FarAsk } from "./boardFar";
import { line, trackAt } from "./glideAt";

const SRC = import.meta.glob<string>("/src/components/Board.svelte", { query: "?raw", import: "default", eager: true });
const board = SRC["/src/components/Board.svelte"];
/** The script alone, its comments left out. */
const script = board.slice(0, board.indexOf("</script>")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const css = board.slice(board.indexOf("<style")).replace(/\/\*[\s\S]*?\*\//g, "");

/** A board of one column: notes 1–6, 400 high each, 18 apart. */
const pos = new Map([1, 2, 3, 4, 5, 6].map((id, i) => [id, { y: i * 418 }]));
const ask = (o: Partial<FarAsk> = {}): FarAsk => ({ pos, was: null, bottom: 500, screen: 500, prev: new Set(), measured: () => true, keep: () => false, ...o });

describe("the notes far below the view (smooth S5)", () => {
  it("are only below the view, two screens under its bottom", () => {
    // (Bottom 500, screen 500: set below 1500. Notes at 0, 418, 836, 1254, 1672, 2090.)
    expect([FAR_ON, FAR_OFF]).toEqual([2, 1.5]);
    expect([...farNotes(ask())]).toEqual([5, 6]);
    // Scrolled to the end: nothing above the view is ever far.
    expect([...farNotes(ask({ bottom: 2600 }))]).toEqual([]);
  });

  it("keep it with some give: taken away only within a screen and a half of the view", () => {
    // Note 5 at 1672: far before, still far with the bottom at 900 (taken away under 1650)...
    expect(farNotes(ask({ bottom: 900, prev: new Set([5]) })).has(5)).toBe(true);
    // ...but not set again at that bottom when it wasn't (set only past 1900).
    expect(farNotes(ask({ bottom: 900 })).has(5)).toBe(false);
    expect(farNotes(ask({ bottom: 1000, prev: new Set([5]) })).has(5)).toBe(false);
  });

  it("never a note not measured, one near the view before the round, one kept drawn, or one at or above a jump", () => {
    expect(farNotes(ask({ measured: (id) => id !== 5 })).has(5)).toBe(false);
    // Gliding away from the view (its place before this round was near it): drawn.
    expect(farNotes(ask({ was: new Map([[6, { y: 200 }]]) })).has(6)).toBe(false);
    expect(farNotes(ask({ keep: (id) => id === 5 })).has(5)).toBe(false);
    // A note jumped to (search, Show on its board), and every note above it.
    expect([...farNotes(ask({ until: 1672 }))]).toEqual([6]);
    // A board not in sight (no height): nothing.
    expect(farNotes(ask({ screen: 0 })).size).toBe(0);
  });

  it("are drawn again near the view at once, the others one per calm moment, from the top", () => {
    expect(FAR_NEAR).toBeLessThan(FAR_OFF);
    const pos = new Map([3, 4, 5, 6].map((id) => [id, { y: id * 400 }]));
    const prev = new Set([3, 4, 5, 6]);
    const none = () => false;
    // Nothing wanted far any more; near is 1300: 3 (1200) at once, 4, 5, 6 wait...
    expect([...paced(prev, new Set(), pos, 1300, 0, none)].sort()).toEqual([4, 5, 6]);
    // ...a calm moment draws the next one down...
    expect([...paced(prev, new Set(), pos, 1300, 1, none)].sort()).toEqual([5, 6]);
    // ...and one kept drawn (its menu, the keyboard, jumped to) comes at once.
    expect([...paced(prev, new Set(), pos, 1300, 0, (id) => id === 6)].sort()).toEqual([4, 5]);
    // Those still wanted far stay far; a note gone from the board is let go.
    expect([...paced(new Set([5, 9]), new Set([6]), pos, 0, 0, none)].sort()).toEqual([5, 6]);
  });

  it("waits for a calm moment to draw the next one (an idle callback, with a time limit)", () => {
    expect(script).toMatch(/const next = paced\(farNow, want, l\.pos, bottom \+ near, budget,/);
    // (Only stale ones left to draw again, out of sight: a longer wait. Last fix round, board H1.)
    expect(script).toMatch(/requestIdleCallback\?\.\(\(\) => drawTurn\+\+, \{ timeout: left === 2 \? 1500 : 150 \}\)/);
  });

  it("gives the same set back when nothing changed (no class written again)", () => {
    expect(sameSet(new Set([1, 2]), new Set([2, 1]))).toBe(true);
    expect(sameSet(new Set([1, 2]), new Set([1]))).toBe(false);
  });

  it("is a class on the slot: content-visibility on the measured box, at its last height, never with a card lifted out", () => {
    // (By hand, on the slots that change only: P3.)
    expect(board).toMatch(/const on = far\.has\(id\);\s*el\.classList\.toggle\("far", on\);/);
    expect(board).toMatch(/if \(on\) box\?\.style\.setProperty\("--far-h", `\$\{heights\[id\]\}px`\);\s*else box\?\.style\.removeProperty\("--far-h"\);/);
    // (`hidden`: skipped in the frame of the change itself; and a place leaving skips the notes far
    // below too. Breakage fix round, board M2.)
    expect(css).toMatch(/\.slot:global\(\.far\):not\(:global\(\[data-raised\]\)\) > \[data-measure\] \{\s*content-visibility: hidden;\s*contain-intrinsic-height: auto var\(--far-h\);/);
    expect(css).toMatch(/:global\(\[data-leaving\]\) \.slot:global\(\[data-far-ready\]\) > \[data-measure\] \{\s*content-visibility: hidden;\s*\}/);
    // What keeps a note drawn: its menu, the carry, the paper off the board, its width pulled, the
    // keyboard in it, the note the app has the focus on, a line carried out of it, ringing, gliding.
    for (const k of ["menuFor", "dragId", "away?.id", "offId", "widen?.id", "focusIn", "store.focus?.note", "carriedLine"]) expect(script).toContain(k);
    expect(script).toMatch(/ringing\.has\(id\) \|\| re\.has\(id\) \|\| !!slotAnims\.get\(id\)\?\.size/);
    // A far note doesn't glide (nothing to see), so it stays undrawn; the reflow's turns are kept.
    expect(script).toMatch(/if \(farNow\.has\(id\)\) \{\s*if \(reflow\) k\+\+;\s*continue;/);
  });
});

describe("a note size laid out once (smooth S3), the tree's push ending without a second layout (S11)", () => {
  it("measures the board's width with its own observer, never `bind:clientWidth`", () => {
    expect(board).not.toMatch(/bind:clientWidth=\{width\}/);
    expect(board).toMatch(/use:watchWidth/);
    expect(script).toMatch(/contentBoxSize\?\.\[0\]\?\.inlineSize/);
  });

  it("takes the new width with the zoom, in the same update, and keeps a width within a hair", () => {
    // (To the whole pixel, as `clientWidth` gave it: breakage fix round, board / looks L6.)
    expect(script).toMatch(/if \(width > 0 && now > 0 && was !== now\) \{\s*width = wholePx\(\(width \* was\) \/ now\);/);
    expect(script).toMatch(/function takeWidth\(w: number, atOnce = false\) \{\s*const px = wholePx\(w\);\s*if \(px <= 0\) return;[\s\S]*?owed\.drop\(\);\s*if \(Math\.abs\(px - width\) > WIDTH_HAIR\) width = px;/);
    // The push's end keeps the width it went to.
    expect(script).toMatch(/if \(Math\.abs\(width - goingTo\) <= WIDTH_HAIR\) width = goingTo;\s*goingTo = null;/);
    // (No note made before the board knows its width: laid out at 0 px, every line wrapped.)
    expect(board).toMatch(/\{#if note && p && lw > 0 && \(whole \|\| made\.has\(id\)\)\}/);
  });
});

describe("notes made a few at a time: joining a board shown, the start-up (smooth S7 b, S20)", () => {
  it("makes the notes joining in slices, the notes there settled, the rest once the notes there have glided", () => {
    expect(script).toMatch(/const wait = reduce\.matches \? \(place && arriving\(place\) \? MOVE_MS : 0\) : startUp \? START_WAIT : join \? JOIN_WAIT : place && arriving\(place\) \? MOVE_MS : 0;/);
    // (Notes put back from the archive: made at once, the first one brought into sight.)
    expect(script).toMatch(/if \(store\.arriving\.some\(\(id\) => !was\.has\(id\)\)\) return;/);
    expect(script).toMatch(/settled: there \?\? undefined/);
    expect(script).toMatch(/if \(ids\.length - stay\.length < 2\) return;/);
    expect(script).toMatch(/void sliceIn\(true\);/);
  });

  it("makes the start-up's board in slices too: the window comes in once the notes in sight are made", () => {
    expect(script).toMatch(/let whole = \$state\(false\);/);
    const slice = script.slice(script.indexOf("async function sliceIn"), script.indexOf("function afterArrival"));
    expect(slice.indexOf("store.markBoardSettled()")).toBeGreaterThan(slice.indexOf("measureNow(ids)"));
    expect(slice.indexOf("store.markBoardSettled()")).toBeLessThan(slice.indexOf("afterArrival(slice, join, startUp)"));
    // (The others once the window's slide in has played: not in its frames.)
    expect(slice).toMatch(/const startUp = !store\.boardSettled;\s*store\.markBoardSettled\(\);/);
  });

  it("waits, at the start-up, for the window's slide in as App plays it, and a little (the integrator)", () => {
    const app = import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true })["/src/App.svelte"];
    const slices = import.meta.glob<string>("/src/lib/boardSlices.ts", { query: "?raw", import: "default", eager: true })["/src/lib/boardSlices.ts"];
    const waitMs = Number(/export const START_WAIT = (\d+);/.exec(slices)?.[1]);
    // (The longest of the window's ways in: docked, it slides; floating, it settles.)
    const shown = [...app.matchAll(/\.shell\.(?:docked|floating)\.shown \{[^}]*?transition: ([^;]+);/g)].map((m) => m[1]);
    expect(shown).toHaveLength(2);
    const longest = Math.max(...shown.flatMap((t) => [...t.matchAll(/(\d*\.?\d+)s/g)].map((d) => Number(d[1]) * 1000)));
    expect(longest).toBe(420);
    // (Two frames after the board is ready it starts; a few more and the rest comes, never much later.)
    expect(waitMs).toBeGreaterThanOrEqual(longest + 2 * 17);
    expect(waitMs).toBeLessThanOrEqual(longest + 150);
  });
});

describe("a gliding note's place, from its glide (smooth S7 a)", () => {
  it("is worked out along its keyframes at the eased progress", () => {
    expect(trackAt(line({ x: 0, y: 0 }, { x: 100, y: 200 }), 0.25)).toEqual({ x: 25, y: 50 });
    const reflow = [
      { o: 0, x: 0, y: 0 },
      { o: 0.5, x: 50, y: 92 },
      { o: 1, x: 100, y: 200 },
    ];
    expect(trackAt(reflow, 0.5)).toEqual({ x: 50, y: 92 });
    expect(trackAt(reflow, 0.75)).toEqual({ x: 75, y: 146 });
    // (Before its start, waiting its turn: where it starts; an overshooting ease: its end.)
    expect(trackAt(reflow, 0)).toEqual({ x: 0, y: 0 });
    expect(trackAt(reflow, 1.05)).toEqual({ x: 100, y: 200 });
  });

  it("is never read from the page for a note whose glide is known", () => {
    const snap = script.slice(script.indexOf("const snap = new Map"), script.indexOf("seen = snap;"));
    expect(snap.indexOf("glidingAt(id)")).toBeGreaterThan(-1);
    expect(snap.indexOf("glidingAt(id)")).toBeLessThan(snap.indexOf("getBoundingClientRect"));
  });
});

describe("the note carry looks under the pointer before the frame's changes (smooth S10)", () => {
  it("looks, then reads the board's place, then writes", () => {
    const step = script.slice(script.indexOf("function overNow()"), script.indexOf("const over = "));
    const look = step.indexOf("under(lastX, lastClientY)");
    const place = step.indexOf("boardPoint(lastX, lastClientY)");
    const write = step.indexOf("drag = {");
    expect(look).toBeGreaterThan(-1);
    expect(look).toBeLessThan(place);
    expect(place).toBeLessThan(write);
    expect(step.indexOf("over(hitEl")).toBeLessThan(write);
  });

  it("writes nothing on a pointer move, nor on the edge's scrolling: the frame's step does", () => {
    const grab = script.slice(script.indexOf("function grab("));
    const move = grab.slice(grab.indexOf("const move = (ev: PointerEvent)"), grab.indexOf("const stop = () =>"));
    const after = move.slice(move.indexOf("if (!drag) return;"));
    expect(after).not.toMatch(/drag = \{/);
    expect(after).toMatch(/aimOver\(true, true, true\);/);
    expect(move).toMatch(/if \(drag\) aimOver\(false, !!dy, false\);/);
  });
});

const DRAG = import.meta.glob<string>("/src/lib/itemdrag.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/itemdrag.svelte.ts"]
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

describe("the line carry looks under the pointer before the frame's changes too (smooth S10)", () => {
  it("the frame's step looks, then places the slip", () => {
    const step = DRAG.slice(DRAG.indexOf("private hit(look = true)"), DRAG.indexOf("private unaim()"));
    const look = step.indexOf("this.findTarget(p.x, p.y)");
    expect(look).toBeGreaterThan(-1);
    expect(look).toBeLessThan(step.indexOf("this.place(p.x, p.y, p.vx)"));
    expect(step.indexOf("this.place(")).toBeLessThan(step.indexOf("this.setTarget("));
  });

  it("a move places the slip only on the carry's first move; the others wait for the frame", () => {
    const move = DRAG.slice(DRAG.indexOf("const move = (ev: PointerEvent)"), DRAG.indexOf("const stop = () =>"));
    expect(move).not.toMatch(/this\.(x|y|tilt) =/);
    expect(move).toMatch(/if \(first\) \{\s*this\.unaim\(\);\s*this\.place\(ev\.clientX, ev\.clientY, vx\);/);
    expect(move).toMatch(/else this\.aim\(ev\.clientX, ev\.clientY, vx, this\.time == null\);/);
    // (The drop and the carry called off take the frame's step still to come first.)
    expect(DRAG).toMatch(/this\.carryEnded = performance\.now\(\);\s*this\.hit\(\);/);
    expect(DRAG).toMatch(/stop\(\);\s*this\.hit\(false\);/);
  });
});
