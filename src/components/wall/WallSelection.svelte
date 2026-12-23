<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A thing selected on the Wall: round it a 1.5 px focus-blue outline, 3 px off it, with four round
  // handles at its corners. Drawn inside the thing's own holder (WallNote, WallWords, WallZone), so
  // it moves with it for free (a drag of twenty notes moves twenty layers, nothing drawn again),
  // and at the same size on screen whatever the zoom (`--inv`: one screen px in world px, on it
  // alone: set on the world, every card in it would be restyled at each step of a zoom).
  //
  // A note's handles, and its left and right sides, change its width (180 to 720 world px); its
  // height follows what is in it. Words' the same (their lines wrap). A zone's (`box`) change its
  // box: its corners both ways, its sides one way each. A picture's (`corners`): its four corners
  // alone, its shape kept. (The lasso is drawn in the stage's own pixels, and the snapping guides in
  // the world: WallView.)
  import type { Handle } from "../../lib/wallLoose";

  let {
    zoom,
    onWidth,
    onBox,
    box = false,
    corners = false,
    handles = true,
    radius = "var(--r-lg)",
  }: {
    zoom: number;
    /** A width handle or side pressed (`side`: which edge it moves). */
    onWidth?: (e: PointerEvent, side: "left" | "right") => void;
    /** A zone's handle pressed (`box`). */
    onBox?: (e: PointerEvent, h: Handle) => void;
    /** A zone's: eight handles, its box both ways. */
    box?: boolean;
    /** A picture's: its four corners alone, its box (its shape kept; WallView). */
    corners?: boolean;
    /** Its handles (none while it is typed in: the outline alone). */
    handles?: boolean;
    /** The thing's own corner (the outline follows it round). */
    radius?: string;
  } = $props();

  /** A handle or a side pressed (its `data-side`: the edge it moves). */
  function press(e: PointerEvent) {
    const side = (e.target as HTMLElement).dataset.side;
    if (e.button !== 0 || !side) return;
    if (box || corners) {
      e.stopPropagation();
      onBox?.(e, side as Handle);
      return;
    }
    if (side !== "left" && side !== "right") return;
    e.stopPropagation();
    onWidth?.(e, side);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (its width by keyboard comes with W5) -->
<div class="sel" class:box={box || corners} style:--inv={1 / zoom} style:--rad={radius} onpointerdown={press} aria-hidden="true">
  {#if handles && box}
    <!-- (Its sides, then its corners: each moves the edges it is on.) -->
    <div class="side left" data-side="l"></div>
    <div class="side right" data-side="r"></div>
    <div class="side top" data-side="t"></div>
    <div class="side bottom" data-side="b"></div>
    <div class="hdl tl" data-side="tl"></div>
    <div class="hdl tr" data-side="tr"></div>
    <div class="hdl bl" data-side="bl"></div>
    <div class="hdl br" data-side="br"></div>
  {:else if handles && corners}
    <!-- (A picture's corners: each moves the two edges it is on, the opposite corner staying.) -->
    <div class="hdl tl" data-side="tl"></div>
    <div class="hdl tr" data-side="tr"></div>
    <div class="hdl bl" data-side="bl"></div>
    <div class="hdl br" data-side="br"></div>
  {:else if handles}
    <!-- (Its sides, then its corners: each moves the edge it is on.) -->
    <div class="side left" data-side="left"></div>
    <div class="side right" data-side="right"></div>
    <div class="hdl tl" data-side="left"></div>
    <div class="hdl tr" data-side="right"></div>
    <div class="hdl bl" data-side="left"></div>
    <div class="hdl br" data-side="right"></div>
  {/if}
</div>

<style>
  .sel {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
    --px: calc(var(--inv) * 1px);
    /* (The thing's own corner: the outline, drawn 3 px off it, follows it round at the same
       distance all the way, corners too. Audit L5.) */
    border-radius: var(--rad);
    outline: calc(1.5 * var(--px)) solid var(--focus-ring);
    outline-offset: calc(3 * var(--px));
  }
  /* (The handles sit on the outline's corners, on its curve: its middle, 3.75 px out, then in
     along the diagonal to where the rounded corner passes (its radius × (1 − 1/√2)); 9 px round.) */
  .hdl {
    --in: calc(-8.25 * var(--px) + (var(--rad) + 3.75 * var(--px)) * 0.2929);
    position: absolute;
    width: calc(9 * var(--px));
    height: calc(9 * var(--px));
    border-radius: 50%;
    background: var(--card);
    border: calc(1.5 * var(--px)) solid var(--focus-ring);
    box-sizing: border-box;
    pointer-events: auto;
    cursor: ew-resize;
  }
  .tl,
  .bl {
    left: var(--in);
  }
  .tr,
  .br {
    right: var(--in);
  }
  .tl,
  .tr {
    top: var(--in);
  }
  .bl,
  .br {
    bottom: var(--in);
  }
  .box .tl,
  .box .br {
    cursor: nwse-resize;
  }
  .box .tr,
  .box .bl {
    cursor: nesw-resize;
  }
  /* Its sides: an 8 px band along the outline. */
  .side {
    position: absolute;
    top: calc(4 * var(--px));
    bottom: calc(4 * var(--px));
    width: calc(8 * var(--px));
    pointer-events: auto;
    cursor: ew-resize;
  }
  .side.left {
    left: calc(-7.75 * var(--px));
  }
  .side.right {
    right: calc(-7.75 * var(--px));
  }
  .side.top,
  .side.bottom {
    top: auto;
    bottom: auto;
    left: calc(4 * var(--px));
    right: calc(4 * var(--px));
    width: auto;
    height: calc(8 * var(--px));
    cursor: ns-resize;
  }
  .side.top {
    top: calc(-7.75 * var(--px));
  }
  .side.bottom {
    bottom: calc(-7.75 * var(--px));
  }
</style>
