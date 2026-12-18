// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board's speed rules from the whole-app fix round (fixer C2): a big board is made a few notes
// at a time, the notes in sight first (speed M4 b; the order itself: boardSlices.test.ts); a note
// size change reads nothing on the page for notes standing still; no `:has()` rule looks through
// the notes; a jump's glow is only for the jump just made.
import { describe, expect, it } from "vitest";
import { raiseSlot } from "./raiseSlot";

const SRC = import.meta.glob<string>("/src/components/*.svelte", { query: "?raw", import: "default", eager: true });
const src = (name: string) => SRC[`/src/components/${name}.svelte`];
/** The component's style block alone, its comments left out. */
const css = (name: string) => src(name).slice(src(name).indexOf("<style")).replace(/\/\*[\s\S]*?\*\//g, "");

/** A stand-in for the page: an element with a dataset, inside (or not) a note's slot. */
function el(slot: { dataset: Record<string, string> } | null) {
  return { closest: (sel: string) => (sel === "[data-note-slot]" ? slot : null) } as unknown as HTMLElement;
}

describe("a menu open in a note lifts its note (no `:has()`)", () => {
  it("lifts the slot while any menu or card is on the page, and lets it go after the last", () => {
    const slot = { dataset: {} as Record<string, string> };
    const a = raiseSlot(el(slot));
    expect(slot.dataset.raised).toBe("1");
    // (A card swapped in over the menu: both on the page during the swap.)
    const b = raiseSlot(el(slot));
    expect(slot.dataset.raised).toBe("2");
    a!.destroy();
    expect(slot.dataset.raised).toBe("1");
    b!.destroy();
    expect(slot.dataset.raised).toBeUndefined();
  });

  it("does nothing outside a note (the Calendar, the Inbox, the warm-up off the page)", () => {
    expect(raiseSlot(el(null))).toBeUndefined();
  });

  it("every menu or card that opens in a note says so, and the board lifts by it", () => {
    for (const name of ["ItemMenu", "NoteMenu", "RepeatHistory", "WhenCalendar"]) expect(src(name), name).toMatch(/use:raiseSlot/);
    expect(src("Board")).toMatch(/data-note-slot/);
    expect(css("Board")).toMatch(/\.slot:global\(\[data-raised\]\)/);
  });

  it("no rule on the board's notes looks through them with `:has()`", () => {
    for (const name of ["Board", "NoteCard", "ItemRow", "IdeaRow", "AddLine"]) expect(css(name), name).not.toMatch(/:has\(/);
    // (The offered time and the steps' ring say they are there by a class, kept through their way out.)
    expect(css("ItemRow")).toMatch(/\.row\.offered \{/);
    expect(css("ItemRow")).toMatch(/\.box\.traced:focus-visible/);
    expect(src("ItemRow")).toMatch(/class="offer"[\s\S]{0,120}use:present=\{setOffered\}/);
    expect(src("ItemRow")).toMatch(/class="trace"[^>]*use:present=\{setTraced\}/);
  });
});

describe("a note size change on a big board (fix round, note size)", () => {
  it("the note's open height is set on the layer that reads it, never on the whole card", () => {
    const card = src("NoteCard").match(/<article[\s\S]*?>/)![0];
    expect(card).not.toMatch(/--open-h/);
    expect(src("NoteCard")).toMatch(/class="done-layer"[^>]*style:--open-h=/);
  });

  it("the notes standing still are taken from where they were put, not looked at on the page", () => {
    const board = src("Board");
    const snap = board.slice(board.indexOf("let placed = new Map"), board.indexOf("$effect(() => {\n    const l = layout;"));
    // (A glide just over counts as still: last smoothness fix round, board, `moving`.)
    expect(snap).toMatch(/const rest = at && \(unseenRound \|\| \(!moving\(id\)/);
    // (The page is looked at only for one gliding, carried or going: after the `still` test.)
    expect(snap.indexOf("getBoundingClientRect")).toBeGreaterThan(snap.indexOf("const still"));
    // (Its measuring takes the observer's size, no read of the page.)
    expect(board).toMatch(/entry\.borderBoxSize\?\.\[0\]\?\.blockSize/);
  });
});

describe("a big board made a few notes at a time (speed M4 b)", () => {
  it("shows a note only once made, makes the start-up's board in slices too, and the notes in sight before the first frame", () => {
    const board = src("Board");
    // (And only once the board knows its width: smoothness round G2.)
    expect(board).toMatch(/\{#if note && p && lw > 0 && \(whole \|\| made\.has\(id\)\)\}/);
    // (The start-up's board was made whole until the smoothness round, S20: boardSmoothG2.test.ts.)
    expect(board).toMatch(/let whole = \$state\(false\)/);
    // (In sight: made, then measured at once, in the same task.)
    expect(board).toMatch(/await makeNow\(ids\);\s*if \(gone\) return;\s*measureNow\(ids\);/);
    // (Under the Calendar, out of sight: whole.)
    expect(board).toMatch(/closest\("\.board-place\[data-away\]"\)\) return finish\(\)/);
  });

  it("a jump's glow is for the jump just made: a note made again later never scrolls the board back to it", () => {
    expect(src("NoteCard")).toMatch(/if \(Date\.now\(\) - g\.at > GLOW_FRESH_MS\) return;/);
  });
});
