// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import type { PageInfo } from "./writing/types";
export type Space = "work" | "personal";
export type SpaceView = Space | "all";
export type Kind = "task" | "idea";
export type PaletteName = "soft" | "vivid" | "custom";
export type Alarm = "reminder" | "deadline" | "off";
export type RingState = "" | "early" | "ringing" | "check" | "on_it" | "snoozed" | "passed";
export type PresetName = "gentle" | "normal" | "insistent" | "custom";

export interface Note {
  id: number;
  title: string;
  space: Space;
  palette: PaletteName;
  /** The colour's name in its palette, or the slot number ("0"–"9") for custom. */
  color: string;
  sort: number;
  archived: boolean;
  created_at: number;
  /** Covers two columns of the board. */
  wide: boolean;
  /** Folded down to its title. */
  folded: boolean;
  paper: Paper;
  /** Its card's colour, the whole card's ground: "" (or none, an older Dobo's): the paper's own;
   * else "palette:key" ("vivid:Coral", "custom:3"), as `palette` and `color` name the dot's. */
  ground?: string;
  /** When it went into the archive (ms; set by the backend, null when not archived or archived
   * before the archive kept the time). */
  archived_at?: number | null;
  /** Its done tasks show after the open ones (else where they are: the default). */
  done_last?: boolean;
  /** The board it is on (a `Place`); null: its space's main board. Kept while archived. */
  board_id?: number | null;
}

/** A thing's lasting address and marks (src-tauri/src/things.rs): the vault's foundation. A note
 * or a board has one once something needs it (the Trash, its page, a link to it). */
export interface Thing {
  address: string;
  note_id: number | null;
  place_id: number | null;
  waiting: boolean;
  /** "trash", "archive" or "gone" (a board deleted for good, dropped at the next start); null: not
   * put away; another value is a newer Dobo's. */
  away: string | null;
  /** When it was put away, on the Trash's clock (`TrashClock.at`). */
  away_at: number | null;
  /** JSON. A note in the Trash: how it was before (things.rs `Was`: `archived`, deleted from the
   * Archive, goes back there). */
  away_with: string | null;
  last_name: string;
  last_space: string;
}

/** The Trash's clock (things.rs `Clock`), kept in the settings as `trash_clock`. */
export interface TrashClock {
  at: number;
  seen: number;
}

export type PlaceKind = "board" | "folder";

/** A board (it holds notes) or a folder (it holds boards and folders, never notes), in a space
 * (src-tauri/src/places.rs). A space's main board isn't one: a note whose `board_id` is null is
 * on it. */
export interface Place {
  id: number;
  /** Always its folder's. */
  space: Space;
  kind: PlaceKind;
  /** The folder it is in (null: its space's top level). */
  parent_id: number | null;
  name: string;
  /** Its order among its siblings of its own kind (a folder shows its boards first, then its
   * folders, each by this). */
  sort: number;
  created_at: number;
}

/** What deleting a place changed, for its Undo (places.rs `Deleted`): the place as it was, the
 * other places it changed as they were, the notes it held (now on the main board). */
export interface DeletedPlace {
  place: Place;
  moved: Place[];
  /** The notes it held (a board's), now on the board `to` (none: the main one). */
  notes: number[];
  to?: number;
  /** The address the board shared with its own note, a plain one now. */
  own?: string;
  /** What each of `moved` was called by the delete: one renamed since keeps its name. */
  names?: string[];
  /** The kinds that named the board. */
  kinds?: string[];
}

export type Paper = "plain" | "ruled" | "grid" | "antique";

export type Ends = { kind: "never" } | { kind: "after"; count: number } | { kind: "on"; date: number };

export interface Repeat {
  freq: "day" | "weekday" | "week" | "month";
  /** Every N days / weeks / months. */
  interval: number;
  /** For "week": 0 = Sunday … 6 = Saturday. */
  days?: number[];
  /** For "month": the day of the month. */
  monthday?: number | null;
  ends: Ends;
  /** Occurrences already done. */
  done?: number;
  /** Its own time of day ("02:30"), set by the backend from the time it is given: every
   * occurrence is at that time, also after the clocks change. */
  at?: string;
  /** Set by the backend while the task is ticked and already at its next occurrence (it is a
   * to-do again on that day): what unticking gives back, the occurrence ticked and the count
   * before. */
  ticked?: { due: number; done: number };
}

