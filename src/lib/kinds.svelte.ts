// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What things are ("This is a… Book"), the details that come with it, and a thing's own: read from the
// store, changed by the door of kinds and details (kinds.rs `write`), each change one Undo step through
// `store.vaultDo`. A refusal is said by the store; nothing here says it again. Nothing is ever lost by a
// change here: a kind or a detail taken out waits 30 days with what was typed under it, and another
// kind's details wait on the thing, unseen, until it is of that kind again.
//
// A thing's details aren't read with the notes: whoever shows them asks (`ThingDetails`), and is told
// of each change after (`store.onVaultNews`). A whole list of them: lists.svelte.ts.
import { followed, readsOf } from "./calcSay";
import { cellWords, missing, readCell, rereadCell } from "./cells";
import { desk } from "./desk.svelte";
import { i18n, t, type Key } from "./i18n.svelte";
import { several } from "./kindNames";
import { thingLook } from "./links.svelte";
import { noteTitle } from "./names";
import { page } from "./page.svelte";
import { placeKey } from "./placeNav";
import { freeName, sameName } from "./places";
import { placeUi } from "./placeUi.svelte";
import { store, type AwayBoard } from "./store.svelte";
import { symbolFor } from "./symbols";
import { openBoard } from "./trail.svelte";
import { tree } from "./tree.svelte";
import { vaultWords } from "./vaultWords";
import { FORMAT, type NodeJSON, type PageDoc } from "./writing/types";
import type { Cell, FieldOptions, FieldType, Home, KindHome, Note, Place, Ref, Space, ThingField, ThingKind, VaultAnswer, VaultChanged, VaultPatch } from "./types";

// ---- Read ----

const inOrder = <T extends { sort: number; id: string }>(all: T[]): T[] => all.sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : 1));

/** The kinds there are, in their order (those taken out of Dobo aside). Reactive, as all that is read
 * here. */
export const liveKinds = (): ThingKind[] => inOrder(store.kinds.filter((k) => k.gone_at == null));
/** A kind by its name, whatever its capitals: one there, else one taken out less than 30 days ago,
 * which comes back with its details when it is asked for again. */
export function kindNamed(name: string): ThingKind | undefined {
  const same = store.kinds.filter((k) => sameName(k.name, name.trim()));
  return same.find((k) => k.gone_at == null) ?? same.sort((a, b) => b.gone_at! - a.gone_at!)[0];
}
/** The kind a name typed means: the one called so, or the one whose board is ("Books" for Book); one there
 * before one taken out. */
export function kindMeant(name: string): ThingKind | undefined {
  const named = kindNamed(name);
  if (named?.gone_at === null) return named;
  const called = (k: ThingKind) => sameName(boardOfKind(k)?.name ?? "", name.trim()) || sameName(several(k.name, i18n.lang), name.trim());
  const some = store.kinds.filter(called);
  return some.find((k) => k.gone_at == null) ?? named ?? some.sort((a, b) => b.gone_at! - a.gone_at!)[0];
}
/** What a thing is (undefined: nothing said). A board: what its own note is. */
export function kindOfRef(of: Ref): ThingKind | undefined {
  const note = noteOfRef(of);
  return note == null ? undefined : store.kindOf({ id: note });
}
/** The note of what a Ref names; a board's own (null: none made yet, or nothing there). */
export const noteOfRef = (of: Ref): number | null => ("note" in of ? of.note : (store.thingOf(of)?.note_id ?? null));

/** The notes of a kind, wherever they live, those in the Trash aside; `archived`: those in the Archive
 * too. */
export function thingsOf(kind: string, archived = false): Note[] {
  const out: Note[] = [];
  for (const p of store.pages) {
    if (p.kind !== kind) continue;
    const n = store.noteById(p.note);
    if (n && !store.inTrash(n.id) && (archived || !n.archived)) out.push(n);
  }
  return out;
}

/** A kind's details, in their order (those taken out aside). */
export const fieldsOf = (kind: string): ThingField[] => inOrder(store.fields.filter((f) => f.kind === kind && f.gone_at == null));
export const fieldById = (id: string): ThingField | undefined => store.fields.find((f) => f.id === id);
/** A kind's details taken out less than 30 days ago that can be put back, what was typed under them with
 * them. The other side of a link comes back with its link: alone, only where it was taken out alone. */
