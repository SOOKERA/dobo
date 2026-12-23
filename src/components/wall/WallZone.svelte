<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A zone on the Wall (W2a): a soft tint in one of the nine note colours, round some of its
  // things, its name at its top left in the serif and, beside it, what it holds ("7 pictures").
  // Always behind everything else (WallView draws the zones first, in their own band). Its inside
  // is the paper's: a press there draws a lasso, makes a note, pans, as anywhere on the paper; it
  // is pressed by its name or its edge (a band inside its border), which select it and move it,
  // with what lies wholly inside it (Alt: the zone alone). A double-click on its name renames it,
  // there (`naming`: Enter, Esc or a click away end it). Selected, its outline and its eight handles
  // are drawn above the cards by WallView (a card on its edge never hides them: audit M4).
  import { softSwatches } from "../../lib/palette";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { t } from "../../lib/i18n.svelte";
  import { typingEnds, zoneColour } from "../../lib/wallLoose";
  import type { Action } from "svelte/action";

  let {
    id,
    x,
    y,
    w,
    h,
    text,
    style,
    count = "",
    namePx = 19,
    lifted = false,
    dark = false,
    z,
    selected = false,
    naming = false,
    zoom,
    edge,
    track,
    onGrab,
    onName,
    onEnd,
    onTyping,
    onMenu,
  }: {
    /** Its row's id ("" for a zone just drawn, not written yet). */
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    style: Record<string, unknown>;
    /** What it holds, as its name line says it. */
    count?: string;
    /** Its name's size (world px): 19, the mock-ups'; bigger when the Wall is far (WallView: the
     * far cards' title size, so it reads at 25 % as theirs do). */
    namePx?: number;
    /** Far away (under 50 %): its name is drawn (and typed) over the cards and pictures by
     * WallView, at the same place (they would hide it); its own name line stays, unseen but still
     * read out, for its room and its presses (W4; wallFar `farZoneName`). */
    lifted?: boolean;
    /** The paper is drawn on as a dark one (wallInk `paperDark`: the board's, not the mode's): its
     * band a faint tint, never the light mode's pale wash under light words (W4 fix round, M1). */
    dark?: boolean;
    /** Its place in the zones' band (below 0: under every card). */
    z: number;
    selected?: boolean;
    /** Its name typed now. */
    naming?: boolean;
    zoom: number;
    /** Its edge band (world px: 6 on screen). */
    edge: number;
    track: Action<HTMLElement, string>;
    onGrab: (e: PointerEvent) => void;
    onName: () => void;
    /** Naming ended, with the name written now. */
    onEnd: (name: string) => void;
    /** Naming started: how it is ended from outside (the Wall going), written as it is. */
    onTyping?: (end: () => void) => void;
    onMenu: (e: MouseEvent) => void;
  } = $props();

  let swatch = $derived(softSwatches.find((s) => s.key === zoneColour(style)) ?? softSwatches[0]);

  /** The name's field: the name put in, all of it selected, the keyboard taken; Enter or Esc end
   * it, and so do a click away and the Wall going with it, once (wallLoose `typingEnds`: never
   * lost, audit H1). */
  function field(node: HTMLInputElement) {
    node.value = text;
    node.focus({ preventScroll: true });
    node.select();
    const typing = typingEnds(node, { kind: () => "zone", read: () => node.value, onEnd: (t) => onEnd(t), windowHasFocus: () => document.hasFocus() });
    onTyping?.(typing.end);
    return typing;
  }

  function down(e: PointerEvent) {
    if (naming || e.button !== 0) return;
    onGrab(e);
  }
  function menu(e: MouseEvent) {
    if (naming) return;
    e.preventDefault();
    onMenu(e);
  }

  // A jump to it (Search): it glows, as a note does.
  let glowing = $state(false);
  $effect(() => {
    const g = wallUi.glow;
    if (!g || g.id !== id || Date.now() - g.at > 3000) return;
    glowing = false;
    queueMicrotask(() => (glowing = true));
    const off = setTimeout(() => (glowing = false), 1700);
    return () => clearTimeout(off);
  });
</script>

<div
  class="zone on-paper"
  class:dark
  class:selected
  data-wall-zone={id || "new"}
  use:track={id}
  style:transform="translate({x}px, {y}px)"
  style:width="{w}px"
  style:height="{h}px"
  style:z-index={z}
  style:--zt={swatch.light.bg}
  style:--zd={swatch.light.dot}
  style:--name-px="{namePx}px"
