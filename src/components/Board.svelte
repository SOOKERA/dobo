<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The board: notes in columns (masonry from their saved order until a note is dragged, then the
  // columns as the user arranged them: lib/arrange.ts). A dragged note moves one slot at a time
  // within its column (or into the column under it); only that column's notes make room, the
  // others stay put. When the width changes the
  // number of columns, notes glide one after another to their new place with a slight tilt
  // (Reflow demo). Dragging a note: lift (peel, tilt, shadow), carry (sway), the others make
  // room, press (tiny squash) — Motion demo. Only transform and opacity are animated.
  import NoteCard from "./NoteCard.svelte";
  import Holder from "./style/Holder.svelte";
  import Icon from "./Icon.svelte";
  import { store, type ListNote } from "../lib/store.svelte";
  import { swatchOf } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import { SEE_THROUGH } from "../lib/wallView";
  import type { Item, Note, Space } from "../lib/types";
  import { arrange, moveTo, sameSeq, type Step } from "../lib/arrange";
  import { nextNoteSlot } from "../lib/lineNote";
  import { spotPlace } from "../lib/newNote";
  import { pushWidth } from "../lib/placeNav";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { onDestroy, tick, untrack } from "svelte";
  import { heldForLanguage, i18n, t } from "../lib/i18n.svelte";
  import { crumbIn, crumbOut, fadeQuick, MOVE_MS } from "../lib/motion";
  import { rightClick, takeMenu } from "../lib/rightclick.svelte";
  import { placeUi } from "../lib/placeUi.svelte";
  import { tree } from "../lib/tree.svelte";
  import { dropBoard, dropsThere } from "../lib/placeEdit";
  import { folderFor, intoFolder } from "../lib/noteDrop";
  import { noteTitle } from "../lib/names";
  import type { Point } from "../lib/contextmenu";
  import { topRoom } from "../lib/boardTop";
  import { sameEase, watchMoving, type Ease, type Moving } from "../lib/movingIn";
  import { holdHand, under } from "../lib/dragHand";
  import { START_WAIT, arriving, lastHeights, nextToMake } from "../lib/boardSlices";
  import { calmMoment } from "../lib/calm";
  import { AHEAD_ON, FAR_NEAR, FAR_ROLL, FAR_STEP, UNDER_STEP, farNotes, firstOf, paced, sameSet } from "../lib/boardFar";
  import { line, trackAt, type Track } from "../lib/glideAt";
  import { aimAgainAt, anchorShift, centredScroll, wholePx } from "../lib/boardAnchor";
  import { holdCorner } from "../lib/cornerAside.svelte";
  import { wallUi } from "../lib/wallUi.svelte";
  import { Owed, underView } from "../lib/underView.svelte";
  import { makingRoom } from "../lib/besideRoom";
  import { besideUi } from "../lib/beside.svelte";
  import { easeWidth } from "../lib/cardWidth";

  // (`ListNote`: what the board's list holds of a note, its card's own fields left out: `noteOf`.)
  let { notes, scroller }: { notes: readonly ListNote[]; scroller?: HTMLElement } = $props();

  const GAP = 18;
  // (One empty list for every note without lines: a new one each time would redraw them all.)
  const NO_LINES: Item[] = [];
  const MIN_COL = 248;
  // (Once pages exist, a px less: a board whose page waits at its edge has 20 px less for its notes, and
  // the docked panel at Wider (1120) keeps its four columns all the same.)
  let minCol = $derived(MIN_COL - (store.begun ? 1 : 0));
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let isDark = $derived(look.dark);

  /** The board's width, in its own units (under the note-size zoom). Measured by `watchWidth`,
   * unrounded; set ahead where the board knows it already (a note size change, the tree's push
   * ending), so the notes are laid out once, at their new width (smooth S3, S11). */
  let width = $state(0);
  /** The width owed to a board hidden under a view, taken in one round (the notes far below skip
   * it, as at any new width). */
  let nextWidth = 0;
  const owed = new Owed(() => {
    armFar();
    still();
    width = nextWidth;
  });
  $effect(() => () => owed.end());
  // (Replaced whole, once per round of measuring: one placing round for all the notes that
  // changed size together, not one per note.)
  let heights = $state.raw<Record<number, number>>({});
  let order = $state<number[]>([]);
  let menuFor = $state<number | null>(null);
  // (A note's menu open: the note sizes at the board's corner step aside, lib/cornerAside.)
  $effect(() => {
    if (menuFor != null) return holdCorner(boardEl);
  });
  /** Where its menu was right-clicked open (null: under its ⋯). */
  let menuAt = $state.raw<Point | null>(null);

  interface Drag {
    id: number;
    ox: number;
    oy: number;
    x: number;
    y: number;
    tilt: number;
  }
  let drag = $state<Drag | null>(null);
  /** The note carried off the board (over the tree, the header): its card hidden, a small paper
   * at the pointer instead (placeUi.chip). */
  let offId = $state<number | null>(null);
  /** A note dropped on a board: it stays where it was let go while it goes (then it's gone). */
  let away = $state.raw<{ id: number; x: number; y: number } | null>(null);
  // Changes only when a carry starts or ends (not on every pointer move).
  let dragId = $derived(drag?.id ?? null);

  // Keep the display order in step with the store, except while a note is being carried.
  // (Notes joining the board shown are told apart in the same step: `joinIn`.)
  $effect(() => {
    const ids = notes.map((n) => n.id);
    if (drag) return;
    untrack(() => joinIn(ids));
    order = ids;
  });

  let byId = $derived(new Map(notes.map((n) => [n.id, n])));
  /** A note as it is now. The board's list (`notes`) says which notes, in which order, wide or
   * not; it stays the same list through a fold, a paper, a colour, done last (store
   * `LIST_NOTE_KEYS`), so its objects may be older copies: what a card shows is read from the
   * note's own cell, which wakes only that card (last smoothness fix round, board M2). Every
   * note of the list has its cell: both are written in the same step (the store's notes setter).
   * (The list's copies hold no card fields at all, `ListNote`: breakage fix round, store L3.) */
  const noteOf = (id: number): Note | undefined => store.noteById(id);
  // Browsers report positions after the note-size zoom; the layout works before it.
  let z = $derived(store.zoom);
  // A note size change: the board's width in its own units changes with the zoom (the window's
  // width it fills stays). Taken at once, in the same update as the zoom, so the first layout
  // already has the new columns; the measuring only confirms it (`takeWidth`). Laid out at the
  // old width first, then again at the new one, a big board took two whole layouts (smooth S3).
  // (Nothing between the zoom and the board takes room across: the ratio is exact, to the whole
  // pixel the board's width is taken at, `wholePx`.)
  let zWas = untrack(() => store.zoom);
  $effect.pre(() => {
    const now = z;
    const was = zWas;
    zWas = now;
    untrack(() => {
      if (width > 0 && now > 0 && was !== now) {
        width = wholePx((width * was) / now);
        if (owed.on) nextWidth = wholePx((nextWidth * was) / now);
      }
      // (The notes far below the view skip it: armed in this same update, lib/boardFar.)
      if (was !== now) armFar();
    });
  });
  // While the tree pushes the board aside (or lets it back: store.boardHold, by how much its
  // width changes), the board is laid out at once at the width it is going to: its notes glide to
  // their places there with the board's own reflow while the board moves with the tree, and are
  // never squeezed and widened again on the way. (The Inbox strip narrows or widens with it.)
  let goingTo = $state<number | null>(null);
  $effect.pre(() => {
    const by = store.boardHold;
    untrack(() => {
      // (Turned round half-way, it starts again from the width the board has now; hidden under a
      // view, from the one it is owed: from the width it keeps, its columns were wrong for the
      // push's third of a second if the view closed meanwhile.)
      const to = pushWidth(owed.on ? nextWidth : width, by, z, minCol);
      if (to != null) {
        // (To the whole pixel, as the board's width is taken: arrived, it is the same.)
        goingTo = wholePx(to);
        widthAt = -Infinity;
        live = false;
        if (makingRoom.on) holdTop();
        else reflowUntil = performance.now() + 160;
      } else if (!by && goingTo != null) {
        // (Arrived: the width it went to is the one it has now, to a hair. Kept exactly, the notes
        // aren't laid out again for nothing; a board pushed past its least width takes its own.)
        if (Math.abs(width - goingTo) <= WIDTH_HAIR) width = goingTo;
        goingTo = null;
        widthAt = -Infinity;
        live = false;
      }
    });
  });
  /** The width the notes are laid out in. */
  let lw = $derived(goingTo ?? width);
  // The board's width as the browser lays it out (as ResizeObserver gives it: never a read of the
  // page), to the whole pixel, as `clientWidth` gave it before: under a note size the width is a
  // fraction, and the notes laid out at it unrounded wrapped some lines differently (Large, 1440:
  // a line on 2 rows instead of 3, the column 22 px shorter. Breakage fix round, board / looks
  // L6). Within a hair of the width the board already works with, kept: a width set ahead is
  // confirmed, not laid out again.
  const WIDTH_HAIR = 0.5;
  function takeWidth(w: number, atOnce = false) {
    const px = wholePx(w);
    if (px <= 0) return;
    // (Hidden under a view, it keeps the width it is laid out at and owes the new one:
    // lib/underView. Not while it is away under its Wall, which lays it out there itself.)
    if (!atOnce && width > 0 && Math.abs(px - width) > WIDTH_HAIR && underView.hidden && !boardEl?.closest(".board-place[data-away]")) {
      nextWidth = px;
      owed.add();
      return;
    }
    owed.drop();
    if (Math.abs(px - width) > WIDTH_HAIR) width = px;
  }
  /** Where it is in its scroll (`readSight`) is to be read again as the view goes... */
  let sightOwed = false;
  /** ...in the next frame's own delivery, the page laid out: watched anew. */
  let lookAgain = () => {};
  // (As the view starts to go, in the same update: the first frame that shows the board is right.)
  $effect.pre(() => {
    if (underView.hidden) return;
    untrack(() => {
      owed.pay();
      if (sightOwed) lookAgain();
    });
  });
  /** The notes take their places without gliding for a moment: the round itself, and the next ones
   * as they are measured at their new width. */
  let stillNow = false;
  function still() {
    const t0 = performance.now();
    let frames = 0;
    stillNow = true;
    const step = () => {
      if (++frames >= 3 && performance.now() - t0 >= 200) stillNow = false;
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function watchWidth(node: HTMLElement) {
    const ro = new ResizeObserver((entries) => {
      const e = entries[entries.length - 1];
      takeWidth(e.contentBoxSize?.[0]?.inlineSize ?? e.contentRect.width);
    });
    ro.observe(node);
    return { destroy: () => ro.disconnect() };
  }
  let cols = $derived(Math.max(1, Math.floor((lw + GAP) / (minCol + GAP))));
  let colW = $derived(lw > 0 ? (lw - GAP * (cols - 1)) / cols : 0);
  /** One column beside a page, a little wider than the notes were before it came out: their heads stay as they
   * were, so nothing in them moves as they widen, nor as they go back (the panel at Wide). */
  let asNarrow = $derived(colW <= 360 && besideUi.room - lw * z > 340);

  // The board keeps the columns it shows once a note has been dragged (see arrange.ts); while
  // carrying, `working` holds the arrangement being tried.
  let working = $state<Step[] | null>(null);
  let savedKey = $derived(`${store.stepsView}:${cols}`);
  let saved = $derived(store.boardSteps(savedKey));

  // Without saved columns the board is packed from the notes' order (masonry). Once a note
  // changes height (folds, gets a line), the columns as shown are held for the session, so only
  // that note's column moves: re-packing would send notes all over the board for one fold. A
  // new column count, a note made wide or a new order packs again; a new note added at the end
  // (made from a carried line, say) just goes where a new note goes, the others staying put.
  const sigOf = (ids: number[]) => `${savedKey}|${ids.join(",")}|${ids.map((id) => (byId.get(id)?.wide ? id : "")).join(",")}`;
  let holdSig = $derived(sigOf(order));
  let hold = $state<{ sig: string; n: number; seq: Step[] } | null>(null);
  let held = $derived.by(() => {
    if (!hold) return null;
    if (hold.sig === holdSig) return hold.seq;
    const n = hold.n;
    if (order.length > n && order.slice(n).every((id) => byId.has(id) && !byId.get(id)?.wide) && sigOf(order.slice(0, n)) === hold.sig) return hold.seq;
    return null;
  });

  let placing = $derived({
    ids: order.filter((id) => byId.has(id)),
    wide: (id: number) => !!byId.get(id)?.wide,
    // (A note not measured yet, or not made yet on a big board: guessed from its last height.)
    height: (id: number) => heights[id] ?? lastHeights.get(id) ?? 140,
    cols,
    colW,
    gap: GAP,
    saved: working ?? saved ?? held,
  });
  let layout = $derived.by(() => {
    const a = arrange(placing);
    return { pos: a.pos, seq: a.seq, height: a.height, cols, width: lw };
  });

  // ---- "+ New note", while a line is carried ----
  // A dashed card waits where a new note would go (lib/lineNote.ts): a line dropped on it (or on
  // the board's empty space) becomes a new note there, which grows in as the card fades.
  const NEW_H = 92;
  /** Room kept under it, so the board can scroll it clear of the note sizes at the bottom. */
  const NEW_ROOM = 64;
  let newSpot = $derived(itemDrag.item && width > 0 && !drag ? nextNoteSlot(placing, NEW_H) : null);
  // (Lit only for a drop on it: on the board's empty space, the note goes where it is dropped.)
  let newHere = $derived(itemDrag.target?.kind === "new" && !itemDrag.target.spot);
  // Where the card was as the line was dropped on it (or on empty space): the new note grows in
  // from there to its place, which can be a little higher (the line left a note above it).
  let lastSpot: { x: number; y: number } | null = null;
  let bornAt: { x: number; y: number; at: number } | null = null;
  $effect(() => {
    if (newSpot) lastSpot = newHere ? { x: newSpot.x, y: newSpot.y } : null;
    else if (lastSpot) {
      bornAt = { ...lastSpot, at: performance.now() };
      lastSpot = null;
    }
  });

  // ---- "New note" from the board's right-click menu ----
  // The new note goes in the column clicked, under the note above the spot (lib/newNote.ts):
  // it grows in where it was clicked, then glides up its column to its place as the notes below
  // make room.
  /** How far above the pointer the new card's top grows in (the pointer on its title). */
  const BORN_LIFT = 18;
  let spotBorn: { id: number; x: number; y: number; at: number } | null = null;
  /** What is left of its slide in, with its place (opened a moment ago) or from under the Calendar:
   * the notes going back to it from its Wall go to where it ends. (Read in the middle of it, they
   * landed 32 px aside, then jumped: 1.5.3 audit A-L3.) */
  function slideLeft(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const el of [boardEl?.closest(".place"), boardEl?.closest(".board-place")]) {
      const at = el ? getComputedStyle(el).transform : "none";
      if (at === "none") continue;
      const m = new DOMMatrixReadOnly(at);
      (x += m.m41), (y += m.m42);
    }
    // (Both are under the note size's own zoom.)
    return { x: x * z, y: y * z };
  }
  $effect(() => {
    const hands: NonNullable<typeof store.board> = {
      point: (p) => {
        if (!boardEl || width <= 0) return null;
        const b = boardEl.getBoundingClientRect();
        return { x: Math.max(0, (p.x - b.left) / z), y: Math.max(0, (p.y - b.top) / z) };
      },
      around: (at) => {
        const s = spotPlace(layout.seq, layout.pos, -1, at, cols, colW, GAP);
        return { above: s.above, below: s.below };
      },
      place: (id, at) => {
        if (width <= 0) return;
        const s = spotPlace(layout.seq, layout.pos, id, at, cols, colW, GAP);
        spotBorn = { id, x: s.clicked * (colW + GAP), y: Math.max(0, at.y - BORN_LIFT), at: performance.now() };
        return store.saveBoardSteps(store.stepsView, cols, s.seq);
      },
      // (Read only: the glide to and from the Wall reads where the notes are, on the page, where
      // a gliding one is now, and the note size. Never while the board is away: it has no room.)
      spots: () => {
        if (!boardEl?.isConnected || width <= 0 || boardEl.closest(".board-place[data-away], .place[data-leaving]")) return null;
        const b = boardEl.getBoundingClientRect();
        return { origin: { x: b.left, y: b.top }, z, pos: layout.pos, at: (id: number) => glidingAt(id) ?? seen.get(id) ?? null, slide: slideLeft() };
      },
      owes: () => owed.on,
      settle: async () => {
        if (!boardEl?.isConnected || boardEl.closest(".board-place[data-away], [data-leaving]")) return;
        // (Its own glides, a resize's just before, go: the notes are where they were going.)
        for (const id of slots.keys()) stopSlot(id, true);
        for (let k = 0; k < 4; k++) {
          takeWidth(parseFloat(getComputedStyle(boardEl).width), true);
          await tick();
          if (gone || !boardEl?.isConnected || !measureAll()) return;
          await tick();
        }
      },
      // (Coming back from under its Wall: armed as for a change of the whole board, so the notes
      // below the view (from a quarter of a screen, `AHEAD_ON`) keep their boxes and skip the frame
      // it shows again in (a board of 300 notes came back in one frame of 280 ms at a slow CPU),
      // then come back one per calm moment, nearest first. Made
      // under its Wall, it was never in sight: the view's top and the window's height stand in
      // (more is drawn, never less). W4.)
      farAhead: () => {
        if (!sight) sight = { top: 0, height: window.innerHeight, off: 0 };
        farAheadOn = AHEAD_ON;
        armFar();
      },
      underPage: (on) => void underPage(on),
      // (Its width changes out of sight, under a page about to go: the notes are there, never on their way.)
      still: () => still(),
    };
    // (Made under its Wall (a board opened on its Wall side): its hands wait aside for the way back
    // to the columns; the Wall's stay on the page's.)
    if (untrack(() => wallUi.on)) wallUi.columns = hands;
    else store.board = hands;
    wallUi.boards.push(hands);
    // (Between two places, the board leaving is let go after the new one is in: only its own. Left
    // and come back to at once, a board still sliding out is kept, not made again: the hands are
    // its again once the one between has gone, never nobody's. 1.5.3 audit A-M1.)
    return () => {
      wallUi.boards.splice(wallUi.boards.indexOf(hands), 1);
      const back = wallUi.boards.at(-1) ?? null;
      if (store.board === hands) store.board = back;
      if (wallUi.columns === hands) wallUi.columns = back;
    };
  });
  /** A new note growing in: left to finish while its place stays the same (its own first
   * measuring, or the notes below making room, would otherwise cut it short with a plain glide). */
  let birth: { id: number; x: number; y: number; anim: Animation } | null = null;

  // A note made wide or normal: the others move with the graceful reflow, not a plain glide.
  // (Only a note that was there and changed: one coming or going has its own way in and out, and
  // the others make room for it with the plain glide.)
  let wideOf = $derived(new Map(notes.map((n) => [n.id, n.wide])));
  let prevWide: Map<number, boolean> | null = null;
  $effect.pre(() => {
    const was = prevWide;
    if (was && [...wideOf].some(([id, on]) => was.has(id) && was.get(id) !== on)) reflowUntil = performance.now() + 500;
    prevWide = wideOf;
  });

  // ---- Widening a note by its edge grip ----
  let widen = $state<{ id: number; w: number; want: boolean } | null>(null);
  // A note carried or widened: no right-click menu opens meanwhile (App).
  let carrying = $derived(dragId != null || widen != null);
  $effect(() => {
    rightClick.carrying = carrying;
  });
  // A note's menu asked for by a right-click, Shift+F10 or the Menu key (App): it opens, at the
  // pointer or under its ⋯. (Not while the board is away under its Wall: the Wall's card takes it.)
  $effect(() => {
    if (rightClick.ask?.kind !== "note") return;
    const id = rightClick.ask.id;
    untrack(() => {
      if (!byId.has(id) || carrying || boardEl?.closest(".board-place[data-away]")) return;
      const got = takeMenu("note", id);
      if (!got) return;
      menuAt = got.at;
      menuFor = id;
    });
  });
  function grip(e: PointerEvent, id: number) {
    if (e.button !== 0 || cols < 2) return;
    e.preventDefault();
    e.stopPropagation();
    const note = noteOf(id);
    const p = layout.pos.get(id);
    if (!note || !p) return;
    const sx = e.clientX;
    const base = p.w;
    // (The hand on one layer of its own, never on the page: lib/dragHand.)
    let letHandGo: (() => void) | null = null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / z;
      const w = Math.max(colW * 0.8, Math.min(colW * 2 + GAP, base + dx));
      const want = note.wide ? w > colW * 1.6 : w > colW * 1.35;
      widen = { id, w, want };
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      letHandGo?.();
      letHandGo = null;
    };
    // The system took the pointer: the width stays as it was, as with Esc.
    const cancel = () => {
      stop();
      widen = null;
    };
    const up = () => {
      stop();
      const w = widen;
      widen = null;
      if (w && w.want !== note.wide) store.setWide(note, w.want);
    };
    // Esc: the width stays as it was (the ghost fades).
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      stop();
      widen = null;
    };
    letHandGo = holdHand("ew-resize");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }

  // ---- Measuring each note ----
  // A note whose content eases its height (folding, a line folding in or out) changes size every
  // frame; placing the whole board again each frame (columns re-packed, every note touched) made
  // big boards stutter. Instead the note is taken at the height it is going to (its running
  // animations looked at at their end, once), so the others glide there once, in step with it.
  const easing = new Map<number, Ease>();
  // The next placing round glides in step with an easing note: its length and how far it is.
  let inStep: { total: number; at: number; start: number | null } | null = null;
  // The app's fold ease (cubicOut, as the notes' own transitions use it), for WAAPI.
  const FOLD_EASE = `linear(${Array.from({ length: 25 }, (_, i) => (1 - Math.pow(1 - i / 24, 3)).toFixed(4)).join(", ")})`;
  /** What is moving in each measured note (lib/movingIn): a size change asks only those
   * elements for their animations, never the whole page (`document.getAnimations()` brought every
   * style of the page up to date first, on every size change of a note: app audit speed M3). */
  const movingIn = new WeakMap<Element, Moving>();
  /** The height once the running animations are over, and the longest one's length and time. */
  function settled(node: HTMLElement, anims: Animation[]): { h: number; total: number; at: number; start: number | null } {
    const was = anims.map((a) => a.currentTime);
    let total = 0;
    let at = 0;
    let start: number | null = null;
    for (const a of anims) {
      const end = Number(a.effect!.getComputedTiming().endTime);
      if (end > total) {
        total = end;
        at = Number(a.currentTime ?? 0);
        start = a.startTime == null || a.playbackRate !== 1 ? null : Number(a.startTime);
      }
      a.currentTime = Math.max(0, end - 0.01);
    }
    const h = node.offsetHeight;
    anims.forEach((a, i) => (a.currentTime = was[i]));
    return { h, total, at, start };
  }
  /** A note's height is about to change: keep the columns as shown (see `hold`). */
  function holdColumns() {
    // (Not while the fonts are still coming in: those first heights aren't the notes' own, and
    // the packing they'd give would be held for the whole session. Nor while a big note's lines
    // are still coming (`slicing`): its height is part guess; held then, the start-up's board
    // kept a column packed from that guess all session (Home under Planning at 1440, its room
    // under Lindwick left empty after a fold). Last fix round, board H1.)
    if (saved || working || held || slicing.size || document.fonts?.status === "loading" || !order.every((i) => heights[i] != null)) return;
    hold = { sig: holdSig, n: order.length, seq: layout.seq };
  }
  // One observer for all the notes: the notes that change size in the same frame (a new width,
  // the note size, the language, the fonts coming in) are taken together, in one round.
  const measuredId = new WeakMap<Element, number>();
  const sizes = new ResizeObserver((entries) => {
    // (Not while its place is leaving (a board opened in its place): its notes far below are
    // skipped then, their boxes 0 px (the `[data-leaving]` rule below), no longer their sizes.
    // Kept, those 0s guessed every far note at nothing for the next board made for that place
    // (Back): its first round made them all at once. Pre-release fix round, board M1.)
    if (boardEl?.closest("[data-leaving]")) return;
    let next: Record<number, number> | null = null;
    const now = () => next ?? heights;
    const set = (id: number, h: number) => {
      next ??= { ...heights };
      next[id] = h;
      if (!slicing.has(id)) lastHeights.set(id, h);
    };
    // (Only notes measured once before can be easing: the first measure just takes the size.)
    for (const entry of entries) {
      const node = entry.target as HTMLElement;
      const id = measuredId.get(node);
      if (id == null || !node.isConnected) continue;
      const own = now()[id] == null || reduce.matches ? undefined : movingIn.get(node)?.running();
      if (own?.length) {
        // Still the same easing: its end is already known. (All of it: one of its moves over may
        // uncover what it was holding, a list of steps clipped as it unfolds with more lines coming
        // in it. Taken as known then, the note kept the clipped height for good, under its neighbour.)
        // (And at the same width, drawn or skipped as it was (`far`): the edge's grip fading in as a
        // board of one column gets more, a note below the view is drawn again meanwhile, and grows
        // from the height it had in one column to its own. Taken as known, it kept the old one.)
        const ease: Ease = { anims: new Set(own), w: Math.round(entry.borderBoxSize?.[0]?.inlineSize ?? node.offsetWidth), far: far.has(id) };
        if (sameEase(easing.get(id), ease)) continue;
        const { h, total, at, start } = settled(node, own);
        easing.set(id, ease);
        if (now()[id] !== h) {
          if (!inStep || total - at > inStep.total - inStep.at) inStep = { total, at, start };
          holdColumns();
          set(id, h);
        }
        continue;
      }
      easing.delete(id);
      // (The size the observer gives, rounded as offsetHeight is, in the same unzoomed px: a read
      // here worked the board's styles out again inside the delivery, on a note size change. With
      // the snapshot taking still notes from `placed`, nothing reads the page in that round now.)
      const box = entry.borderBoxSize?.[0]?.blockSize;
      const h = box != null ? Math.round(box) : node.offsetHeight;
      if (now()[id] === h) continue;
      if (now()[id] != null) holdColumns();
      set(id, h);
    }
    if (next) heights = next;
  });
  /** The notes whose lines are still coming a few a frame (NoteCard, lib/noteSlices): their box
   * holds a guess for those lines, so they are never left undrawn (`far`) and their height is
   * never kept as their own (`lastHeights`) until they are whole (last fix round, board H1). */
  let slicing = $state.raw(new Set<number>());
  function sliced(id: number, on: boolean) {
    if (slicing.has(id) === on) return;
    const next = new Set(slicing);
    if (on) next.add(id);
    else next.delete(id);
    slicing = next;
  }
  /** Each note's measured box (its slot's content), for the first look at a board made in slices. */
  const measureEls = new Map<number, HTMLElement>();
  function measure(node: HTMLElement, id: number) {
    measuredId.set(node, id);
    measureEls.set(id, node);
    const moving = watchMoving(node);
    movingIn.set(node, moving);
    sizes.observe(node);
    return {
      destroy: () => {
        moving.stop();
        sizes.unobserve(node);
        measuredId.delete(node);
        if (measureEls.get(id) === node) measureEls.delete(id);
        movingIn.delete(node);
        easing.delete(id);
      },
    };
  }
  $effect(() => () => sizes.disconnect());

  // ---- A big board made a few notes at a time (app audit speed M4 b) ----
  // Moving to a board (or back to the main one) made all of its notes at once, then laid them all
  // out: ~450 ms in one frame on a big board at a slow CPU. Now the notes in sight are made first,
  // measured and placed in the same task (the first frame shows them whole, where they belong),
  // and the others come a few per frame, from the top down. A note is made only with every note
  // its place depends on (lib/boardSlices.ts), so none shown ever moves as the others come in.
  // The start-up's board too: the window's slide-in waits only for the notes in sight, the
  // others come once it is in (smoothness S20). (One made under the Calendar, out of sight, is
  // made whole: nothing to show first.)
  let whole = $state(false);
  /** The notes made so far (until the board is whole). */
  let made = $state.raw(new Set<number>());
  /** What making a note costs, roughly (its lines). */
  const costOf = (id: number) => 2 + (store.itemsByNote.get(id)?.length ?? 0);
  /** Time to make one unit of `costOf` (ms, learnt as the slices go; a slow computer to start). */
  let msPerLine = 0.6;
  /** How much a slice makes after the notes in sight (ms of making, a frame's share). */
  const SLICE_MS = 8;
  /** How far down the board must be made now (its units): the part in sight, and a note jumped
   * to (search, the Calendar's "Show on its board") with every note above it. */
  function sightEnd(): number {
    if (!boardEl) return 0;
    const b = boardEl.getBoundingClientRect();
    const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
    let end = (bottom - b.top) / z + 24;
    const g = store.glow;
    if (g && Date.now() - g.at < 3000) {
      const p = layout.pos.get(g.id);
      if (p) end = Math.max(end, p.y + 1);
    }
    return end;
  }
  /** Wide notes are placed by the masonry (not all from saved columns): see lib/boardSlices. */
  function loose(): boolean {
    if (cols < 2) return false;
    const fixed = new Set((placing.saved ?? []).map((s) => s.id));
    return order.some((id) => byId.get(id)?.wide && !fixed.has(id));
  }
  /** The notes on the board before this making started (notes joining a board shown, below). */
  let there: Set<number> | null = null;
  function ask(end: number, budget: number) {
    return nextToMake({ layout, made, end, budget, cost: costOf, loose: loose(), settled: there ?? undefined });
  }
  /** Makes these notes (the next flush), and learns what it cost. */
  async function makeNow(ids: number[]) {
    const t0 = performance.now();
    made = new Set([...made, ...ids]);
    await tick();
    const lines = ids.reduce((n, id) => n + costOf(id), 0);
    if (lines > 0) msPerLine = msPerLine * 0.5 + ((performance.now() - t0) / lines) * 0.5;
  }
  /** Measures the notes just made at once (laid out now, as the frame would), not a frame later. */
  function measureNow(ids: number[]) {
    let next: Record<number, number> | null = null;
    for (const id of ids) {
      const node = measureEls.get(id);
      if (!node?.isConnected) continue;
      const h = node.offsetHeight;
      if (heights[id] === h) continue;
      next ??= { ...heights };
      next[id] = h;
      if (!slicing.has(id)) lastHeights.set(id, h);
    }
    if (next) heights = next;
  }
  /** Every note made, measured now (at the height it is easing to, if it is): whether one had
   * changed. The columns hold as for any note changing height. */
  function measureAll(): boolean {
    let next: Record<number, number> | null = null;
    for (const [id, node] of measureEls) {
      if (!node.isConnected) continue;
      const own = reduce.matches ? undefined : movingIn.get(node)?.running();
      const h = own?.length ? settled(node, own).h : node.offsetHeight;
      if (heights[id] === h) continue;
      if (heights[id] != null) holdColumns();
      next ??= { ...heights };
      next[id] = h;
      if (!slicing.has(id)) lastHeights.set(id, h);
    }
    if (next) heights = next;
    return !!next;
  }
  let sliceFrame = 0;
  let gone = false;
  let inSight = false;
  function finish() {
    whole = true;
    made = new Set();
    there = null;
  }
  /** The notes in sight made, measured and placed before the next frame shows them; then the
   * others a few per frame. */
  async function sliceIn(join = false) {
    if (inSight) return;
    inSight = true;
    await tick();
    inSight = false;
    if (gone || !boardEl) return;
    if (boardEl.closest(".board-place[data-away]")) return finish();
    // (Its width now, not a frame later: the notes are made at their own width, to the whole pixel
    // as the measuring takes it. Notes joining the board shown: its width is known.)
    if (!join || width <= 0) takeWidth(parseFloat(getComputedStyle(boardEl).width), true);
    for (let k = 0; k < 60; k++) {
      const ids = ask(sightEnd(), 0);
      if (!ids.length) break;
      await makeNow(ids);
      if (gone) return;
      measureNow(ids);
    }
    // (The start-up's window comes in now: the notes in sight are made, measured and placed. The
    // others wait for its slide in to have played.)
    const startUp = !store.boardSettled;
    store.markBoardSettled();
    cancelAnimationFrame(sliceFrame);
    afterArrival(slice, join, startUp);
  }
  /** The rest waits for the place's arrival (its slide and fade in, App's `placeIn`) to have
   * played: a big note made during it (100 ms and more at a slow CPU) held the slide's start, and
   * the board came in already faded most of the way. A turn of the wheel over the board goes on at
   * once (the notes below are wanted); MOVE_MS at most. (App audit fixes, board-places L7.) */
  let stopWaiting = () => {};
  /** Notes joining the board shown: the rest waits for the notes there to have glided to their
   * new places (a plain glide's length, and a little), a big note made meanwhile held their frames. */
  const JOIN_WAIT = 340;
  function afterArrival(go: () => void, join = false, startUp = false) {
    const place = boardEl?.closest<HTMLElement>(".place");
    const wait = reduce.matches ? (place && arriving(place) ? MOVE_MS : 0) : startUp ? START_WAIT : join ? JOIN_WAIT : place && arriving(place) ? MOVE_MS : 0;
    if (!wait) return go();
    const done = () => {
      stopWaiting();
      if (!gone) go();
    };
    const cap = setTimeout(done, wait);
    if (!join && !startUp) place?.addEventListener("introend", done);
    scroller?.addEventListener("wheel", done, { passive: true });
    stopWaiting = () => {
      clearTimeout(cap);
      place?.removeEventListener("introend", done);
      scroller?.removeEventListener("wheel", done);
      stopWaiting = () => {};
    };
  }
  $effect(() => {
    if (!untrack(() => whole)) void untrack(sliceIn);
    return () => {
      gone = true;
      cancelAnimationFrame(sliceFrame);
      stopWaiting();
    };
  });
  // Notes joining the board shown (All from Personal, a space's notes coming in on the same
  // board): made the same way, those in sight at once, the others a few per frame. The notes
  // already there stay as they are (`there`): a joining note below the view, made later at its
  // real height, moves only notes further down (lib/boardSlices; smoothness S7 b). (One note
  // added, a new note, comes in its own way.)
  // (Told apart as the order is set, in the same step: told apart a step later, the joining
  // notes were made whole first, then taken away and made again.)
  function joinIn(ids: number[]) {
    const was = new Set(order);
    if (!was.size || !whole || gone || !boardEl) return;
    const stay = ids.filter((id) => was.has(id));
    if (ids.length - stay.length < 2) return;
    // (Notes put back from the archive settle in where they are, the first one brought into
    // sight: made at once.)
    if (store.arriving.some((id) => !was.has(id))) return;
    there = new Set(stay);
    made = new Set(stay);
    whole = false;
    void sliceIn(true);
  }
  /** The next few notes, from the top down (all in sight first, should the board have scrolled). */
  function slice() {
    sliceFrame = requestAnimationFrame(async () => {
      if (gone || whole) return;
      const ids = ask(sightEnd(), Math.max(1, SLICE_MS / msPerLine));
      if (!ids.length) return finish();
      await makeNow(ids);
      if (!gone) slice();
    });
  }

  /** A new note gliding up its column to its place (`y`, on the board) over `ms`: when that place
   * is above the board's part in sight (a short column, the board scrolled down), the board
   * scrolls with it, so its title, which has the keyboard, stays in sight. Grown in place near the
   * board's foot, the board scrolls it up clear of the note sizes' corner (its "+ Add" too, where
   * the keyboard goes once it is named. App audit board M4). */
  function keepInSight(id: number, y: number, ms: number) {
    if (!scroller || !boardEl) return;
    const s = scroller.getBoundingClientRect();
    const top = boardEl.getBoundingClientRect().top + y * z;
    const bottom = top + (heights[id] ?? NEW_H) * z;
    const room = 12;
    // (Clear of the fade under a top that stays; at the foot, of the note sizes' corner.)
    const up = topRoom(scroller, room);
    const foot = NEW_ROOM;
    let dy = 0;
    if (top < s.top + up) dy = top - (s.top + up);
    else if (bottom > s.bottom - foot && top > s.top + up) dy = Math.min(bottom - (s.bottom - foot), top - (s.top + up));
    if (Math.abs(dy) < 1) return;
    const from = scroller.scrollTop;
    const el = scroller;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      el.scrollTop = from + dy * (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---- FLIP: animate from where each note is seen now to its new place ----
  const slots = new Map<number, HTMLElement>();
  function slot(node: HTMLElement, id: number) {
    slots.set(id, node);
    untrack(() => markFar(id, node));
    // A note just added waits unseen until it settles in (the next placing round, at once).
    if ((comingIn.has(id) || store.arriving.includes(id)) && !reduce.matches) {
      node.style.opacity = "0";
      // (Shown anyway after a while, should no placing round come; never one put back from the
      // archive, waiting unseen under the Archive page until the board shows again.)
      setTimeout(() => {
        if (node.style.opacity === "0" && !store.arriving.includes(id)) node.style.opacity = "";
      }, 600);
    }
    return { destroy: () => (slots.delete(id), slotAnims.delete(id)) };
  }
  // The animations this board started on each note's slot (the only ones a slot ever has), kept
  // here so stopping them needs no look at the page: asking an element for its animations right
  // after another one was started makes the browser restyle the page, once per note.
  const slotAnims = new Map<number, Set<Animation>>();
  /** The places a glide goes through (its keyframes' translations, at their offsets): where it
   * is now is worked out from its eased progress, never read from the page (smoothness S7 a). */
  const tracks = new WeakMap<Animation, Track>();
  function play(id: number, el: HTMLElement, frames: Keyframe[], opts: KeyframeAnimationOptions, track?: Track): Animation {
    const a = el.animate(frames, opts);
    if (track) tracks.set(a, track);
    let set = slotAnims.get(id);
    if (!set) slotAnims.set(id, (set = new Set()));
    set.add(a);
    const done = () => slotAnims.get(id)?.delete(a);
    // (One that holds its end, a note faded away, stays known until it is let go.)
    if (opts.fill !== "forwards" && opts.fill !== "both") a.addEventListener("finish", done);
    a.addEventListener("cancel", done);
    return a;
  }
  /** Where a gliding note is now (the board's units), from its glide's progress: null when its
   * latest animation is not one of those, or not under way (then it is looked at on the page). */
  function glidingAt(id: number): { x: number; y: number } | null {
    let last: Animation | undefined;
    for (const a of slotAnims.get(id) ?? []) last = a;
    const track = last && tracks.get(last);
    const p = track ? last!.effect?.getComputedTiming().progress : null;
    return p == null || !track ? null : trackAt(track, p);
  }
  /** The glide a slot is on (under way, or waiting its turn), if it is one of this board's. */
  function glideOf(id: number): { anim: Animation; track: Track; waiting: boolean } | null {
    let last: Animation | undefined;
    for (const a of slotAnims.get(id) ?? []) last = a;
    const track = last && tracks.get(last);
    if (!last || !track || last.playState !== "running") return null;
    const delay = Number(last.effect?.getTiming().delay ?? 0);
    return { anim: last, track, waiting: delay > 0 && Number(last.currentTime ?? 0) < delay };
  }
  /** A glide given another place to go to in place: its keyframes changed, never cancelled and
   * started again (a placing round each frame, a note growing a few lines a frame, cancelled and
   * started every glide: a new one waits a frame for the compositor, and in that frame the note
   * showed at its new place, under the eye. Last fix round, board M1). `restart`: it leaves from
   * where it is now, its whole length (else it keeps its time: still waiting its turn). */
  function regoal(id: number, g: { anim: Animation; track: Track }, frames: Keyframe[], timing: OptionalEffectTiming, track: Track, restart: boolean) {
    const eff = g.anim.effect as KeyframeEffect | null;
    if (!eff) return;
    for (const a of [...(slotAnims.get(id) ?? [])]) if (a !== g.anim && a.effect?.getTiming().fill !== "forwards") a.cancel();
    eff.setKeyframes(frames);
    const t: OptionalEffectTiming = {};
    for (const [k, v] of Object.entries(timing)) if (v !== undefined) (t as Record<string, unknown>)[k] = v;
    eff.updateTiming(t);
    if (restart) g.anim.currentTime = 0;
    tracks.set(g.anim, track);
  }
  /** A slot still moving: one of its animations not over yet. (A glide just over is still in
   * its set until its `finish` event comes; it is where it was put, the place it glided to:
   * looked at on the page, it laid out the whole change, 70 ms at a slow CPU after a drop.) */
  function moving(id: number): boolean {
    for (const a of slotAnims.get(id) ?? []) if (a.playState !== "finished" || a.effect?.getTiming().fill === "forwards") return true;
    return false;
  }
  /** Stops a slot's animations (`moves` only: not a note fading away where it is). */
  function stopSlot(id: number, moves = false) {
    const set = slotAnims.get(id);
    if (!set?.size) return;
    for (const a of [...set]) if (!moves || a.effect?.getTiming().fill !== "forwards") a.cancel();
  }
  // The board's own height easing down with a folding note.
  let boardAnim: Animation | null = null;

  let boardEl: HTMLDivElement;
  let seen = new Map<number, { x: number; y: number }>();
  let prevCols = 0;
  let prevWidth = 0;
  let prevHeight = 0;
  let first = true;
  /** The notes on the board at the last placing round (a note new since then is one just added). */
  let prevIds = new Set<number>();
  /** Notes just added, to settle in once their card is on the page. */
  const comingIn = new Set<number>();
  let justDropped: number | null = null;
  // After the columns change, the notes are measured again at their new width (same frame):
  // that second pass must keep the reflow style instead of replacing it with a plain glide.
  let reflowUntil = 0;
  // The width changing continuously (the panel's edge dragged, the window resized): the notes
  // take their places as it goes, and the reflow glide is kept for a change of width on its own.
  const LIVE_GAP = 150;
  let widthAt = -Infinity;
  let live = false;

  /** Where the last placing round put each note (the board's own units, as `seen`). */
  let placed = new Map<number, { x: number; y: number; h: number }>();
  /** The note carried at the last placing round (its card is where the pointer took it). */
  let carriedWas: number | null = null;
  /** Where the carried card was last placed as it was put down (the board's units). */
  let carryEnd: { id: number; x: number; y: number } | null = null;
  /** The scroll the next placing round takes (the board's units: `anchorShift`). */
  let shiftBy = 0;
  /** The note seen at the board's top as it makes room for the page beside it (lib/besideRoom): it stays
   * where it is seen, whichever column it goes to, the scroll taking what its place moves by. */
  let topHeld: { id: number; until: number } | null = null;
  /** The card whose page comes or goes, over the others meanwhile: none passes over it. */
  let above: HTMLElement | null = null;
  let aboveOver: ReturnType<typeof setTimeout> | undefined;
  function overOthers(id: number | null) {
    clearTimeout(aboveOver);
    above?.style.removeProperty("z-index");
    above = id == null ? null : (slots.get(id) ?? null);
    if (!above) return;
    above.style.zIndex = "3";
    aboveOver = setTimeout(() => overOthers(null), Math.max(0, makingRoom.until - performance.now()) + 150);
  }
  $effect(() => () => clearTimeout(aboveOver));
  function holdTop() {
    topHeld = null;
    overOthers(makingRoom.card);
    if (!sight) return;
    const top = (sight.top - sight.off) / z;
    const bottom = top + sight.height / z;
    // (The card whose page comes or goes, in sight: that one.)
    const card = makingRoom.card;
    const own = card == null ? undefined : placed.get(card);
    if (own && own.y + own.h > top && own.y < bottom) return void (topHeld = { id: card!, until: makingRoom.until });
    if (sight.top <= 1) return;
    let best: { id: number; x: number; y: number } | null = null;
    // (Where they are, not where the new width will put them: `layout` already has that.)
    for (const [id, p] of placed) {
      if (p.y + p.h * 0.5 < top || p.y > bottom) continue;
      if (!best || p.y < best.y - 1 || (Math.abs(p.y - best.y) <= 1 && p.x < best.x)) best = { id, x: p.x, y: p.y };
    }
    if (best) topHeld = { id: best.id, until: makingRoom.until };
  }
  /** The next placing round only gives undrawn notes their real heights (`farNow`, `drawnAt`). */
  let guessRound = false;
  /** The scroll the next placing round takes with the notes still gliding (the board's units). */
  let holdBy = 0;
  /** From where (px): the scroll may have been cut short already, the board less tall than it was. */
  let holdFrom: number | null = null;
  /** Where the last such round put the scroll (px), and the view it was worked out from: a second round of the
   * same moment (a note measured at its new width) comes before the scroll's own event. */
  let heldPut: { top: number; saw: unknown } | null = null;
  /** What is kept free under the last note (the board's units). */
  const FOOT_ROOM = 80;
  /** Where the placing round before put each note. */
  let placedWas = new Map<number, { x: number; y: number; h: number }>();
  /** ...and how wide. */
  let wideWas = new Map<number, number>();
  $effect.pre(() => {
    const l = layout;
    const carried = dragId;
    const wasCarried = carriedWas;
    carriedWas = carried;
    if (!boardEl) return;
    // (Waiting under the Calendar, nothing is seen moving: where the notes were last put stands
    // for where they are, without a look at the page, which would lay the hidden board out.)
    if (boardEl.closest(".board-place[data-away]")) {
      seen = new Map(placed);
      placedWas = placed;
      placed = l.pos;
      return;
    }
    const was = placed;
    placed = l.pos;
    placedWas = was;
    const wide = wideWas;
    wideWas = new Map([...l.pos].map(([id, p]) => [id, p.w]));
    // (Before the board has ever been measured whole, nothing glides: no look at where its notes
    // are, which laid a big board out in the middle of its making. App audit speed M4 (a).)
    if (first) {
      seen = new Map();
      return;
    }
    // A note that isn't moving is where the last placing round put it: only the ones gliding (or
    // carried, or going) are looked at on the page. Looking at every note laid the whole board out
    // again in the middle of a change (a note size: twice, with the notes' measuring; ~90 ms on a
    // big board at a slow CPU. App audit fix round, note size).
    const going = untrack(() => away?.id);
    const unseenRound = stillNow || untrack(() => underView.hidden);
    let b: DOMRect | null = null;
    const snap = new Map<number, { x: number; y: number }>();
    for (const [id, el] of slots) {
      const at = was.get(id);
      // (Hidden under a view, or just put right as it goes: where it was last put stands for where
      // it is, gliding or not, and nothing glides from there.)
      const rest = at && (unseenRound || (!moving(id) && id !== carried && id !== wasCarried && id !== going));
      if (rest) {
        snap.set(id, { x: at.x, y: at.y });
        continue;
      }
      // (Gliding: where its glide has it now. Read from the page, it laid out everything changed
      // since the last frame (the notes just made) in the middle of the change.)
      const g = !at || id === carried || id === wasCarried || id === going ? null : glidingAt(id);
      if (g) {
        snap.set(id, g);
        continue;
      }
      // (Carried, just put down, or going off the board: where the carry put its card, known
      // without a look at the page, which laid out the drop's changes in its middle: 70–80 ms at a
      // slow CPU, a big note dropped. Last fix round, board: still over 50 ms.)
      const c = id === carried ? untrack(() => drag) : id === going ? untrack(() => away) : id === wasCarried && carryEnd?.id === id ? carryEnd : null;
      if (c) {
        snap.set(id, { x: c.x, y: c.y });
        continue;
      }
      b ??= boardEl.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      snap.set(id, { x: (r.left - b.left) / z, y: (r.top - b.top) / z });
    }
    // Notes wholly above the part in sight changed height, and that alone moves the notes in
    // sight: the scroll takes it, they stay where they are seen (lib/boardAnchor; last fix round,
    // board H1). What is seen at a place now is seen that much further down the board then.
    const s = untrack(() => sight);
    // (Only when a note's height changed: the scroll's place is read from the scroller, which
    // works out what this task changed so far, the drop's press, say.)
    // (Wider or narrower as the board makes room: the ones in sight ease there. Lib/cardWidth.)
    if (makingRoom.on && s && !unseenRound && !pageOver) {
      const top = (s.top - s.off) / z;
      for (const [id, el] of slots) {
        const [a, n] = [was.get(id), l.pos.get(id)];
        const box = a && n && a.y + a.h > top && a.y < top + s.height / z ? el.querySelector<HTMLElement>(":scope > [data-measure]") : null;
        if (box) easeWidth(el, box, wide.get(id) ?? n!.w, n!.w);
      }
    }
    const held = topHeld && performance.now() < topHeld.until ? topHeld.id : null;
    if (held != null) {
      const a = was.get(held);
      const n = l.pos.get(held);
      // (Never past the board's top nor its foot as it will be: the scroll can't go there, and the notes would
      // jump by what it couldn't take.)
      const from = s && heldPut?.saw === s ? heldPut.top : (s?.top ?? 0);
      const most = s ? (s.off + (l.height + FOOT_ROOM) * z - s.height - from) / z : 0;
      const d = a && n && s ? Math.max(Math.min(n.y - a.y, most), -from / z) : 0;
      if (Math.abs(d) > 0.5 && s) {
        holdFrom ??= from;
        holdBy += d;
        for (const [id, p] of snap) snap.set(id, { x: p.x, y: p.y + d });
      }
    }
    // (Only undrawn notes taking their real heights: nobody saw them, nothing glides for it.)
    const nowT = performance.now();
    const guess = (id: number) => farNow.has(id) || nowT - (drawnAt.get(id) ?? -Infinity) < GUESS_MS;
    guessRound = false;
    for (const [id, w] of was) {
      const n = l.pos.get(id);
      if (n && Math.abs(n.h - w.h) <= 0.5) continue;
      guessRound = !!n && guess(id);
      if (!guessRound) break;
    }
    const grown = held == null && s && scroller && carried == null && wasCarried == null && [...was].some(([id, w]) => Math.abs((l.pos.get(id)?.h ?? w.h) - w.h) > 0.5);
    if (s && scroller && grown) {
      // (Its scroll as it is now: a jump's scroll event may not have come yet. The page is laid
      // out already here, its changes not written yet: nothing to work out.)
      const top = (scroller.scrollTop - s.off) / z;
      const d = anchorShift({ was, now: l.pos, top, bottom: top + s.height / z, still: (id) => !moving(id) && id !== going, guessed: guess });
      // (A guess gives way once: the next change of its height is the user's again.)
      for (const [id, w] of was) if (drawnAt.has(id) && Math.abs((l.pos.get(id)?.h ?? w.h) - w.h) > 0.5) drawnAt.delete(id);
      if (d) {
        shiftBy = d;
        for (const [id, p] of snap) snap.set(id, { x: p.x, y: p.y + d });
      }
    }
    seen = snap;
  });

  // ---- A jump aimed again (search, a notification, the Calendar's "Show on its board") ----
  // NoteCard scrolls to the note jumped to as the board places it then. The notes above it, drawn
  // for the jump (`until`), can turn out another height than their box held (the note size changed
  // since they were drawn, a line changed in one out of sight): its place moves, and the scroll
  // would end where it was. It goes on to where the note is now (last fix round, board H1). Not
  // once the user has scrolled, pressed or typed since.
  const AIM_MS = 1500;
  let touchedAt = 0;
  /** The jump the first aim was for, and the note's height then (lib/boardAnchor `aimAgainAt`). */
  let aimedFor: { at: number; h: number } | null = null;
  function aimAgain(l: typeof layout, zz: number) {
    const g = untrack(() => store.glow);
    if (!g || !scroller || !boardEl || Date.now() - g.at > AIM_MS || touchedAt > g.at || boardEl.closest(".board-place[data-away]")) return;
    const p = l.pos.get(g.id);
    const w = placedWas.get(g.id);
    if (!p || !w) return;
    if (aimedFor?.at !== g.at) aimedFor = { at: g.at, h: w.h };
    // (Only its place moving: its own unfold or lines arriving never aim it again. Breakage fix
    // round, board M1.)
    const aim = aimAgainAt({ was: w, now: p, firstH: aimedFor.h });
    if (!aim) return;
    // (The line to show: the jump's, else the line the keyboard was put on in it.)
    const f = untrack(() => store.focus);
    const line = g.line ?? (f?.note === g.id ? f.item : null);
    const el = scroller;
    const board = boardEl;
    const card = slots.get(g.id)?.querySelector<HTMLElement>(".card") ?? null;
    // (After this round's other writes: NoteCard's own first aim included.)
    queueMicrotask(() => {
      if (!board.isConnected) return;
      const room = el.clientHeight;
      const padTop = parseFloat(getComputedStyle(el).scrollPaddingTop) || 0;
      const boardTop = board.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      // (A note taller than the room, with a line to show: that line, where it is in the note.)
      const row = line != null && card && p.h * zz > room * 0.9 ? card.querySelector<HTMLElement>(`[data-line="${line}"]`) : null;
      const r = row?.getBoundingClientRect();
      const c = row ? card!.getBoundingClientRect() : null;
      const top = centredScroll({ boardTop, y: aim.y * zz + (r && c ? r.top - c.top : 0), h: r ? r.height : aim.h * zz, room, padTop, max: el.scrollHeight - room });
      if (Math.abs(top - el.scrollTop) < 1) return;
      el.scrollTo({ top, behavior: reduce.matches ? "auto" : "smooth" });
    });
  }

  $effect(() => {
    const l = layout;
    const carried = dragId;
    const shift = shiftBy;
    shiftBy = 0;
    if (!boardEl || l.width <= 0) return;
    // (The notes in sight stay; the others, whose boxes only gave up their guesses, take their
    // places at once: a big note gliding up past the view in sight, drawn whole over the notes
    // under it, was all there was to see.)
    if (shift && scroller) scroller.scrollTop += shift * z;
    const heldBy = holdBy;
    holdBy = 0;
    const guessed = guessRound;
    guessRound = false;
    if (heldBy && scroller) {
      const top = Math.max(0, (holdFrom ?? scroller.scrollTop) + heldBy * z);
      heldPut = { top, saw: untrack(() => sight) };
      scroller.scrollTop = top;
    }
    holdFrom = null;
    /** Making room for the page beside: straight to their places, with its sheet. */
    const plain = makingRoom.on;
    aimAgain(l, untrack(() => z));
    const widthChanged = prevWidth !== 0 && Math.abs(l.width - prevWidth) > 0.5;
    const t = performance.now();
    if (widthChanged) {
      live = t - widthAt < LIVE_GAP;
      widthAt = t;
    } else if (t - widthAt >= LIVE_GAP) live = false;
    const colsChanged = !live && prevCols !== 0 && l.cols !== prevCols;
    const onlyWidth = !colsChanged && widthChanged;
    // Until every note has been measured once, notes just take their place (no gliding). One
    // note just added to a board measured whole (made, put back) isn't that: it settles in, and
    // the others make room for it, before it is measured too.
    const unmeasured = order.filter((id) => heights[id] == null);
    const measured = !unmeasured.length;
    if (measured) store.markBoardSettled();
    // (Several at once, put back or sent here together, are the same: they settle in one after another.)
    const back = untrack(() => store.arriving);
    const added = !first && unmeasured.length > 0 && unmeasured.every((id) => !prevIds.has(id) && (unmeasured.length === 1 || back.includes(id)));
    // (Its card may only be on the page by the next round: it settles in then.)
    for (const id of comingIn) if (!order.includes(id)) comingIn.delete(id);
    if (added && !reduce.matches) for (const id of unmeasured) comingIn.add(id);
    const wasFirst = (first || !measured) && !added;
    prevCols = l.cols;
    prevWidth = l.width;
    prevIds = new Set(order);
    first = !measured && !added;
    if (colsChanged && !plain) reflowUntil = t + 160;
    const reflow = !live && !plain && (colsChanged || t < reflowUntil);
    const place = boardEl.closest<HTMLElement>(".board-place");
    const underWall = !!place && (place.hasAttribute("data-away") || place.style.opacity === SEE_THROUGH);
    // In step with a note easing its height (its own ease-out, for the time it has left).
    const unseenRound = stillNow || untrack(() => underView.hidden);
    const step = !unseenRound && inStep && inStep.total - inStep.at > 40 ? inStep : null;
    inStep = null;
    const wasHeight = prevHeight;
    prevHeight = l.height;
    if (reduce.matches) return;

    // The board taken straight to its new, shorter height would pull the page up at once under a
    // window scrolled to the end (the note is still folding): it eases down with the fold.
    // (A new placing round takes over from one still easing.)
    if (Math.abs(l.height - wasHeight) > 0.5 && boardAnim) {
      boardAnim.cancel();
      boardAnim = null;
    }
    if (step && !wasFirst && l.height < wasHeight - 0.5) {
      const a = boardEl.animate([{ height: `${Math.max(wasHeight, 0)}px` }, { height: `${Math.max(l.height, 0)}px` }], { duration: step.total, easing: FOLD_EASE });
      if (step.start != null) a.startTime = step.start;
      else a.currentTime = step.at;
      boardAnim = a;
      a.addEventListener("finish", () => boardAnim === a && (boardAnim = null));
    }

    // The part in sight now (the board's units), with a little room: a place wholly outside it is
    // out of sight.
    const sNow = untrack(() => sight);
    // (From the scroll as last seen, never read here: the page is being changed.)
    // (Held: where that scroll was put, its own event still to come.)
    const topNow = sNow && (heldPut?.saw === sNow ? heldPut.top : sNow.top);
    const viewTop = scroller && sNow ? (topNow! - sNow.off) / z + shift - 40 : -Infinity;
    const viewBottom = scroller && sNow ? viewTop + sNow.height / z + 80 : Infinity;
    const unseen = (y: number, h: number) => y >= viewBottom || y + h <= viewTop;
    let k = 0;
    for (const [id, el] of slots) {
      if (id === carried) continue;
      const to = l.pos.get(id);
      if (!to) continue;
      const coming = comingIn.delete(id);
      // (One that was here before, its place then still known, comes back as any other.)
      const from = coming || back.includes(id) ? undefined : seen.get(id);
      if (!from) {
        // A note put back from the archive while the Archive page covers the board: it waits,
        // unseen, and settles in once the board shows again (below).
        // (So does one an Undo brings back onto the board shown: it settles in once the others
        // have made room, never popping in over them.)
        if (untrack(() => store.arriving.includes(id))) {
          el.style.opacity = "0";
          continue;
        }
        // A new note: it settles in (made from a carried line: from where the card was; from the
        // right-click menu: it grows in where it was clicked, then glides up to its place).
        el.style.opacity = "";
        if (!wasFirst) {
          const born = bornAt && t - bornAt.at < 1500 ? bornAt : null;
          bornAt = null;
          const spot = spotBorn?.id === id && t - spotBorn.at < 1500 ? spotBorn : null;
          if (spotBorn?.id === id) spotBorn = null;
          // Its fading in is an animation of its own, which a new place for it (the notes above
          // making room, its own first measuring) never cuts short: only the move is retargeted.
          let a: Animation;
          let fade: number;
          if (spot) {
            // (It only ever glides up: under the note above, never left lower than the spot; and
            // across to the first empty column, when the one clicked was empty with one on its left.)
            const by = Math.max(spot.y, to.y);
            const rise = Math.hypot(by - to.y, spot.x - to.x);
            const grow = 210;
            const glide = rise < 4 ? 0 : Math.round(Math.min(480, 260 + rise * 0.45));
            const total = grow + glide;
            const at = `translate(${spot.x}px, ${by}px)`;
            fade = glide ? grow : 260;
            a = play(
              id,
              el,
              glide
                ? [
                    { transform: `${at} scale(0.94)`, easing: "cubic-bezier(.2,.8,.2,1)" },
                    { transform: `${at} scale(1)`, offset: grow / total, easing: "cubic-bezier(.45,0,.2,1)" },
                    { transform: `translate(${to.x}px, ${to.y}px) scale(1)` },
                  ]
                : [{ transform: `${at} scale(0.94)` }, { transform: `translate(${to.x}px, ${to.y}px) scale(1)` }],
              { duration: glide ? total : 260, easing: glide ? "linear" : "cubic-bezier(.2,.8,.2,1)" },
            );
            keepInSight(id, to.y, glide ? total : 260);
          } else {
            fade = 320;
            a = play(
              id,
              el,
              [{ transform: born ? `translate(${born.x}px, ${born.y}px) scale(0.97)` : `translate(${to.x}px, ${to.y + 10}px) scale(0.97)` }, { transform: `translate(${to.x}px, ${to.y}px)` }],
              { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" },
            );
          }
          el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, easing: "cubic-bezier(.2,.8,.2,1)" });
          birth = { id, x: to.x, y: to.y, anim: a };
        }
        continue;
      }
      // (Still growing in, and its place the same: it carries on.)
      if (birth?.id === id && birth.anim.playState === "running" && Math.abs(birth.x - to.x) < 0.5 && Math.abs(birth.y - to.y) < 0.5) continue;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        // (Held where it is seen, a second round of the same moment moved its place: its glide, on its way to
        // the first one, would keep it beside its place until it ends.)
        const end = heldBy ? glideOf(id)?.track.at(-1) : null;
        if (end && (Math.abs(end.x - to.x) >= 0.5 || Math.abs(end.y - to.y) >= 0.5)) stopSlot(id, true);
        continue;
      }
      if (wasFirst) continue;
      if (shift) {
        stopSlot(id, true);
        continue;
      }
      // (While the width is dragged, a glide from a step before would end on a place that is no
      // longer the note's: the note just takes its place, as it does at every step of the drag.)
      // (Nor under its Wall, unseen: the Wall's notes go to where these are. Nor under a view, nor a
      // page: gone back from at once, its board was still gliding to a new note size.)
      if (live || underWall || unseenRound || pageOver) {
        stopSlot(id, true);
        continue;
      }
      if (onlyWidth && !reflow && !plain) continue;
      if (guessed && !reflow && !moving(id)) continue;
      // (Already gliding there: it goes on as it is, never started again from where it is, at
      // every placing round of a note growing a few lines a frame. Last fix round, board M1.)
      const on = glideOf(id);
      if (on && !farNow.has(id)) {
        const end = on.track[on.track.length - 1];
        // (Or gliding out of sight, to a place out of sight still: it ends there and takes its
        // place unseen. A glide given a new place each frame (the note joining above it growing
        // a few lines a frame) showed the note at its new place for a frame each time, while the
        // compositor took the changed glide up: Tarte du mois and Lindwick by turns at 4×.)
        if ((Math.abs(end.x - to.x) < 0.5 && Math.abs(end.y - to.y) < 0.5) || (unseen(end.y, to.h) && unseen(to.y, to.h))) {
          if (reflow) k++;
          continue;
        }
      }
      // (Its glide given the new place in place, unless it takes another kind: in step with a
      // folding note, dropped, far.)
      const going = on && !farNow.has(id) && (reflow || (!step && id !== justDropped)) ? on : null;
      if (!going) stopSlot(id);
      // (Far below the part in sight, from and to: nothing to see glide. It just takes its place,
      // and stays undrawn: a gliding note is always drawn. Counted in the reflow's one after
      // another all the same, so the notes in sight keep their turns.)
      if (farNow.has(id)) {
        if (reflow) k++;
        continue;
      }
      const fromT = `translate(${from.x}px, ${from.y}px)`;
      const toT = `translate(${to.x}px, ${to.y}px)`;
      if (reflow) {
        // (Still waiting its turn: it keeps it, and the place it leaves from.)
        const wait = going?.waiting ? going.track[0] : null;
        const f = wait ?? from;
        const fT = wait ? `translate(${f.x}px, ${f.y}px)` : fromT;
        const tilt = (to.x - f.x >= 0 ? 1 : -1) * 1.5;
        const frames = [
          { transform: `${fT} rotate(0deg)` },
          { transform: `translate(${(f.x + to.x) / 2}px, ${(f.y + to.y) / 2 - 8}px) rotate(${tilt}deg) scale(1.02)`, offset: 0.5 },
          { transform: `${toT} rotate(0deg)` },
        ];
        const track = [
          { o: 0, x: f.x, y: f.y },
          { o: 0.5, x: (f.x + to.x) / 2, y: (f.y + to.y) / 2 - 8 },
          { o: 1, x: to.x, y: to.y },
        ];
        const timing = { duration: 620, delay: wait ? undefined : going ? 0 : Math.min(k, 8) * 55, easing: "cubic-bezier(.3,.8,.25,1)", fill: "backwards" as const };
        if (going) regoal(id, going, frames, timing, track, !wait);
        else play(id, el, frames, timing, track);
        k++;
      } else {
        const dropped = id === justDropped;
        if (step && !dropped) {
          // On the easing note's own clock (same start), so both move as one, frame by frame.
          const a = play(id, el, [{ transform: fromT }, { transform: toT }], { duration: step.total, easing: FOLD_EASE }, line(from, to));
          if (step.start != null) a.startTime = step.start;
          else a.currentTime = step.at;
          continue;
        }
        const timing = { duration: dropped ? 260 : 300, easing: dropped ? "cubic-bezier(.2,.9,.3,1)" : "cubic-bezier(.3,.8,.25,1)" };
        if (going) regoal(id, going, [{ transform: fromT }, { transform: toT }], { ...timing, delay: 0, fill: "auto" }, line(from, to), true);
        else play(id, el, [{ transform: fromT }, { transform: toT }], timing, line(from, to));
      }
    }
    justDropped = null;
  });

  // ---- The notes far below the part in sight: not drawn (lib/boardFar; smoothness S5) ----
  // A change that restyles or lays out the whole board (the note size) then pays for the notes
  // near the view only. Their boxes keep their last measured height (`--far-h`), so nothing
  // moves; each is drawn again as it comes near, and all of them once the board is calm: at rest
  // every note is drawn, in what screen readers see (breakage fix round, board M2).
  /** Around a change of the whole board: notes far below the view may be left undrawn. */
  let farArmed = $state(false);
  /** Armed for the board's return from under its Wall: fewer screens below drawn (`AHEAD_ON`). */
  let farAheadOn = $state<number | undefined>(undefined);
  /** How long the board stays calm (no placing round) before the far notes are all drawn (ms). */
  const FAR_CALM_MS = 1100;
  let farCalm: ReturnType<typeof setTimeout> | null = null;
  function calmFar() {
    if (farCalm) clearTimeout(farCalm);
    farCalm = null;
    if (pageOver) return;
    farCalm = setTimeout(() => {
      farCalm = null;
      farArmed = false;
      farAheadOn = undefined;
    }, FAR_CALM_MS);
  }
  function armFar() {
    farArmed = true;
    if (!pageOver) farCap = Infinity;
    calmFar();
  }
  /** A page shows whole over it (App): armed until it goes. */
  let pageOver = false;
  /** How much of the board changed under the page is drawn again in the frame the page goes in (its
   * units): far more than anyone writes there; a mass Undo's others wait as any stale one. */
  const STALE_ROOM = 12_000;
  /** How many of the far notes may be undrawn: a few more at each calm moment under a page. */
  let farCap = $state(Infinity);
  // Under a page shown whole, every note was still laid out and gone through with the page's own work
  // (a sort, a filter, an arrow held in a list), and again whole as the board came back. Left undrawn
  // in the page's calm moments instead, they come back as from under the Wall: once the board shows
  // again and is calm, nearest first. The page gone sooner, those marked by then are what is saved. P3.
  async function underPage(on: boolean) {
    if (on === pageOver) return;
    pageOver = on;
    if (!on) {
      const nowOf = drawnWith(layout, z);
      const changed = [...farStale].filter((id) => edited(farDrawn.get(id)!, nowOf(id)));
      if (changed.length) drawAnew(nearest(changed, STALE_ROOM));
      return calmFar();
    }
    const stop = () => gone || !pageOver;
    await calmMoment(stop, 20);
    if (stop() || !sight) return;
    farCap = 0;
    farAheadOn = AHEAD_ON;
    armFar();
    while (!stop() && farCap < farReady.size) {
      farCap += UNDER_STEP;
      await calmMoment(stop, 20);
    }
    // (A note made or measured since takes its place too.)
    if (!stop()) farCap = Infinity;
  }
  // (Each placing round while armed: calm only once they stop.)
  $effect(() => {
    void layout;
    if (untrack(() => farArmed)) calmFar();
  });
  // A change of the window's width (a drag of its edge, Windows' snap widths): armed before the
  // page is laid out at the new width (`resize` comes just before, in the same frame), so the notes
  // far below skip it, keeping their last height, as at a note size change. With every note drawn
  // at rest, each step of a drag laid all of them out (~150 ms a frame at a slow CPU, +400 lines,
  // 420). They come back once the board is calm (no placing round for `FAR_CALM_MS`: the width
  // still), near the view first, one per calm moment; a note the keyboard is in is never skipped.
  // (Not while it waits under the Calendar: its width and layout are kept as they were.)
  // Pre-release fix round, board (the coordinator's width drag).
  $effect(() => {
    let w = window.innerWidth;
    const resized = () => {
      if (window.innerWidth === w) return;
      w = window.innerWidth;
      // (Nor hidden under a view: it keeps its width there, `takeWidth`.)
      if (!boardEl || underView.hidden || boardEl.closest(".board-place[data-away]")) return;
      armFar();
    };
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  });
  $effect(() => () => {
    if (farCalm) clearTimeout(farCalm);
  });
  /** Where the board is in its scroll (px, as the browser gives them): how far it is scrolled, the
   * height in sight, and the board's own top in the scroll's content. */
  let sight = $state.raw<{ top: number; height: number; off: number } | null>(null);
  /** Read only where the page is laid out already (the size observer's delivery, a scroll):
   * never a look that would work a change out early. */
  function readSight() {
    if (!scroller || !boardEl?.isConnected) return;
    // (Waiting under the Calendar: its sight is kept as it was, never read each frame its height
    // changes (a forced style, 2–3.5 ms at a slow CPU, at every Move all, filter, layout). Back,
    // its place's size changes and it is read again. Last fix round, calendar M2.)
    if (boardEl.closest(".board-place[data-away]")) return;
    // (Hidden under a view: read again as the view goes.)
    if (sight && underView.hidden) return void (sightOwed = true);
    const top = scroller.scrollTop;
    // (Held by a language switch, not drawn: its place in the scroll can't change meanwhile, and
    // reading it would lay all of it out, ~70 ms on a big board at a slow CPU, at each frame the
    // top bar eased its height in the new words. Its last place is kept. Smooth round G8.)
    const off = sight && heldForLanguage(boardEl) ? sight.off : boardEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top + top;
    const height = scroller.clientHeight;
    if (sight && sight.top === top && sight.height === height && Math.abs(sight.off - off) < 1) return;
    sight = { top, height, off };
  }
  // Scrolled: the same board, only further (the board's place in its scroll stays). Whatever
  // changes size around it (the window, the Inbox, the evening's look back, the path's bar, the
  // board itself) is looked at as it is measured.
  $effect(() => {
    const s = scroller;
    if (!s) return;
    // (Not the Calendar's scroll while the board waits under it.)
    const onScroll = () => (boardEl?.closest(".board-place[data-away]") ? undefined : sight ? (sight = { ...sight, top: s.scrollTop }) : readSight());
    s.addEventListener("scroll", onScroll, { passive: true });
    // (The user's own scroll, press or key: a jump is no longer aimed again.)
    const touched = () => (touchedAt = Date.now());
    s.addEventListener("wheel", touched, { passive: true });
    s.addEventListener("pointerdown", touched, { passive: true });
    window.addEventListener("keydown", touched, { passive: true });
    const content = boardEl?.closest(".zoom");
    const ro = new ResizeObserver(() => readSight());
    ro.observe(s);
    if (content) ro.observe(content);
    lookAgain = () => {
      sightOwed = false;
      ro.unobserve(s);
      ro.observe(s);
    };
    return () => {
      lookAgain = () => {};
      s.removeEventListener("scroll", onScroll);
      s.removeEventListener("wheel", touched);
      s.removeEventListener("pointerdown", touched);
      window.removeEventListener("keydown", touched);
      ro.disconnect();
    };
  });
  // Once a placing round's glides are over, the notes near the view before it are free to be
  // undrawn (a note gliding is always drawn: `farWas`).
  let sightTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    void layout;
    if (sightTimer) clearTimeout(sightTimer);
    sightTimer = setTimeout(() => {
      farWas = null;
      if (sight) sight = { ...sight };
    }, 1100);
    return () => {
      if (sightTimer) clearTimeout(sightTimer);
    };
  });
  /** The note the keyboard is in (it is always drawn). */
  let focusIn = $state<number | null>(null);
  function trackFocus(e: FocusEvent) {
    const slotEl = (e.type === "focusin" ? (e.target as Element | null) : (e.relatedTarget as Element | null))?.closest?.("[data-note-slot]");
    let id: number | null = null;
    if (slotEl) for (const [k, el] of slots) if (el === slotEl) id = k;
    focusIn = id;
  }
  // What the far notes were drawn with last, the give and the turns are kept by the effect below,
  // never by the derived: read twice, it gives the same (last fix round, board L4).
  /** The far notes as last shown. */
  let farNow = new Set<number>();
  /** The notes that may be left undrawn, as last marked. */
  let readyNow: ReadonlySet<number> = new Set<number>();
  const NO_FAR: ReadonlySet<number> = new Set<number>();
  let farLayout: typeof layout | null = null;
  let farWas: Map<number, { y: number }> | null = null;
  /** What each far note was last drawn with: another since (its note, lines or pictures, the note
   * size, the language), its box's height is stale, and it is drawn again in a calm moment, out
   * of sight, to be measured anew (lib/boardFar `stale`; last fix round, board H1). */
  type Drawn = { n: Note | undefined; items: Item[] | undefined; pics: unknown; z: number; lang: string; w: number | undefined };
  /** What each note is drawn with now. (Read once for all of them: a thousand looks at each, at every turn.) */
  const drawnWith = (l: typeof layout, z: number): ((id: number) => Drawn) => {
    const [items, pics, lang] = [store.itemsByNote, store.picturesByNote, i18n.lang];
    return (id) => ({ n: noteOf(id), items: items.get(id), pics: pics.get(id), z, lang, w: l.pos.get(id)?.w });
  };
  /** Its own words, lines or pictures changed since. */
  const edited = (d: Drawn, now: Drawn) => d.n !== now.n || d.items !== now.items || d.pics !== now.pics;
  const drawnAnew = (d: Drawn, now: Drawn) => edited(d, now) || d.z !== now.z || d.lang !== now.lang || d.w !== now.w;
  const farDrawn = new Map<number, Drawn>();
  /** What the notes were drawn with at the last far round. */
  let lastOf: ((id: number) => Drawn) | null = null;
  /** When each note was last drawn again after being far (its box a guess till then). */
  const drawnAt = new Map<number, number>();
  /** How long after that its new height counts as its guess giving way (`anchorShift`). */
  const GUESS_MS = 500;
  /** Stale notes drawn again, kept drawn until they are measured (two frames). */
  let refreshing = $state.raw(new Set<number>());
  /** A calm moment came (one more far note drawn again), and the last one taken. */
  let drawTurn = $state(0);
  let drawTurnSeen = 0;
  /** The board is being scrolled, some of its notes undrawn. */
  let rolling = $state(false);
  let farPlan = $derived.by(() => {
    const l = layout;
    const s = sight;
    const wasPos = l !== farLayout ? (farLayout?.pos ?? null) : farWas;
    if (!s || l.width <= 0) return { ids: farNow.size ? new Set<number>() : farNow, ready: NO_FAR, l, wasPos, turn: drawTurn, left: 0 as const, stale: NO_FAR };
    const g = store.glow;
    const gp = g ? l.pos.get(g.id) : undefined;
    const carriedLine = itemDrag.item?.note_id;
    const ringing = new Set(store.ringing.map((i) => i.note_id));
    const keep = new Set<number | null | undefined>([menuFor, dragId, away?.id, offId, widen?.id, focusIn, store.focus?.note, carriedLine]);
    const h = heights;
    const re = refreshing;
    const kept = (id: number) => keep.has(id) || ringing.has(id) || re.has(id) || !!slotAnims.get(id)?.size;
    const until = gp && Date.now() - g!.at < 3000 ? gp.y : undefined;
    const bottom = (s.top + s.height - s.off) / z;
    const screen = s.height / z;
    const staleIds = new Set<number>();
    const nowOf = drawnWith(l, z);
    for (const id of farNow) {
      const d = farDrawn.get(id);
      if (d && l.pos.has(id) && drawnAnew(d, nowOf(id))) staleIds.add(id);
    }
    // The notes that may be left undrawn (`ready`, marked on their slots at all times: a place
    // leaving skips them, CSS), and those not drawn now: the same, only while armed. (Armed only
    // around a change, the stale ones wait for the calm: drawn again one by one while armed, each
    // one's new height was a placing round that put the calm off again, ~1 s a note.)
    const found = farNotes({ pos: l.pos, was: wasPos, bottom, screen, prev: readyNow, measured: (id) => h[id] != null && !slicing.has(id), keep: kept, until, on: farAheadOn });
    const ready = sameSet(found, readyNow) ? readyNow : found;
    const want = farArmed ? firstOf(ready, farCap) : NO_FAR;
    // (Gone by above the view already, as at End: waiting too, or a glide down a board of 1,000 drew them
    // all, each frame longer than the last. Not one whose height is stale: drawn later, above the notes in
    // sight, it would move them.)
    const near = screen * (rolling ? FAR_ROLL : FAR_NEAR);
    const top = bottom - screen - near;
    const passed = (id: number) => !staleIds.has(id) && (l.pos.get(id)?.y ?? 0) + (h[id] ?? 0) < top;
    // (Coming back: near the view at once, the others one per calm moment, `drawTurn`.)
    const turn = drawTurn;
    const budget = turn !== drawTurnSeen ? 1 : 0;
    const next = paced(farNow, want, l.pos, bottom + near, budget, (id) => kept(id) || (until != null && (l.pos.get(id)?.y ?? Infinity) <= until), (id) => (h[id] ?? NEW_H) / FAR_STEP, passed);
    // (Only stale ones left to draw again: no hurry, a calm moment really. Once calm, though, every
    // one comes back one per idle moment: the calm has been waited for already.)
    let left = 0 as 0 | 1 | 2;
    for (const id of next) if (!want.has(id)) left = staleIds.has(id) && left !== 1 && farArmed ? 2 : 1;
    return { ids: sameSet(next, farNow) ? farNow : next, ready, l, wasPos, turn, left, stale: staleIds.size ? staleIds : NO_FAR };
  });
  let far = $derived(farPlan.ids);
  /** The notes that may be left undrawn (lib/boardFar), drawn or not. */
  let farReady = $derived(farPlan.ready);
  // (While some notes are undrawn, a scroll under way is looked at in each frame before it is drawn: the
  // browser tells of it a frame after, and a press of End just after a page's Back went several screens in
  // that frame, down a board with nothing on it. What comes in sight is drawn in the frame it comes in, a
  // screen around it with it (`rolling`), as the wheel moves what is drawn already without waiting. Never
  // at rest: each look works the page's layout out early, twice in a frame where some are drawn again.)
  const ROLL_REST = 12;
  let someFar = $derived(far.size > 0);
  $effect(() => {
    const s = scroller;
    if (!s || !someFar) return;
    let frame = 0;
    let calm = 0;
    // (No longer the frame it came back in: two screens below, as around any other change.)
    const roll = () => ((rolling = true), (farAheadOn = undefined));
    const look = () => {
      const now = untrack(() => sight);
      const top = s.scrollTop;
      if (now && top !== now.top && !pageOver && !boardEl?.closest(".board-place[data-away]")) {
        sight = { ...now, top };
        roll();
        calm = 0;
      } else calm++;
      frame = calm < ROLL_REST ? requestAnimationFrame(look) : 0;
      if (!frame) rolling = false;
    };
    const going = () => ((calm = 0), (frame ||= requestAnimationFrame(look)));
    const scrolled = () => (pageOver || roll(), going());
    const opts = { capture: true, passive: true } as const;
    s.addEventListener("scroll", scrolled, opts);
    for (const type of ["wheel", "keydown", "pointerdown"]) window.addEventListener(type, going, opts);
    return () => {
      cancelAnimationFrame(frame);
      rolling = false;
      s.removeEventListener("scroll", scrolled, opts);
      for (const type of ["wheel", "keydown", "pointerdown"]) window.removeEventListener(type, going, opts);
    };
  });
  // The marks of the far notes, put on their slots by hand: only those that change are touched. (In the
  // slots' own markup, one note drawn again woke the slots of them all: on a board of 1,000, 30 ms a note
  // at a slow CPU, a thousand times over as they came back. P3.)
  let farShown: ReadonlySet<number> = new Set<number>();
  let readyShown: ReadonlySet<number> = new Set<number>();
  /** The height each far note's box holds. */
  let farTall = new Map<number, number>();
  function markFar(id: number, el: HTMLElement | undefined) {
    if (!el) return;
    const on = far.has(id);
    el.classList.toggle("far", on);
    el.toggleAttribute("data-far-ready", farReady.has(id));
    const box = el.querySelector<HTMLElement>(":scope > [data-measure]");
    if (on) box?.style.setProperty("--far-h", `${heights[id]}px`);
    else box?.style.removeProperty("--far-h");
  }
  $effect.pre(() => {
    const [now, ready, h] = [far, farReady, heights];
    untrack(() => {
      for (const id of new Set([...farShown, ...readyShown, ...now, ...ready]))
        if (farShown.has(id) !== now.has(id) || readyShown.has(id) !== ready.has(id) || (now.has(id) && farTall.get(id) !== h[id])) markFar(id, slots.get(id));
      farTall = new Map([...now].map((id) => [id, h[id]]));
      [farShown, readyShown] = [now, ready];
    });
  });
  $effect.pre(() => {
    const p = farPlan;
    untrack(() => {
      if (p.l !== farLayout) {
        farWas = p.wasPos;
        farLayout = p.l;
      }
      drawTurnSeen = p.turn;
      readyNow = p.ready;
      const was = farNow;
      farNow = p.ids;
      if (!sight) return;
      // (A note going far keeps what it was drawn with: at a change of the note size, the size
      // before it, its box being that size's; so at a new width or another language.)
      const nowOf = drawnWith(p.l, z);
      const thenOf = lastOf ?? nowOf;
      lastOf = nowOf;
      for (const id of p.ids) if (!was.has(id)) farDrawn.set(id, thenOf(id));
      // (A stale one drawn again: kept drawn until it is laid out and measured, two frames on.)
      const back: number[] = [];
      const now = performance.now();
      for (const id of was) {
        if (p.ids.has(id)) continue;
        drawnAt.set(id, now);
        const d = farDrawn.get(id);
        farDrawn.delete(id);
        if (d && drawnAnew(d, nowOf(id))) back.push(id);
      }
      if (back.length) drawAnew(back);
    });
  });
  /** Drawn, and kept so until they are laid out and measured, two frames on; one whose new lines are
   * still unfolding, until they have: its height is only worked out till then, a line more or less. */
  function drawAnew(ids: number[], tries = 40) {
    refreshing = new Set([...refreshing, ...ids]);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const unfolds = (id: number) => !!movingIn.get(measureEls.get(id)!)?.any();
        const more = !gone && tries > 0 ? ids.filter(unfolds) : [];
        const next = new Set(refreshing);
        for (const id of ids) if (!more.includes(id)) next.delete(id);
        refreshing = next;
        if (more.length) drawAnew(more, tries - 1);
      }),
    );
  }
  // A note changed under a page: its box kept the height it had, and it took its own only as it was
  // scrolled to after Back, pushing the notes in sight. Under the page still, it is drawn and
  // measured, then left undrawn again, a stretch of them at each calm moment; what is left as the page
  // goes, its words or lines changed since, in that very frame.
  const farStale = $derived(farPlan.stale);
  let staleWait = false;
  $effect(() => {
    if (farStale.size) untrack(() => void staleUnder());
  });
  async function staleUnder() {
    if (staleWait || !pageOver) return;
    staleWait = true;
    const stop = () => gone || !pageOver;
    while (!stop() && farStale.size) {
      await calmMoment(stop, 20);
      if (stop()) break;
      drawAnew(nearest(farStale, FAR_STEP));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    staleWait = false;
  }
  /** The first of them down the board, `room` px of them (one at least). */
  function nearest(ids: Iterable<number>, room: number): number[] {
    const y = (id: number) => layout.pos.get(id)?.y ?? 0;
    const out: number[] = [];
    for (const id of [...ids].sort((a, b) => y(a) - y(b))) {
      if (out.length && room <= 0) break;
      out.push(id);
      room -= heights[id] ?? NEW_H;
    }
    return out;
  }
  // Far notes coming back, drawn one per calm moment (lib/boardFar `paced`): each is a big note's
  // style and paint, which landed in the scroll's frames. (Only stale ones waiting, drawn again
  // out of sight: a calm moment, however long it takes.)
  let farLeft = $derived(farPlan.left);
  /** How long a stale far note waits before it is drawn again (ms). */
  const STALE_WAIT = 1000;
  $effect(() => {
    // (Again after each turn while some are left; and whenever what is left changes.)
    void far;
    void drawTurn;
    const left = farLeft;
    if (!left) return;
    // (Stale ones: a second on first, so a change made again at once (the note size stepped
    // twice) never draws them for nothing, and each is a whole big note laid out, 15–40 ms at
    // full speed: one now and then, never in a row.)
    let idle: number | null = null;
    const ask = () => (idle = window.requestIdleCallback?.(() => drawTurn++, { timeout: left === 2 ? 1500 : 150 }) ?? null);
    const settle = left === 2 ? setTimeout(ask, STALE_WAIT) : (ask(), null);
    const t = idle == null && settle == null ? setTimeout(() => drawTurn++, 50) : null;
    return () => {
      if (settle) clearTimeout(settle);
      if (idle != null) window.cancelIdleCallback(idle);
      if (t) clearTimeout(t);
    };
  });

  // ---- Notes leaving and coming back ----
  // A note going away (archived, deleted): its card lifts a touch and fades where it is, then
  // the others glide into its room (the placing above). The store waits for it.
  $effect(() => {
    const leaves: NonNullable<typeof store.noteLeaves> = async (ids) => {
      // (Under a view, as from the Archive page, nothing is seen: no waiting.)
      if (store.over) return;
      const anims: Animation[] = [];
      for (const id of ids) {
        const el = slots.get(id);
        const p = layout.pos.get(id);
        if (!el || !p) continue;
        stopSlot(id);
        const at = `translate(${p.x}px, ${p.y}px)`;
        const a = reduce.matches
          ? play(id, el, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" })
          : play(
              id,
              el,
              [
                { opacity: 1, transform: `${at} scale(1)` },
                { opacity: 0, transform: `translate(${p.x}px, ${p.y - 12}px) scale(0.95)` },
              ],
              { duration: 240, easing: "cubic-bezier(0.4, 0, 0.7, 1)", fill: "forwards" },
            );
        anims.push(a);
        // If the note stays after all (the change failed), it shows again.
        setTimeout(() => el.isConnected && a.cancel(), 2000);
      }
      await Promise.all(anims.map((a) => a.finished.catch(() => {})));
    };
    store.noteLeaves = leaves;
    return () => {
      if (store.noteLeaves === leaves) store.noteLeaves = null;
    };
  });

  // Notes put back from the archive: once the board shows again, their cards settle in at
  // their place, one after another (the first one scrolled into view when it's out of sight).
  $effect(() => {
    const ids = store.arriving;
    if (store.over || !ids.length) return;
    return untrack(() => {
      const timer = setTimeout(() => {
        let k = 0;
        let first: HTMLElement | null = null;
        for (const id of ids) {
          const el = slots.get(id);
          const to = layout.pos.get(id);
          if (!el || !to) continue;
          el.style.opacity = "";
          first ??= el;
          if (reduce.matches) continue;
          play(
            id,
            el,
            [
              { opacity: 0, transform: `translate(${to.x}px, ${to.y + 14}px) scale(0.96) rotate(-1.2deg)` },
              { opacity: 1, transform: `translate(${to.x}px, ${to.y}px) scale(1) rotate(0deg)` },
            ],
            { duration: 420, delay: k * Math.min(70, 420 / ids.length), easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" },
          );
          k++;
        }
        if (first && scroller) {
          const r = first.getBoundingClientRect();
          const s = scroller.getBoundingClientRect();
          // (Seen whole when it fits: its top near the top of the board.)
          if (r.top < s.top + topRoom(scroller, 0) || r.top > s.top + s.height * 0.55)
            scroller.scrollBy({ top: r.top - s.top - topRoom(scroller, 24), behavior: reduce.matches ? "auto" : "smooth" });
        }
        store.arriving = [];
        store.arriveAfter = 0;
      }, store.arriveAfter || 140);
      return () => clearTimeout(timer);
    });
  });

  // ---- Drag ----
  /** A note's head and first lines (px, the board's units): how far under its top its "middle"
   * is at most, as notes are passed in a carry (lib/arrange `moveTo`). */
  const CARRY_CAP = 120;
  /** Calls off a carry still going (this board leaving mid-carry: its late drop never saves this
   * board's columns under another place's). */
  let endCarry: (() => void) | null = null;
  onDestroy(() => endCarry?.());

  function grab(e: PointerEvent, id: number) {
    const sx = e.clientX;
    const sy = e.clientY;
    let started = false;
    let lastX = sx;
    let lastT = performance.now();
    let lockUntil = 0;
    let lastClientY = sy;
    let scrollTimer: ReturnType<typeof setInterval> | null = null;

    const boardPoint = (cx: number, cy: number) => {
      const b = boardEl.getBoundingClientRect();
      return { x: (cx - b.left) / z, y: (cy - b.top) / z };
    };

    // Where the carried card would go: the column under its middle, between the notes of that
    // column above and below its middle. Only that column (and the one it left) move.
    let startSeq: Step[] = [];
    let startCols = 0;
    const retarget = () => {
      if (!drag || performance.now() < lockUntil) return;
      const box = layout.pos.get(id);
      if (!box) return;
      const wide = cols >= 2 && box.w > colW * 1.5;
      const step = colW + GAP;
      const c = wide
        ? Math.max(0, Math.min(cols - 2, Math.round(drag.x / step)))
        : Math.max(0, Math.min(cols - 1, Math.floor((drag.x + colW / 2 + GAP / 2) / step)));
      // (Every note counted at most 2 × CARRY_CAP tall for the decision: a tall note passes the
      // next one after a short way, never half of both. lib/arrange `moveTo`; last fix round, M3.)
      const next = moveTo(layout.seq, layout.pos, id, c, drag.y + Math.min(box.h / 2, CARRY_CAP), colW, GAP, wide, CARRY_CAP);
      if (!sameSeq(next, layout.seq)) {
        working = next;
        lockUntil = performance.now() + 90;
      }
    };

    // ---- Off the board: onto a board of the tree or the path (placeEdit.ts `dropBoard`) ----
    // Outside the board (the tree, the header) the card would be cut off at its edge: it shows as
    // a small paper at the pointer instead. Held over the Boards button, the tree opens; over a
    // folded folder, it unfolds (both after a moment), so the drop is one gesture.
    let off = false;
    let goTo: { space: Space; board: number | null } | null = null;
    let refusal: (() => string) | null = null;
    let goKey: string | null = null;
    /** The folder of the tree it would become a board in (its card stays where it was). */
    let folder: number | null = null;
    /** What says so, or the board it goes to: one can be in the tree and among the pins. */
    let goEl: HTMLElement | null = null;
    let springKey: string | null = null;
    let springTimer: ReturnType<typeof setTimeout> | null = null;
    let sprung = false;
    /** The hand shown for the carry (lib/dragHand). */
    let letHandGo: (() => void) | null = null;
    const note = () => store.notes.find((n) => n.id === id);
    // What is under the pointer is looked at once a frame, however many moves came in it: one
    // point, through the hand's layer and the carried card (`pointer-events: none` while carried),
    // never every element under it (`elementsFromPoint` worked out their styles first: app audit
    // speed M2). And at the frame's start, before any of the frame's changes (the card's place,
    // the notes making room, the paper): the page is then as the last frame drew it, and the look
    // and the board's place cost nothing to work out. Looked at after the changes, it worked their
    // styles and layout out once for the look and again for the frame (smoothness S10).
    /** The frame's step to come: `look` under the pointer, `place` the card at it, `turn` its tilt
     * (a move), or only the notes making room (the edge's scrolling, the lock's end). */
    let pend: { look: boolean; place: boolean; turn: boolean } | null = null;
    let overFrame = 0;
    /** The carry's tilt to come, from the pointer's speed at the last move. */
    let tiltTo = -2.5;
    /** The carry's start: its first frame doesn't look (still over its own card). */
    let fresh = true;
    const aimOver = (look: boolean, place: boolean, turn: boolean) => {
      pend = { look: look || !!pend?.look, place: place || !!pend?.place, turn: turn || !!pend?.turn };
      if (!overFrame) overFrame = requestAnimationFrame(overNow);
    };
    /** The frame's step now (one still to come is done at once). */
    function overNow() {
      if (overFrame) cancelAnimationFrame(overFrame);
      overFrame = 0;
      const step = pend;
      pend = null;
      if (!step || !drag) return;
      // Looks first...
      const look = step.look && !fresh;
      fresh = false;
      const hitEl = look ? under(lastX, lastClientY) : null;
      const p = step.place ? boardPoint(lastX, lastClientY) : null;
      // ...then changes.
      if (look) over(hitEl, lastX, lastClientY);
      if (p) drag = { ...drag, x: p.x - drag.ox, y: p.y - drag.oy, tilt: step.turn ? drag.tilt + (tiltTo - drag.tilt) * 0.3 : drag.tilt };
      if (off && step.turn) placeUi.chip = { kind: "note", label: noteTitle(noteOf(id)!), bg: tone(id), x: lastX, y: lastClientY, tilt: drag.tilt };
      // (Over a board to go to, or off the board: the notes stay as they are.)
      if (!off && !goTo) retarget();
    }
    const over = (hitEl: Element | null, cx: number, cy: number) => {
      const n = note();
      const find = (sel: string) => hitEl?.closest<HTMLElement>(sel) ?? null;
      const onTree = !!find("[data-tree]");
      goEl = find("[data-note-drop]");
      const key = goEl?.dataset.noteDrop ?? null;
      folder = folderFor(key, n);
      const to = n ? dropBoard(key, n.space, store.boardSpaces) : null;
      const there = n && to && dropsThere(to, { space: n.space, board: store.boardFor(n), where: store.whereOf(n).at }) ? to : null;
      // (One it can't go to isn't offered: let go there, it says why, and goes home.)
      refusal = n && there ? store.moveRefusal(n, there) : null;
      const ok = refusal ? null : there;
      goTo = ok;
      goKey = ok || folder != null ? key : null;
      const spring = find("[data-spring]")?.dataset.spring ?? null;
      // Over what can take it (the tree, a board to go to, the path's first part, the Boards
      // button), the small paper: what it's over stays in sight. Anywhere else the card stays,
      // the board scrolling at its edges as it always has.
      const wasOff = off;
      off = onTree || !!goKey || !!spring;
      if (off !== wasOff) {
        offId = off ? id : null;
        if (!off) placeUi.chip = null;
      }
      if (placeUi.carry?.over !== goKey || placeUi.carry?.chip !== off) placeUi.carry = { id, x: cx, y: cy, over: goKey, chip: off };
      if (spring !== springKey) {
        springKey = spring;
        if (springTimer) clearTimeout(springTimer);
        springTimer = spring
          ? setTimeout(() => {
              if (spring === "tree" && !tree.open) {
                tree.toggle();
                sprung = true;
              } else if (spring.startsWith("fold:")) tree.setFolded([Number(spring.slice(5))], false);
            }, 600)
          : null;
      }
    };
    /** After the carry: a tree opened by holding over its button closes again over the board
     * (always) or beside it (when nothing was dropped in it). */
    const after = (dropped: boolean) => {
      if (springTimer) clearTimeout(springTimer);
      placeUi.carry = null;
      if (sprung && tree.open && (tree.over || !dropped)) tree.close();
    };

    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        const pos = layout.pos.get(id);
        if (!pos) return;
        started = true;
        store.carrying = true;
        menuFor = null;
        stopSlot(id);
        const p = boardPoint(sx, sy);
        drag = { id, ox: p.x - pos.x, oy: p.y - pos.y, x: pos.x, y: pos.y, tilt: -2.5 };
        startSeq = layout.seq;
        startCols = cols;
        working = layout.seq;
        letHandGo = holdHand();
        scrollTimer = setInterval(() => {
          if (!scroller || off || goTo) return;
          const r = scroller.getBoundingClientRect();
          const edge = 56;
          let dy = 0;
          if (lastClientY < r.top + edge) dy = -Math.ceil((r.top + edge - lastClientY) / 4);
          else if (lastClientY > r.bottom - edge) dy = Math.ceil((lastClientY - (r.bottom - edge)) / 4);
          // Never past the board's last note: the carried card itself makes the page taller,
          // which would otherwise keep the scrolling going for ever.
          if (dy > 0) {
            const b = boardEl.getBoundingClientRect();
            const end = b.top - r.top + scroller.scrollTop + (layout.height + 80) * z - scroller.clientHeight;
            dy = Math.max(0, Math.min(dy, Math.ceil(end - scroller.scrollTop)));
          }
          // (The card follows with the frame; and the notes catch up after the short lock even
          // when the pointer rests.)
          if (dy) scroller.scrollTop += dy;
          if (drag) aimOver(false, !!dy, false);
        }, 16);
      }
      if (!drag) return;
      const now = performance.now();
      const dt = Math.max(1, now - lastT);
      const vx = (ev.clientX - lastX) / dt;
      lastX = ev.clientX;
      lastT = now;
      lastClientY = ev.clientY;
      tiltTo = -2.5 + Math.max(-3.5, Math.min(3.5, vx * 6));
      aimOver(true, true, true);
    };

    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      if (scrollTimer) clearInterval(scrollTimer);
      // (The last move's look, still to come, is taken now: the drop goes by it.)
      if (overFrame) overNow();
      letHandGo?.();
      letHandGo = null;
      if (started) store.carrying = false;
      endCarry = null;
    };
    /** Its paper colour, for the small paper off the board. */
    const tone = (nid: number) => {
      const n = noteOf(nid);
      return n ? (isDark ? swatchOf(n, store.custom).dark : swatchOf(n, store.custom).light).bg : undefined;
    };
    const up = () => {
      stop();
      if (!started || !drag) return;
      if (goTo) return void dropOn(goTo);
      if (refusal) store.showToast(refusal, undefined, 6500);
      const wasOff = off;
      off = false;
      offId = null;
      // (On a folder of the tree: a board there, the paper going into it, its card back where it was.)
      const into = folder;
      const n = note();
      const at = into == null ? null : (goEl?.querySelector(".name") ?? goEl)?.getBoundingClientRect();
      after(into != null);
      if (into != null) working = null;
      if (into != null && n) void intoFolder(n, into);
      // (Let go with nowhere to go: the paper goes, and the card's own glide brings it home.)
      if (wasOff) placeUi.chip = at && placeUi.chip ? { ...placeUi.chip, land: { x: at.left, y: at.top + at.height / 2, into: true } } : null;
      const tilt = drag.tilt;
      const card = slots.get(id)?.querySelector(".card") as HTMLElement | null;
      justDropped = id;
      carryEnd = { id, x: drag.x, y: drag.y };
      drag = null;
      if (card && !reduce.matches) {
        card.animate(
          [
            { transform: `rotate(${tilt}deg) scale(1.04)` },
            { transform: "rotate(0.6deg) scale(0.985)", offset: 0.6 },
            { transform: "rotate(0deg) scale(1)" },
          ],
          { duration: 380, easing: "cubic-bezier(.3,.7,.3,1)" },
        );
      }
      // What the board shows now, at the column count it has now (the window may have changed
      // it during the carry: the steps tried were for the old count, clamped since).
      const done = working ? layout.seq : null;
      if (done && (cols !== startCols || !sameSeq(done, startSeq))) void store.saveBoardSteps(store.stepsView, cols, done);
      // The saved setting is in place (same tick), so the board doesn't flick back.
      working = null;
    };
    // Esc calls the carry off: the notes that made room go back, and the card glides home and
    // settles flat (no press: it isn't put down anywhere new).
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started || !drag) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      callOff();
    };
    // The system took the pointer (a pen or touch gesture, Windows taking it mid-carry): called
    // off the same way, never put down wherever it last was.
    const cancel = () => {
      if (started && drag) callOff();
      else stop();
    };
    /** Dropped on a board (always off the board: over the tree, the path or the Boards button):
     * it goes there, the paper shrinking into where it was dropped; the others close its room as
     * it goes (one toast: "Moved to …"). */
    const dropOn = async (to: { space: Space; board: number | null }) => {
      const d = drag!;
      const n = note();
      away = { id, x: d.x, y: d.y };
      drag = null;
      working = null;
      const at = (goEl?.querySelector(".name") ?? goEl)?.getBoundingClientRect();
      const c = placeUi.chip;
      if (c && at) placeUi.chip = { ...c, land: { x: at.left, y: at.top + at.height / 2, into: true } };
      else placeUi.chip = null;
      const key = goKey;
      after(true);
      if (key?.startsWith("board:")) placeUi.lit(key.slice(6));
      else if (key && key !== "main:*") placeUi.lit(key);
      await new Promise((r) => setTimeout(r, reduce.matches ? 0 : 230));
      if (n) await store.moveNoteTo(n, to, { left: true });
      offId = null;
      away = null;
    };
    const callOff = () => {
      stop();
      if (off) {
        off = false;
        offId = null;
        placeUi.chip = null;
      }
      after(false);
      if (!drag) return;
      const tilt = drag.tilt;
      const card = slots.get(id)?.querySelector(".card") as HTMLElement | null;
      carryEnd = { id, x: drag.x, y: drag.y };
      drag = null;
      working = null;
      if (card && !reduce.matches)
        card.animate([{ transform: `rotate(${tilt}deg) scale(1.04)` }, { transform: "rotate(0deg) scale(1)" }], { duration: 300, easing: "cubic-bezier(.3,.8,.25,1)" });
    };

    endCarry = () => (started && drag ? callOff() : stop());
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }
</script>

