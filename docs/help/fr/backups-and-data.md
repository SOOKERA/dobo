# Sauvegardes et données

Vos notes vivent sur votre PC, dans un seul dossier, et Dobo les sauvegarde chaque jour. Pas de compte, rien à quoi se connecter.

## Où sont vos notes

**Paramètres › Mises à jour et à propos** indique quel Dobo vous avez, et où sont ses notes :

- **Installée** (avec Dobo-Setup.exe) : « Installée sur cet ordinateur. Mettre à jour ou réinstaller garde vos notes. » Les notes sont dans votre dossier utilisateur Windows, `%APPDATA%\com.sookera.ztodo`.
- **Portable** (Dobo.exe tout seul) : « Portable : vos notes restent dans le dossier data à côté de Dobo.exe, avec vos images et vos sauvegardes, sauf si vous leur avez choisi un autre dossier. Déplacez ou copiez le dossier entier. » Un Dobo portable utilise plutôt `%APPDATA%\com.sookera.ztodo` quand des notes d’un Dobo installé s’y trouvent déjà et que son dossier `data` n’en a pas encore. Quand son propre dossier n’accepte pas l’écriture (dans Program Files, sur un disque en lecture seule), il demande d’abord : voir [Installer et mettre à jour](install-and-update.md#dobo-portable).

**Paramètres › Vos notes › Dossier des données** montre le dossier lui-même ; **Ouvrir le dossier** l’ouvre dans l’Explorateur. On y trouve vos notes, les images ajoutées (aux notes et aux [murs](the-wall.md)), les images des cartes de liens, votre image de fond et, sauf si vous avez choisi un autre dossier, vos sauvegardes. Le dossier `pictures\thumbs` contient des copies plus petites de vos images, que le tableau et le mur affichent pour s’ouvrir vite ; Dobo les refait chaque fois qu’elles manquent. Une image retirée d’un mur reste dans le dossier tant qu’**Annuler** peut encore la ramener ; une image encore sur un mur ou dans une note n’est jamais effacée. Le dossier `page-pictures` contient les images et les fichiers de vos [pages](writing.md), et `search.sqlite` l’index de recherche de vos textes (Dobo le refait chaque fois qu’il manque). Les images et les fichiers peuvent vivre dans un autre dossier : voir [Images et fichiers](#images-et-fichiers).

## Images et fichiers

Les images et les fichiers peuvent prendre beaucoup de place, bien plus que les mots de vos notes. **Paramètres › Vos notes › Images et fichiers** les garde tous dans un même dossier : les images de vos notes et de vos murs, les images et les fichiers de vos [pages](writing.md), vos images de fond et celles des cartes de lien. Au départ, c’est le dossier des données, comme avant.

- **Choisir…** en prend un autre, sur un disque plus grand par exemple. Dobo y crée son propre dossier `Dobo` et y range tout, si bien que rien d’autre dans le dossier choisi n’est jamais touché ; les Paramètres montrent le dossier tel que vous l’avez choisi. Avant que quoi que ce soit ne bouge, Dobo dit combien va être déplacé et la place qu’il y a (« Déplacer 3,2 Go vers D:\Fichiers ? », « Il reste 412 Go sur D:. Vous pouvez continuer à travailler pendant le déplacement. »), avec **Déplacer** pour y aller.
- **Refusés avant que rien ne bouge** : un disque sans assez de place (« Pas assez de place à cet endroit. »), un dossier où Dobo ne peut pas écrire, un dossier dans les données de Dobo, un dossier dont le dossier `Dobo` contient déjà des choses que Dobo n’y a pas mises, ou appartient à un autre Dobo qui a d’autres notes, un déplacement déjà en cours (ou arrêté, qui attend), et un déplacement pendant que le dossier où ils sont maintenant n’est pas connecté (branchez-le d’abord).
- **Pendant le déplacement**, vous continuez à travailler, et les Paramètres montrent où il en est. Chaque fichier est copié, vérifié à sa nouvelle place, et seulement ensuite retiré de l’ancienne. Vous pouvez quitter Dobo sans crainte : le déplacement reprend au démarrage suivant.
- **Vos notes ne bougent pas.** Le fichier des notes ne contient que des mots, il est donc petit, et il reste dans le dossier des données, là où il est le plus en sûreté. Les sauvegardes aussi (sauf si vous leur avez choisi un autre dossier), comme l’index de recherche.
- **Quand le disque n’est pas là** (une clé USB débranchée, par exemple), Dobo s’ouvre quand même, et le dit : « D: n’est pas connecté. Les images et les fichiers qu’il contient réapparaîtront à son retour. Les nouveaux attendent sur ce PC et y passeront à ce moment-là. » Rien dans ce dossier n’est effacé pendant son absence, et rien n’est perdu. Un dossier qui tarde à répondre (sur un réseau, par exemple) ne retarde jamais l’ouverture de Dobo : votre tableau s’affiche tout de suite, et ces images dès qu’il répond.
- **Un disque qui n’est pas le bon** : le dossier `Dobo` porte une petite marque à lui, si bien qu’un autre disque sous la même lettre, ou un dossier `Dobo` supprimé à la main, n’est jamais pris pour lui. Si cette marque est perdue ou abîmée, Dobo la refait quand il y retrouve les images et les fichiers de vos notes. Sinon, les Paramètres le disent (« E:\ est connecté, mais le dossier Dobo qu’il contient n’est pas celui de ce Dobo… ») et le traitent comme un disque absent : rien n’y est touché, et les nouvelles images et les nouveaux fichiers attendent sur ce PC (« En attente sur ce PC : 3 »).
- **Seulement ce dont personne d’autre ne peut avoir besoin** : dans un dossier que vous avez choisi, Dobo ne supprime une image ou un fichier que s’il en est certain : il l’y a mis lui-même, vos notes ne l’utilisent plus, et ce dossier n’a jamais servi à un autre Dobo. Tout le reste y demeure, aussi longtemps que vous l’y laissez.
- **Deux Dobo, un seul dossier** : copiez le dossier des données d’un Dobo (un Dobo portable gardé en double, ou mis sur un second PC), et les deux utilisent le même dossier pour leurs images et leurs fichiers. Chacun montre les siens et en ajoute, et dès lors aucun des deux n’y supprime plus jamais rien : aucun ne peut donc perdre ce que l’autre utilise encore. Quand l’un d’eux s’installe ailleurs (**Revenir au dossier par défaut**, ou un autre dossier), ceux que ses notes utilisent sont copiés (« Copier 3,2 Go vers D:\Fichiers ? »), et le dossier les garde tous. Un Dobo que vous avez déplacé sur un autre disque ou un autre PC compte comme un second, car Dobo ne peut pas le distinguer d’une copie ; un Dobo seulement renommé, ou déplacé sur le même disque, non.
- **Oublier ce dossier**, sous ces lignes, sert pour un disque qui ne reviendra pas : Dobo revient au dossier par défaut et garde ce qui attend sur ce PC. Rien ne vient de ce dossier : les images et les fichiers qui y sont restés apparaissent comme manquants. S’il revient un jour, choisissez-le de nouveau avec **Choisir…** et Dobo les retrouve, quoi que ce dossier contienne d’autre.
- **Si un déplacement s’arrête** : un disque débranché pendant le déplacement ne fait rien perdre ni basculer. Le déplacement attend (« Le déplacement vers D:\Fichiers attend un disque qui n’est pas connecté. Il reprendra de lui-même à son retour. ») et reprend tout seul quand le disque revient. Un déplacement qui échoue (un fichier illisible, un disque plein) dit pourquoi, avec **Réessayer** et **Annuler** : **Annuler** y renonce, et vos images et vos fichiers restent où ils étaient. Un déplacement qui attend un disque peut toujours être abandonné avec **Annuler**, au cas où ce disque ne reviendrait jamais : rien n’est supprimé, vos images et vos fichiers restent là où vos notes les trouvent, et vous pouvez choisir un autre dossier. Une fois que vos notes utilisent déjà le nouveau dossier et que les deux dossiers sont là, il ne reste qu’à terminer le déplacement, avec **Réessayer**.
- **Revenir au dossier par défaut** les ramène tous dans le dossier des données, avec le même soin.

Les sauvegardes gardent toujours chaque image et chaque fichier, où que soit le dossier, sauf celles faites pendant que Dobo n’y a pas accès (voir plus bas). La désinstallation avec **Supprimer aussi mes notes** retire de son dossier `Dobo` les fichiers que Dobo y a mis, puis ce dossier une fois vide ; le dossier que vous avez choisi, et tout ce qu’il contient d’autre, restent. Si son disque n’est pas branché à ce moment-là, ou si un autre Dobo se sert peut-être aussi de ces fichiers, le dossier `Dobo` y reste, et le désinstalleur le dit : supprimez-le vous-même, sauf si un autre Dobo l’utilise.

Un Dobo plus ancien ne cherche les images que dans son dossier des données. Avant de revenir à l’un d’eux, choisissez **Revenir au dossier par défaut** et laissez le déplacement se terminer.

## Les sauvegardes quotidiennes

**Paramètres › Vos notes › Sauvegardes** :

- **Sauvegarder chaque jour** (activé au départ) : une copie de vos notes et images, une fois par jour, avec vos murs (la place de chaque note, leurs images et les traits dessinés dessus, leur texte, leurs zones et leurs fils) et vos pages (leur texte, leurs images et leurs fichiers, leurs liens, ce qu’est chaque note et ses détails, les listes et les calculs). Les 14 dernières sont gardées. (Les copies plus petites de `pictures\thumbs` ne sont pas sauvegardées, l’index de recherche non plus : après une restauration, Dobo les refait, quelques-unes à la fois.) Une sauvegarde faite pendant que Dobo n’a pas accès au dossier choisi pour les images et les fichiers (son disque n’est pas branché, par exemple) ne contient que ceux de ce PC, et le dit dans la liste : « sans certaines images ni certains fichiers (Dobo n’y avait pas accès) ». Tant qu’il n’y a pas accès de nouveau, Dobo garde la plus récente sauvegarde de chaque sorte qui les contient tous, en plus du nombre habituel.
- **Dossier** : où vont les sauvegardes. Au départ, un dossier `backups` dans le dossier des données, et une ligne discrète le rappelle dessous (comme pour tout dossier sur le même disque ou partage réseau que vos notes) : « Gardées avec vos notes, sur le même disque. Un dossier sur un autre disque les protège si celui-ci lâche. » **Choisir…** en prend un autre (un disque synchronisé ou externe, par exemple) ; **Par défaut** y revient. Désinstaller Dobo ne supprime pas un dossier que vous avez choisi : il est à vous, supprimez-le vous-même si vous le souhaitez.
- **Sauvegarder** en fait une tout de suite.
- **Vos sauvegardes** contient la liste, repliée sous une seule ligne qui dit combien il y en a et la date de la plus récente : cliquez dessus pour l’ouvrir ou la refermer. Dedans, elles sont rangées par type, de la plus récente à la plus ancienne, chacune avec sa date et sa taille. Une sauvegarde faite avant une mise à jour qui n’a pas pu aller dans le dossier que vous avez choisi (voir [Installer et mettre à jour](install-and-update.md)) y est aussi, « dans le dossier des données ».

Chaque type garde ses propres dernières sauvegardes : en faire à la main ne chasse jamais les quotidiennes.

| Sorte | Faite | Gardées |
|---|---|---|
| **Quotidienne** | une fois par jour | les 14 dernières |
| **À la main** | avec **Sauvegarder** | les 10 dernières |
| **Avant une restauration** | par **Restaurer…**, des notes que vous aviez | les 5 dernières |
| **Avant une mise à jour** | après chaque mise à jour, avant que la nouvelle version n’ajoute quoi que ce soit à vos notes (« Pour Dobo 1.1.0 », avec le numéro de la version) | les 3 dernières |

Un dossier de sauvegardes hors du dossier des données est plus sûr : il reste même si le dossier des données est supprimé, ou si le disque lâche.

## Restaurer une sauvegarde

Ouvrez **Vos sauvegardes**, cliquez sur **Restaurer…** à côté de l’une d’elles, puis **Restaurer celle-ci** (ou **Garder les miennes** si vous changez d’avis). Avant de restaurer, Dobo sauvegarde vos notes actuelles, rien ne se perd : « Restauré. Vos notes d’avant sont gardées en sauvegarde, elles aussi. »

La sauvegarde ramène ses notes, ses images, ses murs, ses pages et ses paramètres, avec leurs liens, leurs détails, leurs listes et leurs calculs (les résultats des calculs sont refaits à son arrivée), pas ses journées : un bilan du soir déjà fermé reste fermé, et **Faire le tri** ne sonne pas une nouvelle fois aujourd’hui. Elle ne ramène pas non plus les ordinateurs depuis lesquels vous avez autorisé l’ouverture de fichiers (voir [Tâches et idées](tasks-and-ideas.md#images-et-fichiers)), ni son dossier des sauvegardes (une sauvegarde venue d’un autre PC garde celui de ce PC), ni ce qu’elle disait des sauvegardes à son époque.

Une restauration ne fait rien disparaître pour de bon. Ce qui attend dans la corbeille de la sauvegarde revient avec au moins 7 jours devant lui, même si ses 30 jours touchaient à leur fin : vous avez le temps de **Remettre** ce que vous voulez garder.

Une page ouverte au moment de restaurer est d’abord enregistrée : ce que vous y avez écrit va dans la sauvegarde « Avant une restauration », puis la page se ferme. Une sauvegarde faite avant l’arrivée des pages ramène des notes sans texte. Si vous écrivez pendant une restauration, ce que vous écrivez va aussi dans la sauvegarde « Avant une restauration ». Si le disque de cette sauvegarde a disparu juste à ce moment, Paramètres › Vos notes › Sauvegardes indique où ces changements sont gardés.

## Revenir à un Dobo plus ancien

Dobo 1.7.0 ajoute à votre fichier de notes ce dont les pages, les liens, les détails, les listes et les calculs ont besoin. Dobo 1.5.3 à 1.6.1 ouvrent toujours ce fichier, sans rien y abîmer. Ils ne montrent simplement pas ce qui est venu après eux : le texte de vos pages, les liens, ce qu’est chaque note et ses détails, les listes et les calculs, la page d’un tableau et, avant la 1.6.0, la couleur d’une carte. Tout cela reste dans le fichier, tel quel.

Là-bas, une note en attente dans « À trier » s’affiche sur le tableau principal, et une note qui est aussi un tableau, sur son tableau, toutes deux comme des notes ordinaires. Un tableau archivé ou supprimé est caché ; ses notes sont dans les archives ou la corbeille de ce Dobo.

Revenez à cette version : tout est de nouveau là, avec ce que vous avez changé entre-temps. Une note en attente que vous avez mise sur un tableau là-bas reste sur ce tableau, par exemple.

Avant de revenir en arrière, cliquez sur **Sauvegarder** dans cette version : les sauvegardes d’un Dobo plus ancien ne contiennent pas les images et les fichiers de vos pages. Si vous avez choisi un dossier pour les images et les fichiers, revenez aussi d’abord au dossier par défaut (voir [Images et fichiers](#images-et-fichiers)).

Une note avec du texte ou des détails que vous supprimez pour de bon là-bas revient dans la corbeille de cette version à son démarrage suivant, avec son texte et ses détails ; ses tâches et ses idées sont perdues (voir [Archives et corbeille](archive.md#revenir-à-une-version-plus-ancienne-de-dobo)). Trois choses ne peuvent pas être gardées, parce que ce sont les anciens Dobo eux-mêmes qui les font :

- **Une note en attente** supprimée pour de bon dans un Dobo 1.5.4 à 1.6.1 revient elle aussi dans la corbeille, mais **Remettre** la pose sur le tableau principal, pas dans « À trier » : ces versions oublient qu’elle attendait.
- **Un tableau resté 30 jours dans la corbeille** pendant que vous utilisez l’un d’eux disparaît pour de bon au démarrage suivant de cette version. Ses notes qui ont du texte ou des détails attendent 30 jours de plus dans la corbeille.
- **Une note sans texte ni détails**, supprimée pour de bon là-bas, a disparu, comme elle l’aurait fait ici. Un détail d’une autre note qui la nommait (un Client sur un Projet, par exemple) ne nomme plus rien.

Les murs sont arrivés avec Dobo 1.5. En revenant à un Dobo d’avant eux, les murs ne s’affichent pas, et les images qui ne sont que sur un mur (dans aucune note) peuvent être effacées par lui : mettez-les d’abord dans une note, ou cliquez sur **Sauvegarder** avant de revenir en arrière (cette sauvegarde les garde). Les notes déplacées vers un autre tableau sous l’ancien Dobo peuvent encore apparaître en visite sur le mur de leur ancien tableau : **Retirer de ce mur** les en retire. Les notes de la corbeille apparaissent dans les archives d’un Dobo antérieur à 1.5.4 : restaurées là-bas, elles retrouvent leur tableau à votre retour ; supprimées là-bas, elles disparaissent.

## Si vos notes ne s’ouvrent pas

Rarement, le fichier des notes ne peut pas être ouvert au démarrage de Dobo : une erreur de disque l’a endommagé, un autre programme le tient, ou il ne peut pas être modifié. Dobo affiche alors un écran calme qui dit ce qui se passe, au lieu de ne pas démarrer :

- **Le fichier de vos notes est endommagé.** Rien n’est renommé tant que vous n’avez pas choisi. Dobo essaie d’abord de le réparer : quand tout ce qu’il peut encore lire tient dans un nouveau fichier, **Utiliser les notes réparées** vient en premier, avec le nombre de notes et de lignes qu’elle contient (une réparation peut en manquer, comparez donc avec la sauvegarde). Ensuite, **Réessayer** relit le fichier (un lecteur qui a mal répondu une fois peut le lire en entier maintenant), **Restaurer la sauvegarde la plus récente** (sa date et son nombre de notes et de lignes sont affichés : la plus récente qui est intacte), ou **Commencer avec un tableau vide** (vos paramètres suivent s’ils peuvent encore être lus). Chacun de ces choix met d’abord le fichier endommagé de côté, tel quel, sous le nom `broken-<date>.sqlite` dans le dossier des données : rien n’est supprimé, et les images qu’il nomme sont gardées tant qu’il est là. Si le choix ne peut pas être fait, le fichier reprend sa place. **Quitter Dobo** laisse tout tel quel, et l’écran revient au démarrage suivant.
- **Vos notes peuvent être récupérées** : un démarrage précédent a mis vos notes de côté parce qu’elles ne pouvaient pas être lues, et elles se lisent en entier maintenant. **Récupérer mes notes** vous fait reprendre là où vous en étiez.
- **Un autre programme utilise vos notes** (souvent un antivirus, un outil de synchronisation ou de sauvegarde) : rien n’est renommé. Patientez un instant, puis **Réessayer**.
- **Vos notes ne peuvent pas être enregistrées** : Windows laisse Dobo lire le fichier mais pas le modifier (le fichier ou son dossier est en lecture seule). Décochez **Lecture seule** dans les Propriétés du fichier, puis **Réessayer**.
- **Vos notes ne se sont pas ouvertes**, pour une autre raison : **Réessayer** d’abord ; ensuite, vous pouvez restaurer la sauvegarde la plus récente ou commencer avec un tableau vide, et le fichier est mis de côté dans les deux cas (et reprend sa place si ce n’est pas possible).
- **Le tableau n’a pas pu démarrer** : votre choix a marché, mais le tableau ne s’est pas affiché. **Réessayer** ; s’il ne démarre toujours pas, quittez Dobo et rouvrez-le. Vos notes restent telles quelles.

Une seule valeur abîmée dans vos notes (des lettres à la place d’une date, par exemple) n’empêche jamais le tableau de s’ouvrir : Dobo la répare au démarrage et garde le reste tel quel. Une copie entière du fichier tel qu’il était est faite d’abord, dans le dossier des données : `ztodo-before-mending-<date>.sqlite`. Si la place manque pour cette copie, Dobo ne change rien à vos notes et montre ce qu’il peut en lire, jusqu’au démarrage suivant.

**Ouvrir le dossier des données** montre le dossier dans l’Explorateur. **Haut** / **Bas** passent d’un choix à l’autre, **Entrée** le choisit.

## Emporter vos notes sur un autre PC

1. Sur l’ancien PC, cliquez sur **Sauvegarder**, puis copiez le dossier des sauvegardes (ou seulement la plus récente) sur une clé USB ou un disque partagé.
2. Sur le nouveau PC, installez Dobo, ouvrez **Paramètres › Vos notes › Sauvegardes › Dossier › Choisir…** et prenez le dossier copié.
3. Cliquez sur **Restaurer…** à côté de la sauvegarde, puis **Restaurer celle-ci**. Vos notes et vos images reviennent telles quelles.

Avec un Dobo portable, c’est plus simple : copiez tout son dossier, `Dobo.exe` et `data` ensemble. Si vous avez choisi un autre dossier pour les images et les fichiers, choisissez d’abord **Revenir au dossier par défaut**, pour qu’ils soient tous dans `data` aussi. (Si vous l’avez oublié, les deux Dobo continuent d’utiliser ce dossier : voir [Images et fichiers](#images-et-fichiers).)

Votre style (thèmes, styles, mélanges, couleurs) peut aussi voyager seul, dans un fichier `.ztheme` : voir [Style et thèmes](style-and-themes.md#partager-un-style-ou-lemporter-sur-un-autre-pc).

## Enregistrer vos notes en Markdown

Les fichiers Markdown sont du texte simple que bien d’autres applis savent ouvrir : une appli de notes, un éditeur de texte. Dès que vous avez écrit une première page, Dobo peut y enregistrer vos notes, toutes ou une seule page.

**Paramètres › Vos notes › Tout enregistrer en Markdown**, sous **Sur cet ordinateur** : « Vos notes en fichiers simples que d’autres applis peuvent ouvrir, leurs images à côté, dans un nouveau dossier. Ce n’est pas une sauvegarde. » **Enregistrer…** demande où, et y crée un nouveau dossier au nom du jour (« Dobo 2026-12-21 ») :

- **Travail** et **Perso**, et dans chacun vos dossiers et vos tableaux comme dans l’arbre, chaque note en un fichier dans le dossier de son tableau (les notes du tableau principal à côté des dossiers). La page d’un tableau est dans son dossier, sous son nom. Un dossier **À trier** contient les notes qui y attendent, et un dossier **Archives** ce que vous avez archivé.
- **Images et fichiers**, en haut : chaque image et chaque fichier une seule fois, sous son propre nom, et les notes renvoient vers eux.
- Chaque fichier commence par le nom de la note, ce qu’elle est et ses détails, puis ses tâches et ses idées (avec leurs étapes, leurs heures et leurs répétitions), ses images et son texte. Un lien vers une autre page mène au fichier de cette page.
- Chaque liste devient un fichier CSV à côté de sa page, qu’un tableur sait ouvrir. Il contient ce que la liste montre : les mêmes lignes dans le même ordre, sous les mêmes en-têtes, avec ses filtres (**Où** seulement si la liste l’affiche). Les nombres s’écrivent avec un point et les colonnes sont séparées par des virgules, en français aussi : Excel en français peut donc vous demander comment l’ouvrir. Un texte qui commence par = + - ou @ reçoit une apostrophe (') devant lui, pour qu’un tableur ne le prenne pas pour une formule.

La corbeille n’y est pas, ni les couleurs. Une image ou un fichier absent à ce moment-là (son disque débranché) est signalé à sa place, et Dobo vous dit combien il en manque. Si vos derniers mots ne sont pas encore enregistrés, il attend : « Vos derniers mots ne sont pas encore enregistrés : ils n’y seraient pas. Réessayez dans un instant. »

Il n’écrit jamais par-dessus quoi que ce soit : un nom déjà pris reçoit « (2) ». S’il s’arrête en route (un disque qui se remplit, par exemple), il retire ce qu’il a créé, et seulement cela.

**Une seule page** : sur la page, **⋯** › **Enregistrer en Markdown…** l’enregistre seule, en un fichier là où vous voulez, ses images et ses fichiers dans un dossier à côté (« Dune (fichiers) ») et ses listes en fichiers CSV. Les liens vers d’autres pages n’y sont que leurs noms, puisque ces pages ne sont pas avec elle.

Une copie en Markdown n’est pas une sauvegarde : Dobo ne sait pas la relire. Pour mettre vos notes à l’abri, ou les emporter sur un autre PC, servez-vous des [sauvegardes](#les-sauvegardes-quotidiennes).

## Pense-bêtes de Windows

Au premier lancement, si Pense-bêtes contient des notes, la fenêtre d’accueil demande : « Récupérer vos 4 notes de Pense-bêtes ? » Rien n’arrive tant que vous ne cliquez pas sur **Importer**. **Pas maintenant** les laisse où elles sont, et Dobo ne redemande pas. Dans les deux cas, vous pouvez les récupérer à tout moment depuis **Paramètres › Vos notes › Récupérer les notes de Pense-bêtes (Windows)** (**Importer**). Dobo lit la base de données de Pense-bêtes sur ce PC, depuis une copie : vos Pense-bêtes ne sont jamais modifiés, et rien ne quitte votre PC. Les notes déjà sur le tableau ne sont pas ajoutées deux fois.
