// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Making and tidying boards and folders, as the board decides it (pure, so it can be tested):
// where a new one goes, where its name field shows in the tree, where a row dragged in the tree
// lands (boards stay before folders), what the Move to… picker lists, what Delete says before it
// asks, and which board a new note lands on.
import { childrenOf, descendants, flatTree, mainBoardName, moveProblem, nameTaken, pathOf, pathText } from "./places";
import { placeKey, type TreeRow } from "./placeNav";
import { t } from "./i18n.svelte";
import type { Place, PlaceKind, Space } from "./types";
import type { Where } from "./where";

// ---- A new board or folder ----

/** Where "New board" / "New folder" make it: in the folder open; on a board, in that board's
 * folder; else at the top level. */
export function newPlaceParent(open: Pick<Place, "id" | "kind" | "parent_id"> | null): number | null {
  if (!open) return null;
  return open.kind === "folder" ? open.id : (open.parent_id ?? null);
}

/** A sort value between two neighbours' (null: none on that side). */
export function sortBetween(before: number | null | undefined, after: number | null | undefined): number {
  if (before == null && after == null) return 0;
  if (before == null) return after! - 1;
  if (after == null) return before + 1;
  return (before + after) / 2;
}

/** The rows of a folder (null: a space's top level) in the tree: from its first row to past its
 * last (`end`), in `rows`. Null when it isn't shown (folded, or not there). */
function rangeOf(rows: readonly TreeRow[], space: Space, parent: number | null): { start: number; end: number } | null {
  if (parent == null) {
    const main = rows.findIndex((r) => r.kind === "main" && r.space === space);
    if (main < 0) return null;
    let end = main + 1;
    while (end < rows.length && rows[end].space === space && rows[end].kind !== "main") end++;
    return { start: main + 1, end };
  }
  const at = rows.findIndex((r) => r.key === placeKey(parent));
  if (at < 0 || !rows[at].expanded) return null;
  const d = rows[at].depth;
  let end = at + 1;
  while (end < rows.length && rows[end].space === space && rows[end].kind !== "main" && rows[end].depth > d) end++;
  return { start: at + 1, end };
}

/** Where a new one's name field shows in the tree's rows (the index it goes in at): after the
 * boards of its folder (a board), or after all it holds (a folder). -1 when that folder isn't
 * shown open. */
export function draftIndex(rows: readonly TreeRow[], space: Space, parent: number | null, kind: PlaceKind): number {
  const r = rangeOf(rows, space, parent);
  if (!r) return -1;
  if (kind === "board") {
    const parentKey = parent == null ? null : placeKey(parent);
    for (let i = r.start; i < r.end; i++) if (rows[i].parent === parentKey && rows[i].kind === "folder") return i;
  }
  return r.end;
}

/** How deep a new or moved place shows in that folder (0: the top level). */
export function depthIn(rows: readonly TreeRow[], parent: number | null): number {
  if (parent == null) return 0;
  const r = rows.find((x) => x.key === placeKey(parent));
  return r ? r.depth + 1 : 0;
}

// ---- A row dragged in the tree ----

/** Where a dragged board or folder lands: inside a folder (at the end of its kind), or in a
 * folder (null: the top level) at `sort`, the insertion line before row `line` (rows.length: at
 * the end), `depth` deep. Null: nowhere (onto itself, inside itself, another space, where it
 * already is, or a folder that has one of its name: nothing lights, nothing lands). */
export type TreeDrop = { into: number } | { parent: number | null; sort: number; line: number; depth: number } | null;

/** The share of a folder row's height, in its middle, that drops inside it (above and below it:
 * between rows). */
export const INTO = [0.28, 0.72] as const;

