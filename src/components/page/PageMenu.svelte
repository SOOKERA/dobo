<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  export interface MenuLine {
    label: string;
    act: () => void;
    /** Drawn apart from the lines above it (a quiet rule). */
    apart?: boolean;
    danger?: boolean;
  }
</script>

<script lang="ts">
  // A small menu in the writing (a file card's, a bookmark's): under what it belongs to, or above
  // it when there's no room below. Arrows and Enter by the keyboard; Esc and a click elsewhere
  // close it, the keyboard going back to the writing.
  import { pop } from "../../lib/motion";

  let {
    at,
    lines,
    label,
    onClose,
  }: {
    /** Where, in the writing's own box (px): its left, its top below the thing, and the thing's
     * top (to open above it when there's no room below). */
    at: { x: number; y: number; above: number; room: number; seen: number };
    lines: MenuLine[];
    label: string;
    onClose: (byKey: boolean) => void;
  } = $props();

  let menu = $state<HTMLElement>();
  let h = $state(0);

  // (Under the line when it fits in sight there, else over it when there's more room in sight
  // above; never past what's in sight: it scrolls inside itself then.)
  let below = $derived(at.room - at.y - 12);
  let aboveRoom = $derived(at.above - at.seen - 12);
  let up = $derived(h > 0 && h > below && aboveRoom > below);

  $effect(() => {
    menu?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!menu?.contains(e.target as Node)) onClose(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  });

  function key(e: KeyboardEvent) {
    const all = [...(menu?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = all.length;
      all[(i + (e.key === "ArrowDown" ? 1 : n - 1) + n) % n]?.focus();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onClose(true);
    }
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="menu" class:up role="menu" tabindex="-1" aria-label={label} bind:this={menu} bind:offsetHeight={h} style:left="{at.x}px" style:top="{up ? at.above - h - 6 : at.y + 6}px" transition:pop onkeydown={key}>
  {#each lines as l, i (i)}
    {#if l.apart && i}<span class="rule" aria-hidden="true"></span>{/if}
    <button role="menuitem" class:danger={l.danger} onclick={() => (onClose(false), l.act())}>{l.label}</button>
  {/each}
</div>

<style>
  .menu {
    position: absolute;
    z-index: 30;
    min-width: 200px;
    padding: 6px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 20px 0;
    display: flex;
    flex-direction: column;
    outline: 0;
  }
  .menu.up {
    transform-origin: 20px 100%;
  }
  button {
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }
  button:hover,
  button:focus-visible {
    background: var(--hover);
    outline: 0;
  }
  button.danger {
    color: var(--late-ink);
  }
  .rule {
    height: 1px;
    margin: 5px 6px;
    background: var(--line);
  }
</style>
