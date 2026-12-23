<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K2b: how the Calendar's lines show, at the end of its bar (CalendarBar), after which
  // boards show (FilterMenu). Its card: the names beside each line (None · Note · Full path, the
  // full path by default, inside the line, the same in every layout), done tasks, a repeat's later
  // times. The same three settings as Settings › Calendar (calendarChoices.ts), saved as they are
  // picked. Esc, a click outside it or its button again close it; the keyboard goes back to its
  // button. Arrows move between the names (a row of radios: gridkeys.ts).
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import Seg from "../style/parts/Seg.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarNames, showDone, showRepeats } from "../../lib/calendarSettings";
  import { NAMES_CHOICES } from "../../lib/calendarChoices";
  import type { CalendarNames } from "../../lib/agenda";
  import { pushLayer } from "../../lib/layers";
  import { closeOnLeave, modal } from "../../lib/modal";
  import { pop } from "../../lib/motion";
  import { asideCorner } from "../../lib/cornerAside.svelte";
  import { t } from "../../lib/i18n.svelte";

  let open = $state(false);
  let btn = $state<HTMLButtonElement>();
  let popEl = $state<HTMLElement>();
  let names = $derived(calendarNames(store.settings));
  let options = $derived(NAMES_CHOICES.map(([key, label]) => ({ key, label: t(label) })));

  /** (As wide as 320 px, within the bar: it ends where the bar's menus end.) */
  let popW = $state(320);
  function toggle() {
    if (!open && btn) {
      const bar = btn.closest(".calendar-bar")?.getBoundingClientRect();
      const end = btn.closest(".menus")?.getBoundingClientRect().right ?? btn.getBoundingClientRect().right;
      if (bar) popW = Math.min(320, end - bar.left);
    }
    open = !open;
  }
  const close = () => (open = false);
  $effect.pre(() => {
    if (open && !store.calendar.open) untrack(close);
  });
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (popEl?.contains(el) || btn?.contains(el)) return;
      close();
    };
    const popLayer = pushLayer(close);
    window.addEventListener("pointerdown", away, true);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
</script>

<div class="at" data-show-menu>
  <button class="btn" class:open bind:this={btn} aria-haspopup="dialog" aria-expanded={open} aria-label={t("How lines show")} data-tip={open ? null : t("How lines show")} onclick={toggle}>
    <Icon name="eye" size={16} stroke={1.9} />
  </button>
  {#if open}
    <!-- (`asideCorner`: the note sizes' A A A at the board's corner steps aside meanwhile.) -->
    <div
      class="pop menu-open"
      use:asideCorner
      role="dialog"
      aria-label={t("How lines show")}
      style:width={`${popW}px`}
      bind:this={popEl}
      transition:pop
      use:modal={{ trap: false, initial: () => popEl?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]'), restore: () => !!btn?.isConnected }}
      use:closeOnLeave={close}
    >
      <div class="names">
        <span class="title">{t("Names on each line")}</span>
        <Seg value={names} {options} label={t("Names on each line")} onPick={(k: CalendarNames) => void store.setSetting("calendar_names", k)} />
      </div>
      <label class="check">
        <span>{t("Show done tasks")}</span>
        <input type="checkbox" checked={showDone(store.settings)} onchange={(e) => void store.setSetting("calendar_show_done", e.currentTarget.checked)} />
        <span class="sw" aria-hidden="true"></span>
      </label>
      <label class="check">
        <span>{t("Show a repeat’s later times")}</span>
        <input type="checkbox" checked={showRepeats(store.settings)} onchange={(e) => void store.setSetting("calendar_show_repeats", e.currentTarget.checked)} />
        <span class="sw" aria-hidden="true"></span>
      </label>
    </div>
  {/if}
</div>

<style>
  .at {
    flex: none;
    display: flex;
  }
  /* As the bar's Back, its mark alone. */
  .btn {
    width: 30px;
    height: 30px;
    padding: 0;
    display: grid;
    place-items: center;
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
  .btn:hover,
  .btn.open {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .btn:active {
    transform: scale(0.96);
  }
  .pop {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    padding: 12px 6px 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 95% 0;
    text-align: left;
  }
  .names {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 0 10px 12px;
    border-bottom: 1px solid var(--line);
    margin-bottom: 4px;
  }
  .title {
    font-size: var(--t-md);
    color: var(--ink);
  }
  /* A setting on or off (as Settings' switches). */
  .check {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 40px;
    padding: 4px 10px;
    border-radius: var(--r-md);
    font-size: var(--t-md);
    line-height: 1.35;
    color: var(--ink);
    cursor: pointer;
  }
  .check:hover {
    background: var(--hover);
  }
  .check input {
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
  .check input:checked + .sw {
    background: var(--ink);
  }
  .check input:checked + .sw::after {
    transform: translateX(14px);
  }
  .check input:focus-visible + .sw {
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
