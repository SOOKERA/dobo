// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The editor's pieces: each block and mark, drawn by dom.ts's shared specs (so the still page and
// the editor agree), and read back from HTML: Dobo's own copies fully, a stranger's only as plain
// pieces (paste.ts tidies those first). Pictures, files and bookmarks are boxes the caret steps over.
import { Schema, type AttributeSpec, type DOMOutputSpec, type Mark, type Node as PMNode, type NodeSpec, type NodeType, type MarkSpec, type TagParseRule } from "prosemirror-model";
import { markSpecs, safeHref, specs, MARK_ORDER, type Attrs } from "./dom";
import { carriedBy } from "./carried";
import { thingName } from "./pieces";
import { COLOUR_NAMES, STORED_NAME } from "./types";

// `id`: the block's lasting address. `x`: what a newer Dobo saved that we don't know, carried along
// untouched (json.ts); also the attributes' own order when it differs from ours.
const A = (more: Record<string, AttributeSpec> = {}): Record<string, AttributeSpec> => ({ id: { default: null }, ...more, x: { default: null } });
const dom = (t: string) => ({ toDOM: (n: PMNode) => specs[t](n.attrs as Attrs) as DOMOutputSpec });
const rawDom = (t: string) => ({ toDOM: (n: PMNode) => specs[t]({}, n.attrs.raw) as DOMOutputSpec });
const rawRule = (tag: string): TagParseRule => ({
  tag: `${tag}.unknown[data-raw]`,
  getAttrs: (d) => {
    try {
      return { raw: JSON.parse((d as HTMLElement).dataset.raw ?? "") };
    } catch {
      return false;
    }
  },
});
const own = (d: HTMLElement) => !!d.dataset.id; // only Dobo's own copies carry block ids (paste.ts strips a stranger's)
const stored = (v: string | undefined) => (v && STORED_NAME.test(v) ? v : null);
const num = (v: string | null) => (v && +v > 0 && +v < 1e5 ? +v : null);
/** A list's first number as an <ol> gives it: 0 stays 0 (as typed "0. "); none or odd is 1. */
export const olStart = (v: string | null): number => {
  const n = v === null || !v.trim() ? NaN : Math.floor(+v);
  return Number.isFinite(n) ? Math.max(0, Math.min(999999, n)) : 1;
};

