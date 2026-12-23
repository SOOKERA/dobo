// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, the way it starts by itself: the first time any board's Wall opens by a
// plain turn, once the opening glide is done (notes landed, threads drawn, things in) and 400 ms
// of quiet; docked, after the first opening's ease-out to the card width. It waits for the next
// plain opening while the quick tour, What's new, onboarding or the terms show (or What's new is
// due at this start: it goes first), a view is over the Wall (Calendar, Search, Settings, Style,
// Tidy, Archive), a drag, a gesture or typing is under way, the app is hidden or peeking, a reminder
// rings in the Now card, a note was just shown (a notification, Up next, the Calendar, a Show), the
// stage is too short for a station (`MIN_STAGE`), or the Wall was reached another way than a plain
// turn (`WallReach`). Seen once (`wall_tour_seen`), it
// never starts by itself again. Those who used the Wall before the tour came (1.5.0) never get it
// by itself: once, the next time they open a wall, a quiet toast offers it (`shouldToast`,
// `wall_tour_offered`). Offered once, it is never offered again, nor started by itself.
//
// Who used the Wall before the tour came: someone with a wall item (any kind, on any wall) made
// before the first start of a Dobo that has the tour. That start is noted once, as Dobo starts
// (`noteWallTourSince`, `wall_tour_since`), before any wall can be opened. A test of "any wall
// item" alone would count the rows someone new makes at a first opening the tour waited at (What's
// new showing, a drag, a Show) and, at the next start, take them for a 1.5.0 user.
//
// WallView calls `maybeStart` once, as its opening glide (and the docked ease-out) has ended; App
// calls it for a board that opens on its Wall side as the place changes (Dobo starting on a Wall
// included), a moment after it shows. App also says what the page is doing (`wallTourWaits`).
// Nothing here runs at import.
import { wallTour, type WallTourHow } from "./wallTour.svelte";
import { wallUi } from "./wallUi.svelte";
import { wall } from "./wall.svelte";
import { store } from "./store.svelte";
import { look } from "./look.svelte";
import { tour } from "./tour.svelte";
import { PAGE_TOUR_RUNS } from "./writingTour.svelte";
import { t } from "./i18n.svelte";
import { WALL_TOUR_OFFERED, markWallTour, wallTourOffered, wallTourSeen } from "./wallTourSettings";
import type { Camera } from "./wallGeo";
import type { Space, WallItem } from "./types";

/** How the Wall showing was reached: by a plain turn (its switch, Ctrl+Shift+W, the board menu's
 * Wall), a note's "→ Delivery" foot (its thread lit: `wallUi.light`), a toast's Show (a note put
 * on it: `store.glow` on one of its notes) or Search's words or zone (`wallUi.seek`), "Back to the
 * wall", or a board opening on its Wall side as the place changes (the tree, the path, a space
 * switch, Dobo starting on a Wall). Only "turn" and "opened" are plain openings. WallView's glide
 * tells "turn", "thread" and "show" apart; App's place change tells "opened", "back" and "show"
 * apart (`wallTrip.lastForced`). (No toast's Undo ever turns a board, so there is no "undo".) */
export type WallReach = "turn" | "thread" | "show" | "back" | "opened";

/** What WallView knows at the end of its opening glide. */
export interface WallTourCtx {
  /** The board's key (`placeKey(id)` or `mainKey(space)`). */
  board: string;
  how: WallReach;
  /** The Wall's first opening (no note of it on its wall before this turn: the notes came from the
   * columns as they were). Not "the first wall ever": a person may have used other walls. */
  first: boolean;
  /** Narrower than 760 px (`wallUi.narrow`): the station is a sheet over the dock. */
  narrow: boolean;
  /** The panel is docked at the screen's edge (`store.win.mode`). */
  docked: boolean;
  /** The camera it landed on (the view the tour comes back to, unless moved meanwhile). */
  cam: Camera;
  /** Still this opening, read at the moment: the Wall showing, no other turn, place or glide
   * since. (A wait checks it before starting.) App lets go of `wallUi.gliding` right after this
   * call; check that too before starting. */
  current(): boolean;
}

