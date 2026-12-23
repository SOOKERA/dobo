// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A table's columns, the arithmetic: how wide each is in the room there is, and what a change of them by
// hand saves. A column is as wide as what it holds asks, the names and the words taking what is left; one
// widened by hand stays as it was put. Too little room: they give way down to what still reads, then the
// table scrolls sideways.
import type { ListSettings } from "./writing/types";

export type Columns = NonNullable<ListSettings["columns"]>;
/** Between a cell's edge and its words, each side (px); the first starts, and the last ends, at the table's
 * own edge. */
export const PAD = 12;
/** What the names, which stay in place over the others, always leave those to show in (px). */
const BESIDE = 140;
/** The narrowest and the widest a hand can make one. */
export const W_MIN = 56;
export const W_MAX = 720;

export interface WidthAsk {
  /** The least that still reads, what it would like, its share of what is left. */
  min: number;
  base: number;
  grow: number;
  /** Put by hand: that, whatever the room (the names: see `widths`). */
  w?: number;
}
/** Each column's width (whole px), filling `room` exactly when there is enough of it. The first, the names,
 * stays in sight as the others slide under it: put by hand in a wide window, it gives way in a narrow one, as
 * it is drawn and never as it is kept, or there would be no way to the others. */
export function widths(asks: readonly WidthAsk[], room: number): number[] {
  const most = Math.max(asks[0]?.min ?? 0, room - BESIDE);
  const cols = asks.length > 1 && (asks[0].w ?? 0) > most ? [{ ...asks[0], w: most }, ...asks.slice(1)] : asks;
  const fixed = (c: WidthAsk) => c.w != null;
  const own = (c: WidthAsk) => c.w ?? c.base;
  const sum = (f: (c: WidthAsk) => number) => cols.reduce((a, c) => a + f(c), 0);
  const wish = sum(own);
  let out: number[];
  if (wish <= room) {
    const share = sum((c) => (fixed(c) ? 0 : c.grow));
    const left = room - wish;
    out = cols.map((c) => (fixed(c) || !share ? own(c) : c.base + (left * c.grow) / share));
  } else {
    const least = sum((c) => c.w ?? c.min);
    // (Less than the least, and it scrolls: then each is as wide as it would like but the names.)
    const part = least <= room && wish > least ? (room - least) / (wish - least) : 0;
    out = cols.map((c) => c.w ?? c.min + (c.base - c.min) * part);
  }
  // (Whole px, none lost on the way: figures of one column never half a px apart from another's.)
  let at = 0;
  let put = 0;
  return out.map((w) => {
    at += w;
    const to = Math.round(at);
    const is = to - put;
    put = to;
    return is;
  });
}

/** The columns once one's edge was dragged to `w`: it and those before it stay as they are now (one put by
 * hand already: as it was put), those after it go on sharing the room (else the edge would slip away from
 * the hand). */
export function widened(cols: Columns, i: number, w: number, now: readonly number[]): Columns {
  const to = Math.round(Math.max(W_MIN, Math.min(W_MAX, w)));
  return cols.map((c, j) => (j < i ? { ...c, w: c.w ?? now[j] } : j === i ? { ...c, w: to } : c));
}
/** One, or all of them, back to the width of its own. */
export const ownWidth = (cols: Columns, col?: string): Columns => cols.map((c) => (col == null || c.col === col ? { col: c.col } : c));

/** A column put at place `to`. The names stay first: they say whose line it is. */
export function columnMoved(cols: Columns, col: string, to: number): Columns {
  const from = cols.findIndex((c) => c.col === col);
  if (from < 0) return cols;
  const rest = cols.filter((_, i) => i !== from);
  const first = rest[0]?.col === "name" ? 1 : 0;
  const at = col === "name" ? 0 : Math.max(first, Math.min(to, rest.length));
  return at === from ? cols : [...rest.slice(0, at), cols[from], ...rest.slice(at)];
}
/** One shown (at its place among `order`, every column there could be) or hidden. The names always show. */
export function columnShown(cols: Columns, col: string, on: boolean, order: readonly string[]): Columns {
  const has = cols.some((c) => c.col === col);
  if (on === has || (!on && col === "name")) return cols;
  if (!on) return cols.filter((c) => c.col !== col);
  // (After the nearest one before it that shows.)
  const before = order.slice(0, order.indexOf(col)).reverse().find((c) => cols.some((x) => x.col === c));
  const at = before === undefined ? (cols[0]?.col === "name" ? 1 : 0) : cols.findIndex((c) => c.col === before) + 1;
  return [...cols.slice(0, at), { col }, ...cols.slice(at)];
}
