// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The still page: a saved page drawn as HTML without the editor, the same elements the editor
// draws (dom.ts), so opening it moves nothing (0 px). Put it in a host whose class is the
// editor's ("writing ProseMirror"), and the editor can later take the host over in place.
// No ProseMirror here: this is in the board's own file, ≤100 ms for 6,000 words on a slow PC.
import { MARK_ORDER, markSpecs, readable, readableMark, specs, type Attrs, type Spec } from "./dom";
import { drawnIn, listHeight, listsOf, listSettings, listText, thingName } from "./pieces";
import type { MarkJSON, NodeJSON, PageDoc } from "./types";

const esc = (s: unknown) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const VOID = new Set(["br", "img", "hr", "input"]);
const SEPARATOR = '<img class="ProseMirror-separator" alt="">';

/** A spec, with the HTML of its content where the 0 is, as HTML. */
function open(spec: Spec, inner = ""): string {
  if (spec === 0) return inner;
  if (typeof spec === "string") return esc(spec);
  const [tag, ...rest] = spec;
  let attrs: Attrs = {};
  if (rest[0] && typeof rest[0] === "object" && !Array.isArray(rest[0])) attrs = rest.shift() as Attrs;
  let s = "<" + tag;
  for (const k in attrs) if (attrs[k] != null) s += ` ${k}="${esc(attrs[k])}"`;
  if (VOID.has(tag)) return s + ">";
  return s + ">" + rest.map((r) => open(r as Spec, inner)).join("") + `</${tag}>`;
}

const rank = (m: MarkJSON) => {
  const i = readableMark(m) ? MARK_ORDER.indexOf(m.type) : -1;
  return i < 0 ? MARK_ORDER.length : i;
};
const markSpec = (m: MarkJSON): Spec =>
  readableMark(m) ? markSpecs[m.type]((m.attrs ?? {}) as Attrs) : markSpecs.unknownMark({ raw: m });
/** A mark as the editor tells two apart (ProseMirror's eq: key order aside, no attributes = {}). */
const markKey = (m: MarkJSON): string =>
  JSON.stringify(readableMark(m) ? { type: m.type, attrs: m.attrs ?? {} } : { raw: m }, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Attrs)[k]])) : x,
  );
const sameMark = (a: MarkJSON, b: MarkJSON) => markKey(a) === markKey(b);

/** A part's marks as the editor holds them (ProseMirror's Mark.addToSet, json.ts marksIn): ours
 * in their order, one of each kind (the last given wins), then the unknown ones, each once. */
function markSet(given: MarkJSON[]): MarkJSON[] {
  const set: { m: MarkJSON; r: number; i: number }[] = [];
  given.forEach((m, i) => {
    const r = rank(m);
    if (r < MARK_ORDER.length - 1) {
      const j = set.findIndex((x) => x.r === r);
      if (j >= 0) set.splice(j, 1);
    } else if (set.some((x) => x.r === r && sameMark(x.m, m))) return;
    set.push({ m, r, i });
  });
  return set.sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.m);
}

/** A line's parts, marks shared by neighbours as the editor shares them, and the editor's own
 * fillers: a separator before a box that starts the line or follows another, and at the end (an
 * empty line is as tall; a line ending on a box keeps its caret). */
function inline(nodes: unknown[]): string {
  let out = "";
  const stack: { mark: MarkJSON; html: string }[] = [];
  const add = (h: string) => (stack.length ? (stack[stack.length - 1].html += h) : (out += h));
  const pop = () => {
    const t = stack.pop() as { mark: MarkJSON; html: string };
    add(open(markSpec(t.mark), t.html));
  };
  let last: "text" | "nl" | "box" | "other" | null = null, afterBox = true;
  for (const n of nodes) {
    const ok = readable(n, "paragraph");
    // (a part we can't read keeps the marks put on it, as the editor does: json.ts)
    const obj = !!n && typeof n === "object" && !Array.isArray(n);
    const given = obj && Array.isArray((n as NodeJSON).marks) ? ((n as NodeJSON).marks as MarkJSON[]) : [];
    const ms = markSet(given);
    let k = 0;
    while (k < ms.length && k < stack.length && sameMark(ms[k], stack[k].mark)) k++;
    while (stack.length > k) pop();
    for (const m of ms.slice(k)) stack.push({ mark: m, html: "" });
    // (every part but words is a box to the editor, a line break too: prosemirror-view's buffer)
    const box = !(ok && n.type === "text");
    if (box && afterBox) add(SEPARATOR);
    afterBox = box;
    if (ok && n.type === "text") {
      add(esc(n.text));
      last = /\n$/.test(String(n.text)) ? "nl" : "text";
    } else if (ok) {
      add(open(specs[n.type]((n.attrs ?? {}) as Attrs)));
      last = n.type === "thing" ? "box" : "other";
    } else {
      const raw = given.length ? (({ marks: _m, ...rest }) => rest)(n as NodeJSON) : n;
      add(open(specs.unknownInline({}, raw)));
      last = "box";
    }
  }
  if (last === "box") add(SEPARATOR);
  while (stack.length) pop();
  if (last !== "text") out += '<br class="ProseMirror-trailingBreak">';
  return out;
}