export function treeDrop(rows: readonly TreeRow[], places: readonly Place[], dragged: number, over: number, frac: number): TreeDrop {
  const p = places.find((x) => x.id === dragged);
  const r = rows[over];
  if (!p || !r) return null;
  const inside = new Set([p.id, ...descendants(places, p.id).map((d) => d.id)]);
  const takes = (parent: number | null) => parent == null || !inside.has(parent);
  // Onto a folder's middle: inside it (never itself, one inside it, or the folder it's in).
  if (r.kind === "folder" && r.space === p.space && frac >= INTO[0] && frac <= INTO[1]) {
    const f = r.place!.id;
    if (takes(f) && f !== (p.parent_id ?? null)) return moveProblem(places, p.id, f) ? null : { into: f };
    if (inside.has(f)) return null;
  }
  // (On "2 more in Studio": held there, they show, and then it can go between them.)
  if (r.kind === "more") return null;
  // Between rows: before the row under it (its top half), or after it.
  const gap = frac < 0.5 ? over : over + 1;
  const a = rows[gap - 1];
  let b: TreeRow | undefined = rows[gap];
  if (!a || a.space !== p.space) return null;
  if (b && (b.space !== p.space || b.kind === "main" || b.kind === "more")) b = undefined;
  if (!b && a.kind === "more") return null;
  // In the folder of the row it goes before; at the end of a group, in the one of the row above.
  const ref = b ?? a;
  // (Just before or after itself: where it is.)
  if (ref.place?.id === p.id) return null;
  const parent = b ? (b.place!.parent_id ?? null) : a.kind === "main" ? null : (a.place!.parent_id ?? null);
  if (!takes(parent)) return null;
  // (Into another folder that has one of its name: refused, so not offered.)
  if (parent !== (p.parent_id ?? null) && moveProblem(places, p.id, parent)) return null;
  // Its own kind there, itself left out, in their order; where it goes among them.
  const same = childrenOf(places, p.space, parent).filter((x) => x.kind === p.kind && x.id !== p.id);
  let at: number;
  if (ref.kind === "main") at = b ? 0 : same.length;
  else if (ref.place!.kind === p.kind && (ref.place!.parent_id ?? null) === parent) {
    const k = same.findIndex((x) => x.id === ref.place!.id);
    at = b ? k : k + 1;
    if (k < 0) at = same.length;
  } else if (p.kind === "board")
    // A board among folders: the nearest board slot, after the boards there.
    at = same.length;
  else at = 0; // A folder among boards: the first folder slot.
  // Where it is already: nowhere to go.
  if ((p.parent_id ?? null) === parent) {
    const was = childrenOf(places, p.space, parent).filter((x) => x.kind === p.kind).findIndex((x) => x.id === p.id);
    if (was === at) return null;
  }
  const sort = sortBetween(same[at - 1]?.sort, same[at]?.sort);
  let line = at < same.length ? rows.findIndex((x) => x.key === placeKey(same[at].id)) : draftIndex(rows, p.space, parent, p.kind);
  // (Just before those a folder kept short doesn't show: the line goes before the row that says so.)
  if (line < 0 && rows[gap]?.kind === "more") line = gap;
  if (line < 0) return null;
  return { parent, sort, line, depth: depthIn(rows, parent) };
}

/** Alt+↑ / Alt+↓ on a row: its new place among its kind in its folder (one up or down), or null
 * at that end. */
export function nudge(places: readonly Place[], id: number, dir: -1 | 1): { parent: number | null; sort: number } | null {
  const p = places.find((x) => x.id === id);
  if (!p) return null;
  const parent = p.parent_id ?? null;
  const same = childrenOf(places, p.space, parent).filter((x) => x.kind === p.kind);
  const i = same.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= same.length) return null;
  const rest = same.filter((x) => x.id !== id);
  // (In the list without it: just before its neighbour going up, just after it going down.)
  const k = rest.findIndex((x) => x.id === same[j].id);
  const slot = dir < 0 ? k : k + 1;
  return { parent, sort: sortBetween(rest[slot - 1]?.sort, rest[slot]?.sort) };
}

// ---- The Move to… picker ----

