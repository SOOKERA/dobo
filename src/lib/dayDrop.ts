// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K3: a line carried onto a day, and a line added on a day. What time it is given there
// (plain rules, tested), and where the Calendar's days are on the page for a carried line.
// Any layout's day takes a drop the same way (Agenda's day cards, the strip's days, Week's days,
// Month's cells), by these marks in its markup:
// - `data-drop-day="YYYY-MM-DD"` on the day (dropZone.svelte.ts `dropZone` sets it, with the
//   carried line's feedback: the day outlined, a mark where it would go among its lines);
// - `data-drop-whole` on a day where a drop anywhere means "on the day" (the strip's days, a Month
//   cell): the line keeps its own time there;
// - `data-drop-head` on its head (its name): on the day, too;
// - `data-drop-at="<ms>"` and `data-drop-of="<item id>"` on each of its lines (AgendaRow has them):
//   dropped among them, it gets a time that fits where it lands.
// A day gone by takes no drop (nothing is moved into the past from the Calendar).
import { addHm, dropAmongHm, dropOnDayHm } from "./agenda";
import { hmOf, pickedAt } from "./calendar";
import { dayKey } from "./plan";
import { formatDueLong, hhmm } from "./time";
import { SLIP_EDGE } from "./hoursDock";
import type { Parsed } from "./capture";
import type { Alarm, PresetName, Repeat, RhythmChoice } from "./types";
import { isOff } from "./shield";

/** The days that take a drop (any layout). */
export const DAY_ZONE = "[data-drop-day]";

/** The day a carried line is over (`el`: what is at the point, seen through the hand's layer), and
 * what of it is there. Never a day on a page leaving (a day or a month picked from the keyboard,
 * the clock passing midnight: it slides out for up to 240 ms, marked leaving, no longer `inert`):
 * the one under it, on the page coming in, if any. (Last smoothness round, calendar L2.) */
export function liveDayAt(el: Element, x: number, y: number, doc: Pick<Document, "elementsFromPoint"> = document): { zone: HTMLElement; el: Element } | null {
  const zone = el.closest<HTMLElement>(DAY_ZONE);
  if (!zone || !isOff(zone)) return zone ? { zone, el } : null;
  // (The hand's layer, and all of the page leaving, looked through.)
  const below = doc.elementsFromPoint(x, y).find((n) => !n.classList.contains("drag-hand") && !isOff(n));
  const live = below?.closest<HTMLElement>(DAY_ZONE);
  return below && live ? { zone: live, el: below } : null;
}

/** What the When card sets (store.reschedule, store.captureOn): its day and time, reminder or
 * deadline (and its rhythm), and its repeat. */
export interface WhenFields {
  due_at: number;
  alarm: Alarm;
  rhythm: RhythmChoice | null;
  repeat: Repeat | null;
}

/** A day's key ("2026-12-10") back to that day, at noon. */
export function dayOfKey(k: string): Date {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}

/** One of a day's lines, as drawn: its time, and its top and bottom on screen. */
export interface ZoneLine {
  at: number;
  top: number;
  bottom: number;
}

/** Where a carried line lands on a day: its time there ("HH:MM") and, among the day's lines, where
 * the mark goes between them (`mark`: a y on screen, as the lines'; null: on the day itself).
 * On the day (its head, a strip day or a Month cell: `whole`; a day with no line): its own time of
 * day (a line without one: 09:00, today the next whole hour). Among its lines, by where the
 * pointer is (`y`) against the lines' middles: above a 15:00 line, 14:00; between 14:00 and 15:00,
 * 14:30 (halfway, on the quarter hour); below the last, an hour after it (agenda.ts
 * `dropAmongHm`). Never in the past, today. */
export function dropOn(day: Date, o: { whole?: boolean; head?: boolean; lines: readonly ZoneLine[]; y: number; old: number | null }, now: Date): { hm: string; mark: number | null } {
  const ls = o.lines;
  if (o.whole || o.head || !ls.length) return { hm: dropOnDayHm(day, o.old, now), mark: null };
  let i = ls.findIndex((l) => o.y < (l.top + l.bottom) / 2);
  if (i < 0) i = ls.length;
  const prev = ls[i - 1];
  const next = ls[i];
  const mark = !prev ? next.top : !next ? prev.bottom : (prev.bottom + next.top) / 2;
  return { hm: dropAmongHm(day, prev?.at, next?.at, now), mark };
}

