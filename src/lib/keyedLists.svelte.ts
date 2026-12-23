// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// One list per key (a note's lines, a line's steps), each in its own reactive cell: whoever reads
// one key wakes only when THAT key's list changes. A whole Map rebuilt at every write (the store's
// `lines` before) woke every reader of every note at each tick, edit or Undo: a board of 400 lines
// redid 400 rows' steps for one tick. Smoothness S14, fixer G6.

/** One key's value (undefined: none). */
class Cell<V> {
  v = $state.raw<V | undefined>(undefined);
}

/** What both kinds of keyed cells share: the cells, and how a reader of a key without one wakes
 * once it has one. */
class Keyed<V> {
  // (Cells are never dropped: a reader holds its key's cell, which must stay the one written.)
  protected cells = new Map<number, Cell<V>>();
  /** Bumped when a key that had no cell gets one that a reader asked for: what readers of a key
   * without one watch. */
  #added = $state(0);
  /** Keys read while they had no cell (plain, never read reactively): one made for them later,
   * with a value or quiet, wakes their readers, who then watch their own key. (A quiet cell made
   * for a key read before woke no one: a step given to that line later never reached it. Last
   * smoothness round, board L1.) */
  #missed = new Set<number>();

  /** The value of this key (undefined: none). Reactive for this key only. */
  get(key: number): V | undefined {
    const c = this.cells.get(key);
    if (c) return c.v;
    this.#missed.add(key);
    void this.#added;
    return undefined;
  }

  has(key: number): boolean {
    return this.get(key) !== undefined;
  }

  /** The cell of this key, made if it has none (`made`: made now). */
  protected cellOf(key: number): { cell: Cell<V>; made: boolean } {
    let cell = this.cells.get(key);
    if (cell) return { cell, made: false };
    cell = new Cell<V>();
    this.cells.set(key, cell);
    return { cell, made: true };
  }

  /** Readers of keys without a cell told, once, after a write that made cells: `made`, whether
   * some key was given a cell with a value (that wakes whoever read a missing key, as before);
   * `quiet`, the keys given an empty one (only their own earlier readers wake). */
  protected tell(made: boolean, quiet: Iterable<number>) {
    let wake = made;
    for (const key of quiet) if (this.#missed.has(key)) wake = true;
    // (Every reader of a missing key wakes: each one still without a cell notes its key again.)
    if (wake) {
      this.#missed.clear();
      this.#added++;
    }
  }
}

/** Read like a Map (`get`); written only by its owner (`write`). */
export class KeyedLists<V> extends Keyed<V[]> {
  /** The lists as they are, plain (never read reactively). */
  #now = new Map<number, V[]>();

  /** The list of this key as it is now, without waking on it. */
  peek(key: number): V[] | undefined {
    return this.#now.get(key);
  }

  /** Every key with a list and its list, as they are now (plain, not reactive: for tests and
   * checks). */
  snapshot(): Map<number, V[]> {
    return new Map(this.#now);
  }

  /** These keys' lists set (undefined: none now). A list the same as the one there (the same
   * things in the same order) is left as it was: its readers don't wake. `quiet`: keys given a
   * cell now (with no list) so their readers watch their own key, not every key added. */
  write(changes: Iterable<[number, V[] | undefined]>, quiet: Iterable<number> = []) {
    let added = false;
    for (const [key, raw] of changes) {
      const list = raw && raw.length ? raw : undefined;
      const was = this.#now.get(key);
      if (list === was || (list && was && sameList(was, list))) continue;
      if (list) this.#now.set(key, list);
      else this.#now.delete(key);
      if (!list && !this.cells.has(key)) continue;
      const { cell, made } = this.cellOf(key);
      if (made) added = true;
      cell.v = list;
    }
    const empty: number[] = [];
    for (const key of quiet) if (this.cellOf(key).made) empty.push(key);
    this.tell(added, empty);
  }

  /** Every key's list given anew (a key not in `next` has none now); only the changed ones wake. */
  replace(next: Map<number, V[]>, quiet: Iterable<number> = []) {
    const gone: [number, undefined][] = [];
    for (const key of this.#now.keys()) if (!next.has(key)) gone.push([key, undefined]);
    this.write([...next, ...gone], quiet);
  }
}

/** One thing per key (a note by its id), each in its own cell: whoever reads one key wakes only
 * when THAT key's thing is another object. Last smoothness round, store (a fold, a colour, a
 * rename wakes the one note's readers). */
export class KeyedCells<V> extends Keyed<V> {
  /** The things as they are, by key (plain). */
  #now = new Map<number, V>();
  /** A thing's key: its id, or (a page) its note's. */
  readonly #keyOf: (v: V) => number;
  constructor(keyOf: (v: V) => number = (v) => (v as { id: number }).id) {
    super();
    this.#keyOf = keyOf;
  }

  /** The thing of this key as it is now, without waking on it. */
  peek(key: number): V | undefined {
    return this.#now.get(key);
  }

  /** Every thing given anew, by its id (one not in `next` has none now); only the keys whose
   * thing is another object wake. */
  replace(next: readonly V[]) {
    let added = false;
    const seen = new Set<number>();
    for (const v of next) {
      const key = this.#keyOf(v);
      seen.add(key);
      if (this.#now.get(key) === v) continue;
      this.#now.set(key, v);
      const { cell, made } = this.cellOf(key);
      if (made) added = true;
      cell.v = v;
    }
    for (const key of [...this.#now.keys()])
      if (!seen.has(key)) {
        this.#now.delete(key);
        const c = this.cells.get(key);
        if (c) c.v = undefined;
      }
    this.tell(added, []);
  }
}

/** The same things in the same order. */
export function sameList<V>(a: readonly V[], b: readonly V[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
