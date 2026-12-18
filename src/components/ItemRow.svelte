<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One task (or a step under it): checkbox, text, time (hourglass for a deadline), its menu,
  // its link / file / pictures, and its steps. Press and drag the text to carry it elsewhere.
  import { DoneHold, glideOrder } from "../lib/doneHold.svelte";
  import { composing } from "../lib/compose";
  import Icon from "./Icon.svelte";
  import ItemMenu from "./ItemMenu.svelte";
  import RepeatHistory from "./RepeatHistory.svelte";
  import WhenCalendar from "./WhenCalendar.svelte";
  import ItemRow from "./ItemRow.svelte";
  import LinkCard from "./LinkCard.svelte";
  import FileCard from "./FileCard.svelte";
  import StepTrace from "./StepTrace.svelte";
  import { store, NO_ITEMS, NO_PICTURES } from "../lib/store.svelte";
  import { thumbs } from "../lib/thumbs.svelte";
  import { NOT_OURS } from "../lib/ownFiles";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { openViewer } from "../lib/viewer.svelte";
  import { formatDue, formatDueLong } from "../lib/time";
  import { findDate } from "../lib/capture";
  import { repeatLabel } from "../lib/repeat";
  import { nextOne } from "../lib/doneLog";
  import { snap } from "../lib/snap";
  import { blip, fadeQuick, fold, widen } from "../lib/motion";
  import type { Item } from "../lib/types";
  import { cap, t } from "../lib/i18n.svelte";
  import { rightClick, takeMenu, type Point } from "../lib/rightclick.svelte";
  import { getContext, untrack } from "svelte";
  import { WALL_CTX, menuAnchor, type WallCtx } from "../lib/wallMenus.svelte";
  import { Changing, easeOut } from "../lib/changing.svelte";
  import { framed, lineTextId, rowNumber, wordId } from "../lib/wordLabels";
  import { isOff } from "../lib/shield";
  import { holdCorner } from "../lib/cornerAside.svelte";

  // (`lined`, `steps`, `doneLast`: given by its note (NoteCard), which knows its paper, its lines'
  // steps and its order, so a write elsewhere on the board never wakes this row; read from the
  // store when not given, as in the Inbox strip. App audit speed M12.)
  let {
    item,
    nested = false,
    tint = false,
    lined: linedIn = undefined,
    steps: stepsIn = undefined,
    doneLast: doneLastIn = undefined,
  }: { item: Item; nested?: boolean; tint?: boolean; lined?: boolean; steps?: Item[]; doneLast?: boolean } = $props();

  let editing = $state(false);
  let draft = $state("");
  let menuOpen = $state(false);
  /** On a Wall: its menu (and its History, its When card) are drawn in the Wall's own layer at
   * 100 %, never under the world's zoom (lib/wallMenus.svelte.ts). */
  const onWall = getContext<WallCtx | undefined>(WALL_CTX);
  /** A card opened from its menu, in the menu's place: a repeating task's History, or the When
   * calendar that picks its date and time. */
  let cardOpen = $state<"history" | "calendar" | null>(null);
  /** Where its menu was right-clicked open (null: under its ⋯). */
  let menuAt = $state.raw<Point | null>(null);
  // The menu and its History or its calendar take each other's place (History…, the calendar
  // button, Back): the one leaving steps aside, then the other comes in (motion `popSwap`, read
  // as each starts: 1 on to the card, -1 back). Before, the keyboard goes to the ⋯, so either one
  // closing gives it back there, never to the entry line.
  let swapDir = 0;
  const swapping = () => swapDir;
  let menuBtn = $state<HTMLButtonElement>();
  /** The card the menu is coming back from (its keyboard goes back to what opened it). */
  let backFrom = $state<"history" | "calendar" | null>(null);
  function swapTo(to: "history" | "calendar" | null) {
    menuBtn?.focus({ preventScroll: true });
    backFrom = to ? null : cardOpen;
    swapDir = to ? 1 : -1;
    menuOpen = !to;
    cardOpen = to;
    // (Once both have started.)
    setTimeout(() => (swapDir = 0));
  }
  let rowEl = $state<HTMLElement>();
  // (Its menu or a card open: the note sizes at the board's corner step aside, lib/cornerAside.)
  $effect(() => {
    if (menuOpen || cardOpen != null) return holdCorner(rowEl);
  });
  let addingStep = $state(false);
  let stepDraft = $state("");
  let inputEl = $state<HTMLInputElement>();
  let mirrorEl = $state<HTMLDivElement>();

  // (The Inbox strip has no paper of its own, whatever its note once had.)
  let lined = $derived.by(() => {
    if (linedIn !== undefined) return linedIn;
    if (store.inboxIds.has(item.note_id)) return false;
    // (Its own note's cell: a write to another note never wakes it. Last smoothness round, store.)
    const p = store.noteById(item.note_id)?.paper;
    return p === "ruled" || p === "grid";
  });
  let focused = $derived(store.focus?.item === item.id);

  // Smart dates: a date or time written in the line is underlined and offered as a reminder.
  let ignored = $state<string | null>(null);
  let found = $derived.by(() => {
    if (!editing || item.kind !== "task" || store.smartDates === "off") return null;
    const f = findDate(draft, store.now);
    if (!f) return null;
    const phrase = draft.slice(f.index, f.index + f.length);
    if (phrase === ignored) return null;
    if (item.due_at != null && Math.abs(item.due_at - f.due.getTime()) < 60_000) return null;
    return { ...f, phrase };
  });
  let auto = $derived(store.smartDates === "auto" && !!found?.certain);

  // (The same steps give the same list: a line whose steps didn't change isn't redrawn.)
  let stepsWere: Item[] | null = null;
  // (Its steps follow its note: done ones after the others only when the note asks for it.)
  let stepsLast = $derived(!nested && (doneLastIn ?? store.doneLastIds.has(item.note_id)));
  let lastWas = false;
  let stepsList: Item[] = NO_ITEMS;
  // (A step just ticked keeps its place a moment, then glides to the end: lib/doneHold.)
  const hold = new DoneHold();
  $effect(() => () => hold.stop());
  let steps = $derived.by(() => {
    const s = nested ? NO_ITEMS : (stepsIn ?? store.stepsOf.get(item.id) ?? NO_ITEMS);
    const last = stepsLast;
    if (s === stepsWere && last === lastWas && !last) return stepsList;
    stepsWere = s;
    lastWas = last;
    const next = s.length ? hold.order(s, last) : NO_ITEMS;
    // (The same steps in the same order: the same list, nothing drawn again.)
    if (next.length === stepsList.length && next.every((x, i) => x === stepsList[i])) return stepsList;
    return (stepsList = next);
  });
  let stepsEl = $state<HTMLUListElement>();
  glideOrder(
    () => stepsEl,
    () => steps.map((i) => i.id),
  );
  let stepsDone = $derived(steps.filter((s) => s.done_at != null).length);
  // Every step ticked: the task itself is still yours to tick (nothing ticks it for you).
  let allSteps = $derived(steps.length > 0 && stepsDone === steps.length);
  let stepsLabel = $derived(t("{a} of {n} steps done", { a: stepsDone, n: steps.length }));
  let pics = $derived(store.picturesByItem.get(item.id) ?? NO_PICTURES);
  let late = $derived(item.due_at != null && item.done_at == null && item.due_at < store.now.getTime());
  let ringing = $derived(item.done_at == null && (item.ring_state === "ringing" || item.ring_state === "check" || item.ring_state === "early"));
  let dropHere = $derived(itemDrag.target?.kind === "task" && itemDrag.target.id === item.id);
  let carried = $derived(itemDrag.item?.id === item.id || itemDrag.away.includes(item.id));
  // (Its box, words and count ease their colours only while they change: ticked, every step
  // done. A look change eases no row's colours. lib/changing.svelte.ts, smooth round S4.)
  const changing = new Changing(() => `${item.done_at != null} ${allSteps}`);

  // Its words are said once for the whole app (components/WordLabels.svelte): the box, its ⋯ and
  // their tooltips point at them and at the line's own words (`textId`), so a language switch
  // rewrites a few dozen words, not five on every row of the board. Smooth round, S6 a.
  // (Its own number in it: a line shown twice for a moment never gives two elements one id.
  // Breakage fix round, board L3.)
  const rowN = rowNumber();
  let textId = $derived(lineTextId(item.id, rowN));
  /** "Drop to make it a step": written once a line has been held over it (kept for its way out). */
  let dropSeen = $state(false);
  $effect(() => {
    if (dropHere) dropSeen = true;
  });

  function focusSelect(el: HTMLInputElement) {
    el.focus();
    el.select();
  }
  // The add-step field takes the keys when it opens, also when it is opened again while still
  // folding away (the same field comes back, so nothing new is mounted).
  let stepInput = $state<HTMLInputElement>();
  $effect(() => {
    if (addingStep && stepInput && document.activeElement !== stepInput) stepInput.focus();
  });

  function start() {
    draft = item.text;
    ignored = null;
    editing = true;
  }
  /** Saves the line; `withTime` sets the date found in it (the chip was accepted). */
  async function end(save: boolean, withTime = auto) {
    if (!editing) return;
    const f = found;
    editing = false;
    if (!save) return;
    if (withTime && f) await store.editItem(item, draft, f.due.getTime());
    else if (draft.trim() !== item.text) await store.editItem(item, draft);
  }

  function editKey(e: KeyboardEvent) {
    // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
    if (composing(e)) return;
    const t = e.currentTarget as HTMLInputElement;
    if (e.key === "Enter") {
      e.preventDefault();
      // Enter takes the offered time too.
      end(true, !!found);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      // First Esc turns down the offered time; the next one ends the edit (keeping the text).
      if (found && !auto) ignored = found.phrase;
      else end(true, false);
    } else if (e.key === "Backspace" && !nested && t.selectionStart === 0 && t.selectionEnd === 0) {
      // Backspace at the start of the line: it becomes an idea (a line of its own only: a step
      // stays a step, as the board's Backspace has it; app audit board M1).
      e.preventDefault();
      const text = draft.trim() || item.text;
      editing = false;
      store.flipKind({ ...item, text });
    }
  }

  function syncMirror() {
    if (mirrorEl && inputEl) mirrorEl.scrollLeft = inputEl.scrollLeft;
  }

  async function addStep(keepOpen: boolean) {
    const t = stepDraft.trim();
    stepDraft = "";
    if (t) await store.addStep(item, t);
    if (!keepOpen || !t) addingStep = false;
  }

  // Its menu asked for by a right-click, Shift+F10 or the Menu key (App): it opens, at the
  // pointer or under its ⋯. (Not the copy of a line on its way out to another note.)
  $effect(() => {
    if (rightClick.ask?.kind !== "line" || rightClick.ask.id !== item.id) return;
    untrack(() => {
      // (Nor the copy on a board away under its Wall: the Wall's row takes it.)
      if (!rowEl || isOff(rowEl) || rowEl.closest("[data-away]")) return;
      const got = takeMenu("line", item.id);
      if (!got) return;
      menuAt = got.at ?? (onWall ? menuAnchor(menuBtn, 2) : null);
      cardOpen = null;
      menuOpen = true;
    });
  });

  // The time offered under the field, and the steps' ring round the box: on the page (their way
  // out included), said by a class on the row and the box. `:has()` rules for them looked into
  // every row of the board on each of its restyles (app audit fix round, speed).
  let offered = $state(false);
  let traced = $state(false);
  /** While this element is on the page, `on` is true. */
  function present(_node: Element, on: (v: boolean) => void) {
    on(true);
    return { destroy: () => on(false) };
  }
  const setOffered = (v: boolean) => (offered = v);
  const setTraced = (v: boolean) => (traced = v);

  // On a Wall, its menu and cards open are drawn in the Wall's layer, while they are (and as they
  // go).
  $effect(() => {
    if (!onWall || (!menuOpen && cardOpen == null)) return;
    return onWall.menus.open(`line:${item.id}:${rowN}`, item.note_id, menus, () => ((menuOpen = false), (cardOpen = null)));
  });

  function press(e: PointerEvent) {
    if (editing) return;
    itemDrag.press(e, item);
  }
