// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A row's colours ease only while the row itself changes. Smooth round, S4.
//
// Rows and cards used to ease every colour they have (a tick's box, its words, the steps' count,
// a card's border). A look change (dark, light, a Style pick) changes those colours on every row
// at once: each one eased, and the page worked every row's style out again on each frame of it
// (three frames of ~100 ms on a big board at a slow CPU), all under the look's own crossfade.
// Now a row eases its colours only while it wears `changing`: from the moment one of its states
// changes (ticked, every step done, a line held over it) until its colours have arrived. A
// pointer over it eases its hover colours as before (ItemRow: `--box-ease`, handed down on hover).
import { untrack } from "svelte";

/** How long a row wears `changing` after a change: its colour transitions (0.15–0.24 s) end
 * before it lets go (a transition still running when its property leaves `transition` ends at
 * once, at its end value). */
export const CHANGING_MS = 300;

/** What `Changing` does, without runes (for tests): told each value of the key, it says `true`
 * at a change and `false` CHANGING_MS after the last one. */
export class ChangeWatch {
  #key: unknown;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #set: (on: boolean) => void;
  #ms: number;

  constructor(first: unknown, set: (on: boolean) => void, ms = CHANGING_MS) {
    this.#key = first;
    this.#set = set;
    this.#ms = ms;
  }

  see(key: unknown) {
    if (Object.is(key, this.#key)) return;
    this.#key = key;
    this.#set(true);
    this.stop();
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#set(false);
    }, this.#ms);
  }

  stop() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }
}

/** `changing.on` is true from a change of `key()` for CHANGING_MS (again from each change). Set
 * before the page is written, so the row's new colours and its `changing` class arrive in the same
 * update: the colours ease from the first frame. Make it while the component is made. */
export class Changing {
  #on = $state(false);

  constructor(key: () => unknown, ms = CHANGING_MS) {
    const watch = new ChangeWatch(untrack(key), (on) => (this.#on = on), ms);
    $effect.pre(() => watch.see(key()));
    $effect(() => () => watch.stop());
  }

  get on(): boolean {
    return this.#on;
  }
}

/** The pointer leaving `el` (a task's box): it wears `data-ease-out` for CHANGING_MS, so its
 * colours ease back as they eased in. Its ease is handed down by its row while pointed at
 * (`--box-ease`), and the pointer leaving the row straight from the box took the ease away in
 * the same change as the hover: the ink snapped off. The leave comes before the page is styled
 * again, so the mark and the end of the hover arrive together. (Breakage fix round, board L1.) */
const easingOut = new WeakMap<Element, ReturnType<typeof setTimeout>>();
export function easeOut(e: Event) {
  const el = e.currentTarget as Element | null;
  if (!el) return;
  el.setAttribute("data-ease-out", "");
  clearTimeout(easingOut.get(el));
  easingOut.set(
    el,
    setTimeout(() => {
      easingOut.delete(el);
      el.removeAttribute("data-ease-out");
    }, CHANGING_MS),
  );
}
