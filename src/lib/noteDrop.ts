// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note carried onto a folder of the tree: it becomes a board there, as "Make it a board" does, once
// a first page exists. Its card stays where it was (one waiting in the Inbox leaves it), so the hand
// that carried it puts it back home while the folder opens on its new line. Folders say where they
// are to the carries with `data-note-drop="folder:12"` (TreePanel), as boards do ("board:12").
import { placeKey } from "./placeNav";
import { placeUi } from "./placeUi.svelte";
import { inMemory } from "./sample";
import { store } from "./store.svelte";
import { makeBoard } from "./things.svelte";
import { tree } from "./tree.svelte";
import type { Note } from "./types";

/** What a folder of the tree says it is, for a note carried over it (none before the first page:
 * nothing lights, nothing lands). */
export const folderKey = (folder: number): string | undefined => (store.begun ? `folder:${folder}` : undefined);

/** The folder a carried note would become a board in (null: not over one, or not this note: the
 * Inbox, one that is a board already, a folder of the other space). */
export function folderFor(key: string | null | undefined, n: Pick<Note, "id" | "space"> | undefined): number | null {
  const id = Number(/^folder:(\d+)$/.exec(key ?? "")?.[1] ?? NaN);
  if (!n || !store.begun || Number.isNaN(id) || store.inboxIds.has(n.id) || inMemory(n.id) || store.boardOfNote(n)) return null;
  const f = store.places.find((p) => p.id === id);
  return f?.kind === "folder" && f.space === n.space && store.shown.has(id) ? id : null;
}

/** Let go on it: a board there, its line shown and lit a moment, said with Open and Undo. */
export async function intoFolder(n: Pick<Note, "id">, folder: number): Promise<boolean> {
  const made = await makeBoard(n, folder);
  if (!made) return false;
  tree.reveal(made.id);
  placeUi.lit(placeKey(made.id));
  return true;
}
