// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How a view's path ("Settings › Work hours", ViewHeader) fits its row, from the widths of an
// unseen copy of it: the middle levels fold into "…" first; when even the first level, "›" and
// the current page can't all be whole, the earlier levels go (‹ Back already says where it
// leads); a current page too long for the row on its own takes a step smaller before it is cut
// ("Nouveautés depuis Dobo 1.2.2" at the narrowest window). Each of those is taken only when it
// makes the current page whole: a level given up or a size lost for a page cut anyway buys
// nothing, so the path then stays as it was, the current page shortened with "…".

/** (In px, exact: rounded, a path a hair too long would count as fitting.) */
export interface PathWidths {
  /** The row's room for the path. */
  room: number;
  /** The whole path, every level. */
  whole: number;
  /** Each level's own width, first to current. */
  parts: number[];
  /** "›" and "…", and the gap on each side of a "›". */
  sep: number;
  dots: number;
  gap: number;
  /** The least the first level takes on screen when more follow (its cell's 2.6em, wider than
   * a short name such as "Style"). */
  floor?: number;
  /** The current page's size (in px: "tight" draws it TIGHT_STEP smaller). */
  big?: number;
  /** Every name a current page that follows the scroll takes in turn (Settings' sections): the
   * path is fitted for the widest of them (and for the one shown, a search, if wider), so its
   * shape holds still while you scroll. */
  steady?: number[];
  /** A view that sizes the path to its words (its room follows what is shown), or one whose
   * first level carries the meaning (the Viewer: which note): folds only. */
  fit?: boolean;
}

export interface PathFit {
  fold: boolean;
  alone: boolean;
  tight: boolean;
}

/** How much smaller "tight" draws the current page (ViewHeader: big − 2 px). */
export const TIGHT_STEP = 2;

export function pathFit(w: PathWidths): PathFit {
  const n = w.parts.length;
  // (The browser cuts a level short of its words by the least bit, and the earlier ones first: no
  // slack while there are several, but what rounding leaves between equal sums.)
  const room = w.room + (n > 1 ? 1 / 32 : 1);
  const first = n > 1 ? Math.max(w.parts[0] ?? 0, w.floor ?? 0) : (w.parts[0] ?? 0);
  const shown = w.parts[n - 1] ?? 0;
  const last = Math.max(shown, ...(w.steady ?? []));
  const whole = w.whole + (n > 1 ? first - (w.parts[0] ?? 0) : 0) + last - shown;
  const fold = n > 2 && whole > room;
  const least = first + w.sep + last + 2 * w.gap + (fold ? w.dots + w.sep + 2 * w.gap : 0);
  if (w.fit) return { fold, alone: false, tight: false };
  // The current page a step smaller (text scales with its size).
  const big = w.big ?? 22;
  const small = (last * (big - TIGHT_STEP)) / big;
  const tight = last > room && small <= room;
  const alone = n > 1 && least > room && (last <= room || tight);
  return { fold, alone, tight };
}
