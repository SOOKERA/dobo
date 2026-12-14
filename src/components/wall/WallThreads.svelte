<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  import type { Box } from "../../lib/arrange";
  import type { Bend, DrawnThread, End, EndTurn, Side, ThreadShape } from "../../lib/wallThreads";
  import type { WallLinkKind } from "../../lib/types";
  /** A thread being drawn: from a thing to the pointer, or onto the thing under it (`target`: its
   * box, outlined). */
  export interface Draft {
    shape: ThreadShape;
    kind: WallLinkKind;
    target: { box: Box; note: boolean } | null;
  }
  /** A thing hovered: its dots (its key, as WallView's selection names it; `sides`, those shown:
   * none over another thing). */
  export interface Hovered {
    key: number | string;
    end: End;
    sides: readonly Side[];
  }
</script>

<script lang="ts">
  // The Wall's threads (W3a): one SVG layer in the world, under the cards (above the zones), each
  // thread a soft curve between two things, a "Then" thread with an arrowhead, just a line with a
  // small ring at both ends; a word on one sits at its middle. Their shapes are worked out in
  // lib/wallThreads.ts (only those of what moved again), never here.
  //
  // While things are carried, nudged or resized by hand (nothing drawn again for them), their
  // threads follow them by hand too (`follow`): only those threads' lines are set again, each
  // frame, until the rows say where the things are.
  //
  // Over the cards, a layer of its own: the four dots of the thing hovered (drag from one to draw
  // a thread), the thread being drawn and the thing it would join, and the selected thread's
  // middle (dragged: its curve). Sizes there are screen px at any zoom (`--inv`).
  //
  // Motion (`draw`, `undraw`): as the notes have glided onto the Wall, its threads in view draw
  // from tail to head (620 ms, as a note's "all done" mark), their arrowheads and words coming at
  // the end; before they glide back, the threads undraw, head to tail. Reduced motion: none.
  import { dotAt, dotKey, ringsOf, threadShape, DOT_HALO, DOT_HIT, DOT_MARK, INK } from "../../lib/wallThreads";
  import { meets } from "../../lib/wallGeo";
  import { composing } from "../../lib/compose";
  import { t } from "../../lib/i18n.svelte";
  import { untrack } from "svelte";

  let {
    threads,
    ink,
    zoom,
    waking = new Set(),
    lit = null,
    halo = false,
    selected = null,
    hovered = null,
    word = null,
    hover = null,
    draft = null,
    out,
    onDot,
    onBend,
    onWord,
    onWordDown,
  }: {
    threads: DrawnThread[];
    /** Their scale (wallThreads `inkAt` the zoom last settled). */
    ink: number;
    /** The camera's zoom (the marks over the cards are screen px). */
    zoom: number;
    /** The threads waking their next card (W3b): drawn in the wake's colour. */
    waking?: ReadonlySet<string>;
    /** The thread lit a moment (a note's foot in the columns clicked): drawn in the accent. */
    lit?: string | null;
    /** On a dark board (a light look's navy blueprint, felt): each thread drawn over a soft band
     * of the cards' paper, so it reads on the dark ground (W3b fix round, audit L1). */
    halo?: boolean;
    selected?: string | null;
    hovered?: string | null;
    /** The thread whose word is typed in now. */
    word?: string | null;
    hover?: Hovered | null;
    draft?: Draft | null;
    /** How far the dots sit outside a thing (world px). */
    out: number;
    /** A dot pressed: a thread drawn from that side. */
    onDot: (e: PointerEvent, key: number | string, side: Side) => void;
    /** The selected thread's middle pressed: its curve. */
    onBend: (e: PointerEvent, id: string) => void;
    /** Its word typed, ended: the words (null: called off). */
    onWord: (id: string, text: string | null) => void;
    /** A word on a thread pressed (selected, or its menu). */
    onWordDown: (e: PointerEvent, id: string) => void;
  } = $props();

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** Each thread's group, and its word, by its id (set by hand as things move). */
  const groups = new Map<string, SVGGElement>();
  const words = new Map<string, HTMLElement>();
  function own(node: SVGGElement, id: string) {
    groups.set(id, node);
    return { destroy: () => groups.get(id) === node && groups.delete(id) };
  }
  function ownWord(node: HTMLElement, id: string) {
    words.set(id, node);
    return { destroy: () => words.get(id) === node && words.delete(id) };
  }
  let handleEl = $state<HTMLElement>();

  // ---- Following things moved by hand ----
  /** The boxes of things moved by hand, until the threads are drawn again from their rows. */
  const over = new Map<string, { box: Box; turn?: EndTurn }>();
  /** Each row's threads. */
  let byEnd = $derived.by(() => {
    const m = new Map<string, DrawnThread[]>();
    for (const x of threads)
      for (const k of [x.from, x.to]) {
        const l = m.get(k);
        if (l) l.push(x);
        else m.set(k, [x]);
      }
    return m;
  });
  $effect(() => {
    void threads;
    untrack(() => over.clear());
  });
  const ended = (e: End, o: { box: Box; turn?: EndTurn } | undefined): End => (o ? { ...e, box: o.box, turn: o.turn ?? e.turn } : e);
  /** A thread's line set again by hand. */
  function redraw(x: DrawnThread, bend = x.bend) {
    const g = groups.get(x.id);
    if (!g) return;
    const s = threadShape(ended(x.a, over.get(x.from)), ended(x.b, over.get(x.to)), bend, x.kind, ink);
    for (const p of g.querySelectorAll(".line, .halo-line")) p.setAttribute("d", s.d);
    if (s.head) for (const p of g.querySelectorAll(".head, .halo-head")) p.setAttribute("d", s.head);
    // (Its rings where they are now, and as big: a short thread's are kept to its length. W4 fix
    // round, audit L2.)
    const rings = g.querySelectorAll("circle");
    ringsOf(s).forEach((r, i) => {
      for (const [k, v] of Object.entries(r)) rings[i]?.setAttribute(k, String(v));
    });
    const w = words.get(x.id);
    if (w) w.style.transform = `translate(${s.mid.x}px, ${s.mid.y}px)`;
    if (x.id === selected && handleEl) {
      handleEl.style.left = `${s.mid.x}px`;
      handleEl.style.top = `${s.mid.y}px`;
    }
  }
  /** A thing (its row) moved by hand to `box` (world px): its threads follow it now. A picture
   * turned or sized by hand: its `turn` as drawn (else as its row has it). */
  export function follow(row: string, box: Box, turn?: EndTurn) {
    const list = byEnd.get(row);
    if (!list) return;
    over.set(row, { box, turn });
    for (const x of list) redraw(x);
  }
  /** A thread's middle pulled by hand: drawn with that bend now (null: as its row says). */
  export function bendBy(id: string, bend: Bend | null) {
    const x = threads.find((y) => y.id === id);
    if (x) redraw(x, bend ?? x.bend);
  }

  // ---- Drawn on, drawn off ----
  type Phase = "on" | "off";
  let phase = $state<Phase>("on");
  let anims: Animation[] = [];
  const CURVE = "cubic-bezier(0.65, 0, 0.35, 1)";
  function stop() {
    for (const a of anims) a.cancel();
    anims = [];
  }
  /** As they were: shown, nothing playing (a glide cut short, the Wall out of sight). */
  export function reset() {
    stop();
    phase = "on";
  }
  /** Hidden (the notes glide in under them). */
  export function hide() {
    stop();
    if (!reduce.matches) phase = "off";
  }
  /** Drawn from tail to head, those in `view` (world px): the rest simply there. */
  export async function draw(view: Box, ms = 620): Promise<void> {
    stop();
    phase = "on";
    if (reduce.matches) return;
    const list: Animation[] = [];
    for (const x of threads) {
      if (!meets(view, x.shape.box)) continue;
      const g = groups.get(x.id);
      if (!g) continue;
      for (const line of g.querySelectorAll(".line, .halo-line")) list.push(line.animate([{ strokeDasharray: "1 1", strokeDashoffset: 1 }, { strokeDasharray: "1 1", strokeDashoffset: 0 }], { duration: ms, easing: CURVE, fill: "backwards" }));
      const rings = g.querySelectorAll("circle");
      if (rings[0]) list.push(rings[0].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: "ease-out", fill: "backwards" }));
      for (const el of [...g.querySelectorAll(".head, .halo-head"), rings[1]]) if (el) list.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: ms * 0.78, easing: "ease-out", fill: "backwards" }));
      const w = words.get(x.id);
      if (w) list.push(w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: ms * 0.5, easing: "ease-out", fill: "backwards" }));
    }
    anims = list;
    await Promise.all(list.map((a) => a.finished.catch(() => {})));
    if (anims === list) anims = [];
  }
  /** Drawn off, head to tail, those in `view`; the rest go at once. Then hidden (until `reset`
   * or `draw`). */
  export async function undraw(view: Box, ms = 240): Promise<void> {
    stop();
    if (reduce.matches) return;
    const list: Animation[] = [];
    for (const x of threads) {
      const g = groups.get(x.id);
      if (!g || !meets(view, x.shape.box)) continue;
      const w = words.get(x.id);
      for (const line of g.querySelectorAll(".line, .halo-line")) list.push(line.animate([{ strokeDasharray: "1 1", strokeDashoffset: 0 }, { strokeDasharray: "1 1", strokeDashoffset: 1 }], { duration: ms, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }));
      const rings = g.querySelectorAll("circle");
      for (const el of [...g.querySelectorAll(".head, .halo-head"), rings[1], w]) if (el) list.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(ms * 0.4), easing: "ease-out", fill: "forwards" }));
      if (rings[0]) list.push(rings[0].animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(ms * 0.4), delay: Math.round(ms * 0.6), easing: "ease-out", fill: "forwards" }));
    }
    anims = list;
    // (Those out of view go at once; all are hidden once those in view are off.)
    const hidden = () => {
      if (anims === list) phase = "off";
    };
    if (!list.length) return hidden();
    await Promise.all(list.map((a) => a.finished.catch(() => {})));
    hidden();
  }

  // ---- A word typed on a thread ----
  let wordEl = $state<HTMLInputElement>();
  let wordDone = false;
  $effect(() => {
    const el = wordEl;
    if (!el) return;
    wordDone = false;
    untrack(() => {
      el.focus({ preventScroll: true });
      el.select();
    });
  });
  function endWord(id: string, keep: boolean) {
    if (wordDone) return;
    wordDone = true;
    onWord(id, keep ? (wordEl?.value ?? "") : null);
  }
  function wordKey(e: KeyboardEvent, id: string) {
    // (A character being composed (an accent, an IME's word) finishes first.)
    if (composing(e)) return;
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      endWord(id, e.key === "Enter");
    }
  }

  // (A thread lit lets its accent go slowly: `going` for that while, then as it was.)
  let going = $state<string | null>(null);
  let litWas: string | null = null;
  let goingTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const now = lit;
    const was = litWas;
    litWas = now;
    if (was && was !== now) {
      going = was;
      clearTimeout(goingTimer);
      goingTimer = setTimeout(() => (going = null), 520);
    }
  });
  $effect(() => () => clearTimeout(goingTimer));

  let sel = $derived(selected ? threads.find((x) => x.id === selected) : undefined);
  /** A word drawn over the cards: its thread's selected, or it is typed. */
  const upper = (id: string) => id === selected || id === word;
