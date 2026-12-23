// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tour of writing, the way it starts by itself: once, after the page's opening glide and 400
// ms of quiet, the first time any page opens that can be written in. It waits for the next page
// while the quick tour or the Wall's tour shows, a view is over the page (Settings, Search, Tidy,
// the Archive, What's new, Report a problem, a picture viewer, the templates), Style's panel, the
// evening's Look back or a reminder's "Later…" choices show, a reminder rings in the Now card, the
// app is hidden or peeking, a hand is at work (a press, a key, the wheel: `quiet`), the page is
// too short for a station (`MIN_PAGE_H`), it opens to read only (the Archive, the Trash, a newer
// Dobo's), or it was opened by Search (to show a block) or for the tour itself. Seen once
// (`writing_tour_seen`), it never starts by itself again. It's replayed from the "?" menu while a
// page shows and from Settings › Help (`askWritingTour`).
//
// Its two settings are kept as the Wall tour's are (wallTourSettings.ts): the time it was first
// seen or offered, nothing saved until then, read as "set or not". Backups keep them with the
// other "shown once" settings. `writing_tour_offered` is for a quiet toast to people who wrote
// pages before the tour came: there are none (pages and their tour come together), so nothing sets
// it yet; once set, the tour never starts by itself, as the Wall's.
//
// The page view (PageTour.svelte) calls `maybeStartWritingTour` once its page has slid in.
//
// The other tours the same player draws (pageTours.ts) start and wait the same way, each by its own
// setting: details (`kinds_tour_seen`) on a page the first time it is something, the page beside
// (`beside_tour_seen`) on a board the first time its page shows at its edge (`maybeStartPageTour`);
// a card's page beside its board (`card_tour_seen`) the first time one is out there; each is asked for from the "?" of its place and Settings › Help (`askKindsTour`, `askBesideTour`).
// One tour at a time: each waits while another shows.
// Nothing here runs at import.
import { PAGE_TOUR_RUNS, besideTour, cardTour, kindsTour, writingTour, type PageTourRun } from "./writingTour.svelte";
import { page, type PageFrom, type Reading } from "./page.svelte";
import { store } from "./store.svelte";
import { look } from "./look.svelte";
import { tour } from "./tour.svelte";
import { wallTour } from "./wallTour.svelte";
import { quiet } from "./wallTourStart";
import { besideUi } from "./beside.svelte";
import { fitsBeside } from "./beside";
import { pageHolds } from "./sides.svelte";

/** The tour was seen once (closed, however): it never starts by itself again. */
export const WRITING_TOUR_SEEN = "writing_tour_seen";
/** It was offered once (a quiet toast; none yet, see above): never again, nor by itself. */
export const WRITING_TOUR_OFFERED = "writing_tour_offered";

export type WritingTourKey = typeof WRITING_TOUR_SEEN | typeof WRITING_TOUR_OFFERED;

type Settings = Readonly<Record<string, unknown>>;

/** The tour was seen (in these settings). */
export function writingTourSeen(s: Settings): boolean {
  return !!s[WRITING_TOUR_SEEN];
}
/** It was offered once. */
export function writingTourOffered(s: Settings): boolean {
  return !!s[WRITING_TOUR_OFFERED];
}

/** How the tour was asked for: by itself at a first page, or by hand ("?" menu, Settings › Help). */
export type WritingTourHow = "first" | "menu" | "settings";

/** Whether the tour may start now, as far as its settings go: asked for, always; by itself, only
 * if it was never seen nor offered. (The page's own waits: `writingTourStep`.) */
export function shouldStartWritingTour(s: Settings, how: WritingTourHow): boolean {
  if (how !== "first") return true;
  return !writingTourSeen(s) && !writingTourOffered(s);
}

/** The quiet after the page's glide before the tour starts (ms). */
export const QUIET_MS = 400;

