// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Phase 2's looks, read safely (W7-0): a picture's (its flips, its crop, greys, see-through: W7's
// tools write them, WallPicture draws them, and so can the float, W8) and a pencil stroke's (W9).
// A value that can't be read is as if it weren't there: the picture shows as it came in, never
// broken; a stroke that can't be read isn't drawn. The file itself is never changed: a crop only
// says which part of it shows.
import type { InkStyle, PictureStyle, WallCrop } from "./types";

/** See-through goes down to this much showing (never a picture gone from sight). */
export const OPACITY_MIN = 0.1;
/** A crop's smallest side, as a fraction of the picture (never a picture cropped to nothing). */
export const CROP_MIN = 0.01;
/** A pencil stroke keeps at most this many points (simplified as it is drawn, W9). */
export const INK_POINTS_MAX = 2000;
/** A stroke's width when its style has none: a part of its picture's width as drawn. */
export const INK_SIZE = 0.006;

/** A picture's look as it is drawn: every key read, the defaults filled in. */
export interface PictureLook {
  flip_x: boolean;
  flip_y: boolean;
  /** null: all of it shows. */
  crop: WallCrop | null;
  grey: boolean;
  /** 0.1 to 1. */
  opacity: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A crop read from a style (null: none, or one that can't be read, or the whole picture). */
export function cropOf(v: unknown): WallCrop | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { x, y, w, h } = v as Record<string, unknown>;
  if (!finite(x) || !finite(y) || !finite(w) || !finite(h)) return null;
  // (A hair past the edge is rounding: taken as the edge. More is no crop of this picture.)
  const e = 1e-6;
  if (x < -e || y < -e || w < CROP_MIN || h < CROP_MIN || x + w > 1 + e || y + h > 1 + e) return null;
  const c = { x: Math.max(0, x), y: Math.max(0, y), w: Math.min(w, 1 - Math.max(0, x)), h: Math.min(h, 1 - Math.max(0, y)) };
  return c.x <= e && c.y <= e && c.w >= 1 - e && c.h >= 1 - e ? null : c;
}

/** A picture row's look, from its style (each key that can't be read: as it came in). */
export function pictureLook(style: PictureStyle | Record<string, unknown> | null | undefined): PictureLook {
  const s = (style ?? {}) as Record<string, unknown>;
  return {
    flip_x: s.flip_x === true,
    flip_y: s.flip_y === true,
    crop: cropOf(s.crop),
    grey: s.grey === true,
    opacity: finite(s.opacity) ? Math.min(1, Math.max(OPACITY_MIN, s.opacity)) : 1,
  };
}

/** A style with some keys changed (`patch`): a key given null or undefined is taken out (back as
 * it came in); every other key of the style is kept, words and keys a newer Dobo wrote alike. */
export function withStyle(style: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...style };
  for (const [k, v] of Object.entries(patch)) {
    if (v == null) delete out[k];
    else out[k] = v;
  }
  return out;
}

/** Where the file is drawn in its box for a crop, as percentages of the box: the box shows the
 * crop alone, so the file is drawn bigger and moved, the box clipping it. null: no crop (the file
 * fills its box). */
export function cropFrame(crop: WallCrop | null): { left: number; top: number; width: number; height: number } | null {
  if (!crop) return null;
  return { left: (-crop.x / crop.w) * 100, top: (-crop.y / crop.h) * 100, width: 100 / crop.w, height: 100 / crop.h };
}

/** The size the whole file is drawn at for a box showing `crop` of it: the copy shown is picked
 * for this (a crop shows part of the picture, bigger). */
export function fileBox(box: { w: number; h: number }, crop: WallCrop | null): { w: number; h: number } {
  return crop ? { w: box.w / crop.w, h: box.h / crop.h } : { w: box.w, h: box.h };
}

/** The CSS transform that flips the picture in its box ("" when it isn't flipped). */
export function flipCss(look: Pick<PictureLook, "flip_x" | "flip_y">): string {
  return look.flip_x || look.flip_y ? `scale(${look.flip_x ? -1 : 1}, ${look.flip_y ? -1 : 1})` : "";
}

/** A pencil stroke read from an ink row's style (null: it can't be read, and isn't drawn). */
export function inkOf(style: Record<string, unknown> | null | undefined): InkStyle | null {
  const { on, points, colour, size } = (style ?? {}) as Record<string, unknown>;
  if (typeof on !== "string" || !on || typeof colour !== "string" || !colour || !Array.isArray(points)) return null;
  if (points.length < 2 || points.length % 2 !== 0 || points.length > INK_POINTS_MAX * 2 || !points.every(finite)) return null;
  // (A width that can't be read: the usual one, never a stroke gone.)
  return { on, points: points as number[], colour, size: finite(size) && size > 0 && size <= 1 ? size : INK_SIZE };
}
