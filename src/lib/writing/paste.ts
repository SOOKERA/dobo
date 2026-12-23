// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What comes from elsewhere is read in a lifeless copy (nothing loads, nothing runs), tidied, then
// squeezed through our own pieces (schema.ts): whatever has no place in a page (web pictures,
// styles, scripts, a stranger's data attributes) is gone, never fetched. Word's lists, Notion's
// ticks, toggles, colours and bookmarks, the web's task lists and <details> keep their shape.
// Dobo's own copies (they carry setup.clipboardMark) come back whole: pictures, files, ids anew;
// never a local path on the clipboard, nor one taken from it (ownCopy).
import { Fragment, Slice, type Node as PMNode } from "prosemirror-model";
import { N, M, schema } from "./schema";
import { carriedBy, carry } from "./carried";
import { safeHref, specs, type Attrs, type Spec } from "./dom";
import { listSettings, listText, thingName, thingSaved } from "./pieces";
import { setup } from "./setup";
import { COLOURS, STORED_NAME, type NodeJSON } from "./types";

const TICK = /^\s*\[( |x|X|)\]\s*/;
const BOX = /^\s*([☐☑☒✓✔□■])\s*/u;
const COPY_ATTR = "data-dobo-copy";

/** The mark Dobo's copies carry (clipboardSerializer, editor.ts), as an element tidy removes. */
export function copyMarker(doc: Document): HTMLElement {
  const s = doc.createElement("span");
  s.setAttribute(COPY_ATTR, setup.clipboardMark);
  return s;
}

// ---- Notion (its export and its copies): read from its classes before they go ----
const NOTION_COLOUR: Record<string, string> = { teal: "green", pink: "red" };
function notionColour(cls: string): string | null {
  const m = /(?:^|\s)(?:highlight|block-color)-([a-z]+?)(_background)?(?:\s|$)/.exec(cls);
  if (!m || m[1] === "default") return null;
  const c = NOTION_COLOUR[m[1]] ?? m[1];
  return (COLOURS as readonly string[]).includes(c) ? c + (m[2] ? "-bg" : "") : null;
}
function ours(e: Element): Element {
  e.setAttribute("data-ours", "");
  return e;
}
function make(doc: Document, tag: string, cls?: string): HTMLElement {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  return ours(e) as HTMLElement;
}
function wrapKids(doc: Document, el: Element, colour: string) {
  const s = make(doc, "span");
  s.setAttribute("data-colour", colour);
  s.append(...el.childNodes);
  el.append(s);
}

/** <details> (Notion's toggles, the web's) as our toggle: its summary the first line. */
function toggles(doc: Document, body: HTMLElement) {
  // Notion wraps each toggle in a one-line bullet list of its own
  for (const ul of [...body.querySelectorAll("ul.toggle, ol.toggle")]) {
    const parts: Node[] = [];
    for (const li of [...ul.children]) parts.push(...li.childNodes);
    ul.replaceWith(...parts);
  }
  for (const d of [...body.querySelectorAll("details")].reverse()) {
    const t = make(doc, "div", "toggle"), inner = make(doc, "div", "in"), sum = d.querySelector(":scope > summary");
    t.setAttribute("data-open", String(d.hasAttribute("open")));
    const head = sum?.querySelector("h1, h2, h3, h4, h5, h6");
    let first: HTMLElement;
    if (head) {
      first = doc.createElement(head.localName);
      first.append(...head.childNodes);
    } else {
      first = doc.createElement("p");
      if (sum) first.append(...sum.childNodes);
    }
    sum?.remove();
    inner.append(first, ...d.childNodes);
    t.append(inner);
    d.replaceWith(t);
  }
}

