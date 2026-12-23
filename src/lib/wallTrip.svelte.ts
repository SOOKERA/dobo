// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The ways between a wall and the boards (the Wall W1c): a note put on a wall of its space ("Put
// on a wall…" in a note's menu and a Calendar line's, Search's "Put on this wall"), and a visitor
// shown on its board ("Show on its board", its menu on the Wall), with the way back: "Back to the
// wall" (WallReturn.svelte, where a reminder's banner shows, built as "Back to the calendar"),
// which opens that wall again on its Wall side at the view it had. Any other move (another place,
// the other space, the Calendar, the tour) takes the offer away.
import { tick } from "svelte";
import { store } from "./store.svelte";
import { page } from "./page.svelte";
import { wall } from "./wall.svelte";
import { wallUi } from "./wallUi.svelte";
import { wallTour } from "./wallTour.svelte";
import { mainBoardName } from "./places";
import { wallChoices } from "./placeEdit";
import { wallKeyOf } from "./wallView";
import { inMemory } from "./sample";
import { t } from "./i18n.svelte";
import { noteTitle } from "./names";
import type { Camera } from "./wallGeo";
import type { Note, SpaceView } from "./types";

/** Where "Back to the wall" goes: the wall (its board's key) at its camera; and where the page
 * then showed (the note's board), so another move takes the offer away. */
/** Why a wall was made to open on its Wall side: "Back to the wall", or a Show (a put's toast,
 * Search's words or zone). */
export type WallForce = "back" | "show";

export interface WallBack {
  wall: string;
  cam: Camera;
  /** The note shown (it glows there). */
  note: number;
  /** The view the wall showed in (a board shows in All too). */
  from: SpaceView;
  view: SpaceView;
  place: number | null;
}

class WallTrip {
  /** "Back to the wall" offered (null: not). */
  back = $state.raw<WallBack | null>(null);
  /** A wall opened by "Back to the wall" (or a Show, Search's words or zone): it opens on its Wall
   * side, whatever it opens on. Once. */
  private force: { board: string; why: WallForce } | null = null;
  /** The last place change's opening, as `opensOn` answered it: forced on its Wall, and why (null:
   * on its own side). Read by App.svelte right after the change, for the Wall's own tour: an
   * opening forced this way is never a plain one (wallTourStart.ts). */
  lastForced: { board: string; why: WallForce } | null = null;

  /** The side a board opens on as the place changes (App.svelte): its own (`wall.opensOn`), but
   * the wall "Back to the wall" goes to opens on its Wall. */
  opensOn(board: string): "wall" | "columns" {
    const f = this.force;
    if (f?.board === board) {
      this.force = null;
      this.lastForced = f;
      return "wall";
    }
    this.lastForced = null;
    return wall.opensOn(board);
  }

  /** The next place change to `board` opens its Wall (left unused, it lapses once that change
   * had its chance: the place didn't change). `why`: "Back to the wall", or a Show (or Search). */
  openOnWall(board: string, why: WallForce = "show") {
    const f = { board, why };
    this.force = f;
    setTimeout(() => {
      if (this.force === f) this.force = null;
    }, 0);
  }

  /** The offer goes when the page has moved on from where it took you (another place, the other
   * space, the Calendar opened, the tour), or its wall's board is gone (deleted: W1c fix round,
   * audit L7, never a way back offered to a wall that isn't there). */
  stillThere(open: { view: SpaceView; place: number | null; calendar: boolean; tour: boolean }): boolean {
    const b = this.back;
    return !!b && !open.calendar && !open.tour && open.view === b.view && open.place === b.place && wall.spaceOf(b.wall) != null;
  }
}

export const wallTrip = new WallTrip();

/** A wall's name, as its board's path ends: the board's, or its space's main board's. */
export function wallName(board: string): string {
  const space = wall.spaceOf(board);
  if (/^main:/.test(board)) return space ? mainBoardName(space) : "";
  return store.places.find((p) => String(p.id) === board)?.name ?? "";
}

/** Whether "Put on a wall…" is offered for a note (its menu, a Calendar line's): never for an
 * Inbox, a note waiting there, nor a tour sample (on no wall: W1c fix round, audit L5), and only
 * when its space has a wall it isn't at home on. */
export function wallsFor(n: Note): boolean {
  const { at } = store.whereOf(n);
  return at !== "inbox" && !inMemory(n.id) && wallChoices(store.places, store.shown, { space: n.space, board: store.boardFor(n), where: at }, new Set()).some((r) => r.pick);
}

/** "Put on a wall…" picked (a note's menu, a Calendar line's): the note on that wall, back at
 * its old spot there if it was on it before, else at the first free spot (in the view's middle
 * when it is the Wall showing). Said, with Undo (its step: "Put on the wall"), and "Show" when
 * that wall isn't the one on screen (W1c fix round, owner's O1: the toast is the only trace of a
 * put made out of sight). Whether it went. */
export async function putOnWall(board: string, noteId: number): Promise<boolean> {
  const n = store.notes.find((x) => x.id === noteId);
  if (!n || !wall.mayPut(board, n)) return false;
  // (Its Wall the side shown, even under the Calendar: put by its hands, in its view's middle.
  // "Show" is offered unless it is the one on screen: W1c extra round, audit L3.)
  const row = wallUi.on === board && wallUi.hands ? await wallUi.hands.put(noteId) : await wall.putOn(board, noteId);
  if (!row) return false;
  const name = noteTitle(n);
  // (Its board's own page: named once.)
  const own = wall.isOwnPage(board, n);
  const show = onScreen(board) ? undefined : { label: () => t("Show"), run: () => showOnWall(board, noteId) };
  store.showToast(() => (own ? t("The page of “{name}” is on its wall", { name }) : t("“{name}” is on the wall of {board}", { name, board: wallName(board) })), { label: () => t("Undo"), run: () => void store.undo() }, show ? 6500 : 5200, show);
  return true;
}

