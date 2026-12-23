// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's keys, as plain rules (W5; the stub came with W1b, audit M6). wallKeyRun.ts runs them,
// looked at first while a Wall shows (App.svelte, before the board's), in this order:
// - the zoom: + and − step (Ctrl too: on the Wall they never change the note size), Ctrl+0 is
//   100 %, Shift+1 fits everything in view. The keys that type (+, −, Shift+1) never while
//   typing; Ctrl's work from the entry line too, as the note sizes' do;
// - the board's keyboard in a wall card (a line, or a card's head: ↑ from its first line, ↓ past
//   the last of the card above, F): its keys (Space, Enter, F2, Backspace, Delete, Ctrl+arrows,
//   the arrows, Shift+F10 and the Menu key) go on to the board's keys (keys.ts `boardKey`), as on
//   the board, so the arrows walk on through the lines and cards and never move one (audit M1, M2);
//   but Delete on a card's head is the Wall's, as on its own stop (a visitor taken off the wall, a
//   note of the board saying why it stays: extra audit L1);
// - Esc (wherever the keyboard is on the page, so a docked panel never hides from a Wall: only
//   from the columns): a menu or a view over it closes first (App's layers), then the line's focus
//   goes (back out onto its card), then a thing picked for a thread, then a tool in hand, then the
//   selection, then the board's page out beside it (App puts it away), then Back to the columns
//   (held down: no further than what it just did);
// - the rest only while the keyboard is on the Wall itself (nothing has it, or the Wall's own stop,
//   or a control in the Wall: its dock, a card's button) and nothing is typed in:
//   - Tab / Shift+Tab: the things in reading order (each thing's threads right after it);
//   - the arrows nudge the selection 1 px (Shift: 10), or move the view with nothing selected (held
//     down, an arrow pressed here goes on nudging; a nudge never starts from a repeat, one held
//     while the board's keys walked out of a card);
//     Ctrl+arrows change the size of the one thing selected (a note's or words' width; a zone's
//     width and height; a picture's size, its shape kept);
//   - Enter: into a card (its first line), the words or a zone's name typed in, a picture in the
//     Viewer, a thread's word; F2: a note's title, or the same as Enter;
//   - Delete (or Backspace) with a selection: its words, zones, pictures and visitors taken off the
//     wall, ONE step; the board's own notes never (a note is deleted from its menu, with its
//     confirm); with nothing selected, Backspace goes on (Back);
//   - V select, H the hand, N a new note, T new words, Z a new zone (round the selection), L the
//     thread tool, P pictures from this computer (its picker), D the pencil (on pictures), E its
//     eraser;
//   - Ctrl+A: everything selected; Ctrl+D: the words and zones selected copied beside them (held
//     down: once);
//   - Shift+F10 or the Menu key: the menu of what has the keyboard;
//   - Page Up / Page Down move the view most of a screen (as they scroll the board), but with the
//     board's keyboard in a card; Home and End put the keyboard on the first or the last thing of
//     the walk.
// Letters by `latinKey` (so AZERTY's Z, code KeyW, is its Z, and Ctrl+Z, Ctrl+Shift+Z stay Undo
// and Redo: Ctrl goes on to the board's keys), digits by `e.code`. Never Alt (Alt+← is Back).
import { latinKey, sizeKey } from "./keyboard";
import { nudgeOf } from "./wallPick";
import type { WallTool } from "./wallUi.svelte";

type KeyLike = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey"> & { repeat?: boolean };

/** Where the keyboard is, for the Wall: on the Wall itself (nothing has it, or the Wall's own
 * stop), on its dock, on a control in a card of it (its ⋯, "+ Add", its foot), or elsewhere on the
 * page (the path bar, the corner, the header). */
export type KeysAt = "wall" | "dock" | "card" | "away";

export interface WallKeyCtx {
  /** A field has the keyboard (a line, a title, words or a zone's name typed in). */
  typing: boolean;
  where: KeysAt;
  /** A line in a card on the Wall has the board's keyboard (`store.focus.item`). */
  line: boolean;
  /** The board's keyboard is in a card on the Wall (a line, or the card's head: `store.focus`). */
  focus: boolean;
  /** This arrow was pressed down here and nudged, still held (wallKeyRun's `armed`), or nudges
   * are going on (waiting to be written, or on their way): a repeat of it goes on with them. */
  nudging?: boolean;
  /** Things selected (a thread selected is `thread`). */
  selected: number;
  thread: boolean;
  /** A thing picked for a thread (the thread tool, a dot clicked). */
  picked: boolean;
  tool: WallTool;
  /** The board's page is out beside the Wall. */
  beside?: boolean;
  /** Menus or views open over the page (App's layers). */
  layers: number;
}

