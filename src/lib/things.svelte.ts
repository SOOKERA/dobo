// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// One thing that grows: a note made a board and back, a board put away, put back, taken to the
// other space, and the one question asked when a board that holds notes goes. Each is one change of
// the vault (`store.vaultDo`: taken in whole, one Undo step, its refusal said), then one toast that
// says what became of its notes.
//
// What goes with a board: the notes on it, and nothing else. A card on it that is a board itself
// stays a board, in the sidebar, and comes back to its place with it; a note archived earlier stays
// in the Archive.
//
// Read by the store (a note that is a board goes with it), which it reads too: nothing runs at load.
import { besideUi } from "./beside.svelte";
import { t } from "./i18n.svelte";
import { mainBoardName } from "./places";
import { placeKey } from "./placeNav";
import { page, type PageFrom } from "./page.svelte";
import { openBoard, trail } from "./trail.svelte";
import { store, type AwayBoard, type Toast } from "./store.svelte";
import type { Note, Place, Space } from "./types";
import { wall } from "./wall.svelte";

/** Opens a card: its page; a card that is a board, its board (`side`: "page", on its page, as
 * "Open as a page" and its lines mark do). Back from that board comes to the one its card is on, as it was
 * left (the trail's: lib/trail.svelte.ts), never up to the folder it is in. */
export function openCard(note: number, from: PageFrom, side?: "page"): void {
  const board = store.boardOfNote({ id: note });
  if (!board) void page.openPage(note, from);
  else void trail.along(async () => (await openBoard(board.id, side), true));
}

/** Opens a card of the board showing (its dot, its symbol, its lines mark, O, its menu): its page, beside the
 * board where there is room for both (lib/beside.svelte.ts `takes`), else whole. `again`: asked by what opens it,
 * its page out there already: put away. `byHand`: by the pointer, so the keyboard goes along to the page. */
export function openHere(note: number, from: PageFrom, side?: "page", again = false, byHand = false): void {
  // (A card that is a board, by now perhaps: its board, whatever page is out.)
  const board = store.boardOfNote({ id: note });
  if (!board && again && !page.open && page.aside === note) return void trail.step(() => (void page.closeAside(), true));
  if (board || !besideUi.takes) return openCard(note, from, side);
  besideUi.openCard(note, from, { byHand });
}

/** Words found in a page: at their block, in the page beside the board where it is out already, else whole. */
export function openAtWords(note: number, block?: string): void {
  if (page.aside === note && besideUi.takes) besideUi.openCard(note, "search", { block, byHand: true });
  else void page.openPage(note, "search", block);
}

const undo = (): Toast["action"] => ({ label: () => t("Undo"), run: () => void store.undo() });
/** "See archive" or "See the Trash", beside the Undo of what went there. */
const seeAway = (how: EndHow): Toast["more"] => ({ label: () => t(how === "archive" ? "See archive" : "See the Trash"), run: () => store.openArchive("board", how) });
/** The board as it is now (null: gone, or put away). */
const live = (board: Pick<Place, "id">): Place | null => (store.boardSpaces.has(board.id) ? (store.places.find((p) => p.id === board.id) ?? null) : null);

/** "Make it a board": in `folder`, or (left out) beside the board its card is on. Its card stays
 * where it was; said, with Open and Undo. The board made (null: refused, said; a board already: that
 * one). */
export async function makeBoard(note: Pick<Note, "id">, folder?: number): Promise<Place | null> {
  const had = store.boardOfNote(note);
  if (had) return had;
  const a = await store.vaultDo("Made a board", () => store.backend.makeBoard(note.id, folder ?? null));
  const made = a && store.boardOfNote(note);
  if (!made) return null;
  const { name, id } = made;
  const up = store.places.find((p) => p.id === made.parent_id)?.name;
  store.showToast(() => (up == null ? t("“{name}” is a board now, in the boards’ tree", { name }) : t("“{name}” is a board now, in {folder}", { name, folder: up })), undo(), 6500, {
    label: () => t("Open"),
    run: () => void store.goToPlace(id),
  });
  return made;
}

/** What a board holds that goes with it: its notes. `stay`: the cards on it that are boards
 * themselves. `filed`: how many notes of it are in the Archive already. */
export function heldBy(board: Pick<Place, "id">): { notes: Note[]; stay: Place[]; filed: number } {
  const notes: Note[] = [];
  const stay: Place[] = [];
  for (const n of store.notesOn(board.id)) {
    const own = store.boardOfNote(n);
    if (own) stay.push(own);
    else notes.push(n);
  }
  return { notes, stay, filed: store.archived.filter((n) => n.board_id === board.id).length };
}

