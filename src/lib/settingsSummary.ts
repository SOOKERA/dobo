// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What each page holds now, in one quiet line under its name in the contents (A): "Follow
// Windows · English · 24-hour" (items joined with " · ", zeros left out). Pure:
// the caller passes what it reads (store, look, updates, the state's fetched data); a field it
// doesn't know yet (undefined) says nothing rather than something wrong.
import { APP_NAME } from "./app";
import { clockTime, dayMonth, dayMonthYear, keysText, t, type Key } from "./i18n.svelte";
import type { PageKey } from "./settingsNav";

/** What a summary reads. Every field optional: a page says what it knows. */
export interface SummaryInput {
  /** General */
  appearance?: "light" | "dark" | "windows" | "hours";
  lang?: "en" | "fr";
  clock12?: boolean;
  /** Window */
  mode?: "docked" | "floating";
  side?: "left" | "right";
  onTop?: boolean;
  width?: number;
  preset?: string | null;
  screens?: number;
  /** "mouse", or a fixed screen's number (1-based). */
  screen?: "mouse" | number;
  /** Days and reminders */
  day?: { start: string; end: string };
  workOn?: boolean;
  rhythm?: "gentle" | "normal" | "insistent" | "custom";
  /** Calendar and Wall */
  calendarOpensOn?: string;
  /** Keyboard */
  shortcuts?: { toggle: string; dump: string; search: string };
  /** Your notes: the newest backup (ms; null: none at all; undefined: not known yet), whether the
   * daily backup is on, the counts. */
  lastBackup?: number | null;
  backupAuto?: boolean;
  archived?: number;
  trashed?: number;
  /** Updates and about */
  version?: string;
  /** updateWords.ts' updateState, and whether the last check failed. */
  update?: "idle" | "checking" | "ready" | "out" | "current";
  updateError?: boolean;
  /** The version downloaded and ready (or out). */
  latest?: string | null;
  kind?: "installed" | "portable" | "dev";
  /** Now (ms), for "today" and "yesterday". */
  now?: number;
}

const APPEARANCE: Record<NonNullable<SummaryInput["appearance"]>, Key> = { light: "Light", dark: "Dark", windows: "Follow Windows", hours: "By hours" };
const RHYTHM: Record<NonNullable<SummaryInput["rhythm"]>, Key> = { gentle: "Gentle rhythm", normal: "Normal rhythm", insistent: "Insistent rhythm", custom: "Custom rhythm" };
const OPENS_ON: Record<string, Key> = { last: "Opens on the last used", agenda: "Opens on the Agenda", week: "Opens on the week", month: "Opens on the month" };
/** As the Updates line says it, after "Dobo 1.5.3" (French: « installé », of Dobo). */
const KIND: Record<NonNullable<SummaryInput["kind"]>, Key> = { installed: "Installed (Dobo)", portable: "Portable", dev: "Development build" };
/** Each language's name in its own language (as Settings' language switch shows them). */
const LANG_NAME = { en: "English", fr: "Français" } as const;
/** The calendar keys and the wall's (fixed: Calendar and Wall's own rows). */
const CALENDAR_KEYS = "Ctrl+Shift+A";
const WALL_KEYS = "Ctrl+Shift+W";

/** "08:00" as the clock shows it ("8:00 AM" on the 12-hour clock). */
function time(hm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  return m ? clockTime(Number(m[1]), Number(m[2])) : hm;
}

/** Days between two moments, by the calendar (0 today, 1 yesterday). */
function daysAgo(at: number, now: number): number {
  const a = new Date(at);
  const b = new Date(now);
  const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((db - da) / 86_400_000);
}

const join = (items: (string | false | null | undefined)[]) => items.filter((s): s is string => !!s).join(" · ");

function general(i: SummaryInput): string {
  return join([
    i.appearance && t(APPEARANCE[i.appearance]),
    i.lang && LANG_NAME[i.lang],
    i.clock12 !== undefined && t(i.clock12 ? "12-hour (AM/PM)" : "24-hour"),
  ]);
}

function window_(i: SummaryInput): string {
  const floating = i.mode === "floating";
  const mode = !i.mode ? null : floating ? join([t("Floating (window)"), i.onTop && t("Always on top")]) : i.side ? t(i.side === "left" ? "Docked, on the left" : "Docked, on the right") : null;
  // A floating window has a size of its own: the docked width says nothing about it.
  const width = floating || i.width === undefined ? null : i.preset ? t(i.preset as Key) : t("Custom · {n} px", { n: Math.round(i.width) });
  const n = i.screens ?? 0;
  const screens = n < 2 ? null : i.screen === "mouse" || i.screen === undefined ? t("{n} screens", { n }) : t("Screen {n}", { n: i.screen });
  return join([mode, width, screens]);
}

function days(i: SummaryInput): string {
  return join([
    i.day && t("My day {start} – {end}", { start: time(i.day.start), end: time(i.day.end) }),
    i.workOn !== undefined && t(i.workOn ? "Work hours on" : "No work hours"),
    i.rhythm && t(RHYTHM[i.rhythm]),
  ]);
}

function calwall(i: SummaryInput): string {
  const opens = i.calendarOpensOn ? OPENS_ON[i.calendarOpensOn] : undefined;
  return join([keysText(CALENDAR_KEYS), keysText(WALL_KEYS), opens && t(opens)]);
}

function keyboard(i: SummaryInput): string {
  const s = i.shortcuts;
  return s ? join([s.toggle, s.dump, s.search].map(keysText)) : "";
}

function backedUp(i: SummaryInput): string | null {
  // Off says so first: what's kept then is only what you make by hand.
  if (i.backupAuto === false) return t("Daily backup off");
  if (i.lastBackup === undefined) return null;
  if (i.lastBackup === null) return t("No backup yet");
  const ago = daysAgo(i.lastBackup, i.now ?? Date.now());
  if (ago <= 0) return t("Backed up today");
  if (ago === 1) return t("Backed up yesterday");
  // (Another year's says its year: without it, one from last November reads as this November's.)
  const day = new Date(i.lastBackup);
  return t("Backed up on {day}", { day: (day.getFullYear() === new Date(i.now ?? Date.now()).getFullYear() ? dayMonth : dayMonthYear)(day) });
}

function notes(i: SummaryInput): string {
  return join([backedUp(i), !!i.archived && t("{n} archived", { n: i.archived }), !!i.trashed && t("{n} in the Trash", { n: i.trashed })]);
}

function help(): string {
  return join([t("Quick tour"), t("All keys and gestures"), t("Report a problem")]);
}

function updates(i: SummaryInput): string {
  const where =
    i.update === "checking"
      ? t("Checking…")
      : i.update === "ready" && i.latest
        ? t("{version} ready", { version: i.latest })
        : // A newer one found but not ready: the check worked, even if its download didn't (the
          // page says why under its line).
          i.update === "out" && i.latest
          ? t("{version} is out", { version: i.latest })
          : i.updateError
            ? t("Couldn’t check")
            : i.update === "current"
              ? t("Up to date")
              : null;
  return join([i.version && `${APP_NAME} ${i.version}`, where, i.kind && t(KIND[i.kind])]);
}

/** A page's line in the contents. */
export function summaryOf(page: PageKey, input: SummaryInput): string {
  switch (page) {
    case "general":
      return general(input);
    case "window":
      return window_(input);
    case "days":
      return days(input);
    case "calwall":
      return calwall(input);
    case "keyboard":
      return keyboard(input);
    case "notes":
      return notes(input);
    case "help":
      return help();
    case "updates":
      return updates(input);
  }
}
