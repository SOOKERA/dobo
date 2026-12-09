// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A menu or card opened in a note lifts the note's slot above its neighbours (Board.svelte
// `.slot[data-raised]`), from the moment it is on the page until it has gone (its way out
// included), so it is never drawn under the next note. Said by the menu itself: a
// `.slot:has([role="dialog"])` rule looked through every note on each restyle of the board (app
// audit fix round, speed). Outside a note (the Calendar, the Inbox), nothing to lift.

/** On a menu's or card's root: lifts the note it opened in while it is on the page. */
export function raiseSlot(node: HTMLElement) {
  const slot = node.closest<HTMLElement>("[data-note-slot]");
  if (!slot) return;
  slot.dataset.raised = String(Number(slot.dataset.raised || 0) + 1);
  return {
    destroy() {
      const n = Number(slot.dataset.raised || 1) - 1;
      if (n > 0) slot.dataset.raised = String(n);
      else delete slot.dataset.raised;
    },
  };
}
