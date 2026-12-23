// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Bullet, numbered and tick lists. ProseMirror's list commands split, sink and lift within one
// kind; ours switch kinds, lift between kinds, and keep the id with the text on Enter.
import { Fragment, NodeRange, type Node as PMNode, type NodeType } from "prosemirror-model";
import { TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import { splitListItem, liftListItem, sinkListItem, wrapRangeInList } from "prosemirror-schema-list";
import { liftEmptyBlock } from "prosemirror-commands";
import { N, carry } from "./schema";

const ITEMS = [N.listItem, N.tickItem];
export const isItem = (n: PMNode | null | undefined): n is PMNode => !!n && ITEMS.includes(n.type);
const isList = (n: PMNode) => isItem(n.firstChild);
const itemFor = (list: NodeType) => (list === N.tickList ? N.tickItem : N.listItem);
const asItem = (type: NodeType, item: PMNode) => (item.type === type ? item : type.create(carry(item, type), item.content));
const itemRange = (s: EditorState) => s.selection.$from.blockRange(s.selection.$to, isList);

/** Same words and sizes, another kind of list: positions stay, so the caret does too. */
function switchKind(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, pos: number, list: PMNode, type: NodeType) {
  const items: PMNode[] = [];
  list.forEach((i) => items.push(asItem(itemFor(type), i)));
  const { anchor, head } = state.selection;
  const tr = state.tr.replaceWith(pos, pos + list.nodeSize, type.create(carry(list, type), items));
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, anchor, head)).scrollIntoView());
  return true;
}

/** Bullets, numbers or ticks: on, off (the same kind again) or switched. Headings become lines. */
export const toggleList =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection, r = itemRange(state);
    if (r) return r.parent.type === type ? liftItem(state, dispatch) : switchKind(state, dispatch, $from.before(r.depth), r.parent, type);
    const tr = state.tr;
    state.doc.nodesBetween($from.pos, $to.pos, (n, pos) => {
      if (n.type === N.heading) tr.setNodeMarkup(pos, N.paragraph, carry(n, N.paragraph));
    });
    const range = tr.doc.resolve($from.pos).blockRange(tr.doc.resolve($to.pos));
    if (!range || !wrapRangeInList(tr, range, type)) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** Enter in a list line. At the start of a written line: an empty line opens above, so the words
 * keep their id and their tick. */
export const splitItem: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (empty && !$from.parentOffset && $from.parent.content.size && $from.parent.isTextblock && $from.parent.type === N.paragraph) {
    const item = isItem($from.node(-1)) && $from.index(-1) === 0 ? $from.node(-1) : null;
    if (!item && $from.node(-1).type === N.toggle && $from.index(-1) === 0) return false; // toggles.ts
    const at = item ? $from.before(-1) : $from.before();
    dispatch?.(state.tr.insert(at, item ? item.type.create(null, N.paragraph.create()) : N.paragraph.create()).scrollIntoView());
    return true;
  }
  return splitListItem(ITEMS, { checked: false })(state, dispatch);
};

export const sinkItem: Command = sinkListItem(ITEMS);

/** Shift+Tab, or a list's kind chosen again: one step out. A tick inside a bullet (or the other way
 * round) leaves as the outer kind, in one step. */
export const liftItem: Command = (state, dispatch) => {
  const r = itemRange(state);
  if (!r) return false;
  const $p = r.$from, outer = r.depth >= 2 ? $p.node(r.depth - 1) : null;
  if (!isItem(outer) || outer.type === itemFor(r.parent.type)) return liftListItem(ITEMS)(state, dispatch);
  if (!dispatch) return true;
  const list = r.parent, at = $p.index(r.depth - 1);
  const kids = (from: number, to: number) => {
    const a: PMNode[] = [];
    for (let i = from; i < to; i++) a.push(list.child(i));
    return a;
  };
  const before = kids(0, r.startIndex), moved = kids(r.startIndex, r.endIndex), after = kids(r.endIndex, list.childCount), rest: PMNode[] = [];
  for (let i = at + 1; i < outer.childCount; i++) rest.push(outer.child(i));
  const head: PMNode[] = [];
  for (let i = 0; i < at; i++) head.push(outer.child(i));
  const kept = outer.copy(Fragment.from(before.length ? [...head, list.copy(Fragment.from(before))] : head));
  const out = moved.map((m) => asItem(outer.type, m)), tail = [...(after.length ? [list.copy(Fragment.from(after))] : []), ...rest];
  if (tail.length) {
    const last = out.pop() as PMNode;
    out.push(last.copy(last.content.append(Fragment.from(tail))));
  }
  const start = $p.before(r.depth - 1), shift = start + kept.nodeSize - r.start;
  const tr = state.tr.replaceWith(start, start + outer.nodeSize, [kept, ...out]), { anchor, head: h } = state.selection;
  dispatch(tr.setSelection(TextSelection.create(tr.doc, anchor + shift, h + shift)).scrollIntoView());
  return true;
};

