<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A zone in a float (W8), in world px in a layer the float scales: a piece of the wall's paper,
  // the zone's tint and its name (WallZone's), the zones, pictures and words inside it as the Wall
  // draws them, and its notes as small read-only cards (their colour, title and first lines,
  // ticked or not; a simpler form than the Wall's: feed.ts). Always the same order as the Wall:
  // zones, then pictures, words and cards by their place in the stack.
  import Icon from "../components/Icon.svelte";
  import FloatPicture from "./FloatPicture.svelte";
  import { t } from "../lib/i18n.svelte";
  import { softSwatches } from "../lib/palette";
  import { WORDS_AUTO_MAX, wordsFont, wordsStyle } from "../lib/wallLoose";
  import type { LadderApi } from "../lib/thumbs.svelte";
  import type { FloatZone } from "./feed";

  let {
    zone,
    zoom,
    api,
    dark,
  }: {
    zone: FloatZone;
    zoom: number;
    api: LadderApi & { fileSrc(path: string): string };
    dark: boolean;
  } = $props();

  const swatch = (c: string) => softSwatches.find((s) => s.key === c) ?? softSwatches[0];
  /** The pictures, words and cards in one stack, by their place in it (the Wall's order). */
  let stack = $derived(
    [
      ...zone.pictures.map((p) => ({ k: "pic" as const, z: p.z, p })),
      ...zone.words.map((w) => ({ k: "words" as const, z: w.z, w })),
      ...zone.cards.map((c) => ({ k: "card" as const, z: c.z, c })),
    ].sort((a, b) => a.z - b.z),
  );
</script>

<div class="zone" class:dark style:width="{zone.w}px" style:height="{zone.h}px" style:--zt={swatch(zone.colour).light.bg} style:--zd={swatch(zone.colour).light.dot} style:--inv={1 / Math.max(0.01, zoom)}>
  <div class="tint"></div>
  {#each zone.zones as z (z.id)}
    <div class="inner" style:transform="translate({z.x}px, {z.y}px)" style:width="{z.w}px" style:height="{z.h}px" style:--zt={swatch(z.colour).light.bg} style:--zd={swatch(z.colour).light.dot}>
      {#if z.text}<span class="name">{z.text}</span>{/if}
    </div>
  {/each}
  <div class="zn">
    <span class="name" class:empty={!zone.text}>{zone.text || t("Zone")}</span>
  </div>
  {#each stack as s (s.k === "card" ? `c${s.c.id}` : s.k === "pic" ? s.p.id : s.w.id)}
    {#if s.k === "pic"}
      <FloatPicture pic={s.p} {zoom} {api} />
    {:else if s.k === "words"}
      {@const st = wordsStyle(s.w.style)}
      {@const font = wordsFont(st)}
      <div class="words k-{st.kind}" class:auto={!(s.w.w > 0)} style:transform="translate({s.w.x}px, {s.w.y}px)" style:width={s.w.w > 0 ? `${s.w.w}px` : null} style:--auto-max="{WORDS_AUTO_MAX}px" style:font-size="{font.px}px" style:line-height={font.line}>
        {s.w.text}
      </div>
    {:else}
      {@const c = s.c}
      {@const tone = dark ? c.tone.dark : c.tone.light}
      {@const gl = (dark ? c.ground?.dark : c.ground?.light) ?? null}
      <!-- (Its card colour, as on the Wall: its --card, its ideas a slip of it in its ink.) -->
      <article class="card" style:transform="translate({c.x}px, {c.y}px)" style:width="{c.w}px" style:--card={gl?.ground} style:--tint={gl?.ideas ?? tone.bg} style:--idea-ink={gl?.ink ?? tone.ink}>
        <header><span class="dot" style:background={tone.dot}></span><h3>{c.title}</h3></header>
        {#if c.lines.length}
          <ul>
            {#each c.lines as l, i (i)}
              {#if l.kind === "idea"}
                <li class="idea">{l.text}</li>
              {:else}
                <li class="task" class:done={l.done}><span class="box">{#if l.done}<Icon name="check" size={10} stroke={3.4} />{/if}</span><span class="text">{l.text}</span></li>
              {/if}
            {/each}
          </ul>
        {/if}
        {#if c.more}<p class="more">+{c.more}</p>{/if}
      </article>
    {/if}
  {/each}
</div>

<style>
  /* A piece of the wall: its paper under the zone's tint (on the Wall the tint is over the
     board's paper; here over the other apps, so the paper comes with it). */
  .zone {
    position: absolute;
    left: 0;
    top: 0;
    border-radius: 16px;
    background: var(--ground);
    overflow: hidden;
    /* (Held inside the window's 10 px margin: never cut by its edge.) */
    box-shadow:
      0 calc(2px * var(--inv, 1)) calc(7px * var(--inv, 1)) rgba(20, 16, 10, 0.22),
      0 calc(1px * var(--inv, 1)) calc(2px * var(--inv, 1)) rgba(20, 16, 10, 0.14);
  }
  .tint {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--zt) 55%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--zd) 22%, transparent);
  }
  .zone.dark .tint {
    background: color-mix(in srgb, var(--zd) 10%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--zd) 24%, transparent);
  }
  .inner {
    position: absolute;
    left: 0;
    top: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--zt) 55%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--zd) 22%, transparent);
  }
  .zone.dark .inner {
    background: color-mix(in srgb, var(--zd) 10%, transparent);
  }
  .inner .name {
    position: absolute;
    left: 18px;
    top: 13px;
  }
  /* Its name line, as the Wall's (WallZone `.zn`). */
  .zn {
    position: absolute;
    left: 0;
    top: 0;
    max-width: 100%;
    padding: 13px 18px 8px;
  }
  .name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--serif);
    font-size: 19px;
    font-weight: 560;
    line-height: 1.25;
    color: var(--ink);
  }
  .name.empty {
    font-weight: 450;
    font-style: italic;
    color: var(--muted);
  }
  .words {
    position: absolute;
    left: 0;
    top: 0;
    font-family: var(--serif);
    color: var(--ink);
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }
  .words.auto {
    width: max-content;
    max-width: var(--auto-max);
  }
  .k-heading {
    font-weight: 520;
    letter-spacing: -0.01em;
  }
  .k-note {
    font-style: italic;
    color: var(--soft);
  }
  .k-plain {
    font-family: var(--sans);
    color: var(--soft);
  }
  /* A note, read-only: the card's paper, its colour dot, its title, its first lines. */
  .card {
    position: absolute;
    left: 0;
    top: 0;
    padding: 14px 16px 12px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
    font-size: var(--t-base);
    line-height: 1.4;
  }
  header {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  h3 {
    min-width: 0;
    margin: 0;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.005em;
    overflow-wrap: break-word;
  }
  ul {
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 7px;
  }
  .task {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    color: var(--ink);
  }
  .box {
    flex: none;
    width: 16px;
    height: 16px;
    margin-top: 2px;
    border: 1.5px solid var(--box);
    border-radius: 4px;
    display: grid;
    place-items: center;
    color: var(--card);
  }
  .task.done .box {
    background: var(--done-box);
    border-color: var(--done-box);
  }
  .task.done .text {
    color: var(--done-ink);
    text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, var(--done-ink) 55%, transparent);
  }
  .text {
    min-width: 0;
    overflow-wrap: break-word;
  }
  .idea {
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--tint);
    color: var(--idea-ink);
    font-family: var(--serif);
    font-style: italic;
  }
  .more {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: var(--t-sm);
  }
</style>
