// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a page holds that others don't: the words an Undo would take with it though no step has them
// (kept under "Not saved" first: desk.svelte.ts `put`), and those "Put it back in the page" has to
// bring, never the ones already there. By words, pictures and files: a line moved, folded, ticked or
// made bold is the same one.
import type { NodeJSON, PageDoc } from "./writing/types";

/** Blocks made of lines of their own, each kept or left out by itself. */
const LISTS = new Set(["bulletList", "orderedList", "tickList"]);
/** What only says how a block stands. */
const LOOKS = new Set(["id", "open", "done"]);

/** What a block says itself, not those inside it ("": nothing, an empty line or a divider). */
function says(n: NodeJSON): string {
  const inside = n.content ?? [];
  if (inside.some((c) => c.type === "text" || c.type === "thing" || c.type === "hardBreak")) {
    const line = inside.map((c) => (c.type === "text" ? (c.text ?? "") : c.type === "hardBreak" ? "\n" : JSON.stringify(c.attrs ?? {}))).join("");
    return line.trim() ? line : "";
  }
  if (inside.length || n.type === "divider" || n.type === "paragraph" || n.type === "heading") return "";
  // (A list of things: the same one however it is sorted or shown.)
  if (n.type === "list") return JSON.stringify(["list", n.attrs?.of ?? null]);
  const { attrs = {}, ...rest } = n;
  const own = Object.entries(attrs).filter(([k, v]) => !LOOKS.has(k) && v != null);
  return own.length || Object.keys(rest).length > 1 ? JSON.stringify([rest, own]) : "";
}

type Count = Map<string, number>;
function count(n: NodeJSON, into: Count) {
  const s = says(n);
  if (s) into.set(s, (into.get(s) ?? 0) + 1);
  for (const c of n.content ?? []) if (c.type !== "text") count(c, into);
}
const counted = (d: PageDoc): Count => {
  const all: Count = new Map();
  for (const b of Array.isArray(d.content) ? d.content : []) count(b, all);
  return all;
};

/** The blocks of `doc` that hold something none of `others` has, each whole (a list: only such lines
 * of it). Empty: they have it all. */
export function onlyIn(doc: PageDoc, others: readonly PageDoc[]): NodeJSON[] {
  // (The same line twice here, once there: one of them is only here.)
  const there: Count = new Map();
  for (const o of others) for (const [s, n] of counted(o)) there.set(s, Math.max(n, there.get(s) ?? 0));
  const isNew = (n: NodeJSON): boolean => {
    const mine: Count = new Map();
    count(n, mine);
    let found = false;
    for (const [s, k] of mine) {
      const left = there.get(s) ?? 0;
      if (left < k) found = true;
      there.set(s, Math.max(0, left - k));
    }
    return found;
  };
  const kept: NodeJSON[] = [];
  for (const b of Array.isArray(doc.content) ? doc.content : []) {
    if (!LISTS.has(b.type)) {
      if (isNew(b)) kept.push(b);
      continue;
    }
    const lines = (b.content ?? []).filter(isNew);
    if (lines.length) kept.push({ ...b, content: lines });
  }
  return kept;
}

const newId = (): string => "b" + Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");
/** The same block, as another: each one in it under an id of its own. */
function another(n: NodeJSON): NodeJSON {
  if (n.type === "text" || n.type === "thing" || n.type === "hardBreak") return n;
  return { ...n, ...(n.attrs && "id" in n.attrs ? { attrs: { ...n.attrs, id: newId() } } : {}), ...(n.content ? { content: n.content.map(another) } : {}) };
}

const isEmptyLine = (n: NodeJSON | undefined): boolean => n?.type === "paragraph" && !n.content?.length;
/** `doc` with what only `kept` has at its end. Null: it has it all. */
export function withKept(doc: PageDoc, kept: PageDoc): PageDoc | null {
  const more = onlyIn(kept, [doc]).map(another);
  if (!more.length) return null;
  const content = Array.isArray(doc.content) ? doc.content : [];
  // (In the place of the empty line a page ends with, or is made of.)
  return { ...doc, content: [...(isEmptyLine(content[content.length - 1]) ? content.slice(0, -1) : content), ...more] };
}
