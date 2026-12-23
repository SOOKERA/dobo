// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The writing's saved form: what a page holds, and the names that are part of it for good.
// No ProseMirror here: the board, the store, the still page and an iPhone app read these.

/** The page format this Dobo writes. A page whose number is above it opens for reading only and
 * is never saved over (D14); Rust's door (pages.rs) refuses it too. */
export const FORMAT = 1;

/** A mark on some words, as saved. */
export interface MarkJSON {
  type: string;
  attrs?: Record<string, unknown>;
}

/** A piece of a page, as saved: a block, a line part or words. Keys a newer Dobo adds are kept. */
export interface NodeJSON {
  type: string;
  attrs?: Record<string, unknown>;
  content?: NodeJSON[];
  marks?: MarkJSON[];
  text?: string;
}

/** A whole page, as saved in `pages.doc`: the format number first, then the blocks. */
export interface PageDoc {
  format: number;
  type: "doc";
  content: NodeJSON[];
  [newer: string]: unknown;
}

/** What `load_all` gives for each page at start: never its doc (the page asks when it opens). */
export interface PageInfo {
  /** The `things` address the page is kept under, never the note id. */
  address: string;
  note: number;
  format: number;
  rev: number;
  /** Its first words, for a card with only writing and for Search. */
  summary: string;
  /** How much it holds (0: nothing written; a note can then be dropped with its page). */
  holds: number;
  /** What it is ("This is a… Book"), a kind's id (src/lib/types.ts `ThingKind`). A page may have
   * one with nothing written: it is then at revision 0. */
  kind: string | null;
  /** Goes up at each change of its kind or details (`rev` is the writing's alone). */
  krev: number;
  /** How many details are filled, those of another or a removed kind too. */
  details: number;
  /** Its first picture's stored name (a list's cards). */
  cover: string | null;
}

/** Every block this Dobo knows. Anything else is kept whole and shown as "made by a newer Dobo". */
export const BLOCKS = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "tickList",
  "tickItem",
  "blockquote",
  "toggle",
  "divider",
  "picture",
  "file",
  "bookmark",
  "list",
] as const;
export type BlockName = (typeof BLOCKS)[number];

/** Parts of a line. */
export const INLINES = ["text", "hardBreak", "thing"] as const;
export type InlineName = (typeof INLINES)[number];

/** Marks, in the order they nest (the outermost first), the editor's and the still page's alike. */
export const MARKS = ["link", "bold", "italic", "underline", "colour"] as const;
export type MarkName = (typeof MARKS)[number];

/** The 8 colours, saved by name: "blue" for the words, "blue-bg" behind them (D5). Never a hex in
 * a page, so each look draws them its own way (page.css). */
export const COLOURS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "red"] as const;
export type Colour = (typeof COLOURS)[number];
export type ColourName = Colour | `${Colour}-bg`;
export const COLOUR_NAMES: readonly ColourName[] = [...COLOURS, ...COLOURS.map((c) => `${c}-bg` as const)];

/** Heading levels 1 to 3 (the page's own title stands above them). */
export type HeadingLevel = 1 | 2 | 3;

/** What the block menu and the typed starts make (D4). */
export const KINDS = [
  "text",
  "h1",
  "h2",
  "h3",
  "bullet",
  "numbers",
  "ticks",
  "toggle",
  "toggle-h1",
  "toggle-h2",
  "toggle-h3",
  "quote",
  "divider",
] as const;
export type BlockKind = (typeof KINDS)[number];

/** A picture or a file the page refers to: only the SHA-256 name of its bytes, never a path
 * (`page-pictures`), so a moved data folder needs no repointing. */
export const STORED_NAME = /^[0-9a-f]{64}(\.[a-z0-9]{1,8})?$/;

/** A thing's lasting address, a kind's id, a detail's: 32 hex digits (things.rs). */
export const ADDRESS = /^[0-9a-f]{32}$/;

// ---- A list in a page ----

/** A list's columns that aren't details: the note's name, where it lives, and what its tasks say. */
export const LIST_COLUMNS = ["name", "where", "progress", "next", "status"] as const;
/** A detail's id, or one of `LIST_COLUMNS`. */
export type ListColumn = string;
export const LIST_IS = ["is", "not", "has", "before", "after", "empty", "filled", "ticked", "unticked"] as const;
export const LIST_FOOT = ["sum", "average", "smallest", "largest", "count", "ticked"] as const;

/** What a list shows and how, all of it saved in the page. (An attribute at its default isn't
 * written; `columns` null: the kind's details that aren't quiet.) */
export interface ListSettings {
  id: string;
  of: { kind: string } | { board: string };
  name: string;
  view: "table" | "cards";
  sort: { by: ListColumn; down?: boolean }[];
  /** All of them must hold. `to`: words, a number, or "today". */
  where: { col: ListColumn; is: (typeof LIST_IS)[number]; to?: string | number }[];
  columns: { col: ListColumn; w?: number }[] | null;
  foot: Record<ListColumn, (typeof LIST_FOOT)[number]>;
  archived: boolean;
}

/** A page that holds only an empty line: what a new page is. */
export const emptyPage = (): PageDoc => ({ format: FORMAT, type: "doc", content: [{ type: "paragraph" }] });
