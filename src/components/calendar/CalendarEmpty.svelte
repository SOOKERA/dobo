<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K2b: what the Calendar says when it has nothing to show, calmly, as the board says it
  // has no notes (calendarFilterEdit.ts `emptyCase`): nothing with a time in the space yet (how to
  // give one a time), or nothing on the boards a filter shows (and the way back to every board,
  // one Undo); a filter holding none of this view's boards says that instead of "yet" (Calendar
  // fix F6: "“Only home” has no Work boards."). A day with nothing says so on its own card
  // ("Nothing planned": DayCard).
  import { store } from "../../lib/store.svelte";
  import { noBoardsHere, pickChange, type EmptyCase } from "../../lib/calendarFilterEdit";
  import { calendarFilters } from "../../lib/calendarSettings";
  import { mainBoardName } from "../../lib/places";
  import { t } from "../../lib/i18n.svelte";

  let { empty }: { empty: NonNullable<EmptyCase> } = $props();

  let none = $derived(empty.kind === "filter" && noBoardsHere(store.calendarSelection, calendarFilters(store.settings), store.places, store.view));
  let words = $derived.by(() => {
    if (empty.kind === "none") return t("Nothing with a time yet. Add one like “tomorrow 9am”.");
    if (empty.name == null) return none ? t("No boards are picked.") : t("Nothing on the boards picked yet.");
    if (!none) return t("Nothing for “{name}” yet.", { name: empty.name });
    return store.view === "all" ? t("“{name}” has no boards.", { name: empty.name }) : t("“{name}” has no {space} boards.", { name: empty.name, space: mainBoardName(store.view) });
  });
  function everyBoard() {
    void store.editCalendarFilters(pickChange(store.settings, store.view, null), "Filter changed");
  }
</script>

<div class="empty" role="status">
  <p>{words}</p>
  {#if empty.kind === "filter"}<button onclick={everyBoard}>{t("Show every board")}</button>{/if}
</div>

<style>
  /* (The board's "No notes here yet": the titles' serif, quiet, on a soft ground.) */
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: fit-content;
    max-width: 100%;
    margin: var(--s4) auto 0;
    padding: 10px 18px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--ground) 88%, transparent);
    text-align: center;
  }
  p {
    margin: 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    line-height: 1.4;
    color: var(--muted);
    text-wrap: balance;
  }
  button {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition: border-color 0.15s;
  }
  button:hover {
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  button:active {
    transform: scale(0.96);
  }
</style>
