<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Recent: everything opened lately, the last one first, over the board as a page is (App shows it
  // while `recent.open`, and closes it on Esc and Back: lib/recent.svelte.ts). Its bar as a page's
  // (‹ Back, where you are), then one sheet: each thing with its sign, what it is (once anything is
  // something), where it lives and the day it was opened. A click or Enter opens it: a note over the
  // list, which is there again on Back; a board in its place. ↑ / ↓, Home and End go through it;
  // Shift+F10 or a right-click, its menu. Narrow, where it lives goes under its name.
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import PathText from "./PathText.svelte";
  import ThingSign from "../page/ThingSign.svelte";
  import BoardSign from "./BoardSign.svelte";
  import { openedWords, recent, recentRows, thingMenu, type RecentRow } from "../../lib/recent.svelte";
  import { isMenuKey, openedByKey } from "../../lib/rightclick.svelte";
  import { store } from "../../lib/store.svelte";
  import { openThing } from "../../lib/trail.svelte";
  import { t } from "../../lib/i18n.svelte";

  let rows = $derived(recentRows());
  /** Anything in it is something ("Book"): only then is there a column for it. */
  let kinds = $derived(rows.some((r) => r.kind));

  let root = $state<HTMLElement>();
  let scroller = $state<HTMLElement>();
  let active = $state<string | null>(untrack(() => recent.last));
  let tabKey = $derived(rows.some((r) => r.address === active) ? active : (rows[0]?.address ?? null));
  const lineOf = (address: string | null) => (address == null ? null : (scroller?.querySelector<HTMLElement>(`[data-thing="${address}"]`) ?? null));

  // The keyboard comes to it as it shows: on its first line when a key opened it (on the line last
  // opened, back from its page), else on the view, ↓ going to the first. And back to the row that
  // opened it as it closes.
  $effect(() => {
    untrack(() => {
      if (scroller) scroller.scrollTop = recent.scroll;
      const line = recent.keys ? lineOf(tabKey) : null;
      (line ?? root)?.focus({ preventScroll: !line });
    });
    return () => {
      const a = document.activeElement;
      const here = !a || a === document.body || !!root?.contains(a);
      if (here && !recent.open && recent.keys && recent.opener?.isConnected) recent.opener.focus({ preventScroll: true });
    };
  });

  function open(r: RecentRow, e: MouseEvent) {
    recent.keys = e.detail === 0;
    recent.last = r.address;
    recent.scroll = scroller?.scrollTop ?? 0;
    if (r.place) recent.close();
    void openThing(r.ref, "menu");
  }
  function menu(r: RecentRow, e: MouseEvent | KeyboardEvent) {
    e.preventDefault();
    e.stopPropagation();
    if ("clientX" in e) return thingMenu(r, { x: e.clientX, y: e.clientY });
    const b = lineOf(r.address)!.querySelector(".name")!.getBoundingClientRect();
    openedByKey();
    thingMenu(r, { x: b.left, y: b.bottom + 4 }, true);
  }
  function keys(e: KeyboardEvent) {
    const at = rows.findIndex((r) => r.address === (document.activeElement as HTMLElement | null)?.dataset.thing);
    if (at >= 0 && isMenuKey(e)) return e.type === "keydown" ? menu(rows[at], e) : e.preventDefault();
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const inList = at >= 0 || document.activeElement === root;
    const to = !inList ? -1 : e.key === "ArrowDown" ? Math.min(rows.length - 1, at + 1) : e.key === "ArrowUp" ? Math.max(0, at - 1) : e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    e.stopPropagation();
    recent.keys = true;
    lineOf(rows[to]?.address ?? null)?.focus();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex (its keys, from anywhere in it) -->
<section class="recent-view" data-recent aria-label={t("Recent")} tabindex="-1" bind:this={root} onkeydown={keys}>
  <nav class="bar" aria-label={t("You are here")}>
    <button class="back" data-tip={t("Back")} data-tip-keys="Alt+Left|Esc|Mouse back" onclick={() => recent.close()}><Icon name="chev-left" size={15} stroke={2.2} /><span>{t("Back")}</span></button>
    <span class="here" aria-current="page">{t("Recent")}</span>
  </nav>
  <div class="paper">
    <div class="scroll" bind:this={scroller}>
      <article class="sheet">
        <h1 class="title">{t("Recent")}</h1>
        <p class="meta">{rows.length ? t("What you opened lately, the last one first") : t("What you open shows here")}</p>
        {#if rows.length}
          <div class="list" class:kinds>
            <!-- (Said with each line: "Website, Work › Studio, Today".) -->
            <div class="line heads" aria-hidden="true">
              <span>{t("Name")}</span>
              {#if kinds}<span class="kind">{t("What it is")}</span>{/if}
              <span class="path">{t("Where (column)")}</span>
              <span class="when">{t("Opened (column)")}</span>
            </div>
            <ul>
              {#each rows as r (r.address)}
                <li>
                  <button
                    class="line thing"
                    data-thing={r.address}
                    tabindex={r.address === tabKey ? 0 : -1}
                    aria-label={[r.look.name, r.kind, r.path.join(" › "), openedWords(r.at, store.now)].filter(Boolean).join(", ")}
                    onfocus={() => (active = r.address)}
                    onclick={(e) => open(r, e)}
                    oncontextmenu={(e) => menu(r, e)}
                  >
                    <span class="what">{#if r.place}<span class="board"><BoardSign place={r.place.id} /></span>{:else}<ThingSign look={r.look} />{/if}<span class="name" data-tip={r.look.name} data-tip-cut>{r.look.name}</span></span>
                    {#if kinds}<span class="kind">{r.kind}</span>{/if}
                    <span class="path"><PathText parts={r.path} /></span>
                    <span class="when">{openedWords(r.at, store.now)}</span>
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </article>
    </div>
  </div>
</section>

<style>
  .recent-view {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    outline: 0;
  }
  /* As a page's bar, and at its place (PageView, PageBar): going from one to the other, it stays. */
  .bar {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s3);
    box-sizing: content-box;
    min-height: 34px;
    padding: var(--s5) calc(var(--s6) + var(--gutter)) 0 var(--s6);
  }
  .back {
    flex: none;
    display: flex;
    align-items: center;
    gap: 3px;
    height: 30px;
    padding: 0 11px 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      color 0.15s,
      border-color 0.15s;
  }
  .back:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .here {
    padding: 2px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    box-shadow: var(--card-shadow);
    font-family: var(--serif);
    font-size: 20px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--ink);
  }
  .paper {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    container: recent / inline-size;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
    scrollbar-gutter: stable both-edges;
    padding: var(--s6) calc(var(--s6) - 10px) 0;
  }
  /* (A page's own measures (PagePaper): its edges, its name and its words stand where a page's do, and
     don't shift as one opens from here.) */
  .sheet {
    box-sizing: border-box;
    min-height: 100%;
    width: 100%;
    max-width: 838px;
    margin: 0 auto;
    padding: 36px clamp(28px, 6.5cqw, 72px) 56px;
    background: var(--card);
    border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    border-bottom: 0;
    border-radius: var(--r-xl) var(--r-xl) 0 0;
    box-shadow: var(--card-shadow);
  }
  .title {
    margin: 0;
    font-family: var(--serif);
    font-size: 38px;
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.012em;
    color: var(--ink);
  }
  .meta {
    margin: 4px 0 0;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .list {
    margin-top: 26px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 248px 78px;
    align-items: center;
    gap: 0 var(--s4);
    box-sizing: border-box;
    width: 100%;
    text-align: left;
    font-size: var(--t-md);
  }
  .kinds .line {
    grid-template-columns: minmax(0, 1fr) 104px 206px 78px;
  }
  .heads {
    height: 38px;
    border-bottom: 1px solid var(--line);
    font-weight: 500;
    color: var(--soft);
  }
  li {
    position: relative;
    border-bottom: 1px solid var(--line);
  }
  li:last-child {
    border-bottom: 0;
  }
  /* Its ground, pointed at, goes a little past the words on each side; the hairlines stay whole. */
  .thing {
    position: relative;
    height: 45px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--t-md);
    color: var(--soft);
    cursor: pointer;
    outline: 0;
  }
  .thing::before {
    content: "";
    position: absolute;
    inset: 3px -12px;
    border-radius: var(--r-md);
    background: var(--hover);
    opacity: 0;
    transition: opacity 0.15s;
    pointer-events: none;
  }
  .thing:hover::before {
    opacity: 1;
  }
  .thing:focus-visible::before {
    opacity: 1;
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  .thing > * {
    position: relative;
  }
  .what {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }
  /* (The sign's box is wider than a board's square: the square at the words' edge.) */
  .what > :global(.sign) {
    margin-left: -1px;
  }
  .board {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-left: -1px;
    color: var(--icon);
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-base);
    font-weight: 500;
    color: var(--ink);
  }
  .kind,
  .path {
    min-width: 0;
    display: flex;
    overflow: hidden;
    white-space: nowrap;
  }
  .when {
    white-space: nowrap;
    color: var(--muted);
  }
  .heads .when {
    color: inherit;
  }
  /* Narrow (docked): where it lives under its name, the day at the right of both. */
  @container recent (max-width: 640px) {
    .scroll {
      padding: var(--s4) 2px 0;
    }
    .sheet {
      padding: 22px 20px 40px;
    }
    .title {
      font-size: 27px;
    }
    .list {
      margin-top: 14px;
    }
    .heads {
      display: none;
    }
    .thing,
    .kinds .thing {
      height: 56px;
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-rows: auto auto;
      align-content: center;
      gap: 1px 6px;
    }
    .what {
      grid-column: 1 / 3;
    }
    .when {
      grid-area: 1 / 3 / 3 / 4;
      font-size: var(--t-sm);
    }
    .thing .kind,
    .thing .path {
      grid-row: 2;
      font-size: var(--t-sm);
      color: var(--muted);
    }
    .thing .kind {
      grid-column: 1;
      padding-left: 25px;
    }
    .thing .path {
      grid-column: 2;
    }
    .thing:not(:has(.kind:not(:empty))) .path {
      grid-column: 1 / 3;
      padding-left: 25px;
    }
    .thing .kind:not(:empty)::after {
      content: "·";
      margin-left: 6px;
    }
    .thing .kind:empty {
      display: none;
    }
    li:first-child {
      border-top: 1px solid var(--line);
    }
  }
</style>
