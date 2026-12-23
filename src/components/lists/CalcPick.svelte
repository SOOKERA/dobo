<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  export interface PickOption {
    id: string;
    name: string;
    /** A few words more, quieter. */
    sub?: string;
    /** Chosen now. */
    on?: boolean;
  }
  export interface PickGroup {
    head?: string;
    options: readonly PickOption[];
  }
  /** A value typed rather than picked: what it is, or why it can't be. */
  export type TypedValue<T> = { ok: true; value: T } | { ok: false; why: string };
</script>

<script lang="ts" generics="T">
  // What a piece of a calculation's sentence can be (CalcMaker): a list under it, over everything, and for a
  // value a field to type one in, under the list. ↑ ↓ Home End, or the first letter of a line; Enter takes
  // it; a figure typed goes to the field by itself, and so do letters no line begins with; Esc, or a press elsewhere, leaves it as it was.
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { composing } from "../../lib/compose";
  import { t } from "../../lib/i18n.svelte";
  import { pushLayer } from "../../lib/layers";
  import { fold, pop } from "../../lib/motion";
  import { overField } from "../../lib/overField";

  let {
    by,
    label,
    groups,
    typed,
    onPick,
    onClose,
  }: {
    by: HTMLElement;
    label: string;
    groups: readonly PickGroup[];
    /** `words`: they can be a value too, so every letter typed is one of them. */
    typed?: { placeholder: string; start: string; words?: boolean; read: (words: string) => TypedValue<T>; use: (value: T) => void };
    onPick: (id: string) => void;
    /** `byKey`: the keyboard goes back to the piece it opened from. */
    onClose: (byKey: boolean) => void;
  } = $props();

  const uid = `cp${Math.random().toString(36).slice(2, 8)}`;
  let el = $state<HTMLElement>();
  let field = $state<HTMLInputElement>();
  let words = $state(untrack(() => typed?.start ?? ""));
  let wrong = $state("");
  let marks = $derived(groups.some((g) => g.options.some((o) => o.on)));
  /** The letters typed on the list a moment ago, and when. */
  let so = "";
  let soAt = 0;
  const items = () => [...(el?.querySelectorAll<HTMLElement>(".opt") ?? [])];

  $effect(() => pushLayer(() => untrack(() => onClose(true))));
  $effect(() => {
    untrack(() => (el?.querySelector<HTMLElement>('.opt[aria-checked="true"]') ?? (words ? field : null) ?? items()[0] ?? field)?.focus({ preventScroll: true }));
    el?.querySelector('.opt[aria-checked="true"]')?.scrollIntoView({ block: "nearest" });
    const away = (e: PointerEvent) => !el?.contains(e.target as Node) && !by.contains(e.target as Node) && onClose(false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  });
  function use() {
    if (!typed || !words.trim()) return;
    const r = typed.read(words.trim());
    if (r.ok) typed.use(r.value);
    else wrong = r.why;
  }
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    const on = document.activeElement as HTMLElement | null;
    const all = items();
    const i = all.indexOf(on!);
    if (e.key === "Escape") onClose(true);
    else if (on === field && e.key === "Enter") use();
    else if (on === field && e.key === "ArrowUp") all.at(-1)?.focus();
    else if (on === field && e.key === "ArrowDown") all[0]?.focus();
    else if (on === field) return;
    else if (e.key === "ArrowDown") (i === all.length - 1 && field ? field : all[(i + 1) % all.length])?.focus();
    else if (e.key === "ArrowUp") (i <= 0 && field ? field : all[(i + all.length - 1) % all.length])?.focus();
    else if (e.key === "Home") all[0]?.focus();
    else if (e.key === "End") all.at(-1)?.focus();
    else if (e.key === "Tab" && !field) onClose(true);
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // (A figure, or words where they can be a value, are being typed: the field takes them, this key with them.)
      if (field && (typed?.words || /[\d.,\-−]/.test(e.key))) return field.focus();
      so = e.timeStamp - soAt < 900 ? so + e.key : e.key;
      soAt = e.timeStamp;
      const begins = (k: string) => (b: HTMLElement) => b.textContent?.trim().toLocaleLowerCase().startsWith(k.toLocaleLowerCase());
      // (Several letters: the line that begins with them all; one again and again: the next that does.)
      const again = [...so].every((c) => c === so[0]);
      const found = again ? [...all.slice(i + 1), ...all.slice(0, i + 1)].find(begins(so[0])) : all.find(begins(so));
      if (found) found.focus();
      else if (field) (words = so), (wrong = ""), field.focus();
    } else return;
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (its keys, from anywhere in it) -->
<div class="calc-pick" role={typed ? "dialog" : "menu"} tabindex="-1" aria-label={label} bind:this={el} use:overField={{ by, fit: groups }} transition:pop={{ duration: 160 }} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <div class="scroll" role={typed ? "menu" : "presentation"} aria-label={typed ? label : undefined}>
    {#each groups as g, n (n)}
      <div role="group" aria-label={g.head}>
        {#if g.head}<p class="head" aria-hidden="true">{g.head}</p>{/if}
        {#each g.options as o (o.id)}
          <button class="opt" role="menuitemradio" aria-checked={!!o.on} tabindex="-1" onclick={() => onPick(o.id)} onpointermove={(e) => document.activeElement !== field && e.currentTarget !== document.activeElement && e.currentTarget.focus({ preventScroll: true })}>
            <span class="says" class:on={o.on}>{o.name}</span>
            {#if o.sub}<span class="sub">{o.sub}</span>{/if}
            {#if marks}<span class="mark">{#if o.on}<Icon name="check" size={14} stroke={2.2} />{/if}</span>{/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>
  {#if typed}
    <div class="field">
      <input bind:this={field} bind:value={words} class:wrong={!!wrong} maxlength="200" autocomplete="off" spellcheck="false" placeholder={typed.placeholder} aria-label={typed.placeholder} aria-invalid={!!wrong} aria-describedby={wrong ? `${uid}-why` : undefined} oninput={() => (wrong = "")} />
      <button class="ok" disabled={!words.trim()} aria-label={t("Use it")} onclick={use}><Icon name="check" size={15} stroke={2.2} /></button>
    </div>
    {#if wrong}<p class="why" id="{uid}-why" role="alert" transition:fold={{ duration: 180 }}>{wrong}</p>{/if}
  {/if}
</div>

<style>
  .calc-pick {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    width: max-content;
    min-width: 176px;
    max-width: 300px;
    margin: 0;
    padding: 6px;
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
  .calc-pick:popover-open {
    display: flex;
    flex-direction: column;
    max-height: min(508px, var(--room));
  }
  .scroll {
    flex: 0 1 auto;
    min-height: 34px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  [role="group"] + [role="group"] {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .head {
    margin: 0;
    padding: 4px 12px 5px;
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    line-height: 20px;
    color: var(--muted);
  }
  .opt {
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
  .opt:focus {
    background: var(--hover);
    outline: 0;
  }
  .opt:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }
  .says {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says.on {
    font-weight: 600;
  }
  .sub {
    flex: 1 0 auto;
    color: var(--muted);
    font-size: var(--t-sm);
    white-space: nowrap;
  }
  .mark {
    flex: none;
    display: grid;
    width: 14px;
    margin-left: auto;
    color: var(--accent);
  }
  .field {
    flex: none;
    position: relative;
    margin: 6px -6px 0;
    padding: 8px 8px 2px;
    border-top: 1px solid var(--line);
  }
  input {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-width: 210px;
    height: 34px;
    margin: 0;
    padding: 0 38px 0 9px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    outline: 0;
  }
  input:focus {
    border-color: var(--focus-ring);
    box-shadow: inset 0 0 0 0.5px var(--focus-ring);
  }
  input::placeholder {
    color: var(--muted);
  }
  input.wrong {
    border-color: var(--late-ink);
    box-shadow: none;
  }
  .ok {
    position: absolute;
    top: 12px;
    right: 12px;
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
    transition: opacity 0.16s;
  }
  .ok:disabled {
    opacity: 0;
    pointer-events: none;
  }
  .why {
    flex: none;
    max-width: 260px;
    margin: 0;
    padding: 6px 4px 2px;
    color: var(--late-ink);
    font-size: var(--t-sm);
  }
  @media (prefers-reduced-motion: reduce) {
    .ok {
      transition: none;
    }
  }
</style>
