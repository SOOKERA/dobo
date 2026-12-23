// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1b, its fix round (design/canvas/audit/W1b.md), over the preview's mock (?wall=sample)
// where the store is needed, else from the source where the page itself would be:
// - H1: a Wall rehearsed off the page or made ready out of sight keeps no spots, and a first
//   opening starts from the columns (a seed read at a hover since is let go: L10);
// - M1–M3: the arrows' nudges are written once each, on the notes they were made on, and before
//   an Undo or a Redo looks at the history;
// - M4: no mask over the cards, the top's fade is its own band;
// - M5: a note made on the Wall comes in whole in view and glows there, the camera still;
// - M6, L3, L8: a card's drag and a width gesture pan at the edges and are called off by Esc; a
//   width handle snaps;
// - M7: the two older fixes (a board's hands under its Wall; its right-clicks) and the far form
//   decided only when a gesture settles;
// - L1: a fresh note left on a Wall writes nothing of the board's columns; L2: Esc held; L7: a far
//   card's menu has no "Save as a picture"; L9: the outline of a card held goes.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { NOTE_W } from "./wallGeo";
import { noteAt } from "./wallPick";
import { Nudges } from "./wallNudge";
import type { BoardHands } from "./store.svelte";
import type { WallSpot } from "./types";

