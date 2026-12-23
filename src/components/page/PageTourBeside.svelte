<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The tour of the page beside (« Visite de la page à côté »), over the board (App's board room), drawn
  // by the tours' player: three stations. The edge: the board's page at its right edge, peeking out a
  // little while the station shows (and back), or, out already, the page itself. Its button after the
  // switch, with Ctrl+Shift+E. The three sides of one board: the switch, Page · Columns · Wall.
  //
  // It comes by itself the first time an edge ever shows (in place of the edge sliding out and back
  // once), once all is calm: never while the page is pointed at, pulled or on its way, a note carried,
  // a menu open. Clicked first, the page comes out, and the tour waits until it rests there. Seen once
  // (`beside_tour_seen`), never by itself again; asked from the "?" on such a board and Settings › Help
  // (`askBesideTour`). Docked or in a narrow window there is no edge: no tour. Nothing here is drawn
  // until it shows.
  //
  // A card's page out there has its own three, by the same player (`cardTour`, `card_tour_seen`): the page beside
  // its board, its card's dot, its arrows. The first time one is out and still (the tour of writing, which a first
  // page has first, seen by then); asked for by the same name, while a card's page is out.
  import { untrack } from "svelte";
  import PageTourPlayer, { type Lit, type TourScene } from "./PageTourPlayer.svelte";
  import { besideTour, cardTour, writingTour } from "../../lib/writingTour.svelte";
  import { cancelPageTourStart, maybeStartPageTour, pageTourCovered, pageTourSeen } from "../../lib/writingTourStart";
  import { BESIDE_STATIONS, BESIDE_WORDS, CARD_STATIONS, CARD_WORDS } from "../../lib/pageTours";
  import { MIN_PAGE_H, WIN_PAD, stationPieces, type Box, type StationWords } from "../../lib/writingTourPlan";
  import { DROP, FOOT, PEEK, footUp, tuckedness } from "../../lib/beside";
  import { sheetNow } from "../../lib/sheetNow.svelte";
  import { page } from "../../lib/page.svelte";
  import { store } from "../../lib/store.svelte";
  import { recent } from "../../lib/recent.svelte";
  import { itemDrag } from "../../lib/itemdrag.svelte";
  import { boardCovered } from "../../lib/layers";
  import { keysText, t, type Key } from "../../lib/i18n.svelte";
  import { reduced } from "../../lib/motion";

  const room = () => document.querySelector<HTMLElement>("[data-board-room]");
  /** What would keep the board from being looked at now: a page or a view over it, a note carried, a menu,
   * a toast saying what was just done. */
  const busy = () => page.open || store.calendar.open || recent.open || !!itemDrag.item || !!store.carrying || boardCovered() || !!store.toast;

  // ---- By itself, the first time an edge shows ----
  /** A try that met a hand at work: tried again later, once calmer. */
  let again = $state(0);
  $effect(() => {
    const s = sheetNow.now;
    if (!s || s.card != null || !sheetNow.still || besideTour.open || pageTourSeen(besideTour) || besideTour.asked || store.toast) return;
    void again;
    const board = s.board;
    let later: ReturnType<typeof setTimeout> | undefined;
    untrack(() =>
      maybeStartPageTour(
        besideTour,
        {
          on: board,
          current: () => sheetNow.now?.board === board && sheetNow.now.card == null && sheetNow.still,
          short: () => (room()?.clientHeight ?? 0) < MIN_PAGE_H,
          busy,
        },
        (started) => {
          if (!started) later = setTimeout(() => again++, 1500);
        },
      ),
    );
    return () => {
      cancelPageTourStart(besideTour);
      clearTimeout(later);
    };
  });
  // (Asked: once its board's page is at the edge, or out and still, and nothing covers it.)
  $effect(() => {
    const a = besideTour.asked;
    const s = sheetNow.now;
    if (!a || besideTour.open || !s || s.card != null || s.board !== a.note || !sheetNow.still || pageTourCovered(besideTour) || page.open) return;
    const timer = setTimeout(() => besideTour.take(a.note), reduced() ? 0 : 160);
    return () => clearTimeout(timer);
  });

  // (A card's: out and still, by itself the first time, or asked. Never right after the tour of writing: at the
  // next page to come out.)
  let wrote: number | null = null;
  $effect(() => {
    if (writingTour.open) wrote = writingTour.note;
  });
  $effect(() => {
    const s = sheetNow.now;
    const card = s?.card;
    if (card !== wrote) wrote = null;
    if (card == null || s!.at !== "out" || !sheetNow.still || cardTour.open || pageTourSeen(cardTour) || cardTour.asked || store.toast || !store.settings.writing_tour_seen || wrote != null) return;
    void again;
    let later: ReturnType<typeof setTimeout> | undefined;
    untrack(() =>
      maybeStartPageTour(
        cardTour,
        {
          on: card,
          from: page.from,
          current: () => sheetNow.now?.card === card && sheetNow.still,
          short: () => (room()?.clientHeight ?? 0) < MIN_PAGE_H,
          busy,
        },
        (started) => {
          if (!started) later = setTimeout(() => again++, 1500);
        },
      ),
    );
    return () => {
      cancelPageTourStart(cardTour);
      clearTimeout(later);
    };
  });
  $effect(() => {
    const a = cardTour.asked;
    const s = sheetNow.now;
    if (!a || cardTour.open || !s || s.card !== a.note || s.at !== "out" || !sheetNow.still || pageTourCovered(cardTour) || page.open) return;
    const timer = setTimeout(() => cardTour.take(a.note), reduced() ? 0 : 160);
    return () => clearTimeout(timer);
  });

  let on = $derived(besideTour.open);
  let cardOn = $derived(cardTour.open);

  // ---- The scene ----
  /** The page was tucked as it started: it peeks out for the first station, and goes back. */
  let tucked = false;
  const shown = (w: StationWords) => ({
    title: t(w.title),
    pieces: stationPieces(w, (k: Key, p) => t(k, p), w.keys ? keysText : undefined),
  });
  function boxOf(el: Element, V: DOMRect): Box {
    const r = el.getBoundingClientRect();
    return { x: r.left - V.left, y: r.top - V.top, w: r.width, h: r.height };
  }
  const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });
  /** A thing of the board's bar (the last drawn: the one coming, never one on its way out). */
  const inBar = (v: HTMLElement, sel: string) => [...v.querySelectorAll(`.placebar nav.bar ${sel}`)].filter((el) => !el.closest("[inert]")).pop() ?? null;

  const scene: TourScene = {
    run: besideTour,
    view: room,
    words(i) {
      const st = BESIDE_STATIONS[i];
      return shown(BESIDE_WORDS[st === "edge" && !tucked ? "edgeOut" : st]);
    },
    begin() {
      const s = sheetNow.now;
      if (!s || s.under) return false;
      tucked = s.at === "tucked";
    },
    place(i, { V }): Lit | null {
      const v = room();
      const sheet = v?.querySelector<HTMLElement>("[data-beside]");
      if (!v || !sheet) return null;
      const st = BESIDE_STATIONS[i];
      // (Out a little for the first station, from the edge; back as the tour goes on.)
      if (tucked) void sheetNow.peek?.(st === "edge");
      if (st === "edge") {
        const r = boxOf(sheet, V);
        if (!tucked) return { win: { x: r.x, y: r.y, w: V.width - r.x, h: r.h }, left: true };
        // (Where it will be, peeking: its paper lower, its foot up, as the sheet draws itself.)
        const k = tuckedness(PEEK);
        const top = r.y + DROP * k;
        const h = r.h - DROP * k - FOOT * footUp(PEEK);
        return { win: { x: V.width - PEEK, y: top, w: PEEK + WIN_PAD, h }, left: true };
      }
      const el = inBar(v, st === "button" ? "button.aside" : ".side .switch");
      if (!el) return null;
      return { win: grow(boxOf(el, V), 6), under: true };
    },
    leave() {
      if (tucked) void sheetNow.peek?.(false);
      tucked = false;
    },
    covered: () => pageTourCovered(besideTour) || page.open || store.calendar.open || recent.open || !!sheetNow.now?.under,
    gone: () => sheetNow.now?.board !== besideTour.note || sheetNow.now?.card != null,
  };

  const card: TourScene = {
    run: cardTour,
    view: room,
    words: (i) => shown(CARD_WORDS[CARD_STATIONS[i]]),
    begin: () => sheetNow.now?.card != null && !sheetNow.now.under,
    place(i, { V }): Lit | null {
      const v = room();
      const sheet = v?.querySelector<HTMLElement>("[data-beside]");
      if (!v || !sheet) return null;
      const st = CARD_STATIONS[i];
      const r = boxOf(sheet, V);
      if (st === "whole") {
        const arrows = sheet.querySelector(".sheet-head > .act");
        return arrows ? { win: grow(boxOf(arrows, V), 6), under: true } : null;
      }
      // (Its card's dot; the card out of sight, scrolled away or on another board: its name in the bar.)
      const dot = st === "dot" ? v.querySelector(`:is(.board-place, .wall-host):not([data-away]) [data-drop-note="${cardTour.note}"] .head .dot`) : null;
      const d = dot && boxOf(dot, V);
      if (d && d.x > 0 && d.x + d.w < r.x && d.y > 8 && d.y + d.h < V.height - 8) return { win: grow(d, 4) };
      const name = st === "dot" ? sheet.querySelector(".sheet-head :is(.sign, .on-board)") : null;
      if (name) return { win: grow(boxOf(name, V), 6), under: true };
      return { win: { x: r.x, y: r.y, w: V.width - r.x, h: r.h }, left: true };
    },
    covered: () => pageTourCovered(cardTour) || page.open || store.calendar.open || recent.open || !!sheetNow.now?.under,
    gone: () => sheetNow.now?.card !== cardTour.note,
  };
</script>

{#if on}
  <div class="beside-tour"><PageTourPlayer {scene} /></div>
{/if}
{#if cardOn}
  <div class="beside-tour"><PageTourPlayer scene={card} /></div>
{/if}

<style>
  /* Over the board and its page beside (the sheet's layer is 2), under a page shown whole (4). */
  .beside-tour {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }
</style>
