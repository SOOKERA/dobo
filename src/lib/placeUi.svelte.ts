// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Making and tidying boards and folders, as the board shows it: a new one's name field (in the
// tree, or as a card in a folder), renaming in place, the right-click menu of a row or a card,
// the Move to… picker, a row briefly lit, and a note carried over the tree. The rules are in
// placeEdit.ts and places.ts; the changes (and their Undo) in the store.
import { tick, untrack } from "svelte";
import { store } from "./store.svelte";
import { tree } from "./tree.svelte";
import { foldersAbove, placeKey } from "./placeNav";
import { createProblem, problemText, renameProblem, type PlaceProblem } from "./places";
import { t } from "./i18n.svelte";
import { deleteAsk, newPlaceParent } from "./placeEdit";
import { wall } from "./wall.svelte";
import type { Point } from "./contextmenu";
import type { Place, PlaceKind, Space } from "./types";

/** Where a name field shows: a row of the tree, or a card in a folder's view. */
export type NameAt = "tree" | "cards";

export interface Draft {
  space: Space;
  kind: PlaceKind;
  parent: number | null;
  at: NameAt;
  /** Each new field its own (a field taken away and another opened never share their motion). */
  n: number;
}

/** What a place's menu is for: a row or a card (its place; null: a main board), or the empty
 * space of the tree or of a folder's view (`parent`: where New board makes one). `path`: from the
 * path over the board, a pin or Recent (its Rename names it in the tree; no F2 there). "note": a note
 * pinned, or in Recent. */
export type MenuFor = { kind: "place"; place: Place; at: NameAt; path?: boolean } | { kind: "main"; space: Space } | { kind: "note"; note: number } | { kind: "empty"; space: Space; parent: number | null; at: NameAt };

/** What the picker is for: a note's "Move to board…", a board's or folder's "Move to…", or a
 * note's "Put on a wall…" (the walls of its space). */
export type PickFor = { note: number } | { place: number } | { wall: number };

/** A note carried over the tree or the path: what it's over, and whether it shows as a small
 * paper (outside the board, where its card would be cut off). */
export interface NoteCarry {
  id: number;
  x: number;
  y: number;
  /** The board it would go to ("board:12", "main:work", "main:*"), when it can. */
  over: string | null;
  /** Shown as a small paper at the pointer (outside the board). */
  chip: boolean;
}

/** What follows the pointer while a row is dragged, or a note is carried outside the board (its
 * card would be cut off there): a small paper with its name. `land`: it settles there (onto a
 * row it goes into, shrinking away; back home, lying down), then goes. */
export interface Chip {
  kind: "note" | "board" | "folder";
  label: string;
  x: number;
  y: number;
  tilt: number;
  /** A note's paper colour. */
  bg?: string;
  land?: { x: number; y: number; into: boolean };
}

let drafts = 0;
/** How long after a drag the tree is put right. */
const SETTLE_MS = 900;

/** A problem's words under a name field: a name taken said short (the field shows the name). */
export function fieldWords(p: NonNullable<PlaceProblem>): string {
  return p.key === "There’s already a board or folder called “{name}” here." ? t("There’s already one by that name here.") : problemText(p);
}

class PlaceUi {
  draft = $state.raw<Draft | null>(null);
  renaming = $state.raw<{ id: number; at: NameAt } | null>(null);
  /** A row (or card) lit for a moment: a folder just made, a place just moved. */
  flash = $state.raw<{ key: string; t: number } | null>(null);
  menu = $state.raw<{ at: Point; for: MenuFor; keys?: boolean; ask?: boolean } | null>(null);
  /** The picker open. `keep`: what lets go of something held for as long as it is open, run once
   * it closes (the room under the notes the menu it took the place of was given: NoteMenu). */
  picker = $state.raw<{ at: Point; for: PickFor; keep?: () => void } | null>(null);
  carry = $state.raw<NoteCarry | null>(null);
  chip = $state.raw<Chip | null>(null);
  /** The key of a place just made from its name field: its row comes in where the field was,
   * without growing in again. */
  made: string | null = null;
  /** The row the keyboard goes back to when a name field closes (its place's), if any. */
  focusKey: string | null = null;
  /** The folder what was last dragged or made went into (null: the top level, nowhere): it stays open
   * in the tree as the others a drag opened fold again. */
  landed: number | null = null;

