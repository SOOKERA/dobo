// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board held where it was seen through the Calendar's way in and out (full audit F8: the
// regressions report's M1 and M2), and the scroll's anchoring held off by two at once (L5).
import { describe, expect, it } from "vitest";
import { holdAnchor, holdBy, letGo, placeOnOpening } from "./boardHold";

describe("the board held where it was seen", () => {
  it("is moved by what pushed it, whatever hold it already has", () => {
    // (The path bar's room opening 50 px above it: held 50 px up.)
    expect(holdBy(492, 542, 0)).toBe(-50);
    // (Already held 30 px up, seen 20 px low: 50 px up in all.)
    expect(holdBy(492, 512, -30)).toBe(-50);
    // (The room closing again under the hold: it lets go as the room does.)
    expect(holdBy(492, 472, -50)).toBe(-30);
  });
  it("needs no hold within half a pixel", () => {
    expect(holdBy(492, 492.3, 0)).toBe(0);
    expect(holdBy(492, 491.8, 0.1)).toBe(0);
  });
  it("let go, what is left of the hold goes into the scroll (never above its top)", () => {
    // (Held 50 px up, then let go: scrolled 50 px further, the board where it is.)
    expect(letGo(330, -50)).toBe(380);
    expect(letGo(0, 20)).toBe(0);
    expect(letGo(100, 20)).toBe(80);
  });
});

describe("the scroll's anchoring held off", () => {
  const el = () => ({ style: { overflowAnchor: "" } }) as unknown as HTMLElement;
  it("comes back on only once every holder has let go, whichever ends first", () => {
    const s = el();
    const look = holdAnchor(s);
    const swap = holdAnchor(s);
    expect(s.style.overflowAnchor).toBe("none");
    swap();
    expect(s.style.overflowAnchor).toBe("none");
    look();
    expect(s.style.overflowAnchor).toBe("");
  });
  it("a release works once", () => {
    const s = el();
    const a = holdAnchor(s);
    const b = holdAnchor(s);
    a();
    a();
    expect(s.style.overflowAnchor).toBe("none");
    b();
    expect(s.style.overflowAnchor).toBe("");
  });
  it("each scroller has its own holders", () => {
    const s = el();
    const t = el();
    const a = holdAnchor(s);
    holdAnchor(t);
    a();
    expect(s.style.overflowAnchor).toBe("");
    expect(t.style.overflowAnchor).toBe("none");
  });
});

describe("the place the board comes back to", () => {
  const had = { top: 300, y: 193, pinned: true };
  const seen = { top: 300, y: 198, pinned: true };
  it("is where it was seen as the Calendar opens", () => {
    expect(placeOnOpening(seen, had, false)).toBe(seen);
  });
  it("opened again as it was still coming back (or going): the place it had, never a few px off", () => {
    expect(placeOnOpening(seen, had, true)).toBe(had);
    expect(placeOnOpening(null, had, false)).toBe(had);
  });
});
