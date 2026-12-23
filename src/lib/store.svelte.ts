// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { tick, untrack } from "svelte";
import { PICTURE_MAX, backendPromise, onSaveFailed, tooBig, writesInFlight, type Backend, type RingBack, type RingFields, type TrashBack } from "./backend";
import { KeyedCells, KeyedLists, sameList } from "./keyedLists.svelte";
import { boardRefs, findBoard, findNoteForTag, normalize, parseCapture, sameBoard, titleFromTag, type BoardRef, type KeptRange, type Near, type Parsed } from "./capture";
import { defaultCustom, rotation, type CustomColour } from "./palette";
import { LIMIT, Turns, type Table } from "./turns";
import { History, KeptStep, changedKeys, withFields, type Place as StepPlace, type Step as HistoryStep } from "./history";
import { dropFromSteps, dropNotesFromSteps, putBackInSteps, type SavedSteps, type Step } from "./arrange";
import { dayKey, defaultDay, inWorkHours, lookbackDay, spanDay, type DaySettings } from "./plan";
import { backWords } from "./undoWords";
import { SAMPLE_ITEM, inMemory } from "./sample";
import { i18n, isHour12, keysText, readChoice, t as tr, tMaybe, type Key, type Words } from "./i18n.svelte";
import { noteTitle } from "./names";
import { APP_NAME } from "./app";
import { arrivedSince, firstInboxes, inboxesLost, isInbox, savedInboxes } from "./inboxes";
import { thumbs } from "./thumbs.svelte";
import { wall, type Also } from "./wall.svelte";
import { reminders, upNext as upNextOf, type Woken } from "./wake";
import { copyText } from "./contextmenu";
import { keepWords } from "./addField";
import { stepRespace, stepSortBefore, takeStep } from "./noteAdd";
import { openKept } from "./keptWords";
import { lineInNote, titleFromLine } from "./lineNote";
import { blankIds, blanksOf, isBlank, spaceForSpot, withoutBlank, type BlankIds, type BoardPoint } from "./newNote";
import type { BoardSpots } from "./wallView";
import { wallUi } from "./wallUi.svelte";
import { daysApart, nextOne, shiftDays, waitsUntil } from "./doneLog";
import { ownDays, parseAt, validAt } from "./repeat";
import { boardOf, mainBoardName, createProblem, descendants, moveProblem, pathOf, problemText, renameProblem, shownIds, shownName, titled, type PlaceProblem } from "./places";
import { noteLanding } from "./placeEdit";
import { mainKey, placeKey, ringPlan, stepForward, stepTo, stepUp, typingAt, type RingPlan } from "./placeNav";
import type { AgendaSource } from "./agenda";
import { noonOf } from "./calendar";
import { dueOnDay, type WhenFields } from "./dayDrop";
import { formatDueInline } from "./time";
import { filtersAgain, pickChange, viewsAgain, type FilterChange } from "./calendarFilterEdit";
// (The page's state only: never the editor, src/lib/writing/editor.ts, whose ProseMirror can't
// load where the tests stub the page's document.)
import { page } from "./page.svelte";
import { desk, type Unsaved } from "./desk.svelte";
// (What a board does as it ends. It reads this file too: used as things happen, never at load.)
import { boardBack, endBoard, heldBy, movedWords } from "./things.svelte";
import { countsUnder, whereIs, type Where } from "./where";
import { vaultWords, type VaultRefusal } from "./vaultWords";
import { boardsOf, calendarFilters, filtersBack, folderGone, lastBack, layoutLast, openLayout, pruneFilters, sameValue, selectionFor, showDone, showRepeats, type CalendarLayout, type Rewritten, type Selection } from "./calendarSettings";
import type {
  Alarm,
  DeletedPlace,
  Done,
  Everything,
  Home,
  Item,
  Kind,
  LineLink,
  LinkPreview,
  ListRow,
  Note,
  PageInfo,
  PageRead,
  PaletteName,
  Paper,
  Picture,
  Place,
  PlaceKind,
  PlaceMade,
  PlaceSaveAnswer,
  Ref,
  Repeat,
  RhythmChoice,
  RingAction,
  RingEvent,
  SaveAnswer,
  Space,
  SpaceView,
  Thing,
  ThingField,
  ThingKind,
  ThingMark,
  TrashClock,
  VaultAnswer,
  VaultChanged,
  PageSaid,
  VaultNews,
  VaultStep,
  WallLink,
  WindowInfo,
  WritingHit,
} from "./types";
import { emptyPage } from "./writing/types";
import type { Away } from "./searchWriting";

/** The open page's writing, lent by the page view while a page shows (B3): Dobo's Undo of a
 * "Writing" step or of "Make it a task" goes through it, never around it (one writer). */
export interface WritingHost {
  /** The note whose page shows. */
  note: number;
  /** Puts this whole page (JSON text) into the writing as one change that is no spell of writing
   * (no "Writing" step is made of it), and saves it now through the door: the door's answer. `from`:
   * the page its step leaves (what neither has is kept aside). */
  put(doc: string, from: string): Promise<SaveAnswer>;
}

/** A spell of writing, from the moment the writing was entered to the moment it was left (D12):
 * the page as it was then (null: no page yet) and as it was last saved. */
export interface WritingSpell {
  note: number;
  before: string | null;
  after: string;
  /** What waited under "Not saved" and was put back in the page by it: its Undo has it wait again. */
  aside?: Unsaved;
}

/** A tick in the writing made a task (D6): the page with it and without it, and, while the page
 * shows, the page view's own way of taking it out (else the store saves `after` itself). */
export interface TickToTask {
  before: string;
  after: string;
  take?: () => Promise<void>;
  /** What the tick linked to (its address): the task keeps it as its line's link. */
  thing?: string | null;
}

/** What the Now card shows: what is ringing, then the Up next reminders (the Wall W3b: a "Then"
 * thread that says "Remind me when it's next", its card woken, not dismissed). */
export type NowEntry =
  | { kind: "ring"; item: Item }
  | {
      kind: "next";
      /** The note woken, and the one it comes from (all done). */
      note: Note;
      from: Note;
      link: WallLink;
      /** When it woke. */
      at: number;
      /** Its reminder's key (`wall_seen`). */
      key: string;
    };

export type NoteSize = "compact" | "comfortable" | "large";
export const SIZE_ZOOM: Record<NoteSize, number> = { compact: 0.88, comfortable: 1, large: 1.15 };
export const SIZES: NoteSize[] = ["compact", "comfortable", "large"];

export interface TemplateLine {
  kind: Kind;
  text: string;
  /** A deadline (shown with "!"). */
  deadline?: boolean;
  steps?: string[];
}
export interface Template {
  id: number;
  name: string;
  palette: PaletteName;
  color: string;
  paper: Paper;
  /** Its notes' card colour (`Note.ground`; none when missing). */
  ground?: string;
  /** Its notes put their done tasks at the end (else where they are). */
  done_last?: boolean;
  lines: TemplateLine[];
}

/** Where a new note can be made (at home is a board's own note's alone). */
export type NewHome = Exclude<Home, { at: "home" }>;

/** What the board does for a new note at a spot of it (Board.svelte). */
export interface BoardHands {
  /** A point of the window on the board, in the board's own pixels (null: off the board). */
  point(client: { x: number; y: number }): BoardPoint | null;
  /** The notes around a spot, in its column: the one a new note would sit under, the next. */
  around(at: BoardPoint): { above: number | null; below: number | null };
  /** The new note goes there: the board's steps saved with it in (that saving), and it grows in
   * from the spot. */
  place(id: number, at: BoardPoint): Promise<void> | void;
  /** Where its notes are, for the glide to and from the Wall (read-only; null: not laid out). */
  spots?(): BoardSpots | null;
  /** Shown again (unseen yet) from under its Wall: its width and every note's height taken now,
   * and its notes put where they belong, so `spots` says where they will be. */
  settle?(): Promise<void>;
  /** It keeps an old width under a view, and owes the new one (lib/underView). */
  owes?(): boolean;
  /** Before it shows again from under its Wall: its notes far below the view stay undrawn until it
   * is calm again (lib/boardFar), so the frame it comes back in paints those near the view only. */
  farAhead?(): void;
  /** A page (or Recent) shows whole over it: in calm moments, its notes far below the view are left
   * undrawn, a few at a time, and stay so until it shows again and is calm (lib/boardFar). */
  underPage?(on: boolean): void;
  /** The notes take their places without gliding for a moment (another width, out of sight). */
  still?(): void;
  /** The Wall's hands (WallView), not a board's: a point is a world point, and `place` writes the
   * note's row on the Wall, never the board's columns. */
  wall?: boolean;
}

export interface Toast {
  id: number;
  text: Words;
  action?: { label: Words; run: () => void };
  /** A second button ("See archive"). */
  more?: { label: Words; run: () => void };
}

export interface WorkHours {
  on: boolean;
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
  from: string;
  until: string;
}
export const defaultWorkHours: WorkHours = { on: false, days: [1, 2, 3, 4, 5], from: "09:00", until: "19:00" };

export interface Shortcuts {
  toggle: string;
  dump: string;
  search: string;
}
export const defaultShortcuts: Shortcuts = { toggle: "Ctrl+Shift+Space", dump: "Ctrl+Shift+D", search: "Ctrl+F" };

/** A shortcut moved at start (Rust `stored_keys`): which, from and to what key, and why. */
export interface Moved {
  which?: "toggle" | "dump" | "search";
  from: string;
  to: string;
  why?: string;
  /** "taken": the shortcut now on its old key. */
  by?: "toggle" | "dump";
}

/** The toast's words for a shortcut moved at start: each names its shortcut, and one pushed off
 * its key by another says which one has it now (never "used inside Dobo": its key never was). */
export function shortcutMovedWords(m: Moved): string {
  const old = keysText(m.from);
  const keys = keysText(m.to);
  const yours =
    m.which === "dump" ? tr("your Quick dump shortcut") : m.which === "search" ? tr("your search shortcut") : tr("your shortcut to open or hide {app}", { app: APP_NAME });
  if (m.why === "taken") {
    const theirs = m.by === "dump" ? tr("the Quick dump shortcut") : tr("the shortcut to open or hide {app}", { app: APP_NAME });
    return tr("{old} is now {theirs}: {yours} moved to {keys}", { old, theirs, yours, keys });
  }
  if (m.why === "menu") return tr("{old} is Windows’ menu key: {yours} moved to {keys}", { old, yours, keys });
  if (m.why === "typing") return tr("{old} would fire while you type: {yours} moved to {keys}", { old, yours, keys });
  return tr("{old} is used inside {app} now: {yours} moved to {keys}", { old, yours, keys, app: APP_NAME });
}

const RING_ORDER: Record<string, number> = { check: 0, ringing: 1, early: 2 };

/** The reminder clock's own fields: never put back by an undo (the backend keeps its own). */
const RING_KEYS = new Set<keyof Item>(["ring_state", "rings", "last_ring_at", "snooze_until", "on_it_at", "check_at"]);

/** What the Calendar reads of a note (agenda.ts: its lines' note, `linePath`, `swatchOf`,
 * `noteBoard`): a change to any other field (a fold, a paper, a size, its order on the board)
 * leaves the Calendar's notes as they were (`Store.notesWritten`). */
const CALENDAR_NOTE_KEYS = ["id", "title", "space", "palette", "color", "archived", "board_id"] as const satisfies readonly (keyof Note)[];
/** What the board's lists of notes (`spaceNotes`, then `visibleNotes`, `boardNotes`, `stripNotes`)
 * hold a note for: every field but what only its card shows (folded, paper, colour, palette, done
 * last), which their readers take from `noteById`. A fold, a paper, a colour keeps the same lists:
 * nothing reading them wakes (last smoothness fix round, board M2; the store's `noteById`). */
const LIST_NOTE_KEYS = ["id", "title", "space", "sort", "archived", "archived_at", "created_at", "wide", "board_id"] as const satisfies readonly (keyof Note)[];
/** A note as the board's lists hold it: only `LIST_NOTE_KEYS`, so a card's own fields (folded,
 * paper, colour, palette, done last), which may be stale there, can't be read from it, nor the
 * note handed to a store method as it is (both refused by the type check): read `noteById`.
 * (Breakage fix round, store L3: the rule kept by the compiler, not by convention.) */
export type ListNote = Readonly<Pick<Note, (typeof LIST_NOTE_KEYS)[number]>>;

/** The same things in the same order, each the same object or the same in these fields. */
function sameIn<T extends object>(a: readonly T[], b: readonly T[], keys: readonly (keyof T)[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i] || keys.every((k) => x[k] === b[i][k]));
}
/** The same note, a field missing the same as an empty one (null: the backend says each one;
 * the preview's sample leaves some out). One there but undefined isn't null. */
function sameNote(a: Note | undefined, b: Note): boolean {
  if (!a) return false;
  const of = (n: Note, k: keyof Note) => (k in n ? n[k] : null);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Note>) if (!sameValue(of(a, k), of(b, k))) return false;
  return true;
}
function sameSet<V>(a: ReadonlySet<V>, b: ReadonlySet<V>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}
/** How a thing was before it was put away (things.rs `Was`, JSON in its `away_with`; one that can't
 * be read, an earlier build's say: as if from its board). `archived`: deleted from the Archive;
 * `with`: the address of the board it left with; `note`: of a board made a note again, that note's;
 * `away`: the mark it had before ("archive": deleted from there with its board, or as one). */
interface AwayWith {
  archived?: boolean;
  /** The archive time the note was given as it went (left out, an earlier build's: the mark's own). */
  archived_at?: number | null;
  with?: string;
  note?: string;
  away?: string;
}
function awayWith(with_: string | null): AwayWith {
  if (!with_) return {};
  try {
    const w = JSON.parse(with_) as AwayWith | null;
    return w && typeof w === "object" ? w : {};
  } catch {
    return {};
  }
}

function sameMap<K, V>(a: ReadonlyMap<K, V>, b: ReadonlyMap<K, V>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v || !b.has(k)) return false;
  return true;
}

/** A plain copy of a line or a note, its own objects too (a repeat's rule, a link's preview):
 * never the board's object nor one a component watches (read through), as `$state.snapshot`
 * gives, without its structured clone of every single field (~90 µs a line at a slow CPU; Move
 * all copied two per line: calendar M2, last smoothness round). */
export function plain<T>(v: T): T {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => plain(x)) as T;
  if (Object.getPrototypeOf(v) !== Object.prototype) return $state.snapshot(v) as T;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v)) out[k] = plain((v as Record<string, unknown>)[k]);
  return out as T;
}

/** The list of nothing: one for all (a new empty list each time would look like a change). */
export const NO_ITEMS: Item[] = [];
export const NO_PICTURES: Picture[] = [];

/** Each list of `next` that holds the same things, in the same order, as its list in `prev` is
 * that old list again: what shows a list that didn't change (a note's lines) isn't redone. */
function keepSame<K, V>(prev: Map<K, V[]> | null, next: Map<K, V[]>): Map<K, V[]> {
  if (!prev) return next;
  for (const [k, list] of next) {
    const was = prev.get(k);
    if (was && was.length === list.length && was.every((v, i) => v === list[i])) next.set(k, was);
  }
  return next;
}

/** A page the door wouldn't take back (an Undo or Redo of writing), said in the toast's
 * "That change couldn't be saved: …". */
function refusedWords(why: "stale" | "newer" | "too-big" | "gone"): string {
  if (why === "newer") return tr("a newer Dobo wrote this page");
  if (why === "too-big") return tr("the page is too big");
  if (why === "gone") return tr("its note is gone");
  return tr("the page changed elsewhere");
}

/** A list read again: each row that is the same as before (by its key) is the old object, and when
 * all of them are, in the same order, it is the old list (nothing drawn again for it). */
function keepBy<T, K>(was: T[], next: T[], key: (r: T) => K): T[] {
  const old = new Map(was.map((r) => [key(r), r]));
  let same = was.length === next.length;
  const out = next.map((r, i) => {
    const o = old.get(key(r));
    const keep = o !== undefined && sameValue(o, r) ? o : r;
    if (keep !== was[i]) same = false;
    return keep;
  });
  return same ? was : out;
}
const keepRows = <T extends { id: number }>(was: T[], next: T[]): T[] => keepBy(was, next, (r) => r.id);

/** A list with some rows changed (each where it was), some new (at the end) and some gone; the same
 * list when nothing of it changed. */
function withRows<T, K>(was: T[], changed: readonly T[], key: (r: T) => K, gone?: ReadonlySet<K>): T[] {
  if (!changed.length && !gone?.size) return was;
  const next = new Map(changed.map((r) => [key(r), r]));
  const out: T[] = [];
  let same = true;
  for (const r of was) {
    const k = key(r);
    const n = next.get(k);
    next.delete(k);
    if (gone?.has(k)) same = false;
    else if (n === undefined || sameValue(r, n)) out.push(r);
    else {
      same = false;
      out.push(n);
    }
  }
  for (const [k, n] of next)
    if (!gone?.has(k)) {
      same = false;
      out.push(n);
    }
  return same ? was : out;
}

/** An Undo or Redo the vault refused: its own words, said as they are (`undoFailed`). */
class VaultRefused extends Error {
  constructor(readonly refusal: VaultRefusal) {
    super(refusal.why);
  }
}

/** What a change of the vault tells whoever draws its lists (`onVaultNews`): things whose typed
 * details changed, results worked out again, and, with `all`, that everything was. */
export interface VaultHeard extends VaultNews {
  rows: ListRow[];
}

/** Unticking a repeating task's ticked copy (`prev`) came back as the open line it already was
 * (the board kept that copy from before it opened again): a real untick goes back to the time
 * ticked, with its count as it was; this one is still at its time, with its count. */
export function staleUntick(prev: Item, saved: Item): boolean {
  return prev.done_at != null && !!prev.repeat?.ticked && saved.done_at == null && !saved.repeat?.ticked && saved.due_at === prev.due_at && saved.repeat?.done === prev.repeat.done;
}

/** No wall has anything to do. */
const NOTHING_MOVED: Also = { run: () => Promise.resolve(), back: () => Promise.resolve() };

/** Several steps as one: the last done first on the way back, the first on the way again. One refused
 * part-way keeps the step (`KeptStep`), and the next try does only what isn't done yet. */
function joined(label: HistoryStep["label"], steps: readonly HistoryStep[]): HistoryStep {
  const on = steps.map(() => true);
  const go = async (to: boolean) => {
    let some = false;
    for (const i of to ? [...on.keys()] : [...on.keys()].reverse()) {
      if (on[i] === to) continue;
      try {
        await (to ? steps[i].redo() : steps[i].undo());
      } catch (e) {
        throw e instanceof KeptStep ? new KeptStep(e.reason, some || e.some) : new KeptStep(e, some);
      }
      on[i] = to;
      some = true;
    }
  };
  return { label, undo: () => go(false), redo: () => go(true) };
}

/** A board put away (the Archive, the Trash), with what left with it. */
export interface AwayBoard {
  place: Place;
  address: string;
  how: "archive" | "trash";
  /** When it was put away: on the Trash's clock for the Trash, the PC's for the Archive. */
  at: number;
  /** Its own note (undefined: it never had one, or it is a note again: `unmade`). */
  note: Note | undefined;
  /** The notes that left with it ("With its 5 notes"). */
  notes: Note[];
  /** The side of a board made a note again: its wall's own words, pictures and threads. */
  unmade: boolean;
  /** Put back, it goes back to the Archive, where it was deleted from. */
  filed: boolean;
}

/** How a change of the vault shows. */
export interface VaultMoves {
  /** Notes that go out of reach: a page of theirs that is open is saved and closed before the change
   * is asked, and before its Redo. (Their cards fade by themselves.) */
  leaves?: readonly number[];
  /** The same for its Undo: notes it takes away again. */
  comes?: readonly number[];
  /** Cards already gone from the board (dropped on the tree, on the path): not faded again. */
  left?: readonly number[];
  /** Where the views that showed a board it takes away go (left out: the folder it was in). */
  to?: number | null;
}
/** A change of the vault, however many questions it is made of: the notes and boards it has named so
 * far, and its end. */
interface WholeChange {
  notes: Set<number>;
  places: Set<number>;
  over: Promise<void>;
  /** Its next question about to be asked (what is on its way is waited for first): settled once it is,
   * or once nothing more is asked. */
  soon: Promise<void> | null;
  asked: () => void;
}
/** The views a change took off a place that went: the place, and where they went. */
type ViewsLeft = Map<SpaceView, { was: number; now: number | null }>;

/** A reminder's banner (SpaceBanner.svelte): the reminder's space and what `ringPlan` decided. */
export type RingBanner = Extract<RingPlan, { kind: "show" | "offer" }> & {
  /** Its note is on no board (it waits in the Inbox, or is a board's own): its page is what is
   * offered, nothing moved. */
  page?: number;
  space: Space;
  /** Its note's board as it rang (null: its main board; undefined: it shows on every board), for
   * "Show it" pressed later. */
  board?: number | null;
  /** The places Forward went to in that view before (its Back gives them again). */
  ahead?: (number | null)[];
};

/** How long a note takes to fade off the board (Board.svelte's noteLeaves). */
const LEAVE_MS = 240;

/** A line's save under way (`Store.startWrite`): the line to save, as the board had it before
 * (`prev`), its steps for an Undo that puts it back to waiting, and the history it showed at once.
 * `memory`: the tour's sample, never saved. */
interface Write {
  memory: boolean;
  next: Item;
  prev: Item | undefined;
  steps: Item[] | null;
  shown: number | null;
  unshown: Done[];
  undoable: boolean;
}

/** How a saved line's change is taken back and done again (`Store.endWrite`). `plan`: what an
 * undo or redo of it writes, without writing it (`putItems` writes them all at once): the line,
 * null when there is nothing to do, or a way of its own (a waiting repeat put back, `backToWaiting`). */
interface Back {
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  plan: (dir: "undo" | "redo") => Revert | null | (() => Promise<void>);
}
/** A line an Undo or Redo writes, and whether its repeat keeps the time of day it is given
 * (`keepTime`: never one the backend would set from the line's time). `ring`: its reminder's
 * state given back (an Undo of a new time: `RingBack`). */
interface Revert {
  line: Item;
  keep: boolean;
  ring?: RingBack;
}

/** The fields whose change starts a line's reminder again (db.rs `update_item_with`'s `restart`,
 * its done time aside): an Undo of such a change gives the reminder's state back (`RingBack`). */
const RESTART_KEYS = new Set<keyof Item>(["due_at", "alarm", "rhythm", "kind"]);

/** A line's reminder fields alone (`RingBack`). */
function ringFields(x: Item): RingFields {
  return { ring_state: x.ring_state ?? "", rings: x.rings ?? 0, last_ring_at: x.last_ring_at ?? null, snooze_until: x.snooze_until ?? null, on_it_at: x.on_it_at ?? null, check_at: x.check_at ?? null };
}

/** Whether a line has the same time, reminder, rhythm, kind and done time as another copy of it:
 * nothing that starts its reminder again changed between them. */
function sameStart(a: Item, b: Item): boolean {
  return a.due_at === b.due_at && a.done_at === b.done_at && a.alarm === b.alarm && a.kind === b.kind && sameValue(a.rhythm ?? null, b.rhythm ?? null);
}
interface Written {
  saved: Item;
  back: Back | null;
}

/** How long a Calendar layout switch's motion lasts (CalendarView's fade: 60 ms late, 240 ms long):
 * its setting is written after it (`setCalendarLayout`). */
const LAYOUT_SAVE_MS = 320;

/** Whether a line was done or undone (its tick, a repeat's count): an occurrence moved on its own
 * (`keepTime`) is left as it is by its Undo and Redo once this changed. */
const doneState = (x: Item) => [x.done_at ?? "", x.repeat?.ticked?.due ?? "", x.repeat?.ticked?.done ?? "", x.repeat?.done || 0].join("|");
/** Whether a repeating task was done or undone since (its count; a line that isn't a repeat, its
 * tick): any other change to its time or rule is left as it is by its Undo and Redo once this
 * changed. A ticked one opening again on its own day doesn't change it. */
const doneCount = (x: Item) => (x.repeat ? `r${x.repeat.done || 0}` : `t${x.done_at ?? ""}`);

/** An Undo or Redo that puts back a repeat's rule writes it exactly: its own time of day as it
 * was, never one the backend sets from the line's time (an occurrence moved on its own, its time
 * not the rule's, changed again: its Undo would re-time the whole series, db.rs
 * `repeat_with_time`). A rule with no real time of day of its own (an old one) as before. */
const exactRule = (keys: readonly (keyof Item)[], line: Item) => keys.includes("repeat") && validAt(line.repeat?.at);

/** A repeat's occurrence whose time of day isn't its rule's own: one moved on its own (Today,
 * Tomorrow, Pick a day…). Moved again, it moves on its own again (`reschedule`). */
function offItsTime(it: Item): boolean {
  const own = parseAt(it.repeat?.at);
  if (own == null || it.due_at == null) return false;
  const d = new Date(it.due_at);
  return d.getHours() * 60 + d.getMinutes() !== own;
}

/** How long a toast stays once the pointer or the keyboard leaves it (at the least). */
export const TOAST_AFTER_HOLD = 2000;

