<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Only where…" in a calculation (CalcMaker), and "if…": which things count, chosen as a list's filters are
  // (FilterCard), one condition in all. First what there is to ask about, a tick answered at once ("Paid is
  // ticked"); anything else then says how it is asked and what with. ‹ or Esc goes back to the first page.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { notNumber, readDate, readNumber, typedDate, typedNumber } from "../../lib/cells";
  import { asksOf, isDay, sortIn, type Cond, type CondIs, type Details, type Part } from "../../lib/calcSay";
  import { condWords, nameOf } from "../../lib/calcWords";
  import { composing } from "../../lib/compose";
  import { t } from "../../lib/i18n.svelte";
  import { pushLayer } from "../../lib/layers";
  import { easeHeight, fold, pop, stepIn, stepOut } from "../../lib/motion";
  import { overField } from "../../lib/overField";
  import { store } from "../../lib/store.svelte";
  import { vaultWords } from "../../lib/vaultWords";
  import { wayWords } from "./filterWords";

  let {
    by,
    label,
    d,
    kind,
    self,
    now,
    none,
    onPick,
    onClose,
  }: {
    by: HTMLElement;
    label: string;
    d: Details;
    /** What is asked about: a thing of that kind. */
    kind: string | null;
    self: string | null;
    now: Cond | null;
    /** It can be done without: all of them count. */
    none: boolean;
    onPick: (c: Cond | null) => void;
    onClose: (byKey: boolean) => void;
  } = $props();

  type Asked = Exclude<CondIs, "ticked" | "unticked">;
  const WAYS: Readonly<Record<"number" | "date" | "text", readonly Asked[]>> = { number: ["after", "before", "is", "empty", "filled"], date: ["before", "after", "is", "empty", "filled"], text: ["is", "not", "empty", "filled"] };
  /** One typed another way ("at most") is there too, for as long as it is the one. */
  const waysOf = (s: "number" | "date" | "text", now: CondIs | undefined): readonly Asked[] => {
    const ways = WAYS[s];
    const typed = now && !(ways as readonly CondIs[]).includes(now) && now !== "ticked" && now !== "unticked" ? now : null;
    return typed ? [typed, ...ways] : ways;
  };
  const alone = (is: CondIs) => is === "empty" || is === "filled";
  const uid = `cw${Math.random().toString(36).slice(2, 8)}`;
  let el = $state<HTMLElement>();
  let cols = $derived(asksOf(d, kind, self));

  let col = $state<string | null>(null);
  let is = $state<Asked>("is");
  let typed = $state("");
  let wrong = $state("");
  let dir = $state(1);
  let sort = $derived(col == null ? null : (sortIn(d, col) as "number" | "date" | "text"));
  let choices = $derived(col == null ? undefined : d.field(col)?.type === "choice" ? (d.field(col)!.options.choices ?? []) : undefined);
  let was = $derived(now && now.col === col ? now : null);

  const page = () => el?.querySelector<HTMLElement>(".page:not([inert])");
  const lines = () => [...(page()?.querySelectorAll<HTMLElement>(".line") ?? [])];
  function ask(c: string) {
    const s = sortIn(d, c) as "number" | "date" | "text";
    const before = now?.col === c ? now : null;
    is = before && (waysOf(s, before.is) as readonly CondIs[]).includes(before.is) ? (before.is as Asked) : WAYS[s][0];
    const to = before?.to;
    typed = !to ? "" : "n" in to ? typedNumber(to.n) : "t" in to ? (isDay(to.t) ? typedDate(to.t) : to.t) : "";
    wrong = "";
    dir = 1;
    col = c;
    void tick().then(firstIn);
  }
  function back() {
    const from = col;
    dir = -1;
    col = null;
    void tick().then(() => (page()?.querySelector<HTMLElement>(`[data-col="${CSS.escape(from ?? "")}"]`) ?? lines()[0])?.focus({ preventScroll: true }));
  }
  /** The keyboard where the answer goes. */
  const firstIn = () => (page()?.querySelector<HTMLElement>("input") ?? page()?.querySelector<HTMLElement>('.line[aria-checked="true"]') ?? lines()[0] ?? page()?.querySelector<HTMLElement>('.way[aria-checked="true"]'))?.focus({ preventScroll: true });
  function way(w: Asked) {
    is = w;
    wrong = "";
    if (alone(w)) onPick({ col: col!, is: w });
    else firstIn();
  }
  const done = (to: Part) => onPick({ col: col!, is, to });
  function enter() {
    const s = typed.trim();
    if (!s) return;
    if (sort === "text") return done({ t: s });
    if (sort === "date") {
      const day = readDate(s, store.now);
      if (day) return done({ t: day });
      wrong = vaultWords({ why: "type", names: ["date"] });
      return;
    }
    const unit = d.field(col!)?.options.unit;
    const n = readNumber(s, unit);
    if (n != null) return done({ n });
    // (Too many figures says so, as in a cell.)
    wrong = vaultWords(notNumber(s, unit));
  }

  // (One Esc asked from elsewhere takes its layer: each page has its own.)
  $effect(() => {
    void col;
    return pushLayer(() => untrack(() => (col != null ? back() : onClose(true))));
  });
  $effect(() => {
    untrack(() => (el?.querySelector<HTMLElement>('.line[aria-checked="true"]') ?? lines()[0])?.focus({ preventScroll: true }));
    const away = (e: PointerEvent) => !el?.contains(e.target as Node) && !by.contains(e.target as Node) && onClose(false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  });
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    const on = document.activeElement as HTMLElement | null;
    const field = on instanceof HTMLInputElement;
    const all = lines();
    const i = all.indexOf(on!);
    if (e.key === "Escape") col != null ? back() : onClose(true);
    else if (field && e.key === "Enter") enter();
    else if (e.key === "Tab" && col == null) onClose(true);
    else if (on?.matches(".way") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const ways = [...on.parentElement!.querySelectorAll<HTMLElement>(".way")];
      ways[(ways.indexOf(on) + (e.key === "ArrowRight" ? 1 : ways.length - 1)) % ways.length].focus();
    } else if (field || !all.length) return;
    else if (e.key === "ArrowDown") all[(i + 1) % all.length].focus();
    else if (e.key === "ArrowUp") all[(Math.max(i, 0) + all.length - 1) % all.length].focus();
    else if (e.key === "Home") all[0].focus();
    else if (e.key === "End") all.at(-1)!.focus();
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const k = e.key.toLocaleLowerCase();
      [...all.slice(i + 1), ...all.slice(0, i + 1)].find((b) => b.textContent?.trim().toLocaleLowerCase().startsWith(k))?.focus();
    } else return;
    e.preventDefault();
  }
  const hover = (e: PointerEvent & { currentTarget: HTMLElement }) => e.currentTarget !== document.activeElement && !(document.activeElement instanceof HTMLInputElement) && e.currentTarget.focus({ preventScroll: true });
