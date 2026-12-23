// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings' pages and where you are in them (pure, for tests). Eight pages in contents order, plus
// "All keys and gestures" under Keyboard. Two layouts by the sheet's width: A, the contents first
// (a list, then a page slid over it, ‹ Back to the list), below 860 px; B, the pages on the side
// (a column of the pages, the page beside it), from 860 px. Crossing keeps your place. Where you
// are is lib/nav.ts' `Pages`: A on its list is "contents"; A on a page has "contents" above it;
// B has no list (the column is always there), so a page in B is a top level and Back closes.
import { pagesAt, upTo, type Pages } from "./nav";
import type { Key } from "./i18n.svelte";

/** The eight pages, in contents order. */
export type PageKey = "general" | "window" | "days" | "calwall" | "keyboard" | "notes" | "help" | "updates";
/** A page Settings can show: one of the eight, or All keys and gestures. */
export type PagePlace = PageKey | "keys";
/** Where you can be: A's list, a page, or All keys and gestures. */
export type Place = "contents" | PagePlace;
export type Layout = "A" | "B";
/** A part of a page (`<Part key>`, its `data-part`): what `at` and a found label go to. The same
 * name may be on two pages (All keys' "calendar" group, Calendar and Wall's "calendar" part): a
 * part is always looked for inside its page. */
export type PartKey =
  // General
  | "appearance"
  | "size"
  | "start"
  // Window
  | "mode"
  | "screen"
  // Days and reminders
  | "day"
  | "work"
  | "reminders"
  | "tidy"
  // Calendar and Wall
  | "calendar"
  | "wall"
  // Keyboard
  | "shortcuts"
  // Your notes
  | "backups"
  | "archive"
  | "files"
  | "computer"
  // Help
  | "help"
  // Updates and about
  | "updates"
  | "about"
  // All keys and gestures (its groups, settingsKeys.ts)
  | "everywhere"
  | "board"
  | "tree"
  | "writing"
  | "gestures";

export interface PageInfo {
  key: PageKey;
  name: Key;
  /** Icon.svelte's name. */
  icon: string;
}

/** The pages, in contents order. */
export const PAGES: readonly PageInfo[] = [
  { key: "general", name: "General", icon: "settings" },
  { key: "window", name: "Window", icon: "window" },
  { key: "days", name: "Days and reminders", icon: "bell" },
  { key: "calwall", name: "Calendar and Wall", icon: "calendar" },
  { key: "keyboard", name: "Keyboard", icon: "keyboard" },
  { key: "notes", name: "Your notes", icon: "archive" },
  { key: "help", name: "Help", icon: "help" },
  { key: "updates", name: "Updates and about", icon: "refresh" },
];
export const PAGE_KEYS: readonly PageKey[] = PAGES.map((p) => p.key);
/** Every page Settings makes (the eight, then All keys and gestures). */
export const PAGE_PLACES: readonly PagePlace[] = [...PAGE_KEYS, "keys"];
/** B's column: a hairline before this page (the everyday ones above, yours below). */
export const COLUMN_BREAK: PageKey = "notes";

/** A → B at this sheet width and up; B → A below SWITCH_BACK (B's true minimum). */
export const SWITCH_AT = 860;
export const SWITCH_BACK = 850;

export const isPage = (p: string): p is PageKey => (PAGE_KEYS as readonly string[]).includes(p);
export const isPagePlace = (p: string): p is PagePlace => p === "keys" || isPage(p);

/** A place's name, for the path and the page's own heading. */
export function nameOf(p: Place): Key {
  if (p === "contents") return "Settings";
  if (p === "keys") return "All keys and gestures";
  return PAGES.find((x) => x.key === p)!.name;
}
export const iconOf = (p: PagePlace): string => (p === "keys" ? "keyboard" : PAGES.find((x) => x.key === p)!.icon);

/** The layout for a sheet this wide, given the one it has (null: none yet). */
export function layoutFor(width: number, was: Layout | null): Layout {
  if (was === "B") return width < SWITCH_BACK ? "A" : "B";
  return width >= SWITCH_AT ? "B" : "A";
}

/** Where `at` goes: today's section names (App's callers: "Archive", "Help", "Keyboard",
 * "Updates"…), or a new place ("keyboard", "keys", "notes:archive"). */
export interface At {
  place: Place;
  part?: PartKey;
  /** All keys and gestures: the page Back goes to. */
  from?: PageKey;
}
const OLD: Record<string, At> = {
  Appearance: { place: "general", part: "appearance" },
  Notes: { place: "general", part: "size" },
  Start: { place: "general", part: "start" },
  Window: { place: "window", part: "mode" },
  Screen: { place: "window", part: "screen" },
  "My day": { place: "days", part: "day" },
  "Work hours": { place: "days", part: "work" },
  Reminders: { place: "days", part: "reminders" },
  Calendar: { place: "calwall", part: "calendar" },
  "The Wall": { place: "calwall", part: "wall" },
  Keyboard: { place: "keys", from: "keyboard" },
  Backups: { place: "notes", part: "backups" },
  Archive: { place: "notes", part: "archive" },
  Help: { place: "help" },
  Updates: { place: "updates", part: "updates" },
  About: { place: "updates", part: "about" },
};
/** Places named by name elsewhere (the help, a notice): not old sections. */
const NAMED: Record<string, At> = { "Pictures and files": { place: "notes", part: "files" } };
export function resolveAt(key: string): At {
  const old = OLD[key] ?? NAMED[key];
  if (old) return old;
  const [place, part] = key.split(":");
  if (place === "keys") return { place: "keys", from: "keyboard", ...(part ? { part: part as PartKey } : {}) };
  if (place === "contents" || isPage(place)) return part ? { place, part: part as PartKey } : { place };
  return { place: "contents" };
}

