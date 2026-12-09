// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a typed line means: its text, a time (French or English: "15h", "demain 9h", "3pm",
// "tomorrow"), a #group naming the note it goes into and an @board naming the board it goes to.
import * as chrono from "chrono-node";
import { findRepeat, firstOccurrence } from "./repeat";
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
const DATE_ENDS = String.raw`(?=\s*(?:$|[,;!?)]|\.(?!\d)|:(?!\d)|\d|(?:[àa@]|at|vers|d[èe]s|avant|by|before|matin|midi|soir|nuit|apr[eè]s-midi|au\s+(?:matin|soir)|au\s+plus\s+tard|at\s+the\s+latest|morning|noon|afternoon|evening|night)(?![\p{L}\p{N}])))`;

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
  if (/\b(?:evening|tonight|night)\b|soir|(?<!mi)nuit/i.test(text)) return 19;
  if (/apr[eè]s-?midi|afternoon/i.test(text)) return 15;
  if (/morning|matin/i.test(text)) return 9;
  return null;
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
 * written (03:00, 04:30); on the 12-hour clock the afternoon, never 3 in the night. */
function dueOf({ r, text }: Found, ref: Date): Date {
  const d = r.start.date();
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
  } else if (i18n.hour12 && !r.start.isCertain("meridiem") && /(?:^|\s)(?:at|@|à|a)\s*[1-6](?::[0-5]\d)?(?:$|\s)/i.test(text)) {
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
/** « pour » right before the line's last hour (« Table pour 20 h », « pour 20h ») says when, not
 * how long: chrono's French reads « pour 20h » as "20 hours from now" (tomorrow 06:30), so the
 * parsers read it as « vers » (four letters for four: `readable`). */
const POUR_END = new RegExp(String.raw`(?<![\p{L}\p{N}'’-])pour(?=\s+(?:[01]?\d|2[0-3])\s*h(?:\s*[0-5]\d)?[${CLOSING}]*$)`, "iu");
const MONTH_AFTER = String.raw`\s*(?:janv(?:ier)?|f[ée]vr(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[uû]t|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[ée]c(?:embre)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?)\.?(?![\p{L}])`;
const SPACED_HOUR = new RegExp(String.raw`(?<!(?:^|[^\p{L}\p{N}-])(?:dans|in)\s+)(?<![\p{L}\p{N}])([01]?\d|2[0-3])\s+h(?:\s*([0-5]\d)(?!${MONTH_AFTER}))?(?![\p{L}\p{N}])`, "giu");
function readable(line: string, clearFrom = -1): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  const pour = line.search(POUR_END);
  const keep = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      text += pour >= 0 && i >= pour && i < pour + 4 ? "vers"[i - pour] : line[i] === "’" ? "'" : line[i];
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
    if (!m[2] && !de && !part && !afterRepeat && !end && !CLEAR_HOUR_BEFORE.test(before)) continue;
    keep(last, s);
    // The hour's digits, its "h", its minutes' digits: each where it was.
    const hEnd = s + m[1].length;
    keep(s, hEnd);
    const h = s + m[0].toLowerCase().indexOf("h", m[1].length);
    keep(h, h + 1);
    if (m[2]) {
      const mm = s + m[0].length - m[2].length;
      keep(mm, mm + m[2].length);
    }
    last = s + m[0].length;
  }
  keep(last, line.length);
  return { text, at };
}

/** The best time in `line` (the longest found, French or English), where it is in the line.
 * A "à" / "a" chrono's French reads as « à » but glued to the word before it ("Backup data 3pm",
 * "Call Léa 8pm": "a 3pm") stays that word's last letter. (Fix B, board H1.) */
function bestTime(line: string, ref: Date, clearFrom = -1): { found: Found; start: number; end: number } | null {
  const opts = { forwardDate: true };
  const { text: read, at } = readable(line, clearFrom);
  const all: Found[] = [...fr.parse(read, ref, opts), ...en.parse(read, ref, opts)].map((r) => {
    const glued = r.index > 0 && /\p{L}/u.test(read[r.index - 1]) ? r.text.match(/^[àa]\s*/i) : null;
    return glued ? { r, index: r.index + glued[0].length, text: r.text.slice(glued[0].length) } : { r, index: r.index, text: r.text };
  });
  // Bare numbers ("2 bags") are not times; nor a duration written « 2 h » (`readable` joins it
  // when it is an hour), nor a word's start (« soir » in « soirée »), nor a word's "-in"
  // ("Check-in 14h"). (Last fix round, times M2, M5, L5.)
  const real = all.filter(
    (f) =>
      /[a-zà-ÿ:]/i.test(f.text) &&
      !/^(?:de\s+)?\d{1,2}\s+h(?:\s*\d{1,2})?$/i.test(f.text.trim()) &&
      !/[\p{L}\p{N}]/u.test(read[f.index + f.text.length] ?? "") &&
      !(read[f.index - 1] === "-" && /^(?:in|dans)\s/i.test(f.text)),
  );
  if (!real.length) return null;
  const found = real.sort((a, b) => b.text.length - a.text.length)[0];
  return { found, start: at[found.index], end: at[found.index + found.text.length - 1] + 1 };
}

