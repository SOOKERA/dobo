// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Putting things into the writing: pictures and files (already stored by Rust under their SHA-256
// name; this only places the block), a link shown as a card (D9), and a line from the note's
// "+ Add" under a dated "Added" heading (D13). Each is one step, through the open editor (one writer).
import { closeHistory } from "prosemirror-history";
import { NodeSelection, TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import { insertPoint } from "prosemirror-transform";
import type { Node as PMNode, ResolvedPos } from "prosemirror-model";
import { N, M, schema } from "./schema";
import { inToggleHead } from "./toggles";
import { safeHref } from "./dom";
import { address, listPatch, LIST_RULES } from "./pieces";
import { dayKey, dayWords, setup } from "./setup";
import { STORED_NAME, type ListSettings } from "./types";

const fits = (doc: PMNode, pos: number, node: PMNode) => {
  const $p = doc.resolve(pos);
  return $p.parent.canReplaceWith($p.index(), $p.index(), node.type) ? pos : insertPoint(doc, pos, node.type);
};

/** Under the caret's line: after it, or after its toggle when it's a folded toggle's first line
 * (what goes there must be seen). */
const under = ($p: ResolvedPos) => (inToggleHead($p) && $p.node(-1).attrs.open === false ? $p.after(-1) : $p.after());

/** A block (picture, file, bookmark, divider) where it was dropped (`at`), or under the caret's
 * line; an empty line is taken by it where it can stand (not an empty list line, tick or toggle's
 * first line: then it goes under it). A line follows it if nothing would, so the caret has a place. */
export const insertBlock =
  (node: PMNode, at?: number): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    let from: number | null = null, to = 0;
    if (at != null) {
      from = fits(state.doc, Math.max(0, Math.min(at, state.doc.content.size)), node);
      to = from ?? 0;
    } else if ($from.parent.type === N.paragraph && !$from.parent.content.size && state.selection.empty) {
      const $b = state.doc.resolve($from.before());
      if ($b.parent.canReplaceWith($b.index(), $b.index() + 1, node.type)) {
        from = $from.before();
        to = $from.after();
      }
    }
    if (at == null && from === null) {
      from = fits(state.doc, $from.parent.isTextblock ? under($from) : state.selection.to, node);
      to = from ?? 0;
    }
    if (from === null) return false;
    if (dispatch) {
      const tr = state.tr.replaceWith(from, to, node), end = from + node.nodeSize, $end = tr.doc.resolve(end);
      if (!$end.nodeAfter && $end.parent.canReplaceWith($end.index(), $end.index(), N.paragraph)) tr.insert(end, N.paragraph.create());
      const next = tr.doc.resolve(end).nodeAfter;
      tr.setSelection(next?.isTextblock ? TextSelection.create(tr.doc, end + 1) : NodeSelection.create(tr.doc, from));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

export interface PictureAttrs {
  pic: string;
  alt?: string;
  w?: number | null;
  h?: number | null;
}
/** A picture Rust has stored (pasted, dropped, or chosen in the + menu). */
export const insertPicture = (p: PictureAttrs, at?: number): Command =>
  STORED_NAME.test(p.pic) ? insertBlock(N.picture.create({ pic: p.pic, alt: p.alt ?? "", w: p.w ?? null, h: p.h ?? null }), at) : () => false;

export interface FileAttrs {
  /** Its SHA-256 name when Dobo keeps a copy, or null for a link (`path`). */
  file: string | null;
  path?: string | null;
  name: string;
  size: number;
  kind?: string;
  /** Where a kept copy came from ("Link instead" links to it). */
  origin?: string | null;
}
/** A file: a copy Dobo keeps (D8), or a link to it ("Link instead"). */
export const insertFile = (f: FileAttrs, at?: number): Command =>
  (f.file ? STORED_NAME.test(f.file) : !!f.path)
    ? insertBlock(N.file.create({ file: f.file, path: f.file ? null : f.path, name: f.name, size: Math.max(0, f.size || 0), kind: f.kind ?? "", origin: (f.file && f.origin) || null }), at)
    : () => false;

/** A file card made a link instead, or a link made a copy again: the same block, other attributes. */
export const setFileAt =
  (pos: number, f: Partial<FileAttrs>): Command =>
  (state, dispatch) => {
    const n = state.doc.nodeAt(pos);
    if (!n || n.type !== N.file) return false;
    const file = f.file === undefined ? n.attrs.file : f.file, path = f.path === undefined ? n.attrs.path : f.path;
    if (file ? !STORED_NAME.test(file) : !path) return false;
    dispatch?.(state.tr.setNodeMarkup(pos, null, { ...n.attrs, ...f, file, path: file ? null : path }));
    return true;
  };

/** "@" at the start of a word, and what is typed after it (its letters, spaces too: "@the left"),
 * just before the caret: where that is, or null. */
export function atQuery(state: EditorState): { from: number; to: number; query: string } | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 60), $from.parentOffset, null, "\ufffc");
  const m = /(?:^|[\s(\[«“"'’/\ufffc])@([^\s@\ufffc][^@\ufffc]{0,40}|)$/u.exec(before);
  return m ? { from: $from.pos - m[1].length - 1, to: $from.pos, query: m[1] } : null;
}

/** Where these words stand now: at `from`, as they did, else the last of them (null: nowhere). */
export function wordsAt(doc: PMNode, words: string, from: number): { from: number; to: number } | null {
  const is = (at: number) => at + words.length <= doc.content.size && doc.textBetween(at, at + words.length, "\n", "\ufffc") === words && doc.resolve(at).sameParent(doc.resolve(at + words.length));
  if (is(from)) return { from, to: from + words.length };
  let at = -1;
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true;
    const i = n.textBetween(0, n.content.size, undefined, "\ufffc").lastIndexOf(words);
    if (i >= 0 && is(pos + 1 + i)) at = pos + 1 + i;
    return false;
  });
  return at < 0 ? null : { from: at, to: at + words.length };
}

/** A link to a thing, in place of what was typed for it (`at`) or of what's chosen, a space after it
 * unless one or a sign is there already. Its own Undo step, the words chosen back with it. */
export const insertThing =
  (t: { to: string; name: string }, at?: { from: number; to: number }): Command =>
  (state, dispatch) => {
    const { from, to } = at ?? state.selection, $from = state.doc.resolve(from);
    if (!address(t.to) || !$from.parent.inlineContent || !$from.sameParent(state.doc.resolve(to))) return false;
    if (dispatch) {
      const next = state.doc.resolve(to).nodeAfter, space = !next || !next.isText || !/^[\s.,;:!?…)\]»”"'’]/u.test(next.text as string);
      const marks = $from.marks().filter((m) => m.type !== M.link);
      const tr = closeHistory(state.tr).replaceWith(from, to, [N.thing.create({ to: t.to, name: t.name }, null, marks), ...(space ? [schema.text(" ", marks)] : [])]);
      dispatch(tr.setSelection(TextSelection.create(tr.doc, from + 1 + (space ? 1 : 0))).scrollIntoView());
    }
    return true;
  };

