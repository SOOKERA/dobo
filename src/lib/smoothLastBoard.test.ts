// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board's last smoothness fix round: a big note's height never frozen at its slicing guess
// (H1: never far while slicing, a better spacer, what is in sight kept still, a jump aimed
// again), glides given a new place in place (M1), far notes drawn back only at the view's edge and
// marked at a note size change, then drawn again where stale (M2, looks), a tall note carried
// passing the next one after a short way (M3), the far set worked out without writing state (L4),
// the start-up's note in sight waiting for the slide (L3), the board's sight left alone while it
// waits under the Calendar (calendar M2).
import { afterEach, describe, expect, it, vi } from "vitest";
import { arrange, moveTo, type Step } from "./arrange";
import { anchorShift, centredScroll, type Placed } from "./boardAnchor";
import { FAR_NEAR, farNotes, paced, type FarAsk } from "./boardFar";
import { UNIT_GUESS, unitHeight } from "./noteSlices";

const SRC = import.meta.glob<string>(["/src/components/Board.svelte", "/src/components/NoteCard.svelte"], { query: "?raw", import: "default", eager: true });
const strip = (s: string) => s.slice(0, s.indexOf("</script>")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const board = strip(SRC["/src/components/Board.svelte"]);
const card = strip(SRC["/src/components/NoteCard.svelte"]);
const cardAll = SRC["/src/components/NoteCard.svelte"];

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("H1: a big note's spacer and the far rule", () => {
  it("guesses a waiting line from the middle row made, never the mean (a few tall rows) nor the spacer", () => {
    // Twenty rows made: most 30 px, three tall ones (steps, a date, pictures).
    const rows = [...Array.from({ length: 17 }, () => ({ h: 30, units: 1 })), { h: 300, units: 1 }, { h: 180, units: 1 }, { h: 90, units: 3 }];
    expect(unitHeight(rows, 80, 900)).toBe(30);
    // A row with steps counts per row it shows.
    expect(unitHeight([{ h: 90, units: 3 }], 10, 100)).toBe(30);
    // Nothing made: the usual row.
    expect(unitHeight([], 10, 100)).toBe(UNIT_GUESS);
  });

  it("takes the note's own last height when the board saw it whole (less what is made)", () => {
    // Seen whole at 3 412; 1 200 made: the 2 212 left over the 100 lines waiting.
    expect(unitHeight([{ h: 30, units: 1 }], 100, 1200, 3412)).toBeCloseTo(22.12, 2);
    // A last height that is no more than what is made: the rows' own guess.
    expect(unitHeight([{ h: 30, units: 1 }], 100, 1200, 1000)).toBe(30);
  });

  it("is never given `far` while its lines are still coming, nor kept as its own height", () => {
    expect(board).toMatch(/measured: \(id\) => h\[id\] != null && !slicing\.has\(id\)/);
    expect(board.match(/if \(!slicing\.has\(id\)\) lastHeights\.set\(id, h\)/g)).toHaveLength(3);
    expect(board).not.toMatch(/^\s*lastHeights\.set\(id, h\);/m);
    expect(SRC["/src/components/Board.svelte"]).toMatch(/onSlicing=\{\(on\) => sliced\(id, on\)\}/);
    // NoteCard: slicing from its first slice, whole a frame after its last lines (laid out and
    // measured by then), and never left "slicing" when it goes.
    expect(card).toMatch(/slicing = true;\s*onSlicing\?\.\(true\);/);
    expect(card).toMatch(/else frame = requestAnimationFrame\(\(\) => \(\(slicing = false\), onSlicing\?\.\(false\)\)\);/);
    expect(card).toMatch(/if \(slicing\) untrack\(\(\) => onSlicing\?\.\(false\)\);/);
    // The spacer: rows' own heights, the spacer left out; the board's last height when known.
    expect(card).toMatch(/unitH = unitHeight\(rows, waitUnits, cardEl\.offsetHeight - \(waitEl\?\.offsetHeight \?\? 0\), lastHeights\.get\(note\.id\)\);/);
    expect(cardAll).toMatch(/style:height="\{waitUnits \* unitH\}px"/);
  });

  it("never holds the columns from a height that is part guess (a note still slicing)", () => {
    expect(board).toMatch(/if \(saved \|\| working \|\| held \|\| slicing\.size \|\| document\.fonts/);
  });

  it("a slicing note is not far, however far below; once whole and measured it may be", () => {
    const pos = new Map([1, 2, 3].map((id, i) => [id, { y: i * 3000 }]));
    const base: FarAsk = { pos, was: null, bottom: 900, screen: 900, prev: new Set(), measured: () => true, keep: () => false };
    const slicing = new Set([2]);
    expect([...farNotes({ ...base, measured: (id) => !slicing.has(id) })]).toEqual([3]);
    slicing.clear();
    expect([...farNotes({ ...base, measured: (id) => !slicing.has(id) })]).toEqual([2, 3]);
  });
});

/** One column of notes, 18 apart. */
function column(hs: number[]): Map<number, Placed> {
  const m = new Map<number, Placed>();
  let y = 0;
  hs.forEach((h, i) => {
    m.set(i + 1, { x: 0, y, h });
    y += h + 18;
  });
  return m;
}

describe("H1: what is in sight stays still when notes above it change height", () => {
  const still = () => true;
  it("takes the change of a note wholly above the view into the scroll", () => {
    const was = column([400, 400, 300, 300]);
    const now = column([900, 400, 300, 300]);
    // View 900–1300: notes 3 (836) and 4 (1154) in sight.
    expect(anchorShift({ was, now, top: 900, bottom: 1300, still })).toBe(500);
  });

  it("leaves a change in sight to its own motion (a user's fold, a line added), unless only a guess gave way", () => {
    const was = column([400, 400, 300, 300]);
    const now = column([400, 400, 600, 300]);
    expect(anchorShift({ was, now, top: 900, bottom: 1300, still })).toBe(0);
    // Its box a guess till now (drawn at last), its top above the view: the next one stays.
    const now2 = column([900, 400, 600, 300]);
    expect(anchorShift({ was, now: now2, top: 900, bottom: 1300, still, guessed: (id) => id === 1 || id === 3 })).toBe(800);
  });

  it("anchors on the first note whose top shows, else the one across the top", () => {
    const was = column([400, 400, 300, 300]);
    // Note 3 (836–1136) across the top of 900–1300, note 4 (1154) shows: 4 is the anchor.
    const now = column([500, 400, 350, 300]);
    expect(anchorShift({ was, now, top: 900, bottom: 1300, still, guessed: (id) => id === 3 })).toBe(150);
    // Only note 3 in sight (950–1100): it is the anchor.
    expect(anchorShift({ was, now: column([500, 400, 300, 300]), top: 950, bottom: 1100, still })).toBe(100);
  });

  it("does nothing for notes changing below the view, coming, going, changing columns, gliding, or moving apart", () => {
    const was = column([400, 400, 300, 300]);
    expect(anchorShift({ was, now: column([400, 400, 300, 900]), top: 0, bottom: 800, still })).toBe(0);
    expect(anchorShift({ was, now: column([900, 400, 300]), top: 900, bottom: 1300, still })).toBe(0);
    const moved = new Map(column([900, 400, 300, 300]));
    moved.set(4, { ...moved.get(4)!, x: 268 });
    expect(anchorShift({ was, now: moved, top: 900, bottom: 1300, still })).toBe(0);
    expect(anchorShift({ was, now: column([900, 400, 300, 300]), top: 900, bottom: 1300, still: (id) => id !== 4 })).toBe(0);
    // Two columns, only one of them pushed: no single scroll keeps both still.
    const two = new Map([...column([400, 600]), [11, { x: 268, y: 0, h: 1400 }]]);
    const two2 = new Map([...column([700, 600]), [11, { x: 268, y: 0, h: 1400 }]]);
    expect(anchorShift({ was: two, now: two2, top: 500, bottom: 900, still })).toBe(0);
  });

  it("keeps every note in sight where it is seen, on random boards (one column, notes above changing)", () => {
    let checked = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const r = rand(seed);
      const hs = Array.from({ length: 3 + Math.floor(r() * 20) }, () => Math.round(60 + r() * (r() < 0.3 ? 4000 : 400)));
      const was = column(hs);
      const total = [...was.values()].reduce((m, p) => Math.max(m, p.y + p.h), 0);
      const top = r() * total;
      const bottom = top + 300 + r() * 900;
      // Some notes wholly above the view change height (their guesses giving way).
      const hs2 = hs.map((h, i) => (was.get(i + 1)!.y + h <= top && r() < 0.5 ? Math.max(40, h + Math.round((r() - 0.4) * 2000)) : h));
      const now = column(hs2);
      const d = anchorShift({ was, now, top, bottom, still });
      for (const [id, w] of was) {
        if (w.y >= bottom || w.y + w.h <= top) continue;
        // Seen at (its place − the view's top): the same after, the view moved by d.
        expect(now.get(id)!.y - (top + d), `seed ${seed}, note ${id}`).toBeCloseTo(w.y - top, 6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it("aims a jump again where scrollIntoView's centre would put it, within the scroll", () => {
    // A 200 high note at 1 000 on a board 50 down its scroll, 600 of room, 30 of top padding.
    expect(centredScroll({ boardTop: 50, y: 1000, h: 200, room: 600, padTop: 30, max: 5000 })).toBe(1150 - 30 - 285);
    expect(centredScroll({ boardTop: 50, y: 10, h: 20, room: 600, padTop: 30, max: 5000 })).toBe(0);
    expect(centredScroll({ boardTop: 50, y: 9000, h: 20, room: 600, padTop: 30, max: 5000 })).toBe(5000);
  });

  it("is wired in the placing rounds: the scroll and the snapshot moved together, no glide in that round", () => {
    expect(board).toMatch(/const top = \(scroller\.scrollTop - s\.off\) \/ z;/);
    expect(board).toMatch(/for \(const \[id, p\] of snap\) snap\.set\(id, \{ x: p\.x, y: p\.y \+ d \}\);/);
    expect(board).toMatch(/if \(shift && scroller\) scroller\.scrollTop \+= shift \* z;/);
    expect(board).toMatch(/if \(shift\) \{\s*stopSlot\(id, true\);\s*continue;\s*\}/);
    // The jump aimed again: only while it is fresh and the user hasn't scrolled, pressed or typed.
    expect(board).toMatch(/Date\.now\(\) - g\.at > AIM_MS \|\| touchedAt > g\.at/);
    expect(board).toMatch(/el\.scrollTo\(\{ top, behavior: reduce\.matches \? "auto" : "smooth" \}\)/);
  });
});

describe("M1: a glide given a new place in place", () => {
  it("goes on as it is when its place is the same (or out of sight, from and to), and changes its keyframes (never cancelled) when it isn't", () => {
    expect(board).toMatch(/if \(\(Math\.abs\(end\.x - to\.x\) < 0\.5 && Math\.abs\(end\.y - to\.y\) < 0\.5\) \|\| \(unseen\(end\.y, to\.h\) && unseen\(to\.y, to\.h\)\)\) \{\s*if \(reflow\) k\+\+;\s*continue;/);
    // (Out of sight from the scroll as last seen, never read in the placing round.)
    // (The page beside making room: from where that scroll was put, `heldPut`.)
    expect(board).toMatch(/const viewTop = scroller && sNow \? \(topNow! - sNow\.off\) \/ z \+ shift - 40 : -Infinity;/);
    expect(board).toMatch(/if \(!going\) stopSlot\(id\);/);
    expect(board).toMatch(/eff\.setKeyframes\(frames\);/);
    expect(board).toMatch(/if \(going\) regoal\(id, going, frames, timing, track, !wait\);/);
    // (Still waiting its turn in a reflow: it keeps its turn and the place it leaves from.)
    expect(board).toMatch(/const wait = going\?\.waiting \? going\.track\[0\] : null;/);
  });
});

describe("M2 and looks: far notes drawn back at the view's edge only; stale ones drawn again in calm moments", () => {
  const pos = new Map([1, 2, 3, 4, 5, 6].map((id, i) => [id, { y: i * 418 }]));
  const ask = (o: Partial<FarAsk> = {}): FarAsk => ({ pos, was: null, bottom: 500, screen: 500, prev: new Set(), measured: () => true, keep: () => false, ...o });

  it("draws at once only what is about to show; the rest one per calm moment", () => {
    expect(FAR_NEAR).toBeLessThanOrEqual(0.15);
    // Coming back: 3 (836) and 4 (1254) both within 1.5 screens; only one within the edge.
    const out = paced(new Set([3, 4, 5]), new Set([5]), pos, 500 + 500 * FAR_NEAR + 300, 0, () => false);
    expect([...out].sort()).toEqual([4, 5]);
  });

  it("a stale one (drawn last at another note size, with other lines, in another language) comes back to be measured anew", () => {
    expect([...farNotes(ask({ prev: new Set([5, 6]), stale: (id) => id === 5 }))]).toEqual([6]);
    expect(board).toMatch(/const edited = \(d: Drawn, now: Drawn\) => d\.n !== now\.n \|\| d\.items !== now\.items \|\| d\.pics !== now\.pics;/);
    expect(board).toMatch(/edited\(d, now\) \|\| d\.z !== now\.z \|\| d\.lang !== now\.lang \|\| d\.w !== now\.w;/);
    // (Undrawn in the very update that changes its width or its words: its box is what it was before.)
    expect(board).toMatch(/const thenOf = lastOf \?\? nowOf;\s*lastOf = nowOf;\s*for \(const id of p\.ids\) if \(!was\.has\(id\)\) farDrawn\.set\(id, thenOf\(id\)\);/);
    // Kept drawn until it is laid out and measured, two frames on.
    expect(board).toMatch(/requestAnimationFrame\(\(\) =>\s*requestAnimationFrame\(\(\) => \{/);
    // (Only stale ones left: a calm moment really.)
    expect(board).toMatch(/timeout: left === 2 \? 1500 : 150/);
    expect(board).toMatch(/const settle = left === 2 \? setTimeout\(ask, STALE_WAIT\) : \(ask\(\), null\);/);
    expect(board).toMatch(/const STALE_WAIT = 1000;/);
  });
});

describe("M3: a tall note carried passes the next one after a short way", () => {
  const CAP = 120;
  it("with two big notes, 260 px down is enough, and the way back is over the next one's head", () => {
    const ids = [1, 2];
    const h = new Map([[1, 4796], [2, 3412]]);
    const a = arrange({ ids, wide: () => false, height: (id) => h.get(id)!, cols: 1, colW: 300, gap: 18 });
    const cy = (top: number) => top + Math.min(4796 / 2, CAP);
    // 200 down: still first. 270 down: after 2.
    expect(moveTo(a.seq, a.pos, 1, 0, cy(200), 300, 18, false, CAP).map((s) => s.id)).toEqual([1, 2]);
    expect(moveTo(a.seq, a.pos, 1, 0, cy(270), 300, 18, false, CAP).map((s) => s.id)).toEqual([2, 1]);
    // Before: the pointer had to go ~4 100 px.
    expect(moveTo(a.seq, a.pos, 1, 0, 270 + 4796 / 2, 300, 18, false).map((s) => s.id)).toEqual([1, 2]);
    // Now after 2 (2 at 0, 1 at 3 430): back first only with the card's top over 2's head.
    const b = arrange({ ids, wide: () => false, height: (id) => h.get(id)!, cols: 1, colW: 300, gap: 18, saved: [{ id: 2, c: 0 }, { id: 1, c: 0 }] });
    expect(moveTo(b.seq, b.pos, 1, 0, cy(260), 300, 18, false, CAP).map((s) => s.id)).toEqual([2, 1]);
    expect(moveTo(b.seq, b.pos, 1, 0, cy(-1), 300, 18, false, CAP).map((s) => s.id)).toEqual([1, 2]);
  });

  it("is today's rule exactly for notes up to 2 × CAP tall (random boards and drags)", () => {
    let checked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = rand(seed);
      const n = 2 + Math.floor(r() * 12);
      const ids = Array.from({ length: n }, (_, i) => i + 1);
      const cols = 1 + Math.floor(r() * 3);
      const hs = new Map(ids.map((id) => [id, Math.round(40 + r() * (2 * CAP - 40))]));
      const wide = new Set(cols >= 2 ? ids.filter(() => r() < 0.15) : []);
      const a = arrange({ ids, wide: (id) => wide.has(id), height: (id) => hs.get(id)!, cols, colW: 250, gap: 18 });
      for (let k = 0; k < 6; k++) {
        const id = ids[Math.floor(r() * n)];
        const c = Math.floor(r() * Math.max(1, cols - (wide.has(id) ? 1 : 0)));
        const cy = r() * a.height + hs.get(id)! / 2;
        const old: Step[] = moveTo(a.seq, a.pos, id, c, cy, 250, 18, wide.has(id));
        expect(moveTo(a.seq, a.pos, id, c, cy, 250, 18, wide.has(id), CAP)).toEqual(old);
        checked++;
      }
    }
    expect(checked).toBe(1800);
    expect(board).toMatch(/moveTo\(layout\.seq, layout\.pos, id, c, drag\.y \+ Math\.min\(box\.h \/ 2, CARRY_CAP\), colW, GAP, wide, CARRY_CAP\)/);
    expect(board).toMatch(/const CARRY_CAP = 120;/);
  });
});

describe("still over 50 ms: the drop never looks at the page", () => {
  it("takes the carried, dropped or going card from where the carry put it, a glide just over from where it was put", () => {
    expect(board).toMatch(/id === wasCarried && carryEnd\?\.id === id \? carryEnd : null;/);
    expect(board.match(/carryEnd = \{ id, x: drag\.x, y: drag\.y \};/g)).toHaveLength(2);
    expect(board).toMatch(/if \(a\.playState !== "finished" \|\| a\.effect\?\.getTiming\(\)\.fill === "forwards"\) return true;/);
    // (The scroller's place read only when a note's height changed.)
    expect(board).toMatch(/\[\.\.\.was\]\.some\(\(\[id, w\]\) => Math\.abs\(\(l\.pos\.get\(id\)\?\.h \?\? w\.h\) - w\.h\) > 0\.5\);/);
  });
});

describe("L4, L3 and the Calendar's M2", () => {
  it("works the far set out without writing the board's state (its bookkeeping in an effect)", () => {
    const body = board.slice(board.indexOf("let farPlan = $derived.by("), board.indexOf("let far = $derived(farPlan.ids);"));
    expect(body.length).toBeGreaterThan(200);
    for (const v of ["farNow", "farWas", "farLayout", "drawTurnSeen", "lastOf", "refreshing"]) expect(body, v).not.toMatch(new RegExp(`\\b${v}\\s*=[^=]`));
    expect(board).toMatch(/\$effect\.pre\(\(\) => \{\s*const p = farPlan;/);
  });

  it("the start-up's note in sight makes its lines once the window has slid in (or the board is scrolled)", () => {
    expect(card).toMatch(/if \(store\.boardSettled\) return more\(\);/);
    expect(card).toMatch(/const cap = setTimeout\(go, START_WAIT\);/);
    expect(card).toMatch(/scroll\?\.addEventListener\("wheel", go, \{ passive: true \}\);/);
  });

  it("never reads the board's sight while it waits under the Calendar, nor takes the Calendar's scroll for it", () => {
    expect(board).toMatch(/function readSight\(\) \{\s*if \(!scroller \|\| !boardEl\?\.isConnected\) return;\s*if \(boardEl\.closest\("\.board-place\[data-away\]"\)\) return;/);
    expect(board).toMatch(/const onScroll = \(\) => \(boardEl\?\.closest\("\.board-place\[data-away\]"\) \? undefined :/);
  });
});

describe("M2 (the store's noteById): the board's lists the same through a fold, a paper, a colour, done last", () => {
  afterEach(() => vi.useRealTimers());
  async function start() {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 14, 10, 30));
    const { testStore } = await import("./testStore");
    const s = await testStore("?boards=sample&calendar=sample");
    await s.store.setView("all");
    return s.store;
  }

  it("keeps spaceNotes, visibleNotes, boardNotes and stripNotes; noteById has the note as it is", async () => {
    const store = await start();
    const n = store.boardNotes.map((x) => store.noteById(x.id)!).find((x) => !x.folded)!;
    const was = { space: store.spaceNotes, visible: store.visibleNotes, board: store.boardNotes, strip: store.stripNotes, inboxIds: store.inboxIds };
    await store.setFolded(n, true);
    expect(store.spaceNotes, "fold").toBe(was.space);
    await store.setPaper(store.noteById(n.id)!, "grid");
    expect(store.spaceNotes, "paper").toBe(was.space);
    await store.setColour(store.noteById(n.id)!, n.palette, n.color === "sage" ? "rose" : "sage");
    await store.setDoneLast(store.noteById(n.id)!, true);
    expect(store.spaceNotes).toBe(was.space);
    // (The others are worked out from it and from sets kept the same (the Inbox ids, the place
    // open): in the app they don't run again. In Node a `$derived` runs again at each read, so
    // here they are checked to hold the same notes.)
    expect(store.inboxIds).toBe(was.inboxIds);
    for (const k of ["visible", "board", "strip"] as const) {
      const now = { visible: store.visibleNotes, board: store.boardNotes, strip: store.stripNotes }[k];
      expect(now.length, k).toBe(was[k].length);
      now.forEach((x, i) => expect(x, k).toBe(was[k][i]));
    }
    expect(store.noteById(n.id)).toMatchObject({ folded: true, paper: "grid", done_last: true });
    expect(store.noteById(n.id)).toBe(store.notes.find((x) => x.id === n.id));
    // Undo all four: still the same lists, the note as it was.
    for (let i = 0; i < 4; i++) await store.undo();
    expect(store.spaceNotes).toBe(was.space);
    expect(store.noteById(n.id)).toMatchObject({ folded: n.folded, paper: n.paper, color: n.color });
  });

  it("gives new lists for what they hold a note for: a rename, wide, the order, archived", async () => {
    const store = await start();
    const n = store.noteById(store.boardNotes[1].id)!;
    let was = store.boardNotes;
    await store.rename(n, "Renamed note");
    expect(store.boardNotes).not.toBe(was);
    expect(store.boardNotes.find((x) => x.id === n.id)!.title).toBe("Renamed note");
    was = store.boardNotes;
    await store.setWide(store.noteById(n.id)!, !n.wide);
    expect(store.boardNotes).not.toBe(was);
    expect(store.boardNotes.find((x) => x.id === n.id)!.wide).toBe(!n.wide);
    // Every list note holds the fields the list is for as the note has them now.
    for (const x of store.spaceNotes) for (const k of ["id", "title", "space", "sort", "archived", "wide", "board_id"] as const) expect(x[k] ?? null, `${x.id}.${k}`).toEqual(store.noteById(x.id)![k] ?? null);
  });

  it("its readers take a card's own fields from noteById: the board's cards, the far notes' check, Peek's colours, the strip's done last", () => {
    expect(SRC["/src/components/Board.svelte"]).toMatch(/\{@const note = byId\.has\(id\) \? noteOf\(id\) : undefined\}/);
    // (Breakage fix round, store L3: the board's list holds no card fields at all, `ListNote`, so
    // the type check refuses any other source; no fallback to the list's copy.)
    expect(board).toMatch(/const noteOf = \(id: number\): Note \| undefined => store\.noteById\(id\);/);
    expect(board).toMatch(/notes: readonly ListNote\[\]/);
    expect(board).not.toMatch(/d\.n !== byId\.get/);
    const peek = import.meta.glob<string>("/src/components/Peek.svelte", { query: "?raw", import: "default", eager: true })["/src/components/Peek.svelte"];
    expect(peek).toMatch(/\{@const now = store\.noteById\(n\.id\)\}/);
    expect(peek).not.toMatch(/swatchOf\(n,/);
    const inbox = import.meta.glob<string>("/src/lib/inbox.ts", { query: "?raw", import: "default", eager: true })["/src/lib/inbox.ts"];
    expect(inbox).toMatch(/mine\.some\(\(n\) => store\.doneLastIds\.has\(n\.id\)\)/);
  });
});