/** One time a repeating task was done (its history; src-tauri/src/db.rs `Done`). */
export interface Done {
  id: number;
  item_id: number;
  /** The occurrence that was done (null: a repeat without a time). */
  due_at: number | null;
  done_at: number;
}

export interface Rhythm {
  /** First ring, minutes before the time (0: none). */
  start: number;
  /** More rings, minutes before. */
  pre: number[];
  /** After the time, minutes between rings. */
  every: number;
  /** Stop after this many unanswered rings. */
  max: number;
  /** After "I'm on it", minutes until "Is it really done?". */
  checkin: number;
  /** After "Not yet", minutes until asking again. */
  notyet: number;
}

export type RhythmChoice = { preset: Exclude<PresetName, "custom"> } | ({ preset: "custom" } & Rhythm);

export interface LinkPreview {
  url: string;
  title: string;
  site: string;
  /** Local file of the page's picture. */
  image: string | null;
}

export interface Item {
  id: number;
  note_id: number;
  kind: Kind;
  text: string;
  /** Milliseconds since 1970. */
  due_at: number | null;
  done_at: number | null;
  sort: number;
  created_at: number;
  /** A step under a task (or the first step of an idea). */
  parent_id: number | null;
  alarm: Alarm;
  rhythm: RhythmChoice | null;
  link: LinkPreview | null;
  /** A file on this computer. */
  file: string | null;
  repeat: Repeat | null;
  // Written by the reminder clock.
  ring_state: RingState;
  rings: number;
  last_ring_at: number | null;
  snooze_until: number | null;
  on_it_at: number | null;
  check_at: number | null;
}

export interface Picture {
  id: number;
  note_id: number;
  /** Set when it belongs to one line (dumped with it). */
  item_id: number | null;
  path: string;
  sort: number;
  created_at: number;
  /** Its board-size copy, when it has one (thumbs.svelte.ts). */
  thumb?: Thumb;
}

/** A picture's board-size copy (thumbs.rs): its file, its size in pixels. */
export interface Thumb {
  path: string;
  w: number;
  h: number;
}

export interface Everything {
  notes: Note[];
  items: Item[];
  pictures: Picture[];
  settings: Record<string, unknown>;
  /** Repeating tasks' history (older previews' saved boards have none). */
  done_log?: Done[];
  /** Boards and folders (older previews' saved boards have none). */
  places?: Place[];
  /** The walls' rows and threads, live rows only (wall.rs; older previews' saved boards have
   * none). */
  wall_items?: WallItem[];
  wall_links?: WallLink[];
  /** false: the walls couldn't be read (the two lists are empty): the rows the page has are kept
   * and nothing the threads decide is pruned. Absent (older previews): read. */
  walls_read?: boolean;
  /** false: the boards and folders couldn't be read (`places` is empty): nothing they decide is
   * pruned (the Wall's sides and cameras, the Calendar's filters). Absent (older previews): read. */
  places_read?: boolean;
  /** Things' marks (things.rs): which notes are in the Trash. Absent (older previews): none. */
  things?: Thing[];
  /** The pages written in (pages.rs): never their writing, which a page asks for as it opens.
   * Absent (older previews): none. */
  pages?: PageInfo[];
  /** Kinds and their details (kinds.rs), removed ones too (`gone_at`: typing a removed one's name
   * brings it back), what is pinned or opened lately, and the lines' links. Never a detail's
   * value. Absent (older previews): none. */
  kinds?: ThingKind[];
  fields?: ThingField[];
  marks?: ThingMark[];
  line_links?: LineLink[];
  /** Where pictures and files are kept (filesplace.rs). Absent (older previews): the data folder. */
  files_place?: FilesPlace;
}

// ---- Writing on notes (src-tauri/src/pages.rs, search.rs, filesplace.rs; a page's own saved form
// is src/lib/writing/types.ts) ----

export type { PageInfo } from "./writing/types";

/** A page as the door gives it, writing and all (`page_read`): its doc is the saved JSON, as text. */
export interface PageRead {
  address: string;
  note: number;
  format: number;
  rev: number;
  doc: string;
}

