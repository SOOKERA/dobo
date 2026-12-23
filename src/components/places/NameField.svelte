<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A board's or a folder's name, typed in place (a new one, or a rename): in the tree's row or on
  // a folder's card, in the same words and size as the name it stands for. Enter keeps it; Esc,
  // or nothing typed, takes it back (a new one: nothing made). Clicking away keeps a name that can
  // be kept. A name its folder already has is said quietly (`problem`), and the field stays.
  import { onMount } from "svelte";
  import { composing } from "../../lib/compose";

  let {
    value = "",
    placeholder,
    label,
    problem,
    onSave,
    onCancel,
    onProblem,
    describedby,
  }: {
    value?: string;
    placeholder: string;
    label: string;
    problem: (name: string) => string;
    onSave: (name: string) => Promise<boolean>;
    onCancel: () => void;
    /** What's wrong, as typed ("" when nothing is): shown by the row or the card, under it. */
    onProblem?: (words: string) => void;
    /** The id of what says the problem (read with the field). */
    describedby?: string;
  } = $props();

  let el = $state<HTMLInputElement>();
  // (Taken once: what is typed is the field's own from then on.)
  let name = $state((() => value)());
  let busy = false;
  let over = false;

  $effect(() => {
    onProblem?.(problem(name));
  });

  onMount(() => {
    // (A frame for it to be in place: growing in, or the card laid out.)
    const f = requestAnimationFrame(() => {
      el?.focus({ preventScroll: true });
      el?.select();
    });
    return () => cancelAnimationFrame(f);
  });

  async function save() {
    if (busy || over) return;
    busy = true;
    try {
      if (await onSave(name)) over = true;
    } finally {
      busy = false;
    }
  }
  function key(e: KeyboardEvent) {
    // (Its keys are its own: none goes on to the tree or the board. A character being composed
    // isn't committed by its Enter or taken back by its Esc.)
    e.stopPropagation();
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      over = true;
      onCancel();
    }
  }
  function blur() {
    if (over) return;
    // Clicking away keeps a name that can be kept; else the field goes, as it came.
    if (name.trim() && !problem(name)) void save();
    else {
      over = true;
      onCancel();
    }
  }
</script>

<input
  bind:this={el}
  bind:value={name}
  class="name-field"
  type="text"
  maxlength="80"
  spellcheck="false"
  autocomplete="off"
  {placeholder}
  aria-label={label}
  aria-invalid={!!problem(name)}
  aria-describedby={problem(name) ? describedby : undefined}
  onkeydown={key}
  onblur={blur}
  onpointerdown={(e) => e.stopPropagation()}
  onclick={(e) => e.stopPropagation()}
  ondblclick={(e) => e.stopPropagation()}
/>

<style>
  .name-field {
    flex: 1;
    min-width: 0;
    width: 100%;
    height: 24px;
    /* (Its words where the name's are; its edge 5 px off the icon.) */
    margin: 0 0 0 -3px;
    padding: 0 4px 0 2px;
    border: 1px solid color-mix(in srgb, var(--ink) 18%, var(--line));
    border-radius: 6px;
    background: var(--card);
    color: var(--ink);
    font: inherit;
    outline: none;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus-ring) 35%, transparent);
  }
  .name-field[aria-invalid="true"] {
    border-color: color-mix(in srgb, var(--late-ink) 55%, var(--line));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--late-ink) 14%, transparent);
  }
  .name-field::placeholder {
    color: var(--muted);
  }
</style>
