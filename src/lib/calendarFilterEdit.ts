// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's filter menu (components/calendar/FilterMenu), as plain functions: what it lists,
// and each change it makes to the settings calendarSettings.ts reads (`calendar_filters`,
// `calendar_filter_last`), each one Undo step in the store (`editCalendarFilters`).
// - What shows, in the view showing: every board (the default), a saved filter (by its name), or
//   boards ticked without saving ("Boards picked"). Picking one is remembered for that view.
// - Its boards, as the tree has them (each space's main board first, its Inbox with it), each with
//   how many lines with a time it has; a board with none is left out (said under the list),
//   ticked or not: it changes nothing that shows, so ticking never makes it come or go. A folder
//   is ticked whole (it takes the new boards put in it), not at all, or in part (some of what it
//   holds).
// - Ticking a box with every board showing starts boards picked from every board; with a saved
//   filter, it changes that filter at once ("Changes to it are kept"); boards picked that end up
//   showing every board of the view again show every board.
// - "Save as a new filter…" names what shows (every board: each one ticked); the view then shows
//   it (not offered while every board shows: Every board is that already). Rename and Delete in
//   a filter's ⋯. A filter's name is its own: two can't share one.
// - Every change is written as it was found, only what it changes (a newer Dobo's fields kept),
//   and its Undo puts back only what it changed and is still as it left it, entry by entry: a
//   filter's field, a view's choice (`filtersAgain`, `viewsAgain`).
// - Empty states (`emptyCase`): nothing with a time in the space at all, or nothing on the boards
//   a filter shows (`noBoardsHere`: it holds none of this view's).
import { boardsOf, calendarFilters, everyBoard, isTicked, sameValue, selectionFor, tick, tickedOf, type CalendarFilter, type Selection, type Ticked } from "./calendarSettings";
import { mainKey, placeKey, treeRows } from "./placeNav";
import { descendants, mainBoardName, NAME_MAX, sameName, shownIds } from "./places";
import type { Key } from "./i18n.svelte";
import type { Place, Space, SpaceView } from "./types";

type Settings = Readonly<Record<string, unknown>>;

/** What a change writes (a setting left out is left as it is). */
export interface FilterChange {
  filters?: unknown[];
  last?: Record<string, unknown>;
}

/** The spaces a view shows. */
export const viewSpaces = (view: SpaceView): Space[] => (view === "all" ? ["work", "personal"] : [view]);

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** An entry's id as calendarSettings.ts reads it. */
const idOf = (f: unknown): string => (!isObject(f) ? "" : typeof f.id === "number" && Number.isFinite(f.id) ? String(f.id) : typeof f.id === "string" ? f.id : "");
const rawFilters = (s: Settings): unknown[] => (Array.isArray(s.calendar_filters) ? s.calendar_filters : []);
const rawLast = (s: Settings): Record<string, unknown> => (isObject(s.calendar_filter_last) ? s.calendar_filter_last : {});
/** Where the filter `id` is in the setting as kept: the first entry calendarSettings.ts reads. */
const rawIndex = (s: Settings, id: string): number => rawFilters(s).findIndex((f) => isObject(f) && typeof f.name === "string" && idOf(f) === id);

// ---- What the menu shows ----

/** The boards ticked in a view as the boxes show them: every board's, when every board shows. */
export function ticksShown(s: Settings, view: SpaceView, places: readonly Place[]): Ticked {
  return tickedOf(selectionFor(s, view), calendarFilters(s)) ?? everyBoard(places, viewSpaces(view));
}

/** The boards of a view (keys): each main board (with its Inbox) and every board shown in it. */
export function viewBoards(places: readonly Place[], view: SpaceView): Set<string> {
  const spaces = viewSpaces(view);
  const shown = shownIds(places);
  const out = new Set(spaces.map(mainKey));
  for (const p of places) if (p.kind === "board" && spaces.includes(p.space) && shown.has(p.id)) out.add(placeKey(p.id));
  return out;
}

/** How many boards of the view a selection shows. */
export function boardsShown(sel: Selection, filters: readonly CalendarFilter[], places: readonly Place[], view: SpaceView): number {
  const all = viewBoards(places, view);
  const b = boardsOf(sel, filters, places);
  if (!b) return all.size;
  let n = 0;
  for (const k of b) if (all.has(k)) n++;
  return n;
}

/** A filter holds boards of the other space (in Work or Personal, only this space's show). */
export function holdsOtherSpace(f: Ticked, places: readonly Place[], view: SpaceView): boolean {
  if (view === "all") return false;
  const other: Space = view === "work" ? "personal" : "work";
  if (f.boards.includes(mainKey(other))) return true;
  return [...f.boards, ...f.folders].some((k) => places.find((p) => placeKey(p.id) === k)?.space === other);
}