/** What the app is doing: each one true makes the tour wait for the next page. */
export interface WritingTourWaits {
  /** The quick tour or the Wall's own tour shows. */
  tours: boolean;
  /** A view is over the page (Settings, Search, Tidy, the Archive, What's new, a viewer…), Style's
   * panel, the evening's Look back or a reminder's "Later…" choices. */
  over: boolean;
  /** A reminder rings in the Now card: one ask at a time. */
  ringing: boolean;
  /** The app is hidden or peeking. */
  hidden: boolean;
  /** The page is too short for a station. */
  short: boolean;
}

/** An opening the tour may start at: not one made by Search (to show a block the person asked
 * for) nor for the tour itself (it is asked then). */
export const plainOpening = (from: PageFrom): boolean => from !== "search" && from !== "tour";

/** What a page's opening does about the tour: `start` (by itself, now), `wait` (not now: a later
 * page perhaps), `never` (seen, or offered once). */
export type WritingTourStep = "start" | "wait" | "never";

export function writingTourStep(p: { from: PageFrom; reading: Reading; seen: boolean; offered: boolean; open: boolean }, w: Partial<WritingTourWaits>): WritingTourStep {
  if (p.seen || p.offered) return "never";
  if (p.open || p.reading || !plainOpening(p.from)) return "wait";
  if (w.tours || w.over || w.ringing || w.hidden || w.short) return "wait";
  return "start";
}

/** Something over the page (or the board) or taking the window, or another tour showing, as `run`
 * reads it everywhere (its start, and while it shows: it closes then). */
export function pageTourCovered(run: PageTourRun = writingTour): boolean {
  return store.over || look.panelOpen || store.lookbackOpen || store.laterFor != null || store.peek || tour.open || wallTour.open || PAGE_TOUR_RUNS.some((r) => r !== run && r.open);
}
/** The tour of writing's. */
export const writingTourCovered = (): boolean => pageTourCovered(writingTour);

/** What the app is doing now. */
function waitsNow(short: boolean, run: PageTourRun = writingTour): WritingTourWaits {
  return {
    tours: tour.open || wallTour.open || PAGE_TOUR_RUNS.some((r) => r !== run && r.open),
    over: pageTourCovered(run),
    ringing: store.ringing.length > 0,
    hidden: document.hidden || store.peek,
    short,
  };
}

/** What the page view knows once its page has slid in. */
export interface WritingTourCtx {
  note: number;
  from: PageFrom;
  reading: Reading;
  /** Still this page, showing, read at the moment. */
  current(): boolean;
  /** The page is too short for a station now. */
  short(): boolean;
}

/** This opening's step, as things are now. */
function stepNow(ctx: WritingTourCtx): WritingTourStep {
  const s = store.settings;
  return writingTourStep({ from: ctx.from, reading: ctx.reading, seen: writingTourSeen(s), offered: writingTourOffered(s), open: writingTour.open }, waitsNow(ctx.short()));
}

/** How the tour notes it was seen (once: a later close keeps the first time). */
function noteSeen() {
  if (store.settings[WRITING_TOUR_SEEN]) return;
  return store.setSetting(WRITING_TOUR_SEEN, Date.now());
}

/** An opening's quiet still under way (a newer opening, or the page going, calls it off). */
let pending: (() => void) | null = null;

/** Once a page has slid in: the tour starts by itself if this is its moment (after `QUIET_MS` of
 * quiet: a press, a key or the wheel meanwhile leaves it for a later page). Never throws. */
export function maybeStartWritingTour(ctx: WritingTourCtx): void {
  try {
    cancelWritingTourStart();
    if (stepNow(ctx) !== "start") return;
    pending = quiet(QUIET_MS, (calm) => {
      pending = null;
      try {
        if (!calm || !ctx.current() || stepNow(ctx) !== "start") return;
        writingTour.marking(noteSeen);
        writingTour.start("first", ctx.note);
      } catch {
        // (Never in the way of the page.)
      }
    });
  } catch {
    // (Never in the way of the page.)
  }
}
/** A quiet under way called off (the page going, another opening). */
export function cancelWritingTourStart(): void {
  pending?.();
  pending = null;
}

// ---- The other tours of the same player: details, the page beside ----

/** Seen once (closed however, once shown): it never starts by itself again. */
export const pageTourSeen = (run: PageTourRun, s: Settings = store.settings): boolean => !!s[run.def.seen];

