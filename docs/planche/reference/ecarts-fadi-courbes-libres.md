# Écarts Fadi — courbes libres (famille F03 Surfaces libres, lots 0, 1 et 2)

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

- **Modifier la courbe** : livrée au lot 2 (§ 6).
- **Échanges** (import et export de courbes vraies) : livrés au lot 3 (§ 7).
- **Courbe gauche** (points hors du plan de tracé) : hors du périmètre de la mission.
- **Porte Modification** : la famille Modification (Maj+Q) s'affiche dans le menu par familles dès qu'elle range un outil,
  même sans commande (règle 21a ; la porte est partagée avec F02, F04, F05 et F18).
- **Inférences** : la courbe libre n'offre ni centre ni quadrant (ce n'est pas un arc) ; ses sommets et ses arêtes restent
  accrochables.

## § 6 — Modifier la courbe (lot 2)

Maquettes `f03-lot2a-deplacer.png`, `f03-lot2b-points.png`, `f03-lot2c-refus.png`, `f03-lot2d-telephone.png` (mission M3) ;
point 81 validé le 30 novembre 2026, avec ses cinq décisions.

- **Raccourci** : Ctrl+Maj+Espace, Maj+Q, K (porte Modification). L'outil a aussi une icône et une entrée dans Outils (barre
  Arêtes, Créer), à côté des deux outils de courbe.
- **Choix de la courbe** (décision 5) : la courbe libre sélectionnée est prise d'emblée ; sinon, un clic sur une courbe
  libre la choisit. Elle montre ses points et ses poignées. Arcs, cercles, polygones et lignes ne sont pas choisis.
- **Points et poignées** : glisser un point le déplace, ses poignées le suivent. Glisser une poignée d'un point lisse :
  l'autre reste alignée et garde sa longueur (décision 1). Les points restent dans le plan de la courbe. Juste après un
  geste, une distance tapée au champ Mesures (« Distance ») refait le geste à cette distance exacte, dans la direction
  tirée ; le pas est remplacé.
- **Ajouter, retirer, basculer** : un clic sur la courbe entre deux points ajoute un point. Pour une courbe de Bézier,
  la forme ne change pas (partage de de Casteljau) ; pour une courbe par points, la courbe passe par le nouveau point et
  ses voisines bougent à peine. Un clic sur un point le choisit ; Suppr ou Retour arrière le retire. Une courbe garde au
  moins deux points, trois si elle est fermée. Un double-clic sur un point bascule angle ↔ lisse (décision 2). Un point
  devenu lisse reçoit des poignées dans l'axe de ses voisins, longues d'un tiers de la distance à chacun. Une courbe par
  points n'a que des points lisses : la bascule est refusée avec son motif.
- **Un pas par geste** (« Modifier la courbe ») : la courbe est retracée avec le même nombre de segments, porté au
  minimum de la nouvelle définition. Elle garde ses attributs (balise, arêtes masquées ou adoucies), et sa face, si elle
  est fermée, garde ses matières.
- **Refus motivés, rien ne change** : courbe qui se croiserait ; courbe fermée qui ne serait plus plane ; courbe figée ;
  courbe qui borde un volume (décision 3, comme les segments au lot 0). Ouvrir ou fermer une courbe reste hors du lot :
  on la retrace (décision 4).
- **Composant posé plusieurs fois** : la courbe se modifie dans le composant ouvert, donc toutes les occurrences
  changent (décision F02 n° 2).
- **Au téléphone** : trois boutons, au téléphone seulement : « Angle / lisse », « Retirer le point », « Terminer »
  (option `edition`, sans nom de groupe). « Terminer » quitte la courbe. La loupe de visée s'affiche au-dessus du doigt.
- **Écart d'affichage** : les points et les poignées s'affichent comme les autres poignées de la Planche (petits carrés
  bleus), sans le carré ou le rond qui distinguait angle et lisse sur la maquette. Le point choisi porte l'étiquette
  « Point n ».

## § 7 — Échanges (lot 3)

Maquettes `f03-lot3a-pdf-svg.png`, `f03-lot3b-export-dxf.png`, `f03-lot3c-import-dxf.png` ; point 86 validé le
30 novembre 2026, avec ses cinq décisions.

- **PDF reçu et tracé SVG collé** (décisions 1 et 2) : les morceaux de Bézier qui se suivent dans un même chemin (PDF : un
  sous-chemin ; SVG : C, S, Q, T d'un attribut `d`) forment une seule courbe libre. Une quadratique devient une cubique
  exacte. Les segments restent ceux d'avant : 12 par morceau au SVG, 4 à 32 par morceau au PDF selon sa longueur. Une
  suite revenue à son départ et fermée (Z, h) devient une courbe fermée, avec sa face ; une suite de deux morceaux est
  coupée en son milieu (forme inchangée) pour garder trois points. Les arcs reconnus au PDF restent de vrais arcs, les
  arcs du SVG (A) et les cercles restent approchés. Une courbe que le modèle refuse telle quelle (elle se croise) est posée
  en segments, comme avant ; au PDF, une courbe coupée par une découpe reste en segments, comptée. Le panneau du PDF et
  celui du collage disent combien de courbes libres sont posées.
- **Collage DXF** : une SPLINE de degré 3 au plus devient une courbe libre exacte ; les autres restent refusées.
- **Export DXF** (décision 3) : la case devient « Arcs, cercles et courbes libres en vraies courbes ». Une courbe libre
  entière s'écrit en SPLINE exacte de degré 3 (nœuds serrés de multiplicité 3, drapeau « plane » quand elle l'est) ; une
  courbe figée ou déformée, ou dont seule une partie est exportée, s'écrit en traits. OBJ, STL et IFC restent en segments.
- **Import DXF** (décision 4) : une SPLINE non rationnelle de degré 1 à 3, à points de contrôle et au vecteur nodal serré,
  est convertie exactement (insertion de nœuds, puis élévation au degré 3). Une spline rationnelle (poids), par points de
  passage seuls, de degré supérieur à 3 ou périodique est refusée avec son motif, comptée dans le bilan.
- **Extensions** (décision 5) : protocole 1.12, sans rupture ; voir le README du bac à sable.
- **Écart déclaré, format R12** : l'export garde l'en-tête AC1009 (lisible partout), et l'entité SPLINE n'existe qu'à
  partir de R13. Vérifié avec un lecteur indépendant (ezdxf) : points de contrôle et nœuds sont relus exactement, mais ce
  lecteur ne garde pas le calque de la SPLINE dans un fichier R12. Un lecteur strict R12 peut l'ignorer : décocher la case
  écrit des traits.
