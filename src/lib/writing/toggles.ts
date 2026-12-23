// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Toggles and toggle headings (D7): a first line, and what's under it folded away or shown.
// Whether one is open is saved in the page, as Notion does, but folding is never an Undo step.
import { findWrapping } from "prosemirror-transform";
import { NodeSelection, TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import type { Node as PMNode, ResolvedPos } from "prosemirror-model";
import { N, carry } from "./schema";
import type { HeadingLevel } from "./types";

/** Is the caret on a toggle's first line? */
export const inToggleHead = ($p: ResolvedPos): boolean => $p.depth >= 2 && $p.node(-1).type === N.toggle && $p.index(-1) === 0;

const headType = (level: 0 | HeadingLevel) => (level ? N.heading : N.paragraph);
const levelOf = (n: PMNode): 0 | HeadingLevel => (n.type === N.heading ? (n.attrs.level as HeadingLevel) : 0);

/** The toggle at `pos` gives way to what it holds, its first line first. */
export function unwrapAt(state: EditorState, pos: number, tr: Transaction = state.tr): Transaction | null {
  const toggle = tr.doc.nodeAt(pos);
  if (!toggle || toggle.type !== N.toggle) return null;
  const $pos = tr.doc.resolve(pos), i = $pos.index();
  if (!$pos.parent.canReplace(i, i + 1, toggle.content)) return null;
  return tr.replaceWith(pos, pos + toggle.nodeSize, toggle.content);
}

/** Make the lines chosen a toggle (or a toggle heading, `level` 1 to 3); on a toggle's first line,
 * the same kind again unfolds it into plain lines, another kind changes its first line. */
export const toggleToggle =
  (level: 0 | HeadingLevel = 0): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection;
    if (inToggleHead($from)) {
      const head = $from.parent, pos = $from.before(-1);
      if (levelOf(head) === level) {
        const tr = unwrapAt(state, pos);
        if (!tr) return false;
        dispatch?.(tr.scrollIntoView());
        return true;
      }
      dispatch?.(state.tr.setNodeMarkup($from.before(), headType(level), carry(head, headType(level), level ? { level } : {})).scrollIntoView());
      return true;
    }
    const range = $from.blockRange($to);
    if (!range) return false;
    const first = range.parent.child(range.startIndex);
    if (first.type !== N.paragraph && first.type !== N.heading) return false;
    const wrap = findWrapping(range, N.toggle, { open: true });
    if (!wrap) return false;
    if (!dispatch) return true;
    const tr = state.tr.wrap(range, wrap);
    const headPos = range.start + 1, head = tr.doc.nodeAt(headPos);
    if (head && levelOf(head) !== level)
      tr.setNodeMarkup(headPos, headType(level), carry(head, headType(level), level ? { level } : {}));
    dispatch(tr.scrollIntoView());
    return true;
  };

/** Open or fold the toggle at `pos`. Saved, but never an Undo step. */
export const setOpen = (state: EditorState, pos: number, open: boolean): Transaction | null => {
  const n = state.doc.nodeAt(pos);
  if (!n || n.type !== N.toggle || n.attrs.open === open) return null;
  return state.tr.setNodeAttribute(pos, "open", open).setMeta("addToHistory", false);
};

/** Enter on a toggle's first line: the words after the caret go under it when it's open, after it
 * when it's folded. At the start of written words, an empty line opens above the toggle. On an
 * empty first line with nothing under it, the toggle becomes a plain line. */
