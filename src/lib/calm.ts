// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Work done ahead of time (the Style panel's pictures, the first open of the big views) waits
// for a calm moment: nothing pressed, typed or scrolled for a little while, nothing on screen
// moving (a view opening, the panel sliding in, a note being carried), and the browser idle with
// time to spare. Then one piece at a time: whatever the user does next comes first.
const QUIET = 2000;
let last = -Infinity;

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  const mark = () => (last = performance.now());
  const opts = { capture: true, passive: true } as const;
  for (const type of ["pointerdown", "keydown", "wheel"]) window.addEventListener(type, mark, opts);
  // (A carry or a drag: the pointer moving with a button down.)
  window.addEventListener("pointermove", (e) => e.buttons && mark(), opts);
}

/** Something on screen is moving (a transition or an animation that ends: not a looping one). */
function moving(): boolean {
  if (typeof document.getAnimations !== "function") return false;
  return document.getAnimations().some((a) => {
    if (a.playState !== "running") return false;
    const end = a.effect?.getComputedTiming().endTime;
    return typeof end === "number" && Number.isFinite(end);
  });
}

// Someone is waiting for what work ahead holds up (a panel asking for its pictures): every wait
// ends at once, to look at `stop` again.
const kicks = new Set<() => void>();
export function interrupt() {
  for (const k of [...kicks]) k();
}
function orKick<T>(p: Promise<T>): Promise<T | null> {
  let k!: () => void;
  const kicked = new Promise<null>((r) => kicks.add((k = () => r(null))));
  return Promise.race([p, kicked]).finally(() => kicks.delete(k));
}
const sleep = (ms: number) => orKick(new Promise<void>((r) => setTimeout(r, ms)));
const idleCallback = (timeout: number) =>
  orKick(
    new Promise<IdleDeadline | null>((r) => {
      if ("requestIdleCallback" in window) requestIdleCallback((d) => r(d), { timeout });
      else setTimeout(() => r(null), 50);
    }),
  );

/** After this long waiting for an idle moment with `need` ms to spare, one with a frame's spare
 * time is enough (`FRAME_ROOM`). */
export const LONG_WAIT = 5000;
export const FRAME_ROOM = 12;
/** The spare time asked of an idle moment, `waited` ms into the wait. */
export function roomFor(need: number, waited: number): number {
  return waited >= LONG_WAIT ? Math.min(need, FRAME_ROOM) : need;
}

/** Calm right now (no input for a while, nothing moving)? */
export function calmNow(): boolean {
  listen();
  return performance.now() - last >= QUIET && !moving();
}

/** Waits for a calm, idle moment with at least `need` ms to spare; gives it (null when the
 * browser has no idle callbacks). `stop`: something more urgent came, stop waiting (null). */
export async function calmMoment(stop?: () => boolean, need = 8): Promise<IdleDeadline | null> {
  listen();
  const since = performance.now();
  for (;;) {
    if (stop?.()) return null;
    const wait = QUIET - (performance.now() - last);
    if (wait > 0) {
      await sleep(Math.min(wait, 250));
      continue;
    }
    const d = await idleCallback(1000);
    if (stop?.()) return null;
    if (d === null && "requestIdleCallback" in window) continue;
    if (performance.now() - last < QUIET) continue;
    // (While something draws every frame, an idle moment is never longer than what is left of a
    // frame: after a long wait, a frame's spare time will do. App audit speed L2, fixer F.)
    if (d && (d.didTimeout || d.timeRemaining() < roomFor(need, performance.now() - since))) continue;
    if (moving()) {
      await sleep(200);
      continue;
    }
    return d;
  }
}
