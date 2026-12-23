// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's calculations (backendMockVault.ts asks), with the rules of src-tauri/src/calc.rs:
// calc.cases.json is meant for both. Everything is worked out at once, each time: the preview's
// notes are in memory, and only Rust has a file to spare.
//
// - A calculation is a tree naming details by their id (types.ts `Calc`), typed in English or in
//   French and printed back in either (`read`, `print`): what is printed reads as the same tree.
// - Loops are looked for on the details, never on the notes, removed details included.
// - Words that are a date ("2026-12-21") are that date; no words at all ("") are nothing.
// - + and − take an empty cell as nothing to add; × ÷ and round give nothing without both. Divided
//   by zero counts as empty in a sum; any other reason passes through it.
import { i18n } from "./i18n.svelte";
import type { Calc, CalcErr, CalcHow, CalcOp, Cell, ThingField, ThingKind, VaultWhy } from "./types";

type Lang = "en" | "fr";
/** ("tick": yes or no, 1 or 0; a number to who asks for one: `sort`.) */
export type Gives = "number" | "tick" | "date" | "text";
const sort = (g: Gives): Gives => (g === "tick" ? "number" : g);

/** A thing as calculations see it (`kind` null: a plain note, which only a link to anything counts). */
export interface CalcRow {
  kind: string | null;
  name: string;
  away: "" | "archive" | "trash";
  /** Its own tasks (steps aside), and the day of the next open one. */
  open: number;
  done: number;
  next: string | null;
  /** Its note: the first made has the smallest. */
  note?: number;
}
export interface CalcWorld {
  kinds: readonly ThingKind[];
  fields: readonly ThingField[];
  rows: ReadonlyMap<string, CalcRow>;
  /** Typed details, by address then detail. */
  details: Readonly<Record<string, Readonly<Record<string, number | string>>>>;
  /** Links, by detail then the thing that links: the addresses it names, in order. */
  links: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  /** "2026-12-15". */
  today: string;
  /** The language numbers and dates are written in among words (none said: the one shown). */
  lang?: Lang;
}

/** Why a calculation is refused (the vault's codes), and what its words name. */
export class CalcNo extends Error {
  constructor(
    readonly why: VaultWhy,
    readonly names: string[] = [],
  ) {
    super(why);
  }
}

// ---- Values ----

class Day {
  constructor(readonly n: number) {}
}
class Bad {
  constructor(readonly why: CalcErr) {}
}
/** A choice that holds several: only "=" sees each of them, anywhere else they are their words. */
class Several {
  constructor(readonly names: readonly string[]) {}
}
/** null: empty. */
type Value = null | number | string | Day | Bad;
const inWords = (v: Value | Several): Value => (v instanceof Several ? v.names.join(", ") : v);

