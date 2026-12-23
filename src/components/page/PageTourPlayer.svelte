<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  import type { Box, CloseWhy, Piece } from "../../lib/writingTourPlan";
  import type { PageTourRun } from "../../lib/writingTour.svelte";
  import type { StationPicture } from "./PageTourStation.svelte";

  /** What a sample a station brings is (drawn by the scene's `sample` snippet, inert). */
  export interface SampleSpot {
    kind: string;
    box: Box;
    lead: number;
    lines: number;
  }
  /** A station's place: its lit window, what it brings, and which way its card goes first. */
  export interface Lit {
    win: Box;
    sample?: SampleSpot | null;
    /** Its card under its thing first (a small thing at the top). */
    under?: boolean;
    /** Its card left of its thing first (a thing at the right edge). */
    left?: boolean;
  }
  /** A station's words, as they show. */
  export interface Shown {
    title: string;
    pieces: Piece[];
    picture?: StationPicture | null;
  }
  /** One tour's own part: where it is drawn, what each station lights, what it puts back. The player
   * does the rest (the veil, the window, the card, the keys, every way out, both ways animated). */
  export interface TourScene {
    run: PageTourRun;
    /** The area the layer covers (its box gives the stations' px). */
    view(): HTMLElement | null;
    words(i: number): Shown;
    /** As the run starts (once the view is found): notes what to give back. False: it can't start
     * here. */
    begin?(v: HTMLElement): boolean | void;
    /** Station `i`: its lit window (`move`: the place's own moves, a scroll, glide there). Null: its
     * thing isn't there. */
    place(i: number, c: { V: DOMRect; room: Box; sheet: boolean; st: { w: number; h: number }; move: boolean }): Lit | null;
    /** As it closes, however. */
    leave?(why: CloseWhy): void;
    /** Something covers its place: it closes ("covered"). Read reactively. */
    covered(): boolean;
    /** Its place went: it closes ("gone"). Read reactively. */
    gone?(): boolean;
  }
</script>

