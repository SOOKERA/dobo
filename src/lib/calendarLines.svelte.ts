// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K2b-a: what can be done with a line in the Calendar, as on the board.
// - A click on it edits its words in place (LineEdit.svelte: the board's own way, with the date
//   found in the words offered; Enter, Esc or a click outside keep them; one Undo).
// - A right-click (Shift+F10, the Menu key) opens the board's own menu for it (LineMenu.svelte:
//   When, Repeat, Reminder or Deadline, steps, Copy text, Delete…) with "Show on its board"
//   first: its board shows with its note glowing and its line lit, and "Back to the calendar"
//   (CalendarReturn.svelte; Esc, Backspace, Alt+← too) returns to the Calendar as it was: its
//   layout, its day, its scroll, sliding in as it always does.
// - Its keys (calendarKeys.ts): ← / → a day, Page Up / Down a week (a month in Month), T today,
//   1 / 2 / 3 its layouts, ↑ / ↓ from line to line, Enter edits, Space ticks, Del deletes.
// Only one line is edited, and one menu open, at a time.
import { tick } from "svelte";
import { store } from "./store.svelte";
import { page } from "./page.svelte";
import { calendarUi, focusCalm, keysHome, keysLost } from "./calendarUi.svelte";
import { LIVE } from "./keys";
// (Smooth round G5: out of reach is `inert` or the shield's markers, lib/shield.ts.)
import { UNREACHABLE_SEL } from "./shield";
import { pageCovered } from "./layers";
import { inChoices } from "./gridkeys";
import { addDays, LAYOUTS_BUILT } from "./agendaView";
import { calendarAct, firstFrom, keysFollowLayout, lineStep, monthOn, pickedScroll, popTakes, stepFrom, undoAct, weekScroll } from "./calendarKeys";
import { dayKey } from "./plan";
import { reduced } from "./motion";
import type { Point } from "./rightclick.svelte";
import type { Item } from "./types";

class LineUi {
  /** The line being edited (its row: AgendaRow's id): its words ("text"), or a step being added
   * to it ("step", from its menu). `keys`: started from the keyboard (it goes back to the line's
   * box once done). */
  edit = $state.raw<{ row: string; mode: "text" | "step"; keys: boolean } | null>(null);
  /** The line whose menu is open: its row, its task, where it opens (the pointer; from the
   * keyboard, under the line's box). */
  menu = $state.raw<{ row: string; item: Item; at: Point; keys: boolean } | null>(null);
}
export const lineUi = new LineUi();

/** The Calendar's lines and their place in it (never the board's, never one leaving). */
const CAL = ".calendar-place, .calendar-bar";
/** (In sight and in reach: not leaving, not a layout waiting out of sight (CalendarView `data-off`)
 * or fading out as another comes.) */
const isLive = (el: Element) => el.matches(LIVE) && !el.closest(`${UNREACHABLE_SEL}, [data-off], .pane.going`);

/** A line's words edited in place (`keys`: from the keyboard). */
export function editLine(row: string, keys = false) {
  lineUi.menu = null;
  lineUi.edit = { row, mode: "text", keys };
}
/** Its edit over: the keyboard back on its box when it came from there (and nothing else took it). */
export function lineEdited(row: string) {
  const e = lineUi.edit;
  if (e?.row !== row) return;
  lineUi.edit = null;
  if (!e.keys) return;
  void tick().then(() => {
    if (!keysLost()) return;
    // (Once the page is laid out: full audit, speed M12.)
    if (rowBox(row)) focusCalm(() => rowBox(row));
    else keysHome();
  });
}
/** A line's menu, at the pointer (from the keyboard: under its box). */
export function openLineMenu(row: string, item: Item, at: Point, keys: boolean) {
  lineUi.edit = null;
  lineUi.menu = { row, item, at, keys };
}
export function closeLineMenu() {
  lineUi.menu = null;
}
/** A line's box ticked (AgendaRow): the keyboard kept in the Calendar if the line goes
 * (`keepKeys`: on its done copy, else a line next to it). */