  /** A new board or folder: its name field, in the tree (opened when it isn't) or in a folder's
   * view (`at`). By default in the folder open (on a board: its folder; else the top level). */
  startNew(kind: PlaceKind, opts: { at?: NameAt; parent?: number | null; space?: Space } = {}) {
    const open = store.openPlace;
    const parent = opts.parent !== undefined ? opts.parent : newPlaceParent(open);
    const space = opts.space ?? (parent != null ? (store.places.find((p) => p.id === parent)?.space ?? store.space) : (open?.space ?? store.space));
    const at = opts.at ?? "tree";
    this.renaming = null;
    if (at === "tree") {
      // (Where it goes shows: the tree open, never remembered for it, the folders above it
      // unfolded.)
      tree.openForField();
      const unfold = parent == null ? [] : [...foldersAbove(store.places, parent), parent];
      if (unfold.some((f) => tree.folded.has(f))) tree.setFolded(unfold, false);
    }
    this.draft = { space, kind, parent, at, n: ++drafts };
  }

  /** Why the name typed can't be taken (quietly under the field), or "". */
  draftProblem(name: string): string {
    const d = this.draft;
    if (!d || !name.trim()) return "";
    const p = createProblem(store.places, d.space, d.parent, d.kind, name);
    return p ? fieldWords(p) : "";
  }

  renameProblem(id: number, name: string): string {
    if (!name.trim()) return "";
    const p = renameProblem(store.places, id, name);
    return p ? fieldWords(p) : "";
  }

  /** The name field's Enter: made (a board opens; a folder stays where you are, lit), or kept
   * open when the name is taken. Nothing typed: the field goes, nothing made. */
  async saveDraft(name: string): Promise<boolean> {
    const d = this.draft;
    if (!d) return false;
    if (!name.trim()) return (this.cancelDraft(), true);
    if (this.draftProblem(name)) return false;
    const made = await store.createPlace(d.space, d.kind, d.parent, name);
    if (!made) return false;
    const key = placeKey(made.id);
    this.made = key;
    // (Where the keyboard goes once the field has gone: the new row.)
    this.focusKey = key;
    if (made.kind === "board") {
      store.goPlace(made.id);
      // (Over the board, the tree makes way for the board just made, as a pick does.)
      if (d.at === "tree" && tree.over) tree.close();
    } else this.lit(key);
    if (this.draft?.n === d.n) this.draft = null;
    tree.fieldDone();
    await tick();
    this.made = null;
    return true;
  }

  cancelDraft() {
    this.draft = null;
    tree.fieldDone();
  }

  startRename(p: Place, at: NameAt = "tree") {
    this.draft = null;
    if (at === "tree") {
      // (From the path over the board: its row shows, the tree open (never remembered for it),
      // the folders above it unfolded.)
      tree.openForField();
      tree.reveal(p.id);
    }
    this.renaming = { id: p.id, at };
  }

  /** Enter in a rename: the new name (the same, or nothing typed: as it was). Kept open when the
   * name is taken. */
  async saveRename(name: string): Promise<boolean> {
    const r = this.renaming;
    if (!r) return false;
    const p = store.places.find((x) => x.id === r.id);
    if (!p || !name.trim() || name.trim() === p.name) {
      // (Done all the same: a tree opened over the board only for it closes again, the keyboard
      // back on its row.)
      if (p) this.focusKey = placeKey(p.id);
      this.renaming = null;
      tree.fieldDone();
      return true;
    }
    if (this.renameProblem(p.id, name)) return false;
    this.focusKey = placeKey(p.id);
    this.renaming = null;
    tree.fieldDone();
    await store.renamePlace(p, name);
    return true;
  }

