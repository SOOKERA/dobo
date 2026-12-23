// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the Archive and the Trash show: a card for each note put away, and one for each whole board,
// the notes that left with it inside ("With its 5 notes"), the last one put away first. What is
// inside a board's card has none of its own. (Archive.svelte draws them; Search and Settings count
// them here too.)
import { t } from "./i18n.svelte";
import { pathParts } from "./places";
import { store, type AwayBoard } from "./store.svelte";
import type { Note } from "./types";

export type AwayTab = "archive" | "trash";

/** One card: a note's, or a board's. */
export interface AwayCard {
  key: string;
  note?: Note;
  board?: AwayBoard;
}

const boardsIn = (tab: AwayTab): AwayBoard[] => store.awayBoards.filter((b) => b.how === tab);

/** A tab's cards, the last one put away first. */
export function awayCards(tab: AwayTab): AwayCard[] {
  const notes = tab === "trash" ? store.trashed : store.archived;
  const boards = boardsIn(tab);
  const cards = notes.map((note): AwayCard & { at: number } => ({ key: `n${note.id}`, note, at: (tab === "trash" ? store.trash.get(note.id) : note.archived_at) ?? 0 }));
  if (!boards.length) return cards;
  // (The notes keep their own order: each board goes before the first one put away before it.)
  for (const board of boards) {
    const i = cards.findIndex((c) => c.at < board.at || (c.at === board.at && !c.board));
    cards.splice(i < 0 ? cards.length : i, 0, { key: `b${board.place.id}`, board, at: board.at });
  }
  return cards;
}
/** How many cards a tab holds: a board with its notes is one. */
export const awayCount = (tab: AwayTab): number => (tab === "trash" ? store.trashed : store.archived).length + boardsIn(tab).length;

/** The board put away that a note is in: its own note, or one that left with it. */
export const boardAround = (note: number): AwayBoard | undefined => store.awayBoards.find((b) => b.note?.id === note || b.notes.some((n) => n.id === note));

/** Where a board goes back to: the folder it was in, with those above it. */
export const boardPath = (b: AwayBoard): string[] => pathParts(store.places, b.place.parent_id, b.place.space);

/** What a board's card says under its name. */
export function insideWords(b: AwayBoard): string {
  if (b.unmade) return t("The board a note was");
  return b.notes.length ? t("With its {n} notes", { n: b.notes.length }) : t("Board without notes");
}
/** Then what is kept in it: in the Archive, what was done there too. */
export function keptWords(b: AwayBoard): string {
  if (b.unmade) return t("What its wall held besides notes. Put back, the note is a board again.");
  const page = !!b.note && store.kept(b.note);
  const notes = b.notes.length > 0;
  if (b.how === "trash")
    return page && notes
      ? t("Its page, its notes and its wall come back together.")
      : page
        ? t("Its page and its wall come back together.")
        : notes
          ? t("Its notes and its wall come back together.")
          : t("It comes back as it was.");
  const tasks = [...(b.note ? [b.note] : []), ...b.notes].flatMap((n) => (store.itemsByNote.get(n.id) ?? []).filter((i) => i.kind === "task"));
  const done = tasks.length ? t("{n} of {m} done.", { n: tasks.filter((i) => i.done_at != null).length, m: tasks.length }) : "";
  const left =
    page && notes
      ? t("Its page, its notes and its wall, as you left them.")
      : page
        ? t("Its page and its wall, as you left them.")
        : notes
          ? t("Its notes and its wall, as you left them.")
          : t("As you left it.");
  return [done, left].filter(Boolean).join(" ");
}

/** A board in the Archive deleted, with what left with it: one step. No question: nothing is live,
 * and it waits 30 days. */
export async function trashAwayBoard(b: AwayBoard): Promise<boolean> {
  if (!(await store.vaultDo("Board deleted", () => store.backend.putAwayPlace(b.place.id, "trash", true)))) return false;
  const { name } = b.place;
  // (As it went: the notes of a kind's board, "Books", stay in the Archive, each its own card.)
  const went = store.awayBoards.find((x) => x.place.id === b.place.id)?.notes.length ?? 0;
  const stay = b.notes.length - went;
  const words = () => {
    if (stay > 0) return t("Board “{name}” is in the Trash. Its {n} notes stay in the Archive", { name, n: stay });
    return went ? t("Board “{name}” is in the Trash, with its {n} notes", { name, n: went }) : t("Board “{name}” is in the Trash", { name });
  };
  store.showToast(words, { label: () => t("Undo"), run: () => void store.undo() }, 6500, {
    label: () => t("See the Trash"),
    run: () => store.openArchive("board", "trash"),
  });
  return true;
}

class AwaySpot {
  /** The board whose card the Archive shows as it opens (a result of Search), as `archiveSpot` does a
   * note's. Taken once. */
  board = $state.raw<number | null>(null);
}
export const awaySpot = new AwaySpot();
/** The Archive or the Trash opened on a board's card. */
export function showAwayBoard(b: AwayBoard): void {
  awaySpot.board = b.place.id;
  store.openArchive("board", b.how);
}
