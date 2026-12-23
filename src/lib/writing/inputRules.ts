// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Typed starts (D4): "# ", "## ", "### ", "- ", "1. ", "[] ", "> ", "---" and ">> " at the start of
// a line make the block. Backspace right after takes it back (undoInputRule in keys.ts).
import { inputRules, wrappingInputRule, InputRule } from "prosemirror-inputrules";
import { TextSelection, type Command, type EditorState, type Plugin, type Transaction } from "prosemirror-state";
import { N } from "./schema";
import { toggleList } from "./lists";
import { setHeading } from "./kinds";
import { toggleToggle } from "./toggles";

/** A rule that removes what was typed, then does what a command does, as one step. */
const viaCommand =
  (make: (m: RegExpMatchArray, state: EditorState) => Command | null) =>
  (state: EditorState, m: RegExpMatchArray, start: number, end: number): Transaction | null => {
    const cmd = make(m, state);
    if (!cmd) return null;
    const after = state.apply(state.tr.delete(start, end));
    let done: Transaction | null = null;
    cmd(after, (tr) => (done = tr));
    if (!done) return null;
    const d = done as Transaction, tr = state.tr.delete(start, end);
    for (const s of d.steps) tr.step(s);
    return tr.setSelection(TextSelection.create(tr.doc, d.selection.anchor, d.selection.head));
  };

/** "[] " or "[x] " on a plain line makes a tick; on a tick's own line it ticks or unticks it (the
 * trial's guard: never a second tick inside a tick). */
function tickRule(state: EditorState, m: RegExpMatchArray, from: number, to: number): Transaction | null {
  const $f = state.doc.resolve(from), item = $f.depth >= 2 ? $f.node(-1) : null, checked = /x/i.test(m[1]);
  if (item?.type === N.tickItem && !$f.index(-1)) return state.tr.delete(from, to).setNodeAttribute($f.before(-1), "checked", checked);
  if (item && /Item$/.test(item.type.name) && $f.index(-1)) return null; // a second line under a list line: leave it
  const tr = viaCommand(() => toggleList(N.tickList))(state, m, from, to);
  if (!tr || !checked) return tr;
  const { $from } = tr.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === N.tickItem) return tr.setNodeAttribute($from.before(d), "checked", true);
  return tr;
}

/** "---" alone on a line: a divider above it, the caret staying on the (now empty) line. */
function dividerRule(state: EditorState, _m: RegExpMatchArray, start: number, end: number): Transaction | null {
  const $s = state.doc.resolve(start), line = $s.parent;
  if (line.type !== N.paragraph || $s.parentOffset !== 0 || line.content.size !== end - start) return null;
  const at = $s.before(), parent = $s.node(-1), i = $s.index(-1);
  if (!parent.canReplaceWith(i, i, N.divider)) return null;
  return state.tr.delete(start, end).insert(at, N.divider.create());
}

export const rules = (): Plugin =>
  inputRules({
    rules: [
      new InputRule(/^(#{1,3})\s$/, viaCommand((m) => setHeading(m[1].length as 1 | 2 | 3, true))),
      wrappingInputRule(/^\s*([-*])\s$/, N.bulletList),
      wrappingInputRule(
        /^(\d+)\.\s$/,
        N.orderedList,
        (m) => ({ start: Math.min(+m[1], 999999) }),
        (m, n) => n.childCount + n.attrs.start === +m[1],
      ),
      new InputRule(/^>>\s$/, viaCommand(() => toggleToggle(0))),
      wrappingInputRule(/^\s*>\s$/, N.blockquote),
      new InputRule(/^\s*\[( |x|)\]\s$/i, tickRule),
      new InputRule(/^--(-)$/, dividerRule),
    ],
  });
