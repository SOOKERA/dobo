<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What follows the pointer while a row of the tree is dragged, or while a note is carried off
  // the board (over the tree, the header: its card would be cut off at the board's edge): a small
  // paper with its name, lifted with a tilt like the line's slip. Dropped, it settles: into the
  // row it goes to (shrinking into it), or back home (lying down there), then goes.
  import Icon from "../Icon.svelte";
  import { placeUi, type Chip } from "../../lib/placeUi.svelte";
  import { reduced } from "../../lib/motion";

  let { chip }: { chip: Chip } = $props();

  function settle(node: HTMLElement, c: Chip) {
    const go = (c: Chip) => {
      const l = c.land;
      if (!l) return;
      // (After this very change, which is still being drawn: gone in the middle of it, the paper stayed
      // on the screen for good.)
      if (reduced()) return queueMicrotask(() => placeUi.chip === c && (placeUi.chip = null));
      const from = `translate(${c.x + 12}px, ${c.y + 8}px) rotate(${c.tilt}deg)`;
      const to = l.into ? `translate(${l.x}px, ${l.y - 10}px) rotate(0deg) scale(0.55)` : `translate(${l.x - 6}px, ${l.y - 14}px) rotate(0deg) scale(1)`;
      const a = node.animate(
        [
          { transform: from, opacity: 1 },
          { transform: to, opacity: 0 },
        ],
        { duration: l.into ? 260 : 240, easing: "cubic-bezier(.3,.7,.3,1)", fill: "forwards" },
      );
      void a.finished.then(() => {
        if (placeUi.chip === c) placeUi.chip = null;
      }, () => {});
    };
    go(c);
    return { update: go };
  }
</script>

<div
  class="chip {chip.kind}"
  style:transform={chip.land ? null : `translate(${chip.x + 12}px, ${chip.y + 8}px) rotate(${chip.tilt}deg)`}
  style:background={chip.bg ?? null}
  aria-hidden="true"
  use:settle={chip}
>
  {#if chip.kind !== "note"}<Icon name={chip.kind === "folder" ? "folder" : "board"} size={15} stroke={1.6} />{/if}
  <span>{chip.label}</span>
</div>

<style>
  .chip {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 200;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 220px;
    padding: 7px 12px;
    border-radius: 8px;
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--lift-shadow);
    font-size: var(--t-base);
    color: var(--ink);
    white-space: nowrap;
    pointer-events: none;
    transform-origin: 0 50%;
    animation: lift 0.16s var(--ease-out);
  }
  .chip :global(svg) {
    flex: none;
    color: var(--icon);
  }
  .chip span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* A note: on its own paper, its title in the titles' serif. */
  .chip.note {
    padding: 9px 14px;
    border-color: rgba(0, 0, 0, 0.06);
    font-family: var(--serif);
    font-size: 16px;
    font-weight: 600;
  }
  @keyframes lift {
    from {
      opacity: 0;
      scale: 0.92;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .chip {
      animation: none;
    }
  }
</style>
