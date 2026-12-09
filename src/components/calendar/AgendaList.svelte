<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Agenda: the day picked and the 30 days after it, each on a card, 30 more as its end comes
  // in sight. A day with nothing is left out, but today and the day picked ("Nothing planned").
  // - A narrow board: a list of days, the Late card first (what is still to do with its time
  //   passed, oldest first, with Today / Tomorrow / Pick a day… and "Move all to today"; kept on
  //   top whatever day is picked). Another day picked: the list turns as the Week's page does
  //   (fading, a little to the side it leaves by, then back in from the other), its days kept
  //   (those it still shows are not made again: only the new ones).
  // - A wide board (its width, agendaView.ts `columnsFor`): the days side by side, in columns as
  //   wide as the strip above them, read left to right in date order: three columns with the day
  //   before the picked one at its left and the day after at its right, or two from the picked
  //   day. Every line shows. The Late lines are in the bar's "n late" (CalendarBar). Each card is
  //   placed where its column has room (agendaView.ts `placeCards`, from the cards' heights as
  //   laid out), so another day picked among those drawn (a day in the strip, a week on) only
  //   moves them: they glide to their new places, those that leave fading where they were, those
  //   that come fading in. A day further away: the days slide in from its side. The board
  //   widened or narrowed past a step: the columns cross-fade.
  // Drawn a slice at a time (agendaView.ts `sliceEnd`): a screen's worth at once, the days below
  // it a few each frame, so no frame is long; on cards, as the Calendar comes into sight or a new
  // page comes, the picked day's column first and the others a frame later each (while it is
  // still transparent, coming in: never seen arriving). The paths are folded to one room, a
  // column's width (one measure for all the lines).
  // (Calendar K4: while another layout shows, the Agenda waits out of sight: as when the Calendar
  // does, it never glides nor slides then, `calendarUi.sees`; it reads its lines as they were then,
  // `calendarUi.sourceOf`.)
  // Other boards shown, a filter picked: the days are drawn again in place, the lines still shown kept (only those that come are made, a slice a frame, the days
  // below as they were until then); on cards they glide to their new places.
  import { tick, untrack } from "svelte";
  import DayCard from "./DayCard.svelte";
  import LateList from "./LateList.svelte";
  import CalendarEmpty from "./CalendarEmpty.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi, keysHome } from "../../lib/calendarUi.svelte";
  import { onlyChanges } from "../../lib/onlyChanges.svelte";
  import { agendaLines, byDay, type AgendaLine, type AgendaSource } from "../../lib/agenda";
  import { drawnOf, firstShown, keepDays, keepLines, keepPathSource, keptLead, listDays, listRange, placeCards, sliceEnd, sliceNew, withTail, FIRST_LINES, LIST_DAYS, LIST_MORE, MORE_MAX, SLICE_LINES, type ListDay } from "../../lib/agendaView";
  import { calendarNames } from "../../lib/calendarSettings";
  import { sliceAway, AWAY_LINES } from "../../lib/awayWork";
  import { quietLines } from "../../lib/lineCrowd";
  import { dayKey } from "../../lib/plan";
  import { placeIn, placeOut, reduced } from "../../lib/motion";
  import { NOT_OFF, quietOut } from "../../lib/shield";
  import { t } from "../../lib/i18n.svelte";

  /** The day picked (the store's; as it was while another layout shows). */
  let pickedMs = $derived(calendarUi.dayOf("agenda"));
  // (Fix F5: the day the days are drawn from: the day picked, a moment later on the list, once its
  // page has turned out.)
  let listMs = $state(untrack(() => calendarUi.dayOf("agenda")));
  let picked = $derived(new Date(listMs));
  let pickedKey = $derived(dayKey(listMs));
  // (Full audit, speed M1: what the lines are read from, held while another layout shows.)
  let src = $derived(calendarUi.sourceOf("agenda"));
  // (Smooth round G5: the time, the Names and the paths each read through `onlyChanges`, so a
  // day picked, a layout chosen or a setting written never wakes every line: only what changed.)
  const nowOf = onlyChanges(() => calendarUi.nowOf("agenda"));
  let nowMs = $derived(nowOf.now);
  let now = $derived(new Date(nowMs));
  let todayKey = $derived(dayKey(now));
  const namesOf = onlyChanges(() => calendarNames(store.settings));
  let names = $derived(namesOf.now);
  let cols = $derived(calendarUi.cols);
  let from = $derived(firstShown(picked, cols));

  // (30 more days each time the list's end comes in sight; back to 30 when another day is picked,
  // and once the Calendar is out of sight.)
  let more = $state(0);
  /** The days drawn, as last drawn (read as another day is picked, before it is drawn). */
  let shownKeys: string[] = [];
  $effect.pre(() => {
    void pickedKey;
    void calendarUi.sees("agenda");
    untrack(() => (more = 0));
  });
  // (Each line kept as it was when nothing of it changed: the clock's tick redraws nothing.)
  let linesWere: AgendaLine[] = [];
  let lines = $derived((linesWere = keepLines(linesWere, agendaLines(src, listRange(from, more), nowMs))));
  // (Each day kept as it was while its lines are the same: another day picked redraws none of them.)
  let daysWere: ListDay[] = [];
  let days = $derived((daysWere = keepDays(daysWere, listDays(byDay(lines), from, LIST_DAYS + more * LIST_MORE, now, picked, cols === 3))));
  // (What the lines' places are read from: the same while no place, note or Inbox changed.)
  let pathsWere: AgendaSource | null = null;
  const pathsOf = onlyChanges(() => (pathsWere = keepPathSource(pathsWere, src)));
  let paths = $derived(pathsOf.now);
  // (Smooth round G5, S19: held while another layout shows, calendarUi.svelte.ts `lateOf`.)
  let late = $derived(calendarUi.lateOf("agenda"));
  // (Calendar K2b: nothing to show at all, in the space or on the boards picked: said calmly in the
  // days' place, calendarUi.svelte.ts `empty`. Looked at only when these days have nothing.)
  let empty = $derived(!lines.length && !late.length ? calendarUi.empty : null);
  // (The Late card gone, none late any more, with the keyboard in it: the keyboard goes to the day
  // picked.)
  let lateSlot = $state<HTMLElement>();
  $effect.pre(() => {
    if (!late.length) untrack(() => lateSlot?.contains(document.activeElement) && void tick().then(keysHome));
  });

  // ---- Which days show, and how they come ----
  // The list: one page, its days kept (another day picked: it turns, Fix F5). The cards: the same
  // page while the day picked is among those drawn (they glide), a new one past them (it slides)
  // or when the columns change (it cross-fades).
  let page = $state(0);
  // (Calendar K2b: other boards shown, a filter picked or changed: the days drawn again. Fix F5: in
  // place, a slice at a time, never every line made in one frame. Other names beside the lines
  // redraw nothing: every line has them all, the Calendar's `data-names` shows one, Fix F3.)
  let showsKey = $derived(src.boards ? [...src.boards].sort().join() : "*");
  let wasShows = untrack(() => showsKey);
  let pageKey = $derived(cols === 1 ? "1" : `${cols}:${page}`);
  /** Which way the days slide when another day is picked: from the right for a later one. */
  let dir = $state(1);
  /** Why the page changes: another day, or other columns (cross-fade). */
  let why: "day" | "cols" = "day";
  /** The cards moving to their new places (another day picked among them, another filter). */
  let gliding = $state(false);
  let glideTimer: ReturnType<typeof setTimeout> | undefined;
  let wasCols = untrack(() => cols);
  /** (In sight as last looked at: the Agenda coming into sight with another day turns no page, it
   * comes with it.) */
  let seenWas = untrack(() => calendarUi.sees("agenda"));

  // ---- A slice at a time ----
  // (Another day picked among the cards: those drawn stay, only the new ones come a slice at a
  // time. Fix F5: on the list, and for another filter, the same: what is drawn stays, `sliceNew`.)
  let drawn = $state(untrack(() => sliceEnd(days, 0, FIRST_LINES)));
  /** (Another filter: the days drawn before, kept below the new ones until the slices reach them.) */
  let tail = $state.raw<ListDay[]>([]);
  let shownDays = $derived(withTail(days, drawn, tail));
  /** The days as last drawn (what is in the page now). */
  let shownWere: ListDay[] = [];
  $effect(() => {
    shownWere = shownDays;
    shownKeys = shownDays.map((x) => x.key);
  });
  $effect.pre(() => {
    const d = pickedMs;
    const c = cols;
    const k = showsKey;
    const seeing = calendarUi.sees("agenda");
    untrack(() => {
      const wasSeeing = seenWas;
      seenWas = seeing;
      if (c !== wasCols) {
        wasCols = c;
        wasShows = k;
        listMs = d;
        why = "cols";
        tail = [];
        drawn = sliceEnd(days, 0, FIRST_LINES);
        return;
      }
      if (k !== wasShows) {
        wasShows = k;
        redrawn(wasSeeing);
      }
      if (d === listMs || turning) return;
      dir = d > listMs ? 1 : -1;
      why = "day";
      tail = [];
      // (The days drawn until now: `shownKeys` is still theirs here, before the new day is drawn.)
      const had = new Set(shownKeys);
      if (c > 1) {
        listMs = d;
        if (had.has(dayKey(d)) && calendarUi.sees("agenda")) {
          drawn = keptLead(days, had, SLICE_LINES);
          glide();
          return;
        }
        page += 1;
        drawn = sliceEnd(days, 0, FIRST_LINES);
        return;
      }
      if (calm() && wasSeeing && pageEl) return turn();
      const was = drawnOf(shownWere);
      listMs = d;
      drawn = sliceNew(days, 0, FIRST_LINES, was);
    });
  });
  $effect(() => {
    calendarUi.drawn = drawn >= days.length;
  });

  /** Another filter, other boards: drawn again in place (what is drawn stays; the
   * days below as they were until the slices reach them). On cards, they glide to their places; on
   * the list, it fades back in from a little faded, so the change is seen. */
  function redrawn(wasSeen: boolean) {
    const was = shownWere;
    tail = was;
    drawn = sliceNew(days, 0, FIRST_LINES, drawnOf(was));
    // (Coming into sight with it: it comes with its pane, no motion of its own.)
    if (!calm() || !wasSeen) return;
    if (cols > 1) return glide();
    const el = pageEl;
    if (!el || reduced()) return;
    coming?.cancel();
    coming = el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
  }
  /** The cards in sight glide to their new places. */
  function glide() {
    gliding = !reduced();
    if (gliding) seen = inSight(placedWas, placed);
    clearTimeout(glideTimer);
    glideTimer = setTimeout(() => (gliding = false), 520);
  }

  // ---- The list turns (Fix F5, speed M4) ----
  // Another day picked on the list: its page goes, sliding a little to the side it leaves by and
  // fading, and comes back in from the other with the new day's days (WeekView's page turn). Those
  // still shown were kept, so only the new ones are made, between the two. One page, never two at
  // once. (While it turns, `data-turning` says so: the keyboard waits for the day to show.)
  let pageEl = $state<HTMLElement>();
  let turning = false;
  /** (The page's motion coming in, stopped if it turns again meanwhile: never `getAnimations`.) */
  let coming: Animation | null = null;
  const TURN_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  function turn() {
    const el = pageEl!;
    turning = true;
    const quick = reduced();
    const by = dir;
    coming?.cancel();
    el.dataset.turning = "";
    const out = el.animate(quick ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-by * 24}px)` }], { duration: quick ? 80 : 110, easing: "ease-in", fill: "forwards" });
    const swap = () => {
      turning = false;
      // (The day as it is now: picked again meanwhile, the latest.)
      const to = calendarUi.dayOf("agenda");
      const d = to > listMs ? 1 : to < listMs ? -1 : by;
      if (to !== listMs && cols === 1) {
        const was = drawnOf(shownWere);
        listMs = to;
        dir = d;
        drawn = sliceNew(days, 0, FIRST_LINES, was);
      }
      void tick().then(() => {
        out.cancel();
        delete el.dataset.turning;
        if (!el.isConnected || !calm()) return;
        coming = el.animate(d && !quick ? [{ opacity: 0, transform: `translateX(${d * 32}px)` }, { opacity: 1, transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], { duration: quick ? 140 : 260, easing: TURN_EASE, fill: "backwards" });
      });
    };
    void out.finished.then(swap, swap);
  }

  // ---- On cards: a column at a time ----
  /** The columns in the order they are drawn: the picked day's first (agendaView.ts `firstShown`:
   * the middle one on three). */
  const ORDER: Record<number, number[]> = { 1: [0], 2: [0, 1], 3: [1, 0, 2] };
  /** How many of them show yet (the others wait, not laid out: `display: none`). */
  let colsIn = $state(3);
  let colsFrame = 0;
  function stageCols() {
    cancelAnimationFrame(colsFrame);
    colsIn = 1;
    const more = () =>
      (colsFrame = requestAnimationFrame(() => {
        colsIn += 1;
        if (colsIn < 3) more();
      }));
    // (The first frames with the picked day's column alone (its lines are laid out in the second,
    // as a card coming into sight is), then one more column a frame.)
    colsFrame = requestAnimationFrame(() => (colsFrame = requestAnimationFrame(more)));
  }
  // (Each time it comes into sight, and each new page.)
  $effect.pre(() => {
    void pageKey;
    if (calendarUi.sees("agenda") && cols > 1) untrack(stageCols);
  });
  $effect(() => () => cancelAnimationFrame(colsFrame));
  const waits = (i: number) => cols > 1 && ORDER[cols].indexOf(i % cols) >= colsIn;
  /** (Beside the picked day's column: once there, it fades in, should the Calendar already show.) */
  const side = (i: number) => cols > 1 && ORDER[cols].indexOf(i % cols) > 0;
  $effect(() => {
    if (drawn >= days.length) return void (tail.length && (tail = []));
    // (App-wide fix round, speed M11: out of sight, small slices in idle moments, in turn with the
    // other lists', lib/awayWork.ts.)
    // (Last smoothness round: the lines a slice brings into the cards kept from before (another
    // filter) arrive as they are, below what shows, never folding in: `quietLines`, once the slice
    // is asked for, in the same change.)
    const slice = (n: number) => {
      drawn = sliceNew(days, drawn, n, drawnOf(shownWere));
      quietLines();
    };
    if (!calendarUi.shown) return sliceAway(() => slice(AWAY_LINES));
    const f = requestAnimationFrame(() => slice(SLICE_LINES));
    return () => cancelAnimationFrame(f);
  });

  const fadeIn = (_n: Element) => ({ delay: 90, duration: 220, css: (t: number) => `opacity:${t.toFixed(3)}` });
  const fadeOut = (_n: Element) => ({ duration: 160, css: (t: number) => `opacity:${t.toFixed(3)}` });
  // (Out of sight, or while it slides in, opening: at once, never a motion inside that motion.)
  const calm = () => calendarUi.sees("agenda") && calendarUi.settled;
  const pageIn = (node: Element, p: { dir: number }) => (!calm() ? { duration: 0 } : why === "cols" ? fadeIn(node) : placeIn(node, p));
  const pageOut = (node: Element, p: { dir: number }) => (!calm() ? { duration: 0 } : why === "cols" ? fadeOut(node) : placeOut(node, p));
  // (Smooth round G5: its Late card catching up as the Agenda comes in place of another layout
  // (it was held, `lateOf`): at once, never a fade inside the switch's, as the Month does.)
  let steady = false;
  $effect(() => {
    steady = calendarUi.sees("agenda") && calendarUi.settled;
  });
  const lateIn = (node: Element) => (steady && calm() ? fadeIn(node) : { duration: 0 });
  const lateOut = (node: Element) => (steady && calm() ? fadeOut(node) : { duration: 0 });
  // (A card that comes or goes while they glide: it fades in, rising a little, or fades where it
  // was. Its place is its `transform`: its own motion is a `translate`, apart.)
  const cardIn = (_n: Element) => (gliding ? { delay: 160, duration: 260, css: (t: number, u: number) => `opacity:${t.toFixed(3)};translate:0 ${(u * 8).toFixed(2)}px` } : { duration: 0 });
  const cardOut = (_n: Element) => (gliding ? { duration: 180, css: (t: number) => `opacity:${t.toFixed(3)}` } : { duration: 0 });
  /** (Gliding: those in sight move with a transition of their own, set on them alone: nothing
   * else is restyled.) */
  const GLIDE_T = "transform 0.42s var(--ease-glide)";

  // ---- The width: the columns, and the paths' room ----
  // (The width: CalendarView's, the same as the list's.)
  const GAP = 16;
  let width = $derived(calendarUi.width);
  let chrome = $state(124);
  let colW = $derived(cols > 1 ? (width - GAP * (cols - 1)) / cols : width);
  let room = $derived(width ? Math.max(0, colW - chrome) : 0);
  let pagesEl = $state<HTMLElement>();
  // (Measured from the first line laid out, and again when the notes' size changes.)
  // (App-wide fix round, speed H1: again only while it shows: out of sight, a read here lays out
  // the whole hidden Agenda for nobody (159 ms at 4×). Its size changed meanwhile, it measures as
  // it shows next, laid out then anyway. The first measure, as it is made, wherever it is.)
  // (App-wide fix round, speed M11: read once the frame is drawn, as the Month does: read as the
  // list is made, out of sight at start-up, it laid the whole Calendar out in the middle of it.)
  let chromeAt = "";
  let measuring = false;
  $effect(() => {
    const at = `${store.zoom}`;
    void drawn;
    const seen = calendarUi.sees("agenda");
    untrack(() => {
      if (at === chromeAt || measuring || !pagesEl || (chromeAt && !seen)) return;
      measuring = true;
      requestAnimationFrame(() =>
        setTimeout(() => {
          measuring = false;
          // (Changed meanwhile, or not there yet: the next change tries again.)
          if (at !== `${store.zoom}` || !pagesEl?.isConnected) return;
          const b = pagesEl.querySelector<HTMLElement>(`.page${NOT_OFF} .line .body`);
          const card = b?.closest<HTMLElement>(".card");
          if (!b?.clientWidth || !card?.clientWidth) return;
          chrome = card.clientWidth - b.clientWidth;
          chromeAt = at;
        }),
      );
    });
  });

  // ---- Where the cards go ----
  /** The cards that glide: in sight where they were, or where they go. */
  let seen = $state.raw(new Set<string>());
  /** Where the cards were, as last drawn. */
  let placedWas: ReturnType<typeof placeCards> | null = null;
  $effect(() => {
    placedWas = placed;
  });
  /** The cards in sight in either placing (a screen's margin over and under it). */
  function inSight(a: ReturnType<typeof placeCards> | null, b: ReturnType<typeof placeCards> | null): Set<string> {
    const out = new Set<string>();
    const board = pagesEl?.querySelector<HTMLElement>(`.page${NOT_OFF} .board`);
    const sc = pagesEl?.closest(".scroll");
    if (!board || !sc) return out;
    const z = store.zoom || 1;
    const top = board.getBoundingClientRect().top;
    const v = sc.getBoundingClientRect();
    const margin = v.height * 0.5;
    for (const p of [a, b])
      for (const [k, at] of p?.at ?? []) {
        const y = top + at.y * z;
        if (y < v.bottom + margin && y + (heights.get(k) ?? 150) * z > v.top - margin) out.add(k);
      }
    return out;
  }
  // Their heights as laid out (one observer for all of them: read after the layout, before the
  // paint, so a card is first painted where it goes).
  let heights = $state.raw(new Map<string, number>());
  let placed = $derived(
    cols > 1
      ? placeCards(
          shownDays.map((d) => d.key),
          heights,
          cols,
          colW,
          GAP,
        )
      : null,
  );
  const sizes =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((es) => {
          let next: Map<string, number> | null = null;
          for (const e of es) {
            const k = (e.target as HTMLElement).dataset.day;
            const h = e.borderBoxSize?.[0]?.blockSize ?? (e.target as HTMLElement).offsetHeight;
            // (Out of sight, not laid out: nothing to go by.)
            if (!k || !h || heights.get(k) === h) continue;
            (next ??= new Map(heights)).set(k, h);
          }
          if (!next) return;
          // (Days long gone forgotten: only those drawn are kept once there are many.)
          if (next.size > 200) for (const k of [...next.keys()]) if (!shownKeys.includes(k)) next.delete(k);
          heights = next;
        });
  function sized(node: HTMLElement) {
    sizes?.observe(node);
    return { destroy: () => sizes?.unobserve(node) };
  }
  $effect(() => () => sizes?.disconnect());

  /** The list's end in sight (with a screen to spare): 30 more days, and again while it still is
   * (a quiet month is short), up to a year on. Only once the opening's slide is over and the list
   * is all drawn. */
  function sentinel(node: HTMLElement, _on: unknown) {
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && more < MORE_MAX && (more += 1), { root: node.closest(".scroll"), rootMargin: "0px 0px 600px 0px" });
    io.observe(node);
    return {
      // (Looked at again once the days are in: observing anew says at once whether it still shows.)
      update: () => (io.unobserve(node), io.observe(node)),
      destroy: () => io.disconnect(),
    };
  }
</script>

{#snippet day(d: (typeof days)[number])}
  <DayCard day={d} {now} today={d.key === todayKey} picked={d.key === pickedKey} {names} {room} {paths} />
{/snippet}

<div class="agenda" aria-label={t("Agenda")} role="region">
  {#if cols === 1 && late.length}
    <div class="late-slot" bind:this={lateSlot} use:quietOut in:lateIn out:lateOut>
      <!-- (Once none is late, the lines as they were leave with the card.) -->
      <LateList lines={calendarUi.lateShownOf("agenda")} {names} {room} {paths} layout="agenda" />
    </div>
  {/if}
  {#if empty}
    <div class="empty-slot" in:lateIn out:lateOut><CalendarEmpty {empty} /></div>
  {/if}
  <div class="pages" bind:this={pagesEl} style:display={empty ? "none" : null}>
    {#key pageKey}
      <div class="page" class:cards={cols > 1} bind:this={pageEl} use:quietOut in:pageIn={{ dir }} out:pageOut={{ dir }}>
        {#if cols === 1}
          {#each shownDays as d (d.key)}{@render day(d)}{/each}
        {:else}
          <div class="board" class:staging={colsIn < 3} style:height={`${placed?.height ?? 0}px`}>
            {#each shownDays as d, i (d.key)}
              {@const at = placed?.at.get(d.key)}
              <div
                class="slot"
                class:wait={waits(i)}
                class:side={side(i)}
                data-day={d.key}
                style:width={`${colW}px`}
                style:transform={at ? `translate(${at.x}px, ${at.y}px)` : null}
                style:transition={gliding && seen.has(d.key) ? GLIDE_T : null}
                use:sized
                in:cardIn
                out:cardOut
              >
                {@render day(d)}
              </div>
            {/each}
          </div>
        {/if}
        {#if calendarUi.settled && drawn >= days.length}
          <div class="more" use:sentinel={more} aria-hidden="true"></div>
        {/if}
      </div>
    {/key}
  </div>
</div>

<style>
  .agenda {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  /* The old days and the new ones share the place while one goes and the other comes. */
  .pages {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .page {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  .page.cards {
    gap: 0;
  }
  /* Side by side: each card where its column has room, together as wide as the strip above them.
     (A card far out of sight is laid out only as it nears, as on the list: until then its height
     is a guess, or as it was last seen, and those under it in its column move once it is known,
     before they are seen.) */
  .board {
    position: relative;
  }
  .slot {
    position: absolute;
    top: 0;
    left: 0;
  }
  /* (Another day picked: those in sight, before or after, glide to their new places, as the notes
     glide on the board, `GLIDE_T`; the others are there at once.) A column still to come: not
     laid out yet. */
  .slot.wait {
    display: none;
  }
  .board.staging .slot.side {
    animation: col-in 0.16s var(--ease-out) both;
  }
  @keyframes col-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .board.staging .slot.side {
      animation: none;
    }
  }
  .more {
    height: 1px;
  }
</style>
