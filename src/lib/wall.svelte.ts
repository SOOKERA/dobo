// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's rows (src-tauri/src/wall.rs): what sits on each board's wall (its notes, pictures,
// words and zones) and the threads between them, kept as whole new lists, never changed in place;
// and the changes made there, each ONE Undo step.
//
// Rust stamps every change per field group (spot: x, y, w, h, rotation; z; body: text, style;
// gone) and the front sends only the groups a change makes. An Undo is a new change of those
// groups alone, worked out from the rows as they are now (history.ts `withFields`): whatever
// changed meanwhile in another group, or in another field of the same group, stays. Undo and Redo
// name the rows by the ids the first write answered.
//
// Nothing here runs at mount (views are rehearsed off the page): `open()` is called by the switch,
// never by a view being built, and the Wall's settings are pruned at the start and after a restore
// (store `reload({ tidy: true })`, when no Undo step can bring back what they name), never when a
// view shows nor in a reload mid-session.
//
// Rows of a kind this Dobo doesn't draw (a newer Dobo's) stay in Rust, untouched, and never reach
// the lists. The pencil's strokes (W9, kind "ink") are kept apart (`inks`), by the picture they
// are drawn on: never in `items`, so a stroke drawn or erased leaves the rest of the Wall as it
// is. A picture taken off its wall takes its strokes with it (in the same step), and a copy of it
// brings them (Rust copies them, answered after the rows sent). A picture's `ladder` comes only with the rows the notes' read gives (and the picture
// commands' answers); `wall_write` answers without it, so the one known is kept.
//
// While the walls couldn't be read (`Everything.walls_read` false: the lists kept may be stale),
// nothing here writes: each change is refused with a toast, and records no step.
import { thumbs } from "./thumbs.svelte";
import { KeptStep, changedKeys, withFields, type Place as StepPlace, type Step } from "./history";
import { sameValue } from "./calendarSettings";
import { PICTURE_MAX, tooBig, type Backend } from "./backend";
import { t, type Key, type Words } from "./i18n.svelte";
import { inMemory } from "./sample";
import { NOTE_W, clampZoom, freeSpots, type Camera } from "./wallGeo";
import { noteSpots, type Arrive } from "./wallView";
import { endWords, pastedWords, typed, wordsGuess, wordsStyle } from "./wallLoose";
import { ROW_GAP, rowCentres } from "./wallPics";
import { mainKey, placeKey } from "./placeNav";
import { keyThread, sameWake, seenKept, seenReachable, seenTidy, threadsOut, wake, type ThreadsOut, type WakeWorld, type Woken } from "./wake";
import { wallOpenOn, wallWheel } from "./wallSettings";
import { withStyle } from "./wallStyle";
import { inksOf, type Ink } from "./wallPencil";
import { PAGE_SPOT } from "./wallWriting";
import type { Where } from "./where";
import type { Item, LinkPatch, Note, Picture, Place, Space, WallItem, WallKind, WallLink, WallLinkKind, WallPatch, WallSaved, WallSpot } from "./types";

/** What the wall store uses of the notes' store (store.svelte.ts sets itself as the host; tests may
 * give another). */
export interface WallHost {
  readonly backend: Backend;
  /** Undo's list; a change's place in it taken as it is asked (`reserve`), filled by `record` or given
   * up (`leave`). */
  readonly history: { record(step: Step, place?: StepPlace): void; reserve?(): StepPlace; leave?(place: StepPlace): void };
  readonly settings: Record<string, unknown>;
  setSetting(key: string, value: unknown): Promise<void>;
  pictures: Picture[];
  picturesChanged: ((back: Picture | null, gone: number | null) => void) | null;
  readonly notes: Note[];
  readonly places: Place[];
  /** Whether the last read of the notes could read the boards (`Everything.places_read`; absent:
   * read). */
  readonly placesRead?: boolean;
  readonly inboxIds: ReadonlySet<number>;
  /** Whether a note is in the Trash (archived too: never on a wall, and never wakes its next
   * card, as an archived one does: wake.ts). Absent: none is. */
  inTrash?(noteId: number): boolean;
  /** Each note's top-level lines, read per note (the wake: W3b). Absent: none known. */
  readonly itemsByNote?: { get(noteId: number): readonly Item[] | undefined };
  /** Where a note is: on a board, a main board, in the Inbox, or at home, the board it is. */
  whereOf(n: Pick<Note, "board_id" | "space"> & { id?: number }): Where;
  /** The board a note is (undefined: a plain note). */
  boardOfNote(n: Pick<Note, "id">): Place | undefined;
  showToast(text: Words, action?: undefined, ms?: number): void;
  /** `go` counted as a change under way until it ends, so an Undo pressed meanwhile waits for it
   * (store `track`). Absent: not counted. */
  track?<T>(go: Promise<T>): Promise<T>;
}

/** A thing's words: its text (a zone's name) and its style. */
export interface WallBody {
  text: string | null;
  style: Record<string, unknown>;
}

/** A thread's words and kind. */
export interface LinkBody {
  kind: WallLinkKind;
  label: string;
  remind: boolean;
  bend: Record<string, unknown>;
}

/** What a note's move between boards also does on their walls, inside the move's own Undo step:
 * `run` with the move (and its Redo), `back` with its Undo. */
export interface Also {
  run: () => Promise<void>;
  back: () => Promise<void>;
}
/** A change's Undo step, recorded at its place (`stepped`). */
type RecordStep = (label: Key, undo: () => Promise<unknown>, redo: () => Promise<unknown>) => void;
/** No wall's key: where a note with no wall of its own is. */
const NO_WALL = "";
const NOTHING_ALSO: Also = { run: async () => {}, back: async () => {} };

export type WallSide = "wall" | "columns";

/** A picture's tools (W7), each its own Undo step (`wall.setStyle`): actual size, a quarter turn
 * or a free one, a flip, a crop and the whole picture back, greys and colour back, see-through,
 * the selection packed or aligned, and the picture reset. */
export type StyleTool = "actual" | "rotate" | "flip" | "crop" | "uncrop" | "grey" | "colour" | "see-through" | "pack" | "align" | "reset";

const NO_ITEMS: readonly WallItem[] = [];
const NO_INKS: readonly Ink[] = [];
/** A stroke's row: no spot of its own (it is drawn in its picture's frame). */
const NO_SPOT: WallSpot = { x: 0, y: 0, w: 0, h: 0, rotation: 0 };
const isInk = (r: WallItem) => r.kind === "ink";
const NO_LINKS: readonly WallLink[] = [];

export const spotOf = (r: WallSpot): WallSpot => ({ x: r.x, y: r.y, w: r.w, h: r.h, rotation: r.rotation });
/** A pin's or an unpin's Undo or Redo: refused (one transaction in Rust: neither side changed),
 * the step is kept for one more try, as a note's move is (W2b fix round, audit L11). */
const kept =
  (run: () => Promise<void>) =>
  async (): Promise<void> => {
    try {
      await run();
    } catch (e) {
      throw new KeptStep(e, false);
    }
  };

/** A picture going between a note and a wall (`to`: where it goes), as the Wall showing is told
 * of it (`wall.onFlight`). */
export interface PictureMove {
  to: "note" | "wall";
  wallId: string;
  noteId: number;
  pictureId: number;
  path: string;
}

export const bodyOf = (r: Pick<WallItem, "text" | "style">): WallBody => ({ text: r.text, style: r.style });
const linkBodyOf = (l: WallLink): LinkBody => ({ kind: l.kind, label: l.label, remind: l.remind, bend: l.bend });
const plain = <T>(v: T): T => structuredClone($state.snapshot(v)) as T;
/** The kinds this Dobo draws. */
const KINDS: ReadonlySet<string> = new Set<WallKind>(["note", "picture", "words", "zone"]);
const drawn = (r: WallItem) => KINDS.has(r.kind);
/** Zones draw below everything else, each band ordered by its own z. */
const bandOf = (kind: WallKind) => (kind === "zone" ? 0 : 1);
const objectOf = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A style as an Undo or Redo writes it: as it is `now`, with the keys that differ between `was`
 * and `want` taken from `want` (one absent there, taken out). */
function styleAgain(now: Record<string, unknown>, was: Record<string, unknown>, want: Record<string, unknown>): Record<string, unknown> {
  const out = { ...now };
  for (const k of changedKeys(was, want)) {
    if (want[k] === undefined) delete out[k];
    else out[k] = want[k];
  }
  return out;
}

/** What a way of a note's move noted, to be put back if its write is refused. */
type Undo = (() => void)[];
/** `map[key]` set to `value` (absent: deleted), the way back noted in `log`. */
function changeIn<K, V>(log: Undo, map: Map<K, V>, key: K, value?: V) {
  const had = map.has(key);
  const old = map.get(key);
  log.push(() => void (had ? map.set(key, old as V) : map.delete(key)));
  if (value === undefined) map.delete(key);
  else map.set(key, value);
}

/** A note move's wall change held while the walls couldn't be read: a row taken off (`gone`) or
 * brought back, the row whole when this session has it. */
interface Held {
  id: string;
  gone: boolean;
  row?: WallItem;
}
/** The changes held, as the `wall_held` setting keeps them: row id → taken off. */
const heldSetting = (held: ReadonlyMap<string, Held>): Record<string, boolean> => Object.fromEntries([...held].map(([id, h]) => [id, h.gone]));
/** The `wall_held` setting read (what isn't a row id → true or false is left out). */
export function readHeld(v: unknown): Map<string, Held> {
  const out = new Map<string, Held>();
  for (const [id, gone] of Object.entries(objectOf(v))) if (id && typeof gone === "boolean") out.set(id, { id, gone });
  return out;
}

/** The rows read again as they were stay the very same objects (only what changed is redrawn). */
function keepById<T extends { id: string }>(was: readonly T[], next: readonly T[]): T[] {
  const old = new Map(was.map((r) => [r.id, r]));
  let same = was.length === next.length;
  const out = next.map((r, i) => {
    const o = old.get(r.id);
    const keep = o && sameValue(o, r) ? o : r;
    if (keep !== was[i]) same = false;
    return keep;
  });
  return same ? (was as T[]) : out;
}

