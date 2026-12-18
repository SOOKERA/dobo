// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French: the Settings tour (« Visite des paramètres »), its five steps and its row under Help.
// The buttons reuse the quick tour's words.
import type { Entry } from "../i18n.svelte";

export const settingsTour = {
  "Settings, in eight pages": "Les Paramètres, en huit pages",
  "Each page holds one kind of setting; the line under its name says what it holds now.": "Chaque page regroupe un type de réglages ; la ligne sous son nom dit ce qu’elle contient maintenant.",
  "Each page holds one kind of setting. Click one: it opens beside the list.": "Chaque page regroupe un type de réglages. Cliquez sur l’une d’elles : elle s’ouvre à côté de la liste.",
  "One page at a time": "Une page à la fois",
  "The arrow at the top left, {keys} or the mouse’s back button brings the list back.": "La flèche en haut à gauche, {keys} ou le bouton Précédent de la souris ramène la liste.",
  "The page shows here; the list stays beside it, one click from any page.": "La page s’affiche ici ; la liste reste à côté, à un clic de chaque page.",
  "Search every page": "Chercher dans toutes les pages",
  "Type a word: what matches comes from every page, under its page’s name, ready to change. {keys} jumps here.":
    "Tapez un mot : ce qui correspond vient de toutes les pages, sous le nom de sa page, prêt à être changé. {keys} vous amène ici.",
  // (The word the tour types in the search, a letter at a time.)
  "dark (sample search)": "sombre",
  "The keys, on one page": "Les touches, sur une page",
  "Keyboard changes your three shortcuts, and opens All keys and gestures: {app}’s keys, and what the mouse does.":
    "Clavier change vos trois raccourcis et ouvre Toutes les touches et les gestes : les touches de {app}, et ce que fait la souris.",
  "Tours and help": "Visites et aide",
  "Every tour again, this one too, and Report a problem when something goes wrong.": "Toutes les visites à refaire, celle‑ci aussi, et Signaler un problème quand quelque chose ne va pas.",
  "Settings tour, step {a} of {b}": "Visite des paramètres, étape {a} sur {b}",
  "Tour of Settings": "Visite des paramètres",
  "Five short steps in Settings itself: its pages, the search, the keys.": "Cinq étapes dans les Paramètres eux-mêmes : les pages, la recherche, les touches.",
} satisfies Record<string, Entry>;
