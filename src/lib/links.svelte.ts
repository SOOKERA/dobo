// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Links to anything: in the writing (@), on a line ("Link to…"), and what links to a thing ("Linked
// from"). What a link shows is always the thing as it is now; its saved name is only for the day it
// is gone.
import { signOfBoard } from "./kindSigns.svelte";
import { untrack } from "svelte";
import { look } from "./look.svelte";
import { noteTitle } from "./names";
import { swatchOf } from "./palette";
import { mainBoardName, pathParts } from "./places";
import { inMemory } from "./sample";
import { store } from "./store.svelte";
import { openThing } from "./trail.svelte";
import { t } from "./i18n.svelte";
import type { LinkedFrom, Note, Ref } from "./types";
import type { ThingLook } from "./writing/setup";

// ---- What a link shows ----

const dotOf = (n: Note): string => {
  const s = swatchOf(n, store.custom);
  return look.dark ? s.dark.dot : s.light.dot;
};
/** A note's sign and colour: its kind's symbol, else its dot. */
const noteLook = (n: Note): ThingLook => ({ name: noteTitle(n), sign: store.kindOf(n)?.symbol || "note", colour: dotOf(n) });

/** What a link shows of the thing at an address, now: its name, its sign, its colour, and whether it
 * is put away. Null: gone (plain words). The writing asks it at each drawing (writingSetup.ts); read
 * in an effect, it wakes when what it said changes. */
export function thingLook(address: string): ThingLook | null {
  const thing = store.thingAt(address);
  if (!thing || thing.away === "gone") return null;
  const note = thing.note_id == null ? undefined : store.noteById(thing.note_id);
  const away: ThingLook["away"] = thing.away === "trash" ? "trash" : thing.away === "archive" || note?.archived ? "archive" : "";
  // (A board: there, or put away as one. A note whose board alone was put away is a note.)
  const place = thing.place_id != null && (away || store.boardSpaces.has(thing.place_id)) ? store.places.find((p) => p.id === thing.place_id) : undefined;
  if (!note && !place) return null;
  const symbol = place ? signOfBoard(place.id) : null;
  const is: ThingLook = place ? { name: place.name || (note ? noteTitle(note) : ""), sign: "board", ...(symbol ? { symbol } : {}) } : noteLook(note!);
  return away ? { ...is, away } : is;
}

/** What a link says beside its name when what it names is put away. */
export const awayWords = (away: ThingLook["away"]): string => (away === "trash" ? t("In the Trash") : away === "archive" ? t("In the Archive") : "");

// ---- Found by what is typed ----

/** One line of the @ list and of "Link to…". */
export interface Linkable {
  /** A thing may have no address yet: choosing it makes one (`store.addressOf`). */
  ref: Ref;
  look: ThingLook;
  /** Where it is, part by part, which tells two of one name apart. */
  path: string[];
  /** The same in as few words as tell it from the others listed: a board's folders, a note's board. */
  where: string;
}

/** Names as they are looked for: small letters, no accents, œ and æ spelled out, a space before each
 * word. Kept, so a key typed looks through thousands of names at once. */
