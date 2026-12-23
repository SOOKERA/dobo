// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note's writing on a Wall, its plain parts: how much of a page is drawn in a note pulled longer
// (only what fits: fifty long notes are fifty small drawings, never fifty pages), what a tick or a
// toggle clicked there changes, how long a note pulled by its bottom edge stays, and how the view
// comes closer to write in a note too small to read. No DOM, no store.
import { toStage, toWorld, zoomAbout, type Camera, type Point, type Size } from "./wallGeo";
import type { Box } from "./arrange";
import type { NodeJSON, PageDoc } from "./writing/types";

// ---- How long a note is ----

/** The least room a note pulled longer gives its writing (world px): two lines and their air. */
export const WRITING_MIN = 76;
/** A note pulled less than this past its lines goes back to them (world px). */
export const PULL_BACK = 36;
/** The longest a note may be pulled (world px). */
export const PULL_MAX = 6000;
/** A board's own page as it is put on its wall (world px). */
export const PAGE_SPOT = { w: 420, h: 520 } as const;

/** The height a note let go at `h` keeps, its lines alone being `lines` tall: 0, its lines decide. */
export function pulledTo(h: number, lines: number): number {
  return h < lines + PULL_BACK ? 0 : Math.round(Math.min(PULL_MAX, Math.max(h, lines + WRITING_MIN)));
}

/** A note's height changed by the keys (`by`, world px): from its lines alone, straight to the
 * least room for writing; back under that, its lines alone again. */
export function pulledBy(h: number, by: number, lines: number): number {
  const least = lines + WRITING_MIN;
  if (by > 0) return Math.min(PULL_MAX, h < least ? least : h + by);
  return h + by < least ? lines : h + by;
}

// ---- Only what fits ----

// (Each guessed on the small side, so what is drawn always reaches past the room there is.)
const LINE = 26;
const CHAR = 5;
/** The narrowest a letter gets: what could still show of a very long line of words. */
const THIN = 3;
/** Drawn past the room (px). */
const SPARE = 60;

const wordsLength = (n: NodeJSON): number => (n.content ?? []).reduce((a, c) => a + (c.text?.length ?? (c.type === "thing" ? String(c.attrs?.name ?? "").length + 2 : 1)), 0);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** The first blocks of `doc` that fill a room `h` tall and `w` wide (px), or all of it; `cut`: some
 * was left out. Each block keeps its id, its look and its place, so what shows is what the whole
 * page shows there. */
export function fitting(doc: PageDoc, w: number, h: number): { doc: PageDoc; cut: boolean } {
  let left = h + SPARE;
  let cut = false;
  const odd = (n: unknown): boolean => !n || typeof n !== "object" || !(n as NodeJSON).type;
  const kids = (n: NodeJSON, width: number): NodeJSON => {
    const list = Array.isArray(n.content) ? n.content : [];
    const out: NodeJSON[] = [];
    for (const c of list) {
      if (left <= 0 && out.length) {
        cut = true;
        break;
      }
      out.push(odd(c) ? c : one(c, width));
    }
    return out.length === list.length && out.every((c, i) => c === list[i]) ? n : { ...n, content: out };
  };
  const one = (n: NodeJSON, width: number): NodeJSON => {
    switch (n.type) {
      case "paragraph":
      case "heading": {
        const len = wordsLength(n);
        const most = Math.ceil(Math.max(0, left) / LINE + 2) * Math.ceil(width / THIN);
        left -= Math.max(1, Math.floor((len * CHAR) / width)) * LINE;
        if (len <= most) return n;
        cut = true;
        const out: NodeJSON[] = [];
        let room = most;
        for (const c of n.content ?? []) {
          if (room <= 0) break;
          if (typeof c.text === "string" && c.text.length > room) out.push({ ...c, text: c.text.slice(0, room) });
          else out.push(c);
          room -= c.text?.length ?? 1;
        }
        return { ...n, content: out };
      }
      case "bulletList":
      case "orderedList":
      case "blockquote":
        return kids(n, Math.max(60, width - 26));
      case "listItem":
      case "tickItem":
      case "tickList":
        return kids(n, Math.max(60, width));
      case "toggle": {
        // (Folded, only its first line shows.)
        if (n.attrs?.open !== false) return kids(n, Math.max(60, width - 24));
        const [first] = n.content ?? [];
        if (odd(first)) return n;
        return { ...n, content: [one(first, width)] };
      }
      case "picture": {
        const pw = num(n.attrs?.w);
        left -= pw ? (num(n.attrs?.h) * Math.min(pw, width)) / pw : 0;
        return n;
      }
      case "divider":
        left -= 17;
        return n;
      default:
        left -= LINE;
        return n;
    }
  };
  const out = kids(doc as unknown as NodeJSON, Math.max(60, w)) as unknown as PageDoc;
  return { doc: out, cut };
}

