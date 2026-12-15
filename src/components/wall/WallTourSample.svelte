<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A thing the Wall's own tour brings for a kind the wall lacks (wallTourPlan `planSamples`):
  // a note, words, a picture, or the Then thread between two notes, the next one woken, Up next.
  // Drawn in the tour's own layer at the wall's scale, from memory only: never a row, never
  // written, never in Undo. A still picture of soft colour (no filter, nothing that moves: a
  // heavy wall stays smooth under it).
  import Icon from "../Icon.svelte";
  import { t } from "../../lib/i18n.svelte";
  import { SAMPLE_SIZE, SAMPLE_WORDS } from "../../lib/wallTourPlan";
  import type { WallTourThing } from "../../lib/wallTour.svelte";

  interface Props {
    s: WallTourThing;
    /** The first note is done (the threads' step and on): its lines ticked. */
    done?: boolean;
  }
  let { s, done = false }: Props = $props();
  /** The thread's curve, its arrowhead and its tail's ring (world px). */
  let curve = $derived.by(() => {
    if (!s.ends) return null;
    const [a, b] = s.ends;
    const k = Math.max(40, Math.abs(b.x - a.x) * 0.45);
    const d = `M${a.x} ${a.y} C${a.x + k} ${a.y} ${b.x - k} ${b.y} ${b.x - 2} ${b.y}`;
    const head = `M${b.x - 9} ${b.y - 5.5} L${b.x - 1.5} ${b.y} L${b.x - 9} ${b.y + 5.5}`;
    return { d, head, tail: a };
  });
</script>

{#if s.kind === "first" || s.kind === "next"}
  {@const w = s.kind === "first" ? SAMPLE_WORDS.first : SAMPLE_WORDS.next}
  <div class="note" class:woke={s.kind === "next"} style:left="{s.box.x}px" style:top="{s.box.y}px" style:width="{s.box.w}px" aria-hidden="true">
    {#if s.kind === "next"}
      <span class="next-tab"><Icon name="sparkle" size={12} stroke={2.2} />{t("Up next")}</span>
    {/if}
    <div class="head"><i class="pin" class:warm={s.kind === "next"}></i>{t(w.title)}</div>
    {#each w.lines as line, k (line)}
      {@const ticked = s.kind === "first" && (k === 0 || done)}
      <div class="line" class:ticked><span class="box">{#if ticked}<Icon name="check" size={10} stroke={3.4} />{/if}</span><span class="what">{t(line)}</span></div>
    {/each}
  </div>
{:else if s.kind === "words"}
  <div class="words" style:left="{s.box.x}px" style:top="{s.box.y}px" style:width="{s.box.w}px" aria-hidden="true">
    <div class="big">{t(SAMPLE_WORDS.words[0])}</div>
    <div class="say">{t(SAMPLE_WORDS.words[1])}</div>
  </div>
{:else if s.kind === "picture"}
  <figure class="pic" style:left="{s.box.x}px" style:top="{s.box.y}px" style:width="{s.box.w}px" aria-label={t(SAMPLE_WORDS.picture)}>
    <div class="art" style:height="{s.box.h}px"></div>
    <figcaption style:height="{SAMPLE_SIZE.caption}px">{t("Sample · in memory")}</figcaption>
  </figure>
{:else if curve}
  <svg class="then" aria-hidden="true">
    <path d={curve.d} />
    <path d={curve.head} />
    <circle cx={curve.tail.x} cy={curve.tail.y} r="3.5" />
  </svg>
{/if}

<style>
  .note,
  .words,
  .pic,
  .then {
    position: absolute;
    margin: 0;
    pointer-events: none;
  }
  .note {
    box-sizing: border-box;
    padding: 14px 16px 12px;
    border-radius: var(--r-lg);
    background: var(--card);
    border: 1px solid transparent;
    box-shadow: var(--card-shadow);
    color: var(--ink);
    font-family: var(--sans);
    font-size: var(--t-base);
  }
  .note.woke {
    border-color: var(--up-next);
    box-shadow: var(--card-shadow), 0 0 0 0.5px var(--up-next);
  }
  .next-tab {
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
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    font-family: var(--serif);
    font-size: 17px;
    font-weight: 600;
    line-height: 1.25;
  }
  .pin {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #6f8fc4;
  }
  .pin.warm {
    background: var(--up-next);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 28px;
  }
  .box {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 5px;
    border: 1.5px solid var(--edge);
    display: grid;
    place-items: center;
    box-sizing: border-box;
  }
  .ticked .box {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--card);
  }
  .ticked .what {
    color: var(--soft);
    text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, var(--soft) 70%, transparent);
  }
  .words {
    color: var(--p-ink, var(--ink));
  }
  .big {
    font-family: var(--serif);
    font-size: 28px;
    font-weight: 600;
    line-height: 1.2;
    margin-bottom: 6px;
  }
  .say {
    font-family: var(--serif);
    font-style: italic;
    font-size: 17px;
    line-height: 1.35;
    color: var(--p-soft, var(--soft));
  }
  /* A still picture of late light: soft colour only. */
  .art {
    border-radius: 2px;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.18);
    background:
      radial-gradient(circle at 30% 40%, rgb(240 140 100 / 0.85), rgb(240 140 100 / 0) 26%),
      radial-gradient(circle at 51% 26%, rgb(250 214 110 / 0.9), rgb(250 214 110 / 0) 18%),
      radial-gradient(circle at 66% 54%, rgb(96 140 226 / 0.75), rgb(96 140 226 / 0) 25%),
      linear-gradient(#bed3df 0 62%, #7e6c61 62% 100%);
  }
  figcaption {
    display: flex;
    align-items: flex-end;
    font-family: var(--sans);
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--p-soft, var(--soft));
  }
  .then {
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    fill: none;
    stroke: var(--up-next);
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .then circle {
    fill: var(--card);
    stroke-width: 1.5;
  }
</style>