</script>

<!-- (Under the cards, above the zones: their band is below 0.) -->
<svg class="threads on-paper marks" class:off={phase === "off"} style:--thick="{INK * ink}px" style:--ring="{1.6 * ink}px" aria-hidden="true">
  {#each threads as x (x.id)}
    {@const s = x.shape}
    <g class="thread k-{x.kind}" class:woke={waking.has(x.id)} class:lit={x.id === lit} class:going={x.id === going} class:sel={x.id === selected} class:hov={x.id === hovered && x.id !== selected} use:own={x.id}>
      {#if halo}<path class="halo halo-line" d={s.d} pathLength="1" />{#if s.head}<path class="halo halo-head" d={s.head} />{/if}{/if}
      <path class="line" d={s.d} pathLength="1" />
      {#if s.head}<path class="head" d={s.head} />{/if}
      <circle cx={s.tail.x} cy={s.tail.y} r={s.ring} />
      {#if x.kind === "line"}<circle cx={s.end.x} cy={s.end.y} r={s.ring} />{/if}
    </g>
  {/each}
</svg>
{#snippet wordOn(x: DrawnThread)}
  <!-- svelte-ignore a11y_no_static_element_interactions (its menu: a right-click; the keys: W5) -->
  <div class="word" class:sel={x.id === selected} data-thread-word={x.id} use:ownWord={x.id} style:transform="translate({x.shape.mid.x}px, {x.shape.mid.y}px)" onpointerdown={(e) => word !== x.id && onWordDown(e, x.id)}>
    {#if word === x.id}
      <input bind:this={wordEl} value={x.label} maxlength="80" placeholder={t("A word")} aria-label={t("Word on the thread")} onkeydown={(e) => wordKey(e, x.id)} onblur={() => endWord(x.id, true)} />
    {:else}
      <span>{x.label}</span>
    {/if}
  </div>
{/snippet}

<!-- Their words, at their middles (under the cards too). The selected thread's, or the one typed,
     is over the cards (below): never pulled under a card out of reach. -->
<!-- (Their size grows with the ink below 75 %, as the threads': a word still reads at 25 %.) -->
<div class="words" class:off={phase === "off"} style:font-size="{12 * ink}px">
  {#each threads as x (x.id)}
    {#if (x.label || word === x.id) && !upper(x.id)}{@render wordOn(x)}{/if}
  {/each}
</div>

<!-- Over the cards: the dots of the thing hovered, the thread being drawn, the selected one's middle. -->
<div class="over" style:--inv={1 / zoom} style:--dot-hit="{DOT_HIT}px" style:--dot-mark="{DOT_MARK}px" style:--dot-halo="{DOT_HALO}px">
  {#each threads as x (x.id)}
    {#if (x.label || word === x.id) && upper(x.id)}
      <div class="words up" class:off={phase === "off"} style:font-size="{12 * ink}px">{@render wordOn(x)}</div>
    {/if}
  {/each}
  {#if draft}
    {@const d = draft}
    {#if d.target}
      <div class="target on-paper marks" class:note={d.target.note} style:transform="translate({d.target.box.x}px, {d.target.box.y}px)" style:width="{d.target.box.w}px" style:height="{d.target.box.h}px"></div>
    {/if}
    <svg class="draft on-paper marks" style:--thick="{INK * ink}px" style:--ring="{1.6 * ink}px" aria-hidden="true">
      <path class="line" d={d.shape.d} />
      {#if d.shape.head}<path class="head" d={d.shape.head} />{/if}
      <circle cx={d.shape.tail.x} cy={d.shape.tail.y} r={d.shape.ring} />
    </svg>
  {/if}
  {#if hover}
    {@const h = hover}
    {#each h.sides as side (side)}
      {@const p = dotAt(h.end, side, out)}
      <!-- svelte-ignore a11y_no_static_element_interactions (drawn with the mouse; the keys: W5) -->
      <!-- (Placed by left and top: its hover's scale would scale a transform's move too.) -->
      <div class="dot" data-dot-of={dotKey(h.key)} data-dot-side={side} style:left="{p.x}px" style:top="{p.y}px" onpointerdown={(e) => e.button === 0 && onDot(e, h.key, side)}></div>
    {/each}
  {/if}
  {#if sel && !draft && word !== sel.id && !sel.label}
    <!-- (A thread with a word: its word is the handle.) -->
    <!-- svelte-ignore a11y_no_static_element_interactions (its curve, by the mouse) -->
    <div class="bend" bind:this={handleEl} style:left="{sel.shape.mid.x}px" style:top="{sel.shape.mid.y}px" onpointerdown={(e) => e.button === 0 && onBend(e, sel.id)} data-tip={t("Drag to curve it")}></div>
  {/if}
</div>

<style>
  .threads,
  .draft {
    position: absolute;
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    pointer-events: none;
  }
  .threads {
    z-index: 0;
  }
  .threads.off,
  .words.off {
    visibility: hidden;
  }
  /* (The threads, the one being drawn and its target are drawn on the paper: in its inks, not
     the mode's (WallView's `.on-paper` block, wallInk.ts: a dark board in the light mode, a light
     one in the dark mode), with no band under them then (`halo`). Their words stay chips of the
     cards' paper. W4, its fix round.) */
  .thread {
    color: color-mix(in srgb, var(--soft) 82%, transparent);
  }
  .thread.k-line {
    color: var(--box);
  }
  /* A thread waking its next card: in the wake's colour, a little stronger (the mock-ups'). */
  .thread.woke {
    color: var(--up-next);
  }
  .woke .line,
  .woke .head {
    stroke-width: calc(var(--thick) * 1.25);
  }
  /* Lit a moment (its note's foot clicked in the columns): the accent, then back as it was (eased
     only then: a look change eases no thread). */
  .thread.lit {
    color: var(--accent);
    transition: color 0.2s var(--ease-out);
  }
  .lit .line,
  .lit .head {
    stroke-width: calc(var(--thick) * 1.6);
    transition: stroke-width 0.2s var(--ease-out);
  }
  .thread.going {
    transition: color 0.5s var(--ease-out);
  }
  .going .line,
  .going .head {
    transition: stroke-width 0.5s var(--ease-out);
  }
  .thread.hov {
    color: var(--ink);
  }
  .thread.sel {
    color: var(--focus-ring);
  }
  path,
  circle {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .line,
  .head {
    stroke-width: var(--thick);
  }
  /* (Under it on a dark board: a soft band of the cards' paper, so it reads there.) */
  .halo {
    stroke: color-mix(in srgb, var(--card) 60%, transparent);
    stroke-width: calc(var(--thick) * 3.2);
  }
  .sel .line,
  .sel .head {
    stroke-width: calc(var(--thick) * 1.3);
  }
  /* (Its tail's small ring, and just a line's two: the paper's ground inside.) */
  circle {
    fill: var(--card);
    stroke-width: var(--ring);
  }
  .words {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 0;
  }
  /* A word on a thread: a small chip at its middle, as the mock-ups'. */
  .word {
    position: absolute;
    left: 0;
    top: 0;
    width: max-content;
    translate: -50% -50%;
    padding: 0.17em 0.58em;
    border-radius: 0.5em;
    background: var(--card);
    box-shadow: var(--card-shadow);
    font-size: 1em;
    font-weight: 500;
    line-height: 1.35;
    color: var(--muted);
    white-space: nowrap;
    cursor: default;
  }
  .word.sel {
    cursor: move;
    color: var(--ink);
    box-shadow: var(--card-shadow), 0 0 0 1px var(--focus-ring);
  }
  .word input {
    field-sizing: content;
    min-width: 64px;
    max-width: 360px;
    padding: 0;
    border: 0;
    outline: none;
    background: transparent;
    font: inherit;
    color: var(--ink);
  }
  /* Over the cards: under one carried (99990), the guides and an open menu's card. */
  .over {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 99985;
    pointer-events: none;
  }
  .draft {
    color: var(--focus-ring);
  }
  .target {
    position: absolute;
    left: 0;
    top: 0;
    border-radius: 6px;
    outline: calc(var(--inv) * 1.5px) solid var(--focus-ring);
    outline-offset: calc(var(--inv) * 3px);
  }
  .target.note {
    border-radius: var(--r-lg);
  }
  /* The selected thread's word, over the cards (pressed: its curve; right-click: its menu). */
  .words.up {
    pointer-events: none;
  }
  .words.up .word {
    pointer-events: auto;
  }
  /* A side's dot: a mark of its own, never a handle (a selected thing's handles are white rings on
     its corners): a small filled dot with a ring of paper round it, well off the side, opening to a
     ring as it is hovered. Its press area is wider than the mark. */
  .dot {
    position: absolute;
    left: 0;
    top: 0;
    width: calc(var(--inv) * var(--dot-hit));
    height: calc(var(--inv) * var(--dot-hit));
    translate: -50% -50%;
    border-radius: 50%;
    pointer-events: auto;
    cursor: crosshair;
    animation: dot-in 0.14s var(--ease-out) both;
  }
  .dot::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(var(--inv) * var(--dot-mark));
    height: calc(var(--inv) * var(--dot-mark));
    translate: -50% -50%;
    box-sizing: border-box;
    border-radius: 50%;
    background: var(--focus-ring);
    border: 0 solid var(--focus-ring);
    box-shadow: 0 0 0 calc(var(--inv) * var(--dot-halo)) var(--card);
    transition:
      width 0.14s var(--ease-out),
      height 0.14s var(--ease-out),
      background-color 0.14s var(--ease-out),
      border-width 0.14s var(--ease-out);
  }
  .dot:hover::after {
    width: calc(var(--inv) * 12px);
    height: calc(var(--inv) * 12px);
    background: var(--card);
    border-width: calc(var(--inv) * 2px);
  }
  /* The selected thread's middle: dragged, its curve. */
  .bend {
    position: absolute;
    left: 0;
    top: 0;
    width: calc(var(--inv) * 9px);
    height: calc(var(--inv) * 9px);
    translate: -50% -50%;
    border-radius: 50%;
    background: var(--card);
    border: calc(var(--inv) * 1.5px) solid var(--focus-ring);
    pointer-events: auto;
    cursor: move;
    animation: dot-in 0.14s var(--ease-out) both;
  }
  @keyframes dot-in {
    from {
      opacity: 0;
      scale: 0.6;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dot,
    .bend {
      animation: none;
    }
    .dot::after {
      transition: none;
    }
  }
</style>
