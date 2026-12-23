// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A line's words with its link's name: the same cases as Rust's (links.rs `with_link`).
import { describe, expect, it, vi } from "vitest";
import cases from "./lineWords.cases.json";
import { withLink } from "./lineWords";
import { detailOf, toldApart } from "./searchWriting";

// (Words alone here: no store, no line has a link.)
vi.mock("./store.svelte", () => ({ store: { linkOfLine: () => undefined } }));
vi.mock("./links.svelte", () => ({ thingLook: () => null }));

describe("a line's words, then its link's name", () => {
  for (const c of cases) it(JSON.stringify([c.words, c.name]), () => expect(withLink(c.words, c.name)).toBe(c.says));
});

describe("results that would read the same", () => {
  const hit = (text: string, path: string[], where = "") => ({ text, path, where });
  it("two of one name on boards of one name keep the folder that tells them apart", () => {
    const [a, b, c] = toldApart([hit("Launch", ["Work", "Studio", "Photos"]), hit("launch", ["Work", "Suppliers", "Photos"]), hit("Launch", ["Work", "Website"])]);
    expect([a.path, b.path, c.path]).toEqual([["Work", "Studio › Photos"], ["Work", "Suppliers › Photos"], ["Work", "Website"]]);
  });
  it("one of a name, or two in the very same place: as they are", () => {
    const same = [hit("Launch", ["Work", "Photos"]), hit("Launch", ["Work", "Photos"]), hit("Words", ["Work", "Website"])];
    expect(toldApart(same)).toEqual(same);
  });
  it("as far up as it takes", () => {
    const [a, b] = toldApart([hit("X", ["Work", "A", "Old", "Photos"]), hit("X", ["Work", "B", "Old", "Photos"])]);
    expect([a.path, b.path]).toEqual([["Work", "A › Old › Photos"], ["Work", "B › Old › Photos"]]);
    const [c, d] = toldApart([hit("X", ["Work", "Photos"]), hit("X", ["Personal", "Photos"])]);
    expect([c.path, d.path]).toEqual([["Work › Photos"], ["Personal › Photos"]]);
  });
  it("a hit in a detail is told by its block", () => expect([detailOf("detail:ab12"), detailOf("b1")]).toEqual(["ab12", null]));
});
