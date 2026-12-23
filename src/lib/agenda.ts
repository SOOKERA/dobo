// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's lines (CalendarView): which lines show on each day, for the space showing (both
// in All) and the boards chosen (calendarSettings.ts), and how each one reads. Plain functions
// over the store's lists, never a write: the views are rehearsed off the page, and a range's
// repeats are worked out once (`laterTimes`).
// - A line shows when it is a task with a time of its own: a note's line, a step (its task's words
//   end its path), an Inbox line or a line of a note waiting there (both count as its space's main
//   board's). Never an idea (an idea has no time), a line of an archived note, nor the tour's sample.
// - Each day is a calendar date on this computer's clock (`dayKey`): a line at 01:00 is on its own
//   date, also in a night's work hours that began the evening before.
// - A repeating task is one line (its row) at its time now: the live one. Its later times are
//   drawn from its rule, one after the other from that time (`nextOccurrence`, as Rust ticks it),
//   up to its end; read-only (the live one changes them all). Its past times are its history
//   (`done_log`), done; a time missed isn't drawn. Ticked and waiting for its next day, its time
//   now shows open but read-only until it opens again (`reopensAt`). A repeat without a time (made
//   before repeats kept one) doesn't show.
// - A step under a task that is done (any task above it, also a ticked repeat waiting for its
//   next day) is paused with it, as Dobo's reminders are (db.rs `timed_items`): it shows, but it's
//   never late and it isn't counted (the day counts, the Deadlines card).
// - Late: its time is past and it isn't done (a repeat once: its live time; a paused step never
//   is).
import { nextOccurrence } from "./repeat";
import { reopensAt, type MyDay } from "./doneLog";
import { dayKey } from "./plan";
import { inMemory } from "./sample";
import { noteTitle } from "./names";
import { mainBoardName, pathOf, placeName, sameName, shownName } from "./places";
import { foldedCrumbs, mainKey, placeKey } from "./placeNav";
import { defaultHm, sameDay } from "./calendar";
import { t } from "./i18n.svelte";
import type { Done, Item, Note, Place, SpaceView } from "./types";

const DAY = 86_400_000;

/** What the Calendar shows from: the store's lists, the view, and the choices made. */
export interface AgendaSource {
  /** The space showing (both in All). */
  view: SpaceView;
  notes: readonly Note[];
  items: readonly Item[];
  doneLog: readonly Done[];
  places: readonly Place[];
  /** Each space's Inbox, and the notes waiting in it (store.calendarSource): both are the Inbox's. */
  inboxIds: ReadonlySet<number>;
  /** The board a note counts under (store.boardFor: the one its card is on; a board's own note at
   * home, that board; one of the other space, gone or not shown is its main board: null), never its
   * raw `board_id`. */
  noteBoard: (n: Note) => number | null;
  /** The boards chosen (`placeKey` / `mainKey`); null: every board. */
  boards: ReadonlySet<string> | null;
  /** Done lines show (struck), else not at all. */
  showDone: boolean;
  /** A repeat's later times are drawn (its live time and its history always show). */
  showRepeats: boolean;
  /** Settings › My day (when a ticked repeat opens again). */
  myDay: MyDay;
}

/** One line of a day: `one`, a line that doesn't repeat; `live`, a repeat at its time now (its
 * row); `waiting`, a ticked repeat at its next time, read-only until it opens (`opensAt`);
 * `later`, a later time of a repeat, drawn from its rule (read-only); `past`, a time done from its
 * history (read-only). */
export type Occurrence = "one" | "live" | "waiting" | "later" | "past";

