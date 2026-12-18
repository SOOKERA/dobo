<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings' pages, kept: each made the first time it is needed (all of them for the warm-up off
  // the page, `whole`, and for a search), then kept until Settings closes, the one open shown and
  // the rest out of the way. Each page is its own scroller. While searching ("found mode") they
  // stack in one scroller, each under its label (FoundLabel), showing only what matches
  // (lib/settingsSearch.ts' runFind); a label opens its page at the first part that matched.
  import { tick, untrack } from "svelte";
  import FoundLabel from "./FoundLabel.svelte";
  import GeneralPage from "./GeneralPage.svelte";
  import WindowPage from "./WindowPage.svelte";
  import DaysPage from "./DaysPage.svelte";
  import CalWallPage from "./CalWallPage.svelte";
  import KeyboardPage from "./KeyboardPage.svelte";
  import KeysPage from "./KeysPage.svelte";
  import NotesPage from "./NotesPage.svelte";
  import HelpPage from "./HelpPage.svelte";
  import UpdatesPage from "./UpdatesPage.svelte";
  import { reduced } from "../../lib/motion";
  import { isPagePlace, nameOf, PAGE_PLACES, type Layout, type PagePlace, type PartKey, type Place } from "../../lib/settingsNav";
  import { clearFind, firstFound, groupsUnder, runFind } from "../../lib/settingsSearch";
  import { t } from "../../lib/i18n.svelte";

  let {
    here,
    q,
    layout,
    whole = false,
    toastRoom = false,
    showing = [],
    onFound,
  }: {
    /** Where Settings is: the page shown (none on A's list). */
    here: Place;
    /** The search's text: found mode while it has words. */
    q: string;
    layout: Layout;
    /** Every page made at once (the warm-up off the page). */
    whole?: boolean;
    /** Room under each scroller's end, clear of a toast. */
    toastRoom?: boolean;
    /** Pages kept in sight while they move (the shell's slides and drifts), besides `here`. */
    showing?: readonly Place[];
    /** A found label: open this page at this part (the shell clears the search). */
    onFound: (page: PagePlace, part?: PartKey) => void;
  } = $props();

  const PAGE = { general: GeneralPage, window: WindowPage, days: DaysPage, calwall: CalWallPage, keyboard: KeyboardPage, keys: KeysPage, notes: NotesPage, help: HelpPage, updates: UpdatesPage };

  let root = $state<HTMLElement>();
  const wraps: Partial<Record<PagePlace, HTMLElement>> = $state({});
  let finding = $derived(!!q.trim());
  let none = $state(false);

  // ---- Made as needed, then kept ----
  let made = $state.raw<ReadonlySet<PagePlace>>(new Set(untrack(() => (whole ? PAGE_PLACES : isPagePlace(here) ? [here] : []))));
  $effect.pre(() => {
    const h = here;
    if (isPagePlace(h) && !untrack(() => made).has(h)) made = new Set([...untrack(() => made), h]);
  });
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  /** One more page made, in the background (the shell, in calm moments after opening). */
  export function make(p: PagePlace) {
    if (!made.has(p)) made = new Set([...made, p]);
  }
  /** A page made out of sight, laid out once, unseen (its styles and sizes worked out in a calm
   * moment, kept while it is skipped): its first showing, or a search, then has nothing to work
   * out. Resolves once it is skipped again. */
  export async function settle(p: PagePlace) {
    const el = wraps[p];
    if (!el || here === p) return;
    el.style.contentVisibility = "visible";
    await frame();
    await frame();
    el.style.contentVisibility = "";
    if (el.isConnected) laid.add(p);
  }
  /** Made yet? */
  export const isMade = (p: PagePlace) => made.has(p);
  /** Laid out once (settled, or shown): its first move then needs no frame of its own to lay it
   * out. */
  const laid = new Set<PagePlace>();
  export const isLaid = (p: PagePlace) => laid.has(p);

  // ---- Scrolling ----
  /** Each page's place in its scroll, kept while it is out of the way or searching. */
  const kept = new Map<PagePlace, number>();
  /** B's room over a page's first words (Settings.svelte's `--room-t`). */
  const ROOM_T = 6;
  /** A page's scroller. */
  export const scrollerOf = (p: PagePlace) => wraps[p];
  /** The results' one scroller, while searching. */
  export const foundScroller = () => root;
  /** A page at a part (its title just under the top), or at its top (no part). */
  export function scrollToPart(page: PagePlace, part: PartKey | null | undefined, smooth = false) {
    const el = wraps[page];
    if (!el) return;
    // (Its top: a page left at its top, or never shown, is there already, so nothing is read or
    // laid out in the opening's task. A part: read and scrolled to in the frame, before it
    // paints, not in the opening's task, which laid the sheet out twice.)
    if (!part) {
      const was = kept.get(page) ?? 0;
      kept.set(page, 0);
      asked.delete(page);
      if (smooth || was) el.scrollTo({ top: 0, behavior: smooth && !reduced() ? "smooth" : "auto" });
      return;
    }
    const at = () => {
      const target = el.querySelector<HTMLElement>(`[data-part="${part}"]`);
      // (12 px under the top of what shows, past the scroller's own room there.)
      const top = target ? Math.max(0, target.offsetTop - 12 - (layout === "B" ? ROOM_T : 0)) : 0;
      el.scrollTo({ top, behavior: smooth && !reduced() ? "smooth" : "auto" });
      kept.set(page, top);
      asked.delete(page);
    };
    if (smooth) at();
    else requestAnimationFrame(at);
  }
  // A page shown again (Back, Forward, a layout switch, the end of a search) comes back where it
  // was: the page leaving keeps its place first. Where it was asked to be is kept apart from where
  // the other layout could put it: scrolled to its end in A, it is at B's end in B (shorter), and
  // at A's end again back in A, as long as it wasn't scrolled meanwhile.
  let shown: PagePlace | null = null;
  /** The place asked for, and where that put it (clamped), per page. */
  const asked = new Map<PagePlace, { want: number; got: number }>();
  $effect.pre(() => {
    const h = here;
    const f = finding;
    void layout;
    untrack(() => {
      const was = shown;
      if (was && wraps[was]) {
        const now = wraps[was]!.scrollTop;
        const a = asked.get(was);
        kept.set(was, a && Math.abs(a.got - now) < 1 ? a.want : now);
      }
      shown = !f && isPagePlace(h) ? h : null;
      const p = shown;
      if (p) {
        laid.add(p);
        void tick().then(() => {
          const el = wraps[p];
          const top = kept.get(p);
          if (!el || top == null) return;
          // (Not moved by the browser's scroll anchoring meanwhile, as the parts above take their
          // new sizes: the place asked for is the place.)
          el.style.overflowAnchor = "none";
          if (el.scrollTop !== top) el.scrollTop = top;
          const a = { want: top, got: el.scrollTop };
          asked.set(p, a);
          setTimeout(() => asked.get(p) === a && (el.style.overflowAnchor = ""), 700);
          // (Short of it, the page not yet its full height (after a switch, what it holds eases to
          // its new heights over a few hundred ms): asked again each frame meanwhile, until it is
          // there, scrolled by hand, or the moment is over.)
          if (a.got < top - 1) {
            const until = performance.now() + 600;
            const again = () => {
              if (asked.get(p) !== a || shown !== p || !el.isConnected) return;
              const now = el.scrollTop;
              const end = el.scrollHeight - el.clientHeight;
              // (Moved, and not by the page's end coming up to it: someone scrolled it.)
              if (Math.abs(now - a.got) >= 1 && now < end - 1) return;
              el.scrollTop = top;
              a.got = el.scrollTop;
              if (a.got < top - 1 && performance.now() < until) requestAnimationFrame(again);
            };
            requestAnimationFrame(again);
          }
        });
      }
    });
  });

  // ---- Found mode ----
  // Searching: the pages not made yet are made two at first (searched at once with those made),
  // then one a frame, each searched as it joins (the observer below): a search typed right after
  // opening never makes eight pages in one frame. "Nothing matches" waits until every
  // page has been searched.
  const allMade = () => made.size === PAGE_PLACES.length;
  const FIRST_MADE = 2;
  $effect(() => {
    const text = q;
    const el = root;
    if (!el) return;
    // (Settings closing, or the words changing, before this one is over: it stops there, never
    // marking a page already let go.)
    let alive = true;
    void tick().then(async () => {
      if (!alive || !el.isConnected) return;
      const searching = !!text.trim();
      if (searching) {
        const missing = PAGE_PLACES.filter((p) => !made.has(p));
        if (missing.length) {
          made = new Set([...made, ...missing.slice(0, FIRST_MADE)]);
          await tick();
          if (!alive || !el.isConnected) return;
        }
      }
      none = !runFind(el, text, { animate: !reduced() }).any && allMade();
      say(text);
      if (!searching) return;
      for (;;) {
        await frame();
        if (!alive || !el.isConnected) return;
        const next = PAGE_PLACES.find((p) => !made.has(p));
        if (!next) return;
        made = new Set([...made, next]);
      }
    });
    return () => void (alive = false);
  });
  // Lines that appear while searching (a switch turned on, a page made) follow the search too.
  $effect(() => {
    const el = root;
    if (!el) return;
    let raf = 0;
    const mo = new MutationObserver(() => {
      if (!q.trim() || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!el.isConnected || !q.trim()) return;
        none = !runFind(el, q).any && allMade();
        say(q);
      });
    });
    mo.observe(el, { childList: true, subtree: true });
    return () => (mo.disconnect(), cancelAnimationFrame(raf), clearTimeout(sayId), clearFind(el));
  });

  // What the search found, said (politely, once the words rest): how many
  // results, or that nothing matches (the words shown).
  let said = $state("");
  let sayId = 0;
  function say(text: string) {
    clearTimeout(sayId);
    if (!text.trim()) return void (said = "");
    sayId = window.setTimeout(() => {
      const el = root;
      if (!el || !q.trim()) return;
      if (none) return void (said = t("Nothing in Settings matches “{q}”. Try one word, like “dark”, “shortcut”, “backup” or “reminder”.", { q: q.trim() }));
      if (!allMade()) return;
      const n = groupsUnder(el).flat.filter((g) => !g.els[0].classList.contains("gone")).length;
      said = t("{n} results", { n });
    }, 600);
  }
  function open(page: PagePlace) {
    const el = wraps[page];
    onFound(page, el ? (firstFound(el) as PartKey | undefined) : undefined);
  }
