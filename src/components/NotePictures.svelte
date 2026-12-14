<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A note's pictures (Pictures board): one large, arrows and "2 / 3" on mouse-over, dots
  // under it. Double-click opens the viewer. Each shows from its thumb when the thumb is sharp
  // in this box (thumbs.svelte.ts), else from the picture itself.
  //
  // On a Wall (W2b), the picture shown can be carried out of the card: let go on the Wall's paper,
  // it comes out onto the wall there (the same file, "Taken out of the note", ONE step with Undo:
  // the Wall's `takeOut`, which settles the small copy carried into its new box); let go on a
  // card, or Esc, nothing happens (wallPics `takeOutGoes`). A picture put in from the Wall shows
  // in the card as it lands (`wallUi.arriving`). On a Wall a picture with no thumb yet shows its
  // ladder copy of 1024 (made as it came onto the wall), never its original (up to 40 MB) in the
  // Wall's page (W2b fix round, audit L12); and a moving one (a GIF…) follows the Wall's rule, as
  // its loose pictures do: a still copy, played only while hovered (or its box focused), up to
  // 8 MB (extra round L4; wallPics `noteCardShows`). In Columns it plays as ever.
  import Icon from "./Icon.svelte";
  import { store } from "../lib/store.svelte";
  import { openViewer } from "../lib/viewer.svelte";
  import type { Picture } from "../lib/types";
  import { t } from "../lib/i18n.svelte";
  import { blip, fold } from "../lib/motion";
  import { inDevicePixels, thumbs } from "../lib/thumbs.svelte";
  import { NOT_OURS } from "../lib/ownFiles";
  import { WALL_CTX, type WallCtx } from "../lib/wallMenus.svelte";
  import { PictureCarry, maybeMoving, noteCardShows, takeOutWidth } from "../lib/wallPics";
  import { heldPress } from "../lib/wallGesture";
  import { ladder, type RungAnswer } from "../lib/thumbs.svelte";
  import { wallUi } from "../lib/wallUi.svelte";
  import { getContext, untrack } from "svelte";

  // `width`: the note's width on the board (unknown elsewhere: the box is small there).
  let { pictures, width = null }: { pictures: Picture[]; width?: number | null } = $props();
  let i = $state(0);
  let index = $derived(Math.min(i, pictures.length - 1));
  let dir = $state(1);
  // The box's size in device pixels (its height: .stage's).
  let box = $derived(width ? inDevicePixels([width, 150], store.zoom) : null);
  let shown = $derived(pictures[index]);
  let thumb = $derived(shown ? thumbs.sharpIn(shown, box) : null);

  /** The Wall it is on (none on the board). */
  const onWall = getContext<WallCtx | undefined>(WALL_CTX);
  /** On a Wall, a picture with no thumb yet: its ladder copies answered, by size (a file; null:
   * none can be made), for the picture they were asked for. */
  let copies = $state.raw<{ path: string; got: Record<number, RungAnswer> } | null>(null);
  let noThumb = $derived(!!onWall && !!shown && !thumbs.of(shown) && !thumbs.unreadable(shown));
  /** Whether it moves, on a Wall (undefined: not known yet, held still; null: still). */
  let moves = $state.raw<{ path: string; v: number | null | undefined } | null>(null);
  let may = $derived(noThumb && !!shown && maybeMoving(shown.path));
  $effect(() => {
    const p = shown;
    if (!may || !p) return;
    let alive = true;
    void ladder.moving(store.backend, p.path).then((v) => alive && (moves = { path: p.path, v }));
    return () => void (alive = false);
  });
  /** Hovered, or its box focused: a moving picture plays on a Wall. */
  let live = $state(false);
  let cardCopy = $derived.by(() => {
    const p = shown;
    if (!noThumb || !p) return null;
    const got = copies?.path === p.path ? copies.got : {};
    return noteCardShows({ path: p.path, moving: !may ? null : moves?.path === p.path ? moves.v : undefined, live, got: (long) => got[long] });
  });
  $effect(() => {
    const p = shown;
    const c = cardCopy;
    if (!p || c?.show !== "wait") return;
    const long = c.ask;
    let alive = true;
    // (Not just now (undefined): its quiet place stays; asked again when it is shown next.)
    const stop = ladder.ask(store.backend, p.path, long, () => 0, (f) => {
      if (!alive || f === undefined) return;
      const was = untrack(() => (copies?.path === p.path ? copies.got : {}));
      copies = { path: p.path, got: { ...was, [long]: f } };
    });
    return () => {
      alive = false;
      stop();
    };
  });
  // (The file shown: the thumb when sharp, else the picture; on a Wall with no thumb yet, its
  // ladder copy (`noteCardShows`); one that can't be shown, its place; "": not known yet, its
  // place.)
  let file = $derived.by(() => {
    if (!shown) return "";
    if (thumb) return thumb.path;
    if (!noThumb) return shown.path;
    if (!cardCopy || cardCopy.show === "wait") return "";
    return cardCopy.show === "rung" ? cardCopy.file : shown.path;
  });
  let src = $derived(shown ? (thumbs.unreadable(shown) ? NOT_OURS : file ? store.src(file) : "") : "");

  function go(d: number) {
    dir = d;
    i = (index + d + pictures.length) % pictures.length;
  }

  // (A picture put in from the Wall: the card shows it as it lands, faded in, never slid.)
  $effect(() => {
    const id = wallUi.arriving;
    if (!onWall || id == null) return;
    const k = pictures.findIndex((p) => p.id === id);
    if (k >= 0)
      untrack(() => {
        dir = 0;
        i = k;
      });
  });
  let stageEl = $state<HTMLElement>();
  /** The picture shown pressed on a Wall: carried out of the card past 6 px (a small copy follows
   * the pointer), let go on the Wall's paper, taken out onto the wall there (wallPics
   * `PictureCarry`). */
  function carry(e: PointerEvent) {
    const p = shown;
    if (!onWall?.takeOut || !p || e.button !== 0 || (e.target as Element).closest("button") || src === NOT_OURS || !src) return;
    const img = stageEl?.querySelector("img");
    const natural = img?.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : null;
    const from = src;
    let lifted = false;
    let size = { w: 0, h: 0 };
    const c = new PictureCarry<HTMLElement>(
      { x: e.clientX, y: e.clientY },
      {
        lift: () => {
          // (A small copy of it, out of the world's zoom: in the window's own pixels.)
          const k = natural ? 140 / Math.max(natural.w, natural.h) : 1;
          size = natural ? { w: Math.round(natural.w * k), h: Math.round(natural.h * k) } : { w: 140, h: 105 };
          const ghost = document.createElement("img");
          ghost.src = from;
          ghost.setAttribute("aria-hidden", "true");
          Object.assign(ghost.style, {
            position: "fixed",
            left: "0",
            top: "0",
            zIndex: "100001",
            width: `${size.w}px`,
            height: `${size.h}px`,
            objectFit: "cover",
            borderRadius: "6px",
            boxShadow: "var(--lift-shadow)",
            opacity: "0.94",
            pointerEvents: "none",
          });
          document.body.appendChild(ghost);
          store.carrying = true;
          lifted = true;
          return ghost;
        },
        follow: (ghost, at) => void (ghost.style.transform = `translate(${at.x - size.w / 2}px, ${at.y - size.h / 2}px)`),
        drop: (ghost) => ghost.remove(),
        // (Taken out: the small copy carried is handed to the Wall, which settles it into the new
        // picture's box.)
        out: (ghost, at) => void onWall.takeOut?.(p.id, at.x, at.y, takeOutWidth(natural), ghost),
        end: () => {
          window.removeEventListener("pointermove", move, true);
          done();
          window.removeEventListener("pointerup", up, true);
          window.removeEventListener("pointercancel", off, true);
          window.removeEventListener("keydown", esc, true);
          if (lifted) store.carrying = false;
        },
      },
    );
    // (Its button let go where no pointerup came (the Win key, Alt+Tab, a dialog): let go where it
    // was last carried, never followed on with no button. 1.5.0 audit G-M1.)
    const { move, done } = heldPress(e, (ev: PointerEvent) => c.move({ x: ev.clientX, y: ev.clientY }), (last) => up(last ?? e));
    const up = (ev: PointerEvent) =>
      c.up({ x: ev.clientX, y: ev.clientY }, () => {
        // (On the Wall's paper only: never on a card, its own or another.)
        const under = document.elementsFromPoint(ev.clientX, ev.clientY);
        return {
          overCard: under.some((el) => !!el.closest("[data-wall-note]")),
          overChrome: under.some((el) => !!el.closest(".wall-dock, [data-wall-menus], [data-wall-bar]")),
          overPaper: under.some((el) => el.matches("[data-wall]")),
        };
      });
    const off = () => c.cancel();
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !c.carried) return;
      ev.preventDefault();
      ev.stopPropagation();
      c.escape();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", off, true);
    window.addEventListener("keydown", esc, true);
  }
