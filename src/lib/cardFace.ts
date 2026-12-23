// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a thing shows of itself on a list's card and in a short list (5-cards, 8-a): which two details, for
// the whole list at once, so that a row of cards compares like with like; its face, when it has no picture;
// its next task. Pure but for what it reads of the store.
import { cellWords, showNumber, sortOf } from "./cells";
import { thingLook } from "./links.svelte";
import { store } from "./store.svelte";
import type { ListData, ListLine } from "./lists.svelte";
import type { Item, ThingField } from "./types";
import type { ListSettings } from "./writing/types";

/** The two details a card has room for: `say`, words, on the left; `fact`, a figure, a date, on the right. */
export interface CardFields {
  say?: ThingField;
  fact?: ThingField;
}
const isFact = (f: ThingField) => ["number", "date"].includes(sortOf(f));
const isSaid = (f: ThingField) => ["text", "choice", "things"].includes(sortOf(f));
/** The detail the list goes by is always one of them: one sees why the cards are in that order. Then the
 * first of each sort, as the table has them. */
export function cardFields(data: ListData, list: Pick<ListSettings, "columns" | "sort">): CardFields {
  const cols = data.columns(list).flatMap((c) => c.field ?? []);
  const by = list.sort[0] && data.field(list.sort[0].by);
  const all = by ? [by, ...cols] : cols;
  return { say: all.find(isSaid) ?? all.find((f) => sortOf(f) === "web"), fact: all.find(isFact) };
}

/** A detail's words, and its name where a bare figure would say nothing ("Rating 5", but "1,920 €"). */
export function factOf(f: ThingField | undefined, line: ListLine): { name: string; text: string } | null {
  if (!f) return null;
  const cell = line.cells[f.id];
  const text = cellWords(f, cell, thingLook, { now: store.now });
  if (!text) return null;
  const bare = typeof cell === "number" && !f.options.unit && text === showNumber(cell, f.options);
  return { name: bare ? f.name : "", text };
}

/** Its next task: the first with a time, else the first there is (undefined: none left to do). */
export function nextTask(line: ListLine): Item | undefined {
  let next: Item | undefined;
  for (const i of store.itemsByNote.get(line.id) ?? []) {
    if (i.kind !== "task" || i.done_at != null || i.parent_id != null) continue;
    if (!next || (i.due_at != null && (next.due_at == null || i.due_at < next.due_at))) next = i;
  }
  return next;
}

/** Its first words, for a card without a picture: its page's, else its ideas, else nothing (its tasks are
 * on the card already). */
export function faceWords(line: ListLine): string {
  const page = store.pageOf(line.id)?.summary?.trim();
  if (page) return page;
  const ideas = (store.itemsByNote.get(line.id) ?? []).filter((i) => i.kind === "idea" && i.parent_id == null && i.text.trim());
  return ideas.map((i) => i.text.trim()).join("\n");
}
