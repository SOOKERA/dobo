// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The two pieces that show something kept elsewhere (pieces.ts): links to pages and boards, lists.
import { afterEach, describe, expect, it } from "vitest";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { undo } from "prosemirror-history";
import { fromJSON, toJSON } from "./json";
import { N } from "./schema";
import { render, textOf, firstWords, firstPart } from "./render";
import { configureWriting, setup, type ThingLook } from "./setup";
import { listHeight, listSettings, withList } from "./pieces";
import { atQuery, insertList, insertThing, setListAt } from "./insert";
import { takeTick } from "./lists";
import { split } from "./keys";
import { noPaths } from "./paste";
import { carriedBy, carry } from "./carried";
import { piecesPage, DUNE, WEBSITE, BOOK, RATING } from "./testPages";
import { Ed, find } from "./testEditor";
import type { NodeJSON, PageDoc } from "./types";

const page = (...content: NodeJSON[]): PageDoc => ({ format: 1, type: "doc", content });
const line = (id: string, ...content: (NodeJSON | string)[]): NodeJSON => ({ type: "paragraph", attrs: { id }, content: content.map((c) => (typeof c === "string" ? { type: "text", text: c } : c)) });
const thing = (to: string, name: string): NodeJSON => ({ type: "thing", attrs: { to, name } });
const at = (ed: Ed, pos: number) => ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, pos)));
const known = (all: Record<string, ThingLook>) => configureWriting({ thing: (to) => all[to] ?? null });

afterEach(() => configureWriting({ thing: () => null, listNow: () => null, listTable: null, drawList: null }));

describe("links and lists, as saved", () => {
  it("come back byte for byte, a newer Dobo's among them kept whole", () => {
    const s = JSON.stringify(piecesPage()), doc = fromJSON(JSON.parse(s));
    doc.check();
    expect(JSON.stringify(toJSON(doc))).toBe(s);
    const kinds: Record<string, number> = {};
    doc.descendants((n) => (kinds[n.type.name] = (kinds[n.type.name] ?? 0) + 1) > 0);
    expect([kinds.thing, kinds.list, kinds.unknownInline, kinds.unknownBlock]).toEqual([10, 4, 1, 2]);
  });

  it("what can't be read is never read as ours", () => {
    for (const attrs of [{}, { to: "" }, { to: DUNE.toUpperCase() }, { to: DUNE + "0" }, { to: DUNE, name: 4 }, { name: "Dune" }])
      expect(fromJSON(page(line("a", { type: "thing", attrs }))).firstChild?.firstChild?.type, JSON.stringify(attrs)).toBe(N.unknownInline);
    for (const attrs of [{}, { of: {} }, { of: { kind: "book" } }, { of: { kind: BOOK, board: WEBSITE } }, { of: { kind: BOOK }, foot: { [RATING]: "median" } }, { of: { kind: BOOK }, sort: [{ by: "price" }] }])
      expect(fromJSON(page({ type: "list", attrs: { id: "l", ...attrs } })).firstChild?.type, JSON.stringify(attrs)).toBe(N.unknownBlock);
    // (each where it belongs: a link is a part of a line, a list is a block)
    expect(fromJSON(page(thing(DUNE, "Dune"))).firstChild?.type).toBe(N.unknownBlock);
    expect(fromJSON(page(line("a", { type: "list", attrs: { id: "l", of: { kind: BOOK } } }))).firstChild?.firstChild?.type).toBe(N.unknownInline);
  });

  it("a link is saved with the name its thing has now, and only then", () => {
    const doc = fromJSON(page(line("a", thing(DUNE, "Dune"))));
    known({ [DUNE]: { name: "Dune, again", sign: "note" } });
    expect(toJSON(doc).content[0].content?.[0]).toEqual(thing(DUNE, "Dune, again"));
    known({ [DUNE]: { name: "  ", sign: "note" } });
    expect(toJSON(doc).content[0].content?.[0]).toEqual(thing(DUNE, "Dune"));
    known({});
    expect(toJSON(doc).content[0].content?.[0]).toEqual(thing(DUNE, "Dune"));
  });
});

