<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The time read in a line, marked where it is typed (capture.ts `Parsed.marks`), as Todoist does:
  // a mark under its words while they are typed, and a click on them keeps them as words for this
  // line (the field's Esc does the same from the keyboard). Drawn under the field's words (the
  // field's ground is clear), its click targets over them; both follow the field's own scroll.
  // Placed beside the input, in the same positioned box.
  import { untrack } from "svelte";
  import { reduced } from "../lib/motion";
  import { t } from "../lib/i18n.svelte";

  let {
    input,
    text,
    marks,
    onkeep,
  }: {
    input: HTMLInputElement | undefined;
    text: string;
    marks: readonly [number, number][];
    /** These ranges of the line kept as words; `caret`: where the click put the caret in it. */
    onkeep: (ranges: [number, number][], caret: number) => void;
  } = $props();

  /** The mark pointed at: its ground a little deeper, for the click it takes. */
  let lit = $state(-1);

  /** The input's text box, in its positioned box. */
  let box = $state({ left: 0, top: 0, width: 0, height: 0, font: "", spacing: "normal", size: 16 });
  let scroll = $state(0);
  let ruler = $state<HTMLSpanElement>();
  let spots = $state<{ x: number; w: number }[]>([]);
  /** The layers reach this far past the words each side, so a mark's rounded ends show whole. */
  const PAD = 4;
  /** Said to a screen reader as a time is kept as words. */
  let said = $state("");
  let saidTimer = 0;
  $effect(() => () => clearTimeout(saidTimer));

  function measure() {
    if (!input) return;
    const cs = getComputedStyle(input);
    const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const pt = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth);
    const pr = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
    const pb = parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} / normal ${cs.fontFamily}`;
    const next = { left: input.offsetLeft + pl, top: input.offsetTop + pt, width: input.offsetWidth - pl - pr, height: input.offsetHeight - pt - pb, font, spacing: cs.letterSpacing, size: parseFloat(cs.fontSize) };
    const was = untrack(() => box);
    if (Object.keys(next).some((k) => next[k as keyof typeof next] !== was[k as keyof typeof was])) box = next;
    scroll = input.scrollLeft;
  }

  /** Where `from`..`to` of the text is, from the text's start (the ruler holds the same text). */
  function span(from: number, to: number): { x: number; w: number } | null {
    const node = ruler?.firstChild;
    if (!ruler || !node || to > (node.textContent?.length ?? 0)) return null;
    const r = document.createRange();
    r.setStart(node, from);
    r.setEnd(node, to);
    const a = r.getBoundingClientRect();
    const o = ruler.getBoundingClientRect();
    // (On the screen's pixels, back to the field's own: a Note size or a Wall's camera scales them.)
    const k = scale(o);
    return { x: (a.left - o.left) / k, w: a.width / k };
  }
  /** How much bigger the field is drawn than laid out (Note size, a Wall's zoom). */
  function scale(o: DOMRect): number {
    const w = ruler?.offsetWidth ?? 0;
    return o.width > 0 && w > 0 ? o.width / w : 1;
  }

  // The marks' places, each time the words, the marks or the field change.
  // (Measured again first: an idea picked with the mouse changes the font with no event.)
  $effect(() => {
    void text;
    const m = marks;
    untrack(measure);
    void box;
    if (!ruler) return;
    spots = m.map(([a, b]) => span(a, b)).filter((s): s is { x: number; w: number } => !!s);
  });

  // The field's size, font and scroll, kept up with.
  $effect(() => {
    const el = input;
    if (!el) return;
    measure();
    const sync = () => measure();
    // (As the caret moves, only the scroll can change.)
    const slide = () => (scroll = el.scrollLeft);
    const room = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    room?.observe(el);
    const moves = ["input", "scroll", "keyup", "select", "pointerup"] as const;
    for (const e of moves) el.addEventListener(e, slide);
    el.addEventListener("focus", sync);
    // (A font that comes late, an idea's italics.)
    void document.fonts?.ready.then(sync);
    return () => {
      room?.disconnect();
      for (const e of moves) el.removeEventListener(e, slide);
      el.removeEventListener("focus", sync);
    };
  });
  // (The words changed by the app itself, not typed: the scroll may have moved.)
  $effect(() => {
    void text;
    queueMicrotask(() => input && (scroll = input.scrollLeft));
  });

  /** The letter nearest `x` (from the text's start) inside a mark. */
  function caretAt(i: number, x: number): number {
    const [a, b] = marks[i];
    let best = b;
    let near = Infinity;
    for (let c = a; c <= b; c++) {
      const s = span(0, c);
      const d = Math.abs((s ? s.x + s.w : 0) - x);
      if (d < near) ((near = d), (best = c));
    }
    return best;
  }

  function keep(e: MouseEvent, i: number) {
    const o = ruler?.getBoundingClientRect();
    const caret = o ? caretAt(i, (e.clientX - o.left) / scale(o)) : marks[i][1];
    onkeep(
      marks.map(([a, b]) => [a, b]),
      caret,
    );
  }
  /** Said once a time's words are kept (by a click here, or the field's Esc: `kept`). */
  export function kept(words: string) {
    clearTimeout(saidTimer);
    said = t("Kept as words: {words}", { words });
    saidTimer = window.setTimeout(() => (said = ""), 3000);
  }

  function markIn(_node: Element) {
    if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
    return { duration: 200, css: (t: number) => `opacity:${t};transform:scaleX(${0.7 + 0.3 * t})` };
  }
  function markOut(_node: Element) {
    if (reduced()) return { duration: 90, css: (t: number) => `opacity:${t}` };
    return { duration: 170, css: (t: number) => `opacity:${t}` };
  }
</script>

<span class="marks" aria-hidden="true" style:left="{box.left - PAD}px" style:top="{box.top}px" style:width="{box.width + 2 * PAD}px" style:height="{box.height}px" style:--size="{box.size}px">
  <span class="slide" style:transform="translateX({PAD - scroll}px)">
    <span class="ruler" bind:this={ruler} style:font={box.font} style:letter-spacing={box.spacing}>{text}</span>
    {#each spots as s, i (i)}
      <span class="mark" class:lit={lit === i} style:left="{s.x - 3}px" style:width="{s.w + 6}px" in:markIn out:markOut></span>
    {/each}
  </span>
</span>
<!-- Over the words: a click on a mark keeps its words as words. -->
<span class="hits" aria-hidden="true" style:left="{box.left - PAD}px" style:top="{box.top}px" style:width="{box.width + 2 * PAD}px" style:height="{box.height}px">
  <span class="slide" style:transform="translateX({PAD - scroll}px)">
    {#each spots as s, i (i)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (from the keyboard: the field's Esc) -->
      <span
        class="hit"
        style:left="{s.x - 2}px"
        style:width="{s.w + 4}px"
        data-tip-key="Keep as words"
        data-tip-keys="Esc"
        onpointerenter={() => (lit = i)}
        onpointerleave={() => lit === i && (lit = -1)}
        onpointerdown={(e) => e.preventDefault()}
        onclick={(e) => ((lit = -1), keep(e, i))}
      ></span>
    {/each}
  </span>
</span>

<span class="visually-hidden" aria-live="polite">{said}</span>

<style>
  .marks,
  .hits {
    position: absolute;
    overflow: hidden;
    pointer-events: none;
  }
  .marks {
    z-index: 0;
  }
  .hits {
    z-index: 2;
  }
  .slide {
    position: absolute;
    inset: 0;
  }
  .ruler {
    position: absolute;
    left: 0;
    top: 0;
    white-space: pre;
    visibility: hidden;
  }
  .mark,
  .hit {
    position: absolute;
    top: 0;
    bottom: 0;
    transform-origin: left center;
    /* (Its width eases as its words grow; never its place, which follows the words at once.) */
    transition:
      width 0.14s var(--ease-out),
      background-color 0.12s;
  }
  .hit {
    pointer-events: auto;
    cursor: pointer;
  }
  /* A soft ground behind the words, a little wider than them (owner's pick, 2026-12-21). */
  .mark {
    top: calc(50% - var(--size) * 0.72);
    bottom: auto;
    height: calc(var(--size) * 1.44);
    border-radius: 5px;
    background: color-mix(in srgb, var(--accent) 20%, transparent);
  }
  .mark.lit {
    background: color-mix(in srgb, var(--accent) 32%, transparent);
  }
</style>