/** A day gone by: no drop there. */
export const pastDay = (k: string, now: Date) => k < dayKey(now);

/** The carried slip's words over a day: when it would be ("Thu 10 Dec, 14:30"). */
export const dropWords = (day: string, hm: string, now: Date) => formatDueLong(pickedAt(dayOfKey(day), hm), now);

/** "+ Add on Thursday": the time the typed words give the line (null: none typed, the When card
 * asks). A repeat ("every day 3pm"): its first time from that day on (from now, today);
 * `reparse` reads the words again from another moment. A day typed ("Friday 3pm", "tomorrow",
 * "ce soir"): as typed. An hour alone ("3pm"): on that day, as typed (today too, even gone by:
 * the person said that hour). */
export function dueOnDay(p: Parsed, day: Date, now: Date, reparse: (ref: Date) => Parsed): { due: number; repeat: Repeat | null } | null {
  if (p.repeat) {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const q = reparse(start.getTime() > now.getTime() ? start : now);
    if (q.due && q.repeat) return { due: q.due.getTime(), repeat: q.repeat };
  }
  if (!p.due) return null;
  if (p.dayTyped) return { due: p.due.getTime(), repeat: p.repeat };
  return { due: pickedAt(day, hmOf(p.due.getTime())), repeat: p.repeat };
}

/** The When card's time for "+ Add" with none typed: 09:00, today the next whole hour once 09:00
 * has passed (agenda.ts `addHm`). */
