// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Breakage fix round, the board: a search's jump to a line in a folded note keeps the line in
// sight (M1), every note in what screen readers see at rest (M2), "+ Add" and the task box ease
// out as they eased in (L1), the rows' names keep their punctuation (L2), a line shown twice
// never gives two elements one id (L3), the keyboard never lands on a line not made yet (L4), the
// board's width to the whole pixel as before (L6, from the looks audit).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "svelte/server";
import { aimAgainAt, centredScroll, wholePx } from "./boardAnchor";
import { farNotes, paced, type FarAsk } from "./boardFar";
import { CHANGING_MS, easeOut } from "./changing.svelte";
import { i18n, tIn } from "./i18n.svelte";
import { lineMade } from "./noteSlices";
import { FRAMES, NAME_MARK, frameIds, frameParts, framed, lineTextId, rowNumber } from "./wordLabels";
import WordLabels from "../components/WordLabels.svelte";

const SRC = import.meta.glob<string>(
  ["/src/components/Board.svelte", "/src/components/NoteCard.svelte", "/src/components/ItemRow.svelte", "/src/components/IdeaRow.svelte", "/src/components/AddLine.svelte", "/src/components/Search.svelte", "/src/lib/boardFar.ts"],
  { query: "?raw", import: "default", eager: true },
);
const src = (path: string) => SRC[path];
/** A file's code, its comments left out. */
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/<!--[\s\S]*?-->/g, "");
const board = code("/src/components/Board.svelte");
/** A component's style rules: each selector and its declarations. */
function rules(path: string): { sel: string; body: string }[] {
  const css = (src(path).split("<style>")[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, " "), body: m[2] }));
}

describe("M1: a jump aimed again only when the note's place moves, never for its own height", () => {
  it("leaves the first aim alone when the note itself grows (its unfold, its lines arriving)", () => {
    // Folded (52 high) when the jump aimed at it, then unfolded to 3 609: the same place.
    expect(aimAgainAt({ was: { y: 8000, h: 52 }, now: { y: 8000, h: 3609 }, firstH: 52 })).toBeNull();
    expect(aimAgainAt({ was: { y: 8000, h: 300 }, now: { y: 8000.4, h: 900 }, firstH: 300 })).toBeNull();
  });

  it("moved by the notes above it: aimed where it is now, at the box the first aim centred", () => {
    const aim = aimAgainAt({ was: { y: 8000, h: 52 }, now: { y: 8420, h: 3609 }, firstH: 52 });
    expect(aim).toEqual({ y: 8420, h: 52 });
    // The scroll moves by exactly the place's change: the first aim's anchor kept.
    const at = (y: number) => centredScroll({ boardTop: 40, y, h: 52, room: 600, padTop: 0, max: 1e6 });
    expect(at(aim!.y) - at(8000)).toBe(420);
  });

  it("is wired so: the first height kept per jump, the line of the jump (or the keyboard's) aimed at in a tall note", () => {
    expect(board).toMatch(/if \(aimedFor\?\.at !== g\.at\) aimedFor = \{ at: g\.at, h: w\.h \};/);
    expect(board).toMatch(/const aim = aimAgainAt\(\{ was: w, now: p, firstH: aimedFor\.h \}\);\s*if \(!aim\) return;/);
    expect(board).toMatch(/const line = g\.line \?\? \(f\?\.note === g\.id \? f\.item : null\);/);
    expect(board).toMatch(/y: aim\.y \* zz \+ \(r && c \? r\.top - c\.top : 0\), h: r \? r\.height : aim\.h \* zz/);
    // (No aim again for the note's own height any more.)
    expect(board).not.toMatch(/Math\.abs\(p\.h - w\.h\) < 1/);
  });

  it("Search puts the line into the glow, so the first aim centres it too", () => {
    const search = code("/src/components/Search.svelte");
    expect(search).toMatch(/store\.focusNote\(h\.noteId\);\s*const line = [^;]+;\s*if \(line != null && store\.glow\?\.id === h\.noteId\) store\.glow = \{ \.\.\.store\.glow, line \};/);
  });
});

