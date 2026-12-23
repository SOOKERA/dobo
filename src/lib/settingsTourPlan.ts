// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Settings tour's plan (pure, for tests): its five steps, what each points at and where
// Settings shows in each layout, its words, when it may start by itself, where its bubble sits,
// and when it counts as seen. Nothing here touches the page.
import { placeBubble } from "./tourPlan";
import type { Box4 } from "./motion";
import type { Key } from "./i18n.svelte";
import type { Layout, Place } from "./settingsNav";

export const STEPS = ["pages", "page", "search", "keys", "help"] as const;
export type SettingsStepId = (typeof STEPS)[number];
/** The setting that says it was seen (ms), kept like the Wall's (backup.rs SHOWN_ONCE). */
export const SETTINGS_TOUR_SEEN = "settings_tour_seen";

// ---- Starting by itself ----

/** Settings' own opening motion (motion.ts `sheet`), then the quiet before the tour starts. */
export const OPENING_MS = 280;
export const QUIET_MS = 400;
/** The sheet at least this big (px) for the tour to start by itself (asked for, it starts all
 * the same). */
export const MIN_W = 360;
export const MIN_H = 420;

/** What Settings is doing at the moment the tour would start by itself. */
export interface StartCtx {
  /** Opened at a place (F1, the "?" menu, Back from the Archive…): not a plain opening. */
  at: boolean;
  /** Seen once already (`settings_tour_seen`). */
  seen: boolean;
  /** What the search field holds. */
  query: string;
  /** A shortcut is being recorded (Keyboard › Change). */
  recording: boolean;
  /** The window hidden, or only its strip of titles showing (peeking). */
  hidden: boolean;
  /** The sheet's size (px). */
  w: number;
  h: number;
  /** Something else shows over Settings (a menu, a dialog, another tour). */
  covered: boolean;
}

/** Whether the tour starts by itself now. Otherwise it waits for the next plain opening (nothing
 * is noted: it isn't seen). */
export function mayStart(c: StartCtx): boolean {
  if (c.at || c.seen || c.covered || c.hidden || c.recording) return false;
  if (c.query.trim()) return false;
  return c.w >= MIN_W && c.h >= MIN_H;
}

// ---- Closing ----

/** How it closed: Done (the last step's button), Skip (the first step's Back), ×, Esc, or
 * Settings closing under it ("gone"). */
export type SettingsTourWhy = "done" | "skip" | "x" | "esc" | "gone";

/** Whether a close counts as seen (it never starts by itself again): every close the person made,
 * and Settings closing under it once past the first step. Settings closed on the first step (by
 * reflex, in a hurry) brings it back at the next plain opening. */
export function seenBy(why: SettingsTourWhy, furthest: number): boolean {
  return why !== "gone" || furthest >= 1;
}

// ---- Where Settings shows, and what each step points at ----

/** Where Settings shows for a step (null: wherever it is). A's list on the first, fourth and fifth
 * (the rows are there); the Window page on the second and third (the search's results show over
 * it, and Back from the third finds it again); B's column shows on every step, its General first. */
export function placeOf(step: SettingsStepId, layout: Layout): Place | null {
  if (step === "page" || step === "search") return "window";
  if (layout === "A") return "contents";
  return step === "pages" ? "general" : null;
}

/** Where the tour begins, in a layout (the first step's place). */
export const homeOf = (layout: Layout): Place => placeOf("pages", layout)!;

/** What a step lights, in the sheet: `a` (selectors whose boxes join into one window), `below`
 * (the screens' top under it, the search's results: joined to it in A, a second window beside it in
 * B, the bubble then under that one), clipped to
 * `within` (the scroller it shows in); `pad` and `r` the window's room round it and its corners;
 * `cap` the window is cut to leave room for the bubble under it (a tall thing: the list, a page). */
export interface Target {
  a: string[];
  /** Only each selector's first match (a page's first part), not all of them. */
  first?: boolean;
  /** Cut, it ends under one of these whole (the list's rows), never across one. */
  rows?: string;
  /** The screens' top under the field (A: one window with the field; B: a second window beside). */
  below?: "join" | "apart";
  within?: string;
  pad: number;
  r: number;
  cap?: boolean;
  /** Where its bubble sits: under it (above when there's no room), or to its right (B's column). */
  side: "below" | "right";
}

