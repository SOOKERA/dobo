// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo's saved form <-> the editor's document. What we don't know is carried whole, never dropped:
// a block, a line part or a mark a newer Dobo made, and attributes it added (kept in `x`, with the
// order they came in), so a page this Dobo wrote, read and written again, is the same byte for
// byte. A newer Dobo's page means the same once written again, but not always to the byte: a
// line part's marks come back in our order, each once (ProseMirror holds them so), and an empty
// `attrs` or `marks` isn't written.
import { Fragment, type Mark, type Node as PMNode, type NodeType } from "prosemirror-model";
import { readable, readableMark } from "./dom";
import { thingSaved } from "./pieces";
import { schema, N, M } from "./schema";
import { FORMAT, type MarkJSON, type NodeJSON, type PageDoc } from "./types";

type Attrs = Record<string, unknown>;
/** Attributes saved even at their default, so a reader never has to know our defaults. */
const ALWAYS = new Set(["id", "level", "checked", "open", "to", "of"]);
/** (A list's settings are lists and tables of their own: the same ones aren't the same object.) */
const alike = (a: unknown, b: unknown) => a === b || (!!a && !!b && typeof a === "object" && typeof b === "object" && JSON.stringify(a) === JSON.stringify(b));
const ownKeys = (type: NodeType) => Object.keys(type.spec.attrs ?? {}).filter((k) => k !== "x");
const isObj = (v: unknown): v is Attrs => !!v && typeof v === "object" && !Array.isArray(v);

/** A block's attributes as we write them, in our order. */
function canonical(type: NodeType, a: Attrs): Attrs {
  const out: Attrs = {};
  for (const k of ownKeys(type)) {
    const v = a[k], d = type.spec.attrs?.[k];
    if (ALWAYS.has(k) ? v != null : !alike(v, d?.default)) out[k] = v;
  }
  return out;
}
const same = (a: Attrs | undefined, b: Attrs) => JSON.stringify(a ?? {}) === JSON.stringify(b);

function attrsIn(type: NodeType, given: Attrs | undefined): Attrs {
  const mine: Attrs = {};
  for (const k of ownKeys(type)) if (given && Object.hasOwn(given, k)) mine[k] = given[k];
  const made = type.create(mine).attrs; // (defaults filled; checked by readable first)
  // Anything we wouldn't write the same way (a newer Dobo's attribute, another order): keep the
  // original, and write it back in its order with our current values.
  // (Our own attributes are only held as places there, null: their values live in the block.)
  if (given && !same(given, canonical(type, made)))
    mine.x = Object.fromEntries(Object.entries(given).map(([k, v]) => [k, Object.hasOwn(mine, k) || ownKeys(type).includes(k) ? null : v]));
  return mine;
}
function attrsOut(n: PMNode): Attrs | null {
  const canon = canonical(n.type, n.attrs), x = n.attrs.x as Attrs | null, own = ownKeys(n.type);
  if (!x) return Object.keys(canon).length ? canon : null;
  const out: Attrs = {};
  for (const k in x) out[k] = own.includes(k) ? n.attrs[k] : x[k];
  for (const k in canon) if (!Object.hasOwn(out, k)) out[k] = canon[k];
  return Object.keys(out).length ? out : null;
}

const marksIn = (ms: unknown): readonly Mark[] =>
  (Array.isArray(ms) ? ms : []).reduce<readonly Mark[]>(
    (set, m) => (readableMark(m) ? M[m.type].create(m.attrs ?? null) : M.unknownMark.create({ raw: m })).addToSet(set),
    [],
  );

function read(j: unknown, parent: string): PMNode {
  const inline = parent === "paragraph" || parent === "heading";
  const unknown = () => {
    // Marks put on a line part we can't read (bold over a sentence holding it) are kept beside it,
    // written back after what it came with.
    if (inline && isObj(j) && Array.isArray(j.marks)) {
      const { marks, ...rest } = j;
      return N.unknownInline.create({ raw: rest }, null, marksIn(marks));
    }
    return (inline ? N.unknownInline : N.unknownBlock).create({ raw: j });
  };
  if (!readable(j, parent)) return unknown();
  try {
    if (j.type === "text") return schema.text(j.text as string, marksIn(j.marks));
    const type = N[j.type];
    const kids = (j.content ?? []).map((c) => read(c, j.type));
    return type.createChecked(attrsIn(type, j.attrs), Fragment.from(kids), marksIn(j.marks));
  } catch {
    return unknown(); // never refuse a page: what doesn't fit is kept as it came
  }
}

/** A saved page as the editor's document. Never throws; an odd page opens as one empty line. */
export function fromJSON(json: unknown): PMNode {
  const page = isObj(json) ? json : {};
  const content = Array.isArray(page.content) ? page.content.map((j) => read(j, "doc")) : [];
  // The page's own keys a newer Dobo may add, in their order (written back as they came).
  const top = Object.keys(page);
  const x = top.join() === "format,type,content" || !top.length ? null : { ...page, content: null };
  return N.doc.create({ x }, content.length ? content : N.paragraph.create());
}

function write(n: PMNode): NodeJSON {
  if (n.isText) return { type: "text", text: n.text as string, ...marksOut(n) };
  if (n.type === N.unknownBlock) return n.attrs.raw as NodeJSON;
  if (n.type === N.unknownInline) return n.marks.length && isObj(n.attrs.raw) ? { ...(n.attrs.raw as Record<string, unknown>), ...marksOut(n) } as NodeJSON : (n.attrs.raw as NodeJSON);
  const out: NodeJSON = { type: n.type.name }, a = attrsOut(n);
  // (A link is saved with the name its thing has now: for the day it's gone, and for exports.)
  if (a && n.type === N.thing) {
    const name = thingSaved(n.attrs);
    if (name !== n.attrs.name) a.name = name;
  }
  if (a) out.attrs = a;
  if (n.childCount) {
    out.content = [];
    n.forEach((c) => out.content?.push(write(c)));
  }
  return Object.assign(out, marksOut(n));
}
const marksOut = (n: PMNode): { marks?: MarkJSON[] } =>
  n.marks.length
    ? { marks: n.marks.map((m) => (m.type === M.unknownMark ? (m.attrs.raw as MarkJSON) : m.type.spec.attrs ? { type: m.type.name, attrs: { ...m.attrs } } : { type: m.type.name })) }
    : {};

/** The editor's document as a saved page. */
export function toJSON(doc: PMNode): PageDoc {
  const content: NodeJSON[] = [];
  doc.forEach((c) => content.push(write(c)));
  const x = doc.attrs.x as Attrs | null;
  if (!x) return { format: FORMAT, type: "doc", content };
  const out: Attrs = {};
  for (const k in x) out[k] = k === "content" ? content : k === "format" ? FORMAT : k === "type" ? "doc" : x[k];
  for (const [k, v] of [["format", FORMAT], ["type", "doc"], ["content", content]] as const) if (!Object.hasOwn(out, k)) out[k] = v;
  return out as PageDoc;
}

/** A page made by a newer Dobo: read it, never save over it (D14). */
export function isNewer(json: unknown): boolean {
  if (!isObj(json) || json.format === undefined) return false;
  return typeof json.format !== "number" || json.format > FORMAT;
}
