<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Month on a wide board (MonthView): its weeks, Monday to Sunday, on one card, the weekdays'
  // names on top. Each day says its date (today's in a disc of ink; the 1st of the months either
  // side with its month's name) and holds EVERY one of its lines, each on a slip in its note's
  // colour with its time, its words and where it lives (AgendaRow `slip`): a week is as tall as
  // its busiest day. The days of the months either side are greyed, their lines quieter. A click on
  // a day's number or its room (not on a line) opens that day in the Agenda; Back comes back here.
  // The keyboard: one stop (the day picked), the arrows move between the days (MonthView `keys`),
  // Enter opens the day.
  import AgendaRow from "./AgendaRow.svelte";
  import { openDayInAgenda } from "../../lib/calendarUi.svelte";
  import { dayLabel, monthTitle, WEEK_ORDER } from "../../lib/calendar";
  import { dayWords, type MonthDay } from "../../lib/monthView";
  import type { AgendaSource, CalendarNames } from "../../lib/agenda";
  import { cap, dayMonth, dayName, t } from "../../lib/i18n.svelte";
  // (Calendar K3: a line carried onto a day here moves to it at its own time, its When card
  // asking first.)
  import { dropZone } from "../../lib/dropZone.svelte";

  // (`weeks`: as drawn so far: whole weeks, then the first days of the next one. `month`: its
  // number, `monthIndex`'s, for its name.)
  let {
    weeks,
    month,
    pickedKey,
    todayKey,
    names,
    paths,
    room,
    keys,
  }: { weeks: MonthDay[][]; month: number; pickedKey: string; todayKey: string; names: CalendarNames; paths: AgendaSource; room: number; keys: (e: KeyboardEvent) => void } = $props();

  let title = $derived(monthTitle(month));

  /** A click in a day's room (not on one of its lines, nor its box): that day in the Agenda. */
  function roomClick(e: MouseEvent, d: MonthDay) {
    if ((e.target as Element).closest?.(".line, button")) return;
    openDayInAgenda(d.day);
  }
  // (Its date, how many still to do, and "with a deadline", as the small month says it.)
  const label = (d: MonthDay) => dayWords(dayLabel(d.day), d.lines);
</script>

<div class="card grid" role="grid" aria-label={title} tabindex="-1">
  <div class="heads" role="row">
    {#each WEEK_ORDER as wd (wd)}
      <div class="head" role="columnheader"><span class="long">{cap(dayName(wd, true))}</span><span class="short" aria-hidden="true">{cap(dayName(wd).replace(/\.$/, ""))}</span></div>
    {/each}
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (each day's number is its button; the arrows move between them) -->
  <div class="weeks days" role="rowgroup" onkeydown={keys}>
    {#each weeks as week (week[0].key)}
      <div class="week" role="row">
        {#each week as d (d.key)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (its number, a button, is the way in by keyboard) -->
          <div class="cell" class:out={!d.inMonth} class:today={d.key === todayKey} class:picked={d.key === pickedKey && d.key !== todayKey} class:past={d.key < todayKey} data-day={d.key} role="gridcell" onclick={(e) => roomClick(e, d)} use:dropZone={{ key: d.key, whole: true }}>
            <button class="num" data-day={d.key} tabindex={d.key === pickedKey ? 0 : -1} aria-label={label(d)} aria-current={d.key === todayKey ? "date" : undefined} data-tip={t("Open in the Agenda")} onclick={(e) => openDayInAgenda(d.day, e)}>
              {#if d.day.getDate() === 1 && !d.inMonth}{cap(dayMonth(d.day))}{:else}<span class="n">{d.day.getDate()}</span>{/if}
            </button>
            {#if d.lines.length}
              <ul class="lines">
                {#each d.lines as l (l.key)}
                  <AgendaRow line={l} {names} {paths} {room} slip />
                {/each}
              </ul>
            {/if}
          </div>
        {/each}
      </div>
    {/each}
  </div>
</div>

<style>
  /* The month on one card, as the notes are; hairlines between its days. (Clipped, not hidden:
     its weekdays' names can then stay pinned as the page scrolls.) */
  .grid {
    container: month / inline-size;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
    overflow: clip;
    outline: none;
  }
  .heads,
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  /* The weekdays' names stay at the board's top as the month scrolls under them (under the board's
     own top room, its padding), so a day far down still says which it is. Above them, the card's
     paper hides the days going by (inside its edges; clipped away by the card at rest). */
  .heads {
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--card);
  }
  .heads::before {
    content: "";
    position: absolute;
    inset: auto 0 100% 0;
    height: 40px;
    background: var(--card);
    pointer-events: none;
  }
  .head {
    padding: 7px 10px 6px;
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border-bottom: 1px solid var(--line);
  }
  .head + .head {
    border-left: 1px solid var(--line);
  }
  .short {
    display: none;
  }
  /* (A narrower grid: the weekdays shortened.) */
  @container month (max-width: 900px) {
    .long {
      display: none;
    }
    .short {
      display: inline;
    }
  }
  /* A week as tall as its busiest day (and at least a little room for an empty one). (A week far
     out of sight is neither laid out nor painted until it nears: its height kept as last seen, a
     guess before.) */
  .week {
    content-visibility: auto;
    contain-intrinsic-size: auto 150px;
  }
  .week + .week .cell {
    border-top: 1px solid var(--line);
  }
  .cell {
    min-width: 0;
    min-height: 92px;
    padding: 5px 6px 8px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    cursor: pointer;
    transition: background-color 0.15s;
  }
  .cell + .cell {
    border-left: 1px solid var(--line);
  }
  .cell:hover {
    background: color-mix(in srgb, var(--ink) 2.5%, transparent);
  }
  /* The months either side: greyed, their lines quieter. */
  .cell.out {
    background: color-mix(in srgb, var(--ink) 3%, transparent);
  }
  .cell.out:hover {
    background: color-mix(in srgb, var(--ink) 5%, transparent);
  }
  .cell.out .lines {
    opacity: 0.6;
  }
  /* Its date, as a small button (its number; the 1st of a month either side with its month). */
  .num {
    align-self: flex-start;
    min-width: 24px;
    height: 24px;
    margin: 0 0 1px;
    padding: 0 5px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.15s,
      color 0.15s;
  }
  .num:hover {
    background: var(--hover);
  }
  /* (A date or a slip the keyboard goes to, brought into view: clear of the pinned weekdays' names
     (29 px, under the board's 18 px top room), the board's 30 px scroll-padding already counted,
     with the cell's 5 px above it. Full-audit fix F4, week-month M3.) */
  .num,
  .cell :global(li.line) {
    scroll-margin-top: 22px;
  }
  .past .num,
  .out .num {
    color: var(--muted);
    font-weight: 500;
  }
  /* Today: its number in a disc of ink. The day picked (another one): ringed. */
  .today .num {
    background: var(--ink);
    color: var(--card);
  }
  .picked .num {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .num:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  .lines {
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
</style>
