<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A note waiting in the Inbox: one row of the strip, after its lines. Its colour's dot, its name
  // and its first words ("2 to do" when it holds tasks, as its card says): no box to tick, so it is
  // never taken for a line. A click opens it as a page ("Open" says so, pointed at or reached with
  // the keys); pressed and dragged, it goes to a board (lib/waiting `waitCarry`). Its right-click, a
  // long press, Shift+F10 or the Menu key: its own short menu.
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import ThingSign from "./page/ThingSign.svelte";
  import { signOfNote } from "../lib/kindSigns.svelte";
  import { store } from "../lib/store.svelte";
  import { groundFor, swatchOf } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import { noteTitle } from "../lib/names";
  import { firstWords } from "../lib/wayIn";
  import { waitCarry } from "../lib/waiting.svelte";
  import { openCard, makeBoard } from "../lib/things.svelte";
  import { placeUi } from "../lib/placeUi.svelte";
  import { keysAfter } from "../lib/keys";
  import { kindLines, type KindLine } from "../lib/kindLines.svelte";
  import { atPointer, rightClick, takeMenu, type Point } from "../lib/rightclick.svelte";
  import { closeOnLeave, modal } from "../lib/modal";
  import { pushLayer } from "../lib/layers";
  import { pop, reduced } from "../lib/motion";
  import { cubicOut } from "svelte/easing";
  import { t } from "../lib/i18n.svelte";
  import type { Note } from "../lib/types";

  let { note }: { note: Note } = $props();

  let row = $state<HTMLElement>();
  let name = $derived(noteTitle(note));
  let dot = $derived(swatchOf(note, store.custom)[look.dark ? "dark" : "light"].dot);
  /** Its card colour: its dot on a little card of it, as in Search. */
  let ground = $derived(groundFor(note, store.custom, look.dark));
  /** What it is (a Person): its symbol where its dot is, as on its card. */
  let sign = $derived(signOfNote(note.id));
  let focused = $derived(store.focus?.note === note.id && store.focus.item == null);
  let carried = $derived(waitCarry.id === note.id);

  /** What it holds, as its card says it: its tasks and ideas, else its first words. */
  let says = $derived.by(() => {
    const lines = store.itemsByNote.get(note.id) ?? [];
    const tasks = lines.filter((i) => i.kind === "task");
    const ideas = lines.length - tasks.length;
    const open = tasks.filter((i) => i.done_at == null).length;
    const counts = [tasks.length ? (open ? t("{n} to do", { n: open }) : t("All done")) : "", ideas ? t("{n} ideas", { n: ideas }) : ""];
    return counts.filter(Boolean).join(" · ") || firstWords(store.pageOf(note), true, lines.length);
  });

  function open() {
    // (The click a carry's release makes, back over its own row, opens nothing.)
    if (performance.now() - waitCarry.ended < 60) return;
    openCard(note.id, "menu");
  }

  // Back from its page: it glows where it is, once, as a card does.
  $effect(() => {
    const g = store.glow;
    if (g?.id !== note.id || !row || Date.now() - g.at > 1000) return;
    if (!g.stay) row.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
    row.animate(
      [
        { boxShadow: "0 0 0 0 rgba(233,196,106,0)" },
        { boxShadow: "0 0 0 3px rgba(233,196,106,0.75)", offset: 0.25 },
        { boxShadow: "0 0 0 3px rgba(233,196,106,0.6)", offset: 0.7 },
        { boxShadow: "0 0 0 0 rgba(233,196,106,0)" },
      ],
      { duration: 1600, easing: "ease-out" },
    );
  });

  /** Its room opens as it fades in, and closes as it goes, the rows round it gliding, as `fold` does
   * for a line. But never by clipping it: in a row opened from nothing, Chromium leaves out the words
   * of a box cut with "…" until the very end (its name and first words came in with a pop). */
  function room(node: HTMLElement, _: unknown, o: { direction?: "in" | "out" | "both" } = {}) {
    const out = o.direction === "out";
    if (reduced()) return { duration: out ? 100 : 140, css: (k: number) => `opacity:${k}` };
    let h = 0;
    return () => {
      h ||= node.offsetHeight;
      return {
        duration: out ? 220 : 280,
        easing: cubicOut,
        css: (k: number, u: number) => `margin-bottom:${(-h * (1 - Math.min(1, k / 0.85))).toFixed(2)}px;opacity:${Math.max(0, (k - 0.25) / 0.75).toFixed(3)};transform:translateY(${(-4 * u).toFixed(2)}px)`,
      };
    };
  }

  // ---- Its menu ----
  let menu = $state.raw<{ at: Point | null } | null>(null);
  let menuEl = $state<HTMLElement>();
  const motion = { y: -4 };
  $effect(() => {
    if (rightClick.ask?.kind !== "note" || rightClick.ask.id !== note.id) return;
    untrack(() => {
      const got = takeMenu("note", note.id);
      if (got) menu = got;
    });
  });
  const close = () => (menu = null);
  $effect(() => {
    if (!menu) return;
    const pop = pushLayer(close);
    const away = (e: PointerEvent) => !menuEl?.contains(e.target as Node) && close();
    window.addEventListener("pointerdown", away, true);
    return () => {
      pop();
      window.removeEventListener("pointerdown", away, true);
    };
  });
  function menuKeys(e: KeyboardEvent) {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...(menuEl?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : (i + d! + all.length) % all.length]?.focus();
  }
  function act(go: () => unknown) {
    close();
    go();
  }
  /** Archive or Delete: it leaves the Inbox. From the keys, they go on to the row beside it. */
  async function leave(e: MouseEvent, go: () => Promise<unknown>) {
    const id = note.id;
    const give = e.detail === 0 ? keysAfter(id) : null;
    close();
    await go();
    if (store.noteById(id)?.archived !== false) give?.();
  }
  /** "This is a…": its question takes the menu's place. */
  function toKind(l: KindLine) {
    const r = menuEl?.getBoundingClientRect();
    close();
    if (r) l.run({ x: r.left, y: r.top });
  }
  /** The picker takes the menu's place. */
  function toBoard() {
    const r = menuEl?.getBoundingClientRect();
    if (r) placeUi.openPicker({ x: r.left, y: r.top }, { note: note.id });
    close();
  }
