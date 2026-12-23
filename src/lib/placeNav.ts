// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Moving around boards and folders, as the board shows it (pure, so it can be tested): the tree's
// rows and its keys, the way up and forward again, which way the board slides, the breadcrumb
// folding its middle when it's long, what a reminder may open, and the words a folder's card says.
import { childrenOf, pathOf } from "./places";
import { t } from "./i18n.svelte";
import type { Place, Space, SpaceView } from "./types";

// ---- The tree ----

export type RowKind = "main" | "board" | "folder";

/** A row of the tree as shown (a folded folder's contents aren't rows). */
export interface TreeRow<Kind = RowKind | "more"> {
  /** "main:work" for a main board, "more:12" for what folder 12 doesn't show, else the place's id as
   * text. */
  key: string;
  /** "more": what a folder kept short doesn't show, in one line ("2 more in Studio"). */
  kind: Kind;
  space: Space;
  /** The place (none for a main board, nor for "more"). */
  place: Place | null;
  /** How deep it is: 0 for a main board and the places at the top level. */
  depth: number;
  /** The row of the folder it is in (null at the top). */
  parent: string | null;
  /** A folder with something in it. */
  hasChildren: boolean;
  /** A folder shown open. */
  expanded: boolean;
  /** "more": the folder kept short, and how many it doesn't show. */
  more?: { folder: Place; n: number };
}

export const mainKey = (space: Space): string => `main:${space}`;
export const placeKey = (id: number): string => String(id);
export const moreKey = (folder: number): string => `more:${folder}`;

/** The tree's rows for these spaces (in All: Work's, then Personal's), each space's main board
 * first, then its top level (its boards, then its folders), each folder followed by what it holds
 * unless it is folded (`folded`: the ids of the folders shown folded). Only the places this
 * version shows (`shown`). `hidden`: what each folder kept short doesn't show (treeShort.ts): one row
 * says how many, before the folder open in it (or where they were, when they all come after). */
export function treeRows(places: readonly Place[], spaces: readonly Space[], folded: ReadonlySet<number>, shown: ReadonlySet<number>): TreeRow<RowKind>[];
export function treeRows(places: readonly Place[], spaces: readonly Space[], folded: ReadonlySet<number>, shown: ReadonlySet<number>, hidden: ReadonlyMap<number, ReadonlySet<number>>): TreeRow[];
export function treeRows(places: readonly Place[], spaces: readonly Space[], folded: ReadonlySet<number>, shown: ReadonlySet<number>, hidden?: ReadonlyMap<number, ReadonlySet<number>>): TreeRow[] {
  const out: TreeRow[] = [];
  for (const space of spaces) {
    out.push({ key: mainKey(space), kind: "main", space, place: null, depth: 0, parent: null, hasChildren: false, expanded: false });
    const seen = new Set<number>();
    const walk = (parent: number | null, depth: number, parentKey: string | null) => {
      const kids = childrenOf(places, space, parent);
      const gone = parent == null ? undefined : hidden?.get(parent);
      let sayAt = -1;
      if (gone) {
        const first = kids.findIndex((p) => gone.has(p.id));
        sayAt = Math.max(first, kids.findIndex((p) => p.kind === "folder" && !folded.has(p.id)));
        // (The folder open comes before them all: the line is after it, where the first was.)
        if (kids.slice(0, sayAt).every((p) => !gone.has(p.id))) sayAt = first;
      }
      for (const [k, p] of kids.entries()) {
        if (k === sayAt) out.push({ key: moreKey(parent!), kind: "more", space, place: null, depth, parent: parentKey, hasChildren: false, expanded: false, more: { folder: places.find((x) => x.id === parent)!, n: gone!.size } });
        if (!shown.has(p.id) || seen.has(p.id)) continue;
        seen.add(p.id);
        if (gone?.has(p.id)) continue;
        const folder = p.kind === "folder";
        const inside = folder && childrenOf(places, space, p.id).some((c) => shown.has(c.id));
        const open = folder && !folded.has(p.id);
        out.push({ key: placeKey(p.id), kind: folder ? "folder" : "board", space, place: p, depth, parent: parentKey, hasChildren: inside, expanded: open });
        if (folder && open) walk(p.id, depth + 1, placeKey(p.id));
      }
    };
    walk(null, 0, null);
  }
  return out;
}

/** What a key does in the tree (the WAI-ARIA tree pattern): move the keyboard to another row,
 * fold or unfold a folder, or open the row. Null: not the tree's key. */
export type TreeAction = { focus: number } | { fold: string; open: boolean } | { go: number } | null;

/** ↑ or Home on the tree's first row (`at`): up to the Calendar's row above the tree, as ↓ comes
 * down from it (full audit F8). */
export function upToCalendar(at: number, key: string): boolean {
  return at === 0 && (key === "ArrowUp" || key === "Home");
}

