<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One task (or a step under it): checkbox, text, time (hourglass for a deadline), its menu,
  // its link / file / pictures, and its steps. Press and drag the text to carry it elsewhere.
  import { DoneHold, glideOrder } from "../lib/doneHold.svelte";
  import { composing } from "../lib/compose";
  import { coveredBy, crosses } from "../lib/rowCut";
  import Icon from "./Icon.svelte";
  import ItemMenu from "./ItemMenu.svelte";
  import RepeatHistory from "./RepeatHistory.svelte";
  import WhenCalendar from "./WhenCalendar.svelte";
  import ItemRow from "./ItemRow.svelte";
  import LinkCard from "./LinkCard.svelte";
  import FileCard from "./FileCard.svelte";
  import ThingLink from "./page/ThingLink.svelte";
  import StepTrace from "./StepTrace.svelte";
  import { store, NO_ITEMS, NO_PICTURES } from "../lib/store.svelte";
  import { thumbs } from "../lib/thumbs.svelte";
  import { NOT_OURS } from "../lib/ownFiles";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { openViewer } from "../lib/viewer.svelte";
  import { formatDue, formatDueLong } from "../lib/time";
  import { findDate } from "../lib/capture";
  import { repeatLabel } from "../lib/repeat";
  import { nextOne } from "../lib/doneLog";
  import { snap } from "../lib/snap";
  import { blip, fadeQuick, fold, widen } from "../lib/motion";
  import type { Item } from "../lib/types";
  import { cap, t } from "../lib/i18n.svelte";
  import { askedHere, rightClick, takeMenu, takeSteps, type Point } from "../lib/rightclick.svelte";
  import { NOTE_ADD, addsBelow, afterPress, isLevelKey, keepInSight, keepStep, keptStep, stepAfterBySort, stepEnter, stepFieldAt, takeStep, type NoteAdd } from "../lib/noteAdd";
  import { getContext, untrack, tick } from "svelte";
  import { WALL_CTX, menuAnchor, type WallCtx } from "../lib/wallMenus.svelte";
  import { Changing, easeOut } from "../lib/changing.svelte";
  import { framed, lineTextId, rowNumber, wordId } from "../lib/wordLabels";
  import { isOff } from "../lib/shield";
  import { holdCorner } from "../lib/cornerAside.svelte";

  // (`lined`, `steps`, `doneLast`: given by its note (NoteCard), which knows its paper, its lines'
  // steps and its order, so a write elsewhere on the board never wakes this row; read from the
  // store when not given, as in the Inbox strip. App audit speed M12.)
  let {
    item,
    nested = false,
    tint = false,
    lined: linedIn = undefined,
    steps: stepsIn = undefined,
    doneLast: doneLastIn = undefined,
    onNextStep = undefined,
    taskOpen = true,
  }: {
    item: Item;
    nested?: boolean;
    tint?: boolean;
    lined?: boolean;
    steps?: Item[];
    doneLast?: boolean;
    /** A step's: its task's steps' field opens right under it (Enter at the end of its edit, its
     * "Add a step below"). */
    onNextStep?: () => void;
    /** A step's: its task is still to do. Under a done task, as on it, no "Add a step below" button
     * nor menu item (audit L1). */
    taskOpen?: boolean;
  } = $props();

  let editing = $state(false);
  let draft = $state("");
  let menuOpen = $state(false);
  /** On a Wall: its menu (and its History, its When card) are drawn in the Wall's own layer at
   * 100 %, never under the world's zoom (lib/wallMenus.svelte.ts). */
  const onWall = getContext<WallCtx | undefined>(WALL_CTX);
  /** A card opened from its menu, in the menu's place: a repeating task's History, or the When
   * calendar that picks its date and time. */
  let cardOpen = $state<"history" | "calendar" | null>(null);
  /** Where its menu was right-clicked open (null: under its ⋯). */
  let menuAt = $state.raw<Point | null>(null);
  // The menu and its History or its calendar take each other's place (History…, the calendar
  // button, Back): the one leaving steps aside, then the other comes in (motion `popSwap`, read
  // as each starts: 1 on to the card, -1 back). Before, the keyboard goes to the ⋯, so either one
  // closing gives it back there, never to the entry line.
  let swapDir = 0;
  const swapping = () => swapDir;
  let menuBtn = $state<HTMLButtonElement>();
  /** The card the menu is coming back from (its keyboard goes back to what opened it). */
  let backFrom = $state<"history" | "calendar" | null>(null);
  function swapTo(to: "history" | "calendar" | null) {
    menuBtn?.focus({ preventScroll: true });
    backFrom = to ? null : cardOpen;
    swapDir = to ? 1 : -1;
    menuOpen = !to;
    cardOpen = to;
    // (Once both have started.)
    setTimeout(() => (swapDir = 0));
  }
  let rowEl = $state<HTMLElement>();
  // (Its menu or a card open: the note sizes at the board's corner step aside, lib/cornerAside.)
  $effect(() => {
    if (menuOpen || cardOpen != null) return holdCorner(rowEl);
  });
  let addingStep = $state(false);
  /** Its note's "+ Add", to go on to the next task from a step (none in the Inbox strip). */
  const noteAdd = getContext<NoteAdd | undefined>(NOTE_ADD);
  /** Pointed at, or the keyboard in it, at least once: its "Add steps" button is made then, not on
   * every line of the board. */
  let near = $state(false);
  /** The keyboard on its buttons: its time gives way to them, as when it is pointed at. */
  let onActs = $state(false);
  /** How much of its words its buttons cover while they show (rowCut.ts): they fade out before them. */
  let cut = $state(0);
  const shows = () => menuOpen || cardOpen != null || onActs || !!rowEl?.matches(":hover");
  const measure = () => void (shows() && (cut = coveredBy(rowEl)));
  function showActs() {
    near = true;
    void tick().then(() => (cut = coveredBy(rowEl)));
  }
  // (What is on it changes while its buttons show, ticked, edited, its time given or taken: measured
  // again, at once and once its parts have eased to their width.)
  $effect(() => {
    if (!near) return;
    void [editing, item.done_at, item.due_at, item.text, steps.length, below];
    if (!untrack(shows)) return;
    void tick().then(measure);
    const t = setTimeout(measure, 280);
    return () => clearTimeout(t);
  });
  function hideActs() {
    // (Once its buttons have faded; its menu open keeps them, and its words as they are.)
    setTimeout(() => cut && !shows() && (cut = 0), 200);
  }
  /** The kept words its field took in: let go once they are added, or emptied by hand. */
  let tookStep = "";
  /** Where its steps' field is: right after this step (null: last), Enter in it being edited
   * (owner, 2026-12-21); the steps typed there go in before `stepBefore`, the one after it as
   * saved (null: last), so each comes under the one before. */
  let stepAnchor = $state<number | null>(null);
  let stepBefore = $state<number | null>(null);
  /** Its field being moved under another step (`openSteps`): the keyboard it loses meanwhile comes
   * back to it, it isn't left. */
  let shifting = false;
  /** Where the words kept for its field (noteAdd `keepStep`) were typed, its window left or their
   * save refused with the field closed: they come back there, that step still being one of its
   * (audit L5). Not kept past this row. */
  let keptAt: { after: number; before: number | null } | null = null;
  /** Its steps' field opens, `text` in it, after any words kept from before (noteAdd `keepStep`);
   * `after`: right after that step of its, its steps typed there going in before `before` (left
   * out: the one after it as saved), else last. (A done step, the note keeping its done tasks at
   * the end: with the open ones, where the new steps show, noteAdd `stepFieldAt`.) Open already,
   * it stays where it is, its words and the keyboard with it, unless a step's Enter asks for it
   * under that step (audit M1). */
  function openSteps(text = "", after: number | null = null, before?: number | null) {
    const fresh = !addingStep;
    if (fresh && after == null && keptAt && keptStep(item.id)) ({ after, before } = keptAt);
    if (fresh) keptAt = null;
    const moves = fresh || after != null;
    if (moves) {
      const a = after == null ? undefined : steps.find((x) => x.id === after);
      const ok = !!a && !(stepsLast && a.done_at != null);
      stepAnchor = ok ? a!.id : null;
      // (The one it was typed before, if it is still there and still after it as saved; else the
      // one after it now: never a step moved above it since. Audit 2, L2.)
      const was = before == null ? undefined : steps.find((x) => x.id === before);
      const b = a && was && (was.sort > a.sort || (was.sort === a.sort && was.id > a.id)) ? was.id : stepAfterBySort(steps, a?.id ?? -1);
      stepBefore = ok ? b : null;
    }
    if (fresh) {
      tookStep = keptStep(item.id);
      stepDraft = [tookStep, text].filter(Boolean).join(" ");
    }
    // (Open already, the keyboard elsewhere, a step's edit say: it goes back to the field; once in
    // its new place when it moves, a field moved with the keyboard in it losing it: a step's "Add a
    // step below" pressed while the keyboard is in the field, that blur isn't its leaving.)
    else if (stepInput && (moves || document.activeElement !== stepInput)) {
      const el = stepInput;
      const back = () => {
        if (!addingStep || stepInput !== el || document.activeElement === el) return;
        el.focus({ preventScroll: !!noteAdd });
        noteAdd?.show(el);
      };
      if (moves) {
        shifting = true;
        void tick().then(() => ((shifting = false), back()));
      } else back();
    }
    addingStep = true;
  }
  let stepDraft = $state("");
  const FIELD = { id: -1 } as Item;
  /** Its steps, and its field where it is (noteAdd `stepFieldAt`). */
  let stepRows = $derived.by((): Item[] => {
    if (!addingStep) return steps;
    const at = stepFieldAt(steps, stepAnchor, stepBefore, stepsLast);
    return [...steps.slice(0, at), FIELD, ...steps.slice(at)];
  });
  let inputEl = $state<HTMLInputElement>();
  let mirrorEl = $state<HTMLDivElement>();

  // (The Inbox strip has no paper of its own, whatever its note once had.)
  let lined = $derived.by(() => {
    if (linedIn !== undefined) return linedIn;
    if (store.inboxIds.has(item.note_id)) return false;
    // (Its own note's cell: a write to another note never wakes it. Last smoothness round, store.)
    const p = store.noteById(item.note_id)?.paper;
    return p === "ruled" || p === "grid";
  });
  /** (In the page beside the board it shows a second time: the board's keyboard ring is its card's alone.) */
  const inPage = () => !!rowEl?.closest("[data-beside]");
  let focused = $derived(store.focus?.item === item.id && !inPage());

  // Smart dates: a date or time written in the line is underlined and offered as a reminder.
  let ignored = $state<string | null>(null);
  let found = $derived.by(() => {
    if (!editing || item.kind !== "task" || store.smartDates === "off") return null;
    const f = findDate(draft, store.now);
    if (!f) return null;
    const phrase = draft.slice(f.index, f.index + f.length);
    if (phrase === ignored) return null;
    if (item.due_at != null && Math.abs(item.due_at - f.due.getTime()) < 60_000) return null;
    return { ...f, phrase };
  });
  let auto = $derived(store.smartDates === "auto" && !!found?.certain);

  // (The same steps give the same list: a line whose steps didn't change isn't redrawn.)
  let stepsWere: Item[] | null = null;
  // (Its steps follow its note: done ones after the others only when the note asks for it.)
  let stepsLast = $derived(!nested && (doneLastIn ?? store.doneLastIds.has(item.note_id)));
  let lastWas = false;
  let stepsList: Item[] = NO_ITEMS;
  // (A step just ticked keeps its place a moment, then glides to the end: lib/doneHold.)
  const hold = new DoneHold();
  $effect(() => () => hold.stop());
  let steps = $derived.by(() => {
    const s = nested ? NO_ITEMS : (stepsIn ?? store.stepsOf.get(item.id) ?? NO_ITEMS);
    const last = stepsLast;
    if (s === stepsWere && last === lastWas && !last) return stepsList;
    stepsWere = s;
    lastWas = last;
    const next = s.length ? hold.order(s, last) : NO_ITEMS;
    // (The same steps in the same order: the same list, nothing drawn again.)
    if (next.length === stepsList.length && next.every((x, i) => x === stepsList[i])) return stepsList;
    return (stepsList = next);
  });
  let stepsEl = $state<HTMLUListElement>();
  glideOrder(
    () => stepsEl,
    () => steps.map((i) => i.id),
  );
  /** A task's step not done: "Add a step below" beside its ⋯ and first in its menu (owner,
   * 2026-12-21). Not an idea's step: an idea has no steps' field. */
  let below = $derived(nested && taskOpen && addsBelow(item, !!onNextStep));
  let stepsDone = $derived(steps.filter((s) => s.done_at != null).length);
  // Every step ticked: the task itself is still yours to tick (nothing ticks it for you).
  let allSteps = $derived(steps.length > 0 && stepsDone === steps.length);
  let stepsLabel = $derived(t("{a} of {n} steps done", { a: stepsDone, n: steps.length }));
  let pics = $derived(store.picturesByItem.get(item.id) ?? NO_PICTURES);
  /** What it links to ("Link to…"), after its words. */
  let linked = $derived(store.linkOfLine(item.id));
  let late = $derived(item.due_at != null && item.done_at == null && item.due_at < store.now.getTime());
  let ringing = $derived(item.done_at == null && (item.ring_state === "ringing" || item.ring_state === "check" || item.ring_state === "early"));
  let dropHere = $derived(itemDrag.target?.kind === "task" && itemDrag.target.id === item.id && !!itemDrag.target.beside === inPage());
  let carried = $derived(itemDrag.item?.id === item.id || itemDrag.away.includes(item.id));
  // (Its box, words and count ease their colours only while they change: ticked, every step
  // done. A look change eases no row's colours. lib/changing.svelte.ts, smooth round S4.)
  const changing = new Changing(() => `${item.done_at != null} ${allSteps}`);

  // Its words are said once for the whole app (components/WordLabels.svelte): the box, its ⋯ and
  // their tooltips point at them and at the line's own words (`textId`), so a language switch
  // rewrites a few dozen words, not five on every row of the board. Smooth round, S6 a.
  // (Its own number in it: a line shown twice for a moment never gives two elements one id.
  // Breakage fix round, board L3.)
  const rowN = rowNumber();
  let textId = $derived(lineTextId(item.id, rowN));
  /** "Drop to make it a step": written once a line has been held over it (kept for its way out). */
  let dropSeen = $state(false);
  $effect(() => {
    if (dropHere) dropSeen = true;
  });

  function focusSelect(el: HTMLInputElement) {
    el.focus();
    el.select();
  }
  // The add-step field takes the keys when it opens, also when it is opened again while still
  // folding away (the same field comes back, so nothing new is mounted).
  let stepInput = $state<HTMLInputElement>();
  $effect(() => {
    if (!addingStep || !stepInput) return;
    if (document.activeElement !== stepInput) {
      // (Brought into view by the note's own way: a Wall's camera moves, never its paper.)
      stepInput.focus({ preventScroll: !!noteAdd });
      noteAdd?.show(stepInput);
    }
    return untrack(() => noteAdd?.writing());
  });

  function start() {
    draft = item.text;
    ignored = null;
    editing = true;
  }
  /** Saves the line; `withTime` sets the date found in it (the chip was accepted). */
  async function end(save: boolean, withTime = auto) {
    if (!editing) return;
    const f = found;
    editing = false;
    if (!save) return;
    if (withTime && f) await store.editItem(item, draft, f.due.getTime());
    else if (draft.trim() !== item.text) await store.editItem(item, draft);
  }

  function editKey(e: KeyboardEvent) {
    // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
    if (composing(e)) return;
    const t = e.currentTarget as HTMLInputElement;
    if (e.key === "Enter") {
      e.preventDefault();
      // Enter takes the offered time too. (Ctrl+Enter: saved the same, and on to its steps. On a
      // step, Enter is the next step, as in the steps' field: a click away just saves it; owner,
      // 2026-12-21.)
      end(true, !!found);
      if (nested && draft.trim() && !e.repeat) onNextStep?.();
      else if (isLevelKey(e) && !nested && draft.trim()) openSteps();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      // First Esc turns down the offered time; the next one ends the edit (keeping the text).
      if (found && !auto) ignored = found.phrase;
      else end(true, false);
    } else if (e.key === "Backspace" && !nested && t.selectionStart === 0 && t.selectionEnd === 0) {
      // Backspace at the start of the line: it becomes an idea (a line of its own only: a step
      // stays a step, as the board's Backspace has it; app audit board M1).
      e.preventDefault();
      const text = draft.trim() || item.text;
      editing = false;
      store.flipKind({ ...item, text });
    }
  }

  function syncMirror() {
    if (mirrorEl && inputEl) mirrorEl.scrollLeft = inputEl.scrollLeft;
  }

  /** Adds the step typed, if any. `then`: the field stays for the next one, the keyboard goes on to
   * the next task ("+ Add"), or it closes. */
  async function addStep(then: "more" | "next" | "close") {
    const t = stepDraft.trim();
    stepDraft = "";
    const at = here();
    const before = stepBefore;
    if (tookStep) takeStep(item.id, tookStep);
    tookStep = "";
    // (Out of the field at once, also as it closes: it is seen in its line.)
    if (stepInput) stepInput.value = "";
    // (The keyboard goes on at once, not once saved: what is typed next is the next line's.)
    if (then !== "more") addingStep = false;
    // (A line of the Inbox strip has no "+ Add" to go on to: its task takes the keyboard, as by Esc.)
    if (then === "next") noteAdd ? noteAdd.next() : toTask();
    if (!t) return;
    try {
      // (Nothing made, a line of the tour's: its words come back too.)
      if (!(await store.addStep(item, t, before))) return giveBackStep(t, at);
      if (then === "more" && noteAdd) keepInSight(() => stepInput && noteAdd.show(stepInput), () => !!stepInput && document.activeElement === stepInput);
    } catch (e) {
      // (Not saved: its words come back rather than being lost, in the field; the keyboard gone on
      // elsewhere stays there, and they wait for the field's next opening.)
      giveBackStep(t, at);
      throw e;
    }
  }
  /** Where its field is: under which step, and before which (null: last). */
  const here = () => (stepAnchor == null ? null : { after: stepAnchor, before: stepBefore });
  /** Words that couldn't go in: back in the field, or kept for its next opening, under the step
   * they were typed under (`at`; audit L5). */
  function giveBackStep(t: string, at: { after: number; before: number | null } | null) {
    const on = document.activeElement;
    if (addingStep) return void (stepDraft = stepDraft ? `${t} ${stepDraft}` : t);
    keepStep(item.id, t);
    keptAt = at;
    if (!on || on === document.body) openSteps();
  }
  /** The board's keyboard goes on from its task (from the step its field was opened under: Ctrl+Enter
   * there opens it under that step again), unless it was on a line already. */
  function toTask(step: number | null = null) {
    store.focus ??= { note: item.note_id, item: step ?? item.id };
  }
  function stepKey(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const then = stepEnter(e, stepDraft);
      if (then) void addStep(then);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      const under = stepAnchor;
      void addStep("close");
      toTask(under);
    }
  }
  /** The keyboard left the step's field: what is typed is added. Dobo's window left, nothing
   * half-typed is: it waits for the field's next opening, as in "+ Add". */
  function stepLeft() {
    if (shifting) return;
    if (!document.hasFocus()) {
      // (In the place of the kept ones it took in, they with them.)
      const words = stepDraft;
      stepDraft = "";
      if (words.trim()) keptAt = here();
      void addStep("close");
      return keepStep(item.id, words);
    }
    // (Not from under a press: what is pressed stays where it is until the button is up.)
    afterPress(() => {
      if (addingStep && (!stepInput || document.activeElement !== stepInput)) void addStep("close");
    });
  }

  // Its menu asked for by a right-click, Shift+F10 or the Menu key (App): it opens, at the
  // pointer or under its ⋯. (Not the copy of a line on its way out to another note.)
  // Its steps asked for (Ctrl+Enter on it, or as it is added): their field opens.
  $effect(() => {
    if (rightClick.ask?.id !== item.id || rightClick.ask.kind === "note") return;
    untrack(() => {
      // (Nor the copy on a board away under its Wall: the Wall's row takes it.)
      if (!rowEl || isOff(rowEl) || rowEl.closest("[data-away]") || !askedHere(rowEl)) return;
      const steps = nested || item.kind !== "task" ? undefined : takeSteps(item.id);
      if (steps) {
        openSteps(steps.text, steps.after ?? null);
        return;
      }
      const got = takeMenu("line", item.id);
      if (!got) return;
      menuAt = got.at ?? (onWall ? menuAnchor(menuBtn, 2) : null);
      cardOpen = null;
      menuOpen = true;
    });
  });

  // The time offered under the field, and the steps' ring round the box: on the page (their way
  // out included), said by a class on the row and the box. `:has()` rules for them looked into
  // every row of the board on each of its restyles (app audit fix round, speed).
  let offered = $state(false);
  let traced = $state(false);
  /** While this element is on the page, `on` is true. */
  function present(_node: Element, on: (v: boolean) => void) {
    on(true);
    return { destroy: () => on(false) };
  }
  const setOffered = (v: boolean) => (offered = v);
  const setTraced = (v: boolean) => (traced = v);

  // On a Wall, its menu and cards open are drawn in the Wall's layer, while they are (and as they
  // go).
  $effect(() => {
    if (!onWall || (!menuOpen && cardOpen == null)) return;
    return onWall.menus.open(`line:${item.id}:${rowN}`, item.note_id, menus, () => ((menuOpen = false), (cardOpen = null)));
  });

  function press(e: PointerEvent) {
    if (editing) return;
    itemDrag.press(e, item);
  }
