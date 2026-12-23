<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The small bar over selected words (D4, D5, D6): bold, italic, underline, a colour (8 for the
  // words, 8 behind them), a web link, and on a tick "Make it a task" (greyed when the tick holds
  // more than words). Its buttons never take the keyboard from the writing, so the words stay
  // selected; the link's field does, and gives it back (Enter, Esc).
  import Icon from "../Icon.svelte";
  import { pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import { COLOURS, type ColourName, type Colour } from "../../lib/writing";
  import { composing } from "../../lib/compose";

  type Marks = { bold: boolean; italic: boolean; underline: boolean; colour: ColourName | null; link: string | null };

  let {
    at,
    marks,
    tick,
    askLink = false,
    onAsked,
    onMark,
    onColour,
    onLink,
    onOpenLink,
    onTask,
    onDone,
  }: {
    /** In the writing's own box (px): the selection's middle, its top and bottom, and the top of
     * what's in sight (the bar goes under the words when there's no room over them). */
    at: { x: number; top: number; bottom: number; seen: number; width: number };
    marks: Marks;
    /** The selection is on a tick: whether it may become a task. */
    tick: { can: boolean } | null;
    /** Ctrl+K: the link's field, at once (`onAsked` once it's open). */
    askLink?: boolean;
    onAsked: () => void;
    onMark: (m: "bold" | "italic" | "underline") => void;
    onColour: (c: ColourName | null) => void;
    onLink: (href: string | null) => void;
    onOpenLink: (href: string) => void;
    onTask: () => void;
    /** The field closed: the keyboard goes back to the writing. */
    onDone: () => void;
  } = $props();

  const NAMES: Record<Colour, [string, string]> = {
    gray: ["Grey text", "Grey background"],
    brown: ["Brown text", "Brown background"],
    orange: ["Orange text", "Orange background"],
    yellow: ["Yellow text", "Yellow background"],
    green: ["Green text", "Green background"],
    blue: ["Blue text", "Blue background"],
    purple: ["Purple text", "Purple background"],
    red: ["Red text", "Red background"],
  };
  // (The words of each swatch, as keys of the dictionary.)
  const name = (c: Colour, bg: boolean) => t(NAMES[c][bg ? 1 : 0] as "Grey text");

  let colours = $state(false);
  let linking = $state(false);
  let href = $state("");
  let bar = $state<HTMLElement>();
  let w = $state(0);
  let h = $state(0);
  let field = $state<HTMLInputElement>();
  // (Over the words, or under them when that would go out of sight above.)
  let under = $derived(at.top - h - 8 < at.seen);
  let left = $derived(Math.max(0, Math.min(at.width - w, at.x - w / 2)));

  $effect(() => {
    if (!askLink) return;
    openLink();
    onAsked();
  });
  function openLink() {
    colours = false;
    href = marks.link ?? "";
    linking = true;
  }
  $effect(() => {
    if (linking) field?.focus({ preventScroll: true });
  });
  function closeLink() {
    linking = false;
    onDone();
  }
  function linkKey(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const v = href.trim();
      onLink(v ? v : null);
      closeLink();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeLink();
    }
  }
  const keep = (e: MouseEvent) => {
    if (!(e.target as Element).closest("input")) e.preventDefault();
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (each button has its own name; a press here keeps the words selected) -->
<div class="bar" class:under role="toolbar" tabindex="-1" aria-label={t("Bold, italic, underline")} bind:this={bar} bind:offsetWidth={w} bind:offsetHeight={h} style:left="{left}px" style:top="{under ? at.bottom + 8 : at.top - h - 8}px" transition:pop onmousedown={keep}>
  {#if linking}
    <div class="link-row">
      <span class="link-icon" aria-hidden="true"><Icon name="link" size={14} /></span>
      <input class="href" bind:this={field} bind:value={href} placeholder={t("Paste or type a web address")} aria-label={t("Link")} onkeydown={linkKey} onblur={() => linking && closeLink()} spellcheck="false" />
      {#if marks.link}
        <button class="icon" data-tip={t("Open the link")} aria-label={t("Open the link")} onclick={() => marks.link && onOpenLink(marks.link)}><Icon name="external" size={14} /></button>
        <button class="icon" data-tip={t("Remove the link")} aria-label={t("Remove the link")} onclick={() => (onLink(null), closeLink())}><Icon name="close" size={14} /></button>
      {/if}
    </div>
  {:else}
    <button class="mark b" class:on={marks.bold} aria-pressed={marks.bold} aria-label={t("Bold")} data-tip={t("Bold")} data-tip-keys="Ctrl+B" onclick={() => onMark("bold")}>B</button>
    <button class="mark i" class:on={marks.italic} aria-pressed={marks.italic} aria-label={t("Italic")} data-tip={t("Italic")} data-tip-keys="Ctrl+I" onclick={() => onMark("italic")}>I</button>
    <button class="mark u" class:on={marks.underline} aria-pressed={marks.underline} aria-label={t("Underline")} data-tip={t("Underline")} data-tip-keys="Ctrl+U" onclick={() => onMark("underline")}>U</button>
    <span class="sep" aria-hidden="true"></span>
    <button class="mark colour" class:on={colours || !!marks.colour} aria-expanded={colours} aria-label={t("Colour")} data-tip={t("Colour")} onclick={() => (colours = !colours)}>
      <span class="a c-{marks.colour ?? 'none'}">A</span><Icon name="chev-down" size={11} stroke={2.4} />
    </button>
    <button class="mark" class:on={!!marks.link} aria-label={t("Link")} data-tip={t("Link")} data-tip-keys="Ctrl+K" onclick={openLink}><Icon name="link" size={15} /></button>
    {#if tick}
      <span class="sep" aria-hidden="true"></span>
      <button class="task" disabled={!tick.can} aria-disabled={!tick.can} data-tip={tick.can ? null : t("Only a tick with words alone can become a task")} onclick={() => tick?.can && onTask()}>{t("Make it a task")}</button>
    {/if}
  {/if}
  {#if colours && !linking}
    <div class="colours" role="group" aria-label={t("Colour")}>
      <div class="swatches">
        <button class="sw text none" class:on={!marks.colour} aria-label={t("Default colour")} data-tip={t("Default colour")} onclick={() => (onColour(null), (colours = false))}>A</button>
        {#each COLOURS as c (c)}
          <button class="sw text c-{c}" class:on={marks.colour === c} aria-label={name(c, false)} data-tip={name(c, false)} onclick={() => (onColour(c), (colours = false))}>A</button>
        {/each}
      </div>
      <div class="swatches">
        <span class="sw blank" aria-hidden="true"></span>
        {#each COLOURS as c (c)}
          <button class="sw bg c-{c}-bg" class:on={marks.colour === `${c}-bg`} aria-label={name(c, true)} data-tip={name(c, true)} onclick={() => (onColour(`${c}-bg`), (colours = false))}></button>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .bar {
    position: absolute;
    z-index: 31;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 4px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow: var(--pop-shadow);
    transform-origin: 50% 100%;
    outline: 0;
    max-width: 100%;
  }
  .bar.under {
    transform-origin: 50% 0;
  }
  .mark,
  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 30px;
    height: 30px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .mark:hover,
  .icon:hover,
  .task:hover:not(:disabled) {
    background: var(--hover);
    color: var(--ink);
  }
  .mark.on {
    color: var(--ink);
    background: var(--chip);
  }
  .b {
    font-weight: 700;
  }
  .i {
    font-family: var(--serif);
    font-style: italic;
    font-size: 17px;
  }
  .u {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .colour .a {
    font-weight: 600;
    padding: 0 1px;
    border-radius: 3px;
  }
  .sep {
    width: 1px;
    height: 18px;
    margin: 0 4px;
    background: var(--line);
  }
  .task {
    height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
  }
  .task:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .link-row {
    display: flex;
    align-items: center;
    gap: 4px;
    width: min(340px, 100%);
    padding-left: 6px;
  }
  .link-icon {
    display: flex;
    color: var(--muted);
  }
  .href {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 6px;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
  }
  .href::placeholder {
    color: var(--muted);
  }
  .colours {
    flex-basis: 100%;
    display: grid;
    gap: 4px;
    padding: 6px 2px 2px;
    margin-top: 4px;
    border-top: 1px solid var(--line);
  }
  .swatches {
    display: flex;
    gap: 4px;
  }
  .sw {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .sw.blank {
    border-color: transparent;
    background: none;
  }
  .sw.on {
    box-shadow: 0 0 0 1.5px var(--ink);
  }
  .sw.none {
    color: var(--ink);
  }
  .sw.bg {
    border-color: color-mix(in srgb, var(--ink) 10%, transparent);
  }
  /* (The colours themselves are page.css's, both looks: never a hex here.) */
  .c-gray { color: var(--w-gray); }
  .c-brown { color: var(--w-brown); }
  .c-orange { color: var(--w-orange); }
  .c-yellow { color: var(--w-yellow); }
  .c-green { color: var(--w-green); }
  .c-blue { color: var(--w-blue); }
  .c-purple { color: var(--w-purple); }
  .c-red { color: var(--w-red); }
  .c-gray-bg { background: var(--w-gray-bg); }
  .c-brown-bg { background: var(--w-brown-bg); }
  .c-orange-bg { background: var(--w-orange-bg); }
  .c-yellow-bg { background: var(--w-yellow-bg); }
  .c-green-bg { background: var(--w-green-bg); }
  .c-blue-bg { background: var(--w-blue-bg); }
  .c-purple-bg { background: var(--w-purple-bg); }
  .c-red-bg { background: var(--w-red-bg); }
</style>
