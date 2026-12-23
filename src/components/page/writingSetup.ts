// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the writing needs from the rest of Dobo, given in one place whoever shows a page first (the
// page view, a Wall): its words, its pictures, what a link shows, what draws its lists, and the lasting mark its copies
// carry. (The editor's own file never asks the store: lib/writing/setup.ts.)
import { i18n, t, type Key } from "../../lib/i18n.svelte";
import { thingLook } from "../../lib/links.svelte";
import { store } from "../../lib/store.svelte";
import { configureWriting } from "../../lib/writing";
import { listSetup, warmLists } from "../lists/drawList";
import { pictureUrl } from "./pictures";

/** Called as a page is about to be drawn (never by a rehearsal: it may keep the mark). */
export function setUpWriting(): void {
  // (A picture copied from one page to another comes back after a restart too.)
  let mark = store.settings.clipboard_mark;
  if (typeof mark !== "string" || mark.length < 16) {
    mark = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    void store.setSetting("clipboard_mark", mark);
  }
  configureWriting({ t: (k, p) => t(k as Key, p), lang: i18n.lang, pictureUrl, clipboardMark: mark as string, thing: thingLook, ...listSetup });
  warmLists();
}
