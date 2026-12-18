// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { pathFit } from "./crumbFit";

// Widths as measured at the narrowest floating window (380 px): the path has ~245 px.
const base = { sep: 7, dots: 11, gap: 6 };

describe("a view's path in its row (app audit, words M2, M4, L4)", () => {
  it("stays whole where it fits", () => {
    expect(pathFit({ ...base, room: 245, whole: 50 + 7 + 119 + 12, parts: [50, 119] })).toEqual({ fold: false, alone: false, tight: false });
  });
  it("shows the current page alone when « Paramètres › Heures de travail » can't be whole", () => {
    expect(pathFit({ ...base, room: 245, whole: 80 + 7 + 170 + 12, parts: [80, 170] })).toEqual({ fold: false, alone: true, tight: false });
  });
  it("keeps What's new's version: « Settings › What’s new in Dobo 1.1.0 » becomes the title alone", () => {
    const f = pathFit({ ...base, room: 225, whole: 50 + 7 + 193 + 12, parts: [50, 193] });
    expect(f.alone).toBe(true);
    expect(f.tight).toBe(false);
  });
  it("a title too long for the row on its own takes a step smaller rather than being cut", () => {
    expect(pathFit({ ...base, room: 242, whole: 254, parts: [254] })).toEqual({ fold: false, alone: false, tight: true });
  });
  it("folds the middle levels first, and keeps the first one while « first › … › current » fits", () => {
    expect(pathFit({ ...base, room: 200, whole: 40 + 60 + 90 + 2 * 7 + 4 * 6, parts: [40, 60, 90] })).toEqual({ fold: true, alone: false, tight: false });
    expect(pathFit({ ...base, room: 245, whole: 80 + 60 + 140 + 2 * 7 + 4 * 6, parts: [80, 60, 140] })).toEqual({ fold: true, alone: true, tight: false });
  });
  it("a view that sizes its path to its words only folds", () => {
    expect(pathFit({ ...base, room: 100, whole: 300, parts: [80, 60, 140], fit: true })).toEqual({ fold: true, alone: false, tight: false });
  });
});

// Settings › Keyboard › All keys and gestures in French, at 560 px: a hair short of whole.
describe("a path of several levels a hair too long", () => {
  it("folds: the browser would cut the earlier levels for the least bit", () => {
    const w = { ...base, whole: 80.4 + 45.3 + 330.6 + 2 * 7 + 4 * 6, parts: [80.4, 45.3, 330.6] };
    expect(pathFit({ ...w, room: w.whole - 0.6 })).toEqual({ fold: true, alone: false, tight: false });
    expect(pathFit({ ...w, room: w.whole }).fold).toBe(false);
  });
  it("with two levels, shows the current page alone rather than both cut", () => {
    const w = { ...base, whole: 80.4 + 7 + 150.2 + 12, parts: [80.4, 150.2] };
    expect(pathFit({ ...w, room: w.whole - 0.6 }).alone).toBe(true);
    expect(pathFit({ ...w, room: w.whole }).alone).toBe(false);
  });
});

// The last fix round (words M1, L1, L2): widths measured in the headless preview at 380 / 420.
describe("a view's path gives up only what makes the current page whole (last round)", () => {
  it("never shows a current page alone, nor smaller, when it would be cut anyway (M1)", () => {
    // The Viewer at 380 FR: « Chanel VR › 1796574205585-0.png » (17 px) in a 136 px row.
    const cut = pathFit({ ...base, room: 136, whole: 70 + 7 + 160 + 12, parts: [70, 160], big: 17, floor: 41.6 });
    expect(cut).toEqual({ fold: false, alone: false, tight: false });
    // A step smaller does make it whole: alone and smaller, as for What's new's long title.
    const small = pathFit({ ...base, room: 140, whole: 50 + 7 + 150 + 12, parts: [50, 150], big: 17 });
    expect(small).toEqual({ fold: false, alone: true, tight: true });
  });
  it("the Viewer keeps the note's name: the path only folds (M1)", () => {
    expect(pathFit({ ...base, room: 230, whole: 70 + 7 + 160 + 12, parts: [70, 160], big: 17, floor: 41.6, fit: true })).toEqual({ fold: false, alone: false, tight: false });
  });
  it("counts the first level as its cell takes it, 2.6em, not its short name (L1)", () => {
    // "Style › Customise › Export & import" at 380 EN: "Style" is 31 px, its cell 41.6.
    const w = { ...base, room: 235, whole: 31 + 70 + 153 + 2 * 7 + 4 * 6, parts: [31, 70, 153] };
    expect(pathFit(w).alone).toBe(false);
    expect(pathFit({ ...w, floor: 41.6 })).toEqual({ fold: true, alone: true, tight: false });
    // (A first level as wide as its cell, or wider, counts as it is.)
    expect(pathFit({ ...base, room: 245, whole: 80 + 7 + 140 + 12, parts: [80, 140], floor: 41.6 }).alone).toBe(false);
  });
  it("Settings decides from its widest section, so the path holds while you scroll (L2)", () => {
    // 380 FR: « Paramètres › Écran » fits, « Paramètres › Heures de travail » doesn't.
    const sections = [60, 110, 170];
    const at = (shown: number) => pathFit({ ...base, room: 245, whole: 88 + 7 + shown + 12, parts: [88, shown], big: 24, floor: 41.6, steady: sections });
    expect(at(60)).toEqual(at(170));
    expect(at(60).alone).toBe(true);
    // Where the widest fits, every section keeps « Paramètres › ».
    const wide = (shown: number) => pathFit({ ...base, room: 300, whole: 88 + 7 + shown + 12, parts: [88, shown], big: 24, steady: sections });
    expect(wide(60).alone).toBe(false);
    expect(wide(170).alone).toBe(false);
    // A search longer than any section still counts for itself.
    expect(pathFit({ ...base, room: 300, whole: 88 + 7 + 230 + 12, parts: [88, 230], big: 24, steady: sections }).alone).toBe(true);
  });
});
