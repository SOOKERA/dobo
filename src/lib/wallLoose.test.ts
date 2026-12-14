// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2a, pure: words' kinds and sizes, what lies inside a zone (and what a zone moved by
// its name carries), the zones' own band below everything, a zone's handles, the lasso, how words
// typed in place end, pasted text, and the wall words Search finds.
import { describe, expect, it } from "vitest";
import { WORDS_NEW, ZONE_MIN, ZONE_NEW, carried, edgesOf, endWords, inside, lassoLoose, pastedWords, resizeBox, snapResize, stack, typed, wallHits, wordsAt, wordsFont, wordsGuess, wordsStyle, zoneColour, zoneHolds, zoneStack } from "./wallLoose";
import type { WallItem } from "./types";

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
let n = 0;
const row = (o: Partial<WallItem>): WallItem => ({ id: `r${++n}`, board: "5", kind: "words", note_id: null, path: null, sha256: null, px_w: null, px_h: null, text: null, x: 0, y: 0, w: 0, h: 0, rotation: 0, z: 0, style: {}, created_at: 0, deleted_at: null, ...o });

describe("words: three kinds, three sizes", () => {
  it("reads a row's style; what can't be read is plain M", () => {
    expect(wordsStyle({ kind: "heading", size: "L" })).toEqual({ kind: "heading", size: "L" });
    expect(wordsStyle({ kind: "note", size: "S", extra: 1 })).toEqual({ kind: "note", size: "S" });
    expect(wordsStyle({ kind: "poem", size: 3 })).toEqual({ kind: "plain", size: "M" });
    expect(wordsStyle(null)).toEqual(WORDS_NEW);
  });
  it("a heading M is the mock-ups' 32 px serif; an aside M their 19; each size bigger than the one before", () => {
    expect(wordsFont({ kind: "heading", size: "M" }).px).toBe(32);
    expect(wordsFont({ kind: "note", size: "M" }).px).toBe(19);
    for (const kind of ["heading", "note", "plain"] as const) {
      const [s, m, l] = (["S", "M", "L"] as const).map((size) => wordsFont({ kind, size }).px);
      expect(s).toBeLessThan(m);
      expect(m).toBeLessThan(l);
    }
  });
  it("new words take the caret where clicked: their first line's middle on the point", () => {
    const f = wordsFont(WORDS_NEW);
    const at = wordsAt({ x: 100.4, y: 200 }, WORDS_NEW);
    expect(at.x).toBe(100);
    expect(Math.abs(at.y + (f.px * f.line) / 2 - 200)).toBeLessThanOrEqual(0.5);
  });
  it("a box guessed before they are measured: their width, else their letters; a line each", () => {
    expect(wordsGuess({ x: 1, y: 2, w: 300, text: "a", style: {} })).toMatchObject({ x: 1, y: 2, w: 300 });
    const two = wordsGuess({ x: 0, y: 0, w: 0, text: "one\ntwo", style: { kind: "plain", size: "M" } });
    expect(two.h).toBe(Math.ceil(2 * 15 * 1.4));
    expect(wordsGuess({ x: 0, y: 0, w: 0, text: "x".repeat(5000), style: {} }).w).toBe(640);
  });
});

describe("zones: the nine note colours", () => {
  it("one of the nine, else Sand", () => {
    expect(zoneColour({ colour: "Sage" })).toBe("Sage");
    expect(zoneColour({ colour: "Paper" })).toBe(ZONE_NEW);
    expect(zoneColour({})).toBe("Sand");
  });
});

describe("what lies inside a zone", () => {
  const zone = box(0, 0, 500, 400);
  it("wholly inside, edges included; half out is out", () => {
    const things = [
      { id: "a", box: box(10, 10, 100, 100) },
      { id: "b", box: box(400, 300, 100, 100) },
      { id: "c", box: box(450, 10, 100, 100) },
      { id: "d", box: box(-5, 10, 50, 50) },
    ];
    expect(inside(zone, things)).toEqual(["a", "b"]);
  });
  it("its name line counts the notes and pictures in it, never words or zones", () => {
    expect(zoneHolds(zone, [box(10, 10, 248, 200), box(300, 300, 248, 200)], [box(20, 20, 50, 50), box(60, 60, 50, 50), box(600, 0, 10, 10)])).toEqual({ notes: 1, pictures: 2 });
  });
  it("moved by its name, a zone carries what is wholly inside it, zones within and theirs; Alt: the zone alone", () => {
    const zones = [
      { id: "Z", box: zone },
      { id: "Y", box: box(20, 20, 200, 200) },
    ];
    const things = [{ id: "n1", box: box(30, 30, 100, 100) }, { id: "n2", box: box(300, 30, 100, 100) }, { id: "out", box: box(600, 0, 10, 10) }, ...zones];
    expect([...carried(new Set(["Z"]), zones, things, false)].sort()).toEqual(["Y", "Z", "n1", "n2"]);
    expect([...carried(new Set(["Z"]), zones, things, true)]).toEqual(["Z"]);
    // (A zone not moved carries nothing: a note selected inside it moves alone.)
    expect([...carried(new Set(["n1"]), zones, things, false)]).toEqual(["n1"]);
  });
});

