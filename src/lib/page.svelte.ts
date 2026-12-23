// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The page shown whole: a note's, over the board (step B, "Writing on notes"), or the open board's
// own, its Page side; where it was opened from, and whether it's only for reading. It shows over the
// board's column, the board waiting under it exactly as it was left (components/page/PageView.svelte,
// App.svelte), and everything that goes elsewhere goes through `leave()`: the writing is saved first,
// then the page closes (D11).
//
// A card's page can also be out beside its board, in the sheet at the board's edge (`aside`: which note's;
// lib/beside.svelte.ts says when, components/page/Sheet.svelte shows it). One page of a note's at a time: turned
// whole, it is beside no more, and the other way round. Neither keeps any words: those are the desk's.
//
// A board on its Page side (`side`) keeps it while a note's page, the Calendar or Recent shows over
// it: it is there again after. What shows something on the board itself (a note found, a reminder)
// leaves it, and the columns or the Wall under it show.
//
// No store here (the store reads this file: `page.open` is one of its waits, D11), and no editor
// either (src/lib/writing/editor.ts is fetched by the page view itself). What is written is the
// desk's (desk.svelte.ts): every page on screen is saved by it. The page view lends what only it can
// do (take a drop) through `attach`. Nothing here runs at import.
import { desk, type Unsaved } from "./desk.svelte";
import { t } from "./i18n.svelte";
import { leaveFields } from "./openFields";

/** Where a page was opened from: Back returns there (D1, D2). "link": along a link (the trail keeps
 * the way back). "side": the board's switch, or the board opened on its page. "beside": the page beside the board,
 * given the whole place. */
export type PageFrom = "menu" | "mark" | "key" | "search" | "add" | "wall" | "tour" | "link" | "side" | "beside";

/** Why a page opens for reading only: a newer Dobo wrote it (D14), or its note is in the Archive
 * or the Trash (D10). False: it can be written in. */
export type Reading = false | "newer" | "archive" | "trash";

/** Why a page is only to read, and how to write in it (its reading line; a drop on it). */
export function readingWords(r: Exclude<Reading, false>): string {
  return r === "newer"
    ? t("Written by a newer Dobo. You can read it here; update Dobo to write in it.")
    : r === "trash"
      ? t("In the Trash, to read. Put it back to write in it.")
      : t("In the Archive, to read. Restore it to write in it.");
}

/** What the page view lends while it shows (B3). */
export interface PageHooks {
  /** Something more to save than the writing (the desk saves that): as it closes, as Rust asks. */
  flush?: () => Promise<void>;
  /** Files dropped on the page at (x, y), in CSS px of the window: whether the page took them
   * (pictures and files go into the writing where they land). */
  drop?: (paths: string[], x: number, y: number) => boolean;
  /** Where it is scrolled to, kept now (it closes, or gives way to another page). */
  keep?: () => void;
  /** No more saving, nothing sent: the notes under the page were replaced (a restore). */
  discard?: () => void;
}

export type { Unsaved };

/** Where a page was scrolled to (D1): the block at the top of the window (its id, and its place
 * among the blocks for one with none: `at`, -1 for none) and how far it was scrolled past (`dy`,
 * px), so a page drawn again (its blocks out of sight not laid out yet, each standing at a
 * placeholder's height) comes back to the same words; `top` (px) for a page scrolled above its
 * writing or with none (components/page/pagePlace.ts, audit F7). */
export interface PagePlace {
  top: number;
  id: string | null;
  at: number;
  dy: number;
}
/** Where one was writing in a page, as it turns whole or beside again: its caret or the words chosen
 * (the editor's places). */
export interface PageCaret {
  anchor: number;
  head: number;
}
export const PAGE_TOP: PagePlace = Object.freeze({ top: 0, id: null, at: -1, dy: 0 });

/** Rust's "flush-writing" ask: save now, and say so when `wait` (it waits ≤600 ms, off its main
 * thread, before quitting, restarting, restoring or a backup by hand). */
export interface FlushAsk {
  id: number;
  wait: boolean;
}

class Asks {
  block = $state<string | null>(null);
  toEnd = $state(false);
}