</script>

<li class="wrap" class:nested class:carried transition:fold>
  <!-- svelte-ignore a11y_no_static_element_interactions (only told it is pointed at, to make its button) -->
  <div
    class="row"
    class:done={item.done_at != null}
    class:drop={dropHere}
    class:menu-open={menuOpen || cardOpen != null}
    class:focused
    class:tint
    class:editing
    class:offered
    class:keyed={onActs}
    class:linked={!!linked && (item.due_at == null || (item.done_at != null && !item.repeat?.ticked))}
    class:cut={cut > 0}
    style:--cut={cut > 0 ? `${cut}px` : null}
    class:changing={changing.on}
    data-drop-item={item.id}
    data-drop-kind="task"
    data-drop-label={dropHere || dropSeen ? t("Drop to make it a step") : null}
    data-line={item.id}
    bind:this={rowEl}
    onpointerover={(e) => crosses(e) && showActs()}
    onpointerout={(e) => cut && crosses(e) && hideActs()}
    onfocusin={(e) => {
      onActs = !!(e.target as Element).closest(".acts");
      if (onActs || !near) showActs();
    }}
    onfocusout={(e) => {
      onActs = false;
      if (cut && crosses(e)) hideActs();
    }}
  >
    <button class="box" class:small={nested} class:traced class:all={allSteps && item.done_at == null} role="checkbox" aria-checked={item.done_at != null} aria-labelledby={textId} data-tip-key={item.done_at == null ? "Done" : "Not done"} data-tip-keys="Space" onclick={() => store.toggleDone(item)} onpointerleave={easeOut}>
      {#if item.done_at != null}<Icon name="check" size={nested ? 9 : 10} stroke={3.4} />{/if}
      <!-- Its steps' progress: a thin ring round the box (gone once the task is ticked). -->
      {#if steps.length && item.done_at == null}<span class="trace" class:lined transition:fadeQuick={{ duration: 200 }} use:present={setTraced}><StepTrace done={stepsDone} total={steps.length} size={lined ? 22 : 24} radius={lined ? 7 : 8} stroke={1.25} /></span>{/if}
    </button>
    {#if editing}
      <div class="edit">
        {#if found}
          <div class="mirror" bind:this={mirrorEl} aria-hidden="true">{draft.slice(0, found.index)}<mark>{found.phrase}</mark>{draft.slice(found.index + found.length)}</div>
        {/if}
        <input
          class="line-input"
          bind:this={inputEl}
          bind:value={draft}
          use:focusSelect
          id={textId}
          aria-labelledby={wordId("Edit")}
          onkeydown={editKey}
          oninput={syncMirror}
          onscroll={syncMirror}
          onkeyup={syncMirror}
          onblur={() => end(true)}
        />
      </div>
      {#if found}
        <span class="break"></span>
        <button
          class="offer"
          transition:fold={{ y: -3, duration: 240 }}
          use:present={setOffered}
          class:auto
          data-tip-key={auto ? "Will remind you (Settings › Days and reminders)" : "Add the reminder (Esc leaves it)"} data-tip-keys={auto ? null : "Enter"}
          onpointerdown={(e) => e.preventDefault()}
          onclick={() => end(true, true)}
        >
          <Icon name="clock" size={12} stroke={2.2} />{formatDueLong(found.due.getTime(), store.now)} · {auto ? t("reminds") : t("Remind?")}
        </button>
      {/if}
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="text" id={textId} ondblclick={start} onpointerdown={press}>{item.text}{#if linked}{" "}<ThingLink link={linked} />{/if}</span>
    {/if}
    {#if steps.length}
      <span class="count" class:all={allSteps} transition:widen={{ gap: 10 }} data-tip={stepsLabel}
        >{#if allSteps}<span class="all-tick" transition:widen={{ gap: 0, duration: 220 }}><Icon name="check" size={10} stroke={3} /></span>{/if}<span aria-hidden="true">{stepsDone}/{steps.length}</span><span class="visually-hidden">{stepsLabel}</span></span
      >
    {/if}
    {#if item.due_at != null && item.done_at == null && !editing}
      {@const pillTip = [item.alarm === "deadline" ? t("Deadline") : t("Reminder"), item.repeat ? repeatLabel(item.repeat) : ""].filter(Boolean).join(" · ")}
      <span class="pill" transition:widen={{ gap: 10 }} class:late class:ringing data-tip={pillTip}>
        <span class="visually-hidden">{t("{tip}:", { tip: pillTip })} </span>
        {#if item.alarm === "deadline"}<Icon name="hourglass" size={11} stroke={2.2} />{/if}
        {formatDue(item.due_at, store.now)}
        {#if item.repeat}<Icon name="repeat" size={11} stroke={2.2} />{/if}
      </span>
    {:else if item.due_at != null && item.done_at != null && item.repeat?.ticked && !editing}
      <!-- Ticked, waiting for its next day: when that is, quietly (never late, never ringing). -->
      {@const nextTip = [cap(nextOne(item.due_at, store.now)), repeatLabel(item.repeat)].join(" · ")}
      <!-- (Read once, as a sentence: "Every day, next one tomorrow at 07:30"; the time shown is
           the same words.) -->
      <span class="pill next" transition:widen={{ gap: 10 }} data-tip={nextTip}>
        <span class="visually-hidden">{t("{rule}, {next}", { rule: repeatLabel(item.repeat), next: nextOne(item.due_at, store.now) })}</span>
        <span aria-hidden="true">{formatDue(item.due_at, store.now)}</span>
        <Icon name="repeat" size={11} stroke={2.2} />
      </span>
    {/if}
    <span class="acts">
      <!-- (Pressed, it leaves the keyboard where it is: the steps' field takes it as it opens, and
           keeps it when it is open already.) -->
      {#if near && !nested && item.done_at == null}<button class="act" data-tip-key="Add steps" data-tip-keys="Ctrl+Enter" aria-labelledby={framed("Add steps to “{name}”", textId)} onmousedown={(e) => e.preventDefault()} onclick={() => openSteps()}
          ><Icon name="add-steps" size={15} /></button
        >{:else if near && below}<button class="act" data-tip-key="Add a step below" data-tip-keys="Ctrl+Enter" aria-labelledby={framed("Add a step below “{name}”", textId)} onmousedown={(e) => e.preventDefault()} onclick={() => onNextStep?.()}
          ><Icon name="add-steps" size={15} /></button
        >{/if}
      <button class="act" bind:this={menuBtn} data-item-menu={item.id} aria-haspopup="dialog" data-tip-key="Time, repeat, reminder, steps…" aria-labelledby={framed("Menu for “{name}”", textId)} aria-expanded={menuOpen} onclick={() => (cardOpen ? (cardOpen = null) : ((menuAt = onWall ? menuAnchor(menuBtn, 2) : null), (menuOpen = !menuOpen)))}
        ><Icon name="more" size={15} /></button
      >
    </span>
    {#if !onWall}{@render menus()}{/if}
  </div>

  {#if item.link || item.file || pics.length}
    <div class="attach" data-menu-line={item.id} transition:fold use:snap={lined}>
      {#if item.link}<LinkCard link={item.link} />{/if}
      {#if item.file}<FileCard path={item.file} />{/if}
      {#if pics.length}
        <div class="thumbs">
          {#each pics as p, i (p.id)}
            {@const src = store.thumbSrc(p)}
            <button class="thumb" in:blip aria-labelledby={wordId("Open picture")} data-tip-key="Open picture" ondblclick={() => openViewer(pics, i)} onclick={() => openViewer(pics, i)}>
              {#if src === NOT_OURS}
                <span class="pic-ph"><Icon name="image" size={16} stroke={1.7} /></span>
              {:else}
                <img {src} alt="" loading="lazy" decoding="async" draggable="false" onerror={() => thumbs.failed(p)} />
              {/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if steps.length || addingStep}
    <ul class="steps" bind:this={stepsEl} transition:fold>
      <!-- (Its field among them, just before the step it was opened before, else last: the steps
           typed in it come in above it, so it is never moved, nor the keyboard taken from it.) -->
      {#each stepRows as s (s === FIELD ? "field" : s.id)}
        {#if s === FIELD}
          <!-- (Drawn as one more step, a faint box where its tick box will be and its words where a
               step's are: never a line under the step above; owner, 2026-12-21.) -->
          <li class="add-step" transition:fold={{ duration: 260 }} onintroend={() => stepInput && noteAdd?.show(stepInput)}>
            <span class="ghost" aria-hidden="true"></span>
            <input
              bind:value={stepDraft}
              bind:this={stepInput}
              placeholder={t("A step, then Enter")}
              aria-labelledby={wordId("New step")}
              onkeydown={stepKey}
              onblur={stepLeft}
            />
          </li>
        {:else}
          <ItemRow item={s} nested {tint} {lined} taskOpen={item.done_at == null} onNextStep={() => openSteps("", s.id)} />
        {/if}
      {/each}
    </ul>
  {/if}
</li>

<!-- Its menu, and its History or When card in the menu's place: in its row on the board, in the
     Wall's own layer on a Wall. -->
{#snippet menus()}
  {#if menuOpen}
    <ItemMenu
      {item}
      at={menuAt}
      onClose={() => (menuOpen = false)}
      onAddStep={() => openSteps()}
      onStepBelow={below ? onNextStep : undefined}
      swap={swapping}
      {backFrom}
      onHistory={() => swapTo("history")}
      onCalendar={() => swapTo("calendar")}
    />
  {/if}
  {#if cardOpen === "history" && item.repeat}
    <RepeatHistory {item} at={menuAt} swap={swapping} onBack={() => swapTo(null)} onClose={() => (cardOpen = null)} />
  {/if}
  {#if cardOpen === "calendar"}
    <WhenCalendar {item} at={menuAt} swap={swapping} onBack={() => swapTo(null)} onClose={() => (cardOpen = null)} />
  {/if}
{/snippet}

<style>
  .wrap {
    list-style: none;
    transition: opacity 0.15s;
  }
  /* While carried, its place stays as a dashed gap (it fades in, and back out on the drop). */
  .row {
    outline: 1.5px dashed transparent;
    outline-offset: -1.5px;
  }
  .wrap.carried > .row {
    outline-color: var(--edge);
  }
  .row > *,
  .wrap > .attach,
  .wrap > .steps {
    transition: opacity 0.18s var(--ease-out);
  }
  .wrap.carried > .row > *,
  .wrap.carried > .attach,
  .wrap.carried > .steps {
    opacity: 0.25;
  }
  .row.focused {
    background: color-mix(in srgb, var(--focus-ring) 12%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--focus-ring);
  }
  .edit {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .mirror {
    position: absolute;
    left: -7px;
    right: 0;
    top: -2px;
    height: 24px;
    padding: 0 7px;
    overflow: hidden;
    white-space: pre;
    font: inherit;
    font-size: var(--t-base);
    line-height: 24px;
    color: transparent;
    pointer-events: none;
  }
  .mirror mark {
    background: transparent;
    color: transparent;
    text-decoration: underline dotted var(--late-ink);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  .edit .line-input {
    background: transparent;
  }
  /* The offer sits on its own line under the text, so the field keeps its width. */
  .row.offered {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .break {
    order: 9;
    flex-basis: 100%;
    height: 0;
  }
  .offer {
    order: 10;
    flex-shrink: 0;
    height: 22px;
    margin-left: 26px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-xs);
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    cursor: pointer;
    animation: offer-in 0.2s var(--ease-out);
  }
  .offer.auto {
    background: var(--chip);
    color: var(--soft);
  }
  @keyframes offer-in {
    from {
      opacity: 0;
      transform: translateX(-4px);
    }
  }
  .row {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 6px var(--s2);
    border-radius: var(--r-sm);
    transition: background-color 0.15s, box-shadow 0.15s, outline-color 0.18s var(--ease-out);
  }
  .row:hover,
  .row.menu-open {
    background: var(--hover);
    /* (Handed to its buttons, its words' end and its time, not looked for under a `:hover`: S13.) */
    --row-acts: 1;
    --row-time: 0;
  }
  /* (Pointed at or its menu open: the time gives way to its buttons rather than show cut under
     them; the menu's own head says it whole, just below. Nothing moves. App audit time L6.) */
  .pill,
  .row > .count {
    opacity: var(--row-time, 1);
    transition: opacity 0.15s var(--ease-out);
  }
  .row.keyed {
    --row-acts: 1;
    --row-time: 0;
  }
  .row.drop {
    --row-acts: 0;
    --row-time: 1;
    background: var(--hover);
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  /* "Drop to make it a step": fades up at the row's right end while a line is held over it, set
     on the row's top edge like a legend: over neither its own words and time nor the next
     row's. */
  .row::after {
    content: attr(data-drop-label);
    position: absolute;
    right: 10px;
    top: 0;
    z-index: 2;
    padding: 1px 7px;
    border-radius: 5px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-xs);
    font-weight: 600;
    pointer-events: none;
    display: none;
    opacity: 0;
    /* (One property for the place and the move: with `translate` beside `transform`, the build's
       minifier drops `translate`, and the label lay over the row's words in the app alone.) */
    transform: translateY(calc(-50% + 3px));
    transition: opacity 0.14s var(--ease-out), transform 0.18s var(--ease-out), display 0.18s allow-discrete;
  }
  @media (prefers-reduced-motion: reduce) {
    .row::after {
      transition: opacity 0.14s var(--ease-out), display 0.14s allow-discrete;
    }
  }
  .row.drop::after {
    display: block;
    opacity: 1;
    transform: translateY(-50%);
    @starting-style {
      opacity: 0;
      transform: translateY(calc(-50% + 3px));
    }
  }
  .nested .row {
    padding: 4px var(--s2) 4px 6px;
  }
  .box {
    flex-shrink: 0;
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
    /* Its colours ease while it is pointed at (in and out, the pointer still on its row) or ticked
       (`--box-ease`, below), never on a look change: that changes every row's colours at once, and
       easing them all worked the whole board's styles out again on every frame of it. Smooth
       round, S4. */
    transition:
      transform 0.18s var(--ease-out),
      background-color var(--box-ease, 0s),
      border-color var(--box-ease, 0s);
  }
  /* The steps' ring sits 4 px out from the box, on its middle (measured from the middle, so a
     border drawn thinner on some screens doesn't pull it off centre; a whole number of pixels
     out, so its line falls on the screen's pixels). */
  .box {
    position: relative;
  }
  .trace {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 24px;
    height: 24px;
    margin: -12px;
  }
  /* On ruled and grid paper a row is one 24 px line: the ring comes in to 3 px, so it stays
     clear of the row's edges (and of its frame when focused or dropped onto). */
  .trace.lined {
    width: 22px;
    height: 22px;
    margin: -11px;
  }
  /* The keyboard's ring goes round the steps' ring, not over it. */
  .box.traced:focus-visible {
    outline-offset: 6px;
  }
  /* Every step done: the ring has closed round the box, in full ink, and so has the box's own
     border: ready to be ticked (nothing ticks it for you). */
  .box.all {
    border-color: var(--ink);
  }
  .box.small {
    width: 14px;
    height: 14px;
    margin-top: 2px;
  }
  .box:hover {
    border-color: var(--ink);
  }
  .box:active {
    transform: scale(0.88);
  }
  .done .box {
    background: var(--done-box);
    border-color: var(--done-box);
  }
  .text {
    flex: 1;
    min-width: 0;
    font-size: var(--t-base);
    line-height: 1.4;
    overflow-wrap: anywhere;
    cursor: grab;
    user-select: none;
    --words-cut: var(--row-acts, 0);
    transition: --words-cut 0.12s;
  }
  .row.changing > .text {
    transition: color 0.2s, --words-cut 0.12s;
  }
  /* Its buttons showing over its words: the first line fades out before them, as they come and go
     (rowCut.ts). */
  .row.cut > .text {
    mask:
      linear-gradient(to right, #000 calc(100% - var(--cut) - 14px), rgb(0 0 0 / calc(1 - var(--words-cut))) calc(100% - var(--cut))) 0 0 / 100% 1lh no-repeat,
      linear-gradient(#000 0 0) 0 1lh / 100% calc(100% - 1lh) no-repeat;
  }
  /* (Its link is never under its buttons, two on a task, one on a step, nor under the room before
     them; with a time, that is what gives way to them.) */
  .row.linked > .text {
    padding-right: 66px;
  }
  .nested .row.linked > .text {
    padding-right: 38px;
  }
  .row.linked > .acts {
    padding-left: 0;
  }
  .nested .text {
    font-size: var(--t-md);
  }
  .done .text {
    color: var(--done-ink);
    text-decoration: line-through;
    text-decoration-color: var(--done-box);
  }
  .count {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    margin-top: 2px;
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 16px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .row.changing > .count {
    transition: color 0.2s, opacity 0.15s var(--ease-out);
  }
  .count.all {
    color: var(--soft);
  }
  .all-tick {
    display: inline-flex;
    padding-right: 3px;
  }
  .pill {
    flex-shrink: 0;
    margin-top: 1px;
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--chip);
    color: var(--soft);
    font-size: var(--t-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  /* (Ticked, its next time: quieter than a time still to do.) */
  .pill.next {
    background: transparent;
    color: var(--done-ink);
    font-weight: 400;
  }
  .pill.late,
  .pill.ringing {
    background: var(--danger-fill);
    color: #fff;
    font-weight: 600;
  }
  /* (Its words exactly where the line's were: back by its padding and its border, 7 px.) */
  .line-input {
    flex: 1;
    min-width: 0;
    height: 24px;
    margin: -2px 0 -2px -7px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
    outline: 0;
  }
  .acts {
    position: absolute;
    right: 4px;
    top: 3px;
    display: flex;
    gap: 2px;
    padding-left: var(--s4);
    /* (No ground of their own: the words fade out before them, `.cut`.) */
    opacity: var(--row-acts, 0);
    pointer-events: var(--row-acts-pe, none);
    transition: opacity 0.12s;
  }
  /* The pointer over the row shows its ⋯ and eases its box's colours through values the row
     hands down, not `.row:hover .acts` / `.row:hover > .box`: a `:hover` rule's parts are looked
     for in everything the pointer comes into or leaves, every ⋯ and box of a note on entering it
     (with the other such rules, ~680 elements of a big note on each press). Smooth round, S13. */
  .row:hover {
    --row-acts-pe: auto;
    --box-ease: 0.18s;
  }
  .row.changing {
    --box-ease: 0.18s;
  }
  /* (The pointer just gone from the box, its row too in the same move: its ink eases back as it
     came. lib/changing.svelte.ts `easeOut`; breakage fix round, board L1.) */
  .box:global([data-ease-out]) {
    --box-ease: 0.18s;
  }
  .nested .acts {
    top: 0;
  }
  .row.menu-open .acts,
  .acts:focus-within {
    opacity: 1;
    pointer-events: auto;
  }
  /* (A line held over it: its time stays in sight, not its ⋯.) */
  .row.drop .acts {
    opacity: 0;
  }
  /* (Nor in the gap a carried line leaves, its time showing there.) */
  .wrap.carried > .row > .acts {
    opacity: 0;
  }
  /* (Being edited: the field has the whole row, the end of what is typed never under the ⋯ and
     its fade. App audit board M5. A class, not a `:has()`: that made every restyle of a big board
     look into each row.) */
  .row.editing > .acts {
    opacity: 0;
    pointer-events: none;
  }
  .act {
    width: 26px;
    height: 26px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .act:hover {
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    color: var(--ink);
  }
  /* (A step under an idea: the card's white once pointed at, as the idea's own buttons. App audit
     board L5.) */
  .row.tint > .acts > .act:hover {
    background: var(--card-plain);
  }
  .attach {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 var(--s2) 6px 34px;
  }
  .nested .attach {
    padding-left: 28px;
  }
  .thumbs {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .thumb {
    width: 64px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    overflow: hidden;
    background: var(--chip);
    box-shadow: inset 0 0 0 1px var(--line);
    cursor: zoom-in;
  }
  .thumb img,
  .thumb .pic-ph {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .thumb .pic-ph {
    display: grid;
  }
  .steps {
    margin: -2px 0 2px 26px;
    padding: 0 0 0 6px;
    border-left: 1.5px solid var(--line);
  }
  /* One more step, as its rows are: its box in their boxes' column, its words where theirs start. */
  .add-step {
    list-style: none;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 26px;
    padding: 0 6px;
    color: var(--muted);
  }
  .ghost {
    flex: none;
    width: 14px;
    height: 14px;
    border: 1.5px dashed var(--box);
    border-radius: 4px;
    opacity: 0.75;
  }
  .add-step input {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-md);
    line-height: 1.4;
    color: var(--ink);
    outline: 0;
  }
  .add-step input::placeholder {
    color: var(--muted);
  }
</style>