describe("the zones' band: always behind everything", () => {
  it("zones are drawn below every note and words, in their own z order, whatever their z", () => {
    const z = zoneStack([
      { id: "b", z: 900 },
      { id: "a", z: 1 },
      { id: "c", z: 50 },
    ]);
    expect([...z.entries()].sort((x, y) => x[1] - y[1])).toEqual([
      ["a", -3],
      ["c", -2],
      ["b", -1],
    ]);
    // (Every card's and words' place is 1 or more: above every zone.)
    const s = stack(
      [
        { id: 7, z: 0, row: "r7" },
        { id: 8, z: null, row: null },
      ],
      [{ id: "w", z: 5 }],
    );
    expect(Math.min(...s.values())).toBeGreaterThan(Math.max(...z.values()));
  });
  it("notes and words share one stack by their rows' z; a note with no row yet on top", () => {
    const s = stack(
      [
        { id: 2, z: 10, row: "b" },
        { id: 1, z: null, row: null },
        { id: 3, z: 3, row: "a" },
      ],
      [{ id: "w", z: 5 }],
    );
    expect([...s.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0])).toEqual([3, "w", 2, 1]);
  });
});

describe("a zone's handles", () => {
  const z = box(100, 100, 400, 300);
  it("each handle moves the edges it is on", () => {
    expect(edgesOf("tl")).toEqual({ left: true, right: false, top: true, bottom: false });
    expect(resizeBox(z, "br", 50, 20)).toEqual(box(100, 100, 450, 320));
    expect(resizeBox(z, "tl", 50, 20)).toEqual(box(150, 120, 350, 280));
    expect(resizeBox(z, "r", 50, 99)).toEqual(box(100, 100, 450, 300));
    expect(resizeBox(z, "t", 99, -40)).toEqual(box(100, 60, 400, 340));
  });
  it("never smaller than its least: an edge pushed past it stops there", () => {
    expect(resizeBox(z, "l", 1000, 0)).toEqual(box(500 - ZONE_MIN.w, 100, ZONE_MIN.w, 300));
    expect(resizeBox(z, "b", 0, -1000)).toEqual(box(100, 100, 400, ZONE_MIN.h));
  });
  it("the edges it moves snap to the others' lines, with a guide; Alt (no reach): free", () => {
    const other = box(600, 50, 100, 100);
    const s = snapResize(z, "r", 96, 0, [other], 6);
    expect(s.box.x + s.box.w).toBe(600);
    expect(s.guides).toEqual([{ axis: "x", at: 600, from: 50, to: 400 }]);
    expect(snapResize(z, "r", 96, 0, [other], 0).box.w).toBe(496);
    expect(snapResize(z, "r", 80, 0, [other], 6).guides).toEqual([]);
  });
});

describe("the lasso and the Wall's marks", () => {
  it("takes words it touches, and zones only when it holds them wholly", () => {
    const area = box(0, 0, 300, 300);
    expect(
      lassoLoose(
        area,
        [
          { id: "w1", box: box(250, 250, 100, 30) },
          { id: "w2", box: box(400, 0, 10, 10) },
        ],
        [
          { id: "z1", box: box(10, 10, 200, 200) },
          { id: "z2", box: box(-50, -50, 400, 400) },
        ],
      ),
    ).toEqual(["w1", "z1"]);
  });
});

describe("words typed in place: how they end", () => {
  const style = { kind: "plain", size: "M" } as const;
  it("new words left empty leave nothing (no step); new ones with words are added", () => {
    expect(endWords({ id: null, text: "", style }, "  \n ", style)).toEqual({ do: "nothing" });
    expect(endWords({ id: null, text: "", style }, "\nHello  ", style)).toEqual({ do: "add", text: "Hello" });
  });
  it("words there emptied are removed; changed (text or style) changed; as they were, nothing", () => {
    expect(endWords({ id: "a", text: "Hi", style }, "", style)).toEqual({ do: "remove" });
    expect(endWords({ id: "a", text: "Hi", style }, "Hi there", style)).toEqual({ do: "change", text: "Hi there" });
    expect(endWords({ id: "a", text: "Hi", style }, "Hi", { kind: "heading", size: "M" })).toEqual({ do: "change", text: "Hi" });
    expect(endWords({ id: "a", text: "Hi", style }, "Hi\n", style)).toEqual({ do: "nothing" });
  });
  it("keeps the lines inside, drops the blank ones round them", () => {
    expect(typed("\n\nOne\r\n\r\nTwo  \n\n")).toBe("One\n\nTwo");
  });
});

describe("pasted text", () => {
  it("becomes plain words as written; a link stays its words", () => {
    expect(pastedWords("https://example.com/a?b=1")).toEqual({ text: "https://example.com/a?b=1", style: { kind: "plain", size: "M" }, w: 0 });
    expect(pastedWords(" \n ")).toBeNull();
  });
  it("long lines get a width of their own and wrap", () => {
    expect(pastedWords("x".repeat(60))!.w).toBe(360);
  });
});

describe("Search: the words and zone names on a wall", () => {
  const norm = (s: string) => s.toLowerCase();
  const items = [row({ kind: "words", text: "Friday: show the\nwalkthrough", style: { kind: "note" } }), row({ kind: "zone", text: "Walkthrough refs" }), row({ kind: "words", text: "Walkthrough plan", style: { kind: "heading" } }), row({ kind: "note", text: "walkthrough", note_id: 3 }), row({ kind: "words", text: "Other" })];
  it("finds words by any line and zones by name; headings and zones first; never notes' rows", () => {
    const hits = wallHits(items, "walkthrough", norm, () => true);
    expect(hits.map((h) => h.text)).toEqual(["Walkthrough refs", "Walkthrough plan", "Friday: show the walkthrough"]);
  });
  it("keeps only what `keep` allows (the scope), at most `max`", () => {
    expect(wallHits(items, "walkthrough", norm, (r) => r.kind !== "zone", 1).map((h) => h.text)).toEqual(["Walkthrough plan"]);
    expect(wallHits(items, "", norm, () => true)).toEqual([]);
  });
});
