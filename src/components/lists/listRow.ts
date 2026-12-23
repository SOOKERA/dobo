// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A table's row as HTML, written at once (a component for each cell costs twice as much), and what its
// columns ask for their width. Its looks: list.css, whose names are its own (`lt-`).
import { esc, cellHtml, signHtml, thingHtml } from "../../lib/cellHtml";
import { cellWords, showCell, showDate, showNumber, sortOf } from "../../lib/cells";
import { i18n, t } from "../../lib/i18n.svelte";
import { notePath, thingLook } from "../../lib/links.svelte";
import { PAD, type WidthAsk } from "../../lib/listColumns";
import { look } from "../../lib/look.svelte";
import { noteTitle } from "../../lib/names";
import { swatchOf } from "../../lib/palette";
import { store } from "../../lib/store.svelte";
import { STANDING_WORDS, boardCellHtml } from "./boardCells";
import type { ListData, ListLine } from "../../lib/lists.svelte";
import type { Cell, Note, ThingField } from "../../lib/types";
import type { ListColumn } from "../../lib/writing/types";

/** A row's height (px): its words on one line, cut with "…". */
export const ROW = 46;

export interface TableColumn {
  col: ListColumn;
  name: string;
  field?: ThingField;
  w?: number;
  /** Figures, lined up on their last one. */
  right: boolean;
}

// ---- As wide as their words ----

let pen: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number>();
const BODY = "400 14px";
const CHIP = "500 12.5px";
const HEAD = "500 13px";
/** How wide some words are, drawn so (px). */
export function wide(words: string, font = BODY): number {
  if (!words) return 0;
  const key = `${font}|${words}`;
  let w = known.get(key);
  if (w === undefined) {
    if (pen === undefined) pen = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (pen) pen.font = `${font} "Inter Variable", "Segoe UI", system-ui, sans-serif`;
    w = pen ? pen.measureText(words).width : words.length * 7.5;
    if (known.size > 4000) known.clear();
    known.set(key, w);
  }
  return w;
}
/** The fonts came after some words were measured: measured again. */
export const forgetWidths = (): void => known.clear();

/** Beside a head's name: the arrow of the order, kept free for it so that sorting moves nothing. */
const ARROW = 18;
const CALC = 13;
const CHIP_PAD = 18;

/** What a column asks: as wide as what is in it, the names and the words more if there is room. */
export function askOf(c: TableColumn, lines: readonly ListLine[]): WidthAsk {
  const head = Math.ceil(wide(c.name, HEAD) + ARROW + (c.field?.type === "calc" ? CALC : 0)) + 2 * PAD;
  const fit = (w: number, most = 320) => Math.max(head, Math.min(most, Math.ceil(w) + 2 * PAD));
  const is = ((): WidthAsk => {
    switch (c.col) {
      case "name": {
        // (Little room, docked: no less than its longest name needs, its sign and its padding, between 112
        // and 168, so the others keep theirs.)
        let longest = 0;
        for (const l of lines) longest = Math.max(longest, wide(noteTitle(l.note), "600 14px"));
        return { min: Math.min(168, Math.max(112, Math.ceil(longest) + 28 + PAD + 2)), base: 230, grow: 3 };
      }
      case "where":
        return { min: fit(64), base: fit(96), grow: 0.5 };
      case "progress":
        return { min: 168, base: 240, grow: 1 };
      case "next":
        // (« Aujourd’hui 17:00 » whole.)
        return { min: fit(124), base: fit(124), grow: 0 };
      case "status": {
        // (Its longest word in the language shown, with its badge's padding: « Pas commencé » whole.)
        const w = Math.max(96, ...Object.values(STANDING_WORDS).map((k) => wide(t(k), "600 12.5px") + 2 * 9 + 2));
        return { min: fit(w), base: fit(w), grow: 0 };
      }
    }
    const f = c.field!;
    switch (sortOf(f)) {
      case "number": {
        // (Its widest figures: the largest, the smallest, and each with the decimals it may have.)
        let [least, most] = [0, 0];
        for (const l of lines) {
          const n = l.cells[f.id];
          if (typeof n === "number") [least, most] = [Math.min(least, n), Math.max(most, n)];
        }
        // (The cents one of them has, all of them may.)
        const cents = f.options.decimals ? 0.1 ** f.options.decimals : 0;
        const w = Math.max(...[least - cents, most + cents].map((n) => wide(showNumber(n, f.options), "600 14px")));
        return { min: fit(w + 2), base: fit(w + 2), grow: 0 };
      }
      case "date": {
        const w = wide(showDate("2019-09-30", { now: store.now })) + 2;
        return { min: fit(w), base: fit(w), grow: 0 };
      }
      case "tick":
        return { min: fit(16), base: fit(16), grow: 0 };
      case "choice": {
        const w = Math.max(40, ...(f.options.choices ?? []).map((x) => wide(x.name, CHIP) + CHIP_PAD)) + 2;
        return { min: fit(Math.min(w, 90)), base: fit(w, 200), grow: 0 };
      }
      case "things":
        return { min: Math.max(head, 128), base: Math.max(head, 180), grow: 1.5 };
      case "web":
        return { min: Math.max(head, 112), base: Math.max(head, 150), grow: 1 };
      default:
        return { min: Math.max(head, 112), base: Math.max(head, 150), grow: 2 };
    }
  })();
  return c.w == null ? is : { ...is, w: c.w };
}