/** Rows a write answered, put in a list: a live one in its place (or at the end), a tombstoned one
 * out of it. */
function merged<T extends { id: string; deleted_at: number | null }>(list: readonly T[], rows: readonly T[]): T[] {
  const by = new Map(rows.map((r) => [r.id, r]));
  const out: T[] = [];
  for (const r of list) {
    const n = by.get(r.id);
    if (!n) out.push(r);
    else {
      by.delete(r.id);
      if (n.deleted_at == null) out.push(n);
    }
  }
  for (const n of by.values()) if (n.deleted_at == null) out.push(n);
  return out;
}

function byBoard<T extends { board: string }>(list: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of list) {
    const l = out.get(r.board);
    if (l) l.push(r);
    else out.set(r.board, [r]);
  }
  return out;
}

/** What the Wall's settings hold that is gone (boards deleted, threads gone), as the writes that
 * take it out: `wall_sides` and `wall_views` by board (a key it can't read is kept, as look.rs
 * does; only when the boards were read: `placesRead`), `wall_seen` by thread
 * (`${link_id}@${wokenAt}`; only when the threads were read: `linksRead`), by what `seen` says of
 * each (wake.ts `seenKept`: a note deleted), then of each thread the last and those whose time
 * can come back with no tick (`seenTidy`, by `reachable`). Nothing gone: none. */
export function pruneWallSettings(
  settings: Record<string, unknown>,
  places: readonly Place[],
  links: readonly WallLink[],
  linksRead = true,
  placesRead = true,
  seen: (key: string) => boolean = () => true,
  reachable: (key: string) => boolean = () => false,
): [string, unknown][] {
  const out: [string, unknown][] = [];
  const kept = (k: string) => !/^\d+$/.test(k) || places.some((p) => p.id === Number(k));
  for (const key of placesRead ? ["wall_sides", "wall_views"] : []) {
    const v = settings[key];
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const keep = Object.entries(v).filter(([k]) => kept(k));
    if (keep.length !== Object.keys(v).length) out.push([key, Object.fromEntries(keep)]);
  }
  const was = settings.wall_seen;
  if (linksRead && Array.isArray(was)) {
    const ids = new Set(links.map((l) => l.id));
    const keep = seenTidy(
      was.filter((s): s is string => typeof s === "string" && ids.has(keyThread(s)) && seen(s)),
      reachable,
    );
    if (keep.length !== was.length) out.push(["wall_seen", keep]);
  }
  return out;
}

class Wall {
  /** Every wall's live rows (tombstoned ones leave: they come back only through a write). */
  items = $state.raw<WallItem[]>([]);
  /** Every wall's live threads (one whose end is gone stays here; the Wall hides it). */
  links = $state.raw<WallLink[]>([]);
  host: WallHost | null = null;
  /** Whether the last read of the notes could read the walls (`Everything.walls_read`). */
  private wallsRead = $state(true);
  /** The walls could be read (false: the rows shown may be stale, and nothing is changed; the
   * Wall says so). */
  get readable(): boolean {
    return this.wallsRead;
  }
  /** The ladder sizes known of each picture (from the notes' read and the picture commands): put
   * back on a row a write answers without them, even one taken off and back since. Rungs are only
   * ever added while Dobo runs, so a size known stays true. Not drawn from: a plain map. */
  private ladders = new Map<string, number[]>();

