<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A thing's card, the same everywhere its word or its symbol is pointed at, clicked or tapped (4-symbol):
  // its details, written in there too, then "Open", its kind's board by name ("Open Clients"), "Change…".
  // Only pointed at, it goes as the pointer leaves it and its word; a press in it, or on the word, and it
  // stays. Esc or a click away closes it, the keyboard going back where it was.
  import DetailRows from "./DetailRows.svelte";
  import { atWord } from "../../lib/atWord";
  import { kindOfRef, noteOfRef } from "../../lib/kinds.svelte";
  import { kindsUi, type CardAsk } from "../../lib/kindsUi.svelte";
  import { pushLayer } from "../../lib/layers";
  import { links } from "../../lib/links.svelte";
  import { pop } from "../../lib/motion";
  import { page } from "../../lib/page.svelte";
  import { noteTitle } from "../../lib/names";
  import { openThing } from "../../lib/trail.svelte";
  import { store } from "../../lib/store.svelte";
  import { t } from "../../lib/i18n.svelte";

  let { ask }: { ask: CardAsk } = $props();
  const motion = { y: -4, duration: 180 };

  let kind = $derived(kindOfRef(ask.of));
  let note = $derived.by(() => {
    const id = noteOfRef(ask.of);
    return id == null ? undefined : store.noteById(id);
  });
  let readOnly = $derived(!!note?.archived);
  /** Its page is the one open: nothing to open. */
  let open = $derived(note != null && page.showing === note.id);
  let board = $derived(kind?.place_id == null || !store.boardSpaces.has(kind.place_id) ? undefined : store.places.find((p) => p.id === kind.place_id));
  let onBoard = $derived(board != null && store.openPlace?.id === board.id && !page.open);

  let el = $state<HTMLElement>();
  let was: HTMLElement | null = null;
  const close = () => {
    if (kindsUi.card !== ask) return;
    kindsUi.card = null;
    giveBack();
  };
  function giveBack() {
    const a = document.activeElement;
    if (a && a !== document.body && !el?.contains(a)) return;
    if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true });
    else (a as HTMLElement | null)?.blur?.();
  }
  // (Not a thing any more, taken off from elsewhere.)
  $effect(() => {
    if (!kind) close();
  });

  const mine = (n: EventTarget | null) => n instanceof Element && (!!el?.contains(n) || !!n.closest("[data-word-card][aria-expanded=true], .picker"));
  $effect(() => {
    // (Only pointed at, the board's own keys still work.)
    const popLayer = pushLayer(close, undefined, { beside: !!ask.hover });
    was = document.activeElement as HTMLElement | null;
    let going: ReturnType<typeof setTimeout> | undefined;
    const press = (e: PointerEvent) => {
      if (el?.contains(e.target as Node)) ask.hover = false;
      else if (!mine(e.target)) close();
    };
    const move = (e: PointerEvent) => {
      if (!ask.hover) return;
      if (mine(e.target)) return void (clearTimeout(going), (going = undefined));
      going ??= setTimeout(() => ask.hover && close(), 260);
    };
    const scrolled = (e: Event) => {
      if (e.target instanceof Node && !el?.contains(e.target) && !el?.querySelector("input") && !links.picker) close();
    };
    const out = () => ask.hover && close();
    addEventListener("pointerdown", press, true);
    addEventListener("pointermove", move, true);
    addEventListener("wheel", scrolled, { capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", out);
    if (!ask.hover) requestAnimationFrame(() => kindsUi.card === ask && (ask.keys ? (el?.querySelector<HTMLElement>("[data-cell], button") ?? el) : el)?.focus({ preventScroll: true }));
    return () => {
      popLayer();
      clearTimeout(going);
      removeEventListener("pointerdown", press, true);
      removeEventListener("pointermove", move, true);
      removeEventListener("wheel", scrolled, true);
      document.documentElement.removeEventListener("pointerleave", out);
    };
  });

  const go = (f: () => unknown) => {
    kindsUi.card = null;
    void f();
  };
  const atHere = () => ask.at;
</script>

{#if kind}
  {@const is = kind}
  <div class="word-card" role="dialog" tabindex="-1" aria-label={note ? t("{name}: {value}", { name: noteTitle(note), value: is.name }) : is.name} bind:this={el} use:atWord={{ at: ask.at, motion }} transition:pop|global={motion}>
    <div class="body">
      <DetailRows of={ask.of} kind={is} card {readOnly} onFollow={() => (kindsUi.card = null)} onAdd={() => (kindsUi.change = { kind: is.id, at: atHere(), field: "new", of: ask.of }, (kindsUi.card = null))} />
    </div>
    <div class="foot">
      {#if !open}<button onclick={() => go(() => openThing(ask.of, "link"))}>{t("Open")}</button>{/if}
      {#if board && !onBoard}{@const b = board}<button class="name" onclick={() => go(() => openThing({ place: b.id }, "link"))}>{t("Open {name}", { name: b.name })}</button>{/if}
      <button class="quiet" onclick={() => ((kindsUi.change = { kind: is.id, at: atHere(), of: ask.of }), (kindsUi.card = null))}>{t("Change…")}</button>
    </div>
  </div>
{/if}

<style>
  .word-card {
    position: absolute;
    z-index: 61;
    box-sizing: border-box;
    width: 288px;
    max-width: calc(100% - 16px);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
    outline: 0;
  }
  .body {
    padding: 12px 18px 8px;
  }
  .foot {
    display: flex;
    justify-content: space-between;
    gap: 4px;
    padding: 5px 8px;
    border-top: 1px solid var(--line);
  }
  .foot button {
    flex: none;
    height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
  }
  .foot .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .foot .quiet {
    margin-left: auto;
    color: var(--muted);
  }
  .foot button:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .foot button:focus-visible {
    outline-offset: -2px;
  }
</style>
