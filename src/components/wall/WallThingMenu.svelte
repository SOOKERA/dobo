<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The menu of a Wall's words or zone (a right-click on them; Shift+F10 and the Menu key on
  // them, W5), drawn at 100 % in the Wall's menus layer: their look (WallThingStyle), then
  // typing in them again, their order in their band, and taking them off the wall (Del). Opened
  // at the pointer, the keyboard goes to the menu itself, never to a colour (its tooltip would
  // show over the menu as it opens: audit L8); opened from the keyboard (W5), to the look picked.
  //
  // A picture's (W2b): Open (the Viewer), "Put in a note…" (the notes of this wall, in reading
  // order, shown in the menu's place: one picked takes it, the same file), its order, and taking
  // it off the wall. The notes slide in from the right and back (W2b fix round, audit L10), the
  // menu placed again for its new height; Left or Backspace goes back, Right opens them.
  //
  // A picture's and a zone's: Float on top (W8), only once it is built (`onFloat` given: W7-0
  // laid the item down, lib/wallFloat.svelte.ts), "Stop floating" while it floats.
  //
  // A picture with pencil strokes on it (W9): "Erase its strokes", all at once (ONE step): the
  // keyboard's way to them (strokes are never stops of their own).
  import Icon from "../Icon.svelte";
  import WallThingStyle from "./WallThingStyle.svelte";
  import { pushLayer } from "../../lib/layers";
  import { closeOnLeave, modal } from "../../lib/modal";
  import { pop } from "../../lib/motion";
  import { keyName, t } from "../../lib/i18n.svelte";
  import { menuPlace, notesPageKey } from "../../lib/wallPics";
  import { atPointer, type Point } from "../../lib/rightclick.svelte";
  import type { WallItem } from "../../lib/types";

  let {
    row,
    at,
    byKey = false,
    onClose,
    onEdit,
    onOrder,
    onRemove,
    onStyle,
    notes = [],
    onPin = () => {},
    onFloat,
    floating = false,
    strokes = 0,
    onErase = () => {},
  }: {
    row: WallItem;
    at: Point | null;
    /** Opened from the keyboard (Shift+F10, the Menu key: W5), under the thing: the keyboard on
     * the look picked (a picture's: its first item). */
    byKey?: boolean;
    onClose: () => void;
    onEdit: () => void;
    onOrder: (front: boolean) => void;
    onRemove: () => void;
    onStyle: (style: Record<string, unknown>) => void;
    /** A picture's: the notes of its wall it may go into (reading order), their dot's colour. */
    notes?: { id: number; title: string; color: string }[];
    /** A picture put in a note. */
    onPin?: (noteId: number) => void;
    /** A picture or a zone sent to float on top, or its float closed (W8). Absent: not offered. */
    onFloat?: () => void;
    /** It floats now. */
    floating?: boolean;
    /** A picture's: how many pencil strokes are on it (W9). */
    strokes?: number;
    /** Its strokes erased. */
    onErase?: () => void;
  } = $props();
  let picture = $derived(row.kind === "picture");
  const motion = { y: -4 };
  /** The notes shown in the menu's place ("Put in a note…"). */
  let picking = $state(false);
  /** Moved between the two once (each slides in then; never as the menu opens). */
  let slid = $state(false);
  let listEl = $state<HTMLElement>();
  let putEl = $state<HTMLElement>();
  function pick(on: boolean) {
    slid = true;
    picking = on;
  }
  $effect(() => {
    if (!slid) return;
    if (picking) (listEl?.querySelector<HTMLElement>("button") ?? listEl)?.focus({ preventScroll: true });
    else putEl?.focus({ preventScroll: true });
  });
  /** Its place: placed again (from the same point) as its height changes between the two. */
  let place = $derived(menuPlace(at, picking, motion));
  /** A key on either page: Left or Backspace back from the notes, Right into them. */
  function pageKeys(e: KeyboardEvent) {
    const k = notesPageKey(e.key, picking);
    if (!k) return;
    e.preventDefault();
    e.stopPropagation();
    pick(k === "open");
  }

  let menuEl: HTMLDivElement;
  let zone = $derived(row.kind === "zone");

  $effect(() => {
    const away = (e: PointerEvent) => {
      if (!menuEl.contains(e.target as Node)) onClose();
    };
    const popLayer = pushLayer(onClose);
    window.addEventListener("pointerdown", away, true);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
  const run = (f: () => void) => () => {
    onClose();
    f();
  };
</script>

<div
  class="menu"
  use:atPointer={place}
  transition:pop|global={motion}
  bind:this={menuEl}
  role="dialog"
  aria-label={picture ? t("Picture options") : zone ? t("Zone options") : t("Words options")}
  tabindex="-1"
  use:modal={{ initial: () => (at && !byKey ? menuEl : (menuEl?.querySelector<HTMLElement>("[aria-checked='true']") ?? menuEl?.querySelector<HTMLElement>("button"))), trap: false }}
  use:closeOnLeave={onClose}
>
  {#if picture && picking}
    <!-- svelte-ignore a11y_no_static_element_interactions (its keys: Left or Backspace, back) -->
    <div class="page" class:slide={slid} style:--from="16px" onkeydown={pageKeys}>
      <button class="item back" onclick={() => pick(false)}><Icon name="chev-left" size={14} /><span>{t("Put in a note…")}</span></button>
      <div class="divider"></div>
      <div class="notes" bind:this={listEl} tabindex="-1">
        {#each notes as n (n.id)}
          <button class="item note" onclick={run(() => onPin(n.id))}><span class="mark" aria-hidden="true"><span class="dot" style:background={n.color}></span></span><span class="title">{n.title}</span></button>
        {:else}
          <p class="none">{t("No notes on this wall yet")}</p>
        {/each}
      </div>
    </div>
  {:else if picture}
    <div class="page" class:slide={slid} style:--from="-16px">
      <button class="item" onclick={run(onEdit)}><span>{t("Open")}</span><span class="keys">{keyName("Enter")}</span></button>
      {@render float()}
      <button class="item" bind:this={putEl} onclick={() => pick(true)} onkeydown={pageKeys}><span>{t("Put in a note…")}</span><Icon name="chev-right" size={14} /></button>
      {#if strokes > 0}
        <button class="item" onclick={run(onErase)}><span>{t("Erase its strokes")}</span><Icon name="eraser" size={14} /></button>
      {/if}
      <div class="divider"></div>
      {@render order()}
    </div>
  {:else}
    <div class="head">
      <WallThingStyle kind={zone ? "zone" : "words"} style={row.style} {onStyle} />
    </div>
    <div class="divider"></div>
    <button class="item" onclick={run(onEdit)}><span>{zone ? (row.text ? t("Rename") : t("Name this zone")) : t("Edit the words")}</span><span class="keys">F2</span></button>
    {#if zone}{@render float()}{/if}
  {/if}
  {#if !picture}
    {@render order()}
  {/if}
</div>

{#snippet float()}
  {#if onFloat}
    <button class="item" onclick={run(onFloat)}><span>{floating ? t("Stop floating") : t("Float on top")}</span><Icon name="external" size={14} /></button>
  {/if}
{/snippet}

{#snippet order()}
  <button class="item" onclick={run(() => onOrder(true))}><span>{t("Bring to the front")}</span><Icon name="to-front" size={14} /></button>
  <button class="item" onclick={run(() => onOrder(false))}><span>{t("Send to the back")}</span><Icon name="to-back" size={14} /></button>
  <div class="divider"></div>
  <button class="item danger" onclick={run(onRemove)}><span>{t("Remove from the wall")}</span><span class="keys">{keyName("Del")}</span></button>
{/snippet}

<style>
  .menu {
    position: absolute;
    outline: none;
    top: 0;
    left: 0;
    width: 272px;
    z-index: 30;
    padding: var(--s3);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 0 0;
    cursor: default;
  }
  .head {
    padding: 0 0 2px;
  }
  /* A picture's two pages ("Put in a note…" and back): each slides in from its side. */
  .page.slide {
    animation: page-in 0.2s var(--ease-out) both;
  }
  @keyframes page-in {
    from {
      opacity: 0;
      transform: translateX(var(--from));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .page.slide {
      animation: page-fade 0.12s ease-out both;
    }
    @keyframes page-fade {
      from {
        opacity: 0;
      }
    }
  }
  .notes:focus {
    outline: none;
  }
  .divider {
    height: 1px;
    margin: var(--s3) calc(-1 * var(--s3)) 6px;
    background: var(--line);
  }
  .item {
    width: 100%;
    height: 36px;
    padding: 0 var(--s2);
    border: 0;
    border-radius: 7px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: var(--t-base);
    color: var(--ink);
    cursor: pointer;
  }
  .item:hover {
    background: var(--hover);
  }
  .item.danger {
    color: var(--late-ink);
  }
  .item :global(svg) {
    color: var(--icon);
  }
  .keys {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  /* "Put in a note…": the way back, then the wall's notes, each by its colour dot and title. */
  .item.back {
    justify-content: flex-start;
    gap: var(--s2);
    font-weight: 600;
  }
  .notes {
    max-height: 264px;
    overflow-y: auto;
    margin: 0 calc(-1 * var(--s1));
    padding: 0 var(--s1);
  }
  /* (Each title starts where the way back's words start: its dot in the chevron's 14 px.) */
  .item.note {
    justify-content: flex-start;
    gap: var(--s2);
    min-width: 0;
  }
  .mark {
    flex: none;
    width: 14px;
    display: grid;
    place-items: center;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .none {
    margin: 6px var(--s2);
    font-size: var(--t-sm);
    color: var(--muted);
  }
</style>
