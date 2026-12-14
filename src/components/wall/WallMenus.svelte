<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Wall's menus, at 100 % whatever the zoom (lib/wallMenus.svelte.ts): a layer the size of
  // the stage, over the world, where the cards' and the lines' menus (and the When card, History
  // and their pickers) are drawn, each placed from its button or the pointer, and never cut by
  // the zoom. It is their room: they fit inside it, as a menu on the board fits the board. It
  // reaches up over the path bar to the board's top (`above`), out of the stage's clip, so a
  // menu on a short Wall (380 px, the Now card showing) shows whole (W2a fix round, audit M5).
  import type { WallMenus } from "../../lib/wallMenus.svelte";

  let { menus, above = 0 }: { menus: WallMenus; above?: number } = $props();
</script>

<div class="wall-menus" data-wall-menus style:--above="{above}px">
  {#each menus.list as m (m.key)}
    {@render m.show()}
  {/each}
</div>

<style>
  .wall-menus {
    position: absolute;
    inset: 0;
    top: calc(-1 * var(--above, 0px));
    z-index: 20;
    pointer-events: none;
    /* (A line's menu is never wider than its room: `100cqw` in it.) */
    container-type: inline-size;
    user-select: text;
  }
  .wall-menus > :global(*) {
    pointer-events: auto;
  }
</style>
