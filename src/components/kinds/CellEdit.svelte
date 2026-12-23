<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A detail being written in, the same in a list's cell, on a page and on a card: the field a click, Enter
  // or a first letter opens, where the value is. What is typed is read by lib/cells.ts: a date shows its
  // month under it, a choice its list, a link its things (CellThings). Enter and Tab keep it, Esc leaves it
  // as it was, a click away keeps it; ↑ ↓ go through the days or the choices. What can't be read is said
  // by the field, which stays with it, and it is there again if the field goes away before it is put right.
  // A tick isn't written in: it is turned (`setCell`).
  // What is typed belongs to the cell the field was opened on, whatever is asked of it since: that cell is read
  // once (`mine`), and every word goes there or nowhere.
  import { onDestroy, untrack } from "svelte";
  import "./cells.css";
  import CellDays from "./CellDays.svelte";
  import CellPicks from "./CellPicks.svelte";
  import CellThings from "./CellThings.svelte";
  import { moveDay, noonOf } from "../../lib/calendar";
  import { choicesIn, dayAt, dateOf, readCell, readDate, typedCell, typedDate } from "../../lib/cells";
  import { keepTyped, makeChoice, picksFor, typedBefore, type Left, type PickLine } from "../../lib/cellWriting";
  import { composing } from "../../lib/compose";
  import { setCell } from "../../lib/kinds.svelte";
  import { holdKeys, taken } from "../../lib/holdKeys";
  import { fadeQuick, pop } from "../../lib/motion";
  import { keptAtFlush } from "../../lib/openFields";
  import { overField } from "../../lib/overField";
  import { store } from "../../lib/store.svelte";
  import { t } from "../../lib/i18n.svelte";
  import { vaultWords } from "../../lib/vaultWords";
  import type { Cell, Ref, ThingField } from "../../lib/types";

  let {
    of,
    field,
    cell,
    first = null,
    onLeave,
  }: {
    /** The thing whose detail it is. */
    of: Ref;
    field: ThingField;
    cell: Cell | null | undefined;
    /** What was typed to open it (it takes the place of what was there); null: opened to change it. */
    first?: string | null;
    /** It is done with, the value on its way: `value`, to show meanwhile (left out: as it was). */
    onLeave: (how: Left, value?: Cell | null) => void;
  } = $props();

  const id = $props.id();
  const type = untrack(() => field.type);
  const was = untrack(() => typedCell(field, cell));
  const mine = untrack(() => ({ of, field: field.id, leave: onLeave }));
  const before = typedBefore(mine.of, mine.field);
  let text = $state(untrack(() => first ?? before ?? was));
  /** Nothing typed yet. */
  let same = $derived(text === was);
  let wrong = $state<string | null>(null);
  /** Why, beside the field: until what is typed changes, or a press elsewhere. */
  let said = $state(false);
  let done = false;
  /** Its value, on its way to the notes. */
  let saving: Promise<unknown> | undefined;
  let root = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();

  // ---- A choice's list ----
  let picks = $derived(type === "choice" ? picksFor(field, cell, text, same) : { lines: [], at: 0 });
  /** Where ↑ ↓ or the pointer put it; null: where what is typed puts it. */
  let moved = $state<number | null>(null);
  let at = $derived(Math.min(moved ?? picks.at, picks.lines.length - 1));

  // ---- A date's month ----
  let typedDay = $derived(type === "date" ? readDate(text, store.now) : null);
  /** The day ↑ ↓ ← → are on (null: the keyboard is in the words). */
  let day = $state.raw<Date | null>(null);
  /** The month ‹ › went to. */
  let month = $state.raw<Date | null>(null);
  let focus = $derived(day ?? month ?? (typedDay ? dayAt(typedDay) : null) ?? noonOf(store.now));

  let opened = $derived((type === "date" || type === "choice") && !done);

  function end(how: Left, value?: Cell | null) {
    if (done) return;
    done = true;
    keepTyped(mine.of, mine.field, null);
    mine.leave(how, value);
  }
  /** Kept; refused by the notes (said by the store): what was typed is there the next time. */
  function keep(how: Left, value: number | string | null) {
    const words = text;
    saving = setCell(mine.of, mine.field, value).then((ok) => ok || keepTyped(mine.of, mine.field, words));
    end(how, value);
  }
  function leave(how: Left) {
    if (done) return;
    if (how === "esc") return end(how);
    if (how !== "away" && type === "choice" && picks.lines[at] && (!same || moved != null)) return take(picks.lines[at], how);
    if (how !== "away" && day) return keep(how, dateOf(day));
    if (same) return end(how);
    const r = readCell(field, text, store.now);
    if (r.ok) return keep(how, r.cell);
    // (Said already, and left by a press elsewhere: once is enough.)
    if (how !== "away" || wrong == null) said = true;
    wrong = vaultWords(r);
    if (how !== "away") input?.focus({ preventScroll: true });
  }
  function take(l: PickLine, how: Left = "enter") {
    if ("pick" in l) return l.pick.id === choicesIn(field, cell)[0]?.id ? end(how) : keep(how, l.pick.id);
    if ("empty" in l) return keep(how, null);
    const words = l.make;
    saving = makeChoice(mine.of, field, words).then((ok) => ok || keepTyped(mine.of, mine.field, words));
    // (Not one the detail has yet: shown once it is made.)
    end(how);
  }
  function pickDay(d: string | null) {
    if (d === (typeof cell === "string" ? cell : null)) end("enter");
    else keep("enter", d);
  }
  const typedNow = () => {
    wrong = null;
    said = false;
    moved = null;
    day = month = null;
  };

  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    if (e.key === "Enter") leave("enter");
    else if (e.key === "Tab") leave(e.shiftKey ? "back-tab" : "tab");
    else if (e.key === "Escape") leave("esc");
    else if (type === "choice" && plain && (e.key === "ArrowDown" || e.key === "ArrowUp") && picks.lines.length) moved = (at + (e.key === "ArrowDown" ? 1 : picks.lines.length - 1)) % picks.lines.length;
    else if (type === "date" && plain && moveKey(e)) void 0;
    else return e.stopPropagation();
    e.preventDefault();
    e.stopPropagation();
  }
  /** ↑ ↓ come onto the days (first on the one typed, or today); there, ← → too. */
  function moveKey(e: KeyboardEvent): boolean {
    const updown = e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "PageDown" || e.key === "PageUp";
    if (!updown && (!day || (e.key !== "ArrowLeft" && e.key !== "ArrowRight"))) return false;
    const to = day || (updown && typedDay && e.key.startsWith("Page")) ? moveDay(day ?? focus, e.key, e.shiftKey) : focus;
    if (!to || to.getFullYear() < 1 || to.getFullYear() > 9999) return true;
    day = to;
    month = null;
    return true;
  }
  function go(months: number) {
    const on = moveDay(focus, months > 0 ? "PageDown" : "PageUp");
    if (day) day = on;
    else month = on;
  }
  const typed = (d: Date) => typedDate(dateOf(d));

  function start(el: HTMLInputElement) {
    el.focus({ preventScroll: true });
    if (first == null) el.select();
    // (Not kept the last time: why, again.)
    if (first == null && before != null && before !== was) {
      const r = readCell(field, before, store.now);
      if (!r.ok) ((wrong = vaultWords(r)), (said = true));
    }
  }
  function out(e: FocusEvent) {
    const to = e.relatedTarget as Node | null;
    // (Nor when nobody moved it: it comes back, `holdKeys`.)
    if (!document.hasFocus() || (to && root?.contains(to)) || taken(root, e)) return;
    leave("away");
  }
  // (A press anywhere puts the words away; the field keeps its red edge.)
  $effect(() => {
    if (!said) return;
    const away = (e: PointerEvent) => !root?.contains(e.target as Node) && (said = false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  });
  // (Gone with words in it that couldn't be kept: another cell opened, the list sorted.)
  onDestroy(() => {
    if (!done && wrong != null && text !== was) keepTyped(mine.of, mine.field, text);
  });
  // (Neither is written in.)
  if (type === "tick" || type === "calc") queueMicrotask(() => end("esc"));
</script>

{#if type === "link" || type === "back"}
  <CellThings {of} {field} {cell} {first} {onLeave} />
{:else}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span class="cell-edit" bind:this={root} use:holdKeys={() => !done} use:keptAtFlush={() => (leave("away"), saving)} onfocusout={out}>
    <input
      bind:value={text}
      bind:this={input}
      use:start
      class:wrong={wrong != null}
      type="text"
      autocomplete="off"
      spellcheck={type === "text"}
      placeholder={type === "web" ? "example.com" : undefined}
      role={opened ? "combobox" : undefined}
      aria-label={field.name}
      aria-invalid={wrong != null}
      aria-describedby={said ? `${id}-why` : undefined}
      aria-expanded={opened ? true : undefined}
      aria-haspopup={type === "date" ? "grid" : type === "choice" ? "listbox" : undefined}
      aria-controls={opened ? `${id}-pop` : undefined}
      aria-activedescendant={type === "choice" && picks.lines.length ? `${id}-pop-${at}` : day ? `${id}-pop-${dateOf(day)}` : undefined}
      oninput={typedNow}
      onfocus={() => wrong != null && (said = true)}
      onkeydown={keys}
    />
    {#if type === "date"}
      <!-- (A press in it leaves the keyboard in the field.) -->
      <div class="over days" use:overField={{ by: input }} transition:pop={{ duration: 160 }} onpointerdown={(e) => e.preventDefault()} onmousedown={(e) => e.preventDefault()}>
        <CellDays id="{id}-pop" picked={typedDay} {focus} at={day != null} empty={was !== ""} onPick={pickDay} onGo={go} />
      </div>
      {#if day}<span class="visually-hidden" aria-live="polite">{typed(day)}</span>{/if}
    {:else if type === "choice"}
      <div class="over picks" use:overField={{ by: input, wide: true, fit: picks.lines.length }} transition:pop={{ duration: 160 }} onpointerdown={(e) => e.preventDefault()} onmousedown={(e) => e.preventDefault()}>
        <CellPicks id="{id}-pop" label={field.name} lines={picks.lines} {at} now={choicesIn(field, cell)[0]?.id ?? null} onAt={(i) => (moved = i)} onTake={(l) => take(l)} />
      </div>
    {/if}
    {#if wrong != null && said}
      <span class="over why" id="{id}-why" role="alert" use:overField={{ by: input, above: opened, fit: wrong }} transition:fadeQuick>{wrong}</span>
    {/if}
  </span>
{/if}

<style>
  .cell-edit {
    position: relative;
    display: block;
    width: 100%;
  }
  input {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    margin: 0;
    padding: 0 7.5px;
    border: 1.5px solid var(--focus-ring);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    text-align: inherit;
    outline: 0;
  }
  input::placeholder {
    color: var(--muted);
    opacity: 0.7;
  }
  input.wrong {
    border-color: var(--late-ink);
  }
  .over {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    margin: 0;
    border: 0;
    color: var(--ink);
    font: 400 var(--t-md) / 1.4 var(--sans);
    text-align: left;
    white-space: normal;
  }
  .days,
  .picks {
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
  }
  .days {
    width: 244px;
    max-height: var(--room);
    padding: 8px;
    overflow: hidden auto;
  }
  .picks {
    width: max-content;
    max-width: 300px;
    padding: 6px;
    overflow: hidden;
  }
  .picks:popover-open {
    display: flex;
    flex-direction: column;
    max-height: min(296px, var(--room));
  }
  .why {
    max-width: min(320px, calc(100vw - 16px));
    padding: 5px 9px;
    border-radius: var(--r-sm);
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-sm);
  }
</style>