describe("M2: at rest every note is drawn, in what screen readers see", () => {
  const pos = new Map([1, 2, 3, 4, 5, 6].map((id, i) => [id, { y: i * 418 }]));
  const ask = (o: Partial<FarAsk> = {}): FarAsk => ({ pos, was: null, bottom: 500, screen: 500, prev: new Set(), measured: () => true, keep: () => false, ...o });

  it("leaves notes undrawn only while armed (around a change of the whole board)", () => {
    expect([...farNotes(ask({ armed: true }))]).toEqual([5, 6]);
    expect([...farNotes(ask())]).toEqual([5, 6]);
    expect(farNotes(ask({ armed: false })).size).toBe(0);
    expect(farNotes(ask({ armed: false, prev: new Set([5, 6]) })).size).toBe(0);
  });

  it("once calm, the far ones all come back, one per calm moment, from the top", () => {
    const prev = new Set([5, 6]);
    const want = farNotes(ask({ armed: false, prev }));
    expect([...paced(prev, want, pos, 600, 0, () => false)].sort()).toEqual([5, 6]);
    expect([...paced(prev, want, pos, 600, 1, () => false)]).toEqual([6]);
    expect(paced(new Set([6]), want, pos, 600, 1, () => false).size).toBe(0);
  });

  it("is armed by a note size in the same update as the zoom, and calm again after the placing rounds stop", () => {
    expect(board).toMatch(/if \(width > 0 && now > 0 && was !== now\) \{\s*width = wholePx\(\(width \* was\) \/ now\);[\s\S]{0,120}?\}\s*(?:\/\/.*\s*)?if \(was !== now\) armFar\(\);/);
    expect(board).toMatch(/let farArmed = \$state\(false\);/);
    expect(board).toMatch(/farCalm = setTimeout\(\(\) => \{\s*farCalm = null;\s*farArmed = false;\s*farAheadOn = undefined;\s*\}, FAR_CALM_MS\);/);
    expect(board).toMatch(/void layout;\s*if \(untrack\(\(\) => farArmed\)\) calmFar\(\);/);
    // (Armed, the stale ones wait for the calm: each one drawn again while armed put the calm off.)
    expect(board).toMatch(/const found = farNotes\(\{ pos: l\.pos, was: wasPos, bottom, screen, prev: readyNow, measured: .*, keep: kept, until, on: farAheadOn \}\);/);
    // (Calm: the stale ones too come one per idle moment, the calm waited for already.)
    expect(board).toMatch(/left = staleIds\.has\(id\) && left !== 1 && farArmed \? 2 : 1;/);
    // (Not by a new width (the tree's push): drawing them all again after cost more than the
    // push's own layout of them.)
    expect(board).not.toMatch(/goingTo = wholePx\(to\);\s*armFar\(\);/);
    // (The notes that may be skipped are known at all times; only while armed are they skipped.)
    expect(board).toMatch(/const want = farArmed \? firstOf\(ready, farCap\) : NO_FAR;/);
    expect(board).toMatch(/el\.toggleAttribute\("data-far-ready", farReady\.has\(id\)\);/);
    // (The rule no longer claims screen readers reach a skipped note: they don't.)
    expect(src("/src/lib/boardFar.ts")).not.toMatch(/screen readers still reach/i);
  });
});

describe("L1: \"+ Add\" and the task box ease back as they eased in", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("\"+ Add\" eases its colours at all times (one per note): the pointer or the keyboard leaving it too", () => {
    const add = rules("/src/components/AddLine.svelte").find((r) => r.sel === ".add")!;
    expect(add.body).toMatch(/transition:\s*opacity 0\.15s,\s*color 0\.15s,\s*background-color 0\.15s;/);
    // (Nothing gives it its ease only while pointed at or focused any more.)
    expect(rules("/src/components/AddLine.svelte").some((r) => /\.add-row:hover \.add/.test(r.sel))).toBe(false);
  });

  it("the box keeps its ease for a moment after the pointer leaves it, its row with it", () => {
    const row = src("/src/components/ItemRow.svelte");
    expect(row).toMatch(/role="checkbox".*onpointerleave=\{easeOut\}/);
    const r = rules("/src/components/ItemRow.svelte").find((x) => x.sel === ".box:global([data-ease-out])");
    expect(r?.body).toMatch(/--box-ease: 0\.18s;/);
    // (The mark outlasts the ease it gives.)
    expect(CHANGING_MS).toBeGreaterThan(180);
    const attrs = new Map<string, string>();
    const el = { setAttribute: (k: string, v: string) => attrs.set(k, v), removeAttribute: (k: string) => attrs.delete(k) };
    easeOut({ currentTarget: el } as unknown as Event);
    expect(attrs.has("data-ease-out")).toBe(true);
    vi.advanceTimersByTime(CHANGING_MS - 10);
    // (Left again meanwhile: counted from then.)
    easeOut({ currentTarget: el } as unknown as Event);
    vi.advanceTimersByTime(CHANGING_MS - 10);
    expect(attrs.has("data-ease-out")).toBe(true);
    vi.advanceTimersByTime(20);
    expect(attrs.has("data-ease-out")).toBe(false);
  });
});

