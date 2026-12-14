// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for a picture or a zone floating on top's own page (src/float/, see fr.ts), the words
// its fix round changed; the rest are phase 2's (fr-wall.ts).
import type { Entry } from "../i18n.svelte";

export const float = {
  // Ctrl+Alt+T in use (another app's, or one of Dobo's own shortcuts): the tray is the way back.
  // (Short: it must fit a float at its smallest, 160 × 120, as the English does.)
  "{keys} is in use: turn click-through off from the tray menu.": "{keys} est déjà pris : passez par le menu de l’icône de Dobo.",
  "Clicks go through it to the app under it. The tray menu brings them back.": "Les clics la traversent jusqu’à l’appli en dessous. Le menu de la zone de notification les rétablit.",
} satisfies Record<string, Entry>;