const folded = new Map<string, string>();
const APART = /[\s'’‘`«»“”"(){}[\].,;:!?/\\&+–—-]+/u;
function wordsOf(s: string): string {
  let w = folded.get(s);
  if (w === undefined) {
    if (folded.size > 20_000) folded.clear();
    w = s
      .toLowerCase()
      .replace(/œ/g, "oe")
      .replace(/æ/g, "ae")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .split(APART)
      .filter(Boolean)
      .map((x) => ` ${x}`)
      .join("");
    folded.set(s, w);
  }
  return w;
}

const byName = new Intl.Collator();
/** Every name folded, in a calm moment once a page is open to write in: the first "@" is as quick as
 * the next. */
export function warmNames(): void {
  untrack(() => void findThings("a", 1));
}

/** How well a name (or it and its path) answers: 0 the very name, 1 its beginning, 2 the beginning
 * of one of its words, 3 each word typed begins one of its name or its path, 4 inside a word. -1: no. */
export function answers(query: string, name: string, path: readonly string[] = []): number {
  const q = wordsOf(query);
  if (!q) return query.trim() ? -1 : 1;
  const n = wordsOf(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.includes(q)) return 2;
  const typed = q.slice(1).split(" ");
  if (typed.length > 1 && typed.some((x) => n.includes(` ${x}`))) {
    const all = n + path.map(wordsOf).join("");
    if (typed.every((x) => all.includes(` ${x}`))) return 3;
  }
  return q.length > 3 && n.includes(q.slice(1)) ? 4 : -1;
}

const sameRef = (a: Ref, b: Ref): boolean => {
  const x = store.thingOf(a);
  return (!!x && x === store.thingOf(b)) || ("note" in a && "note" in b && a.note === b.note) || ("place" in a && "place" in b && a.place === b.place);
};

/** A sign a sentence goes on with or ends by, after a name typed. */
const SIGNED = /[.,;:!?…)\]»”"]\s*$/u;
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/gu, " ").trim();

/** What can be linked for what is typed, the best first; nothing typed, what was opened last. Never
 * the Inbox, a folder, a main board, nor what is in the Trash; what is in the Archive only once
 * asked for, after the rest. `not`: the page it is written on. A name followed by a sign ("@Dune.")
 * is a sentence going on: only a name that has that sign itself answers ("What next?"), but where
 * a name alone is looked for (`signs`). */
export function findThings(query: string, limit = 8, o: { not?: Ref | null; among?: (l: Linkable) => boolean; signs?: boolean } = {}): Linkable[] {
  const asked = !!query.trim();
  const signed = !o.signs && SIGNED.test(query) ? plain(query) : null;
  const several = /\S\s+\S/.test(query);
  // (What each looks like is worked out only for those shown: a key typed goes through them all.)
  const found: { ref: Ref; name: string; show: () => ThingLook; rank: number; opened: number; board: boolean }[] = [];
  const add = (ref: Ref, name: string, board: boolean, away: boolean, show: () => ThingLook) => {
    if (away && !asked) return;
    if (signed != null && !plain(name).includes(signed)) return;
    // (The path only where it counts: most names are no answer, and say so at once.)
    let rank = answers(query, name);
    if ((rank < 0 || rank > 3) && several) rank = answers(query, name, pathOfRef(ref));
    if (rank < 0) return;
    const thing = store.thingOf(ref);
    found.push({ ref, name, show, rank: away ? rank + 10 : rank, opened: (thing && store.markOf(thing.address)?.opened_at) || 0, board });
  };
  for (const p of store.places) if (store.boardSpaces.has(p.id)) add({ place: p.id }, p.name, true, false, () => ({ name: p.name, sign: "board" }));
  // (A board put away is in no tree: by its address.)
  for (const thing of store.things) {
    if (thing.away !== "archive" || thing.place_id == null) continue;
    const is = thingLook(thing.address);
    if (is) add({ address: thing.address }, is.name, true, true, () => is);
  }
  for (const n of store.notes) {
    if (store.inboxIds.has(n.id) || inMemory(n.id)) continue;
    const own = store.thingOfNote(n.id);
    if (own?.away != null && own.away !== "archive") continue;
    // (A note that is a board is found as that board.)
    if (own?.place_id != null && (own.away === "archive" || store.boardSpaces.has(own.place_id))) continue;
    add({ note: n.id }, noteTitle(n), false, n.archived, () => ({ ...noteLook(n), ...(n.archived ? { away: "archive" as const } : {}) }));
  }
  found.sort((a, b) => a.rank - b.rank || b.opened - a.opened || Number(b.board) - Number(a.board) || a.name.length - b.name.length || byName.compare(a.name, b.name));
  const out: Linkable[] = [];
  for (const { ref, show } of found) {
    if (out.length >= limit) break;
    if (o.not && sameRef(ref, o.not)) continue;
    const l: Linkable = { ref, look: show(), path: pathOfRef(ref), where: "" };
    if (!o.among || o.among(l)) out.push(l);
  }
  const near = (l: Linkable) => ("note" in l.ref ? (l.path.at(-1) ?? "") : l.path.join(" › "));
  const key = (l: Linkable) => `${l.look.name}\n${near(l)}`;
  const times = new Map<string, number>();
  for (const l of out) times.set(key(l), (times.get(key(l)) ?? 0) + 1);
  for (const l of out) l.where = times.get(key(l))! > 1 ? l.path.join(" › ") : near(l);
  return out;
}

