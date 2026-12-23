// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The way back: one trail of where you were (space, place, side, scroll, the sheet, the page), and
// the one door that opens anything by what it is (`openThing`): a link, a row of Recent, a waiting
// note, a search result. ‹ names where it goes after a link ("Back to Website"), plain "Back" going up.
//
// A stop is kept as a link is followed, with where it led. Back comes to the last stop exactly as it
// was. Gone elsewhere by another way (the tree, a space, Search), the stops are forgotten; a note opened as
// a page over the place one came to is not elsewhere. What Back left is kept too, for Alt+Right (`forward`).
import { tick } from "svelte";
import { showAwayBoard } from "./awayCards.svelte";
import { besideUi, inBeside } from "./beside.svelte";
import { desk } from "./desk.svelte";
import { noteTitle } from "./names";
import { page, type PageFrom } from "./page.svelte";
import { pageCovered } from "./layers";
import { mainBoardName } from "./places";
import { recent } from "./recent.svelte";
import { opensOn, sides, type Side } from "./sides.svelte";
import { store } from "./store.svelte";
import { t } from "./i18n.svelte";
import type { Ref, SpaceView } from "./types";

export type { Side };

/** One place to come back to, exactly as it was left. */
export interface Stop {
  view: SpaceView;
  /** The board or folder open (null: the main board). */
  place: number | null;
  side: Side;
  /** How far its columns were scrolled (px). A Wall keeps its own camera. */
  scroll: number;
  /** The page beside it was out. */
  beside: boolean;
  /** The note open as a page over it (null: none). Its own scroll is kept by `page`. */
  page: number | null;
  /** That page was beside the board, not over it. */
  aside: boolean;
  calendar: boolean;
}

/** What App.svelte lends: where the board is as it shows now, and showing a stop again. */
export interface TrailHands {
  here(): Pick<Stop, "scroll" | "beside">;
  show(stop: Stop): Promise<void>;
}

/** What a Back left, to go forward to again: from where it led (`at`, the Calendar or Recent over it or
 * not; the side too, when only that was turned back). `stop`: the link's stop it took. */
interface Ahead {
  at: string;
  over: string;
  /** Recent was open there. */
  recent: boolean;
  side?: Side;
  go: Stop;
  stop?: { stop: Stop; to: string };
}
const over = () => `${store.calendar.open}${recent.open}`;

class Trail {
  /** Each stop, and where the link followed from it led. */
  #stops = $state.raw<readonly { stop: Stop; to: string }[]>([]);
  #ahead: readonly Ahead[] = [];
  /** Where the trail knows one to be: anywhere else, one has gone there by another way. */
  #known = "";
  /** A link is being followed, or Back walked: what changes meanwhile is the trail's own doing. */
  #moving = 0;
  hands: TrailHands | null = null;
  #way: 1 | -1 = 1;
  /** Which way the board slides while the trail moves it (0: it isn't the trail's doing). */
  get way(): 1 | -1 | 0 {
    return this.#moving ? this.#way : 0;
  }

