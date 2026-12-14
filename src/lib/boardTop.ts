// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board's top (App.svelte): Back and the path, then the Inbox, stay in sight while the notes
// scroll. Nothing paints behind them: the notes going up fade into the board's own look (its
// colour, texture or picture, drawn once behind everything: BoardBackground) just under the
// Inbox, so there is no band, line or seam, whatever the look. When the top would take too much
// of the board (a short board, a long open Inbox), it scrolls with the notes, as before. (The
// look back opens at the top of the notes, under it: the top stays.)

/** Where a menu or a card opened on a line fits, and what scrolls to show it whole: the board's
 * notes (`.scroll`), or the whole board for a line in the Inbox at the top that stays. */
export const ROOM = ".scroll, [data-board-col], [data-wall-menus]";

/** The room is the whole board (a line in the Inbox at the top that stays): it never scrolls, so
 * what opens there must fit as it is (lib/rightclick `atPointer`, lib/cardPlace `opensUp`). */
export function fixedRoom(room: Element | null | undefined): boolean {
  // (The Wall's menus too: its stage never scrolls, so what opens there must fit as it is.)
  return !!room && room.matches("[data-board-col], [data-wall-menus]");
}

/** How tall the fade is where the notes go up under the top (only while the board is scrolled:
 * at rest, the pins and tape of the first row show whole). */
export const FADE = 24;

/** How far under the board's top something brought into view lands: `plain` on a board whose
 * top scrolls with it, clear of the fade on one whose top stays (`.scroll.pinned`). */
export function topRoom(board: Element | null | undefined, plain: number): number {
  return board?.classList.contains("pinned") ? Math.max(plain, FADE + 6) : plain;
}

/** The board's height (px) from which its top stays in sight, and the one under which it goes
 * back to scrolling with the notes. Apart, so a window resized round the line never flickers. */
export const PIN_FROM = 340;
export const UNPIN_UNDER = 310;
/** How much of the board the top may take and stay (an open Inbox growing), and how much less
 * it must take to stay again (folding; and as Dobo starts, whatever it was before). */
export const TOP_MOST = 0.55;
export const TOP_BACK = 0.45;

/** Whether the top stays in sight on a board `h` px tall, the top needing `need` px of it (it
 * did: `was`). */
export function keepTop(was: boolean, h: number, need: number): boolean {
  return was ? h >= UNPIN_UNDER && need <= h * TOP_MOST : h >= PIN_FROM && need <= h * TOP_BACK;
}
