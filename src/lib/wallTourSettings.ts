// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its two settings, kept as the quick tour's `tour_seen` and `tour_offered`
// are: the time (ms) it was first seen or offered, nothing saved until then (every install from
// before the tour included: not seen, not offered). Read as "set or not", never by their value.
// The tour sets the first as it closes, however it closes (wallTour.svelte.ts); the 1.5.0 users'
// toast the second as it shows (wallTourStart.ts). Plain settings rows, as `tour_seen` is: Rust
// never reads them, so it needs neither.
import { store } from "./store.svelte";

/** The tour was seen once (closed, however): it never starts by itself again. */
export const WALL_TOUR_SEEN = "wall_tour_seen";
/** The 1.5.0 users' toast ("New: a one-minute tour of the wall.") was shown: never again. */
export const WALL_TOUR_OFFERED = "wall_tour_offered";

export type WallTourKey = typeof WALL_TOUR_SEEN | typeof WALL_TOUR_OFFERED;
/** As saved: when (ms since 1970). */
export type WallTourSettings = Partial<Record<WallTourKey, number>>;

type Settings = Readonly<Record<string, unknown>>;

/** The tour was seen (in these settings: the store's by default). */
export function wallTourSeen(s: Settings = store.settings): boolean {
  return !!s[WALL_TOUR_SEEN];
}
/** The 1.5.0 users' toast was shown. */
export function wallTourOffered(s: Settings = store.settings): boolean {
  return !!s[WALL_TOUR_OFFERED];
}
/** Notes it now (once: a later call keeps the first time). */
export function markWallTour(key: WallTourKey, now = Date.now()): void {
  if (store.settings[key]) return;
  void store.setSetting(key, now);
}
