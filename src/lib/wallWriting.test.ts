// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note's writing on a Wall, its plain parts (wallWriting.ts): what is drawn is the beginning of the
// page, enough to fill the note and no more; a tick clicked changes that tick alone; a note pulled a
// little goes back; the view comes closer to the words pressed.
import { describe, expect, it } from "vitest";
import { PULL_BACK, PULL_MAX, WRITING_MIN, WRITE_ZOOM, clicked, closer, fitting, follows, pulledBy, pulledTo, sameCamera } from "./wallWriting";
import { toStage } from "./wallGeo";
import { kindsPage, longPage } from "./writing/testPages";
import { render, textOf } from "./writing";
import type { NodeJSON, PageDoc } from "./writing/types";

const p = (id: string, text: string): NodeJSON => ({ type: "paragraph", attrs: { id }, content: [{ type: "text", text }] });
/** Its toggles all unfolded. */
const unfolded = (d: PageDoc): PageDoc => JSON.parse(JSON.stringify(d).replaceAll('"open":false', '"open":true')) as PageDoc;
const doc = (...content: NodeJSON[]): PageDoc => ({ format: 1, type: "doc", content }) as PageDoc;

describe("only what fits is drawn", () => {
  it("a short page whole, the very same", () => {
    const d = doc(p("a", "One line"), p("b", "Another"));
    expect(fitting(d, 300, 400)).toEqual({ doc: d, cut: false });
    expect(fitting(d, 300, 400).doc).toBe(d);
    const k = unfolded(kindsPage());
    expect(fitting(k, 600, 5000).doc).toEqual(k);
  });
  it("a long one: its beginning, as the whole page draws it, and far less of it", () => {
    const d = unfolded(longPage(7, 6000));
    const f = fitting(d, 360, 600);
    expect(f.cut).toBe(true);
    const all = render(d);
    const some = render(f.doc);
    expect(some.length).toBeLessThan(all.length / 4);
    // (Up to the block it stops in, letter for letter.)
    const last = f.doc.content.length - 1;
    expect(f.doc.content.slice(0, last)).toEqual(d.content.slice(0, last));
    expect(textOf(d).startsWith(textOf(f.doc).slice(0, 200))).toBe(true);
  });
  it("a list of five hundred lines and one endless line are cut inside", () => {
    const li = (i: number): NodeJSON => ({ type: "listItem", attrs: { id: `i${i}` }, content: [p(`p${i}`, `Line ${i}`)] });
    const list = doc({ type: "bulletList", attrs: { id: "l" }, content: Array.from({ length: 500 }, (_, i) => li(i)) });
    const f = fitting(list, 300, 400);
    const n = f.doc.content[0].content!.length;
    expect(f.cut).toBe(true);
    expect(n).toBeGreaterThan(400 / 28);
    expect(n).toBeLessThan(40);
    const one = fitting(doc(p("a", "word ".repeat(20000))), 300, 400);
    expect(one.cut).toBe(true);
    expect(textOf(one.doc).length).toBeLessThan(4000);
    // (Enough even for the thinnest letters: "i" is about 4 px wide.)
    expect(textOf(one.doc).length).toBeGreaterThan((400 / 26) * (300 / 4));
  });
  it("a folded toggle: its first line alone, as it shows", () => {
    const d = doc({ type: "toggle", attrs: { id: "t", open: false }, content: [p("a", "Head"), p("b", "Under")] }, p("c", "After"));
    const f = fitting(d, 300, 400);
    expect(f.cut).toBe(false);
    expect(f.doc.content.map((n) => textOf(doc(n)))).toEqual(["Head", "After"]);
  });
  it("a page with odd pieces is left to the drawing", () => {
    const d = { format: 1, type: "doc", content: [null, { type: "poem", x: 1 }, p("a", "b")] } as unknown as PageDoc;
    expect(fitting(d, 300, 300).doc).toEqual(d);
  });
});

