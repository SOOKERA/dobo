// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The whole board by keyboard (Notes board):
//   Up / Down        move between lines (Up from the first line: the note itself; past the
//                    ends, the note below / above in the same column: spatial.ts)
//   Left / Right     move to the note in the next column, level with the line
//   Space            tick the task
//   Enter / F2       edit the line (on the note: rename it)
//   Ctrl+Enter       add steps to the task (on a step: a step right under it)
//   Backspace        task <-> idea
//   Delete           delete the line
//   Ctrl+Up / Down   move the line
//   F                fold or unfold the note (the Inbox strip too)
//   O                open the note as a page (never the Inbox), or put away the one beside the board
//   Enter / O        on a note waiting in the Inbox: open it
//   Shift+F10 / Menu the note's or the line's menu (as its ⋯; an idea's own short one)
//   Ctrl+Z / Ctrl+Y  undo / redo (also Ctrl+Shift+Z)
//   Esc              leave the board
// Down in the empty entry line steps onto the board. The Inbox strip comes first (its head, then
// its lines and the notes waiting in it while it is open), then the notes; Enter on its head opens or folds it. The head is
// one stop for the arrows; Tab on it goes to its buttons, the Boards chip first.
import { store } from "./store.svelte";
import { inboxLines, inboxRows } from "./inbox";
import { latinKey } from "./keyboard";
import { t } from "./i18n.svelte";
import { noteTitle } from "./names";
import { nextBox, type Box, type Way } from "./spatial";
import { askMenu, askSteps, isMenuKey, openedByKey } from "./rightclick.svelte";
import { addsBelow, isLevelKey } from "./noteAdd";
import type { Item, Note } from "./types";
import { shownOrder } from "./doneHold.svelte";
import { wallUi } from "./wallUi.svelte";
import { openCard, openHere } from "./things.svelte";
import { inMemory } from "./sample";

/** A note's lines in the order they show (tasks, then ideas; steps under each; done tasks last
 * only when the note asks for it, one ticked a moment ago still in its place: lib/doneHold). */
export function linesOf(noteId: number): Item[] {
  const note = store.notes.find((n) => n.id === noteId);
  if (!note || note.folded) return [];
  const top = store.itemsByNote.get(noteId) ?? [];
  const withSteps = (it: Item) => [it, ...shownOrder(store.stepsOf.get(it.id) ?? [], note.done_last)];
  const tasks = shownOrder(top.filter((i) => i.kind === "task"), note.done_last);
  const ideas = top.filter((i) => i.kind === "idea");
  return [...tasks.flatMap(withSteps), ...ideas.flatMap(withSteps)];
}

/** What the keys walk through: the Inbox strip (one stop, whichever space's Inbox), then the
 * notes on the board. */
interface Stop {
  id: number;
  inbox: boolean;
  lines: Item[];
  /** What the arrows walk in it, in order: its lines, and in the strip the notes waiting too. */
  rows: Row[];
}
/** A line, or a note waiting in the Inbox (which has the keyboard whole, as a note's title does). */
type Row = { line: Item; wait?: undefined } | { wait: Note; line?: undefined };
const placeOf = (s: Stop, r: Row) => (r.line ? { note: s.id, item: r.line.id } : { note: r.wait.id, item: null });
const ofLines = (lines: Item[]): Pick<Stop, "lines" | "rows"> => ({ lines, rows: lines.map((line) => ({ line })) });
export function stops(): Stop[] {
  // (On a Wall: its notes, its own and its visitors, in reading order; no Inbox strip (its cards
  // are walked with Tab, W5).)
  const onWall = wallUi.shows ? wallUi.hands?.notes?.() : null;
  if (onWall) return onWall.map((id) => ({ id, inbox: false, ...ofLines(linesOf(id)) }));
  // (A space without an Inbox yet still shows its strip, "empty": the stop is there too, as 0.)
  const rows = inboxRows();
  const list: Stop[] = [{ id: store.stripNotes[0]?.id ?? STRIP, inbox: true, lines: rows.flatMap((r) => r.line ?? []), rows }];
  for (const n of store.boardNotes) list.push({ id: n.id, inbox: false, ...ofLines(linesOf(n.id)) });
  return list;
}
/** The strip's stop when its space has no Inbox note yet (saved ids start at 1). */
export const STRIP = 0;
/** Is this focused "note" the Inbox strip? */
export const isStrip = (id: number): boolean => id === STRIP || store.inboxIds.has(id);
/** Is it a note waiting in the Inbox, a row of the strip? */
export const isWaiting = (id: number): boolean => store.waitingNotes.some((n) => n.id === id);

/** Not a copy on its way out: a line moved to another note is shown in both for a moment, and
 * Svelte makes the leaving one inert (or `data-leaving`, lib/shield.ts `quietOut`: a note's body
 * folding, a board's place leaving). (The board shielded under a view, `data-covered`, is still
 * the board; the board waiting under the Calendar, `data-away`, isn't.) */
