// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the pieces of "This is a…" share: a unit as each language writes it, the types named in both, what is
// remembered of a thing's details, and a thing just told what it is.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let w: typeof import("./kindWords.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  w = await import("./kindWords.svelte");
});
afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));
const note = (title: string) => s.store.notes.find((n) => n.title === title)!;

describe("a unit", () => {
  it("after a space, but a degree and the English %", () => {
    expect(["€", " kg ", "h", "%", "°C", "", "  "].map((u) => w.unitAfter(u, "en"))).toEqual([" €", " kg", " h", "%", "°C", "", ""]);
    expect(w.unitAfter("%", "fr")).toBe(" %");
  });
  it("typed, shown and read back the same", async () => {
    const { readNumber, showNumber } = await import("./cells");
    for (const typed of ["€", "%", "kg", "°"]) {
      const unit = w.unitAfter(typed, "en");
      expect(readNumber(showNumber(1250.5, { unit, decimals: 2 }), unit)).toBe(1250.5);
    }
  });
});

describe("the types", () => {
  it("every one that can be asked for has its word in both languages, none said twice", async () => {
    const { tIn } = await import("./i18n.svelte");
    for (const lang of ["en", "fr"] as const) {
      const words = w.FIELD_TYPES.map((x) => tIn(lang, w.typeWord(x)));
      expect(new Set(words).size, words.join()).toBe(w.FIELD_TYPES.length);
      expect(words.join()).not.toContain("(");
    }
  });
  it("a link, its other side and a calculation stay what they are", () => {
    expect((["text", "number", "date", "choice", "tick", "web", "link", "back", "calc"] as const).filter((type) => w.changesType({ type }))).toEqual(["text", "number", "date", "choice", "tick", "web"]);
  });
});

describe("a thing's details, as last seen", () => {
  it("are its own, by whatever it is asked; the oldest let go", () => {
    const dune = { note: note("Dune").id };
    expect(w.seenCells(dune)).toBeUndefined();
    const cells = { f: "Frank Herbert" };
    w.sawCells(dune, cells);
    expect(w.seenCells({ address: s.store.thingOf(dune)!.address })).toBe(cells);
    expect(w.seenCells({ note: note("Kitchen").id })).toBeUndefined();
    // (A note nothing is known of has no address: nothing kept, nothing thrown.)
    w.sawCells({ note: -1 }, cells);
    expect(w.seenCells({ note: -1 })).toBeUndefined();
  });
});

describe("just told what it is", () => {
  it("is known for a moment only: a page opened later takes nothing by surprise", async () => {
    vi.useFakeTimers();
    w.fresh.given({ note: note("Dune").id });
    expect(w.fresh.note).toBe(note("Dune").id);
    vi.advanceTimersByTime(1000);
    expect(w.fresh.note).toBeNull();
  });
});

describe("a kind made by a word", () => {
  it("has the symbol its name says, its thing is one, and one Undo takes both back", async () => {
    const { symbolFor } = await import("./symbols");
    const of = { note: note("Workshop").id };
    const id = await k.makeKind("Place", { of, symbol: symbolFor("Place") });
    expect(s.store.kindOf(of.note)).toMatchObject({ id, name: "Place", symbol: "place" });
    await s.store.undo();
    expect(s.store.kindOf(of.note)).toBeUndefined();
    expect(k.liveKinds().map((x) => x.name)).not.toContain("Place");
  });
});
