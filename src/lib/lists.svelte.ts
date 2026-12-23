// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A list's lines: every thing of a kind, wherever it lives, or the notes of a board. What each is (its
// name, colour, board, tasks) is the store's already, so it follows every change by itself; only the
// details are asked for, all of them at once (`listRows`), then kept as they change (`onVaultNews`): a cell
// typed, a tick that changes a total three links away, an Undo. A line that didn't change is the same
// object, so nothing of it is drawn again.
//
// Used in an effect by whoever shows a list (ListBlock.svelte): `$effect(() => data.start())`. Which of the
// lines are drawn is not its affair: inView.svelte.ts.
import { untrack } from "svelte";
import { cellKey, compareKeys } from "./cells";
import { i18n } from "./i18n.svelte";
import { fieldById, fieldsOf, thingsOf, withResults } from "./kinds.svelte";
import { notePath, thingLook } from "./links.svelte";
import { keeps } from "./listFilter";
import { noteTitle } from "./names";
import { store, type VaultHeard } from "./store.svelte";
import { STANDINGS, taskFacts, type TaskFacts } from "./taskFacts";
import { LIST_COLUMNS, type ListColumn, type ListSettings } from "./writing/types";
import type { Cell, ListOf, Note, ThingField } from "./types";

type Cells = Readonly<Record<string, Cell>>;
const NO_CELLS: Cells = Object.freeze({});

/** One line of a list. The same object as long as nothing of it changed. */
export interface ListLine {
  /** Its note's. */
  readonly id: number;
  readonly note: Note;
  /** None yet: a note of a board nothing links to and that is nothing in particular. */
  readonly address: string | null;
  /** Its details by field, worked out ones too. */
  readonly cells: Cells;
}

/** A column that isn't a detail. */
const OWN: readonly string[] = LIST_COLUMNS;

