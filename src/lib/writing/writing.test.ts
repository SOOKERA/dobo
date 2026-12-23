// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { TextSelection, NodeSelection } from "prosemirror-state";
import { undo, redo } from "prosemirror-history";
import { fromJSON, toJSON, isNewer } from "./json";
import { N, M } from "./schema";
import { render, textOf, firstWords, firstPart } from "./render";
import { readsOf } from "../readsOf";
import { hereDeco } from "./editor";
import { configureWriting } from "./setup";
import { toggleList, takeTick, liftItem, sinkItem } from "./lists";
import { setOpen, reveal, toggleToggle } from "./toggles";
import { turnInto, blockKindAt, slashQuery } from "./kinds";
import { setColour, setLink, marksAt, toggleBold } from "./marks";
import { appendAdded, insertPicture, insertFile, setFileAt, linkLine, toBookmark, fromBookmark } from "./insert";
import { textSlice } from "./paste";
import { split, back, del, tickOrFold, keyTable } from "./keys";
import { olStart } from "./schema";
import { safeHref } from "./dom";
import { kindsPage, longPage, newerPage, edgesPage, PIC, FILE } from "./testPages";
import { Ed, badIds, find, words } from "./testEditor";
import type { PageDoc } from "./types";

const para = (text: string, id = "p1") => ({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id }, content: text ? [{ type: "text", text }] : undefined }] });
const at = (ed: Ed, pos: number) => ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, pos)));
const endOf = (ed: Ed, text: string) => {
  let p = -1;
  ed.doc.descendants((n, pos) => {
    if (p < 0 && n.isText && n.text?.includes(text)) p = pos + (n.text?.indexOf(text) ?? 0) + text.length;
    return p < 0;
  });
  if (p < 0) throw new Error("no " + text);
  at(ed, p);
};
const shape = (ed: Ed) => {
  const o: string[] = [];
  const w = (n: import("prosemirror-model").Node, d: number) =>
    n.forEach((c) => {
      if (c.isTextblock) o.push("  ".repeat(d) + c.type.name + (c.type === N.heading ? c.attrs.level : "") + ":" + c.textContent);
      else {
        o.push("  ".repeat(d) + c.type.name + (c.type === N.tickItem ? (c.attrs.checked ? "[x]" : "[ ]") : "") + (c.type === N.toggle ? (c.attrs.open ? "+" : "-") : ""));
        w(c, d + 1);
      }
    });
  w(ed.doc, 0);
  return o.join("\n");
};

