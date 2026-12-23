<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The switch's quiet count (W2b): "Columns · Wall · 6", what lives on a board's Wall alone (its
  // pictures, words and zones; its notes show in the columns too). None: no count. Its Wall button
  // hovered (as a tooltip waits: 400 ms) or reached by the keyboard, a small card under it shows
  // the button's own words and keys, then up to six of its pictures (their smallest copies, in
  // reading order) and the rest in words ("and 3 words, 2 zones"). The card asks for the
  // pictures only once it opens; nothing at mount.
  import { onDestroy } from "svelte";
  import { store } from "../../lib/store.svelte";
  import { wall } from "../../lib/wall.svelte";
  import { ladder } from "../../lib/thumbs.svelte";
  import { askSmall } from "../../lib/wallPicShow";
  import Icon from "../Icon.svelte";
  import { keyName, t } from "../../lib/i18n.svelte";
  import { countCard, wallCount } from "../../lib/wallPics";
  import { placeTip, splitKeys } from "../../lib/tip";
  import { fadeQuick } from "../../lib/motion";

  let {
    board,
    anchor,
    label,
    keys,
    bare = false,
  }: {
    /** The board's key (`placeKey(id)` or `mainKey(space)`). */
    board: string;
    /** The Wall button it is in (the card shows under it). */
    anchor: HTMLElement | undefined;
    /** The button's own words and keys, at the card's top (its tooltip's, which the card takes
     * the place of). */
    label: string;
    keys: string;
    /** Its button shows its icon alone: the number alone beside it. */
    bare?: boolean;
  } = $props();

  let rows = $derived(wall.itemsOf(board));
  let n = $derived(wallCount(rows).total);

  let open = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const show = (now = false) => {
    clearTimeout(timer);
    if (now) open = true;
    else timer = setTimeout(() => (open = true), 400);
  };
  const hide = () => {
    clearTimeout(timer);
    open = false;
  };
  /** The keyboard gone from the button; also as the button itself is taken down (the Calendar opening
   * over it), when nothing may change yet: a moment after, then. */
  const blur = () => queueMicrotask(hide);
  $effect(() => {
    const a = anchor;
    if (!a) return;
    const enter = () => show();
    const focus = () => a.matches(":focus-visible") && show(true);
    a.addEventListener("pointerenter", enter);
    a.addEventListener("pointerleave", hide);
    a.addEventListener("pointerdown", hide);
    a.addEventListener("focus", focus);
    a.addEventListener("blur", blur);
    return () => {
      a.removeEventListener("pointerenter", enter);
      a.removeEventListener("pointerleave", hide);
      a.removeEventListener("pointerdown", hide);
      a.removeEventListener("focus", focus);
      a.removeEventListener("blur", blur);
    };
  });
  onDestroy(() => clearTimeout(timer));

  let card = $derived(open ? countCard(rows) : null);
  /** Each picture shown's smallest copy (asked for as the card opens): its address, or "none" (a
   * quiet stand-in: never its original decoded in a thumb unless it is that small and still, never
   * a broken picture; wallPics `smallCopy`, W2b fix round, audit M4). */
  let srcs = $state<Record<string, string>>({});
  $effect(() => {
    const c = card;
    if (!c) return;
    const kit = { api: store.backend, src: (f: string) => store.src(f), ladder };
    const stops = c.shown.map((r, k) => askSmall(kit, r, () => k, (url) => (srcs[r.id] = url)));
    return () => stops.forEach((s) => s());
  });
  /** What else it holds, in words. */
  let rest = $derived.by(() => {
    const c = card;
    if (!c) return "";
    const parts = [c.more ? t("{n} more pictures", { n: c.more }) : "", c.words ? t("{n} words", { n: c.words }) : "", c.zones ? t("{n} zones", { n: c.zones }) : ""].filter(Boolean);
    if (!parts.length) return "";
    const list = parts.join(", ");
    return c.shown.length ? t("and {things}", { things: list }) : list;
  });

  /** Placed under the button, kept inside the window (the tooltip's way). */
  let cardEl = $state<HTMLElement>();
  let at = $state({ x: -9999, y: -9999 });
  $effect(() => {
    void rest;
    void card;
    const el = cardEl;
    const a = anchor;
    if (!el || !a) return;
    const r = a.getBoundingClientRect();
    const p = placeTip({ left: r.left, top: r.top, width: r.width, height: r.height }, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    at = { x: p.x, y: p.y };
  });
  /** Out of the bar's box, on the page itself: nothing round it clips it. */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }
</script>

{#if n > 0}
  <!-- (Said by screen readers in the button's own name: WallSwitch's label carries the count.) -->
  <span class="count" class:bare aria-hidden="true">{bare ? n : `· ${n}`}</span>
{/if}
{#if card && n > 0}
  <div class="count-card" use:portal bind:this={cardEl} style:transform="translate({at.x}px, {at.y}px)" aria-hidden="true" transition:fadeQuick={{ duration: 140 }}>
    <div class="head">
      <span>{label}</span>
      {#each splitKeys(keys) as way, k (k)}
        <span class="keys">{#each way as key (key)}<kbd>{keyName(key)}</kbd>{/each}</span>
      {/each}
    </div>
    {#if card.shown.length}
      <div class="thumbs">
        {#each card.shown as r (r.id)}
          <span class="thumb" style:aspect-ratio="{r.w} / {r.h}"
            >{#if srcs[r.id] === "none"}<span class="ph"><Icon name="image" size={14} stroke={1.7} /></span>{:else if srcs[r.id]}<img src={srcs[r.id]} alt="" decoding="async" draggable="false" onerror={() => (srcs[r.id] = "none")} />{/if}</span
          >
        {/each}
      </div>
    {/if}
    {#if rest}<p class="rest">{rest}</p>{/if}
  </div>
{/if}

<style>
  .count {
    font-weight: 500;
    opacity: 0.62;
    font-variant-numeric: tabular-nums;
  }
  .count.bare {
    margin-left: -1px;
  }
  /* The card: the tooltip's ink, a little roomier, its pictures in a row. */
  .count-card {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 1000;
    max-width: min(320px, calc(100vw - 16px));
    padding: 8px 10px 9px;
    border-radius: 10px;
    background: var(--ink);
    color: var(--ground);
    box-shadow: var(--pop-shadow);
    font-size: var(--t-sm);
    pointer-events: none;
  }
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-weight: 600;
  }
  .keys {
    display: inline-flex;
    gap: 3px;
  }
  kbd {
    padding: 0 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--ground) 16%, transparent);
    font: inherit;
    font-weight: 500;
    font-size: 11.5px;
    line-height: 18px;
  }
  .thumbs {
    display: flex;
    gap: 4px;
    margin-top: 8px;
    height: 44px;
  }
  .thumb {
    flex: 0 1 auto;
    height: 44px;
    min-width: 22px;
    max-width: 72px;
    border-radius: 4px;
    overflow: hidden;
    background: color-mix(in srgb, var(--ground) 14%, transparent);
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  /* (One with no small copy: a quiet stand-in.) */
  .ph {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    opacity: 0.55;
  }
  .rest {
    margin: 7px 0 0;
    opacity: 0.78;
  }
</style>
