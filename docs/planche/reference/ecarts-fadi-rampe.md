# Écarts Fadi — rampe par tronçons (famille F07, lot 3)

Référence de l'outil Rampe et de son panneau (famille F07 « Éléments d'architecture », lot 3 ; maquettes
`analyses/familles/F07-Architecture/maquettes/f07-lot3a-trace.png` et `f07-lot3b-rouverte.png`, point 94 validé le
4 décembre 2026 sous délégation du maître d'ouvrage). SketchUp n'a pas d'outil Rampe : l'outil est **déclaré** au
catalogue avec le statut `fadi`. Fadi ne fournit **aucune** pente maximale ni longueur de palier : largeur, pente, palier
et épaisseur sont saisis par l'utilisateur ; le dénivelé est **lu** sur les niveaux.

## § 1 — Outil Rampe

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+R (famille Bâtiment ; R est pris par Répéter l'étage). Icône et entrée dans
  Outils (barre Volumes, Créer).
- **Barre d'options** : niveau de départ et niveau d'arrivée (listes), Largeur, Pente (« 5 % »), Palier, Épaisseur ;
  Garde-corps : aucun. Une valeur non valable bloque la pose.
- **Étapes** : premier clic, le départ ; chaque clic suivant fixe la fin d'un tronçon. Entre deux tronçons, un **palier**
  plat de la longueur saisie prolonge le tronçon précédent dans sa direction ; le tronçon suivant part du palier **tout
  droit ou à angle droit** (à gauche ou à droite), selon la direction du clic. Quand la hauteur restante est atteinte,
  la rampe **s'arrête d'elle-même** à l'altitude du niveau d'arrivée et se pose en un pas « Rampe ». Une longueur tapée
  (« 6 ») fixe la fin du tronçon dans la direction du curseur ; une pente tapée (« 4,5 % ») change la pente de la rampe
  en cours ; Entrée sans valeur pose la rampe, le dernier tronçon s'allongeant jusqu'au niveau d'arrivée ; Retour arrière
  retire le dernier tronçon ; Échap annule.
- **Profil en long** (panneau pendant le tracé) : altitudes lues sur les niveaux (sols finis), pente saisie, paliers
  plats ; recalculé à chaque mouvement ; « reste à monter » donné avec la longueur qu'il demande à la pente saisie.
- **Contrôle de la pente et des paliers** : **non évalué** (aucune table de règles sourcée n'est chargée).
- **Géométrie** : un prisme par tronçon (dessus incliné) et par palier (dessus plat), d'épaisseur verticale saisie, de la
  largeur saisie centrée sur l'axe. Un groupe ordinaire « Rampe » de la racine, rattaché au niveau de départ. Repère R1,
  R2… dans l'ordre de pose. Sans sol fini sur l'un des deux niveaux, la rampe n'est pas posée (dénivelé non évalué).

## § 2 — Réouverture

- Un **double-clic** sur une rampe ouvre son panneau (au lieu d'entrer dans le groupe) : niveaux (dénivelé lu), largeur
  et épaisseur, pente, palier ; tableau des tronçons et paliers (longueur en plan, pente, de → à) et total ; contrôle
  « non évalué ».
- Une valeur changée **régénère** la rampe en un pas, sous le même identifiant : les tronçons gardent leur direction et
  leur longueur, le dernier s'allonge ou se raccourcit pour arriver au niveau. **Régénérer** relit les niveaux.
  **Modifier le chemin** reprend l'outil et remplace le tracé, en un pas.
- **Garde-corps sur une rive…** ouvre l'outil Garde-corps (lot 1) en façon de suivre « Rive de rampe » : un clic sur la
  rive gauche ou droite pose un garde-corps dont le chemin suit les tronçons et les paliers de la rampe (relu à chaque
  régénération du garde-corps).
- Une rampe modifiée à la main (groupe ouvert, déplacée) n'est plus régénérée : le panneau le dit et ses champs sont figés.

## § 3 — Écarts déclarés

- Virages à angle droit seulement dans ce lot (ni angle libre, ni demi-tour) ; le palier d'un virage doit être au moins
  aussi long que la rampe est large, sinon le tronçon suivant chevauche le précédent.
- Une seule pente pour tous les tronçons d'une rampe.
- Rampe montante du niveau de départ au niveau d'arrivée seulement ; la rampe véhicule relève de F09.
- Murets, bordures chasse-roues et export IFC hors périmètre de ce lot.
- Tableau des tronçons : la colonne de la maquette « De → à » s'intitule « Altitudes » et ses cellules disent « ±0,00 à
  +0,30 » (règle de l'interface : aucun symbole Unicode, flèche comprise).
- Garde-corps de la barre : la liste « aucun ▾ » de la maquette propose aussi rive gauche, rive droite et deux rives ; le
  garde-corps est posé avec la rampe, dans le même pas, avec les valeurs de l'outil Garde-corps.
