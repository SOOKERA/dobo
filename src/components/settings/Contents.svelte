<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Layout A's contents: the update card when a new version is ready, then the eight pages as one
  // calm list in a card, each with its icon, its name, a quiet line of what it holds now
  // (settingsSummary.ts) and a chevron. A click opens the page. The update
  // card folds in when a version becomes ready while Settings is open, and away after.
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { awayCount } from "../../lib/awayCards.svelte";
  import { rovingList } from "../../lib/gridkeys";
  import { restartNow } from "../../lib/updates.svelte";
  import { APP_NAME } from "../../lib/app";
  import { fold } from "../../lib/motion";
  import { PAGES, type PageKey } from "../../lib/settingsNav";
  import { summaryOf, type SummaryInput } from "../../lib/settingsSummary";
  import { settingsState } from "../../lib/settingsState.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";

  let { onOpen }: { onOpen: (page: PageKey) => void } = $props();
  const s = settingsState();

  /** What the summaries read (each page takes what it needs). */
  let input = $derived<SummaryInput>({
    appearance: s.dm.mode,
    lang: i18n.lang,
    clock12: s.clock12,
    mode: store.win.mode === "floating" ? "floating" : "docked",
    side: store.win.side,
    onTop: store.win.float_on_top,
    width: s.width,
    preset: s.preset,
    screens: s.monitors.length,
    screen: s.screenNo,
    day: s.day,
    workOn: s.wh.on,
    rhythm: s.defaultPreset,
    calendarOpensOn: s.calOpenOn,
    shortcuts: store.shortcuts,
    lastBackup: s.lastBackup,
    backupAuto: store.settings.backup_auto !== false,
    archived: awayCount("archive"),
    trashed: awayCount("trash"),
    version: s.upd?.current || s.info?.version || "",
    update: s.updState,
    updateError: !!s.upd?.error,
    latest: s.upd?.latest ?? null,
    kind: s.info?.kind,
    // (The app's clock, which ticks: "Backed up today" turns to yesterday at midnight by itself.)
    now: +store.now,
  });
  let sums = $derived(Object.fromEntries(PAGES.map((p) => [p.key, summaryOf(p.key, input)])) as Record<PageKey, string>);
  /** `rovingList` two frames on: its first look (which rows show) reads a page already laid out,
   * never one being made (it laid all of Dobo out in the middle of Settings opening, 35–60 ms at
   * a slow CPU). Off the page (the warm-up), it never runs. */
  function roveSoon(el: HTMLElement) {
    let r: { destroy(): void } | undefined;
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => (r = rovingList(el)))));
    return { destroy: () => (cancelAnimationFrame(id), r?.destroy()) };
  }
</script>

<div class="contents">
  {#if s.updState === "ready"}
    <!-- (Its room, the 16 px under it too, opens and closes with it.) -->
    <div class="news" transition:fold>
      <div class="ca-card ca-news">
        <div class="ca-row">
          <span class="ca-ic strong" aria-hidden="true"><Icon name="sparkle" size={18} /></span>
          <span class="ca-txt">
            <span class="ca-name">{t("{app} {version} is ready", { app: APP_NAME, version: s.upd?.latest ?? "" })}</span>
            <span class="ca-sum">{t("It starts the next time {app} opens. Your notes are never touched.", { app: APP_NAME })}</span>
          </span>
          <button class="small strong" onclick={restartNow}>{t("Restart now")}</button>
        </div>
      </div>
    </div>
  {/if}
  <nav class="ca-card" aria-label={t("Settings pages")} data-grid use:roveSoon>
    {#each PAGES as p (p.key)}
      <button class="ca-row" data-page-row={p.key} onclick={() => onOpen(p.key)}>
        <span class="ca-ic" aria-hidden="true"><Icon name={p.icon} size={18} /></span>
        <span class="ca-txt">
          <span class="ca-name">{t(p.name)}</span>
          {#if sums[p.key]}<span class="ca-sum">{sums[p.key]}</span>{/if}
        </span>
        <span class="ca-chev" aria-hidden="true"><Icon name="chev-right" size={16} stroke={2} /></span>
      </button>
    {/each}
  </nav>
</div>

<style>
  .contents {
    padding-top: var(--s1);
  }
  .ca-card {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
  }
  .news {
    padding-bottom: var(--s4);
  }
  .ca-row {
    position: relative;
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: 60px;
    padding: var(--s2) var(--s3);
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  button.ca-row {
    cursor: pointer;
  }
  .ca-row + .ca-row::before {
    content: "";
    position: absolute;
    top: 0;
    left: calc(var(--s3) + 32px + var(--s3));
    right: 0;
    height: 1px;
    background: var(--line);
  }
  button.ca-row:hover {
    background: var(--hover);
  }
  .ca-row:first-child {
    border-radius: 11px 11px 0 0;
  }
  .ca-row:last-child {
    border-radius: 0 0 11px 11px;
  }
  .ca-row:only-child {
    border-radius: 11px;
  }
  .ca-ic {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: var(--r-md);
    background: var(--chip);
    color: var(--icon);
    display: grid;
    place-items: center;
  }
  .ca-ic.strong {
    background: var(--ink);
    color: var(--card);
  }
  .ca-txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ca-name {
    font-size: var(--t-lg);
    font-weight: 500;
    line-height: 20px;
    color: var(--ink);
  }
  .ca-sum {
    font-size: var(--t-sm);
    line-height: 16px;
    color: var(--muted);
    text-wrap: pretty;
  }
  .ca-chev {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    margin-right: -4px;
    color: var(--icon);
  }
  .ca-news .ca-row {
    min-height: 64px;
  }
</style>