export function tickLine(li: HTMLElement | null, it: Item) {
  if (li) void keepKeys(li, () => store.toggleDone(it), true);
  else void store.toggleDone(it);
}
/** The box of a line by its row's id, if it still shows. */
export function rowBox(row: string): HTMLElement | null {
  const li = document.querySelector<HTMLElement>(`li.line[data-cal-row="${row}"]`);
  const box = li?.querySelector<HTMLElement>(":scope > .box");
  return box && isLive(box) ? box : null;
}

// ---- Show on its board, and back ----

/** "Show on its board": its space and board show under the Calendar, then the Calendar steps
 * away (its slide), the board coming back there; then its note glows and its line is lit
 * (CalendarReturn.svelte, once the board is in sight). */
export function showOnBoard(it: Item) {
  // (Its row remembered: Back from the keyboard comes back onto it, full audit F8.)
  const from = lineUi.menu?.row ?? document.activeElement?.closest<HTMLElement>("li.line[data-cal-row]")?.dataset.calRow ?? null;
  // (And its line and day: a Month's slips are made again when it comes back, each with a new row.
  // App-wide fix round, time M3.)
  const li = from ? document.querySelector<HTMLElement>(`li.line[data-cal-row="${from}"]`) : null;
  const day = li?.closest<HTMLElement>("[data-day]:not(button)")?.dataset.day ?? null;
  lineUi.menu = null;
  lineUi.edit = null;
  if (!store.showLine(it)) return;
  shownRow = from ? { row: from, item: li?.dataset.item ?? String(it.id), day } : null;
  // (Out of the Calendar: the keyboard on the page, as the board's keys start from there.)
  const a = document.activeElement;
  if (a instanceof HTMLElement && a.closest(CAL)) a.blur();
  calendarUi.wantKeys = false;
  // (Once its place is the board's under it: the board then comes back there, not where it was.)
  // (A page showing is saved, then closes, as everywhere the Calendar steps away: D11.)
  void page.leave();
  void tick().then(() => store.closeCalendar());
}

/** The board's scroller (the Calendar's too, while it shows). */
const scroller = () => document.querySelector<HTMLElement>("[data-board-col] .scroll");
store.calendarScroll = () => (calendarUi.shown ? (scroller()?.scrollTop ?? 0) : 0);

/** The row of the line last shown on its board from the keyboard's place in the Calendar (its
 * line and its day too). */
let shownRow: { row: string; item: string; day: string | null } | null = null;
/** That line's box as it shows now: its own row, else the same line on the same day (made again). */
function shownBox(s: { row: string; item: string; day: string | null }): HTMLElement | null {
  const own = rowBox(s.row);
  if (own) return own;
  const at = s.day ? `[data-day="${s.day}"]:not(button) ` : "";
  return [...document.querySelectorAll<HTMLElement>(`.calendar-place ${at}li.line[data-item="${s.item}"] > .box`)].find(isLive) ?? null;
}
/** Until when the Calendar is coming back as it was ("Back to the calendar": its scroll put back). */
let backingUntil = 0;
/** "Back to the calendar": the Calendar again as it was, its scroll put back as it comes in (a
 * frame after it shows, as its days are drawn: a slice at a time). From the keyboard (`keys`):
 * the keyboard back on the line that was shown once its day is drawn, else on the day picked
 * (full audit F8). */
export function backToCalendar(keys = false) {
  const r = store.backToCalendar();
  const row = shownRow;
  shownRow = null;
  if (!r) return;
  calendarUi.opener = null;
  calendarUi.wantKeys = false;
  backingUntil = performance.now() + 1500;
  // (App-wide fix round, time M3: its line may come a few frames after the rest (the Month's
  // slips, a slice at a time): looked for until then, its box taking the keyboard once drawn,
  // `focusCalm`.)
  const keysBack = (t1 = performance.now()) => {
    if (!keys || !store.calendar.open || !keysLost()) return;
    const box = row && shownBox(row);
    if (box) return focusCalm(() => shownBox(row) ?? box);
    if (row && performance.now() - t1 < 900) return void requestAnimationFrame(() => keysBack(t1));
    keysHome();
  };
  if (r.scroll <= 0 && !keys) return;
  const t0 = performance.now();
  const step = () => {
    const s = scroller();
    if (!store.calendar.open || !s || performance.now() - t0 > 1500) return;
    if (calendarUi.shown) {
      if (r.scroll > 0) s.scrollTop = r.scroll;
      // (All drawn: where it was, or as near as the days now allow; never fought over after.)
      if (calendarUi.drawn) return keysBack();
    }
    requestAnimationFrame(step);
  };
  // (After the opening has put it at its top.)
  void tick().then(() => requestAnimationFrame(step));
}