</script>

<!-- (Over A's list, the pages take no clicks while none of them is the place: one sliding out
     after Back lets a row under it be clicked.) -->
<div class="pages" class:finding class:toast-room={toastRoom} class:idle={!finding && !isPagePlace(here) && !showing.length} class:through={!finding && !isPagePlace(here)} data-layout={layout} bind:this={root}>
  {#if finding && none}
    <p class="nothing">{t("Nothing in Settings matches “{q}”. Try one word, like “dark”, “shortcut”, “backup” or “reminder”.", { q: q.trim() })}</p>
  {/if}
  {#each PAGE_PLACES as k (k)}
    {@const Page = PAGE[k]}
    <!-- (A page's label is made with it: an opening makes only what it shows.) -->
    <section class="page" class:here={here === k || showing.includes(k)} data-page={k} data-name={t(nameOf(k))} tabindex="-1" aria-labelledby="settings-page-{k}" bind:this={wraps[k]}>
      {#if made.has(k)}<div class="found"><FoundLabel page={k} onOpen={open} /></div><Page />{/if}
    </section>
  {/each}
  <span class="visually-hidden" aria-live="polite">{finding ? said : ""}</span>
</div>

<style>
  .pages {
    position: absolute;
    inset: 0;
  }
  /* B: over its cell by the room round the page, to the window's edge on the right, and clipped
     there (A's are clipped by their cell, the same size). */
  .pages[data-layout="B"] {
    top: calc(-1 * var(--room-t));
    left: calc(-1 * var(--room-l));
    right: auto;
    width: var(--pages-w);
    overflow: clip;
  }
  .pages.idle {
    visibility: hidden;
    pointer-events: none;
  }
  .pages.through {
    pointer-events: none;
  }
  /* Each page its own scroller; only the one open shows (and, while they move, the ones the
     shell keeps in sight). On the window's own ground: one sliding in covers the one under it.
     The others are skipped, not taken away (`content-visibility`): what they hold keeps its
     layout and its sizes while out of sight, so nothing in them eases from nothing each time
     they come back (a note's room, lib/motion.ts easeHeight), and a page laid out once comes
     back without laying it out again. Unseen, unreachable by Tab, unheard. */
  .page {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    padding: var(--room-t) var(--room-r) var(--s6) var(--room-l);
    background: var(--ground);
    visibility: hidden;
    content-visibility: hidden;
    /* What is scrolled to (a focused field) lands clear of the top. */
    scroll-padding-top: calc(12px + var(--room-t));
  }
  .page.here {
    visibility: visible;
    content-visibility: visible;
  }
  .page:focus {
    outline: none;
  }
  .toast-room .page,
  .toast-room.finding {
    padding-bottom: calc(var(--s6) + 60px);
  }
  .found {
    display: none;
  }
  /* Searching: one scroller, every page with what matched under its label. */
  .pages.finding {
    overflow-y: auto;
    scrollbar-gutter: stable;
    padding: var(--room-t) var(--room-r) var(--s6) var(--room-l);
  }
  /* (Each page's results drawn once in sight: a first keystroke on pages never shown lays out
     only those under the field. FoundLabel draws each page's rule and room. Each is clipped at
     its box while it can be skipped: 6 px wider on both sides, for the rings.) */
  .pages.finding .page {
    position: static;
    visibility: visible;
    content-visibility: auto;
    contain-intrinsic-size: auto 600px;
    overflow: visible;
    margin: 0 -6px;
    padding: 0 6px;
  }
  .pages.finding .found {
    display: block;
  }
  /* B: the page's first part has no rule over it, and its first words sit on the search field's
     middle line: a first row as tall as the field (38 px, then 6 of room), or a title 11 px down. */
  .pages[data-layout="B"]:not(.finding) .page > :global(h2 + .part) {
    border-top: 0;
    padding-top: 0;
  }
  .pages[data-layout="B"]:not(.finding) .page > :global(h2 + .part > h3:first-child) {
    padding-top: 11px;
  }
  .pages[data-layout="B"]:not(.finding) .page > :global(h2 + .part > .line:first-child) {
    min-height: 38px;
    margin-bottom: 6px;
  }
  /* (B's page scrolls on its own under a still column: its foot fades under the window's edge.) */
  .pages[data-layout="B"] .page,
  .pages[data-layout="B"].finding {
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent);
  }
  .pages[data-layout="B"].finding .page {
    -webkit-mask-image: none;
    mask-image: none;
  }
  .nothing {
    margin: var(--s5) 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    line-height: 1.45;
    color: var(--muted);
  }
</style>
