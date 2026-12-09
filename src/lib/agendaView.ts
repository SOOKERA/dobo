// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's Agenda as it shows (components/calendar): the days the list shows, where the
// days' strip starts and how it grows, where "now" goes among today's lines, how a day and a late
// line's day are named, and what a line's checkbox does. Plain functions; agenda.ts gives the
// lines.
// - The strip opens on the week before the picked day's (a week back to scroll to), and grows by
//   four weeks at either end as it is scrolled there (without end, both ways).
// - The list: the picked day and the 30 days after it (30 more as its end comes in sight). A day
//   with nothing is left out, except today and the picked day ("Nothing planned").
import { dayRange, dropOnDayHm, mondayOf, type AgendaLine, type AgendaSource, type Range } from "./agenda";
import { pickedAt } from "./calendar";
import { dayKey } from "./plan";
import type { CalendarLayout } from "./calendarSettings";
import { cap, dayMonth, dayMonthLong, dayMonthYear, monthShort, t, weekdayLong, weekdayShort } from "./i18n.svelte";

/** Calendar K4: the Month offered once it is built (K5 sets this; calendarUi.svelte.ts gives it
 * to the bar). Until then a Calendar asked to open on Month shows its Agenda. */
export const MONTH_READY = true;
/** The layouts built, in the bar's switch's order (Agenda · Week · Month): the switch, and
 * Settings' "Opens on", offer these (weekView.ts `shownLayout`). */
export const LAYOUTS_BUILT: readonly CalendarLayout[] = MONTH_READY ? ["agenda", "week", "month"] : ["agenda", "week"];

/** `n` days from a day, at noon (a day on is a day on, whatever the clocks do). */
export function addDays(d: Date | number, n: number): Date {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate() + n, 12);
}

/** Whole days from `a`'s day to `b`'s (calendar days: the nights the clocks change count one). */
export function daysBetween(a: Date | number, b: Date | number): number {
  const x = new Date(a);
  const y = new Date(b);
  return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86_400_000);
}

// ---- The days' strip ----

/** The weeks the strip holds as it opens (a narrow one: `stripSpan`), and how many it takes on at
 * an end scrolled to. */
export const STRIP_WEEKS = 9;
export const STRIP_GROW = 4;

/** The strip's first day as it opens on a day: the Monday `back` weeks before (a week back). */
export const stripStart = (picked: Date | number, back = 1): Date => addDays(mondayOf(picked), -7 * back);

// (Fix F5: a wide strip opened only a week back from the picked day's Monday was scrolled within
// half its width of its first day as it showed, so it grew at once, laying itself out twice in the
// opening's frames, at each opening. It now opens with weeks enough either side for its width.)
/** A day's cell in a strip `width` px wide (its border and the room at its ends taken: as its CSS
 * `clamp(32px, (100cqw - 24px) / 7, 46px)` makes it), and the 2 px between two. */
export const stripPitch = (width: number): number => Math.min(46, Math.max(32, (width - 2 - 24) / 7)) + 2;
/** The weeks the strip opens with before the picked day's: its start scrolled to that Monday then
 * more than half its width from its first day (it grows at an end only within half its width of it).
 * A week on a narrow strip. `width`: 0 (not laid out yet): a week. */
export function stripBack(width: number): number {
  if (width <= 0) return 1;
  return Math.max(1, Math.floor((width - 2) / 2 / (7 * stripPitch(width))) + 1);
}
/** The weeks it opens with in all: `stripBack` weeks, the picked day's, and after it at least
 * `STRIP_WEEKS - 1`, more on a strip so wide that its end, a screen on, would be within half its
 * width of the last day. */
export function stripSpan(width: number): number {
  const after = width <= 0 ? STRIP_WEEKS - 1 : Math.max(STRIP_WEEKS - 1, Math.floor((1.5 * (width - 2)) / (7 * stripPitch(width))) + 1);
  return stripBack(width) + after;
}

/** The strip's days: `weeks` weeks from `first`, each at noon. */
export function stripDays(first: Date, weeks: number): Date[] {
  return Array.from({ length: weeks * 7 }, (_, k) => addDays(first, k));
}

/** The strip's span of time (for its counts). */
export const stripRange = (first: Date, weeks: number): Range => dayRange(first, weeks * 7);

/** Whether a day is among the strip's. */
export function inStrip(first: Date, weeks: number, d: Date | number): boolean {
  const k = daysBetween(first, d);
  return k >= 0 && k < weeks * 7;
}

