// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A board's three sides, Page · Columns · Wall: which it has, which it opens on, which shows, and
// turning it over. One side is lit at a time. A board the person made has them always, its page written
// in or not (an empty one opens ready to write in); the main boards (Work, Personal, All) and folders have
// no page. App.svelte does the turning (it has the board, its Wall and the page under its hands) and
// lends it here, as it does the Wall's (`wallUi`).
//
// The side left last is kept with the Wall's (`wall_sides`: "page" is new there, an older Dobo reads it
// as columns). Only a side picked by hand is kept.
import { page } from "./page.svelte";
import { placeKey } from "./placeNav";
import { store } from "./store.svelte";
import { wall } from "./wall.svelte";
import { wallUi } from "./wallUi.svelte";
import type { Note } from "./types";

/** A board's three sides. */
export type Side = "page" | "columns" | "wall";

const saved = (): Record<string, unknown> => {
  const v = store.settings.wall_sides;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
};

/** Whether a board can be opened as a page: every one the person made. Its Page side, its page beside it and
 * their buttons are there from the start. Reactive. */
export const hasPage = (board: number): boolean => store.places.some((p) => p.id === board && p.kind === "board");

/** Whether a board's page holds something: only then does its edge wait beside the board, and does the board
 * open on its Page side again. Reactive. */
export function pageHolds(board: number): boolean {
  const note = store.thingOfPlace(board)?.note_id;
  if (note == null) return false;
  const p = store.pageOf(note);
  if (p && (p.holds > 0 || p.details > 0 || p.kind != null)) return true;
  return !!store.itemsByNote.get(note)?.length || !!store.picturesByNote.get(note)?.length;
}

/** Whether a note's page holds something: words, or what it is and its details. Reactive. */
export function pageWritten(note: Pick<Note, "id">): boolean {
  const p = store.pageOf(note);
  return !!p && (p.holds > 0 || p.details > 0 || p.kind != null);
}

/** Whether a board holds a note, its own not counted. */
const holdsNotes = (board: number): boolean =>
  store.notes.some((n) => {
    if (n.archived) return false;
    const w = store.whereOf(n);
    return w.at === "board" && w.id === board;
  });

/** The side a board opens on: the one left last; with none, its columns, or its page while it has a
 * note of its own and holds no other (a note just made a board). "Boards open on: always their
 * columns" (Settings) holds here too. */
export function opensOn(board: number): Side {
  if (wall.openOn === "columns") return "columns";
  const was = saved()[placeKey(board)];
  if (was === "wall" || was === "columns") return was;
  const own = store.thingOfPlace(board)?.note_id != null;
  if (was === "page" && pageHolds(board)) return "page";
  return own && !holdsNotes(board) ? "page" : "columns";
}

/** The board turned to its page by hand while that page holds nothing: a look at it keeps nothing. It is the side
 * the board opens on once it is written in, there and then (`sideWritten`). */
let looked: number | null = null;

/** The side a board shows, picked by hand: kept. (Its page, holding nothing: only once written in.) */
export async function keepSide(board: number, side: Side): Promise<void> {
  looked = side === "page" && !pageHolds(board) ? board : null;
  if (looked != null) return;
  const key = placeKey(board);
  const sides = { ...saved() };
  // (The columns are kept as such only where the page would come instead.)
  if (side === "columns" && store.thingOfPlace(board)?.note_id == null) delete sides[key];
  else sides[key] = side;
  if (sides[key] === saved()[key]) return;
  await store.setSetting("wall_sides", sides);
}

/** The page of the board looked at has words now (told as they come, and as it is left, its last ones saved:
 * App.svelte): its side is kept. `left`: it no longer shows; words put in it later, beside the board, say, don't
 * make it the side left. */
export function sideWritten(board: number, left = false): void {
  if (looked !== board) return;
  if (pageHolds(board)) void keepSide(board, "page");
  else if (left) looked = null;
}

class Sides {
  /** The side the board open was turned from by hand: Back turns it back (null: not turned since it
   * opened). */
  turned = $state<Side | null>(null);
  /** The side the next place change opens on, whatever the board opens on (the way back, "Open as a
   * page"), and how far its columns are scrolled. Taken by that change. */
  asked: { place: number | null; side: Side; scroll: number } | null = null;

  /** The side showing of the board open (its page under a note's page counts as showing). */
  get now(): Side {
    return page.side != null ? "page" : wallUi.on ? "wall" : "columns";
  }
  /** Whether Page is in the switch of this board. */
  has(board: number): boolean {
    return hasPage(board);
  }
  /** Turns the board open over to a side (the switch, Back, "Open as a page"; App.svelte). `keep`
   * false: not a side picked. */
  pick: (side: Side, o?: { keep?: boolean }) => void = () => {};
  /** ‹ Back on a board's bar: the side it was turned from, the way a link was followed, else as ever
   * (App.svelte). False: nothing to go back to. */
  back: () => boolean = () => false;
}
export const sides = new Sides();
