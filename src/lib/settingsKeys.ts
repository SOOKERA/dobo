// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings' key lists, as data: the three shortcuts you can change (Keyboard), and every key and
// gesture (All keys and gestures), in the page's order with no row twice. Each row is [keys, what] (the
// keys through kx(); what in English, its key); a gesture is [what you do, what it does].
import { isKey, keysText, t, type Key } from "./i18n.svelte";
import { APP_NAME } from "./app";
import type { Shortcuts } from "./store.svelte";
import type { WallWheel } from "./wallSettings";

export type KeyRow = readonly [keys: string, what: Key];
export type GestureRow = readonly [gesture: Key, what: Key];

/** A key in the lists: our words for a few ("Up / Down"), else the key's own name (Delete is a
 * key's name here, « Suppr », never the button's word). */
export const kx = (k: string) => (/^[w+]+$/.test(k) || !isKey(k) || k === "Delete" ? keysText(k) : t(k));

/** The three shortcuts you can change (Keyboard), with their words. */
export const SHORTCUTS: readonly (readonly [keyof Shortcuts, Key])[] = [
  ["toggle", "Open or hide {app}, from anywhere"],
  ["dump", "Quick dump into the Inbox, from anywhere"],
  ["search", "Search, inside the panel (also /)"],
];
/** Them in the current language (a template reads it: live). */
export function keyRows(): [keyof Shortcuts, string][] {
  return SHORTCUTS.map(([k, w]) => [k, t(w, { app: APP_NAME })]);
}
/** The same three, under Everywhere in All keys (lower case, as the lists say them). */
export const SHORTCUT_WORDS: Record<keyof Shortcuts, Key> = {
  toggle: "open or hide {app}, from anywhere",
  dump: "quick dump into the Inbox, from anywhere",
  search: "search, inside the panel (also /)",
};

export const EVERYWHERE_KEYS: readonly KeyRow[] = [
  // (In every app, not only in Dobo: right after the three you can change. float.rs RELEASE_KEYS.)
  ["Ctrl+Alt+T", "from anywhere: turn click-through off on what floats on top (while something lets clicks through)"],
  ["Alt+Left · Backspace · mouse back", "back one level (a page, then out of the view)"],
  ["Alt+Right · mouse forward", "forward again to where you just were"],
  ["Esc", "close what is open, straight back to the board"],
  ["Ctrl+Shift+S", "Style (again: close it)"],
  ["Ctrl+Shift+P · Ctrl+,", "Settings (again: close them)"],
  ["Ctrl+Shift+B", "Boards and folders (again: close them)"],
  ["Ctrl+Shift+A", "Calendar (again: close it)"], ["Ctrl+Shift+W", "A board’s wall (again: its columns)"],
  ["Ctrl+Shift+E", "A page beside the board, its own or a note’s (again: put it away)"],
  ["Ctrl+F (in Settings)", "search the settings"],
  ["Arrows · Home / End", "move between cards, colours and choices; Enter or Space picks"],
  ["F2 · double-click", "rename your own style, theme or mix"],
  ["F1", "help and the quick tour"],
];
/** On the board: adding first (Help's Keys to know), then the board's map. */
export const BOARD_KEYS: readonly KeyRow[] = [
  ["Enter · Shift+Enter", "add a task · an idea"],
  ["Ctrl+Enter", "in a note: add the task, then its steps; from a step, the next task (on a selected task: add steps; on a selected step: a step right under it)"],
  ["!", "at the end: a deadline that rings early"],
  ["Alt+Enter", "once a first page exists: a page of the words, opened at once (after #note: at the end of that note’s page)"],
  ["# · @", "and a name: send the line to that note · to that board (while the space has boards)"],
  ["Down", "from the empty entry line: onto the board (into the Calendar while it’s open)"],
  ["Up / Down", "move between lines"],
  ["Left / Right", "move between notes"],
  ["Space", "tick the task"],
  ["Enter · F2", "edit the line (on a note: rename it; double-click works too)"],
  ["Backspace", "task ↔ idea (also at the start of a line you’re editing)"],
  ["Delete", "delete the line"],
  ["Ctrl+Up / Down", "move the line"],
  ["F", "fold or unfold the note"],
  ["O", "open the note as a page (a note waiting in the Inbox: Enter too)"],
  ["Shift+F10 · Menu key", "the menu of the note or the line, as its ⋯"],
  ["Ctrl+Z · Ctrl+Y (or Ctrl+Shift+Z)", "undo · redo"],
  ["Ctrl + / Ctrl − / Ctrl 0", "note size"],
  ["Page Up / Down · Home / End", "scroll the board"],
  ["Esc", "leave the board, then hide"],
];
/** Tidy's keys (Tidy.svelte onKey). */
export const TIDY_KEYS: readonly KeyRow[] = [
  ["T · I", "a task · an idea"],
  ["1–9", "pick a note (or a board, for a note waiting)"],
  ["Up / Down", "where in the note"],
  ["Enter", "put the line away"],
  ["L", "keep it for later"],
  ["D", "delete it"],
];
/** The Calendar's keys (they act only while the keyboard is in it). */
export const CALENDAR_KEYS: readonly KeyRow[] = [
  ["Left / Right", "a day before or after"],
  ["Page Up / Down", "a week before or after (in Month: a month)"],
  ["T", "back to today"],
  ["1 · 2 · 3", "Agenda · Week · Month"],
  ["Up / Down", "move between lines"],
  ["Space", "tick the task"],
  ["Enter", "edit the line"],
  ["Delete", "delete the line"],
  ["Shift+F10 · Menu key", "its menu, Show on its board first"],
  ["Tab", "on a late line: Today, Tomorrow, Pick a day…"],
  ["Arrows · Home / End", "in the Month’s days: a day or a week, the week’s first or last day (in the grid, Enter opens the day in the Agenda)"],
  ["Shift+Page Up / Down", "in the Month’s days: a year before or after"],
  ["Esc · Backspace", "back to the board, as you left it (from a day opened from the Month: back to the Month)"],
];
/** The Wall's keys (they act while it shows and nothing is typed in; a line's keys in a
 * note on it stay the board's). wallKeys.ts says each one. */
