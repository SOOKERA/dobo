<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Calendar K2b: which boards the Calendar shows, at the end of its bar (CalendarBar). Its button:
  // its mark, edged in the ink while some boards are left out, and on a wide Calendar the filter's
  // name ("Boards picked" when not saved); every board, its mark alone (the bar has much to hold).
  // Its name for a screen reader always says what shows. It opens a card under it:
  // - Show: every board (the default), each saved filter (with how many of this view's boards it
  //   shows; its ⋯: Rename, Delete), and the boards picked without saving while they show. Picking
  //   one is remembered for the view showing (Work, Personal and All each have theirs).
  // - The boards, as the tree has them (each space's main board first, its Inbox with it), with how
  //   many lines with a time each has; those with none are left out (said under the list). A box
  //   ticked with a saved filter showing changes it at once; with every board showing, it starts
  //   boards picked. A folder ticked takes the boards put in it later too. One Tab stop for the
  //   boxes, the arrows between them (gridkeys.ts `rovingList`).
  // - "Save as a new filter…" (not while every board shows: Every board is that already): named
  //   in place (Enter keeps it, Esc lets it go); it shows then.
  // Each change is one Undo (store.editCalendarFilters). Esc, a click outside it or its button
  // again close it; the keyboard goes back to its button. Arrows move between its choices (a row
  // of radios, a list of boxes: gridkeys.ts).
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import NameField from "../places/NameField.svelte";
  import Menu, { type MenuItem } from "../style/parts/Menu.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { timedCounts } from "../../lib/agenda";
  import { calendarFilters, newFilterId, type CalendarFilter, type Selection } from "../../lib/calendarSettings";
  import { boardsShown, checkRows, deleteChange, filterNameProblem, holdsOtherSpace, pickChange, renameChange, saveChange, tickChange, ticksShown, type CheckRow, type FilterChange } from "../../lib/calendarFilterEdit";
  import { mainBoardName } from "../../lib/places";
  import { roving, rovingList } from "../../lib/gridkeys";
  import { pushLayer } from "../../lib/layers";
  import { closeOnLeave, modal } from "../../lib/modal";
  import { fold, pop } from "../../lib/motion";
  import { asideCorner } from "../../lib/cornerAside.svelte";
  import { t, type Key } from "../../lib/i18n.svelte";

  let open = $state(false);
  let btn = $state<HTMLButtonElement>();
  let popEl = $state<HTMLElement>();
  let filters = $derived(calendarFilters(store.settings));
  let sel = $derived(store.calendarSelection);
  let picked = $derived(sel != null && typeof sel === "object");
  let current = $derived(typeof sel === "string" ? filters.find((f) => f.id === sel) : undefined);
  let name = $derived(sel == null ? t("Every board") : current ? current.name : t("Boards picked"));

  // ---- What it lists (only while it is open) ----
  let counts = $derived(open ? timedCounts(store.calendarSource) : new Map<string, number>());
  let ticks = $derived(open ? ticksShown(store.settings, store.view, store.places) : null);
  let list = $derived(ticks ? checkRows(store.places, store.view, ticks, counts) : { rows: [] as CheckRow[], hidden: 0 });
  let other = $derived(current && store.view !== "all" && holdsOtherSpace(current, store.places, store.view));
  let spaceName = $derived(mainBoardName(store.view === "personal" ? "personal" : "work"));
  const shown = (f: CalendarFilter) => boardsShown(f.id, filters, store.places, store.view);
  /** The boards' head: a saved filter's name as it was typed, in the head's capitals' place
   * (Calendar fix F6: the person's own words are never shouted). */
  const NAME_AT = "\u{E000}";
  let head = $derived.by((): [string, string, string] => {
    if (sel == null) return [t("Boards"), "", ""];
    if (!current) return [t("Boards picked"), "", ""];
    const [a, b = ""] = t("Boards in “{name}”", { name: NAME_AT }).split(NAME_AT);
    return [a, current.name, b];
  });

  // ---- Its size: the button's mark alone but for a filter on a wide Calendar; the card never past
  // the board's foot ----
  /** (The Calendar's width, CalendarView's measure: from it, the bar has room for a filter's name.) */
  const WORDS_FROM = 820;
  let narrow = $derived(sel == null || calendarUi.width < WORDS_FROM);
  let popH = $state(480);
  /** (As wide as 340 px, within the bar: it ends where the bar's menus end.) */
  let popW = $state(340);
  function fit() {
    if (!btn?.isConnected) return;
    const b = btn.getBoundingClientRect();
    const bar = btn.closest(".calendar-bar")?.getBoundingClientRect();
    const end = btn.closest(".menus")?.getBoundingClientRect().right ?? b.right;
    if (bar) popW = Math.min(340, end - bar.left);
    const board = btn.closest("[data-board-col]")?.getBoundingClientRect();
    // (The note sizes' A A A at the board's corner steps aside while it is open, `asideCorner`: down
    // to the board's foot, as the "n late" list.)
    popH = Math.max(200, (board ? board.bottom : window.innerHeight) - b.bottom - 6 - 16);
  }

  // ---- Open, closed ----
  function toggle() {
    if (open) return close();
    fit();
    open = true;
  }
  function close() {
    open = false;
    naming = null;
    more = null;
  }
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
    const ro = new ResizeObserver(() => untrack(fit));
    const board = btn?.closest("[data-board-col]");
    if (board) ro.observe(board);
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
      ro.disconnect();
    };
  });

  // ---- Changes (each one Undo) ----
  const edit = (change: FilterChange | null, label: Key) => store.editCalendarFilters(change, label);
  function pick(s: Selection) {
    void edit(pickChange(store.settings, store.view, s), "Filter changed");
  }
  function tickRow(r: CheckRow) {
    void edit(tickChange(store.settings, store.view, r.key, r.state !== "on", store.places), "Filter changed");
  }

  // ---- Naming: a new filter, or one renamed ----
  /** "new": the new filter's name being typed; else the id of the one renamed. */
  let naming = $state<"new" | string | null>(null);
  let problem = $state("");
  const uid = `filter-${Math.random().toString(36).slice(2, 8)}`;
  const problemOf = (n: string, except?: string) => {
    const p = filterNameProblem(filters, n, except);
    return p ? t(p.key, p.name != null ? { name: p.name } : undefined) : "";
  };
  /** The keyboard on a filter's radio (once it shows). */
  async function onRadio(id: string) {
    await tick();
    popEl?.querySelector<HTMLElement>(`[data-filter="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }
  async function saveNew(n: string): Promise<boolean> {
    if (!n.trim()) {
      naming = null;
      return true;
    }
    if (problemOf(n)) return false;
    const id = newFilterId(filters);
    await edit(saveChange(store.settings, store.view, n, id, store.places), "Filter saved");
    naming = null;
    void onRadio(id);
    return true;
  }
  async function saveRename(f: CalendarFilter, n: string): Promise<boolean> {
    if (!n.trim()) {
      naming = null;
      void onRadio(f.id);
      return true;
    }
    if (problemOf(n, f.id)) return false;
    await edit(renameChange(store.settings, f.id, n), "Filter renamed");
    naming = null;
    void onRadio(f.id);
    return true;
  }
  function cancelNaming() {
    const was = naming;
    naming = null;
    problem = "";
    if (was === "new") void tick().then(() => popEl?.querySelector<HTMLElement>(".save")?.focus({ preventScroll: true }));
    else if (was) void onRadio(was);
  }

  // ---- A filter's ⋯ ----
  let more = $state<{ f: CalendarFilter; anchor: DOMRect } | null>(null);
  let moreItems = $derived.by((): MenuItem[] => {
    const f = more?.f;
    if (!f) return [];
    return [
      { icon: "rename", label: t("Rename"), run: () => ((naming = f.id), (problem = "")) },
      { icon: "trash", label: t("Delete…"), danger: true, run: () => void remove(f) },
    ];
  });
  async function remove(f: CalendarFilter) {
    await edit(deleteChange(store.settings, f.id), "Filter deleted");
    store.showToast(() => t("Filter “{name}” deleted", { name: f.name }), { label: () => t("Undo"), run: () => void store.undo() });
    await tick();
    popEl?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
  }

  /** (What is wrong with a name, said under its field: brought into the card's sight once it has
   * unfolded, Calendar fix F6 (before, it was measured at 0 px high and stayed under the card's
   * edge). The card alone scrolls, never the Calendar under it.) */
  function reveal(node: HTMLElement) {
    if (!popEl) return;
    const over = node.getBoundingClientRect().bottom + 8 - popEl.getBoundingClientRect().bottom;
    if (over > 0) popEl.scrollTop += over;
  }
  const checked = (r: CheckRow) => (r.state === "on" ? "true" : r.state === "some" ? "mixed" : "false");
  const rowLabel = (r: CheckRow) => (r.kind === "folder" ? `${r.name}, ${t("Folder")}` : `${r.name}, ${t("{n} lines with a time", { n: r.count })}`);
</script>

<div class="at" data-filter-menu>
  <button
    class="btn"
    class:narrow
    class:on={sel != null}
    bind:this={btn}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-label={t("Boards shown: {name}", { name })}
    data-tip={narrow && !open ? t("Boards shown: {name}", { name }) : null}
    onclick={toggle}
  >
    <Icon name="filter" size={15} stroke={2.1} />{#if !narrow}<span class="label">{name}</span>{/if}<span class="chev" class:open><Icon name="chev-down" size={13} stroke={2.2} /></span>
  </button>
  {#if open}
    <!-- (`asideCorner`: the note sizes' A A A at the board's corner steps aside meanwhile.) -->
    <div
      class="pop menu-open"
      use:asideCorner
      role="dialog"
      aria-label={t("Boards shown: {name}", { name })}
      style:--pop-h={`${popH}px`}
      style:width={`${popW}px`}
      bind:this={popEl}
      transition:pop
      use:modal={{ trap: false, initial: () => popEl?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]'), restore: () => !!btn?.isConnected }}
      use:closeOnLeave={close}
    >
      <p class="head" id="{uid}-show">{t("Show")}</p>
      <div class="picks" role="radiogroup" aria-labelledby="{uid}-show" use:roving>
        <div class="pick" class:on={sel == null}>
          <button role="radio" aria-checked={sel == null} onclick={() => pick(null)}><span class="ring" aria-hidden="true"></span><span class="name">{t("Every board")}</span></button>
        </div>
        {#each filters as f (f.id)}
          <div class="pick" class:on={sel === f.id} transition:fold={{ duration: 220 }}>
            {#if naming === f.id}
              <span class="ring" aria-hidden="true"></span>
              <span class="field">
                <NameField value={f.name} placeholder={t("Filter name")} label={t("Rename “{name}”", { name: f.name })} problem={(n) => problemOf(n, f.id)} onProblem={(w) => (problem = w)} onSave={(n) => saveRename(f, n)} onCancel={cancelNaming} describedby="{uid}-problem" />
              </span>
            {:else}
              <button role="radio" aria-checked={sel === f.id} data-filter={f.id} onclick={() => pick(f.id)}
                ><span class="ring" aria-hidden="true"></span><span class="name">{f.name}</span><span class="n">· {t("{n} boards", { n: shown(f) })}</span></button
              >
              <button class="more" aria-label={t("“{name}”: rename or delete", { name: f.name })} aria-haspopup="menu" aria-expanded={more?.f.id === f.id} onclick={(e) => (more = { f, anchor: e.currentTarget.getBoundingClientRect() })}><Icon name="more" size={15} /></button>
            {/if}
          </div>
        {/each}
        {#if picked}
          <div class="pick on" transition:fold={{ duration: 220 }}>
            <button role="radio" aria-checked="true"><span class="ring" aria-hidden="true"></span><span class="name">{t("Boards picked")}</span></button>
          </div>
        {/if}
      </div>
      {#if naming && naming !== "new" && problem}<p class="problem" id="{uid}-problem" transition:fold={{ duration: 180 }} onintroend={(e) => reveal(e.currentTarget)}>{problem}</p>{/if}
      <hr />
      <p class="head" id="{uid}-boards">{head[0]}{#if head[1]}<span class="typed">{head[1]}</span>{head[2]}{/if}</p>
      <ul class="boxes" data-grid aria-labelledby="{uid}-boards" use:rovingList>
        {#each list.rows as r (r.key)}
          <li class:main={r.kind === "main"} style:--depth={r.depth} transition:fold={{ duration: 200 }}>
            <button role="checkbox" aria-checked={checked(r)} aria-label={rowLabel(r)} onclick={() => tickRow(r)}>
              <span class="fbox" class:on={r.state === "on"} class:some={r.state === "some"} aria-hidden="true"
                >{#if r.state === "on"}<Icon name="check" size={10} stroke={3.4} />{:else if r.state === "some"}<span class="dash"></span>{/if}</span
              >
              <span class="icon" aria-hidden="true"><Icon name={r.kind === "folder" ? "folder" : "board"} size={14} stroke={1.7} /></span>
              <span class="name">{r.name}</span>
              {#if r.kind !== "folder" && r.count}<span class="n" aria-hidden="true">{r.count}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
      {#if other && current}<p class="note">{shown(current) ? t("Only its {space} boards show here.", { space: spaceName }) : t("“{name}” has no {space} boards.", { name: current.name, space: spaceName })}</p>{/if}
      {#if list.hidden}<p class="note">{t("{n} boards with nothing timed aren’t listed", { n: list.hidden })}</p>{/if}
      <!-- (Every board showing: nothing to save, Every board is that already.) -->
      {#if sel != null || naming === "new"}
      <div class="foot" transition:fold={{ duration: 200 }}>
        {#if naming === "new"}
          <span class="field new">
            <NameField placeholder={t("Filter name")} label={t("Name of the new filter")} problem={(n) => problemOf(n)} onProblem={(w) => (problem = w)} onSave={saveNew} onCancel={cancelNaming} describedby="{uid}-problem" />
          </span>
        {:else}
          <button class="save" onclick={() => ((naming = "new"), (problem = ""))}>{t("Save as a new filter…")}</button>
        {/if}
        {#if current && naming !== "new"}<span class="kept">{t("Changes to it are kept")}</span>{/if}
      </div>
      {/if}
      {#if naming === "new" && problem}<p class="problem" id="{uid}-problem" transition:fold={{ duration: 180 }} onintroend={(e) => reveal(e.currentTarget)}>{problem}</p>{/if}
      {#if more}
        <Menu items={moreItems} anchor={more.anchor} label={more.f.name} onClose={() => (more = null)} />
      {/if}
    </div>
  {/if}
</div>

<style>
  /* (Its card hangs from the bar's menus, CalendarBar: both menus' cards end at the bar's end.) */
  .at {
    flex: none;
    display: flex;
  }
  /* As the bar's Back: on a card. Some boards left out: its edge and mark in the ink. */
  .btn {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    max-width: 220px;
    padding: 0 8px 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font-size: var(--t-md);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: var(--card-shadow);
    transition:
      background-color 0.15s,
      color 0.15s,
      border-color 0.15s;
  }
  .btn.narrow {
    gap: 3px;
    padding: 0 6px 0 8px;
  }
  /* (The bar too long even so, Back down to its arrow (CalendarBar `bare`: a 380 px window in
     French): its mark alone, as the eye button beside it, Calendar fix F6.) */
  :global(.calendar-bar.bare) .btn.narrow {
    width: 30px;
    padding: 0;
    justify-content: center;
  }
  :global(.calendar-bar.bare) .btn.narrow .chev {
    display: none;
  }
  .btn :global(svg) {
    flex: none;
  }
  .btn:hover,
  .btn[aria-expanded="true"] {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .btn.on {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 34%, var(--line));
  }
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chev {
    display: grid;
    color: var(--muted);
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
    max-height: var(--pop-h);
    overflow-y: auto;
    padding: 10px 6px 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 90% 0;
    text-align: left;
  }
  .head {
    margin: 0 0 4px;
    padding: 0 10px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  /* (A filter's name in the head: as it was typed.) */
  .typed {
    letter-spacing: 0.02em;
    text-transform: none;
  }
  hr {
    margin: 8px 4px 10px;
    border: 0;
    border-top: 1px solid var(--line);
  }
  /* A filter: its radio, its name, how many boards; its ⋯ at the end (on the one showing, and
     on hover or with the keyboard on it). */
  .pick {
    display: flex;
    align-items: center;
    min-height: 34px;
    border-radius: var(--r-md);
    transition: background-color 0.15s;
  }
  .pick:hover,
  .pick.on {
    background: var(--hover);
  }
  .pick > :global(.ring) {
    margin: 0 10px 0 10px;
  }
  [role="radio"] {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  [role="radio"][aria-checked="true"] {
    font-weight: 600;
  }
  .ring {
    flex: none;
    width: 16px;
    height: 16px;
    border: 1.5px solid var(--box);
    border-radius: 50%;
    display: grid;
    place-items: center;
    transition: border-color 0.18s;
  }
  .ring::after {
    content: "";
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ink);
    transform: scale(0);
    transition: transform 0.2s var(--ease-out);
  }
  [aria-checked="true"] > .ring {
    border-color: var(--ink);
  }
  [aria-checked="true"] > .ring::after {
    transform: scale(1);
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .n {
    flex: none;
    font-size: var(--t-sm);
    font-weight: 400;
    color: var(--muted);
    white-space: nowrap;
  }
  .more {
    flex: none;
    width: 30px;
    height: 30px;
    margin-right: 2px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    display: grid;
    place-items: center;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s, background-color 0.15s, color 0.15s;
  }
  .pick:hover .more,
  .pick.on .more,
  .more:focus-visible,
  .more[aria-expanded="true"] {
    opacity: 1;
  }
  .more:hover {
    color: var(--ink);
    background: var(--hover);
  }
  .field {
    flex: 1;
    min-width: 0;
    display: flex;
    padding-right: 8px;
  }
  .field.new {
    flex: 1 1 180px;
    padding: 0 0 0 4px;
  }
  /* The boards: a box each, as the tree has them (folders' boards a step in). */
  .boxes {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .boxes li.main:not(:first-child) {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  [role="checkbox"] {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 9px;
    height: 30px;
    padding: 0 12px 0 calc(10px + var(--depth, 0) * 20px);
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
    transition: background-color 0.15s;
  }
  [role="checkbox"]:hover {
    background: var(--hover);
  }
  [role="radio"]:focus-visible,
  [role="checkbox"]:focus-visible,
  .more:focus-visible,
  .save:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  /* (As the Calendar's lines: the same box, filled with the ink when ticked. Its own class: a
     `:hover .box` rule here had every line's box on the page restyled as the pointer entered a
     note, the browser keeping one list of such parts for the whole page. Smooth S13.) */
  .fbox {
    flex: none;
    width: 16px;
    height: 16px;
    border: 1.5px solid var(--box);
    border-radius: 4px;
    color: var(--card);
    display: grid;
    place-items: center;
    transition:
      background-color 0.18s,
      border-color 0.18s,
      transform 0.18s var(--ease-out);
  }
  [role="checkbox"]:hover .fbox {
    border-color: var(--ink);
  }
  [role="checkbox"]:active .fbox {
    transform: scale(0.88);
  }
  .fbox.on,
  .fbox.some {
    background: var(--ink);
    border-color: var(--ink);
  }
  .dash {
    width: 8px;
    height: 2px;
    border-radius: 1px;
    background: var(--card);
  }
  .icon {
    flex: none;
    display: grid;
    color: var(--muted);
  }
  [role="checkbox"] .n {
    margin-left: auto;
    padding-left: 8px;
  }
  .note {
    margin: 6px 0 0;
    padding: 0 12px;
    font-size: var(--t-sm);
    line-height: 1.4;
    color: var(--muted);
  }
  .problem {
    margin: 2px 0 0;
    padding: 0 12px;
    font-size: var(--t-sm);
    line-height: 1.4;
    color: var(--late-ink);
  }
  /* (Kept at the card's foot while its boards scroll, so Save is always in reach: Calendar fix
     F6. Over the card's own bottom padding, which it covers.) */
  .foot {
    position: sticky;
    bottom: -8px;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    margin: 10px 0 -8px;
    padding: 10px 4px 8px;
    border-top: 1px solid var(--line);
    background: var(--card);
  }
  .foot + .problem {
    margin-top: 10px;
  }
  .save {
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: var(--ink);
    color: var(--ground);
    font-size: var(--t-sm);
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s;
  }
  .save:hover {
    background: color-mix(in srgb, var(--ink) 86%, var(--ground));
  }
  .save:focus-visible {
    box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--focus-ring);
  }
  .kept {
    margin-left: auto;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  @media (prefers-reduced-motion: reduce) {
    .chev,
    .ring::after {
      transition: none;
    }
  }
</style>
