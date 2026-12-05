# Écarts Fadi — sol et plinthes d'un local (famille F07, lot 6)

Référence de l'outil Sol et plinthes et de son panneau (famille F07 « Éléments d'architecture », lot 6 ; maquettes
`analyses/familles/F07-Architecture/maquettes/f07-lot6a-pose.png` et `f07-lot6b-rouverte.png`, point 108 validé le
5 décembre 2026 sous délégation du maître d'ouvrage, options A). L'outil est **déclaré** au catalogue avec le statut
`fadi`. Fadi ne fournit **aucune** épaisseur ni hauteur : elles sont saisies ; tout le reste est **lu** sur le local et
sur les baies des murs qui le bordent.

## § 1 — Outil Sol et plinthes

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+L (famille Bâtiment, lettre réservée F07). Icône sur mesure et entrée dans
  Outils (barre Volumes, Créer).
- **Barre d'options** : Sol (épaisseur), Plinthe (hauteur par épaisseur). Un champ laissé vide = élément non généré
  (sol seul ou plinthe seule) ; la plinthe demande hauteur et épaisseur. Le sol fini du niveau du local est affiché à
  côté, lu : l'épaisseur du sol ne l'écrit jamais (la hauteur libre du local reste calculée avec le sol fini du niveau).
- **Étapes** : le contour du local visé est surligné ; un clic génère son sol et sa plinthe en un pas « Sol et
  plinthes » (un local qui en a déjà les voit remplacés, même identifiant).
- **Géométrie** :
  - **sol** : la face du local (trous déduits) extrudée de son altitude sur l'épaisseur saisie ; groupe « Sol n » ;
  - **plinthe** : sur chaque boucle de la face (contour, puis tour des trous et des poteaux), vers l'intérieur du local,
    posée sur le sol (sur la face s'il n'y a pas de sol) ; angles saillants et rentrants coupés en **onglet** (bissectrice,
    joint visible sur le dessus) ; **coupe droite** au droit de chaque baie dont l'emprise en plan touche l'arête et dont
    le bas est sous le haut de la plinthe (portes, portes-fenêtres, fenêtres basses, ouvertures) ; groupe « Plinthes n » ;
  - refus nommé si la plinthe ne tient pas dans un angle (épaisseur trop forte pour une arête courte).
  - Les deux groupes sont rattachés au niveau du local ; ils ne touchent ni aux murs, ni au local, ni au niveau.
- **Aucun contrôle réglementaire** dans ce lot. Hors périmètre : faux plafonds, calepinage (F11).

## § 2 — Suivi et réouverture

- À chaque opération, dans le même pas d'annulation, sol et plinthe sont **régénérés** si la face du local a changé, ou
  si une baie bordante a changé (ajout, déplacement, largeur, allège, genre) ; ils sont **retirés** si le local est
  supprimé ou si sa face a disparu ou n'est plus horizontale.
- Un **double-clic** sur le sol ou la plinthe ouvre le panneau : local lu (numéro, nom, surface, niveau), valeurs
  saisies, sol fini du niveau (lu, écart signalé), coupures (repères des baies), longueur de plinthe posée,
  **Régénérer**, **Retirer le sol**, **Retirer la plinthe**. Une valeur changée régénère en un pas ; vider un champ
  retire l'élément.
- Sol ou plinthe **modifié à la main** (groupe ouvert, effacé) : l'ensemble n'est plus suivi ni régénéré, le panneau le
  dit et ses champs sont figés.
- Échange et enregistrement : la table `solsPlinthes` est validée à la lecture, jamais crue sur parole.
