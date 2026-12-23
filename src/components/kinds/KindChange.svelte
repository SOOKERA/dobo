<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Change…": a kind's name and symbol, its details (their order, then each on a page of its own: FieldChange),
  // "This is something else…" for the thing it was asked from, and "Remove “Book”…", which says first how many
  // have it. Each change is kept as it is made, one Undo step each (lib/kinds.svelte.ts).
  import { tick, untrack } from "svelte";
  import { flip } from "svelte/animate";
  import FieldChange from "./FieldChange.svelte";
  import Icon from "../Icon.svelte";
  import { atWord } from "../../lib/atWord";
  import { composing } from "../../lib/compose";
  import { t } from "../../lib/i18n.svelte";
  import { boardWanted, changeKind, fieldById, fieldsOf, goneFields, moveField, putBackField, takeOutKind, thingsOf, wantBoard } from "../../lib/kinds.svelte";
  import { backTo, kindsUi, type ChangeAsk } from "../../lib/kindsUi.svelte";
  import { typeWord } from "../../lib/kindWords.svelte";
  import { pushLayer } from "../../lib/layers";
  import { easeHeight, fold, pop, pushIn, pushOut, reduced } from "../../lib/motion";
  import { store } from "../../lib/store.svelte";
  import { SYMBOLS } from "../../lib/symbols";

  let { ask }: { ask: ChangeAsk } = $props();
  const motion = { y: -4, duration: 180 };

  let kind = $derived(store.kindById(ask.kind));
  let fields = $derived(fieldsOf(ask.kind));
  /** Taken out less than 30 days ago: they can be put back. */
  let gone = $derived(goneFields(ask.kind));
  let name = $state(untrack(() => store.kindById(ask.kind)?.name ?? ""));
  /** The detail's page it shows (null: the kind's own). */
  let on = $state<string | null>(untrack(() => ask.field ?? null));
  /** Which way the pages turn (read as they do). */
  const turn = { back: false };
  let asking = $state(false);
  let many = $derived(thingsOf(ask.kind, true).length);
  /** Its board went: what brings it back. */
  let wanted = $derived(boardWanted(ask.kind));

  let el = $state<HTMLElement>();
  let was: HTMLElement | null = null;
  const close = () => {
    if (kindsUi.change !== ask) return;
    // (What is being typed in a field of it is kept as the field is left.)
    (document.activeElement as HTMLElement | null)?.blur?.();
    kindsUi.change = null;
    // (A calculation it was gone back from, by "‹", is left with it.)
    kindsUi.begun.clear();
    backTo(was, ask.at);
  };
  $effect(() => {
    if (!kind || kind.gone_at != null) close();
  });
  async function go(to: string | null) {
    const from = on;
    turn.back = to == null;
    on = to;
    await tick();
    if (to === "new") return;
    // (Back on the line it came from.)
    const at = to == null ? (el?.querySelector<HTMLElement>(`[data-field="${from}"]`) ?? el?.querySelector<HTMLElement>(".add")) : el?.querySelector<HTMLElement>(".back");
    at?.focus({ preventScroll: true });
  }
  const up = () => (on != null ? void go(null) : close());
  $effect(() => pushLayer(close, { back: up }));
  $effect(() => {
    was = document.activeElement as HTMLElement | null;
    const away = (e: PointerEvent) => !el?.contains(e.target as Node) && close();
    const later = setTimeout(() => addEventListener("pointerdown", away, true));
    requestAnimationFrame(() => kindsUi.change === ask && !el?.contains(document.activeElement) && el?.focus({ preventScroll: true }));
    return () => {
      clearTimeout(later);
      removeEventListener("pointerdown", away, true);
    };
  });

  function rename() {
    const n = name.trim();
    if (!kind || n === kind.name) return;
    if (!n) return void (name = kind.name);
    void changeKind(kind.id, { name: n }).then((ok) => ok || (name = kind?.name ?? n));
  }

  // ---- Their order: the handle, held and moved, or ↑ ↓ on it ----
  const ROW = 34;
  let held = $state.raw<{ id: string; from: number; at: number; y: number } | null>(null);
  let order = $derived.by(() => {
    const f = held && fields.find((x) => x.id === held!.id);
    if (!held || !f) return fields;
    const rest = fields.filter((x) => x !== f);
    return [...rest.slice(0, held.at), f, ...rest.slice(held.at)];
  });
  function hold(e: PointerEvent, id: string) {
    if (e.button !== 0) return;
    const grip = e.currentTarget as HTMLElement;
    const from = fields.findIndex((f) => f.id === id);
    const y0 = e.clientY;
    grip.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const y = m.clientY - y0;
      if (held || Math.abs(y) > 3) held = { id, from, y, at: Math.max(0, Math.min(fields.length - 1, from + Math.round(y / ROW))) };
    };
    const end = (m: PointerEvent) => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", end);
      grip.removeEventListener("pointercancel", end);
      const to = held;
      if (m.type !== "pointerup" || !to || to.at === to.from) return void (held = null);
      held = { ...to, y: (to.at - to.from) * ROW };
      void moveField(id, to.at).finally(() => (held = null));
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
  }
  async function shift(e: KeyboardEvent, id: string) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    const to = fields.findIndex((f) => f.id === id) + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= fields.length) return;
    await moveField(id, to);
    await tick();
    el?.querySelector<HTMLElement>(`[data-grip="${id}"]`)?.focus({ preventScroll: true });
  }
  function calc(field: string | null, called: string) {
    kindsUi.calc = { kind: ask.kind, field, name: called, at: ask.at, row: (ask.of && store.thingOf(ask.of)?.address) || undefined };
    kindsUi.change = null;
  }
