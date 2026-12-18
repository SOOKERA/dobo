// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The app talks to Rust through this. In a plain browser (`npm run dev` without Tauri) a mock
// keeps everything in localStorage, so the UI can be previewed and tested there
// (add ?w=dump to the address to preview the quick dump bar; ?boards=sample adds sample boards and
// folders to Work, with a few notes on them: see `sampleBoards`; ?calendar=sample, lines with times
// over this month for the Calendar: `sampleCalendar`; ?today=2026-12-14 starts the clock that day;
// ?clock=12 or ?clock=24 sets Settings › Appearance › Clock; ?walltour=new, =seen or =offered
// sets the Wall's own tour as never seen, seen, or offered; ?wall=sample, the board "Chanel VR"
// with its Wall as the mock-ups show it, ?wall=heavy, a board whose Wall holds 300 notes, 200
// pictures, 120 threads, 40 words and 15 zones (backendMockWall.ts); /float.html?wall=sample&pick=zone
// (or =picture, or ?id=…) is a float on top's own page, with ?gone, ?through, ?taken; ?emit lets a
// browser check send an event as Rust would: `doboEmit("open-tidy")`).
//
// The order of calls: most commands run one after another on Rust's main thread, in the order
// sent. A few run off it (`#[tauri::command(async)]` in lib.rs: restore, dumpItem, savePicture,
// addPictureFile, saveNoteImage, the backup commands, the Sticky Notes count and import, openPath,
// reveal, the Wall's six…), and one of those can finish AFTER a command sent later. So always await an async
// command before the next call that reads or writes the same rows (undo awaits restore; the dump
// bar awaits dumpItem before setting the link): a "send, then edit" without awaiting may land on
// a row that isn't written yet.
import { NOT_OURS, ownFile } from "./ownFiles";
import { t } from "./i18n.svelte";
import type { ReportInfo, ReportProblem } from "./report";
import type {
  DeletedPlace,
  Done,
  Everything,
  Item,
  LinkPreview,
  MonitorInfo,
  NewItem,
  Note,
  Picture,
  Place,
  PlaceKind,
  Rhythm,
  Thumb,
  RingAction,
  Space,
  Thing,
  WallItem,
  WallPatch,
  LinkPatch,
  WallSaved,
  WindowInfo,
} from "./types";
import type { FloatFeed } from "../float/feed";
import type { Edge, FloatAt, FloatHello, FloatState } from "../float/floatLogic";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

// ?today=2026-12-14 (or 2026-12-14T10:30): the preview's clock starts on that day (at that time),
// then runs on: screenshots that come out the same whatever the day. The preview only.
(function shiftClock() {
  if (inTauri || typeof location === "undefined" || typeof location.search !== "string") return;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(new URLSearchParams(location.search).get("today") ?? "");
  if (!m) return;
  const Real = Date;
  const r = new Real();
  const by = new Real(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : r.getHours(), m[5] ? +m[5] : r.getMinutes(), r.getSeconds()).getTime() - r.getTime();
  class Shifted extends Real {
    constructor(...a: unknown[]) {
      if (!a.length) super(Real.now() + by);
      else if (a.length === 1) super(a[0] as string | number | Date);
      else super(...(a as [number, number]));
    }
    static now() {
      return Real.now() + by;
    }
  }
  globalThis.Date = Shifted as DateConstructor;
})();

export type EventName =
  | "nav"
  | "panel-shown"
  | "panel-hide-request"
  | "ring"
  | "item-updated"
  | "picture-added"
  | "reload"
  | "focus-item"
  | "open-tidy"
  | "tidy-ring"
  | "dump-shown"
  | "dump-source"
  | "focus-note"
  | "later-item"
  | "open-lookback"
  /** Global shortcuts another app holds at start (or after a restore): [{ which, keys }]. */
  | "shortcut-taken"
  | "lookback-ready"
  /** Notes gone for good from the Trash as the day turned (their ids: things.rs `tick`). */
  | "trash-gone"
  | "peek-shown"
  | "dark-mode"
  | "language"
  /** Settings switched between the 12- and the 24-hour clock (true: 12-hour). */
  | "clock-format"
  | "update-status"
  /** The automatic backup didn't work (its error; said once until one works again). */
  | "backup-failed"
  /** A repeating task's history changed: { item_id, rows } (all of it). */
  | "done-log"
  /** Float on top (float.rs): to the board, the rows floating now (string[]); to a float, what it
   * shows ({ id, … }: `FloatFeed`), its click-through (`FloatState`), and that it closes (its id). */
  | "floats-open"
  | "float-feed"
  | "float-state"
  | "float-leave";