/** Where a board's notes go without it: the board its card is on, else its space's main board. */
export function notesGoTo(board: Pick<Place, "id" | "space">): { id: number | null; name: string } {
  const own = store.noteOfBoard(board.id);
  const on = own ? store.whereOf(own) : null;
  const to = on?.at === "board" ? store.places.find((p) => p.id === on.id) : undefined;
  return to ? { id: to.id, name: to.name } : { id: null, name: mainBoardName(board.space) };
}

/** How a board ends: in the Archive, or in the Trash. */
export type EndHow = "archive" | "trash";

/** The question asked as a board goes, or becomes a note again (components/things/EndAsk.svelte).
 * Its words are the moment's: what is kept, what goes, and for how long. */
export interface EndQuestion {
  board: Place;
  /** "note": made a note again, its wall's own things to the Trash. */
  how: "trash" | "note";
  /** Asked from its card: that it is a board is said first. */
  card: boolean;
  /** How many notes it holds (those that would go with it). */
  notes: number;
  /** "Delete them too" is offered (never for a kind's board, "Books"). */
  both: boolean;
  /** Where its notes go when they are kept. */
  to: string;
  /** Its page holds something, or tasks; its wall holds pictures, words, zones or threads. */
  page: boolean;
  wall: boolean;
  /** The boards whose cards are on it: they stay. */
  stay: string[];
}

/** How long the question takes to fade (EndAsk's way out, motion.ts). */
const FADE_MS = 150;

class Ends {
  ask = $state.raw<EndQuestion | null>(null);
  #answer: ((withNotes: boolean | null) => void) | null = null;

  /** Asks, and waits for the answer: the notes kept (false), gone with it (true), or nothing done
   * (null). One question at a time: a new one is an answer of nothing to the one before. */
  question(q: EndQuestion): Promise<boolean | null> {
    this.answer(null);
    return new Promise((done) => {
      this.#answer = done;
      this.ask = q;
    });
  }
  answer(withNotes: boolean | null): void {
    const done = this.#answer;
    this.#answer = null;
    this.ask = null;
    // (The question fades away first, then the board moves: one thing after the other.)
    if (done && withNotes != null && this.drawn) setTimeout(() => done(withNotes), FADE_MS);
    else done?.(withNotes);
  }
  /** The question is on screen (EndAsk): it has to go before what it asked for is seen. */
  drawn = false;
}
export const ends = new Ends();

/** What a board has besides its notes: something on its page, and things of its wall's own. */
function ownThings(board: Place): { page: boolean; wall: boolean } {
  const own = store.noteOfBoard(board.id);
  const loose = wall.looseOn(placeKey(board.id));
  return {
    page: !!own && (store.kept(own) || store.items.some((i) => i.note_id === own.id) || store.pictures.some((p) => p.note_id === own.id)),
    wall: loose.pictures + loose.words + loose.zones + loose.threads > 0,
  };
}

/** The notes of a board whose pages close as it goes with them. */
const pagesOf = (board: Place, notes: readonly Note[]): number[] => [...notes.map((n) => n.id), ...[store.noteOfBoard(board.id)?.id].filter((x) => x != null)];

/** "Make it a note again": its notes to the board its card is on, and its board side to the Trash,
 * said first when its wall has things of its own, which fit nowhere on a note. The views that showed
 * it show where its notes went. */
export async function unmakeBoard(board: Pick<Place, "id">): Promise<boolean> {
  let p = live(board);
  if (!p) return false;
  const own = ownThings(p);
  if (own.wall) {
    const { notes, stay } = heldBy(p);
    const answer = await ends.question({ board: p, how: "note", card: false, notes: notes.length + stay.length, both: false, to: notesGoTo(p).name, stay: [], ...own });
    if (answer == null) return false;
    p = live(board);
    if (!p) return false;
  }
  // (As things are once it is answered.)
  const n = store.notesOn(p.id).length;
  const to = notesGoTo(p);
  const id = p.id;
  if (!(await store.vaultDo("Made a note again", () => store.backend.unmakeBoard(id), { to: to.id }))) return false;
  const name = p.name;
  store.showToast(() => (n ? t("“{name}” is a note again. Its {n} notes are on the board {board}", { name, n, board: to.name }) : t("“{name}” is a note again", { name })), undo(), 6500);
  return true;
}

/** A board archived or deleted, from any menu. Archived, it goes whole, its notes with it. Deleted,
 * it is asked first when it holds notes, or when it goes from its card (`card`), which says then
 * that it is a board. False: nothing done. */