/** The same place in the other layout: A's list → B's General; a page stays that page (with the
 * list above it in A); All keys stays All keys. Forward's pages keep what makes sense. */
export function toLayout(n: Pages<Place>, layout: Layout): Pages<Place> {
  if (layout === "B") {
    const strip = (ps: Place[]) => ps.filter((p) => p !== "contents");
    if (n.here === "contents") return pagesAt<Place>("general");
    return { trail: strip(n.trail), here: n.here, ahead: strip(n.ahead) };
  }
  if (n.here === "contents" || n.trail[0] === "contents") return n;
  return { trail: ["contents", ...n.trail], here: n.here, ahead: n.ahead };
}

/** Going to a place (a row, the column, a crumb, a found label, `at`, the tour). A place above
 * this one is gone back up to (Forward can come down again); anything else is a new path: A's
 * list above a page, All keys under the page it came from. */
export function navTo(n: Pages<Place>, place: Place, layout: Layout, from: PageKey = "keyboard"): Pages<Place> {
  if (layout === "B" && place === "contents") place = "general";
  if (place === n.here && (place !== "keys" || n.trail[n.trail.length - 1] === from)) return n;
  const up = n.trail.indexOf(place);
  if (up >= 0) return upTo(n, up)!;
  const base: Place[] = layout === "A" ? ["contents"] : [];
  if (place === "contents") return pagesAt<Place>("contents");
  if (place === "keys") return { trail: [...base, from], here: "keys", ahead: [] };
  return { trail: base, here: place, ahead: [] };
}

/** The page under All keys (its Back), else the page itself; null on A's list. */
export function pageOf(n: Pages<Place>): PageKey | null {
  if (n.here === "keys") {
    const p = n.trail[n.trail.length - 1];
    return p && isPage(p) ? p : "keyboard";
  }
  return n.here === "contents" ? null : n.here;
}

/** The path in the header: each level's name and where a click on it goes (null: here). While
 * searching, just "Settings". B's "Settings" opens General (B has no list). */
export function crumbsOf(n: Pages<Place>, layout: Layout, searching = false): { name: Key; to: Place | null }[] {
  const home: Place = layout === "A" ? "contents" : "general";
  if (searching || n.here === "contents") return [{ name: "Settings", to: null }];
  const out: { name: Key; to: Place | null }[] = [{ name: "Settings", to: home }];
  if (n.here === "keys") {
    const from = pageOf(n)!;
    out.push({ name: nameOf(from), to: from });
  }
  out.push({ name: nameOf(n.here), to: null });
  return out;
}

// ---- Moves between places (Settings.svelte plays them; lib/motion.ts draws them) ----

/** How deep a place is: A's list, a page, All keys and gestures (under its page). */
const depth = (p: Place) => (p === "contents" ? 0 : p === "keys" ? 2 : 1);
/** The move from one place to another: A's push (a deeper place slides in over the one it came
 * from; Back slides it out again), used in B too for a page ↔ All keys; B's drift between two
 * pages of the column (`dir` 1 going down it). Nothing for the same place. */
export type Move = { kind: "none" } | { kind: "push"; back: boolean } | { kind: "drift"; dir: 1 | -1 };
export function moveOf(from: Place, to: Place, layout: Layout): Move {
  if (from === to) return { kind: "none" };
  const a = depth(from);
  const b = depth(to);
  if (a !== b) return { kind: "push", back: b < a };
  if (layout === "B" && isPage(from) && isPage(to)) return { kind: "drift", dir: PAGE_KEYS.indexOf(to) > PAGE_KEYS.indexOf(from) ? 1 : -1 };
  // (A, one page to another: `at` or the tour while a page is open. A new path: it comes in.)
  return { kind: "push", back: false };
}

/** B's column: rows 36 px tall, 2 px apart; the hairline before Your notes takes 8 + 1 + 8 px
 * and one more gap of 2. */
export const ROW = 36;
export const ROW_GAP = 2;
export const BREAK_ROOM = 8 + 1 + 8 + ROW_GAP;
/** Where the column's chip sits for its i-th row: worked out, never measured, so it glides with
 * no layout read. */
export const chipY = (i: number): number => i * (ROW + ROW_GAP) + (i >= PAGE_KEYS.indexOf(COLUMN_BREAK) ? BREAK_ROOM : 0);

/** The order pages are made in the background once Settings is open: A, the list's order; B,
 * nearest to the page open first (the one below before the one above); All keys and gestures
 * last. The place open now is already made. */
export function premakeOrder(layout: Layout, here: Place): PagePlace[] {
  const at = isPage(here) ? PAGE_KEYS.indexOf(here) : here === "keys" ? PAGE_KEYS.indexOf("keyboard") : 0;
  const pages = layout === "A" ? [...PAGE_KEYS] : [...PAGE_KEYS].sort((x, y) => {
    const dx = PAGE_KEYS.indexOf(x) - at;
    const dy = PAGE_KEYS.indexOf(y) - at;
    return Math.abs(dx) - Math.abs(dy) || dy - dx;
  });
  return [...pages, "keys" as const].filter((p) => p !== here);
}
