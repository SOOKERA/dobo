// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A list's filters ("Status is Read", "Deadline before today"): which lines it keeps. All of them must
// hold. What is compared is what is shown (lib/cells.ts): a number typed before a detail became a date is
// nothing there, a calculation is its result, 4.6 shown without decimals is 5. An address is looked for as it is
// shown and as it is kept, with its "https://www." or not. An export's CSV keeps the same lines (Rust,
// export/lists.rs): both are held to list.cases.json. A filter on a detail taken out, or on a choice or a thing that
// is gone, holds no line back and isn't shown (`live`): put back, it counts again.
//
// Its `to`: words · a number · a date ("2026-12-21", or "today") · a choice's id · a thing's address · where:
// a board's address, or "work", "personal", "work-inbox", "personal-inbox" · how it stands: a `Standing` ·
// progress: a share, 0 to 1.
import { asShown, cellWords, choiceNamed, dateOf, dayAt, showWeb, sortOf } from "./cells";
import { thingLook } from "./links.svelte";
import { store } from "./store.svelte";
import { STANDINGS, type Standing } from "./taskFacts";
import type { ListData, ListLine } from "./lists.svelte";
import type { Note } from "./types";
import type { ListColumn, ListSettings } from "./writing/types";

export type Filter = ListSettings["where"][number];
export type FilterIs = Filter["is"];

/** What a column holds, for a filter. */
export type FilterSort = "words" | "number" | "date" | "choice" | "tick" | "things" | "place" | "standing" | "share";
export function filterSort(col: ListColumn, data: ListData): FilterSort | null {
  switch (col) {
    case "name":
      return "words";
    case "where":
      return "place";
    case "progress":
      return "share";
    case "next":
      return "date";
    case "status":
      return "standing";
  }
  const f = data.field(col);
  if (!f) return null;
  const s = sortOf(f);
  return s === "text" || s === "web" ? "words" : s;
}
/** The ways a column can be asked about, the most asked first. */
export const FILTER_WAYS: Readonly<Record<FilterSort, readonly FilterIs[]>> = {
  words: ["has", "is", "not", "empty", "filled"],
  number: ["after", "before", "is", "not", "empty", "filled"],
  date: ["before", "after", "is", "empty", "filled"],
  choice: ["is", "not", "empty", "filled"],
  tick: ["ticked", "unticked"],
  things: ["is", "not", "empty", "filled"],
  place: ["is", "not"],
  standing: ["is", "not"],
  share: ["after", "before", "empty", "filled"],
};
/** A name is always there. */
export const waysOf = (col: ListColumn, data: ListData): readonly FilterIs[] => {
  const s = filterSort(col, data);
  return !s ? [] : col === "name" ? ["has", "is", "not"] : FILTER_WAYS[s];
};
const ALONE: readonly FilterIs[] = ["empty", "filled", "ticked", "unticked"];
/** Says it all by itself: nothing to compare with. */
export const aloneIs = (is: FilterIs): boolean => ALONE.includes(is);

/** Where a note is, as a filter keeps it: its board's address, which a rename doesn't change (null: a board
 * nothing has asked the address of yet). */
export function placeOf(n: Note): string | null {
  const w = store.whereOf(n);
  if (w.at === "main") return n.space;
  if (w.at === "inbox") return `${n.space}-inbox`;
  return store.thingOfPlace(w.id)?.address ?? null;
}
const SPOTS = ["work", "personal", "work-inbox", "personal-inbox"];

/** A filter that counts: its column is there and can be asked so, and what it names still exists. */
export function live(f: Filter, data: ListData): boolean {
  const s = filterSort(f.col, data);
  if (!s) return false;
  if (aloneIs(f.is)) return waysOf(f.col, data).includes(f.is);
  if (f.to === undefined || f.to === "") return false;
  switch (s) {
    case "words":
      return f.is === "is" || f.is === "not" || f.is === "has";
    case "number":
    case "share":
      return typeof f.to === "number" && f.is !== "has";
    case "date":
      return f.is !== "has" && (f.to === "today" || dayAt(f.to) != null);
    case "choice":
      return f.is === "has" || (choiceOf(f, data) != null && (f.is === "is" || f.is === "not"));
    case "things":
      return f.is === "has" || (thingLook(String(f.to)) != null && (f.is === "is" || f.is === "not"));
    case "place":
      return (f.is === "is" || f.is === "not") && (SPOTS.includes(String(f.to)) || store.boardSpaces.has(store.thingAt(String(f.to))?.place_id ?? -1));
    case "standing":
      return (f.is === "is" || f.is === "not") && STANDINGS.includes(f.to as Standing);
    case "tick":
      return false;
  }
}
/** The choice it names, by its id (or by its name, as a page written elsewhere may say it). */
export function choiceOf(f: Filter, data: ListData) {
  const field = data.field(f.col);
  const to = String(f.to);
  return field && (field.options.choices?.find((c) => c.id === to) ?? choiceNamed(field, to));
}

/** As words are compared: no capitals, no accents, « œ » spelled out, one space. */
const folded = (s: string): string =>
  s
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[’‘]/g, "'")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/gu, " ")
    .trim();

function holds(line: ListLine, f: Filter, data: ListData): boolean {
  const s = filterSort(f.col, data)!;
  const field = data.field(f.col);
  const cell = field && line.cells[field.id];
  if (f.is === "not") return !holds(line, { ...f, is: "is" }, data);
  // (A web address is shown short: the one typed, or copied from its field, is made as short.)
  const web = field?.type === "web";
  if (f.is === "has") {
    const says = field ? cellWords(field, cell, thingLook, { now: store.now }) : String(data.key(line, f.col) ?? "");
    const to = folded(String(f.to));
    return folded(says).includes(to) || (web && typeof cell === "string" && folded(cell).includes(to));
  }
  // (Where and how they stand can name more than one; the rest is one value.)
  if (s === "place") return placeOf(line.note) === f.to;
  if (f.is === "is" && s === "choice") return typeof cell === "string" && cell.split(/\s+/).includes(choiceOf(f, data)!.id);
  if (f.is === "is" && s === "things") return Array.isArray(cell) && cell.includes(String(f.to));
  const key = data.key(line, f.col);
  if (s === "tick") return (key === 1) === (f.is === "ticked");
  if (f.is === "empty") return key == null || key === "";
  if (f.is === "filled") return key != null && key !== "";
  if (key == null) return false;
  if (s === "standing") return STANDINGS[key as number] === f.to;
  if (s === "words") return folded(String(key)) === folded(web ? showWeb(String(f.to)) : String(f.to));
  if (s === "date") {
    const day = typeof key === "number" ? dateOf(new Date(key)) : key;
    const to = f.to === "today" ? dateOf(store.now) : String(f.to);
    return f.is === "is" ? day === to : f.is === "before" ? day < to : day > to;
  }
  const [n, to] = [Number(key), Number(f.to)].map((x) => (s === "number" && field ? asShown(x, field.options) : x));
  // (0.1 + 0.2 is 0.3 here too.)
  const same = Math.abs(n - to) <= 1e-9 * Math.max(1, Math.abs(to));
  return f.is === "is" ? same : !same && (f.is === "before" ? n < to : n > to);
}

/** Whether a line stays: every filter that counts holds. */
export const keeps = (line: ListLine, where: ListSettings["where"], data: ListData): boolean => where.every((f) => !live(f, data) || holds(line, f, data));