function notion(doc: Document, body: HTMLElement) {
  for (const ul of body.querySelectorAll("ul.to-do-list"))
    for (const li of ul.children) {
      const box = li.querySelector(":scope > .checkbox, :scope > div > .checkbox");
      if (!box) continue;
      li.setAttribute("data-tick", String(box.classList.contains("checkbox-on")));
      box.remove();
    }
  for (const f of [...body.querySelectorAll("figure.bookmark")]) {
    const a = f.querySelector("a[href]"), href = safeHref(a?.getAttribute("href"));
    if (!href) continue;
    const card = make(doc, "div", "bookmark"), title = make(doc, "span", "title");
    card.setAttribute("data-href", href);
    title.textContent = f.querySelector(".bookmark-title")?.textContent?.trim() ?? "";
    card.append(title);
    f.replaceWith(card);
  }
  for (const f of [...body.querySelectorAll("figure.callout")]) {
    // a callout moves as a quote (notion-count.md); its icon stays behind
    f.querySelector(".icon")?.closest("div")?.remove();
    const q = make(doc, "blockquote");
    q.append(...f.childNodes);
    f.replaceWith(q);
  }
  for (const e of body.querySelectorAll("[class*='highlight-'], [class*='block-color-']")) {
    const c = notionColour(e.getAttribute("class") ?? "");
    if (!c) continue;
    if (/^(mark|span)$/.test(e.localName)) {
      const s = make(doc, "span");
      s.setAttribute("data-colour", c);
      s.append(...e.childNodes);
      e.replaceWith(s);
    } else if (/^(p|h[1-6]|li|summary)$/.test(e.localName)) wrapKids(doc, e, c);
  }
  for (const s of body.querySelectorAll("span[style*='border-bottom']")) {
    if (!/border-bottom:\s*0?\.05em solid/i.test(s.getAttribute("style") ?? "")) continue;
    const u = doc.createElement("u");
    u.append(...s.childNodes);
    s.replaceWith(u);
  }
}

/** Word: paragraphs that only look like a list. */
function wordLists(body: HTMLElement) {
  const stack: { level: number; el: HTMLElement }[] = [];
  for (const p of [...body.querySelectorAll("p")]) {
    const m = /mso-list:\s*l\d+\s+level(\d+)/i.exec(p.getAttribute("style") ?? "");
    if (!m) {
      stack.length = 0;
      continue;
    }
    const level = +m[1];
    const sign = [...p.querySelectorAll("span")].find((s) => /mso-list:\s*Ignore/i.test(s.getAttribute("style") ?? ""));
    const signText = sign?.textContent ?? "";
    const tag = /^\s*(\d+|[a-z]{1,4})[.)]/i.test(signText) ? "ol" : "ul";
    const ticked = /[☒☑✓✔■]/u.test(signText) ? "true" : /[☐□]/u.test(signText) ? "false" : null;
    sign?.remove();
    while (stack.length && stack[stack.length - 1].level > level) stack.pop();
    let top = stack[stack.length - 1];
    if (!top || top.level < level || top.el.localName !== tag) {
      const el = p.ownerDocument.createElement(tag);
      if (top && top.level === level) stack.pop();
      const parent = stack[stack.length - 1]?.el.lastElementChild;
      if (parent) parent.append(el);
      else p.before(el);
      stack.push((top = { level, el }));
    }
    const li = p.ownerDocument.createElement("li"), q = p.ownerDocument.createElement("p");
    if (ticked) li.setAttribute("data-tick", ticked);
    q.append(...p.childNodes);
    li.append(q);
    top.el.append(li);
    p.remove();
  }
}

