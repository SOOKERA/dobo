// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The sign of a list's line: its kind's symbol, or a note's dot, in the note's colour, also for a note nothing
// has asked the address of yet. (A note that is a board keeps its own sign here, not the board's square: the
// line is the note.)
import { look } from "../../lib/look.svelte";
import { swatchOf } from "../../lib/palette";
import { noteTitle } from "../../lib/names";
import { store } from "../../lib/store.svelte";
import type { ListLine } from "../../lib/lists.svelte";
import type { ThingLook } from "../../lib/writing/setup";

export function lineLook(l: ListLine): ThingLook {
  const s = swatchOf(l.note, store.custom);
  return { name: noteTitle(l.note), sign: store.kindOf(l.note)?.symbol || "note", colour: look.dark ? s.dark.dot : s.light.dot, away: l.note.archived ? "archive" : "" };
}
