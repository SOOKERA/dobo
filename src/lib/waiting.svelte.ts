// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Notes waiting in the Inbox, and the entry line's third kind, Page: where a new page goes, the note
// made there and opened ready to write, a line sent to a note's writing; and a waiting note carried
// out of the Inbox onto a board. What waits is the store's (`store.waitingNotes`,
// `store.inboxCount`); sending a note somewhere is `store.moveNoteTo`, one step with one Undo.
//
// What the entry line says it will do (`pagePlan`) is what it then does (`writePage`): one reading.
import { findNoteForTag, titleFromTag } from "./capture";
import { desk } from "./desk.svelte";
import { holdHand, under } from "./dragHand";
import { addToPage, type AddRefusal } from "./addToPage";
import { i18n, t, type Key } from "./i18n.svelte";
import { look } from "./look.svelte";
import { noteTitle } from "./names";
import { page } from "./page.svelte";
import { swatchOf } from "./palette";
import { pathParts } from "./places";
import { folderFor, intoFolder } from "./noteDrop";
import { dropBoard, dropsThere } from "./placeEdit";
import { mainKey, placeKey } from "./placeNav";
import { placeUi } from "./placeUi.svelte";
import { recent } from "./recent.svelte";
import { rightClick } from "./rightclick.svelte";
import { store, type BoardPick, type NewHome, type WritingSpell } from "./store.svelte";
import { tree } from "./tree.svelte";
import { wallUi } from "./wallUi.svelte";
import type { Note, Space } from "./types";
import { configureWriting, loadEditor } from "./writing";
import type { PageDoc } from "./writing/types";

// ---- Where a new page goes ----

/** Where a page made now goes, when no board is named: from a note open as a page, where that note
 * is; on a board open (a main board too), that board; from a folder, the Calendar, Recent or All, the
 * Inbox. The entry line's hint says it. */
export function pageLanding(): NewHome {
  const from = page.open && page.noteId != null ? store.noteById(page.noteId) : undefined;
  if (from) {
    const w = store.whereOf(from);
    return w.at === "board" || w.at === "home" ? { at: "board", board: w.id } : { at: w.at, space: from.space };
  }
  const open = store.openPlace;
  if (store.calendar.open || recent.open) return { at: "inbox", space: open?.space ?? store.space };
  if (open) return open.kind === "board" ? { at: "board", board: open.id } : { at: "inbox", space: open.space };
  return store.view === "all" ? { at: "inbox", space: store.space } : { at: "main", space: store.view };
}

/** A place's name, as the entry line says it: a board's, a main board's (its space's), "Inbox". */
export function homeName(home: NewHome): string {
  if (home.at === "inbox") return t("Inbox");
  const space = home.at === "main" ? home.space : (store.boardSpaces.get(home.board) ?? store.space);
  return pathParts(store.places, home.at === "board" ? home.board : null, space).pop() ?? "";
}

/** What Alt+Enter (or Page) does with a typed line: a page of its own, called by its words (or,
 * after a #name no note has, called that, with the words in it); or the line added to the writing
 * of the note a #name finds. Null: no words yet. No time is read in it. */
export type PagePlan = { do: "make"; title: string; home: NewHome; line: string | null } | { do: "add"; note: Note; line: string };

export function pagePlan(raw: string, pick?: BoardPick | null): PagePlan | null {
  const { p, to } = store.readCapture(raw, "idea", pick);
  if (!p.text) return null;
  const named: NewHome | null = !to ? null : to.id == null ? { at: "main", space: to.space } : { at: "board", board: to.id };
  const make = (title: string, home: NewHome, line: string | null = null): PagePlan => ({ do: "make", title: calledInbox(title) ? t("New note") : title, home, line });
  if (!p.tag) return make(p.text, named ?? pageLanding());
  const where = to ? store.boardTarget(p, to) : null;
  const note = where ? ("note" in where ? where.note : null) : findNoteForTag(p.tag, store.notes, store.space, (n) => store.onOpenBoard(n));
  // (The Inbox holds lines, not writing: "#inbox" says where the page waits.)
  if (note && store.inboxIds.has(note.id)) return make(p.text, { at: "inbox", space: note.space });
  if (note) return { do: "add", note, line: p.text };
  return make(titleFromTag(p.tag), named ?? pageLanding(), p.text);
}
/** (Called "Inbox", a note would be taken for one.) */
const calledInbox = (title: string) => title.trim().toLowerCase() === "inbox";

