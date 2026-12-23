// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Pages to test with: one that holds every kind of block and mark (and pieces from a newer Dobo),
// and long made-up ones (a seed, a number of words). No DOM here: vitest and the browser share it.
import type { NodeJSON, PageDoc } from "./types";

export const PIC = "3f1a0c5e9b7d2a4f6e8c1b3d5f7a9c0e2b4d6f8a1c3e5b7d9f0a2c4e6b8d0f1a.png";
export const PIC2 = "a".repeat(64) + ".jpg";
export const FILE = "0b".repeat(32) + ".pdf";

const t = (text: string, marks?: NodeJSON["marks"]): NodeJSON => (marks ? { type: "text", text, marks } : { type: "text", text });
const p = (id: string, ...content: NodeJSON[]): NodeJSON => (content.length ? { type: "paragraph", attrs: { id }, content } : { type: "paragraph", attrs: { id } });

/** Every block, every mark, and what a newer Dobo might add, written as this Dobo writes it. */
export function kindsPage(): PageDoc {
  return {
    format: 1,
    type: "doc",
    content: [
      { type: "heading", attrs: { id: "k01", level: 1 }, content: [t("The first screen")] },
      p(
        "k02",
        t("One photograph, "),
        t("one sentence", [{ type: "bold" }]),
        t(", "),
        t("one button", [{ type: "bold" }, { type: "italic" }]),
        t(". No slogan, "),
        t("nothing", [{ type: "underline" }]),
        t(" that "),
        t("moves", [{ type: "colour", attrs: { name: "blue" } }]),
        t(" by "),
        t("itself", [{ type: "colour", attrs: { name: "yellow-bg" } }]),
        t(". Like "),
        t("Dune", [{ type: "link", attrs: { href: "https://example.com/dune" } }]),
        t("."),
        { type: "hardBreak" },
        t("Noël, forêt, naïve, élève, cœur."),
      ),
      { type: "heading", attrs: { id: "k03", level: 2 }, content: [t("Lists")] },
      {
        type: "bulletList",
        attrs: { id: "k04" },
        content: [
          { type: "listItem", attrs: { id: "k05" }, content: [p("k06", t("A bullet"))] },
          {
            type: "listItem",
            attrs: { id: "k07" },
            content: [
              p("k08", t("With one inside")),
              { type: "bulletList", attrs: { id: "k09" }, content: [{ type: "listItem", attrs: { id: "k10" }, content: [p("k11", t("one step in"))] }] },
            ],
          },
        ],
      },
      {
        type: "orderedList",
        attrs: { id: "k12", start: 3 },
        content: [
          { type: "listItem", attrs: { id: "k13" }, content: [p("k14", t("Third"))] },
          { type: "listItem", attrs: { id: "k15" }, content: [p("k16", t("Fourth"))] },
        ],
      },
      { type: "heading", attrs: { id: "k17", level: 3 }, content: [t("Ticks")] },
      {
        type: "tickList",
        attrs: { id: "k18" },
        content: [
          { type: "tickItem", attrs: { id: "k19", checked: true }, content: [p("k20", t("Choose the photograph"))] },
          {
            type: "tickItem",
            attrs: { id: "k21", checked: false },
            content: [
              p("k22", t("Write the opening sentence")),
              { type: "tickList", attrs: { id: "k23" }, content: [{ type: "tickItem", attrs: { id: "k24", checked: false }, content: [p("k25", t("a shorter one"))] }] },
            ],
          },
        ],
      },
      { type: "blockquote", attrs: { id: "k26" }, content: [p("k27", t("A slow opening.")), p("k28", t("No slider."))] },
      { type: "toggle", attrs: { id: "k29", open: true }, content: [p("k30", t("Open toggle")), p("k31", t("What it holds"))] },
      { type: "toggle", attrs: { id: "k32", open: false }, content: [p("k33", t("Folded toggle")), p("k34", t("Hidden words"))] },
      {
        type: "toggle",
        attrs: { id: "k35", open: true },
        content: [{ type: "heading", attrs: { id: "k36", level: 2 }, content: [t("Toggle heading")] }, p("k37", t("Under the heading"))],
      },
      { type: "divider", attrs: { id: "k38" } },
      { type: "picture", attrs: { id: "k39", pic: PIC, alt: "A chair", w: 420, h: 236 } },
      { type: "file", attrs: { id: "k40", file: FILE, name: "Quote Atelier Bois.pdf", size: 245760, kind: "application/pdf", origin: "D:\\Clients\\Bois\\Quote Atelier Bois.pdf" } },
      { type: "file", attrs: { id: "k41", path: "D:\\Clients\\Bois\\Plan.docx", name: "Plan.docx", size: 1048576 } },
      { type: "bookmark", attrs: { id: "k42", href: "https://example.com/wood", title: "Wood, up close" } },
      { type: "bookmark", attrs: { id: "k43", href: "https://www.example.org/chairs", title: "Oak chairs", pic: PIC2 } },
      // made by a newer Dobo: a block, a line part, a mark, an attribute, and another order
      { type: "callout", attrs: { id: "k44", icon: "💡", colour: "blue" }, content: [p("k45", t("kept whole"))] },
      p("k46", t("A mention: "), { type: "mention", attrs: { ref: "dune", label: "Dune" } }, t(" and "), t("code", [{ type: "code" }]), t(" stay.")),
      { type: "paragraph", attrs: { id: "k47", align: "center" }, content: [t("Centred by a newer Dobo")] },
      { type: "tickItem", attrs: { id: "k48" }, content: [p("k49", t("an item out of its list"))] },
      { type: "heading", attrs: { level: 2, id: "k50" }, content: [t("Attributes in another order")] },
      p("k51"),
    ],
  };
}