export const goneFields = (kind: string): ThingField[] =>
  store.fields.filter((f) => f.kind === kind && f.gone_at != null && (f.type !== "back" || fieldById(f.options.of ?? "")?.gone_at === null));
/** A thing's details as its head and its card show them: those always there or filled, then those
 * behind "2 more". */
export function splitDetails(fields: readonly ThingField[], cells: Readonly<Record<string, Cell>>): { shown: ThingField[]; more: ThingField[] } {
  const quiet = (f: ThingField) => f.quiet && cells[f.id] === undefined;
  return { shown: fields.filter((f) => !quiet(f)), more: fields.filter(quiet) };
}
/** A detail's value in words, as everywhere ("Read", "1,920 €"). */
export const wordsOfCell = (f: ThingField, cell: Cell | null | undefined): string => cellWords(f, cell, thingLook, { now: store.now });

/** One thing's details, read as they are shown and kept as they are: `$effect(() => details.start())`
 * in whatever shows them. */
export class ThingDetails {
  /** All of them, worked out ones too, by detail. */
  cells = $state.raw<Readonly<Record<string, Cell>>>({});
  /** Read once. */
  ready = $state(false);
  readonly of: () => Ref;
  constructor(of: () => Ref) {
    this.of = of;
  }
  /** Reads them, and again after each change, until the function given back is called. Another thing
   * named, another language (a calculation's words): read again. */
  start(): () => void {
    void i18n.lang;
    const of = this.of();
    let gone = false;
    let asked = 0;
    const ask = async () => {
      const mine = ++asked;
      const row = await store.backend.detailsOf(of).catch(() => undefined);
      if (gone || mine !== asked || row === undefined) return;
      this.cells = row?.cells ?? {};
      this.ready = true;
    };
    const stop = store.onVaultNews((news) => {
      const note = noteOfRef(of);
      const at = store.thingOf(of)?.address;
      const row = news.rows.find((r) => r.note === note);
      // (Asked before this change, answered after it: the older answer is let go.)
      if (row) (asked++, (this.cells = row.cells), (this.ready = true));
      const mine = news.results.filter((r) => r.address === at);
      if (mine.length) (asked++, (this.cells = withResults(this.cells, mine)));
      // (Worked out again in whole, or a result for a thing whose own details are still on their way.)
      if (news.all || (mine.length && !this.ready)) void ask();
    });
    void ask();
    return () => {
      gone = true;
      stop();
    };
  }
}
/** A thing's cells with results worked out again in them (null: nothing any more). */
export function withResults(cells: Readonly<Record<string, Cell>>, results: readonly { field: string; cell: Cell | null }[]): Record<string, Cell> {
  const next = { ...cells };
  for (const r of results) {
    if (r.cell == null) delete next[r.field];
    else next[r.field] = r.cell;
  }
  return next;
}

// ---- Changed ----

/** An id for a kind or a detail made here (32 hex digits, as Rust asks). */
export const newHex = (bytes = 16): string => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
const write = (patches: VaultPatch[]) => () => store.backend.vaultWrite(patches);

/** Changes of kinds and details, all of them or none, as one step. False: refused, and said. */
export async function change(label: Key, patches: VaultPatch[]): Promise<boolean> {
  return !patches.length || !!(await store.vaultDo(label, write(patches)));
}
/** The same, made from what is there once its turn has come: a change asked a moment before, still on its way,
 * is never written over by one that didn't know of it. */
export const changeFrom = async (label: Key, patches: () => VaultPatch[]): Promise<boolean> => !!(await store.vaultDo(label, () => store.backend.vaultWrite(patches())));
/** What a detail can be changed to: what is left out stays. */
export interface FieldChange {
  name?: string;
  type?: FieldType;
  options?: FieldOptions;
  quiet?: boolean;
}
/** A detail changed, and in the same step what goes with it: what was typed under it that reads as its new
 * type is one from now on (the rest stays as typed), and the calculations made of it have its unit, but where
 * it was chosen by hand. `to`: from what it is once its turn has come. */
