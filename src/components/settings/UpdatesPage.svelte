<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Updates and about (modelled on Pako's Settings › Updates): this copy and where its
  // update stands, with its one button; the daily check; What's new. Then About: this copy, when
  // it goes online, the credit.
  import Logo from "../Logo.svelte";
  import Part from "./Part.svelte";
  import { store } from "../../lib/store.svelte";
  import { arrive, crumbIn, crumbOut, fadeQuick, fold, leave } from "../../lib/motion";
  import { checkNow, restartNow } from "../../lib/updates.svelte";
  import { notesIn } from "../../lib/updateWords";
  import { APP_NAME } from "../../lib/app";
  import { KIND_NAME, LINE_KIND, settingsState } from "../../lib/settingsState.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";

  const s = settingsState();
</script>

<h2 class="visually-hidden" id="settings-page-updates">{t("Updates and about")}</h2>
<Part key="updates" title={t("Updates")} bucket="updates">
  <div class="line opts">
    <span>
      <span class="upd-name">{APP_NAME} {s.upd?.current || s.info?.version || ""}{#if s.info}<span class="upd-kind" transition:fadeQuick>{` · ${t(LINE_KIND[s.info.kind])}`}</span>{/if}</span>
      <span class="small-swap">{#key s.updState}<small in:crumbIn out:crumbOut>{s.updWords}</small>{/key}</span>
    </span>
    <span class="aswap">
      {#if s.updState === "ready"}
        <span class="keyset" in:arrive={{ delay: 80, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }}><button class="small strong" onclick={restartNow}>{t("Restart now")}</button></span>
      {:else}
        <span class="keyset" in:arrive={{ delay: 80, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }}><button class="small" disabled={!!s.upd?.busy} onclick={checkNow}><span class="both"><span class:off={!!s.upd?.busy}>{t("Check for updates")}</span><span class:off={!s.upd?.busy}>{t("Checking…")}</span></span></button></span>
      {/if}
    </span>
  </div>
  {#if s.upd?.error}<p class="error" transition:fold>{s.upd.error}</p>{/if}
  {#if s.upd?.ready && s.upd.notes}<p class="note upd-notes" transition:fold>{notesIn(s.upd.notes, i18n.lang)}</p>{/if}
  <label class="line check">
    <span>{t("Check for updates automatically")} <small>{t("A new version is downloaded and checked, then used the next time {app} starts. Your notes are never touched.", { app: APP_NAME })}</small></span>
    <input type="checkbox" checked={s.updAuto} onchange={(e) => store.setSetting("update_auto", e.currentTarget.checked)} />
    <span class="sw" aria-hidden="true"></span>
  </label>
  <!-- What's new: the running version's own part, again (Back comes here). -->
  <div class="line">
    <span>{t("What’s new")} <small>{t("What this version brings.")}</small></span>
    <button class="small" onclick={() => store.openWhatsNew("settings")}>{t("Read")}</button>
  </div>
</Part>
<Part key="about" title={t("About")} bucket="about">
  <div class="line">
    <span><span class="about-name"><Logo word={false} size={20} />{APP_NAME} {s.info?.version ?? ""}</span>{#if s.info}<small transition:fold={{ y: 0, duration: 240 }}>{s.kindNote(s.info)}</small>{/if}</span>
    {#if s.info}<span class="badge" transition:fadeQuick>{t(KIND_NAME[s.info.kind])}</span>{/if}
  </div>
  <p class="note">{t("{app} goes online only to fetch the title and picture of a web page you dump or show as a card in a page, once a day to check for updates (unless you turn that off), and to send a problem report when you ask. Your notes stay on this computer.", { app: APP_NAME })}</p>
  <!-- The credit the licence's additional terms ask for (NOTICE.md, term 1). -->
  <p class="note credit">
    {t("{app} by Sookera. Free software under the GNU General Public License version 3, with the additional terms in its NOTICE.md file.", { app: APP_NAME })}
    <button class="link" onclick={() => void store.backend.openUrl("https://sookera.com")}>sookera.com</button>
  </p>
</Part>
