// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tour of writing (« Visite des pages »): five stations on the real page, each beside what it
// names (src/components/page/PageTour*.svelte, mounted at PageView's tour point). Its samples (a
// line to select, a ghost picture) live on the screen only: never saved, never in Undo, the
// person's page left exactly as it was. Its words: i18n/fr-writing.ts.
//
// Here: the stations and their words, and where each goes on the page, as plain geometry (the
// page view's own px, its top left at 0, 0), worked out as a station is reached, never at mount.
import type { Key } from "./i18n.svelte";

/** The five stations, in order. */
export const WRITING_STATIONS = ["write", "blocks", "bar", "pictures", "back"] as const;
export type WritingStation = (typeof WRITING_STATIONS)[number];

/** What a station points at: the writing itself, a sample the tour brings (in memory), or the
 * bar's ‹ Back. */
export type Beside = "writing" | "sample" | "back";

export interface StationWords {
  title: Key;
  /** One sentence or two; its keycaps are placeholders, filled from `caps` (as they're typed:
   * never translated; `keys`: keys named as the app names them, "Ctrl+Shift+E" « Ctrl+Maj+E »). */
  body: Key;
  caps: Readonly<Record<string, string>>;
  keys?: boolean;
}

/** Each station's title and words (English keys; French in fr-writing.ts). */
export const STATION_WORDS: Record<WritingStation, StationWords> = {
  write: {
    title: "Write here",
    body: "Click anywhere and type. Start a line with {h}, {bullet}, {num}, {tick} or {quote} and it becomes a heading, a list, a tick or a quote.",
    caps: { h: "#", bullet: "-", num: "1.", tick: "[]", quote: ">" },
  },
  blocks: {
    title: "Blocks and links",
    body: "The + beside an empty line, or {slash} at the start of one, opens the block menu: headings, lists, toggles, pictures and more. {at} anywhere links another note or board.",
    caps: { slash: "/", at: "@" },
  },
  bar: {
    title: "Bold, colours, links",
    body: "Select some words and a small bar comes: bold, italic, underline, colours and links. On a tick, Make it a task moves it up into the note’s tasks.",
    caps: {},
  },
  pictures: {
    title: "Pictures and files",
    body: "Paste a picture or drop one from File Explorer, right where it belongs. Dobo keeps its own copy, of files too.",
    caps: {},
  },
  back: {
    title: "Back, and back again",
    body: "‹ Back takes you where you were. The note’s dot, or {o}, opens this page again, and Search finds its words.",
    caps: { o: "O" },
  },
};

/** Its last station on a page beside its board, which has no ‹ Back: its ×. */
export const AWAY_WORDS: StationWords = {
  title: "Away, and back again",
  body: "This puts the page away, as the note’s dot does. The dot, or {o}, opens it again, and Search finds its words.",
  caps: { o: "O" },
};

/** What each station points at. */
export const STATION_BESIDE: Record<WritingStation, Beside> = {
  write: "writing",
  blocks: "sample",
  bar: "sample",
  pictures: "sample",
  back: "back",
};

/** The samples' words (t() as they show, so they follow the language): the line the bar's
 * station selects (the Wall tour's own sample words), and the file its picture station drops. */
export const SAMPLE_LINE: Key = "Late-day light, by the glass roof.";
export const SAMPLE_FILE = { name: "Brief.pdf", kb: 240 } as const;

// ---- A station's words with their keycaps ----

/** Where a keycap goes in a station's words, as t() fills them (it never touches these). */
export const CAP_MARK = "⁣";
const capMark = (k: number) => `${CAP_MARK}${k}${CAP_MARK}`;
/** A piece of a station's words: plain words, or a keycap with what is glued after it (a comma,
 * the full stop: kept on its line with it). */
export type Piece = { text: string } | { cap: string; glue: string };

/** The placeholders `{name}` in a station's words, filled with their marks (`fill`), then cut
 * into pieces. `fill` is t() for the language shown. */
export function stationPieces(w: StationWords, fill: (key: Key, params: Record<string, string>) => string, cap: (c: string) => string = (c) => c): Piece[] {
  const names = Object.keys(w.caps);
  const filled = fill(w.body, Object.fromEntries(names.map((k, n) => [k, capMark(n)])));
  const out: Piece[] = [];
  const re = new RegExp(`${CAP_MARK}(\\d+)${CAP_MARK}`, "g");
  let last = 0;
  for (let m = re.exec(filled); m; m = re.exec(filled)) {
    if (m.index > last) out.push({ text: filled.slice(last, m.index) });
    const after = m.index + m[0].length;
    const glue = filled.slice(after).match(new RegExp(`^[^\\s${CAP_MARK}]*`))?.[0] ?? "";
    out.push({ cap: cap(w.caps[names[Number(m[1])]] ?? ""), glue });
    last = after + glue.length;
    re.lastIndex = last;
  }
  if (last < filled.length) out.push({ text: filled.slice(last) });
  return out;
}

