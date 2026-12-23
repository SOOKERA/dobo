// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The ways into a note's page from the board (step B, "the way in"): which notes open as a page,
// when a card shows its lines mark (and keeps its room), and the first words a card shows when its
// note holds only writing. Read by NoteCard and NoteMenu; nothing here runs at import.
import type { PageInfo } from "./types";

/** Every note opens as a page but the Inbox (D10), and the tours' samples, kept in memory only. */
export function opensAsPage(note: number, inbox: ReadonlySet<number>, inMemory: (id: number) => boolean): boolean {
  return !inbox.has(note) && !inMemory(note);
}

/** A card's lines mark: shown once its page holds something (`shown`), its room in the head kept
 * from its first writing on, emptied page or not (`room`), so the title never moves as the mark
 * comes and goes. Before any writing, nothing: the card is step A's. */
export function pageMark(info: Pick<PageInfo, "holds"> | undefined, opens: boolean): { room: boolean; shown: boolean } {
  if (!opens || !info) return { room: false, shown: false };
  return { room: true, shown: info.holds > 0 };
}

/** The first words a card shows where "2 to do" would be: only when its note holds only writing
 * (no lines, no blank lines waiting), else nothing (ARCHITECTURE §4). */
export function firstWords(info: Pick<PageInfo, "holds" | "summary"> | undefined, opens: boolean, lines: number): string {
  if (lines > 0 || !pageMark(info, opens).shown) return "";
  return info?.summary ?? "";
}