export interface CheckRow {
  key: string;
  kind: "main" | "board" | "folder";
  space: Space;
  name: string;
  /** 0 for a main board and the top level. */
  depth: number;
  /** Lines with a time (a folder: none said). */
  count: number;
  state: "on" | "off" | "some";
}

/** The boxes of the menu's list, in the tree's order (`ticks`: as they show; `counts`: lines with
 * a time by board, agenda.ts `timedCounts`), and how many boards with no line with a time are left
 * out, ticked or not (Calendar fix F6, words M1: one ticked by itself used to stay, so the first
 * box unticked, which ticks every board one by one, brought them all into the list); a folder
 * with no board left in it goes. */
export function checkRows(places: readonly Place[], view: SpaceView, ticks: Ticked, counts: ReadonlyMap<string, number>): { rows: CheckRow[]; hidden: number } {
  const rows = treeRows(places, viewSpaces(view), new Set(), shownIds(places));
  const kept = new Set<string>();
  let hidden = 0;
  for (const r of rows) {
    if (r.kind === "folder") continue;
    if (r.kind === "main" || (counts.get(r.key) ?? 0) > 0) kept.add(r.key);
    else hidden++;
  }
  const out: CheckRow[] = [];
  for (const r of rows) {
    const inside = r.kind === "folder" && r.place ? descendants(places, r.place.id) : [];
    if (r.kind === "folder" && !inside.some((d) => kept.has(placeKey(d.id)))) continue;
    if (r.kind !== "folder" && !kept.has(r.key)) continue;
    const on = isTicked(ticks, r.key, places);
    const some = !on && inside.some((d) => d.kind === "board" && kept.has(placeKey(d.id)) && isTicked(ticks, placeKey(d.id), places));
    out.push({
      key: r.key,
      kind: r.kind,
      space: r.space,
      name: r.kind === "main" ? mainBoardName(r.space) : (r.place?.name ?? ""),
      depth: r.depth,
      count: r.kind === "folder" ? 0 : (counts.get(r.key) ?? 0),
      state: on ? "on" : some ? "some" : "off",
    });
  }
  return { rows: out, hidden };
}

// ---- Changes ----

/** The view shows `sel` (null: every board; a filter's id; boards picked). Null: it already does. */
export function pickChange(s: Settings, view: SpaceView, sel: Selection): FilterChange | null {
  if (sameValue(selectionFor(s, view), sel)) return null;
  return { last: { ...rawLast(s), [view]: sel } };
}

/** A box ticked (`on`) or unticked: in the saved filter showing, else in the boards picked (from
 * every board when every board shows). Boards picked that tick every board again: every board. */
export function tickChange(s: Settings, view: SpaceView, key: string, on: boolean, places: readonly Place[]): FilterChange | null {
  const sel = selectionFor(s, view);
  const was = ticksShown(s, view, places);
  const next = tick(was, key, on, places);
  if (sameValue(next.boards, was.boards) && sameValue(next.folders, was.folders)) return null;
  if (typeof sel === "string") {
    const at = rawIndex(s, sel);
    if (at < 0) return null;
    const filters = [...rawFilters(s)];
    filters[at] = { ...(filters[at] as Record<string, unknown>), boards: next.boards, folders: next.folders };
    return { filters };
  }
  const shows = boardsOf(next, [], places)!;
  const every = [...viewBoards(places, view)].every((k) => shows.has(k));
  return pickChange(s, view, every ? null : next);
}

/** A new filter named `name` (trimmed) holding what the view shows now; the view then shows it. */
export function saveChange(s: Settings, view: SpaceView, name: string, id: string, places: readonly Place[]): FilterChange {
  const t = ticksShown(s, view, places);
  const filters = [...rawFilters(s), { id, name: name.trim(), boards: [...t.boards], folders: [...t.folders] }];
  return { filters, last: { ...rawLast(s), [view]: id } };
}

/** A filter renamed (trimmed). Null: not there, or the same name. */
export function renameChange(s: Settings, id: string, name: string): FilterChange | null {
  const at = rawIndex(s, id);
  if (at < 0 || (rawFilters(s)[at] as Record<string, unknown>).name === name.trim()) return null;
  const filters = [...rawFilters(s)];
  filters[at] = { ...(filters[at] as Record<string, unknown>), name: name.trim() };
  return { filters };
}

/** A filter deleted. A view that showed it shows every board (calendarSettings.ts `selectionFor`:
 * its id is left for the next start to clear, so Undo shows it there again). */
