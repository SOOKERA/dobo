<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script module lang="ts">
  /** The station and its chip are built once off the page, in a calm moment after a Wall first
   * really shows, so the tour's first station is as quick as the next (rehearse.ts' way). */
  let warmed = false;
</script>

<script lang="ts">
  // The Wall's own tour, drawn (design/wall-tour/DESIGN.md, direction A, "Along a thread"): each
  // step a station on the wall, a woken note of the tour's beside the thing it is about, the rest
  // of the wall under a paper wash. Next folds the station to a ticked chip, draws the route's
  // Then thread from it as the camera glides along, and the next station rises in at its end;
  // Back plays it all in reverse. The last step eases out to the whole route round the wall; Done
  // glides home to the exact view you had. The right button's drag and the pencil's ring are shown once by a
  // ghost hand and pen (direction C's). What the wall lacks, a station brings (in memory): an
  // empty wall builds a small example.
  //
  // Mounted once in WallView's stage, over the cards and the dock; it draws and runs nothing until
  // the tour opens on this Wall (`on`): it is rehearsed off the page with its Wall. What sits on
  // the wall is in a layer of its own that takes the camera's transform (the stations and chips at
  // the screen's size in it); nothing runs at each frame but that transform: the route draws, the
  // wash's window glides and the stations move by CSS. Docked or narrow, or on a stage too
  // short for a station beside its thing, the station is a sheet over the dock, and the camera
  // keeps its thing above it. The stage changing size under it (the window, the boards' tree, the
  // Inbox) works it all out again for the room there is.
  //
  // While it shows, nothing else reaches the Wall: no press, wheel or key (WallView's own guards,
  // this layer over the stage, and the keys taken first here), no Undo; the camera's moves are
  // never saved, and every way out puts the view (and the selection) back (wallTour.svelte.ts).
  import { mount, tick, unmount, untrack } from "svelte";
  import WallTourStation from "./WallTourStation.svelte";
  import WallTourChip from "./WallTourChip.svelte";
  import WallTourSample from "./WallTourSample.svelte";
  import WallTourGhost from "./WallTourGhost.svelte";
  import { wallTour, type WallTourCamera, type WallTourWall } from "../../lib/wallTour.svelte";
  import {
    CHIP_H,
    CHIP_M,
    COMPACT_Z,
    PIN,
    SHEET_M,
    STATION_W,
    TAB_H,
    WALL_PLAN,
    WHOLE_MIN,
    alike,
    around,
    barClear,
    besideGlass,
    capMark,
    capPieces,
    chipBox,
    chipSpot,
    chipW,
    closePlan,
    frameTarget,
    grow,
    inTheWay,
    keyKept,
    keyPlace,
    movePlan,
    onStage,
    onWorld,
    panWay,
    pathPoints,
    pictureTarget,
    placeByBar,
    placeStation,
    planSamples,
    rehearseRoute,
    ringPath,
    roomOf,
    routeCamera,
    routeLeg,
    routeUnder,
    sampleBox,
    sheetPlace,
    shownChips,
    stageBox,
    stationForm,
    stationH,
    tourKey,
    withBar,
    withTabs,
    worldBox,
    worldTarget,
    type Cam,
    type Piece,
    type Pt,
    type Rect,
    type WallStepId,
    type WallThings,
  } from "../../lib/wallTourPlan";
  import { wallTourCovered } from "../../lib/wallTourStart";
  import { TourRun, beginStep } from "../../lib/wallTourRun.svelte";
  import { keysText, t } from "../../lib/i18n.svelte";
  import { pushLayer } from "../../lib/layers";
  import { glide, pop, reduced } from "../../lib/motion";
  import { holdCornerOver } from "../../lib/cornerAside.svelte";
  import { toastAbove } from "../../lib/toastroom.svelte";
  import { store } from "../../lib/store.svelte";
  import { wall as wallStore } from "../../lib/wall.svelte";
  import { calmMoment } from "../../lib/calm";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { PENCIL_PX, inkColour } from "../../lib/wallPencil";

  interface Props {
    /** The board's key (its Wall). */
    board: string;
    /** It is the Wall showing (WallView's `mine`): only then may the tour show here. */
    on: boolean;
    /** WallView's stage (the Wall's box on the page; undefined until laid out). */
    stage: HTMLElement | undefined;
    /** The camera, driven without ever being saved. */
    camera: WallTourCamera;
    /** What the tour reads of the Wall, and the picture it selects for its bar. */
    wall: WallTourWall;
    /** Narrower than 760 px (`wallUi.narrow`; docked, it is): the station is a sheet over the dock. */
    narrow: boolean;
  }
  let { board, on, stage, camera, wall, narrow }: Props = $props();
  const uid = $derived(`wall-tour-${board.replace(/[^\w-]/g, "-")}`);

  // ---- The run ----
  /** One station, worked out as it is first reached (and kept, so Back goes back the same way). */
  type Spot = {
    /** The camera it is shown at. */
    cam: Cam;
    /** Its top-left corner on the wall (world px). */
    at: Pt;
    /** Its size (screen px; measured as the tour starts). */
    w: number;
    h: number;
    /** The route's point: under its chip's tick (world px). The leg out starts there. */
    pin: Pt;
    /** Its chip folds into it (its pin is under the station); else its chip found room elsewhere. */
    under: boolean;
    /** Its chip's width (screen px; drawn round `pin`, its tick on it). */
    cw: number;
    /** The route's leg in, from the station before (world px; "" for the first): to its chip, and
     * (`into`) as long as the station stands, to a point under it: the thread never ends in empty
     * paper (audit C2). The same commands, so the one eases into the other as it folds. */
    leg: string;
    into: string;
    /** A sheet: its place on the glass (stage px; `foot`: from the stage's foot to its own). */
    sheet: (Pt & { foot: number }) | null;
    /** A sheet lying over the dock itself: no room for it above (a short window). */
    low: boolean;
    /** Shorter than its words need (`h` is all the room there is): they scroll. */
    cut: boolean;
    /** What stays lit under the wash (world px); null: the wash lifts (the whole wall shows). */
    hole: Rect | null;
    /** The thing it is about on the wall (world px). */
    thing: Rect | null;
    /** The picture it is about (world px, its bar and its caption left out), and the real one it
     * selects for its bar (the picture step). */
    print: Rect | null;
    pic: string | null;
    /** No room to show anything above the sheet: its words alone (no window, hand or pen). */
    quiet: boolean;
  };
  /** How the stations are drawn on this stage (`stationForm`): a sheet or beside their thing,
   * tight on a very short one, and how wide. */
  let form = $state.raw<{ sheet: boolean; tight: boolean; w: number }>({ sheet: false, tight: false, w: STATION_W });
  /** The stage the stations are worked out for (stage px), and whether they must be again. */
  let sized = { w: 0, h: 0 };
  let wasNarrow = false;
  let stale = false;
  /** This Wall's run (wallTourRun.svelte.ts): drawn or not, the run it draws (an effect acts for
   * it only: a run closed and asked again at once is a new run, never the old one's leftovers,
   * audit H1), the station it is at, its moves' timers and its way out's own. */
  const r = new TourRun(wallTour, reset);
  /** The station showing (-1: none, between two). */
  let cur = $state(-1);
  /** The chips shown: those before this one. */
  let chipsTo = $state(0);
  /** The route's legs drawn: those before this one. */
  let drawnTo = $state(0);
  /** The samples shown: those of the stations up to this one. */
  let sampleTo = $state(-1);
  let spots = $state.raw<Spot[]>([]);
  /** The paper wash over the rest of the wall, and its window (world px; `z`: the zoom its corners
   * are drawn for). `glides`: its window moves with the camera's glide, else it is put at once. */
  let wash = $state.raw<{ on: boolean; box: Rect; z: number; glides: boolean }>({ on: false, box: { x: 0, y: 0, w: 0, h: 0 }, z: 1, glides: false });
  /** How the next station comes in, and the one leaving goes (read by their transitions). */
  let inWay: "rise" | "unfold" | "fade" = "rise";
  let outWay: "fold" | "sink" | "fade" = "sink";
  /** The tab rises as a woken note's (a station rising in, not one unfolding back). */
  let tabIn = $state(true);
  /** The step shown last: the dots' mark travels from it (audit C13). */
  let dotFrom = $state(0);
  let shownLast = $state(-1);
  let rootEl = $state<HTMLElement>();
  let nextEl = $state<HTMLButtonElement>();
  /** The wall as it was when the tour started, and the view then. */
  let things: WallThings = { notes: [], pictures: [], threads: [], loose: [] };
  let home: Cam = { x: 0, y: 0, zoom: 1 };
  let view: Rect = { x: 0, y: 0, w: 1, h: 1 };
  /** Where the keyboard was (it goes back there as the tour closes). */
  let before: HTMLElement | null = null;
  let offClose: (() => void) | null = null;
  /** Each station's height and each chip's width as drawn (screen px; measured as it starts, off
   * the page: L10). */
  let heights: number[] = [];
  let chipWs: number[] = [];
  /** What is on the glass over the stage (stage px): the dock, the corner. Chips keep off them. */
  let glass = $state.raw<Rect[]>([]);

  /** Something over the Wall or taking the window: the tour waits (to start) or closes. */
  const covered = wallTourCovered;

  // ---- A step's own moment (the ghost's) ----
  type Demo = { live: boolean; timers: Set<ReturnType<typeof setTimeout>>; anims: Animation[] };
  let demo: Demo | null = null;
  /** Waits, unless the step's moment `d` ends first (false then). */
  function demoWait(d: Demo | null, ms: number): Promise<boolean> {
    return new Promise((res) => {
      if (!d?.live) return res(false);
      const id = setTimeout(() => (d.timers.delete(id), res(d.live)), ms);
      d.timers.add(id);
    });
  }

  // ---- The words ----
  const capOf = (c: (typeof WALL_PLAN)[keyof typeof WALL_PLAN]["caps"][string]) => ("keys" in c ? keysText(c.keys) : t(c.word));
  function wordsOf(i: number): { title: string; pieces: Piece[] } {
    const p = WALL_PLAN[wallTour.steps[i]];
    const keys = Object.keys(p.caps);
    const params = Object.fromEntries(keys.map((k, n) => [k, capMark(n)]));
    // (Someone whose wheel zooms the wall, Settings › The Wall: said as it is for them. Audit D2.)
    const text = p.zoomText && wallStore.wheel === "zoom" ? p.zoomText : p.text;
    return { title: t(p.title), pieces: capPieces(t(text, params), keys.map((k) => capOf(p.caps[k]))) };
  }
  const flat = (pieces: readonly Piece[]) => pieces.map((x) => ("cap" in x ? ` ${x.cap} ${x.glue}` : x.text)).join("");

  // ---- Starting: the Wall showing takes the run ----
  // (Started for another board's Wall: that one takes it. Asked while something covers the
  // Wall: it never waits open over a Wall it would freeze; it closes, unseen, for the next plain
  // opening. Audit M1.)
  $effect(() => {
    const step = beginStep({ open: wallTour.open, attached: wallTour.attached, on, stage: !!stage, gliding: wallUi.gliding, board, asked: wallTour.board, covered: covered() });
    if (step === "close") untrack(() => wallTour.close("covered"));
    else if (step === "begin") untrack(begin);
  });

  function begin() {
    if (wallTour.attached || !stage) return;
    stopDemo();
    // (A run still on its way out here ends at once: this one starts clean. Audit H1.)
    if (!r.begin(camera, wall)) return;
    home = { ...camera.get() };
    // (A woken note with its "Up next" tab: kept whole. Audit C7.)
    things = withTabs(wall.things());
    const S = camera.size();
    view = worldBox(home, { x: 0, y: 0, w: S.w, h: S.h });
    wallTour.lay(planSamples(things, view));
    measure();
    spots = [];
    cur = -1;
    chipsTo = drawnTo = 0;
    sampleTo = -1;
    shownLast = -1;
    rerouting = false;
    wash = { on: false, box: wash.box, z: home.zoom, glides: false };
    before = document.activeElement as HTMLElement | null;
    offClose = wallTour.onClose(leave);
    arrive(wallTour.i, true);
  }

  // A new station (Next, Back, the keys, the app's Back and Forward).
  $effect(() => {
    const i = wallTour.i;
    if (!r.owns()) return;
    untrack(() => i !== r.at && arrive(i, false));
  });

  /** Each station's height and each chip's width, as drawn: built once off the page (hidden, in
   * the stage, so with its look and its language), read in one go, and taken away. How the
   * stations are drawn on this stage (`form`) is settled with them: read as they are beside their
   * things first; as a sheet, when they can't be, read again at its width. */
  function measure() {
    heights = [];
    chipWs = [];
    stale = false;
    wasNarrow = narrow;
    const S = camera.size();
    sized = { w: S.w, h: S.h };
    const bottom = camera.bottom();
    const words = wallTour.steps.map((_, k) => wordsOf(k));
    const settle = () => {
      const tall = words.map((w, k) => heights[k] || stationH(w.title, flat(w.pieces)));
      form = stationForm(S, narrow, bottom, Math.max(...tall));
    };
    if (!stage) return settle();
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict";
    const made: ReturnType<typeof mount>[] = [];
    const boxes: HTMLElement[] = [];
    const chips: HTMLElement[] = [];
    const none = () => {};
    try {
      stage.appendChild(host);
      for (let k = 0; k < wallTour.steps.length; k++) {
        const w = words[k];
        const b = document.createElement("div");
        b.style.cssText = `position:absolute;left:0;top:0;width:${STATION_W}px`;
        host.appendChild(b);
        boxes.push(b);
        made.push(mount(WallTourStation, { target: b, props: { i: k, n: wallTour.steps.length, title: w.title, pieces: w.pieces, sheet: true, uid: `${uid}-m${k}`, onNext: none, onBack: none, onClose: none }, intro: false }));
        const c = document.createElement("div");
        c.style.cssText = "position:absolute;left:0;top:0;width:max-content";
        host.appendChild(c);
        chips.push(c);
        made.push(mount(WallTourChip, { target: c, props: { title: w.title } }));
      }
      heights = boxes.map((b) => b.offsetHeight || 0);
      chipWs = chips.map((c) => c.offsetWidth || 0);
      settle();
      if (form.sheet) {
        for (const b of boxes) {
          b.style.width = `${form.w}px`;
          if (form.tight) b.firstElementChild?.classList.add("tight");
        }
        heights = boxes.map((b) => b.offsetHeight || 0);
      }
    } catch {
      // (Guessed from the words instead.)
      settle();
    } finally {
      for (const m of made) void unmount(m);
      host.remove();
    }
  }

  /** What is on the glass over the stage, read as a station comes (stage px). */
  function readGlass() {
    if (!stage) return (glass = []);
    const S = stage.getBoundingClientRect();
    const out: Rect[] = [];
    for (const el of [stage.querySelector(".wall-dock"), document.querySelector(".corner.on-wall")]) {
      const r = el?.getBoundingClientRect();
      // (The dock with the keys shown over its tools above it.)
      if (r?.width) out.push({ x: r.left - S.left - 6, y: r.top - S.top - 34, w: r.width + 12, h: r.height + 40 });
    }
    glass = out;
  }

  // ---- What each station is beside, worked out as it is reached ----
  /** A control's box in the stage's px (null: not on the page). */
  function control(step: WallStepId): Rect | null {
    if (!stage) return null;
    const S = stage.getBoundingClientRect();
    const box = (el: Element | null | undefined): Rect | null => {
      const r = el?.getBoundingClientRect();
      return r && r.width > 0 ? { x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height } : null;
    };
    if (step === "tools") return box(stage.querySelector(".wall-dock"));
    if (step === "move") return narrow ? box(stage.querySelector(".wall-dock .pc")) : box(document.querySelector(".corner.on-wall .part") ?? document.querySelector(".corner.on-wall"));
    // (The Columns · Wall switch over the stage: the one seen, nearest its top-left corner.)
    const seen = [...document.querySelectorAll(".switch")]
      .map(box)
      .filter((b): b is Rect => !!b && b.y + b.h <= 4 && b.y + b.h > -160 && b.x < S.width);
    return seen.sort((a, b) => a.x + Math.abs(a.y) - (b.x + Math.abs(b.y)))[0] ?? null;
  }
  const clampZ = (z: number) => Math.min(1, Math.max(0.5, z));
  /** A spot's chip on the wall at zoom `z` (world px). */
  const chipWorld = (s: Spot, z: number): Rect => ({ x: s.pin.x - PIN.x / z, y: s.pin.y - PIN.y / z, w: s.cw / z, h: CHIP_H / z });

  function plan(i: number) {
    while (spots.length <= i) spots = [...spots, spotFor(spots.length)];
  }
  function spotFor(k: number): Spot {
    const step = wallTour.steps[k];
    const p = WALL_PLAN[step];
    const S = camera.size();
    const bottom = camera.bottom();
    const prev = k ? spots[k - 1].cam : home;
    const w = wordsOf(k);
    const sw = form.w;
    const sh = heights[k] || stationH(w.title, flat(w.pieces), sw);
    const cw = chipWs[k] || chipW(w.title);
    const samples = wallTour.layer.samples;
    // (What it keeps off: the wall's things, the samples, the stations before it and their chips.)
    const others: Rect[] = [...things.notes.map((n) => n.box), ...things.pictures.map((x) => x.box), ...things.loose, ...(things.labels ?? []), ...samples.map(sampleBox)];
    for (const s of spots) if (!s.sheet) others.push({ ...s.at, w: s.w / s.cam.zoom, h: s.h / s.cam.zoom });
    // A sheet: over the dock, 12 px clear of it and of the stage's sides (at the top for the dock's
    // own step: its keys show over its tools); on a stage too short for that, over the dock itself.
    const place = form.sheet ? sheetPlace(S, form, sh, bottom, step === "tools") : null;
    const sheet = place ? { ...place.at, foot: S.h - place.at.y - place.h } : null;
    const top = !!place && !place.low && step === "tools";
    const stH = place?.h ?? sh;
    const quiet = !!sheet && !top && sheet.y - (form.tight ? 0 : TAB_H) < 96;
    // (The room over the sheet, its tab clear of the window lit round the thing.)
    const over = sheet ? roomOf(S, 0, S.h - sheet.y - SHEET_M + (quiet ? 0 : 10), false) : null;
    let base: Pick<Spot, "cam" | "at" | "hole" | "thing" | "print" | "pic">;
    if (p.layer === "world") {
      const most = { w: Math.max(200, (S.w - 48 - (sheet ? 0 : sw + 28)) / clampZ(prev.zoom)), h: Math.max(160, (over ? over.h : S.h - 48 - bottom) / clampZ(prev.zoom)) };
      const about = (z: number) => worldTarget(step, things, samples, view, { w: most.w / z, h: most.h / z }) ?? { x: view.x + view.w / 2 - 120, y: view.y + view.h / 2 - 60, w: 240, h: 120 };
      let thing = about(1);
      const bar = step === "pics";
      const real = bar || step === "pencil" ? pictureTarget(things, view) : null;
      const print = bar || step === "pencil" ? (real?.box ?? samples.find((x) => x.kind === "picture")?.box ?? thing) : null;
      const pic = bar ? (real?.id ?? null) : null;
      // (The picture's bar is the picture step's lesson: framed with it, the station off it. C3.)
      const framed = (z: number) => (bar ? withBar(thing, z, narrow) : thing);
      if (over && sheet) {
        let cam = frameTarget(framed(clampZ(prev.zoom)), over, prev);
        if (bar) for (let n = 0; n < 3; n++) cam = frameTarget(framed(cam.zoom), over, cam);
        base = { cam, at: onWorld(cam, sheet), hole: quiet ? null : grow(thing, 10 / cam.zoom), thing: framed(cam.zoom), print, pic };
      } else {
        const from = k ? spots[k - 1].pin : null;
        let q = (bar ? placeByBar : placeStation)(thing, sw, sh, prev, roomOf(S, bottom), others, from);
        // (The notes round it taken in, a little further away, when that leaves the station free room.)
        if ((step === "side" || step === "long") && !q.free)
          for (const z of [0.85, 0.72]) {
            const more = about(z);
            const p = placeStation(more, sw, sh, prev, roomOf(S, bottom), others, from);
            if (!p.free || !p.fits) continue;
            q = p;
            thing = more;
            break;
          }
        // (The page's station: any one note pulled longer says it; still no room, the nearest of the others
        // that leaves the station free room, the board's own first.)
        if (step === "long" && !q.free) {
          const c = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
          const far = (b: Rect) => Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y);
          const pool = [...things.notes].sort((a, b) => +b.own - +a.own || far(a.box) - far(b.box)).slice(0, 12);
          for (const n of pool) {
            const p = placeStation(n.box, sw, sh, prev, roomOf(S, bottom), others, from);
            if (!p.free || !p.fits) continue;
            q = p;
            thing = n.box;
            break;
          }
        }
        base = { cam: q.cam, at: q.at, hole: grow(thing, 10 / q.cam.zoom), thing: framed(q.cam.zoom), print, pic };
      }
    } else if (step === "back") {
      // The whole route round the wall, every station ticked, beside this last one: its chips
      // and its legs (their bends too) and what the tour brought.
      const ctl = control(step);
      const pins = spots.map((s) => s.pin);
      const brought = [...samples.map(sampleBox), ...spots.flatMap((s) => (s.leg ? [around(pathPoints(s.leg, 8).map((q) => ({ ...q, w: 1, h: 1 })))!] : []))];
      const chip = { w: Math.max(...spots.map((s) => s.cw), 120), h: CHIP_H };
      // (The wall with it, when that takes it little further: never cut by the stage's edge.)
      const all = [...things.notes.map((n) => n.box), ...things.pictures.map((x) => x.box), ...things.loose];
      const whole = (room: Rect) => {
        const a = routeCamera(pins, brought, room, chip);
        const b = routeCamera(pins, [...brought, ...all], room, chip);
        return b.zoom > 0.101 && b.zoom >= a.zoom * 0.62 ? b : a;
      };
      const none = { hole: null, thing: null, print: null, pic: null };
      if (over && sheet) {
        // (Too little room over the sheet to show it: the view stays, its words do. Audit H2-4.)
        const cam = over.h < WHOLE_MIN ? prev : whole(over);
        base = { cam, at: onWorld(cam, sheet), ...none };
      } else {
        const pos = besideGlass(ctl ?? { x: 16, y: -40, w: 160, h: 30 }, sw, sh, S, "below");
        const right = pos.x + sw + 40;
        const low = Math.max(24, bottom);
        const room = S.w - right - 24 >= 320 ? { x: right, y: 24, w: S.w - right - 24, h: S.h - 24 - low } : { x: 24, y: pos.y + sh + 32, w: S.w - 48, h: Math.max(120, S.h - (pos.y + sh + 32) - low) };
        const cam = whole(room);
        base = { cam, at: onWorld(cam, pos), ...none };
      }
    } else {
      // By the zoom (the wash lifts: the whole view is the lesson), or by the dock (lit, its keys
      // over its tools).
      const ctl = control(step);
      const cam = prev;
      const hole = step === "tools" && ctl && !place?.low ? worldBox(cam, { x: ctl.x - 6, y: ctl.y - 40, w: ctl.w + 12, h: ctl.h + 46 }) : null;
      const pos = sheet ?? besideGlass(ctl ?? { x: S.w - 200, y: S.h - 60, w: 180, h: 40 }, sw, sh, S, step === "move" ? "above" : "left");
      base = { cam, at: onWorld(cam, pos), hole, thing: null, print: null, pic: null };
    }
    // Its chip: in free room, never over a card, a picture, words or a zone's name (P1), nor over
    // another chip; folded into a corner of the station when one is free (the leg in then ends
    // under the station). Docked, by the sheet's tab (it folds down into it), in the room the
    // sheet leaves, `CHIP_M` in (P2).
    const z = base.cam.zoom;
    const stuff = inTheWay(things, samples);
    const chipsBefore = spots.map((s) => chipWorld(s, z));
    const keepOff = [...stuff, ...chipsBefore, ...(base.thing ? [grow(base.thing, 8 / z)] : [])];
    let tl: Pt;
    if (sheet) {
      const sh0 = sheet;
      const room: Rect = top
        ? { x: CHIP_M, y: sh0.y + stH + CHIP_M, w: S.w - 2 * CHIP_M, h: Math.max(CHIP_H, S.h - Math.max(bottom, 0) - CHIP_M - (sh0.y + stH + CHIP_M)) }
        : { x: CHIP_M, y: CHIP_M, w: S.w - 2 * CHIP_M, h: Math.max(CHIP_H, sh0.y + 4 - CHIP_M) };
      // (Its left edge on the sheet's, its tick under the sheet's tab; at the top, on its foot's
      // edge: the leg in ends under the sheet either way.)
      const want = top ? { x: sh0.x, y: sh0.y + stH - PIN.y } : { x: sh0.x, y: sh0.y - CHIP_H + 4 };
      tl = chipSpot([onWorld(base.cam, want)], cw, z, keepOff, worldBox(base.cam, room), 8, true);
    } else {
      const a = base.at;
      const W = sw / z;
      const H = sh / z;
      const corners = [a, { x: a.x + W - cw / z, y: a.y }, { x: a.x, y: a.y + H - CHIP_H / z }, { x: a.x + W - cw / z, y: a.y + H - CHIP_H / z }];
      const room = worldBox(base.cam, { x: CHIP_M, y: CHIP_M, w: S.w - 2 * CHIP_M, h: S.h - Math.max(bottom, CHIP_M) - CHIP_M });
      tl = chipSpot(corners, cw, z, keepOff, room);
    }
    const pin = { x: tl.x + PIN.x / z, y: tl.y + PIN.y / z };
    // (Under the station, or under a sheet's tab: its chip folds out of it.)
    const st: Rect = { ...base.at, w: sw / z, h: stH / z };
    const tab: Rect = { x: st.x + 14 / z, y: st.y - TAB_H / z, w: 96 / z, h: TAB_H / z };
    const within = (p: Pt, b: Rect) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    const under = within(pin, st) || (!!sheet && !top && !form.tight && within(pin, tab));
    // The leg in, from the station before: round what is on the wall where it can, never over
    // this station's thing or the picture the tour selects (P1). To its chip; and, when that isn't
    // under the station, another for as long as the station stands, to a point under it (C2).
    let legIn = "";
    let into = "";
    if (k) {
      const from = spots[k - 1];
      const hard = [base.thing, base.hole, from.thing, ...spots.filter((s) => s.pic).map((s) => s.thing)].filter((b): b is Rect => !!b);
      const soft = [...stuff, ...chipsBefore.slice(0, -1)];
      const seen = worldBox(base.cam, { x: CHIP_M, y: CHIP_M, w: S.w - 2 * CHIP_M, h: S.h - 2 * CHIP_M });
      const legs = spots.filter((s) => s.leg).map((s) => pathPoints(s.leg, 16));
      if (under || within(from.pin, st)) into = legIn = routeLeg(from.pin, pin, soft, hard, 20 / z, seen, legs);
      else {
        into = routeUnder(from.pin, st, 22 / z, soft, hard, 20 / z, seen, legs);
        [legIn, into] = alike(routeLeg(from.pin, pin, soft, hard, 20 / z, seen, legs, into), into);
      }
    }
    return { ...base, w: sw, h: stH, sheet, low: !!place?.low, cut: stH < sh, quiet, pin, under, cw, leg: legIn, into };
  }

  // ---- Moving between stations ----
  const same = (a: Cam, b: Cam) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.zoom - b.zoom) < 1e-4;
  function setWash(s: Spot, glides: boolean) {
    wash = s.hole ? { on: true, box: s.hole, z: s.cam.zoom, glides } : { ...wash, on: false, glides };
  }
  function goCamera(to: Cam, ms: number, less: boolean) {
    if (same(camera.get(), to)) return;
    if (less || ms <= 0) camera.set(to);
    else void camera.ease(to, ms);
  }
  /** A move under way ends where it was going at once (its station not yet in): the next move
   * goes on from there. (Only a move's timers: never the way out's.) */
  function settle() {
    if (!r.moving) return;
    r.clearMoves();
    chipsTo = drawnTo = r.at;
    sampleTo = r.at;
  }

  function arrive(i: number, first: boolean) {
    settle();
    const from = r.at;
    // (The stage changed size since, and they weren't worked out for it yet.)
    if (stale) {
      measure();
      spots = [];
      plan(Math.max(0, from));
    }
    rerouting = false;
    // (Back: it unfolds out of its chip only when that shows.)
    const chipped = !first && chipView.shown.includes(i) && !!spots[i]?.under;
    r.at = i;
    plan(i);
    readGlass();
    const s = spots[i];
    const less = reduced();
    outCam = panning ? { ...camera.get() } : null;
    stopDemo();
    // (The picture step's selection is yours again as it is left.)
    if (from === 3 && i !== 3) wallTour.letGo();
    if (first) {
      sampleTo = i;
      const moving = !same(camera.get(), s.cam);
      goCamera(s.cam, 420, less);
      setWash(s, false);
      // (A toast showing at the stage's foot goes up out of the station's place first. Audit H2-1.)
      r.later(less ? 80 : moving ? 380 : store.toast && toastFloor ? 320 : 80, () => show(i, less ? "fade" : "rise"));
      return;
    }
    const dir = i > from ? 1 : -1;
    const m = movePlan(dir, less);
    // (Folding to its chip only when that shows where it folds to; else it sinks, its count going
    // up on the next one's tab row. Audit C12.)
    const folds = dir > 0 && !!spots[from]?.under && chipsAt(i, i).shown.includes(from);
    outWay = less ? "fade" : folds ? "fold" : "sink";
    cur = -1;
    if (dir < 0) sampleTo = i;
    r.later(m.chip, () => (chipsTo = i));
    r.later(m.line, () => {
      drawnTo = i;
      sampleTo = i;
    });
    r.later(m.glide, () => {
      goCamera(s.cam, m.lineMs, less);
      setWash(s, !less);
    });
    r.later(m.rise, () => show(i, less ? "fade" : dir < 0 && chipped ? "unfold" : "rise"));
    r.later(m.total, () => r.clearMoves());
  }

  function show(i: number, way: typeof inWay, take = true) {
    if (!wallTour.open || r.at !== i || r.going) return;
    inWay = way;
    tabIn = way === "rise";
    const opening = shownLast < 0;
    dotFrom = opening ? i : shownLast;
    shownLast = i;
    chipsTo = Math.max(chipsTo, i);
    cur = i;
    // The keyboard to Next (in this window only), and the step's own moment. (Taken wherever
    // it was as the tour opens: the capture line has it most often. After that, never from a field
    // or a menu the person opened meanwhile out of the Wall. Audit A3.)
    void tick().then(() => {
      if (cur === i && take && (opening || !keyPlace(document.activeElement, ours))) nextEl?.focus({ preventScroll: true });
    });
    enter(i);
  }

  // ---- Each step's own moment ----
  /** The keys over the dock's tools (the tools step): each tool's key, over it (stage px). */
  let dockKeys = $state.raw<{ x: number; y: number; k: string }[]>([]);
  /** The ghost hand (stage px), or the pen's ring (world px). */
  let hand = $state.raw<{ x: number; y: number; down: boolean } | null>(null);
  let handEl = $state<HTMLElement>();
  let pen = $state.raw<{ d: string } | null>(null);
  /** The sample picture's own bar, drawn still (nothing to select there: audit C15). */
  let barShown = $state(false);
  /** Where the view was as the station was left while it was being carried (null: it wasn't). */
  let outCam: Cam | null = null;
  /** The view carried as the right button's drag is shown: the station stays still on the glass (C1). */
  let panning = $state(false);
  let penEl = $state<HTMLElement>();
  let inkEl = $state<SVGPathElement>();

  function enter(i: number) {
    const step = wallTour.steps[i];
    const s = spots[i];
    demo = { live: true, timers: new Set(), anims: [] };
    if (step === "tools" && !s.low) dockKeys = readDockKeys();
    if (step === "pics") {
      // (No room over the sheet for its bar: it isn't selected, none of it shows. Audit H2-3.)
      if (s.pic && (!s.sheet || barClear(s.sheet.y - (form.tight ? 0 : TAB_H)))) wallTour.hold(s.pic);
      const d = demo;
      // (Its bar is lit with it once it shows; the sample's is drawn, still.)
      if (!s.pic && !s.quiet) void demoWait(d, reduced() ? 60 : 240).then((ok) => ok && cur === i && (barShown = true));
      if (!s.quiet) void demoWait(d, reduced() ? 120 : 360).then((ok) => ok && cur === i && litBar(s));
    }
    if (step === "move" && !s.quiet) void panDemo(s);
    if (step === "pencil" && s.print && !s.quiet) void penDemo(s, s.print);
  }
  function stopDemo() {
    const d = demo;
    demo = null;
    if (d) {
      d.live = false;
      d.timers.forEach(clearTimeout);
      // (Its animations end where they are: what they moved fades out from there.)
      for (const a of d.anims) {
        try {
          a.commitStyles();
        } catch {
          // (Its element already gone.)
        }
        a.cancel();
      }
    }
    if (dockKeys.length) dockKeys = [];
    if (hand) hand = null;
    if (pen) pen = null;
    if (barShown) barShown = false;
    if (panning) panning = false;
  }
  function readDockKeys() {
    if (!stage) return [];
    const S = stage.getBoundingClientRect();
    const out: { x: number; y: number; k: string }[] = [];
    for (const b of stage.querySelectorAll<HTMLElement>(".wall-dock button.tool[data-tip-keys]")) {
      const key = (b.dataset.tipKeys ?? "").split("|")[0];
      if (!/^[A-Z]$/.test(key)) continue;
      const r = b.getBoundingClientRect();
      if (r.width) out.push({ x: r.left - S.left + r.width / 2, y: r.top - S.top - 8, k: keysText(key) });
    }
    return out;
  }
  /** The picture's bar, once it shows, is lit with it. */
  function litBar(s: Spot) {
    const bar = s.pic ? stage?.querySelector(".pic-bar") : rootEl?.querySelector("[data-still-bar]");
    const S = stage?.getBoundingClientRect();
    const r = bar?.getBoundingClientRect();
    if (!s.hole || !S || !r?.width) return;
    const c = camera.get();
    const box = worldBox(c, { x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height });
    wash = { on: true, box: around([s.hole, grow(box, 10 / c.zoom)])!, z: c.zoom, glides: !reduced() };
  }

  /** A drag with the right button, once: the hand comes, the button goes down, the view is carried
   * along with it, and then eases back. (With less motion: the hand and its mouse, still, its right button lit.) */
  async function panDemo(s: Spot) {
    const d0 = demo;
    const S = camera.size();
    // (Carried so that the thread's end stays under the station, still on the glass meanwhile.)
    const o = onStage(s.cam, s.at);
    const e = onStage(s.cam, (s.into ? pathPoints(s.into, 1).at(-1) : null) ?? s.pin);
    const chips = chipList.map((k) => chipBox(spots[k].pin, spots[k].cw, s.cam, compact || ticks.has(k))).map((b) => ({ ...b, x: b.x - o.x, y: b.y - o.y }));
    const d = s.sheet ? { x: 120, y: 48 } : panWay({ x: e.x - o.x, y: e.y - o.y }, s, chips, { x: -o.x, y: -o.y, w: S.w, h: S.h });
    // (In the room the station leaves, the hand and the mouse beside it clear of it all the way:
    // left of it, or over the sheet, where it goes straight across when that room is low.)
    const free = s.sheet ? { w: S.w, h: s.sheet.y - (form.tight ? 0 : TAB_H) } : { w: o.x, h: S.h - camera.bottom() };
    if (free.h < 130) d.y = 0;
    const cx = Math.max(88, Math.min(S.w * 0.5 - 10, free.w - 232));
    const cy = Math.max(28 + Math.abs(d.y) / 2, Math.min(s.sheet ? free.h * 0.46 : S.h * 0.38 + 24, free.h - 50 - Math.abs(d.y) / 2));
    const p0 = { x: Math.round(cx - d.x / 2), y: Math.round(cy - d.y / 2) };
    hand = { ...p0, down: reduced() };
    await tick();
    const el = handEl;
    if (reduced() || !el || !d0?.live) return;
    // (Along the camera's own ease, so the hand and the wall under it move as one.)
    const along = (k: number) => `translate(${(p0.x + d.x * glide(k)).toFixed(1)}px, ${(p0.y + d.y * glide(k)).toFixed(1)}px)`;
    d0.anims.push(el.animate([{ opacity: 0, transform: `translate(${p0.x}px, ${p0.y + 6}px)` }, { opacity: 1, transform: along(0) }], { duration: 240, easing: "ease-out", fill: "forwards" }));
    if (!(await demoWait(d0, 560))) return;
    hand = { ...p0, down: true };
    if (!(await demoWait(d0, 220))) return;
    const path = Array.from({ length: 13 }, (_, k) => ({ transform: along(k / 12), offset: k / 12 }));
    d0.anims.push(el.animate(path, { duration: 900, fill: "forwards" }));
    panning = !s.sheet;
    goCamera({ ...s.cam, x: s.cam.x + d.x, y: s.cam.y + d.y }, 900, false);
    if (!(await demoWait(d0, 1150))) return;
    hand = { ...p0, down: false };
    if (!(await demoWait(d0, 240))) return;
    d0.anims.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" }));
    goCamera(s.cam, 560, false);
    if (!(await demoWait(d0, 620))) return;
    panning = false;
    hand = null;
  }

  /** The pen rings a detail on the picture, once: its ink stays while the step shows (in memory:
   * this layer's), and goes with it. */
  async function penDemo(s: Spot, print: Rect) {
    const d0 = demo;
    // (Over a sheet: on what shows of the picture above it.)
    const seen = s.sheet ? worldBox(s.cam, { x: 12, y: 12, w: camera.size().w - 24, h: Math.max(0, s.sheet.y - TAB_H - 24) }) : print;
    const x0 = Math.max(print.x, seen.x);
    const y0 = Math.max(print.y, seen.y);
    const b: Rect = { x: x0, y: y0, w: Math.min(print.x + print.w, seen.x + seen.w) - x0, h: Math.min(print.y + print.h, seen.y + seen.h) - y0 };
    if (b.w * s.cam.zoom < 60 || b.h * s.cam.zoom < 50) return;
    const r = ringPath(b);
    pen = { d: r.d };
    await tick();
    const p = penEl;
    const ink = inkEl;
    if (!p || !ink || !d0?.live) return;
    if (reduced()) {
      ink.style.strokeDashoffset = "0";
      p.style.offsetDistance = "100%";
      return;
    }
    d0.anims.push(p.animate([{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }], { duration: 220, easing: "ease-out", fill: "forwards" }));
    if (!(await demoWait(d0, 420))) return;
    const draw = { duration: 1250, easing: "cubic-bezier(.45,.05,.4,1)", fill: "forwards" } as const;
    d0.anims.push(p.animate([{ offsetDistance: "0%" }, { offsetDistance: "100%" }], draw));
    d0.anims.push(ink.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], draw));
    if (!(await demoWait(d0, 1250 + 360))) return;
    d0.anims.push(p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" }));
  }

  // ---- Closing, however ----
  function leave() {
    offClose = null;
    r.clearMoves();
    stopDemo();
    const less = reduced();
    const c = closePlan(drawnTo, less);
    legMs = c.legMs;
    legGap = drawnTo > 1 ? (c.lineMs - c.legMs) / (drawnTo - 1) : 0;
    // (The legs that showed undraw; those folded away stay so.)
    legsWere = legsShown;
    r.leave(c.total);
    outWay = less ? "fade" : "sink";
    cur = -1;
    const legs = drawnTo;
    undrawn = legs;
    drawnTo = 0;
    chipsTo = 0;
    sampleTo = -1;
    wash = { ...wash, on: false };
    // The keyboard back where it was, unless something else took it; else nowhere (not the
    // Wall's keys stop: its ring would flash round the whole Wall. Audit L11).
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body || rootEl?.contains(a)) {
      if (before?.isConnected && before !== document.body && !rootEl?.contains(before)) before.focus({ preventScroll: true });
      else a?.blur?.();
    }
    before = null;
  }
  /** The way out over (TourRun `finish`): nothing of the run is left. */
  function reset() {
    spots = [];
    undrawn = 0;
    cur = -1;
    chipsTo = drawnTo = 0;
    sampleTo = -1;
    legsWere = null;
  }
  /** On the way out: the legs that were drawn, undrawing from the last (each `legMs`, `legGap`
   * apart). */
  let undrawn = $state(0);
  let legMs = $state(0);
  let legGap = $state(0);
  let legsWere = $state.raw<ReadonlySet<number> | null>(null);

  /** It is this Wall's run under way (not on its way out). */
  const running = () => r.owns();
  /** In the tour or on its Wall (the keys are the tour's there). */
  const ours = (el: Element) => !!rootEl?.contains(el) || !!stage?.contains(el);

  // Something over the Wall, the Wall going, the quick tour, a reminder, the panel peeking: the
  // tour closes (the view put back at once, under it; a Wall going keeps its camera).
  $effect(() => {
    if (!running()) return;
    const why = !on ? "gone" : covered() ? "covered" : null;
    if (why) untrack(() => wallTour.close(why));
  });
  // (The window hidden or minimised: the same.)
  $effect(() => {
    if (!running()) return;
    const hidden = () => document.hidden && wallTour.close("covered");
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  });
  // (A field outside the stage pressed (the capture line clicked): the tour gives way; its keys
  // would type there, and Enter would go on with the tour, not add the line. Audit L1. Only a
  // press: the keyboard given back to a field by a menu closing as the tour starts isn't one.)
  $effect(() => {
    if (!running()) return;
    const field = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || rootEl?.contains(el) || stage?.contains(el)) return;
      if (el.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) wallTour.close("covered");
    };
    document.addEventListener("pointerdown", field, true);
    return () => document.removeEventListener("pointerdown", field, true);
  });
  // (The stage changing size as it shows (the window, the boards' tree, the Inbox), or turning
  // docked or wide: once it rests, the stations are worked out again for the room there is. C4.)
  $effect(() => {
    void narrow;
    const box = stage;
    if (!running() || !box) return;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(rest);
      rest = setTimeout(() => {
        const S = camera.size();
        if (running() && r.at >= 0 && (Math.abs(S.w - sized.w) > 1 || Math.abs(S.h - sized.h) > 1 || narrow !== wasNarrow)) replan();
      }, 120);
    });
    ro.observe(box);
    return () => {
      ro.disconnect();
      clearTimeout(rest);
    };
  });
  /** The route and its chips out of sight while they are laid again (a stage of another size). */
  let rerouting = $state(false);
  /** The run's station again, on a stage of another size: it fades, with the route; the view eases
   * to its new place; they come back there. */
  function replan() {
    r.clearMoves();
    stopDemo();
    const i = r.at;
    const less = reduced();
    const a = document.activeElement;
    const had = cur < 0 || !a || a === document.body || !!rootEl?.contains(a);
    stale = true;
    outWay = "fade";
    cur = -1;
    rerouting = true;
    sampleTo = i;
    r.later(160, () => {
      measure();
      spots = [];
      plan(i);
      readGlass();
      goCamera(spots[i].cam, 320, less);
      setWash(spots[i], !less);
      chipsTo = drawnTo = i;
    });
    r.later(less ? 200 : 440, () => {
      rerouting = false;
      show(i, "fade", had);
    });
  }
  // (A window so short that the sheet lies over the dock: the corner's buttons, drawn over the
  // stage, step aside for it.)
  $effect(() => {
    if (running() && spots[r.at]?.low) return holdCornerOver();
  });
  // (Taken off the page as it shows: closed, the Wall going.)
  $effect(() => () => {
    stopDemo();
    const ours = r.owns();
    r.stop();
    if (ours) wallTour.close("gone");
    offClose?.();
  });

  // ---- Esc, Back and Forward (the app's own: Alt+Left, Backspace, the mouse's back) ----
  $effect(() => {
    if (!running()) return;
    return pushLayer(() => wallTour.close("done"), { back: () => wallTour.back(), forward: () => void (!wallTour.last && wallTour.next()) });
  });

  // ---- The keys: → / Enter next, ← back, Esc closes, Tab stays in the station; none reaches
  // the Wall or the app (its tools, Undo, Redo), but Ctrl+Shift+W, which closes it and goes on to
  // turn the board over. ----
  $effect(() => {
    if (!running()) return;
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      // (A field, a menu, a dialog or the boards' tree out of the Wall that has the keyboard keeps
      // its own keys: Enter, the arrows and Esc are its. Audit A3, B3. Once the first station has
      // taken the keyboard: until then it is only where it was before, the capture line's often.)
      if (shownLast >= 0 && keyKept(keyPlace(a, ours), e)) return;
      const onButton = !!a && !!rootEl?.contains(a) && a.tagName === "BUTTON";
      const k = tourKey(e, onButton);
      if (k === "pass") return;
      if (k === "tab") return trap(e);
      if (k === "turn") return void wallTour.close("turn");
      e.stopPropagation();
      if (k === "stop") {
        // (Words cut short by a low window: ↑ and ↓ read on.)
        if (e.key === "ArrowDown" || e.key === "ArrowUp") rootEl?.querySelector("[data-wall-tour-station] .text")?.scrollBy({ top: e.key === "ArrowDown" ? 42 : -42, behavior: reduced() ? "auto" : "smooth" });
        // (Ctrl keys do nothing here: not the web view's own find, print or paste either.)
        if (e.ctrlKey || e.metaKey) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (k === "close") wallTour.close("done");
      else if (k === "next") wallTour.next();
      else if (k === "back") wallTour.back();
      else if (k === "press") a?.click();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  /** Tab stays in the station (between two, it goes nowhere: no Wall's or app's own Tab). */
  function trap(e: KeyboardEvent) {
    e.stopPropagation();
    const box = rootEl?.querySelector<HTMLElement>("[data-wall-tour-station]");
    const all = box ? [...box.querySelectorAll<HTMLElement>("button:not(:disabled)")] : [];
    if (!all.length) return e.preventDefault();
    const a = document.activeElement as HTMLElement | null;
    const i = a ? all.indexOf(a) : -1;
    const to = i < 0 ? all[0] : e.shiftKey ? (i === 0 ? all[all.length - 1] : null) : i === all.length - 1 ? all[0] : null;
    if (to) {
      e.preventDefault();
      to.focus();
    }
  }

  // ---- The pointer: the layer is over the whole stage; no press, wheel or menu reaches the Wall
  // under it (its own buttons still work). The mouse's side buttons go on to the app's Back. ----
  function guard(node: HTMLElement) {
    const stop = (e: Event) => e.stopPropagation();
    const press = (e: PointerEvent) => {
      e.stopPropagation();
      if (e.button !== 3 && e.button !== 4) e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      e.stopPropagation();
      // (A low station's words scroll with it; the Wall never moves.)
      const words = e.ctrlKey ? null : (e.target as Element | null)?.closest?.(".station .text");
      if (!words || words.scrollHeight <= words.clientHeight) e.preventDefault();
    };
    const menu = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const kinds = ["pointerup", "pointermove", "pointerover", "pointerout", "pointercancel", "dblclick"] as const;
    node.addEventListener("pointerdown", press);
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("contextmenu", menu);
    for (const k of kinds) node.addEventListener(k, stop);
    return {
      destroy() {
        node.removeEventListener("pointerdown", press);
        node.removeEventListener("wheel", wheel);
        node.removeEventListener("contextmenu", menu);
        for (const k of kinds) node.removeEventListener(k, stop);
      },
    };
  }

  // ---- Warm-up ----
  $effect(() => {
    if (!on || warmed) return;
    let stop = false;
    void calmMoment(() => stop || wallTour.open, 12).then(async () => {
      if (stop || wallTour.open || warmed) return;
      warmed = true;
      const host = document.createElement("div");
      const none = () => {};
      try {
        // (Mounted and unmounted in the same task: nothing scheduled by them ever runs.)
        unmount(mount(WallTourStation, { target: host, props: { i: 1, n: wallTour.steps.length, title: "", pieces: [{ cap: "T", glue: "." }], behind: 1, onNext: none, onBack: none, onClose: none }, intro: false }));
        unmount(mount(WallTourChip, { target: host, props: { title: "" } }));
        unmount(mount(WallTourGhost, { target: host, props: { kind: "hand", word: "drag" } }));
      } catch {
        // (Built on its first showing instead.)
      }
      // (And the thread's way found three times on a made-up wall, each in a calm moment of its own.)
      for (let k = 0; k < 3; k++) {
        await calmMoment(() => stop || wallTour.open, 12);
        if (stop || wallTour.open) return;
        rehearseRoute();
      }
    });
    return () => void (stop = true);
  });

  // ---- What is drawn ----
  let c = $derived(camera.get());
  let titles = $derived(wallTour.steps.map((_, k) => t(WALL_PLAN[wallTour.steps[k]].title)));
  /** The camera the run is at (or going to): the chips and legs are chosen for it. */
  let atCam = $derived(r.at >= 0 && spots[r.at] ? spots[r.at].cam : null);
  /** Far away (the last step's whole route, docked): the chips are their ticks alone (M4). */
  let compact = $derived(!!atCam && atCam.zoom < COMPACT_Z);
  /** The room from station `k` down to the stage's foot, when a toast coming up there would lie on
   * it: the toast stays above it (toastroom, audit B2). Null: it is clear of it. */
  function floorOf(k: number): Rect | null {
    const s = spots[k];
    if (!s) return null;
    const S = camera.size();
    const p = s.sheet ?? onStage(s.cam, s.at);
    const half = S.w / 2;
    if (p.y + s.h < S.h - untrack(() => camera.bottom()) - 84 || p.x > half + 280 || p.x + s.w < half - 280) return null;
    const top = Math.max(0, p.y - (form.tight ? 0 : TAB_H));
    return { x: p.x, y: top, w: s.w, h: Math.max(1, S.h - top) };
  }
  /** The toast's floor: the station's the run is at, from the moment it goes there; until that one
   * has come (and as the tour closes), the one leaving's too. So the toast keeps its place from a
   * station to the next, moves once when it must, and never over a station's buttons (audit H2-1). */
  let toastFloor = $derived.by(() => {
    const to = floorOf(r.at);
    const from = cur >= 0 && cur === r.at ? null : floorOf(shownLast);
    return to && from ? (from.y < to.y ? from : to) : (to ?? from);
  });
  /** The station's own room on the glass at its camera (its tab and shadow with it): no chip
   * there. */
  function stationOff(k: number): Rect | null {
    const s = spots[k];
    if (!s) return null;
    if (s.sheet) return { x: s.sheet.x - 4, y: s.sheet.y - 28, w: s.w + 8, h: s.h + 34 };
    const b = stageBox(s.cam, { x: s.at.x, y: s.at.y, w: s.w / s.cam.zoom, h: s.h / s.cam.zoom });
    return { x: b.x - 4, y: b.y - 28, w: b.w + 8, h: b.h + 34 };
  }
  /** The chips that show at the run's camera (in the stage, `CHIP_M` in, off the glass, off the
   * station and off each other); the rest are counted on the station's tab row. */
  const chipsAt = (at: number, upTo: number) => {
    const cam = spots[at]?.cam;
    if (!cam) return { shown: [] as number[], hidden: [] as number[], ticks: [] as number[] };
    const S = camera.size();
    const tiny = cam.zoom < COMPACT_Z;
    const list = Array.from({ length: Math.min(upTo, spots.length) }, (_, k) => k).filter((k) => k !== at);
    const boxes = list.map((k) => ({ k, box: chipBox(spots[k].pin, spots[k].cw, cam, tiny), tick: chipBox(spots[k].pin, spots[k].cw, cam, true) }));
    // (Never over a card, a picture, words or a zone's name either, at this camera: a chip is drawn
    // at the screen's size, so far away it covers more of the wall than where it was placed. P1.)
    const view = worldBox(cam, { x: 0, y: 0, w: S.w, h: S.h });
    const onWall = inTheWay(things, wallTour.layer.samples.filter((x) => x.step <= at))
      .filter((b) => b.x < view.x + view.w && view.x < b.x + b.w && b.y < view.y + view.h && view.y < b.y + b.h)
      .map((b) => stageBox(cam, b));
    // (The last step is the whole route: there its ticks may lie over the wall's things, as its
    // legs do; their names still don't. Audit C6.)
    const whole = wallTour.steps[at] === "back";
    // (Nor over what a station is about: its lit window, a picture's bar.)
    const about = [spots[at].hole, spots[at].thing].filter((b): b is Rect => !!b && wallTour.steps[at] !== "tools").map((b) => stageBox(cam, b));
    const off = [...glass, stationOff(at), ...about, ...(whole ? [] : onWall)].filter((b): b is Rect => !!b);
    return shownChips(boxes, off, S, at, whole ? onWall : []);
  };
  let chipView = $derived(chipsAt(r.at, chipsTo));
  let chipList = $derived(chipView.shown.filter((k) => k !== cur));
  let behind = $derived(chipView.hidden.length);
  let ticks = $derived(new Set(chipView.ticks));
  /** The legs that show: from a chip that shows to the station the run is at, or to another chip
   * that shows (never into nothing, or off the stage: P2). */
  let legsShown = $derived.by(() => {
    const on = new Set(chipView.shown);
    const out = new Set<number>();
    for (let k = 0; k + 1 < spots.length; k++) if (on.has(k) && (k + 1 === r.at || on.has(k + 1))) out.add(k);
    return out as ReadonlySet<number>;
  });
  // (The leg into the station standing, and those to come, end under their station; those passed, at
  // their chip: `into`, `leg`.)
  let legs = $derived(spots.slice(1).map((s, k) => ({ k, d: k + 1 >= r.at ? s.into : s.leg })));
  let samples = $derived(wallTour.layer.samples.filter((s) => s.step <= sampleTo));
  let stations = $derived(cur >= 0 && spots[cur] ? [cur] : []);
  let inkW = PENCIL_PX;
  const inkHue = inkColour("Rose");

  // ---- Motion ----
  /** The wash: the wall far round, less a rounded window (one plain fill: a wide box-shadow
   * cost a heavy wall's frame most of a second to draw again as its window moved). Its window
   * glides by CSS between shapes of the same commands. */
  function washPath(b: Rect, r0: number): string {
    const f = (n: number) => n.toFixed(1);
    const r = Math.max(0, Math.min(r0, b.w / 2, b.h / 2));
    const F = 1e6;
    const x1 = b.x + b.w;
    const y1 = b.y + b.h;
    return `M${-F} ${-F}H${F}V${F}H${-F}Z M${f(b.x + r)} ${f(b.y)}H${f(x1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(b.y + r)}V${f(y1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1 - r)} ${f(y1)}H${f(b.x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(b.x)} ${f(y1 - r)}V${f(b.y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(b.x + r)} ${f(b.y)}Z`;
  }
  const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const outCubic = (k: number) => 1 - Math.pow(1 - k, 3);
  /** Where station `k`'s chip is in it (its top-left, station px): it folds into it, and unfolds
   * back out of it. */
  function chipIn(k: number): Pt {
    const s = spots[k];
    if (!s) return { x: 0, y: 0 };
    // (Left while the view is being carried: to where its chip is now.)
    const p = onStage(s.sheet ? s.cam : outCam ?? s.cam, s.pin);
    const o = s.sheet ?? onStage(s.cam, s.at);
    return { x: p.x - PIN.x - o.x, y: p.y - PIN.y - o.y };
  }
  /** The station's box narrowed to its chip's, `u` of the way (0: whole; 1: the chip). */
  function toChip(node: HTMLElement, k: number, u: number): string {
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const o = chipIn(k);
    const cw = spots[k]?.cw ?? 190;
    const f = (n: number) => n.toFixed(1);
    // (Whole, it keeps its tab and its shadow: 40 px round it.)
    const top = -40 + u * (o.y + 40);
    const left = -40 + u * (o.x + 40);
    const right = -40 + u * (w - o.x - cw + 40);
    const bottom = -40 + u * (h - o.y - CHIP_H + 40);
    return `clip-path:inset(${f(top)}px ${f(right)}px ${f(bottom)}px ${f(left)}px round 14px)`;
  }
  /** A station coming in: rising (a woken note), unfolding back out of its chip, or fading. */
  function stIn(node: HTMLElement, k: number) {
    const way = inWay;
    if (way === "fade") return { duration: 150, css: (v: number) => `opacity:${v.toFixed(3)}` };
    if (way === "unfold") return { duration: 260, easing: glide, css: (v: number, u: number) => `${toChip(node, k, u)};opacity:${(0.35 + 0.65 * v).toFixed(3)}` };
    return { duration: 280, easing: outCubic, css: (v: number, u: number) => `opacity:${v.toFixed(3)};transform:translateY(${(u * 8).toFixed(2)}px) scale(${(0.99 + 0.01 * v).toFixed(4)})` };
  }
  /** A station leaving: folding to its chip, sinking (going back, or the tour closing), fading. */
  function stOut(node: HTMLElement, k: number) {
    const way = outWay;
    if (way === "fade") return { duration: 150, css: (v: number) => `opacity:${v.toFixed(3)}` };
    if (way === "fold") return { duration: 170, easing: (v: number) => v * v, css: (v: number, u: number) => `${toChip(node, k, u)};opacity:${(0.25 + 0.75 * v).toFixed(3)}` };
    return { duration: 170, easing: (v: number) => v * v, css: (v: number, u: number) => `opacity:${v.toFixed(3)};transform:translateY(${(u * 6).toFixed(2)}px)` };
  }
  const chipCome = (_n: Element) => (reduced() ? { duration: 150, css: (k: number) => `opacity:${k}` } : { duration: 170, easing: outCubic, css: (k: number) => `opacity:${k.toFixed(3)};transform:scale(${(0.94 + 0.06 * k).toFixed(4)})` });
  const chipGo = (_n: Element) => ({ duration: r.going ? 200 : 140, css: (k: number) => `opacity:${k.toFixed(3)}` });
  const thingIn = (_n: Element) => (reduced() ? { duration: 150, css: (k: number) => `opacity:${k}` } : { delay: 180, duration: 320, easing: outCubic, css: (k: number, u: number) => `opacity:${k.toFixed(3)};transform:translateY(${(u * 10).toFixed(2)}px)` });
  const fadeOut = (_n: Element) => ({ duration: reduced() ? 120 : 200, css: (k: number) => `opacity:${k.toFixed(3)}` });
  const keyIn = (_n: Element, { k }: { k: number }) => (reduced() ? { duration: 120, css: (v: number) => `opacity:${v}` } : { delay: 160 + 22 * k, duration: 220, easing: outCubic, css: (v: number, u: number) => `opacity:${v.toFixed(3)};transform:translate(-50%, calc(-100% + ${(u * 4).toFixed(2)}px))` });
  const keyOut = (_n: Element) => ({ duration: 120, css: (v: number) => `opacity:${v.toFixed(3)};transform:translate(-50%, -100%)` });
</script>

{#if r.live}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="wall-tour" class:less={reduced()} class:going={r.going} class:rerouting bind:this={rootEl} use:guard data-wall-tour>
    <div class="world" style:transform="translate({c.x}px, {c.y}px) scale({c.zoom})" style:--z={c.zoom}>
      <!-- The paper wash, its window on the thing a station is about. -->
      <svg class="wash" class:on={wash.on} class:glides={wash.glides} aria-hidden="true"><path style:d="path('{washPath(wash.box, 12 / wash.z)}')" /></svg>
      {#if pen}
        <svg class="ink" aria-hidden="true" out:fadeOut><path bind:this={inkEl} d={pen.d} pathLength="1" style:stroke={inkHue} style:--w="{inkW}px" /></svg>
      {/if}
      <!-- The route: a Then thread from station to station. -->
      <svg class="route" aria-hidden="true">
        {#each legs as l (l.k)}
          <path style:d="path('{l.d}')" pathLength="1" class:drawn={l.k < drawnTo} class:away={!(r.going ? legsWere : legsShown)?.has(l.k)} style:--delay="{r.going ? Math.max(0, undrawn - 1 - l.k) * legGap : 0}ms" style:--ms="{r.going ? legMs : 420}ms" />
        {/each}
      </svg>
      <!-- What the tour brought (in memory), over the route as a wall's things are over its
           threads: washed back as the rest, once their station has passed. -->
      {#each samples as s (s.id)}
        <div class="thing" class:back={wash.on && !meets(s.box, wash.box)} in:thingIn out:fadeOut><WallTourSample {s} done={sampleTo >= 5} /></div>
      {/each}
      <!-- The chips: each round its pin (its tick on the route), at the screen's size. -->
      {#each rerouting ? [] : chipList as k (k)}
        <div class="pin-at" style:left="{spots[k].pin.x}px" style:top="{spots[k].pin.y}px">
          <div class="chip-at" in:chipCome out:chipGo><WallTourChip title={titles[k]} compact={compact || ticks.has(k)} /></div>
        </div>
      {/each}
      {#if barShown && spots[3]?.print}
        <div class="pin-at" style:left="{spots[3].print.x}px" style:top="{spots[3].print.y}px">
          <div class="still-bar" transition:pop={{ y: 4 }}><WallTourGhost kind="bar" {narrow} /></div>
        </div>
      {/if}
      {#if !form.sheet}
        {#each stations as k (k)}
          {@const s = spots[k]}
          {@const w = wordsOf(k)}
          <div class="pin-at" style:left="{s.at.x}px" style:top="{s.at.y}px" style:translate={panning ? `${(s.cam.x - c.x) / c.zoom}px ${(s.cam.y - c.y) / c.zoom}px` : null}>
            <div class="st" in:stIn={k} out:stOut={k}>
              <WallTourStation i={k} n={wallTour.steps.length} title={w.title} pieces={w.pieces} {behind} {tabIn} {dotFrom} {uid} onNext={() => wallTour.next()} onBack={() => wallTour.back()} onClose={() => wallTour.close("done")} bind:next={nextEl} />
            </div>
          </div>
        {/each}
      {/if}
      {#if pen}
        <div class="pen" bind:this={penEl} style:offset-path="path('{pen.d}')" out:fadeOut>
          <div class="unscale"><WallTourGhost kind="pen" key={keysText("D")} /></div>
        </div>
      {/if}
    </div>
    <!-- On the glass: each tool's key over the dock, the ghost hand, the sheet (docked). -->
    {#each dockKeys as d, k (d.x)}
      <kbd class="dock-key" style:left="{d.x}px" style:top="{d.y}px" in:keyIn={{ k }} out:keyOut>{d.k}</kbd>
    {/each}
    {#if hand}
      <div class="hand" bind:this={handEl} style:transform="translate({hand.x}px, {hand.y}px)" out:fadeOut>
        <WallTourGhost kind="hand" down={hand.down} word={t("drag")} />
      </div>
    {/if}
    {#if form.sheet}
      {#each stations as k (k)}
        {@const s = spots[k]}
        {@const w = wordsOf(k)}
        {@const at = s.sheet ?? { x: SHEET_M, y: SHEET_M, foot: SHEET_M }}
        <!-- (Kept to the stage's foot, or its top, as the stage changes size under it.) -->
        {@const foot = s.low || wallTour.steps[k] !== "tools"}
        <div class="sheet" class:low={s.low} style:left="{at.x}px" style:top={foot ? null : `${at.y}px`} style:bottom={foot ? `${at.foot}px` : null} style:width="{s.w}px" in:stIn={k} out:stOut={k}>
          <WallTourStation sheet tight={form.tight} most={s.cut ? s.h : null} i={k} n={wallTour.steps.length} title={w.title} pieces={w.pieces} {behind} {tabIn} {dotFrom} {uid} onNext={() => wallTour.next()} onBack={() => wallTour.back()} onClose={() => wallTour.close("done")} bind:next={nextEl} />
        </div>
      {/each}
    {/if}
    {#if toastFloor}
      <div class="toast-floor" style:left="{toastFloor.x}px" style:top="{toastFloor.y}px" style:width="{toastFloor.w}px" style:height="{toastFloor.h}px" use:toastAbove></div>
    {/if}
    <span class="visually-hidden" aria-live="polite">{cur >= 0 ? t("Wall tour, step {a} of {b}", { a: cur + 1, b: wallTour.steps.length }) : ""}</span>
  </div>
{/if}

<style>
  /* Over the whole stage (the cards, the dock and its bars): nothing under it is reached. */
  .wall-tour {
    position: absolute;
    inset: 0;
    z-index: 30;
    overflow: hidden;
    cursor: default;
    --tour-wash: color-mix(in srgb, var(--ground) 58%, transparent);
  }
  /* (On its way out, the Wall is yours again at once.) */
  .wall-tour.going {
    pointer-events: none;
  }
  /* The tour's own part of the wall: in the camera's transform, as the Wall's `.world` (never a
     layer of its own: it is drawn sharp at each zoom). */
  .world {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    transform-origin: 0 0;
    pointer-events: none;
  }
  .thing {
    position: absolute;
    left: 0;
    top: 0;
    transition: opacity 0.42s var(--ease-glide);
  }
  /* (Its station passed: it recedes with the rest of the wall, as under the wash.) */
  .thing.back {
    opacity: 0.42;
  }
  /* The wash: the board's ground over the rest of the wall, a window where the station's thing
     is. Its window glides with the camera; the wash comes and goes softly. */
  .wash {
    position: absolute;
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    opacity: 0;
    transition: opacity 0.26s var(--ease-out);
  }
  .wash path {
    fill: var(--tour-wash);
    fill-rule: evenodd;
  }
  .wash.on {
    opacity: 1;
  }
  .wash.glides path {
    transition: d 0.42s var(--ease-glide);
  }
  svg.route,
  svg.ink {
    position: absolute;
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    overflow: visible;
    fill: none;
  }
  .route path {
    stroke: var(--up-next);
    stroke-width: calc(1.75px / var(--z));
    stroke-linecap: round;
    stroke-dasharray: 1 1;
    stroke-dashoffset: 1;
    /* (`d`: as a station folds, its leg's end goes with it to its chip.) */
    transition:
      stroke-dashoffset var(--ms, 420ms) var(--ease-glide) var(--delay, 0ms),
      d 0.3s var(--ease-glide),
      opacity 0.16s var(--ease-out);
  }
  .route path.drawn {
    stroke-dashoffset: 0;
  }
  /* (A leg from a chip folded into the count, or to one: not drawn, never into nothing.) */
  .route path.away {
    opacity: 0;
  }
  /* (Laid again for a stage of another size: out, and in again in its new place.) */
  .rerouting .route path {
    opacity: 0;
    transition: opacity 0.14s var(--ease-out);
  }
  .going .route path {
    transition-timing-function: cubic-bezier(0.4, 0, 0.7, 0.4);
  }
  .less .route path {
    transition: none;
  }
  .less.going .route {
    opacity: 0;
    transition: opacity 0.15s;
  }
  .ink path {
    stroke-width: calc(var(--w) / var(--z));
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1 1;
    stroke-dashoffset: 1;
  }
  /* A station or a chip: at its place on the wall, at the screen's size whatever the zoom. */
  .pin-at {
    position: absolute;
    width: 0;
    height: 0;
    transform: scale(calc(1 / var(--z)));
    transform-origin: 0 0;
  }
  .pin-at > div {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 30px 0;
  }
  .st {
    pointer-events: auto;
  }
  /* (A chip round its pin: its tick on it, whatever the zoom.) */
  .pin-at > div.chip-at {
    left: -18px;
    top: -17px;
    transform-origin: 18px 17px;
  }
  .pen {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    offset-rotate: 0deg;
    offset-anchor: 0 0;
    offset-distance: 0%;
    opacity: 0;
  }
  .less .pen {
    opacity: 1;
  }
  .unscale {
    transform: scale(calc(1 / var(--z)));
    transform-origin: 0 0;
  }
  .hand {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
  }
  .dock-key {
    position: absolute;
    transform: translate(-50%, -100%);
    display: inline-block;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: var(--r-sm);
    background: var(--card);
    box-shadow: 0 2px 6px rgb(30 24 16 / 0.1);
    font-family: var(--sans);
    font-size: var(--t-sm);
    font-weight: 500;
    line-height: 19px;
    color: var(--soft);
    pointer-events: none;
  }
  /* Docked or narrow: the station is a sheet over the dock. */
  .sheet {
    position: absolute;
    pointer-events: auto;
  }
  /* (The sample's bar, where a real one is: over its picture, its left 4 px out.) */
  .pin-at > div.still-bar {
    left: -4px;
    top: -54px;
    transform-origin: 20px 100%;
  }
  /* (Nothing drawn: how far up a toast must stay.) */
  .toast-floor {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
  }
</style>
