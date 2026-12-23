// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Recent: everything opened lately, whatever it is, and what is pinned. Kept by `store.opened` and
// `store.pin` (a thing's marks), from the first page on. Both follow the space showing, as the boards
// do (in All, both spaces'), and leave out what is in the Archive or the Trash, which comes back to
// its place in them once it is put back.
import { untrack } from "svelte";
import { thingLook } from "./links.svelte";
import { page } from "./page.svelte";
import { pathParts } from "./places";
import { placeUi } from "./placeUi.svelte";
import { pageWritten } from "./sides.svelte";
import { store } from "./store.svelte";
import { daysFrom } from "./time";
import { cap, dayMonth, dayMonthYear, t, weekdayLong } from "./i18n.svelte";
import type { Note, Place, Ref, Space, Thing } from "./types";
import type { ThingLook } from "./writing/setup";

/** How many Recent lists: past that, Search is quicker. */
export const RECENT_MAX = 50;

/** A thing in Recent, or pinned. */
export interface ThingRow {
  address: string;
  ref: Ref;
  look: ThingLook;
  /** The board it is, if it is one. */
  place: Place | null;
  note: Note | undefined;
  space: Space;
}
export interface RecentRow extends ThingRow {
  /** What it is, "Book" ("": a plain note, a board). */
  kind: string;
  /** Where it is, part by part. */
  path: string[];
  at: number;
}

class Recent {
  /** It shows, over the board as a page does (components/places/RecentView.svelte, mounted by App:
   * the board waits under it, Esc and every Back close it, a page opened from it comes back to it). */
  open = $state(false);
  /** Opened from the keyboard: the keyboard goes to its first line once it shows, and back to the row
   * that opened it as it closes. */
  keys = false;
  /** The row of the tree that opened it. */
  opener: HTMLElement | null = null;
  /** The thing last opened from it, and how far it was scrolled then: as it was, once back from it. */
  last: string | null = null;
  scroll = 0;
  show(keys = false, opener: HTMLElement | null = null): void {
    if (!this.open) (this.last = null), (this.scroll = 0);
    this.keys = keys;
    this.opener = opener;
    // (A note's page showing gives way to it; a board's own waits under it, as under the Calendar.)
    if (page.open && page.place == null) void page.leave(true);
    this.open = true;
  }
  close(): void {
    this.open = false;
  }
}
export const recent = new Recent();

const inView = (space: Space): boolean => store.view === "all" || store.view === space;

/** A thing as Recent and the pins show it (null: put away, gone, or of the space not showing). */
function rowOf(address: string): ThingRow | null {
  const thing: Thing | undefined = store.thingAt(address);
  const is = thingLook(address);
  if (!thing || !is || is.away) return null;
  const note = thing.note_id == null ? undefined : store.noteById(thing.note_id);
  const place = is.sign === "board" ? (store.places.find((p) => p.id === thing.place_id) ?? null) : null;
  const space = place?.space ?? note?.space;
  if (!space || !inView(space)) return null;
  return { address, ref: place ? { place: place.id } : { note: note!.id }, look: is, place, note, space };
}

/** Where it is: the folders above a board, a note's board, or the Inbox. */
function pathOf(r: ThingRow): string[] {
  if (r.place) return pathParts(store.places, r.place.parent_id, r.space);
  const w = store.whereOf(r.note!);
  return w.at === "inbox" ? [t("Inbox")] : pathParts(store.places, store.boardFor(r.note!), r.space);
}

/** What was opened lately, the last one first. Reactive. */
export function recentRows(max = RECENT_MAX): RecentRow[] {
  const out: RecentRow[] = [];
  for (const m of store.marks.filter((x) => x.opened_at != null).sort((a, b) => b.opened_at! - a.opened_at!)) {
    if (out.length >= max) break;
    const r = rowOf(m.address);
    if (r) out.push({ ...r, kind: (r.note && store.kindOf(r.note)?.name) || "", path: pathOf(r), at: m.opened_at! });
  }
  return out;
}

