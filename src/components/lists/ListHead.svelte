<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A list's head (5-table, 6-project): its name, how many ("8 in all"; a board's: `BoardSays`), then Sort,
  // Filter and Table | Cards, none of them when it is short or only to read. Its name is pressed, or Enter on it,
  // to write it; where it has none (its page says it, or nobody gave one), the place for one shows where one points.
  import { tick } from "svelte";
  import Icon from "../Icon.svelte";
  import Sort from "./Sort.svelte";
  import Filter from "./Filter.svelte";
  import Filtered from "./Filtered.svelte";
  import BoardSays from "./BoardSays.svelte";
  import { composing } from "../../lib/compose";
  import { holdKeys } from "../../lib/holdKeys";
  import { focusSelect } from "../../lib/modal";
  import { t } from "../../lib/i18n.svelte";
  import { counted } from "../../lib/listFoot";
  import { leftByHand } from "./keyboard";
  import type { ListParts, ListRoom } from "./listParts";

  let { room, title, ...parts }: ListParts & { room: ListRoom; /** Its name, or that of what it gathers where its page doesn't say it ("": the page does). */ title: string } = $props();

  let all = $derived(parts.data.lines.filter((l) => parts.list.archived || !l.note.archived).length);
  let brief = $derived(room.width > 0 && room.width < 520);
  let writing = $state(false);
  let name = $state("");
  let can = $derived(!parts.readOnly && !room.short && !parts.data.gone);
  /** It had none as the writing began: written where "Name of the list" stood. */
  let first = $state(false);
  let button = $state<HTMLElement>();
  function start() {
    name = title;
    first = !title;
    writing = true;
  }
  function end(keep: boolean) {
    if (!writing) return;
    writing = false;
    if (keep && name.trim() !== title) parts.set({ name: name.trim() });
  }
  function keys(e: KeyboardEvent) {
    e.stopPropagation();
    if (composing(e)) return;
    // (Kept, and the keyboard goes on.)
    if (e.key === "Tab") return end(true);
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    end(e.key === "Enter");
    void tick().then(() => button?.focus({ preventScroll: true }));
  }
</script>