/** The door's answer to a save (`page_save`): kept (rev = the base + 1), or refused, with what is
 * saved now when there is one. A refusal is an answer, never an error: the page keeps what was
 * typed under "Not saved". stale: saved meanwhile elsewhere (a restore); newer: a newer Dobo's
 * format; too-big: over 4 MB; gone: its note isn't there any more. */
export type SaveAnswer = { ok: true; info: PageInfo } | { ok: false; why: "stale" | "newer" | "too-big" | "gone"; saved: PageRead | null };

/** The same for a board's page (`page_save_place`): `made`, the board's own note when this very
 * save made it. */
export type PlaceSaveAnswer = SaveAnswer & { made?: PlaceMade };

/** A picture or a file Rust kept for the writing, named by the SHA-256 of its bytes. */
export interface StoredFile {
  /** `<sha256 hex>.<ext>` (writing/types.ts STORED_NAME). */
  name: string;
  size: number;
  w: number | null;
  h: number | null;
  /** "png", "jpg"..., "pdf"... */
  kind: string;
  /** Its name as it came (files only). */
  filename: string;
}

/** Words found in the writing (`search_writing`): live pages first, then the Archive, then the Trash. */
export interface WritingHit {
  note: number;
  address: string;
  /** The block they're in (its id): the page opens there. */
  block: string;
  snippet: string;
  /** The words found, as [start, end) character ranges of `snippet`. */
  marks: [number, number][];
  away: "" | "archive" | "trash";
}

/** Where pictures and files are kept (D16): the data folder by default, or a folder chosen. */
export interface FilesPlace {
  /** The root of pictures, previews, backgrounds and page-pictures. */
  path: string;
  default: boolean;
  /** false: its drive isn't connected (what's on it shows again when it's back). */
  reachable: boolean;
  /** `copies`: the folder they are in keeps them all (another Dobo may need them). */
  moving: null | { done: number; total: number; bytes_done: number; bytes_total: number; to: string; copies?: boolean };
  /** Files kept on this PC while the drive is away, waiting to move over. */
  waiting: number;
  /** A move that stopped and waits (null: none, or it runs: `moving`). `why`: "away" (a folder it
   * moves from or to isn't connected: it carries on once it is back), else what went wrong (Try
   * again: `filesPlaceRetry`; Cancel, `filesPlaceCancel`: while "away", or not `switched`). */
  stuck: null | { to: string; why: string; switched: boolean };
  /** Not reachable though the folder chosen is there: its "Dobo" folder isn't this Dobo's (no
   * mark, or another Dobo's): another drive under the same letter, or the folder deleted by hand.
   * Plug the right one in, or forget it (`filesPlaceForget`). */
  lost: boolean;
  /** The folder chosen hasn't answered yet since the start (a share, a drive asleep): not
   * reachable until it does. */
  looking?: boolean;
}

// ---- The vault (src-tauri/src/vault.rs, links.rs, kinds.rs, calc.rs, export.rs) ----

/** Something the vault can name: a note, a board, or an address given before. */
export type Ref = { note: number } | { place: number } | { address: string };

/** Where notes go (`set_home`): a board, a space's main board, waiting in its Inbox, or (a board's
 * own note) at home, its card on no board. */
export type Home = { at: "board"; board: number } | { at: "main"; space: Space } | { at: "inbox"; space: Space } | { at: "home" };

/** Why a change of the vault wasn't made: an answer, never an error. `names`: what its words name. */
export type VaultWhy =
  | "restored"
  | "gone"
  | "inbox"
  | "newer"
  | "name"
  | "folder"
  | "away"
  | "round"
  | "unread"
  | "type"
  | "limit"
  | "stale"
  | "too-big"
  | "full"
  | "not-writable"
  | "id"
  | "not-yet";
export type VaultAnswer<T> = ({ ok: true } & T) | { ok: false; why: VaultWhy; names: string[] };

/** A step that takes a change back (its answer holds the one that does it again): sealed, only
 * sent back (`vaultUndo`). */
export interface VaultStep {
  by: "vault" | "kinds";
  what: unknown;
  /** How many backups had been put back when it was made (Rust's: refused once another was). */
  restores?: number;
}

/** What a change changed: the rows touched, whole, as they are now (what isn't there didn't
 * change). */
