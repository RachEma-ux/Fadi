# Écarts Fadi — garde-corps le long d'un chemin (famille F07, lots 0 et 1)

Référence de l'outil Garde-corps et de son panneau (famille F07 « Éléments d'architecture », lots 0 et 1 ; maquettes
`analyses/familles/F07-Architecture/maquettes/f07-lot01a-trace.png` et `f07-lot01b-rouvert.png`, point 45 validé par le
maître d'ouvrage le 29 novembre 2026, options recommandées). SketchUp n'a pas d'outil Garde-corps : l'outil est
**déclaré** au catalogue avec le statut `fadi`. Fadi ne fournit **aucune** hauteur ni aucun vide réglementaire : toutes
les valeurs sont saisies par l'utilisateur ou lues sur un composant d'agence qu'il choisit.

## § 1 — Chemin (lot 0, socle commun)

- Un chemin est un tracé en plan et son **profil en long, lu et jamais saisi** (`chemins.ts`) :
  - **chemin tracé** : points cliqués (ou longueurs tapées), tous à l'altitude du premier ; profil horizontal ;
  - **rive de dalle** : rives d'une dalle ou de ses trémies, suivies d'un coin à l'autre, au dessus de la dalle ; profil
    horizontal ;
  - **rive d'escalier** : bord libre d'une volée (gauche ou droit en montant) ; profil = ligne des nez de marche, du
    premier nez (une contremarche au-dessus du départ) au nez de la dalle d'arrivée. Il est relu sur l'escalier à chaque
    régénération : il suit l'escalier s'il change. Un escalier dont la hauteur n'est pas évaluée rend le chemin illisible.
  - **rive de rampe** (lot 3, point 94) : bord gauche ou droit d'une rampe ; profil = dessus des tronçons et des paliers,
    contournant chaque palier de ce côté ; relu sur la rampe à chaque régénération (voir `ecarts-fadi-rampe.md`).
- Le chemin servira aussi à l'escalier (lot 4) et au profil régénérable (lot 7).

## § 1 bis — Outil Garde-corps (lot 1)

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+A (famille Bâtiment, règle des portes 21a). Icône et entrée dans Outils
  (barre Volumes, Créer).
- **Barre d'options** : Suivre (Chemin tracé, Rive de dalle, Rive d'escalier, Rive de rampe) ; Hauteur, Poteaux (pas maximal), Barreau,
  Vide entre barreaux (maximal), Main courante (m) ; Composant d'agence (un garde-corps d'agence posé dans la Planche
  prête sa hauteur, son barreau et sa lisse, reprise comme main courante). Une valeur non valable bloque la pose.
- **Étapes** : voir la consigne de chaque façon de suivre ; Entrée ou double-clic termine un chemin tracé ou des rives
  suivies ; Échap annule. Mesures : longueur du tronçon tracé (ou de la dernière rive suivie).
- **Géométrie** (axe sur le chemin) : un poteau à chaque coin et au pas, de section égale à la main courante, du chemin au
  dessous de la main courante ; dans chaque intervalle, le moins de barreaux verticaux possible pour que le vide entre deux
  éléments voisins (mesuré en plan, le long du chemin) ne dépasse pas le vide saisi ; main courante continue, coupée
  d'onglet aux coins, dessus à la hauteur saisie au-dessus du chemin (au droit des nez de marche sur un escalier).
- **Pose** : un groupe ordinaire « Garde-corps » de la racine, en un pas « Garde-corps », sélectionné ; rattaché au départ
  de l'escalier (rive d'escalier) ou au niveau de travail. Repère GC1, GC2… dans l'ordre de pose.

## § 2 — Réouverture

- Un **double-clic** sur un garde-corps ouvre son panneau (au lieu d'entrer dans le groupe) : chemin, profil en long,
  hauteur, poteaux (pas et nombre calculé), barreaux (section, vide et nombre calculé), main courante (section et
  longueur), niveau. Chaque valeur modifiée régénère le garde-corps sous le même identifiant, en un pas.
- **Régénérer** relit le chemin (escalier modifié) ; **Modifier le chemin** reprend l'outil sur la même façon de suivre et
  remplace le chemin, en un pas.
- Un garde-corps modifié à la main (déplacé, groupe édité) n'est plus régénéré : le panneau le dit et ses champs sont figés.

## § 3 — Écarts déclarés

- Barreaux verticaux seulement (pas de remplissage plein dans ce lot, point 45 option A).
- Le chemin d'une rive d'escalier et celui d'une rive de dalle sont deux garde-corps distincts (maquette : GC1 et GC2).
- Le garde-corps garde la place de son chemin si la dalle suivie change : Régénérer reprend les points gardés (une rive
  de dalle est recopiée à la pose, pas relue).
- Entrer dans le groupe d'un garde-corps reste possible depuis le menu contextuel de l'objet ; il n'est alors plus
  régénéré.
