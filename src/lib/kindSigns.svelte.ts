// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The sign of what a note or a board is, for the lists of things that draw a dot or a board's square by
// themselves: Search, the boards' list and its pins, Recent. Null: theirs stays.
// - A note that is something: its kind's symbol, white in the note's colour (ThingSign), as on its card.
// - A kind's own board ("Books"): the same symbol, drawn in line as the boards' square is (BoardSign). In
//   its colour it would read as one Book more. Any other board keeps its square, whatever it is itself: the
//   square says that it opens as a board.
import { thingLook } from "./links.svelte";
import { store } from "./store.svelte";
import { SYMBOLS } from "./symbols";
import type { ThingLook } from "./writing/setup";

export function signOfNote(note: number): ThingLook | null {
  if (!store.kindOf(note)) return null;
  const at = store.thingOfNote(note)?.address;
  const is = at == null ? null : thingLook(at);
  return is && is.sign !== "board" && is.sign !== "note" ? is : null;
}
/** Icon.svelte's name for it. (A symbol of a newer Dobo's isn't drawn here: the square stays.) */
export function signOfBoard(place: number): string | null {
  const symbol = store.kinds.find((k) => k.place_id === place && k.gone_at == null)?.symbol;
  return symbol != null && (SYMBOLS as readonly string[]).includes(symbol) ? symbol : null;
}
