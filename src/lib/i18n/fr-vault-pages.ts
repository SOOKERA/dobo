// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A board's page: full, beside it or on its side; the way back to where you were.
import type { Entry } from "../i18n.svelte";

export const vaultPages = {
  // The switch, Page · Columns · Wall
  "Page, columns or wall": "Page, colonnes ou mur",
  "Show the page": "Afficher la page",
  "Show the columns": "Afficher les colonnes",
  "Back to the page": "Retour à la page",
  // A page's bar, at its right
  Pin: "Épingler",
  Unpin: "Désépingler",
  "Page options": "Options de la page",
  "Save as Markdown…": "Enregistrer en Markdown…",
  // The page beside the board: its button, its own two
  "Page beside": "Page à côté",
  "The whole page": "La page entière",
  "Put it away": "La ranger",
  "Beside the board": "À côté du tableau",
  "The page of “{name}”": "La page de « {name} »",
  "Put its page away": "Ranger sa page",
  // The page
  "Name of the board": "Nom du tableau",
  "Couldn’t read the page: {error}": "Impossible de lire la page : {error}",
} satisfies Record<string, Entry>;
