// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Words typed in a note's "+ Add" or a task's step field that couldn't go in (Dobo's window left
// mid-line, a save refused): kept for the next time that field opens, never added half-typed nor
// lost. Written with the notes (the setting `kept_words`), so they are still there after Dobo is
// closed, the PC restarted or an update; a backup restored brings its own, as its lines' ids are.
import type { Kind } from "./types";

/** What "+ Add" adds: a task, an idea, or (once a first page exists) a line in the writing. */
export type FieldKind = Kind | "page";
/** `keep`: where in its words a time was turned down (kept as words: capture.ts `KeptRange`). */
export type Kept = { text: string; kind: FieldKind; keep?: [number, number][] };
/** Kept ranges read back: whole numbers inside the words, nothing else. */
function rangesIn(v: unknown, text: string): [number, number][] {
  if (!Array.isArray(v)) return [];
  return v.filter((r): r is [number, number] => Array.isArray(r) && r.length === 2 && r.every(Number.isInteger) && r[0] >= 0 && r[1] > r[0] && r[1] <= text.length).map(([x, y]) => [x, y]);
}
/** By note, then by task. */
export const keptNotes = new Map<number, Kept>();
export const keptSteps = new Map<number, string>();

let save: ((v: unknown) => void) | null = null;
/** What is kept, as it is written. (A line only in memory, a tour's sample, isn't.) */
function written() {
  const own = <T>(m: Map<number, T>) => Object.fromEntries([...m].filter(([id]) => id > 0));
  return { notes: own(keptNotes), steps: own(keptSteps) };
}
/** Something kept, or taken back: written down. */
export function keptChanged() {
  save?.(written());
}
/** What was kept, read as Dobo opens its notes; `to` writes it from then on. Only for the notes and
 * the tasks there are (`has`): the words of one deleted for good go. */
export function openKept(v: unknown, to: (v: unknown) => void, has: { note(id: number): boolean; task(id: number): boolean } = { note: () => true, task: () => true }) {
  save = null;
  keptNotes.clear();
  keptSteps.clear();
  const { notes, steps } = (v && typeof v === "object" ? v : {}) as { notes?: Record<string, Kept>; steps?: Record<string, string> };
  for (const [id, k] of Object.entries(notes ?? {})) if (typeof k?.text === "string" && k.text.trim() && has.note(Number(id))) {
    const keep = rangesIn(k.keep, k.text);
    keptNotes.set(Number(id), { text: k.text, kind: k.kind === "idea" || k.kind === "page" ? k.kind : "task", ...(keep.length ? { keep } : {}) });
  }
  for (const [id, s] of Object.entries(steps ?? {})) if (typeof s === "string" && s.trim() && has.task(Number(id))) keptSteps.set(Number(id), s);
  save = to;
  if (keptNotes.size < Object.keys(notes ?? {}).length || keptSteps.size < Object.keys(steps ?? {}).length) keptChanged();
}
