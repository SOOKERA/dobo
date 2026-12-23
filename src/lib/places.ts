// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Boards and folders, as the board reads them. A board holds notes; a folder holds boards and
// other folders (never notes), at any depth. Each space also has its main board, which isn't a
// place: a note whose `board_id` is null is on it. The rules are the backend's
// (src-tauri/src/places.rs), kept the same here so the board can say why before asking:
// - a name is trimmed and never empty; two folders in the same folder (or at the same top level)
//   never share one, whatever its letter case. Boards may, with each other and with a folder (each
//   is a note's side); none, at the top level, takes its space's main board's;
// - a place's folder is a folder of its own space, never itself nor one inside it;
// - inside every folder (and at the top level), its boards come first, then its folders, each by
//   their own order.
// A newer Dobo may keep places this one doesn't understand (another kind, a board inside a board):
// they're left as they are, and not shown. This version shows the boards and folders it reaches
// from the top through folders (`shownIds`); a note on any other place shows on its main board.
import { t, type Key } from "./i18n.svelte";
import type { Note, Place, PlaceKind, Space } from "./types";

/** The same name, whatever its letter case ("Acme", "ACME"). */
export const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A space's main board's name, in the language shown ("Work" / « Travail »). */
export const mainBoardName = (space: Space): string => t(space === "work" ? "Work" : "Personal");

/** A space's main board's names in either language: a board or folder at its top level never
 * takes one (two "Work" rows; "@work" would always mean the main board). As places.rs. */
const MAIN_NAMES: Record<Space, readonly string[]> = { work: ["Work", "Travail"], personal: ["Personal", "Perso"] };

/** The names a place of this `kind` can't take where it goes (null: the top level, where the space's
 * main board's names are taken by all): for a folder, those of the folders `around` it there
 * (places.rs `names_there`). */
const namesThere = (space: Space, parent: number | null, kind: PlaceKind, around: readonly Place[]): string[] => [
  ...(kind === "folder" ? around.filter((p) => p.kind === "folder").map((p) => p.name) : []),
  ...(parent == null ? MAIN_NAMES[space] : []),
];

/** The longest name Dobo gives a board or folder (places.rs `NAME_MAX`; the field takes as many). */
export const NAME_MAX = 80;
/** The longest name kept from a file: a longer one is cut at the start (places.rs `tidy`). */
const NAME_KEPT_MAX = 200;
/** The longest name a board shows of its note's title, which stays whole (vault.rs `shown_name`). */
const SHOWN_MAX = 200;
/** A name's length as Rust counts it (characters, not UTF-16 units). */
const chars = (s: string): number => [...s].length;

/** A place's name as shown (its own words: a name is never translated). */
export const placeName = (p: Pick<Place, "name">): string => p.name;

/** What's in a folder (null: the top level of `space`), as shown: its boards, then its folders,
 * each by their order. */
export function childrenOf(places: readonly Place[], space: Space, parent: number | null): Place[] {
  const here = places.filter((p) => p.space === space && (p.parent_id ?? null) === parent).sort((a, b) => a.sort - b.sort || a.id - b.id);
  return [...here.filter((p) => p.kind === "board"), ...here.filter((p) => p.kind === "folder")];
}

export interface TreeNode {
  place: Place;
  /** How deep it is (0: the top level). */
  depth: number;
  children: TreeNode[];
}

/** A space's boards and folders as a tree, each level in display order. (A folder that would be
 * inside itself is shown once.) */
export function treeOf(places: readonly Place[], space: Space): TreeNode[] {
  const seen = new Set<number>();
  const level = (parent: number | null, depth: number): TreeNode[] =>
    childrenOf(places, space, parent)
      .filter((p) => !seen.has(p.id) && (seen.add(p.id), true))
      .map((place) => ({ place, depth, children: place.kind === "folder" ? level(place.id, depth + 1) : [] }));
  return level(null, 0);
}

/** The same, flat, in display order (each folder followed by what it holds). */
export function flatTree(places: readonly Place[], space: Space): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (nodes: TreeNode[]) => nodes.forEach((n) => (out.push(n), walk(n.children)));
  walk(treeOf(places, space));
  return out;
}

/** A place and the folders above it, top first (the breadcrumb after the main board's name; a
 * search result's path). Empty for one that isn't there. */
export function pathOf(places: readonly Place[], id: number | null | undefined): Place[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const out: Place[] = [];
  for (let p = id == null ? undefined : byId.get(id); p && !out.includes(p); p = p.parent_id == null ? undefined : byId.get(p.parent_id)) out.unshift(p);
  return out;
}