</script>

{#snippet line(words: string, on: boolean, take: () => void)}
  <button class="line" role="menuitemradio" aria-checked={on} tabindex="-1" onclick={take} onpointermove={hover}><span class="says" class:on>{words}</span>{#if on}<span class="now"><Icon name="check" size={14} stroke={2.2} /></span>{/if}</button>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (its keys, from anywhere in it) -->
<div class="calc-where" role="dialog" tabindex="-1" aria-label={label} bind:this={el} use:overField={{ by, fit: col }} transition:pop={{ duration: 160 }} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <div use:easeHeight={{ grow: 240, shrink: 220 }}>
    <div class="pages">
      {#key col}
        <div class="page" in:stepIn={{ dir }} out:stepOut={{ dir }} onoutrostart={(e) => (e.currentTarget.inert = true)}>
          {#if col == null}
            <div class="scroll" role="menu" aria-label={label}>
              {#if none && now}{@render line(t("Every one of them"), false, () => onPick(null))}<hr />{/if}
              {#each cols as c (c)}
                {#if sortIn(d, c) === "tick"}
                  {#each ["ticked", "unticked"] as const as w (w)}{@render line(condWords({ col: c, is: w }, d), now?.col === c && now.is === w, () => onPick({ col: c, is: w }))}{/each}
                {:else}
                  {@const on = now?.col === c}
                  <button class="line" role="menuitem" aria-haspopup="true" tabindex="-1" data-col={c} onclick={() => ask(c)} onpointermove={hover}><span class="says" class:on>{on ? condWords(now!, d) : nameOf(d, c)}</span><span class="go"><Icon name="chev-right" size={13} stroke={2} /></span></button>
                {/if}
              {/each}
            </div>
          {:else}
            <div class="top">
              <button class="back" aria-label={t("Back")} onclick={back}><Icon name="chev-left" size={14} stroke={2.2} /></button>
              <span class="of">{nameOf(d, col)}</span>
            </div>
            <div class="ways" role="radiogroup" aria-label={t("How to compare")}>
              {#each waysOf(sort!, was?.is) as w (w)}
                <button class="way" role="radio" aria-checked={is === w && (!alone(w) || was?.is === w)} tabindex={is === w ? 0 : -1} onclick={() => way(w)}>{wayWords(w, sort === "text" ? "words" : sort!)}</button>
              {/each}
            </div>
            {#if choices}
              <div class="scroll" role="menu" aria-label={nameOf(d, col)}>
                {#each choices as c (c.id)}{@render line(c.name, !!was?.to && "t" in was.to && was.to.t === c.name, () => done({ t: c.name }))}{:else}<p class="hint">{t("Nothing to choose from yet.")}</p>{/each}
              </div>
            {:else}
              <div class="field" class:dated={sort === "date"}>
                <input
                  bind:value={typed}
                  class:wrong={!!wrong}
                  maxlength="200"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder={sort === "text" ? t("Words to look for") : sort === "date" ? t("A day, like “22 Nov”") : t("A number")}
                  aria-label={`${nameOf(d, col)} ${wayWords(is, sort === "text" ? "words" : sort!)}`}
                  aria-invalid={!!wrong}
                  aria-describedby={wrong ? `${uid}-why` : undefined}
                  oninput={() => (wrong = "")}
                />
                {#if typed.trim()}<button class="ok" aria-label={t("Use it")} onclick={enter}><Icon name="check" size={15} stroke={2.2} /></button>{/if}
                {#if sort === "date"}<button class="today" aria-pressed={!!was?.to && "today" in was.to} onclick={() => done({ today: true })}>{t("Today")}</button>{/if}
              </div>
              {#if wrong}<p class="why" id="{uid}-why" role="alert" transition:fold={{ duration: 180 }}>{wrong}</p>{/if}
            {/if}
          {/if}
        </div>
      {/key}
    </div>
  </div>
</div>

<style>
  .calc-where {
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
    overflow: hidden;
    outline: 0;
  }
  .calc-where:popover-open {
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
    max-height: min(346px, var(--room));
    padding: 6px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  .scroll {
    flex: 0 1 auto;
    min-height: 34px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  hr {
    height: 1px;
    margin: 6px;
    border: 0;
    background: var(--line);
  }
  .line {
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
  .line:focus {
    background: var(--hover);
    outline: 0;
  }
  .line:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }
  .says {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says.on {
    font-weight: 600;
  }
  .go,
  .now {
    flex: none;
    display: grid;
    color: var(--muted);
  }
  .now {
    color: var(--accent);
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
    transition:
      background-color 0.14s,
      color 0.14s,
      border-color 0.14s;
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
    display: grid;
    padding: 0 6px 6px;
  }
  .field.dated {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px;
  }
  input {
    grid-area: 1 / 1;
    box-sizing: border-box;
    width: 100%;
    height: 34px;
    margin: 0;
    padding: 0 38px 0 9px;
    border: 1px solid var(--focus-ring);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    outline: 0;
  }
  .dated input:placeholder-shown {
    padding-right: 9px;
  }
  input::placeholder {
    color: var(--muted);
    text-overflow: ellipsis;
  }
  input.wrong {
    border-color: var(--late-ink);
  }
  .ok {
    grid-area: 1 / 1;
    justify-self: end;
    display: grid;
    place-items: center;
    width: 28px;
    height: 26px;
    margin: 4px 4px 0 0;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: var(--ink);
    color: var(--card);
    cursor: pointer;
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
    margin: 0;
    padding: 0 8px 8px;
    color: var(--late-ink);
    font-size: var(--t-sm);
  }
  .hint {
    margin: 6px 12px 10px;
    color: var(--muted);
  }
  @media (prefers-reduced-motion: reduce) {
    .way {
      transition: none;
    }
  }
</style>
