<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K3: the When card. Everything a task's time has, on one card, as a draft: its day (a
  // month to pick it on, as the When calendar's), its time, Reminder or Deadline (and the
  // deadline's rhythm), and its repeat. Nothing is saved while it is open: Set gives the line all
  // of it at once, ONE Undo step (`onSet`: store.reschedule, or store.captureOn for a line not made
  // yet); Esc, ×, Cancel or a click away change nothing (`onClose(false)`).
  // It opens on the time it is given (a line carried to a day: the time worked out where it was
  // dropped; "+ Add on Thursday": 09:00, today the next whole hour; Pick a day…: the late line's
  // own), its day picked. Set waits for a change (a new line can always be set). An idea becomes a
  // task, and it says so. A repeat's later times follow its rule (RepeatFields, as a draft here).
  // The days are one Tab stop, as the When calendar's: the arrows go from day to day, Home / End
  // to the week's ends, Page Up / Page Down a month (Shift: a year), Enter or Space picks (Enter
  // on the day picked: Set); Enter in the time: Set.
  // In a board too short for it (a docked window with the Now card, the Inbox open), it opens over
  // the panel under the header instead (`lift`): a moment over the Now card and the entry line,
  // whole, rather than squeezed into the board's last few lines.
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import TimeField from "./TimeField.svelte";
  import RepeatFields from "./RepeatFields.svelte";
  import { store } from "../lib/store.svelte";
  import { WEEK_ORDER, dayLabel, hmOf, keepFrom, monthAt, monthGrid, monthIndex, monthTitle, moveDay, noonOf, pickedAt, sameDay } from "../lib/calendar";
  import { dayKey } from "../lib/plan";
  import { formatDueLong } from "../lib/time";
  import { repeatLabel } from "../lib/repeat";
  import { presetOf } from "../lib/rhythm";
  import { sameValue } from "../lib/calendarSettings";
  import { roving } from "../lib/gridkeys";
  import { guardSpot } from "../lib/cardPlace";
  import { pushLayer } from "../lib/layers";
  import { closeOnLeave, keepInView, modal } from "../lib/modal";
  import { crumbIn, crumbOut, fold, popSwap, stepIn, stepOut } from "../lib/motion";
  import { dayName, t } from "../lib/i18n.svelte";
  import { atPointer, type Point } from "../lib/rightclick.svelte";
  import { cardRoom, cardSpot, rhythmPick, tooShort, type Box, type WhenFields } from "../lib/dayDrop";
  import { ROOM, topRoom } from "../lib/boardTop";
  import { zoomOf } from "../lib/cardPlace";
  import { liftCard } from "../lib/whenLift";
  import { asideCorner } from "../lib/cornerAside.svelte";
  import type { Alarm, Item, PresetName, Repeat, RhythmChoice } from "../lib/types";

  let {
    item = null,
    text,
    start,
    deadline = false,
    at = null,
    near = null,
    opener = null,
    ghost = false,
    onPlaced,
    onSet,
    onClose,
  }: {
    /** Made out of sight only, once, to be ready (CalendarDrop): no keyboard, no layer, nothing
     * it does. */
    ghost?: boolean;
    /** The line (null: one not made yet, "+ Add"). */
    item?: Item | null;
    /** Its words, as they show. */
    text: string;
    /** The time it opens on (ms). */
    start: number;
    /** A new line typed with "!": a deadline. */
    deadline?: boolean;
    at?: Point | null;
    /** What it is about, on screen (a slip waiting on its day, "+ Add"'s field): it opens beside
     * it, never over it when there's room (dayDrop.ts `cardSpot`); `onPlaced` says where it went. */
    near?: Box | null;
    onPlaced?: (card: Box) => void;
    /** The button that opened it (a selector): a press there is its own (it closes it itself). */
    opener?: string | null;
    onSet: (w: WhenFields) => Promise<unknown>;
    /** Closed: `set`, by its Set (saved); else called off (nothing changed). */
    onClose: (set: boolean) => void;
  } = $props();
  const motion = { y: -4 };

  // (Its card, real or out of sight: `ghost`.)
  let cardEl = $state.raw(undefined as unknown as HTMLDivElement);
  let prevEl: HTMLButtonElement;

  // ---- The draft ----
  const begin = untrack(() => start);
  const own = untrack(() => item);
  let day = $state.raw<Date>(noonOf(begin));
  let focus = $state.raw<Date>(noonOf(begin));
  let time = $state(hmOf(begin));
  let alarm = $state<Alarm>(own ? own.alarm : untrack(() => deadline) ? "deadline" : "reminder");
  /** The deadline's rhythm: its own (null: Settings' default), or a preset picked here. */
  let rhythm = $state.raw<RhythmChoice | null>(own?.rhythm ?? null);
  const fallback = untrack(() => presetOf({ rhythm: null } as Item, store.settings));
  let preset = $derived<PresetName>(rhythm?.preset ?? fallback);
  /** Custom minutes are its own (set in its menu): kept, offered only when it has them. */
  const PRESETS: PresetName[] = own?.rhythm?.preset === "custom" ? ["gentle", "normal", "insistent", "custom"] : ["gentle", "normal", "insistent"];
  const PRESET_NAME = { gentle: "Gentle", normal: "Normal", insistent: "Insistent", custom: "Custom" } as const;
  let repeat = $state.raw<Repeat | null>(own?.repeat ?? null);
  let repeatOpen = $state(!!own?.repeat);

  let chosen = $derived(pickedAt(day, time));
  let fields = $derived<WhenFields>({ due_at: chosen, alarm, rhythm: alarm === "deadline" ? rhythm : null, repeat });
  /** (To the minute, as the When calendar: its seconds are no change.) */
  const ownAt = own?.due_at == null ? null : pickedAt(noonOf(own.due_at), hmOf(own.due_at));
  let changed = $derived(
    !own ||
      own.kind === "idea" ||
      chosen !== ownAt ||
      alarm !== own.alarm ||
      (alarm === "deadline" && !sameValue(rhythm ?? null, own.rhythm ?? null)) ||
      !sameValue(repeat ?? null, own.repeat ?? null),
  );

  // ---- The month ----
  /** The first month it goes back to: a year back, or the month it opened on when earlier. */
  const first = untrack(() => Math.min(monthIndex(store.now) - 12, monthIndex(new Date(begin))));
  let shown = $state(untrack(() => monthIndex(new Date(begin))));
  let dir = $state(1);
  let title = $derived(monthTitle(shown));
  let weeks = $derived.by(() => {
    const { year, month } = monthAt(shown);
    return monthGrid(year, month);
  });
  let todayKey = $derived(dayKey(store.now));
  let dayK = $derived(dayKey(day));
  let focusK = $derived(dayKey(focus));

  async function goTo(to: Date, keys: boolean, clamp = false) {
    if (monthIndex(to) < first) {
      if (!clamp) return;
      to = keepFrom(to, first);
      if (sameDay(to, focus)) return;
    }
    const m = monthIndex(to);
    if (m !== shown) {
      if (m === first && document.activeElement === prevEl) cardEl.focus({ preventScroll: true });
      dir = m > shown ? 1 : -1;
      shown = m;
    }
    focus = to;
    if (!keys) return;
    await tick();
    cardEl.querySelector<HTMLElement>(`.grid[data-month="${shown}"] [data-day="${dayKey(to)}"]`)?.focus({ preventScroll: true });
  }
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
    if ((e.key === "PageUp" || e.key === "PageDown") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      go(e.key === "PageUp" ? -1 : 1, e.shiftKey);
    }
  }

  // ---- Set, or nothing ----
  let ended = false;
  /** (Once: a second click finds nothing under it, as the When calendar's.) */
  async function set() {
    if (!changed || ended) return;
    ended = true;
    const guard = guardSpot(cardEl.getBoundingClientRect());
    let ok = false;
    try {
      await onSet($state.snapshot(fields) as WhenFields);
      ok = true;
    } finally {
      onClose(ok);
      guard.done();
    }
  }
  function cancel() {
    if (ended) return;
    ended = true;
    onClose(false);
  }
  function pickPreset(p: PresetName) {
    // (Its own minutes back, picked again after another rhythm.)
    rhythm = rhythmPick(p, own?.rhythm, rhythm);
  }

  // ---- Where it opens ----
  /** How tight it is laid out (cardPlace `fitLevel`: 0 at rest; 1 closer, its days smaller; 2
   * its name and when on one line, its days smaller still). */
  let fit = $state(0);
  /** As tight as it must be to fit its cap (`atPointer`'s, or the room beside `near`): its month
   * closer and its days smaller (1), then its name and when on one line too (2). (As cardPlace
   * `fitLevel`, in fewer layouts: a card well over its cap goes to 2 at once.) */
  function tighten(): number {
    const cap = parseFloat(cardEl.style.maxHeight);
    if (!(cap > 0)) return 0;
    const at = (level: number) => {
      cardEl.dataset.fit = String(level);
      return cardEl.scrollHeight - cap;
    };
    const over = at(0);
    if (over <= 0.5) return 0;
    if (over <= 36 && at(1) <= 0.5) return 1;
    at(2);
    return 2;
  }
  /** At `at`; beside `near` once its size is known (placed again before it is first drawn). */
  let place = $state.raw<Point | null>(untrack(() => at ?? (near ? { x: near.left, y: near.bottom + 10 } : null)));
  /** Calendar fix F7 (when M1): its layer over the panel, when the board was too short for it. */
  let lifted: HTMLElement | null = null;
  $effect(() => {
    let layer: HTMLElement | null = null;
    untrack(() => {
      if (ghost) return void tighten();
      const roomEl = cardEl.closest(ROOM) ?? document.documentElement;
      const host = cardEl.offsetParent as HTMLElement | null;
      const z = host ? zoomOf(host) : 1;
      // (The note sizes and "?" at the board's foot step aside while it is open: `asideCorner`.)
      let clear = roomOf(roomEl, true);
      // What it is about: beside it; at a point (Pick a day…), its button.
      let by = near;
      // (Too short for it whole even a little tighter: over the panel, under the header.)
      if (lacks(clear, z)) {
        const panel = cardEl.closest<HTMLElement>(".shell");
        layer = panel ? lift(panel, z) : null;
        if (layer) {
          lifted = layer;
          clear = roomOf(panel!, false);
          const head = panel!.querySelector(".chrome header")?.getBoundingClientRect();
          if (head?.height) clear.top = Math.max(clear.top, head.bottom);
          by ??= openerBox();
          cardEl.style.maxHeight = "";
        }
      }
      if (by) {
        const cap = (clear.bottom - clear.top - 16) / z;
        if (!(parseFloat(cardEl.style.maxHeight) <= cap)) cardEl.style.maxHeight = `${Math.max(160, cap).toFixed(1)}px`;
      }
      fit = tighten();
      if (!by) return;
      const w = cardEl.offsetWidth * z;
      const h = cardEl.offsetHeight * z;
      const spot = cardSpot(by, { w, h }, clear);
      place = spot;
      void tick().then(() => {
        if (!cardEl) return;
        // (Placed: its height as it is now, under the cap it was given there.)
        const r = cardEl.getBoundingClientRect();
        const now = cardEl.offsetHeight * z;
        const over = r.top + now - (clear.bottom - 8);
        if (over > 1) cardEl.style.maxHeight = `${Math.max(160, (now - over) / z).toFixed(1)}px`;
        onPlaced?.({ left: r.left, top: r.top, right: r.left + w, bottom: r.top + Math.min(now, now - over) });
      });
    });
    // (Its layer goes with it, once its leaving is over: the card in it too.)
    return () => layer?.remove();
  });
  /** The room it may take in `el` (the window's pixels): the board's under its top that stays
   * (`board`, clear of its edges as `keepInView` wants: dayDrop `cardRoom`), or the panel's. */
  function roomOf(el: Element, board: boolean) {
    return cardRoom(el.getBoundingClientRect(), board ? topRoom(el, 4) : null, window.innerWidth, window.innerHeight);
  }
  /** The room is too short for it whole even a little tighter (`fit` 1): its 8 px edges kept. */
  function lacks(room: Box, z: number): boolean {
    cardEl.dataset.fit = "1";
    const need = cardEl.scrollHeight;
    cardEl.dataset.fit = String(fit);
    return tooShort(need, room, z);
  }
  /** The button that opened it, on screen (Pick a day…: beside it, never over it): of the
   * buttons `opener` names (its line's ⋯ too, its copy on its day), the one it opened under. */
  function openerBox(): Box | null {
    const p = at;
    if (!p) return null;
    let best: Box | null = null;
    let far = 40;
    for (const el of opener ? document.querySelectorAll(opener) : []) {
      const r = el.getBoundingClientRect();
      const d = r.height ? Math.abs(r.bottom - p.y) + Math.max(0, r.left - p.x, p.x - r.right) : Infinity;
      if (d < far) [best, far] = [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, d];
    }
    return best ?? { left: p.x, top: p.y - 4, right: p.x + 1, bottom: p.y };
  }
  /** Out of the board, over the panel under the header (as big as there, the notes' size kept):
   * a layer of the panel's own (in the board's `.under`, so the note sizes still step aside),
   * the card moved into it. (Svelte keeps it as before: marks either side of it, where it was,
   * end its place there; its layer goes when it does.) */
  // (App-wide fix round, time M1: moving it drops the keyboard; the day picked takes it again,
  // lib/whenLift.ts.)
  function lift(panel: HTMLElement, z: number): HTMLElement | null {
    return liftCard(cardEl, panel, z);
  }

  $effect(() => {
    if (ghost) return;
    const away = (e: PointerEvent) => {
      const el = e.target as Element;
      if (cardEl.contains(el) || (opener && el.closest?.(opener))) return;
      cancel();
    };
    const popLayer = pushLayer(cancel);
    window.addEventListener("pointerdown", away, true);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
</script>

{#if ghost}
  <!-- (Made once out of sight, unseen and out of reach, so its first real opening is smooth.) -->
  <div class="card ghost" aria-hidden="true" inert bind:this={cardEl}>{@render inner()}</div>
{:else}
  <!-- (Its place, kept by these two marks when the card goes over the panel: `lift`.) -->
  <i class="mark" hidden></i>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Page Up / Page Down: the month) -->
  <!-- (`asideCorner`: the note sizes' A A A at the board's corner steps aside meanwhile.) -->
  <div
    class="card menu-open"
    use:asideCorner
    role="dialog"
    tabindex="-1"
    aria-label={t("Date and time of “{name}”", { name: text })}
    use:atPointer={{ at: place, motion, margin: 16 }}
    transition:popSwap|global={{ motion }}
    bind:this={cardEl}
    use:modal={{ initial: () => cardEl?.querySelector<HTMLElement>('[data-day][tabindex="0"]'), trap: false }}
    use:closeOnLeave={cancel}
    use:keepInView={[repeatOpen, alarm, repeat?.freq]}
    data-fit={fit}
    onkeydown={keys}
  >
    {@render inner()}
  </div>
  <i class="mark" hidden></i>
{/if}

{#snippet inner()}
  <div class="top">
    <span></span>
    <span class="label">{t("When")}</span>
    <button class="icon" aria-label={t("Close")} data-tip={t("Close")} data-tip-keys="Esc" onclick={cancel}><Icon name="close" size={14} /></button>
  </div>
  <p class="what">
    <span class="name">{text}</span>
    <span class="chosen" aria-live="polite">{formatDueLong(chosen, store.now)}</span>
    {#if own?.kind === "idea"}<span class="becomes">{t("Becomes a task")}</span>{/if}
  </p>

  <div class="month">
    <button class="icon" aria-label={t("Previous month")} data-tip={t("Previous month")} data-tip-keys="Page Up" disabled={shown <= first} bind:this={prevEl} onclick={() => go(-1)}><Icon name="chev-left" size={14} stroke={2.2} /></button>
    <span class="title">
      <span class="visually-hidden" aria-live="polite">{title}</span>
      {#key shown}<span class="t" aria-hidden="true" in:crumbIn out:crumbOut>{title}</span>{/key}
    </span>
    <button class="icon" aria-label={t("Next month")} data-tip={t("Next month")} data-tip-keys="Page Down" onclick={() => go(1)}><Icon name="chev-right" size={14} stroke={2.2} /></button>
  </div>
  <div class="days" aria-hidden="true">
    {#each WEEK_ORDER as d (d)}<span>{dayName(d)}</span>{/each}
  </div>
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

  <div class="opts">
    <div class="line">
      <TimeField value={time} label={t("Time")} variant="menu" onChange={(v) => (time = v)} onEnter={() => void set()} />
      <div class="kinds" role="radiogroup" aria-label={t("Kind of reminder")} use:roving>
        <button role="radio" aria-checked={alarm !== "deadline"} class:on={alarm !== "deadline"} onclick={() => (alarm = "reminder")}><Icon name="bell" size={13} /><span>{t("Reminder")}</span></button>
        <button role="radio" aria-checked={alarm === "deadline"} class:on={alarm === "deadline"} onclick={() => (alarm = "deadline")}><Icon name="hourglass" size={13} /><span>{t("Deadline")}</span></button>
      </div>
    </div>
    {#if alarm === "deadline"}
      <div class="fold" transition:fold>
        <div class="tabs" role="radiogroup" aria-label={t("Rhythm")} use:roving>
          {#each PRESETS as p (p)}
            <button role="radio" class:on={preset === p} aria-checked={preset === p} onclick={() => pickPreset(p)} data-label={t(PRESET_NAME[p])}>{t(PRESET_NAME[p])}</button>
          {/each}
        </div>
      </div>
    {/if}
    <button class="head-btn" aria-expanded={repeatOpen} onclick={() => (repeatOpen = !repeatOpen)}>
      <span class="label">{t("Repeat")}</span>
      <span class="current">{repeat ? repeatLabel(repeat) : t("Never")}<Icon name={repeatOpen ? "chev-up" : "chev-down"} size={13} stroke={2.2} /></span>
    </button>
    {#if repeatOpen}<div class="fold" transition:fold><RepeatFields value={repeat} due={chosen} onChange={(r) => (repeat = r)} /></div>{/if}
  </div>

  <div class="foot">
    <button class="small" onclick={cancel}>{t("Cancel")}</button>
    <button class="small strong" disabled={!changed} onclick={set}>{t("Set")}</button>
  </div>
{/snippet}

<style>
  /* (As the When calendar's card, measure for measure: the same month and days.) */
  .card {
    position: absolute;
    top: 0;
    left: 0;
    width: 300px;
    max-width: calc(100vw - 40px); /* (as ItemMenu's) */
    z-index: 40;
    padding: var(--s3);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 0 0;
    cursor: default;
    text-align: left;
    outline: none;
  }
  .card.ghost {
    left: -10000px;
    visibility: hidden;
    pointer-events: none;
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
  }
  .top .label {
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
  .chosen {
    max-width: 100%;
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    color: var(--soft);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* (An idea given a time: said, quietly.) */
  .becomes {
    font-size: var(--t-xs);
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
  /* (Room kept for six weeks: ‹ › never makes the card jump.) */
  .stage {
    position: relative;
    min-height: 167px;
  }
  .grid {
    display: block;
    width: 100%;
    border-collapse: collapse;
  }
  .grid tbody {
    display: grid;
    gap: 1px;
  }
  .grid td {
    display: grid;
    place-items: center;
    padding: 0;
    height: 27px;
    outline: none;
  }
  .grid td[data-day] {
    cursor: pointer;
  }
  .day {
    width: 26px;
    height: 26px;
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
  td:focus-visible > .day {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  td:focus-visible > .day.today {
    outline-offset: 3.5px;
  }

  /* Its time, Reminder or Deadline, and its repeat: under a rule as wide as the card. */
  .opts {
    display: flex;
    flex-direction: column;
    margin: var(--s2) calc(-1 * var(--s3)) 0;
    padding: var(--s3) var(--s3) 0;
    border-top: 1px solid var(--line);
  }
  .line {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }
  .kinds {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .kinds button {
    flex: 1 1 auto;
    min-width: 0;
    height: 24px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font-size: var(--t-sm);
    color: var(--soft);
    white-space: nowrap;
    cursor: pointer;
  }
  .kinds button span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .kinds button.on,
  .tabs button.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  .fold {
    padding-top: var(--s2);
  }
  .tabs {
    display: grid;
    /* (By its words, so « Sur mesure » stays on one line.) */
    grid-auto-columns: auto;
    grid-auto-flow: column;
    gap: 2px;
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .tabs button {
    height: 24px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    white-space: nowrap;
    cursor: pointer;
    display: grid;
    place-items: center;
    /* (Its two rows, the word and the unseen bold one, held together in the middle.) */
    align-content: center;
  }
  /* (Room for the word in bold, so picking one doesn't nudge its neighbours, as RepeatFields.) */
  .tabs button::after {
    content: attr(data-label);
    height: 0;
    font-weight: 600;
    visibility: hidden;
    overflow: hidden;
  }
  .head-btn {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--s3);
    width: 100%;
    margin-top: var(--s2);
    padding: 4px 2px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .current {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-base);
    color: var(--muted);
  }
  .head-btn:hover .current {
    color: var(--soft);
  }
  /* Cancel and Set, under a rule; in a board too short for all of it (it scrolls inside itself),
     pinned at its foot, always in sight. */
  .foot {
    position: sticky;
    bottom: calc(-1 * var(--cap-pad-bottom, 0px));
    z-index: 3;
    display: flex;
    justify-content: flex-end;
    gap: var(--s2);
    margin: var(--s3) calc(-1 * var(--s3)) calc(-1 * var(--cap-pad-bottom, 0px));
    padding: var(--s3) var(--s3) var(--cap-pad-bottom, 0px);
    border-top: 1px solid var(--line);
    background: var(--card);
  }
  .small {
    flex: none;
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font-size: var(--t-sm);
    font-weight: 500;
    cursor: pointer;
  }
  .small:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--ink) 22%, var(--line));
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
  /* Tighter in a short board (`fit` 1 and up): the month closer, its days smaller. */
  .card:not([data-fit="0"]) .what {
    margin-top: 2px;
  }
  .card:not([data-fit="0"]) .month {
    margin: var(--s2) -2px 2px;
  }
  .card:not([data-fit="0"]) .grid tbody {
    gap: 0;
  }
  .card:not([data-fit="0"]) .grid td {
    height: 24px;
  }
  .card:not([data-fit="0"]) .stage {
    min-height: 144px;
  }
  .card:not([data-fit="0"]) .day {
    width: 23px;
    height: 23px;
  }
  .card:not([data-fit="0"]) .opts,
  .card:not([data-fit="0"]) .foot {
    margin-top: var(--s2);
    padding-top: var(--s2);
  }
  .card:not([data-fit="0"]) .head-btn {
    margin-top: 4px;
  }
  /* (2) Its name and when on one line (when is never cut: the name gives way; an idea's "Becomes
     a task" a small tag after it), its days smaller still, and its time, Reminder or Deadline and
     Repeat above the month: what it was given always in sight, whatever is cut at its foot. */
  /* (One column, each part as tall as it is: the card scrolls, nothing in it is squeezed. A grid,
     not a flex column: one cut short there starts its parts above its top, out of reach.) */
  .card[data-fit="2"] {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .card[data-fit="2"] .top,
  .card[data-fit="2"] .what {
    order: -2;
  }
  .card[data-fit="2"] .opts {
    order: -1;
    margin-bottom: var(--s2);
    padding-bottom: var(--s2);
    border-bottom: 1px solid var(--line);
  }
  .card[data-fit="2"] .month {
    margin-top: 0;
  }
  .card[data-fit="2"] .what {
    flex-direction: row;
    justify-content: center;
    align-items: baseline;
    gap: 6px;
  }
  .card[data-fit="2"] .name {
    flex: 0 1 auto;
  }
  .card[data-fit="2"] .chosen {
    flex: none;
  }
  .card[data-fit="2"] .chosen::before {
    content: "· ";
  }
  .card[data-fit="2"] .becomes {
    flex: none;
    align-self: center;
    padding: 1px 6px;
    border-radius: 5px;
    background: var(--chip);
    color: var(--soft);
    line-height: 1.3;
  }
  .card[data-fit="2"] .days span {
    line-height: 16px;
  }
  .card[data-fit="2"] .grid td {
    height: 22px;
  }
  .card[data-fit="2"] .stage {
    min-height: 132px;
  }
  .card[data-fit="2"] .day {
    width: 21px;
    height: 21px;
  }
  @media (prefers-reduced-motion: reduce) {
    .day {
      transition: none;
    }
  }
</style>
