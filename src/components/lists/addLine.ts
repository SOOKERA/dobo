// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// "Add" in a list: a note of that name, one of what the list gathers, where those live; or a note more on
// the board whose notes it shows.
import { newOfKind } from "../../lib/kinds.svelte";
import { store } from "../../lib/store.svelte";
import type { ListData } from "../../lib/lists.svelte";

/** The new note's id. Null: not made, and said. */
export async function addLine(data: ListData, name: string): Promise<number | null> {
  const board = data.board?.id;
  const home = board != null ? { at: "board" as const, board } : { at: "main" as const, space: store.space };
  const made = await (data.kind ? newOfKind(name, data.kind.id) : store.newNoteAt(name, home)).catch(() => null);
  return made?.id ?? null;
}
