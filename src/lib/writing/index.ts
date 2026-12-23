// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The writing, as the rest of Dobo sees it (B3 and B4 code against this). The still page is here,
// in the board's own file; the editor is its own file, fetched by loadEditor() in a calm moment
// after the first paint (calm.ts) and never before. Only types come from ProseMirror here.
import type { EditorState, Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { OpenOptions } from "./editor";

export { render, textOf, firstWords, firstPart, refreshPieces } from "./render";
export { startLists, stopLists, drawAgain, drawnIn, withList, listSettings, listHeight, type DrawList, type ListDrawn, type ListTools } from "./pieces";
export { configureWriting, sizeWords, type WritingKey, type WritingSetup, type ThingLook } from "./setup";
export { safeHref } from "./dom";
export * from "./types";
export type { OpenOptions } from "./editor";
export type { EditorState, Transaction, EditorView };

/** The editor's file, once loaded. */
export type EditorModule = typeof import("./editor");

let mod: EditorModule | null = null;
let loading: Promise<EditorModule> | null = null;

/** Fetch the editor's file (once; again after a failed try). */
export function loadEditor(): Promise<EditorModule> {
  loading ??= import("./editor").then(
    (m) => (mod = m),
    (e: unknown) => {
      loading = null;
      throw e;
    },
  );
  return loading;
}

/** The editor's file if it's already here (so a click can open it in the same frame). */
export const editorNow = (): EditorModule | null => mod;

/** Take over the still page in `host` (render(json) already in it) and write. */
export async function openEditor(host: HTMLElement, json: unknown, opts?: OpenOptions): Promise<EditorView> {
  return (await loadEditor()).openEditor(host, json, opts);
}

/** Alt+Enter in the note's "+ Add" (D13): the line at the end of the writing, under the day's
 * "Added" heading, as one transaction for the open editor to dispatch (one writer). Only an open
 * editor has a state, so its file is here. */
export function appendAdded(state: EditorState, text: string, date?: Date): Transaction {
  if (!mod) throw new Error("writing: appendAdded before the editor was loaded");
  return mod.appendAdded(state, text, date);
}
