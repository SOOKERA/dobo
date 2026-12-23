// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the vault (see fr.ts): the vault's short tours.
// A part of its own, so pieces of work never share one. (Plain spaces before : ; ? ! and inside
// « »: t() makes them the right ones.)
import type { Entry } from "../i18n.svelte";

export const vaultTours = {
  // ---- The tour of writing, its second station: the + and the / menu, and @ for a link ----
  // ({slash}, {at}: / and @, as they're typed.)
  "Blocks and links": "Blocs et liens",
  "The + beside an empty line, or {slash} at the start of one, opens the block menu: headings, lists, toggles, pictures and more. {at} anywhere links another note or board.":
    "Le + à côté d’une ligne vide, ou {slash} au début d’une ligne, ouvre le menu des blocs : titres, listes, blocs repliables, images et plus encore. {at}, n’importe où, fait un lien vers une autre note ou un tableau.",

  // ---- The page beside (3 stations, on the board) ----
  "Tour of the page beside": "Visite de la page à côté",
  "Tour of the page beside, step {a} of {b}": "Visite de la page à côté, étape {a} sur {b}",
  // 1. Its edge: tucked (the first time), or out already (clicked first).
  "The page beside": "La page à côté",
  "This board’s page waits at the edge. Point at it to peek; click or pull it out, and the notes make room.":
    "La page de ce tableau attend au bord. Pointez-la pour l’entrevoir ; cliquez ou tirez-la pour la sortir, et les notes lui font de la place.",
  "This board’s page, beside its notes. Pull its edge to make it wider; push it back to the side and it tucks away.":
    "La page de ce tableau, à côté de ses notes. Tirez son bord pour l’élargir ; repoussez-le vers le côté et elle se range.",
  // 2. Its button after the switch ({keys}: Ctrl+Maj+E).
  "Or its button": "Ou son bouton",
  "This button, or {keys}, brings the page out and puts it away.": "Ce bouton, ou {keys}, sort la page et la range.",
  // 3. The switch: Page · Colonnes · Mur.
  "Three sides of one board": "Trois faces d’un même tableau",
  "Page shows its page whole, Columns its notes, Wall its notes laid out freely. The page beside keeps the page close to the other two.":
    "Page montre sa page entière, Colonnes ses notes, Mur ses notes posées librement. La page à côté garde la page près des deux autres.",

  // ---- A card's page beside its board (3 stations; its name: the one above) ----
  "A note’s page, beside its board": "La page d’une note, à côté de son tableau",
  "It opens here, and the board stays in use next to it. Pull its edge to make it wider; push it back to the side to put it away.":
    "Elle s’ouvre ici, et le tableau reste utilisable juste à côté. Tirez son bord pour l’élargir ; repoussez-la vers le côté pour la ranger.",
  // ({esc}: Échap.)
  "One note after another": "Une note après l’autre",
  "Click another note’s dot: its page takes this one’s place. The same dot again puts the page away, and so does {esc}.":
    "Cliquez sur la pastille d’une autre note : sa page prend la place de celle-ci. La même pastille, une seconde fois, range la page ; {esc} aussi.",
  "All the room, when you want it": "Toute la place, quand vous voulez",
  "These arrows give the page the whole place; a button at the top right brings it back beside the board. Dobo keeps your choice for the next notes.":
    "Ces flèches donnent toute la place à la page ; un bouton, en haut à droite, la ramène à côté du tableau. Dobo retient votre choix pour les notes suivantes.",
  // The tour of writing's last station, on such a page: its ×.
  "Away, and back again": "La ranger, la retrouver",
  "This puts the page away, as the note’s dot does. The dot, or {o}, opens it again, and Search finds its words.":
    "Cette croix range la page, comme la pastille de la note. La pastille, ou {o}, la rouvre, et la recherche retrouve ses mots.",

  // ---- Details (4 stations, on a page the first time it is something) ----
  // ({kind}: what it is, « Livre » ; {board}: the board that gathers them, « Livres ». No article before
  // either: « Chaque Livre » and « sur Livres » read for any kind, whatever its gender.)
  "Tour of details": "Visite des détails",
  "Tour of details, step {a} of {b}": "Visite des détails, étape {a} sur {b}",
  "Its details": "Ses détails",
  "Each {kind} has the same details: add those you want to keep, and fill them in here. Point at the word {kind} anywhere to see them.":
    "Chaque {kind} a les mêmes détails : ajoutez ceux que vous voulez garder, puis remplissez-les ici. Pointez le mot {kind}, où qu’il soit, pour les revoir.",
  "Its symbol": "Son symbole",
  "It marks each {kind} wherever it shows: its note, Search, links and lists. A click on its word opens its card.":
    "Il signale chaque {kind} partout : sur sa note, dans la recherche, les liens et les listes. Un clic sur son mot ouvre sa carte.",
  "The board {board}": "Le tableau {board}",
  "Every {kind} is listed there, to sort and filter. “Open {board}” on its card takes you there.":
    "Chaque {kind} y figure, dans une liste à classer et à filtrer. « Ouvrir {board} », sur sa carte, vous y emmène.",
  // (Its card draws a list's foot: « 5 en tout », Somme, Moyenne: fr-vault-lists.ts's words.)
  "Totals at the foot": "Des totaux en bas",
  "On {board}, numbers add up at the foot of the list: a sum, an average, a count. A detail can also be worked out from others.":
    "Sur {board}, les nombres s’additionnent au bas de la liste : une somme, une moyenne, un compte. Un détail peut aussi se calculer à partir d’autres.",

  // ---- The Wall's tour, its station once pages exist (before Back) ----
  "Its page, on the wall": "Sa page, sur le mur",
  "Pull a note’s bottom edge down and its page shows here, to read and tick. Double-click its words to write.":
    "Tirez vers le bas le bord inférieur d’une note : sa page s’affiche ici, à lire et à cocher. Double-cliquez sur ses mots pour écrire.",
  // (Settings › Help and › The Wall, once pages exist: eight steps.)
  "Eight short steps on the wall itself: moving, tools, pictures, the pencil, threads, pages.":
    "Huit étapes sur le mur lui-même : se déplacer, les outils, les images, le crayon, les fils, les pages.",

  // ---- Their ways in: the "?" menu (how long each takes), Settings › Help's rows ----
  "30 s": "30 s",
  "Three short steps on a board: a page beside its notes, how to bring it out, how to put it away.":
    "Trois étapes sur un tableau : une page à côté de ses notes, comment la sortir, comment la ranger.",
  "The page beside needs more room than this: a wider window, or a wider docked panel.":
    "La page à côté demande plus de place : une fenêtre plus large, ou un panneau ancré plus large.",
  "Four short steps on a page you told what it is: its details, its symbol, the board that lists them, the totals.":
    "Quatre étapes sur une page dont vous avez dit ce qu’elle est : ses détails, son symbole, le tableau qui les liste, les totaux.",
  "This tour needs a note that says what it is. Open a note as a page and click “This is a…” under its name.": "Cette visite demande une note dont vous avez dit ce qu’elle est. Ouvrez une note en page et cliquez sur « C’est… » sous son nom.",
} satisfies Record<string, Entry>;
