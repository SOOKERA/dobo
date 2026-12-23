// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Speed, P3: a board under a page shown whole leaves its notes far below the view undrawn, a few more at
// each calm moment, until it shows again and is calm (lib/boardFar, Board `underPage`, App `boardAsleep`).
import { describe, expect, it } from "vitest";
import { FAR_ROLL, FAR_STEP, UNDER_STEP, firstOf, paced } from "./boardFar";

const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/Board.svelte"], { query: "?raw", import: "default", eager: true });
const board = raw["/src/components/Board.svelte"].replace(/\r\n/g, "\n");
const app = raw["/src/App.svelte"].replace(/\r\n/g, "\n");
const body = (src: string, head: string, end: string) => src.slice(src.indexOf(head), src.indexOf(end, src.indexOf(head)));

describe("a board whole again, a stretch of it at each calm moment", () => {
  const pos = new Map(Array.from({ length: 50 }, (_, i) => [i, { y: 1000 + i * 100 }] as const));
  const none = new Set<number>();
  const back = (tall: number) => {
    const all = new Set(pos.keys());
    const left = paced(all, none, pos, 0, 1, () => false, () => tall / FAR_STEP);
    return [...all].filter((id) => !left.has(id));
  };
  it("short notes come back many at a time, the nearest first", () => {
    expect(back(150)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });
  it("a very long one alone", () => {
    expect(back(9000)).toEqual([0]);
  });
});

describe("just back on it, whatever is pressed", () => {
  const pos = new Map(Array.from({ length: 10 }, (_, i) => [i, { y: i * 1000 }] as const));
  it("gone by in one glide, the far notes above the view wait for a calm moment, as those below; those in sight come at once", () => {
    // (At the end of the board: 7 and 8 in sight, 0 to 6 above it, 2 to be drawn whatever.)
    const left = paced(new Set([...pos.keys()].slice(0, 9)), new Set(), pos, 8900, 0, (id) => id === 2, () => 1, (id) => id < 7);
    expect([...left].sort()).toEqual([0, 1, 3, 4, 5, 6]);
  });
  it("one of another height than its box above the view is drawn with the jump, never later: it would move the notes in sight", () => {
    expect(board).toMatch(/const passed = \(id: number\) => !staleIds\.has\(id\) &&/);
  });
  it("a scroll is looked at in each frame before it is drawn, never at rest nor under a page; what comes in sight is drawn then, a screen and a half around it", () => {
    expect(FAR_ROLL).toBeGreaterThanOrEqual(1.5);
    const f = body(board, "let someFar = $derived(", "// The marks of the far notes");
    expect(f).toMatch(/if \(!s \|\| !someFar\) return;/);
    expect(f).toMatch(/const top = s\.scrollTop;\s*if \(now && top !== now\.top && !pageOver && [\s\S]*sight = \{ \.\.\.now, top \};/);
    expect(f).toMatch(/frame = calm < ROLL_REST \? requestAnimationFrame\(look\) : 0;\s*if \(!frame\) rolling = false;/);
    expect(f).toContain('for (const type of ["wheel", "keydown", "pointerdown"]) window.addEventListener(type, going, opts);');
    // (No longer only a quarter of a screen below, as in the frame it came back in.)
    expect(f).toContain("(rolling = true), (farAheadOn = undefined)");
    expect(board).toMatch(/const near = screen \* \(rolling \? FAR_ROLL : FAR_NEAR\);/);
  });
});

describe("a board under a page", () => {
  it("so many far notes at a time, those marked before still marked; all of them, the very same set", () => {
    const all = new Set(Array.from({ length: 100 }, (_, i) => i));
    let was = firstOf(all, 0);
    expect(was.size).toBe(0);
    for (let n = UNDER_STEP; n < 100; n += UNDER_STEP) {
      const now = firstOf(all, n);
      expect(now.size).toBe(n);
      expect([...was].every((id) => now.has(id))).toBe(true);
      was = now;
    }
    expect(firstOf(all, Infinity)).toBe(all);
    expect(firstOf(all, 100)).toBe(all);
  });
  it("only in calm moments, stopped as the page goes; held while it shows, calm again after", () => {
    const f = body(board, "async function underPage(on: boolean)", "\n  }\n");
    expect(f).toMatch(/pageOver = on;[\s\S]*if \(!on\) \{[\s\S]*return calmFar\(\);\s*\}/);
    expect(f.match(/await calmMoment\(stop, 20\)/g)).toHaveLength(2);
    expect(f).toContain("const stop = () => gone || !pageOver;");
    expect(body(board, "function calmFar()", "\n  }\n")).toMatch(/farCalm = null;\s*if \(pageOver\) return;/);
    // (Any other change of the whole board, later: all its far notes, as before.)
    expect(board).toMatch(/if \(!pageOver\) farCap = Infinity;/);
  });
  it("one changed there is drawn and measured under the page, a stretch at each calm moment; what is left, as the page goes: none pushes the notes in sight after Back", () => {
    const f = body(board, "async function staleUnder()", "\n  }\n");
    expect(f).toContain("const stop = () => gone || !pageOver;");
    expect(f).toMatch(/await calmMoment\(stop, 20\);\s*if \(stop\(\)\) break;\s*drawAnew\(nearest\(farStale, FAR_STEP\)\);/);
    const go = body(board, "async function underPage(on: boolean)", "\n  }\n");
    expect(go).toMatch(/if \(!on\) \{[\s\S]*const changed = \[\.\.\.farStale\]\.filter\(\(id\) => edited\([\s\S]*drawAnew\(nearest\(changed, STALE_ROOM\)\);\s*return calmFar\(\);/);
    // (Undrawn notes taking their real heights: nobody saw them, nothing glides for it.)
    expect(board).toMatch(/guessRound = !!n && guess\(id\);\s*if \(!guessRound\) break;/);
    expect(board).toMatch(/if \(guessed && !reflow && !moving\(id\)\) continue;/);
  });
  it("App says so once the board has gone from sight, and takes it back as the page closes, before anything moves", () => {
    expect(app).toMatch(/pageWas && underOut === gone && boardAsleep\(true\)/);
    const f = body(app, "function boardUnderPage(open: boolean)", "\n  }\n");
    expect(f.indexOf("boardAsleep(false)")).toBeGreaterThan(f.indexOf("return boardToPage()"));
    expect(f.indexOf("boardAsleep(false)")).toBeLessThan(f.indexOf("requestAnimationFrame"));
  });
});