export async function endBoard(board: Pick<Place, "id">, how: EndHow, card = false): Promise<boolean> {
  let p = live(board);
  if (!p) return false;
  let withNotes = true;
  const kind = isKindBoard(p);
  if (how === "trash") {
    const { notes, stay } = heldBy(p);
    if (notes.length || card) {
      const to = kind ? t("the Inbox") : notesGoTo(p).name;
      const answer = await ends.question({ board: p, how, card, notes: notes.length, both: !kind, to, stay: stay.map((x) => x.name), ...ownThings(p) });
      if (answer == null) return false;
      withNotes = answer && !kind;
    }
  } else if (kind) withNotes = false;
  // (As things are once it is answered: something may have come or gone meanwhile.)
  p = live(board);
  if (!p) return false;
  const { id, name, space } = p;
  const { notes } = heldBy(p);
  const n = notes.length;
  const to = notesGoTo(p);
  const label = how === "archive" ? "Board archived" : "Board deleted";
  const put = { change: () => store.backend.putAwayPlace(id, how, withNotes), o: { leaves: withNotes ? pagesOf(p, notes) : pagesOf(p, []) } };
  // (A kind's board, "Books": the books living on it wait in the Inbox, to be put somewhere.)
  const home = { change: () => store.backend.setHome(notes.map((x) => x.id), { at: "inbox" as const, space }) };
  if (!(await store.vaultAll(label, kind && n ? [home, put] : [put]))) return false;
  const words = () => {
    if (!n) return how === "archive" ? t("Board “{name}” archived", { name }) : t("Board “{name}” is in the Trash", { name });
    if (withNotes) return how === "archive" ? t("Board “{name}” archived, with its {n} notes", { name, n }) : t("Board “{name}” is in the Trash, with its {n} notes", { name, n });
    if (kind) return how === "archive" ? t("Board “{name}” archived. Its {n} notes are in the Inbox", { name, n }) : t("Board “{name}” is in the Trash. Its {n} notes are in the Inbox", { name, n });
    return t("Board “{name}” is in the Trash. Its {n} notes are on the board {board}", { name, n, board: to.name });
  };
  store.showToast(words, undo(), 6500, seeAway(how));
  return true;
}

/** The board of a kind ("Books" for Book): deleted or not, its notes are never deleted with it. */
export const isKindBoard = (board: Pick<Place, "id">): boolean => store.kinds.some((k) => k.place_id === board.id && k.gone_at == null);

/** Put back (the Trash) or Restore (the Archive): the board, and the notes that left with it. One
 * deleted from the Archive goes back there. */
export async function boardBack(board: Pick<Place, "id">): Promise<boolean> {
  const was = store.awayBoards.find((b) => b.place.id === board.id);
  if (!was) return false;
  const label = was.how === "trash" ? "Board put back" : "Board restored";
  const inside = [...was.notes.map((n) => n.id), ...(was.note ? [was.note.id] : [])];
  if (!(await store.vaultDo(label, () => store.backend.putBackAway(board.id), { comes: inside }))) return false;
  const now = live(board);
  const name = now?.name ?? was.place.name;
  const n = was.notes.length;
  if (!now) store.showToast(() => t("“{name}” is back in the archive", { name }), undo(), 6500);
  else
    store.showToast(() => (n ? t("Board “{name}” is back, with its {n} notes", { name, n }) : t("Board “{name}” is back", { name })), undo(), 6500, {
      label: () => t("Open"),
      run: () => ((store.archiveOpen = null), void store.goToPlace(now.id)),
    });
  return true;
}

/** A board in the Trash deleted for good, with what left with it. (Its Undo has it back there, until
 * Dobo closes.) */
export async function dropBoard(board: Pick<Place, "id">): Promise<boolean> {
  const was: AwayBoard | undefined = store.awayBoards.find((b) => b.place.id === board.id && b.how === "trash");
  if (!was || !(await store.vaultDo("Board deleted for good", () => store.backend.dropAway(board.id)))) return false;
  const name = was.place.name;
  store.showToast(() => t("Board “{name}” deleted for good", { name }), undo(), 8000);
  return true;
}

/** A board to the other space, with everything in it; its card, on no board there. */
export async function boardToSpace(board: Pick<Place, "id">, space: Space): Promise<boolean> {
  const p = live(board);
  if (!p || p.space === space) return false;
  // (Those that go: a card on it that is a board itself stays in its space.)
  const n = heldBy(p).notes.length;
  if (!(await store.vaultDo(space === "work" ? "Moved to Work" : "Moved to Personal", () => store.backend.placeSpace(p.id, space)))) return false;
  store.showToast(() => movedWords(p.name, space, n), undo(), 6500);
  return true;
}
/** What is said of a board taken to the other space. */
export const movedWords = (name: string, space: Space, n: number): string =>
  n ? t("Board “{name}” moved to {space}, with its {n} notes", { name, space: mainBoardName(space), n }) : t("Board “{name}” moved to {space}", { name, space: mainBoardName(space) });

/** How many notes a card that is a board has inside ("3 notes inside"); null: it is no board. As the
 * tree counts them: its cards, never its tasks. */
export function notesInside(note: Pick<Note, "id">): number | null {
  const board = store.boardOfNote(note);
  return board ? (store.boardCounts.get(placeKey(board.id)) ?? 0) : null;
}