export interface PickRow {
  key: string;
  /** "inbox": the Inbox of its space (a note sent there waits); "main": a main board; "board";
   * "folder"; "top": the top level (moving a place); "space": the other space (moving a board). */
  kind: "inbox" | "main" | "board" | "folder" | "top" | "space";
  space: Space;
  /** The board or folder (null: a main board, the top level). */
  id: number | null;
  depth: number;
  name: string;
  /** The folders above it (filtered: shown under its name). */
  path: string;
  /** It can be picked (folders are headings when picking a board). */
  pick: boolean;
  /** Where it is now. */
  current: boolean;
  /** Why it can't be picked, quietly (a folder that has one of its name already). */
  why?: string;
  /** In a tree (`boardTree`): what is under it shows ("open") or not ("shut"); none, nothing is. */
  fold?: "open" | "shut";
}

/** Where a note is, for what it can go to: its space, its board (null: none), and, when it is on no
 * board, which way (`store.whereOf`; left out: the main board): waiting in the Inbox, or at home (a
 * board's own note: `board` is its own). */
export interface NoteAt {
  space: Space;
  board: number | null;
  where?: Where["at"];
}
/** On its space's main board: never waiting in the Inbox, nor at home. */
const onMain = (at: NoteAt): boolean => at.where === undefined || at.where === "main";

/** Plain words to compare ("Équipe" and "equipe" alike). */
export const fold = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** What "Move to board…" offers for a note on `board` of `space` (null: its main board): each
 * space's main board, then its boards with their folders as headings (a folder with no board in
 * it at any depth isn't shown), in the tree's order. Filtered: only the boards whose path has
 * the words, flat, each with its path. */
export function boardChoices(places: readonly Place[], spaces: readonly Space[], shown: ReadonlySet<number>, at: NoteAt, filter = "", o: { inbox?: boolean } = {}): PickRow[] {
  const f = fold(filter);
  const out: PickRow[] = [];
  for (const space of spaces) {
    const inbox: PickRow = { key: `inbox:${space}`, kind: "inbox", space, id: null, depth: 0, name: t("Inbox"), path: f ? mainBoardName(space) : "", pick: true, current: at.space === space && at.where === "inbox" };
    if (o.inbox && (!f || fold(inbox.name).includes(f))) out.push(inbox);
    const main: PickRow = { key: `main:${space}`, kind: "main", space, id: null, depth: 0, name: mainBoardName(space), path: "", pick: true, current: at.space === space && at.board == null && onMain(at) };
    if (!f || fold(main.name).includes(f)) out.push(main);
    const nodes = flatTree(places, space).filter((n) => shown.has(n.place.id));
    const hasBoard = (id: number) => descendants(places, id).some((d) => d.kind === "board" && shown.has(d.id));
    for (const n of nodes) {
      const p = n.place;
      const path = pathOf(places, p.id)
        .slice(0, -1)
        .map((x) => x.name)
        .join(" › ");
      if (p.kind === "folder") {
        if (!f && hasBoard(p.id)) out.push({ key: String(p.id), kind: "folder", space, id: p.id, depth: n.depth, name: p.name, path, pick: false, current: false });
        continue;
      }
      if (f && !fold(pathText(places, p.id, space)).includes(f)) continue;
      out.push({ key: String(p.id), kind: "board", space, id: p.id, depth: f ? 0 : n.depth, name: p.name, path: f ? [mainBoardName(space), ...(path ? [path] : [])].join(" › ") : path, pick: true, current: at.space === space && at.board === p.id && at.where !== "home" });
    }
  }
  return out;
}

/** "Move to board…" as a tree (owner, 2026-12-21: "Work › Folder › board"): both spaces always,
 * each its main board at the top with its folders and boards under it, as in the Boards panel. A
 * space or folder shows what is under it once open (`open`: their keys, `main:work` or a folder's
 * id); a folder with no board in it at any depth isn't shown. `inbox`: once a first page exists, a
 * note can wait in either space's Inbox, first under its space ("Work › Inbox"). Filtered: as
 * `boardChoices`, flat, each board with its path, in both spaces. */
