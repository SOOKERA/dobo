// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The docked panel's width (the same rules as the Rust side, window.rs, which is the one that
// really sizes the window; this copy serves the browser preview and the Settings label).

export const DOCK_MIN = 420;
export const DOCK_MAX = 1400;
/** At Normal notes: 1, 2, 3, 4 and 5 columns. */
export const DOCK_PRESETS: [number, "Narrow" | "Medium" | "Wide" | "Wider" | "Widest"][] = [
  [560, "Narrow"],
  [720, "Medium"],
  [880, "Wide"],
  [1120, "Wider"],
  [1400, "Widest"],
];
const SNAP = 16;

/** The widest the panel goes on a screen `workW` px wide, never over 1400: five sixths of it where
 * Wider fits in that (from 1344 px), else 70 %, as it always was on a small screen. */
export function dockMost(workW: number): number {
  const roomy = (workW * 5) / 6;
  const most = roomy >= DOCK_PRESETS[3][0] ? roomy : workW * 0.7;
  return Math.round(Math.max(DOCK_MIN, Math.min(DOCK_MAX, most)));
}

/** Can this size be picked on a screen where the panel goes up to `most`? Wider and Widest need
 * their whole width (their columns wouldn't fit); the first three, as ever, take what there is. */
export function sizeFits(w: number, most: number): boolean {
  return w <= DOCK_PRESETS[2][0] || w <= most;
}

/** A wanted width made sensible for a screen `workW` px wide: a gentle snap to the presets
 * (while dragging), then at least 420 and at most `dockMost`. */
export function dockWidth(raw: number, workW: number, snap: boolean): number {
  let w = Number.isFinite(raw) ? raw : 720;
  if (snap) {
    const p = DOCK_PRESETS.find(([v]) => Math.abs(w - v) <= SNAP);
    if (p) w = p[0];
  }
  return Math.round(Math.min(dockMost(workW), Math.max(DOCK_MIN, w)));
}

/** The width remembered for a screen, else the last one chosen, else Medium. */
export function widthForScreen(widths: unknown, key: string, global: unknown): number {
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  const own = widths && typeof widths === "object" ? (widths as Record<string, unknown>)[key] : undefined;
  return ok(own) ? own : ok(global) ? global : 720;
}

/** "Medium", or null when the width is one of your own. */
export function presetName(w: number): string | null {
  return DOCK_PRESETS.find(([v]) => v === Math.round(w))?.[1] ?? null;
}