// ---- Where things go (the page view's px) ----

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A station's width beside its thing (px): the foot's three buttons and five dots fit in French. */
export const STATION_W = 320;
/** Under this page width (docked, a narrow window) a station is a sheet at the page's foot. */
export const SHEET_BELOW = 640;
/** The widest a sheet is drawn. */
export const SHEET_MAX = 560;
/** Kept from the page's edges (px). */
export const EDGE = 12;
/** Between a station (its tab included) and its thing (px). */
export const GAP = 18;
/** The tab over a station, with its gap: kept on the page too. */
export const TAB_H = 23;
/** Round the thing a station names, its lit window reaches (px). */
export const WIN_PAD = 8;
/** Where the writing's first line is brought to, under the page's bar (px). */
export const WRITING_TOP = 28;
/** A page shorter than this (px) is no room for a station beside its thing: the tour waits for a
 * taller one to start by itself (asked for, it starts all the same, as a sheet). */
export const MIN_PAGE_H = 300;
/** A sample's width beside its station (px); at the page's foot, as wide as the writing. */
export const SAMPLE_W = 340;

/** How the stations are drawn on a page this size: a sheet at its foot (narrow), or a card beside
 * each thing, and how wide. */
export function stationForm(view: { w: number; h: number }): { sheet: boolean; w: number } {
  const sheet = view.w < SHEET_BELOW;
  return { sheet, w: sheet ? Math.max(200, Math.min(SHEET_MAX, view.w - 2 * EDGE)) : STATION_W };
}

export type Side = "right" | "left" | "below" | "above" | "sheet";

/** Where a station goes (its top left), beside `target` in `room`: right of it when that fits
 * (under it first, for a small thing at the page's top: `under`; left of it first, for a thing at
 * the room's right edge: `left`), else under it, else over it, else at the room's foot (a sheet's
 * place, over whatever is there). `h`: the station's height, its tab not counted. */
export function placeStation(target: Box, st: { w: number; h: number }, room: Box, sheet: boolean, under = false, left = false): { x: number; y: number; side: Side } {
  const right = room.x + room.w;
  const foot = room.y + room.h;
  const cx = (x: number) => Math.round(Math.max(room.x, Math.min(right - st.w, x)));
  const cy = (y: number) => Math.round(Math.max(room.y + TAB_H, Math.min(foot - st.h, y)));
  if (sheet) {
    // (At the page's foot; over its thing when that is down there, the page too short to bring
    // it up, and there's room over it.)
    const x = Math.round(room.x + (room.w - st.w) / 2);
    const low = Math.round(Math.max(room.y + TAB_H, foot - st.h));
    const over = Math.round(target.y - GAP - st.h);
    if (target.y + target.h + GAP + TAB_H > low && over >= room.y + TAB_H) return { x, y: over, side: "above" };
    return { x, y: low, side: "sheet" };
  }
  const below = target.y + target.h + GAP + TAB_H;
  if (under && below + st.h <= foot) return { x: cx(target.x), y: Math.round(below), side: "below" };
  // (Left of it, level with its middle, kept in the room.)
  if (left && target.x - GAP - st.w >= room.x) return { x: Math.round(target.x - GAP - st.w), y: cy(target.y + target.h / 2 - st.h / 2), side: "left" };
  if (target.x + target.w + GAP + st.w <= right) return { x: Math.round(target.x + target.w + GAP), y: cy(target.y + TAB_H), side: "right" };
  if (below + st.h <= foot) return { x: cx(target.x), y: Math.round(below), side: "below" };
  const over = target.y - GAP - st.h;
  if (over >= room.y + TAB_H) return { x: cx(target.x), y: Math.round(over), side: "above" };
  return { x: cx(target.x), y: cy(foot - st.h), side: "sheet" };
}

/** The room the stations have: the page view less its edges. */
export const roomOf = (view: { w: number; h: number }): Box => ({ x: EDGE, y: EDGE, w: view.w - 2 * EDGE, h: view.h - 2 * EDGE });

/** Where the page is scrolled to for the stations on the writing: its first line `WRITING_TOP`
 * under the scroller's top, within what the page can scroll. `top`: the writing's top in the
 * scroller's content (px). */
