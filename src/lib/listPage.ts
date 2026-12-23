// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a list is to the page it stands in: the page itself ("Books"), first of all in it, or one thing
// among others ("Where it stands", under the words of Website).
import { fieldsOf } from "./kinds.svelte";
import { listSettings } from "./writing/pieces";
import type { NodeJSON, PageDoc } from "./writing/types";

const EMPTY = (n: NodeJSON | undefined): boolean => !n || (n.type === "paragraph" && !n.content?.length);
const written = (doc: PageDoc | null | undefined): NodeJSON[] => (Array.isArray(doc?.content) ? doc.content.filter((n) => !EMPTY(n)) : []);

/** A page that is first of all a list ("Books"): its sheet is wide enough for a title and eight details
 * (5-table; the trial counted 966 px), when it has that many columns, or cards: a name and four figures
 * read better close together (5-sums). Asked once, as the page is about to be drawn: words written above
 * the list later never narrow the sheet under one's hands. */
export function widePage(doc: PageDoc): boolean {
  const first = written(doc)[0];
  if (first?.type !== "list" || !first.attrs) return false;
  const l = listSettings(first.attrs);
  if (l.view === "cards") return true;
  const own = "kind" in l.of ? 1 + fieldsOf(l.of.kind).filter((f) => !f.quiet).length : 4;
  return (l.columns?.length ?? own) > 5;
}

/** In a longer page, a list shows this many lines, then "Show all 1,000": the words round it stay near. */
export const FIRST_ROWS = 25;

/** The list drawn in `block` is all there is in its page (empty lines aside): every line of it shows. */
export function aloneIn(block: Element | null | undefined): boolean {
  const page = block?.closest(".writing");
  if (!block || !page) return true;
  return block.parentElement === page && [...page.children].every((e) => e === block || (e.tagName === "P" && !e.textContent?.trim() && !e.querySelector("img, .thing")));
}