/** A place's path, part by part: ["Work", "Clients", "Acme", "Website"] (`main`: start with the
 * main board's name). A name holding " › " stays one part. */
export function pathParts(places: readonly Place[], id: number | null | undefined, space: Space, main = true): string[] {
  return [...(main ? [mainBoardName(space)] : []), ...pathOf(places, id).map(placeName)];
}

/** A place's path in words: "Work › Clients › Acme › Website" (`main`: start with the main
 * board's name). */
export function pathText(places: readonly Place[], id: number | null | undefined, space: Space, main = true): string {
  return pathParts(places, id, space, main).join(" › ");
}

/** Every place inside a folder, at any depth (not the folder itself). */
export function descendants(places: readonly Place[], id: number): Place[] {
  const out: Place[] = [];
  const ids = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of places)
      if (p.parent_id != null && ids.has(p.parent_id) && !ids.has(p.id)) {
        ids.add(p.id);
        out.push(p);
        grew = true;
      }
  }
  return out;
}

/** Is this name taken in that folder (null: the top level of `space`) for a place of this `kind`? A
 * folder's by another folder there (`except`: the one being renamed or moved), anything's by the
 * main board at the top level. */
export function nameTaken(places: readonly Place[], space: Space, parent: number | null, name: string, kind: PlaceKind = "folder", except?: number): boolean {
  const around = places.filter((p) => p.space === space && (p.parent_id ?? null) === parent && p.id !== except);
  return namesThere(space, parent, kind, around).some((n) => sameName(n, name.trim()));
}

/** The name a board shows for its note's title (vault.rs `shown_name`): its first characters, and
 * never the main board's at the top level ("Work (2)"). */
export function shownName(title: string, space: Space, parent: number | null): string {
  const cut = [...title.trim()].slice(0, SHOWN_MAX).join("").trim() || "…";
  return parent == null && MAIN_NAMES[space].some((m) => sameName(m, cut)) ? `${cut} (2)` : cut;
}

/** The title a board's name gives its note: never "Inbox", which would make it its space's Inbox. */
export const titled = (name: string): string => (name === "Inbox" ? "Inbox (2)" : name);

/** `name` itself when none of `taken` has it (whatever the letter case), else the first of
 * "name (2)", "name (3)"… that none has (places.rs `free_name`). */
export function freeName(taken: readonly string[], name: string): string {
  const used = (n: string) => taken.some((x) => sameName(x, n));
  if (!used(name)) return name;
  for (let k = 2; ; k++) if (!used(`${name} (${k})`)) return `${name} (${k})`;
}

/** Why something can't be done to boards and folders (the words the board says), or null. */
export type PlaceProblem = { key: Key; name?: string } | null;

/** The folder `parent` (null: the top level) can take a place of `space` (`moving`: a folder being
 * moved, never into itself nor one inside it). */
function parentProblem(places: readonly Place[], space: Space, parent: number | null, moving?: number): PlaceProblem {
  if (parent == null) return null;
  const p = places.find((x) => x.id === parent);
  if (!p) return { key: "That board or folder isn’t there any more." };
  if (p.kind !== "folder" || p.space !== space) return { key: "Boards and folders go only into a folder of their own space." };
  if (moving != null && (parent === moving || descendants(places, moving).some((d) => d.id === parent))) return { key: "A folder can’t go inside itself." };
  return null;
}

/** Why a new place of this `kind` can't be made there with that name, or null. */
export function createProblem(places: readonly Place[], space: Space, parent: number | null, kind: PlaceKind, name: string): PlaceProblem {
  if (!name.trim()) return { key: "A board or folder needs a name." };
  if (chars(name.trim()) > NAME_MAX) return { key: "A name can have at most 80 characters." };
  return parentProblem(places, space, parent) ?? (nameTaken(places, space, parent, name, kind) ? { key: "There’s already a board or folder called “{name}” here.", name: name.trim() } : null);
}

/** Why a place can't take that name, or null. */
export function renameProblem(places: readonly Place[], id: number, name: string): PlaceProblem {
  const p = places.find((x) => x.id === id);
  if (!p) return { key: "That board or folder isn’t there any more." };
  if (!name.trim()) return { key: "A board or folder needs a name." };
  // (The name it has already: a board may show the beginning of a longer title.)
  if (name.trim() === p.name) return null;
  if (chars(name.trim()) > NAME_MAX) return { key: "A name can have at most 80 characters." };
  return nameTaken(places, p.space, p.parent_id ?? null, name, p.kind, id) ? { key: "There’s already a board or folder called “{name}” here.", name: name.trim() } : null;
}