export function boardTree(places: readonly Place[], shown: ReadonlySet<number>, at: NoteAt, open: ReadonlySet<string>, filter = "", o: { inbox?: boolean } = {}): PickRow[] {
  if (fold(filter)) return boardChoices(places, ["work", "personal"], shown, at, filter, o);
  const out: PickRow[] = [];
  for (const space of ["work", "personal"] as const) {
    const nodes = flatTree(places, space).filter((n) => shown.has(n.place.id));
    const hasBoard = (id: number) => descendants(places, id).some((d) => d.kind === "board" && shown.has(d.id));
    const kept = nodes.filter((n) => n.place.kind === "board" || hasBoard(n.place.id));
    const key = `main:${space}`;
    const main: PickRow = { key, kind: "main", space, id: null, depth: 0, name: mainBoardName(space), path: "", pick: true, current: at.space === space && at.board == null && onMain(at) };
    if (kept.length || o.inbox) main.fold = open.has(key) ? "open" : "shut";
    out.push(main);
    if (main.fold !== "open") continue;
    if (o.inbox) out.push({ key: `inbox:${space}`, kind: "inbox", space, id: null, depth: 1, name: t("Inbox"), path: "", pick: true, current: at.space === space && at.where === "inbox" });
    /** Under a folder shut: the depth past which nothing shows. */
    let hide = Infinity;
    for (const n of kept) {
      if (n.depth > hide) continue;
      hide = Infinity;
      const p = n.place;
      const row: PickRow = { key: String(p.id), kind: p.kind === "folder" ? "folder" : "board", space, id: p.id, depth: n.depth + 1, name: p.name, path: "", pick: p.kind === "board", current: p.kind === "board" && at.space === space && at.board === p.id && at.where !== "home" };
      if (p.kind === "folder") {
        row.fold = open.has(row.key) ? "open" : "shut";
        if (row.fold === "shut") hide = n.depth;
      }
      out.push(row);
    }
  }
  return out;
}

/** What a tree opens with: both spaces, and the folders the note's board is in (a card at home, a
 * board's own on no board: none). */
export function treeOpen(places: readonly Place[], at: Pick<NoteAt, "board" | "where">): Set<string> {
  return new Set(["main:work", "main:personal", ...pathOf(places, at.where === "home" ? null : at.board).slice(0, -1).map((p) => String(p.id))]);
}

/** What "Put on a wall…" offers for a note at home on `at` (its space, its board; null: the main
 * board): the walls of its space alone (a wall never takes the other space's notes), as "Move to
 * board…" lists them, never its own board's (it is at home there). The walls it is on already
 * (`on`: their keys, `placeKey` or `mainKey`) are marked where it is. Folders with no wall left to
 * offer in them aren't shown. */
export function wallChoices(places: readonly Place[], shown: ReadonlySet<number>, at: NoteAt, on: ReadonlySet<string>, filter = ""): PickRow[] {
  const rows = boardChoices(places, [at.space], shown, at, filter)
    .filter((r) => !(r.pick && r.current))
    .map((r) => (r.pick ? { ...r, current: on.has(r.key) } : r));
  return rows.filter((r, i) => {
    if (r.pick || r.kind !== "folder") return true;
    for (const x of rows.slice(i + 1)) {
      if (x.depth <= r.depth) return false;
      if (x.pick) return true;
    }
    return false;
  });
}

/** What "Move to…" offers for a board or folder: the top level, then the folders of its space in
 * the tree's order (never itself nor one inside it). Its folder now is marked. Filtered: only the
 * folders whose path has the words, flat, each with its path. `spaces`: a board can go to the other
 * space too, last, with everything in it (once a first page exists). */