/** The step Esc takes, in its order. */
export type EscStep = "line" | "picked" | "tool" | "selection" | "beside" | "columns" | "held";

export type WallAct =
  | { do: "zoom"; by: 1 | -1 }
  | { do: "actual" }
  | { do: "fit" }
  | { do: "nudge"; x: number; y: number }
  /** The view moved a step (`far`: a third of a screen) the way of the arrow. */
  | { do: "pan"; x: -1 | 0 | 1; y: -1 | 0 | 1; far: boolean }
  | { do: "size"; x: number; y: number }
  | { do: "walk"; by: 1 | -1 }
  /** The view moved most of a screen up (-1) or down (1): Page Up / Page Down. */
  | { do: "page"; by: 1 | -1 }
  /** The keyboard on the first or the last thing of the walk: Home / End. */
  | { do: "end"; last: boolean }
  | { do: "edit"; key: "Enter" | "F2" }
  | { do: "remove" }
  | { do: "tool"; tool: WallTool }
  | { do: "new"; what: "note" | "words" | "zone" }
  | { do: "pictures" }
  | { do: "all" }
  | { do: "copy" }
  | { do: "menu" }
  | { do: "esc"; step: EscStep }
  /** The key is the Wall's, and does nothing more (a letter held down: once). */
  | { do: "held" };

