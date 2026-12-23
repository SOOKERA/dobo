// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The writing's keys (D4): Ctrl+B, I, U, K, Tab and Shift+Tab in lists, Enter and Backspace with
// our list and toggle rules (and Delete), Ctrl+Enter to tick a tick or fold a toggle. No Ctrl+Alt (AltGr on French keyboards), no Ctrl+digit (size keys).
// Ctrl+B, I, U, K, G and Tab are in src/lib/in-app-keys.json, so no global shortcut takes them.
// In French, Ctrl+G is bold too (Word’s habit there: « gras »), read at the key press: a
// language changed while a page is open counts at once.
import { keydownHandler } from "prosemirror-keymap";
import { undo, redo } from "prosemirror-history";
import { undoInputRule } from "prosemirror-inputrules";
import { baseKeymap, chainCommands, joinTextblockBackward } from "prosemirror-commands";
import { Plugin, TextSelection, type Command } from "prosemirror-state";
import { N } from "./schema";
import { backAtStart, leaveEmpty, liftItem, sinkItem, splitItem, tickHere } from "./lists";
import { backAfterFolded, backInToggle, deleteInFolded, foldHere, splitToggle } from "./toggles";
import { toggleBold, toggleItalic, toggleUnderline } from "./marks";
import { lineUnderList, listAfter, listBefore } from "./roundList";
import { setup } from "./setup";

/** Enter over a selection, when what's left around the caret is no line (a picture, a divider):
 * prosemirror-commands 1.7.2 can throw there (the trial's guard). */
export const enterOverRange: Command = (s, d) => {
  // (a picture or a card chosen: Enter opens a line beside it, never deletes it: baseKeymap)
  if (s.selection.empty || !(s.selection instanceof TextSelection)) return false;
  const tr = s.tr.deleteSelection();
  if (tr.selection.$from.parent.isTextblock) return false;
  d?.(tr);
  return true;
};

export const split: Command = chainCommands(enterOverRange, splitToggle, splitItem, leaveEmpty, baseKeymap.Enter);
export const back: Command = chainCommands(undoInputRule, backInToggle, backAtStart, backAfterFolded, listBefore, joinTextblockBackward, baseKeymap.Backspace);
export const del: Command = chainCommands(deleteInFolded, listAfter, baseKeymap.Delete);
/** Ctrl+Enter: the toggle whose first line holds the caret folds or unfolds; else the tick ticks. */
export const tickOrFold: Command = chainCommands(foldHere, tickHere);
const lineBreak: Command = (s, d) => {
  d?.(s.tr.replaceSelectionWith(N.hardBreak.create(), true).scrollIntoView());
  return true;
};

export interface KeyHooks {
  /** Esc: out of the writing (then Back, B3's routing; D11). */
  onEscape?: () => void;
  /** Ctrl+K: B3 asks for the web address and calls setLink. */
  onLink?: () => void;
}

/** The writing’s own keys, by ProseMirror’s names ("Mod-b"). */
export function keyTable(hooks: KeyHooks): Record<string, Command> {
  return {
    // (Taken with nothing left to do too: else the key is tried again without its Shift, which undoes, or
    // is the browser's own.)
    "Mod-z": chainCommands(undo, () => true),
    "Mod-y": chainCommands(redo, () => true),
    "Mod-Shift-z": chainCommands(redo, () => true),
    "Mod-b": toggleBold,
    "Mod-i": toggleItalic,
    "Mod-u": toggleUnderline,
    "Mod-g": (s, d) => setup.lang === "fr" && toggleBold(s, d),
    "Mod-k": () => (hooks.onLink ? (hooks.onLink(), true) : false),
    // Tab never leaves the writing (a page has no next field worth a lost Tab)
    Tab: chainCommands(sinkItem, () => true),
    "Shift-Tab": chainCommands(liftItem, () => true),
    Enter: split,
    Backspace: back,
    Delete: del,
    "Mod-Enter": tickOrFold,
    "Shift-Enter": chainCommands(lineUnderList, lineBreak),
    Escape: () => (hooks.onEscape ? (hooks.onEscape(), true) : false),
  };
}

/** `table`'s keys. With Caps Lock on, Shift and a letter give the small one: Ctrl+Shift+A (the Calendar) was
 * taken for Ctrl+A, and everything chosen. Read as without Caps Lock. */
function keysOf(table: Record<string, Command>): Plugin {
  const take = keydownHandler(table);
  return new Plugin({
    props: {
      handleKeyDown: (view, e) => {
        const caps = e.shiftKey && (e.ctrlKey || e.metaKey) && /^\p{Ll}$/u.test(e.key);
        const { keyCode, altKey, ctrlKey, metaKey, shiftKey } = e;
        return take(view, caps ? ({ key: e.key.toUpperCase(), keyCode, altKey, ctrlKey, metaKey, shiftKey } as KeyboardEvent) : e);
      },
    },
  });
}

export function keys(hooks: KeyHooks): Plugin[] {
  return [keysOf(keyTable(hooks)), keysOf(baseKeymap)];
}
