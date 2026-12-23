// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What was typed before a page's editor was there (lib/typedAhead), typed into it as it would have been:
// letter by letter, so "- " makes a list and "@" opens its names, its keys and what was pasted in their
// turn. Into a page whose view has gone, the same without a screen.
import { Selection, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { textSlice } from "./paste";
import { N } from "./schema";
import { insertPicture, type PictureAttrs } from "./insert";

export interface TypedKey {
  key: string;
  shift?: boolean;
  ctrl?: boolean;
}
export interface Pasted {
  text: string;
  html: string;
  files: File[];
}
/** One thing done at the keyboard, in its order. (A new line is in the text.) */
export type Typed = { text: string } | { key: TypedKey } | { paste: Pasted };

type Into = Pick<EditorView, "state" | "dispatch" | "someProp">;

/** Types `steps` where the caret is. `press`, `paste`: a key (whether the writing took it), and what was
 * pasted, given to it. */
export function typeIn(v: Into, steps: readonly Typed[], o: { press(k: TypedKey): boolean; paste(p: Pasted): void }): void {
  for (const s of steps) {
    if ("key" in s) {
      if (!o.press(s.key) && s.key.key === "Backspace") rub(v);
    }
    else if ("paste" in s) o.paste(s.paste);
    else
      for (const ch of s.text.replace(/\r\n?/g, "\n")) {
        if (ch === "\n") o.press({ key: "Enter" });
        else letter(v, ch);
      }
  }
}
/** Backspace in the middle of words is the browser's own, which takes no key made by hand. */
function rub(v: Into) {
  const { from, to, $from } = v.state.selection;
  if (from !== to) return v.dispatch(v.state.tr.deleteSelection());
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  if (before) v.dispatch(v.state.tr.delete(from - [...before].at(-1)!.length, from));
}
function letter(v: Into, ch: string) {
  const { from, to } = v.state.selection;
  const plain = () => v.state.tr.insertText(ch, from, to).scrollIntoView();
  if (!v.someProp("handleTextInput", (f) => f(v as EditorView, from, to, ch, plain))) v.dispatch(plain());
}

/** The caret after the last words: never on a picture or a list that ends the page (typing would take its
 * place), nor in what a folded toggle hides. Null: no words to be after. */
export function afterLastWords(state: EditorState): Transaction | null {
  let from = state.doc.content.size;
  for (let i = 0; i < 50; i++) {
    const at = Selection.findFrom(state.doc.resolve(from), -1, true);
    if (!(at instanceof TextSelection)) return null;
    const $p = at.$head;
    let hidden = -1;
    for (let d = 1; d < $p.depth; d++) if ($p.node(d).type === N.toggle && $p.node(d).attrs.open === false && $p.index(d) > 0) { hidden = $p.posAtIndex(1, d); break; }
    if (hidden < 0) return state.tr.setSelection(at).setMeta("addToHistory", false);
    from = hidden;
  }
  return null;
}

/** `steps` typed at the end of a page no view shows. `pics`: its pasted pictures, as Dobo keeps them. */
export function typedOnto(state: EditorState, steps: readonly Typed[], pics: ReadonlyMap<File, PictureAttrs> = new Map()): EditorState {
  const v = {
    state,
    composing: false,
    editable: true,
    dispatch: (tr: Transaction) => void (v.state = v.state.apply(tr)),
    // (No lines without a screen: the ends of its words.)
    endOfTextblock: (way: string) => {
      const { $head: at } = v.state.selection;
      return way === "backward" || way === "left" ? !at.parentOffset : way === "forward" || way === "right" ? at.parentOffset === at.parent.content.size : true;
    },
    someProp: (name: string, f: (p: unknown) => unknown) => {
      for (const p of v.state.plugins) {
        const prop = (p.props as Record<string, unknown>)[name];
        const got = typeof prop === "function" ? f(prop.bind(p)) : undefined;
        if (got) return got;
      }
      return undefined;
    },
  };
  const into = v as unknown as EditorView;
  const end = afterLastWords(state);
  if (end) v.dispatch(end);
  typeIn(into, steps, {
    press: (k) => {
      const e = { key: k.key, code: "", keyCode: 0, shiftKey: !!k.shift, ctrlKey: !!k.ctrl, altKey: false, metaKey: false } as KeyboardEvent;
      return !!into.someProp("handleKeyDown", (f) => f(into, e));
    },
    paste: (p) => {
      if (p.text) v.dispatch(v.state.tr.replaceSelection(textSlice(p.text)));
      else for (const f of p.files) {
        const pic = pics.get(f);
        if (pic) insertPicture(pic)(v.state, v.dispatch);
      }
    },
  });
  return v.state;
}
