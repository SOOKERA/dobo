<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Help: every tour again, the way to All keys and gestures, Report a problem.
  import Part from "./Part.svelte";
  import GoRow from "./GoRow.svelte";
  import { store } from "../../lib/store.svelte";
  import { askTour } from "../../lib/tour.svelte";
  import { askWallTour } from "../../lib/wallTourStart";
  import { askSettingsTour } from "../../lib/settingsTour.svelte";
  import { APP_NAME } from "../../lib/app";
  import { settingsState } from "../../lib/settingsState.svelte";
  import { t, type Key } from "../../lib/i18n.svelte";

  const s = settingsState();

  /** The tours, each with its button (the first, the quick tour, the strong one). The Settings
   * tour starts in place, over this page (lib/settingsTour.svelte.ts). */
  const TOURS: { title: Key; text: Key; run: () => void; strong?: boolean }[] = [
    { title: "Quick tour", text: "Ten short steps, under a minute: dump, sort, give a time, see it on the calendar or a wall, pick a style.", run: askTour, strong: true },
    { title: "Tour of the wall", text: "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.", run: () => askWallTour("settings") },
    { title: "Tour of Settings", text: "Five short steps in Settings itself: its pages, the search, the keys.", run: askSettingsTour },
  ];
</script>

<h2 class="visually-hidden" id="settings-page-help">{t("Help")}</h2>
<Part key="help" bucket="help">
  {#each TOURS as tour (tour.title)}
    <div class="line tour-row">
      <span>{t(tour.title)} <small>{t(tour.text)}</small></span>
      <button class="small" class:strong={tour.strong} onclick={tour.run}>{t("Take the tour")}</button>
    </div>
  {/each}
  <GoRow label={t("All keys and gestures")} small={t("{app}’s keys, and what the mouse does.", { app: APP_NAME })} onclick={() => s.go("keys", { from: "help" })} />
  <div class="line report">
    <span>{t("Report a problem")} <small>{t("Something went wrong? Tell Sookera, in a few words. You see everything that goes with them first.")}</small></span>
    <button class="small" onclick={() => store.openReport("settings")}>{t("Report…")}</button>
  </div>
</Part>