export const WALL_KEYS: [string, Key][] = [
  ["V · H", "the Select tool · the hand, to move the view (again: Select)"],
  ["N · T · Z", "a new note · words · a zone (round what’s selected)"],
  ["L · P", "the Thread tool · add pictures from this PC"],
  ["D · E", "the pencil, to draw on pictures · its eraser"],
  ["Arrows", "nudge the selection (Shift: 10 px); with nothing selected, move the view"],
  ["Ctrl+arrows", "change the size of the one thing selected (Shift: 5 times more); once a first page exists, Ctrl+Down pulls a note longer, to show its writing"],
  ["Tab · Shift+Tab", "from thing to thing, in reading order, each one’s threads after it"],
  ["Enter", "into a note’s first line; open a picture; type in words, a zone’s name or a thread’s word"],
  ["F2", "rename the note or the zone, change the words or a thread’s word"],
  ["Delete · Backspace", "take the selected words, zones, pictures, threads and visitors off the wall (never the board’s own notes)"],
  ["Ctrl+A · Ctrl+D", "select everything · duplicate the selected words and zones"],
  ["Shift+F10 · Menu key", "the menu of the thing the keyboard is on"],
  ["+ / − · Ctrl 0 · Shift+1", "zoom in or out · 100% · fit everything in view"],
  ["Page Up / Down · Home / End", "move the view · the first or last thing"],
  ["Space+Drag", "move the view"],
  ["Esc", "a step back each time: a menu, the line, a thing picked for a thread, the tool, the selection, then the columns"],
];
/** Its gestures (the wheel's follows the setting: `wheelGesture`). */
export const WALL_GESTURES: [Key, Key][] = [
  ["Drag on a wall’s bare paper", "selects with a box"],
  ["Drag with the right button on a wall", "moves the view, wherever you start"],
  ["Drag from a dot beside a thing on a wall", "draws a thread to another"],
  ["Drop or paste pictures on a wall", "puts them there"],
];
export const TREE_KEYS: readonly KeyRow[] = [
  ["Up / Down · Home / End", "move through the tree"],
  ["Right / Left", "unfold or fold a folder; go to its first row, or back to it"],
  ["Enter · Space", "open the board or folder"],
  ["F2 · double-click", "rename the board or folder"],
  ["Alt+Up / Alt+Down", "move it up or down one place (a pin too)"],
  ["Shift+F10 · Menu key", "its menu: new, rename, move, delete"],
  ["Delete", "delete it (asks first when something is in it)"],
];
export const GESTURES: readonly GestureRow[] = [
  ["Click the Inbox strip", "opens or folds it; its pin keeps it open"],
  ["Drag a line out of the Inbox", "files it in the note you drop it on"],
  ["Drag a task just under the Inbox", "opens today’s hours there, to give it a time"],
  ["Drag a line onto a task", "makes it one of its steps"],
  ["Drag a line onto a note", "moves it there"],
  ["Drag a line onto an empty spot", "starts a new note with it, right there"],
  ["Drag a note", "rearranges the board"],
  ["Click a note’s dot", "opens it as a page (a card that is a board: that board)"],
  ["Drag a note’s right edge", "makes it wide"],
  ["Drag a note onto a board in the tree", "moves it to that board"],
  ["Hold a note over a Boards button", "opens the boards, to drop it on one"],
  ["Click the word Next", "opens the Calendar"],
  ["Click a line in the Calendar", "changes its words (right-click: its menu)"],
  ["Click a day’s number in the Month", "opens that day in the Agenda"],
  ["Drag a line onto a day of the Calendar", "opens its When card there, its time ready"],
  ["Drag a board or folder in the tree", "reorders it, or puts it in a folder"],
  ["Double-click a board or folder", "renames it"],
  ["Drop a picture or a file on a note", "keeps it there"],
  ["Right-click the board", "starts a new note there, or changes the background"],
  ["Drag a note’s bottom edge on a wall", "pulls it longer, to show its writing"],
  ["Double-click a note’s writing on a wall", "writes in it, right there (Esc or a click beside: done)"],
  ["Ctrl + wheel", "note size (on a wall: its zoom)"], ...WALL_GESTURES,
];
/** The wheel on a wall, as set (the gestures' last row). */
export const wheelGesture = (wheel: WallWheel): GestureRow => ["The wheel on a wall", wheel === "zoom" ? "zooms; dragging with the right button moves the view" : "moves the view; Ctrl + wheel zooms"];

