// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's lines coming or going (AgendaRow's fold): a few at once, each folds in or out,
// its neighbours gliding; many in the same change ("Move all to today" or its Undo, a filter
// picked), they fade in or out where they are, as a block, no height eased (opacity only: the
// compositor's work, nothing laid out a frame); a great many, at once. A hundred folds each laid out every frame (and
// on a wide board the day cards placed again every frame with them), each going one made `inert`
// on its way out, cost 200–350 ms at a slow CPU. Smooth round G5, S19; the crowd's fade, last
// smoothness round (owner's call).

/** Up to this many lines coming or going in one change, each folds. */
export const FEW_FOLDS = 6;
/** A crowd's fade, in ms. */
export const CROWD_FADE = 160;
/** More than this many lines in one change come and go at once, unfaded: each line's fade costs
 * its start and its end (~0.25 ms each at a slow CPU, Svelte's events and frames for it), so a
 * filter on a wide board at +400 dated lines (~470 lines) made two 90–100 ms frames of it; read
 * which of them are in the window first, it laid the page out twice (a 180 ms task). The lines of
 * a filter on a real board (7–50) fade. */
export const CROWD_MAX = 60;

type Motion = { delay?: number; duration?: number; easing?: (t: number) => number; css?: (t: number, u: number) => string };
type Transition<P> = (node: Element, p: P, o?: { direction?: "in" | "out" | "both" }) => Motion | (() => Motion);

/** The lines asking for a fold in the change being drawn now (one change: one task, its own
 * microtasks aside). `quiet`: lines drawn a slice a frame below what shows (DayCard, LateList),
 * which arrive as they are. `lines`: each of them, to find a line that stays on its day
 * (`staysOnDay`). */
type Crowd = { n: number; quiet: boolean; lines: Element[]; seen?: Seen[] };
/** A line of the change as it was when its first motion was asked for: its list, its item, going
 * (`inert`) or coming. (Read for all at once: a line going with no motion leaves the page as its
 * motion is given, before the one coming in its place asks for its own.) */
type Seen = { n: Element; list: Element | null; id: string | null; going: boolean };
let crowd: Crowd | null = null;
const counted = () => (crowd ??= (queueMicrotask(() => (crowd = null)), { n: 0, quiet: false, lines: [] }));

// ---- No motion where nobody follows it (breakage fix round, calendar M2) ----
// (A layout waiting out of sight holds its lines as they were (calendarUi `sourceOf`, `lateOf`) and
// catches up as it shows: a fold then played inside the switch's fade, or the Calendar's opening
// slide. They arrive as they are there, as the Late card itself does: `steady`.)

/** The Calendar as its lines read it (calendarUi): in sight, and its opening's slide over. */
export interface CalendarCalm {
  readonly shown: boolean;
  readonly settled: boolean;
}
/** Where a line never folds nor fades: its layout waiting out of sight (`data-off`) or fading out
 * as another comes (`.going`), every layout while a switch is under way (`data-switch`, on the
 * layouts: CalendarView), the Calendar waiting under the board (`data-away`). */
export const STILL_SEL = "[data-off], .pane.going, [data-switch], [data-away]";
/** Whether a line coming or going here may move: the Calendar in sight and settled, its layout
 * showing and no switch under way. */
export function lineMoves(node: Element, calm?: CalendarCalm): boolean {
  if (calm && (!calm.shown || !calm.settled)) return false;
  return !node.closest?.(STILL_SEL);
}

/** A line that stays on its day, its time changed there (or a repeat's, on each day): it goes
 * under one key and comes under another, in the same day's list, in the same change. It changes
 * in place, never folding out and in again (two copies of it for a moment). (Breakage fix round,
 * calendar L2. Going is `inert` by then: Svelte makes it so as it goes.) */
function staysOnDay(node: Element, c: Crowd): boolean {
  const seen = (c.seen ??= c.lines.map((n) => ({ n, list: n.parentElement ?? null, id: n.getAttribute?.("data-item") ?? null, going: !!(n as HTMLElement).inert })));
  const me = seen.find((x) => x.n === node);
  if (!me?.id || !me.list) return false;
  return seen.some((o) => o !== me && o.list === me.list && o.going !== me.going && o.id === me.id);
}

/** The change being drawn now brings lines a slice at a time, out of sight (the rest of a crowd,
 * drawn a frame after it): they arrive as they are, neither folded nor faded, however few. Called
 * as that slice is worked out, before its lines are made. */
export function quietLines(): void {
  counted().quiet = true;
}

const fade: Motion = { duration: CROWD_FADE, css: (t) => `opacity:${t.toFixed(3)}` };
const none: Motion = { duration: 0 };

/** `fold`, or a fade when more than `few` lines come or go in the same change (none at all past
 * `CROWD_MAX`, nor for a slice drawn out of sight: `quietLines`; nor where nobody follows it, the
 * Calendar or the line's layout not calm: `lineMoves`; nor for a line that stays on its day:
 * `staysOnDay`). Decided once all of the change is in: Svelte asks for a transition's motion a
 * moment later when it is given as a function (as `fold` gives it, to measure once the page is
 * written). Asked again (a line turned back halfway: Svelte keeps the function and calls it at
 * each turn), the same motion: a fold goes on with the sizes it first measured, never the
 * half-open ones (motion.ts `card`). */
export function crowdFold<P>(fold: Transition<P>, few = FEW_FOLDS, calm?: CalendarCalm): Transition<P> {
  return (node, p, o) => {
    const c = counted();
    c.n += 1;
    c.lines.push(node);
    let m: Motion | (() => Motion) | undefined;
    return () => {
      // (`staysOnDay` first: it reads the whole change as it is at the first motion asked for.)
      m ??= c.quiet || c.n > CROWD_MAX || staysOnDay(node, c) || !lineMoves(node, calm) ? none : c.n > few ? fade : fold(node, p, o);
      return typeof m === "function" ? m() : m;
    };
  };
}
