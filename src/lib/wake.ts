// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The wake (the Wall W3b): a "Then" thread does a little work. When every task of the card it
// comes from is done, the card it points to wakes up ("Up next": a tab on the card, one line in
// Next, and, for a thread that says "Remind me when it's next", an entry in the Now card). It
// never locks anything.
//
// All of it is worked out from what is there now, never stored: a tick from anywhere (the board,
// the Wall, the Now card, a notification's Done, the quick dump window) wakes the next card, and
// its Undo puts it back to sleep, with nothing hooked on any of them. Only the reminders dismissed
// are kept (the `wall_seen` setting, as `${link_id}@${wokenAt}`): a tick again later wakes it at
// a new time, so its reminder shows again.
//
// What counts:
// - a card's tasks are its own top-level tasks that don't repeat: its steps belong to their task,
//   ideas are never to do, and a repeating task comes back, so a card of repeats alone never wakes
//   its next;
// - the card a thread comes from is done when it has at least one such task and all are done; it
//   woke its next at the latest time one of them was ticked;
// - the card a thread points to is woken while it still has one such task open;
// - only a live thread drawn as "Then" (both ends notes: a stored "then" between other things is
//   just a line, wallThreads `kindShown`), on a board that is there, whose two rows are live on
//   it, between notes of its space that aren't an Inbox or the tour's;
// - the card it comes from may be archived: archiving is how a finished card is put away, and the
//   work its next card holds still lies ahead, so that card stays woken (done at its latest tick,
//   the same key; its thread stays hidden on the Wall, as W3a hides it). The card it points to is
//   never woken archived (W3b fix round, audit M3: a call the owner can overrule). A card in the
//   Trash (deleted, archived too) wakes nothing: it is `away`, as an Inbox is.
import { kindShown } from "./wallThreads";
import { wallKeyOf } from "./wallView";
import type { Item, Note, Place, Space, SpaceView, WallItem, WallLink } from "./types";

/** What the wake is worked out from (the wall store hands it the store's). */
export interface WakeWorld {
  /** Every wall's live threads. */
  links: readonly WallLink[];
  /** Every wall's live rows, by id. */
  rows: ReadonlyMap<string, WallItem>;
  notes: ReadonlyMap<number, Note>;
  /** A note's top-level lines (steps are under their task). */
  lines: (noteId: number) => readonly Item[] | undefined;
  /** A wall's space (null: a board that isn't there). */
  spaceOf: (board: string) => Space | null;
  /** Never on a wall: an Inbox, the tour's sample notes, a note in the Trash (which, unlike an
   * archived one, never wakes its next card either). */
  away: (noteId: number) => boolean;
}

/** One thread waking its next card. */
export interface Wake {
  link: WallLink;
  /** The note it comes from (all done), and the one it woke. */
  from: number;
  to: number;
  /** When it woke: the latest time a task of `from` was ticked. */
  at: number;
  /** Its reminder's key (`wall_seen`). */
  key: string;
}

/** A note woken, by every thread that wakes it. */
export interface Woken {
  note: number;
  /** When it last woke (the latest of its threads'). */
  at: number;
  /** Its threads, the latest first. */
  by: readonly Wake[];
}

/** A task that counts for the wake: a top-level task that doesn't repeat. */
const counts = (it: Item): boolean => it.kind === "task" && it.parent_id == null && it.repeat == null;

/** When a card's tasks were all done (the latest tick), or null: it has none, or one is open. */
export function doneAt(lines: readonly Item[] | undefined): number | null {
  let at: number | null = null;
  for (const it of lines ?? []) {
    if (!counts(it)) continue;
    if (it.done_at == null) return null;
    at = Math.max(at ?? it.done_at, it.done_at);
  }
  return at;
}

/** A card's first open task, as the card lists them (none: it can't be woken). */
export function firstOpen(lines: readonly Item[] | undefined): Item | undefined {
  return (lines ?? []).find((it) => counts(it) && it.done_at == null);
}

/** A reminder's key: the thread and the time its card woke. */
export const wakeKey = (link: Pick<WallLink, "id">, at: number): string => `${link.id}@${at}`;