/** Dobo's own update, as Settings › Updates shows it (src-tauri/src/updates.rs, View). */
export interface UpdateView {
  current: string;
  /** A newer version that exists. */
  latest: string | null;
  notes: string | null;
  /** Downloaded and checked: used at the next start, or with Restart now. */
  ready: boolean;
  busy: boolean;
  error: string | null;
  /** A check was made this session. */
  checked: boolean;
  /** When the last check that worked was made (ms). */
  last_checked: number | null;
  /** This copy updates itself (false: a development or test build, which never looks). */
  enabled?: boolean;
}

export interface DropEvent {
  kind: "over" | "drop" | "leave";
  paths: string[];
  /** Logical pixels in the window. */
  x: number;
  y: number;
}

/** The dark-mode switch as the clock sees it (dark: null = follow Windows). */
export interface DarkNow {
  mode: string;
  from: string;
  until: string;
  dark: boolean | null;
}

export interface BackupInfo {
  name: string;
  path: string;
  at: number;
  bytes: number;
  /** The kind: "daily", "manual", "before-restore" or "before-update". */
  reason: string;
  /** Before an update: the version it was made for. */
  version: string | null;
  /** In the data folder's own backups folder, not the one chosen in Settings: a backup before an
   * update made there instead (the chosen one couldn't be used then). */
  kept_in_data: boolean;
}

/** Whether the last automatic backup worked (src-tauri/src/backup.rs, Status). */
export interface BackupStatus {
  /** Why it didn't (null: it worked, or none was made yet). */
  error: string | null;
  failed_at: number | null;
  /** A word of its own (the backup made before a restore misses what was typed during it; the
   * backup before a new version went elsewhere, or couldn't be made), said with `noticeText`. */
  notice: BackupNotice | null;
  notice_at: number | null;
}

/** A word of its own for Settings › Backups as Rust keeps it (backup.rs `Notice`): what it is
 * and its parts, said in the language of the moment; or, kept by an older version, the finished
 * words (said as they are). */
export type BackupNotice =
  | string
  | { code: "restore_missed"; args: { error: string; path: string } }
  | { code: "update_backup_elsewhere"; args: { app: string; version: string; path: string; chosen: string; why?: BackupMissed | null } }
  | { code: "update_backup_failed"; args: { app: string; version: string; error: string; why?: BackupMissed | null } };

/** Why a backup before an update didn't go where it should (backup.rs `Missed`; none: kept by an
 * earlier 1.1 build). */
export type BackupMissed = "no_answer" | "not_writable" | "full" | "failed";

/** Settings › About: how this copy runs and where its notes are. */
export interface DataInfo {
  kind: "installed" | "portable" | "dev";
  dir: string;
  /** Portable, using the notes this computer already had (the usual folder). */
  kept_existing: boolean;
  /** Portable, but the folder next to Dobo.exe can't be written (the usual folder). */
  fallback: boolean;
  version: string;
}

/** The notes didn't open at start (src-tauri/src/recovery.rs, Problem): the recovery screen. */
export interface RecoveryProblem {
  /** damaged: repair, try again, restore or start empty · locked: another program holds the file ·
   * readonly: it can't be written · failed: it won't open for another reason · portable: a
   * portable copy can't write in its own folder (asked before the usual one is used). */
  kind: "damaged" | "locked" | "readonly" | "failed" | "portable";
  /** SQLite's or Windows' own words. */
  error: string;
  /** The data folder, and the notes file in it. */
  data: string;
  file: string;
  /** The file an earlier start put aside (broken-<date>.sqlite, nothing in its place), in the
   * data folder. */
  kept_as: string | null;
  /** The newest backup whose notes are whole, and what it holds (null: it couldn't be counted). */
  backup: { path: string; at: number; counts: RecoveryCounts | null } | null;
  /** Damaged: a repaired copy is ready ("Use the repaired notes"). */
  repaired: boolean;
  /** What the repaired copy holds (a repair may miss notes it couldn't read). */
  repaired_counts: RecoveryCounts | null;
  /** The file put aside (kept_as) reads whole now: it can be put back. */
  whole_again: boolean;
  /** Portable: the folder next to Dobo that can't be written, and whether notes are in it. */
  portable: string | null;
  portable_notes: boolean;
}
export type RecoveryChoice = "repair" | "putback" | "restore" | "empty" | "retry" | "usual";
/** What notes hold, on a recovery choice's card: every note (archived ones too) and every line. */
export interface RecoveryCounts {
  notes: number;
  lines: number;
}

/** What `trashNotes` answers. */
export interface Trashed {
  notes: Note[];
  things: Thing[];
  at: number;
}
/** How a note comes out of the Trash (things.rs `Back`). */
export interface TrashBack {
  id: number;
  archived: boolean;
  archived_at: number | null;
}

