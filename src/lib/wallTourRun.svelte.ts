// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, one Wall's run of it (WallTour.svelte draws it): whether this Wall takes
// the run now, waits, or closes it (`beginStep`); the run it draws (its number, the station it is
// at), its moves' timers and its way out's own timer, kept apart so a move settling never cancels
// the way out (audit H1); a run asked again while the last one is still on its way out starts
// clean, the old one's leftovers gone at once. No page here: tested as it runs.
import type { WallTourCamera, WallTourWall } from "./wallTour.svelte";

/** What the run needs of the tour's state (wallTour.svelte.ts `wallTour`). */
export interface TourState {
  readonly open: boolean;
  readonly attached: boolean;
  readonly run: number;
  readonly board: string | null;
  attach(cam: WallTourCamera, wall: WallTourWall): void;
  close(why: "covered"): void;
}

/** What a Wall does about an open tour, as things are now: "begin" (it takes the run), "close"
 * (asked while something covers the Wall: it never waits open over a Wall it would freeze, and
 * closes unseen, audit M1), or "wait" (not this Wall, not shown yet, gliding, or drawn already). */
export function beginStep(p: { open: boolean; attached: boolean; on: boolean; stage: boolean; gliding: boolean; board: string; asked: string | null; covered: boolean }): "begin" | "close" | "wait" {
  if (!p.open || p.attached || !p.on || !p.stage || p.gliding) return "wait";
  if (p.asked && p.asked !== p.board) return "wait";
  return p.covered ? "close" : "begin";
}

export class TourRun {
  /** The layer is drawn (a run under way here, or its way out). */
  live = $state(false);
  /** This Wall draws a run (the one under way, or one on its way out: `going`). */
  mine = $state(false);
  /** On its way out. */
  going = $state(false);
  /** The run drawn here (the tour's run number as this Wall took it; 0: none). */
  run = $state(0);
  /** The station the run is at (settled, or on its way there; -1: none yet). */
  at = $state(-1);
  private moves: ReturnType<typeof setTimeout>[] = [];
  private leaving: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private tour: TourState,
    /** What the Wall clears as a run ends (its stations, chips, route…). */
    private reset: () => void = () => {},
  ) {}

  /** A step of a move, `ms` from now (at once at 0). */
  later(ms: number, fn: () => void) {
    if (ms <= 0) fn();
    else this.moves.push(setTimeout(fn, ms));
  }
  /** A move under way (its timers not all run). */
  get moving(): boolean {
    return this.moves.length > 0;
  }
  /** The move's timers called off (never the way out's). */
  clearMoves() {
    this.moves.forEach(clearTimeout);
    this.moves = [];
  }
  /** Its way out still under way (its end not reached). */
  get leavingNow(): boolean {
    return this.leaving !== undefined;
  }

  /** This Wall takes the run (`attach`: the tour notes its camera and things). A run still on its
   * way out here ends at once first. Whether it took it. */
  begin(cam: WallTourCamera, wall: WallTourWall): boolean {
    if (this.tour.attached) return false;
    if (this.leaving !== undefined || this.going) this.finish();
    this.clearMoves();
    this.tour.attach(cam, wall);
    if (!this.tour.attached) return false;
    this.run = this.tour.run;
    this.at = -1;
    this.going = false;
    this.mine = true;
    this.live = true;
    return true;
  }
  /** It is this Wall's run, under way (not on its way out, not an older run). */
  owns(): boolean {
    return this.mine && !this.going && !!this.run && this.tour.open && this.tour.run === this.run;
  }
  /** The tour closed: its way out plays over `ms`, then nothing of it is left. */
  leave(ms: number) {
    this.clearMoves();
    this.going = true;
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => this.finish(), ms);
  }
  /** The way out over (or cut short): nothing of the run is left. */
  finish() {
    clearTimeout(this.leaving);
    this.leaving = undefined;
    this.clearMoves();
    this.live = this.mine = this.going = false;
    this.run = 0;
    this.at = -1;
    this.reset();
  }
  /** Taken off the page: every timer called off. */
  stop() {
    clearTimeout(this.leaving);
    this.leaving = undefined;
    this.clearMoves();
  }
}

/** Where a glide that must end where it was going is put when it is stopped on its way (WallView's
 * glide home after the tour, audit M6): `aim` as it starts, `take` as anything stops it (a gesture,
 * a zoom button, another glide), `done` once it has arrived. */
export class Landing {
  private to: { x: number; y: number; zoom: number } | null = null;
  aim(to: { x: number; y: number; zoom: number }) {
    this.to = to;
  }
  /** The place to put it first (null: nothing to land), and no longer aimed. */
  take(): { x: number; y: number; zoom: number } | null {
    const t = this.to;
    this.to = null;
    return t;
  }
  done(to: { x: number; y: number; zoom: number }) {
    if (this.to === to) this.to = null;
  }
  /** Where it is going, read without taking it (null: nothing to land). */
  get target(): { x: number; y: number; zoom: number } | null {
    return this.to;
  }
  get aimed(): boolean {
    return this.to !== null;
  }
}
