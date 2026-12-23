// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the vault's refusals say (lib/vaultWords.ts).
import type { Entry } from "../i18n.svelte";

export const vaultWords = {
  "A backup was just put back: nothing was changed.": "Une sauvegarde vient d’être restaurée : rien n’a été changé.",
  "That isn’t there any more.": "Cet élément n’existe plus.",
  "The Inbox can’t do that.": "« À trier » ne peut pas faire cela.",
  "There’s already one called “{a}”.": "Il y en a déjà un du nom de « {a} ».",
  "It needs a name.": "Il lui faut un nom.",
  "That can’t go there.": "Cet élément ne peut pas aller là.",
  "Put it back first.": "Restaurez-le d’abord.",
  "This would go round in circles: {way}.": "Cela tournerait en rond : {way}.",
  "Dobo doesn’t understand “{a}”.": "Dobo ne comprend pas « {a} ».",
  "Dobo doesn’t understand that calculation.": "Dobo ne comprend pas ce calcul.",
  "That’s too long for Dobo.": "C’est trop long pour Dobo.",
  "That page changed meanwhile. Try again.": "Cette page a changé entre-temps. Réessayez.",
  "That isn’t a number.": "Ce n’est pas un nombre.",
  "Too many figures: keep it as text.": "Trop de chiffres : gardez-le en texte.",
  "That isn’t a date.": "Ce n’est pas une date.",
  "That isn’t text.": "Ce n’est pas du texte.",
  "That isn’t one of the choices.": "Ce n’est pas l’un des choix.",
  "That isn’t a tick.": "Ce n’est pas une case à cocher.",
  "That isn’t a web address.": "Ce n’est pas une adresse web.",
  "That isn’t the right kind of link.": "Ce n’est pas le bon type de lien.",
  "That can’t go in this detail.": "Cela ne peut pas aller dans ce détail.",
  "“{a}” isn’t a number.": "« {a} » n’est pas un nombre.",
  "“{a}” isn’t a date.": "« {a} » n’est pas une date.",
  "“{a}” isn’t text.": "« {a} » n’est pas du texte.",
} satisfies Record<string, Entry>;
