<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  import { DoneHold, glideOrder } from "../lib/doneHold.svelte";
  import { composing } from "../lib/compose";
  import Icon from "./Icon.svelte";
  import NoteMenu from "./NoteMenu.svelte";
  import ItemRow from "./ItemRow.svelte";
  import IdeaRow from "./IdeaRow.svelte";
  import AddLine from "./AddLine.svelte";
  import BlankLine from "./BlankLine.svelte";
  import NotePictures from "./NotePictures.svelte";
  import PathText from "./places/PathText.svelte";
  import KindDot from "./kinds/KindDot.svelte";
  import KindWord from "./kinds/KindWord.svelte";
  import { store, NO_ITEMS, NO_PICTURES } from "../lib/store.svelte";
  import { NO_BLANK_IDS, freshEnd, pressedIn } from "../lib/newNote";
  import { flushSync, getContext, setContext, tick, untrack } from "svelte";
  import { NOTE_ADD, type NoteAdd } from "../lib/noteAdd";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { fileDrop } from "../lib/filedrop.svelte";
  import { wallUi } from "../lib/wallUi.svelte";
  import { snap } from "../lib/snap";
  import { fold, fadeQuick, drawMark, crumbIn, crumbOut, veil, replay, quietly, type Played, type Replay } from "../lib/motion";
  import { SLICE_MARGIN, SLICE_MORE, lineMade, nextShown, sliceRows, unitHeight } from "../lib/noteSlices";
  import { liveLine } from "../lib/keys";
  import { START_WAIT, lastHeights } from "../lib/boardSlices";
  import { quietOut } from "../lib/shield";
  import { Changing } from "../lib/changing.svelte";
  import { allDone } from "../lib/allDone";
  import { groundLook, groundSwatch, markTone, type Tone } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import type { Item, Kind, Note } from "../lib/types";
  import { around, t } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { wordId } from "../lib/wordLabels";
  import { fromControl, onlyOnce } from "../lib/dblclick";
  import { crosses } from "../lib/rowCut";
  import { NARROW_HEAD, headWraps } from "../lib/headFit";
  import { warmCells } from "../lib/kindWords.svelte";
  import type { Point } from "../lib/contextmenu";
  import { WALL_CTX, menuAnchor, type WallCtx } from "../lib/wallMenus.svelte";
  import { wall } from "../lib/wall.svelte";
  import { footWall } from "../lib/wake";
  import { notesInside, openHere } from "../lib/things.svelte";
  import { page } from "../lib/page.svelte";
  import { inMemory } from "../lib/sample";
  import { firstWords as firstWordsOf, opensAsPage, pageMark } from "../lib/wayIn";

  let {
    note,
    items,
    tone,
    menuOpen,
    menuAt = null,
    lifted,
    tilt = -2.5,
    onMenu,
    onGrab,
    onWiden = null,
    width = null,
    stays = false,
    landing = false,
    onSlicing = null,
    from = null,
  }: {
    note: Note;
    items: Item[];
    tone: Tone;
    menuOpen: boolean;
    /** Its menu opened by a right-click: where (else under its ⋯). */
    menuAt?: Point | null;
    lifted: boolean;
    /** While lifted: its tilt (deg), swaying with the carry. */
    tilt?: number;
    onMenu: (open: boolean) => void;
    onGrab: (e: PointerEvent) => void;
    onWiden?: ((e: PointerEvent) => void) | null;
    /** Its head stays as a narrow card's, though it is a little wider now. */
    stays?: boolean;
    /** Its width on the board (its pictures show from their thumbs when sharp enough). */
    width?: number | null;
    /** On a Wall, gliding back to the columns: drawn as it is there (its "Then" foot, its tab). */
    landing?: boolean;
    /** Its lines are still coming a few a frame (true), or it is whole again (false). */
    onSlicing?: ((on: boolean) => void) | null;
    /** On a Wall, a visitor's path (its board's, where it lives), shown over its title. */
    from?: string[] | null;
  } = $props();

  /** On a Wall (WallView's context): its menu is drawn in the Wall's own layer at 100 %, and it is
   * brought into view by the camera, never by a scroll (lib/wallMenus.svelte.ts). */
  const onWall = getContext<WallCtx | undefined>(WALL_CTX);
  /** Brings part of it into view: on the board, the board scrolls; on a Wall, the camera moves. */
  function show(el: Element | null | undefined, block: "nearest" | "center", behavior: ScrollBehavior) {
    if (!el) return;
    if (onWall) onWall.reveal(el, block);
    else el.scrollIntoView({ block, behavior });
  }

  let lined = $derived(note.paper === "ruled" || note.paper === "grid");
  /** Its card colour (`Note.ground`): the whole card in it, its lines and corners in its tone, its
   * ideas a slip of it in its own ink (palette.ts `groundLook`). None: the paper's own, as before. */
  let gl = $derived(groundLook(groundSwatch(note.ground, store.custom), look.dark));
  let ground = $derived(gl?.ground ?? null);
  let rule = $derived(gl?.rule ?? tone.corner);
  let ideaTint = $derived(gl?.ideas ?? tone.bg);
  /** Its dot's colour once it is a page: a pale one deeper, to be read on this card (the dot keeps its own). */
  let deep = $derived(markTone(tone.dot, groundSwatch(note.ground, store.custom), look.dark, note.paper === "antique"));
  let focused = $derived(store.focus?.note === note.id && store.focus.item == null);

  function toggleFold() {
    store.setFolded(note, !note.folded);
  }

  // (Done ones at the end only when the note asks for it: one just ticked a moment later, gliding
  // there; lib/doneHold.)
  const hold = new DoneHold();
  $effect(() => () => hold.stop());
  let tasks = $derived(hold.order(items.filter((i) => i.kind === "task"), note.done_last));
  let tasksEl = $state<HTMLUListElement>();
  let ideas = $derived(items.filter((i) => i.kind === "idea"));

  // ---- A big note made a few lines a frame (smooth round, S9 b) ----
  // A note of many lines was made whole in one frame (each of a big board's notes: 110–140 ms at a
  // slow CPU). Now its first lines are made with it, and when those already reach past the bottom
  // of the part in sight the rest come a few a frame after, out of sight (a note whose first
  // lines end in sight is made whole before it is first drawn: it never grows under the eye).
  // Until then a spacer keeps about the room they will take. They arrive as they are, with no fold
  // in (motion.ts `quietly`). lib/noteSlices.ts.
  let shown = $state(untrack(() => (note.folded ? Infinity : sliceRows(tasks.length + ideas.length))));
  let shownTasks = $derived(shown >= tasks.length ? tasks : tasks.slice(0, shown));
  let shownIdeas = $derived(shown >= tasks.length + ideas.length ? ideas : ideas.slice(0, Math.max(0, shown - tasks.length)));
  let waiting = $derived(shown === Infinity ? 0 : Math.max(0, tasks.length + ideas.length - shownTasks.length - shownIdeas.length));
  /** The room of one line (or one of its steps) still to come (px): the spacer's room is that much
   * for each one waiting (lib/noteSlices `unitHeight`; last fix round, board H1). */
  let unitH = $state(30);
  let waitEl: HTMLElement | undefined = $state();
  /** The lines still to come, each counted with its steps (each shows as a row of its own). */
  let waitUnits = $derived(waiting ? units(tasks.slice(shownTasks.length)) + units(ideas.slice(shownIdeas.length)) : 0);
  function units(lines: Item[]): number {
    let n = 0;
    for (const it of lines) n += 1 + (stepsHere.get(it.id)?.length ?? 0);
    return n;
  }
  glideOrder(
    () => tasksEl,
    () => shownTasks.map((i) => i.id),
  );
  // Its lines' steps, given to its rows: the same map while none of them changed, so a write
  // elsewhere on the board (another note's line, a tick) never wakes its rows. (The store's
  // lists of steps are kept the same when unchanged: store `stepsOf`, lib/keyedLists.svelte.ts.)
  // App audit speed M12.
  let stepsWere: Map<number, Item[]> = new Map();
  let stepsHere = $derived.by(() => {
    const all = store.stepsOf;
    const next = new Map<number, Item[]>();
    for (const it of items) {
      const s = all.get(it.id);
      if (s) next.set(it.id, s);
    }
    const was = stepsWere;
    if (next.size === was.size && [...next].every(([id, s]) => was.get(id) === s)) return was;
    return (stepsWere = next);
  });
  // (The quick tour's lines live in the Inbox strip, never in a note.)
  let open = $derived(tasks.filter((t) => t.done_at == null).length);
  let pictures = $derived(store.picturesByNote.get(note.id) ?? NO_PICTURES);
  // Blank lines waiting to be filled in (a note made from a template): never counted.
  let blankIds = $derived(store.blanks[note.id] ?? NO_BLANK_IDS);
  let blanks = $derived({ task: blankIds.task.length, idea: blankIds.idea.length });
  // Every task done: a big faint check, the card softened, "All done" (ideas still counted).
  // (Not while blank tasks still wait to be written.)
  let done = $derived(tasks.length > 0 && !blanks.task && allDone(tasks, store.inboxIds.has(note.id)));
  // ---- Its page (step B): the lines mark, and its first words when it holds only writing ----
  // (Every note but the Inbox opens as a page, D10. Once it was written in, its mark's room is kept
  // in its head, emptied page or not: the mark comes and goes there, the title never moving.)
  let pageInfo = $derived(store.pageOf(note));
  let canPage = $derived(opensAsPage(note.id, store.inboxIds, inMemory));
  let mark = $derived(pageMark(pageInfo, canPage));
  let written = $derived(mark.shown);
  let pageRoom = $derived(mark.room);
  /** Only writing, no lines: its first words where "2 to do" would be (ARCHITECTURE §4). */
  let firstWords = $derived(firstWordsOf(pageInfo, canPage, tasks.length + ideas.length + blanks.task + blanks.idea));
  /** What it is ("Book"): the symbol in its dot, the word before "2 to do". */
  let kind = $derived(store.kindOf(note));
  /** Its lines mark: the note opened as a page, over the board or its Wall. */
  function openPage(e: MouseEvent) {
    if (e.detail && !pressed) return;
    if (strayKey(e)) return;
    openHere(note.id, onWall ? "wall" : "mark", "page", true, e.detail > 0);
  }
  /** Its page is out beside the board now (its own, never the open board's). */
  let aside = $derived(page.aside === note.id && canPage);
  // ---- Its dot, or its kind's symbol, is the thing itself: one click opens it, written in or not ----
  // (Pressed and moved, it carries the card as the rest of its head does: the carry begins only then, so
  // a press alone never touches what is selected on a Wall. A double click opens it once: its second
  // click is never for what came under it. Its colour and the rest are in its menu: ⋯, a right-click.)
  let dotEl = $state<HTMLButtonElement>();
  let dotPulled = false;
  /** On a Wall with a tool in hand (a thread, a zone, the hand…): a press on the card is the tool's, on its dot
   * and its lines mark too. */
  let toolsPress = $derived(!!onWall && wallUi.tool !== "select");
  /** Its head was pressed for itself. (A tool's press isn't, nor one the Wall took first: a thread's end, which
   * puts its tool down before the click comes.) */
  let pressed = false;
  function pressDot(e: PointerEvent) {
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      off();
      dotPulled = true;
      onGrab(e);
    };
    const off = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", off);
      window.removeEventListener("pointercancel", off);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", off);
    window.addEventListener("pointercancel", off);
  }
  /** A key on its dot or its lines mark, pressed by hand before and out of mind, its page out: a space typed for
   * that page never puts it away. (Come to by Tab, its ring shown, the key is for it.) */
  const strayKey = (e: MouseEvent) => !e.detail && aside && !(e.currentTarget as Element | null)?.matches(":focus-visible");
  function openDot(e: MouseEvent) {
    if (strayKey(e)) return;
    // (Let go over itself after a carry: that click is the carry's.)
    if (e.detail && (dotPulled || !pressed)) return;
    onlyOnce(e);
    openHere(note.id, onWall ? "wall" : "mark", isBoard ? undefined : "page", true, e.detail > 0);
  }
  /** A card that is a board: how many notes it has inside, at its foot, which opens it. (Null: a
   * plain note.) */
  let inside = $derived(notesInside(note));
  /** Its dot opens that board, as "O" does. (On the board's own Wall, its page: the board is open.) */
  let isBoard = $derived(inside != null && !(onWall && store.boardOfNote(note)?.id === store.openPlace?.id));
  let insideWords = $derived(inside ? t("{n} notes inside", { n: inside }) : t("No notes inside yet"));
  let meta = $derived(
    [done ? t("All done") : tasks.length ? t("{n} to do", { n: open }) : "", ideas.length ? t("{n} ideas", { n: ideas.length }) : ""].filter(Boolean).join(" · ") || firstWords,
  );
  // All done: "All done" always whole; what follows it (the ideas, "folded") goes first when the
  // line is short of room (a long title), never "All do…".
  let after = $derived([ideas.length ? t("{n} ideas", { n: ideas.length }) : "", note.folded ? t("folded") : ""].filter(Boolean).join(" · "));

  // The big check's size and place come from the card as it is open, so folding it fades the
  // check where it is (never shrinking and sliding with the card).
  let cardH = $state(0);
  let openH = $state<number | null>(null);
  let folding = false;
  let foldTimer: ReturnType<typeof setTimeout> | null = null;
  let wasFolded = untrack(() => note.folded);
  $effect(() => {
    const f = note.folded;
    if (f === wasFolded) return;
    wasFolded = f;
    folding = true;
    if (foldTimer) clearTimeout(foldTimer);
    foldTimer = setTimeout(() => {
      folding = false;
      if (!note.folded && cardEl) openH = cardEl.offsetHeight;
    }, 420);
    return () => foldTimer && clearTimeout(foldTimer);
  });
  $effect(() => {
    const h = cardH;
    if (h > 0 && !note.folded && !folding) untrack(() => (openH = h));
  });
  // While its lines are still coming, the board never leaves it undrawn (`onSlicing`): its box
  // would stay at the spacer's guess, out of the board's sight, and every jump past it would land
  // on the wrong note (last fix round, board H1). It tells the board it is whole a frame after its
  // last lines, once they are laid out and measured.
  $effect(() => {
    if (untrack(() => shown) === Infinity) return;
    let frame = 0;
    let slicing = false;
    let stopWait = () => {};
    const more = () => {
      frame = requestAnimationFrame(() => {
        quietly(() => {
          shown = nextShown(shown, tasks.length + ideas.length, SLICE_MORE);
          flushSync();
        });
        if (shown !== Infinity) more();
        else frame = requestAnimationFrame(() => ((slicing = false), onSlicing?.(false)));
      });
    };
    untrack(() => {
      // (One read for every note made in this round: the page is laid out once, as it would be for
      // the frame anyway.)
      const r = cardEl.getBoundingClientRect();
      const scroll = cardEl.closest<HTMLElement>(".scroll");
      const view = scroll?.getBoundingClientRect().bottom ?? window.innerHeight;
      if (!cardEl.isConnected || r.bottom <= view + SLICE_MARGIN) {
        shown = Infinity;
        return;
      }
      // (The spacer's room from the lines made, each row's own height (the spacer itself left
      // out); or the note's own last height, when the board has seen it whole.)
      const rows = [...cardEl.querySelectorAll<HTMLElement>(".tasks > li.wrap, .ideas > .idea-wrap")].map((el) => ({ h: el.offsetHeight, units: 1 + (el.querySelectorAll(".steps > li.wrap").length) }));
      unitH = unitHeight(rows, waitUnits, cardEl.offsetHeight - (waitEl?.offsetHeight ?? 0), lastHeights.get(note.id));
      slicing = true;
      onSlicing?.(true);
      makeWhole = () => {
        stopWait();
        cancelAnimationFrame(frame);
        quietly(() => {
          shown = Infinity;
          flushSync();
        });
        frame = requestAnimationFrame(() => ((slicing = false), onSlicing?.(false)));
      };
      // (The start-up's window still sliding in: the rest waits for it, as the board's other notes
      // do (`START_WAIT`), or for the board to be scrolled. Last fix round, board L3.)
      if (store.boardSettled) return more();
      const go = () => {
        stopWait();
        more();
      };
      const cap = setTimeout(go, START_WAIT);
      scroll?.addEventListener("wheel", go, { passive: true });
      scroll?.addEventListener("scroll", go, { passive: true });
      stopWait = () => {
        clearTimeout(cap);
        scroll?.removeEventListener("wheel", go);
        scroll?.removeEventListener("scroll", go);
        stopWait = () => {};
      };
    });
    return () => {
      makeWhole = null;
      stopWait();
      cancelAnimationFrame(frame);
      if (slicing) untrack(() => onSlicing?.(false));
    };
  });
  // The keyboard put on a line not made yet (an arrow pressed while it is still coming a few
  // lines a frame, a search's jump): made whole at once, and that line brought into sight, its
  // ring on it. (Breakage fix round, board L4.)
  let makeWhole: (() => void) | null = null;
  $effect(() => {
    const f = store.focus;
    if (!f || f.note !== note.id || f.item == null) return;
    const id = f.item;
    untrack(() => {
      if (shown === Infinity || !makeWhole || lineMade(id, [...shownTasks, ...shownIdeas], stepsHere)) return;
      // (After this update: made outside it, in one go, its lines arriving as they are.)
      queueMicrotask(() => {
        makeWhole?.();
        const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
        show(cardEl?.querySelector<HTMLElement>(liveLine(id)), "nearest", behavior);
      });
    });
  });

  // ---- The wake (the Wall W3b) ----
  // Woken by a "Then" thread (the card it comes from all done, lib/wake.ts): an "Up next" tab on
  // it, on the Wall (above it, as the mock-ups) and in the columns (hanging inside its top, where
  // a column has no room above it: its head makes room for it, and the board glides in step).
  let woke = $derived(wall.wokenAt(note.id) != null);
  // (Its edge and its head ease only as it wakes or falls asleep, never at a look change.)
  const wakeChange = new Changing(() => woke, 420);
  /** In the columns, its "Then" threads out on its board's Wall: a quiet "→ Delivery" at its foot
   * ("→ Delivery +2"), which goes to the Wall with that thread lit. */
  let footOn = $derived(footWall(!!onWall && !landing, store.view, store.openPlace));
  let out = $derived(footOn ? wall.outOf(footOn, note.id) : null);
  function toThread() {
    const board = footOn;
    if (!out || !board) return;
    // (Pressed from the keyboard: the keyboard comes with it, onto that thread on the Wall. W5.)
    wallUi.light = { board, id: out.link.id, at: Date.now(), keys: !!document.activeElement?.matches(":focus-visible") };
    wallUi.pick("wall");
  }
  /** The tab comes out of the card's edge: up out of its top on the Wall, down into it in the
   * columns. */
  function tab(_node: Element, { down }: { down: boolean }) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return { duration: 160, css: (k: number) => `opacity:${k}` };
    return {
      duration: 280,
      easing: (k: number) => 1 - Math.pow(1 - k, 3),
      css: (k: number) => `clip-path:inset(${down ? `0 0 ${((1 - k) * 100).toFixed(1)}% 0` : `${((1 - k) * 100).toFixed(1)}% 0 0 0`});transform:translateY(${((1 - k) * (down ? -4 : 4)).toFixed(2)}px)`,
    };
  }

  // (A picture of a Wall carried over it there: it would take it, W2b.)
  let dropHere = $derived(
    (itemDrag.target?.kind === "note" && itemDrag.target.id === note.id) || fileDrop.note === note.id || wallUi.takes === note.id,
  );
  // (Its border eases to the ink and back only as a line or a file is held over it, never on a
  // look change: lib/changing.svelte.ts. Smooth round, S4.)
  const dropChange = new Changing(() => dropHere);

  // ---- Its lines: made once, then kept while it is folded (smooth round, S9 a) ----
  // Folding took the body off the page and unfolding made every line of it again (a 70-line
  // note: ~280 ms at a slow CPU). Now the body stays: folded, it is shut (`content-visibility:
  // hidden`: neither drawn nor laid out, and out of the keyboard's, the pointer's and screen
  // readers' reach: lib/shield.ts `quietOut`'s marker, which the keys' live lines skip), and
  // unfolding only shows it again. It folds and unfolds with the same motion as before (`fold`,
  // played by motion.ts `replay`). A note folded when it is made makes its body the first time it
  // unfolds.
  const BODY_FOLD = { y: -6, duration: 340, room: 1, show: 0.15 };
  let made = $state(untrack(() => !note.folded));
  /** The body was just made by an unfold: it comes in with the fold. */
  let madeByUnfold = false;
  $effect.pre(() => {
    if (note.folded || untrack(() => made)) return;
    madeByUnfold = true;
    made = true;
  });
  function shutter(node: HTMLElement, folded: boolean) {
    let open = !folded;
    let run: Replay | null = null;
    /** Its sizes while a run is under way (turned back, it goes back with the same ones). */
    let sizes: Played | null = null;
    let asked = 0;
    const shut = (on: boolean) => node.classList.toggle("shut", on);
    function go(to: 0 | 1) {
      // (Out of reach at once on its way out, as Svelte's outro made it; back at once on its way in.)
      node.inert = !to;
      if (to) shut(false);
      // (Its sizes read and its frames started once the page is written, as Svelte's own `fold`.)
      const me = ++asked;
      queueMicrotask(() => {
        if (me !== asked || !node.isConnected) return;
        const from = run ? run.t() : 1 - to;
        run?.cancel();
        if (!sizes) {
          const f = fold(node, BODY_FOLD, { direction: "both" });
          sizes = typeof f === "function" ? f() : f;
        }
        run = replay(node, sizes, to, from, () => {
          run = null;
          sizes = null;
          if (!to) shut(true);
        });
      });
    }
    if (folded) {
      node.inert = true;
      shut(true);
    } else if (madeByUnfold) {
      madeByUnfold = false;
      go(1);
    }
    return {
      update(f: boolean) {
        if (open === !f) return;
        open = !f;
        go(open ? 1 : 0);
      },
      destroy() {
        asked++;
        run?.cancel();
      },
    };
  }

  // Glow when jumped to (search, a notification). With a line to show (the Calendar's "Show on its
  // board"): the note centred when it fits the board's room, else its line, which is lit there,
  // never left below the fold of a tall note (app audit time M4).
  let cardEl: HTMLElement = $state(null!);
  const GLOW_FRESH_MS = 3000;
  $effect(() => {
    const g = store.glow;
    if (!g || g.id !== note.id || !cardEl) return;
    // (The copy out of sight, a board waiting under its Wall or a Wall made ready under its board,
    // never: the one shown glows and is brought into view.)
    if (cardEl.closest("[data-away]")) return;
    // (Only a jump just made: the note made again later, its board opened again or made a few
    // notes at a time, never scrolls the board back to it nor glows again.)
    if (Date.now() - g.at > GLOW_FRESH_MS) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    // (The line to show: the jump's, else the line the keyboard was put on in it: Search over the
    // Calendar, whose glow waits for the board and carries no line (it never lights it). As Board's
    // `aimAgain` does. Pre-release fix round, board M3.)
    const f = untrack(() => store.focus);
    const line = g.line ?? (f?.note === note.id ? f.item : null);
    const row = line != null ? cardEl.querySelector<HTMLElement>(`[data-line="${line}"]`) : null;
    const room = cardEl.closest<HTMLElement>(".scroll")?.clientHeight ?? window.innerHeight;
    // (A note made on a Wall glows where it came in, in view: the camera stays. W1b fix round M5.)
    if (!g.stay) {
      if (row && cardEl.getBoundingClientRect().height > room * 0.9) show(row, "center", behavior);
      else show(cardEl, "center", behavior);
    }
    cardEl.animate(
      [
        { boxShadow: "0 0 0 0 rgba(233,196,106,0)" },
        { boxShadow: "0 0 0 4px rgba(233,196,106,0.75)", offset: 0.25 },
        { boxShadow: "0 0 0 4px rgba(233,196,106,0.6)", offset: 0.7 },
        { boxShadow: "0 0 0 0 rgba(233,196,106,0)" },
      ],
      { duration: 1600, easing: "ease-out" },
    );
  });

  let editingTitle = $state(false);
  let titleDraft = $state("");

  function focusSelect(el: HTMLInputElement) {
    // (A new note's title, where it was just clicked: in sight already.)
    el.focus({ preventScroll: fresh });
    el.select();
  }

  /** The #tag that finds this note: its first word ("#hub"). */
  function tagFor(n: { title: string }): string {
    return noteTitle(n).toLowerCase().split(/\s/)[0];
  }

  function startTitle() {
    titleDraft = noteTitle(note);
    editingTitle = true;
  }
  async function endTitle(save: boolean) {
    if (!editingTitle) return;
    editingTitle = false;
    if (save) await store.rename(note, titleDraft);
  }

  // ---- A new note from the board's right-click menu: its title waits to be typed ----
  /** Its title field is the new note's (empty, "Title of the note" in it). */
  let fresh = $state(false);
  /** Taken away again: fading off the board. */
  let leaving = $state(false);
  /** When the note was last pressed (anywhere in it). */
  // (A right-click's menu takes the keyboard as the button comes up, however long it was held: on
  // a Wall the press leaves it where it is. So the right-click itself counts as a press too.)
  let pressedAt: number | null = null;
  $effect(() => {
    if (store.fresh !== note.id) return;
    // (Only the card shown takes the new note's title: never a copy out of sight as well.)
    if (cardEl?.closest("[data-away]")) return;
    untrack(() => {
      if (editingTitle && fresh) return;
      titleDraft = "";
      fresh = true;
      editingTitle = true;
    });
  });
  /** Enter: named (or left "New note" with nothing typed), and the keyboard goes on into it.
   * Esc, or a click away, with nothing typed: the note goes again. */
  async function endFresh(how: "enter" | "esc" | "blur", e?: FocusEvent) {
    if (!editingTitle || !fresh) return;
    // (In the note: the keyboard went to something in it, or it was pressed anywhere in it.)
    const inside = (e?.relatedTarget instanceof Node && !!cardEl?.contains(e.relatedTarget)) || (how === "blur" && pressedIn(pressedAt, performance.now()));
    const end = freshEnd(how, titleDraft, { inside, windowFocused: document.hasFocus() });
    if (end === "wait") return;
    fresh = false;
    if (end === "drop") {
      // (Its empty field stays as the card fades away: no "New note" showing for a moment.)
      leaving = true;
      if (document.activeElement instanceof HTMLElement && cardEl?.contains(document.activeElement)) document.activeElement.blur();
      if (await store.dropNew(note.id)) return;
      leaving = false;
      editingTitle = false;
      return;
    }
    editingTitle = false;
    if (end === "name") await store.nameNew(note, titleDraft);
    else store.fresh = null;
    if (how === "enter") void goOn("title");
  }
  /** The keyboard goes on down the note: to its first blank line (of a kind after `from`), else
   * its "+ Add" field. */
  async function goOn(from: "title" | Kind) {
    await tick();
    const order = from === "title" ? [".tasks .blank input", ".idea-blank input"] : from === "task" ? [".idea-blank input"] : [];
    for (const q of order) {
      const el = cardEl?.querySelector<HTMLInputElement>(q);
      if (el) return el.focus({ preventScroll: true });
    }
    adding = true;
  }

  // "+ Add" at the end of the note; a click in the note's empty space opens it too.
  let adding = $state(false);
  /** Its tasks' steps being written (their fields open): "+ Add" says the key that comes to it. */
  let stepping = $state(0);
  setContext<NoteAdd>(NOTE_ADD, {
    next: () => openAdd(),
    writing: () => {
      stepping++;
      return () => void stepping--;
    },
    show: (el) => showAdd(el),
  });
  /** Asked from its menu ("Add"): the field takes the keyboard, open already or not. */
  let addAsk = $state(0);
  /** "Add" in its menu: its own "+ Add" opens, the keyboard in it, where the owner was looking.
   * It no longer points the entry line at the top at the note: "the Focus went somewhere you
   * don't know" (owner, 2026-12-17; #note there still works). Folded, it unfolds first. */
  function openAdd() {
    if (!note.folded) {
      adding = true;
      addAsk++;
      return;
    }
    // (Folded: the field is made in the same change as the unfold, its kinds' row as it is (no
    // fold of its own: `quietly`), so the body's unfold, measured once that change is written
    // (`shutter`), opens to the note with its field, never 36 px short and a jump at its end.
    // Audit A M2. The body is within reach by the time the field takes the keyboard.)
    void store.setFolded(note, false);
    quietly(() => {
      adding = true;
      addAsk++;
      flushSync();
    });
  }
  /** The field brought into view as it opens and once its kinds are in: the board scrolls just
   * enough, or a Wall's camera moves. */
  function showAdd(el: Element) {
    show(el, "nearest", window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
  }
  let last = $derived<"tasks" | "ideas" | "pictures" | "empty" | "writing">(ideas.length || blanks.idea ? "ideas" : pictures.length ? "pictures" : tasks.length || blanks.task ? "tasks" : written ? "writing" : "empty");
  const NOT_EMPTY = "button, input, textarea, a, [data-line], .add-row, .pics, .attach, .idea-attach, [role='dialog'], [role='menu'], [role='group']";
  /** Where a press in the note's empty space began (a click that ends a line's carry, its press
   * on the line and its release over the empty space, isn't one). */
  let pressedEmpty: { x: number; y: number } | null = null;
  function emptyPress(e: PointerEvent) {
    pressedEmpty = e.button === 0 && !(e.target as HTMLElement).closest(NOT_EMPTY) ? { x: e.clientX, y: e.clientY } : null;
  }
  function emptyClick(e: MouseEvent) {
    const p = pressedEmpty;
    pressedEmpty = null;
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) return;
    if ((e.target as HTMLElement).closest(NOT_EMPTY)) return;
    if (window.getSelection()?.toString()) return;
    openAdd();
  }

  // On a Wall, its menu open is drawn in the Wall's layer at 100 %, under its ⋯ (or where it was
  // right-clicked), while it is open (and as it goes).
  let moreBtn = $state<HTMLButtonElement>();
  let wallAt = $state.raw<Point | null>(null);
  $effect(() => {
    if (!onWall || !menuOpen) return;
    untrack(() => (wallAt = menuAt ?? menuAnchor(moreBtn)));
    return onWall.menus.open(`note:${note.id}`, note.id, wallMenu, () => onMenu(false));
  });

  // A note with a page: its ⋯ and fold arrow, hidden until it is pointed at, take no room from its name,
  // which runs up to its lines mark. As they come, what is under them fades out before them, as a line's
  // words do under its buttons (lib/rowCut.ts), and back as they go. (Before any page, as 1.5.6.)
  let headEl = $state<HTMLElement>();
  let titleCut = $state(0);
  let metaCut = $state(0);
  /** Measured as the pointer or the keyboard comes into the card, in its own px (any zoom of a Wall). */
  function measureCut() {
    const head = headEl;
    const more = head?.querySelector<HTMLElement>(".more");
    if (!pageRoom || !head || !more || note.folded) return void (titleCut = metaCut = 0);
    const end = more.parentElement!;
    const left = end.offsetLeft + more.offsetLeft;
    const top = end.offsetTop + more.offsetTop;
    // (Only what is on their line: the count under a name in a narrow card isn't under them.)
    const over = (el: HTMLElement | null) => (el && el.offsetTop < top + more.offsetHeight - 6 && el.offsetTop + el.offsetHeight > top + 6 ? Math.max(0, el.offsetLeft + el.offsetWidth - left + 2) : 0);
    titleCut = over(head.querySelector<HTMLElement>(":scope > .title"));
    metaCut = over(head.querySelector<HTMLElement>(":scope > .meta"));
  }
  /** Its ⋯ or fold arrow has the keyboard: they show, the words fade before them. */
  let keyed = $state(false);
  /** The pointer, or the keyboard, is in the card. */
  let inIt = $state(false);
  function cutIn(e: PointerEvent | FocusEvent) {
    if (e.type === "focusin") keyed = !!(e.target as Element).closest?.(".head > .end") && (e.target as Element).matches?.(":focus-visible");
    if (crosses(e)) (measureCut(), (inIt = true));
  }
  function cutOut(e: PointerEvent | FocusEvent) {
    if (crosses(e)) inIt = false;
  }
  // (And again for as long as they show, whatever changes what is on their line: the card made wider or narrower
  // as the board makes room for a page, its first words in, its name changed. Before that frame is painted.)
  $effect(() => {
    const head = headEl;
    if (!head || !(inIt || keyed || menuOpen)) return;
    void [pageRoom, note.folded, editingTitle, metaUnder];
    const ro = new ResizeObserver(measureCut);
    for (const el of [head, ...head.querySelectorAll(":scope > :is(.title, .meta)")]) ro.observe(el);
    untrack(measureCut);
    return () => ro.disconnect();
  });
  $effect(() => {
    if ((inIt || focused) && kind && canPage) untrack(() => void warmCells(note.id));
  });
  /** In a wide card, a name too long for its line has the count under it, as in a narrow one: beside it, the
   * count had no room left at all. */
  let metaUnder = $derived((width ?? 0) > NARROW_HEAD && !editingTitle && (stays || headWraps(noteTitle(note), width!, pageRoom)));

  function grab(e: PointerEvent) {
    dotPulled = false;
    pressed = e.button === 0 && !toolsPress;
    // (Forgotten at the next press anywhere, before a Wall can take that one, a thread's end: its click is
    // not this card's.)
    if (pressed) addEventListener("pointerdown", () => (pressed = false), { capture: true, once: true });
    if (e.button !== 0 || editingTitle) return;
    const on = (e.target as HTMLElement).closest("button, input");
    if (on && on === dotEl && !toolsPress) return pressDot(e);
    if (!on || on === dotEl) onGrab(e);
  }
