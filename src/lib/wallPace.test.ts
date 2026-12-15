// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W4b, the speed ideas (from a study of AFFiNE's whiteboard), and its fix round, by
// behaviour where it is a rule: a frame that ran heavy is read by the page's own pace
// (`FrameClock`); a drag's extras skip a frame after a heavy one, never two running, catch up the
// next frame with no move, and run at its last; heavy read by the drag's own clock, never by a
// pointer slowing down (`Stride`); each card's form is its own, its far title's size with it, the
// cards to turn nearest the middle first, and every settle turns those of another form, whatever
// it decided (`sameForm`, `toTurn`, `formAt`, `atSettle`); the pictures held (`picsStep`). And by
// source where it is how the Wall uses them; a drop written as it is let go, Undo waiting for it.
import { describe, expect, it } from "vitest";
import { FrameClock, HEAVY_MS, PAUSE_MS, Stride, atSettle, formAt, picsStep, sameForm, toTurn, type CardForm } from "./wallPace";
import { farLines, farTitle } from "./wallPick";

const SRC = import.meta.glob<string>(["/src/components/wall/WallView.svelte"], { query: "?raw", import: "default", eager: true });
const view = (SRC["/src/components/wall/WallView.svelte"] ?? "").replace(/\r\n/g, "\n");

/** Ticks a clock (or a stride) at frames `gaps` ms apart, from 1000. */
function at(gaps: number[]): number[] {
  let t = 1000;
  return [t, ...gaps.map((g) => (t += g))];
}

describe("FrameClock: whether the frame before ran heavy", () => {
  it("never on the first frame, nor after a pause", () => {
    const c = new FrameClock();
    expect(c.tick(1000)).toBe(false);
    expect(c.tick(1000 + PAUSE_MS)).toBe(false);
    expect(c.tick(1000 + PAUSE_MS + 17)).toBe(false);
  });
  it("at 60 Hz: a frame that missed one is heavy, one on time is not", () => {
    const c = new FrameClock();
    const ts = at([17, 17, 33, 17, 50, 16]);
    expect(ts.map((t) => c.tick(t))).toEqual([false, false, false, true, false, true, false]);
  });
  it("never under `HEAVY_MS`, however quick the usual frame", () => {
    const c = new FrameClock();
    for (const t of at([8, 8, 8, 8])) c.tick(t);
    expect(c.tick(1032 + 20)).toBe(false);
    expect(c.tick(1052 + HEAVY_MS + 1)).toBe(true);
  });
  it("a page whose every frame is slow is read by its own pace: only what comes on top is heavy", () => {
    const c = new FrameClock();
    const ts = at([50, 50, 50, 67, 50, 83, 50]);
    expect(ts.map((t) => c.tick(t))).toEqual([false, true, false, false, false, false, true, false]);
  });
  it("the usual pace is the quickest of the last few frames, so it comes back down", () => {
    const c = new FrameClock();
    // (Eight slow frames, then quick ones: a slow one again is heavy at once.)
    for (const t of at([50, 50, 50, 50, 50, 50, 50, 50, 17])) c.tick(t);
    expect(c.tick(1000 + 50 * 8 + 17 + 50)).toBe(true);
  });
});