describe("the saved form", () => {
  it("reads and writes every kind, byte for byte, unknown pieces and attributes included", () => {
    const page = kindsPage(), s = JSON.stringify(page);
    const doc = fromJSON(JSON.parse(s));
    doc.check();
    expect(JSON.stringify(toJSON(doc))).toBe(s);
    // what this Dobo can't read is kept, and shown
    let unknown = 0;
    doc.descendants((n) => {
      if (n.type === N.unknownBlock || n.type === N.unknownInline) unknown++;
      return true;
    });
    expect(unknown).toBe(3); // the callout, the mention, the item out of its list
    expect(doc.toString()).toContain("unknownMark");
  });

  it("long pages too", () => {
    for (const seed of [1, 2, 3]) {
      const s = JSON.stringify(longPage(seed, 6000));
      expect(JSON.stringify(toJSON(fromJSON(JSON.parse(s))))).toBe(s);
    }
  });

  it("keeps a newer Dobo's pieces byte for byte after an edit elsewhere", () => {
    const ed = new Ed(kindsPage());
    endOf(ed, "The first screen");
    ed.type(" again");
    const out = toJSON(ed.doc), before = kindsPage();
    expect(out.content[0]).toEqual({ ...before.content[0], content: [{ type: "text", text: "The first screen again" }] });
    for (let i = 1; i < before.content.length; i++) expect(JSON.stringify(out.content[i])).toBe(JSON.stringify(before.content[i]));
  });

  it("keeps a newer attribute when the block changes kind, but not the old kind's own", () => {
    const ed = new Ed({ format: 1, type: "doc", content: [{ type: "heading", attrs: { id: "h", level: 2, colour: "blue" }, content: [{ type: "text", text: "x" }] }] });
    at(ed, 1);
    expect(ed.run(turnInto("text"))).toBe(true);
    expect(toJSON(ed.doc).content[0]).toEqual({ type: "paragraph", attrs: { id: "h", colour: "blue" }, content: [{ type: "text", text: "x" }] });
  });

  it("a page's own keys a newer Dobo adds stay, in their order", () => {
    const page = { format: 1, type: "doc", meta: { lang: "fr" }, content: [{ type: "paragraph", attrs: { id: "a" } }] };
    expect(JSON.stringify(toJSON(fromJSON(page)))).toBe(JSON.stringify(page));
  });

  it("a newer page is read only; an odd page opens as one empty line", () => {
    expect(isNewer(newerPage())).toBe(true);
    expect(isNewer({ format: "2" })).toBe(true);
    expect(isNewer(kindsPage())).toBe(false);
    for (const odd of [null, 3, "x", {}, { content: 5 }, { content: [] }, { content: [7, null, "x"] }]) {
      const d = fromJSON(odd);
      d.check();
      expect(d.childCount).toBeGreaterThan(0);
    }
  });

  it("refuses unsafe links and stored names that aren't SHA-256 names", () => {
    const d = fromJSON({
      format: 1,
      type: "doc",
      content: [
        { type: "paragraph", attrs: { id: "a" }, content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
        { type: "picture", attrs: { id: "b", pic: "../../secrets.png" } },
        { type: "file", attrs: { id: "c", file: "C:\\Windows\\x.exe", name: "x" } },
        { type: "bookmark", attrs: { id: "d", href: "file:///C:/x" } },
      ],
    });
    expect(d.child(0).firstChild?.marks[0].type).toBe(M.unknownMark);
    expect([1, 2, 3].map((i) => d.child(i).type.name)).toEqual(["unknownBlock", "unknownBlock", "unknownBlock"]);
    const html = render(toJSON(d));
    // (kept only inside data-raw, escaped: never a link, never a picture's address)
    expect(html).not.toMatch(/href="javascript|src="[^"]*secrets|href="file/);
  });

  it("gives missing ids once, out of Undo; ids are new when a block is split or pasted", () => {
    const ed = new Ed({ format: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "one two" }] }] });
    expect(badIds(ed.doc)).toBe(0);
    expect(undo(ed.state, ed.dispatch)).toBe(false);
    const id = ed.doc.child(0).attrs.id;
    endOf(ed, "one");
    ed.run(split);
    expect(ed.doc.child(0).attrs.id).toBe(id); // the words before the caret keep it
    expect(ed.doc.child(1).attrs.id).not.toBe(id);
    // Enter at the start of written words: an empty line above; the words keep their id
    const id2 = ed.doc.child(1).attrs.id;
    at(ed, ed.doc.child(0).nodeSize + 1);
    ed.run(split);
    expect(ed.doc.child(2).attrs.id).toBe(id2);
    // a copy of a block pasted in: a new id
    const slice = ed.doc.slice(0, ed.doc.child(0).nodeSize);
    ed.dispatch(ed.state.tr.replaceSelection(slice));
    expect(badIds(ed.doc)).toBe(0);
  });
});

describe("typed starts", () => {
  const cases: [string, string][] = [
    ["# ", "heading1:x"],
    ["## ", "heading2:x"],
    ["### ", "heading3:x"],
    ["- ", "bulletList\n  listItem\n    paragraph:x"],
    ["* ", "bulletList\n  listItem\n    paragraph:x"],
    ["1. ", "orderedList\n  listItem\n    paragraph:x"],
    ["[] ", "tickList\n  tickItem[ ]\n    paragraph:x"],
    ["[ ] ", "tickList\n  tickItem[ ]\n    paragraph:x"],
    ["[x] ", "tickList\n  tickItem[x]\n    paragraph:x"],
    ["> ", "blockquote\n  paragraph:x"],
    [">> ", "toggle+\n  paragraph:x"],
  ];
  for (const [typed, want] of cases)
    it(`"${typed}" makes ${want.split("\n")[0]}`, () => {
      const ed = new Ed(para(""));
      ed.type(typed + "x");
      expect(shape(ed)).toBe(want);
      expect(badIds(ed.doc)).toBe(0);
      // Backspace right after the start takes it back
      const ed2 = new Ed(para(""));
      ed2.type(typed);
      ed2.run(back);
      expect(shape(ed2)).toBe("paragraph:" + typed);
    });

  it('"---" on an empty line makes a divider, the caret on the line under it', () => {
    const ed = new Ed(para(""));
    ed.type("---x");
    expect(shape(ed)).toBe("divider\nparagraph:x");
    const ed2 = new Ed(para("words"));
    endOf(ed2, "words");
    ed2.type("---");
    expect(shape(ed2)).toBe("paragraph:words---");
  });

  it('"[x] " on a tick\'s own line ticks it, never a tick inside a tick (the trial\'s guard)', () => {
    const ed = new Ed(para(""));
    ed.type("[] a");
    at(ed, ed.state.selection.$from.start());
    ed.type("[x] ");
    expect(shape(ed)).toBe("tickList\n  tickItem[x]\n    paragraph:a");
  });

  it("# in a list line stays words; # on a toggle's first line makes a toggle heading", () => {
    const ed = new Ed(para(""));
    ed.type("- # a");
    expect(shape(ed)).toBe("bulletList\n  listItem\n    paragraph:# a");
    const t = new Ed(para(""));
    t.type(">> ## a");
    expect(shape(t)).toBe("toggle+\n  heading2:a");
  });

  it("an ordered list starts at the number typed", () => {
    const ed = new Ed(para(""));
    ed.type("4. a");
    expect(ed.doc.child(0).attrs.start).toBe(4);
  });
});

