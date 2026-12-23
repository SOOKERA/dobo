<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  export interface MenuLine {
    label: string;
    act: () => void;
    /** Chosen now (one of several, or on). Left out: a line that only does something. */
    on?: boolean;
    /** On or off by itself: the menu stays open. */
    stay?: boolean;
    /** Drawn apart from the lines above it. */
    apart?: boolean;
  }
</script>

<script lang="ts">
  // A small menu of a list's (Sort, a column's, its total, which columns show): under what opened it, over
  // everything (lib/overField.ts), so a table that scrolls never cuts it. ↑ ↓ Home End, or the first letter
  // of a line; Enter takes it; Esc, Tab or a press elsewhere closes it, the keyboard back where it was.
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { composing } from "../../lib/compose";
  import { pushLayer } from "../../lib/layers";
  import { pop } from "../../lib/motion";
  import { overField } from "../../lib/overField";
  import { isOff, quietOut } from "../../lib/shield";

  let { by, label, lines, onClose }: { by: HTMLElement; label: string; lines: readonly MenuLine[]; /** `byKey`: the keyboard goes back to what opened it. */ onClose: (byKey: boolean) => void } = $props();

  let el = $state<HTMLElement>();
  const items = () => [...(el?.querySelectorAll<HTMLElement>("button") ?? [])];
  let marks = $derived(lines.some((l) => l.on !== undefined));

  $effect(() => pushLayer(() => untrack(() => onClose(false))));
  $effect(() => {
    untrack(() => (el?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items()[0])?.focus({ preventScroll: true }));
    // (What opened it closes it by its own click. On its way out, nothing more: the press may be on
    // another list's menu, open since, and what opened this one may be gone.)
    const from = untrack(() => by);
    const away = (e: PointerEvent) => !isOff(el) && !el?.contains(e.target as Node) && !from.contains(e.target as Node) && onClose(false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  });
  function take(l: MenuLine) {
    if (!l.stay) onClose(true);
    l.act();
  }
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    const go = (to: number) => all[(to + all.length) % all.length]?.focus();
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i < 0 ? -1 : i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(-1);
    else if (e.key === "Escape" || e.key === "Tab") onClose(true);
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      const next = [...all.slice(i + 1), ...all.slice(0, i + 1)].find((b) => b.textContent?.trim().toLowerCase().startsWith(k));
      next?.focus();
    } else return;
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="list-menu" role="menu" tabindex="-1" aria-label={label} bind:this={el} use:overField={{ by, fit: lines.length }} transition:pop={{ duration: 160 }} use:quietOut onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  {#each lines as l, i (i)}
    {#if l.apart}<hr />{/if}
    <button role={l.on === undefined ? "menuitem" : l.stay ? "menuitemcheckbox" : "menuitemradio"} aria-checked={l.on} tabindex="-1" onclick={() => take(l)} onpointermove={(e) => e.currentTarget !== document.activeElement && e.currentTarget.focus({ preventScroll: true })}>
      <span class="says" class:on={l.on && !l.stay}>{l.label}</span>
      {#if marks}<span class="mark">{#if l.on}<Icon name="check" size={14} stroke={2.2} />{/if}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .list-menu {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    width: max-content;
    min-width: 168px;
    max-width: 300px;
    margin: 0;
    padding: 6px;
    border: 0;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
    color: var(--ink);
    font: 400 var(--t-md) / 1.4 var(--sans);
    text-align: left;
    overflow: hidden auto;
    scrollbar-width: thin;
    outline: 0;
  }
  .list-menu:popover-open {
    max-height: min(380px, var(--room));
  }
  button {
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    width: 100%;
    height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  button:focus {
    background: var(--hover);
    outline: 0;
  }
  .says {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says.on {
    font-weight: 600;
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 14px;
    margin-right: -2px;
    color: var(--muted);
  }
  hr {
    height: 1px;
    margin: 6px -6px;
    border: 0;
    background: var(--line);
  }
</style>
