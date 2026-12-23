// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its state: open or not, the station showing, which way it last went, how
// it was started, and the layer it lays on the wall (its stations, its route, the samples it
// brings for kinds the wall lacks, the ghost's ink). That layer lives only in memory, as the quick
// tour's sample does (tour.svelte.ts): never a `wall_write`, never in Undo, a backup or a sync, and
// gone however the tour closes (Done, Skip, ×, Esc, Ctrl+Shift+W, a view opening, a reminder
// taking the window, the panel hiding). The camera's moves are never saved to the board's view;
// closing glides back to the exact view you had (WallTour.svelte, through WallView's camera).
//
// The run's own housekeeping is here too, so every way out does the same: the camera found as it
// started (a save still pending written first), put back as it closes (`homeWay`); the selection
// the picture step changed, given back; the samples, gone. WallTour.svelte draws it all.
// Nothing here runs at import or at mount.
import { wallSteps, homeWay, type CloseWhy, type Sample, type SampleKind, type WallStepId, type WallThings } from "./wallTourPlan";
import { WALL_TOUR_SEEN, markWallTour } from "./wallTourSettings";
import { store } from "./store.svelte";
import type { Camera } from "./wallGeo";

/** WallView's camera, as the tour drives it (WallTour.svelte's `camera`). Its moves are never
 * saved to the board's view: the tour notes the camera it found and glides back to it. */
export interface WallTourCamera {
  /** The camera now (reactive: read in a template or an effect, it follows). */
  get(): Camera;
  /** The stage's size (px). */
  size(): { w: number; h: number };
  /** The px taken at the stage's bottom (the dock and what sits by it): framing keeps above. */
  bottom(): number;
  /** Eases the camera to `to` over `ms` (the Wall's own ease; reduced motion: at once). */
  ease(to: Camera, ms?: number): Promise<void>;
  /** Eases it home to `to` as the tour closes: anything that stops that glide on the way (a
   * gesture, a zoom button, the tour starting again) puts it at `to` first, so it never stops
   * half-way between the tour's view and yours. */
  home(to: Camera, ms?: number): Promise<void>;
  /** A glide home still under way ends where it was going, at once. */
  land(): void;
  /** Puts the camera at `to` at once. */
  set(to: Camera): void;
  /** A view moved just before (saved 400 ms after it rests) is saved now, so the tour's own moves
   * never are: WallView saves none while the tour shows. */
  flush(): void;
}

/** What the tour reads of the Wall showing, and the one thing it changes there (WallView's
 * `tourWall`). */
export interface WallTourWall {
  /** Its notes, pictures, Then threads, words and zones (world px). */
  things(): WallThings;
  /** Only this picture selected (its bar shows, with the select tool in hand); returns how to put
   * back the selection as it was. The tool in hand is never touched. */
  select(id: string): () => void;
}

/** How the tour was started: by itself at a wall's first plain opening (wallTourStart.ts
 * `maybeStart`), from the "?" menu on a Wall, from Settings (The Wall, or Help), or from the
 * 1.5.0 users' toast ("Take the tour"). */
export type WallTourHow = "first" | "menu" | "settings" | "toast";

/** One thing the tour lays on the wall, in memory: a sample (wallTourPlan `Sample`, its id
 * "tour:…", never a row's: nothing of it is ever written), and the kind of station it serves. */
export interface WallTourThing extends Sample {
  for: SampleKind;
}

/** What the tour lays on the wall now (empty until it starts, and again once it closes). */
export interface WallTourLayer {
  samples: readonly WallTourThing[];
}

const EMPTY: WallTourLayer = { samples: [] };

class WallTour {
  open = $state(false);
  /** The run drawn on a Wall (its number; 0: none). Read by WallView's guards: the Wall is the
   * tour's only while one is drawn (an open run still waiting for its Wall leaves it yours). */
  private drawn = $state(0);
  private runs = 0;
  /** The board whose Wall it was started on (null: the one showing when it attaches). */
  board: string | null = null;
  /** The furthest station reached in this run (a close the person didn't make, before they went
   * past the first, doesn't count as seen: `close`). */
  private furthest = 0;
  /** This run's stations (wallTourPlan `wallSteps`: the page's station once pages exist). */
  steps = $state.raw<readonly WallStepId[]>(wallSteps(false));
  /** The station showing (index in `steps`). */
  i = $state(0);
  /** The way the last move went: 1 forward (a thread draws), -1 back (it undraws). */
  dir = $state<1 | -1>(1);
  /** How this run was started (null: closed). */
  how = $state<WallTourHow | null>(null);
  /** What it lays on the wall, in memory. (`$state.raw`: replaced, never changed in place.) */
  layer = $state.raw<WallTourLayer>(EMPTY);
  /** What runs the moment the tour closes (not once its fade-out has ended). */
  private leaving = new Set<() => void>();
  /** The Wall drawing this run: its camera and its things (WallTour.svelte `attach`). */
  private cam: WallTourCamera | null = null;
  private wall: WallTourWall | null = null;
  /** The view you had as it started (put back as it closes). */
  home: Camera | null = null;
  /** How to give back the selection the picture step changed (null: it changed none). */
  private unselect: (() => void) | null = null;