class PageState {
  /** A page shows (or is opening) over the board. */
  open = $state(false);
  /** Its note (a board's page: the board's own note, null while it has none). Kept after it closes, so
   * Back from what came next can come to it again. */
  noteId = $state<number | null>(null);
  /** The board whose page it is (null: a note's). */
  place = $state<number | null>(null);
  /** The board open is on its Page side (null: its columns or its Wall). */
  side = $state<number | null>(null);
  /** A page is out beside the board (the sheet), its own or a card's: what waits for a page waits for it too. */
  beside = $state(false);
  /** The note whose page is out beside the board, a card's (null: none; the board's own may be). */
  aside = $state<number | null>(null);
  /** The place it came out beside (App.svelte's word for it): left, the page is put away. */
  asideAt = "";
  /** What the page opening beside is to show, taken once by it (as `block`, `toEnd` for the whole one). */
  readonly asideAsks = new Asks();
  /** Where one was writing in it, as it turns whole or beside: taken once by the one coming. */
  caret: PageCaret | null = null;
  /** The side `leave` just left: the Calendar opening in that same moment keeps it (App.svelte). */
  dropped: number | null = null;
  /** Which way the last move went: 1 deeper or elsewhere, -1 back (how the pages slide). */
  way: 1 | -1 = 1;
  /** Where it was opened from. */
  from = $state<PageFrom>("menu");
  /** Read only, and why (the page view says, from its note's place and the page's format). */
  reading = $state<Reading>(false);
  /** The block a Search hit asked for (its id): the page opens scrolled to it, a toggle round it
   * unfolded (writing/toggles.ts `reveal`). Taken once by the page view. */
  block = $state<string | null>(null);
  /** Opened to go on writing in it ("add": a page just made, a line just sent to it): the caret after its
   * last words. Taken once by the page view. */
  toEnd = $state(false);
  /** How it last closed: by its own Back (the board as it was left, its note glowing once), or
   * elsewhere (the tree, Search, a reminder: what comes next is theirs). */
  closedBy = $state<"back" | "away">("away");
  #hooks: PageHooks = {};
  #refuse: ((n: number) => boolean) | null = null;
  #ownNote: (place: number) => number | null = () => null;
  #remember: (() => void) | null = null;
  /** A note that is a board shows on that board, on its Page side, whoever asks for its page (its
   * menu's "Open as a page", one of its tasks, a reminder, a Search hit). Null: not a board's, or its
   * board is put away. Lent by trail.svelte.ts. */
  ofBoard: (n: number, block?: string) => Promise<void> | null = () => null;
  /** The changes of notes, lines and settings on their way or held back, sent (lent by the store:
   * `sendHeld`). */
  held: () => Promise<void> = () => Promise.resolve();
  /** Where each page was scrolled to when it closed, kept while Dobo runs (the next opening of it
   * comes back there, D1). */
  #scrolls = new Map<number, PagePlace>();

  /** What only the board knows: which notes never open as a page (the Inbox, D10), a board's own note,
   * and where the keyboard is as a page opens over the board (`remember`: Back puts it there again). */
  configure(rules: { refuse: (n: number) => boolean; remember?: () => void; ownNote?: (place: number) => number | null }) {
    this.#refuse = rules.refuse;
    this.#ownNote = rules.ownNote ?? (() => null);
    this.#remember = rules.remember ?? null;
  }

  /** Open note `n` as a page. Another note's page showing is saved and gives way to it in the same
   * moment, the board staying away under them (never back in between: audit F9). Never the Inbox
   * (D10). Settles once the page left is saved. `way`: -1 as one goes back to it. */
  async openPage(n: number, from: PageFrom, block?: string, way: 1 | -1 = 1): Promise<void> {
    if (this.#refuse?.(n)) return;
    this.toEnd = from === "add" && !block;
    const board = this.ofBoard(n, block);
    if (board) return board;
    if (this.open && this.noteId === n) {
      // (Already showing: the block asked is shown there, PageView. Audit F6.)
      if (block) this.block = block;
      return;
    }
    await this.#show(null, n, from, block, way);
  }

  /** The open board's own page: its Page side. */
  async openBoard(place: number, from: PageFrom = "side", block?: string, way: 1 | -1 = 1): Promise<void> {
    this.dropped = null;
    this.side = place;
    if (this.open && this.place === place) {
      if (block) this.block = block;
      return;
    }
    await this.#show(place, this.#ownNote(place), from, block, way);
  }

  #show(place: number | null, note: number | null, from: PageFrom, block: string | undefined, way: 1 | -1): Promise<void> {
    // (Where the keyboard is, taken before the page takes it: only from the board, never from a
    // page giving way to another. Audit F8.)
    if (!this.open) this.#remember?.();
    else this.#hooks.keep?.();
    const saved = this.open ? this.#save() : Promise.resolve();
    this.closedBy = "away";
    this.way = way;
    this.place = place;
    this.noteId = note;
    this.from = from;
    this.block = block ?? null;
    this.reading = false;
    this.open = true;
    return saved;
  }