describe("lists", () => {
  const list = () => {
    const ed = new Ed(para(""));
    ed.type("- one");
    ed.run(split);
    ed.type("two");
    return ed;
  };
  it("switch kinds in place: same words, same ids, caret kept", () => {
    const ed = list(), ids = [] as unknown[];
    ed.doc.descendants((n) => (ids.push(n.attrs.id), true));
    const sel = ed.state.selection.from;
    for (const k of ["numbers", "ticks", "bullet"] as const) {
      expect(ed.run(turnInto(k))).toBe(true);
      expect(ed.state.selection.from).toBe(sel);
    }
    const after = [] as unknown[];
    ed.doc.descendants((n) => (after.push(n.attrs.id), true));
    expect(after).toEqual(ids);
    expect(shape(ed)).toBe("bulletList\n  listItem\n    paragraph:one\n  listItem\n    paragraph:two");
    ed.run(turnInto("bullet")); // the same kind again: out of the list
    expect(shape(ed)).toBe("bulletList\n  listItem\n    paragraph:one\nparagraph:two");
  });

  it("Tab and Shift+Tab; a tick inside a bullet leaves as a bullet", () => {
    const ed = list();
    ed.run(sinkItem);
    expect(shape(ed)).toBe("bulletList\n  listItem\n    paragraph:one\n    bulletList\n      listItem\n        paragraph:two");
    ed.run(toggleList(N.tickList));
    expect(shape(ed)).toContain("tickList\n      tickItem[ ]\n        paragraph:two");
    ed.run(liftItem);
    expect(shape(ed)).toBe("bulletList\n  listItem\n    paragraph:one\n  listItem\n    paragraph:two");
    expect(badIds(ed.doc)).toBe(0);
  });

  it("Enter on an empty list line leaves the list; Backspace at a line's start steps out", () => {
    const ed = list();
    ed.run(split);
    ed.run(split);
    expect(shape(ed)).toBe("bulletList\n  listItem\n    paragraph:one\n  listItem\n    paragraph:two\nparagraph:");
    const b = list();
    at(b, b.state.selection.$from.start());
    b.run(back);
    expect(shape(b)).toBe("bulletList\n  listItem\n    paragraph:one\nparagraph:two");
  });

  it("Make it a task: the tick's words, and one step that takes it out (nested ticks move up)", () => {
    const ed = new Ed(kindsPage());
    const r = takeTick(ed.state, "k21");
    expect(r?.text).toBe("Write the opening sentence");
    ed.dispatch(r!.tr);
    expect(words(ed.doc)).not.toContain("Write the opening sentence");
    expect(words(ed.doc)).toContain("a shorter one");
    expect(find(ed.doc, (n) => n.attrs.id === "k24")).toBeGreaterThan(0);
    undo(ed.state, ed.dispatch);
    expect(JSON.stringify(toJSON(ed.doc))).toBe(JSON.stringify(kindsPage()));
    // the last tick of a list: the list goes too
    const one = new Ed(para(""));
    one.type("[] only");
    const id = one.doc.firstChild!.firstChild!.attrs.id as string;
    one.dispatch(takeTick(one.state, id)!.tr);
    expect(shape(one)).toBe("paragraph:");
  });
});

