<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K3: where the When card of a day opens (outside the day cards, whose
  // `content-visibility` would cut it), and the days' look while a line is carried over them.
  // - A line dropped on a day (itemdrag.svelte.ts `held`): its When card opens under its slip,
  //   which waits there, the time worked out where it was dropped (dayDrop.ts). Set moves it (ONE
  //   Undo step, "Moved to another day"; a late repeat moves this occurrence only, as its Late
  //   actions do) and its slip settles on its new place (out of sight there, a day of the strip
  //   far on: a toast says when it went, with Undo); Esc, ×, Cancel or a click away change
  //   nothing and the slip glides back to its line (the one it was carried from, a line shown
  //   twice). Its line gone or done meanwhile, or the Calendar closed: the card goes.
  // - "+ Add on Thursday" with no time typed (AddOnDay, `whenAsks`): the When card for the line
  //   still to be made (it goes too when the Calendar closes).
  // - While a line is carried over the days' strip, near its ends it scrolls on.
  // Nothing here at its making (the Calendar is rehearsed off the page): it shows only what was
  // asked of it, and, once the Calendar has first shown, a When card made out of sight in a calm
  // moment (the first real one smooth too).
  import { untrack } from "svelte";
  import WhenCard from "../WhenCard.svelte";
  import { store } from "../../lib/store.svelte";
  import { itemDrag, type Held } from "../../lib/itemdrag.svelte";
  import { whenAsks } from "../../lib/dropZone.svelte";
  import { dayOfKey, inRoom, overlaps, type Box, type WhenFields } from "../../lib/dayDrop";
  import { pickedAt } from "../../lib/calendar";
  import { liveLine } from "../../lib/keys";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { calmMoment } from "../../lib/calm";
  import { dayKey } from "../../lib/plan";
  import { formatDueInline } from "../../lib/time";
  import { t } from "../../lib/i18n.svelte";
  import { lineWords } from "../../lib/lineWords";
  import { ROOM, topRoom } from "../../lib/boardTop";
  import type { Item } from "../../lib/types";

  let held = $derived(itemDrag.held);
  /** The held line as the board has it now (its words or time changed meanwhile show). */
  let line = $derived(held ? (store.items.find((x) => x.id === held!.it.id) ?? null) : null);
  let open = $derived(!!held && !!line && line.done_at == null);
  // (Its line gone, or done meanwhile (from its notification): the card goes, nothing set.)
  $effect(() => {
    if (held && !open) close(false);
  });
  // (The Calendar closed under it: the same. "+ Add"'s card too: never left open, unseen, in the
  // Calendar out of sight, taking the next Esc on the board.)
  $effect(() => {
    if (store.calendar.open) return;
    if (held) close(false);
    if (whenAsks.ask) untrack(() => whenAsks.ask?.onClose(false));
  });

  /** Where its words are (looked at each frame as its slip moves): on `day` in the Calendar (the
   * layout showing; not a drawn later time), else the board's line (an Inbox line). Found once,
   * then kept while it is on the page (a look through the whole page each frame would be long). */
  function wordsOf(id: number, day: string | null, from: HTMLElement | null = null): () => HTMLElement | null {
    let el: HTMLElement | null = null;
    return () => {
      if (el?.isConnected) return el;
      el = null;
      // (Called off: the line it was carried from, while it is still there (the Deadlines card's,
      // not its copy on its day further down).)
      if (from?.isConnected && from.getClientRects().length && !from.closest("[data-away]")) return (el = from);
      if (day) {
        for (const zone of document.querySelectorAll<HTMLElement>(`[data-drop-day="${day}"]`)) {
          const w = zone.querySelector<HTMLElement>(`[data-drop-of="${id}"]:not(.ro) .text`);
          if (w?.getClientRects().length && !w.closest("[data-away]")) return (el = w);
        }
        // (A late line: on the Late card. Its day not drawn (far on): it settles where it waits.
        // Not there yet: the next frame.)
        const late = document.querySelector<HTMLElement>(`.calendar-place .late [data-drop-of="${id}"] .text`);
        return late?.getClientRects().length && !late.closest("[data-away]") ? (el = late) : null;
      }
      return (el = document.querySelector<HTMLElement>(`${liveLine(id)} .text, ${liveLine(id)} .idea-text`));
    };
  }
  /** The day it was given by its Set. */
  let setDay: string | null = null;
  function close(set: boolean) {
    const h = itemDrag.held;
    if (!h) return;
    const day = set ? setDay : h.it.due_at != null ? dayKey(h.it.due_at) : null;
    if (!set) return itemDrag.settle(false, wordsOf(h.it.id, day, h.from));
    // (Set: the Calendar shows the line in its new place in this frame; the slip settles onto
    // it from the next, never both in one long frame. Not in sight there: said.)
    const at = setAt;
    requestAnimationFrame(() => {
      if (itemDrag.held !== h) return;
      const find = wordsOf(h.it.id, day);
      itemDrag.settle(true, find);
      // (On a board the filter leaves out: the store said where it went, with "Show every board".)
      if (at != null && store.calendarShowsNote(h.it.note_id) && !inSight(find())) sayMoved(at);
    });
  }
  /** The time it was given by its Set. */
  let setAt: number | null = null;
  async function moved(it: Item, w: WhenFields) {
    setDay = dayKey(w.due_at);
    setAt = w.due_at;
    await store.reschedule(it, w, "Moved to another day", lateNow(it));
  }
  /** Calendar fix F7 (when L6): the line in its new place shows in the board's room, under its top
   * that stays (not a day of the strip further on, a day not drawn, under the fold). */
  function inSight(el: HTMLElement | null): boolean {
    const room = el?.closest<HTMLElement>(ROOM);
    if (!el || !room) return false;
    const b = room.getBoundingClientRect();
    return inRoom(el.getBoundingClientRect(), { top: Math.max(0, b.top + topRoom(room, 0)), bottom: Math.min(window.innerHeight, b.bottom) });
  }
  /** Moved out of sight: when it went, with Undo ("+ Add"'s "Added: …" for a day typed). */
  function sayMoved(at: number) {
    store.showToast(() => t("Moved to {when}", { when: formatDueInline(at, store.now) }), { label: () => t("Undo"), run: () => void store.undo() });
  }
  /** The slip waiting, on screen (as App draws it: 14 px right of and 10 px under its spot). The
   * card opens beside it; with no room but over it (a short window), the slip goes under it. */
  const slipBox = (h: Held): Box => {
    const left = h.x + 14;
    const top = h.y + 10;
    return { left, top, right: left + (h.size?.w ?? 160), bottom: top + (h.size?.h ?? 34) };
  };
  /** Late (its time gone, not done): a repeat moves this occurrence only. */
  const lateNow = (it: { due_at: number | null; done_at: number | null }) => it.due_at != null && it.done_at == null && it.due_at < Date.now();

  // ---- The days' strip scrolls on near its ends while a line is carried over it ----
  const EDGE = 36;
  $effect(() => {
    if (!itemDrag.item || !store.calendar.open) return;
    let raf = 0;
    const step = () => {
      raf = requestAnimationFrame(step);
      const days = document.querySelector<HTMLElement>(".calendar-place:not([data-away]) .strip .days");
      if (!days) return;
      const r = days.getBoundingClientRect();
      const x = itemDrag.x;
      const y = itemDrag.y;
      if (y < r.top || y > r.bottom || x < r.left || x > r.right) return;
      const by = x < r.left + EDGE ? -Math.ceil((r.left + EDGE - x) / 4) : x > r.right - EDGE ? Math.ceil((x - (r.right - EDGE)) / 4) : 0;
      if (!by) return;
      const was = days.scrollLeft;
      days.scrollLeft = was + by;
      if (days.scrollLeft !== was) itemDrag.recheck();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  });

  let ask = $derived(whenAsks.ask);

  // ---- Ready the first time ----
  /** The idle time the When card's warm-up asks for, ms. */
  const WARM_ROOM = 45;
  // (Once, in a calm moment after the Calendar first shows: a When card made out of sight for a
  // couple of frames, so the first real one comes in as smoothly as the next.)
  // (Last smoothness round, calendar L1: in a calm moment with room for all of it, ~20 ms at a slow
  // CPU, as the Calendar's own remake asks (App.svelte): with 8 ms, it ran over into the last frame
  // of the first opening, or into the click after it.)
  let warm = $state(false);
  let warmed = false;
  $effect(() => {
    if (warmed || !store.calendar.open || !calendarUi.settled) return;
    warmed = true;
    void calmMoment(() => !store.calendar.open || !calendarUi.settled, WARM_ROOM).then((d) => {
      if (!d || itemDrag.held || whenAsks.ask || !store.calendar.open || !calendarUi.settled) return void (warmed = false);
      warm = true;
      requestAnimationFrame(() => requestAnimationFrame(() => (warm = false)));
    });
  });
  const nothing = async () => {};
</script>

<div class="host">
  {#if open && held && line}
    {#key held.key}
      <WhenCard
        item={line}
        text={lineWords(line)}
        start={pickedAt(dayOfKey(held.day), held.hm)}
        near={slipBox(held)}
        onPlaced={(card) => (itemDrag.held = itemDrag.held && { ...itemDrag.held, under: overlaps(card, slipBox(itemDrag.held)) })}
        onSet={(w) => moved(held.it, w)}
        onClose={close}
      />
    {/key}
  {/if}
  {#if warm}<WhenCard ghost text="" start={store.now.getTime()} onSet={nothing} onClose={() => {}} />{/if}
  {#if ask}
    {#key ask.key}
      <WhenCard text={ask.text} start={ask.start} deadline={ask.deadline} near={ask.near} onSet={ask.onSet} onClose={ask.onClose} />
    {/key}
  {/if}
</div>

<style>
  /* (Where the cards are placed from: no room of its own.) */
  .host {
    position: relative;
    height: 0;
  }

  /* A day a carried line is over: outlined in the accent (as the mock's "drop" card); among its
     lines, a mark where it would go, gliding from gap to gap. */
  :global([data-drop-day]) {
    transition: outline-color 0.14s var(--ease-out);
    outline: 2px solid transparent;
    outline-offset: -2px;
  }
  /* (Above any day's own outline rule.) */
  :global(:root [data-drop-day][data-drop-on]) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  :global(.drop-mark) {
    position: absolute;
    left: 10px;
    right: 10px;
    height: 2px;
    margin-top: -1px;
    border-radius: 1px;
    background: var(--accent);
    opacity: 0;
    pointer-events: none;
    transition:
      top 0.14s var(--ease-out),
      opacity 0.12s;
  }
  :global(.drop-mark)::before {
    content: "";
    position: absolute;
    left: -3px;
    top: -2px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
  }
  :global(.drop-mark.on) {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    :global([data-drop-day]),
    :global(.drop-mark) {
      transition: none;
    }
  }
</style>
