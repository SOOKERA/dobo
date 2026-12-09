// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The note seen at the board's top as the Calendar opens: the note size changed in the Calendar
// (its A A A corner), the board comes back to that same note, the same part of it at the top, not
// to the same pixels (which, the notes grown or shrunk, showed another one). Last fix round, L4.

/** A note on the page: its id and its box (the window's pixels). */
export interface NoteBox {
  id: string;
  top: number;
  bottom: number;
  left: number;
}

/** The note at the view's top (`line`: the view's top, clear of its fade): the one across that
 * line (the leftmost); none (a gap between notes there), the highest starting under it, then the
 * leftmost. Null: none. */
export function topNote(notes: readonly NoteBox[], line: number): NoteBox | null {
  const first = (list: readonly NoteBox[], byLeft: boolean) => {
    let best: NoteBox | null = null;
    for (const n of list) {
      const [a, b] = byLeft ? [n.left, best?.left ?? 0] : [n.top, best?.top ?? 0];
      const [c, d] = byLeft ? [n.top, best?.top ?? 0] : [n.left, best?.left ?? 0];
      if (!best || a < b - 0.5 || (Math.abs(a - b) <= 0.5 && c < d)) best = n;
    }
    return best;
  };
  return first(notes.filter((n) => n.top <= line && n.bottom > line), true) ?? first(notes.filter((n) => n.top > line), false);
}

/** The note seen then: from the board's top (`at`) with its height (`h`), how far the view's top
 * was into it (`off`, negative above it; all the window's pixels), and the notes' size then. */
export interface SeenNote {
  id: string;
  at: number;
  h: number;
  off: number;
  zoom: number;
  /** The top's part at the notes' size then (the Inbox over the notes; 0: among them). */
  band: number;
  /** The board's own room at the notes' top then (its scroller's padding, at the notes' size). */
  pad: number;
}

/** How much further down the board's scroll goes for the same part of that note to be at the
 * view's top again (`now`: the note from the board's top and its height now; null, gone): what
 * is above it grew or shrank, and the part of it above the view's top with it. 0: the same size. */
export function noteShift(seen: SeenNote | null, zoom: number, now: { at: number; h: number } | null): number {
  if (!seen || seen.zoom === zoom || !now || !seen.h) return 0;
  return now.at - seen.at + seen.off * (now.h / seen.h - 1);
}