export const LIVE = ":not([inert], [inert] *, [data-leaving], [data-leaving] *, [data-away] *)";
export const liveLine = (id: number) => `[data-line="${id}"]${LIVE}`;
export const liveNote = (id: number) => `[data-drop-note="${id}"]${LIVE}`;

function reveal() {
  const f = store.focus;
  if (!f) return;
  const el = document.querySelector(f.item != null ? liveLine(f.item) : isStrip(f.note) ? "[data-inbox-strip]" : liveNote(f.note));
  // (On a Wall its camera moves: the stage can't be scrolled. A note not drawn there, out of
  // view: the view goes to it.)
  if (el && wallUi.hands && el.closest("[data-wall]")) wallUi.hands.reveal(el, "nearest");
  else if (!el && wallUi.shows && wallUi.hands && !isStrip(f.note)) wallUi.hands.revealNote(f.note);
  else el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/** Where the stops sit on screen (null for one that isn't shown). At the board's top that stays
 * (lib/boardTop.ts), the Inbox counts where it would be with the notes, right above the first of
 * them, as when it scrolled with them: the arrows go through the board in the same order. */
function boxesOf(list: Stop[]): (Box | null)[] {
  return list.map((s) => {
    const el = document.querySelector(s.inbox ? "[data-inbox-strip]" : liveNote(s.id));
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!(r.width || r.height)) return null;
    const sc = s.inbox && !el.closest(".scroll") ? el.closest("[data-board-col]")?.querySelector(".scroll") : null;
    if (sc) {
      const top = sc.getBoundingClientRect().top - sc.scrollTop - r.height;
      return { left: r.left, right: r.right, top, bottom: top + r.height };
    }
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });
}
/** The middle height of a line on screen. */
function lineY(id: number): number | null {
  const el = document.querySelector(liveLine(id));
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.top + r.height / 2;
}
/** The stop an arrow leads to, by where the notes sit (`y`: the height of what has the keyboard),
 * or by their order when the board can't be measured. */
function stopThere(list: Stop[], from: number, way: Way, y: number | null): number | null {
  const boxes = boxesOf(list);
  const here = boxes[from];
  if (!here) {
    const i = from + (way === "right" || way === "down" ? 1 : -1);
    return i >= 0 && i < list.length ? i : null;
  }
  return nextBox(boxes, from, way, y ?? here.top + 20);
}

/** A note about to leave the board from the keyboard (its ⋯ menu's Delete note or Archive note,
 * chosen with Enter): the board's keyboard then goes to the note beside it (the next one, else
 * the one before), never to nothing (audit U L4). Read before it leaves; what it returns gives
 * the keyboard there once it has gone. On a Wall, its notes in reading order. */
export function keysAfter(noteId: number): () => void {
  // (One waiting in the Inbox: the row after it there, else the one before, else the strip's head.)
  if (isWaiting(noteId)) {
    const strip = stops().find((s) => s.inbox);
    const i = strip?.rows.findIndex((r) => r.wait?.id === noteId) ?? -1;
    if (!strip || i < 0) return () => {};
    const to = [strip.rows[i + 1], strip.rows[i - 1]].flatMap((r) => (r ? [placeOf(strip, r)] : []))[0] ?? { note: strip.id, item: null };
    return () => {
      store.focus = to;
      reveal();
    };
  }
  const list = stops().filter((s) => !s.inbox);
  const i = list.findIndex((s) => s.id === noteId);
  const to = i < 0 ? null : (list[i + 1] ?? list[i - 1] ?? null);
  return () => {
    if (!to || !store.notes.some((n) => n.id === to.id && !n.archived)) return;
    store.focus = { note: to.id, item: null };
    reveal();
  };
}

function focusFirst(): boolean {
  const n = stops()[0];
  if (!n) return false;
  // (The Inbox: its head first, whose Enter opens it.)
  store.focus = { note: n.id, item: n.inbox ? null : (n.lines[0]?.id ?? null) };
  reveal();
  return true;
}

/** The writing of a page open: the editor's own, everything in it (its pictures' and toggles'
 * pieces that aren't editable themselves too): its Ctrl+Z and Ctrl+Y, Backspace, letters and "/"
 * stay its. */
export const IN_WRITING = "[data-page] .writing";

function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable || !!a.closest?.(IN_WRITING));
}

/** Where the board's keyboard is, in words, for screen readers (App says it, politely, once the
 * keys rest): "Task, not done: Call Léa · Lindwick · 2 of 5", "Note: Lindwick, folded", "Inbox,
 * 4 waiting". Empty off the board. */
