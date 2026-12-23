<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Late lines: still to do, their time passed, oldest first (a repeat once: its live time),
  // with what can be done with each: Today (its hour if it is still ahead, else the next whole
  // hour), Tomorrow (its hour), Pick a day… (the When card: its day, time, reminder or deadline and repeat at once), and, from
  // two lines, "Move all to today" for all of them at once: ONE Undo each time (store.moveLate). A
  // repeat stays one line: only its live time moves, its rule going on from there, as anywhere
  // else. Its box ticks it, as on the board.
  // Two looks: `card`, the Late card first in the Agenda's list (a narrow board), its actions
  // under the line; `pop`, the bar's "n late" on a wide board, a line each, its actions at its
  // end in its path's place.
  // The keyboard never falls off the list: a line it was on gone (moved, ticked, given a day), it
  // goes to the line now in its place, else the one before; none left, the parent gives it to the
  // Calendar's day picked (calendarUi.svelte.ts `keysHome`). A key held down never runs its
  // buttons again and again.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import AgendaRow from "./AgendaRow.svelte";
  import WhenCard from "../WhenCard.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi, focusCalm, keysHome } from "../../lib/calendarUi.svelte";
  import { onlyChanges } from "../../lib/onlyChanges.svelte";
  import { sliceAway } from "../../lib/awayWork";
  import { lateTo, linesIn, LATE_FIRST, LATE_SLICE } from "../../lib/agendaView";
  import type { AgendaLine, AgendaSource, CalendarNames } from "../../lib/agenda";
  import type { Point } from "../../lib/rightclick.svelte";
  import type { Item } from "../../lib/types";
  import { fold, reduced } from "../../lib/motion";
  import { quietLines } from "../../lib/lineCrowd";
  import { drawnOnce } from "../../lib/drawnOnce";
  import type { CalendarLayout } from "../../lib/calendarSettings";
  import { isUnreachable, NOT_OFF } from "../../lib/shield";
  import { t } from "../../lib/i18n.svelte";
  import { lineWords } from "../../lib/lineWords";

  // (`layout`: the layout whose Late card it is; none for the bar's "n late", which shows only
  // with its layout.)
  let { lines, names, paths, room = 0, variant = "card", layout }: { lines: AgendaLine[]; names: CalendarNames; paths: AgendaSource; room?: number; variant?: "card" | "pop"; layout?: CalendarLayout } = $props();

  let pop = $derived(variant === "pop");
  /** (The time its lines say their day by, read through `onlyChanges`: smooth round G5. Its
   * layout's, held while another one shows: the two Late cards out of sight no longer say each
   * line's day again every minute. Last smoothness round, calendar L4.) */
  const nowOf = onlyChanges(() => (layout ? calendarUi.nowOf(layout) : calendarUi.now));
  let rootEl: HTMLElement;

  // ---- Many coming at once: a slice a frame ----
  // (Fix F5: an Undo of "Move all to today" brings a hundred late lines back at once: those shown
  // stay, the new ones come `LATE_FIRST` at once and `LATE_SLICE` more each frame, in their places,
  // so no frame makes them all. The count in the title, and Move all, are for all of them.)
  // (Last smoothness round: those of a slice arrive as they are, below what shows, never folding
  // in, however few (`quietLines`); the bar's "n late" opens with `POP_FIRST` of them, the rest
  // the next frames, while it is still fading in.)
  /** The bar's list: lines drawn as it opens, then each frame. */
  const POP_FIRST = 8;
  /** The lines' keys as last drawn. */
  let had = new Set<string>();
  /** Another frame's slice (the new lines given at once: `LATE_FIRST`, then `LATE_SLICE` a frame). */
  let more = $state(0);
  let linesWas: AgendaLine[] | null = null;
  let shown = $derived.by(() => {
    void more;
    const fresh = lines !== linesWas;
    linesWas = lines;
    if (!fresh) quietLines();
    return linesIn(lines, had, fresh ? (pop && !had.size ? POP_FIRST : LATE_FIRST) : pop ? POP_FIRST : LATE_SLICE);
  });
  $effect(() => {
    had = new Set(shown.map((l) => l.key));
    if (shown.length >= lines.length) return;
    // (App-wide fix round, speed M11: out of sight, in idle moments, in turn with the other lists',
    // lib/awayWork.ts.)
    if (!calendarUi.shown) return sliceAway(() => (more += 1));
    const f = requestAnimationFrame(() => (more += 1));
    return () => cancelAnimationFrame(f);
  });

  function move(l: AgendaLine, to: "today" | "tomorrow") {
    void store.moveLate([{ it: l.item, due: lateTo(l.at, store.now, to) }], to === "today" ? "Moved to today" : "Moved to tomorrow");
  }
  function moveAll() {
    const now = store.now;
    void store.moveLate(
      lines.map((l) => ({ it: l.item, due: lateTo(l.at, now, "today") })),
      "Moved to today",
    );
  }

  // ---- The keyboard, its line gone ----
  /** The lines in the list now (not those leaving it: `inert` as they fold away). */
  const liveLines = () => (rootEl?.isConnected && !isUnreachable(rootEl) ? [...rootEl.querySelectorAll<HTMLElement>(`.lines > .line${NOT_OFF}`)] : []);
  /** Nowhere: on the page itself, or on something leaving it. */
  function lost() {
    const a = document.activeElement;
    return !a || a === document.body || !a.isConnected || isUnreachable(a);
  }
  /** The keyboard on the line now `i`-th (the one after the line gone), else the last one, else
   * the Calendar's day picked. */
  function keysTo(i: number) {
    const live = liveLines();
    const box = live[Math.min(i, live.length - 1)]?.querySelector<HTMLElement>(".box");
    // (Once the page is laid out: full-audit fix F2, speed M12.)
    if (box) focusCalm(() => (box.isConnected ? box : null));
    else keysHome();
  }
  $effect.pre(() => {
    void lines;
    untrack(() => {
      const a = document.activeElement;
      const li = a && rootEl?.contains(a) ? a.closest<HTMLElement>(".lines > .line") : null;
      const at = li ? liveLines().indexOf(li) : -1;
      if (at >= 0) void tick().then(() => lost() && keysTo(at));
    });
  });
  /** (A key held down: its repeats never press a button again, nor the next one there.) */
  function held(e: KeyboardEvent) {
    if (e.repeat && (e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).closest?.("button")) e.preventDefault();
  }

  // ---- Pick a day… (the When card, under the button; a repeat moves this occurrence only) ----
  let picking = $state.raw<Item | null>(null);
  let pickAt = $state.raw<Point | null>(null);
  let pickBtn: HTMLElement | null = null;
  /** (The line as the board has it now: its time changed elsewhere while it is open shows.) */
  let pickItem = $derived(picking ? (store.items.find((x) => x.id === picking!.id) ?? picking) : null);
  /** About the When card's height: a line too low on the board to show it whole under its
   * button first has the board scrolled up that much. */
  const CARD_H = 470;
  async function pickDay(e: MouseEvent, l: AgendaLine) {
    const b = e.currentTarget as HTMLElement;
    if (picking?.id === l.item.id) return close();
    pickBtn = b;
    pickLine = liveLines().indexOf(b.closest<HTMLElement>(".line")!);
    heldId = l.item.id;
    const sc = pop ? null : b.closest<HTMLElement>(".scroll");
    if (sc) {
      // (Never so far that the line goes under the board's top that stays.)
      const q = b.getBoundingClientRect();
      const lineTop = (b.closest(".line") ?? b).getBoundingClientRect().top;
      const v = sc.getBoundingClientRect();
      const top = Math.max(v.top, sc.closest("[data-board-col]")?.querySelector(".top.on")?.getBoundingClientRect().bottom ?? v.top) + 12;
      const need = Math.min(q.bottom + 4 + CARD_H * (store.zoom || 1) - (v.bottom - 8), lineTop - top, sc.scrollHeight - sc.clientHeight - sc.scrollTop);
      if (need > 1) {
        sc.scrollBy({ top: need, behavior: reduced() ? "auto" : "smooth" });
        await new Promise<void>((done) => {
          const t = setTimeout(done, 450);
          sc.addEventListener("scrollend", () => (clearTimeout(t), done()), { once: true });
        });
        if (heldId !== l.item.id) return;
      }
    }
    const r = b.getBoundingClientRect();
    // (Under the button, from its left edge; with no room for it there, ending at its right edge.)
    const right = b.closest("[data-board-col]")?.getBoundingClientRect().right ?? window.innerWidth;
    pickAt = { x: r.left + 300 * (store.zoom || 1) <= right - 8 ? r.left : r.right, y: r.bottom + 4 };
    picking = l.item;
  }
  /** The line whose day is being picked: its actions stay open under it meanwhile. */
  let heldId = $state<number | null>(null);
  /** (Where its line was in the list.) */
  let pickLine = -1;
  function close() {
    // (Once: closed already when its line left the list, then by its own Set.)
    if (!picking && heldId == null) return;
    picking = null;
    heldId = null;
    // (The keyboard back on its button; its line gone (given its day), on the line now in its
    // place.)
    const b = pickBtn?.isConnected && !isUnreachable(pickBtn) ? pickBtn : null;
    pickBtn = null;
    if (!rootEl?.contains(document.activeElement) && !lost()) return;
    if (b) b.focus({ preventScroll: true });
    else keysTo(Math.max(0, pickLine));
  }

  // (Its line gone from the list while it is open (done from its notification, given a time
  // elsewhere): the card goes with it, never setting a day on what the line has become.)
  $effect(() => {
    const p = picking;
    if (p && !lines.some((l) => l.item.id === p.id)) untrack(close);
  });
  // (Fix F7, when M4: the Calendar closed under it (Ctrl+Shift+A): it goes too, never left open,
  // unseen, taking the next Esc on the board.)
  $effect(() => {
    if (!store.calendar.open && picking) untrack(close);
  });

  // ---- The path's room on one line: as wide as the actions that take its place ----
  let endW = $state(0);
  function measureEnd(node: HTMLElement) {
    const ro = new ResizeObserver(() => {
      const a = node.querySelector<HTMLElement>(".end .acts");
      if (a?.offsetWidth) endW = a.offsetWidth;
    });
    ro.observe(node);
    return { destroy: () => ro.disconnect() };
  }
