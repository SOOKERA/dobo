<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The main board's Wall has no path bar (the main board has none): this small bar gives it its
  // visible Back (to the columns), its name as the tree says it (Work, Personal), and the switch.
  // As a board's path bar: the same Back, the same backing, the same heights, and the same way
  // to keep the name whole as room runs out (`barFit`: the switch's sides become icons first).
  import Icon from "../Icon.svelte";
  import WallSwitch from "./WallSwitch.svelte";
  import { mainKey } from "../../lib/placeNav";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { mainBoardName } from "../../lib/places";
  import { barFit } from "../../lib/wallView";
  import { t } from "../../lib/i18n.svelte";
  import type { Space } from "../../lib/types";

  let { space }: { space: Space } = $props();

  /** The name's backing: its padding and edge on each side (CSS). */
  const INSET = 2 * 12 + 2;
  /** The bar's gap between Back, the name and the switch (CSS `--s3`). */
  const BAR_GAP = 12;
  let barW = $state(0);
  let backW = $state(0);
  let measure = $state<HTMLElement>();
  let nameW = $state(0);
  let switchWs = $state<[number, number, number]>([0, 0, 0]);
  $effect(() => {
    const m = measure;
    if (!m) return;
    const read = () => {
      const [name, ...sw] = [...m.children].map((el) => el.getBoundingClientRect().width);
      nameW = name ?? 0;
      if (sw.length === 3) switchWs = [sw[0], sw[1], sw[2]];
    };
    read();
    const ro = new ResizeObserver(read);
    for (const el of m.children) ro.observe(el);
    return () => ro.disconnect();
  });
  let level = $derived(barW > 0 && nameW > 0 && switchWs[0] ? barFit({ bar: barW, back: backW, gaps: 2 * BAR_GAP, inset: INSET, parts: [nameW], sep: 0, dots: 0, switches: switchWs }).level : 0);
</script>

<nav class="bar" aria-label={t("You are here")} bind:clientWidth={barW}>
  <button class="back" bind:offsetWidth={backW} data-tip={t("Back to the columns")} data-tip-keys="Alt+Left|Backspace|Mouse back" onclick={() => wallUi.pick("columns")}>
    <Icon name="chev-left" size={15} stroke={2.2} /><span>{t("Back")}</span>
  </button>
  <span class="name">{mainBoardName(space)}</span>
  <WallSwitch on={true} {level} board={mainKey(space)} />
  <!-- The name whole and the switch at its three widths, unseen, to know what fits. -->
  <div class="measure" aria-hidden="true" inert bind:this={measure}>
    <span class="name">{mainBoardName(space)}</span><WallSwitch on={true} level={0} board={mainKey(space)} /><WallSwitch on={true} level={1} board={mainKey(space)} /><WallSwitch on={true} level={2} board={mainKey(space)} />
  </div>
</nav>

<style>
  .bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: 34px;
  }
  .back {
    flex: none;
    display: flex;
    align-items: center;
    gap: 3px;
    height: 30px;
    padding: 0 11px 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      background-color 0.15s,
      color 0.15s,
      border-color 0.15s;
  }
  .back:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .measure {
    position: absolute;
    left: 0;
    top: 0;
    display: flex;
    width: max-content;
    visibility: hidden;
    pointer-events: none;
  }
  /* (Its words alone: the backing is `INSET`.) */
  .measure > .name {
    padding: 0;
    border: 0;
  }
  /* The name on the path's backing, in the titles' serif. */
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    box-shadow: var(--card-shadow);
    font-family: var(--serif);
    font-size: 20px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--ink);
  }
</style>
