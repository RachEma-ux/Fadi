# Écarts Fadi — profil d'architecture le long d'un chemin (famille F07, lot 7)

Référence de l'outil Profil le long d'un chemin et de son panneau (famille F07 « Éléments d'architecture », lot 7 ;
maquettes `analyses/familles/F07-Architecture/maquettes/f07-lot7a-pose.png` et `f07-lot7b-rouvert.png`, point 110 validé
le 5 décembre 2026 sous délégation du maître d'ouvrage, options A). L'outil est **déclaré** au catalogue avec le statut
`fadi`. Fadi ne fournit **aucune** section, hauteur, pas ni élément : les sections viennent de la section courante des
profilés (contour saisi ou ligne de catalogue sourcé), l'élément répété est un composant du projet.

## § 1 — Outil Profil le long d'un chemin

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+U (famille Bâtiment, lettre réservée F07). Icône sur mesure et entrée dans
  Outils (barre Volumes, Créer).
- **Barre d'options** : Chemin (Tracé, Rive de dalle, Rive d'escalier, Rive de rampe ; socle du lot 0, comme le
  garde-corps) ; Section (la section courante des profilés, lue, choisie avec l'outil Profilé) ; pose (bas centre,
  centre, haut centre de la boîte de la section) à une hauteur au-dessus du chemin ; **+ un profil** garde la section
  courante avec sa pose et sa hauteur, pour en superposer une autre (les profils gardés sont listés dans la barre,
  **Vider** les oublie — seul ajout à la maquette, pour défaire la liste) ; Élément répété (composant du projet ou
  aucun), sa répartition (par pas, par nombre par segment, ajusté) et sa valeur (pas, nombre, pas maximal).
- **Étapes** : comme le garde-corps — clics du tracé (longueur tapée possible), double-clic ou Entrée termine ; rive
  suivie d'un coin à l'autre ; bord de volée ou rive de rampe d'un clic. Un pas « Profil le long d'un chemin ».
- **Géométrie** :
  - chaque section est **balayée** le long du chemin, centrée en largeur sur lui ; angles coupés en **onglet**
    (bissectrice en plan), extrémités **droites** (fermées) sur un chemin ouvert ; suit la pente d'une volée ou d'une
    rampe ;
  - l'élément répété est posé **debout**, tourné selon le segment, au premier point, à chaque angle et au pas : par pas
    depuis le début de chaque segment (le reste au bout), par nombre d'éléments par segment, ou **ajusté** (pas réel
    calé pour tomber juste aux deux bouts du segment, au plus le pas maximal), comme « Copier le long d'un chemin » (F02) ;
  - le tout est un groupe « Profil Pn » rattaché au niveau (départ de l'escalier ou de la rampe suivie, sinon niveau de
    travail) ; refus nommé au-delà de 5 000 éléments ou de 12 sections.
- **Aucun contrôle réglementaire** dans ce lot. Hors périmètre : profil régénérable des moulures intérieures (corniches)
  au sens d'un gabarit d'agence, bouts autres que droits (la liste « extrémités » du panneau ne propose que « droites »).

## § 2 — Suivi et réouverture

- À chaque opération, dans le même pas d'annulation, le profil est **régénéré** si son chemin a changé (escalier ou
  rampe modifiés) ; une **rive de dalle est copiée à la pose** et ne suit pas la dalle : le panneau le dit, et
  **Modifier le chemin** la reprend ; il est **retiré** si son chemin devient illisible (escalier ou rampe supprimés) ou si son
  groupe a été effacé.
- Un **double-clic** sur le profil ouvre le panneau : chemin lu (genre, points, longueur en plan, **Modifier le
  chemin**), sections (désignation, pose, hauteur, **Retirer** au-delà de la première), source, élément (composant,
  répartition, valeur, nombre posé), bouts (onglet, extrémités droites), état, **Régénérer**, **Retirer le profil**.
  Une valeur changée régénère en un pas. Un composant ou une répartition choisis sans valeur attendent leur valeur, champ
  vide ; un pas en mètres n'est jamais repris comme un nombre. L'unité est écrite dans le champ.
- Profil **modifié à la main** (groupe ouvert) : il n'est plus suivi ni régénéré, le panneau le dit et ses champs sont
  figés.
- Échange et enregistrement : la table `profilsChemin` (préfixe « u ») est validée à la lecture, jamais crue sur parole ;
  copié dans une variante, le profil garde son annotation sur la copie (comme le garde-corps).