<div class="board" bind:this={boardEl} use:watchWidth style:height="{Math.max(layout.height, 0)}px" data-drop-empty onfocusin={trackFocus} onfocusout={trackFocus}>
  {#if newSpot}
    {@const s = newSpot}
    <div class="new-slot" style:width="{s.w}px" style:height="{s.h + NEW_ROOM}px" style:transform="translate({s.x}px, {s.y}px)" out:fadeQuick={{ duration: 200 }} aria-hidden="true">
      <div class="new-card" class:on={newHere} style:height="{s.h}px" data-drop-new>
        <Icon name="plus" size={15} stroke={1.9} />
        <span class="new-words">{t("New note")}</span>
      </div>
    </div>
  {/if}
  {#if drag}
    {@const ph = layout.pos.get(drag.id)}
    {#if ph}
      <div class="placeholder" out:fadeQuick|global={{ duration: 180 }} style:width="{ph.w}px" style:height="{ph.h}px" style:transform="translate({ph.x}px, {ph.y}px)"></div>
    {/if}
  {/if}
  {#if widen}
    {@const wp = layout.pos.get(widen.id)}
    {#if wp}
      <div
        class="widen"
        transition:fadeQuick|global={{ duration: 160 }}
        class:want={widen.want}
        style:width="{widen.want ? colW * 2 + GAP : colW}px"
        style:height="{wp.h}px"
        style:transform="translate({wp.x}px, {wp.y}px)"
        aria-hidden="true"
      >
        <span class="wswap">{#key widen.want}<span in:crumbIn out:crumbOut>{widen.want ? t("Wide note") : t("Normal width")}</span>{/key}</span>
      </div>
    {/if}
  {/if}
  {#each order as id, index (id)}
    {@const note = byId.has(id) ? noteOf(id) : undefined}
    {@const p = layout.pos.get(id)}
    {#if note && p && lw > 0 && (whole || made.has(id))}
      {@const dragging = drag?.id === id}
      {@const gone = away?.id === id}
      <div
        class="slot"
        data-note-slot
        class:dragging={dragging || gone}
        class:off={offId === id}
        class:menu-open={menuFor === id}
        use:slot={id}
        style:width="{p.w}px"
        style:transform={dragging && drag ? `translate(${drag.x}px, ${drag.y}px)` : gone && away ? `translate(${away.x}px, ${away.y}px)` : `translate(${p.x}px, ${p.y}px)`}
      >
        <Holder look={look.showActive} {id} {index} />
        <div data-measure use:measure={id}>
          <NoteCard
            {note}
            items={store.itemsByNote.get(id) ?? NO_LINES}
            tone={isDark ? swatchOf(note, store.custom).dark : swatchOf(note, store.custom).light}
            menuOpen={menuFor === id}
            menuAt={menuFor === id ? menuAt : null}
            lifted={dragging}
            tilt={dragging && drag ? drag.tilt : -2.5}
            onMenu={(open) => ((menuAt = null), (menuFor = open ? id : null))}
            onGrab={(e) => grab(e, id)}
            onWiden={cols >= 2 ? (e) => grip(e, id) : null}
            width={p.w}
            stays={p.w === colW && asNarrow}
            onSlicing={(on) => sliced(id, on)}
          />
        </div>
      </div>
    {/if}
  {/each}
</div>

<style>
  .board {
    position: relative;
    width: 100%;
    min-height: 40px;
  }
  .slot {
    position: absolute;
    left: 0;
    top: 0;
    will-change: transform;
  }
  .slot.dragging {
    z-index: 20;
    /* (Looked through for what it is carried over: `over`.) */
    pointer-events: none;
  }
  /* Far below the part in sight: its insides not drawn until it comes near, its box at its last
     measured height (lib/boardFar). (Not while a card is lifted out of it: it would be cut off.) */
  /* (`hidden`, not `auto`: a note made `auto` in the frame of the change itself was laid out and
     styled whole in it all the same, as the browser had yet to find it out of sight; `hidden` skips
     it at once. Coming near the view, the board draws it again: lib/boardFar. Breakage fix round,
     board M2.) */
  .slot:global(.far):not(:global([data-raised])) > [data-measure] {
    content-visibility: hidden;
    contain-intrinsic-height: auto var(--far-h);
  }
  /* A place leaving (a board opened in its place) skips its notes far below the view too: it never
     comes back, screen readers no longer see it, and its slide no longer paints them. (No size
     kept: each is placed by its own transform, out of sight; `--far-h` at rest would restyle a
     whole note each time it is written.) */
  :global([data-leaving]) .slot:global([data-far-ready]) > [data-measure] {
    content-visibility: hidden;
  }
  /* Carried off the board: a small paper at the pointer takes its place (App: CarryChip). */
  .slot.off {
    opacity: 0;
    transition: opacity 0.12s;
  }
  /* (A menu or card open in it: lib/raiseSlot, until it has gone.) */
  .slot.menu-open,
  .slot:global([data-raised]) {
    z-index: 25;
  }
  /* "+ New note": dashed like the hours' strip, on paper (a textured board never shows through
     its words); in the accent while a drop there would make the note. */
  .new-slot {
    position: absolute;
    left: 0;
    top: 0;
    /* (Its room underneath is the board's empty space.) */
    pointer-events: none;
  }
  .new-card {
    position: relative;
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s2);
    padding: 0 var(--s4);
    border-radius: var(--r-lg);
    background: color-mix(in srgb, var(--card) 78%, transparent);
    color: var(--icon);
    user-select: none;
    animation: new-in 0.26s var(--ease-glide) 0.04s backwards;
    transition:
      background-color 0.18s var(--ease-glide),
      color 0.15s;
  }
  .new-card::before {
    content: "";
    position: absolute;
    inset: 0;
    border: 1.5px dashed var(--box);
    border-radius: inherit;
    pointer-events: none;
    transition: border-color 0.15s;
  }
  .new-words {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    color: var(--muted);
    transition: color 0.15s;
  }
  .new-card.on {
    background: color-mix(in srgb, var(--accent) 7%, var(--card));
    color: var(--accent);
  }
  .new-card.on::before {
    border-color: var(--accent);
  }
  .new-card.on .new-words {
    color: var(--soft);
  }
  @keyframes new-in {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .new-card {
      animation: new-fade 0.12s ease backwards;
    }
  }
  @keyframes new-fade {
    from {
      opacity: 0;
    }
  }
  .placeholder {
    position: absolute;
    left: 0;
    top: 0;
    border: 1.5px dashed var(--edge);
    border-radius: var(--r-lg);
    animation: ph-in 0.2s ease;
    /* It moves with the notes making room (same glide). */
    transition: transform 0.3s var(--ease-glide), height 0.3s var(--ease-glide);
  }
  @keyframes ph-in {
    from {
      opacity: 0;
    }
  }
  .widen {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 24;
    border: 1.5px dashed var(--box);
    border-radius: var(--r-lg);
    pointer-events: none;
    display: flex;
    align-items: flex-end;
    justify-content: flex-end;
    padding: 8px;
  }
  .widen {
    transition: width 0.22s var(--ease-glide), border-color 0.15s;
  }
  /* Reduced motion: the notes snap to their places, so the gap and the ghost do too. */
  @media (prefers-reduced-motion: reduce) {
    .placeholder,
    .widen {
      transition: none;
    }
  }
  .widen.want {
    border-color: var(--ink);
  }
  .wswap {
    display: grid;
  }
  .wswap > span {
    grid-area: 1 / 1;
  }
  .wswap > span {
    padding: 2px 8px;
    border-radius: 6px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-xs);
    font-weight: 600;
  }
</style>
