<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K3: "+ Add on Thursday" at the foot of a day (not a day gone by): a quiet row that
  // becomes a field, as a note's "+ Add". Enter adds a task for that day (store.captureOn): into
  // the Inbox, or where its #note or @board says; a time typed with no day ("Call Paul 3pm") is
  // that day's, used at once (its chip says when); a day typed wins ("Friday 3pm"); no time typed:
  // the When card opens, set to that day at 09:00 (today: the next whole hour), and Set adds it.
  // The field stays open for the next line. Esc or a click away close it; what was typed stays
  // in it for the next time (never added unasked: it may still need its time). Esc on the When
  // card goes back to the field, its words as they were. A time alone ("3pm"): nothing is added,
  // and the field says it needs some words too.
  // In a Week's column (`short`), its chip goes under the words (the column too narrow for both),
  // the time alone on that day (its day is the column's name).
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { parseCapture, type KeptRange } from "../../lib/capture";
  import { KeptTimes } from "../../lib/keptTimes.svelte";
  import TimeMarks from "../TimeMarks.svelte";
  import { addTime, chipWhen, dueOnDay } from "../../lib/dayDrop";
  import { whenAsks } from "../../lib/dropZone.svelte";
  import { arrive, fold, leave, widen } from "../../lib/motion";
  import { composing } from "../../lib/compose";
  import { takeFocus } from "../../lib/modal";
  import { dateFmt, dayName, t } from "../../lib/i18n.svelte";

  // (`short`: "+ Add" alone, where the day's name is right above it: a Week's column.)
  let { day, today = false, short = false }: { day: Date; today?: boolean; short?: boolean } = $props();

  let active = $state(false);
  let draft = $state("");
  let byKey = $state(false);
  let busy = $state(false);
  /** Its When card is open (the field keeps its words, and stays open, meanwhile). */
  let asking = $state(false);
  let input = $state<HTMLInputElement>();
  let fieldEl = $state<HTMLElement>();

  let label = $derived(short ? t("Add") : today ? t("Add for today") : t("Add on {day}", { day: dayName(day.getDay(), true) }));
  let aria = $derived(t("Add a task on {day}", { day: dateFmt({ weekday: "long", day: "numeric", month: "long" }).format(day) }));
  // (What its words would give it, as the chip says: the typed time on that day.)
  /** Times turned down where they were typed: their words stay words (TimeMarks). */
  const kept = new KeptTimes(() => draft);
  let keep = $derived(kept.ranges);
  let marksOf = $state<TimeMarks>();
  let parsed = $derived(draft.trim() ? parseCapture(draft, "task", store.now, { keep }) : null);
  let marks = $derived(parsed?.marks ?? []);
  /** A time's words kept as words (a click on its mark, or Esc), the caret where it was put. */
  function keepAsWords(ranges: [number, number][], caret?: number) {
    kept.add(ranges);
    marksOf?.kept(ranges.map(([a, b]) => draft.slice(a, b)).join(" … "));
    if (caret == null || !input) return;
    input.focus();
    input.setSelectionRange(caret, caret);
  }
  let due = $derived.by(() => {
    if (!parsed) return null;
    const got = dueOnDay(parsed, day, store.now, (ref) => parseCapture(draft, "task", ref, { keep }));
    return got ? { at: got.due, deadline: parsed.deadline } : null;
  });
  /** The chip's words: when it would be; in a Week's column, on its own day, its time alone. */
  let chipWords = $derived(due ? chipWhen(due.at, day, short, store.now) : "");
  /** Enter on a time alone ("3pm"): it needs some words too (said until the words change). */
  let wordless = $state(false);

  $effect(() => {
    if (active && input && document.activeElement !== input) input.focus();
  });

  async function add() {
    const raw = draft;
    if (!raw.trim() || busy || asking) return;
    busy = true;
    try {
      const words = keep;
      const made = await store.captureOn(raw, day, null, words);
      if (made === "card") return void ask(raw, words);
      // (Nothing made: no words but a time, a day or a mark.)
      if (made === null && draft === raw) wordless = true;
      if (made && draft === raw) draft = "";
    } finally {
      busy = false;
    }
  }
  /** No time typed: the When card, under the field. */
  function ask(raw: string, words: readonly KeptRange[]) {
    const r = fieldEl?.getBoundingClientRect();
    if (!r) return;
    asking = true;
    // (Its words as the chip read them: the same.)
    const p = parsed && draft === raw ? parsed : parseCapture(raw, "task", store.now, { keep: words });
    whenAsks.ask = {
      key: Date.now(),
      text: p.text,
      start: addTime(day, store.now),
      deadline: p.deadline,
      near: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      onSet: async (w) => {
        const made = await store.captureOn(raw, day, w, words);
        if (made && made !== "card" && draft === raw) draft = "";
      },
      onClose: () => {
        whenAsks.ask = null;
        asking = false;
        // (Back in the field, for the next line or to change the words; not when the Calendar
        // closed under it.)
        if (store.calendar.open) input?.focus({ preventScroll: true });
      },
    };
  }
  function close() {
    if (!active || asking) return;
    active = false;
    wordless = false;
  }
  function onKey(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void add();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      // (A time marked: its words stay words first; the next Esc closes the field.)
      if (marks.length) return keepAsWords(marks.map(([a, b]) => [a, b]));
      byKey = true;
      close();
    }
  }
