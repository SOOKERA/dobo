<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Calendar, in the board's place (App.svelte: it slides in as the board slides away, and
  // back; its bar, CalendarBar, is where a board's path bar is). The space showing, every board
  // (filters come later), at the notes' size. On top, the picked day's month with Today and ‹ › (a
  // week back or on); then the days' strip; then the Agenda. The day picked is shared by its
  // layouts and never saved: each opening starts on today.
  // Built off the page to be ready (rehearse.ts): nothing here writes, scrolls or takes the
  // keyboard as it is made. The board's width, measured as it is laid out (once, for all in it),
  // says how the Agenda shows: a list, or columns of day cards (agendaView.ts `columnsFor`); the
  // Calendar's own, how wide they are.
  // Calendar K4: its layouts (the bar's switch, Agenda · Week · Month) share the place under the
  // strip: each is made once and stays, the ones not showing out of sight (laid out once while the
  // Calendar waits, so the first switch only shows them); a switch cross-fades them, both ways.
  // The Week's days are side by side from a board of 920 px (weekView.ts `weekWideFor`), and its
  // month's row says the days it spans and its number ("7 – 13 · week 50").
  // Calendar K5: the Month has no strip (its days are its own): the strip folds away as it comes,
  // and back as it goes; its ‹ › go a month back or on (monthView.ts `shiftMonth`). Its grid needs
  // a board of 760 px (`monthGridFor`), measured with the others.
  import Icon from "../Icon.svelte";
  import DayStrip from "./DayStrip.svelte";
  import AgendaList from "./AgendaList.svelte";
  import WeekView from "./WeekView.svelte";
  import MonthView from "./MonthView.svelte";
  import CalendarDrop from "./CalendarDrop.svelte";
  import Later from "../places/Later.svelte";
  import { tick, untrack } from "svelte";
  import { store } from "../../lib/store.svelte";
  import { addDays, boardColumns, newWidth } from "../../lib/agendaView";
  import { boardWeekWide, weekName, weekSpan } from "../../lib/weekView";
  import { boardMonthGrid, shiftMonth } from "../../lib/monthView";
  import { calendarNames, type CalendarLayout } from "../../lib/calendarSettings";
  import { nextToMake, withMade } from "../../lib/layoutsMade";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { clearKept, drawBack } from "../../lib/drawnOnce";
  import { showPicked } from "../../lib/calendarLines.svelte";
  import { crumbIn, crumbOut, fadeQuick, reduced } from "../../lib/motion";
  import { cap, dateFmt, t } from "../../lib/i18n.svelte";

  let picked = $derived(new Date(store.calendarDay));
  let month = $derived(cap(dateFmt({ month: "long" }).format(picked)));
  // (Fix F5: its short name, for Large notes in the smallest window: « Déc. 2026 », the year kept.)
  let monthShort = $derived(cap(dateFmt({ month: "short" }).format(picked)));
  let year = $derived(picked.getFullYear());
  /** (A task of its own, after a frame: the rest drawn, and the width measured, before it.) */
  const nextTask = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

  // ---- The board's width: the Agenda's columns ----
  // (The board's width (its column, the tree's room taken: CSS px) and the Calendar's own inside it,
  // the notes' size counted: the columns go by the board's, the cards by the Calendar's. While the
  // Calendar waits out of sight (`data-away`, not laid out), the board's still says what it will
  // open with: the window resized meanwhile, it opens laid out for it, never changing as it comes.)
  let boardPx = 0;
  /** What the board has around the Calendar (its padding and scroll bar), CSS px: known once the
   * Calendar has been laid out, for its width while it waits out of sight. */
  let inset = -1;
  let stepTimer: ReturnType<typeof setTimeout> | undefined;
  let sizedOnce = false;
  let placeEl: HTMLElement | null = null;
  /** Out of sight, not laid out (the place's `data-away`; "warm" is being laid out). */
  const away = () => placeEl?.getAttribute("data-away") === "";
  /** The columns for the board's width as it is now (and, out of sight, the Calendar's width worked
   * out from it), at once. Changed out of sight: laid out again in a calm moment (App.svelte), so
   * the next opening only shows it. */
  function settle() {
    clearTimeout(stepTimer);
    stepTimer = undefined;
    if (!boardPx) return;
    const z = store.zoom || 1;
    const out = away();
    const w = Math.max(0, (boardPx - inset) / z);
    // (App-wide fix round, speed M6: waiting out of sight, closed, what the new width makes of it
    // is kept aside (calendarUi `holdSize`) and taken in the calm moment it is laid out again, or
    // as it opens: never redrawn in the frames of what moved the board, the tree pushing it.)
    const was = calendarUi.sizeAhead();
    const wider = out && inset >= 0 && Math.abs(w - was.width) > 0.5;
    const cols = boardColumns(boardPx, z, was.cols);
    const weekWide = boardWeekWide(boardPx, z, was.weekWide);
    const monthGrid = boardMonthGrid(boardPx, z, was.monthGrid);
    // (Its first size, as it is made, at once.)
    if (out && !store.calendar.open && sizedOnce) return calendarUi.holdSize({ width: wider ? w : was.width, cols, weekWide, monthGrid });
    sizedOnce = true;
    calendarUi.takeSize();
    if (wider) calendarUi.width = w;
    if (out && (wider || cols !== calendarUi.cols || weekWide !== calendarUi.weekWide || monthGrid !== calendarUi.monthGrid)) calendarUi.stale = true;
    calendarUi.cols = cols;
    calendarUi.weekWide = weekWide;
    calendarUi.monthGrid = monthGrid;
  }
  /** The columns follow the board once its width has rested a moment (a window dragged across a
   * step changes them once); the first measure, and an opening, at once. */
  function later() {
    clearTimeout(stepTimer);
    stepTimer = setTimeout(settle, 150);
  }
  function measure(node: HTMLElement) {
    // (The whole room it opens in: the board's column is narrower while its page is out beside it.)
    const board = node.closest<HTMLElement>("[data-board-room]") ?? node.closest<HTMLElement>("[data-board-col]");
    placeEl = node.closest<HTMLElement>(".calendar-place");
    let first = true;
    /** (The widths last seen: a change of height alone (the board easing its height after a
     * resize, for about 0.6 s) never starts the wait for the columns again, `newWidth`.) */
    const widths = new Map<Element, number>();
    // (The sizes the observer gives: never a layout read of its own.)
    const ro = new ResizeObserver((es) => {
      let w = 0;
      const sized = es.map((e) => [e.target, e.contentBoxSize?.[0]?.inlineSize ?? e.contentRect.width] as const);
      const widthChanged = newWidth(widths, sized);
      for (const [target, size] of sized) {
        if (target === board) boardPx = size;
        else w = size;
      }
      // (Laid out: its own width, and what the board has around it.)
      if (w > 0 && !away()) {
        calendarUi.width = w;
        if (boardPx) inset = boardPx - w * (store.zoom || 1);
      }
      if (first) {
        first = false;
        settle();
      } else if (!widthChanged) return;
      else if (calendarUi.cols !== boardColumns(boardPx, store.zoom, calendarUi.cols) || calendarUi.weekWide !== boardWeekWide(boardPx, store.zoom, calendarUi.weekWide) || calendarUi.monthGrid !== boardMonthGrid(boardPx, store.zoom, calendarUi.monthGrid) || (away() && inset >= 0)) later();
      else clearTimeout(stepTimer);
    });
    ro.observe(node);
    if (board) ro.observe(board);
    return { destroy: () => (ro.disconnect(), clearTimeout(stepTimer)) };
  }
  // (Opening: the columns for the board as it is, before it shows; the notes' size changed: the
  // same, once it rests.)
  $effect.pre(() => {
    if (store.calendar.open) untrack(settle);
  });
  $effect(() => {
    void store.zoom;
    untrack(() => boardPx && later());
  });

  // ---- Calendar K4: the layouts, in turn in their place ----
  // (The one showing; the one fading out as another comes, while the Calendar shows: the others
  // wait out of sight, `data-off`, made and laid out. Out of sight, or as the Calendar slides in:
  // the switch is at once.)
  let on = $state<CalendarLayout>(untrack(() => calendarUi.layout));
  let going = $state<CalendarLayout | null>(null);
  const panes: Partial<Record<CalendarLayout, HTMLElement>> = {};
  function pane(node: HTMLElement, l: CalendarLayout) {
    panes[l] = node;
    return { destroy: () => panes[l] === node && delete panes[l] };
  }
  const SWITCH_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  /** (The switch's own motions, to stop at the next switch: never `getAnimations`, which would
   * have the styles worked out first.) */
  let moving: Animation[] = [];
  $effect.pre(() => {
    const l = calendarUi.layout;
    untrack(() => {
      if (l === on) return;
      const was = on;
      on = l;
      for (const a of moving) a.cancel();
      moving = [];
      if (!calendarUi.shown || !calendarUi.settled) return void (going = null);
      going = was;
      // (Once the new one shows: it comes up a little as it fades in, the old one fades where it
      // was.)
      void tick().then(() => {
        if (going !== was || on !== l) return;
        const quick = reduced();
        const into = panes[l]?.animate(quick ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { delay: quick ? 0 : 60, duration: quick ? 120 : 240, easing: SWITCH_EASE, fill: "backwards" });
        const out = panes[was]?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: quick ? 90 : 150, easing: "ease-out", fill: "forwards" });
        moving = [into, out].filter((a): a is Animation => !!a);
        const done = () => going === was && (going = null);
        if (out) void out.finished.then(done, done);
        else done();
      });
    });
  });
  const off = (l: CalendarLayout) => (on !== l && going !== l ? "" : undefined);

  // ---- Far out of sight, skipped only around a big change (breakage fix round, calendar M1) ----
  // (A switch, or the Calendar's opening: the parts drawn once and far out of sight (a Late line,
  // a day of the Week's list, a line of a day card: lib/drawnOnce.ts) are neither laid out nor
  // painted as the layout comes in (`data-far` on the layouts). Once it has settled, in calm idle
  // moments, they are drawn again a few at a time, then the skip is let go: at rest, screen
  // readers and find-in-page reach every line (the owner's call).)
  // (Pre-release fix round, calendar L1: and while it is closed, from the moment it starts to go,
  // out of reach then anyway: it sleeps with those parts skipped, so the next opening paints only
  // what is in sight (a 50–90 ms frame in its slide at a slow CPU with a big Calendar, everything
  // laid out at rest painted), and a warm-up out of sight (the window resized meanwhile) lays out
  // only what isn't skipped (220–245 ms with all of it). Their new size is taken as they are drawn
  // again after the opening.)
  let far = $state(untrack(() => !calendarUi.shown));
  /** (Each big change: a drawing back under way for an earlier one stops.) */
  let farRun = $state(0);
  let layoutsEl = $state<HTMLElement>();
  let farWas = { layout: untrack(() => calendarUi.layout), shown: untrack(() => calendarUi.shown), open: untrack(() => store.calendar.open) };
  $effect.pre(() => {
    const now = { layout: calendarUi.layout, shown: calendarUi.shown, open: store.calendar.open };
    const was = farWas;
    farWas = now;
    // (A switch, the opening, the closing.)
    if (now.layout === was.layout && (now.shown === was.shown || !now.shown) && (now.open || !was.open)) return;
    untrack(() => {
      far = true;
      farRun++;
      if (layoutsEl) clearKept(layoutsEl);
    });
  });
  $effect(() => {
    const run = farRun;
    if (!far || !layoutsEl || !calendarUi.shown || !calendarUi.settled || going) return;
    const root = layoutsEl;
    const stop = () => run !== farRun || !calendarUi.shown;
    untrack(() => {
      void drawBack(root, stop).then(async (done) => {
        if (!done || stop()) return;
        far = false;
        await tick();
        if (!stop()) clearKept(root);
      });
    });
  });
  // (Full audit F8, regressions L2: the layout showing made first, each other one in a task of
  // its own after it, so no single task makes all three; one switched to before then, at once:
  // lib/layoutsMade.)
  let made = $state<CalendarLayout[]>(untrack(() => [calendarUi.layout]));
  $effect.pre(() => {
    const l = calendarUi.layout;
    untrack(() => !made.includes(l) && (made = withMade(made, l)));
  });
  function makeRest(_node: HTMLElement) {
    let live = true;
    void (async () => {
      for (let l = nextToMake(made); l; l = nextToMake(made)) {
        await nextTask();
        if (!live) return;
        made = withMade(made, nextToMake(made) ?? l);
      }
    })();
    return { destroy: () => void (live = false) };
  }
  let week = $derived(calendarUi.layout === "week");
  // Calendar K5: Month.
  let monthly = $derived(calendarUi.layout === "month");
  /** A day picked from the month's row (Today, ‹ ›): brought into sight (calendarLines.svelte.ts
   * `showPicked`). */
  function go(d: Date | number) {
    store.pickCalendarDay(d);
    showPicked();
  }
  let weekKey = $derived(`${weekSpan(store.calendarDay)}|${weekName(store.calendarDay)}`);