const files = import.meta.glob<string>(["/src/App.svelte", "/src/components/**/*.svelte"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => (files[path] ?? "").replace(/\r\n/g, "\n");
const view = () => src("/src/components/wall/WallView.svelte");

let wall: typeof import("./wall.svelte").wall;
let wallUi: typeof import("./wallUi.svelte").wallUi;
let wallKey: typeof import("./wallKeyRun").wallKey;
let s: Awaited<ReturnType<typeof testStore>>;
let board: string;
beforeAll(async () => {
  s = await testStore("?wall=sample");
  ({ wall } = await import("./wall.svelte"));
  ({ wallUi } = await import("./wallUi.svelte"));
  ({ wallKey } = await import("./wallKeyRun"));
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  s.store.board = null;
  wallUi.on = null;
  wallUi.hands = null;
});

const spot = (x: number, y: number): WallSpot => ({ x, y, w: NOTE_W, h: 0, rotation: 0 });
const top = () => {
  const h = s.store.history as unknown as { past: { label: unknown }[]; future: { label: unknown }[] };
  return { past: h.past.map((x) => String(x.label)), future: h.future.map((x) => String(x.label)) };
};

describe("H1: a Wall drawn out of sight never decides where its notes go", () => {
  const MAIN = "main:work";
  const home = () => wall.homeNotes(MAIN).map((n) => n.id);

  it("the main board's Wall has notes and no note rows yet (the case of the audit)", () => {
    expect(home().length).toBeGreaterThan(2);
    expect(wall.itemsOf(MAIN).some((r) => r.kind === "note")).toBe(false);
  });

  it("rehearsed (keep false): spots worked out, none kept, nothing for the next write to write", () => {
    const calls = vi.spyOn(s.api, "wallWrite");
    const drawn = wall.spotsFor(MAIN, home(), null, undefined, false);
    expect(drawn.size).toBe(home().length);
    expect(wall.pendingCreates(MAIN)).toEqual([]);
    // (Drawn again: the same spots, worked out the same way, still none kept.)
    expect(wall.spotsFor(MAIN, home(), null, undefined, false)).toEqual(drawn);
    expect(wall.pendingCreates(MAIN)).toEqual([]);
    expect(calls).not.toHaveBeenCalled();
  });

  it("the first opening writes the column spots (the seed), never the rehearsal's long row", async () => {
    const ids = home();
    // (Spots kept before, as a Wall drawn on its own would have: one long row.)
    wall.spotsFor(MAIN, ids);
    expect(wall.pendingCreates(MAIN).length).toBe(ids.length);
    // (The columns as they are now: two rows of columns.)
    const seed = new Map(ids.map((id, i) => [id, spot((i % 3) * 280, Math.floor(i / 3) * 400)]));
    wall.forgetKept(MAIN);
    const rows = await wall.open(MAIN, seed);
    expect(rows.map((r) => [r.note_id, r.x, r.y])).toEqual(ids.map((id) => [id, seed.get(id)!.x, seed.get(id)!.y]));
    // (A Wall with note rows: forgetting does nothing any more.)
    wall.forgetKept(MAIN);
    expect(wall.itemsOf(MAIN).filter((r) => r.kind === "note").length).toBe(ids.length);
  });

  it("WallView keeps spots only while it is the Wall showing; the rehearsal mounts it unseen; the switch lets earlier spots go", () => {
    expect(view()).toMatch(/let spots = \$derived\(\(spotsWas = sameSpots\(spotsWas, wall\.spotsFor\(board, home, seed, \(id, taken, waiting\) => [^\n]*, live\)\)\)\);/);
    expect(view()).toMatch(/live = false,/);
    const app = src("/src/App.svelte");
    expect(app).toMatch(/\[WallView, \{ board: "main:work" \}\]/);
    const toWall = app.slice(app.indexOf("async function toWall("), app.indexOf("async function toColumns("));
    expect(toWall).toMatch(/if \(seed\) wall\.forgetKept\(key\);\n\s*void wall\.open\(key, seed \?\? undefined\);/);
  });
});

describe("M1–M3: the arrows' nudges", () => {
  /** A Nudges whose writes take `ms` and are recorded; `ok` false: refused. */
  function nudger(ms = 400, ok = true) {
    const writes: [number[], number, number][] = [];
    const shown = new Map<number, [number, number]>();
    const n = new Nudges(
      {
        show: (id, dx, dy) => void shown.set(id, [dx, dy]),
        write: (ids, dx, dy) => {
          writes.push([[...ids], dx, dy]);
          return new Promise((r) => setTimeout(() => r(ok), ms));
        },
      },
      450,
    );
    return { n, writes, shown };
  }

  it("M1: a nudge made while the one before is being written is written once, by itself", async () => {
    vi.useFakeTimers();
    const { n, writes, shown } = nudger();
    n.add(new Set([1]), 1, 0);
    await vi.advanceTimersByTimeAsync(460);
    // (Its write on its way: another arrow.)
    n.add(new Set([1]), 1, 0);
    expect(shown.get(1)).toEqual([2, 0]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(writes).toEqual([
      [[1], 1, 0],
      [[1], 1, 0],
    ]);
    expect(n.busy).toBe(false);
  });

  it("M2: another selection: the first's nudges move the first, the next's the next", async () => {
    vi.useFakeTimers();
    const { n, writes } = nudger(50);
    n.add(new Set([1]), 0, 1);
    n.add(new Set([2]), 0, 1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(writes).toEqual([
      [[1], 0, 1],
      [[2], 0, 1],
    ]);
  });

  it("a refused write puts its cards back; one written is drawn from its new spot", async () => {
    vi.useFakeTimers();
    const { n, shown } = nudger(10, false);
    n.add(new Set([3]), 5, 0);
    expect(shown.get(3)).toEqual([5, 0]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown.get(3)).toEqual([0, 0]);
    expect(n.offset(3)).toEqual({ x: 0, y: 0 });
  });

  it("`commit` writes what waits at once, and resolves once all is written", async () => {
    const { n, writes } = nudger(5);
    n.add(new Set([4]), 1, 0);
    n.add(new Set([4]), 1, 0);
    await n.commit();
    expect(writes).toEqual([[[4], 2, 0]]);
    expect(n.busy).toBe(false);
  });

  it("M3: Undo pressed at once undoes the nudge (written first), never the step before; Redo stays", async () => {
    await wall.settle(board);
    const r = wall.itemsOf(board).find((x) => x.kind === "note")!;
    const x0 = r.x;
    // (Step A: a drag of +100.)
    expect(await wall.move([r.id], 100, 0)).toBe(true);
    const n = new Nudges({ show: () => {}, write: (_ids, dx, dy) => wall.move([r.id], dx, dy) });
    const release = s.store.holdForUndo(() => n.commit());
    try {
      n.add(new Set([r.note_id!]), 0, 1);
      await s.store.undo();
      // (The nudge was written, then undone: A stays.)
      expect(wall.byId.get(r.id)).toMatchObject({ x: x0 + 100, y: r.y });
      const h = top();
      expect(h.past.at(-1)).toBe("Moved on the wall");
      expect(h.future.at(-1)).toBe("Moved on the wall");
      // (Redo brings the nudge back.)
      await s.store.redo();
      expect(wall.byId.get(r.id)).toMatchObject({ x: x0 + 100, y: r.y + 1 });
    } finally {
      release();
    }
  });

  it("an arrow pressed while a drop is still being written: drawn 1 px on as the drop is answered, and written from where it put the card", async () => {
    await wall.settle(board);
    const r = wall.itemsOf(board).find((x) => x.kind === "note")!;
    const { x: x0, y: y0 } = r;
    // (The drop's write answers late, after the arrows have rested.)
    const write = s.api.wallWrite;
    let answer = () => {};
    const late = new Promise<void>((go) => (answer = go));
    const slow = vi.spyOn(s.api, "wallWrite").mockImplementationOnce(async (items, links) => {
      await late;
      return write.call(s.api, items, links);
    });
    // (The card as the page draws it: at its row's spot when that changes, then `redraw`.)
    let drawn = x0;
    const n = new Nudges({
      show: (_id, dx) => void (drawn = wall.byId.get(r.id)!.x + dx),
      write: async (_ids, dx, dy) => {
        await wall.answered();
        return wall.move([r.id], dx, dy);
      },
    });
    try {
      const drop = wall.move([r.id], 40, 20, true);
      n.add(new Set([r.note_id!]), 1, 0);
      const nudged = n.commit();
      await new Promise((go) => setTimeout(go, 20));
      expect(slow).toHaveBeenCalledTimes(1);
      answer();
      expect(await drop).toBe(true);
      drawn = wall.byId.get(r.id)!.x;
      n.redraw();
      expect(drawn).toBe(x0 + 41);
      await nudged;
      expect(wall.byId.get(r.id)).toMatchObject({ x: x0 + 41, y: y0 + 20 });
      expect(drawn).toBe(x0 + 41);
      // (Nothing nudged: nothing drawn again.)
      drawn = -1;
      n.redraw();
      expect(drawn).toBe(-1);
    } finally {
      slow.mockRestore();
    }
  });

  it("a size by the keys right after a drop still being written keeps the drop (fix audit H1-1)", async () => {
    await wall.settle(board);
    const r = wall.itemsOf(board).find((x) => x.kind === "note")!;
    const { x: x0, y: y0 } = r;
    const write = s.api.wallWrite;
    let answer = () => {};
    const late = new Promise<void>((go) => (answer = go));
    const slow = vi.spyOn(s.api, "wallWrite").mockImplementationOnce(async (items, links) => {
      await late;
      return write.call(s.api, items, links);
    });
    try {
      const drop = wall.move([r.id], 40, 20, true);
      const size = (async () => {
        await wall.answered();
        return wall.resize(r.id, { w: 300 });
      })();
      setTimeout(answer, 20);
      expect(await drop).toBe(true);
      expect(await size).toBe(true);
      expect(wall.byId.get(r.id)).toMatchObject({ x: x0 + 40, y: y0 + 20, w: 300 });
    } finally {
      slow.mockRestore();
    }
    const v = view();
    const keys = v.slice(v.indexOf("const keySizes = new KeySizes"), v.indexOf("function sizeRules("));
    expect(keys).toMatch(/await rowsOfThings\(\[id\]\);[\s\S]*await wall\.answered\(\);\n\s*const r = [\s\S]*await wall\.resize\(/);
  });

  it("a drop or a size that can't be saved is put back where it was (fix audit H1-2)", () => {
    const v = view();
    const of = (from: string, to: string) => v.slice(v.indexOf(from), v.indexOf(to));
    expect(of("function grab(", "function widthGrab(")).toMatch(/ok = await writing\.catch\(\(\) => false\);/);
    expect(of("function widthGrab(", "function boxGrab(")).toMatch(/ok = await wall\.resize\([^;]*\.catch\(\(\) => false\);/);
    expect(of("function boxGrab(", "function cornerGrab(")).toMatch(/await wall\.resize\(id, want\)\.catch\(\(\) => false\)/);
  });

  it("the Wall: what waits is drawn again once a drop or a size lands, and is written after what was sent before it", () => {
    const v = view();
    expect(v).toMatch(/async function keepNudged\(\) \{\n\s*if \(!nudges\.busy\) return;\n\s*await tick\(\);\n\s*nudges\.redraw\(\);/);
    // (The drop's once its own shift is let go, or it would be drawn carried twice.)
    const drop = v.slice(v.indexOf("function grab("), v.indexOf("function widthGrab("));
    expect(drop).toMatch(/if \(shift\?\.ids === moving\) shift = null;[\s\S]*if \(ok\) await keepNudged\(\);/);
    for (const [from, to] of [["function widthGrab(", "function boxGrab("], ["function boxGrab(", "function cornerGrab("], ["function cornerGrab(", "function turnGrab("]]) {
      const gesture = v.slice(v.indexOf(from), v.indexOf(to));
      expect(gesture.length, from).toBeGreaterThan(500);
      expect(gesture, from).toMatch(/await keepNudged\(\);/);
    }
    const hands = v.slice(v.indexOf("const nudges = new Nudges"), v.indexOf("drawn: () => tick()"));
    expect(hands).toMatch(/const list = await rowsOfThings\(ids\);[\s\S]*await wall\.answered\(\);\n\s*const ok = await wall\.move\(list, dx, dy\);/);
    // (A drop that rounds to no move (half a pixel up or left) is put back, never left off its row.)
    expect(v).toMatch(/\} else if \(!cancel && \(Math\.round\(dx\) \|\| Math\.round\(dy\)\)\) \{/);
  });

  it("the Wall: nudges through `Nudges`, written first by a drag, a width gesture, another selection, an Undo, the end", () => {
    const v = view();
    // (W2a: a zone in the selection carries what it holds: `withHeld`.)
    expect(v).toMatch(/burst = heldBurst\(burst, selected, nudges\.pending, withHeld\);\n\s*nudges\.add\(burst\.ids, dx, dy\)/);
    // (W5: the keys' sizes, `keySizes`, written first the same way.)
    expect(v).toMatch(/store\.holdForUndo\(async \(\) => void \(await Promise\.all\(\[nudges\.commit\(\), keySizes\.commit\(\)\]\)\)\)/);
    expect(v).toMatch(/\/\/ \(Another selection: the nudges of the one before are written now[^\n]*\n\s*\$effect\(\(\) => \{\n\s*void selected;\n\s*untrack\(\(\) => \{\n\s*if \(nudges\.busy\) void nudges\.commit\(\);\n\s*if \(keySizes\.pending\) void keySizes\.commit\(\);/);
    const grab = v.slice(v.indexOf("function grab("), v.indexOf("function widthGrab("));
    expect(grab).toMatch(/void nudges\.commit\(\);/);
    expect(grab).toMatch(/await nudges\.commit\(\);\n\s*return wall\.move/);
    const width = v.slice(v.indexOf("function widthGrab("), v.indexOf("const nudges = new Nudges"));
    expect(width).toMatch(/void nudges\.commit\(\);/);
    expect(width).toMatch(/await nudges\.commit\(\);/);
    expect(v).toMatch(/if \(nudges\.busy\) void nudges\.commit\(\);/);
    // (The store writes what waits before either looks at the history.)
    const store = (import.meta.glob<string>("/src/lib/store.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/store.svelte.ts"] ?? "").replace(/\r\n/g, "\n");
    for (const w of ["undo", "redo"]) expect(store).toMatch(new RegExp(`async ${w}\\(\\) \\{\\n(?:\\s*//.*\\n)*\\s*if \\(this\\.carrying\\) return;\\n\\s*await this\\.writeUnwritten\\(\\);\\n\\s*await this\\.settleWrites\\(\\);`));
  });
});

describe("M4: the top's fade", () => {
  it("no mask over the cards; a band of the look over the stage's top instead", () => {
    const v = view();
    const css = v.slice(v.indexOf("<style>"));
    expect(css).not.toMatch(/mask-image/);
    expect(v).toMatch(/<WallTopFade base=\{paperBase\} width=\{stageW\} on=\{live\} \/>/);
    // (Above the cards, under the lasso, the menus and the dock.)
    const at = (x: string) => v.indexOf(x);
    expect(at("<WallTopFade")).toBeGreaterThan(at('<div class="cards"'));
    expect(at("<WallTopFade")).toBeLessThan(at("{#if lasso}"));
    const band = src("/src/components/wall/WallTopFade.svelte");
    expect(band).toMatch(/height: 24px;/);
    expect(band).toMatch(/pointer-events: none;/);
    expect(band).toMatch(/mask-image: linear-gradient\(to bottom, #000,[^;]*transparent 24px\);/);
    // (A texture lined up with the look's own corner, never the pan's.)
    expect(band).toMatch(/url\(\$\{tile\.url\}\) \$\{base\.x\}px \$\{base\.y\}px/);
  });
});

describe("M5: a note made on the Wall", () => {
  it("comes in whole in view and glows there: the camera never moves to it", () => {
    const v = view();
    const place = v.slice(v.indexOf("async function placeNote("), v.indexOf("function newNote("));
    // (Asked for in view: kept whole in view, glowing there. N's, found in free room: left there,
    // the view going to it only when it is out of view.)
    expect(place).toMatch(/const asked = !found && onStage\(\{ x: spot\.x \+ TITLE_AT\.x, y: spot\.y \+ TITLE_AT\.y \}\);/);
    expect(place).toMatch(/const at = asked \? inView\(\{ \.\.\.spot, h: NEW_H \}, roomInView\(\)\) : spot;/);
    expect(place).toMatch(/store\.glow = \{ id, at: Date\.now\(\), stay: asked \|\| wholly\(\{ \.\.\.spot, h: NEW_H \}\) \};/);
    // (One arriving while it shows: in the view's middle, glowing there too when it is in view.)
    expect(v).toMatch(/const a = arrivals\(known, list, \(id\) => !!wall\.noteRow\(board, id\), \(id\) => spots\.get\(id\), wholly, NEW_H, store\.glow\?\.id \?\? null\);\s*if \(!a\.fresh\.length\) return;\s*if \(a\.glow\) store\.glow = \{ \.\.\.a\.glow, at: Date\.now\(\) \};/);
    // (The Wall's jump to a note not drawn, and the card's own reveal, skip it.)
    expect(v).toMatch(/if \(!g\.stay && spots\.has\(g\.id\)/);
    expect(src("/src/components/NoteCard.svelte")).toMatch(/if \(!g\.stay\) \{\n\s*if \(row && [^\n]*show\(row, "center", behavior\);\n\s*else show\(cardEl, "center", behavior\);/);
  });
});

describe("M6, L3, L8, L9: a card's drag and a width gesture", () => {
  it("pan at the stage's edges (armed once away from them), the cards carried through the world", () => {
    const v = view();
    const grab = v.slice(v.indexOf("function grab("), v.indexOf("function widthGrab("));
    expect(grab).toMatch(/const p = pan \? edgePan\(at, r0\)/);
    expect(grab).toMatch(/moveTo\(panBy\(cam, p\.x, p\.y\)\)/);
    expect(grab).toMatch(/let dx = w\.x - from\.x;/);
    expect(grab).toMatch(/requestAnimationFrame\(\(t\) => frame\(true, t\)\)/);
    const width = v.slice(v.indexOf("function widthGrab("), v.indexOf("const nudges = new Nudges"));
    expect(width).toMatch(/edgePan\(\{ x: px, y: py \}, r0\)\.x/);
    expect(width).toMatch(/moveTo\(panBy\(cam, p, 0\)\)/);
    // (The cards carried are kept drawn wherever their spots are.)
    expect(v).toMatch(/\.\.\.noteKeys\(shift\?\.ids \?\? \[\]\)\.filter\(\(id\) => shownIds\.has\(id\)\)/);
  });
  it("Esc calls either off (the cards back, no step)", () => {
    const v = view();
    expect(v).toMatch(/const stopEsc = escCalls\(\(\) => void end\(null, true\)\);/);
    expect(v).toMatch(/const stopEsc = escCalls\(\(\) => void end\(true\)\);/);
    expect(v).toMatch(/if \(ev\.key !== "Escape"\) return;\n\s*ev\.preventDefault\(\);\n\s*ev\.stopPropagation\(\);/);
  });
  it("a width handle snaps (Alt: free) and shows its guide; the outline of a card held goes", () => {
    const v = view();
    expect(v).toMatch(/snapWidth\(b0, side, xAt\(\) - from, others\.boxes, alt \? 0 : SNAP_PX \/ cam\.zoom, bounds\)/);
    expect(v).toMatch(/\.world :global\(\.slot\.lifting \.sel\) \{\n\s*visibility: hidden;/);
  });
});

describe("M7: the older fixes and the far form's moment", () => {
  it("a Board made under its Wall puts its hands aside for the way back (the Wall's stay on the page)", () => {
    const b = src("/src/components/Board.svelte");
    expect(b).toMatch(/if \(untrack\(\(\) => wallUi\.on\)\) wallUi\.columns = hands;\n\s*else store\.board = hands;/);
    expect(b).toMatch(/if \(wallUi\.columns === hands\) wallUi\.columns = back;/);
  });
  it("a board away under its Wall takes no right-click: neither its notes' nor its lines'", () => {
    expect(src("/src/components/Board.svelte")).toMatch(/if \(!byId\.has\(id\) \|\| carrying \|\| boardEl\?\.closest\("\.board-place\[data-away\]"\)\) return;/);
    expect(src("/src/components/ItemRow.svelte")).toMatch(/if \(!rowEl \|\| isOff\(rowEl\) \|\| rowEl\.closest\("\[data-away\]"\) \|\| !askedHere\(rowEl\)\) return;/);
  });
  it("near or far is decided only as a gesture settles (and once the glide in has landed), never mid-gesture", () => {
    const v = view();
    const calls = [...v.matchAll(/decideFar\(([^)]*)\)/g)].map((m) => m[0]);
    // (The rest timer's call, its definition, the glide's landing.)
    expect(calls).toEqual(["decideFar()", "decideFar()", "decideFar()"]);
    const stir = v.slice(v.indexOf("function stir()"), v.indexOf("let saveTimer"));
    // (Then the pictures held while it went on: W4b.)
    expect(stir).toMatch(/restTimer = setTimeout\(\(\) => \{[\s\S]*decideFar\(\);\n\s*kickPics\(\);\n\s*\}, REST_MS\);/);
    // (`far` itself is set nowhere else.)
    expect([...v.matchAll(/\n\s*far = /g)].map((m) => m[0].trim())).toEqual(["far ="]);
  });
});

describe("L1: a fresh note on the Wall taken away again", () => {
  it("writes nothing of the board's columns: no board_steps, no order", async () => {
    await s.store.goToPlace(Number(board));
    const hands: BoardHands = {
      wall: true,
      point: () => null,
      around: () => ({ above: null, below: null }),
      place: async (id, at) => void (await wall.place(board, id, { ...noteAt(at), w: NOTE_W, h: 0, rotation: 0 })),
    };
    s.store.board = hands;
    const n = await s.store.fromTemplate(null, "", { at: { x: 4000, y: 4000 }, fresh: true });
    await vi.waitFor(() => expect(wall.noteRow(board, n.id)).toBeTruthy());
    const set = vi.spyOn(s.api, "setSetting");
    const order = vi.spyOn(s.api, "reorderNotes");
    expect(await s.store.dropNew(n.id)).toBe(true);
    expect(set.mock.calls.map((c) => c[0])).not.toContain("board_steps");
    expect(order).not.toHaveBeenCalled();
    expect(s.store.notes.some((x) => x.id === n.id)).toBe(false);
  });
});

describe("L2: Esc held down", () => {
  it("never walks on to the columns; a press of its own does", () => {
    const key = (k: Partial<KeyboardEvent>) => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...k }) as KeyboardEvent;
    wallUi.hands = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: () => false, selected: () => 0, deselect: () => false, newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), threadOff: () => false, rightPress: () => {}, remove: () => false, edit: () => false, paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: async () => {} };
    wallUi.on = board;
    const pick = vi.fn();
    wallUi.pick = pick;
    expect(wallKey(key({ key: "Escape", repeat: true }))).toBe(true);
    expect(pick).not.toHaveBeenCalled();
    expect(wallKey(key({ key: "Escape" }))).toBe(true);
    expect(pick).toHaveBeenCalledWith("columns");
  });
});

describe("L5, L6, L7, L11, O1: the cards' looks", () => {
  it("the outline follows the card's corner; the edge band is 6 px on screen", () => {
    // (A note's outline takes the card's corner: WallSelection's `radius`, var(--r-lg) unless told.)
    expect(src("/src/components/wall/WallSelection.svelte")).toMatch(/radius = "var\(--r-lg\)"/);
    expect(src("/src/components/wall/WallSelection.svelte")).toMatch(/border-radius: var\(--rad\);/);
    const note = src("/src/components/wall/WallNote.svelte");
    expect(note).toMatch(/inset: calc\(-1 \* var\(--edge, 6px\)\);/);
    expect(note).toMatch(/style:--edge="\{edge\}px"/);
    expect(view()).toMatch(/edgePx = edgeBand\(cam\.zoom\);/);
  });
  it("a far card's menu has no “Save as a picture”", () => {
    expect(view()).toMatch(/<NoteMenu note=\{n\} [^\n]*picture=\{false\}/);
    // (And the note asleep under it opens no menu of its own over that one.)
    expect(view()).toMatch(/menuOpen=\{menuFor === id && !isFar\(id\)\}/);
    expect(src("/src/components/NoteMenu.svelte")).toMatch(/\{#if canPicture\}\n\s*<button class="item" onclick=\{picture\}/);
  });
  it("the far title: balanced on two lines, one with “…” at 25 % and under, a map with the title on hover under 20 %", () => {
    const note = src("/src/components/wall/WallNote.svelte");
    expect(note).toMatch(/text-wrap: balance;/);
    expect(note).toMatch(/\.far\.one \.title \{\n\s*display: block;\n\s*white-space: nowrap;\n\s*text-overflow: ellipsis;/);
    // (W4: a visitor's board in its tip too; its fix round: wallFar `farNoteLabel`, map only.)
    expect(note).toMatch(/farNoteLabel\(noteTitle\(note\), woke, from, farRows === 0\)/);
    expect(note).toMatch(/title=\{farName\.tip\}/);
    expect(note).toMatch(/\{#if farRows > 0\}<h3 class="title">/);
    expect(note).toMatch(/contain: layout paint style;/);
  });
});