describe("links and lists, as drawn", () => {
  it("a link shows its thing's name and sign now; gone, the last name as plain words", () => {
    const doc = page(line("a", "like ", thing(DUNE, "Dune")));
    expect(render(doc)).toContain(`<span class="thing" data-to="${DUNE}" data-gone="" contenteditable="false">Dune</span>`);
    known({ [DUNE]: { name: "The <Left> Hand", sign: "book", colour: "#c84" } });
    const html = render(doc);
    expect(html).toContain('data-sign="book" style="--sign: #c84;"');
    expect(html).toContain("</span>The</span> &lt;Left&gt; Hand</span>");
    expect(html).toContain('role="link"');
    expect(textOf(doc)).toBe("like The <Left> Hand");
    expect(firstWords(doc)).toBe("like The <Left> Hand");
    known({ [DUNE]: { name: "Dune", sign: "note", away: "trash" } });
    expect(render(doc)).toContain('data-away="trash"');
  });

  it("a list keeps the place it will take, from how many it shows now", () => {
    const l = listSettings({ id: "l", of: { kind: BOOK } });
    expect([1, 8, 25].map((n) => listHeight(l, n))).toEqual([170, 492, 1274]);
    expect(listHeight(l, 1000)).toBe(listHeight(l, 25) + 46);
    configureWriting({ listNow: () => ({ name: "Books", rows: 8 }) });
    const html = render(page({ type: "list", attrs: { id: "l", of: { kind: BOOK } } }));
    expect(html).toContain("height: 492px;");
    expect(html).toContain('aria-label="Books"');
    expect(html).not.toContain("list-name"); // (a name of its own only: the page has its title)
  });

  it("a list counts in a long page's first part", () => {
    configureWriting({ listNow: () => ({ name: "Books", rows: 1000 }) });
    const lines = Array.from({ length: 80 }, (_, i) => line("p" + i, "words"));
    expect(firstPart(page(...lines), 900)).toBeGreaterThan(5);
    expect(firstPart(page({ type: "list", attrs: { id: "l", of: { kind: BOOK } } }, ...lines), 900)).toBe(1);
  });

  it("as text, a list is its table once it has one, else its name", () => {
    const doc = page({ type: "list", attrs: { id: "l", of: { kind: BOOK }, name: "Books" } });
    expect(textOf(doc)).toBe("Books");
    configureWriting({ listTable: () => [["Title", "Note"], ["Dune", "a | b\nc"]] });
    expect(textOf(doc)).toBe("| Title | Note |\n| --- | --- |\n| Dune | a \\| b c |");
  });
});

