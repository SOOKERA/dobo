// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The writing's keys where a list stands (Esc from one of its cells chooses it whole): a letter, a word being
// composed, a paste never take its place, they go in the line under it; Backspace under it, or Delete over it,
// chooses it first. Chosen, Delete and Backspace take it away: that is asked for.
import { NodeSelection, Plugin, TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { N } from "./schema";

/** A list chosen whole: the caret to the line under it, a new one unless the next is empty. Null: none is. */
export function underList(state: EditorState): Transaction | null {
  const sel = state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type !== N.list) return null;
  const tr = state.tr;
  const next = sel.$to.nodeAfter;
  if (next?.type !== N.paragraph || next.content.size) {
    if (!sel.$to.parent.canReplaceWith(sel.$to.index(), sel.$to.index(), N.paragraph)) return null;
    tr.insert(sel.to, N.paragraph.create());
  }
  return tr.setSelection(TextSelection.create(tr.doc, sel.to + 1));
}
/** What is typed, composed or pasted next goes there. */
export function makeRoom(view: EditorView): void {
  const tr = underList(view.state);
  if (tr) view.dispatch(tr.scrollIntoView());
}

/** Shift+Enter with a list chosen: the line under it. */
export const lineUnderList: Command = (state, dispatch) => {
  const tr = underList(state);
  if (tr) dispatch?.(tr.scrollIntoView());
  return !!tr;
};

/** The caret at the very start of a line under a list (or, `after`, at the very end of one over it): the list is chosen. */
const choose =
  (after: boolean): Command =>
  (state, dispatch) => {
    const { $from, empty } = state.selection;
    if (!empty || !(state.selection instanceof TextSelection) || $from.parentOffset !== (after ? $from.parent.content.size : 0)) return false;
    const $cut = state.doc.resolve(after ? $from.after() : $from.before());
    const list = after ? $cut.nodeAfter : $cut.nodeBefore;
    if (list?.type !== N.list) return false;
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, after ? $cut.pos : $cut.pos - list.nodeSize)).scrollIntoView());
    return true;
  };
export const listBefore = choose(false);
export const listAfter = choose(true);

/** A letter typed, or a word begun, with a list chosen. (One Undo takes both the line and the letter.) */
export const roundList = (): Plugin =>
  new Plugin({
    props: {
      handleTextInput: (view, _from, _to, text) => {
        const tr = underList(view.state);
        if (!tr) return false;
        view.dispatch(tr.insertText(text).scrollIntoView());
        return true;
      },
      handleDOMEvents: {
        compositionstart: (view) => (makeRoom(view), false),
      },
    },
  });