/** Its line lit a moment on the board, the note glowing round it. */
export function lightLine(id: number) {
  const row = [...document.querySelectorAll<HTMLElement>(`[data-line="${id}"]`)].find(isLive);
  if (!row || reduced()) return;
  row.animate(
    [
      { backgroundColor: "rgba(233,196,106,0)", boxShadow: "inset 0 0 0 1.5px rgba(233,196,106,0)" },
      { backgroundColor: "rgba(233,196,106,0.26)", boxShadow: "inset 0 0 0 1.5px rgba(233,196,106,0.9)", offset: 0.15 },
      { backgroundColor: "rgba(233,196,106,0.22)", boxShadow: "inset 0 0 0 1.5px rgba(233,196,106,0.8)", offset: 0.7 },
      { backgroundColor: "rgba(233,196,106,0)", boxShadow: "inset 0 0 0 1.5px rgba(233,196,106,0)" },
    ],
    { duration: 2400, easing: "ease-out" },
  );
}

// ---- Its keys ----

/** The bar's "n late" list (CalendarBar, on a wide board). */
const POP = ".calendar-bar .pop";
/** The lines' boxes, in the order they show (the Late card's, then the days'); `inPop`: those of
 * the bar's "n late" list instead. */
/** Drawn (not in a part that isn't shown: a column still to come, `display: none`). (Smooth round
 * G5: by its styles alone, `checkVisibility`: `getClientRects` laid out each line far out of sight
 * that the page skips (`content-visibility: auto`), one at a time: 150 ms for a tick at a slow
 * CPU with many lines.) */
const shows = (b: HTMLElement) => (typeof b.checkVisibility === "function" ? b.checkVisibility() : b.getClientRects().length > 0);
const usable = (b: HTMLElement) => isLive(b) && shows(b);
/** Every line's box in the Calendar (or the bar's late list), drawn or not. */
const allBoxes = (inPop = false) => [...document.querySelectorAll<HTMLElement>(`${inPop ? POP : ".calendar-place"} li.line[data-cal-row] > .box`)];
function boxes(inPop = false): HTMLElement[] {
  return allBoxes(inPop).filter(usable);
}
/** `el` brought into view as needed (its line for a box), never under the top that stays. Again a
 * moment later while the keyboard is still on it, if what is above it has grown meanwhile (a
 * layout just shown, drawn a slice at a time; the top that stays settling as the board scrolls,
 * which lasts past the first look): twice at most. */
export function intoView(el: HTMLElement, again = 2) {
  (el.closest("li") ?? el).scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
  if (again > 0) setTimeout(() => document.activeElement === el && !inSight(el) && intoView(el, again - 1), 450);
}
/** Whole in the board's view (clear of its top's fade). */
function inSight(el: HTMLElement): boolean {
  const s = scroller();
  if (!s) return true;
  const v = s.getBoundingClientRect();
  const r = (el.closest("li") ?? el).getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(s).scrollPaddingTop) || 0;
  return r.top >= v.top + pad - 1 && r.bottom <= v.bottom + 1;
}
function focusBox(b: HTMLElement) {
  b.focus({ preventScroll: true });
  intoView(b);
}
/** The keyboard on the first line of the day `key` (`line`), else on that day itself (the strip's day, a
 * Week's day head, a Month's date), else the strip's day picked. Another week or month turns its
 * page first (the Week's slides away, then the next is drawn): it waits for the day to show, a
 * few frames at most, the latest key's day only. */
