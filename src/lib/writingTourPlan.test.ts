// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tour of writing, its plan: five stations and their words in English and French (keycaps as
// typed, each glued to what follows it), where each goes on a page of any size (beside its thing,
// under or over it, a sheet at the foot when docked), the writing's window on whole blocks, the
// samples' boxes and sizes, and what counts as seen.
import { afterEach, describe, expect, it } from "vitest";
import { i18n, t, type Key } from "./i18n.svelte";
import { fr as french } from "./i18n/fr";
import {
  EDGE,
  GAP,
  SHEET_BELOW,
  STATION_W,
  STATION_WORDS,
  TAB_H,
  WIN_PAD,
  WRITING_STATIONS,
  WRITING_TOP,
  menuLines,
  placeStation,
  roomOf,
  sampleBox,
  sampleH,
  scrollFor,
  scrollHome,
  seenBy,
  stationForm,
  stationPieces,
  writingWindow,
  type Piece,
} from "./writingTourPlan";

afterEach(() => {
  i18n.choice = "en";
});

const text = (ps: Piece[]) => ps.map((p) => ("cap" in p ? `[${p.cap}]${p.glue}` : p.text)).join("");

describe("the stations and their words", () => {
  it("are five, in order, each with its words in French", () => {
    expect(WRITING_STATIONS).toEqual(["write", "blocks", "bar", "pictures", "back"]);
    // (A title another part has already, Write here, is said there: fr-wall.ts.)
    const fr = french as unknown as Record<string, string>;
    for (const s of WRITING_STATIONS) {
      const w = STATION_WORDS[s];
      expect(fr[w.title], w.title).toBeTruthy();
      expect(fr[w.body], w.body).toBeTruthy();
      // (Every placeholder has its keycap, in both languages.)
      for (const body of [w.body, fr[w.body]]) expect([...body.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()).toEqual(Object.keys(w.caps).sort());
    }
    expect(fr["Tour of writing"]).toBe("Visite des pages");
    expect(fr["Tour of writing, step {a} of {b}"]).toContain("{a}");
  });

  it("show their keycaps as typed, each glued to what follows it, in English and French", () => {
    const fill = (k: Key, p: Record<string, string>) => t(k, p);
    expect(text(stationPieces(STATION_WORDS.write, fill))).toBe("Click anywhere and type. Start a line with [#], [-], [1.], [[]] or [>] and it becomes a heading, a list, a tick or a quote.");
    expect(text(stationPieces(STATION_WORDS.blocks, fill))).toContain("or [/] at the start of one");
    expect(text(stationPieces(STATION_WORDS.back, fill))).toContain("The note’s dot, or [O], opens this page again");
    i18n.choice = "fr";
    const fr = text(stationPieces(STATION_WORDS.write, fill));
    expect(fr).toContain("Commencez une ligne par [#], [-], [1.], [[]] ou [>] et elle devient");
    expect(text(stationPieces(STATION_WORDS.back, fill))).toContain("ou [O], rouvre cette page");
    // (No keycaps: the words alone.)
    expect(stationPieces(STATION_WORDS.bar, fill).every((p) => !("cap" in p))).toBe(true);
  });
});

describe("where each goes", () => {
  const wide = { w: 760, h: 483 };
  const room = roomOf(wide);

  it("a card beside its thing on a wide page; a sheet at the foot docked or narrow", () => {
    expect(stationForm(wide)).toEqual({ sheet: false, w: STATION_W });
    expect(stationForm({ w: 380, h: 520 })).toEqual({ sheet: true, w: 380 - 2 * EDGE });
    expect(stationForm({ w: SHEET_BELOW - 1, h: 600 }).sheet).toBe(true);
    expect(stationForm({ w: 1400, h: 600 }).w).toBe(STATION_W);
    expect(stationForm({ w: 600, h: 600 }).w).toBe(560 - 0 * EDGE);
  });

  it("right of a sample, its tab level with the sample's top", () => {
    const sample = { x: 30, y: 60, w: 340, h: 240 };
    expect(placeStation(sample, { w: STATION_W, h: 170 }, room, false)).toEqual({ x: 30 + 340 + GAP, y: 60 + TAB_H, side: "right" });
  });

  it("under the writing's window when nothing fits right of it, else over it, else at the room's foot", () => {
    const win = { x: 60, y: 60, w: 630, h: 200 };
    expect(placeStation(win, { w: STATION_W, h: 170 }, room, false)).toEqual({ x: 60, y: 260 + GAP + TAB_H, side: "below" });
    const low = { x: 60, y: 300, w: 630, h: 40 };
    expect(placeStation(low, { w: STATION_W, h: 170 }, room, false)).toEqual({ x: 60, y: 300 - GAP - 170, side: "above" });
    const tall = { x: 60, y: 40, w: 630, h: 420 };
    expect(placeStation(tall, { w: STATION_W, h: 170 }, room, false).side).toBe("sheet");
  });

  it("‹ Back's: under it first, its left edge with the window's", () => {
    const back = { x: 18, y: 16, w: 80, h: 42 };
    expect(placeStation(back, { w: STATION_W, h: 212 }, room, false, true)).toEqual({ x: 18, y: 16 + 42 + GAP + TAB_H, side: "below" });
  });

  it("a sheet: centred at the page's foot; over its thing when that is down there and there's room over it", () => {
    const docked = roomOf({ w: 380, h: 560 });
    const st = { w: 356, h: 200 };
    expect(placeStation({ x: 20, y: 40, w: 340, h: 120 }, st, docked, true)).toEqual({ x: EDGE, y: 560 - EDGE - 200, side: "sheet" });
    expect(placeStation({ x: 20, y: 470, w: 340, h: 42 }, st, docked, true)).toEqual({ x: EDGE, y: 470 - GAP - 200, side: "above" });
  });

  it("the page brings the writing's first line under its bar, within what it can scroll", () => {
    expect(scrollFor(500, 2000)).toBe(500 - WRITING_TOP);
    expect(scrollFor(10, 2000)).toBe(0);
    expect(scrollFor(900, 300)).toBe(300);
  });

  it("the writing's window takes whole blocks over the card, the first one at least", () => {
    const w = { x: 74, y: 80, w: 611, h: 1600 };
    const blocks = [
      { top: 80, bottom: 114 },
      { top: 124, bottom: 202 },
      { top: 230, bottom: 300 },
      { top: 310, bottom: 336 },
    ];
    expect(writingWindow(w, blocks, 320)).toEqual({ x: 74 - WIN_PAD, y: 80 - WIN_PAD, w: 611 + 2 * WIN_PAD, h: 300 - 80 + 2 * WIN_PAD });
    expect(writingWindow(w, blocks, 2000).h).toBe(336 - 80 + 2 * WIN_PAD);
    // (A first block taller than the room: cut at the room's end.)
    expect(writingWindow(w, [{ top: 80, bottom: 900 }], 300).h).toBe(300 - WIN_PAD - 80 + 2 * WIN_PAD);
    // (An empty page: one line.)
    expect(writingWindow(w, [], 300).h).toBe(26 + 2 * WIN_PAD);
  });

  it("a sample's words start where the writing's do; beside a card it is 340 px wide, at the foot as wide as the writing", () => {
    const W = { x: 74, y: 100, w: 611, h: 400 };
    expect(sampleBox(W, 30, 200, room, false)).toEqual({ box: { x: 30, y: 86, w: 340, h: 200 }, lead: 44 });
    const docked = roomOf({ w: 380, h: 560 });
    const N = { x: 32, y: 100, w: 316, h: 400 };
    expect(sampleBox(N, 18, 200, docked, true)).toEqual({ box: { x: EDGE, y: 86, w: 32 + 316 + 14 - EDGE, h: 200 }, lead: 32 - EDGE });
  });

  it("the block menu's sample shows 3 to 6 of its lines, as the room allows; each sample's height", () => {
    expect(menuLines(1000)).toBe(6);
    expect(menuLines(100)).toBe(3);
    expect(menuLines(sampleH("blocks", 4))).toBe(4);
    expect(sampleH("blocks", 6)).toBe(sampleH("blocks", 5) + 36);
    expect(sampleH("bar")).toBe(2 * 14 + 48 + 26);
    expect(sampleH("pictures")).toBe(2 * 14 + 132 + 14 + 46);
  });
});

describe("closing", () => {
  it("counts as seen once shown, closed by the person or gone past the first station", () => {
    expect(seenBy("done", false, 4)).toBe(false);
    expect(seenBy("done", true, 0)).toBe(true);
    expect(seenBy("covered", true, 0)).toBe(false);
    expect(seenBy("gone", true, 0)).toBe(false);
    expect(seenBy("covered", true, 1)).toBe(true);
    expect(seenBy("gone", true, 2)).toBe(true);
  });

  it("the scroll glides home after Done, and is put back at once under what covers it", () => {
    expect(scrollHome("done")).toBe("glide");
    expect(scrollHome("covered")).toBe("cut");
    expect(scrollHome("gone")).toBe("cut");
  });
});
