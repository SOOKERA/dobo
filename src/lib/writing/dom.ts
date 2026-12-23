// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How each piece of a page looks in HTML, shared by the still page (render.ts) and the editor
// (schema.ts), so the two draw the same thing to the pixel. And which saved pieces this Dobo can
// read as what they say they are. No ProseMirror here: the board's own file carries this.
// A spec is ["tag", {attrs}, ...children]; 0 = "the content goes here" (ProseMirror reads the same form).
import { setup, sizeWords } from "./setup";
import { address, LIST_RULES, listHeight, listName, listSettings, thingName } from "./pieces";
import { COLOUR_NAMES, STORED_NAME, type NodeJSON, type MarkJSON } from "./types";

export type Attrs = Record<string, unknown>;
export type Spec = string | 0 | readonly [string, ...unknown[]];

/** Only web addresses become links, what Dobo can open (Rust's open_url): anything else
 * (mailto:, javascript:, file:, data:) is refused. Given back with its scheme in small letters. */
export const safeHref = (h: unknown): string | null => {
  const s = String(h ?? "").trim();
  return /^https?:\/\//i.test(s) && !/[\s<>"]/.test(s) ? s.replace(/^https?/i, (m) => m.toLowerCase()) : null;
};
export const NEWER = "Made by a newer Dobo" as const;

const str = (v: unknown): v is string => typeof v === "string";
const idOk = (v: unknown) => v == null || (str(v) && /^[\w-]{1,64}$/.test(v));
const dayOk = (v: unknown) => v == null || (str(v) && /^\d{4}-\d{2}-\d{2}$/.test(v));
const bool = (v: unknown) => v === undefined || typeof v === "boolean";
const size = (v: unknown) => v === undefined || v === null || (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e5);
const stored = (v: unknown) => str(v) && STORED_NAME.test(v);

/** Each block's own attributes, how to check a saved value, and which must be there. */
export const ATTRS: Record<string, Record<string, (v: unknown) => boolean>> = {
  paragraph: { id: idOk },
  heading: { id: idOk, level: (v) => v === undefined || v === 1 || v === 2 || v === 3, added: dayOk },
  bulletList: { id: idOk },
  orderedList: { id: idOk, start: (v) => v === undefined || (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1e6) },
  listItem: { id: idOk },
  tickList: { id: idOk },
  tickItem: { id: idOk, checked: bool },
  blockquote: { id: idOk },
  toggle: { id: idOk, open: bool },
  divider: { id: idOk },
  picture: { id: idOk, pic: stored, alt: (v) => v === undefined || str(v), w: size, h: size },
  file: {
    id: idOk,
    file: (v) => v == null || stored(v),
    path: (v) => v == null || str(v),
    name: (v) => v === undefined || str(v),
    size: (v) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0),
    kind: (v) => v === undefined || str(v),
    origin: (v) => v == null || str(v),
  },
  bookmark: { id: idOk, href: (v) => safeHref(v) !== null, title: (v) => v === undefined || str(v), pic: (v) => v == null || stored(v) },
  list: { id: idOk, ...LIST_RULES },
  thing: { to: address, name: (v) => v === undefined || str(v) },
};
const REQUIRED: Record<string, string[]> = { picture: ["pic"], bookmark: ["href"], list: ["of"], thing: ["to"] };

const TEXTS = new Set(["paragraph", "heading"]);
const INLINE = new Set(["text", "hardBreak", "thing"]);
const ITEM: Record<string, string> = { bulletList: "listItem", orderedList: "listItem", tickList: "tickItem" };
const ATOMS = new Set(["divider", "picture", "file", "bookmark", "list"]);
const KEYS = new Set(["type", "attrs", "content", "marks", "text"]);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Are these attributes ones we understand for this piece, with those it can't be without? */
function fits(type: string, a: Attrs): boolean {
  const rules = ATTRS[type];
  if (!rules) return false;
  for (const k in rules) if (Object.hasOwn(a, k) && !rules[k](a[k])) return false;
  return (REQUIRED[type] ?? []).every((k) => Object.hasOwn(a, k));
}

/** Can this Dobo show this piece as what it says it is, where it stands? Asked by the still page
 * and by the editor alike, so both agree. What it can't is kept whole and shown (D14). */