let keysWanted = 0;
function keysToDay(key: string, line = true) {
  const want = ++keysWanted;
  const t0 = performance.now();
  const live = <E extends Element>(l: NodeListOf<E>) => [...l].find(isLive);
  const step = () => {
    if (want !== keysWanted || !store.calendar.open) return;
    const day = live(document.querySelectorAll<HTMLElement>(`.calendar-place [data-day="${key}"]:not(button)`));
    const box = day && line ? live(day.querySelectorAll<HTMLElement>("li.line[data-cal-row] > .box")) : null;
    const own = box ? null : (live(document.querySelectorAll<HTMLElement>(`.calendar-place [data-day="${key}"] [data-week-head]`)) ?? live(document.querySelectorAll<HTMLElement>(`.calendar-place button[data-day="${key}"]`)));
    // (The Week's day not drawn yet, its page turning: never the strip's day meanwhile.)
    // (Fix F5: the Agenda's list turns its page too, `data-turning` on it meanwhile.)
    const turning = !day && (calendarUi.layout === "week" || !!document.querySelector(".calendar-place [data-turning]"));
    const late = performance.now() - t0 > 600;
    // (Found: the keyboard there in a task after this frame, once it is laid out (full audit, speed
    // M12), and in view: a day's name or date too (week-month M3).)
    const to = box ?? (own && (!turning || late) ? own : null);
    if (to) setTimeout(() => want === keysWanted && store.calendar.open && to.isConnected && (to.focus({ preventScroll: true }), intoView(to)));
    else if (!late) requestAnimationFrame(step);
    else keysHome();
  };
  step();
}

/** (The latest day brought into sight wins: `showPickedWeek`, `showPicked`.) */
let pickedWanted = 0;
/** The `showPickedWeek` pass under way (its want), else 0: while it lasts, the scroll is its own. */
let weekPass = 0;
/** The board at its top, or the Month's week being brought into sight: the keyboard landing on
 * the Month's day as it comes leaves the scroll to `showPickedWeek` (last fix round, M2: its own
 * "nearest" scroll first left the week with only its dates in sight). */
export function weekOwnsScroll(): boolean {
  const s = scroller();
  return !s || s.scrollTop <= 1 || (weekPass !== 0 && weekPass === pickedWanted);
}
/** (App-wide fix round, time L7, owner's call.) The Month coming into sight at the board's top (the
 * Calendar opened on it, or it chosen in the bar) with the day picked's week (today's, as the
 * Calendar opens) below the fold: the board scrolls just enough to show that week whole, once it
 * is drawn (a slice of days at a time). Not on the way back from a board (its scroll is put back
 * as it was: `backToCalendar`), nor once the board was scrolled meanwhile. */
