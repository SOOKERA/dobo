<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings: eight pages and All keys and gestures (components/settings/). The shell holds the
  // header, the search, where you are (lib/settingsNav.ts) and the layout: A, the contents first,
  // while the sheet is narrow; B, the pages on the side, from 860 px. Crossing keeps your place.
  // What the pages share (fetched data, the setters) is a SettingsState given to them by context.
  import "./settings/settings.css";
  import { composing } from "../lib/compose";
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import ViewHeader, { type Crumb } from "./ViewHeader.svelte";
  import Contents from "./settings/Contents.svelte";
  import SideNav from "./settings/SideNav.svelte";
  import Pages from "./settings/Pages.svelte";
  import SettingsTour from "./settings/SettingsTour.svelte";
  import { store } from "../lib/store.svelte";
  import { layerCount, pushLayer } from "../lib/layers";
  import { modal } from "../lib/modal";
  import { quietOut } from "../lib/shield";
  import { latinKey } from "../lib/keyboard";
  import { dipIn, dipOut, driftIn, driftOut, fadeQuick, PUSH_MS, pushIn, pushOut, reduced, replayHeld, sheet, type HeldReplay, type Played } from "../lib/motion";
  import { calmMoment } from "../lib/calm";
  import { back, forward, pagesAt, type Pages as Nav } from "../lib/nav";
  import { crumbsOf, isPagePlace, layoutFor, moveOf, navTo, pageOf, PAGES, premakeOrder, resolveAt, toLayout, type Layout, type PageKey, type PartKey, type Place } from "../lib/settingsNav";
  import { SettingsState, setSettingsState } from "../lib/settingsState.svelte";
  import { filesPlaceRow } from "../lib/filesPlaceRow.svelte";
  import { maybeStartSettingsTour, settingsTour } from "../lib/settingsTour.svelte";
  import { OPENING_MS, QUIET_MS } from "../lib/settingsTourPlan";
  import { t, type Key } from "../lib/i18n.svelte";

  // `at`: a place to open on (the "?" at the board's corner and F1 open Help; Back from the
  // Archive, Report or What's new comes back to where they were opened from), by today's section
  // names or a new place (settingsNav.ts `resolveAt`); `n` changes on each ask, so asking again
  // while Settings is open goes there again. `whole`: every page made at once (the warm-up off
  // the page, lib/rehearse.ts: the first opening finds them all ready).
  let { onClose, at = null, whole = false }: { onClose: () => void; at?: { key: Key | string; n: number } | null; whole?: boolean } = $props();

  // What the pages share. Made here, given by context; it fetches only from an effect.
  const s = setSettingsState(new SettingsState());
  $effect(() => untrack(() => s.load()));

  // Shown again (the window back from minimised): the backups read again, one may have been made.
  $effect(() => {
    const again = () => void (!document.hidden && s.loadBackups());
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  });

  // Esc closes Settings; Back (the mouse's back button, Alt+Left, Backspace) leaves the search
  // first, then goes up one level; Forward comes down again.
  $effect(() => pushLayer(() => onClose(), { back: () => onBack(), forward: () => onForward() }));

  let sheetEl = $state<HTMLElement>();
  $effect(() => {
    s.scope = sheetEl;
  });
  let pagesEl = $state<ReturnType<typeof Pages>>();
  // Once a toast has shown here ("Undone · Redo"), each scroller keeps room under its last row,
  // so it can scroll clear of the toast (kept until the view closes: nothing jumps as it goes).
  let toastRoom = $state(false);
  $effect.pre(() => {
    if (store.toast) toastRoom = true;
  });
  let findEl = $state<HTMLInputElement>();
  let q = $state("");

  // What the screens show of the search: it follows the field, but its coming and going is a dip
  // (the screens fade out, change, come back), so `found` takes the field's text as they turn.
  let found = $state("");
  let searching = $derived(!!found.trim());

  // ---- The layout: by the sheet's own width (floating and docked agree) ----
  // (Guessed first from the panel's width, docked, or the window's, floating; the observer's
  // first size, before the first paint, corrects it, and Settings then opens where it would
  // have in that layout. Later, crossing the width is a dip: the column and the screens fade
  // out, the layout and the place change (the same place, settingsNav.ts toLayout), they come
  // back; the header and the search don't move, and what was typed stays.)
  const guess = untrack(() => (store.win.mode === "docked" && store.win.width ? store.win.width : typeof window === "undefined" ? 1000 : window.innerWidth));
  let layout = $state<Layout>(layoutFor(guess, null));
  // A's list and B's column: the one this layout shows is made with Settings, the other a calm
  // moment later (or at the switch's turn, unseen): the opening makes only what it shows.
  // (`whole`, the warm-up: both.)
  let listMade = $state(untrack(() => whole || layout === "A"));
  let navMade = $state(untrack(() => whole || layout === "B"));
  const madeFor = (l: Layout) => (l === "A" ? (listMade = true) : (navMade = true));
  let measured = false;
  /** The layout asked for by the last size (it lands at the dip's turn). */
  let target: Layout = untrack(() => layout);
  $effect(() => {
    const el = sheetEl;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.borderBoxSize?.[0]?.inlineSize ?? el.offsetWidth;
      if (!measured) {
        measured = true;
        const next = layoutFor(w, layout);
        if (next !== layout) {
          layout = target = next;
          madeFor(next);
          nav = opening(next);
        }
        return;
      }
      const next = layoutFor(w, target);
      if (next === target) return;
      target = next;
      void dip([navEl, bodyEl], () => {
        // (A move under way ends here, at the turn, unseen: the dip fades the screens out where
        // they are.)
        endMoves();
        if (target !== layout) switchTo(target);
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  });

  /** B's General shown only because A's list has no place in B, no move made in B since: back in
   * A, that is the list again. */
  let listInB: Nav<Place> | null = null;
  /** The layout changes at the dip's turn; the place stays (settingsNav.ts toLayout). The keyboard,
   * on A's list or B's column (which go with their layout), lands on the matching place in the
   * new one instead of falling to the dialog. */
  function switchTo(l: Layout) {
    const a = document.activeElement as HTMLElement | null;
    const keyed = !!a && (!!listEl?.contains(a) || !!navEl?.contains(a));
    const row = (a?.closest?.("[data-page-row]") as HTMLElement | null)?.dataset.pageRow ?? null;
    const was = nav;
    layout = l;
    madeFor(l);
    nav = l === "A" && listInB && nav === listInB ? pagesAt<Place>("contents") : toLayout(nav, l);
    listInB = l === "B" && was.here === "contents" ? nav : null;
    if (!keyed) return;
    void tick().then(() => {
      let el: HTMLElement | null | undefined;
      if (layout === "B") el = navEl?.querySelector<HTMLElement>(`[data-page-row="${row ?? pageOf(nav) ?? "general"}"]`);
      else if (nav.here === "contents") el = (row ? listEl?.querySelector<HTMLElement>(`[data-page-row="${row}"]`) : null) ?? listEl;
      else el = pagesEl?.scrollerOf(nav.here);
      el?.focus({ preventScroll: true });
    });
  }

  // ---- Where you are ----
  const first = untrack(() => (at ? resolveAt(at.key) : null));
  /** Where Settings opens in a layout: `at`, else A's list or B's General. */
  function opening(l: Layout): Nav<Place> {
    const home: Place = l === "A" ? "contents" : "general";
    return navTo(pagesAt<Place>(home), first?.place ?? home, l, first?.from);
  }
  let nav = $state.raw<Nav<Place>>(opening(untrack(() => layout)));
  // While a restore is asked on Your notes, Esc (or Back) answers "Keep mine" first, as its button
  // does: the keyboard back on Restore…. (A layer of its own: one that closes leaves the stack, and
  // Settings' own, answering for it, left Esc and Back with nothing to close.)
  let askingRestore = $derived(!!s.confirmRestore && nav.here === "notes" && !found.trim());
  $effect(() => {
    if (askingRestore) return pushLayer(() => s.keepMine());
  });
  // (The same for a move's question, Pictures and files: Cancel first, the keyboard back on the button
  // that asked.)
  let askingMove = $derived(!!filesPlaceRow.ask && nav.here === "notes" && !found.trim());
  $effect(() => {
    if (askingMove) return pushLayer(() => filesPlaceRow.dismiss());
  });

  /** Goes to a place: a row, the column, a crumb, a found label, `at`, the tour. A page entered
   * from above opens at its top (or at `part`); going back up keeps where each page was. From a
   * search, the search's dip is the move (no slide under it). */
  function go(place: Place, o: { part?: PartKey; from?: PageKey; keepQuery?: boolean } = {}) {
    const finding = !!found.trim();
    // (A found label had the keyboard: it goes as the results do, so the page's scroller takes it
    // once they have, as a page gone into does.)
    const fromLabel = finding && !o.keepQuery && !!(document.activeElement as HTMLElement | null)?.closest?.(".found");
    if (!o.keepQuery) q = "";
    left = "";
    const from = nav.here;
    const up = nav.trail.includes(place);
    moveTo(navTo(nav, place, layout, o.from), !finding);
    const h = nav.here;
    if (isPagePlace(h) && (!up || o.part)) {
      // (Instant on arriving; smooth on the page already open.)
      const scroll = () => pagesEl?.scrollToPart(h, o.part ?? null, from === h && !finding);
      if (finding && !o.keepQuery) void syncFound().then(scroll);
      else void tick().then(scroll);
    }
    if (fromLabel && isPagePlace(h))
      void syncFound().then(() => {
        const a = document.activeElement;
        if (nav.here === h && !found.trim() && (!a || a === document.body || !!sheetEl?.contains(a))) pagesEl?.scrollerOf(h)?.focus({ preventScroll: true });
      });
  }
  s.go = (place, o) => go(place, o);
  s.close = () => onClose();

  /** Where you are changes; the screens move there (`slide` false: under a search's dip). */
  function moveTo(next: Nav<Place>, slide = true) {
    const from = nav.here;
    if (next === nav) return;
    nav = next;
    if (slide && from !== next.here && !found.trim()) void play(from, next.here);
    if (layout === "B") rowAfter();
  }
  /** B: the keyboard on the column goes with the page (F1, Back, Forward): on the row of the page
   * gone to, never left on the one before. */
  function rowAfter() {
    const a = document.activeElement;
    if (settingsTour.open || !a || !navEl?.contains(a)) return;
    navEl.querySelector<HTMLElement>(`[data-page-row="${pageOf(nav)}"]`)?.focus({ preventScroll: true });
  }

  // Back: out of the search first (one level), else up one level (A: All keys → its page → the
  // list → closed; B: All keys → its page → closed).
  let left = "";
  function onBack() {
    if (q.trim()) {
      left = q;
      q = "";
      return;
    }
    const b = back(nav);
    if (!b) return onClose();
    moveTo(b);
  }
  function onForward() {
    if (left && !q.trim()) {
      q = left;
      left = "";
      return;
    }
    const f = forward(nav);
    if (f) moveTo(f);
  }

  // ---- The search's dip ----
  let findDip: Promise<void> | null = null;
  /** The screens take the field's text: at once while typing on; through a dip when the search
   * starts or ends (resolves once they show it). */
  function syncFound(): Promise<void> {
    if (findDip) return findDip;
    if (!!q.trim() === !!found.trim()) {
      found = q;
      return Promise.resolve();
    }
    return (findDip = dip([bodyEl], () => {
      // (A move under way ends at the turn, unseen.)
      endMoves();
      findDip = null;
      found = q;
    }));
  }
  $effect(() => {
    void q;
    untrack(() => void syncFound());
  });

  // ---- Moves between places (lib/motion.ts: A's push, B's drift) ----
  let navEl = $state<HTMLElement>();
  let bodyEl = $state<HTMLElement>();
  let listEl = $state<HTMLElement>();
  /** Places kept in sight while they move out, besides the one you are on. */
  let showing = $state.raw<Place[]>([]);
  /** A screen moving: in (`to` 1) or out (0), with the track it plays (`played`). */
  type Run = { place: Place; el: HTMLElement; played: Played; to: 0 | 1; r?: HeldReplay };
  let runs: Run[] = [];
  let moveId = 0;
  /** A place gone to whose move hasn't started yet (it was never seen). */
  let pendingIn: Place | null = null;
  /** A screen this faint is as good as gone (a page passed by within its delay). */
  const GONE = 0.02;
  /** What had the keyboard when a place was gone to (its row, its button): Back gives it back. */
  const openers = new Map<Place, HTMLElement>();
  const screenOf = (p: Place) => (p === "contents" ? listEl : pagesEl?.scrollerOf(p));
  const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
  const unstyle = (el: HTMLElement) => ((el.style.zIndex = ""), (el.style.pointerEvents = ""));

  /** Plays one screen's run. Each ends on its own: a screen faded out leaves `showing` at once,
   * never drawn whole again under the one still coming. One going out takes no
   * clicks. */
  function start(place: Place, el: HTMLElement, played: Played, to: 0 | 1, from: number) {
    const me: Run = { place, el, played, to };
    runs.push(me);
    if (!to) el.style.pointerEvents = "none";
    me.r = replayHeld(el, played, to, from, () => letGo(me));
  }
  function letGo(me: Run) {
    if (!runs.includes(me)) return;
    runs = runs.filter((r) => r !== me);
    unstyle(me.el);
    if (!me.to && !runs.some((r) => r.place === me.place)) showing = showing.filter((p) => p !== me.place);
  }

  /** Ends every move at once, where it was going (a switch, a search). */
  function endMoves() {
    moveId++;
    pendingIn = null;
    const rs = runs;
    runs = [];
    for (const r of rs) {
      r.r?.finish();
      unstyle(r.el);
      r.el.style.visibility = "";
    }
    if (showing.length) showing = [];
  }

  async function play(from: Place, to: Place) {
    const m = moveOf(from, to, layout);
    if (m.kind === "none") return;
    const id = ++moveId;
    const forward = m.kind === "drift" || !m.back;
    const had = document.activeElement as HTMLElement | null;
    if (forward && had && had !== findEl && sheetEl?.contains(had)) openers.set(to, had);
    // (Gone past before its move ever started: it was never seen.)
    const unseen = pendingIn === from;
    pendingIn = to;
    // (A page made just now, or never laid out, is laid out in a frame of its own, unseen.)
    const fresh = isPagePlace(to) && !pagesEl?.isLaid(to);
    // What moves now goes on as it is seen until this move takes over.
    if (!showing.includes(from)) showing = [...showing, from];
    await tick();
    if (id !== moveId) return;
    const inEl = screenOf(to);
    const outEl = screenOf(from);
    if (!inEl || !outEl) {
      pendingIn = null;
      return void (showing = showing.filter((p) => runs.some((r) => r.place === p && !r.to)));
    }
    if (fresh) {
      // (The move, transform and opacity only, starts on the frame after.)
      inEl.style.visibility = "hidden";
      await frame();
      await frame();
      inEl.style.visibility = "";
      if (id !== moveId) return;
    }
    pendingIn = null;
    const pIn = m.kind === "push" ? pushIn(inEl, { back: m.back }) : driftIn(inEl, { dir: m.dir });
    const pOut = m.kind === "push" ? pushOut(outEl, { back: m.back }) : driftOut(outEl, { dir: m.dir });
    // The move taking over. The two screens it moves go on from where each is
    // seen (a move turned back carries on). Another screen fading out finishes its fade; one that
    // was coming goes back the way it came, from where it is; one never seen (passed by within
    // its delay) is simply gone. One still showing whole with no move of its own (a move passed
    // by before it started) fades out.
    const old = runs;
    runs = [];
    const seen = new Map<Place, number>();
    const prior = new Map<Place, Played>();
    for (const r of old) {
      const t = r.r?.t() ?? r.to;
      if (r.place === to || r.place === from) {
        seen.set(r.place, t);
        prior.set(r.place, r.played);
        r.r?.cancel();
        unstyle(r.el);
      } else if (!r.to) runs.push(r);
      else {
        r.r?.cancel();
        unstyle(r.el);
        if (t > GONE) start(r.place, r.el, r.played, 0, t);
      }
    }
    for (const p of showing) {
      if (p === from || p === to || old.some((r) => r.place === p)) continue;
      const el = screenOf(p);
      if (el) start(p, el, pOut, 0, 1);
    }
    const top = m.kind === "push" ? (m.back ? outEl : inEl) : null;
    const was = unseen ? 0 : (seen.get(from) ?? 1);
    // (A screen caught moving goes on along its own track, the other way: it never jumps.)
    if (was > GONE) start(from, outEl, prior.get(from) ?? pOut, 0, was);
    start(to, inEl, prior.get(to) ?? pIn, 1, seen.get(to) ?? 0);
    // (Only while it moves: its run's end takes this off again.)
    if (top && runs.some((r) => r.el === top)) top.style.zIndex = "1";
    showing = [...new Set(runs.filter((r) => !r.to).map((r) => r.place))];
    keyboardAfter(from, to, forward, inEl);
  }

  /** Where the keyboard goes after a move. It stays in the search field, and in B's column; else
   * a place gone into takes it (its scroller, labelled by its heading), and Back gives it to
   * what opened the place left (A's row for its page, the row that opened All keys). */
  function keyboardAfter(from: Place, to: Place, forward: boolean, inEl: HTMLElement) {
    // (The tour's moves leave the keyboard in its bubble.)
    if (settingsTour.open) return;
    const a = document.activeElement as HTMLElement | null;
    if (!sheetEl || a === findEl || (a && a !== document.body && !sheetEl.contains(a))) return;
    if (layout === "B" && a && navEl?.contains(a)) return;
    let el: HTMLElement | null | undefined = null;
    if (!forward) {
      const o = openers.get(from);
      el = o?.isConnected && inEl.contains(o) ? o : to === "contents" ? inEl.querySelector<HTMLElement>(`[data-page-row="${from}"]`) : null;
      openers.delete(from);
    }
    (el ?? inEl).focus({ preventScroll: true });
  }

  // ---- The dip (lib/motion.ts dipOut, dipIn) ----
  let dipQueue: (() => void)[] = [];
  let dipEls = new Set<HTMLElement>();
  let dipWait: Promise<void> | null = null;
  const dipRuns = new Map<HTMLElement, HeldReplay>();
  /** Fades `els` out, runs `apply`, brings them back once the page shows it. Asked again while
   * fading out, it does both at the same turn. */
  function dip(els: (HTMLElement | undefined)[], apply: () => void): Promise<void> {
    dipQueue.push(apply);
    for (const e of els) if (e) dipEls.add(e);
    if (dipWait) return dipWait;
    return (dipWait = (async () => {
      // (Never at once, even with nothing to fade out: whoever asked holds the turn first.)
      await null;
      const out = dipOut();
      if (out.duration) {
        await Promise.all(
          [...dipEls].map((e) => {
            const was = dipRuns.get(e);
            const from = was ? was.t() : 1;
            was?.cancel();
            return new Promise<void>((r) => dipRuns.set(e, replayHeld(e, out, 0, from, () => ((e.style.opacity = "0"), r()))));
          }),
        );
      }
      // (Nothing to fade out, with reduced motion: gone at once, as a fade out ends, so what is new
      // is never seen whole before it fades in.)
      else
        for (const e of dipEls) {
          dipRuns.get(e)?.cancel();
          dipRuns.delete(e);
          e.style.opacity = "0";
        }
      const todo = dipQueue;
      const all = [...dipEls];
      dipQueue = [];
      dipEls = new Set();
      dipWait = null;
      for (const f of todo) f();
      await tick();
      // (What changed is laid out, unseen, in the frame after the turn; the fade in starts on the
      // one after that, so a long first layout never eats it: it plays whole.)
      await frame();
      await frame();
      for (const e of all) {
        // (Asked again meanwhile: that dip brings it back, after its own turn.)
        if (dipWait && dipEls.has(e)) continue;
        dipRuns.get(e)?.cancel();
        const r = replayHeld(e, dipIn(), 1, 0, () => dipRuns.delete(e));
        e.style.opacity = "";
        dipRuns.set(e, r);
      }
    })());
  }

  // ---- Pages made ahead ----
  // Once Settings is open (its own motion over, two frames on), the other pages are made one
  // per calm moment, and laid out unseen in the next: A in the list's order, B nearest first,
  // All keys and gestures last. (Not in the warm-up off the page: `whole` makes them all, and
  // no effect runs there.)
  $effect(() => {
    if (whole) return;
    let gone = false;
    const stop = () => gone;
    void (async () => {
      await new Promise((r) => setTimeout(r, PUSH_MS));
      await frame();
      await frame();
      await calmMoment(stop, 20);
      if (gone) return;
      listMade = navMade = true;
      // (Never during a move or a dip: their frames look calm, the main thread idle while the
      // screens glide, and a page made then cost the move its frames.)
      const still = async () => {
        while (!gone && (runs.length || pendingIn || dipWait || findDip)) await new Promise((r) => setTimeout(r, 120));
      };
      for (;;) {
        if (gone) return;
        const next = premakeOrder(layout, nav.here).find((p) => !pagesEl?.isMade(p));
        if (!next) return;
        await calmMoment(stop, 20);
        await still();
        if (gone) return;
        pagesEl?.make(next);
        // (And laid out once, unseen, in the moment after: its first showing finds it ready.)
        await tick();
        await calmMoment(stop, 20);
        await still();
        if (gone) return;
        await pagesEl?.settle(next);
      }
    })();
    return () => void (gone = true);
  });

  let crumbs = $derived<Crumb[]>(crumbsOf(nav, layout, searching).map((c) => ({ label: t(c.name), go: c.to ? () => go(c.to!) : undefined })));
  // The pages' names, so the path holds one shape per width from page to page (ViewHeader). (All
  // keys and gestures, a level further and much longer, takes its own: in French it fits the
  // smallest window in no shape, and every page's name was then cut with it.)
  let steady = $derived(PAGES.map((p) => t(p.name)));

  // `at`: there at once on opening (the sheet's own motion plays), later again on each ask.
  $effect(() => {
    const a = at;
    if (!a) return;
    untrack(() => {
      const r = resolveAt(a.key);
      go(r.place, { part: r.part, from: r.from });
    });
  });

  // The tour moves Settings through this (lib/settingsTour.svelte.ts).
  $effect(() =>
    settingsTour.attach({
      here: () => nav.here,
      layout: () => layout,
      go: (place, o) => go(place, { ...o, keepQuery: true }),
      query: () => q,
      setQuery: (v) => (q = v),
      sheet: () => sheetEl,
      // (The pages not made yet, one a frame, each laid out once unseen: the tour's search finds
      // them ready, also when it comes before a calm moment has made them.)
      ahead: async () => {
        for (const p of premakeOrder(layout, nav.here)) {
          if (!pagesEl || pagesEl.isMade(p)) continue;
          pagesEl.make(p);
          await tick();
          await pagesEl.settle(p);
        }
      },
      under: () => (nav.here === "keys" ? pageOf(nav) : null),
      restore: ({ place, q: v, under }) => {
        // (All keys reached from Help comes back under Help.)
        go(place, under ? { from: under } : {});
        // (Forward never comes down into the tour's own places.)
        if (nav.ahead.length) nav = { ...nav, ahead: [] };
        q = v;
        findEl?.focus();
      },
    }),
  );

  // The tour starts by itself once, at the first plain opening (not one at a place: F1, the "?"
  // menu, Back from the Archive…), once the opening motion is over and a quiet moment after; not
  // while a search is typed or a shortcut recorded, the window hidden or peeking, something over
  // Settings, or the sheet too small: then it waits for the next plain opening
  // (lib/settingsTourPlan.ts `mayStart`).
  $effect(() => {
    if (whole || untrack(() => at)) return;
    const n = layerCount();
    const id = setTimeout(() => {
      const r = sheetEl?.getBoundingClientRect();
      maybeStartSettingsTour({ at: false, query: q, recording: !!s.recording, hidden: document.hidden || store.peek, w: r?.width ?? 0, h: r?.height ?? 0, covered: layerCount() > n });
    }, OPENING_MS + QUIET_MS);
    return () => clearTimeout(id);
  });

  // Ctrl+F while Settings is open: its own search field (not while a shortcut is being recorded:
  // then every key is the new shortcut's).
  $effect(() => {
    const key = (e: KeyboardEvent) => {
      if (s.recording || settingsTour.open) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && latinKey(e) === "f") {
        e.preventDefault();
        e.stopPropagation();
        findEl?.focus();
        findEl?.select();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  function findKey(e: KeyboardEvent) {
    // First Esc empties the field; the next one closes Settings. (An Esc that cancels a composed
    // character does neither.)
    if (e.key === "Escape" && q && !composing(e)) {
      e.preventDefault();
      e.stopPropagation();
      q = "";
    }
    // Alt+Left and Alt+Right are Back and Forward here too (they mean nothing in a one-line
    // field; the app's own leave a field's keys alone).
    else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) (e.key === "ArrowLeft" ? onBack : onForward)();
    }
  }
  /** Page Up / Page Down from outside the screens (the search field, where Settings opens with the
   * keyboard, the column, the header): they scroll the screen showing, as on the board (App's
   * scrollKey). Inside a screen they are its own. */
  function pageKey(e: KeyboardEvent) {
    if ((e.key !== "PageUp" && e.key !== "PageDown") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented || composing(e)) return;
    if (settingsTour.open || bodyEl?.contains(e.target as Node)) return;
    const el = searching ? pagesEl?.foundScroller() : screenOf(nav.here);
    if (!el) return;
    e.preventDefault();
    // (Pressed again, or held, before the last glide is there: from where it was going, so no press
    // loses its distance.)
    const from = paging?.el === el && performance.now() - paging.at < 1000 ? paging.top : el.scrollTop;
    const top = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, from + (e.key === "PageDown" ? 0.85 : -0.85) * el.clientHeight));
    if (reduced()) return el.scrollTo({ top });
    const me = (paging = { el, top, at: performance.now() });
    const over = () => void (paging === me && (paging = null));
    el.addEventListener("scrollend", over, { once: true });
    el.addEventListener("wheel", over, { once: true, passive: true });
    el.scrollTo({ top, behavior: "smooth" });
  }
  /** Where Page Up / Page Down is gliding a screen to (none once it rests, or the wheel takes over). */
  let paging: { el: HTMLElement; top: number; at: number } | null = null;
  let floating = $derived(store.win.mode === "floating" || undefined);
</script>

<!-- (The keyboard comes in: to its search, or to the sheet when it opens on a place.) -->
<div
  class="sheet settings-sheet"
  data-layout={layout}
  role="dialog"
  aria-label={t("Settings")}
  tabindex="-1"
  bind:this={sheetEl}
  onkeydown={pageKey}
  transition:sheet|global
  use:quietOut
  use:modal={{ initial: untrack(() => at) ? "self" : "#settings-find" }}
>
  <div class="head" data-drag-area={floating}>
    <ViewHeader {crumbs} {steady} big={24} {onBack} {onClose} />
  </div>
  <div class="find" data-drag-area={floating}>
    <!-- (The whole field is a control: its icon and edges never move the window.) -->
    <div class="find-field" data-no-drag>
      <Icon name="search" size={16} />
      <label for="settings-find" class="visually-hidden">{t("Search settings")}</label>
      <input id="settings-find" bind:this={findEl} bind:value={q} onkeydown={findKey} placeholder={t("Search settings · Ctrl+F")} data-tip={t("Search settings")} data-tip-keys="Ctrl+F" autocomplete="off" spellcheck="false" />
      {#if q}
        <button class="clear" transition:fadeQuick aria-label={t("Clear the search")} data-tip={t("Clear")} data-tip-keys="Esc" onclick={() => ((q = ""), findEl?.focus())}><Icon name="close" size={14} stroke={2} /></button>
      {/if}
    </div>
  </div>
  <!-- B's column (always made; shown in B). -->
  <div class="nav" bind:this={navEl}>
    {#if navMade}<SideNav here={pageOf(nav)} {searching} onOpen={(p) => go(p)} />{/if}
  </div>
  <!-- The screens: A's contents and the kept pages, one over the other. -->
  <div class="body" bind:this={bodyEl}>
    <div class="list" class:shown={(layout === "A" && nav.here === "contents" && !searching) || showing.includes("contents")} class:toast-room={toastRoom} tabindex="-1" bind:this={listEl}>
      {#if listMade}<Contents onOpen={(p) => go(p)} />{/if}
    </div>
    <Pages bind:this={pagesEl} here={nav.here} q={found} {layout} {whole} {toastRoom} {showing} onFound={(p, part) => go(p, { part })} />
  </div>
  <!-- The Settings tour, over the whole sheet (built with it in the warm-up). -->
  {#if settingsTour.open || whole}<SettingsTour rehearse={whole && !settingsTour.open} />{/if}
</div>

<style>
  /* A: the header, the search, then the contents or a page, in one column. */
  .sheet {
    position: absolute;
    inset: 0;
    z-index: 40;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    grid-template-areas: "head" "find" "body";
    row-gap: var(--s2);
    padding: 0 var(--s6);
    background: var(--ground);
    /* (Each scroller's own room round what it holds: A's run to the window's edges. A bar takes
       its 10 px of the room on the right, which is kept for it when there is none, so every page
       lines up with the search field and nothing moves as a bar comes or goes.) */
    --room-t: 0px;
    --room-l: var(--s6);
    --room-r: calc(var(--s6) - var(--gutter));
  }
  /* B: the header across; under it the column (the search, then the pages) and the page beside. */
  .sheet[data-layout="B"] {
    grid-template-columns: 232px 48px minmax(0, 600px) minmax(0, 1fr);
    grid-template-areas: "head head head head" "find . body ." "nav . body .";
    /* (6 px round the page and the column for what is drawn outside a control: a focus ring, the
       chosen card's edge. On the right the page's scroller runs to the window's edge, its bar
       there, and what it holds stays in its own column, 600 px at most.) */
    --room-t: 6px;
    --room-l: 6px;
    /* (Wider than the column and the page need, 880 px, they stand in the middle of the window, as
       Tidy does: 1.6.1 brought docked panels up to 1400 px, and half of it was empty.) */
    --side: max(var(--s6), calc((100cqw - 880px) / 2));
    padding: 0 var(--side);
    --pages-w: calc(100cqw - 232px - 48px - var(--side) + var(--room-l));
    --room-r: max(var(--s6) - var(--gutter), var(--pages-w) - var(--room-l) - 600px - var(--gutter));
  }
  .head {
    grid-area: head;
    padding-top: var(--s3);
  }
  .sheet[data-layout="B"] .head {
    margin-right: calc(var(--s6) - var(--side));
  }
  .find {
    grid-area: find;
  }
  .nav {
    grid-area: nav;
    display: none;
    min-height: 0;
    /* (Room for the rows' rings, and for its bar in a short window, in the gap beside it: the
       rows stay as wide as the field.) */
    margin: -6px calc(-6px - var(--gutter)) 0 -6px;
    padding: 6px 6px var(--s3);
    overflow-y: auto;
    scrollbar-gutter: stable;
  }
  .sheet[data-layout="B"] .nav {
    display: block;
  }
  /* The screens' cell: they slide and drift inside it, clipped at its edges. */
  .body {
    grid-area: body;
    position: relative;
    min-height: 0;
    overflow: hidden;
  }
  /* (B's pages take a little more than the cell, and clip themselves: Pages.svelte.) */
  .sheet[data-layout="B"] .body {
    overflow: visible;
  }
  .sheet[data-layout="A"] .body {
    margin: var(--s1) calc(-1 * var(--s6)) 0;
  }
  .list {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    padding: 0 var(--room-r) var(--s6) var(--room-l);
    display: none;
    background: var(--ground);
  }
  .list:focus {
    outline: none;
  }
  .list.shown {
    display: block;
  }
  .list.toast-room {
    padding-bottom: calc(var(--s6) + 60px);
  }
  .find-field {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s2);
    height: 38px;
    padding: 0 6px 0 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    color: var(--icon);
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .find-field:focus-within {
    border-color: color-mix(in srgb, var(--ink) 35%, var(--line));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .find-field input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-base);
  }
  .find-field input::placeholder {
    color: var(--muted);
  }
  .clear {
    flex: none;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .clear:hover {
    background: var(--hover);
    color: var(--ink);
  }
  /* (It takes the keyboard itself when it opens: no ring round the whole view.) */
  .sheet:focus {
    outline: none;
  }
</style>
