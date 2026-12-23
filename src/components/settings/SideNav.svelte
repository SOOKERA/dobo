<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Layout B's column, under the search: the eight pages as rows, the one open on a quiet chip
  // that glides from row to row, a hairline before Your notes, a dot on Updates and about when a
  // new version is ready. A click opens the page beside it. While searching the chip steps away
  // (the results are from every page) and comes back after. The dot is said
  // too, as A's row says it ("1.2.0 ready").
  import Icon from "../Icon.svelte";
  import { rovingList } from "../../lib/gridkeys";
  import { fadeQuick } from "../../lib/motion";
  import { chipY, COLUMN_BREAK, PAGES, type PageKey } from "../../lib/settingsNav";
  import { settingsState } from "../../lib/settingsState.svelte";
  import { t } from "../../lib/i18n.svelte";

  let { here, searching = false, onOpen }: { here: PageKey | null; searching?: boolean; onOpen: (page: PageKey) => void } = $props();
  const s = settingsState();
  let at = $derived(here ? PAGES.findIndex((p) => p.key === here) : -1);
  /** `rovingList` two frames on: its first look (which rows show) reads a page already laid out,
   * never one being made (it laid all of Dobo out in the middle of Settings opening, 35–60 ms at
   * a slow CPU). Off the page (the warm-up), it never runs. */
  function roveSoon(el: HTMLElement) {
    let r: { destroy(): void } | undefined;
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => (r = rovingList(el)))));
    return { destroy: () => (cancelAnimationFrame(id), r?.destroy()) };
  }
</script>

<nav class="side" aria-label={t("Settings pages")} data-grid use:roveSoon>
  <!-- (The chip under the rows: placed by its row's number, never measured.) -->
  <span class="chip" class:away={at < 0 || searching} style:transform="translateY({chipY(Math.max(0, at))}px)" aria-hidden="true"></span>
  {#each PAGES as p (p.key)}
    {#if p.key === COLUMN_BREAK}<div class="gap" aria-hidden="true"></div>{/if}
    <button class="row" class:on={here === p.key} aria-current={here === p.key ? "page" : undefined} data-page-row={p.key} onclick={() => onOpen(p.key)}>
      <span class="ic" aria-hidden="true"><Icon name={p.icon} size={18} stroke={here === p.key ? 2 : 1.8} /></span>
      <span class="nm">{t(p.name)}</span>
      {#if p.key === "updates" && s.updState === "ready"}<span class="up" aria-hidden="true" transition:fadeQuick></span><span class="visually-hidden">, {t("{version} ready", { version: s.upd?.latest ?? "" })}</span>{/if}
    </button>
  {/each}
</nav>

<style>
  .side {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    /* (12 px under the search, with the grid's 8 px row gap above.) */
    margin-top: var(--s1);
  }
  .chip {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 36px;
    border-radius: var(--r-md);
    background: var(--chip);
    transition:
      transform 260ms var(--ease-glide),
      opacity 140ms;
  }
  .chip.away {
    opacity: 0;
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s2);
    height: 36px;
    padding: 0 11px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    font: inherit;
    font-size: var(--t-base);
    color: var(--soft);
    text-align: left;
    white-space: nowrap;
  }
  button.row {
    cursor: pointer;
  }
  button.row:hover:not(.on) {
    background: var(--hover);
  }
  .ic {
    flex: none;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    color: var(--icon);
  }
  .nm {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row.on {
    color: var(--ink);
    font-weight: 600;
  }
  .row.on .ic {
    color: var(--ink);
  }
  .up {
    flex: none;
    width: 7px;
    height: 7px;
    margin-right: 2px;
    border-radius: 50%;
    background: var(--accent);
  }
  .gap {
    height: 1px;
    margin: var(--s2) 10px;
    background: var(--line);
  }
  /* Reduced motion: the chip jumps to its row. */
  @media (prefers-reduced-motion: reduce) {
    .chip {
      transition: opacity 140ms;
    }
  }
</style>
