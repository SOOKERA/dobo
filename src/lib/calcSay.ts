// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A calculation as a sentence of choices ("Add up Price of its Projects, only where Paid is ticked"), and
// back to its tree (types.ts `Calc`). Four shapes say what most people ask for: something taken through a
// link, a few details with + − × ÷ between them, the days between two dates, one thing or another. The
// rest is typed. A sentence never says more or less than its tree: `sentenceOf` gives one only when it
// makes that very tree again (`treeOf`). Its words: calcWords.ts.
import { sortOf } from "./cells";
import { i18n } from "./i18n.svelte";
import { unitAfter } from "./kindWords.svelte";
import type { Calc, CalcHow, FieldOptions, ThingField } from "./types";

// ---- What there is to calculate with ----

/** The details as they are now: those taken out aside. */
export interface Details {
  field: (id: string) => ThingField | undefined;
  of: (kind: string | null) => readonly ThingField[];
}
export type Sort = "number" | "date" | "text" | "tick";
/** What anything has without a detail: its name, and its own tasks. */
export const TASKS: Readonly<Record<string, Sort>> = { name: "text", open: "number", done: "number", next: "date" };
/** What a detail is to a calculation (null: a link, which it goes through; or one that isn't there). */
export function sortIn(d: Details, own: string): Sort | null {
  if (Object.hasOwn(TASKS, own)) return TASKS[own];
  const f = d.field(own);
  const s = f && sortOf(f);
  return !s || s === "things" ? null : s === "choice" || s === "web" ? "text" : s;
}
const optionsOf = (d: Details, own: string): FieldOptions => d.field(own)?.options ?? {};

/** A link, or the other side of one, as calculations go through it. */
export interface Way {
  link: string;
  side: "from" | "to";
  /** What is at the other end (null: anything). */
  there: string | null;
  many: boolean;
}
export function wayOf(d: Details, through: string): Way | null {
  const f = d.field(through);
  if (f?.type === "link") return { link: f.id, side: "from", there: f.options.to ?? null, many: !!f.options.many };
  const link = f?.type === "back" ? d.field(f.options.of ?? "") : undefined;
  return link ? { link: link.id, side: "to", there: link.kind, many: true } : null;
}

// ---- A sentence ----

/** One value: a detail of the thing's own, a number, words (or a date), today. */
export type Part = { own: string } | { n: number } | { t: string } | { today: true };
export type CondIs = "is" | "not" | "before" | "after" | "upto" | "from" | "empty" | "filled" | "ticked" | "unticked";
/** "Paid is ticked", "Deadline is before today". */
export interface Cond {
  col: string;
  is: CondIs;
  to?: Part;
}
/** (`take`: through a link to one thing, what that one has.) */
export type How = CalcHow | "take";
export type Sign = "+" | "-" | "*" | "/";
export type Step = { sign: Sign; part: Part | null };
/** What isn't chosen yet is null. */
export type Say =
  | { as: "cross"; how: How; through: string; what: string | null; only: Cond | null }
  | { as: "own"; first: Part | null; then: readonly Step[] }
  | { as: "days"; from: Part | null; to: Part | null }
  | { as: "if"; cond: Cond | null; yes: Part | null; no: Part | null };

// ---- To its tree ----

const not = (of: Calc): Calc => ({ do: "not", of: [of] });
function condTree(c: Cond): Calc | null {
  const own: Calc = { own: c.col };
  if (c.is === "ticked") return own;
  if (c.is === "unticked") return not(own);
  if (c.is === "empty") return { do: "empty", of: [own] };
  if (c.is === "filled") return not({ do: "empty", of: [own] });
  if (!c.to) return null;
  if (c.is === "is") return { do: "=", of: [own, c.to] };
  if (c.is === "not") return not({ do: "=", of: [own, c.to] });
  return { do: c.is === "before" || c.is === "after" ? "<" : "<=", of: c.is === "before" || c.is === "upto" ? [own, c.to] : [c.to, own] };
}