export function focusWords(): string {
  const f = store.focus;
  if (!f) return "";
  const rows = isWaiting(f.note) ? inboxRows() : [];
  const at = rows.findIndex((r) => r.wait?.id === f.note);
  if (at >= 0) return `${t("{what}: {text}", { what: t("Note"), text: noteTitle(rows[at].wait) })} · ${t("Inbox")} · ${t("{a} of {n}", { a: at + 1, n: rows.length })}`;
  const strip = isStrip(f.note);
  const note = strip ? null : store.notes.find((n) => n.id === f.note);
  if (!strip && !note) return "";
  if (f.item == null) {
    if (strip) {
      const n = store.inboxCount;
      return [t("Inbox"), n ? t("{n} waiting", { n }) : t("empty"), ...(store.inboxShown ? [] : [t("folded (inbox strip)")])].join(", ");
    }
    return t("{what}: {text}", { what: t("Note"), text: noteTitle(note) }) + (note!.folded ? `, ${t("folded")}` : "");
  }
  // (In the strip, counted among the notes waiting there too.)
  const lines = strip ? inboxLines() : linesOf(f.note);
  const n = strip ? inboxRows().length : lines.length;
  const i = lines.findIndex((l) => l.id === f.item);
  if (i < 0) return "";
  const it = lines[i];
  const done = it.done_at != null;
  const what = it.parent_id != null ? (done ? t("Step, done") : t("Step, not done")) : it.kind === "idea" ? t("Idea") : done ? t("Task, done") : t("Task, not done");
  return `${t("{what}: {text}", { what, text: it.text })} · ${strip ? t("Inbox") : noteTitle(note)} · ${t("{a} of {n}", { a: (strip ? inboxRows().findIndex((r) => r.line?.id === it.id) : i) + 1, n })}`;
}

/** Undo / redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z), anywhere outside a text field (inside one, the
 * field's own undo works); returns true when it used the key. Also on the Archive page, whose
 * Delete and Empty archive say Ctrl+Z brings them back. */
export function undoKey(e: KeyboardEvent): boolean {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !e.altKey && !typing()) {
    const k = latinKey(e);
    if (k === "z" && !e.shiftKey) {
      void store.undo();
      return true;
    }
    if (k === "y" || (k === "z" && e.shiftKey)) {
      void store.redo();
      return true;
    }
  }
  return false;
}