export interface AgendaLine {
  /** Unique among the lines of any range: "i12" (the row), "i12@<time>" (a later time), "d40" (a
   * time from the history). */
  key: string;
  item: Item;
  note: Note;
  /** A step's task (null: not a step). */
  parent: Item | null;
  /** Its time (ms) and its day (`dayKey`). */
  at: number;
  day: string;
  occurrence: Occurrence;
  /** Its marks: a deadline, a repeat, done, late, an Inbox line, a step, paused (a step under a
   * task that is done: never late, not counted). */
  deadline: boolean;
  repeat: boolean;
  done: boolean;
  late: boolean;
  inbox: boolean;
  step: boolean;
  paused: boolean;
  /** Not ticked, moved nor edited from the Calendar (a later time, a past one, a waiting one):
   * its menu is the row's. */
  readOnly: boolean;
  /** A waiting one: when it is a to-do again (null otherwise). */
  opensAt: number | null;
  /** The board it counts for (`placeKey`; an Inbox line or a main board's: `mainKey`). */
  board: string;
}

/** A span of time, [start, end) in ms. */
export interface Range {
  start: number;
  end: number;
}

/** `days` calendar days from the day of `from` (midnight to midnight: 23 or 25 hours on the
 * nights the clocks change). */
export function dayRange(from: Date | number, days: number): Range {
  const d = new Date(from);
  return { start: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), end: new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime() };
}

/** A month (0–11), its first midnight to the next month's. */
export function monthRange(year: number, month: number): Range {
  return { start: new Date(year, month, 1).getTime(), end: new Date(year, month + 1, 1).getTime() };
}

/** The days of a range, each at noon (a day on is a day on, whatever the clocks do). */
export function daysOf(r: Range): Date[] {
  const out: Date[] = [];
  const s = new Date(r.start);
  for (let k = 0; ; k++) {
    const d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + k, 12);
    if (d.getTime() >= r.end) return out;
    out.push(d);
  }
}

// ---- Weeks ----

/** Monday of the date's week, at noon (the app's weeks start on Monday, in both languages). */
export function mondayOf(d: Date | number): Date {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate() - ((x.getDay() + 6) % 7), 12);
}

/** Its week, Monday to Sunday, each day at noon. */
export function weekOf(d: Date | number): Date[] {
  const m = mondayOf(d);
  return Array.from({ length: 7 }, (_, k) => new Date(m.getFullYear(), m.getMonth(), m.getDate() + k, 12));
}

/** Its ISO week ("week 50" / « semaine 50 »): weeks from Monday, week 1 holding the year's first
 * Thursday; `year` is that Thursday's (30 December 2024 is in week 1 of 2025). */
export function isoWeek(d: Date | number): { week: number; year: number } {
  const m = mondayOf(d);
  const thursday = new Date(m.getFullYear(), m.getMonth(), m.getDate() + 3, 12);
  const year = thursday.getFullYear();
  const first = mondayOf(new Date(year, 0, 4, 12));
  return { week: Math.round((m.getTime() - first.getTime()) / (7 * DAY)) + 1, year };
}

// ---- A repeat's later times ----

// (Each line's chain, worked out once and grown as later ranges ask for more: a strip scrolled
// on, the list loading 30 more days, a month, only add the times after the last one worked out.
// A line that changes is a new object, so its old chain goes with it.)
interface Chain {
  /** Its times so far, from the first after its time now; the last may be past the range asked. */
  times: number[];
  /** The last time worked out (its time now, at first), and how many done it stands for. */
  prev: number;
  done: number;
  /** No time after the last one (its end reached, or the cap). */
  over: boolean;
}
const chains = new WeakMap<Item, Chain>();
const CAP = 20_000;

/** A repeating task's later times in a range: from its time now, one after the other as Rust
 * ticks them (`nextOccurrence`), up to its end ("until" a day: that whole day; "after N times":
 * those still to do, its time now the first of them). Past times among them too (the caller keeps
 * those still to come). A copy each time: the chain it comes from is kept for the next range. */
