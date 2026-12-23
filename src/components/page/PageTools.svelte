<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // At the right of a page's bar (3-page): Pin (a shortcut to it among the boards, pressed again to
  // take it off) and "⋯". In a narrow bar the pin is in the menu, so only "⋯" takes room.
  import Icon from "../Icon.svelte";
  import PageMenu, { type MenuLine } from "./PageMenu.svelte";
  import { store } from "../../lib/store.svelte";
  import { saveAsMarkdown } from "../../lib/markdownOut";
  import { kindLines } from "../../lib/kindLines.svelte";
  import { under } from "../../lib/kindsUi.svelte";
  import { pageMayGo, putPageOnWall } from "../../lib/wallTrip.svelte";
  import { t } from "../../lib/i18n.svelte";
  import type { Ref } from "../../lib/types";

  let { of, narrow = false, plain = false }: { of: Ref; narrow?: boolean; /** In the sheet's bar: as its other buttons. */ plain?: boolean } = $props();

  let pinned = $derived.by(() => {
    const at = store.thingOf(of)?.address;
    return at != null && store.markOf(at)?.pin != null;
  });
  /** Pinned, the last of them, or not any more. */
  const pin = () => void store.pin(of, pinned ? null : 1 + Math.max(0, ...store.marks.map((m) => m.pin ?? 0)));

  let more = $state<HTMLButtonElement>();
  let open = $state(false);
  /** A press on ⋯ while its menu is open closes it (the menu's own "click away"): the click that
   * follows mustn't open it again. */
  let closedAt = 0;
  /** A board's page that isn't on its own wall yet can be put there. */
  let wallOf = $derived("place" in of && pageMayGo(of.place) ? of.place : null);
  let lines = $derived<MenuLine[]>([
    ...(narrow ? [{ label: pinned ? t("Unpin") : t("Pin"), act: pin }] : []),
    ...kindLines(of).map((l) => ({ label: l.label, act: () => l.run(under(more!)) })),
    ...(wallOf != null ? [{ label: t("Put on the wall (menu)"), act: () => void putPageOnWall(wallOf!) }] : []),
    { label: t("Save as Markdown…"), act: () => void saveAsMarkdown(of) },
  ]);
  function toggle() {
    if (performance.now() - closedAt < 300) return;
    open = true;
  }
  function close(byKey: boolean) {
    open = false;
    closedAt = performance.now();
    if (byKey) more?.focus({ preventScroll: true });
  }
</script>

<div class="tools" class:plain>
  {#if !narrow}
    <button class="tool" class:on={pinned} aria-pressed={pinned} aria-label={t("Pin")} data-tip={pinned ? t("Unpin") : t("Pin")} onclick={pin}><Icon name="pin" size={15} /></button>
  {/if}
  <button class="tool" class:open bind:this={more} aria-label={t("Page options")} aria-haspopup="menu" aria-expanded={open} data-tip={open ? null : t("Page options")} onclick={toggle}><Icon name="more" size={16} /></button>
  {#if open}
    <div class="under"><PageMenu at={{ x: 0, y: 0, above: 0, room: 9999, seen: 0 }} {lines} label={t("Page options")} onClose={close} /></div>
  {/if}
</div>

<style>
  .tools {
    position: relative;
    flex: none;
    display: flex;
    gap: var(--s3);
    /* (To the header's right edge: a page's bar has no scroll bar to leave room for.) */
    margin: 0 calc(-1 * var(--gutter)) 0 auto;
  }
  /* (As Back and the path beside them: the same height, edge and shadow.) */
  .tool {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      background-color 0.15s,
      color 0.15s,
      border-color 0.15s;
  }
  .tool:hover,
  .tool.open {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .tool.on {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ground);
  }
  .plain {
    gap: var(--gap, 12px);
    margin: 0;
  }
  .plain .tool {
    border-color: transparent;
    border-radius: var(--r-md);
    background: transparent;
    box-shadow: none;
  }
  .plain .tool:hover,
  .plain .tool.open {
    border-color: transparent;
    background: var(--hover);
  }
  .plain .tool.on {
    background: var(--ink);
    border-color: var(--ink);
  }
  /* Its menu hangs from its right edge, over the page. */
  .under {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 40;
  }
  .under > :global(.menu) {
    left: auto !important;
    right: 0;
    transform-origin: calc(100% - 15px) 0;
  }
</style>
