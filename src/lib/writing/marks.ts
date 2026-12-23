// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Bold, italic, underline, a colour, a web link: for the keys (Ctrl+B, I, U, K) and the small bar
// over selected words (B3). What's on where the caret is, so the bar shows it.
import { toggleMark } from "prosemirror-commands";
import type { Command, EditorState } from "prosemirror-state";
import type { Mark, MarkType } from "prosemirror-model";
import { M } from "./schema";
import { safeHref } from "./dom";
import { COLOUR_NAMES, type ColourName } from "./types";

export const toggleBold: Command = toggleMark(M.bold);
export const toggleItalic: Command = toggleMark(M.italic);
export const toggleUnderline: Command = toggleMark(M.underline);

/** Put a mark of this type on the selection (replacing one of the same type), or take it off. */
const setMark =
  (type: MarkType, attrs: Record<string, unknown> | null): Command =>
  (state, dispatch) => {
    const { from, to, empty, $from } = state.selection;
    if (empty) {
      if (!$from.parent.inlineContent) return false;
      const stored = state.storedMarks ?? $from.marks();
      dispatch?.(state.tr.setStoredMarks(attrs ? type.create(attrs).addToSet(stored) : type.removeFromSet(stored)));
      return true;
    }
    let can = false;
    state.doc.nodesBetween(from, to, (n) => {
      if (can) return false;
      can = n.inlineContent && n.type.allowsMarkType(type);
      return !can;
    });
    if (!can) return false;
    if (dispatch) {
      const tr = state.tr;
      for (const r of state.selection.ranges) {
        tr.removeMark(r.$from.pos, r.$to.pos, type);
        if (attrs) tr.addMark(r.$from.pos, r.$to.pos, type.create(attrs));
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

/** One of the 8 colours for the words ("blue") or behind them ("blue-bg"); null takes it off. */
export const setColour = (name: ColourName | null): Command =>
  name && !COLOUR_NAMES.includes(name) ? () => false : setMark(M.colour, name ? { name } : null);

/** A web link on the selected words (Ctrl+K); null takes it off. Only web and mail addresses. */
export const setLink = (href: string | null): Command => {
  const safe = href === null ? null : safeHref(href);
  return href !== null && !safe ? () => false : setMark(M.link, safe ? { href: safe } : null);
};

export interface MarksHere {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  colour: ColourName | null;
  link: string | null;
}

/** What's on the selected words (all of them) or at the caret. */
export function marksAt(state: EditorState): MarksHere {
  const { from, to, empty, $from } = state.selection;
  const all = (pick: (ms: readonly Mark[]) => boolean) => {
    if (empty) return pick(state.storedMarks ?? $from.marks());
    let some = false, every = true;
    state.doc.nodesBetween(from, to, (n) => {
      if (!n.isInline) return true;
      some = true;
      if (!pick(n.marks)) every = false;
      return false;
    });
    return some && every;
  };
  const value = (type: MarkType, key: string) => {
    const ms = empty ? (state.storedMarks ?? $from.marks()) : (state.doc.resolve(from + 1 <= to ? from + 1 : from).marks());
    const m = ms.find((k) => k.type === type);
    return m && all((x) => x.some((k) => k.eq(m))) ? (m.attrs[key] as string) : null;
  };
  return {
    bold: all((ms) => M.bold.isInSet(ms) !== undefined),
    italic: all((ms) => M.italic.isInSet(ms) !== undefined),
    underline: all((ms) => M.underline.isInSet(ms) !== undefined),
    colour: value(M.colour, "name") as ColourName | null,
    link: value(M.link, "href"),
  };
}
