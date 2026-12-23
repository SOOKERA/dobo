// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The rows' fixed words, said once for the whole app (components/WordLabels.svelte, one hidden
// span per word, EN or FR through t()). A row points at them instead of carrying its own copy:
// `aria-labelledby={wordId("Edit")}` and `data-tip-key="Done"` (lib/tip.ts translates it as it
// shows). A language switch then rewrites these few dozen words, not 400 rows × 5 attributes.
// Smooth round, S6 a.
//
// A word a row needs that isn't here yet: add its key to WORDS (it must be one of the app's keys,
// with its French: the type says so). Words with a line's words in them ("Delete “{name}”") are
// said in two parts round the line's own (FRAMES: what comes before the name, and after it), so
// the row says them whole, punctuation and all: `aria-labelledby={framed("Delete “{name}”",
// textId)}`. (Said as a word and the line's words, they lost their colon and quotes: "Make it a
// task Call Léa". Breakage fix round, board L2.)
import type { Key } from "./i18n.svelte";

export const WORDS = [
  // ItemRow
  "Done",
  "Not done",
  "Edit",
  "Time, repeat, reminder, steps…",
  "Open picture",
  "New step",
  "Will remind you (Settings › Days and reminders)",
  "Add the reminder (Esc leaves it)",
  // IdeaRow
  "Edit idea",
  "Make it a task",
  "Delete",
  // AddLine
  "Add a task or an idea here",
  // NoteCard
  "Note title",
  "Note menu",
  "Unfold",
  "Fold to its title",
  "Drag left to make it normal width",
  "Drag right to make it wide",
] as const satisfies readonly Key[];

export type Word = (typeof WORDS)[number];

/** The words said round a line's own words (ItemRow's ⋯, Add steps and Add a step below, IdeaRow's Make and Delete). */
export const FRAMES = ["Menu for “{name}”", "Add steps to “{name}”", "Add a step below “{name}”", "Make it a task: “{name}”", "Delete “{name}”"] as const satisfies readonly Key[];

export type Frame = (typeof FRAMES)[number];

const idOf = (s: string) =>
  "w-" +
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The id of a word's hidden label (pure): "w-" and its letters and digits, the rest dashes. */
export function wordId(word: Word): string {
  return idOf(word);
}

/** The ids of a frame's two hidden parts: before the name, after it. */
export function frameIds(frame: Frame): [string, string] {
  const id = idOf(frame);
  return [`${id}-a`, `${id}-b`];
}

/** A row's `aria-labelledby` for a frame round its own words (the element with `textId`). */
export function framed(frame: Frame, textId: string): string {
  const [a, b] = frameIds(frame);
  return `${a} ${textId} ${b}`;
}

/** Stands for the name in a frame said with t(), to cut it in two there. */
export const NAME_MARK = "\u0001";

/** A frame said with `NAME_MARK` for its name, cut in two: before the name, after it. */
export function frameParts(said: string): [string, string] {
  const i = said.indexOf(NAME_MARK);
  return i < 0 ? [said, ""] : [said.slice(0, i), said.slice(i + NAME_MARK.length)];
}

/** A row's own words' id: the line's id and the row's own number, so a line shown twice for a
 * moment (moved to another note, flipped from a task to an idea: the leaving copy and the new
 * one) never gives two elements the same id, and each copy's names read its own words. Breakage
 * fix round, board L3. */
let rows = 0;
/** A row's own number (one per row made). */
export const rowNumber = (): number => ++rows;
export const lineTextId = (itemId: number, row: number): string => `ln-${itemId}-${row}`;
