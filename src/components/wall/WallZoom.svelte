<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Wall's zoom, where the note sizes sit (A A A give way to it on the Wall; "?" and the
  // Archive stay beside it): − 100% + · Fit. The % goes back to 100%. While the Wall's own tour shows
  // they wait, dimmed and off (it drives the camera), as what is under its wash does.
  import Icon from "../Icon.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { wallTour } from "../../lib/wallTour.svelte";
  import { t } from "../../lib/i18n.svelte";

  let pc = $derived(Math.round(wallUi.cam.zoom * 100));
  // (Said and shown as off, never `disabled`: one that had the keyboard keeps its place, to be given
  // back as the tour closes. WallView's hands do nothing meanwhile. 1.5.1 audit C16.)
  let off = $derived(wallTour.attached);
</script>

<button class="z" aria-label={t("Zoom out")} data-tip={t("Zoom out")} data-tip-keys="Ctrl+−|Ctrl+Wheel" aria-disabled={off || undefined} onclick={() => wallUi.hands?.step(-1)}><Icon name="minus" size={15} stroke={2} /></button>
<button class="pc" aria-label={t("Zoom: {n}%", { n: pc })} data-tip={t("Back to 100%")} data-tip-keys="Ctrl+0" aria-disabled={off || undefined} onclick={() => wallUi.hands?.actual()}>{t("{n}%", { n: pc })}</button>
<button class="z" aria-label={t("Zoom in")} data-tip={t("Zoom in")} data-tip-keys="Ctrl++|Ctrl+Wheel" aria-disabled={off || undefined} onclick={() => wallUi.hands?.step(1)}><Icon name="plus" size={15} stroke={2} /></button>
<span class="sep" aria-hidden="true"></span>
<button class="fit" data-tip={t("Fit everything in view")} data-tip-keys="Shift+1" aria-disabled={off || undefined} onclick={() => wallUi.hands?.fit()}>{t("Fit")}</button>

<style>
  button {
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    font: inherit;
    cursor: pointer;
    transition:
      background-color 0.18s,
      color 0.18s,
      opacity 0.26s var(--ease-out);
  }
  button[aria-disabled="true"] {
    opacity: 0.38;
    cursor: default;
  }
  button:hover:not([aria-disabled="true"]) {
    color: var(--ink);
    background: var(--hover);
  }
  .z {
    width: 28px;
    display: grid;
    place-items: center;
  }
  .pc {
    min-width: 50px;
    padding: 0 4px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--soft);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .fit {
    padding: 0 9px;
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--soft);
    white-space: nowrap;
  }
  .sep {
    width: 1px;
    height: 16px;
    margin: 0 3px;
    background: var(--line);
  }
</style>