describe("toggles", () => {
  const toggle = (open = true) => {
    const ed = new Ed(para(""));
    ed.type(">> head");
    if (!open) ed.dispatch(setOpen(ed.state, 0, false)!);
    return ed;
  };
  it("Enter on the first line: under it when open, after it when folded", () => {
    const ed = toggle();
    ed.run(split);
    ed.type("in");
    expect(shape(ed)).toBe("toggle+\n  paragraph:head\n  paragraph:in");
    const f = toggle(false);
    f.run(split);
    f.type("out");
    expect(shape(f)).toBe("toggle-\n  paragraph:head\nparagraph:out");
  });
  it("Enter in the middle of the first line takes the rest under it", () => {
    const ed = toggle();
    endOf(ed, "he");
    ed.run(split);
    expect(shape(ed)).toBe("toggle+\n  paragraph:he\n  paragraph:ad");
  });
  it("Backspace at the start, or Enter on an empty first line, unfolds it into lines", () => {
    const ed = toggle();
    ed.run(split);
    ed.type("in");
    at(ed, 2);
    ed.run(back);
    expect(shape(ed)).toBe("paragraph:head\nparagraph:in");
    const e = new Ed(para(""));
    e.type(">> ");
    e.run(split);
    expect(shape(e)).toBe("paragraph:");
  });
  it("folding is saved, but never an Undo step; reveal opens what hides a block", () => {
    const ed = toggle();
    ed.run(split);
    ed.type("in");
    const id = ed.doc.child(0).child(1).attrs.id as string;
    ed.dispatch(setOpen(ed.state, 0, false)!);
    expect(toJSON(ed.doc).content[0].attrs?.open).toBe(false);
    undo(ed.state, ed.dispatch);
    expect(ed.doc.child(0).attrs.open).toBe(false); // the typing went, the fold stayed
    redo(ed.state, ed.dispatch);
    const { tr, pos } = reveal(ed.state, id);
    ed.dispatch(tr);
    expect(pos).toBeGreaterThan(0);
    expect(ed.doc.child(0).attrs.open).toBe(true);
  });
  it("toggle headings from the menu, and back", () => {
    const ed = new Ed(para("title"));
    at(ed, 2);
    ed.run(turnInto("toggle-h2"));
    expect(shape(ed)).toBe("toggle+\n  heading2:title");
    expect(blockKindAt(ed.state)).toBe("toggle-h2");
    ed.run(turnInto("toggle-h2"));
    expect(shape(ed)).toBe("heading2:title");
    ed.run(toggleToggle(2));
    expect(shape(ed)).toBe("toggle+\n  heading2:title");
    ed.run(turnInto("text"));
    expect(shape(ed)).toBe("heading2:title");
  });
});

describe("marks", () => {
  it("bold, a colour, a link: on the words chosen, and what's on shows", () => {
    const ed = new Ed(para("one two three"));
    ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, 5, 8)));
    ed.run(toggleBold);
    ed.run(setColour("red-bg"));
    ed.run(setLink("https://example.com/"));
    expect(marksAt(ed.state)).toEqual({ bold: true, italic: false, underline: false, colour: "red-bg", link: "https://example.com/" });
    ed.run(setColour("blue"));
    expect(marksAt(ed.state).colour).toBe("blue"); // one colour at a time
    expect(ed.run(setLink("javascript:alert(1)"))).toBe(false);
    ed.run(setColour(null));
    ed.run(setLink(null));
    expect(marksAt(ed.state)).toEqual({ bold: true, italic: false, underline: false, colour: null, link: null });
  });
});

describe("the block menu", () => {
  it('"/" at the start of an empty line, its word taken out with the choice', () => {
    const ed = new Ed(para(""));
    ed.type("/hea");
    const q = slashQuery(ed.state)!;
    expect(q.query).toBe("hea");
    ed.run(turnInto("h1", q));
    expect(shape(ed)).toBe("heading1:");
    const no = new Ed(para("a"));
    endOf(no, "a");
    no.type("/x");
    expect(slashQuery(no.state)).toBeNull();
  });
  it("every kind from a plain line, each one Undo step", () => {
    for (const k of ["h1", "h2", "h3", "bullet", "numbers", "ticks", "toggle", "toggle-h1", "toggle-h3", "quote", "divider"] as const) {
      const ed = new Ed(para("x"));
      at(ed, 2);
      expect(ed.run(turnInto(k))).toBe(true);
      expect(badIds(ed.doc)).toBe(0);
      undo(ed.state, ed.dispatch);
      expect(shape(ed)).toBe("paragraph:x");
    }
  });
});

