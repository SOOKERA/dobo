<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A page's head (2-a, 9-first): its note's colour, its name in the titles' serif (a click
  // renames it, as on its card); then, on one line, what it is ("This is a…", or its word, which opens its
  // card: 4-type), what it holds ("3 to do · 2 ideas"), or on a page without tasks "+ Task" (D6, 3-page).
  import { untrack } from "svelte";
  import { noteTitle } from "../../lib/names";
  import { composing } from "../../lib/compose";
  import { t } from "../../lib/i18n.svelte";
  import { store } from "../../lib/store.svelte";
  import Icon from "../Icon.svelte";
  import KindDot from "../kinds/KindDot.svelte";
  import { kindsUi, under } from "../../lib/kindsUi.svelte";
  import { cardOpenFor, wordCard } from "../../lib/kindWords.svelte";
  import { fadeQuick, GLIDE, reduced } from "../../lib/motion";
  import { inMemory } from "../../lib/sample";
  import type { Note, Place, Ref } from "../../lib/types";

  let {
    note,
    board = null,
    dot,
    meta,
    readOnly,
    noTasks,
    onTask,
    onRename,
  }: {
    note: Note;
    /** The board whose page it is: its name, and no dot (a board has no colour). */
    board?: Place | null;
    dot: string | null;
    meta: string;
    readOnly: boolean;
    noTasks: boolean;
    onTask: () => void;
    onRename: (name: string) => void;
  } = $props();
  let name = $derived(board ? board.name : note.title);
  /** What it is ("Book"): its dot holds the symbol. */
  let kind = $derived(store.kindOf(note));
  let of = $derived<Ref>(board ? { place: board.id } : { note: note.id });
  /** Its plain dot is hidden until the symbol has gone back into it. */
  let grown = $state(untrack(() => !!store.kindOf(note)));
  $effect.pre(() => {
    if (kind) grown = true;
  });
  /** A kind's own board ("Books") is the list of them: nothing to ask of it. (Nor of a rehearsal's, nor the
   * tour's samples.) */
  let asks = $derived(!readOnly && !kind && (board ? board.id >= 0 && !store.kinds.some((k) => k.place_id === board.id && k.gone_at == null) : !!store.noteById(note.id) && !inMemory(note.id)));
  // ---- "This is a…" giving way to its word, and back: the old one gone as the new one comes, what follows
  // gliding to its new place ----
  const wordOut = (_: Element) => ({ duration: 80, css: (t: number) => `opacity:${t}` });
  const wordIn = (_: Element) => ({ delay: 60, duration: 160, css: (t: number) => `opacity:${t}` });
  let isEl = $state<HTMLElement>();
  let wide = untrack(() => 0);
  $effect.pre(() => {
    void kind?.name;
    wide = untrack(() => isEl?.offsetWidth) ?? 0;
  });
  $effect(() => {
    void kind?.name;
    const el = untrack(() => isEl);
    const now = el?.lastElementChild as HTMLElement | null;
    if (!el || !now || !wide || reduced()) return;
    const to = now.offsetWidth;
    if (Math.abs(to - wide) > 1) el.animate([{ width: `${wide}px` }, { width: `${to}px` }], { duration: 220, easing: GLIDE });
  });
  let picking = $derived(kindsUi.pick != null && JSON.stringify(kindsUi.pick.of) === JSON.stringify(of));
  function ask(e: MouseEvent) {
    if (picking) kindsUi.pick = null;
    else kindsUi.askKind(of, under(e.currentTarget as Element));
  }

  let editing = $state(false);
  let draft = $state("");
  function start() {
    if (readOnly) return;
    draft = name;
    editing = true;
  }
  function end(save: boolean) {
    if (!editing) return;
    editing = false;
    if (save && draft.trim() && draft.trim() !== name) onRename(draft);
  }
  function focusSelect(el: HTMLInputElement) {
    el.focus({ preventScroll: true });
    el.select();
  }
</script>