/** Where another tour of the player may start, as its place knows it. */
export interface PageTourCtx {
  /** The note whose page (or the board whose page beside) it is taken on. */
  on: number;
  from?: PageFrom;
  reading?: Reading;
  /** Still the same place, showing, read at the moment. */
  current(): boolean;
  /** Too small a room for a station now. */
  short(): boolean;
  /** Something of its own place it waits for (a card open over a detail, the page beside on its way). */
  busy?(): boolean;
}
const pendingOf = new Map<PageTourRun, () => void>();

/** This place's step for `run`, as things are now. */
function stepOf(run: PageTourRun, ctx: PageTourCtx): WritingTourStep {
  return writingTourStep({ from: ctx.from ?? "menu", reading: ctx.reading ?? false, seen: pageTourSeen(run), offered: false, open: run.open }, { ...waitsNow(ctx.short(), run), ...(ctx.busy?.() ? { over: true } : {}) });
}
/** How `run` notes it was seen (once: a later close keeps the first time). */
const seenNoter = (run: PageTourRun) => () => (pageTourSeen(run) ? undefined : store.setSetting(run.def.seen, Date.now()));

/** The place `run` is about has just come (or changed, as a page told what it is): it starts by itself
 * if this is its moment, after `QUIET_MS` of quiet (a press, a key or the wheel meanwhile leaves it for
 * a later moment: `then(false)`). Never throws. */
export function maybeStartPageTour(run: PageTourRun, ctx: PageTourCtx, then?: (started: boolean) => void): void {
  try {
    cancelPageTourStart(run);
    if (stepOf(run, ctx) !== "start") return then?.(false);
    pendingOf.set(
      run,
      quiet(QUIET_MS, (calm) => {
        pendingOf.delete(run);
        try {
          if (!calm || !ctx.current() || stepOf(run, ctx) !== "start") return then?.(false);
          run.marking(seenNoter(run));
          run.start("first", ctx.on);
          then?.(true);
        } catch {
          // (Never in the way of the place.)
        }
      }),
    );
  } catch {
    // (Never in the way of the place.)
  }
}
/** `run`'s quiet under way called off. */
export function cancelPageTourStart(run: PageTourRun): void {
  pendingOf.get(run)?.();
  pendingOf.delete(run);
}

/** The note of a page that is something ("Book") the tour of details is taken on when none shows:
 * the page showing if it is, else the one of them written in last (a note's before a board's). Null:
 * nothing is anything yet. */
export function kindsNote(): number | null {
  const on = shownNote();
  if (on != null && store.kindOf({ id: on })) return on;
  // (A note's own page before a board's: that one opens on its board's Page side.)
  const all = [...store.pages].filter((p) => p.kind != null && writable(p.note)).sort((a, b) => +!!store.boardOfNote({ id: a.note }) - +!!store.boardOfNote({ id: b.note }) || b.rev - a.rev);
  return all[0]?.note ?? null;
}
/** The tour of details has a page to be taken on. */
export const kindsTourCanStart = (): boolean => kindsNote() != null;

/** Starts the tour of details by hand: on the page showing, when it is something; else on `kindsNote`'s
 * page, opened for it. As the tour of writing's ask (`askWritingTour`). */
export function askKindsTour(how: "menu" | "settings"): void {
  if (kindsTour.open) return;
  cancelPageTourStart(kindsTour);
  kindsTour.marking(seenNoter(kindsTour));
  const n = kindsNote();
  if (n == null) return;
  kindsTour.ask(how, n);
  if (shownNote() !== n) void page.openPage(n, "tour");
}

/** The note whose page shows, whole or beside its board, and can be written in (null: none). */
function shownNote(): number | null {
  if (page.open) return page.reading ? null : page.noteId;
  return page.aside != null && writable(page.aside) ? page.aside : null;
}

/** The note a card's page beside its board can be shown with: the first of the board showing that opens as a
 * page. (Null: none, or no board in columns showing them.) */
const cardForTour = (): number | null => store.boardNotes.find((n) => writable(n.id) && !store.boardOfNote(n))?.id ?? null;

