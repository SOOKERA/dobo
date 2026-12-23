// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a note is: on a board, on its space's main board, in the Inbox (the Inbox itself and a note
// waiting there alike), or at home: a note that is a board, its card on no board. Rust's rule
// (vault.rs), held to the same cases: waiting.cases.json. Pure: the store gives it what it needs
// (`store.whereOf`, `store.boardFor`).
import { boardOf } from "./places";
import type { Note, Space } from "./types";

export type Where = { readonly at: "board"; readonly id: number } | { readonly at: "main" } | { readonly at: "inbox" } | { readonly at: "home"; /** Its own board. */ readonly id: number };

/** What says where notes are. */
export interface WhereFacts {
  /** The boards shown, with their space (one put away, gone or a newer Dobo's isn't). */
  boards: ReadonlyMap<number, Space>;
  /** Each space's Inbox. */
  inboxes: ReadonlySet<number>;
  /** The notes that are boards: the board each is. */
  own: ReadonlyMap<number, number>;
  /** The notes marked as waiting in the Inbox. */
  waits: ReadonlySet<number>;
}

const MAIN: Where = Object.freeze({ at: "main" });
const INBOX: Where = Object.freeze({ at: "inbox" });

/** Where a note is (put away, where it would be once back). */
export function whereIs(n: Pick<Note, "board_id" | "space"> & { id?: number }, f: WhereFacts): Where {
  const id = n.id ?? null;
  if (id != null && f.inboxes.has(id)) return INBOX;
  const own = id == null ? undefined : f.own.get(id);
  const on = boardOf(n, f.boards);
  // (Its card on its own board, or on one that isn't there now: at home, while its board shows.)
  if (own != null && f.boards.get(own) === n.space && n.board_id != null && (on == null || on === own)) return { at: "home", id: own };
  if (on != null) return { at: "board", id: on };
  // (Given a board by an older Dobo, which doesn't know the mark, it waits no more.)
  return id != null && own == null && n.board_id == null && f.waits.has(id) ? INBOX : MAIN;
}

/** The board a note counts under, for paths, filters and the Calendar: its board; at home, the
 * board it is; on a main board or in the Inbox, none. */
export const countsUnder = (w: Where): number | null => (w.at === "board" || w.at === "home" ? w.id : null);

/** The same place. */
export const sameWhere = (a: Where, b: Where): boolean => a.at === b.at && countsUnder(a) === countsUnder(b);
