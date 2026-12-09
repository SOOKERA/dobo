// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's layouts made one at a time (CalendarView.svelte, full audit F8: the start-up's
// one big task, regressions L2): the one showing first, each other one in a task of its own
// after it; one switched to before then, at once.
import type { CalendarLayout } from "./calendarSettings";

/** The layouts in the order they are made after the one showing. */
const ORDER: readonly CalendarLayout[] = ["agenda", "week", "month"];

/** The next layout to make (null: all made). */
export function nextToMake(made: readonly CalendarLayout[]): CalendarLayout | null {
  return ORDER.find((l) => !made.includes(l)) ?? null;
}

/** The layouts made once `l` is to show (it is made at once if it isn't yet). */
export function withMade(made: readonly CalendarLayout[], l: CalendarLayout): CalendarLayout[] {
  return made.includes(l) ? [...made] : [...made, l];
}