/** A list of the notes of a kind or a board, under the caret's line or on an empty one. */
export const insertList = (l: Partial<ListSettings> & Pick<ListSettings, "of">, at?: number): Command => {
  const p = listPatch(l);
  return p && LIST_RULES.of(p.of) ? insertBlock(N.list.create(p), at) : () => false;
};
/** A list's settings changed (a sort, a column's width…): its own Undo step. */
export const setListAt =
  (pos: number, patch: Partial<ListSettings>): Command =>
  (state, dispatch) => {
    const n = state.doc.nodeAt(pos), p = listPatch(patch);
    if (!n || n.type !== N.list || !p) return false;
    dispatch?.(closeHistory(state.tr.setNodeMarkup(pos, null, { ...n.attrs, ...p })));
    return true;
  };

/** The caret's line, if it holds nothing but one web link (or a web address): "Show as a card". */
export function linkLine(state: EditorState): { pos: number; href: string } | null {
  const { $from } = state.selection, p = $from.parent;
  if (p.type !== N.paragraph || !p.content.size) return null;
  let href: string | null = null, ok = true;
  p.forEach((c) => {
    const l = c.isText ? M.link.isInSet(c.marks) : undefined;
    if (!c.isText) ok = false;
    else if (!l) {
      if ((c.text ?? "").trim()) ok = false;
    } else if (href === null) href = l.attrs.href as string;
    else if (href !== l.attrs.href) ok = false;
  });
  if (ok && !href) href = safeHref(p.textContent.trim()) && /^https?:/i.test(p.textContent.trim()) ? p.textContent.trim() : null;
  if (!ok || !href) return null;
  const $b = state.doc.resolve($from.before());
  return $b.parent.canReplaceWith($b.index(), $b.index() + 1, N.bookmark) ? { pos: $from.before(), href } : null;
}