export function treeKey(rows: readonly TreeRow[], at: number, key: string): TreeAction {
  if (!rows.length) return null;
  const i = Math.max(0, Math.min(rows.length - 1, at));
  const r = rows[i];
  switch (key) {
    case "ArrowDown":
      return { focus: Math.min(rows.length - 1, i + 1) };
    case "ArrowUp":
      return { focus: Math.max(0, i - 1) };
    case "Home":
      return { focus: 0 };
    case "End":
      return { focus: rows.length - 1 };
    case "ArrowRight":
      // A folded folder unfolds; an open one with something in it: to its first row.
      if (r.kind !== "folder" || !r.hasChildren) return { focus: i };
      if (!r.expanded) return { fold: r.key, open: true };
      return { focus: Math.min(rows.length - 1, i + 1) };
    case "ArrowLeft": {
      // An open folder folds; anything else: up to its folder's row.
      if (r.kind === "folder" && r.expanded && r.hasChildren) return { fold: r.key, open: false };
      const up = r.parent == null ? -1 : rows.findIndex((x) => x.key === r.parent);
      return { focus: up >= 0 ? up : i };
    }
    case "Enter":
    case " ":
      return { go: i };
    default:
      return null;
  }
}

/** The folders above a place, nearest last (to unfold them so it shows in the tree). */
export const foldersAbove = (places: readonly Place[], id: number | null): number[] => (id == null ? [] : pathOf(places, id).slice(0, -1).map((p) => p.id));

// ---- Going up, and forward again ----

/** Where a view is, and the places just backed out of (the next one Forward goes to last). */
export interface PlaceSteps {
  here: number | null;
  ahead: (number | null)[];
}

/** The place one level up (its folder; at the top level, null: the main board). Undefined from
 * the main board: there's no level up. */
export function upFrom(places: readonly Place[], here: number | null): number | null | undefined {
  if (here == null) return undefined;
  const p = places.find((x) => x.id === here);
  return p ? (p.parent_id ?? null) : null;
}

/** Back one level: the place left goes ahead, for Forward. Null on the main board. */
export function stepUp(places: readonly Place[], s: PlaceSteps): PlaceSteps | null {
  const up = upFrom(places, s.here);
  if (up === undefined) return null;
  return { here: up, ahead: [...s.ahead, s.here] };
}

/** Forward again to the place just backed out of (one that's gone is passed over). Null when
 * there's none. */
export function stepForward(s: PlaceSteps, there: (id: number | null) => boolean): PlaceSteps | null {
  const ahead = [...s.ahead];
  while (ahead.length) {
    const next = ahead.pop()!;
    if (next !== s.here && there(next)) return { here: next, ahead };
  }
  return null;
}

/** Straight to a place. Up to one above (a folder of the path, or the main board), the levels
 * left go ahead, so Forward walks them down again; anywhere else, nothing is ahead any more. */
export function stepTo(places: readonly Place[], s: PlaceSteps, to: number | null): PlaceSteps {
  if (to === s.here) return s;
  const path = s.here == null ? [] : pathOf(places, s.here).map((p) => p.id as number | null);
  const chain = [null, ...path];
  const at = chain.indexOf(to);
  if (at < 0 || at === chain.length - 1) return { here: to, ahead: [] };
  // (Ahead in the order Forward takes them: the nearest level last.)
  const left = chain.slice(at + 1).reverse();
  return { here: to, ahead: [...s.ahead, ...left] };
}

/** How deep a place is (the main board: 0; a place at the top level: 1). */
export const depthOf = (places: readonly Place[], id: number | null): number => (id == null ? 0 : Math.max(1, pathOf(places, id).length));

/** Which way the board slides from one place to another: 1 deeper (the new place comes in from
 * the right), -1 back up (from the left). At the same depth, by the tree's order; across spaces,
 * Work comes before Personal. */
export function slideWay(places: readonly Place[], from: number | null, to: number | null, order: readonly string[] = []): 1 | -1 | 0 {
  if (from === to) return 0;
  const a = depthOf(places, from);
  const b = depthOf(places, to);
  if (a !== b) return b > a ? 1 : -1;
  const ia = order.indexOf(from == null ? "" : placeKey(from));
  const ib = order.indexOf(to == null ? "" : placeKey(to));
  return ib >= ia ? 1 : -1;
}

// ---- The breadcrumb ----

/** Which crumbs fold into "…" for the path to fit `room` (widths: each crumb's own; `sep`: a
 * separator and its gaps; `dots`: the "…" crumb). The first and the last never fold; the middle
 * ones go first, from the start (the folder you're in stays longest). Empty when it all fits.
 * (Past that, the first crumb shortens, and only then the current one: CSS.) */
export function foldedCrumbs(widths: readonly number[], room: number, sep: number, dots: number): number[] {
  const n = widths.length;
  const total = (hidden: number) => {
    const shown = widths.filter((_, i) => i === 0 || i === n - 1 || i > hidden);
    // (Folded ones are one "…", with its own separator.)
    return shown.reduce((a, w) => a + w, 0) + (shown.length - 1) * sep + (hidden > 0 ? dots + sep : 0);
  };
  // (No slack, but what rounding leaves between equal sums: a board's path has just its own width to be in,
  // and folded there now and then with the whole bar free beside it.)
  room += 1 / 32;
  if (n <= 2 || total(0) <= room) return [];
  let hidden = 1;
  while (hidden < n - 2 && total(hidden) > room) hidden++;
  return Array.from({ length: hidden }, (_, k) => k + 1);
}

