<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A board's sign in a list (the tree, its pins, Search, Recent): its square, or, the board of a kind
  // ("Books"), that kind's symbol in the same line. One gives way to the other in its place.
  import Icon from "../Icon.svelte";
  import { signOfBoard } from "../../lib/kindSigns.svelte";
  import { fadeQuick } from "../../lib/motion";

  let { place }: { place: number } = $props();
  let name = $derived(signOfBoard(place) ?? "board");
</script>

<span class="board-sign" aria-hidden="true">{#key name}<span transition:fadeQuick><Icon {name} size={16} stroke={1.6} /></span>{/key}</span>

<style>
  .board-sign {
    display: grid;
    width: 16px;
    height: 16px;
  }
  .board-sign > span {
    display: grid;
    grid-area: 1 / 1;
  }
</style>