// (Last fix round, M3: measured once the whole grid is drawn (the days after it, drawn later,
// grew its week and pushed it down ~50 px: the week cut at the bottom), and looked at once more as
// the scroll ends, finished if it is still cut and the board was not moved by hand meanwhile.)
export function showPickedWeek() {
  if (performance.now() < backingUntil) return;
  const want = ++pickedWanted;
  weekPass = want;
  const t0 = performance.now();
  const end = () => void (weekPass === want && (weekPass = 0));
  /** Where the board goes for the week whole (null: whole already). */
  const target = (s: HTMLElement, day: HTMLElement) => {
    const view = s.getBoundingClientRect();
    const r = day.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(s).scrollPaddingTop) || 0;
    // (The grid's: from its date, clear of the weekdays' names pinned above it (its scroll margin,
    // as the keyboard brings it into view), to the foot of its day: the week's.)
    const num = day.querySelector<HTMLElement>("button[data-day]");
    const n = num?.getBoundingClientRect();
    const m = num ? parseFloat(getComputedStyle(num).scrollMarginTop) || 0 : 0;
    const from = n ? n.top - m : r.top;
    return weekScroll(s.scrollTop + from - view.top - pad, r.bottom - from, s.clientHeight - pad, s.scrollTop);
  };
  const find = () => {
    const key = dayKey(store.calendarDay);
    const all = [...document.querySelectorAll<HTMLElement>(`.calendar-place .layouts .month-view [data-day="${key}"]`)].filter(isLive);
    return all.find((d) => d.tagName !== "BUTTON") ?? all[0];
  };
  const still = () => want === pickedWanted && store.calendar.open && calendarUi.sees("month");
  /** Once the scroll has ended: still cut, the board where it was sent: the rest of the way. */
  const again = (s: HTMLElement, sent: number) => {
    let done = false;
    const look = () => {
      if (done) return;
      done = true;
      s.removeEventListener("scrollend", look);
      clearTimeout(cap);
      const day = find();
      if (still() && day && Math.abs(s.scrollTop - sent) < 2) {
        const top = target(s, day);
        if (top != null && Math.abs(top - s.scrollTop) > 1) s.scrollTo({ top, behavior: reduced() ? "auto" : "smooth" });
      }
      end();
    };
    s.addEventListener("scrollend", look);
    const cap = setTimeout(look, 900);
  };
  const step = () => {
    if (!still()) return end();
    const s = scroller();
    const day = find();
    const waited = performance.now() - t0;
    const drawing = [...document.querySelectorAll(".calendar-place .layouts .month-view[data-drawing]")].some(isLive);
    if (!s || !day || (drawing && waited < 1200)) {
      if (waited < 1200) requestAnimationFrame(step);
      else end();
      return;
    }
    if (s.scrollTop > 1) return end();
    const top = target(s, day);
    if (top == null || top <= 0.5) return end();
    s.scrollTo({ top, behavior: reduced() ? "auto" : "smooth" });
    again(s, Math.min(top, s.scrollHeight - s.clientHeight));
  };
  void tick().then(() => requestAnimationFrame(step));
}

/** (Full audit, agenda M3.) The day picked brought into sight, once its page is drawn: a day
 * picked from the keys, the bar or the month's row with the page scrolled down (the month's row
 * and the strip scroll away with the days), or Today when it was picked already. Its day's top
 * above the view: the board back to its top when the day's top and a few of its lines then show
 * there (the month's row and the strip with it), else to the day's top. Waits for its page to
 * turn, a few frames at most; the latest day only. */
export function showPicked() {
  const want = ++pickedWanted;
  const t0 = performance.now();
  const step = () => {
    if (want !== pickedWanted || !store.calendar.open || !calendarUi.shown) return;
    const s = scroller();
    const key = dayKey(store.calendarDay);
    const day = [...document.querySelectorAll<HTMLElement>(`.calendar-place .layouts [data-day="${key}"]:not(button)`)].find(isLive);
    // (Fix F4: a Week turning its page, its days still being drawn (`data-turning`), would move the
    // day yet: once drawn.)
    const turning = [...document.querySelectorAll(".calendar-place .layouts [data-turning]")].some(isLive);
    if (!s || !day || turning) {
      if (performance.now() - t0 < 900) requestAnimationFrame(step);
      return;
    }
    const view = s.getBoundingClientRect();
    const r = day.getBoundingClientRect();
    // (Clear of the fade at the board's top: its scroll-padding.)
    const pad = parseFloat(getComputedStyle(s).scrollPaddingTop) || 0;
    const top = pickedScroll(s.scrollTop + r.top - view.top - pad, r.height, s.clientHeight - pad, s.scrollTop);
    if (top != null) s.scrollTo({ top, behavior: reduced() ? "auto" : "smooth" });
  };
  void tick().then(() => requestAnimationFrame(step));
}

/** (Full audit, agenda M2.) A line's tick or its deletion (`write`), its box perhaps gone with it:
 * the keyboard, when it was on it, then on the same line still on that day (`same`: the tick's done
 * copy, a line struck), else the line after it, else the one before (never another copy of it: a
 * late line shows on its day too), else the day picked. The Late lists keep their own (LateList). */