/** Alt+Enter, or Page, in the entry line: what `pagePlan` says. A page of its own is made there
 * (one Undo step) and opened, ready to write; a line for a note goes under "Added". False: nothing
 * kept, the words stay in the field. */
export async function writePage(raw: string, pick?: BoardPick | null): Promise<boolean> {
  const plan = pagePlan(raw, pick);
  if (!plan) return false;
  if (plan.do === "add") return sendToPage(plan.note.id, plan.line);
  const n = await store.newNoteAt(plan.title, plan.home);
  // (Its first words are part of its making: no step of their own, one Undo takes both. Not kept, the
  // note goes again and the words stay in the field.)
  const why = plan.line ? await toWriting(n.id, plan.line, false) : null;
  if (why) {
    await store.undo();
    sayNotAdded(why);
    return false;
  }
  await page.openPage(n.id, "add");
  return true;
}

// ("New note" in a folder, once a first page exists, waits in the Inbox by the store's own landing:
// placeEdit.ts `noteLanding`, said by `madeElsewhere` with Undo and Show.)

// ---- A line sent to a note's writing ----

/** A line at the end of that note's writing, under the day's "Added": through the page's one text
 * when it shows somewhere (the desk), else through the door. One Undo step, said by a short toast
 * whose Open shows it there. False: refused, and said; the words stay where they were typed. */
export async function sendToPage(note: number, words: string): Promise<boolean> {
  const why = await toWriting(note, words, true);
  if (why) {
    sayNotAdded(why);
    return false;
  }
  const showing = page.showing === note;
  store.showToast(() => t("Added to its page"), showing ? undefined : { label: () => t("Open"), run: () => void page.openPage(note, "add") }, 4200);
  return true;
}

const sayNotAdded = (why: AddRefusal) => store.showToast(() => (why === "error" ? t("Couldn’t add it to the page") : t("Couldn’t add it to the page: {error}", { error: addRefusalWords(why) })), undefined, 6500);
/** Why a line didn't go into a page, as the toast ends its sentence. */
function addRefusalWords(why: Exclude<AddRefusal, "error">): string {
  if (why === "newer") return t("a newer Dobo wrote this page");
  if (why === "too-big") return t("the page is too big");
  if (why === "gone") return t("its note is gone");
  return t("the page changed elsewhere");
}

/** The line into the writing (null: done, else why not). `step`: with its own Undo step. */
function toWriting(note: number, words: string, step: boolean): Promise<AddRefusal | null> {
  // (Its step, when it has one, at its place in the list of Undo from now.)
  if (!step) return written(note, words, () => {});
  return store.writingPlaced((writingStep, here) => written(note, words, writingStep, here));
}
async function written(note: number, words: string, writingStep: (spell: WritingSpell) => void, here: () => void = () => {}): Promise<AddRefusal | null> {
  // (The heading's words in the language shown, whether or not a page has opened yet.)
  const editor = async () => {
    configureWriting({ t: (k, p) => t(k as Key, p), lang: i18n.lang });
    return loadEditor();
  };
  try {
    const mod = await editor();
    let was = "";
    let now = "";
    const shown = desk.edit({ note }, (doc) => {
      const state = mod.makeState(doc);
      was = JSON.stringify(doc);
      const next = mod.toJSON(state.apply(mod.appendAdded(state, words, new Date())).doc) as PageDoc;
      now = JSON.stringify(next);
      return next;
    }, here);
    if (shown) {
      const a = await shown;
      if (!a.ok) return a.why;
      writingStep({ note, before: was, after: now });
      return null;
    }
    const a = await addToPage(note, words, {
      readPage: (n) => store.readPage(n),
      savePage: (n, rev, doc) => store.savePage(n, rev, doc),
      writingStep,
      editor,
    });
    return a.ok ? null : a.why;
  } catch {
    return "error";
  }
}

