// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The words of a calculation being made (components/lists/CalcMaker.svelte): its sentence piece by piece
// (calcSay.ts), what to do about one that is refused, and the names offered as one types. Typed words are
// read and printed by Rust (`backend.calcTry`), never here.
import { choiceNamed, readNumber, showDate, showNumber, typedNumber } from "./cells";
import { i18n, t, type Key } from "./i18n.svelte";
import { isDay, linksOf, sortIn, TASKS, wayOf, type Cond, type CondIs, type Details, type How, type Part, type Say, type Sign } from "./calcSay";
import type { VaultRefusal } from "./vaultWords";

const TASK_WORDS: Readonly<Record<string, Key>> = { name: "Name", open: "Tasks to do", done: "Tasks done", next: "Next time" };
export const nameOf = (d: Details, own: string): string => (Object.hasOwn(TASKS, own) ? t(TASK_WORDS[own]) : (d.field(own)?.name ?? "…"));

// ---- The sentence ----

const HOW_WORDS: Readonly<Record<How, Key>> = {
  sum: "Add up",
  average: "Average (sentence)",
  smallest: "Smallest (sentence)",
  largest: "Largest (sentence)",
  count: "Count",
  share: "Percentage",
  earliest: "Earliest (sentence)",
  latest: "Latest (sentence)",
  join: "List (sentence)",
  take: "Take",
};
export const howWord = (h: How): string => t(HOW_WORDS[h]);
export type Shape = "own" | "days" | "if";
const SHAPE_WORDS: Readonly<Record<Shape, Key>> = { own: "Calculate", days: "Count the days", if: "Show (sentence)" };
export const shapeWord = (s: Shape): string => t(SHAPE_WORDS[s]);
export const SIGNS: Readonly<Record<Sign, { sign: string; word: Key }>> = {
  "+": { sign: "+", word: "plus (sign)" },
  "-": { sign: "−", word: "minus (sign)" },
  "*": { sign: "×", word: "times (sign)" },
  "/": { sign: "÷", word: "divided by (sign)" },
};

/** A value in words. (`like`: the detail it is compared with, whose unit and choices it has.) */
export function partWords(p: Part, d: Details, like?: string): string {
  if ("own" in p) return nameOf(d, p.own);
  if ("today" in p) return t("today");
  const f = like == null ? undefined : d.field(like);
  if ("n" in p) return f ? showNumber(p.n, f.options) : typedNumber(p.n).replace("-", "−");
  if (!p.t) return t("nothing");
  if (isDay(p.t)) return showDate(p.t);
  return f && choiceNamed(f, p.t) ? p.t : t("“{words}”", { words: p.t });
}
// (Beside a number or words · beside a day · beside "today" or another date.)
const COND_WORDS: Readonly<Record<Exclude<CondIs, "empty" | "filled" | "ticked" | "unticked">, readonly [Key, Key, Key]>> = {
  is: ["{col} is {to} (where)", "{col} is on {to} (where)", "{col} is on {to} (where, today)"],
  not: ["{col} isn’t {to} (where)", "{col} isn’t on {to} (where)", "{col} isn’t on {to} (where, today)"],
  before: ["{col} is under {to} (where)", "{col} is before {to} (where)", "{col} is before {to} (where, today)"],
  after: ["{col} is over {to} (where)", "{col} is after {to} (where)", "{col} is after {to} (where, today)"],
  upto: ["{col} is at most {to} (where)", "{col} is {to} or before (where)", "{col} is {to} or before (where, today)"],
  from: ["{col} is at least {to} (where)", "{col} is {to} or after (where)", "{col} is {to} or after (where, today)"],
};
/** "Paid is ticked", « Échéance est avant aujourd’hui ». */
export function condWords(c: Cond, d: Details): string {
  const col = nameOf(d, c.col);
  if (c.is === "ticked") return t("{col} is ticked (where)", { col });
  if (c.is === "unticked") return t("{col} isn’t ticked (where)", { col });
  if (c.is === "empty") return t("{col} is empty (where)", { col });
  if (c.is === "filled") return t("{col} isn’t empty (where)", { col });
  const to = c.to ? partWords(c.to, d, c.col) : "…";
  return t(COND_WORDS[c.is][sortIn(d, c.col) !== "date" ? 0 : c.to && "t" in c.to ? 1 : 2], { col, to });
}

