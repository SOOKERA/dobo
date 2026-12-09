<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Calendar's Month (Calendar K5): the picked day's month (its name is in CalendarView's row
  // above, with ‹ › a month back or on).
  // - A wide board (760 px or more: monthView.ts `monthGridFor`): the month's grid, Monday to
  //   Sunday, with EVERY line of each day in it on a slip in its note's colour (no "+3 more": a
  //   week is as tall as its busiest day). A click on a day (its number or its room) opens it in
  //   the Agenda; Back comes back here (calendarUi.svelte.ts `openDayInAgenda`).
  // - A narrower one: the small month (each day's count, red with a deadline), the Deadlines card
  //   (always first under it, folded or not as last left), then the picked day's lines; a tap on a
  //   day shows its lines there. The Late lines (the bar has no room for them there) come last, on
  //   the Agenda's Late card.
  // Another month: it slides in from its side (the grid: the one showing slides away first, then
  // the next one is drawn and comes in, so the two are never laid out together). Another day
  // picked (narrow): its lines slide in from theirs. The board crossing 760 px: the two
  // cross-fade.
  // Built off the page to be ready (rehearse.ts): nothing here writes, scrolls or takes the
  // keyboard as it is made; the grid is drawn a slice of days at a time (`daySliceEnd`).
  import { tick, untrack } from "svelte";
  import MonthGrid from "./MonthGrid.svelte";
  import MonthSmall from "./MonthSmall.svelte";
  import DeadlinesCard from "./DeadlinesCard.svelte";
  import DayCard from "./DayCard.svelte";
  import LateList from "./LateList.svelte";
  import CalendarEmpty from "./CalendarEmpty.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi, keysHome } from "../../lib/calendarUi.svelte";
  import { onlyChanges } from "../../lib/onlyChanges.svelte";
  import { agendaLines, byDay, dayCounts, monthDeadlines, type AgendaLine, type AgendaSource } from "../../lib/agenda";
  import { keepLines, keepPathSource } from "../../lib/agendaView";
  import { deadlineDays, keepMonthDays, monthDays, monthSpan, monthWeeks, daySliceEnd, drawnWeeks, type MonthDay } from "../../lib/monthView";
  import { intoView, showPicked, showPickedWeek, weekOwnsScroll } from "../../lib/calendarLines.svelte";
  import { calendarNames } from "../../lib/calendarSettings";
  import { moveDay } from "../../lib/calendar";
  import { dayKey } from "../../lib/plan";
  import { glide, placeIn, placeOut, reduced } from "../../lib/motion";
  import { NOT_OFF, quietOut } from "../../lib/shield";

  // (`wide`: the grid or the small month whatever the board's width: the rehearsal builds both.)
  let { wide: asked }: { wide?: boolean } = $props();
  let wide = $derived(asked ?? calendarUi.monthGrid);

  // (While another layout shows, the day it last had: a day or a month picked there redraws
  // nothing here; it catches up as it shows again. calendarUi.svelte.ts `dayOf`.)
  let pickedMs = $derived(calendarUi.dayOf("month"));
  let picked = $derived(new Date(pickedMs));
  let pickedKey = $derived(dayKey(pickedMs));
  let monthAt = $derived(picked.getFullYear() * 12 + picked.getMonth());
  /** The month the grid shows: the picked day's, once the one showing has slid away (`leave`). */
  let gridAt = $state(untrack(() => monthAt));
  let viewAt = $derived(wide ? gridAt : monthAt);
  let year = $derived(Math.floor(viewAt / 12));
  let month = $derived(viewAt - Math.floor(viewAt / 12) * 12);
  // (Full-audit fix F4: the lines and the time as the Month last read them while another layout
  // shows: a write, the clock, redraw nothing here then (calendarUi.svelte.ts `sourceOf`).)
  // (Smooth round G5: the time, the Names and the paths each read through `onlyChanges`, so a
  // day picked, a layout chosen or a setting written never wakes every line: only what changed.)
  const nowOf = onlyChanges(() => calendarUi.nowOf("month"));
  let nowMs = $derived(nowOf.now);
  let now = $derived(new Date(nowMs));
  let todayKey = $derived(dayKey(nowMs));
  const namesOf = onlyChanges(() => calendarNames(store.settings));
  let names = $derived(namesOf.now);

  // (Each line kept as it was while nothing of it changed, each day while its lines are the same:
  // a tick redraws its day only.)
  let weeks = $derived(monthWeeks(year, month));
  let linesWere: AgendaLine[] = [];
  let lines = $derived((linesWere = keepLines(linesWere, agendaLines(calendarUi.sourceOf("month"), monthSpan(weeks), nowMs))));
  let daysWere: MonthDay[][] = [];
  let days = $derived((daysWere = keepMonthDays(daysWere, monthDays(byDay(lines), weeks, month))));
  let pathsWere: AgendaSource | null = null;
  const pathsOf = onlyChanges(() => (pathsWere = keepPathSource(pathsWere, calendarUi.sourceOf("month"))));
  let paths = $derived(pathsOf.now);
  let counts = $derived(wide ? null : dayCounts(lines));
  let deadlines = $derived(wide ? [] : deadlineDays(monthDeadlines(lines, year, month, nowMs)));
  // (Smooth round G5, S19: held while another layout shows, calendarUi.svelte.ts `lateOf`.)
  let late = $derived(wide ? [] : calendarUi.lateOf("month"));
  // (Nothing to show at all, in the space or on the boards picked: said calmly in the month's
  // place, as the Agenda does (calendarUi.svelte.ts `empty`). Looked at only when this month has
  // nothing.)
  let empty = $derived(!lines.length && !calendarUi.lateOf("month").length ? calendarUi.empty : null);
  // (The Late card gone, none late any more, with the keyboard in it: the keyboard goes to the day
  // picked.)
  let lateSlot = $state<HTMLElement>();
  $effect.pre(() => {
    if (!late.length) untrack(() => lateSlot?.contains(document.activeElement) && void tick().then(keysHome));
  });
  let pickedDay = $derived(days.flat().find((d) => d.key === pickedKey) ?? { key: pickedKey, day: picked, inMonth: true, lines: [] });

  // ---- How they come ----
  /** Which way a month or a day slides in: from the right for a later one. */
  let dir = $state(1);
  let dayDir = $state(1);
  let monthWas = untrack(() => monthAt);
  let dayWas = untrack(() => pickedMs);
  $effect.pre(() => {
    const m = monthAt;
    const d = pickedMs;
    untrack(() => {
      if (m !== monthWas) dir = m > monthWas ? 1 : -1;
      if (d !== dayWas) dayDir = d > dayWas ? 1 : -1;
      monthWas = m;
      dayWas = d;
    });
  });
  // (Out of sight, while it slides in, opening, or as the Month comes in place of another layout
  // (it catches up with the day picked there): at once, never a motion inside that motion.)
  let steady = false;
  $effect(() => {
    steady = calendarUi.sees("month") && calendarUi.settled;
  });
  const calm = () => steady && calendarUi.sees("month") && calendarUi.settled;
  const slideIn = (node: Element, p: { dir: number }) => (calm() ? placeIn(node, p) : { duration: 0 });
  const slideOut = (node: Element, p: { dir: number }) => (calm() ? placeOut(node, p) : { duration: 0 });
  /** The grid of the next month, as it comes in (the one before has gone: `leave`). */
  const monthIn = (_n: Element, p: { dir: number }) =>
    !calm() ? { duration: 0 } : reduced() ? { duration: 140, css: (k: number) => `opacity:${k}` } : { duration: 300, easing: glide, css: (k: number, u: number) => `opacity:${k.toFixed(3)};transform:translateX(${(p.dir * u * 28).toFixed(2)}px)` };
  // (Another month on the grid: the one showing slides away first (never two grids laid out and
  // painted together, nor a whole grid made `inert` as a transition out would), then the next is
  // drawn, a slice at a time, as it comes in.)
  let gridEl = $state<HTMLElement>();
  let leaving: Animation | null = null;
  /** The grid gone out of sight, its lines put away before the next month is drawn. */
  let emptied = $state(false);
  /** Its height kept while the next month is drawn (the page below never jumps, nor the scroll). */
  let holdH = $state(0);
  $effect.pre(() => {
    const m = monthAt;
    untrack(() => {
      if (m === gridAt || leaving) return;
      if (!wide || !calm() || reduced() || !gridEl) return void (gridAt = m);
      const d = m > gridAt ? 1 : -1;
      dir = d;
      // (As last laid out, from its observer: never read from the page here.)
      holdH = gridH || gridEl.offsetHeight;
      const anim = gridEl.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-d * 22}px)` }], { duration: 130, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
      leaving = anim;
      const done = () => {
        // (Back to the month showing meanwhile: it stays, shown again.)
        if (monthAt === gridAt) {
          leaving = null;
          holdH = 0;
          return anim.cancel();
        }
        // (Its lines put away in a frame of their own, out of sight; the next month's drawn in
        // the next one.)
        emptied = true;
        requestAnimationFrame(() => {
          leaving = null;
          emptied = false;
          gridAt = monthAt;
        });
      };
      anim.finished.then(done, done);
    });
  });
  const fadeIn = (_n: Element) => (calm() ? { delay: 90, duration: 220, css: (k: number) => `opacity:${k.toFixed(3)}` } : { duration: 0 });
  const fadeOut = (_n: Element) => (calm() ? { duration: 160, css: (k: number) => `opacity:${k.toFixed(3)}` } : { duration: 0 });

  // ---- The grid, a slice of weeks at a time ----
  /** The lines drawn at once, then each frame (a slice of the grid at 1440 px, CPU 4× slower, a
   * task of about 30 ms: full-audit fix F4). */
  const FIRST = 8;
  const SLICE = 5;
  // (The grid holds no lines until the Month first shows (its opening included): it is then drawn
  // a slice of days at a time as it comes, never as a whole grid at once. Once drawn, it keeps them
  // while another layout shows, as the Week does (full-audit fix F4): out of sight it is neither
  // laid out nor painted (CalendarView `data-off`), and its lines are held as they were
  // (`sourceOf`), so coming back only shows it. The Calendar closed, it puts them away a moment
  // after (it slides away first): opened again, the whole grid would be laid out in one frame; it
  // is drawn a slice at a time instead. The small month is light: always there.)
  let live = $derived(calendarUi.layout === "month" && store.calendar.open);
  let kept = $state(untrack(() => live));
  $effect(() => {
    if (live) return void (kept = true);
    if (store.calendar.open) return;
    const t = setTimeout(() => (kept = false), 450);
    return () => clearTimeout(t);
  });
  /** The days drawn so far, in reading order. */
  let drawn = $state(untrack(() => daySliceEnd(days, 0, FIRST)));
  let all = $derived(days.length * 7);
  $effect.pre(() => {
    void viewAt;
    void wide;
    void kept;
    untrack(() => (drawn = daySliceEnd(days, 0, FIRST)));
  });
  $effect(() => {
    if (!wide || !kept || drawn >= all) return;
    const f = requestAnimationFrame(() => (drawn = daySliceEnd(days, drawn, SLICE)));
    return () => cancelAnimationFrame(f);
  });
  $effect(() => {
    if (holdH && !emptied && !leaving && drawn >= all) holdH = 0;
  });
  let shownWeeks = $derived(!wide ? days : !kept || emptied ? [] : drawn >= all ? days : drawnWeeks(days, drawn));

  // ---- The paths' room: one measure for all the lines ----
  let rootEl = $state<HTMLElement>();
  /** What a slip has around its words (the grid), and a line on a card (the picked day). */
  let slipChrome = $state(44);
  let rowChrome = $state(124);
  let measuredAt = "";
  // (Read once the frame is drawn (full-audit fix F4): the page then laid out already, the read
  // costs nothing; read as the grid is made, it laid the whole page out in the middle of it.)
  let measuring = false;
  // (App-wide fix round, speed H1: measured again only while the Month shows (the first measure,
  // as it is made, wherever it is): out of sight, a read here lays out the hidden Month for nobody.
  // Changed meanwhile, it measures as it shows next.)
  $effect(() => {
    const at = `${store.zoom}|${wide}`;
    void shownWeeks;
    void pickedDay;
    const seen = calendarUi.sees("month");
    untrack(() => {
      if (at === measuredAt || measuring || !rootEl || (measuredAt && !seen)) return;
      measuring = true;
      requestAnimationFrame(() =>
        setTimeout(() => {
          measuring = false;
          // (Not there yet, or changed meanwhile: the next change tries again.)
          if (at !== `${store.zoom}|${wide}` || !rootEl?.isConnected) return;
          const sel = wide ? ".cell .slip .body" : ".picked-day .line .body";
          const b = rootEl.querySelector<HTMLElement>(sel);
          const box = b?.closest<HTMLElement>(wide ? ".cell" : ".card");
          if (!b?.clientWidth || !box?.clientWidth) return;
          if (wide) slipChrome = box.clientWidth - b.clientWidth;
          else rowChrome = box.clientWidth - b.clientWidth;
          measuredAt = at;
        }),
      );
    });
  });
  let width = $derived(calendarUi.width);
  /** The grid's own width as last laid out (its card: its 1 px edges, seven columns); the
   * Calendar's before it ever was. Out of sight (not laid out) it keeps the last one. */
  let gridW = $state(0);
  /** Its height as last laid out (kept while the next month is drawn: `holdH`). Not a state:
   * nothing redraws for it. */
  let gridH = 0;
  function sized(node: HTMLElement) {
    const ro = new ResizeObserver((es) => {
      const w = es[0]?.contentBoxSize?.[0]?.inlineSize ?? es[0]?.contentRect.width ?? 0;
      const h = es[0]?.contentBoxSize?.[0]?.blockSize ?? es[0]?.contentRect.height ?? 0;
      if (w > 0 && Math.abs(w - gridW) > 0.5) gridW = w;
      if (w > 0 && h > 0) gridH = h;
    });
    ro.observe(node);
    return { destroy: () => ro.disconnect() };
  }
  let cellW = $derived(gridW || width);
  let cellRoom = $derived(cellW ? Math.max(0, (cellW - 2) / 7 - slipChrome) : 0);
  let dayRoom = $derived(width ? Math.max(0, width - rowChrome) : 0);

  // (Full-audit fix F4: a day tapped in the small month, its lines out of sight under the Deadlines
  // card: they come up to the board's top as they slide in, so the tap shows what it did
  // (calendarLines.svelte.ts `showPicked`, as a day picked from the strip). The keyboard's picks
  // never scroll.)
  const tapped = () => showPicked();

  // ---- The keyboard ----
  /** The keyboard among the days (either look): the arrows a day or a week, Home / End the week's
   * ends, Page Up / Page Down a month (Shift: a year), as the When calendar; the day it lands on
   * is picked (in another month, that month comes). */
  function keys(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // (On a line of the grid: the lines' own keys (calendarLines.svelte.ts `calendarKey`): ← / → to
    // the next day's first line, as in the Week and the Agenda; ↑ / ↓ line to line. Full-audit fix F4.)
    if ((e.target as Element | null)?.closest?.("li.line")) return;
    const to = moveDay(new Date(store.calendarDay), e.key, e.shiftKey);
    if (!to || (e.shiftKey && e.key !== "PageUp" && e.key !== "PageDown")) return;
    e.preventDefault();
    e.stopPropagation();
    store.pickCalendarDay(to);
    void tick().then(() => focusDay(to));
  }
  /** A day the keyboard goes to once it is drawn (another month on the grid: once it has come),
   * brought into view under the top that stays (week-month M3, full-audit fix F4). */
  let keysTo = $state<string | null>(null);
  /** (Last fix round, M2.) The day the keyboard lands on as the Month comes, its week brought into
   * sight by `showPickedWeek`: no scroll of its own (its "nearest" stopped at the date row). Looked
   * at once that is done: still out of sight, brought into view then. */
  let keysQuiet = false;
  function land(el: HTMLElement) {
    keysTo = null;
    el.focus({ preventScroll: true });
    if (!keysQuiet) return intoView(el);
    keysQuiet = false;
    setTimeout(() => document.activeElement === el && offView() && intoView(el), 1300);
  }
  /** The keyboard's day out of the board's view, whole or in part. */
  function offView() {
    const s = rootEl?.closest<HTMLElement>(".scroll");
    const el = document.activeElement as HTMLElement | null;
    if (!s || !el) return false;
    const v = s.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return r.top < v.top || r.bottom > v.bottom;
  }
  function focusDay(d: Date | number, quiet = false) {
    const k = dayKey(d);
    keysQuiet = quiet;
    const el = rootEl?.querySelector<HTMLElement>(`.page${NOT_OFF} button[data-day="${k}"]`);
    if (el && !leaving) land(el);
    else keysTo = k;
  }
  $effect(() => {
    const k = keysTo;
    void shownWeeks;
    if (!k || emptied) return;
    untrack(() => {
      if (leaving) return;
      const el = rootEl?.querySelector<HTMLElement>(`.page${NOT_OFF} button[data-day="${k}"]`);
      if (el) land(el);
    });
  });
  // Opened from the keyboard (or back from a day opened in the Agenda): the keyboard goes to the
  // day picked once it shows.
  $effect(() => {
    if (!calendarUi.wantKeys || !calendarUi.sees("month") || !store.calendar.open) return;
    const f = requestAnimationFrame(() => {
      focusDay(store.calendarDay, weekOwnsScroll());
      calendarUi.wantKeys = false;
    });
    return () => cancelAnimationFrame(f);
  });
  // (App-wide fix round, time L7, owner's call: the Month coming into sight, opened on it or chosen
  // in the bar, shows the day picked's week (today's, as the Calendar opens) when it is below the
  // fold: calendarLines.svelte.ts `showPickedWeek`. Not again while it stays in sight.)
  let inSight = false;
  $effect(() => {
    const now = calendarUi.sees("month") && calendarUi.settled;
    untrack(() => {
      if (now && !inSight) showPickedWeek();
      inSight = now;
    });
  });
  // (A day opened in the Agenda comes back here only while that Agenda shows: another layout
  // chosen, or the Calendar closed, forgets it.)
  $effect.pre(() => {
    if (!store.calendar.open || store.calendar.layout !== "agenda") untrack(() => (calendarUi.backTo = null));
  });
</script>

{#if empty}
  <div class="empty-slot" in:fadeIn out:fadeOut><CalendarEmpty {empty} /></div>
{/if}
<!-- (`data-drawing`: its grid still drawn a slice at a time; calendarLines `showPickedWeek` waits.) -->
<div class="month-view" class:wide bind:this={rootEl} style:display={empty ? "none" : null} data-drawing={wide && kept && drawn < all ? "" : null}>
  {#key wide}
    <div class="look" use:quietOut in:fadeIn out:fadeOut>
      {#if wide}
        <div class="pages" style:min-height={holdH ? `${holdH}px` : null} use:sized>
          {#key gridAt}
            <div class="page" bind:this={gridEl} in:monthIn={{ dir }}>
              <MonthGrid weeks={shownWeeks} month={viewAt} {pickedKey} {todayKey} {names} {paths} room={cellRoom} {keys} />
            </div>
          {/key}
        </div>
      {:else}
        <div class="pages">
          {#key monthAt}
            <div class="page" use:quietOut in:slideIn={{ dir }} out:slideOut={{ dir }}>
              <MonthSmall weeks={days} counts={counts ?? new Map()} {pickedKey} {todayKey} {keys} {tapped} />
            </div>
          {/key}
        </div>
        <DeadlinesCard groups={deadlines} {year} {month} {now} {names} {paths} room={dayRoom} />
        <div class="pages picked-day">
          {#key pickedKey}
            <div class="page" use:quietOut in:slideIn={{ dir: dayDir }} out:slideOut={{ dir: dayDir }}>
              <DayCard day={pickedDay} {now} today={pickedKey === todayKey} picked={false} {names} room={dayRoom} {paths} />
            </div>
          {/key}
        </div>
        {#if late.length}
          <div class="late-slot" bind:this={lateSlot} use:quietOut in:fadeIn out:fadeOut>
            <!-- (Once none is late, the lines as they were leave with the card.) -->
            <LateList lines={calendarUi.lateShownOf("month")} {names} room={dayRoom} {paths} layout="month" />
          </div>
        {/if}
      {/if}
    </div>
  {/key}
</div>

<style>
  .month-view {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  /* (The grid and the small month share the place while one goes and the other comes.) */
  .look {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  .pages {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .page {
    grid-area: 1 / 1;
    min-width: 0;
  }
</style>
