// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own marks (W2a), pure: words in three kinds and three sizes, zones in the note
// colours, what a zone holds (and carries when it is moved by its name or its edge), the order
// they are drawn in (zones always behind, in a band of their own), a zone's box under its handles,
// what a lasso takes of them, how typing them in place ends, pasted text as words, and the words
// and zone names Search finds.
//
// World px throughout (wallGeo.ts), as the Wall's notes. (The rules WallView and WallWords follow
// live here too, so they are tested as they behave: the keys that end typing and the end when the
// Wall goes, what Delete takes, what a burst of nudges carries, where T and Z put what they make,
// the bar over what is typed, the hint on an empty Wall. W2a fix round, audit M6.)
import type { Box } from "./arrange";
import { meets, type Point } from "./wallGeo";
import { freeNear, inView } from "./wallPick";
import type { WallItem } from "./types";

// ---- Words ----

/** Words are a heading (serif), an aside (italic serif, the mock-ups' "note") or plain (sans). */
export type WordsKind = "heading" | "note" | "plain";
export type WordsSize = "S" | "M" | "L";
export const WORDS_KINDS: readonly WordsKind[] = ["heading", "note", "plain"];
export const WORDS_SIZES: readonly WordsSize[] = ["S", "M", "L"];

export interface WordsStyle {
  kind: WordsKind;
  size: WordsSize;
}

/** New words, until another kind or size is picked. */
export const WORDS_NEW: WordsStyle = { kind: "plain", size: "M" };

/** A words row's style as it is drawn (what can't be read: plain, M; anything else in it kept by
 * the caller, never dropped). */
export function wordsStyle(style: Record<string, unknown> | null | undefined): WordsStyle {
  const kind = WORDS_KINDS.includes(style?.kind as WordsKind) ? (style!.kind as WordsKind) : "plain";
  const size = WORDS_SIZES.includes(style?.size as WordsSize) ? (style!.size as WordsSize) : "M";
  return { kind, size };
}

/** Each kind's letters (world px) at S, M, L, and its line height. A heading M is the mock-ups'
 * "Hangar Y walkthrough" (32), an aside M their italic line (19), plain M a card's line (15). */
const FONT: Record<WordsKind, { px: Record<WordsSize, number>; line: number }> = {
  heading: { px: { S: 24, M: 32, L: 44 }, line: 1.15 },
  note: { px: { S: 16, M: 19, L: 24 }, line: 1.3 },
  plain: { px: { S: 13, M: 15, L: 19 }, line: 1.4 },
};
export function wordsFont(s: WordsStyle, floor = 0): { px: number; line: number } {
  const f = FONT[s.kind];
  // (Far away, a heading takes the far cards' title size when it is smaller: it reads at 25 %.
  // Asides and plain words are notes beside things: they keep theirs. W4, audit W2a L3.)
  return { px: s.kind === "heading" ? Math.max(f.px[s.size], floor) : f.px[s.size], line: f.line };
}

/** Words with no width of their own (`w` 0) grow with what is typed, up to this, then wrap. */
export const WORDS_AUTO_MAX = 640;
/** A width given by the handles: 40 to 2000 world px (the height follows what is written). */
export const WORDS_MIN_W = 40;
export const WORDS_MAX_W = 2000;

/** The box of words not measured yet (their width given, else a guess by their letters; one line
 * per line written). */
export function wordsGuess(row: Pick<WallItem, "x" | "y" | "w" | "text" | "style">): Box {
  const f = wordsFont(wordsStyle(row.style));
  const lines = (row.text ?? "").split("\n");
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const w = row.w > 0 ? row.w : Math.min(WORDS_AUTO_MAX, Math.max(f.px, longest * f.px * 0.52));
  const wraps = row.w > 0 ? lines.reduce((n, l) => n + Math.max(1, Math.ceil((l.length * f.px * 0.52) / Math.max(1, w))), 0) : lines.length;
  return { x: row.x, y: row.y, w, h: Math.ceil(wraps * f.px * f.line) };
}

// ---- Zones ----

