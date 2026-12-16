// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Inbox strip's lines, in the order it shows them: by space (Work first, when All shows
// both), then tasks and ideas, as in a note (done tasks where they are, unless the Inbox note
// puts them last). The board's keys walk them in that
// order too.
import { store } from "./store.svelte";
import { doneOrder } from "./doneOrder";
import type { Item, Picture, Space } from "./types";

export interface InboxGroup {
  space: Space;
  tasks: Item[];
  ideas: Item[];
  pictures: Picture[];
}

const bySort = (a: Item, b: Item) => a.sort - b.sort || a.id - b.id;

export function inboxGroups(): InboxGroup[] {
  const notes = store.stripNotes;
  const spaces = [...new Set(notes.map((n) => n.space))];
  return spaces
    .map((space) => {
      const mine = notes.filter((n) => n.space === space);
      const top = mine.flatMap((n) => store.itemsByNote.get(n.id) ?? []).sort(bySort);
      return {
        space,
        // (Done last as the note is now: the strip's list of notes may hold an older copy.)
        tasks: doneOrder(top.filter((i) => i.kind === "task"), mine.some((n) => store.doneLastIds.has(n.id))),
        ideas: top.filter((i) => i.kind === "idea"),
        pictures: mine.flatMap((n) => store.picturesByNote.get(n.id) ?? []),
      };
    })
    .filter((g) => g.tasks.length || g.ideas.length || g.pictures.length);
}

/** Where the board's keyboard was on the Inbox as the board turned to its Wall (`item` null: its
 * head), and where it is put back once the columns show again: there, if the Inbox still shows that
 * line (`lines`), else on its head (a line undone, put in a note or folded away meanwhile: the keys
 * would act on nothing. 1.5.3 audit B-L1). */
export function keysBack(was: { note: number; item: number | null }, lines: readonly Pick<Item, "id">[]): { note: number; item: number | null } {
  return { note: was.note, item: was.item != null && lines.some((l) => l.id === was.item) ? was.item : null };
}

/** Every line the strip shows, steps under their line (ordered as their note orders them). */
export function inboxLines(): Item[] {
  if (!store.inboxShown) return [];
  const withSteps = (it: Item) => [it, ...doneOrder(store.stepsOf.get(it.id) ?? [], store.doneLastIds.has(it.note_id))];
  return inboxGroups().flatMap((g) => [...g.tasks.flatMap(withSteps), ...g.ideas.flatMap(withSteps)]);
}
