// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a copy of Dobo's leaves at home: the clipboard can be read (and written) by any app, so a
// file's path, the address a link names and a list's settings never go there, nor are they taken
// from it. They stay in this window's memory under a random name, which the copy carries
// (`data-ref`); Dobo's own paste finds them again by it. A name nobody was given finds nothing:
// the piece comes back as its words.

/** What is kept for one copied piece. */
export interface Carried {
  /** A file card's: a link's path, a kept copy's origin. */
  path?: string | null;
  origin?: string | null;
  /** A `thing`'s or a `list`'s attributes, whole. */
  thing?: Record<string, unknown>;
  list?: Record<string, unknown>;
  /** A newer Dobo's piece, whole. */
  raw?: unknown;
}

const kept = new Map<string, Carried>();
/** (More than one copy holds: a whole page copied loses none of its links.) */
const MAX = 20_000;

/** Keeps `what`: the name to find it by. */
export function carry(what: Carried): string {
  const ref = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  kept.set(ref, what);
  if (kept.size > MAX) kept.delete(kept.keys().next().value as string);
  return ref;
}

/** What was kept under that name by this window, if anything was. */
export const carriedBy = (ref: string | null | undefined): Carried | undefined => (ref ? kept.get(ref) : undefined);