export const isDay = (words: string): boolean => /^\d{4}-\d\d-\d\d$/.test(words);
/** What a piece of a chain gives: dates and words have signs of their own. */
function pieceSort(d: Details, e: Calc): Sort {
  if ("own" in e) return sortIn(d, e.own) ?? "number";
  if ("today" in e) return "date";
  if ("t" in e) return isDay(e.t) ? "date" : "text";
  return "do" in e && e.do === "plus" ? "date" : "do" in e && e.do === "words" ? "text" : "number";
}
const less = (e: Calc): Calc => ("n" in e ? { n: 0 - e.n } : { do: "-", of: [{ n: 0 }, e] });
const more = (op: "+" | "*" | "words", l: Calc, r: Calc, joined: boolean): Calc => ({ do: op, of: joined && "do" in l && l.do === op ? [...l.of, r] : [l, r] });
function added(d: Details, l: Calc, sign: "+" | "-", r: Calc, joined: boolean): Calc {
  const [a, b] = [pieceSort(d, l), pieceSort(d, r)];
  if (sign === "-") {
    if (a !== "date") return { do: "-", of: [l, r] };
    return b === "date" ? { do: "days", of: [r, l] } : { do: "plus", of: [l, less(r)] };
  }
  if (a === "date" && b === "number") return { do: "plus", of: [l, r] };
  if (a === "number" && b === "date") return { do: "plus", of: [r, l] };
  return more(a === "text" || b === "text" ? "words" : "+", l, r, joined);
}
/** As typed (calc/say.rs reads the same): × and ÷ hold tighter than + and −. */
function chainTree(d: Details, first: Part | null, then: readonly Step[]): Calc | null {
  if (!first) return null;
  let sum: Calc | null = null;
  let sign: "+" | "-" = "+";
  let joined = false;
  let term: Calc = first;
  let times = false;
  const close = () => {
    const was = sum;
    sum = was ? added(d, was, sign, term, joined) : term;
    joined = was !== null;
  };
  for (const s of then) {
    if (!s.part) return null;
    if (s.sign === "+" || s.sign === "-") {
      close();
      [sign, term, times] = [s.sign, s.part, false];
    } else {
      term = s.sign === "*" ? more("*", term, s.part, times) : { do: "/", of: [term, s.part] };
      times = true;
    }
  }
  close();
  return sum;
}

/** The calculation a sentence says (null: something isn't chosen yet). */
export function treeOf(s: Say, d: Details): Calc | null {
  if (s.as === "own") return chainTree(d, s.first, s.then);
  if (s.as === "days") return s.from && s.to ? { do: "days", of: [s.from, s.to] } : null;
  if (s.as === "if") {
    const cond = s.cond && condTree(s.cond);
    return cond && s.yes && s.no ? { do: "if", of: [cond, s.yes, s.no] } : null;
  }
  const way = wayOf(d, s.through);
  const only = s.only && condTree(s.only);
  if (!way || (s.only && !only)) return null;
  const across = { link: way.link, side: way.side };
  const where = only ? { only } : {};
  if (s.how === "count") return { how: "count", ...across, ...where };
  if (s.how === "share") return only ? { how: "share", ...across, what: only } : null;
  if (!s.what) return null;
  const is = sortIn(d, s.what);
  const how: CalcHow = s.how !== "take" ? s.how : is === "date" ? "latest" : is === "text" ? "join" : "sum";
  return { how, ...across, what: { own: s.what }, ...where };
}

// ---- And back ----

const leaf = (e: Calc): Part | null => ("own" in e || "n" in e || "t" in e || "today" in e ? e : null);
const OTHER: Partial<Record<CondIs, CondIs>> = { ticked: "unticked", is: "not", empty: "filled" };
function condOf(e: Calc): Cond | null {
  if ("own" in e) return { col: e.own, is: "ticked" };
  if (!("do" in e)) return null;
  const [a, b] = e.of;
  if (e.do === "empty") return "own" in a ? { col: a.own, is: "empty" } : null;
  if (e.do === "not") {
    const c = condOf(a);
    const other = c && OTHER[c.is];
    return other ? { ...c, is: other } : null;
  }
  if (e.do !== "=" && e.do !== "<" && e.do !== "<=") return null;
  const [l, r] = [leaf(a), leaf(b)];
  if (!l || !r) return null;
  if ("own" in l) return { col: l.own, is: e.do === "=" ? "is" : e.do === "<" ? "before" : "upto", to: r };
  return "own" in r && e.do !== "=" ? { col: r.own, is: e.do === "<" ? "after" : "from", to: l } : null;
}
/** A tree's pieces in a row, with the sign before each (null: it can't be said without brackets). */
function chainOf(e: Calc): { sign: Sign; part: Part }[] | null {
  const one = leaf(e);
  if (one) return [{ sign: "+", part: one }];
  if (!("do" in e)) return null;
  const signs: Partial<Record<string, Sign>> = { "+": "+", words: "+", plus: "+", "-": "-", days: "-", "*": "*", "/": "/" };
  let sign = signs[e.do];
  let of = e.do === "days" ? [e.of[1], e.of[0]] : e.of;
  if (e.do === "plus") {
    const n = of[1];
    const taken = "n" in n && n.n < 0 ? { n: -n.n } : "do" in n && n.do === "-" && "n" in n.of[0] && n.of[0].n === 0 ? n.of[1] : null;
    if (taken) [of, sign] = [[of[0], taken], "-"];
  }
  if (!sign) return null;
  const out: { sign: Sign; part: Part }[] = [];
  for (const [i, x] of of.entries()) {
    const c = chainOf(x);
    if (!c) return null;
    out.push(...(i ? [{ sign, part: c[0].part }, ...c.slice(1)] : c));
  }
  return out;
}