export interface VaultChanged {
  notes: Note[];
  gone_notes: number[];
  /** Every board and folder, when any changed. */
  places: Place[] | null;
  things: Thing[];
  /** Addresses. */
  gone_things: string[];
  pages: PageInfo[];
  /** Addresses. */
  gone_pages: string[];
  kinds: ThingKind[];
  fields: ThingField[];
  /** Things whose details or links changed: all their typed details. */
  rows: ListRow[];
  /** Worked out by this change. */
  results: ResultRow[];
  /** Settings rewritten, each whole. */
  settings: Record<string, unknown>;
  /** Lines whose notifications went (Rust's own use). */
  quiet: number[];
  /** null: nothing changed, so there is nothing to take back. */
  undo: VaultStep | null;
}

/** A board's own note, made by the change that answers it (its first writing, task or kind). */
export interface PlaceMade {
  note: Note;
  thing: Thing;
}

/** A kind ("Book"), for both spaces. (`Kind` is a line's: a task or an idea.) */
export interface ThingKind {
  /** 32 hex digits, made by the page. */
  id: string;
  name: string;
  /** One of our symbols, by its name. */
  symbol: string;
  /** Its board ("Books"). */
  place_id: number | null;
  sort: number;
  made_at: number;
  /** Taken out of Dobo: gone for good 30 days later. */
  gone_at: number | null;
}

export type FieldType = "text" | "number" | "date" | "choice" | "tick" | "web" | "link" | "back" | "calc";

/** One of a kind's details ("Author"). */
export interface ThingField {
  id: string;
  /** Its kind's id. */
  kind: string;
  name: string;
  type: FieldType;
  options: FieldOptions;
  sort: number;
  /** Behind "2 more". */
  quiet: boolean;
  gone_at: number | null;
}

/** What a detail's type needs (a newer Dobo's keys are kept). */
export interface FieldOptions {
  /** number, calc: written after the number, its space included (" €"), and its decimals. */
  unit?: string;
  decimals?: number;
  /** choice, in order (`id`: 8 hex digits). */
  choices?: { id: string; name: string; colour?: string }[];
  /** link: the kind it names (null: anything), its other side, whether it names several. */
  to?: string | null;
  back?: string | null;
  many?: boolean;
  /** back: the link it is the other side of. */
  of?: string;
  /** calc: the calculation, and what it gives (Rust's, filled as it is saved). */
  calc?: Calc;
  gives?: "number" | "tick" | "date" | "text";
  /** calc: of its unit and decimals, those chosen by hand; the others follow what it is made of. */
  by_hand?: ("unit" | "decimals")[];
  [newer: string]: unknown;
}

export type CalcOp = "+" | "-" | "*" | "/" | "round" | "if" | "and" | "or" | "not" | "=" | "<" | "<=" | "days" | "plus" | "week" | "month" | "words" | "empty";
export type CalcHow = "sum" | "average" | "smallest" | "largest" | "count" | "share" | "earliest" | "latest" | "join";
/** A calculation (calc.rs reads and writes exactly this). `own`: a detail of the same thing (its
 * id), its "name", or its own tasks ("open", "done": how many; "next": the next time). `link`:
 * the link detail's id, never its back's; `side` "from": what this thing's link names, "to": the
 * things whose link names this one. */
export type Calc =
  | { n: number }
  | { t: string }
  | { today: true }
  | { own: string }
  | { do: CalcOp; of: Calc[] }
  | { how: CalcHow; link: string; side: "from" | "to"; what?: Calc; only?: Calc };

/** Why a calculation gives nothing: divided by zero, goes round, words where a number goes, a
 * detail gone, too big, or one this Dobo can't read. */
export type CalcErr = "zero" | "round" | "type" | "gone" | "big" | "unread";

/** A detail's value: a number (a tick: 0 or 1), words (a date "2026-12-21", a choice's id, a web
 * address; under a number or a date, what was typed before it was one: shown empty, with why), the
 * addresses a link names, in order, or why a calculation has none. */
export type Cell = number | string | string[] | { err: CalcErr };

/** A thing's details: typed, linked and worked out, by field. */
export interface ListRow {
  note: number;
  address: string;
  cells: Record<string, Cell>;
}

/** A calculation's result on a thing as it is now (null: nothing any more). */
export interface ResultRow {
  address: string;
  field: string;
  cell: Cell | null;
}

/** What a list gathers: every thing of a kind, or the notes of a board (by its address). */
export type ListOf = { kind: string } | { board: string };
/** What holds something in a detail, wherever it is, the Trash too. */
export type HeldIn = { field: string };

