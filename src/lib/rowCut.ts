// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A line's words under its buttons: they fade out just before them (a mask on the words, ItemRow
// and IdeaRow), and nothing is painted over the line, whatever its paper, its tint or the colour it
// takes as it is pointed at. Only a line pointed at is masked: measured as the pointer comes in.

/** Is this the pointer (or the keyboard) coming into the row, or leaving it? Not moving inside. */
export const crosses = (e: PointerEvent | FocusEvent) => !(e.relatedTarget instanceof Node && (e.currentTarget as Element).contains(e.relatedTarget));

/** How much of the words' right end the row's buttons cover (0: none of it; the row's own px, at any
 * zoom of a Wall). */
export function coveredBy(row: HTMLElement | null | undefined): number {
  const text = row?.querySelector<HTMLElement>(":scope > .text, :scope > .idea-text");
  const first = row?.querySelector<HTMLElement>(":scope > .acts > button");
  if (!text || !first) return 0;
  // (The buttons' own place is in their group, itself placed in the row.)
  const group = first.parentElement!;
  const left = group.offsetLeft + (first.offsetParent === group ? first.offsetLeft : first.offsetLeft - group.offsetLeft);
  return Math.max(0, text.offsetLeft + text.offsetWidth - left + 2);
}