/** Handles a key for the board; returns true when it used it. */
export function boardKey(e: KeyboardEvent): boolean {
  const ctrl = e.ctrlKey || e.metaKey;
  if (undoKey(e)) return true;

  // From the empty entry line, Down steps onto the board.
  const a = document.activeElement as HTMLInputElement | null;
  if (e.key === "ArrowDown" && a?.id === "capture" && !a.value) {
    a.blur();
    return focusFirst();
  }
  if (typing()) return false;
  // (A button reached with Tab, such as a note's "+ Add", takes its own Enter and Space.)
  if ((e.key === "Enter" || e.key === " ") && a && a !== document.body && a.matches("button, a[href], select, summary, [role='button'], [role='menuitem'], [role='option'], [role='switch']")) return false;

  const f = store.focus;
  if (!f) {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") return focusFirst();
    return false;
  }
  const notes = stops();
  const ni = notes.findIndex((n) => n.id === f.note || (n.inbox && (isStrip(f.note) || n.rows.some((r) => r.wait?.id === f.note))));
  if (ni < 0) {
    store.focus = null;
    return false;
  }
  const note = notes[ni];
  const lines = note.rows;
  const li = lines.findIndex((r) => (r.line ? r.line.id === f.item : r.wait.id === f.note));
  const line = lines[li]?.line ?? null;
  /** The waiting note the keyboard is on, in the Inbox. */
  const wait = lines[li]?.wait ?? null;

  const letter = e.key.length === 1 ? latinKey(e) : "";
  // (O on a note waiting in the Inbox: its page, as Enter.)
  if (wait && letter === "o" && !ctrl && !e.altKey) {
    openCard(wait.id, "key");
    return true;
  }
  switch (letter === "f" || letter === "o" ? letter : e.key) {
    case "ArrowDown":
      if (ctrl && line) {
        void store.moveLine(line, 1);
        return true;
      }
      if (li + 1 < lines.length) store.focus = placeOf(note, lines[li + 1]);
      else {
        // Past the last line: the note right below, in the same column.
        const to = stopThere(notes, ni, "down", null);
        if (to != null) store.focus = { note: notes[to].id, item: null };
      }
      reveal();
      return true;
    case "ArrowUp":
      if (ctrl && line) {
        void store.moveLine(line, -1);
        return true;
      }
      if (li > 0) store.focus = placeOf(note, lines[li - 1]);
      else if (li === 0) store.focus = { note: note.id, item: null };
      else {
        // From the note's title: the last line of the note right above (or the Inbox strip).
        const to = stopThere(notes, ni, "up", null);
        if (to != null) {
          const prev = notes[to];
          const last = prev.rows[prev.rows.length - 1];
          store.focus = last ? placeOf(prev, last) : { note: prev.id, item: null };
        }
      }
      reveal();
      return true;
    case "ArrowLeft":
    case "ArrowRight": {
      // The note in the next column across, level with the line (from the Inbox strip, across
      // the whole board, → goes down to the first note).
      const right = e.key === "ArrowRight";
      const y = line ? lineY(line.id) : null;
      let ti = stopThere(notes, ni, right ? "right" : "left", y);
      if (ti == null && note.inbox && right) ti = stopThere(notes, ni, "down", null);
      if (ti == null) return true;
      const to = notes[ti];
      // On a line: the line across from it; on a title: the title.
      let keep: number | null = null;
      if (line && to.lines.length) {
        let best = Infinity;
        for (const l of to.lines) {
          const ly = lineY(l.id);
          const d = ly == null || y == null ? Infinity : Math.abs(ly - y);
          if (d < best) [best, keep] = [d, l.id];
        }
        keep ??= to.lines[Math.min(li, to.lines.length - 1)].id;
      }
      store.focus = { note: to.id, item: keep };
      reveal();
      return true;
    }
    case " ":
    case "Spacebar":
      if (line?.kind === "task") void store.toggleDone(line);
      return true;
    case "F2":
    case "Enter": {
      // (A note waiting: its page has its name and its words.)
      if (wait) {
        openCard(wait.id, "key");
        return true;
      }
      // The Inbox's head: Enter opens or folds it (it has no name to change).
      if (!line && note.inbox) {
        if (e.key === "Enter") store.toggleInbox();
        return true;
      }
      if (line && isLevelKey(e)) {
        // (On a step: "Add a step below", its task's field right under it, as Enter in its edit.)
        const task = line.parent_id == null ? line : store.items.find((i) => i.id === line.parent_id);
        if (task?.kind === "task") {
          // (Right under the step only where its button and menu say so: a step still to do, of a
          // task still to do. Else at the end of the steps, as before. Release 1.6.0 audit S2.)
          const under = line.parent_id != null && task.done_at == null && addsBelow(line, true) ? line.id : undefined;
          if (!e.repeat) askSteps(task.id, task.note_id, "", under);
          return true;
        }
      }
      const sel = line ? `${liveLine(line.id)} ${line.kind === "idea" ? ".idea-text" : ".text"}` : `${liveNote(note.id)} .head`;
      document.querySelector(sel)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      return true;
    }
    case "Backspace":
      if (line && !line.parent_id) void store.flipKind(line);
      return true;
    case "Delete":
      if (line) {
        // (The line after it that isn't one of its own steps, gone with it; else the one above.
        // Steps show one level deep, right after their task. App audit board M3.)
        const all = note.lines;
        const at = all.indexOf(line);
        const after = all.slice(at + 1).find((l) => l.parent_id !== line.id) ?? all[at - 1] ?? null;
        void store.deleteItem(line);
        store.focus = { note: note.id, item: after && after.id !== line.id ? after.id : null };
      }
      return true;
    case "f":
      if (ctrl || e.altKey) return false;
      if (note.inbox) store.toggleInbox();
      else {
        const n = store.notes.find((x) => x.id === note.id);
        if (n) void store.setFolded(n, !n.folded);
      }
      store.focus = { note: note.id, item: null };
      return true;
    case "o":
      // (Its page, beside the board or its Wall, or over it, as its dot opens it, or the board it is; Back
      // comes back to it here. Out beside it already: put away.)
      if (ctrl || e.altKey) return false;
      if (note.inbox || inMemory(note.id)) return true;
      openHere(note.id, "key", undefined, true);
      return true;
    case "ContextMenu":
    case "F10":
      // Its menu, as its ⋯ would open it (the Inbox strip's head has none).
      if (!isMenuKey(e) || (note.inbox && !line && !wait)) return false;
      askMenu(line ? "line" : "note", line?.id ?? wait?.id ?? note.id, null);
      openedByKey();
      return true;
    case "Tab": {
      // The strip's head: Tab goes into it, onto its first button (the Boards chip), and on
      // through its buttons from there. (Elsewhere, Tab goes its own way.)
      if (line || wait || !note.inbox || e.shiftKey || ctrl || e.altKey) return false;
      const first = stripHeadButton();
      if (!first) return false;
      store.focus = null;
      first.focus();
      return true;
    }
    case "Escape":
      store.focus = null;
      return true;
  }
  return false;
}

/** The Inbox strip's first button: the Boards chip. */
export const STRIP_FIRST = "[data-inbox-strip] [data-boards-chip]";
function stripHeadButton(): HTMLElement | null {
  return document.querySelector<HTMLElement>(`${STRIP_FIRST}${LIVE}`);
}
