// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall as the page shows it now (its rows and settings are wall.svelte.ts'): which board's
// Wall is the side showing, whether it shows (it still does while its notes glide back to the
// columns), its camera, the tool in hand, narrow or wide. The parts round it (the switch, the
// zoom, the dock, the bars) read it; App.svelte runs the swap (`pick`), WallView the camera and
// the glides (`hands`).
import type { BoardHands } from "./store.svelte";
import type { BoardSpots, StageRect } from "./wallView";
import type { WallSide } from "./wall.svelte";
import type { Camera } from "./wallGeo";
import type { WallItem } from "./types";
import { WORDS_NEW, ZONE_NEW, type WordsStyle, type ZoneColour } from "./wallLoose";
import { PENCIL_NEW, type PencilColour } from "./wallPencil";

/** What the Wall showing does for the parts round it. */
export interface WallHands {
  /** One zoom step in (1) or out (-1), about the middle. */
  step(dir: 1 | -1): void;
  /** 100 %, about the middle. */
  actual(): void;
  /** Everything on it in view (never above 100 %). */
  fit(): void;
  /** The stage's box on the page now. */
  stage(): StageRect | null;
  /** The view that is yours now: the camera itself, or where it is going while it glides home after
   * the Wall's own tour. (`wallUi.cam` follows the camera an effect later: never the one to keep in
   * the task the tour closes in. 1.5.1 audit A1.) */
  view(): Camera;
  /** The notes glide from their spots in the columns to theirs on the Wall (`first`: the Wall's
   * first opening, where both are the same, but for what an Inbox open there took above them:
   * `lost`, lib/wallView `foldedAway`). */
  glideIn(sp: BoardSpots | null, first: boolean, lost?: number): Promise<void>;
  /** The notes glide back to their spots in the columns (`was`: the stage's box before the top
   * changed for the columns: what moved is made up for, so nothing jumps). */
  glideOut(sp: BoardSpots, was: StageRect | null): Promise<void>;
  /** Brings an element on the Wall into view, the camera moving ("nearest": just enough). */
  reveal(el: Element, block?: "nearest" | "center"): void;
  /** Brings a note on the Wall into view by its spot, drawn or not yet. */
  revealNote(id: number): void;
  /** The view moved by (dx, dy) screen px at once (a carried line at the stage's edge). */
  pan(dx: number, dy: number): void;
  /** The selection nudged by (dx, dy) world px (the arrows); false: nothing selected. */
  nudge(dx: number, dy: number): boolean;
  /** How many things are selected. */
  selected(): number;
  /** The one note selected (null: none, or more than it). */
  oneNote?(): number | null;
  /** The selection let go (things, or a thread); false: there was none. */
  deselect(): boolean;
  /** A new note in the middle of the view, its title in edit (N). */
  newNote(): void;
  /** A note of its space put on it as a visitor (Search's "Put on this wall"): its old row back at
   * its old spot, else in the view's middle; it glows there. Its row (null: it can't go there). */
  put(noteId: number): Promise<WallItem | null>;
  /** New words in the middle of the view, typed in place at once (T). */
  newWords(): void;
  /** A new zone, named in place at once (Z): round what is selected, else in free room in the
   * view. */
  newZone(): void;
  /** A thread being drawn from a thing picked (the thread tool, a dot clicked) called off; false:
   * none was (Esc). */
  threadOff(): boolean;
  /** The right button pressed on the veil of a menu over it (App's): the menu closes, and a drag
   * moves the view, as a press on the Wall itself. */
  rightPress(e: PointerEvent): void;
  /** The words, zones and pictures selected taken off the wall, ONE step (Delete), or the thread
   * selected; notes stay. Whether anything was selected (the key is the Wall's then). */
  remove(): boolean;
  /** Enter or F2 on what is selected: into a card (its first line; F2: its title), the one words
   * or zone typed in again, a picture in the Viewer, the word on the thread selected; false:
   * nothing to do. */
  edit(key?: "Enter" | "F2"): boolean;
  /** Text pasted on it (nothing being typed in): words in the middle of the view. */
  paste(text: string): void;
  /** Pictures pasted on it (their bytes), not over a note: at the pointer when it is over the
   * paper, else in free room in view (beside the words or zone name typed in, whose typing ends),
   * in a row. */
  pastePictures(files: Blob[]): Promise<void>;
  /** Picture files dropped at (x, y) (the window's px): laid in a row there on its paper
   * (`exact`), else (its dock, a bar, the corner's controls) in free room in view nearest there. */
  dropPictures(paths: string[], x: number, y: number, exact?: boolean): Promise<void>;
  /** The dock's Picture tool: pictures picked on this computer, in a row in free room in view. */
  pickPictures(): Promise<void>;
  // ---- The keys (W5) ----
  /** A thread is selected. */
  thread?(): boolean;
  /** The keyboard to the next (1) or the previous (-1) thing in reading order (Tab, Shift+Tab),
   * each thing's threads right after it; past the last, on to the dock; before the first, the
   * Wall's own stop; from there, Shift+Tab is the page's (false). */
  walk?(by: 1 | -1): boolean;
  /** The view moved a step the way of an arrow (`far`: a third of a screen). */
  scroll?(x: -1 | 0 | 1, y: -1 | 0 | 1, far: boolean): void;
  /** The view moved most of a screen up (-1) or down (1) (Page Up, Page Down). */
  page?(by: 1 | -1): void;
  /** The keyboard on the first or the last thing of the walk (Home, End); false: nothing on it. */
  ends?(last: boolean): boolean;
  /** Arrow nudges wait to be written or are on their way (a held arrow goes on with them). */
  nudging?(): boolean;
  /** The arrow nudging is held down (true) or let go (false): its nudges wait for its repeats. */
  nudgeHold?(on: boolean): void;
  /** The one thing selected made bigger or smaller by (dx, dy) world px (Ctrl+arrows), shown at
   * once, written as ONE step once the keys rest. */
  size?(dx: number, dy: number): void;
  /** Back out of a card's lines onto the card (Esc): it is selected, the keyboard on it. */
  out?(noteId: number): void;
  /** The menu of what has the keyboard (Shift+F10, the Menu key). */
  menu?(): void;
  /** Everything on it selected (Ctrl+A). */
  selectAll?(): void;
  /** The words and zones selected copied beside them, ONE step (Ctrl+D). */
  copy?(): void;
  /** Its notes (its own and visitors), in reading order: the board's keys walk these on it. */
  notes?(): number[];
}