// ---- A waiting note carried out of the Inbox ----

/** Where a carried note would go: a board named by the tree or the path (`key`), or the board shown
 * under the Inbox (`here`). */
interface Aim {
  space: Space;
  board: number | null;
  key: string;
  here: boolean;
}

class WaitCarry {
  /** The waiting note in the hand (null: none). */
  id = $state<number | null>(null);
  /** It is over the board shown, which would take it: that board's name (InboxStrip draws it). */
  over = $state<string | null>(null);
  /** When the last carry ended (performance.now()): the click its release makes opens nothing. */
  ended = -Infinity;

  /** Pressed on a waiting note's row: past a few pixels it lifts as a small paper, and goes to the
   * board it is let go on: one of the tree or of the path (the tree opens, a folder unfolds, when
   * held over), or the board shown. Esc, or nowhere to go: back to its row. */
  press(e: PointerEvent, n: Note, row: HTMLElement) {
    if (e.button !== 0 || store.carrying) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let started = false;
    let x = sx;
    let y = sy;
    let lastX = sx;
    let lastT = performance.now();
    let tilt = -2;
    let tiltTo = -2;
    let frame = 0;
    let aim: Aim | null = null;
    /** The folder of the tree it would become a board in. */
    let folder: number | null = null;
    let over: HTMLElement | null = null;
    let refusal: (() => string) | null = null;
    let letHandGo: (() => void) | null = null;
    let spring: string | null = null;
    let springTimer: ReturnType<typeof setTimeout> | undefined;
    let sprung = false;
    const tone = swatchOf(n, store.custom)[look.dark ? "dark" : "light"].bg;
    const chip = () => ({ kind: "note" as const, label: noteTitle(n), bg: tone, x, y, tilt });

    // (Looked at once a frame, before that frame's changes: as a carried card, Board.svelte.)
    const step = () => {
      frame = 0;
      const el = under(x, y);
      over = el?.closest<HTMLElement>("[data-note-drop]") ?? null;
      const key = over?.dataset.noteDrop ?? null;
      folder = folderFor(key, n);
      const named = dropBoard(key, n.space, store.boardSpaces);
      const to: Aim | null = named && dropsThere(named, { space: n.space, board: null, where: "inbox" }) ? { ...named, key: key!, here: false } : el ? boardShown(el, n.space) : null;
      refusal = to ? store.moveRefusal(n, to) : null;
      aim = refusal ? null : to;
      const held = el?.closest<HTMLElement>("[data-spring]")?.dataset.spring ?? null;
      tilt += (tiltTo - tilt) * 0.3;
      placeUi.chip = chip();
      const lit = folder != null ? key : aim && !aim.here ? aim.key : null;
      if (placeUi.carry?.id !== n.id || placeUi.carry.over !== lit) placeUi.carry = { id: n.id, x, y, over: lit, chip: true };
      const board = aim?.here ? homeName(aim.board == null ? { at: "main", space: aim.space } : { at: "board", board: aim.board }) : null;
      if (board !== this.over) this.over = board;
      if (held !== spring) {
        spring = held;
        clearTimeout(springTimer);
        if (held)
          springTimer = setTimeout(() => {
            if (held === "tree" && !tree.open) {
              tree.toggle();
              sprung = true;
            } else if (held.startsWith("fold:")) tree.setFolded([Number(held.slice(5))], false);
          }, 600);
      }
    };
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        started = true;
        this.id = n.id;
        store.carrying = rightClick.carrying = true;
        letHandGo = holdHand();
        window.getSelection()?.removeAllRanges();
      }
      const at = performance.now();
      tiltTo = -2 + Math.max(-4, Math.min(4, ((ev.clientX - lastX) / Math.max(1, at - lastT)) * 6));
      [x, y, lastX, lastT] = [ev.clientX, ev.clientY, ev.clientX, at];
      frame ||= requestAnimationFrame(step);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      window.removeEventListener("keydown", key, true);
      clearTimeout(springTimer);
      if (frame) {
        cancelAnimationFrame(frame);
        step();
      }
      clearTimeout(springTimer);
      letHandGo?.();
      if (!started) return;
      store.carrying = rightClick.carrying = false;
      placeUi.carry = null;
      this.over = null;
      this.ended = performance.now();
    };
    /** The tree it opened by being held over its button closes again: always over the board, and
     * beside it when nothing was dropped in it. */
    const treeBack = (dropped: boolean) => void (sprung && tree.open && (tree.over || !dropped) && tree.close());
    const up = () => {
      stop();
      if (!started) return;
      const to = aim;
      if (folder != null) {
        const at = (over?.querySelector(".name") ?? over)?.getBoundingClientRect();
        placeUi.chip = { ...chip(), land: at ? { x: at.left, y: at.top + at.height / 2, into: true } : { x, y, into: false } };
        treeBack(true);
        void intoFolder(n, folder).then(() => (this.id = null));
        return;
      }
      if (!to) {
        if (refusal) store.showToast(refusal, undefined, 6500);
        return home();
      }
      const named = to.here ? null : (over?.querySelector(".name") ?? over)?.getBoundingClientRect();
      placeUi.chip = { ...chip(), land: named ? { x: named.left, y: named.top + named.height / 2, into: true } : { x: x + 18, y: y + 22, into: false } };
      treeBack(!to.here);
      if (!to.here && to.key !== "main:*") placeUi.lit(to.key.replace(/^board:/, ""));
      // (Let go on the board shown: it settles in where it was dropped. A Wall gives it free room of
      // its own, maybe out of view: the view goes to it.)
      const onWall = to.here && !!wallUi.on;
      const spot = to.here && !onWall ? (store.board?.point({ x, y }) ?? null) : null;
      void store.moveNoteTo(n, to).then((went) => {
        if (went && spot) void store.board?.place(n.id, spot);
        if (went && onWall) {
          wallUi.hands?.revealNote(n.id);
          store.glow = { id: n.id, at: Date.now(), stay: true };
        }
        this.id = null;
      });
    };
    /** Nowhere to go: the paper goes back to its row, which shows again as it lands. */
    const home = () => {
      treeBack(false);
      const r = row.isConnected ? row.getBoundingClientRect() : null;
      placeUi.chip = { ...chip(), land: r?.width ? { x: r.left + 6, y: r.top + r.height / 2, into: false } : { x, y, into: false } };
      this.id = null;
    };
    const off = () => {
      stop();
      aim = folder = null;
      if (started) home();
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      off();
      window.addEventListener("pointerup", () => (this.ended = performance.now()), { once: true, capture: true });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
    window.addEventListener("keydown", key, true);
  }
}
export const waitCarry = new WaitCarry();

/** The board shown, when `el` is on it (its notes, its empty space, its Wall; never the Inbox, the
 * tree or the path) and it takes notes: a board open, else a main board (in All, the note's own). */
function boardShown(el: Element, space: Space): Aim | null {
  if (store.calendar.open || page.open || recent.open) return null;
  if (!el.closest("[data-board-col]") || el.closest("[data-inbox-strip], [data-tree], .placebar, [data-drop-none]")) return null;
  const open = store.openPlace;
  if (open) return open.kind === "board" ? { space: open.space, board: open.id, key: placeKey(open.id), here: true } : null;
  const s = store.view === "all" ? space : store.view;
  return { space: s, board: null, key: mainKey(s), here: true };
}
