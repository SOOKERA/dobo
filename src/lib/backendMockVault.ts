// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's vault (backendMock.ts calls it once): notes waiting in the Inbox, a board's own
// note, boards made, put away and moved, links, kinds, details and lists, with the rules of
// src-tauri/src/vault.rs, links.rs and kinds.rs; calculations are backendMockCalc.ts's. What isn't
// in the preview's notes (kinds, details, links of lines, pins) has its own localStorage key.
//
// A change is written edit by edit (`Rec`), each with what was there and what it wrote; that list
// is its step. Undo writes each edit the other way round, only where what it wrote is still there,
// in groups taken whole or not at all, each group hanging on its cluster's head (vault/step.rs).
// What it answers is a step of the same shape: Redo is the Undo of the Undo.
//
// ?vault=sample: the workshop's world, once, in place of the preview's own notes (the preview's
// board keeps it); ?vault=heavy: 1,000 books and a board of 300 notes, never kept
// (backendMockVaultSample.ts).
import { blankItem, type Backend } from "./backend";
import { CalcNo, Fields, Work, checked, goesOn, dayOf, held, madeFirst, print, read, shaped, spoken, type CalcRow, type CalcWorld, type Results } from "./backendMockCalc";
import { pagesOf, type Kept, type PagesDoor } from "./backendMockPages";
import { heavyVault, samplePictures, sampleVault } from "./backendMockVaultSample";
import { i18n, t as say } from "./i18n.svelte";
import { NAME_MAX, freeName, nameTaken, problemText, renameProblem, sameName, shownName, sortAtEnd, titled, withoutPlace } from "./places";
import type {
  Cell,
  DeletedPlace,
  Everything,
  FieldOptions,
  FieldType,
  Home,
  KindHome,
  LineLink,
  LinkedFrom,
  ListRow,
  Note,
  Place,
  PlaceKind,
  Ref,
  ResultRow,
  Space,
  Thing,
  ThingField,
  ThingKind,
  ThingMark,
  TrashClock,
  VaultAnswer,
  VaultChanged,
  VaultPatch,
  VaultStep,
  VaultWhy,
} from "./types";
import { ADDRESS, type NodeJSON } from "./writing/types";

const KEY = "ztodo-mock-vault-v1";
const DAY = 86_400_000;
/** The kind of a board put away (vault.rs `AWAY`). */
const AWAY = "board-away" as PlaceKind;

export interface VaultKit {
  data: () => Everything;
  save: () => void;
  nextId: (table: "notes" | "items" | "places") => number;
  /** A new lasting address (things.rs). */
  address: () => string;
  params: URLSearchParams;
  emit: (name: string, p: unknown) => void;
}

/** The vault's part of the backend. (A board renamed or deleted and a note given a board go through it too.) */
export type VaultBackend = Pick<
  Backend,
  | "addressFor"
  | "linkedFrom"
  | "lineLinkSet"
  | "setHome"
  | "placeItem"
  | "pageReadPlace"
  | "pageSavePlace"
  | "makeBoard"
  | "unmakeBoard"
  | "putAwayPlace"
  | "putBackAway"
  | "dropAway"
  | "placeSpace"
  | "vaultWrite"
  | "vaultUndo"
  | "detailsOf"
  | "listRows"
  | "calcTry"
  | "markOpened"
  | "setPin"
  | "exportPage"
  | "exportAll"
  | "renamePlace"
  | "deletePlace"
  | "putBackPlace"
  | "setNoteBoard"
>;

/** What the vault keeps beside the preview's notes. */
export interface VaultState {
  kinds: ThingKind[];
  fields: ThingField[];
  /** Typed details: address, then detail. */
  details: Record<string, Record<string, number | string>>;
  /** Links of details: detail, then the thing that links, the addresses it names. */
  links: Record<string, Record<string, string[]>>;
  /** Links of lines, by the line's id. */
  lines: Record<string, { dst: string; name: string }>;
  marks: Record<string, { pin: number | null; opened_at: number | null }>;
  sample?: boolean;
}

// ---- A page as made (kinds/door.rs `same_page`) ----

const NO_PAGE = '{"format":1,"type":"doc","content":[{"type":"paragraph"}]}';
/** What is made on a page, or on a block of it: the way a list is looked at (its order, its columns, its
 * filters) isn't something made, nor an empty line, nor a block's id. */
function madeOn(n: NodeJSON): unknown {
  const empty = (v: unknown) => v == null || v === "" || v === false || (typeof v === "object" && !Object.keys(v).length);
  const attrs = Object.entries(n.attrs ?? {}).filter(([k, v]) => (n.type === "list" ? k === "of" || k === "name" : k !== "id") && !empty(v));
  return [n.type, n.text ?? null, n.marks ?? null, attrs.sort(([a], [b]) => (a < b ? -1 : 1)), (n.content ?? []).filter((b) => !(b.type === "paragraph" && empty(b.content))).map(madeOn)];
}
const samePage = (now: string, made: string): boolean => now === made || same(madeOn(JSON.parse(now)), madeOn(JSON.parse(made)));

// ---- Edits (vault/step.rs) ----

type Id = string | number | [string, string];
interface Edit {
  e: string;
  id: Id;
  was: unknown;
  now: unknown;
  /** A kind, a detail or a kind's board made by its call: it stays when something else is of that kind by the
   * time the call is taken back (door.rs `in_use`). */
  made?: true;
}
interface Cluster {
  /** Where this can't be taken back, none of the cluster is. */
  head: Edit[];
  rest: Edit[][];
}
interface Aspect {
  get(id: Id): unknown;
  set(id: Id, v: unknown): void;
  /** Whether what was written is still there (as it is, unless said otherwise). */
  holds?(id: Id, now: unknown, was: unknown): boolean;
}
interface Spot {
  space: Space;
  board: number | null;
  waiting: boolean;
}
interface Mark {
  away: string | null;
  at: number | null;
  with: string | null;
}
/** How a note or a board was before it was put away (`things.away_with`; things.rs `Was`). */
interface Was {
  archived: boolean;
  archived_at: number | null;
  /** The mark it had before: the Archive's (deleted from there), a newer Dobo's. */
  away?: string;
  away_at?: number | null;
  /** The address of the board it left with. */
  with?: string;
  /** That board's, for a note put in the Trash by itself out of an archived board. */
  left?: string;
  /** A board's side, apart from its note: that note's address. */
  note?: string;
}

/** The same whatever the order of its keys. */
const tidy = (v: unknown): unknown => (Array.isArray(v) ? v.map(tidy) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([a, b]) => [a, tidy(b)])) : v);
/** (What a calculation gives is told apart: `settleGives`.) */
const sameOptions = (a: unknown, b: unknown): boolean => same(tidy({ ...(a as object | null), gives: null }), tidy({ ...(b as object | null), gives: null }));
const isErr = (c: Cell | null) => c !== null && typeof c === "object" && !Array.isArray(c);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const HEX = ADDRESS;
const no = (why: string, names: string[] = []) => new CalcNo(why as VaultWhy, names);
const chars = (s: string) => [...s];
/** A mark this version makes. */
const ours = (away: string | null | undefined) => away === "trash" || away === "archive" || away === "gone";
/** In the Trash again by an Undo: two days left at least (things.rs `not_tonight`). */
const notTonight = (at: number, now: number) => Math.max(at, now - 28 * DAY);

