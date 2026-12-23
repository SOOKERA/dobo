<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The When calendar (a task’s menu › its time beside When): a month to pick the day
  // on, the time under it, and Set, which gives the task that day and time as one Undo step, as a
  // time typed in the menu does (store.setDue: its reminder, the Now card, Next and a repeat
  // follow it alike). Today is outlined, the day picked filled, days gone by quieter (still
  // pickable: a time can be put in the past, as typed). It opens on the line's own day and hour
  // (a line without a time: today has the keyboard, and the day picked gets 09:00, or the next
  // whole hour today once 09:00 has passed), goes on forward without end and back a year (or to
  // the line's own month). Opens in the menu's place, as a repeating task's History does
  // (lib/cardPlace): Back goes back to the menu; Set, Remove the time, Esc (or ×) close it all,
  // the keyboard back on the line's ⋯ (Ctrl+Z undoes it there). The days are one Tab stop: the
  // arrows go from day to day (on into the month before or after), Home / End to the week's
  // ends, Page Up / Page Down to the month before or after (Shift: the year), Enter or Space
  // picks (Enter again on the day picked: Set); Tab goes on to the time (Enter there: Set) and
  // Set. The line's time changed elsewhere while it is open (a snooze): it shows the new one.
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import TimeField from "./TimeField.svelte";
  import { store } from "../lib/store.svelte";
  import { WEEK_ORDER, dayLabel, defaultHm, firstMonth, hmOf, keepFrom, monthAt, monthGrid, monthIndex, monthTitle, moveDay, noonOf, pickedAt, sameDay, startOf } from "../lib/calendar";
  import { fitLevel, guardSpot, opensUp, reveal, settling, zoomOf } from "../lib/cardPlace";
  import { liftCard, liftGains, liftSpot, panelRoom } from "../lib/whenLift";
  import { dayKey } from "../lib/plan";
  import { formatDueLong } from "../lib/time";
  import { pushLayer } from "../lib/layers";
  import { closeOnLeave, modal } from "../lib/modal";
  import { raiseSlot } from "../lib/raiseSlot";
  import { crumbIn, crumbOut, fadeQuick, popSwap, stepIn, stepOut } from "../lib/motion";
  import { dayName, t } from "../lib/i18n.svelte";
  import { atPointer, type Point } from "../lib/rightclick.svelte";
  import type { Item } from "../lib/types";

  // (`swap`: which way it and the menu are taking each other's place, for its motion.)
  // (`onBack`: back to the menu it came from; opened on its own (the Calendar's Late lines),
  // none: no Back, Esc and × close it. `onSet`: how the day and time picked are saved, when not
  // as the line's time (`store.setDue`): a late repeat moves this occurrence only.)
  let { item, at = null, swap, onBack, onClose, onSet }: { item: Item; at?: Point | null; swap?: () => number; onBack?: () => void; onClose: () => void; onSet?: (due: number) => Promise<void> } = $props();
  const motion = { y: -4 };

  let cardEl: HTMLDivElement;
  let prevEl: HTMLButtonElement;
  let weeksEl: HTMLDivElement;
  const begin = untrack(() => startOf(item.due_at, store.now));
  /** The day picked (at noon); none yet for a line without a time. */
  let day = $state.raw<Date | null>(begin.day);
  /** The day the keyboard is on (always in the month shown). */
  let focus = $state.raw<Date>(begin.focus);
  /** The time picked, "HH:MM": the line's own or one set in the field; else the day's default,
   * as it was when that day was picked (it never changes under you as the clock goes on, and is
   * never already gone when picked). */
  let ownTime = $state<string | null>(begin.time);
  let pickedNow = $state.raw(untrack(() => store.now));
  $effect.pre(() => {
    void day;
    untrack(() => (pickedNow = store.now));
  });
  let time = $derived(ownTime ?? defaultHm(day, pickedNow));
  /** The first month it goes back to (the line's own, if its time moves earlier while open). */
  const firstAtOpen = untrack(() => firstMonth(store.now, item.due_at));
  let first = $derived(Math.min(firstAtOpen, firstMonth(store.now, item.due_at)));
  /** The month shown (months since year 0), and which way it last moved (the grid slides so). */
  let shown = $state(untrack(() => monthIndex(begin.focus)));
  let dir = $state(1);
  let title = $derived(monthTitle(shown));
  let weeks = $derived.by(() => {
    const { year, month } = monthAt(shown);
    return monthGrid(year, month);
  });
  let todayKey = $derived(dayKey(store.now));
  let dayK = $derived(day ? dayKey(day) : null);
  let focusK = $derived(dayKey(focus));
  /** What Set gives it; Set waits for a day, and for a time other than the line's own as the
   * calendar shows it (to the minute: its seconds, or the second pass of an hour the clocks go
   * back over, are no change). */
  let chosen = $derived(day ? pickedAt(day, time) : null);
  let own = $derived(item.due_at == null ? null : pickedAt(noonOf(item.due_at), hmOf(item.due_at)));
  let changed = $derived(chosen != null && chosen !== own);

  // (The line's time changed elsewhere while it is open, a snooze from the Now card: the calendar
  // shows the new one, never sets the old one over it. Not its own Set.)
  let dueSeen = untrack(() => item.due_at);
  $effect.pre(() => {
    const due = item.due_at;
    untrack(() => {
      if (due === dueSeen || saving) return;
      dueSeen = due;
      const s = startOf(due, store.now);
      day = s.day;
      ownTime = s.time;
      const m = monthIndex(s.focus);
      if (m !== shown) {
        dir = m > shown ? 1 : -1;
        shown = m;
      }
      focus = s.focus;
    });
  });

  /** The keyboard's day goes to `to` (the month it is in shown), never before the first month
   * (`clamp`, Page Up: to that month's same day; else it stays); `keys`: the keyboard goes with
   * it (it was on the days). */
  async function goTo(to: Date, keys: boolean, clamp = false) {
    if (monthIndex(to) < first) {
      if (!clamp) return;
      to = keepFrom(to, first);
      if (sameDay(to, focus)) return;
    }
    const m = monthIndex(to);
    if (m !== shown) {
      // (The arrow that goes out at the first month keeps no keyboard: the card takes it, never
      // the page.)
      if (m === first && document.activeElement === prevEl) cardEl.focus({ preventScroll: true });
      dir = m > shown ? 1 : -1;
      shown = m;
    }
    focus = to;
    if (!keys) return;
    await tick();
    // (Only the month arriving: the one leaving is still on the page for a moment.)
    const el = cardEl.querySelector<HTMLElement>(`.grid[data-month="${shown}"] [data-day="${dayKey(to)}"]`);
    el?.focus({ preventScroll: true });
    if (squeezed) el?.scrollIntoView({ block: "nearest" });
  }
  /** ‹ › and Page Up / Page Down off the days: the month before or after (Shift: the year), the
   * keyboard's day with it. */
  function go(by: number, year = false) {
    const to = moveDay(focus, by > 0 ? "PageDown" : "PageUp", year);
    if (to) void goTo(to, false, true);
  }
  function pick(d: Date) {
    day = d;
    focus = d;
  }

  function gridKeys(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (el.dataset.day == null || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      // (Enter on the day already picked: Set, as a picker's last step.)
      if (e.key === "Enter" && sameDay(focus, day)) void set();
      else pick(focus);
      return;
    }
    const to = moveDay(focus, e.key, e.shiftKey);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    void goTo(to, true, e.key === "PageUp");
  }
  function keys(e: KeyboardEvent) {
    // (The time field's own Page Up / Page Down stay its own: it takes them first.)
    if ((e.key === "PageUp" || e.key === "PageDown") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      go(e.key === "PageUp" ? -1 : 1, e.shiftKey);
    }
  }

  // Set and Remove the time end it: the calendar closes, and the menu with it (a picker's last
  // step), the keyboard back on the line's ⋯. Once: a second click finds nothing under it.
  // (Where it was, a press is nobody's for a moment after: the second click of a double-click
  // never lands on what was under it, the note sizes' corner in a narrow window.)
  let saving = false;
  async function set() {
    if (!changed || chosen == null || saving) return;
    saving = true;
    const guard = guardSpot(cardEl.getBoundingClientRect());
    // (The same step as a time typed in the menu: "Time set", one Undo.)
    await (onSet ? onSet(chosen) : store.setDue(item, chosen));
    onClose();
    guard.done();
  }
  async function remove() {
    if (saving) return;
    saving = true;
    const guard = guardSpot(cardEl.getBoundingClientRect());
    await store.setDue(item, null);
    onClose();
    guard.done();
  }

  /** How tight it is laid out (0: at rest; 1: closer, its days a little smaller; 2: also its name
   * and the time picked on one line, its days smaller still) to fit the board's height
   * (`atPointer`'s cap). Chosen as it opens, room kept for the tallest month (six weeks): it never
   * jumps from one month to the next. */
  let fit = $state(0);
  /** Even at its tightest, taller than the board (a short window, the Now card above): only its
   * weeks scroll inside it, their edges fading; its name, month, time and Set stay in sight (as
   * History's days). */
  let squeezed = $state(false);
  /** A board too short even for that (not a week's room left between them): the card scrolls as
   * a whole, its time and Set pinned at its foot. */
  let pinned = $state(false);
  /** Opened under its ⋯ where the board has room above the task and not under it: above. */
  let up = $state(false);
  /** (App-wide fix round, time M5.) Squeezed into a board too short for it (a small window with the
   * Now card): over the panel under the header instead, whole, as the Calendar's When card
   * (lib/whenLift.ts), at this point (`atPointer` places it there), as near its line as it can. */
  let liftAt = $state.raw<Point | null>(null);
  /** (Out of the board, in a layer of the panel's own: it goes when the card does.) */
  let layer: HTMLElement | null = null;
  function lift(): boolean {
    const panel = cardEl.closest<HTMLElement>(".shell");
    const host = cardEl.offsetParent as HTMLElement | null;
    if (!panel || !host) return false;
    const room = panelRoom(panel);
    const was = cardEl.getBoundingClientRect();
    const z = zoomOf(host);
    if (!liftGains(parseFloat(cardEl.style.maxHeight) * z, room)) return false;
    layer = liftCard(cardEl, panel, z);
    delete cardEl.dataset.up;
    motion.y = -4;
    cardEl.style.maxHeight = `${((room.bottom - room.top - 16) / z).toFixed(1)}px`;
    const got = fitLevel(cardEl, 3);
    fit = got?.level ?? fit;
    liftAt = liftSpot(was, cardEl.offsetWidth * z, cardEl.offsetHeight * z, room);
    return true;
  }
  $effect(() => () => layer?.remove());
  // (Laid out before it is first drawn: it comes in where it stays, as tight as it stays.)
  $effect(() => {
    untrack(() => {
      const got = fitLevel(cardEl, 3);
      if (!got) return;
      if (got.over && lift()) return;
      fit = got.level;
      squeezed = got.over;
      pinned = false;
      delete cardEl.dataset.pinned;
      if (squeezed) {
        cardEl.dataset.squeezed = "";
        if (weeksEl.clientHeight < 24) {
          squeezed = false;
          delete cardEl.dataset.squeezed;
          pinned = true;
          cardEl.dataset.pinned = "";
        }
      }
      up = opensUp(cardEl, at);
      if (up) {
        cardEl.dataset.up = "";
        motion.y = 4;
      }
      reveal(cardEl);
      void tick().then(() => {
        // (Squeezed: its weeks scrolled to show the day picked, else today.)
        const on = squeezed && weeksEl?.querySelector<HTMLElement>('[data-day][tabindex="0"]');
        if (on) {
          const v = weeksEl.getBoundingClientRect();
          const r = on.getBoundingClientRect();
          if (r.bottom > v.bottom - 6) weeksEl.scrollTop += r.bottom - v.bottom + 6;
        }
        edges();
      });
    });
  });
  /** Squeezed: which edges of its weeks have more past them, for their fades (app.css). */
  function edges() {
    if (!weeksEl) return;
    weeksEl.toggleAttribute("data-more-up", squeezed && weeksEl.scrollTop > 0.5);
    weeksEl.toggleAttribute("data-more-down", squeezed && weeksEl.scrollTop + weeksEl.clientHeight < weeksEl.scrollHeight - 0.5);
  }

  // (Coming in where the menu was: a double-click on the When button never lands on its Back.)
  const cameIn = untrack(() => swap?.() === 1);
  $effect(() => (cameIn ? settling(cardEl) : undefined));
  $effect(() => {
    const away = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (cardEl.contains(el) || el.closest(`[data-item-menu="${item.id}"]`)) return;
      onClose();
    };
    const popLayer = pushLayer(onClose, onBack ? { back: onBack } : undefined);
    window.addEventListener("pointerdown", away, true);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
</script>

<!-- (Its place, kept by these two marks when the card goes over the panel: `lift`.) -->
<i class="mark" hidden></i>
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="card"
  role="dialog"
  tabindex="-1"
  aria-label={t("Date and time of “{name}”", { name: item.text })}
  use:atPointer={{ at: liftAt ?? at, motion, margin: 16, fit }}
  transition:popSwap|global={{ motion, swap }}
  bind:this={cardEl}
  use:modal={{ initial: () => cardEl?.querySelector<HTMLElement>('[data-day][tabindex="0"]'), trap: false }}
  use:closeOnLeave={onClose}
  use:raiseSlot
  data-fit={fit}
  data-squeezed={squeezed ? "" : null}
  data-pinned={pinned ? "" : null}
  data-up={up ? "" : null}
  onkeydown={keys}
>
  <div class="top">
    {#if onBack}<button class="icon back" aria-label={t("Back to the task’s menu")} data-tip={t("Back")} onclick={onBack}><Icon name="chev-left" size={15} stroke={2.2} /></button>{:else}<span></span>{/if}
    <span class="label">{t("When")}</span>
    <button class="icon" aria-label={t("Close the calendar")} data-tip={t("Close")} data-tip-keys="Esc" onclick={onClose}><Icon name="close" size={14} /></button>
  </div>
  <p class="what"><span class="name">{item.text}</span><span class="chosen" class:none={chosen == null} aria-live="polite">{chosen != null ? formatDueLong(chosen, store.now) : t("Pick a day")}</span></p>

  <div class="month">
    <button class="icon" aria-label={t("Previous month")} data-tip={t("Previous month")} data-tip-keys="Page Up" disabled={shown <= first} bind:this={prevEl} onclick={() => go(-1)}><Icon name="chev-left" size={14} stroke={2.2} /></button>
    <!-- (Read once as it changes; the words moving are only seen.) -->
    <span class="title">
      <span class="visually-hidden" aria-live="polite">{title}</span>
      {#key shown}<span class="t" aria-hidden="true" in:crumbIn out:crumbOut>{title}</span>{/key}
    </span>
    <button class="icon" aria-label={t("Next month")} data-tip={t("Next month")} data-tip-keys="Page Down" onclick={() => go(1)}><Icon name="chev-right" size={14} stroke={2.2} /></button>
  </div>

  <div class="days" aria-hidden="true">
    {#each WEEK_ORDER as d (d)}<span>{dayName(d)}</span>{/each}
  </div>
  <div class="weeks" bind:this={weeksEl} data-capped={squeezed ? "" : null} onscroll={edges}>
  <div class="stage">
    {#key shown}
      <table class="grid" role="grid" aria-label={title} data-month={shown} in:stepIn={{ dir }} out:stepOut={{ dir }} onkeydown={gridKeys}>
        <tbody>
          {#each weeks as week, w (w)}
            <tr>
              {#each week as d, i (i)}
                {#if d}
                  {@const k = dayKey(d)}
                  <td
                    role="gridcell"
                    tabindex={k === focusK ? 0 : -1}
                    data-day={k}
                    aria-selected={k === dayK}
                    aria-current={k === todayKey ? "date" : undefined}
                    aria-label={dayLabel(d)}
                    onclick={() => pick(d)}
                    onfocus={() => monthIndex(d) === shown && (focus = d)}
                  >
                    <span class="day" class:today={k === todayKey} class:picked={k === dayK} class:past={k < todayKey} aria-hidden="true">{d.getDate()}</span>
                  </td>
                {:else}
                  <td role="gridcell"></td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {/key}
  </div>
  </div>

  <div class="foot">
    <TimeField value={time} label={t("Time")} variant="menu" onChange={(v) => (ownTime = v)} onEnter={() => void set()} />
    {#if item.due_at != null}<button class="link" transition:fadeQuick onclick={remove}>{t("Remove the time")}</button>{/if}
    <button class="small strong" disabled={!changed} onclick={set}>{t("Set")}</button>
  </div>
</div>
<i class="mark" hidden></i>

<style>
  /* (As a repeating task's History, which opens in the same place: its card, top, month and
     days, measure for measure.) */
  .card {
    position: absolute;
    top: 30px;
    right: 0;
    width: 300px;
    max-width: calc(100vw - 40px); /* (as ItemMenu's) */
    z-index: 40;
    padding: var(--s3);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 90% 0;
    cursor: default;
    text-align: left;
    outline: none;
  }
  /* Above the task (a short board with more room there): its foot 2 px into the line, by its ⋯,
     growing from there. */
  .card[data-up] {
    top: auto;
    bottom: calc(100% - 2px);
    transform-origin: 90% 100%;
  }
  /* Taller than the board even at its tightest: its weeks alone scroll, between its name and
     month above and its time and Set below. (Their own padding keeps a focused day's ring whole.) */
  .card[data-squeezed] {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .card[data-squeezed] > * {
    flex: none;
  }
  .card[data-squeezed]::before,
  .card[data-squeezed]::after {
    display: none;
  }
  .card[data-squeezed] > .weeks {
    flex: 0 1 auto;
    min-height: 0;
    margin: -3px;
    padding: 3px;
    --cap-pad-top: 3px;
    --cap-pad-bottom: 3px;
  }
  /* (Too short even for that: the card scrolls, its time and Set stay at its foot, over the
     weeks passing under them, to its very edge.) */
  .card[data-pinned] .foot {
    position: sticky;
    bottom: calc(-1 * var(--cap-pad-bottom, 0px));
    z-index: 3;
    margin-bottom: calc(-1 * var(--cap-pad-bottom, 0px));
    padding-bottom: var(--cap-pad-bottom, 0px);
    background: var(--card);
  }
  .top {
    display: grid;
    grid-template-columns: 28px 1fr 28px;
    align-items: center;
    gap: var(--s1);
    margin: -2px -2px 0;
  }
  .label {
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
    text-align: center;
  }
  .icon {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.12s ease, opacity 0.12s ease;
  }
  .icon:hover:not(:disabled) {
    background: var(--hover);
  }
  .icon:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .what {
    margin: 6px 2px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    text-align: center;
  }
  .name {
    max-width: 100%;
    min-width: 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-lg);
    line-height: 1.3;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* (What Set gives it, as the menu's When says a time.) */
  .chosen {
    max-width: 100%;
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    color: var(--soft);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chosen.none {
    color: var(--muted);
  }
  .month {
    display: grid;
    grid-template-columns: 28px 1fr 28px;
    align-items: center;
    margin: var(--s3) -2px 6px;
  }
  .title {
    display: grid;
    justify-items: center;
    font-size: var(--t-md);
    font-weight: 600;
    color: var(--ink);
  }
  .title > .t {
    grid-area: 1 / 1;
    white-space: nowrap;
  }
  .days,
  .grid tr {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  .days span {
    text-align: center;
    font-size: var(--t-xs);
    font-weight: 500;
    color: var(--muted);
    line-height: 20px;
  }
  /* (One cell: the month leaving is laid over the one arriving, never below it; room kept for six
     weeks, so a month of five is as tall and ‹ › never makes the card jump.) */
  .stage {
    position: relative;
    min-height: 190px;
  }
  .grid {
    display: block;
    width: 100%;
    border-collapse: collapse;
  }
  .grid tbody {
    display: grid;
    gap: 2px;
  }
  .grid td {
    display: grid;
    place-items: center;
    padding: 0;
    height: 30px;
    outline: none;
  }
  .grid td[data-day] {
    cursor: pointer;
  }
  /* A day: a ring for today, filled once picked, the days gone by quieter. */
  .day {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    color: var(--soft);
    box-shadow: var(--now, 0 0 #0000);
    transition: background-color 0.12s ease, color 0.12s ease;
  }
  .day.past {
    color: var(--muted);
  }
  td:hover > .day:not(.picked) {
    background: var(--hover);
    color: var(--ink);
  }
  .day.picked {
    background: var(--accent);
    color: var(--card);
    font-weight: 600;
  }
  .day.today {
    --now: 0 0 0 1.5px var(--ink);
  }
  .day.today.picked {
    --now: 0 0 0 1.5px var(--card), 0 0 0 3px var(--ink);
  }
  /* (The keyboard's ring round the day, not round its whole column.) */
  td:focus-visible > .day {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  td:focus-visible > .day.today {
    outline-offset: 3.5px;
  }
  @media (prefers-reduced-motion: reduce) {
    .day {
      transition: none;
    }
  }

  /* The time and Set, under a rule as wide as the card (as History's line). */
  .foot {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin: var(--s3) calc(-1 * var(--s3)) 0;
    padding: var(--s3) var(--s3) 0;
    border-top: 1px solid var(--line);
  }
  .foot .small {
    margin-left: auto;
  }
  .small {
    flex: none;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font-size: var(--t-sm);
    font-weight: 500;
    cursor: pointer;
  }
  .small.strong {
    background: var(--ink);
    color: var(--card);
    border-color: var(--ink);
  }
  .small:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .link {
    min-width: 0;
    padding: 2px;
    border: 0;
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    text-decoration: underline;
    text-underline-offset: 3px;
    white-space: nowrap;
    cursor: pointer;
  }

  /* Tighter, in a short board (`fit` 1 and up): the month closer, its days a little smaller. */
  .card:not([data-fit="0"]) .what {
    margin-top: 2px;
  }
  .card:not([data-fit="0"]) .month {
    margin: var(--s2) -2px 2px;
  }
  .card:not([data-fit="0"]) .grid tbody {
    gap: 1px;
  }
  .card:not([data-fit="0"]) .grid td {
    height: 25px;
  }
  .card:not([data-fit="0"]) .stage {
    min-height: 155px;
  }
  .card:not([data-fit="0"]) .day {
    width: 24px;
    height: 24px;
  }
  .card:not([data-fit="0"]) {
    padding-bottom: var(--s2);
  }
  .card:not([data-fit="0"]) .foot {
    margin-top: var(--s2);
    padding-top: var(--s2);
  }
  /* (2) Its name and the time picked on one line, its days smaller still. */
  .card[data-fit="2"] .what {
    flex-direction: row;
    justify-content: center;
    align-items: baseline;
    gap: 6px;
  }
  /* (What Set gives it is never cut: the name gives way.) */
  .card[data-fit="2"] .name {
    flex: 0 1 auto;
    min-width: 0;
  }
  .card[data-fit="2"] .chosen {
    flex: none;
  }
  .card[data-fit="2"] .chosen::before {
    content: "· ";
  }
  .card[data-fit="2"] .month {
    margin-top: var(--s1);
  }
  .card[data-fit="2"] .days span {
    line-height: 16px;
  }
  .card[data-fit="2"] .grid td {
    height: 23px;
  }
  .card[data-fit="2"] .stage {
    min-height: 143px;
  }
  .card[data-fit="2"] .day {
    width: 22px;
    height: 22px;
  }
</style>
