// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// (App-wide fix round, speed M11.) The Calendar made out of sight (as the app starts, or laid out
// again while it waits): its lists are drawn a slice at a time, as when it shows, but by time, not
// by lines. Every slice waiting (the Agenda's days, the Week's, each Late list's lines) goes in
// one queue, drawn in idle moments, one slice after another while they have taken under
// `AWAY_BUDGET` ms of the moment and it has more than `AWAY_SPARE` ms left, then it yields until
// the next. (What they cost the page after, its style and layout, is about as much again: the
// budget is under half of a task's 50 ms.) So a click never waits behind 60–200 ms of slices
// (many dated lines, CPU 4× slower), and several lists never draw in the same frame each its own
// slice. In sight, the lists draw a slice each frame as before.
import { flushSync } from "svelte";

/** Lines a slice out of sight draws (the lists' own slices are bigger: they show). */
export const AWAY_LINES = 3;
export const AWAY_SPARE = 8;
export const AWAY_BUDGET = 12;

type Step = () => void;
const queue = new Set<Step>();
let pending = 0;

/** Runs the queue's slices, oldest first, while there is time: at least one, then while under
 * `budget` ms since `t0` and `deadline` has more than `AWAY_SPARE` ms left. Each slice drawn at
 * once (`flush`), so its time is counted, and so its list can ask for its next slice (it goes to
 * the queue's end: the lists take turns). How many ran. */
export function runSlices(steps: Set<Step>, deadline: { timeRemaining(): number } | null, now: () => number, flush: () => void, budget = AWAY_BUDGET): number {
  const t0 = now();
  let n = 0;
  while (steps.size) {
    if (n && (now() - t0 >= budget || !deadline || deadline.timeRemaining() <= AWAY_SPARE)) break;
    const step = steps.values().next().value as Step;
    steps.delete(step);
    step();
    flush();
    n++;
  }
  return n;
}

function later() {
  if (pending || !queue.size) return;
  const run = (d: IdleDeadline | null) => {
    pending = 0;
    runSlices(queue, d, () => performance.now(), flushSync);
    later();
  };
  if (typeof requestIdleCallback === "function") pending = requestIdleCallback(run, { timeout: 1000 });
  else pending = requestAnimationFrame(() => run(null));
}

/** A list's next slice out of sight (`step` draws it): drawn in an idle moment, in turn with the
 * others'. Returns what takes it back (the list shows, or is gone). */
export function sliceAway(step: Step): () => void {
  queue.add(step);
  later();
  return () => void queue.delete(step);
}
