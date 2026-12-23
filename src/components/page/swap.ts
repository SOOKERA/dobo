// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The page open to write shown as another doing left it (a tick on the Wall, a list sorted, a line
// sent to it, the board's Undo): only what differs changes, so the caret stays with its words and the
// editor's own Undo goes on, that change being no step of it. Only types come from ProseMirror here.
import type { Node as PMNode } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

/** What turns `state`'s page into `to`. Null: it can't be said so (the page is then made anew). */
export function swapTo(state: EditorState, to: PMNode): Transaction | null {
  const was = state.doc.content;
  const tr = state.tr.setMeta("addToHistory", false);
  try {
    const start = was.findDiffStart(to.content);
    const end = was.findDiffEnd(to.content);
    if (start != null && end) {
      // (The same words on both sides of the change, counted twice: "aa" made "aaa".)
      const twice = Math.max(0, start - Math.min(end.a, end.b));
      tr.replace(start, end.a + twice, to.slice(start, end.b + twice));
    }
    return tr.doc.eq(to) ? tr : null;
  } catch {
    return null;
  }
}
