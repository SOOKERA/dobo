<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The block menu (D4): what the line the caret is on becomes. Opened by "/" at the start of a
  // line or by the "+" beside an empty one (which types the "/"), filtered by what's typed after
  // it. The keyboard stays in the writing: ↑ ↓ pick, Enter takes, Esc closes (WritingHost routes
  // them here), so typing goes on filtering. The line it is on now is ticked.
  import Icon from "../Icon.svelte";
  import { pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { KindLine, MenuKind } from "./blockKinds";

  let {
    at,
    lines,
    index,
    current,
    onPick,
    onHover,
  }: {
    /** In the writing's own box (px): its left, under the line, the line's top, the room below. */
    at: { x: number; y: number; above: number; room: number; seen: number };
    lines: KindLine[];
    index: number;
    /** What the line is now. */
    current: MenuKind | null;
    onPick: (kind: MenuKind) => void;
    onHover: (i: number) => void;
  } = $props();

  let menu = $state<HTMLElement>();
  let h = $state(0);
  // (Under the line when it fits in sight there, else over it when there's more room in sight
  // above; never past what's in sight: it scrolls inside itself then.)
  let below = $derived(at.room - at.y - 12);
  let aboveRoom = $derived(at.above - at.seen - 12);
  let up = $derived(h > 0 && h > below && aboveRoom > below);
  let most = $derived(Math.max(120, Math.min(360, up ? aboveRoom : below)));
  /** Its height as drawn: its lines (`h`, measured inside) and its padding, at most `most`. */
  let shownH = $derived(Math.min(h + 14, most));
  // (The one picked by the keys stays in sight in a menu that scrolls.)
  $effect(() => {
    void index;
    menu?.querySelector<HTMLElement>(".line.on")?.scrollIntoView({ block: "nearest" });
  });
</script>

<!-- (A press keeps the keyboard in the writing: the menu is only pointed at.) -->
<div
  class="menu"
  class:up
  role="listbox"
  tabindex="-1"
  aria-label={t("Turn into")}
  bind:this={menu}
  style:left="{at.x}px"
  style:top="{up ? at.above - shownH - 6 : at.y + 6}px"
  style:max-height="{most}px"
  transition:pop
  onmousedown={(e) => e.preventDefault()}
>
  <div bind:offsetHeight={h}>
  <p class="head">{t("Turn into")}</p>
  {#each lines as l, i (l.kind)}
    <button class="line" class:on={i === index} role="option" aria-selected={i === index} tabindex="-1" onclick={() => onPick(l.kind)} onpointermove={() => i !== index && onHover(i)}>
      <span class="glyph" class:tick={l.kind === "ticks"} aria-hidden="true">
        {#if l.kind === "picture"}<Icon name="image" size={15} />{:else if l.kind === "file"}<Icon name="file" size={15} />{:else if l.kind === "list"}<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M9.5 9.5v10" /></svg>{:else if l.kind === "ticks"}<span class="box"></span>{:else}{l.glyph}{/if}
      </span>
      <span class="name">{t(l.label)}</span>
      {#if current === l.kind}<span class="now" aria-hidden="true"><Icon name="check" size={13} stroke={2.4} /></span>{/if}
    </button>
  {:else}
    <p class="none">{t("No block by that name")}</p>
  {/each}
  </div>
</div>

<style>
  .menu {
    position: absolute;
    z-index: 30;
    width: 248px;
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
  .head {
    margin: 4px 8px 6px;
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--muted);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 36px;
    padding: 0 8px 0 6px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  .line.on {
    background: var(--hover);
  }
  .glyph {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--soft);
    font-family: var(--serif);
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
  }
  .glyph .box {
    width: 11px;
    height: 11px;
    border: 1.5px solid var(--box);
    border-radius: 3px;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .now {
    flex: none;
    display: flex;
    color: var(--muted);
  }
  .none {
    margin: 6px 8px 8px;
    font-size: var(--t-md);
    color: var(--muted);
  }
</style>