/** The notes a thread joins as "Then", from → to, when it counts for the wake; else null. */
export function thenEnds(l: WallLink, w: WakeWorld): { from: Note; to: Note } | null {
  if (l.deleted_at != null || l.from_item === l.to_item) return null;
  const space = w.spaceOf(l.board);
  if (!space) return null;
  const a = w.rows.get(l.from_item);
  const b = w.rows.get(l.to_item);
  if (!a || !b || a.board !== l.board || b.board !== l.board || a.deleted_at != null || b.deleted_at != null) return null;
  if (kindShown(l, a.kind === "note" && b.kind === "note") !== "then") return null;
  // (An archived card still wakes its next; an archived one is never woken.)
  const shown = (r: WallItem, archived: boolean): Note | null => {
    const n = r.note_id == null ? undefined : w.notes.get(r.note_id);
    return n && (archived || !n.archived) && !w.away(n.id) && n.space === space ? n : null;
  };
  const from = shown(a, true);
  const to = shown(b, false);
  return from && to && from.id !== to.id ? { from, to } : null;
}

/** Every note woken now, by note id. */
export function wake(w: WakeWorld): Map<number, Woken> {
  // (Each note's lines looked at once, however many threads it has.)
  const done = new Map<number, number | null>();
  const open = new Map<number, boolean>();
  const by = new Map<number, Wake[]>();
  for (const l of w.links) {
    const ends = thenEnds(l, w);
    if (!ends) continue;
    const { from, to } = ends;
    if (!done.has(from.id)) done.set(from.id, doneAt(w.lines(from.id)));
    const at = done.get(from.id);
    if (at == null) continue;
    if (!open.has(to.id)) open.set(to.id, !!firstOpen(w.lines(to.id)));
    if (!open.get(to.id)) continue;
    const list = by.get(to.id) ?? [];
    list.push({ link: l, from: from.id, to: to.id, at, key: wakeKey(l, at) });
    by.set(to.id, list);
  }
  const out = new Map<number, Woken>();
  for (const [note, list] of by) {
    list.sort((a, b) => b.at - a.at || (a.link.id < b.link.id ? -1 : a.link.id > b.link.id ? 1 : 0));
    out.set(note, { note, at: list[0].at, by: list });
  }
  return out;
}

/** The same wake (the same notes, woken at the same times by the same threads as they are): the
 * map kept, so nothing that reads it wakes for a tick that changed nothing here. */
export function sameWake(a: ReadonlyMap<number, Woken>, b: ReadonlyMap<number, Woken>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [id, x] of a) {
    const y = b.get(id);
    if (!y || y.at !== x.at || y.by.length !== x.by.length) return false;
    if (!x.by.every((v, i) => v.link === y.by[i].link && v.at === y.by[i].at && v.from === y.by[i].from)) return false;
  }
  return true;
}

/** The note Next shows as "Up next": the most recently woken of the view's space (both spaces in
 * All), as the timed tasks follow it. Ties: the lower id. */
export function upNext(woken: ReadonlyMap<number, Woken>, notes: ReadonlyMap<number, Note>, view: SpaceView): Woken | null {
  let best: Woken | null = null;
  for (const x of woken.values()) {
    const n = notes.get(x.note);
    if (!n || (view !== "all" && n.space !== view)) continue;
    if (!best || x.at > best.at || (x.at === best.at && x.note < best.note)) best = x;
  }
  return best;
}

/** The Now card's Up next entries: each thread that says "Remind me when it's next" whose card is
 * woken, unless its reminder was dismissed (`seen`), the earliest first. */
export function reminders(woken: ReadonlyMap<number, Woken>, seen: ReadonlySet<string>): Wake[] {
  const out: Wake[] = [];
  for (const x of woken.values()) for (const v of x.by) if (v.link.remind && !seen.has(v.key)) out.push(v);
  return out.sort((a, b) => a.at - b.at || (a.link.id < b.link.id ? -1 : a.link.id > b.link.id ? 1 : 0));
}

/** The thread a reminder's key names (`${link_id}@${wokenAt}`). */
export const keyThread = (key: string): string => key.slice(0, Math.max(0, key.lastIndexOf("@")));

