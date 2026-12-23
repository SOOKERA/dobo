# Tâches et idées

Une tâche est une chose à faire : elle a une case à cocher et peut avoir une heure. Une idée est une chose à garder. Ce sont des lignes dans une note, et l’une peut devenir l’autre à tout moment.

## La ligne de saisie

Cliquez dans la ligne de saisie en haut (elle est prête dès que Dobo s’ouvre), écrivez, puis :

- **Entrée** ajoute une **tâche** ;
- **Maj+Entrée** ajoute une **idée** ;
- **Alt+Entrée** crée une **page**, dès que vous avez écrit une première page (voir [Une page depuis la ligne de saisie](#une-page-depuis-la-ligne-de-saisie)).

Avant même que vous appuyiez, la ligne sous le champ montre comment Dobo vous lit : tâche ou idée, l’heure trouvée, et la note où elle va. Sans **#note** ni **@tableau**, la ligne va dans « À trier ».

Vous pouvez écrire une heure (« demain 9h », « tomorrow 3pm »), une échéance (finissez par **!**) ou une répétition (« tous les lundis ») directement dans la ligne. Voir [Heures et rappels](times-and-reminders.md).

## Une page depuis la ligne de saisie

Dès que vous avez écrit une première page (voir [Écrire dans une note](writing.md)), la ligne de saisie montre un troisième bouton : **Tâche · Idée · Page**. D’ici là, elle reste telle qu’elle a toujours été.

- **Alt+Entrée**, ou un clic sur **Page**, fait de vos mots une nouvelle note et l’ouvre aussitôt en page, prête pour écrire : ce que vous tapez pendant qu’elle s’ouvre y va aussi. Aucune heure n’est lue dans ses mots.
- Elle va sur le tableau ouvert (un tableau principal aussi). Depuis un dossier, le calendrier, **Récents** ou **Tout**, elle attend dans « À trier » (voir [À trier et dépôt rapide](inbox-and-dump.md)).
- Gardez **Alt** enfoncé un instant, ou pointez **Page**, et la ligne sous le champ dit ce qui se passera : « S’ouvre aussitôt pour écrire : une nouvelle note sur ce tableau », « S’ouvre aussitôt, avec vos mots dedans »…
- Avec **#** et le nom d’une note, **Alt+Entrée** ajoute plutôt vos mots à la fin de la page de cette note, sous le « Ajouté » du jour (« Ajouté à la fin de sa page »), comme dans [Ajouter](#ajouter-dans-une-note). Un **#nom** qu’aucune note ne porte crée une page de ce nom, avec vos mots dedans : un seul **Annuler** la retire. **#à-trier** crée une page qui attend dans « À trier », et **@tableau** la pose sur ce tableau.

## Envoyer une ligne dans une note avec #

Ajoutez **#** et le début du nom d’une note : « Lait #cour » va dans « Courses ».

Dès que vous tapez **#**, une petite liste de vos notes s’affiche sous la ligne de saisie, et se resserre à mesure que vous écrivez :

- La meilleure correspondance est en surbrillance. **↑** / **↓** en choisissent une autre.
- **Espace** complète le nom de la note en surbrillance et ferme la liste (**Tab** et **Entrée** aussi, une fois que vous avez utilisé **↑** / **↓**).
- **Échap** ferme la liste et garde votre texte.
- Un nom de plusieurs mots s’écrit avec des tirets : « Grand Cellier » devient **#grand-cellier**.

La liste n’est pas obligatoire. Appuyez sur **Entrée** et Dobo trouve quand même la note, en souplesse : le nom entier d’abord, puis un nom qui commence par votre mot, puis un nom qui le contient, sans tenir compte des majuscules, des accents ni de la ponctuation ; à chaque étape, une note du tableau où vous êtes passe d’abord, puis une note de l’espace affiché. Quand rien ne correspond, Dobo crée une note de ce nom (la liste l’annonce : **Nouvelle note « vacances »**), et un court message le dit, avec **Annuler** : la note et la ligne repartent ensemble.

## Envoyer une ligne vers un tableau avec @

Dès que vous avez un tableau en plus des tableaux principaux, dans l’un ou l’autre espace, tapez **@** et le début du nom d’un tableau (l’indication sous le champ mentionne alors aussi **@tableau**) : la liste montre vos tableaux, chacun avec son chemin, et fonctionne comme celle de **#**. Sans y choisir, écrivez le nom entier du tableau (**@site-web**, **@beta-studio**).

- « Envoyer la version @site-web #acme » va dans la note « acme » du tableau Site web (créée là si elle n’y est pas).
- « Corriger le titre @site-web » crée une nouvelle note sur Site web, au nom de la ligne, avec la ligne dedans.
- Un **@** qui n’est pas le nom entier d’un tableau (« Appeler @sam ») reste dans votre ligne, qui va là où elle irait sans lui, et une adresse e-mail n’est jamais lue comme un tableau.

Voir [Tableaux et dossiers](boards-and-folders.md).

## Ajouter dans une note

Chaque note se termine par **Ajouter**. Cliquez dessus ou dans l’espace vide d’une note, ou choisissez **Ajouter** dans son menu, puis écrivez. **Tâche** et **Idée**, sous le champ, montrent ce que vous ajoutez :

- **Entrée** ajoute une tâche, **Maj+Entrée** une idée, directement dans cette note. Cliquez sur **Idée** (ou **Tâche**) pour choisir ce qu’ajoute **Entrée** pour cette ligne ; la suivante redevient une tâche. Quand la note a de la place, chaque touche s’affiche à côté de son mot ; sinon, pointez le mot pour la voir.
- **Ctrl+Entrée**, ou **Ajouter des étapes** sous les mots, ajoute la tâche et passe directement à ses [étapes](steps.md#ajouter-des-étapes). Depuis une étape, **Ctrl+Entrée** (ou **Entrée** sans rien écrire) vous ramène ici pour la tâche suivante.
- Au clavier, **Tab** passe des mots à **Tâche** · **Idée** (et **Page**, dès qu’il apparaît) : les flèches vont de l’une à l’autre, **Espace** ou **Entrée** en choisit une et vous ramène aux mots, et **Maj+Tab** y revient sans rien changer.
- Les heures, les répétitions et **!** marchent comme dans la ligne de saisie.
- **Page**, dès que vous avez écrit une première page (voir [Écrire dans une note](writing.md)) : un troisième bouton après **Tâche** et **Idée** (« Page Alt+Entrée » quand la note a de la place). **Alt+Entrée** (ou **Page**, puis **Entrée**) ajoute la ligne à la fin du texte de la note, sous un petit titre daté du jour (« Ajouté · jeu. 17 déc. »), et la note reçoit son icône de page si elle ne l’avait pas ; « Ajouté à sa page » le confirme, avec **Ouvrir** pour aller voir. Aucune heure ni répétition n’est lue dans une ligne envoyée là : ses mots y vont tels que vous les avez tapés. Tant qu’aucune page n’existe, **Ajouter** n’a que **Tâche · Idée**, et **Alt+Entrée** ajoute ce qu’ajoute **Entrée**.
- C’est **Alt+Entrée** qui envoie la ligne dans la page de la note, jamais **Ctrl+Entrée** : celui-là sert aux étapes d’une tâche.
- Le champ reste ouvert pour la ligne suivante : vous pouvez en écrire plusieurs d’affilée. **Échap** ou un clic ailleurs le ferme, et ce que vous avez écrit est ajouté, jamais perdu : des mots qui ne font pas encore une ligne (une heure seule) vous attendent dans le champ à sa prochaine ouverture. Passer à une autre appli le ferme sans rien ajouter : ce que vous avez écrit vous y attend jusqu’à ce que vous le rouvriez.

Depuis la ligne de saisie, **#** suivi du nom de la note y envoie aussi une ligne (voir plus haut).

La page d’une note montre ses tâches et ses idées en haut (voir [Écrire dans une note](writing.md#ce-quil-y-a-sur-une-page)), et ce sont exactement les mêmes lignes : une tâche cochée, modifiée ou datée sur une page est cette tâche-là sur le tableau, dans le calendrier et partout où elle s’affiche. Un tableau qui a sa propre page peut lui aussi avoir des tâches : **+ Tâche**, sous le nom de la page, ajoute la première.

## Gérer une ligne

- **Cocher une tâche** : cliquez sur sa case, ou sélectionnez-la et appuyez sur **Espace**. Une tâche cochée reste à sa place ; pour regrouper les tâches faites à la fin d’une note, choisissez **Mettre les tâches faites à la fin** dans son menu. Cochez la dernière tâche à faire d’une note et la note affiche **Tout est fait** (voir [Le tableau](the-board.md)).
- **Modifier une ligne** : double-cliquez dessus (ou sélectionnez-la et appuyez sur **Entrée** ou **F2**). **Entrée** enregistre, **Échap** laisse tel quel.
- **Supprimer une ligne** : son menu › **Supprimer**, ou sélectionnez-la et appuyez sur **Suppr**.
- **Déplacer une ligne** : appuyez sur ses mots et faites-la glisser sur une autre note, sur une tâche (elle devient une étape) ou sur le bandeau « À trier ». **Échap** pendant le transport la renvoie à sa place.
- **Faire d’une ligne une nouvelle note** : faites-la glisser sur **+ Nouvelle note**, la carte en pointillés qui attend au bout du tableau pendant que vous portez une ligne (la note y apparaît), ou sur n’importe quel coin vide du tableau (la note apparaît là où vous la déposez, puis se range sous la note du dessus). Ou choisissez **En faire une nouvelle note** dans le menu de la ligne : comme sur la carte en pointillés. La note prend les mots de la ligne pour titre (coupés vers 60 caractères) et la ligne y entre entière : son heure, ses étapes, son lien et ses images. Cela marche pour toute ligne, de « À trier » ou d’une note, tâche, idée ou étape. Un seul **Ctrl+Z** remet la ligne à sa place et retire la note.
- **Donner une heure à une tâche** : pendant que vous la portez, une bande apparaît juste sous le bandeau « À trier ». Glissez-y la tâche : les heures du jour s’y ouvrent, par-dessus les notes, et vous la déposez sur l’une d’elles (voir [Les heures du jour](the-hours-ruler.md)).
- **Le menu d’une tâche** (**⋯** sur la ligne, ou clic droit dessus) : son heure, **Choisir sur les heures du jour**, **Répéter**, **Rappel**, **Historique…** (celui d’une tâche qui se répète, voir [Heures et rappels](times-and-reminders.md#les-répétitions)), **Ajouter des étapes**, **Copier le texte**, **Lier à…**, **En faire une idée**, **En faire une nouvelle note**.
- **Le menu d’une idée** (clic droit dessus) : **Copier le texte**, **Lier à…**, **En faire une tâche**, **En faire une nouvelle note**, **Supprimer**.
- **Copier le texte** copie les mots de la ligne, avec l’adresse de son lien et le chemin de son fichier, chacun sur sa propre ligne ; un court « Copié » le confirme.

## Lier une ligne à un tableau ou une note

Dès que vous avez écrit une première page, une ligne peut avoir un lien vers un tableau ou une note (voir [Liens](links.md#lier-une-ligne)).

- **Lier à…**, dans le menu de la ligne, ouvre « Chercher un tableau ou une note » : tapez quelques lettres et choisissez. Son nom s’affiche après les mots de la ligne, avec son signe, et le suit quand il est renommé. Cliquez sur ce nom pour l’ouvrir.
- Une ligne a un seul lien. Choisissez-en un autre et il prend la place du premier (**Annuler** ramène le premier) ; **Retirer son lien**, dans le menu de la ligne, l’enlève. Les mots de la ligne restent tels quels.
- Une case à cocher du texte d’une page qui a un lien le garde quand vous en faites une tâche. Quand ses mots se terminent par le nom qu’elle cite, ce nom quitte les mots, puisqu’il s’affiche après eux de toute façon : « Relancer Photographe » devient « Relancer », lié à Photographe.
- Là où une ligne s’affiche seule (le calendrier, la ligne Ensuite, la carte du moment, un rappel, la recherche, **Copier le texte**), ses mots se terminent par le nom de ce qu’elle cite, sauf s’ils le disent déjà.

## Tâche ou idée

- Sur une idée, cliquez sur **En faire une tâche**.
- Sur une tâche, ouvrez son menu › **En faire une idée**.
- Au clavier : sélectionnez la ligne et appuyez sur **Retour arrière**. Pendant la saisie, **Retour arrière** tout au début de la ligne fait de même.

Une tâche qui devient une idée laisse son heure derrière elle. Une étape reste une tâche : seule une ligne à part entière peut devenir une idée.

## Dates écrites dans une note

Quand vous modifiez une tâche et y écrivez un jour et une heure (« Appeler le client demain 9h »), la date est soulignée en pointillé, avec une proposition **Rappel ?**. **Entrée** ajoute le rappel, **Échap** s’en passe. Dans **Paramètres › Journées et rappels › Dates écrites dans une note**, choisissez **Demander** (comme décrit), **Automatique** (seulement quand la date est sûre, un jour et une heure comme « lundi 14h30 ») ou **Non**.

## Images et fichiers

- **Collez une image** (**Ctrl+V**) la souris au-dessus d’une note : elle rejoint les images de cette note. Collée dans la ligne de saisie ou la barre de dépôt, elle arrive en nouvelle ligne dans « À trier ». Une image de plus de 40 Mo ne peut pas être gardée : un message le dit, et aucune ligne n’est créée pour elle. **Ctrl+Z** retire tout ce que vous avez collé, en une fois.
- **Déposez des fichiers** depuis l’Explorateur sur une note. Les images rejoignent celles de la note ; les autres fichiers deviennent une ligne avec une carte de fichier. **Ctrl+Z** retire tout le dépôt. Cliquez sur la carte pour ouvrir le fichier. Dobo ne lance jamais de programme ni de script depuis une carte : il les montre dans leur dossier. Quand un fichier ne s’ouvre pas (déplacé, supprimé), la carte dit pourquoi.
- **Un fichier d’un autre ordinateur** (un dossier partagé, un NAS) : la première fois, la carte demande une fois pour cet ordinateur : « Les fichiers de nas s’ouvrent depuis le réseau. Autoriser ? » **Autoriser** l’ouvre, et les fichiers de cet ordinateur s’ouvrent ensuite ; **Pas maintenant** le laisse. (L’ouvrir envoie votre identification Windows à cet ordinateur : voir [Confidentialité](privacy.md#les-fichiers-dun-autre-ordinateur).)
- **Dans le texte d’une page**, images et fichiers marchent un peu autrement : ils se placent là où vous les déposez ou les collez, et Dobo garde une copie d’un fichier plutôt qu’un lien. Voir [Écrire dans une note](writing.md#images).
- Une note montre une image en grand, avec des flèches quand il y en a plusieurs. Double-cliquez dessus pour la visionneuse : **←** / **→** pour parcourir, **Copier l’image**, **Ouvrir dans Photos**, **Retirer** (un message propose **Annuler**, et **Ctrl+Z** la remet aussi). **Échap** ferme.
- Une image dont le fichier n’est pas dans les dossiers de Dobo (venue d’une sauvegarde qui ne la contenait pas, par exemple) n’est cherchée nulle part ailleurs : Dobo ne va jamais de lui-même vers un autre emplacement. Une icône d’image discrète prend sa place, et dans la visionneuse, **Copier l’image** et **Ouvrir dans Photos** sont estompés ; leur info-bulle l’explique : « Cette image n’est pas dans les dossiers de Dobo ». Une image dont le fichier a disparu ou est abîmé reçoit la même icône et les mêmes boutons estompés, avec l’info-bulle « Cette image ne peut pas être lue » ; Dobo réessaie de l’afficher quand vous revenez à sa fenêtre, ou après une restauration.