/** A zone's colours: the 9 colours new notes take in turn (palette.ts `rotation`, never Paper). */
export const ZONE_COLOURS = ["Butter", "Sage", "Rose", "Sky", "Lilac", "Peach", "Ocean", "Sand", "Stone"] as const;
export type ZoneColour = (typeof ZONE_COLOURS)[number];
export const ZONE_NEW: ZoneColour = "Sand";

/** A zone row's colour (one that isn't of the nine: Sand). */
export function zoneColour(style: Record<string, unknown> | null | undefined): ZoneColour {
  const c = style?.colour;
  return ZONE_COLOURS.includes(c as ZoneColour) ? (c as ZoneColour) : ZONE_NEW;
}

/** A zone is never smaller than this (world px), and one made by a click is this big. */
export const ZONE_MIN = { w: 160, h: 96 };
export const ZONE_SIZE = { w: 480, h: 320 };

/** What lies wholly inside a box: those of `things` whose box is in it, edges included. */
export function inside<K>(zone: Box, things: readonly { id: K; box: Box }[]): K[] {
  const e = 0.5;
  return things.filter((t) => t.box.x >= zone.x - e && t.box.y >= zone.y - e && t.box.x + t.box.w <= zone.x + zone.w + e && t.box.y + t.box.h <= zone.y + zone.h + e).map((t) => t.id);
}

/** What a zone's name line counts: the notes and the pictures wholly inside it (words and other
 * zones are its own marks, never counted). */
export function zoneHolds(zone: Box, notes: readonly Box[], pictures: readonly Box[]): { notes: number; pictures: number } {
  const n = (list: readonly Box[]) => inside(zone, list.map((box, id) => ({ id, box }))).length;
  return { notes: n(notes), pictures: n(pictures) };
}

/** What a move carries: what is selected, and, for each zone in it (unless Alt: the zone alone),
 * what lies wholly inside that zone, zones within it and what they hold too. */
export function carried<K>(group: ReadonlySet<K>, zones: readonly { id: K; box: Box }[], things: readonly { id: K; box: Box }[], alone: boolean): Set<K> {
  const out = new Set(group);
  if (alone) return out;
  for (const z of zones) {
    if (!group.has(z.id)) continue;
    for (const id of inside(z.box, things)) if (id !== z.id) out.add(id);
  }
  return out;
}

/** What a burst of nudges carries (audit M1): worked out once as the burst starts (no nudge
 * waiting, or another selection), then kept, so a zone nudged over a card never picks it up on
 * the way, and the burst stays ONE step. */
export interface HeldBurst<K> {
  sel: ReadonlySet<K>;
  ids: ReadonlySet<K>;
}
export function heldBurst<K>(burst: HeldBurst<K> | null, selected: ReadonlySet<K>, waiting: boolean, held: (sel: ReadonlySet<K>) => ReadonlySet<K>): HeldBurst<K> {
  const same = !!burst && burst.sel.size === selected.size && [...selected].every((k) => burst.sel.has(k));
  if (burst && waiting && same) return burst;
  return { sel: new Set(selected), ids: held(selected) };
}

/** A card's height until it is measured (world px), from its lines: its head and padding, and a
 * line's height each (a guess, as the board's; never a flat 200 for a card of two lines: a zone
 * counted and carried by it, audit L2). Lines unknown: 200. */
export function cardGuessH(lines: number | null): number {
  if (lines == null || !Number.isFinite(lines)) return 200;
  return Math.round(CARD_HEAD + Math.min(60, Math.max(0, lines)) * CARD_LINE);
}
// (Measured on the sample's cards at 100 %: 2 lines 161–181, 3 lines 210, 4 lines 224–277; their
// head, its "Add" row and its padding about 98, a line about 31.)
export const CARD_HEAD = 98;
export const CARD_LINE = 31;

// ---- The order they're drawn in ----

/** The stack of a Wall's notes and words, bottom first: by their rows' z (a note with no row yet
 * on top), ties by row id, then by note id. Their place in it, from 1. (Zones are drawn below,
 * in their own band: `zoneStack`.) */