const nodes: Record<string, NodeSpec> = {
  doc: { content: "block+", attrs: { x: { default: null } } },
  paragraph: { content: "inline*", group: "block", attrs: A(), parseDOM: [{ tag: "p" }], ...dom("paragraph") },
  heading: {
    content: "inline*",
    group: "block",
    attrs: A({ level: { default: 1 }, added: { default: null } }),
    defining: true,
    ...dom("heading"),
    parseDOM: [
      // ours: the page's title is the h1, so level 1 is an h2
      // (getAttrs gives the attributes itself: ProseMirror drops a rule's `attrs` when it returns null)
      ...[2, 3, 4].map((h) => ({ tag: `h${h}`, priority: 60, getAttrs: (d: HTMLElement) => own(d) && { level: h - 1 } })),
      ...[1, 2, 3, 4, 5, 6].map((h) => ({ tag: `h${h}`, attrs: { level: Math.min(h, 3) } })),
    ],
  },
  // ticks first: an <ul class="ticks"> must not be read as a bullet list
  tickList: { content: "tickItem+", group: "block", attrs: A(), parseDOM: [{ tag: "ul.ticks", priority: 60 }], ...dom("tickList") },
  tickItem: {
    content: "paragraph block*",
    attrs: A({ checked: { default: false } }),
    defining: true,
    ...dom("tickItem"),
    parseDOM: [
      {
        tag: "li.tick",
        priority: 60,
        contentElement: (d) => (d as HTMLElement).querySelector(":scope > .in") ?? (d as HTMLElement),
        getAttrs: (d) => ({ checked: (d as HTMLElement).dataset.checked === "true" }),
      },
    ],
  },
  bulletList: { content: "listItem+", group: "block", attrs: A(), parseDOM: [{ tag: "ul" }], ...dom("bulletList") },
  orderedList: {
    content: "listItem+",
    group: "block",
    attrs: A({ start: { default: 1 } }),
    ...dom("orderedList"),
    parseDOM: [{ tag: "ol", getAttrs: (d) => ({ start: olStart((d as HTMLElement).getAttribute("start")) }) }],
  },
  listItem: { content: "paragraph block*", attrs: A(), defining: true, parseDOM: [{ tag: "li" }], ...dom("listItem") },
  blockquote: { content: "block+", group: "block", attrs: A(), defining: true, parseDOM: [{ tag: "blockquote" }], ...dom("blockquote") },
  // A toggle folds what's under its first line; that line is a paragraph, or a heading for a
  // toggle heading (D7). Whether it's open is saved in the page.
  toggle: {
    content: "(paragraph | heading) block*",
    group: "block",
    attrs: A({ open: { default: true } }),
    defining: true,
    ...dom("toggle"),
    parseDOM: [
      {
        tag: "div.toggle",
        contentElement: (d) => (d as HTMLElement).querySelector(":scope > .in") ?? (d as HTMLElement),
        getAttrs: (d) => ({ open: (d as HTMLElement).dataset.open !== "false" }),
      },
    ],
  },
  divider: { group: "block", atom: true, attrs: A(), ...dom("divider"), parseDOM: [{ tag: "div.divider", priority: 60 }, { tag: "hr" }] },
  // Only pictures Dobo holds, by their SHA-256 name; a picture from anywhere else has no rule (paste.ts).
  picture: {
    group: "block",
    atom: true,
    draggable: false,
    attrs: A({ pic: {}, alt: { default: "" }, w: { default: null }, h: { default: null } }),
    ...dom("picture"),
    parseDOM: [
      {
        tag: "figure.pic[data-pic]",
        getAttrs: (d) => {
          const e = d as HTMLElement, pic = stored(e.dataset.pic), i = e.querySelector("img");
          return !!pic && { pic, alt: i?.getAttribute("alt") ?? "", w: num(i?.getAttribute("width") ?? null), h: num(i?.getAttribute("height") ?? null) };
        },
      },
    ],
  },
  // A file kept with the notes (`file`, its SHA-256 name), or a link to one (`path`) (D8).
  // `origin`: where a kept copy came from, so "Link instead" can link to it whenever it's known.
  file: {
    group: "block",
    atom: true,
    attrs: A({ file: { default: null }, path: { default: null }, name: { default: "" }, size: { default: 0 }, kind: { default: "" }, origin: { default: null } }),
    ...dom("file"),
    parseDOM: [
      {
        tag: "div.file",
        getAttrs: (d) => {
          const e = d as HTMLElement, file = stored(e.dataset.file), path = e.dataset.path ?? null;
          if (!file && !path) return false;
          const size = Math.max(0, Math.floor(+(e.dataset.size ?? 0)) || 0);
          return { file, path: file ? null : path, name: e.querySelector(".name")?.textContent ?? "", size, kind: e.dataset.kind ?? "", origin: e.dataset.origin || null };
        },
      },
    ],
  },
  // A web link shown as a card (D9). Its title and picture come only from "Show as a card".
  bookmark: {
    group: "block",
    atom: true,
    attrs: A({ href: {}, title: { default: "" }, pic: { default: null } }),
    ...dom("bookmark"),
    parseDOM: [
      {
        tag: "div.bookmark[data-href]",
        getAttrs: (d) => {
          const e = d as HTMLElement, href = safeHref(e.dataset.href);
          return !!href && { href, title: e.querySelector(".title")?.textContent ?? "", pic: own(e) ? stored(e.dataset.pic) : null };
        },
      },
    ],
  },
  // The notes of a kind or a board, shown as a list: only its settings are in the page. It comes back
  // from a copy of this window's own (carried.ts), else as its name.
  list: {
    group: "block",
    atom: true,
    draggable: false,
    attrs: A({
      of: {},
      name: { default: "" },
      view: { default: "table" },
      sort: { default: [] },
      where: { default: [] },
      columns: { default: null },
      foot: { default: {} },
      archived: { default: false },
    }),
    ...dom("list"),
    parseDOM: [{ tag: "div.list-block[data-ref]", getAttrs: (d) => carriedBy((d as HTMLElement).dataset.ref)?.list ?? false }],
  },
  unknownBlock: { group: "block", atom: true, attrs: { raw: {} }, parseDOM: [rawRule("div")], ...rawDom("unknownBlock") },
  text: { group: "inline" },
  // A link to a page or a board, by its lasting address; `name` is only its name as last seen. Read
  // from this window's own copies alone (carried.ts): anyone else's is its words.
  thing: {
    group: "inline",
    inline: true,
    atom: true,
    draggable: false,
    attrs: { to: {}, name: { default: "" }, x: { default: null } },
    leafText: (n) => thingName(n.attrs),
    parseDOM: [{ tag: "span.thing[data-ref]", getAttrs: (d) => carriedBy((d as HTMLElement).dataset.ref)?.thing ?? false }],
    ...dom("thing"),
  },
  unknownInline: { group: "inline", inline: true, atom: true, attrs: { raw: {} }, parseDOM: [rawRule("span")], ...rawDom("unknownInline") },
  hardBreak: { group: "inline", inline: true, selectable: false, leafText: () => "\n", parseDOM: [{ tag: "br" }], ...dom("hardBreak") },
};