const row = (k: string, layout: Layout): Target =>
  layout === "A"
    ? { a: [`.list [data-page-row="${k}"]`], within: ".list", pad: 3, r: 11, side: "below" }
    : { a: [`.nav [data-page-row="${k}"]`], within: ".nav", pad: 3, r: 11, side: "right" };

export function targetOf(step: SettingsStepId, layout: Layout): Target {
  switch (step) {
    case "pages":
      return layout === "A"
        ? { a: [".list nav.ca-card"], rows: ".list nav.ca-card .ca-row", within: ".list", pad: 6, r: 18, cap: true, side: "below" }
        : { a: [".nav nav.side"], within: ".nav", pad: 6, r: 14, side: "right" };
    case "page":
      // A: the way back (the arrow and the path); B: the page itself, its top.
      return layout === "A"
        ? { a: [".head .back", ".head nav.path .crumb"], pad: 4, r: 12, side: "below" }
        : { a: ['.body .page[data-page="window"] .part'], first: true, within: ".body", pad: 6, r: 16, cap: true, side: "below" };
    case "search":
      return { a: [".find .find-field"], below: layout === "A" ? "join" : "apart", pad: 5, r: 15, cap: true, side: "below" };
    case "keys":
      return row("keyboard", layout);
    case "help":
      return row("help", layout);
  }
}

// ---- Words ----

export interface StepWords {
  title: Key;
  text: Key;
  /** The keys its text names ({keys}), as an accelerator. */
  keys?: string;
}
export function wordsOf(step: SettingsStepId, layout: Layout): StepWords {
  switch (step) {
    case "pages":
      return {
        title: "Settings, in eight pages",
        text: layout === "A" ? "Each page holds one kind of setting; the line under its name says what it holds now." : "Each page holds one kind of setting. Click one: it opens beside the list.",
      };
    case "page":
      return layout === "A"
        ? { title: "One page at a time", text: "The arrow at the top left, {keys} or the mouse’s back button brings the list back.", keys: "Alt+Left" }
        : { title: "One page at a time", text: "The page shows here; the list stays beside it, one click from any page." };
    case "search":
      return { title: "Search every page", text: "Type a word: what matches comes from every page, under its page’s name, ready to change. {keys} jumps here.", keys: "Ctrl+F" };
    case "keys":
      return { title: "The keys, on one page", text: "Keyboard changes your three shortcuts, and opens All keys and gestures: {app}’s keys, and what the mouse does." };
    case "help":
      return { title: "Tours and help", text: "Every tour again, this one too, and Report a problem when something goes wrong." };
  }
}
/** The word the third step types in the search, a letter at a time ("dark" / « sombre »). */
export const SAMPLE: Key = "dark (sample search)";
/** The dialog's own announcement. */
export const SAYS: Key = "Settings tour, step {a} of {b}";

// ---- The bubble ----

/** The window's bottom moved up to the last of `rows` (their bottoms) that ends inside it, so a cut
 * window never ends across a row (unchanged when none does, or it isn't cut). */
export function snapped(t: Box4, full: Box4, rows: number[], pad: number): Box4 {
  if (t.h >= full.h - 0.5) return t;
  const ends = rows.filter((b) => b + pad <= t.y + t.h + 0.5 && b > t.y + pad);
  return ends.length ? { ...t, h: Math.max(...ends) + pad - t.y } : t;
}

/** A window cut to leave room for a bubble `bh` tall under it, in a sheet `H` tall (`m` margin,
 * `gap` between them); never shorter than `min` (then the bubble goes where it can). */
export function capped(t: Box4, bh: number, H: number, most = Infinity, m = 16, gap = 12, min = 72): Box4 {
  const room = H - m - bh - gap - t.y;
  const h = Math.max(Math.min(t.h, most, room), Math.min(t.h, min));
  return { ...t, h };
}

/** The bubble's top-left corner beside `t` in a sheet W × H: to its right (B's column), else
 * under it, above it when there's no room under (tourPlan.ts `placeBubble`). */
export function bubbleAt(t: Box4 | null, bw: number, bh: number, W: number, H: number, side: "below" | "right", fitH = bh, m = 16, gap = 12): { x: number; y: number } {
  if (t && side === "right") {
    const x = t.x + t.w + gap;
    if (x + bw <= W - m) {
      // (Its top level with the thing's top, kept in the sheet.)
      const y = Math.max(m, Math.min(H - m - Math.max(bh, fitH), t.y));
      return { x, y };
    }
  }
  return placeBubble(t, bw, bh, W, H, t ? "below" : "center", fitH, m, gap);
}
