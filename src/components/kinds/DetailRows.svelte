<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A thing's details, one a line, the same on its page and on its card (4-type, 4-symbol): those always there
  // or filled, then "2 more: …" for the others. A value clicked (Enter, or a first letter) is written in where
  // it is (CellEdit); Tab goes on to the next one, ↑ ↓ from one to the other. A tick is turned; a link, a web
  // address are followed. Drawn by lib/cellHtml.ts, as in a list.
  import "./cells.css";
  import { tick, untrack } from "svelte";
  import CellEdit from "./CellEdit.svelte";
  import Icon from "../Icon.svelte";
  import { cellHtml, pressOf } from "../../lib/cellHtml";
  import type { Left } from "../../lib/cellWriting";
  import { isTyped } from "../../lib/cells";
  import { fresh, sawCells, seenCells } from "../../lib/kindWords.svelte";
  import { fieldsOf, noteOfRef, setCell, splitDetails, ThingDetails, wordsOfCell } from "../../lib/kinds.svelte";
  import { followThing, thingLook } from "../../lib/links.svelte";
  import { types } from "../../lib/modal";
  import { crumbIn, crumbOut, fold } from "../../lib/motion";
  import { store } from "../../lib/store.svelte";
  import { t } from "../../lib/i18n.svelte";
  import type { Cell, Ref, ThingField, ThingKind } from "../../lib/types";

  let {
    of,
    kind,
    readOnly = false,
    card = false,
    onFollow,
    onAdd,
  }: {
    of: Ref;
    kind: ThingKind;
    readOnly?: boolean;
    /** On the word's card: closer together. */
    card?: boolean;
    /** A link in it was followed. */
    onFollow?: () => void;
    /** "Add a detail", while the kind has none. */
    onAdd?: (from: HTMLElement) => void;
  } = $props();

  const d = new ThingDetails(() => of);
  $effect(() => d.start());
  $effect(() => {
    if (d.ready) sawCells(of, d.cells);
  });
  /** Left a moment ago, on its way to the notes: shown at once. */
  let kept = $state.raw<Readonly<Record<string, Cell | null>>>({});
  let keptOver: ReturnType<typeof setTimeout> | undefined;
  $effect.pre(() => {
    void d.cells;
    kept = {};
  });
  $effect(() => () => clearTimeout(keptOver));
  // (Nothing filled yet, as it has just been told what it is: known at once, so every line comes together.)
  let bare = $derived.by(() => {
    const note = noteOfRef(of);
    return note == null || !store.pageOf(note)?.details;
  });
  let ready = $derived(d.ready || bare || seenCells(of) !== undefined);
  let cells = $derived.by(() => {
    const out: Record<string, Cell> = { ...(d.ready ? d.cells : seenCells(of)) };
    for (const [f, c] of Object.entries(kept)) if (c == null) delete out[f]; else out[f] = c;
    return out;
  });
  let fields = $derived(fieldsOf(kind.id));
  /** Its lines as they are first read come all together, in place; one added or taken out later glides. */
  let read = false;
  $effect(() => {
    if (ready) requestAnimationFrame(() => (read = true));
  });
  const comes = () => ({ y: 0, ...(read ? {} : { duration: 0 }) });
  /** "2 more" opened. */
  let all = $state(false);
  let editing = $state<string | null>(null);
  let first = $state<string | null>(null);
  let split = $derived(splitDetails(fields, cells));
  // (Emptied while it is written in, one that is behind "more" stays until the keyboard leaves it.)
  let shown = $derived(all ? fields : fields.filter((f) => split.shown.includes(f) || f.id === editing));
  let root = $state<HTMLElement>();

  const canEdit = (f: ThingField) => !readOnly && isTyped(f);
  const valueOf = (id: string) => root?.querySelector<HTMLElement>(`[data-cell="${id}"]`);
  async function focusOn(id: string | undefined) {
    if (id == null) return;
    await tick();
    valueOf(id)?.focus({ preventScroll: true });
    valueOf(id)?.scrollIntoView({ block: "nearest" });
  }
  function open(f: ThingField, typed: string | null = null) {
    if (!canEdit(f)) return;
    if (f.type === "tick") return turn(f);
    first = typed;
    editing = f.id;
  }
  function keep(f: ThingField, value: Cell | null) {
    kept = { ...kept, [f.id]: value };
    clearTimeout(keptOver);
    // (Refused, and said: what is there shows again.)
    keptOver = setTimeout(() => (kept = {}), 2500);
  }
  function turn(f: ThingField) {
    const on = !cells[f.id];
    keep(f, on ? 1 : null);
    void setCell(of, f.id, on ? 1 : null);
  }
  function left(f: ThingField, how: Left, value?: Cell | null) {
    if (value !== undefined) keep(f, value);
    const rows = shown.filter(canEdit);
    const i = rows.findIndex((x) => x.id === f.id);
    editing = null;
    if (how === "away") return;
    const next = how === "tab" ? rows[i + 1] : how === "back-tab" ? rows[i - 1] : undefined;
    if (next && next.type !== "tick") return open(next);
    // (Past the last one: on to what follows.)
    if (!next && how === "tab") void tick().then(() => (root?.querySelector<HTMLElement>(".more") ?? valueOf(f.id))?.focus({ preventScroll: true }));
    else void focusOn((next ?? f).id);
  }
  function press(e: MouseEvent, f: ThingField) {
    const on = pressOf(e.target);
    if (on && "href" in on) return void store.backend.openUrl(on.href).catch((err) => store.showToast(() => t("Couldn’t open the link: {error}", { error: String(err) })));
    if (on && "to" in on) return void (onFollow?.(), followThing(on.to));
    open(f);
  }
  function keys(e: KeyboardEvent, f: ThingField) {
    if (e.target !== e.currentTarget) return;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    const i = shown.indexOf(f);
    if (plain && (e.key === "Enter" || e.key === "F2" || (e.key === " " && f.type === "tick"))) open(f);
    else if (plain && e.key === "ArrowDown" && shown[i + 1]) void focusOn(shown[i + 1].id);
    else if (plain && e.key === "ArrowUp" && shown[i - 1]) void focusOn(shown[i - 1].id);
    else if (plain && (e.key === "Delete" || e.key === "Backspace") && canEdit(f) && cells[f.id] != null) (keep(f, null), void setCell(of, f.id, null));
    else if (types(e) && e.key.length === 1 && e.key !== " " && canEdit(f) && f.type !== "tick") open(f, e.key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  async function more() {
    all = !all;
    if (all) await focusOn(split.more[0]?.id);
  }
  // Just told what it is, on its page: the first detail, ready to type (4-type). One whose field opens a list
  // or a month only has the keyboard: a letter, or Enter, opens it; nothing pops up unasked. All filled: the
  // first; none yet: "Add a detail".
  $effect(() => {
    if (card || readOnly || fresh.note == null || fresh.note !== noteOfRef(of) || !d.ready) return;
    untrack(() => {
      fresh.note = null;
      const f = shown.find((x) => canEdit(x) && x.type !== "tick" && cells[x.id] === undefined);
      if (f && (f.type === "text" || f.type === "number" || f.type === "web")) open(f);
      else if (shown.length) void focusOn((f ?? shown[0]).id);
      else void tick().then(() => root?.querySelector<HTMLElement>(".more")?.focus({ preventScroll: true }));
    });
  });
</script>

<div class="rows" class:card bind:this={root}>
  {#each shown as f (f.id)}
    {@const cell = cells[f.id]}
    {@const html = cellHtml(f, cell, thingLook, { now: store.now, long: !card, still: !canEdit(f) })}
    <div class="row" transition:fold={comes()}>
      <span class="label">{#if f.type === "calc"}<i aria-hidden="true">ƒ</i>{/if}{f.name}</span>
      {#if editing === f.id}
        <div class="edit"><CellEdit {of} field={f} {cell} {first} onLeave={(how, value) => left(f, how, value)} /></div>
      {:else if canEdit(f)}
        <!-- svelte-ignore a11y_click_events_have_key_events (its keys: `keys`) -->
        <div class="value" class:wide={f.type === "text"} data-cell={f.id} role="button" tabindex="0" aria-label={t("{name}: {value}", { name: f.name, value: wordsOfCell(f, cell) || t("Empty (detail)") })} onclick={(e) => press(e, f)} onkeydown={(e) => keys(e, f)}>
          {#if html}{@html html}{:else if ready}<span class="none">{t("Empty (detail)")}</span>{/if}
        </div>
      {:else}
        <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
        <div class="value still" class:wide={f.type === "text"} data-cell={f.id} onclick={(e) => press(e, f)}>{#if html}{@html html}{:else if ready}<span class="none">–</span>{/if}</div>
      {/if}
    </div>
  {/each}
  {#if ready && split.more.length}
    <div class="row last" transition:fold={comes()}>
      <button class="more" aria-expanded={all} onclick={more}
        ><Icon name={all ? "minus" : "plus"} size={14} stroke={1.8} /><span class="says">{#key all}<span in:crumbIn out:crumbOut>{all ? t("Show fewer") : t("{n} more: {names}", { n: split.more.length, names: split.more.map((f) => f.name).join(", ") })}</span>{/key}</span></button
      >
    </div>
  {/if}
  {#if ready && onAdd && !readOnly && (!fields.length || !card)}
    <!-- (None yet: it says so. Some: a quiet line at their end, on a page, shown where one points or by Tab, as
         the list's "Name of the list": a first total one press from the page.) -->
    <div class="row last" class:quiet={fields.length > 0} transition:fold={comes()}>
      <button class="more" onclick={(e) => onAdd(e.currentTarget)}><Icon name="plus" size={14} stroke={1.8} /><span class="says"><span>{t("Add a detail")}</span></span></button>
    </div>
  {/if}
</div>

<style>
  /* (One grid: the names as wide as the longest needs, every value starting at the same place.) */
  .rows {
    --line: 34px;
    --gap: 18px;
    --name: 96px;
    --over: 9px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    font-size: var(--t-base);
  }
  .rows.card {
    --line: 28px;
    --name: 76px;
    font-size: var(--t-md);
  }
  .row {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: start;
    min-height: var(--line);
  }
  .label {
    box-sizing: border-box;
    min-width: var(--name);
    max-width: 168px;
    padding: calc((var(--line) - 20px) / 2) var(--gap) 0 0;
    font-size: var(--t-md);
    line-height: 20px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .card .label {
    max-width: 120px;
  }
  .label i {
    margin-right: 4px;
    font-family: var(--serif);
    font-size: 15px;
    line-height: 1;
  }
  /* (The value's ground reaches 9 px past its words, as the field's: opening it moves nothing.) */
  .value,
  .edit {
    min-width: 0;
    margin: calc((var(--line) - 30px) / 2) 0 calc((var(--line) - 30px) / 2) calc(-1 * var(--over));
  }
  .value {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    min-height: 30px;
    padding: 2px var(--over);
    border-radius: var(--r-sm);
    line-height: 20px;
    color: var(--ink);
    cursor: text;
    overflow-wrap: anywhere;
  }
  .value.still {
    cursor: default;
  }
  .value:not(.still):hover {
    background: var(--hover);
  }
  .value:focus-visible {
    outline-offset: -1px;
  }
  /* (A long line of words is read whole here; in a list it is cut.) */
  .value.wide :global(.dc-t) {
    white-space: normal;
  }
  .value :global(.dc-choice),
  .value :global(.dc-thing) {
    margin: 1px 6px 1px 0;
  }
  .none {
    color: var(--muted);
    opacity: 0.8;
  }
  .row.last {
    align-items: center;
  }
  .more {
    grid-column: 1 / -1;
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 11px;
    box-sizing: border-box;
    max-width: calc(100% + 8px);
    height: 28px;
    margin-left: -6px;
    padding: 0 9px 0 6px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  .more :global(svg) {
    flex: none;
  }
  .more:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .more:focus-visible {
    outline-offset: -2px;
  }
  .quiet > .more {
    opacity: 0;
    transition:
      opacity 0.12s,
      background-color 0.12s,
      color 0.12s;
  }
  .rows:hover .quiet > .more,
  .quiet > .more:focus-visible {
    opacity: 1;
  }
  @media (hover: none) {
    .quiet > .more {
      opacity: 1;
    }
  }
  .says {
    display: grid;
    min-width: 0;
  }
  .says > span {
    grid-area: 1 / 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
