// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's settings (all optional: an older Dobo leaves them alone, and a damaged one reads
// as its default) and its filters: which boards it shows.
// - calendar_layout_last: the layout used last ("agenda" | "week" | "month"), written only when
//   someone switches; calendar_open_on: "last" (the default; the first time, Agenda) or a layout.
// - calendar_names: "path" (default) | "note" | "none"; calendar_show_done, calendar_show_repeats:
//   true by default; calendar_deadlines_folded: false by default.
// - calendar_filters: the saved filters, [{id, name, boards, folders}]: `boards` are board keys
//   (placeNav.ts `placeKey`, or `mainKey` for a main board and its space's Inbox), `folders` the
//   keys of folders ticked whole (a new board in one is in the filter too). A filter may hold both
//   spaces; each view uses its own.
// - calendar_filter_last: what each view (work, personal, all) shows: a saved filter's id, the
//   boards ticked without saving ({boards, folders}), or nothing (every board).
// Boards and folders that are gone leave the filters at the start (`pruneFilters`), not when a
// board is deleted (its Undo finds it still ticked), the rest of each filter kept. A folder deleted
// is different: its boards move up a level and would silently leave a filter that ticked it whole,
// so the store has the filters tick what it held instead, in the same Undo step (`folderGone`).
// Rewritten, a filter keeps the fields it doesn't know (a newer Dobo's), and so does the setting.
import { childrenOf, descendants, pathOf } from "./places";
import { mainKey, placeKey } from "./placeNav";
import type { CalendarNames } from "./agenda";
import type { Place, Space, SpaceView } from "./types";

export type CalendarLayout = "agenda" | "week" | "month";
export type CalendarOpenOn = "last" | CalendarLayout;

/** Boards and folders ticked (keys). */
export interface Ticked {
  boards: string[];
  folders: string[];
}
export interface CalendarFilter extends Ticked {
  id: string;
  name: string;
}
/** What a view shows: every board (null), a saved filter (its id), or boards ticked unsaved. */
export type Selection = null | string | Ticked;
export type FilterLast = Partial<Record<SpaceView, Selection>>;

type Settings = Readonly<Record<string, unknown>>;

const LAYOUTS: readonly string[] = ["agenda", "week", "month"];
const isLayout = (v: unknown): v is CalendarLayout => typeof v === "string" && LAYOUTS.includes(v);

export const layoutLast = (s: Settings): CalendarLayout | null => (isLayout(s.calendar_layout_last) ? s.calendar_layout_last : null);
export const openOn = (s: Settings): CalendarOpenOn => (isLayout(s.calendar_open_on) ? s.calendar_open_on : "last");
/** The layout the Calendar opens on: the one chosen, else the last one used (Agenda the first time). */
export const openLayout = (s: Settings): CalendarLayout => {
  const o = openOn(s);
  return o === "last" ? (layoutLast(s) ?? "agenda") : o;
};
export const calendarNames = (s: Settings): CalendarNames => (s.calendar_names === "none" || s.calendar_names === "note" ? s.calendar_names : "path");
export const showDone = (s: Settings): boolean => s.calendar_show_done !== false;
export const showRepeats = (s: Settings): boolean => s.calendar_show_repeats !== false;
export const deadlinesFolded = (s: Settings): boolean => s.calendar_deadlines_folded === true;

/** A list of keys as kept (numbers read as their keys; anything else, and twice the same, left out). */
function keys(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const k of v) {
    const s = typeof k === "number" && Number.isFinite(k) ? String(k) : typeof k === "string" ? k : null;
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

function readTicked(v: unknown): Ticked | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  return { boards: keys(o.boards), folders: keys(o.folders) };
}

/** The saved filters (one without an id or a name, or with an id seen before, left out). */
export function calendarFilters(s: Settings): CalendarFilter[] {
  const raw = s.calendar_filters;
  if (!Array.isArray(raw)) return [];
  const out: CalendarFilter[] = [];
  for (const f of raw) {
    const t = readTicked(f);
    if (!t) continue;
    const o = f as Record<string, unknown>;
    const id = typeof o.id === "number" && Number.isFinite(o.id) ? String(o.id) : typeof o.id === "string" ? o.id : "";
    if (!id || typeof o.name !== "string" || out.some((x) => x.id === id)) continue;
    out.push({ ...t, id, name: o.name });
  }
  return out;
}