export function readable(n: unknown, parent: string): n is NodeJSON {
  if (!isObj(n) || !str(n.type) || Object.keys(n).some((k) => !KEYS.has(k))) return false;
  if (n.attrs !== undefined && !isObj(n.attrs)) return false;
  if (n.content !== undefined && !Array.isArray(n.content)) return false;
  if (n.marks !== undefined && !Array.isArray(n.marks)) return false;
  const type = n.type, c = (n.content ?? []) as unknown[], a = (n.attrs ?? {}) as Attrs;
  if (TEXTS.has(parent)) {
    if (!INLINE.has(type) || c.length) return false;
    if (type === "thing") return n.text === undefined && fits(type, a);
    if (n.attrs !== undefined) return false;
    return type === "text" ? str(n.text) && n.text.length > 0 : n.text === undefined;
  }
  if (n.text !== undefined || n.marks !== undefined) return false;
  if (ITEM[parent]) {
    if (type !== ITEM[parent]) return false;
  } else if (!Object.hasOwn(ATTRS, type) || INLINE.has(type) || ITEM[type] === undefined && /Item$/.test(type)) return false;
  if (!fits(type, a)) return false;
  if (type === "file" && a.file == null && !str(a.path)) return false;
  if (ITEM[type]) return c.length > 0 && c.every((i) => readable(i, type));
  if (/Item$/.test(type)) return c[0] !== undefined && isObj(c[0]) && c[0].type === "paragraph" && readable(c[0], type);
  if (type === "toggle") return isObj(c[0]) && TEXTS.has(String(c[0].type)) && readable(c[0], type);
  if (ATOMS.has(type)) return !c.length;
  if (type === "blockquote") return c.length > 0;
  return true;
}

/** Is this mark one of ours, with attributes we understand? Else it's kept as it is. */
export function readableMark(m: unknown): m is MarkJSON {
  if (!isObj(m) || !str(m.type) || Object.keys(m).some((k) => k !== "type" && k !== "attrs")) return false;
  const a = m.attrs;
  if (a !== undefined && !isObj(a)) return false;
  const keys = Object.keys(a ?? {});
  switch (m.type) {
    case "bold":
    case "italic":
    case "underline":
      return keys.length === 0;
    case "link":
      return keys.length === 1 && safeHref(a?.href) !== null;
    case "colour":
      return keys.length === 1 && COLOUR_NAMES.includes(a?.name as never);
    default:
      return false;
  }
}

/** The words inside a piece we can't read, shown in its box so nothing seems lost. */
export function wordsIn(raw: unknown, max = 240): string {
  let out = "";
  const walk = (v: unknown) => {
    if (out.length >= max) return;
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) {
      if (str(v.text)) out += (out && !/\s$/.test(out) ? " " : "") + v.text;
      walk(v.content);
    }
  };
  walk(raw);
  // (a part with no words of its own, a mention say: its label)
  if (!out && isObj(raw) && isObj(raw.attrs)) out = [raw.attrs.label, raw.attrs.title, raw.attrs.name].find(str) ?? "";
  return out.length > max ? out.slice(0, max - 1) + "…" : out;
}

const idA = (a: Attrs): Attrs => (a.id ? { "data-id": a.id } : {});
const hostOf = (href: string) => {
  try {
    return new URL(href).host.replace(/^www\./, "");
  } catch {
    return href;
  }
};
const extOf = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "").toLowerCase();
const folderOf = (path: string) => path.replace(/[^\\/]*$/, "");
const sizeText = (n: unknown) => (typeof n === "number" && n > 0 ? sizeWords(n) : "");

