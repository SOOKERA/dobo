// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The header's lists that glide their entries (NextLine's three timed tasks, NowCard's
// reminders): a new list only when what shows changes, so their entries are measured then only.

/** The same entries, the same objects, in the same order. */
export function sameEntries<T>(a: readonly T[], b: readonly T[]): boolean {
  return a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
}
