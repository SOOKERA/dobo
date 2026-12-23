// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the vault (see fr.ts): what is said as a kind is made, changed or taken out, and its sign in Search, the boards’ tree and Recent.
// A part of its own, so pieces of work never share one. (Plain spaces before : ; ? ! and inside
// « »: t() makes them the right ones.)
import type { Entry } from "../i18n.svelte";

export const vaultKindMoves = {
  "“{name}” is in the boards’ tree": "« {name} » est dans l’arbre des tableaux",
  "Your board “{name}” keeps the list of them now": "Votre tableau « {name} » en tient désormais la liste",
  "“{name}” is now: {kind}": "« {name} », c’est maintenant : {kind}",
  "“{name}” is nothing in particular now": "« {name} » n’est plus rien de particulier",
  "“{name}” is removed. For 30 days, typing it again in “This is a…” brings it back": "« {name} » est retiré. Pendant 30 jours, il suffit de le retaper dans « C’est… » pour le retrouver",
  // A kind whose board went (“Change…”).
  "Put the board “{name}” back": "Remettre le tableau « {name} »",
  "Make the board “{name}”": "Créer le tableau « {name} »",
} satisfies Record<string, Entry>;