describe("links and lists, put in", () => {
  it("@ and a name: at a word's start, spaces kept, never in an address", () => {
    const q = (words: string) => {
      const ed = new Ed(page(line("a", words)));
      at(ed, ed.doc.content.size - 1);
      return atQuery(ed.state);
    };
    expect(q("see @")).toEqual({ from: 5, to: 6, query: "" });
    expect(q("@the left")).toEqual({ from: 1, to: 10, query: "the left" });
    expect(q("« @œu")?.query).toBe("œu");
    expect(q("l’@élève")?.query).toBe("élève");
    for (const no of ["ana@example", "see @ x", "@a@b@", "no at"]) expect(q(no), no).toBeNull();
  });

  it("a link takes the place of what was typed, a space after it, in one Undo", () => {
    const ed = new Ed(page(line("a", "in @Pho")));
    at(ed, 8);
    const q = atQuery(ed.state)!;
    expect(ed.run(insertThing({ to: WEBSITE, name: "Photos" }, q))).toBe(true);
    ed.type("now");
    expect(toJSON(ed.doc).content[0].content).toEqual([{ type: "text", text: "in " }, thing(WEBSITE, "Photos"), { type: "text", text: " now" }]);
    undo(ed.state, ed.dispatch);
    undo(ed.state, ed.dispatch);
    expect(ed.doc.textContent).toBe("in @Pho");
    expect(ed.run(insertThing({ to: "nowhere", name: "x" }))).toBe(false);
    // (before a sign, no space)
    const two = new Ed(page(line("a", "in @Pho.")));
    at(two, 8);
    two.run(insertThing({ to: WEBSITE, name: "Photos" }, atQuery(two.state)!));
    expect(two.doc.textContent).toBe("in Photos.");
  });

  it("Enter never takes a link or a list that is chosen out of the page", () => {
    const ed = new Ed(piecesPage()), count = () => {
      let n = 0;
      ed.doc.descendants((x) => ((n += x.type === N.thing || x.type === N.list ? 1 : 0), true));
      return n;
    };
    const was = count();
    for (const type of [N.thing, N.list]) {
      ed.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.doc, find(ed.doc, (n) => n.type === type))));
      ed.run(split);
      expect(count(), type.name).toBe(was);
    }
  });

  it("a list's settings change in one Undo, the rest kept, and only to what can be read back", () => {
    const ed = new Ed(page({ type: "list", attrs: { id: "l", of: { kind: BOOK }, rows: 25 } }, line("a")));
    expect(ed.run(setListAt(0, { sort: [{ by: RATING, down: true }] }))).toBe(true);
    expect(toJSON(ed.doc).content[0].attrs).toEqual({ id: "l", of: { kind: BOOK }, rows: 25, sort: [{ by: RATING, down: true }] });
    expect(ed.run(setListAt(0, { sort: [{ by: "price" }] }))).toBe(false);
    undo(ed.state, ed.dispatch);
    expect(toJSON(ed.doc).content[0].attrs).toEqual({ id: "l", of: { kind: BOOK }, rows: 25 });
    expect(ed.run(insertList({ of: { kind: "book" } }))).toBe(false);
    // the same on a page no editor has
    const doc = piecesPage(), next = withList(doc, "t11", { name: "Where it stands" })!;
    expect(next.content[5].content?.[2].attrs).toEqual({ id: "t11", of: { board: WEBSITE }, name: "Where it stands" });
    expect(JSON.stringify(doc)).toBe(JSON.stringify(piecesPage()));
    expect(next.content.filter((c, i) => c !== doc.content[i])).toHaveLength(1);
    expect(withList(doc, "nobody", { name: "x" })).toBeNull();
    expect(withList(doc, "t11", { view: "calendar" as never })).toBeNull();
  });

  it("a tick made a task gives the link's name in its words, and what it names", () => {
    const got = takeTick(new Ed(piecesPage()).state, "t06")!;
    expect([got.text, got.thing]).toEqual(["Read Dune again", DUNE]);
  });
});

describe("links and lists, on the clipboard", () => {
  it("a name nobody was given finds nothing", () => {
    const ref = carry({ thing: { to: DUNE, name: "Dune" } });
    expect(carriedBy(ref)?.thing?.to).toBe(DUNE);
    for (const other of [null, "", ref.slice(1), DUNE]) expect(carriedBy(other)).toBeUndefined();
  });
  it("a newer Dobo's piece goes out and comes in without what its links name", () => {
    const raw = { type: "callout", content: [line("a", thing(DUNE, "Dune")), { type: "list", attrs: { of: { kind: BOOK }, name: "Books" } }] };
    const out = JSON.stringify(noPaths(raw));
    expect(out).toContain("Dune");
    expect(out).toContain("Books");
    expect(out).not.toContain(DUNE);
    expect(out).not.toContain(BOOK);
  });
  it("nothing is known of things or lists until the rest of Dobo says so", () => {
    expect([setup.thing(DUNE), setup.drawList, setup.listTable]).toEqual([null, null, null]);
  });
});
