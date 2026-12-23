// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// "Move to board…", the 1.5.7 audit's fix round (M1-M4, L1-L4): the picker stays where it opened
// as a folder opens or shuts (never placed again from scratch), the board stays still under the
// picker that took its note's menu's place, the rows typed never fold, the lit row always in
// sight, a field of spaces alone the tree as it was, the tree's folder colour its own, a space's
// arrow a wider press, and the field saying it opens a tree. (Played in a built preview; here, the
// parts that keep them so.)
import { describe, expect, it } from "vitest";

const files = import.meta.glob<string>(["/src/components/places/PlacePicker.svelte", "/src/components/NoteMenu.svelte", "/src/components/kinds/KindPick.svelte", "/src/lib/rightclick.svelte.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const src = (p: string) => files[p].replace(/\r\n/g, "\n");
const picker = src("/src/components/places/PlacePicker.svelte");

describe("Move to board…, the 1.5.7 fix round", () => {
  it("M1: placed once at its point, then kept there by its own size (no `again`, no timer)", () => {
    expect(picker).toMatch(/use:atPointer=\{\{ at, motion \}\} use:stay/);
    expect(picker).not.toMatch(/grown|again:/);
    expect(picker).toMatch(/new ResizeObserver\(fit\)/);
    expect(src("/src/lib/rightclick.svelte.ts")).not.toMatch(/again\?: unknown/);
  });

  it("M1, second audit F1 and F2: its top kept whichever side it opened on, moved up only past the foot", () => {
    // (Above its point too: a row just clicked stays under the pointer, the field never moves as
    // words are typed.)
    expect(picker).toMatch(/top = Math\.max\(lo, Math\.min\(top, hi - tall\)\);/);
    expect(picker).not.toMatch(/foot = Math\.min\(hi/);
  });

  it("M2: the menu's room under the notes is handed to the picker, let go once it has gone", () => {
    const menu = src("/src/components/NoteMenu.svelte");
    expect(menu).toMatch(/roomUnder\(sc, document\.createElement\("i"\), 0\)/);
    expect(menu).toMatch(/placeUi\.openPicker\(\{ x: r\.left, y: r\.top \}, what, keep\)/);
    expect(menu).toMatch(/handOver\(\{ note: note\.id \}\)/);
    expect(menu).toMatch(/handOver\(\{ wall: note\.id \}\)/);
    expect(picker).toMatch(/\$effect\(\(\) => \(\) => keep\?\.\(\)\)/);
    // ("This is a…" the same: its question takes the menu's place too.)
    expect(menu).toMatch(/const keep = holdRoom\(\);\s+onClose\(\);\s+l\.run\(\{ x: r\.left, y: r\.top \}, keep\);/);
    expect(src("/src/components/kinds/KindPick.svelte")).toMatch(/\$effect\(\(\) => \(\) => keep\?\.\(\)\)/);
  });

  it("M3: quiet is set in the same write as the words (a function binding, no delegated oninput)", () => {
    expect(picker).toMatch(/bind:value=\{\(\) => filter, \(v\) => \(typing\(\), \(filter = v\)\)\}/);
    expect(picker).not.toMatch(/oninput=\{typing\}/);
  });

  it("M4 and L1: the lit row shown as it moves; the words looked for are the folded ones", () => {
    expect(picker).toMatch(/untrack\(\(\) => void tick\(\)\.then\(\(\) => reveal\(i, inTree\)\)\)/);
    expect(picker).toMatch(/let tree = \$derived\(!!note && !words\);/);
    expect(picker).not.toMatch(/!filter\b/);
  });

  it("L2-L4: the tree's folders alone in the soft colour, a wider arrow, the field opens a tree", () => {
    expect(picker).toMatch(/\.opt\.tree\.folder:not\(\.current\) \{\n\s+color: var\(--soft\);/);
    expect(picker).not.toMatch(/\n {2}\.opt\.folder \{/);
    expect(picker).toMatch(/\.chev\.hit::before \{\n\s+content: "";\n\s+position: absolute;\n\s+inset: -6px -6px -6px -10px;/);
    expect(picker).toMatch(/aria-haspopup=\{tree \? "tree" : "listbox"\}/);
  });
});
