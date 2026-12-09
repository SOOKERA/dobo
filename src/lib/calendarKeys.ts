// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K2b-a: the Calendar's keys, as plain rules (calendarLines.svelte.ts runs them).
// ← / → a day, Page Up / Page Down a week (a month in Month), T today, 1 / 2 / 3 its layouts
// (by the key's place: AZERTY's top row types "&", "é", "\""), ↑ / ↓ from line to line, and on a
// line: Enter edits its words, Del deletes it (Undo brings it back), Space ticks it (its box's
// own). Shift+F10 / the Menu key open its menu (the right-click Windows sends for them). Never
// with Ctrl, Alt or Win (those are the app's: Ctrl+Z, Alt+← Back…), never while typing.
import { latinKey } from "./keyboard";
import { noonOf } from "./calendar";
import type { CalendarLayout } from "./calendarSettings";

export type CalendarAct =
  | { kind: "day"; by: number }
  | { kind: "week"; by: number }
  | { kind: "month"; by: number }
  | { kind: "today" }
  | { kind: "layout"; layout: CalendarLayout }
  | { kind: "line"; by: 1 | -1 }
  | { kind: "edit" }
  | { kind: "delete" };

type KeyLike = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">;

/** The layouts by their key: 1 Agenda, 2 Week, 3 Month. */
const BY_DIGIT: readonly CalendarLayout[] = ["agenda", "week", "month"];

/** What a key does in the Calendar (null: not one of its keys). `layout`: the one showing;
 * `layouts`: those there are (a key for one not built does nothing); `onLine`: the keyboard is on
 * a line (Enter and Del are its own then). */
export function calendarAct(e: KeyLike, ctx: { layout: CalendarLayout; layouts: readonly CalendarLayout[]; onLine: boolean }): CalendarAct | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.shiftKey) return null;
  switch (e.key) {
    case "ArrowLeft":
      return { kind: "day", by: -1 };
    case "ArrowRight":
      return { kind: "day", by: 1 };
    case "ArrowUp":
      return { kind: "line", by: -1 };
    case "ArrowDown":
      return { kind: "line", by: 1 };
    case "PageUp":
    case "PageDown":
      return { kind: ctx.layout === "month" ? "month" : "week", by: e.key === "PageUp" ? -1 : 1 };
    case "Enter":
      return ctx.onLine ? { kind: "edit" } : null;
    case "Delete":
      return ctx.onLine ? { kind: "delete" } : null;
  }
  if (latinKey(e) === "t") return { kind: "today" };
  const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
  if (m) {
    const layout = BY_DIGIT[Number(m[1]) - 1];
    return ctx.layouts.includes(layout) ? { kind: "layout", layout } : null;
  }
  return null;
}

/** The day `n` months from `d` (its noon), on the same date, or the month's last when it has
 * fewer days (31 January + 1 → 28 or 29 February). */
export function monthOn(d: Date | number, n: number): Date {
  const x = new Date(d);
  const y = x.getFullYear();
  const m = x.getMonth() + n;
  const last = new Date(y, m + 1, 0).getDate();
  return noonOf(new Date(y, m, Math.min(x.getDate(), last), 12));
}

/** Up or down from line `i` of `count` (−1: the keyboard is on none, the strip's day or the page):
 * the next one, or −1 past the first (the strip's day picked, above them all), the last staying
 * the last. */
export function lineStep(i: number, count: number, by: 1 | -1): number {
  if (!count) return -1;
  if (i < 0) return by > 0 ? 0 : -1;
  return Math.max(-1, Math.min(count - 1, i + by));
}

// ---- Full-audit fix F2: where the keyboard and the view go ----

/** The keys the bar's "n late" list takes (agenda M4): its lines' own (↑ / ↓, Enter edits, Del),
 * never a day's, a layout's or Today (they would change what is under it). */
export function popTakes(act: CalendarAct): boolean {
  return act.kind === "line" || act.kind === "edit" || act.kind === "delete";
}

/** Down from the strip (the owner's call): the first line on the day picked or after it, by the
 * day each line is on in the order they show (null: a Late line, on no day); −1: none. */
export function firstFrom(days: readonly (string | null)[], picked: string): number {
  return days.findIndex((d) => d != null && d >= picked);
}

/** A layout chosen by its key (1 / 2 / 3): whether the keyboard must go to the day picked in the
 * one that comes (agenda M1, week-month M4): it was in the layout that goes, or on the strip the
 * Month folds away. */
export function keysFollowLayout(was: CalendarLayout, to: CalendarLayout, where: "pane" | "strip" | "other"): boolean {
  return was !== to && (where === "pane" || (where === "strip" && to === "month"));
}

/** The day picked brought into sight (agenda M3): where the board scrolls, or null when the day's
 * top is in sight already (nothing moves). `at`: the day's top in the board's scroll (px), `height`
 * its height, `room` the board's height clear of its top's fade, `scrolled` its scroll now. To the
 * board's top when the day's top and a few of its lines (160 px) show from there (the month's row
 * and the strip with them), else to the day's top. */
export function pickedScroll(at: number, height: number, room: number, scrolled: number): number | null {
  if (at >= scrolled - 1) return null;
  return at + Math.min(height, 160) <= room ? 0 : Math.max(0, at);
}

/** (App-wide fix round, time L7, owner's call.) The Month opening with the day picked's week (today's,
 * as it opens) below the fold: where the board scrolls to show that week whole, `margin` px clear of
 * the board's foot, its top never above the view (a week taller than the room: its top at the
 * view's top); null when it shows whole already. `at`, `height`, `room`, `scrolled`: as
 * `pickedScroll`. */
export function weekScroll(at: number, height: number, room: number, scrolled: number, margin = 8): number | null {
  if (at >= scrolled - 1 && at + height <= scrolled + room - margin + 1) return null;
  if (height + margin > room) return Math.max(0, at);
  return Math.max(0, at + height + margin - room);
}

/** Undo / Redo as the app has them (keys.ts `undoKey`: Ctrl+Z; Ctrl+Y or Ctrl+Shift+Z), seen by
 * the Calendar with the keyboard on a line so it keeps the keyboard there (agenda M2); null:
 * neither. */
export function undoAct(e: KeyLike): "undo" | "redo" | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = latinKey(e);
  return k === "z" && !e.shiftKey ? "undo" : k === "y" || k === "z" ? "redo" : null;
}

/** The day ← / →, Page Up / Page Down step from (the Month's ← / → from a slip, week-month L7):
 * the day of the line or day the keyboard is on (`own`, its key; a line out of the day picked:
 * reached with ↓ or Tab), else the day picked. */
export function stepFrom(own: string | null | undefined, picked: Date | number): Date | number {
  const [y, m, d] = (own ?? "").split("-").map(Number);
  return y && m && d ? noonOf(new Date(y, m - 1, d)) : picked;
}
