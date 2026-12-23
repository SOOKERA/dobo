<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "This is a…" (4-type): a field whose words find a kind, each with its symbol and how many there are,
  // or make one. Enter takes the first; what is picked is one Undo step. What it is now is marked, and
  // "Nothing in particular" takes it off. Esc or a click away closes it.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { atWord } from "../../lib/atWord";
  import { holdKeys } from "../../lib/holdKeys";
  import { composing } from "../../lib/compose";
  import { cap, t } from "../../lib/i18n.svelte";
  import { giveKind, kindMeant, kindNamed, kindOfRef, liveKinds, makeKind } from "../../lib/kinds.svelte";
  import { backTo, kindsUi, type PickAsk } from "../../lib/kindsUi.svelte";
  import { fresh } from "../../lib/kindWords.svelte";
  import { pushLayer } from "../../lib/layers";
  import { answers } from "../../lib/links.svelte";
  import { pop } from "../../lib/motion";
  import { store } from "../../lib/store.svelte";
  import { symbolFor } from "../../lib/symbols";
  import type { ThingKind } from "../../lib/types";

  let { ask }: { ask: PickAsk } = $props();
  // (What was held for it, let go once it has gone: the room under the notes, NoteMenu.)
  const keep = untrack(() => ask.keep);
  $effect(() => () => keep?.());
  const motion = { y: -4, duration: 170 };

  let words = $state("");
  let el = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let listEl = $state<HTMLElement>();
  let now = $derived(kindOfRef(ask.of));
  /** How many there are of each (those put away aside). */
  let counts = $derived.by(() => {
    const out = new Map<string, number>();
    for (const p of store.pages) {
      if (p.kind == null) continue;
      const n = store.noteById(p.note);
      if (n && !n.archived && !store.inTrash(n.id)) out.set(p.kind, (out.get(p.kind) ?? 0) + 1);
    }
    return out;
  });
  type Line = { kind: ThingKind } | { make: string; back: boolean } | { none: true };
  let lines = $derived.by((): Line[] => {
    const said = words.replace(/\s+/g, " ").trim();
    const all = liveKinds();
    if (!said) return [...all.map((kind) => ({ kind })), ...(now ? [{ none: true as const }] : [])];
    const found = all
      .map((kind, i) => ({ kind, i, rank: answers(said, kind.name) }))
      .filter((x) => x.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.i - b.i);
    // (Its board's name says it too: "Books" is Book, first.)
    const had = kindMeant(said);
    const out: Line[] = found.map(({ kind }) => ({ kind }));
    if (had?.gone_at === null) out.splice(0, out.length, { kind: had }, ...out.filter((l) => !("kind" in l) || l.kind !== had));
    // (One taken out less than 30 days ago is back as it was, under its own name.)
    if (had?.gone_at != null) out.push({ make: had.name, back: true });
    if (!kindNamed(said)) out.push({ make: said === said.toLowerCase() ? cap(said) : said, back: false });
    return out;
  });
  let active = $state(0);
  $effect.pre(() => {
    void words;
    active = 0;
  });

  let was: HTMLElement | null = null;
  const close = () => {
    if (kindsUi.pick !== ask) return;
    kindsUi.pick = null;
    giveBack();
  };
  function giveBack() {
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && !el?.contains(a)) return;
    if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true });
    const on = document.activeElement as HTMLElement | null;
    if (on && el?.contains(on)) on.blur();
  }
  async function take(l: Line | undefined) {
    if (!l) return;
    close();
    if ("none" in l) return void giveKind(ask.of, null);
    if ("kind" in l && l.kind.id === now?.id) return;
    const ok = "kind" in l ? await giveKind(ask.of, l.kind.id) : await makeKind(l.make, { of: ask.of, symbol: symbolFor(l.make) });
    // (A board that keeps the list of them now is none of them itself.)
    if (!ok || !kindOfRef(ask.of)) return;
    fresh.given(ask.of);
    // (Off its page, where its first detail has the keyboard: its word, another one by now.)
    await tick();
    requestAnimationFrame(() => fresh.note != null && document.activeElement === document.body && !kindsUi.over && backTo(null, ask.at));
  }
  $effect(() => pushLayer(close));
  $effect(() => {
    was = document.activeElement as HTMLElement | null;
    const away = (e: PointerEvent) => {
      const to = e.target as Element;
      // (Its own word closes it by its click.)
      if (!el?.contains(to) && !to.closest?.("[data-kind-ask]")) close();
    };
    const on = setTimeout(() => addEventListener("pointerdown", away, true));
    requestAnimationFrame(() => kindsUi.pick === ask && input?.focus({ preventScroll: true }));
    return () => {
      clearTimeout(on);
      removeEventListener("pointerdown", away, true);
      giveBack();
    };
  });
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    const n = lines.length;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      active = (active + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      void tick().then(() => listEl?.querySelector(".opt.on")?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter") void take(lines[active]);
    else if (e.key !== "Tab") return;
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="kind-pick" role="dialog" tabindex="-1" aria-label={t("This is a…")} bind:this={el} use:atWord={{ at: ask.at, motion }} use:holdKeys={() => kindsUi.pick === ask} transition:pop|global={motion} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <input
    bind:this={input}
    bind:value={words}
    type="text"
    maxlength="80"
    spellcheck="false"
    autocomplete="off"
    placeholder={t("This is a…")}
    aria-label={t("This is a…")}
    role="combobox"
    aria-expanded="true"
    aria-controls="kind-picks"
    aria-activedescendant={lines.length ? `kind-pick-${active}` : undefined}
  />
  <div class="list" id="kind-picks" role="listbox" aria-label={t("This is a…")} bind:this={listEl}>
    {#each lines as l, i ("kind" in l ? l.kind.id : "make" in l ? `make ${l.back}` : "none")}
      <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
      <div class="opt" class:on={i === active} id="kind-pick-{i}" role="option" tabindex="-1" aria-selected={i === active} onpointermove={() => (active = i)} onclick={() => take(l)}>
        {#if "kind" in l}
          <span class="pic"><Icon name={l.kind.symbol} size={16} stroke={1.8} /></span><span class="name">{l.kind.name}</span>
          {#if l.kind.id === now?.id}<span class="now" aria-label={t("What it is now")}><Icon name="check" size={14} stroke={2.2} /></span>{:else}<span class="n">{counts.get(l.kind.id) ?? ""}</span>{/if}
        {:else if "make" in l}
          <span class="pic"><Icon name={l.back ? "undo" : "plus"} size={16} stroke={1.8} /></span><span class="name">{l.back ? t("Put “{name}” back", { name: l.make }) : t("Make a new one: “{name}”", { name: l.make })}</span>{#if l.back}<span class="n">{t("with its details")}</span>{/if}
        {:else}<span class="pic"></span><span class="name quiet">{t("Nothing in particular")}</span>{/if}
      </div>
    {:else}
      <p class="hint">{t("A book, a client, a recipe: any word you like.")}</p>
    {/each}
  </div>
</div>

<style>
  .kind-pick {
    position: absolute;
    z-index: 61;
    box-sizing: border-box;
    width: 320px;
    max-width: calc(100% - 16px);
    display: flex;
    flex-direction: column;
    padding: 8px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
    outline: 0;
  }
  input {
    flex: none;
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    margin: 0 0 6px;
    padding: 0 10px;
    border: 1.5px solid var(--focus-ring);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-base);
    outline: 0;
  }
  input::placeholder {
    color: var(--muted);
  }
  .list {
    display: flex;
    flex-direction: column;
    max-height: 272px;
    min-height: 34px;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .opt {
    flex: none;
    display: flex;
    align-items: center;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--r-md);
    font-size: var(--t-base);
    color: var(--ink);
    cursor: pointer;
  }
  .opt.on {
    background: var(--hover);
  }
  .pic {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    margin-right: 10px;
    color: var(--icon);
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name.quiet {
    color: var(--muted);
  }
  .n,
  .now {
    flex: none;
    margin-left: auto;
    padding-left: 12px;
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .now {
    display: grid;
    color: var(--accent);
  }
  .hint {
    margin: 4px 10px 8px;
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    line-height: 22px;
    color: var(--muted);
  }
</style>
