<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Settings › Your notes: Backups, Archive and Trash, Pictures and files (where they're kept, a
  // move, a folder away: lib/filesPlaceRow.svelte.ts), On this computer (Sticky Notes, the data
  // folder, everything saved as Markdown, the search index).
  import { tick, untrack } from "svelte";
  import Part from "./Part.svelte";
  import GoRow from "./GoRow.svelte";
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { awayCount } from "../../lib/awayCards.svelte";
  import { saveAllAsMarkdown } from "../../lib/markdownOut";
  import { inTauri } from "../../lib/backend";
  import { noticeText } from "../../lib/backups";
  import { takeFocus } from "../../lib/modal";
  import { arrive, easeHeight, fadeQuick, fold, leave } from "../../lib/motion";
  import { APP_NAME } from "../../lib/app";
  import { REASON_NAME, settingsState, when } from "../../lib/settingsState.svelte";
  import { fileSize, t, words } from "../../lib/i18n.svelte";
  import { driveOf, filesPlaceRow as fp, movedShare, placeSize } from "../../lib/filesPlaceRow.svelte";
  import { backupFilesAwayWords, forgetWords, lookingWords, lostWords, refusalWords, stuckWords } from "../../lib/filesPlaceWords";

  const s = settingsState();
  // (Pictures and files: fetched as Settings opens, with the rest, never at mount.)
  $effect(() => untrack(() => fp.load()));
  // (Settings closing: no question or refusal left for its next opening.)
  $effect(() => () => fp.reset());
  let place = $derived(fp.place);
  // Once the question closes, the keyboard goes back to the button that asked (Cancel, Esc), or
  // to the move's state (Move), never lost on the sheet.
  let chooseEl = $state<HTMLButtonElement>();
  let backEl = $state<HTMLButtonElement>();

  let stateEl = $state<HTMLElement>();
  $effect(() => {
    const to = fp.land;
    if (!to) return;
    untrack(() => (fp.land = null));
    void tick().then(() => {
      const usable = (el: HTMLButtonElement | undefined) => (el?.isConnected && !el.disabled ? el : undefined);
      const el = to === "state" ? (stateEl?.isConnected ? stateEl : usable(chooseEl)) : to === "back" ? (usable(backEl) ?? usable(chooseEl)) : usable(chooseEl);
      el?.focus({ preventScroll: true });
    });
  });

  /** A first page exists: boards are put away too, and everything can be saved as Markdown. */
  let grown = $derived(store.begun || store.awayBoards.length > 0);
  /** Everything being saved (or its folder being chosen). */
  let saving = $state(false);
  async function saveAll() {
    saving = true;
    await saveAllAsMarkdown();
    saving = false;
  }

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
    <span>{t("Back up every day")} <small>{t("A copy of your notes, their pictures and files; the last 14 are kept.")}</small></span>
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
                        <span class="b-why">{b.version ? `${t("For {app} {version}", { app: APP_NAME, version: b.version })} · ` : ""}{b.kept_in_data ? `${t("in the data folder")} · ` : ""}{b.files_away ? `${backupFilesAwayWords()} · ` : ""}{fileSize(b.bytes)}</span>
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
  <GoRow label={t("Archive")} count={awayCount("archive") || null} small={awayCount("archive") ? t(grown ? "What you put away, its reminders quiet." : "Notes put away, their reminders quiet.") : t("None yet. “Archive note” in a note’s menu puts it away without deleting it.")} onclick={() => store.openArchive("settings", "archive")} />
  <GoRow label={t("Trash")} count={awayCount("trash") || null} small={awayCount("trash") ? t(grown ? "What you delete waits 30 days, then it’s gone for good." : "Deleted notes wait 30 days, then they’re gone for good.") : t("Empty. A deleted note waits there 30 days, then it’s gone for good.")} onclick={() => store.openArchive("settings", "trash")} />
</Part>
<Part key="files" title={t("Pictures and files")} bucket="files">
  <!-- The folder as picked, or the default one (the data folder, named under On this computer).
       Choose… and Back to the default folder wait while a move runs or stopped, or while the
       folder is away (nothing can move from it: the lines below say why). -->
  <div class="line opts">
    <span>{t("Folder")} <small class="path" data-tip={place && !place.default ? place.path : ""}>{!place || place.default ? t("Default folder") : `\u200e${place.path}\u200e`}</small></span>
    <span class="keyset">
      <button class="small" bind:this={chooseEl} disabled={fp.busy || fp.state !== "none"} onclick={() => fp.choose()}>{t("Choose…")}</button>
      {#if place && !place.default && fp.state === "none"}<button class="link" bind:this={backEl} transition:fadeQuick disabled={fp.busy || !s.info} onclick={() => s.info && fp.back(s.info.dir)}>{t("Back to the default folder")}</button>{/if}
    </span>
  </div>
  <p class="note hint">{t("Where Dobo keeps your pictures and the files in your pages. Your notes themselves stay here.")}</p>
  {#if fp.refused != null && fp.refusedAt === "top"}<p class="note failed" transition:fold>{refusalWords(fp.refused)}</p>{/if}
  {#if fp.ask}
    {@const a = fp.ask}
    <!-- The question before a move (the keyboard comes to the safe choice, as a restore's). -->
    <div class="line opts place-ask" transition:fold>
      <span><span class="place-q">{t(a.copies ? "Copy {size} to {path}?" : "Move {size} to {path}?", { size: placeSize(a.bytes), path: a.path })}</span>{#if a.free != null}<small>{t(a.copies ? "{drive} has {size} free. You can keep working while it copies." : "{drive} has {size} free. You can keep working while it moves.", { drive: driveOf(a.path), size: placeSize(a.free) })}</small>{/if}</span>
      <span class="keyset">
        <button class="small" use:takeFocus onclick={() => fp.dismiss()}>{t("Cancel")}</button>
        <button class="small strong" onclick={() => fp.go()}>{a.copies ? t("Copy") : t("Move")}</button>
      </span>
    </div>
  {/if}
  {#if place && fp.state === "moving" && place.moving}
    {@const m = place.moving}
    <div class="place-state" tabindex="-1" bind:this={stateEl} transition:fold>
      <p class="place-lead" role="status">{t(m.copies ? "Copying to {path}… {done} of {total}" : "Moving to {path}… {done} of {total}", { path: m.to, done: placeSize(m.bytes_done), total: placeSize(m.bytes_total) })}</p>
      <div class="place-bar" aria-hidden="true"><span style:transform="scaleX({movedShare(m)})"></span></div>
      <p class="note">{t(m.copies ? "Each file is checked in its new place, and the folder they’re in now keeps them too. Quitting is safe: it carries on next time." : "Each file is checked in its new place before the old one is removed. Quitting is safe: it carries on next time.")}</p>
    </div>
  {:else if place && fp.state === "stuck" && place.stuck}
    {@const w = stuckWords(place.stuck)}
    <div class="place-state" tabindex="-1" bind:this={stateEl} transition:fold>
      {#if place.stuck.why === "away"}
        <p class="note"><Icon name="clock" size={14} /> <span>{w.said}</span></p>
        <!-- (The drive may never come back: the move can be given up, and the folder changed. Nothing
             is lost, the files stay where the notes find them.) -->
        <div class="line opts">
          <span><small>{w.next}</small></span>
          <button class="small" onclick={() => fp.cancel()}>{t("Cancel")}</button>
        </div>
      {:else}
        <p class="note failed">{w.said}</p>
        <div class="line opts">
          <span><small>{w.next}</small></span>
          <span class="keyset">
            {#if !place.stuck.switched}<button class="small" onclick={() => fp.cancel()}>{t("Cancel")}</button>{/if}
            <button class="small strong" onclick={() => fp.retry()}>{t("Try again")}</button>
          </span>
        </div>
      {/if}
    </div>
  {:else if place && fp.state === "looking"}
    <div class="place-state" tabindex="-1" bind:this={stateEl} transition:fold>
      <p class="note"><Icon name="clock" size={14} /> <span>{lookingWords(driveOf(place.path))}</span></p>
    </div>
  {:else if place && (fp.state === "away" || fp.state === "lost")}
    {@const lost = fp.state === "lost" ? lostWords(place.path) : null}
    {@const f = forgetWords()}
    <div class="place-state" tabindex="-1" bind:this={stateEl} transition:fold>
      <p class="note">
        <Icon name="clock" size={14} />
        {#if lost}<span>{lost.said} {lost.next}</span>
        {:else}<span><span class="place-lead">{t("{drive} isn’t connected.", { drive: driveOf(place.path) })}</span> {t("Pictures and files there show again when it’s back. New ones wait on this PC and move over then.")}</span>{/if}
      </p>
      {#if place.waiting > 0}<p class="note place-waiting">{t("Waiting on this PC: {n}", { n: place.waiting })}</p>{/if}
      <div class="line opts">
        <span><small>{f.says}</small></span>
        <button class="small" onclick={() => fp.forget()}>{f.button}</button>
      </div>
    </div>
  {/if}
  {#if fp.refused != null && fp.refusedAt === "state"}<p class="note failed" transition:fold>{refusalWords(fp.refused)}</p>{/if}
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
  <!-- Everything as Markdown files, in a folder chosen then (its button as wide as "Saving…"). -->
  {#if grown}
    <div class="line" data-find="markdown">
      <span>{t("Save everything as Markdown")} <small>{t("Your notes as plain files other apps can open, their pictures beside them, in a new folder. It isn’t a backup.")}</small></span>
      <button class="small" disabled={saving} onclick={saveAll}><span class="both"><span class:off={saving}>{t("Save…")}</span><span class:off={!saving}>{t("Saving… (Markdown)")}</span></span></button>
    </div>
  {/if}
  <!-- The search index: "Rebuilding…" until Rust says it's ready (the button keeps the width of
       its longer words). -->
  <div class="line" data-find="index">
    <span>{t("Rebuild the search index")} <small>{t("Search finds the words in your pages through an index kept beside your notes. Rebuild it if Search misses something you wrote.")}</small></span>
    <button class="small" disabled={fp.rebuilding} onclick={() => fp.rebuild()}><span class="both"><span class:off={fp.rebuilding}>{t("Rebuild")}</span><span class:off={!fp.rebuilding}>{t("Rebuilding…")}</span></span></button>
  </div>
</Part>