class Store {
  /** Whose word is the last on each field of each row, as changes are made inside one another: every
   * list below goes through it as it is set, every question to the notes file as it is asked. */
  private turns = new Turns(
    (table, key) => {
      if (table === "settings") return $state.snapshot(this.settings[key]);
      return (table === "notes" ? this.#notes : this.#items).find((x) => x.id === key);
    },
    // (Held as a backup was put back: never sent into the notes put back. Said, as a save refused.)
    () => {
      const e = new Error(tr("A backup was just put back: nothing was changed."));
      this.saveFailed(e);
      return e;
    },
  );
  // The notes, lines and pictures are plain objects, never changed in place: a change is always
  // a new object in a new list (replaceItem, upsertItem…). The board reads them as they are,
  // without a watched copy of every field of every line.
  // (Each write also gives anew what reads only some of their fields, and each note's own cell,
  // only where those changed: `notesWritten`. A fold, a colour, a paper or a size woke every
  // reader of the notes before: the Calendar under the board redid all its lines' places for
  // it. Last smoothness round, store.)
  #notes = $state.raw<Note[]>([]);
  get notes(): Note[] {
    return this.#notes;
  }
  set notes(next: Note[]) {
    const prev = this.#notes;
    next = this.turns.write("notes", prev, next);
    this.#notes = next;
    if (next !== prev) untrack(() => this.notesWritten(next));
  }
  // (The lines: written only as a whole new list, like the notes; each write also gives each
  // note's lines and each line's steps anew, only the lists it changed: `groupLines`.)
  #items = $state.raw<Item[]>([]);
  get items(): Item[] {
    return this.#items;
  }
  set items(next: Item[]) {
    const prev = this.#items;
    next = this.turns.write("items", prev, next);
    this.#items = next;
    if (next !== prev) untrack(() => this.groupLines(prev, next));
  }
  #pictures = $state.raw<Picture[]>([]);
  get pictures(): Picture[] {
    return this.#pictures;
  }
  set pictures(next: Picture[]) {
    this.#pictures = this.turns.write("pictures", untrack(() => this.#pictures), next);
  }
  /** Repeating tasks' history: each time one was done (the History card, the look back). */
  #doneLog = $state.raw<Done[]>([]);
  get doneLog(): Done[] {
    return this.#doneLog;
  }
  set doneLog(next: Done[]) {
    this.#doneLog = this.turns.write("doneLog", untrack(() => this.#doneLog), next);
  }
  /** Boards and folders (places.ts), never changed in place either. */
  #places = $state.raw<Place[]>([]);
  get places(): Place[] {
    return this.#places;
  }
  set places(next: Place[]) {
    this.#places = this.turns.write("places", untrack(() => this.#places), next);
  }
  /** The pages written in (pages.rs): their first words and how much they hold, never their
   * writing (a page asks for it as it opens: `readPage`). Never changed in place. */
  #pages = $state.raw<PageInfo[]>([]);
  get pages(): PageInfo[] {
    return this.#pages;
  }
  set pages(next: PageInfo[]) {
    this.#pages = this.turns.write("pages", untrack(() => this.#pages), next);
    this.#pageByNote.replace(this.#pages);
  }
  /** One cell per note's page: a page saved wakes only what reads THAT page. (A Map made anew at each
   * save woke every reader of every page: a sort in a list of 1,000 books, saved with its page, went
   * over all the lines and all the board's cards again, 100 to 220 ms at a slow CPU. P3.) */
  readonly #pageByNote = new KeyedCells<PageInfo>((p) => p.note);
  /** A note's page, when one was written in (its lines mark, its first words, Undo's choices). */
  pageOf(note: number | Pick<Note, "id">): PageInfo | undefined {
    return this.#pageByNote.get(typeof note === "number" ? note : note.id);
  }
  /** Whether a first page exists, anywhere: until then nothing of the vault shows but "Open as a
   * page". Wakes its readers once, as it turns. */
  readonly begun = $derived(this.pages.length > 0);

  // ---- The vault (vault.rs, links.rs, kinds.rs): what it keeps beside the notes ----
  // Read with the notes, changed only by `tookIn` and the few beside it; never changed in place.

  /** The rows of notes and boards that have more to say: an address, the board a note is, waiting in
   * the Inbox, put away. */
  #things = $state.raw<Thing[]>([]);
  get things(): Thing[] {
    return this.#things;
  }
  set things(next: Thing[]) {
    const prev = this.#things;
    next = this.turns.write("things", prev, next);
    this.#things = next;
    if (next !== prev) untrack(() => this.thingsWritten(next));
  }
  /** The kinds ("Book") and their details, those taken out of Dobo too (`gone_at`). */
  #kinds = $state.raw<ThingKind[]>([]);
  get kinds(): ThingKind[] {
    return this.#kinds;
  }
  set kinds(next: ThingKind[]) {
    this.#kinds = this.turns.write("kinds", untrack(() => this.#kinds), next);
  }
  #fields = $state.raw<ThingField[]>([]);
  get fields(): ThingField[] {
    return this.#fields;
  }
  set fields(next: ThingField[]) {
    this.#fields = this.turns.write("fields", untrack(() => this.#fields), next);
  }
  /** Pins and when things were opened, by address. */
  #marks = $state.raw<ThingMark[]>([]);
  get marks(): ThingMark[] {
    return this.#marks;
  }
  set marks(next: ThingMark[]) {
    this.#marks = this.turns.write("marks", untrack(() => this.#marks), next);
  }
  /** Lines' links, one a line at most. */
  #lineLinks = $state.raw<LineLink[]>([]);
  get lineLinks(): LineLink[] {
    return this.#lineLinks;
  }
  set lineLinks(next: LineLink[]) {
    this.#lineLinks = this.turns.write("lineLinks", untrack(() => this.#lineLinks), next);
  }

  #thingByAddress = $derived(new Map(this.#things.map((t) => [t.address, t] as const)));
  #thingByNote = $derived(new Map(this.#things.flatMap((t) => (t.note_id == null ? [] : [[t.note_id, t] as const]))));
  #thingByPlace = $derived(new Map(this.#things.flatMap((t) => (t.place_id == null ? [] : [[t.place_id, t] as const]))));
  #kindById = $derived(new Map(this.kinds.map((k) => [k.id, k] as const)));
  #markAt = $derived(new Map(this.marks.map((m) => [m.address, m] as const)));
  #linkByLine = $derived(new Map(this.lineLinks.map((l) => [l.item_id, l] as const)));
  /** The thing at an address (undefined: none known). */
  thingAt(address: string): Thing | undefined {
    return this.#thingByAddress.get(address);
  }
  /** A note's row (undefined: it has none yet, a plain note nothing links to). */
  thingOfNote(note: number): Thing | undefined {
    return this.#thingByNote.get(note);
  }
  /** A board's row; its `note_id` is its own note (null: none made yet). */
  thingOfPlace(place: number): Thing | undefined {
    return this.#thingByPlace.get(place);
  }
  /** The row of what a Ref names, when it has one. */
  thingOf(of: Ref): Thing | undefined {
    return "address" in of ? this.thingAt(of.address) : "note" in of ? this.thingOfNote(of.note) : this.thingOfPlace(of.place);
  }
  /** A board's page: its own note's. */
  pageOfBoard(place: number): PageInfo | undefined {
    const note = this.thingOfPlace(place)?.note_id;
    return note == null ? undefined : this.pageOf(note);
  }
  /** A kind by its id, one taken out too. */
  kindById(id: string): ThingKind | undefined {
    return this.#kindById.get(id);
  }
  /** What a note is (undefined: nothing said, or a kind taken out). */
  kindOf(note: number | Pick<Note, "id">): ThingKind | undefined {
    const k = this.pageOf(note)?.kind;
    const kind = k == null ? undefined : this.kindById(k);
    return kind?.gone_at == null ? kind : undefined;
  }
  markOf(address: string): ThingMark | undefined {
    return this.#markAt.get(address);
  }
  linkOfLine(item: number): LineLink | undefined {
    return this.#linkByLine.get(item);
  }

  // (Both given anew only when they change: a page saved or an address made wakes none of who asks
  // where notes are.)
  #ownBoards = $state.raw<ReadonlyMap<number, number>>(new Map());
  #waits = $state.raw<ReadonlySet<number>>(new Set());
  private ownAndWaits(next: readonly Thing[]): { own: ReadonlyMap<number, number>; waits: ReadonlySet<number> } {
    const own = new Map<number, number>();
    const waits = new Set<number>();
    for (const t of next) {
      if (t.note_id == null) continue;
      if (t.place_id != null) own.set(t.note_id, t.place_id);
      else if (t.waiting) waits.add(t.note_id);
    }
    return { own, waits };
  }
  private thingsWritten(next: readonly Thing[]) {
    const { own, waits } = this.ownAndWaits(next);
    if (!sameMap(this.#ownBoards, own)) this.#ownBoards = own;
    if (!sameSet(this.#waits, waits)) this.#waits = waits;
  }
  /** Told of a board or folder just deleted (look.svelte.ts keeps its look's pictures); what it
   * did, for the Undo. */
  placeGone: ((p: Place) => Promise<unknown>) | null = null;
  /** The Undo of that: what it kept is let go of again (look.svelte.ts `unkeepPictures`). */
  placeRestored: ((kept: unknown) => Promise<void>) | null = null;
  /** Where each view is: the board or folder open in it (null: its main board; in All, both
   * main boards, as before boards). Kept while Dobo runs (hiding the panel keeps it), never
   * saved: a fresh start opens on the main board. */
  here = $state.raw<Record<SpaceView, number | null>>({ all: null, work: null, personal: null });
  settings = $state<Record<string, unknown>>({});
  view = $state<SpaceView>("all");
  win = $state<WindowInfo>({ mode: "docked", chosen: "docked", docked_possible: true, side: "right", float_on_top: false, width: 720, most: 1400 });
  loaded = $state(false);
  error = $state<string | null>(null);
  pinned = $state(false);
  now = $state(new Date());
  /** "Switched to Work for this reminder · Back to Personal", "Opened Website for this reminder ·
   * Back to Acme", or, while words are being typed on the board, "A reminder on Website · Show it"
   * (placeNav.ts `ringPlan`). */
  banner = $state<RingBanner | null>(null);
  /** The places just backed out of in each view, for Forward (placeNav.ts). In memory only. */
  placeAhead = $state.raw<Record<SpaceView, (number | null)[]>>({ all: [], work: [], personal: [] });
  /** The tree is pushing the board aside (or letting it back): by how much the board's width is
   * changing (screen pixels; 0: it isn't). The board lays its notes out at once at the width it
   * is going to (Board.svelte). */
  boardHold = $state(0);
  /** Words are being typed in a note or a line on the board, or in the entry line (a reminder
   * then opens nothing: placeNav.ts `typingAt`). */
  typingOnBoard: () => boolean = () => typeof document !== "undefined" && typingAt(document.activeElement as HTMLInputElement | null);
  /** A note, or a board or folder of the tree, is being carried: nothing changes the place shown
   * under it (a reminder only offers, Back and Undo wait), or it would land where it can't be
   * seen. */
  carrying = $state(false);
  /** A note that just got jumped to (it glows for a moment); `line`: the line of it to bring into
   * sight with it (the Calendar's "Show on its board"; app audit time M4, fixer C); `stay`: it
   * glows where it is, nothing moved to it (a note made on a Wall, in view already: W1b fix round,
   * audit M5). */
  glow = $state<{ id: number; at: number; line?: number | null; stay?: boolean } | null>(null);
  /** Keyboard focus on the board: a note, and maybe one of its lines. */
  focus = $state<{ note: number; item: number | null } | null>(null);
  /** The short message at the bottom ("Deleted · Undo", "Undone · Redo"). */
  toast = $state<Toast | null>(null);
  /** The time ruler: open while a task is carried, or by "Set a time". */
  ruler = $state<{ item: Item; mode: "drag" | "click" | "demo"; at?: number | null } | null>(null);
  /** The Now card's "Later…" choices are open for this item. */
  laterFor = $state<number | null>(null);
  /** The narrow strip of titles at the screen edge is showing (not the whole panel). */
  peek = $state(false);
  /** The evening look back, opened from the menu (any time). */
  lookbackOpen = $state(false);
  /** The day it was opened for (its notification, clicked the next day: that day's), else null. */
  lookbackFor = $state<number | null>(null);
  templatesOpen = $state(false);
  /** The Archive page, and where it was opened from (Back goes there). */
  archiveOpen = $state<"board" | "settings" | null>(null);
  /** Its tab showing: the Archive or the Trash (its other half). */
  archiveTab = $state<"archive" | "trash">("archive");
  /** A tab asked for while the page is open ("See the Trash" in a toast there): the page moves to
   * it as a click on the tab does (Archive.svelte). `n` tells one ask from the next. */
  archiveAsk = $state<{ tab: "archive" | "trash"; n: number } | null>(null);
  /** A note the page shows once open (a Search result put away: "Enter shows it in the Archive"):
   * scrolled to, glowing once, the keyboard on it (Archive.svelte). `n` tells one ask from the
   * next. */
  archiveSpot = $state<{ id: number; n: number } | null>(null);
  /** The Trash's time (things.rs `Clock`: the days in the Trash are counted on it), as last read:
   * at each read of the notes, each trip to the Trash, and when the Archive opens. */
  trashClock = $state(0);
  /** A full view covers the board (Settings, the Archive, Search, Tidy…; App.svelte keeps it). */
  over = $state(false);
  /** Notes put back from the archive while a view covers the board: their cards settle in once
   * the board shows again (Board.svelte). */
  arriving = $state<number[]>([]);
  /** How long they wait before settling in (ms; 0: the usual): a note an Undo brings back waits
   * for the others to make its room first. */
  arriveAfter = 0;
  /** The board has measured every note once (Board.svelte): it is laid out as it will show. */
  boardSettled = false;
  private settledWaiters: (() => void)[] = [];
  /** Resolves once the board has measured every note (at once when it has). */
  whenBoardSettled(): Promise<void> {
    return this.boardSettled ? Promise.resolve() : new Promise((r) => this.settledWaiters.push(r));
  }
  markBoardSettled() {
    if (this.boardSettled) return;
    this.boardSettled = true;
    for (const r of this.settledWaiters.splice(0)) r();
  }
  /** The board plays a note's way out (archived, deleted) before it goes; set by Board.svelte. */
  noteLeaves: ((ids: number[]) => Promise<void>) | null = null;
  /** A line lifts off its note as a slip, waits `after` ms there (the note fading away), then
   * glides back to wherever the line is by then (an undo of a note made from it); App.svelte. */
  lineLifts: ((itemId: number, after: number) => void) | null = null;
  /** The board's hands for a new note at a spot (Board.svelte): what is around a spot, and the
   * new note put there (the board's steps saved with it in). */
  board: BoardHands | null = null;
  /** A note just made from the board's right-click menu: its title waits to be typed. */
  fresh = $state<number | null>(null);
  /** Blank lines waiting in notes made from a template (the built-ins'), by note: shown while
   * Dobo runs, never saved (NoteCard). */
  blanks = $state.raw<Record<number, BlankIds>>({});
  /** "New note from a template…" from the board's right-click menu: where its note goes. */
  templateAt: BoardPoint | null = null;
  history = new History();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  #api!: Backend;
  private get api(): Backend {
    return this.#api;
  }
  private set api(b: Backend) {
    this.#api = this.turns.door(b);
  }

  get day(): DaySettings {
    return { ...defaultDay, ...((this.settings.day as Partial<DaySettings>) ?? {}) };
  }

  get size(): NoteSize {
    const s = this.settings.note_size;
    return s === "compact" || s === "large" ? s : "comfortable";
  }

  get zoom(): number {
    return SIZE_ZOOM[this.size];
  }

  /** Dates written inside notes: "ask" (a chip offers the reminder), "auto" (when certain), "off". */
  get smartDates(): "ask" | "auto" | "off" {
    const s = this.settings.smart_dates;
    return s === "auto" || s === "off" ? s : "ask";
  }

  get templates(): Template[] {
    return Array.isArray(this.settings.templates) ? (this.settings.templates as Template[]) : [];
  }

  /** The day whose look back shows now (or today, when opened from the menu: the evening's
   * until it is closed, then today's so far; in the night part of work hours that cross
   * midnight, "today" is the day that night began, so what was ticked since it began is in it). */
  get lookback(): Date | null {
    return this.#lookback;
  }
  // (The same Date while its day is the same (all that reads it reads its calendar day): what
  // reads it (the board's measure kept for it, the look back itself) wakes only when the day
  // changes, never at each clock tick or setting written. App audit speed M5, fixer F.)
  #lookbackWas: Date | null = null;
  #lookback = $derived.by((): Date | null => {
    const d = this.#lookbackNow();
    const was = this.#lookbackWas;
    return (this.#lookbackWas = d && was && dayKey(d) === dayKey(was) ? was : d);
  });
  #lookbackNow(): Date | null {
    const d = lookbackDay(this.now.getTime(), this.day, this.workHours);
    const closed = !!d && this.settings.lookback_dismissed === dayKey(d);
    if (this.lookbackOpen) return this.lookbackFor != null ? new Date(this.lookbackFor) : d && !closed ? d : spanDay(this.now.getTime(), this.workHours);
    return d && !closed ? d : null;
  }

  /** Copies from a menu (Copy text, Copy as text, Copy, Copy link), and says it did, briefly
   * ("Copied" never takes the place of a message with a button, an Undo), or that it couldn't. */
  async copy(what: string) {
    if (!(await copyText(what))) this.showToast(() => tr("Couldn’t copy"), undefined, 3200);
    else if (!this.toast?.action && !this.toast?.more) this.showToast(() => tr("Copied (text)"), undefined, 1800);
  }

  showToast(text: Words, action?: Toast["action"], ms = 5200, more?: Toast["more"]) {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { id: Date.now(), text, action, more };
    this.toastEnds = performance.now() + ms;
    this.toastTimer = setTimeout(() => (this.toast = null), ms);
  }

  // App audit fix D: a toast never goes from under the pointer or the keyboard (a slow reach for
  // Undo or Show): it waits while held (Toast.svelte), then goes after what it had left, at
  // least TOAST_AFTER_HOLD.
  private toastEnds = 0;
  holdToast() {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = null;
  }
  releaseToast() {
    const id = this.toast?.id;
    if (id == null || this.toastTimer) return;
    const ms = Math.max(TOAST_AFTER_HOLD, this.toastEnds - performance.now());
    this.toastTimer = setTimeout(() => {
      if (this.toast?.id === id) this.toast = null;
    }, ms);
  }

  /** A shortcut set long ago on a key Dobo now uses inside (Ctrl+Shift+S, Ctrl+Shift+P, Ctrl+,),
   * one that would fire while typing (Shift+A), or Windows' menu key (Shift+F10), went back to its
   * default at start (Rust; search to a key no global shortcut uses), and one pushed off its key by
   * another that moved onto it ("taken", `by` that one): said once, then forgotten. Each line
   * names its shortcut, as several may have moved (extra audit L3). */
  private sayMovedShortcuts() {
    const moved = this.settings.shortcut_moved as Moved[] | null | undefined;
    if (!Array.isArray(moved) || !moved.length) return;
    this.showToast(() => moved.map(shortcutMovedWords).join(" · "), undefined, 10_000);
    void this.setSetting("shortcut_moved", null);
  }

  /** Global shortcuts another app holds (Rust, at start or after a restore): said once, with
   * where to choose another. */
  sayTakenShortcuts(list: unknown) {
    if (!Array.isArray(list) || !list.length) return;
    const keys = (list as { keys: string }[]).map((x) => keysText(String(x.keys)));
    this.showToast(() => keys.map((k) => tr("{keys} is taken by another app, so it does nothing now. Choose another in Settings › Keyboard", { keys: k })).join(" · "), undefined, 12_000);
  }

  /** Changes under way between their writes, when nothing of theirs is being saved: notes still
   * playing their way off the board (`leaveBoard`), a delete still reading what goes
   * (`deleteNotes`), the Inbox read again (`inboxId`). */
  private underway = new Set<Promise<unknown>>();

  /** `go`, counted as a change under way until it ends (`underway`, `settleWrites`). The Wall's
   * picture imports too (wall.svelte.ts `addPictures`, through `WallHost.track`). */
  async track<T>(go: Promise<T>): Promise<T> {
    this.underway.add(go);
    try {
      return await go;
    } finally {
      this.underway.delete(go);
    }
  }

  /** Waits for the changes still on their way (sent and not answered, or under way between their
   * writes: a note still leaving the board, a delete still reading what goes) and for their steps
   * to be recorded: an Undo pressed right after a tick or a delete takes back that change, never
   * the step before it, and the change never lands on what that Undo left. A few seconds at most
   * (a save that hangs never holds Undo for good). Nothing on its way: at once. App audit data M1,
   * fix audit data L1. */
  // (A little longer than what turns.ts holds waits, so that once it is sent it is answered too.)
  private async settleWrites(limit = LIMIT + 500) {
    const until = Date.now() + limit;
    for (;;) {
      const on = [...writesInFlight(), ...this.turns.going(), ...this.underway];
      const left = until - Date.now();
      if (!on.length || left <= 0) return;
      await Promise.race([Promise.allSettled(on), new Promise((r) => setTimeout(r, left))]);
      // (What each answer does next, its step recorded, runs before this goes on.)
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  /** Before Dobo quits, hides, backs up or restores (Rust's "flush-writing", which waits 600 ms at
   * most): what is on its way is waited for a while, then what is still held is sent at once, so that
   * Rust has it before it goes on (it does what it was sent first). */
  async sendHeld(): Promise<void> {
    await this.settleWrites(400);
    this.turns.hurry();
    await this.settleWrites(120);
  }

  /** Changes shown and not written yet, each written by its `flush` before an Undo or a Redo
   * looks at the history: the Wall's nudges waiting for the arrows to rest (W1b fix round, audit
   * M3: an Undo pressed at once took back the step before them, and the nudge written after it
   * wiped Redo). */
  private unwritten = new Set<() => Promise<unknown>>();
  /** `flush` is run before every Undo and Redo until the function returned is called. */
  holdForUndo(flush: () => Promise<unknown>): () => void {
    this.unwritten.add(flush);
    return () => void this.unwritten.delete(flush);
  }
  private async writeUnwritten() {
    for (const flush of [...this.unwritten]) await flush().catch(() => {});
  }

  async undo() {
    // (Not in the middle of a carry: an Undo may open another place under it.)
    if (this.carrying) return;
    await this.writeUnwritten();
    await this.settleWrites();
    if (this.carrying) return;
    // (A change that can't be saved is said: `saveFailed`, once.)
    this.#undoSays = null;
    const label = await this.history.undo().catch((e) => void this.undoFailed(e, false));
    // (Its own words when it said them: a new note's Undo that put it in the Trash.)
    const says = this.#undoSays as { words: () => string; more?: Toast["more"] } | null;
    this.#undoSays = null;
    if (label === undefined) return;
    if (says) this.showToast(says.words, { label: () => tr("Redo"), run: () => void this.redo() }, 6500, says.more);
    else if (label) this.showToast(() => backWords(label, 0), { label: () => tr("Redo"), run: () => void this.redo() });
    else this.showToast(() => tr("Nothing to undo"));
  }

  async redo() {
    if (this.carrying) return;
    await this.writeUnwritten();
    await this.settleWrites();
    if (this.carrying) return;
    const label = await this.history.redo().catch((e) => void this.undoFailed(e, true));
    if (label === undefined) return;
    if (label) this.showToast(() => backWords(label, 1), { label: () => tr("Undo"), run: () => void this.undo() });
    else this.showToast(() => tr("Nothing to redo"));
  }

  /** An Undo (or Redo) that couldn't be saved. Done only in part (`KeptStep`, some of its lines):
   * said so, with the way back the step kept (Redo after an Undo, Undo after a Redo), never only
   * "couldn't be saved" as if nothing had happened; the board as saved, once. */
  private undoFailed(e: unknown, redo: boolean) {
    if (!(e instanceof KeptStep)) return this.saveFailed(e);
    if (e.reason instanceof VaultRefused) return this.sayRefusal(e.reason.refusal);
    if (!e.some) return this.saveFailed(e.reason);
    const error = String(e.reason);
    if (e.behind)
      // (A change made meanwhile came after it: the step is under that change in Undo, history.ts
      // `keep`. Fix audit data L2.)
      this.showToast(
        () =>
          redo
            ? tr("Only partly redone. Undo twice to take it all back ({error})", { error })
            : tr("Only partly undone. Undo twice for the rest ({error})", { error }),
        { label: () => tr("Undo"), run: () => void this.undo() },
        10_000,
      );
    else
      this.showToast(
        () => (redo ? tr("Only partly redone. You can still undo all of it ({error})", { error }) : tr("Only partly undone. You can still redo all of it ({error})", { error })),
        { label: () => tr(redo ? "Undo" : "Redo"), run: () => void (redo ? this.undo() : this.redo()) },
        10_000,
      );
    // (Each refusal was already said and the board read again, backend.ts `guardWrites`; this
    // takes that message's place.)
    if (Date.now() - this.resynced < 2000) return;
    this.resynced = Date.now();
    void this.reload().catch(() => {});
  }

  /** A change whose step is known once it is saved (`record`), in the list where it was asked: two of
   * them one after the other are taken back the last one first, however their answers come. `later`:
   * it is asked only once `asked` is called (its card leaves first, what is written is saved); made
   * of several, with the last of them (what was done between two is taken back after it). */
  private async stepPlace<T>(run: (record: (step: HistoryStep) => void, asked: () => void) => Promise<T>, later = false): Promise<T> {
    let place = later ? null : this.history.reserve();
    let over = false;
    const asked = () => {
      // (Done again by Redo, which keeps the step's own place.)
      if (over) return;
      const was = place;
      place = this.history.reserve();
      if (was) this.history.leave(was);
    };
    try {
      return await run((step) => this.history.record(step, (place ??= this.history.reserve())), asked);
    } finally {
      over = true;
      if (place) this.history.leave(place);
    }
  }

  /** Saves a line; with a label, the change can be undone. `keepTime`: a repeat keeps its own
   * time of day (one occurrence moved on its own: `moveLate`), its Undo and Redo too. `also`: what
   * goes with it in the same step, done once the line is saved, taken back after its Undo and done
   * again after its Redo (an Up next reminder put away by a time set: upNext.ts). */
  private putItem(next: Item, label: Key | null, keepTime = false, ring?: RingBack, also?: Also): Promise<Item> {
    if (!label) return this.saveItem(next, null, () => {}, keepTime, ring, also);
    return this.stepPlace((record) => this.saveItem(next, label, record, keepTime, ring, also));
  }
  private async saveItem(next: Item, label: Key | null, record: (step: HistoryStep) => void, keepTime: boolean, ring?: RingBack, also?: Also): Promise<Item> {
    const { saved, back } = await this.writeItem(next, label != null, keepTime, ring);
    if (label && back)
      record(
        also
          ? {
              label,
              ...back,
              undo: async () => {
                await back.undo();
                await also.back();
              },
              redo: async () => {
                await back.redo();
                await also.run();
              },
            }
          : { label, ...back },
      );
    if (also) await also.run();
    return saved;
  }

  /** Saves several lines as ONE change (one Undo step brings them all back, one Redo does them
   * all again; the Calendar's "Move all to today"). Each is written as `putItem` writes it, all at
   * once, and the saved lines come back onto the board in one go (one redraw however many there
   * are, however their replies come); its Undo gives each only the fields its own change made.
   * One the backend refused: the others keep their step all the same, then the refusal is thrown.
   * Its Undo and Redo write the lines the same way, all at once in one update; a line gone from
   * the board meanwhile is nothing to do; one that can't be saved never holds back the others: the
   * step is kept and the refusal said (`KeptStep`). */
  putItems(nexts: Item[], label: Key, keepTime = false): Promise<Item[]> {
    return this.stepPlace((record) => this.itemsPut(nexts, label, keepTime, record));
  }
  private async itemsPut(nexts: Item[], label: Key, keepTime: boolean, record: (step: HistoryStep) => void): Promise<Item[]> {
    const done = await this.writeItems(nexts, true, () => keepTime);
    const ok = done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
    const backs = ok.flatMap((d) => (d.back ? [d.back] : []));
    if (backs.length) {
      const all = async (dir: "undo" | "redo") => {
        const plans = backs.map((b) => b.plan(dir));
        const lines = plans.filter((p): p is Revert => p != null && typeof p !== "function" && this.items.some((x) => x.id === p.line.id));
        const own = plans.filter((p): p is () => Promise<void> => typeof p === "function");
        // (Each line's repeat keeping its time or not, and its reminder given back or not, as its
        // own Undo would.)
        const keeps = new Map(lines.map((p) => [p.line.id, p.keep]));
        const rings = new Map(lines.map((p) => [p.line.id, p.ring]));
        const results = [...(await this.writeItems(lines.map((p) => p.line), false, (id) => keeps.get(id) ?? keepTime, (id) => rings.get(id))), ...(await Promise.allSettled(own.map((run) => run())))];
        const bad = results.find((d) => d.status === "rejected");
        if (bad) throw new KeptStep(bad.reason, results.some((d) => d.status === "fulfilled"));
      };
      record({ label, undo: () => all("undo"), redo: () => all("redo") });
    }
    const refused = done.find((d) => d.status === "rejected");
    if (refused) throw refused.reason;
    return ok.map((d) => d.saved);
  }

  /** Several lines saved at once (`putItems`, its Undo and Redo): each as `writeItem` saves it, the
   * board changed in ONE update before the replies and one after them (one redraw however many
   * there are, however their replies come; none after them when each was kept as sent). What each
   * came to, in their order. `keep`: whether a line's repeat keeps its own time (by its id);
   * `ring`: its reminder's state given back (an Undo: `RingBack`). */
  private async writeItems(nexts: Item[], undoable: boolean, keep: (id: number) => boolean, ring: (id: number) => RingBack | undefined = () => undefined): Promise<PromiseSettledResult<Written>[]> {
    const writes = nexts.map((n) => this.startWrite(n, undoable));
    const sent = writes.filter((w) => !w.memory);
    if (sent.length) {
      const ids = new Map(sent.map((w) => [w.next.id, w.next]));
      this.items = this.items.map((x) => ids.get(x.id) ?? x);
    }
    const replies = await Promise.allSettled(sent.map((w) => this.api.updateItem(w.next, keep(w.next.id), ring(w.next.id))));
    const saved = new Map<number, Item>();
    const on = new Map(this.items.map((x) => [x.id, x]));
    replies.forEach((r) => r.status === "fulfilled" && !sameValue(r.value, on.get(r.value.id)) && saved.set(r.value.id, r.value));
    if (saved.size) this.items = this.items.map((x) => saved.get(x.id) ?? x);
    return writes.map((w): PromiseSettledResult<Written> => {
      if (w.memory) return { status: "fulfilled", value: { saved: w.next, back: null } };
      const r = replies[sent.indexOf(w)];
      return r.status === "fulfilled" ? { status: "fulfilled", value: this.endWrite(w, r.value, keep(w.next.id)) } : r;
    });
  }

  /** What saving a line is (`putItem`, `putItems`): the line saved as the backend kept it and,
   * when `undoable`, how to take the change back and do it again (null: nothing to undo, a line
   * the board didn't have). */
  private async writeItem(next: Item, undoable: boolean, keepTime = false, ring?: RingBack): Promise<Written> {
    const w = this.startWrite(next, undoable);
    if (w.memory) return { saved: w.next, back: null };
    this.replaceItem(w.next);
    const saved = await this.api.updateItem(w.next, keepTime, ring);
    // (Kept as it was put on the board (most saves): left as it is, nothing redrawn a second time
    // for the same line.)
    if (!sameValue(saved, this.items.find((x) => x.id === saved.id))) this.replaceItem(saved);
    return this.endWrite(w, saved, keepTime);
  }

  /** A line's save begun (`writeItem`): the copies it needs, its history shown at once (a tick's
   * time); the caller puts `next` on the board. `memory`: the tour's sample, never saved. */
  private startWrite(next: Item, undoable: boolean): Write {
    // The tour's sample is never saved nor undone.
    if (inMemory(next.id) || inMemory(next.note_id) || inMemory(next.parent_id)) return { memory: true, next, prev: undefined, steps: null, shown: null, unshown: [], undoable };
    // A plain copy (never the caller's object, which it may still hold), for the backend and for
    // undo. The line as it was is the board's own: never changed in place, it needs none (`plain`:
    // calendar M2, last smoothness round).
    const prev = this.items.find((x) => x.id === next.id);
    next = plain(next);
    // (A ticked repeating task waiting for its next day: the change may open it at once, its
    // steps fresh; as they are now, for that Undo.)
    const steps = undoable && prev && waitsUntil(prev, this.day) != null ? this.snapshotItem(prev).items.filter((x) => x.id !== prev.id) : null;
    const had = this.doneLog;
    const shown = this.logTick(prev, next);
    const unshown = had.filter((r) => !this.doneLog.includes(r));
    return { memory: false, next, prev, steps, shown, unshown, undoable };
  }

  /** A line's save done (`writeItem`), once the board has the line as saved: its history set right,
   * and how to undo and redo it. */
  private endWrite(w: Write, saved: Item, keepTime: boolean): Written {
    const { next, prev, steps, shown, unshown, undoable } = w;
    // (As it was sent: with what another answer had changed of it, which isn't this change's.)
    const sent = this.turns.sentAs(next);
    // (A tick the backend didn't take, the copy being from another moment of the line, db.rs
    // `not_stale`: no time of it in the history. An untick it didn't take: its time back.)
    if (shown != null && saved.done_at != null && saved.done_at !== next.done_at) this.doneLog = this.doneLog.filter((r) => r.id !== shown);
    if (unshown.length && saved.done_at != null) this.doneLog = [...this.doneLog, ...unshown.filter((r) => !this.doneLog.some((x) => x.id === r.id))];
    if (!undoable || !prev) return { saved, back: null };
    // (With what the backend changed with it: "Repeat removed" on a ticked task also takes it
    // back to the time ticked, and its Undo gives that time back too. Not when the backend
    // kept the line's own "done", time and rule (a copy from another moment, `not_stale`), nor
    // when the change opened it at once: those are not this change's, and an Undo of them
    // would undo what the copy never saw.)
    const kept = saved.done_at !== sent.done_at || (saved.done_at == null && !!sent.repeat?.ticked && !saved.repeat?.ticked);
    const keys = [...new Set([...changedKeys(prev, next), ...(kept ? [] : changedKeys(sent, saved))])].filter((k) => !RING_KEYS.has(k));
    // (Its Redo puts the rule back as this change left it: its time of day as the backend set it
    // then, `exactRule`.)
    const again = !kept && keys.includes("repeat") && next.repeat && validAt(saved.repeat?.at) ? { ...next, repeat: { ...next.repeat, at: saved.repeat!.at } } : next;
    // (One occurrence moved on its own (`keepTime`: the Late lines, Pick a day…), or any change
    // to a repeating task's time or rule: its Undo and Redo leave a line done or undone since as
    // it is (ticked from its notification: it would come back late, its count one short, or its
    // next one take this one's time, db.rs `still_ticked`), as the move itself does; a line gone
    // is nothing to do.)
    const timed = !!(prev.repeat || next.repeat) && keys.some((k) => k === "due_at" || k === "repeat");
    const seen = keepTime || timed ? { undo: saved, redo: prev, by: keepTime ? doneState : doneCount } : null;
    // (A new time, reminder, rhythm or kind starts the reminder again, quiet. Its Undo gives the
    // reminder's state back as it was (ringing, snoozed, its rings counted…) instead of ringing at
    // once, a new notification and sound: while the line is open and as that change left it,
    // nothing that starts its reminder changed since (`RingBack`; the backend also checks that
    // nothing rang at the new time). Last smoothness round, store: the calendar audit's side note.)
    const restarts = prev.done_at == null && saved.done_at == null && keys.some((k) => RESTART_KEYS.has(k));
    const ringOf = (was: Item): RingBack | null => (restarts && !sameValue(ringFields(was), ringFields(saved)) ? { from: ringFields(saved), to: ringFields(was) } : null);
    let ring = ringOf(prev);
    const plan: Back["plan"] = (dir) => {
      if (dir === "undo" && steps) return () => this.backToWaiting(prev, keys, steps);
      const line = this.revertLine(dir === "undo" ? prev : again, keys, seen?.[dir], seen?.by);
      if (!line) return null;
      const now = this.items.find((x) => x.id === prev.id);
      // (A Redo starts the reminder again, as the change did: the Undo after it gives back the
      // state the line had just before that Redo (it may have rung, been snoozed or answered
      // since the first Undo), never the one before the first change: an older last ring would
      // ring again at once, its count going back. Ringback audit.)
      if (dir === "redo" && now) ring = now.done_at == null ? ringOf(now) : null;
      const back = dir === "undo" && ring && now && sameStart(now, saved) ? ring : undefined;
      return { line, keep: keepTime || exactRule(keys, line), ...(back ? { ring: back } : {}) };
    };
    const run = async (dir: "undo" | "redo") => {
      const p = plan(dir);
      if (typeof p === "function") return p();
      if (p) await this.putItem(p.line, null, p.keep, p.ring);
    };
    return { saved, back: { undo: () => run("undo"), redo: () => run("redo"), plan } };
  }

  /** Undo of a change to a ticked repeating task waiting for its next day (`prev`; `steps`, its
   * steps then). When that change opened it at once (its time set earlier today), it goes back
   * to waiting exactly as it was: ticked, its time, its rule and count, its steps as they were,
   * its history as it is (never a second time in it), all in one go (`undoTick`). Otherwise
   * (still waiting, open on its own day since, ticked again), the change alone is undone. */
  private async backToWaiting(prev: Item, keys: (keyof Item)[], steps: Item[]) {
    const now = this.items.find((x) => x.id === prev.id);
    const opens = waitsUntil(prev, this.day);
    if (now && now.done_at == null && opens != null && Date.now() < opens && (now.repeat?.done ?? 0) === (prev.repeat?.done ?? 0)) {
      const want = withFields(plain(now), prev, [...new Set<keyof Item>([...keys, "done_at", "due_at", "repeat"])]);
      return this.undoTick(want, null, steps, prev.repeat?.ticked?.due ?? null);
    }
    return this.revertItem(prev, keys);
  }

  /** An undo or redo of a change to a line: only the fields that change made, onto the line as it
   * is now (`withFields`). */
  private async revertItem(want: Item, keys: (keyof Item)[], keepTime = false) {
    const line = this.revertLine(want, keys);
    if (line) await this.putItem(line, null, keepTime || exactRule(keys, line));
  }

  /** What `revertItem` writes. With `seen` (the line as the change left it): null when the line
   * is gone, or was done or undone since (`doneState`, or `by`). */
  private revertLine(want: Item, keys: (keyof Item)[], seen?: Item, by: (x: Item) => string = doneState): Item | null {
    const now = this.items.find((x) => x.id === want.id);
    if (!now) return seen ? null : want;
    if (seen && by(now) !== by(seen)) return null;
    const line = withFields(plain(now), want, keys);
    // (A change made while it waited ticked for its next day, undone or redone once it is open
    // again: its time and its rule, never its tick. An open line never takes a `ticked`, db.rs
    // `not_stale`, which would keep the line and lose the Undo; nor a tick from it: it would be
    // open by now anyway.)
    if (now.done_at == null && line.repeat?.ticked) {
      const repeat = { ...line.repeat };
      delete repeat.ticked;
      line.repeat = repeat;
      line.done_at = null;
    }
    return line;
  }

  /** The same for a note. */
  private async revertNote(want: Note, keys: (keyof Note)[]) {
    const now = this.notes.find((x) => x.id === want.id);
    await this.putNote(now ? withFields(plain(now), want, keys) : want, null);
  }

  /** Changes some of a note's fields, on the note as the board has it now: a caller holding an
   * older copy (a title committed on blur as its card leaves the board, after a move) never puts
   * back what changed since, its board above all. `also`: what its walls do with it, in the same
   * step (a move to the other space: wall.svelte.ts `noteMoved`). */
  private patchNote(n: Pick<Note, "id">, fields: Partial<Note>, label: Key | null, also?: Also): Promise<Note> {
    const now = this.notes.find((x) => x.id === n.id);
    const base = now ? plain(now) : (n as Note);
    return this.putNote({ ...base, ...fields }, label, also);
  }

  private putNote(next: Note, label: Key | null, also?: Also): Promise<Note> {
    if (!label) return this.saveNote(next, null, () => {}, also);
    return this.stepPlace((record) => this.saveNote(next, label, record, also));
  }
  private async saveNote(next: Note, label: Key | null, record: (step: HistoryStep) => void, also?: Also): Promise<Note> {
    if (inMemory(next.id)) return next;
    // (The note as it was is the board's own, never changed in place: `startWrite`.)
    const prev = this.notes.find((x) => x.id === next.id);
    const had = savedInboxes(this.notes);
    next = plain(next);
    // (Its walls in the same tick as the note: the row it leaves goes as the note is seen
    // elsewhere, never a frame at home there without it. W1c fix round, audit M1.)
    const walls = also?.run();
    this.replaceNote(next);
    // (Its board, renamed with it on screen: as it was, should it be its board no more by the time
    // Rust saves it, a change of the vault on its way: then Rust renames none.)
    const board = this.#ownBoards.get(next.id);
    const named = board == null ? undefined : this.places.find((x) => x.id === board);
    this.boardNamed(next);
    let saved: Note;
    const keys = prev ? changedKeys(prev, next) : [];
    // (Refused: what it changed as it was, and nothing else of the note; as of its own question,
    // never as a change made now: a change of that note asked after it, and the notes read again
    // since, have the last word. Its walls' write refused, the note's saved: as made now, its own
    // write taking it back after.)
    let asked: number | undefined;
    const page = (refused = true) =>
      this.turns.as(refused ? asked : undefined, () => {
        const cur = this.notes.find((x) => x.id === next.id);
        if (!prev || !cur) return;
        const was = withFields(plain(cur), prev, keys);
        this.replaceNote(was);
        if (keys.includes("title")) this.boardNamed(was);
      });
    const saving = this.api.updateNote(next);
    asked = this.turns.last;
    if (!also)
      saved = await saving.catch((e) => {
        page();
        throw e;
      });
    else {
      // (Refused, its walls' write or its own: the note and its walls as they were, the one that
      // went through put back. W1c extra round, audit M1, L1.)
      const r = await this.together(walls, saving, {
        page,
        walls: () => also.back(),
        note: () => (prev ? this.revertNote(prev, keys) : Promise.resolve()),
      });
      if (!r.ok) throw r.reason;
      saved = r.value;
    }
    // (Kept as it was put on the board (a fold, a colour, a rename…): left as it is, the notes not
    // written a second time for the same change. Last smoothness round, looks: fold.)
    const turn = this.turns.turnOf(saved);
    if (!sameNote(this.notes.find((x) => x.id === saved.id), saved)) this.replaceNote(saved);
    this.marksFollow(saved, turn);
    // (Made a board meanwhile: it takes its note's name, as Rust has it. No more its board: that
    // board keeps the name it had.)
    if (prev && prev.title !== saved.title) this.turns.as(turn, () => this.boardNamed(saved));
    const now = named && this.#ownBoards.get(saved.id) !== named.id ? this.places.find((x) => x.id === named.id) : undefined;
    if (now && now.name !== named!.name) this.turns.as(turn, () => this.putPlace({ ...now, name: named!.name }));
    await this.keepInboxes(had);
    if (label && prev) {
      record({
        label,
        // (Its walls and the note in the same tick, as the change itself, all or nothing.)
        undo: () => (also ? this.moveWith(prev, keys, also.back, also.run) : this.revertNote(prev, keys)),
        redo: () => (also ? this.moveWith(next, keys, also.run, also.back) : this.revertNote(next, keys)),
      });
    }
    return saved;
  }

  /** A note's write and its walls' (a move between boards: wall.svelte.ts `notesMoved`), sent
   * together, in the order asked (W1c extra round, audit L1: the walls' write first, then the
   * note's after it was answered, so a second move made meanwhile had its note written first,
   * and the first one's landed last). All or nothing: one refused, the other is put back (`back`:
   * the page's note at once, in the same tick as the walls' rows, then the walls' or the note's
   * write that went through), and the first refusal given (`ok` false). Thrown only when putting
   * back is refused too (said by the writes' guard, which reads the notes again). */
  private async together<T>(walls: Promise<void> | undefined, note: Promise<T>, back: { page: (refused: boolean) => void; walls: () => Promise<void>; note: () => Promise<unknown> }): Promise<{ ok: true; value: T } | { ok: false; reason: unknown }> {
    const [w, n] = await Promise.allSettled([walls, note]);
    if (w.status === "fulfilled" && n.status === "fulfilled") return { ok: true, value: n.value };
    const reason = w.status === "rejected" ? w.reason : (n as PromiseRejectedResult).reason;
    back.page(n.status === "rejected");
    await Promise.all([w.status === "fulfilled" ? back.walls() : undefined, n.status === "fulfilled" ? back.note() : undefined]);
    return { ok: false, reason };
  }

  /** An Undo or Redo of a note's move: its walls (`walls`) and the note (`want`'s `keys`) changed
   * in the same tick, all or nothing. One refused, the other is put back (`inverse`: the walls'
   * other way; the note as it was), and the step is kept to be tried once more (`KeptStep`, none
   * of it done): never the note on one board with its rows as if on the other, the step gone (W1c
   * extra round, audit M1). */
  private async moveWith(want: Note, keys: (keyof Note)[], walls: () => Promise<void>, inverse: () => Promise<void>) {
    const now = this.notes.find((x) => x.id === want.id);
    const was = now ? (plain(now) as Note) : null;
    const w = walls();
    const note = this.revertNote(want, keys);
    // (Put back as of the note's question: `saveNote`.)
    const asked = this.turns.last;
    const r = await this.together(w, note, {
      page: (refused) =>
        this.turns.as(refused ? asked : undefined, () => {
          const cur = this.notes.find((x) => x.id === want.id);
          if (was) this.replaceNote(cur ? withFields(plain(cur), was, keys) : was);
        }),
      walls: inverse,
      note: () => (was ? this.revertNote(was, keys) : Promise.resolve()),
    });
    if (!r.ok) throw new KeptStep(r.reason, false);
  }

  /** Puts back lines (with their steps and pictures) and notes after a delete. */
  private async restoreAll(notes: Note[], items: Item[], pictures: Picture[]) {
    notes = notes.filter((n) => !inMemory(n.id));
    items = items.filter((i) => !inMemory(i.id) && !inMemory(i.note_id));
    const had = savedInboxes(this.notes);
    await this.api.restore(notes, items, pictures);
    const has = (list: { id: number }[], id: number) => list.some((x) => x.id === id);
    this.notes = [...this.notes.filter((n) => !has(notes, n.id)), ...notes];
    this.items = [...this.items.filter((i) => !has(items, i.id)), ...items];
    this.pictures = [...this.pictures.filter((p) => !has(pictures, p.id)), ...pictures];
    await this.keepInboxes(had);
  }

  /** A space whose Inbox just went (an undo archived, renamed or moved it, a redo deleted it)
   * gets one back at once: the next note called "Inbox", else a new one (the backend's
   * `ensure_inbox`, which keeps the same rule). Dumps, the strip and the tray's count never find
   * a space without its Inbox. (Saved notes only: the tour's sample Inbox going away, or standing
   * in, never makes one be made.) */
  private async keepInboxes(had: ReadonlyMap<Space, number>) {
    for (const space of inboxesLost(had, savedInboxes(this.notes))) await this.inboxId(space);
  }

  /** Moves lines (their steps and pictures follow) and loose pictures to the end of a note,
   * without a step of their own in the undo list (they go with the change that moves them). */
  private async shiftInto(noteId: number, lines: Item[], pictures: Picture[]) {
    let sort = this.items.filter((x) => x.note_id === noteId && x.parent_id == null).reduce((m, x) => Math.max(m, x.sort), -1);
    for (const it of lines) {
      const now = this.items.find((x) => x.id === it.id);
      if (!now) continue;
      const under = this.subtreeIds(now.id);
      this.items = this.items.map((x) => (x.id !== now.id && under.has(x.id) ? { ...x, note_id: noteId } : x));
      this.pictures = this.pictures.map((p) => (p.item_id != null && under.has(p.item_id) ? { ...p, note_id: noteId } : p));
      await this.putItem({ ...now, note_id: noteId, sort: (sort += 1) }, null);
    }
    for (const p of pictures) {
      if (!this.pictures.some((x) => x.id === p.id)) continue;
      await this.api.releasePicture(p.id, noteId);
      this.pictures = this.pictures.map((x) => (x.id === p.id ? { ...x, item_id: null, note_id: noteId } : x));
    }
  }

  /** The notes, lines and pictures read again from the notes file (the tour's sample stays). */
  private async refresh() {
    const all = await this.api.loadAll();
    this.turns.as(
      all,
      () => {
        this.notes = keepRows(this.notes, [...all.notes, ...this.notes.filter((n) => inMemory(n.id))]);
        this.items = keepRows(this.items, [...all.items, ...this.items.filter((i) => inMemory(i.id))]);
        this.pictures = keepRows(this.pictures, all.pictures ?? []);
        this.doneLog = keepRows(this.doneLog, all.done_log ?? []);
        this.places = keepRows(this.places, all.places ?? []);
        this.pages = keepBy(this.pages, all.pages ?? [], (p) => p.address);
        this.readVault(all);
      },
      "whole",
    );
    thumbs.fill(this.api, this.pictures);
  }

  /** What the vault keeps beside the notes, as just read (an older answer: none of it). */
  private readVault(all: Pick<Everything, "things" | "kinds" | "fields" | "marks" | "line_links">) {
    this.readThings(all.things);
    this.kinds = keepBy(this.kinds, all.kinds ?? [], (k) => k.id);
    this.fields = keepBy(this.fields, all.fields ?? [], (f) => f.id);
    this.marks = keepBy(this.marks, all.marks ?? [], (m) => m.address);
    this.lineLinks = keepBy(this.lineLinks, all.line_links ?? [], (l) => l.item_id);
  }

  private removeLocal(itemIds: number[]) {
    this.items = this.items.filter((x) => !itemIds.includes(x.id));
    this.pictures = this.pictures.filter((p) => p.item_id == null || !itemIds.includes(p.item_id));
  }

  /** A line and every line under it (its steps, their steps…). */
  private subtreeIds(id: number): Set<number> {
    const ids = new Set([id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const x of this.items)
        if (x.parent_id != null && ids.has(x.parent_id) && !ids.has(x.id)) {
          ids.add(x.id);
          grew = true;
        }
    }
    return ids;
  }

  /** A line and everything that goes with it (the backend deletes and moves all of it). */
  private snapshotItem(it: Item) {
    const under = this.subtreeIds(it.id);
    const items = this.items.filter((x) => under.has(x.id));
    const ids = items.map((x) => x.id);
    const pictures = this.pictures.filter((p) => p.item_id != null && ids.includes(p.item_id));
    return { items: structuredClone($state.snapshot(items)) as Item[], pictures: structuredClone($state.snapshot(pictures)) as Picture[] };
  }

  get custom(): CustomColour[] {
    const c = this.settings.custom_palette as CustomColour[] | undefined;
    return Array.isArray(c) && c.length === 10 ? c : defaultCustom;
  }

  get workHours(): WorkHours {
    return { ...defaultWorkHours, ...((this.settings.work_hours as Partial<WorkHours>) ?? {}) };
  }

  get shortcuts(): Shortcuts {
    const s = (k: keyof Shortcuts) => (typeof this.settings[`shortcut_${k}`] === "string" ? (this.settings[`shortcut_${k}`] as string) : defaultShortcuts[k]);
    return { toggle: s("toggle"), dump: s("dump"), search: s("search") };
  }

  /** Space new things go to: the one showing, else the work hours' one, else Work. */
  get space(): Space {
    if (this.view !== "all") return this.view;
    return this.workHours.on ? this.clockSpace(this.now) : "work";
  }

  /** Every note of the space showing (both when All), on any board, the Inbox too: what the Next
   * line, the hours and the tour's sample cover. */
  #spaceWas: readonly ListNote[] = [];
  spaceNotes = $derived.by((): readonly ListNote[] => {
    const next = this.notes.filter((n) => !n.archived && (this.view === "all" || n.space === this.view)).sort((a, b) => a.sort - b.sort || a.id - b.id);
    // (The same list while only what a card shows changed: `LIST_NOTE_KEYS`. Its notes may then be
    // older copies: a card's own fields are read from `noteById`.)
    const was = this.#spaceWas;
    if (sameIn(was, next, LIST_NOTE_KEYS)) return was;
    return (this.#spaceWas = next);
  });

  /** Each board's space, by id (a note on a board of the other space, or on one that's gone, is
   * on its main board: `noteBoard`). */
  boardSpaces = $derived(new Map(this.places.filter((p) => p.kind === "board" && this.shown.has(p.id)).map((p) => [p.id, p.space] as const)));

  /** The boards and folders this version shows (places.ts `shownIds`: a newer Dobo's places, and
   * what is in them, aren't). */
  shown = $derived(shownIds(this.places));

  /** The board a note is on (null: its space's main board). Each space's Inbox is never on one:
   * decided here, as the notes are read (its `board_id` is kept as it is, places.rs), so a note
   * standing in for a missing Inbox is on its board again once the Inbox is back. */
  noteBoard(n: Pick<Note, "board_id" | "space"> & { id?: number }): number | null {
    if (n.id != null && this.inboxIds.has(n.id)) return null;
    return boardOf(n, this.boardSpaces);
  }

  /** Where a note is: on a board, on its main board, in the Inbox (the Inbox itself, or waiting
   * there), or at home (a note that is a board, its card on none). One put away: where it would be
   * once back. The one answer, the same as Rust's (where.ts); `noteBoard` above knows boards only,
   * and gives way to this one or to `boardFor`. */
  whereOf(n: Pick<Note, "board_id" | "space"> & { id?: number }): Where {
    return whereIs(n, { boards: this.boardSpaces, inboxes: this.inboxIds, own: this.#ownBoards, waits: this.#waits });
  }
  /** The board a note counts under, for paths, filters and the Calendar: its own board; at home, the
   * board it is. Null: a main board, or the Inbox (`whereOf` tells them apart). */
  boardFor(n: Pick<Note, "board_id" | "space"> & { id?: number }): number | null {
    return countsUnder(this.whereOf(n));
  }
  /** One of that board's notes (null: of its space's main board): never one waiting in the Inbox, nor
   * a board's own note at home. */
  private isOn(n: Pick<Note, "board_id" | "space"> & { id?: number }, board: number | null): boolean {
    const w = this.whereOf(n);
    return board == null ? w.at === "main" : w.at === "board" && w.id === board;
  }
  /** On no board, and no Inbox itself: a note waiting there, or a board's own at home. Its page is
   * the place to show it. */
  private onNoBoard(n: Note): boolean {
    const at = this.whereOf(n).at;
    return (at === "inbox" || at === "home") && !this.inboxIds.has(n.id);
  }
  /** The board a note is (undefined: a plain note, or one whose board is put away). */
  boardOfNote(n: Pick<Note, "id">): Place | undefined {
    const id = this.#ownBoards.get(n.id);
    return id == null || !this.boardSpaces.has(id) ? undefined : this.places.find((p) => p.id === id);
  }
  /** A board's own note (undefined: it has none yet). */
  noteOfBoard(place: number): Note | undefined {
    const id = this.thingOfPlace(place)?.note_id;
    return id == null ? undefined : this.notes.find((n) => n.id === id);
  }
  /** A board takes its note's name with it, whichever side is renamed (vault.rs `note_saved`). */
  private boardNamed(n: Note) {
    // (Put away too: they go and come back as one.)
    const id = this.#ownBoards.get(n.id);
    const p = id == null ? undefined : this.places.find((x) => x.id === id);
    const name = p && shownName(n.title, p.space, p.parent_id ?? null);
    if (p && name !== p.name && n.title !== titled(p.name)) this.putPlace({ ...p, name: name! });
  }

  /** The board or folder open in the view showing (null: the main board; in All, both). One
   * that's gone, or not of the space showing, is the main board. */
  openPlace = $derived.by((): Place | null => {
    const id = this.here[this.view];
    if (id == null) return null;
    return this.places.find((p) => p.id === id && this.shown.has(p.id) && (this.view === "all" || p.space === this.view)) ?? null;
  });

  /** What shows: the Inbox (the strip, whatever board is open) and the open board's notes (the
   * main board's, both spaces' in All; none in a folder, which shows its boards and folders). */
  visibleNotes = $derived.by(() => {
    const open = this.openPlace;
    return this.spaceNotes.filter((n) => this.inboxIds.has(n.id) || (open ? open.kind === "board" && this.isOn(n, open.id) : this.isOn(n, null)));
  });

  // (The lists as last given: a list whose lines are all the same is given again as it was.)
  private lastPictures: Map<number, Picture[]> | null = null;

  // Each note's lines and each line's steps, one reactive list per note and per line (keyedLists):
  // a tick, an edit or an Undo wakes the one note (and the one line's steps) it changed, never
  // every reader of every note as a new Map at each write did. Each list in (sort, id) order; a
  // list whose lines are all the same is given again as it was. Smoothness S14, fixer G6.
  /** Top-level lines of each note (steps are under their task). */
  readonly itemsByNote = new KeyedLists<Item>();
  /** The steps of each line. */
  readonly stepsOf = new KeyedLists<Item>();

  /** The lists after a write of the lines (`items`, `prev` before it): a write that only changed
   * lines in place (a tick, an edit, an Undo, Move all: the same lines, each in its note, at its
   * place) or added some at the end patches just their lists; any other (a line gone, moved,
   * re-sorted, the lines read again) sorts them all again (`regroupLines`). */
  private groupLines(prev: Item[], next: Item[]) {
    if (!this.patchLines(prev, next)) this.regroupLines(next);
  }

  /** The lists patched (false: not a write this can patch). */
  private patchLines(prev: Item[], next: Item[]): boolean {
    if (!prev.length || next.length < prev.length) return false;
    const top = new Map<number, Item[]>();
    const steps = new Map<number, Item[]>();
    const listFor = (it: Item) => {
      const step = it.parent_id != null;
      const key = it.parent_id ?? it.note_id;
      const map = step ? steps : top;
      let list = map.get(key);
      if (!list) map.set(key, (list = [...((step ? this.stepsOf : this.itemsByNote).peek(key) ?? [])]));
      return list;
    };
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (a === b) continue;
      if (a.id !== b.id || a.note_id !== b.note_id || a.parent_id !== b.parent_id || a.sort !== b.sort) return false;
      const list = listFor(b);
      const at = list.indexOf(a);
      if (at < 0) return false;
      list[at] = b;
    }
    const added: number[] = [];
    for (let i = prev.length; i < next.length; i++) {
      const b = next[i];
      const list = listFor(b);
      if (list.some((x) => x.id === b.id)) return false;
      const at = list.findIndex((x) => x.sort > b.sort || (x.sort === b.sort && x.id > b.id));
      list.splice(at < 0 ? list.length : at, 0, b);
      added.push(b.id);
    }
    this.itemsByNote.write(top);
    this.stepsOf.write(steps, added);
    return true;
  }

  /** Every list made again from the lines, in one sorted pass. */
  private regroupLines(items: Item[]) {
    const top = new Map<number, Item[]>();
    const steps = new Map<number, Item[]>();
    for (const it of [...items].sort((a, b) => a.sort - b.sort || a.id - b.id)) {
      const map = it.parent_id == null ? top : steps;
      const key = it.parent_id ?? it.note_id;
      const list = map.get(key);
      if (list) list.push(it);
      else map.set(key, [it]);
    }
    this.itemsByNote.replace(top);
    // (Every line watches its own steps, also while it has none: a first step given to another
    // line wakes only that one.)
    this.stepsOf.replace(steps, items.map((it) => it.id));
  }

  picturesByNote = $derived.by(() => {
    const map = new Map<number, Picture[]>();
    for (const p of [...this.pictures].sort((a, b) => a.sort - b.sort || a.id - b.id)) {
      if (p.item_id != null) continue;
      const list = map.get(p.note_id);
      if (list) list.push(p);
      else map.set(p.note_id, [p]);
    }
    return (this.lastPictures = keepSame(this.lastPictures, map));
  });

  private lastItemPictures: Map<number, Picture[]> | null = null;
  picturesByItem = $derived.by(() => {
    const map = new Map<number, Picture[]>();
    for (const p of this.pictures) {
      if (p.item_id == null) continue;
      const list = map.get(p.item_id);
      if (list) list.push(p);
      else map.set(p.item_id, [p]);
    }
    return (this.lastItemPictures = keepSame(this.lastItemPictures, map));
  });

  /** Open timed tasks of the space showing (every board), soonest first (overdue first). */
  // (These lists of lines, given again as they were while the same lines show in the same order:
  // a write to another line leaves their readers asleep. Smoothness S14, fixer G6.)
  private lastTimed: Item[] = NO_ITEMS;
  private lastRinging: Item[] = NO_ITEMS;
  private lastWaiting: Item[] = NO_ITEMS;
  timed = $derived.by(() => {
    // (The notes of the space showing, read from the notes as the Calendar reads them: a fold or a
    // colour leaves this list asleep.)
    const view = this.view;
    const visible = new Set(this.#calendarNotes.flatMap((n) => (!n.archived && (view === "all" || n.space === view) ? [n.id] : [])));
    const next = this.items
      .filter((i) => i.kind === "task" && i.due_at != null && i.done_at == null && visible.has(i.note_id))
      .sort((a, b) => (a.due_at ?? 0) - (b.due_at ?? 0));
    return sameList(this.lastTimed, next) ? this.lastTimed : (this.lastTimed = next);
  });

  /** What is ringing now (the Now card), in every space: reminders always ring, except in
   * archived notes (put away, silent until they come back). */
  ringing = $derived.by(() => {
    const archived = this.#archivedIds;
    const next = this.items
      .filter((i) => i.done_at == null && i.ring_state in RING_ORDER && !archived.has(i.note_id))
      .sort((a, b) => RING_ORDER[a.ring_state] - RING_ORDER[b.ring_state] || (a.due_at ?? 0) - (b.due_at ?? 0));
    return sameList(this.lastRinging, next) ? this.lastRinging : (this.lastRinging = next);
  });

  #notesById = $derived(new Map(this.notes.map((n) => [n.id, n])));
  /** The note Next shows first, "Up next" (the Wall W3b): the most recently woken of the space
   * showing (both in All), as the timed tasks follow it; null: none. */
  upNext = $derived.by((): Woken | null => {
    const woken = wall.woken;
    if (!woken.size) return null;
    return upNextOf(woken, this.#notesById, this.view);
  });

  /** What the Now card shows (every space, as reminders ring in every space): what rings first, then
   * the Up next reminders, the earliest woken first. The same entries (the same objects) while
   * nothing of them changed. */
  private nowWas: NowEntry[] = [];
  private ringEntries = new WeakMap<Item, NowEntry>();
  nowList = $derived.by((): NowEntry[] => {
    const rings = this.ringing.map((item) => {
      let e = this.ringEntries.get(item);
      if (!e) this.ringEntries.set(item, (e = { kind: "ring", item }));
      return e;
    });
    const woken = wall.woken;
    const next: NowEntry[] = [];
    if (woken.size) {
      const was = new Map(this.nowWas.flatMap((e) => (e.kind === "next" ? [[e.key, e] as const] : [])));
      for (const w of reminders(woken, wall.seen)) {
        const note = this.#notesById.get(w.to);
        const from = this.#notesById.get(w.from);
        if (!note || !from) continue;
        const old = was.get(w.key);
        next.push(old && old.kind === "next" && old.note === note && old.from === from && old.link === w.link ? old : { kind: "next", note, from, link: w.link, at: w.at, key: w.key });
      }
    }
    const list = [...rings, ...next];
    return sameList(this.nowWas, list) ? this.nowWas : (this.nowWas = list);
  });

  /** Each space's one Inbox: its first note called "Inbox" (the one the backend files into). A
   * second one (an Inbox archived before 1.0 and put back, a note given that name) is a plain
   * note on the board, which can be renamed, archived or deleted like any other. */
  // (Written with the notes, given anew only when they change: `notesWritten`.)
  #inboxIds = $state.raw<ReadonlySet<number>>(new Set());
  get inboxIds(): ReadonlySet<number> {
    return this.#inboxIds;
  }
  /** The Inbox of a space, when there is one. */
  inboxOf(space: Space): Note | undefined {
    return this.notes.find((n) => n.space === space && this.inboxIds.has(n.id));
  }

  // ---- The Inbox: a strip across the top of the board, not a note card ----
  // Each space has its own Inbox (a note called "Inbox" underneath, as it always was). The board
  // shows the other notes; the strip holds the Inbox's lines (both spaces' when All shows).

  /** The notes on the board: those of the open board, without the Inbox. */
  boardNotes = $derived(this.visibleNotes.filter((n) => !this.inboxIds.has(n.id)));
  /** The Inbox notes the strip shows (Work's first): one, or both spaces' when All shows. Never
   * on a board: the same strip whatever board is open. */
  stripNotes = $derived(
    this.spaceNotes.filter((n) => this.inboxIds.has(n.id)).sort((a, b) => Number(a.space === "personal") - Number(b.space === "personal") || a.id - b.id),
  );
  /** Opened by a click (until folded again by a click or Esc). */
  inboxOpen = $state(false);
  /** Opened by a click on a Wall: its own there, and folded each time a board turns to its Wall
   * (opened or pinned in the columns, it hid what is on the Wall; it is open again back there). */
  inboxWall = $state(false);
  /** The jump opening it in the place it goes to, until that place shows: the side it left, and how
   * the Inbox was there (`inboxComes`). */
  private inboxJump: { wall: boolean; was: boolean } | null = null;
  /** Held open by the quick tour while it shows the Inbox (not saved, not the user's choice). */
  inboxTour = $state(false);
  /** The pin: the strip stays open, also the next time (remembered). */
  get inboxPinned(): boolean {
    return this.settings.inbox_pinned === true;
  }
  get inboxShown(): boolean {
    return this.inboxTour || (wallUi.on ? this.inboxWall : this.inboxPinned || this.inboxOpen);
  }
  /** When it was last opened by hand (its toggle; performance.now()): an Inbox opened too long
   * for the board's top that stays goes among the notes, and the board goes up to show it, only
   * then (App.svelte). Not reactive. */
  inboxOpenedAt = -Infinity;
  /** A click on the strip (or its chevron, Enter, F): opens it, or folds it (a pinned strip
   * folded by hand lets go of its pin). On a Wall, only there: the columns' is left as it is. */
  toggleInbox() {
    if (wallUi.on) return void (this.inboxWall = !this.inboxWall);
    if (this.inboxOpen || this.inboxPinned) {
      this.inboxOpen = false;
      if (this.inboxPinned) void this.setSetting("inbox_pinned", false);
    } else {
      this.inboxOpen = true;
      this.inboxOpenedAt = performance.now();
    }
  }
  /** Opened to show a line of it (Search, a notification), on the side the board shows; `away`: the
   * jump goes to another place, which may show its other side. (Only that place's own coming, in
   * this very update: a board opened just after a jump is no part of it, and its Wall has the Inbox
   * folded as ever. 1.5.3 audit B-L4.) */
  private jumpToInbox(away: boolean) {
    const wall = !!wallUi.on;
    if (!this.inboxShown) this.inboxOpenedAt = performance.now();
    const jump = away ? { wall, was: wall ? this.inboxWall : this.inboxOpen } : null;
    this.inboxJump = jump;
    if (jump)
      void tick().then(() => {
        if (this.inboxJump === jump) this.inboxJump = null;
      });
    if (wall) this.inboxWall = true;
    else this.inboxOpen = true;
  }
  /** Another place shows, on its Wall (`wall`) or its columns: the Inbox is folded on a Wall. But
   * if a jump to one of its lines is what brings the place, it is open on the side that comes, and
   * the side left is as it was. */
  inboxComes(wall: boolean) {
    const j = this.inboxJump;
    this.inboxJump = null;
    if (!j) {
      if (wall) this.inboxWall = false;
      return;
    }
    if (j.wall === wall) return;
    this.inboxWall = wall || j.was;
    this.inboxOpen = !wall || j.was;
  }
  /** The pin; unpinned, the strip stays open until it is folded. */
  setInboxPinned(on: boolean) {
    if (!on) this.inboxOpen = true;
    // (Pinned while folded: opened by hand as well.)
    else if (!this.inboxShown) this.inboxOpenedAt = performance.now();
    void this.setSetting("inbox_pinned", on);
  }

  /** The rows put away. */
  #awayRows = $derived(this.#things.filter((t) => t.away));
  /** The board a note left with, when it is in there still: both put away in the same place at the same
   * time, the note on it as it was archived then (things.rs `inside`). Anything else has a card of its
   * own, as Rust does with it. */
  private boardAway(t: Thing, was: AwayWith): string | null {
    const b = was.with ? this.thingAt(was.with) : undefined;
    const n = b && t.note_id != null ? this.noteById(t.note_id) : undefined;
    if (!b || !n?.archived || b.place_id == null || b.place_id !== n.board_id || b.away !== t.away || (b.away_at ?? null) !== (t.away_at ?? null)) return null;
    return (n.archived_at ?? null) === (was.archived_at === undefined ? (t.away_at ?? null) : was.archived_at) ? b.address : null;
  }
  #inBoardsWas: ReadonlySet<number> = new Set();
  /** The notes put away inside a board: its own, and those that left with it (and those of a board
   * deleted for good, shown nowhere until the next start takes them). */
  #inBoards = $derived.by((): ReadonlySet<number> => {
    const next = new Set(this.#awayRows.flatMap((t) => (t.note_id != null && (t.place_id != null || this.boardAway(t, awayWith(t.away_with))) ? [t.note_id] : [])));
    return sameSet(this.#inBoardsWas, next) ? this.#inBoardsWas : (this.#inBoardsWas = next);
  });
  /** Deleted for good with their board, gone at the next start: shown nowhere. */
  #dropped = $state.raw<ReadonlySet<number>>(new Set());
  isDropped(id: number): boolean {
    return this.#dropped.has(id);
  }
  /** The boards put away, the last one first: in the Archive and the Trash, each one card with its
   * notes ("With its 5 notes"). */
  awayBoards = $derived.by((): AwayBoard[] => {
    const rows = this.#awayRows.filter((t) => t.place_id != null && (t.away === "archive" || t.away === "trash"));
    if (!rows.length) return [];
    const notes = new Map(this.notes.map((n) => [n.id, n] as const));
    const inside = new Map<string, Note[]>();
    for (const t of this.#awayRows) {
      const board = this.boardAway(t, awayWith(t.away_with));
      if (board) inside.set(board, [...(inside.get(board) ?? []), notes.get(t.note_id!)!]);
    }
    return rows
      .flatMap((t): AwayBoard[] => {
        const place = this.places.find((p) => p.id === t.place_id);
        if (!place) return [];
        const was = awayWith(t.away_with);
        const list = (inside.get(t.address) ?? []).sort((a, b) => a.sort - b.sort || a.id - b.id);
        const note = t.note_id == null ? undefined : notes.get(t.note_id);
        return [{ place, address: t.address, how: t.away as "archive" | "trash", at: t.away_at ?? 0, note, notes: list, unmade: !!was.note, filed: was.away === "archive" }];
      })
      .sort((a, b) => b.at - a.at || b.place.id - a.place.id);
  });

  /** The archive, newest first (notes archived before the time was kept come last). Never what is
   * in the Trash (archived too: an older Dobo shows those in its Archive). */
  // (A board's own note, and those that left with it, are in its board's card: `awayBoards`.)
  archived = $derived(
    this.notes
      .filter((n) => n.archived && !inMemory(n.id) && !this.trash.has(n.id) && !this.#inBoards.has(n.id))
      .sort((a, b) => (b.archived_at ?? 0) - (a.archived_at ?? 0) || b.sort - a.sort || b.id - a.id),
  );
  /** The Trash, the last one put in first. */
  trashed = $derived(
    this.notes.filter((n) => n.archived && !inMemory(n.id) && this.trash.has(n.id) && !this.#inBoards.has(n.id)).sort((a, b) => (this.trash.get(b.id) ?? 0) - (this.trash.get(a.id) ?? 0) || b.id - a.id),
  );
  /** The notes in the Trash: when each went in, on the Trash's clock (things.rs). Written whole
   * at each read of the notes and each trip into or out of it. */
  #trash = $state.raw<ReadonlyMap<number, number>>(new Map());
  get trash(): ReadonlyMap<number, number> {
    return this.#trash;
  }
  /** Whether a note is in the Trash, or dropped for good with its board and only there until the next
   * start (the Wall's wake asks: wall.svelte.ts). */
  inTrash(id: number): boolean {
    return this.#trash.has(id) || this.#dropped.has(id);
  }
  /** The notes in the Trash that were deleted from the Archive: Put back takes them back there
   * (things.rs `Was`, in the mark's `away_with`). */
  #fromArchive = $state.raw<ReadonlySet<number>>(new Set());
  /** Whether a note in the Trash goes back to the Archive when put back. */
  fromArchive(id: number): boolean {
    // (One inside a board put away goes with it, wherever that goes.)
    return this.#fromArchive.has(id) && !this.#inBoards.has(id);
  }
  /** Every thing's row as just read, and the Trash as their marks say. */
  private readThings(things: Thing[] | undefined) {
    this.things = keepBy(this.things, things ?? [], (t) => t.address);
    this.readTrash();
  }
  /** The Trash as the things' marks say (a mark this version doesn't know: not the Trash). */
  private readTrash() {
    const next = new Map<number, number>();
    const filed = new Set<number>();
    const dropped = new Set<number>();
    for (const t of this.things) {
      if (t.note_id == null || !t.away) continue;
      const was = awayWith(t.away_with);
      if (t.away === "gone") dropped.add(t.note_id);
      if (t.away !== "trash") continue;
      next.set(t.note_id, t.away_at ?? 0);
      if (was.archived === true && t.place_id == null) filed.add(t.note_id);
    }
    if (!sameSet(this.#dropped, dropped)) this.#dropped = dropped;
    this.setTrash(next);
    if (filed.size !== this.#fromArchive.size || [...filed].some((id) => !this.#fromArchive.has(id))) this.#fromArchive = filed;
  }
  private setTrash(next: ReadonlyMap<number, number>) {
    if (!sameMap(this.#trash, next)) this.#trash = next;
  }
  /** Notes gone for good from the Trash while Dobo runs (its 30 days over as the day turned:
   * things.rs `tick`): off every list. */
  private trashGone(ids: readonly number[]) {
    const gone = new Set(ids.filter((id) => this.#trash.has(id)));
    if (!gone.size) return;
    // (Its page showing, to read from Search: it closes first, never left over a note gone.)
    void this.pageLeaves([...gone]);
    this.notes = this.notes.filter((x) => !gone.has(x.id));
    this.items = this.items.filter((x) => !gone.has(x.note_id));
    this.pictures = this.pictures.filter((x) => !gone.has(x.note_id));
    // (Their pages with them: the purge drops those too, pages.rs.)
    this.pagesGone(gone);
    this.setTrash(new Map([...this.#trash].filter(([id]) => !gone.has(id))));
  }
  /** The Trash's time as the settings keep it (the clock never started: now). */
  private readTrashClock(settings: Record<string, unknown>) {
    const c = settings.trash_clock as TrashClock | undefined;
    this.trashClock = typeof c?.at === "number" ? c.at : Date.now();
  }
  /** The Trash's time read again (the Archive opening: "Gone in 12 days" counts from it). */
  async readTrashTime() {
    try {
      this.trashClock = await this.api.trashClock();
    } catch {
      /* the last one read stays */
    }
  }

  /** Each note's space (a look-up instead of a search through the notes for every line). */
  // (These two written with the notes, given anew only when they change: `notesWritten`.)
  #spaceOfNote = $state.raw<ReadonlyMap<number, Space>>(new Map());
  private get spaceOfNote(): ReadonlyMap<number, Space> {
    return this.#spaceOfNote;
  }
  /** The notes that put their done tasks at the end (a look-up for every line and step, never a
   * search through the notes). */
  #doneLastIds = $state.raw<ReadonlySet<number>>(new Set());
  get doneLastIds(): ReadonlySet<number> {
    return this.#doneLastIds;
  }

  /** Open lines waiting in the Inbox (of the space showing; both when All). The tour's sample
   * line counts, as if just dumped, also while "Or make it a step" shows it as one; the bigger
   * task it is dropped onto there doesn't (the badge stays still under the tour's veil). */
  inboxWaiting = $derived.by(() => {
    const next = this.items
      .filter((i) => (i.id === SAMPLE_ITEM || (i.parent_id == null && !inMemory(i.id))) && i.done_at == null && this.inboxIds.has(i.note_id))
      .filter((i) => this.view === "all" || this.spaceOfNote.get(i.note_id) === this.view)
      .sort((a, b) => a.sort - b.sort || a.id - b.id);
    return sameList(this.lastWaiting, next) ? this.lastWaiting : (this.lastWaiting = next);
  });

  #waitingWas: Note[] = [];
  /** The notes waiting in the Inbox (of the space showing; both when All), in the order notes are
   * in. Never its lines: `inboxWaiting`. */
  waitingNotes = $derived.by((): Note[] => {
    const next = this.#waits.size
      ? this.notes
          .filter((n) => this.#waits.has(n.id) && !n.archived && !this.inboxIds.has(n.id) && (this.view === "all" || n.space === this.view) && this.whereOf(n).at === "inbox")
          .sort((a, b) => a.sort - b.sort || a.id - b.id)
      : [];
    return sameList(this.#waitingWas, next) ? this.#waitingWas : (this.#waitingWas = next);
  });
  /** What waits in the Inbox: its open lines and its notes, one each (as Rust counts for the tray). */
  inboxCount = $derived(this.inboxWaiting.length + this.waitingNotes.length);

  /** When the board last showed what is saved after a change that couldn't be (one at a time). */
  private resynced = 0;
  /** Whether the last read of the notes could read the boards (`Everything.places_read`): when
   * not, nothing they decide is pruned (the Wall's sides and cameras, the Calendar's filters).
   * Read by the prunes only: plain. */
  placesRead = true;

  /** A change couldn't be saved: said, and the board shows the notes as they really are saved
   * (never a change on screen that would be gone at the next start). */
  private saveFailed(e: unknown) {
    // (Read again each time, never more than one reading on its way and one more after it: a second
    // refusal within the same moment, asked after that reading, is read too.)
    this.resync();
    const now = Date.now();
    if (now - this.resynced < 2000) return;
    this.resynced = now;
    this.showToast(() => tr("That change couldn’t be saved: {error}", { error: String(e) }), undefined, 10_000);
  }
  #resyncing = false;
  #resyncAgain = false;
  /** The notes read again after a refusal: once more after the reading on its way, when one is. */
  private resync() {
    if (this.#resyncing) return void (this.#resyncAgain = true);
    this.#resyncing = true;
    void (async () => {
      do {
        this.#resyncAgain = false;
        await this.reload().catch(() => {});
      } while (this.#resyncAgain);
      this.#resyncing = false;
    })();
  }

  async init() {
    try {
      // (The language was asked before anything was drawn: main.ts.)
      this.api = await backendPromise;
      onSaveFailed((e) => this.saveFailed(e));
      await this.reload({ tidy: true });
      const v = this.settings.view;
      if (v === "work" || v === "personal" || v === "all") this.view = v;
      this.win = await this.api.windowInfo();
      this.applyClock(true);
      // (Never in the way of the start: kept as they are when it can't be saved.)
      await this.pruneCalendarFilters().catch(() => {});
      (await import("./look.svelte")).look.init();
      this.loaded = true;
      this.sayMovedShortcuts();
    } catch (e) {
      this.error = String(e);
    }
    this.api.onEvent("item-updated", (p) => {
      this.turns.told("items", p as Item);
      this.upsertItem(p as Item);
    });
    // A repeating task's history, as the notes file has it now.
    this.api.onEvent("done-log", (p) => {
      const { item_id, rows } = p as { item_id: number; rows: Done[] };
      this.setLog(item_id, rows);
    });
    // A picture pasted in the quick dump bar.
    this.api.onEvent("picture-added", (p) => {
      const pic = p as Picture;
      this.pictures = [...this.pictures.filter((x) => x.id !== pic.id), pic];
      thumbs.soon(this.api, pic);
    });
    this.api.onEvent("ring", (p) => this.onRing(p as RingEvent));
    this.api.onEvent("trash-gone", (p) => this.trashGone(p as number[]));
    // The writing's search index rebuilt (search.rs): Search asks again.
    this.api.onEvent("search-ready", () => void this.searchReady++);
    // A backup was put back (just before "reload"): nothing known of the notes before counts.
    this.api.onEvent("restored", () => this.restoredNow());
    this.api.onEvent("reload", () => void this.reload());
    // Results worked out after a change that isn't the vault's own (a tick, the day turned).
    // And the pages that say the new name of a thing renamed.
    this.api.onEvent("vault-changed", (p) => this.vaultChanged(p as VaultNews));
    // Notes' pictures seen failing are tried again after a restore and when the window shows
    // again (a drive plugged back meanwhile): calmly, each once (thumbs.svelte.ts).
    const retry = () => void thumbs.retry((path) => this.api.fileSrc(path));
    this.api.onEvent("reload", retry);
    document.addEventListener("visibilitychange", () => !document.hidden && retry());
    // The automatic backup didn't work (once, until one works again): never a silent failure.
    this.api.onEvent("backup-failed", (e) => this.showToast(() => tr("Today’s backup didn’t work: {error}. Settings › Your notes", { error: String(e) }), undefined, 12_000));
    setInterval(() => {
      this.now = new Date();
      this.applyClock(false);
    }, 20_000);
  }

  /** The notes read again: at the start, after a restore, and mid-session (a save that failed, an
   * Undo half done, the quick dump bar's new Inbox, an import). `tidy`: also take out of the
   * settings what names things that are gone, only where no Undo step can bring them back (the
   * start, after a restore: its caller clears the history first). */
  async reload({ tidy = false }: { tidy?: boolean } = {}) {
    // (At the start, and after a restore when Rust's own word of it wasn't heard.)
    if (tidy && !this.#restoredHeard) this.turns.restored();
    if (tidy) this.#restoredHeard = false;
    const all = await this.api.loadAll();
    // (What is read again as it was stays the very same object: only what changed is redrawn.)
    // (And what was changed since they were asked for stays: turns.ts.)
    this.turns.as(
      all,
      () => {
        this.notes = keepRows(this.notes, all.notes);
        this.items = keepRows(this.items, all.items);
        this.pictures = keepRows(this.pictures, all.pictures ?? []);
        this.doneLog = keepRows(this.doneLog, all.done_log ?? []);
        this.places = keepRows(this.places, all.places ?? []);
        this.pages = keepBy(this.pages, all.pages ?? [], (p) => p.address);
        this.readVault(all);
      },
      "whole",
    );
    this.placesRead = all.places_read !== false;
    this.readTrashClock(all.settings);
    // (The walls' rows too; kept as they are when the walls couldn't be read: wall.svelte.ts.)
    // (At the start and after a restore, the note moves' wall changes held while the walls
    // couldn't be read are the file's own, never those of the file before: W1c extra round, M2.)
    wall.load(all.wall_items, all.wall_links, all.walls_read !== false, tidy ? { held: all.settings.wall_held } : undefined);
    thumbs.fill(this.api, this.pictures);
    const settings = $state.snapshot(this.settings);
    const read = this.turns.settingsRead(all, settings, all.settings);
    if (!sameValue(settings, read)) this.settings = read;
    // (Words kept for a field that closed on them: the file's own, at the start and after a restore.)
    if (tidy) openKept(all.settings.kept_words, (v) => void this.setSetting("kept_words", v).catch(() => {}), { note: (id) => this.notes.some((n) => n.id === id), task: (id) => this.items.some((x) => x.id === id) });
    i18n.choice = readChoice(all.settings.language);
    i18n.hour12 = isHour12(all.settings.clock);
    document.documentElement.lang = i18n.lang;
    // The Inbox was a card on the board until 1.0: its places in the board's saved columns go.
    const steps = dropNotesFromSteps(this.settings.board_steps as SavedSteps | undefined, [...this.inboxIds]);
    if (steps) await this.setSetting("board_steps", steps);
    // The Wall's settings of boards and threads that are gone go, at the start and after a restore
    // only (mid-session, an Undo may bring them back; never as a view shows: wall.svelte.ts
    // `pruneSettings`).
    if (tidy) await wall.pruneSettings();
    // (The saved columns of boards and folders that are gone go at the start, in the backend,
    // against every place in the file, look.rs `prune_board_steps`: one the board couldn't read
    // keeps its columns.)
  }

  /** Rust's "restored" was heard, the notes not read whole since. */
  #restoredHeard = false;
  /** A backup was put back: the steps recorded and the answers asked before are of other notes. */
  private restoredNow() {
    this.turns.restored();
    this.history.clear();
    this.#restoredHeard = true;
  }

  get backend() {
    return this.api;
  }

  noteOf(it: Item): Note | undefined {
    return this.notes.find((n) => n.id === it.note_id);
  }

  private replaceNote(n: Note) {
    this.notes = this.notes.map((x) => (x.id === n.id ? n : x));
  }

  // ---- What reads only some of the notes' fields (last smoothness round, store) ----
  // Each is written when the notes are (their setter), in the same step, and given anew only when
  // what it holds changed: a fold, a colour, a paper or a note's size wakes none of their readers
  // (a `$derived` over the notes made a new Set at every write, waking every line that asked
  // whether its note is an Inbox).

  /** The notes as the Calendar reads them (agenda.ts: the lines' note, its name, colour and place;
   * the tree's counts; the timed tasks): the same list while none of `CALENDAR_NOTE_KEYS` changed.
   * Its notes may be older copies, the same in those fields. */
  #calendarNotes = $state.raw<Note[]>([]);
  /** The archived notes' ids (what rings: `ringing`). */
  #archivedIds = $state.raw<ReadonlySet<number>>(new Set());
  /** One cell per note: `noteById`. */
  readonly #noteCells = new KeyedCells<Note>();

  /** The note with this id as it is now (undefined: none), waking only when THIS note changes. */
  noteById(id: number): Note | undefined {
    return this.#noteCells.get(id);
  }

  /** The notes just written (`notes`' setter): what reads only some of their fields, given anew
   * where that changed. */
  private notesWritten(next: Note[]) {
    this.#noteCells.replace(next);
    if (!sameIn(this.#calendarNotes, next, CALENDAR_NOTE_KEYS)) this.#calendarNotes = next;
    const inbox = new Set(firstInboxes(next).values());
    if (!sameSet(this.#inboxIds, inbox)) this.#inboxIds = inbox;
    const spaces = new Map(next.map((n) => [n.id, n.space]));
    if (!sameMap(this.#spaceOfNote, spaces)) this.#spaceOfNote = spaces;
    const last = new Set(next.flatMap((n) => (n.done_last ? [n.id] : [])));
    if (!sameSet(this.#doneLastIds, last)) this.#doneLastIds = last;
    const archived = new Set(next.flatMap((n) => (n.archived ? [n.id] : [])));
    if (!sameSet(this.#archivedIds, archived)) this.#archivedIds = archived;
  }
  /** A line's history, all of it. */
  private setLog(itemId: number, rows: Done[]) {
    this.doneLog = [...this.doneLog.filter((r) => r.item_id !== itemId), ...rows].sort((a, b) => a.done_at - b.done_at || a.id - b.id);
  }

  /** The history a tick or an untick makes, shown at once (the backend's own comes a moment
   * later: `done-log`). Returns the id of the time a tick shows (null: none). */
  private logTick(before: Item | undefined, after: Item): number | null {
    if (!before || after.kind !== "task" || !(after.repeat ?? before.repeat)) return null;
    if (before.done_at == null && after.done_at != null) {
      const id = -(++this.provisional);
      this.doneLog = [...this.doneLog, { id, item_id: after.id, due_at: before.due_at, done_at: after.done_at }];
      return id;
    }
    if (before.done_at != null && after.done_at == null) this.doneLog = this.doneLog.filter((r) => !(r.item_id === after.id && r.done_at === before.done_at));
    return null;
  }
  private provisional = 0;

  /** A line's history (oldest first). */
  logOf(itemId: number): Done[] {
    return this.doneLog.filter((r) => r.item_id === itemId);
  }

  private replaceItem(i: Item) {
    this.items = this.items.map((x) => (x.id === i.id ? i : x));
  }
  upsertItem(i: Item) {
    if (this.items.some((x) => x.id === i.id)) this.replaceItem(i);
    else this.items = [...this.items, i];
  }

  async setView(v: SpaceView) {
    this.view = v;
    this.banner = null;
    await this.setSetting("view", v);
  }

  async setSetting(key: string, value: unknown) {
    // (A plain copy for the backend: a value made from the settings, like the board's saved
    // columns, may still hold their live objects.)
    value = $state.snapshot(value);
    // (Written in place: only what reads this one setting wakes. A new settings object woke every
    // reader of any setting at each write: the look back's measure, the Calendar's names, the
    // note size's readers. App audit speed M7, fixer F.)
    this.turns.setting(key, $state.snapshot(this.settings[key]), value);
    this.settings[key] = value;
    await this.api.setSetting(key, value);
  }

  // ---- Changes of the vault (vault.rs, kinds.rs): asked, taken in whole, one Undo step ----

  /** One change of the vault, from a menu, a drag or a key: what is being written is saved, the
   * change asked, what it changed taken in at once (`tookIn`) with the notes' rows on their walls,
   * and one Undo step recorded under `label`, its Undo and Redo through `vaultUndo`. Its answer;
   * null: refused, and said, with nothing changed. `leaves`: notes that go out of sight, their cards
   * fading first (an open page of theirs is saved and closed before the change is asked). */
  async vaultDo<T extends VaultChanged>(label: HistoryStep["label"], change: () => Promise<VaultAnswer<T>>, o: VaultMoves = {}): Promise<T | null> {
    return this.vaultWhole((record, asked) =>
      this.vaultStep(label, change, o, asked).then((done) => {
        if (done?.step) record(done.step);
        return done?.answer ?? null;
      }),
    );
  }

  /** The changes of the vault, one whole change after another. */
  #line: Promise<unknown> | null = null;
  /** The one under way, whole: what it has named so far, and its end. */
  #whole: WholeChange | null = null;
  /** A change of the vault as one, however many questions it is made of ("Books" put away: its notes to
   * the Inbox, then the board): no other one between two of them, nor a move of what it names. */
  private async vaultWhole<T>(run: (record: (step: HistoryStep) => void, asked: () => void) => Promise<T>): Promise<T> {
    const before = this.#line;
    let end = () => {};
    const over = new Promise<void>((ok) => (end = ok));
    this.#line = over;
    let whole: WholeChange | null = null;
    try {
      // (A few seconds at most, as `settleWrites`: one that hangs never holds the next for good.)
      if (before) await Promise.race([before, new Promise((ok) => setTimeout(ok, 3000))]);
      whole = this.#whole = { notes: new Set(), places: new Set(), over, soon: null, asked: () => {} };
      this.askingSoon();
      return await this.stepPlace(run, true);
    } finally {
      whole?.asked();
      if (this.#whole === whole) this.#whole = null;
      if (this.#line === over) this.#line = null;
      end();
    }
  }

  /** The change of the vault under way: its answer, the notes it names once it has come, and the
   * moment it shows. */
  #vault: { answer: Promise<unknown>; notes: ReadonlySet<number>; places: ReadonlySet<number>; shown: Promise<unknown> } | null = null;
  /** Before a note is moved or put away: a change of the vault that is moving it already is seen first
   * (where it goes from depends on it). Any other note: nothing to wait for but the answer that says
   * which ones it names. Whether it was put away by it: it is in the Archive or the Trash by now. */
  private async movingNow(note: Note): Promise<boolean> {
    const was = this.noteById(note.id)?.archived;
    const all = this.#whole;
    // (One about to be asked comes before this move: it may make this very note a board, which goes to
    // the other space with it.)
    if (!this.#vault && all?.soon) await all.soon;
    const v = this.#vault;
    if (v) {
      await v.answer;
      if (v.notes.has(note.id)) await v.shown;
    }
    if (all?.notes.has(note.id)) await all.over;
    return !was && !!this.noteById(note.id)?.archived;
  }
  /** The same for a board, before it is renamed, moved or deleted. */
  private async boardGoing(place: number): Promise<boolean> {
    const was = this.shown.has(place);
    const all = this.#whole;
    if (!this.#vault && all?.soon) await all.soon;
    const v = this.#vault;
    if (v) {
      await v.answer;
      if (v.places.has(place)) await v.shown;
    }
    if (all?.places.has(place)) await all.over;
    return was && !this.shown.has(place);
  }
  /** The change under way is about to ask a question: a move asked meanwhile waits for it (`movingNow`). */
  private askingSoon() {
    const w = this.#whole;
    if (!w || w.soon) return;
    w.soon = new Promise<void>(
      (ok) =>
        (w.asked = () => {
          w.soon = null;
          w.asked = () => {};
          ok();
        }),
    );
  }
  /** A question of the vault asked, its answer handled by `take` (`movingNow`). */
  private async vaultAsk<T extends VaultChanged, R>(ask: Promise<VaultAnswer<T>>, take: (a: VaultAnswer<T>) => Promise<R>): Promise<R> {
    let shown = () => {};
    const v = { answer: ask.catch(() => {}), notes: new Set<number>() as ReadonlySet<number>, places: new Set<number>() as ReadonlySet<number>, shown: new Promise<void>((ok) => (shown = ok)) };
    this.#vault = v;
    this.#whole?.asked();
    try {
      const a = await ask;
      if (a.ok) {
        v.notes = new Set([...a.notes.map((n) => n.id), ...a.gone_notes, ...a.things.flatMap((t) => t.note_id ?? [])]);
        v.places = new Set(a.things.flatMap((t) => t.place_id ?? []));
        for (const id of v.notes) this.#whole?.notes.add(id);
        for (const id of v.places) this.#whole?.places.add(id);
      }
      return await take(a);
    } finally {
      if (this.#vault === v) this.#vault = null;
      shown();
    }
  }

  /** The same, its step given and not recorded: one part of a change made of several. */
  private async vaultStep<T extends VaultChanged>(label: HistoryStep["label"], change: () => Promise<VaultAnswer<T>>, o: VaultMoves = {}, asked?: () => void): Promise<{ answer: T; step: HistoryStep | null } | null> {
    // (What is on its way first, then this one counted as under way: an Undo pressed meanwhile
    // waits for it, and takes it back.)
    this.askingSoon();
    await this.settleWrites();
    return this.track(this.vaultChange(label, change, o, asked));
  }

  /** Several changes of the vault as ONE step, in order. One refused (said): those before it are
   * taken back, nothing left half done. Their answers; null: nothing changed. */
  async vaultAll(label: HistoryStep["label"], parts: readonly { change: () => Promise<VaultAnswer<VaultChanged>>; o?: VaultMoves }[]): Promise<VaultChanged[] | null> {
    return this.vaultWhole(async (record, asked) => {
      const steps: HistoryStep[] = [];
      const answers: VaultChanged[] = [];
      for (const p of parts) {
        const done = await this.vaultStep(label, p.change, p.o, asked).catch(() => null);
        if (!done) {
          for (const step of steps.reverse()) await step.undo();
          return null;
        }
        if (done.step) steps.push(done.step);
        answers.push(done.answer);
      }
      if (steps.length) record(steps.length === 1 ? steps[0] : joined(label, steps));
      return answers;
    });
  }

  private async vaultChange<T extends VaultChanged>(label: HistoryStep["label"], change: () => Promise<VaultAnswer<T>>, o: VaultMoves, asked?: () => void): Promise<{ answer: T; step: HistoryStep | null } | null> {
    const leaves = o.leaves ?? [];
    await this.pageKept(leaves);
    asked?.();
    return this.vaultAsk(change(), (a) => this.vaultTaken(label, a, leaves, o));
  }
  private async vaultTaken<T extends VaultChanged>(label: HistoryStep["label"], a: VaultAnswer<T>, leaves: readonly number[], o: VaultMoves): Promise<{ answer: T; step: HistoryStep | null } | null> {
    if (!a.ok) {
      this.sayRefusal(a);
      return null;
    }
    // (Already so: an answer, with nothing to take back.)
    if (!a.undo) {
      await this.tookIn(a);
      return { answer: a, step: null };
    }
    /** The step that goes the other way now: the last answer's. */
    let next = a.undo;
    /** The views it took to another place: put back there by its Undo. */
    let views: ViewsLeft = new Map();
    /** An answer on the board: the cards that leave fade first (all of them together), then
     * everything changes in one tick, its walls with it, and those that come settle in. Its walls
     * refused: the vault's half is put back too, all or nothing, and the refusal goes on. */
    const take = async (c: VaultChanged, walls: () => Promise<void>, gone: readonly number[] = []) => {
      next = c.undo ?? next;
      const moved = this.cardsMoved(c);
      const leaving = moved.leaving.filter((id) => !gone.includes(id));
      if (leaving.length) {
        // (What is done meanwhile shows at once, and stays: turns.ts.)
        const shows = this.turns.hold(
          c,
          { notes: c.notes, things: c.things, places: c.places ?? [], pages: c.pages, kinds: c.kinds, fields: c.fields },
          { notes: c.gone_notes, things: c.gone_things, pages: c.gone_pages },
        );
        await this.leaveBoard(leaving).catch(() => {});
        shows();
      }
      if (moved.coming.length) {
        // (Under a view, they settle in once the board shows again.)
        if (!this.over) this.arriveAfter = 200;
        this.arriving = [...this.arriving.filter((id) => !moved.coming.includes(id)), ...moved.coming];
      }
      const shown = this.shown;
      const inboxes = this.tookIn(c);
      views = this.viewsFollow(shown, views, o.to);
      try {
        await walls();
      } catch (e) {
        const b = await this.api.vaultUndo(next);
        if (!b.ok) throw e;
        next = b.undo ?? next;
        const now = this.shown;
        await this.tookIn(b);
        views = this.viewsFollow(now, views);
        throw new KeptStep(e, false);
      }
      await inboxes;
    };
    const homes = this.homesOf(a.notes);
    let also: Also = NOTHING_MOVED;
    try {
      await take(a, () => (also = this.wallsWith(homes)).run(), o.left);
    } catch {
      // (Said already, as any save refused is: backend.ts `guardWrites`.)
      return null;
    }
    const way = (walls: () => Promise<void>, going: readonly number[]) => async () => {
      await this.pageKept(going);
      await this.vaultAsk(this.api.vaultUndo(next), async (b) => {
        if (!b.ok) throw new KeptStep(new VaultRefused(b), false);
        await take(b, walls);
      });
    };
    return { answer: a, step: { label, undo: way(() => also.back(), o.comes ?? []), redo: way(() => also.run(), leaves) } };
  }

  /** Which cards leave the board shown, and which come onto it, with a change about to be taken in.
   * None when the board itself goes or comes: that is one movement, the board's, never each of its
   * cards' as well. */
  private cardsMoved(c: VaultChanged): { leaving: number[]; coming: number[] } {
    const none = { leaving: [], coming: [] };
    const open = this.openPlace;
    if (open && open.kind !== "board") return none;
    const places = c.places ?? this.places;
    const shown = c.places ? shownIds(places) : this.shown;
    const boards = new Map(places.filter((p) => p.kind === "board" && shown.has(p.id)).map((p) => [p.id, p.space] as const));
    if (open && !boards.has(open.id)) return none;
    const notes = withRows(this.notes, c.notes, (n) => n.id, new Set(c.gone_notes));
    const { own, waits } = this.ownAndWaits(withRows(this.#things, c.things, (t) => t.address, new Set(c.gone_things)));
    const inboxes = new Set(firstInboxes(notes).values());
    const on = new Set<number>();
    for (const n of notes) {
      if (n.archived || inMemory(n.id) || inboxes.has(n.id) || (this.view !== "all" && n.space !== this.view)) continue;
      const w = whereIs(n, { boards, own, waits, inboxes });
      if (open ? w.at === "board" && w.id === open.id : w.at === "main") on.add(n.id);
    }
    const now = new Set(this.boardNotes.filter((n) => !inMemory(n.id)).map((n) => n.id));
    return { leaving: [...now].filter((id) => !on.has(id)), coming: [...on].filter((id) => !now.has(id)) };
  }

  /** The views whose board a change took away (`was`: what showed before it) go to the nearest
   * folder above it, or to `to`; those the same step took elsewhere before, and still there, come
   * back when their board shows again. What moved. */
  private viewsFollow(was: ReadonlySet<number>, left: ViewsLeft, to?: number | null): ViewsLeft {
    const out: ViewsLeft = new Map();
    const here = { ...this.here };
    for (const v of ["all", "work", "personal"] as const) {
      const id = here[v];
      const back = left.get(v);
      if (back && back.now === id && !was.has(back.was) && this.shown.has(back.was)) {
        here[v] = back.was;
        continue;
      }
      if (id == null || !was.has(id) || this.shown.has(id)) continue;
      const up = to !== undefined ? to : (pathOf(this.places, id).filter((p) => p.id !== id && this.shown.has(p.id)).at(-1)?.id ?? null);
      const there = up == null ? undefined : this.places.find((p) => p.id === up && this.shown.has(p.id) && (v === "all" || p.space === v));
      here[v] = there?.id ?? null;
      out.set(v, { was: id, now: here[v] });
      // (A reminder's banner about the board that went; one whose Back was it goes where the view went.)
      const b = this.banner;
      if (b && b.at === id) this.banner = null;
      else if (b && b.prev === id) this.banner = { ...b, prev: here[v] };
    }
    if (!sameValue(here, this.here)) this.here = here;
    return out;
  }

  /** Before a change of the vault: the page of a note about to leave is saved and closed; any other
   * page showing is saved as it is. */
  private async pageKept(leaves: readonly number[]) {
    await this.pageLeaves(leaves);
    if (page.open) await page.flushWriting({ id: 0, wait: false }, this.api);
    // (One beside the board, or on a Wall, too.)
    await desk.settle();
  }

  /** Before a note leaves the board by itself: what is written in it is saved, a step before its own (so
   * before that one has its place: `stepPlace`). Its page nowhere on screen: nothing to wait for. Audit
   * 2, D7. */
  private pageWritten(note: number): Promise<void> | null {
    return desk.pageOf({ note }) ? desk.settle() : null;
  }

  /** A refusal said in its words. */
  private sayRefusal(r: VaultRefusal) {
    if (vaultWords(r)) this.showToast(() => vaultWords(r), undefined, 6500);
  }

  /** What a change of the vault changed, taken in whole and at once, whoever asked for it (its Undo
   * too): the rows it names, whole, and nothing else; every other row stays the same object. The
   * promise: a space whose Inbox went has one again. (Its walls are the caller's: `vaultDo`.) */
  async tookIn(c: VaultChanged): Promise<void> {
    const had = savedInboxes(this.notes);
    const gone = new Set(c.gone_notes);
    const away = (id: number) => gone.has(id) || c.notes.some((n) => n.id === id && n.archived);
    // (As of when it was asked: what was made or changed since stays, turns.ts.)
    if (c.places) this.turns.as(c, () => (this.places = keepRows(this.places, c.places!)), "part");
    this.turns.as(c, () => {
      if (c.things.length || c.gone_things.length) {
        this.things = withRows(this.things, c.things, (t) => t.address, new Set(c.gone_things));
        this.readTrash();
        // (Just put in the Trash: its days are counted from no earlier than that.)
        for (const t of c.things) if (t.away === "trash") this.trashClock = Math.max(this.trashClock, t.away_at ?? 0);
      }
      this.notes = withRows(this.notes, c.notes, (n) => n.id, gone);
      if (gone.size) {
        this.items = this.items.filter((x) => !gone.has(x.note_id));
        this.pictures = this.pictures.filter((x) => !gone.has(x.note_id));
        this.pagesGone(gone);
      }
      this.pages = withRows(this.pages, c.pages, (p) => p.address, new Set(c.gone_pages));
      this.kinds = withRows(this.kinds, c.kinds, (k) => k.id);
      this.fields = withRows(this.fields, c.fields, (f) => f.id);
    });
    for (const [key, set] of Object.entries(c.settings)) {
      const was = $state.snapshot(this.settings[key]);
      const value = this.turns.settingTaken(c, key, was, set);
      if (!sameValue(was, value)) this.settings[key] = value;
    }
    // (A board just made of a note renamed meanwhile has its new name.)
    for (const t of c.things) {
      const own = t.place_id != null && t.note_id != null && this.turns.later(c, "notes", t.note_id, "title") ? this.noteById(t.note_id) : undefined;
      if (own) this.boardNamed(own);
    }
    // (The keyboard, or the page open, on a note that isn't there to see any more.)
    if (this.focus && away(this.focus.note)) this.focus = null;
    void page.leaveThese(away);
    if (c.pages.length) desk.wrote(c.pages);
    if (c.rows.length || c.results.length) this.tellVault({ rows: c.rows, results: c.results, all: false });
    await this.keepInboxes(had);
  }

  /** A board's own note, just made by its first words, task or kind. */
  private tookMade(place: number, m: PlaceMade) {
    // (The two have one name from now on: a board called "Inbox" is "Inbox (2)", as its note has to
    // be, vault.rs `own_note`.)
    const p = this.places.find((x) => x.id === place);
    if (p && p.name !== titled(p.name)) this.putPlace({ ...p, name: titled(p.name) });
    this.things = withRows(this.things, [m.thing], (t) => t.address);
    this.notes = withRows(this.notes, [m.note], (n) => n.id);
    desk.made(place, m.note.id);
  }

  /** The wall each of these notes is at home on now, while it is live. */
  private homesOf(notes: readonly Pick<Note, "id">[]): Map<number, string | null> {
    const out = new Map<number, string | null>();
    for (const { id } of notes) {
      const n = this.notes.find((x) => x.id === id);
      // (None while it waits in the Inbox: its row leaves the wall it was on, as for any move.)
      if (n && !n.archived && !this.inboxIds.has(id)) out.set(id, wall.homeOf(n));
    }
    return out;
  }
  /** Their rows on those walls, moved as the notes were. (A note put away, or put back, keeps its
   * rows: it shows there again as it was.) */
  private wallsWith(homes: ReadonlyMap<number, string | null>): Also {
    const now = this.homesOf([...homes.keys()].map((id) => ({ id })));
    return wall.notesMoved([...homes].flatMap(([id, from]) => (!now.has(id) || now.get(id) === from ? [] : [{ id, from, to: now.get(id)! }])));
  }

  /** The pages that say something else since a rename, by address: those told last ("Linked from" asks
   * again for a sentence of one of them). */
  saidAgain = $state.raw<ReadonlySet<string>>(new Set());
  private vaultChanged(news: VaultNews) {
    if (news.pages?.length) this.pagesSaid(news.pages);
    if (news.all || news.results.length) this.tellVault({ rows: [], ...news });
  }
  /** Things were renamed: the pages that link to them say so, on their cards too (Rust's said.rs). Nobody
   * wrote in them: only their words change, and never those of a later writing. */
  private pagesSaid(list: readonly PageSaid[]) {
    const by = new Map(list.map((p) => [p.address, p]));
    const says = (p: PageInfo): PageInfo => {
      const s = by.get(p.address);
      return !s || s.rev < p.rev || (s.summary === p.summary && s.holds === p.holds) ? p : { ...p, summary: s.summary, holds: s.holds };
    };
    if (this.pages.some((p) => says(p) !== p)) this.pages = this.pages.map(says);
    this.saidAgain = new Set(by.keys());
  }

  #heard = new Set<(news: VaultHeard) => void>();
  /** `hear` is told of every detail changed and every result worked out again, until the function
   * returned is called: a list, a card, a page's details (each reads its own as it opens:
   * `backend.listRows`, `backend.detailsOf`). */
  onVaultNews(hear: (news: VaultHeard) => void): () => void {
    this.#heard.add(hear);
    return () => void this.#heard.delete(hear);
  }
  private tellVault(news: VaultHeard) {
    for (const hear of [...this.#heard]) hear(news);
  }

  /** Notes sent to a board, a main board, the Inbox, or (a board's own note) home, as one step. A
   * card that stands for a board takes the board along to the other space. `left`: cards gone from
   * the board already (a drop). False: refused, and said.
   * (Nothing is said when it is done: the caller's toast names where they went.) */
  async moveHome(notes: readonly number[], home: Home, label: HistoryStep["label"], left?: readonly number[]): Promise<boolean> {
    const ids = notes.filter((id) => !inMemory(id));
    if (!ids.length) return false;
    return !!(await this.vaultDo(label, () => this.api.setHome(ids, home), { left }));
  }

  /** What saving a note (`updateNote`, `setNoteBoard`) says of its mark, as Rust has it (vault.rs
   * `note_saved`): given a board, it waits no more; live, it is in no Archive nor Trash. `turn`: the
   * save's (turns.ts). */
  private marksFollow(n: Note, turn: number | undefined) {
    const t = this.thingOfNote(n.id);
    if (!t || t.place_id != null) return;
    const live = !n.archived && (t.away === "archive" || t.away === "trash");
    if (!(n.board_id != null && t.waiting) && !live) return;
    this.turns.as(turn, () => {
      this.things = withRows(this.things, [{ ...t, ...(n.board_id != null ? { waiting: false } : {}), ...(live ? { away: null, away_at: null, away_with: null } : {}) }], (x) => x.address);
      if (live) this.readTrash();
    });
  }

  /** The lasting address of a note or a board, made when it has none (a link to it). Null: refused,
   * and said (the Inbox, a folder, something gone). */
  async addressOf(of: Ref): Promise<string | null> {
    const t = this.thingOf(of);
    if (t && t.away !== "gone") return t.address;
    const a = await this.api.addressFor(of);
    if (!a.ok) {
      this.sayRefusal(a);
      return null;
    }
    this.things = withRows(this.things, [a.thing], (x) => x.address);
    return a.thing.address;
  }

  /** A line's link set (it takes the place of the one it had) or taken off (null), as one step. */
  async setLineLink(item: number, to: string | null, label: HistoryStep["label"]): Promise<boolean> {
    if (inMemory(item)) return false;
    const set = async (dst: string | null) => {
      const a = await this.api.lineLinkSet(item, dst);
      if (a.ok) this.turns.as(a, () => (this.lineLinks = a.link ? withRows(this.lineLinks, [a.link], (l) => l.item_id) : withRows(this.lineLinks, [], (l) => l.item_id, new Set([item]))));
      return a;
    };
    return this.stepPlace(async (record) => {
      const a = await set(to);
      if (!a.ok) {
        this.sayRefusal(a);
        return false;
      }
      const [was, now] = [a.was?.dst ?? null, a.link?.dst ?? null];
      if (was === now) return true;
      const way = (dst: string | null) => async () => {
        const b = await set(dst);
        if (!b.ok) throw new KeptStep(new VaultRefused(b), false);
      };
      record({ label, undo: way(was), redo: way(now) });
      return true;
    });
  }

  /** A line on a board's own note ("+ Task" on its page), read as "+ Add" reads it, that note made
   * with it when the board has none. Its Undo takes the line alone. */
  async placeLine(place: number, raw: string, kind: Kind): Promise<Item | null> {
    const own = this.thingOfPlace(place)?.note_id;
    if (own != null) return this.addLine(own, raw, kind);
    const p = parseCapture(raw, kind, new Date(), { tags: false });
    if (!p.text) return null;
    return this.stepPlace((record) => this.placeLined(place, p, kind, record));
  }
  private async placeLined(place: number, p: Parsed, kind: Kind, record: (step: HistoryStep) => void): Promise<Item | null> {
    const a = await this.api.placeItem(place, { kind, text: p.text, dueAt: p.due ? p.due.getTime() : null, alarm: p.deadline && p.due ? "deadline" : "reminder" });
    if (!a.ok) {
      this.sayRefusal(a);
      return null;
    }
    if (a.made) this.tookMade(place, a.made);
    this.items = [...this.items, a.item];
    const it = p.repeat && kind === "task" ? await this.putItem({ ...a.item, repeat: p.repeat }, null) : a.item;
    this.recordAdded(it, kind === "task" ? "Task added" : "Idea added", record);
    return it;
  }

  /** A note or a board was opened, kept for Recent. (Never the Inbox nor a folder: nothing.) */
  async opened(of: Ref): Promise<void> {
    if (("note" in of && this.inboxIds.has(of.note)) || ("place" in of && !this.boardSpaces.has(of.place))) return;
    if ((await this.addressOf(of)) == null) return;
    const m = await this.api.markOpened(of);
    if (m) this.marks = withRows(this.marks, [m], (x) => x.address);
  }
  /** Pinned at this place among the pinned (null: not any more). No Undo step: pressed again, it is
   * taken back. */
  async pin(of: Ref, at: number | null): Promise<boolean> {
    const a = await this.api.setPin(of, at);
    if (!a.ok) {
      this.sayRefusal(a);
      return false;
    }
    this.things = withRows(this.things, [a.thing], (x) => x.address);
    this.marks = withRows(this.marks, [a.mark], (x) => x.address);
    return true;
  }

  // ---- Writing on notes (lib/page.svelte.ts, components/page, src/lib/writing) ----

  /** A note's page, writing and all (null: nothing written yet). */
  readPage(note: number): Promise<PageRead | null> {
    return this.api.pageRead(note);
  }

  /** Saves a page through Rust's door (pages.rs `save`): only at the revision it was read at
   * (`baseRev`; 0 for a first save). Kept: `pages` gets its first words and what it holds. A
   * refusal is an answer: the page view keeps what was typed under "Not saved". (The page view
   * saves through here, its writing host's `put` too, so `pages` is always in step.) */
  async savePage(note: number, baseRev: number, doc: string): Promise<SaveAnswer> {
    const a = await this.api.pageSave(note, baseRev, doc);
    if (a.ok) {
      this.pageSaved(a.info);
      desk.saved({ note }, a.info, doc);
    }
    return a;
  }

  /** A board's page (null: nothing written). */
  readPlacePage(place: number): Promise<PageRead | null> {
    return this.api.pageReadPlace(place);
  }
  /** Its save: the first words make the board's own note, which comes with the answer and is known
   * from then on (`thingOfPlace`). */
  async savePlacePage(place: number, baseRev: number, doc: string): Promise<PlaceSaveAnswer> {
    const a = await this.api.pageSavePlace(place, baseRev, doc);
    if (a.ok) {
      if (a.made) this.tookMade(place, a.made);
      this.pageSaved(a.info);
      desk.saved({ note: a.info.note }, a.info, doc);
    }
    return a;
  }

  /** A page's first words and what it holds, as just saved. (Nothing ever written: it is known only
   * while it has a kind or details.) */
  private pageSaved(info: PageInfo) {
    const rest = this.pages.filter((p) => p.note !== info.note);
    this.pages = info.rev > 0 || info.kind != null || info.details > 0 ? [...rest, info] : rest;
  }

  /** Pages off the board's list: their notes deleted, with a page that held nothing (dropped
   * with them) or for good (kept aside by Rust until an Undo puts them back). */
  private pagesGone(ids: ReadonlySet<number>) {
    if (this.pages.some((p) => ids.has(p.note))) this.pages = this.pages.filter((p) => !ids.has(p.note));
  }

  /** Whether a note's page holds something: then removing the note never removes it (the Trash). */
  written(note: number | Pick<Note, "id">): boolean {
    return (this.pageOf(note)?.holds ?? 0) > 0;
  }

  /** Whether a note holds what is never removed with it: writing, filled details, or what it is ("a
   * Book"). Taking its making back then puts it in the Trash (vault.rs `kept`). */
  kept(note: number | Pick<Note, "id">): boolean {
    const p = this.pageOf(note);
    return !!p && (p.holds > 0 || p.details > 0 || p.kind != null);
  }

  /** Where a note is put away: in the Trash, in the Archive, or not ("": Search's folded line). */
  awayOf(note: number): Away {
    if (this.#trash.has(note)) return "trash";
    return this.notes.find((n) => n.id === note)?.archived ? "archive" : "";
  }

  /** The words found in the writing (Rust's index, search.rs: beginnings of words, accents, œ and
   * æ folded), live notes first, then the Archive's, then the Trash's. Nothing when the index
   * can't be read (it is rebuilt: "search-ready" bumps `searchReady`). */
  searchWriting(query: string, limit = 30): Promise<WritingHit[]> {
    return this.api.searchWriting(query, limit).catch(() => [] as WritingHit[]);
  }
  /** Counts each time the search index was rebuilt (Search asks again). */
  searchReady = $state(0);

  #writingHost: WritingHost | null = null;
  /** The page view lends its writing while a page shows (B3): an Undo or Redo of that note's
   * writing goes through it. The function returned takes it back. */
  hostWriting(host: WritingHost): () => void {
    this.#writingHost = host;
    return () => {
      if (this.#writingHost === host) this.#writingHost = null;
    };
  }

  /** A page put back as it was (an Undo or Redo of writing; `from`: the page its step leaves): through
   * the open writing while that note's page shows, else the desk (one writer). Refused: the step is
   * kept (it can be tried again) and the refusal said. */
  private async putWriting(note: number, doc: string, from: string): Promise<void> {
    const host = this.#writingHost;
    // (Through the desk, whether it shows somewhere or not: drawn everywhere, and what the page holds
    // that neither side of the step has kept aside: audit 2, D2.)
    const a = await (host && host.note === note && page.open && page.noteId === note ? host.put(doc, from) : desk.put({ note }, doc, from));
    if (!a.ok) throw new KeptStep(refusedWords(a.why), false);
  }

  /** A spell of writing, once the writing is left, as one Undo step: "Writing" (D12). The page
   * view calls it when the writing is left (Esc, Back, a click outside it, the page closing),
   * once that spell's last save was answered: `before`, the page as it was when the writing was
   * entered (null: no page yet), `after`, as last saved. Undo saves `before` back, Redo `after`,
   * each at the revision saved then, through the open writing while that page shows. Nothing
   * changed: no step. (The older shape, an undo and a redo of the page view's own, still works.) */
  writingStep(spell: WritingSpell, place?: StepPlace): void;
  writingStep(undo: () => Promise<void>, redo: () => Promise<void>): void;
  writingStep(a: WritingSpell | (() => Promise<void>), b?: (() => Promise<void>) | StepPlace) {
    if (typeof a === "function") return void this.history.record({ label: "Writing", undo: a, redo: typeof b === "function" ? b : () => Promise.resolve() });
    const place = typeof b === "object" ? b : undefined;
    const { note, after, aside } = a;
    const before = a.before ?? JSON.stringify(emptyPage());
    if (before === after) return void (place && this.history.leave(place));
    this.history.record({
      label: "Writing",
      undo: async () => {
        const were = desk.unsavedOf({ note }).length;
        await this.putWriting(note, before, after);
        if (aside) desk.keepAgain({ note }, aside);
        // (Words the page held that aren't this step's, or were put back by it: said where they are.)
        if (desk.unsavedOf({ note }).length > were)
          this.#undoSays = { words: () => tr("Writing undone. The other words are on its page, under “Not saved”"), more: { label: () => tr("Open"), run: () => void page.openPage(note, "add") } };
      },
      redo: async () => {
        await this.putWriting(note, after, before);
        if (aside) desk.letGo({ note }, aside.id);
      },
    }, place);
  }

  /** A step's place in the list of Undo, taken now for one known later (a spell of writing, once its
   * words are saved): filled by `writingStep`, or given up (`givePlaceUp`). */
  takePlace(): StepPlace {
    return this.history.reserve();
  }
  givePlaceUp(place: StepPlace) {
    this.history.leave(place);
  }
  /** A change to a page from outside its editor (a tick on a Wall, a list sorted, a line sent to it):
   * its "Writing" step at its place in the list of Undo from the moment the change is made (`here`,
   * given to the desk: after the spell of writing it ends), recorded there once it is saved (`step`;
   * not recorded: the place is given up). */
  async writingPlaced<T>(run: (step: (spell: WritingSpell) => void, here: () => void) => Promise<T>): Promise<T> {
    let place: StepPlace | null = null;
    // (Made again, the page saved meanwhile elsewhere: its place is as of the last time.)
    const here = () => {
      if (place) this.givePlaceUp(place);
      place = this.takePlace();
    };
    try {
      return await run((spell) => (place ?? here(), this.writingStep(spell, place!)), here);
    } finally {
      if (place) this.givePlaceUp(place);
    }
  }

  /** "Make it a task" on a tick in the writing (D6), one Undo step: the task is made first, at the
   * end of the note's tasks (its words read as "+ Add" reads them); then the tick leaves the
   * writing (`tick.take`, the page view's own change, while the page shows; else `after` saved
   * through the door), so a stop between the two doubles it, never loses it. Undo puts the tick
   * back first, then takes the task out; Redo makes the task again, then takes the tick out. With
   * no `tick`, a task added as "+ Add" adds it. The page view ends its spell of writing (its
   * "Writing" step) before calling this, and the tick's leaving belongs to no spell. */
  async makeItTask(noteId: number, text: string, tick?: TickToTask): Promise<Item | null> {
    if (inMemory(noteId)) return null;
    const p = parseCapture(text, "task", new Date(), { tags: false });
    if (!p.text) return null;
    if (!tick) return this.createLine(noteId, p, "task");
    return this.stepPlace((record) => this.taskMade(noteId, p, tick, record));
  }
  private async taskMade(noteId: number, p: Parsed, tick: TickToTask, record: (step: HistoryStep) => void): Promise<Item> {
    const it = await this.makeLine(noteId, p, "task");
    // (What the tick linked to goes with the task, as the line's link. Rust keeps it while an Undo has
    // the line out, so its Redo finds it again. Not kept: the task is there all the same.)
    if (tick.thing) {
      const a = await this.api.lineLinkSet(it.id, tick.thing).catch(() => null);
      if (a?.ok && a.link) this.lineLinks = withRows(this.lineLinks, [a.link], (l) => l.item_id);
    }
    try {
      if (tick.take) await tick.take();
      else await this.putWriting(noteId, tick.after, tick.before);
    } catch (e) {
      // (The tick stays: the task is there twice, said, and its own step takes it out.)
      this.recordAdded(it, "Task added", record);
      this.saveFailed(e instanceof KeptStep ? e.reason : e);
      return it;
    }
    let kept: { items: Item[]; pictures: Picture[] } | null = null;
    record({
      label: "Made a task from the writing",
      undo: async () => {
        await this.putWriting(noteId, tick.before, tick.after);
        try {
          kept = this.snapshotItem(this.items.find((x) => x.id === it.id) ?? it);
          this.removeLocal(kept.items.map((x) => x.id));
          await this.api.deleteItem(it.id);
        } catch (e) {
          throw new KeptStep(e, true);
        }
      },
      redo: async () => {
        if (kept) await this.restoreAll([], kept.items, kept.pictures);
        try {
          await this.putWriting(noteId, tick.after, tick.before);
        } catch (e) {
          throw new KeptStep(e instanceof KeptStep ? e.reason : e, true);
        }
      },
    });
    return it;
  }

  /** What the next Undo's words are instead of its step's own (a new note's Undo that put it in
   * the Trash, its writing with it): said once. */
  #undoSays: { words: () => string; more?: Toast["more"] } | null = null;

  /** An Undo of a note's making, the note written in since: into the Trash with its writing
   * (removing a note never removes its writing, BUILD-PLAN-B Data), at the time it first went in
   * when undone again (`at`). Said so, with the way to it. Its time in the Trash. */
  private async madeToTrash(id: number, at: number | null): Promise<number> {
    if (this.focus?.note === id) this.focus = null;
    const done = await this.api.trashNotes([id], at);
    if (at == null) this.trashClock = Math.max(this.trashClock, done.at);
    const saved = new Map(done.notes.map((x) => [x.id, x]));
    this.notes = [...this.notes.map((x) => saved.get(x.id) ?? x), ...done.notes.filter((x) => !this.notes.some((n) => n.id === x.id))];
    this.turns.as(done, () => this.readThings(done.things), "part");
    this.madeTrashSaid(this.written(id));
    return at ?? done.at;
  }
  private madeTrashSaid(written = true) {
    this.#undoSays = { words: () => (written ? tr("Note in the Trash, with its writing") : tr("Note in the Trash, with its details")), more: { label: () => tr("See the Trash"), run: () => this.openArchive("board", "trash") } };
  }
  /** Its Redo: out of the Trash, back live on its board at its place. */
  private async madeFromTrash(id: number) {
    if (this.over) this.arriving = [...this.arriving.filter((x) => x !== id), id];
    await this.untrash([{ id, archived: false, archived_at: null }]);
  }
  /** A note's page showing, saved and closed before its note leaves (an Undo of its making, its
   * 30 days in the Trash over): its last words reach the door first, so a note just written in
   * goes to the Trash with them, never deleted with them, and no page is left showing over a note
   * that's gone (audit D3). Settles once the save is answered. */
  private pageLeaves(ids: readonly number[]): Promise<void> {
    return page.leaveThese((n) => ids.includes(n));
  }
  /** An Undo of a note's making with nothing written: deleted with what it holds (a page that
   * holds nothing goes with it). Rust's safety net may still send it to the Trash (its page held
   * something the board hadn't heard of): then the notes are read again, said, and true. */
  private async deleteMade(id: number): Promise<boolean> {
    const { trashed } = await this.api.deleteNote(id);
    if (!trashed) {
      this.pagesGone(new Set([id]));
      return false;
    }
    await this.reload();
    this.madeTrashSaid();
    return true;
  }

  // ---- The Calendar (CalendarView; calendarSettings.ts, agenda.ts) ----

  /** The Calendar: open or not, its layout, the day picked (its noon, ms; shared by its three
   * layouts, never saved: each opening starts on today). Opening it writes nothing; the layout is
   * saved only when someone switches it. */
  calendar = $state<{ open: boolean; layout: CalendarLayout; day: number }>({ open: false, layout: "agenda", day: 0 });

  openCalendar() {
    // (A page showing is saved, then closes: the Calendar takes the board's place. D11.)
    void page.leave();
    // (The board's keyboard place goes: the board waits under the Calendar, out of reach.)
    this.focus = null;
    this.calendarReturn = null;
    this.calendar = { open: true, layout: openLayout(this.settings), day: noonOf(this.now).getTime() };
  }
  closeCalendar() {
    if (!this.calendar.open) return;
    this.calendar = { ...this.calendar, open: false };
    // (App-wide fix round, time L1, owner's call: the Now card's Later… list, left open over the
    // Calendar, closes with it; here, every way the Calendar closes (a board picked in the tree,
    // "Show on its board", a note's path…), not Back alone. Last fix round, L1.)
    this.laterFor = null;
  }
  /** Closed and out of sight: its day goes back to today (the next opening starts there, nothing
   * left to redraw then). Whether it had another. */
  restCalendar(): boolean {
    // (Not while "Back to the calendar" is offered: it comes back to the day it was on.)
    if (this.calendar.open || this.calendarReturn || !this.calendar.day || this.calendar.day === noonOf(this.now).getTime()) return false;
    this.calendar = { ...this.calendar, day: 0 };
    return true;
  }
  /** The header's calendar button, the word "Next", the tree's Calendar row: open, or closed
   * again (the header's button only: the others open it). */
  toggleCalendar() {
    if (this.calendar.open) this.closeCalendar();
    else this.openCalendar();
  }
  /** The day picked (its noon, ms): today's before the Calendar was first opened (what its
   * rehearsal off the page shows, rehearse.ts). */
  get calendarDay(): number {
    return this.calendar.day || noonOf(this.now).getTime();
  }
  /** Agenda, Week or Month, by hand: remembered for "Opens on: the last one used", once the
   * switch's motion is over (its fade, CalendarView: a setting written in the click's own task
   * wakes every reader of the settings in the switch's first frame). Switched again meanwhile:
   * only the last one is written. */
  async setCalendarLayout(layout: CalendarLayout) {
    if (this.calendar.layout !== layout) this.calendar = { ...this.calendar, layout };
    if (layoutLast(this.settings) === layout) return;
    await new Promise((done) => setTimeout(done, LAYOUT_SAVE_MS));
    if (this.calendar.layout === layout && layoutLast(this.settings) !== layout) await this.setSetting("calendar_layout_last", layout);
  }
  /** The day picked (any time of it). */
  pickCalendarDay(d: Date | number) {
    const day = noonOf(d).getTime();
    if (this.calendar.day !== day) this.calendar = { ...this.calendar, day };
  }

  // Calendar K2b-a: a line or a note shown on its board from the Calendar, and the way back.
  /** "Back to the calendar" (CalendarReturn.svelte), offered once a line or a note was shown on
   * its board from the Calendar (a line's "Show on its board", a Search hit, a toast's Show): the
   * Calendar as it was (its layout, its day, its scroll), and where the board then showed (another
   * view or place showing since takes the offer away). */
  calendarReturn = $state.raw<CalendarReturn | null>(null);
  /** The Calendar's scroll (the view sets how it is read: calendarLines.svelte.ts). */
  calendarScroll: () => number = () => 0;
  /** A note to glow (and its line to light) once the board is back from under the Calendar (it
   * waits there out of sight: a glow then would be lost). */
  glowLater = $state.raw<{ note: number; line: number | null } | null>(null);
  /** The Calendar as it is now, to come back to (the view it shows too: a note shown in the other
   * space switches it). */
  private calendarHere(): Omit<CalendarReturn, "view" | "place"> {
    return { layout: this.calendar.layout, day: this.calendarDay, scroll: this.calendarScroll(), calendarView: this.view };
  }
  /** A line shown on its board (its menu's "Show on its board"): its space and its board show
   * UNDER the Calendar, which stays a moment (the board waiting there comes back at that place),
   * the Inbox opening for an Inbox line. The caller closes the Calendar next; the note glows and
   * its line lights once the board is back (`glowLater`). False: its note is gone. */
  showLine(it: Pick<Item, "id" | "note_id">): boolean {
    const n = this.notes.find((x) => x.id === it.note_id);
    if (!n) return false;
    const back = this.calendar.open ? this.calendarHere() : null;
    const away = this.view !== "all" && this.view !== n.space;
    if (away) {
      this.banner = null;
      void this.setView(n.space);
    }
    // (On no board, it waits in the Inbox or is a board's own: its page, over whatever board is
    // open, which stays.)
    if (!n.archived && this.onNoBoard(n)) {
      if (back) this.calendarReturn = { ...back, view: this.view, place: this.shownHere(this.view) };
      void page.openPage(n.id, "search");
      return true;
    }
    if (!this.inboxIds.has(n.id) && !n.archived && !this.visibleNotes.some((x) => x.id === n.id)) {
      this.banner = null;
      this.openAt(this.boardFor(n));
    }
    if (this.inboxIds.has(n.id)) {
      this.jumpToInbox(away);
    }
    // (Its note unfolds to show it, as for a reminder.)
    if (n.folded) void this.patchNote(n, { folded: false }, null);
    this.glowLater = { note: n.id, line: it.id };
    if (back) this.calendarReturn = { ...back, view: this.view, place: this.shownHere(this.view) };
    return true;
  }
  /** "Back to the calendar": it opens again as it was (its layout and day; the view puts its
   * scroll back: calendarLines.svelte.ts). What it comes back to (null: nothing offered). */
  backToCalendar(): CalendarReturn | null {
    const r = this.calendarReturn;
    if (!r) return null;
    this.focus = null;
    this.glowLater = null;
    // (In the view it was reading, its lines, filter and counts: a note shown in the other space
    // switched it, as that switch did.)
    if (r.calendarView !== this.view) {
      this.banner = null;
      void this.setView(r.calendarView);
    }
    this.calendar = { open: true, layout: r.layout, day: r.day };
    this.calendarReturn = null;
    return r;
  }

  /** What the Calendar shows in the view showing: every board (null), a saved filter's id, or
   * boards ticked unsaved. */
  calendarSelection = $derived.by((): Selection => selectionFor(this.settings, this.view));
  /** The boards it shows (keys; null: every board). The same set while its keys stay the same (a
   * setting written that changes nothing here leaves the Calendar's lines as they are). */
  calendarBoards = $derived.by(() => {
    const now = boardsOf(this.calendarSelection, calendarFilters(this.settings), this.places);
    const was = this.lastBoards;
    if (now && was && now.size === was.size && [...now].every((k) => was.has(k))) return was;
    return (this.lastBoards = now);
  });
  private lastBoards: Set<string> | null = null;
  /** Done tasks and repeats shown or not (their own values: a setting written that isn't theirs
   * never reaches the Calendar's lines). */
  private calendarShowDone = $derived(showDone(this.settings));
  private calendarShowRepeats = $derived(showRepeats(this.settings));
  private calendarDayStart = $derived(this.day.start);
  private calendarDayEnd = $derived(this.day.end);

  /** The Inboxes and the notes waiting in them: the Calendar says "Inbox" for the lines of both. The
   * same set while they are the same. */
  #calendarInboxWas: ReadonlySet<number> = new Set();
  private calendarInbox = $derived.by((): ReadonlySet<number> => {
    const waits = this.#waits.size ? this.#calendarNotes.filter((n) => this.#waits.has(n.id) && this.whereOf(n).at === "inbox").map((n) => n.id) : [];
    const next = waits.length ? new Set([...this.inboxIds, ...waits]) : this.inboxIds;
    return sameSet(this.#calendarInboxWas, next) ? this.#calendarInboxWas : (this.#calendarInboxWas = next);
  });
  /** The board each line counts under. A new one when a note is made a board, or is one no more: the
   * Calendar's lines are read again then. */
  private calendarBoardOf = $derived.by(() => {
    void this.#ownBoards;
    return (n: Note) => this.boardFor(n);
  });
  /** What agenda.ts reads the Calendar's lines from. */
  calendarSource = $derived.by(
    (): AgendaSource => ({
      view: this.view,
      notes: this.#calendarNotes,
      items: this.items,
      doneLog: this.doneLog,
      places: this.places,
      inboxIds: this.calendarInbox,
      noteBoard: this.calendarBoardOf,
      boards: this.calendarBoards,
      showDone: this.calendarShowDone,
      showRepeats: this.calendarShowRepeats,
      myDay: { start: this.calendarDayStart, end: this.calendarDayEnd },
    }),
  );

  /** At the start: the boards and folders gone since leave the Calendar's filters (the rest of
   * each kept), and a view whose filter is gone shows every board again. Only at the start (never
   * as a view is drawn): a board deleted and its Undo find it as it was. When the boards couldn't
   * be read (`placesRead`), every filter is kept: none of them is gone. */
  async pruneCalendarFilters() {
    if (!this.placesRead) return;
    await this.rewriteCalendarFilters(pruneFilters(this.settings, this.places));
  }

  /** The Calendar's filters rewritten (calendarSettings.ts): only what changed is written. Never
   * throws: a write that fails stops there (the save-failed note says so and reads the settings
   * again), and what was written can still be taken back. Gives back how to put them as they were
   * (for an Undo), entry by entry: a filter's or a view's choice changed since keeps that change,
   * the others go back (calendarSettings.ts `filtersBack` / `lastBack`). */
  private async rewriteCalendarFilters(re: Rewritten | null): Promise<(() => Promise<void>) | null> {
    if (!re) return null;
    const done: { key: string; was: unknown; wrote: unknown }[] = [];
    for (const [key, value] of [
      ["calendar_filters", re.filters],
      ["calendar_filter_last", re.last],
    ] as const) {
      if (value == null) continue;
      const was = $state.snapshot(this.settings[key]);
      try {
        await this.setSetting(key, value);
      } catch {
        break;
      }
      done.push({ key, was, wrote: $state.snapshot(value) });
    }
    if (!done.length) return null;
    return async () => {
      for (const d of done) {
        const now = $state.snapshot(this.settings[d.key]);
        const back = d.key === "calendar_filters" ? filtersBack(d.was, d.wrote, now) : lastBack(d.was, d.wrote, now);
        if (back !== undefined) await this.setSetting(d.key, back).catch(() => {});
      }
    };
  }

  // ---- Calendar K2b: its filter menu (calendarFilterEdit.ts, FilterMenu) ----

  /** A change from the Calendar's filter menu (a filter saved, renamed or deleted, a box ticked,
   * another one picked), as ONE Undo step (`label`). Undo and Redo put back only what it changed
   * and is still as it left it, filter by filter and view by view (`filtersAgain`, `viewsAgain`).
   * A write refused stops there (the save-failed note says so): what was written is the step.
   * Whether it was all written. */
  async editCalendarFilters(change: FilterChange | null, label: Key): Promise<boolean> {
    if (!change) return true;
    return this.stepPlace((record) => this.filtersEdited(change, label, record));
  }
  private async filtersEdited(change: FilterChange, label: Key, record: (step: HistoryStep) => void): Promise<boolean> {
    const done: { key: string; was: unknown; wrote: unknown }[] = [];
    for (const [key, value] of [
      ["calendar_filters", change.filters],
      ["calendar_filter_last", change.last],
    ] as const) {
      if (value === undefined) continue;
      const was = $state.snapshot(this.settings[key]);
      try {
        await this.setSetting(key, value);
      } catch {
        break;
      }
      done.push({ key, was, wrote: $state.snapshot(value) });
    }
    if (!done.length) return false;
    const again = async (back: boolean) => {
      for (const d of done) {
        const now = $state.snapshot(this.settings[d.key]);
        const [from, to] = back ? [d.wrote, d.was] : [d.was, d.wrote];
        const next = d.key === "calendar_filters" ? filtersAgain(from, to, now) : viewsAgain(from, to, now);
        if (next !== undefined) await this.setSetting(d.key, next);
      }
    };
    record({ label, undo: () => again(true), redo: () => again(false) });
    return done.length === [change.filters, change.last].filter((v) => v !== undefined).length;
  }

  // ---- Work hours: the clock switches the space showing (never the reminders) ----

  clockSpace(d: Date): Space {
    // (Hours that cross midnight, 22:00 to 06:00, count for the day they start.)
    return inWorkHours(this.workHours, d) ? "work" : "personal";
  }

  /** Switches the space when the clock crosses a work-hours boundary. A switch by hand stays
   * until the next boundary. */
  private applyClock(atStart: boolean) {
    if (!this.workHours.on) return;
    void atStart;
    // (Never under a page being written in, nor beside one, nor over words being written on a Wall: the
    // switch waits until that is left, at the clock's next look, within 20 s. D11; audit 2, D6.)
    if (page.open || page.beside || desk.writing) return;
    const s = this.clockSpace(new Date());
    if (s !== this.settings.clock_space_last) {
      void this.setSetting("clock_space_last", s);
      void this.setView(s);
    }
  }

  async setWorkHours(w: WorkHours) {
    await this.setSetting("work_hours", w);
    if (w.on) {
      const s = this.clockSpace(new Date());
      await this.setSetting("clock_space_last", s);
      await this.setView(s);
    }
  }

  // ---- Reminders ----

  /** Would a note show on the board of view `v`, at the place open there (the Inbox shows on
   * every one)? */
  showsIn(n: Pick<Note, "id" | "space" | "board_id">, v: SpaceView): boolean {
    if (v !== "all" && v !== n.space) return false;
    // (Waiting in the Inbox, it is there as the Inbox is. A board's own note at home shows on none.)
    if (this.whereOf(n).at === "inbox") return true;
    const open = this.shownHere(v);
    return open == null ? this.isOn(n, null) : this.places.some((p) => p.id === open && p.kind === "board") && this.isOn(n, open);
  }

  /** The place open in a view as it shows (one that's gone, or not shown by this version: its
   * main board). */
  shownHere(v: SpaceView): number | null {
    const id = this.here[v];
    return id != null && this.places.some((p) => p.id === id && this.shown.has(p.id) && (v === "all" || p.space === v)) ? id : null;
  }

  private onRing(e: RingEvent) {
    this.turns.told("items", e.item);
    this.upsertItem(e.item);
    // Its note shows: its space when another one shows, and its board when another board or
    // folder is open (the Inbox shows on every one), with a banner whose Back gives exactly what
    // was open. Never under words being typed in a note or a line: the banner only offers it then.
    const n = this.notes.find((x) => x.id === e.item.note_id);
    if (n && !n.archived && this.onNoBoard(n)) return this.offerPage(n);
    const board = n && !n.archived && !this.inboxIds.has(n.id) ? this.boardFor(n) : undefined;
    const here = { all: this.shownHere("all"), work: this.shownHere("work"), personal: this.shownHere("personal") };
    // (The Calendar open is like words being typed: what is read there stays, the banner offers it.
    // So is a page showing: a reminder only offers itself there. D11.)
    const plan = ringPlan({ view: this.view, here, space: e.space, board, typing: this.carrying || this.typingOnBoard() || this.calendar.open || page.open || page.beside });
    if (plan.kind !== "stay") {
      const b: RingBanner = { ...plan, space: e.space, board };
      if (plan.kind === "show") this.showRung(b);
      else this.banner = b;
    }
    // A ringing task unfolds its note.
    if (n?.folded) void this.patchNote(n, { folded: false }, null);
  }

  /** A reminder of a note on no board (waiting in the Inbox, or a board's own): its page is offered,
   * nothing moves. That page showing already: nothing to offer. */
  private offerPage(n: Note) {
    if (page.showing === n.id) return;
    const at = this.shownHere(this.view);
    this.banner = { kind: "offer", view: this.view, at, back: this.view, prev: at, spaceChanged: false, placeChanged: false, space: n.space, page: n.id };
  }

  /** A reminder's note shown (its view and place), the banner offering the way back. */
  private showRung(b: RingBanner) {
    const ahead = this.placeAhead[b.view];
    if (b.placeChanged) this.setHere(b.view, b.at, false);
    if (b.spaceChanged) this.view = b.view;
    this.banner = { ...b, kind: "show", ahead };
  }

  /** The banner's "Show it" (offered while words were being typed): planned again from where
   * you are now, so its Back returns there. */
  showBanner() {
    const b = this.banner;
    if (b?.kind !== "offer") return;
    if (b.page != null) {
      this.banner = null;
      return this.focusNote(b.page);
    }
    // (Shown on its board: the Calendar steps away, and a page showing, saved first. D11.)
    void page.leave();
    this.closeCalendar();
    const here = { all: this.shownHere("all"), work: this.shownHere("work"), personal: this.shownHere("personal") };
    const plan = ringPlan({ view: this.view, here, space: b.space, board: b.board, typing: false });
    if (plan.kind === "stay") this.banner = null;
    else this.showRung({ ...plan, space: b.space, board: b.board });
  }

  /** The banner's Back: the place that was open in that view (the main board when it's gone),
   * and the view shown before. */
  async bannerBack() {
    const b = this.banner;
    if (!b) return;
    const prev = b.prev != null && !this.places.some((p) => p.id === b.prev && this.shown.has(p.id)) ? null : b.prev;
    if (b.kind === "show" && b.placeChanged) this.setHere(b.view, prev, true, b.ahead ?? []);
    if (b.back !== this.view) await this.setView(b.back);
    this.banner = null;
  }

  async answer(it: Item, action: RingAction) {
    const next = await this.api.answerRing(it.id, action);
    this.upsertItem(next);
    if (this.laterFor === it.id) this.laterFor = null;
  }

  /** The line as the board has it now (a plain copy), else the caller's. */
  private lineNow(it: Item): Item {
    const now = this.items.find((x) => x.id === it.id);
    return now ? plain(now) : it;
  }

  /** Changes some of a line's fields, on the line as the board has it now (as `patchNote`): a
   * caller holding an older copy (a line carried while its notification's "Done" ticked it, a
   * menu open since before) never puts back what changed since, its tick above all. App audit
   * data M2. */
  private patchItem(it: Item, fields: Partial<Item>, label: Key | null, keepTime = false): Promise<Item> {
    return this.putItem({ ...this.lineNow(it), ...fields }, label, keepTime);
  }

  async setAlarm(it: Item, alarm: Alarm, rhythm: RhythmChoice | null = it.rhythm) {
    await this.patchItem(it, { alarm, rhythm: alarm === "deadline" ? (rhythm ?? null) : null }, alarm === "deadline" ? "Deadline set" : "Reminder set");
  }

  async setDue(it: Item, due: number | null) {
    // A repeat keeps its pattern but follows the new time.
    await this.patchItem(it, { due_at: due, kind: due != null ? "task" : this.lineNow(it).kind }, due == null ? "Time removed" : "Time set");
  }

  /** A late line given another day and time from its When calendar (the Calendar's Late lines:
   * "Pick a day…"): as `setDue` ("Time set", one Undo), but a repeat keeps its own time of day
   * and day, only this occurrence moving (`moveLate`). Its line gone, or done meanwhile (from its
   * notification, while its When calendar was open), nothing is written: a waiting repeat would
   * take the day picked for its next one. */
  async setDueOnce(it: Item, due: number) {
    const now = this.items.find((x) => x.id === it.id);
    if (!now || now.done_at != null) return;
    await this.putItem({ ...now, due_at: due, kind: "task", repeat: ownDays(now.repeat, now.due_at ?? due) }, "Time set", true);
  }

  /** Late lines given a new time (the Calendar's Late list: Today, Tomorrow, "Move all to
   * today"), all in ONE Undo step, said in a toast with its Undo (they leave the list being looked
   * at). Each line as the board has it now, only its time changed; one done or not late any more
   * meanwhile (ticked from its notification) is left as it is. A repeat stays one line and only
   * this occurrence moves: the repeat keeps its own time of day and its day of the week or the
   * month (`keepTime`; its next one comes at its usual time, as before). Moved past today (the
   * day's last minute gone: midnight is its next whole hour), it says tomorrow. */
  async moveLate(moves: { it: Item; due: number }[], label: "Moved to today" | "Moved to tomorrow") {
    const at = Date.now();
    const nexts = moves.flatMap(({ it, due }) => {
      const now = this.items.find((x) => x.id === it.id);
      if (!now || inMemory(now.id) || now.done_at != null || now.due_at == null || now.due_at >= at) return [];
      return [{ ...now, due_at: due, kind: "task" as const, repeat: ownDays(now.repeat, now.due_at) }];
    });
    if (!nexts.length) return;
    if (label === "Moved to today" && nexts.every((n) => dayKey(n.due_at) !== dayKey(at))) label = "Moved to tomorrow";
    await this.putItems(nexts, label, true);
    const one = nexts.length === 1 ? nexts[0].text : null;
    const n = nexts.length;
    const today = label === "Moved to today";
    const said = label;
    this.showToast(
      () => (one != null ? tr("{what}: “{text}”", { what: tr(said), text: one.length > 40 ? one.slice(0, 38) + "…" : one }) : tr(today ? "{n} tasks moved to today" : "{n} tasks moved to tomorrow", { n })),
      { label: () => tr("Undo"), run: () => void this.undo() },
    );
  }

  // Calendar K3: the When card's Set (a line carried to a day, Pick a day…) and "+ Add on a day".
  /** A line given its day and time, its reminder or deadline and its repeat at once, from the
   * When card (a line carried onto a day: "Moved to another day"; a late one's Pick a day…: "Time
   * set"): ONE write, ONE Undo step that gives back every field it changed. An idea becomes a
   * task. `once`: a late line's own move, where a repeat moves this occurrence only (its own time
   * of day and day kept, as `setDueOnce`), unless its repeat was changed in the card too (then the
   * series follows, as from its menu). An occurrence already moved on its own (its time of day
   * not its repeat's own: Today, Pick a day…) moves on its own again, late or not. `it`: the line
   * as the card opened on it; its repeat left as it was there, the line's own as it is now is
   * written (ticked and open again meanwhile: never the card's older count). Its line gone, or
   * done meanwhile: nothing is written (false). On a board the Calendar doesn't show (an Inbox
   * line under a filter): said, with the way to it. `also`: what goes with it in the same step
   * (`putItem`). */
  async reschedule(it: Item, w: WhenFields, label: Key, once = false, also?: Also): Promise<boolean> {
    const now = this.items.find((x) => x.id === it.id);
    if (!now || now.done_at != null || inMemory(now.id)) return false;
    const untouched = sameValue(w.repeat ?? null, it.repeat ?? null);
    const keep = (once || offItsTime(now)) && !!now.repeat && untouched;
    const repeat = !untouched ? w.repeat : keep ? ownDays(now.repeat, now.due_at ?? w.due_at) : (now.repeat ?? null);
    const saved = await this.putItem({ ...now, kind: "task", due_at: w.due_at, alarm: w.alarm, rhythm: w.alarm === "deadline" ? w.rhythm : null, repeat }, label, keep, undefined, also);
    if (!this.calendarShowsNote(saved.note_id)) this.notShown(saved, true);
    return true;
  }

  /** "+ Add on Thursday" (the Calendar): a task typed for a day, into the Inbox of the space new
   * lines go to (never the note picked on the board), or where its #note or @board says. Its time:
   * the When card's (`w`); else a time typed with no day ("Call Paul 3pm", "tonight", « ce soir »)
   * on that day; a day typed ("Friday 3pm", "tomorrow") as typed, said in a toast; a repeat from
   * that day on. No time typed and no card: "card" (the When card opens for it). "!" and repeat
   * words count, as in the entry line. One Undo step ("Added on a day"). On a board the Calendar
   * doesn't show (its filter leaves out the Inbox): said, with the way to it. */
  async captureOn(raw: string, day: Date, w?: WhenFields | null, keep: readonly KeptRange[] = []): Promise<Item | "card" | null> {
    const ref = new Date();
    const { p, to } = this.readCapture(raw, "task", null, ref, keep);
    if (!p.text) return null;
    let when = w ?? null;
    if (!when) {
      // ("tonight", « ce soir »: the hour they mean, on the day added on, as "this evening".)
      const at = p.partHm != null && p.due && !p.dayTyped ? { ...p, due: new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, p.partHm) } : p;
      const got = dueOnDay(at, day, ref, (r) => this.readCapture(raw, "task", null, r, keep).p);
      if (!got) return "card";
      when = { due_at: got.due, alarm: p.deadline ? "deadline" : "reminder", rhythm: null, repeat: got.repeat };
    }
    const q: Parsed = { ...p, due: new Date(when.due_at), repeat: when.repeat, deadline: when.alarm === "deadline" };
    let made = await this.fileLine(q, "task", to, { label: "Added on a day" });
    if (made && when.alarm === "deadline" && when.rhythm && !inMemory(made.id)) {
      made = await this.api.updateItem({ ...made, rhythm: when.rhythm });
      this.replaceItem(made);
    }
    // (On a board the Calendar doesn't show (its filter): said, where it went, with the way to it.
    // A day typed that isn't the one added on: said, the line being out of sight there.)
    if (made && !inMemory(made.id) && !this.calendarShowsNote(made.note_id)) this.notShown(made, false);
    else if (made && !to && !p.tag && dayKey(when.due_at) !== dayKey(day)) {
      const at = when.due_at;
      this.showToast(() => tr("Added: {when}", { when: formatDueInline(at, new Date()) }), { label: () => tr("Undo"), run: () => void this.undo() });
    }
    return made;
  }

  /** A repeat needs a time: without one, the first occurrence is given one (09:00). */
  /** `due`: the time it is given with it (null: none any more; left out: the time it has). */
  async setRepeat(it: Item, repeat: Repeat | null, due?: number | null) {
    await this.patchItem(it, { repeat, kind: "task", due_at: due === undefined ? this.lineNow(it).due_at : due }, repeat ? "Repeat set" : "Repeat removed");
  }

  // ---- Lines ----

  /** The colour a new note starts in: the one chosen in Style, else the next one in turn. */
  startColour(): { palette: PaletteName; color: string } {
    const v = this.settings.new_note_colour as { palette?: string; color?: string } | null | undefined;
    if (v && typeof v.color === "string" && (v.palette === "soft" || v.palette === "vivid" || v.palette === "custom")) return { palette: v.palette, color: v.color };
    return { palette: "soft", color: this.nextColour() };
  }

  nextColour(): string {
    const used = this.notes.filter((n) => n.palette === "soft").map((n) => n.color);
    return rotation.find((c) => !used.includes(c)) ?? rotation[this.notes.length % rotation.length];
  }

  async inboxId(space: Space): Promise<number> {
    // (Under way as a whole: a line filed into it is written right after the notes are read
    // again, and an Undo pressed during that read waits for it. Fix audit data L1.)
    return this.track(
      (async () => {
        const id = await this.api.inboxFor(space);
        if (!this.notes.some((n) => n.id === id)) {
          const all = await this.api.loadAll();
          this.turns.as(all, () => (this.notes = keepRows(this.notes, [...all.notes, ...this.notes.filter((n) => inMemory(n.id))])), "whole");
        }
        return id;
      })(),
    );
  }

  /** A line typed in the capture box. Returns the item made, or null. `pick`: the board chosen
   * from the @ list for that @word (two boards may share a name); else an @word names the board
   * it finds (capture.ts `findBoard`). `keep`: words kept as words though they say a time (a
   * time turned down where it was typed). */
  async capture(raw: string, kind: Kind, pick?: BoardPick | null, keep: readonly KeptRange[] = []): Promise<Item | null> {
    const { p, to } = this.readCapture(raw, kind, pick, new Date(), keep);
    if (!p.text) return null;
    return this.fileLine(p, kind, to);
  }

  /** Where a typed line goes, and it made there (`capture`): its @board, its #note, else the
   * Inbox (a note is written into from its own "+ Add", never by aiming the top line at it).
   * `label`: its Undo's words (else "Task added"). */
  private fileLine(p: Parsed, kind: Kind, to: BoardRef | null, opts: { label?: Key } = {}): Promise<Item | null> {
    return this.stepPlace((record) => this.lineFiled(p, kind, to, opts, record));
  }
  private async lineFiled(p: Parsed, kind: Kind, to: BoardRef | null, opts: { label?: Key }, record: (step: HistoryStep) => void): Promise<Item | null> {
    if (to) return this.captureOnBoard(p, kind, to, record, opts.label);
    let noteId: number | null = null;
    if (p.tag) {
      const found = findNoteForTag(p.tag, this.notes, this.space, (n) => this.onOpenBoard(n));
      if (found) noteId = found.id;
      else {
        // (On the board open; in a folder, on the space's main board, said.)
        const at = noteLanding(this.openPlace, this.space, this.begun);
        return this.noteWithLine(titleFromTag(p.tag), at.space, at.board, p, kind, record, at.inbox);
      }
    } else {
      noteId = await this.inboxId(this.space);
    }
    const made = await this.createLine(noteId, p, kind, opts.label, undefined, record);
    if (p.tag) this.landedElsewhere(noteId);
    return made;
  }

  /** What a typed line means (capture.ts `parseCapture`), and the board its @word names (`pick`:
   * the one chosen from the @ list for that word; else the one it finds, `findBoard`). */
  readCapture(raw: string, kind: Kind, pick?: BoardPick | null, ref = new Date(), keep: readonly KeptRange[] = []): { p: Parsed; to: BoardRef | null } {
    const refs = this.atBoards;
    const near = this.near;
    const picked = (w: string) => (pick && normalize(w) === normalize(pick.word) ? (refs.find((r) => sameBoard(r, pick.board)) ?? null) : null);
    const find = (w: string) => picked(w) ?? findBoard(w, refs, near);
    const p = parseCapture(raw, kind, ref, { board: refs.length ? (w) => !!find(w) : undefined, keep });
    return { p, to: p.board ? find(p.board) : null };
  }

  /** Where a line sent to an @board goes: the #note there when it has one (the space's Inbox for
   * the Inbox's name: it's on no board), else a new note there, named after the #tag or titled
   * with the line's words (as a line dragged out to a new note). */
  boardTarget(p: Parsed, to: BoardRef): { note: Note } | { title: string } {
    const there = (n: Note) => !n.archived && n.space === to.space && this.isOn(n, to.id);
    if (p.tag) {
      const found = findNoteForTag(p.tag, this.notes.filter(there));
      if (found) return { note: found };
      const inbox = findNoteForTag(p.tag, this.notes.filter((n) => this.inboxIds.has(n.id) && n.space === to.space));
      if (inbox && [inbox.title, noteTitle(inbox)].some((x) => normalize(x) === normalize(p.tag!))) return { note: inbox };
    }
    const cut = p.tag ? titleFromTag(p.tag) : titleFromLine(p.text);
    // (Called "Inbox", it would be taken for one.)
    return { title: cut && normalize(cut) !== "inbox" ? cut : tr("New note") };
  }

  /** The boards an @word can name (capture.ts `boardRefs`): none until a board besides the main
   * ones exists, in either space (an "@" is just text then, as before boards); the space new lines
   * go to first. */
  atBoards = $derived.by((): BoardRef[] => {
    if (!this.anyBoards) return [];
    const first = this.space;
    return boardRefs(this.places, [first, first === "work" ? "personal" : "work"], this.shown);
  });

  /** Where a line is typed from (capture.ts `Near`): the space new lines go to, and the place
   * open. */
  get near(): Near {
    const open = this.openPlace;
    return { space: this.space, openSpace: open?.space ?? this.space, open: open ? pathOf(this.places, open.id).map((p) => p.id) : [] };
  }

  /** A note on the board open (a folder open: on a board inside it; the main board: on it, in the
   * space showing; in All at its top, the main board of the space new lines go to, so the space
   * decides first, as before boards). The #note it names comes first. */
  onOpenBoard(n: Note): boolean {
    if (this.inboxIds.has(n.id)) return false;
    const open = this.openPlace;
    if (!open) return this.isOn(n, null) && n.space === this.space;
    if (open.kind === "board") return this.isOn(n, open.id);
    return descendants(this.places, open.id).some((d) => d.kind === "board" && this.isOn(n, d.id));
  }

  /** The words of a board as the toasts say them (a main board: its space's name). */
  private boardWords(space: Space, board: number | null): string {
    return board == null ? mainBoardName(space) : (this.places.find((p) => p.id === board)?.name ?? mainBoardName(space));
  }

  /** A line sent to an @board (`boardTarget`): into its note there, or into a new note there,
   * made with it. The new note and its line are one step Undo takes back whole. `label`: the Undo
   * words of a line added into a note there (else "Task added"; a new note is "Note added"). */
  private async captureOnBoard(p: Parsed, kind: Kind, to: BoardRef, record: (step: HistoryStep) => void, label?: Key): Promise<Item | null> {
    const where = this.boardTarget(p, to);
    if ("note" in where) {
      const made = await this.createLine(where.note.id, p, kind, label, undefined, record);
      this.landedElsewhere(where.note.id);
      return made;
    }
    return this.noteWithLine(where.title, to.space, to.id, p, kind, record);
  }

  /** A new note made with the line typed into it (an @board with no such note there, a #tag no
   * note answers to): ONE step Undo takes back whole (the note and its line), said with Undo, and,
   * out of sight (another board), the way to it. App audit board M2 (the #tag's note had no step
   * nor word). */
  private async noteWithLine(title: string, space: Space, board: number | null, p: Parsed, kind: Kind, record: (step: HistoryStep) => void, inbox = false): Promise<Item> {
    const n = await this.madeNote(title, space, board, inbox);
    this.notes = [...this.notes, n];
    let it = await this.api.createItem({ noteId: n.id, kind, text: p.text, dueAt: p.due ? p.due.getTime() : null, alarm: p.deadline && p.due ? "deadline" : "reminder" });
    if (p.repeat && kind === "task") it = await this.api.updateItem({ ...it, repeat: p.repeat });
    this.items = [...this.items, it];
    const id = n.id;
    let kept: { notes: Note[]; items: Item[]; pictures: Picture[] } | null = null;
    // (Written in since: it went to the Trash, its writing with it, since this time.)
    let trashedAt: number | null = null;
    let inTrash = false;
    record({
      label: "Note added",
      undo: async () => {
        await this.pageLeaves([id]);
        await this.leaveBoard([id]);
        if (this.kept(id)) {
          trashedAt = await this.madeToTrash(id, trashedAt);
          inTrash = true;
          return;
        }
        kept = structuredClone(
          $state.snapshot({
            notes: this.notes.filter((x) => x.id === id),
            items: this.items.filter((x) => x.note_id === id),
            pictures: this.pictures.filter((x) => x.note_id === id),
          }),
        ) as { notes: Note[]; items: Item[]; pictures: Picture[] };
        // (Its places in the board's saved columns go with it.)
        const pruned = dropFromSteps(this.settings.board_steps as SavedSteps | undefined, id);
        if (pruned) await this.setSetting("board_steps", pruned);
        this.notes = this.notes.filter((x) => x.id !== id);
        this.items = this.items.filter((x) => x.note_id !== id);
        this.pictures = this.pictures.filter((x) => x.note_id !== id);
        if (this.focus?.note === id) this.focus = null;
        // (Gone for good: it holds nothing yet but what it was made with, which Redo brings back.
        // Removing a note never removes its writing: one written in went to the Trash above.)
        inTrash = await this.deleteMade(id);
        if (inTrash) trashedAt = this.trash.get(id) ?? null;
      },
      redo: async () => {
        if (inTrash) {
          await this.madeFromTrash(id);
          inTrash = false;
          return;
        }
        if (kept) await this.restoreAll(kept.notes, kept.items, kept.pictures);
      },
    });
    // Said, with Undo; out of sight (another board), with the way to it too.
    const name = noteTitle(n);
    if (this.visibleNotes.some((x) => x.id === id)) this.showToast(() => tr("New note “{name}”", { name }), { label: () => tr("Undo"), run: () => void this.undo() });
    else this.showToast(() => (inbox ? tr("New note “{name}” in the Inbox", { name }) : tr("New note “{name}” on the board {board}", { name, board: this.boardWords(space, board) })), { label: () => tr("Undo"), run: () => void this.undo() }, 6500, { label: () => tr("Show"), run: () => this.focusNote(id) });
    return it;
  }

  /** A note made: on a board, its space's main board (`board` null), or waiting in the Inbox
   * (`inbox`), its mark known before it shows: never a frame on the main board. The caller puts it in
   * the list. */
  private async madeNote(title: string, space: Space, board: number | null, inbox = false, look = this.startColour()): Promise<Note> {
    const n = await this.api.createNote(title, space, look.palette, look.color, inbox ? null : board, inbox);
    if (inbox) await this.addressOf({ note: n.id });
    return n;
  }

  /** A line filed by #note or @board into a note on another board of the space showing, out of
   * sight: said, with Undo and the way to it. (A note of the other space, or shown, says nothing,
   * as before boards.) */
  private landedElsewhere(noteId: number) {
    const n = this.notes.find((x) => x.id === noteId);
    if (!n || this.inboxIds.has(n.id) || this.visibleNotes.some((x) => x.id === n.id)) return;
    if (this.view !== "all" && n.space !== this.view) return;
    const name = noteTitle(n);
    const space = n.space;
    const { at } = this.whereOf(n);
    const board = this.boardFor(n);
    // (A board's own note is named as its board is: said once.)
    const words = () => (at === "inbox" ? tr("Added to “{name}” in the Inbox", { name }) : at === "home" ? tr("Added to “{name}”", { name }) : tr("Added to “{name}” on the board {board}", { name, board: this.boardWords(space, board) }));
    this.showToast(words, { label: () => tr("Undo"), run: () => void this.undo() }, 6500, { label: () => tr("Show"), run: () => this.focusNote(noteId) });
  }

  // Calendar fix F1: a line the Calendar doesn't show once added or moved there.
  /** Whether the Calendar shows the lines of this note: in its view, on the boards it shows (an
   * Inbox line counts as its space's main board's, agenda.ts `candidates`). */
  calendarShowsNote(noteId: number): boolean {
    const n = this.notes.find((x) => x.id === noteId);
    if (!n || (this.view !== "all" && n.space !== this.view)) return false;
    const boards = this.calendarBoards;
    if (!boards) return true;
    const b = this.boardFor(n);
    return boards.has(b == null ? mainKey(n.space) : placeKey(b));
  }
  /** A line added on a day ("+ Add") or carried onto one (`moved`) that the Calendar's filter
   * leaves out (its board not among those shown): said, where it went, with Undo and "Show every
   * board" (it would vanish without a word). A note of the other space says nothing, as on the
   * board. */
  private notShown(it: Item, moved: boolean) {
    const n = this.notes.find((x) => x.id === it.note_id);
    if (!n || (this.view !== "all" && n.space !== this.view) || !this.calendarBoards) return;
    const inbox = this.inboxIds.has(n.id);
    const text = it.text.length > 40 ? it.text.slice(0, 38) + "…" : it.text;
    const name = noteTitle(n);
    const space = n.space;
    const { at } = this.whereOf(n);
    const board = this.boardFor(n);
    const due = it.due_at;
    const words = (): string => {
      const where = { name, board: this.boardWords(space, board) };
      if (!inbox && (at === "inbox" || at === "home")) {
        // (Waiting in the Inbox, or a board's own, named as its board is.)
        if (!moved) return at === "inbox" ? tr("Added to “{name}” in the Inbox (not on the boards shown)", { name }) : tr("Added to “{name}” (not on the boards shown)", { name });
        const when = due != null ? formatDueInline(due, new Date()) : "";
        return at === "inbox" ? tr("Moved to {when}, in the Inbox (not on the boards shown)", { when }) : tr("Moved to {when}, in “{name}” (not on the boards shown)", { when, name });
      }
      if (!moved) return inbox ? tr("Added to the Inbox: “{text}” (not on the boards shown)", { text }) : tr("Added to “{name}” on the board {board} (not on the boards shown)", where);
      const when = due != null ? formatDueInline(due, new Date()) : "";
      return inbox ? tr("Moved to {when}, in the Inbox (not on the boards shown)", { when }) : tr("Moved to {when}, in “{name}” on the board {board} (not on the boards shown)", { ...where, when });
    };
    const view = this.view;
    this.showToast(words, { label: () => tr("Undo"), run: () => void this.undo() }, 6500, {
      label: () => tr("Show every board"),
      run: () => void (this.view === view && this.editCalendarFilters(pickChange(this.settings, view, null), "Filter changed")),
    });
  }

  /** A new note made while a folder is open: it's on the space's main board, out of sight. Said,
   * with Undo and the way to it (every way of making a note says it the same; `open`: its page, rather
   * than where it is). */
  private madeElsewhere(n: Note, open?: Toast["more"]) {
    const board = mainBoardName(n.space);
    const name = noteTitle(n);
    const id = n.id;
    const inbox = this.whereOf(n).at === "inbox";
    this.showToast(() => (inbox ? tr("New note “{name}” in the Inbox", { name }) : tr("New note “{name}” on the board {board}", { name, board })), { label: () => tr("Undo"), run: () => void this.undo() }, 6500, open ?? { label: () => tr("Show"), run: () => this.focusNote(id) });
  }

  /** A line added in a note itself (its "+ Add"): a time, a repeat and a "!" deadline are read
   * as in the entry line; a #word stays in the text (it is already where it goes). `put`: how its
   * line is put on the page (at once, with no fold: AddField). `keep`: words kept as words (`capture`). */
  async addLine(noteId: number, raw: string, kind: Kind, put?: (show: () => void) => void, keep: readonly KeptRange[] = []): Promise<Item | null> {
    if (inMemory(noteId)) return null;
    const p = parseCapture(raw, kind, new Date(), { tags: false, keep });
    if (!p.text) return null;
    return this.createLine(noteId, p, kind, undefined, put);
  }

  /** A line just made, with its repeat. Not saved, the line goes too: its words are given back to be
   * added again, and would be there twice. */
  private async withRepeat(it: Item, repeat: NonNullable<Item["repeat"]>): Promise<Item> {
    try {
      return await this.api.updateItem({ ...it, repeat });
    } catch (e) {
      await this.api.deleteItem(it.id).catch(() => {});
      // (A save refused reads the notes again at once, the line still in them.)
      await this.reload().catch(() => {});
      throw e;
    }
  }

  private createLine(noteId: number, p: Parsed, kind: Kind, label?: Key, put?: (show: () => void) => void, record?: (step: HistoryStep) => void): Promise<Item> {
    const made = async (rec: (step: HistoryStep) => void) => {
      const it = await this.makeLine(noteId, p, kind, put);
      this.recordAdded(it, label ?? (kind === "task" ? "Task added" : "Idea added"), rec);
      return it;
    };
    return record ? made(record) : this.stepPlace(made);
  }

  /** A line made at the end of its kind in a note, without a step of its own. */
  private async makeLine(noteId: number, p: Parsed, kind: Kind, put: (show: () => void) => void = (show) => show()): Promise<Item> {
    let it = await this.api.createItem({
      noteId,
      kind,
      text: p.text,
      dueAt: p.due ? p.due.getTime() : null,
      alarm: p.deadline && p.due ? "deadline" : "reminder",
    });
    if (p.repeat && kind === "task") it = await this.withRepeat(it, p.repeat);
    put(() => (this.items = [...this.items, it]));
    return it;
  }

  /** Adding can be undone (the line goes) and redone (it comes back as it was). */
  private recordAdded(it: Item, label: Key, record: (step: HistoryStep) => void) {
    record({
      label,
      undo: async () => {
        const snap = this.snapshotItem(this.items.find((x) => x.id === it.id) ?? it);
        this.removeLocal(snap.items.map((x) => x.id));
        await this.api.deleteItem(it.id);
        added = snap;
      },
      redo: async () => {
        if (added) await this.restoreAll([], added.items, added.pictures);
      },
    });
    let added: { items: Item[]; pictures: Picture[] } | null = null;
  }

  /** A step added under `parent`: last, or just before its step `before` (Enter in a step being
   * edited: the next one comes right after it; owner, 2026-12-21). */
  async addStep(parent: Item, text: string, before: number | null = null): Promise<Item | null> {
    const t = text.trim();
    if (!t || inMemory(parent.id)) return null;
    return this.stepPlace((record) => this.stepAdded(parent, t, before, record));
  }
  private async stepAdded(parent: Item, t: string, before: number | null, record: (step: HistoryStep) => void): Promise<Item> {
    // (Read as a line of its note: a #word stays in it, a repeat is its own.)
    const p = parseCapture(t, "task", new Date(), { tags: false });
    let it = await this.api.createItem({ noteId: parent.note_id, kind: "task", text: p.text || t, dueAt: p.due ? p.due.getTime() : null, parentId: parent.id, alarm: p.deadline && p.due ? "deadline" : "reminder" });
    if (p.repeat) it = await this.withRepeat(it, p.repeat);
    // (Its place given before it shows: never last a moment, then moved. No room left there: the
    // steps around that spot get places again, in the same order, the others keeping theirs
    // (noteAdd `stepRespace`). Not saved: it stays last, never lost nor added twice; audit M1.)
    if (before != null) {
      const sibs = () => this.items.filter((x) => x.parent_id === parent.id && x.id !== it.id);
      let sort: number | "tight" | null = stepSortBefore(sibs(), before);
      try {
        if (sort === "tight") sort = await this.respaceSteps(sibs(), before);
        if (typeof sort === "number") it = await this.api.updateItem({ ...it, sort }, false);
      } catch {
        // (Said by the write's own guard; the step is kept as it was made.)
      }
    }
    // (Already on the board, the notes read again meanwhile (a refusal's guard): the one line, as
    // saved; audit L2.)
    this.items = this.items.some((x) => x.id === it.id) ? this.items.map((x) => (x.id === it.id ? it : x)) : [...this.items, it];
    this.recordAdded(it, "Step added", record);
    return it;
  }

  /** New places for the steps around `before` (`sibs`: its task's other steps), so a step can go
   * just before it; the new step's place, or null (it goes last). Each write's answer is checked:
   * one refused (said, and the notes read again, by the guard), the ones that went in are put back
   * as they were, as far as the file takes them, and no place is worked out of places not saved
   * (audit L1). One backend transaction would need a new command for the few steps it moves. */
  private async respaceSteps(sibs: Item[], before: number): Promise<number | null> {
    const plan = stepRespace(sibs, before);
    if (!plan) return null;
    const was = new Map(sibs.map((x) => [x.id, x.sort]));
    const lines = (to: { id: number; sort: number }[]) => to.flatMap((p) => {
      const now = this.items.find((x) => x.id === p.id);
      return now ? [{ ...now, sort: p.sort }] : [];
    });
    const sent = lines(plan.places);
    const got = await this.writeItems(sent, false, () => false);
    if (got.every((r) => r.status === "fulfilled")) return plan.sort;
    const back = lines(sent.filter((_, i) => got[i].status === "fulfilled").map((x) => ({ id: x.id, sort: was.get(x.id)! })));
    if (back.length) await this.writeItems(back, false, () => false);
    return null;
  }

  /** Ticks a task, or unticks it. A repeating task stays one line: ticked, it goes into its
   * history and waits, ticked, for its next occurrence's day (the backend opens it again then,
   * its steps fresh); unticked while it waits, it is back as it was. */
  async toggleDone(it: Item) {
    if (inMemory(it.id)) return;
    await this.stepPlace((record) => this.toggled(it, record));
  }
  private async toggled(it: Item, record: (step: HistoryStep) => void) {
    const prev = plain(this.items.find((x) => x.id === it.id) ?? it);
    // (Its steps as they were: opening again makes them fresh, and Undo gives them back.)
    const steps = prev.repeat && prev.done_at == null ? this.snapshotItem(prev).items.filter((x) => x.id !== prev.id) : [];
    const next = { ...prev, done_at: prev.done_at == null ? Date.now() : null };
    const saved = await this.putItem(next, null);
    // (A ticked copy kept from before it opened again: the backend keeps the open line as it is,
    // `not_stale`. Nothing changed, nothing to undo: an Undo would tick it again.)
    if (staleUntick(prev, saved)) return;
    // (The same for a tick of an open copy kept from before a tick it never saw, a
    // notification's Done: the line stays ticked as it was.)
    if (next.done_at != null && saved.done_at != null && saved.done_at !== next.done_at) return;
    // (And an untick it never took: a second click on its box before the tick came back, from a
    // copy that never saw it move on. It stays ticked, with nothing to undo.)
    if (next.done_at == null && saved.done_at != null) return;
    // (Yesterday's ticked this morning: today's is already here, open at once. Said, so the tick
    // that went never looks lost.)
    if (next.done_at != null && saved.done_at == null && saved.due_at != null && saved.repeat) {
      const due = saved.due_at;
      this.showToast(() => tr("Done · {next}", { next: nextOne(due, new Date()) }), { label: () => tr("Undo"), run: () => void this.undo() });
    }
    record({
      label: next.done_at != null ? "Done" : "Not done",
      undo: () => (next.done_at != null && prev.repeat ? this.untickRepeat(prev, next.done_at, saved, steps) : this.revertItem(prev, ["done_at"])),
      redo: () => this.revertItem(next, ["done_at"]),
    });
  }

  /** Undo of a repeating task's "Done" (`doneAt`, from `prev`; `steps`, its steps then): back
   * to the occurrence ticked, that time out of its history. While it still waits for its next
   * day, unticking it does all that (the backend gives back what the tick moved). Ticked again
   * since at another time (its next one, from a notification), only that time leaves its
   * history: the line stays as it is, never two times undone at once. Once open again (its next
   * day came, or at once) with only that tick behind it (`ticked`: the line as that tick left
   * it), its time and its rule go back as they were, its steps too, and that time leaves its
   * history, all in one go (`undoTick`: the reminder clock never rings it in between); moved on
   * further since (ticked again and open again), only that time leaves it. */
  private async untickRepeat(prev: Item, doneAt: number, ticked: Item, steps: Item[] = []) {
    const now = this.items.find((x) => x.id === prev.id);
    if (!now || now.done_at === doneAt) return this.revertItem(prev, ["done_at"]);
    this.doneLog = this.doneLog.filter((r) => !(r.item_id === prev.id && r.done_at === doneAt));
    // (Counted by the rule's count, as that tick left it: a tick a few days late moves it on past
    // the ones missed in one go.)
    if (now.done_at == null && (now.repeat?.done ?? 0) === (ticked.repeat?.done ?? 0)) {
      return this.undoTick(withFields($state.snapshot(now) as Item, prev, ["done_at", "due_at", "repeat"]), doneAt, steps, prev.due_at);
    }
    this.setLog(prev.id, await this.api.forgetDone(prev.id, doneAt));
  }

  /** The line put back as it was before what opened it (`want`), in one go with its steps and,
   * with `forget`, that tick's time out of its history (the backend's `undo_tick`). The steps
   * given back are those its opening made fresh (unticked, moved on by as many days as it moved,
   * from the occurrence `from` to the one it is open at: the backend's `fresh_steps`), back
   * exactly as they were, their reminders too, and the times they were done out of the history
   * again (the opening kept them there); one changed since (ticked, its time changed, moved
   * under another line) stays as it is. */
  private async undoTick(want: Item, forget: number | null, steps: Item[], from: number | null) {
    const now = this.items.find((x) => x.id === want.id);
    const days = from != null && now?.due_at != null ? daysApart(from, now.due_at) : null;
    const back = steps.filter((was) => {
      const s = this.items.find((x) => x.id === was.id);
      if (!s || s.kind !== "task" || s.repeat || s.parent_id !== was.parent_id) return false;
      return s.done_at == null && (was.due_at == null ? s.due_at == null : days != null && s.due_at === shiftDays(was.due_at, days));
    });
    const r = await this.api.undoTick(want, forget, back);
    this.replaceItem(r.item);
    for (const s of r.steps) this.replaceItem(s);
    const given = new Set(back.map((s) => s.id));
    const gone = new Set(r.steps.flatMap((s) => (given.has(s.id) && s.done_at != null ? [`${s.id}:${s.done_at}`] : [])));
    this.doneLog = this.doneLog.filter((x) => !gone.has(`${x.item_id}:${x.done_at}`));
    this.setLog(want.id, r.log);
  }

  async editItem(it: Item, text: string, due?: number | null) {
    const t = text.trim();
    if (!t) return this.deleteItem(it);
    // (On the line as it is now: data M2.)
    const now = this.lineNow(it);
    const next: Item = { ...now, text: t, ...(due !== undefined ? { due_at: due, kind: "task" as const } : {}) };
    if (next.text === now.text && next.due_at === now.due_at) return;
    await this.putItem(next, due !== undefined && due !== now.due_at ? "Edited with a time" : "Edited");
  }

  async flipKind(it: Item) {
    // (A step stays a task: drawn as a step, an idea there would change nothing in sight and could
    // no longer be ticked. A step saved as an idea before can still be made a task again. App audit
    // board M1, fixer C.)
    // (Read on the line as it is now, with the words being typed in it: data M2, fixer A.)
    const now = this.lineNow(it);
    if (now.parent_id != null && now.kind === "task") return;
    const next: Item = { ...now, text: it.text, kind: now.kind === "task" ? "idea" : "task", due_at: now.kind === "task" ? null : now.due_at, repeat: now.kind === "task" ? null : now.repeat };
    await this.putItem(next, next.kind === "idea" ? "Made an idea" : "Made a task");
    if (next.kind === "idea") this.stepWordsToNote(next);
  }
  /** A task no longer one of its own (an idea now, or another's step) has no steps' field: the words
   * kept for it go to its note's "+ Add". */
  private stepWordsToNote(it: Item) {
    // (An Inbox has no "+ Add": they wait with the line, for when it is a task of a note again.)
    if (this.inboxIds.has(it.note_id)) return;
    const words = takeStep(it.id);
    if (words) keepWords(it.note_id, words, "task");
  }

  async deleteItem(it: Item) {
    if (inMemory(it.id)) return;
    const snap = this.snapshotItem(it);
    const label: Key = it.kind === "idea" ? "Idea deleted" : "Deleted";
    await this.stepPlace(async (record) => {
      this.removeLocal(snap.items.map((x) => x.id));
      if (this.focus?.item === it.id) this.focus = { note: it.note_id, item: null };
      await this.api.deleteItem(it.id);
      record({
        label,
        undo: () => this.restoreAll([], snap.items, snap.pictures),
        redo: async () => {
          this.removeLocal(snap.items.map((x) => x.id));
          await this.api.deleteItem(it.id);
        },
      });
    });
    this.showToast(() => tr("{what}: “{text}”", { what: tr(label), text: it.text.length > 40 ? it.text.slice(0, 38) + "…" : it.text }), { label: () => tr("Undo"), run: () => void this.undo() });
  }

  /** Ctrl+Up / Ctrl+Down: swaps a line with its neighbour as shown (same note, same level, same
   * kind; done tasks among their own only when the note puts them at the end). */
  async moveLine(it: Item, dir: -1 | 1) {
    if (inMemory(it.id)) return;
    const apart = this.doneLastIds.has(it.note_id);
    const sibs = this.items
      .filter((x) => x.note_id === it.note_id && (x.parent_id ?? null) === (it.parent_id ?? null) && x.kind === it.kind && (!apart || (x.done_at == null) === (it.done_at == null)))
      .sort((a, b) => a.sort - b.sort || a.id - b.id);
    const i = sibs.findIndex((x) => x.id === it.id);
    const other = sibs[i + dir];
    if (!other || inMemory(other.id)) return;
    // (On the line as it is now, never the copy the menu or the key was pressed with.)
    const prevA = sibs[i];
    const a = { ...prevA, sort: other.sort === prevA.sort ? other.sort + dir * 0.5 : other.sort };
    const b = { ...other, sort: prevA.sort };
    const prevB = other;
    await this.stepPlace(async (record) => {
      await Promise.all([this.putItem(a, null), this.putItem(b, null)]);
      record({
        label: "Line moved",
        undo: async () => void (await Promise.all([this.revertItem(prevA, ["sort"]), this.revertItem(prevB, ["sort"])])),
        redo: async () => void (await Promise.all([this.revertItem(a, ["sort"]), this.revertItem(b, ["sort"])])),
      });
    });
  }

  /** Moves a line: into a note (top level) or under another line (a step). Its steps and own
   * pictures follow it. */
  async moveItem(it: Item, to: { noteId: number; parentId?: number | null; kind?: Kind; dueAt?: number | null; alarm?: Alarm; text?: string }, record?: (step: HistoryStep) => void) {
    if (to.parentId === it.id || inMemory(it.id) || inMemory(to.noteId) || inMemory(to.parentId)) return;
    const siblings = this.items.filter((x) => x.note_id === to.noteId && (x.parent_id ?? null) === (to.parentId ?? null) && x.id !== it.id);
    const sort = siblings.reduce((m, x) => Math.max(m, x.sort), -1) + 1;
    // (On the line as it is now, never the copy held since the carry began: data M2.)
    const now = this.lineNow(it);
    const next: Item = {
      ...now,
      note_id: to.noteId,
      parent_id: to.parentId ?? null,
      kind: to.kind ?? (to.parentId != null ? "task" : now.kind),
      due_at: to.dueAt !== undefined ? to.dueAt : now.due_at,
      alarm: to.alarm ?? now.alarm,
      text: to.text?.trim() || now.text,
      sort,
    };
    if (next.kind === "idea") next.due_at = null;
    const follow = (noteId: number) => this.carryUnder(it.id, noteId);
    // A picture dumped with the line becomes the note's own once it is put away (part of the same
    // step: an undo gives the line its pictures back, a redo lets them go again).
    const freed = this.inboxIds.has(to.noteId) ? [] : (structuredClone($state.snapshot(this.pictures.filter((p) => p.item_id === it.id))) as Picture[]);
    const release = async () => {
      for (const p of freed) {
        if (!this.pictures.some((x) => x.id === p.id)) continue;
        await this.api.releasePicture(p.id, to.noteId);
        this.pictures = this.pictures.map((x) => (x.id === p.id ? { ...x, item_id: null, note_id: to.noteId } : x));
      }
    };
    const takeBack = async () => {
      const here = freed.filter((p) => this.pictures.some((x) => x.id === p.id));
      if (!here.length) return;
      await this.api.restore([], [], here);
      const byId = new Map(here.map((p) => [p.id, p]));
      this.pictures = this.pictures.map((x) => {
        const p = byId.get(x.id);
        return p ? { ...x, item_id: p.item_id, note_id: p.note_id } : x;
      });
    };
    // (`record`: part of another change's step.)
    const move = (record: (step: HistoryStep) => void) => this.itemMoved(it, next, follow, release, takeBack, record);
    await (record ? move(record) : this.stepPlace(move));
  }
  private async itemMoved(it: Item, next: Item, follow: (noteId: number) => void, release: () => Promise<void>, takeBack: () => Promise<void>, record: (step: HistoryStep) => void) {
    follow(next.note_id);
    const before = this.items.find((x) => x.id === it.id) ?? it;
    await this.putItem(next, null);
    const back = { ...before, sort: it.sort };
    const keys = changedKeys(back, next);
    if (next.parent_id != null || next.kind === "idea") this.stepWordsToNote(next);
    record({
      label: "Moved",
      undo: async () => {
        await takeBack();
        follow(back.note_id);
        await this.revertItem(back, keys);
      },
      redo: async () => {
        follow(next.note_id);
        await this.revertItem(next, keys);
        await release();
      },
    });
    await release();
  }

  /** A line put away in a new note, made for it (Tidy's "+ New note"), where every new note goes: ONE step
   * Undo takes back whole, the line where it was and the note gone; Redo brings the note back, the same
   * one, and the line into it. */
  async moveToNewNote(it: Item, title: string, to: { kind?: Kind; dueAt?: number | null; alarm?: Alarm; text?: string }): Promise<Note> {
    return this.stepPlace(async (record) => {
      const n = await this.newNote(title);
      const note = this.madeStep(n.id);
      let moved: HistoryStep | null = null;
      try {
        await this.moveItem(it, { ...to, noteId: n.id }, (step) => (moved = step));
      } finally {
        const line = moved as HistoryStep | null;
        record({
          label: "Note made from a line",
          undo: async () => {
            await this.pageLeaves([n.id]);
            await this.leaveBoard([n.id]);
            await line?.undo();
            await note.gone();
          },
          redo: async () => {
            await note.back();
            await line?.redo();
          },
        });
      }
      return n;
    });
  }

  /** Everything under a line (its steps, their steps, their pictures) follows it into a note,
   * here as the backend does it when the line is saved there. */
  private carryUnder(id: number, noteId: number) {
    const under = this.subtreeIds(id);
    this.items = this.items.map((x) => (x.id !== id && under.has(x.id) ? { ...x, note_id: noteId } : x));
    this.pictures = this.pictures.map((p) => (p.item_id != null && under.has(p.item_id) ? { ...p, note_id: noteId } : p));
  }

  /** A carried line dropped on "+ New note" (or "Make a new note of it" in its menu): a new note
   * in `space` at the end of the board; or dropped on the board's empty space (`at`): there, as
   * right-click › New note. Titled with the line's words (lineNote.ts), and the line itself moved
   * inside as its first line, whole: its time, steps, link and pictures go with it (the pictures
   * stay its own, under it). Where it came from stays as it is, empty or not (the Inbox stays the
   * Inbox). One step Undo takes back whole: the line lifts off the note as it fades and goes back
   * to its place, the note goes (and its place in the board's saved columns); Redo brings the
   * note back, with the same id, and the line into it. */
  async noteFromLine(it: Item, space: Space, at: BoardPoint | null = null): Promise<Note | null> {
    const found = this.items.find((x) => x.id === it.id);
    if (!found || inMemory(found.id) || inMemory(found.note_id)) return null;
    const prev = $state.snapshot(found) as Item;
    const cut = titleFromLine(prev.text);
    // (Called "Inbox", it would be taken for one.)
    const title = cut && cut !== "Inbox" ? cut : tr("New note");
    // (On the board open, in its space; in a folder, on the space's main board, or in the Inbox once a
    // first page exists: said.)
    const land = noteLanding(this.openPlace, space, this.begun);
    return this.stepPlace((record) => this.lineNoteMade(prev, title, land, at, record));
  }
  /** A note made with a line put in it, as its step takes it back (`gone`, the line out of it first) and does
   * it again (`back`: false, nothing to bring back). */
  private madeStep(id: number): { gone(): Promise<void>; back(): Promise<boolean> } {
    let kept: { notes: Note[]; items: Item[]; pictures: Picture[] } | null = null;
    let steps: SavedSteps | null = null;
    // (Written in since: it went to the Trash, its writing with it, since this time.)
    let trashedAt: number | null = null;
    let inTrash = false;
    return {
      gone: async () => {
        if (this.kept(id)) {
          trashedAt = await this.madeToTrash(id, trashedAt);
          inTrash = true;
          return;
        }
        // (Its places in the board's saved columns go with it, and come back with a redo.)
        steps = structuredClone($state.snapshot(this.settings.board_steps ?? null)) as SavedSteps | null;
        const pruned = dropFromSteps(this.settings.board_steps as SavedSteps | undefined, id);
        if (pruned) await this.setSetting("board_steps", pruned);
        // What the note holds besides (nothing, unless something reached it without a step of its
        // own) goes with it, and comes back with a redo.
        kept = structuredClone(
          $state.snapshot({
            notes: this.notes.filter((x) => x.id === id),
            items: this.items.filter((x) => x.note_id === id),
            pictures: this.pictures.filter((x) => x.note_id === id),
          }),
        ) as { notes: Note[]; items: Item[]; pictures: Picture[] };
        this.notes = this.notes.filter((x) => x.id !== id);
        this.items = this.items.filter((x) => x.note_id !== id);
        this.pictures = this.pictures.filter((x) => x.note_id !== id);
        if (this.focus?.note === id) this.focus = null;
        // (Gone for good: it holds nothing yet but what it was made with, which Redo brings back.
        // Removing a note never removes its writing: one written in went to the Trash above.)
        inTrash = await this.deleteMade(id);
        if (inTrash) trashedAt = this.trash.get(id) ?? null;
      },
      back: async () => {
        if (inTrash) {
          await this.madeFromTrash(id);
          inTrash = false;
          return true;
        }
        if (!kept) return false;
        if (steps) {
          const put = putBackInSteps(this.settings.board_steps as SavedSteps | undefined, steps, id);
          if (put) await this.setSetting("board_steps", put);
        }
        await this.restoreAll(kept.notes, kept.items, kept.pictures);
        return true;
      },
    };
  }
  private async lineNoteMade(prev: Item, title: string, land: ReturnType<typeof noteLanding>, at: BoardPoint | null, record: (step: HistoryStep) => void): Promise<Note> {
    const n = await this.madeNote(title, land.space, land.board, land.inbox);
    this.notes = [...this.notes, n];
    // (In the same moment as it comes on the board: never seen at the end first.)
    if (at) void this.board?.place(n.id, at);
    const id = n.id;
    const next = lineInNote(prev, id);
    const keys = changedKeys(prev, next);
    const into = async () => {
      this.carryUnder(prev.id, id);
      await this.revertItem(next, keys);
    };
    await into();
    const note = this.madeStep(id);
    const back = async () => {
      await this.pageLeaves([id]);
      if (!this.over && this.visibleNotes.some((x) => x.id === id)) this.lineLifts?.(prev.id, LEAVE_MS);
      await this.leaveBoard([id]);
      this.carryUnder(prev.id, prev.note_id);
      await this.revertItem(prev, keys);
      await note.gone();
    };
    const again = async () => {
      if (await note.back()) await into();
    };
    record({ label: "Note made from a line", undo: back, redo: again });
    // (Once a first page exists: straight to its own.)
    const open = this.begun ? { label: () => tr("Open"), run: () => void page.openPage(id, "menu") } : undefined;
    if (land.elsewhere) this.madeElsewhere(n, open);
    else this.showToast(() => tr("New note “{name}”", { name: noteTitle(n) }), { label: () => tr("Undo"), run: () => void this.undo() }, open ? 6500 : undefined, open);
    return n;
  }

  /** "Keep for later" in the tidy view: to the end of the Inbox. */
  async later(it: Item) {
    if (inMemory(it.id)) return;
    // (On the line as it is now: data M2.)
    const now = this.lineNow(it);
    const max = this.items.filter((x) => x.note_id === now.note_id).reduce((m, x) => Math.max(m, x.sort), 0);
    const next = { ...now, sort: max + 1 };
    this.replaceItem(next);
    await this.api.updateItem(next);
  }

  // ---- Notes ----

  async setColour(n: Note, palette: PaletteName, color: string) {
    await this.patchNote(n, { palette, color }, "Colour changed");
  }

  /** Its card colour, the whole card's ground ("" none; `Note.ground`). */
  async setGround(n: Note, ground: string) {
    if ((n.ground ?? "") === ground) return;
    await this.patchNote(n, { ground }, "Card colour changed");
  }

  async setNoteSpace(n: Note, space: Space) {
    // (The Inbox stays in its space; a note called "Inbox" doesn't go and become another space's.)
    if (this.inboxIds.has(n.id)) return;
    if ((this.#vault || this.#whole) && (await this.movingNow(n))) return;
    // (The space it is in already: nothing to do. Its button is "on"; pressed, it would take the
    // note off its board, and off its board's wall. W1c fix round, audit L9.)
    const now = this.notes.find((x) => x.id === n.id) ?? n;
    if (now.space === space) return;
    // (A card that is a board takes it along; a note waiting in the Inbox waits in the other space's.)
    const own = this.boardOfNote(now);
    if (own) return void (await this.moveWhole(now, { space, board: null }, false));
    if (this.whereOf(now).at === "inbox") return void (await this.moveHome([now.id], { at: "inbox", space }, space === "work" ? "Moved to Work" : "Moved to Personal"));
    if (isInbox(n)) {
      const there = this.inboxOf(space);
      if (!there || n.id < there.id) return;
    }
    // (Off its board: that board is of the space it leaves. Undo puts it back on it. Its board's
    // wall lets it go in the same step; its visitor rows stay on this space's walls, hidden.)
    try {
      await this.patchNote(n, { space, board_id: null }, space === "work" ? "Moved to Work" : "Moved to Personal", wall.noteMoved(now, wall.homeOf(now), mainKey(space)));
    } catch (e) {
      // (Refused: the note and its walls as they were (`putNote`), and why. Audit L1.)
      this.showToast(() => String(e), undefined, 6500);
    }
  }

  async setWide(n: Note, wide: boolean) {
    await this.patchNote(n, { wide }, wide ? "Made wide" : "Made normal");
  }

  async setFolded(n: Note, folded: boolean) {
    await this.patchNote(n, { folded }, folded ? "Folded" : "Unfolded");
  }

  /** Its done tasks after the open ones, or where they are (the default). */
  async setDoneLast(n: Note, done_last: boolean) {
    await this.patchNote(n, { done_last }, done_last ? "Done tasks moved to the end" : "Done tasks kept in place");
  }

  async setPaper(n: Note, paper: Paper) {
    await this.patchNote(n, { paper }, "Paper changed");
  }

  async rename(n: Note, title: string) {
    const t = title.trim();
    if (!t || t === n.title || this.inboxIds.has(n.id)) return;
    // (Named "Inbox", it would become its space's Inbox, off the board and never renamed back.)
    if (t === "Inbox") {
      const inbox = this.inboxOf(n.space);
      if (!inbox || n.id < inbox.id) return;
    }
    await this.patchNote(n, { title: t }, "Renamed");
  }

  /** The board plays the cards' way out first (those that show on it). */
  private async leaveBoard(ids: number[]) {
    const shown = ids.filter((id) => this.visibleNotes.some((n) => n.id === id));
    if (!shown.length || !this.noteLeaves) return;
    // (An Undo pressed meanwhile waits for the change it comes before: `settleWrites`.)
    await this.track(this.noteLeaves(shown));
  }

  /** Into the archive: off the board, its reminders quiet, kept as it is (the Archive page). */
  async archive(n: Note) {
    // (The Inbox is never put away.)
    if (inMemory(n.id) || this.inboxIds.has(n.id)) return;
    const written = this.pageWritten(n.id);
    if (written) await written;
    if ((this.#vault || this.#whole) && (await this.movingNow(n))) return;
    const found = this.notes.find((x) => x.id === n.id);
    if (!found || found.archived) return;
    // (A note that is a board goes with it: things.svelte.ts.)
    const own = this.boardOfNote(found);
    if (own) return void (await endBoard(own, "archive", true));
    const prev = $state.snapshot(found) as Note;
    const next: Note = { ...prev, archived: true };
    if (this.focus?.note === n.id) this.focus = null;
    const put = async (asked = () => {}) => {
      await this.leaveBoard([n.id]);
      asked();
      await this.revertNote(next, ["archived"]);
    };
    await this.stepPlace(async (record, asked) => {
      await this.track(put(asked));
      record({ label: "Archived", undo: () => this.revertNote(prev, ["archived", "archived_at"]), redo: () => put() });
    }, true);
    this.showToast(
      () => tr("Archived “{name}”", { name: noteTitle(n) }),
      { label: () => tr("Undo"), run: () => void this.undo() },
      6500,
      { label: () => tr("See archive"), run: () => this.openArchive("board") },
    );
  }

  /** Out of the archive, back on the board at its place. While the Archive page covers the
   * board, its card settles in once the board shows again. Out of the Trash the same (Put back,
   * `putBackNote`), its mark taken off; its Undo puts it back in the Trash at the time it went in. */
  async unarchive(n: Note, fromTrash?: number) {
    if (inMemory(n.id)) return;
    if ((this.#vault || this.#whole) && (await this.movingNow(n))) return;
    const found = this.notes.find((x) => x.id === n.id);
    if (!found || !found.archived) return;
    if ((fromTrash != null) !== this.trash.has(n.id)) return;
    // (A board's own note: the board comes back, with its notes. things.svelte.ts)
    const own = this.awayBoards.find((b) => b.note?.id === n.id);
    if (own) return void (await boardBack(own.place));
    // (One that left with its board, taken out alone: its mark, and the board's card, are read again
    // after each way; Rust puts it back inside as this is undone.)
    const inside = this.#inBoards.has(n.id);
    const prev = $state.snapshot(found) as Note;
    const next: Note = { ...prev, archived: false, archived_at: null };
    // What it holds as it comes out. An Inbox archived before 1.0 comes back as its space's Inbox
    // (the first note called "Inbox"); what reaches it meanwhile (dumps, lines dropped on the
    // strip) is the Inbox's, not the archive's: taking the restore back leaves those in the
    // space's Inbox (the next note called "Inbox", or a new one), and a redo brings them along.
    const held = {
      items: new Set(this.items.filter((i) => i.note_id === n.id).map((i) => i.id)),
      pictures: new Set(this.pictures.filter((p) => p.note_id === n.id && p.item_id == null).map((p) => p.id)),
    };
    // (A space without an Inbox before this one came out is left without one again when it goes
    // back with nothing for another to hold.)
    const hadInbox = savedInboxes(this.notes).has(n.space);
    let handed: { to: number; items: Item[]; pictures: Picture[]; made: boolean } | null = null;
    const put = async () => {
      if (this.over) this.arriving = [...this.arriving.filter((id) => id !== n.id), n.id];
      await this.revertNote(next, ["archived", "archived_at"]);
      // (Out of the Trash: its mark goes too, after it is live, so a start in between finds it
      // live and takes the mark off itself: things.rs `repair`.)
      if (fromTrash != null) await this.untrash([{ id: n.id, archived: false, archived_at: null }]);
      if (inside) await this.refresh();
      const h = handed;
      handed = null;
      if (!h) return;
      const to = h.to;
      // (As they are now in the notes file: a line dumped from the quick dump bar meanwhile too.)
      await this.refresh();
      // An Inbox made only to stand in for this one: everything that reached it comes along (it
      // was this Inbox's in the meantime). Another note called "Inbox": those it was handed that
      // are still there.
      const lines = this.items.filter((x) => x.note_id === to && x.parent_id == null && !inMemory(x.id) && (h.made || h.items.some((i) => i.id === x.id)));
      const pictures = this.pictures.filter((x) => x.note_id === to && x.item_id == null && (h.made || h.pictures.some((p) => p.id === x.id)));
      await this.shiftInto(n.id, lines, pictures);
      // The stand-in goes again once it is left empty (it would be a stray card).
      if (h.made && !this.inboxIds.has(to) && !this.items.some((i) => i.note_id === to) && !this.pictures.some((p) => p.note_id === to)) {
        this.notes = this.notes.filter((x) => x.id !== to);
        await this.api.deleteNote(to);
      }
    };
    const back = async () => {
      this.arriving = this.arriving.filter((id) => id !== n.id);
      const wasInbox = this.inboxIds.has(n.id);
      const known = new Set(this.notes.map((x) => x.id));
      await this.leaveBoard([n.id]);
      if (fromTrash == null) await this.revertNote(prev, ["archived", "archived_at"]);
      else {
        // (Back in the Trash at the time it first went in: "Gone in 12 days" goes on counting.
        // Straight from the board, so the Trash keeps it as a note from the board: put back
        // again, it goes back there, not to the Archive.)
        const done = await this.api.trashNotes([n.id], fromTrash);
        const saved = new Map(done.notes.map((x) => [x.id, x]));
        this.notes = this.notes.map((x) => saved.get(x.id) ?? x);
        this.turns.as(done, () => this.readThings(done.things), "part");
      }
      if (inside) await this.refresh();
      if (!wasInbox) return;
      // (The space has its Inbox again by now: `keepInboxes`.)
      const to = await this.inboxId(n.space);
      if (to === n.id) return;
      // What reached it while it was out, up to the moment it went back in (read again from the
      // notes file: a line dumped from the quick dump bar while its card was leaving too).
      await this.refresh();
      const arrived = arrivedSince(this.items, this.pictures, n.id, held);
      const made = !known.has(to);
      if (made && !hadInbox && !arrived.items.length && !arrived.pictures.length && (await this.api.dropEmptyInbox(to))) {
        this.notes = this.notes.filter((x) => x.id !== to);
        return;
      }
      await this.shiftInto(to, arrived.items, arrived.pictures);
      handed = { to, ...arrived, made };
    };
    // (Under way to its end, what it reads again too: an Undo pressed meanwhile takes this back.)
    await this.stepPlace(async (record) => {
      await this.track(put());
      record({ label: fromTrash != null ? "Put back" : "Restored", undo: back, redo: put });
    });
    // With boards, the board it is back on is named; one whose board went meanwhile is on its
    // space's main board, said so.
    const now = this.notes.find((x) => x.id === n.id);
    const at = now ? this.whereOf(now).at : "main";
    const board = now ? this.boardFor(now) : null;
    const space = now?.space ?? n.space;
    const name = noteTitle(n);
    const undo = { label: () => tr("Undo"), run: () => void this.undo() };
    // (Out of sight, on another board or in the other space: the way to it too.)
    const id = n.id;
    // (Pressed in the Archive, where Restore is: the Archive goes first, so the note is seen
    // glowing on its board, not behind it.)
    const show = this.visibleNotes.some((x) => x.id === id) ? undefined : { label: () => tr("Show"), run: () => ((this.archiveOpen = null), this.focusNote(id)) };
    if (at === "inbox" && !this.inboxIds.has(n.id)) this.showToast(() => tr("“{name}” is back in the Inbox", { name }), undo, 6500, show);
    else if (prev.board_id != null && at === "main") {
      // (Its board put away can still be put back: where it is, not that it is gone.)
      const away = this.awayBoards.find((b) => b.place.id === prev.board_id)?.how;
      const words: Key =
        fromTrash != null
          ? away === "trash"
            ? "Put back on {board}: its board is in the Trash"
            : away
              ? "Put back on {board}: its board is in the Archive"
              : "Put back on {board}: its board is gone"
          : away === "trash"
            ? "Restored to {board}: its board is in the Trash"
            : away
              ? "Restored to {board}: its board is in the Archive"
              : "Restored to {board}: its board is gone";
      this.showToast(() => tr(words, { board: mainBoardName(space) }), undo, 6500, show);
    }
    else if (board != null || this.places.some((p) => p.kind === "board" && p.space === space && this.shown.has(p.id)))
      this.showToast(() => tr("“{name}” is back on the board {board}", { name, board: this.boardWords(space, board) }), undo, show ? 6500 : 5200, show);
    else this.showToast(() => tr("“{name}” is back on the board", { name }), undo);
  }

  /** Opens Report a problem (App.svelte listens). */
  openReport(from: "board" | "settings") {
    window.dispatchEvent(new CustomEvent("dobo-report", { detail: from }));
  }

  /** Opens What's new: the running version's own part (App.svelte listens). */
  openWhatsNew(from: "board" | "settings") {
    window.dispatchEvent(new CustomEvent("dobo-whatsnew", { detail: from }));
  }

  /** Opens the Archive page on its Archive or Trash tab (App.svelte listens). Not told which: the
   * Archive, or the Trash while only the Trash holds notes (audit U L1). Open already: the page
   * itself goes to that tab (`archiveAsk`), sliding there with its pill, the keyboard on the tab
   * (audit U M1). `spot`: a note it shows once there (`archiveSpot`). */
  openArchive(from: "board" | "settings", tab?: "archive" | "trash", spot?: number) {
    const holds = (how: "archive" | "trash", notes: readonly Note[]) => notes.length > 0 || this.awayBoards.some((b) => b.how === how);
    const to = tab ?? (holds("archive", this.archived) || !holds("trash", this.trashed) ? "archive" : "trash");
    if (spot != null) this.archiveSpot = { id: spot, n: (this.archiveSpot?.n ?? 0) + 1 };
    if (this.archiveOpen) {
      this.archiveAsk = { tab: to, n: (this.archiveAsk?.n ?? 0) + 1 };
      return;
    }
    this.archiveTab = to;
    window.dispatchEvent(new CustomEvent("dobo-archive", { detail: from }));
  }

  /** Deletes notes with their lines and pictures, as one step Undo takes back whole (until
   * Dobo closes: the pictures' files are kept a day). */
  private async deleteNotes(list: Note[], label: Key, record: (step: HistoryStep) => void, asked: () => void = () => {}): Promise<boolean> {
    // (Never the Inbox.)
    list = list.filter((n) => !inMemory(n.id) && !this.inboxIds.has(n.id));
    if (!list.length) return false;
    const ids = new Set(list.map((n) => n.id));
    // What goes, read from the notes file each time it goes (a redo too): what reached those notes
    // since the first time, without a step of its own here (a repeat's next occurrence made by a
    // reminder's "Done", a line dumped from the quick dump bar), comes back with an undo too.
    const take = async () => {
      const all = await this.api.loadAll();
      return {
        notes: all.notes.filter((x) => ids.has(x.id)),
        items: all.items.filter((x) => ids.has(x.note_id)),
        pictures: (all.pictures ?? []).filter((x) => ids.has(x.note_id)),
        // Their places in the board's saved columns go with them (and come back with an undo).
        steps: structuredClone($state.snapshot(this.settings.board_steps ?? null)) as SavedSteps | null,
        // Their pages' first words, as Rust keeps them aside (`restore` brings them back).
        pages: (all.pages ?? []).filter((p) => ids.has(p.note)),
      };
    };
    let snap: Awaited<ReturnType<typeof take>> = { notes: [], items: [], pictures: [], steps: null, pages: [] };
    const drop = async () => {
      snap = await take();
      const had = savedInboxes(this.notes);
      await this.leaveBoard([...ids]);
      // (A line that links to one keeps its last name, as Rust writes it.)
      asked();
      const names = new Map(this.notes.flatMap((n) => (ids.has(n.id) ? [[this.thingOfNote(n.id)?.address, n.title] as const] : [])));
      const linked = this.lineLinks.flatMap((l) => (names.get(l.dst) ? [{ ...l, name: names.get(l.dst)! }] : []));
      this.notes = this.notes.filter((x) => !ids.has(x.id));
      this.items = this.items.filter((x) => !ids.has(x.note_id));
      this.pictures = this.pictures.filter((x) => !ids.has(x.note_id));
      this.lineLinks = withRows(this.lineLinks, linked, (l) => l.item_id);
      if (this.focus && ids.has(this.focus.note)) this.focus = null;
      let pruned: SavedSteps | null = null;
      for (const id of ids) pruned = dropFromSteps(pruned ?? (this.settings.board_steps as SavedSteps | undefined), id) ?? pruned;
      if (pruned) await this.setSetting("board_steps", pruned);
      // (For good: their pages are kept aside, never sent back to the Trash; `restore` brings
      // them back with an Undo. pages.rs.)
      try {
        // (All asked at once: the notes read meanwhile never show one of them again.)
        const bad = (await Promise.allSettled([...ids].map((id) => this.api.deleteNote(id, true)))).find((x) => x.status === "rejected");
        if (bad) throw bad.reason;
      } finally {
        this.pagesGone(ids);
      }
      await this.keepInboxes(had);
    };
    const back = async () => {
      const steps = snap.steps;
      if (steps) {
        let again: SavedSteps | null = null;
        for (const id of ids) again = putBackInSteps(again ?? (this.settings.board_steps as SavedSteps | undefined), steps, id) ?? again;
        if (again) await this.setSetting("board_steps", again);
      }
      await this.restoreAll(snap.notes, snap.items, snap.pictures);
      // (Their writing is back with them: pages.rs `ungone`.)
      if (snap.pages.length) this.pages = [...this.pages.filter((p) => !ids.has(p.note)), ...snap.pages];
    };
    try {
      // (Under way from its first read: an Undo pressed while it reads what goes waits for the
      // delete and takes it back, never the step before it. Fix audit data L1.)
      await this.track(drop());
    } finally {
      // (Recorded even when a delete failed partway, the disk full say: those already gone
      // can still be put back. Undo puts back what was read, whatever is still there.)
      record({ label, undo: back, redo: drop });
    }
    return true;
  }

  /** Notes into the Trash for 30 days, as one step (`label`): off their boards (their cards play
   * their way out), their reminders quiet, kept whole, marked, never copied (things.rs). Undo puts
   * each back as it was (on its board at its place, or in the Archive with its own time); Redo
   * puts them in again at the time they first went in ("Gone in 12 days" goes on counting).
   * Never the Inbox. The notes that went. */
  private async toTrash(list: Note[], label: Key, record: (step: HistoryStep) => void, asked: () => void = () => {}): Promise<Note[]> {
    list = list.filter((n) => !inMemory(n.id) && !this.inboxIds.has(n.id) && !this.trash.has(n.id) && this.notes.some((x) => x.id === n.id));
    if (!list.length) return [];
    const ids = list.map((n) => n.id);
    const prev = new Map(ids.map((id) => [id, $state.snapshot(this.notes.find((x) => x.id === id)!) as Note]));
    let at: number | null = null;
    const put = async () => {
      if (this.focus && ids.includes(this.focus.note)) this.focus = null;
      await this.leaveBoard(ids.filter((id) => !prev.get(id)!.archived));
      asked();
      const done = await this.api.trashNotes(ids, at);
      if (at == null) this.trashClock = Math.max(this.trashClock, done.at);
      at ??= done.at;
      const saved = new Map(done.notes.map((x) => [x.id, x]));
      this.notes = this.notes.map((x) => saved.get(x.id) ?? x);
      this.turns.as(done, () => this.readThings(done.things), "part");
    };
    const back = async () => {
      // (Those back on the board while a view covers it settle in once it shows again.)
      const live = ids.filter((id) => !prev.get(id)!.archived);
      if (this.over) this.arriving = [...this.arriving.filter((id) => !live.includes(id)), ...live];
      await this.untrash(ids.map((id): TrashBack => ({ id, archived: prev.get(id)!.archived, archived_at: prev.get(id)!.archived_at ?? null })));
    };
    try {
      // (Under way at once: an Undo pressed meanwhile waits for it and takes it back, never the
      // step before it, as for any delete.)
      await this.track(put());
    } finally {
      record({ label, undo: back, redo: put });
    }
    return list;
  }

  /** Notes out of the Trash, each as it says (things.rs `untrash`), as saved. */
  private async untrash(backs: TrashBack[]) {
    const answer = await this.api.untrashNotes(backs);
    const saved = new Map(answer.map((x) => [x.id, x]));
    this.notes = this.notes.map((x) => saved.get(x.id) ?? x);
    const next = new Map(this.#trash);
    for (const b of backs) next.delete(b.id);
    this.setTrash(next);
    // (Their rows with them: the Trash read again from the rows never puts them back in it.)
    const out = backs.flatMap((b) => {
      const t = this.thingOfNote(b.id);
      return t?.away === "trash" ? [{ ...t, away: null, away_at: null, away_with: null }] : [];
    });
    this.turns.as(answer, () => (this.things = withRows(this.things, out, (t) => t.address)));
    if (backs.some((b) => this.#fromArchive.has(b.id))) this.#fromArchive = new Set([...this.#fromArchive].filter((id) => !backs.some((b) => b.id === id)));
  }

  /** A note deleted: into the Trash, no question asked (Undo, or Put back for 30 days). */
  async deleteNote(n: Note) {
    const written = this.pageWritten(n.id);
    if (written) await written;
    if ((this.#vault || this.#whole) && (await this.movingNow(n))) return;
    // (A note that is a board: said first, and it goes with it. things.svelte.ts)
    const own = this.boardOfNote(n);
    if (own) return void (await endBoard(own, "trash", true));
    if (!(await this.stepPlace((record, asked) => this.toTrash([n], "Note deleted", record, asked), true)).length) return;
    this.showToast(() => tr("In the Trash"), { label: () => tr("Undo"), run: () => void this.undo() }, 6500, {
      label: () => tr("See the Trash"),
      run: () => this.openArchive("board", "trash"),
    });
  }

  /** Out of the Trash, back where it was: on its board at its place (its board gone: its space's
   * main board), or in the Archive, when it was deleted from there (LOG decision 1). */
  async putBackNote(n: Note) {
    const at = this.trash.get(n.id);
    if (at == null) return;
    if (this.fromArchive(n.id)) await this.backToArchive(n, at);
    else await this.unarchive(n, at);
  }

  /** A note deleted from the Archive, put back there, with the time it had there; its Undo puts
   * it back in the Trash at the time it first went in. */
  private async backToArchive(n: Note, at: number) {
    if (inMemory(n.id)) return;
    const found = this.notes.find((x) => x.id === n.id);
    if (!found?.archived) return;
    const filed = found.archived_at ?? null;
    const put = () => this.untrash([{ id: n.id, archived: true, archived_at: filed }]);
    const back = async () => {
      const done = await this.api.trashNotes([n.id], at);
      const saved = new Map(done.notes.map((x) => [x.id, x]));
      this.notes = this.notes.map((x) => saved.get(x.id) ?? x);
      this.turns.as(done, () => this.readThings(done.things), "part");
    };
    await this.stepPlace(async (record) => {
      await this.track(put());
      record({ label: "Put back in the archive", undo: back, redo: put });
    });
    this.showToast(() => tr("“{name}” is back in the archive", { name: noteTitle(n) }), { label: () => tr("Undo"), run: () => void this.undo() }, 6500, {
      label: () => tr("See archive"),
      run: () => this.openArchive("board", "archive"),
    });
  }

  /** Every archived note into the Trash, as one step (Undo brings them all back to the Archive).
   * What is in the Trash already stays as it is. */
  async emptyArchive() {
    const boards = this.awayBoards.filter((b) => b.how === "archive");
    if (boards.length) {
      // (Each board with the notes that left with it: one step with the notes of their own.)
      const gone = await this.emptied(
        "Archive emptied, its boards too",
        (record) => this.toTrash([...this.archived], "Archive emptied", record),
        boards.map((b) => () => this.api.putAwayPlace(b.place.id, "trash", true)),
      );
      if (gone) this.showToast(() => tr("What was in the Archive is in the Trash now"), { label: () => tr("Undo"), run: () => void this.undo() }, 8000);
      return;
    }
    const went = await this.stepPlace((record, asked) => this.toTrash([...this.archived], "Archive emptied", record, asked), true);
    if (!went.length) return;
    this.showToast(() => tr("Moved {n} archived notes to the Trash", { n: went.length }), { label: () => tr("Undo"), run: () => void this.undo() }, 8000);
  }

  /** Every note in the Trash deleted for good, as one step: Undo brings them all back into it
   * until Dobo closes (their marks stay until the next start: things.rs `repair`). */
  async emptyTrash() {
    const list = [...this.trashed];
    const boards = this.awayBoards.filter((b) => b.how === "trash");
    if (boards.length) {
      const gone = await this.emptied(
        "Trash emptied, its boards too",
        (record) => this.deleteNotes([...this.trashed], "Trash emptied", record),
        boards.map((b) => () => this.api.dropAway(b.place.id)),
      );
      if (gone) this.showToast(() => tr("What was in the Trash is gone for good"), { label: () => tr("Undo"), run: () => void this.undo() }, 8000);
      return;
    }
    if (!(await this.stepPlace((record, asked) => this.deleteNotes(list, "Trash emptied", record, asked), true))) return;
    this.showToast(() => tr("Deleted {n} notes for good", { n: list.length }), { label: () => tr("Undo"), run: () => void this.undo() }, 8000);
  }

  /** The Archive or the Trash emptied, boards among what it holds: each board, then the notes it holds
   * by then (`notes`: those of "Books" stay behind its board), as ONE step. Whether all of it went
   * (one refused: it was said, and is there still). */
  private async emptied(label: Key, notes: (record: (step: HistoryStep) => void) => Promise<unknown>, boards: readonly (() => Promise<VaultAnswer<VaultChanged>>)[]): Promise<boolean> {
    return this.vaultWhole(async (record, asked) => {
      const steps: HistoryStep[] = [];
      let all = true;
      try {
        for (const change of boards) {
          const done = await this.vaultStep(label, change, {}, asked);
          if (done?.step) steps.push(done.step);
          if (!done) all = false;
        }
        await notes((step) => void steps.push(step));
      } finally {
        // (What went can be taken back, whatever the rest came to.)
        if (steps.length) record(steps.length === 1 ? { ...steps[0], label } : joined(label, steps));
      }
      return all && steps.length > 0;
    });
  }

  // ---- Templates ----

  async saveTemplate(n: Note) {
    if (inMemory(n.id)) return;
    const lines: TemplateLine[] = (this.itemsByNote.get(n.id) ?? [])
      // (A repeating task ticked and waiting for its next day is still one of its tasks.)
      .filter((i) => (i.done_at == null || i.repeat?.ticked) && !inMemory(i.id))
      .map((i) => ({
        kind: i.kind,
        text: i.text,
        deadline: i.alarm === "deadline" || undefined,
        steps: (this.stepsOf.get(i.id) ?? []).map((s) => s.text),
      }));
    const t: Template = { id: Date.now(), name: n.title, palette: n.palette, color: n.color, paper: n.paper ?? "plain", ...(n.ground ? { ground: n.ground } : {}), ...(n.done_last ? { done_last: true } : {}), lines };
    // (One of the same name is replaced: Undo brings it back.)
    const said = () => tr("Saved “{name}” as a template", { name: noteTitle(n) });
    await this.putTemplates([...this.templates.filter((x) => x.name !== t.name), t], said);
    this.showToast(said, { label: () => tr("Undo"), run: () => void this.undo() });
  }

  async deleteTemplate(id: number) {
    const gone = this.templates.find((t) => t.id === id);
    if (!gone) return;
    const said = () => tr("Template “{name}” deleted", { name: gone.name });
    await this.putTemplates(
      this.templates.filter((t) => t.id !== id),
      said,
    );
    this.showToast(said, { label: () => tr("Undo"), run: () => void this.undo() });
  }

  /** The templates changed as one step Undo takes back (a template deleted or replaced). */
  private async putTemplates(next: Template[], label: () => string) {
    const prev = structuredClone($state.snapshot(this.templates)) as Template[];
    next = structuredClone($state.snapshot(next)) as Template[];
    await this.stepPlace(async (record) => {
      await this.setSetting("templates", next);
      record({ label, undo: () => this.setSetting("templates", prev), redo: () => this.setSetting("templates", next) });
    });
  }

  /** A new note, empty or from a template. From the board's right-click menu (`at`): it lands
   * where it was clicked, in the column clicked under the note above (Board.svelte), in the
   * space of that spot; `fresh`, its title waits to be typed (NoteCard: Esc with nothing typed
   * takes it away again). A template's blank lines (the built-ins') wait in it to be filled in,
   * never saved as lines. */
  fromTemplate(t: Template | null, title: string, opts: { at?: BoardPoint | null; fresh?: boolean; home?: NewHome; record?: (step: HistoryStep) => void } = {}): Promise<Note> {
    // (`record`: a part of a larger step, which keeps it.)
    if (opts.record) return this.templateMade(t, title, opts, opts.record);
    return this.stepPlace((record) => this.templateMade(t, title, opts, record));
  }
  private async templateMade(t: Template | null, title: string, opts: { at?: BoardPoint | null; fresh?: boolean; home?: NewHome }, record: (step: HistoryStep) => void): Promise<Note> {
    const name = title.trim() || t?.name || tr("New note");
    const c = this.startColour();
    const at = opts.at ?? null;
    // On the board open (in All too, its space); in a folder, on the space's main board, said.
    const home = opts.home;
    const land = home
      ? { space: home.at === "board" ? (this.boardSpaces.get(home.board) ?? this.space) : home.space, board: home.at === "board" ? home.board : null, elsewhere: false }
      : noteLanding(this.openPlace, at ? this.spaceAt(at) : this.space, this.begun);
    const space = land.space;
    const waits = home?.at === "inbox" || (!home && "inbox" in land && !!land.inbox);
    // The board as it was (its saved columns, the notes' order): a new note taken away again at
    // once (Esc) leaves it so, as if never made (dropNew).
    const was = at ? { steps: structuredClone($state.snapshot(this.settings.board_steps ?? null)) as SavedSteps | null, order: [...this.notes].sort((a, b) => a.sort - b.sort).map((x) => x.id) } : null;
    let n = await this.madeNote(name, space, land.board, waits, { palette: t?.palette ?? c.palette, color: t?.color ?? c.color });
    // (Its card colour only when it is one: a damaged settings file's is left out, never sent.)
    const ground = typeof t?.ground === "string" ? t.ground : "";
    if (t && (t.paper !== "plain" || t.done_last || ground)) n = await this.api.updateNote({ ...n, paper: t.paper, done_last: !!t.done_last, ground });
    this.notes = [...this.notes, n];
    // (In the same moment as it comes on the board: it is never seen at the end first.)
    // (Only a note whose title waits is remembered so: only it can be taken away as if never made.)
    if (at && was) {
      const onWall = !!this.board?.wall;
      const saving = this.board?.place(n.id, at) ?? undefined;
      if (opts.fresh) this.placed.set(n.id, { ...was, saving, wall: onWall });
    }
    // (Its blank lines with it: never "Empty" for a moment.)
    const blanks = blanksOf(t);
    if (blanks.task || blanks.idea) this.blanks = { ...this.blanks, [n.id]: blankIds(blanks) };
    for (const line of t?.lines ?? []) {
      if (isBlank(line)) continue;
      const it = await this.api.createItem({ noteId: n.id, kind: line.kind, text: line.text, alarm: line.deadline ? "deadline" : "reminder" });
      this.items = [...this.items, it];
      for (const s of line.steps ?? []) {
        const step = await this.api.createItem({ noteId: n.id, kind: "task", text: s, parentId: it.id });
        this.items = [...this.items, step];
      }
    }
    // Undo takes it away with what it holds then; redo puts that back as it was, with the same
    // ids (a new note made again would leave the next undo nothing to take back: ids are never
    // given twice).
    const id = n.id;
    let kept: { notes: Note[]; items: Item[]; pictures: Picture[]; steps: SavedSteps | null } | null = null;
    // (Written in since: it went to the Trash, its writing with it, since this time.)
    let trashedAt: number | null = null;
    let inTrash = false;
    const step = {
      label: "Note added" as Key,
      undo: async () => {
        if (this.fresh === id) this.fresh = null;
        this.placed.delete(id);
        this.added.delete(id);
        await this.pageLeaves([id]);
        await this.leaveBoard([id]);
        if (this.kept(id)) {
          trashedAt = await this.madeToTrash(id, trashedAt);
          inTrash = true;
          return;
        }
        kept = structuredClone(
          $state.snapshot({
            notes: this.notes.filter((x) => x.id === id),
            items: this.items.filter((x) => x.note_id === id),
            pictures: this.pictures.filter((x) => x.note_id === id),
            steps: (this.settings.board_steps ?? null) as SavedSteps | null,
          }),
        ) as { notes: Note[]; items: Item[]; pictures: Picture[]; steps: SavedSteps | null };
        // (Its places in the board's saved columns go with it, and come back with a redo.)
        const pruned = dropFromSteps(this.settings.board_steps as SavedSteps | undefined, id);
        if (pruned) await this.setSetting("board_steps", pruned);
        this.notes = this.notes.filter((x) => x.id !== id);
        this.items = this.items.filter((x) => x.note_id !== id);
        this.pictures = this.pictures.filter((x) => x.note_id !== id);
        if (this.focus?.note === id) this.focus = null;
        // (Gone for good: it holds nothing yet but what it was made with, which Redo brings back.
        // Removing a note never removes its writing: one written in went to the Trash above.)
        inTrash = await this.deleteMade(id);
        if (inTrash) trashedAt = this.trash.get(id) ?? null;
      },
      redo: async () => {
        if (inTrash) {
          await this.madeFromTrash(id);
          inTrash = false;
          if (!waits) this.focusNote(id);
          return;
        }
        if (!kept) return;
        if (kept.steps) {
          const again = putBackInSteps(this.settings.board_steps as SavedSteps | undefined, kept.steps, id);
          if (again) await this.setSetting("board_steps", again);
        }
        await this.restoreAll(kept.notes, kept.items, kept.pictures);
        // (Waiting in the Inbox, it isn't gone to: its page would open over the board.)
        if (!waits) this.focusNote(id);
      },
    };
    record(step);
    // (Only a note whose title waits can be taken away as if never made: only it is remembered.)
    if (opts.fresh) {
      this.added.set(id, step);
      this.fresh = id;
    }
    // (Made where it was clicked, it is in sight already: no glow, no scrolling to it. In a folder,
    // it is on the main board, out of sight: said, with the way to it.)
    if (land.elsewhere) this.madeElsewhere(n);
    else if (!at && !home) this.focusNote(n.id);
    return n;
  }

  /** A new note made somewhere named, whatever is open: a board, a main board, or waiting in the
   * Inbox. One step ("Note added"), as any new note; not gone to, nor its title asked for. */
  newNoteAt(title: string, home: NewHome): Promise<Note> {
    return this.fromTemplate(null, title, { home });
  }
  /** The same, already something ("Add" in the list of Books: a Book): made and told what it is, as ONE
   * step. Null: refused, and said, with no note left of it. */
  newThingAt(title: string, home: NewHome, kind: string): Promise<Note | null> {
    return this.newWith(title, home, (n) => [{ change: () => this.api.vaultWrite([{ do: "give", of: { note: n.id }, kind }]) }]);
  }
  /** A new note and all that is done with it (what it is, the board made for it, the detail that names it:
   * `parts`, in order, once it is there), as ONE step. Null: one was refused, and said; nothing is left of any
   * of it. */
  newWith(title: string, home: NewHome, parts: (n: Note) => readonly { change: () => Promise<VaultAnswer<VaultChanged>> }[], label: HistoryStep["label"] = "Note added"): Promise<Note | null> {
    return this.vaultWhole(async (record, asked) => {
      const steps: HistoryStep[] = [];
      await this.settleWrites();
      asked();
      const n = await this.track(this.fromTemplate(null, title, { home, record: (s) => steps.push(s) }));
      for (const p of parts(n)) {
        const done = await this.vaultStep(label, p.change).catch(() => null);
        if (!done) {
          for (const step of steps.reverse()) await step.undo();
          return null;
        }
        if (done.step) steps.push(done.step);
      }
      record(joined(label, steps));
      return n;
    });
  }

  /** The New note window (`at`: from the board's right-click menu, where its note goes). */
  openTemplates(at: BoardPoint | null = null) {
    this.templateAt = at;
    this.templatesOpen = true;
  }

  /** A new note's own step in the undo list (to forget it when the note is taken away at once). */
  private added = new Map<number, HistoryStep>();
  /** A new note put at a spot of the board: the board as it was before (its saved columns, the
   * notes' order), and the board's saving of its new place. */
  private placed = new Map<number, { steps: SavedSteps | null; order: number[]; saving?: Promise<void> | void; wall?: boolean }>();

  /** The space for a new note at a spot of the board: the board's; in "All", that of the notes
   * around it, else Work. */
  spaceAt(at: BoardPoint): Space {
    if (this.view !== "all") return this.view;
    const near = this.board?.around(at) ?? { above: null, below: null };
    const of = (id: number | null) => (id == null ? undefined : this.notes.find((n) => n.id === id)?.space);
    return spaceForSpot(this.view, of(near.above), of(near.below));
  }

  /** The new note's title, typed as it waits (part of making it: one Undo takes the note away,
   * named; no step of its own). */
  async nameNew(n: Note, title: string) {
    if (this.fresh === n.id) this.fresh = null;
    this.placed.delete(n.id);
    this.added.delete(n.id);
    const found = this.notes.find((x) => x.id === n.id);
    const t = title.trim();
    if (!found || !t || t === found.title || t === "Inbox") return;
    await this.putNote({ ...($state.snapshot(found) as Note), title: t }, null);
  }

  /** The new note left as it came (no title typed, nothing in it): Esc, or a click away, takes
   * it away again (it fades off), as if it never was: nothing to undo. */
  async dropNew(id: number): Promise<boolean> {
    if (this.fresh === id) this.fresh = null;
    const step = this.added.get(id);
    const n = this.notes.find((x) => x.id === id);
    if (!step || !n || this.items.some((i) => i.note_id === id) || this.pictures.some((p) => p.note_id === id) || this.kept(id)) return false;
    if (!this.history.forget(step)) return false;
    this.added.delete(id);
    // The board as it was: its saved columns (every column count), the notes' order. (Read
    // before the undo, which forgets it.)
    const was = this.placed.get(id);
    this.placed.delete(id);
    await step.undo();
    // (Placed by a Wall's hands, the board's columns were never touched: nothing to put back
    // there. W1b fix round, audit L1.)
    if (was) await was.saving;
    if (was && !was.wall) {
      await this.setSetting("board_steps", was.steps ?? {});
      const ids = was.order.filter((x) => this.notes.some((n) => n.id === x));
      await this.reorder([...ids, ...this.notes.filter((n) => !ids.includes(n.id)).sort((a, b) => a.sort - b.sort).map((n) => n.id)]);
    }
    return true;
  }

  /** A blank line filled in: it becomes a real line of the note (at the end of its kind), and
   * that blank goes. */
  async fillBlank(noteId: number, kind: Kind, blank: number, raw: string): Promise<Item | null> {
    const made = await this.addLine(noteId, raw, kind);
    if (made) this.dropBlank(noteId, kind, blank);
    return made;
  }

  /** One blank line taken from the note (filled in, or taken away with Backspace). */
  dropBlank(noteId: number, kind: Kind, blank: number) {
    this.blanks = withoutBlank(this.blanks, noteId, kind, blank);
  }

  // ---- The evening look back ----

  /** Opens the look back: on `day` (its notification's), else the evening's or today's. */
  openLookback(day: number | null = null) {
    this.lookbackFor = day;
    this.lookbackOpen = true;
  }

  /** Puts the look back away without saying it was seen (Esc, another view opening). */
  hideLookback() {
    this.lookbackOpen = false;
    this.lookbackFor = null;
  }

  /** Closes the look back. The day it showed is said done: the evening's own card for that day,
   * or the day of the notification it was opened from (an older one's never takes away today's
   * evening card). One opened by hand earlier in the day just closes (the evening's still
   * comes). */
  async dismissLookback() {
    const d = this.lookbackFor != null ? new Date(this.lookbackFor) : lookbackDay(this.now.getTime(), this.day, this.workHours);
    this.hideLookback();
    // Never an older day over a later one ("YYYY-MM-DD" sorts as days do): an older look back
    // closed after tonight's would bring tonight's back.
    const stored = this.settings.lookback_dismissed;
    if (d && !(typeof stored === "string" && stored > dayKey(d))) await this.setSetting("lookback_dismissed", dayKey(d));
  }

  /** A new note in `space`, on one of its boards (`board`; null: its main board; left out: the
   * board open, as every new note: placeEdit.ts `noteLanding`). */
  async newNote(title: string, space: Space = this.space, board?: number | null): Promise<Note> {
    let elsewhere = false;
    let inbox: boolean | undefined;
    if (board === undefined) ({ space, board, elsewhere, inbox } = noteLanding(this.openPlace, space, this.begun));
    const n = await this.madeNote(title, space, board, inbox);
    this.notes = [...this.notes, n];
    if (elsewhere) this.madeElsewhere(n);
    return n;
  }

  /** New order of the visible notes; hidden ones keep their place after them. */
  async reorder(visibleIds: number[]) {
    visibleIds = visibleIds.filter((id) => !inMemory(id));
    const hidden = this.notes.filter((n) => !visibleIds.includes(n.id)).sort((a, b) => a.sort - b.sort);
    const ids = [...visibleIds, ...hidden.map((n) => n.id)];
    const pos = new Map(ids.map((id, i) => [id, i]));
    this.notes = this.notes.map((n) => ({ ...n, sort: pos.get(n.id) ?? n.sort }));
    await this.api.reorderNotes(ids);
  }

  /** The board's saved columns are kept for each view (on its main board, as before boards) and
   * for each board open in it ("work@12"). */
  get stepsView(): string {
    const open = this.openPlace;
    return open ? `${this.view}@${open.id}` : this.view;
  }

  /** The board's saved columns for this view at this column count ("view:cols"). */
  boardSteps(key: string): Step[] | null {
    const all = this.settings.board_steps as Record<string, Step[]> | undefined;
    const s = all?.[key];
    return Array.isArray(s) ? s : null;
  }

  /** After a drag: keeps the columns as shown. Other column counts of the same view start
   *  again from the new order (their old arrangement no longer matches). */
  async saveBoardSteps(view: string, cols: number, steps: Step[]) {
    const all = { ...((this.settings.board_steps as Record<string, Step[]> | undefined) ?? {}) };
    for (const k of Object.keys(all)) if (k.startsWith(`${view}:`)) delete all[k];
    steps = steps.filter((s) => !inMemory(s.id));
    all[`${view}:${cols}`] = steps.map((s) => ({ id: s.id, c: s.c }));
    await Promise.all([this.setSetting("board_steps", all), this.reorder(steps.map((s) => s.id))]);
  }

  async setCustom(list: CustomColour[]) {
    await this.setSetting("custom_palette", list);
  }

  /** "Keep the panel open". */
  async setPinned(on: boolean) {
    this.pinned = on;
    await this.api.setPinned(on);
  }

  /** Floating: above every other window, or not (the header button and Settings). */
  async setFloatOnTop(on: boolean) {
    this.win = { ...this.win, float_on_top: on };
    await this.api.setFloatOnTop(on);
  }

  /** The docked panel's width: live while dragging, `save` remembers it for this screen. */
  async resizeDocked(width: number, snap: boolean, save: boolean): Promise<number> {
    const w = (await this.api.resizeDocked(width, snap, save)) ?? this.win.width;
    this.win = { ...this.win, width: w };
    // (In place, as `setSetting`.)
    if (save) this.settings.docked_width = w;
    return w;
  }

  async refreshWindow() {
    this.win = await this.api.windowInfo();
  }

  /** Jump to a note: shows its space when needed, and its board, then it glows. */
  focusNote(id: number, at?: { place: number | null }) {
    const n = this.notes.find((x) => x.id === id);
    if (!n) return;
    // (Shown on its board: the Calendar steps away; "Back to the calendar" is offered, and the note
    // glows once the board is back.)
    const back = this.calendar.open ? this.calendarHere() : null;
    // (On no board, it waits in the Inbox or is a board's own: its page, the board under it left as
    // it is. Another page showing gives way to it.)
    if (!at && !n.archived && this.onNoBoard(n)) {
      this.closeCalendar();
      this.banner = null;
      if (this.view !== "all" && this.view !== n.space) void this.setView(n.space);
      if (back) this.calendarReturn = { ...back, view: this.view, place: this.shownHere(this.view) };
      return void page.openPage(id, "search");
    }
    // (A page showing is saved, then closes. D11.)
    void page.leave();
    this.closeCalendar();
    // (Elsewhere now: a reminder's banner, whose Back was for where you were, goes. Shown on a
    // main board's wall (`at`, wallTrip `showOnWall`): in its space, All having no Wall.)
    const away = at && at.place == null ? this.view !== n.space : this.view !== "all" && this.view !== n.space;
    if (away) {
      this.banner = null;
      void this.setView(n.space);
    }
    // (`at`: on that board, a visitor on its wall. Else the Inbox shows whatever board is open;
    // an archived note shows on none.)
    if (at) {
      if (this.shownHere(this.view) !== at.place) {
        this.banner = null;
        this.openAt(at.place);
      }
    } else if (!this.inboxIds.has(n.id) && !n.archived && !this.visibleNotes.some((x) => x.id === n.id)) {
      this.banner = null;
      this.openAt(this.boardFor(n));
    }
    // (The Inbox opens to show it: as if opened by hand, so a long one going among the notes takes
    // the board up to it: App.svelte `flip`.)
    if (this.inboxIds.has(n.id)) {
      this.jumpToInbox(away);
    }
    if (back) {
      this.calendarReturn = { ...back, view: this.view, place: this.shownHere(this.view) };
      this.glowLater = { note: id, line: null };
    } else this.glow = { id, at: Date.now() };
  }

  // ---- Boards and folders (places.ts) ----

  /** Opens a board or folder in the view showing (null: the main board; in All, both). One that
   * isn't there, or not of the space showing, opens nothing. */
  openAt(id: number | null) {
    this.setHere(this.view, id, false);
  }

  /** A view's place (`ahead`: what Forward goes to; left out, what was ahead is forgotten). */
  private setHere(v: SpaceView, id: number | null, ahead: boolean, steps?: (number | null)[]) {
    if (id != null && !this.places.some((p) => p.id === id && this.shown.has(p.id) && (v === "all" || p.space === v))) return;
    if (this.here[v] !== id) this.here = { ...this.here, [v]: id };
    const next = steps ?? (ahead ? this.placeAhead[v] : []);
    if (next !== this.placeAhead[v] && (next.length || this.placeAhead[v].length)) this.placeAhead = { ...this.placeAhead, [v]: next };
  }

  /** Goes to a board or folder from the tree, the breadcrumb or a folder's card (null: the main
   * board): up to one above, Forward can walk back down again. A reminder's banner goes. */
  goPlace(id: number | null) {
    // (A board picked in the tree, the path, a folder's card: it shows, the Calendar steps away;
    // a page showing is saved, then closes. D11. A board on its Page side keeps it: under a
    // note's page, its own page is there again.)
    void page.leave(id != null && id === page.side);
    this.closeCalendar();
    const s = stepTo(this.places, { here: this.shownHere(this.view), ahead: this.placeAhead[this.view] }, id);
    this.banner = null;
    this.setHere(this.view, s.here, true, s.ahead);
  }

  /** Goes to a board or folder found elsewhere (Search): its space shows when another, then it
   * opens there as from the tree. */
  async goToPlace(id: number) {
    const p = this.places.find((x) => x.id === id && this.shown.has(x.id));
    if (!p) return;
    if (this.view !== "all" && this.view !== p.space) await this.setView(p.space);
    this.goPlace(p.id);
  }

  /** A space's main board, from All (its row in the tree, the first part of the path): that space
   * shows, at its main board. */
  async openMainOf(space: Space) {
    void page.leave();
    this.closeCalendar();
    this.banner = null;
    this.setHere(space, null, false);
    await this.setView(space);
  }

  /** Back one level (the folder it is in; from the top level, the main board). False on the main
   * board: there's nowhere up. */
  placeBack(): boolean {
    const s = stepUp(this.places, { here: this.shownHere(this.view), ahead: this.placeAhead[this.view] });
    if (!s) return false;
    this.banner = null;
    this.setHere(this.view, s.here, true, s.ahead);
    return true;
  }

  /** Forward again to the place just backed out of. False when there's none. */
  placeForward(): boolean {
    const v = this.view;
    const there = (id: number | null) => id == null || this.places.some((p) => p.id === id && this.shown.has(p.id) && (v === "all" || p.space === v));
    const s = stepForward({ here: this.shownHere(v), ahead: this.placeAhead[v] }, there);
    if (!s) return false;
    this.banner = null;
    this.setHere(v, s.here, true, s.ahead);
    return true;
  }

  /** How many notes each board holds (not archived, not the Inbox), by tree row key ("main:work",
   * a board's id): the tree's counts. */
  boardCounts = $derived.by(() => {
    const out = new Map<string, number>();
    for (const n of this.#calendarNotes) {
      if (n.archived || this.inboxIds.has(n.id)) continue;
      // (One waiting in the Inbox counts there; a board's own note is the board, not one of its notes.)
      const w = this.whereOf(n);
      if (w.at === "inbox" || w.at === "home") continue;
      const k = w.at === "main" ? mainKey(n.space) : placeKey(w.id);
      out.set(k, (out.get(k) ?? 0) + 1);
    }
    return out;
  });

  /** A board's notes (not archived, not the Inbox), in the board's order: a folder's card shows
   * their colours. */
  notesOn(board: number): Note[] {
    return this.notes.filter((n) => !n.archived && this.isOn(n, board)).sort((a, b) => a.sort - b.sort || a.id - b.id);
  }

  /** The views where a place (gone now) was open go to the folder it was in (its main board at
   * the top level). */
  private leavePlace(p: Place) {
    const up = p.parent_id ?? null;
    const gone = new Set([p.id]);
    if (Object.values(this.here).some((id) => id != null && gone.has(id)))
      this.here = Object.fromEntries(Object.entries(this.here).map(([v, id]) => [v, id != null && gone.has(id) ? up : id])) as Record<SpaceView, number | null>;
    // A reminder's banner: its Back goes where the views went; one for the place that went goes.
    const b = this.banner;
    if (b && b.at != null && gone.has(b.at)) this.banner = null;
    else if (b && b.prev != null && gone.has(b.prev)) this.banner = { ...b, prev: up };
  }

  /** A board or folder changed by the backend: in the list as it is now. */
  private putPlace(p: Place) {
    this.places = this.places.some((x) => x.id === p.id) ? this.places.map((x) => (x.id === p.id ? p : x)) : [...this.places, p];
  }

  /** The boards and folders read again (after a delete or its Undo: those moved with it too). */
  private async rereadPlaces() {
    const all = await this.api.listPlaces();
    this.turns.as(all, () => (this.places = keepRows(this.places, all)), "part");
  }

  /** Said when a change to boards and folders can't be made (the backend would refuse it too). */
  private refused(problem: PlaceProblem): boolean {
    if (!problem) return false;
    this.showToast(() => problemText(problem), undefined, 6500);
    return true;
  }

  /** A new board or folder in a folder of `space` (`parent`; null: its top level), at `sort` (left
   * out: after the last of its kind there). Undo takes it away, redo brings it back with its id. */
  async createPlace(space: Space, kind: PlaceKind, parent: number | null, name: string, sort?: number): Promise<Place | null> {
    if (this.refused(createProblem(this.places, space, parent, kind, name))) return null;
    return this.stepPlace((record) => this.placeMade(space, kind, parent, name.trim(), sort ?? null, record));
  }
  private async placeMade(space: Space, kind: PlaceKind, parent: number | null, name: string, sort: number | null, record: (step: HistoryStep) => void): Promise<Place> {
    const made = await this.api.createPlace(space, kind, parent, name, sort);
    this.putPlace(made);
    let gone: DeletedPlace | null = null;
    let away: HistoryStep | null = null;
    record({
      label: kind === "board" ? "Board added" : "Folder added",
      undo: async () => {
        if (!this.places.some((p) => p.id === made.id)) return;
        const own = this.noteOfBoard(made.id);
        // (Written in, or given tasks, since: it goes to the Trash with them, as a note's making
        // taken back does.)
        if (own && (this.kept(own) || this.items.some((i) => i.note_id === own.id) || this.pictures.some((x) => x.note_id === own.id))) {
          away = await this.vaultStep("Board added", () => this.api.putAwayPlace(made.id, "trash", false), { leaves: [own.id] }).then((d) => d?.step ?? null);
          if (away) this.#undoSays = { words: () => tr("Board in the Trash, with its page"), more: { label: () => tr("See the Trash"), run: () => this.openArchive("board", "trash") } };
          return;
        }
        gone = await this.api.deletePlace(made.id);
        // (A note of its own that holds nothing, its first words taken back say, goes with it.)
        if (own) {
          this.notes = this.notes.filter((n) => n.id !== own.id);
          await this.api.deleteNote(own.id, true);
        }
        await this.afterDelete(gone);
      },
      redo: async () => {
        if (away) {
          await away.undo();
          away = null;
        } else if (gone) await this.putBack(gone);
      },
    });
    return made;
  }

  /** A new name for a board or folder (one of its folder's names is refused, whatever its case). */
  async renamePlace(p: Place, name: string): Promise<boolean> {
    if ((this.#vault || this.#whole) && (await this.boardGoing(p.id))) return false;
    const found = this.places.find((x) => x.id === p.id);
    if (!found || name.trim() === found.name) return false;
    if (this.refused(renameProblem(this.places, p.id, name))) return false;
    const prev = found.name;
    const next = name.trim();
    const put = async (to: string, title?: string) => {
      if (!this.places.some((x) => x.id === p.id)) return;
      const saved = await this.api.renamePlace(p.id, to, title);
      // (Its note is renamed with it: places.rs `rename`.)
      this.turns.as(saved, () => {
        this.putPlace(saved);
        const n = this.noteOfBoard(p.id);
        const is = title ?? titled(to);
        if (n && n.title !== is) this.replaceNote({ ...n, title: is });
      });
    };
    const title = this.noteOfBoard(p.id)?.title;
    await this.stepPlace(async (record) => {
      await put(next);
      // (A board shows the beginning of a long title, or "Work (2)": taken back with its note's title,
      // whole, and the name as it was shown.)
      record({ label: "Renamed", undo: () => put(prev, title), redo: () => put(next) });
    });
    return true;
  }

  /** Into another folder of its space (`parent`; null: the top level) and/or to another place
   * among its kind there (`sort`; left out: where it is in the same folder, at the end of its kind
   * in another). Its contents go with it. Never into itself or one inside it. */
  async movePlace(p: Place, parent: number | null, sort?: number): Promise<boolean> {
    if ((this.#vault || this.#whole) && (await this.boardGoing(p.id))) return false;
    const found = this.places.find((x) => x.id === p.id);
    if (!found || (parent === (found.parent_id ?? null) && (sort == null || sort === found.sort))) return false;
    if (this.refused(moveProblem(this.places, p.id, parent))) return false;
    const prev = { parent: found.parent_id ?? null, sort: found.sort };
    const put = async (to: number | null, at?: number) => {
      if (this.places.some((x) => x.id === p.id)) this.putPlace(await this.api.movePlace(p.id, to, at ?? null));
    };
    await this.stepPlace(async (record) => {
      await put(parent, sort);
      const now = this.places.find((x) => x.id === p.id);
      const next = now ? { parent: now.parent_id ?? null, sort: now.sort } : { parent, sort };
      record({ label: found.kind === "board" ? "Board moved" : "Folder moved", undo: () => put(prev.parent, prev.sort), redo: () => put(next.parent, next.sort) });
    });
    return true;
  }

  /** Deletes a board or folder, losing nothing: a board's notes (archived ones too) go to the main
   * board; a folder's contents move up one level, a name there already taking "Name (2)". The
   * views where it was open go up a level; the Calendar's filters that ticked a folder whole tick
   * what it held instead (calendarSettings.ts `folderGone`). One step Undo takes back whole, with
   * the same ids, the filters too. */
  async deletePlace(p: Place): Promise<boolean> {
    if ((this.#vault || this.#whole) && (await this.boardGoing(p.id))) return false;
    const found = this.places.find((x) => x.id === p.id);
    if (!found) return false;
    // (A board that has a page is put in the Trash whole: things.svelte.ts.)
    if (found.kind === "board" && this.noteOfBoard(found.id)) return endBoard(found, "trash");
    return this.stepPlace((record) => this.placeDeleted(found, record));
  }
  private async placeDeleted(found: Place, record: (step: HistoryStep) => void): Promise<boolean> {
    const before = this.here;
    let gone = await this.api.deletePlace(found.id);
    // (While the places still hold it, before they're read again.)
    const unfilter = () => this.rewriteCalendarFilters(folderGone(this.settings, this.places.find((x) => x.id === found.id) ?? found, this.places));
    let ticksBack = await unfilter();
    // (Once it is gone: what keeps something of it, its look's pictures, look.svelte.ts. Its look
    // is still there, pruned only at the next start.)
    const keep = async () => (await this.placeGone?.(found).catch(() => null)) ?? null;
    let kept = await keep();
    await this.afterDelete(gone);
    const after = this.here;
    record({
      label: found.kind === "board" ? "Board deleted" : "Folder deleted",
      // (The views it was open in show it again, unless something else was opened there since.)
      undo: async () => {
        await this.putBack(gone);
        await ticksBack?.();
        await this.placeRestored?.(kept);
        const views = (Object.keys(before) as SpaceView[]).filter((v) => before[v] !== after[v] && this.here[v] === after[v]);
        if (views.length) this.here = { ...this.here, ...Object.fromEntries(views.map((v) => [v, before[v]])) };
      },
      redo: async () => {
        if (!this.places.some((x) => x.id === found.id)) return;
        gone = await this.api.deletePlace(found.id);
        ticksBack = await unfilter();
        kept = await keep();
        await this.afterDelete(gone);
      },
    });
    const name = found.name;
    this.showToast(() => (found.kind === "board" ? tr("Board “{name}” deleted", { name }) : tr("Folder “{name}” deleted", { name })), { label: () => tr("Undo"), run: () => void this.undo() });
    return true;
  }

  /** The board after a delete (`gone`): its notes on the main board, the places as they are now,
   * the views where it was open a level up. */
  private async afterDelete(gone: DeletedPlace) {
    const held = new Set(gone.notes);
    const p = gone.place;
    let walls: Promise<void> | undefined;
    // Its wall is left as it is (its pictures, words, zones and threads go with the board: Rust's
    // `prune` tombstones them at the next start, so an Undo finds them all). Its notes land on the
    // main board's wall at free spots (worked out there, written by its next write: wall.svelte.ts
    // `spotsFor`). A Redo brings back the rows an Undo took off that wall for them.
    if (p.kind === "board" && held.size) {
      const main = mainKey(p.space);
      const was = this.wallGone.get(p.id);
      // (Their rows there now are visitors' they had before: an Undo leaves those.)
      const stays = new Map([...held].map((id) => [id, wall.noteRow(main, id)?.id ?? null]));
      this.wallGone.set(p.id, { stays, also: null });
      // (In the same tick as the notes: audit M1.)
      walls = was?.also?.back();
    }
    if (held.size) this.turns.as(gone, () => (this.notes = this.notes.map((n) => (held.has(n.id) && n.board_id === p.id ? { ...n, board_id: null } : n))));
    await walls;
    this.leavePlace(gone.place);
    await this.rereadPlaces();
    // (It had a note of its own by then, a plain one now: its row says no board any more.)
    if (this.thingOfPlace(p.id)) await this.refresh();
  }

  /** Per board deleted this session: its notes' visitor rows on the main board's wall as it went
   * (never taken off), and what its last Undo did on the walls (taken back by its Redo). */
  private wallGone = new Map<number, { stays: Map<number, string | null>; also: Also | null }>();

  /** The Undo of a delete: everything back as it was (the backend's `put_back`), here too. */
  private async putBack(gone: DeletedPlace) {
    await this.api.putBackPlace(gone);
    // (The board first, then its notes on it: never shown on the main board in between.)
    await this.rereadPlaces();
    const held = new Set(gone.notes);
    const p = gone.place;
    // (Never one sent elsewhere since, to the Inbox say: Rust leaves it there too.)
    const home = (n: Note) => held.has(n.id) && n.space === p.space && n.board_id == null && !this.#waits.has(n.id);
    let walls: Promise<void> | undefined;
    // (The rows written for them on the main board's wall since the delete go first, in the same
    // step, so they never stay there as visitors; the board's own wall is as it was.)
    if (p.kind === "board" && held.size) {
      const g = this.wallGone.get(p.id);
      const also = wall.notesMoved(this.notes.filter(home).map((n) => ({ id: n.id, from: mainKey(p.space), to: placeKey(p.id), stays: g?.stays.get(n.id) ?? null })));
      this.wallGone.set(p.id, { stays: g?.stays ?? new Map(), also });
      // (In the same tick as the notes: audit M1.)
      walls = also.run();
    }
    if (held.size) this.notes = this.notes.map((n) => (home(n) ? { ...n, board_id: p.id } : n));
    await walls;
    if ((gone as DeletedPlace & { own?: string | null }).own) await this.refresh();
  }

  /** Puts a note on a board (null: its space's main board). A board of the other space takes the
   * note there too. Never the Inbox, nor a note called "Inbox" that would become the other
   * space's (as `setNoteSpace`). */
  async setNoteBoard(n: Note, board: number | null): Promise<boolean> {
    if ((this.#vault || this.#whole) && (await this.movingNow(n))) return false;
    const found = this.notes.find((x) => x.id === n.id);
    if (!found || inMemory(found.id) || this.inboxIds.has(found.id)) return false;
    const to = board == null ? null : this.places.find((p) => p.id === board && p.kind === "board");
    if (to === undefined) return false;
    const space = to?.space ?? found.space;
    if (this.isOn(found, board) && space === found.space) return false;
    // (Out of the Inbox, or a card that is a board: one change of the vault, its mark or its board
    // with it.)
    if (this.movesWhole(found)) return this.moveHome([found.id], board == null ? { at: "main", space } : { at: "board", board }, this.moveLabel(found, { space, board }));
    if (space !== found.space && isInbox(found)) {
      const there = this.inboxOf(space);
      if (!there || found.id < there.id) return false;
    }
    return this.stepPlace((record) => this.boardSet(found, board, space, record));
  }
  private async boardSet(found: Note, board: number | null, space: Space, record: (step: HistoryStep) => void): Promise<boolean> {
    const prev = $state.snapshot(found) as Note;
    const had = savedInboxes(this.notes);
    // (It leaves its board's wall in the same step: wall.svelte.ts `noteMoved`.)
    // (In the same tick as the note: its row never gone a frame before it leaves, nor after.
    // W1c fix round, audit M1.)
    const also = wall.noteMoved(found, wall.homeOf(found), board == null ? mainKey(space) : placeKey(board));
    const walls = also.run();
    this.replaceNote({ ...prev, board_id: board, space });
    const keys: (keyof Note)[] = ["board_id", "space"];
    // (Both writes sent at once: W1c extra round, audit L1.)
    const moving = this.api.setNoteBoard(found.id, board);
    // (Put back as of its question: `saveNote`.)
    const asked = this.turns.last;
    const r = await this.together(walls, moving, {
      page: (refused) =>
        this.turns.as(refused ? asked : undefined, () => {
          const cur = this.notes.find((x) => x.id === found.id);
          if (cur) this.replaceNote(withFields(plain(cur), prev, keys));
        }),
      walls: () => also.back(),
      note: () => this.revertNote(prev, keys),
    }).catch((reason: unknown) => ({ ok: false as const, reason }));
    if (!r.ok) {
      // Refused, its walls' write or its own (that board went meanwhile, say): the note as it
      // was, its wall's row back, the boards as they are, and why (audit L1).
      await this.rereadPlaces().catch(() => {});
      this.showToast(() => String(r.reason), undefined, 6500);
      return false;
    }
    const saved = r.value;
    const turn = this.turns.turnOf(saved);
    this.replaceNote(saved);
    this.marksFollow(saved, turn);
    await this.keepInboxes(had);
    record({ label: "Moved to another board", ...this.moveSteps(prev, saved, keys, also) });
    return true;
  }

  /** A note moved to a board (`to.board`; null: the main board of `to.space`) by a drop or by
   * Move to board…: it leaves the board shown when it won't be on it any more (`left`: the drop
   * took it off already), and one toast names where it went, with Undo. `inbox`: it waits in the
   * Inbox of `to.space` (a card that is a board leaves its board, for home). */
  async moveNoteTo(n: Note, to: { space: Space; board: number | null; inbox?: boolean }, opts: { left?: boolean } = {}): Promise<boolean> {
    if ((this.#vault || this.#whole) && (await this.movingNow(n))) return false;
    let found = this.notes.find((x) => x.id === n.id);
    if (!found || inMemory(found.id) || this.inboxIds.has(found.id)) return false;
    if (found.space === to.space && (to.inbox ? this.onNoBoard(found) : this.isOn(found, to.board))) return false;
    // (Refused before it leaves the board, and said: never a note fading away and back.)
    const refusal = this.moveRefusal(found, to);
    if (refusal) {
      this.showToast(refusal, undefined, 6500);
      return false;
    }
    if (to.inbox || this.movesWhole(found)) return this.moveWhole(found, to, !!opts.left);
    const open = this.openPlace;
    const shows = open ? open.kind === "board" && to.board === open.id : to.board == null && (this.view === "all" || this.view === to.space);
    if (!opts.left && !shows) await this.leaveBoard([found.id]);
    // (As it is once it has left: renamed, folded, put away in that quarter of a second.)
    found = this.notes.find((x) => x.id === n.id);
    if (!found || this.trash.has(found.id)) return false;
    let ok: boolean;
    if (to.board == null && to.space !== found.space) {
      // (As Work / Personal in its menu, its Undo and Redo moving it as a drop does.)
      const prev = $state.snapshot(found) as Note;
      const also = wall.noteMoved(found, wall.homeOf(found), mainKey(to.space));
      try {
        await this.stepPlace(async (record) => {
          const saved = await this.putNote({ ...prev, space: to.space, board_id: null }, null, also);
          const keys: (keyof Note)[] = ["space", "board_id"];
          record({ label: to.space === "work" ? "Moved to Work" : "Moved to Personal", ...this.moveSteps(prev, saved, keys, also) });
        });
      } catch (e) {
        // (Refused: the note and its walls are as they were (`putNote`); said why. Audit L1.)
        this.showToast(() => String(e), undefined, 6500);
        return false;
      }
      ok = true;
    } else ok = await this.setNoteBoard(found, to.board);
    if (!ok) return false;
    const name = to.board == null ? null : (this.places.find((p) => p.id === to.board)?.name ?? null);
    const space = to.space;
    this.showToast(() => tr("Moved to {board}", { board: name ?? mainBoardName(space) }), { label: () => tr("Undo"), run: () => void this.undo() });
    return true;
  }

  /** A note whose move is more than its board changed: it waits in the Inbox (its mark goes with
   * it), or it is a board (which goes along to the other space). */
  private movesWhole(n: Note): boolean {
    return this.whereOf(n).at === "inbox" || !!this.boardOfNote(n);
  }
  /** What such a move is called, for its Undo. */
  private moveLabel(n: Note, to: { space: Space; board: number | null; inbox?: boolean }): Key {
    const own = this.boardOfNote(n);
    if (own && n.space !== to.space) return to.space === "work" ? "Moved to Work" : "Moved to Personal";
    if (own) return to.inbox || to.board === own.id ? "Taken off its board" : this.whereOf(n).at === "home" ? "Put on a board" : "Moved to another board";
    return to.inbox ? "Moved to the Inbox" : "Moved out of the Inbox";
  }
  /** `moveNoteTo` for those, and for any note sent to the Inbox: one change of the vault, said. */
  private async moveWhole(n: Note, to: { space: Space; board: number | null; inbox?: boolean }, left: boolean): Promise<boolean> {
    const own = this.boardOfNote(n);
    const from = this.whereOf(n).at;
    const was = this.boardWords(n.space, this.boardFor(n));
    const home: Home = to.inbox ? { at: "inbox", space: to.space } : to.board == null ? { at: "main", space: to.space } : { at: "board", board: to.board };
    const held = own ? heldBy(own).notes.length : 0;
    const label = this.moveLabel(n, to);
    if (!(await this.moveHome([n.id], home, label, left ? [n.id] : []))) return false;
    const now = this.notes.find((x) => x.id === n.id) ?? n;
    const name = noteTitle(now);
    const space = now.space;
    const board = this.boardFor(now);
    const { at } = this.whereOf(now);
    const undo = { label: () => tr("Undo"), run: () => void this.undo() };
    if (own && space !== n.space)
      this.showToast(() => movedWords(name, space, held), undo, 6500);
    else if (at === "home" && from !== "home") this.showToast(() => tr("“{name}” is off {board}. Its own board stays in the boards’ tree", { name, board: was }), undo, 6500);
    else if (at === "inbox") this.showToast(() => tr("Moved to the Inbox"), undo);
    else if (at !== "home") this.showToast(() => tr("Moved to {board}", { board: this.boardWords(space, board) }), undo);
    return true;
  }

  /** Why a note can't go to a board (`to`), in words, or null: a note called "Inbox" never goes
   * to the other space where it would become that space's Inbox (as `setNoteSpace`). */
  moveRefusal(n: Note, to: { space: Space; board: number | null }): (() => string) | null {
    if (to.space === n.space || !isInbox(n)) return null;
    const there = this.inboxOf(to.space);
    if (there && n.id > there.id) return null;
    const name = noteTitle(n);
    return () => tr("A note called “{name}” stays in its space.", { name });
  }

  /** Is a note on the board shown (its space's, its board's)? */
  private showsHere(n: Pick<Note, "id" | "space" | "board_id">): boolean {
    const open = this.openPlace;
    if (this.view !== "all" && this.view !== n.space) return false;
    return open ? open.kind === "board" && this.isOn(n, open.id) : this.isOn(n, null);
  }

  /** A note's move's Undo and Redo: the note back (or moved again) with what its walls do with it
   * (`also`: `back` with the Undo, `run` with the Redo, each the other's way back if the note's
   * write is refused), in the same tick, all or nothing (`moveWith`). */
  private moveSteps(prev: Note, saved: Note, keys: (keyof Note)[], also: Also): Pick<HistoryStep, "undo" | "redo"> {
    return {
      undo: () => this.moveBack(prev, keys, also.back, also.run),
      redo: () => this.moveBack(saved, keys, also.run, also.back),
    };
  }

  /** A note's move to a board taken back (or done again): it leaves the board shown the way a
   * note leaves, and one coming onto it settles in as a note put back does (never a pop). */
  private async moveBack(want: Note, keys: (keyof Note)[], walls: () => Promise<void>, inverse: () => Promise<void>) {
    const now = this.notes.find((x) => x.id === want.id);
    // (`walls`: what its walls do with it, started right before the note changes on the page, in
    // the same tick, once it has left the board shown. W1c fix round, audit M1.)
    if (!now) return this.moveWith(want, keys, walls, inverse);
    const was = this.visibleNotes.some((x) => x.id === want.id);
    const will = this.showsHere({ ...now, ...Object.fromEntries(keys.map((k) => [k, want[k]])) } as Note);
    if (was && !will) await this.leaveBoard([want.id]);
    if (!was && will && !this.over) {
      this.arriveAfter = 300;
      this.arriving = [...this.arriving.filter((id) => id !== want.id), want.id];
    }
    await this.moveWith(want, keys, walls, inverse);
  }

  /** A board besides the main ones exists, in either space: an @word can name one then. */
  anyBoards = $derived(this.places.some((p) => p.kind === "board" && this.shown.has(p.id)));

  /** The space(s) shown have a board besides the main one(s): Move to board… and the Boards
   * button holding a carried note have somewhere to go. */
  hasBoards = $derived(this.places.some((p) => p.kind === "board" && this.shown.has(p.id) && (this.view === "all" || p.space === this.view)));

  /** Every board and folder inside a folder, at any depth. */
  inside(id: number): Place[] {
    return descendants(this.places, id);
  }

  // ---- Pictures ----

  /** Pictures pasted (App.svelte `onPaste`): onto the note `noteId`, or, with `line` (its words),
   * as a new line there holding them. One too big (over 40 MB) or that can't be kept is said, the
   * others still come in; the line is made only for pictures that fit, and goes again (nothing
   * left of it) when none of them could be kept. Whether any was kept. App audit data M3. Those
   * that came in, with their line, are ONE Undo step ("Picture added" / "Pictures added").
   * Counted as a change under way until that step is recorded: an Undo pressed while they are
   * still coming in waits for them and takes them back, never the step before (1.5.0 audit C2:
   * it took back the step before, and the paste's step then wiped that Undo's Redo). */
  pastePictures(noteId: number, files: Blob[], line: string | null): Promise<boolean> {
    return this.track(this.stepPlace((record) => this.pasteNow(noteId, files, line, record)));
  }
  private async pasteNow(noteId: number, files: Blob[], line: string | null, record: (step: HistoryStep) => void): Promise<boolean> {
    const fit = files.filter((f) => f.size <= PICTURE_MAX);
    if (fit.length < files.length) this.showToast(tooBig, undefined, 8000);
    if (!fit.length) return false;
    let it: Item | null = null;
    if (line != null) {
      // (Refused: said already, backend.ts `guardWrites`.)
      it = await this.api.createItem({ noteId, kind: "task", text: line }).catch(() => null);
      if (!it) return false;
      this.upsertItem(it);
    }
    const kept: Picture[] = [];
    for (const f of fit) {
      try {
        const p = await this.addPictureBlob(noteId, it?.id ?? null, f);
        if (p) kept.push(p);
      } catch (e) {
        this.showToast(String(e), undefined, 8000);
      }
    }
    if (it && !kept.length) {
      this.removeLocal([it.id]);
      await this.api.deleteItem(it.id).catch(() => {});
      return false;
    }
    this.recordCameIn(it ? [it] : [], kept, kept.length > 1 ? "Pictures added" : "Picture added", record);
    return kept.length > 0;
  }

  /** Files dropped on a note (filedrop.svelte.ts): pictures (`isPicture`) among its pictures,
   * other files as lines that open them, all ONE Undo step. A picture that can't come in (too
   * big, unreadable) is said, and the others still come in. A line refused stops the drop there:
   * said already (backend.ts `guardWrites`), and the notes are read again, so nothing more is
   * written meanwhile; what came in before it stays, with its Undo. Counted as a change under
   * way until its step is recorded, as a paste is (1.5.0 audit C2). */
  dropFiles(noteId: number, paths: readonly string[], isPicture: (path: string) => boolean): Promise<void> {
    return this.track(this.stepPlace((record) => this.dropNow(noteId, paths, isPicture, record)));
  }
  private async dropNow(noteId: number, paths: readonly string[], isPicture: (path: string) => boolean, record: (step: HistoryStep) => void) {
    const lines: Item[] = [];
    const pics: Picture[] = [];
    for (const path of paths) {
      try {
        if (isPicture(path)) {
          const p = await this.addPictureFile(noteId, null, path);
          if (p) pics.push(p);
        } else {
          const name = path.split(/[\\/]/).pop() || path;
          const it = await this.api.createItem({ noteId, kind: "task", text: name, file: path }).catch(() => null);
          if (!it) break;
          this.upsertItem(it);
          lines.push(it);
        }
      } catch (err) {
        this.showToast(String(err));
      }
    }
    const label: Key = lines.length ? (lines.length + pics.length > 1 ? "Files added" : "Task added") : pics.length > 1 ? "Pictures added" : "Picture added";
    this.recordCameIn(lines, pics, label, record);
  }

  /** Lines and pictures that just came in (a paste, a drop) as ONE Undo step: `lines` made for
   * them (their pictures go with them) and `pics` put among a note's pictures. Undo takes them
   * out (a picture's file is kept a day for that: lib.rs `purge_in`); Redo brings them back as
   * they were. (Pasting a picture had no Undo: found by the Wall's W2.) */
  private recordCameIn(lines: Item[], pics: Picture[], label: Key, record: (step: HistoryStep) => void) {
    if (!lines.length && !pics.length) return;
    const lineIds = new Set(lines.map((l) => l.id));
    const loose = pics.filter((p) => p.item_id == null || !lineIds.has(p.item_id));
    let back: { items: Item[]; pictures: Picture[] } | null = null;
    record({
      label,
      undo: async () => {
        // (Only what is still here: one already gone is never asked of the backend again.)
        const here = lines.map((l) => this.items.find((x) => x.id === l.id)).filter((x): x is Item => !!x);
        const items: Item[] = [];
        const pictures: Picture[] = [];
        for (const l of here) {
          const s = this.snapshotItem(l);
          items.push(...s.items);
          pictures.push(...s.pictures);
        }
        const own = loose.map((p) => this.pictures.find((x) => x.id === p.id)).filter((x): x is Picture => !!x).map((p) => structuredClone($state.snapshot(p)) as Picture);
        back = { items, pictures: [...pictures, ...own] };
        this.removeLocal(items.map((x) => x.id));
        this.pictures = this.pictures.filter((p) => !own.some((o) => o.id === p.id));
        for (const p of back.pictures) this.picturesChanged?.(null, p.id);
        for (const l of here) await this.api.deleteItem(l.id);
        for (const p of own) await this.api.deletePicture(p.id);
      },
      redo: async () => {
        if (!back) return;
        await this.restoreAll([], back.items, back.pictures);
        for (const p of back.pictures) this.picturesChanged?.(p, null);
      },
    });
  }

  async addPictureBlob(noteId: number, itemId: number | null, blob: Blob) {
    if (inMemory(noteId) || inMemory(itemId)) return null;
    // (As lib.rs `save_picture`, before its bytes are read and sent.)
    if (blob.size > PICTURE_MAX) throw tooBig();
    const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const p = await this.api.savePicture(noteId, itemId, bytes, ext);
    this.pictures = [...this.pictures, p];
    thumbs.soon(this.api, p);
    return p;
  }

  async addPictureFile(noteId: number, itemId: number | null, path: string) {
    if (inMemory(noteId) || inMemory(itemId)) return null;
    const p = await this.api.addPictureFile(noteId, itemId, path);
    this.pictures = [...this.pictures, p];
    thumbs.soon(this.api, p);
    return p;
  }

  /** Told when a picture comes back or goes again by Undo / Redo (the viewer's own list). */
  picturesChanged: ((back: Picture | null, gone: number | null) => void) | null = null;

  /** Removed from its note (the picture viewer): said, with Undo; its file is kept a day for that
   * (lib.rs `purge_in`). Undo puts it back as it was, Redo removes it again. App audit data M4
   * (owner call). */
  async deletePicture(p: Picture) {
    if (inMemory(p.note_id) || inMemory(p.item_id)) return;
    const snap = structuredClone($state.snapshot(p)) as Picture;
    // (Back where it was among the pictures: a line's show in this order.)
    let at = -1;
    const drop = async () => {
      at = this.pictures.findIndex((x) => x.id === snap.id);
      this.pictures = this.pictures.filter((x) => x.id !== snap.id);
      this.picturesChanged?.(null, snap.id);
      await this.api.deletePicture(snap.id);
    };
    await this.stepPlace(async (record) => {
      await drop();
      record({
      label: "Picture removed",
      undo: async () => {
        await this.api.restore([], [], [snap]);
        const rest = this.pictures.filter((x) => x.id !== snap.id);
        const i = at < 0 ? rest.length : Math.min(at, rest.length);
        this.pictures = [...rest.slice(0, i), snap, ...rest.slice(i)];
        this.picturesChanged?.(snap, null);
      },
      redo: drop,
    });
    });
    this.showToast(() => tr("Picture removed"), { label: () => tr("Undo"), run: () => void this.undo() });
  }

  src(path: string): string {
    return this.api.fileSrc(path);
  }

  /** A picture as a small box shows it (a strip, a row): its thumb, else the picture. */
  thumbSrc(p: Picture): string {
    return thumbs.src(p, (path) => this.api.fileSrc(path));
  }
}

export const store = new Store();
// (The wall store works through the notes' store: their history, settings and pictures.)
wall.host = store;
// (And the desk, which every view of a page goes through: its pages are read and saved here.)
desk.door = store;
// (And Rust's "flush-writing" waits for what is held too: page.svelte.ts.)
page.held = () => store.sendHeld();

/** Where "Back to the calendar" returns (store.calendarReturn): the Calendar's layout, its day
 * picked (noon, ms), its scroll and the view it showed; and the view and place the board showed
 * then. */
export interface CalendarReturn {
  layout: CalendarLayout;
  day: number;
  scroll: number;
  calendarView: SpaceView;
  view: SpaceView;
  place: number | null;
}

/** The board chosen from the entry line's @ list for an @word (Capture.svelte). */
export interface BoardPick {
  word: string;
  board: Pick<BoardRef, "id" | "space">;
}

export const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