  /** Note `n`'s page out beside the board, at `at`; another's there gives way to it in the same moment. (Whether
   * there is room, and whether it is wanted there: lib/beside.svelte.ts `openCard`.) `way`: -1 as one goes back to it. */
  openAside(n: number, at: string, o: { from?: PageFrom; block?: string; way?: 1 | -1 } = {}): void {
    if (this.#refuse?.(n)) return;
    this.asideAsks.block = o.block ?? null;
    this.asideAsks.toEnd = o.from === "add" && !o.block;
    this.asideAt = at;
    if (this.aside === n) return;
    this.from = o.from ?? "mark";
    this.way = o.way ?? 1;
    this.aside = n;
  }
  /** The page beside put away, what is written in it saved: what was there before it is back. */
  closeAside(): Promise<void> {
    if (this.aside == null) return Promise.resolve();
    // (Taken in this same moment, before its writing goes.)
    const saved = this.#save();
    this.aside = null;
    // (Else it is on its way to the whole page: the window narrowed.)
    if (!this.open) this.caret = null;
    this.asideAsks.block = null;
    this.asideAsks.toEnd = false;
    return saved;
  }
  /** The page that was beside has the whole place now, the very same: it is beside no more. (Its words went over
   * as the whole one came, and what is typed meanwhile waits for that one: nothing is saved here.) */
  asideGone(): void {
    if (this.open && this.aside === this.noteId) this.aside = null;
  }
  /** The whole page goes back beside the board, where it is out already: the same, the other way round. */
  wholeGone(): void {
    if (!this.open || this.place != null || this.aside !== this.noteId) return;
    this.closedBy = "away";
    this.way = 1;
    this.open = this.toEnd = false;
    this.block = null;
  }
  /** The note whose page shows, whole or beside the board (null: none; a board's own page is its note's). Reactive. */
  get showing(): number | null {
    return this.open ? this.noteId : this.aside;
  }
  /** These notes are about to leave: the page of one of them, whole or beside, is saved, then goes. */
  leaveThese(gone: (n: number) => boolean): Promise<void> {
    const beside = this.aside != null && gone(this.aside) ? this.closeAside() : null;
    const whole = this.open && this.noteId != null && gone(this.noteId) ? this.leave() : null;
    return Promise.all([beside, whole]).then(() => {});
  }

  /** Back (its bar's ‹ Back, Esc out of the writing, Alt+Left, the mouse's back button; never
   * Backspace, D11): saved, then the board as it was left (side, scroll), its note glowing once.
   * The board waits under the page untouched, so there's nothing to put back. A note's page over a
   * board's Page side: that page again. A board's own page: its columns, or its Wall. */
  back(): Promise<void> {
    if (!this.open) return Promise.resolve();
    if (this.place == null && this.side != null) return this.#show(this.side, this.#ownNote(this.side), "side", undefined, -1);
    this.closedBy = "back";
    this.way = -1;
    this.side = null;
    return this.#close();
  }

  /** Anywhere else (the tree, a space chip, a Search result, a reminder's Show it, the Calendar,
   * the Archive, a tour): the writing is saved, then the page closes. What's on screen is taken
   * at once and the page closes in the same moment, so whatever called this goes on at once; the
   * promise settles once the save has been answered. Closed already: nothing to do. A board on its
   * Page side leaves it, its columns or its Wall showing (something is to be seen there), unless
   * `keepSide`: the board itself was asked for, as it was left. */
  leave(keepSide = false): Promise<void> {
    if (keepSide && this.side != null) {
      if (!this.open) return Promise.resolve();
      if (this.place != null) return this.#save();
      return this.#show(this.side, this.#ownNote(this.side), "side", undefined, 1);
    }
    if (this.side != null) this.dropped = this.side;
    this.side = null;
    if (!this.open) return Promise.resolve();
    this.closedBy = "away";
    this.way = 1;
    return this.#close();
  }

  /** The Calendar or Recent comes over a board on its Page side: the page goes under it, the side kept
   * (it shows again once they close: App.svelte). */
  cover(): Promise<void> {
    if (!this.open) return Promise.resolve();
    this.closedBy = "away";
    this.way = 1;
    return this.#close();
  }

  /** After a restore: the notes under the page were replaced, the page saved before it (Rust asked
   * "flush-writing" first). It closes without saving anything more: what it holds now is of the
   * notes before, never to be written into the ones put back (audit D2). */
  closeUnsaved() {
    this.#hooks.keep?.();
    this.#hooks.discard?.();
    desk.discard();
    this.aside = this.caret = null;
    this.side = this.dropped = null;
    if (!this.open) return;
    this.closedBy = "away";
    this.open = false;
    this.block = null;
  }

  #close(): Promise<void> {
    this.#hooks.keep?.();
    const saved = this.#save();
    this.open = this.toEnd = false;
    this.block = null;
    return saved;
  }

