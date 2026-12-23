// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a typed line means: its text, a time (French or English: "15h", "demain 9h", "3pm",
// "tomorrow"), a #group naming the note it goes into and an @board naming the board it goes to.
import * as chrono from "chrono-node";
import { findRepeat, findTwoParts, firstOccurrence } from "./repeat";
import type { Kind, Note, Place, Repeat, Space } from "./types";
import { noteTitle } from "./names";
import { flatTree, mainBoardName, pathOf } from "./places";
import { defaultHm } from "./calendar";
import { i18n } from "./i18n.svelte";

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
  /** Its time names a day ("Friday 3pm", "tomorrow"), not an hour alone ("3pm") nor a part of
   * the day alone ("tonight", "this evening", « ce soir »): the Calendar's "+ Add on Thursday"
   * keeps a day typed, and puts an hour alone (or a part of the day) on its own day. */
  dayTyped?: boolean;
  /** A part of the day typed with no day ("tonight", "this evening", « ce soir », « cet
   * après-midi », an hour with it or not): the time of day it means (minutes in the day), today's
   * passed or not ("+ Add on Thursday": that hour on Thursday). */
  partHm?: number;
  /** Where in the line its time and its repeat are written, [start, end) in the line as typed:
   * marked under the words while they are typed. A day and its hour said apart are two. */
  marks?: [number, number][];
}

/** Words of a line kept as words (a time turned down where it was typed): where they are in it,
 * [start, end). Each follows its words while the line is changed round them (`shiftKept`). */
export type KeptRange = readonly [number, number];
/** A block of private-use letters the line holds none of: a kept range's letters are masked with
 * its letter `i`, read as nothing, then given back (a line that uses them keeps its own). */
function maskBase(raw: string): number | null {
  for (let base = 0xe000; base + 0xff <= 0xf8ff; base += 0x100) if (![...raw].some((c) => c.charCodeAt(0) >= base && c.charCodeAt(0) <= base + 0xff)) return base;
  return null;
}
function hide(raw: string, keep: readonly KeptRange[], base: number): string {
  let out = raw;
  keep.forEach(([a, b], i) => {
    if (i > 0xff || a < 0 || b > raw.length || b <= a) return;
    out = out.slice(0, a) + String.fromCharCode(base + i).repeat(b - a) + out.slice(b);
  });
  return out;
}
/** The words `hide` kept, back where they were. */
function unhide(text: string, raw: string, keep: readonly KeptRange[], base: number): string {
  return text.replace(/([\ue000-\uf8ff])\1*/g, (r, c: string) => {
    const code = c.charCodeAt(0);
    const k = code >= base && code <= base + 0xff ? keep[code - base] : undefined;
    return k ? raw.slice(k[0], k[1]) : r;
  });
}
/** Kept ranges moved with their words as the line changes from `was` to `now` (one edit: what
 * is the same at both ends stays). A range the edit touches, or that no longer stands as words of
 * its own, is let go: changed or deleted, its words are read again. */
export function shiftKept(was: string, now: string, keep: readonly KeptRange[]): KeptRange[] {
  if (was === now || !keep.length) return [...keep];
  let p = 0;
  while (p < was.length && p < now.length && was[p] === now[p]) p++;
  let e = 0;
  while (e < was.length - p && e < now.length - p && was[was.length - 1 - e] === now[now.length - 1 - e]) e++;
  const end = was.length - e;
  const by = now.length - was.length;
  const word = (c: string | undefined) => c != null && /[\p{L}\p{N}]/u.test(c);
  return keep.flatMap(([a, b]): KeptRange[] => {
    const r: KeptRange | null = b <= p ? [a, b] : a >= end ? [a + by, b + by] : null;
    if (!r || word(now[r[0] - 1]) || word(now[r[1]]) || now.slice(r[0], r[1]) !== was.slice(a, b)) return [];
    return [r];
  });
}

/** Words that name a day though chrono doesn't call it certain. */
const DAY_WORDS = /\b(demain|tomorrow|today|aujourd|ce soir|tonight)/i;
/** A part of the day with no day of its own ("tonight", "this evening", « ce soir »…), as a time
 * found starts (`dueOf` reads them as today's). */
const PART_OF_DAY = /^(?:tonight|this\s+(?:morning|afternoon|evening|night)|ce\s+(?:soir|matin)|cet\s+apr[eè]s-?midi|cette\s+(?:nuit|apr[eè]s-?midi|soir[ée]e|matin[ée]e)|(?:en|dans\s+la)\s+(?:soir[ée]e|matin[ée]e))(?![\p{L}\p{N}])/iu;
/** A part of the day that is today's ("this morning", « ce soir », « en soirée »). */
const THIS_PART = /^(?:(?:ce|cet|cette|this|en|dans\s+la)\s|tonight)/i;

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

/** The day, month and year of `d`, as a parser's known values. */
const dayParts = (d: Date) => ({ day: d.getDate(), month: d.getMonth() + 1, year: d.getFullYear() });

/** The next date (today or later) that is the `n`th of its month: « le 24 », "the 24th". */
function nextMonthday(ref: Date, n: number): Date {
  const d = new Date(ref.getFullYear(), ref.getMonth(), 1, 12);
  if (ref.getDate() > n) d.setMonth(d.getMonth() + 1);
  // (A month without that day, "the 31st" in November: the next month that has it.)
  for (let i = 0; i < 12 && new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() < n; i++) d.setMonth(d.getMonth() + 1);
  d.setDate(n);
  return d;
}

/** What may follow « le 24 » / "the 24th" for it to be a date: the line's end, a stop (not a
 * date's "/" or "." with a digit after it: « le 15/01 » is chrono's or nothing), an hour, or a
 * word that goes with a date (« à », "at", a part of the day). Before any other word it is an
 * ordinal ("the 3rd chapter", « le 2 kilos », « le 1er prix »). (Last fix round, times H2, M1.) */
const DATE_ENDS = String.raw`(?=\s*(?:$|[,;!?)•]|\.(?!\d)|:(?!\d)|\d|(?:[àa@]|at|vers|d[èe]s|avant|by|before|matin|midi|soir|nuit|apr[eè]s-midi|au\s+(?:matin|soir)|au\s+plus\s+tard|at\s+the\s+latest|morning|noon|afternoon|evening|night)(?![\p{L}\p{N}])))`;

/** "in 1h30" / « dans 1h30 » (also "in 2h", « dans 1 h 30 »): that long from now. (Fix B, time M7.)
 * A word's "-in" is no "in": "Check-in 14h". (Last fix round, times L5.) */
const inHours = {
  pattern: () => /(?<![\p{L}\p{N}-])(?:dans|in)\s+(\d{1,2})\s*h(?:\s*([0-5]\d)(?:\s*min)?)?(?![\p{L}\p{N}])/iu,
  extract: (c: chrono.ParsingContext, m: RegExpMatchArray) => {
    const d = new Date(c.refDate.getTime() + (Number(m[1]) * 60 + Number(m[2] ?? 0)) * 60000);
    return { ...dayParts(d), hour: d.getHours(), minute: d.getMinutes() };
  },
};