</script>

{#snippet grip()}
  <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">{#each [2.5, 7, 11.5] as y (y)}<circle cx="2.5" cy={y} r="1.2" /><circle cx="7.5" cy={y} r="1.2" />{/each}</svg>
{/snippet}

{#if kind}
  {@const is = kind}
  <div class="kind-change" role="dialog" tabindex="-1" aria-label={t("Change “{name}”", { name: is.name })} bind:this={el} use:atWord={{ at: ask.at, motion }} transition:pop|global={motion}>
    <div use:easeHeight={{ grow: 240, shrink: 220 }}>
      <div class="pages">
        {#if on == null}
          <div class="page" in:pushIn={turn} out:pushOut={turn}>
            <input class="name" bind:value={name} maxlength="80" autocomplete="off" spellcheck="false" aria-label={t("Name")} onblur={rename} onkeydown={(e) => !composing(e) && e.key === "Enter" && (e.preventDefault(), rename())} />
            <div class="symbols" role="radiogroup" aria-label={t("Symbol")}>
              {#each SYMBOLS as s (s)}<button role="radio" aria-checked={is.symbol === s} aria-label={t(`${s} (symbol)`)} class:on={is.symbol === s} onclick={() => is.symbol !== s && void changeKind(is.id, { symbol: s })}><Icon name={s} size={17} stroke={1.8} /></button>{/each}
            </div>
            <hr />
            <div role="list" aria-label={t("Details")}>
              {#each order as f (f.id)}
                <div class="row" class:held={held?.id === f.id} role="listitem" style:--y={held?.id === f.id ? `${held.y - (held.at - held.from) * ROW}px` : null} animate:flip={{ duration: held?.id === f.id || reduced() ? 0 : 180 }} transition:fold={{ y: 0 }}>
                  <button class="grip" data-grip={f.id} aria-label={t("Move “{name}”: the up and down arrows", { name: f.name })} onpointerdown={(e) => hold(e, f.id)} onkeydown={(e) => void shift(e, f.id)}>{@render grip()}</button>
                  <button class="to" data-field={f.id} onclick={() => void go(f.id)}><span class="what">{f.name}</span><span class="type">{t(typeWord(f.type))}</span><Icon name="chev-right" size={13} stroke={2} /></button>
                </div>
              {/each}
            </div>
            <button class="line add" onclick={() => void go("new")}><Icon name="plus" size={15} stroke={1.8} />{t("Add a detail")}</button>
            {#each gone as f (f.id)}
              <button class="line quiet" transition:fold={{ y: 0 }} onclick={() => void putBackField(f.id)}><Icon name="undo" size={14} stroke={1.8} /><span class="what">{t("Put “{name}” back", { name: f.name })}</span></button>
            {/each}
            <hr />
            {#if ask.of}{@const of = ask.of}<button class="line" onclick={() => ((kindsUi.change = null), kindsUi.askKind(of, ask.at))}>{t("This is something else…")}</button>{/if}
            {#if wanted}<button class="line" transition:fold={{ y: 0 }} onclick={() => (close(), void wantBoard(is.id))}>{wanted.back ? t("Put the board “{name}” back", { name: wanted.name }) : t("Make the board “{name}”", { name: wanted.name })}</button>{/if}
            {#if !asking}
              <button class="line danger" transition:fold={{ y: 0 }} onclick={() => (asking = true)}>{t("Remove “{name}”…", { name: is.name })}</button>
            {:else}
              <div class="ask" transition:fold={{ y: 0 }}>
                <p>{many ? t("{n} have it. Their writing stays, and their details wait 30 days.", { n: many }) : t("Nothing has it.")}</p>
                <div class="acts"><button onclick={() => (asking = false)}>{t("Keep")}</button><button class="strong" onclick={() => (close(), void takeOutKind(is.id))}>{t("Remove")}</button></div>
              </div>
            {/if}
          </div>
        {:else}
          {@const at = on}
          <div class="page" in:pushIn={turn} out:pushOut={turn}>
            <div class="top"><button class="back" aria-label={t("Back")} data-tip={t("Back")} onclick={() => void go(null)}><Icon name="chev-left" size={15} stroke={2.2} /></button><span>{at === "new" ? t("A new detail") : (fieldById(at)?.name ?? "")}</span></div>
            <!-- (Back, then another at once: this page comes back before it is gone, and starts anew.) -->
            {#key at}<FieldChange kind={is.id} field={at} called={at === "new" ? ask.name : undefined} onDone={() => void go(null)} onCalc={(n) => calc(at === "new" ? null : at, n)} />{/key}
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .kind-change {
    position: absolute;
    z-index: 61;
    box-sizing: border-box;
    width: 340px;
    max-width: calc(100% - 16px);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
    outline: 0;
  }
  .pages {
    display: grid;
    overflow: clip;
  }
  .page {
    grid-area: 1 / 1;
    align-self: start;
    box-sizing: border-box;
    min-width: 0;
    padding: 8px;
  }
  .name {
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: 600 17px var(--serif);
    outline: 0;
  }
  .name:focus {
    border-color: var(--focus-ring);
    box-shadow: inset 0 0 0 0.5px var(--focus-ring);
  }
  .symbols {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    margin-top: 8px;
  }
  .symbols button {
    display: grid;
    place-items: center;
    height: 27px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    cursor: pointer;
  }
  .symbols button:hover {
    background: var(--hover);
  }
  .symbols button.on {
    background: var(--ink);
    color: var(--card);
  }
  hr {
    height: 1px;
    margin: 8px -8px;
    border: 0;
    background: var(--line);
  }
  .row {
    position: relative;
    display: flex;
    height: 34px;
    border-radius: var(--r-md);
  }
  .row.held {
    z-index: 2;
    background: var(--card);
    box-shadow: var(--pop-shadow);
    translate: 0 var(--y);
  }
  .grip {
    flex: none;
    display: grid;
    place-items: center;
    width: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--box);
    cursor: grab;
    touch-action: none;
  }
  .grip:hover {
    color: var(--ink);
  }
  .held .grip {
    cursor: grabbing;
  }
  .to,
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  .to {
    flex: 1;
    min-width: 0;
    padding: 0 8px 0 6px;
  }
  /* (Every line's words where the details' names are, after the grips' column.) */
  .line {
    width: 100%;
    padding-left: 30px;
  }
  .to:hover,
  .line:hover {
    background: var(--hover);
  }
  :is(.to, .line, .grip, .back, .symbols button):focus-visible {
    outline-offset: -2px;
  }
  .what {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .type {
    flex: none;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .to :global(svg),
  .line :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .add {
    color: var(--soft);
  }
  /* (Their sign in the grips' column.) */
  .add,
  .quiet {
    gap: 6px;
    padding-left: 0;
  }
  .add > :global(svg),
  .quiet > :global(svg) {
    box-sizing: content-box;
    padding: 0 4.5px;
  }
  .quiet {
    color: var(--muted);
  }
  .danger {
    color: var(--late-ink);
  }
  .ask p {
    margin: 6px 10px 8px;
    font-size: var(--t-md);
    line-height: 1.5;
    color: var(--soft);
  }
  .acts {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 0 2px 2px;
  }
  .acts button {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
  }
  .acts .strong {
    border-color: transparent;
    background: var(--danger-fill);
    color: #fff;
  }
  .top {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) 28px;
    align-items: center;
    margin-bottom: 4px;
    font-size: var(--t-md);
    font-weight: 600;
    text-align: center;
  }
  .top span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .back {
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
  }
</style>
