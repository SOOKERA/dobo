<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Calendar's bar, where a board's path bar is (the board's top that stays, App.svelte): ‹ Back
  // to the board as it was (Esc, Backspace, Alt+Left and the mouse's back button too), then where
  // you are, "All › Calendar" (the space showing: the Calendar shows all of it; on a narrow board
  // it gives its room to the rest), then the switch between its layouts, Agenda · Week (· Month
  // once it is built: agendaView.ts `LAYOUTS_BUILT`), the one showing on paper (Calendar K4).
  // At its end on a wide board, "n late" (shown only while some are): the Late lines, in a list
  // that opens under it (the narrow board's Agenda and Week have them on their Late card instead),
  // with what can be done with each and "Move all to today". It opens with the keyboard on its
  // first line (never on "Move all", one key from moving them all), as wide as the
  // bar lets it (French words take room) and never past the board's foot, the window resized or
  // not. Esc, a click outside it or the button again close it; it closes by itself once none is
  // late, the keyboard then on the day picked (calendarUi.svelte.ts `keysHome`).
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import LateList from "./LateList.svelte";
  import FilterMenu from "./FilterMenu.svelte";
  import ShowMenu from "./ShowMenu.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi, keysHome, leaveCalendar } from "../../lib/calendarUi.svelte";
  import { onlyChanges } from "../../lib/onlyChanges.svelte";
  import { keepPathSource, LAYOUTS_BUILT } from "../../lib/agendaView";
  import { calendarNames, type CalendarLayout } from "../../lib/calendarSettings";
  import type { AgendaSource } from "../../lib/agenda";
  import { pushLayer } from "../../lib/layers";
  import { closeOnLeave, modal } from "../../lib/modal";
  import { crumbIn, crumbOut, fadeQuick, pop } from "../../lib/motion";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { itemDrag } from "../../lib/itemdrag.svelte";
  import { quietOut } from "../../lib/shield";
  import { asideCorner } from "../../lib/cornerAside.svelte";

  let space = $derived(store.view === "all" ? t("All") : store.view === "work" ? t("Work") : t("Personal"));
  const names: Record<CalendarLayout, () => string> = { agenda: () => t("Agenda"), week: () => t("Week"), month: () => t("Month") };

  /** (Calendar K4) Under this width of the Calendar (CSS px), where you are gives its room to the
   * layouts' switch. */
  const NARROW_BAR = 520;
  let narrow = $derived(calendarUi.width > 0 && calendarUi.width < NARROW_BAR);
  // (Wider, where you are shows whole or not at all: cut short ("T… › Calendrier": French words,
  // "n late", a filter's name at the bar's end), it gives its room too (`tight`). Narrow, the
  // switch closes up; still too long for the bar (a 380 px window, French words, the menus at its
  // end), Back keeps only its arrow, its word in its tip and for screen readers. Seen again only
  // when what it holds or its width changes: one measure of the bar, never a loop. Calendar fix
  // F6: and once more when it has settled, "n late" faded out or the space's name swapped (a
  // measure while two names or a fading "n late" are there hid the path for good: `settled`).)
  let bare = $state(false);
  /** (The menus' width at the bar's end: a filter's name shows there on a wide Calendar.) */
  let menusW = $state(0);
  let settled = $state(0);
  const settle = () => settled++;
  $effect(() => {
    void [calendarUi.width, i18n.lang, lateShown, calendarUi.layout, store.view, menusW, settled];
    if (!calendarUi.shown) return void (bare = false);
    const f = requestAnimationFrame(() => {
      const b = barEl;
      if (!b) return;
      b.classList.remove("bare", "tight");
      const crumb = narrow ? null : b.querySelector<HTMLElement>(".space .crumb");
      const tight = !!crumb && crumb.scrollWidth > crumb.clientWidth + 0.5;
      b.classList.toggle("tight", tight);
      const over = (narrow || tight) && b.scrollWidth > b.clientWidth + 0.5;
      b.classList.toggle("bare", over);
      bare = over;
    });
    return () => cancelAnimationFrame(f);
  });

  // ---- "n late" ----
  let late = $derived(calendarUi.late);
  let lateShown = $derived(calendarUi.lateInBar && late.length > 0);
  let lateOpen = $state(false);
  // (Its list's Names and paths read through `onlyChanges`, smooth round G5: a day picked or a layout
  // chosen wakes none of its lines.)
  const lateNames = onlyChanges(() => calendarNames(store.settings));
  let pathsWere: AgendaSource | null = null;
  const latePaths = onlyChanges(() => (pathsWere = keepPathSource(pathsWere, calendarUi.source)));
  let barEl: HTMLElement;
  let lateBtn = $state<HTMLButtonElement>();
  let popEl = $state<HTMLElement>();
  /** As wide as it can be (900 px) within the bar, never past the board’s foot. */
  const POP_W = 900;
  let popW = $state(POP_W);
  let popH = $state(480);
  $effect.pre(() => {
    if (lateOpen && (!lateShown || !store.calendar.open)) {
      // (None late any more: the keyboard, when it was in the list, goes to the day picked.)
      const had = !!popEl?.contains(document.activeElement);
      lateOpen = false;
      if (had && store.calendar.open) void tick().then(keysHome);
    }
  });
  function fit() {
    if (!lateBtn?.isConnected) return;
    const bar = barEl.getBoundingClientRect();
    const b = lateBtn.getBoundingClientRect();
    const board = barEl.closest("[data-board-col]")?.getBoundingClientRect();
    popW = Math.min(POP_W, b.right - bar.left);
    popH = Math.max(160, (board ? board.bottom : window.innerHeight) - b.bottom - 6 - 16);
  }
  // (Calendar fix F3, When M2: a late line carried out of the list: the list goes, so the days
  // and the strip under it take the drop.)
  $effect(() => {
    const it = itemDrag.item;
    if (it && lateOpen && untrack(() => popEl?.querySelector(`[data-drop-of="${it.id}"]`))) lateOpen = false;
  });
  function toggleLate() {
    if (lateOpen) return void (lateOpen = false);
    fit();
    lateOpen = true;
  }
  $effect(() => {
    if (!lateOpen) return;
    const away = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (popEl?.contains(el) || lateBtn?.contains(el)) return;
      // (A day picked in its When calendar, which opens over the board, is still in it.)
      if (el.closest?.('[role="dialog"]')) return;
      lateOpen = false;
    };
    const popLayer = pushLayer(() => (lateOpen = false));
    window.addEventListener("pointerdown", away, true);
    // (The window or the board resized while it is open: its width and height again.)
    const ro = new ResizeObserver(() => untrack(fit));
    const board = barEl.closest("[data-board-col]");
    if (board) ro.observe(board);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
      ro.disconnect();
    };
  });