</script>

<article
  class="card paper-{note.paper ?? 'plain'}"
  class:lined
  class:lifted
  class:folded={note.folded}
  class:focused
  class:drop={dropHere}
  class:changing={dropChange.on}
  class:done
  class:woke
  class:woke-in={woke && (!onWall || landing)}
  class:wake-changing={wakeChange.on}
  class:has-foot={!!out || inside != null}
  class:tinted={!!ground}
  class:turned={aside}
  aria-label={woke ? t("Up next: {note}", { note: noteTitle(note) }) : noteTitle(note)}
  data-drop-note={note.id}
  bind:this={cardEl}
  bind:clientHeight={cardH}
  onpointerdowncapture={() => (pressedAt = performance.now())}
  oncontextmenucapture={() => (pressedAt = performance.now())}
  style:--rule={rule}
  style:--tint-ground={ground}
  style:--turned={aside ? deep : null}
  style:--lift-tilt={lifted ? `${tilt.toFixed(2)}deg` : null}
  onpointerover={cutIn}
  onpointerout={cutOut}
  onfocusin={cutIn}
  onfocusout={(e) => (cutOut(e), keyed) && !(e.relatedTarget instanceof Element && e.relatedTarget.closest(".head > .end")) && (keyed = false)}
>
  <div class="lift-shadow" aria-hidden="true"></div>
  <div class="peel" style:--peel={rule} aria-hidden="true"></div>
  {#if woke}
    <!-- (Said in the card's own label, "Up next: Wallpaper".) -->
    <span class="next-tab" aria-hidden="true" class:inside={!onWall || landing} transition:tab={{ down: !onWall }}><Icon name="sparkle" size={12} stroke={2.2} />{t("Up next")}</span>
  {/if}
  {#if onWiden && !note.folded}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- (Only seen as the card is pointed at: no fade of its own, which showed it on every card for a moment as
         the board went from one column to several.) -->
    <div class="grip" data-tip-key={note.wide ? "Drag left to make it normal width" : "Drag right to make it wide"} onpointerdown={onWiden} aria-hidden="true"><span class="grip-bar"></span></div>
  {/if}

  {#if from?.length}
    <!-- (A visitor on a Wall: where it lives, left to right, its board a little stronger. Part of
         its head: it moves the card as the head does.) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="from" title={from.join(" › ")} onpointerdown={grab}>
      <span class="visually-hidden">{t("From {board}", { board: from.join(" › ") })}</span>
      <span class="from-path" aria-hidden="true"><PathText parts={from} /></span>
    </div>
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="head" class:editing={editingTitle} class:visitor={!!from?.length} class:paged={pageRoom} class:acts={menuOpen || keyed} class:title-cut={!!titleCut} class:meta-cut={!!metaCut} class:meta-under={metaUnder} style:--title-cut={titleCut ? `${titleCut}px` : null} style:--meta-cut={metaCut ? `${metaCut}px` : null} bind:this={headEl} onpointerdown={grab} ondblclick={(e) => !fromControl(e, e.currentTarget) && startTitle()}>
    {#if canPage}
      <!-- (At rest it is the note's dot, or the symbol of what it is. The card pointed at, or with the keyboard, the
           dot becomes a small page, one shape into the other: what a click opens. It stays one while that page is
           out beside the board: whose page it is.) -->
      <button class="dot opens" class:plain={!kind} class:board={isBoard} class:ready={!toolsPress} bind:this={dotEl} aria-pressed={isBoard ? undefined : aside} aria-label={isBoard ? t("Open the board “{name}”", { name: noteTitle(note) }) : t("Open “{name}” as a page", { name: noteTitle(note) })} data-tip-key={toolsPress ? null : isBoard ? "Open the board" : aside ? "Put its page away" : "Open as a page"} data-tip-keys={toolsPress ? null : "O"} onclick={openDot}
        >{#if kind}<KindDot {kind} colour={tone.dot} />{/if}<span class="swatch" style:background={tone.dot}></span>{#if !kind}<svg class="leaf" viewBox="0 0 24 24" aria-hidden="true" style:--dot={tone.dot} style:--deep={deep}
            ><path class="shape" />{#if isBoard}<path class="in" d="M7.9 7h2.6a0.9 0.9 0 0 1 0.9 0.9v2.8a0.9 0.9 0 0 1-0.9 0.9h-2.6a0.9 0.9 0 0 1-0.9-0.9v-2.8a0.9 0.9 0 0 1 0.9-0.9zM13.5 7h2.6a0.9 0.9 0 0 1 0.9 0.9v5.6a0.9 0.9 0 0 1-0.9 0.9h-2.6a0.9 0.9 0 0 1-0.9-0.9v-5.6a0.9 0.9 0 0 1 0.9-0.9zM7.9 12.8h2.6a0.9 0.9 0 0 1 0.9 0.9v2.4a0.9 0.9 0 0 1-0.9 0.9h-2.6a0.9 0.9 0 0 1-0.9-0.9v-2.4a0.9 0.9 0 0 1 0.9-0.9z" />{:else}<path class="flap" /><path class="line" /><path class="line last" />{/if}</svg
          >{/if}</button
      >
    {:else}
      <span class="dot" aria-hidden="true"><span class="swatch" style:background={tone.dot}></span></span>
    {/if}
    {#if editingTitle}
      <input
        class="title-input"
        bind:value={titleDraft}
        use:focusSelect
        aria-labelledby={wordId("Note title")}
        placeholder={fresh || leaving ? t("Title of the note") : null}
        onkeydown={(e) => {
          if (composing(e)) return;
          if (e.key === "Enter") {
            if (fresh) endFresh("enter");
            else endTitle(true);
          }
          if (e.key === "Escape") {
            e.stopPropagation();
            if (fresh) endFresh("esc");
            else endTitle(true);
          }
        }}
        onblur={(e) => (leaving ? undefined : fresh ? endFresh("blur", e) : endTitle(true))}
      />
    {:else}
      <h3 class="title">{noteTitle(note)}</h3>
    {/if}
    <span class="meta" class:whole={done}
      >{#key done}<span class="words" class:parts={done} class:is={!!kind} in:crumbIn out:crumbOut
          >{#if done}<span class="part"
              >{#if note.folded}<span class="tick" transition:fadeQuick={{ duration: 180 }}><Icon name="check" size={10} stroke={3} /></span>{/if}{#if kind}<KindWord note={note.id} {kind} />{/if}{t("All done")}</span
            >{#if after}<span class="part rest">&nbsp;· {after}</span>{/if}{:else}{#if kind}<KindWord note={note.id} {kind} alone={!meta && !note.folded} />{/if}{meta}{note.folded ? ` · ${t("folded")}` : ""}{/if}</span
        >{/key}</span
    >
    <span class="end">
    <button class="more" bind:this={moreBtn} class:shown={menuOpen} aria-haspopup="dialog" aria-label={t("Menu for “{name}”", { name: noteTitle(note) })} data-tip-key="Note menu" aria-expanded={menuOpen} onclick={() => onMenu(!menuOpen)}><Icon name="more" size={16} /></button>
    <button class="chev" class:shown={note.folded} aria-label={note.folded ? t("Unfold “{name}”", { name: noteTitle(note) }) : t("Fold “{name}” to its title", { name: noteTitle(note) })} aria-expanded={!note.folded} data-tip-key={note.folded ? "Unfold" : "Fold to its title"} data-tip-keys="F" onclick={toggleFold}
      ><Icon name={note.folded ? "chev-down" : "chev-up"} size={15} stroke={2.2} /></button
    >
    {#if pageRoom}
      <!-- (Its page holds something: its lines mark, always shown (a touch has no hover), last in
           the head, as 9-first draws it. Its room stays while the page is emptied.) -->
      <span class="page-room">
        {#if written}
          <button class="page-mark" aria-label={t("“{name}” has writing in it: open its page", { name: noteTitle(note) })} data-tip-key="Open as a page" data-tip-keys="O" onclick={openPage} transition:fadeQuick={{ duration: 160 }}><Icon name="page" size={15} /></button>
        {/if}
      </span>
    {/if}
    </span>
  </div>

  {#if made}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (its "+ Add" button is the way in by keyboard) -->
  <div class="body" use:quietOut use:shutter={!!note.folded} onpointerdown={emptyPress} onclick={emptyClick}>
  {#if tasks.length || blanks.task}
    <ul class="tasks" bind:this={tasksEl} transition:fold>
      {#each shownTasks as it (it.id)}
        <ItemRow item={it} {lined} steps={stepsHere.get(it.id) ?? NO_ITEMS} doneLast={!!note.done_last} />
      {/each}
      {#each blankIds.task as id, i (id)}
        <BlankLine noteId={note.id} {id} kind="task" first={i === 0} {lined} name={noteTitle(note)} onEnd={goOn} />
      {/each}
    </ul>
  {/if}

  {#if waiting}<div class="waiting" aria-hidden="true" bind:this={waitEl} style:height="{waitUnits * unitH}px"></div>{/if}

  <div use:snap={lined}><NotePictures {pictures} {width} /></div>

  {#if ideas.length || blanks.idea}
    <div class="ideas" transition:fold class:alone={!tasks.length && !blanks.task && !pictures.length} style:--tint={ideaTint} style:--idea-ink={gl?.ink ?? tone.ink} style:--corner={rule}>
      <span class="fold" aria-hidden="true"></span>
      {#each shownIdeas as it (it.id)}
        <IdeaRow item={it} {lined} gap={lined ? 0 : 7} steps={stepsHere.get(it.id) ?? NO_ITEMS} doneLast={!!note.done_last} />
      {/each}
      {#each blankIds.idea as id, i (id)}
        <BlankLine noteId={note.id} {id} kind="idea" first={i === 0} {lined} name={noteTitle(note)} onEnd={goOn} />
      {/each}
    </div>
  {/if}

  {#if !tasks.length && !ideas.length && !pictures.length && !blanks.task && !blanks.idea && !written}
    {@const [before, after] = around(t("Empty. Add a line here, or type {tag} above."), "{tag}")}
    <p class="empty" transition:fold>{before}<b>#{tagFor(fresh && titleDraft.trim() ? { title: titleDraft } : note)}</b>{after}</p>
  {/if}
  <AddLine noteId={note.id} name={noteTitle(note)} {lined} tint={ideas.length || blanks.idea ? ideaTint : null} after={last} bind:active={adding} ask={addAsk} stepping={stepping > 0} onShow={showAdd} />
  {#if out}
    {@const to = noteTitle(out.to)}
    <!-- (Its threads are drawn on the Wall only: this goes there, that thread lit.) -->
    <div class="next-foot" class:tinted={ideas.length || blanks.idea} style:--foot-tint={ideaTint} transition:fold>
      <button class="to" aria-label={out.more ? t("Show its threads on the wall (to “{name}” and {n} more)", { name: to, n: out.more }) : t("Show its thread to “{name}” on the wall", { name: to })} data-tip-key="Show on the wall" onclick={toThread}
        ><span class="arrow" aria-hidden="true"><Icon name="arrow-right" size={13} stroke={2} /></span><span class="name">{to}</span>{#if out.more}<span class="more-n" aria-hidden="true">+{out.more}</span>{/if}</button
      >
    </div>
  {/if}
  {#if inside != null}
    <!-- (Its card stays where it was made a board: its foot says so, and goes there. 11-board.) -->
    <div class="inside" transition:fold>
      <button class="in" aria-label={`${t("Open the board “{name}”", { name: noteTitle(note) })}, ${insideWords}`} data-tip-key="Open the board" onclick={() => openHere(note.id, onWall ? "wall" : "mark")}
        ><span class="in-icon" aria-hidden="true"><Icon name="board" size={14} /></span>{#key insideWords}<span class="in-words" in:crumbIn out:crumbOut>{insideWords}</span>{/key}<span class="in-go" aria-hidden="true"><Icon name="chev-right" size={13} stroke={2} /></span></button
      >
    </div>
  {/if}
  </div>
  {/if}

  <!-- All done: a big faint check across the lower right, over the words but blended into the
       paper (so it reads as behind them), never in the way of a click. It goes with the body
       when the note folds. -->
  {#if !note.folded}
    <!-- (The card's open height is set here, on the only thing that reads it: on the card, every
         change of it, a note size say, worked out the styles of everything in every note again.) -->
    <div class="done-layer" aria-hidden="true" transition:veil={{ duration: 220 }} style:--open-h={openH ? `${openH}px` : null}>
      <svg class="done-mark" viewBox="0 0 120 96" fill="none">
        {#if done}<path d="M15 53 C24 61 34 71 44 80 C61 56 81 34 105 15" pathLength="1" transition:drawMark={{ delay: 120 }} />{/if}
      </svg>
    </div>
  {/if}

  {#if menuOpen && !onWall}
    <NoteMenu {note} at={menuAt} onClose={() => onMenu(false)} onAdd={openAdd} />
  {/if}
</article>

<!-- (On a Wall, its menu is drawn in the Wall's own layer: `onWall.menus`.) -->
{#snippet wallMenu()}
  <!-- (Gone as it is closed: the layer keeps it only for its way out. It stood there a third of a second
       more, taking presses.) -->
  {#if menuOpen}
    <NoteMenu {note} at={wallAt} card={cardEl} onClose={() => onMenu(false)} onAdd={openAdd} />
  {/if}
{/snippet}

<style>
  .card {
    position: relative;
    container-type: inline-size;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
    transform-origin: 50% 30%;
    transition: transform 0.18s var(--ease-out);
  }
  /* Its page is out beside the board: its edge in its own colour, thin. */
  .card.turned {
    border-color: color-mix(in srgb, var(--turned) 62%, var(--line));
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--turned) 42%, transparent),
      var(--card-shadow);
  }
  /* (Its border eases only while a line or a file held over it comes or goes: a look change
     never eases every card's border. Smooth round, S4.) */
  .card.changing {
    transition: transform 0.18s var(--ease-out), border-color 0.15s;
  }
  /* (The tilt is set on the card alone, a property its contents don't inherit: a carry restyles
     the card on each move, not everything in it. Its own layer while lifted: it is drawn once,
     then only moved and turned.) */
  .card.lifted {
    transform: rotate(var(--lift-tilt)) scale(1.04);
    transition: transform 0.12s linear;
    will-change: transform;
  }
  .card.drop {
    border-color: var(--ink);
    box-shadow: var(--card-shadow), 0 0 0 1px var(--ink);
  }
  .lift-shadow {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: var(--lift-shadow);
    opacity: 0;
    transition: opacity 0.2s var(--ease-out);
    pointer-events: none;
  }
  .lifted .lift-shadow {
    opacity: 1;
  }
  .peel {
    position: absolute;
    left: -1px;
    top: -1px;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 18px 18px 0 0;
    border-color: var(--peel) transparent transparent transparent;
    border-top-left-radius: var(--r-lg);
    opacity: 0;
    transition: opacity 0.16s;
    pointer-events: none;
    z-index: 1;
  }
  .lifted .peel {
    opacity: 1;
  }

  /* ---- Up next (the Wall W3b) ---- */
  /* Woken: its edge in the wake's colour, and its tab. */
  .card.woke {
    border-color: var(--up-next);
    box-shadow: var(--card-shadow), 0 0 0 0.5px var(--up-next);
  }
  /* (Its page out beside the board: Up next's edge, and its own colour round it.) */
  .card.woke.turned {
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--turned) 62%, transparent),
      var(--card-shadow);
  }
  .card.woke.focused {
    box-shadow: var(--card-shadow), 0 0 0 3px var(--ground), 0 0 0 5px var(--focus-ring);
  }
  .card.woke.drop {
    border-color: var(--ink);
    box-shadow: var(--card-shadow), 0 0 0 1px var(--ink);
  }
  .card.wake-changing {
    transition:
      transform 0.18s var(--ease-out),
      border-color 0.26s var(--ease-out),
      box-shadow 0.26s var(--ease-out);
  }
  /* On the Wall, the tab sits on its top edge, above it (the mock-ups'); in the columns, it hangs
     inside its top (a column has no room above a card) and its head makes room for it. */
  .next-tab {
    position: absolute;
    left: 14px;
    bottom: calc(100% + 1px);
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 9px 0 7px;
    border-radius: 7px 7px 0 0;
    background: var(--up-next);
    color: var(--up-next-on);
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1;
    white-space: nowrap;
    pointer-events: none;
  }
  .next-tab.inside {
    top: -1px;
    bottom: auto;
    height: 20px;
    border-radius: 0 0 7px 7px;
  }
  .card.woke-in .head {
    padding-top: 29px;
  }
  .lined.woke-in .head {
    padding-top: 36px;
  }
  .card.wake-changing .head {
    transition:
      padding-top 0.32s var(--ease-glide),
      padding-bottom 0.34s var(--ease-glide);
  }
  /* In the columns, the card it leads to: a quiet line at its foot, as "+ Add" (its arrow where
     the "+" is, the name where its words are). Its ideas' tint goes on under it. */
  .next-foot {
    padding: 0 var(--s2) 8px;
    margin-top: -4px;
  }
  .next-foot.tinted {
    margin-top: 0;
    background: var(--foot-tint);
    border-radius: 0 0 11px 11px;
  }
  .card.has-foot :global(.add-row) {
    border-radius: 0;
  }
  .to {
    max-width: 100%;
    height: 26px;
    padding: 0 10px 0 var(--s2);
    display: inline-flex;
    align-items: center;
    gap: 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    font-size: var(--t-sm);
    cursor: pointer;
  }
  /* (Its colours ease only while pointed at: a look change eases none of them.) */
  .to:hover,
  .to:focus-visible {
    color: var(--ink);
    background: var(--hover);
    transition:
      color 0.15s,
      background-color 0.15s;
  }
  .to:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  .to .arrow {
    flex-shrink: 0;
    width: 16px;
    display: grid;
    place-items: center;
  }
  .to .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .to .more-n {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  /* A card that is a board: the way into it, along its bottom edge, under whatever it ends with. */
  .inside {
    position: relative;
    padding: 4px;
    border-top: 1px solid var(--line);
    border-radius: 0 0 11px 11px;
    background: var(--card);
  }
  .in {
    width: 100%;
    height: 28px;
    /* (Its icon and its words under "+ Add"'s.) */
    padding: 0 8px 0 12px;
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink);
    font-size: var(--t-sm);
    text-align: left;
    cursor: pointer;
  }
  .in:hover,
  .in:focus-visible {
    background: var(--hover);
    transition: background-color 0.15s;
  }
  .in:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -1px;
  }
  .in-icon,
  .in-go {
    display: grid;
    place-items: center;
    color: var(--icon);
  }
  /* (One cell: its count crosses there as notes come and go.) */
  .in-words {
    grid-area: 1 / 2;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .in-go {
    grid-column: 3;
    transition: transform 0.18s var(--ease-out);
  }
  .in:hover .in-go {
    transform: translateX(2px);
  }
  .card.paper-antique .inside {
    background: transparent;
  }
  @media (prefers-reduced-motion: reduce) {
    .in-go {
      transition: none;
    }
    .in:hover .in-go {
      transform: none;
    }
  }
  /* On ruled and grid paper: one 24 px line right after the add row's (which gives up its half
     line below to it), its words on the rule as "+ Add"'s; the half line after it. Tinted, the
     ideas' band and its rules go on under it. */
  .card.lined.has-foot :global(.add-row.lined) {
    padding-bottom: 0;
  }
  .lined .next-foot {
    padding-bottom: 12px;
    margin-top: 0;
  }
  .lined .next-foot.tinted {
    background-image: var(--lines);
  }
  .lined .to {
    height: 24px;
  }
  @media (prefers-reduced-motion: reduce) {
    .card.wake-changing .head {
      transition: none;
    }
  }

  /* The dot, the title, the count, then the buttons. When the head is short of room the count
     gives way first (down to an ellipsis: its column only gets what the title leaves), and only
     then does the title wrap, at its words. */
  .head {
    display: grid;
    /* (All done: the count's column keeps "All done" whole, the title wraps first.) */
    grid-template-columns: auto minmax(0, max-content) minmax(var(--meta-min, 0px), 1fr) auto;
    /* (All of it level with the title's first line, however long the title is.) */
    align-items: start;
    column-gap: var(--s2);
    padding: 11px var(--s2) var(--s1) 10px;
    cursor: grab;
    user-select: none;
    /* Folding gives the title a little more air below; it eases with the fold. */
    transition: padding-bottom 0.34s var(--ease-glide);
  }
  @media (prefers-reduced-motion: reduce) {
    .head {
      transition: none;
    }
  }
  .lifted .head {
    cursor: grabbing;
  }
  /* A visitor's path over its title (on a Wall): one quiet line, folded as the Calendar's (its
     folders give way first, whole, for a "…"; its board's name kept), the whole path in its tip.
     W1c fix round, audit M4. */
  .from {
    display: flex;
    min-width: 0;
    /* (Its first letter lines up with the colour dot under it.) */
    padding: 9px var(--s3) 0 19px;
    cursor: grab;
    user-select: none;
    font-size: var(--t-xs);
    line-height: 1.35;
    color: var(--muted);
    white-space: nowrap;
  }
  .from-path {
    display: flex;
    min-width: 0;
    max-width: 100%;
  }
  .head.visitor {
    padding-top: 3px;
  }
  /* (Its board, where it lives, a little stronger.) */
  .from-path :global(.last) {
    color: var(--soft);
    font-weight: 500;
  }
  /* (Its middle on that of the tick boxes under it, and level with the capitals of the title.) */
  .dot {
    position: relative;
    left: 2px;
    top: -2px;
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    margin-top: 2px;
    /* (None of a button's own: what a note is fills it, and stands where the plain dot stood.) */
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    display: grid;
    place-items: center;
  }
  /* (Its parts by a class of their own, never "span": a `:hover` rule's parts are looked for in
     everything the pointer enters, so `.dot:hover span` restyled every span of a note the pointer
     came into, ~680 elements of a big note. Smooth round, S13.) */
  .swatch {
    grid-area: 1 / 1;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .opens {
    cursor: inherit;
  }
  .ready {
    cursor: pointer;
  }
  /* Its ground, pointed at itself: as ⋯'s, of the ink, so it is the card's own on every colour and paper. The press reaches as far, and further where there may be a
     finger (up to the card's edges; never over its first line). */
  .opens::before,
  .opens::after {
    content: "";
    position: absolute;
    inset: -4px;
  }
  .opens::before {
    inset: -3px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    opacity: 0;
    transition: opacity 0.15s;
  }
  .ready:hover::before,
  .turned .ready::before,
  .opens:focus-visible::before {
    opacity: 1;
  }
  .opens:focus-visible {
    outline: none;
  }
  .opens:focus-visible::before {
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  @media (any-pointer: coarse) {
    .opens::after {
      inset: -11px -5px -4px -12px;
    }
  }
  /* The dot and the page are one shape: at rest the plain dot stands for it (the very same circle), and it
     gives its place as it starts to change, and takes it back once it is a circle again. */
  .leaf {
    grid-area: 1 / 1;
    position: relative;
    width: 24px;
    height: 24px;
    opacity: 0;
    transition:
      opacity 0s 0.2s,
      transform 0.12s;
  }
  /* (Pressed: a little smaller, as the kinds' symbol.) */
  .ready:active > .leaf,
  .ready:active > :global(.kind-dot) {
    transform: scale(0.88);
  }
  .plain > .swatch {
    transition: opacity 0s 0.2s;
  }
  .leaf > .shape {
    d: path("M9.624 7.600C10.65 7.047 11.837 6.868 12.981 7.097C14.494 7.4 15.782 8.384 16.472 9.764C17.403 11.625 17.083 13.868 15.67 15.395C15.297 15.799 14.86 16.138 14.376 16.4C12.893 17.2 11.107 17.2 9.624 16.4C9.14 16.138 8.703 15.799 8.33 15.395C6.557 13.479 6.557 10.521 8.33 8.605C8.703 8.201 9.14 7.862 9.624 7.6Z");
    fill: color-mix(in oklab, var(--deep) calc(var(--leaf) * 100%), var(--dot));
    transition:
      d 0.2s var(--ease-out),
      --leaf 0.2s;
  }
  .board > .leaf > .shape {
    d: path("M9.354 7.757C10.974 6.748 13.026 6.748 14.646 7.757C15.293 8.161 15.839 8.707 16.243 9.354C17.252 10.974 17.252 13.026 16.243 14.646C15.839 15.293 15.293 15.839 14.646 16.243C13.026 17.252 10.974 17.252 9.354 16.243C8.707 15.839 8.161 15.293 7.757 14.646C6.748 13.026 6.748 10.974 7.757 9.354C8.161 8.707 8.707 8.161 9.354 7.757Z");
  }
  /* (Its lines and its turned corner in the card's own colour, as cut out of it.) */
  .leaf > :is(.line, .in, .flap) {
    opacity: 0;
    transition: opacity 0.08s;
  }
  .leaf > .line {
    d: path("M8 12.5h8");
    stroke: var(--card);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .leaf > .last {
    d: path("M8 16.8h5");
  }
  .leaf > .in {
    fill: var(--card);
  }
  .leaf > .flap {
    d: path("M14 2l6 6h-4.4a1.6 1.6 0 0 1-1.6-1.6z");
    fill: color-mix(in srgb, var(--deep) 45%, var(--card));
  }
  /* (On ruled paper a little smaller, to stand clear of the rule the title is on.) */
  .lined .leaf > .line {
    d: path("M8.5 12.3h7");
  }
  .lined .leaf > .last {
    d: path("M8.5 16.1h4.4");
  }
  .lined .leaf > .flap {
    d: path("M13.5 3l5.5 5.5h-4a1.5 1.5 0 0 1-1.5-1.5z");
  }
  .card:is(:hover, .focused, .turned) .ready > .leaf,
  .opens:focus-visible > .leaf {
    opacity: 1;
    transition-delay: 0s;
  }
  .card:is(:hover, .focused, .turned) .plain.ready > .swatch,
  .plain:focus-visible > .swatch {
    opacity: 0;
    transition-delay: 0s;
  }
  .card:is(:hover, .focused, .turned) .ready > .leaf > .shape,
  .opens:focus-visible > .leaf > .shape {
    --leaf: 1;
    d: path("M6.6 2C9.067 2 11.533 2 14 2C16 4 18 6 20 8C20 11.8 20 15.6 20 19.4C20 20.836 18.836 22 17.4 22C13.8 22 10.2 22 6.6 22C5.164 22 4 20.836 4 19.4C4 14.467 4 9.533 4 4.6C4 3.164 5.164 2 6.6 2Z");
  }
  .card.lined:is(:hover, .focused, .turned) .ready > .leaf > .shape,
  .lined .opens:focus-visible > .leaf > .shape {
    d: path("M7.4 3C9.433 3 11.467 3 13.5 3C15.333 4.833 17.167 6.667 19 8.5C19 11.867 19 15.233 19 18.6C19 19.926 17.926 21 16.6 21C13.533 21 10.467 21 7.4 21C6.074 21 5 19.926 5 18.6C5 14.2 5 9.8 5 5.4C5 4.074 6.074 3 7.4 3Z");
  }
  .card:is(:hover, .focused, .turned) .board.ready > .leaf > .shape,
  .card .board:focus-visible > .leaf > .shape {
    d: path("M6.7 3.5C10.233 3.5 13.767 3.5 17.3 3.5C19.067 3.5 20.5 4.933 20.5 6.7C20.5 10.233 20.5 13.767 20.5 17.3C20.5 19.067 19.067 20.5 17.3 20.5C13.767 20.5 10.233 20.5 6.7 20.5C4.933 20.5 3.5 19.067 3.5 17.3C3.5 13.767 3.5 10.233 3.5 6.7C3.5 4.933 4.933 3.5 6.7 3.5Z");
  }
  .card:is(:hover, .focused, .turned) .ready > .leaf > :is(.line, .in, .flap),
  .opens:focus-visible > .leaf > :is(.line, .in, .flap) {
    opacity: 1;
    transition: opacity 0.12s 0.1s;
  }
  @media (prefers-reduced-motion: reduce) {
    .leaf,
    .leaf > .shape,
    .leaf > :is(.line, .in, .flap),
    .plain > .swatch,
    .card:is(:hover, .focused, .turned) .ready > .leaf > :is(.line, .in, .flap),
    .opens:focus-visible > .leaf > :is(.line, .in, .flap) {
      transition: none;
    }
  }
  .title {
    min-width: 0;
    /* (One line of it in the middle of the buttons' 28 px.) */
    margin: calc((28px - 1lh) / 2) 0 0;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.005em;
    overflow-wrap: break-word;
  }
  /* Renaming: the field takes the room. */
  .head.editing {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
  }
  /* Narrow cards: the count goes under the title so the title keeps its words whole. */
  @container (max-width: 320px) {
    .head {
      grid-template-columns: auto minmax(0, 1fr) auto;
      row-gap: 0;
    }
    /* (Renaming too: the count is below, so no empty fourth column with its gap.) */
    .head.editing {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }
    .head .meta {
      grid-row: 2;
      grid-column: 2 / -1;
      justify-self: start;
      margin-top: -2px;
      text-align: left;
    }
    .head .meta .words.parts {
      justify-content: flex-start;
    }
  }
  /* (A wide card, its name on two lines: the same.) */
  .head.meta-under {
    grid-template-columns: auto minmax(0, 1fr) auto;
    row-gap: 0;
  }
  .head.meta-under .meta {
    grid-row: 2;
    grid-column: 2 / -1;
    justify-self: start;
    margin-top: -2px;
    text-align: left;
  }
  .head.meta-under .meta .words.parts {
    justify-content: flex-start;
  }
  .end {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s2);
  }
  /* A note with a page: its ⋯ and fold arrow over the head's end, where they stand in any other note
     (as wide as the lines mark, 6 px apart); its name and its count fade out before them as they come.
     Folded, the arrow always shows: its room is kept. */
  .head.paged .more,
  .card:not(.folded) .head.paged .chev {
    position: absolute;
    top: 50%;
    margin-top: -14px;
  }
  .head.paged .more {
    right: 68px;
  }
  .card:not(.folded) .head.paged .chev {
    right: 34px;
    margin-left: 0;
  }
  .lined .head.paged .more,
  .lined:not(.folded) .head.paged .chev {
    top: 0;
    margin-top: 0;
  }
  .lined .head.paged .more {
    right: 64px;
  }
  .head.paged.editing .more,
  .card:not(.folded) .head.paged.editing .chev {
    opacity: 0;
    pointer-events: none;
  }
  .head.paged > .meta {
    transition: --words-cut 0.15s;
  }
  .card:hover .head.paged > :is(.title, .meta),
  .head.paged.acts > :is(.title, .meta) {
    --words-cut: 1;
  }
  .head.paged.title-cut > .title {
    mask: linear-gradient(to right, #000 calc(100% - var(--title-cut) - 14px), rgb(0 0 0 / calc(1 - var(--words-cut))) calc(100% - var(--title-cut)));
  }
  .head.paged.meta-cut > .meta {
    mask: linear-gradient(to right, #000 calc(100% - var(--meta-cut) - 14px), rgb(0 0 0 / calc(1 - var(--words-cut))) calc(100% - var(--meta-cut)));
  }
  @media (prefers-reduced-motion: reduce) {
    .head.paged > .meta {
      transition: none;
    }
  }
  .title-input {
    width: calc(100% + 6px);
    min-width: 0;
    height: 28px;
    padding: 0 6px;
    margin-left: -6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--ground);
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    color: var(--ink);
    outline: 0;
  }
  /* (Its words in one cell: "1 to do" and "All done" cross there, never side by side.) */
  .meta {
    display: grid;
    justify-self: end;
    margin-top: calc((28px - 1lh) / 2);
    min-width: 0;
    max-width: 100%;
    font-size: var(--t-sm);
    color: var(--muted);
    text-align: right;
  }
  .meta .words {
    grid-area: 1 / 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* (What it is has a line under it: room for it, in the same height.) */
  .meta .words.is {
    box-sizing: content-box;
    margin-bottom: -3px;
    padding-bottom: 3px;
  }
  /* All done: "All done" never cut (the title gives way first), and what follows it wraps onto a
     line that never shows when it doesn't fit. */
  .meta.whole {
    min-width: min-content;
  }
  .card.done {
    --meta-min: min-content;
  }
  .meta .words.parts {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    min-width: min-content;
    height: 1lh;
  }
  .meta .part {
    flex-shrink: 0;
  }
  /* Folded and all done: a small check before the words (the big one folds away with the body). */
  .meta .tick {
    display: inline-flex;
    margin-right: 4px;
    color: var(--done-mark);
    vertical-align: -1px;
  }
  .more {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s, background-color 0.15s;
  }
  .card:hover .more,
  .more.shown,
  .more:focus-visible {
    opacity: 1;
  }
  .more:hover,
  .more.shown {
    background: var(--chip);
  }

  /* Folded: its lines kept, neither drawn nor laid out (smooth round, S9 a). */
  .body:global(.shut) {
    content-visibility: hidden;
  }

  /* (The room of a big note's lines still to come, below the part in sight: S9 b.) */
  .waiting {
    pointer-events: none;
  }

  .tasks {
    list-style: none;
    margin: 0;
    padding: 2px var(--s2) 10px;
  }

  /* (The "+ Add" row under them carries their tint on to the card's bottom edge.) */
  .ideas {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: var(--s3) var(--s4) 6px;
    background: var(--tint);
  }
  .ideas.alone {
    margin-top: var(--s1);
  }
  .fold {
    position: absolute;
    top: 0;
    right: 0;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 0 16px 16px 0;
    border-color: transparent var(--card) var(--corner) transparent;
  }
  .empty {
    margin: 0;
    padding: 2px var(--s4) 14px 42px;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .empty b {
    font-weight: 600;
    color: var(--soft);
  }

  /* ---- All done ---- */
  /* The check sits over the words but is blended into what is under it (multiplied on light
     paper, screened on dark), so dark words stay dark, light ones light: it reads as drawn on
     the paper behind them. It stays whole over a picture too (a check cut by one would read as
     a fault). It never takes a pointer. */
  .done-layer {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
    mix-blend-mode: var(--done-mark-blend);
  }
  .done-mark {
    position: absolute;
    right: 7%;
    /* Big but kept clear of the title: at most the card's height under its head (the card as it
       is open: folding, it stays where it is and fades). */
    --mark-h: min(42cqw, 170px, calc(var(--open-h, 100%) - 52px));
    top: calc(var(--open-h, 100%) - 12px - var(--mark-h));
    height: var(--mark-h);
    aspect-ratio: 120 / 96;
    overflow: visible;
    opacity: var(--done-mark-strength);
  }
  .done-mark path {
    stroke: var(--done-mark);
    stroke-width: 9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* The words dim a little (still readable), and back the same way. A filter, so it adds to
     the opacity a carried line already takes. */
  .title,
  .card :global(.tasks .text),
  .card :global(.ideas .idea-text),
  .card :global(.ideas .row .text) {
    /* (Its own: the opacity of a carry.) */
    transition:
      filter 0.42s var(--ease-out),
      opacity 0.18s var(--ease-out);
  }
  .head.paged > .title {
    transition:
      filter 0.42s var(--ease-out),
      opacity 0.18s var(--ease-out),
      --words-cut 0.15s;
  }
  /* (The colour of a tick: on the row ticked only, while it changes. A look change, which changes
     every row's colour at once, eases none of them: lib/changing.svelte.ts. Smooth round, S4.) */
  .card :global(.row.changing > .text) {
    transition:
      filter 0.42s var(--ease-out),
      opacity 0.18s var(--ease-out),
      color 0.2s;
  }
  .card.done .title {
    filter: opacity(0.62);
  }
  .card.done :global(.tasks .text),
  .card.done :global(.ideas .idea-text),
  .card.done :global(.ideas .row .text) {
    filter: opacity(0.78);
  }
  @media (prefers-reduced-motion: reduce) {
    .title,
    .head.paged > .title,
    .card :global(.tasks .text),
    .card :global(.ideas .idea-text),
    .card :global(.ideas .row .text) {
      transition:
        filter 0.14s,
        opacity 0.18s var(--ease-out);
    }
    .card :global(.row.changing > .text) {
      transition:
        filter 0.14s,
        opacity 0.18s var(--ease-out),
        color 0.2s;
    }
  }

  /* ---- Fold, tidy, widen, keyboard focus ---- */
  .chev {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    margin-left: -2px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s, background-color 0.15s;
  }
  .card:hover .chev,
  .chev:focus-visible,
  .chev.shown {
    opacity: 1;
  }
  .chev:hover,
  .chev.shown {
    background: var(--chip);
    color: var(--ink);
  }
  /* The lines mark: its room (a ⋯'s), and the mark in it, quiet until pointed at. */
  .page-room {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    margin-left: -2px;
    display: grid;
  }
  .page-mark {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s;
  }
  .page-mark:hover {
    background: var(--chip);
    color: var(--ink);
  }
  .card.folded .head {
    padding-bottom: 11px;
  }
  .grip {
    position: absolute;
    right: -7px;
    top: 50%;
    z-index: 4;
    width: 14px;
    height: 48px;
    margin-top: -24px;
    display: grid;
    place-items: center;
    cursor: ew-resize;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .grip-bar {
    width: 5px;
    height: 30px;
    border-radius: 3px;
    background: var(--card);
    box-shadow: inset 0 0 0 1.5px var(--box);
  }
  .card:hover .grip,
  .grip:hover {
    opacity: 1;
  }
  .grip:hover .grip-bar {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .lifted .grip {
    opacity: 0;
  }
  /* (Its width on its way (lib/cardWidth): it would stand in the middle of the card as seen.) */
  .card:global([data-easing]) .grip,
  :global([data-easing]) .card .grip {
    opacity: 0;
    transition: none;
  }
  .card.focused {
    box-shadow: var(--card-shadow), 0 0 0 3px var(--ground), 0 0 0 5px var(--focus-ring);
  }

  /* ---- Paper ---- */
  .card.paper-antique {
    background: var(--antique);
  }
  /* ---- Card colour (`Note.ground`) ---- */
  /* (Its --card is the colour: everything drawn in the card's colour in it, its fades, its fold,
     its handles, follows. Antique paper keeps its age in that colour.) */
  .card.tinted {
    --card: var(--tint-ground);
  }
  /* (Its colour is the card's, never a popover's opened in it: a line's ⋯ menu, its When card,
     its repeats' history. The note's own menu does the same: NoteMenu.) */
  .card.tinted :global([role="dialog"]) {
    --card: var(--card-plain);
  }
  /* (In light, its grey words and boxes a little darker: on a coloured card they keep their
     contrast, AA. UI audit 8.) */
  :global(:root:not([data-mode="dark"])) .card.tinted {
    --muted: var(--muted-tinted);
    --box: var(--box-tinted);
    --done-ink: var(--done-ink-tinted);
  }
  :global(:root:not([data-mode="dark"])) .card.tinted :global([role="dialog"]) {
    --muted: var(--muted-plain);
    --box: var(--box-plain);
    --done-ink: var(--done-ink-plain);
  }
  .card.tinted.paper-antique {
    background: radial-gradient(120% 90% at 30% 15%, color-mix(in srgb, var(--tint-ground), #fff 30%), var(--tint-ground) 70%, color-mix(in srgb, var(--tint-ground), #000 8%));
  }
  :global(:root[data-mode="dark"]) .card.tinted.paper-antique {
    background: radial-gradient(120% 90% at 30% 15%, color-mix(in srgb, var(--tint-ground), #fff 5%), var(--tint-ground) 70%, color-mix(in srgb, var(--tint-ground), #000 14%));
  }
  /* The lines start 12 px down (the header's top margin); each row is one 24 px line with its
     text sitting on the rule. */
  .card.lined {
    --lines: repeating-linear-gradient(to bottom, transparent 0 19px, color-mix(in srgb, var(--rule) 75%, transparent) 19px 20px, transparent 20px 24px);
    background-image: var(--lines);
    background-position: 0 12px;
  }
  .card.paper-grid {
    --lines: repeating-linear-gradient(to bottom, transparent 0 19px, color-mix(in srgb, var(--rule) 70%, transparent) 19px 20px, transparent 20px 24px),
      repeating-linear-gradient(to right, transparent 0 23px, color-mix(in srgb, var(--rule) 45%, transparent) 23px 24px);
  }
  /* Every row is one line high (24 px) and starts on a line. */
  .lined .head {
    min-height: 36px;
    padding-top: 12px;
    padding-bottom: 0;
    align-items: start;
  }
  .lined .end {
    align-items: flex-start;
  }
  .lined.folded .head {
    padding-bottom: 12px;
  }
  .lined .title,
  .lined .title-input {
    margin-top: 0;
    line-height: 24px;
  }
  .lined .meta {
    line-height: 24px;
    margin-top: 0;
  }
  .lined .title-input {
    height: 24px;
  }
  .lined .dot {
    top: -3px;
    margin-top: 0;
  }
  .lined .dot,
  .lined .more,
  .lined .chev {
    width: 24px;
    height: 24px;
  }
  .lined .tasks {
    padding: 0 var(--s2);
  }
  /* Half a line clear of the last task, and the tint starts half a line above the first idea:
     one line in all, so the 24 px rhythm holds (the band's own rules start with its ideas). */
  .lined .ideas {
    gap: 0;
    margin-top: 12px;
    padding: 12px var(--s4) 0;
    background-image: var(--lines);
    background-position: 0 12px;
  }
  .lined .ideas.alone {
    margin-top: 0;
    padding-top: 0;
    background-position: 0 0;
  }
  .lined .empty {
    padding-top: 0;
    padding-bottom: 0;
    line-height: 24px;
  }
  .lined :global(.tasks .row) {
    padding-top: 0;
    padding-bottom: 0;
    min-height: 24px;
  }
  .lined :global(.tasks .row .text) {
    line-height: 24px;
  }
  .lined :global(.tasks .row .box) {
    margin-top: 4px;
  }
  /* (A row is exactly one line: its frame, when focused or dropped onto, is drawn just outside
     it, so it doesn't run over a task's steps ring.) */
  .lined :global(.tasks .row.focused) {
    box-shadow: 0 0 0 1.5px var(--focus-ring);
  }
  .lined :global(.tasks .row.drop) {
    box-shadow: 0 0 0 1.5px var(--ink);
  }
  .lined :global(.tasks .row .pill),
  .lined :global(.tasks .row .count) {
    margin-top: 3px;
  }
  .lined :global(.tasks .row .acts) {
    top: 0;
  }
  .lined :global(.tasks .row .act) {
    height: 24px;
  }
  .lined :global(.tasks .steps) {
    margin-top: 0;
    margin-bottom: 0;
  }
  .lined :global(.add-step) {
    padding-top: 0;
    padding-bottom: 0;
    height: 24px;
  }
  .lined :global(.add-step input) {
    height: 22px;
  }
</style>