  cancelRename() {
    this.renaming = null;
    tree.fieldDone();
  }

  /** Move to…'s pick for a board or folder (`parent`; null: the top level): moved, lit where it
   * went (its folder unfolded in the tree), and said with Undo, as a note's move is: from a
   * folder's cards, nothing else shows where it went. */
  async movePlace(p: Place, parent: number | null): Promise<boolean> {
    if (!(await store.movePlace(p, parent))) return false;
    if (store.begun) tree.reveal(p.id);
    else if (parent != null && tree.folded.has(parent)) tree.setFolded([parent], false);
    this.lit(placeKey(p.id));
    const name = p.name;
    const board = p.kind === "board";
    const folder = parent == null ? null : (store.places.find((x) => x.id === parent)?.name ?? null);
    store.showToast(
      () =>
        folder == null
          ? board
            ? t("Board “{name}” moved to the top level", { name })
            : t("Folder “{name}” moved to the top level", { name })
          : board
            ? t("Board “{name}” moved to {folder}", { name, folder })
            : t("Folder “{name}” moved to {folder}", { name, folder }),
      { label: () => t("Undo"), run: () => void store.undo() },
    );
    return true;
  }

  lit(key: string) {
    const p = store.places.find((x) => placeKey(x.id) === key);
    if (p) this.landed = p.kind === "folder" ? p.id : (p.parent_id ?? null);
    this.flash = { key, t: performance.now() };
    setTimeout(() => {
      if (this.flash?.key === key) this.flash = null;
    }, 1400);
  }

  /** A place's menu (`ask`: straight to Delete's question, the Delete key's). */
  openMenu(at: Point, what: MenuFor, keys = false, ask = false) {
    this.picker = null;
    this.menu = { at, for: what, keys, ask };
  }

  openPicker(at: Point, what: PickFor, keep?: () => void) {
    this.menu = null;
    this.picker = { at, for: what, keep };
  }
}

export const placeUi = new PlaceUi();

/** What Delete asks before a board or folder goes (placeEdit.ts `deleteAsk`): a board's notes,
 * and what its wall holds besides them, which goes with it. */
export function askBeforeDelete(p: Place): string | null {
  return p.kind === "board" ? deleteAsk(store.places, p, store.notesOn(p.id).length, wall.looseOn(placeKey(p.id))) : deleteAsk(store.places, p, 0);
}

/** Whether a new one's name field can still show where it was opened: its folder is there (a
 * folder of its space, shown), in the tree of the view showing or in that folder's open view. */
export function draftLives(d: Draft): boolean {
  const view = store.view;
  if (view !== "all" && view !== d.space) return false;
  if (d.parent != null && !store.places.some((p) => p.id === d.parent && p.kind === "folder" && p.space === d.space && store.shown.has(p.id))) return false;
  return d.at === "tree" || store.openPlace?.id === d.parent;
}

// A name field that can't show any more (its folder gone with an Undo, its folder's view left)
// goes, so nothing waits on a field nobody sees (the tree's and the cards' motion).
if (typeof window !== "undefined")
  $effect.root(() => {
    $effect(() => {
      const d = placeUi.draft;
      if (d && !draftLives(d)) untrack(() => placeUi.cancelDraft());
    });
    // A drag over: the folders it opened by being held over them fold again, a moment after, once what
    // it dropped has been seen landing; the one it went into stays.
    let settling: ReturnType<typeof setTimeout> | undefined;
    $effect(() => {
      const on = store.carrying;
      untrack(() => {
        clearTimeout(settling);
        if (on) placeUi.landed = null;
        else if (tree.held) settling = setTimeout(() => tree.settle(placeUi.landed), SETTLE_MS);
      });
    });
  });
