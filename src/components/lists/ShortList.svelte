<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A list where there is little room: beside the board, docked, on a Wall (8-a, 8-narrow). Names, and one
  // thing said of each: how a board's note stands, over its bar; a thing's detail the list goes by. No
  // controls. The first lines, then "Show all 1,000"; on a Wall nothing scrolls, so a few and how many more.
  // One Tab stop: ↑ ↓ Page Up Page Down Home End go through the lines, Enter opens one, Esc goes back to the
  // page's words.
  import { tick, untrack } from "svelte";
  import { fadeQuick } from "../../lib/motion";
  import { InView } from "../../lib/inView.svelte";
  import { cardFields, factOf } from "../../lib/cardFace";
  import { esc, signHtml } from "../../lib/cellHtml";
  import { thingLook } from "../../lib/links.svelte";
  import { noteTitle } from "../../lib/names";
  import { openThing } from "../../lib/trail.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { store } from "../../lib/store.svelte";
  import type { ListLine } from "../../lib/lists.svelte";
  import { STANDING_WORDS, barHtml, factsWords } from "./boardCells";
  import { glideUnder, moved, placeOf, were } from "./listMotion";
  import { nextTo, nowhere } from "./keyboard";
  import { lineLook } from "./lineLook";
  import NoLines from "./NoLines.svelte";
  import type { ListParts, ListRoom } from "./listParts";

  let { room, ...parts }: ListParts & { room: ListRoom } = $props();

  const FIRST = 25;
  const ON_WALL = 6;
  let wall = $derived(room.spot === "wall");
  let few = $derived(wall ? ON_WALL : FIRST);
  let whole = $state(false);
  // (Two or three more than the few: all of them, rather than a line to ask for them.)
  let shown = $derived((whole && !wall) || parts.lines.length <= few + 2 ? parts.lines : parts.lines.slice(0, few));
  let isBoard = $derived("board" in parts.list.of);
  let fields = $derived(cardFields(parts.data, parts.list));
  let one = $derived(parts.list.sort[0] && parts.data.field(parts.list.sort[0].by) ? (fields.fact && fields.fact.id === parts.list.sort[0].by ? fields.fact : fields.say) : (fields.say ?? fields.fact));

  const place = untrack(() => placeOf(parts.data));
  let body = $state<HTMLElement>();
  /** The line the keyboard is on, or comes back to. */
  let at = $state<number | null>(untrack(() => place.line));
  let held = $state(false);
  let index = $derived(shown.findIndex((l) => l.id === at));
  const rows = new InView({
    body: () => body,
    count: () => shown.length,
    guess: () => (untrack(() => isBoard) ? 55 : 45),
    key: (i) => `l${shown[i]?.id}`,
    pin: () => (held ? index : -1),
  });
  $effect(() => {
    if (body) return rows.start();
  });
  // (The line with the keyboard gone, or put elsewhere: the keyboard is on it there, else on the one now in its
  // place. Looked at before it is drawn again, done just after.)
  let box = $state<HTMLElement>();
  let before: readonly ListLine[] = [];
  $effect.pre(() => {
    const now = shown;
    untrack(() => {
      const was = before;
      before = now;
      if (was === now || !box?.contains(document.activeElement)) return;
      void tick().then(() => {
        if (!box || !nowhere()) return;
        if (index < 0 && at != null) at = nextTo(was.map((l) => l.id), shown.map((l) => l.id), at);
        void go(Math.max(0, index));
      });
    });
  });

  function html(l: ListLine): string {
    const look = lineLook(l);
    const sign = `<span class="sl-sign">${signHtml(look)}</span><span class="sl-name dc-t">${esc(noteTitle(l.note))}</span>`;
    if (isBoard) {
      const f = parts.data.facts(l);
      if (!f.standing) return sign;
      const late = f.standing === "late" ? `<b>${esc(t(STANDING_WORDS.late))}</b> · ` : "";
      return `${sign}<span class="sl-says">${late}${esc(t("{a} of {b}", { a: f.done, b: f.all }))}</span>${barHtml(f, look.colour ?? "")}`;
    }
    const says = factOf(one, l);
    return `${sign}${says ? `<span class="sl-says dc-t">${says.name ? `<i>${esc(says.name)}</i> ` : ""}${esc(says.text)}</span>` : ""}`;
  }
  function label(l: ListLine): string {
    if (isBoard) return [noteTitle(l.note), ...factsWords(parts.data.facts(l), store.now)].join(", ");
    const says = factOf(one, l);
    return says && one ? `${noteTitle(l.note)}, ${t("{name}: {value}", { name: one.name, value: says.text })}` : noteTitle(l.note);
  }

  /** The keyboard comes into it (Enter on the list): where it was last, else its first line. */
  export function focusIn() {
    void go(Math.max(0, index));
  }
  /** On its way to another line (how many moves asked): the one it leaves may go first, far off, and the
   * keyboard with it; it hasn't left the list, and the line it goes to stays made until it has it. */
  let going = 0;
  const gone = (e: FocusEvent) => void (going || body?.contains(e.relatedTarget as Node) || (held = false));
  async function go(i: number) {
    const l = shown[i];
    if (!l) return void (box?.querySelector<HTMLElement>("button") ?? { focus: () => parts.leave() }).focus({ preventScroll: true });
    at = place.line = l.id;
    held = true;
    going++;
    rows.bring(i, 48);
    await tick();
    going--;
    if (at !== l.id) return;
    body?.querySelector<HTMLElement>(`button[data-id="${l.id}"]`)?.focus({ preventScroll: true });
  }
  function keys(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const on = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-id]");
    const last = shown.length - 1;
    const to = !on ? -1 : e.key === "ArrowDown" ? Math.min(last, index + 1) : e.key === "ArrowUp" ? Math.max(0, index - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : e.key === "PageDown" ? Math.min(last, index + 10) : e.key === "PageUp" ? Math.max(0, index - 10) : -1;
    if (e.key === "Escape") parts.leave();
    else if (to >= 0) void go(to);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  async function all() {
    const was = body && were(body, ":scope > .row");
    whole = !whole;
    await tick();
    if (body && was) moved(body, ":scope > .row", was, undefined);
    if (!whole) rows.look();
  }
  // (A note ticked elsewhere, one that came or went: what is under the list keeps its calm.)
  let tall = 0;
  $effect(() => {
    void shown.length;
    const h = body?.offsetHeight ?? 0;
    if (tall && h && shown.length < 60 && !whole) glideUnder(body!.closest(".list-block") ?? body!, tall - h);
    tall = h;
  });
</script>

<div class="short-list" data-body bind:this={box}>
  {#if shown.length}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions (its keys, from any line) -->
    <div class="rows" class:board={isBoard} role="list" aria-label={parts.list.name || parts.data.board?.name || parts.data.kind?.name} bind:this={body} onkeydown={keys} onfocusin={() => (held = true)} onfocusout={gone}>
      {#each rows.pieces as p (p.key)}
        {#if p.i < 0}<div class="gap" style:height="{p.gap}px" aria-hidden="true"></div>
        {:else if shown[p.i]}
          {@const l = shown[p.i]}
          <div class="row" class:away={l.note.archived} role="listitem" aria-setsize={parts.lines.length} aria-posinset={p.i + 1} data-id={l.id} use:rows.measure={p.i}>
            <button data-id={l.id} tabindex={l.id === at || (index < 0 && p.i === 0) ? 0 : -1} aria-label={label(l)} onfocus={() => (at = place.line = l.id)} onclick={() => openThing({ note: l.id }, "link")}>{@html html(l)}</button>
          </div>
        {/if}
      {/each}
    </div>
    {#if shown.length < parts.lines.length || whole}
      {#if wall}<p class="more">{t("{n} more", { n: parts.lines.length - shown.length })}</p>
      {:else}<button class="more" in:fadeQuick onclick={all}>{whole ? t("Show fewer") : t("Show all {n}", { n: new Intl.NumberFormat(i18n.locale).format(parts.lines.length) })}</button>{/if}
    {/if}
  {:else}<NoLines {...parts} />{/if}
</div>

<style>
  .short-list {
    position: relative;
  }
  .rows {
    position: relative;
  }
  .row {
    border-top: 1px solid var(--line);
  }
  /* (Pressed, its ground reaches past the words on each side: they stay on the page's line.) */
  .row button {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 10px;
    row-gap: 6px;
    box-sizing: border-box;
    width: calc(100% + 16px);
    min-height: 44px;
    margin: 0 -8px;
    padding: 10px 8px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: 400 var(--t-base) / 20px var(--sans);
    text-align: left;
    cursor: pointer;
    transition: background-color 0.12s;
  }
  .row button:hover {
    background: var(--hover);
  }
  .row button:focus-visible {
    outline-offset: -2px;
  }
  .row :global(.sl-sign) {
    display: grid;
    place-items: center start;
    min-width: 10px;
  }
  .row :global(.dc-sign) {
    margin: 0;
  }
  .row :global(.dc-sign.note) {
    width: 10px;
    height: 10px;
  }
  .row :global(.sl-name) {
    font-weight: 550;
  }
  .row :global(.sl-says) {
    max-width: 46cqw;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: var(--soft);
  }
  .row :global(.sl-says b) {
    font-weight: 600;
    color: var(--late-ink);
  }
  .row :global(.sl-says i) {
    font-style: normal;
    color: var(--muted);
  }
  .row :global(.dc-bar) {
    grid-column: 2 / -1;
  }
  .row.away :global(.sl-name) {
    color: var(--muted);
  }
  .more {
    display: block;
    margin: 2px 0 0 -10px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--muted);
    font: 400 var(--t-md) / 32px var(--sans);
  }
  p.more {
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--line);
    border-radius: 0;
  }
  button.more {
    cursor: pointer;
  }
  button.more:hover {
    background: var(--hover);
    color: var(--ink);
  }
</style>