const DAY_MS = 86_400_000;
export function dayOf(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m || m[1] === "0000") return null;
  const d = new Date(0);
  d.setUTCFullYear(+m[1], +m[2] - 1, +m[3]);
  const n = Math.round(d.getTime() / DAY_MS);
  return dayText(n) === text ? n : null;
}
export function dayText(n: number): string {
  const d = new Date(n * DAY_MS);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
// (The years 1 to 9999.)
const FIRST_DAY = -719_162;
const LAST_DAY = 2_932_896;

/** How many figures a number is kept to: the most it holds for certain (0.1 + 0.2 is 0.3). */
const FIGURES = 15;
/** To so many decimals (below zero: tens, hundreds…), half away from zero, read as it is written:
 * 1.005 to 2 is 1.01, though a computer holds it a hair under. (Rust's to the last figure.) */
function atPlace(n: number, places: number): number {
  const [f, exp] = Math.abs(n).toExponential().split("e");
  const figures = f.replace(".", "");
  const keep = Number(exp) + 1 + places;
  if (keep >= figures.length) return n + 0;
  if (keep < 0) return 0;
  return Math.sign(n) * Number(`${Number(figures.slice(0, keep)) + (figures[keep] >= "5" ? 1 : 0)}e${-places}`) + 0;
}
/** Its figures as they are written, and the place of the first (0: the units). */
function figuresOf(n: number): [number, number] {
  const [f, exp] = Math.abs(n).toExponential().split("e");
  return [f.replace(".", "").length, Number(exp)];
}
/** What comes out of × and ÷, as a computer holds it: a third, three times, is one. */
const made = (n: number): number | Bad => (Number.isFinite(n) ? n : new Bad("big"));
/** What comes out of + and − of numbers that make `gross`, their signs aside: nearly all of 1920.1
 * taken off leaves 0.1, without a computer's dust; a third left stays a third (value.rs `left`). */
function left(n: number, gross: number): number | Bad {
  if (!Number.isFinite(n) || !Number.isFinite(gross)) return new Bad("big");
  if (Number.isInteger(n)) return n;
  const places = FIGURES - 1 - figuresOf(gross)[1];
  const room = figuresOf(n)[1] + 1 + places;
  const short = atPlace(n, places);
  return short === 0 || room <= 3 || figuresOf(short)[0] <= room - 2 ? short : n;
}
/** A number as it is shown and kept: so it is too wherever it is compared, put among words or
 * added to a date, so that these go by what the person sees. */
function tidy(n: number): number | Bad {
  if (!Number.isFinite(n)) return new Bad("big");
  return Number.isInteger(n) && Math.abs(n) < 1e15 ? n + 0 : atPlace(n, FIGURES - 1 - figuresOf(n)[1]);
}
/** Half away from zero, as on an invoice. */
function rounded(n: number, places: number): number | Bad {
  const x = tidy(n);
  return x instanceof Bad ? x : atPlace(x, Math.trunc(Math.min(Math.max(places, 0), 10)));
}
/** Added up, what each adding rounds off kept apart (Neumaier): ten thousand times 0.1 is 1000. */
function total(of: number[]): number | Bad {
  let [sum, off, gross] = [0, 0, 0];
  for (const n of of) {
    const s = sum + n;
    off += Math.abs(sum) >= Math.abs(n) ? sum - s + n : n - s + sum;
    sum = s;
    gross += Math.abs(n);
  }
  return left(sum + off, gross);
}
/** A number written out, never 1e-7 nor 1e+21. */
function plainly(n: number): string {
  const [f, exp] = String(n).split("e");
  if (exp === undefined) return f;
  const figures = f.replace(/[-.]/g, "");
  const point = Number(exp) + 1;
  const s = point <= 0 ? `0.${"0".repeat(-point)}${figures}` : figures.padEnd(point, "0");
  return (n < 0 ? "-" : "") + s;
}
/** A result's words are cut here: two calculations doubling each other's words would fill the memory. */
const WORDS = 1000;
const cut = (s: string): string => ([...s].length > WORDS ? [...s].slice(0, WORDS).join("") + "…" : s);
const truthy = (v: Value): boolean => (typeof v === "number" ? v !== 0 : typeof v === "string" ? v !== "" : v instanceof Day);
/** (Words are the same whatever their capitals: "late" is the choice "Late".) */
function same(a: Value, b: Value): boolean {
  if (a instanceof Day && b instanceof Day) return a.n === b.n;
  // (A choice, or words, called "2026-12-21".)
  if (a instanceof Day && typeof b === "string") return dayOf(b) === a.n;
  if (b instanceof Day && typeof a === "string") return dayOf(a) === b.n;
  return typeof a === "string" && typeof b === "string" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
/** "=", where a side may be a choice that holds several: one of them is enough, as in a list's
 * filter (listFilter.ts `holds`); the words of them all are it too. */
function sameAny(a: Value | Several, b: Value | Several): boolean {
  if (same(inWords(a), inWords(b))) return true;
  const each = (v: Value | Several): readonly Value[] => (v instanceof Several ? v.names : [v]);
  return each(a).some((x) => each(b).some((y) => same(x, y)));
}
/** null: not two of the same sort. */
function before(a: Value, b: Value): boolean | null {
  if (a instanceof Day && b instanceof Day) return a.n < b.n;
  if (typeof a === "number" && typeof b === "number") return a < b;
  return typeof a === "string" && typeof b === "string" ? a.toLowerCase() < b.toLowerCase() : null;
}
const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
};
/** A value among words, as people write it: "1.5" or "1,5", "8 Jan 2027" or "8 janv. 2027". */
function shown(v: Value, lang: Lang): string {
  if (v === null || v instanceof Bad) return "";
  if (typeof v === "number") return lang === "fr" ? plainly(v).replace(".", ",") : plainly(v);
  if (typeof v === "string") return v;
  const [y, m, d] = dayText(v.n).split("-").map(Number);
  return `${lang === "fr" && d === 1 ? "1er" : d} ${MONTHS[lang][m - 1]} ${y}`;
}
/** The week of a date as calendars number it (ISO: from Monday; week 1 holds 4 January). */
function weekOf(n: number): number {
  const thursday = n - ((((n + 3) % 7) + 7) % 7) + 3;
  const y = new Date(thursday * DAY_MS).getUTCFullYear();
  return Math.floor((thursday - dayOf(`${String(y).padStart(4, "0")}-01-01`)!) / 7) + 1;
}

/** Everything but `if`, which reads only the side it takes. */
function combine(op: CalcOp, given: Value[], lang: Lang): Value {
  // (Added and multiplied as they are, read as they are seen.)
  const of = ["+", "-", "*", "/", "round"].includes(op) ? given : given.map((v) => (typeof v === "number" ? tidy(v) : v));
  const yes = (b: boolean) => (b ? 1 : 0);
  if (op === "empty" && of[0] instanceof Bad && of[0].why === "zero") return 1;
  const bad = of.find((v) => v instanceof Bad);
  if (bad) return bad;
  const type = new Bad("type");
  const [a, b] = of;
  switch (op) {
    case "empty":
      return yes(a === null);
    case "and":
      return yes(of.every(truthy));
    case "or":
      return yes(of.some(truthy));
    case "not":
      return yes(!truthy(a));
    case "=":
      return yes(same(a, b));
    case "<":
    case "<=": {
      if (a === null || b === null) return 0;
      const less = op === "<" ? before(a, b) : before(b, a);
      return less === null ? type : yes(op === "<" ? less : !less);
    }
    case "words":
      return of.map((v) => shown(v, lang)).join("");
    case "days":
      if (a instanceof Day && b instanceof Day) return b.n - a.n;
      return (a === null || a instanceof Day) && (b === null || b instanceof Day) ? null : type;
    case "plus":
      if (a instanceof Day && typeof b === "number") {
        const n = a.n + Math.trunc(b);
        return Math.abs(b) < 4e6 && n >= FIRST_DAY && n <= LAST_DAY ? new Day(n) : new Bad("big");
      }
      return (a === null || a instanceof Day) && (b === null || typeof b === "number") ? null : type;
    case "week":
    case "month":
      if (a === null) return null;
      return a instanceof Day ? (op === "week" ? weekOf(a.n) : new Date(a.n * DAY_MS).getUTCMonth() + 1) : type;
    default: {
      if (of.some((v) => v !== null && typeof v !== "number")) return type;
      const n = of as (number | null)[];
      if (n.every((v) => v === null) || (op !== "+" && op !== "-" && n.includes(null))) return null;
      const [x, ...rest] = n.map((v) => v ?? 0);
      if (op === "+") return total([x, ...rest]);
      if (op === "-") return total([x, -rest[0]]);
      if (op === "*") return made(rest.reduce((s, v) => s * v, x));
      if (op === "/") return rest[0] === 0 ? new Bad("zero") : made(x / rest[0]);
      return rounded(x, rest[0]);
    }
  }
}

// ---- What a detail holds, as its type reads it now (kinds.rs) ----

/** The choices a detail has or had ("Late" made words: it is read by them), those taken out
 * of its list (`lost`) with no name. */
const choicesBefore = (f: ThingField): { id: string; name: string }[] => [...(f.options.choices ?? []), ...(Array.isArray(f.options.lost) ? f.options.lost.map((id) => ({ id: String(id), name: "" })) : [])];
const eachName = (of: { id: string; name: string }[], ids: string): string[] => {
  const held = ids.split(/\s+/);
  return of.filter((c) => c.name && held.includes(c.id)).map((c) => c.name);
};
const namesOf = (of: { id: string; name: string }[], ids: string): string => eachName(of, ids).join(", ");
/** As words: choices by their names, a number written out, anything else as it was typed. */
function wordsHeld(f: ThingField, v: number | string, lang: Lang): string | null {
  if (typeof v === "number") return shown(tidy(v), lang);
  const before = choicesBefore(f);
  const ids = v.split(/\s+/).filter(Boolean);
  if (!ids.length || !ids.every((id) => before.some((c) => c.id === id))) return v || null;
  return namesOf(before, v) || null;
}
/** A cell of the detail's type, or the words of what isn't one (shown empty with that reason,
 * counted as nothing). A type changed rewrites nothing. */
export function held(f: ThingField, v: number | string, lang: Lang = i18n.lang): Cell | null {
  if (typeof v === "number" && f.type === "number") return v;
  if (typeof v === "number" && f.type === "tick") return v === 0 ? null : 1;
  return typeof v === "string" && f.type === "choice" ? v || null : wordsHeld(f, v, lang);
}
/** A detail's words for Search (null: none). */
export function spoken(f: ThingField, v: number | string | undefined): string | null {
  if (v === undefined || !["text", "web", "choice"].includes(f.type)) return null;
  const words = f.type !== "choice" ? wordsHeld(f, v, i18n.lang) : typeof v === "string" ? namesOf(f.options.choices ?? [], v) : null;
  return words?.trim() ? words : null;
}

// ---- The tree: its shape, its types ----

const PIECES = 200;
const DEEP = 32;
/** How many parts each takes: at least, at most. */
const PARTS: Record<CalcOp, [number, number]> = {
  "+": [2, PIECES],
  "-": [2, 2],
  "*": [2, PIECES],
  "/": [2, 2],
  round: [2, 2],
  if: [3, 3],
  and: [1, PIECES],
  or: [1, PIECES],
  not: [1, 1],
  "=": [2, 2],
  "<": [2, 2],
  "<=": [2, 2],
  days: [2, 2],
  plus: [2, 2],
  week: [1, 1],
  month: [1, 1],
  words: [1, PIECES],
  empty: [1, 1],
};
const HOWS: readonly CalcHow[] = ["sum", "average", "smallest", "largest", "count", "share", "earliest", "latest", "join"];
const TASKS = ["name", "open", "done", "next"];
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** A tree as given (picked, or in a file) that this Dobo can read, within its limits. */
export function shaped(v: unknown): Calc {
  let pieces = 0;
  const piece = (x: unknown, deep: number, across: boolean): void => {
    if (++pieces > PIECES || deep > DEEP) throw new CalcNo("limit");
    if (!isObj(x)) throw new CalcNo("unread", [""]);
    if (Array.isArray(x.of) && x.of.length > PIECES) throw new CalcNo("limit");
    const parts = typeof x.do === "string" && Object.hasOwn(PARTS, x.do) ? PARTS[x.do as CalcOp] : null;
    const ok =
      (typeof x.n === "number" && Number.isFinite(x.n)) ||
      typeof x.t === "string" ||
      x.today === true ||
      typeof x.own === "string" ||
      (parts && Array.isArray(x.of) && x.of.length >= parts[0] && x.of.length <= parts[1]) ||
      (!across && HOWS.includes(x.how as CalcHow) && typeof x.link === "string" && (x.side === "from" || x.side === "to") && (x.how === "count" || !!x.what));
    if (!ok) throw new CalcNo("unread", [""]);
    if (Array.isArray(x.of)) for (const p of x.of) piece(p, deep + 1, across);
    if (x.how) for (const p of [x.what, x.only]) if (p !== undefined) piece(p, deep + 1, true);
  };
  piece(v, 1, false);
  return v as Calc;
}

const calcOf = (f: ThingField | undefined): Calc | null => {
  try {
    return f?.type === "calc" ? shaped(f.options.calc) : null;
  } catch {
    return null;
  }
};

/** The details as a whole, as they are now. */
export class Fields {
  readonly by: Map<string, ThingField>;
  private readonly gone: Set<string>;
  /** What each live calculation gives, each after all it reads (plan.rs `settle_types`). */
  private readonly given = new Map<string, Gives>();
  constructor(
    readonly all: readonly ThingField[],
    readonly kinds: readonly ThingKind[],
  ) {
    this.by = new Map(all.map((f) => [f.id, f]));
    this.gone = new Set(kinds.filter((k) => k.gone_at != null).map((k) => k.id));
    const { order, round } = this.order();
    for (const id of [...order, ...round]) {
      const tree = calcOf(this.by.get(id));
      if (tree) this.given.set(id, this.says(tree) ?? "text");
    }
  }
  live(id: string): ThingField | undefined {
    const f = this.by.get(id);
    return f && f.gone_at == null && !this.gone.has(f.kind) ? f : undefined;
  }
  of(kind: string | null): ThingField[] {
    return this.all.filter((f) => f.kind === kind && this.live(f.id));
  }
  /** A detail with its kind: "Project › Cost". */
  title(id: string): string {
    const f = this.by.get(id);
    return `${this.kinds.find((k) => k.id === f?.kind)?.name ?? "…"} › ${f?.name ?? "…"}`;
  }
  /** What a detail gives to who reads it. */
  gives(f: ThingField): Gives {
    if (f.type === "calc") return this.given.get(f.id) ?? "number";
    return f.type === "number" || f.type === "tick" || f.type === "date" ? f.type : "text";
  }
  /** What a tree gives, whatever is wrong with it. Null: "" alone, which goes with anything. */
  says(e: Calc): Gives | null {
    if ("n" in e) return "number";
    if ("t" in e) return e.t === "" ? null : dayOf(e.t) === null ? "text" : "date";
    if ("today" in e) return "date";
    if ("own" in e) {
      if (TASKS.includes(e.own)) return e.own === "name" ? "text" : e.own === "next" ? "date" : "number";
      const f = this.by.get(e.own);
      return f ? this.gives(f) : "number";
    }
    if ("how" in e) {
      if (e.how === "earliest" || e.how === "latest") return "date";
      if (e.how === "join") return "text";
      return (e.how === "smallest" || e.how === "largest") && e.what ? this.says(e.what) : "number";
    }
    if (e.do === "words") return "text";
    if (e.do === "plus") return "date";
    if (e.do === "if") {
      const [a, b] = [this.says(e.of[1]), this.says(e.of[2])];
      return a === "tick" && b === "number" ? "number" : (a ?? b);
    }
    return ["and", "or", "not", "=", "<", "<=", "empty"].includes(e.do) ? "tick" : "number";
  }
  /** The kind at one end of a link (null: anything): "from", the things it names; "to", those
   * that name. */
  far(link: ThingField, side: "from" | "to"): string | null {
    return side === "from" ? (link.options.to ?? null) : link.kind;
  }

  /** What a calculation of `kind` gives, refused when it can't be ("type" names the sort asked
   * for, then the part that isn't). Null: "" alone, which goes with anything. */
  check(e: Calc, kind: string | null): Gives | null {
    const wrong = (want: Gives, x: Calc, at = kind) => new CalcNo("type", [sort(want), print(x, at, this, i18n.lang)]);
    const must = (x: Calc, want: Gives) => {
      const g = this.check(x, kind);
      if (g !== null && sort(g) !== sort(want)) throw wrong(want, x);
    };
    if ("own" in e && !TASKS.includes(e.own)) {
      const f = this.live(e.own);
      if (!f || f.kind !== kind) throw new CalcNo("gone", [this.by.get(e.own)?.name ?? ""]);
      if (f.type === "link" || f.type === "back") throw wrong("text", e);
    }
    if ("how" in e) {
      const link = this.live(e.link);
      if (!link || link.type !== "link" || (e.side === "from" ? link.kind !== kind : (link.options.to ?? null) !== kind)) throw new CalcNo("gone", [this.by.get(e.link)?.name ?? ""]);
      const there = this.far(link, e.side);
      if (e.only) this.check(e.only, there);
      const g = e.what ? sort(this.check(e.what, there) ?? "text") : null;
      if (e.how !== "count" && e.how !== "share" && e.what) {
        const want: Gives = e.how === "join" ? "text" : e.how === "earliest" || e.how === "latest" ? "date" : "number";
        if (g !== want && !(g === "date" && (e.how === "smallest" || e.how === "largest"))) throw wrong(want, e.what, there);
      }
    }
    if ("do" in e)
      switch (e.do) {
        case "and":
        case "or":
        case "not":
        case "empty":
        case "words":
          e.of.forEach((x) => this.check(x, kind));
          break;
        // (The second of the two is of the first's sort.)
        case "if":
        case "=":
        case "<":
        case "<=": {
          const [a, b] = e.do === "if" ? e.of.slice(1) : e.of;
          if (e.do === "if") this.check(e.of[0], kind);
          const g = this.check(a, kind);
          const day = (x: Calc) => e.do === "=" && "t" in x && dayOf(x.t) !== null;
          // (A choice, or words, compared with what it is called: a date, here.)
          if (g === null || (g === "text" && day(b)) || (day(a) && this.check(b, kind) === "text")) this.check(b, kind);
          else must(b, g);
          break;
        }
        case "days":
        case "week":
        case "month":
          e.of.forEach((x) => must(x, "date"));
          break;
        case "plus":
          must(e.of[0], "date");
          must(e.of[1], "number");
          break;
        default:
          e.of.forEach((x) => must(x, "number"));
      }
    return this.says(e);
  }

  /** The calculations each calculation reads, on its own row or through a link alike. */
  private reads(e: Calc | null): string[] {
    const out = new Set<string>();
    const walk = (x: Calc | undefined): void => {
      if (!x) return;
      if ("own" in x && this.by.get(x.own)?.type === "calc") out.add(x.own);
      if ("do" in x) x.of.forEach(walk);
      if ("how" in x) [x.what, x.only].forEach(walk);
    };
    walk(e ?? undefined);
    return [...out].sort();
  }

  /** Each live calculation after all it reads; and those that go round, or read one that does. */
  order(): { order: string[]; round: Set<string> } {
    const calcs = this.all
      .filter((f) => f.type === "calc" && this.live(f.id))
      .map((f) => f.id)
      .sort();
    const left = new Map<string, number>();
    const by = new Map<string, string[]>();
    for (const c of calcs) {
      const r = this.reads(calcOf(this.by.get(c))).filter((x) => this.live(x));
      left.set(c, r.length);
      for (const x of r) by.set(x, [...(by.get(x) ?? []), c]);
    }
    const order = calcs.filter((c) => !left.get(c));
    for (let i = 0; i < order.length; i++)
      for (const c of by.get(order[i]) ?? []) {
        left.set(c, left.get(c)! - 1);
        if (!left.get(c)) order.push(c);
      }
    return { order, round: new Set(calcs.filter((c) => left.get(c)! > 0)) };
  }

  /** The shortest way round from a calculation back to itself, removed details included (one may
   * be put back): the details on it, the first one again last. */
  wayRound(from: string): string[] | null {
    const came = new Map<string, string>();
    const next = [from];
    for (let i = 0; i < next.length; i++)
      for (const r of this.reads(calcOf(this.by.get(next[i])))) {
        if (r === from) {
          const way = [from, next[i]];
          while (way[way.length - 1] !== from) way.push(came.get(way[way.length - 1])!);
          return way.reverse();
        }
        if (!came.has(r)) {
          came.set(r, next[i]);
          next.push(r);
        }
      }
    return null;
  }
}

/** What a detail's calculation gives; refused when it can't be kept (a loop, its types).
 * (`fields`: as they would be with it.) */
export function checked(fields: Fields, f: ThingField): Gives {
  const tree = shaped(f.options.calc);
  goesOn(fields, f);
  return fields.check(tree, f.kind) ?? "text";
}
/** It doesn't go round (all that is asked of one put back: what it reads may be words by now). */
export function goesOn(fields: Fields, f: ThingField): void {
  const way = fields.wayRound(f.id);
  if (way)
    throw new CalcNo(
      "round",
      way.map((id) => fields.title(id)),
    );
}

// ---- Working out ----

/** What names a thing, in the order it was made (kinds.rs `MADE`): its note, then its address. */
export const madeFirst =
  (note: (address: string) => number | null | undefined) =>
  (a: string, b: string): number =>
    (note(a) ?? Infinity) === (note(b) ?? Infinity) ? (a < b ? -1 : a > b ? 1 : 0) : (note(a) ?? Infinity) - (note(b) ?? Infinity);

/** Each thing's results: by address, then detail. */
export type Results = Map<string, Record<string, Cell>>;

export class Work {
  readonly fields: Fields;
  private readonly values = new Map<string, Map<string, Value>>();
  private readonly naming = new Map<string, Map<string, string[]>>();
  private readonly today: Value;
  constructor(readonly w: CalcWorld) {
    this.fields = new Fields(w.fields, w.kinds);
    this.today = new Day(dayOf(w.today)!);
    // (The other side of each link, always in one order, the one they were made in: the same prices add up
    // the same.)
    const made = madeFirst((a) => w.rows.get(a)?.note);
    for (const [field, from] of Object.entries(w.links)) {
      const to = new Map<string, string[]>();
      for (const src of Object.keys(from).sort(made))
        for (const dst of from[src]) {
          if (!to.has(dst)) to.set(dst, []);
          to.get(dst)!.push(src);
        }
      this.naming.set(field, to);
    }
  }

  /** A detail as typed, read as its type is now. */
  private typed(f: ThingField, address: string): Value | Several {
    const v = this.w.details[address]?.[f.id];
    if (f.type === "tick") return typeof v === "number" && v !== 0 ? 1 : 0;
    if (v === undefined || f.type === "link" || f.type === "back") return null;
    if (f.type === "number") return typeof v === "number" ? v : null;
    if (f.type === "text" || f.type === "web") return wordsHeld(f, v, this.w.lang ?? i18n.lang);
    if (typeof v !== "string") return null;
    if (f.type === "choice") {
      const names = eachName(f.options.choices ?? [], v);
      return names.length > 1 ? new Several(names) : (names[0] ?? null);
    }
    const d = f.type === "date" ? dayOf(v) : null;
    return d === null ? null : new Day(d);
  }

  private col(own: string, address: string): Value | Several {
    const r = this.w.rows.get(address);
    if (!r) return null;
    if (own === "name") return r.name || null;
    if (own === "open") return r.open;
    if (own === "done") return r.done;
    if (own === "next") {
      const d = r.next === null ? null : dayOf(r.next);
      return d === null ? null : new Day(d);
    }
    const f = this.fields.live(own);
    if (!f) return new Bad("gone");
    // (A detail of another kind waits hidden on the row: Book made a Recipe.)
    if (f.kind !== r.kind) return null;
    return f.type === "calc" ? (this.values.get(own)?.get(address) ?? null) : this.typed(f, address);
  }

  private eval(e: Calc, address: string): Value {
    return inWords(this.raw(e, address));
  }
  /** `eval`, a choice that holds several still each of them. */
  private raw(e: Calc, address: string): Value | Several {
    if ("n" in e) return e.n;
    if ("t" in e) {
      const d = dayOf(e.t);
      return d === null ? e.t || null : new Day(d);
    }
    if ("today" in e) return this.today;
    if ("own" in e) return this.col(e.own, address);
    if ("how" in e) return this.across(e, address);
    if (e.do === "=") {
      const [a, b] = e.of.map((x) => this.raw(x, address));
      if (a instanceof Several || b instanceof Several) return a instanceof Bad ? a : b instanceof Bad ? b : sameAny(a, b) ? 1 : 0;
      return combine("=", [a, b], this.w.lang ?? i18n.lang);
    }
    if (e.do !== "if")
      return combine(
        e.do,
        e.of.map((x) => this.eval(x, address)),
        this.w.lang ?? i18n.lang,
      );
    const v = this.eval(e.of[0], address);
    return v instanceof Bad ? v : this.raw(e.of[truthy(v) ? 1 : 2], address);
  }

  private across(e: Extract<Calc, { how: CalcHow }>, address: string): Value {
    const link = this.fields.live(e.link);
    if (!link || link.type !== "link") return new Bad("gone");
    const theirs = this.fields.far(link, e.side);
    const mine = this.fields.far(link, e.side === "from" ? "to" : "from");
    // (This row is of the calculation's: a link sent to another kind since has nothing for it.)
    if (mine !== null && this.w.rows.get(address)?.kind !== mine) return new Bad("gone");
    const others = (e.side === "from" ? this.w.links[e.link]?.[address] : this.naming.get(e.link)?.get(address)) ?? [];
    let rows = 0;
    let given = 0;
    const sum: number[] = [];
    let yes = 0;
    let best: Value = null;
    const words: string[] = [];
    for (const o of others) {
      const r = this.w.rows.get(o);
      // (Archived counts; the Trash never does.)
      if (!r || r.away === "trash" || (theirs !== null && r.kind !== theirs)) continue;
      if (e.only) {
        const only = this.eval(e.only, o);
        if (only instanceof Bad && only.why !== "zero") return only;
        if (!truthy(only)) continue;
      }
      rows += 1;
      if (!e.what) continue;
      const v = this.eval(e.what, o);
      if (v === null || (v instanceof Bad && v.why === "zero")) continue;
      if (v instanceof Bad) return v;
      const least = e.how === "smallest" || e.how === "earliest";
      const extreme = least || e.how === "largest" || e.how === "latest";
      if (e.how === "share" || e.how === "count") {
        if (truthy(v)) yes += 1;
        given += 1;
      } else if (typeof v === "number" && (e.how === "sum" || e.how === "average")) {
        sum.push(v);
        given += 1;
      } else if (typeof v === "string" && e.how === "join") words.push(v);
      else if (extreme && (v instanceof Day || (typeof v === "number" && (e.how === "smallest" || e.how === "largest")))) {
        if (best === null || (before(v, best) === least && !same(v, best))) best = v;
      } else return new Bad("type");
    }
    if (e.how === "sum") return total(sum);
    if (e.how === "average") return given ? combine("/", [total(sum), given], "en") : null;
    if (e.how === "count") return !e.what ? rows : this.fields.says(e.what) === "tick" ? yes : given;
    if (e.how === "share") return rows ? (100 * yes) / rows : null;
    return e.how === "join" ? words.join(", ") || null : best;
  }

  /** One calculation on one row, as it is stored. */
  one(f: ThingField, address: string): Value {
    const tree = calcOf(f);
    if (!tree) return new Bad("unread");
    const v = this.eval(tree, address);
    const gives = sort(this.fields.gives(f));
    if (typeof v === "number" && gives === "number") return typeof f.options.decimals === "number" ? rounded(v, f.options.decimals) : tidy(v);
    if (typeof v === "string" && gives === "text") return v === "" ? null : cut(v);
    return v === null || v === "" || v instanceof Bad || (v instanceof Day && gives === "date") ? v || null : new Bad("type");
  }

  everything(): Results {
    const { order, round } = this.fields.order();
    const of = new Map<string, string[]>();
    for (const [a, r] of this.w.rows)
      if (r.kind) {
        if (!of.has(r.kind)) of.set(r.kind, []);
        of.get(r.kind)!.push(a);
      }
    const out: Results = new Map();
    for (const id of [...order, ...round]) {
      const f = this.fields.by.get(id)!;
      const all = new Map<string, Value>();
      this.values.set(id, all);
      for (const a of of.get(f.kind) ?? []) {
        const v = round.has(id) ? new Bad("round") : this.one(f, a);
        if (v === null) continue;
        all.set(a, v);
        if (!out.has(a)) out.set(a, {});
        out.get(a)![id] = cellOf(v)!;
      }
    }
    return out;
  }
}

/** A value as it goes to the page. */
export const cellOf = (v: Value): Cell | null => (v instanceof Day ? dayText(v.n) : v instanceof Bad ? { err: v.why } : v);

// ---- Typed, and printed back ----

type Said = { en: string; fr: string; also?: string[] };
const FUNCTIONS: Record<string, Said> = {
  sum: { en: "sum", fr: "somme" },
  average: { en: "average", fr: "moyenne" },
  smallest: { en: "smallest", fr: "minimum", also: ["min"] },
  largest: { en: "largest", fr: "maximum", also: ["max"] },
  count: { en: "count", fr: "nombre" },
  share: { en: "share", fr: "part" },
  earliest: { en: "earliest", fr: "premier" },
  latest: { en: "latest", fr: "dernier" },
  join: { en: "join", fr: "liste" },
  round: { en: "round", fr: "arrondi" },
  if: { en: "if", fr: "si" },
  and: { en: "and", fr: "et" },
  or: { en: "or", fr: "ou" },
  not: { en: "not", fr: "non", also: ["pas"] },
  days: { en: "days", fr: "jours" },
  plus: { en: "plus", fr: "plus" },
  week: { en: "week", fr: "semaine" },
  month: { en: "month", fr: "mois" },
  words: { en: "words", fr: "texte" },
  empty: { en: "empty", fr: "vide" },
};
const NOUNS: Record<string, Said> = {
  today: { en: "today", fr: "aujourd’hui" },
  name: { en: "name", fr: "nom" },
  open: { en: "open tasks", fr: "tâches à faire" },
  done: { en: "done tasks", fr: "tâches faites" },
  next: { en: "next time", fr: "prochaine date" },
};
const WHERE: Said = { en: "where", fr: "où" };
const ways = (o: Said): string[] => [o.en, o.fr, ...(o.also ?? [])];

/** A character as names are compared: no capital, no accent on a Latin letter, one apostrophe, one
 * sort of space (say.rs `low`). */
const low = (c: string): string => {
  if (/['’‘ʼ]/.test(c)) return "'";
  if (/[\p{White_Space}\p{Cc}]/u.test(c)) return " ";
  const l = c.toLowerCase();
  if ([...l].length > 1) return c;
  const apart = l.normalize("NFD");
  return /^[a-z][\u0300-\u036f]+$/.test(apart) ? apart[0] : l;
};
const folded = (s: string): string[] => [...s.normalize("NFC").trim()].map(low);
const key = (s: string): string => folded(s).join("");
const isWord = (c: string | undefined): boolean => c !== undefined && /[\p{Alphabetic}\p{N}]/u.test(c);
/** "Where" in French and "or" differ by an accent alone, kept here. */
const ACCENTED = new Set(["où"]);

/** Reads a calculation typed for a detail of `kind`; refused with what isn't understood. */
export function read(text: string, kind: string, fields: Fields, lang: Lang): Calc {
  if ([...text].length > 10_000) throw new CalcNo("limit");
  const T = [...text.normalize("NFC")];
  const F = T.map(low);
  let at = 0;
  let deep = 0;
  // (A « ; » outside words: typed the French way, whatever Dobo speaks, so a comma between two
  // digits is a decimal's.)
  const comma = lang === "fr" || /;/.test(text.replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, ""));
  const rest = (from = at): string => T.slice(from, from + 80).join("");
  const ws = () => {
    while (F[at] === " ") at++;
  };
  const no = (from = at): CalcNo => {
    const left = rest(from).trim();
    return new CalcNo("unread", [/^[\p{Alphabetic}\p{N}’' ]+|^./u.exec(left)?.[0].trim() ?? T.join("").trim()]);
  };
  /** One of these signs, taken (the longest first). */
  const sign = <S extends string>(signs: Record<string, S>): S | null => {
    ws();
    for (const s of Object.keys(signs).sort((a, b) => b.length - a.length))
      if (rest().startsWith(s)) {
        at += [...s].length;
        return signs[s];
      }
    return null;
  };
  /** Nothing of this name on such a row: a detail taken out is gone, anything else not understood. */
  const unknown = (scope: string | null, from = at): CalcNo => {
    const n = no(from);
    const out = fields.all.find((f) => f.kind === scope && !fields.live(f.id) && key(f.name) === key(n.names[0]));
    return out ? new CalcNo("gone", [out.name]) : n;
  };
  const take = (c: string): boolean => sign({ [c]: "y" }) !== null;
  const need = (c: string) => {
    if (!take(c)) throw no();
  };
  const opens = (from: number): boolean => rest(from).trimStart().startsWith("(");
  /** How long `name` is at this place, as whole words (0: it isn't there). */
  const here = (name: string): number => {
    const n = folded(name);
    let end = at;
    for (const c of n) {
      if (F[end] !== c) return 0;
      end++;
      // (One space or several.)
      while (c === " " && F[end] === " ") end++;
    }
    if (!n.length || (isWord(n[n.length - 1]) && isWord(F[end]))) return 0;
    const typed = T.slice(at, end).join("").toLowerCase();
    // (« ou » is "or", « où » is "where".)
    if (name.length === 2 && key(name) === "ou" && ACCENTED.has(name) !== ACCENTED.has(typed)) return 0;
    return end - at;
  };
  const word = (o: Said): boolean => {
    ws();
    const n = Math.max(...ways(o).map(here));
    at += n;
    return n > 0;
  };
  type Found = { fn?: string; noun?: string; field?: ThingField };
  /** A name at this place: one of ours or a detail's, the longest; ours of the same length. */
  const named = (scope: string | null, only?: (f: ThingField) => boolean): Found | null => {
    ws();
    const mine = fields.of(scope).filter(only ?? (() => true));
    if (F[at] === "[") {
      // (A "]" in it is typed twice.)
      let end = at + 1;
      while (end < T.length && (T[end] !== "]" || T[end + 1] === "]")) end += T[end] === "]" ? 2 : 1;
      const name = T.slice(at + 1, end).join("").replaceAll("]]", "]").trim();
      const is = (f: ThingField) => key(f.name) === key(name);
      const field = mine.find(is);
      if (end >= T.length) throw no(at + 1);
      const out = fields.all.find((f) => f.kind === scope && !fields.live(f.id) && is(f));
      if (!field) throw out ? new CalcNo("gone", [out.name]) : new CalcNo("unread", [name]);
      at = end + 1;
      return { field };
    }
    let best: Found | null = null;
    let long = 0;
    const offer = (n: number, f: Found) => {
      if (n > long) {
        best = f;
        long = n;
      }
    };
    if (!only) {
      for (const [fn, o] of Object.entries(FUNCTIONS))
        for (const s of ways(o)) {
          const n = here(s);
          if (n && opens(at + n)) offer(n, { fn });
        }
      for (const [noun, o] of Object.entries(NOUNS)) for (const s of ways(o)) offer(here(s), { noun });
    }
    for (const field of mine) offer(here(field.name), { field });
    at += long;
    return best;
  };
  const isLink = (f: ThingField) => f.type === "link" || f.type === "back";
  const way = (f: ThingField): { link: string; side: "from" | "to"; there: string | null } => {
    if (f.type === "link") return { link: f.id, side: "from", there: f.options.to ?? null };
    const link = fields.live(f.options.of ?? "");
    if (!link) throw new CalcNo("gone", [f.name]);
    return { link: link.id, side: "to", there: link.kind };
  };

  /** After a link's name: ".Price", ".(Hours × Rate)". */
  const what = (there: string | null): Calc | undefined => {
    if (!take(".")) return undefined;
    if (take("(")) {
      const e = either(there, true);
      need(")");
      return e;
    }
    ws();
    const from = at;
    const n = named(there);
    if (n?.field && !isLink(n.field)) return { own: n.field.id };
    if (n?.noun && n.noun !== "today") return { own: n.noun };
    throw n ? no(from) : unknown(there, from);
  };
  const cross = (how: CalcHow): Calc => {
    ws();
    const from = at;
    const n = named(kind, isLink);
    if (!n?.field) throw unknown(kind, from);
    const { link, side, there } = way(n.field);
    const w = what(there) ?? (how === "join" ? { own: "name" } : undefined);
    if (!w && how !== "count") throw new CalcNo("type", [how === "earliest" || how === "latest" ? "date" : "number", n.field.name]);
    const only = word(WHERE) ? either(there, true) : undefined;
    return { how, link, side, ...(w ? { what: w } : {}), ...(only ? { only } : {}) };
  };
  const parts = (scope: string | null, across: boolean): Calc[] => {
    const out: Calc[] = [];
    if (take(")")) return out;
    do out.push(either(scope, across));
    while (sign({ ";": "y", ",": "y" }));
    need(")");
    return out;
  };

  function quoted(): Calc | null {
    const close: Record<string, string> = { '"': '"', "“": "”", "«": "»" };
    const c = Object.hasOwn(close, T[at] ?? "") ? close[T[at]] : undefined;
    if (!c) return null;
    const from = at++;
    let s = "";
    for (; ; at++) {
      if (T[at] === undefined) throw new CalcNo("unread", [rest(from).trim()]);
      // (A straight quote inside is typed twice.)
      if (T[at] === c) {
        if (c !== '"' || T[at + 1] !== '"') break;
        at++;
      }
      s += T[at];
    }
    at++;
    return { t: c === "»" ? s.trim() : s };
  }
  function primary(scope: string | null, across: boolean): Calc {
    ws();
    const from = at;
    if (take("(")) {
      const e = either(scope, across);
      need(")");
      return e;
    }
    const words = quoted();
    if (words) return words;
    const date = /^\d{4}-\d\d-\d\d(?!\d)/.exec(rest())?.[0];
    if (date) {
      if (dayOf(date) === null) throw new CalcNo("unread", [date]);
      at += date.length;
      return { t: date };
    }
    // (English writes a thousand "1,000", which here would be two parts, 1 and 0. A space after the
    // comma tells them apart.)
    const thousands = comma ? null : /^\d{1,3}(?:,\d{3}(?!\d))+(?:\.\d+)?/.exec(rest());
    if (thousands) throw new CalcNo("unread", [thousands[0]]);
    // (Thousands may stand apart: 1 920,50.)
    const digits = (comma ? /^(?:\d{1,3}(?:\s\d{3}(?!\d))+|\d+)?(?:[.,]\d+)?/ : /^(?:\d{1,3}(?:\s\d{3}(?!\d))+|\d+)?(?:\.\d+)?/).exec(rest())![0];
    const n = named(scope);
    // (A detail called "12" is typed [12].)
    if (digits && !isWord(T[from + digits.length]) && at <= from + digits.length) {
      at = from + digits.length;
      return { n: Number(digits.replace(/\s/g, "").replace(",", ".")) };
    }
    if (!n) throw unknown(scope, from);
    if (n.noun) return n.noun === "today" ? { today: true } : { own: n.noun };
    if (n.field) {
      if (!isLink(n.field)) return { own: n.field.id };
      // (A link read without a function: what it names, added up, the latest, or the names.)
      if (across) throw no(from);
      const { link, side, there } = way(n.field);
      const w = what(there) ?? { own: "name" };
      const g = fields.says(w);
      return { how: g === "number" || g === "tick" ? "sum" : g === "date" ? "latest" : "join", link, side, what: w };
    }
    const fn = n.fn!;
    need("(");
    if (HOWS.includes(fn as CalcHow)) {
      if (across) throw no(from);
      const e = cross(fn as CalcHow);
      need(")");
      return e;
    }
    if (fn === "empty" && !across) {
      // (Is a link empty: it names nothing.)
      const back = at;
      let l: Found | null = null;
      try {
        l = named(scope, isLink);
      } catch {
        /* ("[Deadline]": a detail, read below) */
      }
      if (l?.field && take(")")) {
        const { link, side } = way(l.field);
        return { do: "=", of: [{ how: "count", link, side }, { n: 0 }] };
      }
      at = back;
    }
    const of = parts(scope, across);
    if (fn === "round" && of.length === 1) of.push({ n: 0 });
    if (fn === "if" && of.length === 2) of.push({ t: "" });
    const [least, most] = PARTS[fn as CalcOp];
    if (of.length < least || of.length > most) throw no(from);
    return { do: fn as CalcOp, of };
  }
  const deeper = (f: () => Calc): Calc => {
    if (++deep > 2 * DEEP) throw new CalcNo("limit");
    const e = f();
    deep--;
    return e;
  };
  const minus = (e: Calc): Calc => ("n" in e ? { n: 0 - e.n } : { do: "-", of: [{ n: 0 }, e] });
  function unary(scope: string | null, across: boolean): Calc {
    if (!sign({ "−": "y", "-": "y" })) return primary(scope, across);
    return minus(deeper(() => unary(scope, across)));
  }
  /** A chain of signs of one strength. (`joined`: made by this chain, so "a + b + c" is one sum,
   * "(a + b) + c" two.) */
  function chain(next: () => Calc, signs: Record<string, string>, put: (l: Calc, r: Calc, s: string, joined: boolean) => Calc): Calc {
    let l = next();
    let joined = false;
    for (let s = sign(signs); s; s = sign(signs)) {
      l = put(l, next(), s, joined);
      joined = true;
    }
    return l;
  }
  const more = (op: CalcOp, l: Calc, r: Calc, joined: boolean): Calc => ({ do: op, of: joined && "do" in l && l.do === op ? [...l.of, r] : [l, r] });
  const times = (scope: string | null, across: boolean) =>
    chain(
      () => unary(scope, across),
      { "×": "*", "*": "*", "÷": "/", "/": "/" },
      (l, r, s, joined) => (s === "*" ? more("*", l, r, joined) : { do: "/", of: [l, r] }),
    );
  const sums = (scope: string | null, across: boolean) =>
    chain(
      () => times(scope, across),
      { "+": "+", "−": "-", "-": "-" },
      (l, r, s, joined) => {
        // (What each side is says which it is: dates have their own.)
        // (Refused, if need be, once it is all read.)
        const [a, b] = [l, r].map((e) => sort(fields.says(e) ?? "text"));
        if (s === "+") {
          if (a === "date" && b === "number") return { do: "plus", of: [l, r] };
          if (a === "number" && b === "date") return { do: "plus", of: [r, l] };
          return more(a === "text" || b === "text" ? "words" : "+", l, r, joined);
        }
        if (a === "date" && b === "date") return { do: "days", of: [r, l] };
        return a === "date" ? { do: "plus", of: [l, minus(r)] } : { do: "-", of: [l, r] };
      },
    );
  function compare(scope: string | null, across: boolean): Calc {
    const l = sums(scope, across);
    const s = sign({ "=": "=", "≠": "≠", "!=": "≠", "<>": "≠", "<": "<", "<=": "≤", "≤": "≤", ">": ">", ">=": "≥", "≥": "≥" });
    if (!s) return l;
    const r = sums(scope, across);
    if (s === "=") return { do: "=", of: [l, r] };
    if (s === "≠") return { do: "not", of: [{ do: "=", of: [l, r] }] };
    return { do: s === "<" || s === ">" ? "<" : "<=", of: s === "<" || s === "≤" ? [l, r] : [r, l] };
  }
  function denied(scope: string | null, across: boolean): Calc {
    ws();
    const back = at;
    // ("not Paid"; "not(Paid)" is a function like the others. A detail called "Not sure" is itself.)
    if (word(FUNCTIONS.not) && !opens(at)) {
      const after = at;
      at = back;
      const itself = named(scope);
      if (!itself?.field) {
        at = after;
        return { do: "not", of: [deeper(() => denied(scope, across))] };
      }
    }
    at = back;
    return compare(scope, across);
  }
  const joined = (next: () => Calc, op: "and" | "or"): Calc => {
    const of = [next()];
    while (word(FUNCTIONS[op])) of.push(next());
    return of.length > 1 ? { do: op, of } : of[0];
  };
  function either(scope: string | null, across: boolean): Calc {
    return deeper(() => joined(() => joined(() => denied(scope, across), "and"), "or"));
  }

  const e = either(kind, false);
  ws();
  if (at < T.length) throw no();
  return shaped(e);
}

/** A calculation as it would be typed, in the language shown. Read back, it is the same tree. */
export function print(e: Calc, kind: string | null, fields: Fields, lang: Lang): string {
  const plain = written(e, kind, fields, lang, false);
  if (kind === null) return plain;
  try {
    if (JSON.stringify(read(plain, kind, fields, lang)) === JSON.stringify(e)) return plain;
  } catch {
    /* (said the surer way) */
  }
  return written(e, kind, fields, lang, true);
}

// How strongly each sign holds its parts.
const OR = 1;
const AND = 2;
const SAME = 4;
const SUM = 5;
const TIMES = 6;
const ONE = 7;

/** `sure`: every name in brackets, and the dates' signs as functions. */
function written(tree: Calc, kind: string | null, fields: Fields, lang: Lang, sure: boolean): string {
  // (A function's name is one only before a bracket: a detail may be called "Month".)
  const ours = new Set([FUNCTIONS.and, FUNCTIONS.or, FUNCTIONS.not, WHERE, ...Object.values(NOUNS)].flatMap(ways).map(key));
  const name = (id: string): string => {
    const n = fields.by.get(id)?.name ?? "…";
    const clear = /^\p{L}[\p{L}\p{N} ’'-]*$/u.test(n) && !ours.has(key(n));
    return clear && !sure ? n : `[${n.replaceAll("]", "]]")}]`;
  };
  const fn = (f: string, of: string[]): [string, number] => [`${FUNCTIONS[f][lang]}(${of.join(lang === "fr" ? " ; " : ", ")})`, ONE];
  const number = (n: number) => plainly(Math.abs(n)).replace(".", lang === "fr" ? "," : ".");
  const still = (e: Calc) => "n" in e || "t" in e || "today" in e;
  const say = (e: Calc, least: number): string => {
    const [s, holds] = piece(e);
    return holds < least ? `(${s})` : s;
  };
  /** A chain: its first part may be one of the same strength, but for the same sign again. */
  const infix = (of: Calc[], s: string, at: number, op: CalcOp): [string, number] => [
    of.map((x, i) => say(x, i === 0 && !("do" in x && x.do === op) ? at : at + 1)).join(` ${s} `),
    at,
  ];
  function piece(e: Calc): [string, number] {
    if ("n" in e) return e.n < 0 ? [`−${number(e.n)}`, TIMES] : [number(e.n), ONE];
    if ("t" in e && dayOf(e.t) !== null) return [e.t, ONE];
    if ("t" in e) return [`"${e.t.replace(/"/g, '""')}"`, ONE];
    if ("today" in e) return [NOUNS.today[lang], ONE];
    if ("own" in e) return [TASKS.includes(e.own) ? NOUNS[e.own][lang] : name(e.own), ONE];
    if ("how" in e) {
      const back = fields.all.find((f) => f.type === "back" && f.options.of === e.link);
      const link = name(e.side === "to" && back ? back.id : e.link);
      const what = !e.what ? "" : "own" in e.what ? `.${say(e.what, ONE)}` : `.(${say(e.what, OR)})`;
      return fn(e.how, [`${link}${what}${e.only ? ` ${WHERE[lang]} ${say(e.only, OR)}` : ""}`]);
    }
    const [a, b] = e.of;
    switch (e.do) {
      case "+":
        return infix(e.of, "+", SUM, "+");
      case "-":
        return [`${say(a, SUM)} − ${say(b, TIMES)}`, SUM];
      case "*":
        return infix(e.of, "×", TIMES, "*");
      case "/":
        return [`${say(a, TIMES)} ÷ ${say(b, ONE)}`, TIMES];
      case "and":
      case "or": {
        if (e.of.length === 1) break;
        const at = e.do === "or" ? OR : AND;
        return [e.of.map((x) => say(x, at + 1)).join(` ${FUNCTIONS[e.do][lang]} `), at];
      }
      case "not":
        if ("do" in a && a.do === "=") return [`${say(a.of[0], SUM)} ≠ ${say(a.of[1], SUM)}`, SAME];
        break;
      case "=":
        return [`${say(a, SUM)} = ${say(b, SUM)}`, SAME];
      case "<":
      case "<=":
        if (still(a) && !still(b)) return [`${say(b, SUM)} ${e.do === "<" ? ">" : "≥"} ${say(a, SUM)}`, SAME];
        return [`${say(a, SUM)} ${e.do === "<" ? "<" : "≤"} ${say(b, SUM)}`, SAME];
      case "days":
        if (sure) break;
        return [`${say(b, SUM)} − ${say(a, TIMES)}`, SUM];
      case "plus":
        if (sure) break;
        if ("n" in b && b.n < 0) return [`${say(a, SUM)} − ${number(b.n)}`, SUM];
        if ("do" in b && b.do === "-" && "n" in b.of[0] && b.of[0].n === 0) return [`${say(a, SUM)} − ${say(b.of[1], TIMES)}`, SUM];
        return [`${say(a, SUM)} + ${say(b, TIMES)}`, SUM];
    }
    return fn(
      e.do,
      e.of.map((x) => say(x, OR)),
    );
  }
  return say(tree, OR);
}
