// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What is moving inside a part of the page (a note on the board, the hours while a line is
// carried), known from the moves' own start events, so it never has to ask the page.
// `document.getAnimations()` (or an element's, with its subtree) first brings the styles of the
// whole page (or the subtree) up to date: on a big board, 30–130 ms each time it was asked, on
// every size change of a note and every frame of a carry. App audit speed M2 / M3.
//
// Each element that starts a Svelte transition (`introstart` / `outrostart`: they don't bubble,
// so they are caught on their way down), a CSS transition or a CSS animation is kept; asked, only
// those elements are asked for their own animations, and the ones done are let go.

/** The start events of a move, and their ends. */
const STARTS = ["introstart", "outrostart", "transitionrun", "animationstart"] as const;
const ENDS = ["introend", "outroend"] as const;

export interface Moving {
  /** The running animations with an end, of the elements seen starting to move (still on the
   * page). */
  running(): Animation[];
  /** Is anything still moving? */
  any(): boolean;
  /** Stops watching. */
  stop(): void;
}

/** A note easing its height: its moves running, the width it has, and whether it is skipped (far
 * below the view) meanwhile. */
export interface Ease {
  anims: ReadonlySet<unknown>;
  w: number;
  far: boolean;
}

/** Is this still the easing whose end is already known? Its very moves, at the same width, drawn
 * or skipped as it was: another width, or drawn again, ends at another height. */
export function sameEase(was: Ease | undefined, now: Ease): boolean {
  return !!was && was.w === now.w && was.far === now.far && was.anims.size === now.anims.size && [...now.anims].every((a) => was.anims.has(a));
}

/** Watches `root` for elements starting to move in it. */
export function watchMoving(root: Element): Moving {
  const els = new Set<Element>();
  const on = (e: Event) => {
    if (e.target instanceof Element) els.add(e.target);
  };
  // (A Svelte transition is one move of its element: its end lets it go. A CSS one's end may be
  // one property of several: those are let go when asked, once they have none left.)
  const off = (e: Event) => {
    if (e.target instanceof Element) els.delete(e.target);
  };
  for (const k of STARTS) root.addEventListener(k, on, true);
  for (const k of ENDS) root.addEventListener(k, off, true);
  const running = () => {
    const out: Animation[] = [];
    for (const el of els) {
      const mine = el.isConnected ? live(el) : [];
      if (!mine.length) els.delete(el);
      else out.push(...mine);
    }
    return out;
  };
  return {
    running,
    any: () => running().length > 0,
    stop: () => {
      for (const k of STARTS) root.removeEventListener(k, on, true);
      for (const k of ENDS) root.removeEventListener(k, off, true);
      els.clear();
    },
  };
}

/** An element's own running animations that have an end (not one that loops for ever). */
function live(el: Element): Animation[] {
  return el.getAnimations().filter((a) => {
    if (a.playState !== "running") return false;
    const end = a.effect?.getComputedTiming().endTime;
    return typeof end === "number" && Number.isFinite(end);
  });
}