export function scrollFor(top: number, max: number): number {
  return Math.round(Math.max(0, Math.min(max, top - WRITING_TOP)));
}

/** The writing's lit window on the first station: its blocks from the first, as many whole ones
 * as end over `foot` (the first at least, cut there if it must be), reaching `WIN_PAD` round them.
 * `writing`: its box (left, width); `blocks`: each block's top and foot, in order. */
export function writingWindow(writing: Box, blocks: readonly { top: number; bottom: number }[], foot: number, line = 26): Box {
  const top = blocks[0]?.top ?? writing.y;
  let bottom = top + line;
  for (const [k, b] of blocks.entries()) {
    if (b.bottom + WIN_PAD > foot) {
      if (k === 0) bottom = Math.max(top + line, foot - WIN_PAD);
      break;
    }
    bottom = b.bottom;
  }
  return { x: writing.x - WIN_PAD, y: top - WIN_PAD, w: writing.w + 2 * WIN_PAD, h: bottom - top + 2 * WIN_PAD };
}

/** A sample's box: its words start where the writing's do (`writing.x`), its "+" in the room
 * before them (`plus`), as wide as `SAMPLE_W` beside a card or the writing at the page's foot; kept
 * in `room`. `lead`: from its left edge to its words (px). */
export function sampleBox(writing: Box, plus: number, h: number, room: Box, sheet: boolean): { box: Box; lead: number } {
  const pad = 14;
  const x = Math.max(room.x, writing.x - plus - pad);
  const right = Math.min(room.x + room.w, sheet ? writing.x + writing.w + pad : x + SAMPLE_W);
  return { box: { x: Math.round(x), y: Math.round(writing.y - pad), w: Math.round(right - x), h: Math.round(h) }, lead: Math.round(writing.x - x) };
}

// ---- The samples' sizes (px), as they're drawn (PageTourSample.svelte) ----

/** Round a sample's words, inside its paper. */
export const SAMPLE_PAD = 14;
/** A line of the writing (page.css: 16px/26px). */
export const LINE_H = 26;
/** The block menu (BlockMenu.svelte): its padding, border and head, then each of its lines, 6 px
 * under the line it's for. */
export const MENU_HEAD = 42;
export const MENU_LINE = 36;
export const MENU_GAP = 6;
/** Over the selected words, the bar's room (SelectionBar.svelte: 40 px, 8 px over the words). */
export const BAR_ROOM = 48;
/** The sample picture, and the file card under it (page.css: 46 px, 14 px between). */
export const PIC_H = 132;
export const FILE_H = 46;

/** The block menu's lines the sample shows, in order (the first `n`). */
export const MENU_KINDS = ["h1", "bullet", "ticks", "toggle", "quote", "picture"] as const;

/** How many of the block menu's lines its sample shows with `room` px for the whole sample (3 to
 * 6). */
export function menuLines(room: number): number {
  const fixed = 2 * SAMPLE_PAD + LINE_H + MENU_GAP + MENU_HEAD;
  return Math.max(3, Math.min(MENU_KINDS.length, Math.floor((room - fixed) / MENU_LINE)));
}

/** A sample's height: the block menu's (`lines` of it), the selected line's, the picture's. */
export function sampleH(kind: "blocks" | "bar" | "pictures", lines = 4): number {
  if (kind === "blocks") return 2 * SAMPLE_PAD + LINE_H + MENU_GAP + MENU_HEAD + lines * MENU_LINE;
  if (kind === "bar") return 2 * SAMPLE_PAD + BAR_ROOM + LINE_H;
  return 2 * SAMPLE_PAD + PIC_H + 14 + FILE_H;
}

// ---- How it closes ----

/** Why the tour closes: Done, Skip, × or Esc ("done"); something over the page or taking the
 * window (a view, Style, a reminder, the panel hiding: "covered"); the page going ("gone"). */
export type CloseWhy = "done" | "covered" | "gone";

/** Whether a close counts as seen (the tour never starts by itself again): never for a run that
 * never showed; always for one the person closed (Done, Skip, ×, Esc); for one they didn't (a view
 * over the page, the page going), only once they had gone past the first station: a reminder
 * ringing a second after it started leaves it for the next page (the Wall tour's rule). */
export function seenBy(why: CloseWhy, shown: boolean, furthest: number): boolean {
  if (!shown) return false;
  return why === "done" || furthest >= 1;
}

/** How the page's scroll goes back as the tour closes: a glide to where it was, or at once under
 * what covers it (or as the page goes: kept for its next opening). */
export const scrollHome = (why: CloseWhy): "glide" | "cut" => (why === "done" ? "glide" : "cut");
