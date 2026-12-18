// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Settings tour's state: open or not, the step showing, which way it went,
// how it started. The shell attaches its handle (`attach`) so the tour can move Settings: open a
// page, type in the search, and put everything back as it was when it closes.
//
// It starts by itself once, at the first plain opening of Settings (`maybeStartSettingsTour`, from
// the shell, a moment after the opening motion: settingsTourPlan.ts `mayStart`), and again from
// Help › Tour of Settings (`askSettingsTour`). It counts as seen (`settings_tour_seen`, kept across a
// restore: backup.rs SHOWN_ONCE) on Done, Skip, × or Esc, or once past the first step; Settings
// closing on the first step brings it back at the next plain opening. SettingsTour.svelte draws it.
// Nothing here runs at import.
import { store } from "./store.svelte";
import { tour } from "./tour.svelte";
import { wallTour } from "./wallTour.svelte";
import { STEPS, SETTINGS_TOUR_SEEN, mayStart, seenBy, type SettingsStepId, type SettingsTourWhy, type StartCtx } from "./settingsTourPlan";
import type { Layout, PageKey, PartKey, Place } from "./settingsNav";

/** What the shell gives the tour (Settings.svelte attaches it while open, detaches on close). */
export interface SettingsTourHandle {
  /** Where Settings is now, and in which layout. */
  here: () => Place;
  /** On All keys and gestures: the page it was reached from (Keyboard or Help), its Back. */
  under?: () => PageKey | null;
  layout: () => Layout;
  /** Goes to a place, as a click would (animated; `part` scrolls to it). */
  go: (place: Place, opts?: { part?: PartKey; from?: PageKey }) => void;
  /** The search's text (the tour types its sample a letter at a time, and erases it). */
  query: () => string;
  setQuery: (q: string) => void;
  /** The sheet, to measure targets in. */
  sheet: () => HTMLElement | undefined;
  /** Makes the pages not made yet, one a frame (the search's first letter then makes none). */
  ahead: () => Promise<void>;
  /** Back to where the tour began, with the person's search, focus in the search field. */
  restore: (to: { place: Place; q: string; under?: PageKey | null }) => void;
}

/** How it started: by itself at the first plain opening, or from Help › Tour of Settings. */
export type SettingsTourHow = "first" | "help";

class SettingsTour {
  open = $state(false);
  /** The step showing (index in settingsTourPlan's STEPS). */
  i = $state(0);
  /** The way the last move went: 1 forward, -1 back. */
  dir = $state<1 | -1>(1);
  how = $state<SettingsTourHow>("first");
  handle: SettingsTourHandle | null = null;
  /** The furthest step reached in this run (Settings closing before the second doesn't count). */
  private furthest = 0;
  /** Where Settings was, and what was searched, as it began: put back as it closes. */
  private from: { place: Place; q: string; under?: PageKey | null } | null = null;
  /** What runs the moment it closes (before Settings is put back). */
  private leaving = new Set<() => void>();

  get step(): SettingsStepId {
    return STEPS[this.i];
  }
  get last(): boolean {
    return this.i === STEPS.length - 1;
  }

  /** The shell, while Settings is open; returns the detach (Settings closing under the tour
   * closes it: "gone"). */
  attach(h: SettingsTourHandle): () => void {
    this.handle = h;
    return () => {
      if (this.handle !== h) return;
      this.close("gone");
      this.handle = null;
    };
  }

  /** Opens it on its first step, where Settings is (nothing without Settings, or when open). The
   * search is emptied meanwhile (put back as it closes); SettingsTour.svelte takes Settings to
   * each step's place. */
  start(how: SettingsTourHow) {
    const h = this.handle;
    if (this.open || !h) return;
    this.from = { place: h.here(), q: h.query(), under: h.under?.() ?? null };
    this.i = 0;
    this.dir = 1;
    this.how = how;
    this.furthest = 0;
    if (h.query()) h.setQuery("");
    this.open = true;
  }
  /** To the step next to this one, either way. */
  go(i: number) {
    if (!this.open || i < 0 || i >= STEPS.length || Math.abs(i - this.i) !== 1) return;
    this.dir = i > this.i ? 1 : -1;
    this.i = i;
    this.furthest = Math.max(this.furthest, i);
  }
  /** The next step; on the last (Done), closes. */
  next() {
    if (this.last) this.close("done");
    else this.go(this.i + 1);
  }
  /** Back a step; from the first one, out of the tour (its Back reads Skip there). */
  back() {
    if (this.i === 0) this.close("skip");
    else this.go(this.i - 1);
  }
  /** Runs `fn` as soon as the tour closes; returns how to take it back. */
  onClose(fn: () => void): () => void {
    this.leaving.add(fn);
    return () => this.leaving.delete(fn);
  }
  /** Closes it, however: what it was doing stops, Settings goes back to where it began (the move
   * animated, the search as it was, the keyboard in the search field), unless Settings itself is
   * closing. Noted as seen by `seenBy`. */
  close(why: SettingsTourWhy = "gone") {
    if (!this.open) return;
    const counts = seenBy(why, this.furthest);
    this.open = false;
    const now = [...this.leaving];
    this.leaving.clear();
    for (const fn of now) fn();
    const from = this.from;
    this.from = null;
    if (why !== "gone" && from) this.handle?.restore(from);
    if (counts && !store.settings[SETTINGS_TOUR_SEEN]) void store.setSetting(SETTINGS_TOUR_SEEN, Date.now());
  }
}
export const settingsTour = new SettingsTour();

/** Seen once (closed by the person, or past its first step): it never starts by itself again. */
export function settingsTourSeen(s: Readonly<Record<string, unknown>> = store.settings): boolean {
  return !!s[SETTINGS_TOUR_SEEN];
}

/** At a plain opening of Settings, a moment after its motion (the shell): starts it if it may
 * (settingsTourPlan.ts `mayStart`; another tour showing covers Settings too). Otherwise it waits for
 * the next plain opening. */
export function maybeStartSettingsTour(c: Omit<StartCtx, "seen">): boolean {
  const ctx: StartCtx = { ...c, seen: settingsTourSeen(), covered: c.covered || tour.open || wallTour.open };
  if (settingsTour.open || !store.loaded || !mayStart(ctx)) return false;
  settingsTour.start("first");
  return settingsTour.open;
}

/** Help › Tour of Settings › Take the tour: starts in place (A goes back to its list first, B to
 * General). */
export function askSettingsTour(): void {
  settingsTour.start("help");
}
