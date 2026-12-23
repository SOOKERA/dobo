// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a float on top shows (W8), as the board sends it (`wallFloatOpen`, then `wallFloatFeed`
// each time it changes): one picture, or one zone with what lies wholly inside it. Plain data,
// read by the float's page alone (src/float/Float.svelte), and made here, pure, so the board and
// the preview's mock make it the same way.
//
// A zone is shown in a simpler form than the Wall draws it (a call, LOG.md W8): its tint and
// name; the pictures, words and zones inside it as the Wall draws them; its notes as small
// read-only cards (their colour, title and first lines, ticked or not), at their spots, their
// height their content's. Threads aren't drawn.
import type { Box } from "../lib/arrange";
import type { GroundLook, Tone } from "../lib/palette";
import type { Item, Note, WallItem } from "../lib/types";
import { cardGuessH, inside, zoneColour } from "../lib/wallLoose";
import { tileName } from "../lib/wallPics";

/** A picture as the float draws it (its row's own fields, the Wall's way). */
export interface FloatPicture {
  id: string;
  path: string | null;
  px_w: number | null;
  px_h: number | null;
  /** The ladder sizes made already (null: not known, asked). */
  ladder: number[] | null;
  /** Whether its file moves, as the board knows it (wallPics `pictureShows`: null, still; its
   * size, it moves). Left out: not known (one that may move is then held still, its original
   * never shown). The float asks nothing itself: the board's own answer, sent with it. */
  moving?: number | null;
  style: Record<string, unknown>;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  z: number;
  /** Its pencil strokes (W9), as the Wall shows them resting: one SVG picture of their own (a data
   * URL, lib/wallPencil `inkImage`) on the whole file. Left out: none, or (with `inkSeq`, from
   * Rust) the same as in the feed it came in. */
  ink?: string;
  /** The feed its strokes came in (float.rs `stamp`): a later feed with the same strokes leaves
   * `ink` out, and the page keeps the URL it has (floatLogic `withInk`). */
  inkSeq?: number;
  /** The board to Rust only: its strokes are those sent to this float last (left out; Rust fills
   * them in from the feed it kept). */
  inkSame?: true;
}

export interface FloatWords {
  id: string;
  text: string;
  style: Record<string, unknown>;
  x: number;
  y: number;
  w: number;
  z: number;
}

export interface FloatLine {
  text: string;
  kind: Item["kind"];
  done: boolean;
}

/** A card colour as the float draws it: its ground, its ideas' slip and their ink. */
export type FloatGround = Pick<GroundLook, "ground" | "ideas" | "ink">;
const slim = (g: GroundLook): FloatGround => ({ ground: g.ground, ideas: g.ideas, ink: g.ink });
/** A card's colour for the feed: nothing at all when it has none (the feed stays as before). */
function groundOfCard(g: { light: GroundLook; dark: GroundLook } | null): { ground?: { light: FloatGround; dark: FloatGround } } {
  return g ? { ground: { light: slim(g.light), dark: slim(g.dark) } } : {};
}

/** A note inside a zone, read-only: its colour, title and first lines. */
export interface FloatCard {
  id: number;
  x: number;
  y: number;
  w: number;
  z: number;
  title: string;
  tone: { light: Tone; dark: Tone };
  /** Its card colour, light and dark (palette.ts `groundLook`, without the lines the float doesn't
   * draw); missing: none. */
  ground?: { light: FloatGround; dark: FloatGround };
  lines: FloatLine[];
  /** Lines not shown (past `CARD_LINES`). */
  more: number;
}

/** A zone inside the zone floating (drawn as its tint and name). */
export interface FloatInnerZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  colour: string;
  z: number;
}

export interface FloatZone {
  w: number;
  h: number;
  text: string;
  colour: string;
  zones: FloatInnerZone[];
  pictures: FloatPicture[];
  words: FloatWords[];
  cards: FloatCard[];
}

export interface FloatFeed {
  /** The row floating. */
  id: string;
  kind: "picture" | "zone";
  /** Deleted or taken off its wall: the float says so (an Undo brings it back). */
  gone: boolean;
  /** What it is called: a picture's file name, a zone's name (null: "Pasted picture" / "Zone"). */
  name: string | null;
  /** Its number, set by Rust as it passes it on (float.rs `stamp`): the page keeps the newest. */
  seq?: number;
  picture?: FloatPicture;
  zone?: FloatZone;
}

/** A card shows this many lines at most. */
export const CARD_LINES = 12;

/** What the feed reads: the rows (live), the notes a wall shows, their lines and colours, and a
 * card's height as the Wall measured it (null: guessed from its lines). */
