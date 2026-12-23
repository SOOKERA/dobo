// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The totals at a list's foot ("Sum 92 h", "Average 56 €", "Done 3 of 5"): of the lines it shows, never of
// those a filter or the Archive hides. A calculation that gives none, or words kept from before, count
// as nothing. Numbers are shown as their detail is, with its unit and decimals (lib/cells.ts).
import { cellKey, showDate, showNumber, sortOf } from "./cells";
import { thingLook } from "./links.svelte";
import { i18n, t, type Key } from "./i18n.svelte";
import { store } from "./store.svelte";
import type { ListData, ListLine } from "./lists.svelte";
import type { ThingField } from "./types";
import type { ListColumn, ListSettings } from "./writing/types";

/** How many, as it is read: "8", "1,000", « 1 000 ». */
export const counted = (n: number): number | string => (n < 1000 ? n : new Intl.NumberFormat(i18n.locale).format(n));

export type FootHow = ListSettings["foot"][string];
export interface FootTotal {
  /** "Sum", "Average" ("": the words say it all: "8 in all"). */
  label: string;
  /** "5,235 €". */
  text: string;
}

/** What a column is, for its total. */
type Is = "number" | "date" | "tick" | "progress" | "other";
function isOf(col: ListColumn, f: ThingField | undefined): Is {
  if (col === "progress") return "progress";
  if (col === "next") return "date";
  if (!f) return "other";
  const s = sortOf(f);
  return s === "number" || s === "date" || s === "tick" ? s : "other";
}
/** The totals a column can have, in the order they are offered. */
export function footsFor(col: ListColumn, f: ThingField | undefined): FootHow[] {
  const all: Record<Is, FootHow[]> = {
    number: ["sum", "average", "smallest", "largest", "count"],
    date: ["smallest", "largest", "count"],
    tick: ["ticked"],
    progress: ["ticked"],
    other: ["count"],
  };
  return all[isOf(col, f)];
}
/** What a total is called: the first of some dates is "Earliest". */
export function footWord(how: FootHow, col: ListColumn, f: ThingField | undefined): Key {
  const date = isOf(col, f) === "date";
  const words: Record<FootHow, Key> = {
    sum: "Sum",
    average: "Average",
    smallest: date ? "Earliest" : "Smallest",
    largest: date ? "Latest" : "Largest",
    count: col === "name" ? "How many" : "Filled in",
    ticked: "Done (total)",
  };
  return words[how];
}

/** An average, as what it is of is written; one figure more when that has none ("4.3" for ratings), two at
 * most when it is kept as typed ("18.4 h"). */
function averaged(n: number, f: ThingField | undefined): string {
  const kept = f?.options.decimals;
  return kept == null ? showNumber(Number(n.toFixed(2)), f?.options) : showNumber(n, { ...f?.options, decimals: Math.max(1, kept) });
}

/** A column's total, ready to show (null: none asked, or nothing to total). */
export function footOf(lines: readonly ListLine[], col: ListColumn, how: FootHow | undefined, data: ListData): FootTotal | null {
  const f = data.field(col);
  if (!how || !footsFor(col, f).includes(how)) return null;
  const label = t(footWord(how, col, f));
  // (The detail looked up once, not for each of a thousand lines.)
  // (A figure is its own key: never written out for that.)
  const figure = !!f && sortOf(f) === "number";
  const key = (l: ListLine) => {
    if (!f) return data.key(l, col);
    const cell = l.cells[f.id];
    return figure && typeof cell === "number" ? cell : cellKey(f, cell, thingLook);
  };
  if (how === "ticked") {
    if (col === "progress") {
      let [done, all] = [0, 0];
      for (const l of lines) {
        const is = data.facts(l);
        done += is.done;
        all += is.all;
      }
      return all ? { label, text: t("{a} of {b}", { a: counted(done), b: counted(all) }) } : null;
    }
    return { label, text: t("{a} of {b}", { a: counted(lines.filter((l) => key(l) === 1).length), b: counted(lines.length) }) };
  }
  if (how === "count") {
    if (col === "name") return { label: "", text: t("{n} in all", { n: counted(lines.length) }) };
    return { label, text: String(counted(lines.filter((l) => key(l) != null).length)) };
  }
  const is = isOf(col, f);
  if (is === "date") {
    const keys = lines.map(key).filter((k) => k != null);
    if (!keys.length) return null;
    const one = keys.reduce((a, b) => ((how === "smallest") === a < b ? a : b));
    return { label, text: typeof one === "number" ? nextWords(one) : showDate(one, { now: store.now }) };
  }
  const all = lines.map(key).filter((k): k is number => typeof k === "number");
  if (!all.length) return null;
  if (how === "smallest") return { label, text: showNumber(Math.min(...all), f?.options) };
  if (how === "largest") return { label, text: showNumber(Math.max(...all), f?.options) };
  const sum = added(all);
  return { label, text: how === "sum" ? showNumber(sum, f?.options) : averaged(sum / all.length, f) };
}

/** The day of a time, as a date says it. */
function nextWords(at: number): string {
  const d = new Date(at);
  return showDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, { now: store.now });
}

/** A sum as it is done by hand: 0.1 and 0.2 are 0.3, whatever how many there are (what each addition loses
 * is kept aside and put back). */
export function added(all: readonly number[]): number {
  let [sum, lost] = [0, 0];
  for (const n of all) {
    const s = sum + n;
    lost += Math.abs(sum) >= Math.abs(n) ? sum - s + n : n - s + sum;
    sum = s;
  }
  return Number((sum + lost).toPrecision(15));
}
