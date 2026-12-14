// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The float's page (W8), its rules, pure: how the item fits its window, the see-through, what
// it says while clicks go through it, which edge a press sizes it by, the size of picture it
// asks for, and what it takes from the board (a feed for another float is never shown).
import type { FloatFeed, FloatPicture } from "./feed";
import { fileBox, pictureLook } from "../lib/wallStyle";
import { maybeMoving, pictureShows } from "../lib/wallPics";
import type { RungPick } from "../lib/wallGeo";

/** Round the item inside its window (CSS px): room for its shadow, and the band its edges are
 * sized by (float.rs `MARGIN`). */
export const MARGIN = 10;
/** See-through: 10 % (never quite gone) to 100 %. */
export const OPACITY_MIN = 0.1;
/** The page keeps a see-through this long after the slider rests, then it is kept for the item. */
export const KEEP_MS = 300;
/** How long the window rests after a resize before a sharper picture is asked for. */
export const SETTLE_MS = 150;
/** How long "Click-through is on" stays (the keys taken: longer, it says what to do). */
export const NOTICE_MS = 2800;
export const TAKEN_MS = 6000;
/** Its bar: under these widths its % goes, then its name. */
export const BAR_NAME_W = 320;
export const BAR_PERCENT_W = 240;

/** The state a float's page gets as it starts (float.rs `Hello`). */
export interface FloatHello extends FloatState {
  kind: "picture" | "zone";
  opacity: number;
  feed: FloatFeed | null;
}

/** Its click-through (float.rs `FloatNow`). */
export interface FloatState {
  id: string;
  through: boolean;
  /** Ctrl+Alt+T is in use (another app's, or a Dobo shortcut's): the tray alone turns
   * click-through off. */
  taken: boolean;
  keys: string;
}

/** Where an item was on the board's page as it was sent to float (CSS px). */
export interface FloatAt {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A see-through as kept: 10 % to 100 %, to the per cent (anything else: 100 %). */
export function seeThrough(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(1, Math.max(OPACITY_MIN, n)) * 100) / 100;
}