/** A piece of the sentence that can be chosen again (a `sign` and its `part` by their place). */
export type Slot = "how" | "what" | "through" | "only" | "first" | "from" | "to" | "cond" | "yes" | "no" | `sign${number}` | `part${number}`;
export interface Token {
  /** (Null: words between two choices.) */
  slot: Slot | null;
  words: string;
  /** What it is, for a screen reader. */
  label: string;
  /** Nothing chosen yet. */
  empty: boolean;
  /** (A comma stays with the words before it, never first on a line.) */
  comma?: boolean;
}
// (Each place's own mark, put by `t` where the language has it.)
const PLACES: Readonly<Record<string, string>> = Object.fromEntries(["how", "what", "through", "only", "from", "to", "yes", "no", "cond"].map((n) => [n, `\u0001${n}\u0001`]));
function laid(words: string, slots: Readonly<Record<string, Token>>, out: Token[] = []): Token[] {
  for (const [i, x] of words.split("\u0001").entries()) {
    const plain = x.trim().replace(/^, */, "");
    if (x.startsWith(",") && out.length) out.push({ ...out.pop()!, comma: true });
    if (i % 2) out.push(slots[x]);
    else if (plain) out.push({ slot: null, words: plain, label: "", empty: false });
  }
  return out;
}

/** The sentence, piece by piece, as it is read. */
export function tokensOf(s: Say, d: Details): Token[] {
  const slot = (at: Slot, words: string | null, label: Key): Token => ({ slot: at, words: words ?? t("Choose…"), label: t(label), empty: words == null });
  // (A detail taken out is to be chosen again.)
  const there = (own: string | null) => own != null && (Object.hasOwn(TASKS, own) || d.field(own) != null);
  const part = (at: Slot, p: Part | null, label: Key) => slot(at, p && (!("own" in p) || there(p.own)) ? partWords(p, d) : null, label);
  const how = slot("how", s.as === "cross" ? howWord(s.how) : shapeWord(s.as), "What it does");
  if (s.as === "own") return [how, part("first", s.first, "First value"), ...s.then.flatMap((x, i) => [slot(`sign${i}`, SIGNS[x.sign].sign, SIGNS[x.sign].word), part(`part${i}`, x.part, "Next value")])];
  if (s.as === "days") return laid(t("{how} from {from} to {to}", PLACES), { how, from: part("from", s.from, "From (a date)"), to: part("to", s.to, "To (a date)") });
  if (s.as === "if")
    return laid(t("{how} {yes} if {cond}, otherwise {no}", PLACES), { how, yes: part("yes", s.yes, "What it shows then"), cond: slot("cond", s.cond && there(s.cond.col) ? condWords(s.cond, d) : null, "When (a condition)"), no: part("no", s.no, "What it shows otherwise") });
  const bits = {
    how,
    what: slot("what", s.how === "join" && s.what === "name" ? t("the names") : there(s.what) ? nameOf(d, s.what!) : null, "Which detail"),
    through: slot("through", nameOf(d, s.through), "Of which link"),
    only: slot("only", s.only && there(s.only.col) ? condWords(s.only, d) : null, "Only which ones"),
  };
  const ways: Partial<Record<How, Key>> = { count: "{how} its {through}", share: "{how} of its {through} where {only}", take: "{how} {what} from its {through}", sum: "{how} {what} of its {through}", join: "{how} {what} of its {through}" };
  const out = laid(t(ways[s.how] ?? "{how} {what} of its {through} (average)", PLACES), bits);
  return s.only && s.how !== "share" ? laid(t(", only where {only}", PLACES), bits, out) : out;
}

/** The whole sentence in plain words, for a screen reader: "Hours times Rate". */
export const readAloud = (s: Say, d: Details): string =>
  tokensOf(s, d)
    .map((x) => (x.slot?.startsWith("sign") ? x.label : x.words) + (x.comma ? "," : ""))
    .join(" ");

