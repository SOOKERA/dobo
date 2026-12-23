<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A date detail's month, under its field (CellEdit): the keyboard stays in the field, which moves the day
  // here (`focus`, `at`), and a click picks one. Today is outlined, the day there now filled. ‹ › a month;
  // Page Up and Page Down the same, from the field. (A day alone: no hour, so not the When calendar.)
  import Icon from "../Icon.svelte";
  import { WEEK_ORDER, dayLabel, monthAt, monthGrid, monthIndex, monthTitle } from "../../lib/calendar";
  import { dateOf } from "../../lib/cells";
  import { crumbIn, crumbOut, stepIn, stepOut } from "../../lib/motion";
  import { dayName, t } from "../../lib/i18n.svelte";
  import { store } from "../../lib/store.svelte";

  let {
    id,
    picked,
    focus,
    at,
    empty,
    onPick,
    onGo,
  }: {
    id: string;
    /** The day there now, or as it is typed ("2026-12-21"; null: none). */
    picked: string | null;
    /** The month shown is this day's. */
    focus: Date;
    /** The keyboard is on that day. */
    at: boolean;
    /** There is a date to take off. */
    empty: boolean;
    onPick: (day: string | null) => void;
    onGo: (months: number) => void;
  } = $props();

  let shown = $derived(monthIndex(focus));
  let title = $derived(monthTitle(shown));
  let weeks = $derived.by(() => {
    const { year, month } = monthAt(shown);
    return monthGrid(year, month);
  });
  let today = $derived(dateOf(store.now));
  let here = $derived(dateOf(focus));
  /** Which way the month last moved: it slides so. */
  const turn = { dir: 1, was: NaN };
  $effect.pre(() => {
    if (shown !== turn.was) turn.dir = shown < turn.was ? -1 : 1;
    turn.was = shown;
  });
</script>

<div class="month">
  <button class="icon" tabindex="-1" aria-label={t("Previous month")} onclick={() => onGo(-1)}><Icon name="chev-left" size={14} stroke={2.2} /></button>
  <span class="title">
    <span class="visually-hidden" aria-live="polite">{title}</span>
    {#key shown}<span class="t" aria-hidden="true" in:crumbIn out:crumbOut>{title}</span>{/key}
  </span>
  <button class="icon" tabindex="-1" aria-label={t("Next month")} onclick={() => onGo(1)}><Icon name="chev-right" size={14} stroke={2.2} /></button>
</div>
<div class="days" aria-hidden="true">
  {#each WEEK_ORDER as d (d)}<span>{dayName(d)}</span>{/each}
</div>
<div class="stage" {id} role="grid" aria-label={title}>
  {#key shown}
    <div class="grid" role="rowgroup" in:stepIn={turn} out:stepOut={turn}>
      {#each weeks as week, w (w)}
        <div class="week" role="row">
          {#each week as d, i (i)}
            {#if d}
              {@const k = dateOf(d)}
              <!-- svelte-ignore a11y_click_events_have_key_events (the field has the keys) -->
              <div class="cell" id="{id}-{k}" role="gridcell" tabindex="-1" aria-selected={k === picked} aria-current={k === today ? "date" : undefined} aria-label={dayLabel(d)} onclick={() => onPick(k)}>
                <span class="day" class:today={k === today} class:picked={k === picked} class:past={k < today} class:at={at && k === here} aria-hidden="true">{d.getDate()}</span>
              </div>
            {:else}<div role="gridcell"></div>{/if}
          {/each}
        </div>
      {/each}
    </div>
  {/key}
</div>
<div class="foot">
  <button class="act" tabindex="-1" onclick={() => onPick(today)}>{t("Today")}</button>
  {#if empty}<button class="act quiet" tabindex="-1" onclick={() => onPick(null)}>{t("Leave it empty")}</button>{/if}
</div>

<style>
  .month {
    display: grid;
    grid-template-columns: 28px 1fr 28px;
    align-items: center;
    margin-bottom: 4px;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    cursor: pointer;
  }
  .icon:hover {
    background: var(--hover);
  }
  .title {
    display: grid;
    justify-items: center;
    font-size: var(--t-md);
    font-weight: 600;
    color: var(--ink);
  }
  .t {
    grid-area: 1 / 1;
    white-space: nowrap;
  }
  .days,
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  .days span {
    font-size: var(--t-xs);
    font-weight: 500;
    line-height: 20px;
    text-align: center;
    color: var(--muted);
  }
  /* (One cell for the month leaving and the one arriving; six weeks' room, so ‹ › moves nothing.) */
  .stage {
    display: grid;
    align-content: start;
    height: 178px;
    overflow: hidden;
  }
  .grid {
    grid-area: 1 / 1;
    display: grid;
    align-content: start;
    gap: 2px;
  }
  .cell {
    display: grid;
    place-items: center;
    height: 28px;
    outline: 0;
    cursor: pointer;
  }
  .day {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    color: var(--soft);
  }
  .day.past {
    color: var(--muted);
  }
  .cell:hover > .day:not(.picked) {
    background: var(--hover);
    color: var(--ink);
  }
  .day.today {
    box-shadow: inset 0 0 0 1.5px var(--ink);
    color: var(--ink);
  }
  .day.picked {
    background: var(--accent);
    color: var(--card);
    font-weight: 600;
  }
  .day.at {
    outline: 2px solid var(--focus-ring);
    outline-offset: -1px;
  }
  .day.at.picked {
    outline-offset: 1px;
    width: 22px;
    height: 22px;
  }
  .foot {
    display: flex;
    justify-content: space-between;
    margin: 6px -2px -2px;
  }
  .act {
    height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 500;
    cursor: pointer;
  }
  .act:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .act.quiet {
    color: var(--muted);
    font-weight: 400;
  }
</style>