// ---- Its cells ----

const dotOf = (n: Note): string => {
  const s = swatchOf(n, store.custom);
  return look.dark ? s.dark.dot : s.light.dot;
};

/** Several things in one cell: as many as it holds whole, then "+2" (their names in its tip). */
function thingsHtml(of: readonly string[], room: number): string {
  const all = of.flatMap((a) => {
    const is = thingLook(a);
    return is ? [{ a, is }] : [];
  });
  if (all.length < 2) return all.map((x) => thingHtml(x.a, x.is)).join("");
  const sign = (s: string) => (s === "board" ? 13 : s === "note" ? 8 : 16) + 6;
  const each = all.map((x) => wide(x.is.name, CHIP) + sign(x.is.sign) + CHIP_PAD + 1);
  let [at, n] = [0, 0];
  for (; n < all.length; n++) {
    const more = n < all.length - 1 ? 6 + wide(`+${all.length - n - 1}`, CHIP) + 4 : 0;
    const to = at + (n ? 6 : 0) + each[n];
    if (n && to + more > room) break;
    at = to;
  }
  const left = all.length - n;
  const names = all.map((x) => x.is.name).join(", ");
  return all.slice(0, n).map((x) => thingHtml(x.a, x.is)).join("") + (left ? `<span class="lt-more" data-tip="${esc(names)}" aria-label="${esc(all.slice(n).map((x) => x.is.name).join(", "))}">+${left}</span>` : "");
}

/** What a column says of a line, in words (a copy, a screen reader). */
export function lineWords(l: ListLine, c: Pick<TableColumn, "col" | "field">, data: ListData, cells = l.cells): string {
  if (c.field) return cellWords(c.field, cells[c.field.id], thingLook, { now: store.now });
  if (c.col === "name") return noteTitle(l.note);
  if (c.col === "where") return notePath(l.note).join(" › ");
  const f = data.facts(l);
  if (!f.standing) return "";
  if (c.col === "progress") return t("{a} of {b}", { a: f.done, b: f.all });
  // (The words its cell draws, without their drawing.)
  return boardCellHtml(c.col as "next" | "status", f, { colour: "", now: store.now })
    .replace(/<[^>]*>/g, "")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

/** One line's cells. `cells`: its details as they show now (one just typed included). */
export function rowHtml(l: ListLine, cols: readonly TableColumn[], sizes: readonly number[], data: ListData, cells: Readonly<Record<string, Cell>>): string {
  void i18n.lang;
  let out = "";
  for (const [i, c] of cols.entries()) {
    let [html, kind] = ["", c.col];
    if (c.field) {
      const cell = cells[c.field.id];
      kind = c.field.type === "calc" ? `calc${c.field.options.unit ? " sum" : ""}` : "detail";
      html = Array.isArray(cell) && cell.length > 1 ? thingsHtml(cell, sizes[i] - 2 * PAD) : cellHtml(c.field, cell, thingLook, { now: store.now });
      // (An empty tick nobody can turn says nothing: a calculation that gives none.)
      if (c.field.type === "calc" && cell === undefined && showCell(c.field, cell).as === "tick") html = "";
    } else if (c.col === "name") {
      const is = store.kindOf(l.note);
      const away = l.note.archived ? `<span class="lt-away">${esc(t("In the Archive"))}</span>` : "";
      html = `<span class="lt-sign">${signHtml({ name: "", sign: is?.symbol || "note", colour: dotOf(l.note) })}</span><span class="lt-open dc-t" data-open role="link">${esc(noteTitle(l.note))}</span>${away}`;
    } else if (c.col === "where") {
      const path = notePath(l.note);
      const at = store.whereOf(l.note);
      const board = at.at === "board" || at.at === "home" ? ` data-board="${at.id}"` : "";
      html = `<span class="lt-where dc-t"${board}${path.length > 1 ? ` data-tip="${esc(path.join(" › "))}"` : ""}>${esc(path.at(-1) ?? "")}</span>`;
    } else html = boardCellHtml(c.col as "progress" | "next" | "status", data.facts(l), { colour: dotOf(l.note), now: store.now });
    out += `<div class="lt-c k-${kind}${c.right ? " right" : ""}" role="${c.col === "name" ? "rowheader" : "gridcell"}" aria-colindex="${i + 1}" tabindex="-1" data-c="${esc(c.col)}">${html}</div>`;
  }
  return out;
}