/** The line without the joining word its time was cut from at its end ("Call Chanel at",
 * « Payer avant », « Dentiste vers », "Call mom in the", "Call Paul the"). A capital "A" is a
 * letter ("Plan A tomorrow"), a verb's "by" stays ("Stand by tomorrow"), and "around" / "about"
 * go only before an hour ("Call around 3pm", but "Think about tomorrow"). (Last fix round,
 * times L4.) */
function dropJoining(text: string, said: string): string {
  const m = text.match(/(^|\s+)(à|a|at|le|the|on|de|from|pour|for|avant|before|by|vers|d[èe]s|d['’]ici|jusqu['’]à|in\s+the|around|about|l['’])\s*$/i);
  if (!m || m.index == null) return text;
  const w = m[2];
  const rest = text.slice(0, m.index);
  if (w === "A") return text;
  if (/^by$/i.test(w) && /(?:^|\s)(?:stand|drop|stop|come|swing|pass|go|get)$/i.test(rest)) return text;
  if (/^(?:around|about)$/i.test(w) && !/^\d/.test(said.trim())) return text;
  return rest;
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
  let dayTyped = false;
  let partHm: number | undefined;
  if (kind === "task") {
    const bang = text.match(/\s*!\s*$/);
    if (bang && text.trim().length > 1) {
      deadline = true;
      text = text.slice(0, bang.index);
    }
    const rep = findRepeat(text);
    let repAt = -1;
    if (rep) {
      repeat = rep.rule;
      const head = text.slice(0, rep.index);
      // (At the line's start, no colon or comma left leading it: « Tous les 15 : loyer ».)
      const tail = text.slice(rep.index + rep.length);
      text = head + " " + (head.trim() ? tail : tail.replace(/^\s*[,;:]/, ""));
      repAt = head.length;
    }
    const b = bestTime(text, ref, repAt);
    if (b) {
      const { r, text: said } = b.found;
      due = dueOf(b.found, ref);
      const part = PART_OF_DAY.test(said.trim()) && !r.start.isCertain("weekday");
      dayTyped = !part && (r.start.isCertain("day") || r.start.isCertain("weekday") || DAY_WORDS.test(said));
      if (part) {
        const d = r.start.date();
        partHm = r.start.isCertain("hour") ? d.getHours() * 60 + d.getMinutes() : (partHour(said) ?? d.getHours()) * 60;
      }
      // A joining word the time was cut from right after, at the line's start: « Le 3 mars
      // anniversaire », "The 24th: rent". (Fix B, board L3.)
      const before = text.slice(0, b.start).replace(/^\s*(?:le|la|the|on)\s*$/i, "");
      // (Cut from the line's start: no colon or comma left leading it, "The 24th: rent".)
      text = before.trim() ? before + text.slice(b.end) : text.slice(b.end).replace(/^\s*[,;:]/, "");
      // Leftover joining words: "Call Chanel à" / "Call Chanel at" / « Payer avant » /
      // « l’après-midi » (or the whole line: "le").
      text = dropJoining(text, said);
    }
    if (repeat) {
      // A day typed beside a repeat with none of its own says which: "each month on the 15th",
      // « chaque mois le 15 », "every week on Friday". (Fix B, board H2.)
      if (due && dayTyped) {
        if (repeat.freq === "week" && !repeat.days?.length) repeat = { ...repeat, days: [due.getDay()] };
        if (repeat.freq === "month" && !repeat.monthday) repeat = { ...repeat, monthday: due.getDate() };
      }
      // The first occurrence, at the time typed (else 09:00).
      const h = due ? due.getHours() : 9;
      const m = due ? due.getMinutes() : 0;
      due = firstOccurrence(repeat, h, m, ref);
      if (repeat.freq === "week" && !repeat.days?.length) repeat = { ...repeat, days: [due.getDay()] };
      if (repeat.freq === "month" && !repeat.monthday) repeat = { ...repeat, monthday: due.getDate() };
    }
  }
  text = text.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim().replace(/[,;:]$/, "").trim();
  return { text, due, tag, deadline, repeat, board: at, dayTyped, ...(partHm != null ? { partHm } : {}) };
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
  const d = dueOf(b.found, ref);
  const hour = r.start.isCertain("hour");
  const day = r.start.isCertain("day") || r.start.isCertain("weekday") || DAY_WORDS.test(said);
  return { index: b.start, length: b.end - b.start, due: d, certain: hour && day };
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
