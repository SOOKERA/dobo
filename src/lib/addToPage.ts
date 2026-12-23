// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A line from a note's "+ Add" sent to its page (Alt+Enter, or Page picked: D13): at the end of
// the writing, under the day's "Added" heading (writing/insert.ts `appendAdded`), saved through
// Rust's door at the revision read, as one Undo step ("Writing"). The page isn't showing (the
// board, and its "+ Add", wait under an open page out of reach), so the writing is read, the line
// put in a state of its own and the page saved; the editor's file is fetched for that alone, never
// by the store. Saved meanwhile elsewhere ("stale"): read again and tried once more.
import type { PageRead, SaveAnswer } from "./types";
import type { EditorModule } from "./writing";
import type { WritingSpell } from "./store.svelte";
import { emptyPage, FORMAT } from "./writing/types";

/** What adding to a page needs (the store, the editor's file): given, so it can be tried alone. */
export interface AddToPageDeps {
  readPage(note: number): Promise<PageRead | null>;
  savePage(note: number, baseRev: number, doc: string): Promise<SaveAnswer>;
  writingStep(spell: WritingSpell): void;
  editor(): Promise<Pick<EditorModule, "makeState" | "appendAdded" | "toJSON">>;
}

/** Why a line couldn't go into the page: the door's refusals, or it failed. */
export type AddRefusal = "stale" | "newer" | "too-big" | "gone" | "error";

/** Adds `text` to note `note`'s writing, under "Added" for `date`'s day. The door's answer when it
 * answered; a refusal is said by the caller (the words stay in the field). */
export async function addToPage(note: number, text: string, deps: AddToPageDeps, date: Date = new Date()): Promise<{ ok: true } | { ok: false; why: AddRefusal }> {
  const words = text.trim();
  if (!words) return { ok: true };
  try {
    const mod = await deps.editor();
    for (let tries = 0; tries < 2; tries++) {
      const read = await deps.readPage(note);
      const json: unknown = read ? JSON.parse(read.doc) : emptyPage();
      // (A newer Dobo's page is never written over, D14: the door would say so too.)
      if (read && read.format > FORMAT) return { ok: false, why: "newer" };
      const state = mod.makeState(json);
      const after = JSON.stringify(mod.toJSON(state.apply(mod.appendAdded(state, words, date)).doc));
      const a = await deps.savePage(note, read?.rev ?? 0, after);
      if (a.ok) {
        deps.writingStep({ note, before: read?.doc ?? null, after });
        return { ok: true };
      }
      if (a.why !== "stale") return { ok: false, why: a.why };
    }
    return { ok: false, why: "stale" };
  } catch {
    return { ok: false, why: "error" };
  }
}
