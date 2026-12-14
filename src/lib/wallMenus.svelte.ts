// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The menus of the Wall's cards, drawn at 100 % in a layer of the screen's (WallMenus.svelte, a
// sibling of the world layer), never under the world's zoom: on the board a note's menu is drawn
// inside its card, and a line's inside its row, so on a Wall at 25 % or 300 % they were a quarter
// or three times their size, and cut at the Wall's edge (audit H3). On the Wall, a card or a row
// hands its menu (a snippet: its own state, its own words) to this host while it is open, and the
// host draws it, placed from the card's or the row's box on screen.
//
// The Wall's context ("on the wall", WALL_CTX) is set by WallView for everything in it, the cards
// and the host alike: NoteCard and ItemRow read it to send their menus here and to bring
// themselves into view by moving the camera (never by scrolling: the stage can't be scrolled).
import type { Snippet } from "svelte";
import type { Point } from "./contextmenu";

/** What a card on the Wall (and anything in it) knows of the Wall: set by WallView. */
export interface WallCtx {
  /** The menus' host. */
  menus: WallMenus;
  /** Brings an element of a card into view by moving the camera ("nearest": just enough;
   * "center": in the middle), as `scrollIntoView` does on the board. */
  reveal(el: Element, block?: "nearest" | "center"): void;
  /** A note brought to the front, or sent to the back, of its Wall (its menu's order items). */
  order(noteId: number, front: boolean): void;
  /** The Wall's board (its key: `placeKey(id)` or `mainKey(space)`): a note whose board is
   * another is a visitor there. */
  board: string;
  /** A note's picture carried out of its card and let go on the Wall's paper at (x, y) (the
   * window's px), `w` wide (world px): taken out onto the wall there (W2b). `ghost`: the small
   * copy carried, handed over (settled into the new picture's box, then gone). Whether it went. */
  takeOut?(pictureId: number, x: number, y: number, w: number, ghost?: HTMLElement): Promise<boolean>;
}

/** The context's key. */
export const WALL_CTX = Symbol("wall");

/** A menu opened from its ⋯ on the Wall: `gap` px under the button, its right edge `out` px past
 * the button's (as the board's CSS puts it), in the window's pixels. `end`: `at` is the menu's
 * top-right corner (rightclick.ts `atPointer`). */
export function menuAnchor(btn: Element | null | undefined, gap = 6, out = 6): Point | null {
  const r = btn?.getBoundingClientRect();
  return r && r.width ? { x: r.right + out, y: r.bottom + gap, end: true } : null;
}

export interface WallMenu {
  key: string;
  /** The note it belongs to (its card is drawn above the others while it is open); -1: none (a
   * words' or a zone's menu). */
  note: number;
  show: Snippet;
  /** Closes it (the camera moved: a menu left where its card was would point at nothing). */
  close: () => void;
}

/** How long a menu stays in the host once closed, for its way out to play. */
const LEAVE_MS = 360;

export class WallMenus {
  /** The menus drawn now (and those still leaving). */
  list = $state.raw<WallMenu[]>([]);
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  /** A card's or a row's menu, drawn in the host while it is open (`key`: whose); the function
   * given back lets it go once its way out has played. */
  open(key: string, note: number, show: Snippet, close: () => void): () => void {
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
    const was = this.list.find((m) => m.key === key);
    if (!was || was.show !== show) this.list = [...this.list.filter((m) => m.key !== key), { key, note, show, close }];
    return () => {
      clearTimeout(this.timers.get(key));
      this.timers.set(
        key,
        setTimeout(() => {
          this.timers.delete(key);
          this.list = this.list.filter((m) => m.key !== key);
        }, LEAVE_MS),
      );
    };
  }

  /** The notes whose menu is open (or leaving): their cards are drawn above the others. */
  get notes(): ReadonlySet<number> {
    return new Set(this.list.filter((m) => m.note >= 0).map((m) => m.note));
  }

  /** Every menu open now closes (the camera moved under them). */
  closeAll() {
    for (const m of this.list) if (!this.timers.has(m.key)) m.close();
  }
}