  get step(): WallStepId {
    return this.steps[this.i];
  }
  get last(): boolean {
    return this.i === this.steps.length - 1;
  }

  /** Opens it on its first station, on `board`'s Wall (nothing if it is open already). The caller
   * has checked it may (wallTourStart.ts for the first opening; the ways in for a replay). */
  start(how: WallTourHow, board: string | null = null) {
    if (this.open) return;
    this.steps = wallSteps(store.begun);
    this.i = 0;
    this.dir = 1;
    this.how = how;
    this.board = board;
    this.furthest = 0;
    this.open = true;
  }
  /** To the station next to this one, either way (the thread draws forward, or undraws back).
   * One station at a time: a move is one leg of the route. */
  go(i: number) {
    if (!this.open || i < 0 || i >= this.steps.length || Math.abs(i - this.i) !== 1) return;
    this.dir = i > this.i ? 1 : -1;
    this.i = i;
    if (this.cam) this.furthest = Math.max(this.furthest, i);
  }
  /** The next station; on the last (Done), closes. */
  next() {
    if (this.last) this.close();
    else this.go(this.i + 1);
  }
  /** Back a station; from the first one, out of the tour (its Back reads Skip there). */
  back() {
    if (this.i === 0) this.close();
    else this.go(this.i - 1);
  }
  /** Runs `fn` as soon as the tour closes; returns how to take it back. */
  onClose(fn: () => void): () => void {
    this.leaving.add(fn);
    return () => this.leaving.delete(fn);
  }
  /** Closes it, however (Done, Skip, ×, Esc: "done"; the Wall going, something over it, the
   * board turned by its key: see `CloseWhy`): the selection the picture step changed is given back,
   * the camera goes home (`homeWay`), what waited for that runs, the layer goes. It counts as seen
   * (it never starts by itself again) once it has shown (`seenBy`). */
  close(why: CloseWhy = "done") {
    if (!this.open) return;
    const counts = seenBy(why, this.attached, this.furthest);
    this.open = false;
    this.how = null;
    this.board = null;
    this.letGo();
    const cam = this.cam;
    const home = this.home;
    this.cam = this.wall = null;
    this.home = null;
    this.drawn = 0;
    if (cam && home) {
      const way = homeWay(why);
      if (way === "glide") void cam.home(home, 500);
      else if (way === "cut") cam.set(home);
    }
    const now = [...this.leaving];
    this.leaving.clear();
    for (const fn of now) fn();
    if (this.layer !== EMPTY) this.layer = EMPTY;
    if (counts) markWallTour(WALL_TOUR_SEEN);
  }

  // ---- The run, on the Wall drawing it ----

  /** The Wall showing takes this run (once, as it starts drawing it): a camera save still pending
   * is written now, and the view it shows is the one the tour goes home to. */
  attach(cam: WallTourCamera, wall: WallTourWall) {
    if (!this.open || this.cam) return;
    // (A glide home from a run just closed ends where it was going: that is the view you had.)
    cam.land();
    cam.flush();
    this.cam = cam;
    this.wall = wall;
    this.home = { ...cam.get() };
    this.drawn = ++this.runs;
  }
  /** It is drawn on a Wall (attached; reactive: WallView's guards and the layer's effects read it). */
  get attached(): boolean {
    return this.drawn !== 0;
  }
  /** The run drawn now (its number; 0: none): an effect of an older run's acts for it only. */
  get run(): number {
    return this.drawn;
  }
  /** The samples it brings (laid out once, as it starts: in memory only). */
  lay(samples: readonly Sample[]) {
    if (!this.open) return;
    const kindOf = (s: Sample): SampleKind => (s.kind === "picture" ? "picture" : s.step === 5 ? "thread" : "note");
    this.layer = { samples: samples.map((s) => ({ ...s, for: kindOf(s) })) };
  }
  /** The picture step: only this picture selected (its bar shows); the selection you had is kept
   * to be given back (once, however many times it is asked). */
  hold(id: string) {
    if (!this.open || !this.wall || this.unselect) return;
    this.unselect = this.wall.select(id);
  }
  /** The selection you had, given back (the picture step left, or the tour closing). */
  letGo() {
    const u = this.unselect;
    this.unselect = null;
    u?.();
  }
}

/** Whether a close counts as seen (the tour never starts by itself again): never for a run that
 * never showed (it waited for its Wall and was closed first); always for a close the person made
 * (Done, Skip, ×, Esc: "done"; Ctrl+Shift+W: "turn"); for one they didn't (something over it, the
 * Wall going: "covered", "gone"), only once they had gone past the first station: a reminder or a
 * view opened by reflex a second after it started leaves it for the next plain opening (owner's
 * call, fix round L5). */
export function seenBy(why: CloseWhy, shown: boolean, furthest: number): boolean {
  if (!shown) return false;
  return why === "done" || why === "turn" || furthest >= 1;
}

export const wallTour = new WallTour();