/** What is pinned, in its order. Reactive. */
export function pinnedRows(): (ThingRow & { pin: number })[] {
  return store.marks
    .filter((m) => m.pin != null)
    .sort((a, b) => a.pin! - b.pin! || (a.address < b.address ? -1 : 1))
    .flatMap((m) => {
      const r = rowOf(m.address);
      return r ? [{ ...r, pin: m.pin! }] : [];
    });
}

export const isPinned = (of: Ref): boolean => {
  const at = store.thingOf(of)?.address;
  return at != null && store.markOf(at)?.pin != null;
};
/** Pinned, the last of them, or not any more. */
export function togglePin(of: Ref): Promise<boolean> {
  return store.pin(of, isPinned(of) ? null : 1 + Math.max(0, ...store.marks.map((m) => m.pin ?? 0)));
}
/** A pin put at place `to` among those showing. */
export async function movePin(address: string, to: number): Promise<void> {
  const rows = pinnedRows();
  const me = rows.find((r) => r.address === address);
  const rest = rows.filter((r) => r !== me);
  if (!me || to < 0 || to > rest.length || rows.indexOf(me) === to) return;
  const before = rest[to - 1]?.pin;
  const after = rest[to]?.pin;
  await store.pin(me.ref, before == null ? after! - 1 : after == null ? before + 1 : (before + after) / 2);
}

/** When it was opened, as a column says it: "Today", "Yesterday", "Sunday", "3 Dec", with its year
 * when that is long ago. */
export function openedWords(at: number, now: Date): string {
  const d = new Date(at);
  const days = daysFrom(d, now);
  if (days >= 0) return t("Today");
  if (days === -1) return t("Yesterday");
  if (days > -7) return cap(weekdayLong(d));
  return days < -183 ? dayMonthYear(d) : dayMonth(d);
}

/** The menu of a thing pinned or in Recent: a board's own, or a note's short one. */
export function thingMenu(r: ThingRow, at: { x: number; y: number }, keys = false): void {
  placeUi.openMenu(at, r.place ? { kind: "place", place: r.place, at: "tree", path: true } : { kind: "note", note: r.note!.id }, keys);
}

// ---- What is opened ----

/** Opened before a first page existed: kept once one does, if it still shows. */
let last: Ref | null = null;
/** Those being kept now, one after the other. */
let keeping: Promise<unknown> = Promise.resolve();
/** How long what opens takes to come in: kept after it, never in its frames. */
const COMES_MS = 450;

/** A board or a page just came on screen (App.svelte tells it): kept for Recent, once a first page
 * exists, once it has come in. */
export function justOpened(of: Ref): void {
  last = of;
  if (!store.begun) return;
  const there = new Promise((r) => setTimeout(r, COMES_MS));
  keeping = keeping.then(() => there).then(() => store.opened(of).catch(() => {}));
}

/** A page that held nothing is left, its last words on their way (`saved`): opened after all if there were any,
 * before what comes next; only looked at, it leaves no trace. */
export function leftEmpty(note: number, saved: Promise<unknown>): void {
  keeping = keeping.then(() => saved.catch(() => {})).then(() => (pageWritten({ id: note }) ? store.opened({ note }).catch(() => {}) : undefined));
}

if (typeof window !== "undefined")
  $effect.root(() => {
    // (The first page ever: what shows then is the first thing in Recent.)
    let was = true;
    $effect(() => {
      const { begun, loaded } = store;
      untrack(() => {
        if (loaded && begun && !was && last) justOpened(last);
        was = begun || !loaded;
      });
    });
    // Gone elsewhere by any way (a board, a space, the Calendar, a note shown where it is, the look
    // back): Recent goes too, never over what was asked for.
    let at = "";
    $effect(() => {
      const now = `${store.view}|${store.openPlace?.id ?? ""}|${store.calendar.open}|${store.glow && !store.glow.stay ? store.glow.at : ""}|${!!store.lookback}`;
      untrack(() => {
        if (now !== at && recent.open) recent.close();
        at = now;
      });
    });
  });
