// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W4, the speed pass, by behaviour where it is a rule: a card whose spot is unchanged
// keeps the very spot it had (`sameSpots`), and the board coming back from under its Wall draws
// only the notes in view and a quarter of a screen below (`farNotes`' `on`, `AHEAD_ON`); and by
// source where it is how the page is put together: the world never a layer of its own, the
// cards drawn gone through alone (never every card asking whether it is drawn), each card's form
// its own entry, the Wall waiting behind the board (never `pointer-events`, which every element
// in it inherits), the corner group's width read by an observer (never a layout of its own
// before the swap), and the board's way back in two frames with its far notes marked first. And
// the looks pass: far away, a heading's letters never under the far cards' title size, a short
// thread's marks kept to its length, the zones' names drawn over the cards (their counts left
// out), a visitor's board over its far title, the woken far form's spark in its dot's place; the
// top band's grids meeting through the paper's colour; the dark board's inks in the light mode.
// Its fix round, by behaviour: the paper's inks (wallInk: the paper decides, either way), the
// zones' far names and what they hold (wallFar: typed over the cards too, the words they would
// hide lifted over them, the name still read out), a far card's label, a thread's rings set by
// hand, the corner group's ease changed again mid-way (widthEase).
import { describe, expect, it } from "vitest";
import { PAPER_INKS, paperDark, paperInk, paperInkVars } from "./wallInk";
import { EDGE_UP, farLabelBox, farLabels, farNoteLabel, farZoneName } from "./wallFar";
import { WidthEase, type EaseGroup } from "./widthEase";
import { i18n } from "./i18n.svelte";
import type { Look } from "./looks";
import { AHEAD_ON, FAR_OFF, FAR_ON, farNotes, type FarAsk } from "./boardFar";
import { sameSpots } from "./wallView";
import { wordsFont } from "./wallLoose";
import { MARKS_ROOM, RING, marksScale, ringsOf, threadShape, inkAt, type End } from "./wallThreads";
import { farTitle } from "./wallPick";
import type { WallSpot } from "./types";

