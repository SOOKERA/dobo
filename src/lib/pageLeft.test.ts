// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What only one page holds (pageLeft.ts): what an Undo keeps aside, what "Put it back in the page" brings.
import { describe, expect, it } from "vitest";
import { onlyIn, withKept } from "./pageLeft";
import type { NodeJSON, PageDoc } from "./writing/types";

const p = (text: string, id = text): NodeJSON => ({ type: "paragraph", attrs: { id }, ...(text ? { content: [{ type: "text", text }] } : {}) });
const tick = (text: string, done = false): NodeJSON => ({ type: "tickItem", attrs: { id: text, done }, content: [p(text, `${text}-p`)] });
const list = (...content: NodeJSON[]): NodeJSON => ({ type: "tickList", attrs: { id: "l" }, content });
const doc = (...content: NodeJSON[]): PageDoc => ({ format: 1, type: "doc", content });

describe("what only one page holds", () => {
  it("the lines neither of the others has, and nothing else", () => {
    expect(onlyIn(doc(p("one"), p("two"), p("three")), [doc(p("one")), doc(p("three"))])).toEqual([p("two")]);
    expect(onlyIn(doc(p("one"), p("")), [doc(p("one"))])).toEqual([]);
  });
  it("a line moved, ticked, folded or made bold is the same one", () => {
    const bold: NodeJSON = { type: "paragraph", attrs: { id: "x" }, content: [{ type: "text", text: "o", marks: [{ type: "bold" }] }, { type: "text", text: "ne" }] };
    expect(onlyIn(doc(list(tick("a", true)), bold), [doc(p("one"), list(tick("a")))])).toEqual([]);
  });
  it("of a list, only the lines", () => {
    expect(onlyIn(doc(list(tick("a"), tick("b"))), [doc(list(tick("a")))])).toEqual([list(tick("b"))]);
  });
  it("the same line twice, there once: one of them", () => {
    expect(onlyIn(doc(p("milk", "1"), p("milk", "2")), [doc(p("milk", "1"))])).toHaveLength(1);
  });
  it("a picture and a link to a thing count as words do", () => {
    const pic: NodeJSON = { type: "picture", attrs: { id: "q", pic: "abc.png", w: 10, h: 10 } };
    const thing: NodeJSON = { type: "paragraph", attrs: { id: "t" }, content: [{ type: "thing", attrs: { to: "note:1", name: "Plan" } }] };
    expect(onlyIn(doc(pic, thing), [doc(p("one"))])).toEqual([pic, thing]);
    expect(onlyIn(doc(pic, thing), [doc(thing, { ...pic, attrs: { ...pic.attrs, id: "z" } })])).toEqual([]);
  });
});

describe("put back in the page", () => {
  it("what it doesn't have, at its end, under ids of their own", () => {
    const now = withKept(doc(p("one"), p("")), doc(p("one"), p("two")));
    expect(now?.content.map((b) => b.content?.[0]?.text)).toEqual(["one", "two"]);
    expect(now?.content[1].attrs?.id).not.toBe("two");
  });
  it("nothing when it has it all", () => expect(withKept(doc(p("one")), doc(p("one", "other")))).toBeNull());
});
