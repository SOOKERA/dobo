// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a line is, and turning it into another kind: the block menu ("+" and "/"), the typed starts
// and the keys all come here, so the three ways make the same thing (D4).
import { lift, wrapIn } from "prosemirror-commands";
import { TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import type { Node as PMNode, NodeType } from "prosemirror-model";
import { N, carry } from "./schema";
import { isItem, liftItem, toggleList } from "./lists";
import { inToggleHead, toggleToggle, unwrapAt } from "./toggles";
import type { BlockKind, HeadingLevel } from "./types";

type Attrs = Record<string, unknown>;

/** Every line in the selection becomes `type` (keeping ids), if each may stand where it is. */
const setBlock =
  (type: NodeType, more: (n: PMNode) => Attrs = () => ({})): Command =>
  (state, dispatch) => {
    let ok = false;
    for (const r of state.selection.ranges)
      state.doc.nodesBetween(r.$from.pos, r.$to.pos, (n, pos) => {
        if (ok || !n.isTextblock) return !ok;
        const wanted = carry(n, type, more(n));
        if (n.type === type && Object.keys(wanted).every((k) => k === "x" || n.attrs[k] === wanted[k])) return false;
        const $p = state.doc.resolve(pos), i = $p.index();
        ok = $p.parent.canReplaceWith(i, i + 1, type);
        return false;
      });
    if (!ok) return false;
    if (dispatch) {
      const tr = state.tr;
      for (const r of state.selection.ranges) tr.setBlockType(r.$from.pos, r.$to.pos, type, (n) => carry(n, type, more(n)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

export const setParagraph: Command = setBlock(N.paragraph);

/** A heading of this level; the same level again makes it a plain line (unless `keep`: a typed start). */
export const setHeading =
  (level: HeadingLevel, keep = false): Command =>
  (state, dispatch) => {
    const p = state.selection.$from.parent;
    if (!keep && p.type === N.heading && p.attrs.level === level) return setParagraph(state, dispatch);
    return setBlock(N.heading, () => ({ level }))(state, dispatch);
  };

const insideQuote = (s: EditorState) => {
  for (let d = s.selection.$from.depth; d > 0; d--) if (s.selection.$from.node(d).type === N.blockquote) return true;
  return false;
};
export const toggleQuote: Command = (s, d) => (insideQuote(s) ? lift(s, d) : wrapIn(N.blockquote)(s, d));

/** A divider: an empty line becomes one (the caret going to a new line under it), otherwise it
 * goes under the caret's line. */
export const insertDivider: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.isTextblock) return false;
  const at = $from.before(), parent = $from.node(-1), i = $from.index(-1);
  if (!$from.parent.content.size && $from.parent.type === N.paragraph && parent.canReplaceWith(i, i, N.divider)) {
    dispatch?.(state.tr.insert(at, N.divider.create()).scrollIntoView());
    return true;
  }
  const after = $from.after();
  if (!parent.canReplaceWith(i + 1, i + 1, N.divider)) return false;
  if (dispatch) {
    const tr = state.tr.insert(after, [N.divider.create(), N.paragraph.create()]);
    dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 2)).scrollIntoView());
  }
  return true;
};

/** Back to a plain line: out of a toggle, a heading, a list or a quote, whichever holds the caret. */
const toText: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (inToggleHead($from)) {
    const tr = unwrapAt(state, $from.before(-1));
    if (tr) {
      dispatch?.(tr.scrollIntoView());
      return true;
    }
  }
  if ($from.parent.type === N.heading) return setParagraph(state, dispatch);
  if (isItem($from.node(-1))) return liftItem(state, dispatch);
  if (insideQuote(state)) return lift(state, dispatch);
  return false;
};

const COMMANDS: Record<BlockKind, Command> = {
  text: toText,
  h1: setHeading(1, true),
  h2: setHeading(2, true),
  h3: setHeading(3, true),
  bullet: toggleList(N.bulletList),
  numbers: toggleList(N.orderedList),
  ticks: toggleList(N.tickList),
  toggle: toggleToggle(0),
  "toggle-h1": toggleToggle(1),
  "toggle-h2": toggleToggle(2),
  "toggle-h3": toggleToggle(3),
  quote: toggleQuote,
  divider: insertDivider,
};

/** Turn the caret's line into `kind` (the block menu). `clear`: the "/word" typed to open the menu,
 * taken out in the same step. */
export const turnInto =
  (kind: BlockKind, clear?: { from: number; to: number }): Command =>
  (state, dispatch) => {
    const cmd = COMMANDS[kind];
    if (!clear || clear.from >= clear.to) return cmd(state, dispatch);
    const cleared = state.apply(state.tr.delete(clear.from, clear.to));
    let done: Transaction | null = null;
    const ok = cmd(cleared, (tr) => (done = tr));
    if (!dispatch) return true;
    const tr = state.tr.delete(clear.from, clear.to);
    if (ok && done) {
      const d = done as Transaction;
      for (const s of d.steps) tr.step(s);
      tr.setSelection(TextSelection.create(tr.doc, d.selection.anchor, d.selection.head));
    }
    dispatch(tr.scrollIntoView());
    return true;
  };

/** What the caret's line is, for the block menu's tick and the bar. */
export function blockKindAt(state: EditorState): BlockKind {
  const { $from } = state.selection, p = $from.parent;
  if (inToggleHead($from)) return p.type === N.heading ? (`toggle-h${p.attrs.level}` as BlockKind) : "toggle";
  if (p.type === N.heading) return `h${p.attrs.level}` as BlockKind;
  for (let d = $from.depth - 1; d > 0; d--) {
    const t = $from.node(d).type;
    if (t === N.tickList) return "ticks";
    if (t === N.bulletList) return "bullet";
    if (t === N.orderedList) return "numbers";
    if (t === N.blockquote) return "quote";
  }
  return "text";
}

/** "/" typed at the start of an empty line opens the block menu; the words after it filter it.
 * Where that "/word" is, or null. */
export function slashQuery(state: EditorState): { from: number; to: number; query: string } | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, null, "￼");
  const m = /^\/([^\s/￼]{0,24})$/u.exec(before);
  if (!m || $from.parent.content.size !== $from.parentOffset) return null;
  return { from: $from.start(), to: $from.pos, query: m[1] };
}
