// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The sheet beside the board: the room it needs, where it goes when the hand lets go, how it stands
// as it comes out (12-build's sizes).
import { describe, expect, it } from "vitest";
import { CARD_LEAST, FIRST, FOOT, KEEP, LEAST, PEEK, ROOMY, TUCK, cornerAway, dockAt, dockWay, fitsBeside, footUp, landing, mostBeside, msFor, speed, tuckedness, widthBeside, cardSpot } from "./beside";

describe("the room", () => {
  it("the board keeps one column; where that and the least page don't both fit, no side view", () => {
    expect(mostBeside(1440)).toBe(1440 - KEEP);
    expect(fitsBeside(KEEP + LEAST)).toBe(true);
    expect(fitsBeside(KEEP + LEAST - 1)).toBe(false);
    for (const docked of [380, 420]) expect(fitsBeside(docked)).toBe(false);
    // (Not measured yet.)
    expect(fitsBeside(0)).toBe(false);
  });
  it("532 wide at first, the width it was left at after, never more than there is room for, nor under 380", () => {
    expect(widthBeside(undefined, 1440)).toBe(FIRST);
    expect(widthBeside(700, 1440)).toBe(700);
    // (A smaller window: the board's bar stays whole, as in 8-narrow, unless the hand took more.)
    expect(widthBeside(undefined, 848)).toBe(848 - ROOMY);
    expect(widthBeside(700, 848)).toBe(848 - ROOMY);
    expect(widthBeside(520, 848, true)).toBe(520);
    expect(widthBeside(700, KEEP + 500, true)).toBe(500);
    expect(widthBeside(120, 1440)).toBe(LEAST);
    expect(widthBeside(Number.NaN, 1440)).toBe(FIRST);
  });
});

describe("letting go", () => {
  const most = mostBeside(1440);
  const from = (o: Partial<Parameters<typeof landing>[0]>) => landing({ x: 0, v: 0, out: false, w: FIRST, most, stage: 1440, ...o });
  it("past a third it goes on, before it goes back", () => {
    expect(from({ x: FIRST / 3 + 2 })).toEqual({ to: "out", w: FIRST });
    expect(from({ x: FIRST / 3 - 2 })).toEqual({ to: "tucked" });
  });
  it("a quick hand is followed where it was going, both ways", () => {
    expect(from({ x: 90, v: 1.2 })).toEqual({ to: "out", w: FIRST });
    expect(from({ x: 260, v: -1.2 })).toEqual({ to: "tucked" });
    expect(from({ out: true, x: 420, v: -2 })).toEqual({ to: "tucked" });
  });
  it("stays as wide as it was pulled, within its room", () => {
    expect(from({ x: 700 })).toEqual({ to: "out", w: 700 });
    expect(from({ out: true, x: 450 })).toEqual({ to: "out", w: 450 });
    expect(from({ out: true, x: 340 })).toEqual({ to: "out", w: LEAST });
    expect(from({ out: true, x: most + 20 })).toEqual({ to: "out", w: most });
  });
  it("pulled over the board's column, the page takes over; never by speed alone", () => {
    expect(from({ out: true, x: (most + 1440) / 2 + 5 })).toEqual({ to: "full" });
    expect(from({ x: 500, v: 9 })).toEqual({ to: "out", w: FIRST });
  });
  it("held still before it is let go, it has no speed left, however fast it came", () => {
    const came = [{ x: 1200, t: 0 }, { x: 900, t: 40 }, { x: 700, t: 80 }];
    expect(speed(came, { x: 700, t: 220 })).toBe(0);
    expect(speed(came, { x: 700, t: 84 })).toBeCloseTo(500 / 84);
    // (To the right: back in.)
    expect(speed([{ x: 100, t: 0 }], { x: 160, t: 60 })).toBe(-1);
    expect(speed([{ x: 100, t: 0 }], { x: 160, t: 2 })).toBe(0);
  });
  it("settles in 180 to 320 ms, by how far it has to go", () => {
    expect(msFor(0)).toBe(180);
    expect(msFor(100)).toBeGreaterThan(180);
    expect(msFor(2000)).toBe(320);
  });
});

it("stands as the tucked one until it is pointed at, as the whole one from its least width", () => {
  expect(tuckedness(TUCK)).toBe(1);
  expect(tuckedness(PEEK)).toBe(1);
  expect(tuckedness((PEEK + CARD_LEAST) / 2)).toBeCloseTo(0.5);
  // (A card's page may be a little narrower than a board's own: whole at that width too.)
  expect([tuckedness(CARD_LEAST), footUp(CARD_LEAST)]).toEqual([0, 0]);
  expect(tuckedness(LEAST)).toBe(0);
  expect(tuckedness(900)).toBe(0);
});

it("never crosses the note sizes at the corner: they are out of its way before its foot comes down", () => {
  // (They stand 22 px from the edge, up to 52 px above the window's foot: SizeControl.)
  for (let x = TUCK; x <= 1440; x++) {
    const over = FOOT * footUp(x) >= 52 + 8;
    const aside = 22 + cornerAway(x) >= x + 8;
    expect(over || aside, `${x} px out`).toBe(true);
  }
  expect([cornerAway(TUCK), cornerAway(PEEK), cornerAway(FIRST)]).toEqual([0, 0, FIRST]);
  expect([footUp(PEEK), footUp(LEAST)]).toEqual([1, 0]);
  // (Over a board's notes they end where the notes end, 12 px further from the sheet.)
  expect([cornerAway(PEEK, true), cornerAway(480, true)]).toEqual([0, 492]);
});

it("knows where a Wall's tools land: in the middle, clear of the corner, never off the Wall", () => {
  expect(dockAt(1440, 400, 1200)).toBe(520);
  expect(dockAt(908, 400, 620)).toBe(204);
  expect(dockAt(500, 400, 300)).toBe(16);
});

it("a Wall's tools go along with the sheet, never over the note sizes on their way", () => {
  const [stage, dock, corner] = [1440, 390, 350];
  for (const [x0, to] of [[FIRST, TUCK], [TUCK, FIRST], [300, TUCK]]) {
    const away = (x: number) => stage - 22 - corner - cornerAway(x);
    const wide = (x: number) => stage - (x > TUCK ? x : 0);
    const [from, lands] = [dockAt(wide(x0), dock, away(x0)), dockAt(wide(to), dock, away(to))];
    for (const p0 of [0, 0.2]) {
      const start = (x0 - to * p0) / (1 - p0);
      const way = dockWay({ from, lands, dock, p0, corner: (p) => away(start + (to - start) * p) });
      expect(way.length).toBe(25);
      expect(way[24]).toBeCloseTo(lands);
      way.forEach((left, i) => i / 24 >= p0 && left > 16 && expect(left + dock).toBeLessThanOrEqual(away(start + ((to - start) * i) / 24) - 16 + 0.001));
    }
  }
});

it("a card is seen again where it was as its page goes from whole to beside, clear of the note sizes at the foot; else a third down", () => {
  const view = { top: 250, h: 640 };
  expect(cardSpot(130, view, 301)).toBe(301);
  // (Too low: 80 px over the foot. Under the board's top already: as it was.)
  expect(cardSpot(130, view, 746)).toBe(250 + 640 - 80 - 130);
  expect(cardSpot(130, view, 262)).toBe(262);
  expect(cardSpot(130, view, null)).toBe(250 + 640 / 3);
  // (Taller than the room: its top in sight.)
  expect(cardSpot(900, view, null)).toBe(280);
});