describe("Stride: a drag's extras", () => {
  it("run at every frame while the frames run on time", () => {
    const s = new Stride();
    expect(at([17, 17, 17, 17]).map((t) => s.extras(t))).toEqual([true, true, true, true, true]);
  });
  it("skip the frame after a heavy one, never two running", () => {
    const s = new Stride();
    // (Heavy, heavy, heavy: skipped, run, skipped; then on time.)
    expect(at([17, 50, 50, 50, 17, 17]).map((t) => s.extras(t))).toEqual([true, true, false, true, false, true, true]);
  });
  it("run at the gesture's last frame whatever the one before was", () => {
    const s = new Stride();
    s.extras(1000);
    expect(s.extras(1050, true)).toBe(true);
  });
  it("a pointer that rested (no frame asked) is no heavy frame", () => {
    const s = new Stride();
    s.extras(1000);
    expect(s.extras(1000 + PAUSE_MS + 400)).toBe(true);
  });
  it("skipped, they are owed: the next frame runs them with no move of the pointer (audit M2)", () => {
    const s = new Stride();
    s.extras(1000);
    s.extras(1017);
    expect(s.owed).toBe(false);
    // (A heavy frame: skipped, and one more frame is owed…)
    expect(s.extras(1067)).toBe(false);
    expect(s.owed).toBe(true);
    // (…which the Wall asks with no move: it runs them, even after another heavy one.)
    expect(s.extras(1117)).toBe(true);
    expect(s.owed).toBe(false);
  });
  it("heavy is read by the drag's own clock, every frame drawn: a hand slowing down is no heavy frame (audit M2)", () => {
    const s = new Stride();
    // (The clock ticks at 60 Hz; the pointer's moves come 16, then 48 to 80 ms apart.)
    const moves = new Set([1000, 1016, 1032, 1048, 1096, 1160, 1240]);
    const runs: boolean[] = [];
    for (let t = 1000; t <= 1240; t += 16) {
      if (moves.has(t)) runs.push(s.extras(t));
      else s.seen(t);
    }
    expect(runs).toEqual([true, true, true, true, true, true, true]);
    // (A frame that ran heavy, told by the clock, is still read as one.)
    s.seen(1256);
    expect(s.extras(1306)).toBe(false);
  });
  it("told of a frame twice (the clock and the drag's frame), it is one frame", () => {
    const s = new Stride();
    s.seen(1000);
    s.seen(1017);
    expect(s.seen(1067)).toBe(true);
    expect(s.extras(1067)).toBe(false);
    expect(s.seen(1067)).toBe(true);
  });
});

describe("each card's form, its far title's size with it", () => {
  const far = (px: number, rows: 0 | 1 | 2 = 2): CardForm => ({ far: true, px, rows });
  const near: CardForm = { far: false, px: 19, rows: 2 };
  it("a near form is the same whatever its far title's size; a far one only at the same size and lines", () => {
    expect(sameForm({ far: false, px: 40, rows: 1 }, near)).toBe(true);
    expect(sameForm(far(24), far(24))).toBe(true);
    expect(sameForm(far(24), far(40))).toBe(false);
    expect(sameForm(far(40, 1), far(40, 0))).toBe(false);
    expect(sameForm(near, far(24))).toBe(false);
    expect(sameForm(undefined, near)).toBe(false);
  });
  it("the cards to turn: those of another form (or none yet), nearest the middle first", () => {
    const forms = new Map<number, CardForm>([
      [1, far(24)],
      [2, far(40)],
      [3, near],
      [4, far(24)],
    ]);
    const dist = new Map([
      [1, 300],
      [2, 10],
      [3, 50],
      [4, 20],
      [5, 5],
    ]);
    // (Far again, at 40: 2 stays; 5 has no form yet and is nearest.)
    expect(toTurn([1, 2, 3, 4, 5], (k) => forms.get(k), far(40), (k) => dist.get(k)!)).toEqual([5, 4, 3, 1]);
    // (Near: only the far ones, and the one with none.)
    expect(toTurn([1, 2, 3, 4, 5], (k) => forms.get(k), near, (k) => dist.get(k)!)).toEqual([5, 2, 4, 1]);
    // (Far at the same size: nothing to do but the near one and the new one.)
    expect(toTurn([1, 3, 4, 5], (k) => forms.get(k), far(24), (k) => dist.get(k)!)).toEqual([5, 3]);
  });
});

