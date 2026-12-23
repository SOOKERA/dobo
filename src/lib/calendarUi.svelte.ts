// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar as it opens and closes (components/calendar): where the keyboard goes, and what it
// reads while it waits out of sight. Made once (its first opening, or a calm moment after the
// start), it stays: closed, it waits under the board as the board waits under it (App.svelte),
// drawn as it was, never redrawn for what changes on the board meanwhile. Opened again, it reads
// the store anew (only the lines that changed are drawn again: agendaView.ts `keepLines`).
import { store } from "./store.svelte";
import { page } from "./page.svelte";
import { LIVE } from "./keys";
// (Smooth round G5: out of reach is `inert` or the shield's markers, lib/shield.ts.)
import { isUnreachable, UNREACHABLE_SEL } from "./shield";
import { lateLines, timedCounts, type AgendaLine, type AgendaSource } from "./agenda";
import { emptyCase, type EmptyCase } from "./calendarFilterEdit";
import { calendarFilters } from "./calendarSettings";
import { keepLines, LAYOUTS_BUILT, MONTH_READY, type Columns } from "./agendaView";
import type { CalendarLayout } from "./calendarSettings";
import { shownLayout } from "./weekView";

// Calendar K4: Week. The bar's switch offers Agenda · Week, and Month once it is built (agendaView.ts
// `MONTH_READY`, K5 sets it): until then a Calendar asked to open on Month shows its Agenda
// (weekView.ts `shownLayout`).
export { MONTH_READY };

/** What the board's width makes of the Calendar (CalendarView `settle`). */
export interface CalendarSize {
  width: number;
  cols: Columns;
  weekWide: boolean;
  monthGrid: boolean;
}

/** What each layout last read (`holdFor`). */
type Held<T> = Partial<Record<CalendarLayout, T>>;
/** What layout `l` reads: `current()` while it is the one showing (or before it ever read), else
 * what it read last (calendarUi `sourceOf`, `nowOf`). */
export function holdFor<T>(held: Held<T>, l: CalendarLayout, showing: CalendarLayout, current: () => T): T {
  const was = held[l];
  return showing !== l && was !== undefined ? was : (held[l] = current());
}

