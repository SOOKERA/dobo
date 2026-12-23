// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the menus of a thing gain once there are pages: "This is a…", or, once it is something, "This is
// something else…". In a note's menu (NoteMenu), a board's and a pinned note's (PlaceMenu), a waiting
// note's (WaitingRow), a page's "⋯" (PageTools): each shows these lines, in order, and calls `run` with
// where its own menu was: the question takes its place.
import { t } from "./i18n.svelte";
import { kindOfRef, noteOfRef } from "./kinds.svelte";
import { kindsUi, type At } from "./kindsUi.svelte";
import { inMemory } from "./sample";
import { store } from "./store.svelte";
import { isKindBoard } from "./things.svelte";
import type { Ref } from "./types";

export interface KindLine {
  label: string;
  /** Icon.svelte's. */
  icon?: string;
  /** `keep`: what lets go of something held while the question is open (kindsUi.svelte.ts). */
  run: (at: At, keep?: () => void) => void;
}

/** Whether one may say what this is: once a first page exists, anything there but the Inbox, the tour's
 * samples, and the board of a kind ("Books" is no Book; told already that it is something, it can still be
 * taken back). */
function mayAsk(of: Ref): boolean {
  if (!store.begun) return false;
  const id = noteOfRef(of);
  const n = id == null ? undefined : store.noteById(id);
  if (id != null && (!n || n.archived || store.inboxIds.has(id) || inMemory(id))) return false;
  const board = "place" in of ? of.place : n && store.boardOfNote(n)?.id;
  if (id == null && (board == null || !store.boardSpaces.has(board))) return false;
  return board == null || !isKindBoard({ id: board }) || !!kindOfRef(of);
}

export function kindLines(of: Ref): KindLine[] {
  if (!mayAsk(of)) return [];
  const is = kindOfRef(of);
  // (Its icon, as every line of these menus has one: what it is now, else the star a kind with a name that says
  // nothing is given.)
  return [{ label: is ? t("This is something else…") : t("This is a…"), icon: is?.symbol ?? "star", run: (at, keep) => kindsUi.askKind(of, at, keep) }];
}