/** A weekday in two letters, as the strip names it: "Mo", "Tu" / « Lu », « Ma ». */
export const dayInitials = (d: Date): string => cap(weekdayShort(d).replace(/\.$/, "").slice(0, 2));

/** A month's short name, as the strip marks its first day: "Jan" / « Janv. ». */
export const monthTag = (d: Date): string => cap(monthShort(d));

// ---- The list ----

/** The list's days as they open: the picked day and 30 after it; each "more" adds 30. */
export const LIST_DAYS = 31;
export const LIST_MORE = 30;
/** How many times it takes on more (a year on, about: a quiet calendar never loads forever). */
export const MORE_MAX = 11;
export const listRange = (picked: Date | number, more = 0): Range => dayRange(picked, LIST_DAYS + more * LIST_MORE);

export interface ListDay {
  key: string;
  day: Date;
  lines: AgendaLine[];
}

/** The days the list shows, from `from` for `days` days: those with lines, and today and the
 * picked day even with none ("Nothing planned"); `keepFirst`: `from` too (the day before the
 * picked one, at its left on three columns of cards). `byDay`: agenda.ts `byDay`. */
export function listDays(byDay: ReadonlyMap<string, AgendaLine[]>, from: Date, days: number, today: Date, picked: Date, keepFirst = false): ListDay[] {
  const keep = new Set([dayKey(today), dayKey(picked)]);
  if (keepFirst) keep.add(dayKey(from));
  const out: ListDay[] = [];
  for (let k = 0; k < days; k++) {
    const day = addDays(from, k);
    const key = dayKey(day);
    const lines = byDay.get(key) ?? [];
    if (lines.length || keep.has(key)) out.push({ key, day, lines });
  }
  return out;
}

/** The days anew, each kept as the same object when its lines are the same ones (another day
 * picked: the days still shown are not drawn again). */
export function keepDays(was: readonly ListDay[], now: ListDay[]): ListDay[] {
  if (!was.length) return now;
  const old = new Map(was.map((d) => [d.key, d]));
  return now.map((d) => {
    const o = old.get(d.key);
    return o && o.lines.length === d.lines.length && o.lines.every((l, i) => l === d.lines[i]) ? o : d;
  });
}

/** The list drawn a slice at a time (its first opening, another day picked): the days up to
 * `FIRST_LINES` lines at once (a tall screen's worth), then `SLICE_LINES` more each frame. */
export const FIRST_LINES = 16;
export const SLICE_LINES = 12;

/** Where the next slice ends: the days after the first `from`, up to `budget` lines (a day's head
 * counts as one), at least one day. */
export function sliceEnd(days: readonly ListDay[], from: number, budget: number): number {
  let i = Math.max(0, from);
  let n = 0;
  while (i < days.length && (n < budget || i === from)) n += days[i++].lines.length + 1;
  return i;
}

/** What is drawn already (the days as drawn: `drawnOf`): what `sliceNew` doesn't count. */
export interface Drawn {
  days: ReadonlySet<ListDay>;
  keys: ReadonlySet<string>;
  lines: ReadonlySet<string>;
}
export function drawnOf(days: readonly ListDay[]): Drawn {
  const lines = new Set<string>();
  for (const d of days) for (const l of d.lines) lines.add(l.key);
  return { days: new Set(days), keys: new Set(days.map((d) => d.key)), lines };
}

/** As `sliceEnd`, counting only what isn't drawn yet (`had`): a day drawn as it is costs nothing,
 * nor a line drawn already (its row stays, kept by its key), nor a day's head already there. So
 * the days kept by another day picked, or by another filter, all stay, and only what is new comes a
 * slice at a time. (Fix F5: the list's days were all made again for each day picked or filter.) */
export function sliceNew(days: readonly ListDay[], from: number, budget: number, had: Drawn): number {
  let i = Math.max(0, from);
  let n = 0;
  while (i < days.length && (n < budget || i === from)) {
    const d = days[i++];
    if (had.days.has(d)) continue;
    n += had.keys.has(d.key) ? 0 : 1;
    for (const l of d.lines) if (!had.lines.has(l.key)) n++;
  }
  return i;
}

/** The days to show while the list is drawn again in place a slice at a time (another filter):
 * the new ones up to `drawn`, then those drawn before after them (`tail`, as they were: out of
 * sight, below), until the slices reach them. */
export function withTail(days: readonly ListDay[], drawn: number, tail: readonly ListDay[]): ListDay[] {
  if (drawn >= days.length) return days as ListDay[];
  const head = days.slice(0, drawn);
  const last = head.length ? head[head.length - 1].key : "";
  return tail.length ? head.concat(tail.filter((d) => d.key > last)) : head;
}

