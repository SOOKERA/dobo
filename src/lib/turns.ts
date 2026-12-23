// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Changes made inside one another: one sent while another's answer is on its way, or while the
// cards of another are still leaving the board. One rule for every row the store keeps:
//
//   The last one asked has the last word, field by field.
//
// Each question to the notes file has a number, its turn, in the order asked (Rust does them in
// that order), and each field of a row remembers the turn that last changed it. Then:
// - Taken in: an answer, whenever it comes or is shown, changes nothing a later turn changed. What
//   was made since stays, what was deleted since doesn't come back (`write`, which every list of the
//   store goes through as it is set; nothing to remember at each place that changes one).
// - Sent: a note, a line or a setting is saved whole, so it is never sent as the screen has it while
//   an answer that may change it is on its way: shown at once, it is sent once that answer is here,
//   with only its own fields over the row as the file has it (`ask`). What is asked after it goes
//   after it, in order, as Rust would do them anyway. Nothing on screen waits for any of this.
// - Never for ever: what is held waits 3 s at most from the moment it was asked (`LIMIT`, as the
//   store's other waits), then it is sent; what it waited for is waited for no more. Sent at once
//   when Dobo is about to quit, hide, back up or restore (`hurry`).
// - After a restore (`restored`) nothing known from before counts: an answer asked before it is
//   taken in nowhere, a page's revision of before is no measure, and what is still held of before
//   is never sent into the notes put back (refused, and said).
import type { Backend } from "./backend";
import { sameValue } from "./calendarSettings";

/** The lists the store keeps, and what names a row of each. */
const KEY = {
  notes: "id",
  items: "id",
  pictures: "id",
  doneLog: "id",
  places: "id",
  pages: "address",
  things: "address",
  kinds: "id",
  fields: "id",
  marks: "address",
  lineLinks: "item_id",
} as const;
export type Table = keyof typeof KEY;
type Row = Record<string, unknown>;
type RowKey = string | number;

/** The rows sent whole, and the argument's table. */
const WHOLE = { updateNote: "notes", updateItem: "items", setSetting: "settings" } as const;
/** What may change a note, a line or a setting without the screen knowing until it is answered. */
const VAULT = ["setHome", "makeBoard", "unmakeBoard", "putAwayPlace", "putBackAway", "dropAway", "placeSpace", "vaultWrite", "vaultUndo"] as const;
const UNSEEN: Record<(typeof WHOLE)[keyof typeof WHOLE], ReadonlySet<string>> = {
  notes: new Set([...VAULT, "trashNotes", "untrashNotes", "deletePlace", "putBackPlace", "renamePlace", "setNoteBoard", "deleteNote", "inboxFor", "dropEmptyInbox", "restore"]),
  items: new Set(["answerRing", "setItemLink", "undoTick", "restore"]),
  settings: new Set(VAULT),
};
/** Everything that reads or changes the rows, one after another on Rust's main thread. */
const IN_ORDER: ReadonlySet<string> = new Set([
  ...VAULT,
  ...["loadAll", "createNote", "updateNote", "deleteNote", "trashNotes", "untrashNotes", "reorderNotes", "listPlaces", "createPlace", "renamePlace", "movePlace", "deletePlace", "putBackPlace", "setNoteBoard"],
  ...["createItem", "updateItem", "forgetDone", "undoTick", "deleteItem", "setSetting", "inboxFor", "dropEmptyInbox", "answerRing", "setItemLink", "deletePicture", "releasePicture"],
  ...["addressFor", "lineLinkSet", "placeItem", "markOpened", "setPin"],
]);
/** Those Rust does off its main thread (backend.ts): no order with the others. A page's save has its
 * revision to tell which is the last; the others are taken in as of their answer. */
const APART: ReadonlySet<string> = new Set(["restore", "pageSave", "pageSavePlace"]);

