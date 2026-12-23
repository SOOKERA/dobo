<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "+ Add a task" under a page's tasks, "+ Add an idea" in its ideas: a quiet row that becomes a
  // field. Enter adds the line (a time, a repeat, a "!" deadline read as in the entry line),
  // Shift+Enter makes it the other kind; it stays open for the next one. Esc or a click away
  // closes it, and what was typed is added, never lost.
  import { tick } from "svelte";
  import Icon from "../Icon.svelte";
  import { composing } from "../../lib/compose";
  import { t } from "../../lib/i18n.svelte";
  import type { Kind } from "../../lib/types";

  let { add: put, kind, open = $bindable(false) }: { add: (text: string, kind: Kind) => Promise<unknown>; kind: Kind; open?: boolean } = $props();

  let draft = $state("");
  let field = $state<HTMLInputElement>();
  let row = $state<HTMLButtonElement>();
  let label = $derived(kind === "task" ? t("Add a task") : t("Add an idea"));
  $effect(() => {
    if (open) field?.focus({ preventScroll: false });
  });
  async function add(as: Kind) {
    const text = draft.trim();
    draft = "";
    if (text) await put(text, as);
  }
  function key(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void add(e.shiftKey ? (kind === "task" ? "idea" : "task") : kind);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      void add(kind);
      open = false;
      // (The keyboard back on "+ Add a task", never dropped to nowhere. Audit F13.)
      void tick().then(() => row?.focus({ preventScroll: true }));
    }
  }
</script>

<div class="add {kind}">
  {#if open}
    <span class="mark" aria-hidden="true"><Icon name="plus" size={14} stroke={2} /></span>
    <input class="field" bind:this={field} bind:value={draft} placeholder={label} aria-label={label} onkeydown={key} onblur={() => (void add(kind), (open = false))} />
  {:else}
    <button class="row" bind:this={row} onclick={() => (open = true)}><span class="mark" aria-hidden="true"><Icon name="plus" size={14} stroke={2} /></span>{label}</button>
  {/if}
</div>

<style>
  .add {
    display: flex;
    align-items: center;
    min-height: 30px;
  }
  .row,
  .field {
    flex: 1;
    min-width: 0;
    height: 30px;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-md);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0;
    color: var(--muted);
    text-align: left;
    cursor: pointer;
  }
  .row:hover {
    color: var(--ink);
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
  }
  .add:has(.field) .mark {
    margin-right: 10px;
    color: var(--muted);
  }
  .field {
    padding: 0;
    outline: 0;
    color: var(--ink);
  }
  .field::placeholder {
    color: var(--muted);
  }
  .idea .row,
  .idea .field {
    color: var(--idea-ink, var(--soft));
  }
  .idea .row {
    opacity: 0.8;
  }
  .idea .row:hover {
    opacity: 1;
  }
</style>
