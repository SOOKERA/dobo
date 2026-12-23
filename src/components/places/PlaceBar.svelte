<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Where you are, over the board, when a board or folder other than the main one is open:
  // ‹ Back (one level up; from the top level, the main board), then the path: the main board's
  // name › its folders › where you are (in the titles' serif; the rest can be clicked). A long
  // path folds its middle into "…" first (the folder you're in stays longest); the current name
  // shortens last. The path slides with the board: in from the right going deeper, from the left
  // going back up (`dir`). A right-click on a part opens its menu (the board's: Customise this
  // board…, Rename…). A board's bar ends with its switch, "Page · Columns · Wall", its page written in
  // or not (never a folder's: a folder shows boards, not notes). Back undoes the last turn
  // of the switch first; after a link it is named, "Back to Dune"; on its Wall, it goes back to the
  // columns. Over the board's own page (`onPage`, PageView), the same bar at the same place, with the
  // page's pin and "⋯" at its right. After the switch, while the board shows and there is room, a small
  // button brings its page out beside it, dark while it is out (8-tuck).
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import WallSwitch from "../wall/WallSwitch.svelte";
  import PageTools from "../page/PageTools.svelte";
  import { page } from "../../lib/page.svelte";
  import { besideUi } from "../../lib/beside.svelte";
  import { sides, type Side } from "../../lib/sides.svelte";
  import { trail } from "../../lib/trail.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { barFit } from "../../lib/wallView";
  import { placeKey } from "../../lib/placeNav";
  import { store } from "../../lib/store.svelte";
  import { placeUi } from "../../lib/placeUi.svelte";
  import { mainBoardName, pathOf } from "../../lib/places";
  import { foldedCrumbs } from "../../lib/placeNav";
  import { fadeQuick, placeIn, placeOut, widen } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Place } from "../../lib/types";

  let { place, dir = 1, onPage = false }: { place: Place; dir?: number; /** Over the board's page: its Page side. */ onPage?: boolean } = $props();

  let board = $derived(place.kind === "board");
  /** The side lit in the switch. The bar over the board's page comes at the place of the board's own:
   * it starts on the side turned from, so the switch eases to Page as it does between the columns and
   * the Wall; the board's own, under it, is on Page too then, and eases back from it. */
  let come = $state(untrack(() => !onPage || page.side !== place.id || !sides.turned));
  $effect(() => {
    if (come) return;
    const f = requestAnimationFrame(() => (come = true));
    return () => cancelAnimationFrame(f);
  });
  let lit = $derived<Side>(onPage ? (come ? "page" : (sides.turned ?? "page")) : page.side === place.id ? "page" : wallUi.on === placeKey(place.id) ? "wall" : "columns");
  /** "Page beside" is there: not over the page itself (it goes as the switch eases there). */
  let besideBtn = $derived(board && lit !== "page" && besideUi.can(place.id));
  // (Lit while the board's own is out: a card's page over it is that card's.)
  let besideOut = $derived(besideBtn && page.aside == null && besideUi.isOut(place.id));
  let barW = $state(0);
  /** This board's Wall is the side showing. */
  let onWall = $derived(board && lit === "wall");
  /** Its switch has Page (null: no page), and whether it is the side showing. */
  let pageOn = $derived(board && (onPage || sides.has(place.id)) ? lit === "page" : null);
  /** The name ‹ says: where a link came from (in a narrow bar, only its tip). */
  let to = $derived(sides.turned || (page.aside != null && !page.open) ? null : trail.name);
  let narrow = $derived(barW > 0 && barW < 560);
  let backTip = $derived(
    to ? t("Back to {name}", { name: to }) : sides.turned === "page" ? t("Back to the page") : sides.turned === "wall" ? t("Back to the wall") : sides.turned === "columns" || onWall ? t("Back to the columns") : t("Back"),
  );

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
  /** "⋯" at the right of a page's bar, with its gap, less the scroll bar's room it stands in (CSS
   * `--gutter`). Wide, the pin is beside it: there is room then. */
  const TOOLS = 30 + BAR_GAP - 10;
  let fits = $derived.by(() => {
    const n = widths.length;
    if (!board || n !== crumbs.length || barW <= 0 || !switchWs[0]) return { level: 0 as const, alone: false };
    return barFit({ bar: barW - (onPage ? TOOLS : 0) - (besideBtn ? 30 + BAR_GAP : 0), back: backW, gaps: 2 * BAR_GAP, inset: INSET, parts: widths, sep: sepW + 2 * GAP, dots: dotsW, switches: switchWs });
  });
  /** Tight (beside its page, in a narrow panel), Back gives its word up before the name is cut ("Back" stays its
   * name and tip): the same on every side, as the button after the switch gives its place to the page's "⋯". */
  let backWide = $state(0);
  $effect(() => {
    if (!backBare) backWide = backW;
  });
  let backBare = $derived(board && barW > 0 && !!switchWs[2] && widths.length > 0 && barW - backWide - 2 * BAR_GAP - (besideBtn ? 30 + BAR_GAP : TOOLS) - switchWs[2] < widths[widths.length - 1] + INSET);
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
  <button class="back" class:bare={backBare} aria-label={backBare ? t("Back") : undefined} bind:offsetWidth={backW} data-tip={backTip} data-tip-keys={onPage ? "Alt+Left|Mouse back" : "Alt+Left|Backspace|Mouse back"} onclick={() => void sides.back()}>
    <Icon name="chev-left" size={15} stroke={2.2} /><span>{to && !narrow ? t("Back to {name}", { name: to }) : t("Back")}</span>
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
  <!-- (The switch goes as the path does, and comes with the next one's: never gone in one frame.) -->
  {#if board}
    <span class="side" data-tour={onPage ? null : "wall"} in:fadeQuick={{ delay: 120, duration: 200 }} out:fadeQuick={{ duration: 226 }}><WallSwitch on={onWall} page={pageOn} level={fits.level} board={placeKey(place.id)} /></span>
    <!-- The switch at its three widths, unseen, to know which fits. -->
    <div class="switches" aria-hidden="true" inert bind:this={switches}>
      <WallSwitch on={onWall} page={pageOn} level={0} board={placeKey(place.id)} /><WallSwitch on={onWall} page={pageOn} level={1} board={placeKey(place.id)} /><WallSwitch on={onWall} page={pageOn} level={2} board={placeKey(place.id)} />
    </div>
  {/if}
  {#if besideBtn}
    <button class="aside" class:on={besideOut} aria-pressed={besideOut} aria-label={t("Page beside")} data-tip={t("Page beside")} data-tip-keys="Ctrl+Shift+E" transition:widen={{ gap: BAR_GAP, duration: 220 }} onclick={() => besideUi.toggle(place.id)}><Icon name="beside" size={16} /></button>
  {/if}
  {#if onPage}<PageTools of={{ place: place.id }} {narrow} />{/if}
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
  .back.bare {
    padding: 0 6px;
  }
  .back.bare > span {
    display: none;
  }
  /* (A long name after a link: cut with "…", its tip says it whole.) */
  .back > span {
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  /* "Page beside": as Back, the path and the switch beside it. */
  .aside {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    box-sizing: border-box;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      background-color 0.2s var(--ease-out),
      color 0.2s var(--ease-out),
      border-color 0.2s var(--ease-out);
  }
  .aside:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .aside.on {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ground);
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
