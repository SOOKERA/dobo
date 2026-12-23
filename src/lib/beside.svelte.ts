// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A board's page kept beside it: whether it can be (a board the person made, and there is room), and,
// kept for each board, whether it is out and how wide (`board_sheet`: { "12": { out, w } }, `tight` when
// it was pulled into the room the board's bar needs). The sheet
// itself is components/page/Sheet.svelte; the room the board gives it, lib/besideRoom.ts.
// Its edge waits at the board's only once its page holds something. A page that holds nothing comes out
// all the same (its button, Ctrl+Shift+E), ready to write in, and goes off whole; left empty, nothing of
// it is kept.
//
// A card's page comes out there too (`page.aside`), on any board, Work, Personal and All among them, and
// over a Wall, where there is the room of the panel at Wide (`openCard`): over the board's own page, which is
// as it was once the card's is put away. With less room, or once the person has given one the whole place
// (`whole`), it opens whole. How wide it is is the board's own width, else the one the last card's had
// (`card_page`: { whole, w, tight }).
import { CARD_ROOM, FIRST, LEAST, ROOMY, TUCK, fitsBeside, mostBeside, roomyFor, widthBeside, widthOfCard } from "./beside";
import { page, type PageFrom } from "./page.svelte";
import { placeKey } from "./placeNav";
import { recent } from "./recent.svelte";
import { hasPage, pageHolds } from "./sides.svelte";
import { store } from "./store.svelte";
import { ahead } from "./typedAhead.svelte";
import { wallUi } from "./wallUi.svelte";
import type { PageCaret } from "./page.svelte";

interface Kept {
  out: boolean;
  w?: number;
  tight?: boolean;
}
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const saved = (): Record<string, unknown> => (isMap(store.settings.board_sheet) ? store.settings.board_sheet : {});
const keptOf = (board: number): Kept => {
  const v = saved()[placeKey(board)];
  if (!isMap(v)) return { out: false };
  return { out: v.out === true, ...(typeof v.w === "number" && Number.isFinite(v.w) ? { w: v.w } : {}), ...(v.tight === true ? { tight: true } : {}) };
};
interface Cards {
  whole?: boolean;
  w?: number;
  tight?: boolean;
}
const cards = (): Cards => {
  const v = store.settings.card_page;
  if (!isMap(v)) return {};
  return { ...(v.whole === true ? { whole: true } : {}), ...(typeof v.w === "number" && Number.isFinite(v.w) ? { w: v.w } : {}), ...(v.tight === true ? { tight: true } : {}) };
};

/** Where a sheet is: a board or a folder, or a main board (All too). */
export type SheetPlace = number | "main";

/** What the sheet showing lends (Sheet.svelte). */
export interface SheetHands {
  place: SheetPlace;
  /** The page in it can be drawn: its words are there. */
  ready(): boolean;
  /** Where one is writing in it (null: nowhere). */
  caret(): PageCaret | null;
  /** The keyboard into its writing. */
  enter(): void;
  /** The page shown whole over it, its very own, goes back into it: written in there, it goes on here (`at`), else
   * it only has the keyboard. */
  take(at: PageCaret | null): void;
  /** It is about to have the whole place: what is typed meanwhile is for the page there. */
  goes(): void;
  /** Its page as it is now, where the page shown whole was left: it is about to show again. */
  wake(): void;
  /** Where it is scrolled to, kept now: a page is about to show whole over it. */
  keep(): void;
  /** Files dropped on it. */
  drop(paths: string[], x: number, y: number): boolean;
}

class BesideUi {
  /** The width the board and its page share: the stage, less the tree beside it (0: not measured). */
  room = $state(0);
  /** The board whose page is out beside it, or on its way off: it stays there though it holds nothing. */
  holding = $state<number | null>(null);
  /** ...and it is out. */
  #held = $state(false);
  /** The place whose sheet comes from nothing at the edge, by its own slide: a board's page just asked for,
   * holding nothing, or a card's where no edge waited. (Until it has landed.) */
  opening: SheetPlace | null = null;
  /** The page just asked for is to be written in: it holds nothing, or one was writing in it. Taken by the sheet. */
  ready = false;
  /** The page just asked for isn't to be written in, but the keyboard comes to it (Page Down moves it). Taken by
   * the sheet. */
  toSheet = false;
  /** The whole page is on its way beside by its button: the sheet's editor waits until it has landed. Taken by the sheet. */
  landing = false;
  /** The place whose sheet stays though nothing of it shows at its edge: a card's page, until it has gone off. */
  staying = $state<SheetPlace | null>(null);
  /** A press in the sheet is being answered: a link followed there opens there. */
  pressed = false;
  hands: SheetHands | null = null;

