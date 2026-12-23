// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Whether a card's name keeps to one line of its head (NoteCard.svelte), worked out from its words, never read
// from the page: in a wide card, a name on two lines has its count under it, as every narrow card has.

/** Up to this wide, a card's count is always under its name (NoteCard's `@container`). */
export const NARROW_HEAD = 320;
/** What a head has besides its name (px): its edge and padding, its dot and the gaps; then what is at its end,
 * its lines mark, or "⋯" and the fold arrow. */
const SIDES = 2 + 18 + 24 + 2 * 8;
const MARK = 28;
const BUTTONS = 28 + 8 + 28;

let pen: CanvasRenderingContext2D | null | undefined;
let known = new Map<string, number>();
if (typeof document !== "undefined") document.fonts?.addEventListener?.("loadingdone", () => (known = new Map()));
function nameWide(name: string): number {
  let w = known.get(name);
  if (w === undefined) {
    if (pen === undefined) pen = typeof document === "undefined" || !document.createElement ? null : document.createElement("canvas").getContext("2d");
    if (pen) pen.font = '600 18px "Newsreader Variable", Georgia, serif';
    w = pen ? pen.measureText(name).width : name.length * 8.6;
    if (known.size > 2000) known.clear();
    known.set(name, w);
  }
  return w;
}
export const headWraps = (name: string, card: number, paged: boolean): boolean => nameWide(name) > card - SIDES - (paged ? MARK : BUTTONS);
