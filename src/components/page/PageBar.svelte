<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A page's bar, as the path bar over a board (PlaceBar): ‹ Back (where it was opened from, the
  // board as it was left; after a link, named: "Back to Website"), then where the note lives: its main board › its folders and board ›
  // its name (in the titles' serif). A long path folds its middle into "…" first; narrow (docked),
  // only "…" and the name. A part goes there (the page saved, then closed). A waiting note's path is
  // the Inbox. At the right, its pin and "⋯"; read only, its button: Restore (the Archive) or Put back
  // (the Trash).
  import Icon from "../Icon.svelte";
  import PageTools from "./PageTools.svelte";
  import { trail } from "../../lib/trail.svelte";
  import { store } from "../../lib/store.svelte";
  import { mainBoardName, pathOf } from "../../lib/places";
  import { boardAround, showAwayBoard } from "../../lib/awayCards.svelte";
  import { page } from "../../lib/page.svelte";
  import { foldedCrumbs } from "../../lib/placeNav";
  import { noteTitle } from "../../lib/names";
  import { t } from "../../lib/i18n.svelte";
  import type { Note } from "../../lib/types";
  import type { Reading } from "../../lib/page.svelte";

  let { note, reading, onBack, onRestore, onAside = null }: { note: Note; reading: Reading; onBack: () => void; onRestore: () => void; /** Its button "Beside the board" (null: none). */ onAside?: (() => void) | null } = $props();

  interface Crumb {
    key: string;
    label: string;
    go: (() => void) | null;
  }
  // (Where it counts: its board, or, a note that is a board, that board, its own name said once.)
  let at = $derived(store.whereOf(note));
  let board = $derived(store.boardFor(note));
  // (A part goes to the note's own space, whatever the view showing: a page opened from Search
  // may be of the other one. The page is saved, then goes. Audit F5.)
  // (Of a board put away: the folder it goes back to; then, for a note inside it, that board, whose
  // part shows its card in the Archive or the Trash.)
  let away = $derived(boardAround(note.id));
  const folders = (id: number | null) => pathOf(store.places, id).map((p) => ({ key: String(p.id), label: p.name, go: () => goTo(p.id) }));
  let crumbs = $derived<Crumb[]>([
    { key: "main", label: mainBoardName(note.space), go: () => goMain() },
    ...(away
      ? [...folders(away.place.parent_id), ...(away.note?.id === note.id ? [] : [{ key: "away", label: away.place.name, go: () => (void page.leave(), away && showAwayBoard(away)) }])]
      : at.at === "inbox"
      ? [{ key: "inbox", label: t("Inbox"), go: () => goMain() }]
      : pathOf(store.places, board)
          .filter((p) => at.at !== "home" || p.id !== board)
          .map((p) => ({ key: String(p.id), label: p.name, go: () => goTo(p.id) }))),
    { key: "note", label: noteTitle(note), go: null },
  ]);
  function goMain() {
    if (store.view === "all" || store.view === note.space) return void store.goPlace(null);
    void page.leave();
    void store.openMainOf(note.space);
  }
  function goTo(id: number) {
    void page.leave();
    void store.goToPlace(id);
  }
  /** The name ‹ says: where a link came from (null: plain "Back"; in a narrow bar, only its tip). */
  let to = $derived(trail.name);
  let barW = $state(0);
  let backW = $state(0);
  /** Restore with its word (read while it shows it). */
  let restoreW = $state(0);
  let restoreWide = $state(0);
  $effect(() => {
    if (!restoreBare && restoreW) restoreWide = restoreW;
  });
  let narrow = $derived(barW > 0 && barW < 560);
  /** Where Back goes: the board (or its Wall) showing under the page (D1), not the note's own.
   * Audit F12. */
  let under = $derived.by(() => {
    const here = store.shownHere(store.view);
    const p = here == null ? null : store.places.find((x) => x.id === here);
    return p ? p.name : store.view === "all" ? t("All") : mainBoardName(store.view);
  });

  // ---- Folding a long path (measured on an unseen copy of the whole of it) ----
  let room = $state(0);
  let measure = $state<HTMLElement>();
  let widths = $state<number[]>([]);
  let sepW = $state(16);
  let dotsW = $state(14);
  const GAP = 6;
  /** The path's backing: its padding and edge on each side (CSS). */
  const INSET = 2 * 12 + 2;
  $effect(() => {
    void crumbs;
    const m = measure;
    if (!m) return;
    const read = () => {
      widths = [...m.querySelectorAll<HTMLElement>("[data-w]")].map((el) => el.getBoundingClientRect().width);
      sepW = m.querySelector<HTMLElement>(".sep")?.getBoundingClientRect().width ?? 16;
      dotsW = m.querySelector<HTMLElement>(".dots-w")?.getBoundingClientRect().width ?? 14;
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(m);
    return () => ro.disconnect();
  });
  let shown = $derived.by(() => {
    const all = crumbs.map((c) => ({ ...c, more: "" }));
    if (widths.length !== crumbs.length || room <= 0) return all;
    const sep = sepW + 2 * GAP;
    const hidden = foldedCrumbs(widths, room - INSET, sep, dotsW);
    const last = widths[widths.length - 1];
    // (Not even "…" and the name: the name alone, whole as long as it can be; Back still goes back.)
    const alone = dotsW + sep + last > room - INSET;
    if (!hidden.length) {
      // (Two parts, too wide: "…" and the name, as docked, never a short name cut while the main
      // board's word stays whole. Audit F10.)
      if (crumbs.length !== 2 || widths[0] + sep + widths[1] <= room - INSET) return all;
      if (alone) return [{ ...crumbs[1], more: "" }];
      return [{ key: "dots", label: "…", go: crumbs[0].go, more: crumbs[0].label }, { ...crumbs[1], more: "" }];
    }
    // (Still too wide with its first part: "…" stands for all but the name, as docked.)
    const keepFirst = widths[0] + sep + dotsW + sep + last <= room - INSET;
    const gone = keepFirst ? hidden : crumbs.slice(0, -1).map((_, i) => i);
    const mid = gone.map((i) => crumbs[i]);
    const dots = { key: "dots", label: "…", go: mid[mid.length - 1].go, more: mid.map((c) => c.label).join(" › ") };
    const rest = crumbs.slice(gone[gone.length - 1] + 1).map((c) => ({ ...c, more: "" }));
    return keepFirst ? [all[0], dots, ...rest] : alone ? rest : [dots, ...rest];
  });
  /** So narrow that the name alone would be cut beside "Restore": its icon only (its word in its tip). */
  let restoreBare = $derived(narrow && restoreWide > 0 && widths.length > 0 && barW - backW - restoreWide - 2 * 12 - INSET < widths[widths.length - 1]);
</script>

<nav class="bar" aria-label={t("You are here")} bind:clientWidth={barW}>
  <button class="back" bind:offsetWidth={backW} data-tip={to ? t("Back to {name}", { name: to }) : t("Back")} data-tip-keys="Alt+Left|Esc|Mouse back" aria-label={t("Back to {name}", { name: to ?? under })} onclick={onBack}>
    <Icon name="chev-left" size={15} stroke={2.2} /><span>{to && !narrow ? t("Back to {name}", { name: to }) : t("Back")}</span>
  </button>
  <div class="where" bind:clientWidth={room}>
    <div class="path">
      {#each shown as c, i (c.key)}
        {#if i}<span class="sep" aria-hidden="true">›</span>{/if}
        {#if !c.go}
          <span class="crumb now" aria-current="page" data-tip={c.label} data-tip-cut>{c.label}</span>
        {:else}
          <button class="crumb" class:dots={c.key === "dots"} class:first={c.key === "main"} data-tip={c.more || t("Go to {label}", { label: c.label })} aria-label={c.more || undefined} onclick={c.go}>{c.label}</button>
        {/if}
      {/each}
    </div>
    <div class="path measure" aria-hidden="true" bind:this={measure}>
      {#each crumbs as c, i (c.key)}
        {#if i}<span class="sep">›</span>{/if}<span class="crumb" class:now={i === crumbs.length - 1} data-w>{c.label}</span>
      {/each}
      <span class="crumb dots-w">…</span>
    </div>
  </div>
  {#if onAside}<button class="aside" aria-label={t("Beside the board")} data-tip={t("Beside the board")} onmousedown={(e) => e.preventDefault()} onclick={onAside}><Icon name="beside" size={16} /></button>{/if}
  {#if reading === "archive" || reading === "trash"}
    <button class="restore" class:bare={restoreBare} bind:offsetWidth={restoreW} aria-label={restoreBare ? (reading === "trash" ? t("Put back") : t("Restore")) : undefined} data-tip={restoreBare ? (reading === "trash" ? t("Put back") : t("Restore")) : undefined} onclick={onRestore}>
      <Icon name={reading === "trash" ? "undo" : "archive"} size={14} />
      <span>{reading === "trash" ? t("Put back") : t("Restore")}</span>
    </button>
  {:else if note.id >= 0}
    <PageTools of={{ note: note.id }} {narrow} />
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
  .back,
  .restore {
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
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition: background-color 0.15s, color 0.15s, border-color 0.15s;
  }
  /* (A long name after a link: cut with "…", its tip says it whole.) */
  .back > span {
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* (At the bar's right edge, where "⋯" ends on any other page: PageTools.) */
  .restore {
    gap: 6px;
    padding: 0 12px 0 10px;
    margin: 0 calc(-1 * var(--gutter)) 0 auto;
  }
  /* (As the pin and "⋯" next to it: PageTools.) */
  .aside {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition: background-color 0.15s, color 0.15s, border-color 0.15s;
  }
  .aside:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .restore.bare {
    padding: 0 8px;
  }
  .restore.bare > span {
    display: none;
  }
  .back:hover,
  .restore:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .where {
    position: relative;
    flex: 1;
    min-width: 0;
    display: grid;
  }
  .where > .path:not(.measure) {
    grid-area: 1 / 1;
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
  .crumb.first,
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
