// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for writing on notes (see fr.ts): a note opened as a page, the writing under its lines
// (« le texte »), its pictures and files, Search's group (« Dans les pages »), the folder for
// pictures and files, and the tour (« Visite des pages »). In parts, one per piece of work, so
// each adds its own words in its own part and never another's. A key another part already has
// (Back, Open, Remove, Put back, Restore…) isn't repeated here: it says the same thing.
// (Plain spaces before : ; ? ! and inside « »: t() makes them the right ones.)
import type { Entry } from "../i18n.svelte";

export const writing = {
  // ---- The editor itself (src/lib/writing, its words given through configureWriting) ----
  // "Done" (a tick's box) is fr-board.ts's « Fait ».
  // A toggle's arrow (read by Narrator). (Unfold is fr-board.ts's « Déplier ».)
  Fold: "Replier",
  // A piece a newer Dobo made: kept whole, shown quietly (D14).
  "Made by a newer Dobo": "Créé par un Dobo plus récent",
  // A file card: a copy Dobo keeps.
  "Kept with your notes": "Conservé avec vos notes",
  // The editor's name for a screen reader.
  "Page text": "Texte de la page",
  // The heading over lines from the note's "+ Add" (D13): « Ajouté · jeu. 17 déc. ».
  "Added · {date}": "Ajouté · {date}",
  // A file's size (a no-break space between the number and its unit; « 1 octet »).
  "{n} bytes": { one: "{n} octet", other: "{n} octets" },
  "{n} KB": "{n} Ko",
  "{n} MB": "{n} Mo",
  "{n} GB": "{n} Go",

  // ---- The page view (src/components/page) ----
  // The bar: ‹ Back (« Retour », fr-walltour.ts) then the note's path. Said by a screen reader:
  "Back to {name}": "Retour à {name}",
  // Where the writing starts, on a new page.
  "Write here…": "Écrivez ici…",
  // A page without tasks: a quiet line under its title (D6).
  "+ Task": "+ Tâche",
  "Add a task": "Ajouter une tâche",
  "Add an idea": "Ajouter une idée",
  // The "+" at the left of an empty line, and "/" at its start: the block menu (D4), 13 kinds,
  // then a picture and a file.
  "Add a block": "Ajouter un bloc",
  "Turn into": "Transformer en",
  Text: "Texte",
  "Heading 1": "Titre 1",
  "Heading 2": "Titre 2",
  "Heading 3": "Titre 3",
  "Bulleted list": "Liste à puces",
  "Numbered list": "Liste numérotée",
  "Tick list": "Cases à cocher",
  Toggle: "Bloc repliable",
  "Toggle heading 1": "Titre repliable 1",
  "Toggle heading 2": "Titre repliable 2",
  "Toggle heading 3": "Titre repliable 3",
  Quote: "Citation",
  Divider: "Séparateur",
  // (Picture is fr-views.ts's « Image ».)
  File: "Fichier",
  "No block by that name": "Aucun bloc de ce nom",
  // The small bar over selected words (D4, D5, D6).
  Bold: "Gras",
  Italic: "Italique",
  Underline: "Souligné",
  // (Colour is « Couleur » already.)
  Link: "Lien",
  // (Make it a task is fr-board.ts's « En faire une tâche ».)
  "Only a tick with words alone can become a task": "Seule une case qui ne contient que du texte peut devenir une tâche",
  // Colours, by their swatches' names (D5): eight for the words, eight behind them.
  "Default colour": "Couleur par défaut",
  "Grey text": "Texte gris",
  "Brown text": "Texte marron",
  "Orange text": "Texte orange",
  "Yellow text": "Texte jaune",
  "Green text": "Texte vert",
  "Blue text": "Texte bleu",
  "Purple text": "Texte violet",
  "Red text": "Texte rouge",
  "Grey background": "Fond gris",
  "Brown background": "Fond marron",
  "Orange background": "Fond orange",
  "Yellow background": "Fond jaune",
  "Green background": "Fond vert",
  "Blue background": "Fond bleu",
  "Purple background": "Fond violet",
  "Red background": "Fond rouge",
  // A link: Ctrl+K, and its small menu (D9).
  "Paste or type a web address": "Collez ou tapez une adresse web",
  "Open the link": "Ouvrir le lien",
  "Remove the link": "Retirer le lien",
  "Show as a card": "Afficher en carte",
  "Show as a link": "Afficher en lien",
  "Getting its title…": "Recherche du titre…",
  "Couldn’t reach that page.": "Impossible d’atteindre cette page.",
  // A file card's menu (D8), after Open (« Ouvrir ») and before Remove (« Retirer »).
  "Show the file": "Afficher le fichier",
  "Save a copy as…": "Enregistrer une copie sous…",
  "Link instead": "Mettre un lien à la place",
  // (A file linked rather than copied shows its folder, as on a note's lines.)
  // Over 100 MB, Dobo asks before copying (D8): « Garder une copie (240 Mo) » · « Mettre un lien ».
  "“{name}” is {size}": "« {name} » fait {size}",
  "A copy opens anywhere and is in your backups. A link takes no room.":
    "Une copie s’ouvre partout et figure dans vos sauvegardes. Un lien ne prend pas de place.",
  "Keep a copy ({size})": "Garder une copie ({size})",
  "Link to it": "Mettre un lien",
  // A save refused (the page changed elsewhere): what was typed is kept, never lost.
  "Not saved": "Non enregistré",
  "Writing undone. The other words are on its page, under “Not saved”": "Modification du texte annulée. Les autres mots sont sur sa page, sous « Non enregistré »",
  "This page changed elsewhere (a backup was restored, say). What you typed is below: copy it or keep it.":
    "Cette page a changé ailleurs (une sauvegarde restaurée, par exemple). Ce que vous avez tapé est ci-dessous : copiez-le ou gardez-le.",
  "This page is too big to save. Move some of it to another note.":
    "Cette page est trop grande pour être enregistrée. Déplacez-en une partie dans une autre note.",
  "Couldn’t save the page: {error}": "Impossible d’enregistrer la page : {error}",
  "Couldn’t keep this picture: {error}": "Impossible de garder cette image : {error}",
  "Couldn’t keep this file: {error}": "Impossible de garder ce fichier : {error}",
  // Read only: a newer Dobo's page (D14), a note in the Archive or the Trash (D10). The bar's
  // button is Restore (« Restaurer ») or Put back (« Remettre »).
  "Written by a newer Dobo. You can read it here; update Dobo to write in it.":
    "Écrite par un Dobo plus récent. Vous pouvez la lire ici ; mettez Dobo à jour pour y écrire.",
  "In the Archive, to read. Restore it to write in it.": "Dans les archives, en lecture. Restaurez-la pour y écrire.",
  "In the Trash, to read. Put it back to write in it.": "Dans la corbeille, en lecture. Remettez-la pour y écrire.",
  // The board's Undo step for a spell of writing (D12): « Annulé : Texte ».
  Writing: "Texte",
  // What was typed and refused, put back at the end of the page (« Non enregistré »'s button,
  // beside Copy, « Copier »).
  "Put it back in the page": "Le remettre dans la page",
  // Files carried over a page: they go into its writing, where they're dropped.
  "Drop to put it in the page": "Déposez ici pour l’ajouter à la page",
  // Files copied in Explorer can't be pasted by name: they go in by a drop.
  "Files go in by dropping them from File Explorer.": "Les fichiers s’ajoutent en les déposant depuis l’Explorateur de fichiers.",
  // A picture or file that found no place where the caret is (kept all the same: try elsewhere),
  // and a link Windows wouldn't open.
  "That can’t go here. Try another line.": "Impossible de le mettre ici. Essayez une autre ligne.",
  "Couldn’t open the link: {error}": "Impossible d’ouvrir le lien : {error}",

  // ---- The store, Search and Settings ----
  // Search's own group (12-search), and what's put away, folded into one line:
  // « 2 dans les Archives · 1 dans la corbeille » (the parts joined by " · ").
  "In the writing": "Dans les pages",
  "{n} in the Archive": "{n} dans les archives",
  // ({n} in the Trash is fr-settings.ts's « {n} dans la corbeille ».)
  // Search's foot on a result in the writing, and on what's put away (Enter).
  "Enter opens its page": "Entrée ouvre sa page",
  "Enter shows it in the Archive": "Entrée l’affiche dans les archives",
  "Enter shows it in the Trash": "Entrée l’affiche dans la corbeille",
  "Enter shows them": "Entrée les affiche",
  // Undo and Redo of a spell of writing (D12) and of "Make it a task" (D6).
  "Writing undone": "Modification du texte annulée",
  "Writing redone": "Modification du texte rétablie",
  "Made a task from the writing": "Tâche tirée du texte",
  "Tick back in the writing": "Case remise dans le texte",
  "Made a task again": "De nouveau une tâche",
  // An Undo of a new note written in since: it goes to the Trash, never its writing lost.
  "Note in the Trash, with its writing": "Note mise à la corbeille, avec son texte",
  // Why an Undo of writing couldn't be saved: « Cette modification n’a pas pu être enregistrée : … ».
  "a newer Dobo wrote this page": "un Dobo plus récent a écrit cette page",
  "the page is too big": "la page est trop grande",
  "its note is gone": "sa note n’existe plus",
  "the page changed elsewhere": "la page a changé ailleurs",
  // Settings › Your notes: Pictures and files (D16, b-place).
  "Pictures and files": "Images et fichiers",
  "Where Dobo keeps your pictures and the files in your pages. Your notes themselves stay here.":
    "Là où Dobo garde vos images et les fichiers de vos pages. Vos notes, elles, restent ici.",
  "Default folder": "Dossier par défaut",
  "Back to the default folder": "Revenir au dossier par défaut",
  "Move {size} to {path}?": "Déplacer {size} vers {path} ?",
  "{drive} has {size} free. You can keep working while it moves.":
    "Il reste {size} sur {drive}. Vous pouvez continuer à travailler pendant le déplacement.",
  Move: "Déplacer",
  "Moving to {path}… {done} of {total}": "Déplacement vers {path}… {done} sur {total}",
  "Each file is checked in its new place before the old one is removed. Quitting is safe: it carries on next time.":
    "Chaque fichier est vérifié à sa nouvelle place avant que l’ancien soit supprimé. Vous pouvez quitter sans risque : le déplacement reprendra la prochaine fois.",
  "{drive} isn’t connected.": "{drive} n’est pas connecté.",
  "Pictures and files there show again when it’s back. New ones wait on this PC and move over then.":
    "Les images et les fichiers qu’il contient réapparaîtront à son retour. Les nouveaux attendent sur ce PC et y passeront à ce moment-là.",
  "Waiting on this PC: {n}": "En attente sur ce PC : {n}",
  "Not enough room there.": "Pas assez de place à cet endroit.",
  "Dobo can’t write in that folder.": "Dobo ne peut pas écrire dans ce dossier.",
  "That folder is inside Dobo’s own data. Choose another one.": "Ce dossier est dans les données de Dobo. Choisissez-en un autre.",
  // Its other refusals (filesplace.rs `plan`: "not-empty", "moving", "away"; `cancel`: "switched").
  "There’s already a Dobo folder there with other things in it. Choose another folder.":
    "Il y a déjà là un dossier Dobo qui contient autre chose. Choisissez un autre dossier.",
  "Another Dobo keeps its pictures and files there. Choose another folder.": "Un autre Dobo y garde ses images et ses fichiers. Choisissez un autre dossier.",
  "A move is under way. Wait for it to finish.": "Un déplacement est en cours. Attendez qu’il se termine.",
  "The folder they’re in now isn’t connected. Connect it first, then choose again.":
    "Le dossier où ils sont maintenant n’est pas connecté. Branchez-le d’abord, puis choisissez de nouveau.",
  // A move that stopped (FilesPlace.stuck): waiting for a drive ("away"), or failed (its why after
  // the colon, from Rust, in the language), with Try again (« Réessayer ») and Cancel (« Annuler »),
  // no Cancel once the notes point at the new folder ("switched").
  "The move to {path} waits for a drive that isn’t connected. It carries on by itself once it’s back.":
    "Le déplacement vers {path} attend un disque qui n’est pas connecté. Il reprendra de lui-même à son retour.",
  "The move to {path} stopped: {why}": "Le déplacement vers {path} s’est arrêté : {why}",
  "Try again carries it on.": "Réessayer le reprend.",
  // A move that stopped, or waits for a drive, before its switch: it can be given up (« Annuler »).
  "Cancel gives it up: your pictures and files stay where your notes find them now.":
    "Annuler y renonce : vos images et vos fichiers restent là où vos notes les trouvent maintenant.",
  "Your notes already use the new folder, so it can only be finished: Try again.":
    "Vos notes utilisent déjà le nouveau dossier : il ne reste qu’à le terminer, avec Réessayer.",
  // The folder chosen there, its "Dobo" folder not this Dobo's (FilesPlace.lost: another drive under
  // the same letter, or deleted), and the way out, Forget that folder (filesplace.rs `forget_place`;
  // refused while the folder is there: "not-away").
  "{path} is connected, but the Dobo folder in it isn’t this Dobo’s: another drive may be under the same letter, or the folder was deleted.":
    "{path} est connecté, mais le dossier Dobo qu’il contient n’est pas celui de ce Dobo : un autre disque a peut-être pris la même lettre, ou le dossier a été supprimé.",
  "Its pictures and files show again once the right one is back. New ones wait on this PC.":
    "Ses images et ses fichiers réapparaîtront quand le bon sera de retour. Les nouveaux attendent sur ce PC.",
  "Forget that folder": "Oublier ce dossier",
  "Dobo goes back to the default folder and keeps what waits on this PC. Nothing comes from that folder: its pictures and files show as missing until you choose it again.":
    "Dobo revient au dossier par défaut et garde ce qui attend sur ce PC. Rien ne vient de ce dossier : ses images et ses fichiers apparaîtront comme manquants tant que vous ne le choisissez pas de nouveau.",
  "That folder is connected, so its pictures and files can come back: use “Back to the default folder”.":
    "Ce dossier est connecté, ses images et ses fichiers peuvent donc revenir : utilisez « Revenir au dossier par défaut ».",
  // A move out of a folder another Dobo may need too: they are copied, and stay there; a folder
  // that hasn't answered yet (FilesPlace.looking).
  "Copy {size} to {path}?": "Copier {size} vers {path} ?",
  "{drive} has {size} free. You can keep working while it copies.": "Il reste {size} sur {drive}. Vous pouvez continuer à travailler pendant la copie.",
  "Copying to {path}… {done} of {total}": "Copie vers {path}… {done} sur {total}",
  "Each file is checked in its new place, and the folder they’re in now keeps them too. Quitting is safe: it carries on next time.":
    "Chaque fichier est vérifié à sa nouvelle place, et le dossier où ils sont maintenant les garde aussi. Vous pouvez quitter sans risque : la copie reprendra la prochaine fois.",
  "{drive} hasn’t answered yet. Its pictures and files show as soon as it does.": "{drive} n’a pas encore répondu. Ses images et ses fichiers s’afficheront dès sa réponse.",
  // Settings › Your notes › Backups: a backup made while that folder was away (BackupInfo.files_away),
  // after its date, as « dans le dossier des données ».
  "without some pictures and files (Dobo couldn’t reach them)": "sans certaines images ni certains fichiers (Dobo n’y avait pas accès)",
  // Settings › Your notes: the search index.
  "Rebuild the search index": "Reconstruire l’index de recherche",
  "Search finds the words in your pages through an index kept beside your notes. Rebuild it if Search misses something you wrote.":
    "La recherche trouve les mots de vos pages grâce à un index rangé à côté de vos notes. Reconstruisez-le si elle rate quelque chose que vous avez écrit.",
  Rebuild: "Reconstruire",
  "Rebuilding…": "Reconstruction…",
  // Settings › Help › Tour of writing, asked with no note to take it on (an empty board).
  "The tour takes place on a note’s page: make a note first.": "La visite se fait sur la page d’une note : créez d’abord une note.",
  // The selection bar's name, for a screen reader.
  "Bold, italic, underline": "Gras, italique, souligné",
  // Settings › All keys and gestures: In a page's writing (its rows in lower case, as the lists say
  // them; the keys beside them are in Settings' own list).
  "In a page’s writing": "Dans le texte d’une page",
  "at the start of a line, then a space: a heading · a list · a numbered list · a tick · a quote · a toggle":
    "au début d’une ligne, puis une espace : un titre · une liste · une liste numérotée · une case à cocher · une citation · un bloc repliable",
  "the block menu, at the start of an empty line": "le menu des blocs, au début d’une ligne vide",
  "bold · italic · underline (in French, Ctrl+G is bold too)": "gras · italique · souligné (Ctrl+G aussi pour le gras)",
  "link the selected words": "mettre un lien sur les mots sélectionnés",
  "in a list: one level in · back out": "dans une liste : décaler d’un niveau · ramener",
  "a new line in the same block": "une nouvelle ligne dans le même bloc",
  "tick or untick a tick; on a toggle’s first line, fold or unfold it":
    "cocher ou décocher une case ; sur la première ligne d’un bloc repliable, le replier ou l’ouvrir",
  "undo · redo your typing (once out of the writing, it’s one step of the board’s Undo)":
    "annuler · rétablir votre saisie (une fois sorti du texte, elle compte pour un seul pas d’Annuler sur le tableau)",
  "open a link in your browser": "ouvrir un lien dans votre navigateur",
  "out of the writing; again: back where you were": "sortir du texte ; une seconde fois : revenir là où vous étiez",

  // ---- The way in: the note's menu, its lines mark, its "+ Add" ----
  // The ⋯ menu's line, under Add (12-menus).
  "Open as a page": "Ouvrir en page",
  // A note's dot, then the lines mark beside ⋯; said by a screen reader:
  "Open “{name}” as a page": "Ouvrir « {name} » en page",
  "“{name}” has writing in it: open its page": "« {name} » contient du texte : ouvrir sa page",
  // "+ Add"'s third button, once a first page exists (D13): Task · Idea · Page.
  Page: "Page",
  // (English: en.ts, with "Added" in quotes.)
  "Add to the writing, under Added": "Ajouter au texte, sous « Ajouté »",
  // The field's words while Page is picked, and the toast once the line is in (its Open,
  // « Ouvrir », shows the page); refused, the door's reason after the colon.
  "A line for its page": "Une ligne pour sa page",
  "Added to its page": "Ajouté à sa page",
  "Couldn’t add it to the page": "Impossible de l’ajouter à la page",
  "Couldn’t add it to the page: {error}": "Impossible de l’ajouter à la page : {error}",

  // ---- The tour of writing (5 stations on the page itself) ----
  // (Skip, Back, Next (tour), Done (tour), Close the tour: fr-walltour.ts's words.)
  "Tour of writing": "Visite des pages",
  "Tour of writing, step {a} of {b}": "Visite des pages, étape {a} sur {b}",
  // 1. The writing (its title, Write here, is fr-wall.ts's « Écrivez ici »).
  // (Its keycaps, {h} {bullet} {num} {tick} {quote}, are # - 1. [] >, as they're typed.)
  "Click anywhere and type. Start a line with {h}, {bullet}, {num}, {tick} or {quote} and it becomes a heading, a list, a tick or a quote.":
    "Cliquez n’importe où et tapez. Commencez une ligne par {h}, {bullet}, {num}, {tick} ou {quote} et elle devient un titre, une liste, une case à cocher ou une citation.",
  // 2. The + and the / menu, and @ for a link: fr-vault-tours.ts.
  // 3. The bar over selected words (English: en.ts, with the button's name in quotes).
  "Bold, colours, links": "Gras, couleurs, liens",
  "Select some words and a small bar comes: bold, italic, underline, colours and links. On a tick, Make it a task moves it up into the note’s tasks.":
    "Sélectionnez des mots et une petite barre apparaît : gras, italique, souligné, couleurs et liens. Sur une case à cocher, « En faire une tâche » la fait monter dans les tâches de la note.",
  // 4. Pictures and files (« Images et fichiers », the same words as in Settings).
  "Paste a picture or drop one from File Explorer, right where it belongs. Dobo keeps its own copy, of files too.":
    "Collez une image ou déposez-en une depuis l’Explorateur de fichiers, là où elle a sa place. Dobo en garde sa propre copie, pour les fichiers aussi.",
  // 5. The way back.
  "Back, and back again": "Retour, et retour ici",
  // ({o}: the O key, on a note the keys are on.)
  "‹ Back takes you where you were. The note’s dot, or {o}, opens this page again, and Search finds its words.":
    "‹ Retour vous ramène là où vous étiez. La pastille de la note, ou {o}, rouvre cette page, et la recherche retrouve ses mots.",
  // Its samples' label (« Exemple · en mémoire », fr-walltour.ts), the line the bar's station
  // selects (fr-walltour.ts too), the file its picture station drops: « Brief.pdf ».
  // Settings › Help's row (Dobo · Settings adds it, `askWritingTour("settings")`).
  "Five short steps on the page itself: writing, the block menu, the bar, pictures, the way back.":
    "Cinq étapes sur la page elle-même : l’écriture, le menu des blocs, la barre, les images, le retour.",
} satisfies Record<string, Entry>;