/** The start of the first Dobo with the tour on this computer (ms): wall items made before it
 * were made before the tour came. */
export const WALL_TOUR_SINCE = "wall_tour_since";
/** The quiet after an opening before the tour starts (or the toast shows). */
export const QUIET_MS = 400;
/** The Wall's stage at least this tall (px) for the tour to start by itself: on a shorter one a
 * station has no comfortable room (owner's call, 1.5.1). Asked for, it starts all the same. */
export const MIN_STAGE = 320;
/** How long after a note was asked to be shown it still is being shown (ms; as WallView reads its
 * glow). */
const SHOWING_MS = 1000;

/** What the page is doing, as App sees it: each one true makes the tour wait for the next plain
 * opening. */
export interface WallTourWaits {
  /** The first-run window or the terms show. */
  setup: boolean;
  /** The quick tour shows. */
  quickTour: boolean;
  /** What's new shows, or is due at this start (it goes first). */
  whatsNew: boolean;
  /** A view is over the Wall (Calendar, Search, Settings, Style, Tidy, Archive, a menu…). */
  over: boolean;
  /** A drag, a gesture or typing is under way. */
  busy: boolean;
  /** The app is hidden or peeking. */
  hidden: boolean;
  /** Another ask shows (a toast, the evening's Look back, a reminder's "later" choices): only the
   * toast waits for it, one ask at a time. */
  asking: boolean;
  /** Something covers the Wall or takes the window, as the tour itself reads it
   * (`wallTourCovered`): read here, never left to App. */
  covered: boolean;
  /** A reminder rings in the Now card: one ask at a time, for the tour and the toast alike (owner's
   * call, 1.5.1). Read here. */
  ringing: boolean;
  /** A note is being shown (`showingNote`): the tour would take the view off the very note asked
   * for. Read here. */
  showing: boolean;
  /** The Wall's stage is too short for a station (`MIN_STAGE`): only the tour waits. Read here. */
  short: boolean;
}

/** A note was just asked for and is being shown: by a reminder's notification, Up next, the
 * Calendar, a toast's Show (store `focusNote`, its glow), or once the board is back from under the
 * Calendar (`glowLater`). An opening made by it is a "show", never a plain one (1.5.1 audit B1). */
export function showingNote(now = Date.now()): boolean {
  const g = store.glow;
  return !!store.glowLater || (!!g && !g.stay && now - g.at < SHOWING_MS);
}

/** Something over the Wall or taking the window, as the tour reads it everywhere (its start, the
 * ways in, the layer closing): a view over the board (`store.over`), the Style panel, a view or a
 * menu over the Wall (`wallUi.under`), the panel peeking, the quick tour, a reminder's "Later…"
 * choices, the evening's Look back, another short tour showing (the page beside's, over a Wall
 * too). One reading, so the tour never starts where it would wait,
 * open and unseen, over a Wall it freezes (audit M1). */
export function wallTourCovered(): boolean {
  return store.over || look.panelOpen || wallUi.under || store.peek || tour.open || store.laterFor != null || store.lookbackOpen || PAGE_TOUR_RUNS.some((r) => r.open);
}

let waitsNow: () => Partial<WallTourWaits> = () => ({});
/** App says how to read what the page is doing (at its start). Returns how to take it back. */
export function wallTourWaits(read: () => Partial<WallTourWaits>): () => void {
  waitsNow = read;
  return () => {
    if (waitsNow === read) waitsNow = () => ({});
  };
}

/** A plain opening: the switch, Ctrl+Shift+W, the board menu's Wall, or a board opening on its
 * Wall side as the place changes. */
export const plainReach = (how: WallReach): boolean => how === "turn" || how === "opened";

