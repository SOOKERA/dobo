// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// "Save as Markdown…": one page (its ⋯ menu), or everything (Settings › Your notes). Rust asks where
// and writes, never over anything (export.rs); the words being typed are saved first, or nothing is
// written: a file never lacks what is on screen. Then what was saved is said, and what couldn't be
// in it (pictures on a drive that isn't there).
import { desk } from "./desk.svelte";
import { t } from "./i18n.svelte";
import { page } from "./page.svelte";
import { store } from "./store.svelte";
import type { Exported, Ref, VaultAnswer } from "./types";
import { vaultWords } from "./vaultWords";

/** One at a time: a second press while the first one's dialog is open does nothing. */
let under = false;

/** Everything typed is in the notes file (asked: their page's, or every page's). */
async function allSaved(of: Ref | null): Promise<boolean> {
  await page.flushWriting({ id: 0, wait: false }, store.backend);
  const note = of && ("note" in of ? of.note : store.thingOf(of)?.note_id);
  const pages = note != null ? [{ note }] : of && "place" in of ? [{ place: of.place }] : store.pages.map((p) => ({ note: p.note }));
  // (A page refused as too big, or a disk full: it says so itself, and is tried again.)
  return !pages.some((p) => desk.pageOf(p)?.trouble);
}

async function save(of: Ref | null, ask: () => Promise<VaultAnswer<Exported> | null>, said: (done: Exported) => string): Promise<boolean> {
  if (under) return false;
  under = true;
  try {
    if (!(await allSaved(of))) {
      store.showToast(() => t("Your last words aren’t saved yet, so they wouldn’t be in it. Try again in a moment."), undefined, 6500);
      return false;
    }
    const done = await ask();
    if (!done) return false;
    if (!done.ok) {
      if (vaultWords(done)) store.showToast(() => vaultWords(done), undefined, 6500);
      return false;
    }
    const words = () => (done.missing ? t("{words}. {n} pictures or files aren’t here now, so they aren’t in it", { words: said(done), n: done.missing }) : said(done));
    // (A folder on another computer is opened by hand: Dobo opens those only once allowed.)
    const show = done.path.startsWith("\\\\")
      ? undefined
      : { label: () => t("Show it"), run: () => void store.backend.reveal(done.path).catch((e) => store.showToast(() => t("Couldn’t open the folder: {error}", { error: String(e) }), undefined, 5200)) };
    store.showToast(words, show, done.missing ? 12_000 : 8000);
    return true;
  } catch (e) {
    store.showToast(() => t("Couldn’t save as Markdown: {error}", { error: String(e) }), undefined, 8000);
    return false;
  } finally {
    under = false;
  }
}

/** One page, its pictures and files beside it. False: cancelled, or refused (said). */
export const saveAsMarkdown = (of: Ref): Promise<boolean> =>
  save(
    of,
    () => store.backend.exportPage(of),
    (done) => (done.files ? t("Saved as Markdown, its {n} pictures and files beside it", { n: done.files }) : t("Saved as Markdown")),
  );

/** Everything, into a new folder where the person chooses. */
export const saveAllAsMarkdown = (): Promise<boolean> =>
  save(
    null,
    () => store.backend.exportAll(),
    (done) => t("{n} pages saved as Markdown", { n: done.pages }),
  );
