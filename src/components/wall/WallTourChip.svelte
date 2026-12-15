<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A station of the Wall's own tour, done: folded to its far form, a small ticked chip on the
  // route (its title), as a ticked note is. Far away (`compact`: the last step's whole route, at
  // under 35 %), its tick alone, its title folding away to its right (the tick stays on the
  // route). Only drawn: WallTour.svelte places it.
  import Icon from "../Icon.svelte";

  let { title, compact = false }: { title: string; compact?: boolean } = $props();
</script>

<div class="chip" class:compact aria-hidden="true">
  <span class="tick"><Icon name="check" size={10} stroke={3.4} /></span>
  <span class="name">{title}</span>
</div>

<style>
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 12px 0 10px;
    border-radius: var(--r-lg);
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--card-shadow);
    font-family: var(--sans);
    font-size: var(--t-md);
    font-weight: 500;
    color: var(--soft);
    white-space: nowrap;
    transition:
      gap 0.26s var(--ease-glide),
      padding 0.26s var(--ease-glide);
  }
  .name {
    display: inline-block;
    max-width: 24em;
    overflow: hidden;
    transition:
      max-width 0.26s var(--ease-glide),
      opacity 0.18s var(--ease-out);
  }
  /* Its tick alone: 35 × 34, the tick where it was. */
  .chip.compact {
    gap: 0;
    padding-right: 7px;
  }
  .chip.compact .name {
    max-width: 0;
    opacity: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .chip,
    .name {
      transition: none;
    }
  }
  .tick {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 5px;
    display: grid;
    place-items: center;
    background: var(--soft);
    color: var(--card);
  }
</style>
