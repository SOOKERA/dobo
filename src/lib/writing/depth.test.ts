// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How deep a page goes (depth.ts): never deeper than Rust can read again.
import { describe, expect, it } from "vitest";
import { Fragment, Slice, type Node as PMNode } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";
import { DEEPEST, shallow } from "./depth";
import { toJSON } from "./json";
import { sinkItem } from "./lists";
import { split } from "./keys";
import { N, schema } from "./schema";
import { Ed, badIds, words } from "./testEditor";

const p = (text: string) => N.paragraph.create(null, text ? schema.text(text) : null);
/** A list `levels` deep, a line at each level. */
const nested = (levels: number, list = N.bulletList): PMNode => {
  let inner: PMNode | null = null;
  for (let i = levels; i > 0; i--) inner = list.create(null, (list === N.tickList ? N.tickItem : N.listItem).create(null, inner ? [p(`line ${i}`), inner] : [p(`line ${i}`)]));
  return inner as PMNode;
};
/** How many levels of JSON a page is (Rust reads 128). */
const levels = (v: unknown): number => (v && typeof v === "object" ? 1 + Math.max(0, ...Object.values(v).map(levels)) : 0);
const deepest = (d: PMNode) => {
  let most = 0;
  d.descendants((n, pos) => void (n.isInline || (most = Math.max(most, d.resolve(pos).depth + 1))));
  return most;
};
const empty = () => new Ed({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "a" } }] });

describe("how deep a page goes", () => {
  it("Tab on line after line stops at the twentieth level, and the page can still be saved", () => {
    const ed = new Ed({ format: 1, type: "doc", content: [{ type: "bulletList", attrs: { id: "l" }, content: [{ type: "listItem", content: [{ type: "paragraph", attrs: { id: "a" }, content: [{ type: "text", text: "x" }] }] }] }] });
    ed.dispatch(ed.state.tr.setSelection(TextSelection.atEnd(ed.doc)));
    for (let i = 0; i < 45; i++) {
      ed.run(split);
      ed.type(`${i}`);
      ed.run(sinkItem);
    }
    expect(deepest(ed.doc)).toBe(DEEPEST);
    expect(levels(toJSON(ed.doc))).toBeLessThan(100);
    expect(words(ed.doc)).toContain("44");
    // (Still written on, at the bottom of it.)
    ed.type(" more");
    expect(words(ed.doc)).toContain("44 more");
  });

  it("what is pasted deeper keeps every word, in order, brought up", () => {
    for (const list of [N.bulletList, N.orderedList, N.tickList]) {
      const ed = empty();
      const deep = Fragment.from([p("before"), nested(60, list), p("after")]);
      ed.dispatch(ed.state.tr.replaceSelection(shallow(new Slice(deep, 0, 0), ed.state.selection.$from.depth)));
      expect(words(ed.doc)).toBe(`before${Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join("")}after`);
      expect(deepest(ed.doc)).toBeLessThanOrEqual(DEEPEST);
      ed.doc.check();
      expect(badIds(ed.doc)).toBe(0);
    }
  });

  it("quotes in quotes, a list at the bottom of them, into a line already deep", () => {
    let quote: PMNode = nested(3);
    for (let i = 0; i < 70; i++) quote = N.blockquote.create(null, i % 9 ? quote : [p(`q${i}`), quote]);
    const all = words(schema.topNodeType.create(null, quote));
    const ed = empty();
    ed.dispatch(ed.state.tr.replaceSelection(shallow(Slice.maxOpen(Fragment.from(quote)), ed.state.selection.$from.depth)));
    expect(words(ed.doc)).toBe(all);
    expect(deepest(ed.doc)).toBeLessThanOrEqual(DEEPEST);
    ed.doc.check();
    // At the bottom of a list that is as deep as one goes: the same words, there.
    const low = new Ed(toJSON(schema.topNodeType.create(null, nested(20))));
    low.dispatch(low.state.tr.setSelection(TextSelection.atEnd(low.doc)));
    const was = words(low.doc);
    low.dispatch(low.state.tr.replaceSelection(shallow(new Slice(Fragment.from(nested(5)), 0, 0), low.state.selection.$from.depth)));
    expect(words(low.doc)).toBe(`${was}line 1line 2line 3line 4line 5`);
    expect(deepest(low.doc)).toBeLessThanOrEqual(DEEPEST);
  });

  it("a page already deeper opens as it is and takes words, but goes no deeper", () => {
    const ed = new Ed(toJSON(schema.topNodeType.create(null, nested(28))));
    const was = deepest(ed.doc);
    expect(was).toBeGreaterThan(DEEPEST);
    ed.dispatch(ed.state.tr.setSelection(TextSelection.atEnd(ed.doc)));
    ed.type("!");
    ed.run(split);
    ed.type("next");
    expect(words(ed.doc)).toContain("line 28!next");
    ed.run(sinkItem);
    expect(deepest(ed.doc)).toBe(was);
  });

  it("what isn't too deep is pasted as it is", () => {
    const s = new Slice(Fragment.from([nested(19), p("x")]), 0, 0);
    expect(shallow(s, 1)).toBe(s);
  });
});
