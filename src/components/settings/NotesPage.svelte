<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Your notes: Backups, Archive and Trash, On this computer (Sticky Notes, the data
  // folder).
  import Part from "./Part.svelte";
  import GoRow from "./GoRow.svelte";
  import { store } from "../../lib/store.svelte";
  import { inTauri } from "../../lib/backend";
  import { noticeText } from "../../lib/backups";
  import { takeFocus } from "../../lib/modal";
  import { arrive, easeHeight, fadeQuick, fold, leave } from "../../lib/motion";
  import { APP_NAME } from "../../lib/app";
  import { REASON_NAME, settingsState, when } from "../../lib/settingsState.svelte";
  import { fileSize, t, words } from "../../lib/i18n.svelte";

  const s = settingsState();

  /** Your backups unfolded (kept while Settings is open, as the page is). */
  let open = $state(false);
  let newest = $derived(s.backups.reduce((m, b) => Math.max(m, b.at), 0));
  /** A date and time that never breaks inside ("Thu 17 Dec, 09:12"). */
  const nb = (w: string) => w.replace(/ /g, "\u00a0");
  /** The backup whose question is on its way out: its row stays the question's until it is gone, so
   * the last column never takes the question's width, for a moment, on every row. */
  let leaving = $state<string | null>(null);
  /** The keyboard to the first button of what comes in (the question, or Restore… back in its
   * place). As its way in starts, not as it is made: answered while the other is still on its way
   * out, Svelte turns that one round instead of making it anew, and `use:takeFocus` never ran (the
   * keyboard fell to the dialog). */
  const keyboardIn = (e: Event) => {
    const b = (e.currentTarget as HTMLElement).querySelector("button");
    if (b) takeFocus(b);
  };
</script>

<h2 class="visually-hidden" id="settings-page-notes">{t("Your notes")}</h2>
<Part key="backups" title={t("Backups")} bucket="backups">
  <label class="line check">
    <span>{t("Back up every day")} <small>{t("A copy of your notes and pictures; the last 14 are kept.")}</small></span>
    <input type="checkbox" checked={store.settings.backup_auto !== false} onchange={(e) => store.setSetting("backup_auto", e.currentTarget.checked)} />
    <span class="sw" aria-hidden="true"></span>
  </label>
  <div class="line opts">
    <span>{t("Folder")} <small class="path" data-tip={s.backupDir}>{s.backupDir}</small></span>
    <span class="keyset">
      <button class="small" onclick={() => s.chooseFolder()}>{t("Choose…")}</button>
      {#if store.settings.backup_dir}<button class="link" transition:fadeQuick onclick={async () => (await store.setSetting("backup_dir", ""), await s.loadBackups())}>{t("Default")}</button>{/if}
    </span>
  </div>
  <!-- A gentle word, never a nag: the backups beside the notes go with them if that drive fails. -->
  {#if s.outOfReach}<p class="note failed" transition:fold>{t("{app} can’t reach this folder, so the backups in it aren’t listed. If it’s on another drive, plug it in, or choose another folder.", { app: APP_NAME })}</p>{/if}
  {#if s.backupsWithNotes && !s.outOfReach}<p class="note hint" transition:fold>{t("Kept with your notes, on the same drive. A folder on another drive keeps them safe if this one fails.")}</p>{/if}
  <div class="line">
    <span>{t("Make one now")}</span>
    <button class="small" onclick={() => s.backupNow()}>{t("Back up now")}</button>
  </div>
  {#if s.backupFail?.error}<p class="note failed" transition:fold>{t("The automatic backup didn’t work ({when}): {error}", { when: when(s.backupFail.failed_at ?? Date.now()), error: s.backupFail.error ?? "" })}</p>{/if}
  <!-- A word of its own (about the last restore, or the backup before an update), in the
       language of the moment. -->
  {#if s.backupFail?.notice}<p class="note failed" transition:fold>{noticeText(s.backupFail.notice)}</p>{/if}
  {#if s.backupMsg}<p class="note" transition:fold>{words(s.backupMsg)}</p>{/if}
  {#if s.backups.length}
    <!-- Your backups, folded under one row ("Your backups · 14 ›"): its chevron turns as the
         list opens and closes; inside, a backup made or a restore asked eases its own row's room,
         and what is under it glides along. -->
    <div class="b-fold" transition:fold>
      <GoRow label={t("Your backups")} count={s.backups.length} small={t("The newest: {when}.", { when: nb(when(newest)) })} expanded={open} controls="settings-backups" onclick={() => ((open = !open), (s.confirmRestore = null))} />
    </div>
    {#if open}
      <div class="b-list" id="settings-backups" transition:fold={{ duration: 320, room: 0.9 }}>
        <div>
          {#each s.backupGroups as g (g.kind)}
            <div class="b-group" transition:fold>
              <div class="b-head">
                <span class="b-kind">{REASON_NAME[g.kind] ? t(REASON_NAME[g.kind]) : g.kind}</span>
                {#if g.keep}<small>{t("the last {n} are kept", { n: g.keep })}</small>{/if}
              </div>
              <div class="backups">
                {#each g.items as b (b.path)}
                  <div class="b-row" transition:fold use:easeHeight>
                    <div class="backup" class:asking={s.confirmRestore === b.path || leaving === b.path}>
                      <span class="b-when">{when(b.at)}</span>
                      <span class="b-rest">
                        <span class="b-why">{b.version ? `${t("For {app} {version}", { app: APP_NAME, version: b.version })} · ` : ""}{b.kept_in_data ? `${t("in the data folder")} · ` : ""}{fileSize(b.bytes)}</span>
                        <span class="aswap">
                          {#if s.confirmRestore === b.path}
                            <span class="keyset" in:arrive={{ delay: 80, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }} onintrostart={keyboardIn} onoutrostart={() => (leaving = b.path)} onoutroend={() => leaving === b.path && (leaving = null)}>
                              <!-- (The keyboard comes to the safe choice; Keep mine gives it back to Restore….) -->
                              <button class="small" onclick={() => s.keepMine()}>{t("Keep mine")}</button>
                              <button class="small strong" onclick={() => s.restore(b.path)}>{t("Restore this")}</button>
                            </span>
                          {:else}
                            <!-- (Seen once the question is gone, and the row one line again.) -->
                            <span class="keyset" in:arrive={{ delay: 140, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }} onintrostart={(e) => s.keptRestore === b.path && keyboardIn(e)}><button class="small" onfocus={() => (s.keptRestore = null)} onclick={() => (s.confirmRestore = b.path)}>{t("Restore…")}</button></span>
                          {/if}
                        </span>
                      </span>
                    </div>
                  </div>
                {/each}
              </div>
            </div>
          {/each}
          <p class="note">{t("Restoring first backs up the notes you have now, so nothing is lost.")}</p>
        </div>
      </div>
    {/if}
  {/if}
</Part>
<Part key="archive" title={t("Archive and Trash")} bucket="archive">
  <!-- One row per tab of the Archive, its count beside it; a click opens the Archive on that tab
       (its Back comes here, to this part). -->
  <GoRow label={t("Archive")} count={store.archived.length || null} small={store.archived.length ? t("Notes put away, their reminders quiet.") : t("None yet. “Archive note” in a note’s menu puts it away without deleting it.")} onclick={() => store.openArchive("settings", "archive")} />
  <GoRow label={t("Trash")} count={store.trashed.length || null} small={store.trashed.length ? t("Deleted notes wait 30 days, then they’re gone for good.") : t("Empty. A deleted note waits there 30 days, then it’s gone for good.")} onclick={() => store.openArchive("settings", "trash")} />
</Part>
<Part key="computer" title={t("On this computer")} bucket="about">
  {#if inTauri}
    <div class="line" data-find="start">
      <span>{t("Bring in the notes from Windows Sticky Notes")}</span>
      <button class="small" onclick={() => s.importAgain()}>{t("Import")}</button>
    </div>
    {#if s.importMsg}<p class="note" transition:fold>{words(s.importMsg)}</p>{/if}
  {/if}
  <div class="line" data-find="about">
    <span>{t("Data folder")} <small class="path" data-tip={s.info?.dir ?? ""}>{s.info?.dir ?? ""}</small></span>
    <button class="small" onclick={() => s.openData()} disabled={!s.info}>{t("Open folder")}</button>
  </div>
  {#if s.openMsg}<p class="error" transition:fold>{words(s.openMsg)}</p>{/if}
</Part>