const notNormal = (d: HTMLElement) => d.style.fontWeight !== "normal" && d.style.fontWeight !== "400" && null;
const markRules: Record<string, MarkSpec> = {
  link: {
    attrs: { href: {} },
    inclusive: false,
    parseDOM: [{ tag: "a[href]", getAttrs: (d) => { const href = safeHref((d as HTMLElement).getAttribute("href")); return !!href && { href }; } }],
  },
  bold: {
    parseDOM: [
      { tag: "strong" },
      { tag: "b", getAttrs: (d) => notNormal(d as HTMLElement) },
      { style: "font-weight", getAttrs: (v) => /^(bold(er)?|[6-9]\d\d)$/.test(v) && null },
    ],
  },
  italic: { parseDOM: [{ tag: "i" }, { tag: "em" }, { style: "font-style=italic" }] },
  underline: {
    parseDOM: [
      { tag: "u" },
      { style: "text-decoration", getAttrs: (v) => /underline/.test(v) && null },
      { style: "text-decoration-line", getAttrs: (v) => /underline/.test(v) && null },
    ],
  },
  // One colour at a time, for the words or behind them, as Notion does: "blue" or "blue-bg" (D5).
  colour: {
    attrs: { name: {} },
    parseDOM: [{ tag: "span[data-colour]", getAttrs: (d) => { const name = (d as HTMLElement).dataset.colour; return COLOUR_NAMES.includes(name as never) && { name }; } }],
  },
  unknownMark: {
    attrs: { raw: {} },
    excludes: "",
    parseDOM: [{ tag: "span[data-mark]", getAttrs: (d) => { try { return { raw: JSON.parse((d as HTMLElement).dataset.mark ?? "") }; } catch { return false; } } }],
  },
};

export const schema = new Schema({
  nodes,
  marks: Object.fromEntries(MARK_ORDER.map((m) => [m, { ...markRules[m], toDOM: (k: Mark) => markSpecs[m](k.attrs as Attrs) as DOMOutputSpec }])),
});
export const N = schema.nodes, M = schema.marks;

/** A block's id and what a newer Dobo added to it, carried to its new kind (but not the old
 * kind's own attributes: a heading's level doesn't follow it into a plain line). */
export function carry(n: PMNode, to: NodeType, more: Record<string, unknown> = {}): Record<string, unknown> {
  const x = n.attrs.x as Record<string, unknown> | null, mine = Object.keys(to.spec.attrs ?? {});
  let kept: Record<string, unknown> | null = null;
  if (x) {
    const old = Object.keys(n.type.spec.attrs ?? {});
    kept = {};
    for (const k in x) if (mine.includes(k) || !old.includes(k)) kept[k] = x[k];
    if (!Object.keys(kept).some((k) => !mine.includes(k))) kept = null; // nothing a newer Dobo added: our own order again
  }
  return { id: n.attrs.id, x: kept, ...more };
}

