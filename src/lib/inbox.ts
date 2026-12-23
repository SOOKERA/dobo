// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the Inbox strip shows, in its order: by space (Work first, when All shows both), then tasks
// and ideas, as in a note (done tasks where they are, unless the Inbox note puts them last), then
// the notes waiting there, one row each. The board's keys walk them in that order too.
import { store } from "./store.svelte";
import { doneOrder } from "./doneOrder";
import type { Item, Note, Picture, Space } from "./types";

export interface InboxGroup {
  space: Space;
  tasks: Item[];
  ideas: Item[];
  /** The notes waiting in it, after its lines. */
  waits: Note[];
  pictures: Picture[];
}

const bySort = (a: Item, b: Item) => a.sort - b.sort || a.id - b.id;

export function inboxGroups(): InboxGroup[] {
  const notes = store.stripNotes;
  const waiting = store.waitingNotes;
  // (A space with no Inbox of its own yet may have a note waiting.)
  const spaces = [...new Set([...notes, ...waiting].map((n) => n.space))];
  if (waiting.length) spaces.sort((a, b) => Number(a === "personal") - Number(b === "personal"));
  return spaces
    .map((space) => {
      const mine = notes.filter((n) => n.space === space);
      const top = mine.flatMap((n) => store.itemsByNote.get(n.id) ?? []).sort(bySort);
      return {
        space,
        // (Done last as the note is now: the strip's list of notes may hold an older copy.)
        tasks: doneOrder(top.filter((i) => i.kind === "task"), mine.some((n) => store.doneLastIds.has(n.id))),
        ideas: top.filter((i) => i.kind === "idea"),
        waits: waiting.filter((n) => n.space === space),
        pictures: mine.flatMap((n) => store.picturesByNote.get(n.id) ?? []),
      };
    })
    .filter((g) => g.tasks.length || g.ideas.length || g.waits.length || g.pictures.length);
}

/** Where the board's keyboard was on the Inbox as the board turned to its Wall (`item` null: its
 * head), and where it is put back once the columns show again: there, if the Inbox still shows that
 * line (`lines`), else on its head (a line undone, put in a note or folded away meanwhile: the keys
 * would act on nothing. 1.5.3 audit B-L1). */
export function keysBack(was: { note: number; item: number | null }, lines: readonly Pick<Item, "id">[]): { note: number; item: number | null } {
  return { note: was.note, item: was.item != null && lines.some((l) => l.id === was.item) ? was.item : null };
}

/** A row of the strip: a line (steps too), or a note waiting. */
export type InboxRow = { line: Item; wait?: undefined } | { wait: Note; line?: undefined };

/** Every row the strip shows, steps under their line (ordered as their note orders them), each
 * space's waiting notes after its lines. None while it is folded. */
export function inboxRows(): InboxRow[] {
  if (!store.inboxShown) return [];
  const withSteps = (it: Item) => [it, ...doneOrder(store.stepsOf.get(it.id) ?? [], store.doneLastIds.has(it.note_id))];
  return inboxGroups().flatMap((g) => [...[...g.tasks, ...g.ideas].flatMap(withSteps).map((line) => ({ line })), ...g.waits.map((wait) => ({ wait }))]);
}

/** Every line the strip shows. */
export const inboxLines = (): Item[] => inboxRows().flatMap((r) => r.line ?? []);