const setField = (id: string, to: (now: ThingField | undefined) => FieldChange): Promise<boolean> =>
  store
    .vaultDo("Details changed", async () => {
      const now = fieldById(id);
      const set = to(now);
      const next = now && { ...now, ...set };
      const goesWith = next && (set.type !== undefined || set.options !== undefined) ? [...(await rereadAs(now, next)), ...followUnits(next)] : [];
      return store.backend.vaultWrite([{ do: "field_set", id, ...set }, ...goesWith]);
    })
    .then((done) => !!done);
/** What is typed under a detail, read as it is about to be (nothing to change: no patch). */
async function rereadAs(was: ThingField, next: ThingField): Promise<VaultPatch[]> {
  const names = (f: ThingField) => (f.options.choices ?? []).map((c) => c.name);
  // (The same type: only where a word may be a choice, or have a unit, it hadn't.)
  const wider = names(next).some((n) => !names(was).includes(n)) || (next.type === "number" && (next.options.unit ?? "") !== (was.options.unit ?? ""));
  if (["link", "back", "calc", "text", "web"].includes(next.type) || (was.type === next.type && !wider)) return [];
  const cells = (await store.backend.listRows({ field: was.id })).flatMap(({ address, cells }): [string, number | string | null][] => {
    const v = rereadCell(was, next, cells[was.id], store.now);
    return v === undefined ? [] : [[address, v]];
  });
  return cells.length ? [{ do: "reread", field: was.id, cells }] : [];
}
const followUnits = (next: ThingField): VaultPatch[] => [...followed(next, store.fields)].map(([id, options]) => ({ do: "field_set", id, options }));
/** Some of a detail's options changed, from those it has by then. */
export const changeOptions = (id: string, to: (now: FieldOptions) => FieldOptions): Promise<boolean> =>
  setField(id, (f) => {
    const now = f?.options ?? {};
    return { options: { ...now, ...to(now) } };
  });

const NOTHING: VaultChanged = { notes: [], gone_notes: [], places: null, things: [], gone_things: [], pages: [], gone_pages: [], kinds: [], fields: [], rows: [], results: [], settings: {}, quiet: [], undo: null };

/** The board of a kind, while it is there. */
export const boardOfKind = (k: ThingKind | undefined): Place | undefined => (k?.place_id == null || !store.boardSpaces.has(k.place_id) ? undefined : store.places.find((p) => p.id === k.place_id));

/** Where a thing goes as it becomes a Recipe: to Recipes when it waited in the Inbox, or lived on the
 * board of what it was (Books). Anywhere else, it stays. */
function homeAs(of: Ref, was: ThingKind | undefined, board: number | null): Home | null {
  const id = noteOfRef(of);
  const note = id == null ? undefined : store.noteById(id);
  if (!note || note.archived || store.boardOfNote(note) || board == null || !store.boardSpaces.has(board)) return null;
  const at = store.whereOf(note);
  const leaves = at.at === "inbox" || (at.at === "board" && was?.place_id === at.id && at.id !== board);
  return leaves ? { at: "board", board } : null;
}

/** "This is a… Book" (null: "none", and it stays where it lives). One step: what it is, and its move
 * to that kind's board when it has one to make. The first of them, when the board is gone, has it made
 * again, as the very first did. Said when it isn't seen where one looks: moved, or out of sight. */
export async function giveKind(of: Ref, kind: string | null): Promise<boolean> {
  const to = kind == null ? undefined : store.kindById(kind);
  if (to && !boardOfKind(to) && !thingsOf(to.id).some((n) => n.id !== noteOfRef(of))) {
    const way = await boardAgain(to, spaceOf(of));
    return made([], to.id, isBoard(of, way) ? undefined : of, way);
  }
  const was = kindOfRef(of);
  const note = noteOfRef(of);
  const home = to ? homeAs(of, was, to.place_id) : null;
  const ok = await change("What it is", [{ do: "give", of, kind }, ...(home && note != null ? [{ do: "home" as const, notes: [note], home }] : [])]);
  if (ok) sayGiven(of, home);
  return ok;
}

