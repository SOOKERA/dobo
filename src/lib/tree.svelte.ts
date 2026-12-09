// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tree of boards and folders at the board's left (TreePanel.svelte). With room, it pushes the
// board aside, and whether it is open is remembered (`tree_open`); when the board would be left
// too narrow (under MIN_BOARD, the docked panel), it opens over the board instead, for a moment:
// a pick, a click away or Esc closes it, and that isn't remembered (it would cover the board at
// the next start). Folded folders are remembered too (`tree_folded`).
import { store } from "./store.svelte";
import { LIVE } from "./keys";

/** The tree's width. */
export const TREE_W = 256;
/** Narrower than this left for the board, the tree opens over it instead of pushing it. */
export const MIN_BOARD = 520;
/** How long the push takes (both ways). */
export const PUSH_MS = 340;

/** Not room enough to push the board for a stage this wide (0: not measured yet: neither). */
export const overFor = (room: number): boolean => room > 0 && room - TREE_W < MIN_BOARD;

/** The two Boards buttons that open the tree: the header's, and the chip at the head of the Inbox
 * strip (InboxStrip.svelte). */
export type Opener = "header" | "strip";
export const OPENERS: Record<Opener, string> = { header: ".boards-btn", strip: "[data-boards-chip]" };
/** The Boards button the keyboard goes back to: the one that opened the tree, else the header's
 * (the strip's can be out of sight, under a view). `find` skips a copy on its way out (keys.ts
 * `LIVE`), as the strip's Tab does. */
export function openerEl(by: Opener, find: (sel: string) => HTMLElement | null): HTMLElement | null {
  return (by === "strip" ? find(OPENERS.strip) : null) ?? find(OPENERS.header);
}

class Tree {
  /** The board's stage width, as measured (0: not yet, at launch). */
  room = $state(0);
  /** Not room enough to push: the tree opens over the board. */
  over = $derived(overFor(this.room));
  /** Room to push, measured (never on the first frame, before the stage is laid out). */
  canPush = $derived(this.room > 0 && !this.over);
  /** Open over the board (only while `over`; forgotten as soon as there's room to push again,
   * so it never comes back by itself when the window narrows again). */
  overOpen = $state(false);
  /** Opened from the keyboard (Ctrl+Shift+B), when: the tree takes the keyboard as it shows. */
  keysAt = $state(0);
  /** Open beside the board only for a name field (New board, Rename from the path): it stays
   * for the session, never remembered (`tree_open` is the user's own choice). */
  private pushFor = $state(false);
  /** Opened only for a name field: over the board, it closes again when the field is done. */
  forField = false;
  /** Used with the keyboard since it opened (a key pressed in it; a click in it says no): over
   * the board, closing gives the keyboard back to the Boards button only then. */
  keyed = false;
  /** The Boards button that opened it last (Ctrl+Shift+B, a carried note, a name field: the
   * header's), where the keyboard goes back to. */
  by: Opener = "header";

  /** The stage's width, measured: pushing or over the board. */
  setRoom(w: number) {
    const was = this.over;
    this.room = w;
    if (overFor(w) !== was) {
      this.overOpen = false;
      this.pushFor = false;
      this.forField = false;
    }
  }

  /** Pushing, as remembered. */
  get pref(): boolean {
    return store.settings.tree_open === true;
  }

  get open(): boolean {
    return this.over ? this.overOpen : this.pref || this.pushFor;
  }

  /** Opens or closes it (`keys`: the keyboard goes into it; `keyed`: it was asked for with the
   * keyboard, not a click; `by`: the Boards button pressed, if one was). */
  toggle(keys = false, keyed = keys, by: Opener = "header") {
    const opening = !this.open;
    this.forField = false;
    if (opening) this.by = by;
    if (this.over) {
      if (!opening) this.keysBack(!keyed);
      else this.keyed = keyed;
      this.overOpen = opening;
    } else {
      this.pushFor = false;
      void store.setSetting("tree_open", opening);
    }
    if (opening && keys) this.keysAt = performance.now();
  }

  /** Closes it (`mouse`: by a click, such as on the veil: the keyboard never goes to the Boards
   * button then). */
  close(mouse = false) {
    this.forField = false;
    if (this.over) {
      if (this.overOpen) this.keysBack(mouse);
      this.overOpen = false;
    } else {
      this.pushFor = false;
      if (this.pref) void store.setSetting("tree_open", false);
    }
  }

  /** Opens it for a name field (New board, Rename from the path), never remembered. */
  openForField() {
    if (this.open) return;
    this.keyed = false;
    this.by = "header";
    if (this.over) this.overOpen = true;
    else this.pushFor = true;
    this.forField = true;
  }

  /** A name field done (saved or not): opened over the board only for it, the tree closes again;
   * beside the board, it stays. */
  fieldDone() {
    if (this.forField && this.over && this.overOpen) this.close();
    this.forField = false;
  }

  /** Closing over the board with the keyboard in it. Used with the keyboard (a row picked with
   * Enter, Esc, Ctrl+Shift+B), the keyboard goes back to the Boards button that opened it (the
   * header's or the Inbox strip's); after
   * a click (a row, the veil), a new board's name or a rename, it leaves the tree for the board
   * (nothing has it: the board's own keys work). */
  private keysBack(mouse: boolean) {
    if (typeof document === "undefined") return;
    const a = document.activeElement as HTMLElement | null;
    if (!a?.closest("[data-tree]")) return;
    const keys = !mouse && a.tagName !== "INPUT" && (this.keyed || a.matches(":focus-visible"));
    this.keyed = false;
    if (!keys) return void a.blur();
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (!now || now === document.body || !now.isConnected || now.closest("[data-tree]")) openerEl(this.by, (sel) => document.querySelector<HTMLElement>(sel + LIVE))?.focus({ preventScroll: true });
    });
  }

  /** The folders shown folded. */
  get folded(): Set<number> {
    const v = store.settings.tree_folded;
    return new Set(Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : []);
  }

  /** Folds or unfolds folders (the ids of places that are gone are let go). */
  setFolded(ids: number[], fold: boolean) {
    const now = this.folded;
    const known = new Set(store.places.map((p) => p.id));
    for (const id of ids) {
      if (fold) now.add(id);
      else now.delete(id);
    }
    const next = [...now].filter((id) => known.has(id)).sort((a, b) => a - b);
    const was = [...this.folded].sort((a, b) => a - b);
    if (next.join() !== was.join()) void store.setSetting("tree_folded", next);
  }
}

export const tree = new Tree();
