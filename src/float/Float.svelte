<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A float on top (W8): one picture or one zone of a Wall in its own small window over the
  // other apps (src-tauri/src/float.rs). The item fills the window, whole, inside a thin margin
  // (its shadow, and the band its edges are sized by); a press on it moves the window. The page
  // moves and sizes it itself (the mouse captured, Rust placing the window as it goes: a window
  // never activated doesn't follow the system's move loop live), the item's shape kept, and wraps
  // the window round the item again when that shape changes (cropped, turned): no transparent
  // band that would catch clicks over the app under it. Its bar comes in while the mouse is over
  // it: its name (a picture's), the see-through slider (the item alone fades, never the bar),
  // click-through, and close. With click-through on, the window can't be clicked any more: it
  // says how to turn that off (Ctrl+Alt+T, or the tray's "Floating pictures" when those keys are
  // in use), then stays quiet.
  //
  // It shows the item live (the board sends it again each time it changes: `float-feed`, each one
  // numbered: the newest kept, whether it comes before its hello's or after); taken
  // off its wall, it says so (an Undo brings it back). It comes in lifting off the wall (a fade
  // and a small grow) and goes the same way back. It never takes the keyboard: Rust shows it
  // inactive and never lets it be activated.
  import Icon from "../components/Icon.svelte";
  import FloatPicture from "./FloatPicture.svelte";
  import FloatZone from "./FloatZone.svelte";
  import { i18n, keysText, t } from "../lib/i18n.svelte";
  import type { Backend } from "../lib/backend";
  import { aspectOf, barParts, edgeAt, feedFor, fitIn, idOfLabel, KEEP_MS, loose, MARGIN, newerFeed, notice, NOTICE_MS, SETTLE_MS, seeThrough, stateFor, TAKEN_MS, turnedBox, withInk, type Edge } from "./floatLogic";
  import type { FloatFeed } from "./feed";
  import { onMount, untrack } from "svelte";
  import { fade } from "svelte/transition";

  let { api }: { api: Backend } = $props();

  // (Its id from its window's name at once: a feed that comes before its hello is its own.)
  let id = $state(untrack(() => idOfLabel(api.label)) ?? "");
  let feed = $state.raw<FloatFeed | null>(null);
  let kind = $state<"picture" | "zone">("picture");
  let opacity = $state(1);
  let through = $state(false);
  let taken = $state(false);
  let keys = $state("Ctrl+Alt+T");
  /** Here (it came in), leaving (it goes out). */
  let here = $state(false);
  let leaving = $state(false);
  /** The mouse is over it (its bar shows), or the slider is held. */
  let over = $state(false);
  let sliding = $state(false);
  /** What it says at its foot just now. */
  let said = $state<"through" | "taken" | null>(null);
  let dark = $state(document.documentElement.dataset.mode === "dark");

  let room = $state({ w: window.innerWidth, h: window.innerHeight });
  /** The scale the window rested at (pictures pick their copy for it). */
  let rested = $state(1);

  /** The item's box in world px (a picture turned: the box round it). */
  let box = $derived.by(() => {
    if (feed?.picture) return turnedBox(feed.picture.w, feed.picture.h, feed.picture.rotation);
    if (feed?.zone) return { w: feed.zone.w, h: feed.zone.h };
    return { w: 0, h: 0 };
  });
  let fit = $derived(fitIn(box, room));
  let parts = $derived(barParts(room.w, kind));
  let gone = $derived(!!feed?.gone);
  /** What it is called (the window's name, its bar's). */
  let name = $derived(feed?.name || (kind === "zone" ? t("Zone") : t("Pasted picture")));

  $effect(() => {
    document.title = t("On top: {name}", { name });
  });
  // (The first scale at once; then each one the window rests at.)
  let first = true;
  $effect(() => {
    const s = fit.scale;
    if (!feed) return;
    const timer = setTimeout(() => (rested = s), first ? 0 : SETTLE_MS);
    first = false;
    return () => clearTimeout(timer);
  });

  /** A see-through as said: "40%", « 40 % » (its space unbreakable). */
  const percent = (o: number) => `${Math.round(o * 100)}${i18n.lang === "fr" ? "\u00a0" : ""}%`;

  // ---- Its state, from Rust ----

  function apply(s: { through: boolean; taken: boolean; keys?: string }) {
    const was = through;
    const wasTaken = taken;
    through = s.through;
    taken = s.taken;
    if (s.keys) keys = s.keys;
    // (The keys are taken as clicks start going through: found in use just after, said again.)
    if (through && (!was || (taken && !wasTaken))) say(notice(s));
    if (!through) said = null;
  }
  /** The whole feed Rust kept (its hello's: every stroke in it), newer or as new as the one shown. */
  function wholeAgain() {
    void api.wallFloatHello().then(
      (h) => {
        const f = feedFor(id, h.feed);
        if (f && (!feed || feed.seq == null || f.seq == null || f.seq >= feed.seq)) feed = withInk(f, feed) ?? f;
      },
      () => {},
    );
  }
  let sayTimer = 0;
  function say(what: "through" | "taken" | null) {
    clearTimeout(sayTimer);
    said = what;
    if (what) sayTimer = window.setTimeout(() => (said = null), what === "taken" ? TAKEN_MS : NOTICE_MS);
  }

  /** Comes in once its window is wrapped round the item (a window kept for an older shape is
   * wrapped first, unseen), or soon. */
  let wrapped: (() => void) | null = null;
  function comeIn() {
    const go = () => requestAnimationFrame(() => requestAnimationFrame(() => (here = true)));
    if (!loose(box, room, fit)) return go();
    const timer = setTimeout(() => ((wrapped = null), go()), 160);
    wrapped = () => {
      clearTimeout(timer);
      wrapped = null;
      go();
    };
  }

  onMount(() => {
    const resize = () => {
      room = { w: window.innerWidth, h: window.innerHeight };
      wrapped?.();
    };
    window.addEventListener("resize", resize);
    const readMode = () => (dark = document.documentElement.dataset.mode === "dark");
    const modes = new MutationObserver(readMode);
    modes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    // (The mode may have been read before it was watched.)
    readMode();
    void api.wallFloatHello().then(
      (h) => {
        id = h.id;
        kind = h.kind;
        opacity = seeThrough(h.opacity);
        const f = feedFor(h.id, h.feed);
        if (!feed || (f && newerFeed(feed, f))) feed = f ?? { id: h.id, kind: h.kind, gone: true, name: null };
        apply(h);
        // (Drawn once as it is, then it comes in: never a first frame half laid out.)
        comeIn();
      },
      () => {},
    );
    // (A picture's strokes come only when they changed: the URL shown kept, or the whole feed
    // asked for if one was missed.)
    api.onEvent("float-feed", (p) => {
      const f = feedFor(id, p);
      if (!f || !newerFeed(feed, f)) return;
      const whole = withInk(f, feed);
      if (whole) feed = whole;
      else wholeAgain();
    });
    api.onEvent("float-state", (p) => {
      const s = stateFor(id, p);
      if (s) apply(s);
    });
    api.onEvent("float-leave", (p) => {
      if (p === id) leaving = true;
    });
    return () => {
      window.removeEventListener("resize", resize);
      modes.disconnect();
    };
  });

  // ---- What it does ----

  // A move or a resize by the mouse: the pointer captured, each step asked of Rust in turn (it
  // reads the cursor itself, so a step skipped while one is on its way loses nothing).
  /** Under way: moved, or sized by that edge. */
  let gesture = $state<Edge | "move" | null>(null);
  let steps: Promise<unknown> = Promise.resolve();
  let stepOwed = false;
  function step(phase: "start" | "move" | "end", edge?: Edge | null, aspect?: number | null) {
    steps = steps.then(() => api.wallFloatDrag(phase, edge, aspect)).catch(() => {});
  }
  /** A press on the item moves the window; in its margin, sizes it by that edge. */
  function down(e: PointerEvent) {
    if (e.button !== 0 || through || leaving || gesture) return;
    if ((e.target as HTMLElement).closest(".bar, .gone-card")) return;
    const edge: Edge | null = edgeAt(e.clientX, e.clientY, room.w, room.h);
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    gesture = edge ?? "move";
    edgeHover = edge;
    // (The item's shape kept as it is sized; a gone card's window sized freely.)
    step("start", edge, edge && !gone ? aspectOf(box) : null);
  }
  /** Which edge the mouse is on (its cursor). */
  let edgeHover = $state<Edge | null>(null);
  function move(e: PointerEvent) {
    if (gesture) {
      if (stepOwed) return;
      stepOwed = true;
      steps = steps
        .then(() => {
          stepOwed = false;
          return gesture ? api.wallFloatDrag("move") : undefined;
        })
        .catch(() => {});
      return;
    }
    edgeHover = through ? null : edgeAt(e.clientX, e.clientY, room.w, room.h);
  }
  function up() {
    if (!gesture) return;
    gesture = null;
    step("end");
  }

  // Wrapped round its item again when its shape changed (cropped, turned on the Wall) or its
  // window was kept for an older one: the item as drawn now, the window fitted to it (Rust,
  // `refit`). Never while it is moved or sized; asked once per shape and size.
  let fitAsked = "";
  let fitFirst = true;
  $effect(() => {
    const item = loose(box, room, fit);
    if (!feed || gone || gesture || leaving || !item) return;
    const key = `${box.w}:${box.h}:${room.w}:${room.h}`;
    if (key === fitAsked) return;
    const timer = setTimeout(
      () => {
        fitAsked = key;
        void api.wallFloatFit(item.w, item.h).catch(() => {});
      },
      fitFirst ? 0 : SETTLE_MS,
    );
    fitFirst = false;
    return () => clearTimeout(timer);
  });
  const CURSOR: Record<Edge, string> = { North: "ns-resize", South: "ns-resize", East: "ew-resize", West: "ew-resize", NorthEast: "nesw-resize", SouthWest: "nesw-resize", NorthWest: "nwse-resize", SouthEast: "nwse-resize" };

  let keepTimer = 0;
  function slide(e: Event) {
    opacity = seeThrough(Number((e.target as HTMLInputElement).value) / 100);
    clearTimeout(keepTimer);
    keepTimer = window.setTimeout(() => void api.wallFloatSet({ opacity }).catch(() => {}), KEEP_MS);
  }

  function clickThrough() {
    if (leaving) return;
    over = false;
    void api.wallFloatSet({ through: true }).then(apply, () => {});
  }

  function close() {
    if (leaving) return;
    leaving = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => void api.wallFloatClose().catch(() => (leaving = false)), reduce ? 0 : 180);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (moved and sized by the mouse; its controls are buttons) -->