/** Where an answer holds rows, and of which list. */
const HELD: Record<string, Table> = {
  ...{ note: "notes", notes: "notes", item: "items", steps: "items", place: "places", thing: "things", things: "things", info: "pages", pages: "pages" },
  ...{ kinds: "kinds", fields: "fields", mark: "marks", link: "lineLinks" },
};
/** The commands that answer a row, or a list of some. */
const ANSWERS: Record<string, Table> = {
  ...{ createNote: "notes", updateNote: "notes", setNoteBoard: "notes", untrashNotes: "notes" },
  ...{ createItem: "items", updateItem: "items", answerRing: "items", setItemLink: "items" },
  ...{ createPlace: "places", renamePlace: "places", movePlace: "places", markOpened: "marks" },
};
/** A page's fields that aren't its writing's (whose revision says which is the last). */
const NOT_WRITING: ReadonlySet<string> = new Set(["kind", "krev", "details"]);
/** What is held waits at most this long from the moment it is asked (ms). */
export const LIMIT = 3000;
/** The questions that only read: never refused for a restore. */
const READS: ReadonlySet<string> = new Set(["loadAll", "listPlaces"]);
/** In place of a field: the row itself, made, gone; a setting that isn't an object. */
const MADE = "+made";
const GONE = "+gone";
/** The turn it was last deleted at, once it is back. */
const WENT = "+went";
const ALL = "+all";
/** The whole row, as an answer had it. */
const ROW = "+row";

/** An answer whose rows aren't on the board yet: its cards are still leaving (`hold`). */
export interface Coming {
  turn: number;
  rows: Map<Table, Map<RowKey, Row>>;
  gone: Map<Table, ReadonlySet<RowKey>>;
}
interface Asked {
  name: string;
  turn: number;
  /** The row it saves whole. */
  of: string | null;
  done: Promise<unknown>;
  /** Waited for its whole `LIMIT` once already: nothing waits for it any more. */
  late: boolean;
}
/** A row Rust told of by itself while the notes were being read (`told`): those readings never take
 * back what it changed. */
interface News {
  table: Table;
  key: RowKey;
  /** The readings on their way as it was told. */
  reads: ReadonlySet<number>;
  /** The fields it changed on screen, and the turn they were given then. */
  fields: Map<string, number>;
  /** It brought the row (none was on screen). */
  made: number | null;
}

/** A promise, and what settles it. */
function resolvable(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((ok) => (resolve = ok));
  return { promise, resolve };
}
const isObject = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
/** The same; an empty field and one left out are. */
const same = (a: unknown, b: unknown) => a === b || sameValue(a ?? null, b ?? null);
const fieldsOf = (a: Row, b: Row): Set<string> => new Set([...Object.keys(a), ...Object.keys(b)]);
/** `f` of `to` as `from` has it. */
function give(to: Row, from: Row, f: string) {
  if (f in from) to[f] = from[f];
  else delete to[f];
}

export class Turns {
  #turn = 0;
  /** The last one answered: what Rust tells by itself (a reminder's line) is at least as late. */
  #answered = 0;
  /** An answer's turn, and each of its rows' until it is taken in. */
  #of = new WeakMap<object, number>();
  /** Which turn last changed each field of a row. */
  #at = new Map<string, Map<RowKey, Map<string, number>>>();
  /** The turn a list was last read whole: nothing of it is older. */
  #floor = new Map<string, number>();
  /** The rows as their last answer had them, which the screen may not yet: a whole row is sent over
   * this. */
  #known = new Map<string, Map<RowKey, { turn: number; row: Row }>>();
  #asked = new Map<number, Asked>();
  #coming = new Set<Coming>();
  /** The last save waiting to be sent: what is asked now is sent after it. */
  #queue: Promise<void> | null = null;
  #as: { turn: number; list: "whole" | "part" | null } | null = null;
  /** The turn of the last restore (0: none): nothing asked before it counts. */
  #restored = 0;
  /** What Rust told by itself while the notes were being read. */
  #news: News[] = [];
  #newsOf = new WeakMap<object, News>();
  /** Lets what is held go now (`hurry`). */
  #rush = resolvable();

  /** `now`: a note, a line or a setting as the screen has it. `refused`: what is held of before a
   * restore, never sent: said, and the error its caller gets. */
  constructor(
    private now: (table: "notes" | "items" | "settings", key: RowKey) => unknown,
    private refused: () => unknown = () => new Error("restored"),
  ) {}

  // ---- Asked ----

