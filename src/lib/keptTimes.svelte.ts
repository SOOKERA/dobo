// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The times a typing field turned down (TimeMarks: a click on a time's mark, or Esc): where their
// words are in the line, kept as words, following them as the line changes round them (capture.ts
// `shiftKept`). Changed, deleted, or the line sent and emptied, they are let go: typed again,
// their time is read again. Made in a component's script (its effect lives with the field).
import { untrack } from "svelte";
import { shiftKept, type KeptRange } from "./capture";

export class KeptTimes {
  /** The ranges as they were for the line `text`. */
  #at = $state.raw<{ text: string; ranges: readonly KeptRange[] }>({ text: "", ranges: [] });
  #text: () => string;
  /** The ranges for the line as it is now. */
  ranges = $derived.by((): readonly KeptRange[] => {
    const now = this.#text();
    const at = this.#at;
    return at.text === now ? at.ranges : shiftKept(at.text, now, at.ranges);
  });

  constructor(text: () => string, start: { text: string; ranges: readonly KeptRange[] } | null = null) {
    this.#text = text;
    if (start) this.#at = start;
    // (Each change of the line taken as it comes, so the next one is read against it.)
    $effect(() => {
      const ranges = this.ranges;
      const now = this.#text();
      untrack(() => {
        if (this.#at.text !== now || this.#at.ranges !== ranges) this.#at = { text: now, ranges };
      });
    });
  }

  /** These ranges of the line as it is now are kept as words too. */
  add(more: readonly KeptRange[]) {
    const now = this.#text();
    const ranges = [...this.ranges, ...more.filter(([a, b]) => a >= 0 && b <= now.length && b > a)];
    this.#at = { text: now, ranges };
  }
}
