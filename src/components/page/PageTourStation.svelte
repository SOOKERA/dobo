<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  /** A small picture under a station's words: the way back (the note's name with its lines mark, Search
   * with one of its words), a board that gathers things (its symbol, its name, how many), or a table's
   * foot (its totals). Drawn, never live. */
  export type StationPicture =
    | { kind: "way"; name: string; dot: string; word: string }
    | { kind: "board"; symbol: string; name: string; count: string }
    | { kind: "foot"; cells: readonly { what: string; value: string }[] };
</script>

<script lang="ts">
  // One station of the short tours (PageTourPlayer.svelte): the Wall tour's woken note (its tab, the
  // tour's name, in the Up next colour, its warm edge) holding the quick tour's bubble: the title, a
  // sentence or two with their keycaps, perhaps a small picture (`StationPicture`), and the foot (the
  // dots, Skip · Back · Next, Done on the last; on the first, Back reads Skip), × at the top. One card
  // for the whole run: its words slide the way you go while it glides to its next place, its height
  // easing. A dialog, named by its title. Docked or narrow (`sheet`), as wide as the place less its
  // edges.
  import Icon from "../Icon.svelte";
  import { t } from "../../lib/i18n.svelte";
  import { easeHeight, stepIn, stepOut } from "../../lib/motion";
  import type { Piece } from "../../lib/writingTourPlan";

  interface Props {
    /** The station's place in the tour (0…n-1). */
    i: number;
    n: number;
    /** The way the last move went (the words slide that way). */
    dir?: 1 | -1;
    /** The tour's name, on its tab. */
    tab: string;
    title: string;
    pieces: readonly Piece[];
    picture?: StationPicture | null;
    /** As wide as the page less its edges (docked, narrow). */
    sheet?: boolean;
    /** Drawn once, off the page, to be measured: no motion. */
    still?: boolean;
    uid?: string;
    onNext?: () => void;
    onBack?: () => void;
    onClose?: () => void;
    next?: HTMLButtonElement;
  }
  const none = () => {};
  let { i, n, dir = 1, tab, title, pieces, picture = null, sheet = false, still = false, uid = "page-tour", onNext = none, onBack = none, onClose = none, next = $bindable() }: Props = $props();
  let first = $derived(i === 0);
  let last = $derived(i === n - 1);
  const bodyIn = (node: Element) => (still ? { duration: 0 } : stepIn(node, { dir }));
  const bodyOut = (node: Element) => (still ? { duration: 0 } : stepOut(node, { dir }));
  const room = (node: HTMLElement) => (still ? {} : easeHeight(node, { grow: 300, shrink: 260 }));
</script>

