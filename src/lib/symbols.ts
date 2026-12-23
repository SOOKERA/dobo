// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The symbols a kind may have, in the order they are offered. Kept by these names (`ThingKind.symbol`); one
// of a newer Dobo's is kept as it is and drawn as a plain coloured circle. Each is drawn once, here: lines of
// 2 on a board of 24, plain enough to be told apart 10 px wide. Icon.svelte draws them by name; for what
// can't hold a component (the writing, a list's rows), components/kinds/symbols.css has the same as masks
// (symbols.test.ts keeps the two alike).
export const SYMBOLS = ["book", "person", "project", "task", "place", "recipe", "film", "music", "trip", "tool", "idea", "star"] as const;
export type SymbolName = (typeof SYMBOLS)[number];

export const SYMBOL_ART: Readonly<Record<SymbolName, string>> = {
  book: `<path d="M12 6.5C10 4.9 7.3 4.3 3.5 4.3v13.9c3.8 0 6.5.6 8.5 2.2 2-1.6 4.7-2.2 8.5-2.2V4.3c-3.8 0-6.5.6-8.5 2.2z"/><path d="M12 6.5v13.9"/>`,
  person: `<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-4.2 3.6-6.2 7.5-6.2s6.9 2 7.5 6.2"/>`,
  project: `<rect x="4" y="4" width="6.4" height="6.4" rx="1.4"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.4"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.4"/><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.4"/>`,
  task: `<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.3 12.3l2.7 2.7 4.9-5.6"/>`,
  place: `<path d="M12 21c-4.3-4.3-6.7-7.7-6.7-10.9a6.7 6.7 0 0 1 13.4 0c0 3.2-2.4 6.6-6.7 10.9z"/><circle cx="12" cy="10" r="2.1"/>`,
  recipe: `<path d="M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M2.5 12.5H5M19 12.5h2.5M4 7h16M12 7V4.5"/>`,
  film: `<path d="M4 11h16v7.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M4 11l-.7-3.4 15.6-3.9.8 3.3z"/><path d="M9.3 6.2l1.8 3M14.2 5l1.8 2.9"/>`,
  music: `<path d="M9.5 17.5V6.3L19 4v11.2"/><circle cx="6.8" cy="17.5" r="2.7"/><circle cx="16.3" cy="15.2" r="2.7"/>`,
  trip: `<rect x="3.5" y="8" width="17" height="12" rx="2.5"/><path d="M8.7 8V5.7A1.7 1.7 0 0 1 10.4 4h3.2a1.7 1.7 0 0 1 1.7 1.7V8M3.5 13.5h17"/>`,
  tool: `<path d="M9.4 4.2l10.4 10.4-3 3L6.4 7.2c-1.1-1.1-2-1.3-3.4-1.2 1.9-2 4.3-3.9 6.4-1.8z"/><path d="M12.5 13.3L5.2 20.6"/>`,
  idea: `<path d="M9 16.7c0-1.9-3-3-3-6.9a6 6 0 0 1 12 0c0 3.9-3 5-3 6.9z"/><path d="M9.8 20.5h4.4"/>`,
  star: `<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.9z"/>`,
};
/** Drawn with these lines, as a mask (symbols.css). */
export const symbolSvg = (name: SymbolName): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SYMBOL_ART[name]}</svg>`.replace(/"/g, "'");

/** What a new kind is given, from its name, in either language ("Client" a person, « Recette » a pot);
 * a name that says nothing: the star. Only a first one: it is changed at any time. */
const SAYS: Readonly<Record<SymbolName, string>> = {
  book: "book novel comic magazine article reading livre roman bd lecture revue manga",
  person: "person people client customer contact friend family supplier member guest patient student author personne gens ami amie famille fournisseur membre invite eleve etudiant auteur voisin neighbour neighbor colleague collegue",
  project: "project product feature campaign projet produit campagne chantier mission order commande",
  task: "task habit routine goal step tache habitude objectif etape checklist",
  place: "place restaurant shop cafe bar city town house address room museum lieu endroit magasin boutique ville maison adresse piece musee flat appartement",
  recipe: "recipe dish meal cake soup drink recette plat repas gateau soupe boisson wine vin",
  film: "film movie series show documentary video serie documentaire",
  music: "album song concert record band musician musique chanson disque groupe podcast artist artiste",
  trip: "trip travel holiday journey flight hotel voyage vacances sejour vol weekend",
  tool: "tool machine equipment material car bike part outil materiel voiture velo materiau plant plante",
  idea: "idea concept inspiration lead idee piste",
  star: "",
};
const BY_WORD = new Map(SYMBOLS.flatMap((s) => SAYS[s].split(" ").filter(Boolean).map((w) => [w, s] as const)));
export function symbolFor(name: string): SymbolName {
  const words = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  for (const w of words) {
    const s = BY_WORD.get(w) ?? BY_WORD.get(w.replace(/s$/, ""));
    if (s) return s;
  }
  return "star";
}
