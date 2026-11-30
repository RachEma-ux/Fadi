# Écarts Fadi — courbes libres (famille F03 Surfaces libres, lots 0 et 1)

Référence des outils « Courbe de Bézier » et « Courbe par points » et de la courbe libre du modèle (fiche de mission
`analyses/familles/F03-Surfaces-libres/Mission.md`, missions M1 et M2 ; maquettes `f03-lot0-info-entite.png`,
`f03-lot1a-bezier.png`, `f03-lot1b-par-points.png`, `f03-lot1c-telephone.png`, point 33 validé par le maître d'ouvrage le
29 novembre 2026). Les deux outils sont propres à Fadi : ils sont **déclarés** au catalogue avec le statut `fadi`.

Choix validés (point 33) : segments donnés par un nombre pour toute la courbe et répartis selon la courbure ; une courbe
fermée et plane reçoit sa face ; plan de tracé fixé au premier clic ; au téléphone, le point visé s'affiche au-dessus du
doigt.

## § 1 — Courbe de Bézier

- **Raccourci** : Ctrl+Maj+Espace, Maj+Q, B (porte Modification du menu par familles, règle 21a). L'outil a aussi une icône
  et une entrée dans Outils (barre Arêtes, Créer), à côté d'Arc et de Main levée.
- **Gestes** : un clic pose un point d'angle ; un appui-glisser pose un point lisse et tire ses deux poignées ensemble
  (symétriques). Aperçu jusqu'au curseur, en pointillé. Retour arrière retire le dernier point ; Entrée ou double-clic
  termine une courbe ouverte (deux points au moins) ; un clic sur le premier point ferme la courbe (trois points au moins) ;
  Échap abandonne, rien n'est créé.
- **Plan de tracé** : fixé au premier point (face survolée, plan de travail ou plan verrouillé, comme Arc) ; tous les points
  et toutes les poignées y sont posés.
- **Segments** : « 48s » au champ Mesures (48 par défaut, de 3 à 999), pendant le tracé ou juste après : la dernière courbe
  est alors retracée, son pas d'annulation remplacé. Entrée sans changer la valeur affichée termine la courbe. Les segments sont répartis selon la courbure (angle tourné, plus une
  part de longueur), au moins un par travée ; chaque point posé reste un sommet.
- **Création** : une seule courbe en un pas « Courbe de Bézier » ; fermée et plane, elle reçoit sa face. Une courbe qui se
  croise est refusée avec son motif ; une courbe fermée hors d'un plan aussi.

## § 2 — Courbe par points

- **Raccourci** : Ctrl+Maj+Espace, Maj+Q, T. Mêmes gestes de fin, même plan de tracé, mêmes segments.
- **Calcul** : la courbe passe par chaque point cliqué (Catmull-Rom centripète, le même principe que l'outil « Courbe » de
  l'Atelier) ; chaque point cliqué est un point lisse.

## § 3 — Courbe libre du modèle et Info entité

- **Un seul objet** : la courbe garde sa définition (points, poignées, fermée) avec ses arêtes ; la gomme l'efface d'un
  coup ; Diviser en segments la défait comme un arc.
- **Déplacée, tournée ou mise à l'échelle entière** : sa définition suit. **Déformée en partie** (un sommet déplacé seul) :
  elle devient une courbe figée, sans définition ; ses segments ne sont plus modifiables.
- **Info entité** : genre (Courbe de Bézier ou Courbe par points), points (d'angle et lisses), segments (modifiables, de 3
  à 999, en un pas ; une courbe fermée retrouve sa face), longueur, plan, fermée, balise.
- Changer les segments est refusé, avec son motif, quand la courbe est figée ou qu'elle a servi à un volume.
- Temps réel : la courbe et sa définition passent le validateur des entités (`delta.ts`).

## § 4 — Au téléphone

- Toucher bref = point d'angle (Bézier) ou de passage ; toucher, garder (350 ms) et glisser = point lisse ; glisser sans
  garder déplace le point visé, posé au relâcher comme avec les autres outils ; deux doigts = orbite et zoom, le tracé est
  gardé.
- Boutons « ↶ Point », « Fermer », « Terminer » en bas de l'écran pendant le tracé, au téléphone seulement (la flèche est le
  pictogramme Tabler `arrow-back-up`, jamais un caractère). « Fermer » demande trois points, « Terminer » deux.
- Le point visé s'affiche au-dessus du doigt (loupe de visée, déjà utilisée par Cotation et Texte).

## § 5 — Écarts déclarés

- **Modifier la courbe** (déplacer un point, une poignée, passer un point d'angle en lisse) : lot 2 de F03, lettre K
  réservée, absente de ce lot.
- **Échanges** (import et export de courbes vraies) : lot 3 de F03 ; l'export DXF écrit la courbe en segments.
- **Courbe gauche** (points hors du plan de tracé) : hors du périmètre de la mission.
- **Porte Modification** : la famille Modification (Maj+Q) s'affiche dans le menu par familles dès qu'elle range un outil,
  même sans commande (règle 21a ; la porte est partagée avec F02, F04, F05 et F18).
- **Inférences** : la courbe libre n'offre ni centre ni quadrant (ce n'est pas un arc) ; ses sommets et ses arêtes restent
  accrochables.
