// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The sheet beside the board, its measures (12-build): a board's page tucked at the right edge, 20 px
// of it showing; pointed at, out to 104; out, 532 wide at first, 380 at least, the board keeping one
// column. How far it has come out is `x`, the px of it that show: everything else follows from it.

/** What shows of it tucked, and pointed at. */
export const TUCK = 20;
export const PEEK = 104;
/** Its width: at first, and at least. */
export const FIRST = 532;
export const LEAST = 380;
/** A card's page at least: small notes keep two columns beside it in the panel at Wide. */
export const CARD_LEAST = 370;
/** What the board keeps beside it: one column, the notes' margins, their scroll bar. */
export const KEEP = 256 + 24 + 24 + 10;
/** Tucked, how much lower than out it starts (level with the Inbox, or the notes under the bar), and how far
 * above the window's foot it ends (over the note sizes at the corner). */
export const DROP = 50;
export const FOOT = 72;
/** Pointed at: after a short wait (passing by does nothing), this fast (ms). */
export const PEEK_WAIT = 120;
export const PEEK_MS = 180;

/** What it leaves the board by itself: its bar whole (8-narrow). Only the hand takes more. */
export const ROOMY = 400;

/** The most it can take of a board `stage` wide, and whether it can be out there at all. */
export const mostBeside = (stage: number): number => stage - KEEP;
export const fitsBeside = (stage: number): boolean => mostBeside(stage) >= LEAST;
/** Its width out: the one it was left at (none: its first), within its room. `tight`: pulled by hand into
 * the room the board's bar needs. */
export function widthBeside(kept: number | undefined, stage: number, tight = false): number {
  const w = typeof kept === "number" && Number.isFinite(kept) ? kept : FIRST;
  return Math.round(Math.max(LEAST, Math.min(tight ? mostBeside(stage) : stage - ROOMY, w)));
}

// ---- A card's page there ----
/** It opens beside from here on: the panel at Wide (880), a hair less so that Wider with the boards' tree
 * open counts too. Under it, whole. */
export const CARD_ROOM = 860;
/** What two columns of notes take, their margins and scroll bar with them, at a note size (Board.svelte's least
 * column and gap; the sides measured in a browser: sideSizes.test.ts). */
export const twoColumns = (zoom: number): number => Math.ceil(58 + zoom * (2 * 247 + 18));
/** The most a card's page takes by itself: the board keeps two columns where the page has its least width
 * besides (from about 940 px at Normal notes). Where they don't fit, one column is as good narrow, and the page
 * has the rest: the board keeps its bar whole, as on a Wall, where there are no columns. */
export const roomyFor = (stage: number, zoom: number, wall: boolean): number => stage - (wall || stage - twoColumns(zoom) < CARD_LEAST ? ROOMY : Math.max(ROOMY, twoColumns(zoom)));
export function widthOfCard(kept: number | undefined, stage: number, o: { zoom: number; wall: boolean; tight?: boolean }): number {
  const w = typeof kept === "number" && Number.isFinite(kept) ? kept : FIRST;
  return Math.round(Math.max(CARD_LEAST, Math.min(o.tight && !o.wall ? mostBeside(stage) : roomyFor(stage, o.zoom, o.wall), w)));
}

/** Where a card is seen on its board again once its page has gone from the whole place back beside it, or the
 * other way round: where it was (`y`), else a third down; clear of the note sizes at the foot, its top never under
 * the board's. All in the window's px. */
export function cardSpot(card: number, view: { top: number; h: number }, y: number | null): number {
  const at = y ?? view.top + view.h / 3;
  return Math.max(Math.min(at, view.top + 30), Math.min(at, view.top + view.h - 80 - card));
}

/** How long a move of `far` px takes (ms): 320 for the whole way, a little less for a short one. */
export const msFor = (far: number): number => Math.round(Math.min(320, 180 + Math.abs(far) * 0.4));

export type Landing = { to: "tucked" } | { to: "out"; w: number } | { to: "full" };
/** Where it goes as the hand lets go, `x` px of it showing, moving at `v` px a ms (out: more than 0):
 * where the hand was taking it. Past a third it goes on; once out, it goes back under two thirds of its
 * least width; pulled most of the way over the board's last column, the page takes over (never by
 * speed alone). It stays as wide as it was pulled. */
export function landing(o: { x: number; v: number; out: boolean; w: number; most: number; stage: number; /** The least it can be. */ least?: number }): Landing {
  const least = o.least ?? LEAST;
  if (o.x > (o.most + o.stage) / 2) return { to: "full" };
  const going = o.x + Math.max(-2, Math.min(2, o.v)) * 120;
  if (going < (o.out ? (least * 2) / 3 : o.w / 3)) return { to: "tucked" };
  return { to: "out", w: Math.round(Math.min(o.most, Math.max(o.out ? least : o.w, o.x))) };
}

/** How fast the hand was going as it let go at `end` (px a ms, out: more than 0), by its last moments:
 * held still before that, it has no speed left. */
export function speed(trail: readonly { x: number; t: number }[], end: { x: number; t: number }): number {
  const a = trail.find((p) => end.t - p.t < 90);
  return a && end.t - a.t >= 8 ? (a.x - end.x) / (end.t - a.t) : 0;
}

const share = (x: number, from: number, to: number): number => Math.max(0, Math.min(1, (x - from) / (to - from)));
/** How much it stands as the tucked sheet does, `x` px out (1: lower, its head unseen). */
export const tuckedness = (x: number): number => 1 - share(x, PEEK, CARD_LEAST);
/** The note sizes at the corner give way first, then its foot comes down to the window's: how far aside
 * they are (px), and how much of its foot is still up (1: tucked). */
const ASIDE = 240;
export const cornerAway = (x: number, notes = false): number => (x + (notes ? NOTES_IN : 0)) * share(x, PEEK, ASIDE);
/** (Over a board's notes they end where the notes do, once these stop short of the sheet: 34 px from it with
 * their scroll bar, the corner's own margin being 22.) */
const NOTES_IN = 12;
export const footUp = (x: number): number => 1 - share(x, ASIDE, CARD_LEAST);

/** Where a Wall's tools stand (their left, in a Wall `stage` wide): in the middle, 16 px clear of the note
 * sizes' left at the corner, never past the Wall's own left (WallDock.svelte's rule). */
export const dockAt = (stage: number, dock: number, corner: number): number => Math.max(16, Math.min((stage - dock) / 2, corner - 16 - dock));
/** Their way there as the sheet slides (their left, at 25 even steps of its slide; `p0`: how far along it
 * is as they start): straight, but kept as clear of the note sizes, which go at their own pace. */
export function dockWay(o: { from: number; lands: number; dock: number; p0: number; corner: (p: number) => number }): number[] {
  return Array.from({ length: 25 }, (_, i) => {
    const p = i / 24;
    const at = o.from + (o.lands - o.from) * share(p, o.p0, 1);
    return p < o.p0 ? o.from : Math.max(Math.min(16, at), Math.min(at, o.corner(p) - 16 - o.dock));
  });
}
