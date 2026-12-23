// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { several } from "./kindNames";

describe("the name of a kind's board", () => {
  it.each([
    ["Book", "Books"],
    ["Recipe", "Recipes"],
    ["Company", "Companies"],
    ["Day", "Days"],
    ["Box", "Boxes"],
    ["Person", "People"],
    ["Business trip", "Business trips"],
    ["TV", "TVs"],
    ["BOOK", "BOOKS"],
    ["Plan B!", "Plan B!"],
    ["Version 2", "Version 2"],
    [" book ", "books"],
    ["", ""],
    // (Several already.)
    ["Books", "Books"],
    ["Movies", "Movies"],
    ["News", "News"],
    ["People", "People"],
    ["Children", "Children"],
    ["Menus", "Menus"],
    ["Taxis", "Taxis"],
    ["Pandas", "Pandas"],
    ["CDs", "CDs"],
    ["BOOKS", "BOOKS"],
    ["Books to read", "Books to read"],
    // (One, though it ends so.)
    ["Address", "Addresses"],
    ["Boss", "Bosses"],
    ["Bus", "Buses"],
    ["Analysis", "Analyses"],
    ["Lens", "Lenses"],
    ["Canvas", "Canvases"],
    ["Quiz", "Quizzes"],
    ["Potato", "Potatoes"],
    ["Photo", "Photos"],
    ["Point of sale", "Points of sale"],
    ["Follow up", "Follow ups"],
  ])("English: %j", (one, many) => expect(several(one, "en")).toBe(many));
  it.each([
    ["Livre", "Livres"],
    ["Cheval", "Chevaux"],
    ["Journal", "Journaux"],
    ["Festival", "Festivals"],
    ["Tableau", "Tableaux"],
    ["Jeu", "Jeux"],
    ["Prix", "Prix"],
    ["Compte rendu", "Comptes rendus"],
    ["Fiche de lecture", "Fiches de lecture"],
    ["Salle d’attente", "Salles d’attente"],
    ["Travail", "Travaux"],
    ["Idée", "Idées"],
    ["Bail", "Baux"],
    ["Vitrail", "Vitraux"],
    // (Plusieurs déjà.)
    ["Livres", "Livres"],
    ["Travaux", "Travaux"],
    ["Jeux", "Jeux"],
    ["Livres de cuisine", "Livres de cuisine"],
    ["Clients réguliers", "Clients réguliers"],
  ])("French: %j", (one, many) => expect(several(one, "fr")).toBe(many));
});