  /** Where the whole page is scrolled to, kept now: it is about to show beside. */
  keepNow(): void {
    this.#hooks.keep?.();
  }
  /** Where note `n`'s page was scrolled to when it last closed (its top: PAGE_TOP). */
  scrollOf(n: number): PagePlace {
    return this.#scrolls.get(n) ?? PAGE_TOP;
  }
  keepScroll(n: number, at: PagePlace) {
    if (n < 0) return;
    const top = Math.max(0, Math.round(at.top));
    this.#scrolls.set(n, top ? { top, id: at.id, at: at.at, dy: Math.round(at.dy) } : PAGE_TOP);
  }

  /** Where one was last writing in note `n`'s page, this session (null: nowhere yet). */
  caretOf(n: number): PageCaret | null {
    return this.#carets.get(n) ?? null;
  }
  keepCaret(n: number, at: PageCaret): void {
    if (n >= 0) this.#carets.set(n, at);
  }
  #carets = new Map<number, PageCaret>();

  /** Note `n`'s "Not saved" copies (none: an empty list). */
  unsavedOf(n: number): readonly Unsaved[] {
    return desk.unsavedOf({ note: n });
  }
  keepUnsaved(n: number, list: readonly Unsaved[]) {
    if (n >= 0) desk.keepUnsaved({ note: n }, list);
  }

  /** Files dropped while a page shows (filedrop.svelte.ts): into the writing, where they land.
   * Whether the page took them; never the board's (a picture would go to a note out of sight).
   * No page view to take them (its note gone meanwhile): not taken, the board's as usual (audit F1). */
  drop(paths: string[], x: number, y: number): boolean {
    if (!this.open || !this.#hooks.drop) return false;
    return this.#hooks.drop(paths, x, y);
  }

  /** Rust's "flush-writing": saved now, then answered when it waits (`writingFlushed`), even with
   * nothing open or nothing to save, so it never waits its whole 600 ms for nothing. When it waits, what is
   * being typed in a list's cell or a detail is kept too: Dobo may be about to go. */
  async flushWriting(ask: FlushAsk, api: { writingFlushed(id: number): Promise<void> }): Promise<void> {
    try {
      // (Rust's own ask, as Dobo quits, hides, backs up or restores: what the store holds back is
      // sent too, `held`, after the fields being typed in are left. Not Dobo's own, before a change of
      // the vault: that one waits its turn.)
      await Promise.all([ask.wait ? leaveFields() : undefined, this.#save(), ask.id ? this.held().catch(() => {}) : undefined]);
    } finally {
      if (ask.wait) await api.writingFlushed(ask.id).catch(() => {});
    }
  }

  /** The page view lends its hooks while it shows; the function returned takes them back. */
  attach(hooks: PageHooks): () => void {
    this.#hooks = hooks;
    return () => {
      if (this.#hooks === hooks) this.#hooks = {};
    };
  }

  async #save(): Promise<void> {
    // (A save that fails says so itself, in the page: never a reason not to close or answer. Every
    // page on screen, whichever views show it: the one beside the board, a note's on a Wall.)
    await Promise.all([desk.flush(), this.#hooks.flush?.()]).catch(() => {});
  }
}

export const page = new PageState();