</script>

{#if pictures.length}
  <div class="pics" transition:fold={{ duration: 320 }}>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="stage"
      role="group"
      aria-label={t("Pictures, {a} of {b}", { a: index + 1, b: pictures.length })}
      tabindex="0"
      bind:this={stageEl}
      onpointerdown={carry}
      onpointerenter={() => (live = true)}
      onpointerleave={() => (live = false)}
      onfocus={() => (live = true)}
      onblur={() => (live = false)}
      ondblclick={() => openViewer(pictures, index)}
      onkeydown={(e) => {
        // (Its keys are its own: they never also move the board's selection. Enter on its
        // arrows presses that arrow.)
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.key === "ArrowRight") go(1);
        else if (e.key === "ArrowLeft") go(-1);
        else if (e.key === "Enter" && e.target === e.currentTarget) openViewer(pictures, index);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {#key pictures[index].id}
        <!-- (A picture outside Dobo's folders, or whose file can't be shown: its place, never a
             broken picture, ownFiles.ts.) -->
        {#if src === NOT_OURS}
          <span class="pic-ph ph" style:--from="{dir * 18}px"><Icon name="image" size={22} stroke={1.7} /></span>
        {:else if !src}
          <!-- (Its copy on its way: the stage's own quiet ground meanwhile.) -->
        {:else}
          <img
            {src}
            data-picture={shown.id}
            alt=""
            loading="lazy"
            decoding="async"
            draggable="false"
            style:--from="{dir * 18}px"
            onerror={() => thumbs.failed(shown, file)}
          />
        {/if}
      {/key}
      {#if pictures.length > 1}
        <button class="nav prev" aria-label={t("Previous picture")} onclick={() => go(-1)}><Icon name="chev-left" size={16} stroke={2.2} /></button>
        <button class="nav next" aria-label={t("Next picture")} onclick={() => go(1)}><Icon name="chev-right" size={16} stroke={2.2} /></button>
        <span class="count">{index + 1} / {pictures.length}</span>
      {/if}
    </div>
    {#if pictures.length > 1}
      <div class="dots" aria-hidden="true" transition:fold={{ y: 0, duration: 240 }}>
        {#each pictures as p, k (p.id)}
          <span class:on={k === index} in:blip out:blip></span>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .pics {
    padding: 0 var(--s3) var(--s3);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .stage {
    position: relative;
    /* (Never squashed while its room folds open: it is uncovered, a picture flying into it lands
       on its whole box.) */
    flex: none;
    height: 150px;
    border-radius: var(--r-md);
    overflow: hidden;
    background: var(--chip);
    cursor: zoom-in;
    outline-offset: 2px;
  }
  img,
  .ph {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    animation: slide 0.32s var(--ease-out);
  }
  @keyframes slide {
    from {
      opacity: 0;
      transform: translateX(var(--from));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    img,
    .ph {
      animation: none;
    }
  }
  .nav {
    position: absolute;
    top: 50%;
    width: 36px;
    height: 36px;
    margin-top: -18px;
    border: 0;
    border-radius: 50%;
    background: rgba(255, 254, 251, 0.92);
    color: #1f1d1a;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    display: grid;
    place-items: center;
    cursor: pointer;
    opacity: 0;
    transform: scale(0.9);
    transition: opacity 0.15s, transform 0.15s;
  }
  .prev {
    left: 8px;
  }
  .next {
    right: 8px;
  }
  .stage:hover .nav,
  .stage:focus-within .nav {
    opacity: 1;
    transform: none;
  }
  .count {
    position: absolute;
    right: 8px;
    top: 8px;
    padding: 3px 8px;
    border-radius: 10px;
    background: rgba(20, 18, 16, 0.62);
    color: #fff;
    font-size: var(--t-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .stage:hover .count {
    opacity: 1;
  }
  .dots {
    display: flex;
    justify-content: center;
    gap: 6px;
  }
  .dots span {
    width: 6px;
    height: 6px;
    border-radius: 3px;
    background: var(--edge);
    transition: width 0.25s var(--ease-out), background-color 0.25s;
  }
  .dots span.on {
    width: 16px;
    background: var(--ink);
  }
</style>
