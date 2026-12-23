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
  import { askBesideTour, askKindsTour, askWritingTour, besideTourCant, kindsTourCanStart, writingTourCanStart } from "../../lib/writingTourStart";
  import { liveKinds } from "../../lib/kinds.svelte";
  import { fold } from "../../lib/motion";
  import { APP_NAME } from "../../lib/app";
  import { settingsState } from "../../lib/settingsState.svelte";
  import { t, type Key } from "../../lib/i18n.svelte";

  const s = settingsState();
  /** A tour taken elsewhere that can't be taken now, and why: said under its row, Settings left open. */
  let cant = $state<{ title: Key; why: Key } | null>(null);

  /** The tours, each with its button (the first, the quick tour, the strong one). The Settings
   * tour starts in place, over this page (lib/settingsTour.svelte.ts). */
  interface TourRow {
    title: Key;
    text: Key;
    run: () => void;
    strong?: boolean;
  }
  /** One taken on a page or a board: Settings closes first, then its place comes and the tour starts
   * once it has slid in (lib/writingTourStart.ts). With nowhere to take it, Settings stays and says why. */
  const elsewhere = (title: Key, text: Key, why: () => Key | null, ask: () => void): TourRow => ({
    title,
    text,
    run: () => {
      const no = why();
      if (no) return void (cant = { title, why: no });
      cant = null;
      s.close();
      ask();
    },
  });
  // (The tours of places someone has met only: the page beside once there is a page to bring out,
  // details once something is something. Skipped there, they are found again here.)
  let TOURS = $derived<TourRow[]>([
    { title: "Quick tour", text: "Ten short steps, under a minute: dump, sort, give a time, see it on the calendar or a wall, pick a style.", run: askTour, strong: true },
    // (Once pages exist, its eighth: a note pulled longer on the Wall.)
    { title: "Tour of the wall", text: store.begun ? "Eight short steps on the wall itself: moving, tools, pictures, the pencil, threads, pages." : "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.", run: () => askWallTour("settings") },
    { title: "Tour of Settings", text: "Five short steps in Settings itself: its pages, the search, the keys.", run: askSettingsTour },
    elsewhere("Tour of writing", "Five short steps on the page itself: writing, the block menu, the bar, pictures, the way back.", () => (writingTourCanStart() ? null : "The tour takes place on a note’s page: make a note first."), () => askWritingTour("settings")),
    ...(besideTourCant() === "none"
      ? []
      : [
          elsewhere("Tour of the page beside", "Three short steps on a board: a page beside its notes, how to bring it out, how to put it away.", () => (besideTourCant() ? "The page beside needs more room than this: a wider window, or a wider docked panel." : null), () => askBesideTour("settings")),
        ]),
    ...(liveKinds().length
      ? [elsewhere("Tour of details", "Four short steps on a page you told what it is: its details, its symbol, the board that lists them, the totals.", () => (kindsTourCanStart() ? null : "This tour needs a note that says what it is. Open a note as a page and click “This is a…” under its name."), () => askKindsTour("settings"))]
      : []),
  ]);
</script>

<h2 class="visually-hidden" id="settings-page-help">{t("Help")}</h2>
<Part key="help" bucket="help">
  {#each TOURS as tour (tour.title)}
    <div class="line tour-row">
      <span>{t(tour.title)} <small>{t(tour.text)}</small></span>
      <button class="small" class:strong={tour.strong} onclick={tour.run}>{t("Take the tour")}</button>
    </div>
    {#if cant?.title === tour.title}<p class="note" transition:fold>{t(cant.why)}</p>{/if}
  {/each}
  <GoRow label={t("All keys and gestures")} small={t("{app}’s keys, and what the mouse does.", { app: APP_NAME })} onclick={() => s.go("keys", { from: "help" })} />
  <div class="line report">
    <span>{t("Report a problem")} <small>{t("Something went wrong? Tell Sookera, in a few words. You see everything that goes with them first.")}</small></span>
    <button class="small" onclick={() => store.openReport("settings")}>{t("Report…")}</button>
  </div>
</Part>
