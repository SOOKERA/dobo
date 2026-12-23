// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Notes waiting in the Inbox; Page in the entry line.
import type { Entry } from "../i18n.svelte";

export const vaultInbox = {
  // ---- A waiting note carried to a board; its card in Tidy (Tidy.svelte) ----
  "Put it on {board}": "Mettre sur {board}",
  "On which board?": "Sur quel tableau ?",
  "Written today at {time}": "Écrite aujourd’hui à {time}",
  "Written yesterday at {time}": "Écrite hier à {time}",
  "Written {n} days ago at {time}": "Écrite il y a {n} jours à {time}",
  // ---- Move to board… (PlacePicker.svelte), a card that is a board: off the one it is on ----
  "On no board": "Sur aucun tableau",
  // ---- The entry line, Page pointed at or Alt held: what it would do (waiting.svelte.ts `pagePlan`) ----
  "Opens at once, ready to write, then waits in the Inbox": "S’ouvre aussitôt pour écrire, puis attend dans « À trier »",
  "Opens at once, ready to write, as a note on this board": "S’ouvre aussitôt pour écrire : une nouvelle note sur ce tableau",
  "Opens, ready to write": "S’ouvre pour écrire",
  "Opens at once, with your words in it": "S’ouvre aussitôt, avec vos mots dedans",
  "Opens with your words": "S’ouvre avec vos mots",
  "Added at the end of its page": "Ajouté à la fin de sa page",
  "At the end of its page": "À la fin de sa page",
} satisfies Record<string, Entry>;
