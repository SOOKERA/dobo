// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Files dropped from the computer onto the board: a picture goes into the note's pictures,
// any other file becomes a line with a file card. Outside a note: into the Inbox.
//
// On a Wall's paper (W2b), its pictures go on that wall, laid in a row where they were dropped
// (wallUi's hands). The window's own drop gives paths only, never bytes: a drag from a browser
// that brings a file (some hand over a copy they keep) is taken as a file of this computer,
// copied, never fetched; one that brings no file says to copy the picture and paste it (paste is
// the bytes' way in). Other files on the paper are left: a wall holds pictures. Dobo never
// fetches an address.
//
// A page showing (nothing over it) takes what is dropped on it: pictures and files go into its
// writing, where they land (lib/page.svelte.ts `drop`), never to a note or an Inbox out of sight.
import { tick } from "svelte";
import { store, IMAGE_EXT } from "./store.svelte";
import type { DropEvent } from "./backend";
import { look } from "./look.svelte";
import { inMemory } from "./sample";
import { wallUi } from "./wallUi.svelte";
import { wallDrop } from "./wallPics";
import { wallTour } from "./wallTour.svelte";
import { besideUi } from "./beside.svelte";
import { page } from "./page.svelte";
import { pageCovered } from "./layers";
import { t } from "./i18n.svelte";

class FileDrop {
  /** The note under the pointer while files are carried over the window. */
  note = $state<number | null>(null);
  over = $state(false);
  /** The Wall's paper is under the pointer (its board), no note there: the drop puts its pictures
   * on that wall. */
  wall = $state<string | null>(null);
  /** What is carried brings no file (a drag from a browser): over a Wall, the hint says to copy
   * and paste. */
  bare = $state(false);
  /** Over the page beside the board (its writing takes them). */
  beside = $state(false);
}

export const fileDrop = new FileDrop();

function noteAt(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const card = el?.closest<HTMLElement>("[data-drop-note]");
  const id = card ? Number(card.dataset.dropNote) : null;
  // (The tour's sample Inbox lives in memory only: what is dropped goes to the real one.)
  return inMemory(id) ? null : id;
}

/** The Wall showing at (x, y), no note there (null: none): its paper (`exact`: the pictures go
 * where they are dropped), or its own controls round it (its dock, its bars, the corner's zoom:
 * the pictures go in free room in view nearest there, never to an Inbox out of sight; W2b fix
 * round, audit L2). */
export function wallAt(x: number, y: number): { board: string; exact: boolean } | null {
  if (!wallUi.shows || !wallUi.hands || !wallUi.on) return null;
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  if (!el || el.closest("[data-drop-note]")) return null;
  const stage = el.closest<HTMLElement>("[data-wall]");
  if (stage) return stage.dataset.wall === wallUi.on ? { board: wallUi.on, exact: !el.closest(".wall-dock, [data-wall-menus], [data-wall-bar]") } : null;
  return el.closest(".wall-host, .placebar, .corner") ? { board: wallUi.on, exact: false } : null;
}

/** The last of the window's drop events (its number): one that waited for the page meanwhile is
 * let go when another has come since. */
let latest = 0;

export async function onFileDrop(e: DropEvent) {
  const mine = ++latest;
  // (The Wall's own tour gives way to files carried over the window: your view is put back first,
  // and its layer let go of, so they land where they are dropped, in the note or on the paper seen
  // there. 1.5.1 audit A2.)
  if (e.kind !== "leave" && wallTour.attached) {
    wallTour.close("covered");
    await tick();
    if (e.kind === "over" && mine !== latest) return;
  }
  if (e.kind === "leave") {
    fileDrop.note = null;
    fileDrop.wall = null;
    fileDrop.over = false;
    return;
  }
  // (A page showing: its own, no note nor wall lit under it.)
  if (page.open && !pageCovered()) {
    fileDrop.note = null;
    fileDrop.wall = null;
    fileDrop.over = e.kind === "over";
    fileDrop.bare = e.kind === "over" && !e.paths.length;
    if (e.kind === "drop") page.drop(e.paths, e.x, e.y);
    return;
  }
  // (Over the page beside the board: in its writing.)
  fileDrop.beside = !pageCovered() && !!document.elementFromPoint(e.x, e.y)?.closest(".is-out[data-beside]");
  if (fileDrop.beside) {
    fileDrop.note = null;
    fileDrop.wall = null;
    fileDrop.over = e.kind === "over";
    fileDrop.bare = e.kind === "over" && !e.paths.length;
    if (e.kind === "drop") besideUi.hands?.drop(e.paths, e.x, e.y);
    return;
  }
  const at = noteAt(e.x, e.y);
  const onWall = at == null ? wallAt(e.x, e.y) : null;
  if (e.kind === "over") {
    fileDrop.over = true;
    fileDrop.note = at;
    fileDrop.wall = onWall?.board ?? null;
    fileDrop.bare = !e.paths.length;
    return;
  }
  fileDrop.note = null;
  fileDrop.wall = null;
  fileDrop.over = false;
  // A look file (.ztheme): shown in Export & import, added only when you say so.
  const theme = e.paths.find((p) => /\.ztheme$/i.test(p));
  if (theme) {
    await look.readImport(theme);
    return;
  }
  // On a Wall's paper: its pictures on that wall, where they were dropped.
  if (onWall && wallUi.hands) {
    const d = wallDrop(e.paths);
    if (d.said === "browser") store.showToast(() => t("Copy the picture in your browser, then press Ctrl+V here"), undefined, 8000);
    else if (d.said === "only-pictures") store.showToast(() => t("Only pictures go on a wall. Drop other files on a note."), undefined, 6000);
    if (!d.pictures.length) return;
    await wallUi.hands.dropPictures(d.pictures, e.x, e.y, onWall.exact);
    // (Pictures and other files together: the pictures went on, the others are said, never left
    // in silence (audit L1).)
    if (d.said === "some-left") store.showToast(() => t("Only pictures go on a wall. The other files were left."), undefined, 6000);
    return;
  }
  const noteId = at ?? (await store.inboxId(store.space));
  // (Pictures among its pictures, other files as lines, ONE Undo step. A picture too big (or
  // unreadable) says so, and the other dropped files still come in.)
  await store.dropFiles(noteId, e.paths, (path) => IMAGE_EXT.test(path));
}
