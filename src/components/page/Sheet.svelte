<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A board's page kept beside it (8-tuck, 8-a, 12-build), or a card's page: one sheet of paper at the
  // board's right edge. A card's (its dot, O; lib/beside.svelte.ts `openCard`) shows in it over the board's own,
  // on Work, Personal and All too, where there is no other: another card's takes its place in the still sheet, one
  // fading into the other; put away, what was there before is back. One page in it at a time (`leaf`), whose words
  // are the desk's (lib/desk.svelte.ts): the sheet only says which.
  // Tucked, 20 px of it show; pointed at, it comes out to 104; a click or a pull brings it out, and the
  // board makes room (lib/besideRoom.ts). Pulled, it follows the hand, the notes still until it is let
  // go; let go, it settles where the hand was taking it (lib/beside.ts `landing`). Out, its left edge
  // makes it wider or narrower, its arrows (or a pull over the board's last column) give it the whole
  // place (the Page side), × or Esc tucks it in. Never out by itself while something is carried. The first
  // time an edge ever shows, its tour comes (PageTourBeside.svelte, lib/sheetNow.svelte.ts).
  // Only moved, never laid out again, as it slides: transforms alone, so what the notes cost meanwhile
  // never holds it. Its page is made in a calm moment, or as it is first pointed at; still until it is
  // clicked (one editor in the window: lib/desk.svelte.ts).
  // A page that holds nothing has no edge: asked for (its button, the keys), it comes from past the
  // board's edge, the keyboard in its writing as soon as it is asked, and goes off whole; what is typed on
  // the way is in it. Written in, its edge is there from then on.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import KindDot from "../kinds/KindDot.svelte";
  import PagePaper from "./PagePaper.svelte";
  import PageTools from "./PageTools.svelte";
  import PageTour from "./PageTour.svelte";
  import { CARD_LEAST, DROP, FOOT, LEAST, PEEK, PEEK_MS, PEEK_WAIT, cornerAway, footUp, landing, msFor, speed, tuckedness } from "../../lib/beside";
  import { besideUi, type SheetPlace } from "../../lib/beside.svelte";
  import { cornerEl, cornerWent, makingRoom, type BesideRoom } from "../../lib/besideRoom";
  import { calmMoment } from "../../lib/calm";
  import { desk } from "../../lib/desk.svelte";
  import { itemDrag } from "../../lib/itemdrag.svelte";
  import { look } from "../../lib/look.svelte";
  import { GLIDE, fadeQuick, glide, reduced } from "../../lib/motion";
  import { noteTitle } from "../../lib/names";
  import { mainBoardName } from "../../lib/places";
  import { swatchOf } from "../../lib/palette";
  import { trail } from "../../lib/trail.svelte";
  import { page, type PageCaret } from "../../lib/page.svelte";
  import { setShield } from "../../lib/shield";
  import { sheetNow } from "../../lib/sheetNow.svelte";
  import { store } from "../../lib/store.svelte";
  import { ahead } from "../../lib/typedAhead.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { t } from "../../lib/i18n.svelte";
  import type { PageOf } from "../../lib/desk.svelte";
  import type { Note, Place } from "../../lib/types";

  let {
    here,
    place,
    card,
    room,
    under,
    onFull,
    onAway,
    onBack,
  }: {
    /** Where it is: the place open, or a main board. */
    here: SheetPlace;
    /** The board open, whose own page waits here (null: a main board, All, a folder: none). */
    place: Place | null;
    /** The card whose page is out (null: none). */
    card: Note | null;
    room: BesideRoom;
    /** A page shows over the board: it waits under it, asleep. */
    under: boolean;
    /** The whole place: the board's Page side, or the card's page whole. */
    onFull: () => void;
    /** The card's page put away (`keys`: the keyboard goes back to the card). */
    onAway: (keys: boolean) => void;
    /** Back along the link followed in it. */
    onBack: () => void;
  } = $props();

  let own = $derived(place ? store.noteById(store.thingOfPlace(place.id)?.note_id ?? -1) : undefined);
  let note = $derived<Note>(own ?? { id: -1, title: place?.name ?? "", space: place?.space ?? "work", palette: "soft", color: "", sort: 0, archived: false, created_at: 0, wide: false, folded: false, paper: "plain" });
  const spot = untrack(() => here);
  const board = untrack(() => place?.id ?? null);

  // ---- Which page is in it ----
  /** The board's own page, or a card's (its note). */
  type Leaf = "own" | number;
  let want = $derived<Leaf | null>(card ? card.id : board != null ? "own" : null);
  /** The one in it now: it stays while the sheet goes off, though it was put away. */
  let leaf = $state<Leaf | null>(untrack(() => want));
  const isCard = () => typeof leaf === "number";
  /** (A card's note gone meanwhile, deleted say: as it was, until its page is.) */
  let lastNote: Note | null = null;
  $effect.pre(() => {
    if (card) lastNote = card;
  });
  const noteOf = (k: Leaf): Note => (k === "own" ? note : (store.noteById(k) ?? (lastNote?.id === k ? lastNote : note)));
  const whose = (k: Leaf | null = leaf): PageOf => (typeof k === "number" ? { note: k } : { place: board ?? -1 });
  /** Another page in the sheet: the one there is saved and gives the keyboard up, then they change places. */
  function turnTo(k: Leaf | null) {
    if (k === leaf) return;
    // (It had the keyboard, a link followed in it, the way back: the next one has it.)
    if (at === "out" && k != null && !under && root.contains(document.activeElement)) besideUi.toSheet = true;
    leaveIt();
    paper?.keepSoon();
    turns = at === "out" && !under;
    awake = !under;
    leaf = k;
    past = false;
  }
  /** The page in it has shown since it came: its editor may (never under a page about to go back into it, which
   * is the one written in until then). */
  let awake = $state(untrack(() => !under));
  $effect(() => {
    // (Once the board has come back within reach: App.svelte `boardFromPage`, a frame on.)
    if (under || awake) return;
    const wakes = () => !under && alive && void (awake = true);
    if (!besideUi.landing) return void twoFrames(wakes);
    // (The whole page glides into it, its writing too: an editor here in the middle of that has that page draw its
    // words again, left where they stood. What is typed meanwhile waits for it.)
    besideUi.landing = false;
    const t = setTimeout(wakes, reduced() ? 160 : 340);
    return () => clearTimeout(t);
  });
  /** The change shows (else it is made out of sight: nothing plays). */
  let turns = false;
  function leafIn(_n: Element) {
    if (!turns) return { duration: 0 };
    if (reduced()) return { duration: 120, css: (k: number) => `opacity:${k}` };
    return { delay: 70, duration: 210, easing: glide, css: (k: number, u: number) => `opacity:${k};transform:translateY(${(u * 8).toFixed(2)}px)` };
  }
  function leafOut(_n: Element) {
    if (!turns) return { duration: 0 };
    return { duration: reduced() ? 80 : 110, css: (k: number) => `opacity:${k}` };
  }
  /** The page asked for is to be written in: what is typed from this moment on is for it (lib/typedAhead). */
  function toWrite() {
    const keys = besideUi.toSheet;
    besideUi.toSheet = false;
    if (!besideUi.ready || leaf == null) return void (keys && leaf != null && root.focus({ preventScroll: true }));
    besideUi.ready = false;
    writes = true;
    ahead.begin(whose(), () => root.focus({ preventScroll: true }));
    // (A page come back to before it had faded takes its caret here. A new one has it already, or, the first time the
    // sheet opens, takes it as it is made, a moment later.)
    void tick().then(() => {
      if (!page.caret || page.open || !alive || !paper) return;
      paper.startAt(page.caret);
      page.caret = null;
    });
  }

  let root: HTMLElement;
  let shade: HTMLElement;
  let cut: HTMLElement;
  let un: HTMLElement;
  let body: HTMLElement;
  let head: HTMLElement;
  let inside = $state<HTMLElement>();
  let paper = $state<ReturnType<typeof PagePaper>>();

  // ---- A card's bar ----
  /** How wide a page's paper is at most, its words with 32 px each side (PagePaper's `max-width`). */
  const PAPER = 838;
  /** Its name has gone up under the bar: said there. At the top of the page, where it stands just under, the bar
   * says the board it is on. */
  let past = $state(false);
  const toneOf = (n: Note) => (look.dark ? swatchOf(n, store.custom).dark : swatchOf(n, store.custom).light);
  /** Where a page followed here lives, when that isn't the board beside it ("Website"); and room to say it. */
  const homeOf = (n: Note): string | null => {
    const at = store.whereOf(n);
    if (at.at === "inbox") return t("Inbox");
    const id = store.boardFor(n) ?? null;
    if (id === board || (id == null && here === "main")) return null;
    return id == null ? mainBoardName(n.space) : (store.places.find((p) => p.id === id)?.name ?? null);
  };
  const onBoard = (n: Note): string => homeOf(n) ?? place?.name ?? mainBoardName(n.space);
  /** (The caret stays in the writing, to go with it.) */
  const keepsKeys = (e: MouseEvent) => isCard() && e.preventDefault();
  /** Pressed: a link in it opens in it. */
  function pressed() {
    besideUi.pressed = true;
    setTimeout(() => (besideUi.pressed = false));
  }
  /** Its height, to the window's foot (never read while it moves). */
  let tall = $state(0);

  let out = $derived(card != null || besideUi.outNow(spot));
  /** What shows of it put away: its edge, or nothing while it holds nothing. */
  let tuck = $derived(besideUi.tuckOf(spot));
  /** It comes from nothing, by its own slide. */
  const fresh = untrack(() => besideUi.opening === spot);
  type At = "tucked" | "peek" | "hand" | "out";
  let at = $state<At>(untrack(() => (out && !fresh ? "out" : "tucked")));
  /** Its page is made. */
  let made = $state(untrack(() => out && !fresh));
  let w = $state(untrack(() => besideUi.widthNow(spot)));
  /** How much paper there is each side of the words of a sheet pulled very wide, past the 32 px (PagePaper's
   * `max-width`): the bar's too. */
  let aside = $derived(Math.max(0, Math.round((w - PAPER) / 2)));
  let resting = $state(untrack(() => out && !fresh));
  /** Ready to write in: its editor comes as it lands (else still until it is clicked). */
  let writes = $state(false);

  // ---- Where it is: `x` px of it show, all else follows ----
  let alive = true;
  $effect(() => () => void (alive = false));
  let x = untrack(() => (at === "out" ? w : tuck));
  let moves: Animation[] = [];
  let from = 0;
  let run = 0;
  /** It has moved since it came: the note sizes at the board's corner go aside with it from then on
   * (until then, and under a page, App sends them: lib/besideRoom `cornerTo`). */
  let moved = false;
  function pose(px: number): [HTMLElement | null, Keyframe][] {
    const h = tall || root.clientHeight || 1;
    const k = tuckedness(px);
    const foot = footUp(px);
    return [
      [root, { transform: `translateX(${w - px}px)` }],
      [shade, { transform: `translateY(${DROP * k}px) scaleY(${(h - DROP * k - FOOT * foot) / h})` }],
      [cut, { transform: `translateY(${-(FOOT + ROUND) * foot}px)` }],
      [un, { transform: `translateY(${(FOOT + ROUND) * foot + DROP * k}px)` }],
      [body, { transform: `translateY(${-LIFT * k}px)` }],
      [head, { opacity: `${1 - k}` }],
      ...(under || !moved ? [] : ([[cornerEl(), { transform: `translateX(${-cornerAway(px, !wallUi.on)}px)` }]] as [HTMLElement | null, Keyframe][])),
    ];
  }
  /** Its left corners' round, and how much higher its words start while its head is unseen (px). */
  const ROUND = 14;
  const LIFT = 36;
  /** Where it is now, on its way somewhere or not. (From its slide's own clock: never a look at the page.) */
  function now(): number {
    const p = moves[0]?.playState === "running" ? moves[0].effect?.getComputedTiming().progress : null;
    return p == null ? x : from + (x - from) * p;
  }
  function stop() {
    run++;
    for (const a of moves.splice(0)) a.cancel();
  }
  function put(px: number) {
    if (!alive || !root) return;
    stop();
    x = px;
    root.style.visibility = px > 0 ? "" : "hidden";
    if (moved && !under) cornerWent(cornerAway(px, !wallUi.on));
    for (const [el, f] of pose(px)) if (el) Object.assign(el.style, f);
  }
  /** Slides to `px`; settles once there (false: something else took it). */
  async function slide(px: number, ms: number): Promise<boolean> {
    const start = now();
    moved = true;
    // (Each part by how far out it is on the way, not only at its two ends.)
    const steps = Array.from({ length: 13 }, (_, i) => pose(start + ((px - start) * i) / 12));
    put(px);
    const mine = run;
    if (Math.abs(start - px) < 0.5) return true;
    root.style.visibility = "";
    if (reduced()) {
      const a = root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
      moves = [a];
      from = px;
    } else {
      from = start;
      moves = steps[0].flatMap(([el], i) => (el ? [el.animate(steps.map((s) => s[i][1]), { duration: ms, easing: GLIDE })] : []));
    }
    await moves[0].finished.catch(() => {});
    if (mine !== run) return false;
    if (px <= 0) root.style.visibility = "hidden";
    return true;
  }

  const twoFrames = (f: () => void) => requestAnimationFrame(() => requestAnimationFrame(f));
  async function go(to: "tucked" | "peek" | "out") {
    const was = at;
    at = to;
    // (A sheet that has only just come: its slide on its way first, its page a frame behind it, still past the edge.)
    if (made || !fresh) made = true;
    else requestAnimationFrame(() => alive && (made = true));
    if (to !== "out") resting = false;
    const goal = to === "out" ? w : to === "peek" ? PEEK : tuck;
    const small = to === "peek" || (to === "tucked" && now() <= PEEK);
    const ms = small ? PEEK_MS : was === "hand" ? msFor(goal - now()) : msFor(Infinity);
    if (to !== "peek" && !under) room.hushFor(goal);
    const landed = slide(goal, ms);
    // (The card whose page it is stays in sight, near where it was.)
    makingRoom.card = typeof leaf === "number" ? leaf : null;
    // (Its slide on its way first: what the notes cost never holds it.)
    if (to !== "peek" && !under) twoFrames(() => at === to && !under && alive && room.give(to === "out" ? w : tuck, Math.max(60, ms - 33)));
    if (!(await landed) || !alive) return;
    if (to === "out") {
      resting = true;
      if (besideUi.opening === spot) besideUi.opening = null;
    } else if (to === "tucked") {
      putBack();
      if (!tuck) goneSoon();
    }
  }
  /** Away: the board's own page is in it again, as wide as that one is. */
  function putBack() {
    turnTo(want);
    w = besideUi.widthNow(spot);
    put(x);
  }
  /** Off whole, it holding nothing: it is let go of once the board has its room back. */
  let goes: ReturnType<typeof setTimeout> | undefined;
  function goneSoon() {
    clearTimeout(goes);
    goes = setTimeout(() => at === "tucked" && besideUi.letGo(spot), 250);
  }
  $effect(() => () => clearTimeout(goes));
  $effect(() => () => writes && void ahead.leave(whose()));
  // (Its first words in, as it goes off or while it was out of sight: its edge comes; emptied, it goes.)
  $effect(() => {
    const to = tuck;
    untrack(() => {
      if (at !== "tucked" || x === to || !tall) return;
      if (under) return (put(to), room.set(to));
      void slide(to, PEEK_MS).then((there) => there && !to && goneSoon());
      room.give(to, PEEK_MS);
    });
  });

  // (Out or put away from anywhere: a card's dot, its button, the keys, ×. Out already, another page takes
  // the place of the one in it.)
  $effect(() => {
    const to = out;
    const k = want;
    untrack(() => {
      if (at === "hand") return;
      if (to) turnTo(k);
      if (to === (at === "out")) return void (to && toWrite());
      if (under) {
        if (!to) turnTo(k);
        w = besideUi.widthNow(spot);
        at = to ? "out" : "tucked";
        resting = to;
        if (to) made = true;
        put(to ? w : tuck);
        if (!to && !tuck) goneSoon();
        if (to) toWrite();
        return void room.set(to ? w : tuck);
      }
      if (!to) leaveIt();
      else {
        // (As wide as this page is, from where the sheet is now.)
        const is = now();
        const wide = besideUi.widthNow(spot);
        if (wide !== w) (w = wide), put(is);
        toWrite();
      }
      void go(to ? "out" : "tucked");
    });
  });
  /** Tucked in with the keyboard in it: what is written is saved, the keyboard the board's again. */
  function leaveIt() {
    // (Under a page it has given its words already; what is typed now is for that one.)
    if (under) return void (writes = false);
    if (writes) void ahead.leave(whose());
    void desk.flush();
    writes = false;
    const a = document.activeElement;
    if (a instanceof HTMLElement && root.contains(a)) a.blur();
  }
  // (The window, the tree beside it: as wide as it was left, within its room. Nothing glides: the
  // board's own push, or the window's edge in the hand, is the movement.)
  $effect(() => {
    const to = besideUi.widthNow(spot);
    untrack(() => {
      if (at === "hand" || to === w) return;
      // (On its way off, a card's: the board's own width is taken once it has gone.)
      if (at !== "out" && moves[0]?.playState === "running") return;
      w = to;
      if (at === "out") room.set(w);
      put(at === "out" ? w : at === "peek" ? PEEK : tuck);
    });
  });
  $effect(() => {
    const beside = out && !under;
    page.beside = beside;
    return () => void (page.beside = false);
  });
  // (Out, it stays though emptied; its first words in, that it is out is kept.)
  $effect(() => {
    if (!out || card || board == null) return;
    void tuck;
    untrack(() => besideUi.hold(board));
  });
  // (Its first place, then only what changes its height.)
  $effect(() => {
    void tall;
    untrack(() => {
      if (moves[0]?.playState !== "running" && at !== "hand") put(x);
    });
  });
  // (Tucked, its page is out of reach: the tab key, screen readers, a press.)
  $effect(() => {
    if (inside) setShield(inside, at !== "out");
  });
  $effect(() => {
    let gone = false;
    void calmMoment(() => gone || untrack(() => made), 30).then(() => !gone && (made = true));
    return () => void (gone = true);
  });

  // (Where it is, for its tour (PageTourBeside.svelte), which shows the first time an edge ever does: it
  // has it peek out a little while its first station shows, and back.)
  $effect(() => {
    sheetNow.now = at === "tucked" && !tuck ? null : { board: board ?? -1, card: card?.id ?? null, at, resting, under };
  });
  $effect(() => {
    const peek = async (on: boolean) => {
      if (!alive || under || at === "hand" || at === "out") return;
      if (on && at === "tucked") await go("peek");
      else if (!on && at === "peek") await go("tucked");
    };
    sheetNow.peek = peek;
    return () => {
      if (sheetNow.peek === peek) sheetNow.peek = null;
      if (sheetNow.now?.board === (board ?? -1)) sheetNow.now = null;
    };
  });

  // ---- The hand ----
  const carrying = () => !!itemDrag.item || !!store.carrying;
  let wait: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(wait));
  function over(e: PointerEvent) {
    if (e.buttons || e.pointerType === "touch" || carrying() || under) return;
    clearTimeout(wait);
    if (at !== "tucked") return;
    made = true;
    wait = setTimeout(() => at === "tucked" && !carrying() && void go("peek"), PEEK_WAIT);
  }
  function left(e: PointerEvent) {
    clearTimeout(wait);
    if (at !== "peek") return;
    // (Onto the window's own edge, which lies over the last of it: still on it.)
    const r = root.getBoundingClientRect();
    const edge = (e.clientX >= window.innerWidth - 8 && e.clientX < window.innerWidth && e.clientY > r.top && e.clientY < r.bottom) || !!(e.relatedTarget as Element | null)?.closest?.(".dock-grip");
    wait = setTimeout(() => at === "peek" && void go("tucked"), edge ? 900 : 60);
  }
  function grab(e: PointerEvent) {
    if (e.button !== 0 || carrying()) return;
    e.preventDefault();
    clearTimeout(wait);
    const wasOut = at === "out";
    const start = now();
    const x0 = e.clientX;
    const stage = besideUi.room;
    const most = besideUi.most;
    const least = isCard() ? CARD_LEAST : LEAST;
    let px = start;
    let pulled = false;
    let frame = 0;
    /** The hand's last moments: where it was, when. */
    let trail: { x: number; t: number }[] = [{ x: x0, t: e.timeStamp }];
    made = true;
    moved = true;
    put(start);
    root.setPointerCapture(e.pointerId);
    const step = () => {
      frame = 0;
      // (Wider than it is, or already out: its width follows, its words with it; never under its
      // least, from where it goes away under the window's edge.)
      const wide = Math.max(wasOut ? least : w, px);
      if (wide !== w) w = wide;
      put(Math.max(tuck, px, 1));
    };
    const move = (ev: PointerEvent) => {
      px = Math.min(stage, Math.max(0, start + x0 - ev.clientX));
      if (!pulled && Math.abs(ev.clientX - x0) > 3) {
        pulled = true;
        at = "hand";
        resting = false;
      }
      trail = [...trail.filter((p) => ev.timeStamp - p.t < 90), { x: ev.clientX, t: ev.timeStamp }];
      if (pulled && !frame) frame = requestAnimationFrame(step);
    };
    const up = (ev: PointerEvent) => {
      for (const [k, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]] as const) root.removeEventListener(k, f);
      if (frame) (cancelAnimationFrame(frame), step());
      if (!pulled) {
        if (wasOut) return;
        // (A click: out, the keyboard in it.)
        void go("out");
        if (board != null) void besideUi.keep(board, { out: true });
        root.focus({ preventScroll: true });
        return;
      }
      const v = ev.type === "pointercancel" ? 0 : speed(trail, { x: ev.clientX, t: ev.timeStamp });
      const to = landing({ x: px, v, out: wasOut, w: wasOut ? w : besideUi.widthNow(spot), most, stage, least });
      if (to.to === "full") return void full(most);
      if (to.to === "tucked") {
        leaveIt();
        void go("tucked");
        // (Pushed off, a card's page takes the board's own with it: nothing comes back out by itself.)
        if (board != null) void besideUi.keep(board, { out: false });
        if (isCard()) onAway(false);
        return;
      }
      // (Its words wrapped at the width it goes to, its left edge still where the hand left it.)
      const is = x;
      w = to.w;
      put(is);
      void go("out");
      if (isCard()) besideUi.keepWidth(spot, to.w);
      else if (board != null) void besideUi.keep(board, { out: true, w: to.w });
      // (Changed under the hand, by the keys say: the page wanted now.)
      if (want !== leaf) turnTo(want);
    };
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
  }
  /** Pulled over the board's last column: the whole place; back from there, it is as wide as it may be. */
  async function full(most: number) {
    // (Kept first: the page opens from this very paper, as wide as the hand has it. A card's keeps the width it
    // had: it is the whole page now.)
    if (!isCard() && board != null) void besideUi.keep(board, { out: true, w: most });
    onFull();
    await tick();
    at = "out";
    resting = true;
    // (Its board only once it has faded: never seen laid out anew.)
    settle = setTimeout(settleNow, 340);
  }
  let settle: ReturnType<typeof setTimeout> | undefined;
  function settleNow() {
    if (settle === undefined) return;
    clearTimeout(settle);
    settle = undefined;
    if (at !== "out") return;
    w = besideUi.widthNow(spot);
    put(w);
    room.set(w);
  }
  $effect(() => () => clearTimeout(settle));

  $effect(() => {
    const hands = {
      place: spot,
      ready: () => !!paper?.ready(),
      caret: () => paper?.caret() ?? null,
      enter: () => void paper?.enter(),
      take: (c: PageCaret | null) => {
        if (!c) return root.focus({ preventScroll: true });
        writes = true;
        paper?.startAt(c);
        ahead.begin(whose(), () => root.focus({ preventScroll: true }));
      },
      goes: () => void (writes = false),
      wake: () => (settleNow(), paper?.wake()),
      keep: () => paper?.keepSoon(),
      drop: (paths: string[], px: number, py: number) => paper?.drop(paths, px, py) ?? false,
    };
    besideUi.hands = hands;
    return () => {
      if (besideUi.hands === hands) besideUi.hands = null;
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (the keyboard comes into it as into a page: its keys are its own then) -->
<aside
  class="beside"
  class:is-out={at === "out"}
  class:resting
  data-beside={spot}
  data-board-col
  tabindex="-1"
  aria-label={typeof leaf === "number" ? t("The page of “{name}”", { name: noteTitle(noteOf(leaf)) }) : t("Page")}
  style:width="{w}px"
  bind:this={root}
  bind:clientHeight={tall}
  onpointerenter={over}
  onpointerleave={left}
  onclickcapture={pressed}
>
  <div class="shade" bind:this={shade}></div>
  <div class="cut" bind:this={cut}>
    <div class="un" bind:this={un}>
      <div class="inside" data-page-tour-room bind:this={inside}>
        <header class="sheet-head" class:snug={w < 460} style:--aside={aside ? `${aside}px` : null} bind:this={head}>
          <!-- (What is told of the page in it changes with it; the two buttons stay where they are.) -->
          <div class="whose">
            {#each leaf == null ? [] : [leaf] as k (k)}
              <div class="who" class:card={k !== "own"} in:leafIn out:leafOut>
                {#if k === "own"}<Icon name="page" size={16} /><span class="what">{t("Page")}</span>
                {:else}
                  {@const n = noteOf(k)}
                  {@const kind = store.kindOf(n)}
                  {@const home = homeOf(n)}
                  {#if trail.name && leaf === k}<button class="act back" aria-label={t("Back to {name}", { name: trail.name })} data-tip={t("Back to {name}", { name: trail.name })} data-tip-keys="Alt+Left" onclick={onBack}><Icon name="chev-left" size={16} stroke={2.2} /></button>{/if}
                  <span class="told">
                    {#if past && leaf === k}
                      <span class="says" class:hangs={w > 560 && !trail.name} transition:fadeQuick={{ duration: 140 }}>
                        <span class="sign" aria-hidden="true">{#if kind}<KindDot {kind} colour={toneOf(n).dot} size={20} />{:else}<span class="swatch" style:background={toneOf(n).dot}></span>{/if}</span>
                        {#if home && w >= 460}<span class="home">{home}</span><span class="sep" aria-hidden="true">›</span>{/if}
                        <span class="name" data-tip={noteTitle(n)} data-tip-cut>{noteTitle(n)}</span>
                      </span>
                    {:else}<span class="says" transition:fadeQuick={{ duration: 140 }}><span class="on-board">{onBoard(n)}</span></span>{/if}
                  </span>
                  {#if n.archived || store.inTrash(n.id)}
                    {@const trashed = store.inTrash(n.id)}
                    <button class="act" aria-label={trashed ? t("Put back") : t("Restore")} data-tip={trashed ? t("Put back") : t("Restore")} onclick={() => void (trashed ? store.putBackNote(n) : store.unarchive(n))}><Icon name={trashed ? "undo" : "archive"} size={16} /></button>
                  {:else}<PageTools of={{ note: n.id }} plain />{/if}
                {/if}
              </div>
            {/each}
          </div>
          <button class="act" aria-label={t("The whole page")} data-tip={t("The whole page")} onmousedown={keepsKeys} onclick={onFull}><Icon name="expand" size={16} /></button>
          <button class="act" aria-label={t("Put it away")} data-tip={t("Put it away")} data-tip-keys={typeof leaf === "number" ? "Esc|Ctrl+Shift+E" : "Ctrl+Shift+E"} onclick={(e) => (typeof leaf === "number" ? onAway(!e.detail) : board != null && void besideUi.keep(board, { out: false }))}><Icon name="close" size={17} /></button>
        </header>
        <div class="body" bind:this={body}>
          {#if made}
            {#each leaf == null ? [] : [leaf] as k (k)}
              <div class="leaf" in:leafIn out:leafOut>
                <PagePaper bind:this={paper} note={noteOf(k)} place={k === "own" ? place : null} real={k !== "own" || !!own} where="beside" settled={resting && awake && leaf === k} still={!writes || leaf !== k} asleep={under} onName={(up) => leaf === k && (past = up)} onEscape={() => root.focus({ preventScroll: true })} />
              </div>
            {/each}
          {/if}
        </div>
        <!-- The tours of a page (writing, details), over a card's page here too. -->
        {#if made && typeof leaf === "number"}
          {#key leaf}
            {@const n = noteOf(leaf)}
            <div class="page-tour-point" data-page-tour><PageTour note={n} settled={resting && !under} reading={store.inTrash(n.id) ? "trash" : n.archived ? "archive" : false} beside /></div>
          {/key}
        {/if}
      </div>
    </div>
  </div>
  <!-- svelte-ignore a11y_no_static_element_interactions (by hand; its button in the bar and Ctrl+Shift+E do it too) -->
  <div class="catch" onpointerdown={grab}></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="edge" class:low={typeof leaf === "number" && !!trail.name} onpointerdown={grab}><span></span></div>
</aside>

<style>
  /* From the bar's top to the window's foot; what shows of it is its transform's. */
  .beside {
    position: absolute;
    top: var(--s5);
    right: 0;
    bottom: 0;
    outline: 0;
    pointer-events: auto;
    contain: layout style;
    will-change: transform;
  }
  /* (At rest, drawn with the page again: crisp.) */
  .beside.resting {
    will-change: auto;
  }
  .shade {
    position: absolute;
    inset: 0;
    border-radius: 14px 0 0 14px;
    background: var(--card);
    box-shadow:
      var(--card-shadow),
      0 0 0 1px color-mix(in srgb, var(--line) 70%, transparent),
      -8px 2px 26px rgba(40, 30, 15, 0.08);
    transform-origin: 0 0;
  }
  :global([data-mode="dark"]) .shade {
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--line) 80%, transparent),
      -8px 2px 26px rgba(0, 0, 0, 0.28);
  }
  .is-out .shade {
    border-bottom-left-radius: 0;
  }
  /* Its foot: 72 px above the window's while it is tucked, round; out, under the window's. (More paper
     at its right, while it is wider than its words.) */
  .cut {
    position: absolute;
    inset: 0 -100vw -14px 0;
    overflow: clip;
    border-radius: 0 0 0 14px;
  }
  .un {
    position: absolute;
    inset: 0;
    border-radius: 14px 0 0 0;
    background: var(--card);
    overflow: clip;
  }
  .inside {
    position: absolute;
    inset: 0 100vw 14px 0;
    display: flex;
    flex-direction: column;
    contain: strict;
  }
  .sheet-head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 52px;
    padding: 0 calc(22px + var(--aside, 0px)) 0 calc(32px + var(--aside, 0px));
    border-bottom: 1px solid var(--line);
    color: var(--muted);
    font-size: var(--t-md);
  }
  /* (Its buttons 12 px apart; narrow, 6, the name having the rest.) */
  .sheet-head.snug {
    gap: 6px;
    --gap: 6px;
  }
  .sheet-head.snug > .act {
    margin-left: 0;
  }
  /* What is said of the page in it, one over the other as they change. */
  .whose {
    flex: 1;
    min-width: 0;
    display: grid;
    align-items: center;
  }
  .who {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .what {
    flex: 1;
  }
  /* (The board, or its name: one over the other as they change.) */
  .told {
    flex: 1;
    min-width: 0;
    display: grid;
    align-items: center;
  }
  .says {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .on-board {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* (A card's: its colour where its dot is on the card, its name, its pin and "⋯".) */
  .sign {
    flex: none;
    display: grid;
    place-items: center;
    min-width: 16px;
    height: 20px;
    /* (Its name level with the page's own under it.) */
    margin-right: 2px;
  }
  .sign:has(:global(.kind-dot)) {
    margin: 0 0 0 -2px;
  }
  /* (Pulled wider, the page's name starts with its words, its colour in the margin: here too. Not where ‹ is.) */
  .hangs {
    margin-left: -23px;
  }
  .hangs .sign {
    margin-right: -1px;
  }
  .hangs .sign:has(:global(.kind-dot)) {
    margin-right: -3px;
  }
  .swatch {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .name {
    flex: 0 1 auto;
    min-width: 0;
    margin-right: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--soft);
    font-weight: 500;
  }
  .home {
    flex: 0 100 auto;
    min-width: 0;
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sep {
    flex: none;
    margin: 0 -2px;
    color: color-mix(in srgb, var(--ink) 34%, transparent);
  }
  .who > .act {
    margin-left: 0;
  }
  /* (In the paper's margin: the colour and the name stay where they are.) */
  .who > .act.back {
    width: 24px;
    margin: 0 -8px 0 -24px;
  }
  .act {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    margin-left: 4px;
    padding: 0;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--soft);
    cursor: pointer;
    transition:
      background-color 0.15s,
      color 0.15s;
  }
  .act:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  }
  .leaf {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .page-tour-point {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }
  .catch {
    position: absolute;
    inset: 50px 0 72px;
    cursor: pointer;
    touch-action: none;
  }
  .is-out .catch {
    display: none;
  }
  .edge {
    position: absolute;
    left: -8px;
    top: 50px;
    bottom: 72px;
    width: 22px;
    cursor: ew-resize;
    touch-action: none;
  }
  /* (Out, it is pulled from just outside to 4 px inside: the page's "+" beside its words is never under it.) */
  .is-out .edge {
    left: -10px;
    top: 0;
    bottom: 0;
    width: 14px;
  }
  /* (Its bar's ‹ is at that edge.) */
  .is-out .edge.low {
    top: 52px;
  }
  .edge span {
    position: absolute;
    left: 16px;
    top: 50%;
    width: 3px;
    height: 34px;
    margin-top: -17px;
    border-radius: 2px;
    background: var(--box);
    transition: background-color 0.15s;
  }
  .is-out .edge span {
    left: 12px;
  }
  .edge:hover span {
    background: var(--muted);
  }
</style>
