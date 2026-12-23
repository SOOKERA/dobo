// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What Settings' pages share while Settings is open: what is fetched from the backend (screens,
// rhythms, start with Windows, taken shortcuts, backups, this copy's data), the shortcut being
// recorded, and the pages' setters. One per opening, made by the shell (Settings.svelte) and
// given to its pages through Svelte's context. Nothing is fetched as it is made (views are
// rehearsed off the page): `load()` does, called by the shell from an `$effect`.
import { getContext, setContext } from "svelte";
import type { PageKey, PartKey, Place } from "./settingsNav";
import { store, type Shortcuts, type WorkHours } from "./store.svelte";
import type { BackupInfo, BackupStatus, DataInfo } from "./backend";
import { groupBackups, sameDrive } from "./backups";
import { rhythmPresets } from "./rhythm";
import { APP_NAME } from "./app";
import { presetName } from "./dock";
import { look } from "./look.svelte";
import type { DarkSwitch } from "./looks";
import type { MonitorInfo, PresetName, Rhythm } from "./types";
import { LAYOUTS_BUILT } from "./agendaView";
import { calendarNames, openOn } from "./calendarSettings";
import { openOnChoices } from "./calendarChoices";
import { wallOpenOn, wallWheel } from "./wallSettings";
import { updates } from "./updates.svelte";
import { updateState, updateWords } from "./updateWords";
import { askedLanguage, clockTime, dateAndTime, dayMonthYear, fileSize, i18n, isHour12, readChoice, switchLanguage, t, weekdayShort, type Key, type LangChoice, type Words } from "./i18n.svelte";

// ---- Fixed lists (as Settings had them) ----
export const PRESET_NAME = { gentle: "Gentle", normal: "Normal", insistent: "Insistent", custom: "Custom" } as const;
export const SIZE_NAME = { compact: "Small (size)", comfortable: "Normal (size)", large: "Large (size)" } as const;
export const DAYS = [1, 2, 3, 4, 5, 6, 0] as const;
export const APPEARANCE: [DarkSwitch, Key, Key][] = [
  ["light", "Light", "Always light"],
  ["dark", "Dark", "Always dark"],
  ["windows", "Follow Windows", "Light or dark like Windows"],
  ["hours", "By hours", "Dark between two times"],
];
export const APPEARANCE_NOTE: Record<DarkSwitch, Key> = {
  light: "Always light.",
  dark: "Always dark.",
  windows: "Light or dark, like Windows.",
  hours: "Dark between these two times, light the rest of the day.",
};
export const KIND_NAME: Record<DataInfo["kind"], Key> = { installed: "Installed", portable: "Portable", dev: "Development build" };
/** The same in the Updates line, after "Dobo 1.2.0" (in French, of Dobo: « installé »). */
export const LINE_KIND: Record<DataInfo["kind"], Key> = { installed: "Installed (Dobo)", portable: "Portable", dev: "Development build" };
export const REASON_NAME: Record<string, Key> = { daily: "Daily", manual: "By hand", "before-restore": "Before a restore", "before-update": "Before an update" };
// ---- Language (Follow Windows · English · Français): each name in its own language ----
export const LANGS: [LangChoice, string | null][] = [
  ["system", null],
  ["en", "English"],
  ["fr", "Français"],
];
// ---- Clock (12-hour (AM/PM) · 24-hour): every time Dobo shows, notifications too; 24-hour
// until chosen ----
export const CLOCKS = [
  ["12", "12-hour (AM/PM)"],
  ["24", "24-hour"],
] as const;
// "Wait before opening" at the screen edge, in ms (a moment: as it always was).
export const EDGE_WAITS = [
  [0, "A moment"],
  [500, "½ second"],
  [1000, "1 second"],
] as const;
// ---- The Calendar's own settings (calendarSettings.ts reads them; its menu writes
// the same ones) ----
export const OPEN_ON = openOnChoices(LAYOUTS_BUILT);

export interface Tidy {
  daily: boolean;
  time: string;
  when_many: boolean;
  many: number;
}

/** A backup's date and time, as Settings writes them: "Thu 17 Dec, 09:12", its year too when it
 * isn't this one ("Thu 13 Nov 2025, 09:12"). */