const SRC = import.meta.glob<string>(["/src/App.svelte", "/src/components/**/*.svelte"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => (SRC[path] ?? "").replace(/\r\n/g, "\n");
const spot = (x: number, y: number, w = 248): WallSpot => ({ x, y, w, h: 0, rotation: 0 });

describe("the spots worked out anew keep those that haven't moved", () => {
  it("the same object for a card that didn't move, a new one for a card that did", () => {
    const a = spot(0, 0);
    const b = spot(300, 0);
    const prev = new Map([
      [1, a],
      [2, b],
    ]);
    const next = sameSpots(
      prev,
      new Map([
        [1, spot(0, 0)],
        [2, spot(320, 40)],
      ]),
    );
    expect(next).not.toBe(prev);
    expect(next.get(1)).toBe(a);
    expect(next.get(2)).not.toBe(b);
    expect(next.get(2)).toEqual(spot(320, 40));
  });

  it("the very same map when nothing changed at all; a new one when a card comes or goes", () => {
    const prev = new Map([[1, spot(0, 0)]]);
    expect(sameSpots(prev, new Map([[1, spot(0, 0)]]))).toBe(prev);
    const more = sameSpots(
      prev,
      new Map([
        [1, spot(0, 0)],
        [2, spot(300, 0)],
      ]),
    );
    expect(more).not.toBe(prev);
    expect(more.get(1)).toBe(prev.get(1));
    expect(sameSpots(prev, new Map())).not.toBe(prev);
  });

  it("a change of width or turn is a change", () => {
    const prev = new Map([[1, spot(0, 0)]]);
    expect(sameSpots(prev, new Map([[1, spot(0, 0, 300)]])).get(1)).toEqual(spot(0, 0, 300));
    expect(sameSpots(prev, new Map([[1, { ...spot(0, 0), rotation: 2 }]])).get(1)!.rotation).toBe(2);
  });
});

describe("the board coming back from under its Wall draws the notes in view first", () => {
  /** One column: notes 1–6, 400 high each, 18 apart; the view's bottom at 500, a screen 500. */
  const pos = new Map([1, 2, 3, 4, 5, 6].map((id, i) => [id, { y: i * 418 }]));
  const ask = (o: Partial<FarAsk> = {}): FarAsk => ({ pos, was: null, bottom: 500, screen: 500, prev: new Set(), measured: () => true, keep: () => false, ...o });

  it("a quarter of a screen below the view, not two screens", () => {
    expect(AHEAD_ON).toBe(0.25);
    // (Two screens: far from 1500 on, notes 5 and 6.)
    expect([...farNotes(ask())]).toEqual([5, 6]);
    // (A quarter of a screen: far from 625 on, notes 3 to 6; 1 and 2, in view, drawn.)
    expect([...farNotes(ask({ on: AHEAD_ON }))]).toEqual([3, 4, 5, 6]);
  });

  it("with the same give, in proportion (taken away above three fifths of its margin)", () => {
    const off = 500 + 500 * ((AHEAD_ON * FAR_OFF) / FAR_ON);
    expect(off).toBeCloseTo(593.75);
    // (Note 3's top at 836: far either way. A note at 600 is far only when it was.)
    const p = new Map([[9, { y: 600 }]]);
    expect(farNotes(ask({ pos: p, on: AHEAD_ON })).has(9)).toBe(false);
    expect(farNotes(ask({ pos: p, on: AHEAD_ON, prev: new Set([9]) })).has(9)).toBe(true);
  });

  it("never a note kept drawn or not measured, as always", () => {
    expect(farNotes(ask({ on: AHEAD_ON, keep: (id) => id === 3 })).has(3)).toBe(false);
    expect(farNotes(ask({ on: AHEAD_ON, measured: (id) => id !== 4 })).has(4)).toBe(false);
  });

  it("Board arms it from its hands, and calms back to the usual margin", () => {
    const board = src("/src/components/Board.svelte");
    expect(board).toMatch(/farAhead: \(\) => \{\s*if \(!sight\) sight = \{ top: 0, height: window\.innerHeight, off: 0 \};\s*farAheadOn = AHEAD_ON;\s*armFar\(\);\s*\}/);
    expect(board).toMatch(/farArmed = false;\s*farAheadOn = undefined;/);
    expect(board).toMatch(/until, on: farAheadOn \}\);/);
  });

  it("App marks them while the board is still away, and shows it two frames after the click", () => {
    const app = src("/src/App.svelte");
    const back = app.slice(app.indexOf("async function toColumns("), app.indexOf("function wallBack("));
    const ahead = back.indexOf("store.board?.farAhead?.();");
    const shown = back.indexOf("boardAway(false);");
    expect(ahead).toBeGreaterThan(-1);
    expect(shown).toBeGreaterThan(ahead);
    expect(back.slice(ahead, shown)).toMatch(/await nextFrame\(\);\s*await nextFrame\(\);\s*if \(cut\(\)\) return;/);
  });
});

