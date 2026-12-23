// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A line gone to from a link ("Linked from"), wherever it is: on its board or its Wall, in the Inbox's
// strip, or on the page of its note when that is on no board (waiting in the Inbox, a board's own) or
// put away. Its note glows, the line is lit, and Back comes to where the link was.
import { tick } from "svelte";
import { lightLine } from "./calendarLines.svelte";
import { page } from "./page.svelte";
import { store } from "./store.svelte";
import { trail } from "./trail.svelte";

/** False: it isn't there any more. */
export async function goToLine(id: number): Promise<boolean> {
  const it = store.items.find((i) => i.id === id);
  const n = it && store.noteById(it.note_id);
  if (!it || !n || store.inTrash(n.id)) return false;
  return trail.along(async () => {
    const { at } = store.whereOf(n);
    if (!store.inboxIds.has(n.id) && (n.archived || at === "inbox" || at === "home")) await page.openPage(n.id, "link");
    else {
      // (What is written is saved, then its board shows: never under the page it was linked from.)
      void page.leave();
      if (!store.showLine(it)) return false;
      if (store.calendar.open) {
        // (Back is the trail's.)
        store.calendarReturn = null;
        void tick().then(() => store.closeCalendar());
      }
    }
    void lit(id);
    return true;
  });
}

/** Lit once it is drawn: a board or a page just opened draws its lines a moment later. (The board's own
 * glow may have lit it already: never twice.) */
async function lit(id: number) {
  if (typeof requestAnimationFrame === "undefined") return;
  const until = performance.now() + 1500;
  const rows = () => [...document.querySelectorAll<HTMLElement>(`[data-line="${id}"]`)].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest("[data-away], [inert]"));
  for (let calm = 0; performance.now() < until; ) {
    await new Promise((r) => requestAnimationFrame(r));
    const row = rows()[0];
    if (!row) continue;
    if (row.getAnimations().length) return;
    // (A few frames for the board's own to come first.)
    if (++calm < 4) continue;
    if (page.open) row.scrollIntoView({ block: "nearest" });
    return lightLine(id);
  }
}