/** Why a place can't go into that folder (null: the top level), or null. */
export function moveProblem(places: readonly Place[], id: number, parent: number | null): PlaceProblem {
  const p = places.find((x) => x.id === id);
  if (!p) return { key: "That board or folder isn’t there any more." };
  return parentProblem(places, p.space, parent, id) ?? (nameTaken(places, p.space, parent, p.name, p.kind, id) ? { key: "There’s already a board or folder called “{name}” here.", name: p.name } : null);
}

/** The words of a problem, in the language shown. */
export const problemText = (p: NonNullable<PlaceProblem>): string => t(p.key, p.name != null ? { name: p.name } : undefined);

/** After the last of its kind in that folder (null: the top level of `space`). */
export function sortAtEnd(places: readonly Place[], space: Space, parent: number | null, kind: PlaceKind): number {
  const same = places.filter((p) => p.space === space && (p.parent_id ?? null) === parent && p.kind === kind);
  return same.length ? Math.max(...same.map((p) => p.sort)) + 1 : 0;
}

/** A folder deleted (places.rs `delete`): its contents move up one level, into the folder it was
 * in (or the top level). Its boards come after the boards there, its folders take its place
 * among the folders, each in their order; a folder whose name another has there already takes the
 * first free "Name (2)", "Name (3)"… (those already there keep theirs). Every place but the folder, and the
 * places changed, as they were. A board deleted changes no other place. */
export function withoutPlace(places: readonly Place[], id: number): { places: Place[]; moved: Place[] } {
  const gone = places.find((p) => p.id === id);
  if (!gone) return { places: [...places], moved: [] };
  const rest = places.filter((p) => p.id !== id);
  const up = gone.parent_id ?? null;
  if (gone.kind === "board") return withLeftovers(rest, new Map(), [], gone);
  const order = (a: Place, b: Place) => a.sort - b.sort || a.id - b.id;
  const inner = rest.filter((p) => p.space === gone.space && p.parent_id === id).sort(order);
  const around = rest.filter((p) => p.space === gone.space && (p.parent_id ?? null) === up).sort(order);
  const folderNames = namesThere(gone.space, up, "folder", around);
  const renamed = new Map<number, string>();
  for (const c of inner) {
    const n = freeName(c.kind === "folder" ? folderNames : namesThere(gone.space, up, c.kind, []), c.name);
    if (c.kind === "folder") folderNames.push(n);
    renamed.set(c.id, n);
  }
  const of = (list: Place[], kind: PlaceKind) => list.filter((p) => p.kind === kind);
  const folders = of(around, "folder");
  const before = folders.filter((f) => f.sort < gone.sort || (f.sort === gone.sort && f.id < gone.id)).length;
  const lists = [
    [...of(around, "board"), ...of(inner, "board")],
    [...folders.slice(0, before), ...of(inner, "folder"), ...folders.slice(before)],
  ];
  const next = new Map<number, Place>();
  const moved: Place[] = [];
  for (const list of lists)
    list.forEach((p, i) => {
      const name = renamed.get(p.id) ?? p.name;
      if ((p.parent_id ?? null) !== up || p.name !== name || p.sort !== i) {
        next.set(p.id, { ...p, parent_id: up, name, sort: i });
        moved.push(p);
      }
    });
  // (A newer Dobo's places in it go up with the rest, otherwise as they are.)
  for (const p of inner.filter((x) => !known(x.kind))) {
    next.set(p.id, { ...p, parent_id: up, name: renamed.get(p.id) ?? p.name });
    moved.push(p);
  }
  return withLeftovers(rest, next, moved, gone);
}

/** The rest of a delete (places.rs `delete`): anything else the place held (a newer Dobo's place
 * inside a board; one of the other space, in a damaged file) goes up a level too, one of the
 * other space to its own top level, with a free name there. */
