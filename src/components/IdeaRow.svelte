<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One idea (in a note's tinted part, or in the Inbox strip): its words in italics, its steps'
  // progress, Make it a task and Delete on hover, its link / file and its steps. Double-click (or
  // Enter on the board) edits it; press and drag the words to carry it elsewhere. The tint comes
  // from where it sits (--tint, --idea-ink, --corner).
  import { DoneHold, glideOrder } from "../lib/doneHold.svelte";
  import { composing } from "../lib/compose";
  import { tick, untrack } from "svelte";
  import { coveredBy, crosses } from "../lib/rowCut";
  import Icon from "./Icon.svelte";
  import ItemRow from "./ItemRow.svelte";
  import LinkCard from "./LinkCard.svelte";
  import FileCard from "./FileCard.svelte";
  import ThingLink from "./page/ThingLink.svelte";
  import StepTrace from "./StepTrace.svelte";
  import { store, NO_ITEMS } from "../lib/store.svelte";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { snap } from "../lib/snap";
  import { fold, widen } from "../lib/motion";
  import type { Item } from "../lib/types";
  import { t } from "../lib/i18n.svelte";
  import { Changing } from "../lib/changing.svelte";
  import { framed, lineTextId, rowNumber, wordId } from "../lib/wordLabels";

  // (`as`: "li" in a list of lines, as in the Inbox strip. `steps`, `doneLast`: given by its note,
  // NoteCard, so a write elsewhere on the board never wakes this row; else read from the store.
  // App audit speed M12.)
  let {
    item,
    lined = false,
    gap = 7,
    as = "div",
    steps: stepsIn = undefined,
    doneLast = undefined,
  }: { item: Item; lined?: boolean; gap?: number; as?: "div" | "li"; steps?: Item[]; doneLast?: boolean } = $props();

  let editing = $state(false);
  let draft = $state("");
  // (Its steps follow its note: done ones after the others only when the note asks for it.)
  // (A step just ticked keeps its place a moment, then glides to the end: lib/doneHold.)
  const hold = new DoneHold();
  $effect(() => () => hold.stop());
  let steps = $derived(hold.order(stepsIn ?? store.stepsOf.get(item.id) ?? NO_ITEMS, doneLast ?? store.doneLastIds.has(item.note_id)));
  let stepsEl = $state<HTMLUListElement>();
  glideOrder(
    () => stepsEl,
    () => steps.map((i) => i.id),
  );
  let stepsDone = $derived(steps.filter((s) => s.done_at != null).length);
  /** What it links to ("Link to…"), after its words. */
  let linked = $derived(store.linkOfLine(item.id));
  /** (In the page beside the board: ItemRow.) */
  const inPage = () => !!rowEl?.closest("[data-beside]");
  let focused = $derived(store.focus?.item === item.id && !inPage());
  let dropHere = $derived(itemDrag.target?.kind === "idea" && itemDrag.target.id === item.id && !!itemDrag.target.beside === inPage());
  let carried = $derived(itemDrag.item?.id === item.id || itemDrag.away.includes(item.id));
  let allSteps = $derived(steps.length > 0 && stepsDone === steps.length);
  // (Its count eases its colour only as its last step is ticked or unticked, never on a look
  // change: lib/changing.svelte.ts, smooth round S4.)
  const changing = new Changing(() => allSteps);
  // (Its buttons say their words through the app's one copy of them and its own words, `textId`:
  // a language switch never rewrites every idea. Smooth round, S6 a.)
  // (Its own number in it: a line shown twice for a moment never gives two elements one id.
  // Breakage fix round, board L3.)
  const rowN = rowNumber();
  let textId = $derived(lineTextId(item.id, rowN));

  function focusSelect(el: HTMLInputElement) {
    el.focus();
    el.select();
  }
  let rowEl = $state<HTMLElement>();
  /** How much of its words its buttons cover while they show (rowCut.ts): they fade out before them. */
  let cut = $state(0);
  /** The keyboard on its buttons: they show, and its count gives way to them. */
  let onActs = $state(false);
  const showActs = () => (cut = coveredBy(rowEl));
  // (Edited, or its steps' count come or gone, while its buttons show: measured again, as a task's.)
  $effect(() => {
    void [editing, item.text, steps.length];
    if (!untrack(() => onActs || !!rowEl?.matches(":hover"))) return;
    const again = () => void ((onActs || rowEl?.matches(":hover")) && showActs());
    void tick().then(again);
    const t = setTimeout(again, 280);
    return () => clearTimeout(t);
  });
  function hideActs() {
    setTimeout(() => cut && !rowEl?.matches(":hover") && !onActs && (cut = 0), 200);
  }
  function start() {
    draft = item.text;
    editing = true;
  }
  async function end() {
    if (!editing) return;
    editing = false;
    if (draft.trim() !== item.text) await store.editItem(item, draft);
  }
</script>

<svelte:element this={as} class="idea-wrap" class:lined transition:fold={{ gap }} class:carried>
  <!-- svelte-ignore a11y_no_static_element_interactions (only told it is pointed at, to fade its words under its buttons) -->
  <div class="idea" class:drop={dropHere} class:focused class:editing class:changing={changing.on} data-drop-item={item.id} data-drop-kind="idea" data-drop-label={dropHere ? t("Drop to make it the first step") : null} data-line={item.id} class:linked={!!linked} class:cut={cut > 0} style:--cut={cut > 0 ? `${cut}px` : null} bind:this={rowEl} onpointerover={(e) => crosses(e) && showActs()} onpointerout={(e) => cut && crosses(e) && hideActs()} class:keyed={onActs} onfocusin={(e) => (onActs = !!(e.target as Element).closest(".acts")) && showActs()} onfocusout={(e) => ((onActs = false), cut && crosses(e) && hideActs())}>
    {#if editing}
      <input
        class="line-input idea-input"
        bind:value={draft}
        use:focusSelect
        id={textId}
        aria-labelledby={wordId("Edit idea")}
        onkeydown={(e) => {
          // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
          if (composing(e)) return;
          if (e.key === "Enter") end();
          if (e.key === "Escape") {
            e.stopPropagation();
            end();
          }
          // Backspace at the start of the line: it becomes a task.
          const el = e.currentTarget;
          if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0) {
            e.preventDefault();
            const text = draft;
            editing = false;
            store.flipKind({ ...item, text: text.trim() || item.text });
          }
        }}
        onblur={end}
      />
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="idea-text" id={textId} ondblclick={start} onpointerdown={(e) => itemDrag.press(e, item)}>{item.text}{#if linked}{" "}<ThingLink link={linked} />{/if}</span>
    {/if}
    <!-- Its steps' progress: an idea has no checkbox, so a small pie beside the count. -->
    {#if steps.length && !editing}
      {@const all = allSteps}
      {@const label = t("{a} of {n} steps done", { a: stepsDone, n: steps.length })}
      <span class="count" class:all transition:widen={{ gap: 10 }} data-tip={label}
        ><StepTrace shape="pie" size={12} stroke={1.25} done={stepsDone} total={steps.length} /><span aria-hidden="true">{stepsDone}/{steps.length}</span><span class="visually-hidden">{label}</span></span
      >
    {/if}
    <!-- (Hidden while it is edited, by a class: the field has the whole row, the end of what is
         typed never under the buttons, and they fade out and back in as the task row's do. App
         audit board M5; fixes audit board-places L4.) -->
    <span class="acts">
      <!-- (Its link has its place: "Make it a task" is in its menu, and Backspace.) -->
      {#if !linked}<button class="make" aria-labelledby={framed("Make it a task: “{name}”", textId)} data-tip-key="Make it a task" data-tip-keys="Backspace" onclick={() => store.flipKind(item)}>{t("Make it a task")}</button>{/if}
      <button class="act" data-tip-key="Delete" data-tip-keys="Delete" aria-labelledby={framed("Delete “{name}”", textId)} onclick={() => store.deleteItem(item)}><Icon name="trash" size={14} /></button>
    </span>
  </div>
  {#if item.link}<div class="idea-attach" data-menu-line={item.id} transition:fold use:snap={lined}><LinkCard link={item.link} /></div>{/if}
  {#if item.file}<div class="idea-attach" data-menu-line={item.id} transition:fold use:snap={lined}><FileCard path={item.file} /></div>{/if}
  {#if steps.length}
    <ul class="idea-steps" bind:this={stepsEl} transition:fold>
      {#each steps as s (s.id)}
        <ItemRow item={s} nested tint {lined} />
      {/each}
    </ul>
  {/if}
</svelte:element>

<style>
  .idea-wrap {
    transition: opacity 0.15s;
  }
  .idea-wrap.carried {
    opacity: 0.35;
  }
  .idea {
    position: relative;
    display: flex;
    align-items: flex-start;
    min-height: 22px;
    margin: -3px -6px;
    padding: 3px 6px;
    border-radius: var(--r-sm);
    transition: box-shadow 0.15s;
  }
  .idea.drop {
    box-shadow: inset 0 0 0 1.5px var(--idea-ink);
  }
  .idea.drop::after {
    content: attr(data-drop-label);
    position: absolute;
    right: 6px;
    bottom: -10px;
    z-index: 2;
    padding: 1px 7px;
    border-radius: 5px;
    background: var(--ink);
    color: var(--card);
    font-family: var(--sans);
    font-style: normal;
    font-size: var(--t-xs);
    font-weight: 600;
    pointer-events: none;
  }
  /* (Its link is never under its button: as it is pointed at, nothing moves and it can be pressed.) */
  .idea.linked > .idea-text {
    padding-right: 38px;
  }
  .idea.linked > .acts {
    padding-left: 0;
  }
  /* The steps' count beside an idea, after its small ring. */
  .count {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin: 4px 0 0 10px;
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 14px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    --trace: var(--idea-ink);
    /* (It gives way to the buttons, as a task's time does.) */
    opacity: var(--idea-count, 1);
    transition: opacity 0.15s var(--ease-out);
  }
  .idea.changing > .count {
    transition: color 0.2s, opacity 0.15s var(--ease-out);
  }
  .count.all {
    color: var(--soft);
  }
  .idea-text {
    flex: 1;
    min-width: 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: 16.5px;
    line-height: 1.32;
    color: var(--idea-ink);
    overflow-wrap: anywhere;
    cursor: grab;
    user-select: none;
    --words-cut: var(--idea-acts, 0);
    transition: --words-cut 0.12s;
  }
  /* (As a task's: ItemRow. A little more room at the left: an italic's first letter leans out.) */
  .idea.cut > .idea-text {
    mask:
      linear-gradient(to right, #000 calc(100% - var(--cut) - 14px), rgb(0 0 0 / calc(1 - var(--words-cut))) calc(100% - var(--cut))) -4px 0 / calc(100% + 4px) 1lh no-repeat,
      linear-gradient(#000 0 0) -4px 1lh / calc(100% + 8px) calc(100% - 1lh + 4px) no-repeat;
    mask-clip: no-clip;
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
  /* (Its words as the idea's own: the same size and ink, nothing jumps on a double-click. App
     audit board L4.) */
  .idea-input {
    font-family: var(--serif);
    font-style: italic;
    font-size: 16.5px;
    color: var(--idea-ink);
    height: 26px;
  }
  .acts {
    position: absolute;
    top: 1px;
    right: 0;
    display: flex;
    gap: 2px;
    padding-left: var(--s4);
    /* (No ground of their own: the words fade out before them, `.cut`.) */
    opacity: var(--idea-acts, 0);
    pointer-events: var(--idea-acts-pe, none);
    transition: opacity 0.12s;
  }
  /* (Shown by values the idea hands down, not `.idea:hover .acts`: a `:hover` rule's parts are
     looked for in everything the pointer comes into, every idea's buttons of a note on entering
     it. Smooth round, S13.) */
  .idea:hover {
    --idea-acts: 1;
    --idea-acts-pe: auto;
    --idea-count: 0;
  }
  .idea.keyed {
    --idea-acts: 1;
    --idea-count: 0;
  }
  .idea.drop {
    --idea-count: 1;
  }
  .acts:focus-within {
    opacity: 1;
    pointer-events: auto;
  }
  .idea.editing .acts {
    opacity: 0;
    pointer-events: none;
  }
  .act {
    width: 26px;
    height: 26px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  /* (The card's own white, never its card colour: on a coloured card's paler slip, the colour
     would read darker than the slip. Card colours, UI audit 5.) */
  .act:hover {
    background: var(--card-plain);
    color: var(--ink);
  }
  .make {
    height: 26px;
    padding: 0 9px;
    border: 0;
    border-radius: var(--r-sm);
    background: var(--card-plain);
    box-shadow: 0 0 0 1px var(--corner);
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--soft);
    cursor: pointer;
    white-space: nowrap;
  }
  .make:hover {
    color: var(--ink);
  }
  .idea-attach {
    padding: 6px 0 2px;
  }
  .idea-steps {
    margin: 4px 0 0 4px;
    padding: 0 0 0 6px;
    border-left: 1.5px solid var(--corner);
  }
  .idea.focused {
    background: color-mix(in srgb, var(--focus-ring) 12%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--focus-ring);
  }

  /* On ruled and grid paper every row is one 24 px line. */
  .lined .count {
    margin-top: 5px;
  }
  .lined .idea {
    margin: 0 -6px;
    padding: 0 6px;
    min-height: 24px;
  }
  .lined .idea-text {
    line-height: 24px;
  }
  .lined .idea-steps {
    margin-top: 0;
  }
</style>