class CalendarUi {
  /** In sight: open, or still sliding away (false once it waits under the board). */
  shown = $state(false);
  /** Its opening's slide over (what loads more days as the list's end comes in sight waits for
   * it: AgendaList). */
  settled = $state(false);
  /** Its list all drawn (it is drawn a slice at a time: AgendaList). */
  drawn = $state(false);
  /** Opened from the keyboard: the keyboard goes to the day picked once it shows (DayStrip). */
  wantKeys = $state(false);
  /** What opened it (the header's button, the word "Next", the tree's row): the keyboard goes back
   * there on Back. */
  opener: HTMLElement | null = null;
  /** The Agenda's columns of day cards for the board's width (1: the list; CalendarView measures
   * the board, while the Calendar waits out of sight too, so it opens with them). On cards, the
   * Late lines are in the bar's "n late" (CalendarBar); on the list, its Late card is first. */
  cols = $state<Columns>(1);
  /** Its width (CSS px at the notes' size; CalendarView measures it: 0 until it is laid out; out
   * of sight, worked out from the board's). */
  width = $state(0);
  #stale = $state(false);
  /** Its columns or its width changed while it waited out of sight (the window resized): laid out
   * again there in a calm moment (App.svelte `warmCalendar`), so its next opening is only shown.
   * (App-wide fix round, speed M6: the new width and columns wait aside meanwhile (`holdSize`),
   * never redrawing the hidden Calendar in the frames of what changed the board's width, the tree
   * pushing it; they are taken as this is set back to false: that calm moment, or its opening.) */
  get stale(): boolean {
    return this.#stale;
  }
  set stale(v: boolean) {
    if (!v) this.takeSize();
    this.#stale = v;
  }
  #pending: CalendarSize | null = null;
  /** Its size as it will be: what waits aside (`holdSize`), else what it has. */
  sizeAhead(): CalendarSize {
    return this.#pending ?? { width: this.width, cols: this.cols, weekWide: this.weekWide, monthGrid: this.monthGrid };
  }
  /** Out of sight: the size the board now asks for, kept aside until it is laid out again (`stale`);
   * the same as it has, nothing waits. */
  holdSize(next: CalendarSize) {
    const same = next.width === this.width && next.cols === this.cols && next.weekWide === this.weekWide && next.monthGrid === this.monthGrid;
    this.#pending = same ? null : next;
    if (!same) this.#stale = true;
  }
  /** What waits aside, taken now. */
  takeSize() {
    const p = this.#pending;
    this.#pending = null;
    if (!p) return;
    this.width = p.width;
    this.cols = p.cols;
    this.weekWide = p.weekWide;
    this.monthGrid = p.monthGrid;
  }
  // Calendar K4: Week.
  /** The layout showing (the store's, Month only once it is built): CalendarView shows it, the
   * others wait out of sight, made. */
  layout = $derived<CalendarLayout>(shownLayout(store.calendar.layout, LAYOUTS_BUILT));
  /** The Week's seven days side by side (the board ≥ 920 px; CalendarView measures it, as the
   * Agenda's columns), else a column of days. */
  weekWide = $state(false);
  // Calendar K5: Month.
  /** The Month as its grid of days (the board at least 760 px wide: monthView.ts
   * `monthGridFor`), else the small month with the Deadlines card and the picked day's lines
   * (CalendarView measures it with the Agenda's columns). */
  monthGrid = $state(false);
  /** A day of the Month's grid opened in the Agenda: Back goes back to the Month (`leaveCalendar`),
   * not to the board. Null once another layout is chosen, or the Calendar closes. */
  backTo = $state<CalendarLayout | null>(null);
  /** The Late lines in the bar's "n late" (a wide board's Agenda and Week, and Month), else on the
   * Late card first in the list (a narrow board's Agenda and Week). */
  // (Calendar K5: a narrow Month's bar has no room for it: its Late card comes after the picked
  // day's lines, MonthView.)
  lateInBar = $derived(this.layout === "agenda" ? this.cols > 1 : this.layout === "week" ? this.weekWide : this.monthGrid);
  #stripWas = 0;
  /** (Calendar K5) The day picked as the days' strip shows it: the store's, but as it last was
   * while the Month shows (it folds the strip away: a day or a month picked there redraws nothing
   * in it). It catches up as it shows again, as the layouts do (`dayOf`). */
  get stripDay(): number {
    if (this.layout !== "month" || !this.#stripWas) this.#stripWas = store.calendarDay;
    return this.#stripWas;
  }
  /** In sight and showing this layout (the others, out of sight, never move nor slide). */
  sees(l: CalendarLayout): boolean {
    return this.shown && this.layout === l;
  }
  #days: Partial<Record<CalendarLayout, number>> = {};
  /** The day picked as a layout sees it: the store's while it is the one showing, as it last was
   * while another one shows (it waits, never redrawn for each day or week picked meanwhile; shown
   * again, it takes the day then). */
  dayOf(l: CalendarLayout): number {
    const was = this.#days[l];
    if (this.layout !== l && was != null) return was;
    return (this.#days[l] = store.calendarDay);
  }
  #lateWere: AgendaLine[] = [];
  /** The Late lines (oldest first), each kept as the same object while nothing of it changed. */
  late = $derived.by(() => (this.#lateWere = keepLines(this.#lateWere, lateLines(this.source, this.now))));
  #lateLast: AgendaLine[] = [];
  /** The Late lines as last seen while some were: what the Late card and the "n late" list show,
   * so once none is late they leave whole, their lines with them, never one by one. */
  lateShown = $derived.by(() => (this.late.length ? (this.#lateLast = this.late) : this.#lateLast));
  #sourceWas: AgendaSource | null = null;
  #nowWas = 0;
  /** What its lines are read from: the store's while it is open, as they last were while it is
   * closed (the closed Calendar then depends on nothing but its opening). The same object while
   * nothing in it changed (a day picked, a layout chosen, the Calendar opened or closed redraw
   * nothing that reads it). */
  source = $derived.by((): AgendaSource => {
    if (store.calendar.open || !this.#sourceWas) this.#sourceWas = store.calendarSource;
    return this.#sourceWas;
  });
  /** The time (ms), the same way. */
  now = $derived.by((): number => {
    if (store.calendar.open || !this.#nowWas) this.#nowWas = store.now.getTime();
    return this.#nowWas;
  });
  // (Full audit, speed M1 / M6.) What each layout reads its lines from: `source` and `now` while
  // it is the one showing, as they last were while another one shows (as `dayOf`: the layouts
  // waiting out of sight are never read again for a line written, a day picked or the clock;
  // shown again, they catch up, and only the lines that changed are drawn again: `keepLines`).
  #heldSource: Held<AgendaSource> = {};
  #heldNow: Held<number> = {};
  #holdSource = (l: CalendarLayout) => holdFor(this.#heldSource, l, this.layout, () => this.source);
  #holdNow = (l: CalendarLayout) => holdFor(this.#heldNow, l, this.layout, () => this.now);
  // (One derived each: a layout out of sight reads the same object, so what reads it stops there.)
  #agendaSource = $derived.by(() => this.#holdSource("agenda"));
  #weekSource = $derived.by(() => this.#holdSource("week"));
  #monthSource = $derived.by(() => this.#holdSource("month"));
  #agendaNow = $derived.by(() => this.#holdNow("agenda"));
  #weekNow = $derived.by(() => this.#holdNow("week"));
  #monthNow = $derived.by(() => this.#holdNow("month"));
  /** What a layout reads its lines from (`source`, held while another layout shows). */
  sourceOf(l: CalendarLayout): AgendaSource {
    return l === "agenda" ? this.#agendaSource : l === "week" ? this.#weekSource : this.#monthSource;
  }
  /** The time a layout's lines are read at (`now`, held the same way). */
  nowOf(l: CalendarLayout): number {
    return l === "agenda" ? this.#agendaNow : l === "week" ? this.#weekNow : this.#monthNow;
  }
  // (Smooth round G5, S19.) The Late lines as each layout's Late card reads them: `late` while it
  // is the one showing, as they last were while another one shows (as `sourceOf`). "Move all to
  // today" and its Undo then change the Late card in sight only: the two waiting out of sight
  // each had theirs taken down and made again in the same task (a hundred lines each). Shown
  // again, they catch up (at once: the layout's own `steady`).
  #heldLate: Held<AgendaLine[]> = {};
  #agendaLate = $derived.by(() => holdFor(this.#heldLate, "agenda", this.layout, () => this.late));
  #weekLate = $derived.by(() => holdFor(this.#heldLate, "week", this.layout, () => this.late));
  #monthLate = $derived.by(() => holdFor(this.#heldLate, "month", this.layout, () => this.late));
  /** The Late lines as layout `l` shows them (`late`, held while another layout shows). */
  lateOf(l: CalendarLayout): AgendaLine[] {
    return l === "agenda" ? this.#agendaLate : l === "week" ? this.#weekLate : this.#monthLate;
  }
  #shownLast: Held<AgendaLine[]> = {};
  #shownOf = (l: CalendarLayout) => {
    const now = this.lateOf(l);
    return now.length ? (this.#shownLast[l] = now) : (this.#shownLast[l] ?? now);
  };
  #agendaLateShown = $derived.by(() => this.#shownOf("agenda"));
  #weekLateShown = $derived.by(() => this.#shownOf("week"));
  #monthLateShown = $derived.by(() => this.#shownOf("month"));
  /** What layout `l`'s Late card shows: its Late lines as last seen while some were (`lateShown`). */
  lateShownOf(l: CalendarLayout): AgendaLine[] {
    return l === "agenda" ? this.#agendaLateShown : l === "week" ? this.#weekLateShown : this.#monthLateShown;
  }
  /** Nothing to show at all, whichever layout (calendarFilterEdit.ts `emptyCase`): nothing with a
   * time in the space, or nothing on the boards picked. Each layout asks only while its own days
   * have nothing (CalendarEmpty says it there). */
  get empty(): EmptyCase {
    return emptyCase(timedCounts(this.source), this.source.boards, store.calendarSelection, calendarFilters(store.settings));
  }
}
export const calendarUi = new CalendarUi();

/** Opens the Calendar from one of its ways in (`e`: its click; from the keyboard, the keyboard
 * goes to the day picked once it shows). */
export function openCalendar(e?: MouseEvent) {
  calendarUi.opener = (e?.currentTarget as HTMLElement | null) ?? null;
  calendarUi.wantKeys = e?.detail === 0;
  if (!store.calendar.open) store.openCalendar();
}

/** The keyboard nowhere: on the page itself, or on something gone or leaving. */
export function keysLost(a: Element | null = document.activeElement): boolean {
  return !a || a === document.body || a === document.documentElement || !a.isConnected || isUnreachable(a);
}

let calmWanted = 0;
/** (Full audit, speed M12.) The keyboard put on `find()` once the frame the page just changed in
 * is laid out (a focus right after a change lays the whole page out from the script, in the same
 * task): in a task after the next frame. Only if nothing else took the keyboard meanwhile (it is
 * where it was, or nowhere); the latest call wins. `then`: once it is there (to bring it into
 * view). */
// (App-wide fix round, time M3.) What it finds may not be drawn yet (a wide board's Agenda or
// Month coming back from "Show on its board", its pane not laid out: a box 0 × 0 takes no
// keyboard): looked for again a frame later, for at most `CALM_WAIT` ms; one that wouldn't take
// the keyboard though drawn is tried once more a frame later.
export const CALM_WAIT = 1500;
/** Drawn, so it can take the keyboard (not in a pane still out of sight, nor 0 × 0). */
export function drawn(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === "function" && !el.checkVisibility()) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
}
export function focusCalm(find: () => HTMLElement | null | undefined, then?: (el: HTMLElement) => void) {
  const want = ++calmWanted;
  const was = document.activeElement;
  const t0 = performance.now();
  let retried = false;
  const later = () => requestAnimationFrame(() => setTimeout(attempt));
  const attempt = () => {
    const a = document.activeElement;
    if (want !== calmWanted || (a !== was && !keysLost(a))) return;
    const el = find();
    if (!el) return;
    if (!drawn(el)) {
      if (performance.now() - t0 < CALM_WAIT) later();
      return;
    }
    el.focus({ preventScroll: true });
    if (document.activeElement !== el) {
      if (!retried && performance.now() - t0 < CALM_WAIT) {
        retried = true;
        later();
      }
      return;
    }
    then?.(el);
  };
  later();
}

/** The keyboard's place in the Calendar once what had it there has gone (the Late lines all
 * moved): the day picked in the strip, where the keyboard starts in it (a key held down there does
 * nothing more). Once the page is laid out (`focusCalm`). */
export function keysHome() {
  // (The one showing: the strip, or the Month's days (Calendar K5); not one folded away or waiting.)
  focusCalm(() => [...document.querySelectorAll<HTMLElement>('.calendar-place .days [data-day][tabindex="0"]')].find((d) => !d.closest(`${UNREACHABLE_SEL}, [data-off]`)));
}

/** A day of the Month's grid opened in the Agenda (Calendar K5): Back comes back to the Month, on
 * that day. Not remembered as the layout used ("Opens on: the last one used" stays the Month).
 * From the keyboard (`e`: a click with no pointer), the keyboard goes to that day in the strip. */
export function openDayInAgenda(d: Date | number, e?: MouseEvent) {
  store.pickCalendarDay(d);
  if (store.calendar.layout === "agenda") return;
  calendarUi.backTo = store.calendar.layout;
  if (e?.detail === 0) calendarUi.wantKeys = true;
  store.calendar = { ...store.calendar, layout: "agenda" };
}

/** Back from the Calendar to the board: the keyboard, when it was in the Calendar, goes back to
 * what opened it if that still shows, else to the header's calendar button (never lost with what
 * goes). A day opened from the Month (`openDayInAgenda`): back to the Month first, the keyboard on
 * that day there. */
export function leaveCalendar() {
  const to = calendarUi.backTo;
  calendarUi.backTo = null;
  if (to && store.calendar.open && store.calendar.layout === "agenda") {
    const keys = !!document.activeElement?.closest(".calendar-place, .calendar-bar");
    store.calendar = { ...store.calendar, layout: to };
    if (keys) calendarUi.wantKeys = true;
    return;
  }
  shutCalendar();
}
/** The Calendar closed, whatever it shows (the header's button, Ctrl+Shift+A): a day opened from
 * the Month closes with it (Back, Esc, Backspace go back to the Month: `leaveCalendar`). The
 * keyboard, when it was in it, back on what opened it, else the header's button. */
export function shutCalendar() {
  calendarUi.backTo = null;
  const inside = document.activeElement?.closest(".calendar-place, .calendar-bar");
  calendarUi.wantKeys = false;
  // (The Now card's Later… list, left open over the Calendar, closes with it: `closeCalendar`. A
  // page showing over it is saved, then closes: D11. The board under it comes back on the side it was on,
  // its Page side too.)
  void page.cover();
  store.closeCalendar();
  if (!inside) return;
  const o = calendarUi.opener;
  const back = o?.isConnected && o.matches(LIVE) && o.getClientRects().length ? o : document.querySelector<HTMLElement>(`[data-calendar-btn]${LIVE}`);
  back?.focus({ preventScroll: true });
}
