// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A part far out of sight (a Calendar line, a day of the Week's list) is neither laid out nor
// painted until it nears (`content-visibility: auto`), but only once it has been drawn: its height
// is then the one it was last drawn at (`contain-intrinsic-size: auto`, which the browser records
// at every frame it is drawn, skipped or not). Skipped from the start, a part never drawn counted
// at a guess, and as it came in sight, scrolling up, it took its real height: the view jumped,
// and on a wide board every day card under it was placed again. (Breakage fix round, calendar M1:
// the skip of smooth round G5, S17, kept, its guesses gone.)
// Each part is marked `data-drawn` the first time it is laid out at a size (a ResizeObserver: a
// part in a layout waiting out of sight, under `content-visibility: hidden`, is never laid out,
// so it waits); the stylesheet skips only the parts marked.
// And only around a big change (a layout switch, the Calendar's opening: CalendarView's `far`),
// and while it is closed: open and at rest every part is drawn, so screen readers and
// find-in-page reach all of it (the owner's call). Once calm, those skipped are drawn again a few
// at a time in idle moments (`drawBack`).
// (Pre-release fix round, calendar M1: each idle moment draws again only what fits in the time it
// has left, never a count: 94 Late lines in one were a 0.4–0.7 s freeze at a slow CPU, about 2 s
// after each opening and each switch. And a part skipping its own content says it is visible
// itself: its first child says it is not, `inSight`.)
import { calmMoment } from "./calm";

/** The mark of a part drawn once. */
export const DRAWN = "data-drawn";
/** The mark of a part drawn again after a big change, while the others still wait (`drawBack`). */
export const KEPT = "data-kept";
/** Parts drawn again in one idle moment when the browser gives no idle time to go by. */
export const DRAW_PIECE = 4;
/** What an idle moment keeps aside (ms): the next part is drawn again only while more than this,
 * past what the last one took, is left. */
export const DRAW_ROOM = 4;
/** Never longer than this in one idle moment (ms), whatever the browser says is left: under a
 * long task's 50 ms, with the frame's paint still to come. */
export const DRAW_BUDGET = 36;

let ro: ResizeObserver | null = null;
function observer(): ResizeObserver {
  return (ro ??= new ResizeObserver((seen) => {
    for (const e of seen) {
      const r = e.contentRect;
      if (!r.width && !r.height) continue;
      e.target.setAttribute(DRAWN, "");
      ro!.unobserve(e.target);
    }
  }));
}

/** Svelte action: the parts in `node` that match `sel` (and aren't marked yet) are watched until
 * they are drawn, those that come later too (a slice, a new day). `sel` may ask for a part with
 * its content in (`:has(…)`): a day of the Week is drawn empty first, its lines a slice later;
 * `deep` then, to see its content come (else only `node`'s own children are looked at). */
export function drawnOnce(node: HTMLElement, { sel, deep = false }: { sel: string; deep?: boolean }) {
  if (typeof ResizeObserver !== "function") return {};
  const waiting = () => node.querySelectorAll(`${sel}:not([${DRAWN}])`);
  const watch = () => {
    for (const el of waiting()) observer().observe(el);
  };
  const mo = new MutationObserver((changes) => {
    // (One gone before it was ever drawn: let go of it.)
    for (const c of changes) for (const n of c.removedNodes) if (n instanceof Element && !n.hasAttribute(DRAWN)) ro?.unobserve(n);
    watch();
  });
  mo.observe(node, { childList: true, subtree: deep });
  watch();
  return {
    destroy() {
      mo.disconnect();
      for (const el of waiting()) ro?.unobserve(el);
    },
  };
}

/** Drawn already and in sight (or near it), so drawing it again costs nothing. A part skipping its
 * own content (`content-visibility: auto`, far out of sight) still says it is visible itself:
 * only what it holds says it is skipped (Chrome's `checkVisibility`). A part with nothing in it:
 * nothing to draw. */
export function inSight(el: Element): boolean {
  const first = el.firstElementChild;
  if (!first) return true;
  return first.checkVisibility?.({ contentVisibilityAuto: true } as CheckVisibilityOptions) === true;
}

/** Room for one more part in this idle moment (`d`, null: no idle time given, `DRAW_PIECE` parts),
 * begun at `since`, the last part having taken `took` ms, `n` drawn so far. */
export function roomFor(d: IdleDeadline | null, since: number, took: number, n: number): boolean {
  if (!d) return n < DRAW_PIECE;
  return d.timeRemaining() > took + DRAW_ROOM && performance.now() - since + took < DRAW_BUDGET;
}

/** Draws again, in calm idle moments, the parts under `root` skipped for a big change (those in a
 * layout waiting out of sight, `data-off`, wait: they cost nothing there). Those in sight are only
 * marked; the skipped ones one at a time, each laid out at once, while the moment has room for
 * another (at least one per moment).
 * True once none is left (then the caller lets the skip go and clears the marks: `clearKept`);
 * false if `stop` said so first. */
export async function drawBack(root: Element, stop: () => boolean): Promise<boolean> {
  for (;;) {
    const d = await calmMoment(stop, 12);
    if (stop()) return false;
    const since = performance.now();
    const left = [...root.querySelectorAll(`[${DRAWN}]:not([${KEPT}])`)].filter((el) => el.isConnected && !el.closest("[data-off]"));
    if (!left.length) return true;
    // (In sight: only marked, all read before any part is laid out again.)
    const skipped = new Set(left.filter((el) => !inSight(el)));
    for (const el of left) if (!skipped.has(el)) el.setAttribute(KEPT, "");
    const next = [...skipped];
    let took = 0;
    for (let n = 0; n < next.length && (n === 0 || roomFor(d, since, took, n)); n++) {
      const t = performance.now();
      next[n].setAttribute(KEPT, "");
      // (Laid out now, in the idle moment, so what it took is known before the next one.)
      void (next[n] as HTMLElement).offsetHeight;
      took = performance.now() - t;
    }
  }
}

/** The marks of `drawBack`, cleared once the skip is let go (nothing changes on screen then). */
export function clearKept(root: Element): void {
  for (const el of root.querySelectorAll(`[${KEPT}]`)) el.removeAttribute(KEPT);
}
