<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A folder open: what it holds, as cards in the board's columns: its boards first ("Board · 3
  // notes" and a dot in each note's colour), then its folders (their icon by what they hold, "2
  // boards · 1 folder" or "Empty"). A click, or Enter, goes in. An empty folder says so, calmly.
  // After the cards, a dashed "New board" card: its name is typed on a card in its place (a
  // right-click on the empty space offers New folder too); a card's right-click gives its menu
  // (Rename types the name on the card itself). Shift+F10 or the Menu key, on a card, too.
  import { untrack } from "svelte";
  import { flip } from "svelte/animate";
  import Icon from "../Icon.svelte";
  import { signOfBoard } from "../../lib/kindSigns.svelte";
  import NameField from "./NameField.svelte";
  import { placeUi } from "../../lib/placeUi.svelte";
  import { fromKeys } from "../../lib/rightclick.svelte";
  import { store } from "../../lib/store.svelte";
  import { look } from "../../lib/look.svelte";
  import { swatchOf } from "../../lib/palette";
  import { childrenOf } from "../../lib/places";
  import { boardWords, folderIcon, holdsWords, pushWidth } from "../../lib/placeNav";
  import { GLIDE, reduced, fadeQuick } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Place } from "../../lib/types";

  let { folder }: { folder: Place } = $props();
  const uid = $props.id();

  /** As the board's columns (Board.svelte): at least 248 px each, 247 once pages exist, 18 px apart. */
  const GAP = 18;
  const MIN_COL = 248;
  let minCol = $derived(MIN_COL - (store.begun ? 1 : 0));
  /** At most this many dots on a board's card. */
  const DOTS = 12;

  let width = $state(0);
  // (While the tree pushes the board aside, the cards take at once the columns of the width the
  // board is going to, as the board's notes do.)
  let goingTo = $state<number | null>(null);
  $effect.pre(() => {
    const by = store.boardHold;
    untrack(() => {
      goingTo = pushWidth(width, by, store.zoom, minCol);
    });
  });
  let cols = $derived(Math.max(1, Math.floor(((goingTo ?? width) + GAP) / (minCol + GAP))));

  let inside = $derived(childrenOf(store.places, folder.space, folder.id).filter((p) => store.shown.has(p.id)));
  const kids = (p: Place) => childrenOf(store.places, p.space, p.id).filter((c) => store.shown.has(c.id));

  // ---- Making and renaming on the cards ----
  let draft = $derived(placeUi.draft?.at === "cards" && placeUi.draft.parent === folder.id ? placeUi.draft : null);
  let renaming = $derived(placeUi.renaming?.at === "cards" ? placeUi.renaming.id : null);
  let problem = $state("");
  $effect.pre(() => {
    void renaming;
    void draft?.n;
    problem = "";
  });
  /** A card's menu (or the empty space's): at the pointer, or from the keyboard at the card. */
  function menu(e: MouseEvent, p: Place | null) {
    if (e.defaultPrevented) return;
    if (p == null && (e.target as HTMLElement).closest(".cell, input")) return;
    e.preventDefault();
    let at = { x: e.clientX, y: e.clientY };
    if (fromKeys(e) && p) {
      const b = (e.target as HTMLElement).closest(".card")?.getBoundingClientRect();
      if (b) at = { x: b.left + 16, y: b.bottom - 6 };
    }
    placeUi.openMenu(at, p ? { kind: "place", place: p, at: "cards" } : { kind: "empty", space: folder.space, parent: folder.id, at: "cards" });
  }
  // A card made comes in; one that goes fades (the others glide into its room: flip).
  let madeUntil = 0;
  let seen = untrack(() => store.places);
  $effect.pre(() => {
    const p = store.places;
    if (p !== seen) {
      seen = p;
      madeUntil = performance.now() + 600;
    }
  });
  function cardIn(_n: Element, { id }: { id: number }) {
    // (A name field always comes in; a card only when one was just made, not from its field.)
    const field = id < 0;
    if (reduced() || (!field && (performance.now() > madeUntil || placeUi.made === String(id) || !!draft))) return { duration: 0 };
    return { duration: 260, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `opacity:${t};transform:scale(${0.96 + 0.04 * t})` };
  }
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);

  // A new number of columns: the cards glide to their new places.
  let grid = $state<HTMLElement>();
  let before: Map<Element, DOMRect> | null = null;
  $effect.pre(() => {
    void cols;
    untrack(() => {
      before = grid ? new Map([...grid.children].map((el) => [el, el.getBoundingClientRect()])) : null;
    });
  });
  $effect(() => {
    void cols;
    untrack(() => {
      const was = before;
      before = null;
      if (!was || !grid || reduced()) return;
      let k = 0;
      for (const el of grid.children) {
        const a = was.get(el);
        if (!a) continue;
        const b = el.getBoundingClientRect();
        const dx = a.left - b.left;
        const dy = a.top - b.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 420, delay: Math.min(k++, 8) * 40, easing: GLIDE, fill: "backwards" });
      }
    });
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (its right-click: New board, New folder, also in the tree) -->
<div class="folder" bind:clientWidth={width} oncontextmenu={(e) => menu(e, null)}>
  {#if !inside.length && !draft}
    <p class="empty">{t("This folder is empty.")}</p>
  {/if}
  <div class="cards" class:alone={!inside.length && !draft} bind:this={grid} style:grid-template-columns={inside.length || draft ? `repeat(${cols}, minmax(0, 1fr))` : null} role="group" aria-label={t("In {name}", { name: folder.name })}>
    {#each inside as p (p.id)}
      {@const editing = renaming === p.id}
      {@const k = p.kind === "folder" ? kids(p) : []}
      {@const b = k.filter((c) => c.kind === "board").length}
      {@const notes = p.kind === "board" ? store.notesOn(p.id) : []}
      <div class="cell" animate:flip={{ duration: reduced() ? 0 : 360, easing: ease }} in:cardIn={{ id: p.id }} out:fadeQuick={{ duration: 160 }}>
        <svelte:element
          this={editing ? "div" : "button"}
          class="card"
          class:editing
          class:lit={placeUi.flash?.key === String(p.id)}
          data-place={p.id}
          role={editing ? "group" : undefined}
          onclick={() => !editing && store.goPlace(p.id)}
          oncontextmenu={(e: MouseEvent) => !editing && menu(e, p)}
        >
          <span class="tile"><Icon name={p.kind === "board" ? (signOfBoard(p.id) ?? "board") : folderIcon(b, k.length - b)} size={20} stroke={1.6} /></span>
          <span class="words">
            {#if editing}
              <span class="name">
                <NameField
                  value={p.name}
                  placeholder={p.kind === "board" ? t("Board name") : t("Folder name")}
                  label={p.kind === "board" ? t("Board name") : t("Folder name")}
                  problem={(n) => placeUi.renameProblem(p.id, n)}
                  onProblem={(w) => (problem = w)}
                  onSave={(n) => placeUi.saveRename(n)}
                  onCancel={() => placeUi.cancelRename()}
                  describedby="{uid}-problem"
                />
              </span>
            {:else}
              <span class="name">{p.name}</span>
            {/if}
            <span class="meta">
              {#if editing && problem}
                <span class="what problem" id="{uid}-problem" data-tip={problem} data-tip-cut>{problem}</span>
              {:else if p.kind === "board"}
                <span class="what">{boardWords(notes.length)}</span>
                {#if notes.length}
                  <span class="dots" aria-hidden="true">
                    {#each notes.slice(0, DOTS) as n (n.id)}
                      {@const tone = look.dark ? swatchOf(n, store.custom).dark : swatchOf(n, store.custom).light}
                      <span style:background={tone.dot}></span>
                    {/each}
                  </span>
                {/if}
              {:else}
                <span class="what">{holdsWords(b, k.length - b)}</span>
              {/if}
            </span>
          </span>
        </svelte:element>
      </div>
    {/each}
    {#if draft}
      {@const d = draft}
      <div class="cell" in:cardIn={{ id: -1 }}>
        <div class="card editing" role="group" aria-label={d.kind === "folder" ? t("New folder") : t("New board")}>
          <span class="tile"><Icon name={d.kind === "folder" ? "folder-empty" : "board"} size={20} stroke={1.6} /></span>
          <span class="words">
            <span class="name">
              {#key d.n}
                <NameField
                  placeholder={d.kind === "folder" ? t("Folder name") : t("Board name")}
                  label={d.kind === "folder" ? t("New folder") : t("New board")}
                  problem={(n) => placeUi.draftProblem(n)}
                  onProblem={(w) => (problem = w)}
                  onSave={(n) => placeUi.saveDraft(n)}
                  onCancel={() => placeUi.cancelDraft()}
                  describedby="{uid}-problem"
                />
              {/key}
            </span>
            <span class="meta"><span class="what" class:problem={!!problem} id="{uid}-problem" data-tip={problem || undefined} data-tip-cut>{problem || (d.kind === "folder" ? t("Empty (folder)") : boardWords(0))}</span></span>
          </span>
        </div>
      </div>
    {:else}
      <div class="cell">
        <button class="card new" onclick={() => placeUi.startNew("board", { at: "cards", parent: folder.id, space: folder.space })}>
          <Icon name="plus" size={15} stroke={1.9} />
          <span class="new-words">{t("New board")}</span>
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .folder {
    width: 100%;
  }
  .cards {
    display: grid;
    gap: 18px;
    align-items: stretch;
  }
  /* An empty folder: its words, then the New board card under them, in the middle. */
  .cards.alone {
    grid-template-columns: minmax(0, 300px);
    justify-content: center;
    margin-top: var(--s4);
  }
  .cell {
    display: flex;
    min-width: 0;
  }
  .cell > :global(.card) {
    flex: 1;
  }
  /* A card: Dobo's paper, a tile with its icon, its name in the titles' serif, what it holds. */
  .card {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
    min-height: 74px;
    padding: var(--s3) var(--s4) var(--s3) var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition:
      transform 0.2s var(--ease-out),
      border-color 0.15s,
      box-shadow 0.2s var(--ease-out);
  }
  .card:hover {
    transform: translateY(-1px);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
    box-shadow: var(--card-shadow), 0 6px 16px rgba(40, 28, 12, 0.07);
  }
  .card:active:not(.editing) {
    transform: translateY(0) scale(0.99);
  }
  /* A name being typed on it: still, the field in the name's place. */
  .card.editing {
    cursor: default;
    transform: none;
  }
  .card.editing .name {
    display: flex;
    overflow: visible;
  }
  .card.editing .name :global(input) {
    /* Exactly where the name sits: as tall as its line and 2 px each way, the margins taking
       that back (nothing moves), its words where the name's are; the focus ring inside it,
       clear of the line under it. */
    height: calc(1.25em + 4px);
    margin-block: -2px;
    padding-block: 0;
    line-height: 1.25;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.005em;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--focus-ring) 45%, transparent);
  }
  .card.editing .name :global(input[aria-invalid="true"]) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--late-ink) 35%, transparent);
  }
  /* (On one line, cut, the whole of it in its tip: the card, and the row of cards, never grow
     while a name is typed.) */
  .what.problem {
    color: var(--late-ink);
  }
  /* Just made (a folder) or moved here: lit a moment. */
  .card.lit {
    animation: card-lit 1.4s var(--ease-glide);
  }
  @keyframes card-lit {
    0%,
    30% {
      border-color: color-mix(in srgb, var(--accent) 60%, var(--line));
      box-shadow: var(--card-shadow), 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
    }
  }
  /* "+ New board": dashed, as the board's "+ New note" card. */
  .card.new {
    position: relative;
    justify-content: center;
    gap: var(--s2);
    border-color: transparent;
    background: color-mix(in srgb, var(--card) 70%, transparent);
    box-shadow: none;
    color: var(--icon);
  }
  .card.new::before {
    content: "";
    position: absolute;
    inset: -1px;
    border: 1.5px dashed var(--box);
    border-radius: inherit;
    pointer-events: none;
    transition: border-color 0.15s;
  }
  .card.new:hover {
    transform: none;
    border-color: transparent;
    background: var(--card);
    box-shadow: none;
    color: var(--ink);
  }
  .card.new:hover::before {
    border-color: color-mix(in srgb, var(--ink) 30%, var(--box));
  }
  .new-words {
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    color: var(--muted);
    transition: color 0.15s;
  }
  .card.new:hover .new-words {
    color: var(--soft);
  }
  .card:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .tile {
    flex: none;
    width: 42px;
    height: 42px;
    border-radius: 10px;
    background: var(--chip);
    color: var(--icon);
    display: grid;
    place-items: center;
  }
  .words {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 2px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.005em;
  }
  /* What it holds, then (a board) a dot in each note's colour, as many as fit. */
  .meta {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .what {
    flex: none;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dots {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    height: 7px;
    overflow: hidden;
  }
  .dots span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .empty {
    width: fit-content;
    margin: var(--s4) auto 0;
    padding: 6px 14px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--ground) 88%, transparent);
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    color: var(--muted);
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