function withLeftovers(rest: readonly Place[], next: Map<number, Place>, moved: Place[], gone: Place): { places: Place[]; moved: Place[] } {
  const now = () => rest.map((p) => next.get(p.id) ?? p);
  const left = now()
    .filter((p) => p.parent_id === gone.id)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
  for (const p of left) {
    const to = p.space === gone.space ? (gone.parent_id ?? null) : null;
    const names = namesThere(
      p.space,
      to,
      p.kind,
      now().filter((x) => x.space === p.space && (x.parent_id ?? null) === to && x.id !== p.id),
    );
    next.set(p.id, { ...p, parent_id: to, name: freeName(names, p.name) });
    moved.push(rest.find((x) => x.id === p.id) ?? p);
  }
  return { places: now(), moved };
}

/** A kind this version knows. */
const known = (kind: string): boolean => kind === "board" || kind === "folder";

/** The boards and folders this version shows (and lets you change): those reached from the top
 * through folders. A newer Dobo's places (another kind, or in a place that isn't a folder) and
 * what is inside them aren't; a note on one shows on its main board. */
export function shownIds(places: readonly Place[]): Set<number> {
  const shown = new Set<number>();
  for (const space of ["work", "personal"] as const) for (const n of flatTree(places, space)) shown.add(n.place.id);
  return shown;
}

/** As the backend tidies them at each start (places.rs `tidy`): a place whose folder isn't there,
 * or is of the other space, goes to the top level; of folders inside each other in a loop, the one
 * with the lowest id does, the others staying inside it. A folder moved up whose name another has
 * there already, or a place with the main board's, takes a free one, and a name longer than any Dobo gives is cut. Everything else as it is (the
 * preview's mock; places.cases.json checks both the same). */
export function tidyPlaces(places: readonly Place[]): Place[] {
  const spaceOf = new Map(places.map((p) => [p.id, p.space]));
  const parent = new Map<number, number>();
  const up = new Set<number>();
  for (const p of places)
    if (p.parent_id != null) {
      if (spaceOf.get(p.parent_id) === p.space) parent.set(p.id, p.parent_id);
      else up.add(p.id);
    }
  const done = new Set<number>();
  for (const start of places.map((p) => p.id).sort((a, b) => a - b)) {
    const path: number[] = [];
    for (let at: number | undefined = start; at != null; at = parent.get(at)) {
      if (done.has(at)) break;
      const from = path.indexOf(at);
      if (from >= 0) {
        const cut = Math.min(...path.slice(from));
        parent.delete(cut);
        up.add(cut);
        break;
      }
      path.push(at);
    }
    for (const id of path) done.add(id);
  }
  let out = places.map((p) => (up.has(p.id) ? { ...p, parent_id: null } : p));
  for (const id of [...up].sort((a, b) => a - b)) {
    const p = out.find((x) => x.id === id)!;
    const name = freeName(namesThere(p.space, null, p.kind, out.filter((x) => x.space === p.space && x.parent_id == null && x.id !== id)), p.name);
    if (name !== p.name) out = out.map((x) => (x.id === id ? { ...x, name } : x));
  }
  for (const id of out.filter((p) => chars(p.name) > NAME_KEPT_MAX).map((p) => p.id)) {
    const p = out.find((x) => x.id === id)!;
    const cut = [...p.name].slice(0, NAME_KEPT_MAX).join("").trim() || "…";
    const name = freeName(namesThere(p.space, p.parent_id ?? null, p.kind, out.filter((x) => x.space === p.space && (x.parent_id ?? null) === (p.parent_id ?? null) && x.id !== id)), cut);
    out = out.map((x) => (x.id === id ? { ...x, name } : x));
  }
  return out;
}

/** The board's saved columns without those of boards and folders that are gone ("work@12:3",
 * kept for each place opened: `stepsView`); a view's own (its main board's, "work:3") always
 * stay. Null when nothing goes. */
export function dropGoneSteps<T>(steps: Record<string, T> | null | undefined, places: readonly Place[]): Record<string, T> | null {
  if (!steps || typeof steps !== "object") return null;
  const ids = new Set(places.map((p) => p.id));
  const gone = Object.keys(steps).filter((k) => {
    const m = /^(?:all|work|personal)@(\d+):\d+$/.exec(k);
    return !!m && !ids.has(Number(m[1]));
  });
  if (!gone.length) return null;
  const out = { ...steps };
  for (const k of gone) delete out[k];
  return out;
}

/** The board a note shows on: its own, when that is a board of its space (`boards`: each board's
 * space, by id), else null (its main board, as the backend has it too). */
export function boardOf(n: Pick<Note, "board_id" | "space">, boards: ReadonlyMap<number, Space>): number | null {
  return n.board_id != null && boards.get(n.board_id) === n.space ? n.board_id : null;
}
