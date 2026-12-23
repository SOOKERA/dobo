<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Wall's top edge: a 24 px band of the board's own look laid over its top, still, lined up
  // with the look above the stage (BoardBackground's, fixed on the screen), fading out downwards.
  // The cards under it fade into the look as the notes do under the top that stays, and the
  // Wall's paper, which moves with the pan, meets the look above through that fade, never at a
  // hard line (W1b fix round, audit M4; W1a's fix round left the seam once panned).
  //
  // It replaces a mask over all the cards, which made the whole stage one surface drawn again at
  // each frame anything in it moved (a third of a drag's frame at 4×): only this band is its own
  // surface now. A texture is its tile at the look's corner; a plain look its colour; watercolour
  // and a photo, whose picture is painted once (BoardBackground), the strip of it under the band,
  // copied when the look or the stage's place changes, never per frame.
  import { untrack } from "svelte";
  import { look } from "../../lib/look.svelte";
  import { tileOf } from "../../lib/paint.svelte";
  import { baseHex } from "../../lib/looks";
  import type { Point } from "../../lib/wallGeo";

  let {
    base,
    width,
    on,
  }: {
    /** The look's own corner (the window's panel) from the stage's (stage px). */
    base: Point;
    /** The stage's width (drawn again when it changes). */
    width: number;
    /** It is the Wall showing (else nothing is copied: made ready out of sight). */
    on: boolean;
  } = $props();

  let l = $derived(look.shown);
  let tile = $derived(tileOf(l));
  let painted = $derived(l.bg === "watercolour" || l.bg === "picture");
  let css = $derived(tile?.url ? `url(${tile.url}) ${base.x}px ${base.y}px / ${tile.size}px ${tile.size}px repeat, ${baseHex(l)}` : baseHex(l));
  /** A grid of dots or lines: its two grids, the look's still one and the Wall's moved with the
   * pan, never cross-fade (a doubled row of dots or lines along the band); the still grid fades
   * into the paper's own colour, then the Wall's grid comes out of it (W4). */
  let regular = $derived(!!tile?.url && (l.bg === "dotted" || l.bg === "blueprint"));

  let canvas = $state<HTMLCanvasElement>();
  let frame = 0;
  /** The strip of the painted look under the band, copied (its newest layer shown). */
  function copy() {
    frame = 0;
    const c = canvas;
    if (!c || !c.isConnected) return;
    const bg = c.closest(".shell")?.querySelector<HTMLElement>(":scope > .bg");
    const r = c.getBoundingClientRect();
    if (!bg || !r.width) return;
    const b = bg.getBoundingClientRect();
    const src = [...bg.querySelectorAll<HTMLElement>(".layer.shown")].at(-1)?.querySelector("canvas");
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    const g = c.getContext("2d");
    if (!g) return;
    g.fillStyle = baseHex(untrack(() => look.shown));
    g.fillRect(0, 0, c.width, c.height);
    if (!src || !b.width || !b.height) return;
    const kx = src.width / b.width;
    const ky = src.height / b.height;
    g.drawImage(src, (r.left - b.left) * kx, (r.top - b.top) * ky, r.width * kx, r.height * ky, 0, 0, c.width, c.height);
  }
  const later = () => void (frame ||= requestAnimationFrame(copy));
  $effect(() => {
    const c = canvas;
    if (!c || !on || !painted) return;
    void l;
    void width;
    void base.x;
    void base.y;
    untrack(later);
    // (A new look fades in once painted: copied again as its layer shows.)
    const bg = c.closest(".shell")?.querySelector(":scope > .bg");
    const seen = new MutationObserver(later);
    if (bg) seen.observe(bg, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
    };
  });
</script>

{#if painted}
  <canvas class="fade" bind:this={canvas} aria-hidden="true"></canvas>
{:else}
  {#if regular}<div class="fade gap" style:background={baseHex(l)} aria-hidden="true"></div>{/if}
  <div class="fade" class:regular style:background={css} aria-hidden="true"></div>
{/if}

<style>
  .fade {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 24px;
    display: block;
    pointer-events: none;
    contain: strict;
    /* (The cards' old fade, the other way round: the look whole at the top, gone 24 px down.) */
    mask-image: linear-gradient(to bottom, #000, rgb(0 0 0 / 0.75) 7px, rgb(0 0 0 / 0.25) 16px, transparent 24px);
  }
  /* (A grid: the still one gone by the band's middle, over the paper's colour, which gives way to
     the Wall's grid below it.) */
  .fade.regular {
    mask-image: linear-gradient(to bottom, #000, rgb(0 0 0 / 0.55) 5px, transparent 11px);
  }
  .fade.gap {
    mask-image: linear-gradient(to bottom, transparent, #000 6px, #000 12px, transparent 24px);
  }
</style>