</script>

<li class="wait" class:carried class:menu-open={!!menu} transition:room data-drop-note={note.id} bind:this={row}>
  <button class="row" class:focused tabindex={focused ? -1 : 0} onpointerdown={(e) => row && waitCarry.press(e, note, row)} onclick={open}>
    <span class="mark" class:tinted={!!ground} class:signed={!!sign} style:background={ground} aria-hidden="true">{#if sign}<ThingSign look={sign} />{:else}<span class="dot" style:background={dot}></span>{/if}</span>
    <span class="words"><span class="name">{name}</span><span class="says">{says}</span></span>
    <span class="open">{t("Open")}</span>
  </button>
  {#if menu}
    <div class="ctx" role="menu" tabindex="-1" aria-label={t("Note options")} bind:this={menuEl} use:atPointer={{ at: menu.at, motion }} transition:pop|global={motion} onkeydown={menuKeys} use:modal={{ initial: "button", trap: false }} use:closeOnLeave={close}>
      <button role="menuitem" onclick={() => act(() => openCard(note.id, "menu"))}><span>{t("Open as a page")}</span><Icon name="page" size={14} /></button>
      <button role="menuitem" onclick={toBoard}><span>{t("Move to board…")}</span><Icon name="board" size={14} /></button>
      <button role="menuitem" onclick={() => act(() => makeBoard(note))}><span>{t("Make it a board")}</span><Icon name="board" size={14} /></button>
      {#each kindLines({ note: note.id }) as l (l.label)}
        <button role="menuitem" onclick={() => toKind(l)}><span>{l.label}</span>{#if l.icon}<Icon name={l.icon} size={14} />{/if}</button>
      {/each}
      <hr />
      <button role="menuitem" onclick={(e) => leave(e, () => store.archive(note))}><span>{t("Archive note")}</span><Icon name="archive" size={14} /></button>
      <button role="menuitem" class="danger" onclick={(e) => leave(e, () => store.deleteNote(note))}><span>{t("Delete note")}</span><Icon name="trash" size={14} /></button>
    </div>
  {/if}
</li>

<style>
  /* (As wide as its column, also on its way out, taken out of the strip's grid: never as wide as all
     its words.) */
  .wait {
    position: relative;
    width: 100%;
    list-style: none;
    border-radius: var(--r-sm);
  }
  @container inbox (min-width: 514px) {
    .wait {
      max-width: calc((100cqw - 2 * var(--s2) - var(--s4)) / 2);
    }
  }
  .wait.menu-open {
    z-index: 2;
  }
  /* (As tall as a line's row, its dot where a line's box is.) */
  .row {
    width: 100%;
    min-width: 0;
    min-height: 32px;
    padding: 0 4px 0 var(--s2);
    border: 0;
    border-radius: var(--r-sm);
    outline: 1.5px dashed transparent;
    outline-offset: -1.5px;
    background: transparent;
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    cursor: pointer;
    user-select: none;
    touch-action: pan-y;
    transition: background-color 0.15s, outline-color 0.18s var(--ease-out);
  }
  .row:hover,
  .row:focus-visible,
  .menu-open .row {
    background: var(--hover);
  }
  .row.focused {
    background: color-mix(in srgb, var(--focus-ring) 12%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--focus-ring);
  }
  .row:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  /* (Its dot, or its symbol, in the room of a line's box: the name always starts at the same place.) */
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    height: 20px;
    margin: 0 -1px;
    border-radius: 5px;
  }
  .mark.tinted {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 8%, transparent);
  }
  .mark.tinted.signed {
    width: 24px;
    height: 24px;
    margin: 0 -4px;
    border-radius: 7px;
  }
  /* (The name and what follows it on one baseline.) */
  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .name {
    flex: 0 1 auto;
    min-width: 3em;
    overflow: clip;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--serif);
    font-size: 16px;
    font-weight: 600;
    line-height: 1.35;
  }
  .says {
    flex: 1 1 0;
    min-width: 0;
    overflow: clip;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .row > span {
    transition: opacity 0.18s var(--ease-out);
  }
  .open {
    flex: none;
    height: 24px;
    padding: 0 10px;
    border-radius: 7px;
    background: var(--ink);
    color: var(--card);
    display: flex;
    align-items: center;
    font-size: var(--t-sm);
    font-weight: 600;
    opacity: 0;
    translate: 3px 0;
    transition: opacity 0.15s var(--ease-out), translate 0.2s var(--ease-out);
  }
  .row:hover .open,
  .row:focus-visible .open,
  .row.focused .open,
  .menu-open .open {
    opacity: 1;
    translate: none;
  }
  /* (With a finger there is nothing to point: it always shows, quietly.) */
  @media (hover: none) {
    .row .open {
      opacity: 1;
      translate: none;
      background: var(--chip);
      color: var(--ink);
    }
  }
  /* While carried, its place stays as a dashed gap, as a line's. */
  .carried .row {
    background: transparent;
    outline-color: var(--edge);
  }
  .carried .row > span {
    opacity: 0.25;
  }
  .carried .row > .open {
    opacity: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .open {
      translate: none;
      transition: opacity 0.12s;
    }
  }

  .ctx {
    position: absolute;
    top: 34px;
    left: 24px;
    z-index: 61;
    min-width: 200px;
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 20px 0;
    display: flex;
    flex-direction: column;
  }
  .ctx button {
    flex-shrink: 0;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font-size: var(--t-md);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }
  .ctx button > :global(svg) {
    flex: none;
    color: var(--icon);
  }
  .ctx button:hover,
  .ctx button:focus-visible {
    background: var(--hover);
    outline: none;
  }
  .ctx button:focus-visible {
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  .ctx .danger,
  .ctx .danger > :global(svg) {
    color: var(--late-ink);
  }
  .ctx hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 4px 6px;
  }
</style>