export function laterTimes(it: Item, r: Range): readonly number[] {
  const rule = it.repeat;
  if (!rule || it.due_at == null) return [];
  let c = chains.get(it);
  // (As `nextAfterDone`: each time on counts one more done, whether it was done or let pass.)
  if (!c) chains.set(it, (c = { times: [], prev: it.due_at, done: (rule.done ?? 0) + 1, over: false }));
  if (!c.over && c.prev < r.end) {
    let until = Infinity;
    if (rule.ends.kind === "on") {
      const d = new Date(rule.ends.date);
      until = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
    }
    while (c.prev < r.end) {
      if ((rule.ends.kind === "after" && c.done >= rule.ends.count) || c.times.length >= CAP) {
        c.over = true;
        break;
      }
      const next = nextOccurrence(rule, c.prev);
      if (next == null || next <= c.prev || next > until) {
        c.over = true;
        break;
      }
      c.times.push(next);
      c.done += 1;
      c.prev = next;
    }
  }
  const t = c.times;
  let lo = 0;
  for (let hi = t.length; lo < hi; ) {
    const mid = (lo + hi) >> 1;
    if (t[mid] < r.start) lo = mid + 1;
    else hi = mid;
  }
  let end = lo;
  while (end < t.length && t[end] < r.end) end++;
  return t.slice(lo, end);
}

// ---- The lines ----

interface Candidate {
  it: Item;
  note: Note;
  parent: Item | null;
  /** Under a task that is done, at any depth (db.rs pauses it). */
  paused: boolean;
  inbox: boolean;
  board: string;
}

/** A step under a task that is done (its own task, or one above it: steps can hold steps). */
function pausedIn(byId: ReadonlyMap<number, Item>, it: Item): boolean {
  let up = it.parent_id != null ? byId.get(it.parent_id) : undefined;
  // (A damaged file can't loop it.)
  for (let k = 0; up && k < 64; k++) {
    if (up.done_at != null) return true;
    up = up.parent_id != null ? byId.get(up.parent_id) : undefined;
  }
  return false;
}

// (Full audit, speed M1: worked out once per source. A source is a new object whenever anything
// in it changes (store.calendarSource), so the strip's counts, the Late lines and the layout
// showing share one pass over the notes and lines.)
const candidatesOf = new WeakMap<AgendaSource, readonly Candidate[]>();
/** The lines that may show, with what they need: tasks with a time in the view's notes, on the
 * boards chosen. */
function candidates(src: AgendaSource): readonly Candidate[] {
  let out = candidatesOf.get(src);
  if (!out) candidatesOf.set(src, (out = [...findCandidates(src)]));
  return out;
}
function* findCandidates(src: AgendaSource): Generator<Candidate> {
  const notes = new Map<number, Note>();
  for (const n of src.notes) if (!n.archived && !inMemory(n.id) && (src.view === "all" || n.space === src.view)) notes.set(n.id, n);
  const byId = new Map(src.items.map((i) => [i.id, i]));
  const boardOfNote = new Map<number, string>();
  for (const it of src.items) {
    if (it.kind !== "task" || it.due_at == null || inMemory(it.id) || inMemory(it.parent_id)) continue;
    const note = notes.get(it.note_id);
    if (!note) continue;
    const inbox = src.inboxIds.has(note.id);
    let board = boardOfNote.get(note.id);
    if (board == null) {
      const b = inbox ? null : src.noteBoard(note);
      board = b == null ? mainKey(note.space) : placeKey(b);
      boardOfNote.set(note.id, board);
    }
    if (src.boards && !src.boards.has(board)) continue;
    yield { it, note, parent: it.parent_id != null ? (byId.get(it.parent_id) ?? null) : null, paused: pausedIn(byId, it), inbox, board };
  }
}