<script lang="ts">
  // The player of the short tours (pageTours.ts), drawn over the place it points at: each station a
  // card beside what it names, the rest under the quick tour's veil with a lit window on the thing.
  // The window and the card glide from one station to the next, the card's words sliding the way you
  // go, both ways; the card fades in as it starts and out as it closes. Docked or narrow, the card is
  // a sheet at the place's foot. Less motion: the moves are fades, the samples still.
  //
  // While it shows nothing else reaches the place: no press, wheel or key (this layer over it, the
  // keys taken first), no Undo. Esc, ×, Skip, Done, Back from the first station close it; a view over
  // the place, Dobo hidden, a field outside pressed close it too ("covered"), the place going ("gone").
  // Each tour's scene says what it lights and puts back (PageTour.svelte: writing and details on a
  // page; PageTourBeside.svelte: the page beside, on the board). Mounted as its tour opens: nothing
  // here runs at a rehearsal.
  import { mount, tick, unmount, untrack, type Snippet } from "svelte";
  import PageTourStation from "./PageTourStation.svelte";
  import { placeStation, roomOf, stationForm } from "../../lib/writingTourPlan";
  import { keyKept, keyPlace, tourKey } from "../../lib/wallTourPlan";
  import { pushLayer } from "../../lib/layers";
  import { holdCornerOver } from "../../lib/cornerAside.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { reduced } from "../../lib/motion";

  let { scene, sample }: { scene: TourScene; sample?: Snippet<[SampleSpot, number]> } = $props();

  const run = untrack(() => scene.run);
  const n = run.n;
  let rootEl = $state<HTMLElement>();
  let nextEl = $state<HTMLButtonElement>();
  const view = () => scene.view();

  /** It shows: open, and this player's. */
  let on = $derived(run.open);

  /** The station drawn (-1: none yet). */
  let cur = $state(-1);
  let form = $state({ sheet: false, w: 320 });
  let spot = $state.raw<{ win: Box; at: { x: number; y: number }; sample: SampleSpot | null } | null>(null);
  /** The window and the card glide between stations (not as they first come, nor with less motion). */
  let glides = $state(false);
  /** Each station's height at `form.w` (measured off the place as the run starts). */
  let heights: number[] = [];
  /** Where the keyboard was as it started. */
  let focusWas: HTMLElement | null = null;

  let words = $derived.by(() => {
    void i18n.lang;
    return cur >= 0 ? scene.words(cur) : null;
  });

  $effect(() => {
    if (!on) return;
    untrack(begin);
    return run.onClose(leave);
  });
  // (Each move: the window and the card glide to the next station.)
  $effect(() => {
    if (!on) return;
    const i = run.i;
    untrack(() => {
      if (cur < 0 || i === cur) return;
      place(i, true);
      cur = i;
    });
  });

  function begin() {
    const v = view();
    if (!v || scene.begin?.(v) === false) return void run.close("gone");
    focusWas = document.activeElement as HTMLElement | null;
    glides = false;
    measure(v);
    place(0, true);
    if (!spot) return void run.close("gone");
    cur = 0;
    run.showing();
    // (The keyboard to the card once it's drawn; the window and the card glide from then on.)
    void tick().then(() => {
      if (!on) return;
      nextEl?.focus({ preventScroll: true });
      requestAnimationFrame(() => on && (glides = !reduced()));
    });
  }

  /** The stations' form for this place, and each one's height drawn there (off the place, at once). */
  function measure(v: HTMLElement) {
    form = stationForm({ w: v.clientWidth, h: v.clientHeight });
    const host = document.createElement("div");
    host.style.cssText = `position:absolute;left:0;top:0;width:${form.w}px;visibility:hidden;pointer-events:none`;
    (rootEl ?? v).appendChild(host);
    heights = Array.from({ length: n }, (_, i) => {
      const w = scene.words(i);
      let h = 180;
      try {
        const made = mount(PageTourStation, { target: host, props: { i, n, tab: t(run.def.name), title: w.title, pieces: w.pieces, picture: w.picture ?? null, sheet: form.sheet, still: true, uid: `page-tour-measure` }, intro: false });
        h = (host.firstElementChild as HTMLElement | null)?.offsetHeight ?? h;
        unmount(made);
      } catch {
        // (An estimate then.)
      }
      return h;
    });
    host.remove();
  }

  /** Station `i` placed: its thing found (the place moved for it), its window, its card beside. */
  function place(i: number, move: boolean) {
    const v = view();
    if (!v) return;
    const V = v.getBoundingClientRect();
    const room = roomOf({ w: V.width, h: V.height });
    const st = { w: form.w, h: heights[i] ?? 180 };
    const lit = scene.place(i, { V, room, sheet: form.sheet, st, move });
    if (!lit) return;
    const p = placeStation(lit.win, st, room, form.sheet, !!lit.under, !!lit.left);
    spot = { win: lit.win, at: { x: p.x, y: p.y }, sample: lit.sample ?? null };
  }

  // ---- Closing, however ----
  function leave(why: CloseWhy) {
    scene.leave?.(why);
    // (The keyboard back where it was, unless something else took it.)
    const a = document.activeElement as HTMLElement | null;
    if (why !== "gone" && (!a || a === document.body || rootEl?.contains(a))) {
      const to = focusWas;
      if (to?.isConnected && to !== document.body && !rootEl?.contains(to)) to.focus({ preventScroll: true });
      else view()?.focus({ preventScroll: true });
    }
    focusWas = null;
    cur = -1;
    glides = false;
  }
  // (Something over its place or taking the window: it closes; its place gone, too.)
  $effect(() => {
    if (!on) return;
    if (scene.gone?.()) untrack(() => run.close("gone"));
    else if (scene.covered()) untrack(() => run.close("covered"));
  });
  $effect(() => {
    if (!on) return;
    const hidden = () => document.hidden && run.close("covered");
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  });
  // (A field out of its place pressed, the entry line say: the tour gives way to it.)
  $effect(() => {
    if (!on) return;
    const field = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || rootEl?.contains(el)) return;
      if (el.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) run.close("covered");
    };
    document.addEventListener("pointerdown", field, true);
    return () => document.removeEventListener("pointerdown", field, true);
  });
  // (Its place changing size as it shows (the window, docking, the boards' tree): once it rests, the
  // stations are measured and placed again for the room there is, the window gliding there.)
  $effect(() => {
    const v = on ? view() : null;
    if (!v) return;
    let rest: ReturnType<typeof setTimeout> | undefined;
    let size = { w: v.clientWidth, h: v.clientHeight };
    const ro = new ResizeObserver(() => {
      clearTimeout(rest);
      rest = setTimeout(() => {
        if (!on || cur < 0) return;
        const now = { w: v.clientWidth, h: v.clientHeight };
        if (Math.abs(now.w - size.w) < 2 && Math.abs(now.h - size.h) < 2) return;
        size = now;
        measure(v);
        place(cur, true);
      }, 120);
    });
    ro.observe(v);
    return () => {
      ro.disconnect();
      clearTimeout(rest);
    };
  });
  // (Its words in another language: measured again.)
  $effect(() => {
    void i18n.lang;
    untrack(() => {
      const v = on && cur >= 0 ? view() : null;
      if (!v) return;
      measure(v);
      place(cur, false);
    });
  });
  // (The corner's buttons, drawn over the place's foot, step aside while it shows.)
  $effect(() => {
    if (on) return holdCornerOver();
  });
  // (Taken off the screen as it shows: its place going.)
  $effect(() => () => {
    if (run.open) run.close("gone");
  });

  // ---- Esc, Back and Forward (the app's own: Alt+Left, the mouse's side buttons) ----
  $effect(() => {
    if (!on) return;
    return pushLayer(() => run.close("done"), { back: () => run.back(), forward: () => void (!run.last && run.next()) }, { place: true });
  });

  // ---- The keys: → / Enter next, ← back, Esc closes, Tab stays in the card; none reaches the place
  // or the app (no Undo, no typing). ----
  $effect(() => {
    if (!on) return;
    const mine = (el: Element) => !!rootEl?.contains(el) || !!view()?.contains(el);
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      // (A field, a menu or a dialog out of the place that has the keyboard keeps its own keys.)
      if (keyKept(keyPlace(a, mine), e)) return;
      const onButton = !!a && !!rootEl?.contains(a) && a.tagName === "BUTTON";
      const k = tourKey(e, onButton);
      if (k === "pass" && e.key !== "Backspace") return;
      if (k === "tab") return trap(e);
      e.stopPropagation();
      if (k === "stop" || k === "pass" || k === "turn") {
        if (e.ctrlKey || e.metaKey || e.key === "Backspace" || e.key === "Delete" || e.key === " ") e.preventDefault();
        return;
      }
      e.preventDefault();
      if (k === "close") run.close("done");
      else if (k === "next") run.next();
      else if (k === "back") run.back();
      else if (k === "press") a?.click();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  /** Tab stays in the card. */
  function trap(e: KeyboardEvent) {
    e.stopPropagation();
    const box = rootEl?.querySelector<HTMLElement>("[data-page-tour-station]");
    const all = box ? [...box.querySelectorAll<HTMLElement>("button:not(:disabled)")] : [];
    if (!all.length) return e.preventDefault();
    const a = document.activeElement as HTMLElement | null;
    const i = a ? all.indexOf(a) : -1;
    const to = i < 0 ? all[0] : e.shiftKey ? (i === 0 ? all[all.length - 1] : null) : i === all.length - 1 ? all[0] : null;
    if (to) {
      e.preventDefault();
      to.focus();
    }
  }

  // ---- The pointer: the layer is over the whole place; no press, wheel or menu reaches it (the
  // card's own buttons still work). The mouse's side buttons go on to the app's Back. ----
  function guard(node: HTMLElement) {
    const stop = (e: Event) => e.stopPropagation();
    const press = (e: PointerEvent) => {
      e.stopPropagation();
      if (e.button !== 3 && e.button !== 4 && !(e.target as Element | null)?.closest?.("button")) e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      e.stopPropagation();
      e.preventDefault();
    };
    const menu = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    // (Never "click": the card's buttons take theirs from the page's root, Svelte's way.)
    const kinds = ["pointerup", "dblclick"] as const;
    node.addEventListener("pointerdown", press);
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("contextmenu", menu);
    for (const k of kinds) node.addEventListener(k, stop);
    return {
      destroy() {
        node.removeEventListener("pointerdown", press);
        node.removeEventListener("wheel", wheel);
        node.removeEventListener("contextmenu", menu);
        for (const k of kinds) node.removeEventListener(k, stop);
      },
    };
  }

  // ---- Motion, both ways (less motion: fades) ----
  const outCubic = (k: number) => 1 - Math.pow(1 - k, 3);
  const veilIn = (_n: Element) => ({ duration: reduced() ? 140 : 260, css: (k: number) => `opacity:${k.toFixed(3)}` });
  const cardIn = (_n: Element) =>
    reduced() ? { duration: 140, css: (k: number) => `opacity:${k}` } : { delay: 80, duration: 300, easing: outCubic, css: (k: number, u: number) => `opacity:${Math.min(1, k * 1.4).toFixed(3)};translate:0 ${(u * 10).toFixed(2)}px;scale:${(1 - u * 0.015).toFixed(4)}` };
  const sampleIn = (_n: Element) =>
    reduced() ? { duration: 140, css: (k: number) => `opacity:${k}` } : { delay: cur <= 0 ? 120 : 200, duration: 280, easing: outCubic, css: (k: number, u: number) => `opacity:${k.toFixed(3)};translate:0 ${(u * 8).toFixed(2)}px` };
  const fadeOut = (_n: Element) => ({ duration: reduced() ? 100 : 180, css: (k: number) => `opacity:${k.toFixed(3)}` });
</script>

<div class="page-tour" class:on class:glides bind:this={rootEl} data-page-tour-layer={run.def.id}>
  {#if on && spot}
    <div class="catch" use:guard>
      <!-- The veil, cut out where the window is (its huge shadow), and the window's soft ring. -->
      <div class="win" style:left="{spot.win.x}px" style:top="{spot.win.y}px" style:width="{spot.win.w}px" style:height="{spot.win.h}px" in:veilIn|global out:fadeOut|global aria-hidden="true"></div>
      {#key cur}
        {#if spot.sample && sample}
          <div class="sample-at" style:left="{spot.sample.box.x}px" style:top="{spot.sample.box.y}px" style:width="{spot.sample.box.w}px" in:sampleIn|global out:fadeOut|global>
            {@render sample(spot.sample, cur)}
          </div>
        {/if}
      {/key}
      {#if words}
        <div class="at" class:sheet={form.sheet} style:width="{form.w}px" style:transform="translate({spot.at.x}px, {spot.at.y}px)">
          <div class="card" in:cardIn|global out:fadeOut|global>
            <PageTourStation
              i={cur}
              {n}
              dir={run.dir}
              tab={t(run.def.name)}
              title={words.title}
              pieces={words.pieces}
              picture={words.picture ?? null}
              sheet={form.sheet}
              uid="page-tour-{run.def.id}"
              onNext={() => run.next()}
              onBack={() => run.back()}
              onClose={() => run.close("done")}
              bind:next={nextEl}
            />
          </div>
        </div>
      {/if}
    </div>
    <span class="visually-hidden" aria-live="polite">{cur >= 0 ? t(run.def.step, { a: cur + 1, b: n }) : ""}</span>
  {/if}
</div>

<style>
  .page-tour {
    position: absolute;
    inset: 0;
    z-index: 40;
    overflow: hidden;
    pointer-events: none;
    --tour-veil: rgb(30 24 16 / 0.34);
  }
  :global(:root[data-mode="dark"]) .page-tour {
    --tour-veil: rgb(0 0 0 / 0.5);
  }
  .catch {
    position: absolute;
    inset: 0;
    pointer-events: auto;
  }
  /* The lit window: the veil is its shadow, the ring its edge. */
  .win {
    position: absolute;
    box-sizing: border-box;
    border-radius: var(--r-lg);
    box-shadow:
      0 0 0 1.5px color-mix(in srgb, var(--accent) 75%, transparent),
      0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent),
      0 0 0 200vmax var(--tour-veil);
    pointer-events: none;
  }
  .glides .win {
    transition:
      left 0.42s var(--ease-glide),
      top 0.42s var(--ease-glide),
      width 0.42s var(--ease-glide),
      height 0.42s var(--ease-glide);
  }
  .sample-at {
    position: absolute;
  }
  .at {
    position: absolute;
    left: 0;
    top: 0;
  }
  .glides .at {
    transition: transform 0.42s var(--ease-glide);
  }
  @media (prefers-reduced-motion: reduce) {
    .glides .win,
    .glides .at {
      transition: none;
    }
  }
</style>
