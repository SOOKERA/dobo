// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tree kept short, once a first page exists (pure, so it can be tested). In each space one folder
// is open at a time, and in it one of its own, and so on: the way down to where you are. The folder
// at the end of that way shows all it holds; one above it, the last two things opened in it and "2
// more in Studio". The top level never hides anything. What is open is kept as that way, apart from
// the folded folders of before (`tree_folded`), which an older Dobo and a tree with no page read.
import { childrenOf, pathOf } from "./places";
import type { Place, Space } from "./types";

/** How many of a folder's things stay beside the one open in it. */
export const KEPT = 2;

/** The folders open in one another, the top one first, down to the folder `id`. */
export const wayTo = (places: readonly Place[], id: number): number[] =>
  pathOf(places, id)
    .filter((p) => p.kind === "folder")
    .map((p) => p.id);

/** A way as kept, as far as it still holds (a folder moved, deleted or put elsewhere cuts it). */
export function wayNow(places: readonly Place[], space: Space, kept: unknown, shown: ReadonlySet<number>): number[] {
  const out: number[] = [];
  if (!Array.isArray(kept)) return out;
  for (const id of kept) {
    const p = places.find((x) => x.id === id);
    if (!p || p.kind !== "folder" || p.space !== space || !shown.has(p.id) || (p.parent_id ?? null) !== (out.at(-1) ?? null)) break;
    out.push(p.id);
  }
  return out;
}

/** The way as the first page comes, from the folders open until then: down to where one is; else
 * the only folder open at the top, or the first of several. */
export function firstWay(places: readonly Place[], space: Space, folded: ReadonlySet<number>, open: number | null, shown: ReadonlySet<number>): number[] {
  const here = open == null ? undefined : places.find((p) => p.id === open);
  const way = here?.space === space ? wayTo(places, here.id).filter((id) => shown.has(id)) : [];
  // (Folded by hand round what is open: it stays so from there down.)
  const shut = way.findIndex((id) => folded.has(id));
  if (way.length) return shut < 0 ? way : way.slice(0, shut);
  const top = childrenOf(places, space, null).find((p) => p.kind === "folder" && shown.has(p.id) && !folded.has(p.id) && childrenOf(places, space, p.id).some((c) => shown.has(c.id)));
  return top ? [top.id] : [];
}

/** What each folder of the way doesn't show, by its id: all but the folder open in it and the last
 * two things opened (`opened`: when, 0 for never; those never opened come last, in their order).
 * One alone is never hidden: the line saying so would take its place. `whole`: the folders asked to
 * show everything. */
export function hiddenIn(places: readonly Place[], space: Space, way: readonly number[], shown: ReadonlySet<number>, opened: (p: Place) => number, whole: ReadonlySet<number>): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  for (let i = 0; i + 1 < way.length; i++) {
    const [folder, inner] = [way[i], way[i + 1]];
    if (whole.has(folder) || !childrenOf(places, space, inner).some((c) => shown.has(c.id))) continue;
    const others = childrenOf(places, space, folder).filter((p) => shown.has(p.id) && p.id !== inner);
    const last = others
      .map((p, k) => ({ id: p.id, at: opened(p), k }))
      .sort((a, b) => b.at - a.at || a.k - b.k)
      .slice(KEPT);
    if (last.length > 1) out.set(folder, new Set(last.map((x) => x.id)));
  }
  return out;
}