/** "Make a new one": a kind of that name with its board ("Books", used when there is one already),
 * whose page has its list, and `of` the first of them. One step. A name taken out less than 30 days ago
 * brings that one back, with its details and its board; one that is there is simply given. The kind's id
 * (null: refused, and said). */
export async function makeKind(name: string, o: { symbol?: string; of?: Ref } = {}): Promise<string | null> {
  const had = kindNamed(name);
  const of = o.of;
  if (had?.gone_at === null) return !of || (await giveKind(of, had.id)) ? had.id : null;
  const { id, patches, way } = await newKind(name, spaceOf(of), o.symbol);
  return (await made(patches, id, isBoard(of, way) ? undefined : of, way)) ? id : null;
}
/** What makes the kind of that name, or brings it back, its board with it. (One that is there: nothing to do.) */
async function newKind(name: string, space: Space, symbol = ""): Promise<{ id: string; patches: VaultPatch[]; way: BoardWay }> {
  const had = kindNamed(name);
  if (had?.gone_at === null) return { id: had.id, patches: [], way: { how: "there" } };
  if (had) return { id: had.id, patches: [{ do: "kind_set", id: had.id, gone: false }], way: await boardAgain(had, space) };
  const id = newHex();
  const sort = 1 + Math.max(0, ...store.kinds.map((k) => k.sort));
  const [home, how] = await boardFor(id, several(name, i18n.lang), space);
  return { id, patches: [{ do: "kind_make", id, name: name.trim(), symbol, sort, home }], way: { how, board: "place" in home ? home.place : undefined } };
}
/** The board "Songs", told it is a Song: the list of them is kept on it, it is none of them itself. */
const isBoard = (of: Ref | undefined, way: BoardWay): boolean => {
  const note = of && noteOfRef(of);
  const its = of && "place" in of ? of.place : note == null ? undefined : store.boardOfNote({ id: note })?.id;
  return its != null && its === way.board;
};
const spaceOf = (of?: Ref): Space => {
  const note = of && noteOfRef(of);
  return (note != null && store.noteById(note)?.space) || (of && "place" in of && store.places.find((p) => p.id === of.place)?.space) || store.space;
};
/** How a kind comes by its board: made now, one called so already, its own from the Archive or the Trash
 * (a change of its own), or there all along. */
interface BoardWay {
  how: "made" | "used" | "back" | "there";
  /** The one there already. */
  board?: number;
  patch?: VaultPatch;
  back?: AwayBoard;
}
/** A board for a kind that has none to see any more: one called so by now, else its own, put back with
 * what left with it, else a new one. */
async function boardAgain(k: ThingKind, space: Space): Promise<BoardWay> {
  if (boardOfKind(k)) return { how: "there", board: boardOfKind(k)!.id };
  const own = store.awayBoards.find((b) => b.place.id === k.place_id);
  const name = own?.place.name ?? several(k.name, i18n.lang);
  const [home, how] = await boardFor(k.id, name, own?.place.space ?? space);
  return how === "made" && own ? { how: "back", back: own } : { how, board: "place" in home ? home.place : undefined, patch: { do: "kind_set", id: k.id, home } };
}

/** A kind made, or back, and given; then the thing on its board, whose number is known only once it is
 * made: one step all the same. `all`: those of it waiting in the Inbox go there too (or only these of them). */
