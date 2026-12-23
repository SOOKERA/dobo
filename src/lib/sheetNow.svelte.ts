// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The page beside the board as its tour reads it (components/page/PageTourBeside.svelte): which board's
// sheet shows, where it is (tucked, pointed at, in the hand, out), whether it rests, whether a page or a
// view is over it; and the one thing the tour asks of it: to peek out a little while its first station
// shows, and back. Told by the sheet itself (Sheet.svelte). Nothing here runs at import.

export type SheetAt = "tucked" | "peek" | "hand" | "out";

export interface SheetShown {
  /** (-1: a main board, All.) */
  board: number;
  /** The card whose page is in it (null: the board's own page). */
  card: number | null;
  at: SheetAt;
  /** Out and still: not on its way anywhere. */
  resting: boolean;
  /** A page shown whole, or Recent, is over it. */
  under: boolean;
}

class SheetNow {
  /** The sheet showing (null: none). */
  now = $state.raw<SheetShown | null>(null);
  /** Out a little (`on`), or tucked again, when it is tucked or peeking: lent by the sheet showing. */
  peek: ((on: boolean) => Promise<void>) | null = null;
  /** Tucked, or out and still: where its tour can be taken. Reactive. */
  get still(): boolean {
    const s = this.now;
    return !!s && !s.under && (s.at === "tucked" || (s.at === "out" && s.resting));
  }
}
export const sheetNow = new SheetNow();
