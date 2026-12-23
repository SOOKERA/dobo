// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The fields being typed in that keep their words as they are left (a list's cell, a name, "Add", a detail):
// Dobo quitting, restarting, restoring or backing up asks for them, as it does for the pages
// (page.svelte.ts `flushWriting`). Dobo's window only losing the keyboard leaves them open. No store here.

/** Keeps its words as a press elsewhere would; settles once they are in the notes. What can't be kept stays
 * in its field. */
type Leave = () => Promise<unknown> | void;
const open = new Set<Leave>();

/** `use:keptAtFlush={leave}` on a field while it is open. */
export function keptAtFlush(_: HTMLElement, leave: Leave) {
  let now = leave;
  const mine: Leave = () => now();
  open.add(mine);
  return { update: (next: Leave) => void (now = next), destroy: () => void open.delete(mine) };
}
/** All of them kept, now. */
export const leaveFields = (): Promise<unknown> => Promise.allSettled([...open].map((leave) => leave()));
