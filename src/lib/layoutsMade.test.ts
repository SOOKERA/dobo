// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's layouts made one at a time at start-up (full audit F8, regressions L2).
import { describe, expect, it } from "vitest";
import { nextToMake, withMade } from "./layoutsMade";

describe("the Calendar's layouts made one at a time", () => {
  it("after the one showing, the others in their order, one per task", () => {
    expect(nextToMake(["week"])).toBe("agenda");
    expect(nextToMake(["week", "agenda"])).toBe("month");
    expect(nextToMake(["agenda"])).toBe("week");
    expect(nextToMake(["agenda", "week", "month"])).toBeNull();
  });
  it("one switched to before its turn is made at once, never twice", () => {
    expect(withMade(["agenda"], "month")).toEqual(["agenda", "month"]);
    expect(withMade(["agenda", "month"], "month")).toEqual(["agenda", "month"]);
  });
});