<header class="head" class:bare={!dot} class:kinded={!!dot && !!kind}>
  {#if dot}{#if kind}<span class="dot sym"><KindDot {kind} colour={dot} size={28} onGone={() => (grown = !!kind)} /></span>{/if}<span class="dot" class:grown style:background={dot} aria-hidden="true"></span>{/if}
  {#if editing}
    <input
      class="title title-input"
      bind:value={draft}
      use:focusSelect
      aria-label={board ? t("Name of the board") : t("Title of the note")}
      onkeydown={(e) => {
        if (composing(e)) return;
        if (e.key === "Enter") end(true);
        if (e.key === "Escape") {
          e.stopPropagation();
          end(false);
        }
      }}
      onblur={() => end(true)}
    />
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events (renaming is also its card's and F2's) -->
    <h1 class="title" class:can={!readOnly} onclick={start}>{board ? board.name : noteTitle(note)}</h1>
  {/if}
  {#if kind || asks || meta || (noTasks && !readOnly)}
    <div class="under">
      {#if kind || asks}
        <!-- (The two words in one place: one leaves as the other comes.) -->
        <span class="is" bind:this={isEl}>
          {#if kind}<button class="chip" class:open={cardOpenFor(of)} aria-haspopup="dialog" aria-expanded={cardOpenFor(of)} aria-label={t("What it is: {name}", { name: kind.name })} use:wordCard={{ of }} in:wordIn out:wordOut><Icon name={kind.symbol} size={15} stroke={2} /><span>{kind.name}</span></button>
          {:else}<button class="chip ask" class:open={picking} data-kind-ask aria-haspopup="dialog" aria-expanded={picking} onclick={ask} in:wordIn out:wordOut>{t("This is a…")}</button>{/if}
        </span>
      {/if}
      {#if meta}<p class="meta">{meta}</p>{/if}
      {#if noTasks && !readOnly}
        <button class="chip ask task" onclick={onTask} transition:fadeQuick>{t("+ Task")}</button>
      {/if}
    </div>
  {/if}
</header>

<style>
  .head {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
  }
  /* The note's colour hangs in the sheet's margin, level with the name's middle (2-a); on a narrow
     sheet it stands in the tasks' box column (2-a-dock: --dot-x). */
  .dot {
    position: absolute;
    left: var(--dot-x, -21px);
    top: 17px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
  }
  .title {
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--serif);
    font-size: var(--title-size, 38px);
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.012em;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .title.can {
    cursor: text;
  }
  .title-input {
    outline: 0;
    border-radius: var(--r-sm);
    box-shadow: 0 0 0 4px var(--hover);
  }
  /* Grown, it stands clear of the name, in the margin (3-page); where the margin is too narrow for it, the
     name makes its room. */
  .dot.grown {
    visibility: hidden;
  }
  .dot.sym {
    left: -40px;
    top: 9px;
    width: 28px;
    height: 28px;
    border-radius: 0;
  }
  .under {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    max-width: 100%;
    min-height: 26px;
    margin-top: 10px;
  }
  .meta {
    margin: 0;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .is + .meta {
    margin-left: 4px;
  }
  .is {
    display: grid;
    justify-items: start;
    min-width: 0;
    max-width: 100%;
  }
  .is > .chip {
    width: max-content;
  }
  .chip {
    grid-area: 1 / 1;
    display: flex;
    align-items: center;
    gap: 6px;
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: var(--chip);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.12s, color 0.12s, box-shadow 0.12s;
  }
  .chip :global(svg) {
    flex: none;
  }
  .chip > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chip:hover,
  .chip.open {
    background: color-mix(in srgb, var(--ink) 11%, var(--card));
  }
  .chip.ask {
    background: transparent;
    color: var(--muted);
    font-weight: 500;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--box) 55%, transparent);
  }
  .chip.ask:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .chip.ask.open {
    color: var(--ink);
    box-shadow: inset 0 0 0 1.5px var(--focus-ring);
  }
  /* (A narrower margin: 24 px, still in it, 8 px from the name. The name, what it is and its details keep
     the words' edge, as wide.) */
  @container page (max-width: 760px) {
    header.head .dot.sym {
      --kind-dot: 24px;
      left: -32px;
      top: 11px;
      width: 24px;
      height: 24px;
    }
  }
  /* (Narrow: where the plain dot stands, over the tasks' boxes, the name with their words as for any note.) */
  @container page (max-width: 560px) {
    header.head .dot.sym {
      left: -4px;
      top: 4px;
    }
  }
</style>