export function vaultMock(kit: VaultKit) {
  const pages: PagesDoor = pagesOf.get(kit.data())!;
  const empty = (): VaultState => ({ kinds: [], fields: [], details: {}, links: {}, lines: {}, marks: {} });
  let s = empty();
  if (kit.params.get("vault") !== "heavy")
    try {
      s = { ...s, ...(JSON.parse(localStorage.getItem(KEY) || "{}") ?? {}) };
    } catch {
      /* preview only */
    }
  let saving = false;
  /** Everything kept (the notes, the pages, the vault's own). */
  const store = () => {
    kit.save();
    pages.store();
    if (pages.brief || saving) return;
    saving = true;
    queueMicrotask(() => {
      saving = false;
      try {
        localStorage.setItem(KEY, JSON.stringify(s));
      } catch {
        /* preview only */
      }
    });
  };
  const ok = <T>(v: T): Promise<T> => Promise.resolve(structuredClone(v));

  // ---- What is there ----
  const notes = () => kit.data().notes;
  const things = (): Thing[] => (kit.data().things ??= []);
  const places = (): Place[] => (kit.data().places ??= []);
  const noteAt = (id: number | null | undefined) => notes().find((n) => n.id === id);
  const placeAt = (id: number | null | undefined) => places().find((p) => p.id === id);
  const at = (address: string) => things().find((t) => t.address === address);
  const ofNote = (id: number) => things().find((t) => t.note_id === id);
  const ofPlace = (id: number) => things().find((t) => t.place_id === id);
  const boardOf = (note: number) => placeAt(ofNote(note)?.place_id);
  const isInbox = (n: Note) => notes().filter((x) => x.title === "Inbox" && x.space === n.space && !x.archived).sort((a, b) => a.id - b.id)[0]?.id === n.id;
  const wasOf = (t: Thing | undefined): Was | null => {
    try {
      return t?.away_with ? (JSON.parse(t.away_with) as Was) : null;
    } catch {
      return null;
    }
  };
  const markOf = (t: Thing): Mark => ({ away: t.away, at: t.away_at, with: t.away_with });
  /** The same mark: in the Trash, whatever its time there (an Undo may have moved it on). */
  const sameMark = (a: Mark, b: Mark) => a.away === b.away && a.with === b.with && (same(a.at, b.at) || a.away === "trash");
  /** A mark's JSON, as things.rs writes it. */
  const written = (w: Partial<Was>): string => JSON.stringify({ archived: false, archived_at: null, ...w } satisfies Was);
  /** The mark a thing has once it is live: none, or a newer Dobo's from before. */
  const liveMark = (w: Was | null): Mark => (w?.away != null && !ours(w.away) ? { away: w.away, at: w.away_at ?? null, with: null } : { away: null, at: null, with: null });
  /** The archive time a note put away was given (an earlier build's mark: its `away_at`). */
  const keptAt = (t: Thing): number | null => {
    const w = wasOf(t);
    return w && "archived_at" in w ? (w.archived_at ?? null) : t.away_at;
  };
  /** A note is inside the board it left with (things.rs `inside`). */
  const insideIt = (t: Thing): boolean => {
    const n = noteAt(t.note_id);
    const b = at(wasOf(t)?.with ?? "");
    if (!n?.archived || t.away == null || b?.place_id == null) return false;
    return (n.archived_at ?? null) === keptAt(t) && b.place_id === n.board_id && placeAt(b.place_id)?.kind === AWAY && b.away === t.away && b.away_at === t.away_at;
  };
  /** What this run remembers for the Undos that are no step of the vault's (vault/run.rs): the mark of
   * a note taken by itself out of a board put away, each time it was (the last one first), and the
   * names of links taken off lines. */
  const takenOut = new Map<string, Mark[]>();
  const tookOut = (address: string, m: Mark) => void takenOut.set(address, [m, ...(takenOut.get(address) ?? [])]);
  const linksOff = new Map<string, string>();
  /** A note about to be put away again as it was when it was taken out (`inside_again`). */
  function insideAgain(t: Thing, away: string, when: number): { mark: Mark; filed: number | null } | null {
    for (const had of takenOut.get(t.address) ?? []) {
      const back = insideAs(t, away, when, had);
      if (back) return back;
    }
    return null;
  }
  /** `insideAgain`, by one of the marks the note had (`inside_as`). */
  function insideAs(t: Thing, away: string, when: number, had: Mark): { mark: Mark; filed: number | null } | null {
    if (had.away !== away) return null;
    const was = JSON.parse(had.with ?? "{}") as Was;
    if ((away === "trash" ? had.at : was.archived_at) !== when) return null;
    const n = noteAt(t.note_id);
    // (Put in the Trash out of an archived board, that board put back since: the mark that names it.)
    if (was.with == null && was.left != null)
      return n?.archived && (n.archived_at ?? null) === was.archived_at && n.board_id != null && at(was.left)?.place_id === n.board_id ? { mark: had, filed: was.archived_at } : null;
    const b = at(was.with ?? "");
    if (!b || b.away !== away || b.place_id == null || n?.board_id !== b.place_id || placeAt(b.place_id)?.kind !== AWAY) return null;
    if (b.away_at !== had.at && wasOf(b)?.archived_at !== was.archived_at) return null;
    return { mark: { ...had, at: b.away_at }, filed: was.archived_at };
  }
  const putMark = (t: Thing, m: Mark) => Object.assign(t, { away: m.away, away_at: m.at, away_with: m.with });
  /** A thing goes for good: lines linked to it say its name as it was last (links.rs `last_seen`),
   * or, with none any more, the one they had. */
  const lastSeen = (t: Thing) => {
    if (!nameOf(t).trim()) return;
    t.last_name = nameOf(t);
    for (const l of Object.values(s.lines)) if (l.dst === t.address) l.name = t.last_name;
  };
  /** The Trash's time (things.rs `clock_now`, as backendMock.ts `trashNow`). */
  const clock = (): number => {
    const now = Date.now();
    const c = kit.data().settings.trash_clock as TrashClock | undefined;
    const next = c && typeof c.at === "number" && typeof c.seen === "number" ? { at: c.at + Math.min(Math.max(now - c.seen, 0), DAY), seen: now } : { at: now, seen: now };
    kit.data().settings.trash_clock = next;
    return next.at;
  };

  // ---- A board and its note share a name ----
  const isMain = (space: Space, name: string) => nameTaken([], space, null, name);
  const cutName = (title: string) => chars(title.trim()).slice(0, 200).join("").trim() || "…";
  const agree = (title: string, name: string) => {
    const cut = cutName(title);
    return name === cut || titled(name) === title || (name === `${cut} (2)` && (isMain("work", cut) || isMain("personal", cut)));
  };
  const nameOf = (t: Thing): string => noteAt(t.note_id)?.title ?? placeAt(t.place_id)?.name ?? t.last_name;
  // (What a link shows: a board that is there, or put away, by its own name; said.rs `named`.)
  pages.names = (address) => {
    const t = at(address);
    if (!t || t.away === "gone") return null;
    const p = placeAt(t.place_id);
    if (p?.name.trim() && (p.kind === "board" || t.away != null)) return p.name.trim();
    const name = noteAt(t.note_id)?.title ?? p?.name ?? "";
    return name.trim() && name.trim() !== "Inbox" ? name.trim() : null;
  };

  // ---- Addresses, a board's own note ----
  const row = (over: Partial<Thing>): Thing => ({ address: kit.address(), note_id: null, place_id: null, waiting: false, away: null, away_at: null, away_with: null, last_name: "", last_space: "work", ...over });
  const add = (t: Thing): Thing => {
    things().push(t);
    return t;
  };
  function addressOf(of: Ref): Thing {
    if ("address" in of) {
      const t = at(of.address);
      if (!t) throw no("gone");
      return t;
    }
    if ("note" in of) {
      const n = noteAt(of.note);
      if (!n) throw no("gone");
      if (isInbox(n)) throw no("inbox");
      return ofNote(n.id) ?? add(row({ note_id: n.id, last_name: n.title, last_space: n.space }));
    }
    const p = placeAt(of.place);
    if (!p) throw no("gone");
    const t = ofPlace(p.id);
    if (!t && p.kind !== "board") throw no(p.kind === "folder" ? "folder" : "newer");
    return t ?? add(row({ place_id: p.id, last_name: p.name, last_space: p.space }));
  }
  function newNote(title: string, space: Space, board: number | null): Note {
    const sort = notes().reduce((m, n) => Math.max(m, n.sort), 0) + 1;
    const n: Note = { id: kit.nextId("notes"), title, space, palette: "soft", color: "Butter", sort, archived: false, created_at: Date.now(), wide: false, folded: false, paper: "plain", ground: "", board_id: board };
    notes().push(n);
    return n;
  }
  /** A board's own note, made at home when it has none (vault.rs `own_note`). Null: no such board. */
  function ownNote(place: number): { note: Note; thing: Thing; made: boolean } | null {
    const p = placeAt(place);
    if (p?.kind !== "board") return null;
    const thing = addressOf({ place });
    const had = noteAt(thing.note_id);
    if (had) return { note: had, thing, made: false };
    const note = newNote(titled(p.name), p.space, place);
    Object.assign(thing, { note_id: note.id, last_name: note.title, last_space: note.space });
    // (Called "Inbox", it is "Inbox (2)" from now on: told with what gave it its note.)
    if (p.name !== note.title) touched.places.add(place);
    p.name = note.title;
    return { note, thing, made: true };
  }

  // ---- Edits ----
  const spotOf = (note: number): Spot | null => {
    const n = noteAt(note);
    return n ? { space: n.space, board: n.board_id ?? null, waiting: !!ofNote(note)?.waiting } : null;
  };
  /** A change being taken back, or done again: a mark put in the Trash then has days left there. */
  let goingBack = false;
  const again = (m: Mark, was: string | null): Mark => {
    if (!goingBack || m.away !== "trash" || m.at == null || was === "trash") return m;
    // (A note inside a board that is there already has that board's time.)
    const b = at((JSON.parse(m.with ?? "{}") as Was).with ?? "");
    return { ...m, at: b?.away === "trash" ? b.away_at : notTonight(m.at, clock()) };
  };
  const folderThere = (space: Space, parent: number | null) => (places().some((p) => p.id === parent && p.kind === "folder" && p.space === space) ? parent : null);
  /** What the change being written touched. */
  let touched = { notes: new Set<number>(), things: new Set<string>(), places: new Set<number>(), kinds: new Set<string>(), fields: new Set<string>(), rows: new Set<string>(), krev: new Set<string>(), docs: new Set<string>(), settings: new Set<string>(), quiet: [] as number[] };
  const column = <T extends object>(find: (id: string) => T | undefined, set: (id: string) => Set<string>): Aspect => ({
    get: (id) => (find((id as string[])[0]) as Record<string, unknown> | undefined)?.[(id as string[])[1]] ?? null,
    set(id, v) {
      const [row, col] = id as [string, string];
      const r = find(row) as Record<string, unknown> | undefined;
      if (r) r[col] = v;
      set(row).add(row);
    },
  });
  const choicesOf = (o: unknown) => new Map(((o as ThingField["options"] | null)?.choices ?? []).map((c) => [c.id, c.name]));
  /** The details Search reads the words of. */
  const SPOKEN = ["text", "web", "choice"];
  const kindColumn = column((id) => s.kinds.find((k) => k.id === id), () => touched.kinds);
  const fieldColumn = column((id) => s.fields.find((f) => f.id === id), () => touched.fields);
  const aspects: Record<string, Aspect> = {
    spot: {
      get: (id) => spotOf(id as number),
      set(id, v) {
        const n = noteAt(id as number);
        const to = v as Spot;
        if (!n) return;
        if (to.waiting) addressOf({ note: n.id }).waiting = true;
        else if (ofNote(n.id)) ofNote(n.id)!.waiting = false;
        Object.assign(n, { space: to.space, board_id: to.board });
        touched.notes.add(n.id);
      },
    },
    kept: {
      get: (id) => {
        const n = noteAt(id as number);
        return n ? { archived: n.archived, at: n.archived_at ?? null } : null;
      },
      set(id, v) {
        const n = noteAt(id as number);
        const to = v as { archived: boolean; at: number | null };
        if (!n) return;
        if (to.archived && !n.archived) touched.quiet.push(...kit.data().items.filter((i) => i.note_id === n.id).map((i) => i.id));
        Object.assign(n, { archived: to.archived, archived_at: to.at });
        touched.notes.add(n.id);
      },
    },
    title: {
      get: (id) => noteAt(id as number)?.title ?? null,
      set(id, v) {
        noteAt(id as number)!.title = v as string;
        touched.notes.add(id as number);
      },
    },
    /** A note made or taken off, whole. (With lines since, it stays.) */
    note: {
      get: (id) => noteAt(id as number) ?? null,
      set(id, v) {
        kit.data().notes = notes().filter((n) => n.id !== id);
        if (v) notes().push(structuredClone(v as Note));
        touched.notes.add(id as number);
      },
      holds: (id, now) => (now ? noteAt(id as number)?.title === (now as Note).title && !noteAt(id as number)?.archived && !kit.data().items.some((i) => i.note_id === id) : !noteAt(id as number)),
    },
    mark: {
      get: (id) => (at(id as string) ? markOf(at(id as string)!) : null),
      set(id, v) {
        const t = at(id as string);
        if (t) putMark(t, again(v as Mark, t.away));
        touched.things.add(id as string);
      },
      // (A note that left with a board, made one itself since: its row is that board's now.)
      holds(id, now, was) {
        const t = at(id as string);
        const with_ = (m: unknown) => (JSON.parse((m as Mark | null)?.with ?? "{}") as Was).with;
        return !!t && sameMark(markOf(t), now as Mark) && !(t.place_id != null && (with_(now) ?? with_(was)) != null);
      },
    },
    /** The board a thing is. (A note put away since, or gone, is no board's again.) */
    join: {
      get: (id) => at(id as string)?.place_id ?? null,
      set(id, v) {
        const t = at(id as string)!;
        for (const p of [t.place_id, v as number | null]) if (p != null) touched.places.add(p);
        t.place_id = v as number | null;
        touched.things.add(t.address);
      },
      holds(id, now) {
        const t = at(id as string);
        return !!t && same(t.place_id, now) && t.away == null && (t.note_id == null || noteAt(t.note_id)?.archived === false);
      },
    },
    /** A row of `things`, whole. */
    side: {
      get: (id) => at(id as string) ?? null,
      set(id, v) {
        kit.data().things = things().filter((t) => t.address !== id);
        const t = v as Thing | null;
        if (t) things().push(structuredClone({ ...t, away_at: again(markOf(t), null).at }));
        touched.things.add(id as string);
      },
      holds(id, now) {
        const t = at(id as string);
        const n = now as Thing | null;
        return t && n ? same([t.note_id, t.place_id], [n.note_id, n.place_id]) && sameMark(markOf(t), markOf(n)) : !t && !n;
      },
    },
    name: {
      get: (id) => placeAt(id as number)?.name ?? null,
      set(id, v) {
        placeAt(id as number)!.name = v as string;
        touched.places.add(id as number);
      },
    },
    kind: {
      get: (id) => placeAt(id as number)?.kind ?? null,
      set(id, v) {
        placeAt(id as number)!.kind = v as PlaceKind;
        touched.places.add(id as number);
      },
    },
    /** A board's space, folder and order. (Another order since: no reason to leave it there.) */
    at: {
      get: (id) => {
        const p = placeAt(id as number);
        return p ? [p.space, p.parent_id ?? null, p.sort] : null;
      },
      set(id, v) {
        const [space, parent, sort] = v as [Space, number | null, number];
        Object.assign(placeAt(id as number)!, { space, parent_id: folderThere(space, parent), sort });
        touched.places.add(id as number);
      },
      holds: (id, now) => same((aspects.at.get(id) as unknown[] | null)?.slice(0, 2), (now as unknown[]).slice(0, 2)),
    },
    /** A board made or taken off, whole. (Renamed or moved since, it is still the one made.) */
    place: {
      get: (id) => placeAt(id as number) ?? null,
      set(id, v) {
        kit.data().places = places().filter((p) => p.id !== id);
        const p = v as Place | null;
        if (p) places().push({ ...p, parent_id: folderThere(p.space, p.parent_id ?? null) });
        touched.places.add(id as number);
      },
      holds: (id, now) => same(placeAt(id as number)?.kind, (now as Place | null)?.kind),
    },
    /** One key of a setting that is an object. */
    key: {
      get: (id) => (kit.data().settings[(id as string[])[0]] as Record<string, unknown> | undefined)?.[(id as string[])[1]] ?? null,
      set(id, v) {
        const [setting, key] = id as [string, string];
        const all = { ...(kit.data().settings[setting] as Record<string, unknown> | undefined) };
        if (v == null) delete all[key];
        else all[key] = v;
        kit.data().settings[setting] = all;
        touched.settings.add(setting);
      },
    },
    /** A page's writing. (Put back, it is a new revision: an open page never goes back to one.) Its list looked
     * at another way since, it is still the one written. */
    doc: {
      holds: (id, now) => samePage((aspects.doc.get(id) as string | null) ?? NO_PAGE, (now as string | null) ?? NO_PAGE),
      get: (id) => pages.at(id as string)?.doc || null,
      set(id, v) {
        const a = id as string;
        if (v) pages.write(a, JSON.parse(v as string) as object);
        else {
          const k = pages.ensure(a);
          pages.put(a, { ...k, rev: k.rev + 1, doc: "", summary: "", holds: 0, links: [], cover: null });
        }
        touched.docs.add(a);
      },
    },
    /** "This is a…". */
    is: {
      get: (id) => pages.at(id as string)?.kind ?? null,
      set(id, v) {
        pages.ensure(id as string).kind = v as string | null;
        touched.krev.add(id as string);
      },
    },
    cell: {
      get: (id) => s.details[(id as string[])[0]]?.[(id as string[])[1]] ?? null,
      set(id, v) {
        const [a, f] = id as [string, string];
        const all = (s.details[a] ??= {});
        if (v == null) delete all[f];
        else all[f] = v as number | string;
        touched.krev.add(a);
      },
    },
    link: {
      get: (id) => s.links[(id as string[])[0]]?.[(id as string[])[1]] ?? null,
      set(id, v) {
        const [f, a] = id as [string, string];
        const all = (s.links[f] ??= {});
        // (The other side's details change too.)
        for (const dst of [...(all[a] ?? []), ...((v as string[] | null) ?? [])]) touched.rows.add(dst);
        if (v == null) delete all[a];
        else all[a] = v as string[];
        touched.krev.add(a);
      },
    },
    kindCol: {
      ...kindColumn,
      set(id, v) {
        kindColumn.set(id, v);
        const [k, col] = id as [string, string];
        // (Taken out, or put back: Search reads what its things hold otherwise, as for a detail.)
        if (col === "gone_at") for (const f of s.fields) if (f.kind === k && f.gone_at == null && SPOKEN.includes(f.type)) for (const [a, d] of Object.entries(s.details)) if (d[f.id] !== undefined) touched.krev.add(a);
      },
    },
    fieldCol: {
      ...fieldColumn,
      holds: (id, now) => ((id as string[])[1] === "options" ? sameOptions : same)(fieldColumn.get(id), now),
      set(id, v) {
        const [f, col] = id as [string, string];
        // (A choice renamed: the pages that hold it read otherwise, so Search looks again.)
        if (col === "options") {
          const was = choicesOf(fieldColumn.get(id));
          const now = choicesOf(v);
          const renamed = [...was].filter(([c, name]) => now.get(c) !== name).map(([c]) => c);
          if (renamed.length) for (const [a, d] of Object.entries(s.details)) if (String(d[f] ?? "").split(" ").some((c) => renamed.includes(c))) touched.krev.add(a);
        }
        // (Its type changed, or it was taken out or back: Search reads what things hold there otherwise.)
        const speaks = () => SPOKEN.includes(fieldAt(f)?.type ?? "");
        const spoke = speaks();
        // (Its type changed: all that hold it, and both ends of a link, read otherwise. door.rs `reread`.)
        if (col === "type" && fieldAt(f)?.type !== v) {
          for (const [a, d] of Object.entries(s.details)) if (d[f] !== undefined) touched.rows.add(a);
          for (const [a, to] of Object.entries(s.links[f] ?? {})) for (const x of [a, ...to]) touched.rows.add(x);
        }
        fieldColumn.set(id, v);
        if ((col === "type" || col === "gone_at") && (spoke || speaks())) for (const [a, d] of Object.entries(s.details)) if (d[f] !== undefined) touched.krev.add(a);
      },
    },
  };
  const holds = (e: Edit) => (aspects[e.e].holds ? aspects[e.e].holds!(e.id, e.now, e.was) : same(aspects[e.e].get(e.id), e.now));
  const ed = (e: string, id: Id, now: unknown): Edit => ({ e, id, was: structuredClone(aspects[e].get(id) ?? null), now: structuredClone(now) });

  /** A change being written. */
  class Rec {
    clusters: Cluster[] = [];
    /** What isn't an edit (a note or a row made on the way), taken off when all is refused. */
    made: (() => void)[] = [];
    /** The pages there before it: one made on the way (`pages.ensure`, a kind given) goes when all is
     * refused, as Rust's savepoint takes it back (vault.rs `SAVEPOINT vault`). */
    private pagesHad = new Set(pages.all().map(([a]) => a));
    /** The things there before it: a board given an address on the way loses it the same way. */
    private thingsHad = new Set(things().map((t) => t.address));
    constructor() {
      touched = { notes: new Set(), things: new Set(), places: new Set(), kinds: new Set(), fields: new Set(), rows: new Set(), krev: new Set(), docs: new Set(), settings: new Set(), quiet: [] };
    }
    /** Edits that mean something only together, at the head of a new cluster. */
    head(...edits: Edit[]): this {
      this.clusters.push({ head: this.written(edits), rest: [] });
      return this;
    }
    /** The same, hanging on the last head. */
    rest(...edits: Edit[]): this {
      const group = this.written(edits);
      if (!this.clusters.length) this.clusters.push({ head: [], rest: [] });
      if (group.length) this.clusters[this.clusters.length - 1].rest.push(group);
      return this;
    }
    /** What follows doesn't hang on the last head. */
    apart(): void {
      this.clusters.push({ head: [], rest: [] });
    }
    private written(edits: Edit[]): Edit[] {
      return edits
        .filter((e) => !same(e.was, e.now))
        .map((e) => {
          aspects[e.e].set(e.id, structuredClone(e.now));
          // (As written: a folder gone since, a row taken off as it was just then.)
          return e.now != null && ["at", "place", "doc", "mark", "side"].includes(e.e) ? { ...e, now: structuredClone(aspects[e.e].get(e.id)) } : e;
        });
    }
    /** A change taken back, or done again: each cluster whose head still holds, its groups that
     * still do, the last first. */
    takeBack(step: Cluster[]): this {
      goingBack = true;
      try {
        return this.back(step);
      } finally {
        goingBack = false;
      }
    }
    private back(step: Cluster[]): this {
      const all = step.flatMap((c) => [...c.head, ...c.rest.flat()]);
      const news = new Set(all.flatMap((e) => (e.made && e.e === "kindCol" ? [(e.id as string[])[0]] : [])));
      const stays = (e: Edit): boolean => {
        if (!e.made) return false;
        // (Its board: while nothing is on it, nor names it. door.rs `take_board_off`.)
        if (e.e === "place") return e.was == null && (s.kinds.some((k) => k.place_id === e.id && k.gone_at == null) || boardUsed(e.id as number));
        const id = (e.id as string[])[0];
        const kind = e.e === "kindCol" ? id : (fieldAt(id)?.kind ?? "");
        return e.now === null && news.has(kind) && pages.all().some(([, p]) => p.kind === kind);
      };
      const turned = (edits: Edit[]) => [...edits].reverse().map((e) => ({ ...e, was: aspects[e.e].get(e.id) ?? null, now: e.was }));
      for (const c of [...step].reverse()) {
        if (!c.head.every(holds) || c.head.some(stays)) continue;
        const made: Cluster = { head: [], rest: [] };
        // (A board about to go: where the notes put on it since go, read while it is there.)
        const going = c.head.filter((e) => e.e === "place" && e.was == null).map((e) => [e.id as number, beside(e.id as number)] as const);
        for (const g of [...c.rest].reverse()) if (g.every(holds) && !g.some(stays)) made.rest.push(this.written(structuredClone(turned(g))));
        for (const [p, to] of going) {
          // (A kind never names a board that isn't there.)
          for (const k of s.kinds.filter((k) => k.place_id === p)) made.rest.push(this.written([ed("kindCol", [k.id, "place_id"], null)]));
          const on = to && placeAt(p) ? notesOf(placeAt(p)!) : [];
          for (const n of on) if (!c.head.some((e) => e.e === "note" && e.id === n)) made.rest.push(this.written([ed("spot", n, to)]));
        }
        made.head = this.written(structuredClone(turned(c.head)));
        // (A board taken off takes its page along, revision and all: done again, it begins again.)
        for (const e of c.head) if (e.e === "doc" && !at(e.id as string)) pages.put(e.id as string, null);
        made.rest = made.rest.filter((g) => g.length);
        if (made.head.length || made.rest.length) this.clusters.push(made);
      }
      return this;
    }
    /** Nothing of it stays (a refusal midway). */
    rollback(): void {
      for (const c of [...this.clusters].reverse()) {
        for (const g of [...c.rest].reverse()) for (const e of [...g].reverse()) aspects[e.e].set(e.id, e.was);
        for (const e of [...c.head].reverse()) aspects[e.e].set(e.id, e.was);
      }
      for (const f of [...this.made].reverse()) f();
      for (const [a] of pages.all()) if (!this.pagesHad.has(a)) pages.put(a, null);
      if (things().some((t) => !this.thingsHad.has(t.address))) kit.data().things = things().filter((t) => this.thingsHad.has(t.address));
    }
    /** What the edits can't promise (vault/step.rs `settle`): a board's note in its board's space,
     * never a note on a board that isn't there; the two under one name, the note's. */
    private settle(): void {
      for (const p of touched.places) {
        const n = ofPlace(p)?.note_id;
        if (n != null) touched.notes.add(n);
      }
      const last = (): Cluster => this.clusters[this.clusters.length - 1];
      // (A board and its own note are put away, and live, together, also a note the board was given
      // since the change taken back: its first words are no step of the history.)
      for (const id of touched.places) {
        const kind = placeAt(id)?.kind;
        const t = ofPlace(id);
        const n = noteAt(t?.note_id);
        if (!t || !n || (kind !== "board" && kind !== AWAY) || n.archived === (kind === AWAY)) continue;
        last().rest.push(this.written([ed("kept", n.id, kind === AWAY ? { archived: true, at: keptAt(t) } : { archived: false, at: null })]));
      }
      // (A board taken to the other space, or back: what was put on it since goes along.)
      for (const id of [...touched.places]) {
        const p = placeAt(id);
        if (!p || p.kind === "folder") continue;
        for (const n of notesOn(id)) {
          const spot = spotOf(n)!;
          if (spot.space === p.space || touched.notes.has(n) || isInbox(noteAt(n)!)) continue;
          const other = boardOf(n);
          last().rest.push(this.written([ed("spot", n, other && other.id !== id ? { ...spot, board: other.id } : { ...spot, space: p.space })]));
        }
      }
      for (const id of touched.notes) {
        const spot = spotOf(id);
        if (!spot) continue;
        const own = boardOf(id);
        let right = spot;
        if (own && own.space !== spot.space) right = { space: own.space, board: own.id, waiting: false };
        else if (own && spot.waiting) right = { ...spot, board: spot.board ?? own.id, waiting: false };
        else if (spot.board != null && placeAt(spot.board)?.space !== spot.space) right = { ...spot, board: own?.id ?? null };
        if (same(right, spot)) continue;
        // (Moved by this change already: that move ends here. Else one more, taken back with the rest.)
        if (this.clusters.some((c) => [...c.head, ...c.rest.flat()].some((e) => e.e === "spot" && e.id === id))) aspects.spot.set(id, right);
        else last().rest.push(this.written([ed("spot", id, right)]));
      }
      for (const id of touched.places) {
        const p = placeAt(id);
        if (!p) continue;
        const title = noteAt(ofPlace(id)?.note_id)?.title;
        const main = p.parent_id == null && isMain(p.space, p.name);
        if (title == null ? !main : agree(title, p.name) && !main) continue;
        last().rest.push(this.written([ed("name", id, shownName(title ?? p.name, p.space, p.parent_id ?? null))]));
      }
      // (The step says what is there now: a place made right is the one its way back starts from. Only
      // a note's last move: one that went along with a board, then on its own, goes back by both.)
      const said = new Set<Id>();
      for (const c of [...this.clusters].reverse())
        for (const e of [...c.head, ...c.rest.flat()].reverse())
          if (e.e === "spot" && !said.has(e.id)) {
            said.add(e.id);
            e.now = spotOf(e.id as number);
          }
      for (const id of touched.notes) {
        const e = loosen(id);
        if (!e) continue;
        // (A mark of its own in this step says what it is now, as a move does.)
        const marks = this.clusters.flatMap((c) => [...c.head, ...c.rest.flat()]).filter((m) => m.e === "mark" && m.id === e.id);
        if (marks.length) marks[marks.length - 1].now = e.now;
        else last().rest.push([e]);
      }
      for (const t of things()) {
        const n = noteAt(t.note_id);
        const p = placeAt(t.place_id);
        if (n) Object.assign(t, { last_name: n.title, last_space: n.space });
        else if (p) Object.assign(t, { last_name: p.name, last_space: p.space });
      }
    }
    /** Everything it changed, as it is now, and the step that takes it back. */
    done(by: VaultStep["by"]): VaultChanged {
      this.clusters = this.clusters.filter((c) => c.head.length || c.rest.length);
      if (this.clusters.length) this.settle();
      // (All of it made right to what was there: nothing to take back.)
      const step = this.clusters.some((c) => [...c.head, ...c.rest.flat()].some((e) => !same(e.was, e.now)));
      for (const a of touched.krev) {
        const k = pages.ensure(a);
        k.krev = (k.krev ?? 0) + 1;
        k.details = filled(a);
        touched.rows.add(a);
      }
      settleGives();
      const results = settle();
      const naming = backs();
      for (const p of touched.places) {
        const t = ofPlace(p);
        if (t) touched.things.add(t.address);
      }
      const addresses = new Set([...touched.krev, ...touched.docs]);
      for (const n of touched.notes) {
        const t = ofNote(n);
        if (t) addresses.add(t.address);
        if (t) touched.things.add(t.address);
      }
      for (const a of addresses) if (at(a)) touched.things.add(a);
      const gone = [...touched.things].filter((a) => !at(a));
      store();
      return structuredClone({
        notes: notes().filter((n) => touched.notes.has(n.id)),
        gone_notes: [...touched.notes].filter((n) => !noteAt(n)),
        places: touched.places.size ? places() : null,
        things: things().filter((t) => touched.things.has(t.address)),
        gone_things: gone,
        pages: [...addresses].flatMap((a) => pages.info(a) ?? []),
        gone_pages: gone.filter((a) => addresses.has(a) || !pages.at(a)),
        kinds: s.kinds.filter((k) => touched.kinds.has(k.id)),
        fields: s.fields.filter((f) => touched.fields.has(f.id)),
        rows: [...touched.rows].flatMap((a) => rowOf(a, naming) ?? []),
        results,
        settings: Object.fromEntries([...touched.settings].map((k) => [k, kit.data().settings[k] ?? null])),
        quiet: touched.quiet,
        undo: step ? { by, what: this.clusters } : null,
      });
    }
  }

  /** A change: written, then answered; refused, nothing of it stays. */
  function change(by: VaultStep["by"], f: (rec: Rec) => void): Promise<VaultAnswer<VaultChanged>> {
    const rec = new Rec();
    try {
      f(rec);
      return ok({ ok: true, ...rec.done(by) });
    } catch (e) {
      rec.rollback();
      return refused(e);
    }
  }
  function refused<T>(e: unknown): Promise<VaultAnswer<T>> {
    return e instanceof CalcNo ? ok({ ok: false, why: e.why, names: e.names }) : Promise.reject(e);
  }
  const answer = <T extends object>(f: () => T): Promise<VaultAnswer<T>> => {
    try {
      return ok({ ok: true, ...f() });
    } catch (e) {
      return refused(e);
    }
  };

  /** Something was put on a board made with its kind, or names it. */
  function boardUsed(place: number): boolean {
    const own = ofPlace(place);
    const a = own?.address ?? "";
    return (
      notesOn(place).some((n) => n !== own?.note_id) ||
      (kit.data().wall_items ?? []).some((w) => w.board === String(place) && w.kind !== "note" && w.deleted_at == null) ||
      Object.values(s.links).some((by) => Object.values(by).some((to) => to.includes(a))) ||
      Object.values(s.lines).some((l) => l.dst === a) ||
      pages.all().some(([, p]) => (p.links ?? []).some((l) => l.dst === a))
    );
  }

  // ---- Where notes go ----
  const notesOn = (place: number) => notes().filter((n) => n.board_id === place).map((n) => n.id).sort((a, b) => a - b);
  /** Those a board's commands take: in its space, and not that space's Inbox (vault.rs `notes_but_inbox`). */
  const notesOf = (p: Place) => notesOn(p.id).filter((n) => noteAt(n)!.space === p.space && !isInbox(noteAt(n)!));
  /** A note that isn't inside the board it left with any more: on its own (vault/step.rs `loosen`). */
  function loosen(note: number): Edit | null {
    const t = ofNote(note);
    if (!t || t.place_id != null) return null;
    const was = wasOf(t);
    const live = !noteAt(note)?.archived;
    if ((was?.with == null && !(live && ours(t.away))) || insideIt(t)) return null;
    const before = markOf(t);
    const { with: board, ...alone } = was ?? { archived: false, archived_at: null };
    putMark(t, t.away === "trash" && !live ? { ...before, with: JSON.stringify(alone) } : liveMark(was));
    return board == null ? null : { e: "mark", id: t.address, was: before, now: markOf(t) };
  }
  /** Where a board's notes go when it is one no more: the board its card is on, else the main board. */
  function beside(place: number): Spot | null {
    const p = placeAt(place);
    if (!p) return null;
    const card = placeAt(noteAt(ofPlace(place)?.note_id)?.board_id);
    return { space: p.space, board: card && card.id !== place && card.kind === "board" && card.space === p.space ? card.id : null, waiting: false };
  }
  /** A board to the top level of a space, and its saved columns, pair by pair (vault/step.rs `to_space`). */
  function spaceEdits(p: Place, space: Space): { head: Edit[]; keys: Edit[][] } {
    const steps = (kit.data().settings.board_steps ?? {}) as Record<string, unknown>;
    const old = `${p.space}@${p.id}:`;
    return {
      head: [ed("at", p.id, [space, null, sortAtEnd(places(), space, null, "board")])],
      keys: Object.keys(steps)
        .filter((k) => k.startsWith(old))
        .map((k) => [ed("key", ["board_steps", k], null), ed("key", ["board_steps", `${space}@${p.id}:${k.slice(old.length)}`], steps[k])]),
    };
  }
  /** A board and everything in it to the other space (`own`: where its card lands; null: at home). */
  function toSpace(rec: Rec, p: Place, space: Space, own: Spot | null) {
    const from = p.space;
    const card = ofPlace(p.id)?.note_id ?? null;
    const on = notesOf(p).filter((n) => n !== card);
    const theirs = notes().find((n) => n.space === space && isInbox(n))?.id;
    // (A note called "Inbox" never takes the place of the other space's.)
    const move = (n: number, to: Spot) => rec.rest(...(noteAt(n)!.title === "Inbox" && (theirs == null || theirs > n) ? [ed("title", n, titled("Inbox"))] : []), ed("spot", n, to));
    const { head, keys } = spaceEdits(p, space);
    rec.head(...head);
    const home: Spot = { space, board: p.id, waiting: false };
    if (card != null && noteAt(card)) move(card, own ?? home);
    for (const n of on) {
      const other = boardOf(n);
      move(n, other ? { space: from, board: other.id, waiting: false } : home);
    }
    for (const pair of keys) rec.rest(...pair);
  }
  function moveHome(rec: Rec, ids: number[], home: Home) {
    const board = home.at === "board" ? placeAt(home.board) : undefined;
    if (home.at === "board" && board?.kind !== "board") throw no(!board ? "gone" : board.kind === "folder" ? "folder" : board.kind === AWAY ? "away" : "newer");
    const to: Spot = { space: board?.space ?? ("space" in home ? home.space : "work"), board: board?.id ?? null, waiting: home.at === "inbox" };
    const there = ids.map(noteAt).filter((n) => n !== undefined);
    for (const n of there) {
      const own = boardOf(n.id);
      if (isInbox(n)) throw no("inbox");
      if (home.at === "home" && !own) throw no("folder");
      if (own && own.kind !== "board") throw no("away");
    }
    if (!there.length && ids.length) throw no("gone");
    for (const n of there) {
      const own = boardOf(n.id);
      const now: Spot = own && (home.at === "home" || to.waiting || to.board === own.id) ? { space: own.space, board: own.id, waiting: false } : to;
      if (own && own.space !== now.space) toSpace(rec, own, now.space, now);
      else {
        const theirs = notes().find((x) => x.space === now.space && isInbox(x))?.id;
        const takes = n.title === "Inbox" && n.space !== now.space && theirs != null && theirs > n.id;
        rec.head(...(takes ? [ed("title", n.id, titled(n.title))] : []), ed("spot", n.id, now));
      }
    }
  }

  // ---- Boards ----
  function boardHere(place: number): Place {
    const p = placeAt(place);
    if (!p) throw no("gone");
    if (p.kind !== "board" && p.kind !== AWAY) throw no(p.kind === "folder" ? "folder" : "newer");
    return p;
  }
  /** The notes inside a board put away. */
  const leftWith = (address: string): Thing[] => things().filter((t) => t.place_id == null && wasOf(t)?.with === address && insideIt(t)).sort((a, b) => a.note_id! - b.note_id!);
  /** The note at an address, when it is a plain one, live, and not its space's Inbox. */
  const plainNote = (address: string): Thing | null => {
    const t = at(address);
    const n = noteAt(t?.note_id);
    return t && n && t.place_id == null && !ours(t.away) && !n.archived && !isInbox(n) ? t : null;
  };

  const board: Pick<VaultBackend, "makeBoard" | "unmakeBoard" | "putAwayPlace" | "putBackAway" | "dropAway" | "placeSpace"> = {
    makeBoard: (note, folder) =>
      change("vault", (rec) => {
        const n = noteAt(note);
        if (!n) throw no("gone");
        if (isInbox(n)) throw no("inbox");
        if (boardOf(note)?.kind === "board") return;
        if (boardOf(note) || n.archived) throw no("away");
        if (folder != null && folderThere(n.space, folder) == null) throw no("folder");
        const t = addressOf({ note });
        // (Beside the board its card is on: just after it; else after the boards of that folder.)
        const card = folder == null ? placeAt(n.board_id) : undefined;
        const on = card?.kind === "board" && card.space === n.space ? card : undefined;
        const parent = folder ?? on?.parent_id ?? null;
        const next = on ? Math.min(...places().filter((p) => p.space === n.space && (p.parent_id ?? null) === parent && p.kind === "board" && p.sort > on.sort).map((p) => p.sort)) : Infinity;
        const sort = on ? (next === Infinity ? on.sort + 1 : (on.sort + next) / 2) : sortAtEnd(places(), n.space, parent, "board");
        const p: Place = { id: kit.nextId("places"), space: n.space, kind: "board", parent_id: parent, name: shownName(titled(n.title), n.space, parent), sort, created_at: Date.now() };
        rec.head(ed("place", p.id, p), ed("join", t.address, p.id));
        rec.rest(ed("title", note, titled(n.title)));
        if (t.waiting) rec.rest(ed("spot", note, { space: n.space, board: p.id, waiting: false }));
      }),
    unmakeBoard: (place) =>
      change("vault", (rec) => {
        const p = boardHere(place);
        if (p.kind === AWAY) throw no("away");
        const own = ownNote(place)!;
        touched.notes.add(own.note.id);
        const to = beside(place)!;
        const side = row({ place_id: place, away: "trash", away_at: clock(), away_with: written({ note: own.thing.address }), last_name: p.name, last_space: p.space });
        rec.head(ed("join", own.thing.address, null), ed("side", side.address, side), ed("kind", place, AWAY));
        for (const n of notesOf(p)) rec.rest(ed("spot", n, to));
      }),
    putAwayPlace: (place, how, withNotes) =>
      change("vault", (rec) => {
        const p = boardHere(place);
        const now = Date.now();
        // (A live kind's board, "Books", never takes its notes along: they wait in the Inbox, or stay
        // in the Archive, to wait there once restored.)
        const ofKind = s.kinds.some((k) => k.place_id === place && k.gone_at == null);
        const to: Spot = ofKind ? { space: p.space, board: null, waiting: true } : beside(place)!;
        if (p.kind === AWAY) {
          const t = ofPlace(place);
          if (!t) throw no("away");
          if (t.away === how) return;
          if (t.away === "gone") throw no("gone");
          if (t.away !== "archive") throw no(t.away == null || t.away === "trash" ? "away" : "newer");
          // (From the Archive to the Trash: where it was is kept for Put back.)
          const when = clock();
          const went = (x: Thing, with_?: string): Edit =>
            ed("mark", x.address, { away: "trash", at: when, with: written({ archived: true, archived_at: wasOf(x)?.archived_at ?? null, away: "archive", away_at: x.away_at, ...(with_ ? { with: with_ } : {}) }) });
          const inside = leftWith(t.address);
          rec.head(went(t));
          for (const x of inside) {
            if (withNotes && !ofKind) rec.rest(went(x, t.address));
            // (Its notes kept: they stay in the Archive, on their own.)
            else rec.rest(ed("mark", x.address, liveMark(wasOf(x))), ed("spot", x.note_id!, to));
          }
          return;
        }
        const t = addressOf({ place });
        const when = clock();
        const away = (x: Thing, n: Note | undefined, with_?: string): Edit[] => {
          const newer = x.away != null && !ours(x.away) ? { away: x.away, away_at: x.away_at } : {};
          return [ed("mark", x.address, { away: how, at: when, with: written({ archived_at: now, ...newer, ...(with_ ? { with: with_ } : {}) }) }), ...(n ? [ed("kept", n.id, { archived: true, at: now })] : [])];
        };
        rec.head(ed("kind", place, AWAY), ...away(t, noteAt(t.note_id)));
        for (const id of notesOf(p)) {
          const n = noteAt(id)!;
          // (A card that is another board stays; one archived earlier stays on its own.)
          if (ofNote(id)?.place_id != null) continue;
          if (!withNotes || ofKind) rec.rest(ed("spot", id, to));
          else if (!n.archived) rec.rest(...away(addressOf({ note: id }), n, t.address));
        }
      }),
    putBackAway: (place) =>
      change("vault", (rec) => {
        const p = boardHere(place);
        if (p.kind !== AWAY) return;
        const t = ofPlace(place);
        if (!t || t.away === "gone") throw no("gone");
        if (t.away != null && !ours(t.away)) throw no("newer");
        const was = wasOf(t);
        const joins = was?.note && t.note_id == null ? plainNote(was.note) : null;
        if (joins) {
          // ("Make it a note again", taken back: the two are one again, where the note is now.)
          const spot = spotOf(joins.note_id!)!;
          const { head, keys } = spot.space === p.space ? { head: [], keys: [] } : spaceEdits(p, spot.space);
          rec.head(...head, ed("kind", place, "board"), ed("side", t.address, null), ed("join", joins.address, place));
          for (const pair of keys) rec.rest(...pair);
          if (spot.waiting) rec.rest(ed("spot", joins.note_id!, { ...spot, board: place, waiting: false }));
          return;
        }
        const archive = t.away === "trash" && was?.away === "archive";
        const mark = (x: Thing, with_?: string): Edit => {
          const w = wasOf(x);
          return ed("mark", x.address, archive ? { away: "archive", at: w?.away_at ?? null, with: written({ archived_at: w?.archived_at ?? null, ...(with_ ? { with: with_ } : {}) }) } : liveMark(w));
        };
        const live = (x: Thing): Edit[] => (archive || !noteAt(x.note_id) ? [] : [ed("kept", x.note_id!, { archived: false, at: null })]);
        const inside = leftWith(t.address);
        rec.head(...(archive ? [] : [ed("kind", place, "board")]), mark(t), ...live(t));
        for (const x of inside) rec.rest(mark(x, t.address), ...live(x));
      }),
    dropAway: (place) =>
      change("vault", (rec) => {
        if (boardHere(place).kind === "board") throw no("gone");
        const t = ofPlace(place);
        if (t?.away === "gone") return;
        if (t?.away !== "trash") throw no(t?.away != null && !ours(t.away) ? "newer" : "gone");
        const inside = leftWith(t.address);
        rec.head(ed("mark", t.address, { ...markOf(t), away: "gone" }));
        for (const x of inside) rec.rest(ed("mark", x.address, { ...markOf(x), away: "gone" }));
      }),
    placeSpace: (place, space) =>
      change("vault", (rec) => {
        const p = boardHere(place);
        if (p.kind === AWAY) throw no("away");
        if (p.space !== space) toSpace(rec, p, space, null);
      }),
  };

  // ---- Kinds and details ----
  const kindAt = (id: string) => s.kinds.find((k) => k.id === id);
  const fieldAt = (id: string) => s.fields.find((f) => f.id === id);
  /** How many details a thing has filled, of any kind, its own links too (kinds.rs `count_filled`). */
  const filled = (a: string) => Object.values(s.details[a] ?? {}).filter((v) => v !== "").length + s.fields.filter((f) => s.links[f.id]?.[a]?.length).length;
  const there = (a: string): Thing | undefined => {
    const t = at(a);
    return t && t.away !== "trash" && t.away !== "gone" ? t : undefined;
  };

  function world(): CalcWorld {
    const lines = new Map<number, { open: number; done: number; next: number | null }>();
    for (const i of kit.data().items) {
      if (i.kind !== "task" || i.parent_id != null) continue;
      const l = lines.get(i.note_id) ?? { open: 0, done: 0, next: null };
      if (i.done_at != null) l.done += 1;
      else {
        l.open += 1;
        if (i.due_at != null) l.next = Math.min(l.next ?? Infinity, i.due_at);
      }
      lines.set(i.note_id, l);
    }
    const day = (ms: number) => {
      const d = new Date(ms);
      return `${String(d.getFullYear()).padStart(4, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const rows = new Map<string, CalcRow>();
    const byId = new Map(notes().map((n) => [n.id, n]));
    for (const t of things()) {
      const n = t.note_id == null ? undefined : byId.get(t.note_id);
      if (!n) continue;
      const l = lines.get(n.id);
      rows.set(t.address, {
        kind: pages.at(t.address)?.kind ?? null,
        name: n.title,
        away: t.away === "trash" || t.away === "gone" ? "trash" : n.archived ? "archive" : "",
        open: l?.open ?? 0,
        done: l?.done ?? 0,
        next: l?.next == null ? null : day(l.next),
        note: n.id,
      });
    }
    return { kinds: s.kinds, fields: s.fields, rows, details: s.details, links: s.links, today: day(Date.now()) };
  }
  let results: Results = new Map();
  /** Everything worked out again: what came out otherwise than before. */
  function settle(): ResultRow[] {
    const now: Results = s.fields.some((f) => f.type === "calc") ? new Work(world()).everything() : new Map();
    const out: ResultRow[] = [];
    for (const address of new Set([...results.keys(), ...now.keys()])) {
      const [a, b] = [results.get(address) ?? {}, now.get(address) ?? {}];
      for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[field], b[field])) out.push({ address, field, cell: b[field] ?? null });
    }
    results = now;
    return out;
  }
  /** What each calculation gives, read again from its tree: a detail it reads may be a date now. */
  function settleGives() {
    const fields = new Fields(s.fields, s.kinds);
    for (const id of fields.order().order) {
      const f = fieldAt(id)!;
      const gives = fields.gives(f);
      if (gives !== f.options.gives) {
        f.options = { ...f.options, gives };
        touched.fields.add(id);
      }
    }
  }

  /** A thing's details, worked out ones too (kinds.rs `rows_at`). `naming`: each link's other side. */
  function rowOf(address: string, naming = backs()): ListRow | null {
    const t = at(address);
    if (t?.note_id == null || !noteAt(t.note_id)) return null;
    const cells: Record<string, Cell> = {};
    for (const [id, v] of Object.entries(s.details[address] ?? {})) {
      const f = fieldAt(id);
      const c = !f || f.type === "calc" || f.type === "back" ? null : held(f, v);
      if (c !== null) cells[id] = c;
    }
    for (const [f, v] of Object.entries(results.get(address) ?? {})) cells[f] = v;
    for (const f of s.fields) {
      const to = f.type === "link" ? s.links[f.id]?.[address] : f.type === "back" ? naming.get(f.options.of ?? "")?.get(address) : undefined;
      if (to?.length) cells[f.id] = to;
    }
    return { note: t.note_id, address, cells };
  }
  function backs(): Map<string, Map<string, string[]>> {
    const out = new Map<string, Map<string, string[]>>();
    const of = new Map(things().map((t) => [t.address, t.note_id]));
    const made = madeFirst((a) => of.get(a));
    for (const f of s.fields) {
      if (f.type !== "link") continue;
      const to = new Map<string, string[]>();
      for (const src of Object.keys(s.links[f.id] ?? {}).sort(made))
        for (const dst of s.links[f.id][src]) {
          if (!to.has(dst)) to.set(dst, []);
          to.get(dst)!.push(src);
        }
      out.set(f.id, to);
    }
    return out;
  }
  pages.words = (address) => {
    const kind = pages.at(address)?.kind;
    if (!kind || kindAt(kind)?.gone_at !== null) return [];
    return s.fields
      .filter((f) => f.kind === kind && f.gone_at == null && ["text", "web", "choice"].includes(f.type))
      .sort((a, b) => a.sort - b.sort)
      .flatMap((f): [string, string][] => {
        const words = spoken(f, s.details[address]?.[f.id]);
        return words ? [[f.id, words]] : [];
      });
  };

  const TYPES = ["text", "number", "date", "choice", "tick", "web", "link", "back", "calc"];
  const goodName = (name: string, others: string[] = []): string => {
    const n = name.trim();
    if (!n || chars(n).length > NAME_MAX || others.some((o) => sameName(o, n))) throw no("name", [n]);
    return n;
  };
  const num = (n: number): number => {
    if (typeof n !== "number" || !Number.isFinite(n)) throw no("type", ["number"]);
    return n;
  };
  /** Any word of a newer Dobo's is kept. */
  const symbolOf = (x: string) => (/^[a-z0-9-]{0,32}$/i.test(x) ? x : "");
  const liveKind = (id: string) => {
    if (kindAt(id)?.gone_at !== null) throw no("gone");
  };
  /** A board that is there (door.rs `board`). */
  function boardThere(place: number): void {
    const p = placeAt(place);
    if (p?.kind !== "board") throw no(!p ? "gone" : p.kind === "folder" ? "folder" : p.kind === AWAY ? "away" : "newer");
  }
  const newId = (id: string) => {
    if (!HEX.test(id) || kindAt(id) || fieldAt(id)) throw no("id");
  };
  /** A detail's value, as it may be kept (null: emptied; kinds/door.rs `cell`). */
  function goodCell(f: ThingField, v: Cell | null): Cell | null {
    const wrong = no("type", [f.type]);
    if (f.type === "calc") throw wrong;
    if (f.type === "link" || f.type === "back") {
      if (v !== null && !Array.isArray(v)) throw wrong;
      return v?.length ? [...new Set(v)] : null;
    }
    if (v === null) return null;
    if (f.type === "number" || f.type === "tick") {
      if (typeof v !== "number" || !Number.isFinite(v)) throw wrong;
      // (Unticked is no, as if it had never been: nothing that would keep the note.)
      return f.type === "number" ? v : v === 0 ? null : 1;
    }
    if (typeof v !== "string") throw wrong;
    if (!v.trim()) return null;
    if (f.type === "text" || f.type === "web") {
      if ([...v].length > 10_000) throw no("limit");
      return f.type === "web" ? v.trim() : v;
    }
    const ids = v.trim().split(/\s+/);
    if (f.type === "date" ? dayOf(v) === null : !ids.every((id) => f.options.choices?.some((c) => c.id === id))) throw wrong;
    return f.type === "date" ? v : ids.join(" ");
  }
  /** A detail's options as they are kept: with another type, what the one before needed stays too,
   * so it can come back; the choices taken out of a list are kept by their ids (`lost`, door.rs), never
   * told by how a word looks. */
  function optionsOf(type: FieldType, given: FieldOptions | undefined, before: FieldType, was: FieldOptions): FieldOptions {
    const known: Partial<Record<FieldType, string[]>> = { number: ["unit", "decimals"], choice: ["choices"], link: ["to", "back", "many"], back: ["of"], calc: ["calc", "gives", "unit", "decimals", "by_hand"] };
    const out: FieldOptions = { ...Object.fromEntries(Object.entries(was).filter(([k]) => before !== type || !known[type]?.includes(k))), ...structuredClone(given ?? {}) };
    if (type === "number" || type === "calc") {
      for (const k of ["unit", "decimals"]) if (out[k] === null) delete out[k];
      if (out.unit !== undefined && (typeof out.unit !== "string" || chars(out.unit).length > 20)) throw no("limit");
      if (out.decimals !== undefined && !(Number.isInteger(out.decimals) && out.decimals >= 0 && out.decimals <= 10)) throw no("type", ["number"]);
    }
    // (What it gives is told again at the end: `settleGives`.)
    if (type === "calc") (shaped(out.calc), delete out.gives);
    if (type === "choice") out.choices = goodChoices(out.choices ?? []);
    // (A link keeps the kind it had, gone or not; a new one is there. door.rs `options`.)
    if (type === "link") {
      const to = typeof out.to === "string" ? out.to : null;
      if (to != null && !(before === "link" && was.to === to)) liveKind(to);
      Object.assign(out, { to, back: to == null || typeof out.back !== "string" ? null : out.back, many: out.many === true });
    }
    const lostOf = (o: FieldOptions) => (Array.isArray(o.lost) ? o.lost.map(String) : []);
    const there = choicesOf(out);
    const lost = [...new Set([...lostOf(was), ...lostOf(out), ...choicesOf(was).keys()])].filter((c) => !there.has(c)).slice(-1000);
    if (lost.join() !== lostOf(out).join()) out.lost = lost;
    // (The same, whatever the order of its keys, and what it gives aside: nothing changed.)
    if (before === type && sameOptions(out, was)) return was;
    return out;
  }
  /** A detail's choices: each with an id of its own, 8 hex digits, and a name no other has. */
  function goodChoices(all: NonNullable<FieldOptions["choices"]>): NonNullable<FieldOptions["choices"]> {
    if (!Array.isArray(all)) throw no("type", ["choice"]);
    if (all.length > 1000) throw no("limit");
    const seen: { id: string; name: string }[] = [];
    return all.map((c) => {
      if (typeof c.id !== "string" || !/^[0-9a-f]{8}$/i.test(c.id) || seen.some((x) => x.id === c.id)) throw no("id");
      const name = goodName(String(c.name ?? ""), seen.map((x) => x.name));
      seen.push({ id: c.id, name });
      return { ...c, name };
    });
  }
  /** The thing a patch is on: its row, a board's own note made when it has none. */
  function target(rec: Rec, of: Ref): string {
    const place = "place" in of ? of.place : "address" in of && at(of.address)?.note_id == null ? at(of.address)?.place_id : null;
    if (place != null) {
      boardThere(place);
      const { name } = placeAt(place)!;
      const own = ownNote(place);
      if (!own) throw no("gone");
      if (own.made) {
        rec.made.push(() => {
          placeAt(place)!.name = name;
          kit.data().notes = notes().filter((n) => n.id !== own.note.id);
          own.thing.note_id = null;
        });
        touched.notes.add(own.note.id);
      }
      return own.thing.address;
    }
    const t = addressOf(of);
    if (t.away === "trash" || t.away === "gone") throw no("away");
    return t.address;
  }

  /** What a call touched, looked at once all of it is written: calculations, links and their other sides,
   * names. */
  interface Touched {
    calcs: Set<string>;
    /** Those made or changed: each of one sort with what it reads. */
    made: Set<string>;
    fields: Set<string>;
    named: Set<string>;
  }
  function patch(rec: Rec, p: VaultPatch, seen: Touched) {
    const col = (e: "kindCol" | "fieldCol", id: string, over: object, made?: true) => {
      const edits = Object.entries(over).filter(([, v]) => v !== undefined).map(([k, v]): Edit => ({ ...ed(e, [id, k], v), ...(made ? { made } : {}) }));
      if (edits.length) rec.rest(...edits);
      const keys = over as { name?: string; gone_at?: number | null };
      if (keys.name !== undefined || keys.gone_at === null) seen.named.add(id);
      if (e === "fieldCol" && edits.length) seen.fields.add(id);
    };
    // (Taken out now, or put back; already so: nothing to change.)
    const gone = (was: number | null | undefined, on: boolean | undefined) => (on === undefined || on === (was != null) ? undefined : on ? clock() : null);
    switch (p.do) {
      case "kind_make": {
        newId(p.id);
        if (s.kinds.length >= 1000) throw no("limit");
        const name = goodName(p.name);
        const place = p.home ? kindBoard(rec, p.home) : null;
        // (Made removed, then there: taken back, it is removed, and found again by its name.)
        s.kinds.push({ id: p.id, name, symbol: symbolOf(p.symbol), place_id: place, sort: num(p.sort), made_at: Date.now(), gone_at: clock() });
        rec.made.push(() => (s.kinds = s.kinds.filter((k) => k.id !== p.id)));
        return col("kindCol", p.id, { gone_at: null }, true);
      }
      case "kind_set": {
        const k = kindAt(p.id);
        if (!k) throw no("gone");
        const back = p.gone === false && k.gone_at != null;
        const name = p.name !== undefined ? goodName(p.name) : undefined;
        if (p.place != null && !p.home) boardThere(p.place);
        if (back) for (const f of s.fields) if (f.kind === p.id && f.type === "calc") seen.calcs.add(f.id);
        return col("kindCol", p.id, { name, symbol: p.symbol === undefined ? undefined : symbolOf(p.symbol), sort: p.sort, place_id: p.home ? kindBoard(rec, p.home) : p.place, gone_at: gone(k.gone_at, p.gone) });
      }
      case "field_make": {
        newId(p.id);
        if (s.fields.length >= 10_000) throw no("limit");
        liveKind(p.kind);
        if (!TYPES.includes(p.type)) throw no("newer");
        const options = optionsOf(p.type, p.options, p.type, {});
        s.fields.push({ id: p.id, kind: p.kind, name: goodName(p.name), type: p.type, options, sort: num(p.sort), quiet: p.quiet, gone_at: clock() });
        rec.made.push(() => (s.fields = s.fields.filter((f) => f.id !== p.id)));
        seen.calcs.add(p.id);
        seen.made.add(p.id);
        return col("fieldCol", p.id, { gone_at: null }, true);
      }
      case "field_set": {
        const f = fieldAt(p.id);
        if (!f) throw no("gone");
        if (p.type !== undefined && !TYPES.includes(p.type)) throw no("newer");
        const back = p.gone === false && f.gone_at != null;
        const name = p.name !== undefined ? goodName(p.name) : undefined;
        // (Not when it is taken out: one that goes round already, in a backup, can be.)
        // (Nor for a unit alone: it reads what it read.)
        const [before, was] = [f.type, f.options];
        const made = (p.type !== undefined && p.type !== before) || (p.options !== undefined && !same(tidy(p.options.calc), tidy(was.calc)));
        if (made) seen.made.add(p.id);
        if (made || back) seen.calcs.add(p.id);
        const type = p.type ?? before;
        const changes = p.options !== undefined || type !== before;
        // (The other side of a link is only that.)
        if (changes && (before === "back" || type === "back")) throw no("type", [type]);
        const options = changes ? optionsOf(type, p.options, before, was) : undefined;
        const link = () => fieldAt(p.id)!.type === "link" && fieldAt(p.id)!.gone_at == null;
        const linked = link();
        const side = (id: string | null | undefined, out: boolean) => {
          if (id && fieldAt(id) && (fieldAt(id)!.gone_at != null) !== out) col("fieldCol", id, { gone_at: gone(fieldAt(id)!.gone_at, out) });
        };
        const renamed = p.options ? [...choicesOf(was)].flatMap(([id, n]) => (choicesOf(p.options).has(id) && choicesOf(p.options).get(id) !== n ? [[n, choicesOf(p.options).get(id)!]] : [])) : [];
        // (A link that gets another other side lets the one it had go.)
        if (options && before === "link" && was.back && was.back !== options.back) side(was.back, true);
        col("fieldCol", p.id, { name, type: p.type, options, sort: p.sort, quiet: p.quiet, gone_at: gone(f.gone_at, p.gone) });
        // (Its other side goes, and comes back, with it.)
        if (link() !== linked) side(fieldAt(p.id)!.options.back, linked);
        // (A choice renamed is renamed in the calculations that compare with it.)
        for (const c of renamed.length ? s.fields.filter((x) => x.type === "calc") : []) {
          const calc = JSON.parse(JSON.stringify(c.options.calc), (_, x) => {
            if (x?.do !== "=" || !x.of?.some((y: { own?: string }) => y?.own === p.id)) return x;
            // (Whatever its capitals: tree.rs `rename_choices`.)
            const now = (y: { t?: string }) => (y?.t === undefined ? undefined : renamed.find(([was]) => was.toLowerCase() === y.t!.toLowerCase())?.[1]);
            return { ...x, of: x.of.map((y: { t?: string }) => (now(y) === undefined ? y : { t: now(y) })) };
          });
          if (!same(calc, c.options.calc)) col("fieldCol", c.id, { options: { ...c.options, calc } });
        }
        return;
      }
      case "give": {
        if (p.kind !== null) liveKind(p.kind);
        rec.rest(ed("is", target(rec, p.of), p.kind));
        return;
      }
      case "cell": {
        const a = target(rec, p.of);
        const f = fieldAt(p.field);
        if (!f || f.gone_at != null || kindAt(f.kind)?.gone_at !== null) throw no("gone");
        if (pages.at(a)?.kind !== f.kind) throw no("gone", [f.name]);
        const v = goodCell(f, p.cell);
        if (f.type !== "link" && f.type !== "back") return void rec.rest(ed("cell", [a, f.id], v));
        const link = f.type === "link" ? f : fieldAt(f.options.of ?? "");
        if (!link || link.gone_at != null || link.type !== "link") throw no("gone", [f.name]);
        const named = (v ?? []) as string[];
        const want = f.type === "link" ? (link.options.to ?? null) : link.kind;
        // (What it named already stays, wherever it is by now; what is in the Trash is put back first.)
        const had = f.type === "link" ? (s.links[link.id]?.[a] ?? []) : Object.keys(s.links[link.id] ?? {}).filter((src) => s.links[link.id][src].includes(a));
        const fresh = named.filter((x) => !had.includes(x));
        if (f.type === "link" && named.length > 1 && link.options.many !== true && fresh.length) throw no("type", ["link"]);
        for (const x of fresh) {
          if (!at(x)) throw no("gone");
          if (at(x)!.away === "trash" || at(x)!.away === "gone") throw no("away");
          if (want !== null && pages.at(x)?.kind !== want) throw no("type", ["link"]);
        }
        if (f.type === "link") return void rec.rest(ed("link", [f.id, a], named.length ? named : null));
        // (Which things name this one: written on their side, the link's own.)
        const now = Object.keys(s.links[link.id] ?? {}).filter((src) => s.links[link.id][src].includes(a));
        for (const src of now) if (!named.includes(src)) rec.rest(ed("link", [link.id, src], s.links[link.id][src].filter((x) => x !== a).length ? s.links[link.id][src].filter((x) => x !== a) : null));
        for (const src of named) if (!now.includes(src)) rec.rest(ed("link", [link.id, src], link.options.many ? [...(s.links[link.id]?.[src] ?? []), a] : [a]));
        return;
      }
      case "reread": {
        const f = fieldAt(p.field);
        if (!f || ["link", "back", "calc"].includes(f.type)) throw no("gone");
        for (const [a, c] of p.cells) {
          const v = goodCell(f, c);
          if (s.details[a]?.[f.id] !== undefined) rec.rest(ed("cell", [a, f.id], v));
        }
        return;
      }
      case "home":
        moveHome(rec, p.notes, p.home);
        // (What comes after in the same step doesn't hang on where the notes went.)
        return rec.apart();
      default:
        throw no("unread");
    }
  }
  /** The board of a new kind: one that is there, its list saved in its page, or one made now with
   * its own note and page, all taken off together by an Undo (unless written in since). */
  function kindBoard(rec: Rec, home: KindHome): number {
    const written = (a: string, note: number, page: { base_rev: number; doc: string }): string => {
      const before = pages.at(a);
      const keep: Kept | null = before ? structuredClone(before) : null;
      const r = pages.save(note, page.base_rev, page.doc);
      if (!r.ok) throw no(r.why);
      const doc = pages.at(a)?.doc ?? "";
      pages.put(a, keep);
      return doc;
    };
    if ("place" in home) {
      boardThere(home.place);
      if (!home.page) return home.place;
      const a = target(rec, { place: home.place });
      const was = pages.at(a) ? structuredClone(pages.at(a)!) : null;
      const doc = written(a, at(a)!.note_id!, home.page);
      // (Its writing as it was; what it is, the edits before this one put back.)
      rec.made.push(() => pages.put(a, was && { ...was, kind: pages.at(a)?.kind }));
      if (doc) rec.head(ed("doc", a, doc)).apart();
      return home.place;
    }
    const { space } = home.make;
    // (As a folder there: "Books (2)". One put away keeps no name from it.)
    const there = places().filter((p) => p.kind !== AWAY && p.space === space && p.parent_id == null);
    const wanted = goodName(home.make.name);
    const name = freeName([...there.map((p) => p.name), ...(shownName(wanted, space, null) === wanted ? [] : [wanted])], wanted);
    const id = kit.nextId("places");
    const p: Place = { id, space, kind: "board", parent_id: null, name, sort: sortAtEnd(places(), space, null, "board"), created_at: Date.now() };
    const note: Note = newNote(titled(name), space, id);
    const thing = add(row({ note_id: note.id, place_id: id, last_name: note.title, last_space: space }));
    // (Told as edits from nothing, so one step holds them all.)
    kit.data().notes = notes().filter((n) => n.id !== note.id);
    kit.data().things = things().filter((t) => t.address !== thing.address);
    rec.made.push(() => pages.put(thing.address, null));
    rec.head({ ...ed("place", id, p), made: true }, ed("note", note.id, note), ed("side", thing.address, thing));
    const doc = written(thing.address, note.id, home.page);
    if (doc) {
      rec.clusters[rec.clusters.length - 1].head.push(ed("doc", thing.address, doc));
      aspects.doc.set(thing.address, doc);
    }
    rec.apart();
    return id;
  }
  /** Once all of a call is written (door.rs `pairs`, `names`, `finish`): a link and its other side name each
   * other, no two kinds there have one name, nor two details of one kind, and a calculation that can't be kept
   * refuses the whole change. */
  function checkAll(seen: Touched) {
    for (const id of seen.fields) {
      const f = fieldAt(id);
      if (!f || f.gone_at != null) continue;
      const pair = f.type === "link" ? f.options.back != null && [f, fieldAt(f.options.back)] : f.type === "back" && [fieldAt(f.options.of ?? ""), f];
      if (!pair) continue;
      const [l, b] = pair;
      if (!(l?.type === "link" && b?.type === "back" && l.options.back === b.id && b.options.of === l.id && l.options.to === b.kind)) throw no("id");
    }
    for (const id of seen.named) {
      const [k, f] = [kindAt(id), fieldAt(id)];
      const it = k ?? f;
      if (!it || it.gone_at != null) continue;
      const others = k ? s.kinds : s.fields.filter((x) => x.kind === f!.kind);
      if (others.some((x) => x.gone_at == null && x.id !== id && sameName(x.name, it.name))) throw no("name", [it.name]);
    }
    const fields = new Fields(s.fields, s.kinds);
    for (const id of seen.calcs) {
      const f = fieldAt(id)!;
      if (f.gone_at != null || f.type !== "calc") continue;
      if (seen.made.has(id)) f.options = { ...f.options, gives: checked(fields, f) };
      else goesOn(fields, f);
    }
  }

  // ---- The backend ----
  const lang = () => i18n.lang;
  const lineOf = (item: number): LineLink | null => {
    const l = s.lines[item];
    return l ? { item_id: item, dst: l.dst, name: l.name } : null;
  };
  const saved = (path: string) => {
    const all = pages.all().filter(([a, k]) => k.rev > 0 && !k.gone && there(a));
    return { path, pages: all.length, files: all.filter(([, k]) => k.cover).length, missing: 0 };
  };
  const backend: VaultBackend = {
    ...board,
    addressFor: (of) =>
      answer(() => {
        const thing = addressOf(of);
        store();
        return { thing };
      }),
    linkedFrom: (address) => {
      const out: (LinkedFrom & { at: number })[] = [];
      const from = (t: Thing | undefined, note: number, over: Pick<LinkedFrom, "from" | "block" | "words">, when = 0) => {
        const n = noteAt(note);
        if (!n || t?.away === "trash" || t?.away === "gone") return;
        out.push({ ...over, src: t?.address ?? null, note, away: n.archived ? "archive" : "", at: when });
      };
      for (const t of things()) {
        const k = pages.at(t.address);
        if (t.note_id == null || !k || k.gone) continue;
        for (const l of pages.said(k).links ?? []) if (l.dst === address) from(t, t.note_id, { from: "page", block: l.block, words: l.words }, k.saved_at ?? 0);
      }
      out.sort((a, b) => b.at - a.at || a.note - b.note);
      for (const i of [...kit.data().items].sort((a, b) => a.note_id - b.note_id || a.sort - b.sort || a.id - b.id)) if (s.lines[i.id]?.dst === address) from(ofNote(i.note_id), i.note_id, { from: "line", block: String(i.id), words: i.text });
      const fields = new Fields(s.fields, s.kinds);
      const order = (of: ThingField) => [kindAt(of.kind)?.sort ?? 0, of.kind, of.sort, of.id] as const;
      const first = (a: ThingField, b: ThingField) => {
        const [x, y] = [order(a), order(b)];
        const i = x.findIndex((v, n) => v !== y[n]);
        return i < 0 ? 0 : x[i] < y[i] ? -1 : 1;
      };
      const made = madeFirst((a) => at(a)?.note_id);
      for (const f of [...s.fields].sort(first))
        if (f.type === "link" && fields.live(f.id))
          for (const src of Object.keys(s.links[f.id] ?? {}).sort(made)) {
            const to = s.links[f.id][src];
            const t = at(src);
            if (to.includes(address) && t?.note_id != null && pages.at(src)?.kind === f.kind) from(t, t.note_id, { from: "detail", block: f.id, words: "" });
          }
      return ok(out.map(({ at: _, ...l }) => l));
    },
    lineLinkSet: (item, dst) =>
      answer(() => {
        if (!kit.data().items.some((i) => i.id === item)) throw no("gone");
        const was = lineOf(item);
        const t = dst === null ? undefined : at(dst);
        // (To what is gone for good: only the one this line had, its name all that is left of it.)
        const name = t && t.away !== "gone" ? nameOf(t) : linksOff.get(`${item} ${dst}`);
        if (dst !== null && name === undefined) throw no("gone");
        if (was && was.dst !== dst) linksOff.set(`${item} ${was.dst}`, was.name);
        if (dst === null) delete s.lines[item];
        else s.lines[item] = { dst, name: name! };
        store();
        return { link: lineOf(item), was };
      }),
    setHome: (ids, home) => change("vault", (rec) => moveHome(rec, ids, home)),
    placeItem: (place, n) =>
      answer(() => {
        const own = ownNote(place);
        if (!own) throw no("gone");
        const sort = kit.data().items.filter((i) => i.note_id === own.note.id).reduce((m, i) => Math.max(m, i.sort), -1) + 1;
        const item = blankItem({ id: kit.nextId("items"), note_id: own.note.id, kind: n.kind, text: n.text, due_at: n.dueAt ?? null, parent_id: n.parentId ?? null, alarm: n.alarm ?? "reminder", link: n.link ?? null, file: n.file ?? null, sort });
        kit.data().items.push(item);
        store();
        return { item, made: own.made ? { note: own.note, thing: own.thing } : null };
      }),
    pageReadPlace: (place) => {
      const note = ofPlace(place)?.note_id;
      return ok(note == null ? null : pages.read(note));
    },
    pageSavePlace: (place, baseRev, doc) => {
      try {
        const had = noteAt(ofPlace(place)?.note_id);
        if (placeAt(place)?.kind !== "board") return ok({ ok: false, why: "gone", saved: had ? pages.read(had.id) : null });
        const named = !!ofPlace(place);
        const own = ownNote(place)!;
        let a = { ok: false } as ReturnType<PagesDoor["save"]>;
        try {
          a = pages.save(own.note.id, baseRev, doc);
        } finally {
          // (Nothing written, or refused: no note is made for it.)
          if (own.made && !(a.ok && a.info.rev > 0)) {
            kit.data().notes = notes().filter((n) => n.id !== own.note.id);
            own.thing.note_id = null;
            if (!named) kit.data().things = things().filter((t) => t !== own.thing);
            if (a.ok) a = { ...a, info: { ...a.info, note: 0, address: named ? own.thing.address : "" } };
          }
        }
        store();
        return ok({ ...a, ...(own.made && a.ok && a.info.rev > 0 ? { made: { note: own.note, thing: own.thing } } : {}) });
      } catch (e) {
        return Promise.reject(String(e));
      }
    },
    vaultWrite: (patches) =>
      change("kinds", (rec) => {
        const seen: Touched = { made: new Set(), calcs: new Set(), fields: new Set(), named: new Set() };
        for (const p of patches) patch(rec, p, seen);
        checkAll(seen);
      }),
    vaultUndo: (step) =>
      change(step.by, (rec) => {
        rec.takeBack(structuredClone(step.what) as Cluster[]);
      }),
    detailsOf: (of) => {
      const t = "address" in of ? at(of.address) : "note" in of ? ofNote(of.note) : ofPlace(of.place);
      const r = t ? rowOf(t.address) : null;
      return ok(r && (pages.at(r.address)?.kind || Object.keys(r.cells).length) ? r : null);
    },
    listRows: (of) => {
      const naming = backs();
      // (What holds something in a detail, wherever it is: kinds.rs `ListOf::Field`.)
      if ("field" in of) return ok(Object.keys(s.details).flatMap((a) => (s.details[a][of.field] !== undefined ? (rowOf(a, naming) ?? []) : [])));
      const b = "board" in of ? at(of.board)?.place_id : null;
      const ids = new Set("board" in of && b != null ? notesOn(b) : []);
      const all = things().filter((t) => t.note_id != null && there(t.address) && ("kind" in of ? pages.at(t.address)?.kind === of.kind : t.address !== of.board && ids.has(t.note_id)));
      return ok(all.flatMap((t) => rowOf(t.address, naming) ?? []));
    },
    calcTry: (kind, field, sayIt, on) =>
      answer(() => {
        const fields = new Fields(s.fields, s.kinds);
        if (kindAt(kind)?.gone_at !== null) throw no("gone");
        const tree = "text" in sayIt ? read(sayIt.text, kind, fields, lang()) : shaped(sayIt.tree);
        const had = field === null ? undefined : fieldAt(field);
        const f: ThingField = { id: "it", kind, name: "", sort: 0, quiet: false, gone_at: null, ...had, type: "calc", options: { ...(had?.type === "calc" ? had.options : {}), calc: tree } };
        const all = [...s.fields.filter((x) => x.id !== f.id), f];
        const gives = checked(new Fields(all, s.kinds), f);
        f.options.gives = gives;
        const w = world();
        const done = new Work({ ...w, fields: all }).everything();
        const cellOn = (a: string): Cell | null => done.get(a)?.[f.id] ?? null;
        // (The first by name it gives something on, else a reason why not, else the first. calc.rs `tried`.)
        const low = (x: string) => x.replace(/[A-Z]+/g, (y) => y.toLowerCase());
        const before = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
        const those = [...w.rows].filter(([, r]) => r.kind === kind && r.away !== "trash").sort(([a, x], [b, y]) => before(low(x.name), low(y.name)) || before(a, b)).map(([a]) => a);
        const some = those.filter((a) => cellOn(a) !== null);
        const address = on ?? some.find((a) => !isErr(cellOn(a))) ?? some[0] ?? those[0] ?? null;
        const cell = address === null ? null : cellOn(address);
        return { tree, text: print(tree, kind, fields, lang()), gives, row: address, cell };
      }),
    markOpened: (of) => {
      try {
        const t = addressOf(of);
        s.marks[t.address] = { pin: s.marks[t.address]?.pin ?? null, opened_at: Date.now() };
        store();
        return ok<ThingMark | null>({ address: t.address, ...s.marks[t.address] });
      } catch {
        return ok<ThingMark | null>(null);
      }
    },
    setPin: (of, pin) =>
      answer(() => {
        const thing = addressOf(of);
        if (thing.away && pin !== null) throw no("away");
        s.marks[thing.address] = { pin, opened_at: s.marks[thing.address]?.opened_at ?? null };
        store();
        return { mark: { address: thing.address, ...s.marks[thing.address] }, thing };
      }),
    // (Windows' own dialogs, as questions: null when cancelled. Nothing is written.)
    exportPage: (of) => {
      const t = "address" in of ? at(of.address) : "note" in of ? ofNote(of.note) : ofPlace(of.place);
      if (!t) return ok({ ok: false, why: "gone", names: [] });
      const path = window.prompt("Save as Markdown", `C:\\Users\\you\\Documents\\${nameOf(t).replace(/[\\/:*?"<>|]/g, "-")}.md`)?.trim();
      return ok(path ? { ok: true, ...saved(path), pages: 1, files: pages.at(t.address)?.cover ? 1 : 0 } : null);
    },
    exportAll: () => {
      const path = window.prompt("Save everything as Markdown, in this folder", "C:\\Users\\you\\Documents")?.trim();
      return ok(path ? { ok: true, ...saved(`${path}\\Dobo`) } : null);
    },
    // (places.rs: a board and its note are renamed together; a note given a board leaves the Inbox.)
    // (`title`: the Undo of a rename gives the note's title back with the name shown for it.)
    renamePlace: (id: number, name: string, title?: string | null) => {
      const p = placeAt(id);
      if (p && p.kind !== "board" && p.kind !== "folder") return Promise.reject(say("That was made by a newer Dobo: this one leaves it as it is."));
      const note = p?.kind === "board" ? noteAt(ofPlace(id)?.note_id) : undefined;
      if (p && note && title != null && title !== "Inbox" && agree(title, name) && !(p.parent_id == null && isMain(p.space, name))) {
        new Rec().head(ed("name", id, name), ed("title", note.id, title)).done("vault");
        return ok(placeAt(id)!);
      }
      const problem = renameProblem(places(), id, name);
      if (problem) return Promise.reject(problemText(problem));
      if (name.trim() === p!.name) return ok(p!);
      // (Called "Inbox", a board with a note of its own is "Inbox (2)", as the note is.)
      const rec = new Rec().head(ed("name", id, note ? titled(name.trim()) : name.trim()), ...(note ? [ed("title", note.id, titled(name.trim()))] : []));
      rec.done("vault");
      return ok(placeAt(id)!);
    },
    // (places.rs `delete`: a board's notes go to the board its card is on, its own note a plain one.)
    deletePlace: (id) => {
      const p = placeAt(id);
      if (!p) return Promise.reject(say("That board or folder isn’t there any more."));
      if (p.kind !== "board" && p.kind !== "folder") return Promise.reject(say("That was made by a newer Dobo: this one leaves it as it is."));
      const gone: DeletedPlace = { place: structuredClone(p), moved: [], notes: [] };
      if (p.kind === "board") {
        gone.notes = notesOn(id).filter((n) => noteAt(n)!.space === p.space);
        const t = ofPlace(id);
        if (t) lastSeen(t);
        const kinds = s.kinds.filter((k) => k.place_id === id);
        if (kinds.length) gone.kinds = kinds.map((k) => k.id);
        for (const k of kinds) k.place_id = null;
        const to = beside(id)?.board ?? null;
        if (to != null) gone.to = to;
        if (t && noteAt(t.note_id)) {
          gone.own = t.address;
          t.place_id = null;
        }
        for (const n of gone.notes) noteAt(n)!.board_id = to;
      }
      const { places: left, moved } = withoutPlace(places(), id);
      gone.moved = moved;
      kit.data().places = left;
      if (moved.length) gone.names = moved.map((m) => placeAt(m.id)!.name);
      store();
      return ok(gone);
    },
    // (Its Undo: what was renamed or moved elsewhere since stays so, places.rs `put_back`.)
    putBackPlace: (d) => {
      const p = d.place;
      const among = (id: number, space: Space, parent: number | null) =>
        places().filter((x) => x.kind === "folder" && x.space === space && (x.parent_id ?? null) === parent && x.id !== id && x.id !== p.id).map((x) => x.name);
      const renamed: Place[] = [];
      d.moved.forEach((m, i) => {
        const is = placeAt(m.id);
        const went = m.space === p.space ? (p.parent_id ?? null) : null;
        if (!is || is.space !== m.space || (is.parent_id ?? null) !== went) return;
        const kept = d.names?.[i] !== undefined && d.names[i] !== is.name;
        Object.assign(is, { parent_id: m.parent_id, sort: m.sort, name: kept ? is.name : m.name });
        if (kept && is.kind === "folder") renamed.push(is);
      });
      for (const x of renamed) x.name = freeName(among(x.id, x.space, x.parent_id ?? null), x.name);
      const parent = folderThere(p.space, p.parent_id ?? null);
      const main = parent == null ? (p.space === "work" ? ["Work", "Travail"] : ["Personal", "Perso"]) : [];
      const name = freeName([...(p.kind === "folder" ? among(p.id, p.space, parent) : []), ...main], p.name);
      kit.data().places = [...places().filter((x) => x.id !== p.id), { ...structuredClone(p), parent_id: parent, name }];
      if (p.kind === "board") {
        for (const id of d.notes) {
          const n = noteAt(id);
          if (n && (n.board_id ?? null) === (d.to ?? null) && n.space === p.space && !ofNote(id)?.waiting) n.board_id = p.id;
        }
        const own = d.own ? at(d.own) : undefined;
        const n = noteAt(own?.note_id);
        if (own && n && own.place_id == null && own.away == null && !own.waiting && !n.archived && n.space === p.space && !isInbox(n)) {
          own.place_id = p.id;
          const b = placeAt(p.id)!;
          if (!agree(n.title, b.name)) b.name = shownName(n.title, b.space, b.parent_id ?? null);
        }
        for (const k of s.kinds) if (d.kinds?.includes(k.id) && k.place_id == null) k.place_id = p.id;
      }
      store();
      return Promise.resolve();
    },
    setNoteBoard: (note, to) => {
      const n = noteAt(note);
      if (!n) return Promise.reject(`no note ${note}`);
      if (isInbox(n)) return to == null ? ok(n) : Promise.reject(say("The Inbox can’t go on a board."));
      if (to != null && !placeAt(to)) return Promise.reject(say("That board or folder isn’t there any more."));
      if (to != null && placeAt(to)!.kind !== "board") return Promise.reject(say("Notes go only on a board."));
      const rec = new Rec();
      moveHome(rec, [note], to == null ? { at: "main", space: n.space } : { at: "board", board: to });
      rec.done("vault");
      return ok(noteAt(note)!);
    },
  };

  // ---- At each start: what is gone for good goes (things.rs `purge`, `vault::repair_rows`) ----
  {
    const now = clock();
    const due = (t: Thing) => t.away === "gone" || (t.away === "trash" && t.away_at != null && t.away_at + 30 * DAY <= now);
    // (Never a board whose own note was taken out or archived again since.)
    const still = (t: Thing) => t.note_id == null || (!!noteAt(t.note_id)?.archived && (noteAt(t.note_id)!.archived_at ?? null) === keptAt(t));
    for (const t of things().filter((x) => x.place_id != null && due(x) && still(x))) {
      for (const x of [t, ...leftWith(t.address)]) lastSeen(x);
      for (const k of s.kinds) if (k.place_id === t.place_id) k.place_id = null;
      const gone = new Set([t.note_id, ...leftWith(t.address).map((x) => x.note_id)]);
      const addresses = new Set(things().filter((x) => x.note_id != null && gone.has(x.note_id)).map((x) => x.address).concat(t.address));
      for (const n of notesOn(t.place_id!)) if (boardOf(n) && !gone.has(n)) aspects.spot.set(n, { ...spotOf(n)!, board: boardOf(n)!.id });
      const d = kit.data();
      d.places = places().filter((p) => p.id !== t.place_id);
      d.notes = notes().filter((n) => !gone.has(n.id)).map((n) => (n.board_id === t.place_id ? { ...n, board_id: null } : n));
      d.items = d.items.filter((i) => !gone.has(i.note_id));
      d.pictures = d.pictures.filter((p) => !gone.has(p.note_id));
      d.things = things().filter((x) => !addresses.has(x.address));
      for (const a of addresses) pages.put(a, null);
    }
    for (const t of things()) if (t.place_id != null && !placeAt(t.place_id)) t.place_id = null;
    kit.data().things = things().filter((t) => t.note_id != null || t.place_id != null);
    const live = new Set(things().map((t) => t.address));
    const mine = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([a]) => live.has(a)));
    s.details = mine(s.details);
    s.marks = mine(s.marks);
    for (const f of Object.keys(s.links)) s.links[f] = mine(s.links[f]);
    const items = new Set(kit.data().items.map((i) => String(i.id)));
    s.lines = Object.fromEntries(Object.entries(s.lines).filter(([i]) => items.has(i)));
  }
  samplePictures(pages);
  const which = kit.params.get("vault");
  if ((which === "sample" && !s.sample) || which === "heavy") {
    const tools = { ...kit, state: s, pages, address: kit.address, newNote, row: (over: Partial<Thing>) => add(row(over)), clock };
    (which === "heavy" ? heavyVault : sampleVault)(tools);
    s.sample = true;
    for (const t of things()) if (pages.at(t.address)) pages.at(t.address)!.details = filled(t.address);
    store();
  }
  settle();

  let waiting = false;
  return {
    /** For `load_all`: what is read at start, beside the notes. */
    everything: (): Pick<Everything, "kinds" | "fields" | "marks" | "line_links"> => {
      settle();
      return {
        kinds: s.kinds,
        fields: s.fields,
        marks: Object.entries(s.marks).map(([address, m]) => ({ address, ...m })),
        line_links: Object.keys(s.lines).map((i) => lineOf(Number(i))!),
      };
    },
    /** A note just made waits in the Inbox (vault.rs `wait`). */
    wait(note: number): void {
      aspects.spot.set(note, { ...spotOf(note)!, board: null, waiting: true });
    },
    /** A note was saved by `updateNote` (vault.rs `note_saved`): one given a board waits no more; one
     * live again by itself isn't inside the board it left with, and archived again by the Undo of
     * that, it is; a board is renamed with its note, which is never put away, put back or moved alone. */
    noteSaved(was: Note | undefined, now: Note): void {
      const t = ofNote(now.id);
      if (!t) return;
      const p = placeAt(t.place_id);
      if (!p) {
        if (now.board_id != null) t.waiting = false;
        const back = now.archived && was && !was.archived && now.archived_at != null ? insideAgain(t, "archive", now.archived_at) : null;
        if (back) return void putMark(t, back.mark);
        const e = loosen(now.id);
        if (e) tookOut(t.address, e.was as Mark);
        return;
      }
      if (!was) return;
      const refuse = (en: string, fr: string) => {
        kit.data().notes = notes().map((n) => (n.id === now.id ? was : n));
        throw lang() === "fr" ? fr : en;
      };
      if (now.archived && !was.archived) refuse("This note is also a board: archive the board instead.", "Cette note est aussi un tableau : archivez plutôt le tableau.");
      if (!now.archived && was.archived) refuse("This note is also a board: put the board back first.", "Cette note est aussi un tableau : restaurez d’abord le tableau.");
      if (now.space !== p.space) refuse("This note is also a board: move the board instead.", "Cette note est aussi un tableau : déplacez plutôt le tableau.");
      if (now.title === was.title) return;
      if (now.title === "Inbox") refuse("Dobo already has an Inbox: choose another name.", "« Inbox » est un nom que Dobo garde pour « À trier » : choisissez-en un autre.");
      p.name = shownName(now.title, p.space, p.parent_id ?? null);
      t.last_name = now.title;
    },
    /** A note put in the Trash again at the time it had, out of a board there (things.rs `trash`):
     * inside that board again, and true. */
    trashed(t: Thing, when: number): boolean {
      const back = insideAgain(t, "trash", when);
      if (!back) return false;
      Object.assign(noteAt(t.note_id)!, { archived: true, archived_at: back.filed });
      putMark(t, back.mark);
      return true;
    },
    /** A note out of the Trash (things.rs `untrash`), its own mark taken off; out of an archived
     * board, inside it again when it goes back to the Archive. */
    untrashed(t: Thing, b: { archived: boolean; archived_at: number | null }): void {
      const was = wasOf(t);
      if (was?.with != null || was?.left != null) tookOut(t.address, markOf(t));
      const n = noteAt(t.note_id)!;
      const filed = b.archived ? (b.archived_at ?? null) : null;
      const board = was?.left != null && b.archived ? at(was.left) : undefined;
      const inside = !!board && placeAt(board.place_id)?.kind === AWAY && board.away === "archive" && board.away_at === (was!.away_at ?? null) && n.board_id === board.place_id;
      Object.assign(n, { archived: b.archived, archived_at: filed });
      const prior = was?.away != null && was.away !== "trash" && (b.archived || was.away !== "archive") && (inside || was.left == null) ? was.away : null;
      putMark(t, { away: prior, at: prior ? (was?.away_at ?? null) : null, with: inside ? written({ archived_at: filed, with: was!.left }) : null });
    },
    /** The board a note about to go in the Trash by itself is inside of (`Was::left`). */
    leaves: (t: Thing): string | undefined => (insideIt(t) ? wasOf(t)?.with : undefined),
    /** The time a note put in the Trash again gets there. */
    trashTime: notTonight,
    /** A note deleted for good is back, by an Undo (vault.rs `restored`): where it was put away, with a
     * day in the Trash at least, on its own when its board went meanwhile. */
    restored(note: number): void {
      const t = ofNote(note);
      const n = noteAt(note);
      if (n?.archived && t?.away === "trash" && t.place_id == null) n.archived_at = keptAt(t);
      loosen(note);
      if (t?.away === "trash" && t.place_id == null && t.away_at != null && wasOf(t)?.with == null) t.away_at = notTonight(t.away_at, clock());
    },
    /** A note about to be deleted for good. */
    deleting(note: number): void {
      const t = ofNote(note);
      if (!t) return;
      lastSeen(t);
      store();
    },
    /** Something was saved: what depends on it is worked out again, after it, and the pages that say a renamed
     * thing's new name are told (keeper.rs). */
    changed(): void {
      const calcs = () => s.fields.some((f) => f.type === "calc");
      if (waiting || !(calcs() || pages.all().some(([, k]) => k.links?.length))) return;
      waiting = true;
      setTimeout(() => {
        waiting = false;
        const [results, said] = [calcs() ? settle() : [], pages.again()];
        if (results.length || said.length) kit.emit("vault-changed", structuredClone({ results, all: false, pages: said }));
      });
    },
    backend,
  };
}
