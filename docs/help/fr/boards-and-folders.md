# Tableaux et dossiers

Quand un tableau devient trop chargé, donnez à un projet, à un client ou à un voyage son propre tableau, et regroupez vos tableaux dans des dossiers. Tant que vous n’avez pas créé votre premier tableau, Dobo fonctionne exactement comme avant : seuls les boutons **Tableaux** sont nouveaux, dans l’en-tête et au début du bandeau « À trier ».

## Tableaux, dossiers et tableau principal

- Un **tableau** accueille des notes, comme celui que vous connaissez déjà.
- Un **dossier** contient des tableaux et d’autres dossiers, sur autant de niveaux que vous voulez. Il ne contient jamais de notes lui-même.
- Chaque espace a un **tableau principal**, qui porte son nom : **Travail** et **Perso**. Toute note qui n’est pas sur un autre tableau s’y trouve : toutes vos notes d’avant les tableaux y sont donc. Le tableau principal ne peut être ni renommé, ni déplacé, ni supprimé, et il vient toujours en premier.

Dans chaque dossier, ses tableaux viennent d’abord, puis ses dossiers. Chaque espace a ses propres tableaux et dossiers, et toujours un seul « À trier » : son bandeau s’affiche en haut de chaque tableau, et les lignes sans destination y arrivent comme avant (voir [À trier et dépôt rapide](inbox-and-dump.md)).

## L’arbre

Le bouton **Tableaux**, à gauche de **Tout · Travail · Perso**, ou **Tableaux ›** au début du bandeau « À trier » (ou **Ctrl+Maj+B**), ouvre l’arbre à gauche du tableau. Les deux font la même chose, et **Tableaux ›** reste mis en avant tant que l’arbre est ouvert. Il glisse et pousse le tableau de côté ; dans une fenêtre étroite, il s’ouvre par-dessus et se referme dès que vous avez choisi ou créé un tableau. Dobo se souvient s’il était ouvert.

- Tout en haut, **Calendrier** ouvre le calendrier (vos tâches à heure fixe, jour par jour ; voir [Calendrier](calendar.md)). Il reste mis en avant tant que le calendrier est ouvert, et choisir un tableau referme le calendrier et ouvre ce tableau. Quand le calendrier est ouvert, **Ctrl+Maj+B** ouvre l’arbre avec le clavier sur **Calendrier**.
- Vient ensuite le tableau principal de chaque espace, puis ses tableaux, puis ses dossiers. Un trait discret suit chaque niveau, et chaque tableau indique combien de notes il contient. Un tableau qui s’ouvre sur son mur porte une petite marque de mur, dans une pastille devant ce nombre (« S’ouvre sur son mur ») ; quand **S’ouvre sur** est réglé sur **Toujours les colonnes** (**Paramètres › Calendrier et mur**, sous **Le mur**), il n’y en a aucune (voir [Le mur](the-wall.md)).
- Cliquez sur un tableau pour l’ouvrir, ou sur un dossier pour voir ce qu’il contient. La flèche d’un dossier le replie ou le déplie.
- Dans **Tout**, l’arbre montre les tableaux de Travail, puis ceux de Perso. Le haut de **Tout** réunit les deux tableaux principaux, comme avant.
- Pour le fermer : le **‹** en haut de l’arbre (**Masquer les tableaux**), de nouveau l’un des boutons **Tableaux**, ou **Ctrl+Maj+B**.

## Où vous êtes

Dès que vous êtes sur un autre tableau, un chemin au-dessus des notes indique où : **Travail › Clients › Acme › Site web**. Cliquez sur l’une de ses parties pour y aller. **‹ Retour** remonte d’un niveau, tout comme **Alt+Gauche**, le bouton Précédent de la souris et **Retour arrière** (sauf sur une ligne sélectionnée, où il fait passer de tâche à idée) ; **Alt+Droite** revient en avant. Le chemin, **‹ Retour** et « À trier » restent en haut pendant que vous faites défiler, et les notes s’estompent doucement en passant dessous. Quand ils prendraient trop de place (un tableau trop bas, dans une fenêtre basse ou sous la carte du moment, ou « À trier » ouvert avec beaucoup de lignes), ils défilent avec les notes.

Un dossier s’ouvre en cartes : une pour chacun de ses tableaux, avec son nombre de notes et de petites pastilles aux couleurs de ses notes, puis une pour chaque dossier, avec ce qu’il contient (« 2 tableaux · 1 dossier », ou « Vide »), et une carte en pointillés **Nouveau tableau** au bout.