// ---- Refused: what to do about it ----

/** After why a calculation can't be kept, what helps. "" when the reason says it all. */
export function remedy(no: VaultRefusal, name: string): string {
  const [a = "", b = ""] = no.names;
  if (no.why === "round") return t("Choose something that doesn’t itself use “{name}”.", { name });
  if (no.why === "type" && b) return t(a === "date" ? "A date is needed there." : a === "text" ? "Words are needed there." : "A number is needed there.");
  if (no.why === "gone") return a ? t("“{a}” was taken out: choose another, or put it back in “Change…”.", { a }) : t("Choose another.");
  return no.why === "unread" && /^\d{1,3}(,\d{3})+/.test(a) ? t("Write it without commas: {number}.", { number: a.replace(/,/g, "") }) : "";
}

/** The same for what was typed and isn't understood: how a percentage is written, that a number has no unit, that
 * two values need a sign between them. "" when nothing helps more. */
export function helped(no: VaultRefusal, text: string, kind: string, d: Details): string {
  if (no.why !== "unread") return "";
  const a = no.names[0] ?? "";
  const figures = /([+−-]?)\s*(\d[\d ,.\u00a0\u202f]*)\s*%/u.exec(text);
  const n = a === "%" && figures ? readNumber(figures[2].trim()) : null;
  if (n != null) {
    const percent = showNumber(n, { unit: i18n.lang === "fr" ? " %" : "%" });
    const added = figures![1] && text.slice(0, figures!.index).trim();
    if (!added) return t("Write {n} for {percent}.", { n: typedNumber(n / 100), percent });
    const by = typedNumber(1 + ((figures![1] === "+" ? 1 : -1) * n) / 100);
    return figures![1] === "+" ? t("To add {percent}, write × {n}.", { n: by, percent }) : t("To take {percent} off, write × {n}.", { n: by, percent });
  }
  // ("10kg", "2Hours".)
  const glued = /^\d+(\p{L}.*)$/u.exec(a)?.[1];
  const word = glued ?? a;
  const named = d.of(kind).find((f) => folded(word).startsWith(folded(f.name)) && !/^[\p{L}\p{N}]/u.test(word.slice(f.name.length)));
  if ((glued && !named) || /^\p{Sc}$/u.test(a) || (!named && /^\p{L}+$/u.test(a) && new RegExp(`\\d\\s*${a}(?!\\p{L})`, "u").test(text))) return t("Leave “{a}” out: a number is written alone.", { a: word });
  return named ? t("Put +, −, × or ÷ before “{a}”.", { a: named.name }) : "";
}

// ---- Typed: the signs, the names as they are written ----

/** Words of one's own, and names in brackets: left as they are typed, those not closed yet too. */
const KEPT = /"[^"]*"?|“[^”]*”?|«[^»]*»?|\[(?:[^\]]|\]\])*\]?/.source;
/** "*" as it reads, from any keyboard. */
export const signed = (text: string): string => text.replace(new RegExp(`${KEPT}|\\*`, "g"), (x) => (x === "*" ? "×" : x));
/** An "x" alone between two values, as people write "times" ("Price x 2", "2x Price"). (`names`: the details
 * it may be about, left as they are where they stand whole: "Hours x A4 x 2" with a detail "A4 x 2".) */
