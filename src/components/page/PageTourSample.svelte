<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What a station of the tour of writing brings to the page, in memory only (never written,
  // never in Undo, never in the page's editor): a slip of the page's own paper over its first
  // lines, its words where the writing's are, labelled "Sample · in memory". The block menu's
  // station: the "+" beside an empty line, "/" typed, the real block menu dropping from it and a
  // line picked by the arrows. The bar's: a line of words selected, the real bar coming over them,
  // Bold pressed. The pictures': a picture carried in from the right and dropped where it belongs,
  // a file card after it. Each plays once as its station shows (at once, still, with less motion).
  // Drawn inert: nothing in it takes a press or the keyboard (PageTour.svelte places it).
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import BlockMenu from "./BlockMenu.svelte";
  import SelectionBar from "./SelectionBar.svelte";
  import { KIND_LINES } from "./blockKinds";
  import { t } from "../../lib/i18n.svelte";
  import { fadeQuick, reduced } from "../../lib/motion";
  import { FILE_H, LINE_H, MENU_KINDS, PIC_H, SAMPLE_FILE, SAMPLE_LINE, SAMPLE_PAD, BAR_ROOM, type Box } from "../../lib/writingTourPlan";

  let {
    kind,
    box,
    lead,
    plus,
    lines = 4,
    still = false,
  }: {
    kind: "blocks" | "bar" | "pictures";
    /** Its box on the page view (px). */
    box: Box;
    /** From its left edge to its words (px): where the writing's words start. */
    lead: number;
    /** The room for the "+" before the words (the sheet's `--plus-room`). */
    plus: number;
    /** The block menu's lines shown. */
    lines?: number;
    /** No motion: its end at once (less motion, or a station shown again in place). */
    still?: boolean;
  } = $props();

  const none = () => {};
  /** The block menu's sample keeps the "+" clear of its "/" where the page's room for it is
   * narrow (docked: the "+" there sits in the paper's 18 px). */
  let at = $derived(kind === "blocks" ? Math.max(lead, plus + 12) : lead);
  const calm = untrack(() => still) || reduced();
  /** The steps of its little play, each at its time (ms from when it shows). */
  let step = $state(calm ? 9 : 0);
  $effect(() => {
    if (calm) return;
    const at = kind === "blocks" ? [380, 700, 900, 1650, 2300] : kind === "bar" ? [380, 1150, 1500, 2100] : [300, 1150, 1500, 1900];
    const timers = at.map((ms, k) => setTimeout(() => (step = k + 1), ms));
    return () => timers.forEach(clearTimeout);
  });

  // ---- The block menu's ----
  let menu = $derived(MENU_KINDS.slice(0, lines).map((k) => KIND_LINES.find((l) => l.kind === k)!));
  // (Its "+" shows first, then "/" is typed, the menu drops, the arrows pick once, twice.)
  let pick = $derived(calm ? 0 : step >= 5 ? 2 : step >= 4 ? 1 : 0);

  // ---- The bar's ----
  let wordsW = $state(0);
  /** The bar over the words' middle, worked out once as it comes (it stays as Bold widens them). */
  let barX = $state(0);
  $effect(() => {
    if ((calm || step >= 2) && wordsW && !barX) barX = lead + wordsW / 2;
  });
  let picked = $derived(calm || step >= 1);
  let bold = $derived(calm || step >= 3);

  // ---- The pictures' ----
  let picH = $derived(Math.max(60, Math.min(PIC_H, box.h - 2 * SAMPLE_PAD - 14 - FILE_H)));
  let picW = $derived(Math.max(120, Math.min(260, box.w - lead - SAMPLE_PAD, Math.round(picH * 1.9))));
</script>

<div class="sample" style:height="{box.h}px" style:--lead="{at}px" inert aria-hidden="true" data-page-tour-sample={kind}>
  {#if kind === "blocks"}
    <div class="writing line">
      {#if calm || step >= 1}
        <span class="plus" class:pressed={!calm && step === 2} style:left="{at - Math.max(plus, 26)}px" in:fadeQuick={{ duration: 160 }}><Icon name="plus" size={15} stroke={2} /></span>
      {/if}
      <p><span class="typed">{calm || step >= 2 ? "/" : ""}</span><span class="caret" class:blink={!calm}></span></p>
    </div>
    {#if calm || step >= 3}
      <BlockMenu at={{ x: at, y: SAMPLE_PAD + LINE_H, above: SAMPLE_PAD, room: 4000, seen: 0 }} lines={menu} index={pick} current={null} onPick={none} onHover={none} />
    {/if}
  {:else if kind === "bar"}
    <div class="writing line" style:padding-top="{BAR_ROOM}px">
      <p><span class="words" class:picked class:sweep={!calm} bind:offsetWidth={wordsW}>{#if bold}<strong>{t(SAMPLE_LINE)}</strong>{:else}{t(SAMPLE_LINE)}{/if}</span></p>
    </div>
    {#if barX && (calm || step >= 2)}
      <div class="bar-room" class:pressing={!calm && step === 3}>
        <SelectionBar at={{ x: barX, top: SAMPLE_PAD + BAR_ROOM, bottom: SAMPLE_PAD + BAR_ROOM + LINE_H, seen: 0, width: box.w }} marks={{ bold, italic: false, underline: false, colour: null, link: null }} tick={null} onAsked={none} onMark={none} onColour={none} onLink={none} onOpenLink={none} onTask={none} onDone={none} />
      </div>
    {/if}
  {:else}
    <div class="writing drop">
      <figure class="shot" class:landed={calm || step >= 2} style:width="{picW}px" style:--h="{picH}px"><div class="art"></div></figure>
      <div class="file" class:shown={calm || step >= 3}>
        <span class="ext" data-ext="pdf">PDF</span>
        <span class="meta"><span class="name">{SAMPLE_FILE.name}</span><span class="sub">{t("Kept with your notes")} · {t("{n} KB", { n: SAMPLE_FILE.kb })}</span></span>
      </div>
    </div>
    {#if !calm && step >= 1 && step < 3}
      <!-- (Carried in from the right, from File Explorer: a small copy of it under the pointer.) -->
      <div class="carried" class:drop={step >= 2} style:--to-x="{lead + 18}px" style:--to-y="{SAMPLE_PAD + 8}px">
        <div class="thumb"></div>
        <svg class="pointer" viewBox="0 0 16 20" width="14" height="18"><path d="M1 1 L1 15 L4.6 11.6 L7.2 17.6 L9.6 16.6 L7 10.8 L12 10.8 Z" /></svg>
      </div>
    {/if}
  {/if}
  <span class="tag">{t("Sample · in memory")}</span>
</div>

<style>
  /* A slip of the page's own paper, over its first lines. */
  .sample {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    padding: 14px 14px 14px var(--lead);
    border-radius: var(--r-lg);
    background: var(--card);
    pointer-events: none;
  }
  /* (The page's words, its font and line; laid out as blocks, never as typed text.) */
  .writing.line,
  .writing.drop {
    position: static;
    white-space: normal;
  }
  .writing p {
    margin: 0;
    white-space: pre-wrap;
  }
  /* The page's own "+" (WritingHost), level with the line's middle. */
  .plus {
    position: absolute;
    top: calc(14px + 13px - 11px);
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: var(--r-sm);
    color: var(--muted);
    transition: background-color 0.12s, color 0.12s;
  }
  .plus.pressed {
    background: var(--hover);
    color: var(--ink);
  }
  .typed {
    color: var(--ink);
  }
  .caret {
    display: inline-block;
    width: 1.5px;
    height: 19px;
    margin-left: 1px;
    vertical-align: -3px;
    background: var(--ink);
  }
  .caret.blink {
    animation: blink 1.06s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
  }
  /* The block menu, under its line (its own place: BlockMenu's `at`). */
  .sample :global(.menu) {
    transform-origin: 24px 0;
  }
  /* The words selected: the selection's own colour sweeping over them. */
  .words {
    border-radius: 2px;
    background-image: linear-gradient(rgba(233, 196, 106, 0.45), rgba(233, 196, 106, 0.45));
    background-repeat: no-repeat;
    background-size: 0% 100%;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  .words.picked {
    background-size: 100% 100%;
  }
  .words.sweep {
    transition: background-size 0.62s cubic-bezier(0.45, 0.05, 0.3, 1);
  }
  .words strong {
    font-weight: 650;
  }
  /* Bold pressed, once. */
  .bar-room.pressing :global(.bar .mark.b) {
    animation: press 0.32s ease-out;
  }
  @keyframes press {
    40% {
      transform: scale(0.88);
    }
  }
  /* The picture dropped where it belongs (the page's own figure), and a file card after it. */
  .drop {
    position: static;
  }
  .shot {
    margin: 0 0 14px;
    height: var(--h);
    border-radius: var(--r-md);
    overflow: hidden;
    clip-path: inset(0 0 100% 0 round var(--r-md));
    opacity: 0;
    transition: clip-path 0.42s var(--ease-glide), opacity 0.2s;
  }
  .shot.landed {
    clip-path: inset(0 0 0 0 round var(--r-md));
    opacity: 1;
  }
  /* (A still picture of late light, the Wall tour's: soft colour only.) */
  .art,
  .thumb {
    width: 100%;
    height: 100%;
    background:
      radial-gradient(circle at 30% 40%, rgb(240 140 100 / 0.85), rgb(240 140 100 / 0) 26%),
      radial-gradient(circle at 51% 26%, rgb(250 214 110 / 0.9), rgb(250 214 110 / 0) 18%),
      radial-gradient(circle at 66% 54%, rgb(96 140 226 / 0.75), rgb(96 140 226 / 0) 25%),
      linear-gradient(#bed3df 0 62%, #7e6c61 62% 100%);
  }
  .file {
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    width: min(320px, 100%);
    height: 46px;
    margin: 0;
    padding: 7px 10px;
    border: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
    border-radius: var(--r-md);
    background: var(--card);
    opacity: 0;
    transform: translateY(6px);
    transition: opacity 0.24s, transform 0.32s var(--ease-glide);
  }
  .file.shown {
    opacity: 1;
    transform: none;
  }
  .ext {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: var(--r-sm);
    background: var(--w-file-pdf, var(--w-file));
    color: var(--w-file-ink);
    font: 700 9px/1 var(--sans);
    letter-spacing: 0.02em;
  }
  .meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    font: 600 13px/18px var(--sans);
    color: var(--ink);
  }
  .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 400 11px/15px var(--sans);
    color: var(--muted);
  }
  /* Carried in under the pointer from the right, then let go where it belongs. */
  .carried {
    position: absolute;
    left: 0;
    top: 0;
    width: 64px;
    height: 42px;
    animation: carry 0.78s cubic-bezier(0.3, 0.8, 0.25, 1) both;
  }
  .carried.drop {
    animation: carry 0.78s cubic-bezier(0.3, 0.8, 0.25, 1) both, drop 0.22s ease-in forwards;
  }
  .thumb {
    border-radius: 5px;
    opacity: 0.85;
    box-shadow: var(--pop-shadow);
  }
  .pointer {
    position: absolute;
    left: 44px;
    top: 28px;
    fill: var(--card);
    stroke: var(--ink);
    stroke-width: 1.3;
    stroke-linejoin: round;
  }
  @keyframes carry {
    from {
      transform: translate(calc(var(--to-x) + 220px), calc(var(--to-y) - 30px)) rotate(4deg);
      opacity: 0;
    }
    25% {
      opacity: 1;
    }
    to {
      transform: translate(var(--to-x), var(--to-y)) rotate(0deg);
      opacity: 1;
    }
  }
  @keyframes drop {
    to {
      opacity: 0;
    }
  }
  /* "Sample · in memory": on its foot's edge, at the right. */
  .tag {
    position: absolute;
    right: 12px;
    bottom: -9px;
    height: 18px;
    padding: 0 7px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--card);
    color: var(--soft);
    font: 600 10px/16px var(--sans);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  @media (prefers-reduced-motion: reduce) {
    .words.sweep,
    .shot,
    .file {
      transition: none;
    }
    .caret.blink {
      animation: none;
    }
  }
</style>
