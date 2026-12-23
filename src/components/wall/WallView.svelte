<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A board's Wall: its notes (the same notes, live: ticked, written and their lines carried
  // between cards as on the board) where they sit on it, on a world that pans and zooms. One layer
  // moves for the camera (a transform, never laid out again), the paper's grain moves with it
  // (WallPaper), and only what is near the view is drawn: what comes into view, then near it, is
  // made a few cards a frame, nearest the middle first (one frame never makes a screenful of
  // cards: Fit on a big Wall), and what goes two screens away is let go.
  //
  // Arranging them (W1b): a click on a card's head or edge selects it (Shift adds), a lasso on the
  // paper selects what it touches; a card is moved by its head or its edge, the selection with it,
  // snapping to soft guides (Alt: none), and comes to the front; the arrows nudge; the handles
  // change a note's width. Each gesture is ONE Undo step (wall.svelte.ts). Below 50 % the cards
  // draw in their far form (WallNote), decided when a gesture settles. New notes: the note tool
  // where you click, N in the middle of the view, and any note made while the Wall shows lands in
  // the view's middle; a line dropped on the paper makes one there (the Wall's hands on
  // `store.board`). The cards' menus are drawn at 100 % in their own layer (WallMenus).
  //
  // Its own marks (W2a): words (WallWords) and zones (WallZone), typed in place (T or a click with
  // the words tool; a zone drawn with its tool, then named), selected, moved, nudged and resized
  // with the notes, in one selection; zones always drawn behind, in a band of their own, and a zone
  // moved by its name or its edge carries what lies wholly inside it (Alt: the zone alone). Delete
  // takes the words, zones, pictures and visitors selected off the wall (never one of the board's
  // own notes: W5). Pasted text becomes words in
  // the middle of the view. Search finds them: their Wall goes to them, and they glow.
  //
  // Its pictures (W2b, WallPicture): pasted (at the pointer over the paper, else in the middle of
  // the view), dropped from the computer (where dropped), picked with the dock's tool; laid in a
  // row, each at its natural size, its long side 480 at most. Selected, moved, lassoed and nudged
  // with the rest; their corners size them (their shape kept; Shift: free); a double-click opens
  // the Viewer with the wall's pictures in reading order. Carried onto a card, one goes into that
  // note (the card says it will take it); a note's picture carried out of its card onto the paper
  // comes out onto the wall there: the same file both ways, each ONE step with a toast and Undo.
  // Each shows the copy its box takes on screen, picked once the view settles (`picZoom`), the
  // smallest a screen away, none beyond two.
  //
  // Its threads (W3a, WallThreads): one layer under the cards, a thread between two things (a
  // "Then" thread between two notes, an arrow; any other just a line). Hovering a thing shows a
  // dot on each of its sides: drag from one onto another thing (or take the thread tool, L, and
  // click two things) to draw one, ONE step. They follow what moves; a click selects one (its
  // middle dragged: its curve), a right-click or a double-click opens its menu (LinkMenu, in the
  // menus' layer); a word on one sits at its middle. One whose end is gone is hidden, never
  // removed. As the notes land from the columns they draw from tail to head, and undraw before
  // the notes glide back.
  //
  // Without a mouse (W5, "The keys" below): Tab walks its things in reading order through the
  // Wall's own keyboard stop, which says each to a screen reader; Enter goes into a card, Esc back
  // out; Shift+F10 opens a thing's menu; Ctrl+arrows change a size; what moves is said politely.
  //
  // A note's writing: once pages have begun, a note's bottom edge is pulled to make it longer, and its
  // writing shows under its lines (WallNote, WallWriting). A double-click in it writes there, the view
  // coming closer first when it is too small to read, and back after; Esc or a click beside ends it.
  //
  // Nothing here runs at mount (it is rehearsed off the page, and made ready out of sight under
  // the board): the camera is the one saved, or the board's look; the hands go on `wallUi` and
  // `store.board` only while it is the Wall showing, and the camera is saved only once a gesture
  // of yours settles.
  //
  // The glide between the columns and the Wall (`glideIn`, `glideOut`): each note seen at either
  // end goes from its spot in the columns, on screen, to its spot on the Wall through the camera
  // (lib/wallView.ts), as a transform of its own card; App.svelte puts the board away (and back)
  // around it.
  import WallNote from "./WallNote.svelte";
  import WallPaper from "./WallPaper.svelte";
  import WallDock from "./WallDock.svelte";
  import WallMenus from "./WallMenus.svelte";
  import WallTopFade from "./WallTopFade.svelte";
  import WallWords from "./WallWords.svelte";
  import WallZone from "./WallZone.svelte";
  import WallSelection from "./WallSelection.svelte";
  import WallThingMenu from "./WallThingMenu.svelte";
  import WallThingStyle from "./WallThingStyle.svelte";
  import WallPicture from "./WallPicture.svelte";
  import WallPencil from "./WallPencil.svelte";
  import PictureBar, { type BarAct } from "./PictureBar.svelte";
  import WallWriteBar from "./WallWriteBar.svelte";
  import type { WriterHands } from "./WallWriter.svelte";
  import PageAsk from "../page/PageAsk.svelte";
  import WallThreads, { type Draft, type Hovered } from "./WallThreads.svelte";
  import LinkMenu from "./LinkMenu.svelte";
  import WallTour from "./WallTour.svelte";
  import NoteMenu from "../NoteMenu.svelte";
  import { store, type BoardHands } from "../../lib/store.svelte";
  import { wall } from "../../lib/wall.svelte";
  import { penciling, wallUi } from "../../lib/wallUi.svelte";
  import { ahead } from "../../lib/typedAhead.svelte";
  import { floatFor, wallFloat } from "../../lib/wallFloat.svelte";
  import { WALL_CTX, WallMenus as Menus, menuAnchor, type WallCtx } from "../../lib/wallMenus.svelte";
  import { browserMenuAllowed } from "../../lib/contextmenu";
  import { askMenu, fromKeys, openedByKey, rightClick, rightDragged, takeMenu, type Point as MenuPoint } from "../../lib/rightclick.svelte";
  import { lastHeights } from "../../lib/boardSlices";
  import { CullGrid, FIT_MARGIN, NOTE_W, bounds, clampZoom, fit, meets, pickRung, readingOrder, toWorld, viewBox, type Camera, type Point } from "../../lib/wallGeo";
  import { WORDS_MAX_W, WORDS_MIN_W, WORDS_ROOM, ZONE_MIN, ZONE_PAD, ZONE_SIZE, barSpot, freeSpot, cardGuessH, carried, heldBurst, lassoLoose, offTheWall, snapResize, spotInView, stack, typingEnds, wallBare, wordsAt, wordsGuess, wordsStyle, zoneAround, zoneColour, zoneHolds, zoneSpot, zoneStack, type Handle, type HeldBurst } from "../../lib/wallLoose";
  import { DOCKED_ZOOM, GLIDE_MS, LOOSE_MS, NEAR_BATCH, VIEW_BATCH, arrival, arrivalSpot, arrivals, cameraBetween, sameSpots, revealShift, columnBox, columnsCamera, cullPlan, fitAbove, glidePlan, landsAs, LIT_MS, lightPlan, homeCamera, glideTransform, isNarrow, panBy, screenBox, stepCamera, wheelCamera, zoomCamera, type BoardSpots, type StageRect } from "../../lib/wallView";
  import { NOTE_MAX_W, NOTE_MIN_W, SNAP_PX, TITLE_AT, around, clickSelect, edgeBand, edgePan, farForm, farLines, farTitle, freeNear, grabSelect, inView, lassoBox, lassoSelect, noteAt, snapMove, snapWidth, type Guide } from "../../lib/wallPick";
  import { Nudges } from "../../lib/wallNudge";
  import { Stride, atSettle, formAt, keptItems, keptList, picsStep, placesKey, sameForm, sameList, type CardForm } from "../../lib/wallPace";
  import { DOT_HIT, DOT_OUT, NOTE_HEAD, ShapeCache, curveFor, dotNear, dotThing, dotsShown, draftShape, inkAt, joinPlan, kindFor, kindShown, mayThen, pressPlan, rowEnd, thingAlong, threadAt, threadShape, threadsDrawn, toolAfter, withBend, wordLabel, zoneAt, type DrawnThread, type End, type EndTurn, type Picked, type Side } from "../../lib/wallThreads";
  import { PIC_MIN, SettleClock, pasteGoes, picsNear, tileName, type Corner, type PicNear } from "../../lib/wallPics";
  import { actualSpot, alignTo, cropByKey, cropDrag, cropEnd, cropKeyPlan, cropStart, flipSeen, freeTurn, localBounds, quarterTurn, resetSpot, shelfPack, spotAt, toLocal, turnedBox, turnedResize, uncropSpot, type AlignSide, type CropFrame, type CropHandle, type CropKeyOn } from "../../lib/wallCrop";
  import { layerCount } from "../../lib/layers";
  import { pictureLook } from "../../lib/wallStyle";
  import { erasedWords } from "../../lib/wallPencil";
  import { buttonBit, heldPress, type Held } from "../../lib/wallGesture";
  import { maybeStart, type WallReach } from "../../lib/wallTourStart";
  import { wallTour, type WallTourCamera, type WallTourWall } from "../../lib/wallTour.svelte";
  import { Landing } from "../../lib/wallTourRun.svelte";
  import { KeySizes, keySize, kindWord, movedWords, nextStanding, shortText, stopIndex, stopTurn, thingLabel, threadLabel, walkFrom, walkList, walkTo, type SizeRules, type Stop } from "../../lib/wallA11y";
  import { PAN_STEP } from "../../lib/wallKeys";
  import { linesOf, liveLine, liveNote } from "../../lib/keys";
  import { PAGE_SPOT, PULL_MAX, closer, follows, giveWay, pulledBy, pulledTo, sameCamera } from "../../lib/wallWriting";
  import { opensAsPage } from "../../lib/wayIn";
  import { inMemory } from "../../lib/sample";
  import { waitCarry } from "../../lib/waiting.svelte";
  import { ladder } from "../../lib/thumbs.svelte";
  import { openWallViewer } from "../../lib/viewer.svelte";
  import { GhostHand, landed, runFlight, type FlightBox } from "../../lib/picFlight";
  import { spotOf, type PictureMove, type StyleTool } from "../../lib/wall.svelte";
  import { noteTitle } from "../../lib/names";
  import { look } from "../../lib/look.svelte";
  import { paperDark, paperInk, paperInkVars } from "../../lib/wallInk";
  import { EDGE_UP, farLabels, farZoneName } from "../../lib/wallFar";
  import { swatchOf } from "../../lib/palette";
  import { lookIsDark } from "../../lib/looks";
  import { holdCorner } from "../../lib/cornerAside.svelte";
  import type { Box } from "../../lib/arrange";
  import { GLIDE, fadeQuick } from "../../lib/motion";
  import { t, type Key } from "../../lib/i18n.svelte";
  import { besideUi } from "../../lib/beside.svelte";
  import { latinKey, takesText } from "../../lib/keyboard";
  import { page } from "../../lib/page.svelte";
  import { composing } from "../../lib/compose";
  import type { Note, WallItem, WallLink, WallLinkKind, WallSpot } from "../../lib/types";
  import { mainBoardName, pathParts } from "../../lib/places";
  import { flushSync, onDestroy, setContext, tick, untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";

  let {
    board,
    live = false,
    seed = null,
  }: {
    /** The board's key (`placeKey(id)` or `mainKey(space)`). */
    board: string;
    /** It is the Wall showing (else made ready out of sight). */
    live?: boolean;
    /** The notes' spots in the columns, for a Wall opened the first time (wallGeo `seedSpots`). */
    seed?: ReadonlyMap<number, WallSpot> | null;
  } = $props();

  /** Its board's key as it was made (App makes a Wall again for another board), read without
   * its parent's state: an end told as the Wall goes reads it after that is gone. */
  const boardKey = untrack(() => board);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** A card's height until it is measured (world px). */
  const GUESS_H = 200;
  /** A new note's height as its spot is looked for, before it is made (world px). */
  const NEW_H = 140;
  /** The time a frame gives to making cards (ms): those in view come up to `VIEW_BATCH` a frame
   * within it (at least one), the ring round the view `NEAR_BATCH` (a card made is 10 to 20 ms at
   * a slow CPU, 2 to 4 at a quick one). */
  const FRAME_BUDGET = 8;
  /** Far cards are light: this many a frame (within the same time); those fading in over their
   * note, fewer. */
  const FAR_BATCH = 24;
  const TURN_FAR_BATCH = 12;
  /** Drawn: the view and this much of a screen around it (made a few a frame), kept to twice that.
   * (A whole screen around drew 50 cards on a big Wall, each frame of a pan composed again with
   * them all: half of one is plenty ahead of a pan, and half the work.) */
  const NEAR = 0.5;
  /** A press that moves less than this (screen px) is a click. */
  const CLICK_PX = 4;

  /** It is the Wall showing, its hands on the page (not while its notes glide back). */
  let mine = $derived(live && wallUi.on === board);

  // ---- What is on it ----
  let rows = $derived(wall.itemsOf(board));
  let home = $derived(wall.homeNotes(board).map((n) => n.id));
  /** The notes seen while it shows: one that comes after (made here, moved here) arrives in the
   * view's middle. (Not drawn from: a plain set.) */
  let known: Set<number> | null = null;
  /** The boxes as last drawn (for a spot looked for while they are being worked out). */
  let lastBoxes: Box[] = [];
  /** Where each note sits: its row's spot, else one worked out once and kept by the wall store,
   * only while it is the Wall showing: rehearsed off the page or made ready out of sight, it works
   * them out and keeps none (audit H1: its first opening starts from the columns). */
  let spotsWas: ReadonlyMap<number, WallSpot> = new Map();
  let spots = $derived((spotsWas = sameSpots(spotsWas, wall.spotsFor(board, home, seed, (id, taken, waiting) => untrack(() => dropSpot(id) ?? arrival(mine ? known : null, () => middleWorld(), () => lastBoxes, GUESS_H)(id, taken, waiting)), live))));
  /** The spot a note carried here from the Inbox was let go at (null: it comes another way). */
  const dropSpot = (id: number): WallSpot | null => (mine ? (wall.landingOf(board, id) ?? null) : null);
  /** The notes drawn on it, bottom first (by their rows' order; one with no row yet on top): its
   * own and its visitors, never one archived, nor one of the other space (a visitor moved there
   * since keeps its row here, hidden: W1c). */
  // (These lists, and those below, are the very same list while what they hold is: a write that
  // changes no place leaves the rest of the Wall alone. wallPace `keptList`, W7 fix round.)
  let cardsWas: number[] = [];
  let cards = $derived.by(() => {
    const space = wall.spaceOf(board);
    const alive = new Set(store.notes.filter((n) => wall.showsIn(space, n)).map((n) => n.id));
    const z = new Map<number, number>();
    for (const r of rows) if (r.kind === "note" && r.note_id != null) z.set(r.note_id, r.z);
    return (cardsWas = keptList(
      cardsWas,
      [...spots.keys()].filter((id) => alive.has(id)).sort((a, b) => (z.get(a) ?? Infinity) - (z.get(b) ?? Infinity) || a - b),
    ));
  });
  /** Its words and zones (W2a), and its pictures (W2b). */
  let wordsWas: WallItem[] = [];
  let zonesWas: WallItem[] = [];
  let picturesWas: WallItem[] = [];
  let wordsRows = $derived((wordsWas = keptList(wordsWas, rows.filter((r) => r.kind === "words"))));
  let zoneRows = $derived((zonesWas = keptList(zonesWas, rows.filter((r) => r.kind === "zone"))));
  let pictureRows = $derived((picturesWas = keptList(picturesWas, rows.filter((r) => r.kind === "picture"))));
  /** Where its pictures are (a string: the same after a write that changes only their look). */
  let picPlaces = $derived(placesKey(pictureRows));
  /** Each card's and words' place in the stack, by their rows' order; the zones' in their own band
   * below them all. (They are drawn in a steady order, by id: brought to the front, a card changes
   * its stack, never its place among the others: nothing moved about.) */
  /** The stack's order (a string: the same after a write that changes no z). */
  let stackKey = $derived.by(() => {
    let k = cards.join() + "|";
    for (const r of rows) if (r.kind !== "zone") k += `${r.id}:${r.z};`;
    return k;
  });
  let rank = $derived.by(() => {
    void stackKey;
    return untrack(() => {
      const row = new Map<number, WallItem>();
      for (const r of rows) if (r.kind === "note" && r.note_id != null) row.set(r.note_id, r);
      // (Pictures in the same stack as the notes and the words: a picture brought to the front
      // goes over a card.)
      return stack(
        cards.map((id) => ({ id, z: row.get(id)?.z ?? null, row: row.get(id)?.id ?? null })),
        [...wordsRows, ...pictureRows].map((r) => ({ id: r.id, z: r.z })),
      );
    });
  });
  let zoneRank = $derived(zoneStack(zoneRows));
  let ids = $derived([...cards].sort((a, b) => a - b));
  /** Each card's place among them all (its holder's pins or tape follow it). */
  let idOrder = $derived(new Map(ids.map((id, i) => [id, i])));
  /** The cards drawn now, in that order. (Only these are gone through as a card is made, never all
   * of them asking whether they are drawn: on a Wall of 300 notes each card made looked at 300,
   * most of a frame's time at a slow CPU. W4.) */
  let drawnIds = $derived(ids.filter((id) => shownIds.has(id)));
  $effect(() => {
    const s = spots;
    untrack(() => (lastBoxes = [...s].map(([id, p]) => ({ x: p.x, y: p.y, w: p.w, h: shownH(id) }))));
  });

  // ---- The camera ----
  /** Where its things are (its notes' spots, its words', zones' and pictures' boxes), for a
   * camera that shows them from their top-left corner. */
  function homeBoxes(): Pick<Box, "x" | "y">[] {
    return [...spots.values(), ...rows.filter((r) => r.kind !== "note")];
  }
  let stage = $state<HTMLElement>();
  let stageW = $state(0);
  let stageH = $state(0);
  /** The camera saved, else what is on it from its top-left corner, at the note size (the glide
   * from the columns reads them instead). */
  let cam = $state.raw<Camera>(untrack(() => wall.camera(board) ?? homeCamera(homeBoxes(), store.zoom)));
  $effect(() => {
    if (live) wallUi.cam = cam;
  });
  // (Narrow or wide on the Wall's own width, never on "docked".)
  $effect(() => {
    if (live && stageW > 0) wallUi.narrow = isNarrow(stageW, untrack(() => wallUi.narrow));
  });

  /** A gesture under way (a wheel turn, a drag, an ease), and for `REST_MS` after it. */
  let moving = false;
  // The world is never a layer of its own (`will-change`), not even while it moves: it is drawn
  // at the zoom of each frame, so it is sharp at every one, and nothing is drawn again once moves
  // rest. (As a layer during gestures, measured on the heavy Wall at a slow CPU: each step of a
  // zoom laid out the page's layers again, the layer drawn at one zoom was drawn again at another
  // when it came to rest, and a zoom out over pictures drew it far bigger than shown. Without it:
  // a 2 s zoom's longest frame 67 → 33 ms, 400 → 10 % over 200 pictures 117 → 50, the far form's
  // turn 150 → 83, pans unchanged. W4.)
  const REST_MS = 300;
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  function stir() {
    moving = true;
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      moving = false;
      // (The gesture settled: near or far, decided now, never mid-gesture; then the pictures held
      // while it went on, once the cards have turned.)
      decideFar();
      kickPics();
    }, REST_MS);
  }
  /** Where the view last settled (150 ms after it last moved; and a jump): the size each picture
   * shows is picked for it (`picZoom`), and how near each is (`picsAt`), never mid-gesture (a
   * picture is drawn scaled meanwhile, then the sharper copy fades in; one come near only during
   * the gesture shows its smallest copy until then: W2b fix round, audit M3). Meanwhile only the
   * smallest copies are asked of Rust (`ladder.hold`; wallPics `SettleClock`). Each settle is
   * counted (`picsSettles`): a picture owed a copy asks for it again then (extra round L1). */
  let picZoom = $state(untrack(() => cam.zoom));
  let picsAt = $state.raw<Camera>(untrack(() => cam));
  let picsSettles = $state(0);
  const settling = new SettleClock<Camera>({
    hold: (on) => ladder.hold(on),
    now: () => cam,
    settle: (c) => {
      picZoom = c.zoom;
      picsAt = c;
      looseAt = c;
      picsSettles++;
    },
  });
  /** The view settled (or jumped) at `c`: the pictures' sizes picked for it. */
  function picsSettle(c: Camera) {
    settling.at(c);
  }
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** A camera you moved: shown now, saved once it rests (400 ms). */
  function moveTo(c: Camera, save = true) {
    cam = c;
    stir();
    // (Where they are too: a picture come near asks for its own size, one gone far for less.)
    settling.moved(live);
    maybeRecull();
    // (Nor while the Wall's own tour shows: its moves are never saved, the view you had is put
    // back as it closes.)
    if (!save || wallTour.attached) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      void wall.saveCamera(board, cam);
    }, 400);
  }
  let easing = 0;
  /** Where a glide under way must end if it is stopped on its way (the Wall's own tour gliding
   * home: never left half-way between its view and yours, audit M6). */
  const landing = new Landing();
  /** Stops a glide under way (a gesture, a zoom button, another glide): one that must end where
   * it was going is put there first. */
  function stopEase() {
    cancelAnimationFrame(easing);
    const l = landing.take();
    if (l) moveTo(l, false);
  }
  /** Eases the camera to `to` over `ms` (the docked Wall's first opening; Fit, 100 %). */
  function easeTo(to: Camera, ms = 320, save = true): Promise<void> {
    stopEase();
    const from = cam;
    if (reduce.matches || ms <= 0) return Promise.resolve(moveTo(to, save));
    const size = { w: stageW, h: stageH };
    const t0 = performance.now();
    return new Promise((done) => {
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        const e = 1 - Math.pow(1 - p, 3.4);
        moveTo(p < 1 ? cameraBetween(from, to, e, size) : to, save && p >= 1);
        if (p < 1) easing = requestAnimationFrame(step);
        else done();
      };
      easing = requestAnimationFrame(step);
    });
  }

  // ---- The paper ----
  // Its grain lines up with the board's look as the Wall shows (`paperRef`: the camera then;
  // `paperBase`: the look's own corner from the stage's), then moves with the pan.
  let paperRef = $state.raw<Camera>(untrack(() => cam));
  let paperBase = $state.raw<Point>({ x: 0, y: 0 });
  function lineBase() {
    const shell = stage?.closest(".shell")?.getBoundingClientRect();
    const r = stage?.getBoundingClientRect();
    if (shell && r) paperBase = { x: shell.left - r.left, y: shell.top - r.top };
  }
  function linePaper(c: Camera) {
    lineBase();
    paperRef = c;
  }
  $effect(() => {
    if (live && stage) untrack(() => linePaper(cam));
  });
  // (The stage moved with what is above it, the top settling as it shows: the grain stays lined
  // up with the look's.)
  $effect(() => {
    void stageW;
    void stageH;
    if (live) untrack(lineBase);
  });
  /** How far the menus' room reaches up over the stage: to the board's top (over the path bar). */
  let menusAbove = $state(0);
  $effect(() => {
    void stageW;
    void stageH;
    if (!live) return;
    untrack(() => {
      const r = stage?.getBoundingClientRect();
      const col = stage?.closest(".board-col")?.getBoundingClientRect();
      menusAbove = r && col ? Math.max(0, Math.round(r.top - col.top)) : 0;
    });
  });
  // (A menu open: the board's box is drawn over the path bar, its menu rising over it, and the
  // corner's controls step aside, as for a menu on the board (lib/cornerAside): it may reach down
  // to them.)
  $effect(() => {
    if (!live) return;
    const open = menus.list.length > 0;
    wallUi.menusUp = open;
    const letGo = open ? untrack(() => holdCorner(stage)) : null;
    return () => {
      wallUi.menusUp = false;
      letGo?.();
    };
  });
  let pan = $derived({ x: paperBase.x + cam.x - paperRef.x, y: paperBase.y + cam.y - paperRef.y });

  // ---- Near or far ----
  // Below 50 % (with room either side: wallPick `farForm`) the cards draw in their far form. It is
  // decided once a gesture settles, never mid-gesture; then the cards drawn change form a few a
  // frame, nearest the middle first, each cross-fading (WallNote).
  let far = $state(untrack(() => farForm(cam.zoom, false)));
  /** The far form's title size, and its lines (0: a map, the title on hover), for the zoom it was
   * decided at. */
  let farPx = $state(untrack(() => farTitle(cam.zoom)));
  let farRows = $state(untrack(() => farLines(cam.zoom)));
  /** The cards' edge band (world px: 6 on screen), for the zoom the last gesture settled at. */
  let edgePx = $state(untrack(() => edgeBand(cam.zoom)));
  /** The form each card drawn is in now: far or near, and its far title's size and lines. (Each
   * card follows its own entry: a card turned is the only one looked at again, never every card
   * drawn, which was most of the far form's turn: W4. Its title's size its own too, changed with
   * its form a few a frame, never on every card in the settle's frame: W4b.) */
  const forms = new SvelteMap<number, CardForm>();
  /** The form decided last: far or near (`f`), with the far title's size and lines then. */
  const formNow = (f: boolean): CardForm => ({ far: f, px: farPx, rows: farRows });
  function setForms(list: Iterable<number>, f: boolean | CardForm) {
    const to = typeof f === "boolean" ? formNow(f) : f;
    for (const id of list) if (!sameForm(forms.get(id), to)) forms.set(id, to);
  }
  /** A card drawn in its far form now (a note whose title waits to be typed never is). */
  const isFar = (id: number) => (forms.get(id)?.far ?? far) && store.fresh !== id;
  /** Cards drawn whose form is to change, nearest the middle first. */
  let converting: number[] = [];
  function decideFar() {
    if (!stageW || extra.size) return;
    edgePx = edgeBand(cam.zoom);
    // (The threads' marks for the zoom it settled at: a thread at 25 % still reads.)
    threadInk = inkAt(cam.zoom);
    // (Every settle looks at every card drawn, whatever it decided: far still at another size, the
    // cards' titles change too; near still, those made far while a zoom out went on that came back
    // before it settled turn back (fix round, audit M3). A cheap look when none differ.)
    const mid = middleWorld();
    const { to, turn } = atSettle(shownIds, (id) => forms.get(id), cam.zoom, far, (id) => distance(id, mid));
    if (to.far) {
      farPx = to.px;
      farRows = to.rows;
    }
    far = to.far;
    converting = turn;
    // (The cards start turning a frame later: the frame the settle itself is drawn in (every card's
    // band, the zones' names, the threads' marks for the new zoom) stays its own. W4b.)
    if (converting.length) {
      cancelAnimationFrame(pumping);
      pumping = requestAnimationFrame(() => (pumping = requestAnimationFrame(pump)));
    }
  }

  // ---- Drawn: near the view only ----
  /** Each card's height as drawn now (world px), and as a whole note (the far form is shorter: the
   * culling keeps the note's own, so a card coming into view as it turns back is drawn). */
  const drawnH = new Map<number, number>();
  const nearH = new Map<number, number>();
  // (Never measured, here or on the board: guessed from its lines, so a zone round a short note
  // counts it and carries it. Audit L2.)
  // (One pulled longer: as tall as that, at least. Its height first: few are, and this is asked of
  // every note as the view moves.)
  const pulledH = (id: number) => {
    const h = spots.get(id)?.h ?? 0;
    return h > 0 && pulls(id) ? h : 0;
  };
  const hOf = (id: number) => nearH.get(id) ?? Math.max(pulledH(id), lastHeights.get(id) ?? cardGuessH(store.itemsByNote.peek(id)?.length ?? null));
  const shownH = (id: number) => drawnH.get(id) ?? hOf(id);
  let grid = new CullGrid<number>();
  let shownIds = $state.raw<ReadonlySet<number>>(new Set());
  /** Drawn whatever the view (gliding). */
  let extra = new Set<number>();
  let culledAt: Camera | null = null;
  let pending: number[] = [];
  /** How many of `pending`, from its head, are in view. */
  let pendingView = 0;
  let pumping = 0;
  const size = () => ({ w: stageW, h: stageH });
  const middleWorld = (): Point => ({ x: (stageW / 2 - cam.x) / cam.zoom, y: (stageH / 2 - cam.y) / cam.zoom });
  function distance(id: number, mid: Point): number {
    const p = spots.get(id);
    return p ? Math.hypot(p.x + p.w / 2 - mid.x, p.y - mid.y) : Infinity;
  }
  $effect(() => {
    const s = spots;
    const list = cards;
    untrack(() => {
      const g = new CullGrid<number>();
      for (const id of list) {
        const p = s.get(id);
        if (p) g.set(id, { x: p.x, y: p.y, w: p.w, h: hOf(id) });
      }
      grid = g;
      recull();
    });
  });
  /** Looked at again once the view has moved a quarter of a screen, or zoomed a tenth. */
  function maybeRecull() {
    const c = culledAt;
    if (!c || Math.abs(cam.zoom / c.zoom - 1) > 0.1 || Math.abs(cam.x - c.x) > stageW / 4 || Math.abs(cam.y - c.y) > stageH / 4) recull();
  }
  /** What is drawn: the gliding cards at once (`extra`), then what is in view and the half screen
   * round it a few a frame, nearest the middle first (`cullPlan`); kept while within a screen (and
   * a card whose menu is open, wherever it is). While cards glide, nothing more is made: those
   * frames are the glide's. */
  function recull() {
    if (stageW <= 0 || stageH <= 0) return;
    culledAt = cam;
    looseAt = cam;
    const sz = size();
    const mid = middleWorld();
    const plan = cullPlan({
      shown: shownIds,
      inView: grid.query(viewBox(cam, sz, 0)),
      want: grid.query(viewBox(cam, sz, NEAR)),
      keep: grid.query(viewBox(cam, sz, NEAR * 2)),
      // (Kept too, wherever they are: a card whose menu is open, and the cards a drag carries,
      // the view panning under them.)
      // (The cards a drag carries stay drawn, those drawn already: a zone carrying forty notes,
      // most out of view, never makes them all in one frame as it lands.)
      // (And the note being written in: never taken off with its words half typed.)
      extra: menus.list.length || shift || writer ? new Set([...extra, ...(writer ? [writer.id] : []), ...(menus.list.length ? menus.notes : []), ...noteKeys(shift?.ids ?? []).filter((id) => shownIds.has(id))]) : extra,
      far: (id) => distance(id, mid),
    });
    pending = plan.pending;
    pendingView = plan.inView;
    setShown(plan.next);
    if ((pending.length || converting.length) && !pumping && !extra.size) pumping = requestAnimationFrame(pump);
  }
  /** One frame's cards: those in view first, then the cards changing form, then the ring round
   * the view; each made there and then (`flushSync`) and timed, more while the frame has time. */
  function pump() {
    pumping = 0;
    if (extra.size) return;
    const t0 = performance.now();
    let made = 0;
    while (pending.length || converting.length) {
      const kind = pendingView > 0 ? "view" : converting.length ? "turn" : "ring";
      // (A note turned back from its far form: one a frame, it is a whole note made at once. A far
      // form fading in over its note: a few a frame, each fading is a layer of its own.)
      const lightNow = kind === "turn" ? far : farForm(cam.zoom, far);
      const cap = lightNow ? (kind === "turn" ? TURN_FAR_BATCH : FAR_BATCH) : kind === "view" ? VIEW_BATCH : NEAR_BATCH;
      if (made >= cap || (made > 0 && performance.now() - t0 > FRAME_BUDGET)) break;
      if (kind === "turn") {
        const id = converting.shift()!;
        if (shownIds.has(id)) setForms([id], far);
      } else {
        const id = pending.shift()!;
        if (kind === "view") pendingView--;
        // (A card coming into view while the zoom moves is made in the form the zoom asks for
        // now, its far title at that zoom's size: zooming out of a big Wall, the cards coming in
        // are far ones, never whole notes turned far a moment later. Those already drawn change
        // only once it settles.)
        setForms([id], formAt(cam.zoom, far));
        setShown(new Set(shownIds).add(id));
      }
      flushSync();
      made++;
    }
    if (pending.length || converting.length) pumping = requestAnimationFrame(pump);
    // (All made: the pictures held for them come now.)
    else kickPics();
  }
  function setShown(next: Set<number>) {
    if (next.size === shownIds.size && [...next].every((id) => shownIds.has(id))) return;
    shownIds = next;
  }
  $effect(() => {
    void stageW;
    void stageH;
    untrack(() => recull());
  });

  // Each card's height, measured as it lays out (world px: the layout's own, before the camera).
  const slotEls = new Map<number, HTMLElement>();
  const sizes = new ResizeObserver((es) => {
    for (const e of es) {
      const el = e.target as HTMLElement;
      const id = Number(el.dataset.wallNote);
      // (Gliding back at the columns' width: not its height on the Wall.)
      if (landW.has(id)) continue;
      const h = e.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight;
      if (!id || !h || drawnH.get(id) === h) continue;
      drawnH.set(id, h);
      // (Its threads meet it where it is drawn now, far form too.)
      if (linkRows.length) remeasured();
      // (Its height as a whole note: the far form alone is shorter.)
      if (el.querySelector(":scope > .far")) continue;
      nearH.set(id, h);
      if (zoneRows.length) remeasured();
      const p = spots.get(id);
      if (p) grid.set(id, { x: p.x, y: p.y, w: p.w, h });
    }
  });
  function slot(node: HTMLElement, id: number) {
    slotEls.set(id, node);
    sizes.observe(node);
    return {
      destroy() {
        sizes.unobserve(node);
        if (slotEls.get(id) === node) slotEls.delete(id);
      },
    };
  }

  // ---- Its words and zones: drawn, measured ----
  /** Their holders (by row id; "" for words or a zone just made, not written yet). */
  const looseEls = new Map<string, HTMLElement>();
  /** Words' boxes as laid out (world px: their width when they have none of their own, their
   * height always). */
  const looseSize = new Map<string, { w: number; h: number }>();
  /** Bumped (at most once a frame) as cards and words are measured anew: what the zones count is
   * looked at again. */
  let measured = $state(0);
  let measuring = 0;
  const remeasured = () => void (measuring ||= requestAnimationFrame(() => ((measuring = 0), measured++)));
  const looseSizes = new ResizeObserver((es) => {
    for (const e of es) {
      const el = e.target as HTMLElement;
      const id = el.dataset.wallThing === "new" ? "" : (el.dataset.wallThing ?? "");
      const b = e.borderBoxSize?.[0];
      const w = b?.inlineSize ?? el.offsetWidth;
      const h = b?.blockSize ?? el.offsetHeight;
      const was = looseSize.get(id);
      if (was && was.w === w && was.h === h) continue;
      looseSize.set(id, { w, h });
      remeasured();
    }
  });
  function trackLoose(node: HTMLElement, id: string) {
    looseEls.set(id, node);
    if (node.classList.contains("words")) looseSizes.observe(node);
    return {
      destroy() {
        looseSizes.unobserve(node);
        if (looseEls.get(id) === node) looseEls.delete(id);
      },
    };
  }
  /** The outlines of the zones selected (and of a new one being named), drawn above the cards:
   * their holders by row id ("" for the new one). */
  const selEls = new Map<string, HTMLElement>();
  function trackSel(node: HTMLElement, id: string) {
    selEls.set(id, node);
    return {
      destroy() {
        if (selEls.get(id) === node) selEls.delete(id);
      },
    };
  }
  /** A zone's name typed far away, over the cards (WallZone's own field, there): the name put in,
   * all of it selected, the keyboard taken; Enter or Esc end it, and so do a click away and the
   * Wall going with it, once (wallLoose `typingEnds`). */
  function nameField(node: HTMLInputElement, o: { text: string; onEnd: (name: string) => void }) {
    node.value = o.text;
    node.focus({ preventScroll: true });
    node.select();
    const typing = typingEnds(node, { kind: () => "zone", read: () => node.value, onEnd: (n) => o.onEnd(n), windowHasFocus: () => document.hasFocus() });
    typingEnd = typing.end;
    return typing;
  }
  /** Far away, the zones' names in the words' way (a heading at a zone's top grows as its name
   * does: audit M3): those drawn on their zone's edge, and the words still drawn over them. */
  const NO_LABELS = { edged: new Set<string>(), lifted: new Set<string>() };
  let overLabels = $derived.by(() => {
    if (!far) return NO_LABELS;
    const zones = looseDrawn.zones.filter((r) => r.text || edit?.id === r.id).map((r) => ({ id: r.id, box: looseBox(r) }));
    return farLabels(zones, looseDrawn.words.map((r) => ({ id: r.id, box: looseBox(r) })), farPx);
  });
  /** Far away, the zones' names drawn over the cards (by row id): moved with their zones by hand. */
  const labelEls = new Map<string, HTMLElement>();
  function trackLabel(node: HTMLElement, id: string) {
    labelEls.set(id, node);
    return {
      destroy() {
        if (labelEls.get(id) === node) labelEls.delete(id);
      },
    };
  }
  /** A words row's, a zone's or a picture's box (world px) as drawn now, its nudges with it. A
   * turned picture's is the upright box round it (W7: what it is culled, snapped, lassoed, aligned,
   * packed and threaded by). */
  function looseBox(r: Pick<WallItem, "id" | "kind" | "x" | "y" | "w" | "h" | "text" | "style"> & { rotation?: number }): Box {
    const n = nudges.offset(r.id);
    if (r.kind !== "words") {
      const b = { x: r.x + n.x, y: r.y + n.y, w: r.w, h: r.h };
      return r.kind === "picture" && r.rotation ? turnedBox(b, r.rotation) : b;
    }
    const m = looseSize.get(r.id);
    const g = m ? null : wordsGuess(r);
    return { x: r.x + n.x, y: r.y + n.y, w: r.w > 0 ? r.w : (m?.w ?? g!.w), h: m?.h ?? g!.h };
  }
  /** A picture's own box (world px) as drawn now, before its turn, its nudges with it. */
  function spotBox(r: WallItem): Box {
    const n = nudges.offset(r.id);
    return { x: r.x + n.x, y: r.y + n.y, w: r.w, h: r.h };
  }
  /** The camera the words and zones drawn were last looked at for (with the notes: `recull`). */
  let looseAt = $state.raw<Camera>(untrack(() => cam));
  /** The words and zones drawn: those near the view (they are few and light: all at once), and
   * whatever is selected, typed in or moving. */
  let looseDrawn = $derived.by(() => {
    void measured;
    const near = stageW > 0 ? viewBox(looseAt, { w: stageW, h: stageH }, NEAR * 2) : null;
    const keep = (r: WallItem) => !near || meets(near, untrack(() => looseBox(r))) || selected.has(r.id) || edit?.id === r.id || closing?.id === r.id;
    return { zones: zoneRows.filter(keep), words: wordsRows.filter(keep) };
  });
  /** Its pictures to draw: those within two screens of the view (`looseAt`: looked at again as the
   * view moves on a quarter of a screen), and whatever is selected; each with how near it is to
   * where the view last settled (`picsAt`: its own size within a screen, else its smallest; wallPics
   * `picTier`, audit M3), how far from that view's middle (their files asked for nearest first),
   * and whether it is in view. */
  let picsWas: PicNear[] = [];
  let picsWanted = $derived.by(() => (picsWas = keptItems(picsWas, picsNear(pictureRows, looseAt, picsAt, { w: stageW, h: stageH }, selected), (p) => p.row.id, (a, b) => a.row === b.row && a.tier === b.tier && a.rank === b.rank && a.view === b.view)));
  /** The pictures made on the page: those in view at once (and the selected), the rest a few a
   * frame, nearest first (a pan into a wall of pictures never makes a hundred in one frame); those
   * no longer wanted let go at once. The rest wait while a gesture goes on and while cards are
   * made or turn (`picsHold`), so pictures never come in the frames the cards' new forms do;
   * meanwhile only those come into view are made, a few a frame (never a hole). W4b. */
  let picsOn = $state.raw<ReadonlySet<string>>(new Set());
  let picQueue: string[] = [];
  let picPumping = 0;
  /** Pictures made a frame, beyond those in view (each a few ms at a slow CPU). */
  const PIC_BATCH = 4;
  $effect(() => {
    const want = picsWanted;
    untrack(() => {
      const ids = new Set(want.map((p) => p.row.id));
      const next = new Set([...picsOn].filter((id) => ids.has(id)));
      for (const p of want) if (p.view || selected.has(p.row.id)) next.add(p.row.id);
      picQueue = want
        .filter((p) => !next.has(p.row.id))
        .sort((a, b) => a.rank - b.rank)
        .map((p) => p.row.id);
      if (next.size !== picsOn.size || [...next].some((id) => !picsOn.has(id))) picsOn = next;
      kickPics();
    });
  });
  /** The pictures out of view wait: a gesture goes on (`moving`), or cards are made or turn. */
  const picsHold = () => ({ moving, busy: pumping !== 0 || pending.length > 0 || converting.length > 0 });
  function kickPics() {
    if (picQueue.length && !picPumping && !gone) picPumping = requestAnimationFrame(pumpPics);
  }
  function pumpPics() {
    picPumping = 0;
    if (!picQueue.length || gone) return;
    // (Held: only those come into view since, a few a frame as ever, looked at again each frame
    // while the gesture goes on; the rest once it rests, the cards made: `kickPics` from the settle
    // and the pump's end. wallPace `picsStep`.)
    const view = viewBox(cam, size(), 0);
    const { make, again } = picsStep(
      picQueue,
      picsHold(),
      (id) => {
        const r = wall.byId.get(id);
        return !!r && meets(view, r);
      },
      PIC_BATCH,
    );
    if (make.length) {
      const next = new Set(picsOn);
      for (const id of make) next.add(id);
      picQueue = picQueue.filter((id) => !next.has(id));
      picsOn = next;
    }
    if (again) picPumping = requestAnimationFrame(pumpPics);
  }
  /** Its pictures drawn now. */
  let picsDrawnWas: PicNear[] = [];
  let picsDrawn = $derived((picsDrawnWas = keptList(picsDrawnWas, picsWanted.filter((p) => picsOn.has(p.row.id)))));
  /** What each zone holds, as its name line says it ("2 notes · 7 pictures"): the notes and the
   * pictures wholly inside it. */
  let holds = $derived.by(() => {
    void measured;
    if (!zoneRows.length) return new Map<string, string>();
    const notes: Box[] = [];
    for (const id of cards) {
      const s = spots.get(id);
      if (s) notes.push({ x: s.x, y: s.y, w: s.w, h: untrack(() => hOf(id)) });
    }
    // (Their places only: a picture's new look counts nothing again.)
    void picPlaces;
    const pics = untrack(() => pictureRows.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h })));
    return new Map(
      zoneRows.map((z) => {
        const h = zoneHolds(z, notes, pics);
        return [z.id, [h.notes ? t("{n} notes", { n: h.notes }) : "", h.pictures ? t("{n} pictures", { n: h.pictures }) : ""].filter(Boolean).join(" · ")];
      }),
    );
  });

  /** The gestures held now (wallGesture `heldPress`), each until it ends. */
  const presses = new Set<Held<PointerEvent>>();
  /** Taken off the page (an end written after it reads nothing of it). */
  let gone = false;
  onDestroy(() => {
    // (A gesture still held: let go where it was last seen, as Alt+Tab does, so the page's keys it
    // holds (`store.carrying`) never stay held with no Wall to give them back. Fix audit H3.)
    for (const h of [...presses]) h.letGo();
    gone = true;
    sizes.disconnect();
    looseSizes.disconnect();
    cancelAnimationFrame(measuring);
    cancelAnimationFrame(pumping);
    cancelAnimationFrame(picPumping);
    cancelAnimationFrame(easing);
    cancelAnimationFrame(dragFrame);
    cancelAnimationFrame(clockFrame);
    cancelAnimationFrame(pickFrame);
    clearTimeout(restTimer);
    clearTimeout(hoverOff);
    if (threadFrom) wallUi.threadPicked = false;
    // (A gesture cut short by the Wall going: the bigger copies are asked again.)
    settling.stop();
    // (A view moved just before another place opened: saved now, never lost.)
    if (saveTimer !== undefined) void wall.saveCamera(board, cam);
    clearTimeout(saveTimer);
    // (Nudges not yet written: written now. Words or a zone's name typed in: ended and written by
    // their own box as it goes (wallLoose `typingEnds`, audit H1); here, only the keyboard let go.)
    if (nudges.busy) void nudges.commit();
    if (keySizes.pending) void keySizes.commit();
    if (edit) keysHere();
    stopGlides();
  });

  // ---- The glides between the columns and the Wall ----
  let glides: Animation[] = [];
  /** The notes gliding back to the columns that are another size there: their width there
   * (wallView `landsAs`), until they are there. */
  let landW = $state.raw<ReadonlyMap<number, number>>(new Map());
  /** The notes gliding in from the columns: never longer than there until they land. */
  const NONE: ReadonlySet<number> = new Set();
  let shorts = $state.raw(NONE);
  /** Each one as it was on the Wall, fading out over it as it goes (never a card of the page's:
   * out of reach, read by no one). */
  let ghosts: HTMLElement[] = [];
  const MORPH_MS = 160;
  /** How many of them are made what they land as in a frame. */
  const TURN_BATCH = 3;
  /** The Wall's paper fading off the board's own, on the way back. */
  const PAPER_MS = 260;
  function wallGhost(el: HTMLElement, w: number, s: number): HTMLElement | null {
    const form = el.querySelector<HTMLElement>(":scope > .near:not([data-away])");
    if (!form) return null;
    const g = form.cloneNode(true) as HTMLElement;
    g.inert = true;
    g.setAttribute("aria-hidden", "true");
    g.setAttribute("data-leaving", "");
    for (const n of [g, ...g.querySelectorAll("[id], [data-drop-note]")]) for (const a of ["id", "data-drop-note"]) n.removeAttribute(a);
    Object.assign(g.style, { position: "absolute", left: "0", top: "0", width: `${w}px`, transformOrigin: "0 0", transform: `scale(${1 / s})`, pointerEvents: "none" });
    return g;
  }
  /** Each glide's turn: one stopped (cut short) goes no further after a wait. */
  let glideRun = 0;
  function stopGlides() {
    glideRun++;
    for (const a of glides) a.cancel();
    glides = [];
    for (const g of ghosts) g.remove();
    ghosts = [];
    if (landW.size) landW = new Map();
    if (shorts.size) shorts = NONE;
    threadsUi?.reset();
  }
  /** The stage's box on the page. */
  function stageRect(): StageRect | null {
    const r = stage?.getBoundingClientRect();
    return r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
  }
  // (One let go already never ends: its `finished` is a new promise, kept waiting.)
  const whenDone = (list: Animation[]) => Promise.all(list.filter((a) => a.playState !== "idle").map((a) => a.finished.catch(() => {}))).then(() => {});

  async function glideIn(sp: BoardSpots | null, first: boolean, lost = 0) {
    stopGlides();
    const r = stageRect();
    if (!r) return;
    // (How it was reached, for the Wall's own tour (wallTourStart.ts): a thread lit, a note shown
    // (a put's Show) or words or a zone found, else a plain turn. Read now: each is taken as the
    // glide ends.)
    const g = store.glow;
    const how: WallReach = wallUi.light?.board === board ? "thread" : wallUi.seek?.board === board || (!!g && !g.stay && spots.has(g.id) && Date.now() - g.at < 1000) ? "show" : "turn";
    const sz = { w: r.width, h: r.height };
    // (A Wall made in the very update its turn folds a long Inbox in was measured with that still
    // above it, no height left: taken as none, no card was drawn to glide. 1.5.3 audit B-H1.)
    if (stage) (stageW = stage.clientWidth), (stageH = stage.clientHeight);
    // (The first opening: as the columns show the board, so nothing moves (but up into the room of
    // an Inbox open there, folded now: `lost`). After: where it was left, else what is on it from its top-left corner, as when it opens on its Wall side.)
    const c = sp && first ? columnsCamera(sp, r, lost) : (wall.camera(board) ?? homeCamera(homeBoxes(), store.zoom));
    cam = c;
    picsSettle(c);
    linePaper(c);
    // (The board's keyboard on a card of it in the columns (its head or a line) comes along: the
    // card selected, its outline gliding in with it, and brought into view once landed. Extra
    // audit L2.)
    const f = store.focus;
    const carried = f && cards.includes(f.note) ? f.note : null;
    if (carried != null) {
      threadSel = null;
      selected = new Set([carried]);
    }
    const list = sp
      ? cards.map((id) => {
          const s = spots.get(id);
          return { id, from: columnBox(sp, id, r), to: s ? screenBox(c, s, hOf(id)) : null };
        })
      : [];
    const plan = glidePlan(list, sz);
    // (Made at once: the cards that glide or fade in, else (no columns to come from) what is in
    // view; the rest comes a few a frame once they're there. Those gliding come as the notes they
    // were in the columns; at a far zoom they turn to their far form once they're there.)
    const now = [...plan.glide.map((g) => g.id), ...plan.fade];
    extra = new Set(now.length ? now : grid.query(viewBox(c, sz, 0)));
    // (Those pulled longer come as the columns have them, and grow once they're there.)
    shorts = sp && !reduce.matches ? new Set(plan.glide.map((g) => g.id)) : NONE;
    setForms(extra, sp ? false : far);
    recull();
    // (Its threads wait for the notes to land, then draw: never a thread pointing where a card
    // isn't yet. Reduced motion: there, as the Wall fades in.)
    threadsUi?.hide();
    const run = glideRun;
    await tick();
    if (sp && !reduce.matches) {
      const from = new Map(list.map((n) => [n.id, n.from]));
      for (const g of plan.glide) {
        const el = slotEls.get(g.id);
        const s = spots.get(g.id);
        const f = from.get(g.id);
        if (!el || !s || !f) continue;
        const a = glideTransform(f, s, c);
        glides.push(el.animate([{ transform: `translate(${a.x}px, ${a.y}px) scale(${a.s})` }, { transform: `translate(${s.x}px, ${s.y}px)` }], { duration: GLIDE_MS, delay: g.delay, easing: GLIDE, fill: "backwards" }));
      }
      for (const id of plan.fade) {
        const el = slotEls.get(id);
        if (el) glides.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LOOSE_MS, delay: GLIDE_MS / 2, easing: "ease-out", fill: "backwards" }));
      }
      // (The Wall's own marks, never in the columns, fade in as the notes land.)
      for (const el of [...looseEls.values(), ...selEls.values(), ...labelEls.values()]) glides.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LOOSE_MS, delay: GLIDE_MS / 2, easing: "ease-out", fill: "backwards" }));
    } else if (stage) glides.push(stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }));
    await whenDone(glides);
    glides = [];
    extra = new Set();
    if (run === glideRun) shorts = NONE;
    recull();
    // (Near or far for the zoom it landed at: the cards that glided as notes turn a few a frame.)
    decideFar();
    // (The notes there: the threads in view draw from tail to head, the rest are simply there.)
    if (run === glideRun) void threadsUi?.draw(viewBox(cam, size(), 0));
    // (Docked, the first opening then eases to the card-width zoom, about what was in view. The
    // camera it lands on is kept: the switch pressed is yours, and the next opening is the same.)
    if (first) {
      if (store.win.mode === "docked" && wallUi.narrow && cam.zoom > DOCKED_ZOOM) await easeTo(zoomCamera(cam, DOCKED_ZOOM, size()));
      else void wall.saveCamera(board, cam);
    }
    if (carried != null && run === glideRun && store.focus?.note === carried) revealNote(carried);
    // (The opening is over, the docked ease-out too: the Wall's own tour may start by itself.)
    if (run === glideRun) maybeStart({ board, how, first, narrow: wallUi.narrow, docked: store.win.mode === "docked", cam, current: () => run === glideRun && mine });
  }

  async function glideOut(sp: BoardSpots, was: StageRect | null) {
    stopGlides();
    stopEase();
    const r = stageRect();
    if (!r) return;
    const sz = { w: r.width, h: r.height };
    // (The stage moved with the top as it changed for the columns: the camera makes up for it, so
    // every card starts from where it was seen.)
    let c = cam;
    if (was) c = { ...c, x: c.x + was.left - r.left, y: c.y + was.top - r.top };
    cam = c;
    const list = cards.map((id) => {
      const s = spots.get(id);
      return { id, from: s ? screenBox(c, s, hOf(id)) : null, to: columnBox(sp, id, r, true) };
    });
    // (Seen on the Wall only, not on this board's columns (a visitor): it fades where it is.)
    const plan = glidePlan(list, sz);
    extra = new Set([...plan.glide.map((g) => g.id), ...plan.fade]);
    // (They go back as the notes they are in the columns.)
    const wereFar = new Set(plan.glide.filter((g) => isFar(g.id)).map((g) => g.id));
    setForms(plan.glide.map((g) => g.id), false);
    recull();
    const run = glideRun;
    await tick();
    if (reduce.matches) {
      if (stage) glides.push(stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" }));
    } else {
      // (Its paper fades off the board's own, which is lined up as the columns have it and holds an
      // Inbox open there: neither jumps into place once the notes land.)
      const paper = stage?.querySelector(":scope > .paper");
      if (paper) glides.push(paper.animate([{ opacity: 1 }, { opacity: 0 }], { duration: PAPER_MS, easing: "ease-in-out", fill: "forwards" }));
      // (Its own marks fade as the notes leave for the columns; its threads undraw first, head to
      // tail, so none is left pointing where a card was.)
      for (const el of [...looseEls.values(), ...selEls.values(), ...labelEls.values()]) glides.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LOOSE_MS, easing: "ease-out", fill: "forwards" }));
      const undrawn = threadsUi?.undraw(viewBox(c, sz, 0), UNDRAW_MS);
      // (A note the same on the Wall as there only moves. Another width, or height (its "Then" foot
      // is only there): it is that note from here on, and the card it was fades out over it. Made
      // now, while the threads undraw and nothing moves: in the frame the notes leave, it held them
      // back. No copy of one out of view, or in its far form, which fades off the note itself. Only
      // those that land in view, a few a frame, from the one after the board shows again: all of
      // them in that one, it took 60 ms more at a slow CPU. 1.5.3 audit A-L5.)
      const view: Box = { x: 0, y: 0, w: sz.w, h: sz.h };
      const turned = new Map<number, { w: number; s: number }>();
      const boxes = new Map(list.map((n) => [n.id, n]));
      const veils: Animation[] = [];
      const turning = plan.glide.flatMap((g) => {
        const n = boxes.get(g.id);
        const s = spots.get(g.id);
        const l = s && n?.to && meets(n.to, view) ? landsAs(sp, g.id, s, hOf(g.id)) : null;
        return s && l ? [{ id: g.id, s, l, seen: !wereFar.has(g.id) && !!n?.from && meets(n.from, view) }] : [];
      });
      // (More at a time with many in view, never more than some six frames of it: a big window at a
      // slow CPU stood still 2 s before its notes left. 1.5.3 audit G-L2.)
      const batch = Math.max(TURN_BATCH, Math.ceil(turning.length / 6));
      for (let i = 0; i < turning.length; i += batch) {
        await new Promise((r) => requestAnimationFrame(r));
        if (run !== glideRun) return;
        const copies: HTMLElement[] = [];
        for (const { id, s, l, seen } of turning.slice(i, i + batch)) {
          const el = slotEls.get(id);
          if (!el) continue;
          turned.set(id, l);
          const was = seen ? wallGhost(el, s.w, l.s) : null;
          if (was) copies.push(was), el.appendChild(was);
          // (As wide on screen as it was, until it leaves.)
          const at = `translate(${s.x}px, ${s.y}px) scale(${l.s})`;
          glides.push(el.animate([{ transform: at }, { transform: at }], { duration: 1, fill: "forwards" }));
        }
        ghosts.push(...copies);
        landW = new Map([...turned].map(([id, l]) => [id, l.w]));
        await tick();
        if (run !== glideRun) return;
        // (Unseen under their copies meanwhile.)
        for (const g of copies) {
          const now = g.parentElement?.querySelector(":scope > .near:not([data-leaving])");
          const veil = now?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" });
          if (veil) veils.push(veil), glides.push(veil);
        }
      }
      await undrawn;
      if (run !== glideRun) return;
      const to = new Map(list.map((n) => [n.id, n.to]));
      // (The copies fade once their notes leave.)
      for (const g of ghosts) {
        glides.push(g.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: MORPH_MS, easing: "linear", fill: "forwards" }));
        const now = g.parentElement?.querySelector(":scope > .near:not([data-leaving])");
        if (now) glides.push(now.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MORPH_MS * 0.25, easing: "linear" }));
      }
      for (const a of veils) a.cancel();
      for (const g of plan.glide) {
        const el = slotEls.get(g.id);
        const s = spots.get(g.id);
        const e = to.get(g.id);
        if (!el || !s || !e) continue;
        const l = turned.get(g.id);
        const b = glideTransform(e, l ?? s, c);
        glides.push(el.animate([{ transform: `translate(${s.x}px, ${s.y}px)${l ? ` scale(${l.s})` : ""}` }, { transform: `translate(${b.x}px, ${b.y}px) scale(${b.s})` }], { duration: GLIDE_MS, delay: g.delay, easing: GLIDE, fill: "both" }));
      }
      for (const id of plan.fade) {
        const el = slotEls.get(id);
        if (el) glides.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LOOSE_MS, easing: "ease-out", fill: "forwards" }));
      }
    }
    await whenDone(glides);
  }
  /** How long the threads take to undraw before the notes glide back (ms): short, so Back stays
   * quick. */
  const UNDRAW_MS = 220;

  /** How much of the stage's bottom the dock takes (and the corner's controls, beside it when
   * narrow), with 16 px clear above them: Fit keeps everything above that. */
  function bottomTaken(): number {
    const r = stage?.getBoundingClientRect();
    if (!r) return 0;
    let top = r.bottom;
    const dock = stage?.querySelector<HTMLElement>(".wall-dock");
    const corner = stage?.closest(".shell")?.querySelector<HTMLElement>(".corner");
    for (const el of [dock, corner]) {
      const b = el?.getBoundingClientRect();
      // (Only what is over the stage at its bottom.)
      if (b && b.height && b.left < r.right && b.right > r.left && b.bottom > r.bottom - 120) top = Math.min(top, b.top);
    }
    return r.bottom - top + 16;
  }

  /** Brings an element on the Wall into view: the camera moves just enough ("nearest"), or puts
   * it in the middle ("center") when it isn't wholly in view already; never under the dock. */
  function reveal(el: Element, block: "nearest" | "center" = "nearest") {
    const s = stage?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!s || !r.width) return;
    const m = 24;
    const v = { left: s.left + m, top: s.top + m, right: s.right - m, bottom: s.bottom - Math.max(m, bottomTaken()) };
    if (r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom) return;
    const near = (lo: number, hi: number, a: number, b: number) => (b - a > hi - lo ? lo - a : a < lo ? lo - a : b > hi ? hi - b : 0);
    const dx = block === "center" && r.width <= v.right - v.left ? (v.left + v.right) / 2 - (r.left + r.right) / 2 : near(v.left, v.right, r.left, r.right);
    const dy = block === "center" && r.height <= v.bottom - v.top ? (v.top + v.bottom) / 2 - (r.top + r.bottom) / 2 : near(v.top, v.bottom, r.top, r.bottom);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    void easeTo(panBy(cam, dx, dy), 260);
  }

  /** Brings a note into view by its spot, drawn or not yet (the keyboard on a note out of view, a
   * jump to it): the camera eases to it, and it is drawn as it comes. */
  function revealNote(id: number) {
    const s = spots.get(id);
    if (!s || !stageW) return;
    const el = slotEls.get(id);
    if (el && shownIds.has(id)) return reveal(el, "center");
    const box = screenBox(cam, s, shownH(id));
    const bottom = Math.max(24, bottomTaken());
    // (In view already, about to be drawn: the view stays.)
    if (box.x >= 0 && box.y >= 0 && box.x + box.w <= stageW && box.y + Math.min(box.h, 120) <= stageH - bottom) return;
    const d = revealShift(box, { w: stageW, h: stageH }, bottom);
    void easeTo(panBy(cam, d.x, d.y), 320);
  }
  // (A jump to a note of this Wall (Search, a notification) that isn't drawn: the view goes to it,
  // and it glows as it is drawn.)
  $effect(() => {
    const g = store.glow;
    if (!mine || !g) return;
    untrack(() => {
      if (!g.stay && spots.has(g.id) && !shownIds.has(g.id) && Date.now() - g.at < 1000) revealNote(g.id);
    });
  });

  /** The camera as the Wall's own tour drives it (WallTour): never saved to the board's view. */
  const tourCamera: WallTourCamera = {
    get: () => cam,
    size,
    bottom: () => bottomTaken(),
    ease: (to, ms) => easeTo(to, ms, false),
    set: (to) => {
      stopEase();
      moveTo(to, false);
    },
    home: (to, ms) => {
      const done = easeTo(to, ms, false);
      landing.aim(to);
      return done.then(() => landing.done(to));
    },
    land: () => {
      if (landing.aimed) stopEase();
    },
    flush: () => {
      if (saveTimer === undefined) return;
      clearTimeout(saveTimer);
      saveTimer = undefined;
      void wall.saveCamera(board, cam);
    },
  };
  /** What the tour reads of this Wall (world px), and the picture it selects for its bar. */
  const tourWall: WallTourWall = {
    things: () => {
      const own = new Set(home);
      const notes = cards.flatMap((id) => {
        const s = spots.get(id);
        return s ? [{ id: String(id), box: { x: s.x, y: s.y, w: s.w, h: shownH(id) }, own: own.has(id) }] : [];
      });
      return {
        notes,
        pictures: pictureRows.map((r) => ({ id: r.id, box: looseBox(r) })),
        threads: threads.filter((x) => x.kind === "then").map((x) => ({ id: x.id, box: x.shape.box, a: x.a.box, b: x.b.box, woken: waking.has(x.id) })),
        loose: [...wordsRows, ...zoneRows].map((r) => looseBox(r)),
        words: wordsRows.map((r) => looseBox(r)),
        // (A zone's name line, at the top of its box: its name and its count, at the size drawn.)
        labels: zoneRows.map((r) => {
          const b = looseBox(r);
          const px = far ? farPx : 19;
          const words = (r.text ?? "").length * px * 0.56 + (holds.get(r.id) ?? "").length * px * 0.36;
          return { x: b.x, y: b.y, w: Math.min(b.w, px * 2 + words + px * 0.5), h: px * 2.4 };
        }),
      };
    },
    select: (id) => {
      // (The keyboard's place on the Wall too: it follows the selection, and goes back with it.)
      const was = { things: selected, thread: threadSel, kb, turn };
      threadSel = null;
      selected = new Set<Thing>([id]);
      return () => {
        // (What you had selected, as long as it is still there.)
        const alive = (k: Thing) => (isNote(k) ? cards.includes(k) : wall.byId.get(k)?.board === board);
        selected = new Set([...was.things].filter(alive));
        threadSel = was.thread && threads.some((x) => x.id === was.thread) ? was.thread : null;
        // (Once the selection's own effect has moved it: where it was, if that is still there.)
        void tick().then(() => {
          const k = was.kb;
          kb = !k ? null : k.kind === "thread" ? (threads.some((x) => x.id === k.id) ? k : null) : alive(k.key) ? k : null;
          turn = was.turn;
        });
      };
    },
  };

  // ---- Its hands, while it is the Wall showing ----
  const hands = {
    // (The zoom's buttons and keys wait while the Wall's own tour shows: it drives the camera.)
    step: (dir: 1 | -1) => void (!wallTour.attached && easeTo(stepCamera(cam, dir, size()), 180)),
    actual: () => void (!wallTour.attached && easeTo(zoomCamera(cam, 1, size()), 220)),
    fit: () => {
      if (wallTour.attached) return;
      const boxes: Box[] = [];
      for (const id of cards) {
        const s = spots.get(id);
        if (s) boxes.push({ x: s.x, y: s.y, w: s.w, h: shownH(id) });
      }
      // (Its words, zones and pictures too: everything on it.)
      for (const r of rows) if (r.kind !== "note") boxes.push(looseBox(r));
      void easeTo(fitAbove(boxes, size(), bottomTaken()), 320);
    },
    stage: stageRect,
    view: () => landing.target ?? cam,
    glideIn,
    glideOut,
    reveal,
    revealNote,
    pan: (dx: number, dy: number) => {
      stopEase();
      moveTo(panBy(cam, dx, dy));
    },
    nudge,
    selected: () => selected.size,
    oneNote: () => (selected.size === 1 ? (noteKeys(selected)[0] ?? null) : null),
    deselect: () => {
      if (threadSel) {
        threadSel = null;
        return true;
      }
      if (!selected.size) return false;
      selected = new Set();
      return true;
    },
    newNote: () => newNote(null),
    newWords: () => newWords(),
    newZone: () => newZone(),
    threadOff: () => threadOff(),
    rightPress: (e: PointerEvent) => {
      if (!mine || wallTour.attached) return;
      // (What the veil covers there: the Wall, never a view over it.)
      const under = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x !== e.target);
      if (under && stage?.contains(under)) rightPress(e, under);
    },
    remove: () => {
      // (A thread selected: taken off, ONE step.)
      if (mine && threadSel) {
        const gone = threadSel;
        const after = keysAfterRemoval(new Set(), new Set([gone]));
        void wall.unlink([gone]);
        threadSel = null;
        say(t("Thread removed"));
        after();
        return true;
      }
      return removeLoose();
    },
    edit: (key: "Enter" | "F2" = "Enter") => {
      // (A thread selected: its word, typed at its middle.)
      if (mine && threadSel && !selected.size) {
        editByKeys = true;
        startWord(threadSel);
        return true;
      }
      const [only, ...rest] = selected;
      if (!mine || rest.length || only == null) return false;
      // (A card: into it, W5.)
      if (isNote(only)) return enterNote(only, key);
      // (One picture: the Viewer, as its double-click; it has no name to type.)
      if (wall.byId.get(only)?.kind === "picture") {
        if (key !== "F2") openPicture(only);
        return true;
      }
      editByKeys = true;
      startEdit(only, null);
      return true;
    },
    paste: (text: string) => void paste(text),
    pastePictures: async (files: Blob[]) => {
      if (!mine) return;
      const r = stage?.getBoundingClientRect();
      // (Pasted while words or a zone's name are typed in: that typing ends, written as it is, and
      // the pictures go beside it, or at the pointer over the paper (audit L3).)
      const typed = edit;
      const beside = typed ? { x: typed.x, y: typed.y, w: Math.max(typed.w, WORDS_ROOM.w), h: Math.max(typed.h, WORDS_ROOM.h) } : null;
      if (typed) typingEnd?.();
      const go = pasteGoes({ note: null, pointer: pointer && r ? toWorld(cam, { x: pointer.x - r.left, y: pointer.y - r.top }) : null });
      // (At the pointer: exactly there. Else free room in view, as T's words and Z's zones.)
      if (go.to === "pointer") await addPictures(files, go.at);
      else await addPictures(files, beside ? { x: beside.x + beside.w / 2, y: beside.y + beside.h / 2 } : roomMiddle(), beside ? [beside] : []);
    },
    dropPictures: async (paths: string[], x: number, y: number, exact = true) => {
      const r = stage?.getBoundingClientRect();
      if (!mine || !r) return;
      const at = toWorld(cam, { x: Math.min(Math.max(x, r.left), r.right) - r.left, y: Math.min(Math.max(y, r.top), r.bottom) - r.top });
      // (On the paper: exactly where dropped. On the Wall's dock, a bar or the corner's controls:
      // in free room in view, nearest there (audit L2).)
      await addPictures(paths, at, exact ? null : []);
    },
    pickPictures: async () => {
      if (!mine) return;
      const paths = await store.backend.wallPickPictures().catch(() => [] as string[]);
      if (paths.length) await addPictures(paths, roomMiddle(), []);
    },
    thread: () => !!threadSel,
    walk,
    scroll: (x: -1 | 0 | 1, y: -1 | 0 | 1, far: boolean) => {
      if (!mine) return;
      const dx = -x * (far ? Math.round(stageW / 3) : PAN_STEP);
      const dy = -y * (far ? Math.round(stageH / 3) : PAN_STEP);
      closeMenus();
      if (far) void easeTo(panBy(cam, dx, dy), 200);
      else {
        stopEase();
        moveTo(panBy(cam, dx, dy));
      }
    },
    page: (by: 1 | -1) => {
      if (!mine) return;
      // (Most of a screen, as Page Up / Page Down scroll the board.)
      closeMenus();
      void easeTo(panBy(cam, 0, -by * Math.round(stageH * 0.85)), 220);
    },
    ends: (last: boolean) => {
      if (!mine) return false;
      const list = walkStops();
      if (!list.length) return false;
      keysOn(list[last ? list.length - 1 : 0]);
      return true;
    },
    nudging: () => nudges.busy,
    nudgeHold: (on: boolean) => nudges.hold(on),
    size: (dx: number, dy: number) => sizeByKeys(dx, dy),
    // (A line of the Inbox open over the Wall: no card of it to come out onto. 1.5.3 audit B-L2.)
    out: (id: number) => void (cards.includes(id) && keysOn({ kind: "thing", key: id })),
    menu: () => keyMenu(),
    selectAll: () => {
      if (!mine) return;
      threadSel = null;
      selected = new Set<Thing>([...cards, ...rows.filter((r) => r.kind !== "note").map((r) => r.id)]);
    },
    copy: () => void copySelected(),
    notes: () => readingOrder(cards.flatMap((id) => (spots.has(id) ? [{ id, x: spots.get(id)!.x, y: spots.get(id)!.y }] : []))),
    put: async (id: number) => {
      const taken = cards.map((n) => ({ ...spots.get(n)!, h: shownH(n) }));
      // (Its board's own page: wide and long enough to be read there.)
      const own = store.noteById(id);
      const mid = middleWorld();
      const spot = own && wall.isOwnPage(board, own) ? { ...freeNear({ x: mid.x - PAGE_SPOT.w / 2, y: mid.y - PAGE_SPOT.h / 2, ...PAGE_SPOT }, taken), ...PAGE_SPOT, rotation: 0 } : middleSpot(taken);
      const row = await wall.putOn(board, id, { ...spot, x: Math.round(spot.x), y: Math.round(spot.y) });
      if (!row) return null;
      // (Back at its old spot out of view: the view goes to it. In view: it glows where it is.)
      await tick();
      if (!wholly({ x: row.x, y: row.y, w: row.w, h: shownH(id) })) revealNote(id);
      store.glow = { id, at: Date.now(), stay: true };
      return row;
    },
  };
  /** A visitor's path, as the Calendar writes a line's: its board's (the main board's name first). */
  const notePath = (n: Note): string[] => pathParts(store.places, store.boardFor(n), n.space);
  $effect(() => {
    if (!live) return;
    wallUi.hands = hands;
    return () => {
      if (wallUi.hands === hands) wallUi.hands = null;
      // (Out of sight again: its glides go, so the next showing starts clean.)
      stopGlides();
      extra = new Set();
    };
  });

  // ---- The keys (W5): the Wall without a mouse ----
  // Tab walks its things in reading order (wallA11y `walkList`: each thing's threads right after
  // it). The keyboard is on one thing at a time, and that thing is the selection: its outline is
  // the focus ring. Meanwhile the Wall's own stop (`.keys`, first in its box) has the keyboard,
  // laid over that thing, and says it to a screen reader: its kind as its role, its name, a
  // visitor's board, where its Then threads lead, "Up next"; with nothing, it is the Wall itself.
  // Enter goes into a card (its first line: the board's keys then, keys.ts), Esc back out onto it.
  type KeyStop = Stop<Thing>;
  /** What the keyboard is on (null: the Wall itself). */
  let kb = $state.raw<KeyStop | null>(null);
  // (Two stops that take turns: the one taking a step gets the words and the box, then the
  // keyboard; the other is out of the way (no words, `aria-hidden`, out of Tab's order). So each
  // step is a real move of the keyboard, said with its new kind and name; one stop whose words
  // only changed was often said with nothing. Audit M4.)
  let stopEls = $state<(HTMLElement | undefined)[]>([]);
  let turn = $state<0 | 1>(0);
  let stopEl = $derived(stopEls[turn]);
  /** Is this one of the Wall's own keyboard stops? */
  const isStop = (a: Element | null | undefined): boolean => !!a && stopEls.includes(a as HTMLElement);
  // (It follows the selection: a thing or a thread clicked is where Tab goes on from; of several
  // selected, the one it is on if it is among them.)
  $effect(() => {
    const sel = selected;
    const th = threadSel;
    untrack(() => {
      if (th) {
        if (kb?.kind !== "thread" || kb.id !== th) kb = { kind: "thread", id: th };
      } else if (sel.size === 1) {
        const [k] = sel;
        if (kb?.kind !== "thing" || kb.key !== k) kb = { kind: "thing", key: k };
      } else if (kb && (kb.kind !== "thing" || !sel.has(kb.key))) kb = null;
    });
  });
  /** A thing's name, as its stop and the moves say it. */
  function nameOf(k: Thing): string {
    if (isNote(k)) {
      const n = store.noteById(k);
      return n ? noteTitle(n) : "";
    }
    const r = wall.byId.get(k);
    if (!r) return "";
    if (r.kind === "picture") {
      // (Its file's name, "Pasted picture", else its size: "1920 × 1080".)
      const n = tileName(r);
      return n ? ("file" in n ? n.file : t("Pasted picture")) : r.px_w && r.px_h ? `${r.px_w} × ${r.px_h}` : "";
    }
    return r.text ?? "";
  }
  /** A row's thing (a note's id for a note's row). */
  function thingOfRow(rowId: string): Thing | null {
    const r = wall.byId.get(rowId);
    return r?.kind === "note" ? (r.note_id ?? null) : r ? r.id : null;
  }
  /** The walk now: its things in reading order, each one's threads after it. */
  function walkStops(): KeyStop[] {
    const things: { key: Thing; x: number; y: number }[] = [];
    for (const id of cards) {
      const p = spots.get(id);
      if (p) things.push({ key: id, x: p.x, y: p.y });
    }
    for (const r of rows) if (r.kind !== "note") things.push({ key: r.id, x: r.x, y: r.y });
    const joined = threads.flatMap((x) => {
      const a = thingOfRow(x.from);
      const b = thingOfRow(x.to);
      return a != null && b != null ? [{ id: x.id, from: a, to: b }] : [];
    });
    return walkList(things, joined);
  }
  /** A stop's box (world px). */
  function stopBox(k: KeyStop): Box | null {
    return k.kind === "thing" ? boxOf(k.key) : (threads.find((x) => x.id === k.id)?.shape.box ?? null);
  }
  /** The keyboard on `stop` (null: the Wall itself): it is the selection, brought into view (`show`),
   * and the Wall's stop has the keyboard (a line's focus in a card goes). */
  function keysOn(stop: KeyStop | null, show = true) {
    if (!mine) return;
    store.focus = null;
    if (stop?.kind === "thread") {
      selected = new Set();
      threadSel = stop.id;
    } else {
      threadSel = null;
      selected = stop ? new Set([stop.key]) : new Set();
    }
    kb = stop;
    turn = stopTurn(turn, isStop(document.activeElement));
    if (show && stop) {
      if (stop.kind === "thing" && isNote(stop.key)) revealNote(stop.key);
      else {
        const b = stopBox(stop);
        if (b) revealBox(b);
      }
    }
    void tick().then(() => stopEl?.focus({ preventScroll: true }));
  }
  /** Tab (1) or Shift+Tab (-1): the next or the previous thing; past the last, the dock; before the
   * first, the Wall's own stop; from there, Shift+Tab leaves the Wall (false: the page's Tab). */
  function walk(by: 1 | -1): boolean {
    if (!mine) return false;
    const a = document.activeElement as HTMLElement | null;
    // (From a picture's own stop, its bar showing: Tab goes into the bar first, as into the dock;
    // Tab past its last goes on from the picture. W7.)
    const k = kb;
    if (by > 0 && isStop(a) && k?.kind === "thing" && picBar && barPics.some((r) => r.id === k.key)) {
      const first = picBarEl?.querySelector<HTMLElement>(".bar > .tool:not(:disabled)");
      if (first) {
        first.focus();
        return true;
      }
    }
    const list = walkStops();
    const f = store.focus;
    // (From a line or a control in a card: from that card.)
    const card = a && !isStop(a) ? a.closest<HTMLElement>("[data-wall-note]") : null;
    let at = stopIndex(list, kb);
    if (f && cards.includes(f.note)) at = stopIndex(list, { kind: "thing", key: f.note });
    else if (card && stage?.contains(card)) at = stopIndex(list, { kind: "thing", key: Number(card.dataset.wallNote) });
    // (From the dock, Shift+Tab goes back to the last thing, whatever is selected. Audit M3.)
    at = walkFrom(at, list.length, by, !!a?.closest(".wall-dock") && !!stage?.contains(a));
    const view = viewBox(cam, size(), 0);
    const i = walkTo(list.length, at, by, (j) => {
      const b = stopBox(list[j]);
      return !!b && meets(view, b);
    });
    if (i != null) {
      keysOn(list[i]);
      return true;
    }
    if (by > 0) {
      const first = stage?.querySelector<HTMLElement>(".wall-dock button:not(:disabled)");
      if (!first) return false;
      store.focus = null;
      first.focus();
      return true;
    }
    if (at >= 0 || !isStop(a)) {
      keysOn(null);
      return true;
    }
    return false;
  }
  /** Enter (into its first line; none, or F2: its title typed) on a card; far away, the view goes
   * near it first (100 %, the card in the middle), and Enter again goes in. */
  function enterNote(id: number, key: "Enter" | "F2"): boolean {
    if (!store.noteById(id)) return false;
    const b = drawnBox(id);
    if (isFar(id)) {
      if (b) void easeTo({ zoom: 1, x: Math.round(stageW / 2 - (b.x + b.w / 2)), y: Math.round(Math.max(32, stageH / 2 - Math.min(b.h, stageH * 0.7) / 2) - b.y) }, 320);
      return true;
    }
    if (!shownIds.has(id)) {
      revealNote(id);
      return true;
    }
    const lines = linesOf(id);
    // (The keyboard leaves the Wall's stop: a line's keys are the board's, on nothing but the line.)
    const a = document.activeElement as HTMLElement | null;
    if (isStop(a)) a?.blur();
    // (Only writing in it: into that.)
    if (key === "Enter" && !lines.length && pulls(id) && (spots.get(id)?.h ?? 0) > 0) {
      void write(id, null);
      return true;
    }
    if (key === "F2" || !lines.length) {
      document.querySelector(`${liveNote(id)} .head`)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      return true;
    }
    store.focus = { note: id, item: lines[0].id };
    void tick().then(() => {
      const el = document.querySelector(liveLine(lines[0].id));
      if (el) reveal(el, "nearest");
    });
    return true;
  }
  // (The board's keys gone on from one card of this Wall to another (↓ past a card's last line
  // onto the head of the card below, ↑, ← →): the selection follows, its outline on the card the
  // keys are in. The keys stay the board's, on its head or its line, as on the board: ↓ again
  // goes into its first line, never a nudge of the card; Esc brings them out onto it. Audit M1.)
  // (Kept in step while the Wall is away too, so a card the keys were on in the columns is no
  // change when it comes on: glideIn carries it.)
  let focusWas: number | null = null;
  $effect(() => {
    const f = store.focus;
    const on = mine;
    untrack(() => {
      const was = focusWas;
      focusWas = f?.note ?? null;
      if (!on || !f || was == null || was === f.note || !cards.includes(f.note)) return;
      if (selected.size === 1 && selected.has(f.note) && !threadSel) return;
      threadSel = null;
      selected = new Set([f.note]);
    });
  });
  /** Words, a zone's name or a thread's word typed in from the keys: once it ends, the keyboard is
   * back on the Wall's stop, on it. */
  let editByKeys = false;
  $effect(() => {
    const typing = !!edit || !!threadWord;
    if (typing || !editByKeys) return;
    untrack(() => {
      editByKeys = false;
      const a = document.activeElement;
      if (mine && (!a || a === document.body)) stopEl?.focus({ preventScroll: true });
    });
  });
  /** Things (`things`) and threads (`gone`) the keys are taking off: what puts the keyboard on the
   * next stop of the walk once they are (the one before when they were the last; nothing left,
   * the Wall itself), when the keyboard is on the Wall's stop, or the board's on the head of a card
   * taken off (a visitor: extra audit L1); a mouse's Delete leaves it as it is. Audit L3. */
  function keysAfterRemoval(things: ReadonlySet<Thing>, gone: ReadonlySet<string>): () => void {
    const f = store.focus;
    const head = !!f && f.item == null && things.has(f.note);
    if (!mine || (!isStop(document.activeElement) && !head)) return () => {};
    const list = walkStops();
    const ends = new Map(threads.map((x) => [x.id, [thingOfRow(x.from), thingOfRow(x.to)]]));
    const off = (s: KeyStop) => (s.kind === "thing" ? things.has(s.key) : gone.has(s.id) || (ends.get(s.id) ?? []).some((k) => k != null && things.has(k)));
    const i = nextStanding(list, stopIndex(list, head && f ? { kind: "thing", key: f.note } : kb), off);
    const to = i >= 0 ? list[i] : null;
    return () => keysOn(to);
  }
  /** A point under a box (world px) on the page, kept in the stage: where its menu opens from the
   * keyboard. */
  function under(b: Box): MenuPoint | null {
    const r = stage?.getBoundingClientRect();
    if (!r) return null;
    const x = r.left + cam.x + b.x * cam.zoom;
    const y = r.top + cam.y + (b.y + b.h) * cam.zoom + 6;
    return { x: Math.min(Math.max(x, r.left + 8), r.right - 8), y: Math.min(Math.max(y, r.top + 8), r.bottom - 48) };
  }
  /** Shift+F10 or the Menu key: the menu of what the keyboard is on, opened under it. */
  function keyMenu() {
    const k: KeyStop | null = kb ?? (threadSel ? { kind: "thread", id: threadSel } : selected.size === 1 ? { kind: "thing", key: [...selected][0] } : null);
    if (!mine || !k) return;
    const b = stopBox(k);
    if (k.kind === "thread") {
      openedByKey();
      return openLinkMenu(k.id, b ? under(b) : null, true);
    }
    if (isNote(k.key)) {
      // (Its own menu, at its ⋯ (far away, under it): not drawn, out of view, it comes first.)
      if (!shownIds.has(k.key)) return revealNote(k.key);
      openedByKey();
      askMenu("note", k.key, null);
      return;
    }
    openedByKey();
    openThingMenu(k.key, null, b ? under(b) : null);
  }
  /** Ctrl+D: the words and zones selected copied beside them, ONE step; the copies selected. */
  async function copySelected() {
    if (!mine) return;
    const ids = looseKeys(selected).filter((id) => ["words", "zone"].includes(wall.byId.get(id)?.kind ?? ""));
    if (!ids.length) return;
    const by = Math.round(24 / cam.zoom);
    const made = await wall.copy(ids, by, by);
    if (made.length) {
      selected = new Set(made.map((r) => r.id));
      // (The copies have the same words as what they copy: the stop's words don't change, so it
      // is said. Audit L2.)
      say(t("Duplicated"));
    }
  }
  // Ctrl+arrows: the size of the one thing selected (wallA11y `keySize`), shown at once, written
  // as ONE step once the keys rest (`KeySizes`, as the arrows' nudges).
  /** A thing drawn at a box changed by the keys (null: as its row has it again). */
  function drawSized(id: Thing, b: Box | null) {
    if (isNote(id)) {
      // (Its height by the keys: pulled longer, its writing shows as it goes.)
      const h = spots.get(id)?.h ?? 0;
      if (!b) pulling = pulling?.id === id ? null : pulling;
      else if (b.h !== shownH(id) && (b.h > linesH(id) || h > 0)) pulling = { id, h: pulledTo(b.h, linesH(id)) };
      return placeSlot(id, b?.w ?? spots.get(id)?.w);
    }
    const el = looseEls.get(id);
    const r = wall.byId.get(id);
    if (!el || !r) return;
    if (r.kind === "words") {
      el.style.maxWidth = b ? "none" : "";
      el.style.width = b ? `${b.w}px` : r.w > 0 ? `${r.w}px` : "";
      followThing(id, b ?? looseBox(r));
      return;
    }
    // (A picture's own box, before its turn: a turned one is sized in its own frame, its top-left
    // as its row has it, never by the upright box round it.)
    const box = b ?? (r.kind === "picture" ? spotBox(r) : looseBox(r));
    for (const x of [el, selEls.get(id)]) {
      if (!x) continue;
      x.style.width = `${box.w}px`;
      x.style.height = `${box.h}px`;
    }
    const label = labelEls.get(id);
    if (label) label.style.maxWidth = `${box.w}px`;
    if (r.kind === "picture" && r.rotation) followThing(id, turnedBox(box, r.rotation), { deg: r.rotation, w: box.w, h: box.h });
    else followThing(id, box);
  }
  const keySizes = new KeySizes<Thing>({
    show: drawSized,
    back: (id) => drawSized(id, null),
    write: async (id, _from, to) => {
      await nudges.commit();
      const [row] = await rowsOfThings([id]);
      // (A drop still being written is in the row first, as for the nudges: the size sends the
      // whole spot, and would put the thing back where it was before the drop.)
      await wall.answered();
      const r = row ? wall.byId.get(row) : undefined;
      if (!row || !r) return false;
      const h = r.kind === "note" && pulling?.id === id ? { h: pulledTo(to.h, linesH(id as number)) } : {};
      const ok = await wall.resize(row, r.kind === "note" || r.kind === "words" ? { w: Math.round(to.w), ...h } : { w: Math.round(to.w), h: Math.round(to.h) });
      if (r.kind === "words") {
        const el = looseEls.get(r.id);
        if (el) el.style.maxWidth = "";
      }
      if (r.kind === "note" && pulling?.id === id) pulling = null;
      if (ok) say(t("{name} resized", { name: shortText(nameOf(id), 60) }));
      return ok;
    },
  });
  /** What a thing's size keeps to, by its kind. */
  function sizeRules(k: Thing): SizeRules | null {
    if (isNote(k)) return { kind: "note", min: { w: NOTE_MIN_W, h: pulls(k) ? linesH(k) : 0 }, max: { w: NOTE_MAX_W, h: pulls(k) && !isFar(k) ? PULL_MAX : 0 } };
    const r = wall.byId.get(k);
    if (r?.kind === "words") return { kind: "words", min: { w: WORDS_MIN_W, h: 0 }, max: { w: WORDS_MAX_W, h: 0 } };
    if (r?.kind === "zone") return { kind: "zone", min: ZONE_MIN, max: { w: 40000, h: 40000 } };
    if (r?.kind === "picture") return { kind: "picture", min: { w: 24, h: 24 }, max: { w: 20000, h: 20000 } };
    return null;
  }
  function sizeByKeys(dx: number, dy: number) {
    if (!mine || selected.size !== 1 || dragging) return;
    const [k] = selected;
    const rules = sizeRules(k);
    const r = isNote(k) ? undefined : wall.byId.get(k);
    const now = keySizes.drawn(k) ?? (r?.kind === "picture" && r.board === board ? spotBox(r) : boxOf(k));
    if (!rules || !now) return;
    if (nudges.busy) void nudges.commit();
    keySizes.add(k, now, (b: Box) => keySize(b, dx, dy, rules));
  }
  /** Said politely as things move, change size or go (the words only: never where). */
  // (Its text set on the polite region itself, never Svelte's: a state set a moment after a write
  // ran the Wall's whole update again in a frame of its own, 55–65 ms on a big Wall at a slow CPU.
  // W7 fix round.)
  let saidEl = $state<HTMLElement>();
  let saidTimer: ReturnType<typeof setTimeout> | undefined;
  function say(words: string) {
    if (!mine || !words || !saidEl) return;
    clearTimeout(saidTimer);
    const el = saidEl;
    el.textContent = "";
    saidTimer = setTimeout(() => (el.textContent = words), 120);
  }
  $effect(() => () => clearTimeout(saidTimer));
  /** Its name, as the path bar ends. */
  let wallTitle = $derived.by(() => {
    const space = wall.spaceOf(board);
    if (/^main:/.test(board)) return space ? mainBoardName(space) : "";
    return store.places.find((p) => String(p.id) === board)?.name ?? "";
  });
  /** What the Wall's stop says, and where it is (stage px; null: over the whole Wall). */
  let kbWords = $derived.by((): { role: string; label: string } => {
    const k = kb;
    if (!k) return { role: kindWord("wall"), label: [wallTitle, t("{n} things on the wall", { n: cards.length + rows.filter((r) => r.kind !== "note").length })].filter(Boolean).join(", ") };
    if (k.kind === "thread") {
      const x = threads.find((y) => y.id === k.id);
      const name = (rowId: string) => {
        const th = thingOfRow(rowId);
        return th == null ? "" : nameOf(th);
      };
      return { role: kindWord("thread"), label: x ? threadLabel({ from: name(x.from), to: name(x.to), then: x.kind === "then", word: x.label, waking: waking.has(x.id) }) : "" };
    }
    if (isNote(k.key)) {
      const n = store.noteById(k.key);
      if (!n) return { role: kindWord("note"), label: "" };
      const row = wall.noteRow(board, n.id)?.id;
      const leads = row ? threads.filter((x) => x.from === row && x.kind === "then").map((x) => thingOfRow(x.to)).flatMap((th) => (th == null ? [] : [nameOf(th)])) : [];
      return { role: kindWord("note"), label: thingLabel({ kind: "note", name: noteTitle(n), from: wall.isVisitor(board, n) ? notePath(n) : null, leads, woken: wall.wokenAt(n.id) != null }) };
    }
    const r = wall.byId.get(k.key);
    // (A stroke never reaches the lists until W9 draws them.)
    if (!r || r.kind === "note" || r.kind === "ink") return { role: kindWord("wall"), label: wallTitle };
    return { role: kindWord(r.kind), label: thingLabel({ kind: r.kind, name: nameOf(r.id), holds: r.kind === "zone" ? holds.get(r.id) : undefined }) };
  });
  let kbAt = $derived.by(() => {
    void measured;
    const k = kb;
    const b = k ? stopBox(k) : null;
    return b ? { x: cam.x + b.x * cam.zoom, y: cam.y + b.y * cam.zoom, w: Math.max(1, b.w * cam.zoom), h: Math.max(1, b.h * cam.zoom) } : null;
  });

  // The Wall's hands on `store.board`, while it shows (never at mount): a point of the window on
  // it is a world point, and a note made there (the board's right-click › New note, a line dropped
  // on the paper) gets its row there, never a place in the board's columns.
  const boardHands: BoardHands = {
    wall: true,
    point: (p) => {
      const r = stage?.getBoundingClientRect();
      if (!r || !r.width) return null;
      return toWorld(cam, { x: p.x - r.left, y: p.y - r.top });
    },
    around: () => ({ above: null, below: null }),
    place: (id, at) => {
      known?.add(id);
      const p = noteAt(at);
      return placeNote(id, { x: Math.round(p.x), y: Math.round(p.y), w: NOTE_W, h: 0, rotation: 0 });
    },
  };
  $effect(() => {
    if (!mine) return;
    untrack(() => {
      wallUi.board = boardHands;
      store.board = boardHands;
    });
    return () => {
      if (wallUi.board === boardHands) wallUi.board = null;
      if (store.board === boardHands) store.board = null;
    };
  });

  // ---- New notes ----
  /** A spot in the middle of the view for a new note, moved to free room. */
  function middleSpot(boxes: readonly Box[]): WallSpot {
    return arrivalSpot(middleWorld(), boxes, [], NEW_H);
  }
  /** The part of the view a new note comes in whole in (world px): 24 px in from the stage's
   * edges, clear of the dock. */
  function roomInView(): Box {
    const m = 24;
    const a = toWorld(cam, { x: m, y: m });
    const b = toWorld(cam, { x: stageW - m, y: stageH - Math.max(m, bottomTaken()) });
    return { x: a.x, y: a.y, w: Math.max(0, b.x - a.x), h: Math.max(0, b.y - a.y) };
  }
  /** A world point is on the stage (in view). */
  function onStage(p: Point): boolean {
    const a = toWorld(cam, { x: 0, y: 0 });
    const b = toWorld(cam, { x: stageW, y: stageH });
    return stageW > 0 && p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y;
  }
  /** A note's box (world px) wholly in the room `roomInView` gives. */
  function wholly(s: Box): boolean {
    const r = roomInView();
    return stageW > 0 && s.x >= r.x && s.y >= r.y && s.x + s.w <= r.x + r.w && s.y + s.h <= r.y + r.h;
  }
  /** Brings a box of the world (world px) into the room in view, the camera moving just enough. */
  function revealBox(b: Box) {
    if (!stageW || wholly(b)) return;
    const r = roomInView();
    const near = (lo: number, len: number, a: number, w: number) => (w > len || a < lo ? lo - a : a + w > lo + len ? lo + len - (a + w) : 0);
    void easeTo(panBy(cam, near(r.x, r.w, b.x, b.w) * cam.zoom, near(r.y, r.h, b.y, b.h) * cam.zoom), 260);
  }
  /** A new note's row written at its spot, and one soft glow. Asked for in view (where you
   * clicked: the note tool, the paper's menu, a line dropped there), it is kept whole in view, a
   * note made near an edge coming in there, and glows where it is: the camera never moves to it
   * (audit M5). N's, found in free room about the middle, is left where it was found: out of view
   * (a full view), the view goes to it. */
  async function placeNote(id: number, spot: WallSpot): Promise<void> {
    const found = !!middleAt && Math.abs(middleAt.x - spot.x) < 1 && Math.abs(middleAt.y - spot.y) < 1;
    middleAt = null;
    const asked = !found && onStage({ x: spot.x + TITLE_AT.x, y: spot.y + TITLE_AT.y });
    const at = asked ? inView({ ...spot, h: NEW_H }, roomInView()) : spot;
    store.glow = { id, at: Date.now(), stay: asked || wholly({ ...spot, h: NEW_H }) };
    await wall.place(board, id, { ...spot, x: Math.round(at.x), y: Math.round(at.y) });
  }
  // A note carried here out of the Inbox (waiting.svelte.ts `waitCarry`): where its button is let go
  // on the paper is where it lands, its title under the pointer, whole in view; on another note, in
  // the free room nearest there.
  $effect(() => {
    const id = waitCarry.id;
    if (!mine || id == null) return;
    const up = (e: PointerEvent) => {
      const on = e.type === "pointerup" ? document.elementsFromPoint(e.clientX, e.clientY).find((x) => !x.classList.contains("drag-hand")) : null;
      if (!on || !stage?.contains(on)) return wall.landsAt(board, id, null);
      const h = Math.min(hOf(id), GUESS_H);
      const at = inView({ ...noteAt(toWorld(cam, inStage(e))), w: NOTE_W, h }, roomInView());
      const taken = [...cards.map((c) => drawnBox(c)).filter((b): b is Box => !!b), ...looseBoxes(new Set(), ["words", "picture"]).map((x) => x.box)];
      const box = { ...at, w: NOTE_W, h };
      const p = taken.some((b) => meets(box, b)) ? freeNear(box, taken) : at;
      wall.landsAt(board, id, { x: Math.round(p.x), y: Math.round(p.y), w: NOTE_W, h: 0, rotation: 0 });
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  });
  /** N's spot, found in free room: the note placed there is never moved into view. */
  let middleAt: Point | null = null;
  /** A new note of this board, its title in edit: where it is clicked (the note tool), else in the
   * middle of the view (N), in free room. */
  function newNote(at: Point | null) {
    if (!mine) return;
    wallUi.tool = "select";
    const spot = at ? noteAt(at) : middleSpot(cards.map((id) => ({ ...spots.get(id)!, h: shownH(id) })));
    middleAt = at ? null : spot;
    void store.fromTemplate(null, "", { at: { x: spot.x + TITLE_AT.x, y: spot.y + TITLE_AT.y }, fresh: true });
  }
  // A note that comes while the Wall shows (the entry line's #note, a line made a note elsewhere, a
  // note moved here) lands in the view's middle (its spot worked out as it is drawn: `spots`), is
  // written there and glows once.
  $effect(() => {
    const list = home;
    if (!mine) {
      known = null;
      return;
    }
    untrack(() => {
      if (!known) {
        known = new Set(list);
        return;
      }
      // (Let go here, carried from the Inbox: written just there.)
      const dropped = list.find((id) => wall.landingOf(board, id));
      if (dropped != null) void wall.landed(board, dropped);
      // (In view, it glows where it is; pushed out of view to find free room, the view goes to it.
      // Several at once (a board deleted: audit H1), in their row about the middle: the first
      // glows where it is, and the view takes them all in when they aren't. wallView `arrivals`.)
      const a = arrivals(known, list, (id) => !!wall.noteRow(board, id), (id) => spots.get(id), wholly, NEW_H, store.glow?.id ?? null);
      if (!a.fresh.length) return;
      if (a.glow) store.glow = { ...a.glow, at: Date.now() };
      if (a.fit) void easeTo(fitAbove(a.fit, size(), bottomTaken()), 320);
      void wall.settle(board);
    });
  });

  // ---- The selection ----
  // One selection holds notes (by their ids) and words and zones (by their rows' ids, W2a): a key
  // that is a number is a note, a string a row of the wall's own.
  type Thing = number | string;
  const isNote = (k: Thing): k is number => typeof k === "number";
  /** The notes of some keys. */
  function noteKeys(list: Iterable<Thing>): number[] {
    return [...list].filter(isNote);
  }
  /** The words and zones of some keys. */
  function looseKeys(list: Iterable<Thing>): string[] {
    return [...list].filter((k): k is string => typeof k === "string");
  }
  /** What is selected: notes, words and zones. */
  let selected = $state.raw<ReadonlySet<Thing>>(new Set());
  // (Another selection: the nudges of the one before are written now, as they were. Audit M2.)
  $effect(() => {
    void selected;
    untrack(() => {
      if (nudges.busy) void nudges.commit();
      if (keySizes.pending) void keySizes.commit();
    });
  });
  // (A note, words, a zone or a picture gone from the Wall leaves the selection.)
  $effect(() => {
    const on = new Set<Thing>([...cards, ...wordsRows.map((r) => r.id), ...zoneRows.map((r) => r.id), ...pictureRows.map((r) => r.id)]);
    untrack(() => {
      if ([...selected].some((id) => !on.has(id))) selected = new Set([...selected].filter((id) => on.has(id)));
    });
  });
  /** The soft guides of a move that snaps (drawn in the world, above the cards). */
  let guides = $state.raw<Guide[]>([]);
  /** A move under way (by its head or edge). */
  let dragging = false;
  /** The rows of these notes on this Wall (those with none get theirs first). */
  async function rowsOf(list: Iterable<number>): Promise<string[]> {
    // (Its board's key as it was made: read after a wait, `board` may be the next place's. Audit
    // L1.)
    const want = [...list];
    if (want.some((id) => !wall.noteRow(boardKey, id))) await wall.settle(boardKey);
    return want.map((id) => wall.noteRow(boardKey, id)?.id).filter((x): x is string => !!x);
  }
  /** The rows of what is selected (or of any keys): its notes' (written first when they have none
   * yet), its words' and zones'. */
  async function rowsOfThings(list: Iterable<Thing>): Promise<string[]> {
    return [...(await rowsOf(noteKeys(list))), ...looseKeys(list).filter((id) => wall.byId.has(id))];
  }
  /** A drag under way: what it carries and how far (world px). */
  let shift: { ids: ReadonlySet<Thing>; dx: number; dy: number } | null = null;
  /** Where a thing is drawn, by hand while a gesture goes on (nothing is drawn again for it): its
   * spot, moved by its nudges not in it yet and by the drag carrying it; `w`, `x`: a width
   * gesture's. `follow` false: its threads stay for this frame (a drag's extras skipped, W4b). */
  function placeSlot(id: Thing, w?: number, x?: number, follow = true) {
    const el = isNote(id) ? slotEls.get(id) : looseEls.get(id);
    const s = isNote(id) ? spots.get(id) : wall.byId.get(id);
    if (!el || !s) return;
    const n = nudges.offset(id);
    const d = shift?.ids.has(id) ? shift : null;
    const at = { x: x ?? s.x + n.x + (d?.dx ?? 0), y: s.y + n.y + (d?.dy ?? 0) };
    el.style.transform = `translate(${at.x}px, ${at.y}px)`;
    if (w != null) el.style.width = `${w}px`;
    // (A selected zone's outline, above the cards, goes with it, and its name far away.)
    for (const o of isNote(id) ? [] : [selEls.get(id), labelEls.get(id)]) if (o) o.style.transform = el.style.transform;
    // (Its threads follow it, by hand too: a turned picture's from the upright box round it, moved
    // as it is.)
    if (follow && threads.length) {
      if (isNote(id)) followThing(id, { x: at.x, y: at.y, w: w ?? s.w, h: shownH(id) });
      else {
        const b = looseBox(s as WallItem);
        followThing(id, { x: b.x + at.x - (s.x + n.x), y: b.y + at.y - (s.y + n.y), w: w ?? b.w, h: b.h });
      }
    }
  }
  /** A card's box as drawn now, its nudges with it (null: not on this Wall). */
  function drawnBox(id: number): Box | null {
    const s = spots.get(id);
    if (!s) return null;
    const n = nudges.offset(id);
    return { x: s.x + n.x, y: s.y + n.y, w: s.w, h: shownH(id) };
  }
  /** A thing's box as drawn now (null: not on this Wall). */
  function boxOf(k: Thing): Box | null {
    if (isNote(k)) return drawnBox(k);
    const r = wall.byId.get(k);
    return r && r.board === board ? looseBox(r) : null;
  }
  /** The words and zones (and pictures) of this Wall as boxes, but `not`. */
  function looseBoxes(not: ReadonlySet<Thing>, kinds: readonly string[] = ["words", "zone", "picture"]): { id: string; box: Box }[] {
    return rows.filter((r) => kinds.includes(r.kind) && !not.has(r.id)).map((r) => ({ id: r.id, box: looseBox(r) }));
  }
  /** The cards near the view a gesture snaps to, and the words and zones, but `not` (and the
   * camera they were read at). */
  function snapTargets(not: ReadonlySet<Thing>): { boxes: Box[]; at: Camera } {
    const near = grid.query(viewBox(cam, size(), NEAR));
    const view = viewBox(cam, size(), NEAR);
    return {
      boxes: [
        ...[...near].filter((o) => !not.has(o)).map(drawnBox).filter((b): b is Box => !!b),
        ...looseBoxes(not, ["words", "zone", "picture"])
          .map((x) => x.box)
          .filter((b) => meets(view, b)),
      ],
      at: cam,
    };
  }
  /** The view moved a quarter of a screen since `at`: what is near it is read again. */
  const movedOn = (at: Camera) => Math.abs(cam.x - at.x) > stageW / 4 || Math.abs(cam.y - at.y) > stageH / 4 || Math.abs(cam.zoom / at.zoom - 1) > 0.1;

  /** The keyboard comes to the Wall: a field written in (the entry line, a line's or a title's edit,
   * words or a zone's name typed in) lets it go, as a click anywhere would (the press itself is kept
   * from moving it). */
  function keysHere() {
    const a = document.activeElement as HTMLElement | null;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable) && !a.closest("[data-wall-menus]")) a.blur();
  }

  /** Esc while a gesture goes on: called off (the cards back, no step), as Esc calls off a carry
   * on the board (audit L3). The listener's remover. */
  function escCalls(off: () => void): () => void {
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      off();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }

  /** A thing pressed: a note on its head or its edge, words anywhere, a zone by its name or its
   * edge. A click selects it (Shift: added, or taken out); a drag moves it, with the selection if
   * it is in it, and, for each zone moved, with what lies wholly inside it (Alt as it is pressed:
   * the zone alone), snapping to the others (Alt: free), and brings them to the front: ONE Undo
   * step. Held at the stage's edge, the view pans and the things go on under the pointer (audit
   * M6); Esc calls it off. With the words tool, words pressed are typed in. A picture pressed with
   * Alt (W7): the pictures selected are copied where they are let go ("Copy made", the same files:
   * wall.svelte.ts `copy`), the copies carried and the pictures left where they were (a stand-in of
   * each shows there meanwhile, then over the copy until it is drawn); nothing else moves. (Alt on
   * a zone stays the zone alone.) */
  function grab(e: PointerEvent, id: Thing) {
    if (!mine || e.button !== 0 || wallUi.tool === "hand" || spaceHeld) return;
    e.preventDefault();
    keysHere();
    if (wallUi.tool === "words" && !isNote(id) && wall.byId.get(id)?.kind === "words") {
      wallUi.tool = "select";
      startEdit(id, { x: e.clientX, y: e.clientY });
      return;
    }
    const shiftKey = e.shiftKey;
    const copying = e.altKey && !isNote(id) && wall.byId.get(id)?.kind === "picture";
    const alone = e.altKey && !copying;
    /** The stand-ins of the pictures copied, where they are (`copying`). */
    let stays: { el: HTMLElement; row: WallItem }[] = [];
    let started = false;
    let group: ReadonlySet<Thing> = new Set<Thing>();
    let moving: ReadonlySet<Thing> = group;
    let start: Box | null = null;
    let others: { boxes: Box[]; at: Camera } = { boxes: [], at: cam };
    let last = { dx: 0, dy: 0 };
    let at = { x: e.clientX, y: e.clientY, alt: e.altKey };
    // (The things follow the pointer through the world from the point first pressed, so a pan
    // under them carries them with it. The stage's box is read once.)
    const r0 = stage!.getBoundingClientRect();
    const inWorld = () => toWorld(cam, { x: at.x - r0.left, y: at.y - r0.top });
    const from = inWorld();
    /** It pans at an edge only once it has been away from the edges (a card pressed near one
     * doesn't pan at once), as a carried line. */
    let armed = false;
    /** Its extras (the snap guides drawn, the threads following) skip a frame after one that ran
     * heavy, never two running, and catch up the next frame even if the pointer moves no more; the
     * things carried follow the pointer at every frame, snapped as ever, and so does the pan at an
     * edge (its step is a frame's: one skipped would judder and slow it). Heavy is read by the
     * drag's own clock, told of every frame drawn while it goes on (`clockFrame`), never by the
     * gaps between the pointer's moves. wallPace `Stride`, W4b and its fix round (audit M2, L3). */
    const stride = new Stride();
    const clock = (t: number) => {
      stride.seen(t);
      clockFrame = requestAnimationFrame(clock);
    };
    const frame = (pan = true, now = performance.now()) => {
      dragFrame = 0;
      // (The last frame, as it is let go: all of it.)
      const extras = stride.extras(now, !pan);
      const p = pan ? edgePan(at, r0) : { x: 0, y: 0 };
      if (!p.x && !p.y) armed = true;
      else if (armed) {
        stopEase();
        moveTo(panBy(cam, p.x, p.y));
        if (movedOn(others.at)) others = snapTargets(moving);
      }
      const w = inWorld();
      let dx = w.x - from.x;
      let dy = w.y - from.y;
      let next: Guide[] = [];
      // (A picture carried alone over a card: the card says it will take it, and nothing snaps.)
      const takes = intoNote ? cardUnder(at.x, at.y) : null;
      if (intoNote && wallUi.takes !== takes) wallUi.takes = takes;
      if (!at.alt && start && takes == null) {
        const s = snapMove({ ...start, x: start.x + dx, y: start.y + dy }, others.boxes, SNAP_PX / cam.zoom);
        dx += s.dx;
        dy += s.dy;
        next = s.guides;
      }
      last = { dx, dy };
      shift = { ids: moving, dx, dy };
      for (const g of moving) placeSlot(g, undefined, undefined, extras);
      if (extras && JSON.stringify(guides) !== JSON.stringify(next)) guides = next;
      // (Held at the edge, the pointer resting: the view goes on panning. Its extras skipped: they
      // catch up the next frame, the pointer moving or not.)
      if ((armed && (p.x || p.y)) || (pan && stride.owed)) dragFrame = requestAnimationFrame((t) => frame(true, t));
    };
    // (Its button let go where no pointerup came (the Win key, Alt+Tab, a dialog): let go where
    // it was last carried. 1.5.0 audit G-M1.)
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < CLICK_PX) return;
        // (A drop still being written: this one starts once it has landed, its boxes read from
        // where it put them, never from before it. Audit L2.)
        if (dropping) return;
        started = true;
        clockFrame = requestAnimationFrame(clock);
        selected = grabSelect(selected, id, shiftKey);
        group = new Set(selected);
        // (What it carries: each zone moved takes what lies wholly inside it, as drawn now; Alt as
        // it was pressed, the zone alone. Alt on a picture: the pictures, copied.)
        moving = copying ? new Set([...group].filter((g) => !isNote(g) && wall.byId.get(g)?.kind === "picture")) : alone ? group : withHeld(group);
        if (copying) {
          stays = standIns(moving);
          copyCursor = true;
        }
        busy = true;
        start = around([...group].map(boxOf).filter((b): b is Box => !!b));
        // (What it snaps to: the cards and marks near the view, not those moving.)
        others = snapTargets(moving);
        for (const g of moving) if (isNote(g) || wall.byId.get(g)?.kind !== "zone") (isNote(g) ? slotEls.get(g) : looseEls.get(g))?.classList.add("lifting");
        // (A picture's outline, drawn above the rest, goes as it is lifted: the lift says it.)
        for (const g of moving) if (!isNote(g) && wall.byId.get(g)?.kind === "picture") selEls.get(g)?.classList.add("lifting");
        // (One picture carried alone: let go over a card, it goes into that note. Never a copy.)
        const [only] = moving;
        intoNote = !copying && moving.size === 1 && !isNote(only) && wall.byId.get(only)?.kind === "picture" ? only : null;
        dragging = true;
        rightClick.carrying = true;
        store.carrying = true;
        // (Its rows, if any still waits for one, and nudges still waiting: written as the move
        // starts.)
        void wall.settle(board);
        void nudges.commit();
      }
      at = { x: ev.clientX, y: ev.clientY, alt: ev.altKey };
      if (!dragFrame) dragFrame = requestAnimationFrame((t) => frame(true, t));
    }, (last) => void end(last), presses);
    const end = async (ev: PointerEvent | null, cancel = false) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      if (!started) {
        if (!cancel && ev) selected = clickSelect(selected, id, ev.shiftKey || shiftKey);
        return;
      }
      busy = false;
      copyCursor = false;
      cancelAnimationFrame(dragFrame);
      cancelAnimationFrame(clockFrame);
      dragFrame = 0;
      clockFrame = 0;
      if (!cancel) frame(false);
      rightClick.carrying = false;
      store.carrying = false;
      dragging = false;
      guides = [];
      const { dx, dy } = last;
      const into = intoNote ? cardUnder(at.x, at.y) : null;
      const pic = intoNote;
      intoNote = null;
      wallUi.takes = null;
      let ok = false;
      if (copying) {
        await copyDrop(moving, stays, cancel ? 0 : dx, cancel ? 0 : dy);
        return;
      }
      if (!cancel && pic && into != null) {
        // (Let go over a card: into that note, the same file, ONE step. Refused: back where it was.)
        ok = await putIn(pic, into);
      } else if (!cancel && (Math.round(dx) || Math.round(dy))) {
        // (Half a pixel up or left rounds to none: put back, never left drawn off its row.)
        // (Written as it is let go. Written a frame later (W4b), the freeze of the write's redraw
        // only came a frame later, no shorter, and an Undo or an arrow pressed in that frame went
        // ahead of it: taken out, fix round, audit M1. An Undo pressed while it is written (its
        // rows first, when they wait for theirs) waits for it: `holdForUndo`.)
        const writing = (async () => {
          // (Its nudges on their way first: the move starts from where they put it.)
          await nudges.commit();
          return wall.move(await rowsOfThings(moving), Math.round(dx), Math.round(dy), true);
        })();
        dropping = writing;
        const unhold = store.holdForUndo(() => writing);
        try {
          // (Refused, the guard has said it: back where it was.)
          ok = await writing.catch(() => false);
        } finally {
          unhold();
          if (dropping === writing) dropping = null;
        }
        if (ok) say(movedWords([...moving].map(nameOf)));
      }
      // (Written: the things are where their rows say. Not, or called off: back where they were.
      // Only this drag's: a next one already going on keeps its own. Audit L2.)
      if (shift?.ids === moving) shift = null;
      for (const g of moving) {
        (isNote(g) ? slotEls.get(g) : looseEls.get(g))?.classList.remove("lifting");
        if (!isNote(g)) selEls.get(g)?.classList.remove("lifting");
        if (!ok) placeSlot(g);
      }
      if (ok) await keepNudged();
    };
    const up = (ev: PointerEvent) => void end(ev);
    const off = (ev: PointerEvent) => void end(ev, true);
    const stopEsc = escCalls(() => void end(null, true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }
  /** Alt + drag on a picture: the stage says "copy". */
  let copyCursor = $state(false);
  /** The world's layer the stand-ins of pictures being copied go in (never Svelte's). */
  let staysEl = $state<HTMLElement>();
  /** A stand-in of each picture being copied, where it is: a still copy of what it shows, under
   * nothing a press could reach. */
  function standIns(ids: ReadonlySet<Thing>): { el: HTMLElement; row: WallItem }[] {
    const out: { el: HTMLElement; row: WallItem }[] = [];
    for (const g of ids) {
      const el = looseEls.get(g as string);
      const row = wall.byId.get(g as string);
      if (!el || !row || !staysEl) continue;
      const c = el.cloneNode(true) as HTMLElement;
      c.classList.remove("lifting");
      for (const a of ["data-wall-thing", "data-wall-picture"]) c.removeAttribute(a);
      c.querySelector(".sel")?.remove();
      c.querySelectorAll("img.in").forEach((i) => i.remove());
      c.style.pointerEvents = "none";
      // (At its picture's place in the stack: never under a neighbour it was over. Audit L10.)
      c.style.zIndex = el.style.zIndex;
      c.querySelector<HTMLElement>(".turn")?.style.setProperty("pointer-events", "none");
      staysEl.appendChild(c);
      out.push({ el: c, row });
    }
    return out;
  }
  /** Alt + drag let go (W7): the copies made (dx, dy from the pictures; 0: called off, none), ONE
   * step. The pictures go back where they are, their stand-ins go where the copies land and stay
   * over them until each copy is drawn (a second at most), so nothing blinks; the copies are
   * selected. */
  async function copyDrop(moving: ReadonlySet<Thing>, stays: { el: HTMLElement; row: WallItem }[], dx: number, dy: number) {
    const far = Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5;
    for (const s of stays) {
      if (!far) continue;
      const n = nudges.offset(s.row.id);
      s.el.style.transform = `translate(${s.row.x + n.x + dx}px, ${s.row.y + n.y + dy}px)`;
      s.el.style.zIndex = "99989";
    }
    if (shift?.ids === moving) shift = null;
    for (const g of moving) {
      looseEls.get(g as string)?.classList.remove("lifting");
      selEls.get(g as string)?.classList.remove("lifting");
      placeSlot(g);
    }
    let made: WallItem[] = [];
    try {
      if (far) {
        await nudges.commit();
        // (Refused: said by the writes' guard; no copy, and no stand-in left where it would have
        // landed. Audit M2.)
        made = await wall.copy([...moving] as string[], Math.round(dx), Math.round(dy), "drag").catch(() => []);
        if (made.length) {
          selected = new Set(made.map((r) => r.id));
          say(t("Copy made"));
        }
      }
      // (Each stand-in goes once its copy shows its picture, or its tile; none made, at once.)
      const t0 = performance.now();
      const drawn = () => made.every((r) => !!looseEls.get(r.id)?.querySelector("img.shown, .tile"));
      while (made.length && !drawn() && performance.now() - t0 < 1000 && !gone) await new Promise((r) => requestAnimationFrame(r));
    } finally {
      for (const s of stays) s.el.remove();
    }
  }
  let dragFrame = 0;
  /** A drag's own clock, ticking every frame drawn while it goes on (wallPace `Stride`). */
  let clockFrame = 0;
  /** A drop being written (a next grab starts once it has landed). */
  let dropping: Promise<boolean> | null = null;
  /** The picture carried alone (it may go into a note: `wallUi.takes`), while it is carried. */
  let intoNote: string | null = null;
  /** The note whose card is at (x, y) on this Wall (the window's px; null: none). */
  function cardUnder(x: number, y: number): number | null {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.closest(".lifting")) continue;
      const slot = el.closest<HTMLElement>("[data-wall-note]");
      if (slot && stage?.contains(slot)) return Number(slot.dataset.wallNote);
      // (Only what is over the paper: a card under another thing doesn't take it.)
      if (el === stage || el.closest("[data-wall-thing]")) return null;
    }
    return null;
  }
  /** A picture of this Wall put in a note ("Put in the note", ONE step; its menu, or carried onto
   * its card): said, with Undo. Whether it went. */
  async function putIn(id: string, noteId: number): Promise<boolean> {
    const n = store.noteById(noteId);
    // (Refused: said by the writes' guard, backend.ts `guardWrites`.)
    const p = n ? await wall.pin(id, noteId).catch(() => null) : null;
    if (!p || !n) return false;
    store.showToast(() => t("Picture put in “{note}”", { note: noteTitle(n) }), { label: () => t("Undo"), run: () => void store.undo() });
    return true;
  }
  /** A note's picture carried out of its card onto this Wall's paper, let go at (x, y) (the
   * window's px), `w` wide (world px): taken out onto the wall there ("Taken out of the note",
   * ONE step), the same file; said, with Undo. `ghost`: the small copy carried, settled into the
   * new picture's box (`flight`). */
  async function takeOut(pictureId: number, x: number, y: number, w: number, ghost?: HTMLElement): Promise<boolean> {
    const r = stage?.getBoundingClientRect();
    const pic = store.pictures.find((p) => p.id === pictureId);
    if (!mine || !r || !pic) {
      if (ghost) landed(ghost);
      return false;
    }
    const n = store.noteById(pic.note_id);
    const at = toWorld(cam, { x: x - r.left, y: y - r.top });
    // (Not taken out (refused, said by the writes' guard): the copy carried fades where it is.)
    const row = await hand.with(ghost ?? null, () => wall.unpin(pictureId, board, Math.round(at.x), Math.round(at.y), w).catch(() => null));
    if (!row) return false;
    selected = new Set([row.id]);
    store.showToast(() => (n ? t("Picture taken out of “{note}”", { note: noteTitle(n) }) : t("Taken out of the note")), { label: () => t("Undo"), run: () => void store.undo() });
    return true;
  }

  // ---- A picture flying between a note and the Wall (W2b fix round, audit M5; lib/picFlight.ts) ----
  /** The small copy a take-out carried, handed over for its flight. */
  const hand = new GhostHand();
  /** A note's picture box on this Wall (its card drawn), or null. */
  function cardStage(noteId: number): HTMLElement | null {
    return slotEls.get(noteId)?.querySelector<HTMLElement>(".pics .stage") ?? null;
  }
  /** The stage's box on the page (a flight from or to a place outside it: none). */
  function viewRect(): FlightBox {
    const r = stage?.getBoundingClientRect();
    return r ? { left: r.left, top: r.top, width: r.width, height: r.height } : { left: 0, top: 0, width: 0, height: 0 };
  }
  /** A picture going between a note and this Wall, told just before the lists change: it flies
   * from where it is to where it lands (into the card's picture as the card makes room; out of
   * the card, or the copy carried, into its box on the Wall), both ways, its Undo and Redo too. */
  function flight(m: PictureMove) {
    if (!mine || gone) return;
    const ghost = m.to === "wall" ? hand.take() : null;
    let from: FlightBox | null = null;
    let src: string | null = null;
    if (ghost) from = ghost.getBoundingClientRect();
    else if (m.to === "note") {
      const el = looseEls.get(m.wallId);
      const img = el?.querySelector<HTMLImageElement>("img.in, img.shown");
      from = el ? el.getBoundingClientRect() : null;
      src = img?.currentSrc || null;
      wallUi.arriving = m.pictureId;
    } else {
      const st = cardStage(m.noteId);
      const img = st?.querySelector<HTMLImageElement>(`img[data-picture="${m.pictureId}"]`);
      from = st ? st.getBoundingClientRect() : null;
      src = img?.currentSrc || null;
    }
    const at = m.to === "note" ? () => cardStage(m.noteId) : () => looseEls.get(m.wallId) ?? null;
    const ready = m.to === "note" ? (el: HTMLElement) => !!el.querySelector<HTMLImageElement>(`img[data-picture="${m.pictureId}"]`)?.complete : (el: HTMLElement) => !!el.querySelector<HTMLImageElement>("img.shown")?.complete;
    void tick()
      .then(() => runFlight({ from, src, ghost }, { at, ready, view: viewRect, reduce: reduce.matches }))
      .catch(() => {})
      .then(() => {
        if (m.to === "note" && wallUi.arriving === m.pictureId) wallUi.arriving = null;
      });
  }
  $effect(() => {
    if (!mine) return;
    return untrack(() => wall.onFlight(flight));
  });

  /** A width handle or side pressed, a note's or words': its width (a note's 180 to 720, words' 40
   * to 2000), its height following what is in it; the left side moves its left edge. The edge it
   * moves snaps to the others' lines (Alt: free; audit L8), the view pans at the stage's side
   * edges (M6), Esc calls it off (L3). ONE Undo step. */
  function widthGrab(e: PointerEvent, id: Thing, side: "left" | "right") {
    const b0 = boxOf(id);
    if (!mine || !b0) return;
    e.preventDefault();
    void nudges.commit();
    const bounds = isNote(id) ? undefined : { min: WORDS_MIN_W, max: WORDS_MAX_W };
    const el = isNote(id) ? null : looseEls.get(id);
    // (Words as wide as what is written take the width they show, and hold it as it changes.)
    if (el) el.style.maxWidth = "none";
    const r0 = stage!.getBoundingClientRect();
    let px = e.clientX;
    let py = e.clientY;
    let alt = e.altKey;
    const xAt = () => toWorld(cam, { x: px - r0.left, y: 0 }).x;
    const from = xAt();
    let now = { x: b0.x, w: b0.w };
    let frameId = 0;
    let armed = false;
    let others = snapTargets(new Set([id]));
    store.carrying = true;
    rightClick.carrying = true;
    const frame = (pan = true) => {
      frameId = 0;
      const p = pan ? edgePan({ x: px, y: py }, r0).x : 0;
      if (!p) armed = true;
      else if (armed) {
        stopEase();
        moveTo(panBy(cam, p, 0));
        if (movedOn(others.at)) others = snapTargets(new Set([id]));
      }
      const r = snapWidth(b0, side, xAt() - from, others.boxes, alt ? 0 : SNAP_PX / cam.zoom, bounds);
      now = { x: r.x, w: r.w };
      placeSlot(id, now.w, now.x);
      if (JSON.stringify(guides) !== JSON.stringify(r.guides)) guides = r.guides;
      if (armed && p) frameId = requestAnimationFrame(() => frame());
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      px = ev.clientX;
      py = ev.clientY;
      alt = ev.altKey;
      if (!frameId) frameId = requestAnimationFrame(() => frame());
    }, () => up(), presses);
    const end = async (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      frameId = 0;
      if (!cancel) frame(false);
      store.carrying = false;
      rightClick.carrying = false;
      guides = [];
      let ok = false;
      const w = Math.round(now.w);
      if (!cancel && (w !== Math.round(b0.w) || Math.round(now.x) !== Math.round(b0.x))) {
        await nudges.commit();
        // (From where it is now: a nudge that couldn't be written is not carried in by the width.)
        const s = isNote(id) ? spots.get(id) : wall.byId.get(id);
        const [row] = await rowsOfThings([id]);
        if (row && s) ok = await wall.resize(row, { x: Math.round(now.x + s.x - b0.x), w }).catch(() => false);
      }
      if (el) el.style.maxWidth = "";
      if (!ok) {
        const r = isNote(id) ? null : wall.byId.get(id);
        if (el) el.style.width = r && r.w > 0 ? `${r.w}px` : "";
        placeSlot(id, isNote(id) ? spots.get(id)?.w : undefined);
      } else await keepNudged();
    };
    const up = () => void end(false);
    const off = () => void end(true);
    const stopEsc = escCalls(() => void end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }

  // ---- Pulled longer, and written in (7-wall, 7-write) ----
  /** Its bottom edge is pulled, and it shows its writing: a note that opens as a page, once pages
   * have begun (before the first, every Wall is as it was). */
  function pulls(id: number): boolean {
    return store.begun && opensAsPage(id, store.inboxIds, inMemory);
  }
  /** The note whose height is being changed by hand or by the keys, and how tall it is (`h`: looked
   * at again now and then as it goes, its card following the pointer by hand). */
  let pulling = $state.raw<{ id: number; h: number } | null>(null);
  /** How tall a note's lines are, its writing left out (world px, as laid out). */
  function linesH(id: number): number {
    const card = slotEls.get(id)?.querySelector<HTMLElement>(":scope > .near > .card");
    const last = card?.querySelector<HTMLElement>(":scope > .body") ?? card?.querySelector<HTMLElement>(":scope > .head");
    // (Asleep under its far form, or never made: as guessed.)
    return last?.offsetHeight ? last.offsetTop + last.offsetHeight + 2 : cardGuessH(store.itemsByNote.peek(id)?.length ?? null);
  }
  /** A note's bottom edge pressed: its height follows the pointer, its writing showing under its
   * lines, snapping to the others' lines (Alt: free); let go just past its lines, it goes back to
   * them. The view pans at the stage's edges, Esc calls it off. ONE Undo step ("Resized"). */
  function pullGrab(e: PointerEvent, id: number) {
    const el = slotEls.get(id);
    const b0 = drawnBox(id);
    if (!mine || !el || !b0 || wallUi.tool === "hand" || spaceHeld) return;
    e.preventDefault();
    e.stopPropagation();
    keysHere();
    void nudges.commit();
    const lines = linesH(id);
    const was = spots.get(id)?.h ?? 0;
    const r0 = stage!.getBoundingClientRect();
    let pt = { x: e.clientX, y: e.clientY, alt: e.altKey };
    const yAt = () => toWorld(cam, { x: 0, y: pt.y - r0.top }).y;
    const from = yAt();
    let now = b0.h;
    let started = false;
    let frameId = 0;
    let armed = false;
    let others = snapTargets(new Set([id]));
    const frame = (pan = true) => {
      frameId = 0;
      const p = pan ? edgePan(pt, r0).y : 0;
      if (!p) armed = true;
      else if (armed) {
        stopEase();
        moveTo(panBy(cam, 0, p));
        if (movedOn(others.at)) others = snapTargets(new Set([id]));
      }
      const s = snapResize(b0, "b", 0, yAt() - from, others.boxes, pt.alt ? 0 : SNAP_PX / cam.zoom, { w: 0, h: lines });
      now = Math.min(PULL_MAX, s.box.h);
      el.style.setProperty("--h", `${now}px`);
      // (More of its writing made as it needs it, a good piece at a time.)
      if (!pulling || pulling.id !== id || now > pulling.h) pulling = { id, h: Math.ceil(now / 240) * 240 + 1 };
      followThing(id, { ...b0, h: now });
      if (JSON.stringify(guides) !== JSON.stringify(s.guides)) guides = s.guides;
      if (armed && p) frameId = requestAnimationFrame(() => frame());
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      pt = { x: ev.clientX, y: ev.clientY, alt: ev.altKey };
      if (!started) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < CLICK_PX) return;
        started = true;
        store.carrying = true;
        rightClick.carrying = true;
      }
      if (!frameId) frameId = requestAnimationFrame(() => frame());
    }, () => up(), presses);
    const end = async (cancel: boolean, shift = false) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      frameId = 0;
      // (A click: the note is selected, as at its other edges.)
      if (!started) return void (cancel || (selected = clickSelect(selected, id, shift)));
      if (!cancel) frame(false);
      store.carrying = false;
      rightClick.carrying = false;
      guides = [];
      const h = cancel ? was : pulledTo(now, lines);
      if (!cancel && h !== was) {
        await nudges.commit();
        const [row] = await rowsOf([id]);
        // (Drawn at that height until its row has it.)
        if (h && pulling?.id === id) el.style.setProperty("--h", `${h}px`);
        if (row && (await wall.resize(row, { h }).catch(() => false))) say(t("{name} resized", { name: shortText(nameOf(id), 60) }));
      }
      if (pulling?.id === id) pulling = null;
      await tick();
      // (As its row says, once its own height is drawn again.)
      const stands = spots.get(id)?.h ?? 0;
      if (shorts.has(id) || stands === h) el.style.setProperty("--h", `${stands}px`);
      placeSlot(id);
    };
    const up = (ev?: PointerEvent) => void end(false, ev?.shiftKey);
    const off = () => void end(true);
    const stopEsc = escCalls(() => void end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }

  /** The note being written in: where it was double-clicked (the window's px; null: from its
   * beginning), and the view before it came closer, with the one it came to. */
  let writer = $state.raw<{ id: number; at: Point | null; was: Camera | null; to: Camera } | null>(null);
  let writerHands = $state.raw<WriterHands | null>(null);
  let writeBarW = $state(0);
  let writeBarH = $state(0);
  /** Asked for now, the view still coming closer (one asked since takes its place). */
  let asked = 0;
  /** The stage's bottom the dock takes, as it was when the writing was asked for (read once: its bar
   * is placed at every step of the view). */
  let writeFloor = 0;
  /** Its small bar comes the frame after its words are there. */
  let writeBarOn = $state(false);
  /** The note whose words are waited for (null: none, or its editor has them). */
  let typedFor: number | null = null;
  /** Called off before its words were there: what was typed goes into them. */
  function letTyped() {
    if (typedFor != null) void ahead.leave({ note: typedFor });
    typedFor = null;
  }
  const aFrame = () => new Promise((r) => requestAnimationFrame(r));
  /** Writes in a note's writing, right there. */
  async function write(id: number, at: Point | null) {
    if (!mine || !stage || writer?.id === id || !pulls(id)) return;
    endWrite(false, false);
    const me = ++asked;
    // (What is typed from the double-click on is for the words, never a tool picked: lib/typedAhead.
    // Esc calls it off.)
    ahead.begin({ note: id }, () => endWrite(true));
    typedFor = id;
    if (!(await comeCloser(id, at, me)) && me === asked) letTyped();
  }
  /** The view close enough to read it, then its words there to write in (false: called off). */
  async function comeCloser(id: number, at: Point | null, me: number): Promise<boolean> {
    if (!stage) return false;
    closeMenus();
    threadOff();
    threadSel = null;
    selected = new Set();
    store.focus = null;
    const box = drawnBox(id);
    if (!box) return false;
    box.h = Math.max(box.h, spots.get(id)?.h ?? 0);
    writeFloor = bottomTaken();
    const r = stage.getBoundingClientRect();
    const p = at ? { x: at.x - r.left, y: at.y - r.top } : { x: cam.x + (box.x + box.w / 2) * cam.zoom, y: cam.y + (box.y + Math.min(box.h / 2, 200)) * cam.zoom };
    const was = cam;
    const to = closer(cam, p, box, size(), { top: BAR_TOP + 44, bottom: Math.max(24, writeFloor) });
    let on = at;
    if (to) {
      await easeTo(to, 320, false);
      if (me !== asked || !mine || gone || !sameCamera(cam, to)) return false;
      if (at) {
        const q = follows(was, to, p);
        on = { x: q.x + r.left, y: q.y + r.top };
      }
      // (Seen from far: the note itself, before its words are written in.)
      if (forms.get(id)?.far) setForms([id], false);
      await tick();
    } else if (!at) revealBox({ ...box, h: Math.min(box.h, 240) });
    // (Its editor in a frame of its own, the still words there meanwhile.)
    await aFrame();
    if (me !== asked || !mine || gone) return false;
    writer = { id, at: on, was: to ? was : null, to: to ?? cam };
    return true;
  }
  function handsOf(h: WriterHands | null) {
    writerHands = h;
    writeBarOn = false;
    if (h) void aFrame().then(aFrame).then(() => writerHands === h && (writeBarOn = true));
  }
  /** It is over: its words are kept, the note as it was; the view back where it came closer from,
   * unless it was moved since. `esc`: the keyboard comes out onto the note. */
  function endWrite(esc: boolean, back = true) {
    asked++;
    letTyped();
    const w = writer;
    if (!w) return;
    // (The keyboard out of its words first: their last ones saved, their spell one step.)
    writerHands?.el()?.blur();
    if (writer !== w) return;
    writer = null;
    if (esc && mine) keysOn({ kind: "thing", key: w.id }, false);
    if (back && w.was && mine && sameCamera(cam, w.to)) void easeTo(w.was, 320, false);
  }
  // (A press beside it, or the keyboard gone to something else: over. The press does what it does; the
  // view goes back once it is let go, never under a drag. The window's own loss of the keyboard ends
  // nothing.)
  const WRITER_OWN = "[data-wall-writer], [data-wall-writebar], [data-typed-ahead], .ask";
  $effect(() => {
    const w = writer;
    if (!w) return;
    const own = (t: EventTarget | null) => t instanceof Element && !!t.closest(WRITER_OWN);
    const beside = (e: PointerEvent) => {
      if (e.button !== 0 || own(e.target)) return;
      endWrite(false, false);
      if (!w.was) return;
      const up = (u: PointerEvent) => {
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", up, true);
        if (u.type === "pointerup" && Math.hypot(u.clientX - e.clientX, u.clientY - e.clientY) < CLICK_PX && mine && !writer && w.was && sameCamera(cam, w.to)) void easeTo(w.was, 320, false);
      };
      window.addEventListener("pointerup", up, true);
      window.addEventListener("pointercancel", up, true);
    };
    const elsewhere = (e: FocusEvent) => {
      if (own(e.target)) {
        if ((e.target as Element).closest("[data-wall-writer]")) typedFor = null;
      } else if (e.target !== window && e.target !== document) endWrite(false);
    };
    window.addEventListener("pointerdown", beside, true);
    window.addEventListener("focusin", elsewhere, true);
    return () => {
      window.removeEventListener("pointerdown", beside, true);
      window.removeEventListener("focusin", elsewhere, true);
    };
  });
  // (The board's page coming out beside the Wall, by its key: it lies over the Wall's right until the Wall has
  // given it its room. What is being written there stays in sight, the view going aside with it; no room
  // for it: it is over first, its words kept. Never written in unseen.)
  $effect(() => {
    void writing;
    void page.aside;
    if (mine && page.beside) untrack(() => asideForPage());
  });
  /** The note written in (the view it goes back to may change under it). */
  let writing = $derived(writer?.id ?? null);
  /** The view as it was before it made room, and the one it went to. */
  let gave: { was: Camera; to: Camera } | null = null;
  // (The page put away: back to it, unless the view was moved since. Not as a page shown whole covers
  // both: the one beside is still out under it.)
  $effect(() => {
    if (!mine) return void (gave = null);
    if (page.beside || besideUi.outNow(besideUi.here)) return;
    untrack(() => {
      const g = gave;
      gave = null;
      if (!g || !sameCamera(cam, g.to)) return;
      if (writer && sameCamera(writer.to, g.to)) writer = { ...writer, to: g.was };
      void easeTo(g.was, 320, false);
    });
  });
  /** (`again`: once it is out. Something else may have moved the view on the way, the line typed in kept in
   * sight say.) */
  function asideForPage(again = false) {
    const a = document.activeElement as HTMLElement | null;
    if (!stage) return;
    const w = besideUi.room - besideUi.widthNow(besideUi.here);
    if (!stage.contains(a) || !takesText(a as HTMLInputElement | null)) return cardAside(w, again);
    if (!again && stageW - w < 1) return;
    const s = stage.getBoundingClientRect();
    const slot = a!.closest<HTMLElement>("[data-wall-note]");
    const r = (slot ?? a!.closest("[data-wall-thing]") ?? a!).getBoundingClientRect();
    const box = (slot && drawnBox(Number(slot.dataset.wallNote))) || { x: (r.left - s.left - cam.x) / cam.zoom, y: (r.top - s.top - cam.y) / cam.zoom, w: r.width / cam.zoom, h: r.height / cam.zoom };
    const sel = getSelection();
    const line = a!.isContentEditable && sel?.anchorNode ? (sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement)! : a!;
    const to = giveWay(cam, box, w, line.getBoundingClientRect().top - s.top);
    if (to === "none") {
      if (writer) endWrite(true);
      else a!.blur();
      return;
    }
    if (to) {
      // (Its own doing, never the board's saved view; what is written ends from there as it would have.)
      const before = gave;
      gave = { was: before?.was ?? cam, to };
      if (writer && (sameCamera(writer.to, cam) || (before && sameCamera(writer.to, before.to)))) writer = { ...writer, to };
      void easeTo(to, 320, false);
    }
    if (!again) setTimeout(() => mine && page.beside && asideForPage(true), 400);
  }
  /** A card's page comes out: the card is brought clear of it when it would be under it, or half; what is in
   * sight already isn't moved. (Another card's, the sheet staying: the same.) */
  function cardAside(w: number, again: boolean) {
    const n = page.aside;
    const box = n == null ? null : drawnBox(n);
    if (!box || wallUi.gliding || again) return;
    const to = giveWay(cam, box, w, 0);
    if (!to || to === "none") return;
    const before = gave;
    gave = { was: before && sameCamera(cam, before.to) ? before.was : cam, to };
    void easeTo(to, 320, false);
  }
  // (The Wall going, the note gone from it, folded, or pulled back to its lines: over, before its card
  // is taken off the page with the keyboard in it.)
  $effect.pre(() => {
    if (!writer) return;
    const n = store.noteById(writer.id);
    if (!mine || !cards.includes(writer.id) || !n || n.folded || !(spots.get(writer.id)?.h ?? 0)) untrack(() => endWrite(false, false));
  });
  /** Where the note's name ends and its writing begins in it (the note's own px), read as its bar comes. */
  let writeIn = $state.raw<{ head: number; words: number; h: number } | null>(null);
  $effect(() => {
    if (!writeBarOn || !writer) return void (writeIn = null);
    const id = writer.id;
    untrack(() => {
      const card = stage?.querySelector<HTMLElement>(`[data-drop-note="${id}"]`);
      const words = card?.querySelector<HTMLElement>("[data-wall-writer]");
      const [c, h, w] = [card?.getBoundingClientRect(), card?.querySelector(".head")?.getBoundingClientRect(), words?.getBoundingClientRect()];
      writeIn = c && h && w && cam.zoom ? { head: (h.bottom - c.top) / cam.zoom, words: (w.top - c.top) / cam.zoom, h: c.height / cam.zoom } : null;
    });
  });
  /** Where its small bar goes (the stage's px): over the note, at its left (7-write); with no room there,
   * just over its writing, clear of its name; else under the note. */
  let writeBarAt = $derived.by(() => {
    const s = writer && spots.get(writer.id);
    if (!s || !stageW) return null;
    const room = { w: stageW, top: BAR_TOP, bottom: stageH - Math.max(8, writeFloor) };
    const [x, top, gap] = [cam.x + s.x * cam.zoom, cam.y + s.y * cam.zoom, 8];
    if (top - 4 - gap - writeBarH >= room.top || !writeIn) return barSpot({ x, y: top - 4, line: 0 }, { w: writeBarW, h: writeBarH }, room);
    const words = top + writeIn.words * cam.zoom - 2;
    if (words - gap - writeBarH >= Math.max(room.top, top + writeIn.head * cam.zoom)) return barSpot({ x, y: words, line: 0 }, { w: writeBarW, h: writeBarH }, room);
    return barSpot({ x, y: top, line: writeIn.h * cam.zoom + 4 }, { w: writeBarW, h: writeBarH }, room);
  });
  /** A question about what is put in it (a file over 100 MB). */
  let writeAsk = $state.raw<{ title: string; body: string; yes: string; no: string; answer: (a: boolean | null) => void } | null>(null);
  function askHere(q: { title: string; body: string; yes: string; no: string }): Promise<boolean | null> {
    writeAsk?.answer(null);
    return new Promise((done) => (writeAsk = { ...q, answer: (a) => ((writeAsk = null), done(a)) }));
  }

  /** A zone's handle pressed: its box, the edges the handle is on following the pointer (never
   * smaller than 160 × 96), snapping to the others' lines (Alt: free); the view pans at the
   * stage's edges, Esc calls it off. ONE Undo step ("Resized"). What it holds stays where it is. */
  function boxGrab(e: PointerEvent, id: string, h: Handle) {
    const r = wall.byId.get(id);
    const el = looseEls.get(id);
    if (!mine || !r || !el) return;
    e.preventDefault();
    void nudges.commit();
    const b0 = looseBox(r);
    const r0 = stage!.getBoundingClientRect();
    let pt = { x: e.clientX, y: e.clientY, alt: e.altKey };
    const inWorld = () => toWorld(cam, { x: pt.x - r0.left, y: pt.y - r0.top });
    const from = inWorld();
    let now = b0;
    let frameId = 0;
    let armed = false;
    let others = snapTargets(new Set([id]));
    store.carrying = true;
    rightClick.carrying = true;
    const draw = (b: Box) => {
      for (const x of [el, selEls.get(id)]) {
        if (!x) continue;
        x.style.transform = `translate(${b.x}px, ${b.y}px)`;
        x.style.width = `${b.w}px`;
        x.style.height = `${b.h}px`;
      }
      const label = labelEls.get(id);
      if (label) {
        label.style.transform = `translate(${b.x}px, ${b.y}px)`;
        label.style.maxWidth = `${b.w}px`;
      }
      followThing(id, b);
    };
    const frame = (pan = true) => {
      frameId = 0;
      const p = pan ? edgePan(pt, r0) : { x: 0, y: 0 };
      if (!p.x && !p.y) armed = true;
      else if (armed) {
        stopEase();
        moveTo(panBy(cam, p.x, p.y));
        if (movedOn(others.at)) others = snapTargets(new Set([id]));
      }
      const w = inWorld();
      const s = snapResize(b0, h, w.x - from.x, w.y - from.y, others.boxes, pt.alt ? 0 : SNAP_PX / cam.zoom, ZONE_MIN);
      now = s.box;
      draw(now);
      if (JSON.stringify(guides) !== JSON.stringify(s.guides)) guides = s.guides;
      if (armed && (p.x || p.y)) frameId = requestAnimationFrame(() => frame());
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      pt = { x: ev.clientX, y: ev.clientY, alt: ev.altKey };
      if (!frameId) frameId = requestAnimationFrame(() => frame());
    }, () => up(), presses);
    const end = async (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      frameId = 0;
      if (!cancel) frame(false);
      store.carrying = false;
      rightClick.carrying = false;
      guides = [];
      const want = { x: Math.round(now.x), y: Math.round(now.y), w: Math.round(now.w), h: Math.round(now.h) };
      const ok = !cancel && (want.x !== b0.x || want.y !== b0.y || want.w !== b0.w || want.h !== b0.h) && (await wall.resize(id, want).catch(() => false));
      if (!ok) {
        const back = wall.byId.get(id) ?? r;
        draw(back);
      } else await keepNudged();
    };
    const up = () => void end(false);
    const off = () => void end(true);
    const stopEsc = escCalls(() => void end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }

  /** A picture's corner pressed: its box, the opposite corner staying where it is on the wall, its
   * shape kept (Alt as it goes: free; W7 moved it from Shift, which now turns it), in its own
   * frame when it is turned (wallCrop `turnedResize`); the view pans at the stage's edges, Esc
   * calls it off. ONE Undo step ("Resized"). With Shift as it is pressed, it turns instead
   * (`turnGrab`). */
  function cornerGrab(e: PointerEvent, id: string, c: Corner) {
    const r = wall.byId.get(id);
    const el = looseEls.get(id);
    if (!mine || !r || !el) return;
    if (e.shiftKey) return turnGrab(e, id);
    e.preventDefault();
    void nudges.commit();
    const b0 = spotBox(r);
    const deg = r.rotation;
    const r0 = stage!.getBoundingClientRect();
    let pt = { x: e.clientX, y: e.clientY, free: e.altKey };
    const inWorld = () => toWorld(cam, { x: pt.x - r0.left, y: pt.y - r0.top });
    const from = inWorld();
    let now = b0;
    let frameId = 0;
    let armed = false;
    store.carrying = true;
    rightClick.carrying = true;
    busy = true;
    // (Its size picked from its box as the pull began, until the new box is written: audit L8.)
    resizing = id;
    const draw = (b: Box, d = deg) => {
      for (const x of [el, selEls.get(id)]) {
        if (!x) continue;
        x.style.transform = `translate(${b.x}px, ${b.y}px)`;
        x.style.width = `${b.w}px`;
        x.style.height = `${b.h}px`;
      }
      followThing(id, turnedBox(b, d), { deg: d, w: b.w, h: b.h });
    };
    const frame = (pan = true) => {
      frameId = 0;
      const p = pan ? edgePan(pt, r0) : { x: 0, y: 0 };
      if (!p.x && !p.y) armed = true;
      else if (armed) {
        stopEase();
        moveTo(panBy(cam, p.x, p.y));
      }
      const w = inWorld();
      now = turnedResize(b0, deg, c, w.x - from.x, w.y - from.y, pt.free, PIC_MIN);
      draw(now);
      if (armed && (p.x || p.y)) frameId = requestAnimationFrame(() => frame());
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      pt = { x: ev.clientX, y: ev.clientY, free: ev.altKey };
      if (!frameId) frameId = requestAnimationFrame(() => frame());
    }, () => up(), presses);
    const end = async (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      frameId = 0;
      if (!cancel) frame(false);
      store.carrying = false;
      rightClick.carrying = false;
      const want = { x: Math.round(now.x), y: Math.round(now.y), w: Math.round(now.w), h: Math.round(now.h) };
      let ok = false;
      try {
        // (Refused: said by the writes' guard.)
        ok = !cancel && (want.x !== Math.round(b0.x) || want.y !== Math.round(b0.y) || want.w !== Math.round(b0.w) || want.h !== Math.round(b0.h)) && (await wall.resize(id, want).catch(() => false));
      } finally {
        // (Written or not, its box is its row's again, as drawn by hand: called off or refused,
        // nothing else would put it back; and the bar comes back whatever happened. Audit M3.)
        const back = (ok ? wall.byId.get(id) : null) ?? wall.byId.get(id) ?? r;
        draw(spotBox(back), back.rotation);
        if (resizing === id) resizing = null;
        busy = false;
      }
      if (ok) await keepNudged();
    };
    const up = () => void end(false);
    const off = () => void end(true);
    const stopEsc = escCalls(() => void end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }

  /** A picture turned freely (W7): Shift + a corner pressed, it turns about its middle as the
   * pointer goes round it, snapping to every 45° within 4° (Alt as it goes: free; wallCrop
   * `freeTurn`), its angle shown by the pointer; Esc calls it off. ONE Undo step ("Rotated"). */
  function turnGrab(e: PointerEvent, id: string) {
    const r = wall.byId.get(id);
    const turn = looseEls.get(id)?.querySelector<HTMLElement>(".turn");
    if (!mine || !r || !turn || !stage) return;
    e.preventDefault();
    void nudges.commit();
    const b = spotBox(r);
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const r0 = stage.getBoundingClientRect();
    const world = (x: number, y: number) => toWorld(cam, { x: x - r0.left, y: y - r0.top });
    const from = world(e.clientX, e.clientY);
    let deg = r.rotation;
    let pt = { x: e.clientX, y: e.clientY, free: e.altKey };
    let frameId = 0;
    store.carrying = true;
    rightClick.carrying = true;
    busy = true;
    turning = { deg, x: pt.x - r0.left, y: pt.y - r0.top };
    const outline = selEls.get(id)?.querySelector<HTMLElement>(".sel-turn");
    const draw = (d: number) => {
      for (const x of [turn, outline]) if (x) x.style.transform = d ? `rotate(${d}deg)` : "";
      followThing(id, turnedBox(b, d), { deg: d, w: b.w, h: b.h });
    };
    const frame = () => {
      frameId = 0;
      deg = freeTurn(r.rotation, c, from, world(pt.x, pt.y), pt.free);
      draw(deg);
      turning = { deg, x: pt.x - r0.left, y: pt.y - r0.top };
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      pt = { x: ev.clientX, y: ev.clientY, free: ev.altKey };
      if (!frameId) frameId = requestAnimationFrame(frame);
    }, () => up(), presses);
    const end = async (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      frameId = 0;
      if (!cancel) frame();
      store.carrying = false;
      rightClick.carrying = false;
      turning = null;
      let ok = false;
      try {
        // (Refused: said by the writes' guard.)
        ok = !cancel && deg !== r.rotation && (await wall.setStyle("rotate", [{ id, spot: { rotation: deg } }]).catch(() => false));
      } finally {
        // (Not written, called off or refused: as its row has it, drawn by hand again; the bar
        // comes back whatever happened. Audit M3.)
        if (!ok) draw(wall.byId.get(id)?.rotation ?? r.rotation);
        else say(t("Rotated"));
        busy = false;
      }
    };
    const up = () => void end(false);
    const off = () => void end(true);
    const stopEsc = escCalls(() => void end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }
  /** A free turn going on: its angle and where the pointer is (the stage's px). */
  let turning = $state.raw<{ deg: number; x: number; y: number } | null>(null);
  /** A gesture is moving things by hand (a drag, a pull, a turn): the picture bar waits. */
  let busy = $state(false);

  /** The picture whose corner is pulled now. */
  let resizing = $state<string | null>(null);

  /** The Viewer on this Wall's pictures, in reading order, at `id`. */
  function openPicture(id: string) {
    if (!mine) return;
    openWallViewer(board, rows, id);
  }

  // ---- The picture bar (W7, PureRef's tools): PictureBar, over the pictures selected ----
  // Drawn in the stage's own px over them (under them when there is no room), between the top's
  // fade and the dock, never under the zoom nor covered by a card; it follows the view, and waits
  // while a gesture moves things by hand (`busy`). Each tool is ONE Undo step (`wall.setStyle`),
  // said politely; a quarter turn and a flip play (a quarter of a second, the board's glide), a
  // free turn and a crop are what you drew.
  /** The pictures the bar works on: those of this Wall selected, with the select tool, nothing
   * typed and no thread selected. */
  let barPicsWas: WallItem[] = [];
  let barPics = $derived.by((): WallItem[] => {
    if (!mine || wallUi.tool !== "select" || edit || threadSel) return (barPicsWas = barPicsWas.length ? [] : barPicsWas);
    const out: WallItem[] = [];
    for (const k of selected) {
      const r = isNote(k) ? undefined : wall.byId.get(k);
      if (r?.kind === "picture" && r.board === board) out.push(r);
    }
    // (The same rows: the same list, so a write to another row redoes nothing of the bar.)
    return (barPicsWas = sameList(barPicsWas, out) ? barPicsWas : out);
  });
  /** The bar comes a frame after its pictures are selected: the selection's own frame stays as
   * light as it was (on a big Wall at a slow CPU, the bar made in it was a fifth more). */
  let barOn = $state(false);
  $effect(() => {
    if (!barPics.length) return void (barOn = barHold = false);
    if (barOn) return;
    const f = requestAnimationFrame(() => (barOn = true));
    return () => cancelAnimationFrame(f);
  });
  /** Nudges shown by hand: the bar follows them. */
  let picStir = $state(0);
  let picBarW = $state(0);
  let picBarH = $state(40);
  /** Where the bar goes (the stage's px), and whether it sits under them / opens "More" upwards;
   * null: not shown (none selected, a gesture, out of view). */
  let picBar = $derived.by(() => {
    const list = barPics;
    if (!list.length || !barOn || busy || !stageW || !wallUi.shows || wallUi.gliding) return null;
    void picStir;
    const boxes = untrack(() => list.map((r) => looseBox(r)));
    // (A crop going on: over its whole picture, which shows round it.)
    const c = cropping;
    if (c && list.length === 1 && c.id === list[0].id) boxes.push(localBounds(untrack(() => ({ ...spotBox(list[0]), rotation: list[0].rotation })), c.frame.full));
    const b = bounds(boxes)!;
    // (The outline and its handles round them: the bar clear of them.)
    const s = { x: cam.x + b.x * cam.zoom - 6, y: cam.y + b.y * cam.zoom - 6, w: b.w * cam.zoom + 12, h: b.h * cam.zoom + 12 };
    if (s.x > stageW || s.y > stageH || s.x + s.w < 0 || s.y + s.h < 0) return null;
    const bottom = stageH - Math.max(8, barFloor);
    const at = barSpot({ x: s.x + 2, y: s.y, line: s.h }, { w: picBarW, h: picBarH }, { w: stageW, top: BAR_TOP, bottom });
    // (In use, the pointer on it or the keys in it, it stays where it is on the wall: a quarter
    // turn or a new size moves the pictures' top, never the button about to be pressed again.)
    // (Over them, it is kept by its foot, under them by its head: its hint opening grows it away
    // from the pictures, never over them.)
    const ids = list.map((r) => r.id).join();
    const k = barKeep;
    if (barHold && k && k.zoom === cam.zoom && k.ids === ids) return { at: { x: k.x + cam.x, y: (k.below ? k.y : k.y - picBarH) + cam.y }, below: k.below };
    const below = at.y > s.y;
    barKeep = { x: at.x - cam.x, y: (below ? at.y : at.y + picBarH) - cam.y, zoom: cam.zoom, ids, below };
    return { at, below };
  });
  /** What the dock and the corner take at the stage's foot, read as the bar comes and as the stage
   * changes size, never at each frame of a pan (it reads the page's layout). */
  let barFloor = $state(0);
  /** The bar is wanted (a boolean: a write to a picture selected, which makes `barPics` again,
   * never reads the page's layout again. Audit L4.) */
  let barWanted = $derived(barPics.length > 0 && !busy);
  $effect(() => {
    void stageW;
    void stageH;
    if (barWanted) untrack(() => (barFloor = bottomTaken()));
  });
  /** The bar in use (the pointer on it, the keys in it): it stays put (`barKeep`, where it was on
   * the wall); let go, it eases to its place (`barEase`). */
  let barHold = $state(false);
  let barKeep: { x: number; y: number; zoom: number; ids: string; below: boolean } | null = null;
  let barEase = $state(false);
  let barEaseTimer: ReturnType<typeof setTimeout> | undefined;
  function holdBar(on: boolean) {
    if (barHold === on) return;
    barHold = on;
    if (on || reduce.matches) return;
    barEase = true;
    clearTimeout(barEaseTimer);
    barEaseTimer = setTimeout(() => (barEase = false), 260);
  }
  $effect(() => () => clearTimeout(barEaseTimer));
  /** Where the bar is drawn: where it goes, or, as it goes away, where it was (its way out reads
   * it after `picBar` is gone). */
  let barLast: { at: Point; below: boolean } = { at: { x: 0, y: 0 }, below: false };
  let barPlace = $derived(picBar ? (barLast = picBar) : barLast);
  /** The bar's element (Tab from its picture comes into it). */
  let picBarEl = $state<HTMLElement>();
  /** The see-through shown as the slider moves, before it is written. */
  let peek = $state.raw<{ ids: ReadonlySet<string>; opacity: number } | null>(null);
  let barOpacity = $derived(peek?.opacity ?? (barPics.length ? pictureLook(barPics[0].style).opacity : 1));

  /** The Undo label of each tool, said as it is used. */
  const TOOL_SAID: Record<StyleTool, Key> = {
    actual: "Set to actual size",
    rotate: "Rotated",
    flip: "Flipped",
    crop: "Cropped",
    uncrop: "Whole picture back",
    grey: "Made grey",
    colour: "Back in colour",
    "see-through": "See-through changed",
    pack: "Packed",
    align: "Aligned",
    reset: "Picture reset",
  };
  /** A tool's step written: said, and (`play`) its move played on the pictures, once drawn. */
  async function styleStep(tool: StyleTool, changes: { id: string; style?: Record<string, unknown>; spot?: Partial<WallSpot> }[], play?: (ids: string[]) => void): Promise<boolean> {
    if (!changes.length) return false;
    // (Refused: said by the writes' guard, backend.ts `guardWrites`.)
    const ok = await wall.setStyle(tool, changes).catch(() => false);
    if (!ok) return false;
    say(t(TOOL_SAID[tool]));
    if (play && !reduce.matches && changes.length <= 12) {
      await tick();
      play(changes.map((c) => c.id));
    }
    return true;
  }
  /** A quarter turn played: each picture comes round from where it was (the turn's own short way). */
  function playTurn(ids: string[], by: number) {
    for (const id of ids) looseEls.get(id)?.querySelector<HTMLElement>(".turn")?.animate([{ rotate: `${-by}deg` }, { rotate: "0deg" }], { duration: 260, easing: GLIDE });
  }
  /** A flip played: each picture turns over about its middle, as a card does, the way it was flipped
   * as seen. */
  function playFlip(ids: string[], axis: "x" | "y") {
    for (const id of ids) looseEls.get(id)?.querySelector<HTMLElement>(".turn")?.animate([{ scale: axis === "x" ? "-1 1" : "1 -1" }, { scale: "1 1" }], { duration: 300, easing: GLIDE });
  }
  /** Two or more things Pack and Align move are selected (zones never move: audit L6). */
  let laidOutMany = $derived([...selected].filter((k) => isNote(k) || wall.byId.get(k)?.kind !== "zone").length > 1);
  /** Pictures that couldn't be shown since they came (their file unreadable): plain tiles. */
  let failedPics = $state.raw<ReadonlySet<string>>(new Set());
  /** A picture's strokes all erased ("Erase its strokes" in its menu: the keyboard's way to them),
   * ONE step, said as the eraser says it (W9 fix round, audit M5). */
  function eraseAll(id: string) {
    const ids = wall.inksOf(id).map((k) => k.row.id);
    void wall.erase(ids).then(
      (ok) => ok && say(t(erasedWords(ids.length))),
      () => {},
    );
  }
  /** The pencil's strokes the eraser is over, faded until it is let go (W9: WallPencil). */
  let inkErasing = $state.raw<ReadonlySet<string>>(new Set());
  /** A picture drawn as a plain tile (over 100 MP, its size unknown or its file unreadable): there is
   * nothing to crop. Audit L8. */
  const isTile = (r: WallItem) => failedPics.has(r.id) || pickRung({ px_w: r.px_w, px_h: r.px_h }, 1, 1) === "tile";
  /** The rows of what is selected (but zones) with their boxes as drawn: what Pack and Align move. */
  async function laidOut(): Promise<{ id: string; row: WallItem; box: Box }[]> {
    const things = [...selected];
    const notes = noteKeys(things);
    if (notes.some((n) => !wall.noteRow(boardKey, n))) await wall.settle(boardKey);
    const out: { id: string; row: WallItem; box: Box }[] = [];
    for (const k of things) {
      const id = isNote(k) ? wall.noteRow(boardKey, k)?.id : k;
      const row = id ? wall.byId.get(id) : undefined;
      const box = boxOf(k);
      if (!id || !row || !box || row.kind === "zone") continue;
      out.push({ id, row, box });
    }
    return out;
  }
  /** A press on the bar (or its "More"). */
  async function barAct(a: BarAct) {
    const list = barPics;
    if (!mine || !list.length) return;
    // (A crop going on is kept first, but by Crop itself.)
    if (cropping && a.do !== "crop") await keepCrop();
    await nudges.commit();
    const now = list.map((r) => wall.byId.get(r.id)).filter((r): r is WallItem => !!r);
    switch (a.do) {
      case "actual":
        await styleStep(
          "actual",
          now.filter((r) => r.px_w && r.px_h).map((r) => ({ id: r.id, spot: actualSpot(spotOf(r), { w: r.px_w!, h: r.px_h! }, pictureLook(r.style).crop) })),
        );
        return;
      case "rotate":
        await styleStep(
          "rotate",
          now.map((r) => ({ id: r.id, spot: { rotation: quarterTurn(r.rotation) } })),
          (ids) => playTurn(ids, 90),
        );
        return;
      case "flip-x":
      case "flip-y": {
        const axis = a.do === "flip-x" ? "x" : "y";
        await styleStep(
          "flip",
          now.map((r) => {
            const f = flipSeen(pictureLook(r.style), r.rotation, axis);
            return { id: r.id, style: { flip_x: f.flip_x || null, flip_y: f.flip_y || null }, spot: { rotation: f.rotation } };
          }),
          (ids) => playFlip(ids, axis),
        );
        return;
      }
      case "crop":
        if (cropping) await keepCrop();
        else if (now.length === 1 && !isTile(now[0])) startCrop(now[0]);
        return;
      case "uncrop":
        await styleStep(
          "uncrop",
          now.filter((r) => pictureLook(r.style).crop).map((r) => ({ id: r.id, style: { crop: null }, spot: uncropSpot(spotOf(r), pictureLook(r.style).crop, pictureLook(r.style)) })),
        );
        return;
      case "grey": {
        const grey = !now.every((r) => pictureLook(r.style).grey);
        await styleStep(
          grey ? "grey" : "colour",
          now.map((r) => ({ id: r.id, style: { grey: grey || null } })),
        );
        return;
      }
      case "open": {
        // (Several: the first of them in reading order.)
        const [first] = readingOrder(now.map((r) => ({ id: r.id, x: r.x, y: r.y })));
        if (first) openPicture(first);
        return;
      }
      case "float":
        floatFor(now[0])?.();
        return;
      case "reset":
        await styleStep(
          "reset",
          now.map((r) => ({ id: r.id, style: { flip_x: null, flip_y: null, crop: null, grey: null, opacity: null }, spot: resetSpot(spotOf(r), pictureLook(r.style).crop, r.px_w && r.px_h ? { w: r.px_w, h: r.px_h } : null) })),
        );
        return;
      case "pack":
      case "align": {
        const things = await laidOut();
        if (things.length < 2) return;
        const to = a.do === "pack" ? shelfPack(things) : alignTo(things, (a as { side: AlignSide }).side);
        await styleStep(
          a.do,
          things.flatMap(({ id, row, box }) => {
            const p = to.get(id);
            if (!p || (Math.abs(p.x - box.x) < 0.5 && Math.abs(p.y - box.y) < 0.5)) return [];
            const s = row.kind === "picture" ? spotAt(spotOf(row), row.rotation, p) : { ...spotOf(row), x: p.x, y: p.y };
            return [{ id, spot: { x: Math.round(s.x), y: Math.round(s.y) } }];
          }),
        );
        return;
      }
    }
  }
  /** The see-through slider moved (`end`: let go: written, ONE step). */
  function barSee(v: number, end: boolean): Promise<unknown> | void {
    const ids = new Set(barPics.map((r) => r.id));
    if (!end) {
      peek = { ids, opacity: v };
      return;
    }
    const opacity = v >= 0.995 ? null : Math.round(v * 100) / 100;
    const list = barPics.filter((r) => Math.abs(pictureLook(r.style).opacity - (opacity ?? 1)) > 0.001);
    return styleStep(
      "see-through",
      list.map((r) => ({ id: r.id, style: { opacity } })),
    ).finally(() => (peek = null));
  }
  /** The keys leave the bar: on to the next thing (1), or back onto its picture (-1). */
  function barLeave(by: 1 | -1) {
    if (by > 0) walk(1);
    else keysOn(kb, false);
  }

  // ---- A crop (W7): the bar's Crop, then the frame dragged (WallPicture draws it) ----
  // The whole picture shows round the part kept, darkened; the frame's corners, sides and body are
  // dragged (`cropGrab`), or moved by the keys as seen on screen (the arrows move it, Ctrl+arrows
  // size it by the side seen at the right or the bottom; Shift: ten times; wallCrop `cropKeyPlan`,
  // `cropByKey`). Enter, Crop again, or a press anywhere else keeps it ("Cropped", ONE step, with
  // its toast and Undo: the file is never changed); Esc or Ctrl+Z leaves it as it was.
  let cropping = $state.raw<{ id: string; row: WallItem; frame: CropFrame } | null>(null);
  let cropOff: (() => void) | null = null;
  function startCrop(r: WallItem) {
    if (!mine || cropping) return;
    const look = pictureLook(r.style);
    cropping = { id: r.id, row: r, frame: cropStart(r, look.crop, look) };
    cropInView(r, cropping.frame);
    const base = layerCount();
    const keys = (e: KeyboardEvent) => {
      const c = cropping;
      if (!c || composing(e)) return;
      const el = e.target as HTMLElement | null;
      const on: CropKeyOn = el?.closest?.("[data-wall-menus], .more") || layerCount() > base ? "menu" : el?.tagName === "INPUT" ? "input" : el?.closest?.(".pbar button") && !el.closest("[data-crop-tool]") ? "tool" : "frame";
      const plan = cropKeyPlan({ key: e.key, latin: latinKey(e), ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey }, on);
      if (plan.do === "pass") return;
      eat(e, () => {
        if (plan.do === "cancel") endCrop(false);
        else if (plan.do === "keep") void keepCrop();
        else if (plan.do === "move" || plan.do === "size") {
          // (As seen on screen, whatever the picture's turn: wallCrop `cropByKey`.)
          const step = ((e.shiftKey ? 10 : 1) * 2) / cam.zoom;
          cropping = { ...c, frame: { full: c.frame.full, rect: cropByKey(c.frame, c.row.rotation, plan.dir, plan.do === "size", step, CROP_PX / cam.zoom) } };
        }
      });
    };
    // (A press anywhere but the frame, the bar or a menu: kept, and the press goes on. Never a
    // pan's: the middle button, Space or the Hand held, a right press. Audit L9.)
    const away = (e: PointerEvent) => {
      if (e.button !== 0 || spaceHeld || wallUi.tool === "hand") return;
      const t = e.target as Element;
      if (t.closest?.("[data-crop-handle], .pbar, [data-wall-menus]")) return;
      void keepCrop();
    };
    window.addEventListener("keydown", keys, true);
    window.addEventListener("pointerdown", away, true);
    cropOff = () => {
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("pointerdown", away, true);
    };
  }
  /** The whole picture of a crop, and the bar over it, brought into the room between the top's
   * fade and the dock when they aren't there already (a short Wall, a picture near an edge): the
   * view eases out to show them, never in. */
  function cropInView(r: WallItem, f: CropFrame) {
    if (!stageW) return;
    const whole = bounds([looseBox(r), localBounds(spotOf(r), f.full)])!;
    // (Under the top's fade, which the bar keeps clear of, and over the dock.)
    const room = { w: stageW, h: Math.max(1, stageH - BAR_TOP - Math.max(0, barFloor - FIT_MARGIN)) };
    // (The bar over it, with the crop's hint opening in its card: a line, two in the narrow bar.)
    const over = (z: number) => (picBarH + 22 + (wallUi.narrow ? 56 : 36)) / z;
    const s = { x: cam.x + whole.x * cam.zoom, y: cam.y + (whole.y - over(cam.zoom)) * cam.zoom, b: cam.y + (whole.y + whole.h) * cam.zoom, r: cam.x + (whole.x + whole.w) * cam.zoom };
    if (s.x >= 8 && s.r <= stageW - 8 && s.y >= BAR_TOP && s.b <= stageH - Math.max(8, barFloor)) return;
    let to = fit([whole], room, FIT_MARGIN, cam.zoom);
    to = fit([{ ...whole, y: whole.y - over(to.zoom), h: whole.h + over(to.zoom) }], room, FIT_MARGIN, cam.zoom);
    void easeTo({ ...to, y: to.y + BAR_TOP }, 320);
  }
  /** The smallest crop frame side (screen px). */
  const CROP_PX = 12;
  const eat = (e: Event, f: () => void) => {
    e.preventDefault();
    e.stopPropagation();
    f();
  };
  /** The crop ends: as it was (`keep` false), or being kept (its listeners go first). */
  function endCrop(keep: boolean) {
    cropOff?.();
    cropOff = null;
    cropDragOff?.();
    if (!keep) cropping = null;
  }
  /** The crop kept: written as ONE step ("Cropped", or "Whole picture back" when all of it shows
   * again), its box now the part kept, just where it showed; said with Undo. */
  async function keepCrop() {
    const c = cropping;
    if (!c) return;
    endCrop(true);
    const r = wall.byId.get(c.id);
    const look = r ? pictureLook(r.style) : null;
    const out = r && look ? cropEnd(spotOf(r), c.frame, look) : null;
    const same = !r || !out || (JSON.stringify(out.crop) === JSON.stringify(look!.crop) && Math.abs(out.spot.w - r.w) < 0.01 && Math.abs(out.spot.h - r.h) < 0.01);
    const ok = !same && (await styleStep(out!.crop ? "crop" : "uncrop", [{ id: r!.id, style: { crop: out!.crop }, spot: out!.spot }]));
    if (cropping === c) cropping = null;
    if (ok && out!.crop) {
      const n = tileName(r!);
      const file = n && "file" in n ? n.file : null;
      store.showToast(() => (file ? t("Cropped “{name}”. The original is kept", { name: file }) : t("Cropped. The original is kept")), { label: () => t("Undo"), run: () => void store.undo() });
    }
  }
  // (The picture no longer selected alone, gone, or changed under the crop (an Undo): kept if it is
  // only no longer selected, else left as it was.)
  $effect(() => {
    const c = cropping;
    if (!c) return;
    const pics = barPics;
    const row = wall.byId.get(c.id);
    untrack(() => {
      if (!row || row !== c.row) endCrop(false);
      else if (pics.length !== 1 || pics[0].id !== c.id) void keepCrop();
    });
  });
  $effect(() => () => endCrop(false));
  let cropDragOff: (() => void) | null = null;
  /** A crop frame's corner, side or body dragged: in the picture's own frame (its turn undone; its
   * flips are the frame's already), kept inside the whole picture. */
  function cropGrab(e: PointerEvent, id: string, h: CropHandle) {
    const c = cropping;
    if (!mine || !c || c.id !== id) return;
    const deg = c.row.rotation;
    const from = { x: e.clientX, y: e.clientY };
    const start = c.frame.rect;
    let pt = from;
    let frameId = 0;
    const frame = () => {
      frameId = 0;
      const now = cropping;
      if (!now) return;
      const d = toLocal({ x: (pt.x - from.x) / cam.zoom, y: (pt.y - from.y) / cam.zoom }, deg);
      cropping = { ...now, frame: { full: now.frame.full, rect: cropDrag(start, now.frame.full, h, d.x, d.y, CROP_PX / cam.zoom) } };
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      pt = { x: ev.clientX, y: ev.clientY };
      if (!frameId) frameId = requestAnimationFrame(frame);
    }, () => up(), presses);
    const up = () => {
      cancelAnimationFrame(frameId);
      frame();
      off();
    };
    const off = () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      if (cropDragOff === off) cropDragOff = null;
    };
    cropDragOff?.();
    cropDragOff = off;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }

  // The arrows nudge the selection (1 px, Shift: 10), shown at once; written as ONE step once they
  // rest, never twice nor lost: lib/wallNudge.ts (audit M1–M3). An Undo or a Redo writes them
  // first.
  const nudges = new Nudges<Thing>({
    show: (id) => {
      placeSlot(id);
      picStir++;
    },
    write: async (ids, dx, dy) => {
      const list = await rowsOfThings(ids);
      // (A drop still being written as the arrow was pressed: the nudge starts from where it puts
      // the things, or it would write them back beside where they were before it.)
      await wall.answered();
      const ok = await wall.move(list, dx, dy);
      if (ok) say(movedWords([...ids].map(nameOf)));
      return ok;
    },
    drawn: () => tick(),
  });
  /** A drop or a size by a handle just written, with an arrow pressed while it was: the page draws
   * its things at their rows' new spots alone, so they are drawn again with their nudges, in the
   * same frame. (A card showed 1 px behind its arrow until that was written.) */
  async function keepNudged() {
    if (!nudges.busy) return;
    await tick();
    nudges.redraw();
  }
  /** What the burst of nudges going on carries, kept as it started (wallLoose `heldBurst`,
   * audit M1): a zone nudged over a card never picks it up on the way. */
  let burst: HeldBurst<Thing> | null = null;
  function nudge(dx: number, dy: number): boolean {
    if (!mine || !selected.size || dragging) return false;
    burst = heldBurst(burst, selected, nudges.pending, withHeld);
    nudges.add(burst.ids, dx, dy);
    return true;
  }
  /** What a selection moves: itself, and what lies wholly inside each zone in it (a zone nudged
   * carries what it holds, as one dragged by its name does). */
  function withHeld(group: ReadonlySet<Thing>): ReadonlySet<Thing> {
    const zonesMoved = looseBoxes(new Set(), ["zone"]).filter((z) => group.has(z.id));
    if (!zonesMoved.length) return group;
    const things = [...cards.map((n) => ({ id: n as Thing, box: drawnBox(n) })).filter((x): x is { id: Thing; box: Box } => !!x.box), ...looseBoxes(new Set())];
    return carried<Thing>(group, zonesMoved, things, false);
  }
  $effect(() => {
    if (!mine) return;
    return untrack(() => store.holdForUndo(async () => void (await Promise.all([nudges.commit(), keySizes.commit()]))));
  });

  // ---- Words and zones typed in place (W2a) ----
  /** What is typed in now: new words or a new zone (`id` null, drawn here until written), or words
   * or a zone's name there; its style as picked meanwhile (the bar over it). `caret`: where it was
   * clicked (the window's px). */
  type Edit = { kind: "words" | "zone"; id: string | null; x: number; y: number; w: number; h: number; style: Record<string, unknown>; caret: Point | null };
  let edit = $state.raw<Edit | null>(null);
  /** What was typed in, ended, as its end is written: drawn as it ended (its words, its style)
   * until its row says so, never a frame of what it was before. */
  let closing = $state.raw<(Edit & { text: string }) | null>(null);
  /** A zone being drawn with the zone tool (world px). */
  let zoneDraw = $state.raw<Box | null>(null);
  /** How the box typed in now is ended from here (the Wall no longer the one showing, or going),
   * written as it is (its own `typingEnds`). */
  let typingEnd: (() => void) | null = null;
  /** The edit whose end is on its way (ended once). */
  let endedEdit: Edit | null = null;

  /** Words or a zone of this Wall typed in again (a double-click, Enter, F2, its menu, the words
   * tool), selected alone. */
  function startEdit(id: string, caret: Point | null) {
    const r = wall.byId.get(id);
    if (!mine || !r || r.board !== board || (r.kind !== "words" && r.kind !== "zone")) return;
    selected = new Set([id]);
    edit = { kind: r.kind, id, x: r.x, y: r.y, w: r.w, h: r.h, style: { ...r.style }, caret };
  }
  /** New words typed at a world point: the kind and size typed last, the caret on the point
   * (`top`: the point is their top-left corner). */
  function startWords(p: Point, top = false) {
    if (!mine) return;
    const style = { ...wallUi.words };
    const at = top ? { x: Math.round(p.x), y: Math.round(p.y) } : wordsAt(p, style);
    wallUi.tool = "select";
    selected = new Set();
    edit = { kind: "words", id: null, x: at.x, y: at.y, w: 0, h: 0, style, caret: null };
  }
  /** What new words or a zone keep clear of as their spot is looked for: the cards, the words, the
   * pictures and the zones' name lines (a zone itself is behind: over one is fine). */
  function takenBoxes(zones = false): Box[] {
    const names = zoneRows.map((z) => (zones ? looseBox(z) : { x: z.x, y: z.y, w: Math.min(z.w, 320), h: 48 }));
    return [...cards.map(drawnBox).filter((b): b is Box => !!b), ...looseBoxes(new Set(), ["words", "picture"]).map((x) => x.box), ...names];
  }
  /** The middle of the room in view (clear of the top fade and the dock). */
  function roomMiddle(): Point {
    const r = roomInView();
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }
  /** New words in the middle of the view, in free room, always in view (T; audit M3). */
  function newWords() {
    if (!mine) return;
    startWords(spotInView(roomMiddle(), WORDS_ROOM, roomInView(), takenBoxes()), true);
  }
  /** A new zone, named in place at once (Z; brought forward from W5 so a zone can be made docked,
   * where the short dock has no zone tool): round what is selected, else 480 × 320 in free room
   * in the view. Written as ONE step ("Zone added") once its naming ends, as the tool's. */
  function newZone() {
    if (!mine) return;
    const round = zoneAround([...selected].map(boxOf).filter((b): b is Box => !!b));
    const free = round ? null : zoneSpot(roomMiddle(), roomInView(), takenBoxes(true));
    const box = round ?? { ...free!.at, ...ZONE_SIZE };
    wallUi.tool = "select";
    selected = new Set();
    edit = { kind: "zone", id: null, ...box, style: { colour: wallUi.zone }, caret: null };
    // (Named in view: a zone partly out of it (round a selection, or in the free room nearest a
    // full view) is brought in by its name line.)
    if (round || free?.reveal) revealBox({ x: box.x, y: box.y, w: Math.min(box.w, 320), h: 56 });
  }
  /** What is typed in ended (Enter, Esc, a click away), with what is written: drawn so while it is
   * written (wall.svelte.ts `endWords`, `endZone`), then selected. */
  async function endEdit(kind: "words" | "zone", text: string, id: string | null) {
    const e = edit;
    // (Only the one typed in now: a box going late never ends another.)
    if (!e || e.kind !== kind || e.id !== id || e === endedEdit) return;
    endedEdit = e;
    const on = boardKey;
    // (Told from the page's teardown too (the Wall going: the browser blurs the box as it takes
    // it off), where no state may change: the edit it ends is taken now, the rest a moment later,
    // and the edit let go only if no other was started meanwhile.)
    await Promise.resolve();
    if (edit === e) {
      edit = null;
      typingEnd = null;
    }
    const c = { ...e, text };
    closing = c;
    const was = e.id ? wall.byId.get(e.id) : undefined;
    const now = { id: e.id, text: was?.text ?? "", style: was?.style ?? {} };
    let row: WallItem | null = null;
    try {
      if (kind === "words") {
        wallUi.words = wordsStyle(e.style);
        row = await wall.endWords(on, now, { x: e.x, y: e.y, w: e.w, h: 0, rotation: 0 }, text, e.style);
      } else {
        wallUi.zone = zoneColour(e.style);
        row = await wall.endZone(on, now, { x: e.x, y: e.y, w: e.w, h: e.h, rotation: 0 }, text, e.style);
      }
    } finally {
      if (closing === c) closing = null;
    }
    if (row && !gone && mine && !edit) selected = new Set([row.id]);
  }
  /** New words or a new zone as drawn before they are written: drawn with the zone tool, typed
   * in, or ended and being written. */
  let wordsDraft = $derived(edit?.kind === "words" && edit.id == null ? { ...edit, text: "", editing: true } : closing?.kind === "words" && closing.id == null ? { ...closing, editing: false } : null);
  let zoneDraft = $derived(zoneDraw ? { ...zoneDraw, style: { colour: wallUi.zone } as Record<string, unknown>, text: "", naming: false } : edit?.kind === "zone" && edit.id == null ? { ...edit, text: "", naming: true } : closing?.kind === "zone" && closing.id == null ? { ...closing, naming: false } : null);
  /** The selected zones' outlines (and a new one's being named), drawn above the cards. */
  /** The pictures selected whose outline is drawn (not while one is cropped: its frame is). */
  let picSels = $derived(picsDrawn.filter((p) => selected.has(p.row.id) && cropping?.id !== p.row.id).map((p) => p.row));
  let zoneSels = $derived([
    ...looseDrawn.zones.filter((r) => selected.has(r.id)).map((r) => ({ key: r.id, x: r.x, y: r.y, w: r.w, h: r.h, handles: edit?.id !== r.id })),
    ...(zoneDraft?.naming ? [{ key: "", x: zoneDraft.x, y: zoneDraft.y, w: zoneDraft.w, h: zoneDraft.h, handles: false }] : []),
  ]);
  // (The Wall no longer the one showing, or going, while something is typed in: it ends, written
  // as it is, never lost with the view.)
  $effect(() => {
    if (!mine && edit)
      untrack(() => {
        // (Ended from here, even with the window in the back (a notification's jump): its blur
        // would wait for the window.)
        typingEnd?.();
        keysHere();
      });
  });
  /** A style picked in the bar over what is typed in: shown at once, written with its end. */
  function editStyle(style: Record<string, unknown>) {
    if (edit) edit = { ...edit, style };
  }
  /** A zone drawn with the zone tool, from a press on the paper: a drag draws its box, a click
   * makes one of the usual size there; then it is named, in place. */
  function drawZone(e: PointerEvent) {
    const from = toWorld(cam, inStage(e));
    let drawn = false;
    wallUi.tool = "select";
    selected = new Set();
    stage!.setPointerCapture(e.pointerId);
    // (Its button let go where no pointerup came, or its capture lost: let go as last drawn.
    // 1.5.0 audit G-M1.)
    const { move, lost, done } = heldPress(e, (ev: PointerEvent) => {
      const p = toWorld(cam, inStage(ev));
      if (!drawn && Math.hypot((p.x - from.x) * cam.zoom, (p.y - from.y) * cam.zoom) < CLICK_PX) return;
      drawn = true;
      zoneDraw = lassoBox(from, p);
    }, () => up(), presses);
    // (Let go: the zone is made and named. A press called off (the pointer taken away, or Esc
    // while it is drawn): nothing is made. Audit L6.)
    const end = (make: boolean) => {
      stage?.removeEventListener("pointermove", move);
      done();
      stage?.removeEventListener("pointerup", up);
      stage?.removeEventListener("pointercancel", off);
      stage?.removeEventListener("lostpointercapture", lost);
      stopEsc();
      const b = drawn && zoneDraw ? zoneDraw : { x: from.x, y: from.y, ...ZONE_SIZE };
      zoneDraw = null;
      const box = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(Math.max(ZONE_MIN.w, b.w)), h: Math.round(Math.max(ZONE_MIN.h, b.h)) };
      if (make && mine) edit = { kind: "zone", id: null, ...box, style: { colour: wallUi.zone }, caret: null };
    };
    const up = () => end(true);
    const off = () => end(false);
    const stopEsc = escCalls(off);
    stage!.addEventListener("pointermove", move);
    stage!.addEventListener("pointerup", up);
    stage!.addEventListener("pointercancel", off);
    stage!.addEventListener("lostpointercapture", lost);
  }
  /** The words, zones, pictures and visitors selected (and the board's own page, put there) taken off the wall (Delete), ONE step
   * (wallLoose `offTheWall`); the board's own notes stay (a note is deleted from its menu). */
  function removeLoose(): boolean {
    if (!mine || !selected.size) return false;
    const visitorRow = (id: number) => {
      const n = store.noteById(id);
      return n && wall.isPut(board, n) ? (wall.noteRow(board, id)?.id ?? null) : null;
    };
    const ids = offTheWall(selected, (id) => wall.byId.has(id), visitorRow);
    if (ids.length) {
      const notes = ids.every((id) => wall.byId.get(id)?.kind === "note");
      const stay = noteKeys(selected).filter((id) => !visitorRow(id));
      const after = stay.length ? null : keysAfterRemoval(new Set([...selected].filter((k) => !stay.includes(k as number))), new Set());
      void wall.remove(ids);
      selected = new Set(stay);
      say(notes ? t("Taken off the wall") : t("Removed from the wall"));
      after?.();
    } else {
      // (Only the board's own notes: they stay, and the keys say why. Audit L2.)
      say(t("Notes are deleted from their menu"));
    }
    return true;
  }
  /** Pictures (pasted bytes, or files of this computer) put on it in a row centred on `at` (world
   * px), ONE step; then selected, and brought into view when they went out of it. `free` (boxes
   * to keep clear of besides what is on the wall): in the free room in view nearest `at`, as T's
   * words and Z's zones are (the Picture tool, a paste away from the pointer, a drop on the
   * Wall's controls: W2b fix round, OWNER-1); null: exactly at `at` (a drop on the paper, a paste
   * at the pointer, PureRef's way). */
  async function addPictures(sources: readonly (Blob | string)[], at: Point, free: Box[] | null = null) {
    const added = await wall.addPictures(
      board,
      sources.map((source) => ({ source })),
      {
        x: Math.round(at.x),
        y: Math.round(at.y),
        free: free
          ? (size) => {
              // (None in view: the free room nearest, the view then going to them.)
              const p = freeSpot(at, size, roomInView(), [...takenBoxes(), ...free]).at;
              return { x: p.x + size.w / 2, y: p.y + size.h / 2 };
            }
          : undefined,
      },
    );
    if (!added.length || !mine) return;
    selected = new Set(added.map((r) => r.id));
    const b = around(added.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h })));
    if (b) revealBox(b);
  }
  /** Where the pointer is over the stage's paper (the window's px; null: not over it): pictures
   * pasted go there. (Never a layout read as it moves.) */
  let pointer: Point | null = null;
  function pointerAt(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    const over = !(e.target as Element).closest?.(".wall-dock, [data-wall-menus], [data-wall-bar]");
    pointer = over ? { x: e.clientX, y: e.clientY } : null;
  }

  /** Text pasted on it: words in the middle of the view, selected. */
  async function paste(text: string) {
    if (!mine) return;
    // (In free room in the view, as T's: never out of it. Audit M3.)
    const row = await wall.pasteWords(board, text, roomMiddle(), (size) => spotInView(roomMiddle(), size, roomInView(), takenBoxes()));
    if (row && mine) selected = new Set([row.id]);
  }

  /** The bar over what is typed in (its kind and size, or its colour), in the stage's px: above
   * its top-left corner, else under its first line when there is no room above. */
  /** The bar's highest (the stage's px): under the top's 24 px fade, and 6 more. */
  const BAR_TOP = 30;
  let barW = $state(0);
  let barH = $state(44);
  let barAt = $derived.by(() => {
    const e = edit;
    if (!e || !stageW) return null;
    void measured;
    const firstLine = e.kind === "zone" ? 48 : (untrack(() => looseSize.get(e.id ?? "")?.h) ?? 40);
    // (Whole between the top's fade and the dock, flipped under the words when there is no room
    // over them: never over the dock nor above the stage. Audit M3.)
    return barSpot({ x: cam.x + e.x * cam.zoom, y: cam.y + e.y * cam.zoom, line: firstLine * cam.zoom }, { w: barW, h: barH }, { w: stageW, top: BAR_TOP, bottom: stageH - Math.max(8, untrack(bottomTaken)) });
  });

  /** A note to the front or the back of its Wall (its menu). */
  async function order(noteId: number, front: boolean) {
    const [row] = await rowsOf([noteId]);
    if (row) await (front ? wall.toFront([row]) : wall.toBack([row]));
  }

  // ---- The cards' menus ----
  const menus = new Menus();
  setContext<WallCtx>(WALL_CTX, { menus, reveal, order: (id, front) => void order(id, front), takeOut: (id, x, y, w, ghost) => takeOut(id, x, y, w, ghost), get board() { return board; } });
  /** The note whose menu is open (its ⋯, its dot, a right-click), and where. */
  let menuFor = $state<number | null>(null);
  let menuAt = $state.raw<MenuPoint | null>(null);
  // (A right-click on a note of this Wall, Shift+F10 or the Menu key on it: its menu.)
  $effect(() => {
    const a = rightClick.ask;
    if (!mine || a?.kind !== "note") return;
    untrack(() => {
      if (!shownIds.has(a.id)) return;
      const got = takeMenu("note", a.id);
      if (!got) return;
      menuAt = got.at ?? (isFar(a.id) ? menuAnchor(slotEls.get(a.id)?.querySelector(".far"), 4, -8) : null);
      menuFor = a.id;
    });
  });
  // (A far card has no ⋯ of its own: its menu is drawn here, from its right-click; the note asleep
  // under it opens none of its own, or two menus were drawn one over the other.)
  let farMenuFor = $derived(menuFor != null && isFar(menuFor) ? menuFor : null);
  $effect(() => {
    const id = farMenuFor;
    if (id == null) return;
    return menus.open(`far:${id}`, id, farMenu, () => (menuFor = null));
  });
  // (The view moved: a menu left where its card was would point at nothing.)
  function closeMenus() {
    if (menus.list.length) menus.closeAll();
  }
  /** The words or zone whose menu is open (a right-click on them), and where. */
  let thingMenu = $state.raw<{ id: string; at: MenuPoint | null; keys?: boolean } | null>(null);
  $effect(() => {
    const m = thingMenu;
    if (!m) return;
    return menus.open(`thing:${m.id}`, -1, looseMenu, () => (thingMenu = null));
  });
  /** The row the words', zone's or picture's menu was opened on (kept as it closes). */
  let menuThing = "";
  function openThingMenu(id: string, e: MouseEvent | null, at: MenuPoint | null = null) {
    // (Never in the middle of a carry, as for the notes and the board.)
    if (!mine || rightClick.carrying) return;
    keysHere();
    if (!selected.has(id)) selected = new Set([id]);
    menuFor = null;
    menuThing = id;
    // (From the keyboard (Shift+F10, the Menu key): under it, the keyboard on the look picked.)
    thingMenu = { id, at: e ? { x: e.clientX, y: e.clientY } : at, keys: !e };
  }
  /** Its menu's first item: a picture opens in the Viewer; words or a zone are typed in again. */
  function thingEdit(id: string) {
    if (wall.byId.get(id)?.kind === "picture") openPicture(id);
    else startEdit(id, null);
  }
  /** The notes of this Wall, in reading order, as a picture's menu offers them ("Put in a
   * note…"). */
  function wallNotes(): { id: number; title: string; color: string }[] {
    const list = cards.map((id) => ({ id, x: spots.get(id)?.x ?? 0, y: spots.get(id)?.y ?? 0 }));
    return readingOrder(list).flatMap((id) => {
      const n = store.noteById(id);
      return n ? [{ id, title: noteTitle(n), color: (look.dark ? swatchOf(n, store.custom).dark : swatchOf(n, store.custom).light).dot }] : [];
    });
  }
  /** The look picked in a words' or a zone's menu: written at once, ONE step. */
  function restyle(id: string, style: Record<string, unknown>) {
    const r = wall.byId.get(id);
    if (!r) return;
    if (r.kind === "words") {
      wallUi.words = wordsStyle(style);
      void wall.setWords(id, r.text ?? "", style);
    } else if (r.kind === "zone") {
      wallUi.zone = zoneColour(style);
      void wall.setZone(id, r.text ?? "", style);
    }
  }

  // A words row or a zone found by Search (wallTrip `showThing`): once this Wall shows, settled,
  // the view goes to it (panned, the zoom kept when it fits) and it glows.
  $effect(() => {
    const s = wallUi.seek;
    if (!s || s.board !== board || !mine || !wallUi.shows || wallUi.gliding || !stageW) return;
    untrack(() => {
      wallUi.seek = null;
      const r = wall.byId.get(s.id);
      if (!r || Date.now() - s.at > 4000) return;
      const b = looseBox(r);
      const bottom = Math.max(24, bottomTaken());
      const roomW = stageW - 48;
      const roomH = stageH - 24 - bottom;
      const to = b.w * cam.zoom <= roomW && b.h * cam.zoom <= roomH ? panBy(cam, stageW / 2 - (cam.x + (b.x + b.w / 2) * cam.zoom), (stageH - bottom + 24) / 2 - (cam.y + (b.y + b.h / 2) * cam.zoom)) : fitAbove([b], size(), bottomTaken());
      void easeTo(to, 360).then(() => (wallUi.glow = { id: r.id, at: Date.now() }));
    });
  });

  // ---- Threads (W3a) ----
  // Drawn from the rows (lib/wallThreads.ts: the sides, the curve; only those of what moved are
  // worked out again), under the cards, by WallThreads; one whose end isn't drawn here is hidden.
  let linkRows = $derived(wall.linksOf(board));
  /** The threads' scale for the zoom last settled (`decideFar`). */
  let threadInk = $state(untrack(() => inkAt(cam.zoom)));
  const shapes = new ShapeCache();
  let threadsUi = $state<ReturnType<typeof WallThreads>>();
  /** A thing's end as it is drawn now (null: not on this Wall). A note's meets its threads level
   * with its head. */
  function endOfThing(k: Thing): End | null {
    if (isNote(k)) {
      const b = drawnBox(k);
      return b ? { box: b, head: NOTE_HEAD } : null;
    }
    const r = wall.byId.get(k);
    if (!r || r.board !== board || r.kind === "note") return null;
    // (A turned picture's threads meet its turned outline, not the upright box round it: W7 fix
    // round, the owner's call.)
    return r.kind === "picture" && r.rotation ? { box: looseBox(r), turn: { deg: r.rotation, w: r.w, h: r.h } } : { box: looseBox(r) };
  }
  /** The threads drawn: those whose two ends are drawn here (a note's only while its card is:
   * not archived, deleted, of the other space). */
  let threadsWas: DrawnThread[] = [];
  let threads = $derived.by((): DrawnThread[] => {
    void measured;
    const alive = new Set(cards);
    const now = threadsDrawn(
      linkRows,
      (id) => {
        const r = wall.byId.get(id);
        return rowEnd(r, board, alive, () => (r ? endOfThing(r.kind === "note" ? r.note_id! : r.id) : null));
      },
      shapes,
      threadInk,
      // (A stored "then" between things that aren't two notes is drawn just a line.)
      linksNotes,
    );
    // (A thread drawn the same, its ends where they were: the very same, and all of them the same
    // list when none changed. Its shape is the cache's own while its ends' boxes are the same.)
    return (threadsWas = keptItems(threadsWas, now, (x) => x.id, (a, b) => a.shape === b.shape && a.kind === b.kind && a.label === b.label && a.from === b.from && a.to === b.to && a.bend.from === b.bend.from && a.bend.to === b.bend.to && a.bend.curve === b.bend.curve));
  });
  /** The threads on the page: those whose curve comes within a screen of the view (looked at again
   * as the words and zones are, `looseAt`), and the one selected or whose word is typed. (All of a
   * big Wall's threads in its layer made each tile a pan brings in slower to draw.) */
  let threadsOnWas: DrawnThread[] = [];
  let threadsOn = $derived.by(() => {
    if (stageW <= 0) return threads;
    const near = viewBox(looseAt, { w: stageW, h: stageH }, NEAR * 2);
    return (threadsOnWas = keptList(
      threadsOnWas,
      threads.filter((x) => meets(near, x.shape.box) || x.id === threadSel || x.id === threadWord),
    ));
  });
  /** The threads waking their next card now (lib/wake.ts): drawn in the wake's colour. The same
   * set while the same ones do. */
  let wakingWas = new Set<string>();
  let waking = $derived.by(() => {
    const next = new Set<string>();
    for (const w of wall.woken.values()) for (const v of w.by) if (v.link.board === board) next.add(v.link.id);
    return next.size === wakingWas.size && [...next].every((id) => wakingWas.has(id)) ? wakingWas : (wakingWas = next);
  });
  /** A dark board (a light look's navy blueprint): the threads drawn over a band of the cards'
   * paper (W3b fix round, audit L1), in the dark mode only: in the light mode they take the dark
   * mode's inks on it, with no band (`ink`). */
  let darkBoard = $derived(lookIsDark(look.shown));
  /** The inks of what is drawn on the paper itself (words, threads, zones' names, the hint): the
   * paper's, not the mode's, when they differ (wallInk: a dark board in the light mode, a light one
   * in the dark mode). Set on the stage as `--p-…`, taken by every `.on-paper` mark (one block,
   * below). W4 fix round, audit M1, M2, L1, L5. */
  let ink = $derived(paperInk(look.shown, look.dark));
  let inkVars = $derived(paperInkVars(ink));
  /** Zones' bands drawn as on a dark paper (the board's, not the mode's). */
  let zonesDark = $derived(paperDark(ink, look.dark));
  /** The thread lit (a note's "→ Delivery" foot clicked in the columns: W3b), drawn in the accent a
   * moment. */
  let lit = $state<string | null>(null);
  let litTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(litTimer));
  // Once this Wall shows, settled (its notes landed), the view goes to the thread asked for (whole
  // in view when it fits; it stays when it is in view already) and it is lit (wallView
  // `lightPlan`).
  $effect(() => {
    const l = wallUi.light;
    if (!l || l.board !== board || !mine || !wallUi.shows || wallUi.gliding || !stageW) return;
    untrack(() => {
      wallUi.light = null;
      const x = threads.find((y) => y.id === l.id);
      if (!x) return;
      const plan = lightPlan(cam, x.shape.box, size(), bottomTaken(), l.at, Date.now());
      if (plan.do === "drop") return;
      if (plan.do !== "stay") void easeTo(plan.cam, 360);
      lit = x.id;
      clearTimeout(litTimer);
      litTimer = setTimeout(() => (lit = null), LIT_MS);
      // (Asked from the keyboard (the foot's button): the keyboard comes with it, on that thread.)
      if (l.keys) keysOn({ kind: "thread", id: x.id }, false);
    });
  });
  /** A thing moved by hand to `box` (world px): its threads follow it. */
  function followThing(k: Thing, box: Box, turn?: EndTurn) {
    const row = isNote(k) ? wall.noteRow(board, k)?.id : k;
    if (row) threadsUi?.follow(row, box, turn);
  }
  /** How far a side's dot sits outside a thing (world px: `DOT_OUT` on screen). */
  let dotOut = $derived(DOT_OUT / cam.zoom);
  /** The thread selected (a thing selected lets it go), the one under the pointer, and the one
   * whose word is typed. */
  let threadSel = $state<string | null>(null);
  let threadHover = $state<string | null>(null);
  let threadWord = $state<string | null>(null);
  $effect(() => {
    if (selected.size) untrack(() => (threadSel = null));
  });
  $effect(() => {
    const on = new Set(threads.map((x) => x.id));
    untrack(() => {
      if (threadSel && !on.has(threadSel)) threadSel = null;
      if (threadHover && !on.has(threadHover)) threadHover = null;
      if (threadWord && !on.has(threadWord)) threadWord = null;
    });
  });
  function selectThread(id: string) {
    if (!mine) return;
    selected = new Set();
    threadSel = id;
  }
  /** The thread a press or the pointer at `e` is on (6 screen px either side), on bare paper. */
  function threadUnder(e: { clientX: number; clientY: number }): string | null {
    if (!threads.length || !stage) return null;
    return threadAt(
      threads.map((x) => [x.id, x.shape] as const),
      toWorld(cam, inStage(e)),
      6 / cam.zoom,
    );
  }
  /** The thing an element is part of on this Wall (a dot drawn for it too), or null. */
  function thingOf(t: Element | null): Thing | null {
    const dot = t?.closest<HTMLElement>("[data-dot-of]");
    if (dot) return dotThing(dot.dataset.dotOf);
    const n = t?.closest<HTMLElement>("[data-wall-note]");
    if (n && stage?.contains(n)) return Number(n.dataset.wallNote);
    const w = t?.closest<HTMLElement>("[data-wall-thing]");
    const id = w?.dataset.wallThing;
    return w && id && id !== "new" && stage?.contains(w) && wall.byId.has(id) ? id : null;
  }
  /** The thing at (x, y) (the window's px) on this Wall a thread from `not` would join ("paper":
   * none there; null: off the Wall, or back on `not` itself, never what lies beneath it). */
  function thingUnder(x: number, y: number, not: Thing): Thing | "paper" | null {
    const hits = function* (): Generator<Thing | "paper" | "out" | null> {
      for (const el of document.elementsFromPoint(x, y)) {
        if (!stage?.contains(el) || el.closest(".wall-dock, [data-wall-bar]")) return yield "out";
        const k = thingOf(el);
        if (k == null && (el === stage || el.classList.contains("cards"))) return yield "paper";
        yield k;
      }
    };
    return thingAlong(hits(), not);
  }
  /** The thing a thread from `not` would join at (x, y) (the window's px; `p`: the world's): the
   * thing there, else one whose dot is just there, else the zone whose body holds it. */
  function joinTarget(x: number, y: number, p: Point, not: Thing): Thing | null {
    const u = thingUnder(x, y, not);
    return u === "paper" ? (thingByDot(p, not) ?? zoneUnder(p, not)) : u;
  }
  /** The zone whose body holds `p` (world px), but `not`: a zone's body lets presses through, so a
   * thread finds it here. */
  function zoneUnder(p: Point, not: Thing | null): string | null {
    return zoneRows.length ? zoneAt(zoneRows.map((r) => ({ id: r.id, z: r.z, box: looseBox(r) })), p, not) : null;
  }

  // The four dots of the thing hovered (with the select or the thread tool, nothing carried):
  // drag from one onto another thing to draw a thread; the pointer may cross the few px between
  // the thing and its dots.
  let hoverKey = $state<Thing | null>(null);
  let hoverOff: ReturnType<typeof setTimeout> | undefined;
  function hoverAt(e: PointerEvent) {
    if (!live || e.pointerType === "touch" || drawingThread) return;
    const t = e.target as Element;
    clearTimeout(hoverOff);
    if (t.closest("[data-dot-of]")) return;
    const k = thingOf(t);
    if (k != null) hoverKey = k;
    else hoverOff = setTimeout(() => (hoverKey = null), 260);
  }
  /** A zone's name line as it is drawn (world px; null: not drawn). */
  function zoneNameBox(id: string): Box | null {
    const el = stage?.querySelector<HTMLElement>(`[data-wall-zone="${CSS.escape(id)}"] .zn`);
    const r = el?.getBoundingClientRect();
    const s = stage?.getBoundingClientRect();
    if (!r || !s || !r.width) return null;
    const a = toWorld(cam, { x: r.left - s.left, y: r.top - s.top });
    return { x: a.x, y: a.y, w: r.width / cam.zoom, h: r.height / cam.zoom };
  }
  let hovered = $derived.by((): Hovered | null => {
    const k = hoverKey;
    // (While a thread is drawn, the dots of the thing it would join: to aim at a side.)
    // (Not on a picture being cropped: its frame has the pointer. W7 fix round.)
    if (k == null || !mine || (wallUi.tool !== "select" && wallUi.tool !== "thread") || (rightClick.carrying && !draft) || edit || spaceHeld || panning || lasso || threadWord || cropping) return null;
    void measured;
    void spots;
    void rows;
    const end = endOfThing(k);
    if (!end) return null;
    // (No dot over the next card, words or picture: a press there grabs that thing.)
    const hit = DOT_HIT / 2 / cam.zoom;
    const r = dotOut + hit;
    const near: Box = { x: end.box.x - r, y: end.box.y - r, w: end.box.w + r * 2, h: end.box.h + r * 2 };
    const others: Box[] = [];
    for (const o of grid.query(near)) {
      const b = o !== k ? drawnBox(o) : null;
      if (b) others.push(b);
    }
    for (const x of rows) if ((x.kind === "words" || x.kind === "picture") && x.id !== k && meets(near, looseBox(x))) others.push(looseBox(x));
    // (A zone's body takes no press, but its name line does: as it is drawn, else its band
    // across the top, as tall as its name line.)
    const nameH = Math.max(ZONE_PAD.top, (far ? farPx : 19) * 2.4);
    for (const z of zoneRows) {
      const band = { x: z.x, y: z.y, w: z.w, h: nameH };
      if (z.id !== k && meets(near, band)) others.push(untrack(() => zoneNameBox(z.id)) ?? band);
    }
    return { key: k, end, sides: dotsShown(end, dotOut, others, hit) };
  });

  // A thread drawn: dragged from a dot (or from a thing, the thread tool in hand) onto another
  // thing; or, a click, the thing picked, then the next thing clicked. Let go on the paper, or
  // Esc: nothing. ONE step ("Thread drawn"). Two things already joined: that thread selected.
  let draft = $state.raw<Draft | null>(null);
  /** A thing picked (a click with the thread tool, or on a dot), waiting for the second. */
  let threadFrom: Picked<Thing> | null = null;
  let drawingThread = false;
  function setPicked(from: Picked<Thing> | null) {
    threadFrom = from;
    wallUi.threadPicked = !!from;
  }
  /** The thread's kind between two things as drawn now. */
  function kindOf(a: Thing, b: Thing): WallLinkKind {
    const k = (x: Thing) => ({ kind: isNote(x) ? "note" : (wall.byId.get(x)?.kind ?? "words") });
    return kindFor(k(a), k(b));
  }
  /** The thing whose side's dot is at `p` (world px; off the thing, on the paper), but `not`. */
  function thingByDot(p: Point, not: Thing): Thing | null {
    const reach = 14 / cam.zoom;
    const r = dotOut + reach;
    const near: Box = { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 };
    const keys: Thing[] = [...grid.query(near), ...rows.filter((x) => x.kind !== "note" && meets(near, looseBox(x))).map((x) => x.id)];
    for (const k of keys) {
      const e = k !== not ? endOfThing(k) : null;
      if (e && dotNear(e, p, dotOut, reach)) return k;
    }
    return null;
  }
  /** The thread being drawn from `from` to the pointer at (x, y) (the window's px). */
  function draftTo(from: Picked<Thing>, x: number, y: number) {
    const a = endOfThing(from.key);
    const r = stage?.getBoundingClientRect();
    // (Picked by a tap: no line to a pointer that isn't there.)
    if (!a || !r || from.touch) return void (draft = null);
    const p = toWorld(cam, { x: x - r.left, y: y - r.top });
    // (On a thing, on one of its dots just off it, or in a zone's body.)
    const k = joinTarget(x, y, p, from.key);
    const b = k != null ? endOfThing(k) : null;
    // (Over a thing: its dots, to aim at a side, and the very thread it would be.)
    hoverKey = k;
    if (k != null && b) {
      const to = from.side ? dotNear(b, p, dotOut, 14 / cam.zoom) : null;
      const kind = kindOf(from.key, k);
      draft = { shape: threadShape(a, b, from.side && to ? { from: from.side, to } : {}, kind, threadInk), kind, target: { box: b.box, note: isNote(k) } };
    } else draft = { shape: draftShape(a, from.side, p, threadInk), kind: "line", target: null };
  }
  /** Two things joined by a new thread ("Thread drawn"), or the thread that joins them already
   * selected. `bend`: the two sides, when it was drawn from a dot onto a dot. */
  async function join(a: Thing, b: Thing, bend: Record<string, unknown>) {
    wallUi.tool = toolAfter(wallUi.tool);
    const [ra] = await rowsOfThings([a]);
    const [rb] = await rowsOfThings([b]);
    const plan = joinPlan(wall.linksOf(board), ra, rb);
    if (!plan) return;
    if ("select" in plan) return selectThread(plan.select);
    await wall.link(board, ra, rb, undefined, bend);
  }
  /** A thread being drawn from a thing picked called off (Esc). */
  function threadOff(): boolean {
    if (!threadFrom && !draft) return false;
    setPicked(null);
    draft = null;
    hoverKey = null;
    return true;
  }
  /** A press on a thing's dot (`side`), or on a thing with the thread tool (`side` null): dragged,
   * the thread is drawn to where it is let go; clicked, the thing is picked (`threadFrom`). */
  function startThread(e: PointerEvent, key: Thing, side: Side | null) {
    if (!mine || !stage) return;
    e.preventDefault();
    e.stopPropagation();
    keysHere();
    closeMenus();
    setPicked(null);
    const from = { key, side };
    const x0 = e.clientX;
    const y0 = e.clientY;
    let at = { x: x0, y: y0 };
    let started = false;
    let frameId = 0;
    let armed = false;
    const r0 = stage.getBoundingClientRect();
    const frame = () => {
      frameId = 0;
      const p = edgePan(at, r0);
      if (!p.x && !p.y) armed = true;
      else if (armed) {
        stopEase();
        moveTo(panBy(cam, p.x, p.y));
      }
      draftTo(from, at.x, at.y);
      if (armed && (p.x || p.y)) frameId = requestAnimationFrame(frame);
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < CLICK_PX) return;
        started = true;
        drawingThread = true;
        rightClick.carrying = true;
        threadSel = null;
      }
      at = { x: ev.clientX, y: ev.clientY };
      if (!frameId) frameId = requestAnimationFrame(frame);
    }, () => up(), presses);
    const end = (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      if (!started) {
        // (A click: the thing picked, the next thing clicked joined to it.)
        if (!cancel) {
          setPicked(from);
          draftTo(from, at.x, at.y);
        }
        return;
      }
      drawingThread = false;
      rightClick.carrying = false;
      const r = stage?.getBoundingClientRect();
      const p = r ? toWorld(cam, { x: at.x - r.left, y: at.y - r.top }) : null;
      const to = cancel || !p ? null : joinTarget(at.x, at.y, p, key);
      const b = to != null ? endOfThing(to) : null;
      const toSide = side && b && p ? dotNear(b, p, dotOut, 14 / cam.zoom) : null;
      draft = null;
      hoverKey = null;
      if (to != null) void join(key, to, side && toSide ? { from: side, to: toSide } : {});
    };
    const up = () => end(false);
    const off = () => end(true);
    const stopEsc = escCalls(() => end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }
  /** A press anywhere on the stage, before the things take it: with a thing picked, the second
   * thing joined to it (anything else calls it off); with the thread tool, a thing pressed
   * starts a thread. */
  function downFirst(e: PointerEvent) {
    // (The Wall's own tour showing: no press reaches the Wall. Its layer takes them.)
    if (!mine || wallTour.attached) return;
    const touch = e.pointerType === "touch";
    // (The right button: a drag moves the view, a click is a right-click, as ever.)
    if (e.button === 2 && !touch) return rightPress(e);
    // (A finger: only the thread tool, or a thing it picked, does anything here. L9.)
    if (touch && !threadFrom && wallUi.tool !== "thread") return;
    const t = e.target as Element;
    const chrome = !!t.closest(".wall-dock, [data-wall-menus], [data-wall-bar]");
    const dot = t.closest<HTMLElement>("[data-dot-side]")?.dataset.dotSide as Side | undefined;
    let thing = thingOf(t);
    // (The paper in a zone's body is that zone: a thread to it, or from it with the tool (a
    // thread there is the thread's, then).)
    const bare = t === stage || t.classList.contains("cards") || t.classList.contains("world");
    if (thing == null && bare && stage && (threadFrom || (wallUi.tool === "thread" && !threadUnder(e)))) thing = zoneUnder(toWorld(cam, inStage(e)), null);
    const plan = pressPlan(threadFrom, wallUi.tool, { button: e.button, touch, pan: e.button === 1 || (e.button === 0 && (wallUi.tool === "hand" || spaceHeld)), chrome, thing, dot: dot ?? null });
    if (plan.do === "pass" || plan.do === "pan") return;
    if (plan.do === "start" && !touch) return startThread(e, plan.key, null);
    if (plan.do !== "off" || plan.eat) {
      e.preventDefault();
      e.stopPropagation();
    }
    threadOff();
    if (plan.do === "join") void join(plan.from, plan.to, { ...plan.bend });
    else if (plan.do === "start") {
      // (A tap picks it at once; the next tap on a thing joins them.)
      keysHere();
      closeMenus();
      setPicked({ key: plan.key, side: null, touch: true });
    }
  }
  /** The pointer moving with a thing picked: the thread follows it (once a frame); the view moved
   * under it (a pan, the wheel), the same. */
  let pickFrame = 0;
  let pickAt = { x: 0, y: 0 };
  function pickFollow(x: number, y: number) {
    pickAt = { x, y };
    if (!pickFrame)
      pickFrame = requestAnimationFrame(() => {
        pickFrame = 0;
        if (threadFrom) draftTo(threadFrom, pickAt.x, pickAt.y);
      });
  }
  function threadMove(e: PointerEvent) {
    if (threadFrom) return pickFollow(e.clientX, e.clientY);
    // (Over bare paper, the thread under the pointer shows it can be picked.)
    if (e.buttons || !mine || drawingThread || (wallUi.tool !== "select" && wallUi.tool !== "thread")) return;
    const t = e.target as Element;
    const bare = t === stage || t.classList.contains("cards") || t.classList.contains("world");
    pickAt = { x: e.clientX, y: e.clientY };
    if (!bare) return void (threadHover &&= null);
    if (!pickFrame)
      pickFrame = requestAnimationFrame(() => {
        pickFrame = 0;
        threadHover = threadUnder({ clientX: pickAt.x, clientY: pickAt.y });
      });
  }
  /** The pointer gone off the stage: no thread under it, and the dots go (after the same short
   * while as off a thing). */
  function threadsOut(e: PointerEvent) {
    const to = e.relatedTarget;
    if (to instanceof Node && stage?.contains(to)) return;
    threadHover = null;
    clearTimeout(hoverOff);
    hoverOff = setTimeout(() => (hoverKey = null), 260);
  }
  // (The Wall no longer the one showing, or the tool put down for another: a thing picked is let
  // go. The Hand keeps it: the view moved to find the other thing. Audit M1.)
  $effect(() => {
    if ((!mine || (wallUi.tool !== "thread" && wallUi.tool !== "select" && wallUi.tool !== "hand")) && untrack(() => threadFrom || draft)) untrack(threadOff);
  });

  /** A selected thread's middle dragged: its curve (near the plain curve: none), ONE step
   * ("Thread changed"); Esc calls it off. */
  function bendGrab(e: PointerEvent, id: string) {
    const x = threads.find((y) => y.id === id);
    const l = wall.links.find((y) => y.id === id);
    if (!mine || !x || !l || !stage) return;
    e.preventDefault();
    e.stopPropagation();
    const r0 = stage.getBoundingClientRect();
    const was = x.bend.curve ?? 0;
    let curve = was;
    let at = { x: e.clientX, y: e.clientY };
    let moved = false;
    let frameId = 0;
    rightClick.carrying = true;
    const frame = () => {
      frameId = 0;
      const c = curveFor(x.a, x.b, x.bend, x.kind, toWorld(cam, { x: at.x - r0.left, y: at.y - r0.top }));
      // (Within 8 screen px of the plain curve: plain.)
      curve = Math.abs(c) * cam.zoom < 8 ? 0 : c;
      threadsUi?.bendBy(id, { ...x.bend, curve });
    };
    const { move, done } = heldPress(e, (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < CLICK_PX) return;
      moved = true;
      at = { x: ev.clientX, y: ev.clientY };
      if (!frameId) frameId = requestAnimationFrame(frame);
    }, () => up(), presses);
    const end = async (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      done();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      stopEsc();
      cancelAnimationFrame(frameId);
      rightClick.carrying = false;
      if (!cancel && moved) frame();
      const ok = !cancel && moved && curve !== was && (await wall.setLink(id, { bend: withBend(l.bend, { curve }) }));
      if (!ok) threadsUi?.bendBy(id, null);
    };
    const up = () => void end(false);
    const off = () => void end(true);
    const stopEsc = escCalls(() => void end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
  }

  // A thread's word: typed at its middle (its menu, Enter or F2 with it selected, a double-click
  // on the word), written as it ends, ONE step; emptied, it goes.
  function startWord(id: string) {
    if (!mine) return;
    selected = new Set();
    threadSel = id;
    threadWord = id;
  }
  function endWord(id: string, text: string | null) {
    if (threadWord === id) threadWord = null;
    const label = wordLabel(text);
    if (label != null) void wall.setLink(id, { label });
  }
  /** A word on a thread pressed: the thread selected; selected already, its word is its middle's
   * handle (dragged: its curve). */
  function wordDown(e: PointerEvent, id: string) {
    if (!mine || e.button !== 0) return;
    if (threadSel === id) return bendGrab(e, id);
    e.preventDefault();
    e.stopPropagation();
    keysHere();
    selectThread(id);
  }

  // A thread's menu: a right-click or a double-click on it (or on its word), at the pointer.
  let linkMenu = $state.raw<{ id: string; at: MenuPoint | null; keys?: boolean } | null>(null);
  /** The thread the menu was opened on (kept as it closes). */
  let menuLink = "";
  $effect(() => {
    const m = linkMenu;
    if (!m) return;
    return menus.open(`link:${m.id}`, -1, threadMenu, () => (linkMenu = null));
  });
  function openLinkMenu(id: string, at: MenuPoint | null, keys = false) {
    if (!mine) return;
    keysHere();
    selectThread(id);
    menuFor = null;
    thingMenu = null;
    menuLink = id;
    linkMenu = { id, at, keys };
  }
  /** The thread a right-click or a double-click at `e` is on: its word, or the line on bare
   * paper. */
  function threadAtEvent(e: MouseEvent): string | null {
    const t = e.target as Element;
    const w = t.closest<HTMLElement>("[data-thread-word]");
    if (w) return w.dataset.threadWord ?? null;
    if (thingOf(t) != null || t.closest(".wall-dock, [data-wall-menus], [data-wall-bar], button, input, textarea, [contenteditable]")) return null;
    return threadUnder(e);
  }
  function threadContext(e: MouseEvent) {
    if (!mine || e.defaultPrevented || fromKeys(e)) return;
    const id = threadAtEvent(e);
    if (!id) return;
    e.preventDefault();
    openLinkMenu(id, { x: e.clientX, y: e.clientY });
  }
  function threadDouble(e: MouseEvent) {
    if (!mine) return;
    const t = e.target as Element;
    // (A double-click on its word: the word typed again.)
    const w = t.closest<HTMLElement>("[data-thread-word]")?.dataset.threadWord;
    if (w) return startWord(w);
    const id = threadAtEvent(e);
    if (id) openLinkMenu(id, { x: e.clientX, y: e.clientY });
  }
  /** Both ends of a thread are notes (it may say Then). */
  function linksNotes(l: WallLink): boolean {
    const a = wall.byId.get(l.from_item);
    const b = wall.byId.get(l.to_item);
    return !!a && !!b && mayThen(a, b);
  }

  // ---- Gestures ----
  /** Space held (not typing): a drag pans, whatever the tool. */
  let spaceHeld = $state(false);
  $effect(() => {
    if (!live) return;
    const typing = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing() || e.ctrlKey || e.altKey || e.metaKey) return;
      const a = document.activeElement;
      // (A button with the keyboard on it keeps its Space.)
      if (a && a !== document.body && a.tagName === "BUTTON") return;
      // (The board's keyboard in a card (a line: Space ticks it; its head), as on the board.)
      if (store.focus) return;
      // (Nor while the Wall's own tour shows: its keys are its own.)
      if (wallTour.attached) return;
      e.preventDefault();
      spaceHeld = true;
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && (spaceHeld = false);
    const off = () => (spaceHeld = false);
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", off);
      spaceHeld = false;
    };
  });

  /** A point of the page in the stage. (The stage's corner read once a gesture starts, and kept
   * while it goes on: read at each wheel turn, it laid out the cards just made, every frame.) */
  let corner: Point | null = null;
  function inStage(e: { clientX: number; clientY: number }): Point {
    if (!moving || !corner) {
      const r = stage!.getBoundingClientRect();
      corner = { x: r.left, y: r.top };
    }
    return { x: e.clientX - corner.x, y: e.clientY - corner.y };
  }
  // (The wheel is the Wall's own here: never the page's zoom, never a scroll. Over a menu that
  // scrolls inside itself, the menu's.)
  function wheel(node: HTMLElement) {
    const on = (e: WheelEvent) => {
      if (!live) return;
      // (The Wall's own tour showing: the wheel moves nothing, nor scrolls the page.)
      if (wallTour.attached) return void e.preventDefault();
      if ((e.target as Element).closest?.("[data-wall-menus] > *")) return;
      // (Over the words being written in, longer than their room: they scroll. Ctrl: the zoom, as ever.)
      if (!e.ctrlKey && writer) {
        const own = (e.target as Element).closest<HTMLElement>("[data-wall-writer]");
        const words = own?.querySelector<HTMLElement>(".writing");
        if (own && (!words || words.scrollHeight > words.clientHeight + 1 || !words.contains(e.target as Node))) return;
      }
      e.preventDefault();
      stopEase();
      closeMenus();
      moveTo(wheelCamera(cam, { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode, ctrl: e.ctrlKey, shift: e.shiftKey }, inStage(e), wall.wheel, size()));
      if (threadFrom) pickFollow(e.clientX, e.clientY);
    };
    node.addEventListener("wheel", on, { passive: false });
    return { destroy: () => node.removeEventListener("wheel", on) };
  }

  /** The lasso being drawn (stage px). */
  let lasso = $state.raw<{ x: number; y: number; w: number; h: number } | null>(null);
  let panning = $state(false);
  const touches = new Map<number, Point>();
  let pinch: { d: number; mid: Point } | null = null;

  function down(e: PointerEvent) {
    if (!live || !stage || wallTour.attached) return;
    const target = e.target as Element;
    if (target.closest(".wall-dock, [data-wall-menus], [data-wall-bar]")) return;
    const onThing = !!target.closest("[data-wall-note], [data-wall-thing], button, input, textarea, [contenteditable], a");
    if (e.pointerType === "touch") {
      if (onThing) return;
      touches.set(e.pointerId, inStage(e));
      stage.setPointerCapture(e.pointerId);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        lasso = null;
      }
      if (touches.size === 1) startPan(e.pointerId, inStage(e));
      return;
    }
    const pan = e.button === 1 || (e.button === 0 && (wallUi.tool === "hand" || spaceHeld));
    if (pan) {
      e.preventDefault();
      startPan(e.pointerId, inStage(e), e.button);
      return;
    }
    if (e.button !== 0 || onThing) return;
    e.preventDefault();
    keysHere();
    // (A thread under the press, with the select or the thread tool: selected.)
    if ((wallUi.tool === "select" || wallUi.tool === "thread") && mine) {
      const hit = threadUnder(e);
      if (hit) {
        selectThread(hit);
        return;
      }
      // (The thread tool on bare paper: nothing to join.)
      if (wallUi.tool === "thread") return;
    }
    // (The note tool: a new note where it is clicked.)
    if (wallUi.tool === "note" && mine) {
      newNote(toWorld(cam, inStage(e)));
      return;
    }
    // (The words tool: words typed where it is clicked; the zone tool: a zone drawn from there.)
    if (wallUi.tool === "words" && mine) {
      startWords(toWorld(cam, inStage(e)));
      return;
    }
    if (wallUi.tool === "zone" && mine) {
      drawZone(e);
      return;
    }
    startLasso(e);
  }

  /** The right button pressed anywhere on the Wall, on its things too, whatever the tool: dragged
   * past a click's few pixels, it moves the view, and no menu opens as it is let go; let go before
   * that, it is a right-click. (The pointer is captured only once it drags: captured sooner, the
   * right-click would be the stage's, not the thing's.) A thing picked for a thread stays picked
   * while the view moves, as with the other pans; a right-click lets it go. (`on`: what it is on,
   * under the veil of a menu that the press closes.) */
  function rightPress(e: PointerEvent, on = e.target as Element) {
    if (!stage) return;
    if (on.closest(".wall-dock, [data-wall-menus], [data-wall-bar]")) return void threadOff();
    const from = inStage(e);
    const was = document.activeElement as HTMLElement | null;
    const caret = caretOf(was);
    const held = heldPress(e, (ev: PointerEvent) => {
      // (The board turned over, or the Wall's tour begun, the button held still meanwhile.)
      if (!mine || wallTour.attached) return off();
      const p = inStage(ev);
      if (Math.hypot(p.x - from.x, p.y - from.y) < CLICK_PX) return;
      off();
      rightDragged();
      // (The press gave the keyboard to the field it began on, a note's entry line for one: back
      // where it was.)
      const now = document.activeElement as HTMLElement | null;
      if (now && now !== was && stage?.contains(now)) {
        if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true });
        else now.blur();
      } else if (now === document.body && was?.isConnected && stage?.contains(was)) {
        // (Or it took the keyboard off the thing on the Wall it was on: back there too.)
        was.focus({ preventScroll: true });
      }
      // (In the field being typed in, the press moved the caret: back too.)
      if (was && document.activeElement === was) caret?.();
      // (From where it was pressed, so what was under the pointer stays under it: this move goes on
      // to the stage, or the next one does, and the pan takes it from there.)
      startPan(ev.pointerId, from, 2);
    }, () => (off(), threadOff()), presses);
    const off = () => {
      window.removeEventListener("pointermove", held.move, true);
      held.done();
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      off();
      threadOff();
    };
    window.addEventListener("pointermove", held.move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  }

  /** Where the caret (or the words selected) is in the field `el`: what puts it back (null: not a
   * field). */
  function caretOf(el: HTMLElement | null): (() => void) | null {
    if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.selectionStart != null)) {
      const { selectionStart, selectionEnd, selectionDirection } = el;
      return () => el.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
    }
    const s = el?.isContentEditable ? getSelection() : null;
    if (!s?.anchorNode || !s.focusNode) return null;
    const { anchorNode, anchorOffset, focusNode, focusOffset } = s;
    return () => void (anchorNode.isConnected && focusNode.isConnected && s.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset));
  }

  /** The right button pressed while something is being typed (a line, the words of a Wall, the entry
   * line): the typing goes on while the view moves, as with the other pans (the press would take
   * the keyboard, and a line half typed would be added). A menu that opens takes it then. (On a
   * field, the press is the field's: WebView2's own menu there pastes into it.) */
  function rightKeepsTyping(e: MouseEvent) {
    if (e.button === 2 && live && browserMenuAllowed(document.activeElement) && !browserMenuAllowed(e.target)) e.preventDefault();
  }

  /** A drag that moves the view, by the pointer `id` from `at` (stage px), its `button` as
   * pressed. It holds the keys while it goes on, as the other gestures do (Ctrl+Shift+W never
   * turns the board under it), and Esc ends it where it is; its button let go where no pointerup
   * came, or its capture lost, ends it too (1.5.0 audit G-L1, G-M1). */
  function startPan(id: number, at: Point, button = 0) {
    stopEase();
    closeMenus();
    let last = at;
    panning = true;
    store.carrying = true;
    rightClick.carrying = true;
    stage!.setPointerCapture(id);
    const held = heldPress({ pointerId: id, button, buttons: buttonBit(button) }, (ev: PointerEvent) => {
      const p = inStage(ev);
      // (While two fingers pinch, the pinch moves the view; this finger's place is kept, so
      // nothing jumps when the other lifts.)
      if (!pinch) moveTo(panBy(cam, p.x - last.x, p.y - last.y));
      last = p;
    }, (ev) => end(ev), presses);
    const end = (ev: { clientX: number; clientY: number } | null) => {
      stage?.removeEventListener("pointermove", held.move);
      held.done();
      stage?.removeEventListener("pointerup", up);
      stage?.removeEventListener("pointercancel", up);
      stage?.removeEventListener("lostpointercapture", held.lost);
      stopEsc();
      panning = false;
      store.carrying = false;
      rightClick.carrying = false;
      // (A thing picked for a thread: its line to the pointer, where the view stopped; ended by
      // Esc, at its next move.)
      if (!ev) return;
      if (threadFrom) pickFollow(ev.clientX, ev.clientY);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === id) end(ev);
    };
    const stopEsc = escCalls(() => end(null));
    stage!.addEventListener("pointermove", held.move);
    stage!.addEventListener("pointerup", up);
    stage!.addEventListener("pointercancel", up);
    stage!.addEventListener("lostpointercapture", held.lost);
  }

  /** A drag on the paper: the lasso, selecting what it touches as it grows (Shift: added to what
   * was selected). A click on the paper lets the selection go. It holds the keys while it goes
   * on, as the other gestures do, and Esc calls it off (the selection back as it was); its button
   * let go where no pointerup came, or its capture lost, lets it go where it was last drawn
   * (1.5.0 audit G-L1, G-M1). */
  function startLasso(e: PointerEvent) {
    const from = inStage(e);
    const base = selected;
    threadSel = null;
    const shiftKey = e.shiftKey;
    let drawn = false;
    store.carrying = true;
    rightClick.carrying = true;
    stage!.setPointerCapture(e.pointerId);
    const held = heldPress(e, (ev: PointerEvent) => {
      const p = inStage(ev);
      if (!drawn && Math.hypot(p.x - from.x, p.y - from.y) < CLICK_PX) return;
      drawn = true;
      lasso = { x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) };
      if (!mine) return;
      const a = toWorld(cam, from);
      const b = toWorld(cam, p);
      const box = lassoBox(a, b);
      const took = [...grid.query(box)].filter((id) => {
        const s = spots.get(id);
        return !!s && rank.has(id) && box.x <= s.x + s.w && s.x <= box.x + box.w && box.y <= s.y + shownH(id) && s.y <= box.y + box.h;
      });
      // (Words it touches, zones it holds wholly: wallLoose `lassoLoose`.)
      // (Pictures as words: touched, taken.)
      const marks = lassoLoose(
        box,
        looseBoxes(new Set(), ["words", "picture"]),
        looseBoxes(new Set(), ["zone"]),
      );
      const next = lassoSelect<Thing>(base, [...took, ...marks], shiftKey);
      if (next.size !== selected.size || [...next].some((id) => !selected.has(id))) selected = next;
    }, () => up(), presses);
    const end = () => {
      lasso = null;
      store.carrying = false;
      rightClick.carrying = false;
      stage?.removeEventListener("pointermove", held.move);
      held.done();
      stage?.removeEventListener("pointerup", up);
      stage?.removeEventListener("pointercancel", up);
      stage?.removeEventListener("lostpointercapture", held.lost);
      stopEsc();
    };
    const up = () => {
      if (!drawn && !shiftKey && mine) selected = new Set();
      end();
    };
    const stopEsc = escCalls(() => {
      end();
      if (mine) selected = base;
    });
    stage!.addEventListener("pointermove", held.move);
    stage!.addEventListener("pointerup", up);
    stage!.addEventListener("pointercancel", up);
    stage!.addEventListener("lostpointercapture", held.lost);
  }

  // Two fingers: pinch to zoom about their middle, and pan as it moves.
  function touchMove(e: PointerEvent) {
    if (e.pointerType !== "touch" || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, inStage(e));
    if (!pinch || touches.size < 2) return;
    const [a, b] = [...touches.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // (The world point under their middle before stays under it now, at the new zoom.)
    const zoom = clampZoom(cam.zoom * (d / Math.max(1, pinch.d)));
    const w = { x: (pinch.mid.x - cam.x) / cam.zoom, y: (pinch.mid.y - cam.y) / cam.zoom };
    moveTo({ x: mid.x - w.x * zoom, y: mid.y - w.y * zoom, zoom });
    pinch = { d, mid };
  }
  function touchEnd(e: PointerEvent) {
    if (!touches.delete(e.pointerId)) return;
    if (touches.size < 2) pinch = null;
    // (The finger that started the drag lifted, the other still down: the drag goes on with it.)
    const [rest] = [...touches];
    if (touches.size === 1 && !panning && rest) startPan(rest[0], rest[1]);
  }

  // ---- Its words ----
  // (Only a Wall with nothing on it, nothing typed or drawn there: audit M2.)
  let empty = $derived(wallBare(cards.length, rows, !!edit || !!zoneDraw));
  let unread = $derived(!wall.readable);
</script>

<!-- A far card's menu (it has no ⋯ of its own): drawn in the menus' layer. -->
{#snippet farMenu()}
  {@const n = farMenuFor != null ? store.noteById(farMenuFor) : undefined}
  {#if n}
    <!-- (No "Save as a picture" here: the note is asleep under its far form, which is only its
         map. Zoomed in, its own menu has it. Audit L7.) -->
    <NoteMenu note={n} at={menuAt} card={slotEls.get(n.id)?.querySelector<HTMLElement>(".far") ?? null} picture={false} onClose={() => (menuFor = null)} />
  {/if}
{/snippet}

<!-- A words' or a zone's menu: drawn in the menus' layer. -->
{#snippet looseMenu()}
  {@const m = thingMenu}
  {@const r = m ? wall.byId.get(m.id) : undefined}
  {#if m && r}
    <!-- (Its actions name the row by the id it was opened on: the menu is closed first, and its
         row, read from the menu, would be gone by then.) -->
    <WallThingMenu row={r} at={m.at} byKey={!!m.keys} notes={r.kind === "picture" ? wallNotes() : []} onClose={() => (thingMenu = null)} onEdit={() => thingEdit(menuThing)} onOrder={(front) => void (front ? wall.toFront([menuThing]) : wall.toBack([menuThing]))} onRemove={() => void wall.remove([menuThing])} onStyle={(style) => restyle(menuThing, style)} onPin={(noteId) => void putIn(menuThing, noteId)} onFloat={floatFor(r)} floating={wallFloat.floating.has(r.id)} strokes={r.kind === "picture" ? wall.inksOf(r.id).length : 0} onErase={() => eraseAll(menuThing)} />
  {/if}
{/snippet}

<!-- A thread's menu: drawn in the menus' layer. -->
{#snippet threadMenu()}
  {@const m = linkMenu}
  {@const l = m ? wall.links.find((x) => x.id === m.id) : undefined}
  {#if m && l}
    <!-- (Its actions name the thread by the id it was opened on: the menu is closed first.) -->
    {@const notes = linksNotes(l)}
    <!-- (A stored "then" between things that aren't two notes reads as it is drawn: just a line.) -->
    <LinkMenu link={notes ? l : { ...l, kind: kindShown(l, notes) }} at={m.at} byKey={!!m.keys} then={notes} onClose={() => (linkMenu = null)} onKind={(kind) => void wall.setLink(menuLink, { kind })} onRemind={(remind) => wall.setLink(menuLink, { remind })} onWord={() => startWord(menuLink)} onRemove={() => void wall.unlink([menuLink])} />
  {/if}
{/snippet}

<!-- A zone's name far away: over the cards and pictures, just where its own is, on a little of
     the paper (the cards and pictures in a zone, drawn over its band, hid it there). Pressed, it
     is the zone's name line; named (a double-click, Rename), it is typed here, over them too
     (audit M4). W4, its fix round. -->
{#snippet farName(id: string, x: number, y: number, w: number, text: string, input: boolean, onEnd: (name: string) => void)}
  <!-- svelte-ignore a11y_no_static_element_interactions (the zone's own name line's presses; the keys: W5) -->
  <div class="zone-label on-paper marks" class:naming={input} use:trackLabel={id} data-wall-thing={id || "new"} style:transform="translate({x}px, {y}px)" style:max-width="{w}px" style:--name-px="{farPx}px" class:edged={!!id && overLabels.edged.has(id)} style:translate={id && overLabels.edged.has(id) ? `0 ${-farPx * EDGE_UP}px` : null} onpointerdown={(e) => !input && id && e.button === 0 && grab(e, id)} ondblclick={() => !input && id && startEdit(id, null)} oncontextmenu={(e) => (e.preventDefault(), !input && id && openThingMenu(id, e))} aria-hidden={input ? undefined : "true"}>
    {#if input}
      <input use:nameField={{ text, onEnd }} aria-label={t("Name this zone")} placeholder={t("Name this zone")} spellcheck="false" />
    {:else}
      <span>{text}</span>
    {/if}
  </div>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_element_interactions, a11y_interactive_supports_focus (the keys: App's `wallKey`; the things are reached by Tab, through the Wall's stop) -->
<div
  class="stage"
  role="application"
  aria-roledescription={kindWord("wall")}
  aria-label={wallTitle}
  class:hand={wallUi.tool === "hand" || spaceHeld}
  class:placing={wallUi.tool === "note" || wallUi.tool === "zone"}
  class:wording={wallUi.tool === "words"}
  class:threading={wallUi.tool === "thread" || wallUi.threadPicked}
  class:on-thread={!!threadHover}
  class:panning
  class:inked={!!ink}
  style={inkVars || null}
  bind:this={stage}
  bind:clientWidth={stageW}
  bind:clientHeight={stageH}
  use:wheel
  onpointerdowncapture={downFirst}
  onmousedown={rightKeepsTyping}
  onpointerdown={down}
  onpointerover={hoverAt}
  onpointermove={(e) => (pointerAt(e), touchMove(e), threadMove(e))}
  onpointerleave={() => (pointer = null)}
  onpointerout={threadsOut}
  oncontextmenu={threadContext}
  ondblclick={threadDouble}
  onpointerup={touchEnd}
  onpointercancel={touchEnd}
  data-wall={board}
  data-carry-scroll
  data-drop-empty
>
  <!-- The Wall's own keyboard stop (W5): over the thing the keys are on, saying it (its kind as its
       role, then its name); with none, the Wall itself. Its ring is that thing's selection outline;
       the Wall's alone draws one round the Wall. (No tooltip: its words are for screen readers,
       `data-tip` empty.) -->
  <!-- (Two that take turns, so each step moves the keyboard: the one taking it has the words and
       the box, the other is out of the way. Audit M4.) -->
  {#each [0, 1] as i (i)}
    {@const now = turn === i}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex -->
    <div
      class="keys"
      class:on={now && !!kbAt}
      bind:this={stopEls[i]}
      data-wall-keys
      data-tip=""
      tabindex={mine && now ? 0 : -1}
      role={now ? "button" : undefined}
      aria-hidden={now ? undefined : "true"}
      aria-roledescription={now ? kbWords.role : undefined}
      aria-label={now ? kbWords.label : undefined}
      style:transform={now && kbAt ? `translate(${kbAt.x}px, ${kbAt.y}px)` : null}
      style:width={now && kbAt ? `${kbAt.w}px` : null}
      style:height={now && kbAt ? `${kbAt.h}px` : null}
    ></div>
  {/each}
  <WallPaper {pan} />
  <div class="cards" data-drop-empty>
  <div class="world" style:transform="translate({cam.x}px, {cam.y}px) scale({cam.zoom})">
    <!-- (Its zones first, behind everything, in their own band; then its notes and words, in the
         order of their rows.) -->
    {#each looseDrawn.zones as r (r.id)}
      {@const naming = edit?.id === r.id}
      {@const c = closing?.id === r.id ? closing : null}
      {@const fz = farZoneName(far, naming, c ? c.text : (r.text ?? ""))}
      <WallZone
        id={r.id}
        x={r.x}
        y={r.y}
        w={r.w}
        h={r.h}
        text={c ? c.text : (r.text ?? "")}
        style={naming ? edit!.style : c ? c.style : r.style}
        count={fz.count ? (holds.get(r.id) ?? "") : ""}
        namePx={far ? farPx : 19}
        lifted={fz.lifted}
        dark={zonesDark}
        z={zoneRank.get(r.id) ?? -1}
        selected={selected.has(r.id)}
        naming={naming && !fz.input}
        zoom={cam.zoom}
        edge={edgePx}
        track={trackLoose}
        onGrab={(e) => grab(e, r.id)}
        onName={() => startEdit(r.id, null)}
        onEnd={(name) => void endEdit("zone", name, r.id)}
        onTyping={(f) => (typingEnd = f)}
        onMenu={(e) => openThingMenu(r.id, e)}
      />
    {/each}
    <!-- (Its threads: under the cards, above the zones; the dots and the thread being drawn over
         the cards.) -->
    <WallThreads bind:this={threadsUi} threads={threadsOn} ink={threadInk} zoom={cam.zoom} {waking} {lit} halo={darkBoard && !ink} selected={threadSel} hovered={threadHover} word={threadWord} hover={writer ? null : hovered} {draft} out={dotOut} onDot={(e, key, side) => startThread(e, key, side)} onBend={bendGrab} onWord={endWord} onWordDown={wordDown} />
    {#if zoneDraft}
      {@const d = zoneDraft}
      {@const fz = farZoneName(far, d.naming, d.text)}
      <WallZone id="" x={d.x} y={d.y} w={d.w} h={d.h} text={d.text} style={d.style} z={0} namePx={far ? farPx : 19} lifted={fz.lifted} dark={zonesDark} naming={d.naming && !fz.input} selected={d.naming} zoom={cam.zoom} edge={edgePx} track={trackLoose} onGrab={() => {}} onName={() => {}} onEnd={(name) => void endEdit("zone", name, null)} onTyping={(f) => (typingEnd = f)} onMenu={() => {}} />
    {/if}
    {#each drawnIds as id (id)}
      {@const note = store.noteById(id)}
      {@const s = spots.get(id)}
      {#if note && s}
        <WallNote
          {note}
          from={wall.isVisitor(board, note) ? notePath(note) : null}
          spot={s}
          w={landW.get(id) ?? s.w}
          h={pulling?.id === id ? pulling.h : s.h}
          short={shorts.has(id)}
          pulls={pulls(id)}
          own={wall.isOwnPage(board, note)}
          writes={writer?.id === id}
          writeAt={writer?.id === id ? writer.at : null}
          landing={landW.has(id)}
          z={menuFor === id || menus.notes.has(id) ? 99999 : (rank.get(id) ?? (idOrder.get(id) ?? 0) + 1)}
          index={idOrder.get(id) ?? 0}
          far={isFar(id)}
          farPx={forms.get(id)?.px ?? farPx}
          farRows={forms.get(id)?.rows ?? farRows}
          edge={edgePx}
          menuOpen={menuFor === id && !isFar(id)}
          menuAt={menuFor === id ? menuAt : null}
          selected={selected.has(id)}
          zoom={cam.zoom}
          track={slot}
          onMenu={(open) => ((menuAt = null), (menuFor = open ? id : null))}
          onGrab={(e) => grab(e, id)}
          onWidth={(e, side) => widthGrab(e, id, side)}
          onPull={(e) => pullGrab(e, id)}
          onWrite={(at) => void write(id, at)}
          onHands={handsOf}
          onWritten={(esc) => endWrite(esc)}
          onAsk={askHere}
        />
      {/if}
    {/each}
    {#each looseDrawn.words as r (r.id)}
      {@const typing = edit?.id === r.id}
      {@const c = closing?.id === r.id ? closing : null}
      <WallWords
        id={r.id}
        x={r.x}
        y={r.y}
        w={r.w}
        text={c ? c.text : (r.text ?? "")}
        style={typing ? edit!.style : c ? c.style : r.style}
        z={overLabels.lifted.has(r.id) ? 99975 : (rank.get(r.id) ?? 1)}
        selected={selected.has(r.id)}
        editing={typing}
        caret={typing ? edit!.caret : null}
        floor={far ? farPx : 0}
        zoom={cam.zoom}
        edge={edgePx}
        track={trackLoose}
        onGrab={(e) => grab(e, r.id)}
        onEdit={(at) => startEdit(r.id, at)}
        onEnd={(text) => void endEdit("words", text, r.id)}
        onTyping={(f) => (typingEnd = f)}
        onWidth={(e, side) => widthGrab(e, r.id, side)}
        onMenu={(e) => openThingMenu(r.id, e)}
      />
    {/each}
    <!-- (Its pictures, near the view: in the notes' and words' stack.) -->
    {#each picsDrawn as p (p.row.id)}
      <WallPicture
        row={p.row}
        z={cropping?.id === p.row.id ? 99984 : (rank.get(p.row.id) ?? 1)}
        selected={selected.has(p.row.id)}
        zoom={cam.zoom}
        {picZoom}
        settled={picsSettles}
        tier={p.tier}
        rank={p.rank}
        on={stageW > 0}
        held={resizing === p.row.id}
        edge={edgePx}
        track={trackLoose}
        onGrab={(e) => grab(e, p.row.id)}
        onOpen={() => openPicture(p.row.id)}
        onMenu={(e) => openThingMenu(p.row.id, e)}
        seeThrough={peek?.ids.has(p.row.id) ? peek.opacity : null}
        crop={cropping?.id === p.row.id ? cropping.frame : null}
        onCrop={(e, h) => cropGrab(e, p.row.id, h)}
        onFailed={() => (failedPics = new Set([...failedPics, p.row.id]))}
        inks={wall.inksOf(p.row.id)}
        erasing={inkErasing.size ? inkErasing : null}
      />
    {/each}
    <!-- (Pictures being copied by Alt + drag: a stand-in of each, where it stays, then over its copy
         until it is drawn. Never Svelte's: `standIns`.) -->
    <div class="stays" bind:this={staysEl} aria-hidden="true"></div>
    <!-- (Far away, its zones' names over the cards and pictures, just where their own are, on a
         little of the paper: the cards and pictures in a zone, drawn over its band, hid them
         there. Pressed, they are the zone's name line. W4.) -->
    {#if far}
      {#each looseDrawn.zones as r (r.id)}
        {@const naming = edit?.id === r.id}
        {@const name = closing?.id === r.id ? closing.text : (r.text ?? "")}
        {#if farZoneName(far, naming, name).label}
          {@render farName(r.id, r.x, r.y, r.w, name, naming, (n) => void endEdit("zone", n, r.id))}
        {/if}
      {/each}
      <!-- (A new zone's too: typed, then written.) -->
      {#if zoneDraft && farZoneName(far, zoneDraft.naming, zoneDraft.text).label}
        {@const d = zoneDraft}
        {@render farName("", d.x, d.y, d.w, d.text, d.naming, (n) => void endEdit("zone", n, null))}
      {/if}
    {/if}
    <!-- (New words typed in, or ended and being written: above everything until they are.) -->
    {#if wordsDraft}
      {@const d = wordsDraft}
      <WallWords id="" x={d.x} y={d.y} w={d.w} text={d.text} style={d.style} z={99998} editing={d.editing} selected={d.editing} zoom={cam.zoom} edge={edgePx} track={trackLoose} onGrab={() => {}} onEdit={() => {}} onEnd={(text) => void endEdit("words", text, null)} onTyping={(f) => (typingEnd = f)} onWidth={() => {}} onMenu={() => {}} />
    {/if}
    <!-- (A selected zone's outline and handles: above every card, so a card on its edge or its
         corner never hides them (audit M4); its tint stays in its band. Moved with it by hand as it
         is dragged, nudged or resized: `placeSlot`, `boxGrab`.) -->
    {#each zoneSels as z (z.key)}
      <div class="zone-sel" use:trackSel={z.key} style:transform="translate({z.x}px, {z.y}px)" style:width="{z.w}px" style:height="{z.h}px" aria-hidden="true">
        <WallSelection zoom={cam.zoom} onBox={(e, h) => z.key && boxGrab(e, z.key, h)} box handles={z.handles} radius="16px" />
      </div>
    {/each}
    <!-- (A selected picture's outline and corners: above every card and picture, so a turned one's
         corner over a neighbour is never hidden; turned as it is. Moved with it by hand as it is
         dragged, nudged, sized or turned: `placeSlot`, `cornerGrab`, `turnGrab`. W7.) -->
    {#each picSels as r (r.id)}
      <div class="zone-sel pic-sel" use:trackSel={r.id} style:transform="translate({r.x}px, {r.y}px)" style:width="{r.w}px" style:height="{r.h}px" aria-hidden="true">
        <div class="sel-turn" style:transform={r.rotation ? `rotate(${r.rotation}deg)` : null}>
          <WallSelection zoom={cam.zoom} corners onBox={(e, h) => cornerGrab(e, r.id, h as Corner)} radius="3px" />
        </div>
      </div>
    {/each}
    {#if guides.length}
      <div class="guides" style:--inv={1 / cam.zoom} aria-hidden="true">
        {#each guides as g, i (i)}
          <div class="guide {g.axis}" style:transform={g.axis === "x" ? `translate(${g.at}px, ${g.from}px)` : `translate(${g.from}px, ${g.at}px)`} style:width={g.axis === "y" ? `${g.to - g.from}px` : null} style:height={g.axis === "x" ? `${g.to - g.from}px` : null}></div>
        {/each}
      </div>
    {/if}
  </div>
  </div>
  <!-- (The cards fade into the look under the top, as the notes do, and the paper meets the look
       above through the same fade: WallTopFade.) -->
  <WallTopFade base={paperBase} width={stageW} on={live} />
  {#if mine && stage && penciling(wallUi.tool)}
    <!-- The pencil on pictures and its eraser (W9): a sheet over the things while either is in
         hand, its stroke drawn live on its own canvas, written once let go. -->
    <WallPencil
      board={boardKey}
      cam={() => cam}
      {stage}
      pictures={() => picsDrawn.map((p) => p.row)}
      rank={(id) => rank.get(id) ?? 0}
      drawable={(id) => {
        const r = wall.byId.get(id);
        return !!r && !isTile(r) && cropping?.id !== id;
      }}
      held={() => spaceHeld}
      bind:erasing={inkErasing}
      onErased={(n) => say(t(erasedWords(n)))}
    />
  {/if}
  {#if lasso}
    <div class="lasso" style:transform="translate({lasso.x}px, {lasso.y}px)" style:width="{lasso.w}px" style:height="{lasso.h}px" aria-hidden="true"></div>
  {/if}
  {#if unread}
    <p class="said on-paper">{t("This wall can’t be read just now. Restart Dobo to try again.")}</p>
  {:else if empty && !wallTour.attached}
    <!-- (It steps aside while the Wall's own tour shows: the tour lays its small example there.) -->
    <p class="said on-paper" transition:fadeQuick={{ duration: 160 }}>{t("Paste or drop pictures here, or add words, zones and notes.")}</p>
  {/if}
  {#if edit && barAt && mine}
    <!-- The look of what is typed in, picked as it is typed: its kind and size, or its colour. -->
    <div class="edit-bar" data-wall-bar style:transform="translate({barAt.x}px, {barAt.y}px)" bind:clientWidth={barW} bind:clientHeight={barH} transition:fadeQuick={{ duration: 140 }}>
      <WallThingStyle kind={edit.kind} style={edit.style} onStyle={editStyle} bar />
    </div>
  {/if}
  {#if writer && writerHands && writeBarOn && writeBarAt && mine}
    <!-- The small bar over a note being written in (7-write). -->
    <div class="edit-bar write-bar" class:aside={writerHands.menu} data-wall-bar data-wall-writebar style:transform="translate({writeBarAt.x}px, {writeBarAt.y}px)" bind:clientWidth={writeBarW} bind:clientHeight={writeBarH} transition:fadeQuick={{ duration: 140 }}>
      <WallWriteBar hands={writerHands} />
    </div>
  {/if}
  {#if writeAsk}
    <PageAsk title={writeAsk.title} body={writeAsk.body} yes={writeAsk.yes} no={writeAsk.no} onAnswer={(a) => writeAsk?.answer(a)} />
  {/if}
  {#if picBar && mine}
    <!-- The picture bar (W7): over the pictures selected, at 100 %. -->
    <div class="pic-bar" class:ease={barEase} data-wall-bar onpointerenter={() => holdBar(true)} onpointerleave={() => holdBar(!!picBarEl?.querySelector(":focus-visible"))} onfocusin={(e) => (e.target as Element).matches(":focus-visible") && holdBar(true)} onfocusout={(e) => holdBar(!!picBarEl?.contains(e.relatedTarget as Node) || !!picBarEl?.matches(":hover"))} style:transform="translate({barPlace.at.x}px, {barPlace.at.y}px)" bind:clientWidth={picBarW} bind:clientHeight={picBarH} bind:this={picBarEl}>
      <PictureBar pictures={barPics} many={laidOutMany} tile={barPics.length === 1 && isTile(barPics[0])} sized={barPics.some((r) => !!r.px_w && !!r.px_h)} narrow={wallUi.narrow} cropping={!!cropping} opacity={barOpacity} below={barPlace.below} onFloat={barPics.length === 1 ? floatFor(barPics[0]) : undefined} floating={barPics.length === 1 && wallFloat.floating.has(barPics[0].id)} onAct={(a) => void barAct(a)} onSee={barSee} onLeave={barLeave} />
    </div>
  {/if}
  {#if copyCursor || turning}
    <div class="gesture" style:cursor={copyCursor ? "copy" : "grabbing"} aria-hidden="true"></div>
  {/if}
  {#if turning}
    <!-- (A free turn: its angle, by the pointer.) -->
    <span class="angle" style:transform="translate({turning.x + 16}px, {turning.y + 18}px)" aria-hidden="true">{Math.round(turning.deg)}°</span>
  {/if}
  <WallDock going={wallUi.on !== board} />
  <!-- The Wall's own tour: its stations on the wall (its own layer, in the camera's transform) and
       on the glass, over the cards and the dock. Empty until it starts. -->
  <WallTour {board} on={mine} {stage} camera={tourCamera} wall={tourWall} narrow={wallUi.narrow} />
  <!-- What moved, changed size or went (by the keys or a drag), said politely. -->
  <span class="visually-hidden" aria-live="polite" bind:this={saidEl}></span>
</div>
<!-- (Out of the stage's clip: its room reaches up over the path bar. Audit M5.) -->
<WallMenus {menus} above={menusAbove} />

<style>
  /* The Wall's own box: nothing in it scrolls (the camera moves the world), and what goes past its
     edges is cut there. */
  .stage {
    position: absolute;
    inset: 0;
    overflow: clip;
    touch-action: none;
    user-select: none;
  }
  /* Its cards (no mask: a mask here made the whole stage one surface drawn again at each frame
     anything in it moved; the fade at its top is WallTopFade's band, audit M4). */
  .cards {
    position: absolute;
    inset: 0;
  }
  /* The Wall's keyboard stop: never in a press's way; over a thing, no ring of its own (the
     thing's selection outline is it); over the Wall itself, a ring just inside its edge. */
  .keys {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    z-index: 13;
    transform-origin: 0 0;
    pointer-events: none;
    outline: none;
  }
  .keys:not(.on):focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -4px;
    border-radius: 10px;
  }
  .stage.hand {
    cursor: grab;
  }
  .stage.panning {
    cursor: grabbing;
  }
  .stage.placing {
    cursor: crosshair;
  }
  .stage.wording {
    cursor: text;
  }
  /* (A thread to draw: every thing is a place to start or end it.) */
  .stage.threading,
  .stage.threading :global(.world *) {
    cursor: crosshair !important;
  }
  .stage.on-thread {
    cursor: pointer;
  }
  .world {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    transform-origin: 0 0;
  }
  .stage.hand :global(.slot),
  .stage.panning :global(.slot) {
    pointer-events: none;
  }
  /* (Being moved: its own layer, above the rest, a little lifted, until it lands.) */
  .world :global(.slot.lifting) {
    will-change: transform;
    z-index: 99990 !important;
  }
  /* (Held, its outline goes: the lift says it, and a guide on its edge never doubles a line of
     the outline. Audit L9.) */
  .world :global(.slot.lifting .sel) {
    visibility: hidden;
  }
  /* (Words carried: lifted as a card is, above the rest, their outline gone. Audit L1.) */
  .world :global(.words.lifting) {
    will-change: transform;
    z-index: 99990 !important;
  }
  /* (A picture carried: lifted over the cards too, with the board's lift shadow, round it as it is
     turned.) */
  .world :global(.pic.lifting) {
    will-change: transform;
    z-index: 99990 !important;
  }
  .world :global(.pic.lifting > .turn) {
    box-shadow: var(--lift-shadow);
  }
  /* (A selected picture's outline over the rest: turned in its holder; gone while it is lifted.) */
  .zone-sel.pic-sel {
    z-index: 99981;
  }
  .pic-sel :global(.sel-turn) {
    position: absolute;
    inset: 0;
    border-radius: 3px;
  }
  .pic-sel.lifting {
    visibility: hidden;
  }
  /* (Alt + drag: what stays is a stand-in, in the world's stack; what goes is the copy.) */
  .stays {
    position: absolute;
    left: 0;
    top: 0;
  }
  /* (A copy carried, or a free turn: its cursor over everything, on a sheet laid over the stage
     for the gesture alone. Never a class on the stage restyling every thing in it: on a big Wall
     that was a frame of a third of a second as it began and ended.) */
  .gesture {
    position: absolute;
    inset: 0;
    z-index: 18;
  }
  /* The picture bar (W7): over its pictures, above the cards and the edit bar's room, under the
     menus. */
  .pic-bar {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 19;
  }
  .pic-bar.ease {
    transition: transform 0.24s var(--ease-out);
  }
  /* A free turn's angle, by the pointer: a small chip, the numbers steady. */
  .angle {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 19;
    padding: 3px 7px;
    border-radius: 7px;
    background: var(--card);
    box-shadow: var(--card-shadow);
    font-size: var(--t-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
    pointer-events: none;
  }
  .world :global(.pic.lifting .sel) {
    visibility: hidden;
  }
  .world :global(.words.lifting .sel) {
    visibility: hidden;
  }
  /* A selected zone's outline and handles: above every card (under one being carried, and under
     the guides), at the zone's box. */
  .zone-sel {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 99980;
    transform-origin: 0 0;
    pointer-events: none;
  }
  /* (The board's own lift: its shadow layer shows, eased.) */
  .world :global(.slot.lifting .card > .lift-shadow) {
    opacity: 1;
  }
  .world :global(.slot.lifting > .far) {
    box-shadow: var(--lift-shadow);
  }
  /* A zone's name far away: over the cards, where its own is (the same padding, size and serif),
     on a little of the paper so it reads over a picture. */
  .zone-label {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 99970;
    transform-origin: 0 0;
    box-sizing: border-box;
    padding: calc(var(--name-px) * 13 / 19) calc(var(--name-px) * 18 / 19) 0;
    display: flex;
    pointer-events: none;
  }
  /* (Typed in: over the words lifted over it too, under the zone's outline.) */
  .zone-label.naming {
    z-index: 99978;
  }
  /* (On its zone's edge, out of the words' way: a tab over the zone's outline when it is selected,
     never crossed by it.) */
  .zone-label.edged {
    z-index: 99982;
  }
  .zone-label span,
  .zone-label input {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin: 0 -0.22em;
    padding: 0 0.22em;
    border-radius: 0.18em;
    background: color-mix(in srgb, var(--card) 86%, transparent);
    font-family: var(--serif);
    font-size: var(--name-px);
    font-weight: 560;
    line-height: 1.25;
    color: var(--ink);
    pointer-events: auto;
    cursor: move;
  }
  /* (Its name typed: WallZone's own field, at the far size.) */
  .zone-label input {
    field-sizing: content;
    min-width: 9em;
    max-width: 100%;
    border: 0;
    outline: 0;
    cursor: text;
  }
  .zone-label input::placeholder {
    font-weight: 450;
    font-style: italic;
    color: var(--muted);
  }
  /* The snapping guides: 1 px on screen at any zoom, above every card, a layer of their own. */
  .guides {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    z-index: 100000;
    pointer-events: none;
    will-change: transform;
    --px: calc(var(--inv) * 1px);
  }
  .guide {
    position: absolute;
    left: 0;
    top: 0;
    background: var(--focus-ring);
    opacity: 0.75;
  }
  .guide.x {
    width: var(--px);
    margin-left: calc(-0.5 * var(--px));
  }
  .guide.y {
    height: var(--px);
    margin-top: calc(-0.5 * var(--px));
  }
  .lasso {
    position: absolute;
    left: 0;
    top: 0;
    border-radius: 3px;
    border: 1px solid var(--focus-ring);
    background: color-mix(in srgb, var(--focus-ring) 8%, transparent);
    pointer-events: none;
  }
  /* The bar over words or a zone typed in: at 100 %, over the world, under the menus. */
  .write-bar.edit-bar {
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    transition: opacity 0.14s;
  }
  /* (A list of the writing is open, maybe where it stands.) */
  .write-bar.aside {
    opacity: 0;
    pointer-events: none;
  }
  .edit-bar {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 19;
    padding: 4px;
    border-radius: 11px;
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--pop-shadow);
  }
  .said {
    position: absolute;
    left: 50%;
    top: 42%;
    translate: -50% -50%;
    max-width: min(420px, calc(100% - 48px));
    margin: 0;
    text-align: center;
    font-size: var(--t-md);
    color: var(--muted);
    pointer-events: none;
  }
  /* What is drawn on the paper itself (words, threads and the one being drawn, zones' names and
     bands, this hint) in the paper's inks when they aren't the mode's: a dark board in the light
     mode, a light one in the dark mode (`inked`, the stage's `--p-…` from wallInk.ts, app.css's
     own values). The cards keep the mode's. W4 fix round, audit M1, M2, L1, L5. */
  .stage.inked :global(.on-paper) {
    --ink: var(--p-ink);
    --soft: var(--p-soft);
    --muted: var(--p-muted);
  }
  .stage.inked :global(.on-paper.marks) {
    --box: var(--p-box);
    --card: var(--p-card);
    --accent: var(--p-accent);
    --focus-ring: var(--p-focus-ring);
    --up-next: var(--p-up-next);
  }
</style>
