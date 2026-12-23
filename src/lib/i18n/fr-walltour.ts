// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// French for the Wall's own tour (see fr.ts): seven stations along a Then thread, on the wall
// itself (wallTourPlan.ts, WallTour.svelte), and the ways in (the "?" menu on a Wall, Settings, the
// 1.5.0 users' toast, the quick tour's Wall step). « Visite du mur » for the tour, « Ensuite » for a
// Then thread, « À suivre » for Up next, as in fr-wall.ts. A keycap in a step's words is a
// placeholder ({fit}, {esc}…), its keys named by keysText (« Échap », « Ctrl+Maj+W »).
// Laid down together (T0) so the engine (T1) and the way in (T2) never share this file.
import type { Entry } from "../i18n.svelte";

export const walltour = {
  // ---- A station: its tab, its × and its foot ----
  // (The tab over each station, in the Up next colour, as a woken note's.)
  "Wall tour": "Visite du mur",
  // (The foot: Skip (quiet) · Back · Next, Done on the last; on the first, Back reads Skip. The
  // quick tour's own words, the same here.)
  Skip: "Passer",
  Back: "Retour",
  "Next (tour)": "Suivant",
  "Done (tour)": "Terminé",
  "Next step": "Étape suivante",
  "Skip the tour": "Passer la visite",
  "Close the tour": "Fermer la visite",
  // (Each station is a dialog; this is said politely as one wakes.)
  "Wall tour, step {a} of {b}": "Visite du mur, étape {a} sur {b}",

  // ---- The seven steps (wallTourPlan.ts) ----
  // 1. Beside the board's notes.
  "The other side of your board": "L’autre côté de votre tableau",
  "The same notes, live: tick a task here and it’s ticked in the columns too. Notes from other boards can visit, their path over their title.":
    "Les mêmes notes, en direct : cochez une tâche ici, elle l’est aussi dans les colonnes. Des notes d’autres tableaux peuvent venir en visite, leur chemin au-dessus du titre.",
  // 2. Beside the zoom (the ghost hand drags with the right button). {zoom}: Ctrl+wheel; {fit}:
  // Shift+1 (its key, never "Fit": docked, the zoom's button has no such word). The second line is
  // for someone whose wheel zooms the wall (Settings › The Wall).
  "Move around": "Se déplacer",
  "The wheel moves the view and {zoom} zooms. Hold the right button and drag to go anywhere; {fit} shows the whole wall.":
    "La molette déplace la vue et {zoom} zoome. Maintenez le bouton droit et glissez pour aller où vous voulez ; {fit} montre tout le mur.",
  "The wheel zooms. Hold the right button and drag to go anywhere; {fit} shows the whole wall.":
    "La molette zoome. Maintenez le bouton droit et glissez pour aller où vous voulez ; {fit} montre tout le mur.",
  // (A keycap that is a key and the wheel.)
  "Ctrl+wheel": "Ctrl+molette",
  // 3. Beside the dock (each tool's key over it). {words}: T; {zone}: Z.
  "Your tools": "Vos outils",
  "Each has its key. Words and zones go straight on the paper: {words} to write, {zone} for a zone round what’s selected.":
    "Chacun a sa touche. Le texte et les zones se posent à même le papier : {words} pour écrire, {zone} pour une zone autour de la sélection.",
  // 4. Beside a picture, its bar out.
  "Pictures, with their own tools": "Des images, avec leurs outils",
  // ("on the wall", never "here": nothing is pasted while the tour shows.)
  "Paste or drop them on the wall. Select one for its bar: actual size, turn, flip, crop, grey, see-through, and Float on top, over your other apps.":
    "Collez-les ou déposez-les sur le mur. Sélectionnez-en une pour afficher sa barre : taille réelle, rotation, miroir, rognage, gris, transparence, et Faire flotter par-dessus tout, même vos autres applis.",
  // 5. Beside the same picture (the ghost pen rings a detail). {pencil}: D; {eraser}: E.
  "Mark them up": "Annotez-les",
  "{pencil} takes the pencil: draw on a picture as on a print, and the strokes move with it. {eraser} is the eraser.":
    "{pencil} prend le crayon : dessinez sur une image comme sur un tirage, les traits la suivent. {eraser} pour la gomme.",
  // 6. Beside a Then thread and its Up next note.
  "Then, up next": "Ensuite, à suivre",
  "Point at a note, then drag from one of its dots to another note: a Then thread. Once the first note is done, the next one wakes, Up next.":
    "Pointez une note, puis glissez depuis l’un de ses points jusqu’à une autre : un fil Ensuite. Une fois la première terminée, la suivante se réveille, À\u00a0suivre.",
  // 7. Beside Back and the switch (the whole route shows). {esc}: Esc; {turn}: Ctrl+Shift+W;
  // {help}: the "?" button. (The bar's button, "‹ Back", not the station's own Back.)
  "Back to the columns": "Retour aux colonnes",
  "After the tour, ‹\u00a0Back, {esc} or {turn} turns the board over again. Find this tour in the {help} menu.":
    "Après la visite, ‹\u00a0Retour, {esc} ou {turn} vous ramène aux colonnes. Retrouvez cette visite dans le menu {help}.",

  // ---- What a station brings when the wall has none of its kind (in memory, never saved) ----
  // (A note done, threaded Then to the next one, which wakes, Up next; words; a zone; a picture.)
  "Plan the shoot": "Préparer le tournage",
  "Book the studio": "Réserver le studio",
  "Choose the lights": "Choisir les lumières",
  "Shoot day": "Jour de tournage",
  "Set up the lights": "Installer les lumières",
  "Take the first shots": "Faire les premières prises",
  Ideas: "Idées",
  "Late-day light, by the glass roof.": "Lumière du soir, côté verrière.",
  Mood: "Ambiance",
  "Sample picture": "Image d’exemple",
  // (Under the sample picture, small: it is only shown, never kept.)
  "Sample · in memory": "Exemple · en mémoire",
  // (Beside the ghost hand on the Move around step, after a small mouse, its right button lit.)
  drag: "glisser",

  // ---- The ways in ----
  // (The "?" menu on a Wall: first, a touch stronger, the quick tour below it.)
  "Tour of the wall": "Visite du mur",
  "1 min": "1 min",
  // (Settings › The Wall, and Settings › Help beside the quick tour.)
  "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.":
    "Sept étapes sur le mur lui-même : se déplacer, les outils, les images, le crayon, les fils.",
  "Take the tour": "Faire la visite",
  // (Once, to those who used the Wall in 1.5.0, the next time they open one.)
  "New: a one-minute tour of the wall.": "Nouveau : une visite du mur en une minute.",
  "Not now": "Pas maintenant",
  // (The quick tour's Wall step, with its half-line: on a board, and in All or a folder.)
  "Every board has a second side: its wall, where notes, pictures and words go freely. Click this switch or press {keys}. It has its own short tour.":
    "Chaque tableau a un second côté : son mur, où notes, images et textes se placent librement. Cliquez sur ce bouton ou faites {keys}. Il a sa propre petite visite.",
  "Every board has a second side: its wall, where notes, pictures and words go freely. Open a board, Work or Personal, then click its Columns · Wall switch, or press {keys}. It has its own short tour.":
    "Chaque tableau a un second côté : son mur, où notes, images et textes se placent librement. Ouvrez un tableau, Travail ou Perso, puis cliquez sur son sélecteur Colonnes · Mur, ou faites {keys}. Il a sa propre petite visite.",
} satisfies Record<string, Entry>;