/** The same things, in the same order. */
const sameItems = <T>(a: readonly T[], b: readonly T[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export class ListData {
  readonly of: () => ListOf;
  /** Its details are here: until then, a list shows its quiet place. */
  ready = $state(false);
  /** They couldn't be read (said by whoever shows the list; asked again at the next change). */
  failed = $state(false);
  #cells = $state.raw<ReadonlyMap<string, Cells>>(new Map());

  constructor(of: () => ListOf) {
    this.of = of;
  }

  /** The board whose notes it shows (null: a kind's list, or the board is gone). */
  board = $derived.by(() => {
    const of = this.of();
    const id = "board" in of ? store.thingAt(of.board)?.place_id : null;
    return id == null || !store.boardSpaces.has(id) ? null : (store.places.find((p) => p.id === id) ?? null);
  });
  /** The kind it gathers (undefined: a board's list, or a kind gone for good; `gone_at`: taken out). */
  kind = $derived.by(() => {
    const of = this.of();
    return "kind" in of ? store.kindById(of.kind) : undefined;
  });
  /** What it gathers isn't there any more: nothing to show but that. */
  gone = $derived.by(() => ("kind" in this.of() ? this.kind?.gone_at !== null : this.board == null));

  // (The same notes, or the same lines, as before: the very same list, so that what follows from it isn't
  // worked out again. A page saved, any page, the list's own too, gave a new one each time: a sort, a filter
  // or a view of 1,000 lines was laid out and drawn twice, the second time 150 to 220 ms at a slow CPU. P3.)
  #notesWere: Note[] = [];
  #notes = $derived.by((): Note[] => {
    const of = this.of();
    let out: Note[];
    if (this.gone) out = [];
    else if ("kind" in of) out = thingsOf(of.kind, true).sort((a, b) => a.created_at - b.created_at || a.id - b.id);
    else {
      const board = this.board!.id;
      const own = store.noteOfBoard(board)?.id;
      // (In the board's own order, then those put away.)
      const away = store.archived.filter((n) => n.board_id === board);
      out = [...store.notesOn(board), ...away].filter((n) => n.id !== own);
    }
    return sameItems(out, this.#notesWere) ? this.#notesWere : (this.#notesWere = out);
  });

  #were = new Map<number, ListLine>();
  /** Every line, archived ones too, in the order they came (a kind's) or stand on the board. */
  lines = $derived.by((): readonly ListLine[] => {
    const cells = this.#cells;
    const now = new Map<number, ListLine>();
    for (const note of this.#notes) {
      const address = store.thingOfNote(note.id)?.address ?? null;
      const mine = (address != null && cells.get(address)) || NO_CELLS;
      const was = this.#were.get(note.id);
      now.set(note.id, was && was.note === note && was.address === address && was.cells === mine ? was : { id: note.id, note, address, cells: mine });
    }
    this.#were = now;
    const out = [...now.values()];
    return sameItems(out, this.#linesWere) ? this.#linesWere : (this.#linesWere = out);
  });
  #linesWere: readonly ListLine[] = [];

  /** Those a list shows with these settings, in their order: the filters, the Archive, the sort. Each of
   * the sorts holds where the one before it can't tell; what has nothing there is last, either way. */
  shown(list: Pick<ListSettings, "sort" | "where" | "archived">): ListLine[] {
    const kept = this.lines.filter((l) => (list.archived || !l.note.archived) && (!list.where.length || keeps(l, list.where, this)));
    if (!list.sort.length) return kept;
    // (Read once for each line, not at each of the thousands of comparisons.)
    const keys = new Map(kept.map((l) => [l, list.sort.map((s) => this.key(l, s.by))] as const));
    return kept.sort((a, b) => {
      const [x, y] = [keys.get(a)!, keys.get(b)!];
      for (const [i, s] of list.sort.entries()) {
        const [p, q] = [x[i], y[i]];
        if (p == null && q == null) continue;
        if (p == null || q == null) return p == null ? 1 : -1;
        const c = compareKeys(p, q);
        if (c) return s.down ? -c : c;
      }
      return 0;
    });
  }

  /** The detail a column shows (undefined: one of the list's own, or a detail gone). */
  field(col: ListColumn): ThingField | undefined {
    const f = OWN.includes(col) ? undefined : fieldById(col);
    return f && f.gone_at == null ? f : undefined;
  }
  /** Its columns: those the list says, the gone ones aside; none said, its name and the kind's details
   * that aren't quiet (a board's: how each note stands). */
  columns(list: Pick<ListSettings, "columns">): { col: ListColumn; w?: number; field?: ThingField }[] {
    const of = this.of();
    const all = list.columns ?? ["name", ...("kind" in of ? fieldsOf(of.kind).flatMap((f) => (f.quiet ? [] : [f.id])) : ["progress", "next", "status"])].map((col) => ({ col }));
    return all.flatMap((c) => (OWN.includes(c.col) ? [c] : this.field(c.col) ? [{ ...c, field: this.field(c.col) }] : []));
  }
  /** How its note stands (progress, next time, status). */
  facts(line: ListLine): TaskFacts {
    return taskFacts(store.itemsByNote.get(line.id) ?? [], store.now.getTime());
  }
  /** What a column says of a line, to order it by, compare it, add it up (null: nothing): a number, a
   * date as "2026-12-21", words; a choice, its place among the choices; "progress", the share done;
   * "next", its time in ms; "status", its place in `STANDINGS`. */
  key(line: ListLine, col: ListColumn): number | string | null {
    if (col === "name") return noteTitle(line.note);
    if (col === "where") return notePath(line.note).join(" › ");
    if (OWN.includes(col)) {
      const f = this.facts(line);
      if (!f.standing) return null;
      return col === "progress" ? f.done / f.all : col === "next" ? f.next : STANDINGS.indexOf(f.standing);
    }
    const f = this.field(col);
    return f ? cellKey(f, line.cells[f.id], thingLook) : null;
  }

  // ---- Asked for, and kept ----

  #started = 0;
  #asking = false;
  #again = false;
  /** Something came while the whole list was on its way: which of the two is the newer can't be told, so
   * it is asked for once more. */
  #came = false;

  /** Asks for the details and follows every change, until the function given back is called. Another
   * list named, another language (a calculation's words): asked again. */
  start(): () => void {
    const key = JSON.stringify(this.of());
    void i18n.lang;
    return untrack(() => {
      const mine = ++this.#started;
      if (key !== this.#key) (this.#cells = new Map()), (this.ready = false);
      this.#key = key;
      this.failed = false;
      const stop = store.onVaultNews((news) => this.#hear(news));
      void this.#ask();
      // (A thing that came since, whose details no change told: a note made one by an older Undo, say.)
      const off = $effect.root(() => {
        $effect(() => {
          const missing = this.ready && this.lines.some((l) => l.address != null && !this.#cells.has(l.address));
          if (missing) untrack(() => void this.#ask());
        });
      });
      return () => {
        stop();
        off();
        if (mine === this.#started) this.#started++;
      };
    });
  }
  #key = "";

  async #ask(): Promise<void> {
    if (this.#asking) return void (this.#again = true);
    this.#asking = true;
    try {
      do {
        this.#again = this.#came = false;
        const [mine, of] = [this.#started, untrack(() => this.of())];
        const rows = await store.backend.listRows(of).catch(() => null);
        // (Stopped, or started again on another list meanwhile.)
        if (mine !== this.#started) {
          if (this.#again) continue;
          return;
        }
        this.failed = !rows;
        if (!rows) return;
        if (this.#came && !this.#again) this.#again = true;
        const was = this.#cells;
        const next = new Map<string, Cells>();
        for (const r of rows) next.set(r.address, sameCells(was.get(r.address), r.cells));
        // (A line whose row isn't among them has nothing: never asked for over and over.)
        for (const l of untrack(() => this.lines)) if (l.address != null && !next.has(l.address)) next.set(l.address, NO_CELLS);
        this.#cells = next;
        this.ready = true;
      } while (this.#again);
    } finally {
      this.#asking = false;
    }
  }

  #hear(news: VaultHeard): void {
    // (Nothing read yet, or it failed: the whole of it.)
    if (news.all || !this.ready) return void this.#ask();
    if (this.#asking) this.#came = true;
    const next = new Map(this.#cells);
    for (const r of news.rows) next.set(r.address, sameCells(next.get(r.address), r.cells));
    const worked = new Map<string, { field: string; cell: Cell | null }[]>();
    for (const r of news.results) worked.set(r.address, [...(worked.get(r.address) ?? []), r]);
    // (Only those it has: another kind's results are nothing to it.)
    for (const [address, results] of worked) {
      const had = next.get(address);
      if (had) next.set(address, sameCells(had, withResults(had, results)));
    }
    this.#cells = next;
  }
}

/** The cells it had when they say the same: the line stays the same object, drawn as it is. */
function sameCells(was: Cells | undefined, now: Cells): Cells {
  if (!was) return now;
  const keys = Object.keys(now);
  if (keys.length !== Object.keys(was).length) return now;
  return keys.every((k) => was[k] === now[k] || (typeof now[k] === "object" && JSON.stringify(was[k]) === JSON.stringify(now[k]))) ? was : now;
}
