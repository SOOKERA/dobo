// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The choices Settings › Calendar offers, in their order, with their words (calendarSettings.ts
// reads what they write): the layout it opens on, and the names beside each line. The Calendar's
// own menu can offer the same (one setting each).
import type { Key } from "./i18n.svelte";
import type { CalendarNames } from "./agenda";
import type { CalendarLayout, CalendarOpenOn } from "./calendarSettings";

const LAYOUT_NAME: Record<CalendarLayout, Key> = { agenda: "Agenda", week: "Week", month: "Month" };

/** "Opens on": the last one used, then each layout there is (agendaView.ts `LAYOUTS_BUILT`).
 * Empty while there is only one: nothing to choose. */
export function openOnChoices(built: readonly CalendarLayout[]): [CalendarOpenOn, Key][] {
  if (built.length < 2) return [];
  return [["last", "Last used"], ...built.map((l): [CalendarOpenOn, Key] => [l, LAYOUT_NAME[l]])];
}

/** "Names on each line": none, the note's, or the whole way to it (the default). */
export const NAMES_CHOICES: readonly [CalendarNames, Key][] = [
  ["none", "None (names)"],
  ["note", "Note"],
  ["path", "Full path"],
];
