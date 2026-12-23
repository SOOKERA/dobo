// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the vault (see fr.ts): whole boards in the Archive and the Trash, what Search finds
// since, and notes saved as Markdown. A name in brackets says what a word is about: its English is in
// en.ts (a board is masculine in French, a note feminine).
import type { Entry } from "../i18n.svelte";

export const vaultAway = {
  // ---- The Archive page: a board's card (awayCards.svelte.ts) ----
  "With its {n} notes": { one: "Avec sa note", other: "Avec ses {n} notes" },
  "Board without notes": "Tableau sans note",
  "The board a note was": "Le tableau qu’était une note",
  "What its wall held besides notes. Put back, the note is a board again.": "Ce que son mur contenait en plus des notes. Une fois remis, la note redevient un tableau.",
  "Its page, its notes and its wall come back together.": "Sa page, ses notes et son mur reviennent ensemble.",
  "Its page and its wall come back together.": "Sa page et son mur reviennent ensemble.",
  "Its notes and its wall come back together.": "Ses notes et son mur reviennent ensemble.",
  "It comes back as it was.": "Il revient tel qu’il était.",
  "{n} of {m} done.": { one: "{n} sur {m} faite.", other: "{n} sur {m} faites." },
  "Its page, its notes and its wall, as you left them.": "Sa page, ses notes et son mur, comme vous les avez laissés.",
  "Its page and its wall, as you left them.": "Sa page et son mur, comme vous les avez laissés.",
  "Its notes and its wall, as you left them.": "Ses notes et son mur, comme vous les avez laissés.",
  "As you left it.": "Comme vous l’avez laissé.",
  "Archived {when} (board)": "Archivé {when}",
  "Archived on {date} (board)": "Archivé le {date}",
  "Gone in {n} days (board)": { one: "Effacé dans {n} jour", other: "Effacé dans {n} jours" },
  "Gone tonight (board)": "Effacé cette nuit",
  "Back among your boards, at its place": "De retour parmi vos tableaux, à sa place",
  "Back in the archive, where it was (board)": "De retour dans les archives, là où il était",
  "Delete: it waits 30 days in the Trash (board)": "Supprimer : il attend 30 jours dans la corbeille",
  "Nothing in here rings. After 30 days, it’s gone for good. (boards too)": "Ici, rien ne sonne. Au bout de 30 jours, tout est supprimé pour de bon.",
  "What you’re done with. Search still finds it.": "Ce que vous avez terminé. La recherche le retrouve toujours.",
  "Delete everything for good?": "Tout supprimer pour de bon ?",
  "Move everything to the Trash?": "Tout mettre à la corbeille ?",
  "It all waits 30 days in the Trash, then it’s gone for good.": "Tout attend 30 jours dans la corbeille, puis disparaît pour de bon.",
  "What you delete waits here for 30 days, so you can put it back. Then it’s gone for good.": "Ce que vous supprimez attend ici 30 jours : vous pouvez le remettre. Ensuite, il disparaît pour de bon.",
  "Archive a note or a board from its menu to put it away without deleting it. It waits here, quiet, until you need it again.":
    "Archivez une note ou un tableau depuis son menu pour le ranger sans le supprimer. Il attend ici, en silence, jusqu’à ce que vous en ayez besoin.",
  // ---- Settings › Your notes: the Archive's rows ----
  "What you put away, its reminders quiet.": "Ce que vous avez rangé, ses rappels en silence.",
  "What you delete waits 30 days, then it’s gone for good.": "Ce que vous supprimez attend 30 jours, puis disparaît pour de bon.",
  // ---- Save as Markdown (markdownOut.ts) ----
  "Saved as Markdown": "Enregistrée en Markdown",
  "Saved as Markdown, its {n} pictures and files beside it": { one: "Enregistrée en Markdown, son image ou fichier à côté", other: "Enregistrée en Markdown, ses {n} images et fichiers à côté" },
  "{n} pages saved as Markdown": { one: "{n} page enregistrée en Markdown", other: "{n} pages enregistrées en Markdown" },
  "{words}. {n} pictures or files aren’t here now, so they aren’t in it": {
    one: "{words}. {n} image ou fichier n’est pas là en ce moment et n’y est donc pas",
    other: "{words}. {n} images ou fichiers ne sont pas là en ce moment et n’y sont donc pas",
  },
  "Couldn’t save as Markdown: {error}": "Enregistrement en Markdown impossible : {error}",
  "Your last words aren’t saved yet, so they wouldn’t be in it. Try again in a moment.": "Vos derniers mots ne sont pas encore enregistrés : ils n’y seraient pas. Réessayez dans un instant.",
  "Save everything as Markdown": "Tout enregistrer en Markdown",
  "Your notes as plain files other apps can open, their pictures beside them, in a new folder. It isn’t a backup.":
    "Vos notes en fichiers simples que d’autres applis peuvent ouvrir, leurs images à côté, dans un nouveau dossier. Ce n’est pas une sauvegarde.",
  "Save…": "Enregistrer…",
  "Saving… (Markdown)": "Enregistrement…",
} satisfies Record<string, Entry>;
