<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The "Next" line under the entry line: the next three timed tasks. It stays as it is while a
  // task is carried; the hours wait just under the Inbox strip, over the notes (HoursRuler).
  // Its word "Next" opens the Calendar.
  import { store } from "../lib/store.svelte";
  import { openCalendar } from "../lib/calendarUi.svelte";
  import { formatDue } from "../lib/time";
  import { t } from "../lib/i18n.svelte";
  import { arrive, easeHeight, fadeQuick, glideTo, leave } from "../lib/motion";
  import { sameEntries } from "../lib/nextLine";
  import { untrack } from "svelte";

  // (The same three as before stay the same list: the entries are measured for their glide only
  // when what shows changes, not each time any line changes. A change is taken at the start of
  // the next frame: measured then, the page is already laid out, not in the middle of the write
  // that changed it, the Calendar redrawing its lines.)
  let next = $state(untrack(() => store.timed.slice(0, 3)));
  $effect(() => {
    const n = store.timed.slice(0, 3);
    if (sameEntries(n, untrack(() => next))) return;
    const f = requestAnimationFrame(() => (next = n));
    return () => cancelAnimationFrame(f);
  });
</script>

<div class="wrap" use:easeHeight>
  <div class="stack">
    {#if next.length}
      <div class="then" in:arrive={{ delay: 110, duration: 240, y: -3 }} out:leave={{ duration: 110, y: -3 }}>
        <!-- (Its word first for a screen reader too: "Next: open the calendar".) -->
        <button class="lead" aria-label={t("Next: open the calendar")} data-tip={t("Open the calendar")} onclick={openCalendar}>{t("Next")}</button>
        <span class="list">
        {#each next as it (it.id)}
          {@const late = (it.due_at ?? 0) < store.now.getTime()}
          <span class="entry" data-tip={it.text} animate:glideTo in:arrive={{ delay: 60, duration: 220, y: 0 }} out:fadeQuick={{ duration: 160 }}>
            <span class="time" class:late>{formatDue(it.due_at ?? 0, store.now)}</span>
            <span class="text">{it.text}</span>
          </span>
        {/each}
        </span>
      </div>
    {/if}
  </div>
</div>

<style>
  .wrap {
    flex-shrink: 0;
    position: relative;
  }
  .stack {
    position: relative;
    display: grid;
    /* (Its width is the panel's, never its content's.) */
    grid-template-columns: minmax(0, 1fr);
  }
  .stack > * {
    grid-area: 1 / 1;
  }
  .then {
    display: flex;
    align-items: baseline;
    gap: var(--s5);
    padding: var(--s3) var(--s6) 0 calc(var(--s6) + var(--s1));
    font-size: var(--t-md);
    white-space: nowrap;
  }
  /* Whole entries only: one that can't show its time and a few words goes onto a second line,
     which never shows (never a time cut in half). */
  .list {
    flex: 1;
    min-width: 0;
    height: 20px;
    line-height: 20px;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--s5);
    overflow: hidden;
  }
  /* (A word that opens the Calendar: as it always was, the ink and a fine underline on hover. A
     little air each side, its room taken back: the focus ring clears the italic's last letter.) */
  .lead {
    flex-shrink: 0;
    padding: 0 2px;
    margin: 0 -2px;
    border: 0;
    background: none;
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-lg);
    color: var(--muted);
    cursor: pointer;
    text-decoration: underline transparent;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
    transition:
      color 0.15s,
      text-decoration-color 0.15s;
  }
  .lead:hover {
    color: var(--ink);
    text-decoration-color: color-mix(in srgb, var(--ink) 40%, transparent);
  }
  .lead:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
    border-radius: 3px;
  }
  /* At least its time and a few words (a narrower panel shows fewer entries); wider, up to its
     whole text. */
  .entry {
    display: inline-flex;
    align-items: baseline;
    gap: var(--s2);
    flex: 1 0 auto;
    width: 10em;
    max-width: max-content;
    min-width: 0;
    overflow: hidden;
  }
  .time {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .time.late {
    color: var(--late-ink);
  }
  .text {
    color: var(--soft);
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
