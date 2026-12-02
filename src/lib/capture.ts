// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a typed line means: its text, a time (French or English: "15h", "demain 9h", "3pm",
// "tomorrow"), a #group naming the note it goes into and an @board naming the board it goes to.
import * as chrono from "chrono-node";
import { findRepeat, firstOccurrence } from "./repeat";
import type { Kind, Note, Place, Repeat, Space } from "./types";
import { noteTitle } from "./names";
import { flatTree, mainBoardName, pathOf } from "./places";

export interface Parsed {
  text: string;
  due: Date | null;
  tag: string | null;
  /** The line ended with "!": a deadline (the reminder rhythm) instead of a plain reminder. */
  deadline: boolean;
  /** "every Monday", "tous les jours"… */
  repeat: Repeat | null;
  /** The @word naming a board (without its "@"), when one did (`board` in parseCapture's
   * options says which words do). */
  board: string | null;
}

const TAG = /(^|\s)#([\p{L}\p{N}_\-·]+)/u;
/** An @word: only at a word's start ("me@site.com" is never one). */
const AT = /(^|\s)@([\p{L}\p{N}_\-·]+)/gu;

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

// French words chrono doesn't know: "midi", "minuit" (never the "midi" of "après-midi") and
// "après-demain" (else read as "demain", a day early).
const fr = chrono.fr.casual.clone();
fr.parsers.push(
  {
    pattern: () => /(?<![\p{L}\p{N}-])(midi|minuit)(?![\p{L}\p{N}])/iu,
    extract: (_c, m) => (m[1].toLowerCase() === "midi" ? { hour: 12, minute: 0 } : { hour: 0, minute: 0 }),
  },
  {
    pattern: () => /(?<![\p{L}\p{N}])apr[eè]s[\s-]?demain(?![\p{L}\p{N}])/iu,
    extract: (c) => {
      const d = new Date(c.refDate);
      d.setDate(d.getDate() + 2);
      return { day: d.getDate(), month: d.getMonth() + 1, year: d.getFullYear() };
    },
  },
);

/** The time a result means. A day without an hour ("tomorrow") is 09:00; a part of the day
 * ("tonight", "ce soir", "this afternoon") keeps the hour it implies, today's even once that hour
 * has passed (then the next full hour). A bare "at 3" (no am/pm, no minutes, no "h") is the
 * afternoon, never 3 in the night. */
function dueOf(r: chrono.ParsedResult, ref: Date): Date {
  const d = r.start.date();
  if (!r.start.isCertain("hour")) {
    if (!/soir|evening|tonight|night|nuit|apr[eè]s-?midi|afternoon/i.test(r.text)) {
      d.setHours(9, 0, 0, 0);
      return d;
    }
    d.setMinutes(0, 0, 0);
    if (/^(?:ce|cet|cette|this)\s|^tonight/i.test(r.text.trim())) {
      const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), d.getHours());
      if (today.getTime() > ref.getTime()) return today;
      const soon = new Date(ref);
      soon.setHours(soon.getHours() + 1, 0, 0, 0);
      return soon;
    }
  } else if (!r.start.isCertain("meridiem") && /(?:^|\s)(?:at|@|à|a)\s*[1-6](?:$|\s)/i.test(r.text)) {
    const h = d.getHours();
    if (h >= 1 && h <= 6) {
      // No day written ("call at 3"): today's afternoon while it's still to come.
      if (!r.start.isCertain("day") && !r.start.isCertain("weekday")) {
        const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), h + 12, d.getMinutes());
        if (today.getTime() <= ref.getTime()) today.setDate(today.getDate() + 1);
        return today;
      }
      d.setHours(h + 12);
    }
  }
  return d;
}

function bestTime(text: string, ref: Date): chrono.ParsedResult | null {
  const opts = { forwardDate: true };
  const found = [...fr.parse(text, ref, opts), ...chrono.en.parse(text, ref, opts)];
  // Bare numbers ("2 bags") are not times.
  const real = found.filter((r) => /[a-zà-ÿ:]/i.test(r.text));
  if (!real.length) return null;
  return real.sort((a, b) => b.text.length - a.text.length)[0];
}

/** `tags: false` (a line added in a note itself): a #word stays in the text. `board`: which
 * @words name a board (the first that does is taken out of the text; any other stays as it is
 * written, never lost); left out, every "@" stays text. */
