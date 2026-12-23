<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A question in the page, over its writing: a file over 100 MB ("Keep a copy (240 MB)" or "Link
  // to it", D8), a computer to allow before its files open. Esc or a click beside it: neither.
  import { rise } from "../../lib/motion";

  let {
    title,
    body = "",
    yes,
    no,
    onAnswer,
  }: { title: string; body?: string; yes: string; no: string; onAnswer: (yes: boolean | null) => void } = $props();

  let card = $state<HTMLElement>();
  $effect(() => {
    card?.querySelector<HTMLButtonElement>("button.yes")?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!card?.contains(e.target as Node)) onAnswer(null);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  });
  function key(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onAnswer(null);
  }
</script>

<div class="ask" role="alertdialog" aria-modal="false" aria-label={title} tabindex="-1" bind:this={card} transition:rise onkeydown={key}>
  <p class="title">{title}</p>
  {#if body}<p class="body">{body}</p>{/if}
  <div class="acts">
    <button class="no" onclick={() => onAnswer(false)}>{no}</button>
    <button class="yes" onclick={() => onAnswer(true)}>{yes}</button>
  </div>
</div>

<style>
  .ask {
    position: absolute;
    z-index: 40;
    top: 72px;
    left: 50%;
    width: min(380px, calc(100% - 32px));
    translate: -50% 0;
    padding: var(--s5) var(--s5) var(--s4);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-xl);
    box-shadow: var(--pop-shadow);
    outline: 0;
  }
  .title {
    margin: 0;
    font-family: var(--serif);
    font-size: 19px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .body {
    margin: var(--s2) 0 0;
    font-size: var(--t-md);
    line-height: 1.5;
    color: var(--soft);
  }
  .acts {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-top: var(--s4);
  }
  button {
    height: 32px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
  }
  button:hover {
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .yes {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--card);
  }
  .yes:hover {
    border-color: var(--ink);
    opacity: 0.92;
  }
</style>
