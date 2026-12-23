// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the vault (see fr.ts): links to anything, « Cité dans », notes waiting in the Inbox, the Page button, Recent, Markdown.
// A part of its own, so pieces of work never share one. (Plain spaces before : ; ? ! and inside
// « »: t() makes them the right ones.)
import type { Entry } from "../i18n.svelte";

export const vaultLinks = {
  "Link to…": "Lier à…",
  "Link to": "Lier à",
  "Remove its link": "Retirer son lien",
  "Find a board or a note": "Chercher un tableau ou une note",
  "Linked now": "Lien actuel",
  "Linked to “{name}”": "Ligne liée à « {name} »",
  "Make a page “{name}”": "Créer la page « {name} »",
  "In the Archive": "Dans les archives",
  "Linked from": "Cité dans",
} satisfies Record<string, Entry>;
