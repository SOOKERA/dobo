<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The totals at a table's foot (5-sums): each column's own, chosen with a click (none, sum, average, smallest,
  // largest, how many; ticks: "3 of 5"). The total itself is lib/listFoot.ts. None asked: the row keeps its
  // place and says nothing until it is pointed at. Its cells alone: the row is the table's.
  import ListMenu, { type MenuLine } from "./ListMenu.svelte";
  import { footOf, footsFor, footWord, type FootHow } from "../../lib/listFoot";
  import { t } from "../../lib/i18n.svelte";
  import type { ListParts } from "./listParts";
  import type { TableColumn } from "./listRow";

  let { list, data, lines, readOnly, set, cols }: ListParts & { cols: readonly TableColumn[] } = $props();

  let open = $state<string | null>(null);
  let by = $state<HTMLElement>();

  function choose(col: string, how: FootHow | null) {
    const { [col]: _was, ...rest } = list.foot;
    set({ foot: how ? { ...rest, [col]: how } : rest });
  }
  const linesOf = (c: TableColumn): MenuLine[] => {
    const now = list.foot[c.col];
    const feet = footsFor(c.col, c.field);
    return [
      { label: t("None (total)"), on: !feet.includes(now), act: () => choose(c.col, null) },
      ...feet.map((how) => ({ label: t(footWord(how, c.col, c.field)), on: now === how, act: () => choose(c.col, how) })),
    ];
  };
</script>

{#each cols as c, i (c.col)}
  {@const total = footOf(lines, c.col, list.foot[c.col], data)}
  <div class="lt-f" class:right={c.right} role="gridcell" aria-colindex={i + 1}>
    {#if readOnly}
      {#if total}<span class:plain={!total.label}>{#if total.label}<small>{total.label}</small>{/if}{total.text}</span>{/if}
    {:else}
      <button
        class:plain={!total?.label}
        class:open={open === c.col}
        data-f={c.col}
        tabindex="-1"
        aria-haspopup="menu"
        aria-expanded={open === c.col}
        aria-label={total ? [t("Total of {name}", { name: c.name }), total.label, total.text].filter(Boolean).join(", ") : t("Total of {name}", { name: c.name })}
        onclick={(e) => ((by = e.currentTarget), (open = open === c.col ? null : c.col))}
        >{#if total}{#if total.label}<small>{total.label}</small>{/if}{total.text}{:else}<span class="none">{t("Total")}</span>{/if}</button
      >
    {/if}
    {#if open === c.col && by}
      <ListMenu {by} label={t("Total of {name}", { name: c.name })} lines={linesOf(c)} onClose={(byKey) => ((open = null), byKey && by?.focus({ preventScroll: true }))} />
    {/if}
  </div>
{/each}
