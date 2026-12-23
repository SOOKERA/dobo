<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "+ Add" at the end of a note: a quiet row that becomes a field, Task · Idea under it
  // (AddField). Enter adds a task, Shift+Enter an idea (as in the entry line); a time, a repeat and
  // a "!" deadline are read as there. It stays open for the next line; Esc or a click away closes
  // it, and what was typed is kept (added), never lost. A click in the note's empty space opens it
  // too (`active`), and so does "Add" in the note's menu (`ask`). Ctrl+Enter adds the task and goes
  // on to its steps (lib/noteAdd.ts); while a step is written, "+ Add" says the key back to it.
  import { flushSync, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import AddField from "./AddField.svelte";
  import { arrive, fadeQuick, leave, quietly } from "../lib/motion";
  import { keysText, t } from "../lib/i18n.svelte";
  import { askSteps } from "../lib/rightclick.svelte";
  import { takeFocus } from "../lib/modal";
  import { Changing } from "../lib/changing.svelte";

  let {
    noteId,
    name,
    lined = false,
    tint = null,
    after = "tasks",
    active = $bindable(false),
    ask = 0,
    stepping = false,
    onShow = null,
  }: {
    noteId: number;
    /** The note's name as it shows (for screen readers). */
    name: string;
    lined?: boolean;
    /** The ideas' tint when the row follows them (it carries on to the card's bottom edge). */
    tint?: string | null;
    /** What the row follows, for its spacing ("writing": the head's first words, nothing else). */
    after?: "tasks" | "ideas" | "pictures" | "empty" | "writing";
    active?: boolean;
    /** Asked to open (its note's menu, "Add"): the keyboard comes to the field, even open already. */
    ask?: number;
    /** A step of one of its tasks is being written: Ctrl+Enter there comes here. */
    stepping?: boolean;
    /** Brings the field into view: the board scrolls, or a Wall's camera moves (NoteCard `show`). */
    onShow?: ((el: Element) => void) | null;
  } = $props();

  /** Closed by Esc: the keyboard goes back to "+ Add" (a click away leaves it where it went). */
  let byKey = $state(false);
  /** Each opening asks for the field: opened again while it was still fading away, the same field
   * comes back, with the keyboard and all its ways. */
  let openings = $state(0);
  $effect.pre(() => {
    if (active) untrack(() => openings++);
  });
  // (Its tint eases in and out as ideas come above it or go, never on a look change: smooth
  // round, S4.)
  const tinting = new Changing(() => !!tint);
</script>

<div class="add-row after-{after}" class:lined class:tinted={!!tint} class:changing={tinting.on} style:--add-tint={tint}>
  <span class="swap">
    {#if active}
      <AddField
        {noteId}
        {name}
        ask={ask + openings}
        {onShow}
        onClose={(k) => {
          byKey = k;
          active = false;
        }}
        onSteps={(id, text) => {
          byKey = false;
          // (In one go: the steps' field opens in the room this one leaves, and nothing below moves.)
          quietly(() => {
            active = false;
            askSteps(id, noteId, text);
            flushSync();
          });
        }}
      />
    {:else}
      <!-- (It comes back once the field has faded, never drawn over its words: the field fades
           in ~110 ms, its kinds' room closing on after it. Audit A L2. Closed as soon as it opened,
           the same button turns round rather than being made anew: the keyboard comes to it as its way
           in starts too.) -->
      <button class="add" use:takeFocus={byKey} onintrostart={(e) => byKey && takeFocus(e.currentTarget)} onfocus={() => (byKey = false)} in:arrive={{ delay: 100, duration: 200, y: 0 }} out:leave={{ duration: 110, y: 0 }} aria-label={t("Add a line to {name}", { name })} data-tip-key="Add a task or an idea here" onclick={() => (active = true)}
        ><span class="mark"><Icon name="plus" size={14} stroke={2} /></span><span>{t("Add")}</span>{#if stepping}<span class="key" aria-hidden="true" transition:fadeQuick={{ duration: 180 }}>{keysText("Ctrl+Enter")}</span>{/if}</button
      >
    {/if}
  </span>
</div>

<style>
  /* One row, like a task's: the "+" where the checkboxes are, the words where their text is. */
  .add-row {
    padding: 0 var(--s2) 6px;
    border-radius: 0 0 11px 11px;
    background-color: transparent;
  }
  /* (Its colours ease only as they mean something: the tint as ideas come or go, the words and
     their ground as it is pointed at. A look change, which changes them on every note at once,
     eases none. Smooth round, S4.) */
  .add-row.changing {
    transition: background-color 0.24s var(--ease-out);
  }
  /* After the ideas, the row carries their tint to the card's bottom edge. */
  .add-row.tinted {
    background-color: var(--add-tint);
  }
  .after-tasks,
  .after-empty {
    margin-top: -8px;
  }
  .after-pictures {
    margin-top: -4px;
  }
  .swap {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  /* (The button and the field (AddField) in one place, the one leaving under the one coming.) */
  .swap > :global(*) {
    grid-area: 1 / 1;
  }
  .mark {
    flex-shrink: 0;
    width: 16px;
    display: grid;
    place-items: center;
  }
  .add {
    height: 30px;
    padding: 0 10px 0 var(--s2);
    display: flex;
    align-items: center;
    gap: 10px;
    border-radius: var(--r-sm);
    /* (The whole row's width, as a task's line is, and down to the note's foot: no need to aim for
       its words. Owner, 2026-12-21.) */
    justify-self: stretch;
    position: relative;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: var(--t-md);
    cursor: text;
    /* Its colours ease in and out (the pointer or the keyboard leaving it too): one per note, so a
       look change easing them costs nothing to speak of. (Given only while pointed at, the ease
       went with the pointer: the colours snapped back. Breakage fix round, board L1.) */
    transition:
      opacity 0.15s,
      color 0.15s,
      background-color 0.15s;
  }
  /* (On the ideas' tint, and on antique paper, the quiet grey is too faint for its small key.) */
  .tinted .add,
  :global(.paper-antique) .add {
    color: var(--soft);
  }
  .key {
    font-size: var(--t-xs);
  }
  /* (The row's room under it takes a press too, to the card's bottom edge.) */
  .add::after {
    content: "";
    position: absolute;
    inset: 0 calc(-1 * var(--s2)) -6px;
  }
  .lined .add::after {
    bottom: -12px;
  }
  /* (The note's foot ("→ Delivery"), when one follows, keeps its own presses: drawn over that room,
     which it comes up into. Audit M1; no `:has()` on the board's notes.) */
  .add-row + :global(.next-foot) {
    position: relative;
  }
  .add:hover,
  .add:focus-visible {
    opacity: 1;
    color: var(--ink);
    background: var(--hover);
  }
  /* (Near the board's foot, it is scrolled clear of the note sizes' corner, never left under it;
     the field's own: AddField. App audit board M4.) */
  .add {
    scroll-margin-bottom: 64px;
  }
  /* On ruled and grid paper: one 24 px line, its words on the rule. */
  .lined {
    padding-bottom: 12px;
  }
  .lined.tinted {
    background-image: var(--lines);
  }
  .lined.after-tasks,
  .lined.after-empty,
  .lined.after-pictures {
    margin-top: 0;
  }
  .lined .add {
    height: 24px;
  }
</style>
