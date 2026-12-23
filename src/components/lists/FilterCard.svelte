<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Filters made by choosing, under "Filter". First the ones there are, each a sentence (a press changes it,
  // its × takes it off), then "Only where…" and the columns. A column chosen: how it is asked ("is", "isn't",
  // "contains"…) and what with, picked from what there is or typed; the choice made, the list is filtered
  // and the card goes. ‹ or Esc goes back to the first page, with the same move the other way. One Undo step
  // for each change, the page's own.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import CellDays from "../kinds/CellDays.svelte";
  import ThingSign from "../page/ThingSign.svelte";
  import { dateOf, dayAt, notNumber, readDate, readNumber, typedDate, typedNumber } from "../../lib/cells";
  import { composing } from "../../lib/compose";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { pushLayer } from "../../lib/layers";
  import { aloneIs, filterSort, live, waysOf, type Filter, type FilterIs } from "../../lib/listFilter";
  import { easeHeight, fold, pop, stepIn, stepOut } from "../../lib/motion";
  import { tabbables, tabTarget } from "../../lib/modal";
  import { store } from "../../lib/store.svelte";
  import { vaultWords } from "../../lib/vaultWords";
  import { filterWords, picksFor, wayWords, type FilterPick } from "./filterWords";
  import { allColumns, columnName } from "./sortWords";
  import type { ListColumn } from "../../lib/writing/types";
  import type { ListParts } from "./listParts";

  let { list, data, set, by, onClose }: ListParts & { by: HTMLElement; /** `byKey`: the keyboard goes back to "Filter". */ onClose: (byKey: boolean) => void } = $props();

  const uid = `lf${Math.random().toString(36).slice(2, 8)}`;
  let el = $state<HTMLElement>();
  let there = $derived(list.where.flatMap((f, i) => (live(f, data) ? [{ f, i }] : [])));
  /** (Names: they can look alike, the rest of the list's own columns last.) */
  let columns = $derived(allColumns(data).filter((c) => waysOf(c, data).length));

  // ---- One being made, or changed (`now`: it, as it was; the list's filters may change meanwhile) ----
  let col = $state<ListColumn | null>(null);
  let now = $state.raw<Filter | undefined>();
  let is = $state<FilterIs>("is");
  let typed = $state("");
  let wrong = $state("");
  /** The day the month shows, and whether the arrows are in it. */
  let day = $state<Date | null>(null);
  let dir = $state(1);
  let sort = $derived(col == null ? null : filterSort(col, data));
  let ways = $derived(col == null ? [] : waysOf(col, data));
  let picks = $derived(col == null ? null : picksFor(col, data));

  function ask(c: ListColumn, i = -1) {
    const f = i < 0 ? undefined : list.where[i];
    const all = waysOf(c, data);
    const s = filterSort(c, data);
    dir = 1;
    now = f;
    is = f && all.includes(f.is) ? f.is : all[0];
    typed = f?.to == null || f.to === "today" ? "" : s === "number" ? typedNumber(Number(f.to)) : s === "share" ? typedNumber(Math.round(Number(f.to) * 1000) / 10) : s === "date" ? typedDate(String(f.to)) : String(f.to);
    wrong = "";
    day = null;
    col = c;
    void tick().then(firstIn);
  }
  function back() {
    const was = col;
    dir = -1;
    col = null;
    void tick().then(() => (el?.querySelector<HTMLElement>(`.page:not([inert]) [data-col="${CSS.escape(was ?? "")}"]`) ?? firstOf())?.focus({ preventScroll: true }));
  }
  const firstOf = () => el?.querySelector<HTMLElement>(".page:not([inert]) :is(input, .line, .opt)");
  /** The keyboard where the answer goes: the field, the one chosen now, else the first. */
  function firstIn() {
    const page = el?.querySelector<HTMLElement>(".page:not([inert])");
    (page?.querySelector<HTMLElement>("input") ?? page?.querySelector<HTMLElement>('.opt[aria-selected="true"]') ?? page?.querySelector<HTMLElement>(".opt") ?? page?.querySelector<HTMLElement>('.way[aria-checked="true"]'))?.focus({ preventScroll: true });
  }
  function done(f: Filter) {
    const like = (x: Filter, y: Filter | undefined) => !!y && x.col === y.col && x.is === y.is && x.to === y.to;
    const same = like(f, now);
    const at = list.where.findIndex((x) => like(x, now));
    onClose(true);
    // (The one it was is gone meanwhile: this one is there anew.)
    if (!same) set({ where: at < 0 ? [...list.where, f] : list.where.map((x, i) => (i === at ? f : x)) });
  }
  function way(w: FilterIs) {
    is = w;
    wrong = "";
    if (aloneIs(w)) return done({ col: col!, is: w });
  }
  async function pick(p: FilterPick) {
    const [c, w, mine] = [col!, is, now];
    const to = p.to ?? (p.board == null ? null : await store.addressOf({ place: p.board }));
    if (to != null && col === c && now === mine) done({ col: c, is: w, to });
  }
  let typedDay = $derived(sort === "date" ? (day ? dateOf(day) : readDate(typed, store.now)) : null);
  let focus = $derived((typedDay && dayAt(typedDay)) || store.now);
  function enter() {
    const s = typed.trim();
    if (!s && !day) return;
    if (sort === "words") return done({ col: col!, is, to: s });
    if (sort === "date") {
      if (typedDay) return done({ col: col!, is, to: typedDay });
      wrong = vaultWords({ why: "type", names: ["date"] });
      return;
    }
    const unit = sort === "share" ? "%" : data.field(col!)?.options.unit;
    const n = readNumber(s, unit);
    if (n == null) wrong = vaultWords(notNumber(s, unit));
    else done({ col: col!, is, to: sort === "share" ? Math.round(n * 10) / 1000 : n });
  }
  function months(n: number) {
    const f = focus;
    const last = new Date(f.getFullYear(), f.getMonth() + n + 1, 0).getDate();
    day = new Date(f.getFullYear(), f.getMonth() + n, Math.min(f.getDate(), last), 12);
    typed = typedDate(dateOf(day));
  }

  // ---- Its place ----
  /** Under "Filter", over everything, whole in Dobo's window; over it only where there is too little room
   * under. Decided once: the card grows and shrinks from page to page, its edge by the button stays. */
  const ROOM = 300;
  function placed(node: HTMLElement) {
    node.popover = "manual";
    node.showPopover();
    let up: boolean | null = null;
    let frame = 0;
    const put = () => {
      frame = 0;
      const f = by.getBoundingClientRect();
      const shell = (by.closest(".shell") ?? document.documentElement).getBoundingClientRect();
      const [left, top, right, bottom] = [Math.max(0, shell.left) + 8, Math.max(0, shell.top) + 8, Math.min(innerWidth, shell.right) - 8, Math.min(innerHeight, shell.bottom) - 8];
      const [below, above] = [bottom - f.bottom - 5, f.top - top - 5];
      up ??= below < ROOM && above > below;
      const st = node.style;
      st.setProperty("--room", `${Math.max(120, up ? above : below).toFixed(1)}px`);
      st.left = `${Math.max(left, Math.min(f.left, right - node.offsetWidth)).toFixed(1)}px`;
      st.top = up ? "auto" : `${(f.bottom + 5).toFixed(1)}px`;
      st.bottom = up ? `${(innerHeight - f.top + 5).toFixed(1)}px` : "auto";
      st.transformOrigin = `24px ${up ? "100%" : "0"}`;
      // (Its button scrolled out of sight: it goes with it.)
      st.visibility = f.bottom < top || f.top > bottom ? "hidden" : "";
    };
    const again = () => (frame ||= requestAnimationFrame(put));
    put();
    addEventListener("scroll", again, true);
    addEventListener("resize", again);
    const moves = new ResizeObserver(again);
    moves.observe(by);
    return {
      destroy() {
        cancelAnimationFrame(frame);
        removeEventListener("scroll", again, true);
        removeEventListener("resize", again);
        moves.disconnect();
      },
    };
  }

  // ---- Keys, and closing ----
  // (One Esc asked from elsewhere takes its layer: each page has its own.)
  $effect(() => {
    void col;
    return pushLayer(() => untrack(() => (col != null ? back() : onClose(true))));
  });
  $effect(() => {
    untrack(() => firstOf()?.focus({ preventScroll: true }));
    const away = (e: PointerEvent) => !el?.contains(e.target as Node) && !by.contains(e.target as Node) && onClose(false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  });
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    const page = el?.querySelector<HTMLElement>(".page:not([inert])");
    const on = document.activeElement as HTMLElement | null;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    if (!plain) return;
    if (e.key === "Escape") {
      e.preventDefault();
      return col != null ? back() : onClose(true);
    }
    // (Round in it: gone on to what is under it, the card would stay open with its keys elsewhere.)
    if (e.key === "Tab") {
      const all = page ? tabbables(page) : [];
      const to = tabTarget(all.length, all.indexOf(on!), e.shiftKey);
      if (to == null) return;
      e.preventDefault();
      return all[to].focus();
    }
    const field = on instanceof HTMLInputElement ? on : null;
    if (field && e.key === "Enter") {
      e.preventDefault();
      return enter();
    }
    if (field && sort === "date" && ["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(e.key)) {
      e.preventDefault();
      if (e.key.startsWith("Page")) return months(e.key === "PageDown" ? 1 : -1);
      const f = focus;
      day = new Date(f.getFullYear(), f.getMonth(), f.getDate() + (e.key === "ArrowDown" ? 7 : -7), 12);
      typed = typedDate(dateOf(day));
      return;
    }
    // (The ways, in a row: ← →, as any choice of one.)
    if (on?.matches(".way") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const all = [...on.parentElement!.querySelectorAll<HTMLElement>(".way")];
      return all[(all.indexOf(on) + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length].focus();
    }
    if (e.key === "Delete" && on?.dataset.filter) {
      e.preventDefault();
      return takeOff(Number(on.dataset.filter), true);
    }
    const lines = [...(page?.querySelectorAll<HTMLElement>(".line, .opt") ?? [])];
    const i = lines.indexOf(on!);
    if (!field && lines.length && ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const to = e.key === "Home" ? 0 : e.key === "End" ? lines.length - 1 : i < 0 ? (e.key === "ArrowDown" ? 0 : lines.length - 1) : (i + (e.key === "ArrowDown" ? 1 : lines.length - 1)) % lines.length;
      return lines[to].focus();
    }
    if (!field && e.key.length === 1 && e.key !== " ") {
      const k = e.key.toLocaleLowerCase();
      const next = [...lines.slice(i + 1), ...lines.slice(0, i + 1)].find((b) => b.textContent?.trim().toLocaleLowerCase().startsWith(k));
      if (next) (e.preventDefault(), next.focus());
    }
  }
  function takeOff(i: number, byKey: boolean) {
    set({ where: list.where.filter((_, j) => j !== i) });
    if (byKey) void tick().then(() => firstOf()?.focus({ preventScroll: true }));
  }
</script>

{#snippet looks(p: FilterPick)}
  {#if p.look}<ThingSign look={p.look} /><span class="says">{p.name}</span>
  {:else if p.choice !== undefined}<span class="dc-choice" data-colour={p.choice}>{p.name}</span>
  {:else}<span class="says">{p.name}</span>{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (its keys, from anywhere in it) -->
<div class="filter-card" role="dialog" tabindex="-1" aria-label={t("Filters")} bind:this={el} use:placed transition:pop={{ duration: 160 }} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <div class="room" use:easeHeight={{ grow: 260, shrink: 220 }}>
    <div class="pages">
      {#key col}
        <div class="page" in:stepIn={{ dir }} out:stepOut={{ dir }} onoutrostart={(e) => (e.currentTarget.inert = true)}>
          {#if col == null}
            {#if there.length}
              <div class="some" role="group" aria-label={t("Filters")}>
                {#each there as { f, i } (`${f.col} ${f.is} ${f.to} ${i}`)}
                  {@const says = filterWords(f, data)}
                  <div class="one" out:fold={{ duration: 200 }}>
                    <button class="line" data-filter={i} onclick={() => ask(f.col, i)}><span class="says">{says}</span></button>
                    <button class="x" tabindex="-1" aria-label={t("Take this filter off: {filter}", { filter: says })} onclick={(e) => takeOff(i, e.detail === 0)}><Icon name="close" size={13} stroke={2.1} /></button>
                  </div>
                {/each}
              </div>
              <hr />
            {/if}
            <p class="lf-head">{t("Only where…")}</p>
            <div class="scroll">
              {#each columns as c (c)}
                <button class="line" data-col={c} onclick={() => ask(c)}><span class="says">{columnName(data, c)}</span><Icon name="chev-right" size={13} stroke={2} /></button>
              {/each}
            </div>
            <hr />
            <button class="line" role="switch" aria-checked={list.archived} onclick={() => set({ archived: !list.archived })}><span class="dc-tick" class:on={list.archived} aria-hidden="true"></span><span class="says">{t("Show what’s in the Archive")}</span></button>
          {:else}
            <div class="top">
              <button class="back" aria-label={t("Back to all the filters")} data-tip={t("Back to all the filters")} onclick={back}><Icon name="chev-left" size={14} stroke={2.2} /></button>
              <span class="of">{columnName(data, col)}</span>
            </div>
            <div class="ways" role="radiogroup" aria-label={t("How to compare")}>
              {#each ways as w (w)}
                <button class="way" role="radio" aria-checked={is === w && (!aloneIs(w) || now?.is === w)} tabindex={is === w ? 0 : -1} onclick={() => (way(w), aloneIs(w) || firstIn())}>{wayWords(w, sort!)}</button>
              {/each}
            </div>
            {#if picks}
              <div class="scroll" role="listbox" aria-label={columnName(data, col)}>
                {#each picks as p (p.to ?? `board ${p.board}`)}
                  {@const on = now != null && now.to === p.to}
                  <button class="opt" role="option" aria-selected={on} onclick={() => pick(p)}>{@render looks(p)}{#if on}<span class="now"><Icon name="check" size={14} stroke={2.2} /></span>{/if}</button>
                {:else}<p class="hint">{t("Nothing to choose from yet.")}</p>{/each}
              </div>
            {:else if sort && sort !== "tick"}
              <div class="field" class:dated={sort === "date"}>
                <input
                  bind:value={typed}
                  class:wrong={!!wrong}
                  type="text"
                  inputmode={sort === "number" || sort === "share" ? "decimal" : undefined}
                  maxlength="200"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder={sort === "words" ? t("Words to look for") : sort === "date" ? t("A day, like “22 Nov”") : sort === "share" ? t("A share, like 50") : t("A number")}
                  aria-label={`${columnName(data, col)} ${wayWords(is, sort)}`}
                  aria-invalid={!!wrong}
                  aria-describedby={wrong ? `${uid}-why` : undefined}
                  oninput={() => ((wrong = ""), (day = null))}
                />
                {#if sort === "date"}<button class="today" aria-pressed={now?.to === "today"} onclick={() => done({ col: col!, is, to: "today" })}>{t("Today")}</button>{/if}
                <button class="ok" disabled={!typed.trim()} aria-label={t("Filter")} data-tip={t("Filter")} data-tip-keys="Enter" onclick={enter}><Icon name="check" size={15} stroke={2.2} /></button>
              </div>
              {#if wrong}<p class="why" id="{uid}-why" role="alert" transition:fold={{ duration: 180 }}>{wrong}</p>{/if}
              {#if sort === "date"}
                <!-- svelte-ignore a11y_no_static_element_interactions (a press in it leaves the keyboard in the field) -->
                <div class="month" lang={i18n.lang} onpointerdown={(e) => e.preventDefault()} onmousedown={(e) => e.preventDefault()}>
                  <CellDays id="{uid}-days" picked={typedDay} {focus} at={day != null} empty={false} onPick={(d) => d && done({ col: col!, is, to: d })} onGo={months} />
                </div>
              {/if}
            {/if}
          {/if}
        </div>
      {/key}
    </div>
  </div>
</div>

<style>
  .filter-card {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    width: 272px;
    max-width: calc(100vw - 16px);
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
    color: var(--ink);
    font: 400 var(--t-md) / 1.4 var(--sans);
    text-align: left;
    white-space: normal;
    overflow: hidden;
    outline: 0;
  }
  .filter-card:popover-open {
    max-height: var(--room);
  }
  .pages {
    position: relative;
    display: grid;
    overflow: clip;
  }
  .page {
    grid-area: 1 / 1;
    align-self: start;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    min-width: 0;
    max-height: var(--room);
    padding: 6px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  .scroll {
    flex: 0 1 auto;
    display: flex;
    flex-direction: column;
    min-height: 34px;
    max-height: 272px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  .some {
    flex: none;
    max-height: 140px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  hr {
    flex: none;
    height: 1px;
    margin: 6px -6px;
    border: 0;
    background: var(--line);
  }
  /* (Its own name: a page's narrow rules reach every `.head` in its sheet.) */
  .lf-head {
    flex: none;
    margin: 0;
    padding: 4px 12px 5px;
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    line-height: 20px;
    color: var(--muted);
  }
  .line,
  .opt {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    width: 100%;
    height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  :is(.line, .opt):is(:hover, :focus-visible) {
    background: var(--hover);
  }
  :is(.line, .opt):focus-visible {
    outline-offset: -2px;
  }
  .line > :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .says {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .opt :global(.sign) {
    margin-right: -2px;
  }
  .now {
    flex: none;
    display: grid;
    margin-left: auto;
    color: var(--accent);
  }
  .one {
    position: relative;
  }
  .one .line {
    padding-right: 40px;
  }
  .x {
    position: absolute;
    top: 4px;
    right: 6px;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .x:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .top {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 32px;
    padding: 0 8px 0 2px;
  }
  .back {
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    cursor: pointer;
  }
  .back:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .of {
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ways {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 4px 6px 8px;
  }
  .way {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: transparent;
    color: var(--soft);
    font: 500 var(--t-sm) / 1 var(--sans);
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.14s, color 0.14s, border-color 0.14s;
  }
  .way:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .way[aria-checked="true"] {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--card);
  }
  .field {
    flex: none;
    position: relative;
    padding: 0 6px 6px;
  }
  input {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: 34px;
    margin: 0;
    padding: 0 38px 0 9px;
    border: 1.5px solid var(--focus-ring);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    outline: 0;
  }
  input::placeholder {
    color: var(--muted);
  }
  input.wrong {
    border-color: var(--late-ink);
  }
  .ok {
    position: absolute;
    top: 4px;
    right: 10px;
    display: grid;
    place-items: center;
    width: 28px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: var(--ink);
    color: var(--card);
    cursor: pointer;
    transition: opacity 0.16s, background-color 0.16s;
  }
  .ok:disabled {
    background: transparent;
    color: var(--muted);
    opacity: 0.5;
    cursor: default;
  }
  .dated {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px;
  }
  .dated .ok {
    position: static;
    grid-area: 1 / 1;
    justify-self: end;
    margin: 4px 4px 0 0;
  }
  .dated input {
    grid-area: 1 / 1;
  }
  .today {
    height: 34px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: 500 var(--t-md) / 1 var(--sans);
    cursor: pointer;
  }
  .today:hover {
    background: var(--hover);
  }
  .today[aria-pressed="true"] {
    border-color: var(--ink);
  }
  .why {
    flex: none;
    margin: 0;
    padding: 0 8px 8px;
    font-size: var(--t-sm);
    color: var(--late-ink);
  }
  .hint {
    margin: 6px 12px 10px;
    color: var(--muted);
  }
  .month {
    flex: none;
    padding: 4px 6px 6px;
  }
  @media (prefers-reduced-motion: reduce) {
    .way,
    .ok {
      transition: none;
    }
  }
</style>
