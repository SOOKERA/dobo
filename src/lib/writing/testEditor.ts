// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The editor without a screen: a state, commands dispatched into it, letters typed through the
// typed-start rules the way the view would send them. (vitest has no DOM in the app.)
import type { Node as PMNode } from "prosemirror-model";
import type { Command, EditorState, Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { makeState } from "./editor";
import { N } from "./schema";

export class Ed {
  state: EditorState;
  constructor(json: unknown) {
    this.state = makeState(json);
  }
  dispatch = (tr: Transaction): void => {
    this.state = this.state.apply(tr);
  };
  run(cmd: Command): boolean {
    return cmd(this.state, this.dispatch);
  }
  private get view(): EditorView {
    // (just what the typed-start rules read)
    return { state: this.state, dispatch: this.dispatch, composing: false } as unknown as EditorView;
  }
  /** Letters typed one by one, as the view sends them. */
  type(text: string): void {
    for (const ch of text) {
      const { from, to } = this.state.selection;
      const deflt = () => this.state.tr.insertText(ch, from, to);
      const handled = this.state.plugins.some((p) => p.props.handleTextInput?.call(p, this.view, from, to, ch, deflt));
      if (!handled) this.dispatch(deflt());
    }
  }
  /** A whole string sent at once (a composed word, a pasted-by-keyboard run), as the view sends it. */
  input(text: string): void {
    const { from, to } = this.state.selection;
    const deflt = () => this.state.tr.insertText(text, from, to);
    const handled = this.state.plugins.some((p) => p.props.handleTextInput?.call(p, this.view, from, to, text, deflt));
    if (!handled) this.dispatch(deflt());
  }
  get doc(): PMNode {
    return this.state.doc;
  }
}

/** The words of a document with a sign for each box (so a lost picture counts as a lost word). */
export const SIGN: Record<string, string> = {
  hardBreak: "\n",
  unknownInline: "\u0001",
  unknownBlock: "\u0002",
  picture: "\u0003",
  file: "\u0004",
  bookmark: "\u0005",
  divider: "\u0006",
  list: "\u0007",
};
/** A link to a thing counts as its name between two signs, with the address it names. */
export const thingWords = (n: PMNode): string => `\u0008${n.attrs.to as string}:${n.attrs.name as string}\u0008`;
export function words(d: PMNode): string {
  let o = "";
  d.descendants((x) => {
    if (x.isText) o += x.text;
    else if (x.type === N.thing) o += thingWords(x);
    else if (SIGN[x.type.name]) o += SIGN[x.type.name];
    return true;
  });
  return o;
}
export const between = (d: PMNode, a: number, b: number): string => words(d.cut(a, b));

/** Blocks with no id or the same id twice. */
export function badIds(d: PMNode): number {
  const seen = new Set<unknown>();
  let bad = 0;
  d.descendants((x) => {
    if (x.isInline) return false;
    const raw = x.attrs.raw as { attrs?: { id?: unknown } } | undefined;
    const id = x.type === N.unknownBlock ? raw?.attrs?.id : x.attrs.id;
    if (!id || seen.has(id)) bad++;
    seen.add(id);
    return true;
  });
  return bad;
}

/** Where the first block of this type stands. */
export function find(d: PMNode, pred: (n: PMNode) => boolean): number {
  let at = -1;
  d.descendants((n, pos) => {
    if (at >= 0) return false;
    if (pred(n)) at = pos;
    return at < 0;
  });
  return at;
}
