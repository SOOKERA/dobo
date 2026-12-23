<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A list with no line to show, and why: its filters leave nothing (one press takes them off), it is empty,
  // what it gathered isn't there any more, or it couldn't be read. The same for a table, cards and a short list.
  import { t } from "../../lib/i18n.svelte";
  import { fadeQuick } from "../../lib/motion";
  import { live } from "../../lib/listFilter";
  import type { ListParts } from "./listParts";

  let { list, data, readOnly, set }: ListParts = $props();
  let on = $derived(list.where.filter((f) => live(f, data)).length);
  let says = $derived(
    data.gone
      ? t("What this list showed isn’t in Dobo any more.")
      : data.failed
        ? t("This list couldn’t be read. Dobo tries again at the next change.")
        : on && data.lines.length
          ? t("Nothing fits these filters.", { n: on })
          : data.board
            ? t("This board has no notes yet.")
            : t("Nothing here yet."),
  );
</script>

<div class="none" in:fadeQuick={{ duration: 200, delay: 60 }}>
  <p role="status">{says}</p>
  {#if on && data.lines.length && !readOnly && !data.gone}<button onclick={() => set({ where: [] })}>{t("Take them all off", { n: on })}</button>{/if}
</div>

<style>
  .none {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
    padding: 14px 0 16px;
    border-top: 1px solid var(--line);
  }
  p {
    margin: 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    line-height: 24px;
    color: var(--muted);
  }
  button {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: 500 var(--t-md) / 1 var(--sans);
    cursor: pointer;
  }
  button:hover {
    background: color-mix(in srgb, var(--ink) 5%, var(--card));
  }
</style>
