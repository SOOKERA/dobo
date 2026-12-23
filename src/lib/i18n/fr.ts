// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French. Keys are the English words as the app writes them; values are the French, in parts by
// area. Typography (non-breaking spaces before : ; ? ! » and after «) is added by t(), so plain
// spaces in the parts.
//
// Glossary (keep it consistent): note · tâche · idée · étape · rappel · échéance (deadline) ·
// À trier (Inbox, the note; « À trier » in a sentence, bare only as its own label) · Faire le tri / Trier (Tidy) · tableau (board) · dossier (folder) · Bilan du jour (Look back) ·
// Style · thème · mélange (mix) · fond (background) · couleur · Personnaliser (Customise) ·
// Ancré / Flottant (Docked / Floating) · Toujours au premier plan · Épingler (Pin) ·
// Paramètres (Settings) · Travail / Perso · modèle (template) · rythme · Annuler / Rétablir
// (Undo / Redo) · Pense-bêtes (Windows Sticky Notes) · appli (app, never « app ») · vous ·
// Mur (the Wall) · Colonnes (Columns) · fil (a thread) · À suivre (Up next) · Archives (the
// Archive) · corbeille (the Trash; « Corbeille » as its tab's own label) · page (a note opened as a page) ·
// le texte (the writing in a page; « Dans les pages » in Search) · bloc (a block) · case à cocher
// (a tick in the writing) · bloc repliable (a toggle).
import { app } from "./fr-app";
import { settings } from "./fr-settings";
import { board } from "./fr-board";
import { views } from "./fr-views";
import { style } from "./fr-style";
import { report } from "./fr-report";
import { wall } from "./fr-wall";
import { float } from "./fr-float";
import { walltour } from "./fr-walltour";
import { trash } from "./fr-trash";
import { writing } from "./fr-writing";
import { settingsTour } from "./fr-settings-tour";
import { vaultLinks } from "./fr-vault-links";
import { vaultBoards } from "./fr-vault-boards";
import { vaultKinds } from "./fr-vault-kinds";
import { vaultTours } from "./fr-vault-tours";
import { vaultPages } from "./fr-vault-pages";
import { vaultInbox } from "./fr-vault-inbox";
import { vaultWords } from "./fr-vault-words";
import { vaultAway } from "./fr-vault-away";
import { vaultDetails } from "./fr-vault-details";
import { vaultLists } from "./fr-vault-lists";
import { vaultViews } from "./fr-vault-views";
import { vaultKindMoves } from "./fr-vault-kind-moves";
import { vaultCalc } from "./fr-vault-calc";
import { cards } from "./fr-cards";

export const parts = { app, settings, board, views, style, report, wall, float, walltour, trash, writing, settingsTour, vaultLinks, vaultBoards, vaultKinds, vaultTours, vaultPages, vaultInbox, vaultWords, vaultAway, vaultDetails, vaultLists, vaultViews, vaultKindMoves, vaultCalc, cards };
export const fr = { ...app, ...settings, ...board, ...views, ...style, ...report, ...wall, ...float, ...walltour, ...trash, ...writing, ...settingsTour, ...vaultLinks, ...vaultBoards, ...vaultKinds, ...vaultTours, ...vaultPages, ...vaultInbox, ...vaultWords, ...vaultAway, ...vaultDetails, ...vaultLists, ...vaultViews, ...vaultKindMoves, ...vaultCalc, ...cards };
