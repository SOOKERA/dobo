// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How each type of detail is shown and typed, in one place: a table's cell, a page's head, a thing's
// card, a total, a calculation as it is made all say a value the same way, in English and in French,
// and read what is typed the same way. A number typed is never read as another than a calculation
// would read (calc.rs); what a calculation can't tell ("1,000" in English, two parts to it) is
// plain here, where one number is all there is.
//
// Pure: what a link shows is asked of `look` (links.svelte.ts `thingLook`).
import { parseCapture } from "./capture";
import { dateFmt, i18n, t, type Key } from "./i18n.svelte";
import type { CalcErr, Cell, ThingField } from "./types";
import type { ThingLook } from "./writing/setup";

/** What the thing at an address shows now (null: gone). */
export type LookOf = (address: string) => ThingLook | null;
const NOTHING: LookOf = () => null;

/** What a detail's values are, for showing, comparing, adding up: a calculation is what it gives. */
export type CellSort = "text" | "number" | "date" | "choice" | "tick" | "web" | "things";
export function sortOf(f: Pick<ThingField, "type" | "options">): CellSort {
  if (f.type === "calc") return f.options.gives ?? "number";
  return f.type === "link" || f.type === "back" ? "things" : f.type;
}
/** Typed by the person (a calculation never is). */
export const isTyped = (f: Pick<ThingField, "type">): boolean => f.type !== "calc";

// ---- Numbers and money ----

/** The figures a number is kept to (calc.rs): the most a computer holds for certain. */
const FIGURES = 15;
const NBSP = "\u00a0";

/** To so many decimals, half away from zero, read as it is written: 1.005 to 2 is 1.01 (as calc.rs). */
function rounded(n: number, places: number): number {
  const [f, exp] = Math.abs(n).toExponential().split("e");
  const figures = f.replace(".", "");
  const keep = Number(exp) + 1 + places;
  if (keep >= figures.length) return n + 0;
  if (keep < 0) return 0;
  return Math.sign(n) * Number(`${Number(figures.slice(0, keep)) + (figures[keep] >= "5" ? 1 : 0)}e${-places}`) + 0;
}

/** A number as it is read, to its detail's decimals: what a filter compares. */
export const asShown = (n: number, o: { decimals?: number }): number => (o.decimals == null ? n : rounded(n, o.decimals));