/** A tick is a list line that says so: Notion's "[ ] ", a checkbox, Google Docs' role, a ☐. */
function ticks(body: HTMLElement) {
  for (const li of body.querySelectorAll("li")) {
    if (li.hasAttribute("data-tick")) {
      li.setAttribute("data-checked", li.getAttribute("data-tick") as string);
      li.removeAttribute("data-tick");
      li.className = "tick";
      ours(li);
      continue;
    }
    const box = li.querySelector(":scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox], :scope > label > input[type=checkbox]");
    const role = li.getAttribute("role") === "checkbox" ? li.getAttribute("aria-checked") === "true" : null;
    const walk = li.ownerDocument.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    let t = walk.nextNode() as Text | null;
    while (t && !t.data.trim()) t = walk.nextNode() as Text | null;
    const inLi = t && t.parentElement?.closest("li") === li;
    const m = !box && role === null && inLi && t ? (TICK.exec(t.data) ?? BOX.exec(t.data)) : null;
    if (!box && role === null && !m) continue;
    if (m && t) t.data = t.data.slice(m[0].length);
    const checked = box ? box.hasAttribute("checked") : role !== null ? role : /[xX☑☒✓✔■]/u.test(m?.[1] ?? "");
    li.className = "tick";
    li.setAttribute("data-checked", String(checked));
    ours(li);
    box?.remove();
  }
  for (const list of [...body.querySelectorAll("ul, ol")]) {
    // a list is ticks or it isn't: split where it changes
    let run: Element | null = null, kind: boolean | null = null;
    for (const li of [...list.children]) {
      const k = li.localName === "li" && li.classList.contains("tick");
      if (!run || k !== kind) {
        // (ticks are always a <ul class="ticks">, even from an <ol>: no stray numbered line)
        run = k ? ours(list.ownerDocument.createElement("ul")) : (list.cloneNode(false) as Element);
        run.className = k ? "ticks" : "";
        list.before(run);
        kind = k;
      }
      run.append(li);
    }
    if (run) list.remove();
  }
}

// ---- What names something outside the page never goes on the clipboard, which any app can read: a
// file's path, the address a link names, what a list gathers. They stay in this window's memory
// (carried.ts); Dobo's own paste puts them back from there. ----

/** A file card as a copy carries it: as drawn, minus its paths (the folder line too), plus the
 * name its paths are kept under (clipboardSerializer, editor.ts). */
export function copiedFile(a: Attrs): Spec {
  const path = a.file ? null : ((a.path as string | null) ?? null), origin = (a.origin as string | null) ?? null;
  const ref = path || origin ? carry({ path, origin }) : null;
  const [tag, attrs, ...rest] = specs.file({ ...a, path: null, origin: null }) as [string, Attrs, ...unknown[]];
  return [tag, { ...attrs, "data-ref": ref }, ...rest];
}
/** A link to a thing: its name, as any app takes it. */
export const copiedThing = (a: Attrs): Spec => ["span", { class: "thing", "data-ref": carry({ thing: { ...a, name: thingSaved(a) } }) }, thingName(a)];
/** A list: its table of words when there is one, else its name. */
export function copiedList(a: Attrs): Spec {
  const table = setup.listTable?.(listSettings(a)), row = (r: string[], cell: string) => ["tr", ...r.map((c) => [cell, c])];
  return [
    "div",
    { class: "list-block", "data-ref": carry({ list: { ...a } }) },
    table?.length ? ["table", ["tbody", row(table[0], "th"), ...table.slice(1).map((r) => row(r, "td"))]] : ["p", listText(a)],
  ] as Spec;
}

/** A piece kept whole (a newer Dobo's), as a copy carries it and a paste brings it: a file inside
 * loses its paths, a link and a list what they name (their names stay, as words). */
export function noPaths(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(noPaths);
  if (!v || typeof v !== "object") return v;
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, noPaths(x)]));
  if (o.type === "file" && o.attrs && typeof o.attrs === "object") {
    const { path: _p, origin: _o, ...rest } = o.attrs as Attrs;
    o.attrs = rest;
  }
  if ((o.type === "thing" || o.type === "list") && o.attrs && typeof o.attrs === "object") {
    const { name } = o.attrs as Attrs, text = typeof name === "string" && name ? name : "…";
    return o.type === "thing" ? { type: "text", text, ...(o.marks ? { marks: o.marks } : {}) } : { type: "paragraph", content: [{ type: "text", text }] };
  }
  return o;
}

/** A newer Dobo's piece: out without what it names outside the page, whole again in this window. */
export function copiedRaw(type: "unknownBlock" | "unknownInline", raw: unknown): Spec {
  const [tag, attrs, ...rest] = specs[type]({}, noPaths(raw)) as [string, Attrs, ...unknown[]];
  return [tag, { ...attrs, "data-ref": carry({ raw }) }, ...rest];
}