/** The reminder clock's own fields of a line, as an Undo gives them back (`RingBack`). */
export type RingFields = Pick<Item, "ring_state" | "rings" | "last_ring_at" | "snooze_until" | "on_it_at" | "check_at">;
/** An Undo of a new time gives the reminder's state back as it was before that change (`to`),
 * instead of starting it again (ringing at once, a new notification), while the line's state is
 * still the one the change left (`from`: nothing rang at the new time since) and it is open
 * (db.rs `RingBack`; last smoothness round, store). */
export interface RingBack {
  from: RingFields;
  to: RingFields;
}

/** What an Undo of an opening gives back (`undoTick`). */
export interface UndoneTick {
  item: Item;
  steps: Item[];
  log: Done[];
}

export interface Backend {
  /** "main", "dump", or a float's ("wallfloat-<row id>"). */
  label: string;
  loadAll(): Promise<Everything>;
  /** A new note, on a board of its space (`board`; null or left out: its main board). */
  createNote(title: string, space: Space, palette: string, color: string, board?: number | null): Promise<Note>;
  updateNote(note: Note): Promise<Note>;
  deleteNote(id: number): Promise<void>;
  /** Notes into the Trash for 30 days (things.rs `trash`: archived and marked, never the Inbox);
   * `at`: the time they went in first (a Redo, the Undo of a Put back), null: now. The notes as
   * saved, every thing's marks and the Trash's time. */
  trashNotes(ids: number[], at?: number | null): Promise<Trashed>;
  /** Notes out of the Trash, each as it says: Put back (`archived` false: on its board) or an Undo
   * (as it was before). The notes as saved. */
  untrashNotes(backs: TrashBack[]): Promise<Note[]>;
  /** The Trash's time now (its clock: things.rs `Clock`). */
  trashClock(): Promise<number>;
  reorderNotes(ids: number[]): Promise<void>;
  /** Boards and folders (src-tauri/src/places.rs; `loadAll` brings them too). The backend keeps
   * their rules (places.ts says them first): a refused change rejects with its words. */
  listPlaces(): Promise<Place[]>;
  /** A new board or folder in a folder of `space` (`parent`; null: the top level), at `sort`
   * (left out: after the last of its kind there). */
  createPlace(space: Space, kind: PlaceKind, parent: number | null, name: string, sort?: number | null): Promise<Place>;
  renamePlace(id: number, name: string): Promise<Place>;
  /** Into another folder (null: the top level) and/or to another `sort` (left out: where it is in
   * the same folder, after the last of its kind in another). */
  movePlace(id: number, parent: number | null, sort?: number | null): Promise<Place>;
  /** Deletes a board (its notes, archived ones too, go to the main board) or a folder (its
   * contents move up one level, a name there already taking "Name (2)"): what it changed. */
  deletePlace(id: number): Promise<DeletedPlace>;
  /** Undo of `deletePlace`: everything back as it was, with the same ids. */
  putBackPlace(deleted: DeletedPlace): Promise<void>;
  /** Puts a note on a board (null: its main board); a board of the other space takes it there
   * too. Never the Inbox. The note as saved. */
  setNoteBoard(noteId: number, board: number | null): Promise<Note>;
  createItem(n: NewItem): Promise<Item>;
  /** Saves a line. `keepTime`: a repeat keeps its own time of day though its time changes (one
   * occurrence moved on its own: the Calendar's late lines moved to another day; db.rs
   * `repeat_with_time`). `ringBack`: an Undo of a new time gives the reminder's state back. */
  updateItem(item: Item, keepTime?: boolean, ringBack?: RingBack): Promise<Item>;
  /** Undo of a repeating task's "Done" once it is open again: that time leaves its history.
   * Returns the line's history. */
  forgetDone(itemId: number, doneAt: number): Promise<Done[]>;
  /** The Undo of what opened a repeating task again (its "Done" once its next day came, or a
   * change that opened it at once), in one go (db.rs `undo_tick`): the line as it was (`item`:
   * its "done", its time and its rule, ticked or open), the steps its opening made fresh back
   * exactly as they were (`steps`, as they were then, their reminders too, the task they were
   * under; one ticked or moved under another task since is left as it is), each one's time done
   * out of the history again, and (`forget`) that tick's time out of the line's history. Open
   * again with its time (or a step's) past, it waits a minute. Only while the line is open: ticked
   * since, it stays as it is. Returns the line, the steps given back and the line's history. */
  undoTick(item: Item, forget: number | null, steps: Item[]): Promise<UndoneTick>;
  deleteItem(id: number): Promise<void>;
  setSetting(key: string, value: unknown): Promise<void>;
  inboxFor(space: Space): Promise<number>;
  /** An Inbox made only to stand in for one an undo put back in the archive: removed while it is
   * still empty (the space had none before). Whether it went. */
  dropEmptyInbox(id: number): Promise<boolean>;
  /** How many Windows Sticky Notes an import would bring in (0: none, or all already here).
   * Only reads; nothing comes in until `importStickyNotes`. */
  countStickyNotes(): Promise<number>;
  /** Brings in the Windows Sticky Notes not already here. How many came in. */
  importStickyNotes(): Promise<number>;
  windowInfo(): Promise<WindowInfo>;
  hidePanel(): Promise<void>;
  applyWindow(): Promise<void>;
  setFloatOnTop(on: boolean): Promise<void>;
  /** The docked panel’s width (live; save remembers it for this screen). Returns the width used. */
  resizeDocked(width: number, snap: boolean, save: boolean): Promise<number | null>;
  /** "Keep the panel open" (a pinned docked panel also steps aside for full-screen apps). */
  setPinned(on: boolean): Promise<void>;
  minimize(): Promise<void>;
  startDragging(): Promise<void>;
  startResize(direction: string): Promise<void>;
  listMonitors(): Promise<MonitorInfo[]>;
  answerRing(itemId: number, action: RingAction): Promise<Item>;
  /** The board listens: what notifications asked of it before (Dobo started by a click on one). */
  pageReady(): Promise<[EventName, unknown][]>;
  tidyAnswer(action: string): Promise<void>;
  rhythmPresets(): Promise<Record<"gentle" | "normal" | "insistent", Rhythm>>;
  showDump(): Promise<void>;
  hideDump(): Promise<void>;
  dumpItem(text: string, link: LinkPreview | null, file: string | null): Promise<[Item, number]>;
  fetchPreview(url: string): Promise<LinkPreview>;
  /** Only the line's link (a preview that arrived later); the rest of the line is kept as it is now. */
  setItemLink(id: number, link: LinkPreview | null): Promise<Item>;
  openPath(path: string): Promise<void>;
  openUrl(url: string): Promise<void>;
  /** Help › Report a problem: what a report would carry (Dobo's version, Windows, its own problem notes, cleaned). */
  reportInfo(): Promise<ReportInfo>;
  /** Sends a report to Sookera; its reference ("42"). Rejects with a `SendFail`. */
  reportSend(description: string, look: "light" | "dark", language: "en" | "fr", problems: ReportProblem[]): Promise<string>;
  /** Opens a new email to support@sookera.com (only that address). */
  reportMail(url: string): Promise<void>;
  savePicture(noteId: number, itemId: number | null, bytes: Uint8Array, ext: string): Promise<Picture>;
  addPictureFile(noteId: number, itemId: number | null, path: string): Promise<Picture>;
  deletePicture(id: number): Promise<void>;
  /** A picture's board-size copy, made now unless it was already; null when it is small enough
   * as it is (thumbs.rs). */
  makeThumb(path: string): Promise<Thumb | null>;
  releasePicture(id: number, noteId: number): Promise<void>;
  // ---- The Wall (wall.rs; wall.svelte.ts keeps its rows) ----
  /** Changes to walls' rows, then to their threads, each in the order sent, in one go (all or
   * nothing): the rows touched, whole, after the change (tombstoned ones too). A create of a note
   * row answers its live row as it is, else brings its old row back at its old spot. */
  wallWrite(items: WallPatch[], links: LinkPatch[]): Promise<WallSaved>;
  /** A picture pasted on a wall (its bytes), centred on x, y (world px), at its natural size (the
   * long side 480 at most). Refusals are said by the caller. */
  wallSavePicture(bytes: Uint8Array, board: string, x: number, y: number, ext: string): Promise<WallItem>;
  /** A picture file dropped on a wall, copied next to the notes, as `wallSavePicture`. */
  wallAddPictureFile(path: string, board: string, x: number, y: number): Promise<WallItem>;
  /** A wall's picture put in a note (the same file; the wall row tombstoned). With `picture`: that
   * exact picture row back (an Undo of a take-out, a Redo of a put-in). The note's picture. */
  wallPin(wallId: string, noteId: number, picture?: Picture | null): Promise<Picture>;
  /** A note's picture taken out onto a wall (the same file), centred on x, y, `w` wide. With
   * `wallId`: that tombstoned row back at its own spot (an Undo of a put-in, a Redo of a
   * take-out). The wall's row first, then (a new row) the strokes it had on that wall before it
   * went into a note, moved onto it (W9 fix round). */
  wallUnpin(pictureId: number, board: string, x: number, y: number, w: number, wallId?: string | null): Promise<WallSaved>;
  /** A picture's ladder file at `long` px on its long side, made if needed (it waits until made);
   * null when it can't be (at or above the picture's own long side, over 100 MP, unreadable). */
  wallThumb(path: string, long: number): Promise<string | null>;
  /** Whether a wall picture moves (a GIF, an animated WebP or PNG), read from its file: its file's
   * size when it does (the Wall plays it, hovered or selected, only up to 8 MB), null when it is
   * still. Only Dobo's own pictures (another file: refused). */
  wallMoving(path: string): Promise<number | null>;
  /** The dock's Picture tool: pictures of this computer picked (the system's picker, several at
   * once), their paths (none: []). Each is then copied as a dropped one is (`wallAddPictureFile`). */
  wallPickPictures(): Promise<string[]>;
  // ---- Float on top (float.rs; lib/wallFloat.svelte.ts, src/float/) ----
  /** The board: a picture's or a zone's float opened (where the item is on its page, what it
   * shows). Its window shows, inactive, once its page is there. */
  wallFloatOpen(id: string, kind: "picture" | "zone", at: FloatAt | null, feed: FloatFeed): Promise<void>;
  /** The board: what an open float shows, changed. */
  wallFloatFeed(id: string, feed: FloatFeed): Promise<void>;
  /** The board closes an item's float (`id`); a float closes itself (its own, `id` left out). */
  wallFloatClose(id?: string): Promise<void>;
  /** A float's page: its state and what it shows (its window then shows). */
  wallFloatHello(): Promise<FloatHello>;
  /** A float's page: its see-through (kept for the item), its click-through. */
  wallFloatSet(change: { opacity?: number; through?: boolean }): Promise<FloatState>;
  /** A float's page: moved ("start" with no edge) or sized by an edge, the item's shape kept
   * (`aspect`, width / height; null: sized freely); "move" as the mouse goes (Rust reads the
   * cursor and places the window), "end". */
  wallFloatDrag(phase: "start" | "move" | "end", edge?: Edge | null, aspect?: number | null): Promise<void>;
  /** A float's page: its window wrapped round its item again (the item as drawn now, CSS px). */
  wallFloatFit(w: number, h: number): Promise<void>;
  /** The board: the floats open now (asked once, its page loaded again while they stayed open). */
  wallFloatsOpen(): Promise<{ id: string; kind: "picture" | "zone" }[]>;
  setShortcut(which: "toggle" | "dump" | "search", accel: string): Promise<void>;
  /** The global shortcuts another app holds ("toggle", "dump"): they do nothing until changed. */
  shortcutsTaken(): Promise<string[]>;
  getAutostart(): Promise<boolean>;
  setAutostart(on: boolean): Promise<void>;
  /** Undo after a delete: puts them back exactly as they were. */
  restore(notes: Note[], items: Item[], pictures: Picture[]): Promise<void>;
  /** From the peeking strip: the whole panel, on this note. */
  openNote(noteId: number): Promise<void>;
  endPeek(): Promise<void>;
  /** Saves a PNG into Pictures › Dobo; returns the file. */
  saveNoteImage(bytes: Uint8Array, name: string): Promise<string>;
  reveal(path: string): Promise<void>;
  backupNow(): Promise<BackupInfo>;
  /** `out_of_reach`: the backups folder itself couldn't be read (its drive unplugged); the copies kept in the data folder are listed all the same. */
  backupList(): Promise<{ backups: BackupInfo[]; out_of_reach: boolean }>;
  backupStatus(): Promise<BackupStatus>;
  backupRestore(path: string): Promise<void>;
  backupFolder(): Promise<string>;
  dataInfo(): Promise<DataInfo>;
  /** "Agree and continue" on the terms of use: saved, and Dobo may go online from now on. The
   * date saved (the terms' "Last updated" date, "2026-11-21"). */
  acceptTerms(): Promise<string>;
  /** "Quit Dobo" (on the terms). */
  quitApp(): Promise<void>;
  updateStatus(): Promise<UpdateView>;
  /** "Check for updates": a newer Dobo is downloaded and checked, ready for the next start. */
  updateCheck(): Promise<UpdateView>;
  /** "Restart now": Dobo quits and starts the new version. */
  updateRestart(): Promise<void>;
  /** Opens the data folder in Explorer. */
  openDataFolder(): Promise<void>;
  /** At start: what the recovery screen shows (null: the notes opened, the board shows). */
  recoveryState(): Promise<RecoveryProblem | null>;
  /** A choice on the recovery screen: null once the notes are open, else what still stands in
   * the way. Fails when it couldn't be done (nothing changed). */
  recoveryChoose(choice: RecoveryChoice): Promise<RecoveryProblem | null>;
  /** The notes are open: the board starts (then the board's page is shown). Gives the name the
   * damaged file was put aside as, if it was. */
  recoveryContinue(): Promise<string | null>;
  /** A folder picked in the system dialog (null: cancelled). */
  pickFolder(): Promise<string | null>;
  /** A file's address for <img src> (only for a file of Dobo's own folders: `ownFiles.ts`). */
  fileSrc(path: string): string;
  darkModeNow(): Promise<DarkNow>;
  /** The language setting ("system", "en", "fr"), the language Windows shows its own words in
   * ("fr", else "en"), and whether times show on a 12-hour clock (the Clock setting). */
  languageNow(): Promise<{ choice: string; system: "en" | "fr"; hour12: boolean }>;
  /** Saves a .ztheme where the person chooses; null when cancelled. */
  exportLook(content: string, name: string): Promise<string | null>;
  /** Reads a .ztheme (the given file, or one picked); [file name, checked contents] or null. */
  importLook(path: string | null): Promise<[string, string] | null>;
  /** A picture for the board, copied next to the notes; its path, or null when cancelled. */
  pickBackgroundPicture(): Promise<string | null>;
  onEvent(name: EventName, cb: (payload: unknown) => void): void;
  onFocusChanged(cb: (focused: boolean) => void): void;
  onFileDrop(cb: (e: DropEvent) => void): void;
}