const formats = new Map<string, Intl.NumberFormat>();
function digits(n: number, grouped: boolean, decimals?: number): string {
  const id = `${i18n.locale}|${grouped}|${decimals ?? ""}`;
  let f = formats.get(id);
  if (!f) {
    const by = decimals == null ? { maximumSignificantDigits: FIGURES } : { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
    formats.set(id, (f = new Intl.NumberFormat(i18n.locale, { useGrouping: grouped, ...by })));
  }
  return f.format(n);
}

/** A number as it is read: "1,920 €", « 1 920 € », "12.50 €", "2021". Its decimals show only when it
 * has any, then all of them; its thousands stand apart from 10,000 on, or from 1,000 with a unit (a
 * year stays a year). */
export function showNumber(n: number, o: { unit?: string; decimals?: number } = {}): string {
  const v = o.decimals == null ? n : rounded(n, o.decimals);
  const unit = (o.unit ?? "").replace(/ /g, NBSP);
  return digits(v + 0, Math.abs(v) >= (unit ? 1000 : 10_000), Number.isInteger(v) ? undefined : o.decimals) + unit;
}
/** The same in a field, to be changed: no unit, no thousands apart, the language's own mark. */
export const typedNumber = (n: number): string => digits(n, false);

/** A number as typed, its unit after it or not (null: not one that can be kept). Both a point and a comma: the
 * last one is the decimals'. One alone: the decimals', but a comma in English before three figures ("1,920"). */
export function readNumber(typed: string, unit = ""): number | null {
  const n = numberIn(typed, unit);
  return n === "figures" ? null : n;
}
/** Why what is typed isn't kept as a number: it isn't one, or it has more figures than a computer holds for
 * certain (an order's number, a card's: another would be kept in its place). */
export const notNumber = (typed: string, unit = ""): { why: "type"; names: [string] } | { why: "figures"; names: [] } =>
  numberIn(typed, unit) === "figures" ? { why: "figures", names: [] } : { why: "type", names: ["number"] };
function numberIn(typed: string, unit: string): number | "figures" | null {
  let s = typed.replace(/[\s\u00a0\u202f]+/g, " ").replace(/[−–]/g, "-").trim();
  const u = unit.replace(/[\s\u00a0\u202f]+/g, " ").trim().toLowerCase();
  if (u && s.toLowerCase().endsWith(u)) s = s.slice(0, -u.length).trim();
  else if (u && s.toLowerCase().startsWith(u)) s = s.slice(u.length).trim();
  const m = /^([+-]?) ?(\d[\d ,.]*|[.,]\d+)$/.exec(s);
  if (!m) return null;
  const body = m[2];
  const points = body.split(".").length - 1;
  const commas = body.split(",").length - 1;
  // (The mark of the decimals, and the one that stands between thousands.)
  let mark = "";
  if (points && commas) mark = body.lastIndexOf(".") > body.lastIndexOf(",") ? "." : ",";
  else if (points === 1) mark = ".";
  else if (commas === 1) mark = i18n.lang === "en" && /^[1-9]\d{0,2},\d{3}$/.test(body) ? "" : ",";
  const at = mark ? body.lastIndexOf(mark) : body.length;
  const [whole, part] = [body.slice(0, at), body.slice(at + 1)];
  if (!/^\d*$/.test(part) || !/^(\d*|\d{1,3}( \d{3})+|\d{1,3}(,\d{3})+|\d{1,3}(\.\d{3})+)$/.test(whole) || (mark && whole.includes(mark))) return null;
  const plain = whole.replace(/[ ,.]/g, "");
  // (Zeros before the first figure, or after the last, say nothing more.)
  if ((plain + part).replace(/^0+|0+$/g, "").length > FIGURES) return "figures";
  const n = Number(`${plain || "0"}.${part || "0"}`);
  return Number.isFinite(n) ? (m[1] === "-" ? -n : n) + 0 : null;
}

// ---- Dates ("2026-12-21", no hour, no time zone) ----

const iso = (y: number, m: number, d: number): string | null => {
  const at = new Date(y, m - 1, d, 12);
  at.setFullYear(y);
  return y >= 1 && y <= 9999 && at.getMonth() === m - 1 && at.getDate() === d ? `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
};
/** A date as a Date, at noon there (null: not a date). */
export function dayAt(date: unknown): Date | null {
  const m = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  if (!m || iso(+m[1], +m[2], +m[3]) == null) return null;
  const at = new Date(+m[1], +m[2] - 1, +m[3], 12);
  at.setFullYear(+m[1]);
  return at;
}
/** The day of a Date, as a detail keeps it. */
export const dateOf = (d: Date): string => iso(d.getFullYear(), d.getMonth() + 1, d.getDate())!;

const noon = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
/** Half a year: a date without its year is the nearest one. */
const NEAR = 183;
/** Two figures of a year: the nearest one that isn't more than 20 years ahead ("85" is 1985, "30" 2030). */
function yearOf(said: string, now: Date): number {
  if (said.length > 2) return +said;
  const last = now.getFullYear() + 20;
  return last - ((((last - +said) % 100) + 100) % 100);
}

/** A date as it is read: "22 Nov" this year, "Fri 8 Jan" in the months to come (its day of the week
 * tells it from last January's), "3 Aug 2024" further off. `long`: "22 November" (a page's head). */
export function showDate(date: string, o: { now?: Date; long?: boolean } = {}): string {
  const d = dayAt(date);
  if (!d) return date;
  const now = o.now ?? new Date();
  const days = Math.round((d.getTime() - noon(now)) / 86_400_000);
  const month = o.long ? "long" : "short";
  if (days > 0 && days <= NEAR) return dateFmt({ weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", "");
  if (days <= 0 && d.getFullYear() === now.getFullYear()) return dateFmt({ day: "numeric", month }).format(d);
  return dateFmt({ day: "numeric", month, year: "numeric" }).format(d);
}
/** The same in a field, to be changed: its year always there. */
export const typedDate = (date: string): string => {
  const d = dayAt(date);
  return d ? dateFmt({ day: "numeric", month: "short", year: "numeric" }).format(d) : date;
};

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
const MONTHS = [
  ["january", "janvier"],
  ["february", "fevrier"],
  ["march", "mars"],
  ["april", "avril"],
  ["may", "mai"],
  ["june", "juin"],
  ["july", "juillet"],
  ["august", "aout"],
  ["september", "septembre"],
  ["october", "octobre"],
  ["november", "novembre"],
  ["december", "decembre"],
];
const DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche".split("|");
/** A month by its name or its beginning, in either language (1 to 12; 0: none, or two). */
function monthOf(word: string): number {
  const at = word.length < 3 ? [] : MONTHS.flatMap((names, i) => (names.some((n) => n.startsWith(word)) ? [i + 1] : []));
  return at.length === 1 ? at[0] : 0;
}

/** A date as typed, the day first as both languages say it here: "22 Nov", "22/11/2025", « 1er mars »,
 * "Nov 22", "2026-12-21", "tomorrow", « vendredi », "in 3 days". Without its year, the nearest one.
 * Null: not a date (nor is a day with an hour, or a repeat). `itself`: only one that says its day by itself,
 * its year too, never words that count from today. */
export function readDate(typed: string, now = new Date(), itself = false): string | null {
  let s = plain(typed.trim()).replace(/[\s\u00a0\u202f,]+/g, " ").trim();
  if (!s || s.length > 60) return null;
  const whole = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (whole) return iso(+whole[1], +whole[2], +whole[3]);
  // (The day of the week a date is shown with says nothing more.)
  s = s.replace(/^(?:on |le |the )/, "");
  const named = /^([a-z]{2,})\.? (?=.*\d)/.exec(s);
  // (« mar. 22 déc. » is a Tuesday; "Mar 22", in March.)
  if (named && named[1].length > 2 && DAYS.some((d) => d.startsWith(named[1])) && (!monthOf(named[1]) || /^\d{1,2}[a-z]* [a-z]/.test(s.slice(named[0].length)))) s = s.slice(named[0].length);
  const figures = /^(\d{1,2})([/.\- ])(\d{1,2})(?:\2(\d{4}|\d{2}))?$/.exec(s);
  const words = /^(\d{1,2})(?:er|st|nd|rd|th)?[ -]?([a-z]+)\.?(?:[ -](\d{4}|\d{2}))?$/.exec(s) ?? /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}|\d{2}))?$/.exec(s);
  const [a, b] = words ? (/^\d/.test(words[1]) ? [words[1], words[2]] : [words[2], words[1]]) : ["", ""];
  const said = figures ? { d: +figures[1], m: +figures[3], y: figures[4] } : words && monthOf(b) ? { d: +a, m: monthOf(b), y: words[3] } : null;
  if (figures?.[2] === " " && !figures[4]) return null;
  if (said) {
    if (said.y) return iso(yearOf(said.y, now), said.m, said.d);
    if (itself) return null;
    const at = noon(now);
    const near = [-1, 0, 1].flatMap((k) => dayAt(iso(now.getFullYear() + k, said.m, said.d)) ?? []);
    near.sort((x, y) => Math.abs(x.getTime() - at) - Math.abs(y.getTime() - at));
    return near.length ? dateOf(near[0]) : null;
  }
  // (Its words as the entry line reads them; a length of time alone, from now.)
  if (itself) return null;
  if (/:|\d\s*(?:h|am|pm|min)|hour|heure|minute|\b(?:last|past|derni|passe)/.test(s)) return null;
  const p = parseCapture(typed.trim(), "task", now, { tags: false, span: true });
  return p.due && !p.text && !p.repeat && !p.deadline ? dateOf(p.due) : null;
}

// ---- Web addresses ----

/** The address a web detail opens (null: not one Dobo opens). Only http and https, never another
 * kind of address. */
export function webHref(text: string): string | null {
  const s = text.trim();
  if (/[\s<>"]/.test(s) || !s) return null;
  if (/^https?:\/\/[^/?#]/i.test(s)) return s.replace(/^https?/i, (m) => m.toLowerCase());
  // ("example.com/prices": a name and its ending, no other scheme.)
  return /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}(?::\d{2,5})?(?:[/?#].*)?$/u.test(s) ? `https://${s}` : null;
}
/** The same, short: "example.com/prices". */
export const showWeb = (text: string): string =>
  text
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/^([^/?#]+)\/$/, "$1");

// ---- Choices ----

export interface Choice {
  id: string;
  name: string;
  colour?: string;
}
/** The choices a cell holds (one today; several, a space between their ids), those still there, in
 * the detail's own order. */
export function choicesIn(f: Pick<ThingField, "options">, cell: Cell | null | undefined): Choice[] {
  if (typeof cell !== "string") return [];
  const held = cell.split(/\s+/);
  return (f.options.choices ?? []).filter((c) => held.includes(c.id));
}
/** The choice of that name, whatever its capitals and accents. */
export const choiceNamed = (f: Pick<ThingField, "options">, name: string): Choice | undefined => {
  const all = f.options.choices ?? [];
  return all.find((c) => c.name === name.trim()) ?? all.find((c) => plain(c.name) === plain(name.trim()));
};

// ---- Shown ----

/** A value, ready to be drawn (cellHtml.ts, or by a component of its own). */
export type Shown =
  | { as: "nothing" }
  /** Nothing to show, and why (its tip). */
  | { as: "why"; why: string }
  | { as: "words"; text: string }
  | { as: "number"; text: string }
  | { as: "date"; text: string }
  | { as: "tick"; on: boolean }
  | { as: "choices"; choices: Choice[] }
  /** `href`: what it opens, outside Dobo. */
  | { as: "web"; text: string; href: string }
  | { as: "things"; things: { address: string; look: ThingLook }[] };

const WHY: Readonly<Record<CalcErr, Key>> = {
  zero: "This would divide by zero.",
  round: "This goes round in circles.",
  type: "There are words where a number or a date goes.",
  gone: "A detail it reads isn’t there any more.",
  big: "This number is too big for Dobo.",
  unread: "This Dobo can’t read this calculation.",
};
/** Why a calculation gives nothing, in words. (One a newer Dobo's: it can't be read here.) */
export const errWords = (e: CalcErr): string => t(WHY[e] ?? WHY.unread);
/** The name of the detail a calculation read and that was taken out, asked of whoever knows them all
 * (kinds.svelte.ts). */
export const missing = { nameOf: (_: Pick<ThingField, "options">): string | null => null };
function errSaid(f: Pick<ThingField, "options">, e: CalcErr): string {
  const a = e === "gone" ? missing.nameOf(f) : null;
  return a == null ? errWords(e) : t("It reads “{a}”, which was taken out.", { a });
}

/** What was typed under another type ("about 300" in what is a number now): never shown as if it
 * were one, kept until something else is typed. */
const notA = (sort: CellSort, words: string): Shown => {
  const a = words.length > 60 ? `${words.slice(0, 59)}…` : words;
  if (sort === "number") return { as: "why", why: t("“{a}” isn’t a number.", { a }) };
  if (sort === "date") return { as: "why", why: t("“{a}” isn’t a date.", { a }) };
  return { as: "why", why: t("It says “{a}”, from before it was this type.", { a }) };
};

/** What a detail's cell shows. `cell` left out or null: nothing there. */
export function showCell(f: Pick<ThingField, "type" | "options">, cell: Cell | null | undefined, look: LookOf = NOTHING, o: { now?: Date; long?: boolean } = {}): Shown {
  const sort = sortOf(f);
  // (An unticked tick is never kept: it is a box all the same.)
  if (cell == null || cell === "") return sort === "tick" ? { as: "tick", on: false } : { as: "nothing" };
  if (typeof cell === "object" && !Array.isArray(cell)) return { as: "why", why: errSaid(f, cell.err) };
  if (Array.isArray(cell)) {
    if (sort !== "things") return { as: "nothing" };
    const things = cell.flatMap((address) => {
      const is = look(address);
      return is ? [{ address, look: is }] : [];
    });
    return things.length ? { as: "things", things } : { as: "nothing" };
  }
  if (typeof cell === "number") {
    if (sort === "tick") return { as: "tick", on: cell !== 0 };
    if (sort === "number") return { as: "number", text: showNumber(cell, f.options) };
    return { as: "words", text: showNumber(cell) };
  }
  if (sort === "text") return { as: "words", text: cell };
  if (sort === "date") return dayAt(cell) ? { as: "date", text: showDate(cell, o) } : notA(sort, cell);
  if (sort === "web") {
    const href = webHref(cell);
    return href ? { as: "web", text: showWeb(cell), href } : { as: "words", text: cell };
  }
  if (sort === "choice") {
    const choices = choicesIn(f, cell);
    // (Ids of choices taken out are nothing to anyone; words were typed.)
    if (choices.length) return { as: "choices", choices };
    return cell.split(/\s+/).every((id) => /^[0-9a-f]{8}$/i.test(id)) ? { as: "nothing" } : notA(sort, cell);
  }
  return notA(sort, cell);
}

/** A cell as words alone (a copy as text, a tooltip, a screen reader, a filter): "Read",
 * "1,920 €", "Website, Brochure"; "" when there is nothing. */
export function cellWords(f: Pick<ThingField, "type" | "options">, cell: Cell | null | undefined, look: LookOf = NOTHING, o: { now?: Date; long?: boolean } = {}): string {
  const s = showCell(f, cell, look, o);
  switch (s.as) {
    case "nothing":
    case "why":
      return "";
    case "tick":
      return s.on ? t("Yes") : t("No");
    case "choices":
      return s.choices.map((c) => c.name).join(", ");
    case "things":
      return s.things.map((x) => x.look.name).join(", ");
    default:
      return s.text;
  }
}

// ---- Typed ----

/** What a field holds as it opens on a cell (a number, a date, words; "" for what isn't typed as
 * words: choices, ticks, links). What was typed under another type is there to be put right. */
export function typedCell(f: Pick<ThingField, "type" | "options">, cell: Cell | null | undefined): string {
  if (typeof cell === "number") return sortOf(f) === "tick" ? "" : typedNumber(cell);
  if (typeof cell !== "string") return "";
  if (f.type === "date" && dayAt(cell)) return typedDate(cell);
  return f.type === "choice" ? (choicesIn(f, cell)[0]?.name ?? "") : cell;
}

/** A tick, in words: as Dobo writes one (`cellWords`) and as people do, in either language. */
const YES = new Set(["yes", "oui", "x", "1", "true", "vrai"]);
const NO = new Set(["no", "non", "0", "false", "faux"]);

/** What is typed, as the cell it makes (null: emptied), or why it can't be one: as Rust would refuse
 * it (`vaultWords` says it). */
export type ReadCell = { ok: true; cell: number | string | null } | { ok: false; why: "type"; names: [string] } | { ok: false; why: "figures"; names: [] };
export function readCell(f: Pick<ThingField, "type" | "options">, typed: string, now = new Date()): ReadCell {
  const s = typed.trim();
  const no: ReadCell = { ok: false, why: "type", names: [f.type] };
  const is = (cell: number | string | null): ReadCell => (cell == null ? no : { ok: true, cell });
  if (f.type === "calc" || f.type === "link" || f.type === "back") return no;
  if (!s) return { ok: true, cell: null };
  switch (f.type) {
    case "number": {
      const n = readNumber(s, f.options.unit);
      return n == null ? { ok: false, ...notNumber(s, f.options.unit) } : is(n);
    }
    case "date":
      return is(readDate(s, now));
    case "web":
      return is(webHref(s));
    case "choice":
      return is(choiceNamed(f, s)?.id ?? null);
    case "tick":
      return YES.has(plain(s)) ? is(1) : NO.has(plain(s)) ? { ok: true, cell: null } : no;
    default:
      return is(s);
  }
}

// ---- Read again, its type changed ----

/** What a detail held (`cell`, as it read under `was`), read as it is now, by the reader of what is typed
 * ("412" is 412, "22 Nov 2026" that day, "Read" the choice called so). Undefined: left as it is, one already or
 * not plainly one: words that count from a day ("tomorrow"), or a day without its year ("22 Nov"), were typed
 * no one knows when, and a zero in front
 * ("007", "0612345678"), or a telephone's +, would be lost. */
export function rereadCell(was: Pick<ThingField, "type" | "options">, f: Pick<ThingField, "type" | "options">, cell: Cell | null | undefined, now = new Date()): number | string | null | undefined {
  if ((typeof cell !== "string" && typeof cell !== "number") || !["number", "date", "choice", "tick"].includes(f.type)) return undefined;
  // (A number is one already, and a tick; it is never a date.)
  if (typeof cell === "number" && f.type !== "choice") return undefined;
  const ids = typeof cell === "string" && was.type === "choice" ? cell.split(/\s+/) : [];
  const named = choicesIn(was, ids.join(" "));
  // (A choice taken out has no name: its code says nothing, whatever it looks like.)
  if (ids.length && !named.length && ids.every((id) => Array.isArray(was.options.lost) && was.options.lost.includes(id))) return undefined;
  if (was.type === f.type && (named.length || misread(f, cell) == null)) return undefined;
  const words = typeof cell === "number" ? typedNumber(cell) : named.length ? named.map((c) => c.name).join(", ") : cell;
  if (f.type === "date") {
    const day = readDate(words, now, true);
    return day == null || day === cell ? undefined : day;
  }
  if (f.type === "number" && (/^[^\d.,]*0\d/.test(words) || /^\s*\+(?:\D*\d){7}/.test(words))) return undefined;
  const r = readCell(f, words, now);
  return r.ok && r.cell !== cell ? r.cell : undefined;
}
/** The words a detail holds that aren't what its type asks for, kept from before it was of that type (null:
 * it is one, or there is nothing). */
export function misread(f: Pick<ThingField, "type" | "options">, cell: Cell | null | undefined): string | null {
  return typeof cell === "string" && showCell(f, cell).as === "why" ? cell : null;
}

// ---- Compared ----

const names = new Map<string, Intl.Collator>();
const byName = (a: string, b: string): number => {
  let c = names.get(i18n.locale);
  if (!c) names.set(i18n.locale, (c = new Intl.Collator(i18n.locale, { numeric: true, sensitivity: "base" })));
  return c.compare(a, b);
};
/** A cell as what it is ordered by (null: nothing to order by, whatever the reason). Choices go by
 * the detail's own order, links by the first name. */
export function cellKey(f: Pick<ThingField, "type" | "options">, cell: Cell | null | undefined, look: LookOf = NOTHING): number | string | null {
  const s = showCell(f, cell, look);
  if (s.as === "tick") return s.on ? 1 : 0;
  if (s.as === "nothing" || s.as === "why") return null;
  if (s.as === "choices") return (f.options.choices ?? []).findIndex((c) => c.id === s.choices[0].id);
  if (s.as === "things") return s.things[0].look.name;
  if (s.as === "web") return s.text;
  return cell as number | string;
}
/** Two keys in order (what has none is for the caller: always last, either way round). */
export const compareKeys = (a: number | string, b: number | string): number => (typeof a === "number" && typeof b === "number" ? a - b : byName(String(a), String(b)));
