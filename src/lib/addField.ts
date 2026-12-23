// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note's "+ Add" field, its rules without the page (AddField.svelte; owner's design 2026-12-17,
// design/vault/ARCHITECTURE.md §9): which kind a key adds, the kind after a line went in, and when
// the keys show beside their words. Once a first page exists (step B, D13), a third kind: Page,
// the line going to the end of the note's writing, under "Added" (lib/addToPage.ts).
import { keptChanged, keptNotes, type FieldKind, type Kept } from "./keptWords";
export type { FieldKind } from "./keptWords";
import type { Kind } from "./types";
import type { KeptRange } from "./capture";

/** The field's width (px) from which each key shows beside its word ("Task Enter", "Idea
 * Shift+Enter"), as in a wide note; narrower, they show on pointing. A normal note of the
 * narrowest column (247 px) stays as the owner drew it, its kinds alone; the French fits from
 * here too ("Tâche Entrée", "Idée Maj+Entrée"). */
export const ROOMY_PX = 330;
/** The same with Page too ("Page Alt+Enter", « Page Alt+Entrée »): a wide note of the narrowest
 * columns (494 px) has the room, as the owner drew it (12-add). */
export const ROOMY_PAGE_PX = 400;
/** The field's width (px) from which "Add steps" shows its key beside it, in each language
 * (« Ajouter des étapes Ctrl+Entrée » is the longer); narrower, it shows on pointing. */
export const STEPS_KEY_PX = { en: 186, fr: 244 } as const;

/** The kind a key adds in the field, or null when it adds nothing: Enter adds the kind picked
 * (a task, unless Idea was picked), Shift+Enter always an idea, as in the entry line. Alt+Enter
 * adds the line to the page once a first page exists (`pages`); before, it is Enter. (Ctrl+Enter goes
 * on to the task's steps: noteAdd.ts. AltGr, Ctrl+Alt on Windows, is a letter's.) */
export function addKey(e: { key: string; shiftKey: boolean; ctrlKey?: boolean; altKey?: boolean }, picked: FieldKind, pages = false): FieldKind | null {
  if (e.key !== "Enter") return null;
  if (e.shiftKey) return "idea";
  if (pages && e.altKey && !e.ctrlKey) return "page";
  return picked === "page" && !pages ? "task" : picked;
}

/** The kind once a line went in: a pick is for that line only, the next one is a task again. */
export function afterAdd(_picked: FieldKind): Kind {
  return "task";
}

/** Which of the kinds (0 Task, 1 Idea, 2 Page) an arrow, Home or End goes to from the one at
 * `at`, or null for any other key. As the app's other rows of choices (gridkeys.ts `nextIndex`),
 * but the field's own: on a Wall the Wall's arrows move its view, and the choice must take the
 * keyboard without scrolling the Wall's paper (audit A M1). */
export function kindsKey(key: string, at = 0, count = 2): number | null {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowRight" || key === "ArrowDown") return Math.min(at + 1, count - 1);
  if (key === "ArrowLeft" || key === "ArrowUp") return Math.max(at - 1, 0);
  return null;
}

/** What was typed in a note's field that couldn't go in as it closed (a time alone, a line refused,
 * a note not saved yet, Dobo's window left mid-line): kept for the next time that field opens,
 * never lost (audit A L5, H M1). Kept on disk with the notes: keptWords.ts. */
const kept = keptNotes;
/** Keeps `text` for the note's field; something kept already stays in front of it. */
export function keepWords(noteId: number, text: string, kind: FieldKind, keep: readonly KeptRange[] = []) {
  const was = kept.get(noteId);
  // (Its times kept as words stay kept: where their words are in what is kept.)
  const by = was ? was.text.length + 1 : 0;
  const ranges = [...(was?.keep ?? []), ...keep.map(([a, b]): [number, number] => [a + by, b + by])];
  kept.set(noteId, { text: was ? `${was.text} ${text}` : text, kind: was?.kind ?? kind, ...(ranges.length ? { keep: ranges } : {}) });
  keptChanged();
}
/** What is kept for the note's field (read only: a field rehearsed off-DOM takes nothing). */
export function keptWords(noteId: number): Kept | null {
  return kept.get(noteId) ?? null;
}
/** The kept words are back in the field and are its own now. With `which`, only if what is kept
 * is still those words (the ones a field took in as it opened): words kept since, by a line that
 * failed once the field had closed, stay for the next opening (audit H L1). */
export function forgetWords(noteId: number, which?: Kept | null) {
  if ((which === undefined || kept.get(noteId) === which) && kept.delete(noteId)) keptChanged();
}
