<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A row that opens something ("All keys and gestures ›", "Your backups · 14 ›"): its label, a
  // quiet count after it, a line under it, a chevron at its end. With `expanded` it folds what
  // follows it open and shut (its chevron turns), and `controls` names what it folds (its id).
  import Icon from "../Icon.svelte";

  let {
    label,
    count = null,
    small = "",
    expanded,
    controls,
    onclick,
  }: { label: string; count?: number | string | null; small?: string; expanded?: boolean; controls?: string; onclick: () => void } = $props();
</script>

<button class="line go" aria-expanded={expanded} aria-controls={controls} {onclick}>
  <span>
    {#if count !== null && count !== ""}<span>{label} <span class="count">· {count}</span></span>{:else}{label}{/if}
    {#if small}<small>{small}</small>{/if}
  </span>
  <span class="chev" aria-hidden="true"><Icon name="chev-right" size={16} stroke={2} /></span>
</button>