export function folderChoices(places: readonly Place[], shown: ReadonlySet<number>, moving: number, filter = "", o: { spaces?: boolean } = {}): PickRow[] {
  const p = places.find((x) => x.id === moving);
  if (!p) return [];
  const f = fold(filter);
  const space = p.space;
  const skip = new Set([p.id, ...descendants(places, p.id).map((d) => d.id)]);
  const here = p.parent_id ?? null;
  const out: PickRow[] = [];
  /** A folder (null: the top level) it can't go into: one of its name is there already. */
  const clash = (parent: number | null) => parent !== here && nameTaken(places, space, parent, p.name, p.kind, p.id);
  const why = t("“{name}” is in it already", { name: p.name });
  const top: PickRow = { key: "top", kind: "top", space, id: null, depth: 0, name: t("Top level"), path: "", pick: !clash(null), current: here == null, ...(clash(null) ? { why } : {}) };
  if (!f || fold(top.name).includes(f)) out.push(top);
  for (const n of flatTree(places, space)) {
    const x = n.place;
    if (x.kind !== "folder" || !shown.has(x.id) || skip.has(x.id)) continue;
    // (A folder inside the one moved isn't offered, nor anything under it.)
    if (pathOf(places, x.id).some((a) => skip.has(a.id))) continue;
    if (f && !fold(pathText(places, x.id, space)).includes(f)) continue;
    const path = pathOf(places, x.id)
      .slice(0, -1)
      .map((a) => a.name)
      .join(" › ");
    out.push({ key: String(x.id), kind: "folder", space, id: x.id, depth: f ? 0 : n.depth + 1, name: x.name, path: f ? [mainBoardName(space), ...(path ? [path] : [])].join(" › ") : path, pick: !clash(x.id), current: here === x.id, ...(clash(x.id) ? { why } : {}) });
  }
  if (o.spaces && p.kind === "board") {
    const to: Space = space === "work" ? "personal" : "work";
    const name = mainBoardName(to);
    if (!f || fold(name).includes(f)) out.push({ key: `space:${to}`, kind: "space", space: to, id: null, depth: 0, name, path: t("The other space, with all its notes"), pick: true, current: false });
  }
  return out;
}

/** The picker's next row to go to with ↑ / ↓ (only those that can be picked; it stops at the
 * ends). -1 when none can be. */
export function nextPick(rows: readonly PickRow[], at: number, dir: -1 | 1): number {
  // (A folder of a tree is a stop too: it opens and shuts from the keys.)
  const ok = rows.map((r, i) => (r.pick || r.fold ? i : -1)).filter((i) => i >= 0);
  if (!ok.length) return -1;
  if (at < 0) return dir > 0 ? ok[0] : ok[ok.length - 1];
  const next = dir > 0 ? ok.find((i) => i > at) : [...ok].reverse().find((i) => i < at);
  return next ?? at;
}

/** Where the picker starts: the first row that can be picked and isn't where it is now (else
 * the first that can be picked). */
export function firstPick(rows: readonly PickRow[]): number {
  const i = rows.findIndex((r) => r.pick && !r.current);
  return i >= 0 ? i : rows.findIndex((r) => r.pick);
}

// ---- Deleting ----

/** What a board's wall holds besides notes: what goes with the board when it is deleted. */
export interface WallThings {
  pictures: number;
  words: number;
  zones: number;
  threads: number;
}

/** A board's wall things in words, only the kinds it has: "7 pictures, 2 words" (empty: none).
 * Each number is held to its noun (U+00A0): a line never breaks between them (W1c fix round,
 * audit L4: « 4 / fils ? » at 380 px). */
export function wallThingsText(w: WallThings | null | undefined): string {
  if (!w) return "";
  const parts = [w.pictures ? t("{n} pictures", { n: w.pictures }) : "", w.words ? t("{n} words", { n: w.words }) : "", w.zones ? t("{n} zones", { n: w.zones }) : "", w.threads ? t("{n} threads", { n: w.threads }) : ""];
  return parts
    .filter(Boolean)
    .map((p) => p.replace(/^(\d+) /, "$1\u00a0"))
    .join(", ");
}