/** Dobo's own copy, as it comes back. Its mark only says "Dobo made this": it is lasting, and any
 * app the copy went to could read it, so nothing that reaches outside the notes is taken on its
 * word. Pictures and kept files come back by their SHA-256 names (only Dobo's own, harmless made
 * up); a file link, a link to a thing and a list only from this window's own copy (else its name,
 * as words: the schema reads them by `data-ref` alone), and so inside a piece kept whole (a newer
 * Dobo's); no script, frame or "on…" handler. */
function ownCopy(doc: Document, body: HTMLElement) {
  for (const e of body.querySelectorAll("script, style, link, meta, base, object, embed, iframe, frame, template, form, svg, math"))
    e.remove();
  for (const e of body.querySelectorAll("*")) for (const a of [...e.attributes]) if (a.name.startsWith("on")) e.removeAttribute(a.name);
  for (const f of [...body.querySelectorAll("div.file")]) {
    const got = carriedBy(f.getAttribute("data-ref"));
    for (const a of ["data-ref", "data-path", "data-origin"]) f.removeAttribute(a);
    if (got?.path) f.setAttribute("data-path", got.path);
    if (got?.origin) f.setAttribute("data-origin", got.origin);
    if (!STORED_NAME.test(f.getAttribute("data-file") ?? "") && !got?.path) {
      const p = doc.createElement("p");
      p.textContent = f.querySelector(".name")?.textContent ?? "";
      f.replaceWith(p);
    }
  }
  // (A table inside is a list's, for other apps: here the list is itself, or its name.)
  for (const l of body.querySelectorAll("div.list-block")) if (!carriedBy(l.getAttribute("data-ref"))?.list) l.replaceWith(...l.childNodes);
  for (const u of [...body.querySelectorAll("[data-raw]")]) {
    const whole = carriedBy(u.getAttribute("data-ref"));
    u.removeAttribute("data-ref");
    if (whole && "raw" in whole) {
      u.setAttribute("data-raw", JSON.stringify(whole.raw));
      continue;
    }
    try {
      const raw = noPaths(JSON.parse(u.getAttribute("data-raw") ?? "")) as NodeJSON;
      // (A link or a list said to be a newer Dobo's piece: saved, it would be read as ours.)
      if (raw?.type === "text" || raw?.type === "paragraph") {
        const words = raw.type === "text" ? raw.text : raw.content?.map((c) => c.text ?? "").join("");
        const e = doc.createElement(raw.type === "text" ? "span" : "p");
        e.textContent = words ?? "";
        u.replaceWith(e);
      } else u.setAttribute("data-raw", JSON.stringify(raw));
    } catch {
      u.removeAttribute("data-raw");
    }
  }
}

/** Pasted HTML, tidied: Dobo's own copies as they are (minus the mark and any path: ownCopy), a
 * stranger's reduced to the pieces a page holds. */
export function tidy(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html"), body = doc.body;
  const mark = body.querySelector(`[${COPY_ATTR}]`);
  const own = mark?.getAttribute(COPY_ATTR) === setup.clipboardMark;
  for (const m of body.querySelectorAll(`[${COPY_ATTR}]`)) m.remove();
  if (own) {
    ownCopy(doc, body);
    return body.innerHTML;
  }
  for (const e of body.querySelectorAll(
    "style, script, link, meta, base, object, embed, iframe, frame, svg, math, video, audio, picture, img, template, title, noscript, canvas, button, select, textarea, form",
  ))
    e.remove();
  for (const e of body.querySelectorAll("*"))
    for (const a of [...e.attributes]) if (a.name.startsWith("data-") || a.name.startsWith("on")) e.removeAttribute(a.name);
  notion(doc, body);
  toggles(doc, body);
  for (const e of body.querySelectorAll("[class]")) if (!e.hasAttribute("data-ours")) e.removeAttribute("class");
  wordLists(body);
  ticks(body);
  for (const pre of body.querySelectorAll("pre")) {
    // code keeps its lines and its indents
    const w = doc.createTreeWalker(pre, NodeFilter.SHOW_TEXT), all: Text[] = [];
    while (w.nextNode()) all.push(w.currentNode as Text);
    for (const t of all)
      t.replaceWith(
        ...t.data
          .replace(/\n$/, "")
          .split("\n")
          .flatMap((l, i) => [...(i ? [doc.createElement("br")] : []), l.replace(/^ +| {2,}/g, (s) => " ".repeat(s.length))]),
      );
  }
  for (const tr of body.querySelectorAll("tr")) {
    // no tables yet: one line a row
    const p = doc.createElement("p");
    [...tr.children].forEach((c, i) => {
      if (i) p.append(" | ");
      for (const b of c.querySelectorAll("p, div")) b.replaceWith(...b.childNodes, " ");
      p.append(...c.childNodes);
    });
    tr.replaceWith(p);
  }
  for (const t of [...body.querySelectorAll("table")]) t.replaceWith(...t.querySelectorAll("p"));
  for (const e of body.querySelectorAll("[data-ours]")) e.removeAttribute("data-ours");
  return body.innerHTML;
}