  /** Whether this board's page can be brought out beside it: its button, its keys. Reactive. */
  can(board: number | null): boolean {
    return board != null && fitsBeside(this.room) && hasPage(board);
  }
  /** Whether its sheet is there: tucked at the edge, or out. Reactive. */
  shows(board: SheetPlace | null): boolean {
    return board != null && fitsBeside(this.room) && (page.aside != null || this.staying === board || (board !== "main" && (pageHolds(board) || this.holding === board)));
  }
  /** What shows of it put away: its edge, or nothing while it holds nothing. Reactive. */
  tuckOf(board: SheetPlace): number {
    return board !== "main" && pageHolds(board) ? TUCK : 0;
  }
  /** Out: as kept for this board, or, holding nothing, as it is now. Reactive. */
  isOut(board: number): boolean {
    return (this.#held && this.holding === board) || (pageHolds(board) && keptOf(board).out);
  }
  /** Told by the sheet as it is out: it stays though emptied, and is kept once something is in it. */
  hold(board: number) {
    this.holding = board;
    this.#held = true;
    if (pageHolds(board)) void this.keep(board, { out: true });
  }
  /** Put away whole, or its board left: nothing of it stays. */
  letGo(board: SheetPlace) {
    if (this.staying === board && page.aside == null) this.staying = null;
    if (this.holding !== board || this.#held) return;
    this.holding = null;
  }
  /** Another place is open: a card's page beside the one left goes, saved. */
  left(open: SheetPlace | null) {
    if (page.aside != null && page.asideAt !== asideKey()) void page.closeAside();
    if (this.staying != null && this.staying !== open) this.staying = this.opening = null;
    if (this.holding == null || this.holding === open) return;
    this.holding = this.opening = null;
    this.#held = false;
  }

  // ---- A card's page ----
  /** The place showing. Reactive. */
  get here(): SheetPlace {
    return store.openPlace?.id ?? "main";
  }
  /** There is room for a card's page beside its board. Reactive. */
  get roomy(): boolean {
    return this.room >= CARD_ROOM;
  }
  /** Cards open whole: the last thing asked of one of their pages with its buttons. Reactive. */
  get whole(): boolean {
    return cards().whole === true;
  }
  set whole(yes: boolean) {
    this.#cards({ whole: yes });
  }
  /** Whether a card opened now comes beside its board: nothing over it, the room there. (One is beside already:
   * the next takes its place there, whatever was last asked of one.) Reactive. */
  get takes(): boolean {
    return this.roomy && !page.open && !store.calendar.open && !recent.open && (!this.whole || page.aside != null);
  }
  /** Note `n`'s page out beside the board. */
  openCard(n: number, from: PageFrom, o: { block?: string; way?: 1 | -1; byHand?: boolean; keys?: boolean } = {}): void {
    const at = this.here;
    this.toSheet = !!(o.byHand || o.keys);
    if (page.aside === n) {
      // (There already: no page comes to take them.)
      if (this.toSheet && !page.open) this.hands?.take(null);
      this.toSheet = false;
    } else {
      const info = store.pageOf({ id: n });
      const note = store.noteById(n);
      const writable = !!note && !note.archived && !store.inTrash(n);
      // (By hand, on its writing at once: where one left it, else its first words, in sight as it opens. What is
      // typed right after the click is never the board's, nor the dot's, which a space pressed again.)
      if (o.byHand && writable && info?.holds && !o.block) page.caret ??= page.caretOf(n) ?? { anchor: 0, head: 0 };
      this.ready = !!page.caret || ahead.isFor({ note: n }) || (!info?.holds && from !== "tour" && writable);
      if (!this.shows(at)) this.opening = at;
    }
    page.openAside(n, asideKey(), { ...o, from });
    if (page.aside === n) this.staying = at;
    else this.opening = null;
  }
  /** How wide the page out here is: a card's (its board's own out under it: as wide as that one), or the
   * board's. Reactive. */
  widthNow(at: SheetPlace): number {
    if (at !== "main" && (page.aside == null || this.isOut(at))) return this.shownAt(at);
    const own = at === "main" ? undefined : keptOf(at);
    const k: Cards = own?.w != null ? own : cards();
    return widthOfCard(k.w, this.room, { zoom: store.zoom, wall: !!wallUi.on, tight: k.tight });
  }
  /** Whether a page is out here, a card's or the board's own. Reactive. */
  outNow(at: SheetPlace): boolean {
    return page.aside != null || (at !== "main" && this.isOut(at));
  }
  /** A card's page made `w` wide by hand: the next one's too, and the board's own. */
  keepWidth(at: SheetPlace, w: number): void {
    const tight = w > roomyFor(this.room, store.zoom, !!wallUi.on);
    this.#cards({ w, tight });
    if (at === "main" || !hasPage(at)) return;
    void this.keep(at, { out: keptOf(at).out, w, tight, card: true });
  }
  #cards(o: Cards) {
    const { whole, w, tight } = { ...cards(), ...o };
    store.settings.card_page = { ...(whole ? { whole } : {}), ...(w != null ? { w } : {}), ...(tight ? { tight } : {}) };
    this.#cardsToo = true;
    this.#soon();
  }
  #cardsToo = false;
  #soon() {
    clearTimeout(this.#later);
    this.#later = setTimeout(() => void this.save(), 600);
  }
  /** Its width as left, and the one it shows at, within the room there is. Reactive. */
  widthOf(board: number): number {
    return keptOf(board).w ?? FIRST;
  }
  shownAt(board: number): number {
    const k = keptOf(board);
    return widthBeside(k.w, this.room, k.tight && !wallUi.on);
  }
  /** The most the hand can give it: the board keeps one column, or, its Wall the side shown, the room
   * the Wall's tools need. */
  get most(): number {
    return wallUi.on ? Math.max(LEAST, this.room - ROOMY) : mostBeside(this.room);
  }
  #later: ReturnType<typeof setTimeout> | undefined;
  /** Saved now, when something waits to be: as it is by then. (The sheet's slide goes first: saved in the
   * moment it is let go, it started late.) */
  async save(): Promise<void> {
    if (this.#later === undefined) return;
    clearTimeout(this.#later);
    this.#later = undefined;
    const [boards, own] = [this.#boards, this.#cardsToo];
    this.#boards = this.#cardsToo = false;
    await Promise.all([boards && store.setSetting("board_sheet", saved()), own && store.setSetting("card_page", { ...cards() })]);
  }
  #boards = false;
  /** Kept for this board, at once. (Boards gone for good are let go on the way; one in the Trash or the
   * Archive keeps its own.) */
  async keep(board: number, o: { out: boolean; w?: number; tight?: boolean; card?: boolean }): Promise<void> {
    // (A card's page over it: whether its own is out under that one is another matter.)
    if (!o.card) {
      if (o.out) this.holding = board;
      if (this.holding === board) this.#held = o.out;
    }
    const was = keptOf(board);
    const { tight: _, ...rest } = was;
    // (Holding nothing, that it is out is never kept: only its width, once pulled.)
    const out = o.out && (pageHolds(board) || was.out);
    const now: Kept = o.w == null ? { ...was, out } : { ...rest, out, w: o.w, ...((o.tight ?? o.w > this.room - ROOMY) ? { tight: true } : {}) };
    if (was.out === now.out && was.w === now.w && was.tight === now.tight) return;
    const there = new Set([...store.places.map((p) => p.id), ...store.things.map((t) => t.place_id)].map(String));
    // (An older Dobo's "shown", its edge once slid out by itself, goes too: the page beside's tour does that now.)
    const all = Object.fromEntries(Object.entries(saved()).filter(([k]) => there.has(k)));
    store.settings.board_sheet = { ...all, [placeKey(board)]: now };
    this.#boards = true;
    this.#soon();
  }
  /** Its button, Ctrl+Shift+E, ×: out or put away. (A card's page over it: that one gives way to it.) */
  toggle(board: number): void {
    if (!this.can(board)) return;
    const card = page.aside != null;
    const out = card || !this.isOut(board);
    this.ready = out && !pageHolds(board);
    this.opening = this.ready && !card ? board : null;
    void this.keep(board, { out });
    if (card) void page.closeAside();
  }
}
export const besideUi = new BesideUi();

/** The place a card's page is beside: the space shown with it (Work's board, or All's). */
const asideKey = (): string => `${store.view}|${store.openPlace?.id ?? ""}`;

/** Whether the keyboard is in the sheet beside the board: the board's and the Wall's keys are asleep. */
export const inBeside = (a: Element | null = document.activeElement): boolean => !!a?.closest?.("[data-beside]");
