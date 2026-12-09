<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The small month (MonthView, a narrower board): the weekdays' initials, then each day with how
  // many of its lines are still to do under its date (red when one is a deadline). Today is filled
  // with the ink, the day picked outlined, past days quieter, the days of the months either side
  // fainter still. A tap picks a day: its lines show under the Deadlines card. The keyboard: one
  // stop (the day picked), the arrows move between the days (MonthView `keys`).
  import { dayLabel, WEEK_ORDER } from "../../lib/calendar";
  import { dayInitials } from "../../lib/agendaView";
  import { store } from "../../lib/store.svelte";
  import type { MonthDay } from "../../lib/monthView";
  import type { DayCount } from "../../lib/agenda";
  import { dayName, t } from "../../lib/i18n.svelte";
  // (Calendar K3: a line carried onto a day here moves to it at its own time, its When card
  // asking first.)
  import { dropZone } from "../../lib/dropZone.svelte";

  // (`tapped`: a day picked with the pointer (not the keyboard): MonthView brings its lines into view.)
  let { weeks, counts, pickedKey, todayKey, keys, tapped }: { weeks: MonthDay[][]; counts: ReadonlyMap<string, DayCount>; pickedKey: string; todayKey: string; keys: (e: KeyboardEvent) => void; tapped?: () => void } = $props();

  function label(d: MonthDay): string {
    const c = counts.get(d.key);
    return [dayLabel(d.day), c ? t("{n} to do", { n: c.open }) : "", c?.deadline ? t("with a deadline") : ""].filter(Boolean).join(", ");
  }
</script>

<div class="card small" role="grid" aria-label={t("Days")}>
  <div class="heads" role="row">
    {#each WEEK_ORDER as wd (wd)}
      <span class="head" role="columnheader" aria-label={dayName(wd, true)}>{dayInitials(new Date(2023, 0, 1 + wd))}</span>
    {/each}
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (its days are the buttons; the arrows move between them) -->
  <div class="days" role="rowgroup" onkeydown={keys}>
    {#each weeks as week (week[0].key)}
      <div class="week" role="row">
        {#each week as d (d.key)}
          {@const c = counts.get(d.key)}
          <span role="gridcell" class="at">
            <button
              class="day"
              class:out={!d.inMonth}
              class:today={d.key === todayKey}
              class:picked={d.key === pickedKey}
              class:past={d.key < todayKey}
              data-day={d.key}
              use:dropZone={{ key: d.key, whole: true }}
              tabindex={d.key === pickedKey ? 0 : -1}
              aria-pressed={d.key === pickedKey}
              aria-current={d.key === todayKey ? "date" : undefined}
              aria-label={label(d)}
              onclick={(e) => {
                store.pickCalendarDay(d.day);
                if (e.detail) tapped?.();
              }}
            >
              <span class="n" aria-hidden="true">{d.day.getDate()}</span>
              <span class="c" class:red={c?.deadline} class:none={!c} aria-hidden="true">{c?.open ?? ""}</span>
            </button>
          </span>
        {/each}
      </div>
    {/each}
  </div>
</div>

<style>
  /* On a card like the strip's: seven columns of days. */
  .small {
    padding: 8px 6px 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
  }
  .heads,
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }
  .days {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .head {
    padding-bottom: 3px;
    text-align: center;
    font-size: var(--t-xs);
    line-height: 13px;
    color: var(--muted);
  }
  .at {
    display: grid;
    min-width: 0;
  }
  .day {
    height: 46px;
    padding: 0;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    display: grid;
    grid-template-rows: 21px 15px;
    align-content: center;
    justify-items: center;
    cursor: pointer;
    transition:
      background-color 0.18s var(--ease-out),
      color 0.18s var(--ease-out),
      box-shadow 0.18s var(--ease-out);
  }
  .day:hover {
    background: var(--hover);
  }
  .n {
    font-size: 16px;
    font-weight: 600;
    line-height: 21px;
    font-variant-numeric: tabular-nums;
  }
  /* Its count on a small chip (red words with a deadline). */
  .c {
    min-width: 17px;
    padding: 0 4px;
    border-radius: 4px;
    background: var(--chip);
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 15px;
    color: var(--soft);
    font-variant-numeric: tabular-nums;
  }
  .c.none {
    visibility: hidden;
  }
  .c.red {
    color: var(--late-ink);
  }
  .past .n {
    color: var(--muted);
    font-weight: 500;
  }
  /* The months either side: fainter. */
  .day.out .n,
  .day.out .c {
    opacity: 0.5;
  }
  .day.picked {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  /* Today: filled with the ink, its words in the paper's colour. */
  .day.today {
    background: var(--ink);
    color: var(--card);
  }
  .day.today .n {
    color: var(--card);
  }
  .day.today .c {
    background: color-mix(in srgb, var(--card) 18%, transparent);
    color: var(--card);
  }
  .day.today .c.red {
    color: color-mix(in srgb, var(--late-ink) 45%, var(--card));
  }
  .day.today.picked {
    box-shadow: 0 0 0 1.5px var(--card) inset;
  }
  .day:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
</style>
