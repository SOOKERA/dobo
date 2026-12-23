<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The days' strip, under the month's name: a row of days scrolling sideways without end either
  // way (four more weeks come in at the end it is scrolled to; agendaView.ts). Each day says its
  // weekday, its date and how many of its lines are still to do (in red when one is a deadline).
  // Today is filled with the ink, the day picked outlined; past days are quieter; the 1st of a
  // month bears the month's name above it. A click picks a day. The strip is one stop for the
  // keyboard (the day picked), ← / → move a day. The wheel turns it sideways.
  // A day picked out of sight comes into it: its week from its Monday, at the strip's start.
  // (Nothing is measured or scrolled as it is made: its place is found a frame after it shows.)
  import { tick, untrack } from "svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { agendaLines, dayCounts, mondayOf } from "../../lib/agenda";
  import { addDays, dayInitials, inStrip, monthTag, stripBack, stripDays, stripRange, stripSpan, stripStart, STRIP_GROW } from "../../lib/agendaView";
  import { dayLabel } from "../../lib/calendar";
  import { dayKey } from "../../lib/plan";
  import { reduced } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  // (Calendar K3: a line carried onto a day here goes to that day, at its own time: dropZone.)
  import { dropZone } from "../../lib/dropZone.svelte";

  // (Calendar K5: folded away in the Month, it keeps its day: calendarUi.svelte.ts `stripDay`.)
  let stripDay = $derived(calendarUi.stripDay);
  let picked = $derived(dayKey(stripDay));
  let today = $derived(dayKey(calendarUi.now));
  // (Fix F5: weeks enough either side for its width, so it never grows as it opens: agendaView.ts
  // `stripBack`.)
  let back = $derived(stripBack(calendarUi.width));
  let span = $derived(stripSpan(calendarUi.width));
  let first = $state(untrack(() => stripStart(stripDay, back)));
  let weeks = $state(untrack(() => span));
  let days = $derived(stripDays(first, weeks));
  let counts = $derived(dayCounts(agendaLines(calendarUi.source, stripRange(first, weeks), calendarUi.now)));

  // A day picked outside the strip (Today, a week on, far away): the strip starts again around it.
  // (Out of sight, it starts again around its day as it was made, for its width then.)
  $effect.pre(() => {
    const d = stripDay;
    const away = !calendarUi.shown;
    const b = back;
    const n = span;
    untrack(() => {
      if (inStrip(first, weeks, d) && !(away && (weeks !== n || +first !== +stripStart(d, b)))) return;
      first = stripStart(d, b);
      weeks = n;
    });
  });

  let el = $state<HTMLElement>();
  let placed = false;
  const cellOf = (d: Date | number) => el?.querySelector<HTMLElement>(`[data-day="${dayKey(d)}"]`) ?? null;
  /** The day picked in sight: as it is when it is, else its week from its Monday at the start (at
   * once the first time it shows, gliding after). */
  function show(d: number) {
    const s = el;
    const cell = cellOf(d);
    if (!s || !cell) return;
    const pad = parseFloat(getComputedStyle(s).paddingLeft) || 0;
    const seen = cell.offsetLeft >= s.scrollLeft + pad - 1 && cell.offsetLeft + cell.offsetWidth <= s.scrollLeft + s.clientWidth - pad + 1;
    if (seen && placed) return;
    const mon = cellOf(mondayOf(d)) ?? cell;
    s.scrollTo({ left: mon.offsetLeft - pad, behavior: placed && !reduced() ? "smooth" : "instant" });
    placed = true;
  }
  // (A frame after it shows, or after another day is picked: never while it is being made, nor
  // out of sight.)
  $effect(() => {
    const d = stripDay;
    void days;
    if (!calendarUi.shown) return void (placed = false);
    const f = requestAnimationFrame(() => show(d));
    return () => cancelAnimationFrame(f);
  });
  // Opened from the keyboard (its header button, the word "Next", the tree's row, Down from the
  // entry line): the keyboard goes to the day picked.
  $effect(() => {
    if (!calendarUi.wantKeys || !calendarUi.shown || !store.calendar.open || calendarUi.layout === "month") return;
    const f = requestAnimationFrame(() => {
      cellOf(store.calendarDay)?.focus({ preventScroll: true });
      calendarUi.wantKeys = false;
    });
    return () => cancelAnimationFrame(f);
  });

  // ---- Growing at its ends ----
  let growing = false;
  async function grow(dir: -1 | 1) {
    const s = el;
    if (growing || !s) return;
    growing = true;
    if (dir < 0) {
      const w = s.scrollWidth;
      const left = s.scrollLeft;
      first = addDays(first, -7 * STRIP_GROW);
      weeks += STRIP_GROW;
      await tick();
      // (The days in sight stay where they are.)
      s.scrollLeft = left + (s.scrollWidth - w);
    } else {
      weeks += STRIP_GROW;
      await tick();
    }
    growing = false;
  }
  // (Fix F5: only once the opening's slide is over, and in a frame of its own, its sizes read at
  // the frame's start, never in the task that scrolled it.)
  let growFrame = 0;
  function scrolled() {
    if (!el || !placed || !calendarUi.settled || growFrame) return;
    growFrame = requestAnimationFrame(() => {
      growFrame = 0;
      const s = el;
      if (!s || !placed || !calendarUi.shown) return;
      const edge = s.clientWidth / 2;
      if (s.scrollLeft < edge) void grow(-1);
      else if (s.scrollLeft + s.clientWidth > s.scrollWidth - edge) void grow(1);
    });
  }
  // (Scrolled to an end while it slid in: looked at once it has settled.)
  $effect(() => {
    if (calendarUi.settled && calendarUi.shown) untrack(scrolled);
  });
  $effect(() => () => cancelAnimationFrame(growFrame));
  /** The wheel turns the strip (a mouse has no sideways wheel): a turn of the wheel that starts
   * over it. One that starts elsewhere (the page scrolling, the strip coming under the pointer)
   * goes on scrolling the page. */
  function wheel(node: HTMLElement) {
    let last = -Infinity;
    let mine = false;
    // (A turn: wheel steps less than 250 ms apart; where its first one was decides.)
    const any = (e: WheelEvent) => {
      const now = performance.now();
      if (now - last > 250) mine = node.contains(e.target as Node);
      last = now;
    };
    const on = (e: WheelEvent) => {
      if (!mine || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? node.clientWidth : 1;
      node.scrollBy({ left: e.deltaY * k, behavior: Math.abs(e.deltaY) < 50 || reduced() ? "instant" : "smooth" });
    };
    window.addEventListener("wheel", any, { capture: true, passive: true });
    node.addEventListener("wheel", on, { passive: false });
    return {
      destroy: () => {
        window.removeEventListener("wheel", any, { capture: true });
        node.removeEventListener("wheel", on);
      },
    };
  }

  function pick(d: Date) {
    store.pickCalendarDay(d);
  }
  function key(e: KeyboardEvent) {
    if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    const d = addDays(store.calendarDay, e.key === "ArrowLeft" ? -1 : 1);
    pick(d);
    void tick().then(() => cellOf(d)?.focus({ preventScroll: true }));
  }

  function label(d: Date, k: string): string {
    const c = counts.get(k);
    return [dayLabel(d), c ? t("{n} to do", { n: c.open }) : "", c?.deadline ? t("with a deadline") : ""].filter(Boolean).join(", ");
  }
</script>

<div class="strip">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (its days are the buttons; ← / → move between them) -->
  <div class="days" role="group" aria-label={t("Days")} bind:this={el} onscroll={scrolled} onkeydown={key} use:wheel>
    {#each days as d (dayKey(d))}
      {@const k = dayKey(d)}
      {@const c = counts.get(k)}
      <button
        class="day"
        class:today={k === today}
        class:picked={k === picked}
        class:past={k < today}
        data-day={k}
        use:dropZone={{ key: k, whole: true }}
        tabindex={k === picked ? 0 : -1}
        aria-pressed={k === picked}
        aria-current={k === today ? "date" : undefined}
        aria-label={label(d, k)}
        onclick={() => pick(d)}
      >
        {#if d.getDate() === 1}<span class="tag" aria-hidden="true">{monthTag(d)}</span>{/if}
        <span class="wd" aria-hidden="true">{dayInitials(d)}</span>
        <span class="n" aria-hidden="true">{d.getDate()}</span>
        <span class="c" class:red={c?.deadline} aria-hidden="true">{c?.open ?? ""}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  /* On a card like the notes', the days in a row. */
  .strip {
    container: strip / inline-size;
    margin-bottom: var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
    overflow: hidden;
  }
  /* (The room above the days holds a month's name on its 1st.) */
  .days {
    position: relative;
    display: flex;
    gap: 2px;
    padding: 15px 6px 6px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
    /* (The days going on past its ends fade out there, so it reads as a row that scrolls.) */
    mask-image: linear-gradient(to right, transparent, #000 6px, #000 calc(100% - 20px), transparent);
  }
  .days::-webkit-scrollbar {
    display: none;
  }
  /* (A narrow strip shows a whole week, Monday to Sunday, Large notes in the smallest window too;
     a wider one more days, each 46 px. agendaView.ts `stripPitch` reads the same.) */
  .day {
    position: relative;
    flex: none;
    width: clamp(32px, (100cqw - 24px) / 7, 46px);
    height: 54px;
    padding: 0;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    display: grid;
    grid-template-rows: 13px 21px 13px;
    align-content: center;
    justify-items: center;
    cursor: pointer;
    transition:
      background-color 0.18s var(--ease-out),
      color 0.18s var(--ease-out),
      box-shadow 0.18s var(--ease-out);
  }
  .day:hover {
    background: var(--hover);
  }
  .wd {
    font-size: var(--t-xs);
    line-height: 13px;
    color: var(--muted);
  }
  .n {
    font-size: 17px;
    font-weight: 600;
    line-height: 21px;
    font-variant-numeric: tabular-nums;
  }
  .c {
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 13px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .c.red {
    color: var(--late-ink);
  }
  .past .n {
    color: var(--muted);
    font-weight: 500;
  }
  /* The day picked: outlined in the ink. */
  .day.picked {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  /* Today: filled with the ink, its words in the paper's colour. */
  .day.today {
    background: var(--ink);
    color: var(--card);
  }
  .day.today .wd,
  .day.today .n,
  .day.today .c {
    color: var(--card);
  }
  .day.today .c.red {
    color: color-mix(in srgb, var(--late-ink) 45%, var(--card));
  }
  /* (Today picked: a ring in the paper's colour just inside its edge. The ink drawn again at the
     very edge first, so the ring's curve never leaves ink specks outside it at the corners.) */
  .day.today.picked {
    box-shadow:
      inset 0 0 0 1.5px var(--ink),
      inset 0 0 0 3px var(--card);
  }
  .day:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  /* A month's first day: its name above it, at the strip's top. */
  .tag {
    position: absolute;
    left: 50%;
    top: -14px;
    translate: -50% 0;
    padding: 0 5px;
    border-radius: 4px;
    background: var(--chip);
    color: var(--soft);
    font-size: 10px;
    font-weight: 600;
    line-height: 13px;
    white-space: nowrap;
  }
</style>