</script>

<div class="add-row">
  <span class="swap">
    {#if active}
      <span class="field" class:short bind:this={fieldEl} in:arrive={{ delay: 40, duration: 200, y: 0 }} out:leave={{ duration: 110, y: 0 }}>
        <span class="mark"><Icon name="plus" size={14} stroke={2} /></span>
        <TimeMarks bind:this={marksOf} {input} text={draft} {marks} onkeep={keepAsWords} />
        <input bind:this={input} bind:value={draft} type="text" autocomplete="off" spellcheck="true" placeholder={t("A task, with a time if you like")} aria-label={aria} onkeydown={onKey} oninput={() => (wordless = false)} onblur={close} />
        {#if short}
          {#if wordless || due}
            <span class="below" transition:fold={{ duration: 220 }}>{@render tag()}</span>
          {/if}
        {:else if wordless || due}
          <span class="tag" transition:widen={{ gap: 6 }}>{@render tag()}</span>
        {/if}
      </span>
    {:else}
      <button class="add" use:takeFocus={byKey} onfocus={() => (byKey = false)} in:arrive={{ delay: 40, duration: 200, y: 0 }} out:leave={{ duration: 110, y: 0 }} aria-label={aria} onclick={() => (active = true)}
        ><span class="mark"><Icon name="plus" size={14} stroke={2} /></span><span class="words">{label}</span></button
      >
    {/if}
  </span>
</div>

{#snippet tag()}
  {#if wordless}
    <span class="need" role="status">{t("Add some words too")}</span>
  {:else if due}
    <span class="chip" class:deadline={due.deadline}><Icon name={due.deadline ? "hourglass" : "clock"} size={11} stroke={2.2} /><span>{chipWords}</span></span>
  {/if}
{/snippet}

<style>
  /* As a note's "+ Add": the "+" where the lines' boxes are, the words where their time starts. */
  .add-row {
    margin-top: 2px;
  }
  .swap {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .swap > * {
    grid-area: 1 / 1;
  }
  .add,
  .field {
    height: 30px;
    padding: 0 var(--s2);
    display: flex;
    align-items: center;
    gap: 10px;
    border-radius: var(--r-sm);
  }
  .mark {
    flex-shrink: 0;
    width: 16px;
    display: grid;
    place-items: center;
  }
  .add {
    justify-self: start;
    max-width: 100%;
    padding-right: 10px;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: var(--t-md);
    cursor: text;
    transition:
      color 0.15s,
      background-color 0.15s;
  }
  .add .words {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add:hover,
  .add:focus-visible {
    color: var(--ink);
    background: var(--hover);
  }
  .field {
    color: var(--muted);
    background: var(--card);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .field:focus-within {
    box-shadow: inset 0 0 0 1px var(--box);
  }
  input {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
  }
  input::placeholder {
    color: var(--muted);
  }
  .tag {
    flex-shrink: 0;
    display: flex;
  }
  /* (A Week's column: the chip on its own row, under the words, where they start.) */
  .field.short {
    flex-wrap: wrap;
    row-gap: 0;
    height: auto;
    min-height: 30px;
  }
  .field.short input {
    height: 30px;
  }
  .below {
    flex-basis: 100%;
    display: flex;
    min-width: 0;
    /* (Its left edge on the words': the mark's 16 px and the Week's 5 px gap, WeekView.) */
    padding: 0 0 6px 21px;
  }
  .below .chip,
  .below .need,
  .below .chip > span {
    flex-shrink: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chip :global(svg) {
    flex-shrink: 0;
  }
  /* A time alone: what it still needs, quietly, where the chip goes. */
  .need {
    font-size: var(--t-xs);
    font-style: italic;
    color: var(--muted);
    white-space: nowrap;
  }
  .chip {
    flex-shrink: 0;
    height: 20px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border-radius: 5px;
    background: var(--chip);
    color: var(--soft);
    font-size: var(--t-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