const WORDS =
  "table line keep wood after Paul grain January workshop screen price rename où before naïve write picture move client élève fair board opening light paper calm note read cœur small garçon chair oak slow letter hands sentence déjà forêt link".split(
    " ",
  );

/** A long made-up page, every block kind among its blocks: about `words` words. */
export function longPage(seed: number, words: number): PageDoc {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const int = (n: number) => Math.floor(rnd() * n);
  let n = 0, id = 0;
  const nid = () => "L" + (++id).toString(36).padStart(4, "0");
  const sentence = (len: number) => {
    const w: string[] = [];
    for (let i = 0; i < len; i++) w.push(WORDS[int(WORDS.length)]);
    n += len;
    const text = w.join(" ");
    return text[0].toUpperCase() + text.slice(1) + ".";
  };
  const line = (len: number): NodeJSON[] => {
    const text = sentence(len), r = rnd();
    if (r < 0.6) return [t(text)];
    const cut = text.indexOf(" ", text.length / 3), cut2 = text.indexOf(" ", (2 * text.length) / 3);
    if (cut < 0 || cut2 <= cut) return [t(text)];
    const mark = [
      [{ type: "bold" }],
      [{ type: "italic" }],
      [{ type: "underline" }],
      [{ type: "colour", attrs: { name: ["red", "blue-bg", "green", "gray-bg"][int(4)] } }],
      [{ type: "link", attrs: { href: "https://example.com/" + int(99) } }],
    ][int(5)];
    return [t(text.slice(0, cut)), t(text.slice(cut, cut2), mark), t(text.slice(cut2))];
  };
  const para = (len: number): NodeJSON => ({ type: "paragraph", attrs: { id: nid() }, content: line(len) });
  const items = (type: string, item: string, k: number) => ({
    type,
    attrs: { id: nid() },
    content: Array.from({ length: k }, () =>
      item === "tickItem" ? { type: item, attrs: { id: nid(), checked: rnd() < 0.3 }, content: [para(6 + int(6))] } : { type: item, attrs: { id: nid() }, content: [para(6 + int(6))] },
    ),
  });
  const content: NodeJSON[] = [];
  while (n < words) {
    const r = int(20);
    if (r < 9) content.push(para(20 + int(40)));
    else if (r === 9) content.push({ type: "heading", attrs: { id: nid(), level: 1 + int(3) }, content: [t(sentence(3 + int(4)))] });
    else if (r === 10) content.push(items("bulletList", "listItem", 2 + int(4)));
    else if (r === 11) content.push(items("orderedList", "listItem", 2 + int(4)));
    else if (r === 12) content.push(items("tickList", "tickItem", 2 + int(5)));
    else if (r === 13) content.push({ type: "blockquote", attrs: { id: nid() }, content: [para(15 + int(20))] });
    else if (r === 14) content.push({ type: "toggle", attrs: { id: nid(), open: rnd() < 0.7 }, content: [para(4 + int(5)), para(15 + int(20))] });
    else if (r === 15) content.push({ type: "divider", attrs: { id: nid() } });
    else if (r === 16) content.push({ type: "picture", attrs: { id: nid(), pic: PIC, alt: "", w: 420, h: 236 } });
    else if (r === 17) content.push({ type: "file", attrs: { id: nid(), file: FILE, name: "Quote.pdf", size: 1000 + int(900000) } });
    else if (r === 18) content.push({ type: "bookmark", attrs: { id: nid(), href: "https://example.com/" + int(99), title: sentence(4) } });
    else content.push({ type: "toggle", attrs: { id: nid(), open: true }, content: [{ type: "heading", attrs: { id: nid(), level: 1 + int(3) }, content: [t(sentence(3))] }, para(12)] });
  }
  return { format: 1, type: "doc", content };
}

