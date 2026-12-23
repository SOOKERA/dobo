<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Week (Calendar K4): the picked day's week, Monday to Sunday, every line of every day, each
  // day as long as it needs (a day with nothing keeps its place: "Nothing planned"). Each line on a
  // slip in its note's colour, its place in it as a second quiet line (AgendaRow `slip`: what the
  // Agenda's lines do, its lines do).
  // - A narrow board: a column of days, one under the other, each day's name and date at its left
  //   (today filled with the ink, the day picked outlined, the weekend a touch tinted); the Late
  //   card first, as in the Agenda (on a wide board, the bar's "n late").
  // - A wide board (920 px, weekView.ts `weekWideFor`): the seven days side by side, in columns as
  //   wide together as the strip and the month's row above them, each with how many of its lines
  //   are still to do; today's head filled with the ink.
  // Today has a Now line among its lines (before the first one still to come). A day's name picks
  // it (the strip, the month's row and the other layouts follow); it is the Week's one stop for the
  // keyboard: ← / → a day, Page Up / Page Down a week (the Calendar's own keys, calendarLines.svelte.ts
  // `calendarKey`: the keyboard follows to the new day's name once its week shows). From today on,
  // "+ Add" at each day's foot (AddOnDay). Another week: its days slide in from its side; the board
  // widened or narrowed past 920 px: they cross-fade.
  // Made with the Calendar and kept out of sight while another layout shows (CalendarView): nothing
  // here writes, scrolls or takes the keyboard as it is made.
  import { tick, untrack } from "svelte";
  import AgendaRow from "./AgendaRow.svelte";
  import LateList from "./LateList.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi, keysHome } from "../../lib/calendarUi.svelte";
  import { onlyChanges } from "../../lib/onlyChanges.svelte";
  import { sliceAway, AWAY_LINES } from "../../lib/awayWork";
  import { agendaLines, byDay, mondayOf, type AgendaLine, type AgendaSource } from "../../lib/agenda";
  import { dayHead, keepDays, keepLines, keepPathSource, nowAt, sliceEnd, type ListDay } from "../../lib/agendaView";
  import { openCount, weekDays, weekdayTag, weekRange } from "../../lib/weekView";
  import { dayWords } from "../../lib/monthView";
  import { calendarNames } from "../../lib/calendarSettings";
  import { dayKey } from "../../lib/plan";
  import { reduced } from "../../lib/motion";
  import { quietOut } from "../../lib/shield";
  import { t } from "../../lib/i18n.svelte";
  // (Calendar K3: a line carried onto a day here moves to it, its When card asking first.)
  import { dropZone } from "../../lib/dropZone.svelte";
  import AddOnDay from "./AddOnDay.svelte";
  import CalendarEmpty from "./CalendarEmpty.svelte";
  import { drawnOnce } from "../../lib/drawnOnce";

  // (While another layout shows, the day picked as it last saw it: calendarUi.svelte.ts `dayOf`.)
  let mondayMs = $derived(mondayOf(calendarUi.dayOf("week")).getTime());
  let pickedKey = $derived(dayKey(calendarUi.dayOf("week")));
  // (Full-audit fix F4: the lines and the time as the Week last read them while another layout
  // shows: a write, the clock, redraw nothing here then (calendarUi.svelte.ts `sourceOf`).)
  // (Smooth round G5: the time, the Names and the paths each read through `onlyChanges`, so a
  // day picked, a layout chosen or a setting written never wakes every line: only what changed.)
  const nowOf = onlyChanges(() => calendarUi.nowOf("week"));
  let nowMs = $derived(nowOf.now);
  let now = $derived(new Date(nowMs));
  let todayKey = $derived(dayKey(now));
  const namesOf = onlyChanges(() => calendarNames(store.settings));
  let names = $derived(namesOf.now);
  // (The week drawn, and how: the picked day's and the board's, once the page has turned to them.)
  let weekMs = $state(untrack(() => mondayMs));
  let wide = $state(untrack(() => calendarUi.weekWide));

  // (Each line kept as it was when nothing of it changed, each day while its lines are the same:
  // the clock's tick, another day picked in the same week, redraw nothing.)
  let linesWere: AgendaLine[] = [];
  let lines = $derived((linesWere = keepLines(linesWere, agendaLines(calendarUi.sourceOf("week"), weekRange(weekMs), nowMs))));
  let daysWere: ListDay[] = [];
  let days = $derived((daysWere = keepDays(daysWere, weekDays(byDay(lines), weekMs))));
  let pathsWere: AgendaSource | null = null;
  const pathsOf = onlyChanges(() => (pathsWere = keepPathSource(pathsWere, calendarUi.sourceOf("week"))));
  let paths = $derived(pathsOf.now);

  // ---- The Late card (a narrow board) ----
  // (Smooth round G5, S19: held while another layout shows, calendarUi.svelte.ts `lateOf`.)
  let late = $derived(calendarUi.lateOf("week"));
  // (Nothing to show at all, in the space or on the boards picked: said calmly in the week's place,
  // as the Agenda does (calendarUi.svelte.ts `empty`). Looked at only when this week has nothing.)
  let empty = $derived(!lines.length && !late.length ? calendarUi.empty : null);
  let lateSlot = $state<HTMLElement>();
  $effect.pre(() => {
    if (!late.length) untrack(() => lateSlot?.contains(document.activeElement) && void tick().then(keysHome));
  });

  // ---- Another week, or the board past 920 px: the page turns ----
  // The week goes, sliding a little to the side it leaves by and fading, and the new one comes in
  // from the other (a week back: the other way); the board past 920 px, they cross-fade. One page,
  // never two at once: the old one is gone before the new one is drawn (no frame lays out both).
  // Out of sight, another layout showing, or as the Calendar slides in: at once.
  let pageEl = $state<HTMLElement>();
  let turning = $state(false);
  /** (The page's motion coming in, stopped if it turns again meanwhile: never `getAnimations`.) */
  let coming: Animation | null = null;
  const TURN_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  $effect.pre(() => {
    const m = mondayMs;
    const w = calendarUi.weekWide;
    untrack(() => {
      if ((m === weekMs && w === wide) || turning) return;
      const el = pageEl;
      if (!calm() || !el) return void ((weekMs = m), (wide = w));
      turning = true;
      paging = true;
      const quick = reduced();
      const dir = w !== wide ? 0 : m > weekMs ? 1 : -1;
      coming?.cancel();
      const out = el.animate(dir && !quick ? [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-dir * 24}px)` }] : [{ opacity: 1 }, { opacity: 0 }], { duration: quick ? 80 : 110, easing: "ease-in", fill: "forwards" });
      const turn = () => {
        turning = false;
        // (The week and the board as they are now: picked again meanwhile, the latest.)
        const to = mondayMs;
        const d = calendarUi.weekWide !== wide ? 0 : to > weekMs ? 1 : to < weekMs ? -1 : dir;
        weekMs = to;
        wide = calendarUi.weekWide;
        void tick().then(() => {
          out.cancel();
          coming = el.animate(d && !quick ? [{ opacity: 0, transform: `translateX(${d * 32}px)` }, { opacity: 1, transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], { duration: quick ? 140 : 260, easing: TURN_EASE, fill: "backwards" });
        });
      };
      void out.finished.then(turn, turn);
    });
  });
  // (Full-audit fix F4: from the turn's start until the new week's days are all drawn (they push its
  // later days down as they come), `data-turning` on the Week says so: the day picked is brought
  // into sight then (calendarLines.svelte.ts `showPicked`; the owner's call: a narrow Week goes to
  // the day picked as the week turns), and the keyboard follows then.)
  let paging = $state(false);
  $effect(() => {
    if (paging && !turning && drawn >= days.length) paging = false;
  });

  // (A new week is drawn a slice at a time, as the Agenda's list: its first days' lines at once,
  // the next ones a few each frame (every day's name and card at once), so no frame is long. It
  // comes sliding in, so a small first slice: measured on a production build, CPU 4× slower.)
  const FIRST = 8;
  const SLICE = 6;
  let drawn = $state(untrack(() => sliceEnd(days, 0, FIRST)));
  $effect.pre(() => {
    void weekMs;
    void wide;
    untrack(() => (drawn = sliceEnd(days, 0, FIRST)));
  });
  $effect(() => {
    if (drawn >= days.length) return;
    // (App-wide fix round, speed M11: out of sight, small slices in idle moments, in turn with the
    // other lists', lib/awayWork.ts.)
    if (!calendarUi.shown) return sliceAway(() => (drawn = sliceEnd(days, drawn, AWAY_LINES)));
    const f = requestAnimationFrame(() => (drawn = sliceEnd(days, drawn, SLICE)));
    return () => cancelAnimationFrame(f);
  });
  const fadeIn = (_n: Element) => ({ delay: 90, duration: 220, css: (t: number) => `opacity:${t.toFixed(3)}` });
  const fadeOut = (_n: Element) => ({ duration: 160, css: (t: number) => `opacity:${t.toFixed(3)}` });
  // (Out of sight, another layout showing, or while the Calendar slides in: at once.)
  const calm = () => calendarUi.sees("week") && calendarUi.settled;
  // (Smooth round G5: its Late card catching up as the Week comes in place of another layout (it
  // was held, `lateOf`): at once, never a fade inside the switch's, as the Month does.)
  let steady = false;
  $effect(() => {
    steady = calendarUi.sees("week") && calendarUi.settled;
  });
  const lateIn = (node: Element) => (steady && calm() ? fadeIn(node) : { duration: 0 });
  const lateOut = (node: Element) => (steady && calm() ? fadeOut(node) : { duration: 0 });

  // ---- The paths' room ----
  // (A column's width on a wide board, the list's on a narrow one, less what a slip has around
  // its words: measured from the first slip laid out, again when the notes' size or the look
  // changes. The Late card's lines, the same way from its own.)
  const GAP = 10;
  let width = $derived(calendarUi.width);
  let colW = $derived(wide ? (width - GAP * 6) / 7 : width);
  let chrome = $state(70);
  let lateChrome = $state(124);
  let room = $derived(width ? Math.max(0, colW - chrome) : 0);
  let lateRoom = $derived(width ? Math.max(0, width - lateChrome) : 0);
  let rootEl = $state<HTMLElement>();
  let chromeAt = "";
  let lateAt = "";
  // (App-wide fix round, speed M11: read once the frame is drawn, as the Month does: read as the
  // Week is made, out of sight at start-up, it laid the whole Calendar out in the middle of it.)
  let measuring = false;
  $effect(() => {
    const at = `${store.zoom}|${wide}`;
    void days;
    void late.length;
    void calendarUi.layout;
    // (App-wide fix round, speed H1: measured again only while the Week shows (the first measure,
    // as it is made, wherever it is): out of sight, a read here lays out the hidden Week for
    // nobody. Changed meanwhile, it measures as it shows next.)
    const seen = calendarUi.sees("week");
    untrack(() => {
      if (!rootEl || measuring) return;
      const rows = at !== chromeAt && (!chromeAt || seen);
      const lates = `${store.zoom}` !== lateAt && (!lateAt || seen);
      if (!rows && !lates) return;
      measuring = true;
      requestAnimationFrame(() =>
        setTimeout(() => {
          measuring = false;
          if (!rootEl?.isConnected) return;
          if (rows && at === `${store.zoom}|${wide}`) {
            const b = rootEl.querySelector<HTMLElement>(".page .line .body");
            const box = b?.closest<HTMLElement>(wide ? ".col" : ".wlist");
            if (b?.clientWidth && box?.clientWidth) {
              chrome = box.clientWidth - b.clientWidth;
              chromeAt = at;
            }
          }
          if (lates && `${store.zoom}` === at.split("|")[0]) {
            const b = rootEl.querySelector<HTMLElement>(".late-slot .line .body");
            if (b?.clientWidth && rootEl.clientWidth) {
              lateChrome = rootEl.clientWidth - b.clientWidth;
              lateAt = `${store.zoom}`;
            }
          }
        }),
      );
    });
  });

  // (A day's name as screen readers say it: its name and date, and on a wide board the count its
  // head shows ("8 to do", from today on).)
  const label = (d: ListDay) => {
    const h = dayHead(d.day, now);
    return wide && d.key >= todayKey ? dayWords(`${h.name}, ${h.date}`, d.lines, false) : `${h.name}, ${h.date}`;
  };
</script>

{#snippet nowMark()}
  <li class="now" aria-hidden="true"><span>{#if !wide}{t("now")}{/if}</span></li>
{/snippet}
{#snippet dayLines(d: ListDay)}
  {@const nowI = d.key === todayKey ? nowAt(d.lines, nowMs) : -1}
  {#if d.lines.length}
    <ul class="lines">
      {#each d.lines as l, i (l.key)}
        {#if i === nowI}{@render nowMark()}{/if}
        <AgendaRow line={l} {names} {room} {paths} slip />
      {/each}
      {#if nowI === d.lines.length}{@render nowMark()}{/if}
    </ul>
  {:else}
    <p class="none">{t("Nothing planned")}</p>
  {/if}
  <!-- (Calendar K3: "+ Add" from today on; on a wide board its column names the day already.) -->
  {#if d.key >= todayKey}<AddOnDay day={d.day} today={d.key === todayKey} short={wide} />{/if}
{/snippet}

<div class="week" class:wide aria-label={t("Week")} role="region" bind:this={rootEl} data-turning={paging || undefined}>
  {#if !wide && late.length}
    <div class="late-slot" bind:this={lateSlot} use:quietOut in:lateIn out:lateOut>
      <!-- (Once none is late, the lines as they were leave with the card.) -->
      <LateList lines={calendarUi.lateShownOf("week")} {names} room={lateRoom} {paths} layout="week" />
    </div>
  {/if}
  {#if empty}
    <div class="empty-slot" in:lateIn out:lateOut><CalendarEmpty {empty} /></div>
  {/if}
  <div class="page" bind:this={pageEl} style:display={empty ? "none" : null}>
    {#if wide}
      <div class="cols">
        {#each days as d, i (d.key)}
          {@const today = d.key === todayKey}
          {@const open = d.key >= todayKey ? openCount(d.lines) : 0}
          <section class="col" class:today class:picked={d.key === pickedKey && !today} class:past={d.key < todayKey} data-day={d.key} use:dropZone={d.key}>
            <button class="head" data-week-head data-drop-head tabindex={d.key === pickedKey ? 0 : -1} aria-pressed={d.key === pickedKey} aria-label={label(d)} onclick={() => store.pickCalendarDay(d.day)}>
              <span class="w">{weekdayTag(d.day)}</span><span class="n">{d.day.getDate()}</span>
              {#if open}<span class="k">{t("{n} to do", { n: open })}</span>{/if}
            </button>
            <div class="body">{#if i < drawn}{@render dayLines(d)}{/if}</div>
          </section>
        {/each}
      </div>
    {:else}
      <!-- (A day skipped far out of sight once drawn with its lines: lib/drawnOnce.ts.) -->
      <div class="wlist" use:drawnOnce={{ sel: "section.day:has(> .body > *)", deep: true }}>
        {#each days as d, i (d.key)}
          {@const today = d.key === todayKey}
          {@const end = d.day.getDay() === 0 || d.day.getDay() === 6}
          <section class="day" class:today class:picked={d.key === pickedKey && !today} class:past={d.key < todayKey} class:end data-day={d.key} use:dropZone={d.key}>
            <button class="label" data-week-head data-drop-head tabindex={d.key === pickedKey ? 0 : -1} aria-pressed={d.key === pickedKey} aria-label={label(d)} onclick={() => store.pickCalendarDay(d.day)}>
              <span class="w">{weekdayTag(d.day)}</span><span class="n">{d.day.getDate()}</span>
            </button>
            <div class="body">{#if i < drawn}{@render dayLines(d)}{/if}</div>
          </section>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .week {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  .page {
    min-width: 0;
  }
  .lines {
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  /* A day with nothing: said quietly, its place kept. */
  .none {
    margin: 0;
    font-size: var(--t-sm);
    line-height: 1.4;
    color: var(--muted);
  }
  /* The day's name: a button (it picks the day), dressed as a label. */
  .label,
  .head {
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
    transition:
      background-color 0.15s,
      box-shadow 0.15s;
  }
  .w {
    font-size: 10.5px;
    font-weight: 550;
    color: var(--muted);
  }
  .n {
    font-size: 16px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  /* A day gone by: quieter, as in the Month (never paler than its weekday). */
  .past .n {
    color: var(--muted);
    font-weight: 500;
  }

  /* ---- A narrow board: a column of days, on one card ---- */
  .wlist {
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
    overflow: hidden;
  }
  .day {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr);
    column-gap: 10px;
    align-items: start;
    padding: 8px 10px 8px 8px;
    /* (Smooth round G5, S17: a day far out of sight is neither laid out nor painted until it
       nears, as the Agenda's, around a big change only (a switch, the opening: CalendarView
       `far`; at rest every day is drawn, for screen readers), and only once drawn with its lines,
       at the height it was drawn at (lib/drawnOnce.ts): a day is 100 to 700 px, so a guess for one
       never drawn was never close, and the view jumped as it came in, scrolling up (breakage fix
       round, calendar M1). Its focus rings are inside its own padding: nothing is cut.) */
    contain-intrinsic-size: auto 96px;
  }
  :global(.layouts[data-far]) .day:global([data-drawn]:not([data-kept])) {
    content-visibility: auto;
  }
  .day + .day {
    border-top: 1px solid var(--line);
  }
  /* (The weekend, a touch tinted: the week's two parts at a glance.) */
  .day.end {
    background: color-mix(in srgb, var(--chip) 40%, transparent);
  }
  .label {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 4px 0 5px;
    border-radius: var(--r-md);
    line-height: 1.1;
  }
  .label:hover {
    background: var(--hover);
  }
  /* Today: filled with the ink (as in the strip). The day picked: outlined. */
  .today .label {
    background: var(--ink);
    color: var(--ground);
  }
  .today .label .w {
    color: var(--ground);
    opacity: 0.78;
  }
  .picked .label {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .day .body {
    min-width: 0;
    padding-top: 1px;
  }
  /* (Its words where the slips' times start, as "+ Add"'s: the slip's edge, its box, the gap.) */
  .day .none {
    padding: 7px 0 0 30px;
  }
  /* (Room on a docked board: the slips' words a size up.) */
  .day :global(.line.slip .head),
  .day :global(.line.slip .time),
  .day :global(.line.slip .words) {
    font-size: var(--t-md);
  }

  /* (A slip's words and its place hang beside its box, one edge for both, where there is the
     room: the column of days, a day's column from 160 px. Narrower, they run on under the box.) */
  .day :global(.line.slip) {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }
  .day :global(.line.slip .box) {
    float: none;
    margin: 3px 0 0 3px;
  }
  .day :global(.line.slip .body) {
    flex: 1;
    min-width: 0;
  }
  @container wcol (min-width: 160px) {
    .col :global(.line.slip) {
      display: flex;
      align-items: flex-start;
      gap: 6px;
    }
    .col :global(.line.slip .box) {
      float: none;
      margin: 2px 0 0 3px;
    }
    .col :global(.line.slip .body) {
      flex: 1;
      min-width: 0;
    }
  }

  /* ---- A wide board: seven columns ---- */
  .cols {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 10px;
    align-items: start;
  }
  .col {
    container: wcol / inline-size;
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
    overflow: hidden;
  }
  .col.picked {
    border-color: var(--ink);
    box-shadow:
      var(--card-shadow),
      inset 0 0 0 0.5px var(--ink);
  }
  .head {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 9px 10px 7px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    white-space: nowrap;
  }
  .head:hover {
    background: var(--hover);
  }
  .head .w {
    font-size: 12.5px;
  }
  .head .n {
    font-size: 17px;
  }
  .k {
    margin-left: auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .col.today .head {
    background: var(--ink);
    border-bottom-color: var(--ink);
    color: var(--ground);
  }
  .col.today .head .w,
  .col.today .head .k {
    color: var(--ground);
    opacity: 0.8;
  }
  /* (A column too narrow for its count: the count goes, the day stays whole.) */
  @container wcol (max-width: 132px) {
    .k {
      display: none;
    }
  }
  .col .body {
    padding: 6px;
  }
  .col .none {
    padding: 3px 4px 2px 30px;
  }
  /* "+ Add": its "+" over the slips' boxes, its words where their times start. */
  .week :global(.add-row .add),
  .week :global(.add-row .field) {
    padding-left: 9px;
    gap: 5px;
  }

  /* Now, among today's lines: a line in the amber of "now" (with its word on a narrow board). */
  .now {
    list-style: none;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 12px;
    margin: 0 2px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #9a6100;
  }
  .now::after {
    content: "";
    flex: 1;
    height: 1.5px;
    border-radius: 1px;
    background: #e9a93a;
  }
  .now span {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .now span::after {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #e9a93a;
  }
  .wide .now {
    margin: 0 0 0 -2px;
  }
  :global(:root[data-mode="dark"]) .now {
    color: #e9a93a;
  }
  @media (prefers-reduced-motion: reduce) {
    .label,
    .head {
      transition: none;
    }
  }
</style>