export function parseCapture(raw: string, kind: Kind, ref = new Date(), { tags = true, board }: { tags?: boolean; board?: (word: string) => boolean } = {}): Parsed {
  let text = raw;
  let tag: string | null = null;
  const m = tags ? text.match(TAG) : null;
  if (m) {
    tag = m[2];
    text = text.replace(m[0], m[1]);
  }
  // (Before the time: an "@" also reads as "at" there.)
  let at: string | null = null;
  if (tags && board) {
    for (const a of text.matchAll(AT)) {
      if (!board(a[2])) continue;
      at = a[2];
      text = text.slice(0, a.index) + a[1] + text.slice(a.index + a[0].length);
      break;
    }
  }
  let due: Date | null = null;
  let deadline = false;
  let repeat: Repeat | null = null;
  if (kind === "task") {
    const bang = text.match(/\s*!\s*$/);
    if (bang && text.trim().length > 1) {
      deadline = true;
      text = text.slice(0, bang.index);
    }
    const rep = findRepeat(text);
    if (rep) {
      repeat = rep.rule;
      text = text.slice(0, rep.index) + " " + text.slice(rep.index + rep.length);
    }
    const r = bestTime(text, ref);
    if (r) {
      due = dueOf(r, ref);
      text = text.slice(0, r.index) + text.slice(r.index + r.text.length);
      // Leftover joining words: "Call Chanel à" / "Call Chanel at" (or the whole line: "le").
      text = text.replace(/(^|\s+)(à|a|at|le|on|pour|for)\s*$/i, "");
    }
    if (repeat) {
      // The first occurrence, at the time typed (else 09:00).
      const h = due ? due.getHours() : 9;
      const m = due ? due.getMinutes() : 0;
      due = firstOccurrence(repeat, h, m, ref);
      if (repeat.freq === "week" && !repeat.days?.length) repeat = { ...repeat, days: [due.getDay()] };
      if (repeat.freq === "month" && !repeat.monthday) repeat = { ...repeat, monthday: due.getDate() };
    }
  }
  text = text.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim().replace(/[,;:]$/, "").trim();
  return { text, due, tag, deadline, repeat, board: at };
}

export interface FoundDate {
  index: number;
  length: number;
  due: Date;
  /** Clear enough to set by itself ("demain 9h", "lundi 14h30", "tomorrow 3pm"). */
  certain: boolean;
}

/** A date or time written inside a line (smart dates in notes); the text is left as it is. */
export function findDate(text: string, ref = new Date()): FoundDate | null {
  const r = bestTime(text, ref);
  if (!r) return null;
  const d = dueOf(r, ref);
  const hour = r.start.isCertain("hour");
  const day = r.start.isCertain("day") || r.start.isCertain("weekday") || /\b(demain|tomorrow|today|aujourd|ce soir|tonight)/i.test(r.text);
  return { index: r.index, length: r.text.length, due: d, certain: hour && day };
}

/** The note a #tag names: its whole name first, then a name starting with it, then one containing
 * it (case, accents, spaces and punctuation ignored); at each of those, a note on the board open
 * (`here`) first, then one of `space` (the one new lines go to), then the others. A note is known
 * by its name underneath and by the name it shows ("Inbox" is also "À trier" in French). */
export function findNoteForTag(tag: string, notes: Note[], space?: Space, here?: (n: Note) => boolean): Note | null {
  const t = normalize(tag);
  if (!t) return null;
  // (In the board's order, as the notes are read at start and as the # list shows them: after a
  // card is dragged the list in memory keeps its old order.)
  const live = notes.filter((n) => !n.archived).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const tier = (n: Note) => (here?.(n) ? 0 : !space || n.space === space ? 1 : 2);
  const ordered = [0, 1, 2].flatMap((k) => live.filter((n) => tier(n) === k));
  const names = (n: Note) => [normalize(n.title), normalize(noteTitle(n))];
  return (
    ordered.find((n) => names(n).some((x) => x === t)) ??
    ordered.find((n) => names(n).some((x) => x.startsWith(t))) ??
    ordered.find((n) => names(n).some((x) => x.includes(t))) ??
    null
  );
}

// ---- # suggestions while typing ----

/** The #tag that names a note whole, in the words it shows: "Runway · Grand Palais" →
 * "runway-grand-palais" (letters and digits kept, accents too; anything else joins with "-").
 * findNoteForTag finds that same note from it (a whole-name match comes first). Empty when the
 * name has no letter or digit at all. */
