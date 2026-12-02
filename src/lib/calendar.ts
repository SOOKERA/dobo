// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A month of days, as the two calendars in a task's menu show it: a repeating task's History
// (RepeatHistory) and the When calendar that picks a date and a time (WhenCalendar). Its weeks,
// Monday first in both languages (as the repeat's days); its name; where the keyboard goes from
// a day; and the time a day and an hour picked on it mean.
import { daysIn } from "./datefield";
import { cap, dateFmt, dayMonthLong, dayName } from "./i18n.svelte";

/** The weekdays' order in a week (Date.getDay()): Monday first, in both languages. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** A month as the calendar shows it: its weeks, Monday first, each day (at noon) null outside it. */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysIn(year, month); d++) cells.push(new Date(year, month, d, 12));
  while (cells.length % 7) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** A month as one number (months since year 0): the one a day is in. */
export const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth();
/** That number's year and month. */
export const monthAt = (i: number) => ({ year: Math.floor(i / 12), month: ((i % 12) + 12) % 12 });

/** A month's name with its year: "December 2026", « Décembre 2026 ». */
export function monthTitle(i: number): string {
  const { year, month } = monthAt(i);
  return cap(dateFmt({ month: "long", year: "numeric" }).format(new Date(year, month, 15)));
}

/** A day in full, for a screen reader and a tooltip: "Friday 4 December", « Vendredi 4 décembre ». */
export const dayLabel = (d: Date) => cap(`${dayName(d.getDay(), true)} ${dayMonthLong(d)}`);

/** The same day (at noon). */
export const sameDay = (a: Date | null | undefined, b: Date | null | undefined) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** A day's noon: the calendar's days are all at noon, so a day on is a day on, whatever the clocks
 * do that night. */
export const noonOf = (d: Date | number) => {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate(), 12);
};

/** Where a key takes the keyboard from a day of the grid (WAI-ARIA's date picker): Left / Right a
 * day, Up / Down a week, Home / End the week's Monday / Sunday, Page Up / Page Down the month
 * before or after (Shift: the year), on the same day or the month's last when it has fewer. null:
 * not one of its keys. The day it gives is at noon. */
export function moveDay(from: Date, key: string, shift = false): Date | null {
  const y = from.getFullYear();
  const m = from.getMonth();
  const d = from.getDate();
  const at = (yy: number, mm: number, dd: number) => new Date(yy, mm, dd, 12);
  const monthOn = (by: number) => {
    const t = monthAt(y * 12 + m + by);
    return at(t.year, t.month, Math.min(d, daysIn(t.year, t.month)));
  };
  switch (key) {
    case "ArrowLeft":
      return at(y, m, d - 1);
    case "ArrowRight":
      return at(y, m, d + 1);
    case "ArrowUp":
      return at(y, m, d - 7);
    case "ArrowDown":
      return at(y, m, d + 7);
    case "Home":
      return at(y, m, d - ((from.getDay() + 6) % 7));
    case "End":
      return at(y, m, d + (6 - ((from.getDay() + 6) % 7)));
    case "PageUp":
      return monthOn(shift ? -12 : -1);
    case "PageDown":
      return monthOn(shift ? 12 : 1);
    default:
      return null;
  }
}

/** A day kept from the first month on (months as `monthIndex`): a day before it is that month's
 * same day, or its last when it has fewer (Shift+Page Up near the first month stops there). */
export function keepFrom(d: Date, first: number): Date {
  if (monthIndex(d) >= first) return d;
  const { year, month } = monthAt(first);
  return new Date(year, month, Math.min(d.getDate(), daysIn(year, month)), 12);
}

/** The first month the When calendar goes back to: a year before this one, or the line's own
 * month when that is earlier. (Forward, it goes on without end.) */
export function firstMonth(now: Date, due: number | null | undefined): number {
  const back = monthIndex(now) - 12;
  return due == null ? back : Math.min(back, monthIndex(new Date(due)));
}

/** "HH:MM" (24-hour) of a time, as the time field takes it. */
export function hmOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The time a picked day and "HH:MM" mean, in this computer's time zone, as a time typed for that
 * day: an hour the clocks skip that night (02:30 when they go forward) is the hour after it
 * (03:30), as the Rust side and the repeats do; an hour that comes twice (when they go back) is
 * its first. */
export function pickedAt(day: Date, hm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  const h = m ? Math.min(23, Number(m[1])) : 9;
  const mi = m ? Math.min(59, Number(m[2])) : 0;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, mi, 0, 0).getTime();
}

/** What the When calendar starts on: the line's own day and hour; a line without a time, no day
 * yet (today has the keyboard) and no hour of its own (`defaultHm` then). */
export function startOf(due: number | null | undefined, now: Date): { day: Date | null; focus: Date; time: string | null } {
  if (due == null) return { day: null, focus: noonOf(now), time: null };
  const day = noonOf(due);
  return { day, focus: day, time: hmOf(due) };
}

/** The hour a line without a time is given on a day picked: 09:00, as a day typed without an hour
 * ("tomorrow"); today once 09:00 has passed, the next whole hour (never past the day: 23:59 in
 * its last hour), so it isn't late the moment it is set. */
export function defaultHm(day: Date | null | undefined, now: Date): string {
  if (!day || !sameDay(day, now) || now.getHours() < 9) return "09:00";
  const h = now.getHours() + 1;
  return h > 23 ? "23:59" : `${String(h).padStart(2, "0")}:00`;
}
