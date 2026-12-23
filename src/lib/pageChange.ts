// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// One change to a page that may show or not: through the desk while some view has it, else read, changed
// and saved through the door, tried once more if it was saved meanwhile. One Undo step ("Writing").
import { desk, parsePage, type PageOf } from "./desk.svelte";
import { store, type WritingSpell } from "./store.svelte";
import type { PageDoc } from "./writing/types";

/** `change`: the page after it, or null when there is nothing to do. False: it wasn't kept. */
export function changePage(of: PageOf, change: (doc: PageDoc) => PageDoc | null): Promise<boolean> {
  // (Its step at its place in the list of Undo from now: before what is done meanwhile.)
  return store.writingPlaced((writingStep, here) => changeIn(of, change, writingStep, here));
}
async function changeIn(of: PageOf, change: (doc: PageDoc) => PageDoc | null, writingStep: (spell: WritingSpell) => void, here: () => void): Promise<boolean> {
  let before: string | null = null;
  let after = "";
  const changed = (was: string | null, doc: PageDoc): PageDoc | null => {
    before = was;
    const next = change(doc);
    after = next ? JSON.stringify(next) : "";
    return next;
  };
  const step = (note: number) => {
    if (after && after !== before) writingStep({ note, before, after });
    return true;
  };
  try {
    const shown = desk.edit(of, (doc) => changed(desk.textOf(of) || null, doc), here);
    if (shown) {
      const a = await shown;
      return a.ok && (!after || step(a.info.note));
    }
    const door = desk.door;
    for (let tries = 0; door && tries < 2; tries++) {
      const read = "note" in of ? await door.readPage(of.note) : await door.readPlacePage(of.place);
      const next = changed(read?.doc ?? null, parsePage(read?.doc ?? ""));
      if (!next) return true;
      const a = "note" in of ? await door.savePage(of.note, read?.rev ?? 0, after) : await door.savePlacePage(of.place, read?.rev ?? 0, after);
      if (a.ok) return step(a.info.note);
      if (a.why !== "stale") return false;
    }
  } catch {
    // (Said by whoever asked.)
  }
  return false;
}
