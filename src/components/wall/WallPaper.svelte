<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The board's textured look on its Wall (paper, dotted, cork, kraft, terrazzo, blueprint, felt,
  // linen, plaster): one layer a tile bigger than the stage on each side, its grain moved with the
  // pan by a transform (`pan` modulo the tile: never a `background-position` painted again each
  // frame) and never scaled, so it keeps its size at every zoom. A plain look, watercolour and a
  // photo paint nothing here: the board's own background (BoardBackground) shows through, still.
  import { look } from "../../lib/look.svelte";
  import { tileOf } from "../../lib/paint.svelte";
  import { baseHex } from "../../lib/looks";
  import { paperShift } from "../../lib/wallView";
  import type { Point } from "../../lib/wallGeo";

  /** How far the world has moved since the paper lined up with the board's look (stage px). */
  let { pan }: { pan: Point } = $props();

  let tile = $derived(tileOf(look.shown));
  let at = $derived(tile ? paperShift(pan, tile.size) : null);
</script>

{#if tile?.url && at}
  <div
    class="paper"
    aria-hidden="true"
    style:background="url({tile.url}) 0 0 / {tile.size}px {tile.size}px repeat, {baseHex(look.shown)}"
    style:inset="0 {-tile.size}px {-tile.size}px 0"
    style:transform="translate({at.x}px, {at.y}px)"
  ></div>
{/if}

<style>
  .paper {
    position: absolute;
    pointer-events: none;
  }
</style>