describe("a click in it", () => {
  const tick = (id: string, checked: boolean, ...more: NodeJSON[]): NodeJSON => ({ type: "tickItem", attrs: { id, checked }, content: [p(`${id}p`, id), ...more] });
  const d = doc(p("a", "x"), { type: "tickList", attrs: { id: "l" }, content: [tick("one", false), tick("two", true, { type: "tickList", attrs: { id: "m" }, content: [tick("in", false)] })] }, { type: "toggle", attrs: { id: "t", open: true }, content: [p("q", "Head"), p("r", "Under")] });
  it("ticks that tick alone, and back", () => {
    const once = clicked(d, "in", "tick")!;
    expect(JSON.stringify(once)).toBe(JSON.stringify(d).replace('"id":"in","checked":false', '"id":"in","checked":true'));
    expect(once.content[0]).toBe(d.content[0]);
    expect(clicked(once, "in", "tick")).toEqual(d);
    expect(clicked(d, "two", "tick")!.content[1].content![1].attrs!.checked).toBe(false);
  });
  it("folds and unfolds a toggle; nothing for what isn't there", () => {
    const shut = clicked(d, "t", "toggle")!;
    expect(shut.content[2].attrs!.open).toBe(false);
    expect(clicked(shut, "t", "toggle")!.content[2].attrs!.open).toBe(true);
    expect(clicked(d, "nope", "tick")).toBeNull();
    expect(clicked(d, "one", "toggle")).toBeNull();
  });
});

describe("a note pulled longer", () => {
  it("a little past its lines goes back to them; then at least two lines of writing", () => {
    expect(pulledTo(200, 200)).toBe(0);
    expect(pulledTo(200 + PULL_BACK - 1, 200)).toBe(0);
    expect(pulledTo(200 + PULL_BACK, 200)).toBe(200 + WRITING_MIN);
    expect(pulledTo(633.4, 200)).toBe(633);
    expect(pulledTo(1e6, 200)).toBe(PULL_MAX);
  });
  it("by the keys: from its lines straight to room for words, and back", () => {
    const first = pulledBy(200, 10, 200);
    expect(first).toBe(200 + WRITING_MIN);
    expect(pulledTo(first, 200)).toBe(first);
    expect(pulledBy(first, 10, 200)).toBe(first + 10);
    expect(pulledBy(first, -10, 200)).toBe(200);
    expect(pulledTo(pulledBy(first, -10, 200), 200)).toBe(0);
  });
});

describe("close enough to write", () => {
  const stage = { w: 1200, h: 700 };
  const room = { top: 64, bottom: 80 };
  it("stays where the words read", () => {
    expect(closer({ x: 0, y: 0, zoom: WRITE_ZOOM }, { x: 10, y: 10 }, { x: 0, y: 0, w: 300, h: 400 }, stage, room)).toBeNull();
  });
  it("comes to 100 %, the words pressed under the pointer when the note fits there", () => {
    const cam = { x: 300, y: 100, zoom: 0.5 };
    const at = { x: 600, y: 350 };
    const box = { x: 500, y: 300, w: 300, h: 400 };
    const to = closer(cam, at, box, stage, room)!;
    expect(to.zoom).toBe(1);
    expect(follows(cam, to, at)).toEqual(at);
  });
  it("brings the whole note in when it would be cut, its words going with it", () => {
    const cam = { x: 0, y: 0, zoom: 0.4 };
    const box = { x: 2600, y: 100, w: 300, h: 400 };
    const at = toStage(cam, { x: 2700, y: 200 });
    const to = closer(cam, at, box, stage, room)!;
    const a = toStage(to, box);
    expect(a.x).toBeGreaterThanOrEqual(24);
    expect(a.x + box.w).toBeLessThanOrEqual(stage.w - 24);
    expect(a.y).toBeGreaterThanOrEqual(room.top);
    expect(a.y + box.h).toBeLessThanOrEqual(stage.h - room.bottom);
    expect(follows(cam, to, at)).toEqual(toStage(to, { x: 2700, y: 200 }));
  });
  it("knows a view nobody moved", () => {
    expect(sameCamera({ x: 1, y: 2, zoom: 1 }, { x: 1.2, y: 2, zoom: 1 })).toBe(true);
    expect(sameCamera({ x: 1, y: 2, zoom: 1 }, { x: 2, y: 2, zoom: 1 })).toBe(false);
  });
});