export function stack(notes: readonly { id: number; z: number | null; row: string | null }[], words: readonly { id: string; z: number }[]): Map<number | string, number> {
  const all: { key: number | string; z: number; tie: string; n: number }[] = [
    ...notes.map((n) => ({ key: n.id, z: n.z ?? Infinity, tie: n.row ?? "", n: n.id })),
    ...words.map((w) => ({ key: w.id, z: w.z, tie: w.id, n: 0 })),
  ];
  all.sort((a, b) => a.z - b.z || (a.tie < b.tie ? -1 : a.tie > b.tie ? 1 : 0) || a.n - b.n);
  return new Map(all.map((x, i) => [x.key, i + 1]));
}

/** The zones' places in their band, below everything else: the bottom one at −(their number),
 * the top one at −1 (as a CSS `z-index`, under every card's). */
export function zoneStack(zones: readonly { id: string; z: number }[]): Map<string, number> {
  const sorted = [...zones].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return new Map(sorted.map((x, i) => [x.id, i - sorted.length]));
}

// ---- A zone's handles ----

/** A zone's handle: a corner or a side. */
export type Handle = "tl" | "t" | "tr" | "r" | "br" | "b" | "bl" | "l";

/** The edges a handle moves. */
export function edgesOf(h: Handle): { left: boolean; right: boolean; top: boolean; bottom: boolean } {
  return { left: h.includes("l"), right: h.includes("r"), top: h.includes("t"), bottom: h.includes("b") };
}

/** A box after its handle `h` is dragged (dx, dy) world px: the edges it moves follow, the others
 * stay, never smaller than `min` (an edge pushed past it stops there). */
export function resizeBox(box: Box, h: Handle, dx: number, dy: number, min = ZONE_MIN): Box {
  const e = edgesOf(h);
  let x0 = box.x;
  let y0 = box.y;
  let x1 = box.x + box.w;
  let y1 = box.y + box.h;
  if (e.left) x0 = Math.min(x0 + dx, x1 - min.w);
  if (e.right) x1 = Math.max(x1 + dx, x0 + min.w);
  if (e.top) y0 = Math.min(y0 + dy, y1 - min.h);
  if (e.bottom) y1 = Math.max(y1 + dy, y0 + min.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The same, the edges it moves snapping to the others' lines (their starts, middles and ends)
 * within `reach` world px, the nearest winning (0: free, Alt). The guides drawn for the snaps. */
export function snapResize(box: Box, h: Handle, dx: number, dy: number, others: readonly Box[], reach: number, min = ZONE_MIN): { box: Box; guides: { axis: "x" | "y"; at: number; from: number; to: number }[] } {
  const free = resizeBox(box, h, dx, dy, min);
  if (reach <= 0 || !others.length) return { box: free, guides: [] };
  const e = edgesOf(h);
  const near = (axis: "x" | "y", v: number) => {
    let best = { d: Infinity, at: 0 };
    for (const o of others) for (const at of axis === "x" ? [o.x, o.x + o.w / 2, o.x + o.w] : [o.y, o.y + o.h / 2, o.y + o.h]) if (Math.abs(at - v) <= reach && Math.abs(at - v) < Math.abs(best.d)) best = { d: at - v, at };
    return best;
  };
  let sx = 0;
  let sy = 0;
  const xs = e.left || e.right ? near("x", e.left ? free.x : free.x + free.w) : null;
  const ys = e.top || e.bottom ? near("y", e.top ? free.y : free.y + free.h) : null;
  if (xs && Number.isFinite(xs.d)) sx = xs.d;
  if (ys && Number.isFinite(ys.d)) sy = ys.d;
  const out = resizeBox(box, h, dx + sx, dy + sy, min);
  const guides: { axis: "x" | "y"; at: number; from: number; to: number }[] = [];
  const lined = (axis: "x" | "y", at: number) => others.filter((o) => (axis === "x" ? [o.x, o.x + o.w / 2, o.x + o.w] : [o.y, o.y + o.h / 2, o.y + o.h]).some((v) => Math.abs(v - at) < 0.5));
  if (xs && Number.isFinite(xs.d) && Math.abs((e.left ? out.x : out.x + out.w) - xs.at) < 0.5) {
    const l = [out, ...lined("x", xs.at)];
    guides.push({ axis: "x", at: xs.at, from: Math.min(...l.map((b) => b.y)), to: Math.max(...l.map((b) => b.y + b.h)) });
  }
  if (ys && Number.isFinite(ys.d) && Math.abs((e.top ? out.y : out.y + out.h) - ys.at) < 0.5) {
    const l = [out, ...lined("y", ys.at)];
    guides.push({ axis: "y", at: ys.at, from: Math.min(...l.map((b) => b.x)), to: Math.max(...l.map((b) => b.x + b.w)) });
  }
  return { box: out, guides };
}

/** A zone drawn round some boxes (Z with a selection): 24 px clear of them on three sides, and
 * room for its name line above them (52: the sample's 46, and a little); never under the
 * smallest zone. */
export const ZONE_PAD = { side: 24, top: 52 };
export function zoneAround(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x)) - ZONE_PAD.side;
  const y0 = Math.min(...boxes.map((b) => b.y)) - ZONE_PAD.top;
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + ZONE_PAD.side;
  const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + ZONE_PAD.side;
  const w = Math.max(ZONE_MIN.w, x1 - x0);
  const h = Math.max(ZONE_MIN.h, y1 - y0);
  // (Grown to the smallest zone: about the middle of what it holds.)
  return { x: Math.round(x0 - (w - (x1 - x0)) / 2), y: Math.round(y0 - (h - (y1 - y0)) / 2), w: Math.round(w), h: Math.round(h) };
}

