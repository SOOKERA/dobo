<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The ghost hand of the Wall's own tour (direction C's, borrowed twice): an open hand that
  // carries the view, a small mouse beside it, its right button held, or a pen that rings a detail
  // on a picture, its key beside it. Its point is at (0, 0): WallTour.svelte moves it. And the bar a picture has once it
  // is selected (`bar`), drawn still over the sample picture, which can't be: PictureBar's own, its
  // drawings and its sizes, its words left out (the station says them). Only drawn, never in the way.
  import Icon from "../Icon.svelte";
  let { kind, key = "", down = false, word = "", narrow = false }: { kind: "hand" | "pen" | "bar"; key?: string; down?: boolean; word?: string; narrow?: boolean } = $props();
</script>

{#snippet ico(name: "actual" | "rotate" | "flip" | "crop" | "grey" | "see" | "viewer")}
  <svg class="ico" width="17" height="17" viewBox="0 0 24 24">
    {#if name === "actual"}
      <rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M7.5 10.5 9 9.5v5M15 10.5l1.5-1v5" /><path d="M12 10.6v.1M12 13.4v.1" stroke-width="2.2" />
    {:else if name === "rotate"}
      <rect x="3.5" y="9.5" width="10.5" height="10.5" rx="2" /><path d="M9.5 5.5h4.5a5 5 0 0 1 5 5V13" /><path d="M16.5 10.8 19 13.3l2.5-2.5" />
    {:else if name === "flip"}
      <path d="M12 3.5v17" stroke-dasharray="1.6 2.6" /><path d="M8.5 7.5v9L3 16.5z" /><path d="M15.5 7.5v9l5.5 0z" />
    {:else if name === "crop"}
      <path d="M6.5 2.5V15a2.5 2.5 0 0 0 2.5 2.5h12.5" /><path d="M2.5 6.5H15a2.5 2.5 0 0 1 2.5 2.5v12.5" />
    {:else if name === "grey"}
      <circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    {:else if name === "see"}
      <rect x="3.5" y="3.5" width="11" height="11" rx="2" /><rect x="9.5" y="9.5" width="11" height="11" rx="2" stroke-dasharray="2 2.4" />
    {:else}
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    {/if}
  </svg>
{/snippet}

{#if kind === "bar"}
  <div class="bar" class:narrow aria-hidden="true" data-still-bar>
    {#each ["actual", "rotate", "flip", "crop", "grey"] as const as n (n)}<span class="tool">{@render ico(n)}</span>{/each}
    <span class="sep"></span>
    <span class="see">{@render ico("see")}<span class="rail"><i></i></span></span>
    {#if !narrow}
      <span class="sep"></span>
      <span class="tool">{@render ico("viewer")}</span>
      <span class="tool"><Icon name="external" size={17} /></span>
    {/if}
    <span class="sep"></span>
    <span class="tool"><Icon name="more" size={17} /></span>
  </div>
{:else}
<div class="ghost" aria-hidden="true">
  <span class="halo"></span>
  {#if kind === "hand"}
    <svg class="hand" width="26" height="28" viewBox="0 0 26 28"><path d="M8 13V5.5a1.8 1.8 0 0 1 3.6 0V12M11.6 11V3.8a1.8 1.8 0 0 1 3.6 0V12M15.2 11.5V5.2a1.8 1.8 0 0 1 3.6 0v8.3M18.8 10.5a1.8 1.8 0 0 1 3.6 0v6c0 5-3.4 9-8.4 9h-1.5c-3.2 0-5.3-1.5-7-4l-3.3-5.2a1.8 1.8 0 0 1 3-2L8 16.5V13" /></svg>
  {:else}
    <svg class="pen" width="26" height="26" viewBox="0 0 26 26"><path d="M2 24 L4 17 L18 3 L23 8 L9 22 Z" /><path class="nib" d="M2 24 L4 17 L9 22 Z" /></svg>
  {/if}
  {#if kind === "hand"}
    <span class="with" class:down>
      <svg class="mouse" width="15" height="21" viewBox="0 0 15 21"><path class="right" d="M7.5 1H8A6 6 0 0 1 14 7V9H7.5Z" /><rect x="1" y="1" width="13" height="19" rx="6.25" /><path d="M1 9H14M7.5 1V9" /></svg>
      <span>{word}</span>
    </span>
  {:else if key}
    <span class="with key"><kbd>{key}</kbd></span>
  {/if}
</div>
{/if}

<style>
  .ghost {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    pointer-events: none;
  }
  .halo {
    position: absolute;
    left: -17px;
    top: -17px;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
  }
  /* The picture's bar, still: its card, its tools and its slider at full (PictureBar's sizes). */
  .bar {
    display: flex;
    align-items: center;
    gap: 2px;
    width: max-content;
    padding: 4px;
    border-radius: 11px;
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--pop-shadow);
    color: var(--icon);
    pointer-events: none;
  }
  .tool {
    width: 32px;
    height: 30px;
    display: grid;
    place-items: center;
  }
  .narrow .tool {
    width: 30px;
  }
  .sep {
    flex: none;
    width: 1px;
    height: 18px;
    margin: 0 4px;
    background: var(--line);
  }
  .see {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 30px;
    padding: 0 6px 0 7px;
  }
  .narrow .see {
    gap: 6px;
    padding: 0 4px 0 6px;
  }
  .rail {
    position: relative;
    width: 92px;
    height: 3px;
    border-radius: 2px;
    background: var(--soft);
  }
  .narrow .rail {
    width: 64px;
  }
  .rail i {
    position: absolute;
    right: 0;
    top: 50%;
    width: 14px;
    height: 14px;
    margin-top: -7px;
    box-sizing: border-box;
    border-radius: 50%;
    background: var(--card);
    border: 1.5px solid var(--soft);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  }
  .ico {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .hand,
  .pen {
    position: absolute;
    overflow: visible;
  }
  .hand path,
  .pen path {
    fill: var(--card);
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .hand {
    left: -12px;
    top: -12px;
  }
  .pen {
    left: -2px;
    top: -24px;
  }
  .pen .nib {
    fill: var(--ink);
  }
  .with {
    position: absolute;
    left: 24px;
    top: 14px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 9px 4px 8px;
    border-radius: var(--r-md);
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: 0 2px 8px rgb(30 24 16 / 0.12);
    font-family: var(--sans);
    font-size: var(--t-sm);
    color: var(--soft);
    white-space: nowrap;
  }
  .with.key {
    padding: 4px 6px;
  }
  kbd {
    display: inline-block;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: var(--r-sm);
    background: var(--ground);
    font: inherit;
    font-weight: 500;
    line-height: 19px;
    color: var(--soft);
  }
  /* (Its right button: tinted, then full and the mouse a touch lower as it is held.) */
  .mouse {
    flex: none;
    fill: none;
    stroke: var(--soft);
    stroke-width: 1.4;
    stroke-linejoin: round;
    transition: transform 0.12s var(--ease-out), stroke 0.12s;
  }
  .mouse .right {
    fill: var(--accent);
    stroke: none;
    opacity: 0.28;
    transition: opacity 0.12s;
  }
  .down .mouse {
    transform: translateY(1px);
    stroke: var(--ink);
  }
  .down .mouse .right {
    opacity: 1;
  }
</style>
