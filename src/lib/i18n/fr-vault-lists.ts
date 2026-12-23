// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the vault (see fr.ts): a list as a table: its columns, sorting, totals, “List” in the block menu.
// A part of its own, so pieces of work never share one. (Plain spaces before : ; ? ! and inside
// « »: t() makes them the right ones.)
import type { Entry } from "../i18n.svelte";

export const vaultLists = {
  // “List” in the block menu, and which one.
  List: "Liste",
  "A list of…": "Une liste de…",
  "Notes of {name}": "Notes de {name}",
  // Its head.
  "{n} in all": "{n} en tout",
  "Name of the list": "Nom de la liste",
  "Shown as": "Affichée en",
  // (« Tableau » is a board: 10-french.)
  Table: "Liste",
  Cards: "Fiches",
  // In what order.
  Sort: "Classer",
  "Sort: {name}": "Classé par : {name}",
  "A to Z": "De A à Z",
  "Z to A": "De Z à A",
  "Smallest first": "Le plus petit d’abord",
  "Largest first": "Le plus grand d’abord",
  "Earliest first": "Le plus tôt d’abord",
  "Latest first": "Le plus tard d’abord",
  "First to last": "Du premier au dernier",
  "Last to first": "Du dernier au premier",
  "No order of its own": "Sans ordre particulier",
  // Its columns.
  Columns: "Colonnes",
  "More about “{name}”": "Options de « {name} »",
  "Move left": "Vers la gauche",
  "Move right": "Vers la droite",
  "As wide as its words": "Largeur de son contenu",
  "Each as wide as its words": "Largeurs du contenu",
  "Hide this column": "Masquer cette colonne",
  "Change “{name}”…": "Modifier « {name} »…",
  // Its lines.
  "Show all {n}": "Afficher les {n}",
  "Show the first {n}": "Afficher les {n} premières",
  "Its name": "Son nom",
  "Add: its name": "Ajouter : son nom",
  "“{name}” is added. A filter keeps it out of this list.": "« {name} » est dans vos notes. Un filtre l’écarte de cette liste.",
  "“{name}” is added, further down.": "« {name} » est dans la liste, plus bas.",
  // Its totals.
  Total: "Total",
  "Total of {name}": "Total de {name}",
  "None (total)": "Aucun",
  Sum: "Somme",
  Average: "Moyenne",
  Smallest: "Minimum",
  Largest: "Maximum",
  Earliest: "Au plus tôt",
  Latest: "Au plus tard",
  "How many": "Combien",
  "Filled in": "Remplis",
  "Done (total)": "Fait",
  // (Names a filter says too: components/lists/sortWords.ts.)
  Progress: "Avancement",
  "Next time": "Prochaine date",
  Status: "État",
} satisfies Record<string, Entry>;
