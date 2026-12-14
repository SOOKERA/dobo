// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The picture viewer (double-click a picture): which pictures, which one is showing.
//
// Opened from a wall (W2b, a picture double-clicked there), it shows that wall's pictures in
// reading order (row by row from the top, left to right), each as itself (the original: the
// Viewer is where a picture is seen whole). Removing one there takes it off the wall (one step,
// Undo brings it back); the list follows the wall: a picture gone from it (removed, put in a
// note) leaves, one brought back by Undo is back in its place.
import { store } from "./store.svelte";
import { readingPictures } from "./wallPics";
import type { Picture, WallItem } from "./types";

class Viewer {
  pictures = $state<Picture[]>([]);
  index = $state(0);
  open = $state(false);
  /** Opened from a wall: its board and its pictures' rows in reading order as it opened (null:
   * a note's or a line's pictures). */
  wall = $state.raw<{ board: string; ids: string[] } | null>(null);
}

export const viewer = new Viewer();

export function openViewer(pictures: Picture[], index: number) {
  viewer.wall = null;
  viewer.pictures = pictures;
  viewer.index = index;
  viewer.open = true;
}

/** The viewer opened on a wall's pictures (`rows`: its rows), in reading order, at `id`. */
export function openWallViewer(board: string, rows: readonly WallItem[], id: string) {
  const ids = readingPictures(rows.filter((r) => r.board === board)).map((r) => r.id);
  const at = ids.indexOf(id);
  if (at < 0) return;
  viewer.pictures = [];
  viewer.wall = { board, ids };
  viewer.index = at;
  viewer.open = true;
}

/** A wall's pictures as the viewer shows them: those of `ids` still on the wall, in that order,
 * each as a picture (its id below 0 and steady: its place in `ids`; never a note's), with their
 * rows' ids alongside. */
export function wallPictures(ids: readonly string[], byId: ReadonlyMap<string, WallItem>): { pics: Picture[]; ids: string[] } {
  const pics: Picture[] = [];
  const live: string[] = [];
  ids.forEach((id, k) => {
    const r = byId.get(id);
    if (!r || r.kind !== "picture" || !r.path) return;
    pics.push({ id: -(k + 1), note_id: -1, item_id: null, path: r.path, sort: k, created_at: r.created_at });
    live.push(id);
  });
  return { pics, ids: live };
}

/** The picture shown once a wall's list has changed: the one removed last from this viewer when
 * it is back (its Undo: shown, as a note's picture brought back is; W2b fix round, audit L5),
 * else the same one where it still is, else the one that took its place (the last, when it was
 * the last); -1: none left (the viewer closes). */
export function followWall(ids: readonly string[], shown: string | null, index: number, back: string | null = null): number {
  if (!ids.length) return -1;
  const again = back ? ids.indexOf(back) : -1;
  if (again >= 0) return again;
  const at = shown ? ids.indexOf(shown) : -1;
  return at >= 0 ? at : Math.max(0, Math.min(index, ids.length - 1));
}

/** A picture removed from the viewer comes back with Undo (store `deletePicture`): while the
 * viewer shows its note's (or line's) pictures, it is back in the list, where it was, and shown;
 * removed again by Redo, it goes from the list (the viewer closes with the last one). App audit
 * data M4. */
export function viewerFollows(back: Picture | null, gone: number | null) {
  if (!viewer.open || !viewer.pictures.length) return;
  if (gone != null) {
    const i = viewer.pictures.findIndex((x) => x.id === gone);
    if (i < 0) return;
    viewer.pictures = viewer.pictures.filter((x) => x.id !== gone);
    if (!viewer.pictures.length) viewer.open = false;
    else viewer.index = Math.min(i < viewer.index ? viewer.index - 1 : viewer.index, viewer.pictures.length - 1);
    return;
  }
  const first = viewer.pictures[0];
  if (!back || back.note_id !== first.note_id || (back.item_id ?? null) !== (first.item_id ?? null)) return;
  const list = back.item_id != null ? store.picturesByItem.get(back.item_id) : store.picturesByNote.get(back.note_id);
  const i = list?.findIndex((x) => x.id === back.id) ?? -1;
  if (!list || i < 0) return;
  viewer.pictures = list;
  viewer.index = i;
}
store.picturesChanged = viewerFollows;