/** What Delete asks before it deletes a board or folder, in plain words; null when it holds
 * nothing (it's deleted without asking). `notes`: the notes on a board (archived ones not
 * counted: they go to the main board too, quietly). `wall`: what a board's wall holds besides
 * notes, which goes with it ("and its wall: 7 pictures, 2 words"): a board with only those asks
 * too. */
export function deleteAsk(places: readonly Place[], p: Place, notes: number, wall: WallThings | null = null): string | null {
  if (p.kind === "board") {
    const things = wallThingsText(wall);
    if (!notes && !things) return null;
    const ask = things ? t("Delete the board “{name}” and its wall: {things}?", { name: p.name, things }) : t("Delete the board “{name}”?", { name: p.name });
    return notes ? `${ask} ${t("Its {n} notes go to {board}.", { n: notes, board: mainBoardName(p.space) })}` : ask;
  }
  const inner = places.filter((x) => x.parent_id === p.id && (x.kind === "board" || x.kind === "folder"));
  const b = inner.filter((x) => x.kind === "board").length;
  const f = inner.length - b;
  if (!inner.length) return null;
  const up = p.parent_id == null ? null : places.find((x) => x.id === p.parent_id);
  const ask = t("Delete the folder “{name}”?", { name: p.name });
  if (inner.length === 1) {
    const one = b ? (up ? t("Its board moves up to {place}.", { place: up.name }) : t("Its board moves up to the top level.")) : up ? t("Its folder moves up to {place}.", { place: up.name }) : t("Its folder moves up to the top level.");
    return `${ask} ${one}`;
  }
  const parts = [...(b ? [t("{n} boards", { n: b })] : []), ...(f ? [t("{n} folders", { n: f })] : [])];
  const what = parts.length === 2 ? t("{a} and {b}", { a: parts[0], b: parts[1] }) : parts[0];
  return `${ask} ${up ? t("Its {what} move up to {place}.", { what, place: up.name }) : t("Its {what} move up to the top level.", { what })}`;
}

// ---- New notes ----

/** Where a new note lands: on the board open (its space, in All too); in a folder, on that
 * space's main board, said (`elsewhere`: it isn't in sight); else on the main board of `space`. */
export function noteLanding(open: Pick<Place, "id" | "kind" | "space"> | null, space: Space, begun = false): { space: Space; board: number | null; elsewhere: boolean; inbox?: true } {
  if (open?.kind === "board") return { space: open.space, board: open.id, elsewhere: false };
  if (open?.kind === "folder") return { space: open.space, board: null, elsewhere: true, ...(begun ? { inbox: true as const } : {}) };
  return { space, board: null, elsewhere: false };
}

// ---- A note carried onto a board ----

/** A place a carried note can be dropped on: "board:12", "main:work", or "main:*" (the main
 * board of the note's own space: the path's first part in All). */
export function dropBoard(key: string | null | undefined, noteSpace: Space, boardSpaces: ReadonlyMap<number, Space>): { space: Space; board: number | null } | null {
  if (!key) return null;
  if (key === "main:*") return { space: noteSpace, board: null };
  const m = /^main:(work|personal)$/.exec(key);
  if (m) return { space: m[1] as Space, board: null };
  const b = /^board:(\d+)$/.exec(key);
  if (!b) return null;
  const id = Number(b[1]);
  const space = boardSpaces.get(id);
  return space ? { space, board: id } : null;
}

/** Can a note on `from` (its space, its board, and whether it waits in the Inbox or is at home) be
 * dropped there? Not where it is already: one waiting, or at home, is on no board, so it goes to any. */
export const dropsThere = (to: { space: Space; board: number | null } | null, from: NoteAt): boolean =>
  !!to && (to.space !== from.space || to.board !== from.board || (from.where !== undefined && from.where !== "main" && from.where !== "board"));