export function keepKeys(li: HTMLElement, write: () => Promise<unknown>, same = false): Promise<void> {
  const a = document.activeElement;
  if (!a || !li.contains(a) || (same && li.closest("section.late"))) return write().then(() => undefined);
  // (Smooth round G5: only the lines next to it are looked at, never every line's box.)
  const all = allBoxes(!!li.closest(POP));
  const i = all.findIndex((b) => li.contains(b));
  const item = li.dataset.item;
  const day = li.closest<HTMLElement>("[data-day]:not(button)")?.dataset.day;
  const other = (b: HTMLElement) => b.closest<HTMLElement>("li.line")?.dataset.item !== item && usable(b);
  const after = all.slice(i + 1).find(other);
  const before = all.slice(0, Math.max(0, i)).reverse().find(other);
  const kept = () => (same && day ? [...document.querySelectorAll<HTMLElement>(`.calendar-place [data-day="${day}"] li.line[data-item="${item}"] > .box`)].find(isLive) : undefined);
  return write()
    .then(() => tick())
    .then(() => {
      if (!keysLost()) return;
      const b = kept() ?? [after, before].find((x) => x?.isConnected && isLive(x));
      if (b) focusCalm(() => (b.isConnected && isLive(b) ? b : (kept() ?? null)), intoView);
      else keysHome();
    });
}

/** A key in the Calendar (App's keys, before the page's scroll keys): true when it was one of its
 * own. Only with nothing over it, the keyboard in it (or nowhere), never while typing; Page Up /
 * Down, T and 1 / 2 / 3 from anywhere but a field. */
