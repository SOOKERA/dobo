<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A link detail being written in (CellEdit): what it names, each taken off by its ×, and "Add", over
  // "Link to…"'s own list (links.picker), which offers the things of its kind and makes one of a name that
  // finds nothing. One only (a Project's Client): that list at once, and done once it closes. The
  // keyboard: ← → from one to the next, Delete takes it off, Enter adds; Esc, Tab, a click away: done.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { linkAskFor, linkedGone, linksMany, makeLinked, setLinks, type Left } from "../../lib/cellWriting";
  import { signHtml } from "../../lib/cellHtml";
  import { links, thingLook, type LinkAsk } from "../../lib/links.svelte";
  import { overField } from "../../lib/overField";
  import { pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Cell, Ref, ThingField } from "../../lib/types";

  let { of, field, cell, first = null, onLeave }: { of: Ref; field: ThingField; cell: Cell | null | undefined; /** The letter that opened it: what "Link to…" looks for first. */ first?: string | null; onLeave: (how: Left, value?: Cell | null) => void } = $props();

  /** The cell it was opened on: what is picked goes there, whatever is asked of this one since. */
  const mineIs = untrack(() => ({ of, field: field.id, leave: onLeave }));
  // (Its kind removed: nothing to add, what it names can be taken off, one by one.)
  const still = untrack(() => linkedGone(field));
  const many = still || untrack(() => linksMany(field));
  let named = $derived(Array.isArray(cell) ? cell : []);
  /** As it was left, until its details have come back. */
  let kept = $state.raw<string[] | null>(null);
  $effect.pre(() => {
    void cell;
    kept = null;
  });
  let here = $derived((kept ?? named).filter((a) => thingLook(a)));
  let box = $state<HTMLElement>();
  let pane = $state<HTMLElement>();
  let mine = $state.raw<LinkAsk | null>(null);
  let done = false;

  function leave(how: Left) {
    if (done) return;
    done = true;
    if (links.picker === mine) links.picker = null;
    mineIs.leave(how, kept ?? undefined);
  }
  function keep(next: string[]) {
    if (!done) kept = next;
    void setLinks(mineIs.of, mineIs.field, next).then((ok) => ok || (kept = null));
  }
  // (Nothing named, and nothing to add: it isn't written in.)
  if (still && untrack(() => !here.length)) queueMicrotask(() => leave("esc"));
  function add(typed?: string) {
    const el = many ? pane : box;
    if (!el || still) return;
    const r = el.getBoundingClientRect();
    const ask = linkAskFor(mineIs.of, field, {
      at: { x: r.left, y: r.bottom + 4 },
      now: many ? null : (here[0] ?? null),
      typed,
      not: many ? here : [],
      pick: (address) => keep(address == null ? [] : many ? [...here, address] : [address]),
    });
    links.picker = mine = ask;
  }
  // (Its list closed: one only, done; several, the keyboard is back here.)
  $effect(() => {
    if (!mine || links.picker === mine) return;
    untrack(() => {
      mine = null;
      if (!many) leave("esc");
    });
  });
  $effect(() => {
    untrack(() => {
      (many ? pane : box)?.focus({ preventScroll: true });
      if (!many || !here.length || first) add(first ?? undefined);
    });
    return () => {
      if (mine && links.picker === mine) links.picker = null;
    };
  });

  async function off(address: string) {
    const i = here.indexOf(address);
    keep(here.filter((a) => a !== address));
    await tick();
    const all = pane?.querySelectorAll<HTMLElement>("button");
    if (still && !here.length) return leave("esc");
    all?.[Math.min(i, all.length - 1)]?.focus({ preventScroll: true });
  }
  function keys(e: KeyboardEvent) {
    const on = document.activeElement as HTMLElement | null;
    const all = [...(pane?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = all.indexOf(on!);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") all.at((i + (e.key === "ArrowRight" ? 1 : i < 0 ? 0 : -1) + all.length) % all.length)?.focus({ preventScroll: true });
    else if (e.key === "Delete" || e.key === "Backspace") on?.dataset.off && void off(on.dataset.off);
    else if (e.key === "Enter" && i < 0) add();
    else if (e.key === "Escape") leave("esc");
    else if (e.key === "Tab") leave(e.shiftKey ? "back-tab" : "tab");
    else {
      if (e.key !== "Enter" && e.key !== " ") e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  function out(e: FocusEvent) {
    const to = e.relatedTarget as Node | null;
    // (The list it opened takes the keyboard meanwhile.)
    if (mine || (to && box?.contains(to)) || !document.hasFocus()) return;
    setTimeout(() => !mine && !box?.contains(document.activeElement) && leave("away"));
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<span class="things" bind:this={box} tabindex="-1" class:still={!many} onfocusout={many ? out : undefined}>
  {#if many}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="pane" role="group" aria-label={field.name} tabindex="-1" bind:this={pane} use:overField={{ by: box, cover: true, fit: here }} transition:pop={{ y: 0, scale: 0.99, duration: 130 }} onkeydown={keys}>
      {#each here as a (a)}
        {@const is = thingLook(a)!}
        <span class="one"><span class="in">{@html signHtml(is)}<span class="dc-t">{is.name}</span></span><button data-off={a} aria-label={t("Take “{name}” off", { name: is.name })} onclick={() => off(a)}><Icon name="close" size={11} stroke={2.2} /></button></span>
      {/each}
      {#if !still}<button class="add" onclick={() => add()}><Icon name="plus" size={13} stroke={2} />{t("Add")}</button>{/if}
    </div>
  {:else if here.length}
    {@const is = thingLook(here[0])!}
    <span class="dc-thing">{@html signHtml(is)}<span class="dc-t">{is.name}</span></span>
  {/if}
</span>

<style>
  .things {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    padding: 0 7.5px;
    border: 1.5px solid transparent;
    border-radius: var(--r-sm);
    outline: 0;
  }
  .things.still {
    border-color: var(--focus-ring);
    background: var(--card);
  }
  .pane {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    max-width: min(420px, calc(100vw - 16px));
    margin: 0;
    padding: 1px 7.5px;
    border: 1.5px solid var(--focus-ring);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font: 400 var(--t-md) var(--sans);
    outline: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1px 6px;
    max-height: var(--room);
    overflow-y: auto;
  }
  .one {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    height: 24px;
    border-radius: 6px;
    background: var(--chip);
    font-size: 12.5px;
    font-weight: 500;
  }
  .in {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    padding-left: 9px;
  }
  .one button {
    flex: none;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin: 1px 1px 1px 2px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .one button:hover,
  .one button:focus-visible {
    background: var(--hover);
    color: var(--ink);
  }
  button:focus-visible {
    outline-offset: -2px;
  }
  .add {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    margin: 1px 0;
    padding: 0 7px 0 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12.5px;
    cursor: pointer;
  }
  .add:hover {
    background: var(--hover);
    color: var(--ink);
  }
</style>