async function made(patches: VaultPatch[], kind: string, of: Ref | undefined, way: BoardWay, all: boolean | readonly Ref[] = false, called?: Key): Promise<boolean> {
  // (Its words on a page open there go with it, not after.)
  await desk.flush();
  const { parts, said } = partsOf(patches, kind, of, way, all);
  const own = way.back;
  const label = called ? called : !of && !patches.length ? (!own ? "Board added" : own.how === "archive" ? "Board restored" : "Board put back") : "What it is";
  if (!(await store.vaultAll(label, parts))) return false;
  said();
  return true;
}
/** What `made` is made of, in order, and what is said once it is done. */
function partsOf(patches: VaultPatch[], kind: string, of: Ref | undefined, way: BoardWay, all: boolean | readonly Ref[] = false) {
  const was = of && kindOfRef(of);
  const parts: { change: () => Promise<VaultAnswer<VaultChanged>> }[] = [];
  const own = way.back;
  if (own) parts.push({ change: () => store.backend.putBackAway(own.place.id) });
  const first = [...patches, ...(way.patch ? [way.patch] : []), ...(of ? [{ do: "give" as const, of, kind }] : [])];
  if (first.length) parts.push({ change: write(first) });
  let home: Home | null = null;
  let went = own?.notes.length ?? 0;
  if (of || all)
    parts.push({
      change: () => {
        const board = store.kindById(kind)?.place_id ?? null;
        const note = of && noteOfRef(of);
        home = of ? homeAs(of, was, board) : board != null && store.boardSpaces.has(board) ? { at: "board", board } : null;
        const notes = !home ? [] : of ? [note!] : waitingOf(kind).filter((n) => all === true || (all as readonly Ref[]).some((x) => noteOfRef(x) === n));
        if (!of) went += notes.length;
        return home && notes.length ? store.backend.setHome(notes, home) : Promise.resolve({ ok: true, ...NOTHING });
      },
    });
  const said = () => {
    const board = boardOfKind(store.kindById(kind));
    if (board && way.how !== "there") sayBoard(board, way.how, went);
    else if (of) sayGiven(of, home);
  };
  return { parts, said };
}
/** "Add" in a list of them: a new one of that name, on their board; their board gone, in the Inbox of the space
 * most of them live in, with those that wait there for it; none left, as the first one, its board made again
 * with it. One step. Null: refused, and said. */
export async function newOfKind(name: string, kind: string): Promise<Note | null> {
  const k = store.kindById(kind);
  const board = boardOfKind(k);
  if (!k || board) return store.newThingAt(name, board ? { at: "board", board: board.id } : { at: "main", space: store.space }, kind);
  const space = spaceOfKind(kind);
  if (thingsOf(kind).length) return store.newThingAt(name, { at: "inbox", space }, kind);
  const way = await boardAgain(k, space);
  let said = () => {};
  const n = await store.newWith(name, { at: "inbox", space }, (n) => {
    const all = partsOf([], kind, { note: n.id }, way);
    said = all.said;
    return all.parts;
  });
  if (n) said();
  return n;
}
/** Those of a kind that wait in the Inbox. */
const waitingOf = (kind: string): number[] => thingsOf(kind).flatMap((n) => (!store.boardOfNote(n) && store.whereOf(n).at === "inbox" ? [n.id] : []));

/** "Put “Books” back", or "Make the board “Books”", for a kind whose board went: as the first Book did, and
 * those that wait in the Inbox go on it. One step. */
export async function wantBoard(kind: string): Promise<boolean> {
  const k = store.kindById(kind);
  if (!k || k.gone_at != null || boardOfKind(k)) return false;
  return made([], kind, undefined, await boardAgain(k, spaceOfKind(kind)), true);
}
/** Where a new board of a kind is made: where most of them live. */
function spaceOfKind(kind: string): Space {
  const all = thingsOf(kind);
  const work = all.filter((n) => n.space === "work").length;
  return !all.length ? store.space : work * 2 >= all.length ? "work" : "personal";
}
/** What a kind without its board offers: the name it comes back under, or is made with (null: it has it). */
export function boardWanted(kind: string): { name: string; back: boolean } | null {
  const k = store.kindById(kind);
  if (!k || k.gone_at != null || boardOfKind(k)) return null;
  const own = store.awayBoards.find((b) => b.place.id === k.place_id);
  return { name: own?.place.name ?? several(k.name, i18n.lang), back: !!own };
}

// ---- Said ----