/** In a page's writing: the starts typed at a line's beginning, then the keys (writing/). */
export const WRITING_KEYS: readonly KeyRow[] = [
  ["# · - · 1. · [] · > · >>", "at the start of a line, then a space: a heading · a list · a numbered list · a tick · a quote · a toggle"],
  ["/", "the block menu, at the start of an empty line"],
  ["@", "and a name: link to a board or a note (Enter or Tab picks)"],
  ["Ctrl+B · Ctrl+I · Ctrl+U", "bold · italic · underline (in French, Ctrl+G is bold too)"],
  ["Ctrl+K", "link the selected words"],
  ["Tab · Shift+Tab", "in a list: one level in · back out"],
  ["Shift+Enter", "a new line in the same block"],
  ["Ctrl+Enter", "tick or untick a tick; on a toggle’s first line, fold or unfold it"],
  ["Ctrl+Z · Ctrl+Y", "undo · redo your typing (once out of the writing, it’s one step of the board’s Undo)"],
  ["Ctrl+click", "open a link in your browser"],
  ["Arrows · Home / End · Page Up / Down", "in a list: from cell to cell, or card to card"],
  ["Enter", "in a list: write in a cell, open a name’s page, sort by a head (cards: open)"],
  ["Space", "in a list: turn a tick (cards: tick its task)"],
  ["Delete", "in a list: empty the cell; in its filter card: take the filter off"],
  ["Shift+Left / Right · Ctrl+Shift+Left / Right", "on a list’s column head: its width · its place"],
  ["Esc", "out of the writing; again: back where you were"],
];

export type GroupKey = "everywhere" | "board" | "tidy" | "calendar" | "wall" | "tree" | "writing" | "gestures";
export interface KeyGroup {
  /** Its part's key on the page (`data-part`). */
  key: GroupKey;
  title: Key;
  /** Keys and what they do; or, for Gestures, what you do and what it does. */
  rows?: readonly KeyRow[];
  gestures?: readonly GestureRow[];
  /** Rows that follow the settings, drawn by KeysPage: "shortcuts" (the three you can change,
   * first under Everywhere), "wheel" (the wheel's gesture, last under Gestures). */
  live?: "shortcuts" | "wheel";
}
/** All keys and gestures, in its order. */
export const KEY_GROUPS: readonly KeyGroup[] = [
  { key: "everywhere", title: "Everywhere", rows: EVERYWHERE_KEYS, live: "shortcuts" },
  { key: "board", title: "On the board", rows: BOARD_KEYS },
  { key: "tidy", title: "Tidy the Inbox", rows: TIDY_KEYS },
  { key: "calendar", title: "In the Calendar", rows: CALENDAR_KEYS },
  { key: "wall", title: "On the wall", rows: WALL_KEYS },
  { key: "tree", title: "In the boards’ tree", rows: TREE_KEYS },
  { key: "writing", title: "In a page’s writing", rows: WRITING_KEYS },
  { key: "gestures", title: "Gestures", gestures: GESTURES, live: "wheel" },
];

/** The live rows a group starts or ends with, as [keys shown, words] (keys already as Windows
 * names them). */
export function liveRows(g: KeyGroup, live: { shortcuts: Shortcuts; wheel: WallWheel }): { keys?: string; gesture?: string; what: string }[] {
  if (g.live === "shortcuts")
    return (Object.keys(SHORTCUT_WORDS) as (keyof Shortcuts)[]).map((k) => ({ keys: keysText(live.shortcuts[k]), what: t(SHORTCUT_WORDS[k], { app: APP_NAME }) }));
  if (g.live === "wheel") {
    const [g0, w] = wheelGesture(live.wheel);
    return [{ gesture: t(g0), what: t(w) }];
  }
  return [];
}