describe("the form at a zoom, and a settle (audit M3)", () => {
  it("a card made while a gesture goes on is made at the size for its zoom, never the last settle's", () => {
    expect(formAt(0.33, false)).toEqual({ far: true, px: farTitle(0.33), rows: farLines(0.33) });
    expect(formAt(0.33, false).px).toBeGreaterThan(19);
    expect(formAt(1, false).far).toBe(false);
    // (With room either side: far at 49 % only if it was far.)
    expect(formAt(0.49, true).far).toBe(true);
    expect(formAt(0.49, false).far).toBe(false);
  });
  it("cards made far during a zoom out that came back to 50 % before any settle turn back near", () => {
    // (Near decided last; the zoom went to 33 %, cards 2 and 3 made far there, then back to 50 %.)
    const forms = new Map<number, CardForm>([
      [1, { far: false, px: 19, rows: 2 }],
      [2, formAt(0.33, false)],
      [3, formAt(0.33, false)],
    ]);
    const dist = new Map([
      [1, 10],
      [2, 30],
      [3, 20],
    ]);
    const { to, turn } = atSettle([1, 2, 3], (k) => forms.get(k), 0.5, false, (k) => dist.get(k)!);
    expect(to.far).toBe(false);
    expect(turn).toEqual([3, 2]);
  });
  it("far still at another zoom: the far cards turn to its size; at the same, nothing", () => {
    const forms = new Map<number, CardForm>([
      [1, formAt(0.33, true)],
      [2, formAt(0.25, true)],
    ]);
    const { to, turn } = atSettle([1, 2], (k) => forms.get(k), 0.25, true, () => 0);
    expect(to).toEqual(formAt(0.25, true));
    expect(turn).toEqual([1]);
    expect(atSettle([2], (k) => forms.get(k), 0.25, true, () => 0).turn).toEqual([]);
  });
});

describe("picsStep: the pictures made a frame (audit L5)", () => {
  const q = ["a", "b", "c", "d", "e", "f"];
  const inView = (k: string) => k === "c" || k === "e" || k === "f";
  it("not held: the next few, nearest first, and again while some are left", () => {
    expect(picsStep(q, { moving: false, busy: false }, inView, 4)).toEqual({ make: ["a", "b", "c", "d"], again: true });
    expect(picsStep(["a", "b"], { moving: false, busy: false }, inView, 4)).toEqual({ make: ["a", "b"], again: false });
  });
  it("a gesture going on: only those in view, a few a frame, looked at again each frame", () => {
    expect(picsStep(q, { moving: true, busy: false }, inView, 2)).toEqual({ make: ["c", "e"], again: true });
    // (None in view: none made, but looked at again: the gesture may bring some.)
    expect(picsStep(["a", "b"], { moving: true, busy: false }, inView, 4)).toEqual({ make: [], again: true });
  });
  it("cards made or turning, the gesture at rest: those in view, then wait to be asked again", () => {
    expect(picsStep(q, { moving: false, busy: true }, inView, 4)).toEqual({ make: ["c", "e", "f"], again: false });
    expect(picsStep(["a"], { moving: false, busy: true }, inView, 4)).toEqual({ make: [], again: false });
  });
});

