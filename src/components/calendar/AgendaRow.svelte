<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script module lang="ts">
  // (One canvas for every line's path: its parts measured in their own font, never laid out.)
  let pen: CanvasRenderingContext2D | null = null;
  const sizes = new Map<string, number>();
  /** (Each line's own id, for what its box says.) */
  let made = 0;
  /** The line (on one line) whose actions take clicks now (`arm`), by its id: one at a time. */
  let armedLine = $state<string | null>(null);
  /** (The one line waiting to be armed, and its timer: one at a time too, so no line needs a
   * teardown of its own. Calendar fix F3: a Month's hundreds of lines each had one.) */
  let armTimer: ReturnType<typeof setTimeout> | undefined;
  let armFor: string | null = null;
  function width(text: string, font: string): number {
    const k = font + "|" + text;
    let w = sizes.get(k);
    if (w == null) {
      pen ??= document.createElement("canvas").getContext("2d");
      if (!pen) return text.length * 6;
      pen.font = font;
      w = pen.measureText(text).width;
      if (sizes.size > 4000) sizes.clear();
      sizes.set(k, w);
    }
    return w;
  }
</script>

<script lang="ts">
  // One line of the Agenda: its checkbox, its time, a dot in its note's colour (grey for the
  // Inbox), its words with their marks, then where it lives, left to right ("Work › Clients ›
  // Acme › Website"; Names in the Calendar's menu, the full path by default). A deadline's words
  // are bold with an hourglass; a repeat bears its mark; done, struck and faded; late, its time in
  // red. Read-only ones (a repeat's later times, a time from its history, one ticked and waiting
  // for its next day) have a dashed box that does nothing, and say why; a step paused under a task
  // that is done is quieter. The checkbox ticks as on the board (one Undo).
  // A path too long for the line folds its middle ("Work › … › Acme › Website", whole on hover).
  // On the Late card, the line's day goes before its path, in red ("Thu 3 · Hub"), and what can
  // be done with it (`actions`: Today, Tomorrow, Pick a day…) opens under its words while the
  // pointer rests on it or the keyboard is in it. `inline` (the bar's "n late" list, on a wide
  // board): all on one line, its day before its time, its words, then its path at the end, where
  // its actions show in turn.
  // `slip` (Calendar K5: a Month's day): on a slip in its note's colour (grey for the Inbox), its
  // edge in that colour (dashed for a repeat; a deadline outlined all round, in red when late),
  // its box, then its time and its words running on together (they wrap: every word shows), and
  // where it lives as a second quiet line in it.
  // (Calendar fix F3: its path is drawn for every choice of Names at once, the Calendar's
  // `data-names` picking with CSS (rowParts.ts), so a change of Names redraws no line; its marks
  // stay with its last word.)
  import type { Snippet } from "svelte";
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { calendarUi } from "../../lib/calendarUi.svelte";
  import { linePath, type AgendaLine, type AgendaSource, type CalendarNames } from "../../lib/agenda";
  import { lineWords } from "../../lib/lineWords";
  import { fitPath, lastWord, pathSpans } from "../../lib/rowParts";
  import { armBy, boxState, lateDay } from "../../lib/agendaView";
  import { swatchOf } from "../../lib/palette";
  import { look } from "../../lib/look.svelte";
  import { hhmm } from "../../lib/time";
  import { repeatLabel } from "../../lib/repeat";
  import { fold } from "../../lib/motion";
  import { crowdFold, FEW_FOLDS } from "../../lib/lineCrowd";
  import { dateFmt, i18n, t } from "../../lib/i18n.svelte";
  // Calendar K3: a line that can be moved is carried to another day (dropZone.svelte.ts); it shows
  // faded while carried, and while its slip waits on a day for its When card.
  import { carryLine, isCarried } from "../../lib/dropZone.svelte";
  // Calendar K2b-a: a click edits its words in place, a right-click opens its menu.
  import LineEdit from "./LineEdit.svelte";
  import { editLine, lineEdited, lineUi, openLineMenu, tickLine } from "../../lib/calendarLines.svelte";
  import { fromKeys } from "../../lib/rightclick.svelte";
  import { itemDrag } from "../../lib/itemdrag.svelte";

  // (`room`: the width its words have, the list's: AgendaList measures it once for all its lines.
  // `paths`: what its place is read from, the list's.)
  let {
    line,
    names,
    paths,
    room = 0,
    late = false,
    inline = false,
    actions,
    held = false,
    slip = false,
    now,
  }: { line: AgendaLine; names: CalendarNames; paths: AgendaSource; room?: number; late?: boolean; inline?: boolean; actions?: Snippet<[AgendaLine]>; held?: boolean; slip?: boolean; now?: number } = $props();

  let box = $derived(boxState(line));
  /** (The Inbox's own lines: it has no colour. A note waiting there has its own.) */
  let grey = $derived(line.inbox && line.note.title === "Inbox");
  let tone = $derived(grey ? null : look.dark ? swatchOf(line.note, store.custom).dark : swatchOf(line.note, store.custom).light);
  let dot = $derived(tone ? tone.dot : "var(--box)");
  // (Week-month M1: a late deadline's slip outlined in red: worked out here, an inline colour
  // beats any rule.)
  let edge = $derived(line.deadline && line.late ? "var(--late-ink)" : dot);
  let place = $derived(linePath(paths, line, lineWords));
  /** Its words, its link's name with them (its own words alone are what is edited). */
  let said = $derived(lineWords(line.item));
  /** Its full path; the note's parts from `noteFrom`. */
  let parts = $derived([...place.where, ...place.note]);
  let noteFrom = $derived(place.where.length);
  /** (Smooth round G5, S19.) Its fold in or out; none when many lines come or go in the same
   * change ("Move all to today", its Undo): they come and go as a block (lib/lineCrowd.ts). None
   * either while the Calendar slides in, or its layout is out of sight or switching (breakage fix
   * round, calendar M2). */
  const lineFold = crowdFold(fold, FEW_FOLDS, calendarUi);
  // (`now`: the Late list's, read through `onlyChanges` (smooth round G5): a day picked or a layout
  // chosen wakes none of its lines.)
  let when = $derived(late ? lateDay(line.at, new Date(now ?? calendarUi.now)) : "");
  let time = $derived(hhmm(new Date(line.at)));
  let boxTip = $derived.by(() => {
    switch (box) {
      case "tick":
        return line.done ? t("Not done") : t("Done");
      case "past":
        return t("Done");
      case "waiting":
        // (The day in a sentence: « Revient le mardi 15 décembre ».)
        return t("Back on {day}", { day: dateFmt({ weekday: "long", day: "numeric", month: "long" }).format(new Date(line.opensAt ?? line.at)) });
      case "later":
        return t("You can tick it on its day");
      case "paused":
        return t("Paused: its task is done");
    }
  });
  let marks = $derived([line.deadline ? t("Deadline") : "", line.repeat && line.item.repeat ? repeatLabel(line.item.repeat) : ""].filter(Boolean).join(" · "));

  // ---- The path, folded to its room ----
  const FONT = `400 12px "Inter Variable", "Segoe UI", sans-serif`;
  const LAST = `500 12px "Inter Variable", "Segoe UI", sans-serif`;
  // (A slip's path is a size smaller.)
  const SLIP_FONT = `400 11px "Inter Variable", "Segoe UI", sans-serif`;
  const SLIP_LAST = `500 11px "Inter Variable", "Segoe UI", sans-serif`;
  // (Folded to its room as the full path and as the note alone, both drawn: `pathSpans`. Too long
  // even folded: its last part alone, "Lindwick", never "Tra… › Lindwick". On a slip, a size
  // smaller, with a few px to spare: the page rounds each part's width up, the canvas doesn't.)
  let fit = $derived.by(() => {
    const regular = slip ? SLIP_FONT : FONT;
    const strong = slip ? SLIP_LAST : LAST;
    // (A late line's day before it, counted as drawn: its day, the "·" and their gaps (agenda L6:
    // « Mer. 9 · » measured as one string came out short, and the path was cut by the page). And a
    // px to spare, as on a slip: the page lays each part out a hair wider than the canvas says.)
    const lead = when && !inline && !slip ? width(when, `600 12px "Inter Variable", "Segoe UI", sans-serif`) + width("·", regular) + 8 : 0;
    const fits = room ? (slip ? room - 6 : room - lead - 1) : 0;
    const widths = parts.map((p, i) => width(p, i === parts.length - 1 ? strong : regular));
    // (A separator: its own width and the gaps either side of it, `.where`'s.)
    const sep = width("›", regular) + 8;
    const dots = width("…", regular);
    const path = fitPath(widths, fits, sep, dots);
    const note = fitPath(widths.slice(noteFrom), fits, sep, dots);
    return { path, note, spans: pathSpans(parts, noteFrom, path, note) };
  });
  let pathFolded = $derived(fit.path.length !== parts.length);
  let noteFolded = $derived(fit.note.length !== parts.length - noteFrom);
  /** (What the Names now show is folded: the whole path in its tip.) */
  let folded = $derived(names === "path" ? pathFolded : names === "note" && noteFolded);
  let shownParts = $derived(names === "none" ? [] : names === "note" ? parts.slice(noteFrom) : parts);

  // (For a screen reader, the box says what the line is: its time, late, its day when late, a
  // deadline, where it lives. As its `aria-description`: no hidden element of its own per line,
  // speed M5d; WebView2 is Chromium, which reads it.)
  let about = $derived([time, line.late ? t("Late") : "", when, line.deadline ? t("Deadline") : "", shownParts.join(" › ")].filter(Boolean).join(", "));
  const id = `agenda-line-${++made}`;
  /** (Its words, their last word apart: kept with its marks, Week-month M2.) */
  let split = $derived(marks && !inline ? lastWord(said) : null);

  // ---- Calendar K2b-a: its words edited in place, its menu ----
  // (A click on it, or Enter on its box, edits its words, as on the board (LineEdit); a right-click,
  // Shift+F10 or the Menu key open the board's menu for it (LineMenu), "Show on its board" first. A
  // repeat's later times, its history and one waiting for its day are read-only: their words are
  // the live one's, their menu too.)
  let editable = $derived(box === "tick" || box === "paused");
  let editing = $derived(lineUi.edit?.row === id ? lineUi.edit.mode : null);
  function lineClick(e: MouseEvent) {
    if (!editable || editing === "text" || e.button !== 0) return;
    if ((e.target as Element).closest?.("button, a, input, .acts, .fold")) return;
    // (The release of a carry that ended back over its own line: not a click on it.)
    if (itemDrag.item || performance.now() - itemDrag.carryEnded < 250) return;
    // (Words being selected: not a click.)
    if (window.getSelection()?.toString()) return;
    editLine(id);
  }
  function lineMenu(e: MouseEvent) {
    // (A field's own menu in its field.)
    if (e.defaultPrevented || (e.target as Element).closest?.("input")) return;
    e.preventDefault();
    if (itemDrag.item) return;
    const li = e.currentTarget as HTMLElement;
    const keys = fromKeys(e);
    const b = (li.querySelector(".box") ?? li).getBoundingClientRect();
    openLineMenu(id, line.item, keys ? { x: b.left, y: li.getBoundingClientRect().bottom + 2 } : { x: e.clientX, y: e.clientY }, keys);
  }
  // (Its menu open: LineMenu marks it, `data-menu-open`, not redrawn here: no other line is.)

  // (Full-audit fix F2, agenda M2: the keyboard kept in the Calendar when the line ticked goes.)
  function toggle(e: MouseEvent) {
    if (box === "tick") tickLine((e.currentTarget as HTMLElement).closest<HTMLElement>("li.line"), line.item);
  }

  // (The keyboard in a line with actions, as `:focus-visible` says it: a class, never a
  // `:has(:focus-visible)` rule, which restyled every line's path in the Calendar at each change
  // anywhere: a Month holds hundreds. Calendar K5.)
  let keys = $state(false);
  function keysIn(e: FocusEvent) {
    // (Not its words' field while they are edited: a field is always "focus-visible".)
    const el = e.target as Element;
    keys = (el.matches?.(":focus-visible") ?? false) && !el.matches("input, textarea");
  }
  function keysOut(e: FocusEvent) {
    if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) keys = false;
  }

  // (On one line: its actions, unseen at rest over its path, take clicks only once they show: the
  // mouse resting on the line a moment (they show by then), a finger's or a pen's first tap on it
  // (no hover to show them: that tap shows them, the next one uses them; one line at a time), or
  // the keyboard in it. A click on the path as the mouse arrives never lands on an unseen "Today".)
  let armed = $derived(armedLine === id);
  function arm(e: PointerEvent) {
    const how = armBy(e.type === "pointerenter" ? "enter" : e.type === "pointerleave" ? "leave" : "down", e.pointerType);
    if (how === "later" || (how === "off" && armFor === id)) {
      clearTimeout(armTimer);
      armFor = null;
    }
    if (how === "later") {
      armFor = id;
      armTimer = setTimeout(() => {
        armFor = null;
        armedLine = id;
      }, 160);
    } else if (how === "now") {
      showing = armedLine !== id;
      armedLine = id;
    } else if (how === "off" && armedLine === id) armedLine = null;
  }
  /** (The tap that showed them: its click, aimed again where the finger lifts, never presses
   * one of them.) */
  let showing = false;
  function firstTap(e: MouseEvent) {
    if (showing && (e.target as Element).closest?.(".acts")) {
      e.preventDefault();
      e.stopPropagation();
    }
    showing = false;
  }
  // (Late lines in the bar's "n late" list are carried too, When M2: their actions stay theirs.)
  function inlineDown(e: PointerEvent) {
    if (actions) arm(e);
    carryLine(e, line);
  }
