<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A note's dot once it is something: grown, its kind's symbol white in its colour (4-symbol). On its card
  // (`size` 22) and at the head of its page (28, 4-type). It comes out of the plain dot, the next element
  // after it, and goes back into it: the dot grows, then its picture appears (220 ms). Another kind: the
  // picture alone changes.
  import { cubicOut } from "svelte/easing";
  import Icon from "../Icon.svelte";
  import { fadeQuick, reduced } from "../../lib/motion";
  import type { ThingKind } from "../../lib/types";

  let {
    kind,
    colour,
    size = 22,
    onGone,
  }: {
    kind: ThingKind;
    /** The note's own (CSS). */
    colour: string;
    size?: number;
    /** It is the plain dot again. */
    onGone?: () => void;
  } = $props();

  /** From the plain dot's place and size. */
  function grow(node: HTMLElement) {
    if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
    const dot = node.nextElementSibling ?? node.parentElement?.nextElementSibling;
    const [a, b] = [dot?.getBoundingClientRect(), node.getBoundingClientRect()];
    const z = b.width / node.offsetWidth || 1;
    const k = a?.width ? a.width / b.width : 10 / size;
    const [x, y] = a?.width ? [(a.left + a.width / 2 - b.left - b.width / 2) / z, (a.top + a.height / 2 - b.top - b.height / 2) / z] : [0, 0];
    return {
      duration: 220,
      css: (t: number) => {
        const g = cubicOut(Math.min(1, t / 0.7));
        return `transform:translate(${((1 - g) * x).toFixed(2)}px,${((1 - g) * y).toFixed(2)}px) scale(${(k + (1 - k) * g).toFixed(4)});--pic:${Math.max(0, (t - 0.5) / 0.5).toFixed(3)}`;
      },
    };
  }
</script>

<span class="swatch kind-dot" style:background={colour} style:--size="{size}px" aria-hidden="true" transition:grow onoutroend={() => onGone?.()}>
  {#key kind.symbol}<span class="pic" transition:fadeQuick><Icon name={kind.symbol} stroke={2} /></span>{/key}
</span>

<style>
  /* (Its picture 60 % of it, an even number of px: in its middle. `--kind-dot`: its size where a narrow page says so.) */
  .kind-dot {
    --d: var(--kind-dot, var(--size));
    width: var(--d);
    height: var(--d);
    position: relative;
    z-index: 1;
    grid-area: 1 / 1;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--card);
  }
  .pic {
    grid-area: 1 / 1;
    display: grid;
    opacity: var(--pic, 1);
  }
  .pic :global(svg) {
    width: round(calc(var(--d) * 0.6), 2px);
    height: round(calc(var(--d) * 0.6), 2px);
  }
</style>