/** A page whose words say something else, though nobody wrote in it: a thing it links to was renamed. */
export interface PageSaid {
  address: string;
  /** Its writing's revision then. */
  rev: number;
  summary: string;
  holds: number;
}

/** `vault-changed`: results worked out again; `all`: everything was (a list asks again); pages that say a
 * renamed thing's new name. */
export interface VaultNews {
  results: ResultRow[];
  all: boolean;
  pages?: PageSaid[];
}

/** The board of a new kind: one that is there already under that name, or one made now; with the
 * writing it gets (its list). */
export type KindHome = { place: number; page: { base_rev: number; doc: string } | null } | { make: { space: Space; name: string }; page: { base_rev: number; doc: string } };

/** One change of kinds and details (`vault_write`, all of them or none). What a `…_set` leaves out
 * stays as it is. */
export type VaultPatch =
  | { do: "kind_make"; id: string; name: string; symbol: string; sort: number; home: KindHome | null }
  | { do: "kind_set"; id: string; name?: string; symbol?: string; sort?: number; place?: number | null; home?: KindHome; gone?: boolean }
  | { do: "field_make"; id: string; kind: string; name: string; type: FieldType; options: FieldOptions; sort: number; quiet: boolean }
  | { do: "field_set"; id: string; name?: string; type?: FieldType; options?: FieldOptions; sort?: number; quiet?: boolean; gone?: boolean }
  /** "This is a…" (null: none any more). */
  | { do: "give"; of: Ref; kind: string | null }
  /** A detail's whole value (null: emptied). */
  | { do: "cell"; of: Ref; field: string; cell: number | string | string[] | null }
  /** What things hold in a detail whose type has just changed, by their addresses, as it reads now. */
  | { do: "reread"; field: string; cells: [string, number | string | null][] }
  | { do: "home"; notes: number[]; home: Home };

/** A calculation tried while it is made: its tree, how it would be typed, what it gives on a row. */
export interface Tried {
  tree: Calc;
  text: string;
  gives: "number" | "tick" | "date" | "text";
  row: string | null;
  cell: Cell | null;
}

/** A thing pinned (its order among the pinned), and when it was last opened. */
export interface ThingMark {
  address: string;
  pin: number | null;
  opened_at: number | null;
}

/** A line's link to a thing (`dst`, its address; `name`, as last seen). */
export interface LineLink {
  item_id: number;
  dst: string;
  name: string;
}

/** One place that links to a thing ("Linked from"). */
export interface LinkedFrom {
  from: "page" | "line" | "detail";
  /** The address of the thing that links (null: a line on a note that has none). */
  src: string | null;
  note: number;
  /** The block's id, the line's id as text, or the detail's. */
  block: string;
  /** The sentence it is in, the line's words, or "" (a detail). */
  words: string;
  away: "" | "archive";
}

/** What "Save as Markdown…" saved (`missing`: pictures and files that aren't here now). */
export interface Exported {
  path: string;
  pages: number;
  files: number;
  missing: number;
}

// ---- The Wall (src-tauri/src/wall.rs; the contract in design notes, kept word for word) ----

/** Where a thing sits on its wall, in world px; x, y = its top-left corner. h = 0: its content decides
 * (notes, words). */
export interface WallSpot {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

/** "ink": a pencil stroke on a picture (W9). Ink rows are kept apart from the other rows in the
 * wall store (`wall.inks`, by picture), never in its `items`. */
export type WallKind = "note" | "picture" | "words" | "zone" | "ink";

/** The part of a picture shown, as fractions of the picture itself (0 to 1; upright, Exif applied,
 * before its flips and its rotation): x, y its top-left corner. */
export interface WallCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A picture row's `style` (W7's tools; lib/wallStyle.ts reads it safely). Each key absent: as it
 * came in. Its rotation is the row's own column, never here. */
export interface PictureStyle {
  /** Turned left to right, upside down. */
  flip_x?: boolean;
  flip_y?: boolean;
  /** Cropped: the part shown (the file is never changed; absent: all of it). */
  crop?: WallCrop;
  /** In greys (CSS `grayscale` on the picture alone). */
  grey?: boolean;
  /** How much shows, 0.1 to 1 (see-through). */
  opacity?: number;
  /** Pasted (no file name of its own: W2b). */
  pasted?: boolean;
}

