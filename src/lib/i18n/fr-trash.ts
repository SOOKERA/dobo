// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French: the 30-day Trash (« la corbeille »), the other half of the Archive page (« Archives »),
// and what deleting a note says now that it goes there.
import type { Entry } from "../i18n.svelte";

export const trash = {
  // ---- Deleting a note: into the Trash, no question ----
  "Delete note": "Supprimer la note",
  "In the Trash": "Dans la corbeille",
  "See the Trash": "Voir la corbeille",
  "Moved {n} archived notes to the Trash": { one: "{n} note archivée mise à la corbeille", other: "{n} notes archivées mises à la corbeille" },
  "Deleted {n} notes for good": { one: "{n} note supprimée pour de bon", other: "{n} notes supprimées pour de bon" },
  // Undo and Redo (undoWords.ts).
  "Put back": "Remettre",
  "Put back in the archive": "Remise aux archives",
  "Note back in the Trash": "Note remise dans la corbeille",
  "Trash emptied": "Corbeille vidée",
  "Notes back in the Trash": "Notes remises dans la corbeille",
  "Trash emptied again": "Corbeille de nouveau vidée",
  // ---- The Archive page: its two tabs ----
  Trash: "Corbeille",
  "Archive and Trash": "Archives et corbeille",
  "Nothing in here rings. After 30 days, it’s gone for good.": "Ici, rien ne sonne. Au bout de 30 jours, une note est supprimée pour de bon.",
  "Gone in {n} days": { one: "Effacée dans {n} jour", other: "Effacée dans {n} jours" },
  "Gone tonight": "Effacée cette nuit",
  "Put back “{name}”": "Remettre « {name} »",
  "Back on its board, at its place": "De retour sur son tableau, à sa place",
  "Back in the archive, where it was": "De retour dans les archives, là où elle était",
  // Put back: where it went.
  "“{name}” is back in the archive": "« {name} » est de retour dans les archives",
  "Put back on {board}: its board is gone": "Remise sur le tableau {board} : son tableau n’existe plus",
  "Empty the Trash…": "Vider la corbeille…",
  "Delete these {n} notes for good?": { one: "Supprimer cette note pour de bon ?", other: "Supprimer ces {n} notes pour de bon ?" },
  "Nothing in the Trash": "La corbeille est vide",
  "Deleted notes wait here for 30 days, so you can put them back. Then they’re gone for good.":
    "Les notes supprimées attendent ici 30 jours : vous pouvez les remettre. Ensuite, elles disparaissent pour de bon.",
  // The Archive tab: emptying it, or deleting one note, puts them in the Trash.
  "Move all {n} archived notes to the Trash?": { one: "Mettre la note archivée à la corbeille ?", other: "Mettre les {n} notes archivées à la corbeille ?" },
  "Move to the Trash": "Mettre à la corbeille",
  "They wait 30 days in the Trash, then they’re gone for good.": "Elles attendent 30 jours dans la corbeille, puis disparaissent pour de bon.",
  "Delete: it waits 30 days in the Trash": "Supprimer : elle attend 30 jours dans la corbeille",
  // ---- Settings › Archive, and the corner's Archive button ----
  "{n} deleted notes, kept 30 days so you can put them back.": {
    one: "{n} note supprimée, gardée 30 jours : vous pouvez la remettre.",
    other: "{n} notes supprimées, gardées 30 jours : vous pouvez les remettre.",
  },
  "Empty. A deleted note waits there 30 days, then it’s gone for good.": "Vide. Une note supprimée y attend 30 jours, puis disparaît pour de bon.",
  "Open the Trash": "Ouvrir la corbeille",
} satisfies Record<string, Entry>;
