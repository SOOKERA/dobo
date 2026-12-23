<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A choice detail's list, under its field (CellEdit): its choices as they show everywhere, the one there
  // now marked, one to make of what is typed, and nothing at all. The keyboard stays in the field, which
  // moves `at`; the pointer moves it too, and a click takes it.
  import { tick } from "svelte";
  import Icon from "../Icon.svelte";
  import type { PickLine } from "../../lib/cellWriting";
  import { t } from "../../lib/i18n.svelte";

  let {
    id,
    label,
    lines,
    at,
    now,
    onAt,
    onTake,
  }: {
    id: string;
    label: string;
    lines: readonly PickLine[];
    at: number;
    /** The choice there now. */
    now: string | null;
    onAt: (i: number) => void;
    onTake: (line: PickLine) => void;
  } = $props();

  let el = $state<HTMLElement>();
  $effect(() => {
    void at;
    void tick().then(() => el?.querySelector(".opt.on")?.scrollIntoView({ block: "nearest" }));
  });
</script>

<div class="list" {id} role="listbox" aria-label={label} bind:this={el}>
  {#each lines as l, i ("pick" in l ? l.pick.id : "make" in l ? "make" : "empty")}
    <!-- svelte-ignore a11y_click_events_have_key_events (the field has the keys) -->
    <div class="opt" class:on={i === at} id="{id}-{i}" role="option" tabindex="-1" aria-selected={i === at} onpointermove={() => i !== at && onAt(i)} onclick={() => onTake(l)}>
      {#if "pick" in l}
        <span class="dc-choice" data-colour={l.pick.colour}>{l.pick.name}</span>
        {#if l.pick.id === now}<span class="now"><Icon name="check" size={14} stroke={2.2} /></span>{/if}
      {:else if "make" in l}
        <span class="plus" aria-hidden="true"><Icon name="plus" size={14} stroke={1.9} /></span><span class="words">{t("Make “{name}”", { name: l.make })}</span>
      {:else}<span class="words quiet">{t("Leave it empty")}</span>{/if}
    </div>
  {:else}
    <p class="none">{t("No choices yet: type the first one.")}</p>
  {/each}
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .opt {
    flex: none;
    display: flex;
    align-items: center;
    height: 34px;
    padding: 0 8px;
    border-radius: var(--r-md);
    font-size: var(--t-md);
    color: var(--ink);
    cursor: pointer;
  }
  .opt.on {
    background: var(--hover);
  }
  .opt.on :global(.dc-choice) {
    background: color-mix(in srgb, var(--chip) 60%, var(--edge));
  }
  .now {
    display: grid;
    margin-left: auto;
    padding-left: 10px;
    color: var(--accent);
  }
  .plus {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    margin-right: 8px;
    color: var(--muted);
  }
  .words {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .words.quiet {
    padding-left: 2px;
    color: var(--muted);
  }
  .none {
    margin: 8px 10px;
    font-size: var(--t-md);
    color: var(--muted);
  }
</style>