// French words chrono doesn't know: "midi", "minuit" (never the "midi" of "après-midi"),
// "après-demain" (else read as "demain", a day early), « le 24 » (the next 24th) and « dans 1h30 ».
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
      return dayParts(d);
    },
  },
  {
    // (With its hour, « le 15 à 14h »: chrono alone reads "15 à 14h" as from 15h to 14h.)
    pattern: () => new RegExp(String.raw`(?<![\p{L}\p{N}])le\s+(1er|[1-9]|[12]\d|3[01])(?!\d)(?:\s+(?:[àa]\s+)?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))(?![\p{L}\p{N}])|${DATE_ENDS})`, "iu"),
    extract: (c, m) => {
      const day = dayParts(nextMonthday(c.refDate, Number(m[1].replace(/er$/i, ""))));
      return m[2] ? { ...day, hour: Number(m[2]), minute: Number(m[3] ?? m[4] ?? 0) } : day;
    },
  },
  {
    // « cette soirée », « dans la matinée », « en soirée »: the part of the day, taken whole
    // (chrono reads « soir » / « matin » inside the word, leaving « ée »). (Last fix round, times M5.)
    pattern: () => /(?<![\p{L}\p{N}])(?:cette|dans\s+la|en)\s+(soir|matin)[ée]e(?![\p{L}\p{N}])/iu,
    extract: (c, m) => c.createParsingComponents().imply("hour", m[1].toLowerCase() === "soir" ? 19 : 9),
  },
  inHours,
);
// (First: on a tie with chrono's own reading of « de 10h », this one is kept.)
fr.parsers.unshift(
  {
    // « 3h du matin », « 8h du soir », « 3h de l'après-midi » (chrono takes « matin » alone, longer
    // than « 3h »), and « de 10h » (chrono reads « in 10 hours »). (Fix B.)
    pattern: () => /(?<![\p{L}\p{N}])(de\s+)?([01]?\d|2[0-3])h([0-5]\d)?(?:\s+(du\s+matin|du\s+soir|de\s+l'apr[eè]s-?midi))?(?![\p{L}\p{N}'])/iu,
    extract: (_c, m) => {
      if (!m[1] && !m[4]) return null;
      const h = Number(m[2]);
      const pm = m[4] && !/matin/i.test(m[4]) && h < 12;
      return { hour: pm ? h + 12 : h, minute: Number(m[3] ?? 0) };
    },
  },
);
// The same in English: "day after tomorrow" (else read as "tomorrow"), "the 24th" and "in 1h30".
const en = chrono.en.casual.clone();
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const NUMBERS = ["", "one", "two", "three", "four", "five", "six"];
// (First: on a tie with chrono's own reading, this one is kept.)
en.parsers.unshift({
  // "A week from Friday", "a week today", "2 days before Friday", "the day before Friday": counted
  // from the coming one, and never a day gone by (chrono counts from the Friday nearest). Not "10
  // days from Friday" (how long, starting then), nor a week or more before one (gone by already):
  // said in the pattern, as chrono tries again from the next letter on when nothing is given back.
  pattern: () => /(?<![\p{L}\p{N}.,-])(?<!for\s+)(?!(?:\d{2}|[07-9])\s+days?\s+before|\S+\s+(?:week|month|year)s?\s+before|(?!an?\s|one\s)\S+\s+days?\s+from\s+(?!today)|the\s+(?:week|month|year))(the|an?|one|two|three|four|five|six|\d{1,2})\s+(day|week|month|year)s?\s+(?:(from|before|after)\s+(?:(mon|tue|wed|thu|fri|sat|sun)(?:s|nes|rs|ur)?(?:day)?|(today|tomorrow))|(today|tomorrow))(?![\p{L}\p{N}])(?!\s+(?:to|until|till)\s|\s+\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3})/iu,
  extract: (c, m) => {
    const word = m[1].toLowerCase();
    // ("The day after tomorrow" is read below.)
    if (word === "the" && (m[5] || m[6])) return null;
    const unit = m[2].toLowerCase();
    if (m[6] && unit === "day") return null;
    const n = /^\d/.test(word) ? Number(word) : Math.max(1, NUMBERS.indexOf(word));
    const on = n * (m[3]?.toLowerCase() === "before" ? -1 : 1);
    const add = (d: Date) => {
      if (unit === "month") d.setMonth(d.getMonth() + on);
      else if (unit === "year") d.setFullYear(d.getFullYear() + on);
      else d.setDate(d.getDate() + on * (unit === "week" ? 7 : 1));
    };
    const today = new Date(c.refDate.getFullYear(), c.refDate.getMonth(), c.refDate.getDate(), 12);
    const d = new Date(today);
    const near = (m[5] ?? m[6])?.toLowerCase();
    if (near) {
      if (near === "tomorrow") d.setDate(d.getDate() + 1);
      add(d);
    } else {
      d.setDate(d.getDate() + (((WEEKDAYS.indexOf(m[4].toLowerCase()) - d.getDay() + 7) % 7) || 7));
      add(d);
      // (Gone by: before the next one.)
      if (d < today) d.setDate(d.getDate() + 7);
    }
    return d < today ? null : dayParts(d);
  },
});
en.parsers.push(
  {
    pattern: () => /(?<![\p{L}\p{N}])(?:the\s+)?day\s+after\s+tomorrow(?![\p{L}\p{N}])/iu,
    extract: (c) => {
      const d = new Date(c.refDate);
      d.setDate(d.getDate() + 2);
      return dayParts(d);
    },
  },
  {
    // ("On the 3rd" always; "the 3rd" only as a date ends: "the 3rd chapter" is no date.)
    pattern: () => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:on\s+the\s+([1-9]|[12]\d|3[01])(?:st|nd|rd|th)(?![\p{L}\p{N}])|the\s+([1-9]|[12]\d|3[01])(?:st|nd|rd|th)${DATE_ENDS})`, "iu"),
    extract: (c, m) => dayParts(nextMonthday(c.refDate, Number(m[1] ?? m[2]))),
  },
  inHours,
);

/** The hour a part of the day means, the same in both languages (owner's call, fix B): the
 * morning 09:00, the afternoon 15:00, the evening, tonight and the night 19:00 (Later…'s "This
 * evening" with My day's usual end); noon / « midi » is 12:00 by itself. Null: not a part. */
function partHour(text: string): number | null {
  const k = partKind(text);
  return k === "night" || k === "evening" ? 19 : k === "afternoon" ? 15 : k === "morning" ? 9 : null;
}

type PartKind = "morning" | "noon" | "afternoon" | "evening" | "night";
/** The part of the day words say ("tonight" and « nuit » are the night, « soir » the evening). */
function partKind(text: string): PartKind | null {
  // ("Tonight" is « ce soir »: the evening's clock; the night's is "night", "at night", « nuit ».
  // Owner, release 1.5.7 audit 2, times M2.)
  if (/(?<![\p{L}])(?:night|nuit)(?![\p{L}])/iu.test(text)) return "night";
  if (/\b(?:evening|tonight)\b|soir/i.test(text)) return "evening";
  if (/apr[eè]s[\s-]?midi|afternoon/i.test(text)) return "afternoon";
  if (/morning|matin/i.test(text)) return "morning";
  if (/\b(?:noon|midday)\b|(?<![\p{L}-])midi(?![\p{L}])/iu.test(text)) return "noon";
  return null;
}
/** The hour as written in a time's words, no am or pm said ("at 2", « à 3h », "10:30", « vers
 * 10h30 », « 0h30 »): the last such number; null when there is none or it is told (« 3h du matin »). */
function writtenHour(text: string): number | null {
  if (/\d\s*[ap]\.?m\b|(?:du\s+(?:matin|soir)|de\s+l['’]apr[eè]s[\s-]?midi)(?![\p{L}])/iu.test(text)) return null;
  const all = [...text.matchAll(/(?<![\p{L}\p{N}:\/.])(\d{1,2})(?=\s*h|:[0-5]\d|(?![\p{L}\p{N}\/:]|\.\d))/giu)];
  return all.length ? Number(all[all.length - 1][1]) : null;
}
/** A bare hour said with a part of the day, on that part's clock: one rule in English and French
 * (owner, 2026-12-21; release 1.5.7 audits, times H3, H4, M3, then M2, M3, M8). The morning keeps
 * it as written (on the 12-hour clock too: "every morning at 6" is 06:00). Noon: 1 to 6 are the
 * afternoon's ("every noon at 1" is 13:00). The afternoon and the evening ("tonight", « ce soir »):
 * 1 to 11 are theirs ("this afternoon at 7" 19:00, "tonight at 5" 17:00). The night ("night", "at
 * night", « nuit »): 1 to 5 are the small hours after it ("every night at 2" is 02:00), 6 to 11
 * the evening's. "Midnight" / « minuit », 12 or 0 (« ce soir à 0h30 ») after an evening or a night
 * is the midnight after it. `next`: the day after the part's. Null: nothing to change. */
function onPartClock(kind: PartKind | null, said: string, certainHour: boolean): { h: number; next: boolean } | null {
  if (!kind) return null;
  const late = kind === "evening" || kind === "night";
  if (late && /midnight|minuit/i.test(said)) return { h: 0, next: true };
  if (!certainHour) return null;
  const n = writtenHour(said);
  if (n == null || n > 12 || (n < 1 && !late)) return null;
  if (kind === "morning") return { h: n, next: false };
  if (kind === "noon") return { h: n <= 6 ? n + 12 : n, next: false };
  if (kind === "afternoon") return { h: n < 12 ? n + 12 : n, next: false };
  if (n === 12 || n === 0) return { h: 0, next: true };
  if (kind === "night" && n <= 5) return { h: n, next: true };
  return { h: n + 12, next: false };
}
/** Results already put on a part's clock: the 12-hour clock's afternoon never moves them again. */
const onClock = new WeakSet<object>();
/** Where a part's clock puts a time: on the part's day (`day`, the day after for `next`) when a
 * day is said ("Friday night at 1" is Saturday 01:00); else the coming one ("tonight at
 * midnight", « cette nuit à 3h », "at 3 at night": never one gone by, never a day late). */
function onDay(fx: { h: number; next: boolean }, minutes: number, day: Date | null, ref: Date): Date {
  if (day) return new Date(day.getFullYear(), day.getMonth(), day.getDate() + (fx.next ? 1 : 0), fx.h, minutes);
  const to = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), fx.h, minutes);
  if (to.getTime() <= ref.getTime()) to.setDate(to.getDate() + 1);
  return to;
}
/** A result says its day ("Friday", "tomorrow", « le 24 »), not only a part of today ("tonight",
 * « cette nuit », whose day chrono may call certain). */
const saysDay = (r: chrono.ParsedResult, text = r.text) => (r.start.isCertain("day") || r.start.isCertain("weekday")) && !THIS_PART.test(text.trim());
/** A chrono result's hour put on a part of the day's clock (`onPartClock`, `onDay`). */
function toPartClock(r: chrono.ParsedResult, kind: PartKind | null, said: string, ref: Date): void {
  const fx = onPartClock(kind, said, r.start.isCertain("hour"));
  if (!fx) return;
  const d = r.start.date();
  const to = onDay(fx, d.getMinutes(), saysDay(r) ? d : null, ref);
  const s = r.start as unknown as { assign(k: string, v: number): void; imply(k: string, v: number): void; isCertain(k: string): boolean };
  const put = (k: string, v: number) => (s.isCertain(k) ? s.assign(k, v) : s.imply(k, v));
  put("year", to.getFullYear());
  put("month", to.getMonth() + 1);
  put("day", to.getDate());
  put("meridiem", to.getHours() >= 12 ? 1 : 0);
  s.assign("hour", to.getHours());
  s.assign("minute", to.getMinutes());
  onClock.add(r);
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** A time found in a line: chrono's result, and where it is and what it says in the line as
 * read (`text`: a leading "a" glued to the word before it left out; see `bestTime`). */
interface Found {
  r: chrono.ParsedResult;
  index: number;
  text: string;
}

/** The time a result means. A day without an hour ("tomorrow") is 09:00, today the next whole
 * hour once 09:00 has passed (as the When card's `defaultHm`: never born late). A part of the day
 * ("tonight", "ce soir", "this afternoon") is `partHour`'s, today's even once that hour has passed
 * (then the next full hour); a morning is a day's 09:00. A bare "at 3" or "at 4:30" (no am/pm, no
 * "h") is read on the clock Dobo shows (owner's call, 2026-12-06): on the 24-hour clock as
 * written (03:00, 04:30); on the 12-hour clock the afternoon, never 3 in the night. An hour said
 * with a part of the day is on that part's clock (`onPartClock`). */
function dueOf(f: Found, ref: Date): Date {
  const d = dueOfRaw(f, ref);
  const fx = onPartClock(partKind(f.text), f.text, f.r.start.isCertain("hour"));
  if (!fx) return d;
  const day = saysDay(f.r, f.text);
  if (day && !fx.next && d.getHours() === fx.h) return d;
  return onDay(fx, d.getMinutes(), day ? d : null, ref);
}
function dueOfRaw({ r, text }: Found, ref: Date): Date {
  const d = r.start.date();
  // (« À minuit »: chrono's French knows the coming midnight but doesn't call its hour certain.)
  if (!r.start.isCertain("hour") && /(?<![\p{L}])(?:minuit|midnight)(?![\p{L}])/iu.test(text)) {
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (!r.start.isCertain("hour")) {
    const part = partHour(text);
    // "This morning" / « ce matin » before 09:00: today's, the same in both languages (chrono's
    // own morning has passed by then). After it: tomorrow's. (Last fix round, times M3.)
    if (part === 9 && THIS_PART.test(text.trim())) {
      const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 9);
      if (today.getTime() <= ref.getTime()) today.setDate(today.getDate() + 1);
      return today;
    }
    if (part == null || part === 9) {
      const [h, m] = (sameDay(d, ref) ? defaultHm(d, ref) : "09:00").split(":").map(Number);
      d.setHours(h, m, 0, 0);
      return d;
    }
    d.setHours(part, 0, 0, 0);
    if (THIS_PART.test(text.trim())) {
      const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), part);
      if (today.getTime() > ref.getTime()) return today;
      const soon = new Date(ref);
      soon.setHours(soon.getHours() + 1, 0, 0, 0);
      return soon;
    }
  } else if (i18n.hour12 && !r.start.isCertain("meridiem") && !onClock.has(r) && partKind(text) !== "morning" && /(?:^|\s)(?:at|@|à|a|around|about|by|after|vers|d[èe]s)\s*[1-6](?::[0-5]\d)?(?:$|\s)/i.test(text)) {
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
  // « Le 9 à 8h », "the 9th 8am" typed on the 9th after 08:00: the next month's 9th, never born
  // late (as « mercredi 8h » typed on a Wednesday is next week's). (Last fix round, times L1.)
  const md = r.start.isCertain("hour") && sameDay(d, ref) && d.getTime() <= ref.getTime() ? text.trim().match(/^(?:on\s+)?(?:the|le)\s+(\d{1,2})/i) : null;
  if (md && Number(md[1]) === d.getDate()) {
    const next = nextMonthday(new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + 1), d.getDate());
    next.setHours(d.getHours(), d.getMinutes(), 0, 0);
    return next;
  }
  return d;
}

/** The line as the time parsers read it, and where each of its characters was in the line
 * (`at[i]`: the line's index of the read text's character i). French typography's spaces in an
 * hour are taken out ("14 h" → "14h", "9 h 30" → "9h30"; not after "dans" / "in": "dans 2 h" is
 * a duration chrono reads as one), and the typographic apostrophe is read as "'"
 * (« aujourd’hui »). (Fix B, time H1 and M7.)
 * Only when it is clearly an hour (owner's call, last fix round, times M2): with its minutes
 * (« 9 h 30 »), or after « à », « vers », « dès », « avant », a day or a part of the day
 * (« demain 14 h », « vendredi 9 h », « le 24 9 h », « ce soir 9 h »), or « de 10 h » before
 * « à », or at the line's end (owner's call, 2026-12-06: « Dentiste 14 h », « Réunion 9 h. »,
 * « Sport 1 h » too, as « 14h » is) unless a duration's word comes just before it (« Réunion de
 * 2 h », « Il reste 2 h », « pendant 3 h », "for 8 h"); else « 2 h » is a duration and stays in
 * the words (« Lire 2 h par jour », « Bloquer 2 h demain »). Minutes are never a date's day
 * (« 14 h 15 mars »). */
const CLEAR_HOUR_BEFORE = /(?:^|[^\p{L}\p{N}'’-])(?:[àa@]|at|vers|d[èe]s|avant|apr[eè]s|jusqu['’][àa]|d['’]ici|demain|aujourd['’]hui|soir|matin|midi|apr[eè]s-midi|nuit|today|tomorrow|tonight|morning|afternoon|evening|night|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday|le\s+(?:1er|\d{1,2}))\s+$/iu;
/** What may close a line after its hour: spaces, punctuation, quotes, an emoji (« Dentiste
 * 14 h 🦷 », as « 14h 🦷 » is). Not a bracket: chrono reads « (14h) » as a day and 00:30, so
 * « (14 h) » stays words. */
const CLOSING = String.raw`\s.!?…,;:»"'’\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{200D}`;
/** The line's end after an hour: nothing, or only its closing marks (« Réunion 9 h. »). */
const LINE_END = new RegExp(String.raw`^[${CLOSING}]*$`, "u");
/** A duration's or a repeat's word just before « N h »: then it stays words even at the line's
 * end (« Réunion de 2 h », « Il reste 2 h », « tous les 2 h », "for 8 h", « Le vol dure 14 h »,
 * « Durée : 2 h », "Takes 2 h"). */
const DURATION_BEFORE = /(?:^|[^\p{L}\p{N}'’-])(?:de|d['’]|pendant|durant|dure|durent|durera|dur[ée]e|duration|lasts?|takes?|approx\.?|compter|environ|env\.|reste|restent|encore|en|plus|moins|les|chaque|for|during|about|over|within|every|each|[+~≈])\s*:?\s*$/iu;
/** A part of the day's word, at the start of what is read (and the spaces after it). */
const PART_WORD = /^\s*(?:night|evening|morning|afternoon|soir|soir[ée]e|matin|matin[ée]e|nuit|apr[eè]s-midi)(?![\p{L}\p{N}])\s*/iu;
/** A word that makes a part of the day after it a time ("at night", "this evening", « le soir »). */
const WHEN_BEFORE = /(?:^|[^\p{L}\p{N}'’-])(?:at|in(?:\s+the)?|of\s+the|this|that|tomorrow|today|every|each|on|by|until|till|during(?:\s+the)?|(?:all\s+)?through\s+the|for|all|from|before|after|next|last|demain|aujourd['’]hui|ce|cette|le|la|dans|en|chaque|tous\s+les|toutes\s+les|vers|dès|avant|apr[eè]s|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\s+$|(?:^|[^\p{L}\p{N}])l['’]$/iu;
/** « pour » right before the line's last hour (« Table pour 20 h », « pour 20h ») says when, not
 * how long: chrono's French reads « pour 20h » as "20 hours from now" (tomorrow 06:30), so the
 * parsers read it as « vers » (four letters for four: `readable`). */
const POUR_END = new RegExp(String.raw`(?<![\p{L}\p{N}'’-])pour(?=\s+(?:[01]?\d|2[0-3])\s*h(?:\s*[0-5]\d)?[${CLOSING}]*$)`, "iu");
const MONTH_AFTER = String.raw`\s*(?:janv(?:ier)?|f[ée]vr(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[uû]t|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[ée]c(?:embre)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?)\.?(?![\p{L}])`;
const SPACED_HOUR = new RegExp(
  String.raw`(?<!(?:^|[^\p{L}\p{N}-])(?:dans|in)\s+)(?<![\p{L}\p{N}])([01]?\d|2[0-3])(?:\s+h|\s*heures?|h(?=\s+(?:et\s+(?:demie|quart)|moins\s+le\s+quart)(?![\p{L}])))(?:\s*([0-5]\d)(?:\s+minutes?)?(?!${MONTH_AFTER})|\s+et\s+(demie|quart)|\s+moins\s+le\s+quart)?(?:\s+pile)?(?![\p{L}\p{N}])`,
  "giu",
);

// ---- A length of time is no time ----
// "Plan the week", "take a day off", "rent for 2 weeks", "30 minutes of yoga": how long, or what,
// not when. Chrono's English reads each as that long from now, and the words were cut from the line
// with a time nobody asked for. In a line they stay words, as they do in French (« planifier la
// semaine »); "in a week", "a week from now", "next week", "2 days before Friday" say when. Where
// only a time is typed (a When field: `span`), "30 min" or "a week" alone is still from now.
const UNIT = String.raw`(?:sec(?:ond)?|min(?:ute)?|hr|hour|day|week|month|quarter|year)`;
const COUNT = String.raw`(?:\d+(?:[.,]\d+)?|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)`;
const UNIT_FR = String.raw`(?:min(?:ute)?s?|heures?|jours?|semaines?|mois|ann[ée]es?|ans?)`;
const COUNT_FR = String.raw`(?:\d+(?:[.,]\d+)?|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quinze|quelques)`;
const DAY_NAME = String.raw`(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)`;
const MONTH_NAME = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
/** What makes a length say when, after it: "from now", "ago", "later", "before Friday", "before
 * noon" (an hour, a minute only). */
const SPAN_SAYS = String.raw`(?!(?:\s+and\s+a\s+half|\s+or\s+(?:two|so))?\s+from\s+(?:now|today|tomorrow|${DAY_NAME})(?![\p{L}])|\s+(?:ago|later|earlier|hence)(?![\p{L}])|(?<=(?:week|month)s?)\s+(?:today|tomorrow)(?![\p{L}])|\s+(?:before|after|prior\s+to)\s+(?:(?:tomorrow|today|next|this|${DAY_NAME}|${MONTH_NAME})(?![\p{L}])|the\s+\d|\d)|(?<=(?:hr|hour|min|minute)s?)\s+(?:before|after)\s+(?:noon|midday|midnight)(?![\p{L}]))`;
/** And before it: "in", "within", "after", « dans » ("in about an hour", "in a few days", "the next
 * few days"). */
const SPAN_IN = String.raw`(?<!(?:^|[^\p{L}\p{N}])(?:in|within|after|next|dans)\s+(?:(?:about|around|only|just|roughly|exactly|approximately|under|over|almost|nearly|(?:less|more)\s+than|at\s+(?:most|least)|environ)\s+)?(?:half\s+|a\s+)?)`;
const START = String.raw`(?<![\p{L}\p{N}-])(?=\S)`;
/** A number and its unit alone ("30 min", "2 hours"): from now at the line's end ("Laundry 30 min"), and
 * only with no other time said. */
const BARE = new RegExp(String.raw`^${COUNT}\s*(?:${UNIT}s?|${UNIT_FR})(?:,?\s+(?:and\s+|et\s+)?${COUNT}\s*(?:${UNIT}s?|${UNIT_FR}))?$`, "iu");
const END = String.raw`(?![\p{L}\p{N}])`;
/** « 1 heure 30 minutes », « 2 heures et 15 minutes ». */
const AND_FR = String.raw`(?:\s+(?:et\s+)?${COUNT_FR}\s*${UNIT_FR})?`;
/** "The end of the month", "the last day of this month": a date. */
const NOT_END_OF = String.raw`(?<!(?:end|last\s+day)\s+of\s+)`;
/** What follows a length that is how long: "of yoga", "off", « de repos », "a day", « par jour ». */
const HOW_LONG = String.raw`(?=\s+(?:of|off|de)(?![\p{L}])|\s+d['’]|\s+(?:an?|per|each|every|par)\s+(?:${UNIT}|${UNIT_FR})(?![\p{L}]))`;
const SPAN = new RegExp(
  [
    // "The day", "the hour" (not "within the hour", nor "the second of March"), "the week".
    String.raw`${START}(?<!within\s+|in\s+(?=the\s+(?:hour|min)))(?!the\s+second\s+\p{L})the\s+(?:sec(?:ond)?|min(?:ute)?|hr|hour|day)s?${END}${SPAN_SAYS}`,
    String.raw`${START}(?<!within\s+)(?:${NOT_END_OF}the\s+month|the\s+(?:week|month(?=s)|quarter|year))s?${END}`,
    // "This week", "last month", "the past 2 weeks", « la semaine dernière », « les 3 derniers mois ».
    String.raw`${START}(?:${NOT_END_OF}this\s+(?:week|month|quarter|year)|(?!last\s+day\s+of\s+(?:(?:the|this|next)\s+month|(?:this|next)\s+(?:week|year)|${MONTH_NAME})(?![\p{L}]))(?:last|past|previous)\s+(?:(?:${COUNT}|few|couple\s+of)\s+)?${UNIT}s?)${END}`,
    String.raw`${START}(?:(?:${COUNT_FR}\s+)?(?:semaines?|mois|ann[ée]es?|ans?|jours?)\s+(?:derni(?:er|[eè]re)s?|pass[ée]e?s?)|(?:${COUNT_FR}\s+)?derni(?:er|[eè]re)s?\s+(?:semaines?|mois|ann[ée]es?|ans?|jours?))${END}`,
    // "Plan the weekend" (not "at the weekend", "by the weekend").
    String.raw`${START}(?<!(?:^|[^\p{L}])(?:at|on|over|by|for|before|during|until|till|in)\s+)(?:the|a)\s+weekend${END}`,
    // "For a week" (whatever comes after it), "for at least 2 weeks", "for 2 to 3 days", "for 2h".
    String.raw`${START}(?:for|during)\s+(?:(?:about|around|at\s+least|at\s+most|up\s+to|over|almost|another|the\s+next)\s+)?(?:(?:half\s+)?an?|one|(?:a\s+)?few|several|a\s+couple(?:\s+of)?|${COUNT}(?:\s*(?:-|–|to|or)\s*${COUNT})?)\s*${UNIT}s?(?:,?\s+(?:and\s+)?${COUNT}\s*${UNIT}s?)?${END}(?!\s+from\s+now)`,
    String.raw`${START}for\s+(?:[1-9]h(?:[0-5]\d)?|\d{1,2}\s+h(?:\s*[0-5]\d)?)${END}`,
    // « Pendant 30 min », « pour une semaine », « réunion de 2 heures » (not « de 14 heures à »).
    String.raw`${START}(?:pendant|durant|pour)\s+(?:environ\s+)?${COUNT_FR}\s*${UNIT_FR}${AND_FR}${END}(?!\s+du\s+(?:matin|soir))`,
    String.raw`${START}de\s+${COUNT_FR}\s*${UNIT_FR}\s+[àa]\s+${COUNT_FR}\s*${UNIT_FR}(?=\s+(?:de\s|d['’]))`,
    String.raw`${START}(?<!(?:partir|plus|moins|bout)\s+)de\s+(?!(?:[7-9]|1\d|2[0-4])\s*heures?\s+[àa]\s)(?:environ\s+)?${COUNT_FR}\s*${UNIT_FR}${AND_FR}${END}(?!\s+du\s+(?:matin|soir))`,
    String.raw`${START}(?:pendant|durant)\s+\d{1,2}\s*h(?:\s*[0-5]\d)?${END}`,
    // « Réunion de 1h30 à 10h » (a length before the hour; « de 8h à 10h » is from, to), « à 6 ans ».
    String.raw`${START}de\s+[1-3]\s*h(?:\s*[0-5]\d)?(?=\s+[àa]\s+(?:[7-9]|1\d|2[0-3])\s*(?:h|:))`,
    String.raw`${START}[àa]\s+\d+\s*(?:min(?:ute)?s?|jours?|semaines?|mois|ans?)${END}`,
    // "A day", "an hour", "half an hour", "a few days".
    String.raw`${START}${SPAN_IN}(?:(?:half\s+)?an?|one|(?:a\s+)?few|several|a\s+couple(?:\s+of)?)\s+${UNIT}s?${END}${SPAN_SAYS}`,
    // "30 minutes of yoga", "2 days off", "2-3 weeks of work", "1 hour 30 min of yoga", "2 hours a day".
    String.raw`${START}${SPAN_IN}${COUNT}(?:\s*(?:-|–|to|or)\s*${COUNT})?\s*${UNIT}s?(?:,?\s+(?:and\s+)?${COUNT}\s*${UNIT}s?)?${HOW_LONG}`,
    // "2h of yoga", « 2h de sport », "1h30 of reading", "1h a day": how long, said as an hour is
    // written (not "at 2h of…", nor « 3h de l'après-midi », « 9h du soir »; owner, 2026-12-21).
    String.raw`${START}(?<!(?:^|[^\p{L}])(?:[àa@]|at|vers|d[èe]s|jusqu['’][àa])\s+)\d{1,2}h(?:[0-5]\d|\s+et\s+demie)?(?=\s+(?:of|de)\s+(?!l['’]apr|la\s+(?:matin|soir|nuit)|minuit|midi|the\s+(?:morning|afternoon|evening|night))|\s+d['’](?!apr)|\s+(?:an?|per|par)\s+(?:day|week|jour|semaine)(?![\p{L}]))`,
    // "A 20 min nap", "30 minute walk"; "10 minutes before dinner"; "every 2 hours".
    String.raw`${START}(?<=(?:^|[^\p{L}])an?\s+)${COUNT}\s*${UNIT}s?(?=\s+[\p{L}])${SPAN_SAYS}`,
    String.raw`${START}${SPAN_IN}(?!1\s)${COUNT}\s+(?:minute|hour|day|week|month|year)(?=\s+[\p{L}])${SPAN_SAYS}`,
    String.raw`${START}${COUNT}\s*${UNIT}s?(?=\s+(?:before|after)(?:\s|$))${SPAN_SAYS}`,
    String.raw`${START}(?:every|each|chaque|tou(?:te)?s\s+les)\s+(?:${COUNT}\s*)?(?:min(?:ute)?|hour|hr|heure)s?${END}`,
  ].join("|"),
  "giu",
);

/** "9h" before « de » / "of" is how long only before a plain word: « appel 9h d'Anna », « train 8h
 * de Lyon », « 14h de préférence », « appel de 9h » say when (audit M3). */
function hourNotLength(line: string, index: number, said: string): boolean {
  if (!/^\d{1,2}h/i.test(said)) return false;
  if (/(?:^|[^\p{L}])de\s+$/iu.test(line.slice(0, index))) return true;
  const next = /^\s+(?:of|de)\s+(\S+)|^\s+d['’](\S+)/iu.exec(line.slice(index + said.length));
  const w = next?.[1] ?? next?.[2] ?? "";
  return /^\p{Lu}/u.test(w) || /^(?:pr[ée]f[ée]rence|accord|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|aujourd|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|tonight)/iu.test(w);
}

/** `span`: a length of time alone is from now (see above). */
function readable(line: string, clearFrom = -1, span = false): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  const pour = line.search(POUR_END);
  // (Each of their letters read as a mark no parser knows: what is round them keeps its place.)
  const lengths = span ? [] : [...line.matchAll(SPAN)].filter((m) => !hourNotLength(line, m.index!, m[0])).map((m) => [m.index!, m.index! + m[0].length]);
  const inLength = (i: number) => lengths.some(([a, b]) => i >= a && i < b);
  // (Brackets round an hour alone are read as spaces: chrono reads "(17h)" as a day and 00:30, so
  // "Call Paul tomorrow (17h)" is tomorrow at 17:00. « Après midi » is « après-midi ». Release 1.5.7
  // audit, times L5, L7.)
  // (Two at most: a run of hours in brackets, a timetable, is no time to read, and chrono's English
  // takes seconds over a long run of bare hours. Release 1.5.7 audit 2, times M7.)
  const swap = new Map<number, string>();
  const bracketed = [...line.matchAll(/\((\s*(?:\d{1,2}\s*h(?:\s*[0-5]\d)?|\d{1,2}:[0-5]\d(?:\s*[ap]\.?m\.?)?|\d{1,2}\s*[ap]\.?m\.?)\s*)\)/giu)];
  if (bracketed.length <= 2) {
    for (const m of bracketed) {
      swap.set(m.index!, " ");
      swap.set(m.index! + m[0].length - 1, " ");
    }
  }
  for (const m of line.matchAll(/(?<![\p{L}])apr[eè]s\s(?=midi(?![\p{L}]))/giu)) swap.set(m.index! + m[0].length - 1, "-");
  const keep = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      text += swap.get(i) ?? (inLength(i) ? "•" : pour >= 0 && i >= pour && i < pour + 4 ? "vers"[i - pour] : line[i] === "’" ? "'" : line[i]);
      at.push(i);
    }
  };
  let last = 0;
  for (const m of line.matchAll(SPACED_HOUR)) {
    const s = m.index!;
    const before = line.slice(0, s);
    const after = line.slice(s + m[0].length);
    const de = /(?:^|[^\p{L}\p{N}])de\s+$/iu.test(before) && /^\s*(?:[àa]|jusqu)(?![\p{L}\p{N}])/iu.test(after);
    const part = /^\s+(?:du\s+matin|du\s+soir|de\s+l['’]apr[eè]s-?midi)(?![\p{L}\p{N}])/iu.test(after);
    // (Right after a repeat's words, taken out: « tous les lundis 7 h ».)
    const afterRepeat = clearFrom >= 0 && s >= clearFrom && !line.slice(clearFrom, s).trim();
    const end = LINE_END.test(after) && !DURATION_BEFORE.test(before);
    const clear = de || part || afterRepeat || CLEAR_HOUR_BEFORE.test(before);
    // « et demie », « et quart », « moins le quart »: its minutes, said in words.
    const toQuarter = /moins\s+le\s+quart/i.test(m[0]);
    const frac = !!m[3] || toQuarter;
    if (/heure/i.test(m[0])) {
      // (« 15 heures » is an hour when something says so, « à », « vers », a day, or at the line's
      // end from 13 to 23 (« Dentiste 15 heures »); « dormir 8 heures », « 2 heures 30 de route »
      // are how long. Audit H3.)
      if (!clear && !(end && +m[1] >= 13)) continue;
    } else if (!m[2] && !frac && !clear && !end) continue;
    else if (frac && !m[2] && !clear && (DURATION_BEFORE.test(before) || /^\s+(?:de|d['’]|of)(?![\p{L}])/iu.test(after))) continue;
    keep(last, s);
    // The hour's digits, its "h", its minutes: the hour's words all its own (« 15 heures et
    // demie », « 7 heures pile »), so none of them stays in the words.
    const hh = toQuarter ? String((+m[1] + 23) % 24) : m[1];
    for (let k = 0; k < hh.length; k++) {
      text += hh[k];
      at.push(s + Math.min(k, m[1].length - 1));
    }
    const h = s + m[0].toLowerCase().indexOf("h", m[1].length);
    keep(h, h + 1);
    const mins = m[2] ?? (m[3]?.toLowerCase() === "demie" ? "30" : m[3] ? "15" : toQuarter ? "45" : "");
    for (const ch of mins) {
      text += ch;
      at.push(s + m[0].length - 1);
    }
    at[at.length - 1] = s + m[0].length - 1;
    last = s + m[0].length;
  }
  keep(last, line.length);
  return { text, at };
}

/** The time found in a line, where it is, and its hour when it is said apart from its day. */
interface Best {
  found: Found;
  start: number;
  end: number;
  hour?: { found: Found; start: number; end: number };
  /** Both, read as if typed together. */
  whole?: Found;
  /** Side by side, each read by its own language (not round a length). */
  side?: boolean;
}

/** The best time in `line` (the longest found, French or English), where it is in the line.
 * A "à" / "a" chrono's French reads as « à » but glued to the word before it ("Backup data 3pm",
 * "Call Léa 8pm": "a 3pm") stays that word's last letter. (Fix B, board H1.) */
function bestTime(line: string, ref: Date, clearFrom = -1, span = false): Best | null {
  const opts = { forwardDate: true };
  const { text: read, at } = readable(line, clearFrom, span);
  /** What comes before `i` says when: a word that does (`WHEN_BEFORE`), or a repeat's words just
   * taken out ("every Friday night", « tous les vendredis soir »; audit H2). */
  // (From the find's first letter: chrono's finds may start on the spaces before it, "Pills, every
  // evening", "Water #garden every Friday night". Release 1.5.7 audit, times H1, marks H2.)
  const saysWhen = (from: number) => {
    const i = from + read.slice(from).match(/^\s*/)![0].length;
    return WHEN_BEFORE.test(read.slice(0, i)) || (clearFrom >= 0 && (at[i] ?? line.length) >= clearFrom && !line.slice(clearFrom, at[i] ?? line.length).trim());
  };
  // (English reads a French "17h" after some words as "17 hours from now": "tomorrow around 17h" was
  // 04:00. A French hour is the French reader's; "in 2h" stays a length: `inHours`.)
  // (Its words before that hour are read again alone: "tomorrow until 17h" still says tomorrow.)
  const FR_HOUR = /(?<![\p{L}\p{N}])\d{1,2}\s*h(?:\s*[0-5]\d)?(?![\p{L}\p{N}])/iu;
  const english = en.parse(read, ref, opts).flatMap((r) => {
    const m = r.text.match(FR_HOUR);
    if (!m || /hours?|hrs?|(?:^|\s)(?:in|dans)\s+\d|^\s*\+/i.test(r.text)) return [r];
    const head = read.slice(r.index, r.index + m.index!);
    return en.parse(head, ref, opts).map((x) => Object.assign(x, { index: x.index + r.index }));
  });
  /** A number after "around", "about", "by", "after", "@", « vers », « dès » is a count when a plain
   * word follows it: "Tomorrow around 8 people come", "Read every evening about 10 pages", « Demain
   * vers 8 personnes ». It is an hour before the line's end, a stop, am/pm/h, or a word that says
   * when. (Owner, release 1.5.7 audit 2, times H1.) */
  const countAfter = (i: number) => /^\s+(?!(?:am|pm|a\.m|p\.m|h|hrs?|heures?|o['’]?clock|tonight|tomorrow|today|on|at|this|next|every|each|ce|cette|demain|aujourd['’]hui|du|de|le|la|et|and|then|puis|or|ou|sharp|pile|ish)(?![\p{L}]))[\p{L}]/iu.test(read.slice(i));
  const LOOSE_END = /(?:^|\s)(?:around|about|by|after|vers|d[èe]s|@)\s*(?:1[0-2]|0?[1-9])$/i;
  const all: Found[] = [...fr.parse(read, ref, opts), ...english].map((r) => {
    const glued = r.index > 0 && /\p{L}/u.test(read[r.index - 1]) ? r.text.match(/^[àa]\s*/i) : null;
    return glued ? { r, index: r.index + glued[0].length, text: r.text.slice(glued[0].length) } : { r, index: r.index, text: r.text };
  }).flatMap((f): Found[] => {
    // (A find that ends on such a count: its day alone, read again.)
    const loose = LOOSE_END.exec(f.text);
    if (!loose || !countAfter(f.index + f.text.length)) return [f];
    const head = f.text.slice(0, loose.index);
    return [...fr.parse(head, ref, opts), ...en.parse(head, ref, opts)].map((r) => ({ r, index: f.index + r.index, text: r.text }));
  }).flatMap((f) => {
    // ("Movie night on Friday", "game night tomorrow at 8pm": the name's part of the day is no part
    // of the time after it; what follows is read again on its own. Its evening still says the
    // afternoon of a bare hour: "movie night at 8" is 20:00. "The evening of the 24th" is that
    // day's evening, all of it the time's. Audit M1, M2.)
    const lead = PART_WORD.exec(f.text);
    if (span || !lead || lead[0].length >= f.text.length || saysWhen(f.index)) return [f];
    const from = f.index + lead[0].length;
    const of = /^(?:of|du)\s+/i.exec(read.slice(from));
    const restFrom = from + (of?.[0].length ?? 0);
    const rest = read.slice(restFrom, f.index + f.text.length);
    const late = /night|evening|afternoon|soir|nuit|apr/i.test(lead[0]);
    // (A bare hour after an evening, a night or an afternoon is today's: read as if "tonight",
    // « ce soir », "this afternoon" were said, its words still the name's.)
    const say = /afternoon|apr/i.test(lead[0]) ? ["this afternoon ", "cet après-midi "] : ["tonight ", "ce soir "];
    const bare = (r: chrono.ParsedResult) => r.start.isCertain("hour") && !r.start.isCertain("day") && !r.start.isCertain("weekday");
    const readAgain = (r: chrono.ParsedResult): chrono.ParsedResult => {
      if (of || !late || !bare(r)) return r;
      const words = rest.slice(r.index, r.index + r.text.length);
      for (const [i, p] of [en, fr].entries()) {
        const t = p.parse(say[i] + words, ref, opts).find((x) => x.index === 0 && x.text.length === say[i].length + words.length);
        if (t) return Object.assign(t, { index: r.index, text: r.text });
      }
      return r;
    };
    return [...fr.parse(rest, ref, opts), ...en.parse(rest, ref, opts)].map(readAgain).map((r) => {
      // (chrono's parts can be told an hour: what its types leave out.)
      const set = r.start as unknown as { assign(k: "hour" | "minute", v: number): void };
      if (of && !r.start.isCertain("hour")) set.assign("hour", partHour(lead[0]) ?? 9), set.assign("minute", 0);
      // (A bare hour on the name's part's clock: "movie night at 8" is 20:00, "Morning run at 6"
      // 06:00 on the 12-hour clock too.)
      else if (r.start.isCertain("hour")) toPartClock(r, partKind(lead[0]), rest.slice(r.index, r.index + r.text.length), ref);
      if (!of) return { r, index: restFrom + r.index, text: r.text };
      // (With "the" or "on the" before it, those too: "on the evening of the 24th".)
      const the = /(?:(?:on|in)\s+)?the\s+$/i.exec(read.slice(0, f.index));
      const start = the ? f.index - the[0].length : f.index;
      return { r, index: start, text: read.slice(start, restFrom + r.index + r.text.length) };
    });
  });
  // An hour and its day followed by their part of the day: one time, on that part's clock ("Wake at
  // 6 tomorrow morning" is 06:00, "morning" with it). (Release 1.5.7 audit 2, times L7.)
  for (const f of all) {
    if (!f.r.start.isCertain("hour") || partKind(f.text)) continue;
    const day = /(?:tomorrow|today|demain|aujourd['’]hui|(?:mon|tues|wednes|thurs|fri|satur|sun)day|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s*$/i.test(f.text);
    const part = /^\s+(in\s+the\s+)?(?:morning|afternoon|evening|night|matin|soir|apr[eè]s-midi|nuit)(?![\p{L}])/iu.exec(read.slice(f.index + f.text.length));
    if (part && (day || part[1])) f.text += part[0];
  }
  // A part of the day said alone after a plain word, or first, is a name: "Movie night", "a night
  // out", "book club evening", "Night shift". After a word that says when, it is a time: "tonight",
  // "at night", "every evening", "Friday night", « demain soir » (owner, 2026-12-21).
  // (Not in a When field, where only a time is typed; nor a heading, "Morning: call Paul". Audit H1, L1.)
  // « Menu du midi », « Pause de midi »: a name too, as « Dîner du soir » is (« de midi à 14h » is
  // still from noon; release 1.5.7 audit, times L4).
  const lunch = (f: Found) =>
    /^\s*(?:d[eu]\s+)?midi\s*$/i.test(f.text) &&
    (/^\s*d[eu]\s/i.test(f.text) || /(?:^|[^\p{L}])d[eu]\s+$/iu.test(read.slice(0, f.index))) &&
    !/^\s*(?:[àa]|jusqu)(?![\p{L}])/iu.test(read.slice(f.index + f.text.length));
  // ("For each night", "each night's logs", « le menu de chaque midi »: a part of the day after
  // "every" / « chaque » that is no repeat is a name too. Release 1.5.7 audit, times M2.)
  const counted = (f: Found) =>
    /^\s*(?:night|evening|morning|afternoon|noon|midday|soir|matin|nuit|midi|apr[eè]s-midi)s?\s*$/i.test(f.text) &&
    /(?:^|[^\p{L}])(?:every|each|chaque|tou(?:te)?s\s+les)\s+$/iu.test(read.slice(0, f.index + read.slice(f.index).match(/^\s*/)![0].length));
  const named = (f: Found) =>
    !span &&
    ((PART_WORD.test(f.text) && PART_WORD.exec(f.text)![0].trim() === f.text.trim() && !saysWhen(f.index) && !/^\s*:/.test(read.slice(f.index + f.text.length))) || lunch(f) || counted(f));
  // An hour said "around 8", "by 9", "after 6", "@ 10", « vers 8 » right after a part of the day or
  // a day ("tonight around 8"), or a repeat's words ("every evening around 8"): that hour (chrono
  // reads none of them). (Release 1.5.7 audit, times M5.)
  if (!span) {
    for (const m of read.matchAll(/(?<![\p{L}\p{N}])(?:(?:(?:at\s+)?(?:around|about)|by|after|vers|d[èe]s)\s+|@\s*)(1[0-2]|0?[1-9])(?::([0-5]\d))?(?![\p{L}\p{N}:])/giu)) {
      const a = m.index!;
      const b = a + m[0].length;
      if (all.some((f) => f.index < b && a < f.index + f.text.length) || countAfter(b)) continue;
      const afterRepeat = clearFrom >= 0 && (at[a] ?? line.length) >= clearFrom && !line.slice(clearFrom, at[a]).trim();
      const afterDay = all.some((f) => f.index + f.text.length <= a && /^[\s,]*$/.test(read.slice(f.index + f.text.length, a)) && !f.r.start.isCertain("hour") && !named(f));
      if (!afterRepeat && !afterDay) continue;
      const r = en.parse(`at ${Number(m[1])}${m[2] ? `:${m[2]}` : ""}`, ref, opts).find((x) => x.index === 0);
      if (r) all.push({ r: Object.assign(r, { index: a, text: m[0] }), index: a, text: m[0] });
    }
  }
  /** A time right after "except" / « sauf » is no time: "every evening except Sunday", « tous les
   * soirs sauf le dimanche » (which days are left out is not read). (Audit M8.) */
  const excepted = (f: Found) => /(?:^|[^\p{L}])(?:sauf|except(?:\s+on)?|excepté|hormis|but(?:\s+not)?(?:\s+on)?)\s+(?:(?:le|la|les|the|on)\s+)?$/iu.test(read.slice(0, f.index + read.slice(f.index).match(/^\s*/)![0].length));
  // Bare numbers ("2 bags") are not times; nor a duration written « 2 h » (`readable` joins it
  // when it is an hour), nor a word's start (« soir » in « soirée »), nor a word's "-in"
  // ("Check-in 14h"). (Last fix round, times M2, M5, L5.)
  // (An hour said after the day left out is still the hour: "every evening except Sunday at 8".)
  for (const f of [...all]) {
    const k = excepted(f) && f.r.start.isCertain("hour") ? /(?:^|\s)(?:at|à|@|vers|around)\s+\d/i.exec(f.text) : null;
    if (!k) continue;
    const from = k.index + k[0].match(/^\s*/)![0].length;
    const words = f.text.slice(from);
    const r = [...fr.parse(words, ref, opts), ...en.parse(words, ref, opts)].find((x) => x.index === 0 && x.start.isCertain("hour"));
    if (r) all.push({ r, index: f.index + from, text: r.text });
  }
  const real = all.filter(
    (f) =>
      /[a-zà-ÿ:@]/i.test(f.text) &&
      !/^(?:de\s+)?\d{1,2}\s+h(?:\s*\d{1,2})?$/i.test(f.text.trim()) &&
      !/[\p{L}\p{N}]/u.test(read[f.index + f.text.length] ?? "") &&
      !(read[f.index - 1] === "-" && /^(?:in|dans)\s/i.test(f.text)) &&
      !excepted(f) &&
      !named(f),
  );
  // A name's part of the day one word before a bare hour still says its clock, as "movie night at
  // 8" does: "Evening walk at 6" is 18:00, "Evening class Friday at 7" 19:00. (Release 1.5.7
  // audits, times L3, L6.)
  for (const n of all) {
    if (!named(n) || lunch(n)) continue;
    // (To its word's end: chrono reads « Soir » in « Soirée ».)
    const end = n.index + n.text.length + read.slice(n.index + n.text.length).match(/^\p{L}*/u)![0].length;
    const f = real.find((f) => f.index > end && /^\s+[\p{L}'’-]+\s+$/u.test(read.slice(end, f.index)) && f.r.start.isCertain("hour") && partKind(f.text) == null && !onClock.has(f.r));
    if (f) toPartClock(f.r, partKind(n.text), f.text, ref);
  }
  if (!real.length) return null;
  // ("Run 30 min at 8am", "30 min laundry": a bare length says when only at the line's end, with no
  // other time in it. "3 days before", its words after it or not, gone by already: no time to be told.)
  const bare = (f: Found) => !span && BARE.test(f.text.trim());
  const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const gone = (f: Found) => /(?:^|\s)(?:before|prior\s+to)(?![\p{L}])/iu.test(f.text) && f.r.start.date() < (f.r.start.isCertain("hour") ? ref : today);
  const kept = real.filter((f) => !gone(f));
  const said = kept.filter((f) => !bare(f));
  const finds = said.length ? said : kept.filter((f) => LINE_END.test(read.slice(f.index + f.text.length)));
  if (!finds.length) return null;
  const found = finds.sort((a, b) => b.text.length - a.text.length)[0];
  const place = (f: Found) => ({ start: at[f.index], end: at[f.index + f.text.length - 1] + 1 });
  // A day and its hour with a length between them ("Friday for 30 min at 3pm"): one time, read as
  // they are when typed together ("Friday at 3pm").
  const isHour = (f: Found) => f.r.start.isCertain("hour") && !f.r.start.isCertain("day") && !f.r.start.isCertain("weekday");
  const isDay = (f: Found) => !f.r.start.isCertain("hour");
  let marks = read;
  for (const f of kept) if (bare(f)) marks = marks.slice(0, f.index) + "•".repeat(f.text.length) + marks.slice(f.index + f.text.length);
  // And side by side, each read by another language ("tomorrow at 17h": the English knows the day, the
  // French the hour; alone, the longer one won and the hour was left in the words).
  const dated = (f: Found) => f.r.start.isCertain("day") || f.r.start.isCertain("weekday") || partHour(f.text) != null;
  const between = (a: Found, b: Found) => marks.slice(a.index + a.text.length, b.index);
  if (isDay(found) || isHour(found)) {
    const want = isDay(found) ? isHour : isDay;
    const other = finds.find((f) => {
      const [a, b] = f.index < found.index ? [f, found] : [found, f];
      // (Never two finds that overlap: the hour would be a piece of the day's own words.)
      if (!want(f) || b.index < a.index + a.text.length) return false;
      if (/^[^•]{0,24}•[• ]*•[^•]{0,24}$/.test(between(a, b))) return true;
      const day = isDay(found) ? found : f;
      // (A heading's part of the day and the hour said after it: "Morning: run at 6" is 06:00.
      // Release 1.5.7 audit 2, times L7.)
      if (day === a && PART_WORD.test(day.text) && PART_WORD.exec(day.text)![0].trim() === day.text.trim() && /^\s*:/.test(read.slice(day.index + day.text.length))) return true;
      // (Not a name that is a day's short form: "Call Sam at 5", « sam. ».)
      return dated(day) && day.text.trim().length > 3 && /^[\s,\-–]*(?:(?:at|à|a|@|vers|around|by|after|après|dès|from)[\s,]+)?$/iu.test(between(a, b));
    });
    if (other) {
      const [day, hour] = isDay(found) ? [found, other] : [other, found];
      const words = `${day.text.trim()} ${hour.text.trim()}`;
      const whole = [...fr.parse(words, ref, opts), ...en.parse(words, ref, opts)].find((r) => r.index === 0 && r.text.length === words.length && r.start.isCertain("hour"));
      const side = !/•/.test(between(...(day.index < hour.index ? [day, hour] : [hour, day]) as [Found, Found]));
      return { found: day, ...place(day), hour: { found: hour, ...place(hour) }, side, ...(whole ? { whole: { r: whole, index: 0, text: words } } : {}) };
    }
  }
  return { found, ...place(found) };
}
/** When a time found is: its day at its hour's, said apart from it. */
function dueAt(b: Best, ref: Date): Date {
  const h = b.hour && dueOf(b.hour.found, ref);
  // (An hour said apart from its part of the day is on that part's clock: "tonight at 8h" is 20:00,
  // as « ce soir 8h » is; "Saturday night at 1h" the small hours after it: `onPartClock`.)
  const fx = b.hour ? onPartClock(partKind(b.found.text), b.hour.found.text, b.hour.found.r.start.isCertain("hour")) : null;
  // (Read together: round a length, as typed together; side by side, only if that is still the hour
  // said: "in 2 days 17h" read whole is 17 hours more.)
  if (b.whole && h && !fx) {
    const w = dueOf(b.whole, ref);
    if (!b.side || (w.getHours() === h.getHours() && w.getMinutes() === h.getMinutes())) return w;
  }
  const d = dueOf(b.found, ref);
  if (h && fx) return onDay(fx, h.getMinutes(), saysDay(b.found.r, b.found.text) ? d : null, ref);
  if (h) d.setHours(h.getHours(), h.getMinutes(), 0, 0);
  return d;
}

/** A joining word alone before a time at the line's start, cut with it: "The 24th: rent",
 * "Starting tomorrow, stretch", « À partir de demain, … ». */
const LEAD_WORD = /^\s*(?:le|la|the|on|starting(?:\s+(?:on|from))?|from|[àa]\s+partir\s+d[e'’]?|d[èe]s)\s*$/i;

/** The line without the joining word its time was cut from at its end ("Call Chenby at",
 * « Payer avant », « Dentiste vers », "Call mom in the", "Call Paul the"). A capital "A" is a
 * letter ("Plan A tomorrow"), a verb's "by" stays ("Stand by tomorrow"), and "around" / "about"
 * go only before an hour ("Call around 3pm", but "Think about tomorrow"). (Last fix round,
 * times L4.) */
function dropJoining(text: string, said: string): string {
  // ("The week of March 3"; never "get rid of".)
  const of = text.match(/(?:^|\s)the\s+(?:first\s+|last\s+)?(?:week|weekend)(\s+of\s*)$/i);
  if (of) return text.slice(0, -of[1].length);
  const m = text.match(/(^|\s+)([àa]\s+partir(?:\s+d[eu]|\s+d['’])?|starting(?:\s+(?:on|from))?|beginning(?:\s+on)?|until|till|à|a|at|le|the|on|de|from|pour|for|avant|before|by|vers|d[èe]s|after|apr[èe]s|d['’]ici|jusqu['’]à|in\s+the|around|about|l['’])\s*$/i);
  if (!m || m.index == null) return text;
  const w = m[2];
  const rest = text.slice(0, m.index);
  if (w === "A") return text;
  if (/^by$/i.test(w) && /(?:^|\s)(?:stand|drop|stop|come|swing|pass|go|get)$/i.test(rest)) return text;
  if (/^(?:around|about)$/i.test(w) && !/^(?:\d|noon|midday|midnight|midi|minuit)/i.test(said.trim())) return text;
  return rest;
}

/** A repeat's end said in its line, hidden while the time is read (`HIDDEN`). */
interface Until {
  at: [number, number];
  end: number;
  /** Said as a weekday alone ("until Friday"): the next one when it falls before the first time. */
  weekday: boolean;
  marks: [number, number][];
  words: string;
}
const HIDDEN = "\u0001";
const HIDDEN_RUN = /\u0001+/;
const MONTHS: [RegExp, number][] = [
  [/^(?:jan(?:uary)?|janv(?:ier)?)$/i, 0], [/^(?:feb(?:ruary)?|f[ée]vr(?:ier)?)$/i, 1], [/^(?:mar(?:ch)?|mars)$/i, 2], [/^(?:apr(?:il)?|avr(?:il)?)$/i, 3],
  [/^(?:may|mai)$/i, 4], [/^(?:june?|juin)$/i, 5], [/^(?:july?|juil(?:let)?)$/i, 6], [/^(?:aug(?:ust)?|ao[uû]t)$/i, 7],
  [/^(?:sep(?:t(?:ember)?)?|sept(?:embre)?)$/i, 8], [/^(?:oct(?:ober|obre)?)$/i, 9], [/^(?:nov(?:ember|embre)?)$/i, 10], [/^(?:dec(?:ember)?|d[ée]c(?:embre)?)$/i, 11],
];
/** "until Friday", "till the 24th", « jusqu'au vendredi 25 », "until March" (its last day), "until
 * the end of the month": where the words are (a bracket round them too), and the day it ends. */
function untilOf(text: string, ref: Date): Until | null {
  const u = /(?<![\p{L}\p{N}])(?:until|till|through|jusqu['’](?:au|à|a|en))\s+/iu.exec(text);
  if (!u) return null;
  const from = u.index + u[0].length;
  // (Up to an hour said after it: "until Friday every evening at 9".)
  const words = text.slice(from).split(/\s+(?=(?:at|à|@|vers|around|by|after|d[èe]s)\s|\d{1,2}(?:h|:|\s*[ap]\.?m))/i)[0];
  const after = (n: number) => !/[\p{L}\p{N}]/u.test(words[n] ?? "");
  let end: Date | null = null;
  let len = 0;
  let weekday = false;
  const month = /^(?:(?:the\s+)?end\s+of\s+|(?:la\s+)?fin\s+)?([\p{L}]+)\.?(?:\s+(\d{4}))?(?![\p{L}\p{N}])(?!\s+\d{1,2}(?!\d))/iu.exec(words);
  const week = /^(?:(?:the\s+)?end\s+of\s+(?:the|this)\s+week|(?:la\s+)?fin\s+de\s+(?:la|cette)\s+semaine)(?![\p{L}\p{N}])/iu.exec(words);
  const nth = /^(?:le\s+)?(1er|[1-9]|[12]\d|3[01])(?![\p{L}\p{N}])(?!\s*(?:h|:|\/|[.,]\d|\s+[\p{L}]))/iu.exec(words);
  const mo = month ? MONTHS.find(([re]) => re.test(month[1]))?.[1] : undefined;
  const thisMonth = /^(?:(?:the\s+)?end\s+of\s+(?:the|this)\s+month|(?:la\s+)?fin\s+(?:du|de\s+ce)\s+mois)(?![\p{L}\p{N}])/iu.exec(words);
  if (thisMonth) {
    end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    len = thisMonth[0].length;
  } else if (week) {
    end = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + ((7 - ref.getDay()) % 7));
    len = week[0].length;
  } else if (nth && /^jusqu/i.test(u[0])) {
    // (« Jusqu'au 24 »: the next 24th.)
    end = nextMonthday(ref, Number(nth[1].replace(/er$/i, "")));
    len = nth[0].length;
  } else if (month && mo != null) {
    const y = month[2] ? Number(month[2]) : ref.getMonth() > mo ? ref.getFullYear() + 1 : ref.getFullYear();
    end = new Date(y, mo + 1, 0);
    len = month[0].length;
  } else {
    const r = [...en.parse(words, ref, { forwardDate: true }), ...fr.parse(words, ref, { forwardDate: true })]
      .filter((x) => x.index === 0 && !x.start.isCertain("hour") && after(x.text.length) && !partKind(x.text))
      .sort((x, y) => y.text.length - x.text.length)[0];
    if (!r) return null;
    end = r.start.date();
    len = r.text.length;
    weekday = r.start.isCertain("weekday") && !r.start.isCertain("day");
    // ("Friday 25", « vendredi 25 »: that date.)
    const n = weekday ? /^\s+(\d{1,2})(?![\p{L}\p{N}])/u.exec(words.slice(len)) : null;
    if (n && +n[1] >= 1 && +n[1] <= 31) {
      end = nextMonthday(ref, +n[1]);
      len += n[0].length;
      weekday = false;
    }
  }
  let a = u.index;
  let z = from + len;
  // (Its bracket too: "Stretch every morning (until Friday)".)
  const open = /\(\s*$/.exec(text.slice(0, a));
  const close = /^\s*\)/.exec(text.slice(z));
  if (open && close) ((a = open.index), (z += close[0].length));
  return { at: [a, z], end: end.getTime(), weekday, marks: [], words: "" };
}

/** `tags: false` (a line added in a note itself): a #word stays in the text. `board`: which
 * @words name a board (the first that does is taken out of the text; any other stays as it is
 * written, never lost); left out, every "@" stays text. `span`: only a time is typed (a When field),
 * so a length of time alone ("30 min", "a week") is from now. */
export function parseCapture(raw: string, kind: Kind, ref = new Date(), { tags = true, board, span = false, keep = [] }: { tags?: boolean; board?: (word: string) => boolean; span?: boolean; keep?: readonly KeptRange[] } = {}): Parsed {
  // ("Every morning and evening", « tous les matins et soirs »: a task holds one time, so the words
  // stay as typed and set nothing, as words kept are. Release 1.5.7 audit, times M4.)
  const two = kind === "task" ? findTwoParts(raw) : null;
  const kept = two && !keep.some(([a, b]) => a < two[1] && two[0] < b) ? [...keep, two] : keep;
  const base = kept.length ? maskBase(raw) : null;
  let text = base != null ? hide(raw, kept, base) : raw;
  // (Where each letter left was in the line as typed, for its marks: counted in UTF-16 units, as
  // the line's indexes are, so an emoji before a time never cuts its mark short. Release 1.5.7
  // audit, marks H1.)
  const pos = Array.from({ length: text.length }, (_, i) => i);
  const cut = (from: number, len: number, put: string) => {
    text = text.slice(0, from) + put + text.slice(from + len);
    pos.splice(from, len, ...Array.from({ length: put.length }, () => -1));
  };
  let tag: string | null = null;
  const m = tags ? text.match(TAG) : null;
  if (m) {
    tag = m[2];
    cut(m.index!, m[0].length, m[1]);
  }
  // (Before the time: an "@" also reads as "at" there.)
  let at: string | null = null;
  if (tags && board) {
    for (const a of text.matchAll(AT)) {
      if (!board(a[2])) continue;
      at = a[2];
      cut(a.index!, a[0].length, a[1]);
      break;
    }
  }
  const marks: [number, number][] = [];
  /** Marks the words from `from` to `to` in the text as it is now (not the spaces, commas or
   * brackets round them). */
  const mark = (from: number, to: number) => {
    // (In pieces where something was taken out between its words: "tomorrow #home 9am" marks
    // "tomorrow" and "9am", never the #note.)
    let start = -1;
    let last = -1;
    const piece = () => {
      if (start < 0) return;
      const w = raw.slice(start, last + 1);
      let a = start + w.match(/^[\s,]*/)![0].length;
      let b = last + 1 - w.match(/[\s,]*$/)![0].length;
      // (Never a bracket without its other end: one cut with the words is marked whole, "Dinner
      // (8pm) tomorrow", "tomorrow (17h)"; else it is left out. Release 1.5.7 audit 2, times L5.)
      const count = (c: string) => raw.slice(a, b).split(c).length - 1;
      if (count(")") > count("(")) {
        const open = /\(\s*$/.exec(raw.slice(0, a));
        if (open) a = open.index;
      }
      if (count("(") > count(")")) {
        const close = /^\s*\)/.exec(raw.slice(b));
        if (close) b += close[0].length;
      }
      if (count("(") === count(")") && raw[a - 1] === "(" && raw[b] === ")") ((a -= 1), (b += 1));
      while (b > a && count(")") > count("(") && /[\s,)]$/.test(raw.slice(a, b))) b--;
      while (b > a && count("(") > count(")") && /^[\s,(]/.test(raw.slice(a, b))) a++;
      a += raw.slice(a, b).match(/^[\s,]*/)![0].length;
      b -= raw.slice(a, b).match(/[\s,]*$/)![0].length;
      if (b > a) marks.push([a, b]);
    };
    for (let i = from; i < to; i++) {
      const at = pos[i];
      if (at < 0) continue;
      if (start >= 0 && at !== last + 1) (piece(), (start = -1));
      if (start < 0) start = at;
      last = at;
    }
    piece();
  };
  let due: Date | null = null;
  let deadline = false;
  let repeat: Repeat | null = null;
  let dayTyped = false;
  let partHm: number | undefined;
  if (kind === "task") {
    const bang = text.match(/\s*!\s*$/);
    if (bang && text.trim().length > 1) {
      deadline = true;
      cut(bang.index!, bang[0].length, "");
    }
    const rep = findRepeat(text);
    let repAt = -1;
    /** Where the repeat's words were in the line as typed. */
    const repRaw: [number, number][] = [];
    let until: Until | null = null;
    if (rep) {
      repeat = rep.rule;
      // Its words, and a part of the day's repeat said beside it ("every evening on weekdays"),
      // taken out, the last first. (A part of the day's word is never put back: its hour is the
      // repeat's, below. Release 1.5.7 audit, times H1, H2.)
      const spans = [{ index: rep.index, length: rep.length }, ...(rep.also ? [rep.also] : [])].sort((x, y) => y.index - x.index);
      for (const [k, w] of spans.entries()) {
        repRaw.push([pos[w.index], pos[w.index + w.length - 1] + 1]);
        mark(w.index, w.index + w.length);
        const head = text.slice(0, w.index);
        // (At the line's start, no colon or comma left leading it: « Tous les 15 : loyer ».)
        const tail = text.slice(w.index + w.length);
        const lead = head.trim() ? 0 : (tail.match(/^\s*[,;:]/)?.[0].length ?? 0);
        cut(w.index, w.length + lead, " ");
        // (Where the words said after it are: the last cut's place, moved by the one before it.)
        repAt = k === 0 ? head.length : repAt < head.length ? repAt : repAt - (w.length + lead - 1);
      }
      // "Until Friday", « jusqu'au 24 décembre », "until March", "until the end of the month": the
      // day it ends. Its words are hidden while the time is read, then taken out once the first
      // time is known: an end before it is no end, and the words stay. (Audits L1, then M5, L3.)
      until = untilOf(text, ref);
      if (until && !raw.includes(HIDDEN)) {
        const [a, z] = until.at;
        const before = marks.length;
        mark(a, z);
        until.marks = marks.splice(before);
        until.words = text.slice(a, z);
        text = text.slice(0, a) + HIDDEN.repeat(z - a) + text.slice(z);
      } else until = null;
    }
    let b = bestTime(text, ref, repAt, span);
    // A day said with a daily repeat is its first one's only when it goes with it: right before or
    // after its words ("every morning next week", "Tomorrow, every morning") or after "starting",
    // "from", « à partir de », « dès ». Elsewhere ("Call mom every evening, see you Friday") it is
    // words. (Owner, release 1.5.7 audit 2, times M6.)
    let attached = false;
    if (b && repRaw.length) {
      const at = pos.slice(b.start, b.end).filter((x) => x >= 0);
      const [rs, re] = [at[0] ?? 0, (at[at.length - 1] ?? 0) + 1];
      attached = repRaw.some(([a, z]) => (z <= rs && /^[\s,]*$/.test(raw.slice(z, rs))) || (re <= a && /^[\s,]*$/.test(raw.slice(re, a)))) || /(?:starting(?:\s+(?:on|from))?|from|beginning|[àa]\s+partir(?:\s+d[eu'’]?)?|d[èe]s)\s*$/i.test(text.slice(0, b.start));
      const dayOnly = !b.hour && !b.found.r.start.isCertain("hour") && !/midnight|minuit/i.test(b.found.text);
      if (dayOnly && !attached && (repeat?.freq === "day" || repeat?.freq === "weekday")) b = null;
    }
    // (A bracket round its hour goes with it: "Book Friday (3pm)".)
    if (b && !b.hour && /^\s*\)/.test(text.slice(b.end)) && text.slice(b.start, b.end).includes("(")) b.end += text.slice(b.end).indexOf(")") + 1;
    if (b) {
      // (With the joining word cut with it: always before an hour said apart, "tomorrow at 17h";
      // before the rest at the line's end only, "Call Chenby at 5pm", or alone first, "The 24th: rent".)
      const h = b.hour;
      if (h) mark(dropJoining(text.slice(0, h.start), h.found.text).length, h.end);
      const after = h && h.start >= b.end ? text.slice(b.end, h.start) + text.slice(h.end) : text.slice(b.end);
      const head = text.slice(0, b.start);
      mark(LEAD_WORD.test(head) ? 0 : after.trim() ? b.start : dropJoining(head, b.found.text).length, b.end);
      const { r, text: said } = b.found;
      due = dueAt(b, ref);
      const part = PART_OF_DAY.test(said.trim()) && !r.start.isCertain("weekday");
      dayTyped = !part && (r.start.isCertain("day") || r.start.isCertain("weekday") || DAY_WORDS.test(said));
      if (part) {
        const d = r.start.date();
        partHm = b.hour && due ? due.getHours() * 60 + due.getMinutes() : r.start.isCertain("hour") ? d.getHours() * 60 + d.getMinutes() : (partHour(said) ?? d.getHours()) * 60;
      }
      // A joining word the time was cut from right after, at the line's start: « Le 3 mars
      // anniversaire », "The 24th: rent". (Fix B, board L3.)
      if (b.hour) {
        // (Its hour's words first, "at" with them; its day's then are where they were, or that much back.)
        const kept = dropJoining(text.slice(0, b.hour.start), b.hour.found.text).replace(/\s+[@\-–(]?\s*$/, "") + " ";
        const rest = text.slice(b.hour.end).replace(/^\s*\)/, "");
        const gone = text.length - rest.length - kept.length;
        text = kept + rest;
        if (b.hour.start < b.start) ((b.start -= gone), (b.end -= gone));
      }
      const before = text.slice(0, b.start).replace(LEAD_WORD, "");
      // (Cut from the line's start: no colon or comma left leading it, "The 24th: rent".)
      text = before.trim() ? before + text.slice(b.end) : text.slice(b.end).replace(/^\s*[,;:]/, "");
      // Leftover joining words: "Call Chenby à" / "Call Chenby at" / « Payer avant » /
      // « l’après-midi » (or the whole line: "le").
      text = dropJoining(text, said);
      // (Its hour cut from the line's start: no colon or comma left leading it either.)
      if (b.hour || b.start === 0) text = text.replace(/^\s*[,;:]/, "");
      // (A bracket left empty, or open at the end: "Call Paul (tomorrow at 17h)".)
      text = text.replace(/\(\s*\)/g, "").replace(/\s*\(\s*$/, "");
    }
    if (repeat) {
      // A day typed beside a repeat with none of its own says which: "each month on the 15th",
      // « chaque mois le 15 », "every week on Friday". (Fix B, board H2.)
      if (due && dayTyped) {
        if (repeat.freq === "week" && !repeat.days?.length) repeat = { ...repeat, days: [due.getDay()] };
        if (repeat.freq === "month" && !repeat.monthday) repeat = { ...repeat, monthday: due.getDate() };
      }
      // The first occurrence, at the time typed (else 09:00).
      let h = due ? due.getHours() : 9;
      let m = due ? due.getMinutes() : 0;
      // A part of the day's repeat: its hour, or the hour typed with it on its clock ("every night
      // at 2" is 02:00, "every evening at 8" 20:00, "every morning at 6" 06:00 on the 12-hour clock
      // too, "every night at midnight" 00:00; `onPartClock`). A day said with it ("every morning
      // tomorrow") is that day's. (Release 1.5.7 audit, times H3, H4, M3, M6.)
      if (rep?.part) {
        const kind = partKind(rep.part);
        const hourF = b?.hour?.found ?? (b && (b.found.r.start.isCertain("hour") || /midnight|minuit/i.test(b.found.text)) ? b.found : null);
        const fx = hourF ? onPartClock(kind, hourF.text, true) : null;
        if (fx) h = fx.h;
        else if (!hourF) h = kind === "noon" ? 12 : (partHour(rep.part) ?? 9);
        if (!hourF) ((m = 0), (due = due && new Date(due.getFullYear(), due.getMonth(), due.getDate(), h)));
      }
      // (A day typed with a daily repeat is its first one's: "every morning next week".)
      const from = due && dayTyped && attached && (repeat.freq === "day" || repeat.freq === "weekday") && !sameDay(due, ref) && due > ref ? new Date(due.getFullYear(), due.getMonth(), due.getDate(), 0, 0, 0, -1) : ref;
      due = firstOccurrence(repeat, h, m, from < ref ? ref : from);
      if (repeat.freq === "week" && !repeat.days?.length) repeat = { ...repeat, days: [due.getDay()] };
      if (repeat.freq === "month" && !repeat.monthday) repeat = { ...repeat, monthday: due.getDate() };
      if (until) {
        // (Never ending before its first time: a weekday said on that day is the next one, "until
        // Friday" said on a Friday; any other end before it is no end, and its words stay.)
        const first = new Date(due.getFullYear(), due.getMonth(), due.getDate());
        const end = new Date(until.end);
        while (until.weekday && end < first) end.setDate(end.getDate() + 7);
        if (end >= first) {
          repeat = { ...repeat, ends: { kind: "on", date: new Date(end.getFullYear(), end.getMonth(), end.getDate(), 12).getTime() } };
          marks.push(...until.marks);
          text = text.replace(HIDDEN_RUN, " ");
        } else text = text.replace(HIDDEN_RUN, until.words);
      }
    }
  }
  // (A space typed before « : » or « ; » is the user's French; only one a cut left goes: "Call
  // Paul tomorrow: bring" is "Call Paul: bring", also in a line with « ? » typed French-style.
  // Release 1.5.7 audits, times H1, marks L1, then L4.)
  text = text
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim()
    .replace(/[,;:]$/, "")
    .trim();
  // (What a cut leaves: a dash at an end, "Pills - every evening"; two commas, "Pills, every
  // evening, with food"; empty brackets or an open one, "Pills (every evening)"; a stop leading the
  // line, "Until Friday, every morning: stretch". Release 1.5.7 audits, times H1, then L1–L3.)
  if (due || repeat)
    text = text
      .replace(/([,;])(?:\s*[,;])+/g, "$1")
      .replace(/\(\s*\)|\[\s*\]/g, "")
      .replace(/\s*[([]\s*$/, "")
      .replace(/^\s*[,;:]+/, "")
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([,.])/g, "$1")
      .replace(/\s+[-–—]+$/, "")
      .replace(/^[-–—]+\s+/, "")
      .replace(/^[\s.,;:!?…\-–—]+$/, "")
      .trim();
  if (base != null) text = unhide(text, raw, kept, base);
  // (Words given back first: a space kept with them is the user's.)
  text = text.replace(/(\S*)(\s+)([;:])/g, (all, w: string, sp: string, p: string) => (raw.includes(w + sp + p) ? all : w + p));
  return { text, due, tag, deadline, repeat, board: at, dayTyped, ...(partHm != null ? { partHm } : {}), ...(due ? { marks: joinMarks(marks, raw) } : {}) };
}

/** Marks in order, those with only spaces between them one ("every Monday" "at 9am"). */
function joinMarks(marks: [number, number][], raw: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of [...marks].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && (m[0] <= last[1] || !raw.slice(last[1], m[0]).trim())) last[1] = Math.max(last[1], m[1]);
    else out.push([...m]);
  }
  return out;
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
  const b = bestTime(text, ref);
  if (!b) return null;
  const { r, text: said } = b.found;
  const d = dueAt(b, ref);
  const hour = r.start.isCertain("hour") || !!b.hour;
  const day = r.start.isCertain("day") || r.start.isCertain("weekday") || DAY_WORDS.test(said);
  // (Not the space or the comma beside a length: chrono's words may run up to it.)
  // (A day and its hour said apart: the mark goes over both, and what is between.)
  const from = b.hour ? Math.min(b.start, b.hour.start) : b.start;
  const to = b.hour ? Math.max(b.end, b.hour.end) : b.end;
  const words = text.slice(from, to);
  const lead = words.match(/^[\s,(]*/)![0].length;
  return { index: from + lead, length: words.slice(lead).replace(/[\s,)]+$/, "").length, due: d, certain: hour && day };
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

/** The #tag that names a note whole, in the words it shows: "Ribbon · Great Pantry" →
 * "ribbon-great-pantry" (letters and digits kept, accents too; anything else joins with "-").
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
