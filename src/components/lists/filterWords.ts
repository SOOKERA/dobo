// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A list's filters in words: each reads as a sentence ("Status is Read", « Terminé avant le 22 nov. »), and
// the ways to ask and what there is to choose from, for the card that makes them (FilterCard.svelte).
import { showDate, showNumber } from "../../lib/cells";
import { i18n, t, tMaybe, type Key } from "../../lib/i18n.svelte";
import { notePath, thingLook } from "../../lib/links.svelte";
import { aloneIs, choiceOf, filterSort, placeOf, type Filter, type FilterIs, type FilterSort } from "../../lib/listFilter";
import type { ListData } from "../../lib/lists.svelte";
import { mainBoardName } from "../../lib/places";
import { store } from "../../lib/store.svelte";
import { STANDINGS, type Standing } from "../../lib/taskFacts";
import type { ListColumn } from "../../lib/writing/types";
import type { ThingLook } from "../../lib/writing/setup";
import { STANDING_WORDS } from "./boardCells";
import { columnName } from "./sortWords";

/** A share as the filter keeps it: to one decimal ("12.5%"), so its words say what it holds. */
const share = (n: number) => new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 }).format(n);

/** What a place kept by a filter is called. */
function placeWords(to: string): string {
  const [space, inbox] = to.split("-");
  if (space === "work" || space === "personal") return inbox ? `${mainBoardName(space)} › ${t("Inbox")}` : mainBoardName(space);
  return thingLook(to)?.name ?? "";
}
/** What it compares with, in words. */
export function toWords(f: Filter, data: ListData): string {
  switch (filterSort(f.col, data)) {
    case "number":
      return showNumber(Number(f.to), data.field(f.col)?.options);
    case "share":
      return share(Number(f.to));
    case "date":
      return f.to === "today" ? t("today") : showDate(String(f.to), { now: store.now });
    case "choice":
      return f.is === "has" ? String(f.to) : (choiceOf(f, data)?.name ?? "");
    case "things":
      return f.is === "has" ? String(f.to) : (thingLook(String(f.to))?.name ?? "");
    case "place":
      return placeWords(String(f.to));
    case "standing":
      return t(STANDING_WORDS[f.to as Standing]);
    default:
      return String(f.to ?? "");
  }
}

/** The whole filter, as it is read. */
export function filterWords(f: Filter, data: ListData): string {
  const col = columnName(data, f.col);
  const s = filterSort(f.col, data);
  if (aloneIs(f.is)) {
    const key: Record<string, Key> = { empty: "{col} is empty", filled: "{col} isn’t empty", ticked: "{col} is ticked", unticked: "{col} isn’t ticked" };
    return t(key[f.is], { col });
  }
  const to = toWords(f, data);
  const not = f.is === "not";
  if (s === "place") return t(not ? "Not in {to}" : "In {to}", { to });
  if (f.is === "has") return t("{col} contains “{to}”", { col, to });
  if (f.is === "is" || not) {
    if (s === "date") return f.to === "today" ? t("{col} is today", { col }) : t("{col} is {date}", { col, date: to });
    return t(not ? "{col} isn’t {to}" : "{col} is {to}", { col, to });
  }
  const before = f.is === "before";
  if (s === "date") {
    if (f.to === "today") return t(before ? "{col} before today" : "{col} after today", { col });
    return t(before ? "{col} before {date}" : "{col} after {date}", { col, date: to });
  }
  return t(before ? "{col} under {to}" : "{col} over {to}", { col, to });
}

/** A way to ask, on its own: what follows the column's name. */
export function wayWords(is: FilterIs | "upto" | "from", s: FilterSort): string {
  const amount = s === "number" || s === "share";
  const words: Record<FilterIs | "upto" | "from", Key> = {
    is: s === "place" ? "in (filter)" : s === "date" ? "on (filter)" : "is (filter)",
    not: s === "place" ? "not in (filter)" : "isn’t (filter)",
    has: "contains (filter)",
    before: amount ? "under (filter)" : "before (filter)",
    after: amount ? "over (filter)" : "after (filter)",
    // (A calculation's, typed: CalcWhere.)
    upto: amount ? "at most (filter)" : "on or before (filter)",
    from: amount ? "at least (filter)" : "on or after (filter)",
    empty: "empty (filter)",
    filled: "not empty (filter)",
    ticked: "ticked (filter)",
    unticked: "not ticked (filter)",
  };
  return t(words[is]);
}

export interface FilterPick {
  /** (A board nothing has asked the address of yet: `board`, its address asked as it is picked.) */
  to: string | null;
  board?: number;
  name: string;
  look?: ThingLook;
  choice?: string;
}
/** What a column can be compared with, where that is a list to pick from: the detail's choices, or the
 * things, the boards, the states there are among its lines. Null: typed. */
export function picksFor(col: ListColumn, data: ListData): FilterPick[] | null {
  const s = filterSort(col, data);
  const field = data.field(col);
  if (s === "choice") return (field?.options.choices ?? []).map((c) => ({ to: c.id, name: c.name, choice: c.colour ?? "" }));
  if (s === "standing") return STANDINGS.map((x) => ({ to: x, name: t(STANDING_WORDS[x]) }));
  const seen = new Map<string, FilterPick>();
  if (s === "things") {
    for (const l of data.lines) {
      const cell = field && l.cells[field.id];
      if (!Array.isArray(cell)) continue;
      for (const to of cell) {
        const look = seen.has(to) ? null : thingLook(to);
        if (look) seen.set(to, { to, name: look.name, look });
      }
    }
  } else if (s === "place") {
    for (const l of data.lines) {
      const to = placeOf(l.note);
      const w = store.whereOf(l.note);
      const board = w.at === "board" || w.at === "home" ? w.id : undefined;
      const key = to ?? `board ${board}`;
      if (!seen.has(key)) seen.set(key, { to, board, name: to && board == null ? placeWords(to) : tMaybe(notePath(l.note).at(-1) ?? "") });
    }
  } else return null;
  const order = new Intl.Collator(i18n.locale, { numeric: true });
  return [...seen.values()].sort((a, b) => order.compare(a.name, b.name));
}
