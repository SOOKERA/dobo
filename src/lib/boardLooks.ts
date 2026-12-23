// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A look per board. The main look (`look_board`) is every board's, unless a board has its own:
// `look_boards`, an object whose keys are a board's (the tree's own keys, placeNav.ts: `main:work`
// and `main:personal` for the main boards, a board's id as text for the others) and whose values
// are whole looks (Light and Dark styles, as `look_board`). Folders have none: a folder's view
// shows its space's main board's look. All with nothing open shows the main look.
// What isn't understood in it (a damaged look, a newer Dobo's key) is left as it is: changes
// rewrite only their own board's look. The looks of boards that are gone are let go at start
// only (look.rs `prune_board_looks`), so Undo of a delete brings a board back with its look.
import { mainKey, placeKey } from "./placeNav";
import { mainBoardName } from "./places";
import { readBoardOrNull, type BoardLook } from "./looks";
import type { Place, Space } from "./types";

type View = Space | "all";

/** Keys no board's look ever has (never read as one). */
const ODD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A look rewritten: what a newer Dobo keeps in it beside what this version knows stays (the
 * stored one's fields, then this version's). */
export function keepFields(stored: unknown, b: BoardLook): Record<string, unknown> {
  return { ...(isObj(stored) ? stored : {}), ...structuredClone(b) };
}

/** Each board's own look, as read with care (one that can't be read is left out: that board
 * shows the main look). */
export function readBoards(v: unknown): Record<string, BoardLook> {
  // (No prototype: a key such as "__proto__" or "constructor" is only ever a key.)
  const out = Object.create(null) as Record<string, BoardLook>;
  if (typeof v !== "object" || v === null || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 2000)) {
    if (k.length > 40 || ODD_KEYS.has(k)) continue;
    const b = readBoardOrNull(x);
    if (b) out[k] = b;
  }
  return out;
}

/** The board whose look shows in view `view` with `open` open: a board's own key; a folder's
 * view, its space's main board's; a space with nothing open, its main board's; All with nothing
 * open, none (the main look). */
export function lookKeyOf(view: View, open: Pick<Place, "id" | "kind" | "space"> | null): string | null {
  if (open) return open.kind === "board" ? placeKey(open.id) : mainKey(open.space);
  return view === "all" ? null : mainKey(view);
}

/** The look a board shows: its own, else the main look. */
export function lookFor(key: string | null, own: Readonly<Record<string, BoardLook>>, main: BoardLook): BoardLook {
  return (key != null && Object.hasOwn(own, key) ? own[key] : null) ?? main;
}

/** The setting with one board's look set (`b`, keeping what a newer Dobo added in it) or taken
 * away (null), everything else in it (even what this version can't read) as it was. Never
 * changes `raw`. */
export function withBoardLook(raw: unknown, key: string, b: BoardLook | null): Record<string, unknown> {
  const out: Record<string, unknown> = isObj(raw) ? { ...raw } : {};
  if (b) out[key] = keepFields(out[key], b);
  else delete out[key];
  return out;
}

/** A board's name as shown, from its look's key (a main board: its space's; a board that isn't
 * there: null). */
export function boardNameOf(key: string, places: readonly Place[]): string | null {
  if (key === mainKey("work")) return mainBoardName("work");
  if (key === mainKey("personal")) return mainBoardName("personal");
  return places.find((p) => placeKey(p.id) === key && p.kind === "board")?.name ?? null;
}

/** The keys of the boards of these spaces that have their own look (main boards first): the looks
 * made ready ahead, so the first move to one is smooth. */
export function ownLookKeys(own: Readonly<Record<string, BoardLook>>, places: readonly Place[], spaces: readonly Space[]): string[] {
  const mains = spaces.map(mainKey).filter((k) => Object.hasOwn(own, k));
  const boards = places.filter((p) => p.kind === "board" && spaces.includes(p.space) && Object.hasOwn(own, placeKey(p.id))).map((p) => placeKey(p.id));
  return [...mains, ...boards];
}
