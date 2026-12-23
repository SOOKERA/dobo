// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A value read through a state of its own (smooth round G5, S17 / S18).
import { untrack } from "svelte";

/** (Smooth round G5, S17 / S18.) A value read through a state of its own, written only when the
 * value changes: what reads it wakes for that change alone. A derived tells all its readers "maybe
 * changed" at every write upstream of it, however little changed: the Calendar's `paths` and `now`
 * reach every line of all three layouts, so a day picked, a layout chosen or a setting written
 * woke a few thousand of them (25 ms of marks and 20 of checks at a slow CPU, +400 dated lines).
 * Kept up to date by a `$effect.pre` of the component that makes it, so its lines see the new value
 * in the same update. (In a component's script only.) */
export function onlyChanges<T>(get: () => T): { readonly now: T } {
  let v = $state.raw(untrack(get));
  $effect.pre(() => {
    const n = get();
    untrack(() => n !== v && (v = n));
  });
  return {
    get now() {
      return v;
    },
  };
}
