<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Sort: Rating" (5-table): the column a list goes by, and which way. A click on a column's head does the
  // same. The order itself is `data.shown`'s.
  import ListMenu, { type MenuLine } from "./ListMenu.svelte";
  import { columnName, sortWays, sortedBy } from "./sortWords";
  import { t } from "../../lib/i18n.svelte";
  import type { ListParts } from "./listParts";

  let { list, data, set, brief = false }: ListParts & { /** Little room: its sign alone. */ brief?: boolean } = $props();

  let button = $state<HTMLElement>();
  let open = $state(false);
  let by = $derived(list.sort[0]);
  /** (One it was sorted by that was taken out since: no order.) */
  let name = $derived(by ? columnName(data, by.by) : "");
  let says = $derived(name ? t("Sort: {name}", { name }) : t("Sort"));
  let lines = $derived.by((): MenuLine[] => {
    const cols = data.columns(list).map((c) => c.col);
    // (Sorted by one that is hidden: it is there all the same.)
    if (by && name && !cols.includes(by.by)) cols.push(by.by);
    const out: MenuLine[] = cols.map((col) => ({ label: columnName(data, col), on: by?.by === col, act: () => by?.by !== col && set({ sort: sortedBy([], col, data) }) }));
    if (by && name) {
      const [up, down] = sortWays(by.by, data);
      out.push({ label: up, on: !by.down, apart: true, act: () => by.down && set({ sort: [{ by: by.by }] }) });
      out.push({ label: down, on: !!by.down, act: () => !by.down && set({ sort: [{ by: by.by, down: true }] }) });
      out.push({ label: t("No order of its own"), apart: true, on: false, act: () => set({ sort: [] }) });
    }
    return out;
  });
</script>

<button class="list-tool" class:brief class:open bind:this={button} aria-haspopup="menu" aria-expanded={open} aria-label={says} data-tip={brief ? says : undefined} onclick={() => (open = !open)}>
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5v14M3 16l3 3 3-3M12.5 6.5H21M12.5 12H18M12.5 17.5h2.5" /></svg>
  {#if !brief}<span>{says}</span>{/if}
</button>
{#if open && button}
  <ListMenu by={button} label={t("Sort")} {lines} onClose={(byKey) => ((open = false), byKey && button?.focus({ preventScroll: true }))} />
{/if}
