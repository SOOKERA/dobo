<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The list under an "@" being typed in the writing (3-link): boards, pages and notes by their
  // name, each with where it is; when none answers, "Make a page “Dun”". The keyboard stays in the
  // writing: its keys are WritingHost's `keys`. It lies over the page, so nothing moves under it.
  import Icon from "../Icon.svelte";
  import ThingSign from "./ThingSign.svelte";
  import { holdCorner } from "../../lib/cornerAside.svelte";
  import { pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import { awayWords, type Linkable } from "../../lib/links.svelte";

  let {
    at,
    lines,
    make = null,
    makeWhere = "",
    index,
    onPick,
    onMake,
    onHover,
  }: {
    /** Where, in the writing's own box, as BlockMenu's. */
    at: { x: number; y: number; above: number; room: number; seen: number };
    lines: Linkable[];
    /** The name a page can be made of, when no line answers. */
    make?: string | null;
    makeWhere?: string;
    /** The one Enter takes (-1: none, Enter is the writing's). */
    index: number;
    onPick: (l: Linkable) => void;
    onMake: () => void;
    onHover: (i: number) => void;
  } = $props();

  const FULL = 34 * 6 + 14;
  // (The room for all its lines decides its side: it never jumps over the line as names go.)
  let below = $derived(at.room - at.y - 12);
  let aboveRoom = $derived(at.above - at.seen - 12);
  let up = $derived(below < FULL && aboveRoom > below);
  let most = $derived(Math.max(48, Math.min(FULL, up ? aboveRoom : below)));
  let menu = $state<HTMLElement>();
  // (The note sizes at the corner step aside, as for any menu.)
  $effect(() => holdCorner(menu));
  // (Nothing to bring into sight as it opens: looked for then, it would lay the page out again.)
  let was = -1;
  $effect(() => {
    const moved = was > 0 || index > 0;
    was = index;
    if (moved) menu?.querySelector<HTMLElement>(".line.on")?.scrollIntoView({ block: "nearest" });
  });
</script>

<!-- (A press keeps the keyboard in the writing: the list is only pointed at.) -->
<div
  class="menu"
  class:up
  role="listbox"
  tabindex="-1"
  aria-label={t("Link to")}
  bind:this={menu}
  style:--x="{at.x}px"
  style:top={up ? "auto" : `${at.y + 6}px`}
  style:bottom={up ? `calc(100% - ${at.above - 6}px)` : "auto"}
  style:max-height="{most}px"
  transition:pop={{ y: up ? 4 : -4, duration: 140 }}
  onmousedown={(e) => e.preventDefault()}
>
  {#each lines as l, i (JSON.stringify(l.ref))}
    {@const away = awayWords(l.look.away)}
    <button class="line" class:on={i === index} class:away={!!away} role="option" aria-selected={i === index} tabindex="-1" onclick={() => onPick(l)} onpointermove={() => i !== index && onHover(i)}>
      <ThingSign look={l.look} />
      <span class="name">{l.look.name}</span>
      <span class="where">{away || l.where}</span>
    </button>
  {/each}
  {#if make != null && !lines.length}
    <button class="line" class:on={index === 0} role="option" aria-selected={index === 0} tabindex="-1" onclick={onMake} onpointermove={() => index !== 0 && onHover(0)}>
      <span class="plus" aria-hidden="true"><Icon name="plus" size={15} stroke={1.9} /></span>
      <span class="name">{t("Make a page “{name}”", { name: make })}</span>
      <span class="where">{makeWhere}</span>
    </button>
  {/if}
</div>

<style>
  .menu {
    --w: min(300px, 100%);
    position: absolute;
    z-index: 30;
    left: clamp(0px, var(--x), 100% - var(--w));
    box-sizing: border-box;
    width: var(--w);
    overflow-y: auto;
    scrollbar-width: thin;
    padding: 6px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 24px 0;
    outline: 0;
  }
  .menu.up {
    transform-origin: 24px 100%;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-base);
    text-align: left;
    cursor: pointer;
  }
  .line.on {
    background: var(--hover);
  }
  .plus {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    color: var(--muted);
  }
  /* (The name has the room first; where it is gives way before it, then is cut.) */
  .name {
    flex: 1 0 auto;
    max-width: 72%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .where {
    flex: 0 1 auto;
    min-width: 0;
    margin-left: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .line.away .name {
    color: var(--soft);
  }
</style>