/** The board the tour of the page beside is taken on: the one open, when its page is there beside it,
 * else the first board whose page holds something. Null: none, or no room for it (docked, a narrow
 * window: there it turns to the Page side instead, and has no edge). */
export function besideBoard(): number | null {
  if (!fitsBeside(besideUi.room)) return null;
  const open = store.openPlace;
  if (open && open.kind === "board" && besideUi.shows(open.id)) return open.id;
  return store.places.find((p) => p.kind === "board" && pageHolds(p.id))?.id ?? null;
}
/** Why the tour of the page beside can't be taken now (null: it can). */
export function besideTourCant(): "room" | "none" | null {
  if (!store.places.some((p) => p.kind === "board" && pageHolds(p.id))) return cardForTour() == null ? "none" : besideUi.roomy ? null : "room";
  return besideBoard() == null ? "room" : null;
}

/** Starts the tour of the page beside by hand: on the board open when its page shows at its edge, else on
 * `besideBoard`'s, opened for it (a page shown whole goes first). It starts once the page has come to the
 * board's edge and nothing covers it (PageTourBeside.svelte takes the ask). */
export function askBesideTour(how: "menu" | "settings"): void {
  if (besideTour.open || cardTour.open) return;
  // (A card's page is what is out: its own stations. No board has a page: a card's then, brought out for it.)
  const card = !page.open && page.aside != null ? page.aside : besideBoard() == null && besideTourCant() == null ? cardForTour() : null;
  if (card != null) {
    cancelPageTourStart(cardTour);
    cardTour.marking(seenNoter(cardTour));
    cardTour.ask(how, card);
    if (page.open) void page.leave();
    if (page.aside !== card) besideUi.openCard(card, "tour");
    return;
  }
  cancelPageTourStart(besideTour);
  besideTour.marking(seenNoter(besideTour));
  const b = besideBoard();
  if (b == null) return;
  besideTour.ask(how, b);
  if (page.open) void page.leave();
  if (store.openPlace?.id !== b) store.goPlace(b);
}

// ---- Asked for ----

/** A note whose page can be written in: on the board (not the Inbox), not archived, not in the
 * Trash. */
function writable(n: number): boolean {
  const note = store.notes.find((x) => x.id === n);
  return !!note && !note.archived && !store.inTrash(n) && !store.inboxIds.has(n);
}

/** The note whose page the tour is taken on when no page that can be written in shows: the last
 * page opened this session, else the page written in most (its highest revision), else the first note of the
 * board showing. Null: there is none (no note at all). */
export function tourNote(): number | null {
  if (page.noteId != null && writable(page.noteId)) return page.noteId;
  const written = [...store.pages].filter((p) => p.holds > 0 && writable(p.note)).sort((a, b) => b.rev - a.rev);
  if (written.length) return written[0].note;
  const shown = store.notes.find((n) => writable(n.id) && (store.view === "all" || n.space === store.view));
  return shown?.id ?? store.notes.find((n) => writable(n.id))?.id ?? null;
}

/** Whether the tour of writing has a page to be taken on: one showing that can be written in, or
 * `tourNote`'s. (Settings › Help asks first, so it never closes for a tour that can't start.) */
export function writingTourCanStart(): boolean {
  return shownNote() != null || tourNote() != null;
}

/** Starts the tour of writing by hand: on the page showing, or, with none (or one only to read),
 * on `tourNote`'s page, opened for it. It starts once that page has slid in and nothing covers it
 * (a view the caller closes first: Settings › Help's row closes Settings, then calls this), within
 * a few seconds. The "?" menu while a page shows; Settings › Help ("Tour of writing"). */
export function askWritingTour(how: "menu" | "settings"): void {
  if (writingTour.open) return;
  cancelWritingTourStart();
  writingTour.marking(noteSeen);
  const on = shownNote();
  if (on != null) {
    writingTour.ask(how, on);
    return;
  }
  const n = tourNote();
  if (n == null) return;
  writingTour.ask(how, n);
  void page.openPage(n, "tour");
}