export function tagOf(n: { title: string }): string {
  return noteTitle(n)
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** The #word (or @word: `sigil`) being typed at the caret: where its "#" is, where it ends, and
 * what follows the "#" so far. Null when the caret isn't in one (a "#" counts at the start or
 * after a space). */
export function tagAt(text: string, caret: number, sigil: "#" | "@" = "#"): { start: number; end: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = before.match(sigil === "#" ? /(^|\s)#([\p{L}\p{N}_\-·]*)$/u : /(^|\s)@([\p{L}\p{N}_\-·]*)$/u);
  if (!m) return null;
  const start = caret - m[2].length - 1;
  // (The word goes on after the caret too, up to the next space.)
  const rest = text.slice(caret).match(/^[\p{L}\p{N}_\-·]*/u)?.[0] ?? "";
  return { start, end: caret + rest.length, query: m[2] };
}

/** The notes a #word being typed may mean, best first: the same order as findNoteForTag (whole
 * name, starts with, contains; at each, the open board's notes (`here`), then `space`'s), then
 * the board's order. A bare "#" offers every note. Notes whose tag would name another one (the
 * same name twice) show once. */
export function suggestNotes(query: string, notes: Note[], space: Space, limit = 6, here?: (n: Note) => boolean): Note[] {
  const q = normalize(query);
  const live = notes.filter((n) => !n.archived && tagOf(n));
  const names = (n: Note) => [normalize(n.title), normalize(noteTitle(n))];
  const rank = (n: Note): number => {
    if (!q) return n.title === "Inbox" ? 3 : 2;
    const ns = names(n);
    return ns.some((x) => x === q) ? 0 : ns.some((x) => x.startsWith(q)) ? 1 : ns.some((x) => x.includes(q)) ? 2 : -1;
  };
  const seen = new Set<string>();
  return live
    .map((n) => ({ n, r: rank(n) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || Number(!!here?.(b.n)) - Number(!!here?.(a.n)) || Number(b.n.space === space) - Number(a.n.space === space) || a.n.sort - b.n.sort || a.n.id - b.n.id)
    .map((x) => x.n)
    .filter((n) => {
      const k = normalize(tagOf(n));
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

/** The text with the #word at `at` replaced by the note's tag and one space after it; and where
 * the caret goes (after that space). */
export function completeTag(text: string, at: { start: number; end: number }, n: { title: string }): { text: string; caret: number } {
  return completeWith(text, at, `#${tagOf(n)}`);
}

/** The same for an @word: the board's tag ("@beta-studio"). */
export function completeBoard(text: string, at: { start: number; end: number }, r: Pick<BoardRef, "name">): { text: string; caret: number } {
  return completeWith(text, at, `@${boardTag(r)}`);
}

function completeWith(text: string, at: { start: number; end: number }, tag: string): { text: string; caret: number } {
  const after = text.slice(at.end);
  const glue = after.startsWith(" ") ? "" : " ";
  return { text: text.slice(0, at.start) + tag + glue + after, caret: at.start + tag.length + 1 };
}

export function titleFromTag(tag: string): string {
  const words = tag.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ---- @board ----
// "@website" sends the line to a board: "@website #acme" into the note "acme" there (made there
// when it has none), "@website" alone into a new note there, titled with the line's words. Only
// while the space shown has boards besides its main one; an @word that names no board stays in
// the text as it is written (an e-mail address never names one: "@" counts only at a word's
// start). Folders hold no notes: never a target.

/** A board an @word can name: a space's main board (`id` null) or one of its boards. */
export interface BoardRef {
  id: number | null;
  space: Space;
  /** As shown: a board's own name; a main board's, its space's ("Work" / « Travail »). */
  name: string;
  /** Its path without itself: the main board's name, then the folders above it, top first
   * (empty for a main board). */
  up: string[];
  /** The folders above it, then itself, top first (none for a main board). */
  ids: number[];
}

/** The names a board is known by: its own; a main board's, as shown and in English (as the
 * Inbox is "Inbox" underneath). */
const refNames = (r: BoardRef): string[] => [normalize(r.name), ...(r.id == null ? [normalize(r.space === "work" ? "Work" : "Personal")] : [])];

/** Every board an @word can name, `spaces` in that order: each one's main board, then its boards
 * in the tree's order (`shown`: the places this version shows). */
export function boardRefs(places: readonly Place[], spaces: readonly Space[], shown?: ReadonlySet<number>): BoardRef[] {
  const out: BoardRef[] = [];
  for (const space of spaces) {
    const main = mainBoardName(space);
    out.push({ id: null, space, name: main, up: [], ids: [] });
    for (const { place } of flatTree(places, space)) {
      if (place.kind !== "board" || (shown && !shown.has(place.id))) continue;
      const path = pathOf(places, place.id);
      out.push({ id: place.id, space, name: place.name, up: [main, ...path.slice(0, -1).map((p) => p.name)], ids: path.map((p) => p.id) });
    }
  }
  return out;
}

/** Where the line is typed from: the space new lines go to, and the board or folder open in
 * `openSpace` (the folders above it, then itself; empty: its main board). */
export interface Near {
  space: Space;
  openSpace: Space;
  open: number[];
}

/** The tag an @word completes to: the board's name, as a #tag is a note's ("Beta Studio" →
 * "beta-studio"). */
export const boardTag = (r: Pick<BoardRef, "name">): string =>
  r.name
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

/** How close a board is to the place open: the parts of their paths they share from the top;
 * the open board itself, or a board inside the open folder, before anything beside it. */
function closeness(r: BoardRef, near: Near): number {
  if (r.space !== near.openSpace) return -1;
  let k = 0;
  while (k < r.ids.length && k < near.open.length && r.ids[k] === near.open[k]) k++;
  return k === near.open.length ? 1000 + k : k;
}

const isOpen = (r: BoardRef, near: Near): boolean => r.space === near.openSpace && r.ids.length === near.open.length && r.ids.every((id, i) => id === near.open[i]);

/** The boards an @word may mean, best first: its whole name, then a name starting with it, then
 * one containing it (case, accents, spaces and punctuation ignored, as #); at each, the space
 * new lines go to first, then the open board and the boards inside the open folder, then the
 * closest to it, then the shortest path, then the tree's order. Two boards of the same name both
 * show (their paths tell them apart). A bare "@" offers the open board first, then every board
 * in the tree's order. */
export function suggestBoards(query: string, refs: readonly BoardRef[], near: Near, limit = Infinity): BoardRef[] {
  const q = normalize(query);
  const rank = (r: BoardRef): number => {
    if (!q) return 0;
    const ns = refNames(r);
    return ns.some((x) => x === q) ? 0 : ns.some((x) => x.startsWith(q)) ? 1 : ns.some((x) => x.includes(q)) ? 2 : -1;
  };
  return refs
    .map((r, i) => ({ r, i, k: rank(r) }))
    // (A name with no letter or digit has no tag to write: never offered.)
    .filter((x) => x.k >= 0 && !!boardTag(x.r))
    .sort((a, b) => {
      if (a.k !== b.k) return a.k - b.k;
      if (!q) return Number(isOpen(b.r, near)) - Number(isOpen(a.r, near)) || a.i - b.i;
      return Number(b.r.space === near.space) - Number(a.r.space === near.space) || closeness(b.r, near) - closeness(a.r, near) || a.r.ids.length - b.r.ids.length || a.i - b.i;
    })
    .slice(0, limit)
    .map((x) => x.r);
}

/** The board an @word names typed without picking from the list: only one whose whole name it is
 * (its name or its tag, "beta-studio"; capitals, accents and punctuation ignored; a main board by
 * its space's name, as shown or in English), never one it merely starts or is inside, so an
 * @handle in a to-do stays as written. Several of that name: the list's order (the space new
 * lines go to, the closest to the place open, the shortest path). Null: none (the word stays
 * text, and the line goes where it would without it). */
export function findBoard(word: string, refs: readonly BoardRef[], near: Near): BoardRef | null {
  const w = normalize(word);
  if (!w) return null;
  return suggestBoards(word, refs.filter((r) => refNames(r).includes(w)), near, 1)[0] ?? null;
}

/** Space completes an @word to the board lit in the list only when the word clearly starts that
 * board's name (two letters or more): an @handle that merely sits inside a name ("@son" in
 * "Personal") stays as typed; Up / Down still choose any board. */
export function spaceCompletes(query: string, r: BoardRef): boolean {
  const q = normalize(query);
  return q.length >= 2 && refNames(r).some((x) => x.startsWith(q));
}

/** The same board (a main board is its space's). */
export const sameBoard = (a: Pick<BoardRef, "id" | "space">, b: Pick<BoardRef, "id" | "space">): boolean => a.id === b.id && (a.id != null || a.space === b.space);