const undo = { label: () => t("Undo"), run: () => void store.undo() };
/** Its board came: where it is, with its row lit in the boards' list when that shows. */
function sayBoard({ id, name }: Place, how: BoardWay["how"], n: number) {
  const words = () => {
    if (how === "used") return t("Your board “{name}” keeps the list of them now", { name });
    if (how === "back") return n ? t("Board “{name}” is back, with its {n} notes", { name, n }) : t("Board “{name}” is back", { name });
    return t("“{name}” is in the boards’ tree", { name });
  };
  tree.reveal(id);
  placeUi.lit(placeKey(id));
  store.showToast(words, undo, 6500, { label: () => t("Open"), run: () => void openBoard(id) });
}
/** A thing told what it is: said when it went to another board, or when nothing on screen shows it. */
function sayGiven(of: Ref, home: Home | null) {
  if (home?.at === "board") {
    const board = store.places.find((p) => p.id === home.board)?.name ?? "";
    return store.showToast(() => t("Moved to {board}", { board }), undo);
  }
  const n = store.noteById(noteOfRef(of) ?? -1);
  if (!n || inSight(n)) return;
  const name = store.boardOfNote(n)?.name ?? noteTitle(n);
  const kind = store.kindOf(n)?.name;
  store.showToast(() => (kind ? t("“{name}” is now: {kind}", { name, kind }) : t("“{name}” is nothing in particular now", { name })), undo);
}
/** Its card, its page or its row in the Inbox is on screen. */
function inSight(n: Note): boolean {
  if (page.open) return page.noteId === n.id || (page.place != null && page.place === store.boardOfNote(n)?.id);
  if (store.calendar.open) return false;
  if (page.aside === n.id) return true;
  if (page.beside && store.openPlace && store.noteOfBoard(store.openPlace.id)?.id === n.id) return true;
  return store.boardNotes.some((x) => x.id === n.id);
}

/** The board of a new kind: one called so already, its list put at the end of its page, else a new
 * one whose page is its list. */
async function boardFor(kind: string, name: string, space: Space): Promise<[KindHome, "made" | "used"]> {
  // (Its words on a page open there are read with it.)
  await desk.flush();
  const there = boardCalled(kind, name, space);
  return there == null ? [{ make: { space, name }, page: { base_rev: 0, doc: listPage(kind) } }, "made"] : [await listOn(kind, there), "used"];
}
/** A page that is the list of a kind; after what `doc` holds already. */
function listPage(kind: string, doc?: PageDoc): string {
  const list: NodeJSON = { type: "list", attrs: { id: `b${newHex(8)}`, of: { kind } } };
  return JSON.stringify({ format: FORMAT, type: "doc", ...doc, content: [...(doc?.content ?? []), list] });
}
/** The board called so in that space. (The board of another kind is that one's.) */
function boardCalled(kind: string, name: string, space: Space): number | null {
  const there = store.places.find((p) => p.kind === "board" && p.space === space && store.boardSpaces.has(p.id) && sameName(p.name, name));
  return !there || store.kinds.some((k) => k.gone_at == null && k.id !== kind && k.place_id === there.id) ? null : there.id;
}
/** A board there already, a kind's from now on: its list at the end of its page, unless it is there. */
async function listOn(kind: string, place: number): Promise<KindHome> {
  const now = await store.readPlacePage(place).catch(() => undefined);
  if (now === undefined) return { place, page: null };
  if (!now?.rev) return { place, page: { base_rev: 0, doc: listPage(kind) } };
  try {
    const doc = JSON.parse(now.doc) as PageDoc;
    // (A newer Dobo's page is left as it is: its board is used, without the list.)
    if (doc.format > FORMAT || !Array.isArray(doc.content) || now.doc.includes(`"${kind}"`)) return { place, page: null };
    return { place, page: { base_rev: now.rev, doc: listPage(kind, doc) } };
  } catch {
    return { place, page: null };
  }
}

/** A kind's name or symbol changed. */
export const changeKind = (id: string, set: { name?: string; symbol?: string }): Promise<boolean> => change("Details changed", [{ do: "kind_set", id, ...set }]);
/** A kind taken out of Dobo: what was one stays, its writing and its details with it, for 30 days. */
export async function takeOutKind(id: string): Promise<boolean> {
  const name = store.kindById(id)?.name ?? "";
  if (!(await change("Taken out of Dobo", [{ do: "kind_set", id, gone: true }]))) return false;
  store.showToast(() => t("“{name}” is removed. For 30 days, typing it again in “This is a…” brings it back", { name }), undo, 8000);
  return true;
}