describe("how the Wall uses them (source)", () => {
  it("every settle looks at every card drawn, drawn in a frame of its own; the cards turn from the next", () => {
    const decide = view.slice(view.indexOf("function decideFar() {"), view.indexOf("// ---- Drawn: near the view only ----"));
    expect(decide).toMatch(/const \{ to, turn \} = atSettle\(shownIds, \(id\) => forms\.get\(id\), cam\.zoom, far, \(id\) => distance\(id, mid\)\);/);
    // (No way out before it but a Wall not laid out yet, or gliding.)
    expect([...decide.matchAll(/\breturn\b/g)]).toHaveLength(1);
    expect(decide).toMatch(/if \(!stageW \|\| extra\.size\) return;/);
    expect(decide).toMatch(/pumping = requestAnimationFrame\(\(\) => \(pumping = requestAnimationFrame\(pump\)\)\);/);
    expect(view).toMatch(/const forms = new SvelteMap<number, CardForm>\(\);/);
    expect(view).toMatch(/farPx=\{forms\.get\(id\)\?\.px \?\? farPx\}\s*farRows=\{forms\.get\(id\)\?\.rows \?\? farRows\}/);
    // (A card made mid-gesture: at its zoom's size.)
    const pump = view.slice(view.indexOf("function pump()"), view.indexOf("function setShown("));
    expect(pump).toMatch(/setForms\(\[id\], formAt\(cam\.zoom, far\)\);/);
  });
  it("pictures out of view wait while a gesture goes on and while cards are made or turn", () => {
    expect(view).toMatch(/const picsHold = \(\) => \(\{ moving, busy: pumping !== 0 \|\| pending\.length > 0 \|\| converting\.length > 0 \}\);/);
    const pump = view.slice(view.indexOf("function pump()"), view.indexOf("function setShown("));
    expect(pump).toMatch(/else kickPics\(\);/);
    const pics = view.slice(view.indexOf("function pumpPics()"), view.indexOf("/** Its pictures drawn now. */"));
    expect(pics).toMatch(/const \{ make, again \} = picsStep\(\s*picQueue,\s*picsHold\(\),[\s\S]*meets\(view, r\)[\s\S]*PIC_BATCH,\s*\);/);
    expect(pics).toMatch(/if \(again\) picPumping = requestAnimationFrame\(pumpPics\);/);
  });
  it("a drop is written as it is let go, its nudges first, as ONE step; an Undo meanwhile waits for it (audit M1)", () => {
    const end = view.slice(view.indexOf("const end = async (ev: PointerEvent | null, cancel = false) => {"), view.indexOf("let dragFrame = 0;"));
    expect(end).not.toMatch(/afterFrame/);
    expect(end).toMatch(/const writing = \(async \(\) => \{[^]*?await nudges\.commit\(\);\s*return wall\.move\(await rowsOfThings\(moving\), Math\.round\(dx\), Math\.round\(dy\), true\);\s*\}\)\(\);/);
    expect(end).toMatch(/const unhold = store\.holdForUndo\(\(\) => writing\);\s*try \{\s*(?:\/\/[^\n]*\s*)?ok = await writing\.catch\(\(\) => false\);\s*\} finally \{\s*unhold\(\);/);
    // (Its last frame, all of it, first; only this drag's shift let go after.)
    expect(end.indexOf("if (!cancel) frame(false);")).toBeLessThan(end.indexOf("const writing ="));
    expect(end).toMatch(/if \(shift\?\.ids === moving\) shift = null;/);
    // (A next grab waits for it to land before reading its boxes: audit L2.)
    const grab = view.slice(view.indexOf("function grab(e: PointerEvent, id: Thing)"), view.indexOf("let dragFrame = 0;"));
    expect(grab).toMatch(/if \(dropping\) return;\s*started = true;/);
    // (The rows looked up by the board's key as it was made: audit L1.)
    const rows = view.slice(view.indexOf("async function rowsOf("), view.indexOf("async function rowsOfThings("));
    expect(rows).not.toMatch(/\(board[,)]/);
    expect(rows).toMatch(/wall\.noteRow\(boardKey, id\)/);
  });
  it("a drag's extras are strided by its own clock and catch up; the pan and the things carried go at every frame", () => {
    const grab = view.slice(view.indexOf("function grab(e: PointerEvent, id: Thing)"), view.indexOf("let dragFrame = 0;"));
    expect(grab).toMatch(/const extras = stride\.extras\(now, !pan\);/);
    expect(grab).toMatch(/stride\.seen\(t\);\s*clockFrame = requestAnimationFrame\(clock\);/);
    expect(grab).toMatch(/started = true;\s*clockFrame = requestAnimationFrame\(clock\);/);
    expect(grab).toMatch(/cancelAnimationFrame\(clockFrame\);/);
    // (The pan at an edge is not strided: audit L3.)
    // (Through `stopEase`: a glide home that must land does first, the Wall's tour fix round M6.)
    expect(grab).toMatch(/else if \(armed\) \{\s*stopEase\(\);\s*moveTo\(panBy\(cam, p\.x, p\.y\)\);/);
    expect(grab).toMatch(/for \(const g of moving\) placeSlot\(g, undefined, undefined, extras\);/);
    expect(grab).toMatch(/if \(extras && JSON\.stringify\(guides\) !== JSON\.stringify\(next\)\) guides = next;/);
    // (Owed: one more frame, the pointer moving or not: audit M2.)
    expect(grab).toMatch(/if \(\(armed && \(p\.x \|\| p\.y\)\) \|\| \(pan && stride\.owed\)\) dragFrame = requestAnimationFrame\(\(t\) => frame\(true, t\)\);/);
    expect(view).toMatch(/if \(follow && threads\.length\) \{/);
    expect(view).toMatch(/onDestroy\(\(\) => \{[^]*?cancelAnimationFrame\(clockFrame\);/);
  });
});

// (Kept in step with the numbers the rules are written for.)
it("its bounds", () => {
  expect(HEAVY_MS).toBeGreaterThan(1000 / 60);
  expect(PAUSE_MS).toBeGreaterThan(HEAVY_MS * 4);
});