/** "Show as a card": the link line at `pos` becomes a bookmark, its title and picture (stored by
 * Rust under its SHA-256 name) fetched only on that click (D9). The line's id goes with it. */
export const toBookmark =
  (pos: number, info: { title?: string; pic?: string | null } = {}): Command =>
  (state, dispatch) => {
    const n = state.doc.nodeAt(pos);
    if (!n || n.type !== N.paragraph) return false;
    const line = linkLine(state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos + 1))));
    if (!line || line.pos !== pos) return false;
    const pic = info.pic && STORED_NAME.test(info.pic) ? info.pic : null;
    const card = N.bookmark.create({ id: n.attrs.id, href: line.href, title: (info.title ?? "").slice(0, 300), pic });
    if (dispatch) {
      const tr = state.tr.replaceWith(pos, pos + n.nodeSize, card);
      dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView());
    }
    return true;
  };

/** "Show as a link": the card at `pos` back to a line holding its link. */
export const fromBookmark =
  (pos: number): Command =>
  (state, dispatch) => {
    const n = state.doc.nodeAt(pos);
    if (!n || n.type !== N.bookmark) return false;
    const words = String(n.attrs.title || n.attrs.href);
    const line = N.paragraph.create({ id: n.attrs.id }, schema.text(words, [M.link.create({ href: n.attrs.href })]));
    if (dispatch) {
      const tr = state.tr.replaceWith(pos, pos + n.nodeSize, line);
      dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1 + words.length)).scrollIntoView());
    }
    return true;
  };

/** Alt+Enter in the note's "+ Add" once a page exists (D13): the words go at the end of the
 * writing, under an "Added" heading for that day (made if the last heading isn't today's). One
 * Undo step of its own, made through the open editor. A page that is one empty line is replaced. */
export function appendAdded(state: EditorState, text: string, date: Date = new Date()): Transaction {
  const key = dayKey(date), doc = state.doc;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l, i, all) => l || (i > 0 && i < all.length - 1));
  const paras = (lines.length ? lines : [""]).map((l) => N.paragraph.create(null, l ? schema.text(l) : null));
  let last: PMNode | null = null;
  doc.forEach((n) => {
    if (n.type === N.heading) last = n;
  });
  const today = (last as PMNode | null)?.attrs.added === key;
  const head = N.heading.create({ level: 3, added: key }, schema.text(setup.t("Added · {date}", { date: dayWords(date) })));
  const blocks = today ? paras : [head, ...paras];
  const tr = closeHistory(state.tr);
  const only = doc.childCount === 1 && doc.firstChild?.type === N.paragraph && !doc.firstChild.content.size;
  if (only) return tr.replaceWith(0, doc.content.size, blocks);
  // Before the empty lines that end the page, so the writing doesn't grow a gap.
  let at = doc.content.size;
  for (let i = doc.childCount - 1; i > 0; i--) {
    const n = doc.child(i);
    if (n.type !== N.paragraph || n.content.size) break;
    at -= n.nodeSize;
  }
  return tr.insert(at, blocks);
}