function readSelection(v: unknown): Selection {
  if (typeof v === "string" && v) return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return readTicked(v);
}

/** What each view showed last. */
export function filterLast(s: Settings): FilterLast {
  const raw = s.calendar_filter_last;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: FilterLast = {};
  for (const v of ["work", "personal", "all"] as const) if (v in o) out[v] = readSelection(o[v]);
  return out;
}

/** What a view shows: every board when nothing was picked, or when its saved filter is gone. */
export function selectionFor(s: Settings, view: SpaceView): Selection {
  const sel = filterLast(s)[view] ?? null;
  if (typeof sel === "string" && !calendarFilters(s).some((f) => f.id === sel)) return null;
  return sel;
}

/** The ticks a selection stands for (null: every board). */
export function tickedOf(sel: Selection, filters: readonly CalendarFilter[]): Ticked | null {
  if (sel == null) return null;
  if (typeof sel === "string") {
    const f = filters.find((x) => x.id === sel);
    return f ? { boards: f.boards, folders: f.folders } : null;
  }
  return sel;
}

/** The boards a selection shows (keys; null: every board): those ticked, and every board inside
 * a folder ticked whole, at any depth, new ones too. */
export function boardsOf(sel: Selection, filters: readonly CalendarFilter[], places: readonly Place[]): Set<string> | null {
  const t = tickedOf(sel, filters);
  if (!t) return null;
  const out = new Set(t.boards);
  for (const f of t.folders) {
    const id = Number(f);
    if (!places.some((p) => p.id === id && p.kind === "folder")) continue;
    for (const p of descendants(places, id)) if (p.kind === "board") out.add(placeKey(p.id));
  }
  return out;
}

// ---- Ticking ----

const placeOf = (places: readonly Place[], key: string): Place | undefined => (/^\d+$/.test(key) ? places.find((p) => p.id === Number(key)) : undefined);
/** What a folder holds (its boards and folders, as the tree shows them). */
const inside = (places: readonly Place[], f: Place): Place[] => childrenOf(places, f.space, f.id).filter((p) => p.kind === "board" || p.kind === "folder");

/** Every board of the spaces as ticks: each main board, each board and folder at the top level
 * (what "Every board" is, once a box is unticked in it). */
export function everyBoard(places: readonly Place[], spaces: readonly Space[], shown?: ReadonlySet<number>): Ticked {
  const boards: string[] = [];
  const folders: string[] = [];
  for (const s of spaces) {
    boards.push(mainKey(s));
    for (const p of childrenOf(places, s, null))
      if (!shown || shown.has(p.id)) {
        if (p.kind === "board") boards.push(placeKey(p.id));
        else if (p.kind === "folder") folders.push(placeKey(p.id));
      }
  }
  return { boards, folders };
}

/** A board or folder is ticked: itself, or a folder above it ticked whole. */
export function isTicked(t: Ticked, key: string, places: readonly Place[]): boolean {
  const p = placeOf(places, key);
  if (p?.kind === "folder" ? t.folders.includes(key) : t.boards.includes(key)) return true;
  return !!p && pathOf(places, p.id).some((a) => a.id !== p.id && t.folders.includes(placeKey(a.id)));
}

/** A board or folder ticked (`on`) or unticked, the rest as it was:
 * - a folder ticked takes all it holds (its own ticks inside go: it holds them now);
 * - unticking one inside a folder ticked whole unticks that folder and ticks what it held but
 *   that one (a folder in it still takes its new boards), down to it.
 * A main board's key is a board's. */