/** One spec per block, shared by the still page and the editor. */
export const specs: Record<string, (a: Attrs, raw?: unknown) => Spec> = {
  paragraph: (a) => ["p", idA(a), 0],
  heading: (a) => [`h${(Number(a.level) || 1) + 1}`, idA(a), 0], // the page's own title is the h1
  bulletList: (a) => ["ul", idA(a), 0],
  orderedList: (a) => ["ol", Number(a.start) !== 1 ? { ...idA(a), start: a.start } : idA(a), 0],
  listItem: (a) => ["li", idA(a), 0],
  tickList: (a) => ["ul", { ...idA(a), class: "ticks" }, 0],
  tickItem: (a) => [
    "li",
    { ...idA(a), class: "tick", "data-checked": String(!!a.checked) },
    ["span", { class: "box", role: "checkbox", "aria-checked": String(!!a.checked), "aria-label": setup.t("Done"), contenteditable: "false" }],
    ["div", { class: "in" }, 0],
  ],
  blockquote: (a) => ["blockquote", idA(a), 0],
  toggle: (a) => [
    "div",
    { ...idA(a), class: "toggle", "data-open": String(a.open !== false) },
    [
      "span",
      {
        class: "arrow",
        role: "button",
        "aria-expanded": String(a.open !== false),
        "aria-label": setup.t(a.open !== false ? "Fold" : "Unfold"),
        contenteditable: "false",
      },
    ],
    ["div", { class: "in" }, 0],
  ],
  divider: (a) => ["div", { ...idA(a), class: "divider", contenteditable: "false" }, ["hr"]],
  picture: (a) => [
    "figure",
    { ...idA(a), class: "pic", "data-pic": a.pic, contenteditable: "false" },
    ["img", { src: setup.pictureUrl(String(a.pic)), alt: a.alt ?? "", width: a.w ?? null, height: a.h ?? null, draggable: "false" }],
  ],
  file: (a) => {
    const name = String(a.name ?? ""), ext = extOf(name), size = sizeText(a.size);
    const where = a.file ? setup.t("Kept with your notes") : folderOf(String(a.path ?? ""));
    return [
      "div",
      {
        ...idA(a),
        class: "file",
        "data-file": a.file ?? null,
        "data-path": a.file ? null : (a.path ?? null),
        "data-size": a.size || null,
        "data-kind": a.kind || null,
        // (a kept copy's origin, a full local path, lives only in the page: never drawn, never copied)
        role: "link",
        contenteditable: "false",
      },
      ["span", { class: "ext", "data-ext": ext || null, "aria-hidden": "true" }, (ext || "•").slice(0, 3).toUpperCase()],
      ["span", { class: "meta" }, ["span", { class: "name" }, name], ["span", { class: "sub" }, size ? `${where} · ${size}` : where]],
    ];
  },
  bookmark: (a) => {
    const href = safeHref(a.href) ?? "", host = hostOf(href), title = String(a.title ?? "");
    const meta = ["span", { class: "meta" }, ["span", { class: "title" }, title || host], ["span", { class: "site" }, host]];
    return [
      "div",
      { ...idA(a), class: "bookmark", "data-href": href, "data-pic": a.pic ?? null, role: "link", contenteditable: "false" },
      meta,
      ...(a.pic ? [["img", { class: "thumb", src: setup.pictureUrl(String(a.pic)), alt: "", draggable: "false" }]] : []),
    ] as Spec;
  },
  // (Its place, quiet, as tall as it will be, until it is drawn in there: pieces.ts. Its classes are
  // its own: `.box` and `.tick` are styled in a page.)
  list: (a) => {
    const l = listSettings(a), name = listName(l), of = "kind" in l.of ? `kind:${l.of.kind}` : `board:${l.of.board}`;
    return [
      "div",
      { ...idA(a), class: "list-block", "data-of": of, role: "group", "aria-label": name || null, contenteditable: "false" },
      [
        "div",
        { class: l.name ? "list-place" : "list-place bare", style: `height: ${listHeight(l)}px;` },
        ...(l.name ? [["div", { class: "list-name" }, l.name]] : []),
        ["div", { class: l.view === "cards" ? "list-lines cards" : "list-lines" }],
      ],
    ] as Spec;
  },
  // (The sign and the name's first word are never parted by a line's end.)
  thing: (a) => {
    const now = setup.thing(String(a.to)), name = thingName(a), first = /^\S{1,16}/u.exec(name)?.[0] ?? "";
    if (!now) return ["span", { class: "thing", "data-to": a.to, "data-gone": "", contenteditable: "false" }, name];
    return [
      "span",
      { class: "thing", "data-to": a.to, "data-away": now.away || null, role: "link", contenteditable: "false" },
      // (A kind's own board, "Books": that kind's symbol in the square's place, as the sidebar has it.)
      ["span", { class: "first" }, ["span", { class: now.sign === "board" && now.symbol ? "sign kind-board" : "sign", "data-sign": (now.sign === "board" && now.symbol) || now.sign, style: now.colour ? `--sign: ${now.colour};` : null, "aria-hidden": "true" }], first],
      ...(name.length > first.length ? [name.slice(first.length)] : []),
    ];
  },
  unknownBlock: (_a, raw) => {
    const words = wordsIn(raw);
    return [
      "div",
      { class: "unknown", "data-raw": JSON.stringify(raw), contenteditable: "false" },
      ["span", { class: "label" }, setup.t(NEWER)],
      ...(words ? [["span", { class: "words" }, words]] : []),
    ] as Spec;
  },
  unknownInline: (_a, raw) => [
    "span",
    { class: "unknown", "data-raw": JSON.stringify(raw), title: setup.t(NEWER), contenteditable: "false" },
    wordsIn(raw, 80) || "?",
  ],
  hardBreak: () => ["br"],
};

/** One spec per mark. Their order is the nesting order (types.ts MARKS), then the unknown one. */
export const markSpecs: Record<string, (a: Attrs) => Spec> = {
  link: (a) => ["a", { href: safeHref(a.href) ?? "", rel: "noreferrer noopener" }, 0],
  bold: () => ["strong", 0],
  italic: () => ["em", 0],
  underline: () => ["u", 0],
  colour: (a) => ["span", { class: `c-${String(a.name)}`, "data-colour": a.name }, 0],
  unknownMark: (a) => ["span", { "data-mark": JSON.stringify(a.raw) }, 0],
};
export const MARK_ORDER = Object.keys(markSpecs);