export const addTime = (day: Date, now: Date) => pickedAt(day, addHm(day, now));

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the When card opens (its top left, the window's pixels) beside what it is about (`near`:
 * the slip waiting on its day, "+ Add"'s field), never over it when there's room: under it, else
 * above it, else on its right, else on its left, whole inside `room`. No side has room (a short
 * window): over it, as near under it (or above it, with more room there) as it can be and still
 * whole in the room (taller than the room: from its top; it scrolls inside itself, its Set always
 * in sight). */
export function cardSpot(near: Box, card: { w: number; h: number }, room: Box, gap = 10, edge = 8): { x: number; y: number } {
  const x0 = (x: number) => Math.max(room.left + edge, Math.min(x, room.right - edge - card.w));
  const y0 = (y: number) => Math.max(room.top + edge, Math.min(y, room.bottom - edge - card.h));
  if (near.bottom + gap + card.h <= room.bottom - edge) return { x: x0(near.left), y: near.bottom + gap };
  if (near.top - gap - card.h >= room.top + edge) return { x: x0(near.left), y: near.top - gap - card.h };
  if (near.right + gap + card.w <= room.right - edge) return { x: near.right + gap, y: y0(near.top) };
  if (near.left - gap - card.w >= room.left + edge) return { x: near.left - gap - card.w, y: y0(near.top) };
  const under = room.bottom - near.bottom >= near.top - room.top;
  return { x: x0(near.left), y: y0(under ? near.bottom + gap : near.top - gap - card.h) };
}

/** Two boxes overlap. */
export const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** What the page says of a day under the pointer, for a line carried there (itemdrag.svelte.ts):
 * the day, its time there, and the mark's place in the day's own pixels (its top edge inside its
 * border, the notes' size counted: `zoom`). Null: a day gone by. `id`: the carried line (its own
 * place on the day isn't a neighbour). */
export function zoneDrop(zone: HTMLElement, el: Element, id: number, old: number | null, y: number, now: Date, zoom: number): { day: string; hm: string; mark: number | null } | null {
  const key = zone.dataset.dropDay;
  if (!key || pastDay(key, now)) return null;
  const whole = zone.dataset.dropWhole != null;
  const head = !whole && !!el.closest("[data-drop-head]");
  const lines: ZoneLine[] = [];
  if (!whole && !head) {
    for (const l of zone.querySelectorAll<HTMLElement>("[data-drop-at]")) {
      // (Only this day's own lines (a Week or Month zone holds no other day's), and not the line
      // carried.)
      if (l.closest(DAY_ZONE) !== zone || Number(l.dataset.dropOf) === id) continue;
      const r = l.getBoundingClientRect();
      if (!r.height) continue;
      lines.push({ at: Number(l.dataset.dropAt), top: r.top, bottom: r.bottom });
    }
  }
  const got = dropOn(dayOfKey(key), { whole, head, lines, y, old }, now);
  let mark: number | null = null;
  if (got.mark != null) {
    const z = zoom || 1;
    mark = Math.round(((got.mark - zone.getBoundingClientRect().top) / z - zone.clientTop) * 2) / 2;
  }
  return { day: key, hm: got.hm, mark };
}

// ---- Calendar fix F7 ----

/** "+ Add"'s chip: when the typed words would give it (`at`); in a Week's column (`short`, under
 * the day's name) on that very day, its time alone ("15:00"; another day typed: as everywhere). */
export function chipWhen(at: number, day: Date, short: boolean, now: Date): string {
  return short && dayKey(at) === dayKey(day) ? hhmm(new Date(at)) : formatDueLong(at, now);
}

/** A rhythm picked in the When card: a preset, or "custom" (its own minutes, which only a line
 * that has them offers: picked again after another, they come back). */
export function rhythmPick(p: PresetName, own: RhythmChoice | null | undefined, now: RhythmChoice | null): RhythmChoice | null {
  return p === "custom" ? (own ?? now) : { preset: p };
}

/** The room a When card may take in `b` (the window's pixels, `w` × `h`): in a board (`top`: its
 * top that stays, topRoom's, with 4 px more), as far from its edges as `keepInView` wants it,
 * 12 px under its top and 16 px over its foot with the card's own 8 px edge (`cardSpot`), so the
 * board never scrolls under it as it opens (a long restyle of every line); over the panel
 * (`top` null), all of it. */
export function cardRoom(b: Box, top: number | null, w: number, h: number): Box {
  const board = top != null;
  return { left: Math.max(0, b.left), top: Math.max(0, b.top + (top ?? 0)), right: Math.min(w, b.right), bottom: Math.min(h, b.bottom - (board ? 8 : 0)) };
}

/** The When card can't be whole in `room` (the window's pixels) even a little tighter: `need`,
 * its height then in its own pixels (`z`: the notes' size), past the room less its 8 px edges.
 * Then it opens over the panel instead (WhenCard `lift`). */
export const tooShort = (need: number, room: Box, z: number) => need > (room.bottom - room.top - 16) / (z || 1);

/** A line's words show whole in its board's room (`room`: under its top that stays), within a
 * couple of pixels: not under the fold, not past the top, not out of sight altogether (no
 * height: a day not drawn). */
export const inRoom = (r: { top: number; bottom: number; height: number }, room: { top: number; bottom: number }) => r.height > 0 && r.top >= room.top - 2 && r.bottom <= room.bottom + 2;

/** Calendar fix F7 (when L3): the carried slip's width away from the hours, when its words need
 * more than the room on its side of the pointer (`x`) inside the panel (`left`..`right`, the
 * window's pixels): that room (never under 80 px); else null (as wide as they need). On the
 * pointer's right it starts 14 px past it; on its left it ends 14 px before it (App.svelte). */
export function slipFit(x: number, full: number, onLeft: boolean, left: number, right: number): number | null {
  const room = Math.floor(onLeft ? x - 14 - SLIP_EDGE - left : right - SLIP_EDGE - 2 - (x + 14));
  return full > room ? Math.max(80, room) : null;
}
/** Where a slip dropped on a Calendar day waits (its `x`, as the pointer's: the slip 14 px right
 * of it), whole inside the panel: never past its right edge (`w`: the slip's width), nor its left
 * (that one wins in a panel too narrow for both). */
export function heldX(x: number, w: number, left: number, right: number): number {
  return Math.max(left - 14 + 4, Math.min(x, right - SLIP_EDGE - 14 - w));
}
