// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a list's columns are called, every one it could show, and the two ways each can be ordered, in the
// words of what is in it ("A to Z", "Largest first").
import { sortOf } from "../../lib/cells";
import { t, type Key } from "../../lib/i18n.svelte";
import { fieldsOf } from "../../lib/kinds.svelte";
import type { ListData } from "../../lib/lists.svelte";
import type { ThingField } from "../../lib/types";
import type { ListColumn, ListSettings } from "../../lib/writing/types";

/** A column's name: a detail's own, else in the language shown. */
export function columnName(data: ListData, col: ListColumn): string {
  switch (col) {
    case "name":
      return data.kind ? t("Name") : t("Note");
    case "where":
      return t("Where (column)");
    case "progress":
      return t("Progress");
    case "next":
      return t("Next time");
    case "status":
      return t("Status");
    default:
      return data.field(col)?.name ?? "";
  }
}
/** Every column it could show, in their order. */
export function allColumns(data: ListData): ListColumn[] {
  const of = data.of();
  if ("board" in of) return ["name", "progress", "next", "status"];
  return ["name", ...fieldsOf(of.kind).map((f) => f.id), "where", "progress", "next"];
}

type Order = "words" | "amount" | "time" | "order";
function orderOf(col: ListColumn, f: ThingField | undefined): Order {
  if (col === "progress") return "amount";
  if (col === "next") return "time";
  if (col === "status") return "order";
  if (!f) return "words";
  const s = sortOf(f);
  return s === "number" ? "amount" : s === "date" ? "time" : s === "choice" || s === "tick" ? "order" : "words";
}
const WAYS: Record<Order, [Key, Key]> = {
  words: ["A to Z", "Z to A"],
  amount: ["Smallest first", "Largest first"],
  time: ["Earliest first", "Latest first"],
  order: ["First to last", "Last to first"],
};
/** Its two ways: as it goes up, as it goes down. */
export const sortWays = (col: ListColumn, data: ListData): [string, string] => {
  const [up, down] = WAYS[orderOf(col, data.field(col))];
  return [t(up), t(down)];
};
/** Ordered by a column for the first time: amounts from the largest, all else from the beginning; by it
 * already: the other way. */
export function sortedBy(sort: ListSettings["sort"], col: ListColumn, data: ListData): ListSettings["sort"] {
  const now = sort[0];
  const down = now?.by === col ? !now.down : orderOf(col, data.field(col)) === "amount";
  return [down ? { by: col, down } : { by: col }];
}