Chaque espace garde en mémoire le tableau ouvert tant que Dobo tourne, même quand vous masquez le panneau ancré. Au démarrage, Dobo s’ouvre sur le tableau principal.

## Créer, renommer, supprimer

- **Nouveau tableau** et **Nouveau dossier** : au pied de l’arbre, dans le menu d’un dossier (**Nouveau tableau ici**, **Nouveau dossier ici**), dans le menu du tableau principal, ou sur la carte en pointillés au bout des cartes d’un dossier. Tapez le nom et appuyez sur **Entrée** (**Échap** pour renoncer). Deux tableaux ou dossiers au même endroit ne peuvent pas porter le même nom, et aucun, en haut d’un espace, ne prend le nom de son tableau principal.
- **Renommer** : double-cliquez dessus, sélectionnez-le dans l’arbre et appuyez sur **F2**, ou choisissez **Renommer** dans son menu.
- **Son menu** : clic droit dessus (ou, sélectionné dans l’arbre, **Maj+F10**). Celui d’un tableau : **Ouvrir**, **Personnaliser ce tableau…**, **Renommer**, **Déplacer vers…**, **Supprimer…**. Celui d’un dossier : **Nouveau tableau ici**, **Nouveau dossier ici**, **Renommer**, **Déplacer vers…**, **Supprimer…** (et **Ouvrir** sur sa carte, dans un dossier). Les parties du chemin au-dessus des notes ont le même menu (sauf **Tout**, dans Tout ; le tableau où vous êtes n’a pas **Ouvrir**).
- **Supprimer…** (ou **Suppr**, sélectionné dans l’arbre) demande d’abord quand il contient quelque chose, et rien n’est jamais perdu : les notes d’un tableau supprimé passent sur le tableau principal, les notes archivées aussi, et les tableaux et dossiers d’un dossier supprimé remontent d’un niveau. Le [mur](the-wall.md) d’un tableau part avec lui : ses images, son texte, ses zones et ses fils, que la question compte (« Supprimer le tableau “Site web” et son mur : 7 images, 2 textes ? ») ; ses notes trouvent des places libres sur le mur du tableau principal. **Annuler** (**Ctrl+Z**) remet tout comme avant, son mur aussi.

## Un style pour chaque tableau

Chaque tableau affiche le style principal, jusqu’à ce que vous lui en donniez un bien à lui : **Personnaliser ce tableau…**, dans son menu, l’ouvre avec le panneau Style sur **Ce tableau**, et ce que vous y changez ne vaut que pour lui. **Reprendre le style principal**, dans le même menu ou dans le panneau, le lui retire. Dans l’arbre, un tableau qui a son propre style en montre un petit aperçu, et d’un tableau à l’autre, le fond passe en fondu. Voir [Style et thèmes](style-and-themes.md).

## Déplacer des notes vers un autre tableau

- **Glissez une note sur un tableau de l’arbre.** Pendant que vous la portez, le tableau où elle irait s’éclaire. Vous pouvez aussi la déposer sur la première partie du chemin, son tableau principal.
- **Maintenez une note sur un bouton Tableaux** un instant : l’arbre s’ouvre, et vous la déposez sur un tableau d’un seul geste. Maintenue sur un dossier replié, elle le déplie.
- **Déplacer vers un tableau…** dans le menu **⋯** de la note : une petite liste de tous les tableaux avec leur chemin, où vous pouvez aussi taper pour en trouver un. L’emplacement actuel est coché.

Une note déplacée vers un tableau de l’autre espace passe dans cet espace. Un message indique où elle est allée (**Déplacée vers le tableau Site web**), avec **Annuler**. « À trier » reste toujours où il est.

Les nouvelles notes arrivent sur le tableau ouvert : **Nouvelle note**, le clic droit sur le tableau, une ligne glissée vers une nouvelle note et les modèles. Quand un dossier est ouvert, elles vont sur le tableau principal de l’espace, et un message le dit.

## Déplacer et ordonner tableaux et dossiers

Faites glisser un tableau ou un dossier dans l’arbre : un trait fin montre où il arrivera, et les lignes lui font de la place. Déposez-le sur un dossier pour l’y ranger. **Déplacer vers…** dans son menu fait la même chose depuis une liste, et un message indique où il est allé (**Tableau « Beta Studio » déplacé dans le dossier Clients**), avec **Annuler**. Une ligne sélectionnée, **Alt+↑** / **Alt+↓** la montent ou la descendent parmi celles de son type. Un dossier ne va jamais dans lui-même.

