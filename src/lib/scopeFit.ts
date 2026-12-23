// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Search's "This space" or its short name ("Here" / « Ici »), Search.svelte. Owner call, app
// audit fixes board-places L1: the full name whenever the title stays whole beside it.

/** Whether the short name shows: the title (its own width) wouldn't be whole in the room it has
 * with the full name showing. `room` is its room now; showing the short name (`briefNow`), the
 * full one would take `full − short` more of it. So both states give the same answer: it never
 * flips back and forth. */
export function scopeBrief(title: number, room: number, full: number, short: number, briefNow: boolean): boolean {
  const withFull = room - (briefNow ? Math.max(0, full - short) : 0);
  return title > withFull + 0.5;
}
