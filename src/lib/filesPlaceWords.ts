// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The words for where the pictures and files are (src-tauri/src/filesplace.rs), for Settings ›
// Your notes › Pictures and files and Settings › Your notes › Backups: what each of the folder's
// refusals says, a move that stopped, a folder there that isn't Dobo's (`lost`) with the way out
// (Forget that folder), and a backup made while their folder was away. Every code
// Rust refuses with has its words here (filesPlaceWords.test.ts reads filesplace.rs to be sure).
import { t, type Key } from "./i18n.svelte";
import type { FilesPlace } from "./types";

/** filesplace.rs's refusals (`plan`; `cancel`'s "switched" and "moving"; `forget_place`'s
 * "not-away"), each with its words. */
export const REFUSAL_WORDS = {
  full: "Not enough room there.",
  "not-writable": "Dobo can’t write in that folder.",
  "inside-data": "That folder is inside Dobo’s own data. Choose another one.",
  "not-empty": "There’s already a Dobo folder there with other things in it. Choose another folder.",
  "another-dobo": "Another Dobo keeps its pictures and files there. Choose another folder.",
  moving: "A move is under way. Wait for it to finish.",
  away: "The folder they’re in now isn’t connected. Connect it first, then choose again.",
  switched: "Your notes already use the new folder, so it can only be finished: Try again.",
  "not-away": "That folder is connected, so its pictures and files can come back: use “Back to the default folder”.",
} as const satisfies Record<string, Key>;

export type Refusal = keyof typeof REFUSAL_WORDS;

/** What a refused choice, move back or cancel says (`filesPlaceChoose`, `filesPlaceDefault`,
 * `filesPlaceCancel`): its words, or, for an error that isn't one of the refusals, what Rust said
 * (already in the language). */
export function refusalWords(e: unknown): string {
  const s = String(e);
  return Object.hasOwn(REFUSAL_WORDS, s) ? t(REFUSAL_WORDS[s as Refusal]) : s;
}

/** A move that stopped (`FilesPlace.stuck`), in words: what happened (`said`), then what Try again
 * and Cancel do (`next`). While it waits for a drive it carries on by itself, and
 * Cancel can give it up (the drive may never come back). */
export function stuckWords(stuck: NonNullable<FilesPlace["stuck"]>): { said: string; next: string } {
  if (stuck.why === "away")
    return {
      said: t("The move to {path} waits for a drive that isn’t connected. It carries on by itself once it’s back.", { path: stuck.to }),
      next: t("Cancel gives it up: your pictures and files stay where your notes find them now."),
    };
  return {
    said: t("The move to {path} stopped: {why}", { path: stuck.to, why: stuck.why }),
    next: stuck.switched ? t(REFUSAL_WORDS.switched) : `${t("Try again carries it on.")} ${t("Cancel gives it up: your pictures and files stay where your notes find them now.")}`,
  };
}

/** The folder chosen, connected, whose "Dobo" folder isn't this Dobo's (`FilesPlace.lost`: no
 * mark of this Dobo's in it), in words: what happened (`said`), then what follows (`next`). */
export function lostWords(path: string): { said: string; next: string } {
  return {
    said: t("{path} is connected, but the Dobo folder in it isn’t this Dobo’s: another drive may be under the same letter, or the folder was deleted.", { path }),
    next: t("Its pictures and files show again once the right one is back. New ones wait on this PC."),
  };
}

/** The folder chosen hasn't answered yet (`FilesPlace.looking`). */
export const lookingWords = (drive: string): string => t("{drive} hasn’t answered yet. Its pictures and files show as soon as it does.", { drive });

/** The way out for a folder chosen that's away for good (`reachable` false, `lost` or not):
 * Forget that folder (`filesPlaceForget`), its button and what it does. */
export const forgetWords = (): { button: string; says: string } => ({
  button: t("Forget that folder"),
  says: t("Dobo goes back to the default folder and keeps what waits on this PC. Nothing comes from that folder: its pictures and files show as missing until you choose it again."),
});

/** A backup made while Dobo couldn't use the folder chosen for pictures and files (its drive away,
 * its mark gone, no answer yet: `BackupInfo.files_away`): said after its date, as "in the data folder" is. */
export const backupFilesAwayWords = (): string => t("without some pictures and files (Dobo couldn’t reach them)");
