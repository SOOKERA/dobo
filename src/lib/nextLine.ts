// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The header's lists that glide their entries (NextLine's three timed tasks, NowCard's
// reminders): a new list only when what shows changes, so their entries are measured then only.
import type { Item, Note } from "./types";

/** The same entries, the same objects, in the same order. */
export function sameEntries<T>(a: readonly T[], b: readonly T[]): boolean {
  return a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
}

/** One entry of Next: a timed task, or the note "Up next" (the Wall W3b), which goes first. */
export interface NextEntry {
  key: string;
  item?: Item;
  up?: Note;
}

/** Next's entries: the note Up next (if any) in front of the timed tasks; the entries of `was`
 * given again where they are the same (the same task, the same note as it is). */
export function nextEntries(up: Note | undefined, timed: readonly Item[], was: readonly NextEntry[]): NextEntry[] {
  const old = new Map(was.map((e) => [e.key, e]));
  const keep = (e: NextEntry): NextEntry => {
    const o = old.get(e.key);
    return o && o.item === e.item && o.up === e.up ? o : e;
  };
  const list = [...(up ? [keep({ key: `up:${up.id}`, up })] : []), ...timed.map((it) => keep({ key: `item:${it.id}`, item: it }))];
  return sameEntries(list, was) ? (was as NextEntry[]) : list;
}
