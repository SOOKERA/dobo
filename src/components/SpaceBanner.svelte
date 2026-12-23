<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A reminder whose note wasn't showing (store.onRing, placeNav.ts `ringPlan`):
  // "Switched to Work for this reminder · Back to Personal" (Work hours board), "Switched to Work
  // › Website…" when its board opened too, "Opened Website for this reminder · Back to Acme" in the
  // same space. While words are being typed in a note or a line, nothing changes under them:
  // "A reminder on Website · Show it".
  import { store } from "../lib/store.svelte";
  import { mainBoardName } from "../lib/places";
  import { noteTitle } from "../lib/names";
  import { card } from "../lib/motion";
  import { around, t } from "../lib/i18n.svelte";
  import type { SpaceView } from "../lib/types";

  const names = { work: "Work", personal: "Personal", all: "All" } as const;
  /** A place's name as the banner says it (null: the main board of the reminder's space). */
  const placeName = (id: number | null) => (id == null ? null : (store.places.find((p) => p.id === id)?.name ?? null));
  /** What was open in a view, by name: a board or folder, else the view's own name. */
  const wasName = (v: SpaceView, id: number | null) => placeName(id) ?? (v === "all" ? t("All") : mainBoardName(v));

  let words = $derived.by(() => {
    const b = store.banner;
    if (!b) return null;
    // (Its note waits in the Inbox, or is a board's own: its page is offered, under its own name.)
    const own = b.page == null ? undefined : store.notes.find((n) => n.id === b.page);
    if (own) return { text: t("A reminder on {place}"), where: noteTitle(own), button: t("Show it"), run: () => store.showBanner() };
    const board = b.placeChanged ? (placeName(b.at) ?? mainBoardName(b.space)) : null;
    const where = b.spaceChanged ? (board && b.at != null ? `${mainBoardName(b.space)} › ${board}` : t(names[b.space])) : (board ?? mainBoardName(b.space));
    // ("On" a board, "in" a space: Work, when it's the other space's main board.)
    if (b.kind === "offer") return { text: b.spaceChanged && !(board && b.at != null) ? t("A reminder in {place}") : t("A reminder on {place}"), where, button: t("Show it"), run: () => store.showBanner() };
    if (b.spaceChanged) return { text: t("Switched to {space} for this reminder").replace("{space}", "{place}"), where, button: t("Back to {space}", { space: t(names[b.back]) }), run: () => void store.bannerBack() };
    return { text: t("Opened {place} for this reminder"), where, button: t("Back to {space}", { space: wasName(b.view, b.prev) }), run: () => void store.bannerBack() };
  });
  let parts = $derived(words ? around(words.text, "{place}") : ["", ""]);
</script>

{#if store.banner && words}
  <div class="banner" role="status" transition:card|global>
    <span class="text">{parts[0]}<b>{words.where}</b>{parts[1]}</span>
    <button data-tip={words.button} data-tip-cut onclick={words.run}>{words.button}</button>
  </div>
{/if}

<style>
  .banner {
    margin: var(--s3) var(--s6) 0;
    padding: 10px var(--s3);
    display: flex;
    align-items: center;
    gap: 10px;
    border-radius: 10px;
    background: var(--card);
    border: 1px solid var(--line);
    font-size: var(--t-md);
    flex-shrink: 0;
  }
  .text {
    flex: 1;
    min-width: 0;
    color: var(--soft);
  }
  b {
    color: var(--ink);
    font-weight: 600;
  }
  /* (A long place name shortens the button, never the message: at most half the row.) */
  button {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--card);
    font-size: var(--t-sm);
    font-weight: 500;
    cursor: pointer;
  }
  button:hover {
    background: var(--hover);
  }
</style>
