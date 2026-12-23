// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The open page drawn as it was changed elsewhere (components/page/swap.ts): exactly that page, the
// caret with its words, the editor's own Undo still taking back what was typed there.
import { describe, expect, it } from "vitest";
import { undo, undoDepth } from "prosemirror-history";
import { TextSelection, type EditorState } from "prosemirror-state";
import { swapTo } from "../components/page/swap";
import { makeState, toJSON } from "./writing/editor";

const p = (id: string, text: string) => ({ type: "paragraph", attrs: { id }, ...(text ? { content: [{ type: "text", text }] } : {}) });
const tick = (id: string, text: string, checked: boolean) => ({ type: "tickList", attrs: { id }, content: [{ type: "tickItem", attrs: { id: `${id}i`, checked }, content: [p(`${id}p`, text)] }] });
const page = (...content: object[]) => ({ format: 1, type: "doc", content });
const type = (s: EditorState, at: number, text: string) => s.apply(s.tr.setSelection(TextSelection.create(s.doc, at)).insertText(text));
const back = (s: EditorState) => {
  let out = s;
  undo(s, (tr) => (out = s.apply(tr)));
  return out;
};

describe("the open page, changed elsewhere", () => {
  it("a line added at its end: the caret stays, Undo takes back what was typed, not the line", () => {
    const s = type(makeState(page(p("a1", "One"), p("a2", "Two"))), 4, " more");
    const now = toJSON(s.doc);
    const to = makeState({ ...now, content: [...now.content, p("a3", "Sent here")] }).doc;
    const got = s.apply(swapTo(s, to)!);
    expect(got.doc.eq(to)).toBe(true);
    expect([got.selection.from, undoDepth(got)]).toEqual([9, 1]);
    const undone = back(got);
    expect(undone.doc.textBetween(0, undone.doc.content.size, "|")).toBe("One|Two|Sent here");
  });
  it("a tick ticked on the Wall, before the caret", () => {
    const s = type(makeState(page(tick("b1", "Glue", false), p("b2", "Words"))), 16, "!");
    const now = JSON.parse(JSON.stringify(toJSON(s.doc)));
    now.content[0].content[0].attrs.checked = true;
    const got = s.apply(swapTo(s, makeState(now).doc)!);
    expect(got.doc.firstChild!.firstChild!.attrs.checked).toBe(true);
    expect(got.selection.from).toBe(s.selection.from);
  });
  it("from any page to any other: that very page, or a page made anew", () => {
    let seed = 7;
    const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let swapped = 0;
    const any = () => page(...Array.from({ length: 1 + r(5) }, (_, i) => (r(3) ? p(`p${r(6)}x${i}`, "aab aaa b ".slice(0, r(10))) : tick(`t${r(4)}x${i}`, "aaaa".slice(0, 1 + r(4)), !r(2)))));
    for (let i = 0; i < 2000; i++) {
      const s = type(makeState(any()), 1, "");
      const to = makeState(any()).doc;
      const tr = swapTo(s, to);
      if (!tr) continue;
      swapped++;
      expect(tr.doc.eq(to)).toBe(true);
    }
    expect(swapped).toBeGreaterThan(1500);
  });
});