async function tauriBackend(): Promise<Backend> {
  const { invoke, convertFileSrc } = await import("@tauri-apps/api/core");

  const { listen } = await import("@tauri-apps/api/event");
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  const win = getCurrentWindow();
  // Dobo's own folders: the board asks only for their files (ownFiles.ts; none when unknown).
  // (The quick dump bar shows only pictures not yet saved, never a file: it doesn't ask.)
  // (Unknown, every picture shows as missing: said in the log, as there are no words for it.)
  const folders: string[] =
    win.label === "dump"
      ? []
      : await invoke<string[]>("own_folders").catch((e) => {
          console.error("Dobo's own folders aren't known: no picture is shown.", e);
          return [];
        });
  return {
    label: win.label,
    loadAll: () => invoke("load_all"),
    createNote: (title, space, palette, color, board) => invoke("create_note", { title, space, palette, color, boardId: board ?? null }),
    updateNote: (note) => invoke("update_note", { note }),
    deleteNote: (id) => invoke("delete_note", { id }),
    trashNotes: (ids, at) => invoke("trash_notes", { ids, at: at ?? null }),
    untrashNotes: (backs) => invoke("untrash_notes", { backs }),
    trashClock: () => invoke("trash_clock"),
    reorderNotes: (ids) => invoke("reorder_notes", { ids }),
    listPlaces: () => invoke("list_places"),
    createPlace: (space, kind, parent, name, sort) => invoke("create_place", { space, kind, parentId: parent, name, sort: sort ?? null }),
    renamePlace: (id, name) => invoke("rename_place", { id, name }),
    movePlace: (id, parent, sort) => invoke("move_place", { id, parentId: parent, sort: sort ?? null }),
    deletePlace: (id) => invoke("delete_place", { id }),
    putBackPlace: (deleted) => invoke("put_back_place", { deleted }),
    setNoteBoard: (noteId, board) => invoke("set_note_board", { noteId, boardId: board }),
    createItem: (n) =>
      invoke("create_item", {
        noteId: n.noteId,
        kind: n.kind,
        text: n.text,
        dueAt: n.dueAt ?? null,
        parentId: n.parentId ?? null,
        alarm: n.alarm ?? "reminder",
        link: n.link ?? null,
        file: n.file ?? null,
      }),
    updateItem: (item, keepTime, ringBack) => invoke("update_item", { item, ...(keepTime ? { keepTime } : {}), ...(ringBack ? { ringBack } : {}) }),
    forgetDone: (itemId, doneAt) => invoke("forget_done", { itemId, doneAt }),
    undoTick: (item, forget, steps) => invoke("undo_tick", { item, forget, steps }),
    deleteItem: (id) => invoke("delete_item", { id }),
    setSetting: (key, value) => invoke("set_setting", { key, value }),
    inboxFor: (space) => invoke("inbox_for", { space }),
    dropEmptyInbox: (id) => invoke("drop_empty_inbox", { id }),
    countStickyNotes: () => invoke("count_sticky_notes"),
    importStickyNotes: () => invoke("import_sticky_notes"),
    windowInfo: () => invoke("window_info"),
    hidePanel: () => invoke("hide_panel"),
    applyWindow: () => invoke("apply_window"),
    setFloatOnTop: (on) => invoke("set_float_on_top", { on }),
    resizeDocked: (width, snap, save) => invoke("resize_docked", { width, snap, save }),
    setPinned: (on) => invoke("set_pinned", { on }),
    minimize: () => win.minimize(),
    startDragging: () => win.startDragging(),
    startResize: (direction) => win.startResizeDragging(direction as never),
    listMonitors: () => invoke("list_monitors"),
    answerRing: (itemId, action) => invoke("answer_ring", { itemId, action }),
    pageReady: () => invoke("page_ready"),
    tidyAnswer: (action) => invoke("tidy_answer", { action }),
    rhythmPresets: () => invoke("rhythm_presets"),
    showDump: () => invoke("show_dump"),
    hideDump: () => invoke("hide_dump"),
    dumpItem: (text, link, file) => invoke("dump_item", { text, link, file }),
    fetchPreview: (url) => invoke("fetch_preview", { url }),
    setItemLink: (id, link) => invoke("set_item_link", { id, link }),
    openPath: (path) => invoke("open_path", { path }),
    openUrl: (url) => invoke("open_url", { url }),
    reportInfo: () => invoke("report_info"),
    reportSend: (description, look, language, problems) => invoke("report_send", { description, look, language, problems }),
    reportMail: (url) => invoke("report_mail", { url }),
    savePicture: (noteId, itemId, bytes, ext) =>
      invoke("save_picture", bytes, { headers: { "note-id": String(noteId), "item-id": itemId == null ? "" : String(itemId), ext } }),
    addPictureFile: (noteId, itemId, path) => invoke("add_picture_file", { noteId, itemId, path }),
    deletePicture: (id) => invoke("delete_picture", { id }),
    makeThumb: (path) => invoke("make_thumb", { path }),
    releasePicture: (id, noteId) => invoke("release_picture", { id, noteId }),
    wallWrite: (items, links) => invoke("wall_write", { items, links }),
    wallSavePicture: (bytes, board, x, y, ext) => invoke("wall_save_picture", bytes, { headers: { board, x: String(x), y: String(y), ext } }),
    wallAddPictureFile: (path, board, x, y) => invoke("wall_add_picture_file", { path, board, x, y }),
    wallPin: (wallId, noteId, picture) => invoke("wall_pin", { wallId, noteId, picture: picture ?? null }),
    wallUnpin: (pictureId, board, x, y, w, wallId) => invoke("wall_unpin", { pictureId, board, x, y, w, wallId: wallId ?? null }),
    wallThumb: (path, long) => invoke("wall_thumb", { path, long }),
    wallMoving: (path) => invoke("wall_moving", { path }),
    wallPickPictures: () => invoke("wall_pick_pictures"),
    wallFloatOpen: (id, kind, at, feed) => invoke("wall_float_open", { id, kind, at, feed }),
    wallFloatFeed: (id, feed) => invoke("wall_float_feed", { id, feed }),
    wallFloatClose: (id) => invoke("wall_float_close", { id: id ?? null }),
    wallFloatHello: () => invoke("wall_float_hello"),
    wallFloatSet: (change) => invoke("wall_float_set", { opacity: change.opacity ?? null, through: change.through ?? null }),
    wallFloatDrag: (phase, edge, aspect) => invoke("wall_float_drag", { phase, edge: edge ?? null, aspect: aspect ?? null }),
    wallFloatFit: (w, h) => invoke("wall_float_fit", { w, h }),
    wallFloatsOpen: () => invoke("wall_floats_open"),
    setShortcut: (which, accel) => invoke("set_shortcut", { which, accel }),
    shortcutsTaken: () => invoke("shortcuts_taken"),
    getAutostart: () => invoke("get_autostart"),
    setAutostart: (on) => invoke("set_autostart", { on }),
    restore: (notes, items, pictures) => invoke("restore", { notes, items, pictures }),
    openNote: (noteId) => invoke("open_note", { noteId }),
    endPeek: () => invoke("end_peek"),
    saveNoteImage: (bytes, name) => invoke("save_note_image", bytes, { headers: { name: encodeURIComponent(name) } }),
    reveal: (path) => invoke("reveal", { path }),
    backupNow: () => invoke("backup_now"),
    backupList: () => invoke("backup_list"),
    backupStatus: () => invoke("backup_status"),
    backupRestore: (path) => invoke("backup_restore", { path }),
    backupFolder: () => invoke("backup_folder"),
    dataInfo: () => invoke("data_info"),
    acceptTerms: () => invoke("accept_terms"),
    quitApp: () => invoke("quit_app"),
    updateStatus: () => invoke("update_status"),
    updateCheck: () => invoke("update_check"),
    updateRestart: () => invoke("update_restart"),
    openDataFolder: () => invoke("open_data_folder"),
    recoveryState: () => invoke("recovery_state"),
    recoveryChoose: (choice) => invoke("recovery_choose", { choice }),
    recoveryContinue: () => invoke("recovery_continue"),
    // System H (L1): the picker opens in Rust, which leaves the asset scope alone (lib.rs).
    pickFolder: () => invoke("pick_backup_folder"),
    fileSrc: (path) => (ownFile(path, folders) ? convertFileSrc(path) : NOT_OURS),
    darkModeNow: () => invoke("dark_mode_now"),
    languageNow: () => invoke("language_now"),
    exportLook: (content, name) => invoke("export_look", { content, name }),
    importLook: (path) => invoke("import_look", { path }),
    pickBackgroundPicture: () => invoke("pick_background_picture"),
    onEvent: (name, cb) => void listen(name, (e) => cb(e.payload)),
    onFocusChanged: (cb) => void win.onFocusChanged((e) => cb(e.payload)),
    onFileDrop: (cb) =>
      void getCurrentWebview().onDragDropEvent((e) => {
        const p = e.payload as { type: string; paths?: string[]; position?: { x: number; y: number } };
        const ratio = window.devicePixelRatio || 1;
        const x = (p.position?.x ?? 0) / ratio;
        const y = (p.position?.y ?? 0) / ratio;
        if (p.type === "over" || p.type === "enter") cb({ kind: "over", paths: p.paths ?? [], x, y });
        else if (p.type === "drop") cb({ kind: "drop", paths: p.paths ?? [], x, y });
        else cb({ kind: "leave", paths: [], x, y });
      }),
  };
}

