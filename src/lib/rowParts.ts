// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar fix F3: what a Calendar line (AgendaRow) draws, worked out in one place.
// - Its path, for every choice of names at once (`pathSpans`): the full path folded to its room,
//   and its note's part alone, both in one row of parts, each part saying in which choice it
//   shows. The Calendar's `data-names` picks with CSS, so changing Names redraws no line.
// - Its words, their last word kept with its marks (`lastWord`): a repeat's or a deadline's mark
//   never wraps onto a line of its own.
import { foldedCrumbs } from "./placeNav";

/** The parts of a path that show once fitted to `room` (`widths`: each part's; `sep`: a
 * separator and its gaps; `dots`: the "…"), by index, -1 standing for the "…": folded in its
 * middle as the breadcrumb (`foldedCrumbs`), and, when even that can't fit, its last part alone
 * (where the line is, the closest: "Lindwick", never "Tra… › Lindwick"). No room measured yet:
 * every part. */
export function fitPath(widths: readonly number[], room: number, sep: number, dots: number): number[] {
  const n = widths.length;
  const all = widths.map((_, i) => i);
  if (!room || n < 2) return all;
  const hidden = foldedCrumbs(widths, room, sep, dots);
  const out = hidden.length ? [0, -1, ...all.slice(hidden.length + 1)] : all;
  const total = out.reduce((a, i) => a + (i < 0 ? dots : widths[i]), 0) + sep * (out.length - 1);
  return total > room ? [n - 1] : out;
}

/** One part of a line's path as drawn: `path` (it shows with the full path), `note` (with the
 * note alone), `first` in each (no "›" before it there), `last` (the path's last: a little
 * stronger). */
export interface PathSpan {
  text: string;
  path: boolean;
  note: boolean;
  pathFirst: boolean;
  noteFirst: boolean;
  last: boolean;
}

/** The parts of a line's path for both choices at once (`parts`: its full path, the note's from
 * `noteFrom`; `pathShown` / `noteShown`: what `fitPath` keeps of the full path / of the note's
 * parts, the latter counted from `noteFrom`), in the order they read. */
export function pathSpans(parts: readonly string[], noteFrom: number, pathShown: readonly number[], noteShown: readonly number[]): PathSpan[] {
  // (The "…" stands where the folded run starts: after the first part.)
  const at = new Map<number, PathSpan>();
  const span = (text: string): PathSpan => ({ text, path: false, note: false, pathFirst: false, noteFirst: false, last: false });
  for (const i of pathShown) {
    const k = i < 0 ? 0.5 : i;
    const s = span(i < 0 ? "…" : parts[i]);
    s.path = true;
    at.set(k, s);
  }
  for (const j of noteShown) {
    const k = noteFrom + j;
    const s = at.get(k) ?? span(parts[k]);
    s.note = true;
    at.set(k, s);
  }
  const out = [...at.entries()].sort((a, b) => a[0] - b[0]).map(([k, s]) => ((s.last = k === parts.length - 1), s));
  const p = out.find((s) => s.path);
  const n = out.find((s) => s.note);
  if (p) p.pathFirst = true;
  if (n) n.noteFirst = true;
  return out;
}

/** Words split before their last word ("Water the " / "plants"), to keep that word with the
 * marks after it. One word: all of it is the last. */
export function lastWord(text: string): [string, string] {
  const m = /^([\s\S]*\s)?(\S+\s*)$/.exec(text);
  return m ? [m[1] ?? "", m[2]] : [text, ""];
}
