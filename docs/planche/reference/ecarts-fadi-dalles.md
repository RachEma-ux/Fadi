# Écarts Fadi — dalles (cas 4 du catalogue des extensions, lot C1, étape 4a)

Référence de l'outil Dalle et de l'Info entité d'une dalle (fiche D4-F5-053 du catalogue des extensions, lot C1 du cas 4
« Noyau ou hôte » ; maquette `c1-etape-4a-dalle.png`, validée par le maître d'ouvrage le 29 novembre 2026). La dalle est un
objet de la Planche, recopié de la dalle de l'Atelier (contour, trémies, épaisseur, usage, décalage) : la Planche ne lit pas
le modèle de l'Atelier. SketchUp n'a pas d'outil Dalle : l'outil est **déclaré** au catalogue avec le statut `fadi`. Aucune
épaisseur n'est fournie par Fadi, et aucune épaisseur minimale ni réglementaire n'est contrôlée.

## § 1 — Dalle

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, F (famille Bâtiment du menu par familles ; la maquette disait L, lettre prise entre-temps par la bibliothèque d'éléments, #566, validée le même jour ; F est la première lettre libre de la famille, extensions comprises). L'outil a aussi une icône et une entrée
  dans Outils (barre Volumes, Créer).
- **Barre d'options** : épaisseur (m), usage (plancher ou isolée), décalage du dessus (m), contour (tracé, murs, face). Une
  valeur non valable bloque la pose, avec son motif.
- **Contour tracé** : « Cliquez le point suivant du contour ; Entrée ferme le contour. Maj : trémie. » Une longueur tapée
  place le point suivant dans la direction du curseur ; un clic sur le premier point ferme aussi le contour.
- **Contour lu sur les murs** : un clic à l'intérieur d'un mur fermé prend son nu intérieur.
- **Contour lu sur une face** : un clic sur une face horizontale prend son contour ; ses trous deviennent des trémies.
- **Trémie** : Maj frappé seul fait passer au contour de trémie, et retour. La boucle fermée suivante est ajoutée à la dalle
  qui la contient, en un pas « Trémie ».
- **Résultat** : la dalle est posée en un pas d'historique « Dalle », épaisseur vers le bas, puis sélectionnée ; l'outil reste
  actif. Elle est rattachée au niveau de travail ; reconstruite, son dessus est au niveau brut plus le décalage.
- **Refus, avec leur motif** : contour ouvert ou croisé, trémie hors de la dalle ou qui en touche une autre, épaisseur nulle
  ou négative, dalle modifiée à la main (jamais reconstruite).
- **Hauteur libre** : la hauteur libre des locaux du niveau inférieur (étape 1b) lit la dalle directement.

## § 2 — Info entité

- Épaisseur (modifiable), usage (modifiable), dessus (au niveau brut, ou décalé), surface (contour moins trémies), nombre de
  trémies, chacune retirable par sa croix. Toute modification reconstruit la dalle sous le même identifiant, en un pas
  d'annulation.

## § 3 — Écarts déclarés par rapport à la maquette

- **Contour lu sur les murs** : seul un mur fermé (boucle) est lu ; des murs séparés qui se touchent ne forment pas un contour.
- **Étages répétés** : la copie d'un étage répété recopie la géométrie de la dalle, pas son annotation ; la copie n'a pas
  d'Info entité de dalle. La dalle de l'étage source reste modifiable.
- **Dessus à la pose** : à la pose, le dessus est au plan de travail plus le décalage ; il est recalé sur le niveau brut à la
  première modification depuis l'Info entité.
- **Représentation en plan** : la dalle apparaît en plan comme tout volume de la Planche ; aucun tracé propre (hachure,
  trémie barrée) n'est ajouté dans cette étape.
- **En-tête de l'Info entité** : l'en-tête reste celui du groupe (« Groupe solide », volume) ; la ligne « Dalle » et ses
  valeurs suivent, comme pour un mur.
