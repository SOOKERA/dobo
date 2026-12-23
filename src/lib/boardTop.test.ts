// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { FADE, PIN_FROM, TOP_BACK, TOP_MOST, UNPIN_UNDER, keepTop, topRoom } from "./boardTop";

describe("the board's top that stays in sight", () => {
  const small = 120;
  it("stays from a tall enough board, and goes back to scrolling only well under it", () => {
    expect(keepTop(false, PIN_FROM, small)).toBe(true);
    expect(keepTop(false, PIN_FROM - 1, small)).toBe(false);
    // (Between the two, it stays as it was: no flicker as the window is resized round the line.)
    expect(keepTop(true, PIN_FROM - 1, small)).toBe(true);
    expect(keepTop(true, UNPIN_UNDER, small)).toBe(true);
    expect(keepTop(true, UNPIN_UNDER - 1, small)).toBe(false);
  });
  it("scrolls with the notes when it would take too much of the board (a long open Inbox)", () => {
    expect(TOP_MOST).toBe(0.55);
    expect(TOP_BACK).toBe(0.45);
    const h = 600;
    expect(keepTop(true, h, h * TOP_MOST)).toBe(true);
    expect(keepTop(true, h, h * TOP_MOST + 1)).toBe(false);
    // (Back again only once it takes clearly less: an Inbox folding, never one on the line.)
    expect(keepTop(false, h, h * TOP_MOST)).toBe(false);
    expect(keepTop(false, h, h * TOP_BACK)).toBe(true);
    expect(keepTop(false, h, h * TOP_BACK + 1)).toBe(false);
    expect(keepTop(true, h, 0.5 * h)).toBe(true);
  });
  it("brings things into view clear of the fade, only where the top stays", () => {
    const board = (pinned: boolean) => ({ classList: { contains: (c: string) => pinned && c === "pinned" } }) as unknown as Element;
    expect(topRoom(board(false), 8)).toBe(8);
    expect(topRoom(board(true), 8)).toBeGreaterThan(FADE);
    expect(topRoom(board(true), 60)).toBe(60);
    expect(topRoom(null, 12)).toBe(12);
  });
});