/** A line's keys, as the board takes them (keys.ts `boardKey`). */
const LINE_KEYS = new Set([" ", "Spacebar", "Enter", "F2", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/** How far an arrow moves the view with nothing selected (screen px; Shift: a third of a screen,
 * wallKeyRun `panBy`). */
export const PAN_STEP = 64;
/** How much Ctrl+an arrow changes a size (world px; Shift: 5×). */
export const SIZE_STEP = 10;

/** Esc's next step on the Wall (`repeat`: held down). */
export function escStep(ctx: Pick<WallKeyCtx, "line" | "focus" | "picked" | "tool" | "selected" | "thread" | "beside">, repeat = false): EscStep {
  if (ctx.line || ctx.focus) return "line";
  if (ctx.picked) return "picked";
  if (ctx.tool !== "select" && ctx.tool !== "hand") return "tool";
  if (ctx.selected || ctx.thread) return "selection";
  // (Held down, Esc walks no further than what it just did: Back to the columns takes a press of
  // its own. Audit L2.)
  if (repeat) return "held";
  // (The nearest layer first: the page beside, then the Wall.)
  return ctx.beside ? "beside" : "columns";
}

/** The letters' tools and makings. */
const LETTERS: Record<string, WallAct> = {
  v: { do: "tool", tool: "select" },
  h: { do: "tool", tool: "hand" },
  n: { do: "new", what: "note" },
  t: { do: "new", what: "words" },
  z: { do: "new", what: "zone" },
  l: { do: "tool", tool: "thread" },
  p: { do: "pictures" },
  // (W9: D draws, E erases; again, Select.)
  d: { do: "tool", tool: "pencil" },
  e: { do: "tool", tool: "eraser" },
};

/** What a key does on the Wall showing (null: not one of its keys; it goes on to the page's, a
 * line's to the board's). */
export function wallAct(e: KeyLike, ctx: WallKeyCtx): WallAct | null {
  if (e.altKey) return null;
  const ctrl = e.ctrlKey || e.metaKey;
  // ---- The zoom ----
  if (ctrl || !ctx.typing) {
    const size = sizeKey(e);
    if (size === 0 && ctrl) return { do: "actual" };
    if (size === 1 || size === -1) return { do: "zoom", by: size };
    if (!ctrl && e.shiftKey && e.code === "Digit1") return { do: "fit" };
  }
  if (ctx.typing) return null;
  // ---- Esc ----
  if (e.key === "Escape" && !ctrl && !e.shiftKey) {
    if (ctx.layers > 0) return null;
    return { do: "esc", step: escStep(ctx, !!e.repeat) };
  }
  if (ctx.where === "away") return null;
  const menu = (e.key === "ContextMenu" && !ctrl && !e.shiftKey) || (e.key === "F10" && e.shiftKey && !ctrl);
  // ---- The board's keyboard in a card (a line, or its head): the board's keys ----
  // (Its head too: ↓ past a card's last line lands on the head of the card below, and ↓ again
  // goes on into its first line, as on the board; never a nudge of that card. Audit M1, M2.)
  // (Delete on a head is the Wall's, as on its stop: a visitor goes, a note of the board says why
  // it stays, never nothing said. Backspace there stays the board's: nothing, never Back. Extra
  // audit L1.)
  const headDelete = !ctx.line && e.key === "Delete" && !ctrl;
  if ((ctx.line || ctx.focus) && !headDelete && (LINE_KEYS.has(e.key) || menu || (ctrl && (e.key === "ArrowUp" || e.key === "ArrowDown")))) return null;
  // ---- Tab ----
  if (e.key === "Tab" && !ctrl) {
    // (On the dock, Tab goes through its tools as any toolbar; only Shift+Tab off its first comes
    // back to the things: wallKeyRun.)
    if (ctx.where === "dock") return null;
    return { do: "walk", by: e.shiftKey ? -1 : 1 };
  }
  // (A control with the keyboard on it keeps its Enter and Space.)
  if ((ctx.where === "dock" || ctx.where === "card") && (e.key === "Enter" || e.key === " " || e.key === "Spacebar")) return null;
  // ---- The menu key ----
  if (menu) return ctx.selected || ctx.thread ? { do: "menu" } : null;
  if (ctrl) {
    if (e.shiftKey) {
      const n = nudgeOf(e.key, false);
      return n && ctx.selected === 1 ? { do: "size", x: n.x * SIZE_STEP * 5, y: n.y * SIZE_STEP * 5 } : null;
    }
    const k = latinKey(e);
    if (k === "a") return { do: "all" };
    // (Held down: once, never a copy per repeat. Audit M5.)
    if (k === "d") return e.repeat ? { do: "held" } : { do: "copy" };
    // (Ctrl+arrows: the size of the one thing selected (Shift with them: 5×); else they do
    // nothing here, never the board's first line picked under the Wall.)
    const n = nudgeOf(e.key, false);
    if (n) return ctx.selected === 1 ? { do: "size", x: n.x * SIZE_STEP, y: n.y * SIZE_STEP } : { do: "held" };
    return null;
  }
  // ---- The arrows ----
  const n = nudgeOf(e.key, e.shiftKey);
  if (n) {
    // (A held arrow pressed here goes on nudging, however long its first repeat waits; one that
    // comes held with none going (the board's keys just let go of a card under it) moves nothing.
    // Audit M1, extra audit H1.)
    if (ctx.selected) return e.repeat && !ctx.nudging ? { do: "held" } : { do: "nudge", x: n.x, y: n.y };
    // (Nothing selected: the view moves, as a scroll would: → shows what is to the right.)
    return { do: "pan", x: Math.sign(n.x) as -1 | 0 | 1, y: Math.sign(n.y) as -1 | 0 | 1, far: e.shiftKey };
  }
  // ---- Page Up / Page Down, Home / End ----
  // (Not with the board's keyboard in a card: the line keeping the keys would leave the view.
  // Extra audit L5.)
  if (!e.shiftKey && (e.key === "PageUp" || e.key === "PageDown")) return ctx.line || ctx.focus ? null : { do: "page", by: e.key === "PageUp" ? -1 : 1 };
  if (!e.shiftKey && (e.key === "Home" || e.key === "End")) return ctx.where === "wall" && !ctx.line && !ctx.focus ? { do: "end", last: e.key === "End" } : null;
  // ---- Delete, Enter, F2 ----
  if (e.key === "Delete" || e.key === "Backspace") return ctx.selected || ctx.thread ? { do: "remove" } : null;
  if ((e.key === "Enter" || e.key === "F2") && !e.shiftKey) return ctx.selected === 1 || (ctx.thread && !ctx.selected) ? { do: "edit", key: e.key } : null;
  // ---- The letters ----
  if (!e.shiftKey && e.key.length === 1) {
    const act = LETTERS[latinKey(e)];
    if (act) return e.repeat ? { do: "held" } : act;
  }
  return null;
}

/** Ctrl+Shift+W, on any keyboard (AZERTY's W is its own W, at QWERTY's Z: Ctrl+Shift+Z there is
 * still Redo). */
export function isWallKey(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">): boolean {
  return (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && latinKey(e) === "w";
}

/** What Ctrl+Shift+W does: in All or a folder (no Wall there), only a short tip; over the
 * Calendar, the Calendar closes (the board comes back on the side it was on); over a view
 * (Settings, Search…), the view closes, and from the columns the board turns over to its Wall as
 * it does (a Wall or the Calendar under the view only shows again); else it turns over: to its Wall, or back to
 * its columns. */
export function wallToggle(ctx: { board: string | null; on: boolean; calendar: boolean; covered: boolean }): "tip" | "uncover" | "wall" | "columns" {
  if (!ctx.board) return "tip";
  if (ctx.calendar) return "uncover";
  if (ctx.covered) return ctx.on ? "uncover" : "wall";
  return ctx.on ? "columns" : "wall";
}