describe("how the Wall is put together for speed", () => {
  const view = src("/src/components/wall/WallView.svelte");
  const app = src("/src/App.svelte");
  const corner = src("/src/components/SizeControl.svelte");

  it("goes through the cards drawn alone, each card's form its own entry", () => {
    expect(view).toMatch(/let drawnIds = \$derived\(ids\.filter\(\(id\) => shownIds\.has\(id\)\)\);/);
    expect(view).toMatch(/\{#each drawnIds as id \(id\)\}\s*\{@const note = store\.noteById\(id\)\}/);
    expect(view).not.toMatch(/\{#each ids as id/);
    // (Its far title's size with it: W4b, wallPace `CardForm`.)
    expect(view).toMatch(/const forms = new SvelteMap<number, CardForm>\(\);/);
    expect(view).toMatch(/index=\{idOrder\.get\(id\) \?\? 0\}/);
  });

  it("keeps the spots of the cards that didn't move", () => {
    expect(view).toMatch(/let spots = \$derived\(\(spotsWas = sameSpots\(spotsWas, wall\.spotsFor\(/);
  });

  it("waits behind the board when away, never with `pointer-events` (inherited by all it holds)", () => {
    const rule = app.match(/\.wall-host:global\(\[data-away\]\) \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/z-index: -1;/);
    expect(rule).toMatch(/opacity: 0;/);
    expect(rule).not.toMatch(/pointer-events/);
  });

  it("the corner group's width before a swap comes from an observer, never a layout asked for", () => {
    expect(corner).not.toMatch(/\$effect\.pre/);
    expect(corner).toMatch(/new ResizeObserver\(\(es\) => ease\.observed\(/);
    expect(corner).toMatch(/ease\.change\(g, /);
  });
});

describe("the corner group's ease (widthEase)", () => {
  /** A group whose laid-out width is `w`, its animations recorded (each ended or let go by hand). */
  function group(w: number) {
    const runs: { frames: Keyframe[]; cancelled: boolean; end: () => void }[] = [];
    const cls = new Set<string>();
    const g: EaseGroup & { w: number } = {
      w,
      get offsetWidth() {
        return this.w;
      },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
      animate(frames) {
        let end!: () => void;
        let fail!: () => void;
        const finished = new Promise<void>((ok, no) => ((end = ok), (fail = no)));
        const r = { frames, cancelled: false, end };
        runs.push(r);
        return {
          finished,
          cancel() {
            r.cancelled = true;
            fail();
          },
        };
      },
    };
    return { g, runs, cls };
  }
  const o = { duration: 220, easing: "ease" };

  it("eases from the width its observer last saw to the one it has now", async () => {
    const e = new WidthEase();
    const { g, runs, cls } = group(300);
    e.observed(120);
    e.change(g, () => 999, o);
    expect(runs[0].frames).toEqual([{ width: "120px" }, { width: "300px" }]);
    expect(e.easing).toBe(true);
    expect(cls.has("easing")).toBe(true);
    // (Its observer's widths while it eases are the ease's own.)
    e.observed(200);
    runs[0].end();
    await Promise.resolve();
    await Promise.resolve();
    expect(e.easing).toBe(false);
    expect(e.was).toBe(300);
    expect(cls.has("easing")).toBe(false);
  });

  it("changed again mid-way: on from where it is drawn, the first let go, never written over the second", async () => {
    const e = new WidthEase();
    const { g, runs } = group(300);
    e.observed(120);
    e.change(g, () => 999, o);
    // (A narrow window now: the zoom gone; drawn at 210 this moment.)
    g.w = 80;
    e.change(g, () => 210, o);
    expect(runs[0].cancelled).toBe(true);
    expect(runs[1].frames).toEqual([{ width: "210px" }, { width: "80px" }]);
    await Promise.resolve();
    await Promise.resolve();
    // (The first one's end, let go, leaves the second as it is.)
    expect(e.easing).toBe(true);
    runs[1].end();
    await Promise.resolve();
    await Promise.resolve();
    expect(e.was).toBe(80);
  });

  it("reduced motion: no ease, nothing laid out (its observer says the new width)", () => {
    const e = new WidthEase();
    const { g, runs } = group(300);
    e.observed(120);
    e.change(g, () => 999, { ...o, animate: false });
    expect(runs).toHaveLength(0);
    e.observed(300);
    expect(e.was).toBe(300);
  });
});

describe("far away, what reads (W4 looks)", () => {
  it("a heading takes the far cards' title size when it is smaller; asides and plain words keep theirs", () => {
    const at25 = farTitle(0.25);
    expect(at25).toBe(40);
    expect(wordsFont({ kind: "heading", size: "M" }, at25).px).toBe(40);
    expect(wordsFont({ kind: "heading", size: "L" }, at25).px).toBe(44);
    expect(wordsFont({ kind: "note", size: "M" }, at25).px).toBe(19);
    expect(wordsFont({ kind: "plain", size: "M" }, at25).px).toBe(15);
    // (Near, no floor: as written.)
    expect(wordsFont({ kind: "heading", size: "S" }).px).toBe(24);
  });

  it("a thread's marks grow far away, but never past its length's share; never under their own size", () => {
    const far = inkAt(0.25);
    expect(far).toBe(3);
    // (A long thread: the whole ink.)
    expect(marksScale({ x: 0, y: 0 }, { x: 600, y: 0 }, far)).toBe(3);
    // (Two cards 60 apart: kept to 60 / 48.)
    expect(marksScale({ x: 0, y: 0 }, { x: 60, y: 0 }, far)).toBeCloseTo(60 / MARKS_ROOM);
    // (Very short, or near: their own size.)
    expect(marksScale({ x: 0, y: 0 }, { x: 10, y: 0 }, far)).toBe(1);
    expect(marksScale({ x: 0, y: 0 }, { x: 600, y: 0 }, 1)).toBe(1);
  });

  it("the shape's ring and arrowhead follow that scale", () => {
    const end = (x: number): End => ({ box: { x, y: 0, w: 200, h: 120 }, head: 46 });
    const short = threadShape(end(0), end(260), {}, "then", 3);
    const long = threadShape(end(0), end(1200), {}, "then", 3);
    expect(short.ring).toBeCloseTo(RING * (60 / MARKS_ROOM));
    expect(long.ring).toBeCloseTo(RING * 3);
  });

  it("a thread set again by hand (a card dragged) has its rings' size with their place", () => {
    const end = (x: number): End => ({ box: { x, y: 0, w: 200, h: 120 }, head: 46 });
    // (Dragged from far off to close by, at 25 %: the ring shrinks with it.)
    const near = threadShape(end(0), end(260), {}, "line", 3);
    const rings = ringsOf(near);
    expect(rings).toEqual([
      { cx: near.tail.x, cy: near.tail.y, r: near.ring },
      { cx: near.end.x, cy: near.end.y, r: near.ring },
    ]);
    expect(rings[0].r).toBeLessThan(RING * 3);
    const threads = src("/src/components/wall/WallThreads.svelte");
    expect(threads).toMatch(/ringsOf\(s\)\.forEach\(/);
  });

  const view = src("/src/components/wall/WallView.svelte");
  const zone = src("/src/components/wall/WallZone.svelte");
  const note = src("/src/components/wall/WallNote.svelte");

  it("a zone's name far away: over the cards, typed there too, its own line unseen; its count only from half size up", () => {
    // (Near: all the zone's own.)
    expect(farZoneName(false, false, "Refs")).toEqual({ label: false, input: false, lifted: false, count: true });
    expect(farZoneName(false, true, "Refs")).toEqual({ label: false, input: false, lifted: false, count: true });
    // (Far, named: over the cards, its count left out.)
    expect(farZoneName(true, false, "Refs")).toEqual({ label: true, input: false, lifted: true, count: false });
    // (Far, being named: typed over the cards, never under them (audit M4), the count still out.)
    expect(farZoneName(true, true, "Refs")).toEqual({ label: true, input: true, lifted: true, count: false });
    expect(farZoneName(true, true, "")).toEqual({ label: true, input: true, lifted: true, count: false });
    // (Far with no name: nothing over the cards; no count either.)
    expect(farZoneName(true, false, "")).toEqual({ label: false, input: false, lifted: false, count: false });
  });

  it("a far name in the words' way goes on its zone's edge, the words still meeting it over it (a heading at a zone's top, audit M3)", () => {
    const at25 = farTitle(0.25);
    const zone = { x: 100, y: 100, w: 600, h: 400 };
    // (Its chip: under the name line's padding; on the edge, its middle on the zone's top.)
    expect(farLabelBox(zone, at25)).toEqual({ x: 100, y: 100 + at25 * (13 / 19), w: 600, h: at25 * 1.25 });
    const edge = farLabelBox(zone, at25, true);
    expect(edge.y + edge.h / 2).toBeCloseTo(100);
    expect(EDGE_UP).toBeCloseTo(13 / 19 + 0.625);
    const z = [{ id: "z", box: zone }];
    // (A heading drawn just under the name at 100 % (36 down): met far away, the name goes on the
    // edge and clears it; nothing drawn over it.)
    const head = { id: "head", box: { x: 130, y: 136, w: 380, h: 52 } };
    expect(farLabels(z, [head], at25)).toEqual({ edged: new Set(["z"]), lifted: new Set() });
    // (Words right at the zone's top: still met on the edge, so drawn over it.)
    const top = { id: "top", box: { x: 110, y: 104, w: 200, h: 30 } };
    expect(farLabels(z, [top], at25)).toEqual({ edged: new Set(["z"]), lifted: new Set(["top"]) });
    // (Lower in the zone, or outside it: the name stays where its own is.)
    const low = { id: "low", box: { x: 130, y: 300, w: 200, h: 40 } };
    const out = { id: "out", box: { x: 800, y: 110, w: 200, h: 40 } };
    expect(farLabels(z, [low, out], at25)).toEqual({ edged: new Set(), lifted: new Set() });
    expect(farLabels([], [head], at25).edged.size).toBe(0);
  });

  it("WallView draws them so: the names over the cards, the lifted words over them, the field typed there", () => {
    expect(view).toMatch(/\{@const fz = farZoneName\(far, naming, c \? c\.text : \(r\.text \?\? ""\)\)\}/);
    expect(view).toMatch(/count=\{fz\.count \? \(holds\.get\(r\.id\) \?\? ""\) : ""\}/);
    expect(view).toMatch(/naming=\{naming && !fz\.input\}/);
    expect(view).toMatch(/z=\{overLabels\.lifted\.has\(r\.id\) \? 99975 : /);
    expect(view).toMatch(/style:translate=\{id && overLabels\.edged\.has\(id\) \? `0 \$\{-farPx \* EDGE_UP\}px` : null\}/);
    expect(view).toMatch(/\.zone-label \{[^}]*z-index: 99970;/);
    expect(view).toMatch(/\.zone-label\.naming \{\s*z-index: 99978;/);
    expect(view).toMatch(/\.zone-label\.edged \{\s*z-index: 99982;/);
    // (Moved with their zone by hand, as its outline is.)
    expect(view).toMatch(/for \(const o of isNote\(id\) \? \[\] : \[selEls\.get\(id\), labelEls\.get\(id\)\]\)/);
    // (Its own name unseen far away, yet still read out: never `visibility`.)
    expect(zone).toMatch(/\.zn\.lifted \.name \{\s*color: transparent;/);
    expect(zone).not.toMatch(/visibility: hidden/);
  });

  it("a far card's label: woken, a visitor (its whole path read, its board in the tooltip at the map's zoom)", () => {
    expect(farNoteLabel("Delivery", false, null, false)).toEqual({ label: "Delivery", tip: null });
    expect(farNoteLabel("Delivery", true, null, false).label).toBe("Up next: Delivery");
    expect(farNoteLabel("Delivery", true, ["Work", "Beta Studio"], true)).toEqual({ label: "Up next: Delivery, From Work › Beta Studio", tip: "Delivery · Beta Studio" });
    expect(farNoteLabel("Delivery", false, [], true)).toEqual({ label: "Delivery", tip: "Delivery" });
    i18n.choice = "fr";
    try {
      expect(farNoteLabel("Livraison", true, ["Beta Studio"], false).label).toBe("À suivre\u00a0: Livraison, Tableau d’origine\u00a0: Beta Studio");
    } finally {
      i18n.choice = "system";
    }
  });

  it("a visitor's far form says its board; a woken one's spark takes its dot's place", () => {
    expect(note).toMatch(/\{#if from\?\.length && farRows > 0\}<span class="from" aria-hidden="true">\{from\.at\(-1\)\}<\/span>\{\/if\}/);
    expect(note).toMatch(/aria-label=\{farName\.label\} title=\{farName\.tip\}/);
    expect(note).toMatch(/\{#if woke && farRows > 0\}<span class="spark"/);
    expect(view).toMatch(/floor=\{far \? farPx : 0\}/);
  });

  it("the top band: a grid's two grids meet through the paper's colour, never doubled", () => {
    const fade = src("/src/components/wall/WallTopFade.svelte");
    expect(fade).toMatch(/let regular = \$derived\(!!tile\?\.url && \(l\.bg === "dotted" \|\| l\.bg === "blueprint"\)\);/);
    expect(fade).toMatch(/\{#if regular\}<div class="fade gap"/);
    expect(fade).toMatch(/\.fade\.gap \{\s*mask-image: linear-gradient\(to bottom, transparent, #000 6px, #000 12px, transparent 24px\);/);
  });

});

describe("the paper's inks: the paper decides, not the mode (W4 fix round, audit M1, M2, L1, L5)", () => {
  const L = (bg: Look["bg"], colour: string, more: Partial<Look> = {}): Look => ({ bg, colour, held: "auto", ...more }) as Look;
  const blueprint = L("blueprint", "Classic blue");
  const plaster = L("plaster", "Bone");
  const plain = L("plain", "Warm white");
  const night = L("plain", "Charcoal");

  it("a dark board in the light mode takes the dark mode's; a light one in the dark mode the light mode's; else the mode's own", () => {
    expect(paperInk(blueprint, false)).toBe("dark");
    expect(paperInk(blueprint, true)).toBeNull();
    expect(paperInk(plaster, true)).toBe("light");
    expect(paperInk(plaster, false)).toBeNull();
    expect(paperInk(plain, false)).toBeNull();
    expect(paperInk(night, true)).toBeNull();
    expect(paperInk(night, false)).toBe("dark");
    // (Watercolour: its paper says; a picture of yours: its lightness isn't known, the mode's.)
    expect(paperInk(L("watercolour", "", { wc: { paper: "dark" } } as Partial<Look>), false)).toBe("dark");
    expect(paperInk(L("picture", "", { picture: "x.jpg" }), true)).toBeNull();
    expect(paperInk(L("picture", "", { picture: "x.jpg" }), false)).toBeNull();
  });

  it("zones' bands follow the paper too: a faint tint on a dark one, the pale wash on a light one", () => {
    expect(paperDark("dark", false)).toBe(true);
    expect(paperDark("light", true)).toBe(false);
    expect(paperDark(null, true)).toBe(true);
    expect(paperDark(null, false)).toBe(false);
  });

  it("each set is the mode's own, as app.css has it: every variable it sets", async () => {
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const css = (fs.readFileSync("src/app.css", "utf8") as string).replace(/\r\n/g, "\n");
    const at = css.indexOf(':root[data-mode="dark"]');
    const block = (from: number) => css.slice(css.indexOf("{", from) + 1, css.indexOf("\n}", from));
    const light = block(css.indexOf(":root {"));
    const dark = block(at);
    for (const [mode, body] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      const { text, marks } = PAPER_INKS[mode];
      for (const [k, v] of Object.entries({ ...text, ...marks })) expect(body, `${mode} ${k}`).toMatch(new RegExp(`\\n\\s*${k}: ${v};`));
    }
  });

  it("the stage's variables for them, and the one block that hands them to every mark on the paper", () => {
    expect(paperInkVars(null)).toBe("");
    const vars = paperInkVars("dark");
    expect(vars).toContain("--p-ink: #eeebe5");
    expect(vars).toContain("--p-focus-ring: #7ea6d8");
    const view = src("/src/components/wall/WallView.svelte");
    const text = view.match(/\.stage\.inked :global\(\.on-paper\) \{([^}]*)\}/)?.[1] ?? "";
    const marks = view.match(/\.stage\.inked :global\(\.on-paper\.marks\) \{([^}]*)\}/)?.[1] ?? "";
    for (const k of Object.keys(PAPER_INKS.dark.text)) expect(text).toContain(`${k}: var(--p-${k.slice(2)});`);
    for (const k of Object.keys(PAPER_INKS.dark.marks)) expect(marks).toContain(`${k}: var(--p-${k.slice(2)});`);
    expect(view).toMatch(/class:inked=\{!!ink\}\s*style=\{inkVars \|\| null\}/);
    expect(view).toMatch(/halo=\{darkBoard && !ink\}/);
    // (What takes them: words, zones, threads, the one drawn and its target, far names, the hint.)
    expect(src("/src/components/wall/WallWords.svelte")).toMatch(/class="words on-paper /);
    expect(src("/src/components/wall/WallZone.svelte")).toMatch(/class="zone on-paper"\s*class:dark\b/);
    const threads = src("/src/components/wall/WallThreads.svelte");
    for (const c of ["threads", "draft", "target"]) expect(threads).toMatch(new RegExp(`class="${c} on-paper marks"`));
    expect(view).toMatch(/class="zone-label on-paper marks"/);
    expect(view).toMatch(/<p class="said on-paper">/);
    // (No mode-only copies left.)
    for (const f of ["WallWords", "WallThreads", "WallView"]) expect(src(`/src/components/wall/${f}.svelte`)).not.toMatch(/\.dark-board\)/);
  });
});