## Envoyer une ligne vers un tableau avec @

Dès que vous avez un tableau en plus des tableaux principaux, dans l’un ou l’autre espace, tapez **@** dans la ligne de saisie : une petite liste de vos tableaux s’affiche, chacun avec son chemin, le tableau ouvert en premier. Elle fonctionne comme **#** (voir [Tâches et idées](tasks-and-ideas.md)) : **↑** / **↓** choisissent, **Espace** complète dès que vous avez tapé le début du nom d’un tableau, **Échap** ferme la liste.

- **@site-web #acme** met la ligne dans la note « acme » du tableau Site web. Si ce tableau n’a pas de telle note, elle y est créée.
- **@site-web** seul crée une nouvelle note sur Site web, au nom des mots de la ligne, avec la ligne dedans.
- **@travail** l’envoie sur le tableau principal. Majuscules et accents ne comptent pas.

La ligne sous le champ dit où elle ira avant que vous appuyiez sur **Entrée** (« Nouvelle note sur Site web »). La liste trouve un tableau en quelques lettres, mais un **@** tapé sans y choisir doit porter le nom entier du tableau (**@site-web** pour Site web). Tout le reste, comme **@sam** dans « Appeler @sam », reste dans votre ligne tel que vous l’avez écrit, et la ligne va là où elle serait allée sans lui ; une adresse e-mail n’est jamais prise pour un tableau non plus. Quand deux tableaux portent le même nom, la liste montre les deux avec leur chemin ; tapé sans choisir, Dobo prend le plus proche du tableau où vous êtes.

Une **#note** seule cherche d’abord sur le tableau ouvert, puis dans le reste de l’espace, puis partout. Quand la note est sur un autre tableau, un message dit où la ligne est allée, avec **Afficher**.

## Ailleurs dans Dobo

- **[Le mur](the-wall.md)** : chaque tableau en a un, les tableaux principaux aussi. Une note peut aussi passer sur le mur d’un autre tableau de son espace : **Mettre sur un mur…** dans son menu.
- **[Rechercher](search.md)** trouve aussi les tableaux et les dossiers par leur nom, et montre où se trouve chaque note.
- **Faire le tri** regroupe les notes par tableau, celles du tableau ouvert d’abord (voir [À trier et dépôt rapide](inbox-and-dump.md)).
- **Les [Archives](archive.md)** indiquent de quel tableau vient chaque note, et **Restaurer** l’y remet.
- **Le [calendrier](calendar.md)** montre au départ tous les tableaux de l’espace ; le bouton de filtre de sa barre le limite à certains tableaux ou dossiers (un dossier coché en entier prend aussi ses nouveaux tableaux, et les tableaux sans heure ne sont pas listés), et un filtre enregistré garde ce choix sous un nom.
- La ligne Ensuite, les rappels, la carte du moment et le **Bilan du jour** couvrent toujours tout l’espace, quel que soit le tableau ouvert. Un rappel d’un autre tableau ouvre ce tableau, et propose de revenir.

## Touches

| Touches | Ce qu’elles font |
|---|---|
| Ctrl+Maj+B | Ouvrir ou fermer l’arbre |
| ↑ / ↓ · Début / Fin | Se déplacer dans l’arbre (↑ ou Début sur la première ligne : remonter sur **Calendrier**) |
| → / ← | Déplier ou replier un dossier, ou aller à sa première ligne / revenir à son dossier |
| Entrée · Espace | Ouvrir le tableau ou le dossier sélectionné |
| F2 | Le renommer |
| Alt+↑ / Alt+↓ | Le monter ou le descendre parmi ceux de son type |
| Maj+F10 · touche Menu | Son menu |
| Suppr | Le supprimer (demande d’abord quand il contient quelque chose) |
| Alt+Gauche · Retour arrière · bouton Précédent | Remonter d’un niveau (Retour arrière seulement quand aucune ligne du tableau n’est sélectionnée : sur une ligne, il fait passer de tâche à idée) |
| Alt+Droite · bouton Suivant | Revenir en avant |
| Échap | Par-dessus le tableau : fermer l’arbre. À côté : revenir au tableau, l’arbre restant ouvert |
