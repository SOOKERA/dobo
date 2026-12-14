<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The pencil on the Wall's pictures (W9), while it or its eraser is in hand on the Wall showing
  // (WallView mounts it then). A sheet over the Wall takes the presses, so nothing under it is
  // grabbed, hovered or selected meanwhile; the wheel, the middle button, Space + drag and a finger
  // still move the view (they go on to the Wall). Its cursor says what a press does where the
  // pointer is: a crosshair over a picture, the eraser's ring there, the plain arrow elsewhere.
  //
  // A stroke is drawn on the picture on top where it is pressed (a press off any picture draws
  // nothing: the dock's tray says where the pencil draws). While it is drawn it lives on a canvas
  // of its own over the Wall, in screen px, cut to the picture as it shows (its box turned, less
  // the cards, words and pictures over it), so nothing of the Wall is drawn again meanwhile; let
  // go, it is written once (wall.svelte.ts `drawInk`, ONE Undo step), in the picture's own frame
  // (lib/wallPencil.ts), and the picture draws it (WallPicture), the canvas letting it go the
  // frame after, so it never blinks. Esc while drawing: nothing kept.
  //
  // The eraser takes whole strokes: those it is pressed or dragged over, on the picture on top
  // where it passes (a card or words over it cover it, as they do the pencil's press), fade as it
  // goes, and are erased together as it is let go: ONE step. A short trail follows it. Esc while
  // erasing: nothing erased.
  //
  // A gesture ends where the pointer is let go, or where it is lost (the window losing the mouse
  // to the Win key, Alt+Tab, a system dialog: no pointerup ever comes), kept either way: a stroke
  // drawn so far stays, the strokes erased so far go (W9 fix round, audit L1).
  import { untrack } from "svelte";
  import { wall } from "../../lib/wall.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { look } from "../../lib/look.svelte";
  import { toStage, toWorld, type Camera, type Point } from "../../lib/wallGeo";
  import { turnedCorners } from "../../lib/wallCrop";
  import { pictureLook } from "../../lib/wallStyle";
  import { ERASER_PX, PENCIL_PX, PENCIL_STEP, SIMPLIFY_PX, STREAMLINE, drawnFile, erasedAlong, inkColour, inkFrame, inkSize, keptPoints, onPicture, pictureOnTop, toInk, traceStroke, type InkFrame } from "../../lib/wallPencil";
  import type { WallItem } from "../../lib/types";

  let {
    board,
    cam,
    stage,
    pictures,
    rank,
    drawable,
    held,
    erasing = $bindable(new Set<string>()),
    onErased,
  }: {
    board: string;
    /** The camera now. */
    cam: () => Camera;
    stage: HTMLElement;
    /** The pictures drawn now (near the view). */
    pictures: () => readonly WallItem[];
    /** A picture's place in the stack (the one on top is drawn on). */
    rank: (id: string) => number;
    /** A picture can be drawn on (false: shown as a plain tile, or being cropped). */
    drawable: (id: string) => boolean;
    /** Space is held: a press moves the view. */
    held: () => boolean;
    /** The strokes the eraser is over, faded until it is let go. */
    erasing?: ReadonlySet<string>;
    /** Strokes erased (how many): said politely. */
    onErased?: (n: number) => void;
  } = $props();

  let canvas = $state<HTMLCanvasElement>();
  let w = $state(0);
  let h = $state(0);
  /** What the cursor says now: over a picture (one that can be drawn on), or not. */
  let over = $state(false);

  /** A stroke on the canvas: being drawn, or let go and on its way to its picture. Its points are
   * world points (a wheel turn while drawing moves it with the Wall). */
  interface Live {
    frame: InkFrame;
    corners: Point[];
    /** What lies over its picture as it was pressed (cards, words, pictures above: world
     * outlines): the stroke never shows over them, as it won't once written. */
    covers: Point[][];
    pts: Point[];
    colour: string;
    alpha: number;
    /** The zoom it was drawn at: its width on screen then was `PENCIL_PX`. */
    zoom: number;
  }
  let strokes: Live[] = [];
  /** The eraser's trail (stage px, when). */
  let trail: { x: number; y: number; at: number }[] = [];
  let frameId = 0;

  function paint() {
    frameId = 0;
    const c = canvas?.getContext("2d");
    if (!c || !canvas) return;
    const dpr = window.devicePixelRatio || 1;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const now = cam();
    for (const s of strokes) {
      c.save();
      // (Cut to the picture as it shows: its box, turned.)
      c.beginPath();
      s.corners.forEach((p, i) => {
        const q = toStage(now, p);
        if (i) c.lineTo(q.x, q.y);
        else c.moveTo(q.x, q.y);
      });
      c.closePath();
      c.clip();
      // (Less what lies over it: each cover cut away, the canvas's whole box round it.)
      for (const cover of s.covers) {
        c.beginPath();
        c.rect(0, 0, w, h);
        cover.forEach((p, i) => {
          const q = toStage(now, p);
          if (i) c.lineTo(q.x, q.y);
          else c.moveTo(q.x, q.y);
        });
        c.closePath();
        c.clip("evenodd");
      }
      c.globalAlpha = s.alpha;
      c.strokeStyle = s.colour;
      c.lineWidth = (PENCIL_PX * now.zoom) / s.zoom;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      traceStroke(
        c,
        s.pts.map((p) => toStage(now, p)),
      );
      c.stroke();
      c.restore();
    }
    // (The eraser's trail: its last fifth of a second, fading.)
    const t = performance.now();
    trail = trail.filter((p) => t - p.at < 200);
    if (trail.length) {
      c.lineCap = "round";
      c.lineJoin = "round";
      c.lineWidth = ERASER_PX * 1.6;
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        c.globalAlpha = 0.22 * (1 - (t - b.at) / 200);
        c.strokeStyle = look.dark ? "#d9d5ce" : "#8a857c";
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      c.globalAlpha = 1;
      frameId = requestAnimationFrame(paint);
    }
  }
  function soon() {
    if (!frameId) frameId = requestAnimationFrame(paint);
  }
  // (The Wall's size or camera changed: drawn again where it now is.)
  $effect(() => {
    void w;
    void h;
    void wallUi.cam;
    untrack(soon);
  });
  $effect(() => () => cancelAnimationFrame(frameId));

  /** A point of the page in the stage. */
  function inStage(e: { clientX: number; clientY: number }): Point {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** The picture on top at a point of the page, as the page has it (a card or words over it cover
   * it), that can be drawn on (null: none). The press, the cursor and the eraser all ask it. */
  function topAt(x: number, y: number): WallItem | null {
    const id = pictureOnTop(document.elementsFromPoint(x, y), sheet, stage);
    const row = id ? wall.byId.get(id) : undefined;
    return row && row.kind === "picture" && drawable(row.id) ? row : null;
  }
  let sheet = $state<HTMLElement>();

  /** What lies over a picture where it shows (world outlines): the cards and words drawn above it
   * (their boxes, as the page lays them out), and the pictures above it (their boxes, turned). */
  function coversOf(row: WallItem): Point[][] {
    const own = stage.querySelector<HTMLElement>(`[data-wall-picture="${CSS.escape(row.id)}"]`);
    const z = Number(own?.style.zIndex) || rank(row.id);
    const box = own?.getBoundingClientRect();
    const at = stage.getBoundingClientRect();
    const c0 = cam();
    const out: Point[][] = [];
    if (box)
      for (const el of stage.querySelectorAll<HTMLElement>("[data-wall-note], .words[data-wall-thing]")) {
        if (!(Number(el.style.zIndex) > z)) continue;
        const r = el.getBoundingClientRect();
        if (r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) continue;
        out.push([
          { x: r.left, y: r.top },
          { x: r.right, y: r.top },
          { x: r.right, y: r.bottom },
          { x: r.left, y: r.bottom },
        ].map((p) => toWorld(c0, { x: p.x - at.left, y: p.y - at.top })));
      }
    const mine = rank(row.id);
    const own4 = turnedCorners({ x: row.x, y: row.y, w: row.w, h: row.h }, row.rotation || 0);
    const ob = boundsOf(own4);
    for (const p of pictures()) {
      if (p.id === row.id || rank(p.id) < mine || (rank(p.id) === mine && p.id < row.id)) continue;
      const c = turnedCorners({ x: p.x, y: p.y, w: p.w, h: p.h }, p.rotation || 0);
      const b = boundsOf(c);
      if (b.x1 > ob.x0 && b.x0 < ob.x1 && b.y1 > ob.y0 && b.y0 < ob.y1) out.push(c);
    }
    return out;
  }

  const boundsOf = (ps: Point[]) => ({ x0: Math.min(...ps.map((p) => p.x)), y0: Math.min(...ps.map((p) => p.y)), x1: Math.max(...ps.map((p) => p.x)), y1: Math.max(...ps.map((p) => p.y)) });

  /** The gesture going on, called off if the pencil is put down meanwhile (D or V by the keys,
   * the Wall going): nothing kept, nothing left listening. (`keep`: ended as it is.) */
  let ongoing: ((keep?: boolean) => void) | null = null;
  $effect(() => () => ongoing?.());

  /** Esc while a gesture goes on calls it off (and goes no further). */
  function escOff(off: () => void): () => void {
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      off();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }

  function down(e: PointerEvent) {
    // (A finger, the middle button, Space or the Hand: the view moves, as anywhere on the Wall.)
    if (e.pointerType === "touch" || e.button !== 0 || e.defaultPrevented || held()) return;
    e.preventDefault();
    e.stopPropagation();
    // (A gesture whose end never came, kept as it is: audit L1.)
    ongoing?.(true);
    if (wallUi.tool === "eraser") return erase(e);
    // (The picture on top where it is pressed, as the page has it: a card over it covers it.)
    const row = topAt(e.clientX, e.clientY);
    const at = inStage(e);
    if (!row || !onPicture(inkFrame(row), toWorld(cam(), at))) {
      wallUi.pencilMiss = Date.now();
      return;
    }
    draw(e, row, at);
  }

  /** A stroke drawn from `at` on `row`, written as it is let go. */
  function draw(e: PointerEvent, row: WallItem, at: Point) {
    const c0 = cam();
    const frame = inkFrame(row);
    const s: Live = {
      frame,
      corners: turnedCorners({ x: row.x, y: row.y, w: row.w, h: row.h }, row.rotation || 0),
      covers: coversOf(row),
      pts: [toWorld(c0, at)],
      colour: inkColour(wallUi.pencil),
      alpha: pictureLook(row.style).opacity,
      zoom: c0.zoom,
    };
    const colour = wallUi.pencil;
    strokes = [...strokes, s];
    soon();
    let last = at;
    const id = e.pointerId;
    sheet?.setPointerCapture(id);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      // (Its button let go where no pointerup came: it ends where it was last drawn, never drawn on
      // to where the pointer comes back. W9 extra round, audit L1.)
      if (!(ev.buttons & 1)) return finish(true);
      // (Every point the pointer passed through since the last event: a quick stroke keeps its
      // shape.)
      for (const one of ev.getCoalescedEvents?.() ?? [ev]) {
        const p = inStage(one);
        if (Math.hypot(p.x - last.x, p.y - last.y) < PENCIL_STEP) continue;
        last = { x: last.x + (p.x - last.x) * (1 - STREAMLINE), y: last.y + (p.y - last.y) * (1 - STREAMLINE) };
        s.pts.push(toWorld(cam(), last));
      }
      soon();
    };
    const finish = (keep: boolean, ev?: PointerEvent) => {
      ongoing = null;
      sheet?.removeEventListener("pointermove", move);
      sheet?.removeEventListener("pointerup", up);
      sheet?.removeEventListener("pointercancel", off);
      sheet?.removeEventListener("lostpointercapture", lost);
      stopEsc();
      if (!keep) {
        strokes = strokes.filter((x) => x !== s);
        return soon();
      }
      // (Its very end, where the pointer was let go: the steadying never leaves it short.)
      if (ev) {
        const p = toWorld(cam(), inStage(ev));
        const end = s.pts[s.pts.length - 1];
        if (Math.hypot(p.x - end.x, p.y - end.y) * cam().zoom >= PENCIL_STEP) s.pts.push(p);
      }
      soon();
      const file = drawnFile(frame);
      const raw = s.pts.flatMap((p) => {
        const q = toInk(frame, p);
        return [q.x, q.y];
      });
      const points = keptPoints(raw, SIMPLIFY_PX / s.zoom, file.w, file.h);
      // (Let go once it is drawn by its picture, or refused: the frame after.)
      const done = () => requestAnimationFrame(() => ((strokes = strokes.filter((x) => x !== s)), soon()));
      void wall.drawInk(board, row.id, { points, colour, size: inkSize(frame, s.zoom) }).then(done, done);
    };
    const up = (ev: PointerEvent) => ev.pointerId === id && finish(true, ev);
    const off = (ev: PointerEvent) => ev.pointerId === id && finish(false);
    // (The mouse taken away without a let go: what was drawn so far is kept.)
    const lost = (ev: PointerEvent) => ev.pointerId === id && finish(true);
    const stopEsc = escOff(() => finish(false));
    ongoing = (keep = false) => finish(keep);
    sheet?.addEventListener("pointermove", move);
    sheet?.addEventListener("pointerup", up);
    sheet?.addEventListener("pointercancel", off);
    sheet?.addEventListener("lostpointercapture", lost);
  }

  /** The eraser pressed: the strokes it passes over fade, and go as it is let go. */
  function erase(e: PointerEvent) {
    const id = e.pointerId;
    const hits = new Set<string>();
    let last = toWorld(cam(), inStage(e));
    const take = (a: Point, b: Point) => {
      const now = cam();
      const r = ERASER_PX / now.zoom;
      const box = stage.getBoundingClientRect();
      // (What is on top at each point it passes, as the page has it: never a stroke under a card.)
      const top = (p: Point) => {
        const q = toStage(now, p);
        return topAt(box.left + q.x, box.top + q.y);
      };
      let more = false;
      for (const x of erasedAlong(pictures(), (pic) => wall.inksOf(pic), a, b, r, rank, top)) {
        if (hits.has(x)) continue;
        hits.add(x);
        more = true;
      }
      if (more) erasing = new Set(hits);
    };
    const mark = (p: Point) => {
      trail.push({ ...p, at: performance.now() });
      soon();
    };
    take(last, last);
    mark(inStage(e));
    sheet?.setPointerCapture(id);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!(ev.buttons & 1)) return finish(true);
      const p = inStage(ev);
      const at = toWorld(cam(), p);
      take(last, at);
      last = at;
      mark(p);
    };
    const finish = (keep: boolean) => {
      ongoing = null;
      sheet?.removeEventListener("pointermove", move);
      sheet?.removeEventListener("pointerup", up);
      sheet?.removeEventListener("pointercancel", off);
      sheet?.removeEventListener("lostpointercapture", lost);
      stopEsc();
      const ids = [...hits];
      if (!keep || !ids.length) {
        erasing = new Set();
        return;
      }
      const done = () => (erasing = new Set());
      void wall.erase(ids).then((ok) => {
        done();
        if (ok) onErased?.(ids.length);
      }, done);
    };
    const up = (ev: PointerEvent) => ev.pointerId === id && finish(true);
    const off = (ev: PointerEvent) => ev.pointerId === id && finish(false);
    const lost = (ev: PointerEvent) => ev.pointerId === id && finish(true);
    const stopEsc = escOff(() => finish(false));
    ongoing = (keep = false) => finish(keep);
    sheet?.addEventListener("pointermove", move);
    sheet?.addEventListener("pointerup", up);
    sheet?.addEventListener("pointercancel", off);
    sheet?.addEventListener("lostpointercapture", lost);
  }

  // The cursor: what a press does there (looked at once a frame, as the press looks: a card over
  // a picture covers it).
  let hoverId = 0;
  let hoverAt: { x: number; y: number } | null = null;
  function hover(e: PointerEvent) {
    if (e.buttons) return;
    hoverAt = { x: e.clientX, y: e.clientY };
    if (!hoverId)
      hoverId = requestAnimationFrame(() => {
        hoverId = 0;
        if (!hoverAt) return;
        const row = topAt(hoverAt.x, hoverAt.y);
        const r = stage.getBoundingClientRect();
        over = !!row && onPicture(inkFrame(row), toWorld(cam(), { x: hoverAt.x - r.left, y: hoverAt.y - r.top }));
      });
  }
  $effect(() => () => cancelAnimationFrame(hoverId));

  /** The eraser's ring (its reach), as the cursor. */
  const RING = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><circle cx='11' cy='11' r='${ERASER_PX}' fill='rgba(255,255,255,0.35)' stroke='rgba(0,0,0,0.55)' stroke-width='1.25'/><circle cx='11' cy='11' r='${ERASER_PX + 1.2}' fill='none' stroke='rgba(255,255,255,0.8)' stroke-width='1'/></svg>`)}") 11 11, crosshair`;
  let cursor = $derived(!over ? "default" : wallUi.tool === "eraser" ? RING : "crosshair");
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the pencil is the pointer's; its keys are the Wall's: D, E, Esc) -->
<div
  class="ink-sheet"
  bind:this={sheet}
  bind:clientWidth={w}
  bind:clientHeight={h}
  style:cursor
  onpointerdown={down}
  onpointermove={hover}
  onpointerleave={() => (over = false)}
  oncontextmenu={(e) => (e.preventDefault(), e.stopPropagation())}
  ondblclick={(e) => e.stopPropagation()}
  aria-hidden="true"
></div>
<canvas class="ink-live" bind:this={canvas} width={Math.round(w * (window.devicePixelRatio || 1))} height={Math.round(h * (window.devicePixelRatio || 1))} aria-hidden="true"></canvas>

<style>
  /* Over the Wall's things, under its dock, its bars and its menus. */
  .ink-sheet,
  .ink-live {
    position: absolute;
    inset: 0;
    z-index: 12;
  }
  .ink-live {
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