function block(n: unknown, parent: string): string {
  if (!readable(n, parent)) return open(specs.unknownBlock({}, n));
  const spec = specs[n.type]((n.attrs ?? {}) as Attrs);
  if (n.type === "paragraph" || n.type === "heading") return open(spec, inline(n.content ?? []));
  return open(spec, (n.content ?? []).map((c) => block(c, n.type)).join(""));
}

/** A saved page as still HTML. An odd or empty page draws as one empty line, as the editor does. */
export function render(json: PageDoc | null | undefined): string {
  const content = Array.isArray(json?.content) && json.content.length ? json.content : [{ type: "paragraph" }];
  return content.map((n) => block(n, "doc")).join("");
}

/** How many of a long page's first blocks fill `px` (their words' lines, roughly, at the sheet's
 * width): the still page draws those first, the rest once they're on screen. 0 for a page of
 * under 60 blocks, or when that's nearly all of it: drawn at once then. */
export function firstPart(json: PageDoc, px: number): number {
  const c = Array.isArray(json?.content) ? json.content : [];
  if (c.length < 60) return 0;
  const chars = (n: unknown): number => {
    if (!n || typeof n !== "object") return 0;
    const o = n as { text?: unknown; content?: unknown[] };
    if (readable(n, "paragraph") && n.type === "thing") return thingName(n.attrs ?? {}).length + 3;
    return (typeof o.text === "string" ? o.text.length : 0) + (Array.isArray(o.content) ? o.content.reduce<number>((a, k) => a + chars(k), 0) : 0);
  };
  let h = 0;
  for (let i = 0; i < c.length; i++) {
    const n = c[i];
    if (n?.type === "list" && readable(n, "doc")) h += listHeight(listSettings(n.attrs ?? {})) + 14;
    else h += (n?.type === "picture" ? Math.min(Number(n.attrs?.h) || 400, 700) : 26 * Math.max(1, Math.ceil(chars(n) / 70))) + 12;
    if (h >= px) return i + 1 < c.length - 20 ? i + 1 : 0;
  }
  return 0;
}

/** The words of a page, one block a line (ticks as "[x] "), for "Copy as text" and the mock's search. */
export function textOf(json: PageDoc | null | undefined): string {
  const lines: string[] = [];
  const walk = (n: NodeJSON, prefix: string) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "paragraph" || n.type === "heading") {
      lines.push(prefix + (n.content ?? []).map((c) => (c.type === "hardBreak" ? "\n" : c.type === "thing" ? thingName(c.attrs ?? {}) : (c.text ?? ""))).join(""));
      return;
    }
    if (n.type === "tickItem") prefix = n.attrs?.checked ? "[x] " : "[ ] ";
    if (n.type === "bookmark") lines.push(String(n.attrs?.title || n.attrs?.href || ""));
    if (n.type === "list" && readable(n, "doc")) lines.push(listText(n.attrs ?? {}));
    if (n.type === "file") lines.push(String(n.attrs?.name ?? ""));
    (n.content ?? []).forEach((c, i) => walk(c, i === 0 ? prefix : ""));
  };
  (json?.content ?? []).forEach((n) => walk(n, ""));
  return lines.join("\n");
}

/** The first words of a page, for a card that holds only writing. */
export function firstWords(json: PageDoc | null | undefined, max = 120): string {
  const t = textOf(json).replace(/\[[ x]\] /g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : t;
}

/** The links in `host` (a still page or an open one), as what they name is now: after a rename, a
 * move to the Trash, another look. Nothing is saved, and only what changed is touched. With the
 * page (`doc`), the places kept for lists not drawn yet too. */
export function refreshPieces(host: HTMLElement, doc?: () => PageDoc): void {
  for (const el of host.querySelectorAll<HTMLElement>(".thing[data-to]")) {
    // (Gone now: the name it showed last is the last one seen.)
    const [, attrs, ...kids] = specs.thing({ to: el.dataset.to, name: el.textContent }) as [string, Attrs, ...Spec[]];
    for (const k of ["data-gone", "data-away", "role"]) {
      if (attrs[k] == null) el.removeAttribute(k);
      else if (el.getAttribute(k) !== attrs[k]) el.setAttribute(k, String(attrs[k]));
    }
    const html = kids.map((k) => open(k)).join("");
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  const waiting = doc ? [...host.querySelectorAll<HTMLElement>(".list-block[data-id]")].filter((el) => !drawnIn(el)) : [];
  if (!waiting.length || !doc) return;
  const all = listsOf(doc());
  for (const el of waiting) {
    const a = all.get(el.dataset.id as string);
    if (a && readable({ type: "list", attrs: a }, "doc")) placeList(el, a);
  }
}

/** A list's element with the quiet place for it, as `specs.list` draws it. */
export function placeList(el: HTMLElement, a: Attrs): void {
  const [, attrs, place] = specs.list(a) as [string, Attrs, Spec];
  if (attrs["aria-label"] == null) el.removeAttribute("aria-label");
  else el.setAttribute("aria-label", String(attrs["aria-label"]));
  el.dataset.of = String(attrs["data-of"]);
  const html = open(place);
  if (el.innerHTML !== html) el.innerHTML = html;
}
