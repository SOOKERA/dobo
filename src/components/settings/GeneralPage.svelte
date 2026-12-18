<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › General: Appearance (the same switch as Style › Dark mode and the sun/moon in the
  // header: one setting), Language, Clock, Note size, Start with Windows. One untitled part.
  import { roving } from "../../lib/gridkeys";
  import TimeField from "../TimeField.svelte";
  import Part from "./Part.svelte";
  import NoteSwap from "./NoteSwap.svelte";
  import { store, SIZES } from "../../lib/store.svelte";
  import { look } from "../../lib/look.svelte";
  import { fold } from "../../lib/motion";
  import { APP_NAME } from "../../lib/app";
  import { APPEARANCE, APPEARANCE_NOTE, CLOCKS, LANGS, SIZE_NAME, settingsState } from "../../lib/settingsState.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";

  const s = settingsState();
</script>

<h2 class="visually-hidden" id="settings-page-general">{t("General")}</h2>
<Part key="appearance" bucket="look">
  <div class="line">
    <span>{t("Appearance")}</span>
  </div>
  <div class="tabs appear" role="radiogroup" use:roving aria-label={t("Appearance")}>
    {#each APPEARANCE as [k, label, title] (k)}
      <button role="radio" aria-checked={s.dm.mode === k} class:on={s.dm.mode === k} data-tip={t(title)} onclick={() => look.setDarkMode({ ...s.dm, mode: k })}>{t(label)}</button>
    {/each}
  </div>
  {#if s.dm.mode === "hours"}
    <div class="hours appear-hours" transition:fold={{ duration: 260 }}>
      <label>{t("Dark from")} <TimeField label={t("Dark from")} value={s.dm.from} onChange={(v) => look.setDarkMode({ ...s.dm, from: v })} /></label>
      <label>{t("until")} <TimeField label={t("Dark until")} value={s.dm.until} onChange={(v) => look.setDarkMode({ ...s.dm, until: v })} /></label>
    </div>
  {/if}
  <NoteSwap key={s.dm.mode} text={`${t(APPEARANCE_NOTE[s.dm.mode])} ${t("Dark mode darkens the app and the notes; the board keeps its own look unless your theme has a Dark style (Style › Themes).")}`} />
  <div class="line opts lang" data-find="language">
    <span>{t("Language / Langue")}{#if s.langChoice === "system"}<small transition:fold={{ y: 0, duration: 240 }}>{i18n.system === "fr" ? t("Now in French, like Windows.") : t("Now in English, like Windows.")}</small>{/if}</span>
    <div class="seg" role="radiogroup" aria-label={t("Language")} use:roving>
      {#each LANGS as [k, name] (k)}
        <button role="radio" aria-checked={s.langChoice === k} class:on={s.langChoice === k} lang={k === "system" ? undefined : k} onclick={() => s.setLanguage(k)}>{name ?? t("Follow Windows")}</button>
      {/each}
    </div>
  </div>
  <div class="line opts" data-find="clock">
    <span>{t("Clock")}</span>
    <div class="seg" role="radiogroup" aria-label={t("Clock")} use:roving>
      {#each CLOCKS as [k, label] (k)}
        <button role="radio" aria-checked={s.clock12 === (k === "12")} class:on={s.clock12 === (k === "12")} onclick={() => s.setClock(k)}>{t(label)}</button>
      {/each}
    </div>
  </div>
</Part>
<Part key="size" bucket="size" cont>
  <div class="line opts">
    <span>{t("Note size")} <small>{t("Also Ctrl+wheel, or the A A A at the board’s corner.")}</small></span>
    <div class="seg" role="group" aria-label={t("Note size")}>
      {#each SIZES as sz (sz)}
        <button class:on={store.size === sz} aria-pressed={store.size === sz} onclick={() => store.setSetting("note_size", sz)}>{t(SIZE_NAME[sz])}</button>
      {/each}
    </div>
  </div>
</Part>
<Part key="start" bucket="launch" cont>
  <label class="line check">
    <span>{t("Start {app} with {os}", { app: APP_NAME, os: "Windows" })} <small>{t("Reminders only ring while it runs; it waits in the tray.")}</small></span>
    <input type="checkbox" checked={s.autostart} onchange={(e) => s.setAuto(e.currentTarget.checked)} />
    <span class="sw" aria-hidden="true"></span>
  </label>
</Part>