/** The lines anew, each kept as the same object when nothing of it changed (the clock's tick, an
 * edit elsewhere): only the lines that changed are drawn again. */
export function keepLines(was: readonly AgendaLine[], now: AgendaLine[]): AgendaLine[] {
  if (!was.length) return now;
  const old = new Map(was.map((l) => [l.key, l]));
  let same = was.length === now.length;
  const out = now.map((l, i) => {
    const o = old.get(l.key);
    const k = o && sameLine(o, l) ? o : l;
    if (k !== was[i]) same = false;
    return k;
  });
  return same ? (was as AgendaLine[]) : out;
}
function sameLine(a: AgendaLine, b: AgendaLine): boolean {
  for (const k in b) if (a[k as keyof AgendaLine] !== b[k as keyof AgendaLine]) return false;
  return true;
}

/** What a line's place is read from (agenda.ts `linePath`), kept as it was while nothing of it
 * changed (the space, the places, the Inboxes, the notes): each opening of the Calendar works
 * out its lines' places again only when one may have moved. */
export function keepPathSource<T extends Pick<AgendaSource, "view" | "places" | "inboxIds" | "notes">>(was: T | null, now: T): T {
  return was && was.view === now.view && was.places === now.places && was.inboxIds === now.inboxIds && was.notes === now.notes ? was : now;
}

/** Where "now" goes among a day's lines: before the first one still to come (after them all
 * when none is). */
export function nowAt(lines: readonly AgendaLine[], now: number): number {
  const i = lines.findIndex((l) => l.at > now);
  return i < 0 ? lines.length : i;
}

/** A day's name in the list: "Today", "Tomorrow", "Yesterday" with the date in full ("Tuesday 8
 * December"); else its weekday with its date ("10 December"). */
export function dayHead(d: Date, now: Date): { name: string; date: string } {
  const k = daysBetween(now, d);
  const rel = k === 0 ? t("Today") : k === 1 ? t("Tomorrow") : k === -1 ? t("Yesterday") : null;
  if (rel) return { name: rel, date: cap(`${weekdayLong(d)} ${dayMonthLong(d)}`) };
  // (A day more than half a year away says its year.)
  return { name: cap(weekdayLong(d)), date: Math.abs(k) > 183 ? cap(dayMonthYear(d)) : dayMonthLong(d) };
}

/** A late line's day, under its words: "Yesterday", "Thu 3" within the week, "24 Nov" before
 * (with its year more than half a year ago). */
export function lateDay(at: number, now: Date): string {
  const d = new Date(at);
  const k = daysBetween(now, d);
  if (k === 0) return t("Today");
  if (k === -1) return t("Yesterday");
  if (k > -7) return cap(`${weekdayShort(d)} ${d.getDate()}`);
  return cap(k < -183 ? dayMonthYear(d) : dayMonth(d));
}

// ---- Wide: the days on cards, side by side ----
// On a wide board (the board's own width measured: its column, the tree's room taken, not the
// Calendar's inside it, which its padding and scroll bar make 58 px narrower; the notes' size
// counted: Large notes make it narrower),
// the days are cards in columns, read left to right in date order: three columns from 1000 px
// (the day before the picked one at its left, the day after at its right, the next days under
// them, the k-th in column k mod 3), two from 680 px (the picked day, then the next ones), else
// the list. 16 px each way before it changes back, so a width on the edge never flickers.

export const COLS_3 = 1000;
export const COLS_2 = 680;
export const COLS_SLACK = 16;
export type Columns = 1 | 2 | 3;

/** The columns for a width, from the columns it has (`was`): a step up at its width, back down
 * only 16 px under it. A width of 0 (not laid out: out of sight) keeps what it has. */
export function columnsFor(width: number, was: Columns): Columns {
  if (width <= 0) return was;
  const at = (min: number, cols: Columns) => width >= (was >= cols ? min - COLS_SLACK : min);
  return at(COLS_3, 3) ? 3 : at(COLS_2, 2) ? 2 : 1;
}

/** The columns for the board's width (`boardPx`, CSS px: its column) at the notes' size (`zoom`),
 * from the columns it has (`columnsFor`). */
export function boardColumns(boardPx: number, zoom: number, was: Columns): Columns {
  return columnsFor(boardPx / (zoom || 1), was);
}

/** Whether a ResizeObserver's sizes (`[what, inline size]`) bring a new width, more than half a
 * pixel from the one `seen` last (kept up to date here): a change of height alone (the board
 * easing its height after a resize) never starts the columns' wait again (CalendarView). */