function lineOf(c: Candidate, at: number, occurrence: Occurrence, o: { key: string; done: boolean; late?: boolean; opensAt?: number | null }): AgendaLine {
  return {
    key: o.key,
    item: c.it,
    note: c.note,
    parent: c.parent,
    at,
    day: dayKey(at),
    occurrence,
    deadline: c.it.alarm === "deadline",
    repeat: !!c.it.repeat,
    done: o.done,
    late: !!o.late,
    inbox: c.inbox,
    step: c.parent != null,
    paused: c.paused,
    readOnly: occurrence === "later" || occurrence === "past" || occurrence === "waiting",
    opensAt: o.opensAt ?? null,
    board: c.board,
  };
}

/** Late: its time is past and it isn't done; a paused step never is. */
const isLate = (c: Candidate, now: number) => c.it.done_at == null && c.it.due_at! < now && !c.paused;

/** Each time done from a repeat's history, by line. */
function logByItem(log: readonly Done[]): Map<number, Done[]> {
  const m = new Map<number, Done[]>();
  for (const r of log) {
    const list = m.get(r.item_id);
    if (list) list.push(r);
    else m.set(r.item_id, [r]);
  }
  return m;
}

const ORDER: Record<Occurrence, number> = { past: 0, one: 1, live: 1, waiting: 1, later: 2 };

/** The lines in a range, by time (then the row before a time drawn from it, then by line). */
export function agendaLines(src: AgendaSource, r: Range, now: number): AgendaLine[] {
  const out: AgendaLine[] = [];
  const within = (at: number) => at >= r.start && at < r.end;
  let logs: Map<number, Done[]> | null = null;
  for (const c of candidates(src)) {
    const it = c.it;
    const due = it.due_at!;
    const rule = it.repeat;
    if (!rule) {
      // (A one-off done shows on its own day, struck.)
      if (it.done_at != null && !src.showDone) continue;
      if (within(due)) out.push(lineOf(c, due, "one", { key: `i${it.id}`, done: it.done_at != null, late: isLate(c, now) }));
      continue;
    }
    // A repeat over (its last time done) is its history only.
    const waiting = it.done_at != null && !!rule.ticked;
    if (it.done_at == null || waiting) {
      if (within(due))
        out.push(lineOf(c, due, waiting ? "waiting" : "live", { key: `i${it.id}`, done: false, late: isLate(c, now), opensAt: waiting ? reopensAt(due, src.myDay) : null }));
      // (Later times only: a time missed meanwhile isn't drawn; the live one is late once.)
      if (src.showRepeats) for (const at of laterTimes(it, r)) if (at > now) out.push(lineOf(c, at, "later", { key: `i${it.id}@${at}`, done: false }));
    }
    if (src.showDone) {
      logs ??= logByItem(src.doneLog);
      for (const d of logs.get(it.id) ?? []) {
        const at = d.due_at ?? d.done_at;
        if (within(at)) out.push(lineOf(c, at, "past", { key: `d${d.id}`, done: true }));
      }
    }
  }
  return out.sort((a, b) => a.at - b.at || ORDER[a.occurrence] - ORDER[b.occurrence] || a.item.id - b.item.id);
}

/** The lines by day (`dayKey`), each day's in order. */
export function byDay(lines: readonly AgendaLine[]): Map<string, AgendaLine[]> {
  const m = new Map<string, AgendaLine[]>();
  for (const l of lines) {
    const list = m.get(l.day);
    if (list) list.push(l);
    else m.set(l.day, [l]);
  }
  return m;
}

/** The late lines (no age limit), oldest first: the Late card and the bar's "n late". */
export function lateLines(src: AgendaSource, now: number): AgendaLine[] {
  const out: AgendaLine[] = [];
  for (const c of candidates(src)) {
    const it = c.it;
    // (A repeat waiting for its next day, or over, is done.)
    if (!isLate(c, now)) continue;
    out.push(lineOf(c, it.due_at!, it.repeat ? "live" : "one", { key: `i${it.id}`, done: false, late: true }));
  }
  return out.sort((a, b) => a.at - b.at || a.item.id - b.item.id);
}

