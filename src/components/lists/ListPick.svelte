<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "List" chosen in the block menu: a list of which things? The board the page is in first, then the kinds
  // there are ("Books"), then the other boards; a field finds one by its name. Under the line the caret is on,
  // or over it. ↑ ↓ and Enter, Esc or a press elsewhere closes it; the writing puts the list in.
  import { tick } from "svelte";
  import Icon from "../Icon.svelte";
  import ThingSign from "../page/ThingSign.svelte";
  import { composing } from "../../lib/compose";
  import { holdCorner } from "../../lib/cornerAside.svelte";
  import { t, i18n } from "../../lib/i18n.svelte";
  import { several } from "../../lib/kindNames";
  import { liveKinds } from "../../lib/kinds.svelte";
  import { pushLayer } from "../../lib/layers";
  import { answers } from "../../lib/links.svelte";
  import { pop } from "../../lib/motion";
  import { pathParts } from "../../lib/places";
  import { store } from "../../lib/store.svelte";
  import type { ListOf, Ref } from "../../lib/types";
  import type { ThingLook } from "../../lib/writing/setup";

  let {
    at,
    here,
    onPick,
    onClose,
  }: {
    /** In the writing's own box (px), as BlockMenu's. */
    at: { x: number; y: number; above: number; room: number; seen: number };
    /** The page it goes in (a board's: its own notes come first). */
    here: Ref;
    onPick: (of: ListOf) => void;
    /** `byKey`: the keyboard goes back to the writing. */
    onClose: (byKey: boolean) => void;
  } = $props();

  interface Line {
    key: string;
    look: ThingLook;
    where: string;
    of: () => Promise<ListOf | null>;
  }
  let mine = $derived("place" in here ? here.place : "note" in here ? store.boardOfNote({ id: here.note })?.id : store.thingAt(here.address)?.place_id);
  let all = $derived.by((): Line[] => {
    const boards = store.places
      .filter((p) => p.kind === "board" && store.boardSpaces.has(p.id))
      .map((p) => ({
        key: `b${p.id}`,
        mine: p.id === mine,
        look: { name: t("Notes of {name}", { name: p.name }), sign: "board" },
        where: pathParts(store.places, p.parent_id, p.space).at(-1) ?? "",
        of: async () => {
          const board = await store.addressOf({ place: p.id });
          return board == null ? null : { board };
        },
      }));
    const kinds = liveKinds().map((k) => ({
      key: k.id,
      look: { name: store.places.find((p) => p.id === k.place_id && store.boardSpaces.has(p.id))?.name ?? several(k.name, i18n.lang), sign: k.symbol || "note", colour: "var(--icon)" },
      where: k.name,
      of: () => Promise.resolve({ kind: k.id }),
    }));
    return [...boards.filter((b) => b.mine), ...kinds, ...boards.filter((b) => !b.mine)];
  });
  let filter = $state("");
  let lines = $derived(
    filter.trim()
      ? all
          .map((l) => ({ l, rank: answers(filter, l.look.name, [l.where]) }))
          .filter((x) => x.rank >= 0)
          .sort((a, b) => a.rank - b.rank)
          .map((x) => x.l)
      : all,
  );
  let active = $state(0);
  $effect.pre(() => {
    void filter;
    active = 0;
  });

  // (The room decides its side once: it never jumps over the line as names go.)
  const FULL = 312;
  let below = $derived(at.room - at.y - 12);
  let over = $derived(at.above - at.seen - 12);
  let up = $derived(below < FULL && over > below);
  let most = $derived(Math.max(150, Math.min(FULL, up ? over : below)));

  let el = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  $effect(() => holdCorner(el));
  $effect(() => pushLayer(() => onClose(true)));
  $effect(() => {
    input?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => !el?.contains(e.target as Node) && onClose(false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  });
  let taken = false;
  async function take(l: Line | undefined) {
    if (!l || taken) return;
    taken = true;
    const of = await l.of();
    if (of) onPick(of);
    else onClose(true);
  }
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    const n = lines.length;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      active = (active + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      void tick().then(() => el?.querySelector(".opt.active")?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter") void take(lines[active]);
    else if (e.key === "Escape" || e.key === "Tab") onClose(true);
    else return;
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="list-pick"
  class:up
  role="dialog"
  tabindex="-1"
  aria-label={t("A list of…")}
  bind:this={el}
  style:--x="{at.x}px"
  style:top={up ? "auto" : `${at.y + 6}px`}
  style:bottom={up ? `calc(100% - ${at.above - 6}px)` : "auto"}
  style:max-height="{most}px"
  transition:pop={{ y: up ? 4 : -4, duration: 160 }}
  onkeydown={keys}
>
  <label class="find">
    <Icon name="search" size={14} stroke={2} />
    <input bind:this={input} bind:value={filter} type="text" spellcheck="false" autocomplete="off" placeholder={t("A list of…")} aria-label={t("A list of…")} role="combobox" aria-expanded="true" aria-controls="list-picks" aria-activedescendant={lines.length ? `list-pick-${active}` : undefined} />
  </label>
  <div class="all" id="list-picks" role="listbox" aria-label={t("A list of…")}>
    {#each lines as l, i (l.key)}
      <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
      <div class="opt" class:active={i === active} id="list-pick-{i}" role="option" tabindex="-1" aria-selected={i === active} onpointermove={() => (active = i)} onclick={() => void take(l)}>
        <ThingSign look={l.look} />
        <span class="name">{l.look.name}</span>
        <span class="where">{l.where}</span>
      </div>
    {:else}
      <p class="none">{t("Nothing by that name.")}</p>
    {/each}
  </div>
</div>

<style>
  .list-pick {
    position: absolute;
    z-index: 30;
    left: min(var(--x), calc(100% - 300px));
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 300px;
    max-width: 100%;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 24px 0;
    outline: 0;
  }
  .list-pick.up {
    transform-origin: 24px 100%;
  }
  @container page (max-width: 380px) {
    .list-pick {
      left: 0;
    }
  }
  .find {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    margin: 0 0 6px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--ground);
    color: var(--muted);
  }
  .find:focus-within {
    border-color: color-mix(in srgb, var(--ink) 22%, var(--line));
  }
  .find input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: 400 var(--t-md) var(--sans);
    outline: none;
  }
  .find input::placeholder {
    color: var(--muted);
  }
  .all {
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .opt {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 34px;
    padding: 0 9px;
    border-radius: var(--r-sm);
    font-size: var(--t-md);
    color: var(--ink);
    cursor: pointer;
  }
  .opt.active {
    background: var(--hover);
  }
  .name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .where {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .none {
    margin: 4px 9px 8px;
    font: italic 400 15px/1.4 var(--serif);
    color: var(--muted);
  }
</style>