export function tick(t: Ticked, key: string, on: boolean, places: readonly Place[]): Ticked {
  const p = placeOf(places, key);
  const folder = p?.kind === "folder";
  let boards = t.boards.filter((k) => k !== key);
  let folders = t.folders.filter((k) => k !== key);
  if (folder) {
    // (What it holds needs no tick of its own: ticked, the folder holds it; unticked, it goes too.)
    const under = new Set(descendants(places, p.id).map((d) => placeKey(d.id)));
    boards = boards.filter((k) => !under.has(k));
    folders = folders.filter((k) => !under.has(k));
  }
  if (on) {
    if (isTicked({ boards, folders }, key, places)) return { boards, folders };
    return folder ? { boards, folders: [...folders, key] } : { boards: [...boards, key], folders };
  }
  if (!p) return { boards, folders };
  // Unticked inside a folder ticked whole: from the highest one down to it.
  const path = pathOf(places, p.id);
  const top = path.findIndex((a) => a.id !== p.id && folders.includes(placeKey(a.id)));
  if (top < 0) return { boards, folders };
  for (let i = top; i < path.length - 1; i++) {
    const f = path[i];
    folders = folders.filter((k) => k !== placeKey(f.id));
    for (const c of inside(places, f)) {
      if (c.id === path[i + 1].id) continue;
      const k = placeKey(c.id);
      if (c.kind === "board" && !boards.includes(k)) boards.push(k);
      if (c.kind === "folder" && !folders.includes(k)) folders.push(k);
    }
  }
  return { boards, folders };
}

// ---- Rewriting the filters (what is gone at the start, a folder deleted) ----

/** The settings to write after a rewrite (null: unchanged; never written then). Each is the setting
 * as found, only the ticks changed: whatever else it holds stays. */
export interface Rewritten {
  filters: unknown[] | null;
  last: Record<string, unknown> | null;
}