/** Someone used the Wall before the tour came: a wall item of theirs made before the first start
 * of a Dobo with the tour (`wall_tour_since`). Unnoted (the note couldn't be written): any wall
 * item at all, the safe side (a toast, never a tour started over someone's own wall). */
export function usedWallBefore(settings: Readonly<Record<string, unknown>>, items: readonly Pick<WallItem, "created_at">[] = wall.items): boolean {
  const since = settings[WALL_TOUR_SINCE];
  if (typeof since !== "number" || !Number.isFinite(since)) return items.length > 0;
  return items.some((r) => r.created_at < since);
}

/** As Dobo starts, and as a restored backup brings notes without it: notes the first start with the tour (once; nothing once the tour is seen or
 * offered, when it no longer matters). Before any wall can be opened, so every wall item made
 * from here on is made with the tour there. */
export function noteWallTourSince(now = Date.now()): void {
  const s = store.settings;
  if (s[WALL_TOUR_SINCE] != null || wallTourSeen(s) || wallTourOffered(s)) return;
  void store.setSetting(WALL_TOUR_SINCE, now).catch(() => {});
}

/** What an opening does about the tour:
 * - `start`: it starts by itself (someone new to the Wall, a plain opening, nothing in the way);
 * - `toast`: the 1.5.0 users' toast shows;
 * - `wait`: not now, at the next plain opening perhaps;
 * - `never`: seen, or offered once already. */
export type WallTourStep = "start" | "toast" | "wait" | "never";

export function wallTourStep(p: { how: WallReach; seen: boolean; offered: boolean; before: boolean; open: boolean }, w: Partial<WallTourWaits>): WallTourStep {
  if (p.seen || p.offered) return "never";
  if (p.open || !plainReach(p.how)) return "wait";
  if (w.setup || w.quickTour || w.whatsNew || w.over || w.busy || w.hidden || w.covered || w.ringing || w.showing) return "wait";
  if (p.before) return w.asking ? "wait" : "toast";
  return w.short ? "wait" : "start";
}

/** The Wall showing has too short a stage for a station (none to read: not known to be). */
function tooShort(): boolean {
  const h = wallUi.hands?.stage()?.height;
  return h != null && h < MIN_STAGE;
}

/** This opening's step, as things are now. */
function stepNow(ctx: WallTourCtx, settings: Readonly<Record<string, unknown>> = store.settings): WallTourStep {
  return wallTourStep({ how: ctx.how, seen: wallTourSeen(settings), offered: wallTourOffered(settings), before: usedWallBefore(settings), open: wallTour.open }, { ...waitsNow(), covered: wallTourCovered(), ringing: store.ringing.length > 0, showing: showingNote(), short: tooShort() });
}

/** The keys that only hold others (a turn's Ctrl+Shift let go after it): not a hand at work. */
const HOLDERS = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock"]);

/** Waits `ms` of quiet: `done(true)` then, or `done(false)` at once if a hand moves meanwhile (a
 * press, a drag held, the wheel, a key: a gesture or typing under way). Returns how to call it off
 * (`done` is never called then). */
export function quiet(ms: number, done: (calm: boolean) => void): () => void {
  let over = false;
  const opts = { capture: true, passive: true } as const;
  const busy = (e: Event) => {
    const h = e as Partial<KeyboardEvent & PointerEvent>;
    if (e.type === "keydown" && (h.repeat || HOLDERS.has(h.key ?? ""))) return;
    if (e.type === "pointermove" && !h.buttons) return;
    end(false);
  };
  const kinds = ["pointerdown", "pointermove", "wheel", "keydown"] as const;
  const stop = () => {
    over = true;
    clearTimeout(timer);
    for (const k of kinds) window.removeEventListener(k, busy, opts);
  };
  const end = (calm: boolean) => {
    if (over) return;
    stop();
    done(calm);
  };
  for (const k of kinds) window.addEventListener(k, busy, opts);
  const timer = setTimeout(() => end(true), ms);
  return () => {
    if (!over) stop();
  };
}

