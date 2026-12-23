// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What every piece of a list is given (ListBlock.svelte gives it): the same for a table, cards, a short
// list, its head and its foot, so that none of them asks another.
import type { ListData, ListLine } from "../../lib/lists.svelte";
import type { DeskSpot } from "../../lib/desk.svelte";
import type { ListSettings } from "../../lib/writing/types";

export interface ListParts {
  /** Its settings, as the page has them. */
  list: ListSettings;
  data: ListData;
  /** The lines it shows, filtered and in order (`data.shown(list)`). */
  lines: readonly ListLine[];
  /** Its settings can't be changed here: an archived note's page, a newer Dobo's. (What is in its cells can:
   * those are the things' own.) */
  readOnly: boolean;
  /** Settings changed, kept in the page. `hand`: by the list's own buttons, so its head stays where it is
   * (lib/inView.svelte.ts `change`). */
  set: (patch: Partial<ListSettings>) => void;
  /** Esc: the keyboard goes back to the words of the page. */
  leave: () => void;
}

/** Where a list is drawn: whole on a page, short beside the board, on a Wall, or when it has little room
 * (6-project against 8-narrow). */
export interface ListRoom {
  spot: DeskSpot;
  short: boolean;
  /** How wide it is (px; 0: not known yet). */
  width: number;
}
/** Narrower than this, a board's list is short (docked). */
export const SHORT_UNDER = 460;
/** The page's side the list in `el` stands on (WritingHost says it: `data-spot`). */
export const spotOf = (el: Element): DeskSpot => (el.closest<HTMLElement>("[data-spot]")?.dataset.spot as DeskSpot | undefined) ?? "full";
