<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Link to…" (lib/links.svelte.ts `links.picker`; mounted by App while it is asked for): a field and
  // what it finds, boards, pages and notes, each with where it is, in the place of the menu it came
  // from. Nothing typed: what was opened last. The one linked now is marked, and can be taken off. ↑ / ↓
  // move, Enter picks, Esc or a click away closes it. For a line, and for a link detail.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import ThingSign from "./ThingSign.svelte";
  import { awayWords, findThings, links, nameToMake, type Linkable, type LinkAsk } from "../../lib/links.svelte";
  import { store } from "../../lib/store.svelte";
  import { atPointer } from "../../lib/rightclick.svelte";
  import { pushLayer } from "../../lib/layers";
  import { composing } from "../../lib/compose";
  import { pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";

  let { ask }: { ask: LinkAsk } = $props();
  const motion = { y: -4, duration: 170 };

  let filter = $state(untrack(() => ask.typed ?? ""));
  let el = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let listEl = $state<HTMLElement>();
  let lines = $derived(findThings(filter, 30, { not: ask.not, among: ask.among, signs: true }));
  let make = $derived(ask.make && !lines.length ? (nameToMake(filter)?.name ?? null) : null);
  let count = $derived(lines.length + (make != null ? 1 : 0));
  let active = $state(0);
  // (Other words: the best answer first again.)
  $effect.pre(() => {
    void filter;
    active = 0;
  });
  const isNow = (l: Linkable) => ask.now != null && store.thingOf(l.ref)?.address === ask.now;

  /** Closes this one (never another opened since). */
  const close = () => {
    if (links.picker !== ask) return;
    links.picker = null;
    giveBack();
  };
  /** What had the keyboard as it opened. */
  let was: HTMLElement | null = null;
  /** The keyboard goes back as it starts to close, not once it has faded: a Ctrl+Z at once is the
   * board's, never the field's. */
  function giveBack() {
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && !el?.contains(a)) return;
    if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true });
    // (That was the menu it came from, on its way out: the board's own keys, then.)
    const now = document.activeElement as HTMLElement | null;
    if (now && el?.contains(now)) now.blur();
  }
  async function pick(l: Linkable) {
    close();
    if (isNow(l)) return;
    const address = await store.addressOf(l.ref);
    if (address != null) ask.pick(address);
  }
  async function makeOne(name: string) {
    close();
    const address = await ask.make?.(name);
    if (address != null) ask.pick(address);
  }
  function take(i: number) {
    if (lines[i]) void pick(lines[i]);
    else if (make != null) void makeOne(make);
  }

  $effect(() => pushLayer(close));
  $effect(() => {
    was = document.activeElement as HTMLElement | null;
    const away = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) close();
    };
    setTimeout(() => window.addEventListener("pointerdown", away, true));
    const take = () => {
      if (links.picker !== ask || !input || document.activeElement === input) return;
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    };
    // (Opened by typing: at once, the next letter is its own.)
    if (ask.typed) take();
    requestAnimationFrame(take);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      giveBack();
    };
  });
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!count) return;
      active = (active + (e.key === "ArrowDown" ? 1 : count - 1)) % count;
      void tick().then(() => listEl?.querySelector<HTMLElement>(".opt.active")?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      take(active);
    } else if (e.key === "Tab" && ask.now == null) e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="picker" role="dialog" tabindex="-1" aria-label={ask.label} bind:this={el} use:atPointer={{ at: ask.at, motion }} transition:pop|global={motion} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <p class="title">{ask.label}</p>
  <label class="find">
    <Icon name="search" size={14} stroke={2} />
    <input
      bind:this={input}
      bind:value={filter}
      type="text"
      spellcheck="false"
      autocomplete="off"
      placeholder={t("Find a board or a note")}
      aria-label={t("Find a board or a note")}
      role="combobox"
      aria-expanded="true"
      aria-controls="link-picks"
      aria-activedescendant={count ? `link-pick-${active}` : undefined}
    />
  </label>
  <div class="list" id="link-picks" role="listbox" aria-label={ask.label} bind:this={listEl}>
    {#each lines as l, i (JSON.stringify(l.ref))}
      {@const now = isNow(l)}
      {@const where = awayWords(l.look.away) || l.where}
      <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
      <div class="opt" class:active={i === active} id="link-pick-{i}" role="option" tabindex="-1" aria-selected={i === active} aria-label={[l.look.name, where, now ? t("Linked now") : ""].filter(Boolean).join(", ")} onpointermove={() => (active = i)} onclick={() => pick(l)}>
        <ThingSign look={l.look} />
        <span class="name" class:away={!!l.look.away}>{l.look.name}</span>
        <span class="where">{where}</span>
        {#if now}<span class="now" data-tip={t("Linked now")}><Icon name="check" size={14} stroke={2.2} /></span>{/if}
      </div>
    {/each}
    {#if make != null}
      {@const name = make}
      <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
      <div class="opt active" id="link-pick-0" role="option" tabindex="-1" aria-selected="true" onclick={() => makeOne(name)}>
        <span class="plus" aria-hidden="true"><Icon name="plus" size={15} stroke={1.9} /></span>
        <span class="name">{t("Make a page “{name}”", { name })}</span>
        <span class="where">{ask.makeWhere ?? ""}</span>
      </div>
    {:else if !lines.length}
      <p class="none">{t("Nothing by that name.")}</p>
    {/if}
  </div>
  {#if ask.now != null}
    <button class="off" onclick={() => (close(), ask.pick(null))}>{t("Remove the link")}</button>
  {/if}
</div>

<style>
  .picker {
    position: absolute;
    z-index: 62;
    width: 320px;
    max-width: calc(100% - 16px);
    display: flex;
    flex-direction: column;
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
  }
  .title {
    margin: 6px 8px 8px 10px;
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .find {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s2);
    height: 34px;
    margin: 0 2px 6px;
    padding: 0 10px 0 7px;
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
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    outline: none;
  }
  .find input::placeholder {
    color: var(--muted);
  }
  .list {
    max-height: 272px;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    display: flex;
    flex-direction: column;
  }
  .opt {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--r-md);
    font-size: var(--t-md);
    color: var(--ink);
    cursor: pointer;
  }
  .opt.active {
    background: var(--hover);
  }
  .name {
    flex: 1 0 auto;
    max-width: 70%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name.away {
    color: var(--soft);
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
  .plus {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    color: var(--muted);
  }
  .now {
    flex: none;
    display: grid;
    place-items: center;
    color: var(--accent);
  }
  .none {
    margin: 6px 10px 8px;
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    color: var(--muted);
  }
  .off {
    flex: none;
    height: 34px;
    margin-top: 6px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  .off:hover,
  .off:focus-visible {
    background: var(--hover);
    color: var(--ink);
  }
</style>