/** An opening's quiet still under way (a newer opening calls it off). */
let pending: (() => void) | null = null;

/** At the end of a Wall's opening glide (or a place change onto a Wall): starts the tour
 * (`wallTour.start("first")`) if this is its moment, else offers it once to a 1.5.0 Wall user
 * (`shouldToast`), else waits for a later opening. Returns nothing; never throws. */
export function maybeStart(ctx: WallTourCtx): void {
  try {
    pending?.();
    pending = null;
    const step = stepNow(ctx);
    if (step !== "start" && step !== "toast") return;
    pending = quiet(QUIET_MS, (calm) => {
      pending = null;
      try {
        if (!calm || !ctx.current() || wallUi.gliding) return;
        const now = stepNow(ctx);
        if (now === "start") wallTour.start("first", ctx.board);
        else if (now === "toast") offerWallTour();
      } catch {
        // (Never in the way of the Wall.)
      }
    });
  } catch {
    // (Never in the way of the Wall.)
  }
}

/** Whether this opening shows the 1.5.0 users' toast ("New: a one-minute tour of the wall.",
 * "Take the tour" · "Not now"): never once offered or seen, a plain opening, nothing in the way
 * (another ask showing included), and someone who used the Wall before the tour came
 * (`usedWallBefore`). `settings`: the store's. */
export function shouldToast(ctx: WallTourCtx, settings: Readonly<Record<string, unknown>>): boolean {
  return stepNow(ctx, settings) === "toast";
}

/** The 1.5.0 users' toast, once (noted as it shows: never again, taken or not). */
export function offerWallTour(): void {
  markWallTour(WALL_TOUR_OFFERED);
  store.showToast(() => t("New: a one-minute tour of the wall."), { label: () => t("Take the tour"), run: () => askWallTour("toast") }, 15_000, { label: () => t("Not now"), run: () => {} });
}

/** Asks the app to start the Wall's own tour (it closes what is open, turns the board over, or
 * opens the space's main board's Wall on All or a folder, then starts it): the "?" menu on a
 * Wall, Settings (The Wall, Help), the 1.5.0 users' toast. */
export const askWallTour = (how: Exclude<WallTourHow, "first">) => window.dispatchEvent(new CustomEvent("dobo-wall-tour", { detail: how }));

// ---- Taken from All or a folder: which board's Wall (owner's call, fix round L6) ----

/** The boards shown lately this session (their keys, the latest first). */
const lately: string[] = [];
/** A board shown (App, as its place comes in, on either side). */
export function noteBoardShown(key: string): void {
  const i = lately.indexOf(key);
  if (i >= 0) lately.splice(i, 1);
  lately.unshift(key);
  if (lately.length > 32) lately.length = 32;
}

/** The board whose Wall the tour is taken on from All or a folder, where there is none showing:
 * the most recently shown board whose Wall already exists (it has things on it, or a view kept),
 * this session's first, else the one whose wall was last added to; in `space` when given (a
 * folder's, or the space showing). Null: none has one yet (the space's main board then: its
 * first opening is the person's own ask). */
export function tourBoard(
  space: Space | null,
  o: { lately?: readonly string[]; items?: readonly Pick<WallItem, "board" | "created_at">[]; exists?: (key: string) => boolean; spaceOf?: (key: string) => Space | null } = {},
): string | null {
  const items = o.items ?? wall.items;
  const spaceOf = o.spaceOf ?? ((k: string) => wall.spaceOf(k));
  const exists = o.exists ?? ((k: string) => wall.itemsOf(k).length > 0 || wall.camera(k) != null);
  const fits = (k: string) => {
    const sp = spaceOf(k);
    return !!sp && (!space || sp === space) && exists(k);
  };
  for (const k of o.lately ?? lately) if (fits(k)) return k;
  const byNew = [...items].sort((a, b) => b.created_at - a.created_at);
  for (const r of byNew) if (fits(r.board)) return r.board;
  return null;
}
