<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  import type { AlignSide } from "../../lib/wallCrop";

  /** What a press on the bar asks of the Wall (WallView `barAct`). */
  export type BarAct =
    | { do: "actual" | "rotate" | "flip-x" | "flip-y" | "crop" | "uncrop" | "grey" | "open" | "float" | "pack" | "reset" }
    | { do: "align"; side: AlignSide };
</script>

<script lang="ts">
  // The picture bar (W7, PureRef's tools; frame A-pics-dark): over the pictures selected, drawn by
  // WallView in the stage's own px, so it is never under the zoom nor covered by a card. Actual
  // size, a quarter turn, flip, crop, greys, see-through, then the Viewer and Float on top, then
  // "More" (flip upside down, the whole picture back, pack and align the selection, reset). Each
  // press is ONE Undo step (wall.svelte.ts `setStyle`); the see-through slider shows as it moves
  // and is written as it is let go (by the keys, once they rest). With several pictures selected,
  // each tool does them all (Crop takes one).
  //
  // By the keys, as the dock: Tab from the picture's own stop comes into it (WallView), Tab and
  // Shift+Tab go through its controls and ← → too; Tab past its last goes on to the next thing,
  // Shift+Tab before its first (or Esc) back onto the picture (`onLeave`). Narrow (the docked
  // Wall), the Viewer and Float on top move into "More" and the slider is shorter, so it fits at
  // 380 px.
  //
  // It does nothing at mount: drawn only while the Wall showing has a picture selected.
  import Icon from "../Icon.svelte";
  import { getContext } from "svelte";
  import { pushLayer } from "../../lib/layers";
  import { composing } from "../../lib/compose";
  import { WALL_CTX, menuAnchor, type WallCtx } from "../../lib/wallMenus.svelte";
  import { atPointer } from "../../lib/rightclick.svelte";
  import { pop } from "../../lib/motion";
  import { t, type Key } from "../../lib/i18n.svelte";
  import { OPACITY_MIN, pictureLook } from "../../lib/wallStyle";
  import { store } from "../../lib/store.svelte";
  import type { WallItem } from "../../lib/types";

  let {
    pictures,
    many = false,
    tile = false,
    sized = true,
    narrow = false,
    cropping = false,
    opacity,
    below = false,
    onFloat,
    floating = false,
    onAct,
    onSee,
    onLeave,
  }: {
    /** The pictures it works on (those selected). */
    pictures: WallItem[];
    /** Two or more things Pack and Align move selected (pictures, notes, words; never zones). */
    many?: boolean;
    /** The one picture is a plain tile (it can't be shown: nothing to crop). Audit L8. */
    tile?: boolean;
    /** Some of them have a known size in pixels (Actual size can work). */
    sized?: boolean;
    /** The narrow Wall (docked): the short bar. */
    narrow?: boolean;
    /** A crop going on (Crop pressed). */
    cropping?: boolean;
    /** The see-through it shows (0.1 to 1). */
    opacity: number;
    /** It sits under the pictures (no room over them). */
    below?: boolean;
    /** Float on top (W8; absent: not offered). */
    onFloat?: () => void;
    floating?: boolean;
    onAct: (a: BarAct) => void;
    /** The slider moved (`end`: let go, written; answers once it is). */
    onSee: (opacity: number, end: boolean) => void | Promise<unknown>;
    /** The keys leave it: on to the next thing (1), or back onto the picture (-1). */
    onLeave: (by: 1 | -1) => void;
  } = $props();

  const ALIGNS: [AlignSide, Key][] = [
    ["left", "Align left"],
    ["right", "Align right"],
    ["top", "Align top"],
    ["bottom", "Align bottom"],
  ];
  let looks = $derived(pictures.map((r) => pictureLook(r.style)));
  let one = $derived(pictures.length === 1);
  let allGrey = $derived(looks.length > 0 && looks.every((l) => l.grey));
  let anyCropped = $derived(looks.some((l) => !!l.crop));
  let pc = $derived(Math.round(Math.min(1, Math.max(OPACITY_MIN, opacity)) * 100));

  // ---- Its hint, a line of its own card on the side away from the pictures: what Crop's frame
  // wants, or how to turn it freely. Never over what lies above the bar (a board's title read as struck through: audit
  // L3); it opens and closes smoothly, its words kept as it closes. ----
  let turnHover = $state(false);
  let hint = $derived<Key | null>(cropping ? "Drag its edges to crop it. Enter keeps it, Esc leaves it as it was." : turnHover ? "Shift + drag a corner to turn it freely" : null);
  let lastHint: Key | null = null;
  let hintWords = $derived(hint ? (lastHint = hint) : lastHint);

  // ---- See-through: shown as it moves, written as it is let go ----
  let seeTimer: ReturnType<typeof setTimeout> | undefined;
  let seeing = false;
  /** While the keys' see-through waits to be written: an Undo or a Redo writes it first, as the
   * Wall's nudges (store `holdForUndo`), so it never undoes the step before and then wipes Redo.
   * Audit L5. */
  let seeHeld: (() => void) | null = null;
  function seeInput(e: Event) {
    seeing = true;
    onSee(Number((e.target as HTMLInputElement).value) / 100, false);
  }
  function seeEnd(e: Event): Promise<unknown> | void {
    clearTimeout(seeTimer);
    seeHeld?.();
    seeHeld = null;
    if (!seeing) return;
    seeing = false;
    return onSee(Number((e.target as HTMLInputElement).value) / 100, true);
  }
  // (By the keys: written once they rest, ONE step for a run of presses.)
  function seeKeyUp(e: KeyboardEvent) {
    if (!seeing) return;
    const el = e.currentTarget as HTMLInputElement;
    const end = () => seeEnd({ target: el } as unknown as Event);
    clearTimeout(seeTimer);
    seeTimer = setTimeout(end, 450);
    seeHeld ??= store.holdForUndo(async () => void (await end()));
  }
  $effect(() => () => {
    clearTimeout(seeTimer);
    seeHeld?.();
  });

  // ---- "More": drawn in the Wall's menus layer (at 100 %, out of the stage's clip, placed to fit
  // under its button or over it, as a card's ⋯ menu is) ----
  const ctx = getContext<WallCtx | undefined>(WALL_CTX);
  const motion = { y: -4 };
  let moreAt = $state<ReturnType<typeof menuAnchor>>(null);
  let moreOpen = $state(false);
  let moreBtn = $state<HTMLButtonElement>();
  let moreEl = $state<HTMLElement>();
  function shut(back = true) {
    moreOpen = false;
    if (back) moreBtn?.focus({ preventScroll: true });
  }
  $effect(() => {
    if (!moreOpen || !ctx) return;
    return ctx.menus.open("picture-bar:more", -1, more, () => shut(false));
  });
  function openMore() {
    moreAt = menuAnchor(moreBtn);
    moreOpen = true;
  }
  $effect(() => {
    if (!moreOpen) return;
    const away = (e: PointerEvent) => {
      if (!moreEl?.contains(e.target as Node) && !moreBtn?.contains(e.target as Node)) shut(false);
    };
    const popLayer = pushLayer(() => shut());
    window.addEventListener("pointerdown", away, true);
    queueMicrotask(() => moreEl?.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true }));
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
  const pick = (a: BarAct) => () => {
    shut();
    onAct(a);
  };
  function moreKeys(e: KeyboardEvent) {
    if (e.key === "Tab") return shut(false);
    const vert = e.key === "ArrowDown" || e.key === "ArrowUp";
    const horiz = e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (!vert && !horiz && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    e.stopPropagation();
    const list = [...(moreEl?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    const i = list.indexOf(document.activeElement as HTMLElement);
    // (← → go along the Align row; ↑ ↓ from item to item, the row as one.)
    const row = (el: HTMLElement | undefined) => el?.closest(".aligns");
    let to = i;
    if (e.key === "Home") to = 0;
    else if (e.key === "End") to = list.length - 1;
    else if (horiz) {
      if (!row(list[i])) return;
      const j = i + (e.key === "ArrowRight" ? 1 : -1);
      if (row(list[j]) === row(list[i])) to = j;
    } else {
      const dir = e.key === "ArrowDown" ? 1 : -1;
      to = i;
      do to = (to + dir + list.length) % list.length;
      while (to !== i && row(list[to]) && row(list[to]) === row(list[i]));
      // (Into the Align row from below: its first.)
      while (dir < 0 && to > 0 && row(list[to]) && row(list[to - 1]) === row(list[to])) to--;
    }
    list[to]?.focus();
  }

  // ---- The keys on the bar ----
  let barEl = $state<HTMLElement>();
  const controls = () => [...(barEl?.querySelectorAll<HTMLElement>(".bar > .tool:not(:disabled), .bar input") ?? [])];
  function keys(e: KeyboardEvent) {
    if (moreEl?.contains(e.target as Node) || composing(e)) return;
    const list = controls();
    const i = list.indexOf(e.target as HTMLElement);
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey) {
      // (Through its controls as any toolbar; past either end, out to the Wall's walk.)
      e.stopPropagation();
      if (!e.shiftKey && i === list.length - 1) {
        e.preventDefault();
        onLeave(1);
      } else if (e.shiftKey && i === 0) {
        e.preventDefault();
        onLeave(-1);
      }
      return;
    }
    if (e.key === "Escape" && !cropping) {
      e.preventDefault();
      e.stopPropagation();
      onLeave(-1);
      return;
    }
    const slider = (e.target as HTMLElement).tagName === "INPUT";
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !slider && i >= 0) {
      e.preventDefault();
      e.stopPropagation();
      list[(i + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length]?.focus();
      return;
    }
    // (Its own keys stay its own: never a nudge of the picture under it, nor the Wall's Enter.)
    if (e.key.startsWith("Arrow") || e.key === "Enter" || e.key === " " || e.key === "Home" || e.key === "End" || e.key === "PageUp" || e.key === "PageDown") e.stopPropagation();
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="pbar" class:below transition:pop={{ y: below ? -4 : 4 }}>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (a toolbar's keys) -->
  <div class="bar" class:narrow role="toolbar" tabindex="-1" aria-label={t("Picture tools")} bind:this={barEl} onkeydown={keys}>
    <button class="tool" aria-label={t("Actual size")} data-tip={t("Actual size")} disabled={!sized} onclick={() => onAct({ do: "actual" })}>{@render ico("actual")}</button>
    <button class="tool" aria-label={t("Rotate a quarter turn")} data-tip={t("Rotate a quarter turn")} onclick={() => onAct({ do: "rotate" })} onpointerenter={() => (turnHover = true)} onpointerleave={() => (turnHover = false)} onfocus={(e) => (turnHover = e.currentTarget.matches(":focus-visible"))} onblur={() => (turnHover = false)}>{@render ico("rotate")}</button>
    <button class="tool" aria-label={t("Flip left to right")} data-tip={t("Flip left to right")} onclick={() => onAct({ do: "flip-x" })}>{@render ico("flip")}</button>
    <button class="tool" class:on={cropping} aria-label={t("Crop")} aria-pressed={cropping} data-tip={t("Crop")} data-tip-keys={cropping ? "Enter" : null} data-crop-tool disabled={!one || tile} onclick={() => onAct({ do: "crop" })}>{@render ico("crop")}</button>
    <button class="tool" class:on={allGrey} aria-label={t("Grey")} aria-pressed={allGrey} data-tip={t("Grey")} onclick={() => onAct({ do: "grey" })}>{@render ico("grey")}</button>
    <span class="sep" aria-hidden="true"></span>
    <label class="see" data-tip={t("See-through: {n}%", { n: pc })}>
      {#if narrow}{@render ico("see")}{:else}<span class="word">{t("See-through")}</span>{/if}
      <input type="range" min="10" max="100" step="1" value={pc} style:--fill="{((pc - 10) / 90) * 100}%" aria-label={t("See-through")} aria-valuetext={t("See-through: {n}%", { n: pc })} oninput={seeInput} onpointerup={seeEnd} onkeyup={seeKeyUp} onblur={seeEnd} />
    </label>
    {#if !narrow}
      <span class="sep" aria-hidden="true"></span>
      <button class="tool" aria-label={t("Open in the Viewer")} data-tip={t("Open in the Viewer")} data-tip-keys="Enter" onclick={() => onAct({ do: "open" })}>{@render ico("viewer")}</button>
      {#if onFloat && one}
        <button class="tool" class:on={floating} aria-label={floating ? t("Stop floating") : t("Float on top")} aria-pressed={floating} data-tip={floating ? t("Stop floating") : t("Float on top")} onclick={() => onAct({ do: "float" })}><Icon name="external" size={17} /></button>
      {/if}
    {/if}
    <span class="sep" aria-hidden="true"></span>
    <button class="tool" bind:this={moreBtn} class:on={moreOpen} aria-label={t("More tools")} aria-haspopup="menu" aria-expanded={moreOpen} data-tip={moreOpen ? null : t("More tools")} onclick={() => (moreOpen ? shut() : openMore())}><Icon name="more" size={17} /></button>
  </div>
  <div class="hint-row" class:open={!!hint} aria-hidden={!hint}>
    <p class="hint" role="status">{hintWords ? t(hintWords) : ""}</p>
  </div>
</div>

<!-- "More", in the Wall's menus layer. -->
{#snippet more()}
  {#if moreOpen}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions (its arrows) -->
    <div class="more" class:narrow role="menu" aria-label={t("More tools")} tabindex="-1" bind:this={moreEl} onkeydown={moreKeys} use:atPointer={{ at: moreAt, motion }} transition:pop|global={motion}>
      <button class="item" role="menuitem" onclick={pick({ do: "flip-y" })}><span>{t("Flip upside down")}</span>{@render ico("flip-y")}</button>
      {#if anyCropped}
        <button class="item" role="menuitem" onclick={pick({ do: "uncrop" })}><span>{t("Show the whole picture")}</span>{@render ico("whole")}</button>
      {/if}
      <div class="divider"></div>
      <button class="item" role="menuitem" disabled={!many} onclick={pick({ do: "pack" })}><span>{t("Pack the selection")}</span>{@render ico("pack")}</button>
      <div class="item row" class:off={!many}>
        <span>{t("Align")}</span>
        <span class="aligns">
          {#each ALIGNS as [side, label] (side)}
            <button class="mini" role="menuitem" aria-label={t(label)} data-tip={t(label)} disabled={!many} onclick={pick({ do: "align", side })}>{@render ico(`align-${side}`)}</button>
          {/each}
        </span>
      </div>
      <div class="divider"></div>
      {#if narrow}
        <button class="item" role="menuitem" onclick={pick({ do: "open" })}><span>{t("Open in the Viewer")}</span>{@render ico("viewer")}</button>
        {#if onFloat && one}
          <button class="item" role="menuitem" onclick={pick({ do: "float" })}><span>{floating ? t("Stop floating") : t("Float on top")}</span><Icon name="external" size={15} /></button>
        {/if}
      {/if}
      <button class="item" role="menuitem" onclick={pick({ do: "reset" })}><span>{t("Reset the picture")}</span>{@render ico("reset")}</button>
      <p class="tip">{t("Alt + drag to copy")}</p>
    </div>
  {/if}
{/snippet}

<!-- The bar's own drawings (24 px grid, the app's 1.8 stroke, as Icon's). -->
{#snippet ico(name: string)}
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if name === "actual"}
      <rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M7.5 10.5 9 9.5v5M15 10.5l1.5-1v5" /><path d="M12 10.6v.1M12 13.4v.1" stroke-width="2.2" />
    {:else if name === "rotate"}
      <rect x="3.5" y="9.5" width="10.5" height="10.5" rx="2" /><path d="M9.5 5.5h4.5a5 5 0 0 1 5 5V13" /><path d="M16.5 10.8 19 13.3l2.5-2.5" />
    {:else if name === "flip"}
      <path d="M12 3.5v17" stroke-dasharray="1.6 2.6" /><path d="M8.5 7.5v9L3 16.5z" /><path d="M15.5 7.5v9l5.5 0z" />
    {:else if name === "flip-y"}
      <path d="M3.5 12h17" stroke-dasharray="1.6 2.6" /><path d="M7.5 8.5h9L16.5 3z" /><path d="M7.5 15.5h9l0 5.5z" />
    {:else if name === "crop"}
      <path d="M6.5 2.5V15a2.5 2.5 0 0 0 2.5 2.5h12.5" /><path d="M2.5 6.5H15a2.5 2.5 0 0 1 2.5 2.5v12.5" />
    {:else if name === "grey"}
      <circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    {:else if name === "see"}
      <rect x="3.5" y="3.5" width="11" height="11" rx="2" /><rect x="9.5" y="9.5" width="11" height="11" rx="2" stroke-dasharray="2 2.4" />
    {:else if name === "viewer"}
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    {:else if name === "whole"}
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><rect x="8" y="8.5" width="8" height="7" rx="1.2" stroke-dasharray="2 2" />
    {:else if name === "pack"}
      <rect x="3.5" y="3.5" width="9" height="8" rx="1.6" /><rect x="14.5" y="3.5" width="6" height="8" rx="1.6" /><rect x="3.5" y="13.5" width="5" height="7" rx="1.6" /><rect x="10.5" y="13.5" width="10" height="7" rx="1.6" />
    {:else if name === "align-left"}
      <path d="M4 3.5v17" /><rect x="7.5" y="6" width="12" height="4.5" rx="1.4" /><rect x="7.5" y="13.5" width="7" height="4.5" rx="1.4" />
    {:else if name === "align-right"}
      <path d="M20 3.5v17" /><rect x="4.5" y="6" width="12" height="4.5" rx="1.4" /><rect x="9.5" y="13.5" width="7" height="4.5" rx="1.4" />
    {:else if name === "align-top"}
      <path d="M3.5 4h17" /><rect x="6" y="7.5" width="4.5" height="12" rx="1.4" /><rect x="13.5" y="7.5" width="4.5" height="7" rx="1.4" />
    {:else if name === "align-bottom"}
      <path d="M3.5 20h17" /><rect x="6" y="4.5" width="4.5" height="12" rx="1.4" /><rect x="13.5" y="9.5" width="4.5" height="7" rx="1.4" />
    {:else if name === "reset"}
      <path d="M4 11a8 8 0 1 1 2.3 5.7" /><path d="M4 4v7h7" />
    {/if}
  </svg>
{/snippet}

<style>
  /* Its card: the buttons, and its hint when there is one, on the side away from the pictures
     (over the buttons when the bar is over them, under them when it is under), so the buttons stay
     put as it opens (the bar is kept by the edge nearer the pictures: WallView `picBar`). */
  .pbar {
    position: relative;
    display: flex;
    flex-direction: column;
    border-radius: 11px;
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--pop-shadow);
  }
  .bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border-radius: inherit;
    outline: none;
    white-space: nowrap;
  }
  .tool {
    width: 32px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
      background-color 0.18s var(--ease-out),
      color 0.18s var(--ease-out);
  }
  .tool:hover:not(:disabled) {
    color: var(--ink);
    background: var(--hover);
  }
  .tool.on,
  .tool.on:hover {
    color: var(--ink);
    background: var(--chip);
  }
  .tool:disabled {
    cursor: default;
    opacity: 0.38;
  }
  .tool:focus-visible,
  .mini:focus-visible,
  .item:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }
  .narrow .tool {
    width: 30px;
  }
  .sep {
    flex: none;
    width: 1px;
    height: 18px;
    margin: 0 4px;
    background: var(--line);
  }
  /* See-through: its word (or its mark, narrow) and its slider. */
  .see {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 30px;
    padding: 0 6px 0 7px;
    color: var(--soft);
    font-size: var(--t-sm);
  }
  .narrow .see {
    gap: 6px;
    padding: 0 4px 0 6px;
    color: var(--icon);
  }
  .see input {
    width: 92px;
    height: 18px;
    margin: 0;
    background: transparent;
    appearance: none;
    cursor: pointer;
  }
  .narrow .see input {
    width: 64px;
  }
  .see input::-webkit-slider-runnable-track {
    height: 3px;
    border-radius: 2px;
    background: linear-gradient(to right, var(--soft) var(--fill), var(--line) var(--fill));
  }
  .see input::-webkit-slider-thumb {
    appearance: none;
    width: 14px;
    height: 14px;
    margin-top: -5.5px;
    border-radius: 50%;
    background: var(--card);
    border: 1.5px solid var(--soft);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
    transition: transform 0.16s var(--ease-out);
  }
  .see input:hover::-webkit-slider-thumb,
  .see input:active::-webkit-slider-thumb {
    transform: scale(1.12);
  }
  .see input:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 3px;
    border-radius: 4px;
  }
  /* What Crop wants, or how to turn it freely: a quiet line of the card by its buttons, as wide as
     they are (it wraps, never widens the bar), a hairline between; its height eases open and shut
     (its spacing inside what is clipped, so it shuts to nothing). */
  .hint-row {
    order: -1;
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 0.22s var(--ease-out);
  }
  .hint-row.open {
    grid-template-rows: 1fr;
  }
  .hint {
    min-height: 0;
    overflow: hidden;
    width: 0;
    min-width: 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 0 11px;
    font-size: var(--t-sm);
    color: var(--soft);
    line-height: 1.4;
    white-space: normal;
    pointer-events: none;
  }
  .hint {
    box-shadow: inset 0 -1px 0 var(--line);
  }
  .hint::before,
  .hint::after {
    content: "";
    display: block;
    height: 8px;
  }
  .hint::after {
    height: 7px;
  }
  .below .hint-row {
    order: 0;
  }
  .below .hint {
    box-shadow: inset 0 1px 0 var(--line);
  }
  .below .hint::before {
    height: 7px;
  }
  .below .hint::after {
    height: 8px;
  }
  @media (prefers-reduced-motion: reduce) {
    .hint-row {
      transition: none;
    }
  }
  /* "More": under its button (over it when there is no room under it), its right edge on the
     button's (placed by `atPointer` in the menus layer). */
  .more {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 30;
    min-width: 248px;
    padding: var(--s2);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    outline: none;
    white-space: nowrap;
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
    gap: var(--s4);
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
    cursor: pointer;
  }
  .item :global(svg) {
    flex: none;
    color: var(--icon);
  }
  /* (Narrow, where it holds the Viewer and Float on top too and the docked Wall is short: a little
     tighter, so it fits under its button at 380 px with the Now card, never scrolling a few px.
     With less room still, it scrolls with the menus' fade at its foot. Audit L12.) */
  .more.narrow .item {
    height: 34px;
  }
  button.item:hover:not(:disabled) {
    background: var(--hover);
  }
  .item:disabled,
  .item.off > span:first-child {
    opacity: 0.45;
  }
  .item:disabled {
    cursor: default;
  }
  .item.row {
    cursor: default;
    padding-right: 2px;
  }
  .aligns {
    display: flex;
    gap: 2px;
  }
  .mini {
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .mini:hover:not(:disabled) {
    color: var(--ink);
    background: var(--hover);
  }
  .mini:disabled {
    cursor: default;
    opacity: 0.4;
  }
  .divider {
    height: 1px;
    margin: var(--s2) calc(-1 * var(--s2));
    background: var(--line);
  }
  .tip {
    margin: 6px var(--s2) 2px;
    font-size: var(--t-sm);
    color: var(--muted);
  }
</style>
