<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Keyboard › All keys and gestures: every key Dobo knows and what the mouse does,
  // each group a part of its own (lib/settingsKeys.ts), the shortcuts and the wheel as set.
  import Part from "./Part.svelte";
  import { store } from "../../lib/store.svelte";
  import { KEY_GROUPS, kx, liveRows } from "../../lib/settingsKeys";
  import { settingsState } from "../../lib/settingsState.svelte";
  import { isKey, t } from "../../lib/i18n.svelte";

  const s = settingsState();
  /** A keycap in the current language: one with words of its own goes whole through kx; else
   * each key between " · " on its own ("Enter · Shift+Enter" « Entrée · Maj+Entrée »: kx alone
   * splits on "+" only, and left "Enter · Shift" in English). */
  const cap = (k: string) => (isKey(k) || !k.includes(" · ") ? kx(k) : k.split(" · ").map(kx).join(" · "));
  let live = $derived({ shortcuts: store.shortcuts, wheel: s.wallWheels });
</script>

<h2 class="visually-hidden" id="settings-page-keys">{t("All keys and gestures")}</h2>
{#each KEY_GROUPS as g (g.key)}
  {@const extra = liveRows(g, live)}
  <Part key={g.key} title={t(g.title)} bucket={g.key === "gestures" ? "help" : "keyboard"}>
    <div class="keymap">
      {#if g.live === "shortcuts"}
        {#each extra as r, i (i)}
          <span class="keys">{r.keys}</span><span class="what">{r.what}</span>
        {/each}
      {/if}
      {#each g.rows ?? [] as [k, what], i (i)}
        <span class="keys">{cap(k)}</span><span class="what">{t(what)}</span>
      {/each}
      {#each g.gestures ?? [] as [gesture, what], i (i)}
        <span class="gesture">{t(gesture)}</span><span class="what">{t(what)}</span>
      {/each}
      {#if g.live === "wheel"}
        {#each extra as r, i (i)}
          <span class="gesture">{r.gesture}</span><span class="what">{r.what}</span>
        {/each}
      {/if}
    </div>
  </Part>
{/each}
