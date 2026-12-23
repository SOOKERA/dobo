<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A note on the Wall: its holder at its spot (world px), around the very NoteCard of the board
  // (live: ticked, written, its lines carried to other cards, as on the board), or, below 50 %,
  // its far form: its colour dot, its title and a thin bar of its tasks done, readable and light
  // (a Wall of 300 notes at 25 % draws 300 of these, not 300 notes). The two forms cross-fade
  // (120 ms) when the zoom settles across the line, never mid-gesture (WallView decides): the far
  // form, light, fades in over the note or out off it; the note itself never fades (a whole note
  // fading is drawn again whole at each frame: a hundred at once stalled the Wall). Once made, the
  // note stays made while its holder is drawn, put to sleep under the far form (`data-away`,
  // skipped as the board is under its Wall): taking it apart cost more than the far form saved,
  // and turning back near is then only showing it again.
  //
  // It is moved by its head (the board's own grab spot) or its edge: a thin band round the card,
  // outside it. A click there selects it; WallView does the rest. Selected, its outline and
  // handles are drawn in it (WallSelection), so they move with it. Its menu is drawn in the
  // Wall's own layer (NoteCard, through the Wall's context set by WallView). A visitor (a note of
  // another board of the space) shows its path in its head (`from`), as the Calendar writes it.
  //
  // Pulled longer by its bottom edge (its row's height), it shows its writing under its lines
  // (WallWriting), as much as fits; a double-click there writes in it.
  import NoteCard from "../NoteCard.svelte";
  import WallSelection from "./WallSelection.svelte";
  import WallWriting from "./WallWriting.svelte";
  import type { WriterHands } from "./WallWriter.svelte";
  import { untrack } from "svelte";
  import Holder from "../style/Holder.svelte";
  import { store } from "../../lib/store.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { wall } from "../../lib/wall.svelte";
  import { look } from "../../lib/look.svelte";
  import { groundFor, swatchOf } from "../../lib/palette";
  import { noteTitle } from "../../lib/names";
  import { allDone } from "../../lib/allDone";
  import { t } from "../../lib/i18n.svelte";
  import { farNoteLabel } from "../../lib/wallFar";
  import Icon from "../Icon.svelte";
  import type { Item, Note } from "../../lib/types";
  import type { Point } from "../../lib/contextmenu";
  import type { Action } from "svelte/action";

  let {
    note,
    from = null,
    spot,
    w = spot.w,
    h = spot.h,
    short = false,
    pulls = false,
    own = false,
    writes = false,
    writeAt = null,
    landing = false,
    z,
    index,
    far,
    farPx,
    farRows,
    edge,
    menuOpen,
    menuAt,
    selected,
    zoom,
    track,
    onMenu,
    onGrab,
    onWidth,
    onPull,
    onWrite,
    onHands,
    onWritten,
    onAsk,
  }: {
    note: Note;
    /** A visitor's path ("Work › Clients › Beta Studio"); null: one of the Wall's own notes. */
    from?: string[] | null;
    /** Its top-left and width on the Wall (world px). */
    spot: { x: number; y: number; w: number; h: number };
    /** The width it is drawn at: its own, or the columns' as it glides back to them. */
    w?: number;
    /** Its height when it was pulled longer (world px), also while it is (0: its lines decide). */
    h?: number;
    /** Gliding from the columns: as it is there until it has landed, then it grows to its height. */
    short?: boolean;
    /** Its bottom edge can be pulled (it opens as a page, and pages have begun). */
    pulls?: boolean;
    /** It is this Wall's board itself: its own page. */
    own?: boolean;
    /** Being written in here, from where it was double-clicked (the window's px). */
    writes?: boolean;
    writeAt?: { x: number; y: number } | null;
    /** Gliding back to the columns, drawn as it is there. */
    landing?: boolean;
    /** Its place in the stack. */
    z: number;
    /** Its place among the Wall's notes (its pin's or its tape's look). */
    index: number;
    /** Drawn in its far form. */
    far: boolean;
    /** The far form's title size (world px: wallPick `farTitle`), and its lines (`farLines`: 0, a
     * map, its title on hover). */
    farPx: number;
    farRows: 0 | 1 | 2;
    /** Its edge band (world px: 6 on screen at the zoom last settled, wallPick `edgeBand`). */
    edge: number;
    menuOpen: boolean;
    menuAt: Point | null;
    selected: boolean;
    /** The camera's zoom (its outline's size on screen). */
    zoom: number;
    /** Measures it (WallView: its height, and the glides). */
    track: Action<HTMLElement, number>;
    onMenu: (open: boolean) => void;
    /** Pressed on its head or its edge: moved, or selected. */
    onGrab: (e: PointerEvent) => void;
    /** A width handle pressed. */
    onWidth: (e: PointerEvent, side: "left" | "right") => void;
    /** Its bottom edge pressed. */
    onPull: (e: PointerEvent) => void;
    /** Its writing double-clicked (null: seen from far). */
    onWrite: (at: { x: number; y: number } | null) => void;
    onHands: (hands: WriterHands | null) => void;
    /** Its writing is over (`esc`: by Esc). */
    onWritten: (esc: boolean) => void;
    onAsk: (q: { title: string; body: string; yes: string; no: string }) => Promise<boolean | null>;
  } = $props();

  const NO_LINES: Item[] = [];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let tone = $derived(look.dark ? swatchOf(note, store.custom).dark : swatchOf(note, store.custom).light);
  /** Its card colour, on its far form too (`Note.ground`). */
  let ground = $derived(groundFor(note, store.custom, look.dark));
  let lines = $derived(store.itemsByNote.get(note.id) ?? NO_LINES);
  // (The far form's bar: its tasks done, as the card's own count reads them.)
  let tasks = $derived(lines.filter((i) => i.kind === "task"));
  let doneN = $derived(tasks.filter((i) => i.done_at != null).length);
  let whole = $derived(tasks.length > 0 && allDone(tasks, false));
  // (Woken "Up next", W3b: the far form's edge in the wake's colour, as the card's.)
  let woke = $derived(far && wall.wokenAt(note.id) != null);
  /** Its far form's label and tooltip (woken, a visitor: wallFar `farNoteLabel`). */
  let farName = $derived(far ? farNoteLabel(noteTitle(note), woke, from, farRows === 0) : { label: "", tip: null });

  /** The far form fades in over the note, or out off it; going, it is marked as leaving (never a
   * second live card for one note while they do: keys.ts `LIVE`). */
  const FADE_MS = 120;
  function swap(node: HTMLElement, _: unknown, o?: { direction?: "in" | "out" | "both" }) {
    if (o?.direction === "out") node.setAttribute("data-leaving", "");
    return { duration: reduce.matches ? 0 : FADE_MS, css: (k: number) => `opacity:${k}` };
  }
  /** The note made (at its first near showing), kept from then on. */
  let nearMade = $state(untrack(() => !far));
  /** Turning far, the note fades out as the far form fades in over it, then sleeps; turning
   * near, it wakes and fades in as the far form fades out. */
  let keepNear = $state(false);
  let nearEl = $state<HTMLElement>();
  let wasFar = untrack(() => far);
  let fading: Animation | null = null;
  $effect.pre(() => {
    const f = far;
    if (f === wasFar) return;
    wasFar = f;
    fading?.cancel();
    fading = null;
    if (!f) {
      const woke = nearMade;
      nearMade = true;
      keepNear = false;
      // (Woken, it fades in; made now, it is under the far form fading out.)
      if (woke && !reduce.matches) queueMicrotask(() => (fading = nearEl?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" }) ?? null));
      return;
    }
    if (reduce.matches || !nearMade) return void (keepNear = false);
    keepNear = true;
    const a = nearEl?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" });
    fading = a ?? null;
    const done = () => {
      if (fading !== a) return;
      keepNear = false;
      fading = null;
      // (Once asleep, never seen again at full opacity first.)
      queueMicrotask(() => a?.cancel());
    };
    if (a) a.onfinish = done;
    else keepNear = false;
  });
  $effect(() => () => fading?.cancel());

  // ---- Pulled longer ----
  /** It shows its writing now. */
  let long = $derived(h > 0 && pulls && !short && !landing && !note.folded);
  const SETTLE_MS = 340;
  /** Its writing is made: from its first showing until it has folded away. */
  let tall = $state(untrack(() => long));
  /** Its height eases: folded, unfolded, landed from the columns, pulled back to its lines (never
   * while it is pulled). */
  let settles = $state(false);
  let brief = $state(false);
  let wasLong = untrack(() => long);
  let settled: ReturnType<typeof setTimeout> | undefined;
  $effect.pre(() => {
    const now = long;
    if (now === wasLong) return;
    wasLong = now;
    clearTimeout(settled);
    if (now) tall = true;
    // (Coming from the columns, it waits as it is there: made already, only out of sight.)
    brief = !now && short;
    if (reduce.matches || landing || brief || (now && untrack(() => pulled))) {
      settles = false;
      if (!now && !brief) tall = false;
      return;
    }
    settles = true;
    settled = setTimeout(() => {
      settles = false;
      if (!untrack(() => long)) tall = false;
    }, SETTLE_MS);
  });
  $effect(() => () => clearTimeout(settled));
  /** (No lines: its writing comes right under its name, as on a page.) */
  let bare = $derived(lines.length === 0 && !(store.picturesByNote.get(note.id)?.length ?? 0));
  /** Pointed at: its bottom edge is there to be pulled (made only then, or once it is longer). */
  let pointed = $state(false);
  function pullDown(e: PointerEvent) {
    if (e.button === 0) onPull(e);
  }

  function edgeDown(e: PointerEvent) {
    if (e.button === 0) onGrab(e);
  }
  /** Written in (its title, a line, its "+ Add", a task's steps): drawn over the notes round it
   * while it is, or a note that grows as it is written slid under the one below, with its field. */
  let writing = $state(false);
  // (A press on it that takes the keyboard from its field: it stays up until the button is, or the
  // note would drop under its neighbour between the press and the click, and the click be the
  // neighbour's.)
  let pressed = false;
  function press() {
    pressed = true;
    const up = () => {
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      setTimeout(() => ((pressed = false), writesIn(document.activeElement) || (writing = false)));
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  }
  let slotEl = $state<HTMLElement>();
  // (Its bottom edge held: no ease as it grows with the pointer.)
  let pulled = $derived(h > 0 && spot.h !== h);
  const writesIn = (el: Element | null) => !!el && !!slotEl?.contains(el) && el.matches("input:not([type=checkbox]), textarea");
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (only told where the keyboard is) -->
<div class="slot" class:typed={writing || writes} bind:this={slotEl} onpointerenter={() => pulls && (pointed = true)} onpointerleave={() => (pointed = false)} onpointerdowncapture={() => writing && press()} onfocusin={(e) => (writing = writesIn(e.target as Element) || (pressed && writing))} onfocusout={() => pressed || (writing = false)} data-wall-note={note.id} use:track={note.id} style:width="{w}px" style:--h="{long ? h : 0}px" style:transform="translate({spot.x}px, {spot.y}px)" style:z-index={z}>
  <!-- svelte-ignore a11y_no_static_element_interactions (moved by the keyboard too: the arrows) -->
  <div class="edge" style:--edge="{edge}px" onpointerdown={edgeDown} aria-hidden="true"></div>
  <Holder look={look.showActive} id={note.id} {index} />
  {#if nearMade}
    <div class="form near" class:tall class:settles class:brief class:bare={tall && bare} class:own class:writes style:--its-page={own ? JSON.stringify(t("Its page")) : null} style:--px={writes ? `${1 / zoom}px` : null} bind:this={nearEl} data-away={far && !keepNear ? "" : null} data-leaving={far && keepNear ? "" : null}>
      <NoteCard {note} items={lines} {tone} {menuOpen} {menuAt} lifted={false} {onMenu} {onGrab} width={w} {landing} {from} />
      {#if tall}<WallWriting note={note.id} {w} {h} live={writes} at={writeAt} {zoom} onWrite={(at) => onWrite(at)} {onHands} onDone={onWritten} {onAsk} />{/if}
    </div>
  {/if}
  {#if far}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <article class="far form paper-{note.paper ?? 'plain'}" class:whole class:woke class:one={farRows === 1} class:map={farRows === 0} class:takes={wallUi.takes === note.id} class:tinted={!!ground} style:--tint-ground={ground} style:--far-title={farPx} data-drop-note={note.id} aria-label={farName.label} title={farName.tip} transition:swap onpointerdown={edgeDown} ondblclick={() => h > 0 && pulls && !note.folded && wallUi.tool === "select" && onWrite(null)}>
      <!-- (A visitor: the board it lives on over its title, quiet, as its head says it near. W4,
           audit W1c L10.) -->
      {#if from?.length && farRows > 0}<span class="from" aria-hidden="true">{from.at(-1)}</span>{/if}
      <!-- (Woken: its spark before its title, in the wake's colour, the title's size: "woken" reads
           at a glance at 25 %, where the card's tab would crowd the far forms. W3b fix round, audit
           L5. In the colour dot's place, which its bar's colour still says: in the title's line it
           took a line of its own, or pushed the first word past the edge. W4.) -->
      {#if woke && farRows > 0}<span class="spark" aria-hidden="true"><Icon name="sparkle" size={12} stroke={2.4} /></span>{:else}<span class="dot" style:background={tone.dot} aria-hidden="true"></span>{/if}
      {#if farRows > 0}<h3 class="title">{noteTitle(note)}</h3>{/if}
      {#if tasks.length}
        <span class="bar" role="meter" aria-label={t("{a} of {n}", { a: doneN, n: tasks.length })} aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={doneN}><i style:width="{(doneN / tasks.length) * 100}%" style:background={tone.dot}></i></span>
      {/if}
    </article>
  {/if}
  {#if pulls && (pointed || tall) && !far && !note.folded && !landing}
    <!-- (Pulled, it shows its writing: the bar says so, always there once it is longer.) -->
    <div class="pull" class:tall={tall && !brief} style:--edge="{edge}px" onpointerdown={pullDown} aria-hidden="true"><span class="pull-bar"></span></div>
  {/if}
  {#if selected}<WallSelection {zoom} {onWidth} />{/if}
</div>

<style>
  /* (Under what is carried and the Wall's own marks: WallView. Its place in the pile, inline, is
     as it was: the threads and the pencil read it there.) */
  /* (Never the class "writing": that is the look of a page's words, writing/page.css.) */
  .slot.typed {
    z-index: 99960 !important;
  }
  .slot {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    user-select: text;
    /* (The two forms, one over the other while they cross-fade: its height is the taller's.) */
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .form {
    grid-area: 1 / 1;
    min-width: 0;
  }
  /* (The note asleep under its far form: kept as it is, out of sight and reach, taking no room.) */
  .near[data-away] {
    content-visibility: hidden;
    pointer-events: none;
  }
  /* ---- Pulled longer ---- */
  /* (The card is as tall as it was pulled, its lines at its top; never shorter than they are.) */
  .near > :global(.card) {
    min-height: 0;
  }
  .tall > :global(.card) {
    display: flex;
    flex-direction: column;
    min-height: var(--h);
  }
  .brief > :global(.card > .wall-writing) {
    display: none;
  }
  .settles > :global(.card) {
    transition: min-height 0.34s var(--ease-glide);
  }
  .tall > :global(.card > :is(.from, .head, .body)) {
    flex: none;
  }
  /* (Its last row goes on into the writing, square; on ruled paper the rules end with the lines:
     the words of a page have their own.) */
  .tall > :global(.card .add-row),
  .tall > :global(.card > .body > .inside) {
    border-radius: 0;
  }
  .tall > :global(.card.lined > .wall-writing) {
    background: var(--card);
  }
  .tall:not(.settles) > :global(.card > .wall-writing) {
    min-height: 60px;
  }
  /* (Only writing in it: "+ Add" would stand between its name and its words; its menu has it. And
     its first words aren't said twice.) */
  .bare:not(:global(:has(.add-row input))) > :global(.card .add-row),
  .bare > :global(.card .empty) {
    display: none;
  }
  .bare:not(.own) > :global(.card .meta .words) {
    display: none;
  }
  .bare > :global(.card > .wall-writing) {
    padding-top: 14px;
  }
  /* (The big check of a note all done stays over its lines.) */
  .tall > :global(.card > .done-layer) {
    bottom: auto;
    height: 100%;
    --open-h: var(--lines-h, 100%) !important;
  }
  /* Its board's own page: said under its name, and never a way to the board it lies on. */
  .own > :global(.card .meta .words),
  .own > :global(.card > .body > .inside) {
    display: none;
  }
  /* (Under its name, however wide the card is, as its lines are.) */
  .own > :global(.card .head) {
    grid-template-columns: auto minmax(0, 1fr) auto !important;
    row-gap: 0;
  }
  .own > :global(.card .head .meta) {
    grid-row: 2;
    grid-column: 2 / -1;
    justify-self: start;
    margin-top: -2px;
  }
  .own > :global(.card .meta)::after {
    content: var(--its-page);
  }
  /* Written in: the blue edge, lifted a little off the Wall, at the same size at any zoom. */
  .writes > :global(.card) {
    box-shadow:
      var(--lift-shadow),
      0 0 0 calc(2 * var(--px)) var(--focus-ring);
  }
  /* The bottom edge: pulled, the note is longer. Its bar: quiet at the foot of a long one, on the edge
     of a short one only as it is pointed at. */
  .pull {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: calc(-1 * var(--edge, 6px));
    height: calc(var(--edge, 6px) + 5px);
    z-index: 2;
    display: grid;
    justify-items: center;
    cursor: ns-resize;
    touch-action: none;
  }
  .pull.tall {
    height: calc(var(--edge, 6px) + 20px);
  }
  .pull-bar {
    position: absolute;
    bottom: calc(var(--edge, 6px) - 2px);
    width: 40px;
    height: 5px;
    border-radius: 3px;
    background: var(--card);
    box-shadow: inset 0 0 0 1.5px var(--box);
    opacity: 0;
    transition: opacity 0.15s;
  }
  .pull:hover > .pull-bar {
    opacity: 1;
  }
  /* (A list of its writing lies over its foot.) */
  .slot:global([data-list]) > .pull {
    visibility: hidden;
  }
  .pull.tall > .pull-bar {
    bottom: calc(var(--edge, 6px) + 9px);
    height: 4px;
    background: var(--box);
    box-shadow: none;
    opacity: 1;
    transition: background-color 0.15s;
  }
  .pull.tall:hover > .pull-bar {
    background: var(--ink);
  }
  @media (prefers-reduced-motion: reduce) {
    .settles > :global(.card) {
      transition: none;
    }
  }
  /* Its edge: a thin band round the card, outside it, that moves it (as its head does): 6 px on
     screen whatever the zoom (`--edge`, world px for the zoom it settled at). */
  .edge {
    position: absolute;
    inset: calc(-1 * var(--edge, 6px));
    z-index: -1;
    border-radius: calc(var(--r-lg) + var(--edge, 6px));
    cursor: move;
  }
  /* The far form: the paper, the colour dot, the title, a thin bar. Its title is sized for the zoom
     it was decided at (`--far-title`, on the world), so it reads at 25 %. */
  .far {
    position: relative;
    /* (Its own height, never stretched to the note's under it as they cross-fade.) */
    align-self: start;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    column-gap: 0.42em;
    row-gap: 0.4em;
    padding: 0.5em 0.6em 0.62em 0.55em;
    font-size: calc(var(--far-title, 19) * 1px);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
    cursor: grab;
    /* (Each one's layout and paint kept to itself: a hundred turning at once restyle less.) */
    contain: layout paint style;
  }
  /* (A map, under 20 %: the dot and the bar on one line, its title on hover.) */
  .far.map .bar {
    grid-column: 2;
    grid-row: 1;
  }
  /* (A picture carried over it: it would take it, W2b; the card's own way of saying so.) */
  .far.takes {
    border-color: var(--ink);
    box-shadow: var(--card-shadow), 0 0 0 1px var(--ink);
  }
  /* (Woken: its edge in the wake's colour, about 1.5 px on screen at the zoom it was decided at.) */
  .far.woke {
    border-color: var(--up-next);
    box-shadow: var(--card-shadow), 0 0 0 calc(var(--far-title, 19) * 0.04px) var(--up-next);
  }
  /* (A visitor's board, over its title: one quiet line, its first letter over the title's.) */
  .from {
    grid-column: 2;
    min-width: 0;
    margin-bottom: -0.25em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--sans);
    font-size: 0.62em;
    font-weight: 500;
    line-height: 1.25;
    color: var(--muted);
  }
  .spark {
    display: flex;
    color: var(--up-next-ink);
    /* (Over the colour dot's room and a little more: the dot is 0.42 em.) */
    margin: 0 -0.16em 0 -0.2em;
  }
  .spark :global(svg) {
    width: 0.78em;
    height: 0.78em;
  }
  .far.paper-antique {
    background: var(--antique);
  }
  .far.tinted {
    --card: var(--tint-ground);
  }
  /* (Its done bar's track would match the card colour in dark: drawn from the ink instead.) */
  .far.tinted .bar {
    background: color-mix(in srgb, var(--ink) 10%, transparent);
  }
  /* (In light, its grey words and boxes a little darker: on a coloured card they keep their
     contrast, AA. UI audit 8.) */
  :global(:root:not([data-mode="dark"])) .far.tinted {
    --muted: var(--muted-tinted);
    --box: var(--box-tinted);
    --done-ink: var(--done-ink-tinted);
  }
  .far.tinted.paper-antique {
    background: radial-gradient(120% 90% at 30% 15%, color-mix(in srgb, var(--tint-ground), #fff 30%), var(--tint-ground) 70%, color-mix(in srgb, var(--tint-ground), #000 8%));
  }
  :global(:root[data-mode="dark"]) .far.tinted.paper-antique {
    background: radial-gradient(120% 90% at 30% 15%, color-mix(in srgb, var(--tint-ground), #fff 5%), var(--tint-ground) 70%, color-mix(in srgb, var(--tint-ground), #000 14%));
  }
  .dot {
    width: 0.42em;
    height: 0.42em;
    border-radius: 50%;
  }
  .title {
    min-width: 0;
    margin: 0;
    font-family: var(--serif);
    font-size: 1em;
    font-weight: 600;
    line-height: 1.2;
    color: var(--ink);
    /* (Whole words, two lines at most, balanced (never one word alone on the second: audit L11):
       a word is never broken, the rest is "…".) */
    overflow-wrap: normal;
    text-wrap: balance;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  /* (One line from 25 % down, where the title is at its biggest: the rest is "…".) */
  .far.one .title {
    display: block;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .far.whole .title {
    color: var(--done-ink, var(--muted));
  }
  .far.whole .dot {
    opacity: 0.5;
  }
  .bar {
    grid-column: 2;
    height: 0.2em;
    min-height: 3px;
    border-radius: 999px;
    background: var(--line);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: inherit;
  }
</style>
