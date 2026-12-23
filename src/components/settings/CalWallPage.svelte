<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Calendar and Wall. The Calendar: how it opens, the names on its lines, and
  // what it shows. The Wall: how a board opens (the side it was left on, or always its
  // columns) and what the wheel does on a wall (wall.svelte.ts reads both; never written but by a
  // pick here); and its tour.
  import { roving } from "../../lib/gridkeys";
  import Part from "./Part.svelte";
  import { store } from "../../lib/store.svelte";
  import { showDone, showRepeats } from "../../lib/calendarSettings";
  import { NAMES_CHOICES } from "../../lib/calendarChoices";
  import { WALL_OPEN_CHOICES, WALL_WHEEL_CHOICES } from "../../lib/wallSettings";
  import { askWallTour } from "../../lib/wallTourStart";
  import { OPEN_ON, settingsState } from "../../lib/settingsState.svelte";
  import { keysText, t } from "../../lib/i18n.svelte";

  const s = settingsState();
</script>

<h2 class="visually-hidden" id="settings-page-calwall">{t("Calendar and Wall")}</h2>
<Part key="calendar" title={t("Calendar")} bucket="calendar">
  <div class="line opts">
    <span>{t("Open or close it")} <small>{t("Or its button in the header, the word “Next”, or Calendar at the top of the boards’ tree.")}</small></span>
    <span class="keys">{keysText("Ctrl+Shift+A")}</span>
  </div>
  <!-- (Four choices: a row of their own under their words, as the rhythms', so the French fits
       a narrow panel.) -->
  {#if OPEN_ON.length}
    <div class="line">
      <span>{t("Opens on")} <small>{t("Each opening starts on today.")}</small></span>
    </div>
    <div class="tabs" role="radiogroup" aria-label={t("Opens on")} use:roving>
      {#each OPEN_ON as [k, label] (k)}
        <button role="radio" class:on={s.calOpenOn === k} aria-checked={s.calOpenOn === k} onclick={() => store.setSetting("calendar_open_on", k)}>{t(label)}</button>
      {/each}
    </div>
  {/if}
  <!-- (Radios in a row of their own, as Opens on above and the eye card's.) -->
  <div class="line">
    <span>{t("Names on each line")} <small>{t("Where each line lives, left to right: Work › Clients › Website.")}</small></span>
  </div>
  <div class="tabs three" role="radiogroup" aria-label={t("Names on each line")} use:roving>
    {#each NAMES_CHOICES as [k, label] (k)}
      <button role="radio" class:on={s.calNames === k} aria-checked={s.calNames === k} onclick={() => store.setSetting("calendar_names", k)}>{t(label)}</button>
    {/each}
  </div>
  <label class="line check">
    <span>{t("Show done tasks")} <small>{t("Struck through, on their day.")}</small></span>
    <input type="checkbox" checked={showDone(store.settings)} onchange={(e) => store.setSetting("calendar_show_done", e.currentTarget.checked)} />
    <span class="sw" aria-hidden="true"></span>
  </label>
  <label class="line check">
    <span>{t("Show a repeat’s later times")} <small>{t("Its next time always shows; the later ones are drawn dashed.")}</small></span>
    <input type="checkbox" checked={showRepeats(store.settings)} onchange={(e) => store.setSetting("calendar_show_repeats", e.currentTarget.checked)} />
    <span class="sw" aria-hidden="true"></span>
  </label>
</Part>
<Part key="wall" title={t("The Wall")} bucket="the wall">
  <div class="line opts">
    <span>{t("Turn a board over")} <small>{t("From its columns to its wall and back. Or Columns · Wall, over its notes.")}</small></span>
    <span class="keys">{keysText("Ctrl+Shift+W")}</span>
  </div>
  <div class="line">
    <span>{t("Opens on")} <small>{t("What a board shows when you open it.")}</small></span>
  </div>
  <div class="tabs two" role="radiogroup" aria-label={t("Opens on")} use:roving>
    {#each WALL_OPEN_CHOICES as [k, label] (k)}
      <button role="radio" class:on={s.wallOpens === k} aria-checked={s.wallOpens === k} onclick={() => s.wallOpens !== k && store.setSetting("wall_open_on", k)}>{t(label)}</button>
    {/each}
  </div>
  <div class="line">
    <span>{t("The wheel on the wall")} <small>{t("Ctrl + wheel zooms either way; dragging with the right button moves the view.")}</small></span>
  </div>
  <div class="tabs two" role="radiogroup" aria-label={t("The wheel on the wall")} use:roving>
    {#each WALL_WHEEL_CHOICES as [k, label] (k)}
      <button role="radio" class:on={s.wallWheels === k} aria-checked={s.wallWheels === k} onclick={() => s.wallWheels !== k && store.setSetting("wall_wheel", k)}>{t(label)}</button>
    {/each}
  </div>
  <!-- (The Wall's own tour: Settings closes, the board turns over (on All or a folder, the
       space's main board opens on its Wall), then it starts. App.svelte `takeWallTour`.) -->
  <div class="line">
    <span>{t("Tour of the wall")} <small>{t(store.begun ? "Eight short steps on the wall itself: moving, tools, pictures, the pencil, threads, pages." : "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.")}</small></span>
    <button class="small strong" onclick={() => askWallTour("settings")}>{t("Take the tour")}</button>
  </div>
</Part>