export function when(ms: number): string {
  const d = new Date(ms);
  return d.getFullYear() === store.now.getFullYear() ? dateAndTime(d) : `${weekdayShort(d)} ${dayMonthYear(d)}, ${clockTime(d.getHours(), d.getMinutes())}`;
}

export class SettingsState {
  /** The sheet (a language switch fades it: switchLanguage's scope). Set by the shell. */
  scope = $state<HTMLElement>();
  /** Goes to a place, as the shell does (set by the shell: a page's row that opens another page,
   * Keyboard's and Help's "All keys and gestures"). */
  go: (place: Place, opts?: { part?: PartKey; from?: PageKey }) => void = () => {};
  /** Closes Settings, as its ✕ does (set by the shell: Help's tour of writing, taken on a page). */
  close: () => void = () => {};

  // ---- From the backend (load) ----
  monitors = $state<MonitorInfo[]>([]);
  presets = $state<Record<string, Rhythm> | null>(null);
  autostart = $state(false);
  /** Global shortcuts another app holds (they do nothing until changed). */
  taken = $state<string[]>([]);
  info = $state<DataInfo | null>(null);

  // ---- Keyboard: the shortcut being recorded (KeyboardPage's effect; the shell's Ctrl+F waits) ----
  recording = $state<keyof Shortcuts | null>(null);
  keyError = $state<{ which: keyof Shortcuts; msg: string } | null>(null);
  /** (The Space that cancelled a recording must not start it again as it lifts on Cancel.) */
  cancelledAt = -1e9;

  // ---- Window ----
  width = $derived(store.win.width);
  preset = $derived(presetName(this.width));
  monitor = $derived((store.settings.monitor as string) || "mouse");
  /** The screen it shows on, for the contents' line: "mouse", the fixed screen's number (1-based),
   * or undefined while that screen isn't connected (never another screen's number). */
  screenNo = $derived.by((): "mouse" | number | undefined => {
    if (this.monitor === "mouse") return "mouse";
    const i = this.monitors.findIndex((m) => m.key === this.monitor);
    return i < 0 ? undefined : i + 1;
  });
  /** The drawing of the screens, as they are arranged. */
  screens = $derived.by(() => {
    const monitors = this.monitors;
    if (!monitors.length) return null;
    const minX = Math.min(...monitors.map((m) => m.x));
    const minY = Math.min(...monitors.map((m) => m.y));
    const maxX = Math.max(...monitors.map((m) => m.x + m.width));
    const maxY = Math.max(...monitors.map((m) => m.y + m.height));
    const W = maxX - minX;
    const H = maxY - minY;
    // (In parts of the whole, in %: the drawing takes the room there is, settings.css. In the order
    // they stand, left to right, each keeping its number: the arrows go from one to its neighbour.)
    return {
      ratio: W / H,
      boxes: monitors.map((m, i) => ({ m, n: i + 1, left: ((m.x - minX) / W) * 100, top: ((m.y - minY) / H) * 100, w: (m.width / W) * 100, h: (m.height / H) * 100 })).sort((a, b) => a.left - b.left || a.top - b.top),
    };
  });
  // (The nearest of the three, as Dobo keeps it: window.rs edge_wait.)
  edgeWait = $derived.by(() => {
    const ms = store.settings.edge_wait;
    return typeof ms !== "number" || !Number.isFinite(ms) ? 0 : ms >= 750 ? 1000 : ms >= 250 ? 500 : 0;
  });

  // ---- Days ----
  wh = $derived(store.workHours);
  day = $derived(store.day);
  defaultPreset = $derived(((store.settings.deadline_preset as PresetName) || "normal") as PresetName);
  customDefault = $derived((store.settings.deadline_custom as Rhythm | undefined) ?? this.presets?.normal ?? null);
  tidy = $derived<Tidy>({ daily: true, time: "17:30", when_many: true, many: 10, ...((store.settings.tidy as Partial<Tidy>) ?? {}) });

  // ---- General ----
  dm = $derived(look.darkMode);
  langChoice = $derived(readChoice(store.settings.language));
  clock12 = $derived(isHour12(store.settings.clock));