</script>

<!-- (Each button names its line for a screen reader: "Today: “Call the bank”".) -->
{#snippet acts(l: AgendaLine)}
  <button class="act strong" aria-label={t("{what}: “{text}”", { what: t("Today"), text: lineWords(l.item) })} onclick={() => move(l, "today")}>{t("Today")}</button>
  <button class="act" aria-label={t("{what}: “{text}”", { what: t("Tomorrow"), text: lineWords(l.item) })} onclick={() => move(l, "tomorrow")}>{t("Tomorrow")}</button>
  <button class="act" data-item-menu={l.item.id} aria-haspopup="dialog" aria-expanded={picking?.id === l.item.id} aria-label={t("{what}: “{text}”", { what: t("Pick a day…"), text: lineWords(l.item) })} onclick={(e) => pickDay(e, l)}>{t("Pick a day…")}</button>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (only a held key's repeats, kept from its buttons) -->
<section class="late" class:pop class:card={!pop} aria-label={t("Late")} tabindex="-1" bind:this={rootEl} onkeydown={held}>
  <div class="head">
    <h3 class="title"><span class="name">{t("Late")}</span><span class="date">{t("{n} not done, their time has passed", { n: lines.length })}</span></h3>
    {#if pop && lines.length > 1}
      <button class="all" onclick={moveAll}><Icon name="calendar" size={14} stroke={2} /><span>{t("Move all to today")}</span></button>
    {/if}
  </div>
  {#if pop}
    <ul class="lines inline" use:measureEnd>
      {#each shown as l (l.key)}
        <AgendaRow line={l} {names} room={endW} {paths} late inline actions={acts} held={heldId === l.item.id} now={nowOf.now} />
      {/each}
    </ul>
  {:else}
    <ul class="lines" use:drawnOnce={{ sel: "li.line" }}>
      {#each shown as l (l.key)}
        <AgendaRow line={l} {names} {room} {paths} late actions={acts} held={heldId === l.item.id} now={nowOf.now} />
      {/each}
    </ul>
    <!-- (One line alone: its own Today says it.) -->
    {#if lines.length > 1}
      <button class="foot" transition:fold={{ duration: 200 }} onclick={moveAll}><Icon name="calendar" size={14} stroke={2} /><span>{t("Move all to today")}</span></button>
    {/if}
  {/if}
  {#if pickItem}
    <!-- (Calendar K3: the When card, everything a time has; a repeat moves this occurrence only.) -->
    <WhenCard item={pickItem} text={lineWords(pickItem)} start={pickItem.due_at ?? store.now.getTime()} at={pickAt} opener={`[data-item-menu="${pickItem.id}"]`} onClose={close} onSet={(w) => store.reschedule(picking ?? pickItem!, w, "Time set", true)} />
  {/if}
</section>

<style>
  .late {
    position: relative;
    outline: none;
  }
  /* On the Agenda's list: a card as the days are. */
  .late.card {
    padding: 12px 8px 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--card-shadow);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin: 0 0 4px;
    padding: 0 var(--s2);
  }
  /* (Its name whole, on one line; the sentence after it, or under it when it can't be whole there.) */
  .title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--s2);
    margin: 0;
    font-weight: 400;
  }
  .name {
    flex: none;
    white-space: nowrap;
    font-family: var(--serif);
    font-size: 19px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--late-ink);
  }
  .date {
    min-width: 0;
    font-size: var(--t-sm);
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lines {
    margin: 0;
    padding: 0;
  }
  /* (Smooth round G5, S17: on the card, a line far out of sight is neither laid out nor painted
     until it nears, as the Agenda's days: a hundred late lines made every switch to the Agenda or
     the Week, and each change in them, paint the whole card. Around a big change only (a switch,
     the opening: CalendarView `far`; at rest every line is drawn, for screen readers), and only
     once drawn, at the height it was drawn at (lib/drawnOnce.ts): a line never drawn counted at a
     guess, and the view jumped as it came in, scrolling up (breakage fix round, calendar M1). Its
     focus rings and its actions are inside its own padding: nothing is cut.) */
  .late.card .lines > :global(li.line) {
    contain-intrinsic-size: auto 64px;
  }
  :global(.layouts[data-far]) .late.card .lines > :global(li.line[data-drawn]:not([data-kept])) {
    content-visibility: auto;
  }
  /* On one line each: the columns every line shares (box, day and time, dot, words, path). */
  .lines.inline {
    display: grid;
    grid-template-columns: auto auto auto minmax(0, 1fr) auto;
  }
  /* What can be done with a line: Today first (filled), then Tomorrow and Pick a day…, as the
     When card's buttons. */
  .act {
    height: 28px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.15s,
      border-color 0.15s,
      transform 0.15s var(--ease-out);
  }
  .act:hover {
    border-color: color-mix(in srgb, var(--ink) 22%, var(--line));
  }
  .act:active {
    transform: scale(0.96);
  }
  /* (Under a line on the Late card: a little closer, so the three stay on one line in a narrow
     window.) */
  .card .act {
    padding: 0 10px;
  }
  .act.strong {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--ground);
  }
  .act.strong:hover {
    background: color-mix(in srgb, var(--ink) 86%, var(--ground));
  }
  /* "Move all to today": at the card's foot, quiet, as an "+ Add" line; in the bar's list, a
     button at its head. */
  .foot {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 2px 0 0;
    padding: 5px var(--s2);
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    font-size: var(--t-md);
    cursor: pointer;
    transition:
      background-color 0.15s,
      color 0.15s;
  }
  .foot:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .all {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: border-color 0.15s;
  }
  .all:hover {
    border-color: color-mix(in srgb, var(--ink) 22%, var(--line));
  }
  .all:active,
  .foot:active {
    transform: scale(0.97);
  }
</style>
