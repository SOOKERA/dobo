// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The block menu's lines (D4): the 13 kinds a line can become, then a picture and a file. The "+"
// beside an empty line and "/" at the start of one open the same menu; what's typed after "/"
// filters it by the beginnings of its words, in either language, accents and œ folded ("/tit",
// "/h2", "/case").
import type { BlockKind } from "../../lib/writing";

/** ("list": the things of a kind, or the notes of a board: which, ListPick asks.) */
export type MenuKind = BlockKind | "picture" | "file" | "list";

export interface KindLine {
  kind: MenuKind;
  /** Its name (English: the key of its words). */
  label:
    | "Text"
    | "Heading 1"
    | "Heading 2"
    | "Heading 3"
    | "Bulleted list"
    | "Numbered list"
    | "Tick list"
    | "Toggle"
    | "Toggle heading 1"
    | "Toggle heading 2"
    | "Toggle heading 3"
    | "Quote"
    | "Divider"
    | "Picture"
    | "File"
    | "List";
  /** What it looks like, small (the menu's badge). */
  glyph: string;
  /** Other words that find it, whatever the language shown (the typed starts among them). */
  also: string[];
}

export const KIND_LINES: readonly KindLine[] = [
  { kind: "text", label: "Text", glyph: "T", also: ["paragraph", "plain"] },
  { kind: "h1", label: "Heading 1", glyph: "H1", also: ["h1", "#", "title", "titre"] },
  { kind: "h2", label: "Heading 2", glyph: "H2", also: ["h2", "##", "title", "titre"] },
  { kind: "h3", label: "Heading 3", glyph: "H3", also: ["h3", "###", "title", "titre"] },
  { kind: "bullet", label: "Bulleted list", glyph: "•", also: ["-", "*", "ul", "bullet", "puces"] },
  { kind: "numbers", label: "Numbered list", glyph: "1.", also: ["1.", "ol", "number", "numéro"] },
  { kind: "ticks", label: "Tick list", glyph: "☐", also: ["[]", "todo", "to-do", "checkbox", "check", "case", "cocher"] },
  { kind: "toggle", label: "Toggle", glyph: "▸", also: [">>", "fold", "replier"] },
  { kind: "toggle-h1", label: "Toggle heading 1", glyph: "▸1", also: ["toggle", "fold", "replier"] },
  { kind: "toggle-h2", label: "Toggle heading 2", glyph: "▸2", also: ["toggle", "fold", "replier"] },
  { kind: "toggle-h3", label: "Toggle heading 3", glyph: "▸3", also: ["toggle", "fold", "replier"] },
  { kind: "quote", label: "Quote", glyph: "“", also: [">", "citation", "blockquote"] },
  { kind: "divider", label: "Divider", glyph: "—", also: ["---", "hr", "line", "ligne", "séparateur"] },
  { kind: "picture", label: "Picture", glyph: "", also: ["image", "img", "photo", "picture"] },
  { kind: "file", label: "File", glyph: "", also: ["file", "fichier", "attach", "joindre", "piece", "jointe", "document", "pdf"] },
  { kind: "list", label: "List", glyph: "", also: ["table", "tableau", "database", "base", "board", "view", "vue"] },
];

/** Folded for finding: small letters, no accents, œ and æ spelled out. */
export const foldWord = (s: string): string =>
  s
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

/** The lines `query` finds (all of them for nothing typed), in the menu's order: a name's
 * beginning first, then a beginning of one of its words or of another word for it. `name` gives a
 * line's words in the language shown. */
export function findKinds(query: string, name: (l: KindLine) => string): KindLine[] {
  const q = foldWord(query.trim());
  if (!q) return [...KIND_LINES];
  const first: KindLine[] = [];
  const then: KindLine[] = [];
  for (const l of KIND_LINES) {
    const shown = foldWord(name(l));
    const words = [...shown.split(/[\s'’-]+/), ...l.also.map(foldWord), foldWord(l.label), l.kind];
    if (shown.startsWith(q)) first.push(l);
    else if (words.some((w) => w.startsWith(q))) then.push(l);
  }
  return [...first, ...then];
}