export function deleteChange(s: Settings, id: string): FilterChange | null {
  const at = rawIndex(s, id);
  if (at < 0) return null;
  return { filters: rawFilters(s).filter((_, i) => i !== at) };
}

/** Why a filter can't take that name (null: it can; nothing typed is no name, nothing saved). A
 * name taken says the filter's own, as it is written ("Acme launch", typed "acme LAUNCH"). */
export function filterNameProblem(filters: readonly CalendarFilter[], name: string, except?: string): { key: Key; name?: string } | null {
  const n = name.trim();
  if (!n) return null;
  if ([...n].length > NAME_MAX) return { key: "A name can have at most 80 characters." };
  const taken = filters.find((f) => f.id !== except && sameName(f.name.trim(), n));
  if (taken) return { key: "There’s already a filter called “{name}”.", name: taken.name.trim() };
  return null;
}

// ---- Undo, entry by entry ----

/** `calendar_filters` taken from `from` to `to` where it is still as `from` left it (`now`): each
 * field a filter changed goes back only while it still holds what `from` had; a filter added goes
 * (whatever it holds now), one deleted comes back at its place unless one with its id is there.
 * (Undo: `filtersAgain(wrote, was, now)`; Redo: `filtersAgain(was, wrote, now)`.) Undefined when
 * nothing is to be written. */
export function filtersAgain(from: unknown, to: unknown, now: unknown): unknown[] | undefined {
  const a = Array.isArray(from) ? from : [];
  const b = Array.isArray(to) ? to : [];
  let out = Array.isArray(now) ? [...now] : [];
  let changed = false;
  const find = (list: readonly unknown[], id: string) => (id ? list.findIndex((f) => idOf(f) === id) : -1);
  const ids = new Set([...a, ...b].map(idOf).filter(Boolean));
  for (const id of ids) {
    const f = a[find(a, id)];
    const t = b[find(b, id)];
    if (sameValue(f, t)) continue;
    const at = find(out, id);
    if (t === undefined) {
      if (at < 0) continue;
      out = out.filter((_, i) => i !== at);
      changed = true;
    } else if (f === undefined) {
      if (at >= 0) continue;
      out.splice(Math.min(find(b, id), out.length), 0, t);
      changed = true;
    } else {
      // (One changed that isn't there any more: nothing to put back on it.)
      if (at < 0) continue;
      const n = out[at];
      if (!isObject(n) || !isObject(f) || !isObject(t)) continue;
      const next: Record<string, unknown> = { ...n };
      for (const k of new Set([...Object.keys(f), ...Object.keys(t)])) {
        if (sameValue(f[k], t[k]) || !sameValue(n[k], f[k])) continue;
        if (k in t) next[k] = t[k];
        else delete next[k];
        changed = true;
      }
      out[at] = next;
    }
  }
  return changed ? out : undefined;
}

/** `calendar_filter_last` the same way, view by view. */
export function viewsAgain(from: unknown, to: unknown, now: unknown): Record<string, unknown> | undefined {
  const a = isObject(from) ? from : {};
  const b = isObject(to) ? to : {};
  const out: Record<string, unknown> = { ...(isObject(now) ? now : {}) };
  let changed = false;
  for (const v of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (sameValue(a[v], b[v]) && v in a === v in b) continue;
    if (v in a !== v in out || (v in a && !sameValue(out[v], a[v]))) continue;
    if (v in b) out[v] = b[v];
    else delete out[v];
    changed = true;
  }
  return changed ? out : undefined;
}

// ---- Empty states ----

/** What the Calendar says when it has nothing to show: "none", nothing with a time in the space
 * at all (whatever is picked); "filter", nothing on the boards picked (`name`: the saved filter's,
 * null for boards picked). Null: something shows somewhere. (`counts`: agenda.ts `timedCounts`.) */
export type EmptyCase = { kind: "none" } | { kind: "filter"; name: string | null } | null;
export function emptyCase(counts: ReadonlyMap<string, number>, boards: ReadonlySet<string> | null, sel: Selection, filters: readonly CalendarFilter[]): EmptyCase {
  let all = 0;
  let mine = 0;
  for (const [k, n] of counts) {
    all += n;
    if (!boards || boards.has(k)) mine += n;
  }
  if (!all) return { kind: "none" };
  if (mine) return null;
  return { kind: "filter", name: typeof sel === "string" ? (filters.find((f) => f.id === sel)?.name ?? null) : null };
}

/** What shows holds none of the view's boards (a saved filter of the other space's boards, or
 * every box unticked): the empty state says so rather than "Nothing … yet". */
export function noBoardsHere(sel: Selection, filters: readonly CalendarFilter[], places: readonly Place[], view: SpaceView): boolean {
  return sel != null && boardsShown(sel, filters, places, view) === 0;
}