// ---- A reminder whose note is on another board ----

export interface RingNow {
  view: SpaceView;
  /** The place open in each view (as shown: a place that's gone is the main board). */
  here: Record<SpaceView, number | null>;
  /** The reminder's space. */
  space: Space;
  /** Its note's board (null: its main board); undefined: it shows on every board anyway (the
   * Inbox) or on none (archived, not found). */
  board: number | null | undefined;
  /** Words being typed in a note or a line: nothing changes under them. */
  typing: boolean;
}

/** What the board does: nothing ("stay"); show the note ("show": the view and its place, and
 * what to go back to); or only offer it ("offer": words are being typed). */
export type RingPlan =
  | { kind: "stay" }
  | {
      kind: "show" | "offer";
      /** The view it shows in, and the place opened there. */
      view: SpaceView;
      at: number | null;
      /** The view shown before, and the place that was open in `view` (what Back gives again). */
      back: SpaceView;
      prev: number | null;
      spaceChanged: boolean;
      placeChanged: boolean;
    };

export function ringPlan(r: RingNow): RingPlan {
  const view: SpaceView = r.view === "all" || r.view === r.space ? r.view : r.space;
  const spaceChanged = view !== r.view;
  const now = r.here[view];
  // (A note on its main board shows at the top of its space, and at the top of All.)
  const placeChanged = r.board !== undefined && r.board !== now;
  if (!spaceChanged && !placeChanged) return { kind: "stay" };
  const at = placeChanged ? r.board! : now;
  return { kind: r.typing ? "offer" : "show", view, at, back: r.view, prev: now, spaceChanged, placeChanged };
}

/** Words are being typed where a reminder mustn't change the board under them: a field in a
 * note or a line (on the board, `.scroll`, or the Inbox at its top that stays, `[data-board-col]`),
 * a name in the tree or the Move to… filter (their meaning depends on the place open), or the
 * entry line with something in it. */
export function typingAt(a: { tagName?: string; id?: string; value?: string; isContentEditable?: boolean; closest?: (s: string) => unknown } | null | undefined): boolean {
  if (!a?.closest) return false;
  const field = a.tagName === "INPUT" || a.tagName === "TEXTAREA" || !!a.isContentEditable;
  if (!field) return false;
  if (a.id === "capture") return (a.value ?? "").trim() !== "";
  return !!a.closest(".scroll, [data-board-col], [data-tree], .picker");
}

// ---- The tree pushing the board ----

/** The width the board's notes are laid out in while the tree pushes it (`by`: how much the
 * board's width changes from `width`, in screen pixels; `z`: the note-size zoom). Null when it
 * isn't being pushed. A push turned round half-way (closing, then opening again) starts again
 * from the width the board has then. */
export const pushWidth = (width: number, by: number, z: number, min: number): number | null => (by && width > 0 ? Math.max(min, width + by / z) : null);

/** Where the board scrolls to when another place opens: the top (so Back and the path show),
 * unless it is there already (null). */
export const scrollForPlace = (from: number | null, to: number | null, top: number): number | null => (from !== to && top > 0 ? 0 : null);

// ---- The tree's head, level with the board's top row (App audit fix D) ----

/** How far the tree's head (BOARDS and its ×) sits below its usual place, to be level with the
 * board's first row. Its middle is level with the path bar's Back (the board's 20 px top, then
 * 34 px: 37 px down; `barred`: a path bar or the Calendar's bar shows: 0). On a main board the
 * Inbox strip comes first instead: its head's middle is 24 px into it at the notes' size (`zoom`),
 * under the same top (28 px under pins or tape, `held`). */
export function treeHeadDrop(barred: boolean, held: boolean, zoom: number): number {
  // (Not rounded to the pixel: at the Large size, 10.6 px; rounded, half a pixel off the strip's
  // head. App audit fixes, board-places L6. To a hundredth: no 10.599999999999998.)
  return barred ? 0 : Math.max(0, Math.round(((held ? 28 : 20) + 24 * zoom - 37) * 100) / 100);
}

// ---- A folder's cards ----

/** What a folder holds, in words: "2 boards · 1 folder", or "Empty". */
export function holdsWords(boards: number, folders: number): string {
  const parts = [...(boards ? [t("{n} boards", { n: boards })] : []), ...(folders ? [t("{n} folders", { n: folders })] : [])];
  return parts.length ? parts.join(" · ") : t("Empty (folder)");
}

/** A board's card: "Board · 3 notes" ("Board · no notes"). */
export const boardWords = (notes: number): string => `${t("Board")} · ${notes ? t("{n} notes", { n: notes }) : t("no notes")}`;

/** The icon of a folder by what it holds. */
export const folderIcon = (boards: number, folders: number): string =>
  boards && folders ? "folder-both" : boards ? "folder-boards" : folders ? "folder-folders" : "folder-empty";
