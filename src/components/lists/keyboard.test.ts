// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { nextTo } from "./keyboard";

describe("the keyboard's line gone", () => {
  it("the one now in its place, else the last, else none", () => {
    expect(nextTo([1, 2, 3, 4], [1, 3, 4], 2)).toBe(3);
    expect(nextTo([1, 2, 3, 4], [1, 2, 3], 4)).toBe(3);
    expect(nextTo([1, 2, 3, 4], [1], 3)).toBe(1);
    expect(nextTo([1], [], 1)).toBeNull();
  });
  it("in another order meanwhile: still one that was beside it", () => {
    expect(nextTo([1, 2, 3, 4], [4, 1, 3], 2)).toBe(3);
    expect(nextTo([1, 2, 3], [9, 8], 2)).toBe(9);
  });
});