/** Backspace at the very start: a list line steps out, a heading becomes plain, a quote opens. */
export const backAtStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset || !$from.parent.isTextblock) return false;
  const inToggleHead = $from.node(-1).type === N.toggle && $from.index(-1) === 0;
  if ($from.parent.type === N.heading && !inToggleHead) {
    dispatch?.(state.tr.setNodeMarkup($from.before(), N.paragraph, carry($from.parent, N.paragraph)));
    return true;
  }
  if (isItem($from.node(-1)) && $from.index(-1) === 0) return liftItem(state, dispatch);
  if ($from.node(-1).type === N.blockquote && $from.index(-1) === 0) {
    const r = new NodeRange($from, $from, $from.depth - 1);
    dispatch?.(state.tr.lift(r, $from.depth - 2));
    return true;
  }
  return false;
};

/** Enter on an empty line: out of its list (or quote, or toggle), one step. */
export const leaveEmpty: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.content.size || !$from.parent.isTextblock) return false;
  if ($from.node(-1).type === N.toggle && $from.index(-1) > 0) {
    // Under a toggle's first line: the empty line goes out, just after the toggle; the toggle is
    // never split in two (the lines under it stay in it).
    const line = $from.parent, at = $from.before(), after = $from.after(-1), $a = state.doc.resolve(after);
    if (!$a.parent.canReplaceWith($a.index(), $a.index(), line.type)) return false;
    if (dispatch) {
      const tr = state.tr.delete(at, at + line.nodeSize), to = tr.mapping.map(after);
      tr.insert(to, line);
      dispatch(tr.setSelection(TextSelection.create(tr.doc, to + 1)).scrollIntoView());
    }
    return true;
  }
  return isItem($from.node(-1)) && $from.index(-1) === 0 && $from.node(-1).childCount === 1
    ? liftItem(state, dispatch)
    : liftEmptyBlock(state, dispatch);
};

// ---- ticks ----

/** Tick or untick the tick with this id (a click on its box). */
export const tickById =
  (id: string): Command =>
  (state, dispatch) => {
    let at = -1;
    state.doc.descendants((n, pos) => {
      if (at >= 0 || n.inlineContent) return false;
      if (n.type === N.tickItem && n.attrs.id === id) at = pos;
      return true;
    });
    if (at < 0) return false;
    dispatch?.(state.tr.setNodeAttribute(at, "checked", !state.doc.nodeAt(at)?.attrs.checked));
    return true;
  };

/** Ctrl+Enter's cousin in the writing: tick or untick the line the caret is on. */
export const tickHere: Command = (state, dispatch) => {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--)
    if ($from.node(d).type === N.tickItem) {
      dispatch?.(state.tr.setNodeAttribute($from.before(d), "checked", !$from.node(d).attrs.checked));
      return true;
    }
  return false;
};

/** "Make it a task" (D6): the tick's words, and the step that takes it out of the writing (its
 * nested lines move up as ticks in its place); `thing`: the first thing it links to, which the
 * task keeps as its own link. The store makes the task first, then dispatches
 * this, so a stop between the two doubles the tick and never loses it. Null if it can't. */
export function takeTick(state: EditorState, id: string): { text: string; checked: boolean; thing: string | null; tr: Transaction } | null {
  let at = -1, item: PMNode | null = null;
  state.doc.descendants((n, pos) => {
    if (item || n.inlineContent) return false;
    if (n.type === N.tickItem && n.attrs.id === id) {
      at = pos;
      item = n;
    }
    return true;
  });
  if (!item) return null;
  const tick = item as PMNode, moved: PMNode[] = [];
  for (let i = 1; i < tick.childCount; i++) {
    const c = tick.child(i);
    if (!isList(c)) return null; // a picture or a quote under a tick: leave it to the person
    c.forEach((li) => moved.push(asItem(N.tickItem, li)));
  }
  const $at = state.doc.resolve(at), list = $at.parent;
  const tr = state.tr;
  if (moved.length) tr.replaceWith(at, at + tick.nodeSize, moved);
  else if (list.childCount === 1) tr.deleteRange($at.before(), $at.after());
  else tr.delete(at, at + tick.nodeSize);
  let thing: string | null = null;
  tick.child(0).forEach((c) => {
    if (c.type === N.thing) thing ??= c.attrs.to as string;
  });
  return { text: tick.child(0).textContent, checked: !!tick.attrs.checked, thing, tr: tr.scrollIntoView() };
}
