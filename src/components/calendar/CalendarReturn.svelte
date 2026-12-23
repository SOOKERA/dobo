<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K2b-a: "‹ Back to the calendar", where a reminder's banner shows (under the entry
  // line), once a line or a note was shown on its board from the Calendar (a line's "Show on its
  // board", a Search hit, a toast's Show): the Calendar again as it was, its layout, its day and
  // its scroll, sliding in as it always does. Esc, Backspace, Alt+← and the mouse's back button
  // too (the board's own keys still work meanwhile). Another place or view showing, the Calendar
  // opened another way, or the tour: the offer goes.
  // And the note glows, its line lit, once the board is back in sight (store `glowLater`): never
  // while it waits under the Calendar, out of sight.
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { boardReturn } from "../../lib/boardReturn.svelte";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { backToCalendar, lightLine } from "../../lib/calendarLines.svelte";
  import { pushLayer } from "../../lib/layers";
  import { tour } from "../../lib/tour.svelte";
  import { fadeQuick, reduced } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";

  // (Its room taken while nothing under it is seen move: as the board comes back, still unseen
  // (`calendarUi.shown` false: the Calendar has gone), and given back as the Calendar comes in,
  // still unseen too (its first 120 ms). Only faded in and out: its height never animates, which
  // would lay the whole board out again each frame.)
  let r = $derived(store.calendar.open || calendarUi.shown ? null : store.calendarReturn);
  // (Elsewhere now: the offer goes.)
  $effect(() => {
    const x = store.calendarReturn;
    if (!x || store.calendar.open) return;
    if (store.view !== x.view || store.shownHere(store.view) !== x.place || tour.open) store.calendarReturn = null;
  });
  // (From the keyboard, the keyboard goes back onto the line shown: Esc, Backspace and Alt+← are
  // keys, the mouse's back button isn't; the chip from Enter or Space is a click with no pointer.)
  let keyAt = -1e9;
  const keyed = () => performance.now() - keyAt < 400;
  $effect(() => {
    if (!r) return;
    const key = () => (keyAt = performance.now());
    window.addEventListener("keydown", key, true);
    const back = () => backToCalendar(keyed());
    const off = pushLayer(back, { back }, { beside: true });
    return () => (window.removeEventListener("keydown", key, true), off());
  });

  // ---- The glow, once the board is back ----
  $effect(() => {
    const g = store.glowLater;
    if (!g || store.calendar.open || calendarUi.shown) return;
    // (The board comes back the frame after the Calendar has gone, sliding in where it was (0.32 s):
    // then it is brought to the note, which glows, its line lit. One motion after the other: the
    // board sliding and scrolling at once would be twice the work in each frame, and hard to follow.
    // Once it is at rest (lib/boardReturn), never timed against it: its hold, let go into the
    // scroll as its slide ends, cancelled the glow's smooth scroll begun a few ms before (a tall
    // note left at the board's top about one time in two). Pre-release fix round, board M2.)
    let f = 0;
    const glow = () =>
      (f = requestAnimationFrame(() => {
        if (store.glowLater !== g) return;
        store.glowLater = null;
        store.glow = { id: g.note, at: Date.now(), line: g.line };
        if (g.line != null) lightLine(g.line);
      }));
    if (!boardReturn.on) return (glow(), () => cancelAnimationFrame(f));
    // (Never left waiting: a return that never says it is over still glows, late.)
    const late = setTimeout(glow, reduced() ? 600 : 1200);
    return () => (clearTimeout(late), cancelAnimationFrame(f));
  });
</script>

{#if r}
  <div class="return" in:fadeQuick={{ delay: 120, duration: 200 }} out:fadeQuick={{ duration: 120 }}>
    <button class="back" data-tip={t("Back to the calendar")} data-tip-keys="Esc|Alt+Left|Backspace" onclick={(e) => backToCalendar(e.detail === 0)}>
      <Icon name="chev-left" size={15} stroke={2.2} /><span>{t("Back to the calendar")}</span>
    </button>
  </div>
{/if}

<style>
  /* Where a reminder's banner is, its Back as the board's path bar has it. */
  .return {
    flex-shrink: 0;
    display: flex;
    margin: var(--s3) var(--s6) 0;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
    height: 30px;
    padding: 0 11px 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font-size: var(--t-md);
    font-weight: 500;
    box-shadow: var(--card-shadow);
    cursor: pointer;
    transition:
      background-color 0.15s,
      color 0.15s,
      border-color 0.15s;
  }
  .back span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .back:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .back:active {
    transform: scale(0.97);
  }
</style>