/** An ink row's `style` (W9): one pencil stroke, its own row, on one picture. Its points are in
 * the picture's own frame (`WallCrop`'s: fractions of the whole picture, before its crop, flips
 * and rotation), so it moves, scales, flips and crops with it. */
export interface InkStyle {
  /** The picture it is drawn on (that row's id). */
  on: string;
  /** x0, y0, x1, y1, … (at most `INK_POINTS_MAX` points: wallStyle.ts). */
  points: number[];
  /** One of the notes' colour keys, or "ink". */
  colour: string;
  /** Its width, as a part of the picture's whole width as drawn (absent: `INK_SIZE`, wallStyle.ts). */
  size?: number;
}

/** A row of `wall_items` as Rust sends it: every column but the four stamps. */
export interface WallItem extends WallSpot {
  id: string;
  /** `placeKey(id)` or `mainKey(space)`. */
  board: string;
  kind: WallKind;
  note_id: number | null;
  path: string | null;
  sha256: string | null;
  px_w: number | null;
  px_h: number | null;
  text: string | null;
  z: number;
  /** The `style` column, parsed (`{}` when empty or unreadable). */
  style: Record<string, unknown>;
  created_at: number;
  /** Set: tombstoned. Everything never carries these; a write's answer can. */
  deleted_at: number | null;
  /** Pictures only: the ladder sizes already made (of 256, 512, 1024, 2048), found when the notes are
   * read, never stored. */
  ladder?: number[];
}

export type WallLinkKind = "then" | "line";

/** A row of `wall_links` as Rust sends it: every column but the two stamps. */
export interface WallLink {
  id: string;
  board: string;
  from_item: string;
  to_item: string;
  kind: WallLinkKind;
  label: string;
  remind: boolean;
  /** The `bend` column, parsed. */
  bend: Record<string, unknown>;
  created_at: number;
  deleted_at: number | null;
}

/** One change to a wall row. A group that is absent is not touched and not stamped. */
export interface WallPatch {
  /** Absent: create (then `board`, `kind` and `spot` are required, and `note_id` for a note; a
   * copy needs no `kind`). */
  id?: string;
  board?: string;
  /** Never "picture": pictures come in by the picture commands, or as a copy (`copy_of`). "ink": a
   * stroke, its `body.style` an `InkStyle` on a live picture of the same wall (its spot unused: 0s). */
  kind?: Exclude<WallKind, "picture">;
  /** On create: a copy of that live picture row (Alt + drag, W7): the same file (never copied),
   * its name, size and, without a `body`, its style; at `spot`, on `board`. Its live strokes (W9)
   * are copied onto it, answered after the rows sent. */
  copy_of?: string;
  note_id?: number;
  spot?: WallSpot;
  z?: number;
  body?: { text: string | null; style: Record<string, unknown> };
  /** true: tombstone; false: bring back. */
  gone?: boolean;
}

/** One change to a thread. On create, `board`, `from_item`, `to_item` and `body` are required. */
export interface LinkPatch {
  id?: string;
  board?: string;
  from_item?: string;
  to_item?: string;
  body?: { kind: WallLinkKind; label: string; remind: boolean; bend: Record<string, unknown> };
  gone?: boolean;
}

/** What `wall_write` answers: the rows it touched, whole, in the order sent. */
export interface WallSaved {
  items: WallItem[];
  links: WallLink[];
}

export interface WindowInfo {
  mode: "docked" | "floating";
  chosen: "docked" | "floating";
  docked_possible: boolean;
  side: "right" | "left";
  float_on_top: boolean;
  /** The docked width on the screen the panel uses. */
  width: number;
  /** The widest it goes on that screen (lib/dock `dockMost`). */
  most: number;
}

export interface MonitorInfo {
  key: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  primary: boolean;
}

export interface Source {
  url: string | null;
  title: string;
  app: string;
}

export interface RingEvent {
  item: Item;
  space: Space;
  note_title: string;
}

export type RingAction = "done" | "onit" | "notyet" | `snooze:${number}` | `until:${number}`;

export interface NewItem {
  noteId: number;
  kind: Kind;
  text: string;
  dueAt?: number | null;
  parentId?: number | null;
  alarm?: Alarm;
  link?: LinkPreview | null;
  file?: string | null;
}