// ---- A click in it, without opening it ----

/** The page with that tick ticked or unticked, or that toggle folded or unfolded (null: it isn't
 * there). Nothing else of it is touched. */
export function clicked(doc: PageDoc, id: string, what: "tick" | "toggle"): PageDoc | null {
  const type = what === "tick" ? "tickItem" : "toggle";
  let found = false;
  const walk = (n: NodeJSON): NodeJSON => {
    if (found || !n || typeof n !== "object") return n;
    if (n.type === type && n.attrs?.id === id) {
      found = true;
      const attrs = what === "tick" ? { ...n.attrs, checked: !n.attrs.checked } : { ...n.attrs, open: n.attrs.open === false };
      return { ...n, attrs };
    }
    if (!Array.isArray(n.content)) return n;
    const content = n.content.map(walk);
    return content.some((c, i) => c !== n.content![i]) ? { ...n, content } : n;
  };
  const out = walk(doc as unknown as NodeJSON) as unknown as PageDoc;
  return found ? out : null;
}

// ---- Close enough to write ----

/** Under this zoom the words are too small to write in: the view comes closer first. */
export const WRITE_ZOOM = 0.7;

/** The view to write in a note from (null: as it is, it reads): at 100 %, the words pressed (`at`,
 * stage px) staying under the pointer as far as the note (`box`, world px) also comes whole into the
 * room there is: `top` and `bottom` px of the stage taken by what lies over it. */
export function closer(cam: Camera, at: Point, box: Box, stage: Size, room: { top: number; bottom: number }, side = 24): Camera | null {
  if (cam.zoom >= WRITE_ZOOM) return null;
  const c = zoomAbout(cam, 1, at);
  const a = toStage(c, { x: box.x, y: box.y });
  const fit = (lo: number, hi: number, from: number, len: number) => (len > hi - lo ? 0 : from < lo ? lo - from : from + len > hi ? hi - (from + len) : 0);
  const lo = { x: side, y: room.top };
  const hi = { x: stage.w - side, y: stage.h - room.bottom };
  let dx = fit(lo.x, hi.x, a.x, box.w);
  let dy = fit(lo.y, hi.y, a.y, box.h);
  // (Too long to be whole: its words pressed are never left at the very edge.)
  if (!dy && box.h > hi.y - lo.y) dy = at.y < lo.y + 40 ? lo.y + 40 - at.y : at.y > hi.y - 40 ? hi.y - 40 - at.y : 0;
  if (!dx && box.w > hi.x - lo.x) dx = 0;
  return { x: c.x + dx, y: c.y + dy, zoom: c.zoom };
}

/** The view as the board's page comes out beside the Wall, which keeps `w` px: what is being written (`box`,
 * world px) stays whole in sight across. Null: it does as it is. Too wide for that room, the view goes back
 * (about `y`, stage px, the line being written) as far as the words still read; "none": no room for it. */
export function giveWay(cam: Camera, box: Box, w: number, y: number, side = 16): Camera | null | "none" {
  const room = w - side * 2;
  const zoom = Math.min(cam.zoom, room / box.w);
  if (zoom < Math.min(cam.zoom, WRITE_ZOOM)) return "none";
  const c = zoom < cam.zoom ? zoomAbout(cam, zoom, { x: 0, y }) : cam;
  const x = toStage(c, { x: box.x, y: box.y }).x;
  const len = box.w * zoom;
  const dx = x < side ? side - x : x + len > w - side ? w - side - (x + len) : 0;
  return c === cam && Math.abs(dx) < 0.5 ? null : { ...c, x: c.x + dx };
}

/** Where a point of the stage goes as the view changes. */
export const follows = (from: Camera, to: Camera, p: Point): Point => toStage(to, toWorld(from, p));

/** The same view (to the half pixel): nobody moved it since. */
export const sameCamera = (a: Camera, b: Camera): boolean => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.zoom - b.zoom) < 0.0005;