  // ---- Calendar and Wall ----
  calOpenOn = $derived(openOn(store.settings));
  calNames = $derived(calendarNames(store.settings));
  wallOpens = $derived(wallOpenOn(store.settings));
  wallWheels = $derived(wallWheel(store.settings));

  // ---- Your notes ----
  importMsg = $state<Words>("");
  backups = $state<BackupInfo[]>([]);
  /** The backups list has come (false until then, and while it can't be read: the folder out of
   * reach), so an empty list says "none" only when it is known. */
  backupsKnown = $state(false);
  /** The backups folder can't be read (its drive unplugged): its backups aren't in the list. */
  outOfReach = $state(false);
  /** The newest backup, for the contents' line: undefined while not known, null when none. */
  lastBackup = $derived(!this.backupsKnown ? undefined : this.backups.length ? Math.max(...this.backups.map((b) => b.at)) : null);
  backupFail = $state<BackupStatus | null>(null);
  backupDir = $state("");
  backupMsg = $state<Words>("");
  confirmRestore = $state<string | null>(null);
  keptRestore = $state<string | null>(null);
  openMsg = $state<Words>("");
  /** The backups folder is on the same drive (or share) as the notes: inside the data folder (the
   * default), or anywhere else on that drive. */
  backupsWithNotes = $derived.by(() => !!this.info && sameDrive(this.backupDir, this.info.dir));
  /** The backups by kind (each keeps its own last few). */
  backupGroups = $derived(groupBackups(this.backups));

  // ---- Updates (src/lib/updates.svelte.ts; its words: src/lib/updateWords.ts) ----
  upd = $derived(updates.v);
  updAuto = $derived(store.settings.update_auto !== false);
  updState = $derived(updateState(this.upd));
  // (A development or test build never looks: nothing said about the daily check there.)
  updWords = $derived(updateWords(this.upd, this.updAuto && this.info?.kind !== "dev", when));

  /** What Settings fetches as it opens (the shell calls it from an `$effect`, never at mount). */
  load() {
    store.backend.listMonitors().then((m) => (this.monitors = m));
    // (The sizes that fit: the screen may have changed since the panel opened, at the same scale.)
    if (store.win.mode === "docked") void store.refreshWindow();
    rhythmPresets().then((p) => (this.presets = p));
    store.backend
      .getAutostart()
      .then((on) => (this.autostart = on))
      .catch(() => {});
    store.backend
      .shortcutsTaken()
      .then((w) => (this.taken = w))
      .catch(() => {});
    void this.loadBackups();
    store.backend
      .dataInfo()
      .then((d) => (this.info = d))
      .catch(() => {});
  }

  // ---- Window ----
  async setMode(mode: "docked" | "floating") {
    await store.setSetting("mode", mode);
    await store.refreshWindow();
    await store.backend.applyWindow();
  }
  async setSide(side: "right" | "left") {
    await store.setSetting("side", side);
    await store.refreshWindow();
    await store.backend.applyWindow();
  }
  /** Narrow to Widest: shortcuts for this screen's width (it can also be dragged). */
  async setWidth(w: number) {
    await store.resizeDocked(w, false, true);
  }
  async setMonitor(key: string) {
    await store.setSetting("monitor", key);
    await store.backend.applyWindow();
  }

  // ---- Days ----
  setWh(p: Partial<WorkHours>) {
    store.setWorkHours({ ...this.wh, ...p });
  }
  setDay(p: Partial<typeof store.day>) {
    store.setSetting("day", { ...this.day, ...p });
  }
  setTidy(p: Partial<Tidy>) {
    store.setSetting("tidy", { ...this.tidy, ...p });
  }

  // ---- General ----
  async setAuto(on: boolean) {
    this.autostart = on;
    try {
      await store.backend.setAutostart(on);
    } catch {
      this.autostart = !on;
    }
  }
  setLanguage(c: LangChoice) {
    if (c === (askedLanguage() ?? this.langChoice)) return;
    void switchLanguage(c, () => store.setSetting("language", c), this.scope);
  }
  setClock(v: "12" | "24") {
    if (v === (this.clock12 ? "12" : "24")) return;
    // (At once here; Rust tells the other window and uses it for the notifications.)
    i18n.hour12 = v === "12";
    void store.setSetting("clock", v);
  }