describe("pictures, files, bookmarks", () => {
  it("a picture takes an empty line, a line follows it", () => {
    const ed = new Ed(para(""));
    expect(ed.run(insertPicture({ pic: PIC, w: 400, h: 300 }))).toBe(true);
    expect(shape(ed)).toBe("picture\nparagraph:");
    expect(ed.run(insertPicture({ pic: "not-a-hash.png" }))).toBe(false);
  });
  it("a file goes under the caret's line", () => {
    const ed = new Ed(para("see"));
    at(ed, 2);
    ed.run(insertFile({ file: FILE, name: "Quote.pdf", size: 245760 }));
    expect(shape(ed)).toBe("paragraph:see\nfile\nparagraph:");
    expect(ed.state.selection.from).toBe(ed.doc.child(0).nodeSize + ed.doc.child(1).nodeSize + 1);
  });
  it("a kept copy remembers where it came from, saved with the page, so Link instead can link to it", () => {
    const ed = new Ed(para(""));
    ed.run(insertFile({ file: FILE, name: "Quote.pdf", size: 10, origin: "D:\\Docs\\Quote.pdf" }));
    const pos = 0, n = ed.doc.child(0);
    expect(n.attrs.origin).toBe("D:\\Docs\\Quote.pdf");
    const saved = toJSON(ed.doc).content[0];
    expect(saved.attrs).toEqual({ id: n.attrs.id, file: FILE, name: "Quote.pdf", size: 10, origin: "D:\\Docs\\Quote.pdf" });
    expect(toJSON(fromJSON(JSON.parse(JSON.stringify(toJSON(ed.doc))))).content[0]).toEqual(saved);
    // (only in the page: never drawn, so never in a copy's HTML either: audit E7)
    expect(render(toJSON(ed.doc))).not.toContain("Docs");
    // Link instead: a link to the original, the same block
    ed.run(setFileAt(pos, { file: null, path: n.attrs.origin }));
    expect(ed.doc.child(0).attrs).toMatchObject({ id: n.attrs.id, file: null, path: "D:\\Docs\\Quote.pdf", origin: "D:\\Docs\\Quote.pdf" });
    // a link made directly has no origin of its own (its path is where it is); an odd origin isn't read
    const link = new Ed(para(""));
    link.run(insertFile({ file: null, path: "C:\\x.pdf", name: "x.pdf", size: 1, origin: "C:\\y.pdf" }));
    expect(link.doc.child(0).attrs.origin).toBe(null);
    const odd = fromJSON({ format: 1, type: "doc", content: [{ type: "file", attrs: { id: "f", file: FILE, origin: 7 } }] });
    expect(odd.child(0).type).toBe(N.unknownBlock);
  });
  it("a link alone on its line can be shown as a card, and back", () => {
    const ed = new Ed(para(""));
    ed.dispatch(ed.state.tr.replaceSelection(textSlice("https://example.com/wood")));
    const line = linkLine(ed.state)!;
    expect(line.href).toBe("https://example.com/wood");
    const id = ed.doc.child(0).attrs.id;
    ed.run(toBookmark(line.pos, { title: "Wood" }));
    expect(ed.doc.child(0).type).toBe(N.bookmark);
    expect(ed.doc.child(0).attrs.id).toBe(id);
    expect(ed.state.selection).toBeInstanceOf(NodeSelection);
    ed.run(fromBookmark(0));
    expect(ed.doc.child(0).textContent).toBe("Wood");
    expect(linkLine(ed.state)?.href).toBe("https://example.com/wood");
    const words2 = new Ed(para("not a link"));
    expect(linkLine(words2.state)).toBeNull();
  });
});

describe("Added (D13)", () => {
  const day = new Date(2026, 11, 17, 10, 30);
  it("an empty page: the day's heading and the line", () => {
    const ed = new Ed(para(""));
    ed.dispatch(appendAdded(ed.state, "Call the joiner", day));
    expect(shape(ed)).toBe("heading3:Added · Thu 17 Dec\nparagraph:Call the joiner");
    expect(toJSON(ed.doc).content[0].attrs).toMatchObject({ level: 3, added: "2026-12-17" });
  });
  it("the same day again: under the same heading; another day: a new one; empty lines stay last", () => {
    const ed = new Ed(para("Notes"));
    ed.dispatch(appendAdded(ed.state, "one", day));
    ed.dispatch(ed.state.tr.insert(ed.doc.content.size, N.paragraph.create()));
    ed.dispatch(appendAdded(ed.state, "two\nthree", day));
    ed.dispatch(appendAdded(ed.state, "four", new Date(2026, 11, 18)));
    expect(shape(ed)).toBe(
      "paragraph:Notes\nheading3:Added · Thu 17 Dec\nparagraph:one\nparagraph:two\nparagraph:three\nheading3:Added · Fri 18 Dec\nparagraph:four\nparagraph:",
    );
    expect(badIds(ed.doc)).toBe(0);
  });
  it("one Undo step each, even typed just before", () => {
    const ed = new Ed(para(""));
    ed.type("typing");
    ed.dispatch(appendAdded(ed.state, "added", day));
    undo(ed.state, ed.dispatch);
    expect(shape(ed)).toBe("paragraph:typing");
  });
  it("in French", () => {
    configureWriting({ lang: "fr", t: (k, p) => (k === "Added · {date}" ? `Ajouté · ${p?.date}` : k) });
    try {
      const ed = new Ed(para(""));
      ed.dispatch(appendAdded(ed.state, "x", day));
      expect(ed.doc.child(0).textContent).toBe("Ajouté · jeu. 17 déc.");
    } finally {
      configureWriting({ lang: "en", t: (k, p) => k.replace(/\{(\w+)\}/g, (m, n: string) => String(p?.[n] ?? m)) });
    }
  });
});

