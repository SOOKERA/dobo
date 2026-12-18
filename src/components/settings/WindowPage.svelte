<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Window: docked or floating, and how each behaves; then Screen, which screen it
  // shows on.
  import { roving } from "../../lib/gridkeys";
  import Part from "./Part.svelte";
  import NoteSwap from "./NoteSwap.svelte";
  import { store } from "../../lib/store.svelte";
  import { DOCK_PRESETS } from "../../lib/dock";
  import { crumbIn, crumbOut, fold } from "../../lib/motion";
  import { EDGE_WAITS, settingsState } from "../../lib/settingsState.svelte";
  import { t } from "../../lib/i18n.svelte";

  const s = settingsState();
</script>

<h2 class="visually-hidden" id="settings-page-window">{t("Window")}</h2>
<Part key="mode" bucket="window">
  <div class="modes">
    <button class="mode" class:on={store.win.chosen === "docked"} aria-pressed={store.win.chosen === "docked"} onclick={() => s.setMode("docked")} disabled={!store.win.docked_possible}>
      <span class="pic docked" aria-hidden="true"><span></span></span>
      <span class="mode-name">{t("Docked to the edge")}</span>
      <span class="mode-text">{store.win.docked_possible ? t("Slides in with the shortcut, hides when you click away.") : t("Not possible on this desktop (Wayland).")}</span>
    </button>
    <button class="mode" class:on={store.win.chosen === "floating"} aria-pressed={store.win.chosen === "floating"} onclick={() => s.setMode("floating")}>
      <span class="pic floating" aria-hidden="true"><span></span></span>
      <span class="mode-name">{t("A floating window")}</span>
      <span class="mode-text">{t("Put it anywhere, any size; keep it on top if you like.")}</span>
    </button>
  </div>
  {#if store.win.mode === "floating"}
    <label class="line check" transition:fold>
      <span>
        {t("Always on top")}
        <small>{t("Stays above your other windows (also the button in the header).")}</small>
      </span>
      <input type="checkbox" checked={store.win.float_on_top} onchange={(e) => store.setFloatOnTop(e.currentTarget.checked)} />
      <span class="sw" aria-hidden="true"></span>
    </label>
  {/if}
  {#if store.win.mode === "docked"}
    <div class="line opts" transition:fold>
      <span>{t("Side of the screen")}</span>
      <div class="seg" role="group" aria-label={t("Side")}>
        <button class:on={store.win.side === "left"} aria-pressed={store.win.side === "left"} onclick={() => s.setSide("left")}>{t("Left")}</button>
        <button class:on={store.win.side === "right"} aria-pressed={store.win.side === "right"} onclick={() => s.setSide("right")}>{t("Right")}</button>
      </div>
    </div>
    <div class="line opts" transition:fold>
      <span>
        {t("Width")}
        <span class="small-swap">
          {#key !!s.preset}<small in:crumbIn out:crumbOut>{s.preset ? t("Or drag the panel’s inner edge.") : t("Custom · {n} px", { n: s.width })}</small>{/key}
        </span>
      </span>
      <div class="seg" role="group" aria-label={t("Width")}>
        {#each DOCK_PRESETS as [w, label] (w)}
          <button class:on={s.preset === label} aria-pressed={s.preset === label} onclick={() => s.setWidth(w)}>{t(label)}</button>
        {/each}
      </div>
    </div>
    <label class="line check" transition:fold>
      <span>
        {store.win.side === "left" ? t("Also open when the mouse reaches the left edge") : t("Also open when the mouse reaches the right edge")}
        <small>{t("Push the pointer against the edge for a moment.")}</small>
      </span>
      <input type="checkbox" checked={!!store.settings.edge_open} onchange={(e) => store.setSetting("edge_open", e.currentTarget.checked)} />
      <span class="sw" aria-hidden="true"></span>
    </label>
    {#if store.settings.edge_open}
      <!-- How long the pointer stays against the edge first (lib.rs edge_wait): a moment, as it
           always was, or longer, so a mouse passing by doesn't open it. -->
      <div class="line opts sub" transition:fold>
        <span>{t("Wait before opening")} <small>{t("So a mouse passing by doesn’t open it.")}</small></span>
        <div class="seg" role="group" aria-label={t("Wait before opening")}>
          {#each EDGE_WAITS as [ms, label] (ms)}
            <button class:on={s.edgeWait === ms} aria-pressed={s.edgeWait === ms} onclick={() => store.setSetting("edge_wait", ms)}>{t(label)}</button>
          {/each}
        </div>
      </div>
      <label class="line check sub" transition:fold>
        <span>
          {t("Peek at the titles first")}
          <small>{t("Your notes’ titles slide out like index cards; click one to open it there. Stay at the edge to open everything.")}</small>
        </span>
        <input type="checkbox" checked={!!store.settings.edge_peek} onchange={(e) => store.setSetting("edge_peek", e.currentTarget.checked)} />
        <span class="sw" aria-hidden="true"></span>
      </label>
    {/if}
  {/if}
</Part>
<Part key="screen" title={t("Screen")} bucket="screen">
  <div class="line opts">
    <span>{t("Show on")}</span>
    <div class="seg" role="group" aria-label={t("Show on")}>
      <button class:on={s.monitor === "mouse"} aria-pressed={s.monitor === "mouse"} onclick={() => s.setMonitor("mouse")}>{t("Screen with the mouse")}</button>
      <button class:on={s.monitor !== "mouse"} aria-pressed={s.monitor !== "mouse"} onclick={() => s.monitors[0] && s.setMonitor(s.monitor !== "mouse" ? s.monitor : (s.monitors.find((m) => m.primary) ?? s.monitors[0]).key)}
        >{t("One screen")}</button
      >
    </div>
  </div>
  {#if s.screens}
    {@const layout = s.screens}
    <!-- (A whole number of px, as `.modes` above: every part below starts on a whole pixel.) -->
    <div class="screens" style:height="{Math.round(layout.h) + 8}px" role="radiogroup" aria-label={t("Screens")} use:roving>
      {#each layout.boxes as b (b.m.key)}
        <button
          class="screen"
          class:on={s.monitor === b.m.key}
          class:dim={s.monitor === "mouse"}
          role="radio"
          aria-checked={s.monitor === b.m.key}
          aria-label={t("Screen {n}, {w} by {h}", { n: b.n, w: b.m.width, h: b.m.height })}
          style:left="{b.left}px"
          style:top="{b.top}px"
          style:width="{b.w - 4}px"
          style:height="{b.h - 4}px"
          onclick={() => s.setMonitor(b.m.key)}
        >
          <span class="num">{b.n}</span>
          <span class="res">{b.m.width}×{b.m.height}{b.m.primary ? ` · ${t("main")}` : ""}</span>
        </button>
      {/each}
    </div>
    <NoteSwap key={s.monitor === "mouse"} text={s.monitor === "mouse" ? t("Opens on whichever screen the mouse is on. Click a screen to always use it.") : t("Always opens on the highlighted screen while it is connected.")} />
  {/if}
</Part>