/** The corners found by the audit (audit-b): lines after folded toggles, empty lines under a
 * toggle's first line, empty list lines, ticks and first lines, line breaks and a newer piece
 * starting a line, marks given twice. Not written as this Dobo writes it (the marks twice). */
export function edgesPage(): PageDoc {
  const empty = (list: string, item: string, n: number): NodeJSON => ({
    type: list,
    attrs: { id: `e${n}` },
    content: [{ type: item, attrs: item === "tickItem" ? { id: `e${n + 1}`, checked: false } : { id: `e${n + 1}` }, content: [p(`e${n + 2}`)] }],
  });
  return {
    format: 1,
    type: "doc",
    content: [
      { type: "toggle", attrs: { id: "e01", open: false }, content: [p("e02", t("Folded")), p("e03", t("hidden one")), p("e04", t("hidden two"))] },
      p("e05", t("After the fold")),
      { type: "toggle", attrs: { id: "e06", open: true }, content: [p("e07", t("Open")), p("e08"), p("e09", t("in the middle")), p("e10")] },
      { type: "toggle", attrs: { id: "e11", open: false }, content: [p("e12"), p("e13", t("under an empty first line"))] },
      p("e14"),
      empty("bulletList", "listItem", 15),
      empty("tickList", "tickItem", 18),
      empty("orderedList", "listItem", 21),
      { type: "toggle", attrs: { id: "e24", open: false }, content: [{ type: "heading", attrs: { id: "e25", level: 2 }, content: [t("Folded heading")] }, p("e26", t("hid"))] },
      p("e27"),
      { type: "toggle", attrs: { id: "e28", open: false }, content: [p("e29", t("Folded, a picture after")), p("e30", t("hid too"))] },
      { type: "picture", attrs: { id: "e31", pic: PIC, alt: "", w: 420, h: 236 } },
      p("e32", { type: "hardBreak" }, t("A break first"), { type: "hardBreak" }, { type: "hardBreak" }, t("then two")),
      p("e33", { type: "mention", attrs: { ref: "x", label: "First" } }, t(" a newer piece first, "), { type: "mention", attrs: { ref: "y", label: "two" } }, { type: "mention", attrs: { ref: "z", label: "in a row" } }),
      p(
        "e34",
        t("Marks given twice", [{ type: "bold" }, { type: "bold" }, { type: "colour", attrs: { name: "red" } }, { type: "colour", attrs: { name: "blue" } }]),
        t(" and ", [{ type: "strike" }, { type: "strike" }, { type: "bold" }]),
        t("end", [{ type: "bold", attrs: {} }]),
      ),
      p("e35", t("The last line")),
    ],
  };
}