  /** Every wall's live pencil strokes (W9), apart from the rows: drawn by their picture. */
  inks = $state.raw<WallItem[]>([]);
  /** Each picture's strokes, by its row's id, lowest first (one whose style can't be read left
   * out): a picture's list is the very same while its strokes are. */
  private inksWas = new Map<string, Ink[]>();
  inksOn = $derived.by(() => {
    const by = new Map<string, WallItem[]>();
    for (const r of [...this.inks].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))) {
      const on = (r.style as { on?: unknown }).on;
      if (typeof on !== "string") continue;
      const l = by.get(on);
      if (l) l.push(r);
      else by.set(on, [r]);
    }
    const out = new Map<string, Ink[]>();
    for (const [on, rows] of by) {
      const was = this.inksWas.get(on);
      const next = inksOf(rows);
      out.set(on, was && was.length === next.length && was.every((k, i) => k.row === next[i].row) ? was : next);
    }
    return (this.inksWas = out);
  });
  /** A picture's strokes (none: an empty list, always the same one). */
  inksOf(pictureId: string): readonly Ink[] {
    return this.inksOn.get(pictureId) ?? NO_INKS;
  }

  /** The rows by id. */
  byId = $derived(new Map(this.items.map((r) => [r.id, r])));
  /** Each wall's rows (by board key: `placeKey(id)` or `mainKey(space)`). */
  itemsOn = $derived(byBoard(this.items));
  linksOn = $derived(byBoard(this.links));

  itemsOf(board: string): readonly WallItem[] {
    return this.itemsOn.get(board) ?? NO_ITEMS;
  }
  linksOf(board: string): readonly WallLink[] {
    return this.linksOn.get(board) ?? NO_LINKS;
  }
  /** A note's live row on a wall. */
  noteRow(board: string, noteId: number): WallItem | undefined {
    return this.itemsOf(board).find((r) => r.kind === "note" && r.note_id === noteId);
  }

  // ---- The wake (W3b, wake.ts): worked out, never stored ----

  /** What the wake is worked out from, as it is now (read reactively: each note's lines only for
   * the notes a "Then" thread joins). */
  private wakeWorld(): WakeWorld {
    const host = this.host;
    const notes = new Map((host?.notes ?? []).map((n) => [n.id, n]));
    return {
      links: this.links,
      rows: this.byId,
      notes,
      lines: (id) => host?.itemsByNote?.get(id),
      spaceOf: (b) => this.spaceOf(b),
      // (One waiting in the Inbox is on no wall, though its row stays there for when it is back.)
      away: (id) => {
        const n = notes.get(id);
        return !!host?.inboxIds.has(id) || inMemory(id) || !!host?.inTrash?.(id) || (!!n && host?.whereOf(n).at === "inbox");
      },
    };
  }
  private wokenWas: Map<number, Woken> = new Map();
  /** The notes woken now ("Up next"), by note id: the same map while nothing of it changed. */
  woken = $derived.by(() => {
    const next = wake(this.wakeWorld());
    return sameWake(this.wokenWas, next) ? this.wokenWas : (this.wokenWas = next);
  });
  /** When a note last woke (null: it isn't woken). */
  wokenAt(noteId: number): number | null {
    return this.woken.get(noteId)?.at ?? null;
  }
  private outsWas = new Map<string, Map<number, ThreadsOut>>();
  /** Each wall's notes' "Then" threads out (their foot in the columns), by board then note. Each
   * note's the same object while its thread, note and count are, and each board's the same map
   * while all of its are (as `woken`): a write that changes no thread re-runs no card that reads
   * them (1.5.0 audit F3, speed S1: every card with a thread out re-ran at every Wall write). */
  private outs = $derived.by(() => {
    const world = this.wakeWorld();
    const out = new Map<string, Map<number, ThreadsOut>>();
    for (const board of this.linksOn.keys()) {
      const was = this.outsWas.get(board);
      const next = threadsOut(board, this.linksOf(board), world);
      let same = !!was && was.size === next.size;
      for (const [id, o] of next) {
        const w = was?.get(id);
        if (w && w.link === o.link && w.to === o.to && w.more === o.more) next.set(id, w);
        else same = false;
      }
      out.set(board, same && was ? was : next);
    }
    return (this.outsWas = out);
  });
  /** A note's "Then" threads out on a wall (null: none). */
  outOf(board: string, noteId: number): ThreadsOut | null {
    return this.outs.get(board)?.get(noteId) ?? null;
  }

  /** The rows as the notes file has them now (store `reload`): live ones of the kinds drawn.
   * `read` false: the walls couldn't be read, and the rows the page has are kept. `file`: the
   * settings as the file has them, given at the start and after a restore (store `reload({ tidy:
   * true })`): the note moves' changes held are that file's own from then on (`held`). */
  load(items: readonly WallItem[] = [], links: readonly WallLink[] = [], read = true, file?: { held?: unknown }) {
    this.wallsRead = read;
    if (file) this.held = readHeld(file.held);
    if (!read) return;
    this.items = keepById(
      this.items,
      this.withHeld(this.withLadders(items.filter((r) => r.deleted_at == null && drawn(r)))),
    );
    this.inks = keepById(
      this.inks,
      items.filter((r) => r.deleted_at == null && isInk(r)),
    );
    this.links = keepById(
      this.links,
      links.filter((l) => l.deleted_at == null),
    );
  }

  // ---- Settings (this PC's only, never shared) ----

  private get settings(): Record<string, unknown> {
    return this.host?.settings ?? {};
  }
  /** The side each board shows (`wall_sides`; absent: Columns). */
  side(board: string): WallSide {
    return objectOf(this.settings.wall_sides)[board] === "wall" ? "wall" : "columns";
  }
  /** "last": a board opens on the side it showed last; "columns": always on its columns. */
  get openOn(): "last" | "columns" {
    return wallOpenOn(this.settings);
  }
  /** The side a board opens on. */
  opensOn(board: string): WallSide {
    return this.openOn === "columns" ? "columns" : this.side(board);
  }
  /** The mouse wheel on the wall pans (Ctrl + wheel zooms), or zooms. */
  get wheel(): "pan" | "zoom" {
    return wallWheel(this.settings);
  }
  /** Where a wall's camera was left (null: never, or unreadable). */
  camera(board: string): Camera | null {
    const v = objectOf(objectOf(this.settings.wall_views)[board]);
    const { x, y, zoom } = v as { x?: unknown; y?: unknown; zoom?: unknown };
    if (typeof x !== "number" || typeof y !== "number" || typeof zoom !== "number" || ![x, y, zoom].every(Number.isFinite)) return null;
    return { x, y, zoom: clampZoom(zoom) };
  }
  /** The Up next reminders dismissed (`${link_id}@${wokenAt}`). */
  get seen(): ReadonlySet<string> {
    const v = this.settings.wall_seen;
    return new Set(Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);
  }

  /** The side a board shows, saved (on the switch only, never at mount). */
  async setSide(board: string, side: WallSide) {
    const host = this.host;
    if (!host || this.side(board) === side) return;
    const sides = { ...objectOf(host.settings.wall_sides) };
    if (side === "wall") sides[board] = "wall";
    else delete sides[board];
    await host.setSetting("wall_sides", sides);
  }
  /** A wall's camera, saved (once a gesture settles). */
  async saveCamera(board: string, cam: Camera) {
    const host = this.host;
    if (!host) return;
    const want = { x: cam.x, y: cam.y, zoom: clampZoom(cam.zoom) };
    const views = objectOf(host.settings.wall_views);
    if (sameValue(views[board], want)) return;
    await host.setSetting("wall_views", { ...views, [board]: want });
  }
  /** An Up next reminder dismissed (Open it, ×, a time set by Later…): its key kept, beside every
   * other one of its thread while Dobo runs, so no chain of Undos back to an older wake brings a
   * reminder put away back (W3b extra round, audit L1); the start keeps only what can still matter
   * (`pruneWallSettings`, wake.ts `seenTidy`). Only ever on the person's own action, never at
   * mount. A write refused is said by the write's guard (backend.ts `guardWrites`), and the page
   * reads the file again: the entry shows again. Whether this put it away (false: it was already). */
  async markSeen(key: string): Promise<boolean> {
    const host = this.host;
    if (!host || this.seen.has(key)) return false;
    await host.setSetting("wall_seen", [...this.seen, key]).catch(() => {});
    return true;
  }
  /** A dismissed reminder shown again (the Undo of a time set by Later…, only when that step put
   * it away: W3b fix round, audit M1). */
  async unmarkSeen(key: string) {
    const host = this.host;
    if (!host || !this.seen.has(key)) return;
    await host.setSetting("wall_seen", [...this.seen].filter((k) => k !== key)).catch(() => {});
  }
  /** The Wall's settings without what is gone (boards, threads): at the start and after a restore
   * only (store `reload({ tidy: true })`), when no Undo can bring back what they name. Never in
   * the way of the start (a write that fails leaves it as it is). */
  async pruneSettings() {
    const host = this.host;
    if (!host) return;
    // (A dismissed reminder whose note was deleted: wake.ts `seenKept`.)
    const notes = new Map(host.notes.map((n) => [n.id, n]));
    const world = { links: this.links, rows: this.byId, notes, lines: (id: number) => host.itemsByNote?.get(id) };
    const seen = (key: string) => seenKept(key, world);
    const reachable = (key: string) => seenReachable(key, world);
    for (const [key, value] of pruneWallSettings(host.settings, host.places, this.links, this.wallsRead, host.placesRead !== false, seen, reachable)) await host.setSetting(key, value).catch(() => {});
  }

  // ---- Writing ----

  private need(): WallHost {
    if (!this.host) throw new Error("The wall store has no host yet");
    return this.host;
  }

  /** Whether the Wall may be changed now: not while the walls couldn't be read (the lists may be
   * stale, so a step recorded on them could undo what it never did): said, nothing written, no
   * step. `quiet`: not said (a wall opened by its switch; W1 shows that state on the Wall). */
  private mayWrite(quiet = false): boolean {
    if (this.wallsRead) return true;
    if (!quiet) this.host?.showToast(() => t("This wall can’t be read just now, so nothing was changed. Restart Dobo to try again."), undefined, 8000);
    return false;
  }

  /** Pictures given the ladder known of them when a row comes without one (`wall_write`'s
   * answers); one that comes with it is remembered. */
  private withLadders(rows: readonly WallItem[]): WallItem[] {
    return rows.map((r) => {
      if (r.kind !== "picture") return r;
      if (r.ladder !== undefined) {
        this.ladders.set(r.id, r.ladder);
        return r;
      }
      // (The row's own in the list first: the newest, rungs made since included. A row never seen,
      // a copy of a picture (W7-0): its file's, from a row of the same file, as the ladder is the
      // file's.)
      const known = this.byId.get(r.id)?.ladder ?? this.ladders.get(r.id) ?? (r.path ? this.items.find((x) => x.path === r.path && x.ladder)?.ladder : undefined);
      if (!known) return r;
      this.ladders.set(r.id, known);
      return { ...r, ladder: known };
    });
  }

  /** The `wall_write`s, one after another: each is sent once the one before it has answered (or
   * been refused). Rust runs its commands on a pool, so two sent together could be run, or
   * answered, in the other order, and the page show a row removed again or an old z, or keep a
   * value the file doesn't (1.5.0 audit F2, fix audit H2). */
  private queue: Promise<unknown> = Promise.resolve();
  /** The writes sent or waiting their turn, not yet answered. */
  private waiting = 0;

  /** `wall_write` sent after those sent before it (none on its way: at once, in this very tick, as
   * a note's own write beside it is), counted as a change under way from now (store `track`), so
   * an Undo waits for one still waiting its turn too. */
  private send(items: WallPatch[], links: LinkPatch[]): Promise<WallSaved> {
    const backend = this.need().backend;
    const call = () => backend.wallWrite(items, links);
    let go: Promise<WallSaved>;
    if (this.waiting) go = this.queue.then(call);
    else {
      try {
        go = call();
      } catch (e) {
        go = Promise.reject(e);
      }
    }
    this.waiting++;
    const settled = () => void this.waiting--;
    const turn = go.then(settled, settled);
    this.queue = turn;
    void this.host?.track?.(turn);
    return go;
  }

  /** Once every write sent so far is answered (or refused), its rows in the lists: what moves a
   * thing from where it is (an arrow's nudge) then starts from where the one before put it. */
  async answered(): Promise<void> {
    while (this.waiting) await this.queue;
  }

  /** Rows a write answered, in the lists (those of a kind not drawn left out); a note's spot kept
   * before its row was written is let go. */
  private take(saved: WallSaved) {
    const rows = saved.items.filter(drawn);
    const inks = saved.items.filter(isInk);
    if (rows.length) this.items = merged(this.items, this.withLadders(rows));
    if (inks.length) this.inks = merged(this.inks, inks);
    if (saved.links.length) this.links = merged(this.links, saved.links);
    for (const r of saved.items) if (r.kind === "note" && r.note_id != null && r.deleted_at == null) this.kept.get(r.board)?.delete(r.note_id);
  }

  /** One `wall_write` (nothing to write: none), its answer in the lists. `known`: the rows as they
   * were just before the answer came in (was an answered row there already?). */
  private async save(items: WallPatch[], links: LinkPatch[] = []): Promise<WallSaved & { known: ReadonlyMap<string, WallItem> }> {
    if (!items.length && !links.length) return { items: [], links: [], known: this.byId };
    const saved = await this.send(items, links);
    const known = this.byId;
    this.take(saved);
    return { ...saved, known };
  }

  /** A change whose Undo step is known once it is written (`record`, at most once), at its place in the
   * list of Undo from the moment it is asked: one asked after it, answered first, is taken back first. */
  private async stepped<T>(run: (record: RecordStep) => Promise<T>): Promise<T> {
    const history = this.need().history;
    const place = history.reserve?.();
    const record: RecordStep = (label, undo, redo) =>
      history.record(
        {
          label,
          undo: async () => void (await undo()),
          redo: async () => void (await redo()),
        },
        place,
      );
    try {
      return await run(record);
    } finally {
      if (place) history.leave?.(place);
    }
  }

  /** A board's own notes, as its columns show them (never archived ones, the Inbox, nor the tour's
   * sample notes; nor one waiting in the Inbox, nor the board's own note: its page is on its wall only
   * once put there). */
  homeNotes(board: string): Note[] {
    const host = this.host;
    if (!host) return [];
    const main = /^main:(work|personal)$/.exec(board);
    if (!main && !/^\d+$/.test(board)) return [];
    const id = main ? null : Number(board);
    return host.notes.filter((n) => {
      if (n.archived || (main && n.space !== main[1]) || host.inboxIds.has(n.id) || inMemory(n.id)) return false;
      const w = host.whereOf(n);
      return id == null ? w.at === "main" : w.at === "board" && w.id === id;
    });
  }

  // ---- Whose notes a wall shows (W1c) ----
  // A wall shows its board's own notes and visitors: notes of other boards of the same space put
  // on it. Being a visitor is never stored: it is a note's row on a wall that isn't its board's
  // (`homeOf`), worked out each time, so a note moved there becomes at home, and one moved away a
  // visitor. A note of the other space (moved there since) keeps its rows on this space's walls,
  // hidden, as an archived note's are: moved back, it shows there again.

  /** A wall's space: its main board's, or its board's (null: a board that isn't there). */
  spaceOf(board: string): Space | null {
    const m = /^main:(work|personal)$/.exec(board);
    if (m) return m[1] as Space;
    const p = this.host?.places.find((x) => x.kind === "board" && placeKey(x.id) === board);
    return p?.space ?? null;
  }
  /** The wall a note is at home on: its board's, or its space's main board's; a board's own note with
   * no card, that board's. Null: none, it waits in the Inbox. */
  homeOf(n: Pick<Note, "board_id" | "space"> & { id?: number }): string | null {
    const w = this.host?.whereOf(n);
    if (w?.at === "inbox") return null;
    return w && w.at !== "main" ? placeKey(w.id) : mainKey(n.space);
  }
  /** That wall's board is this very note: what is there is the board's own page. */
  isOwnPage(board: string, n: Pick<Note, "id">): boolean {
    const p = this.host?.boardOfNote(n);
    return !!p && placeKey(p.id) === board;
  }
  /** A note on a wall that isn't its board's (a board's own page on its own wall is none). */
  isVisitor(board: string, n: Pick<Note, "board_id" | "space"> & { id: number }): boolean {
    return this.homeOf(n) !== board && !this.isOwnPage(board, n);
  }
  /** On that wall only because it was put there ("Put on the wall"), so it can be taken off it: a
   * visitor, or the board's own page. */
  isPut(board: string, n: Pick<Note, "board_id" | "space"> & { id: number }): boolean {
    return this.homeOf(n) !== board || this.isOwnPage(board, n);
  }
  /** A note a wall draws, given its row (or its spot) there: live (not archived, not an Inbox,
   * not a tour sample, not waiting there) and of the wall's space. */
  shows(board: string, n: Note | undefined): n is Note {
    return this.showsIn(this.spaceOf(board), n);
  }
  /** The same, given the wall's space (`spaceOf`), looked up once for a whole wall's notes (audit
   * L11). */
  showsIn(space: Space | null, n: Note | undefined): n is Note {
    const host = this.host;
    return !!host && !!n && !!space && !n.archived && !host.inboxIds.has(n.id) && !inMemory(n.id) && n.space === space && host.whereOf(n).at !== "inbox";
  }
  /** A note may be put on that wall (`putOn`): one of its space's, not its own board's (but that
   * board's own page), not on it already. */
  mayPut(board: string, n: Note | undefined): n is Note {
    return this.shows(board, n) && this.isPut(board, n) && !this.noteRow(board, n.id) && this.wallsRead;
  }
  /** What a board's wall holds besides notes (what goes with the board if it is deleted): its
   * pictures, words, zones and threads. */
  looseOn(board: string): { pictures: number; words: number; zones: number; threads: number } {
    const rows = this.itemsOf(board);
    const n = (k: WallKind) => rows.filter((r) => r.kind === k).length;
    // (Only the threads it draws: both ends there and shown. One whose end went, or whose note is
    // archived or in the other space now, is hidden, so never counted. W1c fix round, audit L4.)
    const space = this.spaceOf(board);
    const notes = new Map(this.host?.notes.map((x) => [x.id, x]) ?? []);
    const seen = new Set(rows.filter((r) => r.kind !== "note" || (r.note_id != null && this.showsIn(space, notes.get(r.note_id)))).map((r) => r.id));
    const threads = this.linksOf(board).filter((l) => seen.has(l.from_item) && seen.has(l.to_item)).length;
    return { pictures: n("picture"), words: n("words"), zones: n("zone"), threads };
  }
  /** The first free spot right of what is on a wall (and of the notes waiting for their row). */
  freeSpot(board: string): WallSpot {
    const boxes = [...this.itemsOf(board).map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h })), ...(this.kept.get(board)?.values() ?? [])];
    const [p] = freeSpots(boxes, 1);
    return { x: Math.round(p.x), y: Math.round(p.y), w: NOTE_W, h: 0, rotation: 0 };
  }

  /** A note put on a wall of its space as a visitor ("Put on the wall", ONE step): the row it had
   * there before comes back at its old spot (Rust), else a new one at `spot` (the view's middle,
   * that Wall showing), else at the first free spot. Its row; null when it can't go there (one of
   * the other space, its own board's, an Inbox; on it already: its row, no step). */
  async putOn(board: string, noteId: number, spot?: WallSpot): Promise<WallItem | null> {
    const host = this.need();
    const n = host.notes.find((x) => x.id === noteId);
    const live = this.noteRow(board, noteId);
    if (live) return live;
    if (!this.shows(board, n) || !this.isPut(board, n)) return null;
    // (A board's own page: wide and long enough to be read there.)
    return this.add({ board, kind: "note", note_id: noteId, spot: spot ?? { ...this.freeSpot(board), ...(this.isOwnPage(board, n) ? PAGE_SPOT : {}) } });
  }

  /** A note may be put on a wall: it exists, and it is neither an Inbox, nor waiting in one, nor a
   * tour sample. */
  private mayGoOn(noteId: number): boolean {
    const host = this.need();
    return !inMemory(noteId) && !host.inboxIds.has(noteId) && host.notes.some((n) => n.id === noteId && host.whereOf(n).at !== "inbox");
  }

  // ---- Where a board's notes sit before they have a row (W1b, audit L2) ----
  // A note with no row on its board's Wall yet (a board opened on its Wall side as Dobo starts, a
  // note added while its Wall was away) is drawn at a spot worked out once a session and kept
  // here, so it never jumps; nothing is written for it until the next change you make on that
  // Wall, which writes it in the same `wall_write` (`pendingCreates`). A board opening on its Wall
  // writes nothing.
  private kept = new Map<string, Map<number, WallSpot>>();
  private keptOf(board: string): Map<number, WallSpot> {
    let k = this.kept.get(board);
    if (!k) this.kept.set(board, (k = new Map()));
    return k;
  }

  /** Each of `home` (a board's own notes, as its Wall draws them) at its spot on the board's Wall:
   * its row's, else the one kept for it, else one worked out now and kept (`arrive`: a note that
   * arrives while the Wall shows; `seed`: the column spots of a first opening; else the first free
   * spots right of the rest). wallView.ts `noteSpots`. `keep` false: worked out, never kept (a Wall
   * rehearsed or made ready out of sight: audit H1). */
  spotsFor(board: string, home: readonly number[], seed: ReadonlyMap<number, WallSpot> | null = null, arrive?: Arrive, keep = true): Map<number, WallSpot> {
    return noteSpots(this.itemsOf(board), home, seed, keep ? this.keptOf(board) : (this.kept.get(board) ?? new Map()), arrive, keep);
  }

  /** A board's first opening (its Wall has no note rows yet): the spots kept for its notes are let
   * go, so they start from the columns as they are now (the seed), never from spots worked out
   * before (a Wall drawn on its own at start, a seed read at a hover since: audit H1, L10). */
  forgetKept(board: string) {
    if (!this.itemsOf(board).some((r) => r.kind === "note")) this.kept.delete(board);
  }

  /** The rows a board's own notes still need on its Wall, at the spots kept for them (none worked
   * out: none). Sent with the next write on that Wall. */
  pendingCreates(board: string): WallPatch[] {
    const kept = this.kept.get(board);
    if (!kept?.size || !this.host) return [];
    const home = new Set(this.homeNotes(board).map((n) => n.id));
    return [...kept].filter(([id]) => home.has(id) && !this.noteRow(board, id)).map(([id, s]) => ({ board, kind: "note", note_id: id, spot: spotOf(s) }));
  }

  /** The rows a board's Wall still needs, written now (no Undo step; nothing to write: none): the
   * Wall's own gestures on a note with no row yet start with it. */
  async settle(board: string): Promise<void> {
    if (!this.host || !this.mayWrite(true)) return;
    const p = this.pendingCreates(board);
    if (p.length) await this.save(p);
  }

  /** A new note put on its board's Wall at `spot` (made there: the note tool, the board's menu, a
   * line dropped on the paper; or one that arrived while the Wall shows): its row written with any
   * the Wall still needs, never an Undo step (the note's own step takes the note away; its row,
   * hidden then, comes back with it). Never the board's columns (`board_steps`). Its row (null:
   * not written). */
  async place(board: string, noteId: number, spot: WallSpot): Promise<WallItem | null> {
    if (!this.host || !this.mayGoOn(noteId) || !this.mayWrite(true)) return null;
    if (!this.noteRow(board, noteId)) this.keptOf(board).set(noteId, spotOf(spot));
    await this.save(this.pendingCreates(board));
    return this.noteRow(board, noteId) ?? null;
  }

  /** A wall opened by its switch: its own notes that have no row yet get one, in one write, at
   * the spot kept for them, else their spot in `spots` (their column spots, `wallGeo.seedSpots`),
   * else at the first free spots right of the others. All there: nothing is written (and Rust
   * answers a note's live row as it is, so two quick calls never make two). Not an Undo step. The
   * rows written. */
  async open(board: string, spots?: ReadonlyMap<number, WallSpot>): Promise<WallItem[]> {
    if (!this.host || !this.mayWrite(true)) return [];
    const home = this.homeNotes(board).map((n) => n.id);
    const kept = this.keptOf(board);
    for (const id of home) {
      const given = spots?.get(id);
      if (given && !kept.has(id) && !this.noteRow(board, id)) kept.set(id, spotOf(given));
    }
    this.spotsFor(board, home);
    const patches = this.pendingCreates(board);
    if (!patches.length) return [];
    return (await this.save(patches)).items;
  }

  /** Groups of rows changed as ONE Undo step (`label`): only what differs is written. Its Undo and
   * Redo write, of the rows still live, only the groups and fields the step changed. Whether
   * anything was changed. */
  private change(label: Key, changes: ({ id: string } & Groups)[]): Promise<boolean> {
    return this.stepped(async (record) => {
      if (!this.mayWrite()) return false;
      const before = new Map<string, Groups>();
      const after = new Map<string, Groups>();
      for (const c of changes) {
        const r = this.byId.get(c.id);
        if (!r || after.has(c.id)) continue;
        const b: Groups = {};
        const a: Groups = {};
        if (c.spot && !sameValue(spotOf(r), spotOf(c.spot))) [b.spot, a.spot] = [spotOf(r), spotOf(c.spot)];
        if (c.z != null && c.z !== r.z) [b.z, a.z] = [r.z, c.z];
        if (c.body && !sameValue(bodyOf(r), c.body)) [b.body, a.body] = [plain(bodyOf(r)), plain(c.body)];
        if (Object.keys(a).length) {
          before.set(c.id, b);
          after.set(c.id, a);
        }
      }
      if (!after.size) return false;
      // (With the rows its Wall still needs for its notes: written by this change, in the same
      // write, no part of its step.)
      const boards = new Set([...after.keys()].map((id) => this.byId.get(id)!.board));
      await this.save([...[...boards].flatMap((b) => this.pendingCreates(b)), ...[...after].map(([id, g]) => ({ id, ...g }))]);
      const again = (from: Map<string, Groups>, to: Map<string, Groups>) => {
        const patches: WallPatch[] = [];
        for (const [id, want] of to) {
          const now = this.byId.get(id);
          if (!now) continue;
          const was = from.get(id)!;
          const p: WallPatch = { id };
          if (want.spot) {
            const s = withFields(spotOf(now), want.spot, changedKeys(was.spot!, want.spot));
            if (!sameValue(s, spotOf(now))) p.spot = s;
          }
          if (want.z != null && want.z !== now.z) p.z = want.z;
          if (want.body) {
            const keys = changedKeys(was.body!, want.body);
            const s = withFields(bodyOf(now), want.body, keys);
            // (Its style key by key, as its fields are: only the keys the step changed, so a
            // picture's crop undone keeps its flip, whatever the order. W7-0.)
            if (keys.includes("style")) s.style = styleAgain(now.style, was.body!.style, want.body.style);
            if (!sameValue(s, bodyOf(now))) p.body = s;
          }
          if (p.spot || p.z != null || p.body) patches.push(p);
        }
        return this.save(patches);
      };
      record(
        label,
        () => again(after, before),
        () => again(before, after),
      );
      return true;
    });
  }

  /** New z for rows brought to the front or sent to the back of their band (zones below the
   * rest), their order among themselves kept. */
  private reorder(rows: WallItem[], front: boolean): Map<string, number> {
    const out = new Map<string, number>();
    const groups = new Map<string, WallItem[]>();
    for (const r of rows) {
      const k = `${r.board}|${bandOf(r.kind)}`;
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
    }
    for (const list of groups.values()) {
      const { board, kind } = list[0];
      const ids = new Set(list.map((r) => r.id));
      const others = this.itemsOf(board).filter((r) => bandOf(r.kind) === bandOf(kind) && !ids.has(r.id));
      const sorted = [...list].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      if (front) {
        const top = others.reduce((m, r) => Math.max(m, r.z), -Infinity);
        const base = Number.isFinite(top) ? top + 1 : 1;
        sorted.forEach((r, i) => out.set(r.id, base + i));
      } else {
        const low = others.reduce((m, r) => Math.min(m, r.z), Infinity);
        const base = (Number.isFinite(low) ? low : 0) - sorted.length;
        sorted.forEach((r, i) => out.set(r.id, base + i));
      }
    }
    return out;
  }

  private live(ids: readonly string[]): WallItem[] {
    return ids.map((id) => this.byId.get(id)).filter((r): r is WallItem => !!r);
  }

  /** Things moved by (dx, dy) world px ("Moved on the wall"); `front`: brought to the front in the
   * same step (a note moved comes to the front). */
  move(ids: readonly string[], dx: number, dy: number, front = false): Promise<boolean> {
    const rows = this.live(ids);
    const z = front ? this.reorder(rows, true) : null;
    return this.change(
      "Moved on the wall",
      rows.map((r) => ({ id: r.id, spot: { ...spotOf(r), x: r.x + dx, y: r.y + dy }, ...(z ? { z: z.get(r.id) } : {}) })),
    );
  }

  /** A thing's box changed ("Resized"): its width (a note's), its size, or its spot with it (a
   * handle on its left or top). */
  resize(id: string, to: Partial<WallSpot>): Promise<boolean> {
    const r = this.byId.get(id);
    if (!r) return Promise.resolve(false);
    return this.change("Resized", [{ id, spot: { ...spotOf(r), ...to } }]);
  }

  toFront(ids: readonly string[]): Promise<boolean> {
    const z = this.reorder(this.live(ids), true);
    return this.change(
      "Brought to the front",
      [...z].map(([id, v]) => ({ id, z: v })),
    );
  }

  toBack(ids: readonly string[]): Promise<boolean> {
    const z = this.reorder(this.live(ids), false);
    return this.change(
      "Sent to the back",
      [...z].map(([id, v]) => ({ id, z: v })),
    );
  }

  /** Rows tombstoned (`gone`) or brought back, as ONE step, its Undo the other way. */
  private goneStep(label: Key, ids: string[], gone: boolean): Promise<void> {
    return this.stepped(async (record) => {
      const write = (g: boolean) => this.save(ids.map((id) => ({ id, gone: g })));
      await write(gone);
      record(
        label,
        () => write(!gone),
        () => write(gone),
      );
    });
  }

  /** A new thing on a wall: a note ("Put on the wall"), words ("Words added") or a zone ("Zone
   * added"). A note already on that wall is answered as it is (no step, also when Rust answers a
   * row the list had by the time it answered: two quick calls); one that was on it before comes
   * back at its old spot. Its row (null: a note that can't go on a wall). */
  add(thing: { board: string; kind: "note"; note_id: number; spot: WallSpot } | { board: string; kind: "words" | "zone"; spot: WallSpot; body?: WallBody; z?: number }): Promise<WallItem | null> {
    return this.stepped(async (record) => {
      if (!this.mayWrite()) return null;
      if (thing.kind === "note") {
        if (!this.mayGoOn(thing.note_id)) return null;
        const live = this.noteRow(thing.board, thing.note_id);
        if (live) return live;
      }
      const patch: WallPatch = { board: thing.board, kind: thing.kind, spot: spotOf(thing.spot) };
      if (thing.kind === "note") patch.note_id = thing.note_id;
      else {
        if (thing.body) patch.body = plain(thing.body);
        if (thing.z != null) patch.z = thing.z;
      }
      const saved = await this.save([patch]);
      const [row] = saved.items;
      if (!row) return null;
      if (saved.known.has(row.id)) return this.byId.get(row.id) ?? row;
      const label: Key = thing.kind === "note" ? "Put on the wall" : thing.kind === "words" ? "Words added" : "Zone added";
      const write = (gone: boolean) => this.save([{ id: row.id, gone }]);
      record(
        label,
        () => write(true),
        () => write(false),
      );
      return row;
    });
  }

  /** Things taken off their wall ("Taken off the wall" for notes alone, else "Removed from the
   * wall"). A note's row only: the note itself is never touched. */
  async remove(ids: readonly string[]): Promise<boolean> {
    const rows = this.live(ids);
    if (!rows.length || !this.mayWrite()) return false;
    // (A picture's strokes go with it, and come back with it.)
    const strokes = rows.flatMap((r) => (r.kind === "picture" ? this.inksOf(r.id).map((k) => k.row.id) : []));
    await this.goneStep(
      rows.every((r) => r.kind === "note") ? "Taken off the wall" : "Removed from the wall",
      [...rows.map((r) => r.id), ...strokes],
      true,
    );
    return true;
  }

  /** Things copied `dx`, `dy` world px from them, as they are (their words, their look, their
   * size), above every row of their wall, their order among them kept: ONE step. `how`: "keys",
   * words and zones ("Duplicated"; Ctrl+D on the Wall, W5); "drag", words, zones and pictures
   * ("Copy made"; Alt + drag, W7), a picture's copy a new row of the same file, never a copy of
   * the file (`copy_of`). Notes are never copied. The copies (none: nothing to copy, or the walls
   * unread). */
  copy(ids: readonly string[], dx: number, dy: number, how: "keys" | "drag" = "keys"): Promise<WallItem[]> {
    return this.stepped(async (record) => {
      const rows = this.live(ids).filter((r) => r.kind === "words" || r.kind === "zone" || (how === "drag" && r.kind === "picture"));
      if (!rows.length || !this.mayWrite()) return [];
      const sorted = [...rows].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      const saved = await this.save(
        sorted.map((r): WallPatch => {
          const spot = { ...spotOf(r), x: Math.round(r.x + dx), y: Math.round(r.y + dy) };
          const body = plain({ text: r.text, style: r.style });
          return r.kind === "picture" ? { board: r.board, copy_of: r.id, spot, body } : { board: r.board, kind: r.kind as "words" | "zone", spot, body };
        }),
      );
      // (A picture's strokes come with its copy, after the rows sent: part of the step, never in the
      // answer, which is the things copied.)
      const made = saved.items.filter((r) => r.deleted_at == null && !saved.known.has(r.id));
      if (!made.some(drawn)) return [];
      const write = (gone: boolean) => this.save(made.map((r) => ({ id: r.id, gone })));
      const label: Key = how === "drag" ? "Copy made" : "Duplicated";
      record(
        label,
        () => write(true),
        () => write(false),
      );
      return made.filter(drawn);
    });
  }

  // ---- The pencil (W9) ----

  /** A stroke drawn on a picture of a wall ("Stroke drawn"), its own row: its points in the
   * picture's own frame, its colour and width (wallPencil.ts). Undo takes it off, Redo puts it
   * back. Its row (null: not a live picture of that wall, or the walls unread). */
  drawInk(board: string, on: string, ink: { points: number[]; colour: string; size: number }): Promise<WallItem | null> {
    return this.stepped(async (record) => {
      const pic = this.byId.get(on);
      if (!pic || pic.kind !== "picture" || pic.board !== board || ink.points.length < 2 || !this.mayWrite()) return null;
      const saved = await this.save([{ board, kind: "ink", spot: { ...NO_SPOT }, body: { text: null, style: { on, points: [...ink.points], colour: ink.colour, size: ink.size } } }]);
      const [row] = saved.items;
      if (!row || row.deleted_at != null) return null;
      const write = (gone: boolean) => this.save([{ id: row.id, gone }]);
      record(
        "Stroke drawn",
        () => write(true),
        () => write(false),
      );
      return row;
    });
  }

  /** Strokes erased (the eraser: a click, or a drag over them), ONE step ("Stroke erased",
   * "Strokes erased"); Undo puts them back. Whether any was. A stroke already being erased (a
   * second gesture over it before the first's answer) is left to that one: never a second step
   * whose Undo shows nothing (W9 fix round, audit L12). */
  async erase(ids: readonly string[]): Promise<boolean> {
    const live = new Set(this.inks.map((r) => r.id));
    const gone = [...new Set(ids)].filter((id) => live.has(id) && !this.erasing.has(id));
    if (!gone.length || !this.mayWrite()) return false;
    for (const id of gone) this.erasing.add(id);
    try {
      await this.goneStep(gone.length > 1 ? "Strokes erased" : "Stroke erased", gone, true);
    } finally {
      for (const id of gone) this.erasing.delete(id);
    }
    return true;
  }
  /** The strokes an `erase` is writing now. */
  private erasing = new Set<string>();

  /** Rows taken off before brought back by their ids (a note put back from a toast): "Put on the
   * wall" for notes alone. A row on the wall already is left as it is; a note's row whose note has
   * another live row there now stays off (Rust answers that one). The step names only the rows
   * that came back, so its Undo never takes off one that was on the wall before. Whether any came
   * back. */
  bringBack(ids: readonly string[]): Promise<boolean> {
    return this.stepped(async (record) => {
      const want = [...new Set(ids)].filter((id) => !this.byId.has(id));
      if (!want.length || !this.mayWrite()) return false;
      const saved = await this.save(want.map((id) => ({ id, gone: false })));
      // (Answered in the order sent: another id there is the live row Rust kept in its place.)
      const rows = saved.items.filter((r, i) => r.id === want[i] && r.deleted_at == null && !saved.known.has(r.id));
      if (!rows.length) return false;
      const back = rows.map((r) => r.id);
      const label: Key = rows.every((r) => r.kind === "note") ? "Put on the wall" : "Put back on the wall";
      const write = (gone: boolean) => this.save(back.map((id) => ({ id, gone })));
      record(
        label,
        () => write(true),
        () => write(false),
      );
      return true;
    });
  }

  /** Words changed ("Words changed"): their text, and their style when given. */
  setWords(id: string, text: string, style?: Record<string, unknown>): Promise<boolean> {
    const r = this.byId.get(id);
    if (!r || r.kind !== "words") return Promise.resolve(false);
    return this.change("Words changed", [{ id, body: { text, style: style ?? r.style } }]);
  }

  /** A zone changed ("Zone changed"): its name, and its style (its colour) when given. */
  setZone(id: string, name: string, style?: Record<string, unknown>): Promise<boolean> {
    const r = this.byId.get(id);
    if (!r || r.kind !== "zone") return Promise.resolve(false);
    return this.change("Zone changed", [{ id, body: { text: name, style: style ?? r.style } }]);
  }

  /** Things changed by one of a picture's tools (W7), ONE step named by the tool: their style
   * (`style`: the keys changed, one given null taken out, every other key kept: wallStyle
   * `withStyle`) and their box (`spot`: the fields changed). Its Undo and Redo write only the
   * fields and style keys it changed. Rows gone are left out. Whether anything was changed. */
  setStyle(tool: StyleTool, changes: readonly { id: string; style?: Record<string, unknown>; spot?: Partial<WallSpot> }[]): Promise<boolean> {
    const label: Key =
      tool === "actual"
        ? "Set to actual size"
        : tool === "rotate"
          ? "Rotated"
          : tool === "flip"
            ? "Flipped"
            : tool === "crop"
              ? "Cropped"
              : tool === "uncrop"
                ? "Whole picture back"
                : tool === "grey"
                  ? "Made grey"
                  : tool === "colour"
                    ? "Back in colour"
                    : tool === "see-through"
                      ? "See-through changed"
                      : tool === "pack"
                        ? "Packed"
                        : tool === "align"
                          ? "Aligned"
                          : "Picture reset";
    const out: ({ id: string } & Groups)[] = [];
    for (const c of changes) {
      const r = this.byId.get(c.id);
      if (!r) continue;
      const g: { id: string } & Groups = { id: r.id };
      if (c.spot) g.spot = { ...spotOf(r), ...c.spot };
      if (c.style) g.body = { text: r.text, style: withStyle(r.style, c.style) };
      out.push(g);
    }
    return this.change(label, out);
  }

  // ---- Words and zones typed in place (W2a) ----

  /** Words typed in place, ended (Enter, Esc, a click away; wallLoose `endWords`): new ones put on
   * the wall with what was typed, ONE step ("Words added"), and left empty, nothing at all: no
   * row, no step (they never were); ones there changed ("Words changed"), and emptied, removed
   * ("Removed from the wall": Undo brings them back). `style`: the row's whole style, the kind
   * and size picked in it. The row now (null: none, or gone). */
  async endWords(board: string, was: { id: string | null; text: string; style: Record<string, unknown> }, spot: WallSpot, text: string, style: Record<string, unknown>): Promise<WallItem | null> {
    const end = endWords({ id: was.id, text: was.text, style: wordsStyle(was.style) }, text, wordsStyle(style));
    if (end.do === "nothing") return was.id ? (this.byId.get(was.id) ?? null) : null;
    if (end.do === "add") return this.add({ board, kind: "words", spot, body: { text: end.text, style } });
    if (end.do === "remove") {
      await this.remove([was.id!]);
      return null;
    }
    await this.setWords(was.id!, end.text, style);
    return this.byId.get(was.id!) ?? null;
  }

  /** A zone named in place, ended: a new one put on the wall, named or not, ONE step ("Zone
   * added": drawn, it is there); one there renamed or its colour changed ("Zone changed"). */
  async endZone(board: string, was: { id: string | null; text: string; style: Record<string, unknown> }, spot: WallSpot, name: string, style: Record<string, unknown>): Promise<WallItem | null> {
    const text = typed(name).replace(/\s*\n\s*/g, " ").trim();
    if (was.id == null) return this.add({ board, kind: "zone", spot, body: { text, style } });
    if (text !== (was.text ?? "") || !sameValue(style, was.style)) await this.setZone(was.id, text, style);
    return this.byId.get(was.id) ?? null;
  }

  /** Text pasted on a wall (nothing being typed in): plain words, centred on `at` (the view's
   * middle), or where `place` puts a box their size (free room in the view: WallView), ONE step
   * ("Words added"). A link stays its words: nothing is ever fetched. The row (null: nothing to
   * put). */
  async pasteWords(board: string, text: string, at: { x: number; y: number }, place?: (size: { w: number; h: number }) => { x: number; y: number }): Promise<WallItem | null> {
    const p = pastedWords(text);
    if (!p) return null;
    const box = wordsGuess({ x: 0, y: 0, w: p.w, text: p.text, style: { ...p.style } });
    const top = place ? place({ w: box.w, h: box.h }) : { x: at.x - box.w / 2, y: at.y - box.h / 2 };
    const spot: WallSpot = { x: Math.round(top.x), y: Math.round(top.y), w: p.w, h: 0, rotation: 0 };
    return this.add({ board, kind: "words", spot, body: { text: p.text, style: { ...p.style } } });
  }

  // ---- Threads ----

  /** A thread drawn between two things of a wall ("Thread drawn"): "then" (an arrow) between two
   * notes unless said, else "line" (only two notes can be "then": Rust refuses the rest). `bend`:
   * the sides it was drawn by, when both were chosen (wallThreads.ts). */
  link(board: string, from: string, to: string, kind?: WallLinkKind, bend: Record<string, unknown> = {}): Promise<WallLink | null> {
    return this.stepped(async (record) => {
      const a = this.byId.get(from);
      const b = this.byId.get(to);
      if (!a || !b || a.id === b.id || a.board !== board || b.board !== board || !this.mayWrite()) return null;
      const notes = a.kind === "note" && b.kind === "note";
      const body: LinkBody = { kind: kind ?? (notes ? "then" : "line"), label: "", remind: false, bend: { ...bend } };
      if (body.kind === "then" && !notes) return null;
      const [l] = (await this.save([], [{ board, from_item: from, to_item: to, body }])).links;
      if (!l) return null;
      const write = (gone: boolean) => this.save([], [{ id: l.id, gone }]);
      record(
        "Thread drawn",
        () => write(true),
        () => write(false),
      );
      return l;
    });
  }

  /** Threads removed ("Thread removed"). */
  unlink(ids: readonly string[]): Promise<boolean> {
    return this.stepped(async (record) => {
      const live = ids.filter((id) => this.links.some((l) => l.id === id));
      if (!live.length || !this.mayWrite()) return false;
      const write = (gone: boolean) =>
        this.save(
          [],
          live.map((id) => ({ id, gone })),
        );
      await write(true);
      record(
        "Thread removed",
        () => write(false),
        () => write(true),
      );
      return true;
    });
  }

  /** A thread changed ("Thread changed"): its kind, its word, "Remind me when it's next", its
   * bend. Undo puts back only what this changed. */
  setLink(id: string, to: Partial<LinkBody>): Promise<boolean> {
    return this.stepped(async (record) => {
      const l = this.links.find((x) => x.id === id);
      if (!l) return false;
      const before = plain(linkBodyOf(l));
      const after = plain({ ...linkBodyOf(l), ...to });
      // (Only a thread between two notes may say what comes next: Rust refuses the rest.)
      if (after.kind === "then" && !(this.byId.get(l.from_item)?.kind === "note" && this.byId.get(l.to_item)?.kind === "note")) return false;
      if (sameValue(before, after) || !this.mayWrite()) return false;
      await this.save([], [{ id, body: after }]);
      const keys = changedKeys(before, after);
      const again = (want: LinkBody) => {
        const now = this.links.find((x) => x.id === id);
        if (!now) return this.save([]);
        const body = withFields(linkBodyOf(now), want, keys);
        return sameValue(body, linkBodyOf(now)) ? this.save([]) : this.save([], [{ id, body }]);
      };
      record(
        "Thread changed",
        () => again(before),
        () => again(after),
      );
      return true;
    });
  }

  // ---- Pictures ----

  /** Pictures put on a wall, each centred on its spot (world px): pasted ones as bytes, dropped
   * ones by their file (never a URL: a path of this computer). One too big (over 40 MB) or
   * refused is said, the others still come in; those that did are ONE step ("Picture added" /
   * "Pictures added"). `row`: laid left to right in a row centred there, their tops lined up
   * (wallPics `rowCentres`), once Rust has said their sizes: written before they show, no part of
   * the step (its Undo takes them off, its Redo brings them back where they were laid). With `free`,
   * the row's centre is found from its size once it is known (free room in view, as the Picture
   * tool's and a paste's away from the pointer are; W2b fix round, OWNER-1), and one picture is
   * moved there too. Their rows. Counted as a change under way until its step is recorded
   * (`WallHost.track`): an Undo pressed while the pictures are still coming in waits for them and
   * takes them back, never the step before (1.5.0 audit C2, F1). */
  addPictures(board: string, list: readonly { source: Blob | string; x?: number; y?: number }[], row?: { x: number; y: number; free?: (size: { w: number; h: number }) => { x: number; y: number } }): Promise<WallItem[]> {
    const go = this.stepped((record) => this.addPicturesNow(board, list, row, record));
    return this.host?.track ? this.host.track(go) : go;
  }
  private async addPicturesNow(board: string, list: readonly { source: Blob | string; x?: number; y?: number }[], row: { x: number; y: number; free?: (size: { w: number; h: number }) => { x: number; y: number } } | undefined, record: RecordStep): Promise<WallItem[]> {
    const host = this.need();
    if (!list.length || !this.mayWrite()) return [];
    const fit = list.filter((p) => typeof p.source === "string" || p.source.size <= PICTURE_MAX);
    if (fit.length < list.length) host.showToast(tooBig, undefined, 8000);
    let rows: WallItem[] = [];
    for (const p of fit) {
      const x = p.x ?? row?.x ?? 0;
      const y = p.y ?? row?.y ?? 0;
      try {
        if (typeof p.source === "string") rows.push(await host.backend.wallAddPictureFile(p.source, board, x, y));
        else {
          const ext = (p.source.type.split("/")[1] || "png").replace("jpeg", "jpg");
          rows.push(await host.backend.wallSavePicture(new Uint8Array(await p.source.arrayBuffer()), board, x, y, ext));
        }
      } catch (e) {
        host.showToast(String(e), undefined, 8000);
      }
    }
    if (!rows.length) return [];
    // (Their ladders noted: the row write below answers without them.)
    rows = this.withLadders(rows);
    if (row && (rows.length > 1 || row.free)) {
      const sizes = rows.map((r) => ({ w: r.w, h: r.h }));
      const centre = row.free ? row.free({ w: sizes.reduce((s, b) => s + b.w, 0) + ROW_GAP * (sizes.length - 1), h: Math.max(...sizes.map((b) => b.h)) }) : row;
      const at = rowCentres(sizes, centre);
      const patches: WallPatch[] = rows.flatMap((r, i) => {
        const spot = { ...spotOf(r), x: Math.round(at[i].x - r.w / 2), y: Math.round(at[i].y - r.h / 2) };
        return spot.x === r.x && spot.y === r.y ? [] : [{ id: r.id, spot }];
      });
      // (Refused: they stay where Rust put them, one over the other, still there and still one
      // step.)
      const laid = patches.length ? await this.send(patches, []).catch(() => null) : null;
      if (laid) {
        const by = new Map(laid.items.map((r) => [r.id, r]));
        rows = this.withLadders(rows.map((r) => by.get(r.id) ?? r));
      }
    }
    this.take({ items: rows, links: [] });
    const ids = rows.map((r) => r.id);
    const write = (gone: boolean) => this.save(ids.map((id) => ({ id, gone })));
    record(
      rows.length > 1 ? "Pictures added" : "Picture added",
      () => write(true),
      () => write(false),
    );
    return rows;
  }

  /** Who is told of a picture going between a note and a wall, just before the lists change (the
   * Wall showing flies it there: WallView; W2b fix round, audit M5). */
  private flights = new Set<(m: PictureMove) => void>();
  /** `f` told of each picture put in a note or taken out of one, until the answer is called. */
  onFlight(f: (m: PictureMove) => void): () => void {
    this.flights.add(f);
    return () => void this.flights.delete(f);
  }
  private fly(m: PictureMove) {
    for (const f of this.flights) {
      try {
        f(m);
      } catch {
        // (Its motion only: the change goes on.)
      }
    }
  }

  /** A note's picture as it came in (from a wall row now tombstoned): in the notes' pictures (at
   * `at`, where it was, for an Undo), the viewer told, its thumb made when it has none. */
  private pinned(wallId: string, pic: Picture, at = -1) {
    const host = this.need();
    this.fly({ to: "note", wallId, noteId: pic.note_id, pictureId: pic.id, path: pic.path });
    this.items = this.items.filter((r) => r.id !== wallId);
    const rest = host.pictures.filter((p) => p.id !== pic.id);
    const i = at < 0 ? rest.length : Math.min(at, rest.length);
    host.pictures = [...rest.slice(0, i), pic, ...rest.slice(i)];
    host.picturesChanged?.(pic, null);
    thumbs.soon(host.backend, pic);
  }

  /** A note's picture gone out onto a wall (`saved`: its row, then the strokes it had before it
   * went into a note, now on it and on its wall, whichever wall they were drawn on: W9 fix round,
   * tie round; kept by id, so a stroke's board changes with it here too): out of the notes'
   * pictures, the viewer told. Its row, and where it was among them. */
  private unpinned(pictureId: number, saved: WallSaved): { row: WallItem; at: number } {
    const host = this.need();
    const row = saved.items[0];
    const was = host.pictures.find((p) => p.id === pictureId);
    if (was) this.fly({ to: "wall", wallId: row.id, noteId: was.note_id, pictureId, path: was.path });
    this.take({ items: saved.items, links: [] });
    const at = host.pictures.findIndex((p) => p.id === pictureId);
    host.pictures = host.pictures.filter((p) => p.id !== pictureId);
    host.picturesChanged?.(null, pictureId);
    return { row, at };
  }

  /** A wall's picture put in a note ("Put in the note"): the same file, the note's last picture;
   * its row leaves the wall. Undo takes it out to that same row at its old spot, Redo puts back
   * that same picture. The note's picture (null: not a picture of a wall, or no such note). */
  pin(wallId: string, noteId: number): Promise<Picture | null> {
    return this.stepped(async (record) => {
      const host = this.need();
      const row = this.byId.get(wallId);
      if (!row || row.kind !== "picture" || inMemory(noteId) || !host.notes.some((n) => n.id === noteId) || !this.mayWrite()) return null;
      const { board } = row;
      const spot = spotOf(row);
      let pic = await host.backend.wallPin(wallId, noteId);
      this.pinned(wallId, pic);
      record(
        "Put in the note",
        kept(async () => {
          this.unpinned(pic.id, await host.backend.wallUnpin(pic.id, board, spot.x + spot.w / 2, spot.y + spot.h / 2, spot.w, wallId));
        }),
        kept(async () => {
          pic = await host.backend.wallPin(wallId, noteId, pic);
          this.pinned(wallId, pic);
        }),
      );
      return pic;
    });
  }

  /** A note's picture taken out onto a wall ("Taken out of the note"), centred on x, y, `w` wide:
   * the same file. Undo puts that same picture back in its note (its id, its order, its line),
   * Redo takes it out to that same row. The wall's row (null: no such picture). */
  unpin(pictureId: number, board: string, x: number, y: number, w: number): Promise<WallItem | null> {
    return this.stepped(async (record) => {
      const host = this.need();
      const found = host.pictures.find((p) => p.id === pictureId);
      if (!found || inMemory(found.note_id) || inMemory(found.item_id) || !this.mayWrite()) return null;
      const snap = plain(found);
      let { row, at } = this.unpinned(pictureId, await host.backend.wallUnpin(pictureId, board, x, y, w));
      record(
        "Taken out of the note",
        kept(async () => {
          const pic = await host.backend.wallPin(row.id, snap.note_id, snap);
          this.pinned(row.id, pic, at);
        }),
        kept(async () => {
          ({ row, at } = this.unpinned(pictureId, await host.backend.wallUnpin(pictureId, board, x, y, w, row.id)));
        }),
      );
      return row;
    });
  }

  // ---- A note's moves between boards (audit M4) ----
  // A note moved to another board leaves its old board's wall: its row there is tombstoned (so a
  // wall never keeps a note as a visitor just because it moved away), inside the move's own Undo
  // step: the move's do and Redo `run`, its Undo `back`, around the note's own write (store
  // `setNoteBoard`, `moveNoteTo`'s other space, `setNoteSpace`; the Undo of a board delete). On the
  // board it goes to, a row it had there as a visitor is simply at home now (nothing written), and
  // the row it had there as at home, taken off by a move this session, comes back at its own spot
  // (W1c fix round, audit L3: never a spot worked out there, then a jump to the old one).
  // Its Undo also takes off the new board's wall a row written there for it since the move (the
  // Wall opened meanwhile gave it one), so it never stays there as a visitor; its Redo brings that
  // row back.
  //
  // `run` and `back` change the lists at once, before anything is written (W1c fix round, audit
  // M1): the store calls them in the same tick as the note's own change on the page, so no frame
  // ever draws the note at home on a wall without its row there. A spot kept for it (never
  // written) on the wall it arrives at goes: it arrives there afresh. The one kept on the wall it
  // leaves stays, so its way back finds it where it was drawn (W1c extra round, audit L5: it came
  // back at the far right, and was counted as arriving).
  //
  // A refused write puts back the lists and everything `run` or `back` noted (`left`, `made`,
  // `leftRows`, the spots kept), so trying again does all of it (W1c extra round, audit M1: the
  // second try brought nothing back).

  /** A note moved from one wall's board to another's (keys): what its walls do with it. */
  noteMoved(note: Pick<Note, "id">, from: string | null, to: string | null): Also {
    return this.notesMoved([{ id: note.id, from, to }]);
  }

  /** The rows a note's move took off a wall this session (by `board|note`), whole as they were:
   * moved back there, it finds its own again. Not drawn from: a plain map. */
  private leftRows = new Map<string, WallItem>();

  /** A note about to be let go on a wall (carried there from the Inbox), and the spot it was let go
   * at: that is where it lands, also when a row it had there before comes back. (Not drawn from.) */
  private landing: { board: string; id: number; spot: WallSpot } | null = null;
  /** The note `id`, let go on `board`'s wall at `spot`: the move that follows puts it there (null:
   * let go somewhere else). */
  landsAt(board: string, id: number, spot: WallSpot | null) {
    this.landing = spot && { board, id, spot: spotOf(spot) };
  }
  /** Where it was let go on that wall (undefined: it wasn't). */
  landingOf(board: string, id: number): WallSpot | undefined {
    return this.landing?.board === board && this.landing.id === id ? this.landing.spot : undefined;
  }
  /** It is there now: its row written with any the wall still needs, at that spot even when Rust
   * brought back one it had at another (no step: the move's own takes it away again). */
  async landed(board: string, id: number): Promise<void> {
    const spot = this.landingOf(board, id);
    this.landing = null;
    await this.settle(board);
    const r = spot && this.noteRow(board, id);
    if (r && (r.x !== spot.x || r.y !== spot.y) && this.mayWrite(true)) await this.save([{ id: r.id, spot: { ...spotOf(r), x: spot.x, y: spot.y } }]);
  }

  /** Notes moved between boards, as one write each way. `stays`: a note's row on `from` that is
   * left there (a visitor's row it had on that wall before it came to be at home there: a board
   * delete's notes on the main board). Null: no wall (it waits in the Inbox). A board's own page
   * put on its own wall stays there wherever its card goes. */
  notesMoved(moves: readonly { id: number; from: string | null; to: string | null; stays?: string | null }[]): Also {
    const wallOf = (key: string | null, id: number) => (key == null || this.isOwnPage(key, { id }) ? NO_WALL : key);
    const list = moves.map((m) => ({ ...m, from: wallOf(m.from, m.id), to: wallOf(m.to, m.id) })).filter((m) => m.from !== m.to);
    if (!list.length) return NOTHING_ALSO;
    /** The rows `run` took off `from` (brought back by `back`), and the rows `back` took off `to`
     * (brought back by the next `run`), whole as they were. */
    const left = new Map<number, WallItem>();
    const made = new Map<number, WallItem>();
    /** The rows each note had on `to` as the move was first made (visitor rows: never taken off). */
    let had: Map<number, string | null> | null = null;
    /** One way's rows written; refused, what it noted put back as it was. */
    const write = (log: Undo, off: WallItem[], on: WallItem[]) =>
      this.shift(off, on).catch((e: unknown) => {
        for (const u of log.reverse()) u();
        throw e;
      });
    const run = () => {
      const log: Undo = [];
      if (!had) {
        had = new Map(list.map((m) => [m.id, this.noteRow(m.to, m.id)?.id ?? null]));
        log.push(() => (had = null));
      }
      const off: WallItem[] = [];
      const on: WallItem[] = [];
      for (const m of list) {
        this.dropKept(log, m.id, m.to);
        const r = this.noteRow(m.from, m.id);
        if (r && r.id !== m.stays) {
          changeIn(log, left, m.id, r);
          changeIn(log, this.leftRows, `${m.from}|${m.id}`, r);
          off.push(r);
        } else changeIn(log, left, m.id);
        const again = made.get(m.id) ?? this.leftRows.get(`${m.to}|${m.id}`);
        if (again && !this.byId.has(again.id) && !this.noteRow(m.to, m.id)) {
          const at = this.landingOf(m.to, m.id);
          on.push(at ? { ...again, x: at.x, y: at.y } : again);
          changeIn(log, this.leftRows, `${m.to}|${m.id}`);
        }
        changeIn(log, made, m.id);
      }
      return write(log, off, on);
    };
    const back = () => {
      const log: Undo = [];
      const off: WallItem[] = [];
      const on: WallItem[] = [];
      for (const m of list) {
        this.dropKept(log, m.id, m.to);
        const now = this.noteRow(m.to, m.id);
        if (now && now.id !== had?.get(m.id)) {
          changeIn(log, made, m.id, now);
          off.push(now);
        }
        const r = left.get(m.id);
        if (r && !this.byId.has(r.id) && !this.noteRow(m.from, m.id)) {
          on.push(r);
          changeIn(log, this.leftRows, `${m.from}|${m.id}`);
        }
        changeIn(log, left, m.id);
      }
      return write(log, off, on);
    };
    return { run, back };
  }

  /** A note's spot kept on a wall (never written) let go, noted in `log`. */
  private dropKept(log: Undo, noteId: number, board: string) {
    const k = this.kept.get(board);
    if (k?.has(noteId)) changeIn(log, k, noteId);
  }

  /** Rows a note's move takes off their wall (`off`) and brings back (`on`, whole as they were),
   * in the lists at once (the same tick as the note's own change), then written. A refusal puts
   * the lists back as they were and throws. While the walls can't be read, nothing is written:
   * the change is held and written at the next read (`held`; W1c fix round, audit L2: never an
   * old home row left live to show its note there as a visitor for good). */
  private async shift(off: readonly WallItem[], on: readonly WallItem[]): Promise<void> {
    if (!off.length && !on.length) return;
    const was = this.byId;
    const drop = new Set(off.map((r) => r.id));
    const added = on.filter((r) => !was.has(r.id));
    this.items = [...this.items.filter((r) => !drop.has(r.id)), ...added];
    try {
      if (!this.wallsRead) {
        await this.hold([...off.map((row) => ({ id: row.id, gone: true, row })), ...added.map((row) => ({ id: row.id, gone: false, row }))]);
        return;
      }
      const saved = await this.save([...off.map((r) => ({ id: r.id, gone: true })), ...added.map((r) => ({ id: r.id, gone: false, ...(r.note_id != null && this.landingOf(r.board, r.note_id) ? { spot: spotOf(r) } : {}) }))]);
      // (Answered in the order sent: another id there is the live row Rust kept in its place, so
      // the one brought back here goes.)
      const stray = new Set(added.filter((r, i) => saved.items[off.length + i]?.id !== r.id).map((r) => r.id));
      if (stray.size) this.items = this.items.filter((r) => !stray.has(r.id));
    } catch (e) {
      const now = new Set(this.items.map((r) => r.id));
      const undo = new Set(added.map((r) => r.id));
      this.items = [...this.items.filter((r) => !undo.has(r.id)), ...off.filter((r) => !now.has(r.id))];
      throw e;
    }
  }

  /** The note moves' wall changes made while the walls couldn't be read (by row id: taken off or
   * brought back, with the row whole when this session has it), written at the next read. A
   * change and its opposite cancel out. Kept in the notes file as well (`wall_held`: row id →
   * taken off), so a restart, the very way out the Wall offers, never loses them; and read again
   * from the file at the start and after a restore (`load`'s `file`), so the changes held for one
   * file are never written onto another, a backup restored over it (W1c extra round, audit M2).
   * Not drawn from: a plain map. */
  private held = new Map<string, Held>();

  /** Changes held, in the file first: refused there, thrown, and nothing is held. */
  private async hold(changes: readonly Held[]) {
    const was = this.held;
    const next = new Map(was);
    for (const c of changes) {
      const h = next.get(c.id);
      if (h && h.gone !== c.gone) next.delete(c.id);
      else next.set(c.id, c);
    }
    this.held = next;
    try {
      await this.need().setSetting("wall_held", heldSetting(next));
    } catch (e) {
      if (this.held === next) this.held = was;
      throw e;
    }
  }

  /** The rows as read (`load`), with the changes held while the walls couldn't be read applied
   * (a row this session has whole is in the list at once; one known only by its id, after a
   * restart, comes with the write's answer), then written: `writeHeld`. */
  private withHeld(items: WallItem[]): WallItem[] {
    const held = this.held;
    if (!held.size) return items;
    const live = new Set(items.map((r) => r.id));
    const gone = [...held.values()].filter((h) => h.gone && live.has(h.id));
    const back = [...held.values()].filter((h) => !h.gone && !live.has(h.id));
    // (Never two live rows for one note: Rust keeps the live one, and answers it.)
    const shown = back.flatMap((h) => (h.row && !items.some((r) => r.kind === "note" && r.board === h.row!.board && r.note_id === h.row!.note_id) ? [h.row] : []));
    const out = new Set(gone.map((h) => h.id));
    const removed = items.filter((r) => out.has(r.id));
    const patches: WallPatch[] = [...gone.map((h) => ({ id: h.id, gone: true })), ...back.map((h) => ({ id: h.id, gone: false }))];
    queueMicrotask(() => void this.writeHeld(held, patches, removed, shown));
    return out.size || shown.length ? [...items.filter((r) => !out.has(r.id)), ...shown] : items;
  }

  /** The changes held written (none left to write: only let go), then let go, here and in the
   * file. Refused: the list as the file has it, the changes kept for the next read (at the next
   * start at the latest), and said: never lost without a word. */
  private async writeHeld(held: ReadonlyMap<string, Held>, patches: WallPatch[], removed: readonly WallItem[], shown: readonly WallItem[]) {
    const host = this.need();
    try {
      await this.save(patches);
    } catch (e) {
      const now = new Set(this.items.map((r) => r.id));
      const off = new Set(shown.map((r) => r.id));
      this.items = [...this.items.filter((r) => !off.has(r.id)), ...removed.filter((r) => !now.has(r.id))];
      const error = String(e);
      host.showToast(() => t("Changes to the walls made while they couldn’t be read weren’t saved ({error}). Dobo will try again at the next start.", { error }), undefined, 10_000);
      return;
    }
    const left = new Map([...this.held].filter(([id, h]) => held.get(id) !== h));
    this.held = left;
    // (A refusal here is said by the write's guard, backend.ts `guardWrites`. Left in the file,
    // the next start skips each change that is as it says already: written, nothing is again.)
    await host.setSetting("wall_held", heldSetting(left)).catch(() => {});
  }

  /** A note deleted: its rows stay as they are, hidden with it (a wall draws only the notes there),
   * so its Undo finds them as they were; Rust's `prune` tidies them at the next start. Nothing to
   * write. */
  forget(_note: Pick<Note, "id">): Also {
    return NOTHING_ALSO;
  }
}

/** The groups of a row one change can make. */
interface Groups {
  spot?: WallSpot;
  z?: number;
  body?: WallBody;
}

export const wall = new Wall();