/** After the last of a kind's details. */
const lastSort = (of: string) => 1 + Math.max(0, ...store.fields.filter((x) => x.kind === of).map((x) => x.sort));
/** A detail added to a kind, the last of them; a link to a kind gives that kind its other side, called
 * `back` (else the name of those that link: "Projects" on a Client). `make`: a link goes to a kind of that
 * name, made with it, or back. One step. Its id (null: refused, and said). */
export async function addField(kind: string, f: { name: string; type: Exclude<FieldType, "back">; options?: FieldOptions; quiet?: boolean; back?: string; make?: string }): Promise<string | null> {
  const id = newHex();
  const options: FieldOptions = { ...f.options };
  const field = (): VaultPatch => ({ do: "field_make", id, kind, name: f.name.trim(), type: f.type, options, sort: lastSort(kind), quiet: !!f.quiet });
  if (f.type === "link" && f.make?.trim()) {
    const to = await newKind(f.make, spaceOfKind(kind), symbolFor(f.make));
    const back = otherSide({ id, kind, name: f.name }, to.id, f.back);
    Object.assign(options, { to: to.id, back: back.id });
    return (await made([...to.patches, field(), back.patch], to.id, undefined, to.way, false, "Detail added")) ? id : null;
  }
  const patches: VaultPatch[] = [];
  if (f.type === "link" && options.to != null) {
    const back = otherSide({ id, kind, name: f.name }, options.to, f.back);
    options.back = back.id;
    patches.push(back.patch);
  }
  return (await change("Detail added", [field(), ...patches])) ? id : null;
}
/** The other side of a link, on the kind it goes to. */
function otherSide(link: { id: string; kind: string; name: string }, to: string, called = ""): { id: string; patch: VaultPatch } {
  const id = newHex();
  const taken = fieldsOf(to).map((x) => x.name);
  // (A kind that links to itself: its two sides can't have one name.)
  if (to === link.kind) taken.push(link.name.trim());
  const name = called.trim() || freeName(taken, several(store.kindById(link.kind)?.name ?? link.name, i18n.lang));
  return { id, patch: { do: "field_make", id, kind: to, name, type: "back", options: { of: link.id }, sort: lastSort(to) + (to === link.kind ? 1 : 0), quiet: false } };
}
/** A link to anything told what it goes to: a kind there is, or one of that name made with it (or back). What it
 * names already, and is nothing in particular yet, is one of them from then on, on their board when it waited in
 * the Inbox; what is something else stays so, linked as it was. One step. */
export async function linkTo(id: string, kind: { to: string } | { make: string }): Promise<boolean> {
  const f = fieldById(id);
  if (f?.type !== "link" || f.options.to != null) return false;
  const to = "to" in kind ? { id: kind.to, patches: [], way: { how: "there" } as BoardWay } : await newKind(kind.make, spaceOfKind(f.kind), symbolFor(kind.make));
  const back = otherSide(f, to.id);
  const rows = await store.backend.listRows({ kind: f.kind });
  const linked = new Set(rows.flatMap((r) => (Array.isArray(r.cells[id]) ? (r.cells[id] as string[]) : [])));
  const told = [...linked].flatMap((address): Ref[] => {
    const at = store.thingAt(address);
    const place = at?.place_id == null ? undefined : store.places.find((p) => p.id === at.place_id);
    const there = at && at.away !== "trash" && at.away !== "gone" && (at.note_id != null || place?.kind === "board") && !kindOfRef({ address });
    // (Its board is where they are listed, never one of them.)
    return there && !(place && isBoard({ place: place.id }, to.way)) ? [{ address }] : [];
  });
  const set: VaultPatch = { do: "field_set", id, options: { ...f.options, to: to.id, back: back.id } };
  const ok = await made([...to.patches, back.patch, set, ...told.map((of): VaultPatch => ({ do: "give", of, kind: to.id }))], to.id, undefined, to.way, told, "Details changed");
  if (ok && to.way.how === "there" && told.length) store.showToast(() => t("{n} linked here are now: {kind}", { n: told.length, kind: store.kindById(to.id)?.name ?? "" }), undo);
  return ok;
}
/** A detail's name, type or options changed, or put behind "more": what was typed under it stays. */
export const changeField = (id: string, set: FieldChange): Promise<boolean> => setField(id, () => set);
/** The calculations that would be empty without a detail: those that read it, whatever their kind, then those
 * that read them. */