<div class="station" class:sheet role="dialog" aria-modal="true" aria-labelledby="{uid}-title" aria-describedby="{uid}-text" data-page-tour-station>
  <span class="tab" aria-hidden="true"><Icon name="sparkle" size={12} stroke={2.2} />{tab}</span>
  <button class="x" aria-label={last ? t("Close the tour") : t("Skip the tour")} data-tip={last ? t("Close the tour") : t("Skip the tour")} data-tip-keys="Esc" onclick={onClose}><Icon name="close" size={14} stroke={2} /></button>
  <div class="room" use:room>
    <div class="stack">
      {#key i}
        <div class="body" in:bodyIn out:bodyOut>
          <h2 class="title" id="{uid}-title">{title}</h2>
          <p class="text" id="{uid}-text">
            {#each pieces as p, k (k)}{#if "cap" in p}<span class="glue"><kbd>{p.cap}</kbd>{p.glue}</span>{:else}{p.text}{/if}{/each}
          </p>
          {#if picture?.kind === "way"}
            <!-- (The way back again: the note as its card shows it, its lines mark; Search's field
                 with one of the page's words.) -->
            <div class="way" aria-hidden="true">
              <span class="chip note"><span class="dot" style:background={picture.dot}></span><span class="name">{picture.name}</span><span class="mark"><Icon name="page" size={13} stroke={1.9} /></span></span>
              <span class="chip find"><Icon name="search" size={13} stroke={1.9} /><span class="word">{picture.word}</span></span>
            </div>
          {:else if picture?.kind === "board"}
            <!-- (The board that gathers them, as the tree shows it: its symbol, its name, how many.) -->
            <div class="way" aria-hidden="true">
              <span class="chip board"><span class="sym"><Icon name={picture.symbol} size={14} stroke={1.9} /></span><span class="name">{picture.name}</span><span class="count">{picture.count}</span></span>
            </div>
          {:else if picture?.kind === "foot"}
            <!-- (A table's foot, small: what each column adds up to.) -->
            <div class="foot-pic" aria-hidden="true">
              {#each picture.cells as c, k (k)}<span class="cell">{#if c.what}<small>{c.what}</small>{/if}<b>{c.value}</b></span>{/each}
            </div>
          {/if}
        </div>
      {/key}
    </div>
  </div>
  <div class="foot">
    <div class="dots" aria-hidden="true">
      {#each { length: n } as _, k (k)}<span class="dot"></span>{/each}
      <span class="now" class:still style:transform="translateX({i * 12}px)"></span>
    </div>
    <div class="btns">
      {#if !first && !last}
        <button class="btn quiet" onclick={onClose} data-tip={t("Skip the tour")} data-tip-keys="Esc">{t("Skip")}</button>
      {/if}
      <button class="btn" onclick={onBack} data-tip={first ? t("Skip the tour") : t("Back")} data-tip-keys={first ? "Esc" : "Left|Mouse back"}>
        <span class="swap"><span class:on={first} aria-hidden={!first}>{t("Skip")}</span><span class:on={!first} aria-hidden={first}>{t("Back")}</span></span>
      </button>
      <button class="btn strong" bind:this={next} onclick={onNext} data-tip={last ? t("Close the tour") : t("Next step")} data-tip-keys="Right|Enter">
        <span class="swap"><span class:on={!last} aria-hidden={last}>{t("Next (tour)")}</span><span class:on={last} aria-hidden={!last}>{t("Done (tour)")}</span></span>
      </button>
    </div>
  </div>
</div>

<style>
  /* The quick tour's bubble, as a woken note: its tab and its warm edge (the Wall tour's). */
  .station {
    position: relative;
    box-sizing: border-box;
    width: 100%;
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
  .x {
    position: absolute;
    z-index: 1;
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
  /* (The words of one station at a time; the one leaving is laid over, out of the flow.) */
  .stack {
    position: relative;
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
    min-width: 9px;
    padding: 0 6px;
    margin: 0 1px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: var(--r-sm);
    background: var(--ground);
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 600;
    line-height: 19px;
    text-align: center;
    color: var(--ink);
    white-space: nowrap;
  }
  /* A keycap and what is glued after it ("," or "."): one piece, on one line. */
  .glue {
    white-space: nowrap;
  }
  /* The way back again, small: the note's name with its lines mark, Search with a word. */
  .way {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: var(--s3);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    max-width: 100%;
    height: 30px;
    box-sizing: border-box;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--ground);
    color: var(--ink);
    font-size: var(--t-md);
  }
  .note .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .name,
  .word {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    max-width: 150px;
    font-family: var(--serif);
    font-size: 14px;
    font-weight: 600;
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    margin-right: -4px;
    border-radius: var(--r-sm);
    background: var(--hover);
    color: var(--ink);
  }
  .find {
    color: var(--muted);
  }
  .sym {
    flex: none;
    display: grid;
    place-items: center;
    color: var(--soft);
  }
  .count {
    flex: none;
    color: var(--muted);
    font-size: var(--t-sm);
  }
  /* A table's foot: each column's total, its name small over it, right-aligned as numbers are. */
  .foot-pic {
    display: flex;
    align-items: flex-end;
    justify-content: flex-end;
    gap: var(--s4);
    margin-top: var(--s3);
    padding: 8px 12px 9px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--ground);
  }
  .foot-pic .cell {
    display: grid;
    justify-items: end;
    gap: 1px;
  }
  /* (How many, at the left, under the names: as a list's foot says it.) */
  .foot-pic .cell:first-child {
    justify-items: start;
    margin-right: auto;
  }
  .foot-pic .cell:first-child b {
    color: var(--soft);
    font-weight: 500;
  }
  .foot-pic small {
    color: var(--muted);
    font-size: 11px;
    line-height: 1.2;
  }
  .foot-pic b {
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .word {
    max-width: 130px;
    color: var(--ink);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    margin-top: var(--s4);
  }
  /* The steps; the one you're on is a mark that travels from dot to dot. */
  .dots {
    position: relative;
    display: flex;
    flex: none;
    gap: 6px;
    padding-left: 1px;
  }
  .dots .dot {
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
    transition: transform 0.36s var(--ease-glide);
  }
  .now.still {
    transition: none;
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
    transition: opacity 0.16s;
  }
  .swap > span.on {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .now,
    .swap > span {
      transition: none;
    }
  }
</style>
