<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K2b-a: a Calendar line's menu (a right-click on it, Shift+F10 or the Menu key on it):
  // the board's own task menu (ItemMenu: When, Repeat, Reminder or Deadline, History…, Add a
  // step, Copy text, Make it an idea, Delete), "Show on its board" first. Its time's calendar and
  // a repeat's History take its place, as on the board, Back returning to it. A repeat's later
  // times and its history are the same task: their menu is its live one's.
  // Over the whole Calendar (App.svelte, at the window's top, at the notes' size): a day's card,
  // a Month's cell or the "n late" list it was opened from never cuts it.
  import ItemMenu from "../ItemMenu.svelte";
  import RepeatHistory from "../RepeatHistory.svelte";
  import WhenCalendar from "../WhenCalendar.svelte";
  import { store } from "../../lib/store.svelte";
  import { closeLineMenu, lineUi, rowBox, showOnBoard } from "../../lib/calendarLines.svelte";
  import { placeUi } from "../../lib/placeUi.svelte";
  import { wallsFor } from "../../lib/wallTrip.svelte";

  let m = $derived(lineUi.menu);
  /** (Its task as the board has it now: a time set in it shows at once.) */
  let item = $derived(m ? (store.items.find((x) => x.id === m!.item.id) ?? null) : null);
  // (Its task gone (deleted, from here or elsewhere), or the Calendar closed: it goes too.)
  $effect(() => {
    if (m && (!item || !store.calendar.open)) closeLineMenu();
  });

  // The menu and its History or its When calendar take each other's place (as ItemRow's): the one
  // leaving steps aside, then the other comes in; the keyboard on the line's box meanwhile, so
  // either one closing gives it back there.
  let card = $state<"history" | "calendar" | null>(null);
  let backFrom = $state<"history" | "calendar" | null>(null);
  let swapDir = 0;
  const swapping = () => swapDir;
  function swapTo(to: "history" | "calendar" | null) {
    if (m) rowBox(m.row)?.focus({ preventScroll: true });
    backFrom = to ? null : card;
    swapDir = to ? 1 : -1;
    card = to;
    // (Once both have started.)
    setTimeout(() => (swapDir = 0));
  }
  // (Its line lit while it is open, as a board line under its menu: marked on it alone.)
  $effect(() => {
    const li = m ? document.querySelector(`li.line[data-cal-row="${m.row}"]`) : null;
    li?.setAttribute("data-menu-open", "");
    return () => li?.removeAttribute("data-menu-open");
  });
  /** (The line it was opened for: still known once it has closed, for "Add a step".) */
  let row = "";
  let keys = false;
  // (Each opening starts on the menu.)
  $effect.pre(() => {
    if (m) (row = m.row), (keys = m.keys);
    card = null;
    backFrom = null;
  });
  function close() {
    card = null;
    closeLineMenu();
  }
  // (The Wall W1c: its note put on a wall of its space, the picker in the menu's place. Never an
  // Inbox line's, nor a tour sample's: they are on no wall.)
  let note = $derived(item ? store.notes.find((n) => n.id === item!.note_id) : undefined);
  let canWall = $derived(!!note && wallsFor(note));
  function putOnWall() {
    const n = note;
    const at = m?.at;
    closeLineMenu();
    if (n && at) placeUi.openPicker({ x: at.x, y: at.y }, { wall: n.id });
  }
  function addStep() {
    closeLineMenu();
    if (row) lineUi.edit = { row, mode: "step", keys };
  }
</script>

{#if m && item}
  <div class="cal-menu" style:zoom={store.zoom}>
    {#key m}
      {#if card === null}
        <ItemMenu {item} at={m.at} onClose={close} onAddStep={addStep} swap={swapping} {backFrom} onHistory={() => swapTo("history")} onCalendar={() => swapTo("calendar")} onShow={() => showOnBoard(item!)} onWall={canWall ? putOnWall : undefined} />
      {:else if card === "history" && item.repeat}
        <RepeatHistory {item} at={m.at} swap={swapping} onBack={() => swapTo(null)} onClose={close} />
      {:else if card === "calendar"}
        <WhenCalendar {item} at={m.at} swap={swapping} onBack={() => swapTo(null)} onClose={close} />
      {/if}
    {/key}
  </div>
{/if}

<style>
  /* (Its menu placed in it at the pointer, `atPointer`, from its top left corner; as wide as
     anything, its height none: nothing of its own takes a click. Its width tells the notes' size,
     cardPlace `zoomOf`.) */
  .cal-menu {
    position: absolute;
    left: 0;
    top: 0;
    width: 100px;
    height: 0;
    z-index: 60;
  }
</style>
