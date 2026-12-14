<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A picture in a float (W8), at its box (world px) in a layer the float scales: as the Wall
  // draws it (WallPicture.svelte), its look (flipped, cropped, in greys, see-through) and its
  // angle, the copy of the ladder its box takes on screen at the scale the window rested at
  // (floatLogic `rungFor`: the Wall's own rule, a moving picture held still), decoded before it
  // shows and faded in over the one before (lib/wallPicShow.ts). One that can't be shown: the
  // Wall's tile, its file's name. Its pencil strokes (W9) as the Wall shows them resting: one
  // picture of their own over the file, in its place for its crop (never grey).
  import Icon from "../components/Icon.svelte";
  import { t } from "../lib/i18n.svelte";
  import { decodes, ladder, screenScale, type LadderApi } from "../lib/thumbs.svelte";
  import { PictureShow, type Copy } from "../lib/wallPicShow";
  import { cropFrame, flipCss, pictureLook } from "../lib/wallStyle";
  import { rungFor } from "./floatLogic";
  import type { FloatPicture } from "./feed";
  import { untrack } from "svelte";

  let {
    pic,
    zoom,
    api,
    name = "",
    lifted = false,
  }: {
    pic: FloatPicture;
    /** The scale the window last rested at (the copy asked for is picked for it). */
    zoom: number;
    api: LadderApi & { fileSrc(path: string): string };
    /** Its file's name, for its tile. */
    name?: string;
    /** The picture alone in its float: its own shadow, as a print lifted off the wall. */
    lifted?: boolean;
  } = $props();

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let shown = $state.raw<Copy | null>(null);
  let incoming = $state.raw<Copy | null>(null);
  let failed = $state(false);
  const show = new PictureShow(
    { api: { wallThumb: (p, long) => api.wallThumb(p, long), wallMoving: (p) => api.wallMoving(p) }, fileSrc: (f) => api.fileSrc(f), ladder, decodes },
    () => {
      shown = show.shown;
      incoming = show.incoming;
      failed = show.failed;
    },
    () => reduce.matches,
  );

  let look = $derived(pictureLook(pic.style));
  let frame = $derived(cropFrame(look.crop));
  let flip = $derived(flipCss(look));
  let want = $derived(failed ? "tile" : rungFor(pic, zoom, screenScale()));

  $effect(() => {
    const w = want;
    const path = pic.path;
    const rungs = pic.ladder ?? [];
    if (!path) return;
    return untrack(() => show.want(w, path, rungs, () => 0));
  });
  // (A copy owed, "not just now": asked again each time the window rests.)
  $effect(() => {
    void zoom;
    untrack(() => show.settled());
  });
</script>

<div
  class="pic"
  class:lifted
  class:blank={!shown && want !== "tile"}
  style:transform="translate({pic.x}px, {pic.y}px) rotate({pic.rotation || 0}deg)"
  style:width="{pic.w}px"
  style:height="{pic.h}px"
  style:--inv={1 / Math.max(0.01, zoom)}
>
  {#if want === "tile"}
    <div class="tile">
      <Icon name="image" size={22} stroke={1.6} />
      <span class="name">{name || t("Can’t show this picture")}</span>
    </div>
  {:else}
    <div class="shot" class:cropped={!!frame} class:grey={look.grey} style:transform={flip || null} style:opacity={look.opacity < 1 ? look.opacity : null}>
      {#if shown}<img src={shown.url} alt="" decoding="async" draggable="false" style:left={frame && `${frame.left}%`} style:top={frame && `${frame.top}%`} style:width={frame && `${frame.width}%`} style:height={frame && `${frame.height}%`} onerror={() => show.fail()} />{/if}
      {#if incoming}<img class="in" src={incoming.url} alt="" decoding="async" draggable="false" style:left={frame && `${frame.left}%`} style:top={frame && `${frame.top}%`} style:width={frame && `${frame.width}%`} style:height={frame && `${frame.height}%`} onanimationend={() => show.landed()} onerror={() => show.dropIncoming()} />{/if}
      {#if pic.ink}<img class="ink-img" src={pic.ink} alt="" draggable="false" style:left={frame && `${frame.left}%`} style:top={frame && `${frame.top}%`} style:width={frame && `${frame.width}%`} style:height={frame && `${frame.height}%`} />{/if}
    </div>
  {/if}
</div>

<style>
  .pic {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 50% 50%;
    border-radius: calc(3px * var(--inv, 1));
    pointer-events: none;
  }
  /* (Alone in its float: a print lifted off the wall, its shadow drawn at screen size, held
     inside the window's 10 px margin so the window's edge never cuts it.) */
  .pic.lifted {
    border-radius: calc(6px * var(--inv, 1));
    box-shadow:
      0 calc(2px * var(--inv, 1)) calc(7px * var(--inv, 1)) rgba(20, 16, 10, 0.24),
      0 calc(1px * var(--inv, 1)) calc(2px * var(--inv, 1)) rgba(20, 16, 10, 0.16);
  }
  .pic.blank {
    background: var(--chip);
  }
  .shot {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
  }
  .shot.grey img:not(.ink-img) {
    filter: grayscale(1);
  }
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: fill;
    display: block;
  }
  .shot.cropped img {
    inset: auto;
  }
  img.in {
    animation: sharpen 0.18s ease-out both;
  }
  @keyframes sharpen {
    from {
      opacity: 0;
    }
  }
  .tile {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--chip);
    color: var(--muted);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(8px * var(--inv, 1));
    padding: calc(12px * var(--inv, 1));
    font-size: calc(13px * var(--inv, 1));
    overflow: hidden;
    text-align: center;
  }
  .tile :global(svg) {
    width: calc(22px * var(--inv, 1));
    height: calc(22px * var(--inv, 1));
  }
  .name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (prefers-reduced-motion: reduce) {
    img.in {
      animation-duration: 1ms;
    }
  }
</style>