const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k, i) => k === b[i]);
const sameTicks = (a: Ticked, b: Ticked) => sameKeys(a.boards, b.boards) && sameKeys(a.folders, b.folders);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Every filter's and view's ticks through `edit`:
 * - a saved filter keeps its other fields; one left with nothing stays (it says so when picked);
 * - a view's boards ticked unsaved left with nothing show every board again (null);
 * - with `dropGone` (the start's pruning only), a view's saved filter that's gone shows every
 *   board again (it reads so anyway; the other rewrites leave it for the next start).
 * What `calendarFilters` / `filterLast` can't read is left as it is. Null when nothing changes. */
function rewrite(s: Settings, edit: (t: Ticked) => Ticked, dropGone = false): Rewritten | null {
  const raw = Array.isArray(s.calendar_filters) ? s.calendar_filters : [];
  const kept = calendarFilters(s);
  let filtersChanged = false;
  const ids = new Set<string>();
  const filters = raw.map((f) => {
    if (!isObject(f)) return f;
    // (The one `calendarFilters` reads for this id: the first valid one.)
    const id = typeof f.id === "number" && Number.isFinite(f.id) ? String(f.id) : typeof f.id === "string" ? f.id : "";
    const read = kept.find((k) => k.id === id);
    if (!read || ids.has(id) || typeof f.name !== "string") return f;
    ids.add(id);
    const next = edit(read);
    if (sameTicks(next, read)) return f;
    filtersChanged = true;
    return { ...f, boards: next.boards, folders: next.folders };
  });
  const rawLast = isObject(s.calendar_filter_last) ? s.calendar_filter_last : null;
  let lastChanged = false;
  const last: Record<string, unknown> = { ...rawLast };
  for (const [v, sel] of Object.entries(filterLast(s)) as [SpaceView, Selection][]) {
    if (sel == null) continue;
    if (typeof sel === "string") {
      if (!dropGone || kept.some((f) => f.id === sel)) continue;
      last[v] = null;
      lastChanged = true;
      continue;
    }
    const next = edit(sel);
    if (sameTicks(next, sel)) continue;
    lastChanged = true;
    const had = sel.boards.length + sel.folders.length > 0;
    const was = rawLast![v];
    last[v] = had && !next.boards.length && !next.folders.length ? null : { ...(isObject(was) ? was : {}), boards: next.boards, folders: next.folders };
  }
  if (!filtersChanged && !lastChanged) return null;
  return { filters: filtersChanged ? filters : null, last: lastChanged ? last : null };
}

const MAINS: readonly string[] = [mainKey("work"), mainKey("personal")];

/** The ticks without boards and folders that are gone (`places`: every place in the file, also
 * a newer Dobo's); a main board always stays. */
function pruneTicked(t: Ticked, ids: ReadonlySet<string>): Ticked {
  return { boards: t.boards.filter((k) => MAINS.includes(k) || ids.has(k)), folders: t.folders.filter((k) => ids.has(k)) };
}

/** At the start: the filters and what each view showed, without what is gone (a filter left with
 * nothing stays: it says so when picked; boards ticked unsaved left with nothing show every board
 * again); a view's filter that's gone shows every board again. Null when nothing goes. */
export function pruneFilters(s: Settings, places: readonly Place[]): Rewritten | null {
  const ids = new Set(places.map((p) => placeKey(p.id)));
  return rewrite(s, (t) => pruneTicked(t, ids), true);
}

/** A folder deleted (`places`: as they were, it still there): each filter and view that ticked it
 * whole ticks what it held instead, its boards and its folders (which move up a level with the
 * delete), so they show the same boards. Nothing else changes (a view's filter that's gone is the
 * start's pruning to clear). Null when none ticked it. */
export function folderGone(s: Settings, folder: Place, places: readonly Place[]): Rewritten | null {
  if (folder.kind !== "folder") return null;
  const key = placeKey(folder.id);
  const held = inside(places, folder);
  return rewrite(s, (t) => {
    if (!t.folders.includes(key)) return t;
    const boards = [...t.boards];
    const folders = t.folders.filter((k) => k !== key);
    for (const p of held) {
      const k = placeKey(p.id);
      const list = p.kind === "board" ? boards : folders;
      if (!list.includes(k)) list.push(k);
    }
    return { boards, folders };
  });
}

/** The same plain value (fields in any order: the backend reads objects back with their keys
 * sorted). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The ticks `from` had, on `to` (its other fields as they are): a key `from` didn't have goes. */
function ticksOf(to: Record<string, unknown>, from: Record<string, unknown>): Record<string, unknown> {
  const out = { ...to };
  for (const k of ["boards", "folders"]) {
    if (k in from) out[k] = from[k];
    else delete out[k];
  }
  return out;
}

/** The Undo of a rewrite, entry by entry (`was` → `wrote`: the setting before and as written;
 * `now`: as it is now). Each filter the rewrite changed gets its ticks back, only where they're
 * still as written (its name and other fields as they are now); each view the rewrite changed
 * gets its choice back, only where it's still as written. What was changed since keeps that
 * change, the rest goes back. Undefined when nothing goes back (nothing to write). */
export function filtersBack(was: unknown, wrote: unknown, now: unknown): unknown[] | undefined {
  if (!Array.isArray(was) || !Array.isArray(wrote) || !Array.isArray(now)) return undefined;
  let out: unknown[] | undefined;
  wrote.forEach((w, i) => {
    const old: unknown = was[i];
    // (A rewrite maps the filters one to one: an entry it changed is an object both times.)
    if (!isObject(w) || !isObject(old) || sameValue(w, old)) return;
    const list = out ?? now;
    const at = list.findIndex((n) => isObject(n) && sameValue(n.id, w.id) && sameValue(n.boards, w.boards) && sameValue(n.folders, w.folders));
    if (at < 0) return;
    out ??= [...now];
    out[at] = ticksOf(out[at] as Record<string, unknown>, old);
  });
  return out;
}

/** As `filtersBack`, for `calendar_filter_last` (view by view). */
export function lastBack(was: unknown, wrote: unknown, now: unknown): Record<string, unknown> | undefined {
  if (!isObject(wrote) || !isObject(now)) return undefined;
  const old = isObject(was) ? was : {};
  let out: Record<string, unknown> | undefined;
  for (const v of Object.keys(wrote)) {
    const had = v in old;
    if (had && sameValue(wrote[v], old[v])) continue;
    if (!(v in now) || !sameValue(now[v], wrote[v])) continue;
    out ??= { ...now };
    if (had) out[v] = old[v];
    else delete out[v];
  }
  return out;
}

/** A new filter's id (never one in use). */
export function newFilterId(filters: readonly CalendarFilter[], now = Date.now()): string {
  let id = `f${now.toString(36)}`;
  for (let k = 2; filters.some((f) => f.id === id); k++) id = `f${now.toString(36)}-${k}`;
  return id;
}
