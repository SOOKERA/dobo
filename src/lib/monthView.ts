// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's Month as it shows (components/calendar/MonthView): the weeks of the picked day's
// month, where a month on or back lands, the deadlines left in it by day, and when the board is
// wide enough for the grid. Plain functions; agenda.ts gives the lines.
// - The month's weeks run Monday to Sunday (the app's weeks, in both languages): the days before
//   its 1st and after its last in the first and last weeks are the months either side, shown
//   quieter, with their lines.
// - Every line of each day shows (no "+3 more"): a week is as tall as its busiest day.
// - A board at least 760 px wide (its own width, as the Agenda's columns measure it) has the grid
//   of the month with each day's lines in it; a narrower one the small month, the Deadlines card
//   and the picked day's lines under it. 16 px each way before it changes back.
import { dayRange, type AgendaLine, type Range } from "./agenda";
import { addDays } from "./agendaView";
import { monthAt, monthIndex } from "./calendar";
import { daysIn } from "./datefield";
import { dayKey } from "./plan";
import { t } from "./i18n.svelte";

/** A month's weeks, Monday to Sunday, each day at noon: from the Monday of its 1st's week to the
 * Sunday of its last day's (four to six weeks). */
export function monthWeeks(year: number, month: number): Date[][] {
  const first = new Date(year, month, 1, 12);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const last = new Date(year, month, daysIn(year, month), 12);
  const end = addDays(last, 6 - ((last.getDay() + 6) % 7));
  const weeks: Date[][] = [];
  for (let d = start; d.getTime() <= end.getTime(); d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, k) => addDays(d, k)));
  return weeks;
}

/** The time those weeks span (their lines are read for all of it: the days either side show
 * theirs too). */
export const monthSpan = (weeks: readonly (readonly Date[])[]): Range => dayRange(weeks[0][0], weeks.length * 7);

/** One day of the month's grid: its lines (every one), and whether it is in the month shown. */
export interface MonthDay {
  key: string;
  day: Date;
  inMonth: boolean;
  lines: AgendaLine[];
}

/** The weeks with each day's lines (`byDay`: agenda.ts `byDay`). */
export function monthDays(byDay: ReadonlyMap<string, AgendaLine[]>, weeks: readonly (readonly Date[])[], month: number): MonthDay[][] {
  return weeks.map((w) =>
    w.map((day) => {
      const key = dayKey(day);
      return { key, day, inMonth: day.getMonth() === month, lines: byDay.get(key) ?? [] };
    }),
  );
}

/** The weeks anew, each day kept as the same object while its lines are the same ones (and each
 * week while its days are): a tick elsewhere, the clock, redraw only the day that changed. */
export function keepMonthDays(was: readonly MonthDay[][], now: MonthDay[][]): MonthDay[][] {
  if (!was.length) return now;
  const old = new Map(was.flat().map((d) => [d.key, d]));
  return now.map((w, i) => {
    const kept = w.map((d) => {
      const o = old.get(d.key);
      return o && o.inMonth === d.inMonth && o.lines.length === d.lines.length && o.lines.every((l, k) => l === d.lines[k]) ? o : d;
    });
    const before = was[i];
    return before && before.length === kept.length && before.every((d, k) => d === kept[k]) ? before : kept;
  });
}

/** A month on (`by` 1) or back (-1) from a day: the same date there, or its last day when it has
 * fewer (31 January → 28 February), at noon; as Page Up / Page Down (so on and back again comes
 * back to the day it left, today included). */
export function shiftMonth(from: Date | number, by: number): Date {
  const f = new Date(from);
  const { year, month } = monthAt(monthIndex(f) + by);
  return new Date(year, month, Math.min(f.getDate(), daysIn(year, month)), 12);
}

/** Where the next slice of days ends (the grid is drawn a slice at a time, day after day in
 * reading order): the days after the first `from` (counted across the weeks), up to `budget`
 * lines (a day counts one), at least one day. */
export function daySliceEnd(weeks: readonly (readonly MonthDay[])[], from: number, budget: number): number {
  const all = weeks.length * 7;
  let i = Math.max(0, from);
  let n = 0;
  while (i < all && (n < budget || i === from)) n += weeks[Math.floor(i / 7)][i % 7].lines.length + 1, i++;
  return i;
}

/** The weeks as drawn so far (`drawn` days, in reading order): whole weeks, then the first days
 * of the next one. */
export function drawnWeeks<T>(weeks: readonly (readonly T[])[], drawn: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < weeks.length && drawn > i * 7; i++) out.push(weeks[i].slice(0, Math.min(7, drawn - i * 7)));
  return out;
}

// ---- The Deadlines card ----

/** A day of the Deadlines card: its deadlines, soonest first. */
export interface DeadlineDay {
  key: string;
  day: Date;
  lines: AgendaLine[];
}

/** The deadlines by day, in order (`lines`: agenda.ts `monthDeadlines`, already in time order). */
export function deadlineDays(lines: readonly AgendaLine[]): DeadlineDay[] {
  const out: DeadlineDay[] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    if (last && last.key === l.day) last.lines.push(l);
    else {
      const d = new Date(l.at);
      out.push({ key: l.day, day: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12), lines: [l] });
    }
  }
  return out;
}

/** Which deadlines of a month the card holds: the rest of it (today's month), all of it (a later
 * one), or none any more (an earlier one). */
export function deadlinesSpan(year: number, month: number, now: Date | number): "rest" | "all" | "past" {
  const here = monthIndex(new Date(now));
  const shown = year * 12 + month;
  return shown === here ? "rest" : shown > here ? "all" : "past";
}

// (Full-audit fix F4.)
/** The Deadlines card's head after its name: the span ("to the end of December"), then how many;
 * none, no count (the sentence under it says so: never a bare "0"). */
export function deadlinesHead(span: "rest" | "all" | "past", monthName: string, count: number): { sub: string; count: number | null } {
  const sub = span === "rest" ? t("to the end of {month}", { month: monthName }) : span === "all" ? t("in {month}", { month: monthName }) : "";
  return { sub, count: count > 0 ? count : null };
}

// ---- What a day says to screen readers (full-audit fix F4) ----

/** A day as screen readers say it (a Week's day head, a Month's date): its name, then what the
 * eye gets beside it: how many of its lines are still to do, and whether one is a deadline (not
 * done, not paused, as the small month's red counts). `deadline`: false where nothing shows it. */
export function dayWords(name: string, lines: readonly AgendaLine[], deadline = true): string {
  let open = 0;
  let due = false;
  for (const l of lines) {
    if (l.done || l.paused) continue;
    open += 1;
    due ||= l.deadline;
  }
  return [name, open ? t("{n} to do", { n: open }) : "", deadline && due ? t("with a deadline") : ""].filter(Boolean).join(", ");
}

// ---- Wide or narrow ----

export const MONTH_GRID = 760;
export const MONTH_SLACK = 16;

/** Whether the board is wide enough for the month's grid (`width`: the board's, CSS px at the
 * notes' size), from what it has (`was`): it widens to the grid at 760 px, narrows back only 16 px
 * under it. A width of 0 (not laid out: out of sight) keeps what it has. */
export function monthGridFor(width: number, was: boolean): boolean {
  if (width <= 0) return was;
  return width >= (was ? MONTH_GRID - MONTH_SLACK : MONTH_GRID);
}

/** The same from the board's width (`boardPx`, CSS px) at the notes' size (`zoom`). */
export const boardMonthGrid = (boardPx: number, zoom: number, was: boolean): boolean => monthGridFor(boardPx / (zoom || 1), was);