describe("plain text pasted", () => {
  it("keeps Markdown-like starts and makes a lone address a link", () => {
    const ed = new Ed(para(""));
    ed.dispatch(ed.state.tr.replaceSelection(textSlice("# Plan\n- one\n- two\n[x] done\n[ ] to do\n1. first\n> said\n---\nplain")));
    expect(shape(ed)).toContain("heading1:Plan\nbulletList\n  listItem\n    paragraph:one\n  listItem\n    paragraph:two\ntickList\n  tickItem[x]");
    expect(shape(ed)).toContain("divider\nparagraph:plain");
    expect(badIds(ed.doc)).toBe(0);
    const l = textSlice("https://example.com/a");
    expect(l.content.firstChild?.firstChild?.marks[0].type).toBe(M.link);
  });
});

describe("the still page (no DOM: its HTML)", () => {
  it("draws every kind, escapes words, shows what it can't read", () => {
    const html = render(kindsPage());
    for (const s of ['<h2 data-id="k01">', '<ol data-id="k12" start="3">', 'class="ticks"', 'class="toggle" data-open="false"', "<hr>", 'class="pic"', 'class="file"', 'class="bookmark"', "<u>", 'class="c-blue"', "Made by a newer Dobo", "kept whole", "<br>"])
      expect(html).toContain(s);
    expect(render({ format: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "<script>&" }] }] })).toBe(
      "<p>&lt;script&gt;&amp;</p>",
    );
    expect(render({ format: 1, type: "doc", content: [] })).toBe('<p><br class="ProseMirror-trailingBreak"></p>');
  });
  it("words for the card and the mock's search", () => {
    expect(textOf(kindsPage())).toContain("[x] Choose the photograph");
    expect(firstWords(kindsPage(), 40)).toBe("The first screen One photograph, one…");
  });
  it("a long page's first part, then the rest: the same page as drawn at once", () => {
    const page: PageDoc = longPage(5, 6000);
    const cut = firstPart(page, 1800);
    expect(cut).toBeGreaterThan(5);
    expect(cut).toBeLessThan(page.content.length - 20);
    expect(render({ ...page, content: page.content.slice(0, cut) }) + render({ ...page, content: page.content.slice(cut) })).toBe(render(page));
    // (a short page, or one nearly all in sight: drawn at once)
    expect(firstPart(kindsPage(), 1800)).toBe(0);
    expect(firstPart(page, 1e9)).toBe(0);
  });
  it("the caret's block is marked \"here\", a list whole, so it never skips its layout", () => {
    const ed = new Ed({
      format: 1,
      type: "doc",
      content: [
        { type: "paragraph", attrs: { id: "a" }, content: [{ type: "text", text: "one" }] },
        { type: "bulletList", attrs: { id: "l" }, content: [{ type: "listItem", attrs: { id: "i" }, content: [{ type: "paragraph", attrs: { id: "b" }, content: [{ type: "text", text: "two" }] }] }] },
      ],
    });
    const deco = () => hereDeco(ed.state)?.find() ?? [];
    expect(deco().map((d) => [d.from, d.to])).toEqual([[0, 5]]);
    ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, 9)));
    expect(deco().map((d) => [d.from, d.to])).toEqual([[5, ed.doc.content.size]]);
    expect((deco()[0] as unknown as { type: { attrs: { class: string } } }).type.attrs.class).toBe("here");
  });
  // (By what it reads of the page, never by the clock: readsOf.ts.)
  it("6,000 words draw fast: twice the page, twice the reading", () => {
    const work = (words: number) => {
      const page = readsOf<PageDoc>(longPage(5, words));
      render(page.value);
      return page.reads();
    };
    expect(work(6000) / work(3000)).toBeLessThan(2.5);
  });
});

