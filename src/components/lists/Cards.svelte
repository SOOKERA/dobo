<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A list as cards (5-cards): the page's first picture, else the note's, else its first words, else its sign
  // on a wash of its colour; its name, two details, its next task. On the same quiet paper as Dobo's notes.
  //
  // Only the rows of cards in view are made (lib/inView.svelte.ts), measured as they are made, each card's
  // inside as plain HTML. A picture has its room from the start: it fades in there, and one seen before is
  // simply there. A sort, a filter: the cards still there glide to their new places.
  //
  // A real grid for the keyboard and a screen reader, one Tab stop: arrows, Home and End along a row,
  // Page Up and Page Down, Ctrl+Home and Ctrl+End; Enter opens, Space ticks its task, the menu key (or a
  // right click) shows its details to change; Esc goes back to the page's words.
  import { tick, untrack } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { awayWords, thingLook } from "../../lib/links.svelte";
  import { cardFields, factOf, faceWords, nextTask } from "../../lib/cardFace";
  import { esc, signHtml } from "../../lib/cellHtml";
  import { t } from "../../lib/i18n.svelte";
  import { InView, scrollerOf } from "../../lib/inView.svelte";
  import { kindsUi, under } from "../../lib/kindsUi.svelte";
  import { noteTitle } from "../../lib/names";
  import { afterPress } from "../../lib/noteAdd";
  import { quietOut } from "../../lib/shield";
  import { NOT_OURS } from "../../lib/ownFiles";
  import { store } from "../../lib/store.svelte";
  import { thumbs } from "../../lib/thumbs.svelte";
  import { formatDue } from "../../lib/time";
  import { openThing } from "../../lib/trail.svelte";
  import { knowPicture } from "../page/pictures";
  import { STANDING_WORDS, factsWords } from "./boardCells";
  import { nextTo, nowhere } from "./keyboard";
  import { lineLook } from "./lineLook";
  import { bodyIn, bodyOut, moved, placeOf, were } from "./listMotion";
  import CardAdd from "./CardAdd.svelte";
  import NoLines from "./NoLines.svelte";
  import type { ListLine } from "../../lib/lists.svelte";
  import type { Item } from "../../lib/types";
  import type { ListParts, ListRoom } from "./listParts";

  let { room, ...parts }: ListParts & { room: ListRoom } = $props();

  // ---- How many across ----
  const GAP = 20;
  const CARD = 180;
  let root = $state<HTMLElement>();
  let body = $state<HTMLElement>();
  let ghosts = $state<HTMLElement>();
  /** (The list knows it already: nothing is laid out once more to ask.) */
  let width = $derived(room.width);
  /** (The lines and the columns drawn: they change together, the place in the list held: `take`.) */
  let shown = $state.raw(untrack(() => parts.lines));
  const acrossOf = (w: number) => Math.max(1, Math.floor((w + GAP) / (CARD + GAP)));
  let across = $state(untrack(() => acrossOf(room.width)));
  let cardW = $derived((width - GAP * (across - 1)) / across);
  /** A row's height before it is measured: a picture, a name, a line of details. */
  let guess = $derived(Math.round(cardW * 0.675 + 66 + GAP));

  const place = untrack(() => placeOf(parts.data));
  let at = $state<number | null>(untrack(() => place.line));
  let held = $state(false);
  let index = $derived(shown.findIndex((l) => l.id === at));
  const rows = new InView({
    body: () => body,
    count: () => Math.ceil(shown.length / across),
    guess: () => guess,
    key: (i) => `r${i}`,
    pin: () => (held && index >= 0 ? Math.floor(index / across) : -1),
    cap: () => 2,
    over: () => 2,
  });
  $effect(() => {
    if (!body) return;
    return untrack(() => {
      const stop = rows.start();
      // (From the table: the line that was on top is on top here.)
      if (place.top != null) {
        const i = shown.findIndex((l) => l.id === place.top);
        if (i > 0) rows.bring(Math.floor(i / across), 0, true);
      }
      if (place.keys) void go(Math.max(0, index));
      place.keys = false;
      return stop;
    });
  });

  // ---- Other lines, another order, another width ----
  const sameLines = (a: readonly ListLine[], b: readonly ListLine[]) => a.length === b.length && a.every((l, i) => l.id === b[i].id);
  function take(had: boolean) {
    const next = parts.lines;
    const cols = acrossOf(width);
    if (next === shown && cols === across) return;
    if (cols === across && sameLines(next, shown)) return void (shown = next);
    const before = shown;
    const was = body && cols === across ? were(body, ".lc") : null;
    rows.change(() => ((shown = next), (across = cols)), { hand: !!root?.closest(".list")?.contains(document.activeElement), others: true });
    if (body && was) moved(body, ".lc", was, ghosts);
    // (The card with the keyboard is drawn no more, or in another row: the keyboard is on it there, else on the
    // one now in its place.)
    if (!had || !nowhere()) return;
    if (index < 0 && at != null) at = nextTo(before.map((l) => l.id), shown.map((l) => l.id), at);
    void go(Math.max(0, index));
  }
  /** The keyboard was in them as they were told of a change. ("Take them off", where no card shows, goes before
   * the cards come.) */
  let had = false;
  $effect.pre(() => {
    void parts.lines;
    void parts.list;
    had = untrack(() => !!root?.contains(document.activeElement));
  });
  // (Asked in an effect, done just after it, before the next frame: it draws at once.)
  $effect(() => {
    void parts.lines;
    void parts.list;
    void acrossOf(width);
    // (Other lines: never under a button held down, whose click would be lost. Another width: at once.)
    queueMicrotask(() => root && (acrossOf(width) === across ? afterPress(taking) : taking()));
  });
  const taking = () => {
    if (root) take(had || root.contains(document.activeElement));
    had = false;
  };

  // ---- A card's inside ----
  let fields = $derived(cardFields(parts.data, parts.list));
  let isBoard = $derived("board" in parts.list.of);
  /** Where each page picture is shown from, once asked; null: it can't be shown. */
  const covers = new SvelteMap<string, string | null>();
  /** Those loaded before: they show at once, nothing fades. */
  const seen = new Set<string>();
  /** Those whose file is gone: its first words instead. */
  const broken = new SvelteSet<string>();
  const askedFor = new Set<string>();
  /** A card's picture: its address, "" while it is on its way, null: none. */
  function pictureOf(l: ListLine): string | null {
    const cover = store.pageOf(l.id)?.cover;
    if (cover && !broken.has(cover)) {
      const src = covers.get(cover);
      if (src !== undefined) return src;
      if (!askedFor.has(cover)) {
        askedFor.add(cover);
        // (Never in the middle of a drawing.)
        queueMicrotask(() => void knowPicture(cover).then((s) => covers.set(cover, s)));
      }
      return "";
    }
    const pic = store.picturesByNote.get(l.id)?.[0];
    const src = pic && store.thumbSrc(pic);
    return src && src !== NOT_OURS ? src : null;
  }
  /** Still the moment its picture was asked: nothing is written over it. */
  function face(l: ListLine): string {
    const src = pictureOf(l);
    if (src) return `<img class="lc-pic${seen.has(src) ? " here" : ""}" src="${esc(src)}" alt="" decoding="${seen.has(src) ? "sync" : "async"}" draggable="false">`;
    if (src === "") return "";
    const words = faceWords(l);
    if (words) return `<span class="lc-words">${esc(words)}</span>`;
    return `<span class="lc-blank">${signHtml(lineLook(l))}</span>`;
  }
  const taskHtml = (i: Item) =>
    `<span class="lc-task"><span class="dc-tick" role="checkbox" aria-checked="false" aria-label="${esc(i.text)}" data-task="${i.id}"></span><span class="lc-what"><span class="lc-do">${esc(i.text)}</span>${i.due_at != null ? `<span class="lc-when${i.due_at < store.now.getTime() ? " late" : ""}">${esc(formatDue(i.due_at, store.now))}</span>` : ""}</span></span>`;
  /** What a card says under its name: two details, or how its note stands. */
  function says(l: ListLine): { left: string; right: { name: string; text: string } | null } {
    if (isBoard) {
      const f = parts.data.facts(l);
      return f.standing ? { left: t(STANDING_WORDS[f.standing]), right: { name: "", text: t("{a} of {b}", { a: f.done, b: f.all }) } } : { left: "", right: null };
    }
    return { left: factOf(fields.say, l)?.text ?? "", right: factOf(fields.fact, l) };
  }
  function html(l: ListLine): string {
    const s = says(l);
    const away = l.note.archived ? awayWords("archive") : "";
    const left = [away, s.left].filter(Boolean).join(" · ");
    const right = s.right ? `<span class="lc-fact">${s.right.name ? `<i>${esc(s.right.name)}</i> ` : ""}<b>${esc(s.right.text)}</b></span>` : "";
    const line = left || right ? `<span class="lc-says"><span class="dc-t">${esc(left)}</span>${right}</span>` : "";
    const next = nextTask(l);
    return `<span class="lc-face">${face(l)}</span><span class="lc-in"><span class="lc-name">${esc(noteTitle(l.note))}</span>${line}</span>${next ? taskHtml(next) : ""}`;
  }
  /** The card, as a screen reader says it. */
  function label(l: ListLine): string {
    const out = [noteTitle(l.note)];
    if (l.note.archived) out.push(awayWords("archive"));
    if (isBoard) out.push(...factsWords(parts.data.facts(l), store.now));
    else for (const f of [fields.say, fields.fact]) {
      const is = factOf(f, l);
      if (f && is) out.push(t("{name}: {value}", { name: f.name, value: is.text }));
    }
    const next = nextTask(l);
    if (next) out.push(next.due_at != null && !isBoard ? `${next.text} ${formatDue(next.due_at, store.now)}` : next.text);
    return out.join(", ");
  }

  // (A picture's load and its fault don't climb the page by themselves: caught on the way down.)
  $effect(() => {
    const el = body;
    if (!el) return;
    const came = (e: Event) => {
      const img = e.target as HTMLImageElement;
      if (!img.matches?.(".lc-pic")) return;
      seen.add(img.getAttribute("src")!);
      img.classList.add("here");
    };
    const failed = (e: Event) => {
      const img = e.target as HTMLImageElement;
      const id = Number(img.closest<HTMLElement>(".lc")?.dataset.id);
      if (!img.matches?.(".lc-pic") || !id) return;
      const cover = store.pageOf(id)?.cover;
      if (cover && !broken.has(cover)) return void broken.add(cover);
      const pic = store.picturesByNote.get(id)?.[0];
      if (pic) thumbs.failed(pic);
    };
    el.addEventListener("load", came, true);
    el.addEventListener("error", failed, true);
    return () => {
      el.removeEventListener("load", came, true);
      el.removeEventListener("error", failed, true);
    };
  });

  // ---- Pressed ----
  const lineIn = (e: Event) => {
    const id = Number((e.target as Element).closest<HTMLElement>(".lc")?.dataset.id);
    return id ? shown.find((l) => l.id === id) : undefined;
  };
  function tickTask(l: ListLine) {
    const next = nextTask(l);
    if (next && !l.note.archived) void store.toggleDone(next);
  }
  function press(e: MouseEvent) {
    const l = lineIn(e);
    if (!l) return;
    at = place.line = l.id;
    if ((e.target as Element).closest("[data-task]")) return tickTask(l);
    void openThing({ note: l.id }, "link");
  }
  function details(l: ListLine, el: Element, e?: MouseEvent) {
    if (!store.kindOf(l.note)) return;
    kindsUi.pick = kindsUi.change = null;
    kindsUi.card = { of: { note: l.id }, at: e ? { x: e.clientX, y: e.clientY } : under(el), keys: !e };
  }
  function menu(e: MouseEvent) {
    const l = lineIn(e);
    if (!l) return;
    e.preventDefault();
    e.stopPropagation();
    const el = (e.target as Element).closest(".lc")!;
    // (By the menu key: no pointer to open by.)
    details(l, el, e.button === 2 || e.clientX || e.clientY ? e : undefined);
  }

  // ---- The keyboard ----
  /** It comes into it (Enter on the list): where it was last, else its first card. */
  export function focusIn() {
    void go(Math.max(0, index));
  }
  /** On its way to another line (how many moves asked): the one it leaves may go first, far off, and the
   * keyboard with it; it hasn't left the list, and the line it goes to stays made until it has it. */
  let going = 0;
  const gone = (e: FocusEvent) => void (going || body?.contains(e.relatedTarget as Node) || (held = false));
  async function go(i: number) {
    const l = shown[i];
    if (!l) return void (root?.querySelector<HTMLElement>("button") ?? { focus: () => parts.leave() }).focus({ preventScroll: true });
    at = place.line = l.id;
    held = true;
    going++;
    rows.bring(Math.floor(i / across), GAP);
    await tick();
    going--;
    // (Asked to go on meanwhile: the last one has it.)
    if (at !== l.id) return;
    const el = body?.querySelector<HTMLElement>(`.lc[data-id="${l.id}"]`);
    el?.focus({ preventScroll: true });
    const s = el && scrollerOf(el);
    if (!el || !s) return;
    // (The rows just made are as tall as they are, not as they were guessed: whole in sight now.)
    const [c, v] = [el.getBoundingClientRect(), s.getBoundingClientRect()];
    if (c.top < v.top + 12) s.scrollTop -= v.top + 12 - c.top;
    else if (c.bottom > v.bottom - GAP) s.scrollTop += Math.min(c.bottom - v.bottom + GAP, c.top - v.top - 12);
  }
  function keys(e: KeyboardEvent) {
    const on = (e.target as Element).closest<HTMLElement>(".lc");
    if (!on || e.altKey || e.metaKey) return;
    const i = index;
    const l = shown[i];
    const last = shown.length - 1;
    const first = i - (i % across);
    const screen = Math.max(1, Math.floor((innerHeight - 260) / guess)) * across;
    const way: Record<string, () => number> = e.ctrlKey
      ? { Home: () => 0, End: () => last }
      : {
          ArrowRight: () => Math.min(last, i + 1),
          ArrowLeft: () => Math.max(0, i - 1),
          // (Down from the last whole row: to the last card, never nowhere.)
          ArrowDown: () => (i + across <= last ? i + across : first + across <= last ? last : i),
          ArrowUp: () => (i >= across ? i - across : i),
          Home: () => first,
          End: () => Math.min(last, first + across - 1),
          PageDown: () => Math.min(last, i + screen),
          PageUp: () => (i >= screen ? i - screen : i % across),
        };
    if (way[e.key] && !e.shiftKey) void go(way[e.key]());
    else if (e.ctrlKey || !l) return;
    else if (e.key === "Enter" && !e.shiftKey) void openThing({ note: l.id }, "link");
    else if (e.key === " ") tickTask(l);
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) details(l, on);
    else if (e.key === "Escape") parts.leave();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** What the next view of this list finds again: as it stands when it is told to go, never once it has
   * given its place up. */
  let left = false;
  function leaves() {
    if (left) return;
    left = true;
    place.keys = !!body?.contains(document.activeElement);
    place.top = null;
    const s = body && scrollerOf(body);
    if (!s || !body || !s.scrollTop) return;
    // (The list's beginning in sight: there is nothing to come back to.)
    const view = s.getBoundingClientRect().top + 24;
    if (body.getBoundingClientRect().top >= view - guess) return;
    for (const el of body.querySelectorAll<HTMLElement>(".lc"))
      if (el.getBoundingClientRect().bottom > view) return void (place.top = Number(el.dataset.id));
  }
