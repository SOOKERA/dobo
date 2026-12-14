<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The look of a Wall's words or zone, picked: words' kind (each named in its own letters:
  // Heading in the serif, Aside in its italic, Plain in the sans) and size (A A A, as the note
  // sizes); a zone's colour among the nine of the notes. In the bar over words or a zone being
  // typed in (WallView), and at the top of their menu (WallThingMenu). A press here never takes the
  // keyboard from the words being typed.
  import { look } from "../../lib/look.svelte";
  import { softSwatches } from "../../lib/palette";
  import { t, tMaybe, type Key } from "../../lib/i18n.svelte";
  import { WORDS_KINDS, WORDS_SIZES, ZONE_COLOURS, wordsStyle, zoneColour, type WordsKind, type WordsSize } from "../../lib/wallLoose";

  let {
    kind,
    style,
    onStyle,
    bar = false,
  }: {
    kind: "words" | "zone";
    style: Record<string, unknown>;
    /** The style picked (the row's whole style, the rest of it kept). */
    onStyle: (style: Record<string, unknown>) => void;
    /** In the bar over what is typed (one line, smaller). */
    bar?: boolean;
  } = $props();

  const KINDS: Record<WordsKind, Key> = { heading: "Heading", note: "Aside", plain: "Plain (words)" };
  const SIZES: Record<WordsSize, Key> = { S: "Small (words)", M: "Medium (words)", L: "Large (words)" };
  let w = $derived(wordsStyle(style));
  let colour = $derived(zoneColour(style));
  let swatches = $derived(ZONE_COLOURS.map((c) => softSwatches.find((s) => s.key === c)!));
  const keep = (e: PointerEvent) => e.preventDefault();
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (a press keeps the keyboard where it is) -->
<div class="look" class:bar onpointerdown={keep}>
  {#if kind === "words"}
    <div class="seg kinds" role="radiogroup" aria-label={t("Kind of words")}>
      {#each WORDS_KINDS as k (k)}
        <button role="radio" class="k-{k}" class:on={w.kind === k} aria-checked={w.kind === k} onclick={() => onStyle({ ...style, kind: k })}>{t(KINDS[k])}</button>
      {/each}
    </div>
    <div class="row">
      {#if !bar}<span class="label" aria-hidden="true">{t("Size")}</span>{/if}
      <div class="seg sizes" role="radiogroup" aria-label={t("Size")}>
        {#each WORDS_SIZES as s, i (s)}
          <button role="radio" class="s{i}" class:on={w.size === s} aria-checked={w.size === s} aria-label={t(SIZES[s])} data-tip={t(SIZES[s])} onclick={() => onStyle({ ...style, size: s })}>A</button>
        {/each}
      </div>
    </div>
  {:else}
    {#if !bar}
      <div class="row">
        <span class="label" aria-hidden="true">{t("Colour")}</span>
        <span class="picked">{tMaybe(colour)}</span>
      </div>
    {/if}
    <div class="dots" role="radiogroup" aria-label={t("Colour")}>
      {#each swatches as s (s.key)}
        {@const tone = look.dark ? s.dark : s.light}
        <button role="radio" class="dot" class:on={colour === s.key} aria-checked={colour === s.key} aria-label={tMaybe(s.name)} data-tip={tMaybe(s.name)} onclick={() => onStyle({ ...style, colour: s.key })}>
          <span class="disc" style:background={tone.bg}><span style:background={s.light.dot}></span></span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .look {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .look.bar {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }
  /* (A row as the note menu's: its name at the left, its choice at the right.) */
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 30px;
    padding-left: 2px;
  }
  .bar .row {
    display: contents;
  }
  .label {
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
  }
  .picked {
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-base);
    color: var(--muted);
  }
  .seg {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .seg button {
    flex: 1;
    height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.15s var(--ease-out),
      color 0.15s var(--ease-out);
  }
  .seg button:hover:not(.on) {
    color: var(--ink);
  }
  .seg button.on {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  /* (Each kind named in its own letters.) */
  .k-heading {
    font-family: var(--serif);
    font-size: 15px;
    font-weight: 600;
  }
  .k-note {
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
  }
  .k-plain {
    font-size: var(--t-sm);
    font-weight: 500;
  }
  /* (A A A, as the note sizes: the letter grows.) */
  .sizes button {
    flex: none;
    width: 32px;
    padding: 0;
    font-family: var(--serif);
    font-weight: 600;
    line-height: 1;
  }
  .sizes .s0 {
    font-size: 12px;
  }
  .sizes .s1 {
    font-size: 15px;
  }
  .sizes .s2 {
    font-size: 19px;
  }
  .bar .seg button {
    height: 26px;
  }
  .bar .kinds button {
    padding: 0 9px;
  }
  .bar .sizes button {
    width: 28px;
  }
  .dots {
    display: grid;
    grid-template-columns: repeat(9, minmax(0, 1fr));
    gap: 2px;
    justify-items: center;
  }
  .bar .dots {
    display: flex;
    gap: 0;
  }
  .dot {
    width: 28px;
    height: 28px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
      border-color 0.15s,
      transform 0.15s var(--ease-out);
  }
  .dot:hover {
    transform: scale(1.08);
  }
  .dot.on {
    border-color: var(--ink);
  }
  .disc {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
    display: grid;
    place-items: center;
  }
  .disc span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
</style>