  /** The note's page showing, over the board or beside it (null: none, or the board's own over it). */
  get #page(): number | null {
    return page.open ? (page.place == null ? page.noteId : null) : page.aside;
  }
  /** Where you are, for the trail: the board open and the note's page over it, or beside it (its side is no
   * step of a link, nor is a page turned whole or beside). Reactive. */
  get where(): string {
    return `${store.view}|${store.openPlace?.id ?? ""}|${this.#page ?? ""}`;
  }
  #now(): Stop {
    return {
      view: store.view,
      place: store.openPlace?.id ?? null,
      side: sides.now,
      ...(this.hands?.here() ?? { scroll: 0, beside: false }),
      page: this.#page,
      aside: !page.open && page.aside != null,
      calendar: store.calendar.open,
    };
  }
  /** Whether a stop can still be come back to. */
  #there(s: Stop): boolean {
    if (s.page != null) return store.notes.some((n) => n.id === s.page);
    return s.place == null || store.shown.has(s.place);
  }
  /** The stop Back goes to (undefined: none). */
  #last(): Stop | undefined {
    const top = this.#stops[this.#stops.length - 1];
    return top && top.to === this.where && this.#there(top.stop) ? top.stop : undefined;
  }

  /** What ‹ is called now: where it goes, after a link (null: plain "Back"). Reactive. */
  get name(): string | null {
    const s = this.#last();
    if (!s) return null;
    if (s.page != null) {
      const n = store.noteById(s.page);
      return n ? noteTitle(n) : null;
    }
    if (s.calendar) return t("Calendar");
    const p = s.place == null ? null : store.places.find((x) => x.id === s.place);
    return p ? p.name : s.view === "all" ? t("All") : mainBoardName(s.view);
  }

  /** Where you are now is kept, then `go` follows the link; nothing is kept when it led nowhere. */
  async along(go: () => Promise<boolean>): Promise<boolean> {
    const stop = this.#now();
    const before = this.where;
    this.#moving++;
    this.#way = 1;
    try {
      const went = await go();
      // (What it opened is there.)
      await tick();
      const to = this.where;
      if (went && to !== before) {
        this.#stops = [...this.#stops, { stop, to }];
        this.#ahead = [];
      }
      return went;
    } finally {
      this.#moving--;
      this.#known = this.where;
    }
  }
  /** Back to the last stop kept. False: none (Back then goes up, as ever). */
  back(): boolean {
    const s = this.#last();
    if (!s) return false;
    const go = this.#now();
    const stop = this.#stops[this.#stops.length - 1];
    this.#stops = this.#stops.slice(0, -1);
    const was = recent.open;
    void this.#show(s, -1).then(() => (this.#ahead = [...this.#ahead, { at: this.where, over: over(), recent: was, go, stop }]));
    return true;
  }
  /** Any other Back, kept to go forward again: a note's page, the Calendar or Recent closed, up a level, or
   * (`side`) the board turned back to that side. What `go` answers. */
  step(go: () => boolean, side?: Side): boolean {
    const from = this.#now();
    const was = [this.where, over()].join();
    const open = recent.open;
    if (!go()) return false;
    this.#known = this.where;
    // (A page of the Calendar's own turned back, say: it is still there.)
    if (side || was !== [this.where, over()].join()) this.#ahead = [...this.#ahead, { at: this.where, over: over(), recent: open, side, go: from }];
    return true;
  }
  /** Back in what is on top: the Calendar and Recent, in the board's place, are steps of the way too. (A
   * note's page over them says its own.) */
  top(go: () => boolean): boolean {
    const place = (store.calendar.open || recent.open) && !(page.open && page.place == null) && !pageCovered();
    return place ? this.step(go) : go();
  }
  /** Forward to what the last Back left, exactly as it was. False: nothing, or one is elsewhere. */
  forward(): boolean {
    const a = this.#ahead[this.#ahead.length - 1];
    if (!a || this.#moving || a.at !== this.where || a.over !== over() || (a.side && a.side !== sides.now) || !this.#there(a.go)) return false;
    this.#ahead = this.#ahead.slice(0, -1);
    if (a.stop) this.#stops = [...this.#stops, a.stop];
    void this.#show(a.go, 1).then(() => a.recent && !recent.open && recent.show(true));
    return true;
  }
  async #show(s: Stop, way: 1 | -1): Promise<void> {
    this.#moving++;
    this.#way = way;
    try {
      const same = s.view === store.view && s.place === (store.openPlace?.id ?? null);
      const here = same && !s.calendar && !store.calendar.open;
      // (Over the same board: it waited there, untouched. A page over the Calendar: over it again.)
      if (s.page != null && s.aside && here) {
        // (Beside the board again; the room gone meanwhile, whole.)
        if (!besideUi.roomy) await page.openPage(s.page, "link", undefined, way);
        else {
          if (page.open) await page.back();
          besideUi.openCard(s.page, "link", { way });
        }
      } else if (s.page != null && (here || (same && s.calendar && store.calendar.open))) await page.openPage(s.page, "link", undefined, way);
      else if (here && page.open && page.place == null) await page.back();
      else if (here && !page.open && page.aside != null) await page.closeAside();
      else if (here && s.side !== sides.now) sides.pick(s.side);
      else if (!here) await this.hands?.show(s);
      await tick();
    } finally {
      this.#moving--;
      this.#known = this.where;
    }
  }
  /** You are somewhere (App.svelte, as `where` changes): not where the last link led, nor on a page over
   * that very place, the stops are forgotten; nothing is ahead any more, unless Back or Forward came here. */
  arrived(): void {
    if (this.#moving) return;
    if (this.where !== this.#known) this.#ahead = [];
    this.#known = this.where;
    const to = this.#stops[this.#stops.length - 1]?.to;
    if (to !== undefined && to !== this.where && to !== `${store.view}|${store.openPlace?.id ?? ""}|`) this.#stops = [];
  }
  /** Gone somewhere that isn't along a link: all is forgotten. */
  clear(): void {
    if (this.#stops.length) this.#stops = [];
    this.#ahead = [];
  }
}
export const trail = new Trail();

/** Where something was opened from: as a page is, "link" among them (the writing's, a line's, a
 * detail's, a row of "Linked from"), which the trail keeps. */
export type OpenFrom = PageFrom;

/** Opens a thing, whatever it is, from anywhere: a board on the side it was left on, a note as a page
 * (over what shows, which waits under it), one in the Trash shown there, a board put away with no
 * note of its own in the Archive. False: it isn't there any more. `block`: the block of its writing to show (a board then opens on its page). */
export async function openThing(to: Ref, from: OpenFrom, o: { block?: string } = {}): Promise<boolean> {
  const thing = "address" in to ? store.thingAt(to.address) : "note" in to ? store.thingOfNote(to.note) : store.thingOfPlace(to.place);
  if ("address" in to && !thing) return false;
  const note = "note" in to ? to.note : (thing?.note_id ?? null);
  const place = "place" in to ? to.place : (thing?.place_id ?? null);
  if (thing?.away === "gone") return false;
  if (thing?.away === "trash" || (thing?.away === "archive" && note == null)) {
    // (A board shows as one card there, whether it has a note of its own or not. In the Archive, one
    // with a note opens as its page, to read.)
    const board = store.awayBoards.find((b) => b.address === thing.address);
    if (board) return (showAwayBoard(board), true);
    if (note == null) return false;
    store.openArchive("board", "trash", note);
    return true;
  }
  const go = async (): Promise<boolean> => {
    if (place != null && store.boardSpaces.has(place)) {
      await openBoard(place, o.block ? "page" : undefined, o.block);
      return true;
    }
    if (note == null || !store.noteById(note) || store.inboxIds.has(note)) return false;
    // (Followed in the page beside the board, or on the board with its room: there. In a whole page: whole.)
    const there = !page.open && besideUi.roomy && (besideUi.pressed || inBeside());
    if (from === "link" && (there || besideUi.takes)) besideUi.openCard(note, "link", { block: o.block });
    else await page.openPage(note, from, o.block);
    return true;
  };
  return from === "link" ? trail.along(go) : go();
}

/** Opens a board on a side (left out: the one it opens on), from anywhere. "Open as a page" in a
 * board's menu is its Page side, whether its page holds something yet or not. */
export async function openBoard(place: number, side?: Side, block?: string): Promise<void> {
  const at = side ?? opensOn(place);
  const there = () => store.openPlace?.id === place;
  if (!there()) sides.asked = { place, side: at, scroll: 0 };
  const was = there();
  await store.goToPlace(place);
  if (!there()) return void (sides.asked = null);
  // (Already open, under a note's page, the Calendar or on another side: turned over there.)
  if (was) sides.pick(at, { keep: side != null });
  if (at === "page" && block) await page.openBoard(place, "link", block);
}

// (The two names of one page, for the desk: a board, and its own note.)
desk.ownNote = (place) => store.thingOfPlace(place)?.note_id ?? null;
page.ofBoard = (note, block) => {
  const board = store.boardOfNote({ id: note });
  return board ? openBoard(board.id, "page", block) : null;
};
