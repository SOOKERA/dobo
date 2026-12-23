<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A picture on the Wall (W2b), at its box (world px). It shows a copy of the size its box takes
  // on screen (thumbs.rs' ladder: 256, 512, 1024, 2048 on its long side), picked once the view
  // settles (WallView's `picZoom`); a screen away from the view, the smallest. The file wanted is
  // made by Rust if it isn't yet (`ladder`), decoded out of sight (`decodes`: four at most at
  // once), then faded in over the one shown before, which stays until then: never a blank, never a
  // picture half drawn. The picture itself shows only where it is its own rung (no copy below its
  // size is big enough) and is still and at most 2048 px long; a moving one (a GIF…) shows its
  // still copy (a small one too: its smallest copy, a still at its own size), and plays only while
  // hovered or selected, up to 8 MB. One that can't be shown (over 100 MP, unreadable) is a plain
  // tile with its file's own name (as it came in: never Dobo's copy's); the Viewer still opens it.
  // How a copy comes in is lib/wallPicShow.ts.
  //
  // Its look (W7's tools write it in its style; lib/wallStyle.ts reads it): flipped, cropped (the
  // file drawn bigger and moved inside its box, which clips it; the copy picked for the whole
  // file's size), in greys (on the picture alone), see-through (the picture alone, never its
  // outline). Its turn (the row's rotation, degrees) turns its box about its middle (`.turn`), its
  // outline, corners and edge with it; the box it is placed by (WallView moves it by hand) stays
  // upright, so a drag, a nudge or a pull never needs to know it is turned. On screen: the file,
  // cropped, then flipped, then turned (lib/wallCrop.ts).
  //
  // Selected, its outline and corners are WallView's, in a band above every card and picture (W7:
  // a turned picture's corners reach over its neighbours, which hid them), turned as it is. Being
  // cropped (`crop`, W7: its bar's Crop), it shows the whole picture, darkened round the part kept,
  // in a frame whose corners, sides and body WallView's `cropGrab` drags (`onCrop`), above the
  // rest while it lasts. Its bar (PictureBar) is WallView's, over the stage at 100 %: never under
  // the zoom, never covered by a card.
  //
  // Its pencil strokes (W9: `inks`, lib/wallPencil.ts) are drawn on the file itself, in its own
  // place in the box (the frame its crop gives it), so they are cropped, flipped, turned and sized
  // with it; see-through with it, never grey. Once they rest, one picture of their own (an <img> of
  // their SVG: lib/wallPencil `inkImage`), so they cost what a picture costs as the view moves; while
  // they change (one drawn or erased, the eraser over them) and until that picture is decoded, the
  // SVG itself, in the page, so nothing blinks: the strokes the eraser is over fade (`erasing`), and
  // one erased fades out. The picture is decoded in its own <img>, hidden until then (one SVG
  // document for it, never a second one off the page), and only once they have rested a moment. A
  // list already decoded on this page (the picture made again as the view comes back to it) shows
  // as its picture at once (W9 fix round, audit M2). A change while they rest (an Undo, a Redo,
  // "Erase its strokes") plays too: the SVG drawn again for it, the list before for a frame, so a
  // stroke gone fades out and one back fades in (audit L7).
  //
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { t } from "../../lib/i18n.svelte";
  import { decodes, ladder, screenScale } from "../../lib/thumbs.svelte";
  import { HeldBox, maybeMoving, pictureShows, tileName, type Tier } from "../../lib/wallPics";
  import { PictureShow, type Copy } from "../../lib/wallPicShow";
  import { INK_SIZE, cropFrame, fileBox, flipCss, pictureLook } from "../../lib/wallStyle";
  import { INK_W, inkChange, inkColour, inkDecoded, inkImage, inkPath, markInkDecoded, type Ink } from "../../lib/wallPencil";
  import { fade } from "svelte/transition";
  import type { CropFrame, CropHandle } from "../../lib/wallCrop";
  import type { WallItem } from "../../lib/types";
  import type { Action } from "svelte/action";
  import { tick, untrack } from "svelte";

  let {
    row,
    z,
    selected = false,
    zoom,
    picZoom,
    settled = 0,
    tier,
    rank,
    on,
    held = false,
    edge,
    track,
    onGrab,
    onOpen,
    onMenu,
    seeThrough = null,
    crop = null,
    onCrop,
    onFailed,
    inks = [],
    erasing = null,
  }: {
    row: WallItem;
    /** Its place in the stack (with the notes and words; above them all while it is cropped). */
    z: number;
    selected?: boolean;
    /** The camera's zoom now (its outline's size on screen). */
    zoom: number;
    /** The zoom the view last settled at: the size it shows is picked for it. */
    picZoom: number;
    /** How many times the view has settled: a copy owed ("not just now") is asked again at each. */
    settled?: number;
    /** How far from where the view last settled: near (its own size), far (the smallest). */
    tier: Tier;
    /** How far from the view's middle (its file asked for before those farther). */
    rank: number;
    /** It may ask for its files (the Wall is laid out: never while rehearsed off the page). */
    on: boolean;
    /** A corner of it pulled: the size it shows is picked from its box as the pull began, until
     * the new box is written (audit L8). */
    held?: boolean;
    edge: number;
    track: Action<HTMLElement, string>;
    onGrab: (e: PointerEvent) => void;
    onOpen: () => void;
    onMenu: (e: MouseEvent) => void;
    /** Its see-through as the bar's slider is moved (null: its style's), before it is written. */
    seeThrough?: number | null;
    /** Being cropped (W7): the whole picture and the frame kept, in its box's own px (null: not). */
    crop?: CropFrame | null;
    /** A crop frame's corner, side or body pressed. */
    onCrop?: (e: PointerEvent, h: CropHandle) => void;
    /** Its file couldn't be shown: a plain tile from now on (its bar's Crop has nothing to crop). */
    onFailed?: () => void;
    /** Its pencil strokes, lowest first (W9). */
    inks?: readonly Ink[];
    /** The strokes the eraser is over (faded until it is let go). */
    erasing?: ReadonlySet<string> | null;
  } = $props();

  const api = store.backend;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  // (Its rank read as its turn comes, never a reason to ask again.)
  let rankNow = 0;
  $effect(() => {
    rankNow = rank;
  });

  let hovered = $state(false);
  /** Whether it moves: undefined (not known: held still), null (still), its file's size. */
  let moving = $state<number | null | undefined>(undefined);
  let may = $derived(maybeMoving(row.path));
  $effect(() => {
    const path = row.path;
    if (!on || !path || !may) return;
    let alive = true;
    void ladder.moving(api, path).then((v) => alive && (moving = v));
    return () => void (alive = false);
  });

  /** What shows (lib/wallPicShow.ts), copied here as it changes. */
  let shown = $state.raw<Copy | null>(null);
  let incoming = $state.raw<Copy | null>(null);
  /** A file of it couldn't be shown: the tile from now on (the Viewer still tries the original). */
  let failed = $state(false);
  const show = new PictureShow(
    { api, fileSrc: (f) => api.fileSrc(f), ladder, decodes },
    () => {
      shown = show.shown;
      incoming = show.incoming;
      if (show.failed && !failed) onFailed?.();
      failed = show.failed;
    },
    () => reduce.matches,
  );

  /** Its box as the size is picked from: kept as a corner pull began, until it is written. */
  const box = new HeldBox();
  let sized = $derived(box.of(row, held));
  /** Its look (its style read), and where the file is drawn in its box for its crop. */
  let look = $derived(pictureLook(row.style));
  let frame = $derived(cropFrame(look.crop));
  let flip = $derived(flipCss(look));
  let opacity = $derived(seeThrough ?? look.opacity);
  /** Its file's height over its width as drawn: its strokes' frame (the same width both ways). */
  let aspect = $derived.by(() => {
    const f = fileBox(row, look.crop);
    return f.w > 0 && f.h > 0 ? f.h / f.w : 1;
  });
  /** Its strokes as a picture of their own; the one its <img> loads (`inkSrc`), and the one
   * decoded and resting (`inkReady`: shown then). Known decoded already: shown at once. */
  let inkUrl = $derived(inks.length ? inkImage(inks, aspect) : null);
  let inkReady = $state<string | null>(untrack(() => (inkDecoded(inks, inkUrl) ? inkUrl : null)));
  let inkSrc = $state<string | null>(untrack(() => inkReady));
  let inkImg = $state<HTMLImageElement>();
  $effect(() => {
    const url = inkUrl;
    const list = inks;
    if (!url || !on || untrack(() => inkReady) === url) return;
    let alive = true;
    // (Once the strokes have rested a moment: a stroke erased has faded out by then.)
    const wait = setTimeout(async () => {
      inkSrc = url;
      await tick();
      if (!alive || !inkImg || inkImg.getAttribute("src") !== url) return;
      inkImg.decode().then(
        () => {
          if (!alive) return;
          markInkDecoded(list, url);
          inkReady = url;
        },
        () => {},
      );
    }, 260);
    return () => {
      alive = false;
      clearTimeout(wait);
    };
  });
  /** The list the SVG in the page draws: `inks`, or for a frame the list before a change made
   * while they rested (its <img> showing), so the change plays in the SVG. */
  let heldInks = $state.raw<readonly Ink[] | null>(null);
  /** A change is playing (its strokes fading out or in): the SVG stays until it is over. */
  let playing = $state(false);
  /** The strokes coming back into the list this change (they fade in: read as each comes in). */
  const inkBack = { ids: new Set<string>() };
  let lastInks = untrack(() => inks);
  $effect.pre(() => {
    const next = inks;
    const was = lastInks;
    lastInks = next;
    if (was === next) return;
    const { back, changed } = inkChange(was, next);
    inkBack.ids = back;
    if (!changed) return;
    // (Resting as its picture, the eraser not over it: the SVG takes over from the list before.)
    const resting = untrack(() => !!inkReady && inkReady === inkSrc && !erasing?.size);
    if (resting) {
      heldInks = was;
      playing = true;
    } else if (was.length && !next.length) {
      // (Its last strokes gone while the SVG draws them (the eraser over them, or not decoded yet):
      // the SVG stays while they fade out, never gone at once. W9 extra round, audit L4.)
      playing = true;
    }
  });
  $effect(() => {
    if (!heldInks) return;
    const f = requestAnimationFrame(() => (heldInks = null));
    return () => cancelAnimationFrame(f);
  });
  $effect(() => {
    if (!playing || heldInks) return;
    const off = setTimeout(() => (playing = false), 200);
    return () => clearTimeout(off);
  });
  let drawnInks = $derived(heldInks ?? inks);
  /** Its strokes drawn as SVG in the page: changing, the eraser over them, or their picture not
   * ready yet. */
  let inkLive = $derived(playing || (!!inkUrl && (inkReady !== inkUrl || (!!erasing && inks.some((k) => erasing.has(k.row.id))))));
  // (Cropped, the whole file is drawn bigger than its box: the copy is picked for that size.)
  let want = $derived(failed ? "tile" : pictureShows({ ...row, ...fileBox(sized, look.crop) }, { tier, zoom: picZoom, dpr: screenScale(), live: hovered || selected, moving: may ? moving : null }));

  $effect(() => {
    const w = want;
    const path = row.path;
    const rungs = row.ladder ?? [];
    if (!on || !path) return;
    // (What shows is read, never followed: a copy arriving asks for nothing again.)
    return untrack(() => show.want(w, path, rungs, () => rankNow));
  });
  // (The view settled: a copy owed is asked again; nothing else is. Extra round L1.)
  $effect(() => {
    void settled;
    untrack(() => show.settled());
  });

  /** The name its tile says: the file's own (kept as it came in), "Pasted picture", or none. */
  let name = $derived.by(() => {
    const n = tileName(row);
    return n && "file" in n ? n.file : n ? t("Pasted picture") : "";
  });

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    onGrab(e);
  }
  /** A press on the crop frame: its handle's, or its body's (the part kept moved). (The dimmed
   * rest takes no press: a press there is a press away, which keeps the crop: WallView.) */
  function cropDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-crop-handle]")?.dataset.cropHandle as CropHandle | undefined;
    if (h) onCrop?.(e, h);
  }

  // A jump to it: it glows, as a note does.
  let glowing = $state(false);
  $effect(() => {
    const g = wallUi.glow;
    if (!g || g.id !== row.id || Date.now() - g.at > 3000) return;
    glowing = false;
    queueMicrotask(() => (glowing = true));
    const off = setTimeout(() => (glowing = false), 1700);
    return () => clearTimeout(off);
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (moved by the keyboard too: the arrows) -->
<div
  class="pic"
  data-wall-thing={row.id}
  data-wall-picture={row.id}
  use:track={row.id}
  style:transform="translate({row.x}px, {row.y}px)"
  style:width="{row.w}px"
  style:height="{row.h}px"
  style:z-index={z}
  onpointerdown={down}
  onpointerenter={() => (hovered = true)}
  onpointerleave={() => (hovered = false)}
  ondblclick={() => !crop && onOpen()}
  oncontextmenu={(e) => {
    e.preventDefault();
    if (!crop) onMenu(e);
  }}
>
  <!-- (Its box turned about its middle: what it shows, its edge, its outline and corners.) -->
  <div class="turn" class:blank={!shown && want !== "tile" && !crop} class:cropping={!!crop} style:transform={row.rotation ? `rotate(${row.rotation}deg)` : null}>
    <div class="edge" style:--edge="{edge}px" aria-hidden="true"></div>
    {#if want === "tile"}
      <div class="tile" data-tip={t("Can’t show this picture")}>
        <Icon name="image" size={22} stroke={1.6} />
        {#if name}<span class="name">{name}</span>{/if}
      </div>
    {:else if crop}
      {@const f = crop.full}
      {@const r = crop.rect}
      <div class="crop" data-crop style:--inv={1 / zoom}>
        <!-- (The whole picture, darkened round the part kept, as editors do, in either look: the
             shade is the frame's own shadow, cut at the picture's edges. W7 fix round.) -->
        <div class="whole" style:left="{f.x}px" style:top="{f.y}px" style:width="{f.w}px" style:height="{f.h}px" style:opacity={opacity < 1 ? opacity : null}>
          {#if shown}<img src={shown.url} alt="" draggable="false" class:grey={look.grey} style:transform={flip || null} />{/if}
          {#if inks.length}{@render strokes(null, flip)}{/if}
          <span class="shade" style:left="{r.x - f.x}px" style:top="{r.y - f.y}px" style:width="{r.w}px" style:height="{r.h}px" style:--spread="{Math.ceil(Math.max(f.w, f.h))}px" aria-hidden="true"></span>
        </div>
        <!-- svelte-ignore a11y_no_static_element_interactions (by the keys too: WallView's crop keys) -->
        <div class="frame" data-crop-handle="m" onpointerdown={cropDown} style:left="{r.x}px" style:top="{r.y}px" style:width="{r.w}px" style:height="{r.h}px">
          <span class="third v1" aria-hidden="true"></span><span class="third v2" aria-hidden="true"></span><span class="third h1" aria-hidden="true"></span><span class="third h2" aria-hidden="true"></span>
          {#each ["l", "r", "t", "b"] as h (h)}<span class="side {h}" data-crop-handle={h}></span>{/each}
          {#each ["tl", "tr", "bl", "br"] as h (h)}<span class="hdl {h}" data-crop-handle={h}></span>{/each}
        </div>
      </div>
    {:else}
      <div class="shot" class:cropped={!!frame} class:grey={look.grey} style:transform={flip || null} style:opacity={opacity < 1 ? opacity : null}>
        {#if shown}<img class="shown" src={shown.url} alt="" decoding="async" draggable="false" style:left={frame && `${frame.left}%`} style:top={frame && `${frame.top}%`} style:width={frame && `${frame.width}%`} style:height={frame && `${frame.height}%`} onerror={() => show.fail()} />{/if}
        {#if incoming}<img class="in" src={incoming.url} alt="" decoding="async" draggable="false" style:left={frame && `${frame.left}%`} style:top={frame && `${frame.top}%`} style:width={frame && `${frame.width}%`} style:height={frame && `${frame.height}%`} onanimationend={() => show.landed()} onerror={() => show.dropIncoming()} />{/if}
        {#if inkLive}{@render strokes(frame, "")}{/if}
        {#if inkSrc && inkUrl}<img class="ink-img" class:waiting={inkLive || inkReady !== inkSrc} bind:this={inkImg} src={inkSrc} alt="" draggable="false" style:left={frame && `${frame.left}%`} style:top={frame && `${frame.top}%`} style:width={frame && `${frame.width}%`} style:height={frame && `${frame.height}%`} />{/if}
      </div>
    {/if}
    {#if glowing}<span class="glow" style:--inv={1 / zoom} aria-hidden="true"></span>{/if}
  </div>
</div>

<!-- Its strokes, on the whole file as drawn (`at`: where the file is in the box for its crop; null:
     the box itself). -->
{#snippet strokes(at: { left: number; top: number; width: number; height: number } | null, turn: string)}
  <svg class="ink" viewBox="0 0 {INK_W} {INK_W * aspect}" preserveAspectRatio="none" style:left="{at?.left ?? 0}%" style:top="{at?.top ?? 0}%" style:width="{at?.width ?? 100}%" style:height="{at?.height ?? 100}%" style:transform={turn || null} aria-hidden="true">
    {#each drawnInks as k (k.row.id)}
      <path d={inkPath(k.ink.points, aspect)} stroke={inkColour(k.ink.colour)} stroke-width={(k.ink.size ?? INK_SIZE) * INK_W} class:going={!!erasing?.has(k.row.id)} in:fade={{ duration: inkBack.ids.has(k.row.id) ? 160 : 0 }} out:fade={{ duration: 160 }} />
    {/each}
  </svg>
{/snippet}

<style>
  /* (Placed by its upright box; what is drawn, and what is pressed, is its turned box: `.turn`.) */
  .pic {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    border-radius: 3px;
    cursor: default;
    pointer-events: none;
  }
  .turn {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    transform-origin: 50% 50%;
    pointer-events: auto;
  }
  .turn.cropping {
    pointer-events: none;
  }
  /* (Nothing shown yet: its place, quietly.) */
  .turn.blank {
    background: var(--chip);
  }
  /* The picture itself in its box: flipped, see-through, cropped (clipped) here; its outline and
     its glow stay as they are. */
  .shot {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
  }
  .shot.cropped {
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
    border-radius: inherit;
    display: block;
    pointer-events: none;
  }
  /* (Cropped, the file is drawn bigger than its box, placed by its crop: the box's corners round
     it, never the file's.) */
  .shot.cropped img {
    inset: auto;
    border-radius: 0;
  }
  /* (Its strokes' picture, loading or decoded but not shown yet: there, never seen.) */
  img.ink-img.waiting {
    visibility: hidden;
  }
  /* Its pencil strokes: on the file as drawn, cut at its edges (an SVG's own box). */
  .ink {
    position: absolute;
    overflow: hidden;
    pointer-events: none;
  }
  .ink path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: opacity 0.14s var(--ease-out);
  }
  /* (The eraser over it: faded, until it is let go.) */
  .ink path.going {
    opacity: 0.22;
  }
  /* The sharper copy fading in over the one shown before (kept until it is there). */
  img.in {
    animation: sharpen 0.18s ease-out both;
  }
  @keyframes sharpen {
    from {
      opacity: 0;
    }
  }
  /* Being cropped: the whole picture dimmed, the part kept in its frame (its outline and handles
     the size of the selection's on screen, whatever the zoom: `--inv`). */
  .crop {
    position: absolute;
    inset: 0;
    pointer-events: none;
    --px: calc(var(--inv, 1) * 1px);
    animation: crop-in 0.18s var(--ease-out) both;
  }
  @keyframes crop-in {
    from {
      opacity: 0.6;
    }
  }
  .whole {
    position: absolute;
    pointer-events: none;
    overflow: hidden;
  }
  /* (Round the part kept: a dark shade over the rest, the same in both looks, never a fade to the
     paper; it comes in with the frame.) */
  .shade {
    position: absolute;
    box-shadow: 0 0 0 var(--spread) rgba(0, 0, 0, 0.56);
    animation: shade-in 0.22s var(--ease-out) both;
  }
  @keyframes shade-in {
    from {
      box-shadow: 0 0 0 var(--spread) rgba(0, 0, 0, 0);
    }
  }
  .crop img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: 0;
  }
  .crop img.grey {
    filter: grayscale(1);
  }
  .frame {
    position: absolute;
    pointer-events: auto;
    cursor: move;
    outline: calc(1.5 * var(--px)) solid var(--focus-ring);
    box-shadow: 0 0 0 calc(2.5 * var(--px)) rgba(0, 0, 0, 0.18);
  }
  /* (Its thirds, faint: where a picture's lines like to sit.) */
  .third {
    position: absolute;
    background: rgba(255, 255, 255, 0.55);
    box-shadow: 0 0 0 calc(0.5 * var(--px)) rgba(0, 0, 0, 0.12);
    pointer-events: none;
  }
  .third.v1,
  .third.v2 {
    top: 0;
    bottom: 0;
    width: var(--px);
  }
  .third.h1,
  .third.h2 {
    left: 0;
    right: 0;
    height: var(--px);
  }
  .third.v1 {
    left: 33.333%;
  }
  .third.v2 {
    left: 66.667%;
  }
  .third.h1 {
    top: 33.333%;
  }
  .third.h2 {
    top: 66.667%;
  }
  .frame .hdl {
    position: absolute;
    width: calc(10 * var(--px));
    height: calc(10 * var(--px));
    margin: calc(-5 * var(--px));
    border-radius: 50%;
    background: var(--card);
    border: calc(1.5 * var(--px)) solid var(--focus-ring);
    box-sizing: border-box;
  }
  .hdl.tl,
  .hdl.bl {
    left: 0;
  }
  .hdl.tr,
  .hdl.br {
    left: 100%;
  }
  .hdl.tl,
  .hdl.tr {
    top: 0;
  }
  .hdl.bl,
  .hdl.br {
    top: 100%;
  }
  .hdl.tl,
  .hdl.br {
    cursor: nwse-resize;
  }
  .hdl.tr,
  .hdl.bl {
    cursor: nesw-resize;
  }
  /* (Its sides: a band along each edge, a short bar in its middle to say so.) */
  .frame .side {
    position: absolute;
  }
  .side.l,
  .side.r {
    top: calc(8 * var(--px));
    bottom: calc(8 * var(--px));
    width: calc(10 * var(--px));
    cursor: ew-resize;
  }
  .side.l {
    left: calc(-5 * var(--px));
  }
  .side.r {
    right: calc(-5 * var(--px));
  }
  .side.t,
  .side.b {
    left: calc(8 * var(--px));
    right: calc(8 * var(--px));
    height: calc(10 * var(--px));
    cursor: ns-resize;
  }
  .side.t {
    top: calc(-5 * var(--px));
  }
  .side.b {
    bottom: calc(-5 * var(--px));
  }
  .side::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    border-radius: 999px;
    background: var(--card);
    border: calc(1.5 * var(--px)) solid var(--focus-ring);
    box-sizing: border-box;
  }
  .side.l::after,
  .side.r::after {
    width: calc(6 * var(--px));
    height: min(calc(18 * var(--px)), 60%);
  }
  .side.t::after,
  .side.b::after {
    width: min(calc(18 * var(--px)), 60%);
    height: calc(6 * var(--px));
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
    gap: 8px;
    padding: 12px;
    overflow: hidden;
  }
  .name {
    max-width: 100%;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Its edge: a thin band round it that moves it too (6 px on screen at the zoom it settled at). */
  .edge {
    position: absolute;
    inset: calc(-1 * var(--edge, 6px));
    border-radius: calc(3px + var(--edge, 6px));
  }
  .glow {
    position: absolute;
    inset: calc(-6px * var(--inv, 1));
    border-radius: calc(8px * var(--inv, 1));
    pointer-events: none;
    animation: glow 1.6s ease-out both;
  }
  @keyframes glow {
    0% {
      box-shadow: 0 0 0 0 rgba(233, 196, 106, 0);
    }
    25% {
      box-shadow: 0 0 0 calc(4px * var(--inv, 1)) rgba(233, 196, 106, 0.75);
    }
    70% {
      box-shadow: 0 0 0 calc(4px * var(--inv, 1)) rgba(233, 196, 106, 0.6);
    }
    100% {
      box-shadow: 0 0 0 0 rgba(233, 196, 106, 0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    img.in,
    .shade,
    .crop {
      animation-duration: 1ms;
    }
  }
</style>
