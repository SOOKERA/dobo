<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  export interface Crumb {
    label: string;
    /** Jumps straight to that level (the earlier crumbs; the last one is where you are). */
    go?: () => void;
  }
</script>

<script lang="ts">
  // The header row every view over the board shares: ‹ Back (one level up), where you are as a
  // path ("Style › Themes › Edit theme": earlier levels quieter and clickable, the current one
  // strongest), anything the view adds, and × (Close · Esc: straight back to the board).
  // Long paths fold their middle levels into "…" when the row is too narrow; the current page
  // stays whole. When even "Settings › Work hours" can't fit whole, the earlier levels go (‹ Back
  // already says where it leads), and a current page too long for the row on its own (a version
  // in What's new's title) takes a step smaller before it is ever cut: each only when it makes
  // the current page whole. The Viewer keeps its first level, the note, whole before the
  // picture's own name (`keepFirst`); a view whose current page follows the scroll (Settings'
  // sections: `steady`) takes one shape per width, from the widest of them, so the head holds
  // still while you scroll.
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import { crumbIn, crumbOut, fadeQuick } from "../lib/motion";
  import { t } from "../lib/i18n.svelte";
  import { pathFit, TIGHT_STEP } from "../lib/crumbFit";

  let {
    crumbs,
    onBack,
    onClose,
    sub = "",
    big = 22,
    fit = false,
    keepFirst = false,
    steady = [],
    children,
  }: {
    crumbs: Crumb[];
    onBack: () => void;
    onClose: () => void;
    sub?: string;
    big?: number;
    fit?: boolean;
    /** The first level carries the meaning (the Viewer's note): it never goes; the path only folds. */
    keepFirst?: boolean;
    /** Every name the current page takes in turn as the view scrolls (Settings' sections). */
    steady?: string[];
    children?: Snippet;
  } = $props();

  let box = $state<HTMLElement>();
  let measure = $state<HTMLElement>();
  let steadyEl = $state<HTMLElement>();
  let fold = $state(false);
  let alone = $state(false);
  let tight = $state(false);

  // Fold the middle levels when the whole path doesn't fit (measured on an invisible copy); then,
  // in a narrow row, the current page alone, a step smaller if it still doesn't fit.
  // (Measured when the observer first gives the sizes, after the frame's own layout, still before
  // it is painted: never a layout read in the middle of a view being made, which laid the whole
  // view out at once, its sections out of sight too. Smooth round S12.)
  $effect(() => {
    if (!box || !measure) return;
    const b = box;
    const m = measure;
    // (What the measure depends on besides the sizes: a change measures again.)
    const opts = { big, fit: fit || keepFirst };
    const check = () => {
      // (Laid out widths, exact: `offsetWidth` rounds, and the view may still be growing in.)
      const wide = (e: Element | null) => (e && parseFloat(getComputedStyle(e).width)) || 0;
      const parts = [...m.querySelectorAll(".crumb:not(.dots)")].map(wide);
      const width = (sel: string) => wide(m.querySelector(sel));
      // (A page that follows the scroll: each of its names, so the shape holds while you scroll.)
      const names = steadyEl ? [...steadyEl.children].map(wide) : [];
      // (The first level's cell keeps 2.6em of the row's own size, more than a short name takes.)
      const floor = 2.6 * parseFloat(getComputedStyle(b).fontSize);
      ({ fold, alone, tight } = pathFit({ room: wide(b), whole: wide(m), parts, sep: width(".sep"), dots: width(".dots"), gap: 6, floor, steady: names, ...opts }));
    };
    const ro = new ResizeObserver(check);
    ro.observe(b);
    ro.observe(m);
    if (steadyEl) ro.observe(steadyEl);
    return () => ro.disconnect();
  });

  let shown = $derived.by<(Crumb & { more?: string })[]>(() => {
    if (alone) return crumbs.slice(-1);
    if (!fold || crumbs.length <= 2) return crumbs;
    const mid = crumbs.slice(1, -1);
    // "…" jumps one level up (to the parent of where you are), like Back.
    return [crumbs[0], { label: "…", go: mid[mid.length - 1].go, more: mid.map((c) => c.label).join(" › ") }, crumbs[crumbs.length - 1]];
  });
</script>

