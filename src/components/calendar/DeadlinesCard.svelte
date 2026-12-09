<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script module lang="ts">
  /** (Each card's own ids.) */
  let made = 0;
</script>

<script lang="ts">
  // The Deadlines card (« Échéances »), always first under the small month (MonthView, a narrower
  // board): the deadlines still to do from now to the month's end (all of a later month; none of
  // an earlier one), later times of repeats too, by day, soonest first (agenda.ts
  // `monthDeadlines`, monthView.ts `deadlineDays`). Its head folds it like a drop-down, down to
  // its name and how many; folded or open, it stays so (Settings, `calendar_deadlines_folded`,
  // written only on a click).
  import Icon from "../Icon.svelte";
  import AgendaRow from "./AgendaRow.svelte";
  import { store } from "../../lib/store.svelte";
  import { deadlinesFolded } from "../../lib/calendarSettings";
  import { deadlinesHead, deadlinesSpan, type DeadlineDay } from "../../lib/monthView";
  import { dayHead } from "../../lib/agendaView";
  import type { AgendaSource, CalendarNames } from "../../lib/agenda";
  import { dateFmt, t } from "../../lib/i18n.svelte";

  let { groups, year, month, now, names, paths, room }: { groups: DeadlineDay[]; year: number; month: number; now: Date; names: CalendarNames; paths: AgendaSource; room: number } = $props();

  let folded = $derived(deadlinesFolded(store.settings));
  let span = $derived(deadlinesSpan(year, month, now));
  let monthName = $derived(dateFmt({ month: "long" }).format(new Date(year, month, 15)));
  // (None: no count, the sentence under it says so.)
  let head = $derived(deadlinesHead(span, monthName, groups.reduce((n, g) => n + g.lines.length, 0)));
  const n = ++made;
  const bodyId = `deadlines-body-${n}`;
  const headId = `deadlines-head-${n}`;

  function toggle() {
    void store.setSetting("calendar_deadlines_folded", !folded);
  }
</script>

<section class="card deadlines" class:folded aria-labelledby={headId}>
  <h3 class="top">
    <button class="head" id={headId} aria-expanded={!folded} aria-controls={bodyId} onclick={toggle}>
      <span class="name">{t("Deadlines")}</span>
      <span class="sub">{head.sub}{#if head.sub && head.count != null}<span class="dotsep" aria-hidden="true">·</span>{/if}{#if head.count != null}<span class="count">{head.count}</span>{/if}</span>
      <span class="chev" aria-hidden="true"><Icon name="chev-down" size={14} stroke={2.2} /></span>
    </button>
  </h3>
  <div class="fold" id={bodyId}>
    <div class="clip" inert={folded || undefined}>
      {#if groups.length}
        {#each groups as g (g.key)}
          {@const h = dayHead(g.day, now)}
          <div class="group">
            <h4 class="day"><span class="dn">{h.name}</span><span class="dd">{h.date}</span></h4>
            <ul class="lines">
              {#each g.lines as l (l.key)}
                <AgendaRow line={l} {names} {paths} {room} />
              {/each}
            </ul>
          </div>
        {/each}
      {:else}
        <p class="none">{span === "all" ? t("No deadlines in {month}", { month: monthName }) : t("No deadlines to come")}</p>
      {/if}
    </div>
  </div>
</section>

<style>
  /* On a card like the days': its head a button that folds it. */
  .card {
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
  }
  .top {
    margin: 0;
    font-weight: 400;
  }
  .head {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: var(--s2);
    min-height: 38px;
    padding: 8px var(--s2) 6px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .head:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }
  .name {
    flex: none;
    font-family: var(--serif);
    font-size: 19px;
    font-weight: 500;
    line-height: 1.2;
    white-space: nowrap;
  }
  .sub {
    flex: 1;
    min-width: 0;
    font-size: var(--t-sm);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dotsep {
    margin: 0 5px;
    color: color-mix(in srgb, var(--ink) 30%, transparent);
  }
  .count {
    font-weight: 600;
    color: var(--soft);
    font-variant-numeric: tabular-nums;
  }
  .chev {
    flex: none;
    align-self: center;
    display: grid;
    color: var(--muted);
    transition:
      transform 0.26s var(--ease-out),
      color 0.15s;
  }
  .head:hover .chev {
    color: var(--ink);
  }
  .folded .chev {
    transform: rotate(-90deg);
  }
  /* Folded: its lines close up under the head (and open again the same way). */
  .fold {
    display: grid;
    grid-template-rows: 1fr;
    transition: grid-template-rows 0.28s var(--ease-out);
  }
  .folded .fold {
    grid-template-rows: 0fr;
  }
  .clip {
    min-height: 0;
    overflow: clip;
    transition: opacity 0.2s var(--ease-out);
  }
  .folded .clip {
    opacity: 0;
  }
  .group {
    padding-bottom: 4px;
  }
  .group:last-child {
    padding-bottom: 6px;
  }
  /* Each day once, over its deadlines. */
  .day {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 4px 0 0;
    padding: 0 var(--s2);
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
  }
  .dd {
    min-width: 0;
    font-weight: 400;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lines {
    margin: 0;
    padding: 0;
  }
  .none {
    margin: 0;
    padding: 0 var(--s2) 10px;
    font-size: var(--t-md);
    color: var(--muted);
  }
  @media (prefers-reduced-motion: reduce) {
    .fold,
    .clip,
    .chev {
      transition: none;
    }
  }
</style>
