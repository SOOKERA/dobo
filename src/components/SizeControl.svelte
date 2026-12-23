<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Note size (Small / Normal / Large; stored as compact / comfortable / large), always in reach at the board's corner.
  // Shortcuts: Ctrl+wheel, Ctrl + / Ctrl − / Ctrl 0. After them, "?": a small menu (F1 opens it)
  // with the quick tour first (on a Wall, the Wall's own tour before it; on a page, the tour of
  // writing before it, and the tour of details on a page that is something; on a board whose page
  // shows at its edge, the tour of the page beside), the keys, the Archive, What's new, Report a problem, and Help &
  // settings (F1 again opens Help). Beside them, while some notes are archived, the way to the
  // Archive: "Archive (2)", or in a narrow window its icon alone with the count on it.
  // On a Wall the note size stays as it is: A A A give way to the Wall's zoom (WallZoom; a narrow
  // Wall has it in its dock instead), "?" and the Archive stay. The group eases to its new width
  // as one gives way to the other, the new one fading in; on a Wall it has the dock's opaque
  // backing (cards pass under it there). A page over a Wall is a page: the note sizes, not the
  // Wall's zoom (its keys are asleep under the page).
  import WallZoom from "./wall/WallZoom.svelte";
  import { untrack } from "svelte";
  import { wallUi } from "../lib/wallUi.svelte";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import Icon from "./Icon.svelte";
  import Menu, { type MenuItem } from "./style/parts/Menu.svelte";
  import { askHelp, askTour, helpMenu } from "../lib/tour.svelte";
  import { askWallTour } from "../lib/wallTourStart";
  import { askBesideTour, askKindsTour, askWritingTour } from "../lib/writingTourStart";
  import { sheetNow } from "../lib/sheetNow.svelte";
  import { page } from "../lib/page.svelte";
  import { store, SIZES, type NoteSize } from "../lib/store.svelte";
  import { awayCount } from "../lib/awayCards.svelte";
  import { tree } from "../lib/tree.svelte";
  import { t, type Key } from "../lib/i18n.svelte";
  import { GLIDE, fadeQuick, reduced, rise } from "../lib/motion";
  import { cornerAside } from "../lib/cornerAside.svelte";
  import { WidthEase } from "../lib/widthEase";

  const names: Record<NoteSize, Key> = { compact: "Small notes", comfortable: "Normal notes", large: "Large notes" };
  const keys: Record<NoteSize, string> = { compact: "Ctrl −", comfortable: "Ctrl 0", large: "Ctrl +" };

  let group = $state<HTMLElement>();
  // The menu sits above the whole group, right-aligned with it (measured each time it opens: the
  // panel may have changed width since).
  let at = $state<DOMRect | null>(null);
  $effect(() => {
    at = helpMenu.open && group ? group.getBoundingClientRect() : null;
  });
  // A press on "?" while its menu is open closes it (the menu's own "click away"); the click
  // that follows mustn't open it again.
  let closedAt = 0;
  function toggle() {
    if (helpMenu.open || performance.now() - closedAt < 300) return void (helpMenu.open = false);
    helpMenu.open = true;
  }
  // (A Wall showing, not under a page: its zoom, its tour. A page that can be written in: its tour.)
  let onWall = $derived(wallUi.shows && !page.open);
  let onPage = $derived(page.open && !page.reading);
  /** A card's page beside its board, to be written in. */
  let cardHere = $derived(!page.open && page.aside != null && !!sheetNow.now && !sheetNow.now.under && !store.noteById(page.aside)?.archived && !store.inTrash(page.aside));
  /** A page that is something ("Book"): the tour of details too. */
  let kindHere = $derived((onPage || cardHere) && page.showing != null && !!store.kindOf({ id: page.showing }));
  /** A board whose page shows at its edge (or out beside it): the tour of the page beside. */
  let besideHere = $derived(!onWall && !page.open && !!sheetNow.now && !sheetNow.now.under);
  // (On a Wall, a page or a board with its page beside, its menu has the place's own tours first.)
  let helpName = $derived(onWall || onPage || besideHere ? t("Help and tours") : t("Help and the quick tour"));
  let archived = $derived(awayCount("archive"));
  // (Shown too while only the Trash holds notes, never counted: it opens on the Trash then.
  // LOG decision 4.)
  let trashed = $derived(awayCount("trash"));
  // (A narrow window, as the shell's container query sees it: the Archive's tooltip names it, its
  // words being gone.)
  let narrow = $state(false);
  let cornerEl = $state<HTMLElement>();
  $effect(() => {
    const shell = cornerEl?.closest<HTMLElement>(".shell");
    if (!shell || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => (narrow = shell.clientWidth <= 480));
    ro.observe(shell);
    return () => ro.disconnect();
  });
  // (A A A or the Wall's zoom: the group's width before the change, eased to the new one after.)
  let parts = $derived(onWall ? (wallUi.narrow ? "none" : "zoom") : "sizes");
  let partsWas = "";
  /** The group's width as last laid out (a size observer's: read before the change, never asked of
   * the page then, which laid out the whole page once more just before the swap's own layout: the
   * board going under its Wall or coming back, 60 ms at a slow CPU on a big board. W4), eased from;
   * changed again while it eases, it eases on from where it is drawn (widthEase.ts, W4 fix round). */
  const ease = new WidthEase();
  $effect(() => {
    const g = group;
    if (!g || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((es) => ease.observed(es[0]?.borderBoxSize?.[0]?.inlineSize ?? g.offsetWidth));
    ro.observe(g);
    return () => ro.disconnect();
  });
  $effect(() => {
    const now = parts;
    untrack(() => {
      const g = group;
      const was = partsWas;
      partsWas = now;
      if (!g || !was || was === now) return;
      ease.change(g, () => parseFloat(getComputedStyle(g).width) || g.offsetWidth, { duration: 220, easing: GLIDE, animate: !reduced() });
    });
  });
  // (On a Wall, the Wall's own tour comes first, the strong one, the quick tour below it, plain,
  // named as such so the two read apart: "Quick tour" · « Visite rapide ». Owner's call, fix round
  // L3. On a page, the tour of writing the same way. On the columns, the quick tour alone.)
  let own = $derived<MenuItem | null>(
    onWall
      ? { icon: "tour", label: t("Tour of the wall"), hint: t("1 min"), primary: true, run: () => askWallTour("menu") }
      : onPage
        ? { icon: "tour", label: t("Tour of writing"), hint: t("1 min"), primary: true, run: () => askWritingTour("menu") }
        : besideHere
          ? { icon: "tour", label: t("Tour of the page beside"), hint: t("30 s"), primary: true, run: () => askBesideTour("menu") }
          : null,
  );
  /** (On a page that is something, its own second tour, plain, after the tour of writing.) */
  let also = $derived<MenuItem[]>([
    ...(cardHere ? [...(onWall ? [{ icon: "tour" as const, label: t("Tour of the page beside"), hint: t("30 s"), run: () => askBesideTour("menu") }] : []), { icon: "tour" as const, label: t("Tour of writing"), hint: t("1 min"), run: () => askWritingTour("menu") }] : []),
    ...(kindHere ? [{ icon: "tour" as const, label: t("Tour of details"), hint: t("30 s"), run: () => askKindsTour("menu") }] : []),
  ]);
  let items = $derived<MenuItem[]>([
    ...(own ? [own] : []),
    ...also,
    { icon: "tour", label: own ? t("Quick tour") : t("Take the tour"), hint: t("1 min"), primary: !own, run: askTour },
    { icon: "keyboard", label: t("Keyboard shortcuts"), run: () => askHelp("Keyboard") },
    { icon: "archive", label: t("Archive"), hint: archived ? String(archived) : undefined, run: () => store.openArchive("board") },
    { icon: "sparkle", label: t("What’s new"), sep: true, run: () => store.openWhatsNew("board") },
    { icon: "flag", label: t("Report a problem"), run: () => store.openReport("board") },
    { icon: "help", label: t("Help & settings"), run: () => askHelp("Help") },
  ]);
</script>

<!-- (Under the tree over the board, it steps aside: it would be over the drawer.) -->
<div class="corner" class:hushed={!!itemDrag.item || (tree.over && tree.overOpen)} class:aside={cornerAside.on} class:on-wall={onWall} bind:this={cornerEl}>
{#if archived || trashed}
  <button class="to-archive" aria-label={archived ? t("Archive ({n})", { n: archived }) : t("Archive and Trash")} data-tip={narrow ? (archived ? t("Archive ({n})", { n: archived }) : t("Archive and Trash")) : archived ? t("Open the archive") : t("Open the Trash")} onclick={() => store.openArchive("board")} transition:rise={{ y: 6, duration: 240 }}
    ><Icon name="archive" size={14} stroke={1.8} /><span class="words" aria-hidden="true">{archived ? t("Archive ({n})", { n: archived }) : t("Archive")}</span>{#if archived}<span class="count" aria-hidden="true">{archived}</span>{/if}</button
  >
{/if}
<div class="sizes" class:open={helpMenu.open} role="group" aria-label={onWall ? t("Zoom") : t("Note size")} bind:this={group}>
  {#if onWall}
    {#if !wallUi.narrow}<span class="part" in:fadeQuick={{ delay: 40, duration: 160 }}><WallZoom /><span class="sep" aria-hidden="true"></span></span>{/if}
  {:else}
  <span class="part" in:fadeQuick={{ delay: 40, duration: 160 }}>
  {#each SIZES as s, i (s)}
    <button
      class="size s{i}"
      class:on={store.size === s}
      aria-pressed={store.size === s}
      aria-label={t(names[s])}
      data-tip={t(names[s])} data-tip-keys="{keys[s].replace(" ", "+")}|Ctrl+Wheel"
      onclick={() => store.setSetting("note_size", s)}>A</button
    >
  {/each}
  <span class="sep" aria-hidden="true"></span>
  </span>
  {/if}
  <button
    class="size help"
    class:on={helpMenu.open}
    data-tour="help"
    aria-label={helpName}
    aria-haspopup="menu"
    aria-expanded={helpMenu.open}
    data-tip={helpName}
    data-tip-keys="F1"
    onclick={toggle}><Icon name="help" size={17} stroke={1.7} /></button
  >
</div>
</div>
{#if helpMenu.open && at}
  <Menu
    anchor={at}
    {items}
    label={helpName}
    onClose={() => {
      helpMenu.open = false;
      closedAt = performance.now();
    }}
  />
{/if}

<style>
  .corner {
    position: absolute;
    right: 22px;
    bottom: 16px;
    z-index: 15;
    display: flex;
    align-items: center;
    gap: 8px;
    transition: opacity 0.18s, visibility 0s;
  }
  .sizes,
  .to-archive {
    border: 1px solid var(--line);
    background: var(--card);
    box-shadow: var(--card-shadow);
  }
  /* (Quiet until it is pointed at, by its ink: its paper is whole, no card's words show through it.) */
  .sizes:not(:hover, :focus-within, .open) .size:not(.on) {
    color: color-mix(in srgb, var(--soft) 80%, var(--card));
  }
  .sizes {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    padding: 3px;
    border-radius: 10px;
  }
  /* (Easing to its new width: what doesn't fit yet is cut at its left, "?" stays put.) */
  .sizes:global(.easing) {
    overflow: clip;
  }
  .part {
    flex: none;
    display: flex;
    align-items: center;
    gap: 2px;
  }
  /* On a Wall, cards pass under the corner: it has the dock's opaque backing and shadow. */
  .on-wall .sizes,
  .on-wall .to-archive {
    border-color: transparent;
    box-shadow: var(--pop-shadow);
  }
  /* As tall as the sizes beside it (28px buttons in 3px of padding and a 1px edge). */
  .to-archive {
    height: 36px;
    padding: 0 12px 0 10px;
    border-radius: 10px;
    color: var(--muted);
    font-size: var(--t-sm);
    display: flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    transition: opacity 0.18s, visibility 0s, color 0.15s;
  }
  .to-archive:hover,
  .to-archive:focus-visible {
    color: var(--ink);
  }
  .count {
    display: none;
  }
  /* A narrow window: its icon alone, a square as tall as the sizes, the count on its corner (the
     tooltip names it). */
  @container shell (max-width: 480px) {
    .to-archive {
      position: relative;
      width: 36px;
      padding: 0;
      justify-content: center;
    }
    /* (A touch down and left of the middle, its corner clear for the count.) */
    .to-archive :global(svg) {
      width: 16px;
      height: 16px;
      translate: -2px 2px;
    }
    .words {
      display: none;
    }
    .count {
      position: absolute;
      top: 2px;
      right: 2px;
      display: block;
      min-width: 14px;
      height: 14px;
      padding: 0 4px;
      border-radius: 7px;
      background: var(--soft);
      color: var(--card);
      font-size: 10px;
      font-weight: 700;
      line-height: 14px;
      text-align: center;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 0 0 2px var(--card);
    }
  }
  /* While a note's or a task's menu is open, the sizes step aside: the menu may reach down to
     this corner (`aside`: a count the menus hold, lib/cornerAside; `.under:has(.menu-open)` made
     each restyle of the corner look through the whole board). */
  /* While a line is carried, the "+ New note" card may reach down to this corner (Board.svelte):
     it steps aside, without moving. */
  /* (Out of the keyboard's way too, once faded: `visibility`, never a Tab stop no one sees. Two
     rules, never one list: the build would join them in an `:is()` that every element of the
     board is tried against on each restyle.) */
  .corner.hushed {
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
    transition: opacity 0.18s, visibility 0s 0.18s;
  }
  .corner.aside:not(.hushed) {
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.18s, visibility 0s 0.18s;
  }
  .size {
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--soft);
    font-family: var(--serif);
    font-weight: 600;
    line-height: 28px;
    cursor: pointer;
    transition: background-color 0.18s, color 0.18s;
  }
  .s0 {
    font-size: 12px;
  }
  .s1 {
    font-size: 15px;
  }
  .s2 {
    font-size: 19px;
  }
  .size:hover {
    color: var(--ink);
    background: var(--hover);
  }
  .sep {
    width: 1px;
    height: 16px;
    margin: 0 3px;
    background: var(--line);
  }
  .help {
    display: grid;
    place-items: center;
    color: var(--icon);
  }
  .size.on {
    background: var(--chip);
    color: var(--ink);
  }
</style>