<div class="vh" style:--big="{tight ? big - TIGHT_STEP : big}px">
  <button class="icon back" aria-label={t("Back")} data-tip={t("Back")} data-tip-keys="Alt+Left|Backspace|Mouse back" onclick={onBack}><Icon name="chev-left" size={18} stroke={2} /></button>
  <!-- (No path at all: the view puts its own way of saying where you are, the Archive's tabs.) -->
  {#if crumbs.length}
  <div class="where" class:fit class:keep={keepFirst}>
    <nav class="path" aria-label={t("You are here")} bind:this={box}>
      {#each shown as c, i (i)}
        {@const last = i === shown.length - 1}
        {#if i}<span class="sep" aria-hidden="true">›</span>{/if}
        <span class="cell" class:last class:brief={c.label.length < 6} class:dots={c.label === "…"} in:crumbIn>
          <!-- (The key sits inside the if, so a new label's words really crossfade.) -->
          {#if last}
            {#key c.label}
              <span class="crumb now" aria-current="page" in:crumbIn out:crumbOut>{c.label}</span>
            {/key}
          {:else}
            {#key c.label}
              <button class="crumb" data-tip={c.more ?? t("Go to {label}", { label: c.label })} aria-label={c.more} onclick={() => c.go?.()} in:crumbIn out:crumbOut>{c.label}</button>
            {/key}
          {/if}
        </span>
      {/each}
    </nav>
    <!-- The whole path, unseen, to know whether it fits. -->
    <span class="path measure" aria-hidden="true" style:--big="{big}px" bind:this={measure}>
      {#each crumbs as c, i (i)}
        {#if i}<span class="sep">›</span>{/if}<span class="crumb" class:now={i === crumbs.length - 1}>{c.label}</span>
      {/each}
      <span class="crumb dots">…</span>
    </span>
    {#if steady.length}
      <span class="steady measure" aria-hidden="true" style:--big="{big}px" bind:this={steadyEl}>
        {#each steady as s, i (i)}<span class="crumb now">{s}</span>{/each}
      </span>
    {/if}
    {#if sub}<span class="sub-swap" transition:fadeQuick>{#key sub}<small class="sub" in:crumbIn out:crumbOut>{sub}</small>{/key}</span>{/if}
  </div>
  {/if}
  {#if children}{@render children()}{/if}
  <button class="icon close" aria-label={t("Close")} data-tip={t("Close")} data-tip-keys="Esc" onclick={onClose}><Icon name="close" size={16} stroke={2} /></button>
</div>

<style>
  .vh {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    min-width: 0;
  }
  .icon {
    flex: none;
    width: 34px;
    height: 34px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--icon, currentColor);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s;
  }
  .icon:hover {
    background: var(--hover, color-mix(in srgb, currentColor 10%, transparent));
    color: var(--ink, currentColor);
  }
  .back {
    margin-left: -8px;
  }
  .close {
    margin-right: -6px;
  }
  .where {
    flex: 1;
    min-width: 0;
    position: relative;
  }
  /* The view puts its own things after the path (Tidy's progress): the path takes only its room. */
  .where.fit {
    flex: 0 1 auto;
  }
  .path {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;
  }
  .measure .dots {
    position: absolute;
    left: 0;
    top: 0;
  }
  .measure {
    position: absolute;
    left: 0;
    top: 0;
    visibility: hidden;
    pointer-events: none;
    width: max-content;
  }
  /* Each name on a line of its own, as wide as its words (and no height: nothing to scroll). */
  .steady {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    height: 0;
    overflow: hidden;
    white-space: nowrap;
  }
  .cell {
    display: grid;
    grid-template-columns: minmax(0, auto);
    min-width: 0;
    /* The earlier levels give up their room long before the current page does (their weight, not
       the current page's: shrink weights that add up to less than 1 take only that share of a
       shortfall, and the rest would spill out under the buttons). */
    flex: 0 100000 auto;
  }
  .cell > :global(*) {
    grid-area: 1 / 1;
  }
  /* The current page keeps its whole name; only when even that can't fit does it shorten (with
     "…", never past the row's end). */
  .cell.last {
    flex: 0 1 auto;
  }
  .cell.dots {
    flex: none;
  }
  .cell:first-child:not(.last) {
    min-width: 2.6em;
  }
  /* (A short one, "Style": whole, and no wider than its word.) */
  .cell.brief:first-child:not(.last) {
    flex: none;
    min-width: 0;
  }
  /* The Viewer: the note's name (which note the picture is on) keeps its room; the picture's own
     name, a file name that is mostly numbers, gives way first (never below 2.6em). */
  .where.keep .cell:first-child:not(.last) {
    flex-shrink: 1;
  }
  .where.keep .cell.last {
    flex-shrink: 100000;
    min-width: 2.6em;
  }
  .crumb {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-family: var(--sans);
    font-size: 13px;
    color: color-mix(in srgb, currentColor 64%, transparent);
    cursor: pointer;
    text-align: left;
  }
  button.crumb:hover {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    text-decoration-thickness: 1px;
  }
  button.crumb:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
    border-radius: 3px;
  }
  .crumb.now {
    font-family: var(--serif);
    font-size: var(--big);
    font-weight: 500;
    line-height: 1.15;
    color: inherit;
    cursor: default;
  }
  .sep {
    flex: none;
    font-size: 13px;
    color: color-mix(in srgb, currentColor 40%, transparent);
  }
  .sub-swap {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .sub-swap > .sub {
    grid-area: 1 / 1;
  }
  .sub {
    display: block;
    margin-top: 1px;
    font-family: var(--sans);
    font-size: 11.5px;
    color: color-mix(in srgb, currentColor 64%, transparent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