  // ---- Your notes ----
  /** What the last reading of the backups said when it failed: gone once they are read again (the
   * drive back), unless another word took its place. */
  private readFail = "";
  async loadBackups() {
    try {
      // (The folder first: when its list can't be read, its row still says which folder to mend.)
      this.backupDir = await store.backend.backupFolder();
      try {
        const { backups, out_of_reach } = await store.backend.backupList();
        this.backups = backups;
        this.outOfReach = out_of_reach;
        this.backupsKnown = !out_of_reach;
        // (Gone with its folder: its question too, or it would take an Esc unseen.)
        if (!backups.some((b) => b.path === this.confirmRestore)) this.confirmRestore = null;
      } catch (e) {
        this.backupsKnown = false;
        throw e;
      }
      const st = await store.backend.backupStatus();
      this.backupFail = st.error || st.notice ? st : null;
      if (this.readFail && this.backupMsg === this.readFail) this.backupMsg = "";
      this.readFail = "";
    } catch (e) {
      this.backupMsg = this.readFail = String(e);
    }
  }
  async backupNow() {
    this.backupMsg = () => t("Backing up…");
    try {
      const b = await store.backend.backupNow();
      this.backupMsg = () => t("Backed up ({size}).", { size: fileSize(b.bytes) });
      await this.loadBackups();
    } catch (e) {
      this.backupMsg = () => t("Couldn’t back up: {error}", { error: String(e) });
    }
  }
  async chooseFolder() {
    const p = await store.backend.pickFolder();
    if (!p) return;
    await store.setSetting("backup_dir", p);
    await this.loadBackups();
  }
  /** "Keep mine": the question goes, the keyboard back on that row's Restore…. */
  keepMine() {
    this.keptRestore = this.confirmRestore;
    this.confirmRestore = null;
  }
  async restore(path: string) {
    // (The keyboard back on that row's Restore…, as Keep mine gives it.)
    this.keptRestore = path;
    this.confirmRestore = null;
    this.backupMsg = () => t("Restoring…");
    try {
      await store.backend.backupRestore(path);
      // Undo steps recorded before point at notes and lines that were just replaced.
      store.history.clear();
      await store.reload({ tidy: true });
      this.backupMsg = () => t("Restored. Your notes from before are kept as a backup too.");
      await this.loadBackups();
    } catch (e) {
      this.backupMsg = () => t("Couldn’t restore: {error}", { error: String(e) });
    }
  }
  async importAgain() {
    this.importMsg = () => t("Reading Sticky Notes…");
    try {
      const n = await store.backend.importStickyNotes();
      await store.reload();
      this.importMsg = () => (n ? t("Added {n} notes from Sticky Notes.", { n }) : t("Nothing new to bring in from Sticky Notes."));
    } catch (e) {
      this.importMsg = () => t("Couldn’t read Sticky Notes: {error}", { error: String(e) });
    }
  }
  kindNote(d: DataInfo): string {
    if (d.kind === "installed") return t("Installed on this computer. Updating or reinstalling keeps your notes.");
    if (d.kind === "dev") return t("A development build, with notes of its own in the project folder.");
    if (d.kept_existing) return t("Portable, using the notes already on this computer.");
    if (d.fallback) return t("Portable, but the folder next to {app}.exe can’t be written: the notes are in your user profile.", { app: APP_NAME });
    return t("Portable: your notes stay in the data folder next to {app}.exe, with your pictures and backups unless you chose another folder for them. Move or copy the whole folder.", { app: APP_NAME });
  }
  async openData() {
    try {
      this.openMsg = "";
      await store.backend.openDataFolder();
    } catch (e) {
      this.openMsg = () => t("Couldn’t open the folder: {error}", { error: String(e) });
    }
  }
}

const KEY = Symbol("settings-state");
/** The shell gives its state to its pages. */
export function setSettingsState(s: SettingsState): SettingsState {
  return setContext(KEY, s);
}
/** A page's way to the shell's state. */
export function settingsState(): SettingsState {
  return getContext<SettingsState>(KEY);
}
