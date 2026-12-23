// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings › The Wall (W6b): how a board opens, and what the mouse wheel does on a wall. Both are
// this PC's own settings (never shared), read by wall.svelte.ts and written only by a pick in
// Settings. Anything else stored (an older or newer Dobo's value, nothing yet) reads as the
// default: a board opens on the side it was left on, and the wheel pans.
import type { Key } from "./i18n.svelte";

export type WallOpenOn = "last" | "columns";
export type WallWheel = "pan" | "zoom";

/** "last": a board opens on the side it showed last; "columns": always on its columns. */
export const wallOpenOn = (s: Record<string, unknown>): WallOpenOn => (s.wall_open_on === "columns" ? "columns" : "last");

/** The mouse wheel on a wall pans (Ctrl + wheel zooms), or zooms. */
export const wallWheel = (s: Record<string, unknown>): WallWheel => (s.wall_wheel === "zoom" ? "zoom" : "pan");

/** Opens on, its two choices, in the order shown (the default first). */
export const WALL_OPEN_CHOICES: readonly (readonly [WallOpenOn, Key])[] = [
  ["last", "Last side used"],
  ["columns", "Always Columns"],
];

/** The wheel on the wall, its two choices, in the order shown (the default first). */
export const WALL_WHEEL_CHOICES: readonly (readonly [WallWheel, Key])[] = [
  ["pan", "Pans"],
  ["zoom", "Zooms"],
];
