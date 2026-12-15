// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the Now card's Up next entry does (the Wall W3b): its buttons, Open it · Later… · ×. The
// entry itself is worked out (store `nowList`, lib/wake.ts); these only put it away, by keeping
// its key in `wall_seen`. Open it and × are no Undo step; Later… sets a time on the woken note's
// first open task through the When card, the When path's own step ("Time set"), and the key goes
// with that step: its Undo takes the time back and shows the entry again, its Redo puts both
// back (W3b fix round, audit M1).
import { store, type NowEntry } from "./store.svelte";
import { wall } from "./wall.svelte";
import { wallTour } from "./wallTour.svelte";
import { firstOpen } from "./wake";
import type { WhenFields } from "./dayDrop";
import type { Item } from "./types";

type Next = Extract<NowEntry, { kind: "next" }>;

/** Open it: the woken note's board opens on its side, the note glowing there; the entry goes. */
export function openUpNext(e: Next) {
  // (The Wall's own tour gives way first, your view put back. 1.5.1 audit A5.)
  wallTour.close("covered");
  store.focusNote(e.note.id);
  void wall.markSeen(e.key);
}

/** ×: the entry goes (it comes again only if its card wakes again, at a new time). */
export async function dismissUpNext(e: Next): Promise<void> {
  await wall.markSeen(e.key);
}

/** The task Later… sets a time on: the woken note's first open one, as its card lists them. */
export function laterTask(e: Next): Item | undefined {
  return firstOpen(store.itemsByNote.get(e.note.id));
}

/** Where the When card opens: the task's own time, else the next whole hour. */
export function laterStart(task: Item, now: number): number {
  if (task.due_at != null) return task.due_at;
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  return d.getTime() + 3600000;
}

/** Later…'s When card set: the task's time and the entry put away, as ONE step ("Time set"),
 * whose Undo brings both back. Its Undo shows the entry again only when that step put it away:
 * put away meanwhile by × (its Redo found it so), it stays away (W3b extra round, audit L1).
 * Whether the time was set. */
export function setUpNextLater(e: Next, task: Item, w: WhenFields): Promise<boolean> {
  let mine = false;
  return store.reschedule(task, w, "Time set", false, {
    run: async () => {
      mine = await wall.markSeen(e.key);
    },
    back: async () => {
      if (mine) await wall.unmarkSeen(e.key);
      mine = false;
    },
  });
}

/** Whether the task Later…'s When card opened on still waits: on its note and not done. Done
 * meanwhile (a notification's Done, the Wall) or gone, the card closes (W3b fix round, audit L3). */
export function whenStill(task: Pick<Item, "id" | "note_id"> | null, itemsByNote: { get(noteId: number): readonly Item[] | undefined }): boolean {
  return !!task && !!itemsByNote.get(task.note_id)?.some((x) => x.id === task.id && x.done_at == null);
}
