// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The time a Calendar line's edited words offer as its reminder (LineEdit). (Pre-release fix
// round, calendar L2: "Today 17:…" and « Aujourd’h… » read on a Week's slip before, cut by their
// ellipsis.)
import { daysFrom, formatDue, formatDueLong } from "./time";

/** Today's as its time alone ("17:00"), as the Calendar's lines say it; another day's as the board
 * offers it ("Tomorrow 09:00", "Thu 09:00"). */
export function offeredTime(due: Date, now: Date): string {
  return daysFrom(due, now) === 0 ? formatDue(due.getTime(), now) : formatDueLong(due.getTime(), now);
}
