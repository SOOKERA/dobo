<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Where you are, over the board, when a board or folder other than the main one is open:
  // ‹ Back (one level up; from the top level, the main board), then the path: the main board's
  // name › its folders › where you are (in the titles' serif; the rest can be clicked). A long
  // path folds its middle into "…" first (the folder you're in stays longest); the current name
  // shortens last. The path slides with the board: in from the right going deeper, from the left
  // going back up (`dir`). A right-click on a part opens its menu (the board's: Customise this
  // board…, Rename…). A board's bar ends with its switch, "Columns · Wall" (never a folder's: a
  // folder shows boards, not notes); on its Wall, Back goes back to the columns.
  import Icon from "../Icon.svelte";
  import WallSwitch from "../wall/WallSwitch.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { barFit } from "../../lib/wallView";
  import { placeKey } from "../../lib/placeNav";
  import { store } from "../../lib/store.svelte";
  import { placeUi } from "../../lib/placeUi.svelte";
  import { mainBoardName, pathOf } from "../../lib/places";
  import { foldedCrumbs } from "../../lib/placeNav";
  import { placeIn, placeOut } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Place } from "../../lib/types";

  let { place, dir = 1 }: { place: Place; dir?: number } = $props();

  let board = $derived(place.kind === "board");
  /** This board's Wall is the side showing. */
  let onWall = $derived(board && wallUi.on === placeKey(place.id));

  interface Crumb {
    key: string;
    label: string;
    go: () => void;
  }
  let crumbs = $derived<Crumb[]>([
    {
      key: "main",
      // (In All, its top: both main boards, where Back goes from the top level too.)
      label: store.view === "all" ? t("All") : mainBoardName(place.space),
      go: () => store.goPlace(null),
    },
    ...pathOf(store.places, place.id).map((p) => ({ key: String(p.id), label: p.name, go: () => store.goPlace(p.id) })),
  ]);

  /** A part's right-click menu: the main board's (not in All, where it stands for both), or the
   * board's or folder's. */
  function menu(e: MouseEvent, key: string) {
    const at = { x: e.clientX, y: e.clientY };
    if (key === "main") {
      if (store.view === "all") return;
      e.preventDefault();
      placeUi.openMenu(at, { kind: "main", space: place.space });
      return;
    }
    const p = store.places.find((x) => String(x.id) === key);
    if (!p) return;
    e.preventDefault();
    placeUi.openMenu(at, { kind: "place", place: p, at: "tree", path: true });
  }

  // ---- Folding a long path (measured on an unseen copy of the whole of it) ----
  let room = $state(0);
  let measure = $state<HTMLElement>();
  let widths = $state<number[]>([]);
  let sepW = $state(16);
  let dotsW = $state(14);
  let whole = $state(0);
  $effect(() => {
    void crumbs;
    const m = measure;
    if (!m) return;
    const read = () => {
      widths = [...m.querySelectorAll<HTMLElement>("[data-w]")].map((el) => el.getBoundingClientRect().width);
      sepW = m.querySelector<HTMLElement>(".sep")?.getBoundingClientRect().width ?? 16;
      dotsW = m.querySelector<HTMLElement>(".dots-w")?.getBoundingClientRect().width ?? 14;
      // (The whole path, unfolded: a board's bar is as wide as that, when there is room.)
      whole = m.getBoundingClientRect().width - dotsW - GAP;
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(m);
    return () => ro.disconnect();
  });
  /** The gap on each side of a separator (CSS). */
  const GAP = 6;
  /** The path's backing: its padding and edge on each side (CSS). */
  const INSET = 2 * 12 + 2;
  /** The bar's gap between Back, the path and the switch (CSS `--s3`). */
  const BAR_GAP = 12;
  let hidden = $derived(widths.length === crumbs.length ? foldedCrumbs(widths, room - INSET, sepW + 2 * GAP, dotsW) : []);
  // (A board's bar, its switch beside the path: the room the path has is the bar's, less Back and
  // the switch. As it runs out, the name stays whole longest (`barFit`): the path folds, the side
  // not showing becomes its icon, the path is the name alone, then both sides are icons. The
  // switch's widths are read on unseen copies, so the one shown never measures itself.)
  let barW = $state(0);
  let backW = $state(0);
  let switches = $state<HTMLElement>();
  let switchWs = $state<[number, number, number]>([0, 0, 0]);
  $effect(() => {
    const m = switches;
    if (!m) return;
    const read = () => {
      const w = [...m.children].map((el) => el.getBoundingClientRect().width);
      if (w.length === 3) switchWs = [w[0], w[1], w[2]];
    };
    read();
    const ro = new ResizeObserver(read);
    for (const el of m.children) ro.observe(el);
    return () => ro.disconnect();
  });
  let fits = $derived.by(() => {
    const n = widths.length;
    if (!board || n !== crumbs.length || barW <= 0 || !switchWs[0]) return { level: 0 as const, alone: false };
    return barFit({ bar: barW, back: backW, gaps: 2 * BAR_GAP, inset: INSET, parts: widths, sep: sepW + 2 * GAP, dots: dotsW, switches: switchWs });
  });
  /** A board's bar too narrow even for its first part, "…" and its name: its name alone, whole
   * when it can be (Back still goes up a level; the tree has the rest). */
  let alone = $derived(fits.alone);
  let shown = $derived.by(() => {
    if (alone) return [{ ...crumbs[crumbs.length - 1], more: "" }];
    if (!hidden.length) return crumbs.map((c) => ({ ...c, more: "" }));
    const mid = hidden.map((i) => crumbs[i]);
    const dots = { key: "dots", label: "…", go: mid[mid.length - 1].go, more: mid.map((c) => c.label).join(" › ") };
    return [{ ...crumbs[0], more: "" }, dots, ...crumbs.slice(hidden[hidden.length - 1] + 1).map((c) => ({ ...c, more: "" }))];
  });
</script>

<nav class="bar" aria-label={t("You are here")} bind:clientWidth={barW}>
  <button class="back" bind:offsetWidth={backW} data-tip={onWall ? t("Back to the columns") : t("Back")} data-tip-keys="Alt+Left|Backspace|Mouse back" onclick={() => (onWall ? wallUi.pick("columns") : store.placeBack())}>
    <Icon name="chev-left" size={15} stroke={2.2} /><span>{t("Back")}</span>
  </button>
  <div class="where" class:hugs={board} style:flex-basis={board ? (alone ? `${Math.ceil(widths[widths.length - 1] + INSET)}px` : whole > 0 ? `${Math.ceil(whole + INSET)}px` : "auto") : null} bind:clientWidth={room}>
    {#key place.id}
      <div class="path" in:placeIn={{ dir }} out:placeOut={{ dir }}>
        {#each shown as c, i (c.key)}
          {@const last = i === shown.length - 1}
          {#if i}<span class="sep" aria-hidden="true">›</span>{/if}
          {#if last}
            <!-- svelte-ignore a11y_no_static_element_interactions (a shortcut: the tree's row has the same menu, by the keyboard too) -->
            <span class="crumb now" aria-current="page" data-tip={c.label} data-tip-cut oncontextmenu={(e) => menu(e, c.key)}>{c.label}</span>
          {:else}
            {@const drop = i === 0 ? (store.view === "all" ? "main:*" : `main:${place.space}`) : undefined}
            <button
              class="crumb"
              class:dots={c.key === "dots"}
              class:first={i === 0}
              class:drop={drop != null && placeUi.carry?.over === drop}
              data-note-drop={drop}
              data-tip={c.more || t("Go to {label}", { label: c.label })}
              aria-label={c.more || undefined}
              oncontextmenu={(e) => menu(e, c.key)}
              onclick={c.go}>{c.label}</button
            >
          {/if}
        {/each}
      </div>
    {/key}
    <!-- The whole path, unseen, to know what fits. -->
    <div class="path measure" aria-hidden="true" bind:this={measure}>
      {#each crumbs as c, i (c.key)}
        {#if i}<span class="sep">›</span>{/if}<span class="crumb" class:now={i === crumbs.length - 1} data-w>{c.label}</span>
      {/each}
      <span class="crumb dots-w">…</span>
    </div>
  </div>
  {#if board}
    <span class="side" data-tour="wall"><WallSwitch on={onWall} level={fits.level} board={placeKey(place.id)} /></span>
    <!-- The switch at its three widths, unseen, to know which fits. -->
    <div class="switches" aria-hidden="true" inert bind:this={switches}>
      <WallSwitch on={onWall} level={0} board={placeKey(place.id)} /><WallSwitch on={onWall} level={1} board={placeKey(place.id)} /><WallSwitch on={onWall} level={2} board={placeKey(place.id)} />
    </div>
  {/if}
</nav>

<style>
  .bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: 34px;
  }
  .switches {
    position: absolute;
    left: 0;
    top: 0;
    display: flex;
    width: max-content;
    visibility: hidden;
    pointer-events: none;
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
    transition: background-color 0.15s, color 0.15s, border-color 0.15s;
  }
  .back:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .where {
    position: relative;
    flex: 1;
    min-width: 0;
    display: grid;
  }
  /* (A board's: as wide as its path, the switch right after it.) */
  .where.hugs {
    flex-grow: 0;
  }
  .side {
    flex: none;
    display: flex;
  }
  .where > .path {
    grid-area: 1 / 1;
  }
  /* The path on a soft backing like the Back button's (the same height, edge and shadow), so it
     reads on any board's look: cork, felt, a painting, a picture. */
  .where > .path:not(.measure) {
    justify-self: start;
    max-width: 100%;
    box-sizing: border-box;
    padding: 2px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    box-shadow: var(--card-shadow);
  }
  .path {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;
  }
  .measure {
    position: absolute;
    left: 0;
    top: 0;
    visibility: hidden;
    pointer-events: none;
    width: max-content;
  }
  .crumb {
    min-width: 0;
    flex: 0 100000 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--t-md);
    color: var(--muted);
    cursor: pointer;
    text-align: left;
  }
  /* A note carried over the main board's part: it can go there (lit as the tree's rows are). */
  .crumb.drop {
    overflow: visible;
    border-radius: 5px;
    color: var(--ink);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    box-shadow:
      0 0 0 5px color-mix(in srgb, var(--accent) 12%, transparent),
      0 0 0 6.5px color-mix(in srgb, var(--accent) 50%, transparent);
  }
  /* The main board's name (All, Work, Personal: short and fixed) is never cut nor padded: the
     folders and "…" take the squeeze, then where you are. */
  .crumb.first {
    flex: none;
    min-width: 0;
  }
  .crumb.dots {
    flex: none;
  }
  button.crumb:hover {
    color: var(--ink);
    text-decoration: underline;
    text-underline-offset: 3px;
    text-decoration-thickness: 1px;
  }
  button.crumb:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
    border-radius: 3px;
  }
  /* Where you are: the titles' serif; it shortens only when nothing else can. */
  .crumb.now {
    flex: 0 1 auto;
    font-family: var(--serif);
    font-size: 20px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--ink);
    cursor: default;
  }
  .sep {
    flex: none;
    font-size: var(--t-md);
    color: color-mix(in srgb, var(--ink) 34%, transparent);
  }
</style>