>
  <!-- svelte-ignore a11y_no_static_element_interactions (moved by the keyboard too: the arrows) -->
  <div class="bands" style:--edge="{edge}px" onpointerdown={down} oncontextmenu={menu} data-wall-thing={id || "new"} aria-hidden="true">
    <i class="b t"></i><i class="b r"></i><i class="b bt"></i><i class="b l"></i>
  </div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="zn" class:lifted onpointerdown={down} ondblclick={() => !naming && onName()} oncontextmenu={menu} data-wall-thing={id || "new"}>
    {#if naming}
      <input class="name" use:field aria-label={t("Name this zone")} placeholder={t("Name this zone")} spellcheck="false" />
    {:else}
      <span class="name" class:empty={!text}>{text || t("Name this zone")}</span>
    {/if}
    {#if count}<small>{count}</small>{/if}
  </div>
  {#if glowing}<span class="glow" style:--inv={1 / zoom} aria-hidden="true"></span>{/if}
</div>

<style>
  /* (Its inside is the paper's: only its name and its edge take a press.) */
  .zone {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--zt) 55%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--zd) 22%, transparent);
    pointer-events: none;
  }
  .zone.dark {
    background: color-mix(in srgb, var(--zd) 10%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--zd) 24%, transparent);
  }
  /* Its edge: a band inside its border, 6 px on screen, that moves it as its name does (its
     handles, selected, sit just outside it). */
  .bands .b {
    position: absolute;
    pointer-events: auto;
    cursor: move;
  }
  .b.t,
  .b.bt {
    left: 0;
    right: 0;
    height: var(--edge);
  }
  .b.t {
    top: 0;
  }
  .b.bt {
    bottom: 0;
  }
  .b.l,
  .b.r {
    top: 0;
    bottom: 0;
    width: var(--edge);
  }
  .b.l {
    left: 0;
  }
  .b.r {
    right: 0;
  }
  /* Its name line: the serif name, then what it holds, quiet. Its padding is pressed with it. */
  .zn {
    position: absolute;
    left: 0;
    top: 0;
    max-width: 100%;
    box-sizing: border-box;
    padding: calc(var(--name-px, 19px) * 13 / 19) calc(var(--name-px, 19px) * 18 / 19) calc(var(--name-px, 19px) * 8 / 19);
    display: flex;
    align-items: baseline;
    gap: calc(var(--name-px, 19px) * 9 / 19);
    white-space: nowrap;
    pointer-events: auto;
    cursor: move;
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--serif);
    font-size: var(--name-px, 19px);
    font-weight: 560;
    line-height: 1.25;
    color: var(--ink);
  }
  /* (Far away: drawn over the cards by WallView, here only its room; unseen, yet still what the
     zone is called for a screen reader, the label over the cards being hidden from it. W4 fix
     round, audit L3.) */
  .zn.lifted .name {
    color: transparent;
  }
  /* (No name yet: it says how to give one, only once you're on it.) */
  .name.empty {
    font-weight: 450;
    font-style: italic;
    color: var(--muted);
    opacity: 0;
    transition: opacity 0.16s var(--ease-out);
  }
  .zn:hover .name.empty,
  .selected .name.empty {
    opacity: 1;
  }
  input.name {
    field-sizing: content;
    min-width: 1em;
    max-width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent;
    cursor: text;
  }
  /* (Its room for the words asking for a name, only while it has none: the count beside it keeps
     its place.) */
  input.name:placeholder-shown {
    min-width: 9em;
  }
  input.name::placeholder {
    font-weight: 450;
    font-style: italic;
    color: var(--muted);
  }
  small {
    flex: none;
    font-family: var(--sans);
    font-size: calc(var(--name-px, 19px) * 12 / 19);
    font-weight: 450;
    color: var(--muted);
  }
  .glow {
    position: absolute;
    inset: 0;
    border-radius: 16px;
    pointer-events: none;
    animation: glow 1.6s ease-out both;
  }
  @keyframes glow {
    0% {
      box-shadow: 0 0 0 0 rgba(233, 196, 106, 0);
    }
    25% {
      box-shadow: 0 0 0 calc(4px * var(--inv, 1)) rgba(233, 196, 106, 0.75);
    }
    70% {
      box-shadow: 0 0 0 calc(4px * var(--inv, 1)) rgba(233, 196, 106, 0.6);
    }
    100% {
      box-shadow: 0 0 0 0 rgba(233, 196, 106, 0);
    }
  }
</style>