</script>

<div class="cards" data-body bind:this={root} use:quietOut in:bodyIn|global out:bodyOut|global onoutrostart={leaves}>
  <!-- svelte-ignore a11y_interactive_supports_focus, a11y_click_events_have_key_events (its one Tab stop is a card) -->
  <div
    class="rows"
    role={shown.length ? "grid" : undefined}
    aria-label={parts.list.name || parts.data.board?.name || parts.data.kind?.name}
    aria-rowcount={Math.ceil(shown.length / across)}
    aria-colcount={across}
    style:--across={across}
    bind:this={body}
    onclick={press}
    oncontextmenu={menu}
    onkeydown={keys}
    onfocusin={() => (held = true)}
    onfocusout={gone}
  >
    {#each rows.pieces as p (p.key)}
      {#if p.i < 0}<div class="gap" style:height="{p.gap}px" aria-hidden="true"></div>
      {:else}
        <div class="row" role="row" aria-rowindex={p.i + 1} use:rows.measure={p.i}>
          {#each shown.slice(p.i * across, (p.i + 1) * across) as l, c (l.id)}
            <div class="lc" class:away={l.note.archived} role="gridcell" aria-colindex={c + 1} aria-label={label(l)} tabindex={l.id === at || (index < 0 && p.i + c === 0) ? 0 : -1} data-id={l.id} onfocus={() => (at = place.line = l.id)}>{@html html(l)}</div>
          {/each}
        </div>
      {/if}
    {/each}
  </div>
  {#if !shown.length}<NoLines {...parts} lines={shown} />{/if}
  {#if !parts.readOnly && !parts.data.gone}<CardAdd data={parts.data} lines={parts.lines} onSee={(id) => void go(shown.findIndex((l) => l.id === id))} />{/if}
  <div class="ghosts" aria-hidden="true" bind:this={ghosts}></div>
</div>

<style>
  .cards {
    position: relative;
    padding-top: 4px;
  }
  .ghosts {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .rows {
    position: relative;
  }
  .rows:not(:empty) {
    margin-bottom: -8px;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(var(--across), minmax(0, 1fr));
    align-items: start;
    gap: 20px;
    padding-bottom: 20px;
  }
  .cards :global(.lc) {
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--card);
    box-shadow: var(--card-shadow);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    outline-offset: 2px;
    transition: border-color 0.16s, box-shadow 0.16s;
  }
  .cards :global(.lc:hover) {
    border-color: color-mix(in srgb, var(--ink) 18%, var(--line));
  }
  .cards :global(.lc:focus-visible) {
    outline: 2px solid var(--focus-ring);
  }
  /* (Its room from the start, whatever comes in it: nothing is pushed as a picture loads.) */
  .cards :global(.lc-face) {
    position: relative;
    display: block;
    aspect-ratio: 8 / 5.4;
    border-radius: 11px 11px 0 0;
    background: color-mix(in srgb, var(--ink) 4%, transparent);
    overflow: hidden;
  }
  .cards :global(.lc-pic) {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    margin: 0;
    object-fit: cover;
    opacity: 0;
    transition: opacity 0.24s ease-out;
  }
  .cards :global(.lc-pic.here) {
    opacity: 1;
  }
  .cards :global(.lc-words) {
    display: -webkit-box;
    margin: 15px 16px 0;
    max-height: calc(100% - 22px);
    -webkit-line-clamp: 6;
    line-clamp: 6;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 13px;
    line-height: 20px;
    color: var(--soft);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .cards :global(.lc-blank) {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
  .cards :global(.lc-blank .dc-sign) {
    width: 34px;
    height: 34px;
    margin: 0;
    opacity: 0.85;
  }
  .cards :global(.lc-blank .dc-sign.symbol::after) {
    inset: 7px;
  }
  .cards :global(.lc-blank .dc-sign.note) {
    width: 12px;
    height: 12px;
  }
  .cards :global(.lc-in) {
    display: block;
    padding: 10px 14px 12px;
  }
  .cards :global(.lc-name) {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font: 600 16.5px/21px var(--serif);
    overflow-wrap: anywhere;
  }
  .cards :global(.lc-says) {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    margin-top: 2px;
    font-size: 12.5px;
    line-height: 20px;
    color: var(--muted);
  }
  .cards :global(.lc-fact) {
    flex: none;
    max-width: 62%;
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .cards :global(.lc-fact i) {
    font-style: normal;
  }
  .cards :global(.lc-fact b) {
    font-weight: 600;
    color: var(--ink);
  }
  .cards :global(.lc-task) {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    padding: 8px 14px 9px;
    border-top: 1px solid var(--line);
    font-size: 13.5px;
    line-height: 20px;
  }
  /* (Its press reaches past the little box.) */
  .cards :global(.lc-task .dc-tick) {
    margin-top: 2px;
    cursor: pointer;
  }
  .cards :global(.lc-task .dc-tick::before) {
    position: absolute;
    inset: -9px;
    content: "";
  }
  .cards :global(.lc-task .dc-tick:hover) {
    border-color: var(--ink);
  }
  /* (Little room: its time goes under it, rather than cut its words.) */
  .cards :global(.lc-what) {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 2px 8px;
    min-width: 0;
  }
  .cards :global(.lc-do) {
    display: -webkit-box;
    flex: 1 1 96px;
    min-width: 0;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .cards :global(.lc-when) {
    flex: none;
    padding: 0 6px;
    border-radius: 6px;
    background: var(--chip);
    font-size: var(--t-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--soft);
  }
  .cards :global(.lc-when.late) {
    background: var(--danger-fill);
    color: #fff;
  }
  .cards :global(.lc.away > :is(.lc-face, .lc-in)) {
    opacity: 0.6;
  }
  @media (prefers-reduced-motion: reduce) {
    .cards :global(:is(.lc, .lc-pic)) {
      transition: none;
    }
  }
</style>
