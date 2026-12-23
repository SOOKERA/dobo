<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Filter" (5-table): opens the card where filters are made by choosing (FilterCard.svelte). How many
  // are on shows beside its name; the filters themselves are read under the head (Filtered.svelte). What each
  // keeps is lib/listFilter.ts.
  import Icon from "../Icon.svelte";
  import FilterCard from "./FilterCard.svelte";
  import { live } from "../../lib/listFilter";
  import { t } from "../../lib/i18n.svelte";
  import type { ListParts } from "./listParts";

  let { brief = false, ...parts }: ListParts & { /** Little room: its sign alone. */ brief?: boolean } = $props();

  let button = $state<HTMLElement>();
  let open = $state(false);
  let on = $derived(parts.list.where.filter((f) => live(f, parts.data)).length);
  let says = $derived(on ? t("Filter, {n} on", { n: on }) : t("Filter"));
</script>

<button class="list-tool" class:brief={brief && !on} class:open data-filter-button bind:this={button} aria-haspopup="dialog" aria-expanded={open} aria-label={says} data-tip={brief ? says : undefined} onclick={() => (open = !open)}>
  <Icon name="filter" size={15} stroke={1.9} />
  {#if !brief}<span>{t("Filter")}</span>{/if}
  {#if on}<span class="on" aria-hidden="true">{on}</span>{/if}
</button>
{#if open && button}
  <FilterCard {...parts} by={button} onClose={(byKey) => ((open = false), byKey && button?.focus({ preventScroll: true }))} />
{/if}

<style>
  .on {
    min-width: 8px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
</style>