describe("the editor's audit (audit-b)", () => {
  const idAt = (ed: Ed, id: string) => find(ed.doc, (n) => n.attrs.id === id);
  const toggleWith = (open: boolean, ...lines: string[]) =>
    new Ed({
      format: 1,
      type: "doc",
      content: [
        { type: "toggle", attrs: { id: "t", open }, content: lines.map((l, i) => ({ type: "paragraph", attrs: { id: `t${i}` }, content: l ? [{ type: "text", text: l }] : undefined })) },
        { type: "bulletList", attrs: { id: "l" }, content: [{ type: "listItem", attrs: { id: "li" }, content: [{ type: "paragraph", attrs: { id: "lp" }, content: [{ type: "text", text: "x" }] }] }] },
      ],
    });

  it("E1: Backspace after a folded toggle joins its first line, Delete at its end brings the next line up: never into what it hides", () => {
    const ed = new Ed(edgesPage());
    at(ed, idAt(ed, "e05") + 1);
    ed.run(back);
    expect(ed.doc.child(0).attrs.open).toBe(false);
    expect(ed.doc.child(0).child(0).textContent).toBe("FoldedAfter the fold");
    expect(ed.doc.child(0).child(1).textContent).toBe("hidden one");
    expect(ed.state.selection.from).toBe(2 + "Folded".length);
    // an empty line after one goes, the caret at the end of the first line (a heading too)
    const e = new Ed(edgesPage());
    at(e, idAt(e, "e27") + 1);
    e.run(back);
    expect(idAt(e, "e27")).toBe(-1);
    expect(e.state.selection.$from.parent.textContent).toBe("Folded heading");
    expect(e.state.selection.$from.parentOffset).toBe("Folded heading".length);
    // Delete at the end of a folded first line: the line after the toggle comes up
    const d = new Ed(edgesPage());
    endOf(d, "Folded");
    d.run(del);
    expect(d.doc.child(0).child(0).textContent).toBe("FoldedAfter the fold");
    expect(d.doc.child(0).child(1).textContent).toBe("hidden one");
    // a picture after it is chosen, never joined; nothing is lost
    const pic = new Ed(edgesPage()), was = words(pic.doc);
    endOf(pic, "Folded, a picture after");
    pic.run(del);
    expect(pic.state.selection).toBeInstanceOf(NodeSelection);
    expect(words(pic.doc)).toBe(was);
    // an open toggle: Backspace after it joins its last line, as any line
    const open = toggleWith(true, "Head", "last");
    open.dispatch(open.state.tr.insert(open.doc.child(0).nodeSize, N.paragraph.create(null, open.state.schema.text("next"))));
    at(open, open.doc.child(0).nodeSize + 1);
    open.run(back);
    expect(shape(open)).toContain("toggle+\n  paragraph:Head\n  paragraph:lastnext");
  });

  it("E2, E9: a pasted numbered list keeps a number the page reads back: from 0, never past 999999", () => {
    const big = textSlice("20241217. dentist\n20241218. tax");
    expect(big.content.firstChild?.attrs.start).toBe(999999);
    const ed = new Ed(para(""));
    ed.dispatch(ed.state.tr.replaceSelection(big));
    expect(fromJSON(JSON.parse(JSON.stringify(toJSON(ed.doc)))).firstChild?.type).toBe(N.orderedList);
    expect(render(toJSON(ed.doc))).not.toContain("unknown");
    expect(textSlice("0. zero\n1. one").content.firstChild?.attrs.start).toBe(0);
    expect(textSlice("1. one").content.firstChild?.attrs.start).toBe(1);
    expect([olStart("0"), olStart(null), olStart(""), olStart("x"), olStart("7"), olStart("2000000"), olStart("-4"), olStart("2.7")]).toEqual([0, 1, 1, 1, 7, 999999, 0, 2]);
  });

  it("E3: a picture or a file on an empty list line, tick or toggle's first line goes under it (after a folded toggle)", () => {
    for (const [id, holder] of [["e17", "e16"], ["e20", "e19"], ["e23", "e22"]] as const) {
      const ed = new Ed(edgesPage());
      at(ed, idAt(ed, id) + 1);
      expect(ed.run(insertPicture({ pic: PIC, w: 400, h: 300 }))).toBe(true);
      const item = ed.doc.nodeAt(idAt(ed, holder))!;
      expect([item.child(0).attrs.id, item.child(1).type.name]).toEqual([id, "picture"]);
      expect(ed.state.selection.$from.parent.type).toBe(N.paragraph);
      expect(badIds(ed.doc)).toBe(0);
    }
    const f = new Ed(edgesPage());
    at(f, idAt(f, "e17") + 1);
    expect(f.run(insertFile({ file: FILE, name: "a.pdf", size: 1 }))).toBe(true);
    // a folded toggle's empty first line: after the toggle, in sight
    const fold = new Ed(edgesPage());
    at(fold, idAt(fold, "e12") + 1);
    expect(fold.run(insertPicture({ pic: PIC }))).toBe(true);
    const t = idAt(fold, "e11");
    expect(fold.doc.resolve(t + fold.doc.nodeAt(t)!.nodeSize).nodeAfter?.type).toBe(N.picture);
    // an open toggle's empty first line: under it, inside
    const open = toggleWith(true, "", "x");
    at(open, 2);
    expect(open.run(insertPicture({ pic: PIC }))).toBe(true);
    expect(open.doc.child(0).child(1).type).toBe(N.picture);
  });

  it("E4: Enter on an empty line under a toggle's first line leaves the toggle, never splits it", () => {
    const ed = toggleWith(true, "Head", "", "after");
    at(ed, ed.doc.child(0).child(0).nodeSize + 2);
    ed.run(split);
    expect(shape(ed)).toBe("toggle+\n  paragraph:Head\n  paragraph:after\nparagraph:\nbulletList\n  listItem\n    paragraph:x");
    expect(ed.state.selection.$from.depth).toBe(1);
    ed.type("out");
    expect(ed.doc.child(1).textContent).toBe("out");
    undo(ed.state, ed.dispatch);
    undo(ed.state, ed.dispatch);
    expect(shape(ed)).toBe("toggle+\n  paragraph:Head\n  paragraph:\n  paragraph:after\nbulletList\n  listItem\n    paragraph:x");
    // its last line: the same
    const last = toggleWith(true, "Head", "x", "");
    at(last, last.doc.child(0).nodeSize - 2);
    last.run(split);
    expect(shape(last).startsWith("toggle+\n  paragraph:Head\n  paragraph:x\nparagraph:\n")).toBe(true);
    expect(badIds(last.doc)).toBe(0);
  });

  it("E5: Ctrl+Enter folds and unfolds the toggle whose first line holds the caret, out of Undo; on a tick, ticks", () => {
    const ed = new Ed(edgesPage());
    endOf(ed, "Folded");
    expect(ed.run(tickOrFold)).toBe(true);
    expect(ed.doc.child(0).attrs.open).toBe(true);
    ed.run(tickOrFold);
    expect(ed.doc.child(0).attrs.open).toBe(false);
    expect(undo(ed.state, ed.dispatch)).toBe(false);
    at(ed, idAt(ed, "e20") + 1);
    ed.run(tickOrFold);
    expect(ed.doc.nodeAt(idAt(ed, "e19"))?.attrs.checked).toBe(true);
    // a line under a toggle's first line isn't its first line: nothing folds
    const open = toggleWith(true, "Head", "in");
    at(open, open.doc.child(0).child(0).nodeSize + 3);
    expect(open.run(tickOrFold)).toBe(false);
  });

  it("E8: only web addresses become links, their scheme in small letters (what Dobo opens)", () => {
    expect(safeHref("mailto:a@example.com")).toBeNull();
    expect(safeHref("HTTPS://Example.com/A")).toBe("https://Example.com/A");
    expect(safeHref(" http://x.org ")).toBe("http://x.org");
    expect(textSlice("MAILTO:a@example.com").content.firstChild?.firstChild?.marks.length).toBe(0);
  });

  it("E11: the still page draws a line's separators and its marks as the editor holds them", () => {
    const html = render(edgesPage()), SEP = '<img class="ProseMirror-separator" alt="">';
    expect(html).toContain(`<p data-id="e32">${SEP}<br>A break first<br>${SEP}<br>then two</p>`);
    expect(html).toMatch(new RegExp(`<p data-id="e33">${SEP}<span class="unknown"[^>]*>First</span> a newer piece first, <span class="unknown"[^>]*>two</span>${SEP}<span class="unknown"[^>]*>in a row</span>${SEP}<br class="ProseMirror-trailingBreak"></p>`));
    expect(html).toContain('<p data-id="e34"><strong><span class="c-blue" data-colour="blue">Marks given twice</span><span data-mark="{&quot;type&quot;:&quot;strike&quot;}"> and </span>end</strong></p>');
    // and saved as the editor holds them: once each, ours first
    const saved = toJSON(new Ed(edgesPage()).doc).content.find((n) => n.attrs?.id === "e34");
    expect(saved?.content?.map((c) => c.marks)).toEqual([
      [{ type: "bold" }, { type: "colour", attrs: { name: "blue" } }],
      [{ type: "bold" }, { type: "strike" }],
      [{ type: "bold" }],
    ]);
  });

  it("E12: a picture chosen is the block marked \"here\", not the one after it", () => {
    const ed = new Ed(edgesPage()), pos = idAt(ed, "e31");
    ed.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.doc, pos)));
    expect(hereDeco(ed.state)?.find().map((d) => [d.from, d.to])).toEqual([[pos, pos + ed.doc.nodeAt(pos)!.nodeSize]]);
  });

  it("E14: Ctrl+G is bold in French, the language read at the key press", () => {
    const table = keyTable({}), ed = new Ed(para("word"));
    ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, 1, 5)));
    expect(table["Mod-g"](ed.state, ed.dispatch)).toBe(false);
    configureWriting({ lang: "fr" });
    try {
      expect(table["Mod-g"](ed.state, ed.dispatch)).toBe(true);
      expect(marksAt(ed.state).bold).toBe(true);
    } finally {
      configureWriting({ lang: "en" });
    }
  });
});
