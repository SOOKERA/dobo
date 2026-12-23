// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { nearFirst } from "./searchWriting";

describe("a quote in a narrow Search row starts near what was found", () => {
  const parts = [
    { text: "One photograph, one sentence, one button. The grain of the ", mark: false },
    { text: "oak", mark: true },
    { text: " should fill the first screen", mark: false },
  ];
  it("keeps a few whole words before the first mark, with … in front", () => {
    const out = nearFirst(parts, 18);
    expect(out[0].text).toBe("… The grain of the ");
    expect(out.slice(1)).toEqual(parts.slice(1));
  });
  it("leaves a short beginning, or none found, as it is", () => {
    expect(nearFirst([{ text: "the ", mark: false }, { text: "oak", mark: true }], 18)).toEqual([{ text: "the ", mark: false }, { text: "oak", mark: true }]);
    expect(nearFirst([{ text: "nothing", mark: false }], 18)).toEqual([{ text: "nothing", mark: false }]);
  });
});
