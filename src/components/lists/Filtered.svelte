<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The filters of a list, under its head, each as it is read: "Status is Read". One press takes one off.
  // Where a list is short or only to read, the same words with nothing to press: one knows it isn't all there.
  import { tick } from "svelte";
  import Icon from "../Icon.svelte";
  import { live, type Filter } from "../../lib/listFilter";
  import { fold, widen } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import { filterWords } from "./filterWords";
  import type { ListParts, ListRoom } from "./listParts";

  let { list, data, readOnly, set, leave, room }: ListParts & { room?: ListRoom } = $props();

  type Said = { key: string; words: string; off: Partial<ListParts["list"]> };
  const same = (f: Filter) => JSON.stringify([f.col, f.is, f.to]);
  let said = $derived.by((): Said[] => {
    if (data.gone) return [];
    const out: Said[] = [];
    const times = new Map<string, number>();
    list.where.forEach((f, i) => {
      if (!live(f, data)) return;
      const n = (times.get(same(f)) ?? 0) + 1;
      times.set(same(f), n);
      out.push({ key: `${same(f)}${n}`, words: filterWords(f, data), off: { where: list.where.filter((_, j) => j !== i) } });
    });
    if (list.archived) out.push({ key: "archive", words: t("With the Archive"), off: { archived: false } });
    return out;
  });
  let still = $derived(readOnly || !!room?.short);

  let el = $state<HTMLElement>();
  function off(s: Said, e: MouseEvent) {
    const i = said.indexOf(s);
    // (By a key: on to the next one, else back to "Filter".)
    const keys = e.detail === 0;
    const tools = el?.closest(".list")?.querySelector<HTMLElement>("[data-filter-button]");
    set(s.off);
    if (keys) void tick().then(() => ([...(el?.querySelectorAll<HTMLElement>("button:not([inert] *)") ?? [])].filter((b) => b.dataset.key !== s.key)[i] ?? tools)?.focus({ preventScroll: true }));
  }
</script>

<!-- (Each in a block of its own: the line opens and closes by its height as the first filter comes and the last
     goes, the page under it gliding, never in one frame.) -->
{#if said.length && still}
  <p class="filtered still" transition:fold>{t("Only {filters}", { filters: said.map((s) => s.words).join(" · ") })}</p>
{/if}
{#if said.length && !still}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Esc alone: back to the page's words) -->
    <div class="filtered" role="group" aria-label={t("Filters")} bind:this={el} transition:fold onkeydown={(e) => e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), leave())}>
      {#each said as s (s.key)}
        <button data-key={s.key} aria-label={t("Take this filter off: {filter}", { filter: s.words })} transition:widen={{ gap: 8, duration: 220 }} onclick={(e) => off(s, e)}><span>{s.words}</span><Icon name="close" size={12} stroke={2.2} /></button>
      {/each}
    </div>
{/if}

<style>
  .filtered {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 4px 0 12px;
  }
  .still {
    display: block;
    margin: 0;
    padding: 0 0 8px;
    font-size: var(--t-sm);
    line-height: 18px;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  button {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    max-width: 100%;
    min-width: 0;
    height: 28px;
    padding: 0 8px 0 11px;
    border: 0;
    border-radius: 7px;
    background: var(--chip);
    color: var(--ink);
    font: 500 var(--t-sm) / 1 var(--sans);
    cursor: pointer;
    transition: background-color 0.12s;
  }
  span {
    min-width: 0;
    overflow: hidden;
    line-height: 18px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button :global(svg) {
    flex: none;
    color: var(--muted);
  }
  button:hover {
    background: color-mix(in srgb, var(--ink) 7%, var(--chip));
  }
  button:hover :global(svg) {
    color: var(--ink);
  }
</style>
