// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the writing needs from the rest of Dobo, given once (B3 calls configureWriting when the page
// view starts): its words, where a stored picture is shown from, and the mark its own copies carry.
// No Svelte and no store here, so the editor's file stays apart from the board's code.
import type { DrawList } from "./pieces";
import type { ListSettings } from "./types";

/** Every word the writing itself shows (English keys; French in i18n/fr-writing.ts). */
export type WritingKey =
  | "Done"
  | "Fold"
  | "Unfold"
  | "Made by a newer Dobo"
  | "Kept with your notes"
  | "Page text"
  | "Added · {date}"
  | "{n} bytes"
  | "{n} KB"
  | "{n} MB"
  | "{n} GB";

/** What a link shows of the thing it names, as that is now. */
export interface ThingLook {
  name: string;
  /** Its sign: "board", "note" (a dot), or its kind's symbol by its name. */
  sign: string;
  /** A kind's own board ("Books"): that kind's symbol, drawn in line where a board's square is, as the
   * sidebar draws it (Icon.svelte's name). */
  symbol?: string;
  /** Its colour, in the look shown (CSS). */
  colour?: string;
  /** Put away: it still opens (marked), or the Trash opens on it (grey). */
  away?: "" | "archive" | "trash";
}

export type WritingParams = Record<string, string | number>;

export interface WritingSetup {
  /** The app's t(): the words in the current language, placeholders filled. */
  t: (key: WritingKey, params?: WritingParams) => string;
  lang: "en" | "fr";
  /** Where a picture kept under its SHA-256 name is shown from (its board-size copy). */
  pictureUrl: (name: string) => string;
  /** Carried by what Dobo copies, so a paste knows its own (pictures, files and unknown blocks
   * come back only from Dobo's own copies; anything else is read as a stranger's). */
  clipboardMark: string;
  /** The thing at an address now; null: it is gone, and its link is plain words. Asked each time
   * a link is drawn: `refreshPieces` draws them again after a rename, a move, another look. */
  thing: (address: string) => ThingLook | null;
  /** A list now: the name of what it gathers, and how many rows it shows. Null: not known. */
  listNow: (list: ListSettings) => { name: string; rows: number } | null;
  /** A list as a table of words (its heads first), for a copy as text. */
  listTable: ((list: ListSettings) => string[][] | null) | null;
  /** Draws a list in its place (pieces.ts). Null: the quiet place is all there is. */
  drawList: DrawList | null;
}

const fill = (s: string, p?: WritingParams) => (p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m)) : s);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

export const setup: WritingSetup = {
  t: (key, params) => fill(key, params),
  lang: "en",
  pictureUrl: (name) => name,
  clipboardMark: random(),
  thing: () => null,
  listNow: () => null,
  listTable: null,
  drawList: null,
};

/** Give the writing what it needs. Anything not given keeps its value. */
export function configureWriting(given: Partial<WritingSetup>): void {
  Object.assign(setup, given);
}

/** Number formats, made once each (a new one per file card cost the still page's first draw). */
const formats = new Map<string, Intl.NumberFormat>();

/** "240 KB", « 240 Ko », "1 byte": a file's size as a card says it, never broken between the
 * number and its unit (a no-break space, in either language). */
export function sizeWords(bytes: number): string {
  const n = Math.max(0, Math.round(bytes) || 0);
  const nf = (v: number, digits: number) => {
    const key = `${setup.lang}${digits}`;
    let f = formats.get(key);
    if (!f) formats.set(key, (f = new Intl.NumberFormat(setup.lang === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: digits })));
    return f.format(v);
  };
  // (The count as a number for "1 byte" / « 1 octet »: the words' plural is picked by it.)
  const said =
    n < 1024
      ? setup.t("{n} bytes", { n: n < 1000 ? n : nf(n, 0) })
      : n < 1024 ** 2
        ? setup.t("{n} KB", { n: nf(n / 1024, 0) })
        : n < 1024 ** 3
          ? setup.t("{n} MB", { n: nf(n / 1024 ** 2, n < 10 * 1024 ** 2 ? 1 : 0) })
          : setup.t("{n} GB", { n: nf(n / 1024 ** 3, 1) });
  return said.replace(/ (?=\S+$)/, "\u00a0");
}

/** "Thu 17 Dec", « jeu. 17 déc. »: the day an "Added" heading names. */
export function dayWords(date: Date): string {
  return new Intl.DateTimeFormat(setup.lang === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", month: "short" }).format(date);
}

/** The local day, as an "Added" heading keeps it: "2026-12-17". */
export function dayKey(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
