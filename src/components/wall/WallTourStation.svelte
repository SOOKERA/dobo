<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One station of the Wall's own tour: a woken note of the tour's (its "Wall tour" tab in the Up
  // next colour, its warm edge) with the quick tour's bubble inside: the title, one or two
  // sentences with their keycaps, and the foot (the dots, Skip · Back · Next, Done on the last;
  // on the first, Back reads Skip), × at the top. A dialog, named by its title. Docked or narrow
  // (`sheet`), it is a sheet as wide as the stage less its margins; in a window too short for it
  // (`tight`, `most`) its title, × and foot stay and its words scroll. Only drawn: WallTour.svelte
  // places it and plays its motion.
  import Icon from "../Icon.svelte";
  import { t } from "../../lib/i18n.svelte";
  import type { Piece } from "../../lib/wallTourPlan";

  interface Props {
    /** The station's place in the tour (0…n-1). */
    i: number;
    n: number;
    title: string;
    pieces: readonly Piece[];
    /** A sheet over the dock (docked or narrow). */
    sheet?: boolean;
    /** A very short stage: closer margins, no tab. */
    tight?: boolean;
    /** All the height there is (px), when its words need more: they scroll. */
    most?: number | null;
    /** The step shown before this one: the dots' mark travels from it. */
    dotFrom?: number;
    /** Its tab comes in as a woken note's does (a station rising in, not one unfolding back). */
    tabIn?: boolean;
    /** Ids for the dialog's name and words (one station shows at a time). */
    uid?: string;
    /** The chips folded away (no room for them on the stage now): their count, on the tab row. */
    behind?: number;
    onNext: () => void;
    onBack: () => void;
    onClose: () => void;
    next?: HTMLButtonElement;
  }
  let { i, n, title, pieces, sheet = false, tight = false, most = null, dotFrom = i, tabIn = false, uid = "wall-tour", behind = 0, onNext, onBack, onClose, next = $bindable() }: Props = $props();
  let first = $derived(i === 0);
  let last = $derived(i === n - 1);
  // (Cut short: more words under its foot's edge fade out there, until they are read to the end.)
  let textEl = $state<HTMLElement>();
  let more = $state(false);
  const look = () => void (more = !!textEl && textEl.scrollTop + textEl.clientHeight < textEl.scrollHeight - 2);
  $effect(() => {
    if (most != null) look();
  });
</script>

<div class="station" class:sheet class:tight class:cut={most != null} style:height={most != null ? `${most}px` : null} role="dialog" aria-modal="true" aria-labelledby="{uid}-title" aria-describedby="{uid}-text" data-wall-tour-station>
  <span class="tab" class:rising={tabIn} aria-hidden="true"><Icon name="sparkle" size={12} stroke={2.2} />{t("Wall tour")}</span>
  {#if behind > 0}
    <!-- (The stations done whose chips have no room on the stage now: their count, ticked.) -->
    <span class="behind" aria-hidden="true"><span class="tk"><Icon name="check" size={8} stroke={3.6} /></span>{behind}</span>
  {/if}
  <button class="x" aria-label={last ? t("Close the tour") : t("Skip the tour")} data-tip={last ? t("Close the tour") : t("Skip the tour")} data-tip-keys="Esc" onclick={onClose}><Icon name="close" size={14} stroke={2} /></button>
  <h2 class="title" id="{uid}-title">{title}</h2>
  <p class="text" class:more id="{uid}-text" bind:this={textEl} onscroll={most != null ? look : undefined} {...most != null ? { tabindex: -1 } : {}}>
    {#each pieces as p, k (k)}{#if "cap" in p}<span class="glue" class:plus={p.glue.startsWith("+")}><kbd>{p.cap}</kbd>{p.glue}</span>{:else}{p.text}{/if}{/each}
  </p>
  <div class="foot">
    <div class="dots" aria-hidden="true">
      {#each { length: n } as _, k (k)}<span class="dot"></span>{/each}
      <span class="now" class:travels={dotFrom !== i} style:--from="{dotFrom * 12}px" style:transform="translateX({i * 12}px)"></span>
    </div>
    <div class="btns">
      {#if !first && !last}
        <button class="btn quiet" onclick={onClose} data-tip={t("Skip the tour")} data-tip-keys="Esc">{t("Skip")}</button>
      {/if}
      <button class="btn" onclick={onBack} data-tip={first ? t("Skip the tour") : t("Back")} data-tip-keys={first ? "Esc" : "Left|Mouse back"}>{first ? t("Skip") : t("Back")}</button>
      <button class="btn strong" bind:this={next} onclick={onNext} data-tip={last ? t("Close the tour") : t("Next step")} data-tip-keys="Right|Enter">
        <span class="swap"><span class:on={!last}>{t("Next (tour)")}</span><span class:on={last}>{t("Done (tour)")}</span></span>
      </button>
    </div>
  </div>
</div>

<style>
  /* The quick tour's bubble, as a woken note: its tab and its warm edge. */
  .station {
    position: relative;
    width: 340px;
    padding: var(--s4) var(--s4) var(--s3);
    border-radius: var(--r-xl);
    background: var(--card);
    color: var(--ink);
    border: 1.5px solid var(--up-next);
    box-shadow: var(--pop-shadow), 0 0 0 0.5px var(--up-next);
    font-family: var(--sans);
    text-align: left;
    user-select: none;
  }
  .station.sheet {
    width: 100%;
  }
  /* A short window: its title, its × and its foot stay, its words scroll between them. */
  .station.cut {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }
  .cut > :not(.text) {
    flex: none;
  }
  .cut .text {
    flex: 1 1 0;
    min-height: 0;
    margin-right: -6px;
    padding-right: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    outline: none;
  }
  .cut .text.more {
    mask-image: linear-gradient(#000 calc(100% - 16px), transparent);
  }
  .tight {
    padding: 10px var(--s4) 10px;
  }
  .tight .tab,
  .tight .behind {
    display: none;
  }
  .tight .x {
    top: 6px;
  }
  .tight .title {
    margin-bottom: 2px;
  }
  .tight .foot {
    margin-top: 6px;
  }
  .tab {
    position: absolute;
    left: 14px;
    bottom: calc(100% + 1px);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 9px 0 7px;
    border-radius: 7px 7px 0 0;
    background: var(--up-next);
    color: var(--up-next-on);
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1;
    white-space: nowrap;
    pointer-events: none;
  }
  /* The count of the chips folded away: on the tab row, at the right, as quiet as a done chip. */
  .behind {
    position: absolute;
    right: 14px;
    bottom: calc(100% + 1px);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 8px 0 6px;
    border: 1px solid var(--line);
    border-bottom: 0;
    border-radius: 7px 7px 0 0;
    background: var(--card);
    color: var(--soft);
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    pointer-events: none;
  }
  .tk {
    width: 12px;
    height: 12px;
    border-radius: 3.5px;
    display: grid;
    place-items: center;
    background: var(--soft);
    color: var(--card);
  }
  /* (As a note wakes: the tab grows up out of its edge, a moment after the card.) */
  .tab.rising {
    animation: tab-in 0.28s cubic-bezier(0.33, 1, 0.68, 1) 0.14s both;
  }
  @keyframes tab-in {
    from {
      clip-path: inset(100% 0 0 0);
      transform: translateY(4px);
    }
    to {
      clip-path: inset(0 0 0 0);
      transform: none;
    }
  }
  .x {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;
  }
  .x:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .x:focus-visible,
  .btn:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .title {
    margin: 0 32px 6px 0;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.25;
  }
  .text {
    margin: 0;
    font-size: var(--t-base);
    line-height: 1.5;
    color: var(--soft);
  }
  kbd {
    display: inline-block;
    padding: 0 6px;
    margin: 0 1px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: var(--r-sm);
    background: var(--ground);
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 500;
    line-height: 19px;
    color: var(--soft);
    white-space: nowrap;
  }
  /* A keycap and what is glued after it ("." or "+drag"): one piece, on one line; "+drag" tight
     to its cap, as the ghost hand writes it. */
  .glue {
    white-space: nowrap;
  }
  .glue.plus kbd {
    margin-right: 0;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    margin-top: var(--s4);
  }
  /* The steps; the one you're on is a mark that travels from dot to dot (from the last step's as
     this station comes in, each being a card of its own). */
  .dots {
    position: relative;
    display: flex;
    flex: none;
    gap: 6px;
    padding-left: 1px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--soft) 35%, var(--card));
  }
  .now {
    position: absolute;
    left: 1px;
    top: 0;
    width: 6px;
    height: 6px;
    border-radius: 3px;
    background: var(--ink);
  }
  .now.travels {
    animation: now-in 0.36s var(--ease-glide) 0.12s backwards;
  }
  @keyframes now-in {
    from {
      transform: translateX(var(--from));
    }
  }
  .btns {
    display: flex;
    gap: 6px;
  }
  .btn {
    height: 30px;
    padding: 0 var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s;
  }
  .btn:hover {
    background: var(--hover);
  }
  /* (Skip, beside Back: quiet.) */
  .btn.quiet {
    padding: 0 var(--s2);
    border-color: transparent;
    background: transparent;
    color: var(--soft);
  }
  .btn.quiet:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .btn.strong {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--card);
  }
  .btn.strong:hover {
    background: color-mix(in srgb, var(--ink) 88%, var(--card));
  }
  /* Both words in one place (the button keeps the wider one's width). */
  .swap {
    display: grid;
  }
  .swap > span {
    grid-area: 1 / 1;
    opacity: 0;
  }
  .swap > span.on {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .tab.rising,
    .now.travels {
      animation: none;
    }
  }
</style>
