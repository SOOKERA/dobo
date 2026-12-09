// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The header's gliding lists take a new list only when what shows changes (full audit F8, speed M8).
import { describe, expect, it } from "vitest";
import { sameEntries } from "./nextLine";

describe("the same entries", () => {
  const a = { id: 1 };
  const b = { id: 2 };
  it("the same objects in the same order are the same list, a new array or not", () => {
    expect(sameEntries([a, b], [a, b])).toBe(true);
    expect(sameEntries([], [])).toBe(true);
  });
  it("another order, another length or another object (a line edited) is a new list", () => {
    expect(sameEntries([a, b], [b, a])).toBe(false);
    expect(sameEntries([a], [a, b])).toBe(false);
    expect(sameEntries([a, b], [a, { id: 2 }])).toBe(false);
  });
});
