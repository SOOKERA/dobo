// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's Week as it shows (components/calendar/WeekView), and which of its layouts shows
// (Agenda · Week · Month, the bar's switch). Plain functions; agenda.ts gives the lines.
// - The week is the picked day's, Monday to Sunday (the app's weeks, in both languages), every
//   line of every day, each day as long as it needs; a day with nothing keeps its place ("Nothing
//   planned").
// - A board at least 980 px wide (its own width, as the Agenda's columns measure it) has the seven
//   days side by side, in columns; a narrower one has them one under the other, a column of days.
//   16 px each way before it changes back.
// - Its name in the month's row: the days it spans and its number ("7 – 13 · week 50"; ISO weeks,
//   agenda.ts `isoWeek`).
import { dayRange, isoWeek, mondayOf, type AgendaLine, type Range } from "./agenda";
import { addDays, COLS_SLACK, type ListDay } from "./agendaView";
import { dayKey } from "./plan";
import type { CalendarLayout } from "./calendarSettings";
import { cap, dayMonth, t, weekdayShort } from "./i18n.svelte";

// ---- Which layout shows ----

/** The layout that shows for the one asked for (the last used, or "Opens on"): one of those
 * built (`built`: agendaView.ts `LAYOUTS_BUILT`), else the Agenda (a Month saved by a newer Dobo,
 * or asked for before it is built). */
export function shownLayout(asked: CalendarLayout, built: readonly CalendarLayout[]): CalendarLayout {
  return built.includes(asked) ? asked : "agenda";
}

// ---- The week ----

/** The picked day's week as time (its Monday's midnight to the next Monday's). */
export const weekRange = (picked: Date | number): Range => dayRange(mondayOf(picked), 7);

/** The week's seven days, Monday first, each with its lines (`byDay`: agenda.ts `byDay`); a day
 * with none is kept, with none. */
export function weekDays(byDay: ReadonlyMap<string, AgendaLine[]>, picked: Date | number): ListDay[] {
  const monday = mondayOf(picked);
  return Array.from({ length: 7 }, (_, k) => {
    const day = addDays(monday, k);
    const key = dayKey(day);
    return { key, day, lines: byDay.get(key) ?? [] };
  });
}

/** How many of a day's lines are still to do (as the strip counts them: not done, not paused). */
export function openCount(lines: readonly AgendaLine[]): number {
  let n = 0;
  for (const l of lines) if (!l.done && !l.paused) n += 1;
  return n;
}

/** The days the week spans, for the month's row: "7 – 13" within a month, "30 Nov – 6 Dec" across
 * two (each in the language's own short dates). */
export function weekSpan(picked: Date | number): string {
  const a = mondayOf(picked);
  const b = addDays(a, 6);
  return a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()}` : `${dayMonth(a)} – ${dayMonth(b)}`;
}

/** Its number: "week 50" / « semaine 50 ». */
export const weekName = (picked: Date | number): string => t("week {n}", { n: isoWeek(picked).week });

/** A day's short name over its date: "Mon" / « Lun. ». */
export const weekdayTag = (d: Date): string => cap(weekdayShort(d));

// ---- Seven columns, or a column of days ----

/** From this board width (CSS px at the notes' size) the days are side by side (the docked panel at
 * Wider with Large notes has 932). */
export const WEEK_WIDE = 920;

/** Side by side for a width, from what it is (`was`): from `WEEK_WIDE`, back to a column only 16 px
 * under it. A width of 0 (not laid out: out of sight) keeps what it has. */
export function weekWideFor(width: number, was: boolean): boolean {
  if (width <= 0) return was;
  return width >= (was ? WEEK_WIDE - COLS_SLACK : WEEK_WIDE);
}

/** The same for the board's width (`boardPx`, CSS px: its column) at the notes' size (`zoom`). */
export function boardWeekWide(boardPx: number, zoom: number, was: boolean): boolean {
  return weekWideFor(boardPx / (zoom || 1), was);
}