</script>

{#snippet boxBtn()}
  <!-- svelte-ignore a11y_role_supports_aria_props_implicit (`aria-description` is global in ARIA 1.3; Svelte's table predates it) -->
  <button
    class="box"
    class:ro={box !== "tick"}
    aria-disabled={box !== "tick" || undefined}
    aria-label={box === "tick" ? t(line.done ? "Mark “{name}” not done" : "Mark “{name}” done", { name: said }) : t("{name}: {why}", { name: said, why: boxTip })}
    aria-description={about}
    data-tip={boxTip}
    data-tip-keys={box === "tick" ? "Space" : null}
    onclick={toggle}
  >
    {#if line.done}<Icon name="check" size={10} stroke={3.4} />{/if}
  </button>
{/snippet}
{#snippet markIcons()}
  <span class="marks" data-tip={marks}
    >{#if line.deadline}<Icon name="hourglass" size={12} stroke={2.1} />{/if}{#if line.repeat}<Icon name="repeat" size={12} stroke={2.1} />{/if}<span class="visually-hidden">{marks}</span></span
  >
{/snippet}
<!-- (Its marks: on one line, after its words, cut short there; elsewhere, with its last word, the
     two kept on one line together unless the word alone is wider than the line.) -->
{#snippet words()}
  <span class="words">
    {#if editing === "text"}<LineEdit item={line.item} onDone={() => lineEdited(id)} />{:else if split}<span class="text">{split[0]}<span class="tail">{split[1]}{@render markIcons()}</span></span
      >{:else}<span class="text">{said}</span>{#if marks}{@render markIcons()}{/if}{/if}{#if editing === "step"}<LineEdit item={line.item} mode="step" onDone={() => lineEdited(id)} />{/if}
  </span>
{/snippet}
<!-- (Every choice of Names drawn at once, the Calendar's `data-names` showing one: see the styles.
     Each part's "›" is its own `::before`.) -->
{#snippet path(withDay: boolean)}
  <span class="where" class:bare={!(withDay && when)} class:nonote={noteFrom === parts.length} data-tip={folded ? parts.join(" › ") : null}>
    {#if withDay && when}<span class="when">{when}</span>{#if parts.length}<span class="dotsep" aria-hidden="true">·</span>{/if}{/if}
    {#each fit.spans as s}<span class="part" class:last={s.last} class:ponly={!s.note} class:nonly={!s.path} class:p0={s.pathFirst} class:n0={s.noteFirst} aria-hidden={pathFolded || noteFolded || undefined}>{s.text}</span>{/each}
    {#if pathFolded || noteFolded}<span class="visually-hidden full">{parts.join(" › ")}</span>{/if}
  </span>
{/snippet}

<!-- (Its three looks, each its own element in a snippet of its own, the one for this line drawn
     by `@render`: a snippet is see-through to Svelte, so the fold plays as the line comes or goes
     in its list. Under an `{#if}`, the fold, a transition of that block's, never played: Svelte
     plays a block's transitions only when that block itself changes. Last smoothness round.) -->
{#snippet inlineRow()}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (its box is the way in by keyboard: Enter edits, Shift+F10 opens its menu) -->
  <li data-cal-row={id} data-item={line.item.id} data-editable={editable ? "" : undefined} onclick={lineClick} oncontextmenu={lineMenu} class="line inline" class:done={line.done} class:deadline={line.deadline} class:ro={box !== "tick"} class:held class:armed class:keys class:carried={isCarried(line)} transition:lineFold={{ duration: 240 }} data-drop-at={line.at} data-drop-of={line.item.id} onfocusin={actions && keysIn} onfocusout={actions && keysOut} onpointerenter={actions && arm} onpointerleave={actions && arm} onpointerdown={inlineDown} onclickcapture={actions && firstTap}>
    {@render boxBtn()}
    <span class="lead"><span class="when">{when}</span><span class="time" class:late={line.late}>{time}</span></span>
    <span class="dot" style:background={dot} aria-hidden="true"></span>
    {@render words()}
    <span class="end">
      {#if parts.length}{@render path(false)}{/if}
      {#if actions}<span class="acts">{@render actions(line)}</span>{/if}
    </span>
  </li>
{/snippet}
{#snippet slipRow()}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (its box is the way in by keyboard: Enter edits, Shift+F10 opens its menu) -->
  <li data-cal-row={id} data-item={line.item.id} data-editable={editable ? "" : undefined} onclick={lineClick} oncontextmenu={lineMenu} class="line slip" class:done={line.done} class:paused={line.paused} class:ro={box !== "tick"} class:deadline={line.deadline} class:repeat={line.repeat} class:inbox={grey} class:carried={isCarried(line)} style:--slip={edge} style:--slip-bg={tone?.bg ?? null} transition:lineFold={{ duration: 240 }} data-drop-at={line.at} data-drop-of={line.item.id} onpointerdown={(e) => carryLine(e, line)}>
    {@render boxBtn()}
    <span class="body">
      <span class="head"><span class="time" class:late={line.late}>{time}</span> {@render words()}</span>
      {#if parts.length}{@render path(false)}{/if}
    </span>
  </li>
{/snippet}
{#snippet plainRow()}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (its box is the way in by keyboard: Enter edits, Shift+F10 opens its menu) -->
  <li data-cal-row={id} data-item={line.item.id} data-editable={editable ? "" : undefined} onclick={lineClick} oncontextmenu={lineMenu} class="line" class:done={line.done} class:paused={line.paused} class:ro={box !== "tick"} class:deadline={line.deadline} class:acted={!!actions} class:held class:keys={keys && !!actions} onfocusin={actions && keysIn} onfocusout={actions && keysOut} class:carried={isCarried(line)} transition:lineFold={{ duration: 240 }} data-drop-at={line.at} data-drop-of={line.item.id} onpointerdown={(e) => carryLine(e, line)}>
    {@render boxBtn()}
    <span class="time" class:late={line.late} class:twelve={i18n.hour12}>{time}</span>
    <span class="dot" style:background={dot} aria-hidden="true"></span>
    <span class="body">
      {@render words()}
      {#if when || parts.length}{@render path(true)}{/if}
    </span>
    {#if actions}
      <span class="fold"><span class="clip"><span class="acts">{@render actions(line)}</span></span></span>
    {/if}
  </li>
{/snippet}
{@render (inline ? inlineRow : slip ? slipRow : plainRow)()}

<style>
  .line {
    list-style: none;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 6px var(--s2);
    border-radius: var(--r-sm);
    transition:
      background-color 0.15s,
      opacity 0.2s var(--ease-out);
  }
  /* (Each line drawn on its own: the place line under its words then sits on the same pixel in
     every line, whatever half pixel the line starts on: a day card's, the Late card's, the
     Month's and the Week's slips and the Deadlines card's lines. Its focus rings and its words'
     field are inside its padding: nothing is cut. The owner's call, last smoothness round. (Not on one line, the bar's "n late":
     its lines share their columns with the list, `subgrid`, which a line drawn on its own would
     lose.)) */
  .line:not(.inline) {
    contain: paint;
  }
  .line:hover,
  .line.held {
    background: var(--hover);
  }
  /* (A step paused under a task that is done: there, quieter.) */
  /* (Calendar K3: carried to another day, or its slip waiting there for its When card: faded, as
     a board's line carried.) */
  .line.carried > :global(*) {
    opacity: 0.25;
  }
  /* (A press and a move on a line carry it (or, read-only, do nothing), never select words across
     the days, as on the board.) */
  .line[data-drop-of] {
    user-select: none;
  }
  .line.paused {
    opacity: 0.55;
  }
  /* The board's checkbox, its tick and its press. */
  .box {
    flex: none;
    width: 16px;
    height: 16px;
    margin-top: 2px;
    padding: 0;
    border: 1.5px solid var(--box);
    border-radius: 4px;
    background: transparent;
    color: var(--card);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
      background-color 0.18s,
      border-color 0.18s,
      transform 0.18s var(--ease-out);
  }
  .box:not(.ro):hover {
    border-color: var(--ink);
  }
  .box:not(.ro):active {
    transform: scale(0.88);
  }
  .done .box {
    background: var(--done-box);
    border-color: var(--done-box);
  }
  /* Read-only: a dashed box that does nothing (its tip says why). */
  .box.ro {
    border-style: dashed;
    cursor: default;
  }
  .done .box.ro {
    border-style: solid;
  }
  /* (The time: a column of its own, whatever the clock.) */
  .time {
    flex: none;
    min-width: 2.9em;
    font-size: var(--t-base);
    font-weight: 600;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* (On the 12-hour clock, room for its widest, "10:00 AM": the dots and words still line up.) */
  .time.twelve {
    min-width: 4.8em;
  }
  .time.late {
    color: var(--late-ink);
  }
  .dot {
    flex: none;
    width: 7px;
    height: 7px;
    margin-top: 7px;
    border-radius: 50%;
  }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  /* (Its marks follow its last word, wrapped or not.) */
  .words {
    min-width: 0;
    font-size: var(--t-base);
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .text {
    transition: color 0.2s;
  }
  .deadline .text {
    font-weight: 600;
  }
  .marks {
    display: inline-flex;
    gap: 3px;
    margin-left: 5px;
    vertical-align: -1px;
    color: var(--muted);
  }
  /* (Its last word and its marks: on one line together, unless the word alone is wider than the
     line, when the word wraps inside it. An inline block, so the line's strike is drawn on it
     again.) */
  .tail {
    display: inline-block;
    max-width: 100%;
  }
  .text .marks {
    cursor: auto;
  }
  .done .tail {
    text-decoration: line-through;
    text-decoration-color: var(--done-box);
  }
  .done .text,
  .done .time {
    color: var(--done-ink);
  }
  .done .text {
    text-decoration: line-through;
    text-decoration-color: var(--done-box);
  }
  /* A later time or one waiting for its day: its words a touch quieter. */
  .ro:not(.done) .text {
    color: var(--soft);
  }
  /* Where it lives: quiet, on one line; the note (last) a little stronger. */
  .where {
    display: flex;
    align-items: baseline;
    gap: 4px;
    min-width: 0;
    font-size: var(--t-sm);
    line-height: 1.35;
    color: var(--muted);
    white-space: nowrap;
  }
  .part {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .part:not(.last) {
    flex: 0 1000 auto;
  }
  .part.last {
    flex: 0 1 auto;
    font-weight: 500;
    color: var(--soft);
  }
  /* (Each part's separator, before it: no element of its own, nor read out. A box of its own, so
     a part cut short keeps it and its gap whole: "› Trav…", never "›…".) */
  .part::before {
    content: "›" / "";
    display: inline-block;
    margin-right: 4px;
    font-weight: 400;
    color: color-mix(in srgb, var(--ink) 30%, transparent);
  }
  .dotsep {
    flex: none;
    color: color-mix(in srgb, var(--ink) 30%, transparent);
  }
  /* Names (the Calendar's menu): the full path (by default), the note alone, or none, picked
     here from what each line draws for all three (rowParts.ts), so a change redraws no line. */
  .part.nonly,
  :global([data-names="note"]) .part.ponly,
  :global([data-names="none"]) .part,
  :global([data-names="none"]) .dotsep,
  :global([data-names="note"]) .nonote .dotsep,
  :global([data-names="none"]) .full,
  :global([data-names="none"]) .where.bare,
  :global([data-names="note"]) .where.bare.nonote {
    display: none;
  }
  :global([data-names="note"]) .part.nonly {
    display: block;
  }
  .part.p0::before,
  :global([data-names="note"]) .part.n0::before {
    content: none;
  }
  :global([data-names="note"]) .part.p0:not(.n0)::before {
    content: "›" / "";
  }
  .when {
    flex: none;
    font-weight: 600;
    color: var(--late-ink);
  }

  /* ---- What can be done with a late line (the Late card) ---- */
  /* Under it, from its time on, opening while the pointer rests on the line (a moment first: a
     pointer only passing by opens nothing) or while the keyboard is in it (and while its day is
     being picked), closing as it leaves. */
  .line.acted {
    flex-wrap: wrap;
    row-gap: 0;
  }
  .fold {
    flex: 1 0 100%;
    padding-left: 26px;
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 0.22s var(--ease-out) 0s;
  }
  /* (Cut, never scrolled: a button in it taking the keyboard while it is still closed opens it,
     its words where they belong.) */
  .fold > .clip {
    min-height: 0;
    overflow: clip;
    opacity: 0;
    transition: opacity 0.16s 0s;
  }
  .line:hover .fold,
  .line.keys .fold,
  .line.held .fold {
    grid-template-rows: 1fr;
    transition-delay: 0.12s;
  }
  .line:hover .fold > .clip,
  .line.keys .fold > .clip,
  .line.held .fold > .clip {
    opacity: 1;
    transition-delay: 0.16s;
  }
  .line.keys .fold,
  .line.keys .fold > .clip,
  .line.held .fold,
  .line.held .fold > .clip {
    transition-delay: 0s;
  }
  /* (Its buttons, a little apart from the path over them; their focus ring whole.) */
  .fold .acts {
    display: flex;
    width: fit-content;
    flex-wrap: wrap;
    gap: 6px;
    padding: 7px 3px 3px;
    margin: 0 -3px;
  }

  /* (The narrowest window: from the line's own edge, so the three stay on one line in French
     too.) */
  @container calendar (max-width: 350px) {
    .fold {
      padding-left: 0;
    }
  }

  /* ---- On one line (the bar's "n late") ---- */
  /* Its parts in the list's columns (LateList: a grid each line takes a row of), so the times,
     the dots and the words line up from one line to the next. */
  .line.inline {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: center;
    gap: 0 10px;
    min-height: 38px;
    padding: 3px var(--s2);
  }
  .inline .box {
    margin-top: 0;
  }
  .inline .dot {
    margin-top: 0;
  }
  .lead {
    display: flex;
    align-items: baseline;
    justify-content: flex-end;
    gap: 6px;
    white-space: nowrap;
  }
  .lead .when {
    font-size: var(--t-sm);
  }
  .lead .time {
    min-width: 0;
  }
  /* (Its words cut short with "…" when they must, its marks always whole after them.) */
  .inline .words {
    display: flex;
    align-items: center;
    white-space: nowrap;
    overflow-wrap: normal;
  }
  .inline .text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .inline .marks {
    flex: none;
    vertical-align: 0;
  }
  /* Its path at the end, where its actions show in turn (the column as wide as they are: the path
     folds to it). */
  .end {
    display: grid;
    justify-items: end;
    align-items: center;
  }
  .end > * {
    grid-area: 1 / 1;
  }
  .end .where {
    max-width: 100%;
    opacity: var(--end-where, 1);
    transition: opacity 0.14s;
  }
  /* (Over the path, which never takes their clicks; unseen, they take none either: `arm`.) */
  .end .acts {
    position: relative;
    z-index: 1;
    display: flex;
    gap: 6px;
    opacity: var(--end-acts, 0);
    pointer-events: none;
    transition: opacity 0.14s var(--end-delay, 0s);
  }
  /* The pointer over the line shows its buttons over its place through values the line hands
     down, not `.inline:hover .end .acts` / `.where`: a `:hover` rule's parts are looked for in
     everything the pointer comes into or leaves, every line's and idea's `.acts` on the board
     too. Smooth round, S13. */
  .inline:hover {
    --end-acts: 1;
    --end-where: 0;
    --end-delay: 0.06s;
  }
  .inline.armed .end .acts,
  .inline.keys .end .acts,
  .inline.held .end .acts {
    pointer-events: auto;
  }
  .inline.armed .end .acts,
  .inline.keys .end .acts,
  .inline.held .end .acts {
    opacity: 1;
    transition-delay: 0.06s;
  }
  .inline.armed .end .where,
  .inline.keys .end .where,
  .inline.held .end .where {
    opacity: 0;
  }

  /* ---- On a slip (Calendar K5: a Month's day) ---- */
  /* In its note's colour, its edge in the colour's own dot (dashed: a repeat), on a card's white
     in the Inbox's grey. Its time and words run on together and wrap; its place under them. */
  /* (Its box floats: on a narrow day its words run on under it.) */
  .line.slip {
    display: block;
    padding: 3px 6px 4px 4px;
    border-radius: 5px;
    background-color: var(--slip-bg, color-mix(in srgb, var(--box) 13%, var(--card)));
    border-left: 3px solid var(--slip);
  }
  .line.slip:hover {
    background-color: color-mix(in srgb, var(--ink) 5%, var(--slip-bg, color-mix(in srgb, var(--box) 13%, var(--card))));
  }
  .slip.repeat {
    border-left-style: dashed;
  }
  /* A deadline: outlined all round in its colour (red once its time has passed: `edge`). */
  .slip.deadline {
    box-shadow: inset 0 0 0 1px var(--slip);
  }
  .slip .box {
    float: left;
    width: 14px;
    height: 14px;
    margin: 2px 6px 0 2px;
    border-radius: 3.5px;
  }
  .slip .body,
  .slip .head {
    display: block;
  }
  .slip .head {
    font-size: var(--t-sm);
    line-height: 1.45;
    overflow-wrap: break-word;
  }
  .slip .time {
    display: inline;
    min-width: 0;
    margin-right: 1px;
    font-size: var(--t-sm);
    line-height: 1.45;
  }
  .slip .words {
    font-size: var(--t-sm);
    line-height: 1.45;
    overflow-wrap: break-word;
  }
  .slip .marks {
    margin-left: 4px;
    vertical-align: -2px;
  }
  .slip .where {
    font-size: var(--t-xs);
    line-height: 1.35;
  }
  .slip.done {
    opacity: 0.62;
  }

  /* ---- Calendar K2b-a: its words edited in place, its menu open ---- */
  /* (Its words take a click to be edited: the field's cursor over them.) */
  .line[data-editable] .text {
    cursor: text;
  }
  /* (Its menu open: lit as under the pointer, as a board line's.) */
  .line:global([data-menu-open]) {
    background: var(--hover);
  }
  @media (prefers-reduced-motion: reduce) {
    .fold,
    .fold > .clip {
      transition: none;
    }
  }
</style>