</script>

<nav class="bar calendar-bar" class:narrow aria-label={t("You are here")} bind:this={barEl}>
  <button class="back" aria-label={bare ? t("Back") : undefined} data-tip={t("Back")} data-tip-keys="Esc|Alt+Left|Backspace" onclick={leaveCalendar}>
    <Icon name="chev-left" size={15} stroke={2.2} /><span>{t("Back")}</span>
  </button>
  <div class="path">
    <!-- (The space's name changes in place when another space shows.) -->
    <span class="space">{#key space}<span class="crumb" in:crumbIn out:crumbOut onintroend={settle} onoutroend={settle}>{space}</span>{/key}</span>
    <span class="sep" aria-hidden="true">›</span>
    <span class="crumb now" aria-current="page">{t("Calendar")}</span>
  </div>
  <div class="layouts" role="group" aria-label={t("Calendar layouts")}>
    {#each LAYOUTS_BUILT as l (l)}
      <button class="layout" class:on={calendarUi.layout === l} aria-pressed={calendarUi.layout === l} onclick={() => store.setCalendarLayout(l)}>{names[l]()}</button>
    {/each}
  </div>
  {#if lateShown}
    <div class="late-at" use:quietOut transition:fadeQuick onoutroend={settle}>
      <button class="late" bind:this={lateBtn} aria-haspopup="dialog" aria-expanded={lateOpen} onclick={toggleLate}>
        <Icon name="hourglass" size={13} stroke={2.1} /><span>{t("{n} late", { n: late.length })}</span><span class="chev" class:open={lateOpen}><Icon name="chev-down" size={13} stroke={2.2} /></span>
      </button>
      {#if lateOpen}
        <!-- (`asideCorner`: the note sizes' A A A at the board's corner steps aside meanwhile.) -->
        <div
          class="pop menu-open"
          use:asideCorner
          role="dialog"
          aria-label={t("Late")}
          style:width={`${popW}px`}
          style:--pop-h={`${popH}px`}
          bind:this={popEl}
          use:quietOut
          transition:pop
          use:modal={{ trap: false, initial: () => popEl?.querySelector<HTMLElement>(".line .box"), restore: () => lateShown && !!lateBtn?.isConnected }}
          use:closeOnLeave={() => (lateOpen = false)}
          data-names={calendarNames(store.settings)}
        >
          <!-- (Once none is late, the lines as they were leave with it.) -->
          <LateList lines={calendarUi.lateShown} names={lateNames.now} paths={latePaths.now} variant="pop" />
        </div>
      {/if}
    </div>
  {/if}
  <!-- Calendar K2b (part B): which boards show, and how the lines show. -->
  <div class="menus" bind:clientWidth={menusW}><FilterMenu /><ShowMenu /></div>
</nav>

<style>
  /* (As the board's path bar: the same Back, the same soft backing for the path.) */
  .bar {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: 34px;
  }
  /* Calendar K4: on a narrow board, where you are gives its room to Back and the layouts (the
     header's Calendar button, filled, says it already). (By the Calendar's measured width, not a
     container: the "n late" list must stay over the Calendar.) */
  .bar.narrow {
    gap: var(--s2);
  }
  .bar.narrow .path,
  .bar:global(.tight) .path {
    display: none;
  }
  .bar.narrow .layout {
    padding: 0 6px;
  }
  .bar:global(.bare) .back {
    width: 30px;
    padding: 0;
    justify-content: center;
  }
  .bar:global(.bare) .back > span {
    display: none;
  }
  .back {
    flex: none;
    display: flex;
    align-items: center;
    gap: 3px;
    height: 30px;
    padding: 0 11px 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition: background-color 0.15s, color 0.15s, border-color 0.15s;
  }
  .back:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .path {
    flex: 0 1 auto;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 2px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    box-shadow: var(--card-shadow);
    white-space: nowrap;
  }
  .space {
    display: grid;
    min-width: 0;
  }
  .space > .crumb {
    grid-area: 1 / 1;
  }
  .crumb {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .sep {
    flex: none;
    font-size: var(--t-md);
    color: color-mix(in srgb, var(--ink) 34%, transparent);
  }
  .crumb.now {
    flex: none;
    font-family: var(--serif);
    font-size: 20px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--ink);
  }
  /* The layouts, as the header's chip of spaces: the one showing on paper. */
  .layouts {
    flex: none;
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 9px;
    background: var(--chip);
  }
  .layout {
    height: 26px;
    padding: 0 var(--s3);
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--soft);
    font-size: var(--t-md);
    cursor: pointer;
    transition: background-color 0.18s, color 0.18s;
  }
  .layout:hover {
    color: var(--ink);
  }
  .layout.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  /* Calendar K2b (part B): its menus at the bar's end, after "n late"; their cards hang from
     here, ending where the bar ends. */
  .menus {
    position: relative;
    flex: none;
    display: flex;
    gap: 6px;
    margin-left: auto;
  }
  .late-at + .menus {
    margin-left: 0;
  }
  /* "n late": as Back, on a card, in the late lines' red, at the bar's end; its list opens under
     it, from its right edge. */
  .late-at {
    position: relative;
    flex: none;
    margin-left: auto;
  }
  .late {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 30px;
    padding: 0 8px 0 10px;
    border: 1px solid color-mix(in srgb, var(--late-ink) 30%, var(--line));
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--late-ink);
    font-size: var(--t-md);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      background-color 0.15s,
      border-color 0.15s;
  }
  .late:hover,
  .late[aria-expanded="true"] {
    border-color: color-mix(in srgb, var(--late-ink) 55%, var(--line));
    background: color-mix(in srgb, var(--late-ink) 5%, var(--card));
  }
  .chev {
    display: grid;
    margin-left: 1px;
    transition: transform 0.26s var(--ease-out);
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .pop {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    max-width: calc(100vw - 32px);
    padding: 14px 8px 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 90% 0;
    text-align: left;
  }
  /* (Its lines scroll inside it when they are many: never past the board's foot.) */
  .pop :global(.lines) {
    max-height: calc(var(--pop-h) - 64px);
    overflow-y: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    .chev {
      transition: none;
    }
  }
</style>