<div
  class="float"
  class:here
  class:leaving
  class:through
  style:--m="{MARGIN}px"
  style:cursor={edgeHover ? CURSOR[edgeHover] : null}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onlostpointercapture={up}
  onpointerenter={() => (over = true)}
  onpointerleave={() => ((over = false), (edgeHover = gesture ? edgeHover : null))}
  oncontextmenu={(e) => e.preventDefault()}
>
  <div class="item" style:opacity={gone ? 1 : opacity}>
    {#if !feed}
      <!-- (Nothing until it knows what it shows: it then comes in whole.) -->
    {:else if gone}
      <div class="gone" transition:fade={{ duration: 180 }}>
        <div class="gone-card">
          <p>{kind === "zone" ? t("This zone isn’t on the wall any more") : t("This picture isn’t on the wall any more")}</p>
          <button class="text-btn" onclick={close}>{t("Close this window")}</button>
        </div>
      </div>
    {:else}
      <div class="world" transition:fade={{ duration: 180 }} style:transform="translate({fit.x}px, {fit.y}px) scale({fit.scale})" style:width="{box.w}px" style:height="{box.h}px">
        {#if feed?.picture}
          {@const p = feed.picture}
          <FloatPicture pic={{ ...p, x: (box.w - p.w) / 2, y: (box.h - p.h) / 2 }} zoom={rested} {api} name={feed.name ?? ""} lifted />
        {:else if feed?.zone}
          <FloatZone zone={feed.zone} zoom={rested} {api} {dark} />
        {/if}
      </div>
    {/if}
  </div>

  {#if feed && !gone}
    <div class="bar" class:on={(over || sliding) && !through && !leaving} role="toolbar" aria-label={name}>
      {#if parts.name}<span class="name" data-tip={name}>{name}</span>{/if}
      <label class="see" data-tip={t("See-through: {n}%", { n: Math.round(opacity * 100) })}>
        <span class="visually-hidden">{t("See-through")}</span>
        <input type="range" min="10" max="100" step="1" value={Math.round(opacity * 100)} style:--fill="{((opacity - 0.1) / 0.9) * 100}%" aria-valuetext={t("See-through: {n}%", { n: Math.round(opacity * 100) })} oninput={slide} onpointerdown={() => (sliding = true)} onpointerup={() => (sliding = false)} onlostpointercapture={() => (sliding = false)} />
        {#if parts.percent}<span class="pc">{percent(opacity)}</span>{/if}
      </label>
      <button class="icon" aria-label={t("Click-through")} data-tip={taken ? t("Clicks go through it to the app under it. The tray menu brings them back.") : t("Clicks go through it to the app under it. {keys} brings them back.", { keys: keysText(keys) })} onclick={clickThrough}><Icon name="cursor" size={16} /></button>
      <button class="icon" aria-label={t("Close this window")} data-tip={t("Close this window")} onclick={close}><Icon name="close" size={16} /></button>
    </div>
  {/if}

  {#if said}
    <div class="said" role="status" transition:fade={{ duration: 200 }}>
      {said === "taken" ? t("{keys} is in use: turn click-through off from the tray menu.", { keys: keysText(keys) }) : t("Click-through is on: {keys} turns it off", { keys: keysText(keys) })}
    </div>
  {/if}
</div>

<style>
  .float {
    position: fixed;
    inset: 0;
    opacity: 0;
    transform: scale(0.97);
    transform-origin: 50% 50%;
    transition:
      opacity 0.22s var(--ease-out),
      transform 0.26s var(--ease-out);
    user-select: none;
    -webkit-user-select: none;
  }
  /* It came in: lifted off the wall. */
  .float.here {
    opacity: 1;
    transform: none;
  }
  /* Going: back the way it came, a little quicker. */
  .float.leaving {
    opacity: 0;
    transform: scale(0.97);
    transition-duration: 0.16s, 0.18s;
  }
  .item {
    position: absolute;
    inset: 0;
    transition: opacity 0.12s linear;
  }
  .world {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    cursor: move;
  }
  .through .world {
    cursor: default;
  }

  /* Its bar: a small paper pill at its top, in while the mouse is over it. */
  .bar {
    position: absolute;
    top: calc(var(--m) + 8px);
    left: 50%;
    width: max-content;
    max-width: calc(100% - 2 * var(--m) - 16px);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px 3px 3px 10px;
    border-radius: 999px;
    background: var(--card);
    color: var(--ink);
    box-shadow: var(--pop-shadow);
    opacity: 0;
    translate: -50% -4px;
    pointer-events: none;
    transition:
      opacity 0.16s var(--ease-out),
      translate 0.2s var(--ease-out);
    cursor: default;
  }
  .bar.on {
    opacity: 1;
    translate: -50% 0;
    pointer-events: auto;
  }
  .name {
    min-width: 0;
    max-width: 160px;
    margin-right: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--soft);
  }
  .see {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding-right: 4px;
  }
  /* The see-through slider, as the picture bar's (PictureBar): a thin line, its paper knob. */
  input[type="range"] {
    width: 84px;
    min-width: 44px;
    flex: 1 1 84px;
    height: 24px;
    margin: 0;
    background: transparent;
    appearance: none;
    cursor: pointer;
  }
  input[type="range"]::-webkit-slider-runnable-track {
    height: 3px;
    border-radius: 2px;
    background: linear-gradient(to right, var(--soft) var(--fill), var(--line) var(--fill));
  }
  input[type="range"]::-webkit-slider-thumb {
    appearance: none;
    width: 14px;
    height: 14px;
    margin-top: -5.5px;
    border-radius: 50%;
    background: var(--card);
    border: 1.5px solid var(--soft);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
    transition: transform 0.16s var(--ease-out);
  }
  input[type="range"]:hover::-webkit-slider-thumb,
  input[type="range"]:active::-webkit-slider-thumb {
    transform: scale(1.12);
  }
  input[type="range"]:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 3px;
    border-radius: 4px;
  }
  .pc {
    min-width: 4.6ch;
    white-space: nowrap;
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    text-align: right;
  }
  .icon {
    flex: none;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: transparent;
    color: var(--icon);
    cursor: pointer;
    transition:
      background 0.12s,
      color 0.12s;
  }
  .icon:hover {
    background: var(--hover);
    color: var(--ink);
  }

  /* Taken off its wall: said on a card where the item was. */
  .gone {
    position: absolute;
    inset: var(--m);
    display: grid;
    place-items: center;
  }
  .gone-card {
    max-width: 100%;
    max-height: 100%;
    overflow: auto;
    padding: 14px 16px 10px;
    border-radius: var(--r-lg);
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--pop-shadow);
    text-align: center;
  }
  .gone-card p {
    margin: 0 0 8px;
    font-size: var(--t-md);
    line-height: 1.4;
    color: var(--soft);
  }
  .text-btn {
    padding: 4px 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
  }
  .text-btn:hover {
    background: var(--hover);
  }
  /* A small window (its least is 160 × 120): the card tighter, so it fits whole. */
  @media (max-width: 239px), (max-height: 179px) {
    .gone-card {
      padding: 8px 6px 5px;
      border-radius: var(--r-md);
    }
    .gone-card p {
      margin: 0 0 3px;
      font-size: var(--t-sm);
      line-height: 1.3;
    }
    .text-btn {
      padding: 3px 4px;
      font-size: var(--t-sm);
    }
  }

  /* What it says at its foot while clicks go through it (the tooltip's ink pill). */
  .said {
    position: absolute;
    left: 50%;
    bottom: calc(var(--m) + 8px);
    translate: -50% 0;
    width: max-content;
    max-width: calc(100% - 2 * var(--m) - 16px);
    /* (Never past the window's top: a long message is cut at its foot, never its keys.) */
    max-height: calc(100% - 2 * var(--m) - 16px);
    overflow: hidden;
    padding: 6px 11px;
    border-radius: 10px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-sm);
    line-height: 1.35;
    text-align: center;
    box-shadow: 0 6px 18px rgba(20, 16, 10, 0.2);
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .float,
    .float.leaving {
      transform: none;
    }
    .bar,
    .bar.on {
      translate: -50% 0;
    }
  }
</style>