// Calendar K2b: the filter menu's counts and the empty states.
/** How many lines with a time each board has (`placeKey`; a main board with its Inbox:
 * `mainKey`), whatever boards are chosen: those still to do (a repeat once, also while it waits for
 * its next day) and, when done lines show, those done (a repeat over: its history). */
export function timedCounts(src: AgendaSource): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of candidates(src.boards ? { ...src, boards: null } : src)) {
    if (c.it.done_at != null && !c.it.repeat?.ticked && !src.showDone) continue;
    out.set(c.board, (out.get(c.board) ?? 0) + 1);
  }
  return out;
}

// ---- Counts, deadlines ----

export interface DayCount {
  /** Lines still to do that day. */
  open: number;
  /** One of them is a deadline (the count shows red). */
  deadline: boolean;
}

/** Each day's count for the strip and the small month: its lines still to do (the boards chosen
 * and Repeats applied already, by the lines given; a paused step isn't one), red when one is a
 * deadline. */
export function dayCounts(lines: readonly AgendaLine[]): Map<string, DayCount> {
  const m = new Map<string, DayCount>();
  for (const l of lines) {
    if (l.done || l.paused) continue;
    const c = m.get(l.day);
    if (c) {
      c.open += 1;
      c.deadline ||= l.deadline;
    } else m.set(l.day, { open: 1, deadline: l.deadline });
  }
  return m;
}

/** The Deadlines card under the small month: the deadlines still to do from now (from the 1st,
 * for a later month) to the end of that month, later times of repeats too, soonest first; never a
 * paused step. `lines`: the month's. */
export function monthDeadlines(lines: readonly AgendaLine[], year: number, month: number, now: number): AgendaLine[] {
  const r = monthRange(year, month);
  const from = Math.max(now, r.start);
  return lines.filter((l) => l.deadline && !l.done && !l.paused && l.at >= from && l.at < r.end);
}

// ---- Where a line lives ----

/** Where a line lives, read left to right: `where`, its space (in All only), the folders and its
 * board (a main board isn't named: it bears the space's name); `note`, its note's name, then a
 * step's task's words. */
export interface LinePath {
  where: string[];
  note: string[];
}

/** The path of a line: "Work › Clients › Acme › Website" in All, "Clients › Acme › Website" in
 * Work; a note on a main board: "Work › Routine" in All, "Routine" in Work; the Inbox: "Work ›
 * Inbox" / "Inbox" (« À trier »), and a note waiting there after it ("Inbox › Paul"). A note named
 * like its board says it once ("Work › Hub"), so does a board's own ("Work › Studio › Website").
 * An untitled note adds nothing. `say`: what a step's task says (lineWords.ts). */
export function linePath(src: Pick<AgendaSource, "view" | "places" | "inboxIds" | "noteBoard">, line: Pick<AgendaLine, "note" | "parent">, say: (it: Item) => string = (it) => it.text): LinePath {
  const n = line.note;
  const where: string[] = src.view === "all" ? [mainBoardName(n.space)] : [];
  const board = src.inboxIds.has(n.id) ? [] : pathOf(src.places, src.noteBoard(n));
  // (The Inbox itself is named by its note: that one's name, a waiting note can't have.)
  if (src.inboxIds.has(n.id) && n.title !== "Inbox") where.push(t("Inbox"));
  where.push(...board.map(placeName));
  const title = noteTitle(n).trim();
  const note: string[] = title ? [title] : [];
  // (A board shows the beginning of a long name, or "Work (2)": its own note's all the same.)
  const on = board.at(-1);
  if (title && where.length && (sameName(where[where.length - 1], title) || (on && sameName(on.name, shownName(title, on.space, on.parent_id))))) where.pop();
  const task = line.parent && say(line.parent).trim();
  if (task) note.push(task);
  return { where, note };
}

/** "Names next to each line" (the Calendar's menu): none, the note (and a step's task), or the
 * full path. */
export type CalendarNames = "none" | "note" | "path";

