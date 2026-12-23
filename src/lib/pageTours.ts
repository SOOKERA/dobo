// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The short tours drawn by one player (components/page/PageTourPlayer.svelte), each the first time its
// place opens, each replayed from the "?" of that place and Settings › Help:
// - the tour of writing (« Visite des pages »), five stations on a page: writingTourPlan.ts;
// - the page beside (« Visite de la page à côté »), three on a board whose page is tucked at its edge:
//   the edge, its button, the three sides (Page, Columns, Wall);
// - a card's page beside its board, three the first time one comes out there: the page itself, its card's dot
//   (another's takes its place, the same puts it away), its arrows (whole, and beside again). By name the page
//   beside's too: « Visite de la page à côté » takes whichever is out;
// - details (« Visite des détails »), four on a page the first time it is something ("This is a…
//   Book"): its details, its symbol, the board that gathers them all, the totals at the foot.
// Here: each one's stations and words, the setting that says it was seen, its name. Their words in
// French: i18n/fr-vault-tours.ts (the writing's, i18n/fr-writing.ts). Nothing here runs at import.
import type { Key } from "./i18n.svelte";
import { STATION_WORDS, WRITING_STATIONS, type StationWords } from "./writingTourPlan";

export type PageTourId = "writing" | "beside" | "card" | "kinds";

export interface PageTourDef {
  id: PageTourId;
  stations: readonly string[];
  words: Readonly<Record<string, StationWords>>;
  /** Its name: the tab over each station, the "?" menu, Settings › Help. */
  name: Key;
  /** Said to a screen reader as each station shows. */
  step: Key;
  /** The setting that says it was seen (backup.rs `SHOWN_ONCE`, kept from a backup put back). */
  seen: string;
}

/** The page beside, its three stations. */
export const BESIDE_STATIONS = ["edge", "button", "sides"] as const;
export type BesideStation = (typeof BESIDE_STATIONS)[number];

/** A card's page beside its board, its three stations. */
export const CARD_STATIONS = ["page", "dot", "whole"] as const;
export type CardStation = (typeof CARD_STATIONS)[number];

/** Details, its four stations. */
export const KINDS_STATIONS = ["details", "symbol", "board", "total"] as const;
export type KindsStation = (typeof KINDS_STATIONS)[number];

/** The page beside's words. The edge has two: tucked (as it is found the first time), or already out
 * (the person clicked it first: the tour waited until it had come out). */
export const BESIDE_WORDS: Readonly<Record<BesideStation | "edgeOut", StationWords>> = {
  edge: {
    title: "The page beside",
    body: "This board’s page waits at the edge. Point at it to peek; click or pull it out, and the notes make room.",
    caps: {},
  },
  edgeOut: {
    title: "The page beside",
    body: "This board’s page, beside its notes. Pull its edge to make it wider; push it back to the side and it tucks away.",
    caps: {},
  },
  button: {
    title: "Or its button",
    body: "This button, or {keys}, brings the page out and puts it away.",
    caps: { keys: "Ctrl+Shift+E" },
    keys: true,
  },
  sides: {
    title: "Three sides of one board",
    body: "Page shows its page whole, Columns its notes, Wall its notes laid out freely. The page beside keeps the page close to the other two.",
    caps: {},
  },
};

/** A card's page beside its board. */
export const CARD_WORDS: Readonly<Record<CardStation, StationWords>> = {
  page: {
    title: "A note’s page, beside its board",
    body: "It opens here, and the board stays in use next to it. Pull its edge to make it wider; push it back to the side to put it away.",
    caps: {},
  },
  dot: {
    title: "One note after another",
    body: "Click another note’s dot: its page takes this one’s place. The same dot again puts the page away, and so does {esc}.",
    caps: { esc: "Esc" },
    keys: true,
  },
  whole: {
    title: "All the room, when you want it",
    body: "These arrows give the page the whole place; a button at the top right brings it back beside the board. Dobo keeps your choice for the next notes.",
    caps: {},
  },
};

/** Details' words: `{kind}` is the thing's kind ("Book"), `{board}` the board that gathers them
 * ("Books"). */
export const KINDS_WORDS: Readonly<Record<KindsStation, StationWords>> = {
  details: {
    title: "Its details",
    body: "Each {kind} has the same details: add those you want to keep, and fill them in here. Point at the word {kind} anywhere to see them.",
    caps: {},
  },
  symbol: {
    title: "Its symbol",
    body: "It marks each {kind} wherever it shows: its note, Search, links and lists. A click on its word opens its card.",
    caps: {},
  },
  board: {
    title: "The board {board}",
    body: "Every {kind} is listed there, to sort and filter. “Open {board}” on its card takes you there.",
    caps: {},
  },
  total: {
    title: "Totals at the foot",
    body: "On {board}, numbers add up at the foot of the list: a sum, an average, a count. A detail can also be worked out from others.",
    caps: {},
  },
};

export const PAGE_TOURS: Readonly<Record<PageTourId, PageTourDef>> = {
  writing: { id: "writing", stations: WRITING_STATIONS, words: STATION_WORDS, name: "Tour of writing", step: "Tour of writing, step {a} of {b}", seen: "writing_tour_seen" },
  beside: { id: "beside", stations: BESIDE_STATIONS, words: BESIDE_WORDS, name: "Tour of the page beside", step: "Tour of the page beside, step {a} of {b}", seen: "beside_tour_seen" },
  card: { id: "card", stations: CARD_STATIONS, words: CARD_WORDS, name: "Tour of the page beside", step: "Tour of the page beside, step {a} of {b}", seen: "card_tour_seen" },
  kinds: { id: "kinds", stations: KINDS_STATIONS, words: KINDS_WORDS, name: "Tour of details", step: "Tour of details, step {a} of {b}", seen: "kinds_tour_seen" },
};

/** The totals the last station of Details draws in its card (a picture of a table's foot, not anyone's
 * numbers): what each says and its number. */
export const FOOT_SAMPLE: readonly { what: Key; n: number }[] = [
  { what: "Sum", n: 1240 },
  { what: "Average", n: 248 },
];