</script>

<li class="wrap" class:nested class:carried transition:fold>
  <div
    class="row"
    class:done={item.done_at != null}
    class:drop={dropHere}
    class:menu-open={menuOpen || cardOpen != null}
    class:focused
    class:tint
    class:editing
    class:offered
    class:changing={changing.on}
    data-drop-item={item.id}
    data-drop-kind="task"
    data-drop-label={dropHere || dropSeen ? t("Drop to make it a step") : null}
    data-line={item.id}
    bind:this={rowEl}
  >
    <button class="box" class:small={nested} class:traced class:all={allSteps && item.done_at == null} role="checkbox" aria-checked={item.done_at != null} aria-labelledby={textId} data-tip-key={item.done_at == null ? "Done" : "Not done"} data-tip-keys="Space" onclick={() => store.toggleDone(item)} onpointerleave={easeOut}>
      {#if item.done_at != null}<Icon name="check" size={nested ? 9 : 10} stroke={3.4} />{/if}
      <!-- Its steps' progress: a thin ring round the box (gone once the task is ticked). -->
      {#if steps.length && item.done_at == null}<span class="trace" class:lined transition:fadeQuick={{ duration: 200 }} use:present={setTraced}><StepTrace done={stepsDone} total={steps.length} size={lined ? 22 : 24} radius={lined ? 7 : 8} stroke={1.25} /></span>{/if}
    </button>
    {#if editing}
      <div class="edit">
        {#if found}
          <div class="mirror" bind:this={mirrorEl} aria-hidden="true">{draft.slice(0, found.index)}<mark>{found.phrase}</mark>{draft.slice(found.index + found.length)}</div>
        {/if}
        <input
          class="line-input"
          bind:this={inputEl}
          bind:value={draft}
          use:focusSelect
          id={textId}
          aria-labelledby={wordId("Edit")}
          onkeydown={editKey}
          oninput={syncMirror}
          onscroll={syncMirror}
          onkeyup={syncMirror}
          onblur={() => end(true)}
        />
      </div>
      {#if found}
        <span class="break"></span>
        <button
          class="offer"
          transition:fold={{ y: -3, duration: 240 }}
          use:present={setOffered}
          class:auto
          data-tip-key={auto ? "Will remind you (Settings › Days and reminders)" : "Add the reminder (Esc leaves it)"} data-tip-keys={auto ? null : "Enter"}
          onpointerdown={(e) => e.preventDefault()}
          onclick={() => end(true, true)}
        >
          <Icon name="clock" size={12} stroke={2.2} />{formatDueLong(found.due.getTime(), store.now)} · {auto ? t("reminds") : t("Remind?")}
        </button>
      {/if}
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="text" id={textId} ondblclick={start} onpointerdown={press}>{item.text}</span>
    {/if}
    {#if steps.length}
      <span class="count" class:all={allSteps} transition:widen={{ gap: 10 }} data-tip={stepsLabel}
        >{#if allSteps}<span class="all-tick" transition:widen={{ gap: 0, duration: 220 }}><Icon name="check" size={10} stroke={3} /></span>{/if}<span aria-hidden="true">{stepsDone}/{steps.length}</span><span class="visually-hidden">{stepsLabel}</span></span
      >
    {/if}
    {#if item.due_at != null && item.done_at == null && !editing}
      {@const pillTip = [item.alarm === "deadline" ? t("Deadline") : t("Reminder"), item.repeat ? repeatLabel(item.repeat) : ""].filter(Boolean).join(" · ")}
      <span class="pill" transition:widen={{ gap: 10 }} class:late class:ringing data-tip={pillTip}>
        <span class="visually-hidden">{t("{tip}:", { tip: pillTip })} </span>
        {#if item.alarm === "deadline"}<Icon name="hourglass" size={11} stroke={2.2} />{/if}
        {formatDue(item.due_at, store.now)}
        {#if item.repeat}<Icon name="repeat" size={11} stroke={2.2} />{/if}
      </span>
    {:else if item.due_at != null && item.done_at != null && item.repeat?.ticked && !editing}
      <!-- Ticked, waiting for its next day: when that is, quietly (never late, never ringing). -->
      {@const nextTip = [cap(nextOne(item.due_at, store.now)), repeatLabel(item.repeat)].join(" · ")}
      <!-- (Read once, as a sentence: "Every day, next one tomorrow at 07:30"; the time shown is
           the same words.) -->
      <span class="pill next" transition:widen={{ gap: 10 }} data-tip={nextTip}>
        <span class="visually-hidden">{t("{rule}, {next}", { rule: repeatLabel(item.repeat), next: nextOne(item.due_at, store.now) })}</span>
        <span aria-hidden="true">{formatDue(item.due_at, store.now)}</span>
        <Icon name="repeat" size={11} stroke={2.2} />
      </span>
    {/if}
    <span class="acts">
      <button class="act" bind:this={menuBtn} data-item-menu={item.id} aria-haspopup="dialog" data-tip-key="Time, repeat, reminder, steps…" aria-labelledby={framed("Menu for “{name}”", textId)} aria-expanded={menuOpen} onclick={() => (cardOpen ? (cardOpen = null) : ((menuAt = onWall ? menuAnchor(menuBtn, 2) : null), (menuOpen = !menuOpen)))}
        ><Icon name="more" size={15} /></button
      >
    </span>
    {#if !onWall}{@render menus()}{/if}
  </div>

  {#if item.link || item.file || pics.length}
    <div class="attach" data-menu-line={item.id} transition:fold use:snap={lined}>
      {#if item.link}<LinkCard link={item.link} />{/if}
      {#if item.file}<FileCard path={item.file} />{/if}
      {#if pics.length}
        <div class="thumbs">
          {#each pics as p, i (p.id)}
            {@const src = store.thumbSrc(p)}
            <button class="thumb" in:blip aria-labelledby={wordId("Open picture")} data-tip-key="Open picture" ondblclick={() => openViewer(pics, i)} onclick={() => openViewer(pics, i)}>
              {#if src === NOT_OURS}
                <span class="pic-ph"><Icon name="image" size={16} stroke={1.7} /></span>
              {:else}
                <img {src} alt="" loading="lazy" decoding="async" draggable="false" onerror={() => thumbs.failed(p)} />
              {/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if steps.length || addingStep}
    <ul class="steps" bind:this={stepsEl} transition:fold>
      {#each steps as s (s.id)}
        <ItemRow item={s} nested {tint} {lined} />
      {/each}
      {#if addingStep}
        <li class="add-step" transition:fold={{ duration: 240 }}>
          <Icon name="step" size={13} />
          <input
            bind:value={stepDraft}
            bind:this={stepInput}
            placeholder={t("A step, then Enter")}
            aria-labelledby={wordId("New step")}
            onkeydown={(e) => {
              if (composing(e)) return;
              if (e.key === "Enter") {
                e.preventDefault();
                addStep(true);
              }
              if (e.key === "Escape") {
                e.stopPropagation();
                addStep(false);
              }
            }}
            onblur={() => addStep(false)}
          />
        </li>
      {/if}
    </ul>
  {/if}
</li>

<!-- Its menu, and its History or When card in the menu's place: in its row on the board, in the
     Wall's own layer on a Wall. -->
{#snippet menus()}
  {#if menuOpen}
    <ItemMenu
      {item}
      at={menuAt}
      onClose={() => (menuOpen = false)}
      onAddStep={() => (addingStep = true)}
      swap={swapping}
      {backFrom}
      onHistory={() => swapTo("history")}
      onCalendar={() => swapTo("calendar")}
    />
  {/if}
  {#if cardOpen === "history" && item.repeat}
    <RepeatHistory {item} at={menuAt} swap={swapping} onBack={() => swapTo(null)} onClose={() => (cardOpen = null)} />
  {/if}
  {#if cardOpen === "calendar"}
    <WhenCalendar {item} at={menuAt} swap={swapping} onBack={() => swapTo(null)} onClose={() => (cardOpen = null)} />
  {/if}
{/snippet}

<style>
  .wrap {
    list-style: none;
    transition: opacity 0.15s;
  }
  /* While carried, its place stays as a dashed gap (it fades in, and back out on the drop). */
  .row {
    outline: 1.5px dashed transparent;
    outline-offset: -1.5px;
  }
  .wrap.carried > .row {
    outline-color: var(--edge);
  }
  .row > *,
  .wrap > .attach,
  .wrap > .steps {
    transition: opacity 0.18s var(--ease-out);
  }
  .wrap.carried > .row > *,
  .wrap.carried > .attach,
  .wrap.carried > .steps {
    opacity: 0.25;
  }
  .row.focused {
    background: color-mix(in srgb, var(--focus-ring) 12%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--focus-ring);
  }
  .edit {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .mirror {
    position: absolute;
    left: -7px;
    right: 0;
    top: -2px;
    height: 24px;
    padding: 0 7px;
    overflow: hidden;
    white-space: pre;
    font: inherit;
    font-size: var(--t-base);
    line-height: 24px;
    color: transparent;
    pointer-events: none;
  }
  .mirror mark {
    background: transparent;
    color: transparent;
    text-decoration: underline dotted var(--late-ink);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  .edit .line-input {
    background: transparent;
  }
  /* The offer sits on its own line under the text, so the field keeps its width. */
  .row.offered {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .break {
    order: 9;
    flex-basis: 100%;
    height: 0;
  }
  .offer {
    order: 10;
    flex-shrink: 0;
    height: 22px;
    margin-left: 26px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-xs);
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    cursor: pointer;
    animation: offer-in 0.2s var(--ease-out);
  }
  .offer.auto {
    background: var(--chip);
    color: var(--soft);
  }
  @keyframes offer-in {
    from {
      opacity: 0;
      transform: translateX(-4px);
    }
  }
  .row {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 6px var(--s2);
    border-radius: var(--r-sm);
    transition: background-color 0.15s, box-shadow 0.15s, outline-color 0.18s var(--ease-out);
  }
  .row:hover,
  .row.menu-open {
    background: var(--hover);
  }
  /* (Its menu open: the time gives way to the ⋯ rather than show cut under it; the menu's own head
     says it whole, just below. Nothing moves. App audit time L6.) */
  .pill {
    transition: opacity 0.15s var(--ease-out);
  }
  .row.menu-open > .pill {
    opacity: 0;
  }
  .row.drop {
    background: var(--hover);
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  /* "Drop to make it a step": fades up at the row's right end while a line is held over it, set
     on the row's top edge like a legend: over neither its own words and time nor the next
     row's. */
  .row::after {
    content: attr(data-drop-label);
    position: absolute;
    right: 10px;
    top: 0;
    translate: 0 -50%;
    z-index: 2;
    padding: 1px 7px;
    border-radius: 5px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-xs);
    font-weight: 600;
    pointer-events: none;
    display: none;
    opacity: 0;
    transform: translateY(3px);
    transition: opacity 0.14s var(--ease-out), transform 0.18s var(--ease-out), display 0.18s allow-discrete;
  }
  @media (prefers-reduced-motion: reduce) {
    .row::after {
      transition: opacity 0.14s var(--ease-out), display 0.14s allow-discrete;
    }
  }
  .row.drop::after {
    display: block;
    opacity: 1;
    transform: none;
    @starting-style {
      opacity: 0;
      transform: translateY(3px);
    }
  }
  .nested .row {
    padding: 4px var(--s2) 4px 6px;
  }
  .box {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    margin-top: 2px;
    padding: 0;
    border: 1.5px solid var(--box);
    border-radius: 4px;
    background: transparent;
    color: var(--card);
    display: grid;
    place-items: center;
    cursor: pointer;
    /* Its colours ease while it is pointed at (in and out, the pointer still on its row) or ticked
       (`--box-ease`, below), never on a look change: that changes every row's colours at once, and
       easing them all worked the whole board's styles out again on every frame of it. Smooth
       round, S4. */
    transition:
      transform 0.18s var(--ease-out),
      background-color var(--box-ease, 0s),
      border-color var(--box-ease, 0s);
  }
  /* The steps' ring sits 4 px out from the box, on its middle (measured from the middle, so a
     border drawn thinner on some screens doesn't pull it off centre; a whole number of pixels
     out, so its line falls on the screen's pixels). */
  .box {
    position: relative;
  }
  .trace {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 24px;
    height: 24px;
    margin: -12px;
  }
  /* On ruled and grid paper a row is one 24 px line: the ring comes in to 3 px, so it stays
     clear of the row's edges (and of its frame when focused or dropped onto). */
  .trace.lined {
    width: 22px;
    height: 22px;
    margin: -11px;
  }
  /* The keyboard's ring goes round the steps' ring, not over it. */
  .box.traced:focus-visible {
    outline-offset: 6px;
  }
  /* Every step done: the ring has closed round the box, in full ink, and so has the box's own
     border: ready to be ticked (nothing ticks it for you). */
  .box.all {
    border-color: var(--ink);
  }
  .box.small {
    width: 14px;
    height: 14px;
    margin-top: 2px;
  }
  .box:hover {
    border-color: var(--ink);
  }
  .box:active {
    transform: scale(0.88);
  }
  .done .box {
    background: var(--done-box);
    border-color: var(--done-box);
  }
  .text {
    flex: 1;
    min-width: 0;
    font-size: var(--t-base);
    line-height: 1.4;
    overflow-wrap: anywhere;
    cursor: grab;
    user-select: none;
  }
  .row.changing > .text {
    transition: color 0.2s;
  }
  .nested .text {
    font-size: var(--t-md);
  }
  .done .text {
    color: var(--done-ink);
    text-decoration: line-through;
    text-decoration-color: var(--done-box);
  }
  .count {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    margin-top: 2px;
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 16px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .row.changing > .count {
    transition: color 0.2s;
  }
  .count.all {
    color: var(--soft);
  }
  .all-tick {
    display: inline-flex;
    padding-right: 3px;
  }
  .pill {
    flex-shrink: 0;
    margin-top: 1px;
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--chip);
    color: var(--soft);
    font-size: var(--t-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  /* (Ticked, its next time: quieter than a time still to do.) */
  .pill.next {
    background: transparent;
    color: var(--done-ink);
    font-weight: 400;
  }
  .pill.late,
  .pill.ringing {
    background: var(--danger-fill);
    color: #fff;
    font-weight: 600;
  }
  /* (Its words exactly where the line's were: back by its padding and its border, 7 px.) */
  .line-input {
    flex: 1;
    min-width: 0;
    height: 24px;
    margin: -2px 0 -2px -7px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
    outline: 0;
  }
  .acts {
    position: absolute;
    right: 4px;
    top: 3px;
    display: flex;
    gap: 2px;
    padding-left: var(--s4);
    background: linear-gradient(to right, transparent, var(--card) 14px);
    opacity: var(--row-acts, 0);
    pointer-events: var(--row-acts-pe, none);
    transition: opacity 0.12s;
  }
  /* The pointer over the row shows its ⋯ and eases its box's colours through values the row
     hands down, not `.row:hover .acts` / `.row:hover > .box`: a `:hover` rule's parts are looked
     for in everything the pointer comes into or leaves, every ⋯ and box of a note on entering it
     (with the other such rules, ~680 elements of a big note on each press). Smooth round, S13. */
  .row:hover {
    --row-acts: 1;
    --row-acts-pe: auto;
    --box-ease: 0.18s;
  }
  .row.changing {
    --box-ease: 0.18s;
  }
  /* (The pointer just gone from the box, its row too in the same move: its ink eases back as it
     came. lib/changing.svelte.ts `easeOut`; breakage fix round, board L1.) */
  .box:global([data-ease-out]) {
    --box-ease: 0.18s;
  }
  .tint .acts {
    background: linear-gradient(to right, transparent, var(--tint) 14px);
  }
  .nested .acts {
    top: 1px;
  }
  .row.menu-open .acts,
  .acts:focus-within {
    opacity: 1;
    pointer-events: auto;
  }
  /* (A line held over it: its time stays in sight, not its ⋯.) */
  .row.drop .acts {
    opacity: 0;
  }
  /* (Being edited: the field has the whole row, the end of what is typed never under the ⋯ and
     its fade. App audit board M5. A class, not a `:has()`: that made every restyle of a big board
     look into each row.) */
  .row.editing > .acts {
    opacity: 0;
    pointer-events: none;
  }
  .act {
    width: 26px;
    height: 26px;
    border: 0;
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .act:hover {
    background: var(--chip);
    color: var(--ink);
  }
  /* (A step under an idea: its ⋯ on the idea's tint, not a white tile on it; the card's white
     once pointed at, as the idea's own buttons. App audit board L5.) */
  .row.tint > .acts > .act {
    background: transparent;
  }
  .row.tint > .acts > .act:hover {
    background: var(--card);
  }
  .attach {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 var(--s2) 6px 34px;
  }
  .nested .attach {
    padding-left: 28px;
  }
  .thumbs {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .thumb {
    width: 64px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    overflow: hidden;
    background: var(--chip);
    box-shadow: inset 0 0 0 1px var(--line);
    cursor: zoom-in;
  }
  .thumb img,
  .thumb .pic-ph {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .thumb .pic-ph {
    display: grid;
  }
  .steps {
    margin: -2px 0 2px 26px;
    padding: 0 0 0 6px;
    border-left: 1.5px solid var(--line);
  }
  .add-step {
    list-style: none;
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: 4px 6px;
    color: var(--muted);
  }
  .add-step input {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: var(--t-md);
    color: var(--ink);
    outline: 0;
  }
</style>
