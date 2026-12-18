<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K2b-a: a line of the Calendar edited in place, as a task's words on the board
  // (ItemRow): its words in a field, the date or time found in them underlined and offered as
  // its time ("Remind?"; at once with Dates written in a note on Automatic); Enter keeps them
  // (and the offer), Esc first turns the offer down, then keeps them; a click outside keeps them
  // too. Words all gone: the line is deleted (Undo brings it back), as on the board.
  // `step`: a step added to it (its menu's "Add a step"), as under a task on the board: Enter
  // adds it and waits for the next one, Esc or a click outside adds what was typed and closes.
  // (Backspace at the start never makes it an idea here: an idea has no time, it would leave the
  // Calendar.)
  // (Pre-release fix round, calendar L2: today's time offered as its time alone, as the Calendar's
  // lines say it, and the offer onto a second line rather than cut: "Today 17:…" and
  // « Aujourd’h… » read on a Week's slip before, cut by their ellipsis, and the French one on a
  // wide board's Agenda card.)
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { findDate } from "../../lib/capture";
  import { composing } from "../../lib/compose";
  import { offeredTime } from "../../lib/lineOffer";
  import { fold } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Item } from "../../lib/types";

  let { item, mode = "text", onDone }: { item: Item; mode?: "text" | "step"; onDone: () => void } = $props();

  // ---- Its words ----
  // svelte-ignore state_referenced_locally (the words as they were when the edit began)
  let draft = $state(item.text);
  let ignored = $state<string | null>(null);
  let inputEl = $state<HTMLInputElement>();
  let mirrorEl = $state<HTMLSpanElement>();
  let found = $derived.by(() => {
    if (mode !== "text" || item.kind !== "task" || store.smartDates === "off") return null;
    const f = findDate(draft, store.now);
    if (!f) return null;
    const phrase = draft.slice(f.index, f.index + f.length);
    if (phrase === ignored) return null;
    if (item.due_at != null && Math.abs(item.due_at - f.due.getTime()) < 60_000) return null;
    return { ...f, phrase };
  });
  let auto = $derived(store.smartDates === "auto" && !!found?.certain);

  let ended = false;
  /** Kept (`withTime`: with the date found as its time); once. */
  async function end(withTime = auto) {
    if (ended) return;
    ended = true;
    const f = found;
    onDone();
    if (withTime && f) await store.editItem(item, draft, f.due.getTime());
    else if (draft.trim() !== item.text) await store.editItem(item, draft);
  }
  function key(e: KeyboardEvent) {
    // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      // (Enter takes the offered time too.)
      void end(!!found);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (found && !auto) ignored = found.phrase;
      else void end(false);
    }
  }
  function syncMirror() {
    if (mirrorEl && inputEl) mirrorEl.scrollLeft = inputEl.scrollLeft;
  }
  function focusSelect(el: HTMLInputElement) {
    el.focus({ preventScroll: true });
    el.select();
  }

  // ---- A step ----
  let stepDraft = $state("");
  async function addStep(keepOpen: boolean) {
    const s = stepDraft.trim();
    stepDraft = "";
    if (!keepOpen || !s) {
      if (ended) return;
      ended = true;
      onDone();
    }
    if (s) await store.addStep(item, s);
  }
  function stepKey(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void addStep(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      void addStep(false);
    }
  }
  function focusIn(el: HTMLInputElement) {
    el.focus({ preventScroll: true });
  }

  // (Gone while still open (its day left the page, its line moved): what was typed is kept.)
  $effect(() => () => {
    if (ended) return;
    if (mode === "text") void end(false);
    else void addStep(false);
  });
</script>

{#if mode === "text"}
  <span class="edit" data-line-edit>
    <span class="field">
      {#if found}
        <span class="mirror" bind:this={mirrorEl} aria-hidden="true">{draft.slice(0, found.index)}<mark>{found.phrase}</mark>{draft.slice(found.index + found.length)}</span>
      {/if}
      <input class="line-input" bind:this={inputEl} bind:value={draft} use:focusSelect aria-label={t("Edit")} onkeydown={key} oninput={syncMirror} onscroll={syncMirror} onkeyup={syncMirror} onblur={() => end()} />
    </span>
    {#if found}
      <button
        class="offer"
        class:auto
        transition:fold={{ y: -3, duration: 240 }}
        data-tip={auto ? t("Will remind you (Settings › Days and reminders)") : t("Add the reminder (Esc leaves it)")}
        data-tip-keys={auto ? null : "Enter"}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => end(true)}
      >
        <Icon name="clock" size={12} stroke={2.2} /><span class="say">{offeredTime(found.due, store.now)} · {auto ? t("reminds") : t("Remind?")}</span>
      </button>
    {/if}
  </span>
{:else}
  <span class="step" data-line-edit transition:fold={{ duration: 240 }}>
    <Icon name="step" size={13} />
    <input bind:value={stepDraft} use:focusIn placeholder={t("A step, then Enter")} aria-label={t("New step")} onkeydown={stepKey} onblur={() => addStep(false)} />
  </span>
{/if}

<style>
  .edit {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    flex: 1;
    min-width: 0;
    width: 100%;
  }
  .field {
    position: relative;
    display: flex;
    width: 100%;
    min-width: 0;
  }
  /* The board's own field: its words where the line's were, a hair of room round them, at their
     size (a Week's or a Month's slip writes smaller). (Its words exactly where the line's were:
     back by its padding and its border, 7 px. Calendar fix F3.) */
  .line-input {
    flex: 1;
    min-width: 0;
    height: calc(1em + 10px);
    margin: -2px 0 -2px -7px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: inherit;
    font-weight: inherit;
    color: var(--ink);
    outline: 0;
  }
  .mirror {
    position: absolute;
    left: -7px;
    right: 0;
    top: -2px;
    height: calc(1em + 10px);
    padding: 0 7px;
    overflow: hidden;
    white-space: pre;
    font: inherit;
    font-size: inherit;
    line-height: calc(1em + 10px);
    color: transparent;
    pointer-events: none;
    z-index: 1;
  }
  .mirror mark {
    background: transparent;
    color: transparent;
    text-decoration: underline dotted var(--late-ink);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  /* The time found in the words, offered under them (as on the board). */
  .offer {
    flex-shrink: 0;
    margin-top: 2px;
    padding: 3px 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-xs);
    font-weight: 600;
    display: inline-flex;
    align-items: flex-start;
    gap: 5px;
    white-space: normal;
    text-align: left;
    cursor: pointer;
    /* (In a narrow slip, never past the slip's edge (breakage fix round, calendar L3): onto a
       second line rather than cut, its time whole, its clock by the first line (pre-release fix
       round, L2). On one line as before: 3 + 16 + 3 = 22 px, its words and its clock centred.) */
    align-self: flex-start;
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
  }
  .offer > :global(svg) {
    flex-shrink: 0;
    margin-top: 2px;
  }
  .say {
    min-width: 0;
    line-height: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .offer.auto {
    background: var(--chip);
    color: var(--soft);
  }
  /* A step being added: under the line's words, as under a task on the board. */
  .step {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    margin-top: 4px;
    color: var(--muted);
    font-weight: 400;
  }
  .step input {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: var(--t-md);
    color: var(--ink);
    outline: 0;
  }
</style>
