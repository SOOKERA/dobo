<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One day of the Agenda on its card, as the notes are (AgendaList: one under the other on a
  // narrow board, side by side in columns on a wide one): its name ("Today", "Tomorrow",
  // "Yesterday" or its weekday) and its date, then its lines in time order. Today bears the
  // amber of "now" down its edge, and a NOW mark where the time is among its lines; the day
  // picked (another one) is outlined. A day with nothing says so quietly ("Nothing planned").
  import AgendaRow from "./AgendaRow.svelte";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { dayHead, linesIn, nowAt, FIRST_LINES, SLICE_LINES, type ListDay } from "../../lib/agendaView";
  import type { AgendaLine, AgendaSource, CalendarNames } from "../../lib/agenda";
  import { quietLines } from "../../lib/lineCrowd";
  import { drawnOnce } from "../../lib/drawnOnce";
  import { sliceAway } from "../../lib/awayWork";
  import { t } from "../../lib/i18n.svelte";
  import AddOnDay from "./AddOnDay.svelte";
  import { dropZone } from "../../lib/dropZone.svelte";
  import { dayKey } from "../../lib/plan";

  let { day, now, today, picked, names, room, paths }: { day: ListDay; now: Date; today: boolean; picked: boolean; names: CalendarNames; room: number; paths: AgendaSource } = $props();

  let head = $derived(dayHead(day.day, now));

  // ---- Many coming at once: a slice a frame ----
  // (Last smoothness round, calendar M2: "Move all to today" brings a hundred lines to today's
  // card in one change, all made in the click's task. Those it showed stay; the new ones come
  // `FIRST_LINES` at once (more than a wide board's window shows of a card) and `SLICE_LINES` more
  // each frame, in their places, below what shows, arriving as they are (`quietLines`). Its first
  // drawing, all of them: a card made is laid out with the rest, out of sight or not.)
  /** The lines' keys as last drawn (null: never drawn yet). */
  let had: Set<string> | null = null;
  /** Another frame's slice. */
  let more = $state(0);
  let linesWas: AgendaLine[] | null = null;
  let shown = $derived.by(() => {
    void more;
    const lines = day.lines;
    const fresh = lines !== linesWas;
    linesWas = lines;
    if (!had) return lines;
    const out = linesIn(lines, had, fresh ? FIRST_LINES : SLICE_LINES);
    if (!fresh) quietLines();
    return out;
  });
  $effect(() => {
    had = new Set(shown.map((l) => l.key));
    if (shown.length >= day.lines.length) return;
    // (Out of sight, in idle moments, in turn with the other lists': lib/awayWork.ts.)
    if (!calendarUi.shown) return sliceAway(() => (more += 1));
    const f = requestAnimationFrame(() => (more += 1));
    return () => cancelAnimationFrame(f);
  });
  let nowI = $derived(today ? nowAt(shown, calendarUi.now) : -1);
  // Calendar K3: a line carried here is moved to this day (its When card asks first), and "+ Add
  // on Thursday" at its foot (not on a day gone by).
  let past = $derived(day.key < dayKey(now));
</script>

<!-- (Its name said once, by its heading: no landmark of its own, ~30 of them in a list. Calendar
     fix F3.) -->
<section class="card day" class:today class:picked={picked && !today} class:filling={shown.length < day.lines.length} data-day={day.key} use:dropZone={day.key}>
  <h3 class="head" data-drop-head aria-label={`${head.name}, ${head.date}`}><span class="name">{head.name}</span><span class="date">{head.date}</span></h3>
  {#if day.lines.length}
    <ul class="lines" use:drawnOnce={{ sel: "li.line" }}>
      {#each shown as l, i (l.key)}
        {#if i === nowI}<li class="now" aria-hidden="true"><span>{t("now")}</span></li>{/if}
        <AgendaRow line={l} {names} {room} {paths} />
      {/each}
      {#if nowI === shown.length}<li class="now" aria-hidden="true"><span>{t("now")}</span></li>{/if}
    </ul>
  {:else}
    <p class="none">{t("Nothing planned")}</p>
  {/if}
  {#if !past}<AddOnDay day={day.day} {today} />{/if}
</section>

<style>
  /* A day on a card, as the notes are. (A day far out of sight is neither laid out nor painted
     until it nears: its height kept as it was last seen, a guess before.) */
  .card {
    position: relative;
    padding: 12px 8px 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
    content-visibility: auto;
    contain-intrinsic-size: auto 150px;
  }
  /* Today: the amber of "now" down its edge. The day picked (another one): outlined. */
  .card.today {
    box-shadow:
      var(--card-shadow),
      inset 3px 0 0 #e9a93a;
  }
  .card.picked {
    border-color: var(--ink);
    box-shadow:
      var(--card-shadow),
      inset 0 0 0 0.5px var(--ink);
  }
  /* (Its name whole, on one line; the date after it, or under it when it can't be whole there.) */
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--s2);
    margin: 0 0 4px;
    padding: 0 var(--s2);
    font-weight: 400;
  }
  .name {
    flex: none;
    white-space: nowrap;
    font-family: var(--serif);
    font-size: 19px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--ink);
  }
  .date {
    min-width: 0;
    font-size: var(--t-sm);
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lines {
    margin: 0;
    padding: 0;
  }
  /* (Smooth round G5, S17 / S19: a line far out of sight, in a day with many, is neither laid out
     nor painted until it nears either, around a big change only (a switch, the opening:
     CalendarView `far`; at rest every line is drawn, for screen readers), and only once drawn, at
     the height it was drawn at (lib/drawnOnce.ts): a line never drawn counted at a guess, so the
     card's remembered height was wrong and changed in the view as its lines came in, scrolling up,
     and on a wide board every card under it was placed again (breakage fix round, calendar M1).
     Its focus rings, and its words' field when edited, are inside its own padding: nothing is
     cut.) */
  .lines > :global(li.line) {
    contain-intrinsic-size: auto 56px;
  }
  :global(.layouts[data-far]) .lines > :global(li.line[data-drawn]:not([data-kept])) {
    content-visibility: auto;
  }
  /* (While its lines come a slice a frame ("Move all to today": a hundred, below the Late card),
     the card is drawn even out of sight, so each slice is laid out in its own frame: never all of
     them in the one frame the card comes in sight, as the Late card leaves. Breakage fix round,
     calendar M1.) */
  .card.filling {
    content-visibility: visible;
  }
  /* Now, among today's lines: its word and a line in the amber of "now". */
  .now {
    list-style: none;
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 14px;
    margin: 1px var(--s2);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #9a6100;
  }
  .now::after {
    content: "";
    flex: 1;
    height: 1.5px;
    border-radius: 1px;
    background: #e9a93a;
  }
  .now span {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .now span::after {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #e9a93a;
  }
  :global(:root[data-mode="dark"]) .now {
    color: #e9a93a;
  }
  /* A day with nothing (today, the day picked): said quietly. */
  .none {
    margin: 0;
    padding: 2px var(--s2) 4px;
    font-size: var(--t-md);
    color: var(--muted);
  }
</style>
