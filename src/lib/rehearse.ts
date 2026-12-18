// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The first open of a big view (Settings, the Style panel, Tidy…) must be as smooth as the next
// ones. What makes it slower the first time is that nothing of it was ever built: its HTML is
// read for the first time, its code runs for the first time. So in calm moments after launch
// (calm.ts), each one is built once, off the page, and dropped at once, in the same moment.
//
// Only built: in a detached element (never laid out, painted, focused or heard), and dropped
// before anything it would do once shown can run (its effects, actions, transitions, the keyboard
// it takes, the Esc it listens for). The first real open then finds it all ready.
//
// `lay` (Settings): also laid out once, in the same moment, where it opens (inside `lay`'s
// element), unseen and unheard: the browser's first layout of its words (each word shaped, the
// fonts made at its sizes and weights) is then done, and its first real open lays out what a
// second open would (36–48 → 13–21 ms at a slow CPU). Still nothing of it runs: its
// effects, actions and observers are scheduled after the task, and it is gone by then.
import { mount, unmount, type Component } from "svelte";
import { calmMoment } from "./calm";

/** How a view is rehearsed: `lay`, where it opens (a selector), to lay it out there once. */
export interface RehearseOpts {
  lay?: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rehearsal = [Component<any>, Record<string, unknown>, RehearseOpts?];

let done = false;

/** Lays `host` out once inside `at`, unseen: a wrapper over it, hidden, taking no clicks, unheard,
 * its layout its own; read, then taken out (all in the caller's task). */
function layOnce(host: HTMLElement, at: Element) {
  const wrap = document.createElement("div");
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.cssText = "position:absolute;inset:0;visibility:hidden;pointer-events:none;contain:strict;overflow:hidden";
  wrap.append(host);
  at.append(wrap);
  try {
    void host.offsetHeight;
  } finally {
    wrap.remove();
  }
}

/** Builds each view once, one per calm moment (in order: the most used first). Once per launch. */
export async function rehearse(views: Rehearsal[], stop?: () => boolean) {
  if (done) return;
  done = true;
  for (const [view, props, opts] of views) {
    // (A moment with room to spare: building a big view takes a few tens of ms.)
    await calmMoment(stop, 20);
    if (stop?.()) return;
    const host = document.createElement("div");
    try {
      // (Mounted and unmounted in the same task: nothing scheduled by it ever runs.)
      const made = mount(view, { target: host, props, intro: false });
      // (Not while the fonts are still coming: what it would lay out is the fallback's.)
      const at = opts?.lay ? document.querySelector(opts.lay) : null;
      try {
        if (at && document.fonts?.status !== "loading") layOnce(host, at);
      } finally {
        unmount(made);
      }
    } catch {
      // A view that can't be built off the page is just built on its first open, as before.
    }
  }
}
