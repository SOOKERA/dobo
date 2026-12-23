// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How a note stands, from its own tasks and nothing else (6-project): how many are done, when the next
// one is, and whether it is late, under way, not started or done. Steps aren't counted, as nowhere else;
// a note with no task says nothing.
import type { Item } from "./types";

export type Standing = "late" | "under" | "none" | "done";
/** From the one that asks for you most to the one that asks nothing: the order a list sorts them in. */
export const STANDINGS: readonly Standing[] = ["late", "under", "none", "done"];

export interface TaskFacts {
  done: number;
  all: number;
  /** The first time among the tasks not done, gone by or to come (ms); null: none has one. */
  next: number | null;
  /** Null: it has no task. */
  standing: Standing | null;
}
const NONE: TaskFacts = Object.freeze({ done: 0, all: 0, next: null, standing: null });

/** `lines`: its lines (`store.itemsByNote`); `now`: ms. */
export function taskFacts(lines: readonly Pick<Item, "kind" | "done_at" | "due_at" | "parent_id">[], now: number): TaskFacts {
  let [done, all] = [0, 0];
  let next: number | null = null;
  for (const i of lines) {
    if (i.kind !== "task" || i.parent_id != null) continue;
    all++;
    if (i.done_at != null) done++;
    else if (i.due_at != null && (next == null || i.due_at < next)) next = i.due_at;
  }
  if (!all) return NONE;
  return { done, all, next, standing: done === all ? "done" : next != null && next < now ? "late" : done ? "under" : "none" };
}