/** Where a note is: its board with the folders above it, its main board, or the Inbox of its space. */
export function notePath(n: Note): string[] {
  const w = store.whereOf(n);
  if (w.at === "inbox") return [mainBoardName(n.space), t("Inbox")];
  return pathParts(store.places, w.at === "board" || w.at === "home" ? w.id : null, n.space);
}
function pathOfRef(ref: Ref): string[] {
  if ("note" in ref) {
    const n = store.noteById(ref.note);
    return n ? notePath(n) : [];
  }
  const id = "place" in ref ? ref.place : store.thingAt(ref.address)?.place_id;
  const p = store.places.find((x) => x.id === id);
  return p ? pathParts(store.places, p.parent_id, p.space) : [];
}
/** Where the thing at an address is, in words, or that it is put away (a link's tooltip). */
export function whereWords(address: string): string {
  const thing = store.thingAt(address);
  const is = thingLook(address);
  if (!thing || !is) return "";
  if (is.away) return awayWords(is.away);
  return pathOfRef(is.sign === "board" && thing.place_id != null ? { place: thing.place_id } : { note: thing.note_id! }).join(" › ");
}

// ---- A page made from a name that finds nothing ----

/** The name "Make a page" offers for what is typed, when nothing answers; null: words of a sentence,
 * nothing to offer. `sure`: one word only, so Enter takes it; further words, only once it is chosen
 * (a sentence going on after "@home" keeps its Enter). */
export function nameToMake(query: string): { name: string; sure: boolean } | null {
  const name = query.replace(/\s+/g, " ").trim();
  if (!/[\p{L}\p{N}]/u.test(name) || /[.,;:!?…]/u.test(name) || name.split(" ").length > 4) return null;
  // (That name would be taken for the Inbox's.)
  if (answers(name, "Inbox") === 0 || answers(name, t("Inbox")) === 0) return null;
  return { name, sure: !/\s/.test(query) };
}

/** Where a page made beside another goes: on its board (a board's page: that board), its main board,
 * or the Inbox it waits in. */
export function besides(beside: Ref) {
  const id = "note" in beside ? beside.note : (store.thingOf(beside)?.note_id ?? null);
  const note = id == null ? undefined : store.noteById(id);
  const board = "place" in beside ? beside.place : note ? store.boardFor(note) : null;
  if (board != null && store.boardSpaces.has(board)) return { at: "board" as const, board };
  return { at: note && store.whereOf(note).at === "inbox" ? ("inbox" as const) : ("main" as const), space: note?.space ?? store.space };
}
/** A new note of that name beside another, to be linked: its address. Null: not made, and said. */
export async function makeThing(name: string, beside: Ref): Promise<string | null> {
  const made = await store.newNoteAt(name, besides(beside)).catch(() => null);
  return made && store.addressOf({ note: made.id });
}
/** Where `makeThing` puts it, in a word or two. */
export function makesWhere(beside: Ref): string {
  const h = besides(beside);
  if (h.at === "board") return store.places.find((p) => p.id === h.board)?.name ?? "";
  return h.at === "inbox" ? t("Inbox") : mainBoardName(h.space);
}

// ---- Followed ----