export const splitToggle: Command = (state, dispatch) => {
  if (!(state.selection instanceof TextSelection)) return false;
  let tr = state.tr;
  if (!state.selection.empty) tr = tr.deleteSelection();
  const $from = tr.selection.$from;
  if (!inToggleHead($from) || !(tr.selection instanceof TextSelection)) return false;
  const head = $from.parent, toggle = $from.node(-1), at = $from.before(-1);
  if (!head.content.size && toggle.childCount === 1) {
    if (!unwrapAt(state, at, tr)) return false;
    tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)));
    dispatch?.(tr.scrollIntoView());
    return true;
  }
  if (!$from.parentOffset && head.content.size) {
    tr.insert(at, N.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, at + 1));
    dispatch?.(tr.scrollIntoView());
    return true;
  }
  const after = head.content.cut($from.parentOffset), end = $from.end();
  tr.delete($from.pos, end);
  const line = N.paragraph.create(null, after);
  const into = toggle.attrs.open !== false ? tr.mapping.map(end) + 1 : tr.mapping.map(at + toggle.nodeSize);
  tr.insert(into, line);
  tr.setSelection(TextSelection.create(tr.doc, into + 1));
  dispatch?.(tr.scrollIntoView());
  return true;
};
/** Backspace at the very start of a toggle's first line: the toggle unfolds into plain lines. */
export const backInToggle: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset || !inToggleHead($from)) return false;
  const tr = unwrapAt(state, $from.before(-1));
  if (!tr) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** A folded toggle that hides something (what's under its first line). */
const hides = (n: PMNode | null | undefined): n is PMNode => !!n && n.type === N.toggle && n.attrs.open === false && n.childCount > 1;

/** Backspace at the start of the line just after a folded toggle: the line joins what shows above
 * it, the toggle's first line, never the part folded away (where it would vanish from sight). */
export const backAfterFolded: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset || !$from.parent.isTextblock || !$from.index(-1)) return false;
  const toggle = $from.node(-1).child($from.index(-1) - 1);
  if (!hides(toggle)) return false;
  if (dispatch) {
    const line = $from.parent, at = $from.before(), head = toggle.firstChild as PMNode;
    const end = at - toggle.nodeSize + 2 + head.content.size;
    const tr = state.tr.delete(at, at + line.nodeSize).insert(end, line.content);
    dispatch(tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView());
  }
  return true;
};

/** Delete at the end of a folded toggle's first line: what shows below it (the line after the
 * toggle) comes up, never the part folded away. A box there is chosen; a list or a quote stays. */
export const deleteInFolded: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || !inToggleHead($from) || $from.parentOffset < $from.parent.content.size || !hides($from.node(-1))) return false;
  const after = $from.after(-1), next = state.doc.resolve(after).nodeAfter;
  if (dispatch && next?.isTextblock) {
    const tr = state.tr.delete(after, after + next.nodeSize).insert($from.pos, next.content);
    dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.pos)).scrollIntoView());
  } else if (dispatch && next?.isAtom) dispatch(state.tr.setSelection(NodeSelection.create(state.doc, after)).scrollIntoView());
  return true;
};

/** Ctrl+Enter on a toggle's first line: folds or unfolds it, as its arrow does (the keyboard's way
 * to what it holds). Never an Undo step. */
export const foldHere: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (!inToggleHead($from)) return false;
  const tr = setOpen(state, $from.before(-1), $from.node(-1).attrs.open === false);
  if (tr && dispatch) {
    // (folding: a choice reaching into what goes out of sight keeps only its start)
    if (!$to.sameParent($from)) tr.setSelection(TextSelection.create(tr.doc, $from.pos));
    dispatch(tr);
  }
  return true;
};

/** Open every toggle around the block with this id (a search hit, a "Show it"): its position, or -1. */
export function reveal(state: EditorState, id: string): { tr: Transaction; pos: number } {
  let pos = -1;
  state.doc.descendants((n, p) => {
    if (pos >= 0 || n.isInline) return false;
    if (n.attrs.id === id) pos = p;
    return pos < 0;
  });
  const tr = state.tr.setMeta("addToHistory", false);
  if (pos < 0) return { tr, pos };
  const $p = state.doc.resolve(pos);
  for (let d = $p.depth; d > 0; d--) {
    const n = $p.node(d);
    // (a toggle's first line is always shown; only what's under it hides)
    if (n.type === N.toggle && n.attrs.open === false && $p.index(d) > 0) tr.setNodeAttribute($p.before(d), "open", true);
  }
  return { tr, pos };
}