// ---- Where new things go in the view ----

/** A spot for a new thing `size` big (T's words, Z's zone, pasted words) about `mid`, the view's
 * middle: in free room inside `room` (the view, clear of its top fade and the dock), else in
 * `room` all the same, over what is there (never out of view: audit M3). Its top-left. */
export function spotInView(mid: Point, size: { w: number; h: number }, room: Box, boxes: readonly Box[]): Point {
  const want = inView({ x: mid.x - size.w / 2, y: mid.y - size.h / 2, w: size.w, h: size.h }, room);
  const box = { ...want, w: size.w, h: size.h };
  const fits = size.w <= room.w && size.h <= room.h;
  const p = fits ? freeNear(box, boxes, undefined, undefined, undefined, room) : want;
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

/** Z's new zone (nothing selected): 480 × 320 in free room in the view; none there (a narrow
 * Wall, a full view), in the free room nearest the view's middle, out of it in part (`reveal`:
 * the view then goes to its name line), never over the cards, words and zones round it. */
export function zoneSpot(mid: Point, room: Box, boxes: readonly Box[]): { at: Point; reveal: boolean } {
  return freeSpot(mid, ZONE_SIZE, room, boxes);
}

/** A spot for new things `size` big about `mid` (Z's zone, pictures picked or pasted away from the
 * pointer: W2b fix round, OWNER-1): in free room in view (`spotInView`); none there (a full or a
 * small view), the free room nearest `mid`, out of view in part (`reveal`: the view goes to it),
 * never over the cards, words, pictures and zones' names round it. Its top-left. */
export function freeSpot(mid: Point, size: { w: number; h: number }, room: Box, boxes: readonly Box[]): { at: Point; reveal: boolean } {
  const at = spotInView(mid, size, room, boxes);
  if (!boxes.some((b) => meets({ ...at, ...size }, b))) return { at, reveal: false };
  const p = freeNear({ x: mid.x - size.w / 2, y: mid.y - size.h / 2, ...size }, boxes);
  return { at: { x: Math.round(p.x), y: Math.round(p.y) }, reveal: true };
}

/** The room T leaves for new words as their spot is looked for (world px): a line of a few words. */
export const WORDS_ROOM = { w: 240, h: 40 };

/** Where the bar over what is typed in goes (the stage's px): above its top-left corner, else
 * under its first line, flipped to whichever side has room, and always whole between `top` (clear
 * of the top fade) and `bottom` (clear of the dock), `x` 8 px in from the sides. */
export function barSpot(thing: { x: number; y: number; line: number }, bar: { w: number; h: number }, stage: { w: number; top: number; bottom: number }): Point {
  const gap = 8;
  const above = thing.y - bar.h - gap;
  const below = thing.y + thing.line + gap;
  const fitsAbove = above >= stage.top;
  const fitsBelow = below + bar.h <= stage.bottom;
  const y = fitsAbove ? above : fitsBelow ? below : above;
  return {
    x: Math.round(Math.max(gap, Math.min(thing.x, stage.w - bar.w - gap))),
    y: Math.round(Math.max(stage.top, Math.min(y, stage.bottom - bar.h))),
  };
}

/** The hint on an empty Wall ("Paste or drop pictures here…") shows only on a Wall with nothing on
 * it at all (no note, words, zone or picture) and nothing being typed or drawn (audit M2). */
export function wallBare(notes: number, rows: readonly { kind: string }[], typing: boolean): boolean {
  return !notes && !typing && !rows.some((r) => r.kind !== "note");
}

// ---- Delete ----

/** What Delete takes off the wall of a selection: its words and zones (strings) that are still
 * there; never a note (numbers): a note is deleted from its menu, with its confirm. */
export function looseToRemove(selection: Iterable<number | string>, there: (id: string) => boolean): string[] {
  return [...selection].filter((k): k is string => typeof k === "string" && there(k));
}

/** What Delete (or Backspace) takes off the wall from a selection (W5): its words, zones and
 * pictures there, and the rows of its visitors (`visitorRow`: a note of another board on it, taken
 * off this wall, never deleted); the board's own notes never (a note is deleted from its menu,
 * with its confirm). */
export function offTheWall(selection: Iterable<number | string>, there: (id: string) => boolean, visitorRow: (noteId: number) => string | null): string[] {
  const out: string[] = [];
  for (const k of selection) {
    const id = typeof k === "string" ? (there(k) ? k : null) : visitorRow(k);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

// ---- The lasso ----

/** What a lasso takes of a Wall's marks: words it touches (as notes), zones only when it holds
 * them wholly (a lasso drawn inside a zone, over its notes, never takes the zone with them). */
export function lassoLoose(area: Box, words: readonly { id: string; box: Box }[], zones: readonly { id: string; box: Box }[]): string[] {
  return [...words.filter((w) => meets(area, w.box)).map((w) => w.id), ...inside(area, zones)];
}

// ---- Typing them in place ----

/** Words or a zone's name as typed, kept: the spaces and empty lines round them go, those inside
 * stay. */
export const typed = (text: string): string => text.replace(/\r\n?/g, "\n").replace(/^\s*\n/, "").replace(/\s+$/, "");

/** How words being typed end (Enter, Esc, a click away): new ones left empty leave nothing (no
 * step: they never were); new ones with words are added; words there emptied are removed (that
 * is a step: Undo brings them back); words there changed, in their text or their style, are
 * changed; else nothing. */
export type WordsEnd = { do: "nothing" } | { do: "add"; text: string } | { do: "change"; text: string } | { do: "remove" };
export function endWords(was: { id: string | null; text: string; style: WordsStyle }, text: string, style: WordsStyle): WordsEnd {
  const t = typed(text);
  if (was.id == null) return t ? { do: "add", text: t } : { do: "nothing" };
  if (!t) return { do: "remove" };
  return t !== was.text || style.kind !== was.style.kind || style.size !== was.style.size ? { do: "change", text: t } : { do: "nothing" };
}

/** A key pressed while words or a zone's name are typed in place: "end" for the keys that end
 * it (Esc and Ctrl+Enter always; Enter alone ends a heading and a zone's name, and is a new line
 * in an aside or plain words; Shift+Enter is always a new line, Alt+Enter nothing), else null.
 * (A key that is part of a composition, a French dead key's or an IME's, is never one.) */
export type KeyLike = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> & Partial<Pick<KeyboardEvent, "isComposing" | "keyCode">>;
export function typingKey(e: KeyLike, kind: WordsKind | "zone"): "end" | null {
  if (e.isComposing || e.keyCode === 229) return null;
  if (e.key === "Escape") return "end";
  if (e.key !== "Enter" || e.altKey) return null;
  if (e.ctrlKey || e.metaKey) return "end";
  if (e.shiftKey) return kind === "zone" ? "end" : null;
  return kind === "heading" || kind === "zone" ? "end" : null;
}

/** Typing in place on the Wall (words, a zone's name): the keys that end it, a click away (the
 * box losing the keyboard while the window has it; another app in front is no end: it comes back
 * to it), and the box going away with the Wall (a change of place that moves no focus: a
 * notification, a jump), each ending it ONCE with what is written then (audit H1: never lost).
 * (Its end can be told from the page's teardown: the browser blurs a box as it is taken off the
 * page. WallView's `endEdit` changes nothing there and then: its state a moment later.)
 * `read`: what is written now; `node`: the box typed in. The action's own end and its remover. */
export type TypingBox = Pick<EventTarget, "addEventListener" | "removeEventListener">;
export function typingEnds(node: TypingBox, o: { kind: () => WordsKind | "zone"; read: () => string; onEnd: (text: string) => void; windowHasFocus: () => boolean }): { end: () => void; destroy: () => void } {
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    o.onEnd(o.read());
  };
  const key = (ev: Event) => {
    const e = ev as unknown as KeyLike & Pick<Event, "preventDefault" | "stopPropagation">;
    if (typingKey(e, o.kind()) !== "end") return;
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  const blur = () => o.windowHasFocus() && end();
  node.addEventListener("keydown", key);
  node.addEventListener("blur", blur);
  return {
    end,
    destroy() {
      node.removeEventListener("keydown", key);
      node.removeEventListener("blur", blur);
      // (Gone with the Wall, never ended: ended now, with what is written, still there to read.)
      end();
    },
  };
}

/** Pasted text as words: plain, M, as it was written (a link stays its words: nothing is ever
 * fetched); long ones wrap at a width of their own. Null: nothing to put. */
export function pastedWords(text: string): { text: string; style: WordsStyle; w: number } | null {
  const t = typed(text).slice(0, 20_000);
  if (!t) return null;
  const longest = Math.max(...t.split("\n").map((l) => l.length));
  return { text: t, style: { ...WORDS_NEW }, w: longest > 48 ? 360 : 0 };
}

/** Where new words go for a point clicked: the caret on it, its line's middle there. */
export function wordsAt(p: Point, style: WordsStyle): Point {
  const f = wordsFont(style);
  return { x: Math.round(p.x), y: Math.round(p.y - (f.px * f.line) / 2) };
}

// ---- Search ----

/** The words and zone names a Wall holds that match `w` (Search's words, already made plain by
 * its `normalize`), headings and zones first, at most `max`. A words row is found by any of its
 * lines; its hit is its text on one line. */
export function wallHits(items: readonly WallItem[], w: string, normalize: (s: string) => string, keep: (r: WallItem) => boolean, max = 6): { row: WallItem; text: string }[] {
  if (!w) return [];
  const out: { row: WallItem; text: string; rank: number }[] = [];
  for (const r of items) {
    if ((r.kind !== "words" && r.kind !== "zone") || !r.text || !keep(r)) continue;
    const text = r.text.replace(/\s*\n\s*/g, " ").trim();
    if (!text || !normalize(text).includes(w)) continue;
    const head = r.kind === "zone" || wordsStyle(r.style).kind === "heading";
    out.push({ row: r, text, rank: (head ? 0 : 2) + (normalize(text).startsWith(w) ? 0 : 1) });
  }
  return out
    .sort((a, b) => a.rank - b.rank)
    .slice(0, max)
    .map(({ row, text }) => ({ row, text }));
}