/** A link followed: a click, or Enter once it is chosen. */
export function followThing(address: string): Promise<boolean> {
  return thingLook(address) ? openThing({ address }, "link") : Promise.resolve(false);
}

// ---- A line's link ----

/** "Link to…" asked: for a line, or for whatever asks (a link detail), the choice given back. */
export interface LinkAsk {
  /** Where on the window it opens. */
  at: { x: number; y: number };
  /** What it is for, its title. */
  label: string;
  /** Its choice: the address, null to take the link off. */
  pick: (address: string | null) => void;
  /** The one it has now. */
  now: string | null;
  /** Only these (a link detail: the things of its kind). */
  among?: (l: Linkable) => boolean;
  /** What was typed to open it (a letter on a link detail): the first of what is looked for. */
  typed?: string;
  /** Never this one (the page the detail is on). */
  not?: Ref;
  /** Makes one of that name when nothing answers: its address, to be picked; null when it isn't made, or is
   * linked already (a link detail's). */
  make?: (name: string) => Promise<string | null>;
  /** Where that one would go, in a word or two. */
  makeWhere?: string;
}
class Links {
  /** The picker open (components/page/LinkPicker.svelte, mounted by App). */
  picker = $state.raw<LinkAsk | null>(null);
}
export const links = new Links();

/** A line's link set (another replaces it) or taken off, as one Undo step ("Link added", "Link
 * removed"). In the Calendar, which shows no links, it is said. */
export async function linkLine(item: number, address: string | null): Promise<boolean> {
  const ok = await store.setLineLink(item, address, address ? "Link added" : "Link removed");
  const name = ok && address ? thingLook(address)?.name : undefined;
  if (name && store.calendar.open) store.showToast(() => t("Linked to “{name}”", { name }), { label: () => t("Undo"), run: () => void store.undo() });
  return ok;
}

/** A tick's words once it is a task: the link it ends with shows after them, so its name isn't said
 * twice ("Print Photographer" linked to Photographer: "Print"). Nothing else there: as they are. */
export function wordsBefore(text: string, thing: string | null): string {
  const name = thing == null ? undefined : thingLook(thing)?.name.trim();
  const words = text.trim();
  if (!name || !words.endsWith(name)) return text;
  const left = words.slice(0, -name.length);
  return /\s$/u.test(left) && /[\p{L}\p{N}]/u.test(left) ? left.trimEnd() : text;
}

/** "Link to…" for a line: the picker, at that point of the window. */
export function askLineLink(item: number, at: { x: number; y: number }): void {
  const note = store.items.find((i) => i.id === item)?.note_id;
  links.picker = {
    at: { x: at.x, y: at.y },
    label: t("Link to"),
    now: store.linkOfLine(item)?.dst ?? null,
    pick: (address) => void linkLine(item, address),
    ...(note == null ? {} : { make: (name: string) => makeThing(name, { note }), makeWhere: makesWhere({ note }) }),
  };
}

/** The lines a line's menu gains ("Link to…", "Remove its link"), for the menus that aren't
 * ItemMenu: an idea's (App.svelte). None until a first page exists. */
export interface LineMenuLine {
  label: string;
  run: (at: { x: number; y: number }) => void;
}
export function lineMenuLines(item: number): LineMenuLine[] {
  if (!store.begun || inMemory(item)) return [];
  const lines: LineMenuLine[] = [{ label: t("Link to…"), run: (at) => askLineLink(item, at) }];
  if (store.linkOfLine(item)) lines.push({ label: t("Remove its link"), run: () => void linkLine(item, null) });
  return lines;
}

// ---- What links to a thing ----

/** Everything that links to a thing, for the foot of its page (none in the Trash). */
export async function linkedFrom(of: Ref): Promise<LinkedFrom[]> {
  // (No address yet: nothing can name it.)
  const thing = store.thingOf(of);
  return thing ? store.backend.linkedFrom(thing.address) : [];
}
