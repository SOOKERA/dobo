<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The tours taken on a page (PageView's tour point; `beside`: a card's page in the sheet, Sheet.svelte), drawn by one player (PageTourPlayer.svelte):
  //
  // The tour of writing: five stations, each beside what it names: the writing (write here, the typed
  // starts); a sample of the "+" and "/" with the real block menu (and @ for a link); a sample line
  // selected with the real bar over it; a picture dropped where it belongs and a file card; ‹ Back on
  // the page's bar, with the way back again (the note's lines mark, Search). The page scrolls its first
  // line under the bar for the stations on the writing, and back to where you had it as the tour
  // closes. It starts by itself once, after the page's glide (writingTourStart.ts), or when asked (the
  // "?" menu, Settings › Help: `askWritingTour`).
  //
  // The tour of details: four stations the first time a page is something ("This is a… Book", given
  // there or found as it opens): its details, its symbol with its word, the board that gathers them all
  // (its name and how many, in the card), the totals at the foot of that board's table (a picture of
  // one). The page scrolls its head into sight, and back. By itself once (`kinds_tour_seen`), or asked
  // (`askKindsTour`).
  //
  // Its samples are drawn here, never in the editor, so the page is left exactly as it was (its words,
  // its revision, its Undo). Built off the page with its page view (rehearse.ts): nothing here runs at
  // mount.
  import { untrack } from "svelte";
  import PageTourPlayer, { type Lit, type SampleSpot, type Shown, type TourScene } from "./PageTourPlayer.svelte";
  import PageTourSample from "./PageTourSample.svelte";
  import { kindsTour, writingTour } from "../../lib/writingTour.svelte";
  import { cancelPageTourStart, cancelWritingTourStart, maybeStartPageTour, maybeStartWritingTour, pageTourCovered } from "../../lib/writingTourStart";
  import { FOOT_SAMPLE, KINDS_STATIONS, KINDS_WORDS } from "../../lib/pageTours";
  import {
    EDGE,
    GAP,
    MIN_PAGE_H,
    AWAY_WORDS,
    STATION_BESIDE,
    STATION_WORDS,
    TAB_H,
    WIN_PAD,
    WRITING_STATIONS,
    menuLines,
    sampleBox,
    sampleH,
    scrollFor,
    scrollHome,
    stationPieces,
    writingWindow,
    type Box,
    type CloseWhy,
    type StationWords,
  } from "../../lib/writingTourPlan";
  import { page, PAGE_TOP, type PagePlace, type Reading } from "../../lib/page.svelte";
  import { placeOf } from "./pagePlace";
  import { swatchOf } from "../../lib/palette";
  import { recent } from "../../lib/recent.svelte";
  import { store } from "../../lib/store.svelte";
  import { look } from "../../lib/look.svelte";
  import { boardOfKind, kindOfRef, thingsOf } from "../../lib/kinds.svelte";
  import { kindsUi } from "../../lib/kindsUi.svelte";
  import { several } from "../../lib/kindNames";
  import { i18n, t, type Key } from "../../lib/i18n.svelte";
  import { reduced } from "../../lib/motion";
  import type { Note, Ref } from "../../lib/types";

  let { note, settled = false, reading = false, beside = false }: { note: Note; settled?: boolean; reading?: Reading; beside?: boolean } = $props();

  /** A real page (a rehearsal's note is -1: only built). */
  const live = untrack(() => note.id) >= 0;
  let rootEl = $state<HTMLElement>();
  const view = () => rootEl?.closest<HTMLElement>("[data-page], [data-page-tour-room]") ?? null;
  const scroller = () => view()?.querySelector<HTMLElement>(".page-scroll") ?? null;
  /** This page shows, whole or beside. Reactive. */
  const shows = () => (beside ? !page.open && page.aside === note.id && !store.calendar.open && !recent.open : page.open && page.noteId === note.id);
  const here = () => shows() && !reading && !!rootEl?.isConnected;

  // ---- Their start: by itself after the glide, or asked ----
  $effect(() => {
    if (!live || !settled || reading) return;
    const id = untrack(() => note.id);
    untrack(() =>
      maybeStartWritingTour({
        note: id,
        from: page.from,
        reading,
        current: () => here(),
        short: () => (view()?.clientHeight ?? 0) < MIN_PAGE_H,
      }),
    );
    return () => cancelWritingTourStart();
  });
  /** What this page is ("Book"): a board's page, what its own note is. */
  let of = $derived<Ref>(!beside && page.place != null && page.noteId === note.id ? { place: page.place } : { note: note.id });
  let kind = $derived(live ? kindOfRef(of) : undefined);
  /** "This is a…" open on this page (the tour waits for its answer). */
  let picking = $derived(kindsUi.pick != null);
  // (The tour of details: as the page comes, or as it is told what it is there, once what that said has
  // gone (its toast, its Undo); tried a few times more while the hand is at work, then left for a later
  // page. Never while the tour of writing shows, or would: that one goes first.)
  let tries = $state(0);
  $effect(() => {
    if (!live || !settled || reading || !kind || picking || writingTour.open || store.toast || tries > 4) return;
    const id = untrack(() => note.id);
    let later: ReturnType<typeof setTimeout> | undefined;
    untrack(() =>
      maybeStartPageTour(
        kindsTour,
        {
          on: id,
          from: page.from,
          reading,
          current: () => here() && !!kindOfRef(of),
          short: () => (view()?.clientHeight ?? 0) < MIN_PAGE_H,
          // (A card about what it is open, a toast saying what was done, or the tour of writing still to
          // come on this first page.)
          busy: () => !!(kindsUi.card || kindsUi.pick || kindsUi.change || kindsUi.calc || store.toast) || !store.settings.writing_tour_seen,
        },
        (started) => {
          if (!started && !kindsTour.open) later = setTimeout(() => tries++, 1500);
        },
      ),
    );
    return () => {
      cancelPageTourStart(kindsTour);
      clearTimeout(later);
    };
  });
  // (Another kind, or none: tried afresh.)
  $effect.pre(() => {
    void kind?.id;
    untrack(() => (tries = 0));
  });
  // (Asked: once nothing covers the page: the menu that asked, Settings closing.)
  for (const run of [writingTour, kindsTour]) {
    $effect(() => {
      const a = run.asked;
      if (!live || !settled || !a || a.note !== note.id || run.open) return;
      if (reading || (run === kindsTour && !kind)) return void untrack(() => (run.asked = null));
      if (pageTourCovered(run)) return;
      const timer = setTimeout(() => run.take(note.id), reduced() ? 0 : 120);
      return () => clearTimeout(timer);
    });
  }

  let writingOn = $derived(live && writingTour.open && writingTour.note === note.id);
  let kindsOn = $derived(live && kindsTour.open && kindsTour.note === note.id);

  /** A station's words, with their keycaps; `params`: names they say. */
  const shown = (w: StationWords, params: Record<string, string> = {}): Pick<Shown, "title" | "pieces"> => ({
    title: t(w.title, params),
    pieces: stationPieces(w, (k: Key, p) => t(k, { ...params, ...p })),
  });

  /** The page view's box of an element (px). */
  function boxOf(el: Element, V: DOMRect): Box {
    const r = el.getBoundingClientRect();
    return { x: r.left - V.left, y: r.top - V.top, w: r.width, h: r.height };
  }
  const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });
  const around = (bs: Box[]): Box => {
    const x = Math.min(...bs.map((b) => b.x));
    const y = Math.min(...bs.map((b) => b.y));
    return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
  };

  /** The page as a tour found it: its scroll, given back as it closes (a glide, or at once when
   * covered; the page going: kept for its next opening). */
  let found = { scroll: 0, place: PAGE_TOP as PagePlace };
  function keepScroll() {
    const sc = scroller();
    if (!sc) return false;
    found = { scroll: sc.scrollTop, place: placeOf(sc, sc.querySelector(".page-writing > .writing")) };
    return true;
  }
  function giveScroll(why: CloseWhy) {
    const sc = scroller();
    if (sc) {
      if (why === "gone") page.keepScroll(note.id, found.place);
      else if (Math.abs(sc.scrollTop - found.scroll) > 1) sc.scrollTo({ top: found.scroll, behavior: scrollHome(why) === "glide" && !reduced() ? "smooth" : "auto" });
    }
    found = { scroll: 0, place: PAGE_TOP };
  }
  /** Scrolls the page to `top` (gliding with `move`). */
  function scrollTo(sc: HTMLElement, top: number, move: boolean) {
    if (Math.abs(top - sc.scrollTop) > 1) sc.scrollTo({ top, behavior: move && !reduced() ? "smooth" : "auto" });
  }

  // ---- The tour of writing ----
  /** The "+"'s room before the words (the sheet's `--plus-room`). */
  let plus = $state(30);
  /** The last station's picture: the note's name and colour, one of its page's words. */
  let way: { name: string; dot: string; word: string } | null = null;

  /** A word Search would find on this page: the writing's first of four letters or more, else the
   * note's name's first. */
  function pageWord(v: HTMLElement): string {
    const text = v.querySelector(".writing")?.textContent ?? "";
    const w = text.match(/[\p{L}][\p{L}\p{M}'’-]{3,}/u)?.[0] ?? note.title.split(/\s+/)[0] ?? "";
    return w.length > 18 ? w.slice(0, 18) : w;
  }

  const writing: TourScene = {
    run: writingTour,
    view,
    words(i) {
      const st = WRITING_STATIONS[i];
      return { ...shown(st === "back" && beside ? AWAY_WORDS : STATION_WORDS[st]), picture: st === "back" && way ? { kind: "way", ...way } : null };
    },
    begin(v) {
      if (!keepScroll()) return false;
      const sheet = v.querySelector<HTMLElement>(".sheet");
      plus = (sheet && parseFloat(getComputedStyle(sheet).getPropertyValue("--plus-room"))) || 30;
      const tone = swatchOf(note, store.custom);
      way = { name: note.title, dot: (look.dark ? tone.dark : tone.light).dot, word: pageWord(v) };
    },
    place(i, { V, room, sheet, st, move }): Lit | null {
      const v = view();
      const sc = scroller();
      if (!v || !sc) return null;
      const beside = STATION_BESIDE[WRITING_STATIONS[i]];
      // (The card's top, when it is at the page's foot: what's over it has the rest.)
      const cardTop = room.y + room.h - st.h - GAP;
      if (beside === "back") {
        const back = v.querySelector(beside ? ".sheet-head > .act:last-child" : ".page-top .back");
        return { win: back ? grow(boxOf(back, V), 6) : { x: EDGE, y: EDGE, w: 80, h: 36 }, under: true };
      }
      const el = v.querySelector(".page-writing .writing") ?? v.querySelector(".writing-room");
      if (!el) return null;
      const S = sc.getBoundingClientRect();
      const W0 = boxOf(el, V);
      const top = scrollFor(W0.y - (S.top - V.top) + sc.scrollTop, sc.scrollHeight - sc.clientHeight);
      const dy = top - sc.scrollTop;
      const W = { ...W0, y: W0.y - dy };
      let lit: Lit;
      if (beside === "writing") {
        // (Its blocks from the first, as many whole ones as leave the card room under them; a block's
        // own top margin, a heading's, isn't lit.)
        const blocks = [...el.children]
          .filter((k) => (k as HTMLElement).offsetHeight > 0)
          .slice(0, 40)
          .map((k) => {
            const r = k.getBoundingClientRect();
            return { top: r.top - V.top - dy, bottom: r.bottom - V.top - dy };
          });
        // (A sheet: over the card at the page's foot, unless the writing's first line is down there,
        // the page too short to bring it up: the card goes over it then.)
        const over = cardTop - TAB_H;
        lit = { win: writingWindow(W, blocks, !sheet || (blocks[0]?.top ?? W.y) + 26 + GAP <= over ? over : room.y + room.h) };
      } else {
        const kind = WRITING_STATIONS[i] as "blocks" | "bar" | "pictures";
        // (Over the writing's first line, or as low as it can reach over the card's place or the page's
        // foot: higher up then, over what's above it, on a short page.)
        const ceiling = S.top - V.top + 8;
        const floor = (sheet ? cardTop - TAB_H : room.y + room.h) - 10;
        const avail = floor - Math.max(ceiling, Math.min(W.y - 14, floor - sampleH(kind, 6)));
        const lines = kind === "blocks" ? menuLines(avail) : 0;
        const h = kind === "pictures" ? Math.min(sampleH(kind), Math.max(sampleH(kind) - 72, avail)) : sampleH(kind, lines);
        const s = sampleBox(W, plus, h, room, sheet);
        s.box.y = Math.round(Math.max(ceiling, Math.min(s.box.y, floor - h)));
        lit = { win: s.box, sample: { kind, box: s.box, lead: s.lead, lines } };
      }
      scrollTo(sc, top, move);
      return lit;
    },
    leave: giveScroll,
    covered: () => pageTourCovered(writingTour) || !shows(),
  };

  // ---- The tour of details ----
  /** Its names, read as it starts: the kind ("Book"), its board ("Books"), its symbol, how many. */
  let names = { kind: "", board: "", symbol: "star", count: 0 };
  const numberText = (n: number) => n.toLocaleString(i18n.lang === "fr" ? "fr-FR" : "en-GB");

  const kinds: TourScene = {
    run: kindsTour,
    view,
    words(i) {
      const st = KINDS_STATIONS[i];
      const w = shown(KINDS_WORDS[st], { kind: names.kind, board: names.board });
      const picture =
        st === "board"
          ? ({ kind: "board", symbol: names.symbol, name: names.board, count: t("{n} in all", { n: names.count }) } as const)
          : st === "total"
            ? ({ kind: "foot", cells: [{ what: "", value: t("{n} in all", { n: numberText(5) }) }, ...FOOT_SAMPLE.map((c) => ({ what: t(c.what), value: numberText(c.n) }))] } as const)
            : null;
      return { ...w, picture };
    },
    begin() {
      const k = kindOfRef(of);
      if (!k || !keepScroll()) return false;
      const board = boardOfKind(k);
      names = { kind: k.name, board: board?.name ?? several(k.name, i18n.lang), symbol: k.symbol || "star", count: thingsOf(k.id).length };
    },
    place(i, { V, move }): Lit | null {
      const v = view();
      const sc = scroller();
      if (!v || !sc) return null;
      const head = v.querySelector<HTMLElement>("header.head");
      if (!head) return null;
      // (The head and its details in sight: the page at its top, where they are.)
      const dy = -sc.scrollTop;
      scrollTo(sc, 0, move);
      const at = (el: Element | null) => (el ? { ...boxOf(el, V), y: boxOf(el, V).y - dy } : null);
      const word = at(head.querySelector(".is .chip"));
      const sym = at(head.querySelector(".dot.sym")) ?? at(head.querySelector(".dot"));
      const details = at(v.querySelector(".paper .details"));
      const st = KINDS_STATIONS[i];
      // (The symbol with the name it marks and its word: the window never cuts through the name.)
      const title = at(head.querySelector(".title"));
      const parts = st === "details" || st === "total" ? [details ?? word] : st === "symbol" ? [sym, title, word] : [word];
      const things = parts.filter((b): b is Box => !!b);
      if (!things.length) return null;
      return { win: grow(around(things), WIN_PAD), under: st !== "details" && st !== "total" };
    },
    leave: giveScroll,
    covered: () => pageTourCovered(kindsTour) || !shows(),
    gone: () => !kind,
  };
</script>

<div class="page-tour-host" bind:this={rootEl}>
  {#if writingOn}
    <PageTourPlayer scene={writing}>
      {#snippet sample(s: SampleSpot)}
        <PageTourSample kind={s.kind as "blocks" | "bar" | "pictures"} box={s.box} lead={s.lead} {plus} lines={s.lines} />
      {/snippet}
    </PageTourPlayer>
  {/if}
  {#if kindsOn}<PageTourPlayer scene={kinds} />{/if}
</div>

<style>
  .page-tour-host {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .page-tour-host:empty {
    display: none;
  }
</style>