export function readersOf(id: string): ThingField[] {
  // (A link's other side goes with it, and is calculated through as the link itself.)
  const same = (x: string) => {
    const f = fieldById(x);
    return f?.type === "back" && f.options.of ? [x, f.options.of] : [x];
  };
  const calcs = store.fields.filter((f) => f.type === "calc" && f.gone_at == null && f.options.calc && store.kindById(f.kind)?.gone_at === null);
  const out: ThingField[] = [];
  for (let next = same(id); next.length; ) {
    const some = calcs.filter((f) => f.id !== id && !out.includes(f) && readsOf(f.options.calc!).some((x) => next.includes(x)));
    out.push(...some);
    next = some.map((f) => f.id);
  }
  return out;
}
/** The detail taken out that a calculation reads, itself or through another ("Price", which read "Rate"). */
missing.nameOf = (f) => {
  const seen = new Set<string>();
  const find = (of: Pick<ThingField, "options">): string | null => {
    const reads = of.options.calc ? readsOf(of.options.calc) : [];
    const gone = reads.map(fieldById).find((x) => x?.gone_at != null);
    if (gone) return gone.name;
    for (const id of reads) {
      const x = seen.has(id) ? undefined : fieldById(id);
      seen.add(id);
      const name = x?.type === "calc" ? find(x) : null;
      if (name != null) return name;
    }
    return null;
  };
  return find(f);
};
/** A detail taken out of its kind, for 30 days what was typed under it with it; its other side goes
 * with a link. */
export async function takeOutField(id: string): Promise<boolean> {
  const name = fieldById(id)?.name ?? "";
  if (!(await change("Detail taken out", [{ do: "field_set", id, gone: true }]))) return false;
  store.showToast(() => t("“{name}” is taken out. For 30 days, “Change…” can put it back", { name }), undo, 8000);
  return true;
}
/** One taken out, back with what was typed under it; what is made of it has its unit by now. */
export const putBackField = (id: string): Promise<boolean> =>
  changeFrom("Detail back", () => {
    const f = fieldById(id);
    return [{ do: "field_set", id, gone: false }, ...(f ? followUnits({ ...f, gone_at: null }) : [])];
  });
/** A detail put at place `to` among its kind's. */
export async function moveField(id: string, to: number): Promise<boolean> {
  const f = fieldById(id);
  if (!f) return false;
  const all = fieldsOf(f.kind);
  const rest = all.filter((x) => x.id !== id);
  const at = Math.max(0, Math.min(to, rest.length));
  if (all[at]?.id === id) return true;
  const [a, b] = [rest[at - 1]?.sort, rest[at]?.sort];
  const sort = a === undefined ? b - 1 : b === undefined ? a + 1 : (a + b) / 2;
  // (No room left between the two: they are all numbered again.)
  if (a !== undefined && b !== undefined && !(sort > a && sort < b)) return change("Details changed", [...rest.slice(0, at), f, ...rest.slice(at)].map((x, i) => ({ do: "field_set", id: x.id, sort: i + 1 })));
  return change("Details changed", [{ do: "field_set", id, sort }]);
}

/** A detail's whole value: a number, a date, words, a choice's id, 1 for a tick, the addresses a link
 * names; null empties it. */
export const setCell = (of: Ref, field: string, cell: Exclude<Cell, { err: unknown }> | null): Promise<boolean> => change("Detail changed", [{ do: "cell", of, field, cell }]);
/** What was typed in a detail's field, kept. Null: kept (or as it was); else why it can't be, in words,
 * to be said by the field. (A refusal of the door's is said by the store.) */
export async function typeCell(of: Ref, f: ThingField, typed: string): Promise<string | null> {
  const r = readCell(f, typed, store.now);
  if (!r.ok) return vaultWords(r);
  await setCell(of, f.id, r.cell);
  return null;
}
