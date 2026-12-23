// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board coming back from under the Calendar (App.svelte `swapCalendar`): from the Calendar's
// way out until the board is at rest where it was seen (its slide in over, its hold let go into the
// scroll). What aims the board meanwhile waits for it (CalendarReturn's glow): the hold's last
// scroll write would cancel a smooth scroll begun before it. Pre-release fix round, board M2.

class BoardReturn {
  /** Still coming back: not yet at rest where it was. */
  on = $state(false);
}

export const boardReturn = new BoardReturn();
