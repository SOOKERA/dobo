// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the vault (see fr.ts): what a detail's value says (lib/cells.ts), and the Undo steps of
// kinds and details (lib/kinds.svelte.ts).
import type { Entry } from "../i18n.svelte";

export const vaultDetails = {
  // A tick, as words.
  Yes: "Oui",
  No: "Non",
  // Why a calculation gives nothing.
  "This would divide by zero.": "Cela diviserait par zéro.",
  "This goes round in circles.": "Cela tourne en rond.",
  "There are words where a number or a date goes.": "Il y a des mots là où il faut un nombre ou une date.",
  "It reads “{a}”, which was taken out.": "Il lit « {a} », qui a été retiré.",
  "A detail it reads isn’t there any more.": "Un détail dont il a besoin n’existe plus.",
  "This number is too big for Dobo.": "Ce nombre est trop grand pour Dobo.",
  "This Dobo can’t read this calculation.": "Cette version de Dobo ne sait pas lire ce calcul.",
  "It says “{a}”, from before it was this type.": "On y lit « {a} », d’avant son changement de type.",
  // What Undo and Redo say.
  "What it is": "Ce que c’est",
  "It is what it was before": "C’est de nouveau ce que c’était",
  "Changed again": "Changé de nouveau",
  "Detail changed": "Détail modifié",
  "Old value back": "Ancienne valeur rétablie",
  "New value back": "Nouvelle valeur rétablie",
  "Detail added": "Détail ajouté",
  "Detail taken out": "Détail retiré",
  "Detail added again": "Détail ajouté de nouveau",
  "Detail back": "Détail rétabli",
  "Detail taken out again": "Détail retiré de nouveau",
  "Details changed": "Détails modifiés",
  "Details as they were": "Détails comme avant",
  "Details changed again": "Détails modifiés de nouveau",
  "Taken out of Dobo": "Retiré de Dobo",
  "Back, with its details": "Rétabli, avec ses détails",
  "Taken out of Dobo again": "Retiré de Dobo de nouveau",
} satisfies Record<string, Entry>;