export const DUNE = "d0".repeat(16), WEBSITE = "e5".repeat(16), BOOK = "b0".repeat(16), RATING = "a1".repeat(16), AUTHOR = "a2".repeat(16);
const thing = (to: string, name: string, marks?: NodeJSON["marks"]): NodeJSON => ({ type: "thing", attrs: { to, name }, ...(marks ? { marks } : {}) });

/** Links to pages and boards, and lists, wherever they may stand: alone on a line, starting and
 * ending one, two in a row, in a tick, a toggle, a quote and a heading, under marks; lists at their
 * defaults and with every setting, one in a toggle; and what a newer Dobo might make of both. */
export function piecesPage(): PageDoc {
  return {
    format: 1,
    type: "doc",
    content: [
      { type: "heading", attrs: { id: "t01", level: 2 }, content: [t("About "), thing(DUNE, "Dune")] },
      p("t02", t("It should take its time, like the first chapter of "), thing(DUNE, "Dune"), t(": one picture, then one sentence.")),
      p("t03", thing(WEBSITE, "Website")),
      p("t04", thing(WEBSITE, "Website"), thing(DUNE, "Dune", [{ type: "bold" }, { type: "colour", attrs: { name: "blue-bg" } }]), t(" and, after a break,"), { type: "hardBreak" }, thing(DUNE, "L’élève du cœur")),
      { type: "tickList", attrs: { id: "t05" }, content: [{ type: "tickItem", attrs: { id: "t06", checked: false }, content: [p("t07", t("Read "), thing(DUNE, "Dune"), t(" again"))] }] },
      { type: "toggle", attrs: { id: "t08", open: true }, content: [p("t09", thing(WEBSITE, "Website")), p("t10", t("under it")), { type: "list", attrs: { id: "t11", of: { board: WEBSITE } } }] },
      { type: "blockquote", attrs: { id: "t12" }, content: [p("t13", t("See "), thing(WEBSITE, "Website"))] },
      { type: "list", attrs: { id: "t14", of: { kind: BOOK } } },
      p("t15", t("between two lists")),
      {
        type: "list",
        attrs: {
          id: "t16",
          of: { kind: BOOK },
          name: "Best first",
          view: "cards",
          sort: [{ by: RATING, down: true }],
          where: [{ col: AUTHOR, is: "has", to: "Herbert" }, { col: RATING, is: "after", to: 3 }],
          columns: [{ col: "name", w: 220 }, { col: AUTHOR }],
          foot: { [RATING]: "average" },
          archived: true,
        },
      },
      // (a newer Dobo's: an attribute more, kept beside ours; a filter, a view and an address that
      // can't be read here, kept whole)
      p("t17", { type: "thing", attrs: { to: DUNE, name: "Dune", at: "t02" } }, t(" "), { type: "thing", attrs: { to: "dune", name: "Dune" } }),
      { type: "list", attrs: { id: "t18", of: { kind: BOOK }, rows: 25 } },
      { type: "list", attrs: { id: "t19", of: { kind: BOOK }, name: "By month", view: "calendar" } },
      { type: "list", attrs: { id: "t20", of: { kind: BOOK }, name: "Near me", where: [{ col: "where", is: "near", to: "Lyon" }] } },
      p("t21"),
    ],
  };
}

/** A page from a newer Dobo (format 2): read only. */
export const newerPage = (): PageDoc => ({ ...kindsPage(), format: 2 });

/** A short page, for quick checks. */
export const shortPage = (): PageDoc => longPage(7, 300);
