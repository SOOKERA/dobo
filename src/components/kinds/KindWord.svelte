<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What a note is, in a word, before "2 to do" on its card (4-symbol): "Client · ". Pointed at, clicked or
  // tapped, it opens the thing's card (`kindsUi.card`). On a board only the word shows, never the details.
  // As it comes, the words after it glide to make its room, and back.
  import { cubicOut } from "svelte/easing";
  import { reduced } from "../../lib/motion";
  import { cardOpenFor, wordCard } from "../../lib/kindWords.svelte";
  import { t } from "../../lib/i18n.svelte";
  import type { ThingKind } from "../../lib/types";

  let {
    note,
    kind,
    alone = false,
  }: {
    note: number;
    kind: ThingKind;
    /** Nothing follows it on its line: no "·" after it. */
    alone?: boolean;
  } = $props();

  function room(node: HTMLElement) {
    if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
    const w = parseFloat(getComputedStyle(node).width) || node.offsetWidth;
    return { duration: 220, easing: cubicOut, css: (t: number) => `display:inline-block;overflow:hidden;white-space:nowrap;vertical-align:bottom;width:${(w * t).toFixed(2)}px;opacity:${Math.max(0, (t - 0.65) / 0.35).toFixed(3)}` };
  }
</script>

<span class="of" transition:room
  ><span class="word" class:open={cardOpenFor({ note })} role="button" tabindex="0" aria-haspopup="dialog" aria-expanded={cardOpenFor({ note })} aria-label={t("What it is: {name}", { name: kind.name })} use:wordCard={{ of: { note }, hover: true }}>{kind.name}</span
  >{#if !alone}<span class="apart">&nbsp;·&#32;</span>{/if}</span
>

<style>
  /* (As wide as its words whatever is asked of it: the glide measures it.) */
  .of {
    display: inline-block;
    white-space: pre;
  }
  .word {
    cursor: pointer;
    text-decoration: underline dotted 1px;
    text-decoration-color: color-mix(in srgb, var(--muted) 70%, transparent);
    text-underline-offset: 3px;
    border-radius: 3px;
  }
  .word:hover,
  .word.open {
    color: var(--ink);
    text-decoration-style: solid;
    text-decoration-color: currentColor;
  }
</style>
