# Écarts Fadi — toitures (cas 4 du catalogue des extensions, lot C1, étape 4b)

Référence de l'outil Toiture et de l'Info entité d'une toiture (fiche D4-F5-053 du catalogue des extensions, lot C1 du cas 4
« Noyau ou hôte » ; maquette `c1-etape-4b-toiture.png`, validée par le maître d'ouvrage le 29 novembre 2026, sans débord).
La toiture est un objet de la Planche, recopié de la toiture de l'Atelier (contour, type, pente, épaisseur, décalage de
base) avec sa convention de géométrie : la Planche ne lit pas le modèle de l'Atelier. SketchUp n'a pas d'outil Toiture :
l'outil est **déclaré** au catalogue avec le statut `fadi`. Aucune pente ni épaisseur n'est fournie par Fadi, et aucune
pente minimale de couverture n'est contrôlée.

## § 1 — Toiture

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, O (famille Bâtiment du menu par familles). L'outil a aussi une icône et une entrée
  dans Outils (barre Volumes, Créer).
- **Barre d'options** : type (plate, monopente, deux pans), pente (degrés, inutile pour une toiture plate), épaisseur (m),
  base (m, « du niveau brut »), contour (tracé, murs). Une valeur non valable bloque la pose, avec son motif.
- **Contour** : tracé point à point (Entrée ou un clic sur le premier point le ferme ; une longueur tapée place le point
  suivant dans la direction du curseur), ou lu sur le nu intérieur d'un mur fermé.
- **Côté d'égout** (monopente, deux pans) : « Cliquez l'arête du faîtage, ou Entrée pour le côté le plus long. » Le côté
  cliqué est l'égout ; la pente monte perpendiculairement vers l'intérieur ; un toit à deux pans a son faîtage parallèle à
  ce côté, à mi-profondeur (convention de l'Atelier, fiche DA-07).
- **Résultat** : la toiture est posée en un pas d'historique « Toiture », épaisseur mesurée à la verticale, vers le haut,
  puis sélectionnée ; l'outil reste actif. Elle est rattachée au niveau de travail ; reconstruite, sa base est au niveau brut
  plus le décalage.
- **Refus, avec leur motif** : contour ouvert ou croisé, pente absente ou hors de 0 à 89 degrés, épaisseur nulle ou
  négative, contour non convexe pour une toiture en pente, toiture modifiée à la main (jamais reconstruite).

## § 2 — Info entité

- Type (modifiable), pente (modifiable, toiture en pente), épaisseur (modifiable), faîtage (altitude du dessus au point le
  plus haut, calculée), surface rampante (aire en plan de chaque pan divisée par le cosinus de la pente, calculée). Toute
  modification reconstruit la toiture sous le même identifiant, en un pas d'annulation. Une toiture plate passée en pente
  reprend la pente de la barre d'options.

## § 3 — Écarts déclarés par rapport à la maquette

- **Contour lu sur les murs** : un segment « Tracé · Murs » est ajouté à la barre d'options pour choisir la source du
  contour (la maquette le nomme dans sa note, sans montrer de commande) ; seul un mur fermé (boucle) est lu.
- **Toiture en pente sur un contour non convexe** : refusée avec son motif (les pans sont coupés par demi-plans, comme dans
  l'Atelier) ; la toiture plate accepte tout contour simple.
- **Pente absente** : la barre et l'Info entité refusent une toiture en pente sans pente ; il n'existe donc pas de toiture
  en pente « non évaluée » posée en contour plat pointillé.
- **Base à la pose** : à la pose, la base est au plan de travail plus le décalage ; elle est recalée sur le niveau brut à la
  première modification depuis l'Info entité.
- **Étages répétés, plan** : la copie d'un étage répété recopie la géométrie, pas l'annotation ; aucun tracé propre en plan.
- **En-tête de l'Info entité** : l'en-tête reste celui du groupe ; la ligne « Toiture » et ses valeurs suivent.