/** A box turned by `deg` degrees: the box round it. */
export function turnedBox(w: number, h: number, deg: number): { w: number; h: number } {
  const r = ((Number.isFinite(deg) ? deg : 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { w: w * c + h * s, h: w * s + h * c };
}

/** How the item fits its window: its scale (whole, never cut) and its top-left, centred in the
 * room inside the margin. */
export function fitIn(box: { w: number; h: number }, room: { w: number; h: number }, margin = MARGIN): { scale: number; x: number; y: number } {
  const aw = Math.max(1, room.w - 2 * margin);
  const ah = Math.max(1, room.h - 2 * margin);
  if (!(box.w > 0) || !(box.h > 0)) return { scale: 1, x: margin, y: margin };
  const scale = Math.min(aw / box.w, ah / box.h);
  return { scale, x: margin + (aw - box.w * scale) / 2, y: margin + (ah - box.h * scale) / 2 };
}

/** What it says at its foot: clicks go through it now (how to turn that off), or the keys are
 * in use (another app's, or one of Dobo's own shortcuts: the tray does it); nothing while it can
 * be clicked. */
export function notice(s: Pick<FloatState, "through" | "taken">): "through" | "taken" | null {
  if (!s.through) return null;
  return s.taken ? "taken" : "through";
}

/** Its bar at a width: its name, the see-through's %, or neither. A zone's bar never names it:
 * its own title is right there. */
export function barParts(width: number, kind: "picture" | "zone" = "picture"): { name: boolean; percent: boolean } {
  return { name: kind !== "zone" && width >= BAR_NAME_W, percent: width >= BAR_PERCENT_W };
}

export type Edge = "North" | "South" | "East" | "West" | "NorthEast" | "NorthWest" | "SouthEast" | "SouthWest";

/** The edge a press in its margin sizes it by (corners 2 margins long), or none (inside). */
export function edgeAt(x: number, y: number, w: number, h: number, band = MARGIN): Edge | null {
  const corner = band * 2;
  const n = y < band;
  const s = y >= h - band;
  const wst = x < band;
  const e = x >= w - band;
  if (!n && !s && !wst && !e) return null;
  const nearN = y < corner;
  const nearS = y >= h - corner;
  const nearW = x < corner;
  const nearE = x >= w - corner;
  if ((n || wst) && nearN && nearW) return "NorthWest";
  if ((n || e) && nearN && nearE) return "NorthEast";
  if ((s || wst) && nearS && nearW) return "SouthWest";
  if ((s || e) && nearS && nearE) return "SouthEast";
  return n ? "North" : s ? "South" : wst ? "West" : "East";
}

/** The size of a picture it asks for, the Wall's own rule (wallPics `pictureShows`) at the scale
 * it is drawn at: a copy of the ladder its box takes on screen; the picture itself only where it
 * is its own rung (no copy below its size is big enough), still and 2048 px or less. A picture
 * that may move (a GIF…) is held still: its still copy, never its original (a float never plays). */
export function rungFor(p: Pick<FloatPicture, "path" | "px_w" | "px_h" | "w" | "h" | "style" | "moving">, scale: number, dpr: number): RungPick {
  const look = pictureLook(p.style);
  const box = fileBox({ w: p.w, h: p.h }, look.crop);
  // (What the board knows of its file: a still PNG gets its original as on the Wall; not known,
  // one that may move is held still.)
  const moving = p.moving !== undefined ? p.moving : maybeMoving(p.path) ? 1 : null;
  return pictureShows({ path: p.path, px_w: p.px_w, px_h: p.px_h, ...box }, { tier: "near", zoom: scale, dpr, live: false, moving });
}

/** Whether a feed is newer than the one shown (`seq`, numbered by Rust; one not numbered is
 * taken: the preview's). */
export function newerFeed(shown: Pick<FloatFeed, "seq"> | null, next: Pick<FloatFeed, "seq">): boolean {
  if (!shown || shown.seq == null || next.seq == null) return true;
  return next.seq > shown.seq;
}

/** A feed's pictures: its picture, or those inside its zone. */
const picturesOf = (f: FloatFeed | null | undefined): FloatPicture[] => (f?.picture ? [f.picture] : (f?.zone?.pictures ?? []));

/** A feed from Rust made whole with the strokes the page has: a picture whose strokes came in an
 * earlier feed (`inkSeq`, no `ink`: float.rs `stamp`) gets the URL of the one shown, the very
 * string, so its picture isn't decoded again. Null: one isn't here (a feed missed before the page
 * listened): the page asks for the whole one (its hello's). */
export function withInk(next: FloatFeed, shown: FloatFeed | null): FloatFeed | null {
  const owed = (p: FloatPicture) => p.ink == null && p.inkSeq != null;
  if (!picturesOf(next).some(owed)) return next;
  const have = new Map<string, FloatPicture>();
  for (const p of picturesOf(shown)) if (p.ink != null && p.inkSeq != null) have.set(p.id, p);
  let whole = true;
  const fill = (p: FloatPicture): FloatPicture => {
    if (!owed(p)) return p;
    const h = have.get(p.id);
    if (h && h.inkSeq === p.inkSeq) return { ...p, ink: h.ink };
    whole = false;
    return p;
  };
  const made: FloatFeed = next.picture ? { ...next, picture: fill(next.picture) } : next.zone ? { ...next, zone: { ...next.zone, pictures: next.zone.pictures.map(fill) } } : next;
  return whole ? made : null;
}

/** The item's shape for sizing its window by an edge (width / height; null: sized freely). */
export function aspectOf(box: { w: number; h: number }): number | null {
  return box.w > 0 && box.h > 0 && Number.isFinite(box.w / box.h) ? box.w / box.h : null;
}

/** The item as drawn now, if its window is not wrapped round it (a band wider than `slack` CSS px
 * round it, on either way): what Rust wraps the window round (float.rs `refit`). Null: snug. */
export function loose(box: { w: number; h: number }, room: { w: number; h: number }, fit: { scale: number }, margin = MARGIN, slack = 2): { w: number; h: number } | null {
  if (!(box.w > 0) || !(box.h > 0) || !(fit.scale > 0)) return null;
  const w = box.w * fit.scale;
  const h = box.h * fit.scale;
  const bandX = room.w - 2 * margin - w;
  const bandY = room.h - 2 * margin - h;
  return Math.max(bandX, bandY) > slack ? { w, h } : null;
}

/** A feed the board sent, if it is this float's (another float's, or not one: null). */
export function feedFor(id: string, v: unknown): FloatFeed | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Partial<FloatFeed>;
  if (f.id !== id || (f.kind !== "picture" && f.kind !== "zone") || typeof f.gone !== "boolean") return null;
  if (!f.gone && f.kind === "picture" && !f.picture) return null;
  if (!f.gone && f.kind === "zone" && !f.zone) return null;
  return f as FloatFeed;
}

/** A state Rust sent, if it is this float's. */
export function stateFor(id: string, v: unknown): FloatState | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Partial<FloatState>;
  return s.id === id && typeof s.through === "boolean" ? { id, through: s.through, taken: !!s.taken, keys: typeof s.keys === "string" ? s.keys : "Ctrl+Alt+T" } : null;
}

/** The row id of a float's window label ("wallfloat-<id>"; float.rs `id_of`). */
export function idOfLabel(label: string): string | null {
  const m = /^wallfloat-([0-9A-Za-z]{1,64})$/.exec(label);
  return m ? m[1] : null;
}

/** Where an item is on the board's page as it is sent to float: its element's box, if it is
 * drawn there and has a size (else null: Rust opens it in the screen's middle). */
export function atOf(rect: Pick<DOMRect, "left" | "top" | "width" | "height"> | null | undefined): FloatAt | null {
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
}