// ---- Plain text ----
const LINE: [RegExp, string][] = [
  [/^(#{1,3})\s+(.*)$/, "heading"],
  [/^\s*[-*•]\s+\[( |x|X)\]\s+(.*)$/, "tick"],
  [/^\s*\[( |x|X)\]\s+(.*)$/, "tick"],
  [/^\s*[-*•]\s+(.*)$/, "bullet"],
  [/^\s*(\d+)[.)]\s+(.*)$/, "number"],
  [/^>\s?(.*)$/, "quote"],
  [/^\s*(---+|\*\*\*+|___+)\s*$/, "divider"],
];

/** Pasted plain text as blocks: Markdown-like starts (from Notion's or a chat's text) keep their
 * shape, a web address alone becomes a link. Words only; nothing is fetched. */
export function textSlice(text: string): Slice {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const one = lines.length === 1 ? lines[0].trim() : null;
  if (one !== null && safeHref(one) && /^https?:/i.test(one))
    return new Slice(Fragment.from(N.paragraph.create(null, schema.text(one, [M.link.create({ href: one })]))), 1, 1);
  const txt = (s: string) => (s ? schema.text(s) : null);
  const blocks: PMNode[] = [];
  const push = (list: typeof N.bulletList, item: PMNode, start?: number) => {
    const last = blocks[blocks.length - 1];
    if (last?.type === list) blocks[blocks.length - 1] = last.copy(last.content.addToEnd(item));
    else blocks.push(list.create(start !== undefined && start !== 1 ? { start } : null, item));
  };
  let structured = false;
  for (const l of lines) {
    const hit = LINE.map(([re, kind]) => [re.exec(l), kind] as const).find(([m]) => m);
    if (!hit) {
      blocks.push(N.paragraph.create(null, txt(l)));
      continue;
    }
    structured = true;
    const [m, kind] = hit as readonly [RegExpExecArray, string];
    if (kind === "heading") blocks.push(N.heading.create({ level: m[1].length }, txt(m[2])));
    else if (kind === "tick") push(N.tickList, N.tickItem.create({ checked: /x/i.test(m[1]) }, N.paragraph.create(null, txt(m[2]))));
    else if (kind === "bullet") push(N.bulletList, N.listItem.create(null, N.paragraph.create(null, txt(m[1]))));
    // (numbered from 999999 at most, as typed starts and the HTML rule: a page saved with more can't be read back)
    else if (kind === "number") push(N.orderedList, N.listItem.create(null, N.paragraph.create(null, txt(m[2]))), Math.min(+m[1], 999999));
    else if (kind === "quote") blocks.push(N.blockquote.create(null, N.paragraph.create(null, txt(m[1]))));
    else blocks.push(N.divider.create());
  }
  const frag = Fragment.from(blocks);
  if (!structured) return new Slice(frag, 1, 1);
  const open = (n: PMNode | null) => (n?.type === N.paragraph ? 1 : 0);
  return new Slice(frag, open(frag.firstChild), open(frag.lastChild));
}
