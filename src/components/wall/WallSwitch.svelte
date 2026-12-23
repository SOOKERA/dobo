<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Columns · Wall": a board's two sides. In a board's path bar (after where you are), in the
  // main board's Wall bar, and, for the main board in its columns, at the right of the Inbox's
  // head. The side showing is filled with the ink. As room runs out (`level`, lib/wallView
  // `barFit`): 1, the side not showing shows its icon alone; 2, both do (the side showing keeps its
  // ink). Their names stay for screen readers and in their tips. Hovered or focused, the board's
  // Wall is made ready out of sight, so the glide that follows is smooth the first time too.
  // "Page · Columns · Wall" where the board has a page (`page`: null, it has none to show): the same
  // switch, its page's side first; turned by `sides` (lib/sides.svelte.ts) then.
  // After "Wall", its quiet count (W2b, WallCount: its pictures, words and zones; none, nothing),
  // and, hovered, a card with some of its pictures in the place of the button's tooltip.
  import Icon from "../Icon.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { t } from "../../lib/i18n.svelte";
  import WallCount from "./WallCount.svelte";
  import { wall } from "../../lib/wall.svelte";
  import { wallButtonName, wallCount } from "../../lib/wallPics";
  import type { SwitchLevel } from "../../lib/wallView";
  import { sides, type Side } from "../../lib/sides.svelte";
  import { widen } from "../../lib/motion";

  let {
    on: wallOn,
    level = 0,
    small = false,
    board = null,
    page = null,
  }: {
    on: boolean;
    level?: SwitchLevel;
    small?: boolean;
    /** The board's key (its count; none: no count). */
    board?: string | null;
    /** A board that has a page: whether its page is the side showing (null: no page to show). */
    page?: boolean | null;
  } = $props();
  let on = $derived(wallOn && !page);
  let columnsOn = $derived(!wallOn && !page);
  const pick = (side: Side) => (board && !/^main:/.test(board) ? sides.pick(side) : wallUi.pick(side === "wall" ? "wall" : "columns"));
  let counted = $derived(board ? wallCount(wall.itemsOf(board)).total : 0);
  let wallBtn = $state<HTMLElement>();
  let wallTip = $derived(on ? t("Wall") : t("Show the Wall"));
  /** Each side as its icon alone. */
  let barePage = $derived(level === 2 || (level === 1 && !page));
  let bareColumns = $derived(level === 2 || (level === 1 && !columnsOn));
  let bareWall = $derived(level === 2 || (level === 1 && !on));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (hovered: made ready; the buttons take the keys) -->
<div class="switch" class:small role="group" aria-label={page == null ? t("Columns or Wall") : t("Page, columns or wall")} onpointerenter={() => wallUi.warm()} onfocusin={() => wallUi.warm()}>
  {#if page != null}
    <button class:on={page} class:bare={barePage} aria-pressed={page} aria-label={t("Page")} data-tip={page ? t("Page") : t("Show the page")} transition:widen={{ gap: 2 }} onclick={() => pick("page")}
      ><Icon name="page" size={15} /><span class="word" aria-hidden="true">{t("Page")}</span></button
    >
  {/if}
  <button class:on={columnsOn} class:bare={bareColumns} aria-pressed={columnsOn} aria-label={t("Columns")} data-tip={on ? t("Back to the columns") : page ? t("Show the columns") : t("Columns")} data-tip-keys={page ? null : "Ctrl+Shift+W"} onclick={() => pick("columns")}
    ><Icon name="columns" size={15} /><span class="word" aria-hidden="true">{t("Columns")}</span></button
  >
  <button class:on class:bare={bareWall} class:counted={counted > 0} bind:this={wallBtn} aria-pressed={on} aria-label={wallButtonName(counted, t)} data-tip={counted ? null : wallTip} data-tip-keys={counted ? null : "Ctrl+Shift+W"} onclick={() => pick("wall")}
    ><Icon name="wall" size={15} /><span class="word" aria-hidden="true">{t("Wall")}</span>{#if board}<WallCount {board} anchor={wallBtn} label={wallTip} keys="Ctrl+Shift+W" bare={bareWall} />{/if}</button
  >
</div>

<style>
  /* As the path's backing beside it: the same height, edge and shadow. */
  .switch {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 30px;
    box-sizing: border-box;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    box-shadow: var(--card-shadow);
  }
  button {
    height: 24px;
    padding: 0 10px 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: 13.5px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.2s var(--ease-out),
      color 0.2s var(--ease-out);
  }
  button:hover {
    color: var(--ink);
    background: var(--hover);
  }
  button.on {
    background: var(--ink);
    color: var(--ground);
    font-weight: 600;
    cursor: default;
  }
  button > :global(svg) {
    flex: none;
  }
  /* (A side as its icon alone, in a narrow bar: a square.) */
  button.bare {
    width: 28px;
    padding: 0;
    justify-content: center;
  }
  button.bare .word {
    display: none;
  }
  /* (Its icon and its count: as wide as they are.) */
  button.bare.counted {
    width: auto;
    padding: 0 8px 0 7px;
    gap: 5px;
  }
  .small button.bare.counted {
    width: auto;
  }
  /* In the Inbox's head: a soft chip, as the Boards chip at its other end. */
  .switch.small {
    box-shadow: none;
    background: var(--chip);
    border-color: color-mix(in srgb, var(--box) 70%, transparent);
  }
  .small button {
    font-size: 13px;
  }
  .small button.bare {
    width: 26px;
  }
</style>