/** A board's own page may be put on its wall ("Put on the wall", in the page's menu): it holds
 * something, and isn't there yet. */
export function pageMayGo(place: number): boolean {
  const n = store.noteOfBoard(place);
  return !!n && (store.pageOf(n)?.holds ?? 0) > 0 && wall.mayPut(String(place), n);
}
/** It is put there, as any note is (`putOnWall`: said, with Undo and "Show"). */
export async function putPageOnWall(place: number): Promise<boolean> {
  const n = store.noteOfBoard(place);
  return !!n && putOnWall(String(place), n.id);
}

/** The view of the Wall showing, as yours: while the Wall's own tour shows on it, the view you
 * had (`wallTour.home`), never the tour's camera (audit H2); as the tour has just closed (a toast's
 * Show closes it in the same press), or its glide home is still under way, where that puts you: the
 * Wall says (`hands.view`), `wallUi.cam` still being the tour's then (1.5.1 audit A1). */
const shownCam = (): Camera => (wallTour.attached && wallTour.home) || wallUi.hands?.view() || wallUi.cam;

/** A board's Wall is the one on screen: its side shown, nothing over it (the Calendar). */
const onScreen = (board: string) => wallUi.shows && wallUi.on === board;

/** "Show" on the toast of a put: that wall's board opens on its Wall side, the note glowing there
 * (the view goes to it). From the Calendar, "Back to the calendar" is offered (store
 * `focusNote`); from another Wall, "Back to the wall". On it already: it glows where it is. The
 * side it opens on is never saved: nobody picked it (W1c extra round, audit L2). */
export function showOnWall(board: string, noteId: number) {
  const n = store.notes.find((x) => x.id === noteId);
  if (!n || !wall.spaceOf(board) || !wall.noteRow(board, noteId)) return;
  if (onScreen(board)) {
    store.glow = { id: noteId, at: Date.now() };
    wallUi.hands?.revealNote(noteId);
    return;
  }
  const from = wallUi.shows ? wallUi.on : null;
  const cam = shownCam();
  const was = store.view;
  if (from) void wall.saveCamera(from, cam);
  wallTrip.openOnWall(board);
  store.focusNote(noteId, { place: /^main:/.test(board) ? null : Number(board) });
  if (from) wallTrip.back = { wall: from, cam, note: noteId, from: was, view: store.view, place: store.shownHere(store.view) };
  // (The same place already showing on its columns: no place change opens its Wall, so the
  // switch turns it, as a click on "Wall" would, without saving it as the side picked.)
  void tick().then(() => {
    if (wallUi.on !== board && wallKeyOf(store.view, store.openPlace) === board) wallUi.pick("wall", { save: false });
  });
}

/** Words or a zone found by Search: its wall's board opens on its Wall side (in its space; the
 * Calendar steps away), the view goes to it and it glows there (WallView, `wallUi.seek`). On it
 * already: the view goes there at once. The side it opens on is never saved: nobody picked it. */
export function showThing(board: string, id: string) {
  const space = wall.spaceOf(board);
  const row = wall.byId.get(id);
  if (!space || !row || row.board !== board) return;
  wallUi.seek = { board, id, at: Date.now() };
  if (onScreen(board)) return;
  const place = /^main:/.test(board) ? null : Number(board);
  wallTrip.openOnWall(board);
  // (A page showing, Search over it: saved, then closed. D11.)
  void page.leave();
  store.closeCalendar();
  // (A main board's Wall shows in its space only, All having none; a board's in All too.)
  if (place == null ? store.view !== space : store.view !== "all" && store.view !== space) {
    store.banner = null;
    void store.setView(space);
  }
  if (store.shownHere(store.view) !== place) {
    store.banner = null;
    store.openAt(place);
  }
  // (The same place already showing on its columns: the switch turns it, as "Show" does.)
  void tick().then(() => {
    if (wallUi.on !== board && wallKeyOf(store.view, store.openPlace) === board) wallUi.pick("wall", { save: false });
  });
}

/** "Show on its board" (a visitor's menu on the Wall, `from`): its board opens, on the side it
 * opens on, the note glowing there; "Back to the wall" is offered. */
export function showOnItsBoard(noteId: number, from: string) {
  const n = store.notes.find((x) => x.id === noteId);
  if (!n) return;
  const cam = wallUi.on === from ? shownCam() : (wall.camera(from) ?? shownCam());
  // (The camera as it is now: the wall comes back to it.)
  void wall.saveCamera(from, cam);
  const was = store.view;
  store.focusNote(noteId);
  wallTrip.back = { wall: from, cam, note: noteId, from: was, view: store.view, place: store.shownHere(store.view) };
}

/** "Back to the wall": that wall again, on its Wall side, at the view it had. */
export function backToWall(): boolean {
  const b = wallTrip.back;
  if (!b) return false;
  wallTrip.back = null;
  const space = wall.spaceOf(b.wall);
  if (!space) return false;
  void wall.saveCamera(b.wall, b.cam);
  // (Its glow is over: on the wall again, the note never pulls the view to itself.)
  if (store.glow?.id === b.note) store.glow = null;
  wallTrip.openOnWall(b.wall, "back");
  // (In the view it showed in: All for a board opened there.)
  const view = b.from === "all" || b.from === space ? b.from : space;
  if (store.view !== view) void store.setView(view);
  store.openAt(/^main:/.test(b.wall) ? null : Number(b.wall));
  return true;
}