/** A words row or a zone found elsewhere (Search): its Wall, once it shows, goes to it and it
 * glows (`at`: when it was asked; a few seconds on, never). */
export interface WallSeek {
  board: string;
  id: string;
  at: number;
}

/** The tool in hand: select (and move), the view's hand, a new note where you click, words typed
 * where you click, a zone drawn, a thread (click two things: W3a), or the pencil on pictures and
 * its eraser (W9). */
export type WallTool = "select" | "hand" | "note" | "words" | "zone" | "thread" | "pencil" | "eraser";

/** The pencil or its eraser is in hand (the dock shows the pencil's colours). */
export const penciling = (tool: WallTool): boolean => tool === "pencil" || tool === "eraser";

class WallUi {
  /** The board whose Wall is the side shown (null: the columns, or no Wall here). The top (the
   * path bar, the Inbox) is laid out for it. */
  on = $state<string | null>(null);
  /** The board whose Wall is on screen: as `on`, and still while its notes glide back. */
  view = $state<string | null>(null);
  /** The Calendar over it (it slid away; Back brings it again). */
  under = $state(false);
  /** A Wall is the side shown, and nothing in the board's place over it: its bars, its zoom, its
   * keys. */
  get shows(): boolean {
    return !!this.on && !this.under;
  }
  /** The Wall's camera now (the zoom control shows its zoom). */
  cam = $state.raw<Camera>({ x: 0, y: 0, zoom: 1 });
  /** Narrower than 760 px (with its hysteresis): the short dock, no chips in the bar. */
  narrow = $state(false);
  tool = $state<WallTool>("select");
  /** A menu is open on the Wall showing (its room reaches up over the path bar: the board's box
   * is drawn above the top while it is). */
  menusUp = $state(false);
  /** A glide under way (the switch waits for it). */
  gliding = $state(false);
  /** The side is changing with the place, in this very update: the Inbox's lines come and go at
   * once (App.svelte `inboxSwaps`; read as they do, never to draw). */
  swaps = false;
  /** The Wall showing's own hands (null: none shows). */
  hands: WallHands | null = null;
  /** The board's hands, kept aside while its Wall shows (put back once the columns show). */
  columns: BoardHands | null = null;
  /** The hands of every board on the page, in the order they were made: two while one slides out
   * (Board.svelte). */
  readonly boards: BoardHands[] = [];
  /** The Wall's own hands on `store.board` while it shows (a point on it is a world point; a note
   * made there gets its row there), set by the Wall showing (never at mount). */
  board: BoardHands | null = null;
  /** The switch: the side picked for the board showing (App.svelte). `save` false: shown without
   * being saved as its side (a put's "Show": wallTrip `showOnWall`). */
  pick: (side: WallSide, opts?: { save?: boolean }) => void = () => {};
  /** The switch hovered or focused: the board's Wall made ready, out of sight (App.svelte). */
  warm: () => void = () => {};
  /** A words row or zone to go to as its Wall shows (Search). */
  seek = $state.raw<WallSeek | null>(null);
  /** A thread to light as its Wall shows (a note's "→ Delivery" foot in the columns, W3b): the view
   * goes to it and it is drawn in the accent a moment (`at`: when it was asked; a few seconds on,
   * never). */
  light = $state.raw<(WallSeek & { keys?: boolean }) | null>(null);
  /** A words row or zone glowing (a jump to it), and since when. */
  glow = $state.raw<{ id: string; at: number } | null>(null);
  /** The kind and size of the words typed last, and the colour of the zone drawn last: the next
   * ones take them (this session). */
  words = $state.raw<WordsStyle>(WORDS_NEW);
  zone = $state<ZoneColour>(ZONE_NEW);
  /** The pencil's colour, picked last (this session). */
  pencil = $state<PencilColour>(PENCIL_NEW);
  /** A press of the pencil off any picture (when): the dock says where it draws. */
  pencilMiss = $state(0);
  /** The note a picture carried on the Wall is over: let go there, it goes into that note (its
   * card shows it will take it). */
  takes = $state<number | null>(null);
  /** A picture put in a note from the Wall, landing: its card shows it (NotePictures). */
  arriving = $state<number | null>(null);
  /** A thing picked for a thread (the thread tool, a dot clicked): the next thing clicked is
   * joined to it (the dock says so). */
  threadPicked = $state(false);
}

export const wallUi = new WallUi();
