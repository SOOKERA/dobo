// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The short tours one player draws (pageTours.ts: writing, the page beside, details), each its state:
// open or not, the station showing, which way it last went, how it was started and where (a note's
// page, or the board whose page is beside it), and an ask waiting for its place (the "?" menu,
// Settings › Help). Their samples are drawn by the tour itself, on the screen only: nothing here or
// there ever writes a page, a setting but its own, or a step for Undo. Closing, however, counts as
// seen once it has shown (`seenBy`). Nothing here runs at import.
import { PAGE_TOURS, type PageTourDef, type PageTourId } from "./pageTours";
import { seenBy, type CloseWhy, type WritingStation } from "./writingTourPlan";
import type { WritingTourHow } from "./writingTourStart";

/** An ask for the tour, waiting for its page to have slid in (and for what covered it to go). */
export interface WritingTourAsk {
  how: Exclude<WritingTourHow, "first">;
  note: number;
  /** When it was asked (ms): an ask not taken within `ASK_MS` is dropped. */
  at: number;
}
/** How long an ask waits for its page (ms). */
export const ASK_MS = 4000;

/** Notes that it was seen (`writing_tour_seen`, lent by writingTourStart.ts so this file stays
 * free of the store). */
type Mark = () => unknown;

class PageTourRun {
  readonly def: PageTourDef;
  constructor(id: PageTourId) {
    this.def = PAGE_TOURS[id];
  }
  open = $state(false);
  /** The station showing (index in its stations). */
  i = $state(0);
  /** The way the last move went: 1 forward, -1 back. */
  dir = $state<1 | -1>(1);
  /** How this run was started (null: closed). */
  how = $state<WritingTourHow | null>(null);
  /** The note whose page it shows on; for the page beside, the board (null: closed). */
  note = $state<number | null>(null);
  /** An ask waiting for its page (the page view takes it once it has slid in). */
  asked = $state<WritingTourAsk | null>(null);
  /** It has drawn its first station on the page (a run closed before that was never seen). */
  shown = $state(false);
  /** The furthest station reached in this run. */
  private furthest = 0;
  private leaving = new Set<(why: CloseWhy) => void>();
  private mark: Mark | null = null;

  /** The station showing, by its name (the tour of writing's: a `WritingStation`). */
  get station(): WritingStation {
    return this.def.stations[this.i] as WritingStation;
  }
  get last(): boolean {
    return this.i === this.def.stations.length - 1;
  }
  get n(): number {
    return this.def.stations.length;
  }

  /** How it notes that it was seen. */
  marking(mark: Mark) {
    this.mark = mark;
  }

  /** Asked for (the "?" menu, Settings › Help): it starts on `note`'s page once that page has
   * slid in and nothing covers it (`take`). */
  ask(how: WritingTourAsk["how"], note: number, now = Date.now()) {
    if (this.open) return;
    this.asked = { how, note, at: now };
  }
  /** The page of `note` takes the ask waiting for it, if one is (and still fresh): it starts. */
  take(note: number, now = Date.now()): boolean {
    const a = this.asked;
    if (!a || a.note !== note) return false;
    this.asked = null;
    if (now - a.at > ASK_MS || this.open) return false;
    this.start(a.how, note);
    return true;
  }

  /** Opens it on its first station, on `note`'s page (nothing if it is open already). */
  start(how: WritingTourHow, note: number) {
    if (this.open) return;
    this.i = 0;
    this.dir = 1;
    this.how = how;
    this.note = note;
    this.furthest = 0;
    this.shown = false;
    this.open = true;
  }
  /** The page drew its first station. */
  showing() {
    if (this.open) this.shown = true;
  }
  /** To the station next to this one, either way. */
  go(i: number) {
    if (!this.open || i < 0 || i >= this.n || Math.abs(i - this.i) !== 1) return;
    this.dir = i > this.i ? 1 : -1;
    this.i = i;
    if (this.shown) this.furthest = Math.max(this.furthest, i);
  }
  /** The next station; on the last (Done), closes. */
  next() {
    if (this.last) this.close();
    else this.go(this.i + 1);
  }
  /** Back a station; from the first, out of the tour (its Back reads Skip there). */
  back() {
    if (this.i === 0) this.close();
    else this.go(this.i - 1);
  }
  /** Runs `fn` the moment the tour closes (with why); returns how to take it back. */
  onClose(fn: (why: CloseWhy) => void): () => void {
    this.leaving.add(fn);
    return () => this.leaving.delete(fn);
  }
  /** Closes it, however: what waited for that runs (the page's scroll and keyboard given back),
   * and it counts as seen once it has shown (`seenBy`). */
  close(why: CloseWhy = "done") {
    if (!this.open) return;
    const counts = seenBy(why, this.shown, this.furthest);
    this.open = false;
    this.how = null;
    this.note = null;
    this.shown = false;
    const now = [...this.leaving];
    this.leaving.clear();
    for (const fn of now) fn(why);
    if (counts) this.seen();
  }
  /** Noted once: it never starts by itself again. */
  private seen() {
    try {
      void Promise.resolve(this.mark?.()).catch(() => {});
    } catch {
      // (A setting that couldn't be written: it may start once more, never a reason to fail.)
    }
  }
}

export type { PageTourRun };
export const writingTour = new PageTourRun("writing");
/** The page beside's: `note` is the board. */
export const besideTour = new PageTourRun("beside");
/** A card's page beside its board: `note` is the card. */
export const cardTour = new PageTourRun("card");
export const kindsTour = new PageTourRun("kinds");
export const PAGE_TOUR_RUNS = [writingTour, besideTour, cardTour, kindsTour] as const;
