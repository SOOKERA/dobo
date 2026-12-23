<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The "Next" line under the entry line: the next three timed tasks. It stays as it is while a
  // task is carried; the hours wait just under the Inbox strip, over the notes (HoursRuler).
  // Its word "Next" opens the Calendar. In front of them, at most one note "Up next" (the Wall
  // W3b: the one a "Then" thread woke last, of the space showing); clicked, its board opens on
  // its side and the note glows there.
  import Icon from "./Icon.svelte";
  import { store } from "../lib/store.svelte";
  import { openCalendar } from "../lib/calendarUi.svelte";
  import { formatDue } from "../lib/time";
  import { t } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { lineWords } from "../lib/lineWords";
  import { arrive, easeHeight, fadeQuick, glideTo, leave } from "../lib/motion";
  import { nextEntries, sameEntries, type NextEntry } from "../lib/nextLine";
  import { wallTour } from "../lib/wallTour.svelte";
  import { untrack } from "svelte";
  import { underView } from "../lib/underView.svelte";

  // (The same three as before stay the same list: the entries are measured for their glide only
  // when what shows changes, not each time any line changes. A change is taken at the start of
  // the next frame: measured then, the page is already laid out, not in the middle of the write
  // that changed it, the Calendar redrawing its lines.)
  let was: NextEntry[] = [];
  const wanted = () => (was = nextEntries(store.upNext ? store.notes.find((n) => n.id === store.upNext!.note) : undefined, store.timed.slice(0, 3), was));
  let next = $state(untrack(wanted));
  $effect(() => {
    const n = wanted();
    if (sameEntries(n, untrack(() => next))) return;
    const f = requestAnimationFrame(() => (next = n));
    return () => cancelAnimationFrame(f);
  });

  /** Up next, clicked: its board opens on the side it shows, the note glowing there. (The Wall's own
   * tour gives way first, your view put back: the note is shown from there, as a toast's Show does.
   * 1.5.1 audit A5.) */
  function showUp(id: number) {
    wallTour.close("covered");
    store.focusNote(id);
  }
</script>

<div class="wrap" use:easeHeight={{ still: () => underView.hidden }}>
  <div class="stack">
    {#if next.length}
      <div class="then" in:arrive={{ delay: 110, duration: 240, y: -3 }} out:leave={{ duration: 110, y: -3 }}>
        <!-- (Its word first for a screen reader too: "Next: open the calendar".) -->
        <button class="lead" aria-label={t("Next: open the calendar")} data-tip={t("Open the calendar")} onclick={openCalendar}>{t("Next")}</button>
        <span class="list">
        {#each next as e (e.key)}
          <span class="entry" class:up={!!e.up} data-tip={e.up ? noteTitle(e.up) : e.item && lineWords(e.item)} animate:glideTo={{ delay: 90 }} in:arrive={{ delay: 240, duration: 200, y: 0 }} out:fadeQuick={{ duration: 120 }}>
            {#if e.up}
              {@const up = e.up}
              <!-- (Its board opens on the side it shows, the note glowing there.) -->
              <button class="show" aria-label={t("Up next: {note}. Show it", { note: noteTitle(up) })} onclick={() => showUp(up.id)}>
                <span class="word"><Icon name="sparkle" size={13} stroke={2} />{t("Up next")}</span>
                <span class="text">{noteTitle(up)}</span>
              </button>
            {:else if e.item}
              {@const it = e.item}
              <span class="time" class:late={(it.due_at ?? 0) < store.now.getTime()}>{formatDue(it.due_at ?? 0, store.now)}</span>
              <span class="text">{lineWords(it)}</span>
            {/if}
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
    container: next-list / inline-size;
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
  /* Up next: a button that reads as the entries do; its word in the wake's colour, with its
     spark, as the card's tab says it. */
  /* (Its words cut themselves: the keyboard's ring round it is never cut.) */
  .entry.up {
    overflow: visible;
  }
  /* Room for one entry only (two need 2 × 10em and their gap): the Up next gives way to its spark
     and word alone, its note in its tip and its label, so the first timed task (a late one above
     all) still shows beside it (W3b fix round, audit M2). Alone, it keeps its note. */
  @container next-list (max-width: 21.6em) {
    .entry.up:has(+ .entry) {
      flex: 0 0 auto;
      width: auto;
    }
    .entry.up:has(+ .entry) .text {
      display: none;
    }
  }
  .show {
    display: inline-flex;
    align-items: baseline;
    gap: var(--s2);
    min-width: 0;
    max-width: 100%;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: none;
    font: inherit;
    line-height: inherit;
    color: inherit;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }
  .show:hover .text {
    color: var(--ink);
  }
  .show:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .show .text {
    min-width: 0;
  }
  .word {
    flex-shrink: 0;
    font-weight: 600;
    color: var(--up-next-ink);
  }
  /* (Its spark sits on the words' line, as a letter would.) */
  .word :global(svg) {
    margin-right: 4px;
    vertical-align: -2px;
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
