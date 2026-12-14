<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Wall W1c: "‹ Back to the wall", where a reminder's banner shows (as "Back to the
  // calendar", CalendarReturn.svelte), once a visitor was shown on its board from a Wall ("Show
  // on its board", its menu there): that wall again, on its Wall side, at the view it had, sliding
  // in as a place does. Esc, Backspace, Alt+← and the mouse's back button too. Any other move
  // (another place, the other space, the Calendar, the tour) takes the offer away.
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { tour } from "../../lib/tour.svelte";
  import { pushLayer } from "../../lib/layers";
  import { backToWall, wallTrip } from "../../lib/wallTrip.svelte";
  import { fadeQuick } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";

  let r = $derived(wallTrip.back);
  // (Elsewhere now: the offer goes.)
  $effect(() => {
    if (!wallTrip.back) return;
    if (!wallTrip.stillThere({ view: store.view, place: store.shownHere(store.view), calendar: store.calendar.open, tour: tour.open })) wallTrip.back = null;
  });
  $effect(() => {
    if (!r) return;
    const back = () => void backToWall();
    return pushLayer(back, { back }, { beside: true });
  });
</script>

{#if r}
  <div class="return" in:fadeQuick={{ delay: 120, duration: 200 }} out:fadeQuick={{ duration: 120 }}>
    <button class="back" data-tip={t("Back to the wall")} data-tip-keys="Esc|Alt+Left|Backspace" onclick={() => backToWall()}>
      <Icon name="chev-left" size={15} stroke={2.2} /><span>{t("Back to the wall")}</span>
    </button>
  </div>
{/if}

<style>
  /* Where a reminder's banner is, its Back as the board's path bar has it (as "Back to the
     calendar"). */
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