  /** The notes file's door, each question given its turn. */
  door(b: Backend): Backend {
    const made = new Map<string, { of: unknown; ask: unknown }>();
    return new Proxy(b, {
      get: (target, name) => {
        const there = target as unknown as Record<string | symbol, unknown>;
        const run = there[name];
        if (typeof name !== "string" || !(IN_ORDER.has(name) || APART.has(name)) || typeof run !== "function") return run;
        let m = made.get(name);
        if (m?.of !== run) made.set(name, (m = { of: run, ask: (...args: unknown[]) => this.ask(name, args, (a) => run.apply(target, a) as Promise<unknown>) }));
        return m.ask;
      },
    });
  }

  /** The questions on their way: waiting to be sent, or sent and not answered. */
  going(): Promise<unknown>[] {
    return [...this.#asked.values()].map((a) => a.done);
  }

  private ask(name: string, args: unknown[], run: (args: unknown[]) => Promise<unknown>): Promise<unknown> {
    const turn = ++this.#turn;
    const table = WHOLE[name as keyof typeof WHOLE] as (typeof WHOLE)[keyof typeof WHOLE] | undefined;
    const key = !table ? "" : table === "settings" ? (args[0] as string) : ((args[0] as Row).id as number);
    // (A note's two saves one after the other, each over what the one before came to. A line's go at
    // once: Rust tells by itself a copy from another moment of it, db.rs `not_stale`.)
    const of = table === "notes" ? `note ${key}` : null;
    // (After a restore, until the notes are read again: what the screen has of the row is of before.)
    const reread = !!table && this.#restored > 0 && (this.#floor.get(table) ?? 0) < this.#restored;
    const waits = table ? [...this.#asked.values()].filter((a) => !a.late && ((of && a.of === of) || UNSEEN[table].has(a.name) || (reread && a.name === "loadAll" && a.turn > this.#restored))) : [];
    const before = waits.map((a) => a.done);
    // (What it changes, known as it is asked: the rest of the row is the file's.)
    const at = table === "settings" ? 1 : 0;
    const mine = table && (before.length || this.#known.get(table)?.has(key)) ? this.own(table, key, args[at], turn) : null;
    const go = () => run(mine ? args.map((a, i) => (i === at ? this.over(table!, key, a as Row, mine) : a)) : args);
    const last = IN_ORDER.has(name) ? this.#queue : null;
    let answer: Promise<unknown>;
    if (!before.length && !last) answer = go();
    else {
      let ok!: (a: unknown) => void;
      let no!: (e: unknown) => void;
      answer = new Promise((a, b) => ([ok, no] = [a, b]));
      // (Never for ever: `LIMIT` from now, for it and what it waits for.)
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<"late">((up) => (timer = setTimeout(() => up("late"), LIMIT)));
      const rush = this.#rush.promise.then(() => "now" as const);
      const sent = (async () => {
        await last;
        if (before.length && (await Promise.race([Promise.allSettled(before).then(() => "ok" as const), limit, rush])) === "late")
          for (const a of waits) if (this.#asked.get(a.turn) === a) a.late = true;
        clearTimeout(timer);
        // (Asked before a restore and not sent: never into the notes put back.)
        if (turn < this.#restored && !READS.has(name)) return no(this.refused());
        try {
          go().then(ok, no);
        } catch (e) {
          no(e);
        }
      })();
      this.#queue = sent;
      void sent.then(() => this.#queue === sent && (this.#queue = null));
    }
    const done = answer.then(
      (a) => {
        this.#asked.delete(turn);
        this.#answered = Math.max(this.#answered, turn);
        this.keep(name, a, turn);
        return a;
      },
      (e) => {
        this.#asked.delete(turn);
        throw e;
      },
    );
    this.#asked.set(turn, { name, turn, of, done, late: false });
    return done;
  }

  /** What is held is sent now, without waiting any more for what it waits for (Dobo is about to
   * quit, hide, back up or restore: Rust does what it was sent first). */
  hurry() {
    this.#rush.resolve();
    this.#rush = resolvable();
  }
  /** The turn of the last question asked. */
  get last(): number {
    return this.#turn;
  }
  /** Whether something is held, not sent yet. */
  get holding(): boolean {
    return this.#queue != null;
  }

  /** The fields a whole row is sent for: what it has that the screen hasn't, and what the screen just
   * got with it. Null: no such row on screen, or a setting that isn't an object: sent as it is. */
  private own(table: "notes" | "items" | "settings", key: RowKey, row: unknown, turn: number): ReadonlySet<string> | null {
    const now = this.now(table, key);
    if (!isObject(now) || !isObject(row)) return null;
    const at = this.#at.get(table)?.get(key);
    return new Set([...fieldsOf(now, row)].filter((f) => at?.get(f) === turn || !same(now[f], row[f])));
  }

  /** A row as it is sent: its own fields, over the row as the file and the screen have it by now. */
  private over(table: "notes" | "items" | "settings", key: RowKey, row: Row, mine: ReadonlySet<string>): Row {
    const now = this.now(table, key);
    const known = this.#known.get(table)?.get(key);
    const out = { ...row };
    if (isObject(now)) for (const f of fieldsOf(now, row)) if (!mine.has(f)) give(out, now, f);
    if (known) for (const f of fieldsOf(known.row, out)) if (!mine.has(f) && this.at(table, key, f) <= known.turn) give(out, known.row, f);
    this.#over.set(row, out);
    return out;
  }
  #over = new WeakMap<object, Row>();
  /** What a row given to be saved was sent as (itself, most of the time): its answer is an answer to
   * that. */
  sentAs<T extends object>(row: T): T {
    return (this.#over.get(row) as T | undefined) ?? row;
  }

  /** An answer come: its turn on it and on its rows, and its notes, lines and settings kept. */
  private keep(name: string, a: unknown, turn: number) {
    if (!a || typeof a !== "object") return;
    this.#of.set(a, turn);
    // (Read whole: one turn for all of it, `as`.)
    if (name === "loadAll" || name === "listPlaces") return;
    const row = (table: Table, r: unknown) => {
      if (!isObject(r)) return;
      this.#of.set(r, turn);
      const k = r[KEY[table]] as RowKey;
      if (table === "notes" || table === "items") this.know(table, k, r, turn);
      // (Also where it is what the board has already: an older answer still to come changes none of it.
      // Off Rust's main thread, what is older isn't known by the order asked.)
      if (!IN_ORDER.has(name)) return;
      const coming = this.before(table, k, turn);
      if (!coming) this.stamp(table, k, ROW, turn);
      else for (const f of fieldsOf(coming, r)) if (!same(coming[f], r[f])) this.stamp(table, k, f, turn);
    };
    const rows = (table: Table, v: unknown) => (Array.isArray(v) ? v.forEach((r) => row(table, r)) : row(table, v));
    if (ANSWERS[name]) return rows(ANSWERS[name], a);
    // (Off Rust's main thread, a board's own note it made is as of its answer.)
    const made = a as Row;
    for (const [k, v] of Object.entries(made)) if (HELD[k]) rows(HELD[k], v);
    if (IN_ORDER.has(name) && isObject(made.made)) for (const [k, v] of Object.entries(made.made)) if (HELD[k]) rows(HELD[k], v);
    if (isObject(made.settings)) for (const [k, v] of Object.entries(made.settings)) if (isObject(v)) this.know("settings", k, v, turn);
  }
  private know(table: string, key: RowKey, row: Row, turn: number) {
    let t = this.#known.get(table);
    if (!t) this.#known.set(table, (t = new Map()));
    if ((t.get(key)?.turn ?? 0) <= turn) t.set(key, { turn, row });
  }

  /** A row Rust tells of by itself (a reminder went off): as late as the last answer. */
  told(table: "notes" | "items", row: object) {
    const key = (row as Row)[KEY[table]] as RowKey;
    this.#of.set(row, this.#answered);
    this.know(table, key, row as Row, this.#answered);
    // (The notes being read meanwhile may be read from before it: what it changes is put on again
    // after them, field by field, unless changed since.)
    const reads = new Set([...this.#asked.values()].filter((a) => a.name === "loadAll").map((a) => a.turn));
    if (!reads.size) return;
    const n: News = { table, key, reads, fields: new Map(), made: null };
    this.#news.push(n);
    this.#newsOf.set(row, n);
  }
  /** A backup was put back: the notes are another file's from here on. Nothing asked before counts
   * (its answer, a page's revision, what is held), and what is changed now waits for them to be read
   * again. */
  restored() {
    // (Its own turn: what Rust tells by itself from now on is as late as it, never of before.)
    this.#restored = this.#answered = ++this.#turn;
    this.#known.clear();
    this.#coming.clear();
    this.#news = [];
  }
  /** How many rows it remembers something of, by list (tests: rows long gone are let go). */
  sizes(): { at: Record<string, number>; known: Record<string, number>; asked: number; news: number } {
    const count = (m: Map<string, Map<RowKey, unknown>>) => Object.fromEntries([...m].map(([k, v]) => [k, v.size]));
    return { at: count(this.#at), known: count(this.#known), asked: this.#asked.size, news: this.#news.length };
  }
  turnOf(answer: object): number | undefined {
    return this.#of.get(answer);
  }

  // ---- Taken in ----

  /** `write` with what it changes counted as that answer's (or turn's), not as made now. `list`: the
   * lists it sets were read whole ("part": only they, not all the notes file). */
  as<T>(answer: object | number | undefined, write: () => T, list: "whole" | "part" | null = null): T {
    const turn = typeof answer === "object" ? this.#of.get(answer) : answer;
    if (turn === undefined) return write();
    const was = this.#as;
    this.#as = { turn, list };
    try {
      return write();
    } finally {
      this.#as = was;
    }
  }

  /** An answer about to be shown, its cards leaving first: until the function given back is called,
   * a later answer shows only what is its own, never half of this one. */
  hold(answer: object, rows: Partial<Record<Table, readonly object[]>>, gone: Partial<Record<Table, readonly RowKey[]>>): () => void {
    const turn = this.#of.get(answer);
    if (turn === undefined) return () => {};
    const c: Coming = { turn, rows: new Map(), gone: new Map() };
    for (const [t, list] of Object.entries(rows) as [Table, Row[]][]) c.rows.set(t, new Map(list.map((r) => [r[KEY[t]] as RowKey, r])));
    for (const [t, ids] of Object.entries(gone) as [Table, RowKey[]][]) c.gone.set(t, new Set(ids));
    this.#coming.add(c);
    return () => void this.#coming.delete(c);
  }

  /** A list as it is to be set (`next`, in place of `was`): each row with what a later turn changed
   * kept, the turn of what changes remembered. */
  write<T extends object>(table: Table, was: T[], next: T[]): T[] {
    const as = this.#as;
    // (Read whole, the same as shown: what it knew of older is let go all the same.)
    if (was === next) {
      if (as?.list) this.readWhole(table, as.turn, as.list === "part");
      return next;
    }
    // (An answer to a question of before a restore: of other notes.)
    if (as && as.turn < this.#restored) return was;
    const id = KEY[table];
    const key = (r: T) => (r as Row)[id] as RowKey;
    // (What stands before and after the change is the same: most changes are one row's.)
    let a = 0;
    let z = 0;
    const least = Math.min(was.length, next.length);
    while (a < least && was[a] === next[a]) a++;
    while (z < least - a && was[was.length - 1 - z] === next[next.length - 1 - z]) z++;
    const old = new Map<RowKey, T>();
    for (let i = a; i < was.length - z; i++) old.set(key(was[i]), was[i]);
    let outside: Set<RowKey> | null = null;
    const out = new Map<RowKey, T>();
    let changed = false;
    for (let i = a; i < next.length - z; i++) {
      const row = next[i];
      const k = key(row);
      const cur = out.get(k) ?? old.get(k);
      if (cur === undefined) {
        outside ??= new Set([...was.slice(0, a), ...was.slice(was.length - z)].map(key));
        // (There already, read since it was made: never twice.)
        if (outside.has(k)) {
          changed = true;
          continue;
        }
      } else if (out.has(k)) changed = true;
      const r = cur === row ? row : cur === undefined ? this.added(table, k, row) : this.changed(table, k, cur as Row, row);
      if (r !== row) changed = true;
      if (r) out.set(k, r as T);
    }
    for (const [k, row] of old)
      if (!out.has(k) && !this.removed(table, k)) {
        changed = true;
        out.set(k, row);
      }
    if (as?.list) this.readWhole(table, as.turn, as.list === "part");
    if (!changed) return next;
    return [...next.slice(0, a), ...out.values(), ...next.slice(next.length - z)];
  }

  /** A setting about to be set by the person: its turn is the question's that follows. */
  setting(key: string, was: unknown, next: unknown) {
    const by = this.#turn + 1;
    if (isObject(was) && isObject(next)) for (const f of fieldsOf(was, next)) !same(was[f], next[f]) && this.stamp("settings", key, f, by);
    else this.stamp("settings", key, ALL, by);
  }
  /** A setting as an answer has it, what was set since kept. */
  settingTaken(answer: object, key: string, was: unknown, value: unknown): unknown {
    const turn = this.#of.get(answer);
    if (turn === undefined) return value;
    if (turn < this.#restored) return was;
    if (this.at("settings", key, ALL) > turn) return was;
    if (!isObject(was) || !isObject(value)) return this.#at.get("settings")?.has(key) && [...this.#at.get("settings")!.get(key)!.values()].some((t) => t > turn) ? was : value;
    const out = { ...value };
    for (const f of fieldsOf(was, value)) if (this.at("settings", key, f) > turn) give(out, was, f);
    return out;
  }
  /** The settings read whole, with those of `was` set since. */
  settingsRead(answer: object, was: Row, next: Row): Row {
    const turn = this.#of.get(answer);
    if (turn === undefined) return next;
    if (turn < this.#restored) return was;
    const out = { ...next };
    for (const key of (this.#at.get("settings")?.keys() ?? []) as Iterable<string>) if (key in was || key in next) out[key] = this.settingTaken(answer, key, was[key], next[key]);
    this.readWhole("settings", turn);
    return out;
  }

  /** What Rust told of a row while reading `turn` was on its way. */
  private newsOf(table: Table, k: RowKey, turn: number): News | undefined {
    for (let i = this.#news.length - 1; i >= 0; i--) {
      const n = this.#news[i];
      if (n.table === table && n.key === k && n.reads.has(turn)) return n;
    }
    return undefined;
  }

  private others = (turn: number) => [...this.#coming].some((c) => c.turn < turn);

  private at(table: string, key: RowKey, field: string): number {
    const row = this.#at.get(table)?.get(key);
    return Math.max(this.#floor.get(table) ?? 0, row?.get(ROW) ?? 0, row?.get(field) ?? 0);
  }
  /** Whether a later turn than this answer's changed a field of a row. */
  later(answer: object, table: Table, key: RowKey, field: string): boolean {
    return this.at(table, key, field) > (this.#of.get(answer) ?? Infinity);
  }
  /** A row of an earlier answer not shown yet. */
  private before(table: Table, key: RowKey, turn: number): Row | undefined {
    for (const c of this.#coming) if (c.turn < turn && c.rows.get(table)?.has(key)) return c.rows.get(table)!.get(key);
    return undefined;
  }
  private stamp(table: string, key: RowKey, field: string, turn: number) {
    let t = this.#at.get(table);
    if (!t) this.#at.set(table, (t = new Map()));
    let row = t.get(key);
    if (!row) t.set(key, (row = new Map()));
    if ((row.get(field) ?? 0) < turn) row.set(field, turn);
    // (Changed again since Rust told of it: its news of that field is no more the last word.)
    for (const n of this.#news) if (n.table === table && n.key === key && n.fields.has(field) && n.fields.get(field) !== turn) n.fields.delete(field);
  }
  private readWhole(table: string, turn: number, part = false) {
    // (Only some of what changed it may be in it, an older answer still to be shown.)
    if (part && this.others(turn)) return;
    if ((this.#floor.get(table) ?? 0) < turn) this.#floor.set(table, turn);
    // (What Rust told of by itself is no more of use once every reading of then is in.)
    if (this.#news.length) this.#news = this.#news.filter((n) => n.table !== table || [...n.reads].some((t) => t > turn && this.#asked.has(t)));
    const t = this.#at.get(table);
    if (t) for (const [k, row] of t) if (![...row.values()].some((x) => x > turn)) t.delete(k);
    const known = this.#known.get(table);
    if (known) for (const [k, r] of known) if (r.turn <= turn) known.delete(k);
  }
  /** The turn a row being set belongs to (undefined: made here, now). An answer's row is one until it
   * is taken in: it is the board's own from then on. */
  private turnTaken(row: object): number | undefined {
    const turn = this.#of.get(row);
    if (turn !== undefined) this.#of.delete(row);
    return turn ?? this.#as?.turn;
  }

  private added(table: Table, k: RowKey, row: object): object | null {
    const turn = this.turnTaken(row);
    if (turn === undefined) {
      const gone = this.#at.get(table)?.get(k)?.get(GONE);
      if (gone) {
        this.#at.get(table)!.get(k)!.delete(GONE);
        this.stamp(table, k, WENT, gone);
      }
      this.stamp(table, k, MADE, this.#turn + 1);
      return row;
    }
    if (turn < this.#restored) return null;
    if ((this.#at.get(table)?.get(k)?.get(GONE) ?? 0) > turn) return null;
    // (Gone in a list read since. A page's save has no place in that order.)
    if (table !== "pages" && (this.#floor.get(table) ?? 0) > turn) return null;
    if (this.#as?.list !== "whole" && this.before(table, k, turn)) return null;
    // (A line whose note or task was deleted since it was asked for went with it, in the file too;
    // back by an Undo, they come back as they were then, without it.)
    if (table === "items" && !this.#as?.list && (this.went("notes", (row as Row).note_id, turn) || this.went("items", (row as Row).parent_id, turn))) return null;
    this.stamp(table, k, MADE, turn);
    const news = this.#newsOf.get(row);
    if (news) news.made = turn;
    return row;
  }

  /** Whether a row was deleted after that turn, back since or not. */
  private went(table: Table, k: unknown, turn: number): boolean {
    const row = k == null ? undefined : this.#at.get(table)?.get(k as RowKey);
    return Math.max(row?.get(GONE) ?? 0, row?.get(WENT) ?? 0) > turn;
  }

  /** Whether a row left out of a list is to go. */
  private removed(table: Table, k: RowKey): boolean {
    const as = this.#as;
    if (as?.list) {
      if (this.at(table, k, MADE) > as.turn) return false;
      if (this.newsOf(table, k, as.turn)?.made != null && (this.#at.get(table)?.get(k)?.get(GONE) ?? 0) <= as.turn) return false;
      if (as.list === "part") for (const c of this.#coming) if (c.turn < as.turn && c.gone.get(table)?.has(k)) return false;
    }
    this.stamp(table, k, GONE, as?.turn ?? this.#turn + 1);
    return true;
  }

  private changed(table: Table, k: RowKey, cur: Row, next: object): object {
    const row = next as Row;
    const turn = this.turnTaken(next);
    const fields = fieldsOf(cur, row);
    if (turn === undefined) {
      for (const f of fields) if (!same(cur[f], row[f])) this.stamp(table, k, f, this.#turn + 1);
      return next;
    }
    if (turn < this.#restored) return cur;
    const coming = this.#as?.list === "whole" ? undefined : this.before(table, k, turn);
    // (A page's writing: the higher revision is the later, but one of before a restore, which counts
    // for nothing against one of since.)
    const since = this.at(table, k, "rev") > this.#restored;
    const newer = table === "pages" && cur.rev !== row.rev ? (since ? (row.rev as number) > (cur.rev as number) : true) : null;
    // (Rust's own news, put on again over a reading that may be from before it.)
    const told = this.#as?.list ? this.newsOf(table, k, this.#as.turn) : undefined;
    const news = this.#newsOf.get(next);
    let out: Row | null = null;
    let took = false;
    for (const f of fields) {
      const waits = !!coming && same(coming[f], row[f]);
      if (same(cur[f], row[f])) {
        if (coming && !waits) this.stamp(table, k, f, turn);
        if (f in cur && cur[f] === undefined && row[f] === null) took = true;
        continue;
      }
      const keeps = !!told?.fields.has(f);
      const mine = newer !== null && !NOT_WRITING.has(f) ? !newer : waits || keeps || this.at(table, k, f) > turn;
      if (mine) give((out ??= { ...row }), cur, f);
      else {
        took = true;
        this.stamp(table, k, f, turn);
        news?.fields.set(f, turn);
      }
    }
    return took ? (out ?? next) : cur;
  }
}
