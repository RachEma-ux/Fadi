# Écarts Fadi — composants dynamiques (outil Interagir, rotations, références, action au clic)

Ces comportements s'inspirent des composants dynamiques de SketchUp (outil Interact, attributs RotX / RotY, références
« Objet!Attribut », fonctions SET et ALTER de l'attribut OnClick). Ils n'ont pas été relevés en direct : ils sont livrés
comme choix Fadi déclarés (statut « fadi » à l'Instructeur), révisables par un relevé futur. Ils vivent dans l'extension
« Composants dynamiques » de la Planche Sandbox (phase 1, lot 1, 26 novembre 2026).

## 1. Interagir

- **Rôle.** Déclencher l'action au clic d'un composant dynamique, sans passer par le panneau.
- **Geste.**
  1. Le survol désigne le composant visé le plus profond qui porte une action au clic (un composant imbriqué passe avant
     son parent).
  2. Le clic exécute l'action : chaque paramètre nommé passe à la valeur suivante de sa liste, puis le composant est
     redessiné. Un clic = un pas d'annulation.
  3. Une action en erreur ne change rien au modèle ; le message d'erreur est affiché.
- **Refus nommés** : aucun composant dynamique avec une action au clic sous le curseur ; modèle en lecture seule.
- **Raccourci** : Ctrl + Maj + F (couche Fadi). **Barre** : Sélection. **Icône** : main qui clique (`hand-click`).

## 2. Rotations RotX et RotY

- Une règle peut porter RotX, RotY et RotZ (degrés). Ordre d'application : RotX, puis RotY, puis RotZ (R = Rz · Ry · Rx),
  autour du centre de l'occurrence.
- Un attribut de rotation sans règle garde l'angle actuel de l'occurrence dès qu'un autre attribut de rotation a une
  règle.

## 3. Références « Objet!Attribut »

- Une formule de règle peut lire un attribut d'un autre enfant du même composant : `Porte!LenX`, `Pied!Z`. `Parent!` lit
  le composant lui-même, comme avant.
- Attributs lisibles : tous les attributs de règle (X, Y, Z, LenX, LenY, LenZ, RotX, RotY, RotZ, Hidden, Material,
  Copies). Une référence lit la valeur calculée par la
  règle de l'objet visé, sinon sa valeur actuelle.
- **Refus nommés** : aucun objet de ce nom, nom porté par plusieurs objets, attribut non lisible, référence circulaire,
  référence dans un paramètre (un paramètre ne lit pas les objets ; seule une règle le peut).

## 4. Action au clic (SET et ALTER)

- Champ « Au clic » du panneau Composant dynamique : une ou plusieurs actions séparées par « ; », par exemple
  `ALTER("Ouverture", 0, 90)` ou `SET("Tiroirs", 2, 3, 4)`.
- SET et ALTER font la même chose dans Fadi : le paramètre passe à la valeur suivante de la liste (ou à la première si sa
  valeur actuelle n'y figure pas). Les animations et les autres fonctions d'OnClick (ANIMATE, REDRAW, GOTOSCENE…) ne sont
  pas reprises.
- **Refus nommés** : fonction inconnue, forme invalide (nom de paramètre entre guillemets puis au moins une valeur),
  paramètre absent du composant, action de plus de 500 caractères (description refusée).

## 5. F18, lots 0–1 : variation et paramètres de projet

- Le lot 0 introduit `variation.ts`, sans écran : tirage reproductible à graine et lois attracteur, formule et image.
- Le lot 1 ajoute les unités de longueur du projet, les références `Projet!nom`, Nom et Balise, et l’édition groupée
  des options communes en un seul pas. Changer, renommer ou supprimer un paramètre du projet redessine ses lecteurs
  dans le même pas et en indique le nombre. Les scripts peuvent lire un paramètre par `planche.parametre(nom)`.
- La recette `apps/web/e2e/planche-f18-dynamiques.mjs` est déclarée dans la tranche `p2` de la CI. La préproduction
  dérive cette liste de la CI ; aucune entrée manuelle n’est requise dans le déployeur.
- Écart accepté à la maquette 1c : le changement de valeur est formulé « passe de 0,60 m à 0,70 m ».

## 6. Longueur reçue : recalcul au lieu d'étirement (DC-0, 22 décembre 2026)

- Un composant reçoit une longueur s'il a un paramètre saisi `LenX`, `LenY` ou `LenZ` (pas une formule) qu'une de ses
  formules lit. C'est la convention d'« Ajuster à la face ».
- Une règle LenX, LenY ou LenZ du parent écrit cette longueur dans l'enfant, le redessine, puis descend. L'outil Échelle,
  la répétition d'un geste et `mettreAEchelle` des scripts font de même. L'échelle revient à 1 sur cet axe, le miroir
  reste, et l'ancrage du geste garde son rang dans la boîte de l'objet.
- Une définition employée ailleurs n'est jamais changée : l'instance est détachée et nommée « Étagère 6,00 m ». Le nom suit
  la dimension tant que personne ne le change. Les copies de même taille partagent leur définition ; deux tailles font deux
  lignes de nomenclature.
- Sans ce paramètre, l'objet est étiré comme avant et un avis nomme l'axe. Une longueur hors de la liste ou des bornes de
  l'option est refusée, jamais arrondie.
- Limites d'un geste : 8 niveaux, 2 000 redessins, comptés avant le premier, aucun composant qui se contient lui-même. Au-delà, le geste est refusé aussitôt avec le nombre demandé, et rien n'est modifié.
- Dessin d'avant ce lot : rien ne change à l'ouverture. À la modification suivante du composant, la taille affichée devient
  sa valeur (sauf sur la longueur saisie dans ce même geste), un message le dit et l'annulation défait les deux.
  L'objet ne bouge pas : le début de sa boîte affichée reste en place, même s'il est centré sur son origine ou en miroir.
- Session partagée : la copie étirée par l'outil Échelle prend toujours sa propre définition, même quand elle est la seule.
  Sans cela, un participant qui annule retrouverait la taille donnée entre-temps par un autre.
- Non repris : « Remettre à l'échelle un import » garde l'échelle brute ; une échelle oblique aux axes de l'objet l'étire,
  avec un avis.
- Recette : `apps/web/e2e/planche-dynamique-longueur.mjs`, tranche `p2` ; session à deux navigateurs : `planche-dynamique-session.mjs`, tranche `organisations`.

## 7. Une copie à la fois (DC-1, 22 décembre 2026)

- Le panneau dit ce qu'une option ou un clic change : « Les N copies », comme toujours et au départ, ou « Celle-ci
  seulement ». Le choix vaut aussi pour les curseurs de la vue et pour l'outil Interagir, dont la consigne le dit.
- « Celle-ci seulement » sépare la copie au premier changement, en un pas : elle prend sa propre définition et son propre nom,
  le message la nomme, Annuler la réunit. Un changement refusé ne sépare rien.
- Les groupes traversés sont détachés avec elle. Un composant répété qui la contient ne l'est pas : la copie change alors dans
  chacune de ses copies, et le panneau le dit (« Celle-ci, dans les 2 copies de Bloc »).
- Métré, débit et session partagée suivent : les quantités comptent toutes les copies ; un classement du métré, une cote ou un
  texte posés dans la copie la suivent.
- Le panneau est en sections pliées (Options, Formules, Autres commandes). Erreurs et avis restent hors des sections. Au
  téléphone, un résumé passe à la ligne.
- Les listes de choix se saisissent en lignes « libellé, valeur » ; une valeur vide vaut son libellé. 50 choix au plus.
- Un ancien dessin ne change pas à l'ouverture.
- Recettes : `apps/web/e2e/planche-dynamique-copie.mjs`, tranche `p2`, et `planche-dynamique-session.mjs`.

## 8. Comportements sans formule (DC-3, 25 décembre 2026)

- Trois fiches écrivent les règles d'un composant : « Répéter un objet », « Montrer ou cacher un objet », « Réagir au
  clic ». Ce sont des règles ordinaires, visibles dans « Formules » : le format du dessin ne change pas.
- Les champs partent vides. « Valider » reste inactif tant qu'il manque une valeur, et la fiche la nomme. Un retrait vide
  n'est pas compté.
- La phrase sous la fiche est l'effet obtenu par le moteur sur une copie du dessin, y compris la longueur au-delà de
  laquelle un exemplaire s'ajoute.
- Le nombre d'exemplaires s'écrit `CEILING(ROUND((longueur - retraits) / écart, 6), 1)` : sans l'arrondi, 0,9 / 0,3 donne un
  exemplaire de trop. Une règle écrite sans l'arrondi se relit aussi, et ne change pas à l'ouverture.
- Une formule écrite à la main qui n'a pas la forme d'une fiche s'affiche telle quelle, sans crayon. Une fiche ne la
  remplace jamais.
- Au clic, une longueur garde son unité (« 2.4 m ») au lieu de devenir un nombre nu.
- Recette : `apps/web/e2e/planche-dynamique-comportements.mjs`, tranche `p2`.