/** (Whatever the order their keys come in.) */
export function sameCalc(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameCalc((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The sentence a tree says (null: none does; it is typed). */
export function sentenceOf(e: Calc, d: Details, kind: string): Say | null {
  const s = saying(e, d, kind);
  return s && sameCalc(treeOf(s, d), e) ? s : null;
}
function saying(e: Calc, d: Details, kind: string): Say | null {
  if ("how" in e) {
    const through = d.of(kind).find((f) => {
      const w = wayOf(d, f.id);
      return w?.link === e.link && w.side === e.side;
    })?.id;
    const way = through && wayOf(d, through);
    if (!way) return null;
    const only = e.only ? condOf(e.only) : null;
    if (e.only && !only) return null;
    if (e.how === "count") return { as: "cross", how: "count", through, what: null, only };
    if (e.how === "share") return e.what && !only ? { as: "cross", how: "share", through, what: null, only: condOf(e.what) } : null;
    if (!e.what || !("own" in e.what)) return null;
    const took: Say = { as: "cross", how: "take", through, what: e.what.own, only };
    return !way.many && !only && sameCalc(treeOf(took, d), e) ? took : { ...took, how: e.how };
  }
  if ("do" in e && e.do === "if") {
    const [cond, yes, no] = [condOf(e.of[0]), leaf(e.of[1]), leaf(e.of[2])];
    return cond && yes && no ? { as: "if", cond, yes, no } : null;
  }
  if ("do" in e && e.do === "days") {
    const [from, to] = e.of.map(leaf);
    if (from && to) return { as: "days", from, to };
  }
  const chain = chainOf(e);
  return chain && { as: "own", first: chain[0].part, then: chain.slice(1) };
}

/** By detail, its choices renamed: from, to. */
export type Renamed = ReadonlyMap<string, readonly (readonly [string, string])[]>;
/** The choices renamed among a kind's details, from what they were called. */
export function renamedChoices(were: ReadonlyMap<string, FieldOptions["choices"]>, now: readonly ThingField[]): Renamed {
  const out = new Map<string, [string, string][]>();
  for (const f of now) {
    const pairs = (were.get(f.id) ?? []).flatMap((c): [string, string][] => {
      const name = f.options.choices?.find((x) => x.id === c.id)?.name;
      return name == null || name === c.name ? [] : [[c.name, name]];
    });
    if (pairs.length) out.set(f.id, pairs);
  }
  return out;
}
const renamedTo = (names: readonly (readonly [string, string])[], t: string) => names.find(([was]) => was.toLowerCase() === t.toLowerCase())?.[1];
/** A calculation that follows them, as Rust does for those kept (tree.rs `rename_choices`). */
export function followNames(e: Calc, renamed: Renamed): Calc {
  if ("how" in e) return { ...e, ...(e.what ? { what: followNames(e.what, renamed) } : {}), ...(e.only ? { only: followNames(e.only, renamed) } : {}) };
  if (!("do" in e)) return e;
  const names = e.do === "=" ? e.of.flatMap((x) => ("own" in x ? (renamed.get(x.own) ?? []) : [])) : [];
  return { ...e, of: e.of.map((x) => ("t" in x ? { t: renamedTo(names, x.t) ?? x.t } : followNames(x, renamed))) };
}
/** The same for a sentence, whole or not. */
export function followSaid(s: Say, renamed: Renamed): Say {
  const cond = (c: Cond | null): Cond | null => (c?.to && "t" in c.to ? { ...c, to: { t: renamedTo(renamed.get(c.col) ?? [], c.to.t) ?? c.to.t } } : c);
  return s.as === "cross" ? { ...s, only: cond(s.only) } : s.as === "if" ? { ...s, cond: cond(s.cond) } : s;
}

// ---- What can be chosen ----

/** What can be calculated through a link, the most asked first. */
export function howsOf(d: Details, through: string): How[] {
  const way = wayOf(d, through);
  if (!way) return [];
  if (!way.many) return ["take"];
  const dates = d.of(way.there).some((f) => sortIn(d, f.id) === "date");
  return ["sum", "average", "smallest", "largest", "count", "share", ...(dates ? (["earliest", "latest"] as const) : []), "join"];
}
const ABOUT: Partial<Record<How, readonly Sort[]>> = { count: [], share: [], take: ["number", "date", "text"], join: ["text"], earliest: ["date"], latest: ["date"] };
/** What each of them can be about: its details first, then what everything has. */
export function whatsOf(d: Details, through: string, how: How): string[] {
  const want = ABOUT[how] ?? ["number"];
  const way = wayOf(d, through);
  if (!way || !want.length) return [];
  return [...(how === "join" ? ["name"] : []), ...ownOf(d, way.there, null, want), ...["open", "done", "next"].filter((x) => want.includes(TASKS[x]))];
}
/** The details of those sorts a thing of that kind has itself. */
export const ownOf = (d: Details, kind: string | null, self: string | null, sorts: readonly Sort[]): string[] => d.of(kind).flatMap((f) => (f.id !== self && sorts.includes(sortIn(d, f.id)!) ? [f.id] : []));
/** What "only where" can ask about, on a thing of that kind: ticks and choices first, the most asked. */
export const asksOf = (d: Details, kind: string | null, self: string | null): string[] => {
  const all = ownOf(d, kind, self, ["tick", "text", "date", "number"]);
  const first = (id: string) => (sortIn(d, id) === "tick" ? 0 : d.field(id)?.type === "choice" ? 1 : sortIn(d, id) === "date" ? 2 : 3);
  return [...all.sort((a, b) => first(a) - first(b)), "open", "done", "next"];
};

/** The kind's links, and the other sides of those that come to it: those that name several first. */
export const linksOf = (d: Details, kind: string): string[] =>
  d
    .of(kind)
    .flatMap((f) => {
      const way = wayOf(d, f.id);
      return way ? [{ id: f.id, many: way.many }] : [];
    })
    .sort((a, b) => Number(b.many) - Number(a.many))
    .map((f) => f.id);

const MONEY = /\p{Sc}|\b(?:CHF|Ar|Rs|kr|EUR|USD|GBP)\b/u;
const isMoney = (d: Details, own: string) => MONEY.test(optionsOf(d, own).unit ?? "");

/** Something asked of a link: what was chosen before stays where it still makes sense. */
export function crossed(d: Details, through: string, how: How, was: Say | null = null): Say {
  const near = was?.as === "cross" && wayOf(d, was.through)?.there === wayOf(d, through)?.there ? was : null;
  const whats = whatsOf(d, through, how);
  // (Else the detail most likely meant: money worked out, as a price is from its hours, then money.)
  const money = whats.filter((x) => isMoney(d, x));
  const what = near?.what && whats.includes(near.what) ? near.what : (money.find((x) => d.field(x)?.type === "calc") ?? money[0] ?? whats[0] ?? null);
  return { as: "cross", how, through, what, only: how === "take" ? null : (near?.only ?? null) };
}
/** A few details with signs between them, as it starts: hours times money, else two added, else one. */
export function ownChain(d: Details, kind: string, self: string | null): Say {
  const n = ownOf(d, kind, self, ["number"]);
  const money = n.findIndex((x) => isMoney(d, x));
  if (n.length > 1) {
    // (The two in the order they have.)
    const [a, b] = money < 0 ? [0, 1] : money ? [0, money] : [0, 1];
    const times = money >= 0 && !(isMoney(d, n[a]) && isMoney(d, n[b]));
    return { as: "own", first: { own: n[a] }, then: [{ sign: times ? "*" : "+", part: { own: n[b] } }] };
  }
  return { as: "own", first: n.length ? { own: n[0] } : null, then: [{ sign: "*", part: null }] };
}
export function daysTo(d: Details, kind: string, self: string | null): Say {
  const date = ownOf(d, kind, self, ["date"])[0];
  return { as: "days", from: { today: true }, to: date ? { own: date } : null };
}
/** The sentence a new calculation opens on: the commonest one its details allow, whole where it can be, so
 * that its result shows at once. */
export function firstSay(d: Details, kind: string, self: string | null): Say {
  const links = linksOf(d, kind);
  const numbers = (l: string, how: How) => whatsOf(d, l, how).some((x) => d.field(x) && sortIn(d, x) === "number");
  const several = links.find((l) => wayOf(d, l)!.many && numbers(l, "sum"));
  if (several) return crossed(d, several, "sum");
  const own = ownChain(d, kind, self);
  if (treeOf(own, d)) return own;
  if (ownOf(d, kind, self, ["date"]).length) return daysTo(d, kind, self);
  if (own.as === "own" && own.first) return own;
  const one = links.find((l) => !wayOf(d, l)!.many && numbers(l, "take"));
  if (one) return crossed(d, one, "take");
  return links.length ? crossed(d, links[0], wayOf(d, links[0])!.many ? "count" : "take") : own;
}

// ---- Its unit and decimals ----

export interface Written {
  unit?: string;
  decimals?: number;
}
/** The unit and decimals a sentence's result would be written with, from what it is made of. */
export const writtenAs = (s: Say | null, d: Details): Written => {
  // (Of a hundred, whatever is asked of them yet.)
  if (s?.as === "cross" && s.how === "share") return { unit: unitAfter("%", i18n.lang), decimals: 0 };
  const e = s && treeOf(s, d);
  return (e && writtenOf(e, d)) ?? {};
};
/** The details a calculation reads itself, the links it goes through with them. */
export function readsOf(e: Calc): string[] {
  if ("own" in e) return Object.hasOwn(TASKS, e.own) ? [] : [e.own];
  if ("how" in e) return [e.link, ...(e.what ? readsOf(e.what) : []), ...(e.only ? readsOf(e.only) : [])];
  return "do" in e ? e.of.flatMap(readsOf) : [];
}
/** The unit and decimals a calculation is written with, from the details it adds or shows. Null: that can't
 * be told, one it reads was taken out, or is no number any more. */
export function writtenOf(e: Calc, d: Details): Written | null {
  if (readsOf(e).some((id) => d.field(id) == null)) return null;
  const { unit, decimals } = made(e, d) ?? { unit: null, decimals: undefined };
  return unit === null ? null : { ...(unit ? { unit } : {}), ...(decimals == null ? {} : { decimals }) };
}
const isMoneyUnit = (u: string | undefined): boolean => u != null && MONEY.test(u);
/** `figure`: a number written out, of any unit. `worked`: its decimals come of a division or a rounding. */
interface Made extends Written {
  figure?: boolean;
  worked?: boolean;
}
function made(e: Calc, d: Details): Made | null {
  if ("n" in e) return { figure: true };
  if ("own" in e) {
    const o = sortIn(d, e.own) === "number" ? optionsOf(d, e.own) : {};
    return { ...(o.unit ? { unit: o.unit } : {}), ...(o.decimals == null ? {} : { decimals: o.decimals }) };
  }
  if ("how" in e) {
    if (e.how === "share") return { unit: unitAfter("%", i18n.lang), decimals: 0 };
    const of = e.what && !["count", "earliest", "latest", "join"].includes(e.how) ? made(e.what, d) : {};
    return e.how === "average" && of ? { ...of, decimals: Math.max(1, of.decimals ?? 2), worked: true } : of;
  }
  if (!("do" in e)) return {};
  if (e.do === "round") {
    const of = made(e.of[0], d);
    const to = e.of[1] ?? { n: 0 };
    return of && { ...of, worked: true, ...("n" in to ? { decimals: Math.min(10, Math.max(0, Math.round(to.n))) } : {}) };
  }
  if (e.do === "if") {
    // (One thing or another: what both say; a figure goes with either.)
    const sides = e.of.slice(1).map((x) => made(x, d));
    if (sides.some((x) => !x)) return null;
    const said = (sides as Made[]).filter((x) => !x.figure);
    const units = new Set(said.map((x) => x.unit ?? ""));
    const kept = said.flatMap((x) => x.decimals ?? []);
    return { ...(units.size === 1 && said[0].unit ? { unit: said[0].unit } : {}), ...(units.size === 1 && kept.length ? { decimals: Math.max(...kept) } : {}), worked: said.some((x) => x.worked) };
  }
  if (!["+", "-", "*", "/"].includes(e.do)) return {};
  if (e.of.some((x) => pieceSort(d, x) !== "number")) return null;
  const of = e.of.map((x) => made(x, d));
  if (of.some((x) => !x)) return null;
  const all = of as Made[];
  // (Divided: what it is divided by gives it nothing, and euros over euros are no euros.)
  const top = e.do === "/" ? all.slice(0, 1) : all;
  const units = [...new Set(top.flatMap((x) => x.unit ?? []))];
  // (Hours at so much an hour are money; hours and euros added, nothing.)
  let unit = units.length > 1 ? (e.do === "*" ? units.find(isMoneyUnit) : undefined) : units[0];
  if (e.do === "/" && all.slice(1).some((x) => x.unit === unit)) unit = undefined;
  const kept = top.flatMap((x) => x.decimals ?? []);
  const said = top.filter((x) => !x.figure);
  const worked = e.do === "/" || all.some((x) => x.worked);
  const alike = (e.do === "+" || e.do === "-") && said.length > 0 && said.every((x) => x.decimals != null);
  const decimals = isMoneyUnit(unit) ? Math.max(2, ...kept) : e.do === "/" ? 2 : worked ? Math.max(...top.map((x) => (x.worked ? (x.decimals ?? 2) : 0))) : alike ? Math.max(...kept) : undefined;
  return { ...(unit ? { unit } : {}), ...(decimals == null ? {} : { decimals }), worked };
}

/** What of a calculation's unit and decimals was chosen by hand: it says so (`by_hand`), or they aren't those
 * of what it is made of. The rest follows what it is made of. */
export function byHand(f: Pick<ThingField, "options">, d: Details): ("unit" | "decimals")[] {
  const said: readonly unknown[] = Array.isArray(f.options.by_hand) ? f.options.by_hand : [];
  const as = f.options.calc && writtenOf(f.options.calc, d);
  const other = { unit: !!as && !sameUnit(as.unit, f.options.unit), decimals: !!as && (as.decimals ?? null) !== (f.options.decimals ?? null) };
  return (["unit", "decimals"] as const).filter((x) => said.includes(x) || other[x]);
}
/** (« 12 % » and "12%" are one unit.) */
export const sameUnit = (a: string | undefined, b: string | undefined): boolean => (a ?? "").trim() === (b ?? "").trim();

/** The calculations whose unit or decimals follow a detail about to be `changed` (another unit, another
 * calculation, a type), those made of them too: their options, by their ids. `all`: the details as they are. */
export function followed(changed: ThingField, all: readonly ThingField[]): Map<string, FieldOptions> {
  const were = new Map(all.map((f) => [f.id, f]));
  const now = new Map(were).set(changed.id, changed);
  const world = (of: Map<string, ThingField>): Details => ({
    field: (id) => {
      const f = of.get(id);
      return f?.gone_at == null ? f : undefined;
    },
    of: (kind) => [...of.values()].filter((f) => f.kind === kind && f.gone_at == null),
  });
  const [before, after] = [world(were), world(now)];
  const out = new Map<string, FieldOptions>();
  const todo = [changed.id];
  // (A damaged file's may go round: never for ever.)
  for (let i = 0; i < todo.length && i < all.length * 4; i++)
    for (const f of all) {
      const calc = f.type === "calc" && f.gone_at == null && f.id !== changed.id ? f.options.calc : undefined;
      const as = calc && readsOf(calc).includes(todo[i]) ? writtenOf(calc, after) : null;
      if (!as) continue;
      const mine = byHand(f, before);
      const o: FieldOptions = { ...now.get(f.id)!.options };
      const was = JSON.stringify([o.unit, o.decimals]);
      if (!mine.includes("unit") && !sameUnit(o.unit, as.unit)) o.unit = as.unit;
      if (!mine.includes("decimals")) o.decimals = as.decimals;
      if (JSON.stringify([o.unit, o.decimals]) === was) continue;
      for (const k of ["unit", "decimals"]) if (o[k] === undefined) delete o[k];
      out.set(f.id, o);
      now.set(f.id, { ...f, options: o });
      todo.push(f.id);
    }
  return out;
}