/** The parts a line shows for a choice of names. */
export function namesFor(p: LinePath, names: CalendarNames): string[] {
  return names === "none" ? [] : names === "note" ? p.note : [...p.where, ...p.note];
}

/** A path folded to fit `room` (`widths`: each part's; `sep`: a separator and its gaps; `dots`: the
 * "…"): its middle parts become one "…", from the start ("Work › … › Acme › Website"); the first
 * and the last stay (placeNav.ts `foldedCrumbs`, as the breadcrumb). */
export function foldPath(parts: readonly string[], widths: readonly number[], room: number, sep: number, dots: number): string[] {
  const hidden = new Set(foldedCrumbs(widths, room, sep, dots));
  if (!hidden.size) return [...parts];
  const out: string[] = [];
  parts.forEach((p, i) => {
    if (!hidden.has(i)) out.push(p);
    else if (!hidden.has(i - 1)) out.push("…");
  });
  return out;
}

// ---- The time a line is given on a day ----

const minutesOf = (hm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
const hmOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
/** Its time of day in minutes (on the clock). */
const clockMinutes = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};
const LAST = 23 * 60 + 45;

/** Never in the past: on today, a time already gone is the next whole hour (23:59 in the day's
 * last hour); other days as they are. */
export function notPast(day: Date, hm: string, now: Date): string {
  if (!sameDay(day, now) || minutesOf(hm) > now.getHours() * 60 + now.getMinutes()) return hm;
  const h = now.getHours() + 1;
  return h > 23 ? "23:59" : hmOf(h * 60);
}

/** "+ Add on Thursday" with no time typed: 09:00, today the next whole hour once 09:00 has
 * passed (calendar.ts `defaultHm`, as the When calendar). Today before 09:00 it is 09:00 too:
 * still ahead, and the day's usual first hour ("the next whole hour" is for a today past 09:00). */
export function addHm(day: Date, now: Date): string {
  return notPast(day, defaultHm(day, now), now);
}

/** A line dropped on a day itself (its head, the strip's day, a Month cell, an empty day): its
 * own time of day there (a line without one: as "+ Add"), never in the past. */
export function dropOnDayHm(day: Date, old: number | null | undefined, now: Date): string {
  return old == null ? addHm(day, now) : notPast(day, hmOf(clockMinutes(old)), now);
}

/** A line dropped among a day's lines, between `prev` (the time of the line above it) and `next`
 * (the one below; null: none there): above the first, an hour earlier (not before 00:00); below
 * the last, an hour later (not after 23:45; below a line at 23:45 or later, a minute after it, at
 * most 23:59, so it sorts below it: only a line at 23:59 can share its time);
 * between two, halfway on the quarter hour (under half an hour apart: on the 5 minutes, else the
 * minute, strictly between them; none between: the first one's time); never in the past. Dropped
 * on a day without lines: as "+ Add". */
export function dropAmongHm(day: Date, prev: number | null | undefined, next: number | null | undefined, now: Date): string {
  let min: number;
  if (prev == null && next == null) return addHm(day, now);
  if (prev == null) min = Math.max(0, clockMinutes(next!) - 60);
  else if (next == null) {
    const a = clockMinutes(prev);
    min = a >= LAST ? Math.min(23 * 60 + 59, a + 1) : Math.min(LAST, a + 60);
  } else {
    const a = clockMinutes(prev);
    const b = clockMinutes(next);
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    // (Fix F7, when L4: lines under half an hour apart, on the 5 minutes before halfway, else
    // the minute, between them: never on the next line's own time. None between: the first
    // one's.)
    const mid = (lo + hi) / 2;
    min = hi - lo >= 30 ? Math.round(mid / 15) * 15 : Math.floor(mid / 5) * 5;
    if (min <= lo || min >= hi) min = Math.max(lo, Math.floor(mid));
  }
  return notPast(day, hmOf(min), now);
}
