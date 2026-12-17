// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note's "+ Add" field, its rules without the page (AddField.svelte; owner's design 2026-12-17,
// design/vault/ARCHITECTURE.md §9): which kind a key adds, the kind after a line went in, and when
// the keys show beside their words.
import type { Kind } from "./types";

/** The field's width (px) from which each key shows beside its word ("Task Enter", "Idea
 * Shift+Enter"), as in a wide note; narrower, they show on pointing. A normal note of the
 * narrowest column (248 px) stays as the owner drew it, its kinds alone; the French fits from
 * here too ("Tâche Entrée", "Idée Maj+Entrée"). */
export const ROOMY_PX = 330;

/** The kind a key adds in the field, or null when it adds nothing: Enter adds the kind picked
 * (a task, unless Idea was picked), Shift+Enter always an idea, as in the entry line. */
export function addKey(e: Pick<KeyboardEvent, "key" | "shiftKey">, picked: Kind): Kind | null {
  if (e.key !== "Enter") return null;
  return e.shiftKey ? "idea" : picked;
}

/** The kind once a line went in: a pick is for that line only, the next one is a task again. */
export function afterAdd(_picked: Kind): Kind {
  return "task";
}

/** Which of the two kinds (0 Task, 1 Idea) an arrow, Home or End goes to, or null for any other
 * key. As the app's other rows of choices (gridkeys.ts `nextIndex`), but the field's
 * own: on a Wall the Wall's arrows move its view, and the choice must take the keyboard without
 * scrolling the Wall's paper (audit A M1). */
export function kindsKey(key: string): 0 | 1 | null {
  if (key === "ArrowRight" || key === "ArrowDown" || key === "End") return 1;
  if (key === "ArrowLeft" || key === "ArrowUp" || key === "Home") return 0;
  return null;
}

/** What was typed in a note's field that couldn't go in as it closed (a time alone, a line refused,
 * a note not saved yet, Dobo's window left mid-line): kept for the next time that field opens,
 * never lost (audit A L5, H M1). Only while Dobo runs. */
export type Kept = { text: string; kind: Kind };
const kept = new Map<number, Kept>();
/** Keeps `text` for the note's field; something kept already stays in front of it. */
export function keepWords(noteId: number, text: string, kind: Kind) {
  const was = kept.get(noteId);
  kept.set(noteId, { text: was ? `${was.text} ${text}` : text, kind: was?.kind ?? kind });
}
/** What is kept for the note's field (read only: a field rehearsed off-DOM takes nothing). */
export function keptWords(noteId: number): Kept | null {
  return kept.get(noteId) ?? null;
}
/** The kept words are back in the field and are its own now. With `which`, only if what is kept
 * is still those words (the ones a field took in as it opened): words kept since, by a line that
 * failed once the field had closed, stay for the next opening (audit H L1). */
export function forgetWords(noteId: number, which?: Kept | null) {
  if (which === undefined || kept.get(noteId) === which) kept.delete(noteId);
}