export function timesX(text: string, names: readonly string[] = []): string {
  const put = (s: string, kept: string) => s.replace(new RegExp(`${kept}|(?<=[\\p{L}\\p{N})\\]]\\s+|\\d)[xX](?=\\s*[\\d([]|\\s+\\p{L})`, "gu"), (x) => (/^x$/i.test(x) ? "×" : x));
  // (Only those an x stands in, the longest first: a detail named "x" alone never hides a "times".)
  const own = names.filter((n) => put(n, KEPT) !== n).sort((a, b) => b.length - a.length);
  const said = own.map((n) => `(?<![\\p{L}\\p{N}])${n.trim().split(/\s+/).map(anyCase).join("\\s+")}(?![\\p{L}\\p{N}])`);
  return put(text, [KEPT, ...said].join("|"));
}
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyCase = (word: string): string => [...word].map((c) => (/\p{L}/u.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : /['’]/.test(c) ? "['’]" : escaped(c))).join("");
/** The names a calculation of this kind may be about: its details', and those of the things it links. */
export const namesIn = (kind: string, d: Details): string[] => [kind, ...linksOf(d, kind).map((l) => wayOf(d, l)!.there)].flatMap((k) => d.of(k).map((f) => f.name));


/** What the calculator reads (calc/say.rs), as it is offered: with a bracket after it, or alone. */
export const TYPED = {
  en: { open: ["sum", "average", "smallest", "largest", "count", "share", "earliest", "latest", "round", "if", "empty", "week", "month"], alone: ["today", "open tasks", "done tasks", "next time", "where", "and", "or", "not"] },
  fr: { open: ["somme", "moyenne", "minimum", "maximum", "nombre", "part", "premier", "dernier", "arrondi", "si", "vide", "semaine", "mois"], alone: ["aujourd’hui", "tâches à faire", "tâches faites", "prochaine date", "où", "et", "ou", "non"] },
} as const;
const folded = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/gu, " ");
const OURS = new Set([...TYPED.en.alone, ...TYPED.fr.alone, "name", "nom", "pas"].map(folded));
/** A detail's name as it is typed: in brackets when it would be read otherwise. */
export const typedName = (name: string): string => (/^\p{L}[\p{L}\p{N} ’'-]*$/u.test(name) && !OURS.has(folded(name)) ? name : `[${name.replaceAll("]", "]]")}]`);

export interface Offer {
  name: string;
  /** What goes from `from` to the caret. */
  put: string;
}
/** What can come where the caret is: the names that begin as what is typed there, or, where one is due,
 * all of the details. `from`: where the name being typed begins. */
export function offersAt(text: string, caret: number, kind: string, d: Details, self: string | null): { from: number; offers: Offer[] } {
  const none = { from: caret, offers: [] };
  const before = text.slice(0, caret);
  // (Words of one's own: nothing is offered in them.)
  if ((before.match(/["“”«»]/g) ?? []).length % 2) return none;
  const run = /[\p{L}\p{N}’' -]*$/u.exec(before)![0];
  const start = caret - run.length;
  // (After "Projects.", and past "where": theirs.)
  const dot = before[start - 1] === "." ? dotOf(before.slice(0, start), kind, d) : undefined;
  const through = dot ?? whereOf(before, kind, d);
  const there = through ? wayOf(d, through)!.there : kind;
  const details: Offer[] = d.of(there).flatMap((f) => {
    if (f.id === self) return [];
    if (sortIn(d, f.id)) return [{ name: f.name, put: typedName(f.name) }];
    return through ? [] : [{ name: f.name, put: `${typedName(f.name)}.` }];
  });
  const mine = TYPED[i18n.lang];
  const ours: Offer[] = dot ? mine.alone.slice(1, 4).map((x) => ({ name: x, put: x })) : [...mine.open.map((x) => ({ name: x, put: `${x}(` })), ...mine.alone.map((x) => ({ name: x, put: x }))];
  const names = [...details, ...ours];
  // (The longest end of what is typed that begins a name: "and Days l" offers "Days left".)
  for (const m of run.matchAll(/(?<![\p{L}\p{N}])[\p{L}\p{N}]/gu)) {
    const typed = folded(run.slice(m.index));
    const fit = names.filter((n) => folded(n.name).startsWith(typed) && folded(n.name) !== typed);
    if (fit.length) return { from: start + m.index, offers: fit.slice(0, 6) };
    if (names.some((n) => folded(n.name) === typed.trim())) return none;
  }
  const due = !run.trim() ? dot != null || /(?:^|[+−\-×*÷/=<>≤≥≠,;(])\s*$/u.test(before) : /(?<!\p{L})(?:where|où|and|et|or|ou|not|non)\s+$/iu.test(before);
  return due ? { from: caret, offers: details.slice(0, 8) } : none;
}

/** What was typed with a name nobody has (`wrong`: as the calculator says it, up to the next sign) put right,
 * where it stands whole: the detail a letter or two apart, `name` as it is offered. One that only a linked thing
 * has is offered as it is read ("Projects.Price"). Null: none is meant, or it says so already; or it begins with
 * a number that would be lost ("10Hours": `helped` says what it needs). */
export function meantIn(text: string, wrong: string, kind: string, d: Details, self: string | null): { name: string; text: string } | null {
  // (Up to the next sign it may go on past a word of ours: "Prise where Paid".)
  const whole = wrong.trim();
  for (const word of new Set([whole, whole.split(/\s+(?:where|où)(?=\s|$)/iu)[0]].filter(Boolean)))
    for (const at of standing(text, word)) {
      const near = nearest(word, throughAt(text.slice(0, at.from), kind, d), kind, d, self);
      const put = near && text.slice(0, at.from) + near.put + text.slice(at.to);
      if (near && losesNumber(word, near.name)) continue;
      if (near && put !== text && folded(near.put) !== folded(word)) return { name: near.name, text: put! };
    }
  return null;
}
const losesNumber = (typed: string, name: string): boolean => {
  const n = /^\d[\d.,]*/.exec(typed.trim())?.[0];
  return n != null && !name.split(".").some((x) => x.startsWith(n));
};
/** Where these words stand whole, outside words of one's own, their brackets with them. */
function standing(text: string, word: string): { from: number; to: number }[] {
  const said = escaped(word);
  const found = [...text.matchAll(new RegExp(`"[^"]*"?|“[^”]*”?|«[^»]*»?|\\[${said}\\]|(?<![\\p{L}\\p{N}[])${said}(?![\\p{L}\\p{N}\\]])`, "giu"))];
  return found.flatMap((m) => (/^["“«]/.test(m[0]) ? [] : [{ from: m.index, to: m.index + m[0].length }]));
}
/** The link whose things are named after these words: "sum(Projects.", "sum(Projects.Price where ". */
const throughAt = (before: string, kind: string, d: Details): string | undefined => dotOf(before, kind, d) ?? whereOf(before, kind, d);
function dotOf(before: string, kind: string, d: Details): string | undefined {
  const dot = /\.\s*$/.exec(before);
  const to = dot && folded(before.slice(0, dot.index)).replace(/\]$/, "");
  return to ? linksOf(d, kind).find((l) => to.endsWith(folded(nameOf(d, l)))) : undefined;
}
function whereOf(before: string, kind: string, d: Details): string | undefined {
  const past = [...before.matchAll(/(?<!\p{L})(?:where|où)(?=\s)/giu)].pop();
  const after = past ? before.slice(past.index + past[0].length) : "";
  return past && !/\)/.test(after.replace(/\([^()]*\)/g, "")) ? linksOf(d, kind).find((l) => folded(before.slice(0, past.index)).includes(folded(nameOf(d, l)))) : undefined;
}
/** The detail meant by a name that isn't known there, and how it is typed. (`through`: said of what that link
 * names, else of the thing itself.) */
function nearest(typed: string, through: string | undefined, kind: string, d: Details, self: string | null): { name: string; put: string } | null {
  const a = folded(typed.trim());
  const own = d.of(through ? wayOf(d, through)!.there : kind).map((f) => ({ f, name: f.name, put: typedName(f.name) }));
  const theirs = through ? [] : linksOf(d, kind).flatMap((l) => d.of(wayOf(d, l)!.there).map((f) => ({ f, name: `${nameOf(d, l)}.${f.name}`, put: `${typedName(nameOf(d, l))}.${typedName(f.name)}` })));
  let best: { name: string; put: string } | null = null;
  let least = a.length < 5 ? 2 : 3;
  for (const { f, name, put } of [...own, ...theirs]) {
    const n = f.id === self ? least : apart(a, folded(f.name));
    if (n < least) [best, least] = [{ name, put }, n];
  }
  return best;
}
/** How many letters apart two words are. */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}