// ---- Mock (browser preview) ----

export function blankItem(over: Partial<Item>): Item {
  return {
    id: 0,
    note_id: 0,
    kind: "task",
    text: "",
    due_at: null,
    done_at: null,
    sort: 0,
    created_at: Date.now(),
    parent_id: null,
    alarm: "reminder",
    rhythm: null,
    link: null,
    file: null,
    repeat: null,
    ring_state: "",
    rings: 0,
    last_ring_at: null,
    snooze_until: null,
    on_it_at: null,
    check_at: null,
    ...over,
  };
}


/** The biggest picture kept with a note, pasted or dropped (lib.rs `PICTURE_MAX`). */
export const PICTURE_MAX = 40_000_000;
/** Why a picture over it isn't kept (lib.rs `too_big`, said short enough for a toast). */
export const tooBig = () => t("That picture is too big to keep (40 MB at most).");

/** Told when a change to the notes couldn't be saved (the disk is full or read-only, the notes
 * file can't be written): the board says so and shows what is really saved, rather than a
 * change that will be gone at the next start. */
let saveFailed: ((error: unknown) => void) | null = null;
export function onSaveFailed(cb: (error: unknown) => void) {
  saveFailed = cb;
}

/** The calls that change the notes or the settings. */
const WRITES = [
  "createNote",
  "updateNote",
  "deleteNote",
  "trashNotes",
  "untrashNotes",
  "reorderNotes",
  "createPlace",
  "renamePlace",
  "movePlace",
  "deletePlace",
  "putBackPlace",
  "setNoteBoard",
  "createItem",
  "updateItem",
  "forgetDone",
  "undoTick",
  "deleteItem",
  "setSetting",
  "restore",
  "setItemLink",
  "deletePicture",
  "releasePicture",
  // (The Wall's. Its picture imports, `wallSavePicture` and `wallAddPictureFile`, stay out as the
  // notes' do: their caller says a refusal, wall.svelte.ts `addPictures`.)
  "wallWrite",
  "wallPin",
  "wallUnpin",
  // (App audit data L7: their callers don't say a refusal themselves. A picture pasted or dropped
  // is said by its caller (store `pastePictures`, filedrop), with nothing read again under it.)
  "inboxFor",
  "dropEmptyInbox",
  "answerRing",
] as const satisfies readonly (keyof Backend)[];

/** The changes sent and not answered yet: an Undo waits for them (store.svelte.ts
 * `settleWrites`), so it takes back the change just made, never the one before it. */
const sending = new Set<Promise<unknown>>();
export function writesInFlight(): Promise<unknown>[] {
  return [...sending];
}

/** Each change that fails (refused, or thrown at once) is told to `onSaveFailed`, then fails as
 * before for its caller. Each one is in `writesInFlight` until it is answered. */
export function guardWrites(b: Backend): Backend {
  for (const name of WRITES) {
    const run = b[name] as (...args: unknown[]) => Promise<unknown>;
    const told = (e: unknown) => {
      saveFailed?.(e);
      return Promise.reject(e);
    };
    (b as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
      let p: Promise<unknown>;
      try {
        p = run.apply(b, args).catch(told);
      } catch (e) {
        return told(e);
      }
      sending.add(p);
      const off = () => void sending.delete(p);
      p.then(off, off);
      return p;
    };
  }
  return b;
}

// (The preview's mock backend is loaded only in the preview: the app never carries it. App audit
// speed L4, fixer A.)
export const backendPromise: Promise<Backend> = (inTauri ? tauriBackend() : import("./backendMock").then((m) => m.mockBackend())).then(guardWrites);