describe("L2: the words round a line's own said whole, punctuation and all", () => {
  afterEach(() => {
    i18n.choice = "system";
  });

  it("cuts each frame in two at the name", () => {
    expect(frameParts(`Make it a task: “${NAME_MARK}”`)).toEqual(["Make it a task: “", "”"]);
    expect(frameParts("no name")).toEqual(["no name", ""]);
    expect(frameIds("Delete “{name}”")).toEqual(["w-delete-name-a", "w-delete-name-b"]);
    expect(framed("Menu for “{name}”", "ln-7-3")).toBe("w-menu-for-name-a ln-7-3 w-menu-for-name-b");
    const ids = FRAMES.flatMap(frameIds);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("says them in the language of the moment, EN and FR, round the name as the whole label said it", () => {
    const en = render(WordLabels).body;
    for (const f of FRAMES) {
      const [a, b] = frameIds(f);
      const said = tIn("en", f, { name: "NAME" }).split("NAME");
      expect(en).toContain(`id="${a}">${said[0]}<`);
      expect(en).toContain(`id="${b}">${said[1]}<`);
    }
    expect(en).toContain(`>Make it a task: “<`);
    i18n.choice = "fr";
    const fr = render(WordLabels).body;
    for (const f of FRAMES) {
      const said = tIn("fr", f, { name: "NAME" }).split("NAME");
      expect(said[0]).toMatch(/« $/);
      expect(fr).toContain(`>${said[0]}<`);
      expect(fr).toContain(`>${said[1]}<`);
    }
  });

  it("the rows point at them round their own words", () => {
    expect(src("/src/components/ItemRow.svelte")).toMatch(/aria-labelledby=\{framed\("Menu for “\{name\}”", textId\)\}/);
    expect(src("/src/components/IdeaRow.svelte")).toMatch(/aria-labelledby=\{framed\("Make it a task: “\{name\}”", textId\)\}/);
    expect(src("/src/components/IdeaRow.svelte")).toMatch(/aria-labelledby=\{framed\("Delete “\{name\}”", textId\)\}/);
  });
});

describe("L3: a line shown twice for a moment never gives two elements one id", () => {
  it("numbers each row made: two copies of a line, two ids", () => {
    const a = lineTextId(42, rowNumber());
    const b = lineTextId(42, rowNumber());
    expect(a).not.toBe(b);
    expect(a).toMatch(/^ln-42-\d+$/);
  });

  it("is what both rows use", () => {
    for (const n of ["ItemRow", "IdeaRow"]) {
      const s = src(`/src/components/${n}.svelte`);
      expect(s).toMatch(/const rowN = rowNumber\(\);\s*let textId = \$derived\(lineTextId\(item\.id, rowN\)\);/);
      expect(s).not.toMatch(/`ln-\$\{item\.id\}`/);
    }
  });
});

describe("L4: the keyboard never lands on a line not made yet", () => {
  it("knows a line made: one of those made, or a step of one", () => {
    const steps = new Map([[2, [{ id: 20 }, { id: 21 }]]]);
    expect(lineMade(2, [{ id: 1 }, { id: 2 }], steps)).toBe(true);
    expect(lineMade(21, [{ id: 1 }, { id: 2 }], steps)).toBe(true);
    expect(lineMade(3, [{ id: 1 }, { id: 2 }], steps)).toBe(false);
  });

  it("makes the note whole at once (quietly, in one go) and brings the line into sight", () => {
    const n = code("/src/components/NoteCard.svelte");
    expect(n).toMatch(/if \(shown === Infinity \|\| !makeWhole \|\| lineMade\(id, \[\.\.\.shownTasks, \.\.\.shownIdeas\], stepsHere\)\) return;/);
    expect(n).toMatch(/makeWhole = \(\) => \{\s*stopWait\(\);\s*cancelAnimationFrame\(frame\);\s*quietly\(\(\) => \{\s*shown = Infinity;\s*flushSync\(\);\s*\}\);/);
    // (Brought into sight through `show`: the board scrolls; on a Wall, its camera moves: W1b.)
    expect(n).toMatch(/queueMicrotask\(\(\) => \{\s*makeWhole\?\.\(\);[\s\S]{0,200}show\(cardEl\?\.querySelector<HTMLElement>\(liveLine\(id\)\), "nearest", behavior\);/);
    expect(n).toMatch(/if \(onWall\) onWall\.reveal\(el, block\);\n\s*else el\.scrollIntoView\(\{ block, behavior \}\);/);
  });
});

describe("L6: the board's width to the whole pixel, as clientWidth gave it", () => {
  it("rounds as clientWidth does under the note size's zoom", () => {
    // (1440 docked, Large: 826.087 → 826; 777: 422.609 → 423; 420: 293.913 → 294.)
    expect(wholePx(826.087)).toBe(826);
    expect(wholePx(422.609)).toBe(423);
    expect(wholePx(293.913)).toBe(294);
  });

  it("everywhere the width is taken: measured, at a zoom, a push's way", () => {
    expect(board).toMatch(/function takeWidth\(w: number, atOnce = false\) \{\s*const px = wholePx\(w\);/);
    expect(board).toMatch(/width = wholePx\(\(width \* was\) \/ now\);/);
    expect(board).toMatch(/goingTo = wholePx\(to\);/);
  });
});
