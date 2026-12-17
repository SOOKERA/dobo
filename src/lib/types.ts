// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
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
  /** When it went into the archive (ms; set by the backend, null when not archived or archived
   * before the archive kept the time). */
  archived_at?: number | null;
  /** Its done tasks show after the open ones (else where they are: the default). */
  done_last?: boolean;
  /** The board it is on (a `Place`); null: its space's main board. Kept while archived. */
  board_id?: number | null;
}

/** A thing's lasting address and marks (src-tauri/src/things.rs): the vault's foundation. In this
 * step only notes in the Trash have one (`away` "trash"). */
export interface Thing {
  address: string;
  note_id: number | null;
  place_id: number | null;
  waiting: boolean;
  /** "trash" or "archive" (null: not put away); another value is a newer Dobo's. */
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
  notes: number[];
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