/** Whether a dismissed reminder's time can come back with no tick: one of the card's tasks (as
 * the wake counts them) was ticked at that very time, so the card is done at it again as soon as
 * the later ones go (taken back by Undo, deleted, moved, made an idea). */
export function seenReachable(key: string, w: Pick<WakeWorld, "links" | "rows" | "lines">): boolean {
  const at = key.lastIndexOf("@");
  const time = Number(key.slice(at + 1));
  const l = at > 0 ? w.links.find((x) => x.id === key.slice(0, at)) : undefined;
  const r = l ? w.rows.get(l.from_item) : undefined;
  if (!r || r.note_id == null || !Number.isFinite(time)) return false;
  return (w.lines(r.note_id) ?? []).some((it) => counts(it) && it.done_at === time);
}

/** The dismissed keys kept at the start or after a restore: each whose time can come back with
 * no tick (`reachable`), and the last of each thread (the one dismissed last), in the order they
 * came. While Dobo runs every key dismissed is kept, so no chain of Undos brings back a reminder
 * put away; at the start no Undo is left, and a time no task holds any more can't come back: the
 * setting never holds more than a thread's card has tasks, plus one (W3b extra round, audit L1). */
export function seenTidy(keys: readonly string[], reachable: (key: string) => boolean): string[] {
  const last = new Map<string, string>();
  for (const k of keys) last.set(keyThread(k), k);
  return [...new Set(keys)].filter((k) => last.get(keyThread(k)) === k || reachable(k));
}

/** Whether a dismissed reminder's key is still worth keeping, at the start or after a restore
 * (no Undo then can bring back what it names): its thread is live and neither end is a note
 * deleted since. Never by the card's time now: a card not done just now (a task added to it) may
 * be done at that very time again without a tick (that task deleted, moved, made an idea), and its
 * reminder dismissed must stay put away (W3b fix round, audit M4). An end taken off its wall can't
 * be looked at: kept. */
export function seenKept(key: string, w: Pick<WakeWorld, "links" | "rows" | "notes">): boolean {
  const at = key.lastIndexOf("@");
  if (at <= 0) return false;
  const id = key.slice(0, at);
  const time = Number(key.slice(at + 1));
  const l = w.links.find((x) => x.id === id && x.deleted_at == null);
  if (!l || !Number.isFinite(time)) return false;
  for (const rowId of [l.from_item, l.to_item]) {
    const r = w.rows.get(rowId);
    if (r && r.kind === "note" && r.note_id != null && !w.notes.has(r.note_id)) return false;
  }
  return true;
}

/** A note's "Then" threads out on one wall, as its foot in the columns shows them ("→ Delivery
 * +2"): the notes they point to, the first drawn first. */
export interface ThreadsOut {
  /** The first one's thread and note. */
  link: WallLink;
  to: Note;
  /** How many more. */
  more: number;
}

/** Each note's "Then" threads out on a wall (`board`), by note id: only those the wake counts. */
export function threadsOut(board: string, links: readonly WallLink[], w: WakeWorld): Map<number, ThreadsOut> {
  const all = new Map<number, { link: WallLink; to: Note }[]>();
  for (const l of links) {
    if (l.board !== board) continue;
    const ends = thenEnds(l, w);
    if (!ends) continue;
    const list = all.get(ends.from.id) ?? [];
    list.push({ link: l, to: ends.to });
    all.set(ends.from.id, list);
  }
  const out = new Map<number, ThreadsOut>();
  for (const [id, list] of all) {
    list.sort((a, b) => a.link.created_at - b.link.created_at || (a.link.id < b.link.id ? -1 : 1));
    out.set(id, { link: list[0].link, to: list[0].to, more: list.length - 1 });
  }
  return out;
}

/** The Wall a note's foot in the columns goes to: the board showing's (each space's main board
 * has one), never in All (it mixes two spaces, and has no Wall) nor on a Wall itself (its threads
 * are drawn there). Null: no foot. */
export function footWall(onWall: boolean, view: SpaceView, open: Pick<Place, "id" | "kind"> | null): string | null {
  return onWall ? null : wallKeyOf(view, open);
}