export interface FeedKit {
  row(id: string): WallItem | undefined;
  rowsOn(board: string): readonly WallItem[];
  /** The note a wall's note row shows (undefined: it doesn't show there now). */
  note(board: string, id: number): Note | undefined;
  /** Its top-level lines, in their order. */
  lines(noteId: number): readonly Item[];
  /** What a line says, its link's name with it (left out: its own words). */
  words?(line: Item): string;
  tone(note: Note): { light: Tone; dark: Tone };
  /** Its card colour, as the Wall draws it (none: the card's own). */
  ground?(note: Note): { light: GroundLook; dark: GroundLook } | null;
  height?(noteId: number): number | null;
  /** Whether a picture's file moves, as the board knows it (undefined: not known). */
  moving?(path: string): number | null | undefined;
  /** A picture's pencil strokes as one picture (null: none). */
  ink?(row: WallItem): string | null;
}

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

function pictureOf(r: WallItem, kit: FeedKit, dx = 0, dy = 0): FloatPicture {
  const p: FloatPicture = { id: r.id, path: r.path, px_w: r.px_w, px_h: r.px_h, ladder: r.ladder ? [...r.ladder] : null, style: r.style ?? {}, x: r.x - dx, y: r.y - dy, w: r.w, h: r.h, rotation: num(r.rotation), z: num(r.z) };
  const moving = r.path ? kit.moving?.(r.path) : undefined;
  if (moving !== undefined) p.moving = moving;
  const ink = kit.ink?.(r);
  if (ink) p.ink = ink;
  return p;
}

/** What a float of `id` shows now (`kind`: what it was, for one gone). */
export function floatFeed(id: string, kind: "picture" | "zone", kit: FeedKit): FloatFeed {
  const row = kit.row(id);
  if (!row || row.deleted_at != null || (row.kind !== "picture" && row.kind !== "zone")) return { id, kind, gone: true, name: null };
  if (row.kind === "picture") {
    const n = tileName(row);
    return { id, kind: "picture", gone: false, name: n && "file" in n ? n.file : null, picture: pictureOf(row, kit, row.x, row.y) };
  }
  const zone: Box = { x: row.x, y: row.y, w: row.w, h: row.h };
  const rows = kit.rowsOn(row.board).filter((r) => r.id !== row.id && r.deleted_at == null);
  const cards: FloatCard[] = [];
  for (const r of rows) {
    if (r.kind !== "note" || r.note_id == null) continue;
    const note = kit.note(row.board, r.note_id);
    if (!note) continue;
    const lines = kit.lines(note.id);
    const h = kit.height?.(note.id) ?? cardGuessH(lines.length);
    if (!inside(zone, [{ id: 0, box: { x: r.x, y: r.y, w: r.w, h } }]).length) continue;
    cards.push({
      id: note.id,
      x: r.x - zone.x,
      y: r.y - zone.y,
      w: r.w,
      z: num(r.z),
      title: note.title,
      tone: kit.tone(note),
      ...groundOfCard(kit.ground?.(note) ?? null),
      lines: lines.slice(0, CARD_LINES).map((l) => ({ text: kit.words?.(l) ?? l.text, kind: l.kind, done: l.done_at != null })),
      more: Math.max(0, lines.length - CARD_LINES),
    });
  }
  const within = (r: WallItem, h = r.h) => inside(zone, [{ id: 0, box: { x: r.x, y: r.y, w: r.w, h } }]).length > 0;
  const pictures = rows.filter((r) => r.kind === "picture" && within(r)).map((r) => pictureOf(r, kit, zone.x, zone.y));
  // (Words' height follows what is written: their first line is enough to say they're in.)
  const words = rows
    .filter((r) => r.kind === "words" && (r.text ?? "").trim() && within(r, Math.max(1, r.h)))
    .map((r) => ({ id: r.id, text: r.text ?? "", style: r.style ?? {}, x: r.x - zone.x, y: r.y - zone.y, w: r.w, z: num(r.z) }));
  const zones = rows
    .filter((r) => r.kind === "zone" && within(r))
    .map((r) => ({ id: r.id, x: r.x - zone.x, y: r.y - zone.y, w: r.w, h: r.h, text: r.text ?? "", colour: zoneColour(r.style), z: num(r.z) }));
  const byZ = <T extends { z: number }>(a: T, b: T) => a.z - b.z;
  return {
    id,
    kind: "zone",
    gone: false,
    name: row.text?.trim() || null,
    zone: { w: row.w, h: row.h, text: row.text ?? "", colour: zoneColour(row.style), zones: zones.sort(byZ), pictures: pictures.sort(byZ), words: words.sort(byZ), cards: cards.sort(byZ) },
  };
}