export function newWidth<K>(seen: Map<K, number>, sizes: Iterable<readonly [K, number]>): boolean {
  let moved = false;
  for (const [k, w] of sizes) {
    const was = seen.get(k);
    if (was == null || Math.abs(w - was) > 0.5) moved = true;
    seen.set(k, w);
  }
  return moved;
}

/** What a pointer does to the unseen actions of a line on one line (the "n late" list, AgendaRow
 * `arm`): the mouse makes them take clicks once it has rested on the line (`later`), and stops
 * that as it leaves (`off`); a finger or a pen at its first press on the line (`now`: no hover to
 * show them first, so that tap shows them and the next one uses them: AgendaRow keeps that tap's
 * own click from them), never as it lifts (a lift is a leave too). */
export function armBy(event: "enter" | "leave" | "down", pointerType: string): "later" | "now" | "off" | null {
  const mouse = pointerType === "mouse";
  if (event === "enter") return mouse ? "later" : null;
  if (event === "leave") return mouse ? "off" : null;
  return mouse ? null : "now";
}

/** The first day shown: on three columns, the day before the picked one. */
export const firstShown = (picked: Date, cols: Columns): Date => (cols === 3 ? addDays(picked, -1) : picked);

/** Where each card goes (`keys` in date order, `heights` as laid out; one not laid out yet counts
 * `guess`): the k-th in column k mod `cols`, under the one before it in that column, `gap` apart;
 * and how tall they all are. */
export function placeCards(keys: readonly string[], heights: ReadonlyMap<string, number>, cols: Columns, colW: number, gap: number, guess = 150): { at: Map<string, { x: number; y: number }>; height: number } {
  const tops = Array<number>(cols).fill(0);
  const at = new Map<string, { x: number; y: number }>();
  keys.forEach((k, i) => {
    const c = i % cols;
    at.set(k, { x: c * (colW + gap), y: tops[c] });
    tops[c] += (heights.get(k) ?? guess) + gap;
  });
  return { at, height: Math.max(0, ...tops.map((t) => t - gap)) };
}

/** The days to draw at once after another day is picked: those already drawn that lead the new
 * list (they only move), then a slice of the new ones (`budget` lines). */
export function keptLead(days: readonly ListDay[], had: ReadonlySet<string>, budget: number): number {
  let k = 0;
  while (k < days.length && had.has(days[k].key)) k++;
  return k < days.length ? sliceEnd(days, k, budget) : k;
}

// ---- Many lines at once, a slice at a time ----
// (Fix F5: an Undo bringing a hundred late lines back made all their rows in one frame. The Late
// list now shows those it showed, and the new ones a slice a frame, in their places.)

/** The Late list's new lines at once, then each frame. */
export const LATE_FIRST = 16;
export const LATE_SLICE = 12;

/** The lines to show of `lines`: those already shown (`had`, by key), and up to `budget` of the
 * others, in the lines' order. The same array when that is all of them. */
export function linesIn(lines: readonly AgendaLine[], had: ReadonlySet<string>, budget: number): AgendaLine[] {
  let n = 0;
  const out = lines.filter((l) => had.has(l.key) || n++ < budget);
  return out.length === lines.length ? (lines as AgendaLine[]) : out;
}

// ---- Late lines, moved ----

/** A late line's new time: today at its own hour while that is still ahead, else the next whole
 * hour (in the day's last hour, 23:59; in its last minute, none is left today: midnight, the next
 * whole hour, tomorrow's first minute); tomorrow at its own hour. */
export function lateTo(at: number, now: Date, to: "today" | "tomorrow"): number {
  const day = to === "today" ? addDays(now, 0) : addDays(now, 1);
  const due = pickedAt(day, dropOnDayHm(day, at, now));
  return to === "today" && due <= now.getTime() ? pickedAt(addDays(now, 1), "00:00") : due;
}

// ---- A line's checkbox ----

/** What a line's checkbox does: `tick` (done, or not done again), or nothing, with why: a later
 * time of a repeat (it opens in turn), a ticked repeat waiting for its next day (it opens then),
 * a time done from a repeat's history, a step paused under a task that is done. */
export type BoxState = "tick" | "later" | "waiting" | "past" | "paused";

export function boxState(l: Pick<AgendaLine, "occurrence" | "paused">): BoxState {
  if (l.occurrence === "later" || l.occurrence === "waiting" || l.occurrence === "past") return l.occurrence;
  return l.paused ? "paused" : "tick";
}