export function calendarKey(e: KeyboardEvent): boolean {
  const a = document.activeElement as HTMLElement | null;
  // (Full audit, agenda M4: the bar's "n late" list, open over the board, has its lines' keys as
  // everywhere in the Calendar: ↑ / ↓, Enter edits, Del. The day's keys stay out of it.)
  const inPop = !!a?.closest(POP);
  if (!store.calendar.open || !calendarUi.shown || e.defaultPrevented || (pageCovered() && !inPop)) return false;
  if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return false;
  if (!inPop && a?.closest('[role="dialog"], [role="menu"]')) return false;
  // (A row of choices keeps its arrows (gridkeys.ts), but the strip of days: ↑ / ↓ go to the lines.)
  const set = a ? inChoices(a) : null;
  if (set && !set.matches(".calendar-place .days") && e.key.startsWith("Arrow")) return false;
  const free = !a || a === document.body || a === document.documentElement;
  const inside = free || !!a?.closest(CAL);
  const li = a?.closest<HTMLElement>("li.line[data-cal-row]") ?? null;
  const onBox = !!li && !!a?.classList.contains("box");
  // (Full-audit fix F2, agenda M2: Undo / Redo with the keyboard on a line (a tick undone takes its
  // done copy away), the keyboard kept in the Calendar as for the tick: on the same line again,
  // else one next to it.)
  const undo = onBox ? undoAct(e) : null;
  if (li && undo) {
    void keepKeys(li, () => (undo === "undo" ? store.undo() : store.redo()), true);
    return true;
  }
  const act = calendarAct(e, { layout: store.calendar.layout, layouts: LAYOUTS_BUILT, onLine: onBox });
  if (!act || (inPop && !popTakes(act))) return false;
  // (Arrows and the line's own keys only with the keyboard in the Calendar.)
  if (!inside && (act.kind === "day" || act.kind === "line" || act.kind === "edit" || act.kind === "delete")) return false;
  // (A key held down moves on, it never edits, deletes or switches again and again.)
  if (e.repeat && (act.kind === "edit" || act.kind === "delete" || act.kind === "layout" || act.kind === "today")) return true;
  // (Fix F4: a line of the Month's grid, inside its days, is never on the strip.)
  const onStrip = !li && !!a?.closest(".calendar-place .days");
  /** (On a day itself: a Week's day head, a Month's date.) */
  const onDay = !onStrip && !!a?.closest(".calendar-place [data-week-head], .calendar-place button[data-day]");
  const pick = (d: Date | number) => {
    store.pickCalendarDay(d);
    const key = dayKey(d);
    // (The keyboard follows: on a line, to the day's first line; on a day, to that day. Elsewhere
    // (the strip, the page), the day picked brought into sight: full audit, agenda M3.)
    if (li) void tick().then(() => requestAnimationFrame(() => keysToDay(key)));
    else if (onDay) void tick().then(() => requestAnimationFrame(() => keysToDay(key, false)));
    else {
      if (onStrip) void tick().then(keysHome);
      showPicked();
    }
  };
  // (Full-audit fix F2, week-month L7: from the day of the line or day the keyboard is on, which
  // may not be the day picked (reached with ↓ or Tab); a Late line is on no day: the day picked.)
  const own = (li && !li.closest("section.late")) || onDay ? a?.closest<HTMLElement>("[data-day]")?.dataset.day : null;
  const from = stepFrom(own, store.calendarDay);
  switch (act.kind) {
    case "day":
      pick(addDays(from, act.by));
      return true;
    case "week":
      pick(addDays(from, 7 * act.by));
      return true;
    case "month":
      pick(monthOn(from, act.by));
      return true;
    case "today":
      pick(store.now);
      return true;
    case "layout": {
      const was = store.calendar.layout;
      void store.setCalendarLayout(act.layout);
      // (Full audit, agenda M1 / week-month M4: the keyboard, in the layout that goes (or on the
      // strip the Month folds away), goes to the day picked in the one that comes: its first line
      // from a line, else the day itself. Never left on the page.)
      const where = a?.closest(".calendar-place .pane") ? "pane" : a?.closest(".calendar-place .strip-slot") ? "strip" : "other";
      if (keysFollowLayout(was, act.layout, where)) {
        const key = dayKey(store.calendarDay);
        void tick().then(() => requestAnimationFrame(() => keysToDay(key, !!li)));
      }
      return true;
    }
    case "line": {
      // (Full-audit fix F4, the owner's call: in a wide Week, ↑ / ↓ stay in the day's column, from
      // its name to its lines and back; ← / → change the day.)
      const col = calendarUi.layout === "week" && calendarUi.weekWide && (onBox || !!a?.matches("[data-week-head]")) ? a!.closest<HTMLElement>(".calendar-place section[data-day]") : null;
      if (col) {
        const own = boxes().filter((b) => col.contains(b));
        const k = li ? own.findIndex((b) => li.contains(b)) : -1;
        if (k < 0 && act.by < 0) return false;
        const j = lineStep(k, own.length, act.by);
        if (j >= 0) focusBox(own[j]);
        else col.querySelector<HTMLElement>("[data-week-head]")?.focus({ preventScroll: true });
        return true;
      }
      const all = boxes(inPop);
      const i = li ? all.findIndex((b) => li.contains(b)) : -1;
      // (Up from the strip, or from the page itself: nothing above.)
      if (i < 0 && act.by < 0) return false;
      // (Down from the strip: the day picked's first line (the owner's call; on three columns it is
      // the middle one), else the first after it; the Late lines are then up from there.)
      if (onStrip && act.by > 0) {
        const k = firstFrom(
          all.map((b) => b.closest<HTMLElement>("[data-day]:not(button)")?.dataset.day ?? null),
          dayKey(store.calendarDay),
        );
        if (k >= 0) {
          focusBox(all[k]);
          return true;
        }
      }
      const j = lineStep(i, all.length, act.by);
      // (Up past the first line of "n late": it stays there.)
      if (j < 0 && !inPop) keysHome();
      else if (j >= 0) focusBox(all[j]);
      return true;
    }
    case "edit":
      if (li?.dataset.editable == null) return true;
      editLine(li.dataset.calRow!, true);
      return true;
    case "delete": {
      const it = li?.classList.contains("ro") ? null : store.items.find((x) => x.id === Number(li?.dataset.item));
      if (!it) return true;
      // (The keyboard then on the line after it, else the one before (never its own copy: a late line
      // shows on its day too), else the day picked: `keepKeys`.)
      void keepKeys(li!, () => store.deleteItem(it));
      return true;
    }
  }
}
