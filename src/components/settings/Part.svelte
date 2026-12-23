<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One part of a Settings page: under a rule, its title (an h3, drawn as a quiet heading) when
  // the page has several. `key` is where `at` and a found label go (`data-part`); `bucket` is its
  // other words for the search (`data-key`, lib/settingsFind.ts' SYNONYMS); a group inside may
  // name another with `data-find`. `cont`: it goes on from the part above, with no rule (General's
  // Note size and Start, in its one untitled part).
  import type { Snippet } from "svelte";
  import type { PartKey } from "../../lib/settingsNav";

  let { key, title = "", bucket, cont = false, children }: { key: PartKey; title?: string; bucket?: string; cont?: boolean; children: Snippet } = $props();
</script>

<div class="part" class:cont data-part={key} data-key={bucket}>
  {#if title}<h3>{title}</h3>{/if}
  {@render children()}
</div>