</script>

<!-- (Calendar fix F3: Names picked here, every line drawing all three: AgendaRow.) -->
<div class="calendar" use:measure data-names={calendarNames(store.settings)}>
  <div class="month-row">
    <div class="named">
      <h2 class="month">
        {#key `${month} ${year}`}<span class="title" in:crumbIn out:crumbOut><span class="long">{month}</span><span class="short">{monthShort}</span> <span class="year">{year}</span></span>{/key}
      </h2>
      <!-- Calendar K4: the Week's days and its number, beside the month's name, or under it when it
           can't be whole there. -->
      {#if week}
        <p class="span" transition:fadeQuick>{#key weekKey}<span class="crumb" in:crumbIn out:crumbOut>{weekSpan(store.calendarDay)} · {weekName(store.calendarDay)}</span>{/key}</p>
      {/if}
    </div>
    <div class="nav">
      <!-- (Full-audit fix F2, agenda M3 / L3: the day picked brought into sight, Today too when it is
           picked already; the keys in the tips.) -->
      <button class="today" data-tip={t("Today")} data-tip-keys="T" onclick={() => go(store.now)}>{t("Today")}</button>
      {#if monthly}
        <button class="arrow" aria-label={t("Previous month")} data-tip={t("Previous month")} data-tip-keys="PageUp" onclick={() => go(shiftMonth(store.calendarDay, -1))}><Icon name="chev-left" size={15} stroke={2.2} /></button>
        <button class="arrow" aria-label={t("Next month")} data-tip={t("Next month")} data-tip-keys="PageDown" onclick={() => go(shiftMonth(store.calendarDay, 1))}><Icon name="chev-right" size={15} stroke={2.2} /></button>
      {:else}
        <button class="arrow" aria-label={t("Previous week")} data-tip={t("Previous week")} data-tip-keys="PageUp" onclick={() => go(addDays(store.calendarDay, -7))}><Icon name="chev-left" size={15} stroke={2.2} /></button>
        <button class="arrow" aria-label={t("Next week")} data-tip={t("Next week")} data-tip-keys="PageDown" onclick={() => go(addDays(store.calendarDay, 7))}><Icon name="chev-right" size={15} stroke={2.2} /></button>
      {/if}
    </div>
  </div>
  <!-- Calendar K5: no strip in the Month (folded away, kept). -->
  <div class="strip-slot" class:gone={monthly} class:still={!calendarUi.shown || !calendarUi.settled} inert={monthly || undefined}><div class="strip-in"><DayStrip /></div></div>
  <!-- (The list a frame after the rest: never all of it in one frame, its first opening included.) -->
  <Later now={false} started={nextTask}>
    <!-- (`data-switch`: a switch under way, the lines catching up in it arrive as they are: lib/lineCrowd.ts
         `lineMoves`. Breakage fix round, calendar M2.) -->
    <div class="layouts" data-switch={going ? "" : undefined} data-far={far ? "" : undefined} bind:this={layoutsEl} use:makeRest>
      <div class="pane" class:going={going === "agenda"} data-off={off("agenda")} use:pane={"agenda"}>{#if made.includes("agenda")}<AgendaList />{/if}</div>
      <div class="pane" class:going={going === "week"} data-off={off("week")} use:pane={"week"}>{#if made.includes("week")}<WeekView />{/if}</div>
      <div class="pane" class:going={going === "month"} data-off={off("month")} use:pane={"month"}>{#if made.includes("month")}<MonthView />{/if}</div>
    </div>
  </Later>
  <!-- Calendar K3: the When card of a line dropped on a day, or of "+ Add" (over everything here). -->
  <CalendarDrop />
</div>

<style>
  .calendar {
    container: calendar / inline-size;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  /* The month's name (the titles' serif) and its year, Today and the arrows at its end. */
  .month-row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin-bottom: var(--s3);
  }
  /* (The month's name, and in the Week its days and number: beside it, or under it when the row
     can't hold both whole.) */
  .named {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 10px;
  }
  .month {
    flex: 0 1 auto;
    min-width: 0;
    margin: 0;
    display: grid;
    font-weight: 400;
  }
  .span {
    flex: none;
    margin: 0;
    display: grid;
    font-size: var(--t-md);
    font-weight: 500;
    line-height: 1.4;
    color: var(--muted);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .span > .crumb {
    grid-area: 1 / 1;
  }
  /* Calendar K5: the strip folds away for the Month (its days are its own), and back. */
  .strip-slot {
    display: grid;
    grid-template-rows: 1fr;
    transition:
      grid-template-rows 0.3s var(--ease-glide),
      opacity 0.2s var(--ease-out) 0.06s;
  }
  .strip-slot.gone {
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows 0.3s var(--ease-glide),
      opacity 0.14s var(--ease-out);
  }
  .strip-in {
    min-height: 0;
    overflow: clip;
  }
  /* (Out of sight, or as the Calendar slides in: at once.) */
  .strip-slot.still {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .strip-slot,
    .strip-slot.gone {
      transition: none;
    }
  }
  /* Calendar K4: the layouts share their place; those not showing wait out of sight, made (as the
     Calendar waits under the board: App.svelte), laid out with it while it waits. */
  .layouts {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .pane {
    grid-area: 1 / 1;
    min-width: 0;
  }
  /* (The one going, fading where it was, under the one coming, which takes the clicks: never a
     property its lines inherit, which would restyle all of them.) */
  .pane.going {
    position: relative;
    z-index: -1;
  }
  .pane[data-off] {
    position: absolute;
    inset: 0 0 auto 0;
    height: 0;
    overflow: hidden;
    content-visibility: hidden;
  }
  :global(.calendar-place[data-away="warm"]) .pane[data-off] {
    content-visibility: visible;
  }
  .title {
    grid-area: 1 / 1;
    font-family: var(--serif);
    font-size: 24px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .year {
    font-family: var(--sans);
    font-size: var(--t-md);
    font-weight: 500;
    color: var(--muted);
  }
  .nav {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  /* (As the bar's Back: on a card, so they read on any board's look.) */
  .today,
  .arrow {
    height: 30px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      background-color 0.15s,
      color 0.15s,
      border-color 0.15s;
  }
  .today {
    padding: 0 12px;
  }
  .arrow {
    width: 30px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .today:hover,
  .arrow:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .today:active,
  .arrow:active {
    transform: scale(0.96);
  }
  /* Narrow (a 380 px window, « Aujourd’hui »): the month's name and the buttons close up, so the
     year always shows. */
  @container calendar (max-width: 350px) {
    .month-row {
      gap: var(--s2);
    }
    .title {
      font-size: 21px;
    }
    .nav {
      gap: 4px;
    }
    .today {
      padding: 0 9px;
    }
    .arrow {
      width: 28px;
    }
  }
  .short {
    display: none;
  }
  /* (Fix F5: Large notes in the smallest window, about 260 px of the Calendar's own: the month's
     short name, so its year and « Aujourd’hui » both show whole: « Déc. 2026 ».) */
  @container calendar (max-width: 280px) {
    .long {
      display: none;
    }
    .short {
      display: inline;
    }
  }
</style>