<div class="list-head" class:short={room.short}>
  {#if writing}
    <input class="title" class:first placeholder={t("Name of the list")} use:holdKeys={() => writing} bind:value={name} use:focusSelect maxlength="120" autocomplete="off" spellcheck="false" aria-label={t("Name of the list")} onkeydown={keys} onblur={(e) => leftByHand(e) && end(true)} />
  {:else if title}
    <div class="title" class:can role="heading" aria-level="3">{#if can}<button class="name" bind:this={button} data-tip={title} data-tip-cut onclick={start}>{title}</button>{:else}{title}{/if}</div>
  {/if}
  {#if parts.data.board}<BoardSays {...parts} {room} />
  {:else if parts.data.ready && !parts.data.gone}<p class="many" aria-live="polite">{parts.lines.length === all ? t("{n} in all", { n: counted(all) }) : t("{a} of {b}", { a: counted(parts.lines.length), b: counted(all) })}</p>{/if}
  {#if can && !title && !writing}<button class="name none" bind:this={button} onclick={start}>{t("Name of the list")}</button>{/if}
  {#if !room.short && !parts.readOnly && !parts.data.gone}
    <div class="tools">
      <Sort {...parts} {brief} />
      <Filter {...parts} {brief} />
      {#if parts.data.kind}
        <div class="view" role="radiogroup" aria-label={t("Shown as")}>
          {#each ["table", "cards"] as const as v (v)}
            {@const on = parts.list.view === v}
            {@const says = v === "table" ? t("Table") : t("Cards")}
            <button
              role="radio"
              aria-checked={on}
              aria-label={says}
              data-tip={brief ? says : undefined}
              tabindex={on ? 0 : -1}
              class:on
              onclick={() => !on && parts.set({ view: v })}
              onkeydown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                e.stopPropagation();
                const to = e.currentTarget.parentElement?.querySelector<HTMLElement>('[aria-checked="false"]');
                parts.set({ view: v === "table" ? "cards" : "table" });
                to?.focus({ preventScroll: true });
              }}
              >{#if v === "table"}<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M9.5 9.5v10" /></svg>{:else}<Icon name="grid" size={15} stroke={1.8} />{/if}{#if !brief}<span>{says}</span>{/if}</button
            >
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>
<Filtered {...parts} {room} />

<style>
  .list-head {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 32px;
    margin-bottom: 8px;
  }
  .list-head.short {
    min-height: 28px;
    margin-bottom: 4px;
  }
  /* (Its name gives way last, once what is said beside it and the words of "Sort" have.) */
  .title {
    flex: 0 0.01 auto;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 600 21px/32px var(--serif);
    letter-spacing: -0.005em;
    color: var(--ink);
    outline: 0;
  }
  .short .title {
    font-size: 19px;
    line-height: 28px;
  }
  /* (Its name cuts itself short, with room for its ring round it; its words stay on the page's line.) */
  .title.can {
    overflow: visible;
  }
  .name {
    display: block;
    box-sizing: border-box;
    max-width: calc(100% + 10px);
    margin: 0 -5px;
    padding: 0 5px;
    overflow: hidden;
    border: 0;
    border-radius: var(--r-sm);
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: text;
  }
  .name:focus-visible {
    outline-offset: 0;
  }
  /* (No name: its place, after how many, until it is pointed at or reached by Tab.) */
  .name.none {
    flex: 0 1 auto;
    min-width: 0;
    margin: 0;
    padding: 4px 6px;
    color: var(--muted);
    font: 400 var(--t-md) / 20px var(--sans);
    opacity: 0;
    transition: opacity 0.12s;
  }
  :global(.list:hover) .name.none,
  .name.none:focus-visible {
    opacity: 1;
  }
  .name.none:hover {
    color: var(--ink);
  }
  input.title.first {
    order: 1;
    margin-left: 6px;
  }
  input.title.first ~ .tools {
    order: 2;
  }
  input.title {
    flex: 1 1 auto;
    border-radius: var(--r-sm);
    box-shadow: 0 0 0 4px var(--hover);
  }
  .many {
    flex: none;
    margin: 0;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .title + .many {
    padding-top: 3px;
  }
  /* (Short of room, the words of "Sort" give way before the list's name: « Classé par : Prochai… ».) */
  .tools {
    flex: 0 10 auto;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
  }
  /* (N3's Filter is the same button.) */
  .tools > :global(.list-tool) {
    flex: none;
    display: flex;
    align-items: center;
    gap: 7px;
    box-sizing: border-box;
    height: 32px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: 500 var(--t-md) / 1 var(--sans);
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.12s;
  }
  .tools > :global(.list-tool.brief) {
    justify-content: center;
    width: 32px;
    padding: 0;
  }
  .tools > :global(:is(.list-tool:hover, .list-tool.open)) {
    background: color-mix(in srgb, var(--ink) 5%, var(--card));
  }
  .tools :global(svg) {
    flex: none;
    color: var(--icon);
  }
  .tools > :global(.list-tool:first-child) {
    flex: 0 1 auto;
    min-width: 0;
  }
  .tools > :global(.list-tool span) {
    min-width: 0;
    max-width: 180px;
    overflow: hidden;
    line-height: 18px;
    text-overflow: ellipsis;
  }
  .view {
    display: flex;
    box-sizing: border-box;
    height: 32px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .view button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-width: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--soft);
    font: 500 var(--t-md) / 1 var(--sans);
    cursor: pointer;
    transition: background-color 0.16s, color 0.16s, box-shadow 0.16s;
  }
  .view button.on {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 1px 2px rgba(60, 50, 30, 0.12);
  }
  @media (prefers-reduced-motion: reduce) {
    .name.none,
    .view button {
      transition: none;
    }
  }
</style>
