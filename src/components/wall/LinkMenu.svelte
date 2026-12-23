<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A thread's menu (a right-click or a double-click on it), drawn at 100 % in the Wall's menus
  // layer: what it says (Then, an arrow; or just a line: only a thread between two notes may say
  // Then), "Remind me when it’s next" (a Then thread's; what it does comes with the wake, W3b), a
  // word on it, and taking it off (Del). Each change is ONE Undo step ("Thread changed",
  // "Thread removed"). Opened at the pointer, the keyboard goes to the menu itself; from the keyboard (Shift+F10,
  // the Menu key: W5), under the thread, to the kind picked.
  import Icon from "../Icon.svelte";
  import { pushLayer } from "../../lib/layers";
  import { closeOnLeave, modal } from "../../lib/modal";
  import { pop } from "../../lib/motion";
  import { keyName, t } from "../../lib/i18n.svelte";
  import { atPointer, type Point } from "../../lib/rightclick.svelte";
  import type { WallLink, WallLinkKind } from "../../lib/types";
  import { flipSwitch } from "../../lib/wallThreads";

  let {
    link,
    at,
    byKey = false,
    then: canThen,
    onClose,
    onKind,
    onRemind,
    onWord,
    onRemove,
  }: {
    link: WallLink;
    at: Point | null;
    /** Opened from the keyboard (Shift+F10, the Menu key): the keyboard on the kind picked. */
    byKey?: boolean;
    /** It joins two notes (it may say Then). */
    then: boolean;
    onClose: () => void;
    onKind: (kind: WallLinkKind) => void;
    /** The switch flipped: false, refused (the switch shows what is stored again). */
    onRemind: (on: boolean) => unknown;
    /** Its word typed in place, at its middle. */
    onWord: () => void;
    onRemove: () => void;
  } = $props();
  const motion = { y: -4 };
  let menuEl: HTMLDivElement;

  $effect(() => {
    const away = (e: PointerEvent) => {
      if (!menuEl.contains(e.target as Node)) onClose();
    };
    const popLayer = pushLayer(onClose);
    window.addEventListener("pointerdown", away, true);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
  const run = (f: () => void) => () => {
    onClose();
    f();
  };
</script>

<div
  class="menu"
  use:atPointer={{ at, motion }}
  transition:pop|global={motion}
  bind:this={menuEl}
  role="dialog"
  aria-label={t("Thread options")}
  tabindex="-1"
  use:modal={{ initial: () => (at && !byKey ? menuEl : menuEl?.querySelector<HTMLElement>("[aria-checked='true']")), trap: false }}
  use:closeOnLeave={onClose}
>
  <div class="kinds" role="radiogroup" aria-label={t("Thread")}>
    <button class="item" role="radio" aria-checked={link.kind === "then"} aria-disabled={!canThen} data-tip={canThen ? null : t("Only between two notes")} onclick={() => canThen && link.kind !== "then" && onKind("then")}>
      <Icon name="thread" size={15} /><span class="text">{t("Then (an arrow)")}</span>
      {#if link.kind === "then"}<span class="check"><Icon name="check" size={14} stroke={2.2} /></span>{/if}
    </button>
    <button class="item" role="radio" aria-checked={link.kind === "line"} onclick={() => link.kind !== "line" && onKind("line")}>
      <Icon name="minus" size={15} /><span class="text">{t("Just a line")}</span>
      {#if link.kind === "line"}<span class="check"><Icon name="check" size={14} stroke={2.2} /></span>{/if}
    </button>
  </div>
  <div class="divider"></div>
  {#if link.kind === "then"}
    <!-- (What it does comes with the wake, W3b: the switch is kept with the thread meanwhile.) -->
    <label class="item check-row">
      <Icon name="bell" size={15} /><span class="text">{t("Remind me when it’s next")}</span>
      <input type="checkbox" checked={link.remind} onchange={(e) => void flipSwitch(e.currentTarget, onRemind, () => link.remind)} />
      <span class="sw" aria-hidden="true"></span>
    </label>
  {/if}
  <button class="item" onclick={run(onWord)}><Icon name="words" size={15} /><span class="text">{link.label ? t("Edit the word") : t("Add a word on it")}</span><span class="keys">F2</span></button>
  <div class="divider"></div>
  <button class="item danger" onclick={run(onRemove)}><Icon name="close" size={15} /><span class="text">{t("Remove the thread")}</span><span class="keys">{keyName("Del")}</span></button>
</div>

<style>
  .menu {
    position: absolute;
    outline: none;
    top: 0;
    left: 0;
    width: 288px;
    z-index: 30;
    padding: var(--s3);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 0 0;
    cursor: default;
  }
  .divider {
    height: 1px;
    margin: var(--s3) calc(-1 * var(--s3)) 6px;
    background: var(--line);
  }
  /* Each line: its mark, its words, then what is on its right (a check, a switch, its key). */
  .item {
    position: relative;
    width: 100%;
    height: 36px;
    padding: 0 var(--s2);
    border: 0;
    border-radius: 7px;
    background: transparent;
    display: flex;
    align-items: center;
    gap: var(--s2);
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .item:hover {
    background: var(--hover);
  }
  .item > :global(svg) {
    flex: none;
    color: var(--icon);
  }
  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* (The kind it says: a soft ground, as the mock-up's, and a check.) */
  .item[aria-checked="true"] {
    background: var(--chip);
  }
  .check {
    display: grid;
    place-items: center;
    color: var(--ink);
  }
  .item[aria-disabled="true"] {
    cursor: default;
    color: var(--muted);
  }
  .item[aria-disabled="true"]:hover {
    background: transparent;
  }
  .item[aria-disabled="true"] > :global(svg) {
    opacity: 0.55;
  }
  .item.danger {
    color: var(--late-ink);
  }
  .keys {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  /* A switch, as the Calendar's "How lines show" has; its words may take two lines (French). */
  .check-row {
    height: auto;
    min-height: 36px;
    padding-block: 7px;
  }
  .check-row .text {
    white-space: normal;
    text-wrap: balance;
    line-height: 1.3;
  }
  .check-row input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .sw {
    width: 36px;
    height: 22px;
    flex-shrink: 0;
    border-radius: 11px;
    background: var(--edge);
    position: relative;
    transition: background-color 0.2s;
  }
  .sw::after {
    content: "";
    position: absolute;
    left: 3px;
    top: 3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--card);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
    transition: transform 0.25s var(--ease-out);
  }
  .check-row input:checked + .sw {
    background: var(--ink);
  }
  .check-row input:checked + .sw::after {
    transform: translateX(14px);
  }
  .check-row input:focus-visible + .sw {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .sw,
    .sw::after {
      transition: none;
    }
  }
</style>
