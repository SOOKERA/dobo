// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The picture viewer (double-click a picture): which pictures, which one is showing.
import { store } from "./store.svelte";
import type { Picture } from "./types";

class Viewer {
  pictures = $state<Picture[]>([]);
  index = $state(0);
  open = $state(false);
}

export const viewer = new Viewer();

export function openViewer(pictures: Picture[], index: number) {
  viewer.pictures = pictures;
  viewer.index = index;
  viewer.open = true;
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
