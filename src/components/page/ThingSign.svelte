<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What a thing is, beside its name in a list (the @ list, "Link to…", "Linked from"): the board's
  // square, its kind's symbol white in its colour, or a note's dot. Always as wide, so names line up.
  import Icon from "../Icon.svelte";
  import type { ThingLook } from "../../lib/writing/setup";

  let { look }: { look: ThingLook } = $props();
</script>

<span class="sign" class:away={!!look.away} aria-hidden="true">
  {#if look.sign === "board"}<Icon name={look.symbol ?? "board"} size={16} stroke={1.6} />{:else if look.sign === "note"}<span class="dot" style:background={look.colour}></span>{:else}<span class="symbol" style:background={look.colour}><Icon name={look.sign} size={12} stroke={2} /></span>{/if}
</span>

<style>
  .sign {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    color: var(--icon);
  }
  .sign.away {
    opacity: 0.55;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .symbol {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    color: var(--card);
  }
</style>
